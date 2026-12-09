import { readFile, stat } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

// The core patch payload is staged into build/<version>/bundle at build time and is not kept in
// development/src, so publishing from source produces a package without it (17 files, 68 kB) while
// the release tgz has it (28 files). Publish the built bundle so both artifacts carry the same files.
const root = fileURLToPath(new URL('../../../', import.meta.url))
const { name, version } = JSON.parse(await readFile(join(root, 'development', 'src', 'package.json'), 'utf8'))
const dir = join(root, 'build', version, 'bundle')
for (const required of ['client.js', 'package.json', join('core-patch', 'manifest.json')]) {
  await stat(join(dir, required))
}

const passthrough = process.argv.slice(2)
console.log(`Publishing ${name}@${version} from ${dir}${passthrough.length ? ` (${passthrough.join(' ')})` : ''}`)

// Node 24 refuses to spawn a .cmd without a shell, so drive npm's CLI script with the current
// interpreter instead of shelling out. Falls back to the shell form on other layouts.
const cli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js')
const args = ['publish', '--access', 'public', ...passthrough]
const [command, argv, extra] = await stat(cli).then(
  () => [process.execPath, [cli, ...args], {}],
  () => [process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { shell: process.platform === 'win32' }]
)
execFileSync(command, argv, { cwd: dir, stdio: 'inherit', ...extra })
