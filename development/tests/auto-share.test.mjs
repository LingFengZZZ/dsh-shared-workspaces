import assert from 'node:assert/strict'
import test from 'node:test'
import { createCollaboration } from '../src/collaboration.mjs'
import { createSessions } from '../src/sessions.mjs'
import { workspaceChangeFromEvent } from '../src/index.js'

const run = (node, action, params = {}) => node.owner({ action, ...params })
const flush = () => new Promise(resolve => setImmediate(resolve))

async function until(read, message) {
  for (let attempt = 0; attempt < 100; attempt++) {
    await flush()
    const value = await read()
    if (value) return value
  }
  assert.fail(message)
}

function fixture(t, { store } = {}) {
  let now = 60_000
  let serial = 0
  let afterCreate
  const workspaces = []
  const restored = []
  const released = []
  const allowed = []
  const servers = new Map()
  const nodes = []
  let hostIndex = 0
  const ws = { id: 'workspace-a', path: 'G:\\projects\\sample', title: 'Sample',
    sessionIds: ['old'], archivedSessionIds: new Set() }
  const rows = new Map([['old', { sessionId: 'old', projections: { values: { title: 'Earlier topic' } } }]])
  const hostStore = store ?? { pin: 'a'.repeat(64) }
  const guestStore = { pin: 'b'.repeat(64) }

  function addSession(id, title, origin) {
    ws.sessionIds.push(id)
    rows.set(id, { sessionId: id, ...(origin ? { origin } : {}),
      ...(title === undefined ? {} : { projections: { values: { title } } }) })
  }

  const sessions = {
    async snapshot(workspace) {
      return workspace.sessionIds.filter(id => rows.has(id) && rows.get(id).origin !== 'subagent')
        .map(id => ({ id, title: rows.get(id).projections?.values?.title || 'Untitled conversation', throughSeq: -1 }))
    },
    async describe(ids) {
      return ids.filter(id => rows.has(id) && rows.get(id).origin !== 'subagent').map(id => ({
        id, title: rows.get(id).projections?.values?.title?.trim() || 'Untitled conversation',
      }))
    },
    async readNativePage() { return { entries: [], nextCursor: null, hasMore: false } },
    async create(_workspaceId, title, guard) {
      guard?.()
      const id = `remote-${++serial}`
      addSession(id, title)
      afterCreate?.(id)
      restored.push(id)
      return { id, title }
    },
    async read() { return [] },
    async prompt() { return { accepted: true } },
    restore(id) { restored.push(id) },
    allow(id) { allowed.push(id) },
    release(id) { released.push(id) },
  }
  const files = {
    validateRoot: async () => {},
    listFiles: async () => ({ entries: [] }),
    readFile: async () => ({ text: '', revision: '1' }),
    saveFile: async (_root, _path, text, _revision, guard) => { guard(); return { revision: '2' } },
  }

  function node(storage, address) {
    let workspaceListener
    const instance = createCollaboration({
      workspaces: { get: id => id === ws.id ? ws : undefined, list: () => [ws],
        get archivedSessionIds() { return ws.archivedSessionIds } },
      files, sessions, now: () => now,
      persistence: {
        identity: async () => ({ pin: storage.pin }),
        load: async () => structuredClone(storage.data),
        save: async data => { storage.data = structuredClone(data) },
      },
      subscribeWorkspaceChanges: handler => {
        workspaceListener = handler
        return () => { if (workspaceListener === handler) workspaceListener = undefined }
      },
      network: {
        tailAddress: async () => address(),
        listOverlayInterfaces: async () => [],
        async listen(host, port, dispatch, mode, identity) {
          const key = `${host}:${port}`
          const server = { dispatch, pin: identity?.pin }
          servers.set(key, server)
          return { address: host, port, mode, pin: identity.pin,
            close: async () => { if (servers.get(key) === server) servers.delete(key) } }
        },
        async callPeer(peer, request, source) {
          const server = servers.get(`${peer.address}:${peer.port}`)
          if (!server) throw new Error('Host unavailable.')
          return server.dispatch(request, source)
        },
      },
    })
    nodes.push(instance)
    workspaces.push({ instance, emit: change => {
      assert.equal(typeof workspaceListener, 'function', 'the collaboration service should listen for workspace changes')
      workspaceListener(change)
    } })
  }

  const hostAddress = () => '100.64.0.1'
  const guestAddress = () => '100.64.0.2'
  node(hostStore, hostAddress)
  node(guestStore, guestAddress)
  const f = {
    ws, hostStore, guestStore, restored, released, allowed, addSession,
    get hostNode() { return workspaces[hostIndex] },
    get guestNode() { return workspaces[1] },
    get host() { return workspaces[hostIndex].instance },
    get guest() { return workspaces[1].instance },
    setAfterCreate: callback => { afterCreate = callback },
    tick: milliseconds => { now += milliseconds },
    async restartHost() {
      await f.host.close()
      node(hostStore, hostAddress)
      hostIndex = workspaces.length - 1
      await f.host.ready
    },
    async refreshGuest() {
      for (let attempt = 0; attempt < 8; attempt++) {
        f.tick(16_000)
        await run(f.guest, 'state')
        await flush()
        const current = (await run(f.guest, 'state')).joined[0]
        if (current?.state === 'approved') return current
      }
      assert.fail('Guest did not become approved')
    },
    async pair() {
      await run(f.host, 'start', { mode: 'tailscale', address: '100.64.0.1', port: 47821 })
      const room = await run(f.host, 'share', { workspaceId: ws.id })
      const local = await run(f.guest, 'join', { invite: room.invite, label: 'Guest' })
      const device = (await run(f.host, 'state')).requests[0]
      await run(f.host, 'pairApprove', { id: device.id })
      await f.refreshGuest()
      return { room, local, device }
    },
    async list(local) {
      return run(f.guest, 'conversations', { shareId: local.id })
    },
    async waitForConversation(local, sessionId) {
      return until(async () => (await f.list(local)).find(item => item.id === sessionId), `Conversation ${sessionId} was not shared automatically`)
    },
  }
  t.after(() => Promise.all(nodes.map(instance => instance.close().catch(() => {}))))
  return f
}

test('native workspace events are accepted only for ordinary workspace records', () => {
  assert.deepEqual(workspaceChangeFromEvent({
    domain: 'workspace', table: 'workspaces', operation: 'put', key: 'workspace-a',
    value: { sessionIds: ['old', 'new-chat', null, 7] },
  }), { workspaceId: 'workspace-a', sessionIds: ['old', 'new-chat'] })
  for (const event of [
    undefined,
    { domain: 'session', table: 'workspaces', operation: 'put', key: 'a', value: { sessionIds: [] } },
    { domain: 'workspace', table: 'settings', operation: 'put', key: 'a', value: { sessionIds: [] } },
    { domain: 'workspace', table: 'workspaces', operation: 'remove', key: 'a', value: { sessionIds: [] } },
    { domain: 'workspace', table: 'workspaces', operation: 'put', key: 3, value: { sessionIds: [] } },
    { domain: 'workspace', table: 'workspaces', operation: 'put', key: 'a', value: { sessionIds: 'not-a-list' } },
  ]) assert.equal(workspaceChangeFromEvent(event), null)
})

test('new conversations created on the host join an active share as live conversations', async t => {
  const f = fixture(t)
  const { local } = await f.pair()
  const initial = await f.list(local)
  assert.equal(initial.length, 1)
  assert.equal(initial[0].history, true)
  assert.notEqual(initial[0].id, 'old')
  assert.deepEqual(f.restored, [])

  f.addSession('host-new', 'Design review')
  f.hostNode.emit({ workspaceId: f.ws.id, sessionIds: [...f.ws.sessionIds] })
  const created = await f.waitForConversation(local, 'host-new')
  assert.deepEqual(created, { id: 'host-new', title: 'Design review' })
  assert.deepEqual(f.restored, ['host-new'])
  assert.deepEqual((await run(f.guest, 'conversation', { shareId: local.id, conversationId: 'host-new' })).id, 'host-new')
  assert.ok(f.allowed.includes('host-new'))

  // Repeating the same workspace update must be harmless, and the original session stays history.
  f.hostNode.emit({ workspaceId: f.ws.id, sessionIds: [...f.ws.sessionIds] })
  await flush()
  const repeated = await f.list(local)
  assert.equal(repeated.length, 2)
  assert.equal(repeated.find(item => item.id !== 'host-new').history, true)
  assert.deepEqual(f.restored, ['host-new'])

  // Archived and subagent sessions never become shared merely because they appear in the registry.
  f.addSession('archived-new', 'Archived')
  f.ws.archivedSessionIds.add('archived-new')
  f.addSession('internal-subagent', 'Internal worker', 'subagent')
  f.hostNode.emit({ workspaceId: f.ws.id, sessionIds: [...f.ws.sessionIds] })
  for (let index = 0; index < 20; index++) await flush()
  const afterHidden = await f.list(local)
  assert.equal(afterHidden.length, 2)
  assert.equal(afterHidden[0].history, true)
  assert.deepEqual(afterHidden[1], { id: 'host-new', title: 'Design review' })
  assert.deepEqual(f.restored, ['host-new'])
})

test('a guest-created conversation is shared once with its requested title', async t => {
  const f = fixture(t)
  const { room, local, device } = await f.pair()
  await run(f.host, 'grant', { id: device.id, permission: 'newConversation', enabled: true })
  f.setAfterCreate(() => f.hostNode.emit({ workspaceId: f.ws.id, sessionIds: [...f.ws.sessionIds] }))

  const created = await run(f.guest, 'newConversation', { shareId: local.id, title: 'Guest proposal' })
  assert.equal(created.id, 'remote-1')
  const shared = await f.waitForConversation(local, 'remote-1')
  assert.deepEqual(shared, { id: 'remote-1', title: 'Guest proposal' })
  assert.equal((await f.list(local)).filter(item => item.id === 'remote-1').length, 1)
  assert.equal(f.restored.filter(id => id === 'remote-1').length, 1)
  assert.equal(f.hostStore.data.hosted.find(item => item.id === room.id).conversations
    .filter(item => item.sessionId === 'remote-1').length, 1)
})

test('automatic sharing survives pause and restart without sharing chats created while paused', async t => {
  const f = fixture(t)
  const { room, local } = await f.pair()
  f.addSession('native-live', 'Native live')
  f.hostNode.emit({ workspaceId: f.ws.id, sessionIds: [...f.ws.sessionIds] })
  await f.waitForConversation(local, 'native-live')
  assert.deepEqual(f.hostStore.data.hosted[0].conversations.find(item => item.sessionId === 'native-live'),
    { id: 'native-live', sessionId: 'native-live', title: 'Native live' })

  await run(f.host, 'pause', { shareId: room.id })
  f.addSession('while-paused', 'Private pause')
  f.hostNode.emit({ workspaceId: f.ws.id, sessionIds: [...f.ws.sessionIds] })
  for (let index = 0; index < 20; index++) await flush()
  assert.deepEqual(f.hostStore.data.hosted[0].conversations.map(item => item.sessionId), ['old', 'native-live'])

  await f.restartHost()
  const paused = await run(f.host, 'state')
  assert.equal(paused.hosted[0].paused, true)
  assert.deepEqual(paused.hosted[0].sessionIds, ['old', 'native-live'])
  assert.ok(!paused.hosted[0].sessionIds.includes('while-paused'))
  f.restored.length = 0
  await run(f.host, 'start', { mode: 'tailscale', address: '100.64.0.1', port: 47821 })
  await run(f.host, 'restore', { shareId: room.id })
  assert.ok(f.restored.includes('native-live'))
  assert.ok(!f.restored.includes('while-paused'))
  assert.deepEqual(f.restored, ['native-live'])

  await f.refreshGuest()
  f.addSession('after-restore', 'Shared again')
  f.hostNode.emit({ workspaceId: f.ws.id, sessionIds: [...f.ws.sessionIds] })
  await f.waitForConversation(local, 'after-restore')
  const visible = await f.list(local)
  assert.equal(visible.length, 3)
  assert.equal(visible[0].history, true)
  assert.deepEqual(visible.slice(1).map(item => item.id), ['native-live', 'after-restore'])
  assert.deepEqual(f.restored, ['native-live', 'after-restore'])

  await run(f.host, 'unshare', { shareId: room.id })
  assert.ok(f.released.includes('native-live'))
  assert.ok(f.released.includes('after-restore'))
  assert.ok(!f.released.includes('while-paused'))
})

test('automatic sharing respects the existing 64-live-conversation limit', async t => {
  const ids = Array.from({ length: 64 }, (_, index) => `live-${index}`)
  const workspaceId = 'workspace-full'
  const roomId = '11111111-1111-4111-8111-111111111111'
  const store = {
    pin: 'a'.repeat(64),
    data: {
      version: 1,
      hosted: [{
        id: roomId, workspaceId, title: 'Full room', hostName: 'Host', path: 'G:\\projects\\sample',
        endpoint: { mode: 'tailscale', address: '100.64.0.1', port: 47821 },
        cursorKey: 'A'.repeat(43),
        conversations: ids.map(id => ({ id, sessionId: id, title: `Title ${id}` })),
        devices: [],
      }],
      joined: [],
    },
  }
  const f = fixture(t, { store })
  f.ws.id = workspaceId
  f.ws.sessionIds.splice(0, f.ws.sessionIds.length, ...ids)
  await f.host.ready
  await run(f.host, 'start', { mode: 'tailscale', address: '100.64.0.1', port: 47821 })
  const restoredRoom = await run(f.host, 'restore', { shareId: roomId })
  assert.equal(restoredRoom.paused, false)
  f.restored.length = 0

  f.addSession('live-overflow', 'One too many')
  f.hostNode.emit({ workspaceId, sessionIds: [...f.ws.sessionIds] })
  for (let index = 0; index < 30; index++) await flush()
  assert.deepEqual(f.restored, [])
  assert.deepEqual(f.hostStore.data.hosted[0].conversations.map(item => item.id), ids)
  assert.deepEqual((await run(f.host, 'state')).hosted[0].sessionIds, ids)
})

test('DSH integration looks up fresh, trimmed titles and excludes subagent sessions', async () => {
  let listCalls = 0
  const controller = {
    async list() {
      listCalls++
      return { items: [
        { sessionId: 'named', projections: { values: { title: '  Named chat  ' } } },
        { sessionId: 'blank', projections: { values: { title: '   ' } } },
        { sessionId: 'worker', origin: 'subagent', projections: { values: { title: 'Private worker' } } },
        { sessionId: 'not-requested', projections: { values: { title: 'Other' } } },
      ] }
    },
  }
  const sessions = createSessions({
    sessionController: controller,
    tools: { guard: () => () => {} },
  })
  assert.deepEqual(await sessions.describe(['named', 'blank', 'worker', 'missing']), [
    { id: 'named', title: 'Named chat' },
    { id: 'blank', title: 'Untitled conversation' },
  ])
  assert.equal(listCalls, 1)
  assert.deepEqual(await sessions.describe([]), [])
  assert.equal(listCalls, 1)
  sessions.close()
})
