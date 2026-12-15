import { createCollaboration } from './collaboration.mjs'
import { createSessions } from './sessions.mjs'
import { createPersistence } from './persistence.mjs'
import * as files from './workspace-files.mjs'
import { applyCorePatch, corePatchStatus } from './core-patch.mjs'
import { debugLogPath, logState } from './log-path.mjs'
import { readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { errorResponse, problem, readJson, supportsJson } from './transport.mjs'

export const inject = ['connection', 'webServer', 'workspaceRegistry', 'sessionController', 'tools', 'llm', 'agents', 'credentials']

const CONTROL_PATH = '/api/shared-workspaces/control'
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

/**
 * Decide whether one management request may run. A loopback request still needs the owner session,
 * and a remote browser is allowed only when DSH itself admits it as that same owner — that is what
 * makes the panel usable from a phone without handing the API to anyone who can reach the port.
 * @param input - request origin and the admission result DSH produced for it.
 * @returns ok, or the status and message to answer with.
 */
export function managementAllowed({ loopback, peer, browserPeer, rejection }) {
  const owner = peer !== undefined && peer === browserPeer && peer.principal?.kind === 'owner'
  if (!owner) {
    return { ok: false, status: rejection ?? 403, message: 'An authenticated owner browser is required.' }
  }
  return { ok: true, remote: loopback !== true }
}

export function apply(ctx) {
  const sessions = createSessions(ctx)
  const persistence = createPersistence(ctx.credentials)
  const service = createCollaboration({
    workspaces: ctx.workspaceRegistry, files, sessions, persistence,
    // Live assistant frames: the host sees every agent stream; the plugin keeps only the text of
    // shared conversations and hands it to the peer.
    subscribeAgentStream: handler => {
      if (typeof ctx.on !== 'function') return () => {}
      // Ask for the plain subscription first. The third options argument is not honoured by every
      // event bus build, and a rejected one used to leave streaming silently switched off.
      try {
        const off = ctx.on('agent/assistant-stream', handler)
        return typeof off === 'function' ? off : () => {}
      } catch {
        try {
          const off = ctx.on('agent/assistant-stream', handler, { global: true })
          return typeof off === 'function' ? off : () => {}
        } catch { return () => {} }
      }
    },
  })
  ctx.effect(() => async () => {
    // Unloading must always release the per-session tool masks and the tool guard, even when the
    // listener cannot shut down cleanly. Bound the wait so a stuck socket cannot hang DSH exit.
    const shared = (() => { try { return service.sharedSessionIds?.() ?? [] } catch { return [] } })()
    try {
      await Promise.race([
        service.close(),
        new Promise(resolve => setTimeout(resolve, 5000)),
      ])
    } catch (error) {
      console.warn('[shared-workspaces] collaboration shutdown failed:', error?.message ?? error)
    } finally {
      sessions.close(shared)
    }
  })
  // Everything the panel needs to answer "what exactly is running here?" without touching state.
  /**
   * Last lines of the debug log, for a browser that cannot open a file on the host machine.
   * @returns the resolved path, total size, and the tail lines (oldest first).
   */
  async function readLogTail() {
    const state = logState()
    const file = state.path || debugLogPath()
    try {
      const info = statSync(file)
      let text = ''
      try { text = readFileSync(file, 'utf8').slice(-64000) } catch { /* unreadable is not fatal */ }
      return { path: file, bytes: info.size, state, lines: text.split(/\r?\n/).filter(Boolean).slice(-200) }
    } catch (error) {
      return { path: file, bytes: null, state, lines: [], error: error?.message ?? String(error) }
    }
  }

  async function diagnose() {
    const bundle = dirname(fileURLToPath(import.meta.url))
    const manifest = (() => {
      try { return JSON.parse(readFileSync(join(bundle, 'package.json'), 'utf8')) } catch { return {} }
    })()
    const [patch] = await Promise.all([corePatchStatus()])
    const file = logState().path || debugLogPath()
    let log = { path: file, bytes: null, modifiedAt: null, tail: [], state: logState() }
    try {
      const info = statSync(file)
      let text = ''
      try { text = readFileSync(file, 'utf8').slice(-8000) } catch { /* unreadable log is not fatal */ }
      log = { path: file, bytes: info.size, modifiedAt: info.mtimeMs,
        tail: text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(-5) }
    } catch { /* no log yet */ }
    return {
      plugin: { version: typeof manifest.version === 'string' ? manifest.version : null, path: bundle },
      environment: { platform: process.platform, node: process.version, desktop: typeof process.versions.electron === 'string' },
      corePatch: patch,
      runtime: (() => { try { return service.diagnostics() } catch { return null } })(),
      log,
    }
  }

  let active = 0
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CONTROL_PATH,
    async handler(req, res) {
      let status = 200
      let body
      try {
        const admission = ctx.connection.admit({ headers: req.headers })
        const remote = !LOOPBACK.has(req.socket.remoteAddress)
        const allowed = managementAllowed({
          loopback: LOOPBACK.has(req.socket.remoteAddress),
          peer: admission.peer,
          browserPeer: ctx.connection.browserPeer,
          rejection: admission.rejection,
        })
        if (!allowed.ok) throw problem(allowed.status, allowed.message)
        if (req.method !== 'POST') throw problem(405, 'POST required.')
        // The DSH admission above checks Host and Origin. Some desktop WebViews
        // omit Fetch Metadata, so only enforce the site constraint when supplied.
        const fetchSite = req.headers['sec-fetch-site']
        if (req.headers['x-dsh-shared-workspaces'] !== '1'
            || (fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none')) {
          throw problem(403, 'Send this operation from the DSH management page.')
        }
        if (!supportsJson(req.headers['content-type'])) throw problem(415, 'JSON required.')
        if (active >= 8) throw problem(429, 'Too many management requests.')
        active++
        try {
          const request = await readJson(req, req.headers['content-length'])
          // The core patch travels inside this bundle, so installing it is a management action of
          // the plugin rather than a second download.
          // A typed directory wins over discovery; both paths are validated against the DSH
          // markers inside core-patch.mjs, so a wrong folder can never be written to.
          const typedRoot = typeof request?.root === 'string' && request.root.trim().length > 0 && request.root.length <= 500
            ? request.root.trim()
            : undefined
          const data = request?.action === 'installCorePatch'
            ? await applyCorePatch({ root: typedRoot })
            : request?.action === 'corePatchStatus'
              // Read-only: the panel decides whether the install button is even enabled.
              ? await corePatchStatus({ root: typedRoot })
              : request?.action === 'readLog'
                // Web users have no terminal on the host, so the tail has to come to the page.
                ? await readLogTail()
                : request?.action === 'diagnose'
              ? await diagnose()
              : await service.owner(request)
          if (request?.action === 'state' && data && typeof data === 'object') data.remote = remote
          body = { ok: true, data }
        } finally {
          active--
        }
      } catch (error) {
        ;({ status, body } = errorResponse(error))
      }
      if (!res.destroyed) res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(JSON.stringify(body))
    },
  }))
}
