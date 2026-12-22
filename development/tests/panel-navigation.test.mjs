import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// The "加入" panel once broke because openNavigation() treated every destination that was not a
// native shared conversation as a failed conversation open: it forced the panel back to the room
// view and attached "打不开这个对话". These assertions keep the panel-only destinations free of
// that error path.
const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')

test('the workspace sidebar defaults open and only lists rooms joined from another host', () => {
  const sidebar = source.slice(source.indexOf('function SharedSidebar('), source.indexOf('function SharedRowBadge('))
  assert.match(sidebar, /const \[open, setOpen\] = useState\(true\)/)
  assert.match(sidebar, /const joined = snapshot\.joined\.map/)
  assert.match(sidebar, /const rows = joined/)
  assert.doesNotMatch(sidebar, /snapshot\.hosted|t\('myHosted'\)|t\('myJoined'\)/)
  assert.match(sidebar, /\.\.\.joined\.map\(roomRow\)/)
  assert.match(sidebar, /t\('joinedEmpty'\)/)
  assert.match(sidebar, /setExpanded\(previous => \(\{ \.\.\.previous, \[room\.id\]: !shown \}\)\)/)
  assert.match(sidebar, /roomStateColor\(room\)/)
  assert.match(sidebar, /sidebar\.count[\s\S]{0,80}String\(rows\.length\)/)
})

test('the workspace sidebar keeps create/join shortcuts and collaborator room actions', () => {
  const sidebar = source.slice(source.indexOf('function SharedSidebar('), source.indexOf('function SharedRowBadge('))
  assert.match(sidebar, /onSetup\('create'\)/)
  assert.match(sidebar, /onSetup\('join'\)/)
  assert.match(sidebar, /t\('quickCreate'\)/)
  assert.match(sidebar, /t\('quickJoin'\)/)
  assert.match(sidebar, /const canCreate = readable && room\.permissions\?\.newConversation === true/)
  assert.match(sidebar, /onFolder: \(\) => go\(room, 'files'\)/)
  assert.match(sidebar, /onRoom: \(\) => go\(room, 'room'\)/)
  assert.doesNotMatch(sidebar, /togglePause|pauseRoomAction|deleteRoom/)
  assert.doesNotMatch(sidebar, /onPauseRoom/)
  assert.doesNotMatch(sidebar, /onPause:|onDelete:/)
  assert.match(sidebar, /if \(!wide\) return h\('button'/)
  assert.match(sidebar, /snapshot\.error \? h\('li', \{ style: styles\.error, role: 'status' \}/)
})

test('the sidebar room menu exposes room and folder only', () => {
  const actions = section('function WorkspaceActions(', 'function roomStateColor(')
  assert.match(actions, /onRoom:|onFolder/)
  assert.doesNotMatch(actions, /onPause|onDelete|pauseLabel|deleteRoom/)
})

test('hosted rooms remain manageable in the shared-workspaces panel', () => {
  const home = section('function renderHome() {', 'function renderRoomScreen() {')
  const room = section('function renderRoomScreen() {', 'function renderFileBrowser() {')
  assert.match(home, /entries: snapshot\.hosted, owner: true/)
  assert.match(room, /t\('requestsTitle'\)/)
  assert.match(room, /t\('devicesTitle'\)/)
  assert.match(room, /pauseRoom\(activeShare\)/)
  assert.match(room, /renderDeleteRoom\(activeShare\)/)
})

test('the sidebar header is only the title and has one compact pair of quick actions', () => {
  const sidebar = source.slice(source.indexOf('function SharedSidebar('), source.indexOf('function SharedRowBadge('))
  const styleBlock = source.slice(source.indexOf('const sidebar = {'), source.indexOf('function WorkspaceActions('))
  assert.equal((sidebar.match(/onSetup\('create'\)/g) || []).length, 1)
  assert.equal((sidebar.match(/onSetup\('join'\)/g) || []).length, 1)
  const head = sidebar.slice(sidebar.indexOf("return h('section'"), sidebar.indexOf("h('div', { style: sidebar.quickActions }"))
  assert.match(head, /t\('navLabel'\)/)
  assert.doesNotMatch(head, /onSetup\('(?:create|join)'\)/)
  assert.match(sidebar, /h\('div', \{ style: sidebar\.quickActions \}/)
  assert.match(sidebar, /h\(Button, \{ small: true, tone: 'primary', style: sidebar\.quickAction/)
  assert.match(sidebar, /h\(Button, \{ small: true, tone: 'quiet', style: sidebar\.quickAction/)
  assert.doesNotMatch(sidebar, /emptyActions/)
  assert.match(styleBlock, /quickActions: \{ display: 'flex'[^}]*width: '100%'[^}]*minWidth: 0/)
  assert.match(styleBlock, /quickAction: \{[^}]*flex: '1 1 0'[^}]*minWidth: 0/)
  assert.match(styleBlock, /wrap: \{[^}]*overflowX: 'hidden'/)
})

test('joined-room rows use the native workspace row geometry and selected state', () => {
  const sidebar = source.slice(source.indexOf('function SharedSidebar('), source.indexOf('function SharedRowBadge('))
  const styleBlock = source.slice(source.indexOf('const sidebar = {'), source.indexOf('function WorkspaceActions('))
  const rowStyle = source.slice(source.indexOf('const nativeSidebarRow ='), source.indexOf('const sidebar = {'))
  assert.match(rowStyle, /height: 32, minHeight: 32/)
  assert.match(rowStyle, /var\(--dsw-radius-md\)/)
  assert.match(rowStyle, /fontSize: 14, lineHeight: '20px'/)
  assert.match(styleBlock, /roomButton: \{ \.\.\.nativeSidebarRow/)
  assert.match(styleBlock, /rowActive: \{[^}]*var\(--dsw-alias-interactive-bg-hover\)/)
  assert.match(sidebar, /data-sidebar-room-row': true/)
  assert.match(sidebar, /data-sidebar-room-row\]:hover/)
  assert.match(sidebar, /'aria-current': nav\.shareId === room\.id \? 'page' : undefined/)
  assert.match(sidebar, /nav\.shareId === room\.id \? sidebar\.rowActive : null/)
})

test('sidebar setup actions reuse MainPanel dialogs and existing room pause/delete flows', () => {
  assert.match(source, /function requestSidebarSetup\(kind, shareId = null\)/)
  assert.match(source, /subscribeSidebarSetup\(\(\) => setSidebarSetup\(getSidebarSetupRequest\(\)\)\)/)
  assert.match(source, /setDialog\(request\.kind\)/)
  assert.match(source, /function handleSidebarSetup\(kind, shareId\)/)
  assert.match(source, /function pauseHostedRoom\(shareId\)[\s\S]{0,220}callControl\('pause', \{ shareId \}\)/)
  assert.match(source, /if \(kind === 'pause'\)[\s\S]{0,120}void pauseHostedRoom\(shareId\)/)
  assert.match(source, /if \(kind === 'delete'\)[\s\S]{0,160}openNavigation\(\{ shareId: share\.id, view: 'room' \}\)[\s\S]{0,120}requestSidebarSetup\('delete', shareId\)/)
  assert.match(source, /onSubmit: fields => \{ void perform\(owner \? 'restore' : 'updateEndpoint'/)
  assert.match(source, /if \(request\.kind === 'delete'\)[\s\S]{0,420}setStopConfirm\(share\.id\)[\s\S]{0,80}consumeSidebarSetupRequest\(request\.id\)/)
  assert.match(source, /if \(request\.kind === 'create' \|\| request\.kind === 'join'\)[\s\S]{0,240}setDialog\(request\.kind\)/)
  assert.ok(source.indexOf('function handleSidebarSetup(kind, shareId)') > source.indexOf('function showPanel(next)'),
    'the sidebar slot handler must live in plugin scope where openNavigation exists')
  assert.ok(source.indexOf('onSetup: handleSidebarSetup') > source.indexOf('function handleSidebarSetup(kind, shareId)'))
  assert.match(source, /onSetup: handleSidebarSetup/)
})

function section(startMarker, endMarker) {
  const start = source.indexOf(startMarker)
  assert.notEqual(start, -1, `${startMarker} must exist`)
  const end = source.indexOf(endMarker, start)
  assert.notEqual(end, -1, `${endMarker} must follow ${startMarker}`)
  return source.slice(start, end)
}

const openNavigation = section('function openNavigation(next) {', 'async function createConversation(shareId) {')

test('panel-only destinations are not reported as failed conversations', () => {
  const panelBranch = openNavigation.slice(0, openNavigation.indexOf('if (!workspace?.openSession)'))
  assert.match(panelBranch, /if \(next\.view !== 'conversations'\)/)
  assert.doesNotMatch(panelBranch, /error:/, 'setup, room and file views must not attach an error')
  assert.match(panelBranch, /showPanel\(\{ shareId: next\.shareId \?\? null, view: next\.view \?\? 'setup' \}\)/)
})

test('a missing uiWorkspace reports the native requirement, not a lost conversation', () => {
  const missing = openNavigation.slice(openNavigation.indexOf('if (!workspace?.openSession)'))
  assert.match(missing.slice(0, 400), /t\('nativeRequired'\)/)
})

test('the conversations view without an id resolves a conversation or explains the empty room', () => {
  assert.match(openNavigation, /firstConversationId\(next\.shareId\)/)
  assert.match(openNavigation, /notice: t\('conversationsEmpty'\)/)
})

test('returning from a native conversation lands on the room page', () => {
  const restore = section('function closeExternal(restore = false) {', 'async function openNative')
  assert.match(restore, /rooms\.navigate\(\{ shareId: entry\.shareId, view: 'room' \}\)/)
})

test('navigation notices are rendered without the success styling', () => {
  assert.match(source, /!notice && nav\.notice \? h\('div', \{ style: styles\.warning, role: 'status' \}, nav\.notice\) : null/)
})

const openNative = section('async function openNative(next, sessions, workspace, signal) {', 'function openNavigation(next) {')

test('a DSH build without the external Session API is detected before it is called', () => {
  assert.match(openNative, /typeof sessions\?\.registerExternalSession !== 'function'/)
  assert.match(openNative, /return fail\('unsupported'\)/)
  const guard = openNative.indexOf("return fail('unsupported')")
  const call = openNative.indexOf('sessions.registerExternalSession({')
  assert.ok(guard !== -1 && call !== -1 && guard < call, 'the capability check must precede the call')
})

test('a rejected registration keeps its real message for the panel and the log', () => {
  assert.match(openNative, /logDebug\('openNative:registerFailed', messageOf\(error\)\)/)
  assert.match(openNative, /return fail\('register', messageOf\(error\)\)/)
  assert.match(openNative, /const fail = \(failure, error\) => \(\{ opened: false, failure/)
})

test('missing core support is explained as a core patch, not as a lost conversation', () => {
  assert.match(source, /function nativeFailureText\(failure, detail\)/)
  assert.match(source, /if \(failure === 'unsupported'\) return `\$\{t\('corePatchRequired'\)\}\$\{reason\}`/)
  assert.match(source, /if \(failure === 'register'\) return `\$\{t\('corePatchRequired'\)\} \[register\]\$\{reason\}`/)
  assert.match(source, /corePatchRequired: '[^']*核心补丁/)
})

test('the room page carries the hint and the panel receives the capability probe', () => {
  assert.match(source, /readable && nativeCapable && !nativeCapable\(\) \? h\('div', \{ style: styles\.warning, role: 'status' \}, t\('corePatchRequired'\)\) : null/)
  assert.match(source, /nativeCapable: \(\) => typeof ctx\.get\('sessions'\)\?\.registerExternalSession === 'function'/)
})

test('a failed state poll does not eject the reader from the shared conversation', () => {
  const applyState = section('const applyState = next => {', 'function readIndex(current, id) {')
  assert.match(applyState, /if \(navigation\.shareId !== null && !snapshot\.error && !canRead\(navigation\.shareId\)\)/)
})
