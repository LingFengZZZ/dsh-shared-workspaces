import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
const start = source.indexOf('    function createSha256() {')
const end = source.indexOf('    function sha256Fallback(bytes) {', start)
assert.ok(start >= 0 && end > start, 'browser SHA-256 implementation must be present')
const createSha256 = new Function(`${source.slice(start, end)}\nreturn createSha256`)()
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const corpus = Uint8Array.from({ length: 1024 * 1024 + 333 }, (_, index) => (index * 131 + 17 + (index >>> 8)) & 255)

test('browser incremental SHA-256 matches Node at padding and block boundaries', () => {
  const lengths = [0, 1, 2, 3, 54, 55, 56, 57, 63, 64, 65, 118, 119, 120, 127, 128, 129, 1025]
  for (const length of lengths) {
    const bytes = corpus.subarray(0, length)
    for (const step of [1, 2, 7, 64]) {
      const hash = createSha256()
      for (let offset = 0; offset < bytes.length; offset += step) hash.update(bytes.subarray(offset, offset + step))
      const expected = digest(bytes)
      assert.equal(hash.digest(), expected, `length ${length}, chunks of ${step}`)
      assert.equal(hash.digest(), expected, 'digest is repeatable')
      assert.throws(() => hash.update(bytes), /already finalized/)
    }
  }
})

test('browser SHA-256 keeps its state across varied chunks and typed-array views', () => {
  const hash = createSha256()
  let offset = 0
  let serial = 0
  while (offset < corpus.length) {
    const step = [1, 3, 55, 64, 65, 4093, 65537][serial++ % 7]
    hash.update(corpus.subarray(offset, offset + step))
    offset += step
  }
  assert.equal(hash.digest(), digest(corpus))

  const backing = Uint8Array.from({ length: 500 }, (_, index) => (index * 29 + 7) & 255)
  const view = backing.subarray(17, 338)
  assert.equal(createSha256().update(view).digest(), digest(view))
  assert.equal(createSha256().update(view.buffer).digest(), digest(backing))
})

test('large transfers use incremental hashing, segmented blobs and abortable requests', () => {
  const uploadAt = source.indexOf('async function uploadFiles(selected)')
  const downloadAt = source.indexOf('async function downloadFile(entry, path)', uploadAt)
  const cancelAt = source.indexOf('function cancelTransfer()', downloadAt)
  assert.ok(uploadAt > 0 && downloadAt > uploadAt && cancelAt > downloadAt)
  const upload = source.slice(uploadAt, downloadAt)
  const download = source.slice(downloadAt, cancelAt)
  assert.match(upload, /file\.size > 500 \* 1024 \* 1024/)
  assert.match(upload, /createSha256\(\)/)
  assert.match(upload, /file\.slice\(offset, end\)\.arrayBuffer\(\)/)
  assert.doesNotMatch(upload, /file\.arrayBuffer\(\)|const bytes = new Uint8Array/)
  assert.match(upload, /callControl\('uploadChunk'[^\n]+, signal\)/)
  assert.match(upload, /callControl\('finishUpload'[^\n]+, signal\)/)
  assert.match(upload, /abortUpload/)
  assert.match(download, /createSha256\(\)/)
  assert.match(download, /callControl\('beginDownload'[^\n]+, signal\)/)
  assert.match(download, /callControl\('downloadChunk'[^\n]+, signal\)/)
  assert.match(download, /new Blob\(parts,/)
  assert.doesNotMatch(download, /new Uint8Array\(total\)/)
  assert.match(download, /setTimeout\(resolve, 0\)/)
  assert.match(download, /hash\.digest\(\) !== expected/)
  assert.match(source, /transferAbort\.current\?\.abort\(\)/)
  assert.match(source, /t\(uploading\.phase === 'preparing' \? 'uploadPreparing' : 'uploading'/)
  assert.match(source, /onClick: cancelTransfer/)
})
