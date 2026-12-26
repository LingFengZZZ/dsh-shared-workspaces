import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The joined-room overview is read-mostly: permissions should scan like a small status table,
// not like a wall of green badges. Keep the native theme tokens and the existing permission data.
const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
const between = (start, end) => {
  const from = source.indexOf(start)
  const to = source.indexOf(end, from + start.length)
  assert.ok(from >= 0 && to > from, `${start} must precede ${end}`)
  return source.slice(from, to)
}
const room = between('function renderRoomScreen() {', 'function renderFileBrowser() {')
const styles = between('const styles = {', '// Shared conversations are read-only')
const summary = room.slice(room.indexOf('const permissionRows ='), room.indexOf('return h(Section, { title: t(\'room\'),', room.indexOf('const permissionRows =')))
const footer = room.slice(room.indexOf('h(\'div\', { style: styles.roomFooter }'))

test('joined room derives each permission row and the allowed count from the live room', () => {
  assert.match(summary, /const permissionRows = Object\.entries\(permissionLabels\)\.map\(\(\[id, label\]\) => \(\{ id, label: t\(permissionSummaryLabels\[id\]\), allowed: readable && activeShare\.permissions\?\.\[id\] === true \}\)\)/)
  assert.match(summary, /permissionRows\.filter\(item => item\.allowed\)\.length/)
})

test('joined room renders a native-theme two-column checklist with an accessible status per row', () => {
  const overview = room.slice(room.indexOf('!owner ? h(Section, { title: t(\'roomPermissions\')'))
  assert.match(overview, /action: h\('span', \{ style: styles\.permissionCount \}, t\('permissionsAllowedCount', \{ count: permissionRows\.filter\(item => item\.allowed\)\.length \}\)\)/)
  assert.match(overview, /role: 'list', 'aria-label': t\('roomPermissions'\), style: styles\.permissionListing/)
  assert.match(overview, /role: 'listitem', style: styles\.permissionItem/)
  assert.match(overview, /h\('span', \{ style: styles\.permissionName \}, permission\.label\)/)
  assert.match(overview, /'aria-hidden': true, style: \{ \.\.\.styles\.permissionMark, \.\.\.\(permission\.allowed \? styles\.permissionMarkAllowed : null\) \}/)
  assert.match(overview, /permission\.allowed \? '✓' : ''/)
  assert.match(overview, /t\(permission\.allowed \? 'enabled' : 'notEnabled'\)/)
  assert.doesNotMatch(overview, /h\(Badge, \{ key: permission/)
})

test('permission checklist geometry collapses to one column without hard-coded colors', () => {
  assert.match(styles, /permissionListing: \{ display: 'grid', gridTemplateColumns: 'repeat\(auto-fit, minmax\(min\(100%, 320px\), 1fr\)\)', gap: 1, overflow: 'hidden', border: '1px solid var\(--dsw-alias-border-l2\)', borderRadius: 12, background: 'var\(--dsw-alias-border-l2\)' \}/)
  assert.match(styles, /permissionItem: \{[^}]*minWidth: 0[^}]*background: 'var\(--dsw-alias-bg-layer-1\)'/)
  assert.match(styles, /permissionName: \{[^}]*minWidth: 0[^}]*color: 'var\(--dsw-alias-label-primary\)'[^}]*overflowWrap: 'anywhere'/)
  assert.match(styles, /permissionState: \{[^}]*flexShrink: 0[^}]*color: 'var\(--dsw-alias-label-tertiary\)'[^}]*whiteSpace: 'nowrap'/)
  assert.match(styles, /permissionStateAllowed: \{ color: 'var\(--dsw-alias-state-success-primary\)' \}/)
  assert.match(styles, /permissionMark: \{[^}]*borderRadius: '50%'[^}]*border: '1px solid currentColor'/)
  assert.match(styles, /permissionMarkAllowed: \{[^}]*color: 'var\(--dsw-alias-state-success-primary\)'/)
  assert.match(styles, /permissionCount: \{[^}]*color: 'var\(--dsw-alias-label-secondary\)'[^}]*fontVariantNumeric: 'tabular-nums'/)
  assert.match(styles, /roomFooter: \{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 10, paddingTop: 12, borderTop: '1px solid var\(--dsw-alias-border-l2\)' \}/)
})

test('room footer removes the duplicate navigation shortcuts and quiets leaving', () => {
  assert.doesNotMatch(room, /t\('openConversations'\)/)
  assert.doesNotMatch(room, /t\('closeDetail'\)/)
  assert.match(footer, /style: styles\.roomFooter/)
  assert.match(footer, /owner \? h\(React\.Fragment, null,/)
  assert.match(footer, /h\(Button, \{ small: true, tone: 'danger', variant: 'ghost', disabled: busy, onClick: \(\) => \{ void perform\('leave'/)
  assert.match(room, /pauseRoom\(activeShare\)/)
  assert.match(room, /renderDeleteRoom\(activeShare\)/)
})

test('shared Button wrapper allows a quiet danger action through the native ghost variant', () => {
  const button = between('function Button(', 'function Field(')
  assert.match(button, /tone = 'secondary', small, type = 'button', title, style, variant: explicitVariant/)
  assert.match(button, /const variant = explicitVariant \?\? \(pressed \|\| tone === 'primary' \? 'primary' : tone === 'quiet' \|\| tone === 'plain' \|\| pressed === false \? 'ghost' : 'outline'\)/)
  assert.match(button, /const buttonStyle = tone === 'danger' && !disabled \? \{ \.\.\.style, color: 'var\(--dsw-alias-state-error-primary\)' \} : style/)
})
