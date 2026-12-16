#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/release-17-screens.cjs — release-17 (16 December 2026, docs/release-17-report.md)
// The new landing LIVE at every country address, and the new header and footer on every marketing page the frame serves. GB checks.
// Run by hand against the running dev server (BASE, default http://hatchgrab.localhost:3000); it never starts or restarts a server.
// Reads nothing from the database, writes nothing anywhere but docs/release-17/ (fixed names, overwritten each run).
//   ONLY=<a,b>   run some sections: parity, hero, popup, prices, fr, seo, analytics, pages, links, excluded
//   LIVE=<url>   the deployed site whose /uk head the new /uk's metadata is compared with (default https://www.hatchgrab.com; LIVE=0 skips)
// Sections:
//   parity    /uk = /dev/landing-preview (its defaults) — same blocks in the same order, full-page pixels at 1440 and 390 (reduced motion)
//   hero      the hero animation runs on /uk (motion allowed): the hero's pixels change over time
//   popup     "Try free" (header, desktop) and the hero's "Upload my menu" (desktop and 390) open the upload pop-up; Escape closes it
//   prices    the pricing section shows the plans with £ prices
//   fr        /fr renders (200, lang fr, the new header, no page error)
//   seo       title, description, canonical, hreflang, robots, Open Graph, Twitter, one h1, the JSON-LD (Organization, WebSite,
//             SoftwareApplication + Offers) — present, and the same as the deployed /uk's (the old landing) where they should be
//   analytics PostHog's module (app/(app)/providers) still loads after idle on /uk, as on every public page
//   pages     every marketing page the frame serves (GB): the new header and footer, not the old ones; 200; no page error; no sideways
//             scroll — at 1440 and 390, full-page shots
//   links     header links between the pages, the logo going home, the phone menu, the footer's country / language switcher, the
//             header's "Try free" pop-up on a marketing page
//   excluded  the truck page, its order page, sign-in, the dashboard and the kitchen screen keep their own chrome (no new header / footer)

require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path'); const https = require('https')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/release-17')
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const LIVE = process.env.LIVE === '0' ? null : (process.env.LIVE || 'https://www.hatchgrab.com')
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean)
const want = s => !ONLY.length || ONLY.includes(s)
fs.mkdirSync(path.join(OUT, 'pages'), { recursive: true })
const { PNG } = require(path.join(REPO, 'node_modules/pngjs'))
const pw = require(path.join(REPO, 'node_modules/playwright'))

let pass = 0, fail = 0
const log = []
const out = s => { console.log(s); log.push(s) }
const t = (label, ok, detail) => { if (ok) pass++; else fail++; out(`  ${ok ? '✓' : '🔴'} ${label}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 700)}` : ''}`) }
const note = s => out(`  · ${s}`)
const head = s => out(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const HIDE_DEV = '[data-dev-toolbar], nextjs-portal, [data-nextjs-toast] { display: none !important; }'
const DEV_NOISE = /Download the React DevTools|\[HMR\]|\[Fast Refresh\]|webpack-hmr|turbopack-hmr|favicon|Failed to load resource: the server responded with a status of 404 \(Not Found\)/i

const PAGES = [['features', '/uk/features'], ['faq', '/uk/faq'], ['compare', '/uk/compare'], ['comparison', '/uk/comparison/food-truck-ordering-system'],
  ['about', '/about'], ['contact', '/contact'], ['terms', '/terms'], ['privacy', '/privacy'], ['country-terms', '/country-terms'],
  ['uk-terms', '/uk/terms'], ['uk-privacy', '/uk/privacy']]
const EXCLUDED = [['truck page', '/trucks/test-kitchen'], ['truck order page', '/trucks/test-kitchen/order'], ['sign-in', '/login'],
  ['dashboard (signed out → sign-in)', '/dashboard'], ['kitchen screen (signed out → sign-in)', '/kds/abc123']]

const fetchText = url => new Promise(resolve => {
  const req = https.get(url, { timeout: 60000, headers: { 'user-agent': 'release-17-check' } }, res => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.resume(); return resolve(fetchText(new URL(res.headers.location, url).href)) }
    const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() }))
  })
  req.on('error', e => resolve({ status: 0, body: String(e) })); req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }) })
})

;(async () => {
  const browser = await pw.chromium.launch()
  const open = async (url, { width = 1440, height = 1000, reducedMotion = 'reduce', errors } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion })
    const page = await ctx.newPage()
    if (errors) {
      page.on('pageerror', e => errors.push('pageerror: ' + e.message))
      page.on('console', m => { if (m.type() === 'error' && !DEV_NOISE.test(m.text())) errors.push('console: ' + m.text()) })
    }
    const res = await page.goto(url, { waitUntil: 'networkidle', timeout: 300000 })
    return { page, ctx, status: res ? res.status() : 0 }
  }
  const settle = async page => {
    await page.addStyleTag({ content: HIDE_DEV })
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 400) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 150)) } window.scrollTo(0, 0) })
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(1500)
  }
  const blocks = page => page.evaluate(() => [...document.querySelector('.hg-landing').children]
    .filter(e => { const r = e.getBoundingClientRect(); return r.height > 0 && getComputedStyle(e).display !== 'none' })
    .map(e => (e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.hasAttribute('data-landing-header') ? '[header]' : '') + (e.hasAttribute('data-new-footer') ? '[new-footer]' : ''))))
  const diffPng = (a, b) => {
    const A = PNG.sync.read(a), B = PNG.sync.read(b)
    if (A.width !== B.width || A.height !== B.height) return { size: [A.width, A.height, B.width, B.height], ratio: 1 }
    let n = 0
    for (let i = 0; i < A.data.length; i += 4) if (Math.abs(A.data[i] - B.data[i]) > 24 || Math.abs(A.data[i + 1] - B.data[i + 1]) > 24 || Math.abs(A.data[i + 2] - B.data[i + 2]) > 24) n++
    return { size: [A.width, A.height], differing: n, ratio: n / (A.width * A.height) }
  }

  try {
    // ── parity ──
    if (want('parity')) {
      head('parity — the live /uk is the preview with its defaults (approved arrangement), 1440 and 390, reduced motion')
      for (const [w, h] of [[1440, 1000], [390, 900]]) {
        const shots = {}, struct = {}
        for (const [label, url] of [['live', `${BASE}/uk`], ['preview', `${BASE}/dev/landing-preview`]]) {
          const errors = []
          const { page, ctx, status } = await open(url, { width: w, height: h, errors })
          await settle(page)
          struct[label] = await blocks(page)
          shots[label] = await page.screenshot({ fullPage: true })
          fs.writeFileSync(path.join(OUT, `a-${label}-uk-${w}.png`), shots[label])
          t(`${label} ${url.replace(BASE, '')} at ${w}: 200, no page error`, status === 200 && !errors.length, { status, errors: errors.slice(0, 3) })
          await ctx.close()
        }
        t(`${w}: the same blocks in the same order (${struct.live.join(' · ')})`, JSON.stringify(struct.live) === JSON.stringify(struct.preview), struct)
        t(`${w}: the order is the approved one — new header first, new footer last, no frame header/footer`, struct.live[0] === 'header[header]' && struct.live[struct.live.length - 1] === 'footer[new-footer]' && !struct.live.includes('nav'), struct.live)
        const d = diffPng(shots.live, shots.preview)
        t(`${w}: full-page pixels — live vs preview, ${d.size.join('×')}, ${(d.ratio * 100).toFixed(3)}% differ (≤ 0.5%)`, d.ratio <= 0.005, d)
      }
    }

    // ── hero ──
    if (want('hero')) {
      head('hero animation — runs on /uk (motion allowed)')
      for (const w of [1440, 390]) {
        // it plays ONCE per visit, after load + idle, with its devices in view (HeroIsland.tsx) — so watch from the first moment
        const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 900 : 1000 }, deviceScaleFactor: 1, reducedMotion: 'no-preference' })
        const page = await ctx.newPage()
        await page.goto(`${BASE}/uk`, { waitUntil: 'domcontentloaded', timeout: 300000 })
        await page.addStyleTag({ content: HIDE_DEV })
        // the hero starts once its whole device group (the role="img") has been fully in view for 400ms — at 1440×1000 and 390×900 it
        // sits partly below the fold, so scroll it into view as a visitor would
        await page.waitForSelector('section[data-hero] [role="img"]', { timeout: 300000 })
        await page.evaluate(() => document.querySelector('section[data-hero] [role="img"]').scrollIntoView({ block: 'center' }))
        const phases = [], frames = []
        const t0 = Date.now()
        let goAt = null
        while (Date.now() - t0 < 60000) {
          const ph = await page.evaluate(() => document.querySelector('section[data-hero]')?.getAttribute('data-phase') ?? null)
          if (!phases.length || phases[phases.length - 1].ph !== ph) phases.push({ ph, ms: Date.now() - t0 })
          if (ph === 'go' && goAt === null) goAt = Date.now()
          if (goAt !== null && frames.length < 4 && Date.now() - goAt >= frames.length * 1800) {
            const box = { x: 0, y: 0, width: w, height: w === 390 ? 900 : 1000 }
            frames.push(await page.screenshot({ clip: box }))
          }
          if (frames.length >= 4) break
          await page.waitForTimeout(200)
        }
        if (frames.length) { fs.writeFileSync(path.join(OUT, `b-hero-${w}-first.png`), frames[0]); fs.writeFileSync(path.join(OUT, `b-hero-${w}-later.png`), frames[frames.length - 1]) }
        const changes = frames.slice(1).map((f, i) => diffPng(frames[i], f).ratio)
        t(`${w}: the hero plays (data-phase ${phases.map(p => `${p.ph}@${(p.ms / 1000).toFixed(1)}s`).join(' → ')}); its pixels change while it plays (${changes.map(r => (r * 100).toFixed(2) + '%').join(', ')})`,
          goAt !== null && changes.filter(r => r > 0.001).length >= 2, { phases, changes })
        await ctx.close()
      }
    }

    // ── popup ──
    if (want('popup')) {
      head('the upload-menu pop-up opens from the new landing')
      for (const [w, where] of [[1440, 'header'], [1440, 'hero'], [390, 'hero']]) {
        const errors = []
        const { page, ctx } = await open(`${BASE}/uk`, { width: w, height: w === 390 ? 900 : 1000, errors })
        const btn = where === 'header' ? page.locator('header[data-landing-header] [data-landing-cta]').first() : page.locator('main [data-landing-cta], section [data-landing-cta]').first()
        const label = (await btn.textContent().catch(() => '') || '').trim()
        await btn.click()
        const dlg = page.locator('[role="dialog"][aria-labelledby="upload-popup-title"]')
        const shown = await dlg.waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false)
        const title = shown ? (await page.locator('#upload-popup-title').textContent()).trim() : null
        const fileInput = shown ? await dlg.locator('input[type="file"]').count() : 0
        if (shown) await page.screenshot({ path: path.join(OUT, `c-popup-${where}-${w}.png`) })
        await page.keyboard.press('Escape'); await page.waitForTimeout(600)
        const closed = !(await dlg.isVisible().catch(() => false))
        t(`${w}, ${where} "${label}": the pop-up opens ("${title}", a file picker: ${fileInput}), Escape closes it; no page error`, shown && fileInput > 0 && closed && !errors.length, { shown, fileInput, closed, errors })
        await ctx.close()
      }
    }

    // ── prices ──
    if (want('prices')) {
      head('the plan prices show (GB)')
      for (const w of [1440, 390]) {
        const { page, ctx } = await open(`${BASE}/uk`, { width: w, height: 1000 })
        await settle(page)
        const sec = page.locator('#pricing').first()
        await sec.scrollIntoViewIfNeeded()
        const text = (await sec.innerText()).replace(/\s+/g, ' ')
        const prices = text.match(/£\s?\d+(?:\.\d{2})?/g) || []
        await sec.screenshot({ path: path.join(OUT, `d-pricing-${w}.png`) })
        t(`${w}: #pricing shows £ prices (${[...new Set(prices)].slice(0, 8).join(', ')})`, prices.length >= 2, text.slice(0, 400))
        await ctx.close()
      }
    }

    // ── fr ──
    if (want('fr')) {
      head('another country — /fr')
      const errors = []
      const { page, ctx, status } = await open(`${BASE}/fr`, { width: 1440, height: 1000, errors })
      await settle(page)
      const info = await page.evaluate(() => ({ lang: document.documentElement.lang, header: !!document.querySelector('header[data-landing-header]'), footer: !!document.querySelector('footer[data-new-footer]'), h1: document.querySelector('h1')?.textContent.trim() }))
      await page.screenshot({ path: path.join(OUT, 'e-fr-1440.png'), fullPage: true })
      t(`/fr: ${status}, lang ${info.lang}, the new header and footer, h1 "${info.h1}", no page error`, status === 200 && /^fr/.test(info.lang) && info.header && info.footer && !errors.length, { status, info, errors })
      await ctx.close()
    }

    // ── seo ──
    if (want('seo')) {
      head('SEO and metadata — /uk')
      const { page, ctx } = await open(`${BASE}/uk`, { width: 1440, height: 1000 })
      const read = () => page.evaluate(() => {
        const m = n => document.querySelector(`meta[name="${n}"]`)?.content ?? null, p = n => document.querySelector(`meta[property="${n}"]`)?.content ?? null
        const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => { try { return JSON.parse(s.textContent) } catch { return 'unparseable' } })
        return { title: document.title, description: m('description'), robots: m('robots'), canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
          hreflang: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map(l => `${l.hreflang}=${l.getAttribute('href')}`).sort(),
          og: ['og:title', 'og:description', 'og:url', 'og:type', 'og:site_name', 'og:locale', 'og:image'].map(n => `${n}=${p(n)}`), twitter: ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'].map(n => `${n}=${m(n)}`),
          h1: document.querySelectorAll('h1').length, ld }
      })
      const now = await read()
      await ctx.close()
      const types = JSON.stringify(now.ld).match(/"@type":"(Organization|WebSite|SoftwareApplication|Offer)"/g) || []
      t(`one h1 (${now.h1}); title "${now.title}"; description present; robots "${now.robots ?? 'default (index, follow)'}"`, now.h1 === 1 && now.title && now.description && !/noindex/.test(now.robots || ''))
      t(`JSON-LD: one block, parseable, with Organization, WebSite, SoftwareApplication and Offers (${[...new Set(types)].join(', ')})`, now.ld.length === 1 && now.ld[0] !== 'unparseable' && ['Organization', 'WebSite', 'SoftwareApplication', 'Offer'].every(x => types.some(y => y.includes(`"${x}"`))), now.ld)
      t(`canonical ${now.canonical}; ${now.hreflang.length} hreflang links incl. x-default`, now.canonical === 'https://www.hatchgrab.com/uk' && now.hreflang.some(x => x.startsWith('x-default=')), now)
      fs.writeFileSync(path.join(OUT, 'seo-now.json'), JSON.stringify(now, null, 2))
      if (LIVE) {
        const r = await fetchText(`${LIVE}/uk`)
        if (r.status !== 200) note(`the deployed ${LIVE}/uk answered ${r.status} — no comparison`)
        else {
          const lp = await browser.newContext(); const pg = await lp.newPage()
          await pg.setContent(r.body.replace(/<script(?![^>]*application\/ld\+json)[\s\S]*?<\/script>/g, ''), { waitUntil: 'domcontentloaded' })
          const before = await pg.evaluate(() => {
            const m = n => document.querySelector(`meta[name="${n}"]`)?.content ?? null, p = n => document.querySelector(`meta[property="${n}"]`)?.content ?? null
            const ld = [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => { try { return JSON.parse(s.textContent) } catch { return 'unparseable' } })
            return { title: document.title, description: m('description'), robots: m('robots'), canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
              hreflang: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map(l => `${l.hreflang}=${l.getAttribute('href')}`).sort(),
              og: ['og:title', 'og:description', 'og:url', 'og:type', 'og:site_name', 'og:locale', 'og:image'].map(n => `${n}=${p(n)}`), twitter: ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'].map(n => `${n}=${m(n)}`),
              h1: document.querySelectorAll('h1').length, ld }
          })
          await lp.close()
          fs.writeFileSync(path.join(OUT, 'seo-deployed.json'), JSON.stringify(before, null, 2))
          const img = s => s.replace(/=https?:\/\/[^/]+/, '=')   // the share image's host is the serving host
          for (const k of ['title', 'description', 'robots', 'canonical']) t(`${k} as the deployed /uk`, now[k] === before[k], { now: now[k], deployed: before[k] })
          t(`hreflang as the deployed /uk (${before.hreflang.length})`, JSON.stringify(now.hreflang) === JSON.stringify(before.hreflang), { onlyNow: now.hreflang.filter(x => !before.hreflang.includes(x)), onlyDeployed: before.hreflang.filter(x => !now.hreflang.includes(x)) })
          const ogNow = [...now.og, ...now.twitter].map(img), ogBefore = [...before.og, ...before.twitter].map(img)
          // brand-logo-2 (15 Dec 2026, on this branch): the share card's address carries ?v=4 — the one expected difference
          const v = x => x.replace(/\?v=\d+$/, '')
          const ogDiff = ogNow.filter(x => !ogBefore.includes(x)).concat(ogBefore.filter(x => !ogNow.includes(x)).map(x => 'deployed: ' + x))
          t(`Open Graph and Twitter tags as the deployed /uk${ogDiff.length ? ` (differs only in the share card's version: ${ogDiff.join(' | ')})` : ''}`, JSON.stringify(ogNow.map(v)) === JSON.stringify(ogBefore.map(v)), ogDiff)
          const same = JSON.stringify(now.ld) === JSON.stringify(before.ld)
          t(`JSON-LD ${same ? 'identical to' : 'differs from'} the deployed /uk's (a difference is listed — branch data such as plan words, not structure)`, before.ld.length === 1 && now.ld.length === 1 && JSON.stringify(Object.keys(now.ld[0])) === JSON.stringify(Object.keys(before.ld[0])), same ? undefined : { nowKeys: Object.keys(now.ld[0]), deployedKeys: Object.keys(before.ld[0]) })
          if (!same) note('JSON-LD differences are written to docs/release-17/seo-now.json and seo-deployed.json')
        }
      }
    }

    // ── analytics ──
    if (want('analytics')) {
      head('analytics — PostHog still starts after idle on /uk')
      const urls = []
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
      const page = await ctx.newPage()
      page.on('request', r => urls.push(r.url()))
      await page.goto(`${BASE}/uk`, { waitUntil: 'load', timeout: 300000 })
      await page.waitForTimeout(12000)
      const hit = urls.filter(u => /providers|posthog/i.test(u))
      t(`/uk: the providers module (PostHog) is fetched after load (${hit.length} request(s))`, hit.length > 0, urls.filter(u => /\.js/.test(u)).slice(-12))
      await ctx.close()
    }

    // ── pages ──
    if (want('pages')) {
      head('every marketing page the frame serves (GB) — the new header and footer, 1440 and 390')
      for (const [name, p] of PAGES) for (const [w, h] of [[1440, 1000], [390, 900]]) {
        const errors = []
        const { page, ctx, status } = await open(`${BASE}${p}`, { width: w, height: h, errors })
        await settle(page)
        const info = await page.evaluate(() => ({
          header: !!document.querySelector('header[data-landing-header]'), footer: !!document.querySelector('footer[data-new-footer]'),
          oldNav: [...document.querySelectorAll('.hg-landing > nav, .chrome-nav-only > nav')].length, oldFooter: [...document.querySelectorAll('.hg-landing > footer:not([data-new-footer])')].length,
          lookNew: !!document.querySelector('.hg-look-new'), sideways: document.documentElement.scrollWidth - innerWidth, lang: document.documentElement.lang,
        }))
        await page.screenshot({ path: path.join(OUT, 'pages', `${name}-${w}.png`), fullPage: true })
        t(`${p} at ${w}: ${status}; new header ${info.header}, new footer ${info.footer}, old nav ${info.oldNav}, old footer ${info.oldFooter}; no sideways scroll; no page error`,
          status === 200 && info.header && info.footer && !info.oldNav && !info.oldFooter && info.lookNew && info.sideways <= 1 && !errors.length, { status, info, errors: errors.slice(0, 3) })
        await ctx.close()
      }
    }

    // ── links ──
    if (want('links')) {
      head('links between the pages, the logo, the phone menu, the language switcher, the header pop-up')
      const go = async (from, w, act, expect, label) => {
        const { page, ctx } = await open(`${BASE}${from}`, { width: w, height: 900 })
        await act(page)
        await page.waitForLoadState('networkidle', { timeout: 300000 }).catch(() => {})
        const at = new URL(page.url()).pathname + new URL(page.url()).hash
        const hasHeader = await page.locator('header[data-landing-header]').count()
        t(`${label}: ${from} → ${at}`, expect(at) && hasHeader > 0, { at, hasHeader })
        await ctx.close()
      }
      const H = 'header[data-landing-header]'
      const navClick = name => async page => { await Promise.all([page.waitForNavigation({ timeout: 300000 }), page.locator(`${H} nav a`, { hasText: name }).first().click()]) }
      await go('/uk/faq', 1440, navClick('Features'), a => a === '/uk/features', 'header "Features" (1440)')
      await go('/uk/features', 1440, navClick('Help'), a => /^\/uk\/faq/.test(a) || a === '/contact', 'header "Help" (1440)')
      await go('/about', 1440, navClick('Pricing'), a => a === '/uk#pricing' || a === '/uk', 'header "Pricing" → the landing\'s pricing (1440)')
      await go('/uk/compare', 1440, async page => { await Promise.all([page.waitForNavigation({ timeout: 300000 }), page.locator(`${H} a`).first().click()]) }, a => a === '/uk', 'the logo goes home (1440)')
      await go('/terms', 390, async page => { await Promise.all([page.waitForNavigation({ timeout: 300000 }), page.locator(`${H} a`).first().click()]) }, a => a === '/uk', 'the logo goes home (390)')
      await go('/uk/features', 390, async page => {
        await page.locator(`${H} summary`).first().click(); await page.waitForTimeout(400)
        await Promise.all([page.waitForNavigation({ timeout: 300000 }), page.locator(`${H} details a`, { hasText: 'Help' }).first().click()])
      }, a => /^\/uk\/faq/.test(a) || a === '/contact', 'the phone menu → "Help" (390)')
      await go('/contact', 1440, async page => {
        const f = page.locator('footer[data-new-footer] a', { hasText: 'Features' }).first()
        await f.scrollIntoViewIfNeeded(); await Promise.all([page.waitForNavigation({ timeout: 300000 }), f.click()])
      }, a => a === '/uk/features', 'the new footer\'s "Features" link (1440)')
      // the language / country switcher (the new footer's CountryMenu)
      for (const w of [1440, 390]) {
        const errors = []
        const { page, ctx } = await open(`${BASE}/uk/features`, { width: w, height: 900, errors })
        const btn = page.locator('footer[data-new-footer] .cc-btn').first()
        await btn.scrollIntoViewIfNeeded(); await btn.click()
        const box = page.locator('.cc-box[role="dialog"]').first()
        const shown = await box.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false)
        if (shown) await page.screenshot({ path: path.join(OUT, `f-country-menu-${w}.png`) })
        const fr = box.locator('a[href^="/fr"]').first()
        if (shown && await fr.count()) { await fr.scrollIntoViewIfNeeded(); await Promise.all([page.waitForNavigation({ timeout: 300000 }), fr.click()]) }
        await page.waitForLoadState('networkidle', { timeout: 300000 }).catch(() => {})
        const info = await page.evaluate(() => ({ path: location.pathname, lang: document.documentElement.lang, header: !!document.querySelector('header[data-landing-header]') }))
        t(`${w}: the footer's country menu opens and France → ${info.path} (lang ${info.lang}, the new header)`, shown && /^\/fr/.test(info.path) && /^fr/.test(info.lang) && info.header && !errors.length, { shown, info, errors })
        await ctx.close()
      }
      // the header's "Try free" on a marketing page opens the upload pop-up
      for (const [p, w] of [['/uk/features', 1440], ['/uk/faq', 1440], ['/uk/compare', 1440], ['/contact', 1440], ['/uk/features', 390]]) {
        const errors = []
        const { page, ctx } = await open(`${BASE}${p}`, { width: w, height: 900, errors })
        let btn = page.locator(`${H} [data-landing-cta]`).first()
        if (!(await btn.isVisible().catch(() => false))) { await page.locator(`${H} summary`).first().click().catch(() => {}); await page.waitForTimeout(300); btn = page.locator(`${H} [data-landing-cta]:visible`).first() }
        await btn.click()
        const dlg = page.locator('[role="dialog"][aria-labelledby="upload-popup-title"]')
        const shown = await dlg.waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false)
        if (shown && p === '/uk/features') await page.screenshot({ path: path.join(OUT, `g-popup-features-${w}.png`) })
        t(`${p} at ${w}: the header's "Try free" opens the upload pop-up`, shown && !errors.length, { shown, errors })
        await ctx.close()
      }
      // the live demo pop-up (DemoModal) behind a page body's own button — /compare's calculator, two DemoCta buttons
      {
        const errors = []
        const { page, ctx } = await open(`${BASE}/uk/compare`, { width: 1440, height: 900, errors })
        await settle(page)
        const btn = page.locator('button:not([data-landing-cta])', { hasText: /upload/i }).first()
        const label = (await btn.textContent().catch(() => '') || '').trim()
        await btn.scrollIntoViewIfNeeded(); await btn.click()
        const dlg = page.locator('[role="dialog"][aria-modal="true"]:not([aria-labelledby="upload-popup-title"]):not(.cc-box)').first()
        const shown = await dlg.waitFor({ state: 'visible', timeout: 30000 }).then(() => true).catch(() => false)
        if (shown) await page.screenshot({ path: path.join(OUT, 'h-demo-modal-compare-1440.png') })
        t(`/uk/compare: the calculator's "${label}" opens the live demo pop-up (DemoModal)`, shown && !errors.length, { shown, errors, label })
        await ctx.close()
      }
    }

    // ── excluded ──
    if (want('excluded')) {
      head('excluded — the app\'s own pages keep their own chrome')
      for (const [label, p] of EXCLUDED) {
        const { page, ctx, status } = await open(`${BASE}${p}`, { width: 1440, height: 900 })
        const info = await page.evaluate(() => ({ header: !!document.querySelector('header[data-landing-header]'), footer: !!document.querySelector('footer[data-new-footer]'), lookNew: !!document.querySelector('.hg-look-new'), path: location.pathname }))
        t(`${label} ${p} (→ ${info.path}, ${status}): no new header, footer or new-look class`, !info.header && !info.footer && !info.lookNew, info)
        await ctx.close()
      }
    }
  } catch (e) { fail++; out(`  🔴 stopped: ${e && e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : e}`) }
  await browser.close()
  out(`\nrelease-17 screens: ${pass} passed, ${fail} failed`)
  fs.writeFileSync(path.join(OUT, ONLY.length ? `screens-log-${ONLY.join('-')}.txt` : 'screens-log.txt'), log.join('\n') + '\n')
  process.exit(fail ? 1 : 0)
})()
