import { execFile } from 'node:child_process'
import { createHash, X509Certificate } from 'node:crypto'
import { createServer, request } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import { connect as connectTls } from 'node:tls'
import { isIPv4, isIPv6 } from 'node:net'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { gzip, gunzip } from 'node:zlib'
import { createOverlayIdentity } from './overlay-identity.mjs'

export const DEFAULT_PORT = 47821
const PATH = '/v1/collaboration'
const STREAM_PATH = '/v1/collaboration/stream'
// Large attachments and text files expand under Base64/JSON escaping. File transfers themselves
// stay chunked; this is only the outer envelope of one collaboration request or response.
const JSON_LIMIT = 64 * 1024 * 1024
// An incomplete TLS handshake has no HTTP-level inactivity timer, so each raw socket gets its own
// deadline; otherwise a handful of silent connects can hold every connection slot.
const HANDSHAKE_TIMEOUT_MS = 10_000
const CALL_TIMEOUT_MS = 30_000
// A prompt can carry up to 32 MiB of decoded pictures, which becomes a much larger JSON envelope.
// Small calls keep the 30-second deadline; larger requests get extra time to traverse a slow link.
export function callTimeoutMs(byteLength) {
  const extraMiB = Math.max(0, Math.ceil(byteLength / (1024 * 1024)) - 1)
  return CALL_TIMEOUT_MS + extraMiB * 4_000
}
const STREAM_RESPONSE_TIMEOUT_MS = 15_000
const STREAM_LIMIT = 8
const STREAM_SOFT_LIMIT = 4 * 1024 * 1024
const STREAM_HARD_LIMIT = 16 * 1024 * 1024
const STREAM_DRAIN_TIMEOUT_MS = 20_000
const STREAM_BATCH_WINDOW_MS = 40
const STREAM_BATCH_MAX_EVENTS = 8
const exec = promisify(execFile)
const compress = promisify(gzip)
const decompress = promisify(gunzip)
const COMPRESS_MIN_BYTES = 1024

export function problem(status, message) {
  return Object.assign(new Error(message), { status })
}

export function errorResponse(error) {
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
    ? error.status : 500
  return { status, body: { ok: false, error: status === 500 ? 'Shared workspace operation failed.' : error.message } }
}

export function isTailAddress(value) {
  if (!isIPv4(value)) return false
  const [a, b] = value.split('.').map(Number)
  return a === 100 && b >= 64 && b <= 127
}

export function isOverlayAddress(value) {
  if (!isIPv4(value)) return false
  const [a, b] = value.split('.').map(Number)
  return isTailAddress(value) || a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)
}

/**
 * Why an IPv6 literal cannot be dialled from another computer, or null when it can.
 * @param value - candidate literal.
 * @returns 'not-ipv6' | 'loopback' | 'unspecified' | 'ipv4-mapped' | 'link-local' | 'unique-local'
 *   | 'multicast' | 'not-global', or null for a global unicast address.
 */
export function ipv6ScopeReason(value) {
  if (typeof value !== 'string' || !isIPv6(value)) return 'not-ipv6'
  const literal = value.toLowerCase()
  if (literal === '::1') return 'loopback'
  if (literal === '::') return 'unspecified'
  if (literal.startsWith('::ffff:')) return 'ipv4-mapped'
  if (literal.startsWith('fe80')) return 'link-local'
  if (literal.startsWith('fc') || literal.startsWith('fd')) return 'unique-local'
  const head = Number.parseInt(literal.split(':')[0] || '0', 16)
  if (!Number.isFinite(head)) return 'not-global'
  if ((head & 0xff00) === 0xff00) return 'multicast'
  return (head & 0xe000) === 0x2000 ? null : 'not-global'
}

/**
 * A publicly routable IPv6 literal. `::1` counts because it is loopback: it can only ever be
 * reached from this machine, which is exactly what the end-to-end tests use.
 * @param value - candidate literal from an invite or a listener form.
 * @returns whether it is a global unicast (or loopback) IPv6 address.
 */
export function isPublicIpv6(value) {
  if (typeof value !== 'string' || !isIPv6(value)) return false
  return value.toLowerCase() === '::1' || ipv6ScopeReason(value) === null
}

/**
 * Read Windows' own verdict on each IPv6 literal: a privacy ("temporary") address is regenerated
 * periodically, so an invitation built on it dies on its own. SuffixOrigin 4 means the suffix was
 * randomised; 5 means it came from the interface's link-layer address and stays put.
 * @param text - `ConvertTo-Json` output of Get-NetIPAddress rows.
 * @returns literal → true for temporary addresses.
 */
export function ipv6TemporaryFromNetIpAddress(text) {
  const rows = (() => {
    try {
      return JSON.parse(text || '[]')
    } catch {
      return []
    }
  })()
  const origins = new Map()
  for (const row of Array.isArray(rows) ? rows : [rows]) {
    if (!row || typeof row.IPAddress !== 'string') continue
    const address = row.IPAddress.split('%')[0].trim().toLowerCase()
    if (!address) continue
    // A literal is temporary only when every row that mentions it says so.
    const temporary = Number(row.SuffixOrigin) === 4
    origins.set(address, origins.has(address) ? origins.get(address) && temporary : temporary)
  }
  return origins
}

/** Ask Windows which of this machine's IPv6 literals are temporary. Missing tooling yields none. */
let ipv6OriginCache = { at: 0, value: new Map() }

export async function windowsIpv6Origins() {
  if (process.platform !== 'win32') return new Map()
  // Spawning PowerShell costs roughly half a second; the panel asks whenever it opens the picker.
  if (Date.now() - ipv6OriginCache.at < 10_000) return ipv6OriginCache.value
  try {
    const { stdout } = await exec('powershell', ['-NoProfile', '-Command',
      'Get-NetIPAddress -AddressFamily IPv6 -ErrorAction SilentlyContinue | Select-Object IPAddress,SuffixOrigin | ConvertTo-Json -Compress'])
    ipv6OriginCache = { at: Date.now(), value: ipv6TemporaryFromNetIpAddress(stdout) }
    return ipv6OriginCache.value
  } catch {
    // No PowerShell or no cmdlet: the picker simply shows no marker rather than guessing.
    return new Map()
  }
}

/** One spelling for the same IPv6 address: Node compresses and lowercases, the user may not. */
export function normalizeAddress(value) {
  if (typeof value !== 'string') return ''
  if (!isIPv6(value)) return value
  try {
    // URL.hostname keeps the brackets around an IPv6 literal; the address itself does not have them.
    return new URL(`http://[${value}]/`).hostname.replace(/^\[|\]$/g, '').toLowerCase()
  } catch {
    return value.toLowerCase()
  }
}

/** Whether an address belongs to the named collaboration mode. */
export function addressForMode(mode, value) {
  if (mode === 'ipv6') return isPublicIpv6(value)
  return mode === 'overlay' ? isOverlayAddress(value) : mode === 'tailscale' && isTailAddress(value)
}

export function overlayInterfaces(rows, interfaces) {
  return rows.flatMap(({ Name: name, InterfaceDescription: description, HardwareInterface: hardware }) => {
    if (hardware !== false || typeof name !== 'string') return []
    const label = `${name} ${description ?? ''}`
    if (/loopback|tailscale/i.test(label) || !Object.hasOwn(interfaces, name)) return []
    const kind = /astral|asgame/i.test(label) ? 'astral' : /mctier/i.test(label) ? 'mctier' : /easy\s*tier|\bet_\d+_/i.test(label) ? 'easytier' : 'virtual'
    return interfaces[name].filter(item => !item.internal && isOverlayAddress(item.address))
      .map(({ address }) => ({ name, address, kind }))
  }).sort((a, b) => a.name.localeCompare(b.name) || a.address.localeCompare(b.address))
}

export async function listOverlayInterfaces() {
  if (process.platform !== 'win32') throw problem(503, 'Virtual networking needs a Windows host. Use NAT traversal or IPv6 direct on this machine.')
  try {
    const exe = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    const command = '[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); $items = @(Get-NetAdapter -ErrorAction Stop | Where-Object Status -eq Up | Select-Object Name,InterfaceDescription,HardwareInterface); ConvertTo-Json -InputObject $items -Compress'
    const { stdout } = await exec(exe, ['-NoProfile', '-NonInteractive', '-Command', command], { windowsHide: true, timeout: 5500, maxBuffer: 128 * 1024 })
    return overlayInterfaces(JSON.parse(stdout), networkInterfaces())
  } catch {
    throw problem(503, 'Could not list Windows virtual network adapters.')
  }
}

export function validPort(port) {
  return Number.isInteger(port) && port >= 1024 && port <= 65535
}

export async function tailAddress() {
  if (process.platform !== 'win32') throw problem(503, 'Shared workspaces require Windows.')
  const roots = [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
  const paths = new Set(roots.filter(Boolean).map(root => join(root, 'Tailscale', 'tailscale.exe')))
  let address
  for (const path of paths) {
    try {
      const { stdout } = await exec(path, ['ip', '-4'], { windowsHide: true, timeout: 3500, maxBuffer: 4096 })
      address = stdout.trim()
      break
    } catch (error) {
      if (error.code !== 'ENOENT') throw problem(503, 'Start Tailscale and sign in on this computer first.')
    }
  }
  if (!address) throw problem(503, 'Install the official Tailscale Windows client and sign in first.')
  const assigned = Object.values(networkInterfaces()).flat().some(interfaceAddress => interfaceAddress?.address === address)
  if (!isTailAddress(address) || !assigned) throw problem(503, 'No active Tailscale IPv4 interface was found.')
  return address
}

export function supportsJson(type) {
  return typeof type === 'string' && type.split(';', 1)[0].trim().toLowerCase() === 'application/json'
}

async function readBody(stream, sizeHeader, side = 'request') {
  const tooLarge = side === 'response' ? 'Response too large.' : 'Request too large.'
  if (sizeHeader != null && Number(sizeHeader) > JSON_LIMIT) throw problem(413, tooLarge)
  if (!stream) throw problem(400, 'Missing request body.')
  const buffers = []
  let size = 0
  for await (const piece of stream) {
    size += piece.length
    if (size > JSON_LIMIT) throw problem(413, tooLarge)
    buffers.push(Buffer.from(piece))
  }
  return Buffer.concat(buffers, size)
}

function parseJson(bytes) {
  try {
    const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Expected an object')
    return result
  } catch {
    throw problem(400, 'Invalid JSON request.')
  }
}

export async function readJson(stream, sizeHeader, encoding, side = 'request') {
  let bytes = await readBody(stream, sizeHeader, side)
  if (encoding === 'gzip') {
    try {
      bytes = await decompress(bytes, { maxOutputLength: JSON_LIMIT })
    } catch (error) {
      if (error.code === 'ERR_BUFFER_TOO_LARGE') throw problem(413, 'Response too large.')
      throw problem(502, 'Invalid compressed response.')
    }
  }
  return parseJson(bytes)
}

const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers })
}

/** One SSE record carrying the complete frame JSON. Event type mirrors frame.type for debugging. */
export function formatSseFrame(frame) {
  const type = typeof frame?.type === 'string' && /^[A-Za-z0-9_/-]+$/.test(frame.type) ? frame.type : 'message'
  const id = frame?.id === undefined || frame?.id === null ? '' : `id: ${String(frame.id).replace(/[\r\n]/g, '')}\n`
  return `${id}event: ${type}\ndata: ${JSON.stringify(frame)}\n\n`
}

/** Parse one SSE block (without the trailing blank line) into the JSON frame it carried. */
export function parseSseBlock(block) {
  let event
  const data = []
  for (const raw of String(block).split(/\r?\n/)) {
    if (!raw || raw.startsWith(':')) continue
    const colon = raw.indexOf(':')
    const field = colon < 0 ? raw : raw.slice(0, colon)
    let value = colon < 0 ? '' : raw.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') data.push(value)
    else if (field === 'event') event = value
  }
  if (data.length === 0) return null
  try {
    const frame = JSON.parse(data.join('\n'))
    if (frame && typeof frame === 'object') return frame
  } catch { /* ignore malformed record */ }
  return event === 'heartbeat' ? { type: 'heartbeat' } : null
}

function waitForDrain(res, signal, timeoutMs = STREAM_DRAIN_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    if (res.destroyed) return reject(problem(499, 'Stream closed.'))
    let settled = false
    const finish = error => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      res.removeListener('drain', onDrain)
      signal?.removeEventListener('abort', onAbort)
      if (error) reject(error)
      else resolve()
    }
    const onDrain = () => finish()
    const onAbort = () => finish(problem(499, 'Stream closed.'))
    const timer = setTimeout(() => finish(problem(504, 'The stream stalled.')), timeoutMs)
    timer.unref?.()
    res.once('drain', onDrain)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export async function listen(address, port, dispatch, mode = 'tailscale', persistedIdentity, streamDispatch) {
  if (!['tailscale', 'overlay', 'ipv6'].includes(mode)) throw problem(400, 'Unknown connection mode.')
  if (!addressForMode(mode, address)) throw problem(400, 'Invalid listener address.')
  // A publicly reachable listener always terminates TLS here; Tailscale keeps its own transport
  // encryption and stays plain, which is what the earlier modes have always done.
  const identity = persistedIdentity ?? (mode === 'overlay' || mode === 'ipv6' ? createOverlayIdentity() : undefined)
  let active = 0
  let activeStreams = 0
  const options = { requestTimeout: 12000, headersTimeout: 8000, keepAliveTimeout: 1000, maxHeaderSize: 8192 }
  const streamHeaders = {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Content-Type-Options': 'nosniff',
  }
  const handleStream = async (req, res) => {
    if (activeStreams >= STREAM_LIMIT) {
      res.writeHead(429, { ...headers, Connection: 'close' }).end(JSON.stringify({ ok: false, error: 'Too many conversation streams.' }))
      return
    }
    activeStreams++
    let headersSent = false
    try {
      if (normalizeAddress(req.socket.localAddress) !== normalizeAddress(address)
          || !addressForMode(mode, mode === 'ipv6' ? normalizeAddress(req.socket.remoteAddress) : req.socket.remoteAddress)) {
        throw problem(403, 'Selected network address required.')
      }
      if (req.method !== 'POST') throw problem(404, 'Unknown route.')
      if (req.headers.origin || req.headers['x-dsh-collaboration'] !== '1') throw problem(403, 'Invalid collaboration client.')
      if (!supportsJson(req.headers['content-type'])) throw problem(415, 'JSON required.')
      if (typeof streamDispatch !== 'function') throw problem(404, 'Unknown route.')
      const input = await readJson(req, req.headers['content-length'])
      const controller = new AbortController()
      const close = () => controller.abort()
      res.on('close', close)
      req.on('aborted', close)
      // The handshake deadline remains for every socket; an established stream keeps itself alive
      // with heartbeats instead of being destroyed as an idle connection.
      req.socket.setTimeout(0)
      res.writeHead(200, streamHeaders)
      headersSent = true
      res.write(': connected\n\n')
      const bufferedBytes = () => Math.max(Number(res.writableLength) || 0, Number(res.socket?.writableLength) || 0)
      const writeFrame = async frame => {
        if (res.destroyed) throw problem(499, 'Stream closed.')
        if (bufferedBytes() > STREAM_SOFT_LIMIT) {
          // Draft text can be regenerated from the durable assistant message; control frames
          // (entries, resync, heartbeat, errors) must never be dropped at the soft watermark.
          if (frame?.type === 'stream') return true
          await waitForDrain(res, controller.signal)
        }
        if (res.destroyed) throw problem(499, 'Stream closed.')
        if (bufferedBytes() > STREAM_HARD_LIMIT) {
          res.end()
          throw problem(499, 'Stream closed.')
        }
        res.write(formatSseFrame(frame))
        return true
      }
      const frameBatch = input?.frameBatch === true
      let batch = []
      let batchTimer = null
      let writes = Promise.resolve()
      const enqueueWrite = frame => {
        const job = writes.then(() => writeFrame(frame))
        writes = job.catch(() => {})
        return job
      }
      const flushBatch = async () => {
        if (batchTimer) {
          clearTimeout(batchTimer)
          batchTimer = null
        }
        if (batch.length === 0) return true
        const events = batch.splice(0)
        return enqueueWrite({ type: 'batch', events })
      }
      const sendFrame = async frame => {
        if (frameBatch && frame?.type === 'stream') {
          batch.push(frame)
          if (batch.length >= STREAM_BATCH_MAX_EVENTS) return flushBatch()
          if (!batchTimer) {
            batchTimer = setTimeout(() => {
              batchTimer = null
              void flushBatch().catch(() => {})
            }, STREAM_BATCH_WINDOW_MS)
            batchTimer.unref?.()
          }
          return true
        }
        if (frameBatch) await flushBatch()
        return enqueueWrite(frame)
      }
      try {
        await streamDispatch(input, req.socket.remoteAddress, sendFrame, controller.signal)
      } catch (error) {
        if (!controller.signal.aborted && !res.destroyed) {
          const failure = errorResponse(error)
          try {
            res.write(formatSseFrame({ type: 'error', status: failure.status, message: failure.body.error }))
          } catch { /* the peer may have closed between the check and the write */ }
        }
      } finally {
        if (batchTimer) {
          clearTimeout(batchTimer)
          batchTimer = null
        }
        try { await flushBatch() } catch { /* the client may already be gone */ }
        res.removeListener('close', close)
        req.removeListener('aborted', close)
        if (!res.destroyed) res.end()
        if (req.socket && !req.socket.destroyed) req.socket.setTimeout(HANDSHAKE_TIMEOUT_MS, () => req.socket.destroy())
      }
    } catch (error) {
      if (headersSent) {
        if (!res.destroyed) res.end()
      } else if (!res.destroyed) {
        const failure = errorResponse(error)
        res.writeHead(failure.status, { ...headers, Connection: 'close' }).end(JSON.stringify(failure.body))
      }
    } finally {
      activeStreams--
    }
  }
  const handle = async (req, res) => {
    if (req.url === STREAM_PATH) return handleStream(req, res)
    if (active >= 16) {
      res.writeHead(429, { ...headers, Connection: 'close' }).end(JSON.stringify({ ok: false, error: 'Server busy.' }))
      return
    }
    active++
    let status = 200
    let body
    try {
      if (normalizeAddress(req.socket.localAddress) !== normalizeAddress(address) || !addressForMode(mode, mode === 'ipv6' ? normalizeAddress(req.socket.remoteAddress) : req.socket.remoteAddress)) throw problem(403, 'Selected network address required.')
      if (req.url !== PATH || req.method !== 'POST') throw problem(404, 'Unknown route.')
      if (req.headers.origin || req.headers['x-dsh-collaboration'] !== '1') throw problem(403, 'Invalid collaboration client.')
      if (!supportsJson(req.headers['content-type'])) throw problem(415, 'JSON required.')
      const input = await readJson(req, req.headers['content-length'])
      body = Buffer.from(JSON.stringify({ ok: true, data: await dispatch(input, req.socket.remoteAddress) }))
      if (body.length > JSON_LIMIT) throw problem(413, 'Response too large.')
      if (req.headers['accept-encoding'] === 'gzip' && body.length >= COMPRESS_MIN_BYTES) {
        const zipped = await compress(body)
        if (zipped.length < body.length) {
          if (!res.destroyed) res.writeHead(status, { ...headers, 'Content-Encoding': 'gzip', Connection: 'close' }).end(zipped)
          return
        }
      }
    } catch (error) {
      const failure = errorResponse(error)
      status = failure.status
      body = JSON.stringify(failure.body)
    } finally {
      active--
    }
    if (!res.destroyed) res.writeHead(status, { ...headers, Connection: 'close' }).end(body)
  }
  // A TLS handshake that never completes still holds one of the connection slots, so the raw
  // socket needs its own deadline; the HTTP-level timeouts do not see these sockets yet.
  const sockets = new Set()
  const server = identity
    ? createSecureServer({ ...options, cert: identity.cert, key: identity.key, minVersion: 'TLSv1.2', handshakeTimeout: HANDSHAKE_TIMEOUT_MS }, handle)
    : createServer(options, handle)
  server.maxConnections = 64
  server.setTimeout(HANDSHAKE_TIMEOUT_MS, socket => socket.destroy())
  server.on('connection', socket => {
    sockets.add(socket)
    socket.on('close', () => { sockets.delete(socket) })
    socket.setTimeout(HANDSHAKE_TIMEOUT_MS, () => socket.destroy())
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ host: address, port, exclusive: true }, () => {
      server.removeListener('error', reject)
      // Without a listener here, one accept-level failure (EMFILE, ECONNABORTED, ...) is thrown by
      // EventEmitter and takes the whole DSH process down with it.
      server.on('error', error => {
        console.warn('[shared-workspaces] collaboration listener error:', error?.code ?? error?.message ?? error)
        for (const socket of sockets) socket.destroy()
      })
      resolve()
    })
  }).catch(error => {
    if (error.code === 'EADDRINUSE') throw problem(409, 'The collaboration port is already in use.')
    throw problem(503, 'Could not listen on the selected network interface.')
  })
  return {
    address, port: server.address().port, mode, fingerprint: identity?.fingerprint,
    ...(persistedIdentity ? { pin: persistedIdentity.pin } : {}),
    close() {
      // `server.close()` only settles once every connection is gone, and
      // `closeAllConnections()` does not reach sockets still inside the TLS handshake, so destroy
      // the set we track as well. The timer covers a socket that escapes both.
      const closed = new Promise(resolve => server.close(() => resolve()))
      for (const socket of sockets) socket.destroy()
      server.closeAllConnections?.()
      const backstop = setTimeout(() => { for (const socket of sockets) socket.destroy() }, 2000)
      backstop.unref?.()
      return closed.finally(() => clearTimeout(backstop))
    },
  }
}

export async function callPeer(peer, input, localAddress) {
  if (!['overlay', 'tailscale', 'ipv6'].includes(peer.mode)) throw problem(400, 'Unknown connection mode.')
  const ipv6 = peer.mode === 'ipv6'
  const hasPin = peer.pin !== undefined
  // An IPv6 listener always speaks TLS; it carries no certificate pin, because the invite is short
  // by design (the code lives ten minutes and is single use).
  const secure = ipv6 || hasPin || peer.mode === 'overlay'
  const expectedPin = hasPin ? peer.pin : peer.fingerprint
  const pinRequired = secure && !ipv6
  if (!addressForMode(peer.mode, peer.address) || !validPort(peer.port)
      || (localAddress !== undefined && !addressForMode(peer.mode, localAddress))
      || (pinRequired && (typeof expectedPin !== 'string' || !/^[a-f0-9]{64}$/.test(expectedPin)))) {
    throw problem(400, 'Invalid collaboration endpoint.')
  }
  let response
  try {
    response = await new Promise((resolve, reject) => {
      const data = Buffer.from(JSON.stringify(input))
      if (data.length > JSON_LIMIT) return reject(problem(413, 'Request too large.'))
      // Report a deadline as a timeout, rather than as an unreachable host. Large image prompts
      // need more than the small-call deadline on a slow relayed connection.
      const signal = AbortSignal.timeout(callTimeoutMs(data.length))
      const family = ipv6 ? 6 : 4
      const req = request({
        host: peer.address, port: peer.port, ...(localAddress === undefined ? {} : { localAddress }), family, path: PATH,
        method: 'POST', signal,
        ...(secure ? { createConnection: (options, ready) => {
          const socket = connectTls({ host: options.host, port: options.port,
            ...(localAddress === undefined ? {} : { localAddress }), family,
            rejectUnauthorized: false, minVersion: 'TLSv1.2' })
          const failed = error => ready(error)
          const cancel = () => socket.destroy(Object.assign(new Error('Connection timed out.'), { code: 'ETIMEDOUT' }))
          signal.addEventListener('abort', cancel, { once: true })
          socket.once('close', () => signal.removeEventListener('abort', cancel))
          socket.once('error', failed)
          socket.once('secureConnect', () => {
            const certificate = socket.getPeerCertificate()
            let pin
            try {
              pin = hasPin
                ? createHash('sha256').update(new X509Certificate(certificate.raw).publicKey.export({ type: 'spki', format: 'der' })).digest('hex')
                : certificate.fingerprint256?.replaceAll(':', '').toLowerCase()
            } catch { /* No usable peer certificate. */ }
            if (pinRequired && pin !== expectedPin) {
              socket.destroy(problem(412, 'The host identity does not match the pairing. Re-pair only if this is the intended host.'))
              return
            }
            socket.removeListener('error', failed)
            ready(null, socket)
          })
        } } : { agent: false }),
        headers: { 'X-DSH-Collaboration': '1', 'Content-Type': 'application/json', 'Content-Length': data.length, 'Accept-Encoding': 'gzip' },
      }, async res => {
        try {
          if (!supportsJson(res.headers['content-type'])) throw problem(502, 'Unexpected response from the host.')
          const body = await readJson(res, res.headers['content-length'], res.headers['content-encoding'], 'response')
          resolve({ status: res.statusCode, body })
        } catch (error) {
          reject(error)
        }
      })
      req.once('error', reject)
      req.end(data)
    })
  } catch (error) {
    if (error?.status === 412 || error?.status === 413) throw error
    // A timeout is not the same failure as an unreachable host; saying so keeps debugging honest.
    if (error?.name === 'AbortError' || error?.code === 'ETIMEDOUT') {
      throw problem(504, 'The host did not answer in time. Check the connection and try again.')
    }
    throw problem(503, peer.mode === 'overlay' ? 'Could not reach the host through the selected virtual network.' : 'Could not reach the host through Tailscale.')
  }
  if (response.status === 200 && response.body.ok === true) return response.body.data
  const status = response.status >= 400 && response.status < 600 ? response.status : 502
  throw problem(status, typeof response.body.error === 'string'
    ? response.body.error.slice(0, 400) : 'The host rejected the operation.')
}

/**
 * Open the long-lived conversation stream from this computer to a paired host.
 * The same TLS/pin rules as callPeer apply for the initial response; after the 200 SSE headers
 * arrive the connection stays open until the peer closes it or `signal` aborts.
 */
export async function callPeerStream(peer, input, localAddress, { signal, onFrame } = {}) {
  if (!['overlay', 'tailscale', 'ipv6'].includes(peer.mode)) throw problem(400, 'Unknown connection mode.')
  const ipv6 = peer.mode === 'ipv6'
  const hasPin = peer.pin !== undefined
  const secure = ipv6 || hasPin || peer.mode === 'overlay'
  const expectedPin = hasPin ? peer.pin : peer.fingerprint
  const pinRequired = secure && !ipv6
  if (!addressForMode(peer.mode, peer.address) || !validPort(peer.port)
      || (localAddress !== undefined && !addressForMode(peer.mode, localAddress))
      || (pinRequired && (typeof expectedPin !== 'string' || !/^[a-f0-9]{64}$/.test(expectedPin)))) {
    throw problem(400, 'Invalid collaboration endpoint.')
  }
  if (signal?.aborted) return
  const data = Buffer.from(JSON.stringify(input))
  if (data.length > JSON_LIMIT) throw problem(413, 'Request too large.')
  const controller = new AbortController()
  const onExternalAbort = () => controller.abort()
  signal?.addEventListener('abort', onExternalAbort, { once: true })
  const family = ipv6 ? 6 : 4
  let response
  try {
    response = await new Promise((resolve, reject) => {
      let settled = false
      let headersTimer
      const fail = error => {
        if (settled) return
        settled = true
        clearTimeout(headersTimer)
        reject(error)
      }
      const req = request({
        host: peer.address, port: peer.port, ...(localAddress === undefined ? {} : { localAddress }), family,
        path: STREAM_PATH, method: 'POST', signal: controller.signal,
        ...(secure ? { createConnection: (options, ready) => {
          const socket = connectTls({ host: options.host, port: options.port,
            ...(localAddress === undefined ? {} : { localAddress }), family,
            rejectUnauthorized: false, minVersion: 'TLSv1.2' })
          const failed = error => ready(error)
          const cancel = () => socket.destroy(Object.assign(new Error('Connection timed out.'), { code: 'ETIMEDOUT' }))
          controller.signal.addEventListener('abort', cancel, { once: true })
          socket.once('close', () => controller.signal.removeEventListener('abort', cancel))
          socket.once('error', failed)
          socket.once('secureConnect', () => {
            const certificate = socket.getPeerCertificate()
            let pin
            try {
              pin = hasPin
                ? createHash('sha256').update(new X509Certificate(certificate.raw).publicKey.export({ type: 'spki', format: 'der' })).digest('hex')
                : certificate.fingerprint256?.replaceAll(':', '').toLowerCase()
            } catch { /* No usable peer certificate. */ }
            if (pinRequired && pin !== expectedPin) {
              socket.destroy(problem(412, 'The host identity does not match the pairing. Re-pair only if this is the intended host.'))
              return
            }
            socket.removeListener('error', failed)
            ready(null, socket)
          })
        } } : { agent: false }),
        headers: {
          'X-DSH-Collaboration': '1', 'Content-Type': 'application/json', 'Content-Length': data.length,
          Accept: 'text/event-stream',
        },
      }, res => {
        if (settled) { res.destroy(); return }
        settled = true
        clearTimeout(headersTimer)
        const status = res.statusCode >= 400 && res.statusCode < 600 ? res.statusCode : 502
        if (res.statusCode !== 200) {
          readJson(res, res.headers['content-length'], res.headers['content-encoding'], 'response')
            .then(body => reject(problem(status, typeof body.error === 'string'
              ? body.error.slice(0, 400) : 'The host rejected the operation.')))
            .catch(() => reject(problem(status, 'The host rejected the operation.')))
          return
        }
        if (!String(res.headers['content-type'] ?? '').toLowerCase().startsWith('text/event-stream')) {
          res.destroy()
          reject(problem(502, 'Unexpected response from the host.'))
          return
        }
        resolve(res)
      })
      headersTimer = setTimeout(() => {
        req.destroy(Object.assign(new Error('Connection timed out.'), { code: 'ETIMEDOUT' }))
      }, STREAM_RESPONSE_TIMEOUT_MS)
      headersTimer.unref?.()
      req.once('error', error => {
        if (settled) return
        if (error?.status === 412 || error?.status === 413) return fail(error)
        if (error?.name === 'AbortError' || error?.code === 'ETIMEDOUT') {
          return fail(problem(504, 'The host did not answer in time. Check the connection and try again.'))
        }
        fail(problem(503, peer.mode === 'overlay'
          ? 'Could not reach the host through the selected virtual network.'
          : 'Could not reach the host through Tailscale.'))
      })
      req.end(data)
    })
  } catch (error) {
    signal?.removeEventListener('abort', onExternalAbort)
    if (signal?.aborted) return
    throw error
  }
  let buffer = ''
  try {
    response.setEncoding('utf8')
    for await (const chunk of response) {
      if (controller.signal.aborted) break
      buffer += String(chunk).replace(/\r\n/g, '\n')
      let index
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index)
        buffer = buffer.slice(index + 2)
        const frame = parseSseBlock(block)
        if (frame) await onFrame?.(frame)
      }
    }
  } catch (error) {
    if (!signal?.aborted && !controller.signal.aborted) {
      if (error?.status) throw error
      throw problem(503, peer.mode === 'overlay'
        ? 'Could not reach the host through the selected virtual network.'
        : 'Could not reach the host through Tailscale.')
    }
  } finally {
    signal?.removeEventListener('abort', onExternalAbort)
    response.destroy?.()
  }
}
