#!/usr/bin/env node
// scripts/_demo-email-rescan.cjs — demo-email Part 0.5 (23 December 2026, docs/demo-email-report.md §0.5). READ-ONLY.
// Scans every LANDING demo that is still active (not expired, not claimed by a sign-up, no discovery_truck_id) and was built from an
// uploaded menu BEFORE demo-currency (its stored extraction has no `menu_currency`), and re-checks it with the new rules
// (lib/menu-currency.ts resolveMenuCurrency / isPriceSuspect / planDemoCurrency, allowMove true as for a new landing demo, no IP country —
// none was ever stored): the stored raw prices, the reader's currency read if the extraction has one, else the menu's own words (item
// names and descriptions — the place-word backstop). A stored PHOTO is not re-read (that would be a new paid extraction, not a re-check).
// It prints one line per demo: id, country/currency now → after, action, reason, price range. It WRITES NOTHING: a "move" is applied as
// pnksj3's was (scripts/_demo-currency-fix-pnksj3.cjs, lib/demo-move-country.ts) and an "unprice" by its own guarded script, each only
// when this scan finds one. Run by hand:
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_demo-email-rescan.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-email-rescan' })

;(async () => {
  const L = await kit.bundle('demo-email-rescan-lib', "export * from '@/lib/menu-currency'; export { toMajor } from '@/lib/money-format'")
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try {
    await c.query('begin read only')
    const countries = (await c.query(`select country_code, coalesce(menu_currency, currency) as cur, enabled from public.country_settings`)).rows
    const curOf = new Map(countries.map(r => [r.country_code, r.cur]))
    const enabled = countries.filter(r => r.enabled).map(r => ({ code: r.country_code, currency: r.cur, demand: 0 }))
    const rows = (await c.query(`
      select s.truck_id, t.country, t.currency, s.created_at, s.extraction
        from public.demo_sessions s join public.trucks t on t.id = s.truck_id
       where s.expires_at > now() and s.claimed_by_operator_id is null and s.discovery_truck_id is null
         and s.extraction_source = 'upload' and s.extraction is not null and not (s.extraction ? 'menu_currency')
         and s.truck_id like 'demo-%'
       order by s.created_at`)).rows
    const out = []
    for (const r of rows) {
      const items = Array.isArray(r.extraction.items) ? r.extraction.items : []
      const prices = items.map(i => Number(i.price) || 0)
      const priced = prices.filter(p => p > 0)
      const words = items.flatMap(i => [i.name, i.description])
      const read = r.extraction.menu_currency_read
        ?? { code: null, printed: null, evidence: 'not kept (built before demo-currency)', countryHint: L.placeHintOf(words) }
      const pro = (await c.query(`select monthly_minor from public.plan_prices where country_code = $1 and plan_key = 'pro'`, [r.country])).rows[0]
      const proMajor = pro ? L.toMajor(Number(pro.monthly_minor), r.currency) : null
      const check = L.checkMenuCurrency(read, {
        truckCountry: r.country, truckCurrency: r.currency, ipCountry: null, currencyOf: code => curOf.get(code) ?? null, prices, proMonthlyMajor: proMajor,
      })
      const plan = L.planDemoCurrency(check, { allowMove: true, enabled, ipCountry: null })
      const files = (await c.query(`select coalesce(metadata->>'mimetype', '') mime from storage.objects where bucket_id = 'demo-menus' and name like $1`, [`${r.truck_id}/%`])).rows.map(f => f.mime)
      const reason = plan.action === 'keep'
        ? `no currency detected (${read.printed ? `printed "${read.printed}"` : 'no symbol kept'}${read.countryHint ? `, hint ${read.countryHint}` : ''}); median ${check.median} ≤ 100 × typical ${check.typical?.toFixed(2)} — not suspect`
        : plan.action === 'move' ? `menu in ${plan.currency} → ${plan.country}` : `unprice: ${plan.flag}`
      out.push({
        demo: r.truck_id, built: r.created_at.toISOString().slice(0, 10),
        before: `${r.country}/${r.currency}`,
        after: plan.action === 'move' ? `${plan.country}/${plan.currency}` : `${r.country}/${r.currency}`,
        action: plan.action, reason, prices: priced.length ? `${Math.min(...priced)}–${Math.max(...priced)}` : 'none', items: items.length, files,
      })
    }
    await c.query('rollback')
    console.log(JSON.stringify(out, null, 1))
    console.log(`\n${out.length} demo(s) scanned · move ${out.filter(o => o.action === 'move').length} · unprice ${out.filter(o => o.action === 'unprice').length} · keep ${out.filter(o => o.action === 'keep').length}`)
  } catch (e) {
    await c.query('rollback').catch(() => {})
    throw new Error(scrub(e.message, url))
  } finally { await c.end() }
})().catch(e => { console.error(e.message); process.exit(1) })
