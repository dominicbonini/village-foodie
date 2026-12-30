import QRCode from 'qrcode'

interface QRCodeOptions {
  url: string
  logoUrl?: string | null
  truckName: string
  /** languages-1: the attribution line in the truck's language (`manageSettings.qrPoweredBy`); English when absent. */
  poweredBy?: string
  /**
   * qr-crisp-1 (30 December 2026): device pixels per poster unit. The poster is LAID OUT on its 500×502 grid (`QR_POSTER`) and
   * DRAWN at this many pixels per unit — 4 (2000×2008) for the enlarged view and the download, so the printed file holds the logo
   * at 464 px instead of 116. The Settings previews pass 1: they are shrunk to a small square anyway (see Manage's `PREVIEW_PX`).
   */
  scale?: number
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  width: number, height: number,
  radius: number
) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.lineTo(x + width - radius, y)
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius)
  ctx.lineTo(x + width, y + height - radius)
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height)
  ctx.lineTo(x + radius, y + height)
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius)
  ctx.lineTo(x, y + radius)
  ctx.quadraticCurveTo(x, y, x + radius, y)
  ctx.closePath()
}

// Fetch an external image as a same-origin blob URL to avoid canvas CORS taint.
async function loadImageViaBlobUrl(url: string): Promise<HTMLImageElement | null> {
  const loaded = await loadLogo(url)
  return loaded ? loaded.img : null
}

/**
 * ── qr-crisp-1: THE LOGO, FETCHED ONCE, AS ITS ORIGINAL BYTES. ─────────────────────────────────────────────────────────────
 * The stored logo is the operator's original upload — Manage's uploadLogo PUTs the file as chosen, nothing shrinks or
 * recompresses it (Pizza Pasta Mondo's is 1080×1080, Pizzeria Gusto's 1600×1280). It is fetched as a blob, so nothing drawn
 * from it taints a canvas, and decoded once for its real size. `blob` is kept for the SVG, which embeds it as a data URL.
 * ⚠️ DECODED FROM A blob: URL, AND FROM A data: URL WHEN THAT FAILS. Playwright's WebKit would not decode a blob: URL on the
 * dashboard (it decodes the same bytes as a data: URL and as an ImageBitmap); neither taints a canvas. A logo that decodes neither
 * way is no logo — the plain code, as before.
 */
async function loadLogo(url: string): Promise<{ img: HTMLImageElement; blob: Blob } | null> {
  try {
    const resp = await fetch(url)
    if (!resp.ok) return null
    const blob = await resp.blob()
    const blobUrl = URL.createObjectURL(blob)
    let img = await decodeImage(blobUrl)
    URL.revokeObjectURL(blobUrl)
    if (!img) { const dataUrl = await blobToDataUrl(blob); img = dataUrl ? await decodeImage(dataUrl) : null }
    return img ? { img, blob } : null
  } catch {
    return null
  }
}

function decodeImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

/**
 * ── qr-crisp-1: THE LOGO FITS INSIDE ITS BOX, IT IS NEVER STRETCHED. ──────────────────────────────────────────────────────
 * Every QR with a logo drew it into a fixed SQUARE, so a 1600×1280 logo was squeezed to 80% of its width. This is the largest
 * rect with the logo's own proportions that fits inside the box, centred in it — a square logo fills the box exactly as before.
 */
export function fitInside(naturalW: number, naturalH: number, box: { x: number; y: number; size: number }) {
  if (!(naturalW > 0) || !(naturalH > 0)) return { x: box.x, y: box.y, w: box.size, h: box.size }
  const k = Math.min(box.size / naturalW, box.size / naturalH)
  const w = naturalW * k, h = naturalH * k
  return { x: box.x + (box.size - w) / 2, y: box.y + (box.size - h) / 2, w, h }
}

/**
 * ── qr-crisp-1: THE FULL-SCREEN CODE'S CENTRE PLATE, IN ONE PLACE. ────────────────────────────────────────────────────────
 * The values `generateQRWithLogo` always used on its 600 px canvas — a logo box of 29% of the code (174 px), 6 px of white
 * round it, corners of 8 — stated per pixel of a `size`-pixel code so the SVG (sized in modules) and the PNG draw the SAME plate.
 */
export function qrCentrePlate(size: number) {
  const u = size / 600
  const logoSize = Math.round(600 * 0.29) * u     // 174 at 600 — the old Math.round(size * 0.29)
  const padding = 6 * u
  const c = size / 2
  return {
    logo: { x: c - logoSize / 2, y: c - logoSize / 2, size: logoSize },
    plate: { x: c - logoSize / 2 - padding, y: c - logoSize / 2 - padding, size: logoSize + padding * 2, radius: 8 * u },
    /** the "Your logo here" placeholder's dashed outline, text and wrap width (demo only) */
    dash: { width: Math.max(2, Math.round(600 * 0.005)) * u, on: Math.round(600 * 0.02) * u, off: Math.round(600 * 0.015) * u, radius: 6 * u },
    fontPx: Math.round(logoSize / u * 0.16) * u,
  }
}

const QR_DARK = '#0f172a'
const QR_LIGHT = '#ffffff'

/** "Your logo here" broken on spaces so it stacks inside the plate (measured with the same font the drawing uses). */
function wrapPlaceholder(text: string, fontPx: number, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  let cur = ''
  for (const w of text.split(' ')) {
    const next = cur ? `${cur} ${w}` : w
    if (measure(next) > maxWidth && cur) { lines.push(cur); cur = w }
    else cur = next
  }
  if (cur) lines.push(cur)
  void fontPx
  return lines
}
const PLACEHOLDER_FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif'

// QR + centred logo composite — no branding strip, as a PNG of `size` pixels.
/**
 * QR with the branded centre plate, as a PNG.
 *
 * qr-crisp-1: now used for the PRIVATE LINK's code (components/manage/PrivateLinkPanel.tsx — its download and its printed table
 * cards); the dashboard's full-screen code is `generateQRWithLogoSVG` below. Same plate, same colours, same 2-module margin; the
 * logo now fits inside its box (`fitInside`) and is drawn with high-quality smoothing.
 *
 * `placeholderText` (demo only) draws the plate with TEXT where the logo would go — "Your logo here". It
 * shows off the branded-QR feature and hints at what signing up gets them, without faking a logo they
 * don't have. Ignored when a real logoUrl is supplied.
 */
export async function generateQRWithLogo(
  url: string,
  logoUrl: string | null | undefined,
  size = 600,
  placeholderText?: string | null,
): Promise<string> {
  const qrDataUrl = await QRCode.toDataURL(url, {
    width: size,
    margin: 2,
    color: { dark: QR_DARK, light: QR_LIGHT },
    errorCorrectionLevel: 'H',
  })

  // Plain QR only when there's neither a logo NOR a placeholder to draw.
  if (!logoUrl && !placeholderText) return qrDataUrl

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return qrDataUrl
  canvas.width = size
  canvas.height = size

  const qrImg = new Image()
  await new Promise<void>(resolve => { qrImg.onload = () => resolve(); qrImg.src = qrDataUrl })
  ctx.drawImage(qrImg, 0, 0, size, size)

  const logo = logoUrl ? await loadImageViaBlobUrl(logoUrl) : null
  if (!logo && !placeholderText) return qrDataUrl

  const g = qrCentrePlate(size)
  ctx.fillStyle = QR_LIGHT
  roundRect(ctx, g.plate.x, g.plate.y, g.plate.size, g.plate.size, g.plate.radius)
  ctx.fill()

  if (logo) {
    const r = fitInside(logo.naturalWidth, logo.naturalHeight, g.logo)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(logo, r.x, r.y, r.w, r.h)
  } else if (placeholderText) {
    // Dashed outline + centred text, sized to the same plate the logo would occupy. Error correction is
    // 'H', so the centre can be covered without harming scannability — same budget the logo uses.
    ctx.save()
    ctx.strokeStyle = '#CBD5E1'
    ctx.lineWidth = g.dash.width
    ctx.setLineDash([g.dash.on, g.dash.off])
    roundRect(ctx, g.logo.x, g.logo.y, g.logo.size, g.logo.size, g.dash.radius)
    ctx.stroke()
    ctx.setLineDash([])

    ctx.fillStyle = '#64748B'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const fontPx = Math.round(g.fontPx)   // whole pixels, as before (28 at 600, 56 at 1200)
    ctx.font = `600 ${fontPx}px ${PLACEHOLDER_FONT}`
    const lines = wrapPlaceholder(placeholderText, fontPx, g.logo.size * 0.82, s => ctx.measureText(s).width)
    const lineH = fontPx * 1.25
    const startY = size / 2 - ((lines.length - 1) * lineH) / 2
    lines.forEach((ln, i) => ctx.fillText(ln, size / 2, startY + i * lineH))
    ctx.restore()
  }

  return canvas.toDataURL('image/png')
}

const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise(resolve => {
    const r = new FileReader()
    r.onload = () => resolve(typeof r.result === 'string' ? r.result : null)
    r.onerror = () => resolve(null)
    r.readAsDataURL(blob)
  })
}

/**
 * The logo as a data URL for the SVG. ⚠️ THE ORIGINAL BYTES, UNLESS THEY ARE HUGE: a logo over 2 MB, or over 2048 px on its
 * long side, is redrawn once at 1024 px on its long side (PNG, so a transparent logo stays transparent). 1024 px is still more
 * than twice what the plate ever shows — 29% of 85vmin is about 250 CSS px on the largest tablet, ~500 device px at 2× — so
 * nothing visible is lost, and a 6 MB upload does not ride inside every full-screen code.
 */
async function logoDataUrl(loaded: { img: HTMLImageElement; blob: Blob }): Promise<string | null> {
  const { img, blob } = loaded
  const long = Math.max(img.naturalWidth, img.naturalHeight)
  const typed = /^image\//.test(blob.type)
  if (typed && blob.size <= 2 * 1024 * 1024 && long <= 2048) return blobToDataUrl(blob)
  // too big — or stored without an image type, which an SVG would not show: redrawn once (at its own size when it is not big)
  const k = long > 2048 || blob.size > 2 * 1024 * 1024 ? Math.min(1, 1024 / long) : 1
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k))
  const ctx = c.getContext('2d')
  if (!ctx) return blobToDataUrl(blob)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}

/**
 * ── qr-crisp-1 (30 December 2026): THE DASHBOARD'S FULL-SCREEN CODE, AS AN SVG. ───────────────────────────────────────────
 * 🔴 WHY: it was a 600×600 PNG with a 174 px logo, shown at 85vmin — about 3× enlarged on a Retina tablet, so the logo went soft
 * however good the upload. An SVG is drawn at whatever size and density the screen has: the modules are `qrcode`'s own SVG
 * output and the logo is the ORIGINAL image, embedded as a data URL (an SVG shown in an <img> may not fetch anything, and a data
 * URL is not a fetch — nothing tainted, nothing blocked).
 * ✅ THE SAME LOOK: the same colours, error correction 'H', the 2-module margin, the white rounded plate at the same size and
 * position (`qrCentrePlate`, 29% of the code), and the demo's "Your logo here". The truck name and "Powered by HatchGrab" are
 * the dashboard's own lines under the image, unchanged. The one difference on purpose: the logo FITS INSIDE its box (`fitInside`).
 * Returns a `data:image/svg+xml` URL for an <img>.
 */
export async function generateQRWithLogoSVG(
  url: string,
  logoUrl: string | null | undefined,
  placeholderText?: string | null,
): Promise<string> {
  const svg = await QRCode.toString(url, {
    type: 'svg',
    width: 1000,          // the intrinsic size an <img> starts from; the page sizes it (85vmin) and the drawing follows
    margin: 2,
    color: { dark: QR_DARK, light: QR_LIGHT },
    errorCorrectionLevel: 'H',
  })
  const toUrl = (s: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`
  if (!logoUrl && !placeholderText) return toUrl(svg)

  const vb = /viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/.exec(svg)
  const n = vb ? Number(vb[1]) : 0
  if (!n) return toUrl(svg)

  const loaded = logoUrl ? await loadLogo(logoUrl) : null
  const href = loaded ? await logoDataUrl(loaded) : null
  if (!href && !placeholderText) return toUrl(svg)

  const g = qrCentrePlate(n)
  const f = (v: number) => String(Math.round(v * 10000) / 10000)
  // ⚠️ geometricPrecision on what is added: the QR's own `crispEdges` would draw the rounded plate with jagged corners.
  let centre = `<g shape-rendering="geometricPrecision"><rect x="${f(g.plate.x)}" y="${f(g.plate.y)}" width="${f(g.plate.size)}" height="${f(g.plate.size)}" rx="${f(g.plate.radius)}" fill="${QR_LIGHT}"/>`
  if (href && loaded) {
    const im = loaded.img
    const r = fitInside(im.naturalWidth, im.naturalHeight, g.logo)   // `meet` says the same, should a renderer re-fit it
    centre += `<image href="${xmlEscape(href)}" x="${f(r.x)}" y="${f(r.y)}" width="${f(r.w)}" height="${f(r.h)}" preserveAspectRatio="xMidYMid meet" data-logo-natural="${im.naturalWidth}x${im.naturalHeight}"/>`
  } else if (placeholderText) {
    const u = n / 600
    let measure: (s: string) => number = s => s.length * g.fontPx * 0.55
    const mc = document.createElement('canvas').getContext('2d')
    if (mc) { mc.font = `600 ${g.fontPx / u}px ${PLACEHOLDER_FONT}`; measure = s => mc.measureText(s).width * u }
    const lines = wrapPlaceholder(placeholderText, g.fontPx, g.logo.size * 0.82, measure)
    const lineH = g.fontPx * 1.25
    const startY = n / 2 - ((lines.length - 1) * lineH) / 2
    centre += `<rect x="${f(g.logo.x)}" y="${f(g.logo.y)}" width="${f(g.logo.size)}" height="${f(g.logo.size)}" rx="${f(g.dash.radius)}" fill="none" stroke="#CBD5E1" stroke-width="${f(g.dash.width)}" stroke-dasharray="${f(g.dash.on)} ${f(g.dash.off)}"/>`
    centre += `<text font-family="${xmlEscape(PLACEHOLDER_FONT)}" font-weight="600" font-size="${f(g.fontPx)}" fill="#64748B" text-anchor="middle" dominant-baseline="central">`
      + lines.map((ln, i) => `<tspan x="${f(n / 2)}" y="${f(startY + i * lineH)}">${xmlEscape(ln)}</tspan>`).join('') + '</text>'
  }
  centre += '</g>'
  return toUrl(svg.replace(/<\/svg>\s*$/, `${centre}</svg>`))
}

/**
 * ── 🔴 THE POSTER'S GEOMETRY, IN ONE PLACE. ────────────────────────────────────────────────────────
 * These were literals inside `generateQRCodePNG`. They are exported because the Manage settings card
 * draws a "Your logo here" placeholder into the SAME space on its preview, and a placeholder that is
 * not exactly logo-sized is a lie about what the operator will get — it would show them a hole of the
 * wrong size in the middle of their code.
 * ⚠️ THE VALUES ARE UNCHANGED. This names them; it does not alter a single pixel of the output.
 * qr-crisp-1: these are LAYOUT units. The poster is drawn at `scale` pixels per unit (4 for the download: 2000×2008).
 */
export const QR_POSTER = {
  qrX: 50,
  qrY: 30,
  qrSize: 400,
  stripHeight: 72,
  canvasWidth: 500,
  /** 502 — kept as the same sum the drawing code uses. */
  canvasHeight: 30 + 400 + 72,
  logoSize: 116,
  logoPadding: 6,
  logoRadius: 8,
} as const

/** qr-crisp-1: the download's pixels per poster unit — 2000×2008, the logo box 464 px (was 500×502 and 116 px). */
export const QR_POSTER_PRINT_SCALE = 4

/**
 * The exact rect the truck logo's WHITE BACKING occupies on the poster — which is the visible hole in
 * the QR pattern, and therefore the thing a placeholder must match. 128x128 at (186,166) on a 500x502
 * canvas.
 */
export function posterLogoRect() {
  const centreX = QR_POSTER.qrX + QR_POSTER.qrSize / 2
  const centreY = QR_POSTER.qrY + QR_POSTER.qrSize / 2
  const size = QR_POSTER.logoSize + QR_POSTER.logoPadding * 2
  return { x: centreX - size / 2, y: centreY - size / 2, size, radius: QR_POSTER.logoRadius }
}

export async function generateQRCodePNG({
  url,
  logoUrl,
  truckName,
  poweredBy = 'Powered by HatchGrab',
  scale = QR_POSTER_PRINT_SCALE,
}: QRCodeOptions): Promise<string> {
  const s = Math.max(1, Math.round(scale))
  // qr-crisp-1: the modules at the size they are drawn (1600 px at 4×) — drawn 1:1, never enlarged.
  const qrDataUrl = await QRCode.toDataURL(url, {
    width: QR_POSTER.qrSize * s,
    margin: 2,
    color: { dark: '#1C1C1E', light: '#FFFFFF' },
    errorCorrectionLevel: 'H',
  })

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas not supported')

  // QR drawn at x=50, y=30, 400×400 → bottom edge at y=430
  // Bottom strip: 50px for branding row
  // ⚠️ READ FROM `QR_POSTER`, NOT RESTATED — same values, one definition. See its note above.
  const { qrX, qrY, qrSize, stripHeight } = QR_POSTER
  canvas.width = QR_POSTER.canvasWidth * s
  canvas.height = (qrY + qrSize + stripHeight) * s  // 502 units
  // qr-crisp-1: everything below is in poster units; this one transform draws it at `s` pixels per unit.
  ctx.scale(s, s)

  // White background
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, QR_POSTER.canvasWidth, QR_POSTER.canvasHeight)

  // Draw QR pattern
  const qrImg = new Image()
  await new Promise<void>((resolve, reject) => {
    qrImg.onload = () => resolve()
    qrImg.onerror = reject
    qrImg.src = qrDataUrl
  })
  ctx.imageSmoothingEnabled = false   // 1:1 at every scale — a module edge stays a hard edge
  ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize)
  ctx.imageSmoothingEnabled = true

  // Truck logo centred over QR pattern — fetch via blob URL to avoid CORS taint
  if (logoUrl) {
    const logo = await loadImageViaBlobUrl(logoUrl)
    if (logo) {
      const logoSize = QR_POSTER.logoSize
      // Centre of QR pattern
      const centreX = qrX + qrSize / 2  // 250
      const centreY = qrY + qrSize / 2  // 230
      const logoX = centreX - logoSize / 2  // 192
      const logoY = centreY - logoSize / 2  // 172

      // White rounded square behind logo
      const padding = QR_POSTER.logoPadding
      ctx.fillStyle = '#FFFFFF'
      roundRect(ctx, logoX - padding, logoY - padding,
                logoSize + padding * 2, logoSize + padding * 2, QR_POSTER.logoRadius)
      ctx.fill()

      // qr-crisp-1: inside the box, in its own proportions; smoothed at high quality from the original.
      const r = fitInside(logo.naturalWidth, logo.naturalHeight, { x: logoX, y: logoY, size: logoSize })
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(logo, r.x, r.y, r.w, r.h)
    }
  }

  // Branding row — directly below QR, centred in 72px strip
  const brandingY = qrY + qrSize + 52  // y=482, text baseline

  // Truck name — bottom left, aligned with QR left edge
  ctx.fillStyle = '#1C1C1E'
  ctx.font = 'bold 22px Arial, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(truckName, qrX, brandingY)

  // HatchGrab branding — bottom right, aligned with QR right edge
  const rightX = qrX + qrSize  // 450

  // ── 🔴 THE WORDS, NOT THE MARK. ─────────────────────────────────────────────────────────────────
  // This drew the HatchGrab LOGO IMAGE, with this text as a fallback when the file failed to load.
  // The text is now the only path, by decision, 28 August 2026: on a printed poster beside the
  // operator's own name, a second logo reads as co-branding — two businesses on one sign — where the
  // words read as an attribution, which is what it is. Their name is the brand on their board.
  //
  // ✅ AND IT REMOVES A FAILURE MODE RATHER THAN ADDING ONE. The image path depended on fetching a PNG
  // through a blob URL at draw time; when that silently failed the poster fell back HERE anyway. One
  // path that always works replaces two paths where the better-looking one could vanish without notice.
  // ⚠️ `loadImageViaBlobUrl` is STILL USED for the truck's own logo above — this removes one caller.
  ctx.fillStyle = '#6B7280'
  ctx.font = '18px Arial, sans-serif'
  ctx.textAlign = 'right'
  ctx.fillText(poweredBy, rightX, brandingY)

  return canvas.toDataURL('image/png')
}
