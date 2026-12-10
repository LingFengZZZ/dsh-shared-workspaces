import { mkdir, mkdtemp, copyFile, readdir, readFile, stat, writeFile, rename, rm, lstat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { stagePayload, stageSources } from '../core-patch/payload.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const src = join(root, 'development', 'src')
const manifest = JSON.parse(await readFile(join(src, 'package.json'), 'utf8'))
if (manifest.name !== 'dsh-shared-workspaces' || !/^0\.\d+\.\d+$/.test(manifest.version)) throw new Error('Invalid manifest')
const dest = join(root, 'build', manifest.version)
const runtime = await readdir(src)
const files = [...runtime.filter(name => name.endsWith('.mjs')), 'index.js', 'client.js', 'package.json', 'cordis.patch.yml', 'README.md', 'LICENSE', 'icon.png', 'locale/en.json', 'locale/zh.json']
for (const file of files) {
  if (!(await stat(join(src, file))).isFile()) throw new Error(`Missing file: ${file}`)
  if (file.endsWith('.js') || file.endsWith('.mjs')) execFileSync(process.execPath, ['--check', join(src, file)], { stdio: 'inherit', env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
  if (file.startsWith('locale/')) {
    const { meta } = JSON.parse(await readFile(join(src, file), 'utf8'))
    if (!meta?.title || !meta?.description) throw new Error(`Missing bundle metadata: ${file}`)
  }
}
await mkdir(join(root, 'build'), { recursive: true })
try {
  await lstat(dest)
  throw new Error(`Build already exists: ${dest}`)
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
const stage = await mkdtemp(join(root, 'build', '.stage-'))
const archiveName = `${manifest.name}-${manifest.version}.tgz`
try {
  await mkdir(join(stage, 'bundle', 'locale'), { recursive: true })
  for (const file of files) await copyFile(join(src, file), join(stage, 'bundle', file))
  // The patch documentation travels with the package: its file table is the only offline way to
  // verify an install by hand, and the manifest alone does not explain what was patched. The
  // bundled name stays ASCII: Windows tar encodes a CJK file name into the archive as mojibake,
  // so the file arrives unreadable on the other machine.
  await copyFile(join(root, '核心补丁.md'), join(stage, 'bundle', 'CORE-PATCH.md'))
  // The acceptance checklist travels too: the second machine may only ever get this package.
  // It is kept out of the repository (local checklist), so it lives in the uncommitted folder.
  await copyFile(join(root, '不上传的文件夹', '验收清单.md'), join(stage, 'bundle', 'ACCEPTANCE.md'))
  // One download carries both halves: the plugin and the core patch its target machine needs.
  const payloadDir = join(stage, 'bundle', 'core-patch')
  await stagePayload(payloadDir)
  // Same payload, plus the source it was built from: the compiled files stay checkable.
  const sources = await stageSources(payloadDir)
  console.log(sources.staged ? `Staged patch sources: ${sources.files} files, ${sources.diffBytes} bytes of diff` : `Patch sources skipped: ${sources.reason}`)
  const archive = join(stage, archiveName)
  execFileSync('tar.exe', ['-czf', archive, '-C', stage, 'bundle'], { stdio: 'inherit' })
  const digest = createHash('sha256').update(await readFile(archive)).digest('hex')
  await writeFile(join(stage, 'SHA256SUMS.txt'), `${digest}  ${archiveName}\n`, { flag: 'wx' })
  await rename(stage, dest)
} finally {
  await rm(stage, { recursive: true, force: true })
}
console.log(`Built ${join(dest, archiveName)}`)
