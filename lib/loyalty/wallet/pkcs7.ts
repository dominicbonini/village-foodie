// lib/loyalty/wallet/pkcs7.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): the DETACHED PKCS#7 signature an Apple
// Wallet pass needs (the `signature` file: manifest.json signed with the Pass Type ID certificate, Apple's WWDR certificate included).
// Built here with Node's own crypto and a few lines of DER, so no new package: SignedData v1, SHA-256, the three signed attributes Apple
// expects (content type, signing time, message digest), the signer and the WWDR certificate in `certificates`. RSA keys (what Apple
// issues) sign PKCS#1 v1.5; an EC key would sign ECDSA-SHA256. Proved in scripts/loyalty-2-wallet.cjs with `openssl cms -verify`.
import { createHash, createPrivateKey, sign as cryptoSign, X509Certificate } from 'crypto'

// ── DER ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
function len(n: number): Buffer {
  if (n < 0x80) return Buffer.from([n])
  const bytes: number[] = []
  for (let v = n; v > 0; v = Math.floor(v / 256)) bytes.unshift(v & 0xff)
  return Buffer.from([0x80 | bytes.length, ...bytes])
}
export const tlv = (tag: number, ...parts: Buffer[]): Buffer => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from([tag]), len(body.length), body]) }
export const seq = (...p: Buffer[]) => tlv(0x30, ...p)
export const set = (...p: Buffer[]) => tlv(0x31, ...p)
/** A SET OF, in DER order (sorted by encoding). */
export const setOf = (items: Buffer[]) => tlv(0x31, ...[...items].sort(Buffer.compare))
export const int = (n: number) => tlv(0x02, Buffer.from([n]))
export const nul = () => Buffer.from([0x05, 0x00])
export const octets = (b: Buffer) => tlv(0x04, b)
export const ctx = (n: number, ...p: Buffer[]) => tlv(0xa0 + n, ...p)
export function oid(dotted: string): Buffer {
  const [a, b, ...rest] = dotted.split('.').map(Number)
  const out = [a * 40 + b]
  for (const v of rest) {
    const chunk: number[] = [v & 0x7f]
    for (let x = Math.floor(v / 128); x > 0; x = Math.floor(x / 128)) chunk.unshift(0x80 | (x & 0x7f))
    out.push(...chunk)
  }
  return tlv(0x06, Buffer.from(out))
}
function utcTime(d: Date): Buffer {
  const p = (n: number) => String(n).padStart(2, '0')
  const s = `${p(d.getUTCFullYear() % 100)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
  return tlv(0x17, Buffer.from(s, 'ascii'))
}

/** One TLV at `at`: its tag, where its body starts and ends, and the whole element's end. */
export function readTlv(b: Buffer, at: number): { tag: number; start: number; end: number; next: number } {
  const tag = b[at]
  let l = b[at + 1], start = at + 2
  if (l & 0x80) { const n = l & 0x7f; l = 0; for (let i = 0; i < n; i++) l = l * 256 + b[at + 2 + i]; start = at + 2 + n }
  return { tag, start, end: start + l, next: start + l }
}

/** The certificate's issuer Name and serialNumber, as their raw DER (for IssuerAndSerialNumber). */
export function issuerAndSerial(certDer: Buffer): { issuer: Buffer; serial: Buffer } {
  const cert = readTlv(certDer, 0)
  const tbs = readTlv(certDer, cert.start)
  let at = tbs.start
  let el = readTlv(certDer, at)
  if (el.tag === 0xa0) { at = el.next; el = readTlv(certDer, at) }   // [0] version
  const serial = certDer.subarray(at, el.next)
  at = el.next
  at = readTlv(certDer, at).next                                        // signature AlgorithmIdentifier
  const iss = readTlv(certDer, at)
  return { issuer: certDer.subarray(at, iss.next), serial }
}

export const derOfPem = (pem: string): Buffer => new X509Certificate(pem).raw

const OID = {
  data: '1.2.840.113549.1.7.1', signedData: '1.2.840.113549.1.7.2', sha256: '2.16.840.1.101.3.4.2.1',
  rsa: '1.2.840.113549.1.1.1', ecdsaSha256: '1.2.840.10045.4.3.2',
  contentType: '1.2.840.113549.1.9.3', messageDigest: '1.2.840.113549.1.9.4', signingTime: '1.2.840.113549.1.9.5',
}

/** A detached PKCS#7 / CMS SignedData over `content` (DER bytes). `chain`: the extra certificates (Apple's WWDR). */
export function signDetached(content: Buffer, a: { certPem: string; keyPem: string; passphrase?: string | null; chain: string[]; now?: Date }): Buffer {
  const signerDer = derOfPem(a.certPem)
  const { issuer, serial } = issuerAndSerial(signerDer)
  const key = createPrivateKey(a.passphrase ? { key: a.keyPem, passphrase: a.passphrase } : a.keyPem)
  const ec = key.asymmetricKeyType === 'ec'
  const digest = createHash('sha256').update(content).digest()
  const attrs = [
    seq(oid(OID.contentType), set(oid(OID.data))),
    seq(oid(OID.signingTime), set(utcTime(a.now ?? new Date()))),
    seq(oid(OID.messageDigest), set(octets(digest))),
  ]
  const signedAttrsForSig = setOf(attrs)                                // signed as a SET (0x31) …
  const signedAttrs = Buffer.concat([Buffer.from([0xa0]), signedAttrsForSig.subarray(1)])   // … carried as [0] IMPLICIT
  const signature = cryptoSign('sha256', signedAttrsForSig, key)
  const sha256Alg = seq(oid(OID.sha256), nul())
  const signerInfo = seq(
    int(1),
    seq(issuer, serial),
    sha256Alg,
    signedAttrs,
    ec ? seq(oid(OID.ecdsaSha256)) : seq(oid(OID.rsa), nul()),
    octets(signature),
  )
  const certs = Buffer.concat([signerDer, ...a.chain.map(derOfPem)])
  const signedData = seq(
    int(1),
    set(sha256Alg),
    seq(oid(OID.data)),                                                 // detached: no content
    tlv(0xa0, certs),                                                   // certificates [0] IMPLICIT
    set(signerInfo),
  )
  return seq(oid(OID.signedData), ctx(0, signedData))
}
