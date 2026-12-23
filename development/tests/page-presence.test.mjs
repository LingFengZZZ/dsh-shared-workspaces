import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The client is a browser module, so exercise its real presence controller with a tiny page,
// timer and room-store stand-in. This checks the events and cadence without a running desktop.
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
const start = client.indexOf('    function pagePresence() {')
const end = client.indexOf('\n    const sidebarSetupListeners', start)
assert.ok(start >= 0 && end > start, 'the page presence controller must be present')
const runPagePresence = new Function('rooms', 'list', 'callControl', 'document', 'window', 'crypto',
  `return (${client.slice(start, end).trim()})();`)
const roomStoreStart = client.indexOf('    function roomStore() {')
const roomStoreEnd = client.indexOf('\n    const rooms = roomStore()', roomStoreStart)
const runRoomStore = new Function('window', 'callControl', 'list', 'findRoom', 'messageOf',
  `return (${client.slice(roomStoreStart, roomStoreEnd).trim()})();`)

function harness(initial = [], pageNumber = 0) {
  let joined = initial
  let serial = 0
  const stateObservers = new Set()
  const events = new Map()
  const timers = new Map()
  const calls = []
  let refreshCalls = 0
  const listen = (scope, type, listener) => {
    const key = `${scope}:${type}`
    events.set(key, [...(events.get(key) ?? []), listener])
  }
  const unlisten = (scope, type, listener) => {
    const key = `${scope}:${type}`
    events.set(key, (events.get(key) ?? []).filter(item => item !== listener))
  }
  const document = {
    visibilityState: 'visible',
    addEventListener: (type, listener) => listen('document', type, listener),
    removeEventListener: (type, listener) => unlisten('document', type, listener),
  }
  const window = {
    addEventListener: (type, listener) => listen('window', type, listener),
    removeEventListener: (type, listener) => unlisten('window', type, listener),
    setInterval(callback, ms) { const id = ++serial; timers.set(id, { callback, ms }); return id },
    clearInterval(id) { timers.delete(id) },
  }
  const crypto = { randomUUID: () => `00000000-0000-4000-8000-${String(pageNumber || ++serial).padStart(12, '0')}` }
  const rooms = {
    getState: () => ({ joined }),
    // Polling subscriptions are deliberately absent: reporting presence must observe snapshots
    // without being able to start or keep alive the room status timer.
    observeState(listener) { stateObservers.add(listener); return () => stateObservers.delete(listener) },
    refresh() { refreshCalls++; return Promise.resolve() },
  }
  const callControl = (action, fields, signal, options) => {
    calls.push({ action, fields, signal, options })
    return Promise.resolve({ visible: fields.visible })
  }
  const fire = (scope, type, event = {}) => {
    for (const listener of events.get(`${scope}:${type}`) ?? []) listener(event)
  }
  const changeRooms = next => {
    joined = next
    for (const listener of [...stateObservers]) listener()
  }
  const controller = runPagePresence(rooms, value => value ?? [], callControl, document, window, crypto)
  return {
    controller, document, window, crypto, rooms, stateObservers, timers, calls, events, fire, changeRooms,
    refreshes: () => refreshCalls,
  }
}

const approved = (id, state = 'approved') => ({ id, state })

test('each page checks in independently on its own timer and announces its final departure', () => {
  const page = harness([approved('room-a')])
  page.controller.start()
  assert.equal(page.calls.length, 1, 'an already approved room starts reporting immediately')
  const first = page.calls[0]
  assert.equal(first.action, 'presence')
  assert.equal(first.fields.shareId, 'room-a')
  assert.match(first.fields.clientId, /^page-[0-9a-f-]{36}$/)
  assert.equal(first.fields.visible, true)
  assert.equal(first.fields.leave, undefined)
  assert.equal(first.options, undefined)
  assert.equal(page.refreshes(), 1, 'startup learns already-approved rooms with one state read')

  assert.equal(page.timers.size, 1)
  const [{ callback, ms }] = [...page.timers.values()]
  assert.equal(ms, 5_000)
  callback()
  assert.equal(page.calls.length, 2)
  assert.equal(page.calls[1].fields.clientId, first.fields.clientId, 'the same page keeps one lease')
  assert.equal(page.calls[1].fields.visible, true)

  page.document.visibilityState = 'hidden'
  page.fire('document', 'visibilitychange')
  assert.equal(page.calls.length, 3)
  assert.equal(page.calls[2].fields.visible, false)
  assert.equal(page.calls[2].fields.leave, undefined, 'background is a live lease, not departure')
  assert.equal(page.refreshes(), 1, 'going to the background adds no room polling')
  callback()
  assert.equal(page.calls[3].fields.visible, false, 'later background checks do not claim foreground activity')

  page.document.visibilityState = 'visible'
  page.fire('document', 'visibilitychange')
  assert.equal(page.calls[4].fields.visible, true)
  assert.equal(page.refreshes(), 2, 'returning refreshes rooms once without starting a poll')

  page.fire('window', 'pagehide')
  assert.equal(page.calls[5].fields.leave, true)
  assert.equal(page.calls[5].fields.visible, false)
  assert.deepEqual(page.calls[5].options, { keepalive: true }, 'closing the page sends a request that can outlive it')
  page.fire('window', 'pageshow')
  assert.equal(page.calls[6].fields.leave, undefined, 'a page restored from the browser cache reports again')
  assert.equal(page.calls[6].fields.visible, true)
  assert.equal(page.refreshes(), 3)

  page.controller.stop()
  const final = page.calls.at(-1)
  assert.equal(final.fields.leave, true, 'plugin cleanup also leaves the room')
  assert.deepEqual(final.options, { keepalive: true })
  assert.equal(page.timers.size, 0)
  assert.equal(page.stateObservers.size, 0)
  assert.equal([...page.events.values()].flat().length, 0, 'stopping removes every page listener and the room subscription')
})

test('an approval starts reporting at once; pending and unrelated changes do not add heartbeats', () => {
  const page = harness([approved('room-a'), approved('room-b', 'pending')])
  page.controller.start()
  assert.deepEqual(page.calls.map(call => call.fields.shareId), ['room-a'])
  const before = page.calls.length
  page.changeRooms([approved('room-a'), approved('room-b', 'pending'), { id: 'room-c', state: 'revoked' }])
  assert.equal(page.calls.length, before, 'pending and revoked rooms are not reported as joined')
  page.changeRooms([approved('room-a'), approved('room-b'), approved('room-c', 'revoked')])
  assert.deepEqual(page.calls.slice(before).map(call => call.fields.shareId), ['room-a', 'room-b'])
  assert.equal(page.calls.at(-1).fields.visible, true)
  page.controller.stop()
})

test('two open pages have separate leases and hiding one leaves the other active', () => {
  const first = harness([approved('room-a')], 1)
  const second = harness([approved('room-a')], 2)
  first.controller.start()
  second.controller.start()
  assert.notEqual(first.calls[0].fields.clientId, second.calls[0].fields.clientId, 'each page gets an independent identifier')
  first.document.visibilityState = 'hidden'
  first.fire('document', 'visibilitychange')
  assert.equal(first.calls.at(-1).fields.visible, false, 'hiding one page reports only that page as background')
  assert.equal(second.calls.length, 1, 'the other page does not inherit the first page visibility change')
  assert.equal(second.calls[0].fields.visible, true)
  first.controller.stop()
  second.controller.stop()
})

test('passive room observers do not start or keep alive the three-second status poll', async () => {
  const reads = []
  const timers = new Set()
  let serial = 0
  const window = {
    setInterval() { const id = ++serial; timers.add(id); return id },
    clearInterval(id) { timers.delete(id) },
  }
  const callControl = action => {
    reads.push(action)
    return Promise.resolve({ joined: reads.length === 1 ? [] : [{ id: 'room-a', state: 'approved' }] })
  }
  const store = runRoomStore(window, callControl, value => Array.isArray(value) ? value : [], () => undefined, String)
  let observed = 0
  const unobserve = store.observeState(() => { observed++ })
  assert.equal(timers.size, 0, 'merely observing snapshots schedules no poll')
  await store.refresh()
  assert.equal(observed, 1, 'the observer still receives the explicitly requested snapshot')
  assert.equal(timers.size, 0)

  const unsubscribe = store.subscribeState(() => {})
  assert.equal(timers.size, 1, 'a real UI subscriber is the only thing that starts polling')
  assert.equal(reads.at(-1), 'state')
  unsubscribe()
  assert.equal(timers.size, 0, 'closing the UI stops polling even while presence still observes')
  await store.refresh()
  assert.equal(observed, 2, 'presence keeps receiving room updates without owning a timer')
  unobserve()
  store.dispose()
})
