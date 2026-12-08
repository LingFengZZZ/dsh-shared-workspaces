import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Borrowed from the official mobile plugin: the host keeps a last-write-wins read watermark per
// conversation, a paired device advances it when it opens the conversation, and the owner's client
// clears the unread dot with a transient retain/release instead of inventing its own unread state.
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
const host = await readFile(new URL('../src/collaboration.mjs', import.meta.url), 'utf8')

test('the owner state carries read watermarks per conversation', () => {
  assert.match(host, /readMarks: \[\.\.\.shares\.values\(\)\]/)
  assert.match(host, /readAt: item\.readAt/)
})

test('a paired device marks the conversation read after opening it', () => {
  assert.match(client, /if \(share\.role !== 'owner'\) \{\n\s+void callControl\('markRead', \{ shareId: share\.id, conversationId: item\.id \}\)\.catch\(\(\) => \{\}\)/)
})

test('the owner clears unread by a transient retain/release', () => {
  assert.match(client, /const reference = sessions\.retain\(mark\.sessionId, \{ source: 'shared-workspaces' \}\)/)
  assert.match(client, /reference\?\.release\?\.\(\)/)
  assert.match(client, /readMarks: list\(data\?\.readMarks\)/)
  assert.match(client, /function applyReadMarks\(marks\)/)
})

test('watermarks are last-write-wins on the host', () => {
  assert.match(host, /item\.readAt = Math\.max\(typeof item\.readAt === 'number' \? item\.readAt : 0, at\)/)
})
