#!/usr/bin/env node
// scripts/qr-crisp-1.cjs — qr-crisp-1 (30 December 2026, docs/qr-crisp-1-report.md). SHARP QR CODES: the OLD generator
// (lib/generateQRCode.ts at d42fe079, before this round) against the NEW one (the working tree), run in a real browser.
//
//   • resolution: the dashboard's full-screen code (old 600×600 PNG → new SVG), the poster download (old 500×502 → new 2000×2008),
//     the private link's code (old 600 → new 1200, the size PrivateLinkPanel now asks for);
//   • the logo: the pixel size it is drawn at, and its SHAPE — a 1600×1280 logo (Pizzeria Gusto's shape), a 1080 square
//     (Pizza Pasta Mondo's), a tall transparent 600×1200, and a 3000×3000 (over the 2048 px embed limit, so redrawn at 1024);
//   • scanning: every code decoded with jsQR (a QR decoder, not the eye) at small and large sizes, and it must give back the URL;
//   • the same look: the new SVG drawn at 600 px against the old 600 px PNG — the modules outside the plate are the same pixels, the
//     plate is the same size and place (29% of the code), the colours and the 2-module margin are the same; the demo's
//     "Your logo here"; a plain code (no logo, no placeholder) is the qrcode SVG untouched.
// Needs no dev server: the two files are bundled here (esbuild) and loaded into ONE headless Chromium, closed at the end; the logos
// are made up here and served from a made-up host inside the browser. Nothing leaves this machine.
//   node scripts/qr-crisp-1.cjs            (OUT=<dir> also writes the decoded images there)
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const sharp = require(require.resolve('sharp', { paths: [REPO] }))
const jsQR = require(require.resolve('jsqr', { paths: [REPO] }))
const { PNG } = require(require.resolve('pngjs', { paths: [REPO] }))
const esbuild = require(require.resolve('esbuild', { paths: [REPO] }))
const BEFORE_COMMIT = 'd42fe079'   // the last commit before qr-crisp-1
const OUT = process.env.OUT ? path.resolve(process.env.OUT) : null
if (OUT) fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const URL_ = 'https://www.hatchgrab.com/o/test-kitchen'
const HOST = 'https://qr-check.test'

// ── the two generators, bundled for the browser ─────────────────────────────────────────────────────────────────────────
const CACHE = path.join(REPO, 'node_modules/.cache/qr-crisp-1'); fs.mkdirSync(CACHE, { recursive: true })
const beforeTs = path.join(CACHE, 'generateQRCode.before.ts')
fs.writeFileSync(beforeTs, execFileSync('git', ['show', `${BEFORE_COMMIT}:lib/generateQRCode.ts`], { cwd: REPO }))
const bundle = (entry, name) => esbuild.buildSync({ entryPoints: [entry], bundle: true, format: 'iife', globalName: name, platform: 'browser', write: false, absWorkingDir: REPO, nodePaths: [path.join(REPO, 'node_modules')], logLevel: 'silent' }).outputFiles[0].text

// ── made-up logos ────────────────────────────────────────────────────────────────────────────────────────────────────────
const svgLogo = (w, h, bg, fg) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${bg ? `<rect width="${w}" height="${h}" fill="${bg}"/>` : ''}
<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w * 0.45}" ry="${h * 0.45}" fill="${fg}"/><rect x="${w * 0.2}" y="${h * 0.46}" width="${w * 0.6}" height="${h * 0.08}" fill="#ffffff"/>
<rect x="${w * 0.46}" y="${h * 0.2}" width="${w * 0.08}" height="${h * 0.6}" fill="#ffffff"/></svg>`)
const LOGO_SPECS = {
  square: { w: 1080, h: 1080, type: 'image/png', make: () => sharp(svgLogo(1080, 1080, '#111827', '#F59E0B')).png().toBuffer() },
  wide: { w: 1600, h: 1280, type: 'image/jpeg', make: () => sharp(svgLogo(1600, 1280, '#FFFFFF', '#166534')).jpeg({ quality: 92 }).toBuffer() },
  tall: { w: 600, h: 1200, type: 'image/png', make: () => sharp(svgLogo(600, 1200, null, '#1D4ED8')).png().toBuffer() },
  huge: { w: 3000, h: 3000, type: 'image/png', make: () => sharp(svgLogo(3000, 3000, '#FFFFFF', '#B91C1C')).png().toBuffer() },
  // stored without an image type (an upload whose browser gave no file.type): still drawn, embedded re-encoded as PNG
  untyped: { w: 800, h: 400, type: 'application/octet-stream', make: () => sharp(svgLogo(800, 400, '#FFFFFF', '#7C3AED')).png().toBuffer() },
}
// not an image at all, though labelled one: no logo — the plain code, as the old code gave
const CORRUPT = Buffer.from('this is not a picture')

// The module grid of a code drawn `px` pixels across at (ox, oy) with the 2-module margin: the colour at each module's CENTRE.
// Two drawings of the same code agree on every module however their edges round — the fair test of "the same code, the same look".
const QRLIB = require(require.resolve('qrcode', { paths: [REPO] }))
const MODULES = QRLIB.create(URL_, { errorCorrectionLevel: 'H' }).modules.size + 4
function moduleGrid(P, ox, oy, px) {
  const k = px / MODULES, out = []
  for (let j = 0; j < MODULES; j++) for (let i = 0; i < MODULES; i++) {
    const x = Math.floor(ox + (i + 0.5) * k), y = Math.floor(oy + (j + 0.5) * k)
    out.push(P.data[(y * P.width + x) * 4] < 128 ? 1 : 0)
  }
  return out
}
function decodePng(buf) {
  const png = PNG.sync.read(buf)
  const r = jsQR(new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.length), png.width, png.height, { inversionAttempts: 'dontInvert' })
  return { text: r ? r.data : null, width: png.width, height: png.height }
}

;(async () => {
  const LOGOS = {}
  for (const [k, s] of Object.entries(LOGO_SPECS)) LOGOS[k] = await s.make()
  const before = bundle(beforeTs, 'QRB'), after = bundle(path.join(REPO, 'lib/generateQRCode.ts'), 'QRA')
  const browser = await pw[process.env.ENGINE || 'chromium'].launch()   // ENGINE=webkit: Safari's and the iPhone app's engine
  try {
    const ctx = await browser.newContext({ deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    await page.route(`${HOST}/**`, route => {
      const u = new URL(route.request().url())
      const m = /^\/logo\/(\w+)$/.exec(u.pathname)
      if (m && LOGOS[m[1]]) return route.fulfill({ status: 200, contentType: LOGO_SPECS[m[1]].type, body: LOGOS[m[1]] })
      if (m && m[1] === 'corrupt') return route.fulfill({ status: 200, contentType: 'image/png', body: CORRUPT })
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!DOCTYPE html><html><body></body></html>' })
    })
    await page.goto(`${HOST}/`)
    // Every drawImage is recorded: the source's own size, the rect it is drawn into, and the canvas transform — so the logo's
    // DRAWN size in device pixels is measured, not inferred from the code.
    await page.evaluate(() => {
      window.__draws = []
      const orig = CanvasRenderingContext2D.prototype.drawImage
      CanvasRenderingContext2D.prototype.drawImage = function (img, ...a) {
        if (a.length >= 4) { const tr = this.getTransform(); window.__draws.push({ sw: img.naturalWidth || img.width, sh: img.naturalHeight || img.height, dw: a[a.length - 2] * tr.a, dh: a[a.length - 1] * tr.d, canvas: [this.canvas.width, this.canvas.height] }) }
        return orig.call(this, img, ...a)
      }
      // a data URL (PNG or SVG) → a PNG of `w`×`h` pixels, drawn the way a browser shows it at that size
      window.__raster = async (src, w, h) => {
        const img = new Image(); img.decoding = 'sync'
        await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('image did not load')); img.src = src })
        const c = document.createElement('canvas'); c.width = w; c.height = h || w
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'
        g.drawImage(img, 0, 0, c.width, c.height)
        return { png: c.toDataURL('image/png'), natural: [img.naturalWidth, img.naturalHeight] }
      }
    })
    await page.addScriptTag({ content: before }); await page.addScriptTag({ content: after })
    const run = (expr) => page.evaluate(async (e) => { window.__draws = []; const out = await (0, eval)(e); return { out, draws: window.__draws } }, expr)
    const raster = async (src, w, h) => { const r = await page.evaluate(([s, a, b]) => window.__raster(s, a, b), [src, w, h]); return { buf: Buffer.from(r.png.split(',')[1], 'base64'), natural: r.natural } }
    const scan = async (label, src, widths, aspect = 1) => {
      const res = []
      for (const w of widths) {
        const { buf } = await raster(src, w, Math.round(w * aspect))
        const d = decodePng(buf)
        if (OUT) fs.writeFileSync(path.join(OUT, `${label.replace(/[^a-z0-9]+/gi, '-')}-${w}.png`), buf)
        res.push([w, d.text])
      }
      t(`${label}: decodes to ${URL_} at ${widths.join(', ')} px wide`, res.every(([, x]) => x === URL_), res)
      return res
    }
    const logoDraw = (draws, k) => draws.find(d => d.sw === LOGO_SPECS[k].w && d.sh === LOGO_SPECS[k].h)
    const ratio = (w, h) => +(w / h).toFixed(4)
    const report = { fullscreen: {}, poster: {}, privateLink: {} }

    // ══ THE DASHBOARD'S FULL-SCREEN CODE ════════════════════════════════════════════════════════════════════════════════
    head('the dashboard\'s full-screen code — old generateQRWithLogo(url, logo, 600) vs new generateQRWithLogoSVG(url, logo)')
    for (const k of Object.keys(LOGO_SPECS)) {
      const L = LOGO_SPECS[k], logo = `${HOST}/logo/${k}`
      const o = await run(`QRB.generateQRWithLogo(${JSON.stringify(URL_)}, ${JSON.stringify(logo)}, 600)`)
      const od = logoDraw(o.draws, k)
      const oNat = (await raster(o.out, 600)).natural
      const n = await run(`QRA.generateQRWithLogoSVG(${JSON.stringify(URL_)}, ${JSON.stringify(logo)})`)
      const svg = decodeURIComponent(n.out.split(',').slice(1).join(','))
      const im = /<image href="([^"]+)" x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"[^>]*data-logo-natural="(\d+)x(\d+)"/.exec(svg)
      const vb = Number((/viewBox="0 0 (\d+)/.exec(svg) || [])[1])
      const plate = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)" fill="#ffffff"\/>/.exec(svg)
      const embedded = im ? im[1].slice(0, 30) : null
      const embeddedPx = im ? await page.evaluate(async (h) => { const i = new Image(); await new Promise(r => { i.onload = r; i.onerror = r; i.src = h.replace(/&amp;/g, '&') }); return [i.naturalWidth, i.naturalHeight] }, im[1]) : null
      const box = im ? { w: +im[4], h: +im[5] } : null
      report.fullscreen[k] = {
        logo: `${L.w}×${L.h}`,
        before: { output: `PNG ${oNat[0]}×${oNat[1]}`, logoDrawnPx: od ? [Math.round(od.dw), Math.round(od.dh)] : null, logoRatio: od ? ratio(od.dw, od.dh) : null },
        after: { output: 'SVG (vector)', bytes: svg.length, embeddedImagePx: embeddedPx, embedded: embedded && embedded.replace(/;base64.*/, ''), logoBoxShare: box ? [+(box.w / vb).toFixed(4), +(box.h / vb).toFixed(4)] : null, logoRatio: box ? ratio(box.w, box.h) : null },
        sourceRatio: ratio(L.w, L.h),
      }
      t(`${k} ${L.w}×${L.h}: OLD squashed it into a square (drawn ${od ? `${Math.round(od.dw)}×${Math.round(od.dh)}` : '?'} on a 600 px PNG)`, !!od && Math.round(od.dw) === 174 && Math.round(od.dh) === 174, od)
      t(`${k}: NEW is an SVG with the logo embedded as a data URL (${embedded ? embedded.replace(/;base64.*/, '') : 'none'}), its proportions kept (${box ? `${box.w.toFixed(2)}×${box.h.toFixed(2)} modules, ratio ${ratio(box.w, box.h)}` : '—'} vs ${ratio(L.w, L.h)})`,
        n.out.startsWith('data:image/svg+xml') && !!im && /^data:image\//.test(im[1]) && Math.abs(ratio(box.w, box.h) - ratio(L.w, L.h)) < 0.01, { im: im && im.slice(2) })
      t(`${k}: NEW logo fits INSIDE the 29% box (long side ${box ? (Math.max(box.w, box.h) / vb).toFixed(4) : '—'} of the code), the plate is 29% + 2 × 1% of padding, corners 8/600`,
        !!box && Math.abs(Math.max(box.w, box.h) / vb - 0.29) < 0.0005 && !!plate && Math.abs(+plate[3] / vb - (174 + 12) / 600) < 0.0005 && Math.abs(+plate[1] / vb - (300 - 93) / 600) < 0.0005 && Math.abs(+plate[5] / vb - 8 / 600) < 0.0005, { plate: plate && plate.slice(1), vb })
      if (k === 'untyped') t(`untyped: stored as ${L.type}, embedded re-encoded as image/png (${embedded})`, !!embedded && embedded.startsWith('data:image/png'))
      t(`${k}: NEW embeds the ORIGINAL pixels (${embeddedPx ? embeddedPx.join('×') : '—'}) — or, over 2048 px, a 1024 px copy`,
        !!embeddedPx && (k === 'huge' ? Math.max(...embeddedPx) === 1024 : embeddedPx[0] === L.w && embeddedPx[1] === L.h), embeddedPx)
      await scan(`fullscreen OLD ${k}`, o.out, [160, 600])
      await scan(`fullscreen NEW ${k}`, n.out, [120, 160, 300, 600, 1200, 2400])
    }
    // the same look: new drawn at 600 against old at 600, outside the plate
    {
      const logo = `${HOST}/logo/square`
      const o = await run(`QRB.generateQRWithLogo(${JSON.stringify(URL_)}, ${JSON.stringify(logo)}, 600)`)
      const n = await run(`QRA.generateQRWithLogoSVG(${JSON.stringify(URL_)}, ${JSON.stringify(logo)})`)
      const A = PNG.sync.read((await raster(o.out, 600)).buf), B = PNG.sync.read((await raster(n.out, 600)).buf)
      let diff = 0, total = 0, darkA = null
      // module centres, outside the plate (the plate covers the middle 31% of the code)
      const gA = moduleGrid(A, 0, 0, 600), gB = moduleGrid(B, 0, 0, 600)
      const plateLo = Math.floor(MODULES * (300 - 93) / 600), plateHi = Math.ceil(MODULES * (300 + 93) / 600)
      for (let j = 0; j < MODULES; j++) for (let i = 0; i < MODULES; i++) {
        if (i >= plateLo && i < plateHi && j >= plateLo && j < plateHi) continue
        total++; if (gA[j * MODULES + i] !== gB[j * MODULES + i]) diff++
      }
      for (let q = 0; q < 600 * 600 && darkA === null; q++) if (A.data[q * 4] < 128) darkA = [A.data[q * 4], A.data[q * 4 + 1], A.data[q * 4 + 2]]
      report.sameLook = { modulesCompared: total, differing: diff }
      t(`the same look: outside the plate, the new SVG at 600 px and the old PNG agree on every module (${total - diff} of ${total}, sampled at module centres)`, diff === 0, report.sameLook)
      t(`the same colours: modules #0f172a on #ffffff (old ${darkA ? darkA.join(',') : '—'})`, !!darkA && darkA.join(',') === '15,23,42' && /stroke="#0f172a"/.test(decodeURIComponent(n.out)) && /fill="#ffffff"/.test(decodeURIComponent(n.out)))
      const vb = Number((/viewBox="0 0 (\d+)/.exec(decodeURIComponent(n.out)) || [])[1])
      t(`the 2-module margin: the SVG is ${vb} modules across = the code's ${vb - 4} + 2 + 2`, vb === MODULES)
    }
    // the demo placeholder, and the plain code
    {
      const o = await run(`QRB.generateQRWithLogo(${JSON.stringify(URL_)}, null, 600, 'Your logo here')`)
      const n = await run(`QRA.generateQRWithLogoSVG(${JSON.stringify(URL_)}, null, 'Your logo here')`)
      const svg = decodeURIComponent(n.out.split(',').slice(1).join(','))
      const tspans = [...svg.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(m => m[1])
      t(`the demo's "Your logo here": a dashed outline (stroke #CBD5E1, dasharray) and the words in #64748B, wrapped (${JSON.stringify(tspans)})`,
        /stroke="#CBD5E1"/.test(svg) && /stroke-dasharray=/.test(svg) && /fill="#64748B"/.test(svg) && tspans.join(' ') === 'Your logo here' && tspans.length >= 2, svg.slice(-700))
      await scan('placeholder OLD', o.out, [160, 600])
      await scan('placeholder NEW', n.out, [120, 160, 600, 2400])
      const plainNew = await run(`QRA.generateQRWithLogoSVG(${JSON.stringify(URL_)}, null, null)`)
      t('a plain code (no logo, no placeholder) is qrcode\'s SVG with nothing added', plainNew.out.startsWith('data:image/svg+xml') && !/<g shape-rendering/.test(decodeURIComponent(plainNew.out)))
      await scan('plain NEW', plainNew.out, [120, 600])
      const missing = await run(`QRA.generateQRWithLogoSVG(${JSON.stringify(URL_)}, ${JSON.stringify(`${HOST}/logo/none`)}, null)`)
      t('a logo that will not load: the plain code, no empty plate', !/<g shape-rendering/.test(decodeURIComponent(missing.out)))
      const corrupt = await run(`QRA.generateQRWithLogoSVG(${JSON.stringify(URL_)}, ${JSON.stringify(`${HOST}/logo/corrupt`)}, null)`)
      t('a "logo" that is not a picture (labelled image/png): the plain code, no empty plate', !/<g shape-rendering/.test(decodeURIComponent(corrupt.out)))
    }

    // ══ THE POSTER (Manage › Settings › QR code: preview, enlarged view, download) ═══════════════════════════════════════
    head('the poster — old generateQRCodePNG (500×502) vs new (scale 4 → 2000×2008; scale 1 for the previews)')
    for (const k of ['square', 'wide', 'tall']) {
      const L = LOGO_SPECS[k], logo = `${HOST}/logo/${k}`
      const args = JSON.stringify({ url: URL_, logoUrl: logo, truckName: 'Pizza Kitchen' })
      const o = await run(`QRB.generateQRCodePNG(${args})`)
      const n = await run(`QRA.generateQRCodePNG(${args})`)
      const p1 = await run(`QRA.generateQRCodePNG({ ...${args}, scale: 1 })`)
      const oN = (await raster(o.out, 10)).natural, nN = (await raster(n.out, 10)).natural, pN = (await raster(p1.out, 10)).natural
      const od = logoDraw(o.draws, k), nd = logoDraw(n.draws, k)
      report.poster[k] = { logo: `${L.w}×${L.h}`, before: { output: `${oN[0]}×${oN[1]}`, logoDrawnPx: od && [Math.round(od.dw), Math.round(od.dh)] }, after: { output: `${nN[0]}×${nN[1]}`, logoDrawnPx: nd && [Math.round(nd.dw), Math.round(nd.dh)], preview: `${pN[0]}×${pN[1]}` } }
      t(`${k}: old ${oN.join('×')} with the logo at ${od ? `${Math.round(od.dw)}×${Math.round(od.dh)}` : '?'} → new ${nN.join('×')} with it at ${nd ? `${Math.round(nd.dw)}×${Math.round(nd.dh)}` : '?'} (ratio ${nd ? ratio(nd.dw, nd.dh) : '—'} vs ${ratio(L.w, L.h)})`,
        oN.join() === '500,502' && nN.join() === '2000,2008' && pN.join() === '500,502' && !!nd && Math.abs(Math.max(nd.dw, nd.dh) - 464) < 0.5 && Math.abs(ratio(nd.dw, nd.dh) - ratio(L.w, L.h)) < 0.01, { od, nd })
      const qrDraw = n.draws.find(d => d.sw === 1600 && d.sh === 1600)
      t(`${k}: the new poster's modules are drawn 1:1 (a 1600 px code into 1600 device px — never enlarged)`, !!qrDraw && Math.round(qrDraw.dw) === 1600, n.draws.map(d => [d.sw, d.sh, Math.round(d.dw), Math.round(d.dh)]))
      await scan(`poster OLD ${k}`, o.out, [250, 500], 502 / 500)
      await scan(`poster NEW ${k}`, n.out, [200, 250, 500, 1000, 2000], 502 / 500)
    }
    {
      // the layout is the same: the new 2000 px poster shrunk to 500 against the old 500, pixel for pixel outside the logo box
      const args = JSON.stringify({ url: URL_, logoUrl: null, truckName: 'Pizza Kitchen' })
      const o = await run(`QRB.generateQRCodePNG(${args})`)
      const n = await run(`QRA.generateQRCodePNG(${args})`)
      const A = PNG.sync.read((await raster(o.out, 500, 502)).buf), B = PNG.sync.read((await raster(n.out, 500, 502)).buf)
      const gA = moduleGrid(A, 50, 30, 400), gB = moduleGrid(B, 50, 30, 400)
      const diff = gA.filter((v, i) => v !== gB[i]).length, total = gA.length
      t(`the poster's layout is unchanged: the new poster (shrunk to 500) has the code in the same place, every module the same (${total - diff} of ${total} module centres)`, diff === 0, { diff, total })
      // the text strip: dark pixels in the strip, both, roughly the same place
      const darkCols = (P, w) => { const xs = []; for (let y = 440; y < 500; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (P.data[i] < 160) xs.push(x) } return xs.length ? [Math.min(...xs), Math.max(...xs)] : null }
      const a = darkCols(A, 500), b = darkCols(B, 500)
      t(`the text strip: truck name and "Powered by HatchGrab" span the same width (old ${a}, new ${b})`, !!a && !!b && Math.abs(a[0] - b[0]) <= 3 && Math.abs(a[1] - b[1]) <= 3, { a, b })
      t('the poster geometry export is unchanged (QR_POSTER, posterLogoRect)', await page.evaluate(() => JSON.stringify(QRA.QR_POSTER) === JSON.stringify(QRB.QR_POSTER) && JSON.stringify(QRA.posterLogoRect()) === JSON.stringify(QRB.posterLogoRect())))
    }

    // ══ THE PRIVATE LINK'S CODE (PrivateLinkPanel: shown, downloaded, printed on the table cards) ══════════════════════════
    head('the private link\'s code — generateQRWithLogo: old (600) vs new (1200, as PrivateLinkPanel now asks)')
    for (const k of ['square', 'wide']) {
      const L = LOGO_SPECS[k], logo = `${HOST}/logo/${k}`
      const o = await run(`QRB.generateQRWithLogo(${JSON.stringify(URL_)}, ${JSON.stringify(logo)}, 600)`)
      const n = await run(`QRA.generateQRWithLogo(${JSON.stringify(URL_)}, ${JSON.stringify(logo)}, 1200)`)
      const od = logoDraw(o.draws, k), nd = logoDraw(n.draws, k)
      const nN = (await raster(n.out, 10)).natural
      report.privateLink[k] = { before: { output: '600×600', logoDrawnPx: od && [Math.round(od.dw), Math.round(od.dh)] }, after: { output: `${nN[0]}×${nN[1]}`, logoDrawnPx: nd && [Math.round(nd.dw), Math.round(nd.dh)] } }
      t(`${k}: new PNG ${nN.join('×')}, the logo ${nd ? `${Math.round(nd.dw)}×${Math.round(nd.dh)}` : '?'} — inside the 348 px box, proportions kept (was ${od ? `${Math.round(od.dw)}×${Math.round(od.dh)}` : '?'})`,
        nN.join() === '1200,1200' && !!nd && Math.abs(Math.max(nd.dw, nd.dh) - 348) < 0.5 && Math.abs(ratio(nd.dw, nd.dh) - ratio(L.w, L.h)) < 0.01, nd)
      await scan(`private link NEW ${k}`, n.out, [150, 300, 1200])
    }
    {
      const n = await run(`QRA.generateQRWithLogo(${JSON.stringify(URL_)}, null, 320, 'Your logo here')`)
      await scan('generateQRWithLogo placeholder NEW', n.out, [160, 320])
    }
    t('no page error in the browser', errors.length === 0, errors)
    fs.writeFileSync(path.join(CACHE, 'measure.json'), JSON.stringify(report, null, 2))
    if (OUT) fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(report, null, 2))
    head('measured')
    console.log(JSON.stringify(report, null, 1).slice(0, 4000))
  } finally { await browser.close() }
  console.log(`\n${fail ? '✗' : '✅'} qr-crisp-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
