#!/usr/bin/env node
// scripts/_repeat-events-live.cjs — repeat-events (22 December 2026, docs/repeat-events-build-report.md): REGULAR PITCHES, live, on
// Pizza Kitchen (test-truck, two vans) ONLY. 🔴 It refuses any other truck, and checks at the end that Pizzeria Gusto is unchanged.
//
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_repeat-events-live.cjs          (the project's live-test command, as
//   scripts/_deals-1-live.cjs; nothing here prints an environment value)
//
// HOW IT WRITES: only through the app's own route handlers, run IN-PROCESS against the real database (the current source):
//   • /api/manage POST: `resolveTruckAccess(req, truck)` is replaced in the bundled copy by "owner, for test-truck only; refused for any
//     other truck" (test-truck's owner is an account this script does not sign in as). Everything else runs as written.
//   • /api/events/action (cancel), /api/orders/submit (a pre-order on a future pitch date), /api/slots, /api/discovery/events and
//     /api/cron/regular-pitches: unchanged.
//   • topUpPitch (lib/regular-pitches/server.ts) is also called directly with a later "today", to show a top-up two weeks on.
// NOTHING LEAVES THE MACHINE BUT DATABASE CALLS: `fetch` reaches only the Supabase project; anything else (Brevo email, push) is answered
// here and recorded, never sent. The database is otherwise only READ (BEGIN READ ONLY) to check what was stored.
// Every pitch it makes is named "RP …"; at the end every one is stopped (its future dates without orders removed); the dates that have
// this run's test orders are cancelled through the app (their orders cancelled, the emails captured, never sent).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const TRUCK = 'test-truck'
const OUT = path.join(REPO, 'docs/repeat-events')
fs.mkdirSync(OUT, { recursive: true })
process.env.NODE_ENV = 'production'
const KEEP = process.env.KEEP === '1'   // KEEP=1: leave the pitches in place (for the screens), clean up on a later run without it

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1400)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { console.log('  · ' + s); log.push('  · ' + s) }

async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}

const outbound = []
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url)
  const supa = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || 'http://127.0.0.1:9')
  if (url.host === supa.host) return realFetch(input, init)
  outbound.push({ host: url.host, path: url.pathname })
  if (url.host === 'api.brevo.com') return new Response(JSON.stringify({ messageId: `<repeat-events-captured-${outbound.length}>` }), { status: 201, headers: { 'content-type': 'application/json' } })
  return new Response(JSON.stringify({ error: 'blocked by scripts/_repeat-events-live.cjs' }), { status: 503, headers: { 'content-type': 'application/json' } })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/repeat-events/live-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: [
      "export { POST as managePOST } from '@/app/api/manage/route'",
      "export { POST as eventActionPOST } from '@/app/api/events/action/route'",
      "export { POST as submitPOST } from '@/app/api/orders/submit/route'",
      "export { GET as slotsGET } from '@/app/api/slots/[truckId]/route'",
      "export { GET as discoveryGET } from '@/app/api/discovery/events/route'",
      "export { GET as cronGET } from '@/app/api/cron/regular-pitches/route'",
      "export { topUpPitch, readPitch } from '@/lib/regular-pitches/server'",
      "export { pitchDates, addDays, isoWeekday } from '@/lib/regular-pitches/dates'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'repeat-events', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        const n = src.split('await resolveTruckAccess(req, truck)').length - 1
        if (n !== 2) throw new Error(`expected the GET and POST access lines in app/api/manage/route.ts, found ${n}`)
        return { contents: src.split('await resolveTruckAccess(req, truck)').join(GRANT), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}

/** The discovery route as committed (HEAD), for the Q2 = A comparison. */
async function headDiscovery() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const { execFileSync } = require('child_process')
  const dir = path.join(REPO, 'node_modules/.cache/repeat-events')
  const src = path.join(REPO, 'app/api/discovery/events/_head_route.ts')
  fs.writeFileSync(src, execFileSync('git', ['show', 'HEAD:app/api/discovery/events/route.ts'], { cwd: REPO }))
  const out = path.join(dir, 'head-discovery.cjs')
  try {
    await esbuild.build({ entryPoints: [src], bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', loader: { '.json': 'json' },
      plugins: [{ name: 'so', setup(b) {
        b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
        b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
        b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      } }] })
  } finally { fs.rmSync(src, { force: true }) }
  return require(out).GET
}

const london = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
const ORPHAN_STOCK = "select ((select count(*) from event_item_stock s where not exists (select 1 from truck_events e where e.id = s.event_id)) + (select count(*) from event_category_stock s where not exists (select 1 from truck_events e where e.id = s.event_id)))::int n"
const GUSTO_SQL = `select 'events' k, count(*) n, md5(string_agg(md5((to_jsonb(e) - 'regular_pitch_id' - 'changed_for_date' - 'website_time')::text), '' order by e.id)) h,
    count(*) filter (where e.regular_pitch_id is not null or e.changed_for_date or e.website_time is not null) touched
  from truck_events e where truck_id = 'pizzeria-gusto'
  union all select 'orders', count(*), md5(string_agg(md5(o::text), '' order by o.id)), 0 from orders o where truck_id = 'pizzeria-gusto'
  union all select 'pitches', count(*), '', 0 from regular_pitches where truck_id = 'pizzeria-gusto'`

;(async () => {
  const [truck] = await ro('select id, slug, dashboard_token, timezone from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const token = truck.dashboard_token
  const gustoBefore = await ro(GUSTO_SQL)
  const orphansBefore = (await ro(ORPHAN_STOCK))[0].n
  note(`Pizzeria Gusto before: ${gustoBefore.map(r => `${r.k} ${r.n} ${r.h}`).join(' · ')}`)
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const quiet = console.log; const qwarn = console.warn
  const call = async (fn, url, body, ctx, headers = {}) => {
    const req = new NextRequest(url, body === undefined ? { headers: { 'x-forwarded-for': '127.0.0.1', ...headers } } : { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'x-forwarded-for': '127.0.0.1', 'user-agent': 'repeat-events-live', ...headers } })
    console.log = () => {}; console.warn = () => {}
    try { const res = await fn(req, ctx); let j = null; try { j = await res.json() } catch { j = null } return { status: res.status, body: j } }
    finally { console.log = quiet; console.warn = qwarn }
  }
  const manage = (action, extra = {}) => call(A.managePOST, 'http://localhost:3000/api/manage', { token, action, ...extra })
  // TWO VANS: test-truck has one active van (its "Van2" was removed). A second is added through Manage (add_van) for the run and
  // removed again at the end (delete_van — Manage's own soft delete), unless KEEP=1.
  const activeVans = () => ro('select id, name from truck_vans where truck_id = $1 and active is not false order by created_at, name', [TRUCK])
  let vans = await activeVans(); let addedVan = null
  if (vans.length < 2) {
    const av = await manage('add_van', { name: 'Van 2 (repeat-events test)' })
    if (av.status !== 200) throw new Error(`could not add a second van: ${av.status}`)
    addedVan = av.body?.van?.id; vans = await activeVans()
    note(`added "Van 2 (repeat-events test)" through Manage for the run`)
  }
  const [V1, V2] = vans
  const eventAction = (action, eventId, payload = {}) => call(A.eventActionPOST, 'http://localhost:3000/api/events/action', { token, action, eventId, payload })
  const datesOf = async pitchId => ro("select id, event_date::text d, start_time::text s, end_time::text e, status, van_id, changed_for_date, notes, source, venue_name from truck_events where regular_pitch_id = $1 order by event_date", [pitchId])
  const live = rows => rows.filter(r => r.status !== 'cancelled')
  const pitchRow = async id => (await ro('select *, first_date::text fd, end_date::text ed, generated_until::text gu, skip_dates::text[] sk from regular_pitches where id = $1', [id]))[0]
  const today = london()
  const D = n => A.addDays(today, n)
  const nextWd = (from, wd) => { let d = from; while (A.isoWeekday(d) !== wd) d = A.addDays(d, 1); return d }
  const made = []   // pitch ids this run made
  const PLACE = { town: 'Ridgewell', postcode: 'CO9 4PT', address: '' }
  const base = (o) => ({ ...PLACE, start_time: '17:00', end_time: '20:30', repeat_kind: 'weekly', interval_weeks: 1, notes: 'RP test notes', ...o })

  // Leftovers of an earlier run (named "RP …"): stopped first, so a re-run starts clean.
  const old = await ro("select id from regular_pitches where truck_id = $1 and venue_name like 'RP %' and (end_date is null or end_date >= $2::date)", [TRUCK, today])
  for (const o of old) await manage('stop_pitch', { pitch_id: o.id, last_date: today })
  if (old.length) note(`stopped ${old.length} pitch(es) left by an earlier run`)
  // …and their dates still live after that (a date with orders stays when a pitch stops), plus earlier one-off "RP …" events:
  // cancelled through the app, as the clean-up at the end does.
  const oldDates = await ro("select id from truck_events where truck_id = $1 and venue_name like 'RP %' and status <> 'cancelled' and event_date > $2::date", [TRUCK, today])
  for (const r of oldDates) await eventAction('cancel', r.id, { cancellationReason: 'repeat-events test clean-up' })
  if (oldDates.length) note(`cancelled ${oldDates.length} "RP" date(s) left by an earlier run`)

  // ══ 1 · THE DATES ══════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('1 · weekly, every 2 weeks, monthly 1st and last — with and without an end date, with skipped dates')
  const tue = nextWd(D(3), 2)
  const wEnd = A.addDays(tue, 6 * 7 + 2)   // the 7th Thursday
  const wSkip = A.addDays(tue, 7)          // the second Tuesday
  const p1 = await manage('create_pitch', base({ venue_name: 'RP Weekly Green', van_id: V1.id, first_date: tue, days: [2, 4], end_date: wEnd, skip_dates: [wSkip] }))
  t('every week, Tue and Thu, until a date, one date skipped: created', p1.status === 200 && p1.body?.pitch?.id, p1)
  const P1 = p1.body?.pitch?.id; if (P1) made.push(P1)
  const want1 = A.pitchDates({ first_date: tue, repeat_kind: 'weekly', interval_weeks: 1, days: [2, 4], monthly_nth: null, monthly_weekday: null, end_date: wEnd, skip_dates: [wSkip] }, today, wEnd)
  const d1 = await datesOf(P1)
  t(`…${want1.length} dates made, one per date, the skipped Tuesday left out, each an ordinary confirmed event (source 'pitch', van 1, 17:00–20:30)`,
    d1.length === want1.length && p1.body?.made === want1.length && d1.map(r => r.d).join() === want1.join() && !d1.some(r => r.d === wSkip)
    && d1.every(r => r.status === 'confirmed' && r.source === 'pitch' && r.van_id === V1.id && r.s === '17:00:00' && r.e === '20:30:00' && r.notes === 'RP test notes'), { got: d1.map(r => r.d), want: want1 })

  const p2 = await manage('create_pitch', base({ venue_name: 'RP Fortnightly Market', van_id: V2.id, first_date: D(4), days: [A.isoWeekday(D(4))], interval_weeks: 2, start_time: '11:00', end_time: '14:00' }))
  const P2 = p2.body?.pitch?.id; if (P2) made.push(P2)
  const d2 = await datesOf(P2); const r2 = P2 ? await pitchRow(P2) : null
  t('every 2 weeks, no end date: dates every 14 days up to 12 weeks ahead, generated_until = today + 84',
    p2.status === 200 && d2.length >= 6 && d2.every((r, i) => i === 0 || A.addDays(d2[i - 1].d, 14) === r.d) && d2[d2.length - 1].d <= D(84) && r2?.gu === D(84) && r2?.ed === null, { status: p2.status, body: p2.body?.error, dates: d2.map(r => r.d), gu: r2?.gu })

  const sat1 = (() => { let d = D(1); while (!(A.isoWeekday(d) === 6 && Number(d.slice(8)) <= 7)) d = A.addDays(d, 1); return d })()
  const p3 = await manage('create_pitch', base({ venue_name: 'RP Monthly First Saturday', van_id: V1.id, first_date: sat1, repeat_kind: 'monthly', days: [], monthly_nth: 1, monthly_weekday: 6, end_date: A.addDays(sat1, 150), start_time: '09:00', end_time: '12:00' }))
  const P3 = p3.body?.pitch?.id; if (P3) made.push(P3)
  const d3 = await datesOf(P3)
  t('monthly, the 1st Saturday, until a date: one date a month, each the first Saturday', p3.status === 200 && d3.length >= 4 && d3.every(r => A.isoWeekday(r.d) === 6 && Number(r.d.slice(8)) <= 7) && new Set(d3.map(r => r.d.slice(0, 7))).size === d3.length, { status: p3.status, err: p3.body?.error, dates: d3.map(r => r.d) })

  const lastFri = (() => { let d = D(1); while (!(A.isoWeekday(d) === 5 && A.addDays(d, 7).slice(5, 7) !== d.slice(5, 7))) d = A.addDays(d, 1); return d })()
  const p4 = await manage('create_pitch', base({ venue_name: 'RP Monthly Last Friday', van_id: V2.id, first_date: lastFri, repeat_kind: 'monthly', days: [], monthly_nth: -1, monthly_weekday: 5, start_time: '18:00', end_time: '21:00' }))
  const P4 = p4.body?.pitch?.id; if (P4) made.push(P4)
  const d4 = await datesOf(P4)
  t('monthly, the last Friday, no end date: each date the last Friday of its month, none past 12 weeks', p4.status === 200 && d4.length >= 2 && d4.every(r => A.isoWeekday(r.d) === 5 && A.addDays(r.d, 7).slice(5, 7) !== r.d.slice(5, 7) && r.d <= D(84)), { status: p4.status, err: p4.body?.error, dates: d4.map(r => r.d) })

  const past = await manage('create_pitch', base({ venue_name: 'RP Past', van_id: V1.id, first_date: D(-7), days: [A.isoWeekday(D(-7))] }))
  t('a first date in the past is refused (no past dates are made)', past.status === 400 && past.body?.code === 'pitch_past_date', past)

  // ══ 2 · CLOCK CHANGE, ACROSS MIDNIGHT ═════════════════════════════════════════════════════════════════════════════════════
  head('2 · a Saturday 22:00–01:00 pitch across the UK clock change (Sun 28 Mar 2027)')
  if (today < '2027-03-20') {
    const pc = await manage('create_pitch', base({ venue_name: 'RP Late Night', van_id: V2.id, first_date: '2027-03-20', days: [6], end_date: '2027-04-03', start_time: '22:00', end_time: '01:00' }))
    const PC = pc.body?.pitch?.id; if (PC) made.push(PC)
    const dc = await datesOf(PC)
    t('20 Mar, 27 Mar (the clocks go forward that night), 3 Apr — each 22:00–01:00 wall clock, no date moved', pc.status === 200 && dc.map(r => `${r.d} ${r.s}-${r.e}`).join() === '2027-03-20 22:00:00-01:00:00,2027-03-27 22:00:00-01:00:00,2027-04-03 22:00:00-01:00:00', { status: pc.status, err: pc.body?.error, dates: dc.map(r => `${r.d} ${r.s}-${r.e}`) })
    const clash = await manage('create_pitch', base({ venue_name: 'RP After Midnight', van_id: V2.id, first_date: '2027-03-28', days: [7], end_date: '2027-03-28', start_time: '00:30', end_time: '02:00' }))
    t('the same van at 00:30 on Sunday 28 Mar clashes with the Saturday-night date (one timeline across midnight and the change)', clash.status === 409 && /van_clash/.test(clash.body?.code || '') && (clash.body?.clash_dates || []).join() === '2027-03-28', clash)
  } else note('skipped: today is past 20 Mar 2027')

  // ══ 3 · THE CLASH CHECK (Q1 = B) ═════════════════════════════════════════════════════════════════════════════════════════
  head('3 · the same-van clash — blocked everywhere in Manage, never across two vans')
  const c1 = await manage('create_pitch', base({ venue_name: 'RP Clashing', van_id: V1.id, first_date: tue, days: [2], end_date: A.addDays(tue, 21), start_time: '19:00', end_time: '22:00' }))
  t(`a regular pitch on van 1 over "RP Weekly Green"'s Tuesdays is refused, naming the van and the date, with the clashing dates`, c1.status === 409 && c1.body?.code === 'van_clash_more' && String(c1.body?.error || '').includes(V1.name) && (c1.body?.clash_dates || []).length === 3, c1.body)
  note(`the sentence: "${c1.body?.error}"`)
  const c1skip = await manage('create_pitch', base({ venue_name: 'RP Clashing', van_id: V1.id, first_date: tue, days: [2], end_date: A.addDays(tue, 21), start_time: '19:00', end_time: '22:00', skip_dates: c1.body?.clash_dates || [] }))
  const PS = c1skip.body?.pitch?.id; if (PS) made.push(PS)
  t('…with those dates skipped ("Skip these dates" on the screen), it is made: one date, the Tuesday "RP Weekly Green" skips', c1skip.status === 200 && c1skip.body?.made === 1 && (await datesOf(PS)).map(r => r.d).join() === wSkip, c1skip.body)
  const c2 = await manage('create_pitch', base({ venue_name: 'RP Other Van Same Place', van_id: V2.id, first_date: tue, days: [2], end_date: A.addDays(tue, 14), start_time: '17:00', end_time: '20:30' }))
  const P5 = c2.body?.pitch?.id; if (P5) made.push(P5)
  t('the same place and times on van 2: allowed (two vans never clash)', c2.status === 200 && c2.body?.made === 3, c2.body)
  const ae = await manage('upsert_event', { venue_name: 'RP one-off', ...PLACE, event_date: tue, start_time: '20:00', end_time: '22:00', notes: '', van_id: V1.id })
  t('Add event / Copy / import (upsert_event, create) on van 1 over the first Tuesday: refused 409, no "anyway"', ae.status === 409 && /van_clash/.test(ae.body?.code || ''), ae.body)
  const backToBack = await manage('upsert_event', { venue_name: 'RP one-off back to back', ...PLACE, event_date: tue, start_time: '20:30', end_time: '22:00', notes: '', van_id: V1.id })
  t('…back to back (20:30 after 17:00–20:30) is fine', backToBack.status === 200 && backToBack.body?.event?.id, backToBack.body)
  const oneOffId = backToBack.body?.event?.id

  // ══ 4 · ONE DATE, OR THIS DATE AND FUTURE DATES ═══════════════════════════════════════════════════════════════════════════
  head('4 · editing one date vs future dates — with a date that has orders and a date changed on its own')
  const w = live(await datesOf(P1))
  const [w0, w1, w2, w3, w4] = w
  const evRow = async id => (await ro('select *, event_date::text event_date from truck_events where id = $1', [id]))[0]
  const editOf = (r, o) => ({ id: r.id, venue_name: r.venue_name, ...PLACE, event_date: r.event_date, start_time: String(r.start_time).slice(0, 5), end_time: String(r.end_time).slice(0, 5), notes: r.notes ?? '', van_id: r.van_id, ...o })
  // a) only this date
  const e2 = await evRow(w2.id)
  const only = await manage('upsert_event', { ...editOf(e2, { start_time: '18:00' }), pitch_scope: 'date' })
  const e2b = await evRow(w2.id)
  t('"Only this date": that date moves to 18:00 and is marked "Changed for this date"; no other date moves', only.status === 200 && String(e2b.start_time).startsWith('18:00') && e2b.changed_for_date === true
    && live(await datesOf(P1)).filter(r => r.id !== w2.id).every(r => r.s === '17:00:00'), only.body)
  // b) an order on w3 (a pre-order through the customer route)
  const [menuItem] = await ro("select name, price::float price from menu_items_db where truck_id = $1 and is_active and price > 0 order by sort_order nulls last, name limit 1", [TRUCK])
  const slots = await call(A.slotsGET, `http://localhost:3000/api/slots/${TRUCK}?event_id=${w3.id}`, undefined, { params: Promise.resolve({ truckId: TRUCK }) })
  const slot = (slots.body?.slots || []).filter(s => s.available !== false && !s.full).map(s => s.collection_time || s.time).filter(Boolean)[2] || null
  const order = await call(A.submitPOST, 'http://localhost:3000/api/orders/submit', { truckId: TRUCK, customerName: 'RP Test', customerEmail: 'repeat-events@example.test', customerPhone: null, slot, eventDate: w3.d, eventId: w3.id, items: [{ name: menuItem.name, quantity: 1, unit_price: menuItem.price, modifiers: [], cartKey: `${menuItem.name}-1` }], deals: [], discountCode: null, discountAmt: 0, subtotal: menuItem.price, total: menuItem.price, notes: null })
  let orderDate = null
  if (order.status === 200 || order.status === 201) { orderDate = w3; note(`a pre-order on ${w3.d} (${slot}) for ${menuItem.name}: ${order.body?.orderNumber ?? order.body?.order?.id ?? 'placed'}`) }
  else note(`the pre-order on ${w3.d} was refused (${order.status} ${order.body?.code ?? ''} ${String(order.body?.error ?? '').slice(0, 120)}) — the "with orders" checks below say so`)
  const ordersOn = async id => Number((await ro("select count(*)::int n from orders where event_id = $1 and status not in ('cancelled','rejected')", [id]))[0].n)
  t('a date of the pitch has an order (placed through /api/orders/submit, the customer route)', orderDate && await ordersOn(w3.id) === 1, order)
  // c) this date and future dates, from w1
  const e1 = await evRow(w1.id)
  const fut = await manage('upsert_event', { ...editOf(e1, { start_time: '17:30', end_time: '21:00' }), pitch_scope: 'future' })
  const after = live(await datesOf(P1))
  const n = fut.body?.event?.pitch_notice
  const movedOthers = after.filter(r => r.d > w1.d && r.id !== w2.id && r.id !== w3.id)
  t('"This date and future dates": this date and every later date without orders or its own change move to 17:30–21:00', fut.status === 200 && after.find(r => r.id === w1.id)?.s === '17:30:00' && movedOthers.length > 0 && movedOthers.every(r => r.s === '17:30:00' && r.e === '21:00:00'), { status: fut.status, err: fut.body?.error, after: after.map(r => `${r.d} ${r.s}`) })
  t('…the date changed on its own keeps 18:00; the date with an order keeps 17:00–20:30; the earlier date is untouched', after.find(r => r.id === w2.id)?.s === '18:00:00' && after.find(r => r.id === w3.id)?.s === '17:00:00' && after.find(r => r.id === w0.id)?.s === '17:00:00', after.map(r => `${r.d} ${r.s}`))
  t(`…the notice: ${n?.updated} dates updated, ${orderDate ? `"${w3.d} · 1 order"` : '(no order)'}, 1 kept its own changes`, n && n.updated === movedOthers.length && n.keptOwn === 1 && (!orderDate || (n.withOrders.length === 1 && n.withOrders[0].id === w3.id && n.withOrders[0].orders === 1)), n)
  const pr1 = await pitchRow(P1)
  t('…and the pitch itself now starts at 17:30 (new dates follow it)', String(pr1.start_time).startsWith('17:30') && String(pr1.end_time).startsWith('21:00'))
  // d) Edit future dates (the pill): the notes default — only dates that still have the old notes
  const custom = await manage('upsert_event', { ...editOf(await evRow(w4.id), { notes: 'my own note' }) })
  t('a date whose notes were changed on their own (notes alone never ask the question)', custom.status === 200)
  const up = await manage('update_pitch', { pitch_id: P1, notes: 'New pitch notes' })
  const af2 = live(await datesOf(P1))
  t('"Edit future dates" › notes: every later date that still had the pitch\'s old notes gets the new ones; the date with its own notes and the date with an order keep theirs',
    up.status === 200 && af2.find(r => r.id === w4.id)?.notes === 'my own note' && af2.find(r => r.id === w3.id)?.notes === 'RP test notes' && af2.filter(r => r.d > today && ![w3.id, w4.id, w2.id].includes(r.id)).every(r => r.notes === 'New pitch notes'), { status: up.status, notes: af2.map(r => `${r.d} ${r.notes}`) })
  const vanMove = await manage('update_pitch', { pitch_id: P1, van_id: V2.id })
  t('"Edit future dates" › van 2 over van 2\'s own pitch at the same times: refused, the clash sentence names van 2', vanMove.status === 409 && String(vanMove.body?.error || '').includes(V2.name), vanMove.body)

  // ══ 5 · CANCEL ONE DATE, ADD IT BACK ═════════════════════════════════════════════════════════════════════════════════════
  head('5 · cancel one date (it becomes a skipped date), then "Add this date back"')
  const w5 = after[5]
  const cancel = await eventAction('cancel', w5.id, { cancellationReason: 'repeat-events test' })
  const pr1b = await pitchRow(P1)
  t('cancelling a date works as before and records it as skipped', cancel.status === 200 && (pr1b.sk || []).includes(w5.d), { status: cancel.status, skips: pr1b.sk })
  const list = await manage('list_pitches')
  const L1 = (list.body?.pitches || []).find(p => p.id === P1)
  t('the Regular pitches pill lists it under "Skipped dates", with the next date and the count', L1 && L1.skipped.includes(w5.d) && L1.next && L1.upcoming >= 5, L1 && { next: L1.next, skipped: L1.skipped, upcoming: L1.upcoming })
  const back = await manage('add_pitch_date_back', { pitch_id: P1, date: w5.d })
  const nb = live(await datesOf(P1)).find(r => r.d === w5.d)
  t('"Add this date back": a fresh date, with the pitch\'s current times (17:30–21:00) and notes; no longer skipped', back.status === 200 && nb && nb.id !== w5.id && nb.s === '17:30:00' && nb.notes === 'New pitch notes' && !((await pitchRow(P1)).sk || []).includes(w5.d), { back: back.body, nb })
  const notSkipped = await manage('add_pitch_date_back', { pitch_id: P1, date: w0.d })
  t('…a date that was never skipped cannot be "added back"', notSkipped.status === 400 && notSkipped.body?.code === 'pitch_date_not_skipped', notSkipped.body)

  // ══ 6 · STOP FUTURE DATES ════════════════════════════════════════════════════════════════════════════════════════════════
  head('6 · "Stop future dates" with a later date that has orders')
  const keepUntil = w1.d
  const stop = await manage('stop_pitch', { pitch_id: P1, last_date: keepUntil })
  const af3 = live(await datesOf(P1)); const pr1c = await pitchRow(P1)
  t(`stop after ${keepUntil}: the later dates without orders are removed; ${orderDate ? `${w3.d} (1 order) stays and is named` : '(no order date)'}`,
    stop.status === 200 && af3.every(r => r.d <= keepUntil || (orderDate && r.id === w3.id)) && (!orderDate || (stop.body?.kept || []).some(k => k.id === w3.id && k.orders === 1)) && pr1c.ed === keepUntil,
    { status: stop.status, body: stop.body, left: af3.map(r => r.d), end: pr1c.ed })
  const stock = await ro(ORPHAN_STOCK)
  t('no stock rows are left behind for a removed date (stock rows with no event: as many as before the run)', stock[0].n === orphansBefore, { before: orphansBefore, after: stock[0].n })
  // website-content-v3 (22 December 2026; Open items 112): stopped TODAY, so only the date with orders is left — the card says "Stopped",
  // "Next: <that date>", and has no Edit / Stop buttons (`halted`); it is not in the folded "Ended" section (`stopped` false).
  if (orderDate) {
    const stop2 = await manage('stop_pitch', { pitch_id: P1, last_date: today })
    const L2 = ((await manage('list_pitches')).body?.pitches || []).find(p => p.id === P1)
    t(`stopped today with ${w3.d} (1 order) still to come: "Stopped", next ${w3.d}, not ended, no skipped dates (website-content-v3)`,
      stop2.status === 200 && L2 && L2.halted === true && L2.stopped === false && L2.next?.id === w3.id && L2.upcoming === 1 && L2.skipped.length === 0,
      L2 && { halted: L2.halted, stopped: L2.stopped, next: L2.next, upcoming: L2.upcoming, end: L2.end_date })
    const others = ((await manage('list_pitches')).body?.pitches || []).filter(p => made.includes(p.id) && p.id !== P1 && !p.stopped)
    t('…a running pitch is never "Stopped" (halted only after a stop)', others.length > 0 && others.every(p => p.halted === false), others.map(p => ({ id: p.id, halted: p.halted })))
  }

  // ══ 7 · THE TOP-UP ═══════════════════════════════════════════════════════════════════════════════════════════════════════
  head('7 · the daily top-up (no end date): 12 weeks ahead, never backfilled, never twice')
  const { createClient } = require(path.join(REPO, 'node_modules/@supabase/supabase-js'))
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const p2row = await A.readPitch(db, TRUCK, P2)
  const before7 = live(await datesOf(P2)).length
  const madeLater = await A.topUpPitch(db, { id: TRUCK }, p2row, D(14))
  const d2b = live(await datesOf(P2)); const r2b = await pitchRow(P2)
  t('run as if two weeks on: the dates up to that day + 84 are added (one more fortnight), generated_until moves with it', madeLater === d2b.length - before7 && madeLater >= 1 && r2b.gu === D(98) && d2b.every((r, i) => i === 0 || A.addDays(d2b[i - 1].d, 14) === r.d), { madeLater, gu: r2b.gu, dates: d2b.map(r => r.d) })
  const again = await A.topUpPitch(db, { id: TRUCK }, await A.readPitch(db, TRUCK, P2), D(14))
  t('…and run again: nothing more (a date is never made twice)', again === 0 && live(await datesOf(P2)).length === d2b.length, again)
  const allPitches = await ro('select truck_id, count(*)::int n from regular_pitches group by 1')
  if (allPitches.every(r => /^test-truck/.test(r.truck_id))) {
    const secret = process.env.CRON_SECRET
    const cron = await call(A.cronGET, 'http://localhost:3000/api/cron/regular-pitches', undefined, undefined, secret ? { authorization: `Bearer ${secret}` } : {})
    t('the cron route (Vercel\'s Bearer secret): 200, nothing due today (every open pitch is already 12 weeks ahead)', cron.status === 200 && cron.body?.made === 0, cron)
    const unauth = await call(A.cronGET, 'http://localhost:3000/api/cron/regular-pitches', undefined, undefined, {})
    t('…and without it: 401', unauth.status === 401, unauth)
  } else note(`cron route not called: pitches exist on other trucks (${allPitches.map(r => r.truck_id).join(', ')})`)

  // ══ 8 · THE DISCOVERY FEED (Q2 = A) ══════════════════════════════════════════════════════════════════════════════════════
  head('8 · the discovery feed: filters in the query, dates capped per truck — compared with the committed route')
  const headGET = await headDiscovery()
  const feed = async (fn, host) => call(fn, `http://${host}/api/discovery/events`, undefined, undefined, { host })
  for (const host of ['www.hatchgrab.com', 'www.villagefoodie.co.uk']) {
    const [nw, ol] = [await feed(A.discoveryGET, host), await feed(headGET, host)]
    const evs = r => (r.body?.events || [])
    const key = e => `${e.truckName}|${e.date}|${e.startTime || ''}|${e.venueName || ''}`
    const ne = evs(nw), oe = evs(ol)
    const newKeys = new Set(ne.map(key))
    const lost = oe.filter(e => !newKeys.has(key(e)))
    const byTruck = a => a.reduce((m, e) => { const k = e.truckName; m[k] = (m[k] || 0) + 1; return m }, {})
    t(`${host}: 200 both, same shape (keys of an event), every event the committed route listed is still listed (${oe.length} → ${ne.length})`,
      nw.status === 200 && ol.status === 200 && Array.isArray(ne) && ne.length >= oe.length && lost.length === 0 && (!ne[0] || !oe[0] || Object.keys(ne[0]).sort().join() === Object.keys(oe[0]).sort().join()),
      { status: [nw.status, ol.status], lost: lost.slice(0, 5).map(key), keys: [ne[0] && Object.keys(ne[0]).length, oe[0] && Object.keys(oe[0]).length] })
    note(`${host}: trucks ${Object.keys(byTruck(oe)).length} → ${Object.keys(byTruck(ne)).length}; most dates for one truck ${Math.max(0, ...Object.values(byTruck(ne)))}`)
  }

  // ══ 9 · PIZZERIA GUSTO ═══════════════════════════════════════════════════════════════════════════════════════════════════
  head('9 · Pizzeria Gusto')
  const gustoAfter = await ro(GUSTO_SQL)
  t('Pizzeria Gusto: events and orders byte-identical (hash of every column but the three new ones), no pitch, no new column set',
    JSON.stringify(gustoAfter) === JSON.stringify(gustoBefore) && gustoAfter.find(r => r.k === 'pitches').n === '0' && gustoAfter.find(r => r.k === 'events').touched === '0', { before: gustoBefore, after: gustoAfter })

  // ══ CLEAN-UP ═════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head(KEEP ? 'clean-up: KEEP=1 — the pitches stay for the screens' : 'clean-up: every "RP" pitch stopped today; the order date and the one-off cancelled through the app')
  if (!KEEP) {
    for (const id of made) await manage('stop_pitch', { pitch_id: id, last_date: today })
    const left = await ro("select e.id, e.event_date::text d from truck_events e join regular_pitches p on p.id = e.regular_pitch_id where p.truck_id = $1 and p.venue_name like 'RP %' and e.status <> 'cancelled' and e.event_date > $2::date", [TRUCK, today])
    for (const r of left) await eventAction('cancel', r.id, { cancellationReason: 'repeat-events test clean-up' })
    if (oneOffId) await eventAction('cancel', oneOffId, { cancellationReason: 'repeat-events test clean-up' })
    const still = await ro("select count(*)::int n from truck_events e join regular_pitches p on p.id = e.regular_pitch_id where p.truck_id = $1 and p.venue_name like 'RP %' and e.status <> 'cancelled' and e.event_date > $2::date", [TRUCK, today])
    t(`no future "RP" date is left live on test-truck (${left.length} cancelled with their test orders; emails captured, not sent)`, still[0].n === 0, still)
  }
  if (!KEEP) {
    const tempVans = await ro("select id from truck_vans where truck_id = $1 and active and name = 'Van 2 (repeat-events test)'", [TRUCK])
    for (const v of tempVans) await manage('delete_van', { vanId: v.id })
    t('the temporary second van is removed again (Manage\'s soft delete); test-truck is back to one active van', (await activeVans()).length === 1)
  }
  note(`outbound requests answered here, never sent: ${outbound.length} (${[...new Set(outbound.map(o => o.host))].join(', ') || 'none'})`)
  const line = `\n${fail ? '🔴' : '✅'} repeat-events live: ${pass} passed, ${fail} failed`
  console.log(line); log.push(line)
  fs.writeFileSync(path.join(OUT, 'live-log.txt'), log.join('\n') + '\n')
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴 crashed:', e && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : e); process.exit(1) })
