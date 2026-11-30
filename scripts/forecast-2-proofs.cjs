#!/usr/bin/env node
// scripts/forecast-2-proofs.cjs — 🔴 forecast-2's PROOFS AGAINST THE LIVE DATABASE (30 November 2026; docs/forecast-2-report.md).
// In harnesses.json's `operational_refused` group: no sweep ever runs it.
//
//   npx -y -p pg@8.13.1 node scripts/forecast-2-proofs.cjs --preflight supabase/migrations/20261152_forecast_2.sql
//        ONE transaction, ending in ROLLBACK: the migration's statements (begin / commit / notify / its lock_timeout taken out); five
//        made-up test-kitchen markets (made-up coordinates); every run (evening, morning, midpoint, manual) and every answer (200 with a
//        canned MET body, 304, 500, a body that isn't JSON, no response in 30 minutes, the request cap, bad arguments); the notes
//        table's checks. pg_net only sends a request after its transaction COMMITS, so nothing reaches MET: the queued requests are
//        shown inside the transaction and shown gone after the rollback.
//   npx -y -p pg@8.13.1 node scripts/forecast-2-proofs.cjs --check
//        After the migration is applied: the same runs against the LIVE functions, in one transaction ending in ROLLBACK.
//   npx -y -p pg@8.13.1 node scripts/forecast-2-proofs.cjs --real-fetch <event-id>
//        THE ONE REAL FETCH (not a test: a read from MET Norway). Writes ONE event_weather row (kind day_before, run_slot manual) for
//        that upcoming confirmed / open market through the live functions, collects the answer, and shows the stored row with the
//        coordinates rounded to 2 decimals. It writes nothing else.
//
// 🔴 THE SAFEGUARDS (the rollback-proof method, manual standing rule V16.35):
//   • ONE TRUCK for the rolled-back runs — test-kitchen (id `test-truck`; slug test-kitchen, not a customer); every run is limited to it.
//   • NEVER COMMITS in --preflight / --check — a COMMIT in any statement is refused before it is sent; ROLLBACK in a finally.
//   • SHORT TIMEOUTS — statement_timeout 10 s, lock_timeout 2 s.
//   • BEFORE AND AFTER FINGERPRINTS (test-kitchen's markets, every weather row, the notes table, the cron jobs, pg_net's queue for MET).
//   • EVERY STATEMENT is printed and appended to docs/forecast-2/sql.txt.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const TRUCK = 'test-truck'          // test-kitchen
const SQL_TXT = path.join(REPO, 'docs/forecast-2/sql.txt')
const H = 3_600_000

let URL_ = null
let failed = 0
const sentIds = []
const say = (...a) => console.log(...a)
const ok = (label, cond, detail) => { if (cond) say(`  ✓ ${label}`); else { failed++; say(`  🔴 ${label}${detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 1200)}` : ''}`) } }
function die(msg) { console.error(`forecast-2-proofs: ${URL_ ? scrub(msg, URL_) : msg}`); process.exit(2) }

async function q(c, tag, sql, params = [], { noCommitGuard = false } = {}) {
  if (!noCommitGuard && /\bcommit\b/i.test(sql.replace(/--[^\n]*/g, ''))) die(`refusing to send a COMMIT (${tag})`)
  const shownParams = params.map(p => (typeof p === 'string' && p.length > 300 ? `<${p.length} characters: a canned MET body>` : p))
  const shown = `${sql.trim()}${params.length ? `\n-- params ${JSON.stringify(shownParams)}` : ''}`
  say(`SQL [${tag}]>\n${shown.length > 4000 ? shown.slice(0, 4000) + '\n-- … (the rest is in docs/forecast-2/sql.txt)' : shown}`)
  fs.appendFileSync(SQL_TXT, `-- [${tag}]\n${shown}${/;\s*$/.test(shown) ? '' : ';'}\n\n`)
  return c.query(sql, params)
}

async function connect(tag) {
  const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(URL_), ssl: { rejectUnauthorized: false }, application_name: `forecast-2-proofs ${tag} (Claude Code)` })
  c.on('notice', n => say(`  notice [${tag}] ${n.severity}: ${scrub(n.message, URL_)}`))
  await c.connect()
  await q(c, tag, "set statement_timeout = '10s'")
  await q(c, tag, "set lock_timeout = '2s'")
  return c
}

async function inRollback(tag, fn) {
  const c = await connect(tag)
  try { await q(c, tag, 'begin'); return await fn(c) } finally {
    try { await q(c, tag, 'rollback') } catch (e) { say(`  (rollback on ${tag}: ${scrub(e.message, URL_)})`) }
    try { await c.end() } catch { /* closed */ }
  }
}

async function guard(c) {
  const r = await q(c, 'guard', `select id, slug, is_customer, coalesce(nullif(timezone, ''), (select default_timezone from public.country_settings where country_code = t.country)) as tz
from public.trucks t where id = $1`, [TRUCK])
  const t = r.rows[0]
  if (!t || t.slug !== 'test-kitchen' || t.is_customer !== false) die(`refusing: ${TRUCK} is not test-kitchen, or is a customer`)
  if (t.tz !== 'Europe/London') die(`refusing: test-kitchen's zone is ${t.tz}, the proofs assume Europe/London`)
  say(`  guard: ${t.id} (slug ${t.slug}, is_customer ${t.is_customer}, zone ${t.tz}) — test-kitchen only`)
}

async function fingerprint(label) {
  return inRollback(`fingerprint-${label}`, async c => {
    await q(c, `fingerprint-${label}`, 'set transaction read only')
    const r = await q(c, `fingerprint-${label}`, `select
  (select count(*) from public.truck_events where truck_id = $1)::int as tk_markets,
  (select md5(coalesce(string_agg(e::text, '|' order by e.id), '')) from public.truck_events e where e.truck_id = $1) as tk_markets_md5,
  (select count(*) from public.event_weather)::int as weather_rows,
  (select md5(coalesce(string_agg(w::text, '|' order by w.event_id, w.updated_at), '')) from public.event_weather w) as weather_md5,
  to_regclass('public.event_notes') is not null as notes_table,
  (select count(*) from cron.job where jobname like 'forecast-weather-%')::int as cron_jobs,
  (select count(*) from net.http_request_queue where url like '%api.met.no%')::int as met_queued`, [TRUCK])
    const f = r.rows[0]
    if (f.notes_table) f.notes = (await q(c, `fingerprint-${label}`, `select count(*)::int as n, md5(coalesce(string_agg(n::text, '|' order by n.id), '')) as m from public.event_notes n`)).rows[0]
    say(`  fingerprint ${label}: ${JSON.stringify(f)}`)
    return f
  })
}

// ── a canned MET locationforecast/2.0 compact body: hourly entries from `fromMs` for `hours` hours; values in tenths, so the
//    expected summary is exact integer arithmetic ───────────────────────────────────────────────────────────────────────────────────
const SYMBOLS = ['cloudy', 'lightrain', 'clearsky_day', 'partlycloudy_day', 'rain']
const tenths = k => ({ temp: 50 + (k % 7) * 5, wind: 20 + (k % 5) * 7, cloud: (k * 13) % 100, precip: (k % 4) * 3, symbol: SYMBOLS[k % 5] })
function metBody(fromMs, hours) {
  const start = Math.floor(fromMs / H) * H
  const timeseries = []
  for (let i = 0; i < hours; i++) {
    const t = start + i * H, k = Math.floor(t / H), v = tenths(k)
    timeseries.push({ time: new Date(t).toISOString().replace('.000Z', 'Z'), data: {
      instant: { details: { air_pressure_at_sea_level: 1010.0, air_temperature: v.temp / 10, cloud_area_fraction: v.cloud, relative_humidity: 80.0, wind_from_direction: 200.0, wind_speed: v.wind / 10 } },
      next_1_hours: { summary: { symbol_code: v.symbol }, details: { precipitation_amount: v.precip / 10 } },
      next_6_hours: { summary: { symbol_code: v.symbol }, details: { precipitation_amount: 0.0 } } } })
  }
  return JSON.stringify({ type: 'Feature', geometry: { type: 'Point', coordinates: [-1.2346, 50.1235, 0] },
    properties: { meta: { updated_at: new Date(start).toISOString(), units: { air_temperature: 'celsius' } }, timeseries } })
}
const roundHalfUp = (num, den) => Math.floor((2 * num + den) / (2 * den))   // non-negative num / den, to the nearest integer
function expected(wsIso, weIso) {
  const ws = new Date(wsIso).getTime(), we = new Date(weIso).getTime()
  const ks = []; for (let t = Math.floor(ws / H) * H; t < we; t += H) ks.push(Math.floor(t / H))
  const v = ks.map(tenths), n = ks.length, sum = f => v.reduce((a, x) => a + f(x), 0)
  const windMax = Math.max(...v.map(x => x.wind))
  const mid = Math.floor((ws + (we - ws) / 2) / H)
  const f1 = x => (x / 10).toFixed(1)
  return { hours: n, temp_min_c: f1(Math.min(...v.map(x => x.temp))), temp_max_c: f1(Math.max(...v.map(x => x.temp))), temp_mean_c: f1(roundHalfUp(sum(x => x.temp), n)),
    precip_mm: f1(sum(x => x.precip)), wind_ms_max: f1(windMax), wind_kph_max: f1(roundHalfUp(windMax * 36, 10)), cloud_pct_mean: f1(roundHalfUp(sum(x => x.cloud) * 10, n)),
    symbol_code: SYMBOLS[mid % 5] }
}
const n1 = x => (x == null ? null : Number(x).toFixed(1))

const ROW_COLS = `id, kind, run_slot, status, http_status, lat, lng, window_start, window_end, temp_min_c, temp_max_c, temp_mean_c, precip_mm, precip_chance_max,
  wind_ms_max, wind_kph_max, cloud_pct_mean, symbol_code, resolution, jsonb_array_length(hours) as hours_n, request_id, fetched_at, expires_at, last_modified, error`

async function rowsOf(c, tag, ids) {
  return (await q(c, tag, `select e.venue_name, w.kind, w.run_slot, w.status, w.http_status, w.lat, w.lng, w.temp_min_c, w.temp_mean_c, w.temp_max_c, w.precip_mm,
  w.wind_ms_max, w.wind_kph_max, w.cloud_pct_mean, w.symbol_code, jsonb_array_length(w.hours) as hours_n, w.error
from public.event_weather w join public.truck_events e on e.id = w.event_id
where w.event_id = any($1::uuid[]) order by e.venue_name, w.id`, [ids])).rows
}

async function proofs(c) {
  // ── five made-up test-kitchen markets ──
  const lh = Number(String((await q(c, 'setup', `select extract(hour from now() at time zone 'Europe/London')::int as h`)).rows[0].h))
  if (lh < 2 || lh > 19) die(`run the proofs between 02:00 and 20:00 London time (now ${lh}:xx) — the made-up "today" markets must not cross midnight`)
  const mk = await q(c, 'setup', `insert into public.truck_events (truck_id, venue_name, event_date, start_time, end_time, status, latitude, longitude)
select $1, x.venue, x.d, x.s, x.e, 'confirmed', x.lat, x.lng from (values
  ('forecast-2 proof A',  (now() at time zone 'Europe/London')::date + 1, time '17:00', time '20:00', 50.1234567::numeric, -1.2345678::numeric),
  ('forecast-2 proof A2', (now() at time zone 'Europe/London')::date + 1, time '12:00', time '14:00', 50.12345::numeric,   -1.23456::numeric),
  ('forecast-2 proof C',  (now() at time zone 'Europe/London')::date + 1, time '12:00', time '15:00', null::numeric,       null::numeric),
  ('forecast-2 proof B',  (now() at time zone 'Europe/London')::date, date_trunc('minute', (now() at time zone 'Europe/London') - interval '60 minutes')::time,
                          date_trunc('minute', (now() at time zone 'Europe/London') + interval '180 minutes')::time, 50.2::numeric, -1.3::numeric),
  ('forecast-2 proof D',  (now() at time zone 'Europe/London')::date, date_trunc('minute', (now() at time zone 'Europe/London') - interval '70 minutes')::time,
                          date_trunc('minute', (now() at time zone 'Europe/London') + interval '50 minutes')::time, 50.3::numeric, -1.4::numeric)
) as x(venue, d, s, e, lat, lng)
returning id, venue_name`, [TRUCK])
  const ev = Object.fromEntries(mk.rows.map(r => [r.venue_name.replace('forecast-2 proof ', ''), r.id]))
  const ids = Object.values(ev)
  ok('five made-up test-kitchen markets (A, A2, C tomorrow; B, D today)', mk.rows.length === 5)
  const run = async (tag, sql, params) => { const r = (await q(c, tag, sql, params)).rows[0].r; say(`  → ${JSON.stringify(r)}`); return r }
  const queued = async (tag, reqIds) => (await q(c, tag, `select id, method, url, headers, timeout_milliseconds from net.http_request_queue where id = any($1::bigint[]) order by id`, [reqIds])).rows
  const rowFor = async (tag, venue, kind, slot) => (await q(c, tag, `select ${ROW_COLS} from public.event_weather where event_id = $1 and kind = $2 and run_slot = $3`, [ev[venue], kind, slot])).rows[0]

  // ── 1 · the evening run (day_before) ──
  const r1 = await run('evening', `select public.forecast_weather_request('day_before', 'evening', p_truck_id := $1) as r`, [TRUCK])
  ok('evening: 3 markets tomorrow (A, A2, C); C has no coordinates → no_location, counted, not fetched; A and A2 share one place → ONE request', r1.markets === 3 && r1.no_location === 1 && r1.requests === 1 && r1.already_read === 0, r1)
  const a = await rowFor('evening', 'A', 'day_before', 'evening'), a2 = await rowFor('evening', 'A2', 'day_before', 'evening'), cc = await rowFor('evening', 'C', 'day_before', 'evening')
  ok('A and A2: pending, the same request id; coordinates rounded to 4 decimals (50.1235, -1.2346)', a.status === 'pending' && a2.status === 'pending' && a.request_id && a.request_id === a2.request_id && a.lat === '50.1235' && a.lng === '-1.2346' && a2.lat === '50.1235', { a, a2 })
  ok('C: no_location, no request, no coordinates', cc.status === 'no_location' && cc.request_id == null && cc.lat == null, cc)
  ok('A\'s hours: tomorrow 17:00–20:00 London (UTC in winter)', new Date(a.window_end) - new Date(a.window_start) === 3 * H && new Date(a.window_start).getUTCHours() === 17, a)
  const qa = await queued('evening', [a.request_id]); sentIds.push(Number(a.request_id))
  ok('queued for pg_net (sent only on COMMIT): GET locationforecast/2.0/compact?lat=50.1235&lon=-1.2346, User-Agent "HatchGrab/1.0 https://hatchgrab.com hello@hatchgrab.com", no If-Modified-Since',
    qa.length === 1 && qa[0].method === 'GET' && /^https:\/\/api\.met\.no\/weatherapi\/locationforecast\/2\.0\/compact\?/.test(qa[0].url) && /lat=50\.1235/.test(qa[0].url) && /lon=-1\.2346/.test(qa[0].url)
    && qa[0].headers['User-Agent'] === 'HatchGrab/1.0 https://hatchgrab.com hello@hatchgrab.com' && !('If-Modified-Since' in qa[0].headers), qa)
  const r1b = await run('evening-again', `select public.forecast_weather_request('day_before', 'evening', p_truck_id := $1) as r`, [TRUCK])
  ok('the same run again: all 3 already read — no new row, no request (one request per market per run)', r1b.markets === 3 && r1b.already_read === 3 && r1b.requests === 0, r1b)

  // ── 2 · the morning run (market_day) ──
  const r2 = await run('morning', `select public.forecast_weather_request('market_day', 'morning', p_truck_id := $1) as r`, [TRUCK])
  ok('morning: today\'s 2 markets (B, D), two places → two requests', r2.markets === 2 && r2.requests === 2 && r2.no_location === 0, r2)
  const bM = await rowFor('morning', 'B', 'market_day', 'morning'), dM = await rowFor('morning', 'D', 'market_day', 'morning')
  sentIds.push(Number(bM.request_id), Number(dM.request_id))
  ok('B and D: pending with their own requests', bM.status === 'pending' && dM.status === 'pending' && bM.request_id !== dM.request_id, { bM, dM })

  // ── 3 · the midpoint run ──
  const r3 = await run('midpoint', `select public.forecast_weather_request('market_day', 'midpoint', p_truck_id := $1) as r`, [TRUCK])
  ok('midpoint: only D (its midpoint was 10 minutes ago; B\'s is in an hour)', r3.markets === 1 && r3.requests === 1, r3)
  const dMid = await rowFor('midpoint', 'D', 'market_day', 'midpoint'); sentIds.push(Number(dMid.request_id))

  // ── 4 · answers ──
  const body = metBody(Date.now() - 3 * H, 66)
  const headers = { 'Content-Type': 'application/json', Expires: new Date(Date.now() + H).toUTCString(), 'Last-Modified': new Date(Date.now() - 20 * 60_000).toUTCString() }
  const n200 = (await q(c, 'apply-200', `select public.forecast_weather_apply($1, 200, $2::jsonb, $3, null, now()) as n`, [a.request_id, JSON.stringify(headers), body])).rows[0].n
  ok('HTTP 200 with a canned MET body settles both readings of that request (A and A2)', n200 === 2, n200)
  for (const v of ['A', 'A2']) {
    const r = await rowFor('apply-200', v, 'day_before', 'evening'), x = expected(r.window_start, r.window_end)
    const got = { hours: r.hours_n, temp_min_c: n1(r.temp_min_c), temp_max_c: n1(r.temp_max_c), temp_mean_c: n1(r.temp_mean_c), precip_mm: n1(r.precip_mm), wind_ms_max: n1(r.wind_ms_max),
      wind_kph_max: n1(r.wind_kph_max), cloud_pct_mean: n1(r.cloud_pct_mean), symbol_code: r.symbol_code }
    ok(`${v}: ok, hourly; min / max / mean temperature, precipitation total, wind max (m/s and km/h), cloud mean, the middle hour's symbol and the raw hours all as computed from the body; chance NULL (compact has none); Expires and Last-Modified kept`,
      r.status === 'ok' && r.resolution === 'hour' && r.http_status === 200 && JSON.stringify(got) === JSON.stringify(x) && r.precip_chance_max == null && r.expires_at && r.last_modified === headers['Last-Modified'] && r.error == null, { got, x, r })
  }
  const n500 = (await q(c, 'apply-500', `select public.forecast_weather_apply($1, 500, '{}'::jsonb, 'Internal Server Error', null, now()) as n`, [bM.request_id])).rows[0].n
  const bAfter = await rowFor('apply-500', 'B', 'market_day', 'morning')
  ok('HTTP 500: B failed, "HTTP 500", nothing raised', n500 === 1 && bAfter.status === 'failed' && bAfter.error === 'HTTP 500' && bAfter.http_status === 500, bAfter)
  const nBad = (await q(c, 'apply-bad-json', `select public.forecast_weather_apply($1, 200, '{}'::jsonb, '<html>not json</html>', null, now()) as n`, [dM.request_id])).rows[0].n
  const dAfter = await rowFor('apply-bad-json', 'D', 'market_day', 'morning')
  ok('HTTP 200 with a body that isn\'t JSON: D failed, "no timeseries", nothing raised', nBad === 1 && dAfter.status === 'failed' && /no timeseries/.test(dAfter.error), dAfter)
  const nTo = (await q(c, 'apply-timeout', `select public.forecast_weather_apply(-1, null, null, null, 'timed out', now()) as n`)).rows[0].n
  ok('a timeout on a request no reading waits for: settles nothing, raises nothing', nTo === 0)
  await q(c, 'no-response', `update public.event_weather set requested_at = now() - interval '31 minutes' where id = $1`, [dMid.id])
  const col = (await q(c, 'collect', `select public.forecast_weather_collect() as r`)).rows[0].r
  const dMidAfter = await rowFor('collect', 'D', 'market_day', 'midpoint')
  ok('collect: D\'s midpoint request got no response in 30 minutes → failed "no response within 30 minutes", nothing raised', col.no_response === 1 && dMidAfter.status === 'failed' && dMidAfter.error === 'no response within 30 minutes', { col, dMidAfter })

  // ── 5 · caching: Expires, If-Modified-Since / 304, the cap ──
  const r5 = await run('expires', `select public.forecast_weather_request('market_day', 'manual', p_event_id := $1, p_truck_id := $2) as r`, [ev.A, TRUCK])
  const aMan = await rowFor('expires', 'A', 'market_day', 'manual')
  ok('Expires not reached: A\'s new reading is COPIED from its earlier one — no request', r5.requests === 0 && r5.copied === 1 && aMan.status === 'ok' && aMan.request_id == null && /Expires not reached/.test(aMan.error), { r5, aMan })
  await q(c, 'ims', `update public.event_weather set expires_at = now() - interval '1 minute' where event_id = $1`, [ev.A])
  const r6 = await run('ims', `select public.forecast_weather_request('day_before', 'manual', p_event_id := $1, p_truck_id := $2) as r`, [ev.A, TRUCK])
  const aIms = await rowFor('ims', 'A', 'day_before', 'manual'); sentIds.push(Number(aIms.request_id))
  const qi = await queued('ims', [aIms.request_id])
  ok('Expires passed: one request, with If-Modified-Since = the earlier reading\'s Last-Modified', r6.requests === 1 && qi.length === 1 && qi[0].headers['If-Modified-Since'] === headers['Last-Modified'], { r6, qi })
  let via = 'collect (a 304 row put into net._http_response)'
  try {
    await q(c, 'savepoint', 'savepoint fake_response')
    await q(c, '304', `insert into net._http_response (id, status_code, content_type, headers, content, timed_out, error_msg, created)
values ($1, 304, null, $2::jsonb, '', false, null, now())`, [aIms.request_id, JSON.stringify({ Expires: new Date(Date.now() + H).toUTCString() })])
    await q(c, '304', `select public.forecast_weather_collect() as r`)
  } catch (e) {
    via = `apply directly (net._http_response not writable here: ${String(e.message).slice(0, 80)})`
    await q(c, 'savepoint', 'rollback to savepoint fake_response')
    await q(c, '304', `select public.forecast_weather_apply($1, 304, $2::jsonb, '', null, now()) as n`, [aIms.request_id, JSON.stringify({ Expires: new Date(Date.now() + H).toUTCString() })])
  }
  const aImsAfter = await rowFor('304', 'A', 'day_before', 'manual'), aEve = await rowFor('304', 'A', 'day_before', 'evening')
  ok(`HTTP 304 (through ${via}): the earlier reading's numbers kept, http_status 304, a new Expires`, aImsAfter.status === 'ok' && aImsAfter.http_status === 304 && aImsAfter.temp_mean_c === aEve.temp_mean_c && aImsAfter.hours_n === aEve.hours_n && new Date(aImsAfter.expires_at) > new Date(), aImsAfter)
  await q(c, 'cap', `update public.event_weather set expires_at = now() - interval '1 minute' where event_id = $1`, [ev.A2])
  const r7 = await run('cap', `select public.forecast_weather_request('market_day', 'manual', p_event_id := $1, p_truck_id := $2, p_max_requests := 0) as r`, [ev.A2, TRUCK])
  const a2Cap = await rowFor('cap', 'A2', 'market_day', 'manual')
  ok('the cap reached: no request; the reading is failed "the request cap was reached"', r7.requests === 0 && r7.capped === 1 && a2Cap.status === 'failed' && /cap was reached/.test(a2Cap.error), { r7, a2Cap })
  const r8 = await run('bad-args', `select public.forecast_weather_request('tomorrow', 'evening') as r`)
  ok('bad arguments: a WARNING and { error }, nothing written, nothing raised', r8.error === 'bad arguments', r8)

  // ── 6 · the notes table ──
  await q(c, 'notes', `insert into public.event_notes (truck_id, event_id, author_role, tag, body, language) values ($1, $2, 'owner', 'weather', 'Proof note: rain forecast, took fewer bases.', 'en-GB')`, [TRUCK, ev.A])
  const bad = [
    ['a body over 1,000 characters', `insert into public.event_notes (truck_id, event_id, body) values ($1, $2, repeat('x', 1001))`],
    ['an empty body (spaces only)', `insert into public.event_notes (truck_id, event_id, body) values ($1, $2, '   ')`],
    ['a tag not in the list', `insert into public.event_notes (truck_id, event_id, tag, body) values ($1, $2, 'rain', 'x')`],
    ['a role not in the list', `insert into public.event_notes (truck_id, event_id, author_role, body) values ($1, $2, 'customer', 'x')`],
    ['a language that isn\'t a code', `insert into public.event_notes (truck_id, event_id, language, body) values ($1, $2, 'English', 'x')`],
    ['no market', `insert into public.event_notes (truck_id, event_id, body) values ($1, null, 'x')`],
  ]
  for (const [label, sql] of bad) {
    await q(c, 'notes', 'savepoint bad_note')
    let refused = false
    try { await q(c, 'notes', sql, label === 'no market' ? [TRUCK] : [TRUCK, ev.A]) } catch (e) { refused = /violates (check|not-null) constraint/.test(e.message); say(`    refused: ${e.message.slice(0, 120)}`) }
    await q(c, 'notes', 'rollback to savepoint bad_note')
    ok(`event_notes refuses ${label}`, refused)
  }
  const notes = (await q(c, 'notes', `select truck_id, author_role, tag, body, language, deleted_at from public.event_notes where event_id = $1`, [ev.A])).rows
  ok('event_notes takes a valid note (tag weather, 44 characters, en-GB)', notes.length === 1 && notes[0].tag === 'weather', notes)

  // ── the rows, as stored (made-up coordinates) ──
  const all = await rowsOf(c, 'rows', ids)
  say('\n  the stored readings (made-up test-kitchen markets):')
  for (const r of all) say(`    ${r.venue_name.replace('forecast-2 proof ', '').padEnd(2)} ${String(r.kind).padEnd(10)} ${String(r.run_slot).padEnd(8)} ${String(r.status).padEnd(11)} http ${r.http_status ?? '—'} · ${r.lat ?? '—'},${r.lng ?? '—'} · ${r.temp_min_c ?? '—'}/${r.temp_mean_c ?? '—'}/${r.temp_max_c ?? '—'} °C · ${r.precip_mm ?? '—'} mm · wind ${r.wind_ms_max ?? '—'} m/s (${r.wind_kph_max ?? '—'} km/h) · cloud ${r.cloud_pct_mean ?? '—'} % · ${r.symbol_code ?? '—'} · ${r.hours_n} h${r.error ? ` · ${r.error}` : ''}`)
  return { ids }
}

async function realFetch(eventId) {
  if (!/^[0-9a-f-]{36}$/.test(String(eventId))) die('--real-fetch needs an event id')
  const c = await connect('real-fetch')
  try {
    const e = (await q(c, 'real-fetch', `select e.id, e.truck_id, e.status, to_char(e.event_date, 'YYYY-MM-DD') as event_date, (e.event_date >= (now() at time zone 'UTC')::date) as upcoming,
  exists (select 1 from public.event_weather w where w.event_id = e.id and w.kind = 'day_before' and w.run_slot = 'manual') as already
from public.truck_events e where e.id = $1`, [eventId])).rows[0]
    if (!e || !e.upcoming || !['confirmed', 'open'].includes(e.status)) die('refusing: not an upcoming confirmed / open market')
    if (e.already) die('refusing: this market already has its manual reading')
    say(`  the market: truck ${e.truck_id}, ${e.event_date}, ${e.status}`)
    // Autocommit, through the live functions only: ONE event_weather row (day_before / manual) and ONE request to MET.
    const r = (await q(c, 'real-fetch', `select public.forecast_weather_request('day_before', 'manual', p_event_id := $1) as r`, [eventId])).rows[0].r
    say(`  → ${JSON.stringify(r)}`)
    ok('one request sent for that market', r.requests === 1 && r.markets === 1, r)
    let row
    for (let i = 0; i < 24; i++) {
      await new Promise(res => setTimeout(res, 5000))
      const col = (await q(c, 'real-fetch', `select public.forecast_weather_collect() as r`)).rows[0].r
      say(`  collect → ${JSON.stringify(col)}`)
      row = (await q(c, 'real-fetch', `select kind, run_slot, status, http_status, round(lat, 2) as lat_2dp, round(lng, 2) as lng_2dp, window_start, window_end,
  temp_min_c, temp_max_c, temp_mean_c, precip_mm, precip_chance_max, wind_ms_max, wind_kph_max, cloud_pct_mean, symbol_code, resolution,
  jsonb_array_length(hours) as hours_n, hours -> 0 -> 'time' as first_hour, hours -> 0 -> 'data' -> 'instant' -> 'details' as first_hour_instant,
  request_id, requested_at, fetched_at, expires_at, last_modified, error
from public.event_weather where event_id = $1 and kind = 'day_before' and run_slot = 'manual'`, [eventId])).rows[0]
      if (row && row.status !== 'pending') break
    }
    say(`  the stored row (coordinates to 2 decimals):\n${JSON.stringify(row, null, 2).split('\n').map(l => '    ' + l).join('\n')}`)
    const resp = (await q(c, 'real-fetch', `select status_code, content_type, timed_out, error_msg, length(content) as body_chars,
  (select jsonb_object_agg(key, value) from jsonb_each(headers) where lower(key) in ('expires', 'last-modified', 'content-type', 'server', 'age')) as some_headers
from net._http_response where created >= $2::timestamptz - interval '1 minute' and id = $1`, [row?.request_id, row?.requested_at])).rows[0]
    say(`  MET's answer (pg_net): ${JSON.stringify(resp)}`)
    ok('MET answered 200 and the reading is stored', row && row.http_status === 200 && ['ok', 'unavailable'].includes(row.status), row)
  } finally { await c.end() }
}

async function main() {
  const args = process.argv.slice(2)
  const mode = args[0]
  if (!['--preflight', '--check', '--real-fetch'].includes(mode)) die('usage: --preflight <supabase/migrations/…sql> | --check | --real-fetch <event-id>')
  URL_ = dbUrl()
  fs.mkdirSync(path.dirname(SQL_TXT), { recursive: true })
  fs.appendFileSync(SQL_TXT, `\n-- ════ scripts/forecast-2-proofs.cjs ${mode} — ${new Date().toISOString()} ════\n\n`)
  if (mode === '--real-fetch') {
    await realFetch(args[1])
    say(`\n${failed ? '🔴' : '✓'} forecast-2-proofs --real-fetch: ${failed ? `${failed} failed` : 'all passed'}`)
    process.exit(failed ? 1 : 0)
  }
  { const c = await connect('guard'); try { await guard(c) } finally { await c.end() } }
  const before = await fingerprint('before')
  if (mode === '--preflight') {
    const rel = args[1]
    if (!rel || !/^supabase\/migrations\/[^/]+\.sql$/.test(rel)) die('--preflight needs the migration file')
    if (before.notes_table) die('event_notes already exists — this is the pre-flight; use --check')
    const body = fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/--[^\n]*/g, '').replace(/^\s*set lock_timeout[^;]*;/im, '')
      .replace(/^\s*begin;\s*$/im, '').replace(/^\s*commit;\s*$/im, '').replace(/^\s*notify pgrst[^;]*;/im, '')
    await inRollback('preflight', async c => {
      const t0 = Date.now()
      await q(c, 'migration', body)
      say(`  migration statements ran inside the transaction (${Date.now() - t0} ms)`)
      const jobs = (await q(c, 'migration', `select jobname, schedule, command from cron.job where jobname like 'forecast-weather-%' order by jobname`)).rows
      ok('four cron jobs: collect */5, day-before 0 18, midpoint */15, morning 0 6', JSON.stringify(jobs.map(j => [j.jobname, j.schedule])) === JSON.stringify([['forecast-weather-collect', '*/5 * * * *'], ['forecast-weather-day-before', '0 18 * * *'], ['forecast-weather-midpoint', '*/15 * * * *'], ['forecast-weather-morning', '0 6 * * *']]), jobs)
      await proofs(c)
    })
  } else {
    if (!before.notes_table || before.cron_jobs !== 4) die('the migration is not applied — run --preflight, then apply')
    await inRollback('check', async c => { await proofs(c) })
  }
  const after = await fingerprint('after')
  ok('everything is exactly as before (test-kitchen\'s markets, every weather row, the notes, the cron jobs, pg_net\'s MET queue)', JSON.stringify(before) === JSON.stringify(after), { before, after })
  const gone = await inRollback('after', async c => {
    await q(c, 'after', 'set transaction read only')
    return (await q(c, 'after', `select (select count(*) from net.http_request_queue where id = any($1::bigint[]))::int as queued,
  (select count(*) from net._http_response where created >= now() - interval '2 hours' and id = any($1::bigint[]))::int as answered`, [sentIds])).rows[0]
  })
  ok(`the ${sentIds.length} queued requests left with the rollback: none in pg_net's queue, none answered (nothing reached MET)`, gone.queued === 0 && gone.answered === 0, { sentIds, gone })
  say(`\n${failed ? '🔴' : '✓'} forecast-2-proofs ${mode}: ${failed ? `${failed} failed` : 'all passed'}`)
  process.exit(failed ? 1 : 0)
}

main().catch(e => die(e && e.stack ? e.stack : String(e)))
