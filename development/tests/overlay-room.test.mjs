import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { createOverlayIdentity } from '../src/overlay-identity.mjs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createCollaboration, parseInvite } from '../src/collaboration.mjs'
import { callPeer, listOverlayInterfaces, listen } from '../src/transport.mjs'
import * as files from '../src/workspace-files.mjs'

const testDirectory = fileURLToPath(new URL('./', import.meta.url))

test('authenticated room operations over a real Windows overlay address', { timeout: 20_000 }, async t => {
  if (process.platform !== 'win32') return t.skip('Windows adapter inventory only')
  const adapters = await listOverlayInterfaces()
  const adapter = adapters.find(item => item.kind === 'astral') ?? adapters[0]
  if (!adapter) return t.skip('No active virtual IPv4 adapter')
  const path = await mkdtemp(join(testDirectory, 'workspace-files-test-room-'))
  t.after(() => rm(path, { force: true, recursive: true }))
  await writeFile(join(path, 'sample.txt'), 'original')
  await mkdir(join(path, 'folder'))
  const folderMtime = 1_700_000_000
  const fileMtime = folderMtime + 30
  await utimes(join(path, 'folder'), folderMtime, folderMtime)
  await utimes(join(path, 'sample.txt'), fileMtime, fileMtime)
  const workspace = { id: 'test-workspace', title: 'Test room', path, sessionIds: ['local-history-id'] }
  const port = await new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, adapter.address, () => {
      const port = probe.address().port
      probe.close(error => error ? reject(error) : resolve(port))
    })
  })
  let pages = 0
  let saved
  const identity = createOverlayIdentity()
  const options = {
    workspaces: { get: id => id === workspace.id ? workspace : undefined, list: () => [workspace] },
    files,
    sessions: {
      snapshot: async () => [{ id: 'local-history-id', title: 'History', throughSeq: 7 }],
      async readNativePage(id, { throughSeq, cursor }) {
        pages++
        assert.equal(id, 'local-history-id')
        assert.equal(throughSeq, 7)
        return {
          entries: [{ type: 'event', event: { type: 'user/message', seq: cursor === 2 ? 10 : 35, time: 0, surfaceOp: 'append',
            data: { id: 'm', role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: cursor === 2 ? 'an older message' : 'a recent message' }] } } }],
          nextCursor: cursor === 2 ? null : 2,
          hasMore: cursor !== 2,
        }
      },
    },
    persistence: { load: async () => structuredClone(saved), save: async snapshot => { saved = structuredClone(snapshot) },
      identity: async () => createOverlayIdentity(Date.now(), identity.key) },
    network: { listOverlayInterfaces: async () => adapters, listen, callPeer },
  }
  let host = createCollaboration(options)
  t.after(() => host.close())
  await host.owner({ action: 'start', mode: 'overlay', address: adapter.address, port })
  const { id: shareId, invite } = await host.owner({ action: 'share', workspaceId: workspace.id })
  const { token, ...endpoint } = parseInvite(invite)
  const proof = randomBytes(32).toString('base64url')
  const { id } = await callPeer(endpoint, { action: 'pair', invite: token, proof, label: 'Test guest' }, adapter.address)
  const peer = (action, fields = {}) => callPeer(endpoint, { action, id, proof, ...fields }, adapter.address)
  await assert.rejects(peer('conversations'), { status: 403 })
  await assert.rejects(peer('listFiles'), { status: 403 })
  await host.owner({ action: 'pairApprove', id })
  const ownerListing = await host.owner({ action: 'listFiles', shareId })
  assert.deepEqual(ownerListing, { entries: [
    { name: 'folder', kind: 'directory', size: null, mtimeMs: folderMtime * 1_000 },
    { name: 'sample.txt', kind: 'file', size: 8, mtimeMs: fileMtime * 1_000 },
  ], skipped: { total: 0, links: 0, denied: 0, unsupported: 0 } })
  assert.deepEqual(await peer('listFiles'), ownerListing)
  const catalog = await peer('conversations')
  assert.deepEqual(catalog.map(({ title, history }) => ({ title, history })), [{ title: 'History', history: true }])
  assert.notEqual(catalog[0].id, workspace.sessionIds[0])
  assert.equal(pages, 0)
  const recent = await peer('conversation', { conversationId: catalog[0].id })
  const older = await peer('conversation', { conversationId: catalog[0].id, cursor: recent.nextCursor })
  assert.equal(older.entries[0].event.data.content[0].text, 'an older message')
  const initial = await peer('readFile', { path: 'sample.txt' })
  const write = () => peer('saveFile', { path: 'sample.txt', text: 'updated', revision: initial.revision })
  await assert.rejects(write(), { status: 403 })
  await host.owner({ action: 'grant', id, permission: 'edit', enabled: true })
  await write()
  assert.equal((await peer('readFile', { path: 'sample.txt' })).text, 'updated')
  assert.equal((await peer('room')).members[0].label, 'Test guest')
  await host.close()
  host = createCollaboration(options)
  const restored = await host.owner({ action: 'state' })
  assert.equal(restored.listening, null)
  assert.equal(restored.hosted[0].paused, true)
  await host.owner({ action: 'restore', shareId })
  assert.equal((await peer('pairStatus')).writable, false)
  assert.deepEqual((await peer('conversation', { conversationId: catalog[0].id, cursor: recent.nextCursor })).messages, older.messages)
  await assert.rejects(write(), { status: 403 })
  await host.owner({ action: 'revoke', id })
  await assert.rejects(peer('listFiles'), { status: 403 })
  await assert.rejects(peer('conversation', { conversationId: catalog[0].id }), { status: 403 })
})
