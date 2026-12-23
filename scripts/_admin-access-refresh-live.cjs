#!/usr/bin/env node
// scripts/_admin-access-refresh-live.cjs — admin-access-refresh (23 December 2026, docs/admin-access-refresh-report.md). BY HAND ONLY,
// against a LOCAL dev server. It builds ONE real DEMO truck (the sample pizza menu: no AI extraction, no email) through the local
// /api/demo, checks it in ONE headless Chromium at a time (closed after each check), and deletes it afterwards. Never a trading truck:
// the only truck it touches is the `demo-` truck it built, recorded in a scratch file, and the delete is guarded on that.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_admin-access-refresh-live.cjs all <base> <scratch-dir>
//   …  delete <scratch-dir>         (only the delete, e.g. after an interrupted run)
//
// ADMIN IS A STAND-IN: an admin cannot sign in headlessly, so the admin's /api/auth/me answer ({ is_admin: true }) is given by the
// harness (Playwright route), and on /admin every /api/admin* call is answered from fixtures — Admin › Demos lists the REAL test demo,
// read from the database, once it exists. The visitor's runs get the logged-out answer of the same route (or none — the real one).
//   1  menus   — the demo dashboard, kitchen screen, order page and walkthrough at 390 and 1280: admin → the menu with "Admin" (and the
//               link opens /admin); visitor → no admin menu, the dashboard's own menu exactly as before (phone only, no Admin entry).
//   2  demos   — Admin › Demos open; the demo built in ANOTHER browser context appears without a reload (the 60 s timer), then the
//               Refresh button, a visibility change and a tab switch each reload; the Source filter stays.
//   3  typing  — Admin › Inbox: a reply typed in the open conversation survives Refresh, a visibility change, a tab switch and the timer,
//               while the list gains a conversation.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const [, , mode, ...args] = process.argv
const OUT = path.join(REPO, 'docs/admin-access-refresh')   // screenshots — git-ignored (docs/**/*.png)

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 400)}` : ''}`) } }

async function withDb(fn) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { return await fn(c) } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.end() }
}
const show = (sql, params) => console.log(`\n  SQL: ${sql.replace(/\s+/g, ' ').trim()}${params ? `   -- params ${JSON.stringify(params)}` : ''}`)
const isDemoId = id => typeof id === 'string' && /^demo-[0-9a-z]{20,}$/.test(id)

const ADMIN_ME = { name: 'Admin Stand-in', email: 'admin@example.test', first_name: 'Admin', last_name: null, phone: null, is_admin: true }
const NOBODY_ME = { name: null, email: null, first_name: null, last_name: null, phone: null }
const WIDTHS = [[390, 844], [1280, 800]]

async function browser() {
  const { chromium } = require(path.join(REPO, 'node_modules/playwright'))
  return chromium.launch({ headless: true })
}

// ── build: one sample-menu demo through the local /api/demo ────────────────────────────────────────────────────────────────────────
const LOOKUP = `select t.id, t.slug, t.dashboard_token, t.name, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing
  from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = $1 and t.id like 'demo-%'`
async function build(ctx, base) {
  // From a page of that context (the browser resolves the *.localhost host name; Node may not).
  const pg = await ctx.newPage()
  await pg.goto(`${base}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 })
  const { status, body } = await pg.evaluate(async () => {
    const f = new FormData(); f.append('template', 'pizza'); f.append('pageCountry', 'GB')
    const r = await fetch('/api/demo', { method: 'POST', body: f })
    return { status: r.status, body: await r.json().catch(() => null) }
  })
  await pg.close()
  if (status !== 200 || !body?.slug) throw new Error(`the demo build failed: ${status} ${JSON.stringify(body).slice(0, 300)}`)
  const row = await withDb(async c => { show(LOOKUP, [body.slug]); return (await c.query(LOOKUP, [body.slug])).rows[0] })
  if (!row || !isDemoId(row.id) || !String(row.dashboard_token).startsWith('demo-')) throw new Error(`not a demo truck: ${JSON.stringify(row)}`)
  return row
}

// ── 1 · the admin menu on the demo screens ─────────────────────────────────────────────────────────────────────────────────────────
async function menus(base, demo) {
  const pages = [
    ['dashboard', `/dashboard/${demo.dashboard_token}`],
    ['kitchen screen', `/dashboard/${demo.dashboard_token}/kds`],
    ['order page', `/trucks/${demo.slug}/order`],
    ['walkthrough', `/try/${demo.slug}`],
  ]
  for (const [w, h] of WIDTHS) for (const [label, at] of pages) for (const role of ['admin', 'visitor']) {
    const b = await browser()
    try {
      const ctx = await b.newContext({ viewport: { width: w, height: h } })
      if (role === 'admin') await ctx.route('**/api/auth/me', r => r.fulfill({ json: ADMIN_ME }))
      else await ctx.route('**/api/auth/me', r => r.fulfill({ json: NOBODY_ME }))
      // The demo kitchen screen's first-open intro (a full-screen overlay, remembered per token) is marked seen so it does not sit over
      // the header; a visitor still gets it on a real first open. Any other overlay is closed with Escape below.
      await ctx.addInitScript(tok => { try { localStorage.setItem(`hg_demo_kds_intro_${tok}`, 'seen') } catch { /* private mode */ } }, demo.dashboard_token)
      const p = await ctx.newPage()
      const navigations = []
      p.on('request', r => { try { const u = new URL(r.url()); if (u.pathname === '/admin') navigations.push(r.url()) } catch { /* not a URL */ } })
      await p.goto(base + at, { waitUntil: 'domcontentloaded', timeout: 90000 })
      await p.waitForLoadState('networkidle', { timeout: 30000 }).catch(() => {})
      await p.waitForTimeout(1500)
      await p.keyboard.press('Escape').catch(() => {}); await p.waitForTimeout(300)
      const name = `${label} ${w}px ${role}`
      const shot = `${OUT}/${w}-${label.replace(/ /g, '-')}-${role}.png`
      // The page's own admin menus (the dashboard's UserMenu or DemoAdminMenu), top document only — never one inside a frame.
      const topMenus = await p.locator('[data-demo-admin-menu]:visible').count()
      const frameMenus = (await Promise.all(p.frames().filter(f => f !== p.mainFrame()).map(f => f.locator('[data-demo-admin-menu]').count().catch(() => 0)))).reduce((a, n) => a + n, 0)
      const userMenuButtons = p.locator('button[aria-label="User menu"]:visible')
      const visibleButtons = await userMenuButtons.count()
      if (role === 'admin') {
        t(`${name}: a menu button is visible`, visibleButtons >= 1, `${visibleButtons} visible`)
        if (label !== 'dashboard') t(`${name}: it is the admin menu (DemoAdminMenu), and no frame shows a second one`, topMenus === 1 && frameMenus === 0, `top ${topMenus}, frames ${frameMenus}`)
        if (visibleButtons >= 1) {
          await userMenuButtons.first().click()
          const link = p.locator('a[href="/admin"]:visible')
          await link.first().waitFor({ timeout: 5000 }).catch(() => {})
          t(`${name}: the menu holds "Admin" (href /admin)`, (await link.count()) >= 1)
          const box = (await link.count()) ? await link.first().locator('xpath=..').boundingBox() : null
          t(`${name}: the open menu is wholly on screen`, !!box && box.x >= 0 && box.x + box.width <= w && box.y >= 0, JSON.stringify(box))
          await p.screenshot({ path: shot })
          if (await link.count()) {
            await link.first().click()
            await p.waitForTimeout(2500)
            t(`${name}: "Admin" opens /admin`, navigations.length > 0 || new URL(p.url()).pathname === '/admin', p.url())
          }
        }
      } else {
        await p.screenshot({ path: shot })
        t(`${name}: no admin menu`, topMenus === 0 && frameMenus === 0, `top ${topMenus}, frames ${frameMenus}`)
        if (label === 'dashboard') {
          // As before: the demo dashboard's own menu is phone-only (sm:hidden), and it holds no Admin entry.
          t(`${name}: the dashboard's menu is ${w < 640 ? 'shown (phone)' : 'hidden (sm:hidden)'} as before`, w < 640 ? visibleButtons === 1 : visibleButtons === 0, `${visibleButtons} visible`)
          if (w < 640 && visibleButtons === 1) {
            await userMenuButtons.first().click(); await p.waitForTimeout(500)
            t(`${name}: its menu has no "Admin" entry`, (await p.locator('a[href="/admin"]').count()) === 0)
          }
        } else {
          t(`${name}: no user-menu button at all`, visibleButtons === 0, `${visibleButtons} visible`)
        }
      }
      await ctx.close()
    } finally { await b.close() }
  }
}

// ── the admin page, its /api answered from fixtures ────────────────────────────────────────────────────────────────────────────────
const ADMIN_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'
async function adminContext(b, handlers, counts) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, userAgent: ADMIN_UA })
  await ctx.route('**/api/auth/me', r => r.fulfill({ json: ADMIN_ME }))
  await ctx.route('**/api/admin**', async r => {
    const u = new URL(r.request().url())
    const key = u.pathname + (u.searchParams.get('section') ? `?section=${u.searchParams.get('section')}` : u.searchParams.get('view') ? `?view=${u.searchParams.get('view')}` : '')
    counts[key] = (counts[key] ?? 0) + 1
    for (const [match, fn] of handlers) if (match(u)) return r.fulfill({ json: await fn(u) })
    if (u.pathname === '/api/admin' && !u.searchParams.get('section')) return r.fulfill({ json: { trucks: [], countrySettings: {}, plans: { plans: [], prices: [], features: [] }, operators: [] } })
    if (u.searchParams.get('section') === 'discovery') return r.fulfill({ json: { discoveryTrucks: [] } })
    if (u.searchParams.get('section') === 'demo_cleanup') return r.fulfill({ json: { lastRun: null } })
    if (u.pathname === '/api/admin/inbox' && u.searchParams.get('view') === 'count') return r.fulfill({ json: { waiting: 1 } })
    return r.fulfill({ json: { ok: true } })
  })
  return ctx
}
const until = async (fn, ms, step = 500) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await new Promise(r => setTimeout(r, step)) } return null }
const visibility = p => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

// ── 2 · Admin › Demos picks up a demo built elsewhere ─────────────────────────────────────────────────────────────────────────────
async function demos(base, scratch) {
  const b = await browser()
  let built = null
  try {
    const counts = {}
    const FIXTURE = { truckId: 'demo-fixturefixturefixturefix', createdAt: new Date(Date.now() - 3600e3).toISOString(), expiresAt: null, source: 'landing', email: null,
      marketingOptIn: null, country: 'GB', truckName: 'Fixture demo (admin-access-refresh)', itemsFound: 12, extraction: 'template', files: [], ordered: false,
      finishedWalkthrough: false, startedSignup: false, signedUp: false }
    const ROWS = `select s.truck_id, s.created_at, s.expires_at, t.name, t.country from public.demo_sessions s join public.trucks t on t.id = s.truck_id where s.truck_id = $1`
    const demosAnswer = async u => {
      const list = [FIXTURE]
      if (built) {
        const r = await withDb(async c => (await c.query(ROWS, [built.id])).rows[0])
        if (r) list.unshift({ ...FIXTURE, truckId: r.truck_id, createdAt: new Date(r.created_at).toISOString(), expiresAt: r.expires_at && new Date(r.expires_at).toISOString(), truckName: r.name, country: r.country })
      }
      return { from: u.searchParams.get('from'), to: u.searchParams.get('to'), source: u.searchParams.get('source'), demos: list, funnel: {}, funnelAvailable: false }
    }
    const ctx = await adminContext(b, [[u => u.pathname === '/api/admin/demos', demosAnswer]], counts)
    const p = await ctx.newPage()
    await p.goto(`${base}/admin?tab=demos`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await p.locator('text=Fixture demo (admin-access-refresh)').first().waitFor({ timeout: 60000 })
    await p.waitForTimeout(2000)
    // How many requests one MOUNT of the tab makes here: 2 in dev (React StrictMode runs a mount effect twice), 1 in production.
    const mountLoads = counts['/api/admin/demos'] ?? 0
    console.log(`  one mount of Demos = ${mountLoads} request(s)`)
    // A filter set before the refreshes must still be set after them.
    await p.selectOption('[data-demos-tab] select', 'landing')
    await p.waitForTimeout(1500)
    const afterFilter = counts['/api/admin/demos'] ?? 0
    t('2 · Admin › Demos opens with the fixture row (Source set to Landing page)', afterFilter >= 1)

    // ANOTHER CONTEXT builds the demo (a plain browser context, like a visitor on the landing page).
    const other = await b.newContext()
    built = await build(other, base)
    await other.close()
    fs.writeFileSync(path.join(scratch, 'built.json'), JSON.stringify({ id: built.id, slug: built.slug, created_at: built.created_at }))
    console.log(`  built ${built.id} (${built.name})`)
    const builtAt = Date.now()
    const seen = await until(async () => (await p.locator(`text=${built.name}`).count()) > 0, 75000)
    t(`2 · the new demo appears with no reload and no click (the 60 s timer) — after ${seen === null ? 'never' : `${Math.round((Date.now() - builtAt) / 1000)} s`}`, seen !== null && Date.now() - builtAt <= 65000)
    await p.screenshot({ path: `${OUT}/1280-demos-new-demo.png` })
    t('2 · the Source filter is still "Landing page"', (await p.locator('[data-demos-tab] select').inputValue()) === 'landing')

    let n = counts['/api/admin/demos']
    await p.click('[data-admin-refresh]')
    const busy = await p.locator('[data-admin-refresh][aria-busy="true"]').count()
    await until(async () => (await p.locator('[data-admin-refresh][aria-busy="false"]').count()) > 0, 5000, 100)
    t('2 · Refresh: shows "Refreshing…" while it works, then reloads Demos', busy === 1 && counts['/api/admin/demos'] === n + 1, `busy ${busy}, requests ${n} → ${counts['/api/admin/demos']}`)
    n = counts['/api/admin/demos']
    await visibility(p); await p.waitForTimeout(1500)
    t('2 · the page becoming visible again reloads Demos', counts['/api/admin/demos'] === n + 1, `${n} → ${counts['/api/admin/demos']}`)
    n = counts['/api/admin/demos']
    await p.click('button:has-text("Trucks")'); await p.waitForTimeout(800)
    await p.click('button:has-text("Demos")'); await p.waitForTimeout(1500)
    t(`2 · switching back to Demos loads it again — the remount's own load only (${mountLoads}), no extra refresh on top`, counts['/api/admin/demos'] === n + mountLoads, `${n} → ${counts['/api/admin/demos']}`)
    t('2 · and the new demo is listed', (await p.locator(`text=${built.name}`).count()) > 0)
    await ctx.close()
  } finally { await b.close() }
}

// ── 3 · a reply being typed in the Inbox survives every refresh ───────────────────────────────────────────────────────────────────
async function typing(base) {
  const b = await browser()
  try {
    const counts = {}
    const NOW = new Date().toISOString()
    const C = (n, name) => ({ key: `enquiry:00000000-0000-4000-8000-00000000000${n}`, type: 'enquiry', name, organisation: null, email: `test${n}@example.test`, wroteTo: 'hello@hatchgrab.test',
      viaForm: false, language: 'en', preview: `Fixture email ${n}`, waitingSince: NOW, latestAt: NOW, waitingCount: 1, latestInboundId: `00000000-0000-4000-8000-0000000001${n}0`, ref: null,
      searchText: `${name.toLowerCase()} test${n}@example.test fixture email` })
    let list = [C(1, 'Fixture Sender One')]
    const counted = () => ({ all: list.length, enquiries: list.length, prospects: 0, partners: 0, customers: 0 })
    const msg = c => ({ id: c.latestInboundId, direction: 'in', at: NOW, from: c.email, to: c.wroteTo, subject: 'Fixture', text: c.preview, english: null, language: 'en', status: null })
    const inbox = async u => {
      if (u.searchParams.get('view') === 'list') return { ok: true, conversations: list, counts: counted(), drafting: false }
      if (u.searchParams.get('view') === 'thread') {
        const c = list.find(x => x.key === u.searchParams.get('key')) ?? list[0]
        return { ok: true, conversation: c, messages: [msg(c)], latest: msg(c), theirEnglish: null, theirLanguage: 'en', translated: false, draft: null, from: 'hello@hatchgrab.test', drafting: false, draftHeld: 'no_model' }
      }
      if (u.searchParams.get('view') === 'count') return { waiting: list.length }
      return { ok: true }
    }
    const ctx = await adminContext(b, [[u => u.pathname === '/api/admin/inbox', inbox]], counts)
    const p = await ctx.newPage()
    await p.goto(`${base}/admin?tab=inbox`, { waitUntil: 'domcontentloaded', timeout: 90000 })
    await p.locator('[data-row="enquiry:00000000-0000-4000-8000-000000000001"]').waitFor({ timeout: 60000 })
    await p.click('[data-row="enquiry:00000000-0000-4000-8000-000000000001"]')
    const box = p.locator('textarea[data-english]')
    await box.waitFor({ timeout: 15000 })
    const DRAFT = 'Thanks for writing — this unsent reply must survive every refresh.'
    await box.fill(DRAFT)
    list = [...list, C(2, 'Fixture Sender Two')]   // a new email arrives
    const L = '/api/admin/inbox?view=list'
    const step = async (label, act, wait = 1500) => {
      const n = counts[L] ?? 0
      await act(); await p.waitForTimeout(wait)
      t(`3 · ${label}: the list reloaded, and the reply being typed is unchanged`, (counts[L] ?? 0) > n && (await box.inputValue()) === DRAFT, `requests ${n} → ${counts[L]}, box ${JSON.stringify((await box.inputValue()).slice(0, 60))}`)
    }
    await step('Refresh button', () => p.click('[data-admin-refresh]'))
    t('3 · the new conversation is in the list', (await p.locator('[data-row="enquiry:00000000-0000-4000-8000-000000000002"]').count()) === 1)
    t('3 · the open conversation is still the one selected', (await p.locator('[data-row="enquiry:00000000-0000-4000-8000-000000000001"][aria-current="true"]').count()) === 1)
    await step('page visible again', () => visibility(p))
    await step('tab switch (Trucks → Inbox; the Inbox stays mounted while hidden)', async () => { await p.click('button:has-text("Trucks")'); await p.waitForTimeout(800); await p.click('button:has-text("Inbox")') })
    await box.focus()
    await step('the 60 s timer (typing focus in the box)', () => Promise.resolve(), 63000)
    await p.screenshot({ path: `${OUT}/1280-inbox-draft-kept.png` })
    await ctx.close()
  } finally { await b.close() }
}

// ── delete: the one demo this run built, as the hourly sweep deletes ─────────────────────────────────────────────────────────────
async function del(scratch) {
  const file = path.join(scratch, 'built.json')
  if (!fs.existsSync(file)) { console.log('  nothing to delete (no demo recorded)'); return }
  const { id, slug } = JSON.parse(fs.readFileSync(file, 'utf8'))
  if (!isDemoId(id)) throw new Error(`REFUSED: ${id} is not a demo id`)
  const row = await withDb(async c => { show(LOOKUP, [slug]); return (await c.query(LOOKUP, [slug])).rows[0] })
  if (!row) { console.log(`  ${id} is already gone`); return }
  if (row.id !== id || !row.unclaimed || !row.landing || !new Date(row.created_at).toISOString().startsWith(new Date().toISOString().slice(0, 10))) throw new Error(`REFUSED: not this run's unclaimed landing demo: ${JSON.stringify(row)}`)
  const { createClient } = require(path.join(REPO, 'node_modules/@supabase/supabase-js'))
  const supabase = createClient(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  globalThis.__harnessDb = supabase
  const kit = require('./_render-kit.cjs')({ cacheTag: 'admin-access-refresh-delete' })
  const D = await kit.bundle('admin-access-refresh-delete', "export { deleteTruckCascade } from '@/lib/delete-truck'\nexport { deleteDemoMenuFiles } from '@/lib/demo-menu-files'\nexport { isDemoIdentifier } from '@/lib/demo'")
  if (!D.isDemoIdentifier(id)) throw new Error(`REFUSED: ${id} is not a demo truck`)
  const files = await D.deleteDemoMenuFiles(supabase, id)
  await D.deleteTruckCascade(supabase, id)
  const EVENTS = `delete from public.demo_events where demo_id = $1 and demo_id like 'demo-%'`
  const VERIFY = `select (select count(*) from public.trucks where id = $1)::int as trucks, (select count(*) from public.demo_sessions where truck_id = $1)::int as sessions, (select count(*) from public.country_signals where truck_id = $1)::int as signals, (select count(*) from public.demo_events where demo_id = $1)::int as events`
  await withDb(async c => {
    show(EVENTS, [id]); console.log(`  → ${(await c.query(EVENTS, [id])).rowCount} demo_events row(s)`)
    show(VERIFY, [id]); const v = (await c.query(VERIFY, [id])).rows[0]; console.log(`  ${JSON.stringify(v)}`)
    t('delete: the test demo and its rows are gone', v.trucks === 0 && v.sessions === 0 && v.signals === 0 && v.events === 0)
  })
  console.log(`  deleted ${id} (${files} stored file(s))`)
  fs.unlinkSync(file)
}

;(async () => {
  if (mode === 'delete') { await del(args[0]); return }
  if (mode !== 'all') throw new Error('mode: all <base> <scratch> | delete <scratch>')
  const [base, scratch] = args
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(scratch, { recursive: true })
  try {
    console.log('\n── 2 · Admin › Demos (builds the test demo in another context)')
    await demos(base, scratch)
    const built = JSON.parse(fs.readFileSync(path.join(scratch, 'built.json'), 'utf8'))
    const demo = await withDb(async c => (await c.query(LOOKUP, [built.slug])).rows[0])
    console.log('\n── 1 · the admin menu on the demo screens')
    await menus(base, demo)
    console.log('\n── 3 · typing survives a refresh')
    await typing(base)
  } finally {
    console.log('\n── delete the test demo')
    await del(scratch).catch(e => { fail++; console.log(`  ✗ delete: ${e.message}`) })
  }
  console.log(`\n${fail ? '🔴' : '✅'} admin-access-refresh live: ${pass} passed, ${fail} failed`)
  process.exitCode = fail ? 1 : 0
})().catch(e => { console.error(e.message); process.exit(1) })
