#!/usr/bin/env node
// scripts/brand-logo-2-screens.cjs — brand-logo-2 (15 December 2026, docs/brand-logo-2-report.md).
//
// Before/after screenshots of every page that shows the HatchGrab logo, and the logo box on each (what the brief asks: "no size
// changes; give before/after measurements"). English only.
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · LABEL=before node scripts/brand-logo-2-screens.cjs     (the shots before the change)
//       node scripts/brand-logo-2-screens.cjs                  (LABEL=after: shoots, then compares the boxes with before-boxes.json)
//       ONLY=chromium|webkit  PAGES=landing,signup  WIDTHS=390,1512  NO_SHOTS=1
//
// Public pages are the real pages on the dev server. The truck pages are App Tester (read-only; never a trading truck). The
// dashboard, kitchen screen, Manage and Admin are the REAL pages with every /api call answered here from fixtures (a made-up truck
// "Test Kitchen (brand-logo-2)"; the native app's user-agent marker lets proxy.ts pass the page through, as in event-once-1-screens).
// Nothing but localhost is reached: every other request is aborted.
// Writes docs/brand-logo-2/<label>-<engine>-<page>-<width>.png (the viewport), …-footer.png (the footer, when it holds a logo),
// …-logo<n>.png (each logo, cropped with a margin) and <label>-boxes.json (every logo's box, source and background).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const LOCAL = 'http://localhost:3000'
const HG = 'http://hatchgrab.localhost:3000'
const LABEL = process.env.LABEL || 'after'
const OUT = path.join(REPO, 'docs/brand-logo-2')
const ENGINES = (process.env.ONLY || 'chromium,webkit').split(',')
const WIDTHS = (process.env.WIDTHS || '390,1512').split(',').map(Number)
const NO_SHOTS = !!process.env.NO_SHOTS
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 600)}` : ''}`) } }

// ── fixtures (the app pages) ─────────────────────────────────────────────────────────────────────────────────────────────
const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const TOKEN = 'bl2-test-kitchen-fixture'
const TRUCK_ID = 'bl2-truck'
// GB's live country row, as the loader returns it (the same fixture the country harnesses use)
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())
function truck() {
  return { id: TRUCK_ID, name: 'Test Kitchen (brand-logo-2)', slug: 'bl2-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
    show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
    plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
    phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs' }
}
const MENU = { truck: { id: TRUCK_ID, name: 'Test Kitchen (brand-logo-2)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: [{ id: 'cat-0', name: 'Pizza', prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] }],
    items: [{ id: 'item-0', name: 'Margherita', description: '', price: 9.5, category: 'Pizza', available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }],
    upsell_rules: [], bundles: [] } }
async function wireApp(page) {
  // React StrictMode's dev double-mount aborts the dashboard's first read (see event-once-1-screens.cjs): let it finish.
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
  })
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') return json({ truck: truck(), orders: [], slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [],
      effectiveOrderReady: false, vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null,
      requiresPin: false, userRole: 'owner', offlinePauseEventId: null, eventType: null })
    if (u.pathname === '/api/events/manage') return json({ events: [], order_counts: {} })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: TODAY, capacityInputs: null })
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: { ...truck(), events: [], plan_status: 'active' }, countrySettings: GB_SETTINGS,
      appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
      ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [],
      categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/admin' && !u.searchParams.get('section')) return json({ trucks: [], countrySettings: {}, plans: { plans: [], prices: [] }, operators: [] })
    if (u.pathname === '/api/admin' && u.searchParams.get('section') === 'discovery') return json({ discoveryTrucks: [] })
    if (u.pathname === '/api/admin' && u.searchParams.get('section') === 'demo_cleanup') return json({ lastRun: null })
    if (u.pathname === '/api/admin/inbox') return json({ waiting: 0 })
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
}
async function wirePublic(page) {
  await page.route('**/*', route => {
    const u = new URL(route.request().url())
    return u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1' ? route.continue() : route.abort()
  })
}

// ── the pages ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const PAGES = [
  { key: 'landing-live', url: `${HG}/uk`, footer: true },
  { key: 'landing-new', url: `${LOCAL}/dev/landing-preview?country=uk`, footer: true },
  { key: 'features', url: `${HG}/uk/features`, footer: true },
  { key: 'faq', url: `${HG}/uk/faq`, footer: true },
  { key: 'compare', url: `${HG}/uk/compare`, footer: true },
  { key: 'legal-privacy', url: `${HG}/privacy`, footer: true },
  { key: 'signup', url: `${HG}/signup` },
  { key: 'truck', url: `${HG}/trucks/app-tester` },
  { key: 'order', url: `${HG}/trucks/app-tester/order` },
  { key: 'dashboard', url: `${LOCAL}/dashboard/${TOKEN}?tab=orders`, app: true },
  { key: 'kitchen', url: `${LOCAL}/dashboard/${TOKEN}/kds`, app: true, none: true },   // the kitchen screen's bar has no HatchGrab logo (shot for the record)
  { key: 'manage', url: `${LOCAL}/manage/${TOKEN}`, app: true },
  { key: 'admin', url: `${LOCAL}/admin`, app: true },
  { key: 'login', url: `${LOCAL}/login` },
]
const ONLY_PAGES = process.env.PAGES ? process.env.PAGES.split(',') : null

/** Every HatchGrab logo on the page: <img> whose src names a hatchgrab-wordmark / hatchgrab-logo file. */
function logosOf() {
  const bgOf = el => {
    for (let e = el; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor
      if (c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c)) return c
      const bi = getComputedStyle(e).backgroundImage
      if (bi && bi !== 'none') return 'image: ' + bi.slice(0, 60)
    }
    return 'transparent (page)'
  }
  return [...document.querySelectorAll('img')].filter(i => /hatchgrab-(wordmark|logo)/.test(i.getAttribute('src') || i.currentSrc || ''))
    .map(i => {
      const r = i.getBoundingClientRect()
      const vis = i.checkVisibility ? i.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : true
      return { src: (i.getAttribute('src') || '').replace(/^https?:\/\/[^/]+/, ''), x: +r.x.toFixed(1), y: +(r.y + scrollY).toFixed(1), w: +r.width.toFixed(1),
        h: +r.height.toFixed(1), visible: vis && r.width > 0 && r.height > 0, inFooter: !!i.closest('footer'), bg: bgOf(i.parentElement) }
    })
}

async function run(engineName) {
  const browser = await pw[engineName].launch()
  const iphone = pw.devices['iPhone 13']
  const boxes = {}
  for (const width of WIDTHS) {
    for (const pg of PAGES.filter(p => !ONLY_PAGES || ONLY_PAGES.includes(p.key))) {
      const phone = width <= 430
      const baseUA = phone ? iphone.userAgent : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
      const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height: phone ? 844 : 945 }, deviceScaleFactor: 2,
        isMobile: engineName === 'chromium' ? phone : undefined, hasTouch: phone, userAgent: baseUA + (pg.app ? ' HatchGrabNativeApp' : ''), locale: 'en-GB', timezoneId: TZ })
      const page = await ctx.newPage()
      const errors = []; page.on('pageerror', e => errors.push(e.message))
      if (pg.app) await wireApp(page); else await wirePublic(page)
      const id = `${engineName}-${pg.key}-${width}`
      try {
        await page.goto(pg.url, { waitUntil: 'load', timeout: 300000 })
        await page.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {})
        // the dev toolbar is not part of the page
        await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
        await page.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 30000 }).catch(() => {})
        await page.waitForTimeout(1200)
        const logos = await page.evaluate(logosOf)
        boxes[id] = logos
        if (pg.none) t(`${id}: no HatchGrab logo (as before)`, logos.length === 0, JSON.stringify(logos))
        else t(`${id}: at least one HatchGrab logo`, logos.length > 0, `none; page errors: ${errors.slice(0, 2).join(' | ')}`)
        if (!NO_SHOTS) {
          await page.screenshot({ path: path.join(OUT, `${LABEL}-${id}.png`) })
          let n = 0
          for (const [k, lg] of logos.entries()) {
            if (!lg.visible) continue
            const m = 12
            await page.evaluate(y => window.scrollTo(0, Math.max(0, y - 200)), lg.y)
            await page.waitForTimeout(300)
            const sy = await page.evaluate(() => scrollY)
            const clip = { x: Math.max(0, lg.x - m), y: Math.max(0, lg.y - sy - m), width: lg.w + 2 * m, height: lg.h + 2 * m }
            await page.screenshot({ path: path.join(OUT, `${LABEL}-${id}-logo${k}.png`), clip }).catch(e => console.log(`    (crop ${k}: ${e.message.slice(0, 80)})`))
            if (lg.inFooter && pg.footer && n++ === 0) {
              const f = page.locator('footer').filter({ has: page.locator('img[src*="hatchgrab-"]:visible') }).last()   // the footer holding the visible logo (the preview keeps a hidden live one)
              await f.screenshot({ path: path.join(OUT, `${LABEL}-${id}-footer.png`) }).catch(e => console.log(`    (footer: ${e.message.slice(0, 80)})`))
            }
          }
          await page.evaluate(() => window.scrollTo(0, 0))
        }
        console.log(`  ${id}: ${logos.map(l => `${path.basename(l.src)} ${l.w}×${l.h}${l.visible ? '' : ' (hidden)'}`).join(', ') || '—'}`)
      } catch (e) { t(`${id}: loads`, false, e.message) }
      await ctx.close()
    }
  }
  await browser.close()
  return boxes
}

;(async () => {
  const all = {}
  for (const e of ENGINES) Object.assign(all, await run(e))
  fs.writeFileSync(path.join(OUT, `${LABEL}-boxes.json`), JSON.stringify(all, null, 1))
  if (LABEL !== 'before' && fs.existsSync(path.join(OUT, 'before-boxes.json'))) {
    // 🔴 THE SIZE RULE: every logo box after = before (same count, same width and height to 0.5 px), only the file changes.
    const before = JSON.parse(fs.readFileSync(path.join(OUT, 'before-boxes.json'), 'utf8'))
    for (const [id, b] of Object.entries(before)) {
      const a = all[id]; if (!a) continue
      t(`${id}: same number of logos (${b.length})`, a.length === b.length, `before ${b.length}, after ${a.length}`)
      b.forEach((lb, k) => {
        const la = a[k]; if (!la) return
        t(`${id} logo ${k}: same box ${lb.w}×${lb.h}`, Math.abs(la.w - lb.w) <= 0.5 && Math.abs(la.h - lb.h) <= 0.5, `after ${la.w}×${la.h}`)
        t(`${id} logo ${k}: same background`, la.bg === lb.bg, `before ${lb.bg}, after ${la.bg}`)
        t(`${id} logo ${k}: the new landing artwork`, /hatchgrab-wordmark-landing(-white)?\.svg|hatchgrab-logo/.test(la.src) && !/hatchgrab-wordmark(-white)?\.svg/.test(la.src), la.src)
      })
    }
  }
  console.log(`\n${fail ? '🔴' : '✅'} brand-logo-2-screens (${LABEL}): ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
