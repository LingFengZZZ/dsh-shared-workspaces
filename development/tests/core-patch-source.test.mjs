import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeArtifact } from '../tools/core-patch/regenerate.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const tool = path.join(here, '..', 'tools', 'core-patch', 'regenerate.mjs')
const payload = await readFile(path.join(here, '..', 'src', 'package.json'), 'utf8')
  .then(json => JSON.parse(json).version)
  .then(version => path.join(here, '..', '..', 'build', version, 'bundle', 'core-patch'))

test('a regenerated bundle only differs from the packaged one in CSS hashes', () => {
  const built = 'const css$1=`.kM_51q_root{color:red}`;var map={"root":`kM_51q_root`}'
  const packaged = 'const css$1=`.zi2-rW_root{color:red}`;var map={"root":`zi2-rW_root`}'
  assert.notEqual(built, packaged)
  assert.equal(normalizeArtifact(built), normalizeArtifact(packaged))
})

test('normalising class hashes keeps real differences visible', () => {
  const left = 'const css$1=`.kM_51q_root{color:red}`'
  const right = 'const css$1=`.zi2-rW_root{color:blue}`'
  assert.notEqual(normalizeArtifact(left), normalizeArtifact(right))
  // Identifiers that merely contain an underscore are not class hashes.
  assert.equal(normalizeArtifact('const ModelSelect_module_css_default = 1'), 'const ModelSelect_module_css_default = 1')
  assert.equal(normalizeArtifact('const map={"root":`_9oURPW_root`}'), 'const map={"root":`CLS_root`}')
})

test('the regeneration tool refuses to build from an unpatched tree', async () => {
  const source = await readFile(tool, 'utf8')
  assert.match(source, /apply', '--reverse', '--check'/, '源码树必须先确认是「基线 + source.diff」')
  assert.match(source, /--write/, '写回要显式开启')
  assert.match(source, /process\.exitCode = 1/, '内容不同必须让调用方失败')
})

test('the packaged payload still matches its manifest', async () => {
  let files
  try {
    files = await readFile(path.join(payload, 'manifest.json'), 'utf8').then(json => JSON.parse(json).files)
  } catch {
    return // 构建目录只在打好的产物里存在，源码树里没有就跳过
  }
  for (const file of files) {
    const bytes = await readFile(path.join(payload, 'files', file.package, file.path))
    assert.equal(bytes.length, file.bytes, `${file.package}/${file.path} 字节数与清单不符`)
  }
  const manifests = await readdir(path.join(payload, 'files'))
  assert.ok(manifests.length > 0)
})
