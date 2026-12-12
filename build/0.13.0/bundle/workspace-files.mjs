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

// The revision must identify *this* file, not just some content: a bare content hash lets an
// empty file's public sha256 be replayed against any other empty file that was never read. The
// canonical relative path is part of the digest, so a revision only opens the file it came from.
function revisionFor(identity, bytes) {
  return createHash('sha256').update(identity).update('\0').update(bytes).digest('hex');
}

function revisionIdentity(parts) {
  return parts.join('/');
}

const UTF16_LE_BOM = Buffer.from([0xff, 0xfe]);
const UTF16_BE_BOM = Buffer.from([0xfe, 0xff]);
const utf16leDecoder = new TextDecoder('utf-16le', { fatal: true });

// Anything Notepad's "Unicode" encoding produced starts with one of these two marks. Such a file is
// the most common thing a Windows user drags into a shared workspace, so its encoding is read as a
// fact to preserve rather than as binary payload to refuse.
function utf16Flavour(bytes) {
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  return null;
}

function decodeUtf16(bytes, flavour) {
  const body = bytes.subarray(2);
  if (body.length % 2 !== 0) throw invalidText();
  if (flavour === 'utf-16le') return utf16leDecoder.decode(body);
  const swapped = Buffer.from(body);
  swapped.swap16();
  return utf16leDecoder.decode(swapped);
}

function decodeText(bytes) {
  const flavour = utf16Flavour(bytes);
  let text;
  if (flavour) {
    try {
      text = decodeUtf16(bytes, flavour);
    } catch (error) {
      if (error instanceof WorkspaceFileError) throw error;
      throw invalidText();
    }
  } else {
    // Without a mark, a NUL byte means the payload is binary (or UTF-16 with the mark stripped).
    if (bytes.includes(0)) throw invalidText();
    try {
      text = decoder.decode(bytes);
    } catch {
      throw invalidText();
    }
  }
  // C0 controls other than tab/newline mean binary payload (ESC sequences included).
  if (/[\u0001-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) throw invalidText();
  return { text, encoding: flavour ?? 'utf-8' };
}

function encodeText(text, encoding = 'utf-8') {
  if (typeof text !== 'string') throw new WorkspaceFileError(400, 'Invalid workspace text.');
  if (text.length > maxTextBytes) throw tooLarge();
  if (/[\u0000\ud800-\udfff]/u.test(text)) throw invalidText();
  let bytes;
  if (encoding === 'utf-16le') bytes = Buffer.concat([UTF16_LE_BOM, Buffer.from(text, 'utf16le')]);
  else if (encoding === 'utf-16be') {
    const body = Buffer.from(text, 'utf16le');
    body.swap16();
    bytes = Buffer.concat([UTF16_BE_BOM, body]);
  } else bytes = Buffer.from(text, 'utf-8');
  if (bytes.length > maxTextBytes) throw tooLarge();
  return bytes;
}

// The encoding of an existing file is read before it is replaced, so saving keeps whatever the file
// already was instead of silently turning a UTF-16 note into UTF-8 for every other editor.
async function fileEncoding(fullPath) {
  let handle;
  try {
    handle = await open(fullPath, 'r');
    const head = Buffer.alloc(2);
    const { bytesRead } = await handle.read(head, 0, 2, 0);
    return utf16Flavour(head.subarray(0, bytesRead)) ?? 'utf-8';
  } catch {
    return 'utf-8';
  } finally {
    if (handle) await handle.close().catch(() => {});
  }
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
    await sweepStaging(fullPath);
    const entries = [];
    // Entries the listing deliberately leaves out are counted instead of vanishing. A silently
    // shorter folder looks like data loss to the person browsing it.
    const skipped = { total: 0, links: 0, denied: 0, unsupported: 0 };
    const skip = reason => {
      skipped.total += 1;
      skipped[reason] += 1;
    };
    let inspected = 0;
    const directory = await opendir(fullPath);
    for await (const entry of directory) {
      if (!validName(entry.name) || excludedName(entry.name)) continue;
      inspected += 1;
      if (inspected > maxDirectoryEntries) {
        throw new WorkspaceFileError(413, 'The directory contains too many entries.');
      }
      const kind = entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : null;
      if (kind === null) {
        skip('unsupported');
        continue;
      }
      try {
        const stat = await inspect(path.join(fullPath, entry.name), kind, true);
        if (stat && stat.ino !== 0n) {
          entries.push({
            name: entry.name,
            kind,
            size: kind === 'file' ? Number(stat.size) : null,
            mtimeMs: Number(stat.mtimeNs / 1_000_000n) + Number(stat.mtimeNs % 1_000_000n) / 1e6,
          });
        } else {
          skip('unsupported');
        }
      } catch (error) {
        if (error.status !== 403 && !['ENOENT', 'EACCES', 'EPERM', 'ELOOP', 'ENOTDIR'].includes(error.code)) {
          throw error;
        }
        if (error.status === 403) skip('links');
        else if (error.code === 'EACCES' || error.code === 'EPERM') skip('denied');
        else skip('unsupported');
      }
    }
    await verifyChain(chain);
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    return { entries, skipped };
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
      const decoded = decodeText(bytes);
      return { text: decoded.text, revision: revisionFor(revisionIdentity(parts), bytes) };
    });
  });
}

async function checkRevision(fullPath, revision, chain, identity) {
  await verifyChain(chain);
  const stat = await inspect(fullPath, 'file', true);
  if (revision === null) {
    if (stat) throw conflict();
    return;
  }
  if (!stat) throw conflict();
  // Retrying cannot fix an oversized file: report the real reason instead of a conflict loop.
  if (stat.size > BigInt(maxTextBytes)) throw new WorkspaceFileError(413, 'The existing file is larger than the editable limit.');
  const bytes = await readChecked(fullPath, stat, chain);
  if (revisionFor(identity, bytes) !== revision) throw conflict();
  decodeText(bytes);
}

const STAGING_NAME = /^\.dsh-write-[0-9a-f-]{36}\.tmp$/;
const STAGING_TTL_MS = 10 * 60 * 1000;

/** Best-effort removal of staging files a crash left behind. */
async function sweepStaging(directory) {
  let entries
  try {
    entries = await opendir(directory);
  } catch {
    return;
  }
  try {
    for await (const entry of entries) {
      if (!STAGING_NAME.test(entry.name)) continue;
      const full = path.join(directory, entry.name);
      try {
        const stat = await lstat(full, { bigint: true });
        if (!stat.isFile() || stat.isSymbolicLink()) continue;
        if (Date.now() - Number(stat.mtimeMs) < STAGING_TTL_MS) continue;
        await unlink(full);
      } catch {
        // Another process may be using or removing it.
      }
    }
  } catch {
    // Sweeping is opportunistic; listing and saving must still work without it.
  }
}

const LOCK_NAME = '.dsh-write.lock';
const LOCK_WAIT_MS = 5_000;
const LOCK_STALE_MS = 60_000;

/**
 * Cross-process write lock. `serial()` only orders saves inside this process; a second DSH
 * instance sharing the same folder would otherwise overwrite this one silently.
 */
async function withWriteLock(directory, run) {
  const lockPath = path.join(directory, LOCK_NAME);
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    let handle;
    try {
      handle = await open(lockPath, 'wx', 0o600);
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        const stat = await lstat(lockPath);
        if (Date.now() - stat.mtimeMs > LOCK_STALE_MS) { await unlink(lockPath).catch(() => {}); continue; }
      } catch { /* the holder released it just now */ }
      if (Date.now() >= deadline) throw new WorkspaceFileError(409, 'Another save is in progress. Try again.');
      await new Promise(resolve => setTimeout(resolve, 40 + Math.floor(Math.random() * 60)));
      continue;
    }
    try {
      await handle.close();
      return await run();
    } finally {
      await unlink(lockPath).catch(() => {});
    }
  }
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
    const local = configuredPath(root);
    const fullPath = path.join(local.resolved, ...parts);
    const bytes = encodeText(text, await fileEncoding(fullPath));
    return serial(fullPath, async () => {
      // Authorization first: an unauthorized caller must not be able to probe revisions through
      // 409-vs-403, and must not make the host stage up to 1 MiB before being refused.
      try {
        if (assertWritable() !== undefined) throw unavailable();
      } catch {
        throw unavailable();
      }
      const chain = await directoryChain(local, parts.slice(0, -1));
      await sweepStaging(chain.at(-1).fullPath);
      await withWriteLock(chain.at(-1).fullPath, async () => {
        await checkRevision(fullPath, revision, chain, revisionIdentity(parts));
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
          await checkRevision(fullPath, revision, chain, revisionIdentity(parts));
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
          // Cleanup is best effort: a chain change here must not mask the error that caused it, and a
          // leftover staging file is swept on the next save in this directory.
          if (staged) { try { await removeStaging(staging, staged, chain) } catch { /* keep the caller's error */ } }
        }
      });
      return { revision: revisionFor(revisionIdentity(parts), bytes) };
    });
  });
}
