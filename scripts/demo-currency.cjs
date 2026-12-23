#!/usr/bin/env node
// scripts/demo-currency.cjs — demo-currency (23 December 2026, docs/demo-currency-report.md). Pure and static checks of the menu
// currency rules (lib/menu-currency.ts) and their wiring: the franc family and its resolution order, the "price currency suspect"
// threshold, the demo's move / unprice / keep plan and its country rule, the allergen re-labelling on a move, the place-word backstop,
// the prompt's new rules, and that Manage's import only logs. Nothing here reads the database or the network; the real builds are
// scripts/_demo-currency-live.cjs (localhost, demo trucks only).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-currency' })
const REPO = kit.REPO

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

;(async () => {
  const L = await kit.bundle('demo-currency-lib', "export * from '@/lib/menu-currency'")
  const CUR = { FR: 'EUR', GB: 'GBP', NC: 'XPF', PF: 'XPF', WF: 'XPF', SN: 'XOF', GA: 'XAF', CH: 'CHF', US: 'USD', DE: 'EUR' }
  const currencyOf = c => CUR[c] ?? null
  const read1 = (printed, hint = null, code = null) => ({ code, printed, evidence: 'x', countryHint: hint })

  head('1 · the printed symbol')
  const cls = p => JSON.stringify(L.classifyPrinted(p))
  t('"F", "Fr", "francs" → the franc family (XPF/XOF/XAF)', ['F', 'Fr', 'francs', 'FRS'].every(p => cls(p) === JSON.stringify({ family: ['XPF', 'XOF', 'XAF'] })), ['F', 'Fr'].map(cls))
  // demo-email (open item 124): the CFA abbreviations are XOF or XAF only — never XPF
  t('"FCFA", "F CFA", "CFA", "francs CFA" → XOF/XAF only, never XPF', ['FCFA', 'F CFA', 'CFA', 'francs CFA', 'F.CFA'].every(p => cls(p) === JSON.stringify({ family: ['XOF', 'XAF'] })), ['FCFA', 'F CFA', 'francs CFA'].map(cls))
  t('"XPF", "FCFP", "CFP" → XPF; "XOF" → XOF; "XAF" → XAF (explicit)', cls('XPF') === '{"explicit":"XPF"}' && cls('FCFP') === '{"explicit":"XPF"}' && cls('F CFP') === '{"explicit":"XPF"}' && cls('XOF') === '{"explicit":"XOF"}' && cls('XAF') === '{"explicit":"XAF"}')
  t('"CHF", "SFr", "Fr." → CHF', cls('CHF') === '{"explicit":"CHF"}' && cls('SFr') === '{"explicit":"CHF"}' && cls('Fr.') === '{"explicit":"CHF"}')
  t('"€", "$", none → nothing of its own (the model\'s code decides)', cls('€') === '{}' && cls('$') === '{}' && cls(null) === '{}')

  head('2 · resolving a franc: explicit → visitor IP → country hint → none')
  const res = (r, ip) => L.resolveMenuCurrency(r, { ipCountry: ip, currencyOf })
  t('explicit code wins over IP and hint ("XOF" from an NC visitor)', res(read1('XOF', 'NC'), 'NC').code === 'XOF')
  t('"F" from an NC IP → XPF (visitor_ip)', (r => r.code === 'XPF' && r.via === 'visitor_ip')(res(read1('F'), 'NC')))
  t('"F" from a Senegal IP → XOF', res(read1('F'), 'SN').code === 'XOF')
  t('"F" from a French IP with the hint NC → XPF (country_hint)', (r => r.code === 'XPF' && r.via === 'country_hint')(res(read1('F', 'NC'), 'FR')))
  t('"F" with no IP franc and no hint → none, uncertain (no guess)', (r => r.code === null && r.uncertain)(res(read1('F'), 'FR')))
  t('a model that "knows" a bare F is XPF is not believed', res(read1('F', null, 'XPF'), null).code === null)
  t('"€" with the model\'s EUR → EUR (model)', (r => r.code === 'EUR' && r.via === 'model')(res(read1('€', null, 'EUR'), null)))
  t('nothing printed, no code → none, not uncertain', (r => r.code === null && !r.uncertain)(res(read1(null), null)))
  // demo-email (open item 124): "FCFA" is never the CFP franc, even from a New Caledonian IP or with an NC hint
  t('"FCFA" from an NC IP → none, uncertain between XOF/XAF only (never XPF)', (r => r.code === null && r.uncertain && JSON.stringify(r.candidates) === '["XOF","XAF"]')(res(read1('FCFA'), 'NC')))
  t('"F CFA" with the hint NC and a French IP → none (the hint is not a CFA country)', res(read1('F CFA', 'NC'), 'FR').code === null)
  t('"FCFA" from a Senegal IP → XOF; from a Gabon IP → XAF', res(read1('FCFA'), 'SN').code === 'XOF' && res(read1('FCFA'), 'GA').code === 'XAF')
  t('"FCFP" from a Senegal IP → XPF (explicit, unchanged)', res(read1('FCFP'), 'SN').code === 'XPF')

  head('3 · "price currency suspect" — median above 100 × (Pro monthly ÷ 3)')
  t('median of the priced dishes (0s left out)', L.medianPrice([0, 2200, 2400, 3400]) === 2400 && L.medianPrice([0]) === null && L.medianPrice([2, 4]) === 3)
  t('FR (€29 Pro): typical €9.67, threshold €967 — 2,400 is suspect, 12 is not', L.isPriceSuspect(2400, L.typicalItemPrice(29)) && !L.isPriceSuspect(12, L.typicalItemPrice(29)))
  t('NC (3,490 F Pro): 2,400 is not suspect', !L.isPriceSuspect(2400, L.typicalItemPrice(3490)))
  t('JP (¥1,980 Pro): a ¥1,200 dish is not suspect', !L.isPriceSuspect(1200, L.typicalItemPrice(1980)))
  t('no Pro price → never suspect', !L.isPriceSuspect(99999, L.typicalItemPrice(null)))

  head('4 · the demo plan')
  const ENABLED = [{ code: 'FR', currency: 'EUR', demand: 0 }, { code: 'GB', currency: 'GBP', demand: 0 }, { code: 'NC', currency: 'XPF', demand: 0 },
    { code: 'PF', currency: 'XPF', demand: 0 }, { code: 'WF', currency: 'XPF', demand: 0 }, { code: 'SN', currency: 'XOF', demand: 0 }, { code: 'US', currency: 'USD', demand: 0 }]
  const check = (r, truckCountry, ip, prices, pro) => L.checkMenuCurrency(r, { truckCountry, truckCurrency: CUR[truckCountry], ipCountry: ip, currencyOf, prices, proMonthlyMajor: pro })
  const plan = (c, allowMove = true, ip = null, enabled = ENABLED) => L.planDemoCurrency(c, { allowMove, enabled, ipCountry: ip })
  const CFP = [2200, 2200, 2400, 2500, 2600, 3400]
  t('the menu that started this (F, hint NC) on a FR demo → move to NC', JSON.stringify(plan(check(read1('F', 'NC'), 'FR', null, CFP, 29))) === '{"action":"move","country":"NC","currency":"XPF"}')
  t('…from a Polynesian IP → PF (the IP country first)', plan(check(read1('F', 'NC'), 'FR', 'PF', CFP, 29), true, 'PF').country === 'PF')
  t('…on a GB demo (loopback) → NC', plan(check(read1('F', 'NC'), 'GB', null, CFP, 29)).country === 'NC')
  t('an explicit XPF with no hint → the XPF country with the most demand data', plan(check(read1('XPF'), 'FR', null, CFP, 29), true, null, ENABLED.map(c => c.code === 'WF' ? { ...c, demand: 3 } : c)).country === 'WF')
  t('…all equal → the first alphabetically (NC)', plan(check(read1('XPF'), 'FR', null, CFP, 29)).country === 'NC')
  t('already in NC → keep', plan(check(read1('F', 'NC'), 'NC', null, CFP, 3490)).action === 'keep')
  t('an outreach demo / rebuild (no move allowed) → unprice, currency_not_moved', JSON.stringify(plan(check(read1('F', 'NC'), 'FR', null, CFP, 29), false)) === '{"action":"unprice","flag":"currency_not_moved"}')
  t('a currency no switched-on country uses → unprice, currency_unusable', JSON.stringify(plan(check(read1('XAF'), 'FR', null, CFP, 29))) === '{"action":"unprice","flag":"currency_unusable"}')
  t('a franc left uncertain with prices 100× too high → unprice, price_suspect', JSON.stringify(plan(check(read1('F'), 'FR', 'FR', CFP, 29))) === '{"action":"unprice","flag":"price_suspect"}')
  t('a franc left uncertain with sane prices (SN truck, XOF) → keep', plan(check(read1('F'), 'SN', null, [1500, 2500], 5990)).action === 'keep')
  t('an ordinary GB menu (£) on a GB demo → keep', plan(check(read1('£', null, 'GBP'), 'GB', null, [9, 10.5, 2], 29)).action === 'keep')
  t('an ordinary euro menu (€) on a FR demo → keep', plan(check(read1('€', null, 'EUR'), 'FR', null, [9, 10.5, 2], 29)).action === 'keep')
  t('a euro menu on a GB demo → move to the euro country (FR first alphabetically among those given)', plan(check(read1('€', null, 'EUR'), 'GB', null, [9, 10.5], 29)).country === 'FR')

  head('5 · allergens on a move; the place-word backstop')
  t('uk14 → codex: "Dairy" → "Milk", "Molluscs" kept (never dropped), "Gluten" kept', JSON.stringify(L.allergensIn(['Dairy', 'Gluten', 'Molluscs'], 'codex')) === '["Milk","Gluten","Molluscs"]')
  t('a label the new list has is unchanged', JSON.stringify(L.allergensIn(['Fish', 'Eggs'], 'codex')) === '["Fish","Eggs"]')
  t('"PCALEDONIENNE" → NC; "La Tahitienne" → PF; Nouméa → NC (accents ignored)', L.placeHintOf(['PCALEDONIENNE']) === 'NC' && L.placeHintOf(['La Tahitienne']) === 'PF' && L.placeHintOf(['Livraison à Nouméa']) === 'NC')
  t('no place word, a travelled dish style ("Hawaienne"), or two places → null', L.placeHintOf(['HAWAIENNE', 'Reine']) === null && L.placeHintOf(['Marquise au chocolat']) === null && L.placeHintOf(['Tahitienne', 'Calédonienne']) === null)
  t('short place words only as whole words ("Lomé" yes, "salomé" no)', L.placeHintOf(['Lomé']) === 'TG' && L.placeHintOf(['Salade Salomé']) === null)
  const fixture = read('scripts/fixtures/demo-menu-cfp-francs.txt')
  t('the visitor\'s menu (scripts/fixtures/demo-menu-cfp-francs.txt) names NC', L.placeHintOf([fixture]) === 'NC')

  head('6 · wiring')
  const ex = read('lib/menu-extract.ts')
  t('the prompt: prices as printed, thousands separators, stray dashes, never convert', /PRICES AS PRINTED — NEVER CONVERT/.test(ex) && /"2 200" = 2200/.test(ex) && /"2\.200" or "2,200" = 2200/.test(ex) && /stray dashes/.test(ex) && /NEVER convert a price from one/.test(ex))
  // ⚠️ RE-PINNED (demo-email-fixes, 23 December 2026, open item 130): "FCFA" / "F CFA" / "CFA" left the bare-franc list — XOF/XAF only.
  t('the prompt: menu_currency {code, printed, evidence}, the franc family left null ("FCFA"/"F CFA"/"CFA" XOF or XAF only), country_hint', /"menu_currency" \(top level\)/.test(ex) && /A bare franc — "F", "Fr", "francs" — can be the CFP/.test(ex) && /"FCFA", "F CFA" and "CFA" are the West or Central\n    African franc only \(XOF or XAF\), never the CFP franc/.test(ex) && /"country_hint" \(top level\)/.test(ex) && /"PCALEDONIENNE"/.test(ex))
  t('the prompt: glued names split, a priceless line is a section heading', /NAMES GLUED TO DESCRIPTIONS/.test(ex) && /SECTION HEADINGS/.test(ex))
  t('the extraction carries menu_currency_read (model hint, else the place-word backstop)', /menu_currency_read: readMenuCurrency\(parsed,/.test(ex) && /placeHintOf\(menuWords\)/.test(ex))
  const pd = read('lib/provision-demo.ts')
  t('the provisioner checks before committing and commits the checked copy', /const toCommit = await applyMenuCurrency\(/.test(pd) && /commitExtraction\(supabase, truck, toCommit,/.test(pd))
  t('the stored extraction is the RAW one (prices as printed) with menu_currency', /persistExtraction\(supabase, truckId, extraction, 'upload'\)/.test(pd) && /extraction\.menu_currency = \{ check, plan, note/.test(pd))
  t('moves only a NEW landing demo (not outreach, not a rebuild)', /const allowMove = !!input\.followMenuCurrency && !input\.existingTruckId && !input\.discoveryTruckId/.test(pd))
  t('a failed move unprices instead of showing the numbers in the wrong currency', /The move failed: never show the numbers in the wrong currency/.test(pd))
  const route = read('app/api/demo/route.ts')
  t('/api/demo passes followMenuCurrency and the IP country (x-vercel-ip-country) on its own', /followMenuCurrency: true, ipCountry: req\.headers\.get\('x-vercel-ip-country'\)/.test(route))
  const pm = read('app/api/manage/process-menu/route.ts')
  t('Manage › Import only logs ([menu-currency]); never writes the truck', /\[menu-currency\] import on/.test(pm) && !/from\('trucks'\)\.update/.test(pm) && !/moveDemoTruckCountry/.test(pm))
  const mv = read('lib/demo-move-country.ts')
  t('the move is demo-only (demo- id and a demo session) and writes country, currency, timezone', /isDemoIdentifier\(truckId\)/.test(mv) && /no demo session/.test(mv) && /update\(\{ country: newC\.countryCode, currency, timezone: newC\.defaultTimezone \}\)/.test(mv))
  const ad = read('app/api/admin/demos/route.ts'), tab = read('components/admin/DemosTab.tsx')
  t('Admin › Demos shows the flag (moved / prices hidden) from extraction.menu_currency', /currency: currencyFlagOf\(s\.extraction\)/.test(ad) && /data-demo-currency=/.test(tab))

  console.log(`\n${fail ? '🔴' : '✅'} demo-currency: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
