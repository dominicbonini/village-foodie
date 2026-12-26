#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/website-features-1.cjs — website-features-1 (26 December 2026, docs/website-features-1-report.md). THE LOGIC.
//
//   node scripts/website-features-1.cjs        (no network, no database, no browser, no live truck, no .env)
//
// The plan data is the SEEDED catalogue (scripts/_plans-catalog-fixture.cjs: every migration in the repo, so 20261184, 20261187 and
// 20261190 — Pay as you go without forecasting, loyalty and the Xero & QuickBooks connection — exactly the post-deploy plan rows).
//   §1  the post-deploy plan rows: Pay as you go lacks the three; Pro and Unlimited keep them
//   §2  the features table (the new look's compact table and the plan table, rendered): the new rows in the right sections, Pay as you
//       go "—" for loyalty / forecasts / the connection, the connection row only while switched on, Sage named only in GB/IE
//   §3  the pricing cards: Pro gains "Loyalty cards" and "Sales forecasts & prep lists" right after "Custom event types & pricing", and
//       "Xero & QuickBooks connection" only while switched on; Pay as you go and Unlimited unchanged; the /features lede likewise
//   §4  the loyalty page exists only where an offered plan has loyalty (offeredSolutionPages / solutionPageOffered)
//   §5  /llms.txt: the page's link, the four (five) feature lines with plans from data, Sage per country, the connection only when on
//   §6  the FAQ migration (20261192, NOT run): four published rows, positions, tokens; each resolves and passes the check; Sage per country
//   §7  the landing's 8 cards (order, icons, the four card-7 variants) and the product information lines
//   §8  messages: every new/changed key in every base and regional file, ICU placeholders match English; no "stamp card" in any English
//       marketing string; no wallet named; ja-JP ポイントカード and zh-HK 獎賞卡 (item 8c); the dropped card keys gone everywhere
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const { seedCatalog } = require('./_plans-catalog-fixture.cjs')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'website-features-1' })
const SEEDS = require('./_country-settings-gb.cjs')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ ' + label + (detail !== undefined ? '\n      ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900) : '')) } }
const head = s => console.log('\n── ' + s + ' ' + '─'.repeat(Math.max(0, 92 - s.length)))
const read = p => fs.readFileSync(path.join(REPO, p), 'utf8')
const flat = (o, p = '', r = {}) => { for (const [k, v] of Object.entries(o)) { if (v && typeof v === 'object') flat(v, p + k + '.', r); else r[p + k] = v } return r }
const PROD = { define: { 'process.env.NODE_ENV': '"production"' } }

;(async () => {
  const L = await kit.bundle('wf1-lib', [
    "export * as O from '@/lib/plan-offer'",
    "export * as P from '@/lib/plans'",
    "export { FEATURE_TABLE, ADDED_FEATURE_BULLETS } from '@/lib/feature-table'",
    "export { SOLUTION_PAGES, offeredSolutionPages, solutionPageOffered, UNGATED_SOLUTION_PAGES } from '@/lib/solution-pages'",
    "export { llmsText } from '@/lib/llms-text'",
    "export { resolveItem } from '@/lib/faq/live-values'",
    "export { checkItem } from '@/lib/faq/check'",
    "export { FeaturesPlanTable } from '@/components/public/landing/FeaturesPlanTable'",
    "export { PlanTable } from '@/components/pricing/PlanTable'",
    "export { moreBuiltInCopyFor } from '@/components/public/landing/more-built-in-copy'",
    "export { translatorFor } from '@/lib/i18n/translator'",
    "export { SAGE_COUNTRIES } from '@/lib/accounting/offer'",
    "import '@/lib/i18n/catalog/planFeatures'",
    "import '@/lib/i18n/catalog/featuresPage'",
    "import '@/lib/i18n/catalog/pricing'",
  ].join('\n'), PROD)
  const { O, P } = L
  // + the three AFTER-DEPLOY plan migrations (the seed fixture stops at plan-features-1): their plan_features rows, parsed from the files
  const SEED = seedCatalog(REPO)
  const AFTER = ['supabase/migrations/20261184_forecast_ui_1_plans.sql', 'supabase/migrations/20261187_loyalty_2_plans.sql', 'supabase/migrations/20261190_accounting_1_plans.sql']
  const afterRows = AFTER.flatMap(f => [...read(f).replace(/--.*$/gm, '').matchAll(/insert into public\.plan_features \(plan_key, feature, enabled\) values\s*((?:\('\w+', '\w+', (?:true|false)\),?\s*)+)/g)]
    .flatMap(m => [...m[1].matchAll(/\('(\w+)', '(\w+)', (true|false)\)/g)].map(r => ({ planKey: r[1], feature: r[2], enabled: r[3] === 'true' }))))
  const CAT = { ...SEED, features: [...SEED.features.filter(f => !afterRows.some(a => a.planKey === f.planKey && a.feature === f.feature)), ...afterRows] }
  const GB = { ...SEEDS.gbFromSeed(), enabled: true }
  // A non-Sage English-speaking country for the Sage checks: GB's own rows and prices under another code (no data invented).
  const XX = { ...GB, countryCode: 'NZ', name: 'New Zealand', shortName: null }
  const CATX = { ...CAT, prices: [...CAT.prices.filter(p => p.countryCode !== 'NZ'), ...CAT.prices.filter(p => p.countryCode === 'GB').map(p => ({ ...p, countryCode: 'NZ' }))] }

  // ══ §1 ══
  head('§1 the post-deploy plan rows (the seeded catalogue + 20261184, 20261187, 20261190 parsed from their files)')
  t(`the three after-deploy files give exactly payg:forecasting, payg:loyalty, payg:accounting_connection = false`,
    afterRows.map(r => `${r.planKey}:${r.feature}:${r.enabled}`).sort().join() === 'payg:accounting_connection:false,payg:forecasting:false,payg:loyalty:false', afterRows)
  for (const f of ['forecasting', 'loyalty', 'accounting_connection']) {
    t(`${f}: Pay as you go off; Pro and Unlimited on`, !P.planAllowsFeature(CAT, 'payg', f) && P.planAllowsFeature(CAT, 'pro', f) && P.planAllowsFeature(CAT, 'unlimited', f))
  }

  // ══ §2 ══
  head('§2 the features table — rendered, GB, connection off and on; Sage only in GB/IE')
  const ROW = { loyalty: 'Loyalty cards', forecasts: 'Sales forecasts &amp; prep lists', reviews: 'Google review requests', filesSage: 'Accounting files for Xero, QuickBooks and Sage', files: 'Accounting files for Xero and QuickBooks', connection: 'Xero &amp; QuickBooks connection' }
  /** The cells after a row's name, as text tokens (✓ / — / words), from the rendered HTML. */
  const cellsAfter = (html, name) => {
    const i = html.indexOf(`>${name}<`); if (i < 0) return null
    const rest = html.slice(i + name.length + 2)
    const next = rest.search(/class="pt-name"|data-row-id|<tr\b/)
    const seg = next > 0 ? rest.slice(0, next) : rest.slice(0, 3000)
    return seg.replace(/<[^>]+aria-label="([^"]+)"[^>]*>/g, ' [$1] ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  }
  for (const [label, Comp] of [['the compact table (/features, the landing)', L.FeaturesPlanTable], ['the plan table (Manage › Billing, PDF layout)', L.PlanTable]]) {
    for (const connection of [false, true]) {
      const html = kit.renderStatic(require('react').createElement(Comp, { catalog: CAT, settings: GB, connection, highlight: null, details: {}, months: 1 }))
      const has = n => html.includes(`>${ROW[n]}<`)
      t(`${label}, connection ${connection ? 'ON' : 'off'}: loyalty, forecasts, reviews and the Sage files row are there; the no-Sage row is not`,
        has('loyalty') && has('forecasts') && has('reviews') && has('filesSage') && !has('files'))
      t(`${label}, connection ${connection ? 'ON' : 'off'}: the connection row ${connection ? 'is there' : 'is NOT there'}`, has('connection') === connection)
      // The cells' accessible labels after the row's name: the plan table leads with the free trial's column (4 cells), the compact
      // table has the three plans (3). Pay as you go is the first PLAN column; a "Coming soon" row would have no labels at all.
      const n = Comp === L.PlanTable ? 4 : 3
      const labels = name => ((cellsAfter(html, ROW[name]) || '').match(/\[(Included|Not included)\]/g) || []).slice(0, n)
      for (const k of ['loyalty', 'forecasts', ...(connection ? ['connection'] : [])]) {
        const l = labels(k)
        t(`${label}, connection ${connection ? 'ON' : 'off'}: "${ROW[k].replace('&amp;', '&')}" — live; Pay as you go "—", Pro and Unlimited ticked`,
          l.length === n && l.slice(-3).join() === '[Not included],[Included],[Included]', l)
      }
      for (const k of ['reviews', 'filesSage']) {
        const l = labels(k)
        t(`${label}, connection ${connection ? 'ON' : 'off'}: "${ROW[k].replace('&amp;', '&')}" — on every plan`, l.length === n && l.every(x => x === '[Included]'), l)
      }
    }
  }
  const nz = O.tableGroups({ catalog: CATX, plans: O.tableColumns(CATX, 'NZ'), connection: false, sage: false }).flatMap(g => g.rows.map(r => r.id))
  t('a non-Sage country: "Accounting files for Xero and QuickBooks", never the Sage row', nz.includes('accounting_files') && !nz.includes('accounting_files_sage'))
  const groupOf = id => O.tableGroups({ catalog: CAT, plans: O.tableColumns(CAT, 'GB'), connection: true, sage: true }).find(g => g.rows.some(r => r.id === id))?.group
  t('sections: loyalty and Google review requests under marketing; forecasts, files and the connection under running the business',
    groupOf('loyalty_stamp_cards') === 'marketing' && groupOf('google_review_requests') === 'marketing' && ['sales_forecasts', 'accounting_files_sage', 'accounting_connection'].every(id => groupOf(id) === 'run'),
    ['loyalty_stamp_cards', 'google_review_requests', 'sales_forecasts', 'accounting_files_sage', 'accounting_connection'].map(id => `${id}:${groupOf(id)}`))
  t('no comingSoon on any of the new rows', L.FEATURE_TABLE.filter(r => ['loyalty_stamp_cards', 'google_review_requests', 'sales_forecasts', 'accounting_files_sage', 'accounting_files', 'accounting_connection'].includes(r.id)).every(r => !r.comingSoon))

  // ══ §3 ══
  head('§3 the pricing cards and the /features lede')
  const offer = O.offerPlans(CAT, 'GB')
  const keys = offer.map(p => p.plan.key)
  t('GB offers Pay as you go, Pro, Unlimited', JSON.stringify(keys) === JSON.stringify(['payg', 'pro', 'unlimited']), keys)
  const bullets = (i, connection) => O.addedFeatureBullets(CAT, offer[i], offer[i - 1], undefined, { connection }).map(b => b.feature)
  for (const connection of [false, true]) {
    const pro = bullets(1, connection)
    const at = pro.indexOf('event_types')
    const want = ['loyalty', 'forecasting', ...(connection ? ['accounting_connection'] : [])]
    t(`Pro, connection ${connection ? 'ON' : 'off'}: ${want.join(', ')} straight after event_types`, at >= 0 && JSON.stringify(pro.slice(at + 1, at + 1 + want.length)) === JSON.stringify(want)
      && (connection || !pro.includes('accounting_connection')), pro)
    const unl = bullets(2, connection)
    t(`Unlimited, connection ${connection ? 'ON' : 'off'}: none of the three (it adds only what Pro lacks)`, !unl.some(f => ['loyalty', 'forecasting', 'accounting_connection'].includes(f)), unl)
    const up = O.upgradeSummary(CAT, offer, { connection }).features
    t(`the /features lede, connection ${connection ? 'ON' : 'off'}: loyalty and forecasting ${connection ? 'and the connection ' : ''}listed`, up.includes('loyalty') && up.includes('forecasting') && up.includes('accounting_connection') === connection, up)
  }
  const tp = L.translatorFor('en-GB', 'pricing')
  t('the bullet words: "Loyalty cards", "Sales forecasts & prep lists", "Xero & QuickBooks connection"',
    tp('added.loyalty') === 'Loyalty cards' && tp('added.forecasting') === 'Sales forecasts & prep lists' && tp('added.accounting_connection') === 'Xero & QuickBooks connection')
  t('the bullets come from the plan switches, not typed: ADDED_FEATURE_BULLETS lists the three after event_types, none hidden',
    (() => { const a = L.ADDED_FEATURE_BULLETS; const i = a.findIndex(b => b.feature === 'event_types'); return a.slice(i + 1, i + 4).map(b => b.feature).join() === 'loyalty,forecasting,accounting_connection' && !a.some(b => b.hidden && ['loyalty', 'forecasting', 'accounting_connection'].includes(b.feature)) })())

  // ══ §4 ══
  head('§4 the loyalty page — only where an offered plan has loyalty')
  t('GB: the four pages, the loyalty page fourth', L.offeredSolutionPages(CAT, 'GB').join() === 'food-truck-pre-order-system,food-truck-online-ordering,food-truck-kitchen-display-system,food-truck-loyalty-program', L.offeredSolutionPages(CAT, 'GB'))
  const NOLOY = { ...CAT, features: [...CAT.features.filter(f => f.feature !== 'loyalty'), ...['payg', 'pro', 'unlimited'].map(k => ({ planKey: k, feature: 'loyalty', enabled: false }))] }
  t('a catalogue where no offered plan has loyalty: the page is not offered (404, no sitemap / footer / llms entry)', !L.solutionPageOffered('food-truck-loyalty-program', NOLOY, 'GB') && L.offeredSolutionPages(NOLOY, 'GB').length === 3)
  const PAYGONLY = { ...CAT, prices: CAT.prices.map(p => p.countryCode === 'GB' ? { ...p, offered: p.planKey === 'payg', trialEnd: p.planKey === 'payg' } : p) }
  t('a country offering only Pay as you go (post-deploy rows): not offered', !L.solutionPageOffered('food-truck-loyalty-program', PAYGONLY, 'GB'))
  t('the other three pages never depend on a plan', L.UNGATED_SOLUTION_PAGES.length === 3 && L.UNGATED_SOLUTION_PAGES.every(p => L.solutionPageOffered(p, NOLOY, 'GB')))

  // ══ §5 ══
  head('§5 /llms.txt')
  for (const connection of [false, true]) {
    const txt = L.llmsText([GB], CAT, [], null, { connection })
    t(`connection ${connection ? 'ON' : 'off'}: links the loyalty page (/uk/food-truck-loyalty-program)`, /\/uk\/food-truck-loyalty-program/.test(txt))
    t(`connection ${connection ? 'ON' : 'off'}: "Loyalty cards: A digital loyalty card … (Pro and Unlimited)"`, txt.includes('- Loyalty cards: A digital loyalty card for your customers. One stamp per visit, a reward you choose, and no app or account needed. (Pro and Unlimited)'))
    t(`connection ${connection ? 'ON' : 'off'}: forecasts line with "(Pro and Unlimited)"; reviews line with no plans`, /- Sales forecasts & prep lists: See how many orders .* \(Pro and Unlimited\)/.test(txt) && /- Google review requests: An automatic email after collection .*60 days\.\n/.test(txt))
    t(`connection ${connection ? 'ON' : 'off'}: the accounting files line names Sage for the UK only`, /- Accounting files for Xero and QuickBooks \(and Sage in United Kingdom\): Download your daily sales/.test(txt), txt.split('\n').find(l => /Accounting files/.test(l)))
    t(`connection ${connection ? 'ON' : 'off'}: the connection line ${connection ? 'is there' : 'is NOT there'}`, /- Xero & QuickBooks connection: /.test(txt) === connection)
    if (!connection) t('no wallet named', !/wallet/i.test(txt))
  }
  const txtNZ = L.llmsText([XX], CATX, [], null, {})
  t('a list with no Sage country: "Accounting files for Xero and QuickBooks" with no Sage', /- Accounting files for Xero and QuickBooks: /.test(txtNZ) && !/Sage/.test(txtNZ))

  // ══ §6 ══
  head('§6 the FAQ migration — 20261192_faq_new_features.sql (NOT run)')
  const MIG = 'supabase/migrations/20261192_faq_new_features.sql'
  const sql = read(MIG)
  const code = sql.replace(/--.*$/gm, '')
  const rows = [...code.matchAll(/\('(fa000002-0000-4000-8000-00000000f10\d)', '(fa000001-0000-4000-8000-00000000000\d)', (\d+),\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)',\s*'(\w+)', '(\w+)', now\(\), 'website-features-1'\)/g)]
    .map(m => ({ id: m[1], section: m[2].slice(-1), position: +m[3], q: m[4].replace(/''/g, "'"), a: m[5].replace(/''/g, "'"), showIn: m[6], status: m[7] }))
  t('four rows, published, show_in all', rows.length === 4 && rows.every(r => r.status === 'published' && r.showIn === 'all'), rows.map(r => r.id))
  t('placement: loyalty 4·6, reviews 4·7, forecasting 5·8, accounting 5·9', rows.map(r => `${r.section}·${r.position}`).join() === '4·6,4·7,5·8,5·9')
  t('the questions are Dominic\'s', JSON.stringify(rows.map(r => r.q)) === JSON.stringify(['Can I offer my customers a loyalty card?', 'Can HatchGrab help me get more Google reviews?', 'How does forecasting work?', 'Does HatchGrab work with Xero, QuickBooks or Sage?']))
  t('plan names from data ({plansWith.loyalty}, {plansWith.forecasting}); Sage through {accounting.software}', rows[0].a.includes('{plansWith.loyalty}') && rows[2].a.includes('{plansWith.forecasting}') && rows[3].a.includes('{accounting.software}') && !/\bPro and Unlimited\b/.test(rows.map(r => r.a).join(' ')))
  t('forecasting: no weather, no time of day (Q1 A)', !/weather|time of day|day and time/i.test(rows[2].a) && /same day of the week/.test(rows[2].a))
  t('reviews: "Every customer who gives their email is asked" (Q4 A)', rows[1].a.includes('Every customer who gives their email is asked, never more than once every 60 days'))
  t('runs only after 20261184 and 20261187 (self-check refuses otherwise), all in one transaction, additive, with a self-check',
    /plan_key = 'payg' and feature = 'forecasting' and enabled = false/.test(code) && /plan_key = 'payg' and feature = 'loyalty' and enabled = false/.test(code)
    && /begin;[\s\S]*commit;/.test(code) && /on conflict \(id\) do nothing/.test(code) && !/\b(update|delete)\s+public\./i.test(code))
  const world = { catalog: CAT, aliases: [], countries: [{ settings: GB, apps: true }, { settings: XX, apps: true }] }
  const worldX = { ...world, catalog: CATX }
  for (const r of rows) {
    const item = { questionEn: r.q, answerEn: r.a, answerSinglePlanEn: null, showIn: r.showIn }
    const gb = L.resolveItem(item, worldX, worldX.countries[0], 'en-GB'), nzR = L.resolveItem(item, worldX, worldX.countries[1], 'en-GB')
    t(`${r.id.slice(-4)}: resolves in GB and in a non-Sage country, no problems`, gb.shown && !gb.problems.length && nzR.shown && !nzR.problems.length, { gb: gb.problems, nz: nzR.problems })
    t(`${r.id.slice(-4)}: passes the publish check`, L.checkItem(item, worldX).ok, L.checkItem(item, worldX).sentences)
    if (r.id.endsWith('f101')) t('loyalty (GB, post-deploy): "Yes, on Pro and Unlimited."', gb.text.startsWith('Yes, on Pro and Unlimited.'), gb.text)
    if (r.id.endsWith('f103')) t('forecasting (GB, post-deploy): "On Pro and Unlimited, HatchGrab shows…"', gb.text.startsWith('On Pro and Unlimited, HatchGrab shows'), gb.text)
    if (r.id.endsWith('f104')) {
      // ⚠️ RE-PINNED (website-features-2, 26 December 2026): Dominic reworded the answer so no possessive follows the program names
      t('accounting, GB: "…ready to import into Xero, QuickBooks or Sage, or as a summary…"', gb.text.includes('ready to import into Xero, QuickBooks or Sage, or as a summary for your accountant.'), gb.text)
      t('accounting, a non-Sage country: "…ready to import into Xero or QuickBooks, or as a summary…" (no Sage)', nzR.text.includes('ready to import into Xero or QuickBooks, or as a summary for your accountant.') && !/Sage/.test(nzR.text), nzR.text)
    }
  }
  const pre = { ...world, catalog: { ...CAT, features: CAT.features.filter(f => !(f.planKey === 'payg' && ['loyalty', 'forecasting'].includes(f.feature))) } }
  const preGb = L.resolveItem({ questionEn: rows[0].q, answerEn: rows[0].a, answerSinglePlanEn: null, showIn: 'all' }, pre, pre.countries[0], 'en-GB')
  t('why it must wait for 20261187: before it, the loyalty answer would read "Pay as you go, Pro and Unlimited"', preGb.text.startsWith('Yes, on Pay as you go, Pro and Unlimited.'), preGb.text)

  // ══ §7 ══
  head('§7 the landing\'s 8 cards and the product information lines')
  const en = JSON.parse(read('messages/en-GB.json'))
  const titles = c => c.cards.map(x => x.title)
  for (const [sage, connection, key] of [[true, false, 'profitText'], [false, false, 'profitTextNoSage'], [true, true, 'profitTextSent'], [false, true, 'profitTextSentNoSage']]) {
    const c = L.moreBuiltInCopyFor('en-GB', { sage, connection })
    t(`sage ${sage ? 'yes' : 'no'}, connection ${connection ? 'ON' : 'off'}: 8 cards in Dominic's order, card 7 = more.${key}`,
      JSON.stringify(titles(c)) === JSON.stringify(['Stock control', 'Meal deals & add-ons', 'Festival prices & private events', 'Ticket printing', 'Loyalty cards', 'Google reviews', 'Profit, forecasts & accounting', 'Certificates & reminders'])
      && c.cards[6].text === en.landingNew.more[key] && c.cards[4].icon === 'gift' && c.cards[5].icon === 'star', titles(c))
  }
  const m = en.landingNew.more
  t('the line under the heading', m.line === 'Loyalty, forecasts, accounting, stock and paperwork, all in one place.')
  t('the four card-7 texts (Q2 B)', m.profitText.endsWith('Sales files ready for Xero, QuickBooks or Sage.') && m.profitTextNoSage.endsWith('Sales files ready for Xero or QuickBooks.')
    && m.profitTextSent.endsWith('Sales sent to Xero or QuickBooks automatically, or files for Sage.') && m.profitTextSentNoSage.endsWith('Sales sent to Xero or QuickBooks automatically.')
    && [m.profitText, m.profitTextNoSage, m.profitTextSent, m.profitTextSentNoSage].every(s => s.startsWith('See what you made at each pitch and what to prep for the next. ')))
  t('Automatic schedule import and Staff logins are off the landing (keys gone; still rows in the features table)', !('importsTitle' in m) && !('staffText' in m) && L.FEATURE_TABLE.some(r => r.id === 'schedule_import') && L.FEATURE_TABLE.some(r => /staff|multi_user/.test(r.id)))
  const pi = read('app/(public)/(site)/product-information/page.tsx')
  t('product information: the new lines use the features table words ("{name}: {detail}"), the connection only when switched on, Sage per country',
    /newFeatureItems\(s, catalog, plans, await accountingConnectionShown\(\), t\)/.test(pi) && /SAGE_COUNTRIES\.includes\(s\.countryCode\) \? 'accounting_files_sage' : 'accounting_files'/.test(pi) && en.productInfo.truck.named === '{name}: {detail}')

  // ══ §8 ══
  head('§8 messages')
  const S = JSON.parse(read('docs/website-features-1/strings-en.json'))
  const bases = fs.readFileSync(path.join(REPO, 'docs/website-features-1/bases.txt'), 'utf8').split(/\s+/).filter(Boolean)
  const ph = s => [...new Set([...String(s).matchAll(/\{\s*(\w+)\s*[,}]/g)].map(x => x[1]))].sort().join(',')
  const balanced = s => { let d = 0; for (const ch of s) { if (ch === '{') d++; if (ch === '}') d--; if (d < 0) return false } return d === 0 }
  t(`${bases.length} language bases listed`, bases.length === 54)
  const missing = [], badPh = [], wallet = []
  for (const loc of bases) {
    const f = flat(JSON.parse(read(`messages/${loc}.json`)))
    for (const [k, v] of Object.entries(S)) {
      const x = f[k]
      if (typeof x !== 'string' || !x.trim()) { missing.push(`${loc}:${k}`); continue }
      if (ph(x) !== ph(v) || !balanced(x)) badPh.push(`${loc}:${k}`)
      if (/wallet/i.test(x)) wallet.push(`${loc}:${k}`)
    }
  }
  t('every new or changed key is in all 54 bases', !missing.length, missing.slice(0, 30))
  // The CHANGED keys (their English changed) must have been translated again: each base's value differs from the one at the base commit
  // ca196fe6 (loyalty-3's last commit, the tree this work started from). Skipped when that commit is not in the repository.
  const { execFileSync } = require('child_process')
  const BASE_REF = 'ca196fe6'
  const atBase = loc => { try { return flat(JSON.parse(execFileSync('git', ['show', `${BASE_REF}:messages/${loc}.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 }))) } catch { return null } }
  const enBase = atBase('en-GB')
  if (enBase) {
    const changed = Object.keys(S).filter(k => typeof enBase[k] === 'string' && enBase[k] !== S[k])
    t(`the changed English keys: ${changed.join(', ')}`, changed.length === 5, changed)
    const same = []
    for (const loc of bases) { const was = atBase(loc), now = flat(JSON.parse(read(`messages/${loc}.json`))); for (const k of changed) if (was && was[k] === now[k]) same.push(`${loc}:${k}`) }
    t('…each translated again in all 54 bases (no base keeps its old value)', !same.length, same.slice(0, 30))
  }
  t('…with the English placeholders and balanced braces (ICU shape)', !badPh.length, badPh.slice(0, 30))
  t('…and no wallet named', !wallet.length, wallet)
  // seo-wording-2's limits for every search page: a title under 60 characters, a description under 155, in every language
  const long = []
  for (const loc of ['en-GB', ...bases]) { const f = flat(JSON.parse(read(`messages/${loc}.json`))); const n = v => [...String(v || '')].length
    if (n(f['seo.loyalty.title']) > 59) long.push(`${loc} title ${n(f['seo.loyalty.title'])}`); if (n(f['seo.loyalty.description']) > 154) long.push(`${loc} description ${n(f['seo.loyalty.description'])}`) }
  t('the loyalty page: title under 60 characters and description under 155, in English and every base', !long.length, long)
  // A real ICU parse of every new value in every file that has it (the bundled translator's parser: intl-messageformat)
  const { IntlMessageFormat } = require(path.join(REPO, 'node_modules/intl-messageformat'))
  const icuBad = []
  for (const file of fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json'))) {
    const loc = file.slice(0, -5); const f = flat(JSON.parse(read(`messages/${file}`)))
    for (const k of Object.keys(S)) if (typeof f[k] === 'string') { try { new IntlMessageFormat(f[k], loc) } catch (e) { icuBad.push(`${loc}:${k}: ${e.message}`) } }
  }
  t('every new value parses as ICU in every file that has it', !icuBad.length, icuBad.slice(0, 20))
  // no "stamp card" in an English marketing string (en-GB and every English regional file)
  const MARKETING = /^(landing|landingNew|landingNav|landingFooter|landingHeader|featuresPage|planFeatures|planPrompt|planTable|pricing|seo|solutionPages|productInfo|comparison|guides|faq|about)\./
  const stamp = []
  for (const file of fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^en-/.test(f))) {
    const f = flat(JSON.parse(read(`messages/${file}`)))
    for (const [k, v] of Object.entries(f)) if (MARKETING.test(k) && /stamp[- ]card/i.test(String(v))) stamp.push(`${file}:${k}`)
  }
  t('no "stamp card" left in any English marketing string', !stamp.length, stamp)
  const ja = flat(JSON.parse(read('messages/ja-JP.json'))), hk = flat(JSON.parse(read('messages/zh-HK.json')))
  t('item 8c: ja-JP has no ロイヤルティカード left and uses ポイントカード', !Object.values(ja).some(v => String(v).includes('ロイヤルティカード')) && Object.values(ja).filter(v => String(v).includes('ポイントカード')).length >= 20)
  t('item 8c: zh-HK has no 會員獎賞卡 left and uses 獎賞卡', !Object.values(hk).some(v => String(v).includes('會員獎賞卡')) && Object.values(hk).filter(v => String(v).includes('獎賞卡')).length >= 19)
  const stale = []
  for (const file of fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json'))) {
    const mm = JSON.parse(read(`messages/${file}`)).landingNew?.more || {}
    for (const k of ['staffText', 'importsTitle', 'importsText']) if (k in mm) stale.push(`${file}:${k}`)
  }
  t('the dropped card keys are gone from every message file', !stale.length, stale)

  console.log(`\nwebsite-features-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
