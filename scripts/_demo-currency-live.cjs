#!/usr/bin/env node
// scripts/_demo-currency-live.cjs — demo-currency (23 December 2026, docs/demo-currency-report.md): REAL demo builds on a LOCALHOST
// server (BASE, default http://localhost:3121 — a private dev server in a clone; never Dominic's, never production) with the real menu
// reader (Gemini, through the server's own key). DEMO TRUCKS ONLY: every build is a new `demo-` truck, left for the demo cleanup sweep
// (24 hours, no email given). Reads the database read-only to report what was stored.
//   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_demo-currency-live.cjs
// Cases: the CFP-franc menu (scripts/fixtures/demo-menu-cfp-francs.txt) with ?country=FR, ?country=NC and no country (loopback → GB);
// then an ordinary GB menu (no country) and a euro menu (?country=FR) — both must be unchanged (kept, prices as printed).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/demo-currency')
fs.mkdirSync(OUT, { recursive: true })
const BASE = process.env.BASE || 'http://localhost:3121'
const fx = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8')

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

async function build(query, text) {
  const fd = new FormData(); fd.append('text', text)
  const t0 = Date.now()
  const res = await fetch(`${BASE}/api/demo${query}`, { method: 'POST', body: fd })
  const body = await res.json().catch(() => ({}))
  return { status: res.status, body, secs: Math.round((Date.now() - t0) / 100) / 10 }
}

async function stored(slug) {
  const [truck] = await ro('select id, country, currency, timezone from trucks where slug = $1', [slug])
  if (!truck) return null
  const items = await ro(`select i.name, i.description, i.price::float as price, i.allergens, c.name as category
    from menu_items_db i left join menu_categories c on c.id = i.category_id where i.truck_id = $1 and i.is_active order by i.sort_order nulls last, i.name`, [truck.id])
  const [s] = await ro(`select extraction->'menu_currency' as mc, extraction->'menu_currency_read' as rd,
    (select json_agg((it->>'price')::float) from jsonb_array_elements(extraction->'items') it) as raw_prices from demo_sessions where truck_id = $1`, [truck.id])
  return { truck, items, mc: s?.mc ?? null, read: s?.rd ?? null, rawPrices: s?.raw_prices ?? [] }
}

const CFP = fx('demo-menu-cfp-francs.txt')
const CASES = [
  { label: 'CFP menu, ?country=FR', q: '?country=FR', text: CFP, expect: { currency: 'XPF', countries: ['NC', 'PF'], min: 2200, max: 3400 } },
  { label: 'CFP menu, ?country=NC', q: '?country=NC', text: CFP, expect: { currency: 'XPF', countries: ['NC'], min: 2200, max: 3400 } },
  { label: 'CFP menu, no country (loopback → GB)', q: '', text: CFP, expect: { currency: 'XPF', countries: ['NC', 'PF'], min: 2200, max: 3400 } },
  { label: 'GB menu, no country', q: '', text: fx('demo-menu-gb.txt'), expect: { currency: 'GBP', countries: ['GB'], min: 2, max: 12, keep: true } },
  { label: 'euro menu, ?country=FR', q: '?country=FR', text: fx('demo-menu-eur.txt'), expect: { currency: 'EUR', countries: ['FR'], min: 2, max: 12, keep: true } },
]

;(async () => {
  head(`demo-currency live — ${BASE}`)
  const built = []
  for (const c of CASES) {
    head(c.label)
    const r = await build(c.q, c.text)
    if (!(r.status === 200 && r.body.ok && r.body.slug)) { t(`built (${r.secs}s)`, false, r); continue }
    const s = await stored(r.body.slug)
    if (!s) { t('stored', false, r.body.slug); continue }
    built.push(s.truck.id)
    const priced = s.items.filter(i => i.price > 0)
    note(`built in ${r.secs}s · demo ${s.truck.id} · ${s.truck.country} / ${s.truck.currency} / ${s.truck.timezone} · ${s.items.length} items`)
    note(`menu reader: ${JSON.stringify(s.read)}`)
    note(`decision: ${s.mc?.note ?? '(none)'}`)
    for (const i of s.items.slice(0, 5)) note(`  ${i.name} — ${i.price} ${s.truck.currency}${i.description ? ` · ${i.description}` : ''}`)
    t(`currency ${c.expect.currency}, country in ${c.expect.countries.join('/')}`, s.truck.currency === c.expect.currency && c.expect.countries.includes(s.truck.country), s.truck)
    t(`every price as printed, ${c.expect.min}–${c.expect.max}`, priced.length === s.items.length && priced.every(i => i.price >= c.expect.min && i.price <= c.expect.max), s.items.map(i => i.price))
    t('the stored extraction keeps the same prices (nothing converted)', JSON.stringify([...s.rawPrices].sort()) === JSON.stringify(s.items.map(i => i.price).sort()), { raw: s.rawPrices })
    if (c.expect.keep) t('kept as built (plan keep)', s.mc?.plan?.action === 'keep', s.mc)
    else {
      t('no section heading as a dish ("Pizza Creme")', !s.items.some(i => /^pizza cr[eè]me$/i.test(i.name) || /\(pizza cr[eè]me\)/i.test(i.name)), s.items.map(i => i.name))
      t('glued names split ("Margharita"/"Margherita" + "Coulis de Tomate…")', s.items.some(i => /^marg[h]?[ae]r[i]?ta$/i.test(i.name) && /coulis/i.test(i.description ?? '')), s.items.slice(0, 3))
      t('the reader saw a franc ("F") and the hint NC', /^F/i.test(String(s.read?.printed ?? '')) && s.read?.countryHint === 'NC', s.read)
    }
  }
  head('Summary')
  note(`demo trucks made (left for the demo cleanup sweep): ${built.join(', ')}`)
  const line = `\n${fail ? '🔴' : '✅'} demo-currency live: ${pass} passed, ${fail} failed`
  console.log(line); log.push(line)
  fs.writeFileSync(path.join(OUT, 'live-log.txt'), log.join('\n') + '\n')
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
