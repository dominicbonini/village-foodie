#!/usr/bin/env node
// scripts/partner-code-admin-1-screens.cjs — partner-code-admin-1 (15 December 2026, docs/partner-code-admin-1-report.md).
// BY HAND, against a running dev server (npm run dev; default http://localhost:3000, or BASE=http://localhost:3100):   node scripts/partner-code-admin-1-screens.cjs
// The REAL /admin page; every /api call is answered HERE from made-up fixtures (truck "Test Kitchen (partner-code-admin-1)",
// partners "Test Partner A/B", codes TESTA / TESTB / TESTB-OLD). Nothing reaches a database. The native app's user-agent marker
// lets proxy.ts pass the page through (as in emails-i18n-1-screens). One state drives both Edit › Partner code and the Partners
// ledger, the way the real route and partnerLedger both read trucks.referred_partner_code_id:
//   none → picker (search; Expired / Used up / Switched off flags) → attach TESTA → Partners: Test Partner A's code card lists the
//   truck "(Admin, …)" → change to TESTB (expired, used up) → A's card "none yet", B's lists it → remove → B's card "none yet".
// At 1512×982 (laptop) and 1920×1080 (desktop monitor), Chromium. Writes docs/partner-code-admin-1/<width>-<step>.png.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { chromium } = require(path.join(REPO, 'node_modules/playwright'))
const LOCAL = process.env.BASE || 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/partner-code-admin-1')
const SIZES = [[1512, 982], [1920, 1080]]
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 600)}` : ''}`) } }

const today = new Date().toISOString().slice(0, 10)
const NOW = new Date().toISOString()
const TRUCK = {
  id: 'pca1-truck', name: 'Test Kitchen (partner-code-admin-1)', slug: 'pca1-test-kitchen', dashboard_token: 'pca1-fixture-token', country: 'GB', plan: 'pro',
  trial_expires_at: null, timezone: 'Europe/London', plan_price_override_minor: null, plan_price_override_until: null, plan_price_override_note: null,
  feature_overrides: null, active: true, auto_accept: true, contact_email: 'owner@example.test', onboarded_at: null, operator_id: 'pca1-op',
  lifetime_discount_pct: null, lifetime_discount_note: null, hide_pricing: false, show_on_vf: false, show_on_hg: true, order_link_vf: false,
  order_link_hg: true, created_at: '2026-12-01T09:00:00Z', is_customer: true, excluded: false }
const P = (id, name) => ({ id, name, type: 'association', country_code: 'GB', region: null, website: null, contact_name: null, contact_role: null,
  email: `${id}@example.test`, phone: null, linkedin_url: null, source: 'partner-code-admin-1 fixture', status: 'agreed', priority: 'medium', next_follow_up_on: null,
  offered: null, outcome: null, notes: null, last_contacted_at: null, last_reply_at: null, created_at: NOW, updated_at: NOW, alternate_emails: [], language: 'en',
  timezone: 'Europe/London', verify_status: 'verified', verify_note: null, verify_evidence: null, sequence_step: null, sequence_stopped: 'manual', auto_send: false,
  do_not_contact: false, channel: 'email', facebook_url: null, instagram_url: null, contact_form_url: null, last_seen_active: null, members_estimate: null })
const PARTNERS = [P('pca1-pa', 'Test Partner A'), P('pca1-pb', 'Test Partner B')]
const C = (o) => ({ deal_months: null, deal_plan_key: null, deal_currency: null, valid_until: null, max_uses: null, active: true, pct_year1: 15, pct_year2: 5, notes: 'fixture', created_at: NOW, ...o })
const CODES = [
  C({ id: '00000000-0000-4000-8000-0000000000a1', code: 'TESTA', partner_id: 'pca1-pa', deal_type: 'extra_trial_months', deal_value: 2 }),
  C({ id: '00000000-0000-4000-8000-0000000000b1', code: 'TESTB', partner_id: 'pca1-pb', deal_type: 'percent_off', deal_value: 20, deal_months: 6, deal_plan_key: 'pro', valid_until: '2026-01-31', max_uses: 1 }),
  C({ id: '00000000-0000-4000-8000-0000000000b2', code: 'TESTB-OLD', partner_id: 'pca1-pb', deal_type: 'extra_trial_months', deal_value: 1, active: false }),
]
const USES = { '00000000-0000-4000-8000-0000000000b1': 1 }   // a signup redemption by some other truck; an admin attach adds none
const option = c => ({ id: c.id, code: c.code, partnerId: c.partner_id, partnerName: PARTNERS.find(p => p.id === c.partner_id).name, dealType: c.deal_type,
  dealValue: c.deal_value, dealMonths: c.deal_months, dealPlanKey: c.deal_plan_key, dealCurrency: c.deal_currency, validUntil: c.valid_until, maxUses: c.max_uses,
  uses: USES[c.id] ?? 0, active: c.active })

function run(state) {
  const view = () => {
    const cur = CODES.find(c => c.id === state.codeId)
    const last = state.log[state.log.length - 1] ?? null
    return { truckId: TRUCK.id, today, options: CODES.map(option),
      current: cur ? { ...option(cur), attached: { how: 'admin', at: last.at, by: 'dominic@hatchgrab.test' } } : null,
      lastChange: last ? { at: last.at, by: 'dominic@hatchgrab.test', oldCode: last.old?.code ?? null, newCode: last.new?.code ?? null,
        oldPartner: last.old ? option(last.old).partnerName : null, newPartner: last.new ? option(last.new).partnerName : null, note: last.note } : null }
  }
  const ledger = partnerId => ({ ok: true, ledger: { partnerId, payments: [], months: [], codes: CODES.filter(c => c.partner_id === partnerId).map(c => ({
    codeId: c.id, code: c.code, owed: [], trucks: state.codeId === c.id ? [{ id: TRUCK.id, name: TRUCK.name, signedUpAt: TRUCK.created_at, adminAttachedAt: state.log[state.log.length - 1].at }] : [] })) } })
  return async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    const s = u.searchParams.get('section')
    if (u.pathname === '/api/admin' && !s) return json({ trucks: [{ ...TRUCK, referred_code: CODES.find(c => c.id === state.codeId)?.code ?? null }], countrySettings: {}, plans: { plans: [], prices: [] }, operators: [] })
    if (u.pathname === '/api/admin' && s === 'discovery') return json({ discoveryTrucks: [] })
    if (u.pathname === '/api/admin' && s === 'demo_cleanup') return json({ lastRun: null })
    if (u.pathname === '/api/admin' && s === 'check_admin') return json({ isAdmin: true })
    if (u.pathname === '/api/admin/inbox') return json({ waiting: 0 })
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    if (u.pathname === '/api/admin/welcome-email') return json({ welcome: null, hasOwner: true })
    if (u.pathname === '/api/admin/truck-partner-code' && req.method() === 'GET') return json({ ok: true, view: view() })
    if (u.pathname === '/api/admin/truck-partner-code' && req.method() === 'POST') {
      const b = JSON.parse(req.postData() || '{}'); state.posts.push(b)
      if ((b.expectedCodeId ?? null) !== state.codeId) return json({ ok: false, error: 'stale' }, 409)
      if ((b.codeId ?? null) === state.codeId) return json({ ok: true, changed: false, view: view() })
      state.log.push({ at: new Date().toISOString(), old: CODES.find(c => c.id === state.codeId) ?? null, new: CODES.find(c => c.id === b.codeId) ?? null, note: b.note ?? null })
      state.codeId = b.codeId ?? null
      return json({ ok: true, changed: true, view: view() })
    }
    if (u.pathname === '/api/admin/partners') {
      const id = u.searchParams.get('id')
      if (id) return json({ ok: true, partner: PARTNERS.find(p => p.id === id), messages: [], events: [] })
      return json({ ok: true, partners: PARTNERS })
    }
    if (u.pathname === '/api/admin/partners/programme') {
      if (u.searchParams.get('view') === 'ledger') return json(ledger(u.searchParams.get('partner_id')))
      return json({ ok: true, codes: CODES, uses: USES, queue: [], lastSent: {}, rules: { GB: 'allowed' }, schedule: { approvalMode: true, dailyCap: 25 }, sentToday: 0, today,
        paidPlans: [{ key: 'payg', name: 'Pay as you go' }, { key: 'pro', name: 'Pro' }, { key: 'unlimited', name: 'Unlimited' }] })
    }
    return json({ ok: true })
  }
}

async function shootSize(browser, w, h) {
  const state = { codeId: null, log: [], posts: [] }
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: w, height: h }, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: 'Europe/London',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp' })
  const page = await ctx.newPage()
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  await page.route('**/*', run(state))
  const shot = async step => { await page.waitForTimeout(250); await page.screenshot({ path: path.join(OUT, `${w}-${step}.png`) }); console.log(`  shot ${w}-${step}.png`) }
  const box = () => page.locator('[data-partner-code]').first()
  const openEdit = async () => {
    await page.goto(`${LOCAL}/admin?tab=trucks`, { waitUntil: 'load', timeout: 300000 })
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
    const row = page.locator('tr', { hasText: TRUCK.name }).first()
    await row.waitFor({ timeout: 60000 })
    await row.getByRole('button', { name: 'Edit' }).click()
    await box().locator('[data-partner-code-current]').waitFor({ timeout: 20000 })
    await box().scrollIntoViewIfNeeded()
  }
  const openPartner = async name => {
    await page.goto(`${LOCAL}/admin?tab=partners`, { waitUntil: 'load', timeout: 300000 })
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
    await page.locator('[data-partner-row]', { hasText: name }).first().click()
    await page.waitForFunction(() => [...document.querySelectorAll('[data-partner-drawer] [data-code-trucks]')].every(d => d.textContent !== '…'), null, { timeout: 20000 })
    await page.locator('[data-partner-drawer] [data-code-card]').first().scrollIntoViewIfNeeded()
    return page.locator('[data-partner-drawer] [data-code-card]')
  }
  const cardTrucks = async (cards, code) => (await cards.filter({ hasText: code }).first().locator('[data-code-trucks]').innerText()).trim()
  try {
    // 1 · none
    await openEdit()
    t(`${w}: "None" before`, await box().locator('[data-partner-code-current="none"]').count() === 1)
    t(`${w}: the attribution-only line is under the field`, /Links this truck to the partner for commission\. Doesn.t apply the code.s offer\./.test(await box().innerText()))
    await shot('01-none')
    // 2 · picker, flags
    await box().getByRole('button', { name: 'Attach a code' }).click()
    await box().locator('[data-partner-code-picker] input[type="search"]').fill('test partner b')
    const opts = box().locator('[data-partner-code-option]')
    t(`${w}: search by partner name finds B's two codes only`, await opts.count() === 2, await opts.count())
    t(`${w}: TESTB flagged Expired + Used up`, await opts.filter({ hasText: 'TESTB' }).first().locator('[data-partner-code-flag="expired"]').count() === 1
      && await opts.filter({ hasText: 'TESTB' }).first().locator('[data-partner-code-flag="used_up"]').count() === 1)
    t(`${w}: TESTB-OLD flagged Switched off`, await box().locator('[data-partner-code-option="TESTB-OLD"] [data-partner-code-flag="off"]').count() === 1)
    await shot('02-picker-search-flags')
    await box().locator('[data-partner-code-picker] input[type="search"]').fill('TESTA')
    await box().locator('[data-partner-code-option="TESTA"]').click()
    await box().locator('[data-partner-code-picker] input[type="text"]').fill('Set up by hand; referred by Test Partner A')
    await box().getByRole('button', { name: 'Save partner code' }).click()
    await box().locator('[data-partner-code-current="TESTA"]').waitFor({ timeout: 20000 })
    const a = await box().innerText()
    t(`${w}: attached TESTA shows partner, "Attached … in Admin", last change`, /Test Partner A/.test(a) && /Attached .* in Admin/.test(a) && /Last change: .*none → TESTA \(Test Partner A\)/.test(a), a)
    t(`${w}: the trucks table badge follows (🤝 TESTA)`, /TESTA/.test(await page.locator('[data-referred-code]').first().innerText().catch(() => '')))
    t(`${w}: POST sent expectedCodeId null → TESTA`, state.posts[0]?.expectedCodeId === null && state.posts[0]?.codeId === CODES[0].id, JSON.stringify(state.posts[0]))
    await shot('03-attached-TESTA')
    // 3 · ledger A
    let cards = await openPartner('Test Partner A')
    t(`${w}: Partners › Test Partner A › TESTA lists the truck (Admin, date)`, /Test Kitchen \(partner-code-admin-1\) \(Admin, /.test(await cardTrucks(cards, 'TESTA')), await cardTrucks(cards, 'TESTA'))
    await shot('04-ledger-A-has-truck')
    // 4 · change to TESTB
    await openEdit()
    await box().getByRole('button', { name: 'Change' }).click()
    await box().locator('[data-partner-code-picker] input[type="search"]').fill('TESTB')
    await box().locator('[data-partner-code-option="TESTB"]').click()
    await box().locator('[data-partner-code-picker] input[type="text"]').fill('Wrong partner — it came through Test Partner B')
    await box().getByRole('button', { name: 'Save partner code' }).click()
    await box().locator('[data-partner-code-current="TESTB"]').waitFor({ timeout: 20000 })
    const b = await box().innerText()
    t(`${w}: changed to TESTB, still flagged Expired / Used up, last change TESTA → TESTB`, /Expired/i.test(b) && /Used up/i.test(b) && /TESTA \(Test Partner A\) → TESTB \(Test Partner B\)/.test(b), b)
    await shot('05-changed-TESTB-expired-used-up')
    cards = await openPartner('Test Partner A')
    t(`${w}: A's TESTA: none yet`, (await cardTrucks(cards, 'TESTA')) === 'none yet', await cardTrucks(cards, 'TESTA'))
    await shot('06-ledger-A-empty')
    cards = await openPartner('Test Partner B')
    const bNow = await cardTrucks(cards.filter({ hasNotText: 'TESTB-OLD' }), 'TESTB'), bOld = await cardTrucks(cards, 'TESTB-OLD')
    t(`${w}: B's TESTB lists the truck (Admin, date); TESTB-OLD none`, /Test Kitchen \(partner-code-admin-1\) \(Admin, /.test(bNow) && bOld === 'none yet', `${bNow} | ${bOld}`)
    t(`${w}: TESTB uses still 1 (the admin attach counted none)`, USES[CODES[1].id] === 1)
    await shot('07-ledger-B-has-truck')
    // 5 · remove
    await openEdit()
    await box().getByRole('button', { name: 'Remove' }).click()
    t(`${w}: remove confirm names the partner`, /stops counting toward Test Partner B.s commission/.test(await box().locator('[data-partner-code-remove]').innerText()))
    await box().locator('[data-partner-code-remove] input').fill('Not referred after all')
    await shot('08-remove-confirm')
    await box().getByRole('button', { name: 'Remove partner code' }).click()
    await box().locator('[data-partner-code-current="none"]').waitFor({ timeout: 20000 })
    t(`${w}: removed → None, last change TESTB → none`, /Last change: .*TESTB \(Test Partner B\) → none/.test(await box().innerText()), await box().innerText())
    await shot('09-removed')
    cards = await openPartner('Test Partner B')
    t(`${w}: B's TESTB: none yet`, (await cardTrucks(cards.filter({ hasNotText: 'TESTB-OLD' }), 'TESTB')) === 'none yet')
    await shot('10-ledger-B-empty')
    t(`${w}: three changes logged, each with the expected old code`, state.log.length === 3 && state.posts.map(p => p.expectedCodeId).join(',') === `,${CODES[0].id},${CODES[1].id}`, JSON.stringify(state.posts))
    t(`${w}: no page errors`, errors.length === 0, errors.join(' | '))
  } catch (e) {
    t(`${w}: ran to the end`, false, e.stack)
    await page.screenshot({ path: path.join(OUT, `${w}-zz-failure.png`) }).catch(() => {})
  }
  await ctx.close()
}

;(async () => {
  const browser = await chromium.launch()
  for (const [w, h] of SIZES) await shootSize(browser, w, h)
  await browser.close()
  console.log(`\npartner-code-admin-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
