import { createHash, randomUUID } from 'node:crypto';
import { constants, realpath } from 'node:fs';
import { link, lstat, open, opendir, rename, unlink } from 'node:fs/promises';
import path from 'node:path';
import { promisify, TextDecoder } from 'node:util';

// This is a remote-input boundary inside one host process. Share a host-owned
// local directory on NTFS with trusted local writers. Node fs identifies symlinks,
// junctions and redirected paths, but cannot inspect all Windows reparse tags
// or DOS Hidden attributes. Exclude those at provisioning time. The host should
// also exclude any other sensitive data it keeps within the share.
// Node fs has no directory-handle-relative open/rename. The identity rechecks and
// no-follow opens (where available) narrow the race window. A local process that
// swaps ancestor directories/links or writes during the final check-and-commit can
// still race these checks. Keep the path and its ancestors controlled by the host,
// and coordinate host writes with this module to get strict compare-and-save.
const nativeRealpath = promisify(realpath.native);
const windows = process.platform === 'win32';
const maxTextBytes = 1024 * 1024;
const maxDirectoryEntries = 10_000;
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const operations = new Map();
const invalidName = /[<>:"|?*\u0000-\u001f\u007f\ud800-\udfff]/u;
const reservedDevice = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|(?:com|lpt)[0-9¹²³])$/iu;
const excludedNames = /^(?:desktop\.ini|thumbs\.db|ntuser\.dat(?:\..*)?|(?:id_rsa|id_dsa|id_ecdsa|id_ed25519)(?:\..*)?|(?:credentials|secrets)\.(?:json|ya?ml|toml|ini|xml))$/iu;
const privateKeyExtension = /\.(?:key|pem|p12|pfx|ppk)$/iu;
const hexRevision = /^[a-f0-9]{64}$/;
const readFlags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);

class WorkspaceFileError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'WorkspaceFileError';
    this.status = status;
  }
}

function unavailable() {
  return new WorkspaceFileError(403, 'This workspace path is unavailable.');
}

function conflict() {
  return new WorkspaceFileError(409, 'The file changed. Read it again before saving.');
}

function tooLarge() {
  return new WorkspaceFileError(413, 'Text files are limited to 1 MiB.');
}

function invalidText() {
  return new WorkspaceFileError(415, 'Only UTF-8 text files without NUL characters are supported.');
}

function validName(name) {
  return name.length > 0 && name.length <= 255 && !invalidName.test(name)
    && !/[. ]$/u.test(name) && !reservedDevice.test(name.split('.', 1)[0].trimEnd());
}

function excludedName(name) {
  // Reject the usual DOS short-name syntax too. Canonical path checks below
  // cover aliases apart from case, including short names without a tilde.
  return name.startsWith('.') || /~\d/u.test(name)
    || excludedNames.test(name) || privateKeyExtension.test(name);
}

function relativeParts(relative, allowEmpty = false) {
  if (relative === '' && allowEmpty) return [];
  if (typeof relative !== 'string' || relative.length > 4096) {
    throw new WorkspaceFileError(400, 'Invalid relative workspace path.');
  }
  const parts = relative.split(/[\\/]/u);
  if (parts.length > 64 || parts.some((part) => !validName(part))) {
    throw new WorkspaceFileError(400, 'Invalid relative workspace path.');
  }
  if (parts.some(excludedName)) throw unavailable();
  return parts;
}

function configuredPath(root) {
  if (typeof root !== 'string' || !path.isAbsolute(root) || root.includes('\0')
      || (windows && !/^[a-z]:[\\/]/iu.test(root))) throw unavailable();
  const resolved = path.resolve(root);
  const volume = path.parse(resolved).root;
  const parts = resolved.slice(volume.length).split(path.sep).filter(Boolean);
  if (parts.length === 0 || parts.some((part) => !validName(part) || excludedName(part))) {
    throw unavailable();
  }
  return { resolved, volume, parts };
}

function pathKey(value) {
  return windows ? value.toUpperCase() : value;
}

function sameIdentity(a, b) {
  return a.dev === b.dev && a.ino === b.ino;
}

function sameFileState(a, b) {
  return sameIdentity(a, b) && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

function fileStat(stat) {
  return stat.isFile() && stat.ino !== 0n && stat.nlink === 1n;
}

async function inspect(fullPath, kind, allowMissing = false) {
  let stat;
  try {
    stat = await lstat(fullPath, { bigint: true });
  } catch (error) {
    if (allowMissing && error.code === 'ENOENT') return null;
    throw error;
  }
  if (stat.isSymbolicLink() || (kind === 'directory' ? !stat.isDirectory() : !fileStat(stat))) {
    throw unavailable();
  }
  if (pathKey(await nativeRealpath(fullPath)) !== pathKey(fullPath)) throw unavailable();
  return stat;
}

async function directoryChain(local, parts) {
  // Windows drive roots can report inode zero. The directory entries from the
  // drive's first component through the requested parent must have identities.
  const chain = [];
  let fullPath = local.volume;
  for (const part of [...local.parts, ...parts]) {
    fullPath = path.join(fullPath, part);
    const stat = await inspect(fullPath, 'directory');
    if (stat.ino === 0n) throw unavailable();
    chain.push({ fullPath, stat });
  }
  return chain;
}

async function verifyChain(chain) {
  for (const directory of chain) {
    const current = await inspect(directory.fullPath, 'directory');
    if (!sameIdentity(directory.stat, current)) throw conflict();
  }
}

function revisionFor(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function decodeText(bytes) {
  if (bytes.includes(0)) throw invalidText();
  try {
    return decoder.decode(bytes);
  } catch {
    throw invalidText();
  }
}

function encodeText(text) {
  if (typeof text !== 'string') throw new WorkspaceFileError(400, 'Invalid workspace text.');
  if (text.length > maxTextBytes || Buffer.byteLength(text) > maxTextBytes) throw tooLarge();
  if (/[\u0000\ud800-\udfff]/u.test(text)) throw invalidText();
  return Buffer.from(text, 'utf-8');
}

// Read a bounded amount even if an outside writer grows the file mid-read.
async function readChecked(fullPath, expected, chain) {
  if (expected.size > BigInt(maxTextBytes)) throw tooLarge();
  await verifyChain(chain);
  const handle = await open(fullPath, readFlags);
  try {
    const before = await handle.stat({ bigint: true });
    if (!fileStat(before)) throw unavailable();
    if (!sameFileState(before, expected)) throw conflict();
    const buffer = Buffer.alloc(Number(before.size) + 1);
    let length = 0;
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length > maxTextBytes) throw tooLarge();
    const after = await handle.stat({ bigint: true });
    if (!fileStat(after)) throw unavailable();
    if (!sameFileState(before, after) || BigInt(length) !== after.size) throw conflict();
    await verifyChain(chain);
    const current = await inspect(fullPath, 'file');
    if (!sameFileState(after, current)) throw conflict();
    return buffer.subarray(0, length);
  } finally {
    await handle.close();
  }
}

async function serial(fullPath, callback) {
  const key = pathKey(fullPath);
  const previous = operations.get(key);
  let release;
  const current = new Promise((resolve) => { release = resolve; });
  operations.set(key, current);
  try {
    await previous;
    return await callback();
  } finally {
    if (operations.get(key) === current) operations.delete(key);
    release();
  }
}

// Node errors contain absolute paths in message, path and dest. Do not attach
// them as causes to errors that cross the plugin boundary.
async function publicOperation(callback) {
  try {
    return await callback();
  } catch (error) {
    if (error instanceof WorkspaceFileError) throw error;
    if (error?.code === 'ENOENT') throw new WorkspaceFileError(404, 'Workspace entry not found.');
    if (error?.code === 'EACCES' || error?.code === 'EPERM' || error?.code === 'ELOOP'
        || error?.code === 'ENOTDIR') throw unavailable();
    throw new WorkspaceFileError(500, 'Workspace file operation failed.');
  }
}

export async function validateRoot(root) {
  return publicOperation(() => directoryChain(configuredPath(root), []).then(() => undefined));
}

export async function listFiles(root, relative = '') {
  return publicOperation(async () => {
    const parts = relativeParts(relative, true);
    const local = configuredPath(root);
    const chain = await directoryChain(local, parts);
    const { fullPath } = chain.at(-1);
    const entries = [];
    let inspected = 0;
    const directory = await opendir(fullPath);
    for await (const entry of directory) {
      inspected += 1;
      if (inspected > maxDirectoryEntries) {
        throw new WorkspaceFileError(413, 'The directory contains too many entries.');
      }
      if (!validName(entry.name) || excludedName(entry.name)) continue;
      const kind = entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : null;
      if (kind === null) continue;
      try {
        const stat = await inspect(path.join(fullPath, entry.name), kind, true);
        if (stat && stat.ino !== 0n) {
          entries.push({
            name: entry.name,
            kind,
            size: kind === 'file' ? Number(stat.size) : null,
            mtimeMs: Number(stat.mtimeNs / 1_000_000n) + Number(stat.mtimeNs % 1_000_000n) / 1e6,
          });
        }
      } catch (error) {
        if (error.status !== 403 && !['ENOENT', 'EACCES', 'EPERM', 'ELOOP', 'ENOTDIR'].includes(error.code)) {
          throw error;
        }
      }
    }
    await verifyChain(chain);
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    return { entries };
  });
}

export async function readFile(root, relative) {
  return publicOperation(async () => {
    const parts = relativeParts(relative);
    const local = configuredPath(root);
    const fullPath = path.join(local.resolved, ...parts);
    return serial(fullPath, async () => {
      const chain = await directoryChain(local, parts.slice(0, -1));
      const stat = await inspect(fullPath, 'file');
      const bytes = await readChecked(fullPath, stat, chain);
      return { text: decodeText(bytes), revision: revisionFor(bytes) };
    });
  });
}

async function checkRevision(fullPath, revision, chain) {
  await verifyChain(chain);
  const stat = await inspect(fullPath, 'file', true);
  if (revision === null) {
    if (stat) throw conflict();
    return;
  }
  if (!stat || stat.size > BigInt(maxTextBytes)) throw conflict();
  const bytes = await readChecked(fullPath, stat, chain);
  if (revisionFor(bytes) !== revision) throw conflict();
  decodeText(bytes);
}

async function removeStaging(fullPath, expected, chain) {
  await verifyChain(chain);
  let current;
  try {
    current = await lstat(fullPath, { bigint: true });
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  // A successful exclusive install briefly gives this inode two names.
  if (!current.isFile() || current.isSymbolicLink() || !sameIdentity(expected, current)) {
    throw unavailable();
  }
  await unlink(fullPath);
}

export async function saveFile(root, relative, text, revision, assertWritable = () => {}) {
  return publicOperation(async () => {
    const parts = relativeParts(relative);
    if (revision !== null && (typeof revision !== 'string' || !hexRevision.test(revision))) {
      throw new WorkspaceFileError(400, 'Invalid file revision.');
    }
    const bytes = encodeText(text);
    const local = configuredPath(root);
    const fullPath = path.join(local.resolved, ...parts);
    return serial(fullPath, async () => {
      const chain = await directoryChain(local, parts.slice(0, -1));
      await checkRevision(fullPath, revision, chain);
      const staging = path.join(chain.at(-1).fullPath, `.dsh-write-${randomUUID()}.tmp`);
      let staged;
      try {
        const handle = await open(staging, 'wx', 0o600);
        try {
          staged = await handle.stat({ bigint: true });
          if (!fileStat(staged)) throw unavailable();
          await handle.writeFile(bytes);
          await handle.sync();
        } finally {
          await handle.close();
        }
        if (!sameIdentity(staged, await inspect(staging, 'file'))) throw conflict();
        await checkRevision(fullPath, revision, chain);
        // The trusted host callback must authorize synchronously and throw on
        // denial. No asynchronous validation may follow it before the commit.
        try {
          if (assertWritable() !== undefined) throw unavailable();
        } catch {
          throw unavailable();
        }
        if (revision === null) {
          // Completes atomically without clobbering a name created since the check.
          try {
            await link(staging, fullPath);
          } catch (error) {
            if (error.code === 'EEXIST') throw conflict();
            throw error;
          }
        } else {
          // A same-directory rename replaces the existing entry atomically.
          await rename(staging, fullPath);
        }
      } finally {
        if (staged) await removeStaging(staging, staged, chain);
      }
      return { revision: revisionFor(bytes) };
    });
  });
}
