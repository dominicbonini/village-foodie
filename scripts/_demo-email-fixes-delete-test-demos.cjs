#!/usr/bin/env node
// scripts/_demo-email-fixes-delete-test-demos.cjs — demo-email-fixes (23 December 2026, docs/demo-email-fixes-report.md). BY HAND ONLY.
// Dominic asked: delete every demo Claude created while testing demo-currency, demo-email and demo-email-fixes. These are exactly the 16
// DEMO trucks the localhost live runs built (listed in docs/demo-currency-report.md §9 and docs/demo-email-report.md §9.1 / §9.3, plus the
// demo-email-fixes run). Nothing else: never pnksj3 (a visitor's demo), the two German visitor demos, the sample template or any real truck.
//
// It deletes each demo the way the hourly sweep does (app/api/cron/demo-cleanup/route.ts `sweep`): the `demo-` prefix asserted, its stored
// menu files first (lib/demo-menu-files.ts deleteDemoMenuFiles), then the one verified cascade (lib/delete-truck.ts deleteTruckCascade —
// demo_sessions, menu, events, vans… go with the truck by ON DELETE CASCADE). Then the funnel counts those 16 test demos made
// (demo_events — kept by design after a sweep, but these were never real visitors), so Admin › Demos no longer counts them.
//
// GUARDS: every id is a `demo-` id from the fixed list; each must still be an UNCLAIMED, NON-outreach landing demo created on
// 23 December 2026 — any row that is not is refused and nothing is deleted. Dry run by default; `--apply` deletes.
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_demo-email-fixes-delete-test-demos.cjs [--apply]
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const APPLY = process.argv.includes('--apply')

const TEST_DEMOS = [
  // demo-currency live runs (docs/demo-currency-report.md §9)
  'demo-xn5h17x983dgh080d88qrya2yf', 'demo-fy42b678nnvbqcvm09qyqr87zr', 'demo-qnhr0eamz6k15x69nrcpgprvzb', 'demo-gpdm210da2jfkre6nn6avd6c0k',
  'demo-5aa8q9g8twwtdtfwgrha5r3d7t', 'demo-n9dke6defmwsmwxv2mjxzemrzd', 'demo-8zkehyzmec2ksw5dg6qk0wecqf', 'demo-9wqbfcs69g8wpa3jt6fdmthj5y',
  'demo-92paxjfvsww7xzatfw8hk7q99n', 'demo-ww9gwbwz74hcqt98afc7vggs3v',
  // demo-email live runs (docs/demo-email-report.md §9.1) and the demo-email-fixes run
  'demo-yj1z45cb873yrtq5jxtnpqnsgs', 'demo-fgeq6h1abksw5k11x55fyxvntv', 'demo-nvgsbbq2xwghvg6mj65fah9hr9', 'demo-3xqrgc48ctkfhtee5djjsh643p',
  'demo-mycqaqpzypnbmd01tgnr34dg11', 'demo-y73dnv9b44c5g1fd7g2ccbfz2r',
]
const NEVER = ['demo-pnksj3gkv1t4ppgvwn7x9zfdwb', 'demo-ha8k4arac5sxtf0sktb3ayv6gm', 'demo-aapb28xae0www9vffn9g3qddek', 'demo-barzjgbszmr077a4cg99s0f8ef']

async function withDb(fn) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { return await fn(c) } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.end() }
}
const show = (sql, params) => console.log(`\n  SQL: ${sql.replace(/\s+/g, ' ').trim()}${params ? `   -- params ${JSON.stringify(params)}` : ''}`)

const GUARD = `select s.truck_id, t.name, t.country, t.currency, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing,
    (select count(*) from public.demo_events e where e.demo_id = s.truck_id)::int as events,
    (select count(*) from storage.objects o where o.bucket_id = 'demo-menus' and o.name like s.truck_id || '/%')::int as files
  from public.demo_sessions s join public.trucks t on t.id = s.truck_id
 where s.truck_id = any($1) and s.truck_id like 'demo-%' order by s.created_at`
const VERIFY = `select (select count(*) from public.trucks where id = any($1))::int as trucks, (select count(*) from public.demo_sessions where truck_id = any($1))::int as sessions,
    (select count(*) from public.menu_items_db where truck_id = any($1))::int as menu_items, (select count(*) from public.demo_events where demo_id = any($1))::int as events,
    (select count(*) from storage.objects where bucket_id = 'demo-menus' and split_part(name, '/', 1) = any($1))::int as files`
const EVENTS = `delete from public.demo_events where demo_id = any($1) and demo_id like 'demo-%'`

;(async () => {
  if (TEST_DEMOS.some(id => !/^demo-[0-9a-z]{26}$/.test(id) || NEVER.includes(id))) throw new Error('the list holds a non-test id — refusing')
  const rows = await withDb(async c => { show(GUARD, TEST_DEMOS); return (await c.query(GUARD, [TEST_DEMOS])).rows })
  console.log(JSON.stringify(rows.map(r => ({ id: r.truck_id, name: r.name, at: `${r.country}/${r.currency}`, created: r.created_at, unclaimed: r.unclaimed, landing: r.landing, events: r.events, files: r.files })), null, 1))
  const bad = rows.filter(r => !r.unclaimed || !r.landing || !String(new Date(r.created_at).toISOString()).startsWith('2026-12-23'))
  if (bad.length) throw new Error(`refused — not an unclaimed landing test demo of 23 Dec: ${bad.map(r => r.truck_id).join(', ')}`)
  console.log(`\n${rows.length} of ${TEST_DEMOS.length} test demos still present.`)
  if (!APPLY) { console.log('Dry run — nothing deleted. Add --apply to delete.'); return }

  // The sweep's own two calls, on the real database (service role, as the sweep).
  const { createClient } = require(path.join(REPO, 'node_modules/@supabase/supabase-js'))
  const supabase = createClient(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  globalThis.__harnessDb = supabase
  const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-email-fixes-delete' })
  const D = await kit.bundle('demo-email-fixes-delete', "export { deleteTruckCascade } from '@/lib/delete-truck'\nexport { deleteDemoMenuFiles } from '@/lib/demo-menu-files'\nexport { isDemoIdentifier } from '@/lib/demo'")
  let files = 0
  for (const r of rows) {
    if (!D.isDemoIdentifier(r.truck_id)) throw new Error(`REFUSED: ${r.truck_id} is not a demo truck`)
    files += await D.deleteDemoMenuFiles(supabase, r.truck_id)
    await D.deleteTruckCascade(supabase, r.truck_id)
    console.log(`  deleted ${r.truck_id} (${r.name})`)
  }
  await withDb(async c => {
    show(EVENTS, TEST_DEMOS); console.log(`  → ${(await c.query(EVENTS, [TEST_DEMOS])).rowCount} demo_events row(s)`)
    show(VERIFY, TEST_DEMOS); console.log(JSON.stringify((await c.query(VERIFY, [TEST_DEMOS])).rows[0]))
  })
  console.log(`\nDeleted ${rows.length} test demos and ${files} stored menu file(s).`)
})().catch(e => { console.error(e.message); process.exit(1) })
