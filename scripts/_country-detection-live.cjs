#!/usr/bin/env node
// scripts/_country-detection-live.cjs — country-detection (23 December 2026, docs/country-detection-report.md §9). BY HAND ONLY: it drives a
// LOCAL dev server in ONE headless browser (closed after each mode; two visitors = two contexts inside it) and reads / deletes DEMO rows of
// the live database. Never a trading truck: every id it writes or deletes is a `demo-` id it built itself, and each delete is guarded.
//
//   node scripts/_country-detection-live.cjs banner <base>        Step 5.1 — the strip's rules (simulated IP + emulated time zone)
//   node scripts/_country-detection-live.cjs cache <base>         Step 5.2 — one browser, two contexts in different countries, same page
//   node scripts/_country-detection-live.cjs layout <base>        Step 5.5 — /uk at 390 and 1280, with and without the strip
//   node scripts/_country-detection-live.cjs fixes <base>         country-detection-fixes (docs/country-detection-fixes-report.md §5): item 134
//        (/nc FR IP + Pacific/Noumea → no strip; /nc FR IP + Europe/Paris → still "En France ?"), /fr FR IP + Pacific/Noumea unchanged,
//        and item 139 (the map is in the <head> once as self.__hgz, the strip carries no data-z / data-hz)
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_country-detection-live.cjs demo <base>
//        Step 5.3 + 5.4 — two sample-menu demo builds through the upload pop-up (/fr FR IP + Pacific/Noumea; /uk GB IP + Europe/Paris), the
//        country_signals rows they left, then the signup's pre-filled country on each demo (and GB IP + Europe/London on the UK one)
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_country-detection-live.cjs delete <id…> [--apply]
//        deletes the test demos named (dry run by default): demo- ids only, unclaimed, landing, built today — the sweep's own deletion
// <base> = the dev server on a HatchGrab host name, default http://hatchgrab.localhost:3000 (nip.io hosts are not allowed dev origins, so the page never hydrates there).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const REPO = path.resolve(__dirname, '..')
const [, , mode, ...args] = process.argv
const OUT = process.env.CD_OUT || '/tmp'
const isDemo = id => typeof id === 'string' && /^demo-[0-9a-z]{20,}$/.test(id)
const sleep = ms => new Promise(r => setTimeout(r, ms))
const show = (sql, params) => console.log(`\n  SQL: ${sql.replace(/\s+/g, ' ').trim()}${params ? `   -- params ${JSON.stringify(params)}` : ''}`)

async function withBrowser(fn) {
  const puppeteer = require(path.join(REPO, 'node_modules/puppeteer'))
  const browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox'] })
  try { return await fn(browser) } finally { await browser.close() }
}
async function visitor(browser, { ip, tz, width = 1280, height = 900, shiftDays = 0 }) {
  const ctx = await browser.createBrowserContext()
  const p = await ctx.newPage()
  await p.setViewport({ width, height })
  if (ip) await p.setExtraHTTPHeaders({ 'x-vercel-ip-country': ip })
  if (tz) await p.emulateTimezone(tz)
  if (shiftDays) await p.evaluateOnNewDocument(off => {
    const D = Date
    window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + off])) } static now() { return D.now() + off } }
  }, shiftDays * 864e5)
  const beacons = []
  p.on('request', r => { if (r.url().includes('/api/location-banner')) beacons.push(r.postData()) })
  return { ctx, p, beacons }
}
const bar = p => p.evaluate(() => {
  const b = document.querySelector('[data-hg-locbar]')
  if (!b) return { present: false, shown: false }
  const r = b.getBoundingClientRect()
  return { present: true, shown: getComputedStyle(b).display !== 'none', height: Math.round(r.height), text: b.querySelector('[data-hg-locbar-text]')?.textContent || '',
    href: b.querySelector('[data-hg-locbar-link]')?.getAttribute('href') || '' }
})
const cookiesOf = async p => Object.fromEntries((await p.cookies()).map(c => [c.name, { value: c.value, session: c.session, expires: c.expires }]))
const go = (p, url) => p.goto(url, { waitUntil: 'networkidle2', timeout: 240000 })

// ── banner (5.1) ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function banner(base) {
  const out = []
  const log = (label, v) => { out.push({ label, ...v }); console.log(label, JSON.stringify(v)) }
  await withBrowser(async browser => {
    // 1. /fr, FR IP, Pacific/Noumea → "In New Caledonia?" (in the page's language) → click → /nc, hg_country=NC, no strip after
    {
      const { ctx, p, beacons } = await visitor(browser, { ip: 'FR', tz: 'Pacific/Noumea' })
      await go(p, base + '/fr')
      const before = await bar(p); const c0 = await cookiesOf(p)
      await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle2', timeout: 240000 }), p.click('[data-hg-locbar-link]')])
      const after = await bar(p); const c1 = await cookiesOf(p); const landedOn = p.url().replace(base, '')
      await go(p, base + '/fr'); const backOnFr = await bar(p)
      log('1 /fr FR+Noumea', { before, hgIpcBefore: c0.hg_ipc ?? null, url: landedOn, hg_country: c1.hg_country ?? null, afterOnNc: after, laterOnFr: backOnFr, beacons })
      await ctx.close()
    }
    // 2. /fr, FR IP, Europe/Paris → none
    for (const [label, at, ip, tz] of [['2 /fr FR+Paris', '/fr', 'FR', 'Europe/Paris'], ['3 /uk GB+Paris (1 hour)', '/uk', 'GB', 'Europe/Paris'], ['4 /uk GB+London', '/uk', 'GB', 'Europe/London']]) {
      const { ctx, p, beacons } = await visitor(browser, { ip, tz })
      await go(p, base + at)
      log(label, { bar: await bar(p), cookies: Object.keys(await cookiesOf(p)), beacons })
      await ctx.close()
    }
    // 5. close → gone on reload, hg_country never set; the clock 91 days on → back
    {
      const { ctx, p } = await visitor(browser, { ip: 'FR', tz: 'Pacific/Noumea' })
      await go(p, base + '/fr')
      const shown = await bar(p)
      await p.click('[data-hg-locbar-close]'); await sleep(300)
      const afterClose = await bar(p); const ck = await cookiesOf(p)
      await go(p, base + '/fr'); const afterReload = await bar(p)
      const days = ck.hg_locbar ? Math.round((ck.hg_locbar.expires * 1000 - Date.now()) / 864e5) : null
      // the same browser context (same cookies), its clock 91 days on
      const p2 = await ctx.newPage(); await p2.setViewport({ width: 1280, height: 900 })
      await p2.setExtraHTTPHeaders({ 'x-vercel-ip-country': 'FR' }); await p2.emulateTimezone('Pacific/Noumea')
      await p2.evaluateOnNewDocument(off => { const D = Date; window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + off])) } static now() { return D.now() + off } } }, 91 * 864e5)
      await go(p2, base + '/fr'); const after91 = await bar(p2)
      const p3 = await ctx.newPage(); await p3.setViewport({ width: 1280, height: 900 })
      await p3.setExtraHTTPHeaders({ 'x-vercel-ip-country': 'FR' }); await p3.emulateTimezone('Pacific/Noumea')
      await p3.evaluateOnNewDocument(off => { const D = Date; window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + off])) } static now() { return D.now() + off } } }, 89 * 864e5)
      await go(p3, base + '/fr'); const after89 = await bar(p3)
      log('5 close', { shown, afterClose, hg_locbar: ck.hg_locbar?.value ?? null, hgLocbarDaysLeft: days, hg_country: ck.hg_country ?? null, afterReload, after89, after91 })
      await ctx.close()
    }
    // 6. rule c still works: /uk with an FR IP (any zone) → "In France?"; and the IP-country cookie is a session cookie
    {
      const { ctx, p, beacons } = await visitor(browser, { ip: 'FR', tz: 'Europe/London' })
      await go(p, base + '/uk')
      const ck = await cookiesOf(p)
      log('6 /uk FR IP (rule c)', { bar: await bar(p), hg_ipc: ck.hg_ipc ?? null, beacons })
      await ctx.close()
    }
  })
  fs.writeFileSync(path.join(OUT, 'cd-banner.json'), JSON.stringify(out, null, 1))
}

// ── fixes (country-detection-fixes) ───────────────────────────────────────────────────────────────────────────────────────────────
async function fixes(base) {
  const out = []
  const log = (label, v) => { out.push({ label, ...v }); console.log(label, JSON.stringify(v)) }
  const where = p => p.evaluate(() => {
    const b = document.querySelector('[data-hg-locbar]'), z = typeof self.__hgz === 'string' ? self.__hgz : null
    const sc = [...document.querySelectorAll('script')].filter(x => x.textContent.startsWith('self.__hgz='))
    return { mapChars: z ? z.length : null, mapScripts: sc.length, mapInHead: sc.length === 1 && sc[0].parentElement === document.head,
      stripHasDataZ: !!b && (b.hasAttribute('data-z') || b.hasAttribute('data-hz')) }
  })
  await withBrowser(async browser => {
    for (const [label, at, ip, tz] of [
      ['134 /nc FR IP + Pacific/Noumea (expect none)', '/nc', 'FR', 'Pacific/Noumea'],
      ['134 guard /nc FR IP + Europe/Paris (expect rule c, "France")', '/nc', 'FR', 'Europe/Paris'],
      ['unchanged /fr FR IP + Pacific/Noumea (expect rule d, Nouvelle-Calédonie)', '/fr', 'FR', 'Pacific/Noumea'],
      ['unchanged /uk FR IP + Europe/London (expect rule c, France)', '/uk', 'FR', 'Europe/London'],
    ]) {
      const { ctx, p, beacons } = await visitor(browser, { ip, tz })
      const errors = []; p.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 160)) }); p.on('pageerror', e => errors.push(String(e).slice(0, 160)))
      await go(p, base + at); await sleep(500)
      const ck = await cookiesOf(p)
      log(label, { bar: await bar(p), hg_ipc: ck.hg_ipc ? { value: ck.hg_ipc.value, session: ck.hg_ipc.session } : null, map: await where(p), beacons, errors })
      await ctx.close()
    }
  })
  fs.writeFileSync(path.join(OUT, 'cdf-banner.json'), JSON.stringify(out, null, 1))
}

// ── cache (5.2) ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function cache(base) {
  const out = {}
  await withBrowser(async browser => {
    const A = await visitor(browser, { ip: 'FR', tz: 'Europe/Paris' })
    const B = await visitor(browser, { ip: 'NC', tz: 'Pacific/Noumea' })
    const C = await visitor(browser, { ip: 'GB', tz: 'Europe/London' })
    const html = {}
    for (const [k, v] of Object.entries({ A, B, C })) {
      v.p.on('response', async r => { if (r.url() === base + '/uk' && r.request().resourceType() === 'document') { try { html[k] = { text: await r.text(), headers: r.headers() } } catch { /* body gone */ } } })
    }
    // interleaved, so a shared cache would show itself: A, B, C, then A and B again
    for (const k of ['A', 'B', 'C', 'A', 'B']) {
      const v = { A, B, C }[k]
      await go(v.p, base + '/uk')
      out[`${k}${out[`${k}1`] ? 2 : 1}`] = { bar: await bar(v.p), cookies: Object.keys(await cookiesOf(v.p)) }
    }
    // the dev server writes one random id per response (self.__next_r — dev only); with it masked, the HTML must be the same bytes
    const norm = t => t.replace(/self\.__next_r="[^"]*"/, 'self.__next_r="…"')
    out.md5 = Object.fromEntries(Object.entries(html).map(([k, v]) => [k, crypto.createHash('md5').update(norm(v.text)).digest('hex')]))
    out.headers = Object.fromEntries(Object.entries(html).map(([k, v]) => [k, { 'set-cookie': v.headers['set-cookie'] ?? null, 'cache-control': v.headers['cache-control'] ?? null, vary: v.headers.vary ?? null }]))
    for (const v of [A, B, C]) await v.ctx.close()
  })
  console.log(JSON.stringify(out, null, 1))
  fs.writeFileSync(path.join(OUT, 'cd-cache.json'), JSON.stringify(out, null, 1))
}

// ── layout (5.5) ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function layout(base) {
  const out = []
  await withBrowser(async browser => {
    for (const width of [390, 1280]) {
      for (const ip of ['FR', 'GB']) {
        const { ctx, p } = await visitor(browser, { ip, tz: 'Europe/London', width, height: width === 390 ? 844 : 900 })
        await p.evaluateOnNewDocument(() => {
          window.__cls = 0
          try { new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) } catch { /* none */ }
        })
        await go(p, base + '/uk')
        await sleep(1500)
        const m = await p.evaluate(() => {
          const b = document.querySelector('[data-hg-locbar]'), h = document.querySelector('[data-landing-header]')
          const br = b.getBoundingClientRect(), hr = h ? h.getBoundingClientRect() : null
          const shown = getComputedStyle(b).display !== 'none'
          const hit = sel => { const el = b.querySelector(sel); if (!el || !shown) return null; const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === el || el.contains(t)) }
          return { shown, bar: shown ? { top: Math.round(br.top), height: Math.round(br.height) } : null, headerTop: hr ? Math.round(hr.top) : null,
            overlap: shown && hr ? br.bottom > hr.top + 0.5 : false, linkReachable: hit('[data-hg-locbar-link]'), closeReachable: hit('[data-hg-locbar-close]'),
            docWidth: document.documentElement.scrollWidth, viewport: innerWidth, cls: Math.round(window.__cls * 1000) / 1000 }
        })
        await p.evaluate(() => window.scrollTo({ top: 900, behavior: 'instant' })); await sleep(800)
        m.headerTopAfterScroll = await p.evaluate(() => Math.round(document.querySelector('[data-landing-header]')?.getBoundingClientRect().top ?? -1))
        m.clsAfterScroll = await p.evaluate(() => Math.round(window.__cls * 1000) / 1000)
        await p.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await sleep(800)
        const shot = path.join(OUT, `cd-layout-${width}-${ip === 'FR' ? 'with' : 'without'}.png`)
        await p.screenshot({ path: shot })
        out.push({ width, strip: ip === 'FR' ? 'with (FR IP)' : 'without (GB IP)', ...m, shot })
        console.log(JSON.stringify(out[out.length - 1]))
        await ctx.close()
      }
    }
  })
  fs.writeFileSync(path.join(OUT, 'cd-layout.json'), JSON.stringify(out, null, 1))
}

// ── demo (5.3 + 5.4) ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function withDb(fn) {
  const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { return await fn(c) } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.end() }
}

async function buildSample(browser, base, at, ip, tz) {
  const { ctx, p } = await visitor(browser, { ip, tz })
  let tzSent = null
  p.on('request', r => { if (r.url().endsWith('/api/demo') && r.method() === 'POST') tzSent = (r.postData() || '').match(/name="timezone"\r\n\r\n([^\r]+)/)?.[1] ?? null })
  await go(p, base + at)
  await p.evaluate(() => { const b = [...document.querySelectorAll('[data-landing-header] [class*="tryFree"]')].find(e => e.getBoundingClientRect().height > 0); b.click() })
  await p.waitForSelector('[data-upload-sample] button', { timeout: 30000 })
  await p.click('[data-upload-sample] button')
  const outcome = await Promise.race([
    p.waitForNavigation({ timeout: 240000 }).then(() => 'navigated'),
    p.waitForSelector('[data-upload-ready]', { timeout: 240000 }).then(() => 'ready'),
  ])
  if (outcome === 'ready') await Promise.all([p.waitForNavigation({ timeout: 60000 }), p.click('[data-upload-open]')])
  const slug = decodeURIComponent((p.url().match(/\/try\/([^/?#]+)/) || [])[1] || '')
  await ctx.close()
  return { slug, tzSent }
}

async function signupGuess(browser, base, slug, ip, tz) {
  const { ctx, p } = await visitor(browser, { ip, tz })
  let countriesUrl = null
  // 🔴 nothing is emailed and no account is made: every request that could send a mail or create an account is aborted
  const blocked = []
  await p.setRequestInterception(true)
  p.on('request', r => {
    if (r.url().includes('/api/setup/countries')) countriesUrl = r.url().replace(base, '')
    if (/\/api\/(demo\/save-email|demo\/walkthrough|signup|auth\/|setup$|setup\?)/.test(r.url()) && r.method() === 'POST') { blocked.push(r.url().replace(base, '')); return r.abort() }
    return r.continue()
  })
  await go(p, `${base}/trucks/${encodeURIComponent(slug)}/order?start=1`)
  let via = 'wizard', prefilled = null
  try {
    await p.waitForSelector('input[type=email]', { timeout: 20000 })
    await p.type('input[type=email]', 'country-detection-test@example.com')
    // the landing view's "enter the wizard" button: the solid orange one beside the underlined "Just email me a link" (never that one)
    const clicked = await p.evaluate(() => {
      const link = [...document.querySelectorAll('button.underline')].find(x => x.offsetParent)
      const b = link && [...link.parentElement.querySelectorAll('button')].find(x => x !== link && x.className.includes('bg-orange-600') && !x.disabled)
      if (b) b.click(); return !!b
    })
    if (!clicked) throw new Error('no wizard button')
    await p.waitForSelector('#base-country', { timeout: 20000 })
    await sleep(800)
    prefilled = await p.$eval('#base-country', el => el.value)
  } catch {
    // the wizard is not offered here (public signup off and not an admin): ask the countries route exactly as the hook does
    via = 'route (as the hook asks)'
    const demoCountry = await withDb(async c => (await c.query('select t.country from public.trucks t where t.slug = $1 and t.id like \'demo-%\'', [slug])).rows[0]?.country)
    const r = await p.evaluate(async page => { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; const u = `/api/setup/countries?tz=${encodeURIComponent(tz)}&page=${page}`; const d = await (await fetch(u)).json(); return { u, guess: d.guess, pageCountry: d.pageCountry } }, demoCountry)
    countriesUrl = r.u; prefilled = r.guess?.code ?? null
  }
  await ctx.close()
  return { via, countriesUrl, prefilled, blocked }
}

async function demo(base) {
  const out = {}
  await withBrowser(async browser => {
    out.fr = await buildSample(browser, base, '/fr', 'FR', 'Pacific/Noumea'); console.log('built /fr', JSON.stringify(out.fr))
    out.uk = await buildSample(browser, base, '/uk', 'GB', 'Europe/Paris'); console.log('built /uk', JSON.stringify(out.uk))
  })
  const slugs = [out.fr.slug, out.uk.slug].filter(Boolean)
  await withDb(async c => {
    const sql = `select t.id, t.slug, t.country, g.kind, g.page_country, g.ip_country, g.chosen_country, g.device_timezone, g.timezone_country,
        g.accept_language, g.guessed_country, g.country_used, g.changed_country, g.demo_id
      from public.trucks t left join public.country_signals g on g.truck_id = t.id where t.slug = any($1) and t.id like 'demo-%' order by g.created_at`
    show(sql, slugs)
    out.rows = (await c.query(sql, [slugs])).rows
    console.log(JSON.stringify(out.rows, null, 1))
  })
  await withBrowser(async browser => {
    if (out.fr.slug) out.signupFr = await signupGuess(browser, base, out.fr.slug, 'FR', 'Pacific/Noumea')
    if (out.uk.slug) out.signupUkParis = await signupGuess(browser, base, out.uk.slug, 'GB', 'Europe/Paris')
    if (out.uk.slug) out.signupUkLondon = await signupGuess(browser, base, out.uk.slug, 'GB', 'Europe/London')
  })
  console.log(JSON.stringify({ signupFr: out.signupFr, signupUkParis: out.signupUkParis, signupUkLondon: out.signupUkLondon }, null, 1))
  fs.writeFileSync(path.join(OUT, 'cd-demo.json'), JSON.stringify(out, null, 1))
}

// ── delete ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function del(ids, apply) {
  if (!ids.length || !ids.every(isDemo)) throw new Error('only demo- ids')
  const guard = `select s.truck_id, t.name, t.country, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing,
      (select count(*) from public.country_signals g where g.truck_id = s.truck_id)::int as signals,
      (select count(*) from public.demo_events e where e.demo_id = s.truck_id)::int as events
    from public.demo_sessions s join public.trucks t on t.id = s.truck_id where s.truck_id = any($1) and s.truck_id like 'demo-%' order by s.created_at`
  const rows = await withDb(async c => { show(guard, ids); return (await c.query(guard, [ids])).rows })
  console.log(JSON.stringify(rows, null, 1))
  const today = new Date().toISOString().slice(0, 10)
  const ok = rows.length === ids.length && rows.every(r => r.unclaimed && r.landing && new Date(r.created_at).toISOString().slice(0, 10) === today)
  if (!ok) throw new Error('guard failed — nothing deleted')
  if (!apply) { console.log('dry run: nothing deleted (add --apply)'); return }
  // the sweep's own deletion: the demo's menu files, then the truck and everything hanging off it (country_signals cascades)
  require('./_harness-tmp.cjs')
  const kit = require('./_render-kit.cjs')({ cacheTag: 'country-detection-delete' })
  const L = await kit.bundle('country-detection-delete', "export { deleteDemoMenuFiles } from '@/lib/demo-menu-files'\nexport { deleteTruckCascade } from '@/lib/delete-truck'")
  const { createClient } = require(path.join(REPO, 'node_modules/@supabase/supabase-js'))
  const supabase = createClient(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
  for (const id of ids) { await L.deleteDemoMenuFiles(supabase, id); await L.deleteTruckCascade(supabase, id); console.log('deleted', id) }
  await withDb(async c => {
    const ev = `delete from public.demo_events where demo_id = any($1) and demo_id like 'demo-%'`
    show(ev, ids); console.log('demo_events deleted:', (await c.query(ev, [ids])).rowCount)
    const v = `select (select count(*) from public.trucks where id = any($1))::int as trucks, (select count(*) from public.demo_sessions where truck_id = any($1))::int as sessions,
        (select count(*) from public.country_signals where truck_id = any($1))::int as signals, (select count(*) from public.demo_events where demo_id = any($1))::int as events,
        (select count(*) from storage.objects where bucket_id = 'demo-menus' and split_part(name, '/', 1) = any($1))::int as files`
    show(v, ids); console.log(JSON.stringify((await c.query(v, [ids])).rows[0]))
  })
}

;(async () => {
  const base = args[0] || 'http://hatchgrab.localhost:3000' // **.localhost is an allowed dev origin, so the page hydrates (nip.io does not)
  if (mode === 'banner') return banner(base)
  if (mode === 'cache') return cache(base)
  if (mode === 'layout') return layout(base)
  if (mode === 'fixes') return fixes(base)
  if (mode === 'demo') return demo(base)
  if (mode === 'delete') return del(args.filter(a => a !== '--apply'), args.includes('--apply'))
  console.error('usage: banner | cache | layout | demo <base> | delete <id…> [--apply]'); process.exit(2)
})().catch(e => { console.error(e); process.exit(1) })
