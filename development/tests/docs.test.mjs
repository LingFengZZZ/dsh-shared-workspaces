import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Docs drift guard. The 0.8.26 streaming work shipped while both READMEs still told users the
// opposite ("no token streaming, answers appear whole"), and nothing failed. Version numbers have
// the same problem: they are written by hand in five places. Both classes of drift are pinned here
// so the next capability change cannot land without touching the text that describes it.
const read = name => readFile(new URL(name, import.meta.url), 'utf8')
const [manifest, client, srcReadme, readme, releases, handoff] = await Promise.all([
  read('../src/package.json'),
  read('../src/client.js'),
  read('../src/README.md'),
  read('../../readme.md'),
  read('../../发行版本.md'),
  read('../../CONTRIBUTING.md')
])
const version = JSON.parse(manifest).version

test('every version string agrees with the manifest', () => {
  const declared = [
    ['client.js PLUGIN_VERSION', /PLUGIN_VERSION = '([^']+)'/.exec(client)?.[1]],
    ['src/README.md title', /^# 共享工作区 · (0\.\d+\.\d+)$/m.exec(srcReadme)?.[1]],
    ['readme.md 当前发布', /当前发布：\*\*(0\.\d+\.\d+)\*\*/.exec(readme)?.[1]],
    ['发行版本.md 首条', /^## (0\.\d+\.\d+)$/m.exec(releases)?.[1]],
    ['CONTRIBUTING.md 当前状态', /^## 当前状态 · (0\.\d+\.\d+)/m.exec(handoff)?.[1]]
  ]
  for (const [label, value] of declared) {
    assert.equal(value, version, `${label} says ${value}, manifest says ${version}`)
  }
})

test('released version has its own section in 发行版本.md', () => {
  assert.ok(new RegExp(`^## ${version.replace(/\./g, '\\.')}$`, 'm').test(releases), `missing ## ${version}`)
})

test('docs never deny a capability the source implements', () => {
  const stale = ['不提供逐字流式输出', '回答在生成完成后整体出现', 'no token-level streaming']
  const streamingShips = /streamFrames\s*=/.test(client)
  assert.ok(streamingShips, 'client.js lost streamFrames; fix this guard together with the docs')
  for (const phrase of stale) {
    for (const [file, text] of [['readme.md', readme], ['src/README.md', srcReadme]]) {
      assert.ok(!text.includes(phrase), `${file} still denies streaming: ${phrase}`)
    }
  }
})

test('readme documents the streaming caveat it now ships with', () => {
  for (const phrase of ['逐字流式', '环境自检', '核心补丁']) {
    assert.ok(readme.includes(phrase), `readme.md lost the “${phrase}” section`)
  }
})

// 核心补丁.md carries the payload's file table by hand — package, path, bytes, SHA-256. A patch
// rebuild changes those hashes, and a stale table is worse than no table: it tells people their
// install is corrupt when it is not. Compare it against the newest staged manifest on disk, which
// is order-independent (before a build the previous version's identical payload is used).
const root = fileURLToPath(new URL('../../', import.meta.url))
async function newestManifest() {
  const dirs = (await readdir(join(root, 'build'), { withFileTypes: true }))
    .filter(entry => entry.isDirectory() && /^\d+\.\d+\.\d+$/.test(entry.name))
    .map(entry => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .reverse()
  for (const name of dirs) {
    const path = join(root, 'build', name, 'bundle', 'core-patch', 'manifest.json')
    try {
      return JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
  }
  return null
}

test('核心补丁.md file table matches the staged payload', async () => {
  const patchDoc = await read('../../核心补丁.md')
  assert.ok(readme.includes('[核心补丁.md](核心补丁.md)'), 'readme.md must link 核心补丁.md')
  const rows = [...patchDoc.matchAll(/^\| `([^`]+)` \| `([^`]+)` \| (\d+) \| `([0-9a-f]{64})` \|$/gm)]
    .map(([, pkg, path, bytes, sha256]) => ({ package: pkg, path, bytes: Number(bytes), sha256 }))
  assert.ok(rows.length >= 5, `核心补丁.md lists only ${rows.length} files`)

  const staged = await newestManifest()
  if (!staged) return // no build on this machine; the shape checks above still ran
  const doc = rows.map(row => `${row.package}/${row.path}/${row.bytes}/${row.sha256}`).sort()
  const real = staged.files.map(file => `${file.package}/${file.path}/${file.bytes}/${file.sha256}`).sort()
  assert.deepEqual(doc, real, '核心补丁.md hashes drifted from bundle/core-patch/manifest.json')
})

// DSH reads the plugin icon from `exports["./icon"]`: SVG, PNG, JPEG or WebP, at most 256 KiB,
// inside the package. A wrong path or an oversized file fails silently into the default artwork,
// so both are checked here instead of being noticed as "the icon just doesn't show".
test('the exported plugin icon exists, is a real image and fits the size limit', async () => {
  const pkg = JSON.parse(manifest)
  const iconPath = pkg.exports?.['./icon']
  assert.ok(typeof iconPath === 'string', 'package.json must export ./icon')
  assert.ok(pkg.files.includes(iconPath.replace('./', '')), `${iconPath} must be listed in files`)
  const file = new URL(`../src/${iconPath.replace('./', '')}`, import.meta.url)
  const info = await stat(file)
  assert.ok(info.isFile(), 'icon must be a regular file, not a link')
  assert.ok(info.size <= 256 * 1024, `icon is ${info.size} bytes, the limit is 262144`)
  const head = (await readFile(file)).subarray(0, 12)
  const signature = head.toString('hex')
  assert.ok(
    signature.startsWith('89504e47') // PNG
    || signature.startsWith('ffd8ff') // JPEG
    || signature.startsWith('52494646') // RIFF/WEBP
    || /^3c/.test(signature), // '<' — SVG is text
    `unrecognised image bytes: ${signature}`,
  )
})
