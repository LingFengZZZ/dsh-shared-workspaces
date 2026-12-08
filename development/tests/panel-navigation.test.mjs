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
  const restore = section('function closeExternal(restore = false) {', 'async function openNative')
  assert.match(restore, /rooms\.navigate\(\{ shareId: entry\.shareId, view: 'room' \}\)/)
})

test('navigation notices are rendered without the success styling', () => {
  assert.match(source, /!notice && nav\.notice \? h\('div', \{ style: styles\.warning, role: 'status' \}, nav\.notice\) : null/)
})

const openNative = section('async function openNative(next, sessions, workspace, signal) {', 'function openNavigation(next) {')

test('a DSH build without the external Session API is detected before it is called', () => {
  assert.match(openNative, /typeof sessions\?\.registerExternalSession !== 'function'/)
  assert.match(openNative, /return fail\('unsupported'\)/)
  const guard = openNative.indexOf("return fail('unsupported')")
  const call = openNative.indexOf('sessions.registerExternalSession({')
  assert.ok(guard !== -1 && call !== -1 && guard < call, 'the capability check must precede the call')
})

test('a rejected registration keeps its real message for the panel and the log', () => {
  assert.match(openNative, /logDebug\('openNative:registerFailed', messageOf\(error\)\)/)
  assert.match(openNative, /return fail\('register', messageOf\(error\)\)/)
  assert.match(openNative, /const fail = \(failure, error\) => \(\{ opened: false, failure/)
})

test('missing core support is explained as a core patch, not as a lost conversation', () => {
  assert.match(source, /function nativeFailureText\(failure, detail\)/)
  assert.match(source, /if \(failure === 'unsupported'\) return `\$\{t\('corePatchRequired'\)\}\$\{reason\}`/)
  assert.match(source, /if \(failure === 'register'\) return `\$\{t\('corePatchRequired'\)\} \[register\]\$\{reason\}`/)
  assert.match(source, /corePatchRequired: '[^']*核心补丁/)
})

test('the room page carries the hint and the panel receives the capability probe', () => {
  assert.match(source, /readable && nativeCapable && !nativeCapable\(\) \? h\('div', \{ style: styles\.warning, role: 'status' \}, t\('corePatchRequired'\)\) : null/)
  assert.match(source, /nativeCapable: \(\) => typeof ctx\.get\('sessions'\)\?\.registerExternalSession === 'function'/)
})

test('a failed state poll does not eject the reader from the shared conversation', () => {
  const applyState = section('const applyState = next => {', 'function readIndex(current, id) {')
  assert.match(applyState, /if \(navigation\.shareId !== null && !snapshot\.error && !canRead\(navigation\.shareId\)\)/)
})
