import assert from 'node:assert/strict'
import test from 'node:test'
import { createCollaboration } from '../src/collaboration.mjs'
import { problem } from '../src/transport.mjs'

const flush = async () => { await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve)) }
const run = (node, action, fields = {}) => node.owner({ action, ...fields })

function fixture(t, { persistent = false, hideFolders = false } = {}) {
  let time = 60_000
  let serial = 0
  let suppressFolders = hideFolders
  const roots = ['G:\\projects\\Alpha Main', 'G:\\projects\\Reference', 'G:\\projects\\Alpha Nested']
  const environment = { id: 'env-alpha', resources: roots.slice(0, 2).map(path => ({ kind: 'dir', path })) }
  const alpha = { id: 'workspace-alpha', defaultEnvironmentId: environment.id, title: 'Alpha', sessionIds: ['session-one'] }
  const legacy = { id: 'workspace-legacy', path: 'G:\\projects\\Legacy', title: 'Legacy', sessionIds: [] }
  const all = [alpha, legacy]
  const workspaces = { list: () => all, get: id => all.find(ws => ws.id === id), archivedSessionIds: [],
    environments: { get: id => id === environment.id ? environment : undefined } }
  const calls = []
  const uploads = new Map()
  const record = (method, root, extra = {}) => { calls.push({ method, root, ...extra }); return calls.at(-1) }
  const upload = (root, owner, id) => {
    const item = uploads.get(id)
    if (!item || item.root !== root || item.owner !== owner) throw problem(403, 'Upload belongs to another folder or device.')
    return item
  }
  const files = {
    validateRoot: async root => { record('validateRoot', root) },
    listFiles: async (root, path, options) => { record('listFiles', root, { path }); return { entries: [{ name: root.split('\\').at(-1), path: '' }] } },
    readFile: async (root, path) => { record('readFile', root, { path }); return { text: 'sample', revision: 'r1' } },
    saveFile: async (root, path, text, revision, guard) => { guard(); record('saveFile', root, { path }); return { revision: 'r2' } },
    createFolder: async (root, path, guard) => { guard(); record('createFolder', root, { path }); return { ok: true } },
    renameEntry: async (root, from, to, guard) => { guard(); record('renameEntry', root, { from, to }); return { ok: true } },
    deleteEntry: async (root, path, guard) => { guard(); record('deleteEntry', root, { path }); return { ok: true } },
    beginUpload: async (root, path, options, guard, owner) => {
      guard(); const id = `upload-${++serial}`; uploads.set(id, { root, owner })
      record('beginUpload', root, { path }); return { uploadId: id }
    },
    uploadChunk: async (root, id, chunk, guard, owner) => { guard(); record('uploadChunk', root, { id }); upload(root, owner, id); return { offset: 4 } },
    uploadStatus: async (root, id, owner) => { record('uploadStatus', root, { id }); upload(root, owner, id); return { offset: 4 } },
    finishUpload: async (root, id, guard, owner) => { guard(); record('finishUpload', root, { id }); upload(root, owner, id); return { ok: true } },
    abortUpload: async (root, id, owner) => { record('abortUpload', root, { id }); upload(root, owner, id); return { ok: true } },
    beginDownload: async (root, path) => { record('beginDownload', root, { path }); return { size: 4 } },
    downloadChunk: async (root, path, offset, length) => { record('downloadChunk', root, { path, offset, length }); return { data: 'AAAA' } },
  }
  const sessions = { snapshot: async () => [{ id: 'session-one', title: 'History', throughSeq: 1 }], readNativePage: async () => ({ entries: [], nextCursor: null, hasMore: false }), read: async () => [] }
  const servers = new Map()
  const records = []
  const hostStore = { pin: 'a'.repeat(64) }
  const guestStore = { pin: 'b'.repeat(64) }
  const nodes = []
  function node(address, store) {
    const instance = createCollaboration({ workspaces, files, sessions, now: () => time, ...(store ? { persistence: {
      load: async () => structuredClone(store.data), save: async data => { store.data = structuredClone(data) }, identity: async () => ({ pin: store.pin }),
    } } : {}), network: {
      tailAddress: async () => address,
      listen: async (host, port, dispatch, mode, identity) => {
        const opened = { address: host, port, mode, pin: identity?.pin }
        servers.set(host, { dispatch, pin: identity?.pin })
        return { ...opened, close: async () => { servers.delete(host) } }
      },
      callPeer: async (peer, input, source) => {
        const server = servers.get(peer.address)
        if (!server) throw problem(503, 'Host unavailable.')
        if (peer.pin !== undefined && peer.pin !== server.pin) throw problem(412, 'Host identity mismatch.')
        const result = await server.dispatch(input, source)
        records.push({ input: structuredClone(input), result: structuredClone(result) })
        if (suppressFolders && input.action === 'pairStatus' && 'folders' in result) {
          const copy = structuredClone(result); delete copy.folders; return copy
        }
        return result
      },
      callPeerStream: async () => { throw problem(503, 'Host unavailable.') },
    } })
    nodes.push(instance)
    return instance
  }
  const f = { alpha, legacy, environment, roots, calls, records, hostStore, guestStore, node,
    hideFolders: value => { suppressFolders = value },
    tick: amount => { time += amount }, hostAddress: '100.64.0.1', guestAddress: '100.64.0.2' }
  f.host = node(f.hostAddress, persistent ? hostStore : undefined)
  f.guest = node(f.guestAddress, persistent ? guestStore : undefined)
  f.hostCall = (action, fields) => run(f.host, action, fields)
  f.guestCall = (action, fields) => run(f.guest, action, fields)
  f.restartHost = async () => { await f.host.close(); f.host = node(f.hostAddress, hostStore); await f.host.ready }
  f.open = async id => {
    await f.hostCall('start')
    return f.hostCall('share', { workspaceId: id })
  }
  t.after(() => Promise.all(nodes.map(instance => instance.close())))
  return f
}

async function settle(f) {
  for (let i = 0; i < 4; i++) { await f.guestCall('state'); await flush() }
  return (await f.guestCall('state')).joined[0]
}

async function connect(f, share) {
  const joined = await f.guestCall('join', { invite: share.invite, label: 'Guest' })
  const device = (await f.hostCall('state')).requests[0]
  await f.hostCall('pairApprove', { id: device.id })
  await f.hostCall('grant', { id: device.id, permission: 'edit', enabled: true })
  await f.hostCall('grant', { id: device.id, permission: 'manage', enabled: true })
  const state = await settle(f)
  assert.equal(state.state, 'approved')
  return { device, joined, state, call: (action, fields = {}) => f.guestCall(action, { shareId: joined.id, ...fields }) }
}

test('alpha workspace folders remain ordered, route every file operation, and reject unknown roots', async t => {
  const f = fixture(t)
  const share = await f.open(f.alpha.id)
  assert.equal(share.folders.length, 2)
  assert.equal(share.folders[0].name, 'Alpha Main')
  assert.equal(share.folders[1].name, 'Reference')
  assert.ok(share.folders.every(folder => /^folder-[A-Za-z0-9_-]{24}$/.test(folder.id)))
  assert.deepEqual((await f.hostCall('state')).hosted[0].folders, share.folders)
  assert.equal(JSON.stringify(share.folders).includes('G:\\'), false)
  assert.deepEqual(f.calls.filter(call => call.method === 'validateRoot').map(call => call.root), f.roots.slice(0, 2))
  const guest = await connect(f, share)
  assert.deepEqual(guest.state.folders, share.folders)
  assert.equal(f.records.some(record => record.input.action === 'pairStatus' && record.input.folders === true), true)
  const [main, second] = share.folders
  const last = method => f.calls.filter(call => call.method === method).at(-1)

  await guest.call('listFiles', { path: 'docs' })
  assert.equal(last('listFiles').root, f.roots[0])
  await guest.call('listFiles', { rootId: second.id, path: 'notes' })
  assert.equal(last('listFiles').root, f.roots[1])
  await guest.call('readFile', { rootId: second.id, path: 'notes/a.txt' })
  await guest.call('saveFile', { rootId: second.id, path: 'notes/a.txt', text: 'new', revision: 'r1' })
  await guest.call('createFolder', { rootId: second.id, path: 'drafts', name: 'draft' })
  await guest.call('renameEntry', { rootId: main.id, from: 'old.txt', to: 'new.txt' })
  await guest.call('deleteEntry', { rootId: second.id, path: 'trash.txt' })
  for (const method of ['readFile', 'saveFile', 'createFolder', 'deleteEntry']) assert.equal(last(method).root, f.roots[1], method)
  assert.equal(last('renameEntry').root, f.roots[0])

  const upload = await guest.call('beginUpload', { rootId: second.id, path: 'big.bin', size: 4, sha256: '0'.repeat(64), revision: null })
  await guest.call('uploadChunk', { rootId: main.id, uploadId: upload.uploadId, offset: 0, data: 'AAAA' }).then(() => assert.fail('cross-folder chunk accepted'), error => assert.equal(error.status, 403))
  assert.equal(last('uploadChunk').root, f.roots[0])
  await guest.call('uploadChunk', { rootId: second.id, uploadId: upload.uploadId, offset: 0, data: 'AAAA' })
  await guest.call('uploadStatus', { rootId: second.id, uploadId: upload.uploadId })
  await guest.call('finishUpload', { rootId: second.id, uploadId: upload.uploadId })
  for (const method of ['beginUpload', 'uploadChunk', 'uploadStatus', 'finishUpload']) assert.equal(last(method).root, f.roots[1], method)
  assert.equal(last('uploadChunk').id, upload.uploadId)

  await guest.call('beginDownload', { rootId: second.id, path: 'notes/a.txt' })
  await guest.call('downloadChunk', { rootId: second.id, path: 'notes/a.txt', offset: 0, length: 4 })
  assert.equal(last('beginDownload').root, f.roots[1])
  assert.equal(last('downloadChunk').root, f.roots[1])
  for (const rootId of ['folder-000000000000000000000000', '', null, 7]) {
    await assert.rejects(guest.call('listFiles', { rootId, path: '' }), { status: 404 })
  }
  await guest.call('listFiles', { path: '' })
  assert.equal(last('listFiles').root, f.roots[0])
})

test('alpha folder changes update approved guests without changing root ids; invalid environments stay unshared', async t => {
  const f = fixture(t)
  f.environment.resources = []
  await f.hostCall('start')
  await assert.rejects(f.hostCall('share', { workspaceId: f.alpha.id }), { status: 409 })
  f.environment.resources = f.roots.slice(0, 2).map(path => ({ kind: 'dir', path }))
  const share = await f.open(f.alpha.id)
  const guest = await connect(f, share)
  const firstId = share.folders[0].id
  f.environment.resources = [{ kind: 'dir', path: f.roots[2] }, { kind: 'dir', path: f.roots[0] }]
  const hostState = await f.hostCall('state')
  assert.deepEqual(hostState.hosted[0].folders.map(folder => folder.name), ['Alpha Nested', 'Alpha Main'])
  assert.equal(hostState.hosted[0].folders[1].id, firstId)
  f.tick(4_000)
  const updated = await settle(f)
  assert.deepEqual(updated.folders.map(folder => folder.name), ['Alpha Nested', 'Alpha Main'])
  await assert.rejects(guest.call('listFiles', { rootId: share.folders[1].id, path: '' }), { status: 404 })
  await guest.call('listFiles', { rootId: updated.folders[0].id, path: '' })
  assert.equal(f.calls.filter(call => call.method === 'listFiles').at(-1).root, f.roots[2])
  f.environment.resources = [{ kind: 'dir', path: f.roots[2] }]
  assert.equal((await f.hostCall('state')).hosted[0].folders.length, 1)
  await assert.rejects(guest.call('listFiles', { rootId: updated.folders[1].id, path: '' }), { status: 404 })
  await guest.call('listFiles', { rootId: updated.folders[0].id, path: '' })
  assert.equal(f.calls.filter(call => call.method === 'listFiles').at(-1).root, f.roots[2])
})

test('legacy workspaces keep one folder and still end sharing when their path changes', async t => {
  const f = fixture(t)
  const share = await f.open(f.legacy.id)
  assert.deepEqual(share.folders.map(folder => folder.name), ['Legacy'])
  const guest = await connect(f, share)
  await guest.call('listFiles', { rootId: share.folders[0].id, path: '' })
  assert.equal(f.calls.filter(call => call.method === 'listFiles').at(-1).root, f.legacy.path)
  await guest.call('listFiles', { path: '' })
  assert.equal(f.calls.filter(call => call.method === 'listFiles').at(-1).root, f.legacy.path)
  f.legacy.path = 'G:\\projects\\Moved'
  assert.equal((await f.hostCall('state')).hosted.some(room => room.id === share.id), false)
  await assert.rejects(guest.call('listFiles', { rootId: share.folders[0].id, path: '' }), { status: 404 })
})

test('guests connected to an older host keep working with one implicit folder', async t => {
  const f = fixture(t, { hideFolders: true })
  const share = await f.open(f.alpha.id)
  const guest = await connect(f, share)
  assert.equal(guest.state.folders, undefined)
  await guest.call('listFiles', { path: '' })
  assert.equal(f.calls.filter(call => call.method === 'listFiles').at(-1).root, f.roots[0])
})

test('guests drop folder labels when a host stops reporting them', async t => {
  const f = fixture(t)
  const share = await f.open(f.alpha.id)
  const guest = await connect(f, share)
  assert.equal(guest.state.folders.length, 2)
  f.hideFolders(true)
  f.tick(4000)
  const downgraded = await settle(f)
  assert.equal(downgraded.state, 'approved')
  assert.equal(downgraded.folders, undefined)
  await guest.call('listFiles', { path: '' })
  assert.equal(f.calls.filter(call => call.method === 'listFiles').at(-1).root, f.roots[0])
})

test('persistence stores every folder and restores rooms saved before folders existed', async t => {
  const f = fixture(t, { persistent: true })
  const share = await f.open(f.alpha.id)
  assert.equal(f.hostStore.data.hosted[0].path, f.roots[0])
  assert.deepEqual(f.hostStore.data.hosted[0].roots, f.roots.slice(0, 2))
  await f.restartHost()
  let state = await f.hostCall('state')
  assert.equal(state.hosted[0].paused, true)
  assert.deepEqual(state.hosted[0].folders, share.folders)
  f.calls.length = 0
  const restored = await f.hostCall('restore', { shareId: share.id })
  assert.deepEqual(restored.folders, share.folders)
  assert.deepEqual(f.calls.filter(call => call.method === 'validateRoot').map(call => call.root), f.roots.slice(0, 2))

  delete f.hostStore.data.hosted[0].roots
  delete f.hostStore.data.hosted[0].followFolders
  await f.restartHost()
  state = await f.hostCall('state')
  assert.equal(state.hosted[0].folders.length, 1)
  assert.equal(state.hosted[0].folders[0].name, 'Alpha Main')
  f.calls.length = 0
  const migrated = await f.hostCall('restore', { shareId: share.id })
  assert.deepEqual(migrated.folders.map(folder => folder.name), ['Alpha Main'])
  assert.deepEqual(f.calls.filter(call => call.method === 'validateRoot').map(call => call.root), [f.roots[0]])
})
