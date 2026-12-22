#!/usr/bin/env node
// scripts/repeat-events-screens.cjs — repeat-events (22 December 2026, docs/repeat-events-build-report.md): THE REGULAR PITCH SCREENS,
// BY HAND, GB only (en-GB, Europe/London). Writes docs/repeat-events/*.png and screens-log.txt.
//
//   1 · a dev server:  npx next dev -p 3111
//   2 · KEEP=1 npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_repeat-events-live.cjs     (the pitches the pill shows, and a
//       second van; a later run of that script without KEEP cleans everything up)
//   3 · BASE=http://hatchgrab.localhost:3111 npx -y -p pg@8.13.1 node --env-file=.env.local scripts/repeat-events-screens.cjs
//
// Pizza Kitchen (test-truck) ONLY. The pages are the dev server's; /api/manage (GET and POST) is answered by the CURRENT source run
// in-process with access granted for test-truck only (as scripts/menu-order-1-screens.cjs). Its writes are real, on test-truck: the
// screens make a regular pitch through Add event ("RP Screens Green"), edit one of its dates for future dates, and stop another pitch.
// Every other /api request goes to the dev server unchanged. Nothing is sent anywhere else (other hosts are aborted).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')
process.env.NODE_ENV = 'production'   // the in-process route's messages as the compiled catalogue (a bundle outside Next cannot use the dev reload)
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3111'
const OUT = path.join(REPO, 'docs/repeat-events')
fs.mkdirSync(OUT, { recursive: true })
const TRUCK = 'test-truck'
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'

let pass = 0, fail = 0, shots = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { console.log('  · ' + s); log.push('  · ' + s) }
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === 'string' ? input : input.url)
  if (u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host || u.hostname.endsWith('localhost')) return realFetch(input, init)
  return new Response('{}', { status: 503 })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/repeat-events/screens-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: "export { GET as manageGET, POST as managePOST } from '@/app/api/manage/route'", resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'repeat-events-screens', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        if (src.split('await resolveTruckAccess(req, truck)').length - 1 !== 2) throw new Error('the manage access lines moved')
        return { contents: src.split('await resolveTruckAccess(req, truck)').join(GRANT), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}
/** A time box: the hour + minute selects from 640 px, the one "HH:MM" select below (EventTimeSelect's phone control). */
async function setTime(page, label, hh, mm) {
  const hour = page.locator(`select[aria-label="${label} hour"] >> visible=true`).first()
  if (await hour.count()) { await hour.selectOption(hh); if (mm !== undefined) await page.locator(`select[aria-label="${label} minute"] >> visible=true`).first().selectOption(mm); return }
  const one = page.locator(`select[aria-label="${label}"] >> visible=true`).first()
  const cur = await one.inputValue()
  await one.selectOption(`${hh}:${mm !== undefined ? mm : (cur.split(':')[1] || '00')}`)
}
const hideDevBadge = async page => page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
async function shot(page, name, opts = {}) {
  await hideDevBadge(page); await page.waitForTimeout(300)
  const file = path.join(OUT, `${name}.png`)
  if (opts.el) await opts.el.screenshot({ path: file }); else await page.screenshot({ path: file, fullPage: !!opts.full })
  shots++; note(`shot ${name}.png`)
}
const london = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10)

;(async () => {
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const token = truck.dashboard_token
  const vans = await ro('select id, name from truck_vans where truck_id = $1 and active is not false order by created_at', [TRUCK])
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const quiet = console.log; const qw = console.warn
  const inproc = async (fn, url, init) => { console.log = () => {}; console.warn = () => {}; try { const r = await fn(new NextRequest(url, init)); return { status: r.status, text: await r.text() } } finally { console.log = quiet; console.warn = qw } }
  const manageGet = async () => { const m = await inproc(A.manageGET, `http://localhost:3000/api/manage?token=${encodeURIComponent(token)}`); const j = JSON.parse(m.text); j.ownerEmail = 'owner@example.test'; j.pendingEmailChange = null; return j }
  const managePost = async body => inproc(A.managePOST, 'http://localhost:3000/api/manage', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  // A re-run: the last run's "RP Screens Green" is stopped first (its future dates removed), so Add event can make it again.
  const prior = JSON.parse((await managePost({ token, action: 'list_pitches' })).text).pitches || []
  if (!process.env.ONLY || process.env.ONLY.split(',').includes('s1-laptop')) for (const p of prior.filter(p => p.venue_name === 'RP Screens Green' && !p.stopped)) await managePost({ token, action: 'stop_pitch', pitch_id: p.id, last_date: london() })
  const browser = await pw.chromium.launch()
  const posts = []
  async function managePage(viewport, label, q = '?tab=schedule') {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    await ctx.addInitScript("try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}")
    const page = await ctx.newPage(); const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => { d.dismiss().catch(() => {}) })
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b) })
        if (u.pathname === '/api/manage') {
          if (req.method() === 'GET') return json(await manageGet())
          const b = JSON.parse(req.postData() || '{}'); posts.push(b.action)
          const r = await managePost({ ...b, token }); return json(r.text, r.status)
        }
        return route.continue()
      } catch { /* closed */ }
    })
    await page.goto(`${BASE}/manage/${token}${q}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.getByRole('tab', { name: /^Events$/ }).first().waitFor({ timeout: 180000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, `debug-${label}.png`), fullPage: true }); throw e })
    await page.waitForTimeout(1500); await hideDevBadge(page)
    return { ctx, page, errors }
  }
  const today = london()
  let tue = addDays(today, 7); while (new Date(tue + 'T00:00:00Z').getUTCDay() !== 2) tue = addDays(tue, 1)

  try {
    // ══ SCREEN 1 · Add event › Repeat this event ═════════════════════════════════════════════════════════════════════════
    for (const [vp, tag] of [[{ width: 1440, height: 1000 }, 'laptop'], [{ width: 390, height: 844 }, 'phone']]) {
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(`s1-${tag}`)) continue
      head(`screen 1 · Add event › "Repeat this event" — ${tag}`)
      const { ctx, page, errors } = await managePage(vp, `add-${tag}`)
      await page.getByRole('button', { name: '+ Add event' }).first().waitFor({ timeout: 60000 })
      await page.getByRole('button', { name: '+ Add event' }).first().click()
      await page.waitForTimeout(1200)
      if (tag === 'phone') { const next = page.getByRole('button', { name: /type it in|new place|\+ New place/i }).first(); if (await next.isVisible().catch(() => false)) { await next.click(); await page.waitForTimeout(600) } }
      if (process.env.DEBUG) await page.screenshot({ path: path.join(OUT, `debug-${tag}.png`) })
      const form = page.locator('#add-event-form')
      await form.locator('input#date-input-event').fill(tue)
      const venue = form.locator('div', { has: page.locator('label', { hasText: /^Venue name/ }) }).locator('input[type=text]').first()
      await venue.fill('RP Screens Green'); await page.locator('#add-event-form label', { hasText: /^Date/ }).first().click().catch(() => {})
      await setTime(page, 'Start time', '17', '00'); await setTime(page, 'End time', '20', '30')
      if (vans.length > 1) await form.locator('select[aria-label="Van"] >> visible=true').first().selectOption({ label: vans[0].name }).catch(() => {})
      const section = form.locator('[data-repeat-section]')
      await section.scrollIntoViewIfNeeded()
      await shot(page, `s1-${tag}-01-switch-off`, { el: section })
      await section.getByRole('switch').first().click().catch(async () => section.locator('button').first().click())
      await page.waitForTimeout(500)
      await section.getByRole('button', { name: 'Thu', exact: true }).click()
      await section.getByLabel('A date').check(); await section.locator('input[type=date]').fill(addDays(tue, 7 * 8 + 2))
      await section.getByRole('button', { name: '+ Add dates to skip' }).click()
      await section.locator('select[aria-label="Choose a date to skip"]').selectOption({ index: 4 })
      await page.waitForTimeout(500)
      const prev = await section.locator('[data-repeat-preview]').innerText()
      t(`the preview: "${prev.split('\n')[0]}" — Tue and Thu, a count with the end date, first dates … last date, and the line about single dates`, /^Every Tuesday and Thursday · 17 dates/.test(prev) && /…/.test(prev) && /You can change or cancel any date on its own later\./.test(prev), prev)
      const btn = page.getByRole('button', { name: 'Add regular pitch' })
      t('the button reads "Add regular pitch"', await btn.isVisible())
      await section.scrollIntoViewIfNeeded()
      await shot(page, `s1-${tag}-02-repeat-on`, { el: section })
      await shot(page, `s1-${tag}-03-modal`)
      if (tag === 'laptop') {
        // First at 17:00–20:30, over the live run's "RP Weekly Green" (van 1, Tue 29 Dec and Thu 31 Dec): refused, with the dates to skip.
        await btn.click()
        const clash = section.locator('[data-repeat-clash]')
        await clash.waitFor({ timeout: 20000 }).catch(() => {})
        const ct = await clash.innerText().catch(() => '')
        t(`the same-van clash, in the Repeat section: "${ct.split('\n')[0]}" and "Skip these dates"`, /already has an event on/.test(ct) && /Skip /.test(ct), ct)
        await clash.scrollIntoViewIfNeeded().catch(() => {}); await shot(page, 's1-laptop-04-clash', { el: section })
        // Then at 11:00–14:00 (no clash) — saved.
        await setTime(page, 'Start time', '11', '00'); await setTime(page, 'End time', '14', '00')
        await page.waitForTimeout(400)
        await btn.click()
        const toast = await page.getByText(/Regular pitch added · 17 dates/).first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false)
        t('saved: "Regular pitch added · 17 dates"', toast)
        await page.waitForTimeout(1500)
        // SCREEN 2 · the Events list
        head('screen 2 · Events — tags, "Show later dates"')
        const card = page.locator('[data-pitch-tag]', { hasText: 'Tue and Thu' }).first()
        await card.waitFor({ timeout: 20000 })
        const tagText = await card.innerText()
        t(`the list tags each date "${tagText}"`, /^Regular pitch · Tue and Thu$/.test(tagText), tagText)
        const later = page.locator('[data-show-later]')
        t('only the next 4 weeks show; the rest wait behind "Show later dates (n)"', await later.isVisible() && /^Show later dates \(\d+\)$/.test(await later.innerText()))
        await page.evaluate(() => window.scrollTo(0, 0))
        await shot(page, 's2-laptop-01-events-list')
        await later.scrollIntoViewIfNeeded(); await shot(page, 's2-laptop-02-show-later')
        // SCREEN 4 · edit one date → the question → future dates → the notice
        head('screen 4 · editing a pitch date: "Only this date" / "This date and future dates", then the notice')
        const tagged = page.locator('div.px-4.py-3', { has: page.locator('p', { hasText: /^RP Screens Green$/ }) })
        const second = tagged.nth(1)
        await second.getByRole('button', { name: 'Edit' }).click(); await page.waitForTimeout(800)
        await setTime(page, 'Start time', '12')
        await page.getByRole('button', { name: 'Save changes' }).click(); await page.waitForTimeout(800)
        const q = page.locator('[data-pitch-scope]')
        t('times changed on a pitch date: the question appears with both choices', await q.isVisible() && /Only this date/.test(await q.innerText()) && /This date and future dates/.test(await q.innerText()))
        await shot(page, 's4-laptop-01-question')
        await page.getByRole('button', { name: /^This date and future dates/ }).click()
        const notice = page.locator('[data-pitch-notice]')
        await notice.waitFor({ timeout: 20000 }).catch(() => {})
        const nt = await notice.innerText().catch(() => '')
        t(`the notice: "${nt.split('\n')[0]}"`, /dates updated\./.test(nt), nt)
        await shot(page, 's4-laptop-02-notice')
        await page.getByRole('button', { name: 'Done' }).click(); await page.waitForTimeout(800)
        // one date only
        await tagged.nth(2).getByRole('button', { name: 'Edit' }).click(); await page.waitForTimeout(800)
        await setTime(page, 'End time', '15')
        await page.getByRole('button', { name: 'Save changes' }).click(); await page.waitForTimeout(800)
        await page.getByRole('button', { name: /^Only this date/ }).click(); await page.waitForTimeout(2500)
        const changed = page.locator('[data-changed-tag]').first()
        t('"Only this date": that date is tagged "Changed for this date"', await changed.isVisible().catch(() => false) && (await changed.innerText()) === 'Changed for this date')
        await changed.scrollIntoViewIfNeeded(); await shot(page, 's2-laptop-03-changed-tag', { el: page.locator('div.px-4.py-3', { has: changed }).first() })
      }
      t(`no page errors (${tag})`, errors.length === 0, errors.slice(0, 3))
      await ctx.close()
    }

    // ══ SCREENS 3 AND 5 · the Regular pitches pill ═══════════════════════════════════════════════════════════════════════
    for (const [vp, tag] of [[{ width: 1440, height: 1000 }, 'laptop'], [{ width: 390, height: 844 }, 'phone']]) {
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(`s3-${tag}`)) continue
      head(`screens 3 and 5 · the Regular pitches pill — ${tag}`)
      const { ctx, page, errors } = await managePage(vp, `pill-${tag}`, '?tab=schedule&section=regular-pitches')
      const panel = page.locator('[data-pitches-panel]')
      await panel.waitFor({ timeout: 30000 })
      const pill = await page.getByRole('tab', { name: /^Regular pitches/ }).innerText()
      t(`the pill: "${pill}" (between Events and Event types)`, /^Regular pitches \(\d+\)$/.test(pill))
      const cards = panel.locator('[data-pitch-card]')
      t(`one card per pitch (${await cards.count()})`, await cards.count() >= 3)
      await shot(page, `s3-${tag}-01-cards`)
      const green = cards.filter({ hasText: 'RP Screens Green' }).filter({ has: page.getByRole('button', { name: 'Edit future dates' }) }).first()
      const gt = await green.innerText()
      t('a card: place, days and times, van, "Until …", "Next: …", both buttons', /Every Tuesday and Thursday · 12:00–14:00/.test(gt) && /Until /.test(gt) && /Next: /.test(gt) && /Edit future dates/.test(gt) && /Stop future dates/.test(gt), gt)
      const skipBtn = green.getByRole('button', { name: /Skipped dates \(1\)/ })
      if (await skipBtn.isVisible().catch(() => false)) { await skipBtn.click(); await page.waitForTimeout(300) }
      t('"Skipped dates (1)" opens to the date and "Add this date back"', await green.getByRole('button', { name: 'Add this date back' }).isVisible().catch(() => false))
      await green.scrollIntoViewIfNeeded(); await shot(page, `s3-${tag}-02-card-skipped`, { el: green })
      await green.getByRole('button', { name: 'Edit future dates' }).click(); await page.waitForTimeout(600)
      t('"Edit future dates" opens with the pitch\'s times, place and the settings each date starts with', await page.locator('[data-edit-future]').isVisible())
      await shot(page, `s3-${tag}-03-edit-future`)
      await page.getByRole('button', { name: 'Cancel' }).last().click(); await page.waitForTimeout(400)
      if (tag === 'laptop') {
        const lastFri = cards.filter({ hasNotText: 'RP Screens Green' }).filter({ has: page.getByRole('button', { name: 'Stop future dates' }) }).first()
        note(`stopping: ${(await lastFri.innerText()).split('\n')[0]}`)
        await lastFri.getByRole('button', { name: 'Stop future dates' }).click(); await page.waitForTimeout(500)
        await shot(page, 's5-laptop-01-stop')
        await page.getByRole('dialog').getByRole('button', { name: 'Stop future dates', exact: true }).click()
        await page.locator('[data-stop-result]').waitFor({ timeout: 20000 }).catch(() => {})
        t(`stopped: "${(await page.locator('[data-stop-result]').innerText().catch(() => '')).split('\n')[0]}"`, /dates? removed\.|No dates were removed\./.test(await page.locator('[data-stop-result]').innerText().catch(() => '')))
        await shot(page, 's5-laptop-02-stop-result')
        await page.getByRole('button', { name: 'Done' }).click()
        // the dates with orders: the live script's "RP Weekly Green" kept one (stop after w1, an order on a later date)
        const wg = cards.filter({ hasText: 'RP Weekly Green' }).first()
        if (await wg.isVisible().catch(() => false)) note(`"RP Weekly Green" (stopped by the live run, one date kept for its order): ${(await wg.innerText()).replace(/\n/g, ' | ')}`)
      }
      t(`no page errors (${tag})`, errors.length === 0, errors.slice(0, 3))
      await ctx.close()
    }
  } catch (e) { t('crashed', false, e.stack ? e.stack.split('\n').slice(0, 4).join(' | ') : String(e)) }
  finally { await browser.close() }
  note(`/api/manage posts sent to the in-process route: ${[...new Set(posts)].join(', ')}`)
  const line = `\n${fail ? '🔴' : '✅'} repeat-events screens: ${pass} passed, ${fail} failed, ${shots} shots`
  console.log(line); log.push(line)
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + '\n')
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴 crashed:', e); process.exit(1) })
