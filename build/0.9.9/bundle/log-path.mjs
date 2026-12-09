import { homedir } from 'node:os'
import { join } from 'node:path'

// One definition of where the debug log lives: DSH resolves its home as configured path, then
// $DSH_HOME, then ~/.dsh. The desktop app leaves the variable unset, so a bare process.cwd()
// fallback would write into the installation folder.
export function debugLogPath() {
  const configured = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME.trim()
    : ''
  return join(configured || join(homedir(), '.dsh'), 'shared-workspaces-debug.log')
}
