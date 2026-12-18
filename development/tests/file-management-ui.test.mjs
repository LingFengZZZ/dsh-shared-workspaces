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

test('shared conversation watch prefers the SSE stream and keeps the long-poll fallback', () => {
  assert.match(source, /async function\* streamControl\(action, fields, signal\)/)
  assert.match(source, /streamControl\('conversationStream'/)
  assert.match(source, /callControl\('conversationHead'/)
  assert.match(source, /supportsConversationStream/)
  assert.match(source, /supportsConversationHead/)
  assert.match(source, /let longPoll = !supportsConversationStream/)
  assert.match(source, /unknown collaboration operation|Unknown collaboration operation/)
})

test('shared conversation prompt forwards steer mode and inline image blocks', () => {
  assert.match(source, /async prompt\(text, requestId, promptSignal, mode, images\)/)
  assert.match(source, /mode === 'steer' \? \{ mode: 'steer' \}/)
  assert.match(source, /part\?\.type === 'image'/)
  assert.match(source, /source\.prompt\(text, id, signal, _mode, images\)/)
})

test('shared conversation stream requests frame batches and unwraps batch envelopes', () => {
  assert.match(source, /frameBatch: true/)
  assert.match(source, /frame\?\.type === 'batch'/)
  assert.match(source, /for \(const item of incoming\)/)
})

test('shared conversation adapter forwards stop and attachment reads', () => {
  assert.match(source, /async cancel\(\)/)
  assert.match(source, /callControl\('cancelTurn'/)
  assert.match(source, /async readAttachment\(attachment\)/)
  assert.match(source, /callControl\('readAttachment'/)
})
