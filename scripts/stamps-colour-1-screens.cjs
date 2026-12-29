#!/usr/bin/env node
// scripts/stamps-colour-1-screens.cjs — stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md). STAMPS IN COLOUR AND THE
// ACCOUNTING PREVIEW'S DEFAULT, ON SCREEN (GB, en-GB only, laptop 1280 and phone 375):
//   • SETTINGS › LOYALTY — each of the five "Stamps show" choices (Your logo · Your emoji · Star · Heart · Flame) on a made-up truck with a
//     square logo; a wide wordmark logo (fitted inside the circle, not cut off); a truck with no logo (four choices, its emoji); a 20-stamp
//     card on a 375 px phone.
//   • THE ORDER CONFIRMATION — test-truck's real order page (Pizza Kitchen — never a live truck) with the card answered here: the logo, and
//     the emoji with 20 stamps.
//   • THE LOYALTY PANEL and + ADD ORDER — /dashboard/<token> with every /api call answered here (the loyalty-3-screens pattern).
//   • SETTINGS › ACCOUNTING — the localhost preview's default (NOT connected: Connect buttons needing keys) and, with "Pretend Xero is
//     connected", the "VAT rates" row with its help line. The pages come from lib/accounting/preview.ts itself (bundled here).
// The logo stamps are made by lib/loyalty/mark.ts logoToStamp from made-up logos (bundled here), served at /api/loyalty/stamp/<truck>.
//   1 · the ONE dev server is running:  npm run dev   (http://localhost:3000)
//   2 · node scripts/stamps-colour-1-screens.cjs        SIZES=1280,375 (default)   ONLY=settings,customer,dashboard,accounting
// ONE headless Chromium, closed at the end. Nothing is written anywhere: anything not on localhost is aborted, every /api call is answered
// here. Writes docs/stamps-colour-1/<name>-<size>.png (images stay out of git).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const sharp = require(require.resolve('sharp', { paths: [REPO] }))
const kit = require('./_render-kit.cjs')({ cacheTag: 'stamps-colour-1-screens' })
const BASE = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/stamps-colour-1')
const SIZES = (process.env.SIZES || '1280,375').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const TZ = 'Europe/London'
const TIME = { timeZone: TZ, locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
const MAC_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const SIZE = { 1280: { width: 1280, height: 860 }, 375: { width: 375, height: 812, phone: true } }
async function newPage(browser, size, native = true) {
  const S = SIZE[size]
  const ua = (S.phone ? pw.devices['iPhone 13'].userAgent : MAC_UA) + (native ? ' HatchGrabNativeApp' : '')
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: S.width, height: S.height }, deviceScaleFactor: 2, isMobile: !!S.phone, hasTouch: !!S.phone, userAgent: ua, locale: 'en-GB', timezoneId: TZ })
  const page = await ctx.newPage()
  await page.addInitScript(() => {
    const t0 = Date.now(); const ab = AbortController.prototype.abort
    AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
    try { localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString()) } catch { /* private */ }
  })
  return { ctx, page }
}
const hidePortal = page => page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
const shots = []
const shot = async (page, name, size, sel, caption) => {
  await hidePortal(page); const file = `${name}-${size}.png`; const p = path.join(OUT, file)
  if (sel === '#loyalty' && size === '375') {
    // Manage scrolls inside its own <main> under a fixed header: on a phone, the screen itself with "Stamps show" and the card in view
    const vp = page.viewportSize()
    await page.setViewportSize({ width: vp.width, height: 1150 }); await page.waitForTimeout(300)
    await page.evaluate(() => document.querySelector('[data-loyalty-preview]')?.scrollIntoView({ block: 'end' })); await page.waitForTimeout(500)
    await page.screenshot({ path: p }); await page.setViewportSize(vp); await page.waitForTimeout(200)
  } else if (sel) {
    // an element taller than the screen comes out clipped, and on a phone the sticky header lies over it: make the screen as tall as the page
    // for the shot (nothing scrolls, the header stays at the top), then put it back
    const vp = page.viewportSize(); const h = await page.evaluate(() => document.documentElement.scrollHeight)
    await page.setViewportSize({ width: vp.width, height: Math.min(Math.max(h, vp.height), 8000) }); await page.waitForTimeout(400)
    await page.locator(sel).first().screenshot({ path: p }).catch(() => page.screenshot({ path: p }))
    await page.setViewportSize(vp); await page.waitForTimeout(200)
  } else await page.screenshot({ path: p })
  shots.push({ file, caption: `${caption} — ${size === '375' ? 'phone 375' : 'laptop 1280'}` })
}
const txtOf = async (page, sel) => ((await page.locator(sel).first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim()
const local = u => u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1'
function geometry(sel) {
  const box = document.querySelector(sel)
  if (!box) return null
  const cr = box.getBoundingClientRect(); const out = []
  for (const el of box.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    if (el.closest('select')) continue
    if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 30)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(cr.left)}–${Math.round(cr.right)}`)
  }
  if (cr.right > innerWidth + 0.5 || cr.left < -0.5) out.push(`box ${Math.round(cr.left)}–${Math.round(cr.right)} vs viewport ${innerWidth}`)
  return { out }
}
const fits = async (page, W, step, sel) => {
  const g = await page.evaluate(geometry, sel)
  t(`${W} ${step}: nothing sticks out of its box or the screen`, g && g.out.length === 0, g && g.out.slice(0, 4).join(' / '))
  t(`${W} ${step}: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
}
/** The stamps in a box: what each shows (src), earned / to go, size, earned background, to-go border + filter. */
const stampsIn = (page, sel) => page.evaluate(s => [...document.querySelectorAll(`${s} [data-stamp]`)].map(li => {
  const cs = getComputedStyle(li); const img = li.querySelector('img'); const r = li.getBoundingClientRect(); const ir = img ? img.getBoundingClientRect() : null
  return { kind: li.getAttribute('data-stamp'), src: img ? img.getAttribute('src') : null, w: Math.round(r.width), h: Math.round(r.height), bg: cs.backgroundColor, border: cs.borderTopStyle,
    filter: img ? getComputedStyle(img).filter : null, imgW: ir ? Math.round(ir.width) : 0, loaded: img ? img.complete && img.naturalWidth > 0 : false }
}), sel)

// ══ LOGOS (made by the real logoToStamp) ══════════════════════════════════════════════════════════════════════════════════
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect width="400" height="400" fill="#fff"/><circle cx="200" cy="200" r="190" fill="#E0531F"/><circle cx="200" cy="200" r="150" fill="#FFF4E6"/>
<path d="M120 250 L200 110 L280 250 Z" fill="#E0531F"/><circle cx="170" cy="215" r="14" fill="#7A1F0B"/><circle cx="228" cy="200" r="12" fill="#2F7D32"/><circle cx="205" cy="238" r="11" fill="#7A1F0B"/>
<rect x="115" y="262" width="170" height="30" rx="15" fill="#2D1B0E"/></svg>`
const WIDE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="220"><rect width="900" height="220" fill="#fff"/><rect x="20" y="30" width="860" height="160" rx="40" fill="#1D4ED8"/>
<rect x="70" y="80" width="60" height="60" fill="#fff"/><rect x="160" y="80" width="200" height="60" rx="30" fill="#fff"/><rect x="390" y="80" width="140" height="60" fill="#FACC15"/><rect x="560" y="80" width="270" height="60" rx="30" fill="#fff"/></svg>`
const PNG = {}

// ══ SETTINGS › LOYALTY ════════════════════════════════════════════════════════════════════════════════════════════════════
const TOKEN = 'sc1-test-kitchen-fixture'
const TRUCK_ID = 'sc1-truck'
const GB_SETTINGS = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
const ITEMS = [{ id: 'i-marg', name: 'Margherita', price: 10, visible: true, categoryId: 'c-pizza' }, { id: 'i-pep', name: 'Pepperoni', price: 12, visible: true, categoryId: 'c-pizza' }, { id: 'i-gb', name: 'Garlic bread', price: 3.5, visible: true, categoryId: 'c-sides' }]
const CATEGORIES = [{ id: 'c-pizza', name: 'Pizza' }, { id: 'c-sides', name: 'Sides' }]
const COLOUR = '#B0401A'
const manageTruck = () => ({ id: TRUCK_ID, name: 'Test Kitchen (stamps-colour-1)', slug: 'sc1-test-kitchen', dashboard_token: TOKEN, country: 'GB', currency: 'GBP',
  money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
  show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
  plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', events: [], plan_status: 'active' })
const SETTINGS = { enabled: true, stampsRequired: 8, rewardType: 'free_item', rewardMenuItemId: null, rewardCategoryIds: ['c-pizza'], rewardItemIds: [], rewardCapMinor: null, rewardAmountMinor: null, rewardLabel: 'A free pizza', rewardExpiry: '12m', stampStyle: null }
const LOGO_URL = `/api/loyalty/stamp/${TRUCK_ID}?v=fixture`, WIDE_URL = `/api/loyalty/stamp/${TRUCK_ID}-wide?v=fixture`
const KEY = { emoji: '1f355', star: '2b50', heart: '2764', flame: '1f525', taco: '1f32e' }
function loyaltyPage(kind) {
  const logo = kind === 'nologo' ? null : kind === 'wide' ? WIDE_URL : LOGO_URL
  const emoji = kind === 'nologo' ? { emoji: '🌮', src: `/loyalty-emoji/${KEY.taco}.svg` } : { emoji: '🍕', src: `/loyalty-emoji/${KEY.emoji}.svg` }
  return { available: true, planAllows: true, settings: { ...SETTINGS, stampsRequired: kind === 'twenty' ? 20 : 8 }, items: ITEMS, categories: CATEGORIES,
    look: { truckName: 'Test Kitchen (stamps-colour-1)', colour: COLOUR, stamp: logo ? { kind: 'logo', url: logo } : { kind: 'emoji', ...emoji } }, logoStamp: logo, emoji }
}
let ACC = null   // lib/accounting/preview.ts, bundled
async function wireManage(page, state) {
  const errors = []; const log = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!local(u)) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname.startsWith('/api/loyalty/stamp/')) return route.fulfill({ status: 200, contentType: 'image/png', body: u.pathname.endsWith('-wide') ? PNG.wide : PNG.logo })
    if (u.pathname === '/api/manage' && req.method() === 'GET') return json({ truck: manageTruck(), countrySettings: GB_SETTINGS,
      appsAvailable: { ios: false, android: false }, plans: require('./_plans-catalog-fixture.cjs').seedCatalog(), whatsappConnection: null, whatsappUsage: null, userRole: 'owner', currentUserId: null,
      ownerEmail: 'test@example.com', ownerAuthUserId: null, categories: [], items: [], subcategories: [], modifierGroups: [], modifierOptions: [],
      categoryModGroups: [], itemModGroups: [], bundles: [], upsellRules: [], pendingEmailChange: null })
    if (u.pathname === '/api/manage') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'get_loyalty_settings') return state.page ? json(state.page) : json({ available: false })
      if (b.action === 'update_loyalty_settings') { log.push(b); const { action, ...rest } = b; void action; state.page.settings = { ...state.page.settings, ...rest }; return json({ ok: true, settings: state.page.settings, look: state.page.look }) }
      if (b.action === 'get_accounting_settings') return state.accounting ? json(state.accounting) : json({ available: false })
      if (b.action === 'get_review_settings') return json({ settings: { enabled: false, url: null, place: null, timing: '2h' }, findAvailable: false })
      if (b.action === 'delivery_status') return json({ cardReady: true, open: 0, next: null, lookupReady: true })
      return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    }
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return { errors, log }
}
const goManage = async (page, sel) => {
  await page.goto(`${BASE}/manage/${TOKEN}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 240000 })
  await page.waitForSelector(sel, { timeout: 120000 }); await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.waitForTimeout(1200)
}
const waitImgs = page => page.waitForFunction(() => [...document.querySelectorAll('[data-stamp-picture]')].every(i => i.complete && i.naturalWidth > 0), null, { timeout: 15000 }).catch(() => {})

async function settings(browser, size) {
  const W = size
  // the five choices, a square logo
  {
    const { ctx, page } = await newPage(browser, size)
    const state = { page: loyaltyPage('logo') }
    const { errors, log } = await wireManage(page, state)
    try {
      await goManage(page, '[data-loyalty-style]'); await waitImgs(page)
      const chips = await page.evaluate(() => [...document.querySelectorAll('[data-loyalty-style] [data-style]')].map(b => ({ k: b.getAttribute('data-style'), text: b.innerText.trim(), on: b.getAttribute('aria-checked') })))
      t(`${W} "Stamps show": exactly Your logo · Your emoji · Star · Heart · Flame (no food icons, no "More")`, chips.map(c => c.text).join(' · ') === 'Your logo · Your emoji · Star · Heart · Flame', chips)
      t(`${W} nothing saved yet: automatic = "Your logo" chosen (the truck has a logo)`, chips.find(c => c.k === 'logo')?.on === 'true' && chips.filter(c => c.on === 'true').length === 1)
      const expect = { logo: 'api/loyalty/stamp', emoji: `/loyalty-emoji/${KEY.emoji}.svg`, star: `/loyalty-emoji/${KEY.star}.svg`, heart: `/loyalty-emoji/${KEY.heart}.svg`, flame: `/loyalty-emoji/${KEY.flame}.svg` }
      let n = 1
      for (const k of ['logo', 'emoji', 'star', 'heart', 'flame']) {
        if (k !== 'logo') { await page.locator(`[data-loyalty-style] [data-style="${k}"]`).click(); await page.waitForTimeout(500); await waitImgs(page) }
        const st = await stampsIn(page, '[data-loyalty-preview]')
        const e = st.find(s => s.kind === 'earned'), x = st.find(s => s.kind === 'empty')
        t(`${W} ${k}: ${k === 'logo' ? 'nothing saved' : `"${k}" saved`}; every stamp shows ${k === 'logo' ? 'the logo stamp' : expect[k].split('/').pop()}, loaded`, (k === 'logo' ? log.length === 0 : log.at(-1)?.stampStyle === k) && st.length === 8 && st.every(s => s.src && s.src.includes(expect[k]) && s.loaded), { log: log.at(-1), st: st.slice(0, 2) })
        t(`${W} ${k}: 44 px circles; earned white with the picture ${k === 'logo' ? 'filling it (40 px inside a 2 px ring)' : 'at ~70% (31 px)'}; to go dashed, greyscale and faint`,
          e && x && e.w === 44 && e.h === 44 && e.bg === 'rgb(255, 255, 255)' && e.imgW === (k === 'logo' ? 40 : 31) && x.border === 'dashed' && /grayscale\(1\)/.test(x.filter) && /opacity\(0\.28\)/.test(x.filter) && !e.filter?.includes('grayscale'), { e, x })
        await fits(page, W, k, '#loyalty')
        await shot(page, `${n++}-settings-${k}`, size, '#loyalty', `Settings › Loyalty — "Stamps show": ${{ logo: 'Your logo', emoji: 'Your emoji', star: 'Star', heart: 'Heart', flame: 'Flame' }[k]}`)
      }
      t(`${W} settings: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} settings: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-settings-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
  // a wide wordmark, no logo, 20 stamps
  for (const kind of ['wide', 'nologo', ...(size === '375' ? ['twenty'] : [])]) {
    const { ctx, page } = await newPage(browser, size)
    const state = { page: loyaltyPage(kind) }
    const { errors } = await wireManage(page, state)
    try {
      await goManage(page, '[data-loyalty-style]'); await waitImgs(page)
      const chips = await page.evaluate(() => [...document.querySelectorAll('[data-loyalty-style] [data-style]')].map(b => ({ k: b.getAttribute('data-style'), text: b.innerText.trim(), on: b.getAttribute('aria-checked') })))
      const st = await stampsIn(page, '[data-loyalty-preview]')
      if (kind === 'wide') t(`${W} wide logo: the logo stamp (made by logoToStamp: fitted inside the circle) on every stamp`, st.every(s => s.src.includes('-wide') && s.loaded) && chips[0].text === 'Your logo')
      if (kind === 'nologo') t(`${W} no logo: four choices (Your emoji · Star · Heart · Flame), "Your emoji" chosen, the stamps show the truck's 🌮`, chips.map(c => c.text).join(' · ') === 'Your emoji · Star · Heart · Flame' && chips[0].on === 'true' && st.every(s => s.src.includes(KEY.taco) && s.loaded), chips)
      if (kind === 'twenty') {
        const rows = await page.evaluate(() => [...document.querySelectorAll('[data-loyalty-preview] [data-stamp-row]')].map(r => r.children.length))
        t(`${W} 20 stamps on a 375 px phone: four rows of 5, all 44 px`, rows.join('+') === '5+5+5+5' && st.length === 20 && st.every(s => s.w === 44), rows)
      }
      await fits(page, W, kind, '#loyalty')
      await shot(page, `6-settings-${kind}`, size, kind === 'twenty' ? '[data-loyalty-preview]' : '#loyalty', { wide: 'Settings › Loyalty — a wide wordmark logo, fitted inside the circle', nologo: 'Settings › Loyalty — a truck with no logo: four choices, its emoji', twenty: 'Settings › Loyalty — a 20-stamp card' }[kind])
      t(`${W} ${kind}: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} ${kind}: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-${kind}-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
}

// ══ SETTINGS › ACCOUNTING ═════════════════════════════════════════════════════════════════════════════════════════════════
async function accounting(browser, size) {
  const W = size
  for (const st of ['disconnected', 'connected']) {
    const { ctx, page } = await newPage(browser, size)
    const state = { page: null, accounting: ACC.previewAccountingPage(st, true, 'VAT', ['xero', 'quickbooks']) }
    const { errors } = await wireManage(page, state)
    try {
      await goManage(page, '[data-accounting-header]')
      const txt = await txtOf(page, '#accounting')
      if (st === 'disconnected') {
        const btns = await page.evaluate(() => [...document.querySelectorAll('[data-accounting-connect-button]')].map(b => ({ p: b.getAttribute('data-accounting-connect-button'), text: b.innerText.trim(), disabled: b.disabled, keys: b.hasAttribute('data-needs-keys') })))
        t(`${W} default (no cookie) = NOT connected: both Connect buttons greyed out, "Needs the Xero app keys" / "Needs the Intuit app keys"`, ACC.accountingPreviewState({ headers: { get: () => null } }) === 'disconnected'
          && btns.length === 2 && btns.every(b => b.disabled && b.keys) && btns[0].text === 'Needs the Xero app keys' && btns[1].text === 'Needs the Intuit app keys' && !txt.includes('Pizza Kitchen Ltd'), btns)
        await shot(page, '10-accounting-default', size, '#accounting', 'Settings › Accounting — the localhost default: not connected')
      } else {
        const row = await txtOf(page, '[data-accounting-row="tax"]')
        t(`${W} "Pretend Xero is connected": the row is "VAT rates" with "Match each rate you charge to the same rate in Xero." (not "Registered for VAT?")`, /^VAT rates/.test(row) && row.includes('Match each rate you charge to the same rate in Xero.') && !txt.includes('Registered for'), row)
        await shot(page, '11-accounting-connected', size, '#accounting', 'Settings › Accounting — "Pretend Xero is connected": the VAT rates row')
      }
      await fits(page, W, `accounting ${st}`, '#accounting')
      t(`${W} accounting ${st}: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} accounting ${st}: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-accounting-${st}-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
}

// ══ THE ORDER CONFIRMATION (test-truck's real order page; the card answered here) ═════════════════════════════════════════
const ORDER_KEY = 'sc1screensorderkey01'
function confirmation(kind) {
  const twenty = kind === 'emoji20'
  return { id: 41, status: 'confirmed', truck_name: 'Pizza Kitchen', truck_logo: null, slot: '18:30', requested_slot: '18:30', asap_estimate: null,
    items: [{ name: 'Margherita', quantity: 1, unit_price: 10, modifiers: [] }], deals: [], total: 10, charges: null, payment_status: 'unpaid', customer_email: 'sam@example.com',
    money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, order_type: 'collection',
    loyalty: { truckName: 'Pizza Kitchen', colour: COLOUR, stamp: twenty ? { kind: 'emoji', emoji: '🍕', src: `/loyalty-emoji/${KEY.emoji}.svg` } : { kind: 'logo', url: LOGO_URL }, perVisit: true,
      card: twenty ? { stamps: 13, target: 20, left: 7, alreadyThisVisit: false, stampedThisOrder: false, ready: null } : { stamps: 5, target: 8, left: 3, alreadyThisVisit: false, stampedThisOrder: false, ready: null },
      reward: { type: 'free_item', label: 'A free pizza', dish: null, amountMinor: null } } }
}
async function customer(browser, size) {
  const W = size
  for (const kind of ['logo', 'emoji20']) {
    const { ctx, page } = await newPage(browser, size, false)
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    await page.route('**/*', async route => {
      const req = route.request(); const u = new URL(req.url())
      if (!local(u)) return route.abort()
      if (u.pathname.startsWith('/api/loyalty/stamp/')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG.logo })
      if (!u.pathname.startsWith('/api/')) return route.continue()
      if (u.pathname === `/api/orders/${ORDER_KEY}`) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(confirmation(kind)) })
      if (req.method() !== 'GET') return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"not sent (stamps-colour-1-screens)"}' })
      return route.continue()
    })
    try {
      await page.goto(`${BASE}/trucks/test-truck/order?confirm=${ORDER_KEY}`, { waitUntil: 'domcontentloaded', timeout: 240000 })
      await page.waitForSelector('[data-order-loyalty] [data-stamp]', { timeout: 120000 }); await waitImgs(page); await page.waitForTimeout(500)
      const st = await stampsIn(page, '[data-order-loyalty]')
      if (kind === 'logo') t(`${W} confirmation: 8 stamps (5 earned) showing the logo in colour, 44 px`, st.length === 8 && st.filter(s => s.kind === 'earned').length === 5 && st.every(s => s.src.includes('api/loyalty/stamp') && s.loaded && s.w === 44), st.slice(0, 2))
      else {
        const rows = await page.evaluate(() => [...document.querySelectorAll('[data-order-loyalty] [data-stamp-row]')].map(r => r.children.length))
        t(`${W} confirmation, 20 stamps: four rows of 5, the 🍕 picture, 13 earned`, rows.join('+') === '5+5+5+5' && st.filter(s => s.kind === 'earned').length === 13 && st.every(s => s.src.includes(KEY.emoji) && s.loaded), rows)
      }
      await fits(page, W, `confirmation ${kind}`, '[data-order-loyalty]')
      await page.locator('[data-order-loyalty]').scrollIntoViewIfNeeded()
      await shot(page, kind === 'logo' ? '7-confirmation-logo' : '8-confirmation-emoji-20', size, '[data-order-loyalty]', kind === 'logo' ? 'The order confirmation — the logo stamps' : 'The order confirmation — "Your emoji", a 20-stamp card')
      t(`${W} confirmation ${kind}: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} confirmation ${kind}: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-confirmation-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
}

// ══ THE LOYALTY PANEL AND + ADD ORDER (dashboard fixtures) ════════════════════════════════════════════════════════════════
const fmtD = (d, o) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...o }).format(d)
const now = new Date()
const ymdOf = d => fmtD(d, { year: 'numeric', month: '2-digit', day: '2-digit' }).split('/').reverse().join('-')
const hmOf = d => fmtD(d, { hour: '2-digit', minute: '2-digit', hour12: false })
const plus = mins => new Date(now.getTime() + mins * 60_000)
const TODAY = ymdOf(now)
const DTOKEN = 'sc1-dash-fixture', DTRUCK = 'sc1-dash-truck'
const START = ymdOf(plus(-30)) === TODAY ? hmOf(plus(-30)) : '00:05'
const END = ymdOf(plus(300)) === TODAY ? hmOf(plus(300)) : '23:55'
const EV = { id: 'ev-sc1', truck_id: DTRUCK, event_date: TODAY, venue_name: 'Market Square', venue_address: null, address: null, town: 'Royston', postcode: 'SG8 7AA',
  start_time: `${START}:00`, end_time: `${END}:00`, status: 'open', auto_open: false, auto_close: false, opened_at: plus(-30).toISOString(), closed_at: null,
  confirmed_at: plus(-1440).toISOString(), customer_note: null, notes: null, source: null, van_id: 'van-1', collection_interval_mins: 5, paused_until: null,
  extra_wait_mins: 0, order_ready_override: null, is_private: false, private_name: null, event_type_id: null, overlap_dismissed_at: null }
const dashTruck = () => ({ id: DTRUCK, name: 'Test Kitchen (stamps-colour-1)', slug: 'sc1-dash', dashboard_token: DTOKEN, country: 'GB', currency: 'GBP',
  money: { currency: 'GBP', locale: 'en-GB' }, time: TIME, mode: 'village', venue_name: null, logo: null, paused: false, auto_accept: true,
  show_paid_step: false, completion_presses: 'one', takes_cash: true, kds_mode: false, crew_mode: 'solo', display_mode: 'grid', keep_screen_on: false,
  plan: 'pro', trial_expires_at: null, feature_overrides: null, truck_emoji: '🍕', sound_config: { new_orders: 'off', order_due: false }, timezone: TZ,
  phone: { phoneCountry: 'GB', short_name: 'UK', phone_example: '07700 900123' }, add_order_layout: 'tabs', delivery_available: false,
  loyalty_panel: { on: true, target: 8, rewardType: 'free_item', rewardLabel: 'A free pizza' } })
const MENU_ITEMS = [['Margherita', 9.5, 'Pizza'], ['Pepperoni', 11, 'Pizza'], ['Garlic Bread', 4.5, 'Sides']]
  .map(([name, price, category], i) => ({ id: `item-${i}`, name, description: '', price, category, available: true, stock_remaining: null, allergens: [], dietary: [], spiciness: null, modifierGroups: [] }))
const MENU = { truck: { id: DTRUCK, name: 'Test Kitchen (stamps-colour-1)', money: { currency: 'GBP', locale: 'en-GB' }, time: TIME },
  menu: { categories: ['Pizza', 'Sides'].map((n, i) => ({ id: `cat-${i}`, name: n, prep_secs: 0, batch_size: null, allowNotes: false, modifierGroups: [], subcategories: [] })), items: MENU_ITEMS, upsell_rules: [], bundles: [] } }
const CARD = '00000000-0000-4000-8000-0000000000b2'
const ROWS = [{ cardId: CARD, name: 'Bob', contact: 'bob@example.com', stamps: 5, target: 8, ready: false, today: true }]
const PANEL_CUSTOMER = { look: { colour: COLOUR, stamp: { kind: 'logo', url: LOGO_URL } }, cardId: CARD, name: 'Bob', contact: 'bob@example.com', orders: 6, stamps: 5, target: 8, rewards: [],
  history: [{ kind: 'stamp', at: plus(-60 * 24).toISOString(), order: '17', market: 'Market Square', reversed: null }] }
async function wireDash(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!local(u)) return route.abort()
    if (u.pathname.startsWith('/api/loyalty/stamp/')) return route.fulfill({ status: 200, contentType: 'image/png', body: PNG.logo })
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/dashboard') return json({ truck: dashTruck(), orders: [], slots: [], payments: {}, heldAuthorisations: [], paymentFailures: [], effectiveOrderReady: false,
      vanOrderReadyDefault: false, vanShowCookingStep: false, catConfigs: {}, activeVanCount: 1, vanBuzzerCount: null, requiresPin: false, userRole: 'owner', offlinePauseEventId: EV.id, eventType: null })
    if (u.pathname === '/api/events/manage') return json({ events: [EV], order_counts: { [EV.id]: 0 } })
    if (u.pathname === '/api/events/affected-orders') return json({ orders: [] })
    if (u.pathname === '/api/event-types') return json({ ok: true, types: [] })
    if (u.pathname.startsWith('/api/menu/')) return json(MENU)
    if (u.pathname.startsWith('/api/slots/')) return json({ slots: [], queueByCat: {}, catConfigs: {}, tz: TZ, queryDate: EV.event_date, capacityInputs: null })
    if (u.pathname === '/api/dashboard/action') {
      const b = JSON.parse(req.postData() || '{}')
      if (b.action === 'loyalty_lookup') return json({ ok: true, enabled: true, answer: b.email === 'bob@example.com' ? { state: 'found', cardId: CARD, stamps: 5, target: 8, alreadyThisVisit: false, ready: null } : { state: 'new' } })
      if (b.action === 'loyalty_panel_list') return json({ ok: true, enabled: true, rows: ROWS, more: false })
      if (b.action === 'loyalty_panel_customer') return json({ ok: true, enabled: true, customer: PANEL_CUSTOMER })
      return json({ ok: true })
    }
    if (u.pathname === '/api/manage') return json({ ok: true, vans: [{ id: 'van-1', name: 'Van 1', active: true }] })
    if (u.pathname === '/api/auth/me') return json({ error: 'signed out' }, 401)
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  return { errors }
}
const goDash = async page => { await page.goto(`${BASE}/dashboard/${DTOKEN}?tab=orders`, { waitUntil: 'domcontentloaded', timeout: 180000 }); await page.waitForSelector('#dashboard-event-bar', { timeout: 120000 }); await page.waitForTimeout(2500) }
async function dashboard(browser, size) {
  const W = size
  // the Loyalty panel, from the ? menu
  {
    const { ctx, page } = await newPage(browser, size)
    const { errors } = await wireDash(page)
    try {
      await goDash(page)
      await page.locator('button:visible', { hasText: '?' }).last().click(); await page.waitForTimeout(400)
      await page.locator('[data-menu-loyalty]:visible').click(); await page.waitForSelector('[data-loyalty-row]', { timeout: 10000 })
      await page.locator('[data-loyalty-row]').first().click(); await page.waitForSelector('[data-loyalty-card] [data-stamp]', { timeout: 10000 }); await waitImgs(page); await page.waitForTimeout(700)
      const st = await stampsIn(page, '[data-loyalty-card]')
      t(`${W} the Loyalty panel: Bob's card, 8 stamps (5 earned) showing the logo in colour, 44 px`, st.length === 8 && st.filter(s => s.kind === 'earned').length === 5 && st.every(s => s.src.includes('api/loyalty/stamp') && s.loaded && s.w === 44), st.slice(0, 2))
      await fits(page, W, 'panel', '[data-loyalty-card]')
      await shot(page, '9-loyalty-panel', size, null, 'The Loyalty panel — a customer\'s card')
      t(`${W} panel: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} panel: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-panel-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
  // + Add order: the loyalty line (words only), and the panel it opens (the stamps)
  {
    const { ctx, page } = await newPage(browser, size)
    const { errors } = await wireDash(page)
    try {
      await goDash(page)
      await page.locator('button', { hasText: /^\+ Add order|Add order$/ }).first().click(); await page.waitForTimeout(900)
      const det = page.locator('details:visible').filter({ has: page.locator('summary') })
      if (!(await det.count())) {
        const row = page.locator('div.py-2:visible', { has: page.locator('p', { hasText: /^Pepperoni$/ }) }).first()
        if (await row.count()) { await row.locator('button[title]').first().click(); await page.waitForTimeout(300) }
        const opener = page.locator('button:visible:enabled', { hasText: /View order|Review order|Checkout|items? ·|Basket|Continue/i }).first()
        if (await opener.count()) { await opener.click(); await page.waitForTimeout(700) }
      } else { const b = page.locator('button:visible', { hasText: 'Pepperoni' }).first(); if (await b.count()) { await b.click(); await page.waitForTimeout(300) } }
      await page.locator('details:visible').first().locator('summary').click(); await page.waitForTimeout(400)
      await page.locator('details:visible input[inputmode=email]').first().fill('bob@example.com'); await page.waitForSelector('[data-loyalty-line]:visible', { timeout: 6000 }).catch(() => {})
      await page.waitForTimeout(600)
      const line = await txtOf(page, '[data-loyalty-line]:visible')
      t(`${W} + Add order: "✓ Loyalty card found · 5 of 8 · stamp added when collected" (words only, as before)`, line === '✓ Loyalty card found · 5 of 8 · stamp added when collected', line)
      await shot(page, '12-add-order-line', size, 'details[open]', '+ Add order — the loyalty line')
      await page.locator('[data-loyalty-line-open]:visible').click(); await page.waitForSelector('[data-loyalty-card] [data-stamp]', { timeout: 10000 }); await waitImgs(page); await page.waitForTimeout(700)
      const st = await stampsIn(page, '[data-loyalty-card]')
      t(`${W} + Add order: tapping the line opens Bob's card — the same colour stamps`, st.length === 8 && st.every(s => s.src.includes('api/loyalty/stamp') && s.loaded))
      await shot(page, '13-add-order-card', size, null, '+ Add order — tapping the line opens the card')
      t(`${W} + Add order: no page error`, errors.length === 0, errors.join(' / '))
    } catch (e) { t(`${W} + Add order: ran to the end`, false, String(e).slice(0, 500)); await page.screenshot({ path: path.join(OUT, `debug-addorder-${W}.png`) }).catch(() => {}) }
    await ctx.close()
  }
}

async function run() {
  for (const k of ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'INTUIT_CLIENT_ID', 'INTUIT_CLIENT_SECRET', 'QUICKBOOKS_CLIENT_ID', 'QUICKBOOKS_CLIENT_SECRET']) delete process.env[k]
  globalThis.__sharp = sharp
  const B = await kit.bundle('sc1s', ["export { logoToStamp } from '@/lib/loyalty/mark'", "export { accountingPreviewState, previewAccountingPage } from '@/lib/accounting/preview'"].join('\n'), { stubs: { sharp: 'module.exports = globalThis.__sharp' } })
  ACC = B
  PNG.logo = (await B.logoToStamp(await sharp(Buffer.from(LOGO_SVG)).png().toBuffer())).png
  PNG.wide = (await B.logoToStamp(await sharp(Buffer.from(WIDE_SVG)).png().toBuffer())).png
  fs.writeFileSync(path.join(OUT, 'logo-stamp.png'), PNG.logo); fs.writeFileSync(path.join(OUT, 'logo-stamp-wide.png'), PNG.wide)
  const browser = await pw.chromium.launch()
  try {
    for (const size of SIZES) {
      if (want('settings')) { head(`SETTINGS › LOYALTY ${size}`); await settings(browser, size) }
      if (want('customer')) { head(`CONFIRMATION ${size}`); await customer(browser, size) }
      if (want('dashboard')) { head(`PANEL AND + ADD ORDER ${size}`); await dashboard(browser, size) }
      if (want('accounting')) { head(`SETTINGS › ACCOUNTING ${size}`); await accounting(browser, size) }
    }
  } finally { await browser.close() }
  fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(shots, null, 1))
  console.log(`\n${fail ? '✗' : '✓'} stamps-colour-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
}
run().catch(e => { console.error(e); process.exit(1) })
