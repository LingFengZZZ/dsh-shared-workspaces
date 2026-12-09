import { mkdir, copyFile, readFile, writeFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { installedModules, stagePayload } from './payload.mjs'

// Optional out-of-band build: the plugin bundle already carries this payload, so the zip is only
// for handing the patch to a machine before the plugin is installed. Same staging code, one
// implementation.
const root = fileURLToPath(new URL('../../../', import.meta.url))
const version = JSON.parse(await readFile(join(installedModules(), '..', '..', 'package.json'), 'utf8')).version
const dest = join(root, 'build', `core-patch-${version}`)

await rm(dest, { recursive: true, force: true })
await mkdir(dest, { recursive: true })
const manifest = await stagePayload(dest)
await copyFile(fileURLToPath(new URL('./install-core-patch.ps1', import.meta.url)), join(dest, 'install-core-patch.ps1'))
await copyFile(fileURLToPath(new URL('./README.md', import.meta.url)), join(dest, 'README.md'))

const archive = join(root, 'build', `core-patch-${version}.zip`)
await rm(archive, { force: true })
execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  `Compress-Archive -Path '${dest.replace(/'/g, "''")}\\*' -DestinationPath '${archive.replace(/'/g, "''")}' -Force`],
{ stdio: 'inherit' })

const digest = createHash('sha256').update(await readFile(archive)).digest('hex')
await writeFile(`${archive}.sha256`, `${digest}  core-patch-${version}.zip\n`)
console.log(`core patch ${version}: ${manifest.files.length} files, ${archive}`)
console.log(`sha256 ${digest}`)
