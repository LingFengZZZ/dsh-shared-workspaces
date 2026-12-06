import assert from 'node:assert/strict'
import test from 'node:test'
import { Readable } from 'node:stream'
import { apply } from '../src/index.js'

const marker = { 'x-dsh-shared-workspaces': '1', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }

test('management entry requires the local, authenticated owner browser', async () => {
  let registered
  const browserPeer = { principal: { kind: 'owner' } }
  apply({
    effect: register => register(),
    tools: { guard: () => () => {} },
    sessionController: {},
    workspaceRegistry: {},
    connection: {
      browserPeer,
      admit: ({ headers }) => headers.fixture === 'owner' ? { peer: browserPeer } : { rejection: 401 },
    },
    webServer: { register: route => { registered = route; return () => {} } },
  })
  assert.equal(registered.kind, 'exact')
  assert.equal(registered.path, '/api/shared-workspaces/control')
  async function state({ address = '127.0.0.1', headers = {}, method = 'POST' } = {}) {
    const request = Object.assign(Readable.from([Buffer.from('{"action":"state"}')]), {
      socket: { remoteAddress: address }, headers: { ...marker, fixture: 'owner', ...headers }, method,
    })
    let status
    let body
    const response = { writeHead(code) { status = code; return this }, end(content) { body = JSON.parse(content) } }
    await registered.handler(request, response)
    return { status, body }
  }
  assert.equal((await state({ address: '100.64.2.3' })).status, 403)
  assert.equal((await state({ headers: { fixture: 'unrecognized' } })).status, 401)
  assert.equal((await state({ headers: { 'sec-fetch-site': 'cross-site' } })).status, 403)
  assert.equal((await state({ method: 'GET' })).status, 405)
  assert.deepEqual(await state(), { status: 200, body: { ok: true, data: {
    listening: null, hosted: [], joined: [], requests: [], devices: [], prompts: [],
  } } })
})
