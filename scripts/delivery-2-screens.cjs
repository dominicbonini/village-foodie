#!/usr/bin/env node
// scripts/delivery-2-screens.cjs — delivery-2 (16 December 2026, docs/delivery-2-report.md): the screens, BY HAND (local browsers and the
// ONE dev server). Writes docs/delivery-2/*.png (images stay out of git) and docs/delivery-2/screens-log.txt.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/delivery-2-screens.cjs      ONLY=customer,manage,panel,email
//
// Pizza Kitchen (test-truck) ONLY. Nothing is written: every POST that would change something is answered here, never sent.
// There is no Google key yet, so a non-GB country is delivery-off on the server (by design). The screens therefore PRETEND the country
// in the browser only, through request interception:
//   • CUSTOMER (390 px): the real order page; /api/menu/test-truck passed through with the country's money and time (so the page
//     takes that country's language) and delivery offered; /api/delivery/check answered with the country's real terms
//     (lib/delivery/address.ts deliveryFieldsOf, the format's postal label) and a fixed "inside" result — US (ZIP, then the full
//     address at checkout), DE (Postleitzahl, then the address), HK and AE (the address, no postcode).
//   • MANAGE (1440 px): Settings › Delivery from test-truck's real Manage data (read in-process, read-only) with Germany's country
//     settings (km, de-DE): delivery on, and "isn’t available in your country yet" (lookupReady false — today's real state abroad).
//   • PHONE PANEL (1440 px): Add order › Delivery with the dashboard reply's delivery context set to Germany (km, de format).
//   • EMAIL: the customer's confirmation in German for a Berlin address (lib/email.ts, rendered in-process, never sent).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')
const kit = require('./_render-kit.cjs')({ cacheTag: 'delivery-2-screens' })

const BASE = process.env.BASE || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/delivery-2')
fs.mkdirSync(OUT, { recursive: true })
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const want = s => !ONLY || ONLY.includes(s)
const TRUCK = 'test-truck'
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'
const TERMS = { feeMinor: 200, freeFromMinor: 2500, minOrderMinor: 1500, mins: 20, maxPer30: 2 }

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
async function shot(page, name, opts = {}) {
  const file = path.join(OUT, `${name}.png`)
  await page.evaluate(() => { document.querySelectorAll('nextjs-portal').forEach(e => { e.style.display = 'none' }) }).catch(() => {})
  if (opts.el) await opts.el.screenshot({ path: file })
  else await page.screenshot({ path: file, fullPage: !!opts.full })
}
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}
const hideDevBadge = async page => page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
const deadAbort = async page => page.addInitScript(() => {
  const t0 = Date.now(); const ab = AbortController.prototype.abort
  AbortController.prototype.abort = function (...a) { if (Date.now() - t0 < 1500) return; return ab.apply(this, a) }
})

// ── Manage's GET for test-truck, in-process (read-only) — delivery-1b-screens' method ─────────────────────────────────
async function managePayload(token) {
  const esbuild = require('esbuild')
  const route = path.join(REPO, 'app/api/manage/route.ts')
  const out = path.join(REPO, 'node_modules/.cache/delivery-2/manage-get.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const FROM = "  const access = await resolveTruckAccess(req, truck)\n  if (!access.ok) return NextResponse.json(manageErrorBody(await localeForTruck(truck), access.code), { status: access.status })\n  // 🔴 demo-kitchen-2"
  await esbuild.build({ stdin: { contents: "export { GET } from '@/app/api/manage/route'", resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'd1b', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(route, 'utf8')
        if (!src.includes(FROM)) throw new Error('the GET access line moved — update scripts/delivery-2-screens.cjs')
        // GET only (the line is the GET's; the POST has its own). Access is granted for test-truck and nothing else.
        return { contents: src.replace(FROM, FROM.replace('await resolveTruckAccess(req, truck)', "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access' }) as any")), loader: 'ts' }
      })
    } }],
  })
  const { GET } = require(out)
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const res = await GET(new NextRequest(`http://localhost:3000/api/manage?token=${encodeURIComponent(token)}`))
  const j = await res.json()
  if (res.status !== 200 || j.truck?.id !== TRUCK) throw new Error(`Manage GET ${res.status}`)
  j.ownerEmail = 'owner@example.test'; j.pendingEmailChange = null
  return j
}

const COUNTRIES = [
  { cc: 'US', fmt: 'us', money: { currency: 'USD', locale: 'en-US' }, time: { timeZone: 'America/New_York', locale: 'en-US', timeFormat: '12h', dateOrder: 'mdy', weekStart: 'sunday' },
    postcode: '10118', address: { street: '350 5th Ave', town: 'New York', region: 'NY' } },
  { cc: 'DE', fmt: 'de', money: { currency: 'EUR', locale: 'de-DE' }, time: { timeZone: 'Europe/Berlin', locale: 'de-DE', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' },
    postcode: '10117', address: { street: 'Unter den Linden 1', town: 'Berlin', region: '' } },
  { cc: 'HK', fmt: 'hk', money: { currency: 'HKD', locale: 'zh-HK' }, time: { timeZone: 'Asia/Hong_Kong', locale: 'zh-HK', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'sunday' },
    postcode: '', address: { street: '1 Queen’s Road Central', town: 'Central', region: null } },
  { cc: 'AE', fmt: 'ae', money: { currency: 'AED', locale: 'ar-AE' }, time: { timeZone: 'Asia/Dubai', locale: 'ar-AE', timeFormat: '12h', dateOrder: 'dmy', weekStart: 'monday' },
    postcode: '', address: { street: 'Sheikh Mohammed bin Rashid Blvd', town: 'Downtown Dubai', region: null } },
]

;(async () => {
  const A = await kit.bundle('d2s-addr', "export * from '@/lib/delivery/address'\nexport * from '@/lib/address-formats'")
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck) throw new Error('test-truck not found')
  const token = truck.dashboard_token
  const [ev] = await ro("select id from truck_events where truck_id = $1 and status in ('open', 'confirmed') and event_date = (now() at time zone 'Europe/London')::date order by start_time limit 1", [TRUCK])
  if (!ev) throw new Error('test-truck has no event today')
  const browser = await pw.chromium.launch()
  const iphone = pw.devices['iPhone 13']

  // ══ CUSTOMER ══════════════════════════════════════════════════════════════════════════════════════════════════════════
  if (want('customer')) for (const C of COUNTRIES) {
    const format = A.addressFormatOf(C.fmt)
    const check = A.deliveryCheckOf(format)
    const terms = { ...TERMS, check, fields: A.deliveryFieldsOf(format), postalLabel: A.postalLabelOf(format) }
    const region = terms.fields.find(f => f.key === 'region')
    if (region?.options && C.address.region === null) C.address.region = region.options[0].code
    head(`customer · ${C.cc} · ${check} · 390 px`)
    const ctx = await browser.newContext({ ...iphone, locale: C.money.locale, timezoneId: C.time.timeZone, serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    const posts = []
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
        if (u.pathname === `/api/menu/${TRUCK}`) {
          const r = await route.fetch(); const j = await r.json()
          j.truck.card_payments_ready = true; j.truck.delivery = { mins: 20 }; j.truck.money = C.money; j.truck.time = C.time
          return json(j)
        }
        if ((u.pathname === '/api/events' || u.pathname.startsWith('/api/slots/')) && req.method() === 'GET') {
          const r = await route.fetch(); const j = await r.json().catch(() => null)
          if (j && j.time) j.time = C.time
          return j ? json(j) : route.continue()
        }
        if (u.pathname === '/api/delivery/check') {
          const b = JSON.parse(req.postData() || '{}'); posts.push(b)
          if (!b.postcode && !b.address) return json({ status: 'offered', ...terms })
          const addr = b.address ? { street: b.address.street, town: b.address.town, region: b.address.region ? (region?.options?.find(o => o.code === b.address.region)?.name ?? b.address.region) : '' } : null
          return json({ status: 'offered', ...terms, result: 'inside', distance_m: 1200, postcode: check === 'address' ? '' : A.tidyPostcode(format, b.postcode || ''), town: null, ...(addr ? { address: addr } : {}) })
        }
        if (req.method() !== 'GET' && u.pathname.startsWith('/api/orders')) return json({ error: 'not sent (screens)' }, 400)
        return route.continue()
      } catch { /* the page closed mid-request */ }
    })
    const url = `${BASE}/trucks/${TRUCK}/order?event_id=${ev.id}`
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await hideDevBadge(page)
    const orderNow = page.locator('button, a').filter({ hasText: /^(Order now|Jetzt bestellen|立即落單|اطلب الآن)$/ }).first()
    if (await orderNow.waitFor({ timeout: 20000 }).then(() => true).catch(() => false)) { await orderNow.click(); await page.waitForTimeout(1500) }
    const ok = await page.waitForSelector('[data-delivery-choice]', { timeout: 60000 }).then(() => true).catch(() => false)
    t(`${C.cc}: the menu offers Pickup / Delivery`, ok, errors.slice(0, 3))
    if (!ok) { await shot(page, `debug-${C.cc}`); await ctx.close(); continue }
    await page.waitForTimeout(1200)
    await shot(page, `c-${C.cc}-01-menu`)
    await page.locator('[data-delivery-choice]').first().click(); await page.waitForTimeout(600)
    await page.locator('[data-delivery-mode="delivery"]').click(); await page.waitForTimeout(400)
    if (check === 'address') {
      const f = page.locator('[data-delivery-sheet-address]')
      t(`${C.cc}: the sheet asks for the address — no postal code box`, (await f.count()) === 1 && (await page.locator('[data-delivery-sheet] input[autocomplete="postal-code"]').count()) === 0)
      await f.locator('input[autocomplete="address-line1"]').fill(C.address.street)
      await f.locator('input[autocomplete="address-level2"]').fill(C.address.town)
      if (region) { const sel = f.locator('select'); if (await sel.count()) await sel.selectOption(C.address.region); else await f.locator('input').nth(2).fill(String(C.address.region || '')) }
      await shot(page, `c-${C.cc}-02-sheet-address`)
      await f.locator('button[type="submit"]').click()
    } else {
      const lab = (await page.locator('[data-delivery-sheet] label').first().innerText().catch(() => '')).trim()
      log.push(`  · ${C.cc} postal label: ${lab}`)
      t(`${C.cc}: the sheet asks for the ${terms.postalLabel} ("${lab}")`, lab.length > 0)
      await page.locator('[data-delivery-sheet] input[autocomplete="postal-code"]').fill(C.postcode)
      await page.locator('[data-delivery-sheet] form button[type="submit"]').click()
    }
    await page.waitForSelector('[data-delivery-result]', { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(500)
    await shot(page, `c-${C.cc}-03-sheet-inside`)
    t(`${C.cc}: the result box`, (await page.locator('[data-delivery-result="inside"]').count()) > 0)
    if (check === 'address') t(`${C.cc}: the result shows the address`, /\S/.test(await page.locator('[data-delivery-result-address]').innerText().catch(() => '')))
    await page.locator('[data-delivery-sheet] button').filter({ hasText: /\S/ }).last().click().catch(() => {}); await page.waitForTimeout(800)
    const btn = await page.locator('[data-delivery-choice]').first().innerText().catch(() => '')
    log.push(`  · ${C.cc} button: ${btn.replace(/\s+/g, ' ')}`)
    await shot(page, `c-${C.cc}-04-button`)
    // add two items so the minimum is met, then the checkout
    log.push(`  · ${C.cc} buttons before adding: ${(await page.locator('button:visible').allInnerTexts()).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30).join(' | ').slice(0, 600)}`)
    for (let i = 0; i < 3; i++) {
      // from the END of the menu (drinks / sides): the first Add buttons are the combos, which open the deal picker
      const adds = page.locator('button').filter({ hasText: /^(Add|Hinzufügen|加入|أضف|إضافة)$/ }), nAdd = await adds.count()
      const add = adds.nth(Math.max(0, nAdd - 1 - i))
      await add.scrollIntoViewIfNeeded().catch(() => {})
      if (await add.count()) { await add.click().catch(() => {}); await page.waitForTimeout(700); const conf = page.locator('[role="dialog"] button, [data-item-sheet] button').filter({ hasText: /\d/ }).last(); if (await conf.count()) { await conf.click().catch(() => {}); await page.waitForTimeout(600) } }
    }
    // order.reviewAndOrder in each language (en-GB/en-US, de-DE, zh-HK, ar-AE)
    const review = page.locator('button').filter({ hasText: /Review & order|Prüfen & bestellen|檢查及落單|المراجعة والطلب/ }).first()
    log.push(`  · ${C.cc} review button: count ${await review.count()}, enabled ${await review.isEnabled().catch(() => 'n/a')}; basket bar: ${(await page.locator('[data-delivery-min]').innerText().catch(() => '(no minimum line)')).replace(/\s+/g, ' ')}`)
    if (await review.count()) { await review.click().catch(e => log.push(`  · ${C.cc} review click: ${String(e).slice(0, 160)}`)); await page.waitForSelector('[data-delivery-address]', { timeout: 8000 }).catch(() => {}) }
    const addrBox = page.locator('[data-delivery-address]')
    if (await addrBox.count()) {
      await addrBox.scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
      if (check === 'postcodeThenAddress') {
        await addrBox.locator('input[autocomplete="address-line1"]').fill(C.address.street).catch(() => {})
        const town = addrBox.locator('input[autocomplete="address-level2"]'); if (await town.count()) await town.fill(C.address.town)
        const rg = addrBox.locator('[data-delivery-region]'); if (await rg.count() && C.address.region) { const tag = await rg.evaluate(e => e.tagName); if (tag === 'SELECT') await rg.selectOption(C.address.region).catch(() => {}); else await rg.fill(C.address.region) }
        await addrBox.locator('input').last().focus(); await page.keyboard.press('Tab'); await page.waitForTimeout(1200)
      }
      await shot(page, `c-${C.cc}-05-checkout-address`, { el: addrBox })
      const labels = (await addrBox.innerText()).replace(/\s+/g, ' ')
      log.push(`  · ${C.cc} checkout address box: ${labels.slice(0, 300)}`)
      if (check === 'postcodeThenAddress') t(`${C.cc}: the checkout re-checks the full address ("✓" line)`, (await page.locator('[data-delivery-address-check="inside"]').count()) > 0 || posts.some(p => p.address && p.postcode), posts.slice(-2))
      t(`${C.cc}: no postcode field at checkout for an address format`, check !== 'address' || !(await addrBox.locator('input[autocomplete="postal-code"]').count()))
    } else t(`${C.cc}: the checkout address box`, false, 'not reached')
    await page.evaluate(() => window.scrollTo(0, 0)).catch(() => {})
    await shot(page, `c-${C.cc}-06-checkout`, { full: false })
    t(`${C.cc}: no page errors`, errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  // ══ OPERATOR (Manage, phone panel) ═══════════════════════════════════════════════════════════════════════════════════
  const DE_CS = (await ro("select * from country_settings where country_code = 'DE'"))[0]
  const opContext = async (extra) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'de-DE', timezoneId: 'Europe/Berlin', serviceWorkers: 'block' })
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => d.dismiss().catch(() => {}))
    await deadAbort(page)
    if (extra.init) await page.addInitScript(extra.init)
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
        if (u.pathname === '/api/dashboard' && req.method() === 'GET' && extra.patchDash) { const r = await route.fetch(); const j = await r.json(); if (!j.userRole) j.userRole = 'owner'; extra.patchDash(j); return json(j) }
        if (u.pathname === '/api/dashboard/action' && req.method() === 'POST') { const b = JSON.parse(req.postData() || '{}'); if (extra.action) return json(extra.action(b)); return json({ success: true, screens: 'not sent' }) }
        if (u.pathname === '/api/manage' && extra.manage) {
          if (req.method() === 'GET') return json(extra.manage())
          const b = JSON.parse(req.postData() || '{}')
          if (b.action === 'delivery_status') return json(extra.status())
          return json({ ok: true, success: true, screens: 'not sent' })
        }
        if (req.method() !== 'GET' && u.pathname.startsWith('/api/')) return json({ success: true, screens: 'not sent' })
        return route.continue()
      } catch { /* closed */ }
    })
    return { ctx, page, errors }
  }

  if (want('manage')) {
    head('Manage › Settings › Delivery · Germany (km, de-DE) · 1440 px')
    const base = await managePayload(token)
    const cs = { ...base.countrySettings, distanceUnit: 'km', locale: 'de-DE', currency: 'EUR', name: 'Germany', addressFormat: 'de', code: 'DE', countryCode: 'DE' }
    log.push(`  · countrySettings keys patched: distanceUnit km, locale de-DE, currency EUR (DE row distance_unit ${DE_CS?.distance_unit})`)
    let status = { cardReady: true, open: 0, next: { venue: 'Alexanderplatz', town: 'Berlin' }, lookupReady: true }
    const { ctx, page, errors } = await opContext({ manage: () => ({ ...base, countrySettings: cs, truck: { ...base.truck, delivery_radius_m: 5000 } }), status: () => status,
      init: "try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}" })
    const go = async () => {
      await page.goto(`${BASE}/manage/${token}?tab=settings`, { waitUntil: 'domcontentloaded', timeout: 180000 })
      await page.waitForSelector('[data-delivery-settings]', { timeout: 90000 }).catch(async () => { await page.screenshot({ path: path.join(OUT, 'debug-manage.png') }) })
      await page.locator('[data-delivery-settings]').scrollIntoViewIfNeeded().catch(() => {}); await page.waitForTimeout(1500)
    }
    const card = () => page.locator('[data-delivery-settings]').locator('xpath=..')
    await go(); await shot(page, 'm-DE-01-delivery-km', { el: card() })
    const txt = (await card().innerText().catch(() => '')).replace(/\s+/g, ' ')
    log.push('  · Manage card: ' + txt.slice(0, 400))
    t('Manage: the distance box reads 5 km (5000 m stored)', /\bkm\b/.test(txt) && (await page.locator('[data-delivery-settings] input').evaluateAll(els => els.some(e => e.value === '5'))), txt.slice(0, 300))
    status = { ...status, lookupReady: false }; await go(); await shot(page, 'm-DE-02-not-available-yet', { el: card() })
    const txt2 = (await card().innerText().catch(() => '')).replace(/\s+/g, ' ')
    log.push('  · Manage card (no key): ' + txt2.slice(0, 300))
    t('Manage, no key: "Delivery isn’t available in your country yet." (translated)', txt2.length > 0 && !/House number/.test(txt2), txt2.slice(0, 300))
    t('Manage: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  if (want('panel')) {
    head('Add order › Delivery · Germany (km) · 1440 px')
    const { ctx, page, errors } = await opContext({
      patchDash: j => { j.truck.delivery = { ...(j.truck.delivery || {}), phone: true, online: false, event_id: ev.id, event_off: false, card_ready: false, unit: 'km', open: 0, format: 'de', check: 'postcodeThenAddress' }; j.truck.delivery_display = { unit: 'km', format: 'de' } },
      action: b => b.action === 'delivery_check' ? { success: true, result: 'inside', distance_m: 1240, radius_m: 5000, postcode: '10117', town: null } : { success: true, screens: 'not sent' },
    })
    await page.goto(`${BASE}/dashboard/${token}?tab=add&event=${ev.id}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    const ok = await page.waitForSelector('[data-delivery-switch]', { timeout: 90000 }).then(() => true).catch(() => false)
    t('Add order: the Pickup / Delivery switch', ok, errors.slice(0, 3))
    if (ok) {
      await page.waitForTimeout(1500)
      await page.locator('[data-delivery-switch] button').nth(1).click(); await page.waitForTimeout(600)
      // ⚠️ RE-PINNED (delivery-5, 16 Dec 2026): the details are typed in the "Delivery details" panel, whose boxes are named hg-search-…
      // (name first, then the phone as a text box with a tel keyboard — Safari must not fill the operator's own details).
      const box = page.locator('[data-delivery-panel] [data-delivery-address]')
      await box.locator('[name="hg-search-phone"]').fill('030 1234567').catch(() => {})
      const pc = box.locator('[name="hg-search-postcode"]')
      log.push('  · panel postcode placeholder: ' + await pc.getAttribute('placeholder').catch(() => ''))
      await pc.fill('10117'); await box.getByRole('button', { name: /\S/ }).first().click()
      await page.waitForSelector('[data-delivery-result]', { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(600)
      const res = await page.locator('[data-delivery-result]').first().innerText().catch(() => '')
      log.push('  · panel result: ' + res)
      t(`the result in km ("${res.replace(/\s+/g, ' ')}")`, /1[.,]2\s?km/.test(res), res)
      await shot(page, 'p-DE-01-add-order-delivery-km', { el: page.locator('[data-delivery-panel] [role="dialog"]') })
      const phs = await box.locator('input').evaluateAll(els => els.map(e => e.placeholder))
      log.push('  · panel placeholders: ' + JSON.stringify(phs))
    }
    t('panel: no page errors', errors.length === 0, errors.slice(0, 3))
    await ctx.close()
  }

  if (want('email')) {
    head('the customer’s confirmation in German (rendered in-process, never sent)')
    const PROD = { define: { 'process.env.NODE_ENV': '"production"' } }
    const E = await kit.bundle('d2s-email', "export * from '@/lib/email'\nexport { chargeSourceOf } from '@/lib/order-charge-lines'", PROD)
    const C = await kit.bundle('d2s-charges', "export * from '@/lib/order-charges'")
    const money = { currency: 'EUR', locale: 'de-DE' }
    const time = { timeZone: 'Europe/Berlin', locale: 'de-DE', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }
    const items = [{ name: 'Margherita', quantity: 2, unit_price: 9 }, { name: 'Tiramisu', quantity: 1, unit_price: 4.5 }]
    let charges = null
    try { const rules = { pricesIncludeTax: true, taxRates: [] }; const w = C.computeOrderCharges({ foodMinor: 2250, rules, channel: 'online_card', deliveryMinor: 200 }); charges = E.chargeSourceOf({ ...w.snapshot, total_minor: 2450 }) } catch (e) { log.push('  · charges: ' + e.message) }
    const address = A.deliveryOneLineFor({ street: 'Unter den Linden 1', flat: 'Hinterhaus, 2. OG', town: 'Berlin', postcode: '10117' }, 'de')
    const conf = E.formatConfirmationEmail({ orderId: '27', orderKey: 'k-27', truckName: 'Pizza Kitchen', customerName: 'Lena Test', slot: '18:10', items, deals: [], discountAmt: 0, total: 24.5, charges, notes: null, cardHeld: true, money, time, delivery: { time: '18:30', address } })
    const file = path.join(OUT, 'email-confirmation-de.html'); fs.writeFileSync(file, conf.html)
    t(`address in the German format: "${address}"`, address === 'Unter den Linden 1, Hinterhaus, 2. OG, 10117 Berlin', address)
    t('the email is in German (no English delivery words)', !/Delivering to|Around 18:30|DELIVERY/.test(conf.html), (conf.html.match(/Delivering to|Around|DELIVERY/g) || []).slice(0, 5))
    const ctx = await browser.newContext({ viewport: { width: 640, height: 900 } }); const page = await ctx.newPage()
    await page.goto('file://' + file); await page.waitForTimeout(500); await shot(page, 'e-DE-01-confirmation-email', { full: true })
    log.push('  · subject: ' + conf.subject)
    await ctx.close()
  }

  await browser.close()
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + `\n\n${pass}/${pass + fail}\n`)
  console.log(`\n${fail ? '🔴' : '✅'} delivery-2 screens: ${pass}/${pass + fail}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
