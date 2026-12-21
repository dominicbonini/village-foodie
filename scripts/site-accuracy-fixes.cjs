#!/usr/bin/env node
// scripts/site-accuracy-fixes.cjs — site-accuracy-fixes (Dominic, 21 December 2026; docs/site-accuracy-fixes-report.md). Proves, against
// the real modules and messages (no network, no database):
//   1 · hreflang: every country page's set names each country under ITS OWN code (language + its country: en-AU → /au, en-WS → /ws,
//       en-MV → /mv, en-GB → /uk), never one shared locale for several countries; no code points at another country's page; x-default;
//   2 · the comparison pages' FAQ answer on cost without its card-processor sentence (plansSentence) in every language: the plans and
//       the language's own full stop, no card fee, no processor name;
//   3 · the delivery row: "plan:delivery" only where the country offers delivery, and that is "Yes, from Pro" on a catalogue where Pay as
//       you go has no delivery; the guide's "HatchGrab is for collection only" only where delivery is not offered;
//   4 · the German page (live, real page and twins over compare-de-1's fixtures): the TSE question is there (page, FAQPage JSON-LD,
//       .md); the sitemap lists the page with no hreflang in it;
//   5 · the TSE question is Germany's alone in the code (lib/comparison.ts), and the /compare calculator and the comparison table gate
//       their card-fee words on offersOnlineCardPayments.
require('./_harness-tmp.cjs') // tmp-cleanup-1
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'site-accuracy-fixes' })
const REPO = kit.REPO
const F = require('./_compare-de-1-fixtures.cjs')
const EF = require('./_europe-settings-fixtures.cjs')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

;(async () => {
  const L = await kit.bundle('saf-lib', [
    "export { hreflangOf, COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'",
    "export { countryPageAlternates } from '@/lib/marketing-meta'",
    "export { plansSentence, ourSourceFor, buildFit, NO_CARD_FEE } from '@/lib/comparison'",
    "export { ourAnswer } from '@/lib/comparison-features'",
  ].join('\n'))

  // The `comparison` words straight from messages/<locale>.json (simple {name} placeholders — the keys used here have no plurals).
  const comparisonT = locale => {
    const ns = JSON.parse(read(`messages/${locale}.json`)).comparison
    return (key, values = {}) => {
      const v = key.split('.').reduce((o, k) => (o == null ? o : o[k]), ns)
      if (typeof v !== 'string') return `comparison.${key}`
      return v.replace(/\{(\w+)\}/g, (m, k) => (k in values ? String(values[k]) : m))
    }
  }
  L.comparisonT = comparisonT

  head('1 · hreflang: each country under its own code')
  t('hreflangOf: en-AU/AU → en-AU, en-AU/WS → en-WS, en-GB/MV → en-MV, en-GB/GB → en-GB, de-AT/AT → de-AT, zh-HK/MO → zh-MO',
    L.hreflangOf('en-AU', 'AU') === 'en-AU' && L.hreflangOf('en-AU', 'WS') === 'en-WS' && L.hreflangOf('en-GB', 'MV') === 'en-MV'
    && L.hreflangOf('en-GB', 'GB') === 'en-GB' && L.hreflangOf('de-AT', 'AT') === 'de-AT' && L.hreflangOf('zh-HK', 'MO') === 'zh-MO')
  // The shared-locale groups the claims check found broken: 13 countries on en-AU, 12 on en-GB, 8 on en-US.
  const alts = [['GB', 'en-GB'], ['MV', 'en-GB'], ['JE', 'en-GB'], ['AU', 'en-AU'], ['VU', 'en-AU'], ['WS', 'en-AU'], ['US', 'en-US'], ['GU', 'en-US'],
    ['DE', 'de-DE'], ['AT', 'de-AT'], ['FR', 'fr-FR'], ['YT', 'fr-FR']].map(([code, locale]) => ({ code, locale }))
  for (const page of ['landing', 'features', 'faq', 'compare']) {
    const bad = [], selfMissing = []
    for (const a of alts) {
      const r = L.countryPageAlternates(page, a.code, alts)
      const keys = Object.keys(r.languages)
      if (keys.length !== alts.length + 1 || !r.languages['x-default']) bad.push(`${a.code}: ${keys.length} codes`)
      if (r.languages[L.hreflangOf(a.locale, a.code)] !== r.canonical) selfMissing.push(a.code)
      for (const [k, url] of Object.entries(r.languages)) {
        if (k === 'x-default') continue
        const region = k.split('-').pop(), seg = L.COUNTRY_PATH_SEGMENTS[region]
        if (!new RegExp(`^https://www\\.hatchgrab\\.com/${seg}(/|$)`).test(url)) bad.push(`${a.code}: ${k} → ${url}`)
      }
    }
    t(`${page}: every country's set has all ${alts.length} countries + x-default, each code at its own country's page, and names itself`, !bad.length && !selfMissing.length, { bad, selfMissing })
  }
  const uk = L.countryPageAlternates('landing', 'GB', alts).languages
  t('the /uk set: en-GB → /uk, en-MV → /mv, en-JE → /je, en-AU → /au, en-WS → /ws, en-US → /us, x-default → /',
    uk['en-GB'] === 'https://www.hatchgrab.com/uk' && uk['en-MV'] === 'https://www.hatchgrab.com/mv' && uk['en-JE'] === 'https://www.hatchgrab.com/je'
    && uk['en-AU'] === 'https://www.hatchgrab.com/au' && uk['en-WS'] === 'https://www.hatchgrab.com/ws' && uk['en-US'] === 'https://www.hatchgrab.com/us'
    && uk['x-default'] === 'https://www.hatchgrab.com/', uk)
  const cs = read('lib/comparison-server.ts'), legal = read('components/legal/translated-legal.tsx'), cmpPage = read('app/(public)/[country]/[section]/[slug]/page.tsx')
  t('the comparison set and the legal set key by hreflangOf too (never the bare locale); the comparison set has x-default',
    /out\[hreflangOf\(s\.locale, code\)\]/.test(cs) && /out\['x-default'\] = gb/.test(cs) && !/out\[s\.locale\]/.test(cs)
    && /languages\[hreflangOf\(locale, row\.countryCode\)\]/.test(legal) && !/languages\[locale\] =/.test(legal)
    && /\[hreflangOf\(r\.input\.settings\.locale, r\.input\.settings\.countryCode\)\]: url/.test(cmpPage))

  head('2 · the cost answer without its card-processor sentence, in every language')
  const files = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f))
  const bad2 = []
  let n = 0
  for (const f of files) {
    const msg = JSON.parse(read(`messages/${f}`)).comparison?.faq?.costA
    if (!msg) continue
    n++
    const locale = f.replace(/\.json$/, '')
    const out = L.plansSentence(L.comparisonT(locale), 'PLANS')
    const stop = /^\{plans\}([^\s\p{L}\p{N}{]*)/u.exec(msg)?.[1] ?? null
    if (stop === null || out !== 'PLANS' + stop || /Str[i]pe|\{|PLANS.*PLANS/.test(out)) bad2.push(`${locale}: «${out}» from «${msg}»`)
  }
  t(`plansSentence = the plans + the language's own full stop, nothing else, in all ${n} languages with the answer`, n > 50 && !bad2.length, bad2)
  t('…en-GB: "PLANS." · ja-JP: "PLANS。" · th-TH: "PLANS" (Thai has no full stop there)',
    L.plansSentence(L.comparisonT('en-GB'), 'PLANS') === 'PLANS.' && L.plansSentence(L.comparisonT('ja-JP'), 'PLANS') === 'PLANS。' && L.plansSentence(L.comparisonT('th-TH'), 'PLANS') === 'PLANS')

  head('3 · delivery')
  const delivery = { key: 'delivery', hatchgrabSource: 'fixed:no:note' }
  t('ourSourceFor: the delivery row is plan:delivery where delivery is offered, its own source where not; other rows unchanged',
    L.ourSourceFor(delivery, true).hatchgrabSource === 'plan:delivery' && L.ourSourceFor(delivery, false).hatchgrabSource === 'fixed:no:note'
    && L.ourSourceFor({ key: 'kds', hatchgrabSource: 'builtin' }, true).hatchgrabSource === 'builtin')
  const catalog = EF.CATALOG()
  catalog.features = [...catalog.features.filter(f => f.feature !== 'delivery'), { planKey: 'payg', feature: 'delivery', enabled: false }]
  const ctx = { catalog, appFlags: { ios: true, android: true } }
  const on = L.ourAnswer(L.ourSourceFor(delivery, true), ctx), off = L.ourAnswer(L.ourSourceFor(delivery, false), ctx)
  const proName = catalog.plans.find(p => p.key === 'pro')?.name
  t(`offered: "Yes, from ${proName}" (yes, plans note naming Pro); not offered: "No" with the row's note ("collection only")`,
    on.value === 'yes' && on.note?.kind === 'plans' && on.note.plans[0] === proName && off.value === 'no' && off.note?.kind === 'message', { on, off })
  const fit = offered => L.buildFit({ settings: { locale: 'en-GB', paymentModel: 'fee_from_payment', deliveryOffered: offered }, country: 'the United Kingdom', copy: null, rivals: [] }, L.comparisonT('en-GB'))
  t('the guide: "HatchGrab is for collection only" is left out where delivery is offered, kept where it is not',
    !fit(true).notSuits.some(l => /collection only/.test(l)) && fit(true).notSuits.length === 1 && fit(false).notSuits[0].includes('for collection only'), { on: fit(true).notSuits, off: fit(false).notSuits })

  head('4 · the German page (live) over compare-de-1\'s fixtures, and the sitemap')
  const R = await F.renderer(kit, 'saf-de')
  const live = await R.page({ status: 'live' })
  const ld = (live.html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g) || []).join('')
  t('DE page: the TSE question is shown, and is in the FAQPage JSON-LD', /Brauche ich trotzdem eine Kasse mit TSE\?/.test(live.html) && /TSE/.test(ld))
  const md = await R.twin('md', { status: 'live' })
  t('DE .md twin: the TSE question', md.status === 200 && md.body.includes('Brauche ich trotzdem eine Kasse mit TSE?'))
  const langs = live.meta?.alternates?.languages ?? {}
  t('DE page head: de-DE names this page; x-default is there only when the UK page is live (it is off in this fixture)',
    langs['de-DE'] === 'https://www.hatchgrab.com/de/vergleich/foodtruck-bestellsystem' && !('x-default' in langs), langs)
  const sm = await R.sitemap({ status: 'live' })
  const deEntry = sm.find(e => e.url === 'https://www.hatchgrab.com/de/vergleich/foodtruck-bestellsystem')
  t('sitemap: the live German page is listed, with its lastmod; no entry carries hreflang alternates', !!deEntry && !!deEntry.lastModified && sm.every(e => !e.alternates), deEntry)
  t('sitemap: the country pages (landing, /features) and the legal pages are listed', sm.some(e => e.url === 'https://www.hatchgrab.com/uk') && sm.some(e => e.url === 'https://www.hatchgrab.com/uk/features')
    && sm.some(e => e.url === 'https://www.hatchgrab.com/privacy'))

  head('5 · the code')
  const cmp = read('lib/comparison.ts')
  t("lib/comparison.ts: the TSE question only when settings.countryCode === 'DE'", /\.\.\.\(settings\.countryCode === 'DE' \? \[\{ q: t\('faq\.tseQ'\), a: t\('faq\.tseA'\) \}\] : \[\]\)/.test(cmp)
    && (cmp.match(/faq\.tseQ/g) || []).length === 1)
  t('lib/comparison.ts: the card-fee cell, the card-processor sentence and the cost answer follow offersOnlineCardPayments', /case 'cardfee': return offersOnlineCardPayments\(settings\)/.test(cmp)
    && /const cardFee = onlineCards \? t\('costs\.cardFee'/.test(cmp) && /: plansSentence\(t, offers\.map\(ourLine\)\.join\('; '\)\)/.test(cmp) && L.NO_CARD_FEE === '—')
  const calc = read('app/(public)/(site)/compare/CostComparison.tsx')
  t('/compare: the two card notes, the card-processing inset and the small print with a figure only where cards are paid online',
    /\{cards && feeMode === 'inclusive'/.test(calc) && /\{cards && feeMode === 'ontop'/.test(calc) && /\{cards && <div className="mt-4 rounded-xl px-4 py-3"/.test(calc) && /\{noSystem \|\| !cards \? \(/.test(calc))

  console.log(`\n${fail ? '🔴' : '✅'} site-accuracy-fixes: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴 site-accuracy-fixes crashed:', e); process.exit(1) })
