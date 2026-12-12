import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Switching the connection mode used to resize the card, so the port row moved. Reserving the
// tallest panel's height fixed the jump but left a large blank area under 内网穿透 — worse than the
// jump. The fix is now: every mode draws the same two-row block of roughly equal height, and the
// IPv6-only extras (manual address, rejected list) sit behind a toggle.
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

const section = () => client.slice(client.indexOf('function renderListenerFields()'), client.indexOf('const blocked = busy', client.indexOf('function renderListenerFields()')))

test('every connection mode draws the same two-row block', () => {
  const card = section()
  assert.match(card, /minHeight: 92/, 'the mode block keeps a shared minimum height instead of a reserved cell')
  assert.ok(!/gridArea/.test(client), 'no reserved grid cell may remain')
  assert.ok(!/function modePanel\(/.test(client), 'the old shared-cell helper is gone')
  for (const mode of ['tailscale', 'overlay', 'ipv6']) {
    assert.match(card, new RegExp(`hostMode === '${mode}'`), `${mode} must still be selectable`)
  }
})

test('the listener card stacks instead of splitting into two columns', () => {
  const card = section()
  assert.ok(!/styles\.spread/.test(card), 'status and form must not sit side by side')
  assert.match(card, /styles\.stack/, 'the card is one vertical stack')
})

test('a long address list cannot grow the card', () => {
  const card = section()
  assert.match(card, /whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'/, 'the list is one ellipsized line')
  assert.match(card, /title: t\('ipv6Found'/, 'the full list stays reachable through the tooltip')
})

test('the IPv6 extras stay folded away until asked for', () => {
  const card = section()
  assert.match(client, /const \[ipv6More, setIpv6More\] = useState\(false\)/, 'the toggle starts closed')
  assert.match(card, /setIpv6More\(!ipv6More\)/, 'the toggle works')
  assert.match(card, /ipv6More \? h\(React\.Fragment/, 'the extras render only when open')
  assert.match(card, /ipv6More \? 'ipv6MoreHide' : 'ipv6MoreShow'/, 'the label follows the state')
})

test('the tailscale mode is not a blank panel', () => {
  const card = section()
  assert.match(card, /t\('tailscaleInstructions'\)/, 'the mode still explains itself')
  assert.match(card, /t\('tailscaleReady'\)/, 'and tells the user what to do next')
})

// The manage page is long; the diagnostics sections are folded away by default and remember the
// choice, so they do not push the working parts down every time the panel opens.
test('log and environment sections fold away', () => {
  assert.match(client, /function CollapsibleSection\(/, 'a foldable section component is required')
  assert.match(client, /'aria-expanded': open \? 'true' : 'false'/, 'the heading must announce its state')
  assert.match(client, /open \? h\('div', \{ id: `sw-section-\$\{id\}` \}, children\) : null/, 'a closed section renders no body')
  assert.match(client, /h\(CollapsibleSection, \{ id: 'log'/, 'the log section folds')
  assert.match(client, /h\(CollapsibleSection, \{ id: 'doctor'/, 'the environment check folds')
  assert.match(client, /localStorage\.setItem\('sw-sections'/, 'the open/closed choice survives a remount')
})
