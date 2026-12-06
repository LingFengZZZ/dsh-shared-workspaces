import { generateKeyPairSync, randomBytes, sign, X509Certificate } from 'node:crypto'

// The self-signed certificate is an in-memory listener identity. Clients pin
// its fingerprint from the out-of-band invite before sending any credentials.
function tlv(tag, ...items) {
  const body = Buffer.concat(items)
  if (body.length < 128) return Buffer.concat([Buffer.from([tag, body.length]), body])
  let size = body.length.toString(16)
  if (size.length % 2) size = `0${size}`
  const bytes = Buffer.from(size, 'hex')
  return Buffer.concat([Buffer.from([tag, 0x80 + bytes.length]), bytes, body])
}

const sequence = (...items) => tlv(0x30, ...items)
const oid = hex => tlv(0x06, Buffer.from(hex, 'hex'))
const toTime = value => tlv(0x17, Buffer.from(`${value.toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`))

export function createOverlayIdentity(now = Date.now()) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' })
  const signatureAlgorithm = sequence(oid('2a8648ce3d040302')) // ECDSA with SHA-256
  const name = sequence(tlv(0x31, sequence(oid('550403'), tlv(0x0c, Buffer.from('DSH Shared Workspaces')))))
  const serial = randomBytes(16)
  serial[0] = 1
  const validity = sequence(toTime(new Date(now - 300_000)), toTime(new Date(now + 30 * 86_400_000)))
  const tbs = sequence(tlv(0x02, serial), signatureAlgorithm, name, validity, name,
    publicKey.export({ type: 'spki', format: 'der' }))
  const der = sequence(tbs, signatureAlgorithm, tlv(0x03, Buffer.from([0]), sign('sha256', tbs, privateKey)))
  const pem = der.toString('base64').match(/.{1,64}/g).join('\n')
  const certificate = new X509Certificate(der)
  return {
    cert: `-----BEGIN CERTIFICATE-----\n${pem}\n-----END CERTIFICATE-----\n`,
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    fingerprint: certificate.fingerprint256.replaceAll(':', '').toLowerCase(),
  }
}
