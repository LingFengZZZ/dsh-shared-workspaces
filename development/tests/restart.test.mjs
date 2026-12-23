import assert from 'node:assert/strict'
import test from 'node:test'
import { networkInterfaces } from 'node:os'
import { createCollaboration, parseInvite } from '../src/collaboration.mjs'
import { isPublicIpv6, problem } from '../src/transport.mjs'

const denied = { edit: false, manage: false, newConversation: false, changeModel: false, chat: false, reasoning: false }
const flush = () => new Promise(resolve => setImmediate(resolve))
function fixture(t, mode = 'overlay', { invitationConfig } = {}) {
  let now = 60_000
  const ws = { id: 'workspace-a', path: 'G:\\projects\\sample', title: 'Sample', sessionIds: ['old'] }
  const allWorkspaces = [ws]
  const workspaces = { get: id => allWorkspaces.find(item => item.id === id), list: () => allWorkspaces }
  const files = { async validateRoot() {}, async listFiles() { return { entries: [] } }, async readFile() { return { text: 'sample' } }, async saveFile(_r, _p, _t, _v, guard) { guard(); return { revision: 'updated' } } }
  let serial = 0
  const restored = []
  const sent = []
  const sessions = {
    async snapshot() { return [{ id: 'old', title: 'History', throughSeq: 4 }] },
    async readNativePage(_id, { cursor }) {
      return {
        entries: [{ type: 'event', event: { type: 'assistant/message', seq: cursor == null ? 12 : 5, time: 0,
          data: { turn: 1, step: 1, message: { id: 'm', role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: 'old page' }] }, stream: [] } } }],
        nextCursor: cursor == null ? 2 : null,
        hasMore: cursor == null,
      }
    },
    async create(_id, title, guard) { guard(); const id = `new-${++serial}`; ws.sessionIds.push(id); return { id, title } },
    async read() { return [] },
    async prompt(id, text, requestId, guard) { guard(); sent.push({ id, text, requestId }); return { accepted: true } },
    restore(id) { restored.push(id) },
  }
  const servers = new Map(), instances = []
  const hostStore = { pin: 'a'.repeat(64) }, guestStore = { pin: 'b'.repeat(64) }
  const ipv6 = mode === 'ipv6'
    ? [...new Set(Object.values(networkInterfaces()).flat().filter(item => item && !item.internal && isPublicIpv6(item.address)).map(item => item.address))]
    : []
  if (ipv6 && mode === 'ipv6' && ipv6.length < 2) { t.skip('Two public IPv6 addresses on this machine are needed for the loopback pairing fixture'); return undefined }
  const base = mode === 'overlay' ? '10.42.0.' : '100.64.0.'
  let hostAddress = mode === 'ipv6' ? ipv6[0] : `${base}1`, guestAddress = mode === 'ipv6' ? ipv6[1] : `${base}2`
  function node(store, getAddress) {
    const instance = createCollaboration({ workspaces, files, sessions, now: () => now, invitationConfig, persistence: {
      load: async () => structuredClone(store.data),
      save: async data => { if (store.fail) throw new Error('Disk unavailable'); store.data = structuredClone(data) },
      identity: async () => ({ pin: store.pin }),
    }, network: {
      tailAddress: async () => getAddress(),
      listOverlayInterfaces: async () => [{ address: getAddress() }],
      async listen(address, port, dispatch, mode, identity) {
        const endpoint = `${address}:${port}`
        if (servers.has(endpoint)) throw problem(409, 'Address already bound.')
        if (store.failNextListen) {
          store.failNextListen = false
          throw problem(409, 'Address already in use.')
        }
        const server = { dispatch, pin: identity.pin }
        servers.set(endpoint, server)
        return { address, port, mode, pin: identity.pin, close: async () => { if (servers.get(endpoint) === server) servers.delete(endpoint) } }
      },
      async callPeer(peer, request, source) {
        const server = servers.get(`${peer.address}:${peer.port}`)
        if (!server) throw problem(503, 'Host unavailable.')
        if (peer.pin !== undefined && peer.pin !== server.pin) throw problem(412, 'Host identity mismatch.')
        return server.dispatch(request, source)
      },
    } })
    instances.push(instance)
    return instance
  }
  const f = { mode, ws, files, hostStore, guestStore, restored, sent, node, tick: n => { now += n }, hostAddress: () => hostAddress, guestAddress: () => guestAddress,
    addWorkspace(id) {
      const extra = { id, path: `G:\\projects\\${id}`, title: id, sessionIds: ['old'] }
      allWorkspaces.push(extra)
      return extra
    },
    async restartHost(address = hostAddress) { await f.host.close(); hostAddress = address; f.host = node(hostStore, () => hostAddress); await f.host.ready },
    async restartGuest(address = guestAddress) { await f.guest.close(); guestAddress = address; f.guest = node(guestStore, () => guestAddress); await f.guest.ready } }
  f.host = node(hostStore, () => hostAddress); f.guest = node(guestStore, () => guestAddress)
  t.after(() => Promise.all(instances.map(instance => instance.close())))
  f.hostCall = (action, values = {}) => f.host.owner({ action, ...values })
  f.guestCall = (action, values = {}) => f.guest.owner({ action, ...values })
  f.openRoom = async () => {
    await f.hostCall('start', { mode, address: hostAddress, port: 47821 })
    return f.hostCall('share', { workspaceId: ws.id })
  }
  f.pair = async room => {
    const local = await f.guestCall('join', { invite: room.invite, label: 'Guest', address: guestAddress })
    const device = (await f.hostCall('state')).requests[0]
    await f.hostCall('pairApprove', { id: device.id })
    await f.waitStatus('approved')
    return { local, device }
  }
  f.waitStatus = async expected => {
    for (let i = 0; i < 8; i++) {
      f.tick(16000)
      await f.guestCall('state'); await flush()
      const value = (await f.guestCall('state')).joined[0]
      if (value?.state === expected) return value
    }
    assert.fail(`Room did not reach ${expected}`)
  }
  f.waitAuto = async predicate => {
    for (let i = 0; i < 20; i++) {
      await flush()
      const state = await f.hostCall('state')
      if (predicate(state)) return state
    }
    assert.fail('The host did not finish its automatic reconnect attempt')
  }
  return f
}

for (const mode of ['overlay', 'tailscale', 'ipv6']) test(`durable ${mode} room keeps its reusable invitation, then returns paused and restores existing pairing read-only`, async t => {
  const f = fixture(t, mode)
  if (!f) return
  const room = await f.openRoom()
  assert.ok(room.invite.startsWith({ overlay: 'dshshare3:', tailscale: 'dshshare4:', ipv6: 'dshshare6:' }[mode]))
  assert.equal(parseInvite(room.invite).pin, mode === 'ipv6' ? undefined : f.hostStore.pin)
  const { local, device } = await f.pair(room)
  const live = await f.hostCall('newConversation', { shareId: room.id, title: 'Live' })
  const old = (await f.guestCall('conversations', { shareId: local.id })).find(item => item.history)
  const page = await f.guestCall('conversation', { shareId: local.id, conversationId: old.id })
  for (const permission of Object.keys(denied)) await f.hostCall('grant', { id: device.id, permission, enabled: true })
  await f.hostCall('grant', { id: device.id, permission: 'chat', enabled: true })
  await f.guestCall('submitPrompt', { shareId: local.id, conversationId: live.id, text: 'pending' })
  await f.hostCall('setAutoApproval', { id: device.id, shareId: room.id, enabled: true, confirmed: true })
  assert.equal(f.hostStore.data.hosted[0].devices[0].autoApprove, undefined)
  assert.equal(f.hostStore.data.hosted[0].devices[0].permissions, undefined)
  assert.equal(f.hostStore.data.prompts, undefined)
  const paused = await f.hostCall('pause', { shareId: room.id })
  assert.equal(paused.invite, room.invite)
  assert.equal((await f.hostCall('state')).hosted[0].invite, room.invite)
  await f.restartHost()
  await f.restartGuest()
  const state = await f.hostCall('state')
  assert.equal(state.listening, null)
  assert.equal(state.hosted[0].id, room.id)
  assert.equal(state.hosted[0].paused, true)
  assert.equal(state.hosted[0].invite, room.invite)
  assert.deepEqual(state.prompts, [])
  assert.deepEqual(state.requests, [])
  assert.deepEqual(state.devices[0].permissions, denied)
  assert.equal(state.devices[0].autoApprove, false)
  assert.equal(state.devices[0].online, false)
  assert.equal((await f.guestCall('state')).joined[0].state, 'offline')
  await assert.rejects(f.hostCall('conversations', { shareId: room.id }), { status: 503 })
  await f.hostCall('start', { mode, address: f.hostAddress(), port: 47821 })
  await assert.rejects(f.hostCall('share', { workspaceId: f.ws.id }), { status: 503 })
  assert.equal((await f.waitStatus('offline')).state, 'offline')
  assert.equal((await f.hostCall('restore', { shareId: room.id })).paused, false)
  assert.equal((await f.hostCall('state')).hosted[0].invite, room.invite)
  const approved = await f.waitStatus('approved')
  assert.deepEqual(approved.permissions, denied)
  assert.equal(approved.id, local.id)
  assert.deepEqual(f.restored, [live.id])
  const olderPage = await f.guestCall('conversation', { shareId: local.id, conversationId: old.id, cursor: page.nextCursor })
  // The cursor is accepted after the restart and still serves the same transcript text.
  assert.equal(olderPage.entries[0].event.data.message.content[0].text, page.entries[0].event.data.message.content[0].text)
  assert.equal(olderPage.nextCursor, null)
  await assert.rejects(f.guestCall('saveFile', { shareId: local.id, path: 'sample.txt', text: 'x', revision: null }), { status: 403 })
  await f.guestCall('submitPrompt', { shareId: local.id, conversationId: live.id, text: 'manual again' })
  assert.equal(f.sent.length, 0)
  assert.equal((await f.hostCall('state')).prompts.length, 1)
  // A device that has never paired can still use the original code after pause, restart and restore.
  const fresh = f.node({ pin: 'c'.repeat(64) }, () => f.guestAddress())
  await fresh.ready
  const pending = await fresh.owner({ action: 'join', invite: room.invite, label: 'After restart', address: f.guestAddress() })
  assert.equal(pending.state, 'pending')
  assert.equal((await f.hostCall('state')).requests.some(item => item.label === 'After restart'), true)
  const newInvite = await f.hostCall('share', { workspaceId: f.ws.id })
  assert.equal(parseInvite(newInvite.invite).pin, parseInvite(room.invite).pin)
  assert.notEqual(newInvite.invite, room.invite)
  assert.equal((await f.hostCall('state')).hosted[0].invite, newInvite.invite)
  await assert.rejects(fresh.owner({ action: 'join', invite: room.invite, label: 'Old code', address: f.guestAddress() }), { status: 403 })
})

for (const mode of ['overlay', 'tailscale', 'ipv6']) test(`a revoked durable ${mode} invitation stays revoked after restart`, async t => {
  const f = fixture(t, mode)
  if (!f) return
  const room = await f.openRoom()
  await f.hostCall('pause', { shareId: room.id })
  await f.restartHost()
  let state = await f.hostCall('state')
  assert.equal(state.hosted[0].paused, true)
  assert.equal(state.hosted[0].invite, room.invite)
  await f.hostCall('start', { mode, address: f.hostAddress(), port: 47821 })
  await f.hostCall('restore', { shareId: room.id })
  assert.equal((await f.hostCall('state')).hosted[0].invite, room.invite)

  const rotated = await f.hostCall('share', { workspaceId: f.ws.id })
  assert.notEqual(rotated.invite, room.invite)
  const fresh = f.node({ pin: 'd'.repeat(64) }, () => f.guestAddress())
  await fresh.ready
  // The replacement code is usable before revocation, for a separate approval.
  const pending = await fresh.owner({ action: 'join', invite: rotated.invite, label: 'Invited later', address: f.guestAddress() })
  assert.equal(pending.state, 'pending')
  const revoked = await f.hostCall('revokeInvite', { shareId: room.id })
  assert.equal(revoked.invite, undefined)
  assert.equal((await f.hostCall('state')).hosted[0].invite, undefined)

  await f.restartHost()
  state = await f.hostCall('state')
  assert.equal(state.hosted[0].invite, undefined)
  await f.hostCall('start', { mode, address: f.hostAddress(), port: 47821 })
  await f.hostCall('restore', { shareId: room.id })
  const late = f.node({ pin: 'e'.repeat(64) }, () => f.guestAddress())
  await late.ready
  await assert.rejects(late.owner({ action: 'join', invite: rotated.invite, label: 'Too late', address: f.guestAddress() }), { status: 403 })

  // Starting afresh after a restart creates a new code, and the revoked/old codes both stay invalid.
  const replacement = await f.hostCall('share', { workspaceId: f.ws.id })
  assert.notEqual(replacement.invite, rotated.invite)
  await assert.rejects(late.owner({ action: 'join', invite: rotated.invite, label: 'Still too late', address: f.guestAddress() }), { status: 403 })
})

test('pending pairings and unapproved requests do not survive restart', async t => {
  const f = fixture(t, 'overlay')
  const room = await f.openRoom()
  await f.guestCall('join', { invite: room.invite, label: 'Not yet trusted', address: f.guestAddress() })
  assert.deepEqual(f.guestStore.data?.joined ?? [], [])
  assert.deepEqual((await f.hostCall('state')).requests.map(item => item.label), ['Not yet trusted'])
  assert.deepEqual(f.hostStore.data.hosted[0].devices, [])
  await f.restartHost()
  await f.restartGuest()
  assert.deepEqual((await f.hostCall('state')).requests, [])
  assert.deepEqual((await f.guestCall('state')).joined, [])
})

test('changing pinned endpoint survives address changes and rejects wrong host identity', async t => {
  const f = fixture(t)
  const room = await f.openRoom()
  const { local } = await f.pair(room)
  await f.restartHost('10.42.0.10')
  await f.restartGuest('10.42.0.20')
  await f.hostCall('restore', { shareId: room.id, address: f.hostAddress() })
  const updated = await f.guestCall('updateEndpoint', { shareId: local.id, address: f.hostAddress(), localAddress: f.guestAddress() })
  assert.equal(updated.state, 'offline')
  assert.equal((await f.waitStatus('approved')).address, f.hostAddress())
  assert.equal(f.hostStore.data.hosted[0].devices[0].address, f.guestAddress())
  await f.restartHost()
  const original = f.hostStore.pin
  f.hostStore.pin = 'c'.repeat(64)
  await f.hostCall('restore', { shareId: room.id })
  await f.guestCall('updateEndpoint', { shareId: local.id, address: f.hostAddress(), localAddress: f.guestAddress() })
  assert.equal((await f.waitStatus('offline')).state, 'offline')
  await f.waitStatus('offline')
  assert.equal((await f.guestCall('state')).joined[0].identityMismatch, true)
  f.hostStore.pin = original
})

test('paused room device revocation and room deletion survive restart', async t => {
  const f = fixture(t)
  const room = await f.openRoom()
  const { device } = await f.pair(room)
  await f.hostCall('pause', { shareId: room.id })
  await f.hostCall('revoke', { id: device.id })
  await f.restartHost()
  assert.equal((await f.hostCall('state')).devices.length, 0)
  await f.hostCall('restore', { shareId: room.id })
  assert.equal((await f.waitStatus('revoked')).state, 'revoked')
  await f.guestCall('leave', { shareId: (await f.guestCall('state')).joined[0].id })
  await f.restartGuest()
  assert.deepEqual((await f.guestCall('state')).joined, [])
  await f.hostCall('unshare', { shareId: room.id })
  await f.restartHost()
  assert.deepEqual((await f.hostCall('state')).hosted, [])
})

test('failed durable revocation closes exposure and reports the failure', async t => {
  const f = fixture(t)
  const room = await f.openRoom()
  const { device, local } = await f.pair(room)
  f.hostStore.fail = true
  await assert.rejects(f.hostCall('revoke', { id: device.id }), { status: 503 })
  assert.equal((await f.hostCall('state')).listening, null)
  await assert.rejects(f.guestCall('conversations', { shareId: local.id }), { status: 503 })
  await assert.rejects(f.hostCall('restore', { shareId: room.id }), { status: 503 })
})

test('malformed durable state is rejected before room hydration', async t => {
  const f = fixture(t)
  await f.openRoom()
  await f.host.close()
  f.hostStore.data.hosted[0].path = '..\\invalid'
  await assert.rejects(f.restartHost(), { status: 503 })
})

test('a restart drops grants and automatic approval until the owner grants them again', async t => {
  const f = fixture(t)
  const room = await f.openRoom()
  const { device } = await f.pair(room)
  await f.hostCall('grant', { id: device.id, permission: 'chat', enabled: true })
  await f.hostCall('setAutoApproval', { id: device.id, shareId: room.id, enabled: true, confirmed: true })
  const live = (await f.hostCall('state')).devices.find(item => item.id === device.id)
  assert.equal(live?.permissions?.chat, true)
  assert.equal(live?.autoApprove, true)

  // Restart resumed rooms are paused on purpose and every device starts denied; this test pins
  // that fail-safe so a future change cannot quietly bring a revoked grant back.
  await f.restartHost()
  const after = (await f.hostCall('state')).devices.find(item => item.id === device.id)
  assert.equal(after?.permissions?.chat, false, 'granted permission must not survive a restart')
  assert.equal(after?.autoApprove, false, 'automatic approval must not survive a restart')
})

test('exit auto reconnect is opt-in and only carries forward rooms still shared at the most recent exit', async t => {
  const settings = { autoReconnect: false }
  const f = fixture(t, 'overlay', { invitationConfig: settings })
  const room = await f.openRoom()
  assert.equal(f.hostStore.data.hosted[0].resumeOnStart, true, 'an actively shared room records its restore intent')

  await f.restartHost()
  let state = await f.hostCall('state')
  assert.equal(state.listening, null)
  assert.equal(state.hosted[0].paused, true)
  assert.equal(state.hosted[0].autoReconnectError, undefined)
  assert.equal(f.hostStore.data.hosted[0].resumeOnStart, false, 'a startup that leaves the room paused retires its restore intent')

  // The setting is read when DSH starts, not as an instruction to lift an existing pause.
  settings.autoReconnect = true
  state = await f.hostCall('state')
  assert.equal(state.listening, null)
  assert.equal(state.hosted[0].paused, true)

  await f.restartHost()
  state = await f.hostCall('state')
  assert.equal(state.listening, null, 'enabling the setting later does not revive a room paused at the previous exit')
  assert.equal(state.hosted[0].paused, true)

  // A room restored by the owner is active again and can be carried into the next start.
  await f.hostCall('restore', { shareId: room.id })
  assert.equal(f.hostStore.data.hosted[0].resumeOnStart, true)
  await f.restartHost()
  state = await f.hostCall('state')
  assert.ok(state.listening)
  assert.equal(state.hosted[0].paused, false)
  assert.equal(state.hosted[0].invite, room.invite)
})

test('enabled exit auto reconnect restores an active room without approving strangers or restoring authority', async t => {
  const f = fixture(t, 'overlay', { invitationConfig: { autoReconnect: true } })
  const room = await f.openRoom()
  const { local, device } = await f.pair(room)
  for (const permission of ['edit', 'chat']) {
    await f.hostCall('grant', { id: device.id, permission, enabled: true })
  }
  await f.hostCall('setAutoApproval', { id: device.id, shareId: room.id, enabled: true, confirmed: true })
  const stranger = f.node({ pin: 'c'.repeat(64) }, () => f.guestAddress())
  await stranger.ready
  await stranger.owner({ action: 'join', invite: room.invite, label: 'Not approved yet', address: f.guestAddress() })
  assert.equal((await f.hostCall('state')).requests.length, 1)

  await f.restartHost()
  const state = await f.hostCall('state')
  assert.ok(state.listening)
  assert.equal(state.hosted[0].paused, false)
  assert.equal(state.hosted[0].invite, room.invite)
  assert.equal(state.hosted[0].autoReconnectError, undefined)
  assert.deepEqual(state.requests, [], 'an unapproved request never survives a restart')
  assert.deepEqual(state.devices.map(item => item.id), [device.id], 'the stranger was not approved automatically')
  assert.deepEqual(state.devices[0].permissions, denied)
  assert.equal(state.devices[0].autoApprove, false)

  await f.restartGuest()
  const approved = await f.waitStatus('approved')
  assert.equal(approved.id, local.id)
  assert.deepEqual(approved.permissions, denied)
})

test('auto reconnect restores only rooms left actively shared; manual pauses and deliberate stops stay paused', async t => {
  const f = fixture(t, 'overlay', { invitationConfig: { autoReconnect: true } })
  const otherA = f.addWorkspace('workspace-manual-pause')
  const otherB = f.addWorkspace('workspace-deliberate-stop')
  const pausedByOwner = await f.openRoom()
  const stoppedOnPurpose = await f.hostCall('share', { workspaceId: otherA.id })
  const stillActive = await f.hostCall('share', { workspaceId: otherB.id })
  await f.hostCall('pause', { shareId: pausedByOwner.id })
  assert.equal(f.hostStore.data.hosted.find(item => item.id === pausedByOwner.id).resumeOnStart, false)

  await f.hostCall('stop')
  for (const id of [pausedByOwner.id, stoppedOnPurpose.id, stillActive.id]) {
    assert.equal(f.hostStore.data.hosted.find(item => item.id === id).resumeOnStart, false, 'a deliberate stop clears restore intent')
  }
  await f.hostCall('restore', { shareId: stillActive.id })
  assert.equal(f.hostStore.data.hosted.find(item => item.id === stillActive.id).resumeOnStart, true)

  await f.restartHost()
  const state = await f.hostCall('state')
  assert.ok(state.listening)
  const byId = id => state.hosted.find(item => item.id === id)
  assert.equal(byId(pausedByOwner.id).paused, true)
  assert.equal(byId(stoppedOnPurpose.id).paused, true)
  assert.equal(byId(stillActive.id).paused, false)
  assert.equal(byId(stillActive.id).autoReconnectError, undefined)
})

test('a failed automatic restore stays paused with a reason and does not block another room', async t => {
  const f = fixture(t, 'overlay', { invitationConfig: { autoReconnect: true } })
  const first = await f.openRoom()
  const another = f.addWorkspace('workspace-second')
  const second = await f.hostCall('share', { workspaceId: another.id })
  await f.host.close()
  f.hostStore.failNextListen = true
  f.host = f.node(f.hostStore, () => f.hostAddress())
  await f.host.ready

  let state = await f.hostCall('state')
  let firstAfter = state.hosted.find(item => item.id === first.id)
  assert.ok(state.listening, 'the next room gets its own restore attempt')
  assert.equal(firstAfter.paused, true)
  assert.match(firstAfter.autoReconnectError, /Address already in use/)
  assert.equal(state.hosted.find(item => item.id === second.id).paused, false)
  assert.equal(state.hosted.find(item => item.id === second.id).autoReconnectError, undefined)
  assert.equal(f.hostStore.data.hosted.find(item => item.id === first.id).resumeOnStart, false, 'a failed restore is no longer pending automatic recovery')

  await f.restartHost()
  state = await f.hostCall('state')
  firstAfter = state.hosted.find(item => item.id === first.id)
  assert.equal(firstAfter.paused, true, 'a later start does not retry a room that failed to recover at the previous start')
  assert.equal(firstAfter.autoReconnectError, undefined)

  const restored = await f.hostCall('restore', { shareId: first.id })
  assert.equal(restored.paused, false)
  assert.equal(restored.autoReconnectError, undefined)
  state = await f.hostCall('state')
  firstAfter = state.hosted.find(item => item.id === first.id)
  assert.equal(firstAfter.paused, false)
  assert.equal(firstAfter.autoReconnectError, undefined)
})

test('older saved rooms without reconnect intent and malformed intent values remain safe', async t => {
  const f = fixture(t, 'overlay', { invitationConfig: { autoReconnect: true } })
  const room = await f.openRoom()
  await f.host.close()
  delete f.hostStore.data.hosted[0].resumeOnStart
  f.host = f.node(f.hostStore, () => f.hostAddress())
  await f.host.ready
  let state = await f.hostCall('state')
  assert.equal(state.listening, null)
  assert.equal(state.hosted.find(item => item.id === room.id).paused, true)
  assert.equal(state.hosted.find(item => item.id === room.id).autoReconnectError, undefined)

  await f.host.close()
  f.hostStore.data.hosted[0].resumeOnStart = 'yes'
  await assert.rejects(f.restartHost(), { status: 503 })
})
