import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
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
  const workspace = { id: 'test-workspace', title: 'Test room', path, sessionIds: ['local-history-id'] }
  let pages = 0
  const host = createCollaboration({
    workspaces: { get: id => id === workspace.id ? workspace : undefined, list: () => [workspace] },
    files,
    sessions: {
      snapshot: async () => [{ id: 'local-history-id', title: 'History', throughSeq: 7 }],
      async readPage(id, { throughSeq, cursor }) {
        pages++
        assert.equal(id, 'local-history-id')
        assert.equal(throughSeq, 7)
        return { messages: [{ role: 'user', text: cursor === 2 ? 'an older message' : 'a recent message' }], nextCursor: cursor === 2 ? null : 2 }
      },
    },
    network: { listOverlayInterfaces: async () => adapters,
      listen: (address, _port, dispatch, mode) => listen(address, 0, dispatch, mode), callPeer },
  })
  t.after(() => host.close())
  await host.owner({ action: 'start', mode: 'overlay', address: adapter.address })
  const { invite } = await host.owner({ action: 'share', workspaceId: workspace.id })
  const { token, ...endpoint } = parseInvite(invite)
  const proof = randomBytes(32).toString('base64url')
  const { id } = await callPeer(endpoint, { action: 'pair', invite: token, proof, label: 'Test guest' }, adapter.address)
  const peer = (action, fields = {}) => callPeer(endpoint, { action, id, proof, ...fields }, adapter.address)
  await assert.rejects(peer('conversations'), { status: 403 })
  await host.owner({ action: 'pairApprove', id })
  const catalog = await peer('conversations')
  assert.deepEqual(catalog.map(({ title, history }) => ({ title, history })), [{ title: 'History', history: true }])
  assert.notEqual(catalog[0].id, workspace.sessionIds[0])
  assert.equal(pages, 0)
  const recent = await peer('conversation', { conversationId: catalog[0].id })
  const older = await peer('conversation', { conversationId: catalog[0].id, cursor: recent.nextCursor })
  assert.deepEqual(older.messages, [{ role: 'user', text: 'an older message' }])
  const initial = await peer('readFile', { path: 'sample.txt' })
  const write = () => peer('saveFile', { path: 'sample.txt', text: 'updated', revision: initial.revision })
  await assert.rejects(write(), { status: 403 })
  await host.owner({ action: 'grant', id, permission: 'edit', enabled: true })
  await write()
  assert.equal((await peer('readFile', { path: 'sample.txt' })).text, 'updated')
  assert.equal((await peer('room')).members[0].label, 'Test guest')
  await host.owner({ action: 'revoke', id })
  await assert.rejects(peer('conversation', { conversationId: catalog[0].id }), { status: 403 })
})
