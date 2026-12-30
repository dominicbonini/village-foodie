// scripts/_named-qr-crisp-1.cjs — qr-crisp-1 (30 December 2026, docs/qr-crisp-1-report.md): the views language-phase-1d2 records
// that this round changed ON PURPOSE, with exactly what each must now hold.
//
//   qr-crisp-1-poster       (poster/<cc>|qr|poster.standard|branded|longName) — generateQRCodePNG draws at 4 pixels per poster unit:
//                           the code is asked for at 1600 px (was 400), the canvas is scaled 4× right after it is made, the code is
//                           drawn with smoothing off (1:1, hard module edges) and the logo with smoothing quality 'high'. Every
//                           other call — the plate, the rect the logo lands in (the stub logo is square, so fit-inside gives the old
//                           116×116 at 192,172), the two lines of text — is the same, in poster units. PRECISE.
//   qr-crisp-1-placeholder  (poster/<cc>|qr|withLogo.placeholder, generateQRWithLogo at 320 px) — the plate is now scaled from the
//                           600 px design (6 px of padding and corners of 8 at 600 → 3.2 and 4.27 at 320) instead of fixed pixels,
//                           so it looks the same at every size (PrivateLinkPanel now draws at 1200). STRUCTURAL: the code at 0,0,320,320,
//                           the plate where qrCentrePlate(320) puts it, the dashed outline, "Your logo here" in #64748B on whole-pixel
//                           font sizes, and nothing else drawn.
//   qr-crisp-1-show-qr      (smoke-dash/<cc>|handler|showQr[|demo]) — the dashboard's full-screen code is generateQRWithLogoSVG(url,
//                           logo, placeholder): the same call without the 600 px size an SVG does not have. PRECISE.
'use strict'

const clone = v => JSON.parse(JSON.stringify(v))

function posterExpect(b) {
  if (!b || !Array.isArray(b.calls) || !Array.isArray(b.qrcode)) return b
  const v = clone(b)
  for (const q of v.qrcode) if (q[0] === 'QRCode.toDataURL' && q[2] && q[2].width === 400) q[2].width = 1600
  const out = []
  for (const c of v.calls) {
    if (c[0] === 'drawImage' && /^\[image data:image\/png/.test(String(c[1])) && c[4] === 400 && c[5] === 400) {
      out.push(['imageSmoothingEnabled=', false], c, ['imageSmoothingEnabled=', true]); continue
    }
    if (c[0] === 'drawImage' && String(c[1]) === '[image blob:logo]') { out.push(['imageSmoothingQuality=', 'high'], c); continue }
    out.push(c)
    if (c[0] === 'createElement' && c[1] === 'canvas' && out.length === 1) out.push(['scale', 4, 4])
  }
  v.calls = out
  return v
}

function showQrExpect(b) {
  if (!b || !Array.isArray(b.qr)) return b
  const v = clone(b)
  v.qr = v.qr.map(a => (Array.isArray(a) && a.length === 4 && a[2] === 600 ? [a[0], a[1], a[3]] : a))
  return v
}

/** what qrCentrePlate(size) gives (lib/generateQRCode.ts), restated so the proof does not trust the code it checks */
function plateAt(size) {
  const u = size / 600, L = 174 * u, pad = 6 * u, c = size / 2
  return { x: c - L / 2 - pad, y: c - L / 2 - pad, size: L + 2 * pad, r: 8 * u, logo: { x: c - L / 2, y: c - L / 2, size: L }, dashR: 6 * u }
}
const near = (a, b) => Math.abs(a - b) < 1e-6

function placeholderProve(exp, f) {
  const problems = []
  try {
    const calls = f && f.calls
    if (!Array.isArray(calls)) return { ok: false, problems: ['no calls recorded'] }
    const P = plateAt(320)
    const qr = calls.find(c => c[0] === 'drawImage')
    if (!qr || qr[2] !== 0 || qr[3] !== 0 || qr[4] !== 320 || qr[5] !== 320) problems.push(`the code is not drawn at 0,0,320,320 (${JSON.stringify(qr)})`)
    const moves = calls.filter(c => c[0] === 'moveTo')
    if (moves.length !== 2) problems.push(`expected two rounded rects (plate, dashed outline), got ${moves.length}`)
    else {
      if (!near(moves[0][1], P.x + P.r) || !near(moves[0][2], P.y)) problems.push(`the plate starts at ${moves[0].slice(1)}, expected ${[P.x + P.r, P.y]}`)
      if (!near(moves[1][1], P.logo.x + P.dashR) || !near(moves[1][2], P.logo.y)) problems.push(`the dashed outline starts at ${moves[1].slice(1)}, expected ${[P.logo.x + P.dashR, P.logo.y]}`)
    }
    const lineTo = calls.filter(c => c[0] === 'lineTo')
    if (!lineTo.some(c => near(c[1], P.x + P.size - P.r))) problems.push('the plate is not 29% + 2 × padding wide')
    const sets = Object.fromEntries(calls.filter(c => /=$/.test(c[0])).map(c => [c[0], c[1]]))
    if (sets['fillStyle='] !== '#64748B') problems.push(`the words are not #64748B (${sets['fillStyle=']})`)
    if (sets['strokeStyle='] !== '#CBD5E1') problems.push(`the outline is not #CBD5E1 (${sets['strokeStyle=']})`)
    if (!/^600 \d+px system-ui/.test(String(sets['font=']))) problems.push(`the font is not a whole-pixel 600 weight (${sets['font=']})`)
    if (!calls.some(c => c[0] === 'setLineDash' && Array.isArray(c[1]) && c[1].length === 2)) problems.push('no dashed outline')
    const words = calls.filter(c => c[0] === 'fillText').map(c => c[1]).join(' ')
    if (words !== 'Your logo here') problems.push(`the words drawn are ${JSON.stringify(words)}`)
    const expWords = exp && Array.isArray(exp.drawn) ? exp.drawn.join(' ') : null
    if (expWords && Array.isArray(f.drawn) && f.drawn.join(' ') !== expWords) problems.push(`drawn ${JSON.stringify(f.drawn)} vs BEFORE ${JSON.stringify(exp.drawn)}`)
    if (exp && f.result !== exp.result) problems.push('the result is not the same kind (data:image/png)')
  } catch (e) { problems.push(`unreadable: ${e.message}`) }
  return { ok: problems.length === 0, problems }
}

const ENTRIES_1D2 = [
  { id: 'qr-crisp-1-poster', country: 'both', agent: 'qr-crisp-1 (30 Dec 2026)',
    what: '⚠️ RE-PINNED (qr-crisp-1, 30 December 2026): the QR poster is drawn at 4 pixels per poster unit (2000×2008): the code at 1600 px, the canvas scaled 4×, the code drawn with smoothing off and the logo with smoothing quality high; every other call the same. PRECISE.',
    views: id => /^poster\/(GB|US)\|qr\|poster\.(standard|branded|longName)$/.test(id),
    expect: posterExpect },
  { id: 'qr-crisp-1-placeholder', country: 'both', agent: 'qr-crisp-1 (30 Dec 2026)',
    what: '⚠️ RE-PINNED (qr-crisp-1, 30 December 2026): generateQRWithLogo at 320 px scales the plate from the 600 px design (padding 6 → 3.2, corners 8 → 4.27) so it looks the same at every size. STRUCTURAL: the code, the plate where qrCentrePlate puts it, the dashed outline, "Your logo here" in #64748B.',
    views: id => /^poster\/(GB|US)\|qr\|withLogo\.placeholder$/.test(id),
    proveWith: (exp, f) => placeholderProve(exp, f) },
  { id: 'qr-crisp-1-show-qr', country: 'both', agent: 'qr-crisp-1 (30 Dec 2026)', smokeOnly: true,
    what: '⚠️ RE-PINNED (qr-crisp-1, 30 December 2026): the dashboard\'s full-screen code is generateQRWithLogoSVG(url, logo, placeholder) — the same call without the 600 px size. PRECISE.',
    views: id => /^smoke-dash\/(GB|US)\|handler\|showQr(\|demo)?$/.test(id),
    expect: showQrExpect },
]

module.exports = { ENTRIES_1D2, posterExpect, showQrExpect, placeholderProve, plateAt }
