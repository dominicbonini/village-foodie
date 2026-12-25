// lib/accounting/crypto.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): AES-256-GCM FOR THE XERO / QUICKBOOKS TOKENS,
// AND THE SIGNED OAUTH STATE. SERVER ONLY — never import from a client component (it reads ACCOUNTING_TOKEN_KEY).
// Same scheme as lib/whatsapp/token-crypto.ts, its own key: `v1.<iv>.<tag>.<ciphertext>` (base64url). Throws when the key is missing or
// malformed rather than storing something nobody can read. As there: this protects dumps, backups and exports — not a compromised process.
import 'server-only'
import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

function key(): Buffer {
  const raw = process.env.ACCOUNTING_TOKEN_KEY?.trim()
  if (!raw) throw new Error('[accounting] ACCOUNTING_TOKEN_KEY is not set. Refusing to encrypt or decrypt.')
  const k = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64')
  if (k.length !== 32) throw new Error(`[accounting] ACCOUNTING_TOKEN_KEY decoded to ${k.length} bytes; AES-256-GCM needs 32.`)
  return k
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', key(), iv)
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()])
  return ['v1', iv.toString('base64url'), c.getAuthTag().toString('base64url'), body.toString('base64url')].join('.')
}
export function decryptToken(sealed: string): string {
  const [v, iv, tag, body] = sealed.split('.')
  if (v !== 'v1' || !iv || !tag || body === undefined) throw new Error('[accounting] not a sealed token')
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64url'))
  d.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8')
}

/** The OAuth `state`: which truck and program, who asked, a nonce (also kept in an httpOnly cookie) and a 15-minute expiry — signed. */
export interface OAuthState { truckId: string; provider: 'xero' | 'quickbooks'; userId: string | null; nonce: string; exp: number; back: string }
export function signState(s: OAuthState): string {
  const body = Buffer.from(JSON.stringify(s)).toString('base64url')
  return `${body}.${createHmac('sha256', key()).update(`accounting-state.${body}`).digest('base64url')}`
}
export function readState(raw: string | null | undefined, now = Date.now()): OAuthState | null {
  if (!raw) return null
  const [body, sig] = raw.split('.')
  if (!body || !sig) return null
  const want = createHmac('sha256', key()).update(`accounting-state.${body}`).digest()
  const got = Buffer.from(sig, 'base64url')
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as OAuthState
    return typeof s.exp === 'number' && s.exp > now ? s : null
  } catch { return null }
}
export const newNonce = () => randomBytes(18).toString('base64url')
