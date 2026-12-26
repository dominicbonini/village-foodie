#!/usr/bin/env node
// scripts/seo-wording-2.cjs — seo-wording-2 (Dominic, 22 December 2026; docs/seo-wording-2-report.md). Proves, against the real modules,
// messages and migrations (no network, no database):
//   1 · the UK words of the three new pages, the new home and FAQ titles and the standard definition are the v2 wording (section 2, 1),
//       and the page words are section 5's, except the two items the fact check reworded (the report §1);
//   2 · every language: the new `seo` titles under 60 characters and descriptions under 155 for every live country name, and every new
//       `solutionPages` / `productInfo` / `faq.phrases` key present with the English placeholders;
//   3 · the breakeven figures ("which plan is cheapest") are solved from plan rows and rounded to easy numbers (GB: 2,900 and 8,000);
//   4 · the card machine answer names terminal brands only where they are sold ({terminal.keep}, public.card_terminal_brands);
//   5 · the three pages are country pages (routes, proxy, one-segment list, built ahead with no timer), in the sitemap and /llms.txt,
//       link to each other, and are linked from the product information page, /features and /faq — never from the landing or footer;
//       no price typed, no rating;
//   6 · the migrations: 20261177 (the brands, four FAQ answers) and 20261178 (the card machine answer, after the deploy).
require('./_harness-tmp.cjs') // tmp-cleanup-1
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'seo-wording-2' })
const REPO = kit.REPO

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const exists = f => fs.existsSync(path.join(REPO, f))
const chars = s => [...s].length
const json = l => JSON.parse(read(`messages/${l}.json`))
const get = (o, k) => k.split('.').reduce((x, y) => (x == null ? x : x[y]), o)
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (m, x) => (x in v ? String(v[x]) : m))
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, p ? `${p}.${k}` : k) : [[p ? `${p}.${k}` : k, v]]))
const quotes = s => String(s).replace(/[’‘]/g, "'")

const PAGES = ['food-truck-pre-order-system', 'food-truck-online-ordering', 'food-truck-kitchen-display-system']
const NEW_SEO = ['preOrder', 'onlineOrdering', 'kds']

;(async () => {
  const L = await kit.bundle('seo-wording-2-lib', [
    "export { cheapestBands } from '@/lib/plan-offer'",
    "export { formatWholeAmount } from '@/lib/money-format'",
    "export { terminalBrandsIn, terminalBrandsOf } from '@/lib/card-terminals'",
    "export { SOLUTION_PAGES, SOLUTION_KEY } from '@/lib/solution-pages'",
    "export { fitTo } from '@/lib/seo-meta'",
  ].join('\n'))

  const en = json('en-GB')
  const W = quotes(fs.readFileSync(path.join(__dirname, 'fixtures/seo-wording-2-approved.json'), 'utf8'))
  const A = JSON.parse(W)

  head('1 · the UK words, as approved (v2)')
  const SM = read('lib/seo-meta.ts')
  t("seoMeta: preOrder names no country (falls back to titleShort), onlineOrdering/kds titles fall back to titleNoCountry, kds names the apps only where they are",
    /fitTo\(TITLE_MAX, t\('preOrder\.title'\), t\('preOrder\.titleShort'\)\)/.test(SM) && /fitTo\(TITLE_MAX, t\('kds\.title', \{ country \}\), t\('kds\.titleNoCountry'\)\)/.test(SM)
    && /t\(opts\.apps \? 'kds\.description' : 'kds\.descriptionWeb'\)/.test(SM))
  const uk = { home: [en.seo.home.title, en.seo.home.description], faq: [fill(en.seo.faq.title, { country: 'UK' }), en.seo.faq.description],
    preOrder: [en.seo.preOrder.title, en.seo.preOrder.description], onlineOrdering: [fill(en.seo.onlineOrdering.title, { country: 'UK' }), en.seo.onlineOrdering.description],
    kds: [fill(en.seo.kds.title, { country: 'UK' }), en.seo.kds.description] }
  for (const [k, [title, desc]] of Object.entries(uk)) {
    t(`/uk ${k}: "${title}" (${chars(title)}) and its description (${chars(desc)})`, quotes(title) === A.meta[k][0] && quotes(desc) === A.meta[k][1] && chars(title) <= 59 && chars(desc) <= 154, { title, desc, want: A.meta[k] })
  }
  t('the standard definition is the SoftwareApplication description and the product page opening (seo.appDescription)', quotes(en.seo.appDescription) === A.definition
    && /appDescriptionOf\(s\.locale\)/.test(read('app/(public)/(site)/product-information/page.tsx')) && /description: appDescriptionOf\(s\.locale\)/.test(read('lib/software-app-ld.ts')))
  const sp = en.solutionPages
  const changed = new Set(A.reworded)
  const diffs = []
  for (const [k, want] of Object.entries(A.pages)) { const have = quotes(get(sp, k)); if (!changed.has(k) && have !== want) diffs.push({ k, have, want }) }
  t(`the three pages' words are section 5's (${Object.keys(A.pages).length} strings; ${A.reworded.length} reworded by the fact check)`, !diffs.length, diffs.slice(0, 4))
  const pi = en.productInfo
  const piDiffs = []
  for (const [k, want] of Object.entries(A.productInfo)) { const have = quotes(get(pi, k)); if (have !== want) piDiffs.push({ k, have, want }) }
  t(`the product information page's words are section 4's (${Object.keys(A.productInfo).length} strings)`, !piDiffs.length, piDiffs.slice(0, 4))

  head('2 · every language')
  const names = JSON.parse(read('scripts/fixtures/seo-wording-names.json'))
  const bases = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /\.json$/.test(f)).map(f => f.slice(0, -5)).filter(l => json(l).seo?.preOrder)
  t(`${bases.length} language files carry the new seo words (54 bases + es-MX; en-US overrides some)`, bases.length >= 56, bases.length)
  const enKeys = flat({ solutionPages: en.solutionPages, productInfo: en.productInfo, seo: { preOrder: en.seo.preOrder, onlineOrdering: en.seo.onlineOrdering, kds: en.seo.kds }, faq: { phrases: { terminalBrands: en.faq.phrases.terminalBrands, terminalNoBrands: en.faq.phrases.terminalNoBrands } } })
  const holes = [], ph = [], over = []
  const PARENT = { 'es-MX': 'es-ES', 'en-US': 'en-GB' }
  for (const l of bases) {
    if (l === 'en-GB' || l === 'en-US') continue
    const own = json(l), parent = PARENT[l] ? json(PARENT[l]) : null
    for (const [k, v] of enKeys) {
      const have = get(own, k) ?? (parent && get(parent, k))
      if (typeof have !== 'string' || !have.trim()) { holes.push(`${l} ${k}`); continue }
      const a = (v.match(/\{\w+\}/g) || []).sort().join(), b = (have.match(/\{\w+\}/g) || []).sort().join()
      if (a !== b) ph.push(`${l} ${k}: ${b} ≠ ${a}`)
    }
    const S = k => get(own.seo, k) ?? (parent && get(parent.seo, k))
    for (const name of names[l.split('-')[0]] ?? ['UK']) {
      const title = { preOrder: L.fitTo(59, S('preOrder.title'), S('preOrder.titleShort')), onlineOrdering: L.fitTo(59, fill(S('onlineOrdering.title'), { country: name }), S('onlineOrdering.titleNoCountry')), kds: L.fitTo(59, fill(S('kds.title'), { country: name }), S('kds.titleNoCountry')) }
      for (const k of NEW_SEO) if (chars(title[k]) > 59) over.push(`${l} ${name} ${k} title ${chars(title[k])}`)
    }
    for (const k of ['home.title']) if (chars(S(k)) > 59) over.push(`${l} ${k} ${chars(S(k))}`)
    for (const k of ['home.description', 'faq.description', 'faq.descriptionNoDelivery', 'preOrder.description', 'onlineOrdering.description', 'kds.description', 'kds.descriptionWeb']) if (chars(S(k)) > 154) over.push(`${l} ${k} ${chars(S(k))}`)
  }
  t('every new key in every language (a variant may read its parent)', !holes.length, holes.slice(0, 20))
  t('every translation keeps the English placeholders', !ph.length, ph.slice(0, 20))
  t('no new title of 60 characters or more, no description of 155 or more, in any language for any country name', !over.length, over.slice(0, 20))
  const de = json('de-DE')
  // Every German string that names a Kassensystem must say HatchGrab is not one ("kein") or be the "not for" line (businesses that want one).
  const deStrings = flat({ a: de.solutionPages, b: de.productInfo, c: de.seo, d: de.faq?.phrases ?? {} }).map(([, v]) => String(v))
  const kasse = deStrings.filter(v => /Kassensystem/i.test(v) && !/kein(e|en)?\s+Kassensystem/i.test(v) && v !== de.productInfo?.notFor)
  t('German: Kassensystem only as "kein Kassensystem" (or in "not for"), never "ohne Provision" (section 6)', !kasse.length && !deStrings.some(v => /ohne Provision/i.test(v)), kasse)

  head('3 · which plan is cheapest: solved from the plan rows, easy numbers')
  const plan = (key, name, monthlyMinor, includedMinor, feeBps) => ({ plan: { key, name }, monthlyMinor, includedMinor, feeBps, shape: includedMinor === null ? 'noFee' : includedMinor > 0 ? 'included' : 'feeOnly' })
  const gbPlans = [plan('payg', 'Pay as you go', 0, 0, 99), plan('pro', 'Pro', 2900, 400000, 99), plan('unlimited', 'Unlimited', 6900, null, 0)]
  const bands = L.cheapestBands(gbPlans, 'GBP', 'easy')
  const gbp = m => L.formatWholeAmount(m, { currency: 'GBP', locale: 'en-GB' })
  const c = en.productInfo.cheapest
  const parts = bands.map((b, i) => i === 0 ? fill(c.first, { plan: b.plan.plan.name, amount: gbp(b.toMinor) }) : b.toMinor === null ? fill(c.last, { plan: b.plan.plan.name, amount: gbp(b.fromMinor) }) : fill(c.middle, { plan: b.plan.plan.name, from: gbp(b.fromMinor), to: gbp(b.toMinor) }))
  let joined = parts[0]
  for (let i = 1; i < parts.length; i++) joined = fill(i === parts.length - 1 ? c.joinLast : c.joinMore, { a: joined, b: parts[i] })
  const line = fill(c.line, { bands: joined })
  t(`GB: "${line}"`, line === A.cheapest, { line, want: A.cheapest })
  const jp = L.cheapestBands([plan('payg', 'P', 0, 0, 99), plan('pro', 'Q', 470000, 60000000, 99), plan('unlimited', 'U', 1100000, null, 0)], 'JPY', 'easy')
  t('JPY: two significant figures (an easy number), never finer than 100', jp.every(b => [b.fromMinor, b.toMinor].every(m => m === null || /^[1-9]\d?0*$/.test(String(m)))), jp.map(b => [b.fromMinor, b.toMinor]))
  t("the pricing cards keep their own rounding (to the nearest 100 — 'hundred' is the default)", /rounding: 'hundred' \| 'easy' = 'hundred'/.test(read('lib/plan-offer.ts')) && /cheapestBands\(plans, s\.currency, 'easy'\)/.test(read('app/(public)/(site)/product-information/page.tsx')))

  head('4 · the card machine: brands only where they are sold')
  const m77 = read('supabase/migrations/20261177_seo_wording_2.sql')
  const rows = [...m77.matchAll(/\('(\w+)', (\d+),\s*array\[([^\]]+)\]/g)].map(m => ({ brand: m[1], position: Number(m[2]), countries: m[3].match(/[A-Z]{2}/g) }))
  t('20261177 seeds SumUp, Zettle and Square', rows.map(r => r.brand).join() === 'SumUp,Zettle,Square', rows.map(r => r.brand))
  // ⚠️ RE-PINNED (repeat-events step 0, 22 Dec 2026, Dominic): Zettle shows as "PayPal Point of Sale (Zettle)" — the row's display_name
  // (migration 20261179); the key stays 'Zettle'.
  const m79 = read('supabase/migrations/20261179_terminal_display_name.sql')
  const shown = /set display_name = '([^']+)'[\s\S]*?where brand = 'Zettle'/.exec(m79)?.[1]
  t('20261179: Zettle keeps its key and shows as "PayPal Point of Sale (Zettle)"', shown === 'PayPal Point of Sale (Zettle)' && /add column if not exists display_name text/.test(m79), shown)
  const brandsOf = cc => L.terminalBrandsIn(L.terminalBrandsOf(rows.map(r => r.brand === 'Zettle' ? { ...r, display_name: shown } : r)), cc)
  const gbSentence = fill(en.faq.phrases.terminalBrands, { brands: new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(brandsOf('GB')) })
  t(`GB: "${gbSentence}"`, quotes(gbSentence) === A.terminalGB, { gbSentence, want: A.terminalGB })
  t('Zettle is not named in Brazil (closed 2023); Square not in Germany; no brand where none is sold (e.g. India)', !brandsOf('BR').some(b => /Zettle/.test(b)) && !brandsOf('DE').includes('Square') && brandsOf('IN').length === 0, { BR: brandsOf('BR'), DE: brandsOf('DE'), IN: brandsOf('IN') })
  const lv = read('lib/faq/live-values.ts')
  t("{terminal.keep}: the brand sentence where brands are sold, the plain one elsewhere", /'terminal\.keep': \(world, country, locale\) =>/.test(lv) && /brands\.length \? t\('phrases\.terminalBrands'/.test(lv) && /t\('phrases\.terminalNoBrands'\)/.test(lv))
  t('the three FAQ worlds read the brands (public, the cached public read strictly, Admin)', /readCardTerminalBrands\(\)\]\)/.test(read('lib/faq/public.ts')) && /readCardTerminalBrands\(true\)/.test(read('lib/faq/public.ts')) && /readCardTerminalBrands\(\)/.test(read('lib/admin/faq-store.ts')))

  head('5 · the three pages: routes, cache, sitemap, llms.txt, links')
  for (const p of PAGES) {
    const site = `app/(public)/(site)/${p}/page.tsx`, cc = `app/(public)/[country]/${p}/page.tsx`
    const ccs = exists(cc) ? read(cc) : ''
    t(`${p}: router + country route (the same module), built ahead with no timer`, exists(site) && new RegExp(`solutionPage\\('${p}'\\)`).test(read(site))
      && ccs.includes(`export { default, generateMetadata } from '../../(site)/${p}/page'`) && /export const revalidate = false/.test(ccs) && /generateStaticParams/.test(ccs))
  }
  const mc = read('lib/marketing-country.ts'), px = read('proxy.ts'), tl = read('lib/top-level-routes.ts')
  t('routes: MarketingPage, ROUTER_PATH(S), countryPageOf, the proxy and the one-segment list know all three', PAGES.every(p => (mc.match(new RegExp(p, 'g')) || []).length >= 5 && px.includes(p) && tl.includes(`'${p}'`)))
  // ⚠️ RE-PINNED (website-features-1, 26 December 2026): every list of the search pages reads offeredSolutionPages(catalog, code) — the
  // three as before, plus the loyalty page only where an offered plan has loyalty; the page's hreflang set is filtered the same way
  // (`alternates`). The three pages' own checks below are unchanged.
  const sm = read('lib/sitemap-hatchgrab.ts'), ll = read('lib/llms-text.ts')
  t('the sitemap lists all three for every live country, monthly, with their own words\' date', /\.\.\.offeredSolutionPages\(catalog, code\)\.map\(\(p\): SitemapEntry => \(\{ url: HATCHGRAB_ORIGIN \+ countryPagePath\(code, p\), lastModified: solutionAt, changeFrequency: 'monthly'/.test(sm))
  t('/llms.txt lists all three per country and opens with the standard definition', /for \(const p of offeredSolutionPages\(catalog, c\.countryCode\)\) L\.push/.test(ll) && /L\.push\(`> \$\{appDescriptionOf\('en-GB'\)\}`/.test(ll))
  const sol = read('app/(public)/(site)/_solution/solution-page.tsx')
  const solCode = sol.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
  t('each page links to the other two by their descriptive link text (solutionPages.links.*)', /offeredSolutionPages\(catalog, s\.countryCode\)\.filter\(p => p !== page\)\.map\(p => \(\{ href: countryPagePath\(s\.countryCode, p\), text: t\(`links\.\$\{SOLUTION_KEY\[p\]\}`\) \}\)\)/.test(sol))
  t('each page has the canonical and hreflang of a country page (countryPageAlternates) and the Upload my menu demo', /countryPageAlternates\(page, s\.countryCode, alternates \?\? \[\]\)/.test(sol) && /<DemoCta /.test(sol))
  t('the pages read plans from the shared data and type no price', /offerPlans\(catalog, s\.countryCode\)/.test(sol) && !/£\d|\$\d|€\d|\d+(\.\d+)?%/.test(solCode))
  t('the product information page, /features and /faq link to the three pages', /offeredSolutionPages\(catalog, s\.countryCode\)\.map\(p => \(\{ href: countryPagePath\(s\.countryCode, p\)/.test(read('app/(public)/(site)/product-information/page.tsx'))
    && /SOLUTION_PAGES\.map\(p => \(\{ href: countryPagePath\(code, p\)/.test(read('components/public/ProductInfoLink.tsx')))
  const landing = read('app/(public)/(site)/landing/page.tsx') + read('components/public/landing/landing-current-sections.tsx')
  // ⚠️ RE-PINNED (website-content-v3, 22 December 2026): Dominic's footer change — the shared footer's "Resources" column now links to the three
  // pages (and the product information page and the guide), each the visitor's own country's. The landing page itself still does not;
  // the dev-only old-look footer (components/landing/LandingFooter.tsx) still does not.
  const newFooter = read('components/public/landing/LandingFooter.tsx'), oldFooter = read('components/landing/LandingFooter.tsx')
  t('no link to them from the landing page or the old-look footer; the shared footer links to all three (Resources, website-content-v3)', !PAGES.some(p => landing.includes(p) || oldFooter.includes(p)) && !/SOLUTION_PAGES|ProductInfoLink/.test(landing + oldFooter)
    && PAGES.every(p => newFooter.includes(`['${p}',`)) && /countryPagePath\(code \?\? 'GB', page\)/.test(newFooter))
  t('no rating or review in the pages\' JSON-LD', !/aggregateRating|reviewCount|ratingValue|'@type': '(Review|AggregateRating)'/.test(sol))

  head('6 · the migrations')
  const faqRow = id => { const m = new RegExp(`answer_en = '((?:[^']|'')*)',[\\s\\S]{0,80}where id = 'fa000002-0000-4000-8000-00000000${id}'`).exec(m77 + read('supabase/migrations/20261178_seo_wording_2_card_machine.sql')); return m ? quotes(m[1].replace(/''/g, "'")) : null }
  for (const [id, want] of Object.entries(A.faq)) t(`FAQ …${id}: the approved answer, values from data`, faqRow(id) === want, { have: faqRow(id), want })
  t('FAQ …5010: the business types question', /question_en = 'Does it work for pizza vans, burger vans, coffee vans and other food trucks\?'/.test(m77))
  t('the four duplicate drafts stay drafts (20261177 does not touch them; its self-check fails if any other row changes)', !/5002|5004|5005|5006/.test(m77.replace(/--.*$/gm, '')) && /another FAQ row changed/.test(m77))
  t('20261178 (the card machine) waits for the deploy and checks 20261177 ran', /RUN AFTER THE DEPLOY/.test(read('supabase/migrations/20261178_seo_wording_2_card_machine.sql')) && /run 20261177 first/.test(read('supabase/migrations/20261178_seo_wording_2_card_machine.sql')))

  console.log(`\n${fail ? '🔴' : '✅'} seo-wording-2: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
