import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

// Hover and press feedback is deliberately owned by this plugin. Native DSH controls outside our
// own surfaces must keep their own motion and theme behaviour.
const source = readFileSync(new URL('../src/client.js', import.meta.url), 'utf8')
const match = source.match(/const MOTION_CSS = `([\s\S]*?)`/)
const css = match?.[1] ?? ''

test('motion styles stay inside our own controls and use short eased transitions', () => {
  assert.ok(css.length > 0, 'the interaction stylesheet should be present')
  assert.match(css, /transition-duration:\s*150ms/)
  assert.match(css, /transition-timing-function:\s*ease/)
  for (const property of ['background-color', 'border-color', 'color', 'box-shadow', 'transform']) {
    assert.ok(css.includes(property), `the transition should cover ${property}`)
  }
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[\s\S]*?\}\s*\}/g, '')
  assert.doesNotMatch(selectors, /(^|[,{}])\s*(button|input|select|textarea|dialog)(?![-\w])/, 'no global element selectors')
  assert.match(source, /const MOTION_STYLE_ID = 'dsh-shared-workspaces-motion'/)
  assert.match(source, /ctx\.effect\(\(\) => installInteractionMotion\(\), 'shared-workspaces: interaction motion'\)/)
  assert.match(source, /doc\.getElementById\(MOTION_STYLE_ID\)/)
  assert.match(source, /style\.textContent = MOTION_CSS/)
  assert.match(source, /return \(\) => \{ if \(created\) \{ if \(typeof style\.remove === 'function'\) style\.remove\(\); else style\.parentNode\?\.removeChild\?\.\(style\) \} \}/)
})

test('hover feedback is limited to precise pointers while press feedback works on touch too', () => {
  assert.match(css, /@media \(hover: hover\) and \(pointer: fine\)/)
  const hover = css.slice(css.indexOf('@media (hover: hover) and (pointer: fine)'), css.indexOf('.dsh-sw-button:not(:disabled):active'))
  assert.match(hover, /\.dsh-sw-button:not\(:disabled\):hover[\s\S]*?filter:\s*brightness\(/)
  assert.match(hover, /\.dsh-sw-hit:not\(:disabled\):hover[\s\S]*?background-color:\s*var\(--dsw-alias-interactive-bg-hover\) !important/)
  assert.match(hover, /\.dsh-sw-tab:hover[\s\S]*?background-color:/)
  assert.match(hover, /\.dsh-sw-input:hover[\s\S]*?border-color:\s*var\(--dsw-alias-state-business-primary\)/)
  assert.match(hover, /\.dsh-sw-control:hover[\s\S]*?border-color:\s*var\(--dsw-alias-state-business-primary\)/)
  assert.match(hover, /\.dsh-sw-switch:not\(:disabled\):hover[\s\S]*?filter:\s*brightness/)
  assert.match(hover, /\.dsh-sw-checkbox:not\(:disabled\):hover[\s\S]*?outline:/)
  assert.doesNotMatch(hover, /\.dsh-sw-hit:active/)
  assert.match(css, /\.dsh-sw-button:not\(:disabled\):active[\s\S]*?translateY\(1px\) scale\(\.985\)/)
  assert.match(css, /\.dsh-sw-hit:not\(:disabled\):active[\s\S]*?background-color:/)
  assert.match(css, /\.dsh-sw-tab:not\(:disabled\):active\s*\{[^}]*transform:/)
  assert.match(css, /\.dsh-sw-switch:not\(:disabled\):active[\s\S]*?scale\(\.96\)/)
})

test('tabs switch immediately with a soft fill instead of fading a bright outline', () => {
  const transitionStart = css.indexOf('transition-property')
  const transitionRule = css.slice(transitionStart, css.indexOf('}', transitionStart) + 1)
  assert.doesNotMatch(transitionRule, /\.dsh-sw-tab\b/, 'tabs should not animate borders, backgrounds or shadows')
  assert.doesNotMatch(css, /\.dsh-sw-tab\[aria-selected="true"\]:hover/, 'a selected tab should not gain a bright hover ring')
  const hoverRule = css.match(/\.dsh-sw-tab:hover\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(hoverRule, /background-color:/)
  assert.doesNotMatch(hoverRule, /border|box-shadow|filter/, 'hovering a tab should only change its soft fill and text')
  const selected = source.match(/panelTabSelected:\s*\{([^}]*)\}/)?.[1] ?? ''
  assert.match(selected, /background:\s*'var\(--dsw-alias-bg-layer-1\)'/)
  assert.doesNotMatch(selected, /border|boxShadow|outline/, 'selection should be a soft fill without a bright outline')
  assert.equal((source.match(/className: 'dsh-sw-tab'/g) || []).length, 2, 'both tab rows should opt out of generic button motion')
  assert.doesNotMatch(source, /className: 'dsh-sw-hit dsh-sw-tab'/)
})

test('menus and native confirmation dialogs fade in briefly with our own keyframes', () => {
  assert.match(css, /@keyframes dsh-sw-pop-in/)
  assert.match(css, /@keyframes dsh-sw-dialog-in/)
  assert.match(css, /\.dsh-sw-menu\s*\{[^}]*animation:\s*dsh-sw-pop-in 140ms ease-out both/)
  assert.match(css, /\.dsh-sw-dialog\s*\{[^}]*animation:\s*dsh-sw-dialog-in 150ms ease-out both/)
  assert.match(source, /open && !disabled \? h\('div', \{ role: 'menu', 'aria-label': label, className: 'dsh-sw-menu', style: sidebar\.menu \}/)
  assert.match(source, /className: 'dsh-sw-dialog', 'aria-labelledby': 'dsh-auto-approval-title'/)
})

test('motion yields to the system reduced-motion preference without disabling instant hover feedback', () => {
  const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
  assert.ok(reduced, 'a reduced-motion override is required')
  assert.match(reduced, /transition:\s*none !important/)
  assert.match(reduced, /animation:\s*none !important/)
  assert.match(reduced, /transform:\s*none !important/)
  assert.doesNotMatch(reduced, /filter:\s*none/, 'hover highlights should remain visible immediately')
})

test('our buttons, fields, switches, menus and custom dialog receive the scoped motion hooks', () => {
  assert.match(source, /h\(NativeButton, \{ type, title, disabled, onClick, 'aria-pressed': pressed,\s+variant, size: small \? 'sm' : 'md', style: buttonStyle, className: 'dsh-sw-button' \}/)
  assert.match(source, /h\(Input, \{ type, value: value \?\? '', placeholder, min, max, onChange: event => onChange\(event\.target\.value\), className: 'dsh-sw-input' \}\)/)
  assert.match(source, /h\('textarea', \{ value: value \?\? '', placeholder, rows, readOnly, onChange: event => onChange\?\.\(event\.target\.value\), className: 'dsh-sw-control', style:/)
  assert.match(source, /h\('select', \{ value: value \?\? '', disabled, onChange: event => onChange\(event\.target\.value\), className: 'dsh-sw-control', style:/)
  assert.ok((source.match(/className: 'dsh-sw-switch'/g) || []).length >= 4, 'all native switches should carry the hook')
  assert.ok((source.match(/className: 'dsh-sw-hit'/g) || []).length >= 10, 'our own buttons should carry the hover and press hook')
  assert.ok((source.match(/className: 'dsh-sw-tab'/g) || []).length >= 2, 'both tab rows should use the tab treatment')
  assert.ok(source.includes("className: 'dsh-sw-checkbox'"), 'permission checkboxes should also respond to hover')
  assert.ok(source.includes("h(Input, { type: 'number', value: draft.inviteTtlMinutes") && (source.match(/className: 'dsh-sw-input'/g) || []).length >= 3, 'native number fields should carry the input hook')
  assert.doesNotMatch(source, /onMouseEnter: event => \{ event\.currentTarget\.style\.backgroundColor/)
  assert.match(source, /style: \{ \.\.\.styles\.treeButton, \.\.\.styles\.fileGrid, \.\.\.styles\.fileMain, \.\.\.\(narrow \? \{ gridTemplateColumns: '1fr', rowGap: 2 \} : null\) \}, disabled: fileOpsBusy, className: 'dsh-sw-hit dsh-sw-file-row', onClick:/)
})
