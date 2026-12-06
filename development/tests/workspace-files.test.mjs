import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, readFile as readLocal, readdir, rm, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { listFiles, readFile, saveFile } from '../src/workspace-files.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const hash = (value) => createHash('sha256').update(value).digest('hex');

async function fixture(t) {
  const temporary = await mkdtemp(path.join(here, 'workspace-files-test-'));
  t.after(() => rm(temporary, { recursive: true, force: true }));
  const root = path.join(temporary, 'share');
  await mkdir(root);
  return { temporary, root };
}

async function rejectsStatus(operation, status) {
  await assert.rejects(operation, { name: 'WorkspaceFileError', status });
}

// These fixtures do not depend on an elevated Windows symlink privilege.
const directoryLinkType = process.platform === 'win32' ? 'junction' : 'dir';

test('list, create, read and replace text using exact UTF-8 revisions', async (t) => {
  const { root } = await fixture(t);
  await mkdir(path.join(root, '资料'));
  const first = '\uFEFF样例\r\n🧪\n';
  assert.deepEqual(await saveFile(root, '资料\\记录.txt', first, null), { revision: hash(first) });
  const folderMtime = 1_700_000_000;
  const fileMtime = folderMtime + 30;
  await utimes(path.join(root, '资料', '记录.txt'), fileMtime, fileMtime);
  await utimes(path.join(root, '资料'), folderMtime, folderMtime);
  assert.deepEqual(await listFiles(root), {
    entries: [{ name: '资料', kind: 'directory', size: null, mtimeMs: folderMtime * 1_000 }],
  });
  assert.deepEqual(await listFiles(root, '资料'), {
    entries: [{ name: '记录.txt', kind: 'file', size: Buffer.byteLength(first), mtimeMs: fileMtime * 1_000 }],
  });
  assert.deepEqual(await readFile(root, '资料/记录.txt'), { text: first, revision: hash(first) });
  assert.deepEqual(await saveFile(root, '资料/记录.txt', '', hash(first)), { revision: hash('') });
  assert.deepEqual(await readLocal(path.join(root, '资料', '记录.txt')), Buffer.alloc(0));
  assert.deepEqual(await readdir(path.join(root, '资料')), ['记录.txt']);
});

test('rejects Windows special paths, alternate streams and traversal', async (t) => {
  const { root } = await fixture(t);
  const invalid = [
    '', '.', '..', '../other.txt', 'dir\\..\\other.txt', 'dir//other.txt', 'dir/',
    '/other.txt', '\\other.txt', 'C:\\outside.txt', 'C:outside.txt', '\\\\server\\share\\outside.txt',
    '\\\\?\\C:\\outside.txt', '\\\\.\\C:\\outside.txt', 'file.txt:secret', 'file.txt::$DATA',
    'file.txt.', 'folder /other.txt', 'file.txt ', 'NUL.txt', 'Con .txt', 'AUX', 'CLOCK$.txt',
    'CONIN$', 'COM1.md', 'lPt³.txt', 'dir/PRN/x', 'file\u0000.txt', 'bad\nname.txt', 'q?.txt',
  ];
  for (const relative of invalid) {
    await rejectsStatus(() => readFile(root, relative), 400);
    await rejectsStatus(() => saveFile(root, relative, 'denied', null), 400);
  }
  await rejectsStatus(() => listFiles(root, '../outside'), 400);
  assert.deepEqual(await readdir(root), []);
});

test('omits hidden and sensitive names and refuses direct access', async (t) => {
  const { root } = await fixture(t);
  for (const directory of ['.git', '.dsh', '.ssh']) {
    await mkdir(path.join(root, directory));
    await writeFile(path.join(root, directory, 'file.txt'), 'private');
    await rejectsStatus(() => listFiles(root, directory), 403);
    await rejectsStatus(() => readFile(root, `${directory}/file.txt`), 403);
  }
  for (const file of ['.env.local', 'desktop.ini', 'id_ed25519', 'secrets.json', 'private.pem']) {
    await writeFile(path.join(root, file), 'private');
    await rejectsStatus(() => readFile(root, file), 403);
    await rejectsStatus(() => saveFile(root, file, 'denied', hash('private')), 403);
  }
  await rejectsStatus(() => readFile(root, 'ENV~1'), 403);
  await writeFile(path.join(root, 'shared.txt'), 'public');
  const mtime = 1_700_000_060;
  await utimes(path.join(root, 'shared.txt'), mtime, mtime);
  assert.deepEqual(await listFiles(root), {
    entries: [{ name: 'shared.txt', kind: 'file', size: 6, mtimeMs: mtime * 1_000 }],
  });
});

test('rejects junctions or directory symlinks as entries, parents and share roots', async (t) => {
  const { temporary, root } = await fixture(t);
  const outside = path.join(temporary, 'outside');
  await mkdir(outside);
  await mkdir(path.join(outside, 'inner'));
  await writeFile(path.join(outside, 'private.txt'), 'private');
  await symlink(outside, path.join(root, 'redirect'), directoryLinkType);
  assert.deepEqual(await listFiles(root), { entries: [] });
  await rejectsStatus(() => listFiles(root, 'redirect'), 403);
  await rejectsStatus(() => readFile(root, 'redirect/private.txt'), 403);
  await rejectsStatus(() => saveFile(root, 'redirect/private.txt', 'denied', hash('private')), 403);
  await rejectsStatus(() => saveFile(root, 'redirect/created.txt', 'denied', null), 403);
  await rejectsStatus(() => listFiles(path.join(root, 'redirect')), 403);
  await rejectsStatus(() => listFiles(path.join(root, 'redirect', 'inner')), 403);
  assert.deepEqual(await readdir(outside), ['inner', 'private.txt']);
  assert.equal(await readLocal(path.join(outside, 'private.txt'), 'utf8'), 'private');
});

test('rejects file symlinks including broken ones', async (t) => {
  const { temporary, root } = await fixture(t);
  const outside = path.join(temporary, 'outside.txt');
  await writeFile(outside, 'private');
  try {
    await symlink(outside, path.join(root, 'redirect.txt'), 'file');
  } catch (error) {
    if (process.platform === 'win32' && ['EPERM', 'EACCES'].includes(error.code)) {
      t.skip('Windows file symlink privilege is required');
      return;
    }
    throw error;
  }
  await symlink(path.join(temporary, 'missing.txt'), path.join(root, 'broken.txt'), 'file');
  assert.deepEqual(await listFiles(root), { entries: [] });
  await rejectsStatus(() => readFile(root, 'redirect.txt'), 403);
  await rejectsStatus(() => saveFile(root, 'redirect.txt', 'denied', hash('private')), 403);
  await rejectsStatus(() => saveFile(root, 'broken.txt', 'denied', null), 403);
  assert.equal(await readLocal(outside, 'utf8'), 'private');
});

test('rejects files with multiple hard links, even when the other name is outside', async (t) => {
  const { temporary, root } = await fixture(t);
  const outside = path.join(temporary, 'outside.txt');
  await writeFile(outside, 'private');
  await link(outside, path.join(root, 'linked.txt'));
  assert.deepEqual(await listFiles(root), { entries: [] });
  await rejectsStatus(() => readFile(root, 'linked.txt'), 403);
  await rejectsStatus(() => saveFile(root, 'linked.txt', 'denied', hash('private')), 403);
  assert.equal(await readLocal(outside, 'utf8'), 'private');
});

test('enforces the UTF-8 text byte limit', async (t) => {
  const { root } = await fixture(t);
  const limit = 1024 * 1024;
  const exact = 'é'.repeat(limit / 2);
  assert.deepEqual(await saveFile(root, 'exact.txt', exact, null), { revision: hash(exact) });
  assert.equal((await readFile(root, 'exact.txt')).text.length, limit / 2);
  await rejectsStatus(() => saveFile(root, 'oversized.txt', exact + 'é', null), 413);
  await writeFile(path.join(root, 'large.txt'), Buffer.alloc(limit + 1, 'a'));
  await rejectsStatus(() => readFile(root, 'large.txt'), 413);
  await writeFile(path.join(root, 'invalid.txt'), Buffer.from([0xc0, 0x80]));
  await rejectsStatus(() => readFile(root, 'invalid.txt'), 415);
  await rejectsStatus(() => saveFile(root, 'nul-content.txt', 'a\0b', null), 415);
  await rejectsStatus(() => saveFile(root, 'surrogate.txt', '\uD800', null), 415);
});

test('serializes writes and treats null as create-only', async (t) => {
  const { root } = await fixture(t);
  const launches = await Promise.allSettled([
    saveFile(root, 'file.txt', 'first', null), saveFile(root, 'file.txt', 'second', null),
  ]);
  assert.equal(launches.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(launches.find(({ status }) => status === 'rejected').reason.status, 409);
  const { revision } = await readFile(root, 'file.txt');
  const other = process.platform === 'win32' ? 'FILE.txt' : 'file.txt';
  const replacements = await Promise.allSettled([
    saveFile(root, 'file.txt', 'third', revision), saveFile(root, other, 'fourth', revision),
  ]);
  assert.equal(replacements.filter(({ status }) => status === 'fulfilled').length, 1);
  assert.equal(replacements.find(({ status }) => status === 'rejected').reason.status, 409);
  await rejectsStatus(() => saveFile(root, 'file.txt', 'denied', revision), 409);
  await rejectsStatus(() => saveFile(root, 'file.txt', 'denied', null), 409);
  assert.equal((await readdir(root)).length, 1);
  await unlink(path.join(root, 'file.txt'));
  await rejectsStatus(() => saveFile(root, 'file.txt', 'denied', revision), 409);
  await rejectsStatus(() => saveFile(root, 'file.txt', 'denied', undefined), 400);
});

test('sanitizes filesystem errors and checks write authorization before committing', async (t) => {
  const { root } = await fixture(t);
  await assert.rejects(() => readFile(root, 'missing.txt'), (error) => {
    assert.equal(error.status, 404);
    assert.equal(error.message.includes(root), false);
    for (const property of ['path', 'dest', 'cause']) assert.equal(property in error, false);
    return true;
  });
  let calls = 0;
  const deny = () => { calls += 1; throw new Error(root); };
  await rejectsStatus(() => saveFile(root, 'file.txt', 'denied', null, deny), 403);
  assert.equal(calls, 1);
  assert.deepEqual(await readdir(root), []);
  const { revision } = await saveFile(root, 'file.txt', 'allowed', null, () => { calls += 1; });
  await rejectsStatus(() => saveFile(root, 'file.txt', 'denied', revision, deny), 403);
  assert.equal(calls, 3);
  assert.deepEqual(await readFile(root, 'file.txt'), { text: 'allowed', revision });
  assert.deepEqual(await readdir(root), ['file.txt']);
});
