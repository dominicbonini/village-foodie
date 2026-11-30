#!/usr/bin/env node
// scripts/forecast-3-proofs.cjs — 🔴 forecast-3's runs against the LIVE database (30 November 2026; docs/forecast-3-report.md). In
// harnesses.json's `operational_refused` group: no sweep ever runs it. It runs the REAL lib/forecast code (bundled) over a pg connection,
// through `pgDb` — the same narrow calls the Manage route makes over the Supabase client (from / select / eq / in / gte / lte / is / order / range).
//
//   npx -y -p pg@8.13.1 node scripts/forecast-3-proofs.cjs --proof
//        THE ACTION'S READ PATH on test-kitchen, ONE transaction ending in ROLLBACK: inserts one made-up upcoming market for test-kitchen, a
//        note and a weather reading on it (ROW INSERTS ON TEST-KITCHEN ONLY — no order is inserted: an order insert would move the test
//        truck's receipt counter and till chain); then marketOutlook() as owner and as staff for that market and one of test-kitchen's past
//        markets with orders; the answers checked against plain SQL counts; ROLLBACK; fingerprints before and after identical.
//   npx -y -p pg@8.13.1 node scripts/forecast-3-proofs.cjs --calibrate        (forecast-4)
//        READ ONLY, as below: chooses the range's multiplier and small-sample factor on Gusto's history and the made-up one (equal weight),
//        and writes docs/forecast-4/calibration.json — the choice, each dataset's own choice, and before / after per lead (figures only).
//   npx -y -p pg@8.13.1 node scripts/forecast-3-proofs.cjs --backtest-gusto
//        READ ONLY (a READ ONLY transaction): Pizzeria Gusto's past markets and their orders through loadHistory(), then backtest() —
//        printing and saving ERROR FIGURES ONLY (per lead and level: n, MAE, MAPE, bias, in-range). No order, dish, venue, date or customer
//        value is printed or saved (Dominic, 29 Nov).
// 🔴 SAFEGUARDS: statement_timeout 10 s and lock_timeout 2 s on every connection; a COMMIT is refused before it is sent; the proof names
//    test-kitchen only (guard: slug test-kitchen, not a customer); every statement is appended to docs/forecast-3/sql.txt.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const SQL_TXT = path.join(REPO, 'docs/forecast-3/sql.txt')
const TEST = 'test-truck', GUSTO = ['pizzeria', 'gusto'].join('-')

let URL_ = null, failed = 0
const J = x => JSON.stringify(x)
const say = (...a) => console.log(...a)
const ok = (label, cond, detail) => { if (cond) say(`  ✓ ${label}`); else { failed++; say(`  🔴 ${label}${detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 900)}` : ''}`) } }
function die(msg) { console.error(`forecast-3-proofs: ${URL_ ? scrub(msg, URL_) : msg}`); process.exit(2) }

function log(tag, sql, params) {
  const shown = `${sql.trim()}${params && params.length ? `\n-- params ${JSON.stringify(params).slice(0, 600)}` : ''}`
  fs.appendFileSync(SQL_TXT, `-- [${tag}]\n${shown}${/;\s*$/.test(shown) ? '' : ';'}\n\n`)
  return shown
}
async function q(c, tag, sql, params = [], { quiet = false } = {}) {
  if (/\bcommit\b/i.test(sql.replace(/--[^\n]*/g, ''))) die(`refusing to send a COMMIT (${tag})`)
  const shown = log(tag, sql, params)
  if (!quiet) say(`SQL [${tag}]>\n${shown}`)
  return c.query(sql, params)
}

// Dates as 'YYYY-MM-DD' and times with a zone as ISO strings — what the Supabase client hands the lib (connect's `types`).
async function connect(tag) {
  const { Client, types } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(URL_), ssl: { rejectUnauthorized: false }, application_name: `forecast-3-proofs ${tag} (Claude Code)`,
    types: { getTypeParser: (oid, fmt) => (oid === 1082 ? v => v : oid === 1184 ? v => new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString() : types.getTypeParser(oid, fmt)) } })
  c.on('notice', n => say(`  notice [${tag}] ${n.severity}: ${scrub(n.message, URL_)}`))
  await c.connect()
  await q(c, tag, "set statement_timeout = '10s'")
  await q(c, tag, "set lock_timeout = '2s'")
  return c
}

/** The Supabase query calls lib/forecast/history.ts makes, over a pg client (read-only SELECTs, parameterised). */
function pgDb(c, tag) {
  const ident = s => { if (!/^[a-z_]+$/.test(s)) die(`bad identifier ${s}`); return s }
  return { from(table) {
    ident(table)
    let cols = '*'; const where = [], params = [], orders = []; let range = null
    const b = {
      select(cs) { if (!/^[a-z_, ]+$/.test(cs)) die(`bad columns ${cs}`); cols = cs; return b },
      eq(k, v) { params.push(v); where.push(`${ident(k)} = $${params.length}`); return b },
      in(k, vs) { params.push(vs); where.push(`${ident(k)} = any($${params.length})`); return b },
      gte(k, v) { params.push(v); where.push(`${ident(k)} >= $${params.length}`); return b },
      lte(k, v) { params.push(v); where.push(`${ident(k)} <= $${params.length}`); return b },
      is(k, v) { if (v !== null) die('is() only for null'); where.push(`${ident(k)} is null`); return b },
      order(k, o) { orders.push(`${ident(k)} ${o && o.ascending === false ? 'desc' : 'asc'}`); return b },
      range(a, z) { range = [a, z]; return b },
      then(res, rej) {
        const sql = `select ${cols} from public.${table}${where.length ? ` where ${where.join(' and ')}` : ''}${orders.length ? ` order by ${orders.join(', ')}` : ''}${range ? ` limit ${range[1] - range[0] + 1} offset ${range[0]}` : ''}`
        return q(c, tag, sql, params, { quiet: true }).then(r => ({ data: r.rows, error: null }), e => ({ data: null, error: { message: scrub(e.message, URL_) } })).then(res, rej)
      },
    }
    return b
  } }
}

async function lib() {
  const kit = require('./_render-kit.cjs')({ cacheTag: 'forecast-3-proofs' })
  return kit.bundle('forecast3-proofs-lib', ["export { marketOutlook, loadHistory, WEATHER_CREDIT } from '@/lib/forecast/outlook'", "export { backtest, calibrationRecords, calibrateRange, scoreRange } from '@/lib/forecast/backtest'",
    "export * as MK from '@/lib/forecast/markets'", "export * as FC from '@/lib/forecast/forecast'"].join('\n'))
}

async function truckRow(c, tag, id) {
  return (await q(c, tag, `select t.id, t.slug, t.is_customer, t.preorder_open_rule, t.preorders_enabled, t.preorder_deadline_type, t.preorder_deadline_value, t.preorder_past_action,
  case when nullif(t.timezone, '') is not null then t.timezone else (select cs.default_timezone from public.country_settings cs where cs.country_code = t.country) end as tz
from public.trucks t where t.id = $1`, [id])).rows[0]
}

async function fingerprint(label) {
  const c = await connect(`fingerprint-${label}`)
  try {
    await q(c, `fingerprint-${label}`, 'begin read only')
    const r = (await q(c, `fingerprint-${label}`, `select
  (select count(*) from public.truck_events where truck_id = $1)::int as markets,
  (select md5(coalesce(string_agg(e::text, '|' order by e.id), '')) from public.truck_events e where e.truck_id = $1) as markets_md5,
  (select count(*) from public.orders where truck_id = $1)::int as orders,
  (select count(*) from public.event_notes where truck_id = $1)::int as notes,
  (select count(*) from public.event_weather where truck_id = $1)::int as weather`, [TEST])).rows[0]
    say(`  fingerprint ${label}: ${JSON.stringify(r)}`)
    return r
  } finally { try { await q(c, `fingerprint-${label}`, 'rollback') } catch { /* */ } await c.end() }
}

async function proof() {
  const L = await lib()
  const before = await fingerprint('before')
  const c = await connect('proof')
  try {
    await q(c, 'proof', 'begin')
    const t = await truckRow(c, 'proof', TEST)
    if (!t || t.slug !== 'test-kitchen' || t.is_customer !== false) die('refusing: test-truck is not test-kitchen, or is a customer')
    say(`  guard: ${t.id} (slug ${t.slug}, is_customer ${t.is_customer}, zone ${t.tz}) — test-kitchen only`)
    const pastM = (await q(c, 'proof', `select e.id, e.truck_place_id, e.venue_id, e.venue_name, e.postcode,
  (select count(*) from public.orders o where o.event_id = e.id and o.status in ('confirmed','modified','cooking','ready','collected'))::int as counted,
  (select count(*) from public.orders o where o.event_id = e.id and o.status = 'pending')::int as pending
from public.truck_events e where e.truck_id = $1 and e.status in ('confirmed','open','closed') and e.event_date < (now() at time zone $2)::date
order by counted desc, e.event_date desc limit 1`, [TEST, t.tz])).rows[0]
    ok('a past test-kitchen market with orders to read', pastM && pastM.counted > 0, pastM && { counted: pastM.counted })
    const up = (await q(c, 'proof', `insert into public.truck_events (truck_id, venue_name, postcode, venue_id, truck_place_id, event_date, start_time, end_time, status, confirmed_at)
values ($1, $2, $3, $4, $5, (now() at time zone $6)::date + 1, '17:00', '20:00', 'confirmed', now() - interval '2 days') returning id`,
      [TEST, pastM.venue_name ?? 'forecast-3 proof', pastM.postcode, pastM.venue_id, pastM.truck_place_id, t.tz])).rows[0].id
    await q(c, 'proof', `insert into public.event_notes (truck_id, event_id, author_role, tag, body, language) values ($1, $2, 'owner', 'other', 'forecast-3 proof note', 'en-GB')`, [TEST, up])
    await q(c, 'proof', `insert into public.event_weather (event_id, truck_id, provider, kind, run_slot, status, temp_min_c, temp_mean_c, temp_max_c, precip_mm, wind_ms_max, wind_kph_max, cloud_pct_mean, symbol_code, hours, fetched_at)
values ($1, $2, 'met_norway', 'day_before', 'manual', 'ok', 5.0, 6.0, 7.0, 0.2, 3.0, 10.8, 50.0, 'cloudy', '[]', now())`, [up, TEST])
    const db = pgDb(c, 'proof-read')
    const truck = { id: t.id, preorder_open_rule: t.preorder_open_rule, preorders_enabled: t.preorders_enabled, preorder_deadline_type: t.preorder_deadline_type, preorder_deadline_value: t.preorder_deadline_value, preorder_past_action: t.preorder_past_action }
    const t0 = Date.now()
    const own = await L.marketOutlook(db, { truck, tz: t.tz, role: 'owner', forecastAllowed: true, now: new Date() }, { eventIds: [up, pastM.id] })
    const ms = Date.now() - t0
    ok(`owner: { ok, markets: 2 } in ${ms} ms`, own.ok && own.markets.length === 2, own.ok ? own.markets.length : own)
    const mUp = own.markets.find(m => m.event.id === up), mPast = own.markets.find(m => m.event.id === pastM.id)
    ok('the made-up upcoming market: no orders → an empty prep; its weather reading with MET\'s credit; its note', mUp.prep.units === 0 && mUp.prep.counts.counted === 0 && mUp.weather.credit === L.WEATHER_CREDIT && mUp.weather.readings.length === 1 && mUp.weather.readings[0].tempMeanC === 6 && mUp.notes.length === 1 && mUp.notes[0].body === 'forecast-3 proof note')
    ok(`the past market: the prep counts equal plain SQL (counted ${pastM.counted}, pending ${pastM.pending})`, mPast.prep.counts.counted === pastM.counted && mPast.prep.counts.pending === pastM.pending, mPast.prep.counts)
    ok('the forecast ran for both from test-kitchen\'s own history (a status, a level when ≥ 3 markets)', ['ok', 'not_enough_history', 'no_start'].includes(mUp.forecast.status) && ['ok', 'not_enough_history', 'no_start'].includes(mPast.forecast.status),
      { up: { s: mUp.forecast.status, l: mUp.forecast.level, n: mUp.forecast.marketsUsed.count }, past: { s: mPast.forecast.status, l: mPast.forecast.level, n: mPast.forecast.marketsUsed.count } })
    say(`  forecast (test-kitchen, made-up market): status ${mUp.forecast.status}, level ${mUp.forecast.level}, markets used ${mUp.forecast.marketsUsed.count}, expected ${mUp.forecast.expected} (${mUp.forecast.low}–${mUp.forecast.high})`)
    const staff = await L.marketOutlook(db, { truck, tz: t.tz, role: 'staff', forecastAllowed: true, now: new Date() }, { eventIds: [up, pastM.id] })
    // forecast-4 (Dominic, 30 Nov): staff get the prep with its notes and the market notes; only the forecast is withheld.
    ok('staff: the same prep (with its notes) and the market notes; only the forecast withheld', staff.ok && J(staff.withheld) === J(['forecast']) && staff.markets.every(m => m.forecast === null && Array.isArray(m.notes) && Array.isArray(m.prep.notes)) && staff.markets.find(m => m.event.id === pastM.id).prep.units === mPast.prep.units && staff.markets.find(m => m.event.id === up).notes.length === 1)
    const nf = await L.marketOutlook(db, { truck, tz: t.tz, role: 'owner', forecastAllowed: true, now: new Date() }, { eventIds: ['00000000-0000-4000-8000-000000000000'] })
    ok('a market that isn\'t test-kitchen\'s → event_not_found', !nf.ok && nf.code === 'event_not_found')
    const nxt = await L.marketOutlook(db, { truck, tz: t.tz, role: 'owner', forecastAllowed: true, now: new Date() }, { days: 2 })
    ok('no ids: the upcoming markets within 2 days include the made-up one', nxt.ok && nxt.markets.some(m => m.event.id === up))
  } finally {
    try { await q(c, 'proof', 'rollback') } catch (e) { say(`  (rollback: ${scrub(e.message, URL_)})`) }
    await c.end()
  }
  const after = await fingerprint('after')
  ok('test-kitchen exactly as before (markets with md5, orders, notes, weather)', JSON.stringify(before) === JSON.stringify(after), { before, after })
}

async function backtestGusto() {
  const L = await lib()
  const c = await connect('gusto')
  try {
    await q(c, 'gusto', 'begin read only')
    const t = await truckRow(c, 'gusto', GUSTO)
    if (!t) die('no such truck')
    const truck = { id: t.id, preorder_open_rule: t.preorder_open_rule }
    const { history } = await L.loadHistory(pgDb(c, 'gusto-read'), truck, t.tz, new Date(), '2000-01-01', '2100-01-01')
    const used = history.filter(h => h.startMs != null && h.lines.length)
    const byPlace = new Map(); for (const h of used) byPlace.set(h.place, (byPlace.get(h.place) ?? 0) + 1)
    const byDay = new Map(); for (const h of used) byDay.set(h.weekday, (byDay.get(h.weekday) ?? 0) + 1)
    const units = used.map(h => h.lines.reduce((n, l) => n + l.qty, 0))
    const summary = { markets: history.length, withStartAndOrders: used.length, maxAtOnePlace: Math.max(0, ...byPlace.values()), maxOnOneWeekday: Math.max(0, ...byDay.values()),
      unitsPerMarket: { median: units.sort((a, b) => a - b)[Math.floor(units.length / 2)] ?? null }, soldOutMarkets: used.filter(h => Object.keys(h.soldOut).length).length,
      unmatchedUnits: used.reduce((n, h) => n + h.lines.filter(l => l.key.startsWith('name:')).reduce((a, l) => a + l.qty, 0), 0) }
    const rows = L.backtest(history, { leads: [72, 24, 3, 0] })
    say(`\n  Gusto (read-only; counts and error figures only): ${JSON.stringify(summary)}`)
    say('    lead  level        n   MAE   MAPE%  WAPE%  bias  in-range%')
    for (const r of rows) say(`    ${String(r.lead).padStart(3)}h  ${r.level.padEnd(11)} ${String(r.n).padStart(2)}  ${String(r.mae ?? '—').padStart(5)}  ${String(r.mape ?? '—').padStart(5)}  ${String(r.wape ?? '—').padStart(5)}  ${String(r.bias ?? '—').padStart(5)}  ${String(r.inRange ?? '—').padStart(5)}`)
    fs.writeFileSync(path.join(REPO, 'docs/forecast-3/backtest-gusto.json'), JSON.stringify({ summary, rows }, null, 2) + '\n')
    ok('back-test rows for every lead and level', rows.length === 20)
  } finally {
    try { await q(c, 'gusto', 'rollback') } catch { /* */ }
    await c.end()
  }
}

/** forecast-4: CALIBRATE THE RANGE on Gusto's past markets (READ ONLY, as --backtest-gusto) and the made-up history (scripts/_forecast-madeup.cjs),
 *  each weighted equally; then the before (forecast-3's range) and after figures per dataset and lead. Error and width figures only. */
async function calibrate() {
  const L = await lib()
  const c = await connect('calibrate')
  let gusto
  try {
    await q(c, 'calibrate', 'begin read only')
    const t = await truckRow(c, 'calibrate', GUSTO)
    if (!t) die('no such truck')
    gusto = (await L.loadHistory(pgDb(c, 'calibrate-read'), { id: t.id, preorder_open_rule: t.preorder_open_rule }, t.tz, new Date(), '2000-01-01', '2100-01-01')).history
  } finally { try { await q(c, 'calibrate', 'rollback') } catch { /* */ } await c.end() }
  const madeUp = require('./_forecast-madeup.cjs').madeUpHistory(L.MK, L.FC)
  const leads = [72, 24, 3]
  const records = [...L.calibrationRecords('gusto', gusto, leads), ...L.calibrationRecords('madeUp', madeUp, leads)]
  const cal = L.calibrateRange(records)
  const model = { multiplier: cal.multiplier, smallFactor: cal.smallFactor }
  const table = {}
  for (const [name, h] of [['gusto', gusto], ['madeUp', madeUp]]) {
    const before = L.backtest(h, { leads, levels: ['auto'], range: 'forecast3' }), after = L.backtest(h, { leads, levels: ['auto'], range: model })
    table[name] = leads.map(lead => { const b = before.find(r => r.lead === lead), a = after.find(r => r.lead === lead)
      return { lead, n: a.n, before: { inRange: b.inRange, width: b.width, relWidth: b.relWidth }, after: { inRange: a.inRange, width: a.width, relWidth: a.relWidth }, mae: a.mae, wape: a.wape } })
  }
  const bySize = {}
  for (const d of ['gusto', 'madeUp']) for (const big of [true, false]) {
    const rs = records.filter(r => r.dataset === d && (r.markets >= 5) === big)
    const s = L.scoreRange(rs, model)
    bySize[`${d}_${big ? 'atLeast5' : 'under5'}`] = { n: s.n, inRange: s.inRange == null ? null : Math.round(s.inRange * 100), width: s.width == null ? null : Math.round(s.width * 10) / 10 }
  }
  const alternatives = {}
  for (const [who, m] of Object.entries(cal.alone)) {
    alternatives[who] = { model: m }
    for (const d of ['gusto', 'madeUp']) for (const big of [true, false]) {
      const sc = L.scoreRange(records.filter(r => r.dataset === d && (r.markets >= 5) === big), m)
      alternatives[who][`${d}_${big ? 'atLeast5' : 'under5'}`] = { inRange: sc.inRange == null ? null : Math.round(sc.inRange * 100), width: sc.width == null ? null : Math.round(sc.width * 10) / 10 }
    }
  }
  const out = { chosen: model, alternatives, target: cal.target, smallFactorUnconstrained: cal.smallFactorUnconstrained, alone: cal.alone, records: cal.records, byDatasetAndLead: table, bySampleSize: bySize }
  fs.mkdirSync(path.join(REPO, 'docs/forecast-4'), { recursive: true })
  fs.writeFileSync(path.join(REPO, 'docs/forecast-4/calibration.json'), JSON.stringify(out, null, 2) + '\n')
  say(`\n  calibration (error and width figures only):\n${JSON.stringify(out, null, 2).split('\n').map(l => '    ' + l).join('\n')}`)
  ok('a multiplier and a small-sample factor > 1 were chosen', model.multiplier > 0 && model.smallFactor > 1, model)
}

async function main() {
  const mode = process.argv[2]
  if (!['--proof', '--backtest-gusto', '--calibrate'].includes(mode)) die('usage: --proof | --backtest-gusto | --calibrate')
  URL_ = dbUrl()
  fs.mkdirSync(path.dirname(SQL_TXT), { recursive: true })
  fs.appendFileSync(SQL_TXT, `\n-- ════ scripts/forecast-3-proofs.cjs ${mode} — ${new Date().toISOString()} ════\n\n`)
  if (mode === '--proof') await proof(); else if (mode === '--calibrate') await calibrate(); else await backtestGusto()
  say(`\n${failed ? '🔴' : '✓'} forecast-3-proofs ${mode}: ${failed ? `${failed} failed` : 'all passed'}`)
  process.exit(failed ? 1 : 0)
}
main().catch(e => die(e && e.stack ? e.stack : String(e)))
