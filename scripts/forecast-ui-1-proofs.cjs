#!/usr/bin/env node
// scripts/forecast-ui-1-proofs.cjs — 🔴 forecast-ui-1's runs against the LIVE database (24 December 2026; docs/forecast-ui-1-report.md). In
// harnesses.json's `operational_refused` group: no sweep ever runs it. READ ONLY: one READ ONLY transaction, ended by ROLLBACK.
//
//   npx -y -p pg@8.13.1 node scripts/forecast-ui-1-proofs.cjs --backtest
//        Pizzeria Gusto's past markets (read-only, as agreed for forecasting) and the made-up history (scripts/_forecast-madeup.cjs):
//        1. calibrates model 2's two ranges (orders; dishes) as forecast-4/-5 did → docs/forecast-ui-1/calibration.json;
//        2. the rolling back-test of the historical average, model 1 and model 2 (with those ranges) on the orders total and on dishes, at
//           72 / 24 / 3 / 0 h → docs/forecast-ui-1/backtest.json; and the same with each of model 2's new rules switched off (which rule
//           earns its place).
//        ERROR FIGURES ONLY: no order, dish, venue, date or customer value is printed or saved (Dominic, 29 Nov).
// 🔴 SAFEGUARDS: statement_timeout 10 s and lock_timeout 2 s; anything but a SELECT / BEGIN READ ONLY / ROLLBACK / SET is refused before it is
//    sent; every statement is appended to docs/forecast-ui-1/sql.txt.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/forecast-ui-1')
const SQL_TXT = path.join(OUT, 'sql.txt')
const GUSTO = ['pizzeria', 'gusto'].join('-')

let URL_ = null
const say = (...a) => console.log(...a)
function die(msg) { console.error(`forecast-ui-1-proofs: ${URL_ ? scrub(msg, URL_) : msg}`); process.exit(2) }

async function q(c, tag, sql, params = []) {
  const bare = sql.replace(/--[^\n]*/g, '').trim().toLowerCase()
  if (!/^(select|begin read only|rollback|set )/.test(bare)) die(`refusing a statement that is not read-only (${tag}): ${bare.slice(0, 60)}`)
  fs.appendFileSync(SQL_TXT, `-- [${tag}]\n${sql.trim()}${params.length ? `\n-- params ${JSON.stringify(params).slice(0, 300)}` : ''};\n\n`)
  return c.query(sql, params)
}
async function connect(tag) {
  const { Client, types } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(URL_), ssl: { rejectUnauthorized: false }, application_name: `forecast-ui-1-proofs ${tag} (Claude Code)`,
    types: { getTypeParser: (oid, fmt) => (oid === 1082 ? v => v : oid === 1184 ? v => new Date(v.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')).toISOString() : types.getTypeParser(oid, fmt)) } })
  await c.connect()
  await q(c, tag, "set statement_timeout = '10s'")
  await q(c, tag, "set lock_timeout = '2s'")
  return c
}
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
        return q(c, tag, sql, params).then(r => ({ data: r.rows, error: null }), e => ({ data: null, error: { message: scrub(e.message, URL_) } })).then(res, rej)
      },
    }
    return b
  } }
}
async function lib() {
  const kit = require('./_render-kit.cjs')({ cacheTag: 'forecast-ui-1-proofs' })
  return kit.bundle('forecast-ui-1-proofs-lib', ["export { loadHistory } from '@/lib/forecast/outlook'",
    "export { compareModels, calibrationRecords2, calibrateRange2 } from '@/lib/forecast/backtest'",
    "export * as MK from '@/lib/forecast/markets'", "export * as FC from '@/lib/forecast/forecast'", "export * as F2 from '@/lib/forecast/forecast2'"].join('\n'))
}

async function backtest() {
  const L = await lib()
  const c = await connect('backtest')
  let gusto
  try {
    await q(c, 'backtest', 'begin read only')
    const t = (await q(c, 'backtest', `select t.id, t.preorder_open_rule, t.country,
  case when nullif(t.timezone, '') is not null then t.timezone else (select cs.default_timezone from public.country_settings cs where cs.country_code = t.country) end as tz
from public.trucks t where t.id = $1`, [GUSTO])).rows[0]
    if (!t) die('no such truck')
    gusto = (await L.loadHistory(pgDb(c, 'backtest-read'), { id: t.id, preorder_open_rule: t.preorder_open_rule, country: t.country }, t.tz, new Date(), '2000-01-01', '2100-01-01')).history
  } finally { try { await q(c, 'backtest', 'rollback') } catch { /* */ } await c.end() }
  const madeUp = require('./_forecast-madeup.cjs').madeUpHistory(L.MK, L.FC)
  const leads = [72, 24, 3]

  // 1 · calibrate model 2's ranges.
  const recs = [...L.calibrationRecords2('gusto', gusto, leads), ...L.calibrationRecords2('madeUp', madeUp, leads)]
  const orders = L.calibrateRange2(recs, 'orders', { from: 'gusto', smallFrom: 'gusto' })
  const dishes = L.calibrateRange2(recs, 'dishes', { from: 'gusto', smallFrom: 'gusto' })
  const r = x => (x == null ? null : { n: x.n, inRange: Math.round(x.inRange * 100), width: Math.round(x.width * 10) / 10 })
  const cal = { orders: { multiplier: orders.multiplier, smallFactor: orders.smallFactor, smallFactorUnconstrained: orders.smallFactorUnconstrained,
      figures: Object.fromEntries(Object.entries(orders.figures).map(([d, f]) => [d, { atLeast5: r(f.large), under5: r(f.small), all: r(f.all) }])) },
    dishes: { multiplier: dishes.multiplier, smallFactor: dishes.smallFactor, smallFactorUnconstrained: dishes.smallFactorUnconstrained,
      figures: Object.fromEntries(Object.entries(dishes.figures).map(([d, f]) => [d, { atLeast5: r(f.large), under5: r(f.small), all: r(f.all) }])) },
    records: { gusto: recs.filter(x => x.dataset === 'gusto').length, madeUp: recs.filter(x => x.dataset === 'madeUp').length } }
  fs.writeFileSync(path.join(OUT, 'calibration.json'), JSON.stringify(cal, null, 2) + '\n')
  say(`calibration: ${JSON.stringify(cal)}`)

  // 2 · the three models, with model 2 on the calibrated ranges.
  const v2 = { ordersRange: { multiplier: orders.multiplier, smallFactor: orders.smallFactor }, dishRange: { multiplier: dishes.multiplier, smallFactor: dishes.smallFactor } }
  const out = { gusto: L.compareModels(gusto, { leads: [72, 24, 3, 0], v2 }), madeUp: L.compareModels(madeUp, { leads: [72, 24, 3, 0], v2 }) }
  // Which of model 2's rules earns its place: each switched off in turn (Gusto, at 24 h and 3 h; model 2 rows only).
  const ablation = {}
  for (const rule of ['kind', 'recency', 'soldOut', 'hours', 'unusual']) {
    ablation[rule] = L.compareModels(gusto, { leads: [24, 3], v2: { ...v2, rules: { [rule]: false } } }).filter(x => x.model === 'v2')
  }
  out.gustoWithoutEachRule = ablation
  const summary = {
    markets: gusto.length, withStartAndOrders: gusto.filter(h => h.startMs != null && h.lines.length).length,
    soldOutLogged: gusto.filter(h => Object.keys(h.stockEvents || {}).length).length, onPitch: gusto.filter(h => h.pitchId).length,
  }
  fs.writeFileSync(path.join(OUT, 'backtest.json'), JSON.stringify({ summary, calibration: { orders: v2.ordersRange, dishes: v2.dishRange }, rows: out }, null, 2) + '\n')
  say(`summary: ${JSON.stringify(summary)}`)
  for (const [name, rows0] of Object.entries(out)) {
    const rows = Array.isArray(rows0) ? rows0 : Object.entries(rows0).flatMap(([rule, rs]) => rs.map(x => ({ ...x, model: `-${rule}` })))
    say(`\n  ${name}: lead model    measure  n    MAE    bias  cover%  width  width/actual%`)
    for (const x of rows) say(`    ${String(x.lead).padStart(3)}h ${x.model.padEnd(8)} ${x.measure.padEnd(7)} ${String(x.n).padStart(4)} ${String(x.mae).padStart(6)} ${String(x.bias).padStart(6)} ${String(x.coverage).padStart(6)} ${String(x.width).padStart(6)} ${String(x.relWidth).padStart(6)}`)
  }
}

/** --explore: model 2 variants on Gusto (read-only), MAE / bias / coverage of orders and dishes at 24 h and 3 h — to choose thresholds by
 *  evidence. Figures only. */
async function explore() {
  const L = await lib()
  const c = await connect('explore')
  let gusto
  try {
    await q(c, 'explore', 'begin read only')
    const t = (await q(c, 'explore', `select t.id, t.preorder_open_rule, t.country,
  case when nullif(t.timezone, '') is not null then t.timezone else (select cs.default_timezone from public.country_settings cs where cs.country_code = t.country) end as tz
from public.trucks t where t.id = $1`, [GUSTO])).rows[0]
    gusto = (await L.loadHistory(pgDb(c, 'explore-read'), { id: t.id, preorder_open_rule: t.preorder_open_rule, country: t.country }, t.tz, new Date(), '2000-01-01', '2100-01-01')).history
  } finally { try { await q(c, 'explore', 'rollback') } catch { /* */ } await c.end() }
  const variants = JSON.parse(process.argv[3] || '{}')
  for (const [name, v2] of Object.entries(variants)) {
    const rows = L.compareModels(gusto, { leads: [24, 3], v2 })
    const pick = (m, meas, lead) => rows.find(x => x.model === m && x.measure === meas && x.lead === lead)
    const f = x => `${x.mae}/${x.bias}/${x.coverage}%/${x.relWidth}%`
    say(`${name.padEnd(22)} n=${pick('v2', 'orders', 24).n}  v1 o24 ${f(pick('v1', 'orders', 24))} d24 ${f(pick('v1', 'dishes', 24))} | v2 o24 ${f(pick('v2', 'orders', 24))} o3 ${f(pick('v2', 'orders', 3))} d24 ${f(pick('v2', 'dishes', 24))} d3 ${f(pick('v2', 'dishes', 3))}`)
  }
}

async function main() {
  const mode = process.argv[2]
  if (mode === '--explore') { URL_ = dbUrl(); fs.mkdirSync(OUT, { recursive: true }); await explore(); process.exit(0) }
  if (mode !== '--backtest') die('usage: --backtest | --explore <variants json>')
  URL_ = dbUrl()
  fs.mkdirSync(OUT, { recursive: true })
  fs.appendFileSync(SQL_TXT, `\n-- ════ scripts/forecast-ui-1-proofs.cjs ${mode} — ${new Date().toISOString()} ════\n\n`)
  await backtest()
  process.exit(0)
}
main().catch(e => die(e && e.stack ? e.stack : String(e)))
