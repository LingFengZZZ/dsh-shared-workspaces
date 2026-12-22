import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Switching the connection mode used to resize the card, so the port row moved. Reserving the
// tallest panel's height fixed the jump but left a large blank area under 内网穿透 — worse than the
// jump. The fix is now: every mode draws the same two-row block of roughly equal height, and the
// IPv6-only extras (manual address, rejected list) sit behind a toggle.
const client = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

const section = () => client.slice(client.indexOf('function renderListenerFields()'), client.indexOf('const blocked = busy', client.indexOf('function renderListenerFields()')))

test('only room creation uses a wider dialog and responsive field pair', () => {
  assert.match(client, /className: creating \? 'dsh-sw-create-room' : undefined/)
  assert.ok(client.includes('.dsh-sw-create-room[role="dialog"] { width: min(680px, 100%); }'))
  assert.ok(client.includes('repeat(auto-fit, minmax(min(100%, 240px), 1fr))'))
  assert.match(client, /style: styles\.createFields [^\n]*\n[^\n]*workspaceToShare[^\n]*\n[^\n]*hostNameField/)
})

test('creation fits the active mode while the standalone listener keeps its reserved space', () => {
  const card = section()
  assert.ok(card.includes('creating ? styles.stack : { ...styles.stack, minHeight: 92 }'))
  assert.ok(!/gridArea/.test(client), 'no reserved grid cell may remain')
  assert.ok(!/function modePanel\(/.test(client), 'the old shared-cell helper is gone')
  for (const mode of ['tailscale', 'overlay', 'ipv6']) {
    assert.match(card, new RegExp(`hostMode === '${mode}'`), `${mode} must still be selectable`)
  }
})

test('starting the listener from management closes the detail before opening the shared setup dialog', () => {
  assert.match(client, /function startWithMode\(mode\)[\s\S]*?close\(\)[\s\S]*?onStart\(mode\)/)
  assert.match(client, /function openManagementDrawer\(\)[\s\S]*?setManagementDrawer\(true, mode => \{ setListenerMode\(mode\); setDialog\('listener'\) \}\)/)
  assert.match(client, /onClick: openManagementDrawer/)
  assert.match(client, /setManagementDrawer\(false\)\s+start\?\.\(mode\)/)
  assert.match(client, /function SetupDialog\(\{ t, kind, snapshot, onClose, onRoom, startMode = 'tailscale' \}\)/)
  assert.match(client, /const \[hostMode, setHostMode\] = useState\(startMode\)/)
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

test('management uses compact sections and independent native dialogs', () => {
  assert.match(client, /function ManagementPanel\(/)
  assert.match(client, /manageNetwork/)
  assert.match(client, /manageDiagnostics/)
  assert.match(client, /manageActivity/)
  assert.match(client, /className: 'dsh-shared-workspaces-manage-modal'/)
  assert.match(client, /styles\.manageLog/)
  assert.match(client, /NativeSwitch/)
  assert.match(client, /const \[busy, setBusy\] = useState\(false\)/)
  assert.match(client, /disabled: busy,[\s\S]{0,120}startWithMode\(mode\)/)
})

test('every setup listener control reads busy state from its owning component', () => {
  const start = client.slice(client.indexOf('function SetupDialog('), client.indexOf('function ManagementPanel('))
  const manager = client.slice(client.indexOf('function ManagementPanel('), client.indexOf('function MainPanel('))
  assert.match(start, /const \[busy, setBusy\] = useState\(false\)/)
  assert.match(manager, /const \[busy, setBusy\] = useState\(false\)/)
  assert.doesNotMatch(manager, /function renderManageTab[\s\S]*\bdisabled: busy/)
})

test('the core patch root input is wired to a handler defined in ManagementPanel', () => {
  const manager = client.slice(client.indexOf('function ManagementPanel('), client.indexOf('function MainPanel('))
  assert.doesNotMatch(manager, /\bonPatchRoot\b/, 'a parent-scope name must not leak into the patch details modal')
  assert.match(manager, /function changePatchRoot\(next\)[\s\S]{0,180}rememberPatchRoot\(next\)/)
  assert.match(manager, /onChange: changePatchRoot/)
  assert.match(manager, /rememberPatchRoot\(next\)/)
})

test('starting the listener from management closes the detail before opening the shared setup dialog', () => {
  assert.match(client, /function startWithMode\(mode\)[\s\S]*?close\(\)[\s\S]*?onStart\(mode\)/)
  assert.match(client, /function openManagementDrawer\(\)[\s\S]*?setManagementDrawer\(true, mode => \{ setListenerMode\(mode\); setDialog\('listener'\) \}\)/)
  assert.match(client, /onClick: openManagementDrawer/)
  assert.match(client, /setManagementDrawer\(false\)\s+start\?\.\(mode\)/)
  assert.match(client, /function SetupDialog\(\{ t, kind, snapshot, onClose, onRoom, startMode = 'tailscale' \}\)/)
  assert.match(client, /const \[hostMode, setHostMode\] = useState\(startMode\)/)
})
