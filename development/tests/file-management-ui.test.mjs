import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

test('the file browser wires every new file management action', () => {
  for (const action of [
    'listFiles', 'readFile', 'saveFile', 'createFolder', 'renameEntry', 'deleteEntry',
    'beginUpload', 'uploadChunk', 'uploadStatus', 'finishUpload', 'abortUpload',
    'beginDownload', 'downloadChunk',
  ]) {
    assert.ok(source.includes(`callControl('${action}'`), `client must call ${action}`)
  }
})

test('the file browser keeps paging, conflict recovery and binary transfer controls', () => {
  assert.match(source, /limit: 200/)
  assert.match(source, /nextCursor/)
  assert.match(source, /fileHasMore/)
  assert.match(source, /async function loadMoreFiles\(\)/)
  assert.match(source, /async function uploadFiles\(selected\)/)
  assert.match(source, /async function downloadFile\(entry, path\)/)
  assert.match(source, /async function reloadFileConflict\(\)/)
  assert.match(source, /async function overwriteFileConflict\(\)/)
  assert.match(source, /async function saveConflictCopy\(\)/)
  assert.match(source, /t\('saveCopy'\)/)
  assert.match(source, /permissions\.manage/)
  assert.match(source, /sha256Fallback/)
})

test('shared conversations negotiate capabilities and track pending prompt status', () => {
  assert.match(source, /callControl\('hello'/)
  assert.match(source, /supportsStreamDelta/)
  assert.match(source, /streamDelta: true/)
  assert.match(source, /\.delta/)
  assert.match(source, /callControl\('promptStatus'/)
  assert.match(source, /callControl\('cancelPrompt'/)
  assert.match(source, /promptBadgeStore/)
  assert.match(source, /promptWaiting/)
})
