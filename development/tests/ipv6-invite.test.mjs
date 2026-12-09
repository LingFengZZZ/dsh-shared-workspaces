import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseInvite } from '../src/collaboration.mjs'
import { ipv6ScopeReason, ipv6TemporaryFromNetIpAddress, isPublicIpv6, normalizeAddress } from '../src/transport.mjs'

// Two invite generations live side by side. The version prefix picks the parser, so the only thing
// that can go wrong here is a rule leaking across — these cases pin both directions.

const TOKEN = 'a'.repeat(43)
const FP = 'b'.repeat(64)
const CODE = 'AB3DEF'

test('the four legacy shapes still parse exactly as before', () => {
  assert.deepEqual(parseInvite(`dshshare1:100.64.1.2:47821:${TOKEN}`),
    { mode: 'tailscale', address: '100.64.1.2', port: 47821, token: TOKEN })
  assert.deepEqual(parseInvite(`dshshare2:10.42.0.1:47821:${TOKEN}:${FP}`),
    { mode: 'overlay', address: '10.42.0.1', port: 47821, token: TOKEN, fingerprint: FP })
  assert.deepEqual(parseInvite(`dshshare3:10.42.0.1:47821:${TOKEN}:${FP}`),
    { mode: 'overlay', address: '10.42.0.1', port: 47821, token: TOKEN, pin: FP })
  assert.deepEqual(parseInvite(`dshshare4:100.64.1.2:47821:${TOKEN}:${FP}`),
    { mode: 'tailscale', address: '100.64.1.2', port: 47821, token: TOKEN, pin: FP })
})

test('an IPv6 invite carries a bracketed address and the six-character code', () => {
  assert.deepEqual(parseInvite(`dshshare6:[2408:8207:1234:5678::1]:47821:${CODE}`),
    { mode: 'ipv6', address: '2408:8207:1234:5678::1', port: 47821, token: CODE })
  // The compressed spelling and mixed case are the same address.
  assert.equal(parseInvite('dshshare6:[2408:8207:1234:5678:0:0:0:1]:47821:AB3DEF').mode, 'ipv6')
  assert.equal(normalizeAddress('2408:8207:1234:5678:0:0:0:1'), '2408:8207:1234:5678::1')
})

test('an invite is never read by the wrong generation', () => {
  // A code shorter than a legacy token cannot be accepted by the legacy rule…
  assert.throws(() => parseInvite(`dshshare1:100.64.1.2:47821:${CODE}`), { status: 400 })
  // …and an IPv6 invitation cannot be read as a legacy one, whatever the address looks like.
  assert.throws(() => parseInvite(`dshshare6:100.64.1.2:47821:${TOKEN}`), { status: 400 })
  // Version prefixes that do not exist fail loudly instead of being guessed.
  assert.throws(() => parseInvite(`dshshare9:[2408::1]:47821:${CODE}`), /newer plugin version/)
  assert.throws(() => parseInvite(`dshshare10:[2408::1]:47821:${CODE}`), /newer plugin version/)
  assert.throws(() => parseInvite(`dshshare5:[2408::1]:47821:${CODE}`), /Relay invitations are not enabled/)
})

test('an IPv6 invite rejects addresses that cannot be reached', () => {
  for (const address of ['fe80::1', 'fd00::1', 'fc00::1', '::ffff:100.64.1.2', '[1.2.3.4]']) {
    assert.throws(() => parseInvite(`dshshare6:[${address}]:47821:${CODE}`), { status: 400 }, address)
  }
  // The six-character code cannot smuggle in characters that look like 0/O/1/I.
  for (const code of ['AB3DE0', 'AB3DEO', 'AB3DE1', 'AB3DEI', 'ab3def', 'AB3DE']) {
    assert.throws(() => parseInvite(`dshshare6:[2408::1]:47821:${code}`), { status: 400 }, code)
  }
})

test('a public IPv6 literal is what the mode accepts', () => {
  for (const address of ['2408:8207::1', '2001:db8::1', '3fff::1', '::1']) assert.equal(isPublicIpv6(address), true, address)
  for (const address of ['fe80::1', 'fd12::1', 'fc00::1', '::', '::ffff:1.2.3.4', '100.64.1.2', 'not-an-address']) {
    assert.equal(isPublicIpv6(address), false, address)
  }
})

test('an over-long invitation is rejected before any parsing', () => {
  assert.throws(() => parseInvite('dshshare6:' + 'x'.repeat(200)), { status: 400 })
  assert.throws(() => parseInvite(42), { status: 400 })
  assert.throws(() => parseInvite('hello'), /Unrecognised invitation format/)
})

// The panel shows these reasons verbatim, so "no address" becomes "this is what I found and why
// it does not work" — the failure that produced this test looked like the plugin was broken.
test('every unusable IPv6 gets the reason the panel shows', () => {
  assert.equal(ipv6ScopeReason('2408:8207::1'), null)
  assert.equal(ipv6ScopeReason('fe80::1'), 'link-local')
  assert.equal(ipv6ScopeReason('::1'), 'loopback')
  assert.equal(ipv6ScopeReason('fd12::1'), 'unique-local')
  assert.equal(ipv6ScopeReason('::ffff:100.64.1.2'), 'ipv4-mapped')
  assert.equal(ipv6ScopeReason('ff02::1'), 'multicast')
  assert.equal(ipv6ScopeReason('::'), 'unspecified')
  assert.equal(ipv6ScopeReason('100.64.1.2'), 'not-ipv6')
  assert.equal(ipv6ScopeReason('fe80::1'), 'link-local', 'a scope id does not change the verdict')
})

// The picker marks a privacy address because it rotates: an invitation built on one stops working
// on its own, which users read as "the plugin broke overnight".
test('Windows address origins separate temporary from stable', () => {
  const sample = JSON.stringify([
    { IPAddress: '240e:336:34:5c00:c97c:c347:22a8:5002', SuffixOrigin: 4 },
    { IPAddress: '240e:336:34:5c00:65c2:3900:49cc:e40e', SuffixOrigin: 5 },
    { IPAddress: 'fe80::4084:dbc0:1cb9:36dd%27', SuffixOrigin: 4 },
    { IPAddress: '::1', SuffixOrigin: 2 },
  ])
  const origins = ipv6TemporaryFromNetIpAddress(sample)
  assert.equal(origins.get('240e:336:34:5c00:c97c:c347:22a8:5002'), true)
  assert.equal(origins.get('240e:336:34:5c00:65c2:3900:49cc:e40e'), false)
  assert.equal(origins.get('fe80::4084:dbc0:1cb9:36dd'), true, 'the scope id is stripped')
  assert.equal(origins.get('::1'), false)
})

test('a single-row or broken probe result never invents a verdict', () => {
  assert.equal(ipv6TemporaryFromNetIpAddress(JSON.stringify({ IPAddress: '2408::1', SuffixOrigin: 4 })).get('2408::1'), true)
  assert.equal(ipv6TemporaryFromNetIpAddress('not json').size, 0)
  assert.equal(ipv6TemporaryFromNetIpAddress('').size, 0)
  assert.equal(ipv6TemporaryFromNetIpAddress(JSON.stringify([{ IPAddress: 42 }])).size, 0)
})
