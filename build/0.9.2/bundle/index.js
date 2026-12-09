import { createCollaboration } from './collaboration.mjs'
import { createSessions } from './sessions.mjs'
import { createPersistence } from './persistence.mjs'
import * as files from './workspace-files.mjs'
import { applyCorePatch, corePatchStatus, ensureCorePatch } from './core-patch.mjs'
import { debugLogPath } from './log-path.mjs'
import { readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { errorResponse, problem, readJson, supportsJson } from './transport.mjs'

export const inject = ['connection', 'webServer', 'workspaceRegistry', 'sessionController', 'tools', 'llm', 'agents', 'credentials']

const CONTROL_PATH = '/api/shared-workspaces/control'
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

export function apply(ctx) {
  const sessions = createSessions(ctx)
  const persistence = createPersistence(ctx.credentials)
  const service = createCollaboration({
    workspaces: ctx.workspaceRegistry, files, sessions, persistence,
    // Live assistant frames: the host sees every agent stream; the plugin keeps only the text of
    // shared conversations and hands it to the peer.
    subscribeAgentStream: handler => {
      if (typeof ctx.on !== 'function') return () => {}
      try { return ctx.on('agent/assistant-stream', handler, { global: true }) } catch { return () => {} }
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
  // Installing the core patch is not a button: this bundle carries it, so every start makes the
  // machine consistent on its own. A wrong DSH version or an unwritable install changes nothing
  // and is reported, rather than half-applied behind the user's back.
  let bootPatch = { state: 'pending' }
  void ensureCorePatch().then(result => {
    bootPatch = result
    if (result.state === 'installed') {
      console.info(`[shared-workspaces] core patch installed: ${result.installed}/${result.total}; restart DSH to load it`)
    } else if (result.state === 'failed' || result.state === 'skipped') {
      console.warn(`[shared-workspaces] core patch not installed: ${result.state}${result.reason ? ` (${result.reason})` : ''}${result.error ? ` ${result.error}` : ''}`)
    }
  }).catch(error => {
    bootPatch = { state: 'failed', error: error?.message ?? String(error) }
  })

  // Everything the panel needs to answer "what exactly is running here?" without touching state.
  async function diagnose() {
    const bundle = dirname(fileURLToPath(import.meta.url))
    const manifest = (() => {
      try { return JSON.parse(readFileSync(join(bundle, 'package.json'), 'utf8')) } catch { return {} }
    })()
    const [patch] = await Promise.all([corePatchStatus()])
    const file = debugLogPath()
    let log = { path: file, bytes: null, modifiedAt: null, tail: [] }
    try {
      const info = statSync(file)
      let text = ''
      try { text = readFileSync(file, 'utf8').slice(-8000) } catch { /* unreadable log is not fatal */ }
      log = { path: file, bytes: info.size, modifiedAt: info.mtimeMs,
        tail: text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(-5) }
    } catch { /* no log yet */ }
    return {
      plugin: { version: typeof manifest.version === 'string' ? manifest.version : null, path: bundle },
      environment: { platform: process.platform, node: process.version },
      corePatch: { ...patch, auto: bootPatch },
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
        if (!LOOPBACK.has(req.socket.remoteAddress)) throw problem(403, 'The management page is local to this computer.')
        const admission = ctx.connection.admit({ headers: req.headers })
        if (admission.peer !== ctx.connection.browserPeer || admission.peer.principal.kind !== 'owner') {
          throw problem(admission.rejection ?? 403, 'An authenticated owner browser is required.')
        }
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
          const data = request?.action === 'installCorePatch'
            ? await applyCorePatch()
            : request?.action === 'diagnose'
              ? await diagnose()
              : await service.owner(request)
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
