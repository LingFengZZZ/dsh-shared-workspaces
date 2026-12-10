import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Switching the connection mode used to resize the card: each mode rendered a different amount of
// content, so the port row and everything below it moved. The fix is structural — every mode lives
// in the same grid cell, so the cell is always as tall as the tallest one (IPv6) and nothing shifts.
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

test('all three connection modes share one fixed cell', () => {
  assert.match(client, /function modePanel\(visible, children\)/, 'the shared cell helper must exist')
  assert.match(client, /gridArea: '1 \/ 1'/, 'panels must stack in the same grid cell')
  assert.match(client, /visibility: visible \? 'visible' : 'hidden'/, 'inactive panels keep their space')
  for (const mode of ['ipv6', 'overlay', 'tailscale']) {
    assert.match(client, new RegExp(`modePanel\\(hostMode === '${mode}'`), `${mode} must use the shared cell`)
  }
})

test('the listener card stacks instead of splitting into two columns', () => {
  const section = client.slice(client.indexOf("h(Section, { title: t('listener') }"), client.indexOf("h(Section, { title: t('hostedTitle') }"))
  assert.ok(!/styles\.spread/.test(section), 'status and form must no longer sit side by side')
  assert.match(section, /styles\.stack/, 'the card is one vertical stack')
})

test('a long address list cannot grow the shared cell', () => {
  const section = client.slice(client.indexOf("h(Section, { title: t('listener') }"), client.indexOf("h(Section, { title: t('hostedTitle') }"))
  assert.match(section, /ipv6Rejected\.slice\(0, 3\)/, 'the list is capped at three entries')
  assert.match(section, /ipv6Rejected\.length > 3 \? \['…'\]/, 'the cap is visible, not silent')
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
