import assert from 'node:assert/strict'
import test from 'node:test'
import { createCollaboration, parseInvite } from '../src/collaboration.mjs'
import { DEFAULT_INVITATION_SETTINGS, readInvitationSettings } from '../src/invitation-settings.mjs'
import { Config } from '../src/settings.mjs'

const MINUTE = 60_000
const denies = (promise, status) => assert.rejects(promise, { status })
const run = (client, action, params = {}) => client.owner({ action, ...params })

function fixture({ settings = { ...DEFAULT_INVITATION_SETTINGS }, saved, persist = false } = {}) {
  let now = 60_000
  let route
  let lastSaved
  const ws = { id: 'project', path: 'G:\\projects\\invite', title: '项目', sessionIds: [] }
  const workspaces = { list: () => [ws], get: id => id === ws.id ? ws : undefined }
  const files = { validateRoot: async () => {} }
  const sessions = { snapshot: async () => [] }
  const createNode = (address, persistence) => createCollaboration({ workspaces, files, sessions, now: () => now,
    invitationConfig: () => settings, persistence, network: {
      tailAddress: async () => address,
      listen: async (host, port, dispatch, _mode, identity) => {
        route = dispatch
        return { address: host, port, pin: identity?.pin, close: async () => { if (route === dispatch) route = undefined } }
      },
      callPeer: async (_peer, request, source) => {
        if (!route) throw new Error('The host is not listening.')
        return route(request, source)
      },
    } })
  const persistence = persist || saved ? {
    identity: async () => ({ pin: 'a'.repeat(64) }),
    load: async () => saved?.() ?? lastSaved,
    save: async snapshot => { lastSaved = structuredClone(snapshot) },
  } : undefined
  const host = createNode('100.64.0.1', persistence)
  const guest = createNode('100.64.0.2')
  const other = createNode('100.64.0.3')
  const another = createNode('100.64.0.4')
  const fourth = createNode('100.64.0.5')
  return { host, guest, other, another, fourth, createNode, ws, settings, saved: () => lastSaved,
    tick: value => { now += value }, now: () => now }
}

async function shareRoom(f) {
  await run(f.host, 'start')
  return run(f.host, 'share', { workspaceId: f.ws.id })
}

test('invitation settings use native schema defaults and safe bounds', () => {
  assert.deepEqual(readInvitationSettings(Config({})), DEFAULT_INVITATION_SETTINGS)
  assert.equal(DEFAULT_INVITATION_SETTINGS.autoReconnect, false)
  assert.deepEqual(readInvitationSettings(Config({ inviteTtlMinutes: 30, singleUseInvite: true, pendingLimit: 3, clearPendingOnRotateOrDisable: false, autoReconnect: true })),
    { inviteTtlMinutes: 30, singleUseInvite: true, pendingLimit: 3, clearPendingOnRotateOrDisable: false, autoReconnect: true })
  assert.throws(() => Config({ inviteTtlMinutes: -1 }))
  assert.throws(() => Config({ inviteTtlMinutes: 10.5 }))
  assert.throws(() => Config({ inviteTtlMinutes: 43_201 }))
  assert.throws(() => Config({ pendingLimit: 0 }))
  assert.throws(() => Config({ pendingLimit: 33 }))
  assert.throws(() => Config({ singleUseInvite: 'yes' }))
  assert.throws(() => Config({ clearPendingOnRotateOrDisable: 'yes' }))
  assert.throws(() => Config({ autoReconnect: 'yes' }))
  assert.deepEqual(readInvitationSettings({ inviteTtlMinutes: configView({ inviteTtlMinutes: 12 }), singleUseInvite: configView({ singleUseInvite: true }), pendingLimit: configView({ pendingLimit: 5 }), clearPendingOnRotateOrDisable: configView({ clearPendingOnRotateOrDisable: false }), autoReconnect: configView({ autoReconnect: true }) }),
    { inviteTtlMinutes: 12, singleUseInvite: true, pendingLimit: 5, clearPendingOnRotateOrDisable: false, autoReconnect: true })
})

function configView(value) {
  return { get: () => Object.values(value)[0] }
}

test('changing a link lifetime recalculates existing links from that moment without harming approved or pending devices', async () => {
  const f = fixture()
  const first = await shareRoom(f)
  assert.equal(first.invitePolicy.expiresAt, null)
  assert.equal(first.invitePolicy.expired, false)
  assert.equal(first.invitePolicy.singleUse, false)
  assert.equal((await run(f.guest, 'join', { invite: first.invite, label: 'First' })).state, 'pending')
  const firstRequest = (await run(f.host, 'state')).requests.find(item => item.label === 'First')
  await run(f.host, 'pairApprove', { id: firstRequest.id })

  f.settings.inviteTtlMinutes = 10
  const shortened = await run(f.host, 'state')
  const expiresAt = f.now() + 10 * MINUTE
  assert.equal(shortened.hosted[0].invitePolicy.expiresAt, expiresAt)
  assert.equal(shortened.hosted[0].invite, first.invite)
  f.tick(9 * MINUTE)
  await run(f.other, 'join', { invite: first.invite, label: 'Waiting' })

  // Saving unrelated settings must not restart the lifetime clock.
  f.settings.pendingLimit = 4
  assert.equal((await run(f.host, 'state')).hosted[0].invitePolicy.expiresAt, expiresAt)
  f.tick(MINUTE)
  assert.equal((await run(f.host, 'state')).hosted[0].invitePolicy.expired, true)
  await denies(run(f.another, 'join', { invite: first.invite, label: 'Too late' }), 403)
  const waiting = (await run(f.host, 'state')).requests.find(item => item.label === 'Waiting')
  assert.ok(waiting, 'the pending request made before expiry remains actionable')
  await run(f.host, 'pairApprove', { id: waiting.id })
  assert.ok((await run(f.host, 'state')).devices.some(item => item.id === waiting.id))
  // The first approved device keeps its authority; it does not have to pair again.
  const approved = (await run(f.host, 'state')).devices.find(item => item.label === 'First')
  assert.ok(approved)
  await run(f.host, 'grant', { id: approved.id, writable: true })

  // Extending an existing link begins again when the new lifetime takes effect.
  f.settings.inviteTtlMinutes = 20
  assert.equal((await run(f.host, 'state')).hosted[0].invitePolicy.expiresAt, f.now() + 20 * MINUTE)
  assert.equal((await run(f.fourth, 'join', { invite: first.invite, label: 'After extension' })).state, 'pending')
  f.settings.inviteTtlMinutes = 0
  const permanent = (await run(f.host, 'state')).hosted[0].invitePolicy
  assert.equal(permanent.expiresAt, null)
  assert.equal(permanent.expired, false)
})

test('single-use applies to existing links, allows the pending device to retry, and resets on replacement', async () => {
  const f = fixture()
  const shared = await shareRoom(f)
  f.settings.singleUseInvite = true
  const token = parseInvite(shared.invite).token
  const proof = 'a'.repeat(43)
  const first = await f.host.remote({ action: 'pair', invite: token, proof, label: 'Only once' }, '100.64.0.2')
  const retry = await f.host.remote({ action: 'pair', invite: token, proof, label: 'Only once' }, '100.64.0.2')
  assert.equal(retry.id, first.id)
  await denies(run(f.other, 'join', { invite: shared.invite, label: 'Second' }), 403)
  let state = await run(f.host, 'state')
  assert.equal(state.hosted[0].invitePolicy.used, true)
  assert.equal(state.hosted[0].invitePolicy.singleUse, true)
  assert.equal(state.requests.length, 1)
  await run(f.host, 'pairApprove', { id: first.id })
  await denies(run(f.another, 'join', { invite: shared.invite, label: 'Still used' }), 403)

  f.settings.singleUseInvite = false
  await run(f.other, 'join', { invite: shared.invite, label: 'Allowed again' })
  f.settings.singleUseInvite = true
  const replacement = await run(f.host, 'share', { workspaceId: f.ws.id })
  assert.equal(replacement.invitePolicy.used, false)
  assert.equal((await run(f.another, 'join', { invite: replacement.invite, label: 'New link' })).state, 'pending')
  assert.equal((await run(f.host, 'state')).devices.find(item => item.label === 'Only once').id, first.id,
    'the already-approved device stays paired')
})

test('a changed pending limit constrains only new requests and keeps existing requests approvable', async () => {
  const f = fixture()
  const shared = await shareRoom(f)
  f.settings.pendingLimit = 2
  const first = await run(f.guest, 'join', { invite: shared.invite, label: 'One' })
  await run(f.other, 'join', { invite: shared.invite, label: 'Two' })
  await denies(run(f.another, 'join', { invite: shared.invite, label: 'Blocked' }), 429)
  f.settings.pendingLimit = 1
  await denies(run(f.fourth, 'join', { invite: shared.invite, label: 'Still blocked' }), 429)
  const requests = (await run(f.host, 'state')).requests
  assert.equal(requests.length, 2)
  await run(f.host, 'pairApprove', { id: requests.find(item => item.label === 'One').id })
  await run(f.host, 'pairApprove', { id: requests.find(item => item.label === 'Two').id })
  f.settings.pendingLimit = 3
  assert.equal((await run(f.fourth, 'join', { invite: shared.invite, label: 'Room again' })).state, 'pending')
  assert.equal((await run(f.host, 'state')).requests.length, 1)
})

test('replacing or disabling an invitation clears waiting requests by default', async () => {
  const f = fixture()
  const shared = await shareRoom(f)
  await run(f.guest, 'join', { invite: shared.invite, label: 'Waiting before replacement' })
  assert.equal((await run(f.host, 'state')).requests.length, 1)
  const replacement = await run(f.host, 'share', { workspaceId: f.ws.id })
  let state = await run(f.host, 'state')
  assert.equal(state.requests.length, 0)
  assert.notEqual(replacement.invite, shared.invite)

  await run(f.other, 'join', { invite: replacement.invite, label: 'Waiting before disabling' })
  assert.equal((await run(f.host, 'state')).requests.length, 1)
  const disabled = await run(f.host, 'revokeInvite', { shareId: shared.id })
  state = await run(f.host, 'state')
  assert.equal(disabled.invite, undefined)
  assert.equal(state.requests.length, 0)
  assert.equal(state.invite, undefined)
})

test('turning off waiting-request cleanup keeps old requests actionable after replacement or disabling', async () => {
  const f = fixture()
  const shared = await shareRoom(f)
  f.settings.clearPendingOnRotateOrDisable = false
  await run(f.guest, 'join', { invite: shared.invite, label: 'From first link' })
  const replacement = await run(f.host, 'share', { workspaceId: f.ws.id })
  let state = await run(f.host, 'state')
  assert.notEqual(replacement.invite, shared.invite)
  assert.equal(state.requests.length, 1)
  assert.equal(state.requests[0].label, 'From first link')
  await denies(run(f.other, 'join', { invite: shared.invite, label: 'Old link rejected' }), 403)
  assert.equal((await run(f.host, 'state')).requests.length, 1)
  await run(f.host, 'pairApprove', { id: state.requests[0].id })

  await run(f.other, 'join', { invite: replacement.invite, label: 'From new link' })
  const disabled = await run(f.host, 'revokeInvite', { shareId: shared.id })
  state = await run(f.host, 'state')
  assert.equal(disabled.invite, undefined)
  assert.equal(state.requests.length, 1)
  assert.equal(state.requests[0].label, 'From new link')
  assert.equal(state.invite, undefined)
  await run(f.host, 'pairApprove', { id: state.requests[0].id })
  state = await run(f.host, 'state')
  assert.deepEqual(state.devices.map(item => item.label).sort(), ['From first link', 'From new link'])
  assert.equal(state.requests.length, 0)
})

test('saved invitations retain their lifetime and usage while legacy snapshots stay readable', async () => {
  const f = fixture({ persist: true })
  const shared = await shareRoom(f)
  f.settings.inviteTtlMinutes = 15
  f.settings.singleUseInvite = true
  await run(f.host, 'state')
  await run(f.guest, 'join', { invite: shared.invite, label: 'Saved device' })
  const saved = f.saved()
  assert.equal(saved.hosted[0].invite.ttlMinutes, 15)
  assert.equal(saved.hosted[0].invite.useCount, 1)
  assert.equal(saved.hosted[0].invite.hash.length > 0, true)
  assert.notEqual(saved.hosted[0].invite.hash, parseInvite(shared.invite).token)
  await f.host.close()

  const restored = fixture({ settings: { inviteTtlMinutes: 15, singleUseInvite: true, pendingLimit: 8, clearPendingOnRotateOrDisable: true }, saved: () => saved })
  await run(restored.host, 'start')
  const state = await run(restored.host, 'state')
  assert.equal(state.hosted[0].invitePolicy.used, true)
  assert.equal(state.hosted[0].invitePolicy.expiresAt, f.now() + 15 * MINUTE)
  await run(restored.host, 'restore', { shareId: state.hosted[0].id })
  await denies(run(restored.other, 'join', { invite: shared.invite, label: 'Reused after restart' }), 403)
  await restored.host.close()

  // Snapshots from 0.26.1 have only text and hash. They remain permanent until settings change.
  const legacy = structuredClone(saved)
  legacy.hosted[0].devices = []
  for (const key of ['issuedAt', 'validFrom', 'ttlMinutes', 'useCount']) delete legacy.hosted[0].invite[key]
  const legacyHost = fixture({ saved: () => legacy })
  await run(legacyHost.host, 'start')
  const old = (await run(legacyHost.host, 'state')).hosted[0]
  assert.equal(old.invitePolicy.expiresAt, null)
  assert.equal(old.invitePolicy.used, false)
  await legacyHost.host.close()
})
