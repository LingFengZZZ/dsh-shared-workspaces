import assert from 'node:assert/strict'
import test from 'node:test'
import { createCollaboration, parseInvite } from '../src/collaboration.mjs'
import { createSessions, visibleMessages } from '../src/sessions.mjs'
import { isTailAddress, problem } from '../src/transport.mjs'

function fixture() {
  let now = 60_000
  let serial = 0
  let route
  let offline = false
  let readCount = 0
  const sent = []
  const ws = { id: 'original', path: 'G:\\projects\\shared', title: '共享项目', sessionIds: ['private-old-chat'] }
  const workspaces = { list: () => [ws], get: id => id === ws.id ? ws : undefined }
  const files = {
    validateRoot: async path => assert.equal(path, ws.path),
    listFiles: async () => ({ entries: [{ name: 'draft.txt', kind: 'file' }] }),
    readFile: async () => { readCount++; return { text: 'draft', revision: 'test-rev' } },
    saveFile: async (_root, _path, _text, _rev, guard) => { guard(); return { revision: 'next' } },
  }
  const sessions = {
    snapshot: async () => [],
    create: async (_workspaceId, title, guard) => {
      guard()
      const id = `new-${++serial}`
      ws.sessionIds.push(id)
      return { id, title }
    },
    read: async () => [],
    prompt: async (id, text, _requestId, guard, options = {}) => {
      guard()
      sent.push(options.images?.length ? { id, text, images: options.images } : { id, text })
      return { accepted: true }
    },
  }
  const node = (address, overlayAddress) => createCollaboration({ workspaces, files, sessions, now: () => now, network: {
    tailAddress: async () => address,
    listOverlayInterfaces: async () => [{ name: 'Test tunnel', kind: 'virtual', address: overlayAddress }],
    listen: async (host, port, dispatch, mode) => {
      route = dispatch
      return { address: host, port, fingerprint: mode === 'overlay' ? 'b'.repeat(64) : undefined, close: async () => { route = undefined } }
    },
    callPeer: async (_peer, request, source) => {
      if (!route || offline) throw problem(503, 'Offline.')
      return route(request, source)
    },
  } })
  return {
    host: node('100.64.0.1', '10.126.126.1'), guest: node('100.64.0.2', '10.126.126.2'),
    other: node('100.64.0.3', '10.126.126.3'), another: node('100.64.0.4', '10.126.126.4'), createNode: node, sent, ws,
    readCount: () => readCount,
    setOffline: value => { offline = value },
    tick: value => { now += value },
  }
}
const run = (client, action, params = {}) => client.owner({ action, ...params })
const denies = (promise, status) => assert.rejects(promise, { status })
const poll = async client => {
  await run(client, 'state')
  await new Promise(resolve => setImmediate(resolve))
  const state = await run(client, 'state')
  await new Promise(resolve => setImmediate(resolve))
  return state
}

async function startPair({ host, guest, ws }) {
  assert.deepEqual(await run(host, 'start'), { address: '100.64.0.1', port: 47821, mode: 'tailscale' })
  const shared = await run(host, 'share', { workspaceId: ws.id })
  const local = await run(guest, 'join', { invite: shared.invite, label: 'Collaborator' })
  const { requests } = await run(host, 'state')
  assert.equal(requests.length, 1)
  assert.equal(requests[0].address, '100.64.0.2')
  return { shared, local, device: requests[0] }
}

test('reusable invitation, individual approval, read-only default, write grant and revoke', async () => {
  const f = fixture()
  const { shared, local, device } = await startPair(f)
  // One invitation can be accepted by several devices. None of them inherits another's approval.
  const other = await run(f.other, 'join', { invite: shared.invite, label: 'Other device' })
  assert.equal(other.state, 'pending')
  assert.equal((await run(f.host, 'state')).requests.length, 2)
  await denies(run(f.other, 'readFile', { shareId: other.id, path: 'draft.txt' }), 403)
  const path = 'draft.txt'
  await denies(run(f.guest, 'readFile', { shareId: local.id, path }), 403)
  assert.equal(f.readCount(), 0)
  await run(f.host, 'pairApprove', { id: device.id })
  assert.equal((await poll(f.guest)).joined[0].writable, false)
  const op = (action, params = {}) => run(f.guest, action, { shareId: local.id, path, ...params })
  assert.deepEqual(await op('readFile'), { text: 'draft', revision: 'test-rev' })
  await denies(op('saveFile', { text: 'changes', revision: 'test-rev' }), 403)
  await run(f.host, 'grant', { id: device.id, writable: true })
  f.tick(15_000)
  assert.equal((await poll(f.guest)).joined[0].writable, true)
  assert.deepEqual(await op('saveFile', { text: 'changes', revision: 'test-rev' }), { revision: 'next' })
  await run(f.host, 'revoke', { id: device.id })
  await denies(op('readFile'), 403)
  f.tick(15_000)
  assert.equal((await poll(f.guest)).joined[0].state, 'revoked')
})

test('overlay pairing requires a selected local adapter and preserves owner approval', async () => {
  const f = fixture()
  const hostAddress = '10.126.126.1'
  const guestAddress = '10.126.126.2'
  await denies(run(f.host, 'start', { mode: 'overlay', address: guestAddress }), 400)
  assert.deepEqual(await run(f.host, 'start', { mode: 'overlay', address: hostAddress }), { address: hostAddress, port: 47821, mode: 'overlay' })
  const { invite } = await run(f.host, 'share', { workspaceId: f.ws.id })
  assert.equal(parseInvite(invite).fingerprint, 'b'.repeat(64))
  await denies(run(f.guest, 'join', { invite, label: 'Virtual guest' }), 400)
  await denies(run(f.guest, 'join', { invite, label: 'Virtual guest', address: hostAddress }), 400)
  const local = await run(f.guest, 'join', { invite, label: 'Virtual guest', address: guestAddress })
  const other = await run(f.other, 'join', { invite, label: 'Other guest', address: '10.126.126.3' })
  assert.equal(other.state, 'pending')
  const { requests } = await run(f.host, 'state')
  assert.equal(requests[0].address, guestAddress)
  assert.equal(requests.length, 2)
  assert.equal(local.state, 'pending')
  await run(f.host, 'pairApprove', { id: requests[0].id })
  await poll(f.guest)
  const call = (action, fields = {}) => run(f.guest, action, { path: 'draft.txt', shareId: local.id, ...fields })
  assert.deepEqual(await call('readFile'), { text: 'draft', revision: 'test-rev' })
  await denies(call('saveFile', { text: 'verified', revision: 'test-rev' }), 403)
  await run(f.host, 'grant', { id: requests[0].id, writable: true })
  assert.deepEqual(await call('saveFile', { text: 'verified', revision: 'test-rev' }), { revision: 'next' })
  await run(f.host, 'revoke', { id: requests[0].id })
  await denies(call('readFile'), 403)
})

test('an offline approved device can reconnect and does not retain write permission', async () => {
  const f = fixture()
  const { local, device } = await startPair(f)
  await run(f.host, 'pairApprove', { id: device.id })
  await run(f.host, 'grant', { id: device.id, writable: true })
  assert.equal((await poll(f.guest)).joined[0].state, 'approved')
  f.setOffline(true)
  f.tick(15_000)
  // One dropped heartbeat keeps the last known state: a single blip must not make the panel tear
  // down an open shared conversation. The second consecutive failure flips it to offline.
  assert.equal((await poll(f.guest)).joined[0].state, 'approved')
  f.tick(15_000)
  const offline = (await poll(f.guest)).joined[0]
  assert.equal(offline.id, local.id)
  assert.equal(offline.state, 'offline')
  assert.equal(offline.writable, false)
  assert.deepEqual(offline.permissions, { edit: false, manage: false, newConversation: false, changeModel: false, chat: false, reasoning: false })
  await run(f.host, 'grant', { id: device.id, writable: false })
  f.setOffline(false)
  f.tick(15_000)
  assert.equal((await poll(f.guest)).joined[0].state, 'approved')
  assert.equal((await poll(f.guest)).joined[0].writable, false)
})

test('invitations work repeatedly over time, revocation cancels pending requests and keeps approved devices', async () => {
  const f = fixture()
  await run(f.host, 'start')
  const share = await run(f.host, 'share', { workspaceId: f.ws.id })
  f.tick(30 * 24 * 60 * 60_000)
  const guest = await run(f.guest, 'join', { invite: share.invite, label: 'Guest' })
  const other = await run(f.other, 'join', { invite: share.invite, label: 'Other device' })
  assert.equal(guest.state, 'pending')
  assert.equal(other.state, 'pending')
  const { requests } = await run(f.host, 'state')
  assert.equal(requests.length, 2)
  const rejected = requests.find(item => item.label === 'Other device')
  await run(f.host, 'pairReject', { id: rejected.id })
  assert.equal((await poll(f.other)).joined[0].state, 'rejected')
  const approved = requests.find(item => item.label === 'Guest')
  await run(f.host, 'pairApprove', { id: approved.id })
  const pending = await run(f.another, 'join', { invite: share.invite, label: 'Still waiting' })
  const pendingRequest = (await run(f.host, 'state')).requests.find(item => item.label === 'Still waiting')
  assert.equal(pending.state, 'pending')
  await run(f.host, 'revokeInvite', { shareId: share.id })
  await denies(run(f.another, 'join', { invite: share.invite, label: 'Too late' }), 403)
  assert.equal((await run(f.host, 'state')).hosted[0].invite, undefined)
  assert.equal((await poll(f.guest)).joined[0].state, 'approved')
  assert.equal((await run(f.host, 'state')).requests.some(item => item.id === pendingRequest.id), false)
  await denies(run(f.host, 'pairApprove', { id: pendingRequest.id }), 404)
  const replacement = await run(f.host, 'share', { workspaceId: f.ws.id })
  assert.notEqual(replacement.invite, share.invite)
  await denies(run(f.another, 'join', { invite: share.invite, label: 'Old code' }), 403)
  assert.equal((await run(f.another, 'join', { invite: replacement.invite, label: 'New code' })).state, 'pending')
})

test('pending pairing requests are capped per room and source address', async () => {
  const f = fixture()
  await run(f.host, 'start')
  const share = await run(f.host, 'share', { workspaceId: f.ws.id })

  await run(f.guest, 'join', { invite: share.invite, label: 'First device' })
  await run(f.guest, 'join', { invite: share.invite, label: 'Second device' })
  await denies(run(f.guest, 'join', { invite: share.invite, label: 'Third device' }), 429)
  for (let index = 5; index <= 10; index++) {
    const client = f.createNode(`100.64.0.${index}`, `10.126.126.${index}`)
    await run(client, 'join', { invite: share.invite, label: `Device ${index}` })
  }
  const ninthSource = f.createNode('100.64.0.11', '10.126.126.11')
  await denies(run(ninthSource, 'join', { invite: share.invite, label: 'Room limit' }), 429)
  assert.equal((await run(f.host, 'state')).requests.length, 8)
})

test('concurrent invitation rotation returns only an invitation from its completed save', async () => {
  const ws = { id: 'concurrent', path: 'G:\\projects\\concurrent', title: 'Concurrent', sessionIds: [] }
  let saveCount = 0
  let releaseThirdSave
  let saved
  const persistence = {
    load: async () => undefined,
    identity: async () => ({ pin: 'a'.repeat(64) }),
    save: async snapshot => {
      const next = structuredClone(snapshot)
      saveCount++
      if (saveCount === 3) await new Promise(resolve => { releaseThirdSave = resolve })
      saved = next
    },
  }
  const collaboration = createCollaboration({
    workspaces: { get: id => id === ws.id ? ws : undefined, list: () => [ws] },
    files: { validateRoot: async () => {} },
    sessions: { snapshot: async () => [] },
    persistence,
    network: {
      tailAddress: async () => '100.64.0.1',
      listen: async (address, port, _dispatch, mode, identity) => ({ address, port, mode, pin: identity.pin, close: async () => {} }),
      callPeer: async () => { throw new Error('unused') },
    },
  })
  try {
    await collaboration.ready
    await collaboration.owner({ action: 'start', mode: 'tailscale' })
    const first = collaboration.owner({ action: 'share', workspaceId: ws.id })
    const second = collaboration.owner({ action: 'share', workspaceId: ws.id })
    for (let index = 0; index < 100 && saveCount < 3; index++) await new Promise(resolve => setImmediate(resolve))
    assert.equal(saveCount, 3, 'the second room save should be waiting at the persistence gate')

    const firstResult = await first
    const durableInvite = saved.hosted[0].invite.text
    assert.equal(firstResult.invite, durableInvite)

    releaseThirdSave()
    const secondResult = await second
    assert.notEqual(secondResult.invite, firstResult.invite)
    assert.equal(saved.hosted[0].invite.text, secondResult.invite)
  } finally {
    releaseThirdSave?.()
    await collaboration.close()
  }
})

test('private sessions cannot be read and prompts only enter DSH after owner approval', async () => {
  const f = fixture()
  const { local, device } = await startPair(f)
  await run(f.host, 'pairApprove', { id: device.id })
  await poll(f.guest)
  const op = (action, params = {}) => run(f.guest, action, { shareId: local.id, ...params })
  assert.deepEqual(await op('conversations'), [])
  await denies(op('conversation', { conversationId: 'private-old-chat' }), 404)
  await denies(op('newConversation', { title: 'Review' }), 403)
  await run(f.host, 'grant', { id: device.id, permission: 'newConversation', enabled: true })
  await run(f.host, 'grant', { id: device.id, permission: 'chat', enabled: true })
  const newChat = await op('newConversation', { title: 'Review' })
  const { id } = await op('submitPrompt', { conversationId: newChat.id, text: 'Please review' })
  assert.deepEqual(f.sent, [])
  await denies(op('approvePrompt', { id }), 404)
  const requested = await run(f.host, 'state')
  assert.equal(requested.prompts[0].text, 'Please review')
  assert.deepEqual(await run(f.host, 'approvePrompt', { id }), { accepted: true })
  await denies(run(f.host, 'approvePrompt', { id }), 404)
  assert.deepEqual(f.sent, [{ id: newChat.id, text: 'Please review' }])
  const next = await op('submitPrompt', { conversationId: newChat.id, text: 'Another' })
  await run(f.host, 'revoke', { id: device.id })
  await denies(run(f.host, 'approvePrompt', next), 404)
})

test('prompt images allow four pictures totaling 32 MiB and reject an oversized batch before approval', async () => {
  const f = fixture()
  const { local, device } = await startPair(f)
  await run(f.host, 'pairApprove', { id: device.id })
  await run(f.host, 'grant', { id: device.id, permission: 'newConversation', enabled: true })
  await run(f.host, 'grant', { id: device.id, permission: 'chat', enabled: true })
  await poll(f.guest)
  const op = (action, params = {}) => run(f.guest, action, { shareId: local.id, ...params })
  const newChat = await op('newConversation', { title: 'Images' })
  const eightMiB = Buffer.alloc(8 * 1024 * 1024, 0x5a).toString('base64')
  const images = Array.from({ length: 4 }, (_, index) => ({
    mediaType: 'image/png', data: eightMiB, name: `page-${index + 1}.png`,
  }))
  const queued = await op('submitPrompt', { conversationId: newChat.id, text: '', images })
  assert.equal(queued.status, 'queued')
  assert.deepEqual(await run(f.host, 'approvePrompt', { id: queued.id }), { accepted: true })
  assert.equal(f.sent.length, 1)
  assert.equal(f.sent[0].images.length, 4)
  assert.strictEqual(f.sent[0].images[3].data, eightMiB)
  assert.equal(f.sent[0].images[3].name, 'page-4.png')

  const oneByteTooMany = Buffer.alloc(8 * 1024 * 1024 + 1, 0x6b).toString('base64')
  const oversized = images.slice(0, 3).concat({ mediaType: 'image/jpeg', data: oneByteTooMany })
  await denies(op('submitPrompt', { conversationId: newChat.id, text: '', images: oversized }), 413)
  assert.equal((await run(f.host, 'state')).prompts.length, 0)
})

test('only local Tailscale IPv4 invitations are accepted', () => {
  for (const address of ['127.0.0.1', '100.63.1.2', '100.128.1.2', '100.64.256.1', '100.064.0.1']) {
    assert.equal(isTailAddress(address), false)
    assert.throws(() => parseInvite(`dshshare1:${address}:47821:${'a'.repeat(43)}`), { status: 400 })
  }
  assert.equal(isTailAddress('100.127.255.255'), true)
  assert.throws(() => parseInvite(`dshshare1:100.64.0.1:99:${'a'.repeat(43)}`), { status: 400 })
})

test('chat view only exports normal user and assistant text', () => {
  const part = (type, text) => ({ type, text })
  const user = { role: 'user', source: { kind: 'user' }, content: [part('text', 'Question'), part('file', 'private')] }
  const assistant = { role: 'assistant', source: { kind: 'model' }, content: [part('reasoning', 'private'), part('text', 'Answer')] }
  const values = visibleMessages([
    { event: { type: 'user/message', data: user } },
    { event: { type: 'assistant/message', data: { message: assistant } } },
    { event: { type: 'tool/result', data: { message: assistant } } },
  ])
  assert.deepEqual(values, [{ role: 'user', text: 'Question' }, { role: 'assistant', text: 'Answer' }])
})

test('DSH integration restricts tools before prompt admission', async () => {
  let guard
  const steps = []
  const agent = { id: 'session', ctx: { tools: { restrict(request) {
    steps.push(['restrict', request])
    return () => steps.push(['release restriction'])
  } } } }
  const sessions = createSessions({
    tools: { guard: callback => { guard = callback; return () => {} } },
    sessionController: {
      create: async () => ({ sessionId: agent.id }), rename: async () => {},
      resolveAgent: async () => ({ agent }), prompt: async () => steps.push(['prompt']),
    },
  })
  await sessions.create('workspace', 'Title')
  assert.equal(typeof guard({ agent }), 'string')
  assert.equal(guard({ agent: { id: 'elsewhere' } }), undefined)
  await sessions.prompt(agent.id, 'Question', 'id', () => steps.push(['approval']))
  assert.deepEqual(steps, [['restrict', { allow: [] }], ['approval'], ['prompt']])
  sessions.close()
  assert.deepEqual(steps.at(-1), ['release restriction'])
})
