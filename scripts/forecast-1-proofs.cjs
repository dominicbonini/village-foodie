#!/usr/bin/env node
// scripts/forecast-1-proofs.cjs — 🔴 forecast-1's PROOFS AGAINST THE LIVE DATABASE, EVERY TRANSACTION ROLLED BACK (Dominic approved,
// 29 November 2026; docs/forecast-1-report.md). In harnesses.json's `operational_refused` group: no sweep ever runs it.
//
//   npx -y -p pg@8.13.1 node scripts/forecast-1-proofs.cjs --preflight supabase/migrations/20261151_forecast_1.sql
//        ONE transaction, ending in ROLLBACK: a timing of three writes WITHOUT the triggers; the migration's statements (begin / commit /
//        notify / its lock_timeout taken out); one write of every logged kind and the log rows each made; writes that change nothing
//        watched (log nothing); online-order stock-limit writes as service_role; the log table renamed away, then a stock and a menu write
//        that still succeed with a WARNING; the same timing WITH the triggers.
//   npx -y -p pg@8.13.1 node scripts/forecast-1-proofs.cjs --check
//        After the migration is applied: the same writes against the LIVE triggers, in one transaction ending in ROLLBACK; then the log
//        must still hold 0 rows for every truck.
//
// 🔴 THE SAFEGUARDS (the rollback-proof method, manual standing rule V16.35):
//   • ONE TRUCK — test-kitchen (id `test-truck`); it refuses to start unless that truck exists, has slug test-kitchen and is NOT a customer.
//     Every write names it (or a row created inside the transaction for it).
//   • NEVER COMMITS — a COMMIT in any statement is refused before it is sent; every transaction ends in ROLLBACK, in a finally.
//   • SHORT TIMEOUTS — statement_timeout 10 s (the timing loops), lock_timeout 2 s: it never queues long for a lock on a live table.
//   • BEFORE AND AFTER FINGERPRINTS of test-kitchen's rows in every watched table (counts and md5), which must be identical.
//   • EVERY STATEMENT is printed and appended to docs/forecast-1/sql.txt.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const TRUCK = 'test-truck'          // test-kitchen
const SQL_TXT = path.join(REPO, 'docs/forecast-1/sql.txt')
const N = 2000                      // timing iterations

let URL_ = null
let failed = 0
let notices = []
const say = (...a) => console.log(...a)
const ok = (label, cond, detail) => { if (cond) say(`  ✓ ${label}`); else { failed++; say(`  🔴 ${label}${detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 900)}` : ''}`) } }
function die(msg) { console.error(`forecast-1-proofs: ${URL_ ? scrub(msg, URL_) : msg}`); process.exit(2) }
const lit = s => `'${String(s).replace(/'/g, "''")}'`
const uuid = s => { if (!/^[0-9a-f-]{36}$/.test(String(s))) die(`not a uuid: ${s}`); return `'${s}'` }

async function q(c, tag, sql, params = []) {
  if (/\bcommit\b/i.test(sql.replace(/--[^\n]*/g, ''))) die(`refusing to send a COMMIT (${tag})`)
  const shown = `${sql.trim()}${params.length ? `\n-- params ${JSON.stringify(params)}` : ''}`
  say(`SQL [${tag}]>\n${shown}`)
  fs.appendFileSync(SQL_TXT, `-- [${tag}]\n${shown}${/;\s*$/.test(shown) ? '' : ';'}\n\n`)
  return c.query(sql, params)
}

async function connect(tag) {
  const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(URL_), ssl: { rejectUnauthorized: false }, application_name: `forecast-1-proofs ${tag} (Claude Code)` })
  c.on('notice', n => { const m = scrub(n.message, URL_); notices.push(`${n.severity}: ${m}`); say(`  notice [${tag}] ${n.severity}: ${m}`) })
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
  const r = await q(c, 'guard', 'select id, slug, is_customer from public.trucks where id = $1', [TRUCK])
  const t = r.rows[0]
  if (!t || t.slug !== 'test-kitchen' || t.is_customer !== false) die(`refusing: ${TRUCK} is not test-kitchen, or is a customer`)
  say(`  guard: ${t.id} (slug ${t.slug}, is_customer ${t.is_customer}) — test-kitchen only`)
}

/** test-kitchen's rows in every watched table: counts and md5. Read-only, rolled back. */
async function fingerprint(label) {
  return inRollback(`fingerprint-${label}`, async c => {
    await q(c, `fingerprint-${label}`, 'set transaction read only')
    const r = await q(c, `fingerprint-${label}`, `select
  (select count(*) from public.event_item_stock where truck_id = $1)::int as eis,
  (select md5(coalesce(string_agg(t::text, '|' order by t.event_id, t.item_name), '')) from public.event_item_stock t where t.truck_id = $1) as eis_md5,
  (select count(*) from public.event_category_stock where truck_id = $1)::int as ecs,
  (select md5(coalesce(string_agg(t::text, '|' order by t.event_id, t.category), '')) from public.event_category_stock t where t.truck_id = $1) as ecs_md5,
  (select count(*) from public.event_option_stock where truck_id = $1)::int as eos,
  (select count(*) from public.menu_items_db where truck_id = $1)::int as items,
  (select md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.menu_items_db t where t.truck_id = $1) as items_md5,
  (select md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.menu_categories t where t.truck_id = $1) as cats_md5,
  (select count(*) from public.modifier_groups where truck_id = $1)::int as groups,
  (select count(*) from public.modifier_options o join public.modifier_groups g on g.id = o.group_id where g.truck_id = $1)::int as options,
  (select count(*) from public.bundles_db where truck_id = $1)::int as bundles,
  (select md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.truck_events t where t.truck_id = $1) as events_md5,
  (select md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.truck_vans t where t.truck_id = $1) as vans_md5,
  to_regclass('public.forecast_change_log') is not null as log_exists`, [TRUCK])
    const row = r.rows[0]
    if (row.log_exists) row.log_rows = (await q(c, `fingerprint-${label}`, 'select count(*)::int as n from public.forecast_change_log')).rows[0].n
    say(`  fingerprint ${label}: ${JSON.stringify(row)}`)
    return row
  })
}

/** The fixtures: real test-kitchen rows to write to (inside the rolled-back transaction only). */
async function fixtures(c) {
  const one = async (tag, sql) => (await q(c, tag, sql, [TRUCK])).rows[0]
  const eis = await one('fixture', 'select event_id, item_name from public.event_item_stock where truck_id = $1 order by event_id, item_name limit 1')
  const ecs = await one('fixture', 'select event_id, category from public.event_category_stock where truck_id = $1 order by event_id, category limit 1')
  const item = await one('fixture', 'select id, name from public.menu_items_db where truck_id = $1 and is_active order by name limit 1')
  const free = (await q(c, 'fixture', `select m.name from public.menu_items_db m where m.truck_id = $1 and m.is_active
    and not exists (select 1 from public.event_item_stock s where s.event_id = $2 and s.item_name = m.name) order by m.name limit 2`, [TRUCK, eis.event_id])).rows.map(r => r.name)
  const cat = await one('fixture', 'select id, name from public.menu_categories where truck_id = $1 order by sort_order, id limit 1')
  const van = await one('fixture', 'select id from public.truck_vans where truck_id = $1 order by created_at, id limit 1')
  if (!eis || !ecs || !item || free.length < 2 || !cat || !van) die('test-kitchen is missing a fixture row')
  const f = { E: eis.event_id, I: eis.item_name, CE: ecs.event_id, C: ecs.category, M: item.id, MN: item.name, F1: free[0], F2: free[1], K: cat.id, V: van.id }
  say(`  fixtures: ${JSON.stringify(f)}`)
  return f
}

/** Three timed loops in one DO block each (N iterations): a watched stock write, an unwatched stock write, the order counter. */
async function timing(c, f, label) {
  const out = {}
  const loops = {
    stock_watched: `update public.event_item_stock set available = not available where event_id = ${uuid(f.E)} and item_name = ${lit(f.I)}`,
    stock_unwatched: `update public.event_item_stock set no_item_cap = not no_item_cap where event_id = ${uuid(f.E)} and item_name = ${lit(f.I)}`,
    order_counter: `perform public.increment_event_order_counter(${uuid(f.E)})`,
  }
  for (let round = 1; round <= 2; round++) {
    for (const [k, stmt] of Object.entries(loops)) {
      notices = []
      await q(c, `timing-${label}`, `do $t$ declare t0 timestamptz; i int; begin
  t0 := clock_timestamp();
  for i in 1..${N} loop ${stmt}; end loop;
  raise notice 'TIMING % ms', round((extract(epoch from clock_timestamp() - t0) * 1000)::numeric, 1);
end $t$`)
      const m = notices.map(n => /TIMING ([\d.]+) ms/.exec(n)).find(Boolean)
      if (round === 2) out[k] = m ? Number(m[1]) : null
    }
  }
  say(`  timing ${label} (n=${N}, second round): ${JSON.stringify(out)}`)
  return out
}

/** Every logged kind, the no-change writes, the online-order stock-limit writes. Returns nothing; asserts as it goes. */
async function proofs(c, f) {
  const mark = async () => (await q(c, 'mark', 'select coalesce(max(id), 0)::bigint as m from public.forecast_change_log')).rows[0].m
  const rowsSince = async (m, tag) => (await q(c, tag, `select kind, truck_id, event_id, ref_id, ref_name, old_value, new_value from public.forecast_change_log where id > $1 order by id`, [m])).rows
  const step = async (tag, sql, expect) => {
    const m = await mark()
    await q(c, tag, sql)
    const rows = await rowsSince(m, tag)
    say(`    log rows: ${JSON.stringify(rows)}`)
    const kinds = rows.map(r => r.kind)
    ok(`${tag}: logged ${expect.length ? expect.join(', ') : 'nothing'}`, JSON.stringify(kinds) === JSON.stringify(expect), kinds)
    return rows
  }
  const E = uuid(f.E), CE = uuid(f.CE), M = uuid(f.M), K = uuid(f.K), V = uuid(f.V), T = lit(TRUCK)

  say('\n── one write of every kind')
  let r = await step('dish_stock update (available)', `update public.event_item_stock set available = not available where event_id = ${E} and item_name = ${lit(f.I)}`, ['dish_stock'])
  ok('…its ref_id is the dish\'s id (looked up by name) and old/new hold available + stock_count',
    r[0]?.ref_name === f.I && r[0]?.old_value && 'stock_count' in r[0].old_value && r[0].old_value.available !== r[0].new_value.available, r[0])
  await step('dish_stock update (stock_count)', `update public.event_item_stock set stock_count = coalesce(stock_count, 0) + 7 where event_id = ${E} and item_name = ${lit(f.I)}`, ['dish_stock'])
  r = await step('dish_stock insert (sold out)', `insert into public.event_item_stock (truck_id, event_id, item_name, available, stock_count) values (${T}, ${E}, ${lit(f.F1)}, false, null)`, ['dish_stock'])
  ok('…old_value NULL, ref_id found', r[0]?.old_value === null && r[0]?.ref_id !== null, r[0])
  await step('dish_stock insert that says nothing (available true, no limit)', `insert into public.event_item_stock (truck_id, event_id, item_name, available, stock_count) values (${T}, ${E}, ${lit(f.F2)}, true, null)`, [])
  r = await step('dish_stock delete (the sold-out row)', `delete from public.event_item_stock where event_id = ${E} and item_name = ${lit(f.F1)}`, ['dish_stock'])
  ok('…new_value NULL', r[0]?.new_value === null, r[0])
  await step('dish_stock delete that says nothing', `delete from public.event_item_stock where event_id = ${E} and item_name = ${lit(f.F2)}`, [])

  await step('category_stock update', `update public.event_category_stock set stock_count = coalesce(stock_count, 0) + 3, available = not available where event_id = ${CE} and category = ${lit(f.C)}`, ['category_stock'])
  await step('category_stock insert + delete', `insert into public.event_category_stock (truck_id, event_id, category, available) values (${T}, ${CE}, 'forecast-1 proof category', false);
delete from public.event_category_stock where event_id = ${CE} and category = 'forecast-1 proof category'`, ['category_stock', 'category_stock'])

  // An option and a deal, created inside this transaction (test-kitchen has none).
  const mSetup = await mark()
  const g1 = (await q(c, 'option setup', `insert into public.modifier_groups (truck_id, name) values (${T}, 'forecast-1 proof group') returning id`)).rows[0].id
  const o1 = (await q(c, 'option setup', `insert into public.modifier_options (group_id, name, price_adjustment) values (${uuid(g1)}, 'forecast-1 proof option', 0.5) returning id`)).rows[0].id
  ok('option setup: creating a group and an option logs nothing', (await rowsSince(mSetup, 'option setup')).length === 0)
  await step('option_stock insert (sold out at this market)', `insert into public.event_option_stock (truck_id, event_id, option_id, available) values (${T}, ${E}, ${uuid(o1)}, false)`, ['option_stock'])
  await step('option_stock update (stock_count)', `update public.event_option_stock set stock_count = 3 where event_id = ${E} and option_id = ${uuid(o1)}`, ['option_stock'])
  await step('option_stock delete', `delete from public.event_option_stock where event_id = ${E} and option_id = ${uuid(o1)}`, ['option_stock'])
  await step('option_stock insert that says nothing (follow the menu)', `insert into public.event_option_stock (truck_id, event_id, option_id) values (${T}, ${E}, ${uuid(o1)});
delete from public.event_option_stock where event_id = ${E} and option_id = ${uuid(o1)}`, [])

  await step('dish_default', `update public.menu_items_db set default_stock = coalesce(default_stock, 0) + 5 where id = ${M}`, ['dish_default'])
  r = await step('dish_rename', `update public.menu_items_db set name = name || ' (forecast-1 proof)' where id = ${M}`, ['dish_rename'])
  ok('…old_value is the old name, new_value the new', r[0]?.old_value === f.MN && r[0]?.new_value === `${f.MN} (forecast-1 proof)`, r[0])
  await step('dish_active', `update public.menu_items_db set is_active = false where id = ${M}`, ['dish_active'])
  await step('one update changing all three (Menu\'s upsert_item writes every column)', `update public.menu_items_db set name = ${lit(f.MN)}, default_stock = null, is_active = true, updated_at = now() where id = ${M}`, ['dish_default', 'dish_rename', 'dish_active'])
  await step('category_default', `update public.menu_categories set default_stock = coalesce(default_stock, 0) + 4 where id = ${K}`, ['category_default'])
  await step('option_default', `update public.modifier_options set available = false, stock_count = 4 where id = ${uuid(o1)}`, ['option_default'])
  await step('option_rename', `update public.modifier_options set name = 'forecast-1 proof option, renamed' where id = ${uuid(o1)}`, ['option_rename'])
  r = await step('option_delete', `delete from public.modifier_options where id = ${uuid(o1)}`, ['option_delete'])
  ok('…truck_id found through its group; old_value keeps name and group', r[0]?.truck_id === TRUCK && r[0]?.old_value?.name === 'forecast-1 proof option, renamed' && r[0]?.old_value?.group_id === g1, r[0])
  const o2 = (await q(c, 'option setup', `insert into public.modifier_options (group_id, name) values (${uuid(g1)}, 'forecast-1 proof option 2') returning id`)).rows[0].id
  r = await step('option_delete through its group\'s deletion (cascade)', `delete from public.modifier_groups where id = ${uuid(g1)}`, ['option_delete'])
  ok('…logged with truck_id NULL (the group is already gone) and the group id kept', r[0]?.ref_id === o2 && r[0]?.truck_id === null && r[0]?.old_value?.group_id === g1, r[0])
  const b1 = (await q(c, 'deal setup', `insert into public.bundles_db (truck_id, name, bundle_price) values (${T}, 'forecast-1 proof deal', 9.5) returning id`)).rows[0].id
  await step('deal_rename', `update public.bundles_db set name = 'forecast-1 proof deal, renamed' where id = ${uuid(b1)}`, ['deal_rename'])
  r = await step('market_pause (paused_until)', `update public.truck_events set paused_until = now() + interval '15 minutes' where id = ${E}`, ['market_pause'])
  ok('…event_id is the market', r[0]?.event_id === f.E, r[0])
  await step('market_pause (online_paused_until)', `update public.truck_events set online_paused_until = now() + interval '10 minutes' where id = ${E}`, ['market_pause'])
  await step('van_pause', `update public.truck_vans set paused_until = now() + interval '5 minutes', online_paused_until = now() + interval '5 minutes' where id = ${V}`, ['van_pause'])

  say('\n── writes that change nothing watched')
  await step('menu item: upsert_item-shaped update, same name / limit / switch, new description', `update public.menu_items_db set name = name, default_stock = default_stock, is_active = is_active, description = coalesce(description, '') || '', price = price, updated_at = now() where id = ${M}`, [])
  await step('dish stock: same values, plus the unwatched no_item_cap', `update public.event_item_stock set available = available, stock_count = stock_count, no_item_cap = not no_item_cap where event_id = ${E} and item_name = ${lit(f.I)}`, [])
  await step('dish stock: the dashboard\'s upsert (set_item_availability) with the value it already has', `insert into public.event_item_stock as s (truck_id, event_id, item_name, available)
  select truck_id, event_id, item_name, available from public.event_item_stock where event_id = ${E} and item_name = ${lit(f.I)}
  on conflict (event_id, item_name) do update set truck_id = excluded.truck_id, available = excluded.available`, [])
  await step('the order path: increment_event_order_counter on the market', `select public.increment_event_order_counter(${E})`, [])
  await step('market: notes and updated_at', `update public.truck_events set notes = notes, updated_at = now() where id = ${E}`, [])
  await step('van: the heartbeat', `update public.truck_vans set last_heartbeat_at = now() where id = ${V}`, [])
  await step('category: sort order', `update public.menu_categories set sort_order = sort_order where id = ${K}`, [])
  await step('deal: price', `update public.bundles_db set bundle_price = 10 where id = ${uuid(b1)}`, [])

  say('\n── an online order\'s stock-limit writes (lib/stock-availability.ts enforceStockLimits), as service_role')
  await q(c, 'enforce setup', `update public.event_item_stock set available = true where event_id = ${E} and item_name = ${lit(f.I)}`)
  const m0 = await mark()
  await q(c, 'enforce', 'set local role service_role')
  const up = await q(c, 'enforce: markUnavailable, existing row', `update public.event_item_stock set available = false where truck_id = ${T} and event_id = ${E} and item_name = ${lit(f.I)}`)
  const ins = await q(c, 'enforce: markUnavailable, new row', `insert into public.event_item_stock (truck_id, event_id, item_name, available, stock_count) values (${T}, ${E}, ${lit(f.F1)}, false, null)`)
  await q(c, 'enforce', 'reset role')
  const er = await rowsSince(m0, 'enforce')
  say(`    log rows: ${JSON.stringify(er)}`)
  ok('enforceStockLimits\' update and insert both succeed as service_role (1 row each) and each logs dish_stock',
    up.rowCount === 1 && ins.rowCount === 1 && JSON.stringify(er.map(x => x.kind)) === '["dish_stock","dish_stock"]', { up: up.rowCount, ins: ins.rowCount, er })
}

/** The log made to fail (renamed away): a stock write and a menu write still succeed, each with a WARNING. Pre-flight only. */
async function failureProof(c, f) {
  say('\n── a logging failure cannot block a write')
  await q(c, 'failure', 'alter table public.forecast_change_log rename to forecast_change_log_away')
  notices = []
  const s = await q(c, 'failure: stock write', `update public.event_item_stock set available = not available where event_id = ${uuid(f.E)} and item_name = ${lit(f.I)} returning available`)
  const sN = notices.filter(n => /forecast_log_change: not logged/.test(n))
  notices = []
  const m = await q(c, 'failure: menu write', `update public.menu_items_db set name = name || ' (failure proof)' where id = ${uuid(f.M)} returning name`)
  const mN = notices.filter(n => /forecast_log_change: not logged/.test(n))
  ok('the stock write succeeded (1 row) with a WARNING', s.rowCount === 1 && sN.length === 1 && /^WARNING/.test(sN[0]), { rows: s.rowCount, sN })
  ok('the menu write succeeded (1 row, the new name stored) with a WARNING', m.rowCount === 1 && /\(failure proof\)$/.test(m.rows[0].name) && mN.length === 1 && /^WARNING/.test(mN[0]), { rows: m.rowCount, mN })
  await q(c, 'failure', 'alter table public.forecast_change_log_away rename to forecast_change_log')
}

/** 🔴 THE FAIR TIMING, AND IT LOCKS NO LIVE TABLE. The pre-flight's timing updated ONE row thousands of times in one transaction, so
 * its later loops were slowed by that row's growing version chain (the unwatched write and the order counter slowed as much as the
 * watched write, though the trigger never runs for them). Here: the log table and the function only (no trigger on any public table),
 * then TEMPORARY copies of event_item_stock and truck_events (same names, so the function takes the same branch), and every measurement
 * starts on a FRESH row: three rounds of [without the trigger] then [with it], median reported. All rolled back. */
async function fairTiming(rel) {
  const body = fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/--[^\n]*/g, '').replace(/^\s*set lock_timeout[^;]*;/im, '')
    .replace(/^\s*begin;\s*$/im, '').replace(/^\s*commit;\s*$/im, '').replace(/^\s*notify pgrst[^;]*;/im, '')
  const withoutTriggers = body.replace(/create trigger[\s\S]*?;/gi, '')
  if (/create trigger/i.test(withoutTriggers) || !/create function public\.forecast_log_change/.test(withoutTriggers)) die('could not take the triggers out of the migration')
  return inRollback('timing', async c => {
    const f = await fixtures(c)
    if (!(await q(c, 'timing', "select to_regclass('public.forecast_change_log') is null as fresh")).rows[0].fresh) die('the log table already exists — run --timing before applying')
    await q(c, 'timing: the log table and the function only', withoutTriggers)
    await q(c, 'timing', 'create temp table event_item_stock (like public.event_item_stock including all)')
    await q(c, 'timing', 'create temp table truck_events (like public.truck_events including defaults)')
    await q(c, 'timing', 'create index on pg_temp.truck_events (id)')
    const on = `create trigger forecast_log_upd after update of available, stock_count on pg_temp.event_item_stock for each row
  when (old.available is distinct from new.available or old.stock_count is distinct from new.stock_count) execute function public.forecast_log_change();
create trigger forecast_log_upd after update of paused_until, online_paused_until on pg_temp.truck_events for each row
  when (old.paused_until is distinct from new.paused_until or old.online_paused_until is distinct from new.online_paused_until) execute function public.forecast_log_change()`
    const off = 'drop trigger forecast_log_upd on pg_temp.event_item_stock; drop trigger forecast_log_upd on pg_temp.truck_events'
    const res = { stock_watched: { without: [], with: [] }, stock_unwatched: { without: [], with: [] }, order_counter: { without: [], with: [] } }
    // Each loop updates N DIFFERENT rows, each once, inserted just before it (by index), so no row's version chain grows and the
    // two phases measure the same work.
    const run = async (kind, phase, round) => {
      const key = `r${round}-${phase}-${kind}`
      notices = []
      if (kind === 'order_counter') {
        await q(c, 'timing', `insert into pg_temp.truck_events select e.* from public.truck_events e, generate_series(1, ${N}) where e.id = ${uuid(f.E)};
update pg_temp.truck_events set id = gen_random_uuid(), venue_name = ${lit(key)} where id = ${uuid(f.E)}`)
        await q(c, 'timing', `do $t$ declare t0 timestamptz; i int; ids uuid[]; begin
  select array_agg(id) into ids from pg_temp.truck_events where venue_name = ${lit(key)};
  t0 := clock_timestamp();
  for i in 1..${N} loop update pg_temp.truck_events set order_counter = order_counter + 1 where id = ids[i]; end loop;
  raise notice 'TIMING ${key} % ms', round((extract(epoch from clock_timestamp() - t0) * 1000)::numeric, 1);
end $t$`)
      } else {
        await q(c, 'timing', `insert into pg_temp.event_item_stock (truck_id, event_id, item_name, available)
  select ${lit(TRUCK)}, ${uuid(f.E)}, ${lit(key)} || '-' || g, true from generate_series(1, ${N}) g`)
        const col = kind === 'stock_watched' ? 'available = not available' : 'no_item_cap = not no_item_cap'
        await q(c, 'timing', `do $t$ declare t0 timestamptz; i int; begin
  t0 := clock_timestamp();
  for i in 1..${N} loop update pg_temp.event_item_stock set ${col} where event_id = ${uuid(f.E)} and item_name = ${lit(key)} || '-' || i; end loop;
  raise notice 'TIMING ${key} % ms', round((extract(epoch from clock_timestamp() - t0) * 1000)::numeric, 1);
end $t$`)
      }
      const m = notices.map(n => /TIMING \S+ ([\d.]+) ms/.exec(n)).find(Boolean)
      res[kind][phase].push(m ? Number(m[1]) : null)
    }
    for (let round = 1; round <= 3; round++) {
      for (const k of Object.keys(res)) await run(k, 'without', round)
      await q(c, 'timing', on)
      for (const k of Object.keys(res)) await run(k, 'with', round)
      await q(c, 'timing', off)
    }
    const logged = (await q(c, 'timing', 'select kind, count(*)::int as n from public.forecast_change_log group by kind')).rows
    say(`  log rows written by the timed loops (rolled back): ${JSON.stringify(logged)}`)
    ok(`the watched loops logged ${3 * N} dish_stock rows; nothing else logged`, JSON.stringify(logged) === JSON.stringify([{ kind: 'dish_stock', n: 3 * N }]), logged)
    const med = a => [...a].sort((x, y) => x - y)[1]
    const us = ms => Math.round(ms / N * 1000 * 10) / 10
    const table = Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { without_ms: v.without, with_ms: v.with, median_us_per_write: `${us(med(v.without))} → ${us(med(v.with))} (+${Math.round((us(med(v.with)) - us(med(v.without))) * 10) / 10})` }]))
    say(`\n── fair timing (n=${N} per loop, 3 rounds, fresh row each): ${JSON.stringify(table, null, 1)}`)
    return table
  })
}

async function main() {
  const args = process.argv.slice(2)
  const mode = args[0]
  if (mode === '--timing') {
    URL_ = dbUrl()
    fs.appendFileSync(SQL_TXT, `\n-- ════ scripts/forecast-1-proofs.cjs --timing — ${new Date().toISOString()} ════\n\n`)
    { const c = await connect('guard'); try { await guard(c) } finally { await c.end() } }
    const before = await fingerprint('before')
    await fairTiming(args[1])
    const after = await fingerprint('after')
    ok('test-kitchen\'s rows are exactly as before', JSON.stringify(before) === JSON.stringify(after), { before, after })
    say(`\n${failed ? '🔴' : '✓'} forecast-1-proofs --timing: ${failed ? `${failed} failed` : 'all passed'}`)
    process.exit(failed ? 1 : 0)
  }
  if (!['--preflight', '--check'].includes(mode)) die('usage: --preflight <supabase/migrations/…sql> | --timing <…sql> | --check')
  URL_ = dbUrl()
  fs.mkdirSync(path.dirname(SQL_TXT), { recursive: true })
  fs.appendFileSync(SQL_TXT, `\n-- ════ scripts/forecast-1-proofs.cjs ${mode} — ${new Date().toISOString()} ════\n\n`)

  { const c = await connect('guard'); try { await guard(c) } finally { await c.end() } }
  const before = await fingerprint('before')

  if (mode === '--preflight') {
    const rel = args[1]
    if (!rel || !/^supabase\/migrations\/[^/]+\.sql$/.test(rel)) die('--preflight needs the migration file')
    if (before.log_exists) die('the log table already exists — this is the pre-flight; use --check')
    const body = fs.readFileSync(path.join(REPO, rel), 'utf8').replace(/--[^\n]*/g, '').replace(/^\s*set lock_timeout[^;]*;/im, '')
      .replace(/^\s*begin;\s*$/im, '').replace(/^\s*commit;\s*$/im, '').replace(/^\s*notify pgrst[^;]*;/im, '')
    const t = await inRollback('preflight', async c => {
      const f = await fixtures(c)
      const without = await timing(c, f, 'without the triggers')
      const t0 = Date.now()
      await q(c, 'migration', body)
      say(`  migration statements ran inside the transaction (${Date.now() - t0} ms)`)
      ok('the log starts empty', (await q(c, 'check', 'select count(*)::int as n from public.forecast_change_log')).rows[0].n === 0)
      await proofs(c, f)
      await failureProof(c, f)
      const withT = await timing(c, f, 'with the triggers')
      return { without, withT }
    })
    const per = (ms) => ms == null ? null : Math.round(ms / N * 1000 * 10) / 10   // µs per write
    say(`\n── timing (µs per write, n=${N}): ${Object.keys(t.without).map(k => `${k} ${per(t.without[k])} → ${per(t.withT[k])}`).join(' · ')}`)
  } else {
    if (!before.log_exists) die('the log table does not exist — apply the migration first')
    await inRollback('check', async c => {
      const f = await fixtures(c)
      await proofs(c, f)
    })
  }

  const after = await fingerprint('after')
  ok('test-kitchen\'s rows are exactly as before (counts and md5 in every watched table; the log as before)', JSON.stringify(before) === JSON.stringify(after), { before, after })
  if (mode === '--preflight') ok('the log table does not exist after the rollback', after.log_exists === false)
  else ok('the log still holds 0 rows', after.log_rows === 0, after.log_rows)
  say(`\n${failed ? '🔴' : '✓'} forecast-1-proofs ${mode}: ${failed ? `${failed} failed` : 'all passed'}`)
  process.exit(failed ? 1 : 0)
}

main().catch(e => die(e && e.stack ? e.stack : String(e)))
