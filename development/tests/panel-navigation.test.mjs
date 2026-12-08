import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The "加入" panel once broke because openNavigation() treated every destination that was not a
// native shared conversation as a failed conversation open: it forced the panel back to the room
// view and attached "打不开这个对话". These assertions keep the panel-only destinations free of
// that error path.
const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

function section(startMarker, endMarker) {
  const start = source.indexOf(startMarker)
  assert.notEqual(start, -1, `${startMarker} must exist`)
  const end = source.indexOf(endMarker, start)
  assert.notEqual(end, -1, `${endMarker} must follow ${startMarker}`)
  return source.slice(start, end)
}

const openNavigation = section('function openNavigation(next) {', 'async function createConversation(shareId) {')

test('panel-only destinations are not reported as failed conversations', () => {
  const panelBranch = openNavigation.slice(0, openNavigation.indexOf('if (!workspace?.openSession)'))
  assert.match(panelBranch, /if \(next\.view !== 'conversations'\)/)
  assert.doesNotMatch(panelBranch, /error:/, 'setup, room and file views must not attach an error')
  assert.match(panelBranch, /showPanel\(\{ shareId: next\.shareId \?\? null, view: next\.view \?\? 'setup' \}\)/)
})

test('a missing uiWorkspace reports the native requirement, not a lost conversation', () => {
  const missing = openNavigation.slice(openNavigation.indexOf('if (!workspace?.openSession)'))
  assert.match(missing.slice(0, 400), /t\('nativeRequired'\)/)
})

test('the conversations view without an id resolves a conversation or explains the empty room', () => {
  assert.match(openNavigation, /firstConversationId\(next\.shareId\)/)
  assert.match(openNavigation, /notice: t\('conversationsEmpty'\)/)
})

test('returning from a native conversation lands on the room page', () => {
  const restore = section('function closeExternal(restore = false) {', 'let nativeFailure')
  assert.match(restore, /rooms\.navigate\(\{ shareId: entry\.shareId, view: 'room' \}\)/)
})

test('navigation notices are rendered without the success styling', () => {
  assert.match(source, /!notice && nav\.notice \? h\('div', \{ style: styles\.warning, role: 'status' \}, nav\.notice\) : null/)
})
