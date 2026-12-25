// lib/loyalty/wallet/google.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): GOOGLE WALLET.
// One issuer (HatchGrab); one LoyaltyClass per truck (its name, logo and colour); one LoyaltyObject per customer card, created when the
// customer taps "Add to Google Wallet"; a signed JWT "save" link (RS256 with the service account's key); PATCH updates on the same events
// as Apple (a stamp, a redemption, an expiry, a new logo / colour / name). The same fields as the Apple pass — STAMPS "4 of 8", REWARD,
// TO GO "4 more", READY "use by {date}" — and the same random QR token; the object's words are in the order's language.
// Every call goes through an injectable `fetch`, so scripts/loyalty-2-wallet.cjs runs it with mocked signing and a fake Google.
import 'server-only'
import { createSign } from 'crypto'
import type { GoogleWalletConfig } from './config'
import type { PassRow, PassState } from './data'
import { passWords } from './apple'

const API = 'https://walletobjects.' + 'googleapis.com/walletobjects/v1'
const TOKEN_URL = 'https://oauth2.' + 'googleapis.com/token'
const SCOPE = 'https://www.' + 'googleapis.com/auth/wallet_object.issuer'
export const SAVE_URL = 'https://pay.google.com/gp/v/save/'

const b64u = (v: string | Buffer) => Buffer.from(v).toString('base64url')
/** A compact RS256 JWT signed with the service account's key. */
export function signJwt(claims: Record<string, unknown>, keyPem: string): string {
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const body = b64u(JSON.stringify(claims))
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(keyPem)
  return `${head}.${body}.${b64u(sig)}`
}

/** Ids: the class per truck, the object per pass (only letters, digits, '.', '_', '-'). */
export const classId = (cfg: GoogleWalletConfig, truckId: string) => `${cfg.issuerId}.hg_${truckId.replace(/[^A-Za-z0-9_-]/g, '_')}`
export const objectId = (cfg: GoogleWalletConfig, p: Pick<PassRow, 'serial'>) => `${cfg.issuerId}.${p.serial}`

export function loyaltyClass(cfg: GoogleWalletConfig, s: PassState, fallbackLogoUrl: string): Record<string, unknown> {
  const w = passWords(s)
  return {
    id: classId(cfg, s.truckId),
    issuerName: s.truckName.slice(0, 60) || 'HatchGrab',
    programName: w.description.slice(0, 60),
    programLogo: { sourceUri: { uri: s.logoUrl ?? fallbackLogoUrl } },
    hexBackgroundColor: s.colour,
    reviewStatus: 'UNDER_REVIEW',
    multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES',
  }
}

export function loyaltyObject(cfg: GoogleWalletConfig, s: PassState, p: PassRow): Record<string, unknown> {
  const w = passWords(s)
  return {
    id: objectId(cfg, p),
    classId: classId(cfg, s.truckId),
    state: 'ACTIVE',
    hexBackgroundColor: s.colour,
    loyaltyPoints: { label: w.stampsLabel, balance: { string: w.stampsValue } },
    secondaryLoyaltyPoints: { label: w.toGoLabel, balance: { string: w.toGoValue } },
    textModulesData: [
      { id: 'reward', header: w.rewardLabel, body: w.rewardValue },
      ...(w.readyValue ? [{ id: 'ready', header: w.readyLabel, body: `${w.readyReward} · ${w.readyValue}` }] : []),
      { id: 'rules', header: w.description, body: `${w.perVisit}. ${w.linked}` },
    ],
    barcode: { type: 'QR_CODE', value: p.qrToken },
  }
}

/** The "Add to Google Wallet" link: a signed save JWT naming the (already created) object. */
export function saveLink(cfg: GoogleWalletConfig, p: PassRow, origin: string, now: Date = new Date()): string {
  const jwt = signJwt({ iss: cfg.saEmail, aud: 'google', typ: 'savetowallet', iat: Math.floor(now.getTime() / 1000), origins: [origin], payload: { loyaltyObjects: [{ id: objectId(cfg, p) }] } }, cfg.saKeyPem)
  return SAVE_URL + jwt
}

/** An access token for the Wallet API (the service account's JWT-bearer grant), cached until a minute before it expires. */
let tokenCache: { key: string; token: string; until: number } | null = null
export async function accessToken(cfg: GoogleWalletConfig, fetchImpl: typeof fetch = fetch, now: Date = new Date()): Promise<string> {
  const key = cfg.saEmail
  if (tokenCache && tokenCache.key === key && tokenCache.until > now.getTime()) return tokenCache.token
  const iat = Math.floor(now.getTime() / 1000)
  const assertion = signJwt({ iss: cfg.saEmail, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 }, cfg.saKeyPem)
  const res = await fetchImpl(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(), signal: AbortSignal.timeout(10_000) })
  if (!res.ok) throw new Error(`google token ${res.status}`)
  const j = await res.json() as { access_token?: string; expires_in?: number }
  if (!j.access_token) throw new Error('google token: none')
  tokenCache = { key, token: j.access_token, until: now.getTime() + Math.max(60, (j.expires_in ?? 3600) - 60) * 1000 }
  return j.access_token
}
export const resetGoogleTokenCache = () => { tokenCache = null }

async function call(cfg: GoogleWalletConfig, method: 'GET' | 'POST' | 'PATCH', path: string, body: unknown, fetchImpl: typeof fetch): Promise<{ status: number; json: unknown }> {
  const token = await accessToken(cfg, fetchImpl)
  const res = await fetchImpl(`${API}${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(10_000) })
  let json: unknown = null
  try { json = await res.json() } catch { /* empty */ }
  return { status: res.status, json }
}

/** Insert the resource, or PATCH it when it exists (`kind`: 'loyaltyClass' | 'loyaltyObject'). */
export async function upsert(cfg: GoogleWalletConfig, kind: 'loyaltyClass' | 'loyaltyObject', resource: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<'inserted' | 'patched'> {
  const id = encodeURIComponent(String(resource.id))
  const got = await call(cfg, 'GET', `/${kind}/${id}`, undefined, fetchImpl)
  if (got.status === 404) {
    const ins = await call(cfg, 'POST', `/${kind}`, resource, fetchImpl)
    if (ins.status === 200 || ins.status === 409) return 'inserted'
    throw new Error(`google ${kind} insert ${ins.status}`)
  }
  if (got.status !== 200) throw new Error(`google ${kind} get ${got.status}`)
  const { id: _id, ...patch } = resource; void _id
  if (kind === 'loyaltyClass') delete (patch as Record<string, unknown>).reviewStatus
  const pr = await call(cfg, 'PATCH', `/${kind}/${id}`, patch, fetchImpl)
  if (pr.status !== 200) throw new Error(`google ${kind} patch ${pr.status}`)
  return 'patched'
}

/** PATCH an existing object (the job's update); a missing one (never saved, or deleted by Google) is inserted again. */
export async function patchObject(cfg: GoogleWalletConfig, s: PassState, p: PassRow, fetchImpl: typeof fetch = fetch): Promise<void> {
  await upsert(cfg, 'loyaltyObject', loyaltyObject(cfg, s, p), fetchImpl)
}
