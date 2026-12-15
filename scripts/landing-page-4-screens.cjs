#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-page-4-screens.cjs — landing-page-4 (9 December 2026, docs/landing-page-4-report.md)
// The new landing's footer (components/public/landing/LandingFooter.tsx — the live footer's copy with a phone layout) and the HatchGrab
// wordmark in the landing's orange (public/logos/hatchgrab-wordmark-landing[-white].svg) in the new header, the hero's tablet and the new
// footer; plus the header's links centred. On the running dev server's /dev/landing-preview. Run by hand: node
// scripts/landing-page-4-screens.cjs (BASE, default http://localhost:3000; the live landing on LIVE, default
// http://hatchgrab.localhost:3000/uk; it never starts a server). Writes docs/landing-page-4/ (screenshots + checks.json). FAILS when:
//   1 · a page does not answer 200; the new logo files' orange is not #F26B1D (navy / white unchanged); an original logo file's checksum
//       changed; the live footer component changed (git; the frame no longer guarded — site-look-1); the new header, the hero's tablet or the new footer does not use the new files;
//   2 · at 1440 / 768 / 390: something scrolls sideways; the new footer is missing or the live one shows; [≥ 760] the new footer differs from
//       the live footer anywhere but the wordmark (the live one painted in landing-page-11's navy #0F2440 / bottom line #8792A4 first); [390] the logo is not centred or not 32px tall, the two badges are not side by side in the
//       centre (10–14px apart) or a badge is stretched,
//       Product is not at the start, Company's centre not within 4px of the page centre, Legal's right edge not on the content edge, the
//       bottom line or the country pill not centred; the header's links not centred on the page (≥ 760);
//   3 · RTL (?country=ae) does not mirror the columns (Product at the end … Legal at the start); ?pseudo=1 overflows the footer;
//   4 · [Chromium] any layout shift loading and scrolling the preview;
//   5 · the live landing (LIVE, its footer included) differs from docs/landing-preview-1's screenshots of it, pixel for pixel.

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const http = require('http'); const crypto = require('crypto'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const OUT = process.env.OUT || path.join(REPO, 'docs/landing-page-4')   // landing-checks-refresh (10 Dec 2026): OUT overrides, so a re-run need not overwrite the round's evidence
const BASE = process.env.BASE || 'http://localhost:3000'
const LIVE = process.env.LIVE || 'http://hatchgrab.localhost:3000/uk'
const PREVIEW = `${BASE}/dev/landing-preview`
const NEWF = 'footer[data-new-footer]'
// the original logo files' SHA-256 before this work (landing-page-4) — they must never change
const ORIGINALS = {
  'public/logos/hatchgrab-wordmark.svg': '7540967babac74748cac35617fa0b01dd438e92ea29e3e6d9a7c4fbeb08ed3db',
  'public/logos/hatchgrab-wordmark-white.svg': '7da8a6359f112006658599ee322c46636c17ddf79e0a23f58ccb8cd5071f5733',
  'public/logos/hatchgrab-logo-white.png': '88d6652f269f26bc2fe01a0971a12f19e6e96ed6e70ae20b7805371631bb433b',
  'public/logos/hatchgrab-logo-white@1x.png': '1b40af3dfd82c90bdb9f14c12801b858e2947bb5914175017d7f40489c35f298',
  'public/logos/hatchgrab-logo.png': '5e09c74b558b189fa238f49587de5c2375921df528ce92d5255e9e0f224cc7aa',
  'public/logos/hatchgrab-logo@1x.png': '200e87ff7da5c8de0b59cb1a273037c0cbb7198f60ec0fbc488cf3c8166119cd',
}
fs.mkdirSync(OUT, { recursive: true })

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const get = url => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 240000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout')))
})

// the footer and header as laid out, read in the page
function footerLayout(sel) {
  const f = document.querySelector(sel); if (!f) return null
  const R = el => el.getBoundingClientRect(), cs = el => getComputedStyle(el)
  const wrap = f.querySelector('.foot-wrap'), wr = R(wrap), pad = parseFloat(cs(wrap).paddingLeft), padR = parseFloat(cs(wrap).paddingRight)
  const content = { left: wr.left + pad, right: wr.right - padR }, centre = (content.left + content.right) / 2
  const groups = [...f.querySelectorAll('.foot-group')]
  const span = g => { const links = [...g.children]; return { left: Math.min(...links.map(l => R(l).left)), right: Math.max(...links.map(l => R(l).right)), centre: (Math.min(...links.map(l => R(l).left)) + Math.max(...links.map(l => R(l).right))) / 2, align: cs(g).textAlign } }
  const badges = [...f.querySelectorAll('.foot-badge')].map(b => { const img = b.querySelector('img'); return { cell: +R(b).width.toFixed(1), w: +R(img).width.toFixed(2), h: +R(img).height.toFixed(2), ratio: +(R(img).width / R(img).height).toFixed(3), natural: +(+img.getAttribute('width') / +img.getAttribute('height')).toFixed(3) } })   // the artwork's own ratio, as StoreBadges reserves it (width × height attributes) — WebKit's naturalWidth for an SVG differs
  const logo = R(f.querySelector('.foot-logo')), base = R(f.querySelector('.foot-base')), cc = f.querySelector('.cc')
  const imgs = [...f.querySelectorAll('.foot-badge img')].map(R)
  return { dir: cs(f).direction, sw: document.documentElement.scrollWidth, content, centre, logoCentre: (logo.left + logo.right) / 2, logoH: +logo.height.toFixed(2),
    badgePairCentre: imgs.length ? (Math.min(...imgs.map(r => r.left)) + Math.max(...imgs.map(r => r.right))) / 2 : null, badgeGap: imgs.length === 2 ? +(Math.max(imgs[0].left, imgs[1].left) - Math.min(imgs[0].right, imgs[1].right)).toFixed(1) : null, logoSrc: f.querySelector('.foot-logo').getAttribute('src'),
    groups: groups.map(span), badges, baseCentre: (base.left + base.right) / 2, baseAlign: cs(f.querySelector('.foot-base')).textAlign, ccCentre: cc ? (R(cc).left + R(cc).right) / 2 : null,
    live: [...document.querySelectorAll('.hg-landing > footer')].map(x => `${x.dataset.newFooter !== undefined ? 'new' : 'live'}:${cs(x).display}`) }
}

;(async () => {
  // ── 1 · files, pages ──
  for (const [file, sum] of Object.entries(ORIGINALS)) {
    const now = crypto.createHash('sha256').update(fs.readFileSync(path.join(REPO, file))).digest('hex')
    check('files', `${file} unchanged (${now.slice(0, 12)}…)`, now === sum, { now, sum })
  }
  for (const [file, want] of [['hatchgrab-wordmark-landing.svg', ['#16314F', '#F26B1D']], ['hatchgrab-wordmark-landing-white.svg', ['#F26B1D', '#FFFFFF']]]) {
    const svg = fs.readFileSync(path.join(REPO, 'public/logos', file), 'utf8')
    const fills = [...new Set(svg.match(/fill="#[0-9A-Fa-f]{6}"/g).map(x => x.slice(6, 13).toUpperCase()))].sort()
    const orig = fs.readFileSync(path.join(REPO, 'public/logos', file.replace('-landing', '')), 'utf8').replace(/#EF8B2C/g, '#F26B1D')
    check('files', `${file}: fills ${fills.join(', ')}; the same artwork as the original with only the orange changed`, JSON.stringify(fills) === JSON.stringify([...want].sort()) && orig === svg, fills)
  }
  // landing-checks-refresh (10 Dec 2026): components/landing/MarketingFrame.tsx is left out — site-look-1 changed it on purpose (the dev-only
  // "new look" cookie, off in production). The live footer and the original wordmarks must still be untouched.
  let gitSame = false; try { execFileSync('git', ['diff', '--quiet', 'HEAD', '--', 'components/landing/LandingFooter.tsx', 'public/logos/hatchgrab-wordmark.svg', 'public/logos/hatchgrab-wordmark-white.svg'], { cwd: REPO }); gitSame = true } catch { gitSame = false }
  check('files', 'the live footer and the original wordmarks are unchanged against HEAD (git diff; the frame left out — site-look-1)', gitSame)
  for (const u of [PREVIEW, `${PREVIEW}?country=ae`, `${PREVIEW}?pseudo=1`, `${PREVIEW}?s=footer:current`]) {
    let r; try { r = await get(u) } catch (e) { r = { status: e.message } }
    check('server', `${u.replace(BASE, '')} → ${r.status}`, r.status === 200)
    if (u === PREVIEW && r.status === 200) {
      const html = r.body
      const uses = { header: /data-landing-header[\s\S]{0,1500}?hatchgrab-wordmark-landing\.svg/.test(html), hero: /data-hero[\s\S]*?hatchgrab-wordmark-landing\.svg/.test(html), footer: /data-new-footer[\s\S]*?hatchgrab-wordmark-landing-white\.svg/.test(html) }
      check('server', `the new logo files in the new header (${uses.header}), the hero's tablet (${uses.hero}) and the new footer (${uses.footer})`, uses.header && uses.hero && uses.footer, uses)
    }
  }

  const pw = require('playwright')
  const { PNG } = require('pngjs')
  for (const engine of ['chromium', 'webkit']) {
    const browser = await pw[engine].launch()
    const open = async (url, w, h, opts = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
      const page = await ctx.newPage()
      if (opts.init) await page.addInitScript(opts.init)
      await page.goto(url, { waitUntil: 'networkidle', timeout: 240000 })
      if (!opts.noStyle) await page.addStyleTag({ content: 'nextjs-portal{display:none!important} [data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}' })
      return { page, close: () => ctx.close() }
    }
    const toFooter = (page, sel) => page.evaluate(async s => { const el = document.querySelector(s); const t = el.getBoundingClientRect().top + scrollY - 100; for (let y = 0; y < t; y += 700) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 30)) } window.scrollTo(0, t) }, sel)

    for (const [w, h] of [[1440, 1000], [768, 1100], [390, 900]]) {
      const { page, close } = await open(PREVIEW, w, h)
      await toFooter(page, NEWF); await page.waitForTimeout(700)
      const m = await page.evaluate(footerLayout, NEWF)
      const fbg = await page.evaluate(s => getComputedStyle(document.querySelector(s)).backgroundColor, NEWF)
      check(`${engine} ${w}`, `the new footer is Getting going's navy #0F2440 (${fbg}) — landing-page-11, added by landing-checks-refresh`, fbg === 'rgb(15, 36, 64)', fbg)
      check(`${engine} ${w}`, `the new footer shown, the live one hidden (${m.live.join(', ')}); no sideways scroll (${m.sw})`, m.live.join(',') === 'new:block,live:none' && m.sw <= w, m.live)
      if (w >= 760) {
        // the header's links centred on the page
        const nav = await page.evaluate(() => { window.scrollTo(0, 0); const n = document.querySelector('[data-landing-header] nav').getBoundingClientRect(); return { centre: (n.left + n.right) / 2, page: innerWidth / 2 } })
        check(`${engine} ${w}`, `the header's Features · Pricing · Help centred (${nav.centre.toFixed(1)} vs the page's ${nav.page})`, Math.abs(nav.centre - nav.page) <= 1, nav)
        // on desktop the new footer looks like the live one: compare with the live footer, the wordmark's box left out
        const pNew = path.join(OUT, `footer-new-${w}-${engine}.png`)
        await toFooter(page, NEWF); await page.waitForTimeout(400)
        const box = await page.evaluate(s => { const f = document.querySelector(s), r = f.getBoundingClientRect(), l = f.querySelector('.foot-logo').getBoundingClientRect(); return { lx: l.left - r.left, ly: l.top - r.top, lw: l.width, lh: l.height } }, NEWF)
        await (await page.$(NEWF)).screenshot({ path: pNew })
        const cur = await open(`${PREVIEW}?s=footer:current`, w, h)
        // landing-checks-refresh (10 Dec 2026): landing-page-11 gave the NEW footer Getting going's navy #0F2440 and its bottom line #8792A4
        // (the live footer keeps #0F172A / #7C8698). The live footer is painted in those two colours for the comparison only, so every
        // other pixel — layout, words, links, badges — must still match exactly.
        await cur.page.addStyleTag({ content: '.hg-landing > footer{background-color:#0F2440!important} .hg-landing > footer .foot-base{color:#8792A4!important}' })
        await toFooter(cur.page, '.hg-landing > footer'); await cur.page.waitForTimeout(400)
        const pLive = path.join(OUT, `footer-live-${w}-${engine}.png`)
        await (await cur.page.$('.hg-landing > footer')).screenshot({ path: pLive })
        await cur.close()
        const a = PNG.sync.read(fs.readFileSync(pNew)), b = PNG.sync.read(fs.readFileSync(pLive))
        let diff = 0, inLogo = 0
        if (a.width === b.width && a.height === b.height) for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
          const i = (y * a.width + x) * 4; if (a.data[i] === b.data[i] && a.data[i + 1] === b.data[i + 1] && a.data[i + 2] === b.data[i + 2]) continue
          if (x >= box.lx - 1 && x <= box.lx + box.lw + 1 && y >= box.ly - 1 && y <= box.ly + box.lh + 1) inLogo++; else diff++
        }
        check(`${engine} ${w}`, `desktop: the new footer is the live footer in the landing navy (${a.width} × ${a.height} vs ${b.width} × ${b.height}): ${diff} differing pixels outside the wordmark (${inLogo} inside it — its orange)`, a.width === b.width && a.height === b.height && diff === 0 && inLogo > 0, { diff, inLogo })
      } else {
        const g = m.groups, c = m.content
        // Dominic, 9 Dec 2026: the badges side by side in the centre (not two halves) — the pair centred, 10–14px apart, each at its own ratio
        const ok = Math.abs(m.logoCentre - m.centre) <= 2 && Math.abs(m.logoH - 32) < 0.5 && m.badges.length === 2 && Math.abs(m.badgePairCentre - m.centre) <= 2 && m.badgeGap >= 10 && m.badgeGap <= 14 && m.badges.every(b => Math.abs(b.ratio - b.natural) < 0.02 && Math.abs(b.h - 40) < 0.5)
          && Math.abs(g[0].left - c.left) <= 1 && g[0].align === 'start' && Math.abs(g[1].centre - w / 2) <= 4 && g[1].align === 'center' && Math.abs(g[2].right - c.right) <= 1 && g[2].align === 'end'
          && Math.abs(m.baseCentre - m.centre) <= 2 && m.baseAlign === 'center' && Math.abs(m.ccCentre - m.centre) <= 2
        check(`${engine} ${w}`, `phone: the logo centred (${(m.logoCentre - m.centre).toFixed(1)}px off), ${m.logoH}px tall; the badges side by side in the centre (${(m.badgePairCentre - m.centre).toFixed(1)}px off, ${m.badgeGap}px apart), each 40px tall at its own ratio (${m.badges.map(b => `${b.ratio}=${b.natural}`).join(', ')}); Product at the start (${(g[0].left - c.left).toFixed(1)}), Company's centre ${(g[1].centre - w / 2).toFixed(1)}px from the page centre, Legal's right edge ${(g[2].right - c.right).toFixed(1)}px from the content edge; the bottom line and the pill centred`, ok, m)
      }
      note(`${engine} ${w}`, 'footer', m)
      await (await page.$(NEWF)).screenshot({ path: path.join(OUT, `footer-${w}-${engine}.png`) })
      await close()
    }

    // RTL and pseudo
    for (const [label, q, w, h] of [['rtl 390', '?country=ae', 390, 900], ['rtl 1440', '?country=ae', 1440, 1000], ['pseudo 390', '?pseudo=1', 390, 900], ['pseudo 1440', '?pseudo=1', 1440, 1000]]) {
      const { page, close } = await open(PREVIEW + q, w, h)
      await toFooter(page, NEWF); await page.waitForTimeout(600)
      const m = await page.evaluate(footerLayout, NEWF)
      const outside = await page.evaluate(s => { const f = document.querySelector(s), r = f.getBoundingClientRect(); return [...f.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < r.left - 1 || b.right > r.right + 1) }).length }, NEWF)
      const rtl = label.startsWith('rtl')
      const mirror = !rtl || w >= 760 || (Math.abs(m.groups[0].right - m.content.right) <= 1 && Math.abs(m.groups[2].left - m.content.left) <= 1 && Math.abs(m.groups[1].centre - w / 2) <= 4)
      check(`${engine} ${label}`, rtl ? `RTL (${m.dir}): ${w < 760 ? `the columns mirror — Product at the right edge (${(m.groups[0].right - m.content.right).toFixed(1)}), Company centred, Legal at the left edge (${(m.groups[2].left - m.content.left).toFixed(1)}); ` : ''}no sideways scroll (${m.sw}); nothing outside the footer (${outside})` : `pseudo: no sideways scroll (${m.sw}); nothing outside the footer (${outside})`,
        m.sw <= w && outside === 0 && mirror && (!rtl || m.dir === 'rtl'), m)
      await (await page.$(NEWF)).screenshot({ path: path.join(OUT, `${label.replace(' ', '-')}-${engine}.png`) })
      await close()
    }

    if (engine === 'chromium') {
      const init = () => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) }
      for (const [w, h] of [[1440, 1000], [390, 900]]) {
        const { page, close } = await open(PREVIEW, w, h, { init, noStyle: true })
        await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 250) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 60)) } })
        await page.waitForTimeout(1500)
        const cls = await page.evaluate(() => window.__cls)
        check(`chromium ${w}`, `CLS ${cls.toFixed(4)} loading and scrolling the preview`, cls === 0, cls)
        await close()
      }
    }
    await browser.close()
  }

  // the live landing (its footer included) unchanged
  { const b = await pw.chromium.launch()
    for (const w of [1440, 390]) {
      const ref = path.join(REPO, `docs/landing-preview-1/fidelity-live-${w}-chromium.png`)
      const ctx = await b.newContext({ viewport: { width: w, height: w === 390 ? 900 : 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce' }), page = await ctx.newPage()
      await page.goto(LIVE, { waitUntil: 'networkidle', timeout: 240000 })
      await page.addStyleTag({ content: '[data-dev-toolbar], nextjs-portal { display: none !important; }' })
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } window.scrollTo(0, 0) })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1500)
      const p = path.join(OUT, `live-${w}-chromium.png`); await page.screenshot({ path: p, fullPage: true })
      const a = PNG.sync.read(fs.readFileSync(ref)), c = PNG.sync.read(fs.readFileSync(p))
      let diff = 0
      if (a.width === c.width && a.height === c.height) for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) diff++
      check('live', `${LIVE} at ${w} (its footer included): the same size as before (${c.width} × ${c.height}) and ${diff} differing pixels`, a.width === c.width && a.height === c.height && diff === 0, { diff })
      await ctx.close()
    }
    await b.close() }

  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ base: BASE, live: LIVE, results, evidence }, null, 1))
  const n = Object.values(results).flat().length
  console.log(`\nlanding-page-4: ${n - failed} passed, ${failed} failed`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
