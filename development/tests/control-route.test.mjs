import assert from 'node:assert/strict'
import test from 'node:test'
import { Readable } from 'node:stream'
import { apply } from '../src/index.js'

const marker = { 'x-dsh-shared-workspaces': '1', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' }

test('management entry requires an authenticated owner browser, local or remote', async () => {
  let registered
  const browserPeer = { principal: { kind: 'owner' } }
  apply({
    effect: register => register(),
    tools: { guard: () => () => {} },
    credentials: { readRecord: async () => undefined },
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
  const expected = { status: 200, body: { ok: true, data: {
    listening: null, hosted: [], joined: [], requests: [], devices: [], prompts: [],
          readMarks: [], remote: false,
  } } }
  assert.deepEqual(await state(), expected)
  assert.deepEqual(await state({ headers: { 'sec-fetch-site': undefined } }), expected)
  assert.deepEqual(await state({ headers: { 'sec-fetch-site': 'none' } }), expected)
  for (const site of ['cross-site', 'same-site', '', ['same-origin', 'cross-site']]) {
    assert.equal((await state({ headers: { 'sec-fetch-site': site } })).status, 403)
  }
  const withoutMetadata = { 'sec-fetch-site': undefined }
  // A web user may reach this page from another device; the owner session is the gate now.
  assert.deepEqual(await state({ address: '100.64.2.3', headers: withoutMetadata }), {
    ...expected, body: { ...expected.body, data: { ...expected.body.data, remote: true } },
  })
  assert.equal((await state({ address: '100.64.2.3', headers: { ...withoutMetadata, fixture: 'nobody' } })).status, 401)
  assert.equal((await state({ headers: { ...withoutMetadata, fixture: 'unrecognized' } })).status, 401)
  assert.equal((await state({ headers: { ...withoutMetadata, 'x-dsh-shared-workspaces': undefined } })).status, 403)
  assert.equal((await state({ headers: { ...withoutMetadata, 'content-type': 'text/plain' } })).status, 415)
  assert.equal((await state({ method: 'GET', headers: withoutMetadata })).status, 405)
})

test('management accepts DSH 0.3 route peers and still rejects guests', async () => {
  let registered
  const ownerPeer = { principal: { kind: 'owner' } }
  apply({
    effect: register => register(),
    tools: { guard: () => () => {} },
    credentials: { readRecord: async () => undefined },
    sessionController: {},
    workspaceRegistry: {},
    connection: {
      browserPeer: { principal: { kind: 'owner' } },
      admit: () => ({ peer: ownerPeer }),
    },
    webServer: { register: route => { registered = route; return () => {} } },
  })
  async function state(routePeer, { address = '127.0.0.1' } = {}) {
    const request = Object.assign(Readable.from([Buffer.from('{"action":"state"}')]), {
      socket: { remoteAddress: address }, headers: { ...marker }, method: 'POST',
    })
    let status
    let body
    const response = { writeHead(code) { status = code; return this }, end(content) { body = JSON.parse(content) } }
    await registered.handler(request, response, routePeer)
    return { status, body }
  }
  // 0.3 passes the webserver-admitted owner Peer as the third handler argument.
  const viaRoute = await state(ownerPeer)
  assert.equal(viaRoute.status, 200)
  assert.equal(viaRoute.body.ok, true)
  // 0.2 has no third argument; the explicit admission path returns a different owner Peer.
  const viaAdmit = await state(undefined)
  assert.equal(viaAdmit.status, 200)
  assert.equal(viaAdmit.body.ok, true)
  const guest = await state({ principal: { kind: 'guest' } })
  assert.equal(guest.status, 403)
  assert.match(guest.body.error, /owner browser/i)
})
