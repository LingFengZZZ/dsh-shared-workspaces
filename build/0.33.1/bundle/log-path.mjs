import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

// One definition of where the debug log lives: DSH resolves its home as configured path, then
// $DSH_HOME, then ~/.dsh. The desktop app leaves the variable unset, so a bare process.cwd()
// fallback would write into the installation folder.
// A web host may run in a container whose home is read-only, so the system temp directory is the
// last resort — a log nobody can write is worse than a log in an odd place.
export function debugLogCandidates() {
  const configured = typeof process.env.DSH_HOME === 'string' && process.env.DSH_HOME.trim() !== ''
    ? process.env.DSH_HOME.trim()
    : ''
  const candidates = [
    join(configured || join(homedir(), '.dsh'), 'shared-workspaces-debug.log'),
    join(tmpdir(), 'dsh-shared-workspaces', 'shared-workspaces-debug.log'),
  ]
  return [...new Set(candidates)]
}

export function debugLogPath() {
  return debugLogCandidates()[0]
}

// What the last write actually did. A web host has no terminal in front of it, so "logging failed"
// has to become visible in the panel instead of disappearing into a caught exception.
const state = { path: debugLogPath(), error: null, written: 0, fallback: false }

export function logState() {
  return { ...state }
}

export function noteLogWrite(path, bytes) {
  state.path = path
  state.error = null
  state.fallback = path !== debugLogPath()
  state.written += bytes
}

export function noteLogFailure(error) {
  state.error = error?.message ?? String(error)
}
