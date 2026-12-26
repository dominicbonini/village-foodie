// lib/loyalty/wallet/apple.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): the APPLE WALLET store card.
// One Pass Type ID for HatchGrab; one .pkpass per customer card, made only when the customer taps "Add to Apple Wallet".
//   • pass.json: the truck's name (and logo when it has one), the card's colour, STAMPS "4 of 8", REWARD "Free Margherita", TO GO
//     "4 more", and READY "use by {date}" when a reward is ready — labels in the order's language (its country's locale). A QR code with
//     the pass's random, revocable token (never the email or the card key; scanned nowhere yet). The pass itself never expires (no
//     expirationDate). webServiceURL + authenticationToken so Wallet registers for updates.
//   • strip.png / strip@2x.png: the stamps (lib/loyalty/wallet/strip.ts). icon.png (required) and logo.png from the truck's logo, or the
//     stamp mark when there is no logo.
//   • manifest.json (SHA-1 of every file) signed with the Pass Type ID certificate (lib/loyalty/wallet/pkcs7.ts), zipped (fflate).
//   • pushUpdate: APNs (HTTP/2, the pass certificate as the TLS client certificate, topic = the Pass Type ID, an empty payload) — Wallet
//     then asks the web service for the new pass.
import 'server-only'
import { createHash } from 'crypto'
import { zipSync } from 'fflate'
import sharp from 'sharp'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/walletPass'
import '@/lib/i18n/catalog/order'
import { orderDateText } from '@/lib/reviews/email'
import { iconSvg } from '../icons'
import { signDetached } from './pkcs7'
import { stripPng, type StripMark } from './strip'
import type { AppleWalletConfig } from './config'
import type { PassRow, PassState } from './data'

const rgb = (hex: string) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim()); return m ? `rgb(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)})` : 'rgb(15, 36, 64)' }   // loyalty-3: navy, the card's default

/** The pass's words, in the pass's language. */
export function passWords(s: PassState) {
  const t = translatorFor(s.locale, 'walletPass')
  const to = translatorFor(s.locale, 'order')
  const date = s.ready?.expiresAt ? orderDateText(s.locale, s.ready.expiresAt, s.timeZone) : null
  return {
    description: to('loyalty.cardTitle', { truck: s.truckName }),
    stampsLabel: t('stamps'), stampsValue: t('stampsValue', { n: s.stamps, target: s.target }),
    rewardLabel: t('reward'), rewardValue: s.rewardLabel,
    toGoLabel: t('toGo'), toGoValue: t('toGoValue', { left: s.left }),
    readyLabel: t('ready'), readyValue: s.ready ? (date ? t('useBy', { date }) : t('readyNoExpiry')) : null,
    readyReward: s.ready?.label ?? null,
    linked: to('loyalty.linked'), perVisit: to('loyalty.perVisit'),
  }
}

export function passJson(s: PassState, p: PassRow, cfg: AppleWalletConfig, origin: string, hasLogo: boolean): Record<string, unknown> {
  const w = passWords(s)
  return {
    formatVersion: 1,
    passTypeIdentifier: cfg.passTypeId,
    teamIdentifier: cfg.teamId,
    serialNumber: p.serial,
    authenticationToken: p.authToken,
    webServiceURL: `${origin.replace(/\/$/, '')}/api/wallet/apple`,
    organizationName: s.truckName || 'HatchGrab',
    description: w.description,
    ...(hasLogo ? {} : { logoText: s.truckName }),
    foregroundColor: 'rgb(255, 255, 255)',
    labelColor: 'rgb(255, 255, 255)',
    backgroundColor: rgb(s.colour),
    sharingProhibited: true,
    barcodes: [{ format: 'PKBarcodeFormatQR', message: p.qrToken, messageEncoding: 'iso-8859-1' }],
    barcode: { format: 'PKBarcodeFormatQR', message: p.qrToken, messageEncoding: 'iso-8859-1' },
    storeCard: {
      headerFields: [{ key: 'stamps', label: w.stampsLabel, value: w.stampsValue }],
      secondaryFields: [{ key: 'reward', label: w.rewardLabel, value: w.rewardValue }, { key: 'togo', label: w.toGoLabel, value: w.toGoValue }],
      auxiliaryFields: w.readyValue ? [{ key: 'ready', label: w.readyLabel, value: w.readyValue, changeMessage: '%@' }] : [],
      backFields: [{ key: 'rules', label: w.description, value: `${w.perVisit}\n${w.linked}` }],
    },
  }
}

/** A square PNG of the truck's logo (contained on white), or the stamp mark white on the card's colour. */
async function squareImage(size: number, logo: Buffer | null, s: PassState, mark: StripMark): Promise<Buffer> {
  if (logo) {
    try { return await sharp(logo).flatten({ background: '#ffffff' }).resize(size, size, { fit: 'contain', background: '#ffffff' }).png().toBuffer() } catch { /* fall through */ }
  }
  const inner = Math.round(size * 0.7)
  const svg = mark.kind === 'icon' ? Buffer.from(iconSvg(mark.icon, inner, '#ffffff'))
    : await sharp({ create: { width: inner, height: inner, channels: 3, background: '#ffffff' } }).joinChannel(await sharp(mark.png).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).ensureAlpha().extractChannel(3).raw().toBuffer(), { raw: { width: inner, height: inner, channels: 1 } }).png().toBuffer()
  return sharp({ create: { width: size, height: size, channels: 3, background: s.colour } }).composite([{ input: await sharp(svg).resize(inner, inner).png().toBuffer(), gravity: 'center' }]).png().toBuffer()
}
async function logoImage(height: number, logo: Buffer): Promise<Buffer | null> {
  try { return await sharp(logo).resize({ height, width: height * 3.2, fit: 'inside', withoutEnlargement: false }).png().toBuffer() } catch { return null }
}

/** The .pkpass bytes. `logo`: the truck's logo image (or null); `mark`: the stamp mark. */
export async function buildPkpass(s: PassState, p: PassRow, cfg: AppleWalletConfig, origin: string, a: { logo: Buffer | null; mark: StripMark; now?: Date }): Promise<Buffer> {
  const files: Record<string, Buffer> = {}
  const logo1 = a.logo ? await logoImage(50, a.logo) : null
  const logo2 = a.logo ? await logoImage(100, a.logo) : null
  files['pass.json'] = Buffer.from(JSON.stringify(passJson(s, p, cfg, origin, !!(logo1 && logo2))), 'utf8')
  files['icon.png'] = await squareImage(29, a.logo, s, a.mark)
  files['icon@2x.png'] = await squareImage(58, a.logo, s, a.mark)
  files['icon@3x.png'] = await squareImage(87, a.logo, s, a.mark)
  if (logo1 && logo2) { files['logo.png'] = logo1; files['logo@2x.png'] = logo2 }
  files['strip.png'] = await stripPng({ colour: s.colour, target: s.target, filled: s.stamps, mark: a.mark, scale: 1 })
  files['strip@2x.png'] = await stripPng({ colour: s.colour, target: s.target, filled: s.stamps, mark: a.mark, scale: 2 })
  files['strip@3x.png'] = await stripPng({ colour: s.colour, target: s.target, filled: s.stamps, mark: a.mark, scale: 3 })
  const manifest: Record<string, string> = {}
  for (const [name, b] of Object.entries(files)) manifest[name] = createHash('sha1').update(b).digest('hex')
  const manifestBytes = Buffer.from(JSON.stringify(manifest), 'utf8')
  const signature = signDetached(manifestBytes, { certPem: cfg.certPem, keyPem: cfg.keyPem, passphrase: cfg.keyPassphrase, chain: [cfg.wwdrPem], now: a.now })
  const zip = zipSync({ ...Object.fromEntries(Object.entries(files).map(([k, v]) => [k, new Uint8Array(v)])), 'manifest.json': new Uint8Array(manifestBytes), signature: new Uint8Array(signature) }, { level: 6 })
  return Buffer.from(zip)
}

export const PKPASS_TYPE = 'application/vnd.apple.pkpass'

/** One APNs push per device token (an empty payload: "this pass changed"). Returns the tokens Apple says are gone (410), to forget. */
export type ApnsSend = (token: string) => Promise<number>
export async function pushUpdate(tokens: string[], send: ApnsSend): Promise<{ sent: number; gone: string[]; failed: number }> {
  let sent = 0, failed = 0
  const gone: string[] = []
  for (const t of tokens) {
    try { const status = await send(t); if (status === 200) sent++; else if (status === 410) gone.push(t); else failed++ } catch { failed++ }
  }
  return { sent, gone, failed }
}

/** The real APNs sender: HTTP/2 to Apple, the Pass Type ID certificate as the client certificate. One connection per batch. */
export async function apnsSender(cfg: AppleWalletConfig): Promise<{ send: ApnsSend; close: () => void }> {
  const http2 = await import('http2')
  const host = 'https://api.' + 'push.apple.com'
  const session = http2.connect(host, { cert: cfg.certPem, key: cfg.keyPem, passphrase: cfg.keyPassphrase ?? undefined })
  session.on('error', () => { /* each send reports its own failure */ })
  const send: ApnsSend = token => new Promise(resolve => {
    if (!/^[0-9a-fA-F]{16,200}$/.test(token)) return resolve(400)
    const req = session.request({ ':method': 'POST', ':path': `/3/device/${token}`, 'apns-topic': cfg.passTypeId, 'content-type': 'application/json' })
    let status = 0
    req.setTimeout(10_000, () => { req.close(); resolve(0) })
    req.on('response', h => { status = Number(h[':status']) || 0 })
    req.on('end', () => resolve(status))
    req.on('error', () => resolve(0))
    req.resume()
    req.end('{}')
  })
  return { send, close: () => { try { session.close() } catch { /* closed */ } } }
}
