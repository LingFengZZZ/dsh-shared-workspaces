import assert from 'node:assert/strict'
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
