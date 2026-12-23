#!/usr/bin/env node
// scripts/_demo-email-live.cjs — demo-email Part 6 (23 December 2026, docs/demo-email-report.md §6). BY HAND ONLY: it builds real DEMO
// trucks through a LOCAL dev server and reads / writes DEMO rows of the live database. Never a trading truck: every id it writes is a
// `demo-` id it created itself (ui) or names explicitly (reminder), and each write is guarded on that.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_demo-email-live.cjs ui <base> [slow]
//        <base> = the local dev server on a HatchGrab host name, e.g. http://hatchgrab.127.0.0.1.nip.io:3121 (run it with BREVO_API_KEY
//        blank so nothing is emailed). Four builds through the upload pop-up: A email while building (opens by itself), B no email and a
//        plain-number menu (the ready screen, opens without email; prices kept as printed on the UK page), C an email on the ready screen
//        (invalid first, then valid), D from the /nc page with a GB IP (the page's country first). Then the database rows. `slow` adds the
//        375×667 check with the build held past the 60-second message (no demo built).
//   … carry          the signup carry's price rule on stored demo extractions (no account is created).
//   … reminder <id>  the day-11 reminder on ONE test demo: set due by SQL, run at a quiet hour (held) and in the window (sent once, to a
//                    recorder — nothing is emailed), then again (not twice).
//   … quiet <ids…>   marks test demos so no sweep ever emails their test addresses (followup_sent_at, expiry_reminder_sent_at).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const fixture = f => fs.readFileSync(path.join(REPO, 'scripts/fixtures', f), 'utf8')
const [, , mode, ...args] = process.argv
const isDemo = id => typeof id === 'string' && /^demo-[0-9a-z]{20,}$/.test(id)

async function withDb(fn) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { return await fn(c) } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.end() }
}
const show = (sql, params) => console.log(`\n  SQL: ${sql.replace(/\s+/g, ' ').trim()}${params ? `   -- params ${JSON.stringify(params)}` : ''}`)

// ── ui ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function ui(base, withSlow) {
  const puppeteer = require(path.join(REPO, 'node_modules/puppeteer'))
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] })
  const results = []
  const run = async (label, { path: at, ip, menu, buildEmail, ready }) => {
    const ctx = await browser.createBrowserContext()
    const p = await ctx.newPage()
    await p.setViewport({ width: 1280, height: 900 })
    if (ip) await p.setExtraHTTPHeaders({ 'x-vercel-ip-country': ip })
    const saves = []
    p.on('request', r => { if (r.url().includes('/api/demo/save-email')) saves.push(JSON.parse(r.postData() || '{}')) })
    let buildBody = null
    p.on('request', r => { if (r.url().endsWith('/api/demo') && r.method() === 'POST') buildBody = r.postData() })
    await p.goto(base + at, { waitUntil: 'networkidle2', timeout: 240000 })
    await p.evaluate(() => { const b = [...document.querySelectorAll('[data-landing-header] [class*="tryFree"]')].find(e => e.getBoundingClientRect().height > 0); b.click() })
    await p.waitForSelector('[data-upload-popup] [data-mode="paste"]', { timeout: 30000 })
    await p.click('[data-upload-popup] [data-mode="paste"]')
    await p.type('[data-upload-popup] textarea', menu)
    await p.click('[data-upload-build]')
    await p.waitForSelector('#upload-demo-email', { timeout: 30000 })
    const building = await p.evaluate(() => ({ button: document.querySelector('[data-upload-building]')?.textContent, disabled: document.querySelector('[data-upload-building]')?.disabled,
      label: document.querySelector('label[for="upload-demo-email"]')?.textContent, note: document.querySelector('[data-upload-building]')?.parentElement.querySelector('p')?.textContent }))
    if (buildEmail) await p.type('#upload-demo-email', buildEmail)
    const t0 = Date.now()
    const outcome = await Promise.race([
      p.waitForNavigation({ timeout: 280000 }).then(() => 'navigated'),
      p.waitForSelector('[data-upload-ready]', { timeout: 280000 }).then(() => 'ready'),
    ])
    let readyScreen = null
    if (outcome === 'ready') {
      readyScreen = await p.evaluate(() => ({ title: document.getElementById('upload-popup-title')?.textContent, count: document.querySelector('[data-upload-ready-count]')?.textContent,
        button: document.querySelector('[data-upload-open]')?.textContent, enabled: !document.querySelector('[data-upload-open]')?.disabled,
        text: document.querySelector('[data-upload-ready]')?.innerText.replace(/\n+/g, ' | '),
        // demo-email-fixes (129): no × on the ready screen
        closeButton: [...document.querySelectorAll('[data-upload-popup] button')].some(b => b.textContent.trim() === '×') }))
      await p.keyboard.press('Escape'); await new Promise(r => setTimeout(r, 400))
      await p.mouse.click(5, 5); await new Promise(r => setTimeout(r, 400))
      readyScreen.afterEscapeAndOutsideClick = await p.evaluate(() => !!document.querySelector('[data-upload-ready]'))
      if (ready?.invalid) {
        await p.type('#upload-demo-email', ready.invalid); await p.click('[data-upload-open]'); await new Promise(r => setTimeout(r, 1500))
        readyScreen.invalid = await p.evaluate(() => ({ stillHere: !!document.querySelector('[data-upload-ready]'), error: document.querySelector('#upload-demo-email-error')?.textContent ?? null }))
        const el = await p.$('#upload-demo-email'); await el.click({ clickCount: 3 }); await p.keyboard.press('Backspace')
      }
      if (ready?.email) await p.type('#upload-demo-email', ready.email)
      await Promise.all([p.waitForNavigation({ timeout: 60000 }), p.click('[data-upload-open]')])
    }
    const url = p.url()
    const slug = decodeURIComponent((url.match(/\/try\/([^/?#]+)/) || [])[1] || '')
    const pageCountrySent = (buildBody || '').match(/name="pageCountry"\r\n\r\n([A-Z]{2})/)?.[1] ?? null
    results.push({ label, outcome, secs: Math.round((Date.now() - t0) / 1000), url, slug, building, readyScreen, saves: saves.map(s => ({ ...s, email: s.email ? '(typed)' : s.email })), pageCountrySent })
    console.log(JSON.stringify(results[results.length - 1], null, 1))
    await ctx.close()
  }
  try {
    const only = (process.env.RUNS || 'ABCD').split('')   // RUNS=D reruns one
    if (only.includes('A')) await run('A · email while building', { path: '/uk', menu: fixture('demo-menu-gb.txt'), buildEmail: 'demo-email-test-a@example.com' })
    if (only.includes('B')) await run('B · no email, plain numbers, UK page', { path: '/uk', menu: fixture('demo-menu-plain.txt') })
    if (only.includes('C')) await run('C · email on the ready screen (invalid first)', { path: '/uk', menu: fixture('demo-menu-gb.txt'), ready: { invalid: 'not-an-email', email: 'demo-email-test-c@example.com' } })
    if (only.includes('D')) await run('D · from /nc with a GB IP', { path: '/nc', ip: 'GB', menu: fixture('demo-menu-plain-nc.txt') })
    if (withSlow) await slow(browser, base)
  } finally { await browser.close() }

  // the rows each build left (read-only)
  await withDb(async c => {
    const slugs = [...results.map(r => r.slug).filter(Boolean), ...(process.env.ALSO || '').split(',').filter(Boolean)]
    const sql = `select t.id, t.slug, t.country, t.currency, s.email is not null as saved_email, s.visitor_email is not null as visitor_email,
        round(extract(epoch from (s.expires_at - s.created_at)) / 86400.0, 1) as days_kept, s.email_given_at is not null as email_given,
        (select array_agg(e.event order by e.at) from public.demo_events e where e.demo_id = t.id) as events,
        (select array_agg(i.name || ' ' || i.price::text order by i.price) from public.menu_items_db i where i.truck_id = t.id and i.is_active) as items,
        s.extraction->'menu_currency'->'plan'->>'action' as currency_plan
      from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = any($1) order by s.created_at`
    show(sql, slugs)
    const rows = (await c.query(sql, [slugs])).rows
    console.log(JSON.stringify(rows, null, 1))
    fs.writeFileSync(path.join(process.env.DEMO_EMAIL_OUT || '/tmp', 'demo-email-ui.json'), JSON.stringify({ results, rows }, null, 1))
  })
}

/** 375×667: the build held past 60 s (never sent on), the slow message showing — the email field and the footer button still reachable. */
async function slow(browser, base) {
  const ctx = await browser.createBrowserContext()
  const p = await ctx.newPage()
  await p.setViewport({ width: 375, height: 667, isMobile: true, hasTouch: true })
  await p.setRequestInterception(true)
  p.on('request', r => { if (r.url().endsWith('/api/demo') && r.method() === 'POST') setTimeout(() => r.abort().catch(() => {}), 90000); else r.continue().catch(() => {}) })
  await p.goto(base + '/uk', { waitUntil: 'networkidle2', timeout: 240000 })
  await p.evaluate(() => { const b = [...document.querySelectorAll('[data-landing-header] [class*="tryFree"]')].find(e => e.getBoundingClientRect().height > 0); b.click() })
  await p.waitForSelector('[data-upload-popup] [data-mode="paste"]')
  await p.tap('[data-upload-popup] [data-mode="paste"]')
  await p.type('[data-upload-popup] textarea', 'Burger 9.50')
  await p.tap('[data-upload-build]')
  await new Promise(r => setTimeout(r, 77000))   // past the 60 s message and the 75 s sample offer
  const m = await p.evaluate(() => {
    const card = document.querySelector('[data-upload-popup] [role="dialog"]'), body = card.children[1], head = card.children[0], foot = card.children[2]
    const r = el => { const x = el.getBoundingClientRect(); return { top: Math.round(x.top), bottom: Math.round(x.bottom) } }
    const before = { card: r(card), head: r(head), body: r(body), foot: r(foot), bodyScrolls: body.scrollHeight > body.clientHeight, slow: !!document.querySelector('[data-upload-popup] [class*="slow"]'), sample: !![...document.querySelectorAll('[data-upload-popup] button')].find(b => /sample/i.test(b.textContent)) }
    const field = document.getElementById('upload-demo-email')
    field.scrollIntoView({ block: 'nearest' })
    const f = r(field), b = r(body)
    return { before, field: f, fieldInsideBody: f.top >= b.top && f.bottom <= b.bottom, footStill: r(foot), footInViewport: r(foot).bottom <= innerHeight && r(foot).top >= 0, button: document.querySelector('[data-upload-building]')?.textContent, viewport: innerHeight }
  })
  console.log('\n375×667 slow build:', JSON.stringify(m, null, 1))
  await ctx.close()
}

// ── carry ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function carry() {
  const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-email-live-carry' })
  const C = await kit.bundle('demo-email-live-carry', "export { carryPricesOf } from '@/lib/demo-menu-carry'\nexport { acceptReviewDefaults } from '@/lib/menu-import-review'")
  await withDb(async c => {
    const sql = `select t.id, t.country, t.currency, s.extraction from public.demo_sessions s join public.trucks t on t.id = s.truck_id
      where s.truck_id = any($1)`
    const ids = args.length ? args : ['demo-qnhr0eamz6k15x69nrcpgprvzb', 'demo-n9dke6defmwsmwxv2mjxzemrzd']
    show(sql, ids)
    for (const r of (await c.query(sql, [ids])).rows) {
      const plan = r.extraction.menu_currency?.plan?.action, detected = r.extraction.menu_currency?.check?.resolved?.code ?? null
      // demo-email-fixes (open item 125): the demo truck's currency against the new truck's.
      for (const into of [...new Set([r.currency, 'EUR', 'GBP', 'XPF'].filter(Boolean))]) {
        const priced = C.carryPricesOf(r.extraction, r.currency, into)
        const pay = C.acceptReviewDefaults(priced.extraction)
        const prices = pay.items.map(i => Number(i.price) || 0)
        console.log(JSON.stringify({ demo: r.id, demo_now: `${r.country}/${r.currency}`, plan, detected, into, rule: priced.rule,
          prices: `${Math.min(...prices)}–${Math.max(...prices)}`, upcharges: [...new Set(pay.items.flatMap(i => (i.modifierGroups || []).flatMap(g => (g.options || []).map(o => Number(o.price) || 0))))].join(',') || '-',
          hidden_unpriced: pay.unpricedNames.length, items: pay.items.length }))
      }
    }
  })
}

// ── reminder ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function reminder(id) {
  if (!isDemo(id)) throw new Error('reminder needs one demo- id')
  const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-email-live-reminder' })
  const R = await kit.bundle('demo-email-live-reminder', "export * from '@/lib/demo-expiry-reminder'")
  const { createClient } = require(path.join(REPO, 'node_modules/@supabase/supabase-js'))
  globalThis.__harnessDb = createClient(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  await withDb(async c => {
    const setup = `update public.demo_sessions set visitor_email = 'demo-email-test-reminder@example.com', email_given_at = now() - interval '3 days',
        followup_sent_at = coalesce(followup_sent_at, now()), expires_at = now() + interval '48 hours', expiry_reminder_sent_at = null
      where truck_id = $1 and truck_id like 'demo-%' and discovery_truck_id is null and claimed_by_operator_id is null`
    show(setup, [id])
    const r = await c.query(setup, [id]); console.log(`  → ${r.rowCount} row`)
    if (r.rowCount !== 1) throw new Error('not one unclaimed landing demo')
  })
  const sent = []
  const rec = async m => { sent.push({ to: m.to, subject: m.subject, signup: (m.text.match(/: (\S+\?start=1)/) || [])[1], demo: (m.text.match(/demo: (\S+)$/m) || [])[1] }); return 'sent' }
  const london = (h) => { const d = new Date(); const n = new Date(d.toLocaleString('en-US', { timeZone: 'Europe/London' })); const off = d.getTime() - n.getTime(); const t = new Date(n); t.setHours(h, 0, 0, 0); if (t <= n) t.setDate(t.getDate() + 1); return new Date(t.getTime() + off) }
  const quiet = london(23), day = new Date(london(23).getTime() + 11 * 3_600_000)   // 23:00 tonight, then 10:00 tomorrow (London)
  const base = 'https://www.hatchgrab.com'
  const r1 = await kit.quietAsync(() => R.sendDueExpiryReminders(globalThis.__harnessDb, quiet, rec, { base, only: [id] }))
  console.log('\n  23:00 London (quiet):', JSON.stringify({ at: quiet.toISOString(), run: r1, sent: sent.length }))
  const r2 = await kit.quietAsync(() => R.sendDueExpiryReminders(globalThis.__harnessDb, day, rec, { base, only: [id], skipIds: new Set([id]) }))
  console.log('  10:00 London, founder email sent in the same sweep:', JSON.stringify({ at: day.toISOString(), run: r2, sent: sent.length }))
  const r3 = await kit.quietAsync(() => R.sendDueExpiryReminders(globalThis.__harnessDb, day, rec, { base, only: [id] }))
  console.log('  10:00 London:', JSON.stringify({ run: r3, sent }))
  const r4 = await kit.quietAsync(() => R.sendDueExpiryReminders(globalThis.__harnessDb, new Date(day.getTime() + 3_600_000), rec, { base, only: [id] }))
  console.log('  11:00 London (next sweep):', JSON.stringify({ run: r4, sentTotal: sent.length }))
  await withDb(async c => {
    const sql = `select s.truck_id, s.expires_at, s.expiry_reminder_sent_at, (select count(*) from public.demo_events e where e.demo_id = s.truck_id and e.event = 'expiry_reminder_sent')::int as counted
      from public.demo_sessions s where s.truck_id = $1`
    show(sql, [id]); console.log(JSON.stringify((await c.query(sql, [id])).rows))
  })
}

// ── quiet ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function quiet(ids) {
  if (!ids.length || !ids.every(isDemo)) throw new Error('quiet needs demo- ids')
  await withDb(async c => {
    const sql = `update public.demo_sessions set followup_sent_at = coalesce(followup_sent_at, now()), expiry_reminder_sent_at = coalesce(expiry_reminder_sent_at, now())
      where truck_id = any($1) and truck_id like 'demo-%' and discovery_truck_id is null and visitor_email like 'demo-email-test-%@example.com'`
    show(sql, ids)
    console.log(`  → ${(await c.query(sql, [ids])).rowCount} row(s)`)
  })
}

// ── justemail (demo-email-fixes, open items 126–127) ──────────────────────────────────────────────────────────────────────────────
// DemoGetStarted's "Just email me a link" / "Send me the link" on a demo's order page, in a real browser, then the demo's row read back.
// A demo truck only; the address is a demo-email-test-…@example.com one; the server under test runs with BREVO_API_KEY blank.
async function justemail(base, slug) {
  if (!/^demo-/.test(slug || '')) throw new Error('justemail needs a demo- slug')
  const puppeteer = require(path.join(REPO, 'node_modules/puppeteer'))
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] })
  const email = 'demo-email-test-justemail@example.com'
  let answer = null, sentBody = null
  try {
    const p = await browser.newPage()
    await p.setViewport({ width: 1280, height: 900 })
    p.on('request', r => { if (r.url().includes('/api/demo/save-email')) sentBody = JSON.parse(r.postData() || '{}') })
    p.on('response', async r => { if (r.url().includes('/api/demo/save-email')) answer = await r.json().catch(() => null) })
    await p.goto(`${base}/trucks/${slug}/order`, { waitUntil: 'networkidle2', timeout: 240000 })
    await p.waitForSelector('[data-demo-slim] button', { timeout: 60000 })
    await p.click('[data-demo-slim] button')
    await p.waitForSelector('input[type="email"]', { timeout: 30000 })
    const el = await p.$('input[type="email"]'); await el.click({ clickCount: 3 }); await p.keyboard.press('Backspace'); await p.type('input[type="email"]', email)
    const label = await p.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find(x => /Just email me a link|Send me the link/.test(x.textContent || ''))
      if (!b) return null; b.click(); return b.textContent.trim()
    })
    for (let i = 0; i < 60 && !answer; i++) await new Promise(r => setTimeout(r, 500))
    console.log(JSON.stringify({ pressed: label, sent: sentBody ? { ...sentBody, email: '(typed)' } : null, answer }, null, 1))
  } finally { await browser.close() }
  await withDb(async c => {
    const sql = `select t.id, s.email is not null as saved_email, s.visitor_email = $2 as visitor_email_set, s.email_given_at is not null as founder_email_queued,
        s.followup_sent_at is not null as followup_sent, round(extract(epoch from (s.expires_at - now())) / 86400.0, 1) as days_left,
        (select array_agg(e.event order by e.at) from public.demo_events e where e.demo_id = t.id) as events
      from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = $1 and t.id like 'demo-%'`
    show(sql, [slug, email])
    console.log(JSON.stringify((await c.query(sql, [slug, email])).rows, null, 1))
  })
}

;(async () => {
  if (mode === 'justemail') return justemail(args[0] || 'http://hatchgrab.127.0.0.1.nip.io:3121', args[1])
  if (mode === 'ui') return ui(args[0] || 'http://hatchgrab.127.0.0.1.nip.io:3121', args[1] === 'slow')
  if (mode === 'carry') return carry()
  if (mode === 'reminder') return reminder(args[0])
  if (mode === 'quiet') return quiet(args)
  console.error('usage: ui <base> [slow] | carry [ids…] | justemail <base> <demo slug> | reminder <demo id> | quiet <demo ids…>'); process.exit(2)
})().catch(e => { console.error(e.message); process.exit(1) })
