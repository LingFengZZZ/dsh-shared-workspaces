import { execFile } from 'node:child_process'
import { createServer, request } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

export const DEFAULT_PORT = 47821
const PATH = '/v1/collaboration'
const JSON_LIMIT = 7 * 1024 * 1024 // A 1 MiB text file can expand under JSON escaping.
const exec = promisify(execFile)

export function problem(status, message) {
  return Object.assign(new Error(message), { status })
}

export function errorResponse(error) {
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
    ? error.status : 500
  return { status, body: { ok: false, error: status === 500 ? 'Shared workspace operation failed.' : error.message } }
}

export function isTailAddress(value) {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) return false
  const [a, b, c, d] = value.split('.').map(Number)
  return a === 100 && b >= 64 && b <= 127 && c <= 255 && d <= 255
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

export async function readJson(stream, sizeHeader) {
  if (sizeHeader != null && Number(sizeHeader) > JSON_LIMIT) throw problem(413, 'Request too large.')
  if (!stream) throw problem(400, 'Missing request body.')
  const buffers = []
  let size = 0
  for await (const piece of stream) {
    size += piece.length
    if (size > JSON_LIMIT) throw problem(413, 'Request too large.')
    buffers.push(Buffer.from(piece))
  }
  try {
    const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(buffers, size)))
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Expected an object')
    return result
  } catch {
    throw problem(400, 'Invalid JSON request.')
  }
}

const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }

export function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers })
}

export async function listen(address, port, dispatch) {
  let active = 0
  const server = createServer({ requestTimeout: 12000, headersTimeout: 8000, keepAliveTimeout: 1000, maxHeaderSize: 8192 }, async (req, res) => {
    if (active >= 16) {
      res.writeHead(429, { ...headers, Connection: 'close' }).end(JSON.stringify({ ok: false, error: 'Server busy.' }))
      return
    }
    active++
    let status = 200
    let body
    try {
      if (req.socket.localAddress !== address || !isTailAddress(req.socket.remoteAddress)) throw problem(403, 'Tailscale address required.')
      if (req.url !== PATH || req.method !== 'POST') throw problem(404, 'Unknown route.')
      if (req.headers.origin || req.headers['x-dsh-collaboration'] !== '1') throw problem(403, 'Invalid collaboration client.')
      if (!supportsJson(req.headers['content-type'])) throw problem(415, 'JSON required.')
      const input = await readJson(req, req.headers['content-length'])
      body = { ok: true, data: await dispatch(input, req.socket.remoteAddress) }
    } catch (error) {
      ;({ status, body } = errorResponse(error))
    } finally {
      active--
    }
    if (!res.destroyed) res.writeHead(status, { ...headers, Connection: 'close' }).end(JSON.stringify(body))
  })
  server.maxConnections = 32
  server.setTimeout(12000, socket => socket.destroy())
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen({ host: address, port, exclusive: true }, () => {
      server.removeListener('error', reject)
      resolve()
    })
  }).catch(error => {
    if (error.code === 'EADDRINUSE') throw problem(409, 'The Tailscale port is already in use.')
    throw problem(503, 'Could not listen on the Tailscale interface.')
  })
  return {
    address, port,
    close() {
      const closed = new Promise(resolve => server.close(resolve))
      server.closeAllConnections()
      return closed
    },
  }
}

export async function callPeer(peer, input, localAddress) {
  if (!isTailAddress(peer.address) || !validPort(peer.port) || !isTailAddress(localAddress)) throw problem(400, 'Invalid Tailscale endpoint.')
  let response
  try {
    response = await new Promise((resolve, reject) => {
      const data = Buffer.from(JSON.stringify(input))
      if (data.length > JSON_LIMIT) return reject(problem(413, 'Request too large.'))
      const req = request({
        host: peer.address, port: peer.port, localAddress, family: 4, path: PATH,
        method: 'POST', agent: false, signal: AbortSignal.timeout(8000),
        headers: { 'X-DSH-Collaboration': '1', 'Content-Type': 'application/json', 'Content-Length': data.length },
      }, async res => {
        try {
          if (!supportsJson(res.headers['content-type'])) throw problem(502, 'Unexpected response from the host.')
          const body = await readJson(res, res.headers['content-length'])
          resolve({ status: res.statusCode, body })
        } catch (error) {
          reject(error)
        }
      })
      req.once('error', reject)
      req.end(data)
    })
  } catch (error) {
    if (error?.status === 413) throw error
    throw problem(503, 'Could not reach the host through Tailscale.')
  }
  if (response.status === 200 && response.body.ok === true) return response.body.data
  const status = response.status >= 400 && response.status < 600 ? response.status : 502
  throw problem(status, typeof response.body.error === 'string'
    ? response.body.error.slice(0, 400) : 'The host rejected the operation.')
}
