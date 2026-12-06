import assert from 'node:assert/strict'
import { request as httpsRequest } from 'node:https'
import { gunzipSync } from 'node:zlib'
import test from 'node:test'
import { createOverlayIdentity } from '../src/overlay-identity.mjs'
import { callPeer, isOverlayAddress, listOverlayInterfaces, listen, overlayInterfaces } from '../src/transport.mjs'
import { parseInvite } from '../src/collaboration.mjs'

const token = 'a'.repeat(43)
const fingerprint = 'b'.repeat(64)

test('virtual networks accept private IPv4 and require a certificate pin', () => {
  for (const address of ['10.126.126.1', '100.100.100.2', '172.31.2.8', '192.168.1.2']) {
    assert.equal(isOverlayAddress(address), true)
    assert.deepEqual(parseInvite(`dshshare2:${address}:47821:${token}:${fingerprint}`), { mode: 'overlay', address, port: 47821, token, fingerprint })
  }
  for (const address of ['0.0.0.0', '127.0.0.1', '8.8.8.8', '169.254.10.12', '172.32.1.1', '::1']) {
    assert.equal(isOverlayAddress(address), false)
    assert.throws(() => parseInvite(`dshshare2:${address}:47821:${token}:${fingerprint}`), { status: 400 })
  }
  assert.throws(() => parseInvite(`dshshare2:10.126.126.1:47821:${token}`), { status: 400 })
  assert.throws(() => parseInvite(`dshshare1:100.100.100.2:47821:${token}:${fingerprint}`), { status: 400 })
  assert.equal(parseInvite(`dshshare1:100.100.100.2:47821:${token}`).mode, 'tailscale')
})

test('Windows adapter inventory identifies Astral, MCTier and EasyTier', () => {
  const entry = (Name, InterfaceDescription, HardwareInterface = false) => ({ Name, InterfaceDescription, HardwareInterface })
  const ip = address => [{ address, internal: false }]
  const rows = [entry('ASGame', 'ASGame Tunnel'), entry('MCTier_Net', 'MCTier_Net Tunnel'), entry('et_5_abcd', 'et_5_abcd Tunnel'),
    entry('Tailscale', 'Tailscale Tunnel'), entry('Ethernet', 'Realtek', true), entry('Offline', 'Tunnel'), entry('Custom', 'Wintun Userspace Tunnel')]
  assert.deepEqual(overlayInterfaces(rows, { ASGame: ip('100.100.100.2'), MCTier_Net: ip('10.126.126.1'), et_5_abcd: ip('10.6.7.2'),
    Tailscale: ip('100.64.1.2'), Ethernet: ip('192.168.1.2'), Custom: ip('10.99.0.2') }).sort((a, b) => a.address.localeCompare(b.address)), [
    { name: 'MCTier_Net', address: '10.126.126.1', kind: 'mctier' },
    { name: 'et_5_abcd', address: '10.6.7.2', kind: 'easytier' },
    { name: 'Custom', address: '10.99.0.2', kind: 'virtual' },
    { name: 'ASGame', address: '100.100.100.2', kind: 'astral' },
  ])
})

test('real TLS rejects an incorrect pin before sending a request', { timeout: 16_000 }, async t => {
  if (process.platform !== 'win32') return t.skip('Windows adapter inventory only')
  const adapters = await listOverlayInterfaces()
  const adapter = adapters.find(item => item.kind === 'astral') ?? adapters[0]
  if (!adapter) return t.skip('No active virtual IPv4 adapter')
  t.diagnostic(`Using the detected ${adapter.kind} adapter (${adapter.name}) for a same-machine socket test`)
  const calls = []
  const server = await listen(adapter.address, 0, (input, source) => {
    calls.push({ input, source })
    return { accepted: true }
  }, 'overlay')
  t.after(() => server.close())
  const input = { action: 'test' }
  await assert.rejects(callPeer({ ...server, fingerprint: createOverlayIdentity().fingerprint }, input, adapter.address), { status: 412 })
  assert.deepEqual(calls, [])
  assert.deepEqual(await callPeer(server, input, adapter.address), { accepted: true })
  assert.deepEqual(calls, [{ input, source: adapter.address }])
})

test('virtual network compresses large text and stays compatible with old clients', { timeout: 16_000 }, async t => {
  if (process.platform !== 'win32') return t.skip('Windows adapter inventory only')
  const adapters = await listOverlayInterfaces()
  const adapter = adapters.find(item => item.kind === 'astral') ?? adapters[0]
  if (!adapter) return t.skip('No active virtual IPv4 adapter')
  const transcript = { text: '历史消息示例\n'.repeat(1000) }
  const server = await listen(adapter.address, 0, input => input.action === 'conversation' ? transcript : {}, 'overlay')
  t.after(() => server.close())
  async function wire(encoding) {
    return new Promise((resolve, reject) => {
      const request = httpsRequest({ host: server.address, port: server.port, localAddress: adapter.address,
        rejectUnauthorized: false, method: 'POST', path: '/v1/collaboration', signal: AbortSignal.timeout(4_000),
        headers: { 'X-DSH-Collaboration': '1', 'Content-Type': 'application/json', ...(encoding ? { 'Accept-Encoding': encoding } : {}) },
      }, async response => {
        try {
          const chunks = []
          for await (const chunk of response) chunks.push(chunk)
          resolve({ encoding: response.headers['content-encoding'], bytes: Buffer.concat(chunks) })
        } catch (error) { reject(error) }
      })
      request.once('error', reject)
      request.end('{"action":"conversation"}')
    })
  }
  const zipped = await wire('gzip')
  const plain = await wire()
  assert.equal(zipped.encoding, 'gzip')
  assert.equal(plain.encoding, undefined)
  assert.ok(zipped.bytes.length < plain.bytes.length / 5)
  assert.deepEqual(gunzipSync(zipped.bytes), plain.bytes)
  assert.deepEqual(await callPeer(server, { action: 'conversation' }, adapter.address), transcript)
  t.diagnostic(`Text response: ${plain.bytes.length} JSON bytes, ${zipped.bytes.length} compressed bytes`)
})
