import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Cleanup guard: every label the panel asks for must exist in both dictionaries, and every style
// key it spreads must be defined. Deleting a view is the moment both drift.
const source = await readFile(new URL('../src/client.js', import.meta.url), 'utf8')
const enStart = source.indexOf('    const en = {')
const zhStart = source.indexOf('    const zh = {')
const stylesStart = source.indexOf('    const styles = {')
const codeStart = source.indexOf('    function messageOf(error)')

const dictKeys = text => new Set([...text.matchAll(/([A-Za-z][A-Za-z0-9]*):\s*'/g)].map(match => match[1]))
const en = dictKeys(source.slice(enStart, zhStart))
const zh = dictKeys(source.slice(zhStart, stylesStart))
const styleKeys = new Set([...source.slice(stylesStart, codeStart).matchAll(/([A-Za-z][A-Za-z0-9]*):\s*\{/g)].map(match => match[1]))
const code = source.slice(codeStart)

test('every literal label exists in both dictionaries', () => {
  const used = new Set([...code.matchAll(/\bt\('([A-Za-z][A-Za-z0-9]*)'/g)].map(match => match[1]))
  const missingEn = [...used].filter(key => !en.has(key))
  const missingZh = [...used].filter(key => !zh.has(key))
  assert.deepEqual(missingEn, [], `missing English labels: ${missingEn.join(', ')}`)
  assert.deepEqual(missingZh, [], `missing Chinese labels: ${missingZh.join(', ')}`)
})

test('dictionaries do not define the same label twice', () => {
  const keysOf = text => [...text.matchAll(/([A-Za-z][A-Za-z0-9]*):\s*'/g)].map(match => match[1])
  for (const [name, text] of [['en', source.slice(enStart, zhStart)], ['zh', source.slice(zhStart, stylesStart)]]) {
    const seen = new Set()
    const duplicates = []
    for (const key of keysOf(text)) {
      if (seen.has(key)) duplicates.push(key)
      seen.add(key)
    }
    assert.deepEqual(duplicates, [], `${name} defines duplicate labels: ${duplicates.join(', ')}`)
  }
})

test('permission badges map onto real labels', () => {
  const map = /const permissionLabels = \{([^}]*)\}/.exec(source)
  assert.ok(map, 'permissionLabels must exist')
  const keys = [...map[1].matchAll(/:\s*'([A-Za-z][A-Za-z0-9]*)'/g)].map(match => match[1])
  assert.ok(keys.length >= 5)
  for (const key of keys) {
    assert.ok(en.has(key) && zh.has(key), `missing permission label ${key}`)
  }
})

test('the short permission overview labels cover every room permission in both languages', () => {
  const entries = name => {
    const map = new RegExp(`const ${name} = \\{([^}]*)\\}`).exec(source)
    assert.ok(map, `${name} must exist`)
    return Object.fromEntries([...map[1].matchAll(/([A-Za-z]+):\s*'([A-Za-z][A-Za-z0-9]*)'/g)].map(match => [match[1], match[2]]))
  }
  const permissions = entries('permissionLabels')
  const labels = entries('permissionSummaryLabels')
  assert.deepEqual(Object.keys(labels), Object.keys(permissions))
  for (const key of Object.values(labels)) {
    assert.ok(en.has(key) && zh.has(key), `missing short permission label ${key}`)
  }
  assert.match(source.slice(enStart, zhStart), /permissionsAllowedCount: '\{count\} allowed'/)
  assert.match(source.slice(zhStart, stylesStart), /permissionsAllowedCount: '已允许 \{count\} 项'/)
  for (const [key, label] of [['permissionEdit', '修改文件'], ['permissionManage', '重命名和删除'], ['permissionNewConversation', '新建对话'], ['permissionChat', '在共享对话中发言'], ['permissionChangeModel', '切换模型'], ['permissionReasoning', '查看思考过程']]) {
    assert.match(source.slice(zhStart, stylesStart), new RegExp(`${key}: '${label}'`))
  }
})

test('every style key the panel spreads is defined', () => {
  const used = new Set([...code.matchAll(/\bstyles\.([A-Za-z][A-Za-z0-9]*)/g)].map(match => match[1]))
  const missing = [...used].filter(key => !styleKeys.has(key))
  assert.deepEqual(missing, [], `missing styles: ${missing.join(', ')}`)
})

test('room refreshes use the host invitation instead of a stale page cache', () => {
  const upsertStart = source.indexOf('upsertHosted(share) {')
  const upsertEnd = source.indexOf('upsertJoined(', upsertStart)
  const upsert = source.slice(upsertStart, upsertEnd)
  assert.match(code, /function liveInvite\(share\)\s*\{\s*return share\?\.invite \?\? null\s*\}/)
  assert.match(upsert, /\.\.\.share/)
  assert.doesNotMatch(upsert, /invite:\s*_/)
  assert.doesNotMatch(code, /inviteByShare/)
})

test('invitation hints do not promise a lifetime that older hosts may not support', () => {
  const english = source.slice(enStart, zhStart)
  const chinese = source.slice(zhStart, stylesStart)
  assert.match(english, /ipv6InviteHint: 'The host must approve each new device\./)
  assert.match(chinese, /ipv6InviteHint: '每台新设备均需主人批准。/)
  assert.doesNotMatch(english, /(?:ipv6InviteHint|inviteReusable): '[^']*(?:stays valid|long-term)/i)
  assert.doesNotMatch(chinese, /(?:ipv6InviteHint|inviteReusable): '[^']*(?:长期有效|长期可用)/)
})
