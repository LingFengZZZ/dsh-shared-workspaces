import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { link, mkdir, mkdtemp, open, readFile as readLocal, readdir, rm, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { listFiles, readFile, saveFile, createFolder, renameEntry, deleteEntry, beginUpload, uploadChunk, uploadStatus, finishUpload, abortUpload, beginDownload, downloadChunk } from '../src/workspace-files.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
// Revisions are bound to the canonical relative path, so a helper must know the file too.
const hash = (file, value) => createHash('sha256')
  .update(file.replaceAll('\\', '/').split('/').filter(Boolean).join('/'))
  .update('\0').update(value).digest('hex');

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
  assert.deepEqual(await saveFile(root, '资料\\记录.txt', first, null), { revision: hash('资料/记录.txt', first) });
  const folderMtime = 1_700_000_000;
  const fileMtime = folderMtime + 30;
  await utimes(path.join(root, '资料', '记录.txt'), fileMtime, fileMtime);
  await utimes(path.join(root, '资料'), folderMtime, folderMtime);
  assert.deepEqual((await listFiles(root)).entries, [{ name: '资料', kind: 'directory', size: null, mtimeMs: folderMtime * 1_000 }]);
  assert.deepEqual((await listFiles(root, '资料')).entries, [{ name: '记录.txt', kind: 'file', size: Buffer.byteLength(first), mtimeMs: fileMtime * 1_000 }]);
  assert.deepEqual(await readFile(root, '资料/记录.txt'), { text: first, revision: hash('资料/记录.txt', first) });
  assert.deepEqual(await saveFile(root, '资料/记录.txt', '', hash('资料/记录.txt', first)), { revision: hash('资料/记录.txt', '') });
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
    await rejectsStatus(() => saveFile(root, file, 'denied', hash(file, 'private')), 403);
  }
  await rejectsStatus(() => readFile(root, 'ENV~1'), 403);
  await writeFile(path.join(root, 'shared.txt'), 'public');
  const mtime = 1_700_000_060;
  await utimes(path.join(root, 'shared.txt'), mtime, mtime);
  assert.deepEqual((await listFiles(root)).entries, [{ name: 'shared.txt', kind: 'file', size: 6, mtimeMs: mtime * 1_000 }]);
});

test('rejects junctions or directory symlinks as entries, parents and share roots', async (t) => {
  const { temporary, root } = await fixture(t);
  const outside = path.join(temporary, 'outside');
  await mkdir(outside);
  await mkdir(path.join(outside, 'inner'));
  await writeFile(path.join(outside, 'private.txt'), 'private');
  await symlink(outside, path.join(root, 'redirect'), directoryLinkType);
  assert.deepEqual((await listFiles(root)).entries, []);
  assert.ok((await listFiles(root)).skipped.total >= 1, 'a junction entry must be reported as skipped');
  await rejectsStatus(() => listFiles(root, 'redirect'), 403);
  await rejectsStatus(() => readFile(root, 'redirect/private.txt'), 403);
  await rejectsStatus(() => saveFile(root, 'redirect/private.txt', 'denied', hash('redirect/private.txt', 'private')), 403);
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
  assert.deepEqual((await listFiles(root)).entries, []);
  assert.ok((await listFiles(root)).skipped.total >= 1, 'a symlink entry must be reported as skipped');
  await rejectsStatus(() => readFile(root, 'redirect.txt'), 403);
  await rejectsStatus(() => saveFile(root, 'redirect.txt', 'denied', hash('redirect.txt', 'private')), 403);
  await rejectsStatus(() => saveFile(root, 'broken.txt', 'denied', null), 403);
  assert.equal(await readLocal(outside, 'utf8'), 'private');
});

test('rejects files with multiple hard links, even when the other name is outside', async (t) => {
  const { temporary, root } = await fixture(t);
  const outside = path.join(temporary, 'outside.txt');
  await writeFile(outside, 'private');
  await link(outside, path.join(root, 'linked.txt'));
  assert.deepEqual((await listFiles(root)).entries, []);
  assert.ok((await listFiles(root)).skipped.total >= 1, 'a hard-linked entry must be reported as skipped');
  await rejectsStatus(() => readFile(root, 'linked.txt'), 403);
  await rejectsStatus(() => saveFile(root, 'linked.txt', 'denied', hash('linked.txt', 'private')), 403);
  assert.equal(await readLocal(outside, 'utf8'), 'private');
});

test('enforces the 10 MiB UTF-8 text byte limit', async (t) => {
  const { root } = await fixture(t);
  const limit = 10 * 1024 * 1024;
  const exact = 'é'.repeat(limit / 2);
  assert.deepEqual(await saveFile(root, 'exact.txt', exact, null), { revision: hash('exact.txt', exact) });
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
  // A successful save authorizes twice: once before touching the disk and once right before the
  // commit, so a permission revoked mid-write still wins.
  assert.equal(calls, 3);
  await rejectsStatus(() => saveFile(root, 'file.txt', 'denied', revision, deny), 403);
  assert.equal(calls, 4);
  assert.deepEqual(await readFile(root, 'file.txt'), { text: 'allowed', revision });
  assert.deepEqual(await readdir(root), ['file.txt']);
});

test('a revision only opens the file it came from', async (t) => {
  const { root } = await fixture(t);
  const a = await saveFile(root, 'a.txt', '', null);
  const b = await saveFile(root, 'b.txt', '', null);
  // Same content, different files: the revisions must not be interchangeable.
  assert.notEqual(a.revision, b.revision);
  await writeFile(path.join(root, 'victim.txt'), '');
  await rejectsStatus(() => saveFile(root, 'victim.txt', 'HIJACKED', a.revision), 409);
  assert.equal(await readFile(path.join(root, 'victim.txt')).catch(() => null), null);
  assert.equal((await readFile(root, 'victim.txt'))?.text, '');
})

test('an oversized existing file reports a size error instead of a conflict loop', async (t) => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'big.txt'), Buffer.alloc(10 * 1024 * 1024 + 1, 120));
  await rejectsStatus(() => saveFile(root, 'big.txt', 'small', 'a'.repeat(64)), 413);
});

test('a UTF-16 note opens as text and keeps its encoding when saved', async (t) => {
  const { root } = await fixture(t);
  // Notepad's "Unicode" save: BOM plus UTF-16LE pairs. It used to be refused as binary payload,
  // which is why a collaborator's .txt could not be opened on the host at all.
  const mark = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('你好', 'utf16le')]);
  await writeFile(path.join(root, 'utf16.txt'), mark);
  const opened = await readFile(root, 'utf16.txt');
  assert.equal(opened.text, '你好');
  await saveFile(root, 'utf16.txt', '你好，世界', opened.revision);
  const written = await readFile(root, 'utf16.txt');
  assert.equal(written.text, '你好，世界');
  const raw = await readLocal(path.join(root, 'utf16.txt'));
  assert.deepEqual([raw[0], raw[1]], [0xff, 0xfe]);
});

test('a NUL byte without a UTF-16 mark is still treated as binary', async (t) => {
  const { root } = await fixture(t);
  await writeFile(path.join(root, 'binary.txt'), Buffer.from([0x41, 0x00, 0x42]));
  await rejectsStatus(() => readFile(root, 'binary.txt'), 415);
});

test('stale staging files are swept and never appear in a listing', async (t) => {
  const { root } = await fixture(t);
  const staging = path.join(root, '.dsh-write-01234567-89ab-cdef-0123-456789abcdef.tmp');
  await writeFile(staging, 'leftover');
  await utimes(staging, 1, 1);
  assert.deepEqual((await listFiles(root)).entries, []);
  assert.deepEqual(await readdir(root), []);
});

test('directory listings page with a cursor and reject invalid pages', async (t) => {
  const { root } = await fixture(t);
  for (const name of ['d.txt', 'b.txt', 'e.txt', 'a.txt', 'c.txt']) await saveFile(root, name, 'x', null);
  const first = await listFiles(root, '', { limit: 2 });
  assert.deepEqual(first.entries.map(entry => entry.name), ['a.txt', 'b.txt']);
  assert.equal(first.total, 5);
  assert.equal(first.hasMore, true);
  assert.equal(first.nextCursor, '2');
  const second = await listFiles(root, '', { limit: 2, cursor: first.nextCursor });
  assert.deepEqual(second.entries.map(entry => entry.name), ['c.txt', 'd.txt']);
  assert.equal(second.hasMore, true);
  assert.equal(second.nextCursor, '4');
  const last = await listFiles(root, '', { limit: 2, cursor: second.nextCursor });
  assert.deepEqual(last.entries.map(entry => entry.name), ['e.txt']);
  assert.equal(last.hasMore, false);
  assert.equal(last.nextCursor, null);
  await rejectsStatus(() => listFiles(root, '', { limit: 0 }), 400);
  await rejectsStatus(() => listFiles(root, '', { limit: 1001 }), 400);
  await rejectsStatus(() => listFiles(root, '', { cursor: 'not-a-cursor' }), 400);
});

test('creates, renames and deletes entries without following links', async (t) => {
  const { temporary, root } = await fixture(t);
  assert.deepEqual(await createFolder(root, 'docs'), { path: 'docs' });
  assert.deepEqual(await createFolder(root, 'docs/sub'), { path: 'docs/sub' });
  await rejectsStatus(() => createFolder(root, 'docs'), 409);
  await rejectsStatus(() => createFolder(root, 'denied', () => { throw new Error('denied'); }), 403);
  await saveFile(root, 'note.txt', 'hello', null);
  assert.deepEqual(await renameEntry(root, 'note.txt', 'docs/note.txt'), { path: 'docs/note.txt' });
  assert.equal((await readFile(root, 'docs/note.txt')).text, 'hello');
  await rejectsStatus(() => renameEntry(root, 'docs', 'docs/inner'), 400);
  await saveFile(root, 'docs/taken.txt', 'taken', null);
  await rejectsStatus(() => renameEntry(root, 'docs/note.txt', 'docs/taken.txt'), 409);
  await deleteEntry(root, 'docs/taken.txt');
  await saveFile(root, 'docs/other.txt', 'other', null);
  await rejectsStatus(() => deleteEntry(root, 'docs'), 409);
  await rejectsStatus(() => deleteEntry(root, 'docs/note.txt', () => { throw new Error('denied'); }), 403);
  assert.deepEqual(await deleteEntry(root, 'docs/note.txt'), { path: 'docs/note.txt' });
  await deleteEntry(root, 'docs/sub');
  await deleteEntry(root, 'docs/other.txt');
  await deleteEntry(root, 'docs');
  assert.deepEqual(await readdir(root), []);

  const outside = path.join(temporary, 'outside');
  await mkdir(outside);
  await writeFile(path.join(outside, 'private.txt'), 'private');
  await symlink(outside, path.join(root, 'redirect'), directoryLinkType);
  await rejectsStatus(() => renameEntry(root, 'redirect', 'moved'), 403);
  await rejectsStatus(() => deleteEntry(root, 'redirect'), 403);
  assert.equal(await readLocal(path.join(outside, 'private.txt'), 'utf8'), 'private');
});

test('uploads, downloads and verifies binary files in authenticated chunks', async (t) => {
  const { root } = await fixture(t);
  const payload = Buffer.from(Array.from({ length: 180_000 }, (_, index) => (index * 31 + 7) % 256));
  const digest = createHash('sha256').update(payload).digest('hex');
  const upload = await beginUpload(root, 'data.bin', { size: payload.length, sha256: digest, revision: null }, () => {}, 'guest-a');
  assert.equal(upload.chunkSize, 1024 * 1024);
  assert.equal(upload.received, 0);
  await rejectsStatus(() => uploadChunk(root, upload.uploadId, { offset: 1, data: Buffer.from([1]).toString('base64') }, () => {}, 'guest-a'), 409);
  const first = await uploadChunk(root, upload.uploadId, { offset: 0, data: payload.subarray(0, 100_000).toString('base64') }, () => {}, 'guest-a');
  assert.equal(first.received, 100_000);
  await rejectsStatus(() => uploadStatus(root, upload.uploadId, 'guest-b'), 403);
  assert.equal((await uploadStatus(root, upload.uploadId, 'guest-a')).received, 100_000);
  const second = await uploadChunk(root, upload.uploadId, { offset: 100_000, data: payload.subarray(100_000).toString('base64') }, () => {}, 'guest-a');
  assert.equal(second.received, payload.length);
  const finished = await finishUpload(root, upload.uploadId, () => {}, 'guest-a');
  const expectedRevision = createHash('sha256').update('data.bin').update('\0').update(payload).digest('hex');
  assert.equal(finished.revision, expectedRevision);
  assert.equal(finished.sha256, digest);
  assert.deepEqual(await readLocal(path.join(root, 'data.bin')), payload);
  assert.equal((await listFiles(root)).entries[0].size, payload.length);
  await rejectsStatus(() => readFile(root, 'data.bin'), 415);

  const info = await beginDownload(root, 'data.bin');
  assert.equal(info.size, payload.length);
  assert.equal(info.sha256, digest);
  assert.equal(info.revision, expectedRevision);
  const chunk = await downloadChunk(root, 'data.bin', 100_000, 65_536);
  assert.equal(chunk.data, payload.subarray(100_000, 165_536).toString('base64'));
  assert.equal(chunk.eof, false);
  const tail = await downloadChunk(root, 'data.bin', payload.length - 10, 100);
  assert.equal(tail.data, payload.subarray(payload.length - 10).toString('base64'));
  assert.equal(tail.eof, true);
  await rejectsStatus(() => downloadChunk(root, 'data.bin', payload.length + 1, 10), 400);
});

test('binary uploads enforce revisions, checksums, sizes and abort cleanup', async (t) => {
  const { root } = await fixture(t);
  const before = 'old';
  const opened = await readFile(root, 'existing.txt').catch(() => null);
  assert.equal(opened, null);
  const created = await saveFile(root, 'existing.txt', before, null);
  const replacement = Buffer.from('new binary bytes');
  const digest = createHash('sha256').update(replacement).digest('hex');
  await rejectsStatus(() => beginUpload(root, 'existing.txt', { size: replacement.length, sha256: digest, revision: 'a'.repeat(64) }, () => {}, 'guest'), 409);
  const upload = await beginUpload(root, 'existing.txt', { size: replacement.length, sha256: digest, revision: created.revision }, () => {}, 'guest');
  await uploadChunk(root, upload.uploadId, { offset: 0, data: replacement.toString('base64') }, () => {}, 'guest');
  const finished = await finishUpload(root, upload.uploadId, () => {}, 'guest');
  assert.equal(finished.revision, createHash('sha256').update('existing.txt').update('\0').update(replacement).digest('hex'));
  assert.deepEqual(await readLocal(path.join(root, 'existing.txt')), replacement);

  const bad = await beginUpload(root, 'broken.bin', { size: 3, sha256: '0'.repeat(64), revision: null }, () => {}, 'guest');
  await uploadChunk(root, bad.uploadId, { offset: 0, data: Buffer.from('abc').toString('base64') }, () => {}, 'guest');
  await rejectsStatus(() => finishUpload(root, bad.uploadId, () => {}, 'guest'), 422);
  await rejectsStatus(() => uploadStatus(root, bad.uploadId, 'guest'), 404);
  assert.equal(await readLocal(path.join(root, 'broken.bin')).catch(() => null), null);

  await rejectsStatus(() => beginUpload(root, 'huge.bin', { size: 500 * 1024 * 1024 + 1, sha256: '0'.repeat(64), revision: null }, () => {}, 'guest'), 413);
  const partial = await beginUpload(root, 'partial.bin', { size: 10, sha256: '0'.repeat(64), revision: null }, () => {}, 'guest');
  await uploadChunk(root, partial.uploadId, { offset: 0, data: Buffer.from('12345').toString('base64') }, () => {}, 'guest');
  assert.equal(await abortUpload(root, partial.uploadId, 'guest'), null);
  await rejectsStatus(() => uploadStatus(root, partial.uploadId, 'guest'), 404);
  assert.equal((await readdir(root)).filter(name => name.startsWith('.dsh-upload-')).length, 0);

  const stale = path.join(root, '.dsh-upload-01234567-89ab-cdef-0123-456789abcdef.part');
  await writeFile(stale, 'leftover');
  await utimes(stale, 1, 1);
  await listFiles(root);
  assert.equal(await readLocal(stale).catch(() => null), null);
});

test('a 500 MiB existing binary can be revision-checked and replaced without loading it into memory', async (t) => {
  const { root } = await fixture(t);
  const limit = 500 * 1024 * 1024;
  const archive = path.join(root, 'archive.bin');
  const sparse = await open(archive, 'w');
  await sparse.truncate(limit);
  await sparse.close();
  const expectedRevision = createHash('sha256').update('archive.bin').update('\0');
  const zeroes = Buffer.alloc(1024 * 1024);
  for (let written = 0; written < limit; written += zeroes.length) expectedRevision.update(zeroes);
  await rejectsStatus(() => beginUpload(root, 'archive.bin', {
    size: 1, sha256: '0'.repeat(64), revision: 'a'.repeat(64),
  }, () => {}, 'guest'), 409);
  const upload = await beginUpload(root, 'archive.bin', {
    size: 4, sha256: createHash('sha256').update('done').digest('hex'), revision: expectedRevision.digest('hex'),
  }, () => {}, 'guest');
  assert.equal(upload.received, 0);
  assert.equal(upload.chunkSize, 1024 * 1024);
  const chunk = await uploadChunk(root, upload.uploadId, {
    offset: 0, data: Buffer.from('done').toString('base64'),
  }, () => {}, 'guest');
  assert.equal(chunk.received, 4);
  assert.equal(chunk.size, 4);
  const finished = await finishUpload(root, upload.uploadId, () => {}, 'guest');
  assert.equal(finished.revision, hash('archive.bin', 'done'));
  assert.equal(await readLocal(archive, 'utf8'), 'done');

  const oversized = path.join(root, 'over-limit.bin');
  const tooBig = await open(oversized, 'w');
  await tooBig.truncate(limit + 1);
  await tooBig.close();
  await rejectsStatus(() => beginUpload(root, 'over-limit.bin', {
    size: 1, sha256: '0'.repeat(64), revision: 'a'.repeat(64),
  }, () => {}, 'guest'), 413);
});
