#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/website-features-2.cjs — website-features-2 (26 December 2026, docs/website-features-2-report.md). THE LOGIC.
//
//   node scripts/website-features-2.cjs        (no network, no database, no browser, no live truck, no .env)
//
// Plan data: the seeded catalogue (scripts/_plans-catalog-fixture.cjs) + the plan_features rows of the three AFTER-DEPLOY migrations
// (20261184, 20261187, 20261190), parsed from their files — exactly the post-deploy plan rows (as scripts/website-features-1.cjs).
//   §1  the loyalty page's pricing line (lib/solution-pricing.ts): the cheapest offered plan WITH loyalty — GB post-deploy "From £29 a month on
//       Pro." — never a plan without loyalty; other catalogues (only Unlimited has it; a free plan has it; none has it)
//   §2  the other three pages: their pricing line is byte-identical to the old code's (ca196fe6's pricingLine, copied below), post- and pre-deploy
//   §3  the FAQ migration (20261192, NOT run): the accounting answer reworded with no possessive after the program names, the same
//       {accounting.software} token; GB / IE / a non-Sage country read Dominic's exact words; all four rows resolve and pass the publish check
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const { seedCatalog } = require('./_plans-catalog-fixture.cjs')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'website-features-2' })
const SEEDS = require('./_country-settings-gb.cjs')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ ' + label + (detail !== undefined ? '\n      ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900) : '')) } }
const head = s => console.log('\n── ' + s + ' ' + '─'.repeat(Math.max(0, 92 - s.length)))
const read = p => fs.readFileSync(path.join(REPO, p), 'utf8')
const PROD = { define: { 'process.env.NODE_ENV': '"production"' } }

;(async () => {
  const L = await kit.bundle('wf2-lib', [
    "export * as O from '@/lib/plan-offer'",
    "export * as P from '@/lib/plans'",
    "export { SOLUTION_PAGES } from '@/lib/solution-pages'",
    "export { solutionPricingLine, pricedPlans } from '@/lib/solution-pricing'",
    "export { planMoneyFormatOf, offersOnlineCardPayments } from '@/lib/country-settings-types'",
    "export { formatAmount, pctLabel } from '@/lib/money-format'",
    "export { localizePlans } from '@/lib/plan-names'",
    "export { resolveItem } from '@/lib/faq/live-values'",
    "export { checkItem } from '@/lib/faq/check'",
    "export { translatorFor } from '@/lib/i18n/translator'",
    "import '@/lib/i18n/catalog/solutionPages'",
  ].join('\n'), PROD)
  const { O, P } = L
  const SEED = seedCatalog(REPO)
  const AFTER = ['supabase/migrations/20261184_forecast_ui_1_plans.sql', 'supabase/migrations/20261187_loyalty_2_plans.sql', 'supabase/migrations/20261190_accounting_1_plans.sql']
  const afterRows = AFTER.flatMap(f => [...read(f).replace(/--.*$/gm, '').matchAll(/insert into public\.plan_features \(plan_key, feature, enabled\) values\s*((?:\('\w+', '\w+', (?:true|false)\),?\s*)+)/g)]
    .flatMap(m => [...m[1].matchAll(/\('(\w+)', '(\w+)', (true|false)\)/g)].map(r => ({ planKey: r[1], feature: r[2], enabled: r[3] === 'true' }))))
  const withRows = (cat, rows) => ({ ...cat, features: [...cat.features.filter(f => !rows.some(a => a.planKey === f.planKey && a.feature === f.feature)), ...rows] })
  const CAT = withRows(SEED, afterRows)
  // pre-deploy: Pay as you go still has loyalty (the dev database today)
  const PRE = withRows(SEED, [{ planKey: 'payg', feature: 'loyalty', enabled: true }, { planKey: 'payg', feature: 'forecasting', enabled: true }])
  const GB = { ...SEEDS.gbFromSeed(), enabled: true }
  const tr = L.translatorFor('en-GB', 'solutionPages')
  const LOY = 'food-truck-loyalty-program', OTHERS = L.SOLUTION_PAGES.filter(p => p !== LOY)

  // ca196fe6's pricingLine, verbatim in behaviour (app/(public)/(site)/_solution/solution-page.tsx before website-features-2)
  const oldLine = (s, plans) => {
    const free = plans.find(p => p.monthlyMinor === 0 && p.shape !== 'noFee')
    const cheapest = [...plans].sort((a, b) => a.monthlyMinor - b.monthlyMinor)[0]
    const first = free ? tr('pricing.noMonthly', { plan: free.plan.name, fee: L.pctLabel(free.feeBps / 100, { locale: s.locale }) })
      : cheapest ? tr('pricing.from', { plan: cheapest.plan.name, price: L.formatAmount(cheapest.monthlyMinor, L.planMoneyFormatOf(s)) })
      : null
    if (!first) return null
    return L.offersOnlineCardPayments(s) ? `${first} ${tr('pricing.cardFees')}` : first
  }
  const lineOf = (page, cat, s = GB) => { const c = L.localizePlans(cat, s.locale), plans = O.offerPlans(c, s.countryCode); return L.solutionPricingLine(page, s, c, plans, tr) }
  const cardFees = L.offersOnlineCardPayments(GB) ? ' ' + tr('pricing.cardFees') : ''

  // ══ §1 ══
  head('§1 the loyalty page\'s pricing line — the cheapest offered plan with loyalty (post-deploy fixtures)')
  t('post-deploy rows: Pay as you go has no loyalty; Pro and Unlimited do', !P.planAllowsFeature(CAT, 'payg', 'loyalty') && P.planAllowsFeature(CAT, 'pro', 'loyalty') && P.planAllowsFeature(CAT, 'unlimited', 'loyalty'))
  t('GB offers Pay as you go, Pro and Unlimited', O.offerPlans(CAT, 'GB').map(p => p.plan.key).join() === 'payg,pro,unlimited', O.offerPlans(CAT, 'GB').map(p => p.plan.key))
  const gbLoy = lineOf(LOY, CAT)
  t(`GB, post-deploy: "From £29 a month on Pro."${cardFees ? ' + the card-fees sentence, as on every page' : ''}`, gbLoy === 'From £29 a month on Pro.' + cardFees, gbLoy)
  t('…never names a plan without loyalty (no "Pay as you go", no "No monthly fee")', !/Pay as you go|No monthly fee/.test(gbLoy || ''), gbLoy)
  t('the price is Pro\'s own monthly price in GB, from the data', (() => { const pro = O.offerPlans(CAT, 'GB').find(p => p.plan.key === 'pro'); return pro && gbLoy.includes(L.formatAmount(pro.monthlyMinor, L.planMoneyFormatOf(GB))) })())
  t('pricedPlans: Pro and Unlimited on the loyalty page; all three on the others', L.pricedPlans(LOY, CAT, O.offerPlans(CAT, 'GB')).map(p => p.plan.key).join() === 'pro,unlimited'
    && OTHERS.every(pg => L.pricedPlans(pg, CAT, O.offerPlans(CAT, 'GB')).length === 3))
  const onlyUnl = withRows(CAT, [{ planKey: 'pro', feature: 'loyalty', enabled: false }])
  const unl = lineOf(LOY, onlyUnl), unlPlan = O.offerPlans(onlyUnl, 'GB').find(p => p.plan.key === 'unlimited')
  t('a catalogue where only Unlimited has loyalty: "From <Unlimited\'s price> a month on Unlimited."', unl === `From ${L.formatAmount(unlPlan.monthlyMinor, L.planMoneyFormatOf(GB))} a month on Unlimited.` + cardFees, unl)
  const pre = lineOf(LOY, PRE)
  t('pre-deploy (Pay as you go still has loyalty): the free plan line, which is then true', /^No monthly fee on Pay as you go \(/.test(pre || ''), pre)
  const none = withRows(CAT, ['pro', 'unlimited'].map(k => ({ planKey: k, feature: 'loyalty', enabled: false })))
  t('no offered plan with loyalty: no line (the page itself is a 404 there)', lineOf(LOY, none) === null, lineOf(LOY, none))

  // ══ §2 ══
  head('§2 the other three pages — unchanged (the old code\'s line, byte for byte)')
  for (const [label, cat] of [['post-deploy', CAT], ['pre-deploy', PRE]]) for (const pg of OTHERS) {
    const c = L.localizePlans(cat, GB.locale), plans = O.offerPlans(c, 'GB'), now = L.solutionPricingLine(pg, GB, c, plans, tr), was = oldLine(GB, plans)
    t(`${pg}, ${label}: "${now}"`, now === was && !!now, { now, was })
  }

  // ══ §3 ══
  head('§3 the FAQ migration — 20261192_faq_new_features.sql (NOT run): the accounting answer')
  const sql = read('supabase/migrations/20261192_faq_new_features.sql'), code = sql.replace(/--.*$/gm, '')
  const rows = [...code.matchAll(/\('(fa000002-0000-4000-8000-00000000f10\d)', '(fa000001-0000-4000-8000-00000000000\d)', (\d+),\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)',\s*'(\w+)', '(\w+)', now\(\), 'website-features-1'\)/g)]
    .map(m => ({ id: m[1], section: m[2].slice(-1), position: +m[3], q: m[4].replace(/''/g, "'"), a: m[5].replace(/''/g, "'"), showIn: m[6], status: m[7] }))
  t('the file parses: four rows, published, show_in all, the same ids and places', rows.length === 4 && rows.every(r => r.status === 'published' && r.showIn === 'all') && rows.map(r => `${r.id.slice(-4)}@${r.section}·${r.position}`).join() === 'f101@4·6,f102@4·7,f103@5·8,f104@5·9', rows.map(r => r.id))
  t('one transaction, additive, prerequisite and self-check blocks kept', /begin;[\s\S]*commit;/.test(code) && /on conflict \(id\) do nothing/.test(code) && !/\b(update|delete)\s+public\./i.test(code)
    && /plan_key = 'payg' and feature = 'loyalty' and enabled = false/.test(code) && /expected exactly 4 new faq_items rows/.test(code))
  const acc = rows.find(r => r.id.endsWith('f104'))
  t('f104 answer: "…from Manage › Reports, ready to import into {accounting.software}, or as a summary for your accountant." (the same token)',
    acc && acc.a === 'Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into {accounting.software}, or as a summary for your accountant.', acc && acc.a)
  t('no possessive after the program names anywhere in the answers', !rows.some(r => /\}’s|\}'s|(Xero|QuickBooks|Sage)[’']s\b/.test(r.a)))
  t('the other three rows are unchanged from website-features-1 (only f104\'s answer differs)', (() => {
    const old = require('child_process').execFileSync('git', ['show', 'd0a15938:supabase/migrations/20261192_faq_new_features.sql'], { cwd: REPO, encoding: 'utf8' }).replace(/--.*$/gm, '')
    const oldRows = [...old.matchAll(/\('(fa000002-0000-4000-8000-00000000f10\d)', '(fa000001-0000-4000-8000-00000000000\d)', (\d+),\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'/g)].map(m => m.slice(1, 6).join('|'))
    const nowRows = [...code.matchAll(/\('(fa000002-0000-4000-8000-00000000f10\d)', '(fa000001-0000-4000-8000-00000000000\d)', (\d+),\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'/g)].map(m => m.slice(1, 6).join('|'))
    return oldRows.length === 4 && nowRows.slice(0, 3).join() === oldRows.slice(0, 3).join() && nowRows[3] !== oldRows[3]
  })())
  // GB and IE (Sage countries) and New Zealand (no Sage): GB's own plan rows and prices under the other codes (no data invented)
  const clone = (code2, name) => ({ ...GB, countryCode: code2, name, shortName: null })
  const IE = clone('IE', 'Ireland'), NZ = clone('NZ', 'New Zealand')
  const CATX = { ...CAT, prices: [...CAT.prices.filter(p => !['IE', 'NZ'].includes(p.countryCode)), ...['IE', 'NZ'].flatMap(cc => CAT.prices.filter(p => p.countryCode === 'GB').map(p => ({ ...p, countryCode: cc })))] }
  const world = { catalog: CATX, aliases: [], countries: [GB, IE, NZ].map(s => ({ settings: s, apps: true })) }
  const WANT = {
    GB: 'Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into Xero, QuickBooks or Sage, or as a summary for your accountant.',
    IE: 'Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into Xero, QuickBooks or Sage, or as a summary for your accountant.',
    NZ: 'Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into Xero or QuickBooks, or as a summary for your accountant.',
  }
  for (const [i, cc] of ['GB', 'IE', 'NZ'].entries()) {
    const r = L.resolveItem({ questionEn: acc.q, answerEn: acc.a, answerSinglePlanEn: null, showIn: 'all' }, world, world.countries[i], 'en-GB')
    t(`accounting answer, ${cc}: Dominic's exact words`, r.shown && !r.problems.length && r.text === WANT[cc], { text: r.text, problems: r.problems })
  }
  for (const r of rows) {
    const item = { questionEn: r.q, answerEn: r.a, answerSinglePlanEn: null, showIn: r.showIn }
    const c = L.checkItem(item, world)
    t(`${r.id.slice(-4)}: passes the publish check (GB, IE, NZ; post-deploy plans)`, c.ok, c.sentences)
  }

  console.log(`\n${fail ? '✗' : '✅'} website-features-2: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
