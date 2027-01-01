import assert from 'node:assert/strict'
import test from 'node:test'
import { hostname, networkInterfaces } from 'node:os'
import { createCollaboration } from '../src/collaboration.mjs'
import { isPublicIpv6, problem } from '../src/transport.mjs'
import { readFileSync } from 'node:fs'

const collaborationSource = readFileSync(new URL('../src/collaboration.mjs', import.meta.url), 'utf8')
const indexSource = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8')

const denied = { edit: false, manage: false, newConversation: false, changeModel: false, chat: false, reasoning: false }
const run = (node, action, fields) => node.owner({ action, ...fields })
const reject = (promise, status) => assert.rejects(promise, { status })
const flush = () => new Promise(resolve => setImmediate(resolve))
const deferred = () => Promise.withResolvers()

function fixture({ files: fileOverrides, sessions: sessionOverrides, collaboration: collaborationOptions = {} } = {}) {
  let time = 60_000
  let serial = 0
  const servers = new Map()
  const streamServers = new Map()
  const main = { id: 'workspace-a', path: 'G:\\projects\\a', title: 'A', sessionIds: ['host-private-a', 'host-private-b'] }
  const other = { id: 'workspace-b', path: 'G:\\projects\\b', title: 'B', sessionIds: ['outside-private'] }
  const archived = []
  const archiveHooks = []
  const workspaces = { list: () => [main, other], get: id => [main, other].find(ws => ws.id === id), archivedSessionIds: archived }
  const records = []
  const snapshots = []
  const pageReads = []
  const prompts = []
  const changes = []
  const userMessageHooks = []
  const files = {
    validateRoot: async () => {},
    listFiles: async root => [{ name: root.endsWith('\\a') ? 'a.txt' : 'b.txt' }],
    readFile: async (_root, path) => { if (path === 'missing') throw problem(404, 'File not found.'); return { text: 'demo', revision: 'rev1' } },
    saveFile: async (_root, _path, _text, _revision, guard) => { guard(); return { revision: 'rev2' } },
    ...fileOverrides,
  }
  const nativeMessageIds = new Map()
  const messageIdKey = (sessionId, rpcId) => `${sessionId}\u0000${rpcId}`
  const sessions = {
    snapshot: async ws => {
      snapshots.push(ws.id)
      return ws.sessionIds.map(id => ({ id, title: `Title for ${id.at(-1)}`, throughSeq: 12 }))
    },
    // Shared conversations read native event pages only; the fixture mirrors that shape.
    readNativePage: async (id, args) => {
      pageReads.push({ id, ...args })
      const older = args.cursor === 7
      return {
        entries: [{ type: 'event', sharedOffset: 0, sharedEnd: 5,
          event: { type: 'user/message', seq: older ? 5 : 60, time: 0, surfaceOp: 'append',
            data: { id: `m-${older ? 'old' : 'new'}`, role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: older ? 'Older' : 'Recent' }] } } }],
        nextCursor: older ? null : 7,
        hasMore: !older,
      }
    },
    read: async () => [],
    create: async (workspaceId, title, guard) => {
      guard()
      const id = `live-${++serial}`
      workspaces.get(workspaceId).sessionIds.push(id)
      return { id, title }
    },
    modelOptions: async () => ({
      groups: [{ id: 'p1', name: 'Provider One', models: [{ id: 'm1', name: 'Model One' }] }],
      current: { provider: 'p1', model: 'm1' },
    }),
    changeModel: async (sessionId, selection, guard) => {
      guard()
      changes.push({ sessionId, provider: selection.provider, model: selection.model })
      return {
        groups: [{ id: 'p1', name: 'Provider One', models: [{ id: 'm1', name: 'Model One' }, { id: 'm2', name: 'Model Two' }] }],
        current: { provider: selection.provider, model: selection.model },
      }
    },
    prompt: async (id, text, requestId, guard, options = {}) => {
      guard()
      const row = { id, text, requestId }
      if (options.mode === 'steer') row.mode = 'steer'
      if (Array.isArray(options.images) && options.images.length > 0) row.images = options.images
      prompts.push(row)
      return { accepted: true }
    },
    observeUserMessages: handler => { userMessageHooks.push(handler); return () => {} },
    messageIds: async (sessionId, rpcIds) => new Map(rpcIds
      .map(rpcId => [rpcId, nativeMessageIds.get(messageIdKey(sessionId, rpcId))])
      .filter(([, messageId]) => messageId !== undefined)),
    ...sessionOverrides,
  }
  const makeNode = address => createCollaboration({ workspaces, files, sessions, now: () => time,
    subscribeWorkspaceArchive: handler => { archiveHooks.push(handler); return () => {} },
    ...collaborationOptions, network: {
    tailAddress: async () => address,
    listen: async (host, port, dispatch, _mode, identity, streamDispatch) => {
      servers.set(host, dispatch)
      if (typeof streamDispatch === 'function') streamServers.set(host, streamDispatch)
      return {
        address: host, port,
        ...(identity ? { pin: identity.pin } : {}),
        close: async () => { servers.delete(host); streamServers.delete(host) },
      }
    },
    callPeer: async (endpoint, input, source) => {
      const dispatch = servers.get(endpoint.address)
      const record = { input: structuredClone(input), source }
      records.push(record)
      if (!dispatch) throw problem(503, 'Offline.')
      record.result = await dispatch(input, source)
      return record.result
    },
    callPeerStream: async (endpoint, input, source, options = {}) => {
      const dispatch = streamServers.get(endpoint.address)
      if (!dispatch) throw problem(503, 'Offline.')
      await dispatch(input, source, async frame => {
        await options.onFrame?.(frame)
        return true
      }, options.signal)
    },
  } })
  const f = { host: makeNode('100.64.0.1'), guest: makeNode('100.64.0.2'), guestTwo: makeNode('100.64.0.3'),
    main, other, archived, archiveHooks, records, snapshots, pageReads, prompts, changes, userMessageHooks,
    nativeMessageIds,
    emitUserMessage: (sessionId, rpcId, messageId) => {
      if (messageId !== undefined) nativeMessageIds.set(messageIdKey(sessionId, rpcId), messageId)
      for (const hook of userMessageHooks) hook({ sessionId, rpcId, ...(messageId === undefined ? {} : { messageId }) })
    },
    tick: ms => { time += ms } }
  f.hostCall = (action, fields) => run(f.host, action, fields)
  f.open = workspace => f.hostCall('share', { workspaceId: workspace.id })
  return f
}

async function connect(f, share, node = f.guest, label = 'Guest one', approve = true) {
  const joined = await run(node, 'join', { invite: share.invite, label })
  const request = (await f.hostCall('state')).requests.find(item => item.label === label)
  assert.ok(request)
  if (approve) await f.hostCall('pairApprove', { id: request.id })
  if (approve) await f.hostCall('grant', { id: request.id, permission: 'chat', enabled: true })
  await run(node, 'state')
  await flush()
  return { request, joined, call: (action, fields) => run(node, action, { shareId: joined.id, ...fields }) }
}

async function start(f) {
  await f.hostCall('start')
  return f.open(f.main)
}

test('room snapshots every existing member once, keeps bodies lazy and seals history cursors', async () => {
  const f = fixture()
  await f.hostCall('start')
  const [first, second] = await Promise.all([f.open(f.main), f.open(f.main)])
  assert.equal(first.id, second.id)
  assert.deepEqual(f.snapshots, [f.main.id])
  f.main.sessionIds.push('session-after-opening')
  const third = await f.open(f.main)
  assert.equal(third.id, first.id)
  assert.deepEqual(f.snapshots, [f.main.id])
  const { call, request } = await connect(f, third)
  const cards = await call('conversations')
  assert.deepEqual(cards.map(({ title, history }) => ({ title, history })), [{ title: 'Title for a', history: true }, { title: 'Title for b', history: true }])
  assert.equal(JSON.stringify(cards).includes('host-private-'), false)
  assert.equal(JSON.stringify(cards).includes('throughSeq'), false)
  assert.deepEqual(f.pageReads, [])
  await reject(call('conversation', { conversationId: 'host-private-a' }), 404)
  const recent = await call('conversation', { conversationId: cards[0].id })
  assert.equal(recent.entries.length, 1)
  assert.equal(recent.entries[0].event.data.content[0].text, 'Recent')
  assert.equal(typeof recent.nextCursor, 'string')
  assert.notEqual(recent.nextCursor, '7')
  assert.deepEqual(f.pageReads[0], { id: 'host-private-a', throughSeq: 12, cursor: undefined, reasoning: false })
  await reject(call('conversation', { conversationId: cards[1].id, cursor: recent.nextCursor }), 400)
  await reject(call('conversation', { conversationId: cards[0].id, cursor: 7 }), 400)
  await reject(call('conversation', { conversationId: cards[0].id, cursor: `${recent.nextCursor}A` }), 400)
  const older = await call('conversation', { conversationId: cards[0].id, cursor: recent.nextCursor })
  assert.equal(older.entries[0].event.data.content[0].text, 'Older')
  assert.equal(older.nextCursor, null)
  assert.deepEqual(f.pageReads[1], { id: 'host-private-a', throughSeq: 12, cursor: 7, reasoning: false })
  await f.hostCall('grant', { id: request.id, permission: 'changeModel', enabled: true })
  f.tick(15_000)
  await run(f.guest, 'state')
  await flush()
  const beforeDetach = (await run(f.guest, 'state')).joined[0].catalogRevision
  assert.match(beforeDetach, /^[A-Za-z0-9_-]{43}$/)
  assert.equal((await f.hostCall('state')).hosted[0].catalogRevision, beforeDetach)
  f.main.sessionIds = f.main.sessionIds.filter(id => id !== 'host-private-a')
  assert.equal((await call('conversations')).length, 1)
  await reject(call('conversation', { conversationId: cards[0].id }), 404)
  const afterDetach = (await f.hostCall('state')).hosted[0].catalogRevision
  assert.notEqual(beforeDetach, afterDetach)
  const changed = f.records.at(-1).result
  assert.equal(changed.catalogRevision, afterDetach)
  assert.match(changed.folders[0].id, /^folder-[A-Za-z0-9_-]{24}$/)
  assert.equal(changed.folders[0].name, 'a')
  assert.equal((await run(f.guest, 'state')).joined[0].catalogRevision, afterDetach)
  await flush()
  f.tick(15_000)
  await run(f.guest, 'state')
  await flush()
  const unchangedRoom = f.records.at(-1).result
  assert.equal(unchangedRoom.unchanged, true)
  assert.deepEqual(unchangedRoom.folders, changed.folders)
  assert.equal(unchangedRoom.selfName, 'Guest one')
  assert.equal(typeof unchangedRoom.hostName, 'string')
  assert.equal(unchangedRoom.authorsRevision, undefined)
})

test('permissions are independent, scoped, and compatible with legacy writable clients', async () => {
  const f = fixture()
  const share = await start(f)
  const secondShare = await f.open(f.other)
  const outside = await f.hostCall('newConversation', { shareId: secondShare.id, title: 'Outside' })
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Live' })
  const { request, call, joined } = await connect(f, share)
  assert.deepEqual({ edit: joined.permissions.edit, newConversation: joined.permissions.newConversation, changeModel: joined.permissions.changeModel }, { edit: false, newConversation: false, changeModel: false })
  const joinedPermissions = (await run(f.guest, 'state')).joined[0].permissions
  assert.deepEqual({ edit: joinedPermissions.edit, newConversation: joinedPermissions.newConversation, changeModel: joinedPermissions.changeModel }, { edit: false, newConversation: false, changeModel: false })
  await reject(call('newConversation', { title: 'New' }), 403)
  await reject(call('saveFile', { path: 'a.txt', text: 'x' }), 403)
  await reject(call('models', { conversationId: live.id }), 403)
  await reject(call('changeModel', { conversationId: live.id, provider: 'p1', model: 'm2' }), 403)
  const granted = await f.hostCall('grant', { id: request.id, permission: 'newConversation', enabled: true })
  assert.deepEqual(granted.permissions, { ...denied, newConversation: true, chat: true })
  const created = await call('newConversation', { title: 'New' })
  assert.equal(created.title, 'New')
  await reject(call('saveFile', { path: 'a.txt', text: 'x' }), 403)
  await reject(call('models', { conversationId: live.id }), 403)
  const edit = await f.hostCall('grant', { id: request.id, writable: true })
  assert.equal(edit.writable, true)
  assert.deepEqual(edit.permissions, { edit: true, manage: false, newConversation: true, changeModel: false, chat: true, reasoning: false })
  assert.deepEqual(await call('saveFile', { path: 'a.txt', text: 'x' }), { revision: 'rev2' })
  assert.deepEqual(await f.hostCall('saveFile', { shareId: share.id, path: 'a.txt', text: 'owner edit' }), { revision: 'rev2' })
  await f.hostCall('grant', { id: request.id, permission: 'changeModel', enabled: true })
  await reject(f.hostCall('grant', { id: request.id, permission: '__proto__', enabled: true }), 400)
  await reject(call('changeModel', { conversationId: outside.id, provider: 'p1', model: 'm2' }), 404)
  assert.deepEqual(await call('models', { conversationId: live.id }), {
    groups: [{ id: 'p1', name: 'Provider One', models: [{ id: 'm1', name: 'Model One' }] }],
    current: { provider: 'p1', model: 'm1' },
  })
  const switched = await call('changeModel', { conversationId: live.id, provider: 'p1', model: 'm2' })
  assert.deepEqual(switched.current, { provider: 'p1', model: 'm2' })
  assert.deepEqual(f.changes, [{ sessionId: live.id, provider: 'p1', model: 'm2' }])
  const { id } = await call('submitPrompt', { conversationId: live.id, text: 'Check options' })
  assert.deepEqual(f.prompts, [])
  assert.deepEqual(await f.hostCall('approvePrompt', { id }), { accepted: true })
  assert.deepEqual(f.prompts, [{ id: live.id, text: 'Check options', requestId: id }])
  await reject(call('readFile', { path: 'missing' }), 404)
  assert.equal((await run(f.guest, 'state')).joined[0].state, 'approved')
})

test('idle status is throttled and serializes only permissions when changed; room roster is opt-in', async () => {
  const f = fixture()
  let share = await start(f)
  const first = await connect(f, share)
  const init = f.records.find(item => item.input.action === 'pairStatus').result
  assert.deepEqual(init.permissions, { ...denied, chat: true })
  assert.deepEqual(Object.keys(init).sort(), ['authors', 'authorsRevision', 'catalogRevision', 'folders', 'hostName', 'permissions', 'revision', 'selfName', 'state', 'title', 'writable'])
  assert.deepEqual(init.authors, [])
  assert.equal(init.authorsRevision, 0)
  assert.equal(init.selfName, 'Guest one')
  const { input: credentials, source } = f.records.find(item => item.input.action === 'pairStatus')
  const { revision, catalogRevision, folders: _folders, ...legacy } = credentials
  assert.equal(catalogRevision, null)
  assert.equal(revision, -1)
  const legacyReply = await f.host.remote(legacy, source)
  assert.deepEqual({ ...legacyReply, hostName: 'HOST' },
    { state: 'approved', writable: false, title: 'A', authors: [], authorsRevision: 0, hostName: 'HOST', selfName: 'Guest one' })
  for (let i = 0; i < 10; i++) await run(f.guest, 'state')
  assert.equal(f.records.filter(item => item.input.action === 'pairStatus').length, 1)
  assert.equal((await f.hostCall('state')).devices[0].online, true)
  f.tick(15_000)
  await run(f.guest, 'state')
  await flush()
  const unchangedStatus = f.records.at(-1).result
  assert.equal(unchangedStatus.unchanged, true)
  assert.deepEqual(unchangedStatus.folders, init.folders)
  assert.equal(unchangedStatus.hostName, init.hostName)
  assert.equal(unchangedStatus.selfName, 'Guest one')
  assert.equal(unchangedStatus.authorsRevision, undefined)
  await f.hostCall('grant', { id: first.request.id, permission: 'edit', enabled: true })
  f.tick(15_000)
  await run(f.guest, 'state')
  await flush()
  assert.deepEqual((await run(f.guest, 'state')).joined[0].permissions, { ...denied, edit: true, chat: true })
  assert.equal(f.records.some(item => ['room', 'conversations', 'conversation'].includes(item.input.action)), false)
  share = await f.open(f.main)
  const second = await connect(f, share, f.guestTwo, 'Guest two', false)
  await reject(second.call('room'), 403)
  const firstRoster = await first.call('room')
  assert.deepEqual(firstRoster.members, [{ label: 'Guest one', online: true, visible: true }])
  assert.deepEqual(await first.call('room', { revision: firstRoster.revision }), { revision: firstRoster.revision, unchanged: true })
  await f.hostCall('pairApprove', { id: second.request.id })
  const two = await first.call('room', { revision: firstRoster.revision })
  assert.deepEqual(two.members, [{ label: 'Guest one', online: true, visible: true }, { label: 'Guest two', online: true, visible: true }])
  f.tick(45_000)
  const devices = (await f.hostCall('state')).devices
  assert.equal(devices.every(item => item.online === false), true)
  assert.ok(devices.every(item => typeof item.address === 'string'))
  const idle = await first.call('room', { revision: two.revision })
  assert.deepEqual(idle.members, [{ label: 'Guest one', online: true, visible: true }, { label: 'Guest two', online: false, visible: true }])
  assert.equal('devices' in (await run(f.guest, 'state')).joined[0], false)
})

test('revocation and grant changes invalidate in-flight reads, writes, creates and model changes', async () => {
  const entered = { read: deferred(), write: deferred(), create: deferred(), model: deferred() }
  const resume = deferred()
  const resumeRead = deferred()
  const committed = []
  const f = fixture({ files: {
    readFile: async () => { entered.read.resolve(); await resumeRead.promise; return { text: 'do not return' } },
    saveFile: async (_root, _path, _text, _revision, guard) => { entered.write.resolve(); await resume.promise; guard(); committed.push('write') },
  }, sessions: {
    create: async (workspaceId, title, guard) => {
      if (title === 'Seed') {
        guard()
        assert.equal(workspaceId, f.main.id)
        f.main.sessionIds.push('live-for-model')
        return { id: 'live-for-model', title }
      }
      entered.create.resolve(); await resume.promise; guard(); committed.push('create')
    },
    changeModel: async (_id, _model, guard) => { entered.model.resolve(); await resume.promise; guard(); committed.push('model') },
  } })
  const share = await start(f)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Seed' })
  const { request, call } = await connect(f, share)
  const permissions = ['edit', 'newConversation', 'changeModel']
  for (const permission of permissions) await f.hostCall('grant', { id: request.id, permission, enabled: true })
  const write = reject(call('saveFile', { path: 'a.txt', text: 'blocked' }), 403)
  const create = reject(call('newConversation', { title: 'Blocked' }), 403)
  const model = reject(call('changeModel', { conversationId: live.id, provider: 'p', model: 'm' }), 403)
  await Promise.all([entered.write.promise, entered.create.promise, entered.model.promise])
  for (const permission of permissions) {
    await f.hostCall('grant', { id: request.id, permission, enabled: false })
    await f.hostCall('grant', { id: request.id, permission, enabled: true })
  }
  resume.resolve()
  await Promise.all([write, create, model])
  assert.deepEqual(committed, [])

  const read = reject(call('readFile', { path: 'a.txt' }), 403)
  await entered.read.promise
  await f.hostCall('revoke', { id: request.id })
  resumeRead.resolve()
  await read
})

test('leaving removes only the authenticated device and cancels its unapproved prompts', async () => {
  const f = fixture()
  const share = await start(f)
  const first = await connect(f, share)
  const second = await connect(f, await f.open(f.main), f.guestTwo, 'Guest two')
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Live' })
  const pending = await first.call('submitPrompt', { conversationId: live.id, text: 'Do not send after leaving' })
  const { input: credentials, source } = f.records.find(item => item.input.action === 'pairStatus')
  await reject(f.host.remote({ ...credentials, action: 'depart', id: second.request.id }, source), 403)
  assert.equal((await f.hostCall('state')).devices.length, 2)
  assert.equal(await first.call('leave'), null)
  await flush()
  assert.deepEqual((await run(f.guest, 'state')).joined, [])
  assert.deepEqual((await f.hostCall('state')).devices.map(({ id }) => id), [second.request.id])
  await reject(f.hostCall('approvePrompt', pending), 404)
  assert.deepEqual((await second.call('room')).members, [{ label: 'Guest two', online: true, visible: true }])
})

test('automatic approval requires explicit host confirmation and affects only future prompts from one paired device', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close(), f.guestTwo.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Shared discussion' })
  const first = await connect(f, share)
  const second = await connect(f, await f.open(f.main), f.guestTwo, 'Guest two')
  const update = { id: first.request.id, shareId: share.id, enabled: true }
  assert.equal(first.request.autoApprove, false)
  await reject(first.call('setAutoApproval', { ...update, confirmed: true }), 404)
  const wire = f.records.find(record => record.input.action === 'pair' && record.source === '100.64.0.2')
  await reject(f.host.remote({ ...update, action: 'setAutoApproval', confirmed: true, proof: wire.input.proof }, wire.source), 404)
  await reject(f.hostCall('setAutoApproval', update), 400)
  await reject(f.hostCall('setAutoApproval', { ...update, shareId: 'other-room', confirmed: true }), 404)
  const send = (device, text, conversationId = conversation.id) => device.call('submitPrompt', { conversationId, text })
  const pending = await send(first, 'Before enabling')
  assert.equal(f.prompts.length, 0)
  const trusted = await f.hostCall('setAutoApproval', { ...update, confirmed: true })
  assert.equal(trusted.autoApprove, true)
  assert.deepEqual(trusted.permissions, { ...denied, chat: true })
  const history = (await first.call('conversations')).find(item => item.history)
  const sent = await send(first, 'After enabling')
  assert.equal(sent.status, 'sent')
  assert.deepEqual(f.prompts, [{ id: conversation.id, text: 'After enabling', requestId: sent.id }])
  const beforeShared = f.prompts.length
  const shared = await send(first, 'Shared conversation accepts prompts', history.id)
  assert.equal(shared.status, 'sent')
  assert.equal(f.prompts.length, beforeShared + 1)
  const stillPending = await send(second, 'Other device')
  assert.deepEqual((await f.hostCall('state')).prompts.map(item => item.id), [pending.id, stillPending.id])
  assert.equal((await f.hostCall('setAutoApproval', { ...update, enabled: false })).autoApprove, false)
  const afterDisable = await send(first, 'After disabling')
  assert.deepEqual((await f.hostCall('state')).prompts.map(item => item.id), [pending.id, stillPending.id, afterDisable.id])
  assert.equal(f.prompts.length, 2)
})

test('automatic approval is rechecked when trust changes before prompt admission', async t => {
  const entered = deferred()
  const resume = deferred()
  let delivered = false
  const f = fixture({ sessions: { async prompt(_id, _text, _request, guard) {
    entered.resolve()
    await resume.promise
    guard()
    delivered = true
    return { accepted: true }
  } } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Shared discussion' })
  const { call, request } = await connect(f, share)
  const update = { id: request.id, shareId: share.id }
  const enable = () => f.hostCall('setAutoApproval', { ...update, enabled: true, confirmed: true })
  await enable()
  const sent = reject(call('submitPrompt', { conversationId: conversation.id, text: 'Not yet admitted' }), 409)
  await entered.promise
  await f.hostCall('setAutoApproval', { ...update, enabled: false })
  await enable()
  resume.resolve()
  await sent
  assert.equal(delivered, false)
  assert.deepEqual((await f.hostCall('state')).prompts, [])
})

test('automatic prompt submission has a per-device rate limit', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Shared discussion' })
  const { call, request } = await connect(f, share)
  await f.hostCall('setAutoApproval', { id: request.id, shareId: share.id, enabled: true, confirmed: true })
  const send = () => call('submitPrompt', { conversationId: conversation.id, text: 'Sample message' })
  for (let count = 0; count < 5; count++) assert.equal((await send()).status, 'sent')
  await reject(send(), 429)
  assert.equal(f.prompts.length, 5)
  f.tick(60_000)
  assert.equal((await send()).status, 'sent')
})

test('a collaborator submission keeps its own request id on the host', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Shared discussion' })
  const { call, request } = await connect(f, share)
  await f.hostCall('setAutoApproval', { id: request.id, shareId: share.id, enabled: true, confirmed: true })
  const requestId = 'req_0123456789abcdef'
  const sent = await call('submitPrompt', { conversationId: conversation.id, text: 'Hello from the guest', requestId })
  assert.equal(sent.status, 'sent')
  assert.equal(sent.id, requestId)
  assert.equal(f.prompts.at(-1).requestId, requestId)
})

test('a malformed request id never reaches the host session', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Shared discussion' })
  const { call, request } = await connect(f, share)
  await f.hostCall('setAutoApproval', { id: request.id, shareId: share.id, enabled: true, confirmed: true })
  const sent = await call('submitPrompt', { conversationId: conversation.id, text: 'Hello', requestId: '../../etc/passwd' })
  assert.notEqual(sent.id, '../../etc/passwd')
  assert.match(sent.id, /^[0-9a-f-]{36}$/)
  assert.equal(f.prompts.at(-1).requestId, sent.id)
})

test('removing a share releases its conversations back to normal tool access', async t => {
  const released = []
  const f = fixture({ sessions: { release: id => released.push(id) } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Shared discussion' })
  await f.hostCall('unshare', { shareId: share.id })
  // The room lists the workspace's existing conversations as snapshots plus the new one, and every
  // one of them gets its normal tool access back once the room is gone.
  assert.deepEqual(released.sort(), ['host-private-a', 'host-private-b', conversation.sessionId ?? conversation.id].sort())
})

test('a changed workspace path cannot be opened from an earlier validation', async () => {
  const entered = deferred()
  const resume = deferred()
  const f = fixture({ files: { validateRoot: async root => { entered.resolve(root); await resume.promise } } })
  await f.hostCall('start')
  const opening = reject(f.open(f.main), 409)
  assert.equal(await entered.promise, f.main.path)
  f.main.path = 'G:\\projects\\different'
  resume.resolve()
  await opening
  assert.deepEqual((await f.hostCall('state')).hosted, [])
  assert.deepEqual(f.snapshots, [])
})

test('stopping the listener while snapshot metadata is pending never publishes a room', async () => {
  const entered = deferred()
  const resume = deferred()
  const f = fixture({ sessions: { snapshot: async () => { entered.resolve(); await resume.promise; return [] } } })
  await f.hostCall('start')
  const opening = reject(f.open(f.main), 409)
  await entered.promise
  await f.hostCall('stop')
  await f.hostCall('start')
  resume.resolve()
  await opening
  assert.deepEqual((await f.hostCall('state')).hosted, [])
})


test('conversation watch waits, then returns an empty page at its deadline', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const first = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Watch timeout' })
  const started = Date.now()
  const page = await first.call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 200 })
  assert.deepEqual(page.entries, [])
  assert.equal(page.running, false)
  assert.equal(page.nextSeq, 0)
  assert.ok(Date.now() - started >= 150, 'the watch should hold the request until its deadline')
})

test('conversation watch stops as soon as the device is revoked', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const first = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Watch revoke' })
  const pending = first.call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 5000 })
  await new Promise(resolve => setTimeout(resolve, 30))
  await f.hostCall('revoke', { id: first.request.id })
  await reject(pending, 403)
})

test('conversation watch returns new events immediately for a newer sequence', async t => {
  const f = fixture({ sessions: {
    read: async () => [{ seq: 60 }],
    readNativePage: async () => ({ entries: [{ type: 'event', event: { type: 'assistant/message', seq: 300, time: 0, data: {} } }], hasMore: false }),
    runningOf: () => false,
    onChange: () => () => {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const first = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Watch events' })
  const started = Date.now()
  const page = await first.call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 2000 })
  assert.equal(page.entries.length, 1)
  assert.equal(page.nextSeq, 300)
  assert.ok(Date.now() - started < 1500, 'a newer event should return without waiting for the deadline')
})

test('conversation watch uses the native controller cursor when visible rows have no sequence', async t => {
  let visibleReads = 0
  const cursorCalls = []
  const f = fixture({ sessions: {
    // Real rc.4 session.read() returns display messages, not events carrying `seq`.
    read: async () => { visibleReads += 1; return [{ role: 'assistant', content: [{ type: 'text', text: 'display row' }] }] },
    latestSeq: () => 60,
    readNativePage: async (_id, options) => {
      cursorCalls.push(options.throughSeq)
      return { entries: [{ type: 'event', event: { type: 'assistant/message', seq: 300, time: 0, data: {} } }], hasMore: false }
    },
    runningOf: () => false,
    onChange: () => () => {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const first = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Native watch cursor' })
  const started = Date.now()
  const page = await first.call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 2000 })
  assert.equal(page.entries.length, 1)
  assert.equal(page.nextSeq, 300)
  assert.deepEqual(cursorCalls, [60])
  assert.equal(visibleReads, 0)
  assert.ok(Date.now() - started < 1500, 'the native cursor must trigger a native event read without the visible-row fallback')
})

test('an unknown collaboration action is rejected so older hosts can fall back', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const first = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Watch fallback' })
  await reject(first.call('conversationWatchUnsupported', { conversationId: live.id }), 404)
})

test('a cursor behind the tail window is bridged by replay instead of a resync', async t => {
  const calls = []
  const entry = seq => ({ type: 'event', event: { type: 'assistant/message', seq, time: 0, data: {} } })
  const f = fixture({ sessions: {
    read: async () => [{ seq: 60 }],
    // The tail window starts at 30, so entries 15..29 are only reachable by paging backwards.
    readNativePage: async (_id, options) => {
      calls.push(options.throughSeq)
      if (options.throughSeq === 60) {
        return { entries: [entry(300), entry(305)], hasMore: true, firstSeq: 30 }
      }
      // The older window reaches back past the cursor, so one replay page is enough.
      return { entries: [entry(75), entry(80)], hasMore: true, firstSeq: 10 }
    },
    runningOf: () => false,
    onChange: () => () => {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const first = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Watch replay' })
  const page = await first.call('conversationWatch', { conversationId: live.id, sinceSeq: 10, running: false, waitMs: 2000 })
  assert.deepEqual(page.entries.map(item => item.event.seq), [75, 80, 300, 305])
  assert.equal(page.truncated, false)
  assert.deepEqual(calls, [60, 29])
})

test('a gap the replay budget cannot close still asks for a resync', async t => {
  const entry = seq => ({ type: 'event', event: { type: 'assistant/message', seq, time: 0, data: {} } })
  const f = fixture({ sessions: {
    read: async () => [{ seq: 60 }],
    // Every window stops above the cursor, so three replay pages cannot bridge it.
    readNativePage: async (_id, options) => ({ entries: [entry(options.throughSeq * 5)], hasMore: true, firstSeq: options.throughSeq }),
    runningOf: () => false,
    onChange: () => () => {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const first = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Watch gap' })
  const page = await first.call('conversationWatch', { conversationId: live.id, sinceSeq: 1, running: false, waitMs: 2000 })
  assert.equal(page.truncated, true)
})

test('a paired device reading a conversation advances the host watermark', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Read marks' })
  const first = await call('markRead', { conversationId: live.id })
  assert.ok(first.readAt > 0)
  const second = await call('markRead', { conversationId: live.id })
  assert.ok(second.readAt >= first.readAt, 'the watermark never moves backwards')
  const marks = (await f.hostCall('state')).readMarks
  assert.equal(marks.length, 1)
  assert.equal(marks[0].sessionId, live.sessionId ?? live.id)
  assert.equal(marks[0].shareId, share.id)
})

test('a shared attempt streams its text to the peer as it grows', async t => {
  const hooks = []
  const f = fixture({ collaboration: { subscribeAgentStream: handler => { hooks.push(handler); return () => {} } } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Stream' })
  // The public conversation id is not the host session id; the fixture records the real one.
  const sessionId = f.main.sessionIds.at(-1)
  for (const hook of hooks) hook({ agent: { session: { id: sessionId } }, frame: { type: 'start', attemptId: 'a1', turn: 1, step: 1, startedAfterSeq: -1 } })
  for (const hook of hooks) hook({ agent: { session: { id: sessionId } }, frame: { type: 'chunk', attemptId: 'a1', revision: 2, index: 0, time: 0, chunk: { type: 'text-delta', index: 0, text: 'Hel' } } })
  for (const hook of hooks) hook({ agent: { session: { id: sessionId } }, frame: { type: 'chunk', attemptId: 'a1', revision: 3, index: 0, time: 0, chunk: { type: 'text-delta', index: 0, text: 'lo' } } })
  const first = await call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 2000, streamAttempt: 'a1', streamLength: 0 })
  assert.equal(first.stream.text, 'Hello')
  assert.deepEqual(first.entries, [])
  const idle = await call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 200, streamAttempt: 'a1', streamLength: 5 })
  assert.equal(idle.stream, undefined)
})

test('assistant frames from an unshared session never reach a room', async t => {
  const hooks = []
  const f = fixture({ collaboration: { subscribeAgentStream: handler => { hooks.push(handler); return () => {} } } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Quiet' })
  for (const hook of hooks) hook({ agent: { session: { id: 'host-private-a' } }, frame: { type: 'start', attemptId: 'x', turn: 1, step: 1, startedAfterSeq: -1 } })
  for (const hook of hooks) hook({ agent: { session: { id: 'host-private-a' } }, frame: { type: 'chunk', attemptId: 'x', revision: 2, index: 0, time: 0, chunk: { type: 'text-delta', index: 0, text: 'secret' } } })
  const page = await call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 200, streamAttempt: 'x', streamLength: 0 })
  assert.equal(page.stream, undefined)
})

test('an issued invitation survives a view change and remains valid over time', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.open(f.main)
  assert.match(share.invite, /^dshshare/)
  // Re-reading state is what a panel remount does; the code must come back with it.
  const again = await f.hostCall('state')
  assert.equal(again.hosted.find(item => item.id === share.id).invite, share.invite)
  f.tick(30 * 24 * 60 * 60 * 1000)
  const later = await f.hostCall('state')
  assert.equal(later.hosted.find(item => item.id === share.id).invite, share.invite)
})

test('a used invitation stays available for another separate approval', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.open(f.main)
  const first = await connect(f, share)
  const used = await f.hostCall('state')
  assert.equal(used.hosted.find(item => item.id === share.id).invite, share.invite)
  // Opening the same code again creates a second pending request; it is not auto-approved.
  const second = await connect(f, share, f.guestTwo, 'Guest two', false)
  assert.equal(second.joined.state, 'pending')
  assert.equal((await f.hostCall('state')).requests.some(item => item.id === second.request.id), true)
  assert.equal(first.request.id !== second.request.id, true)
})

test('a background tab is reported as such instead of offline', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.open(f.main)
  const { call } = await connect(f, share)
  assert.deepEqual(await call('presence', { visible: false }), { visible: false })
  const members = (await call('room')).members
  assert.equal(members[0].visible, false, 'the room keeps the foreground flag')
  assert.equal(members[0].online, true, 'a background tab is still connected')
  assert.deepEqual(await call('presence', { visible: true }), { visible: true })
  assert.equal((await call('room')).members[0].visible, true)
})

test('a background tab stays present far longer than a foreground one', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.open(f.main)
  const { call } = await connect(f, share)
  await call('presence', { visible: false })
  // The browser throttles a hidden tab to about one request a minute; 45 seconds would call it
  // offline and the host would show a device that is merely in the background as gone.
  f.tick(60_000)
  const background = (await f.hostCall('room', { shareId: share.id })).members[0]
  assert.equal(background.online, true, 'a hidden tab is still present after a minute')
  assert.equal(background.visible, false)
  f.tick(5 * 60_000)
  const gone = (await f.hostCall('room', { shareId: share.id })).members[0]
  assert.equal(gone.online, false, 'five minutes of silence still counts as offline')
})

test('a foreground page expires on its own heartbeat, not on ordinary requests', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.open(f.main)
  const { call } = await connect(f, share)
  const lease = { clientId: 'page-foreground-0001', visible: true }
  assert.deepEqual(await call('presence', lease), { visible: true })
  assert.equal((await call('room')).members[0].online, true)
  f.tick(14_999)
  await run(f.guest, 'state')
  await flush()
  assert.equal((await call('room')).members[0].online, true, 'a live heartbeat is still within its window')
  f.tick(1)
  // Both the status poll and the room request keep the old device timestamp fresh. Neither is a
  // heartbeat for the page, so neither may bring a closed page back online.
  await run(f.guest, 'state')
  await flush()
  assert.equal((await call('room')).members[0].online, false, 'the page lease expired after fifteen seconds')
  assert.deepEqual(await call('presence', lease), { visible: true })
  assert.equal((await call('room')).members[0].online, true, 'only a new page heartbeat revives it')
})

test('leaving a foreground page reports offline immediately without unpairing it', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.open(f.main)
  const { request, call } = await connect(f, share)
  const lease = { clientId: 'page-leaving-0000001', visible: true }
  await call('presence', lease)
  await call('presence', { ...lease, visible: false, leave: true })
  assert.equal((await f.hostCall('room', { shareId: share.id })).members[0].online, false)
  await run(f.guest, 'state')
  await flush()
  assert.equal((await call('room')).members[0].online, false, 'status polling leaves the closed page offline')
  const device = (await f.hostCall('state')).devices.find(item => item.id === request.id)
  assert.equal(device.status, 'approved', 'temporary online presence never removes the pairing')
})

test('closing one of two pages keeps the other page online in the background', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.open(f.main)
  const { call } = await connect(f, share)
  const foreground = { clientId: 'page-foreground-0002', visible: true }
  const background = { clientId: 'page-background-0002', visible: false }
  await call('presence', foreground)
  await call('presence', background)
  let member = (await call('room')).members[0]
  assert.equal(member.online, true)
  assert.equal(member.visible, true, 'an active foreground page makes the device active')
  await call('presence', { ...foreground, visible: false, leave: true })
  member = (await call('room')).members[0]
  assert.equal(member.online, true, 'the second page is still open')
  assert.equal(member.visible, false, 'only a background page remains')
  f.tick(60_000)
  await run(f.guest, 'state')
  await flush()
  member = (await call('room')).members[0]
  assert.equal(member.online, true, 'a hidden page keeps its longer background window')
  assert.equal(member.visible, false)
  f.tick(4 * 60_000)
  member = (await call('room')).members[0]
  assert.equal(member.online, false, 'the abandoned background page eventually expires')
})

test('the host names the room and the guest sees that name', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.hostCall('share', { workspaceId: f.main.id, hostName: '书房的台式机' })
  assert.equal(share.hostName, '书房的台式机')
  // A state refresh (what a remount does) keeps it.
  const again = await f.hostCall('state')
  assert.equal(again.hosted.find(item => item.id === share.id).hostName, '书房的台式机')
  // The guest learns it while pairing, not from a separate call.
  const joined = await run(f.guest, 'join', { invite: share.invite, label: 'Guest one' })
  assert.equal(joined.hostName, '书房的台式机')
})

test('a blank host name falls back to the machine name', async () => {
  const f = fixture()
  await f.hostCall('start')
  const share = await f.hostCall('share', { workspaceId: f.main.id, hostName: '   ' })
  assert.equal(share.hostName, (hostname() || '主机').slice(0, 40))
})


test('a conversation a collaborator just created survives the next listing', () => {
  // The registry snapshot behind `workspace.sessionIds` lags the session it was just asked to
  // create, so membership has to accept what the room itself recorded.
  assert.match(collaborationSource, /share\.created\?\.has\(item\.sessionId\)/)
  assert.match(collaborationSource, /created\.has\(item\.sessionId\)/)
  assert.match(collaborationSource, /share\.created\.add\(item\.sessionId\)/)
})

test('hello advertises the collaboration protocol and capabilities', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const hello = await call('hello')
  assert.equal(hello.protocol, 1)
  for (const capability of ['hello', 'files-page', 'file-ops', 'binary-transfer', 'prompt-status', 'stream-delta', 'conversation-stream', 'conversation-head', 'manage-permission']) {
    assert.ok(hello.capabilities.includes(capability), `${capability} must be advertised`)
  }
})

test('prompt submissions are idempotent, report status and can be cancelled', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Prompt status' })
  const { call } = await connect(f, share)
  const requestId = 'req_status_0001'
  const first = await call('submitPrompt', { conversationId: conversation.id, text: 'Check status', requestId })
  assert.deepEqual(first, { id: requestId, status: 'queued' })
  const duplicate = await call('submitPrompt', { conversationId: conversation.id, text: 'Check status', requestId })
  assert.deepEqual(duplicate, { id: requestId, status: 'queued' })
  assert.equal((await f.hostCall('state')).prompts.length, 1, 'a retried request id must not enqueue twice')
  assert.deepEqual(await call('promptStatus', { requestId }), {
    id: requestId, status: 'queued', conversationId: conversation.id, createdAt: 60_000,
  })
  assert.deepEqual(await call('cancelPrompt', { requestId }), { id: requestId, status: 'cancelled' })
  assert.equal((await f.hostCall('state')).prompts.length, 0)
  assert.equal((await call('promptStatus', { requestId })).status, 'cancelled')
  assert.deepEqual(await call('submitPrompt', { conversationId: conversation.id, text: 'Check status', requestId }), { id: requestId, status: 'cancelled' })
  assert.equal((await f.hostCall('state')).prompts.length, 0)

  const approvedId = 'req_status_0002'
  await call('submitPrompt', { conversationId: conversation.id, text: 'Approve me', requestId: approvedId })
  assert.deepEqual(await f.hostCall('approvePrompt', { id: approvedId }), { accepted: true })
  assert.equal((await call('promptStatus', { requestId: approvedId })).status, 'sent')
  assert.equal(f.prompts.length, 1)

  const rejectedId = 'req_status_0003'
  await call('submitPrompt', { conversationId: conversation.id, text: 'Reject me', requestId: rejectedId })
  assert.equal(await f.hostCall('rejectPrompt', { id: rejectedId }), null)
  assert.equal((await call('promptStatus', { requestId: rejectedId })).status, 'rejected')
})

test('an automatically approved request id is only submitted to DSH once', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Auto idempotent' })
  const { call, request } = await connect(f, share)
  await f.hostCall('setAutoApproval', { id: request.id, shareId: share.id, enabled: true, confirmed: true })
  const requestId = 'req_auto_0001'
  assert.deepEqual(await call('submitPrompt', { conversationId: conversation.id, text: 'One', requestId }), { id: requestId, status: 'sent' })
  assert.deepEqual(await call('submitPrompt', { conversationId: conversation.id, text: 'One', requestId }), { id: requestId, status: 'sent' })
  assert.equal(f.prompts.filter(item => item.requestId === requestId).length, 1)
  const other = await f.hostCall('newConversation', { shareId: share.id, title: 'Other conversation' })
  await reject(call('submitPrompt', { conversationId: other.id, text: 'Elsewhere', requestId }), 409)
})

test('file operations are wired through edit and manage permissions', async t => {
  const calls = []
  const f = fixture({ files: {
    createFolder: async (_root, path, guard) => { guard(); calls.push(['createFolder', path]); return { path } },
    renameEntry: async (_root, from, to, guard) => { guard(); calls.push(['renameEntry', from, to]); return { path: to } },
    deleteEntry: async (_root, path, guard) => { guard(); calls.push(['deleteEntry', path]); return { path } },
    beginUpload: async (_root, path, meta, guard, owner) => { guard(); calls.push(['beginUpload', path, owner]); return { uploadId: 'u1', chunkSize: 1_048_576 } },
    uploadChunk: async (_root, id, chunk, guard, owner) => { guard(); calls.push(['uploadChunk', id, owner]); return { received: 1 } },
    uploadStatus: async () => ({ received: 0 }),
    finishUpload: async (_root, id, guard, owner) => { guard(); return { revision: 'r', sha256: 'a'.repeat(64), size: 1 } },
    abortUpload: async () => null,
    beginDownload: async (_root, path) => ({ path, size: 1, sha256: 'a'.repeat(64), revision: 'r' }),
    downloadChunk: async (_root, path, offset, length) => ({ data: 'YQ==', offset, length: 1, size: 1, eof: true }),
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call, request } = await connect(f, share)
  await reject(call('createFolder', { path: 'new' }), 403)
  assert.equal((await call('beginDownload', { path: 'x' })).size, 1)
  await f.hostCall('grant', { id: request.id, permission: 'edit', enabled: true })
  assert.deepEqual(await call('createFolder', { path: 'new' }), { path: 'new' })
  assert.equal((await call('beginUpload', { path: 'x', size: 1, sha256: 'a'.repeat(64), revision: null })).uploadId, 'u1')
  await call('uploadChunk', { uploadId: 'u1', offset: 0, data: 'YQ==' })
  await call('uploadStatus', { uploadId: 'u1' })
  await call('finishUpload', { uploadId: 'u1' })
  assert.equal(calls.find(item => item[0] === 'beginUpload')[2], request.id)
  assert.equal(calls.find(item => item[0] === 'uploadChunk')[2], request.id)
  await reject(call('renameEntry', { from: 'a', to: 'b' }), 403)
  await reject(call('deleteEntry', { path: 'a' }), 403)
  await f.hostCall('grant', { id: request.id, permission: 'manage', enabled: true })
  assert.deepEqual(await call('renameEntry', { from: 'a', to: 'b' }), { path: 'b' })
  assert.deepEqual(await call('deleteEntry', { path: 'b' }), { path: 'b' })
  assert.deepEqual(await f.hostCall('renameEntry', { shareId: share.id, from: 'x', to: 'y' }), { path: 'y' })
  assert.deepEqual(await f.hostCall('deleteEntry', { shareId: share.id, path: 'y' }), { path: 'y' })
})

test('stream watch sends only the unseen suffix when requested', async t => {
  const hooks = []
  const f = fixture({ collaboration: { subscribeAgentStream: handler => { hooks.push(handler); return () => {} } } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Delta stream' })
  const sessionId = f.main.sessionIds.at(-1)
  for (const hook of hooks) hook({ agent: { session: { id: sessionId } }, frame: { type: 'start', attemptId: 'a1', turn: 1, step: 1, startedAfterSeq: -1 } })
  for (const hook of hooks) hook({ agent: { session: { id: sessionId } }, frame: { type: 'chunk', attemptId: 'a1', revision: 2, index: 0, time: 0, chunk: { type: 'text-delta', index: 0, text: 'Hel' } } })
  for (const hook of hooks) hook({ agent: { session: { id: sessionId } }, frame: { type: 'chunk', attemptId: 'a1', revision: 3, index: 0, time: 0, chunk: { type: 'text-delta', index: 0, text: 'lo' } } })
  const first = await call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 2000, streamDelta: true, streamAttempt: 'a1', streamLength: 0 })
  assert.equal(first.stream.delta, 'Hello')
  assert.equal(first.stream.offset, 0)
  assert.equal(first.stream.text, undefined)
  const suffix = await call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 2000, streamDelta: true, streamAttempt: 'a1', streamLength: 2 })
  assert.equal(suffix.stream.delta, 'llo')
  assert.equal(suffix.stream.offset, 2)
  const idle = await call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 200, streamDelta: true, streamAttempt: 'a1', streamLength: 5 })
  assert.equal(idle.stream, undefined)
  const legacy = await call('conversationWatch', { conversationId: live.id, sinceSeq: 0, running: false, waitMs: 2000, streamAttempt: 'a1', streamLength: 0 })
  assert.equal(legacy.stream.text, 'Hello')
})

test('listFiles forwards paging options to the workspace file layer', async t => {
  const seen = []
  const f = fixture({ files: {
    listFiles: async (_root, path, options) => {
      seen.push({ path, options })
      return { entries: [], skipped: { total: 0 }, total: 0, hasMore: false, nextCursor: null }
    },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  await call('listFiles', { path: 'docs', limit: 50, cursor: '10' })
  assert.deepEqual(seen.at(-1), { path: 'docs', options: { limit: 50, cursor: '10' } })
  await call('listFiles', { path: 'docs' })
  assert.deepEqual(seen.at(-1), { path: 'docs', options: { limit: undefined, cursor: undefined } })
})

test('an IPv6 direct listener accepts a public IPv6 peer source', async t => {
  const address = Object.values(networkInterfaces()).flat()
    .find(item => item && !item.internal && item.family === 'IPv6' && isPublicIpv6(item.address))?.address
  if (!address) return t.skip('No active public IPv6 address')
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  await f.hostCall('start', { mode: 'ipv6', address, port: 47899 })
  const share = await f.open(f.main)
  const code = share.invite.slice(share.invite.lastIndexOf(':') + 1)
  assert.match(code, /^[2-9A-HJ-NP-Z]{6}$/)
  const paired = await f.host.remote({ action: 'pair', invite: code, proof: 'A'.repeat(43), label: 'IPv6 guest' }, address.toUpperCase())
  assert.match(paired.id, /^[0-9a-f-]{36}$/)
  await reject(f.host.remote({ action: 'pair', invite: code, proof: 'A'.repeat(43), label: 'IPv6 guest' }, 'fe80::1'), 403)
})

test('conversationHead returns the cheap watermark from the host', async t => {
  const f = fixture({ sessions: { head: async () => ({ seq: 300, known: true, running: true }) } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Head probe' })
  assert.deepEqual(await call('conversationHead', { conversationId: live.id }), {
    conversationId: live.id, seq: 300, known: true, running: true,
  })
})

test('conversationStream pushes entries through the guest owner stream and stops on abort', async t => {
  const f = fixture({ sessions: {
    read: async () => [{ seq: 60 }],
    readNativePage: async () => ({
      entries: [{ type: 'event', event: { type: 'assistant/message', seq: 300, time: 0, data: {} } }],
      hasMore: false,
    }),
    runningOf: () => false,
    onChange: () => () => {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { joined } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'SSE room' })
  const controller = new AbortController()
  const frames = []
  await f.guest.ownerStream({
    action: 'conversationStream', shareId: joined.id, conversationId: live.id, sinceSeq: -1, running: false,
  }, async frame => {
    frames.push(frame)
    if (frame.type === 'entries') controller.abort()
    return true
  }, controller.signal)
  assert.equal(frames[0].type, 'ready')
  const entries = frames.find(frame => frame.type === 'entries')
  assert.ok(entries)
  assert.equal(entries.entries.length, 1)
  assert.equal(entries.nextSeq, 300)
  assert.equal(entries.running, false)
})

test('hello advertises native streaming only when the host session controller can follow', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  assert.equal((await call('hello')).capabilities.includes('native-conversation-stream'), false)
  assert.equal((await call('hello')).capabilities.includes('native-conversation-queue'), false)
})

test('native queue frames cross the stream and management stays unavailable without both capabilities', async t => {
  let sessionId
  const inbox = {
    'next-turn': [{ id: 'row-one', source: { kind: 'user', rpcId: 'request-one' }, content: [{ type: 'text', text: '等一等' }] }],
    'next-step': [],
  }
  let mutations = 0
  const f = fixture({ sessions: {
    nativeFollow: true,
    nativeQueue: true,
    runningOf: id => id === sessionId,
    async updateQueue() { mutations += 1 },
    async *follow(id) {
      yield { type: 'snapshot', cursor: 0, records: [], projections: { inbox } }
      yield { type: 'event', entry: { type: 'event', event: { type: 'assistant/message', seq: 1 } } }
      yield { type: 'queue', inbox }
      yield { type: 'ignored' }
    },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call, joined, request } = await connect(f, share)
  assert.equal((await call('hello')).capabilities.includes('native-conversation-stream'), true)
  assert.equal((await call('hello')).capabilities.includes('native-conversation-queue'), true)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Queue events' })
  sessionId = live.id
  const controller = new AbortController()
  const frames = []
  await f.guest.ownerStream({
    action: 'conversationStream', shareId: joined.id, conversationId: live.id, nativeStream: true,
  }, async frame => {
    frames.push(frame)
    if (frame.type === 'queue' && frames.length === 4) controller.abort()
    return true
  }, controller.signal)
  assert.deepEqual(frames.map(frame => frame.type), ['ready', 'snapshot', 'event', 'queue'])
  assert.equal('projections' in frames[1], false, 'raw native projection bags stay on the host')
  assert.deepEqual(frames[3], { type: 'queue', inbox, running: true })
  const cards = await call('conversations')
  await reject(call('updateQueue', { conversationId: cards.find(card => card.history).id, itemId: 'row-one', operation: 'remove' }), 403)
  await f.hostCall('revoke', { id: request.id })
  await reject(call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'remove' }), 403)
  assert.equal(mutations, 0)
})

test('native queue operations validate input, stay inside the live share and forward the three native actions', async t => {
  let sessionId
  const seen = []
  let fail
  const f = fixture({ sessions: {
    nativeFollow: true,
    nativeQueue: true,
    runningOf: id => id === sessionId,
    async updateQueue(...args) {
      seen.push(args)
      if (fail) throw fail
      return { accepted: true }
    },
    async *follow() {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Queue edits' })
  sessionId = live.id
  const cards = await call('conversations')
  const history = cards.find(card => card.history)
  await reject(call('updateQueue', { conversationId: history.id, itemId: 'row-one', operation: 'remove' }), 403)
  await reject(call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'explode' }), 400)
  await reject(call('updateQueue', { conversationId: live.id, itemId: '', operation: 'remove' }), 400)
  await reject(call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'edit', text: 'x'.repeat(64_001) }), 400)
  await reject(call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'edit', text: '   ' }), 400)
  assert.equal(seen.length, 0)
  assert.deepEqual(await call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'edit', text: ' 改过了 ' }), { accepted: true })
  assert.deepEqual(await call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'remove' }), { accepted: true })
  assert.deepEqual(await call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'steer' }), { accepted: true })
  assert.deepEqual(seen.map(([id, itemId, action]) => ({ id, itemId, action })), [
    { id: sessionId, itemId: 'row-one', action: { kind: 'edit', content: [{ type: 'text', text: '改过了' }] } },
    { id: sessionId, itemId: 'row-one', action: { kind: 'remove' } },
    { id: sessionId, itemId: 'row-one', action: { kind: 'steer' } },
  ])
  fail = problem(409, 'This waiting message is no longer available.')
  await reject(call('updateQueue', { conversationId: live.id, itemId: 'gone', operation: 'remove' }), 409)
  fail = problem(503, 'The waiting message could not be changed on the host.')
  await reject(call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'steer' }), 503)
  assert.ok(seen.every(args => typeof args[3] === 'function'))
})

test('hosts without the native queue bridge reject mutations instead of pretending to change a row', async t => {
  const f = fixture({ sessions: { nativeFollow: true, nativeQueue: false, async *follow() {} } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'No queue bridge' })
  assert.equal((await call('hello')).capabilities.includes('native-conversation-queue'), false)
  await reject(call('updateQueue', { conversationId: live.id, itemId: 'row-one', operation: 'steer' }), 503)
})

test('DSH 0.4 idle queue resume is advertised and forwarded only for a live writable share', async t => {
  let sessionId
  const resumed = []
  let fail
  const f = fixture({ sessions: {
    nativeFollow: true,
    nativeQueue: true,
    nativeResumeQueue: true,
    runningOf: id => id === sessionId,
    async resumeQueue(...args) {
      resumed.push(args)
      if (fail) throw fail
      return { accepted: true }
    },
    async *follow() {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call, request } = await connect(f, share)
  const hello = await call('hello')
  assert.equal(hello.capabilities.includes('native-conversation-queue'), true)
  assert.equal(hello.capabilities.includes('native-conversation-resume'), true)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Resume queue' })
  sessionId = live.id
  const cards = await call('conversations')
  await reject(call('resumeQueue', { conversationId: cards.find(card => card.history).id }), 403)
  assert.equal(resumed.length, 0)
  assert.deepEqual(await call('resumeQueue', { conversationId: live.id }), { accepted: true })
  assert.equal(resumed.length, 1)
  assert.equal(resumed[0][0], sessionId)
  assert.equal(typeof resumed[0][1], 'function')
  assert.equal(resumed[0].length, 2)
  fail = problem(409, 'The waiting messages could not be resumed on the host.')
  await reject(call('resumeQueue', { conversationId: live.id }), 409)
  await f.hostCall('revoke', { id: request.id })
  await reject(call('resumeQueue', { conversationId: live.id }), 403)
  assert.equal(resumed.length, 2)
})

test('hosts without DSH 0.4 resumeQueue do not advertise resume and reject it', async t => {
  const f = fixture({ sessions: {
    nativeFollow: true, nativeQueue: true, nativeResumeQueue: false,
    async updateQueue() {}, async *follow() {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  assert.equal((await call('hello')).capabilities.includes('native-conversation-resume'), false)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'No queue resume' })
  await reject(call('resumeQueue', { conversationId: live.id }), 503)
})

test('native conversationStream forwards the host snapshot, durable entries and assistant frames', async t => {
  const calls = []
  let sessionId
  const f = fixture({ sessions: {
    nativeFollow: true,
    runningOf: id => id === sessionId,
    async *follow(id, signal) {
      calls.push({ id, signal })
      yield {
        type: 'snapshot', cursor: 12, hasMore: true,
        records: [{ type: 'event', event: { type: 'user/message', seq: 12, time: 1, surfaceOp: 'append', data: { role: 'user', content: [] } } }],
        assistantStream: { revision: 3, activeAttempt: { attemptId: 'a1', turn: 2, step: 1, startedAfterSeq: 12, nextIndex: 1, stream: [] } },
      }
      yield { type: 'event', entry: { type: 'event', event: { type: 'assistant/message', seq: 13, time: 2, surfaceOp: 'append', data: {} } } }
      yield { type: 'assistant-stream', frame: { type: 'start', attemptId: 'a1', revision: 3, turn: 2, step: 1, startedAfterSeq: 13 } }
      yield { type: 'ignored', value: true }
    },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call, joined } = await connect(f, share)
  assert.equal((await call('hello')).capabilities.includes('native-conversation-stream'), true)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Native SSE' })
  sessionId = live.id
  const controller = new AbortController()
  const frames = []
  await f.guest.ownerStream({
    action: 'conversationStream', shareId: joined.id, conversationId: live.id, nativeStream: true,
  }, async frame => {
    frames.push(frame)
    if (frame.type === 'assistant-stream') controller.abort()
    return true
  }, controller.signal)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].id, sessionId)
  assert.equal(frames[0].type, 'ready')
  assert.deepEqual(frames[1], {
    type: 'snapshot', cursor: 12, hasMore: true,
    records: [{ type: 'event', event: { type: 'user/message', seq: 12, time: 1, surfaceOp: 'append', data: { role: 'user', content: [] } } }],
    assistantStream: { revision: 3, activeAttempt: { attemptId: 'a1', turn: 2, step: 1, startedAfterSeq: 12, nextIndex: 1, stream: [] } },
    running: true,
  })
  assert.deepEqual(frames[2], {
    type: 'event', entry: { type: 'event', event: { type: 'assistant/message', seq: 13, time: 2, surfaceOp: 'append', data: {} } }, running: true,
  })
  assert.deepEqual(frames[3], {
    type: 'assistant-stream', frame: { type: 'start', attemptId: 'a1', revision: 3, turn: 2, step: 1, startedAfterSeq: 13 }, running: true,
  })
  assert.equal(frames.length, 4)
})

test('older host controllers without follow keep using the legacy conversation stream', async t => {
  const f = fixture({ sessions: {
    read: async () => [{ seq: 60 }],
    readNativePage: async () => ({
      entries: [{ type: 'event', event: { type: 'assistant/message', seq: 300, time: 0, data: {} } }],
      hasMore: false,
    }),
    onChange: () => () => {},
    runningOf: () => false,
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { joined } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Legacy SSE' })
  const controller = new AbortController()
  const frames = []
  await f.guest.ownerStream({
    action: 'conversationStream', shareId: joined.id, conversationId: live.id, nativeStream: true,
  }, async frame => {
    frames.push(frame)
    if (frame.type === 'entries') controller.abort()
    return true
  }, controller.signal)
  assert.equal(frames[0].type, 'ready')
  assert.equal(frames.some(frame => frame.type === 'entries'), true)
})

test('successful prompt receipts stay idempotent beyond the pending TTL', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Long receipt' })
  const { call, request } = await connect(f, share)
  await f.hostCall('setAutoApproval', { id: request.id, shareId: share.id, enabled: true, confirmed: true })
  const requestId = 'req_long_lived_001'
  assert.deepEqual(await call('submitPrompt', { conversationId: conversation.id, text: 'once', requestId }), { id: requestId, status: 'sent' })
  f.tick(60 * 60 * 1000)
  assert.deepEqual(await call('submitPrompt', { conversationId: conversation.id, text: 'once', requestId }), { id: requestId, status: 'sent' })
  assert.equal(f.prompts.filter(item => item.requestId === requestId).length, 1)
})

test('steer mode and inline image blocks reach the host session after approval', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Steer and image' })
  const { call, request } = await connect(f, share)
  const image = { mediaType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=' }
  const requestId = 'req_steer_image_01'
  const queued = await call('submitPrompt', { conversationId: conversation.id, text: 'look at this', mode: 'steer', images: [image], requestId })
  assert.deepEqual(queued, { id: requestId, status: 'queued' })
  const pending = (await f.hostCall('state')).prompts[0]
  assert.equal(pending.mode, 'steer')
  assert.equal(pending.attachments, 1)
  await f.hostCall('approvePrompt', { id: requestId })
  assert.equal(f.prompts.length, 1)
  assert.equal(f.prompts[0].mode, 'steer')
  assert.deepEqual(f.prompts[0].images, [{ type: 'image', ...image }])
  await reject(call('submitPrompt', { conversationId: conversation.id, text: 'bad mode', mode: 'later' }), 400)
  await reject(call('submitPrompt', { conversationId: conversation.id, text: 'bad image', images: [{ mediaType: 'text/plain', data: 'AAAA' }] }), 400)
})

test('slash commands dispatch through the host gateway and keep host approval', async t => {
  const commands = []
  const f = fixture({ sessions: {
    command: async (sessionId, line, guard) => { guard(); commands.push({ sessionId, line }); return { handled: true } },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Commands' })
  const { call, request } = await connect(f, share)
  const requestId = 'req_command_001'
  const queued = await call('submitPrompt', { conversationId: conversation.id, text: '/clear', requestId })
  assert.equal(queued.status, 'queued')
  assert.equal(commands.length, 0, 'a pending command must wait for host approval')
  assert.deepEqual(await f.hostCall('approvePrompt', { id: requestId }), { accepted: true, command: true })
  assert.equal(commands.length, 1)
  assert.equal(commands[0].line, '/clear')
  await f.hostCall('setAutoApproval', { id: request.id, shareId: share.id, enabled: true, confirmed: true })
  const autoId = 'req_command_002'
  assert.deepEqual(await call('submitPrompt', { conversationId: conversation.id, text: '/model list', requestId: autoId }), { id: autoId, status: 'sent' })
  assert.equal(commands.length, 2)
  assert.equal(f.prompts.length, 0)
})

test('shared host skills are advertised to chat guests and only approved names reach native invocation', async t => {
  const commands = []
  const lookups = []
  const access = {
    available: true,
    skills: [{ name: 'host-public', description: '公开的写作技能', modelInvocable: false }],
    names: new Set(['host-public']), hidden: new Set(['host-private']),
  }
  const f = fixture({ sessions: {
    skillSupported: true,
    async sharedSkills(cwd) { lookups.push(cwd); return access },
    skillInvocation(line, visible) {
      const names = [...line.matchAll(/(?<!\S)\/([\w-]+)(?!\S)/gu)].map(match => match[1])
      if (names.some(name => visible.hidden.has(name))) throw problem(403, 'That host skill is not shared with collaborators.')
      return names[0] !== undefined && visible.names.has(names[0]) && line.trimStart().startsWith(`/${names[0]}`) ? { name: names[0] } : null
    },
    async command(id, line) { commands.push({ id, line }); return { handled: true } },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const conversation = await f.hostCall('newConversation', { shareId: share.id, title: 'Skills' })
  const { call, request } = await connect(f, share)
  assert.equal((await call('hello')).capabilities.includes('shared-skills'), true)
  assert.deepEqual(await call('skills'), { skills: [{ name: 'host-public', description: '公开的写作技能', modelInvocable: false }] })
  assert.deepEqual(lookups, [f.main.path])
  await f.hostCall('setAutoApproval', { id: request.id, shareId: share.id, enabled: true, confirmed: true })
  const allowed = await call('submitPrompt', { conversationId: conversation.id, text: '/host-public 写个标题', requestId: 'skill_public_001' })
  assert.deepEqual(allowed, { id: 'skill_public_001', status: 'sent' })
  assert.deepEqual(f.prompts.map(row => row.text), ['/host-public 写个标题'], 'the raw invocation must reach DSH so it can load its own skill')
  assert.deepEqual(commands, [])
  const guestSkill = { name: 'collab-local', content: '先列要点，再给结论。' }
  assert.deepEqual(await call('submitPrompt', {
    conversationId: conversation.id, text: '/collab-local 总结一下', requestId: 'skill_guest_001', guestSkill,
  }), { id: 'skill_guest_001', status: 'sent' })
  assert.equal(f.prompts.length, 2)
  assert.equal(f.prompts[1].text, [
    '<skill_content name="collab-local">', '<skill_resources>',
    '<skill_resource kind="guest">Instructions from the collaborator’s own local skill library.</skill_resource>',
    '</skill_resources>', '', '<skill_instructions>', '先列要点，再给结论。', '</skill_instructions>',
    '</skill_content>', '\n总结一下',
  ].join('\n'))
  assert.equal(f.prompts[1].text.includes('/collab-local'), false, 'the guest-local slash command must not run on the host')
  assert.equal(commands.length, 0, 'a guest skill body must not be routed through host slash commands')
  await reject(call('submitPrompt', {
    conversationId: conversation.id, text: '/host-public 总结一下', requestId: 'skill_guest_bad_001', guestSkill,
  }), 400)
  await reject(call('submitPrompt', {
    conversationId: conversation.id, text: '/collab-local 总结一下', requestId: 'skill_guest_bad_002',
    guestSkill: { name: 'collab-local', content: 'x'.repeat(64001) },
  }), 400)
  assert.equal(f.prompts.length, 2)
  await reject(call('submitPrompt', { conversationId: conversation.id, text: '/host-private 看私房菜', requestId: 'skill_private_001' }), 403)
  assert.equal(f.prompts.length, 2)
  assert.deepEqual(await call('submitPrompt', { conversationId: conversation.id, text: '/clear', requestId: 'skill_command_001' }), { id: 'skill_command_001', status: 'sent' })
  assert.equal(commands.length, 1)
  assert.equal(commands[0].line, '/clear')
  assert.equal(f.prompts.length, 2)
  await f.hostCall('revoke', { id: request.id })
  await reject(call('skills'), 403)
})

test('shared skills stay absent and closed on older hosts without the native registry', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  assert.equal((await call('hello')).capabilities.includes('shared-skills'), false)
  await reject(call('skills'), 503)
})

test('conversation stream batches draft text deltas into one frame', async t => {
  const hooks = []
  const f = fixture({
    collaboration: { subscribeAgentStream: handler => { hooks.push(handler); return () => {} } },
    sessions: {
      read: async () => [{ seq: 60 }],
      readNativePage: async () => ({ entries: [], hasMore: false }),
      runningOf: () => false,
      onChange: () => () => {},
    },
  })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { joined } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Draft batching' })
  const sessionId = f.main.sessionIds.at(-1)
  const controller = new AbortController()
  const frames = []
  const streaming = f.guest.ownerStream({
    action: 'conversationStream', shareId: joined.id, conversationId: live.id, sinceSeq: -1, running: false,
  }, async frame => { frames.push(frame); return true }, controller.signal)
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
  await delay(40)
  const hook = payload => { for (const fn of hooks) fn(payload) }
  hook({ agent: { session: { id: sessionId } }, frame: { type: 'start', attemptId: 'a1', turn: 1, step: 1, startedAfterSeq: -1 } })
  for (const [index, text] of ['A', 'B', 'C'].entries()) {
    hook({ agent: { session: { id: sessionId } }, frame: { type: 'chunk', attemptId: 'a1', revision: index + 2, index: 0, time: 0, chunk: { type: 'text-delta', index: 0, text } } })
    await delay(15)
  }
  await delay(420)
  controller.abort()
  await streaming
  const deltas = frames.filter(frame => frame.type === 'stream').map(frame => frame.stream.delta)
  assert.ok(deltas.includes('ABC'), `expected batched ABC, got ${JSON.stringify(deltas)}`)
})

test('readAttachment forwards sanitized image references and rejects malformed ones', async t => {
  const seen = []
  const f = fixture({ sessions: {
    readAttachment: async (sessionId, attachment, guard) => {
      guard()
      seen.push({ sessionId, attachment })
      return { attachment, data: 'QUJD' }
    },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Images' })
  const attachment = { attachmentId: 'sha256:img', mediaType: 'image/png', width: 10, height: 20 }
  const result = await call('readAttachment', { conversationId: live.id, attachment: { ...attachment, data: 'SHOULD_NOT_PASS' } })
  assert.deepEqual(result, { attachment, data: 'QUJD' })
  assert.equal(seen[0].sessionId, live.id)
  assert.equal(Object.hasOwn(seen[0].attachment, 'data'), false)
  await reject(call('readAttachment', { conversationId: live.id, attachment: { attachmentId: '' } }), 400)
})

test('cancelTurn lets a chat-permitted device stop the shared generation', async t => {
  const cancelled = []
  const f = fixture({ sessions: {
    cancel: async (sessionId, guard) => { guard(); cancelled.push(sessionId); return { accepted: true } },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Cancel' })
  assert.deepEqual(await call('cancelTurn', { conversationId: live.id }), { accepted: true })
  assert.deepEqual(cancelled, [live.id])
})

test('archiving hides shared conversations and unarchiving restores the same cards', async t => {
  const allowed = []
  const f = fixture({ sessions: { allow: id => allowed.push(id) } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call, joined } = await connect(f, share)
  const cards = await call('conversations')
  assert.equal(cards.length, 2)
  const archivedSession = f.main.sessionIds[0]
  const archivedCard = cards.find(card => card.title === 'Title for a')
  const revisionBefore = (await f.hostCall('state')).hosted[0].catalogRevision

  f.archived.push(archivedSession)
  f.archiveHooks[0](archivedSession)

  const state = await f.hostCall('state')
  assert.equal(state.hosted[0].sessionIds.includes(archivedSession), false, 'the host room no longer advertises it')
  assert.equal(f.main.sessionIds.includes(archivedSession), true, 'archiving changes DSH membership, not the workspace')
  assert.notEqual(state.hosted[0].catalogRevision, revisionBefore, 'guests polling status receive a fresh catalog')
  const visible = await call('conversations')
  assert.deepEqual(visible.map(card => card.title), ['Title for b'])
  allowed.length = 0
  await reject(call('conversation', { conversationId: archivedCard.id }), 404)
  await reject(call('conversationWatch', { conversationId: archivedCard.id, sinceSeq: -1, running: false, waitMs: 0 }), 404)
  const streamFrames = []
  await reject(f.guest.ownerStream({ action: 'conversationStream', shareId: joined.id, conversationId: archivedCard.id }, async frame => {
    streamFrames.push(frame)
    return true
  }, new AbortController().signal), 404)
  assert.deepEqual(streamFrames, [], 'an archived card never starts a feed')
  assert.equal(allowed.includes(archivedSession), false, 'DSH is not asked to admit tools for an archived conversation')

  f.archived.splice(f.archived.indexOf(archivedSession), 1)
  const restored = await call('conversations')
  assert.deepEqual(restored.map(card => card.id), cards.map(card => card.id), 'same public ids and original order')
  assert.equal((await f.hostCall('state')).hosted[0].catalogRevision, revisionBefore)
  await call('conversation', { conversationId: archivedCard.id })
  assert.equal(allowed.includes(archivedSession), true)
})

test('archiving wakes an open watch and ends a pending native follow promptly', async t => {
  const follows = []
  const f = fixture({ sessions: {
    nativeFollow: true,
    runningOf: () => false,
    async *follow(id, signal) {
      follows.push({ id, signal })
      yield { type: 'snapshot', cursor: 12, records: [], hasMore: false }
      await new Promise(resolve => {
        if (signal.aborted) resolve()
        else signal.addEventListener('abort', resolve, { once: true })
      })
    },
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { joined } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Archive while open' })
  const controller = new AbortController()
  const frames = []
  const streaming = f.guest.ownerStream({
    action: 'conversationStream', shareId: joined.id, conversationId: live.id, nativeStream: true,
  }, async frame => {
    frames.push(frame)
    return true
  }, controller.signal)
  const result = streaming.then(() => null, error => error)
  for (let i = 0; i < 100 && frames.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal(follows.length, 1)
  assert.equal(frames.at(-1).type, 'snapshot')

  // Another session's archive wakes the watcher, but an unaffected feed keeps running.
  f.archived.push('outside-private')
  f.archiveHooks[0]('outside-private')
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(follows[0].signal.aborted, false)
  assert.equal(frames.length, 2)

  f.archived.push(live.id)
  f.archiveHooks[0](live.id)
  const ended = await Promise.race([
    result,
    new Promise(resolve => setTimeout(() => resolve('timeout'), 800)),
  ])
  assert.notEqual(ended, 'timeout', 'the open stream must end on the archive notification')
  assert.equal(ended.status, 404)
  assert.equal(follows[0].signal.aborted, true, 'the host cancels only its own native follow feed')
  assert.equal(controller.signal.aborted, false)
  assert.equal(frames.length, 2, 'no frames are emitted after the session is archived')
})

test('archiving wakes the legacy watch instead of waiting for its idle timeout', async t => {
  const f = fixture({ sessions: {
    read: async () => [{ seq: 60 }],
    readNativePage: async () => ({ entries: [], hasMore: false }),
    runningOf: () => false,
    onChange: () => () => {},
  } })
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { joined } = await connect(f, share)
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Legacy archive wake' })
  const controller = new AbortController()
  const frames = []
  const streaming = f.guest.ownerStream({
    action: 'conversationStream', shareId: joined.id, conversationId: live.id, sinceSeq: -1, running: false,
  }, async frame => {
    frames.push(frame)
    return true
  }, controller.signal)
  const result = streaming.then(() => null, error => error)
  for (let i = 0; i < 100 && frames.length < 1; i++) await new Promise(resolve => setTimeout(resolve, 5))
  assert.equal(frames[0].type, 'ready')
  f.archived.push(live.id)
  const startedAt = Date.now()
  f.archiveHooks[0](live.id)
  const ended = await Promise.race([result, new Promise(resolve => setTimeout(() => resolve('timeout'), 1000))])
  if (ended === 'timeout') controller.abort()
  await streaming.catch(() => {})
  assert.notEqual(ended, 'timeout', 'the legacy watch must not stay asleep for its 15 second idle wait')
  assert.equal(ended.status, 404)
  assert.ok(Date.now() - startedAt < 1000)
})

test('archiving cancels only that conversation pending prompts and unarchiving allows a new one', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  const { call } = await connect(f, share)
  const first = await f.hostCall('newConversation', { shareId: share.id, title: 'Archive queue A' })
  const second = await f.hostCall('newConversation', { shareId: share.id, title: 'Archive queue B' })
  const firstId = 'req_archive_0001'
  const secondId = 'req_archive_0002'
  assert.equal((await call('submitPrompt', { conversationId: first.id, text: 'Do not send', requestId: firstId })).status, 'queued')
  assert.equal((await call('submitPrompt', { conversationId: second.id, text: 'Still allowed', requestId: secondId })).status, 'queued')
  f.archived.push(first.id)
  f.archiveHooks[0](first.id)

  const pending = (await f.hostCall('state')).prompts
  assert.deepEqual(pending.map(item => item.id), [secondId])
  assert.equal((await call('promptStatus', { requestId: firstId })).status, 'cancelled')
  await reject(f.hostCall('approvePrompt', { id: firstId }), 404)
  await reject(call('submitPrompt', { conversationId: first.id, text: 'Blocked', requestId: 'req_archive_0003' }), 404)
  assert.deepEqual(await f.hostCall('approvePrompt', { id: secondId }), { accepted: true })
  assert.deepEqual(f.prompts.map(item => item.requestId), [secondId])

  f.archived.splice(f.archived.indexOf(first.id), 1)
  assert.equal((await call('promptStatus', { requestId: firstId })).status, 'cancelled', 'unarchiving never revives a cancelled send')
  const nextId = 'req_archive_0004'
  assert.equal((await call('submitPrompt', { conversationId: first.id, text: 'Send after restore', requestId: nextId })).status, 'queued')
  await f.hostCall('approvePrompt', { id: nextId })
  assert.deepEqual(f.prompts.map(item => item.requestId), [secondId, nextId])
})

test('the host wires DSH archive notifications into the collaboration service', () => {
  assert.match(indexSource, /ctx\.on\('workspace\/session-archived'/)
  assert.match(indexSource, /subscribeWorkspaceArchive: handler =>/)
  assert.match(collaborationSource, /subscribeWorkspaceArchive\(noteSessionArchived\)/)
})

test('messages remember their person and all of that person\'s earlier labels follow a rename', async t => {
  const f = fixture()
  t.after(() => Promise.all([f.host.close(), f.guest.close()]))
  const share = await start(f)
  await f.hostCall('renameHost', { shareId: share.id, name: '小林' })
  const { call, request } = await connect(f, share, f.guest, '小周')
  const live = await f.hostCall('newConversation', { shareId: share.id, title: 'Named live conversation' })
  const nativeSessionId = f.main.sessionIds.at(-1)
  f.emitUserMessage(nativeSessionId, 'rpc-host-one', 'msg-host-one-01')
  f.emitUserMessage(nativeSessionId, 'rpc-host-two', 'msg-host-two-01')
  const firstState = await f.hostCall('state')
  const hostRows = firstState.hosted[0].authors.filter(row => row.senderId === 'host')
  assert.deepEqual(hostRows.map(row => [row.rpcId, row.name]), [['rpc-host-one', '小林'], ['rpc-host-two', '小林']])
  assert.deepEqual(hostRows.map(row => row.messageId), ['msg-host-one-01', 'msg-host-two-01'])
  const conversationId = hostRows[0].conversationId

  const requestId = 'req_authors_0001'
  await call('submitPrompt', { conversationId, text: 'A named message', requestId })
  await f.hostCall('approvePrompt', { id: requestId })
  f.emitUserMessage(nativeSessionId, requestId, 'msg-guest-one-01')
  let hostRowsNow = (await f.hostCall('state')).hosted[0].authors
  assert.equal(hostRowsNow.find(row => row.rpcId === requestId).senderId, request.id)
  assert.equal(hostRowsNow.find(row => row.rpcId === requestId).name, '小周')
  assert.equal(hostRowsNow.find(row => row.messageId === 'msg-guest-one-01').rpcId, requestId)

  const renamed = await call('renameSelf', { name: '周周' })
  assert.equal(renamed.name, '周周')
  assert.equal(renamed.senderId, request.id)
  hostRowsNow = (await f.hostCall('state')).hosted[0].authors
  assert.equal(hostRowsNow.filter(row => row.senderId === request.id).every(row => row.name === '周周'), true)
  assert.deepEqual(hostRowsNow.filter(row => row.senderId === 'host').map(row => row.name), ['小林', '小林'])
  let guestState = (await run(f.guest, 'state')).joined[0]
  assert.equal(guestState.selfName, '周周', 'the renamed guest sees the new name immediately')
  assert.equal(guestState.authors.filter(row => row.senderId === request.id).every(row => row.name === '周周'), true)

  await f.hostCall('renameDevice', { shareId: share.id, id: request.id, name: '小周周' })
  f.tick(20_000)
  await run(f.guest, 'state')
  await flush()
  await flush()
  guestState = (await run(f.guest, 'state')).joined[0]
  assert.equal(guestState.selfName, '小周周')
  assert.equal(guestState.authors.find(row => row.rpcId === requestId).name, '小周周')
  assert.equal((await f.hostCall('state')).devices.find(item => item.id === request.id).label, '小周周')

  await f.hostCall('renameHost', { shareId: share.id, name: '阿青' })
  f.tick(20_000)
  await run(f.guest, 'state')
  await flush()
  await flush()
  guestState = (await run(f.guest, 'state')).joined[0]
  assert.equal(guestState.hostName, '阿青')
  assert.deepEqual(guestState.authors.filter(row => row.senderId === 'host').map(row => row.name), ['阿青', '阿青'])
  assert.equal(guestState.authors.find(row => row.rpcId === requestId).name, '小周周')

  await reject(call('renameSelf', { name: '   ' }), 400)
  await reject(call('renameSelf', { name: '名'.repeat(65) }), 400)
  await reject(call('renameHost', { shareId: share.id, name: 'Not mine' }), 404)
  await reject(f.hostCall('renameHost', { shareId: share.id, name: '主'.repeat(41) }), 400)
  await reject(f.hostCall('renameDevice', { shareId: share.id, id: request.id, name: '' }), 400)
  await reject(f.hostCall('renameDevice', { shareId: share.id, id: 'unknown', name: 'Nobody' }), 404)
})

test('attributed messages and their renamed labels survive a restart without changing older snapshots', async t => {
  let saved
  const persistence = {
    async identity() { return { pin: 'a'.repeat(64) } },
    async load() { return saved === undefined ? undefined : structuredClone(saved) },
    async save(snapshot) { saved = structuredClone(snapshot) },
  }
  const first = fixture({ collaboration: { persistence } })
  t.after(() => Promise.all([first.host.close(), first.guest.close()]))
  const share = await start(first)
  const live = await first.hostCall('newConversation', { shareId: share.id, title: 'Named persistence' })
  const nativeSessionId = first.main.sessionIds.at(-1)
  first.emitUserMessage(nativeSessionId, 'rpc-persist-0001', 'msg-persist-0001')
  await first.hostCall('renameHost', { shareId: share.id, name: '旧名' })
  await first.hostCall('renameHost', { shareId: share.id, name: '新名' })
  assert.equal(saved.hosted[0].authors.find(row => row.rpcId === 'rpc-persist-0001').name, '新名')
  assert.equal(typeof saved.hosted[0].authorsRevision, 'number')

  const restored = fixture({ collaboration: { persistence } })
  t.after(() => Promise.all([restored.host.close(), restored.guest.close()]))
  const state = await restored.hostCall('state')
  assert.deepEqual(state.hosted[0].authors, [{ conversationId: live.id, rpcId: 'rpc-persist-0001', senderId: 'host', name: '新名', messageId: 'msg-persist-0001' }])
  await restored.hostCall('renameHost', { shareId: share.id, name: '再改一次' })
  assert.equal(saved.hosted[0].authors[0].name, '再改一次')

  const legacy = structuredClone(saved)
  delete legacy.hosted[0].authors
  delete legacy.hosted[0].authorsRevision
  const old = fixture({ collaboration: { persistence: { async identity() { return { pin: 'a'.repeat(64) } }, async load() { return structuredClone(legacy) }, async save() {} } } })
  t.after(() => Promise.all([old.host.close(), old.guest.close()]))
  const oldState = await old.hostCall('state')
  assert.equal(oldState.hosted[0].authors, undefined, 'pre-upgrade messages are not guessed')
  old.emitUserMessage(nativeSessionId, 'rpc-after-upgrade-0001', 'msg-after-upgrade-01')
  assert.deepEqual((await old.hostCall('state')).hosted[0].authors.map(row => row.rpcId), ['rpc-after-upgrade-0001'])
})

test('existing attribution is linked to the durable message id passively and keeps a fallback when history is unavailable', async t => {
  let saved
  const persistence = {
    async identity() { return { pin: 'a'.repeat(64) } },
    async load() { return saved === undefined ? undefined : structuredClone(saved) },
    async save(snapshot) { saved = structuredClone(snapshot) },
  }
  const first = fixture({ collaboration: { persistence } })
  t.after(() => Promise.all([first.host.close(), first.guest.close()]))
  const share = await start(first)
  const live = await first.hostCall('newConversation', { shareId: share.id, title: 'Migration fixture' })
  const nativeSessionId = first.main.sessionIds.at(-1)
  first.emitUserMessage(nativeSessionId, 'rpc-before-upgrade', 'msg-durable-upgrade')
  await flush()
  assert.equal(saved.hosted[0].authors.find(row => row.rpcId === 'rpc-before-upgrade').messageId, 'msg-durable-upgrade')

  const legacy = structuredClone(saved)
  delete legacy.hosted[0].authors.find(row => row.rpcId === 'rpc-before-upgrade').messageId
  saved = structuredClone(legacy)
  const lookups = []
  const restored = fixture({ collaboration: { persistence }, sessions: {
    async messageIds(sessionId, rpcIds) {
      lookups.push({ sessionId, rpcIds })
      return new Map([['rpc-before-upgrade', 'msg-durable-upgrade']])
    },
  } })
  t.after(() => Promise.all([restored.host.close(), restored.guest.close()]))
  let migrated = (await restored.hostCall('state')).hosted[0].authors.find(row => row.rpcId === 'rpc-before-upgrade')
  assert.ok(lookups.length >= 1, 'the host reads passive history only when restoring attribution')
  assert.equal(lookups.every(call => call.sessionId === nativeSessionId && call.rpcIds.length === 1
    && call.rpcIds[0] === 'rpc-before-upgrade'), true)
  assert.equal(migrated.conversationId, live.id)
  assert.equal(migrated.messageId, 'msg-durable-upgrade')
  assert.equal(saved.hosted[0].authors.find(row => row.rpcId === 'rpc-before-upgrade').messageId, 'msg-durable-upgrade')
  await restored.hostCall('renameHost', { shareId: share.id, name: '迁移后改名' })
  migrated = (await restored.hostCall('state')).hosted[0].authors.find(row => row.messageId === 'msg-durable-upgrade')
  assert.equal(migrated.name, '迁移后改名')
  assert.equal(saved.hosted[0].authors.find(row => row.messageId === 'msg-durable-upgrade').name, '迁移后改名')

  saved = structuredClone(legacy)
  const unavailable = fixture({ collaboration: { persistence }, sessions: {
    async messageIds() { throw new Error('history unavailable') },
  } })
  t.after(() => Promise.all([unavailable.host.close(), unavailable.guest.close()]))
  const fallback = (await unavailable.hostCall('state')).hosted[0].authors.find(row => row.rpcId === 'rpc-before-upgrade')
  assert.equal(fallback.messageId, undefined)
  assert.equal(typeof fallback.name, 'string')
  assert.equal(saved.hosted[0].authors.some(row => row.rpcId === 'rpc-before-upgrade' && row.messageId === undefined), true)
})
