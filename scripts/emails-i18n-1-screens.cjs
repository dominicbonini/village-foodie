#!/usr/bin/env node
// scripts/emails-i18n-1-screens.cjs — emails-i18n-1 (15 December 2026, docs/emails-i18n-1-report.md).
//
// 1 · THE EMAILS: screenshots of the renderings that `node scripts/emails-i18n-1.cjs --write` saved in docs/emails-i18n-1/html/ — the
//     operator welcome in all eight languages (Chromium and WebKit), its "neither app" and "plain resend" forms, and every user email
//     in en-GB and ar-AE (right to left), Chromium. Opened from disk; every request but the logo's is aborted, and the logo is served
//     from public/ (the email's absolute URL points at www.hatchgrab.com).
// 2 · ADMIN: the REAL /admin page on the one dev server (npm run dev), every /api call answered here from fixtures (made-up trucks
//     "Test Kitchen (emails-i18n-1)" and "Test Kitchen 2 (emails-i18n-1)"; the native app's user-agent marker lets proxy.ts pass the
//     page through, as in brand-logo-2-screens). Nothing reaches a database or the email provider:
//       a · "+ Create operator account" → the provider refuses → the pop-up shows "Welcome email failed" (and the password, as now);
//       b · a truck whose welcome failed → "Resend welcome email" → "Welcome email sent" (no password shown, none asked for);
//       c · "Resend with a new temporary password" → confirm → the new password is shown once.
//   ONLY=chromium|webkit  PARTS=emails,admin
// Writes docs/emails-i18n-1/<engine>-<email>--<locale>.png and docs/emails-i18n-1/admin-<engine>-<step>.png.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const pw = require(path.join(REPO, 'node_modules/playwright'))
const LOCAL = 'http://localhost:3000'
const OUT = path.join(REPO, 'docs/emails-i18n-1')
const HTML = path.join(OUT, 'html')
const ENGINES = (process.env.ONLY || 'chromium,webkit').split(',')
const PARTS = (process.env.PARTS || 'emails,admin').split(',')
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 600)}` : ''}`) } }

// ── 1 · the emails ───────────────────────────────────────────────────────────────────────────────────────────────────────
const LOCALES = ['en-GB', 'en-US', 'fr-FR', 'es-ES', 'de-DE', 'pt-BR', 'ja-JP', 'ar-AE']
async function shootEmails(browser, engine) {
  if (!fs.existsSync(HTML)) { t('the renderings exist (run: node scripts/emails-i18n-1.cjs --write)', false); return }
  const names = [...new Set(fs.readdirSync(HTML).filter(f => f.endsWith('.html')).map(f => f.split('--')[0]))].sort()
  const jobs = LOCALES.map(l => ['operator-welcome', l])
  jobs.push(['operator-welcome-no-apps', 'en-GB'], ['operator-welcome-resend', 'en-GB'], ['operator-welcome-no-apps', 'ar-AE'])
  if (engine === 'chromium') for (const n of names) for (const l of ['en-GB', 'ar-AE']) if (!jobs.some(j => j[0] === n && j[1] === l)) jobs.push([n, l])
  const ctx = await browser.newContext({ viewport: { width: 680, height: 900 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  await page.route('**/*', route => {
    const u = new URL(route.request().url())
    if (u.protocol === 'file:') return route.continue()
    if (/\/logos\/hatchgrab-logo\.png$/.test(u.pathname)) return route.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(path.join(REPO, 'public/logos/hatchgrab-logo.png')) })
    return route.abort()
  })
  for (const [n, l] of jobs) {
    const file = path.join(HTML, `${n}--${l}.html`)
    if (!fs.existsSync(file)) { t(`${n} ${l}: rendering exists`, false); continue }
    await page.goto('file://' + file)
    await page.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 10000 }).catch(() => {})
    const dir = await page.evaluate(() => { const p = [...document.querySelectorAll('p, h2, h1, li')].find(e => e.textContent.trim().length > 8) || document.body; return getComputedStyle(p).direction })
    t(`${engine} ${n} ${l}: reads ${l === 'ar-AE' ? 'right to left' : 'left to right'}`, dir === (l === 'ar-AE' ? 'rtl' : 'ltr'), dir)
    const logoOk = await page.evaluate(() => [...document.images].filter(i => /hatchgrab-logo/.test(i.src)).every(i => i.naturalWidth > 0))
    t(`${engine} ${n} ${l}: the logo (where there is one) loads`, logoOk)
    await page.screenshot({ path: path.join(OUT, `${engine}-${n}--${l}.png`), fullPage: true })
  }
  await ctx.close()
}

// ── 2 · Admin ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const ADMIN_TRUCK = over => ({
  id: 'ei1-truck', name: 'Test Kitchen (emails-i18n-1)', slug: 'ei1-test-kitchen', dashboard_token: 'ei1-fixture-token', country: 'GB', plan: 'pro',
  trial_expires_at: null, timezone: 'Europe/London', plan_price_override_minor: null, plan_price_override_until: null, plan_price_override_note: null,
  feature_overrides: null, active: true, auto_accept: true, contact_email: '  Owner@Example.TEST ', onboarded_at: null, operator_id: null,
  lifetime_discount_pct: null, lifetime_discount_note: null, hide_pricing: false, show_on_vf: false, show_on_hg: true, order_link_vf: false,
  order_link_hg: true, created_at: '2026-12-15T09:00:00Z', ...over })
const REFUSED = 'Brevo 400: {"code":"invalid_parameter","message":"email is not valid: [address]"}'
async function shootAdmin(browser, engine) {
  const state = { 'ei1-truck-2': { kind: 'created', status: 'failed', attemptedAt: '2026-12-15T09:30:00Z', providerMessageId: null, error: REFUSED, locale: 'en-GB' } }
  const posts = []
  const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, locale: 'en-GB', timezoneId: 'Europe/London',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp' })
  const page = await ctx.newPage()
  const errors = []; page.on('pageerror', e => errors.push(e.message))
  page.on('dialog', d => d.accept())
  await page.route('**/*', async route => {
    const req = route.request(); const u = new URL(req.url())
    if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
    if (!u.pathname.startsWith('/api/')) return route.continue()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (u.pathname === '/api/admin' && !u.searchParams.get('section')) return json({ trucks: [ADMIN_TRUCK(), ADMIN_TRUCK({ id: 'ei1-truck-2', name: 'Test Kitchen 2 (emails-i18n-1)', slug: 'ei1-test-kitchen-2', dashboard_token: 'ei1-fixture-token-2', operator_id: 'ei1-op-2', contact_email: 'owner2@example.test' })], countrySettings: {}, plans: { plans: [], prices: [] }, operators: [] })
    if (u.pathname === '/api/admin' && u.searchParams.get('section') === 'discovery') return json({ discoveryTrucks: [] })
    if (u.pathname === '/api/admin' && u.searchParams.get('section') === 'demo_cleanup') return json({ lastRun: null })
    if (u.pathname === '/api/admin/inbox') return json({ waiting: 0 })
    if (u.pathname === '/api/auth/me') return json({ first_name: 'Test' })
    if (u.pathname === '/api/admin/create-operator' && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}'); posts.push({ path: u.pathname, body })
      state[body.truckId] = { kind: 'created', status: 'failed', attemptedAt: new Date().toISOString(), providerMessageId: null, error: REFUSED, locale: 'en-GB' }
      return json({ ok: true, operatorId: 'ei1-op-1', tempPassword: 'Tq7mNp3xKs2w', welcome: { status: 'failed', error: REFUSED, attemptedAt: state[body.truckId].attemptedAt, recorded: true } })
    }
    if (u.pathname === '/api/admin/welcome-email' && req.method() === 'GET') return json({ welcome: state[u.searchParams.get('truckId')] || null, hasOwner: true })
    if (u.pathname === '/api/admin/welcome-email' && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}'); posts.push({ path: u.pathname, body })
      const kind = body.newPassword ? 'resend_new_password' : 'resend'
      state[body.truckId] = { kind, status: 'sent', attemptedAt: new Date().toISOString(), providerMessageId: '<harness@smtp-relay>', error: null, locale: 'en-GB' }
      return json({ ok: true, welcome: state[body.truckId], ...(body.newPassword ? { tempPassword: 'Zr4bWq8nHc6v' } : {}) })
    }
    return json({ ok: false, error: 'not in the fixtures' }, 404)
  })
  const shot = async step => page.screenshot({ path: path.join(OUT, `admin-${engine}-${step}.png`) })
  const row = name => page.locator('tr', { hasText: name }).first()
  try {
    await page.goto(`${LOCAL}/admin`, { waitUntil: 'load', timeout: 300000 })
    await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
    await row('Test Kitchen (emails-i18n-1)').waitFor({ timeout: 60000 })
    // a · create → failed
    await row('Test Kitchen (emails-i18n-1)').getByRole('button', { name: 'Edit' }).click()
    await page.getByRole('button', { name: '+ Create operator account' }).click()
    const emailBox = page.locator('input[type="email"]').last()
    t(`${engine} a: the pop-up pre-fills the truck's email trimmed and lower-cased`, (await emailBox.inputValue()) === 'owner@example.test', await emailBox.inputValue())
    await page.getByRole('button', { name: 'Create account', exact: true }).last().click()
    const failedBox = page.locator('[data-welcome-status="failed"]').first()
    await failedBox.waitFor({ timeout: 20000 })
    const failedText = await failedBox.innerText()
    t(`${engine} a: "Welcome email failed" after a refused send, with the reason`, /Welcome email failed/.test(failedText) && /Brevo 400/.test(failedText), failedText)
    t(`${engine} a: the password is still shown to Dominic (as now)`, await page.getByText('Tq7mNp3xKs2w').count() > 0)
    t(`${engine} a: create-operator was sent the lower-cased email`, posts[0]?.body?.email === 'owner@example.test' && posts[0]?.body?.truckId === 'ei1-truck', JSON.stringify(posts[0]))
    await shot('a-create-failed')
    await page.getByRole('button', { name: 'Done' }).click()
    // the truck modal may still be open: close it, then open the other truck
    for (const name of ['Cancel', 'Close']) { const b = page.getByRole('button', { name, exact: true }).last(); if (await b.isVisible().catch(() => false)) { await b.click(); break } }
    // b · failed on record → resend → sent
    await row('Test Kitchen 2 (emails-i18n-1)').getByRole('button', { name: 'Edit' }).click()
    const status = page.locator('[data-welcome-email]').first()
    await status.locator('[data-welcome-status="failed"]').waitFor({ timeout: 20000 })
    t(`${engine} b: the truck shows "Welcome email failed"`, /Welcome email failed/.test(await status.innerText()), await status.innerText())
    await status.scrollIntoViewIfNeeded()
    await shot('b1-truck-failed')
    await status.getByRole('button', { name: 'Resend welcome email' }).click()
    await status.locator('[data-welcome-status="sent"]').waitFor({ timeout: 20000 })
    const after = await status.innerText()
    t(`${engine} b: after "Resend welcome email" it shows "Welcome email sent", and no password`, /Welcome email sent/.test(after) && !/Tq7mNp3xKs2w|Zr4bWq8nHc6v/.test(after), after)
    t(`${engine} b: the resend asked for NO new password`, posts.some(p => p.path === '/api/admin/welcome-email' && p.body.truckId === 'ei1-truck-2' && p.body.newPassword === false), JSON.stringify(posts))
    await shot('b2-resent-sent')
    // c · resend with a new temporary password
    await status.getByRole('button', { name: 'Resend with a new temporary password' }).click()
    await shot('c1-confirm')
    await status.getByRole('button', { name: 'Set a new password and send' }).click()
    const pwBox = page.locator('[data-welcome-new-password]').first()
    await pwBox.waitFor({ timeout: 20000 })
    t(`${engine} c: the new temporary password is shown once, with the sent status`, /Zr4bWq8nHc6v/.test(await pwBox.innerText()) && /Welcome email sent/.test(await status.innerText()), await status.innerText())
    t(`${engine} c: the request asked for a new password`, posts.some(p => p.body.newPassword === true))
    await shot('c2-new-password')
  } catch (e) {
    t(`${engine} admin flow ran`, false, `${e.message.split('\n')[0]}; page errors: ${errors.slice(0, 2).join(' | ')}`)
    await shot('error').catch(() => {})
  }
  t(`${engine} admin: no page errors`, errors.length === 0, errors.slice(0, 3).join(' | '))
  await ctx.close()
}

;(async () => {
  for (const engine of ENGINES) {
    const browser = await pw[engine].launch()
    try {
      if (PARTS.includes('emails')) await shootEmails(browser, engine)
      if (PARTS.includes('admin')) await shootAdmin(browser, engine)
    } finally { await browser.close() }
  }
  console.log(`\n${fail ? '✗' : '✅'} emails-i18n-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
