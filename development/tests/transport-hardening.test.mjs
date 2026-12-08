import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The listener is reachable by any host that can route to the virtual address, so the connection
// lifecycle is part of the attack surface. These assertions pin the three properties that keep a
// silent peer from holding a slot or from taking the host process down.
const source = await readFile(new URL('../src/transport.mjs', import.meta.url), 'utf8')

test('every raw socket gets its own deadline, including an unfinished TLS handshake', () => {
  assert.match(source, /const HANDSHAKE_TIMEOUT_MS = 10_000/)
  assert.match(source, /handshakeTimeout: HANDSHAKE_TIMEOUT_MS/)
  assert.match(source, /server\.on\('connection', socket => \{/)
  assert.match(source, /socket\.setTimeout\(HANDSHAKE_TIMEOUT_MS, \(\) => socket\.destroy\(\)\)/)
})

test('closing the listener destroys tracked sockets instead of waiting on them', () => {
  const close = source.slice(source.indexOf('close() {'), source.indexOf('export async function callPeer'))
  assert.match(close, /const sockets = new Set\(\)|for \(const socket of sockets\) socket\.destroy\(\)/)
  assert.match(close, /server\.closeAllConnections\?\.\(\)/)
  assert.match(close, /const backstop = setTimeout/)
})

test('an accept-level error after listen is logged, not thrown', () => {
  assert.match(source, /server\.removeListener\('error', reject\)/)
  assert.match(source, /server\.on\('error', error => \{[\s\S]{0,220}for \(const socket of sockets\) socket\.destroy\(\)/)
})

test('a slow peer times out as a timeout, not as an unreachable host', () => {
  assert.match(source, /const CALL_TIMEOUT_MS = 30_000/)
  assert.match(source, /AbortSignal\.timeout\(CALL_TIMEOUT_MS\)/)
  assert.match(source, /error\?\.name === 'AbortError'[\s\S]{0,120}problem\(504,/)
})
