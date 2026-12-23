#!/usr/bin/env node
// scripts/_demo-currency-fix-pnksj3.cjs — demo-currency Step 4 (23 December 2026, docs/demo-currency-report.md §4): moves the ONE
// demo truck demo-pnksj3gkv1t4ppgvwn7x9zfdwb (Demo Kitchen (pnksj3), built as FR/EUR from a CFP-franc menu) to New Caledonia,
// KEEPING ITS PRICES AS PRINTED (2200–3400 = CFP francs). Rule (lib/menu-currency.ts): the menu's franc, no recorded IP country, the
// menu's own hint "Calédonienne" → NC. One transaction, guarded on the demo's id, its demo session and its current FR/EUR state, so
// a second run changes nothing. Run once, by hand:
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_demo-currency-fix-pnksj3.cjs
// The undo is in the report ("Undo (only if Dominic asks)").
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const ID = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb'
const NOTE = 'corrected by hand 23 Dec 2026 (demo-currency Step 4): menu in XPF (printed "F", hint NC "Calédonienne"); built as FR/EUR → moved to NC (XPF), prices kept as printed'

const STEPS = [
  [`update public.trucks set country = 'NC', currency = 'XPF', timezone = 'Pacific/Noumea'
     where id = $1 and country = 'FR' and currency = 'EUR'
       and exists (select 1 from public.demo_sessions s where s.truck_id = trucks.id)`, [ID]],
  [`update public.orders set currency = 'XPF' where truck_id = $1 and currency = 'EUR'`, [ID]],
  [`update public.menu_items_db set allergens = array_replace(allergens, 'Dairy', 'Milk')
     where truck_id = $1 and 'Dairy' = any(allergens)`, [ID]],
  [`update public.demo_sessions set extraction = extraction || jsonb_build_object('menu_currency', jsonb_build_object(
       'plan', jsonb_build_object('action', 'move', 'country', 'NC', 'currency', 'XPF'), 'note', $2::text, 'at', now()))
     where truck_id = $1 and extraction is not null and not (extraction ? 'menu_currency')`, [ID, NOTE]],
]

;(async () => {
  if (!ID.startsWith('demo-')) throw new Error('not a demo id')
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try {
    await c.query('begin')
    const [{ n }] = (await c.query(`select count(*)::int n from public.trucks where id = $1 and country = 'FR' and currency = 'EUR'`, [ID])).rows
    if (n !== 1) { console.log(`nothing to do: ${ID} is not FR/EUR (already moved, or gone)`); await c.query('rollback'); return }
    for (const [sql, params] of STEPS) {
      const r = await c.query(sql, params)
      console.log(`${r.rowCount} row(s) · ${sql.replace(/\s+/g, ' ').slice(0, 110)}…`)
    }
    await c.query('commit')
    const t = (await c.query(`select id, country, currency, timezone from public.trucks where id = $1`, [ID])).rows[0]
    const i = (await c.query(`select name, price::float price, allergens from public.menu_items_db where truck_id = $1 and is_active order by name limit 5`, [ID])).rows
    const o = (await c.query(`select currency, total::float total from public.orders where truck_id = $1`, [ID])).rows
    console.log(JSON.stringify({ truck: t, items: i, orders: o }, null, 1))
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw new Error(scrub(e.message, url))
  } finally { await c.end() }
})().catch(e => { console.error(e.message); process.exit(1) })
