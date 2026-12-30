#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/plan-features-1.cjs — plan-features-1 (Dominic, 15 December 2026; docs/plan-features-1-report.md).
//
//   node scripts/plan-features-1.cjs        (no network, no database, no browser, no live truck)
//
// WHAT IT GUARDS
//   §1  the data: supabase/migrations/20261160_plan_features_1.sql switches ticket_printing and branded_qr_code OFF for Pay as you
//       go only — Pro, Unlimited and the trial keep them; Demo and Tester untouched; no truck row touched; a self-check inside.
//   §2  access, on the seeded catalogue (every migration in the repo): Pay as you go refused both; Pro, Unlimited, a running trial
//       allowed; an ENDED trial refused in a Pay-as-you-go country and allowed where the trial ends into Unlimited; an override
//       still wins both ways.
//   §3  🔴 THE STANDING ORDER RULE, on every plan feature list, in GB, US and a one-plan (Unlimited-only) country:
//       within each section, rows by availability — on every plan · all but the first plan · … · "Coming soon" last — and the
//       list's own order inside a tier. The lists: tableGroups (cards on and off), each card's added bullets, the one-plan card's
//       extras, the base bullets, the /features lede (upgradeSummary), and the enquiry answer pack (source). Plus the two
//       placements Dominic named, and a synthetic catalogue that moves a feature to Unlimited only — the row must move with it
//       (the order is computed, not typed).
//   §4  every renderer reaches the helper (the plan table on desktop and its phone rows, the compact table, the plans PDF, the
//       cards, the lede, the answer pack) and nobody else sorts.
//   §5  the upgrade prompt names every plan with the feature, in the page's language ("… is included on Pro and Unlimited."),
//       rendered for real (production bundle), with the plan line and the existing Billing link; iOS keeps the words only.
//   §6  the screens: printing — the card's plan prompt and the watcher's gate; branded QR — Manage shows Standard selected, the
//       prompt and the printed-codes line, the enlarged view explains, the private-event code drops the logo, the dashboard's
//       fullscreen code drops it; every QR is drawn from the same ordering link whatever the plan (a printed code keeps working).
//   §7  the new line (manageSettings.qr.planLockedNote) in every file that has the QR words.
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp under $TMPDIR/hatchgrab-harness/, removed on exit
const fs = require('fs')
const path = require('path')
const { seedCatalog } = require('./_plans-catalog-fixture.cjs')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'plan-features-1' })
const { createElement: h } = require('react')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  ✗ ' + label + (detail !== undefined ? '\n      ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700) : '')) } }
const head = s => console.log('\n── ' + s + ' ' + '─'.repeat(Math.max(0, 92 - s.length)))
const read = p => fs.readFileSync(path.join(REPO, p), 'utf8')
const codeOf = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')
const PROD = { define: { 'process.env.NODE_ENV': '"production"' } }

;(async () => {
  const L = await kit.bundle('pf1-lib', [
    "export * as O from '@/lib/plan-offer'",
    "export * as P from '@/lib/plans'",
    "export { FEATURE_TABLE, FEATURE_GROUPS, BASE_CARD_BULLETS, ADDED_FEATURE_BULLETS } from '@/lib/feature-table'",
    "export { FEATURES } from '@/lib/features'",
    "export { PlanPrompt } from '@/components/PlanPrompt'",
    "export { PlanCatalogProvider } from '@/components/PlanCatalogProvider'",
    "export { CountrySettingsProvider } from '@/components/CountrySettingsProvider'",
    "export { PricingPolicyProvider } from '@/components/PricingPolicy'",
    "export { I18nContext } from '@/lib/i18n/use-t'",
    "export { comparisonAvailability } from '@/lib/comparison'",
    "export { ourAnswer } from '@/lib/comparison-features'",
    "export { translatorFor } from '@/lib/i18n/translator'",
    "import '@/lib/i18n/catalog/comparison'",
  ].join('\n'), { ...PROD, stubs: { '@/lib/commerce-policy': 'export function purchaseCtaAllowed() { return !globalThis.__ios }' } })
  const { O, P } = L
  const CATALOG = seedCatalog(REPO)

  // ══ §1 ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§1 the data: Pay as you go loses the two; nothing else changes')
  const MIG = 'supabase/migrations/20261160_plan_features_1.sql'
  const sql = fs.existsSync(path.join(REPO, MIG)) ? read(MIG) : ''
  const sqlCode = sql.replace(/--.*$/gm, '')
  const rows = [...sqlCode.matchAll(/\('(\w+)', '(\w+)', (true|false)\)/g)].map(m => m.slice(1).join(':'))
  t(`${MIG}: exactly two rows, payg:ticket_printing:false and payg:branded_qr_code:false`, JSON.stringify(rows) === JSON.stringify(['payg:ticket_printing:false', 'payg:branded_qr_code:false']), rows)
  t('…an upsert into public.plan_features only — no truck row, no plan, no override, no other table written',
    /insert into public\.plan_features \(plan_key, feature, enabled\) values/.test(sqlCode) && /on conflict \(plan_key, feature\) do update/.test(sqlCode)
    && !/\b(update|delete|insert into)\s+public\.(trucks|plans|plan_prices|operators)\b/i.test(sqlCode) && !/feature_overrides|qr_code_style|trial_expires_at\s*=/.test(sqlCode))
  t('…with a self-check: 2 payg rows off and NO other plan carrying a row for these features', /if n_payg <> 2 then raise exception/.test(sqlCode) && /if n_other <> 0 then raise exception/.test(sqlCode))
  // The comparison pages' "Printed kitchen tickets" row reads the plan switch instead of a typed "Yes" (brief step 5: no hard-coding).
  // ⚠️ RE-PINNED (plan-features-1b, Dominic: "Keep the 'printer not supplied' note"): plan:ticket_printing;note.
  t('…and the comparison row "tickets" moves from the typed fixed:yes:note to plan:ticket_printing;note (the plan AND its note), guarded, self-checked',
    /update public\.comparison_features set hatchgrab_source = 'plan:ticket_printing;note'\s+where key = 'tickets' and hatchgrab_source = 'fixed:yes:note';/.test(sqlCode)
    && /comparison_features where key = 'tickets' and hatchgrab_source = 'plan:ticket_printing;note'\) <> 1 then/.test(sqlCode)
    && (sqlCode.match(/update public\.\w+/g) || []).join() === 'update public.comparison_features')
  const CF = JSON.parse(read('data/comparison-features/features.json')).features
  t('data/comparison-features/features.json (the shipped list) agrees: tickets = plan:ticket_printing;note', CF.find(f => f.key === 'tickets')?.hatchgrab_source === 'plan:ticket_printing;note')
  // ("qr" is "Table / QR ordering at seats" — table numbers, not branded codes; no comparison row is about branded codes.)
  const typed = CF.filter(f => /^fixed:/.test(f.hatchgrab_source) && /ticket|print|brand/i.test(f.key))
  t('no comparison row about printing or branded codes is typed (fixed:) any more', !typed.length, typed.map(f => f.key))
  const offRows = CATALOG.features.filter(f => ['ticket_printing', 'branded_qr_code'].includes(f.feature)).map(f => `${f.planKey}:${f.feature}:${f.enabled}`).sort()
  t('the seeded catalogue (every migration in the repo) carries exactly those two rows', JSON.stringify(offRows) === JSON.stringify(['payg:branded_qr_code:false', 'payg:ticket_printing:false']), offRows)
  for (const k of ['pro', 'unlimited', 'trial', 'demo', 'tester']) {
    t(`${k}: both features still on in the plan table`, P.planAllowsFeature(CATALOG, k, 'ticket_printing') && P.planAllowsFeature(CATALOG, k, 'branded_qr_code'))
  }
  t('private events and offline protection: on for every plan, Pay as you go included (not moved)',
    ['payg', 'pro', 'unlimited', 'trial'].every(k => P.planAllowsFeature(CATALOG, k, 'private_events') && P.planAllowsFeature(CATALOG, k, 'offline_protection')))

  // ══ §2 ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§2 access: who keeps them, who loses them')
  const NOW = new Date('2026-12-15T12:00:00Z')
  const TWO = ['ticket_printing', 'branded_qr_code']
  const can = (truck, f) => P.truckCan({ feature_overrides: {}, country: 'GB', ...truck }, CATALOG, f, NOW)
  const both = truck => TWO.map(f => can(truck, f)).join('/')
  t('Pay as you go: refused both', both({ plan: 'payg', trial_expires_at: null }) === 'false/false')
  t('Pro: both', both({ plan: 'pro', trial_expires_at: null }) === 'true/true')
  t('Unlimited: both', both({ plan: 'unlimited', trial_expires_at: null }) === 'true/true')
  t('a running trial: both (the trial keeps every feature)', both({ plan: 'trial', trial_expires_at: '2027-01-31T00:00:00Z' }) === 'true/true')
  t('a trial that ENDED yesterday, GB (ends into Pay as you go): refused both', both({ plan: 'trial', trial_expires_at: '2026-12-14T00:00:00Z' }) === 'false/false')
  // A one-plan country, the Mexico shape: Unlimited is its trial-end plan (plan_prices.is_trial_end) — modelled on the seed.
  const MXCAT = { ...CATALOG, prices: [...CATALOG.prices, ...CATALOG.prices.filter(p => p.countryCode === 'GB').map(p => ({ ...p, countryCode: 'MX', offered: p.planKey === 'unlimited', trialEnd: p.planKey === 'unlimited' }))] }
  const canMX = (truck, f) => P.truckCan({ feature_overrides: {}, country: 'MX', ...truck }, MXCAT, f, NOW)
  t('a trial that ENDED in a one-plan country (ends into Unlimited, as Mexico): keeps both', TWO.every(f => canMX({ plan: 'trial', trial_expires_at: '2026-12-14T00:00:00Z' }, f)))
  t('an override still wins: true grants a Pay as you go truck, false refuses a Pro truck',
    TWO.every(f => can({ plan: 'payg', feature_overrides: { [f]: true } }, f)) && TWO.every(f => !can({ plan: 'pro', feature_overrides: { [f]: false } }, f)))
  const blocks = P.planBlocks({ plan: 'payg', trial_expires_at: null }, CATALOG, 'GB', NOW)
  t('the server\'s plan_blocks (dashboard / iPad / Android app, no catalogue) block both for Pay as you go, naming Pro',
    TWO.every(f => blocks[f]?.upgradeTo?.key === 'pro'))
  t('…and carry every plan that has them, in order: Pro, Unlimited', TWO.every(f => JSON.stringify(blocks[f]?.upgradeTo?.plansWith) === JSON.stringify(['Pro', 'Unlimited'])), blocks.ticket_printing)

  // ══ §3 ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§3 🔴 the standing order: by availability in every section, computed from the plan data')
  const FT = L.FEATURE_TABLE
  const handPos = id => FT.findIndex(r => r.id === id)
  /** The rule, checked on one ordered list: tiers never go down, and inside a tier the hand order is kept. */
  const obeys = (items, plans, catalog, posOf) => {
    const tiers = items.map(x => O.availabilityTier(x, catalog, plans))
    for (let i = 1; i < items.length; i++) {
      if (tiers[i] < tiers[i - 1]) return `tier goes down at ${i}: ${JSON.stringify(items[i - 1])} (${tiers[i - 1]}) → ${JSON.stringify(items[i])} (${tiers[i]})`
      if (tiers[i] === tiers[i - 1] && posOf && posOf(items[i]) < posOf(items[i - 1])) return `hand order broken inside tier ${tiers[i]} at ${i}`
    }
    const soonAt = items.findIndex(x => x.comingSoon)
    if (soonAt >= 0 && items.slice(soonAt).some(x => !x.comingSoon)) return 'a row after a Coming soon row is not coming soon'
    return null
  }
  const COUNTRIES = [['GB', CATALOG], ['US', CATALOG], ['MX (one plan)', MXCAT]]
  for (const [cc, cat] of COUNTRIES) {
    const code = cc.slice(0, 2)
    const cols = O.tableColumns(cat, code)
    for (const cards of [true, false]) {
      const groups = O.tableGroups({ cards, catalog: cat, plans: cols })
      const bad = groups.map(g => [g.group, obeys(g.rows, cols, cat, r => handPos(r.id))]).filter(([, e]) => e)
      t(`${cc}, the plan table (cards ${cards ? 'on' : 'off'}): every section ordered by availability`, !bad.length, bad)
    }
    const offer = O.offerPlans(cat, code)
    for (let i = 1; i < offer.length; i++) {
      const b = O.addedFeatureBullets(cat, offer[i], offer[i - 1])
      t(`${cc}, the ${offer[i].plan.key} card's added bullets: by availability, coming soon last`, !obeys(b, offer, cat), obeys(b, offer, cat))
    }
    if (offer.length === 1) {
      const x = O.singlePlanExtras(cat, offer[0])
      t(`${cc}, the one-plan card's extras: coming soon last`, !obeys(x, offer, cat), obeys(x, offer, cat))
      const baseF = O.baseBullets(cat, offer[0]).map(k => L.BASE_CARD_BULLETS.find(b => b.key === k)?.feature).filter(Boolean)
      t(`${cc}, the one-plan card names no feature twice (kitchen ticket printing is a base bullet, not also an extra)`,
        !x.some(b => baseF.includes(b.feature)) && baseF.includes('ticket_printing'), { base: baseF, extras: x.map(b => b.feature) })
    }
    if (offer.length) {
      const base = O.baseBullets(cat, offer[0]).map(k => L.BASE_CARD_BULLETS.find(b => b.key === k))
      t(`${cc}, the first card's base bullets are all on every plan shown (tier 0)`, base.every(b => O.availabilityTier(b, cat, offer) === 0), base)
    }
    const up = O.upgradeSummary(cat, offer)
    const upItems = up.features.map(f => ({ feature: f, comingSoon: !!L.ADDED_FEATURE_BULLETS.find(b => b.feature === f)?.comingSoon }))
    t(`${cc}, the /features lede's feature list: by availability`, !obeys(upItems, offer, cat), obeys(upItems, offer, cat))
  }
  // The comparison pages: each group's rows by availability, from each row's hatchgrab_source (the shipped feature list).
  const CFEAT = JSON.parse(read('data/comparison-features/features.json')).features
  const cmpGroups = (cat, code) => {
    const offer = O.offerPlans(cat, code)
    const groups = [...new Set(CFEAT.map(f => f.group_key))]
    return groups.map(g => [g, O.byAvailability(CFEAT.filter(f => f.group_key === g).sort((a, b) => a.sort_order - b.sort_order), f => L.comparisonAvailability(f.hatchgrab_source), cat, offer)])
  }
  for (const [cc, cat] of COUNTRIES) {
    const code = cc.slice(0, 2), offer = O.offerPlans(cat, code)
    const bad = cmpGroups(cat, code).map(([g, fs]) => [g, obeys(fs.map(f => L.comparisonAvailability(f.hatchgrab_source)), offer, cat, null)]).filter(([, e]) => e)
    t(`${cc}, the comparison pages: every group ordered by availability (on every plan · fewer · a "No" · coming soon)`, !bad.length, bad)
  }
  const cmpGB = Object.fromEntries(cmpGroups(CATALOG, 'GB').map(([g, fs]) => [g, fs.map(f => f.key)]))
  t('GB comparison, kitchen: Printed kitchen tickets (now Pro and Unlimited) goes to the bottom, after the every-plan rows',
    JSON.stringify(cmpGB.kitchen) === JSON.stringify(['kds', 'buzzers', 'offline', 'vans', 'staff', 'reports', 'tickets']), cmpGB.kitchen)
  t('GB comparison, marketing: the Pro-and-Unlimited rows (WhatsApp, social posts) after the every-plan rows, coming soon last',
    JSON.stringify(cmpGB.marketing) === JSON.stringify(['domain', 'discovery', 'whatsapp', 'social', 'igmsg', 'loyalty']), cmpGB.marketing)
  console.log('      GB comparison order: ' + Object.entries(cmpGB).map(([g, ks]) => `${g}: ${ks.join(', ')}`).join(' | '))

  // The two placements Dominic named (GB).
  const gb = O.tableGroups({ catalog: CATALOG, plans: O.tableColumns(CATALOG, 'GB') })
  const online = gb.find(g => g.group === 'online').rows.map(r => r.id)
  const run = gb.find(g => g.group === 'run').rows
  t('GB Online orders: Branded QR code and Custom event types & pricing together at the bottom (hand order: branded first)',
    JSON.stringify(online.slice(-2)) === JSON.stringify(['branded_qr_code', 'event_types']), online)
  const lastRunNotSoon = run.filter(r => !r.comingSoon).pop()
  t('GB Run your service: Kitchen ticket printing is the last row before the Coming soon rows', lastRunNotSoon?.id === 'ticket_printing' && run.slice(run.indexOf(lastRunNotSoon) + 1).every(r => r.comingSoon), run.map(r => r.id))
  // Computed, not typed: make one feature Unlimited-only and the row must move to after the Pro-and-Unlimited rows.
  const UCAT = { ...CATALOG, features: [...CATALOG.features, { planKey: 'pro', feature: 'qr_menu', enabled: false }, { planKey: 'payg', feature: 'qr_menu', enabled: false }] }
  const uOnline = O.tableGroups({ catalog: UCAT, plans: O.tableColumns(UCAT, 'GB') }).find(g => g.group === 'online').rows.map(r => r.id)
  t('a synthetic catalogue with "QR code" on Unlimited only moves that row after the Pro-and-Unlimited rows (the order is computed)',
    JSON.stringify(uOnline.slice(-3)) === JSON.stringify(['branded_qr_code', 'event_types', 'qr_code']), uOnline)
  // …and with the two new rows taken away, the table is exactly the hand order again (the rule moves only what the data moves).
  const OLDCAT = { ...CATALOG, features: CATALOG.features.filter(f => !TWO.includes(f.feature)) }
  const oldRows = O.tableGroups({ catalog: OLDCAT, plans: O.tableColumns(OLDCAT, 'GB') }).flatMap(g => g.rows.map(r => r.id))
  // ⚠️ RE-PINNED (delivery-1, 15 December 2026): the hand order without the delivery rows — tableGroups leaves them out unless the
  // country has delivery (`delivery: true`), and this call passes none.
  // ⚠️ RE-PINNED (website-features-1, 26 December 2026): …and without the accounting rows tableGroups hides when it is passed neither
  // `connection` nor `sage` (the connection; the Sage-named files row — the no-Sage one shows).
  const handRows = L.FEATURE_GROUPS.flatMap(g => FT.filter(r => r.group === g && !O.DELIVERY_ROWS.includes(r.id) && !['accounting_connection', 'accounting_files_sage'].includes(r.id)).map(r => r.id))
  t('without this round\'s two rows the rendered order IS the hand order (nothing else moves today)', JSON.stringify(oldRows) === JSON.stringify(handRows), oldRows)

  // ══ §4 ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§4 every list reaches the one helper; nobody else sorts')
  const SURFACES = [
    // ⚠️ RE-PINNED (delivery-1, 15 December 2026): each renderer also passes `delivery` (the country's delivery_available), so the
    // "Delivery orders" row shows only where delivery is on. Still one call to tableGroups; the order is still byAvailability's.
    ['components/pricing/PlanTable.tsx (/features, Manage › Billing — desktop table and phone rows)', /tableGroups\(\{ cards: offersOnlineCardPayments\(settings\), delivery: settings\.deliveryAvailable === true, catalog, plans \}\)/],
    ['components/public/landing/FeaturesPlanTable.tsx (the new look\'s compact table)', /tableGroups\(\{ cards: offersOnlineCardPayments\(settings\), delivery: settings\.deliveryAvailable === true, catalog, plans \}\)/],
    ['lib/plans-pdf.ts (the plans PDF)', /tableGroups\(\{ cards: cardsOn, delivery: s\.deliveryAvailable === true, catalog, plans: tcols \}\)/],
    ['lib/enquiries/answer-pack-server.ts (the enquiry answer pack)', /FEATURE_GROUPS\.flatMap\(g => byAvailability\(FEATURE_TABLE\.filter\(r => r\.group === g\), r => r, catalog, columns\)\)/],
  ]
  for (const [label, re] of SURFACES) { const f = label.split(' ')[0]; t(`${label}`, re.test(codeOf(read(f)))) }
  t('lib/comparison.ts (the comparison pages): groups ordered through byAvailability with comparisonAvailability',
    /rows: byAvailability\(rows\.filter\(r => r\.group === g\), r => comparisonAvailability\(featureOf\.get\(r\.key\)\?\.hatchgrabSource \?\? ''\), catalog, offers\)/.test(codeOf(read('lib/comparison.ts'))))
  const po = codeOf(read('lib/plan-offer.ts'))
  t('lib/plan-offer.ts: the cards (addedFeatureBullets, singlePlanExtras) and the lede (upgradeSummary) order through byAvailability',
    (po.match(/byAvailability\(/g) || []).length === 4 && /export function byAvailability</.test(po)
    && /function addedFeatureBullets[\s\S]*?byAvailability\(/.test(po) && /function singlePlanExtras[\s\S]*?byAvailability\(/.test(po) && /function upgradeSummary[\s\S]*?byAvailability\(/.test(po))
  const SORTERS = ['components/pricing/PlanTable.tsx', 'components/public/landing/FeaturesPlanTable.tsx', 'lib/plans-pdf.ts', 'lib/feature-table.ts', 'components/pricing/PricingSection.tsx', 'components/public/landing/LandingPricing.tsx', 'app/(public)/(site)/features/page.tsx', 'lib/enquiries/answer-pack-server.ts']
  const sorting = SORTERS.filter(f => /\.(rows|features|bullets)[\s\S]{0,80}?\.sort\(|FEATURE_TABLE[\s\S]{0,200}?\.sort\(/.test(codeOf(read(f))))
  t('no renderer sorts a feature list itself', !sorting.length, sorting)
  t('no feature list surface lists features from FEATURES or FEATURE_TABLE directly in its own order (they ask plan-offer)',
    !/FEATURE_TABLE\.map\(/.test(codeOf(read('components/pricing/PlanTable.tsx'))) && !/FEATURE_TABLE\.map\(/.test(codeOf(read('lib/plans-pdf.ts')))
    && !/features: FEATURE_TABLE\.map\(r => \(\{\s*name: featureName\(r\.id\),\s*comingSoon: !!r\.comingSoon,\s*plans: columns/.test(codeOf(read('lib/enquiries/answer-pack-server.ts'))))

  // ══ §5 ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§5 the upgrade prompt names the plans that have the feature (per feature, from the data), in the page\'s language')
  const CS = require('./_country-settings-gb.cjs').gbFromSeed()
  const render = (feature, upgradeTo, locale = 'en-GB') => {
    let x = h(L.PlanPrompt, { feature, upgradeTo })
    x = h(L.PlanCatalogProvider, { catalog: CATALOG }, x)
    x = h(L.PricingPolicyProvider, { hidePricing: false }, x)
    x = h(L.CountrySettingsProvider, { settings: CS }, x)
    x = h(L.I18nContext.Provider, { value: { locale, setLocale() {} } }, x)
    return kit.renderStatic(x)
  }
  const txt = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  const pr = render('ticket_printing', blocks.ticket_printing.upgradeTo)
  t('printing (en-GB): "Kitchen ticket printing is included on Pro and Unlimited."', txt(pr).includes('Kitchen ticket printing is included on Pro and Unlimited.'), txt(pr))
  t('…then the plan line for Pro and "Upgrade →" to Billing (the existing link)', /Pro · £\d+/.test(txt(pr)) && /href="[^"]*tab=billing[^"]*"[^>]*>Upgrade →</.test(pr), pr)
  const qr = render('branded_qr_code', blocks.branded_qr_code.upgradeTo)
  t('branded QR (en-GB): "Branded QR codes are included on Pro and Unlimited."', txt(qr).includes('Branded QR codes are included on Pro and Unlimited.'), txt(qr))
  const de = render('ticket_printing', blocks.ticket_printing.upgradeTo, 'de-DE')
  t('de-DE: the plans joined in German ("Pro und Unlimited")', /Pro und Unlimited/.test(txt(de)), txt(de))
  // ⚠️ RE-PINNED (plan-features-1b, Dominic): "name the plans that actually include each locked feature, from the plan data".
  const one = render('ticket_printing', { ...blocks.ticket_printing.upgradeTo, plansWith: ['Unlimited'] })
  t('one plan with the feature: names THAT plan (from the data), not the upgrade plan', /included on Unlimited\./.test(txt(one)), txt(one))
  const none = render('ticket_printing', { ...blocks.ticket_printing.upgradeTo, plansWith: undefined })
  t('no list sent (an older server payload): names the upgrade plan alone', /included on Pro\./.test(txt(none)), txt(none))
  // Per feature, from the data: a catalogue where WhatsApp replies is on Unlimited only and social posts on every plan.
  const VCAT = { ...CATALOG, features: [...CATALOG.features.filter(f => !(f.feature === 'schedule_graphics')), { planKey: 'pro', feature: 'whatsapp_replies', enabled: false }] }
  const vBlocks = P.planBlocks({ plan: 'payg', trial_expires_at: null }, VCAT, 'GB', NOW)
  const renderV = f => txt(render(f, vBlocks[f]?.upgradeTo))
  t('per feature, from the data: WhatsApp on Unlimited only → "… included on Unlimited." (and its upgrade plan is Unlimited)',
    vBlocks.whatsapp_replies?.upgradeTo?.key === 'unlimited' && JSON.stringify(vBlocks.whatsapp_replies.upgradeTo.plansWith) === '["Unlimited"]' && / included on Unlimited\./.test(renderV('whatsapp_replies')), renderV('whatsapp_replies'))
  t('…while printing, in the same catalogue, still names Pro and Unlimited', /included on Pro and Unlimited\./.test(renderV('ticket_printing')), renderV('ticket_printing'))
  t('…and social posts, now on every plan, is not blocked at all (no prompt)', !vBlocks.schedule_graphics)
  const allBlocked = Object.keys(blocks)
  const wrong = allBlocked.filter(f => JSON.stringify(blocks[f].upgradeTo?.plansWith) !== JSON.stringify(P.publicPlans(CATALOG).filter(p => P.planAllowsFeature(CATALOG, p.key, f) && CATALOG.prices.some(r => r.planKey === p.key && r.countryCode === 'GB' && r.offered !== false)).map(p => p.name)))
  t(`every feature Pay as you go lacks today (${allBlocked.join(', ')}): its prompt lists exactly the GB plans whose switch is on`, !wrong.length, wrong)
  globalThis.__ios = true
  const ios = render('ticket_printing', blocks.ticket_printing.upgradeTo)
  delete globalThis.__ios
  t('iOS: the words stay, no purchase link (App Store 3.1.1)', txt(ios).includes('included on Pro and Unlimited') && !ios.includes('tab=billing'), ios)

  // ══ §6 ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§6 the screens: printing stops quietly; branded codes fall back to the plain code, same link')
  const ps = codeOf(read('components/printing/PrintingSettings.tsx'))
  t('printer settings: off by the PLAN → <PlanPrompt feature="ticket_printing" …> (the existing pattern); by an override → nothing',
    /if \(printBlock === 'plan'\) return <PlanPrompt feature="ticket_printing" upgradeTo=\{features\.upgradeTo\('ticket_printing'\)\} \/>/.test(ps) && /if \(printBlock !== null\) return null/.test(ps))
  const dash = codeOf(read('app/(app)/dashboard/[token]/page.tsx'))
  const up = codeOf(read('lib/printing/usePrinting.ts'))
  t('the print watcher runs only when the plan allows (canPrint) — off, it does not run at all: no error, no ticket, nothing on screen',
    /const canPrintTickets = features\.can\('ticket_printing'\)/.test(dash) && /canPrint: canPrintTickets/.test(dash) && /const active = isNativeApp\(\) && canPrint && enabled && ready && guardOk/.test(up))
  t('the dashboard\'s fullscreen code: the logo only while branded codes are allowed — same ordering link either way',
    /const showBrandedQr=features\.can\('branded_qr_code'\)&&truck\.qr_code_style==='branded'/.test(dash) && /generateQRWithLogo(?:SVG)?\(\s*orderUrl,\s*showBrandedQr\?truck\.logo:null/.test(dash))   // qr-crisp-1: the SVG twin since 30 Dec 2026
  const mg = codeOf(read('app/(app)/manage/[token]/page.tsx'))
  t('Manage › QR: a truck that lost branded codes sees Standard selected (display only — the stored choice is not written)',
    /if \(stored === 'branded' && !canBrand\) return 'standard'/.test(mg))
  t('Manage › QR: off by the plan → the prompt and the printed-codes line under the two cards',
    /\{features\.block\('branded_qr_code'\) === 'plan' && \(\s*<div className="mt-3 space-y-2">\s*<PlanPrompt feature="branded_qr_code" upgradeTo=\{features\.upgradeTo\('branded_qr_code'\)\} \/>\s*<p className="text-xs text-slate-500">\{t\('qr\.planLockedNote'\)\}<\/p>/.test(mg))
  t('Manage › QR: the enlarged view of a locked branded code explains by the PLAN (prompt + line), by an override as before',
    /features\.block\('branded_qr_code'\) === 'plan' \? \(\s*<div className="space-y-2">\s*<PlanPrompt feature="branded_qr_code"[^>]*\/>\s*<p className="text-sm text-slate-600">\{t\('qr\.planLockedNote'\)\}<\/p>/.test(mg) && /\{t\('qr\.lockedBody'\)\}/.test(mg))
  t('Manage › QR: no full-size branded image and no download while locked (unchanged)', /if \(style === 'branded' && !can\('branded_qr_code'\)\) \{\s*setQrModal\(\{ style, dataUrl: null, locked: true \}\)/.test(mg))
  t('Manage › private event link: the logo only with branded codes (else the plain code, same link)',
    /logoUrl=\{truck\.logo_storage_path && features\.can\('branded_qr_code'\)/.test(mg))
  const gq = codeOf(read('lib/generateQRCode.ts'))
  t('every code is drawn from the URL it is given and the logo is laid on top — no plan in the QR module, nothing that changes the link',
    /export async function generateQRWithLogo\(/.test(gq) && /export async function generateQRWithLogoSVG\(/.test(gq) && !/branded_qr_code|plan/.test(gq))   // qr-crisp-1: + the SVG twin
  t('the Manage QR cards draw both styles from the same orderUrl', (mg.match(/buildQr\(/g) || []).length >= 1 && !/brandedUrl|orderUrlBranded/.test(mg))

  // ══ §7 ══════════════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§7 the new lines, in every language (the QR note; the comparison plan + note)')
  const files = fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json'))
  const withQr = files.filter(f => JSON.parse(read('messages/' + f)).manageSettings?.qr?.lockedBody)
  const missing = withQr.filter(f => typeof JSON.parse(read('messages/' + f)).manageSettings.qr.planLockedNote !== 'string')
  t(`manageSettings.qr.planLockedNote in every file with the QR words (${withQr.length})`, withQr.length >= 60 && !missing.length, missing)
  t('en-GB: "Codes you’ve already printed keep working — they open the same ordering page."',
    JSON.parse(read('messages/en-GB.json')).manageSettings.qr.planLockedNote === 'Codes you’ve already printed keep working — they open the same ordering page.')
  // plan-features-1b (Dominic): "Keep the 'printer not supplied' note on the printed-tickets comparison row."
  const withCell = files.filter(f => JSON.parse(read('messages/' + f)).comparison?.cell?.fromPlan)
  const badNote = withCell.filter(f => { const c = JSON.parse(read('messages/' + f)).comparison.cell; return typeof c.fromPlanNote !== 'string' || !c.fromPlanNote.includes('{plan}') || !c.fromPlanNote.includes('{note}') || !c.fromPlanNote.startsWith(c.fromPlan.split('{plan}')[0]) })
  t(`comparison.cell.fromPlanNote in every file with the comparison cell words (${withCell.length}), built on its own "from {plan}" words`, withCell.length >= 60 && !badNote.length, badNote)
  const ticketsAns = L.ourAnswer({ hatchgrabSource: CF.find(f => f.key === 'tickets').hatchgrab_source }, { catalog: CATALOG, appFlags: { ios: true, android: true } })
  const cellText = locale => { const tc = L.translatorFor(locale, 'comparison'); const a = ticketsAns
    return `${tc('cell.yes')}, ${a.note.kind === 'plans' && a.note.message ? tc('cell.fromPlanNote', { plan: a.note.plans[0], note: tc('features.tickets.ours') }) : '?'}` }
  t('the printed-tickets cell, en-GB: "Yes, from Pro; in the iPad and Android app; printer not supplied"', cellText('en-GB') === 'Yes, from Pro; in the iPad and Android app; printer not supplied', cellText('en-GB'))
  t('…de-DE: "Ja, ab Pro; in der iPad- und Android-App; Drucker nicht enthalten"', cellText('de-DE') === 'Ja, ab Pro; in der iPad- und Android-App; Drucker nicht enthalten', cellText('de-DE'))
  const tcMX = L.ourAnswer({ hatchgrabSource: 'plan:ticket_printing;note' }, { catalog: { ...CATALOG, plans: CATALOG.plans.map(p => p.key === 'payg' || p.key === 'pro' ? { ...p, isPublic: false } : p) }, appFlags: { ios: true, android: true } })
  t('…and where every plan shown has printing (one plan: Unlimited), the note alone: "Yes, in the iPad and Android app; printer not supplied"', tcMX.value === 'yes' && tcMX.note?.kind === 'message', tcMX)
  t('lib/comparison.ts renders plans + note through cell.fromPlanNote with the row\'s own note', /a\.note\.message \? t\('cell\.fromPlanNote', \{ plan: a\.note\.plans\[0\], note: t\(`features\.\$\{f\.key\}\.ours`\) \}\)/.test(codeOf(read('lib/comparison.ts'))))

  console.log(`\n${fail ? '✗' : '✅'} plan-features-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
