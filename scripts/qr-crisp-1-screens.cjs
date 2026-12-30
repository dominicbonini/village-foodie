#!/usr/bin/env node
// scripts/qr-crisp-1-screens.cjs — qr-crisp-1 (30 December 2026, docs/qr-crisp-1-report.md). SHARP QR CODES, ON SCREEN (GB, en-GB).
//
//   • THE DASHBOARD'S FULL-SCREEN QR (handleShowQR) — laptop 1440×900 at Retina scale (2×) and phone 390×844 (3×), with a square
//     1080 px logo and a 1600×1280 logo (the shape Pizzeria Gusto's is), plus a close-up of the centre at device pixels.
//   • MANAGE › SETTINGS › QR CODE — the two previews and the enlarged "View QR code" pop-up, with the 1600×1280 logo.
// The truck is a made-up copy of the test truck ("Pizza Kitchen", GB) with a branded code and a made-up high-resolution logo drawn
// here (no real brand). Every /api call is answered here and the logo is served here: nothing reaches a database, Supabase or any
// other host (anything not on localhost is aborted), no token of any real truck is used, and no live truck is opened.
//
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/qr-crisp-1-screens.cjs        LABEL=after (default) | LABEL=before (on the old code)   SIZES=laptop,phone
// ONE headless Chromium, closed at the end. Writes ~/Downloads/hatchgrab-review-26dec/qr-crisp/<label>-<view>-<size>.png, the
// generated images themselves (<label>-<view>-<size>-generated.png|svg) and <label>-measure.json; an `after` run also writes
// index.html there (before and after side by side).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path'); const os = require('os')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const sharp = require(require.resolve('sharp', { paths: [REPO] }))
const BASE = process.env.BASE || 'http://localhost:3000'
const LABEL = process.env.LABEL || 'after'
const OUT = path.join(os.homedir(), 'Downloads/hatchgrab-review-26dec/qr-crisp')
const SIZES = (process.env.SIZES || 'laptop,phone').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : ['dashboard', 'settings']   // ONLY=settings re-shoots one view
fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const SIZE = {
  laptop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, label: 'Laptop 1440×900 at 2× (Retina)' },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, label: 'Phone 390×844 at 3×' },
}
// The native app's user-agent marker is how proxy.ts lets the page through to authenticate its own data calls (answered here);
// the page is still the web page (no Capacitor). The event-once-1 / stamps-colour-1 pattern.
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const uaOf = size => ({ userAgent: (SIZE[size].isMobile ? pw.devices['iPhone 13'].userAgent : MAC_UA) + ' HatchGrabNativeApp' })
const local = u => u.hostname === 'localhost' || u.hostname === '127.0.0.1'

// ── made-up logos (no real brand), drawn at high resolution ─────────────────────────────────────────────────────────────
const SQUARE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080"><rect width="1080" height="1080" fill="#1F2937"/>
<circle cx="540" cy="540" r="470" fill="#F59E0B"/><circle cx="540" cy="540" r="400" fill="#FFF7ED"/>
<text x="540" y="500" font-family="Georgia, serif" font-size="150" font-weight="700" text-anchor="middle" fill="#B91C1C">FORNO</text>
<text x="540" y="650" font-family="Georgia, serif" font-size="110" font-style="italic" text-anchor="middle" fill="#1F2937">Lupo</text>
<rect x="290" y="700" width="500" height="14" rx="7" fill="#B91C1C"/><text x="540" y="800" font-family="Helvetica, Arial" font-size="54" letter-spacing="10" text-anchor="middle" fill="#1F2937">WOOD-FIRED · EST 2019</text></svg>`
const WIDE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1280"><rect width="1600" height="1280" fill="#FFFFFF"/>
<circle cx="800" cy="560" r="420" fill="#166534"/><circle cx="800" cy="560" r="360" fill="#FFFFFF"/><circle cx="800" cy="560" r="300" fill="#DC2626"/>
<text x="800" y="610" font-family="Georgia, serif" font-size="170" font-weight="700" text-anchor="middle" fill="#FFFFFF">Pizza</text>
<text x="800" y="1150" font-family="Georgia, serif" font-size="150" font-style="italic" text-anchor="middle" fill="#166534">Kitchen</text></svg>`
const LOGOS = {}
const LOGO_PATH = { square: 'qr-crisp-1/square-1080.png', wide: 'qr-crisp-1/logo-1600x1280.jpg' }
// The URL shape the real app uses (resolveTruckLogo / Manage's buildQr): a Supabase public object. It is answered here.
const STORAGE = 'https://qr-crisp-fixture.supabase.co/storage/v1/object/public/truck-media/'

const TOKEN = 'qrc1-test-kitchen-fixture', TRUCK_ID = 'qrc1-test-truck'
const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const fmtD = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmtD(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmtD(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const START = ymdOf(plus(-30)) === TODAY ? hmOf(plus(-30)) : '00:05'
const END = ymdOf(plus(300)) === TODAY ? hmOf(plus(300)) : '23:55'
const EV = { id: 'ev-qrc1', truck_id: TRUCK_ID, event_date: TODAY, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: `${START}:00`, end_time: `${END}:00`, status: 'open', auto_open: false, auto_close: false, opened_at: plus(-30).toISOString(), closed_at: null,
  confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null, van_id: 'van-1', collection_interval_mins: 5, paused_until: null,
  extra_wait_mins: 0, order_ready_override: null, is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null }
const baseTruck = logo => ({ id: TRUCK_ID, name: 'Pizza Kitchen', slug: 'test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
  money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, paused: false, auto_accept: true,
  show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
  plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', delivery_available: false,
  // ENGINE=webkit: the logo from the page's own origin — Playwright's WebKit will not hand a fulfilled CROSS-origin answer to fetch()
  // (a harness limit: the real app fetches the public Supabase object, which answers any origin, exactly as the old code did).
  qr_code_style: 'branded', logo: (process.env.ENGINE === 'webkit' ? `${BASE}/storage/v1/object/public/truck-media/` : STORAGE) + LOGO_PATH[logo], logo_storage_path: LOGO_PATH[logo] })
const MENU = { truck: { id: TRUCK_ID, name: 'Pizza Kitchen', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: [{ id: 'cat-0', name: 'Pizza', prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] }],
    items: [{ id: 'item-0', name: 'Margherita', description: '', price: 9.5, category: 'Pizza', available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }], upsell_rules: [], bundles: [] } }

async function wire(page, logo) {
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  if (process.env.DEBUG) { page.on('console', m => console.log('    [console]', m.type(), m.text().slice(0, 300))); page.on('requestfailed', r => /truck-media/.test(r.url()) && console.log('    [failed]', r.url(), r.failure() && r.failure().errorText)) }
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (process.env.DEBUG && /truck-media/.test(u.href)) console.log('    [route]', req.method(), u.href)
    // the logo, on whichever Supabase host the page builds (the dashboard is handed STORAGE; Manage builds it from its own
    // NEXT_PUBLIC_SUPABASE_URL) — answered here from the made-up file, never fetched
    if (u.pathname.startsWith('/storage/v1/object/public/truck-media/qr-crisp-1/')) {
      const which = Object.keys(LOGO_PATH).find(k => u.pathname.endsWith(LOGO_PATH[k]))
      return which ? route.fulfill({ status: 200, contentType: which === 'wide' ? 'image/jpeg' : 'image/png', headers: { 'access-control-allow-origin': '*' }, body: LOGOS[which] }) : route.fulfill({ status: 404, body: '' })
    }
    if (!local(u)) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') return json({ truck: baseTruck(logo), orders: [], slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [], effectiveOrderReady: false,
      vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: 'owner', offlinePauseEventId: EV.id, eventType: null })
    if (u.pathname === '/api/events/manage') return json({ events: [EV], order_counts: { [EV.id]: 0 } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: EV.event_date, capacityInputs: null })
    if (u.pathname === '/api/dashboard/action') return json({ ok: true })
    if (u.pathname === '/api/manage' && req.method() === 'GET') {
      const { logo: _l, ...truck } = baseTruck(logo); void _l
      return json({ truck: { ...truck, logo: null, events: [], plan_status: 'active' }, countrySettings: require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB'),
        appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
        ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [],
        categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    }
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'get_loyalty_settings' || b.action === 'get_accounting_settings') return json({ available: false })
      if (b.action === 'get_review_settings') return json({ settings: { enabled: false, url: null, place: null, timing: '2h' }, findAvailable: false })
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    }
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return { errors }
}

const MEASURE = {}
async function saveGenerated(src, name) {
  if (!src) return null
  const m = /^data:([^;,]+)((?:;[^;,]*)*),(.*)$/s.exec(src)
  if (!m) return null
  const body = /;base64/.test(m[2]) ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3]), 'utf8')
  const ext = m[1] === 'image/svg+xml' ? 'svg' : 'png'
  fs.writeFileSync(path.join(OUT, `${name}-generated.${ext}`), body)
  return { type: m[1], bytes: body.length, ...(ext === 'png' ? await sharp(body).metadata().then(x => ({ width: x.width, height: x.height }))  : {}) }
}

async function fullscreen(browser, size, logo) {
  const S = SIZE[size]
  const { label: _l, ...opts } = S; void _l
  const ctx = await browser.newContext({ ...opts, ...uaOf(size), serviceWorkers: 'block', locale: 'en-GB', timezoneId: TZ })
  const page = await ctx.newPage()
  const { errors } = await wire(page, logo)
  const name = `${LABEL}-dashboard-${logo}-${size}`
  try {
    await page.goto(`${BASE}/dashboard/${TOKEN}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 240000 })
    await page.waitForSelector('#dashboard-event-bar', { timeout: 120000 }); await page.waitForTimeout(1500)
    const direct = page.locator('button:visible', { hasText: /^QR code$/ })
    if (await direct.count()) await direct.first().click()
    else { await page.locator('button[aria-label="User menu"]:visible').first().click(); await page.waitForTimeout(300); await page.locator('button:visible', { hasText: /^QR code$/ }).first().click() }
    await page.waitForFunction(() => { const i = document.querySelector('div.fixed.inset-0.bg-white img'); return i && i.complete && i.naturalWidth > 0 }, null, { timeout: 30000 })
    await page.waitForTimeout(600)
    const info = await page.evaluate(() => { const i = document.querySelector('div.fixed.inset-0.bg-white img'); const r = i.getBoundingClientRect(); return { src: i.src, naturalWidth: i.naturalWidth, naturalHeight: i.naturalHeight, cssW: r.width, cssH: r.height, x: r.x, y: r.y, dpr: devicePixelRatio } })
    await page.screenshot({ path: path.join(OUT, `${name}.png`) })
    // the centre at device pixels: the plate (≈ 33% of the code) and a margin round it
    const c = 0.24 * info.cssW
    await page.screenshot({ path: path.join(OUT, `${name}-closeup.png`), clip: { x: info.x + info.cssW / 2 - c, y: info.y + info.cssH / 2 - c, width: 2 * c, height: 2 * c } })
    const gen = await saveGenerated(info.src, name)
    MEASURE[name] = { displayedCss: [Math.round(info.cssW), Math.round(info.cssH)], dpr: info.dpr, devicePx: Math.round(info.cssW * info.dpr), generated: gen,
      upscale: gen && gen.width ? +(info.cssW * info.dpr / gen.width).toFixed(2) : 'vector' }
    t(`${size} · ${logo} logo · full-screen QR opened and drawn (${gen ? gen.type : '?'}${gen && gen.width ? ` ${gen.width}×${gen.height}` : ''}, shown ${Math.round(info.cssW)} CSS px × ${info.dpr})`, !!gen && errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${size} · ${logo} · full-screen QR ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-${name}.png`) }).catch(() => {}) }
  await ctx.close()
}

async function settings(browser, size) {
  const S = SIZE[size]
  const { label: _l, ...opts } = S; void _l
  const ctx = await browser.newContext({ ...opts, ...uaOf(size), serviceWorkers: 'block', locale: 'en-GB', timezoneId: TZ })
  const page = await ctx.newPage()
  const { errors } = await wire(page, 'wide')
  const name = `${LABEL}-settings-wide-${size}`
  try {
    await page.goto(`${BASE}/manage/${TOKEN}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 240000 })
    await page.waitForSelector('#qr-code', { timeout: 120000 })
    await page.locator('#qr-code').scrollIntoViewIfNeeded(); await page.waitForTimeout(500)
    await page.waitForFunction(() => { const imgs = [...document.querySelectorAll('#qr-code span[role="button"] img')]; return imgs.length >= 2 && imgs.every(i => i.complete && i.naturalWidth > 0) }, null, { timeout: 60000 })
    await page.waitForTimeout(500)
    const card = page.locator('#qr-code')
    await card.screenshot({ path: path.join(OUT, `${name}-card.png`) })
    const prev = await page.evaluate(() => [...document.querySelectorAll('#qr-code span[role="button"] img')].map(i => ({ naturalWidth: i.naturalWidth, cssW: i.getBoundingClientRect().width, src: i.src })))
    // the branded preview, close
    const brandedPrev = page.locator('#qr-code span[role="button"]').nth(1)
    await brandedPrev.screenshot({ path: path.join(OUT, `${name}-preview.png`) })
    await saveGenerated(prev[1] && prev[1].src, `${name}-preview`)
    // the enlarged pop-up
    await brandedPrev.click()
    await page.waitForFunction(() => { const i = document.querySelector('div.fixed.inset-0 img.w-64'); return i && i.complete && i.naturalWidth > 0 }, null, { timeout: 60000 })
    await page.waitForTimeout(500)
    const modal = await page.evaluate(() => { const i = document.querySelector('div.fixed.inset-0 img.w-64'); const a = [...document.querySelectorAll('div.fixed.inset-0 a[download]')][0]; return { naturalWidth: i.naturalWidth, naturalHeight: i.naturalHeight, cssW: i.getBoundingClientRect().width, href: a ? a.href : null, file: a ? a.getAttribute('download') : null } })
    await page.locator('div.fixed.inset-0 > div').first().screenshot({ path: path.join(OUT, `${name}-modal.png`) })
    const dl = await saveGenerated(modal.href, `${name}-download`)
    MEASURE[name] = { previews: prev.map(p => ({ naturalWidth: p.naturalWidth, cssW: p.cssW })), modal: { naturalWidth: modal.naturalWidth, naturalHeight: modal.naturalHeight, cssW: modal.cssW }, download: dl, file: modal.file }
    t(`${size} · Settings › QR code: two previews (${prev.map(p => `${p.naturalWidth} px shown ${p.cssW} CSS`).join(', ')}), the pop-up, the download ${dl ? `${dl.width}×${dl.height}` : '—'}`, prev.length === 2 && !!dl && errors.length === 0, errors.join(' / '))
  } catch (e) { t(`${size} · Settings › QR code ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-${name}.png`), fullPage: false }).catch(() => {}) }
  await ctx.close()
}

function writeIndex() {
  const rows = []
  const pair = (title, file, note) => rows.push({ title, file, note })
  for (const size of SIZES) {
    for (const logo of ['square', 'wide']) {
      pair(`Dashboard full-screen QR — ${logo === 'square' ? 'square 1080 px logo' : '1600×1280 logo (Gusto\'s shape)'} — ${SIZE[size].label}`, `dashboard-${logo}-${size}.png`)
      pair(`…the centre, at device pixels`, `dashboard-${logo}-${size}-closeup.png`)
    }
    pair(`Manage › Settings › QR code card (1600×1280 logo) — ${SIZE[size].label}`, `settings-wide-${size}-card.png`)
    pair(`…the branded preview, close`, `settings-wide-${size}-preview.png`)
    pair(`…the enlarged "View QR code" pop-up`, `settings-wide-${size}-modal.png`)
  }
  pair('The poster download itself (1600×1280 logo)', 'settings-wide-laptop-download-generated.png', 'Before 500×502, after 2000×2008')
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const img = f => fs.existsSync(path.join(OUT, f)) ? `<a href="${f}"><img src="${f}" loading="lazy"></a>` : '<p class="miss">not taken</p>'
  const html = `<!DOCTYPE html><html lang="en-GB"><head><meta charset="utf-8"><title>qr-crisp-1 — before and after</title>
<style>body{font:15px/1.45 -apple-system,system-ui,sans-serif;margin:24px;color:#0f172a;background:#f8fafc}h1{font-size:22px}h2{font-size:16px;margin:28px 0 8px}
.row{display:grid;grid-template-columns:1fr 1fr;gap:16px}.cell{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:10px}.cell b{display:block;margin-bottom:6px}
img{max-width:100%;height:auto;display:block;border:1px solid #e2e8f0;background:#fff}.miss{color:#94a3b8}p.note{color:#475569;margin:4px 0}</style></head><body>
<h1>qr-crisp-1 — sharp QR codes, before (left) and after (right)</h1>
<p>Made-up truck copied from the test truck ("Pizza Kitchen", GB) with a branded code and a made-up high-resolution logo. Every call answered by the script; no live truck opened. Click a picture for full size. Report: docs/qr-crisp-1-report.md.</p>
${rows.map(r => `<h2>${esc(r.title)}</h2>${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}<div class="row"><div class="cell"><b>Before</b>${img(`before-${r.file}`)}</div><div class="cell"><b>After</b>${img(`after-${r.file}`)}</div></div>`).join('\n')}
${fs.existsSync(path.join(OUT, 'webkit-after-dashboard-wide-phone.png')) ? `<h2>After, in WebKit (the iPhone app's and Safari's engine) — phone 390×844 at 3×, 1600×1280 logo</h2><div class="row"><div class="cell"><b>Full screen</b>${img('webkit-after-dashboard-wide-phone.png')}</div><div class="cell"><b>The centre, at device pixels</b>${img('webkit-after-dashboard-wide-phone-closeup.png')}</div></div>` : ''}
</body></html>`
  fs.writeFileSync(path.join(OUT, 'index.html'), html)
}

;(async () => {
  LOGOS.square = await sharp(Buffer.from(SQUARE_SVG)).png().toBuffer()
  LOGOS.wide = await sharp(Buffer.from(WIDE_SVG)).jpeg({ quality: 92 }).toBuffer()
  const browser = await pw[process.env.ENGINE || 'chromium'].launch()   // ENGINE=webkit: the iPhone app's engine (LABEL=webkit-after)
  try {
    for (const size of SIZES) {
      head(`${LABEL} · ${SIZE[size].label}`)
      if (ONLY.includes('dashboard')) { await fullscreen(browser, size, 'square'); await fullscreen(browser, size, 'wide') }
      if (ONLY.includes('settings')) await settings(browser, size)
    }
  } finally { await browser.close() }
  const mf = path.join(OUT, `${LABEL}-measure.json`)
  const prevM = fs.existsSync(mf) ? JSON.parse(fs.readFileSync(mf, 'utf8')) : {}
  fs.writeFileSync(mf, JSON.stringify({ ...prevM, ...MEASURE }, null, 2))
  if (LABEL === 'after') writeIndex()
  console.log(`\n${fail ? '✗' : '✅'} qr-crisp-1-screens (${LABEL}): ${pass} passed, ${fail} failed — ${OUT}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
