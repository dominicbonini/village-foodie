#!/usr/bin/env node
// scripts/website-content-v3.cjs — website-content-v3 (22 December 2026, docs/website-content-v3-report.md). Static and pure checks of:
//   1 the guide (/<c>/guides/food-truck-pre-orders): the approved English word for word (scripts/fixtures/website-content-v3-spec.md),
//     every language's title ≤ 60 / description ≤ 155, the page set-up (built ahead, canonical, hreflang, sitemap, llms.txt, Article +
//     FAQPage), the links from the three search pages and the product information page;
//   2 the German TSE page: the approved German word for word, Germany only, linked from the German FAQ and comparison pages;
//   3 C1–C3 on the comparison page (the country's own address, the "Changes" list — lib/comparison-changes.ts, run here on cases);
//     C4 (the country's allergen count) and C5 on the landing page;
//   4 the footer: the Resources column, its order and links, the id slots, the four-column CSS and the phone's two by two;
//   7 the regular pitches tidy-ups: "Stopped" (halted) and the folded "Ended (n)".
// Live checks of the regular pitches are scripts/_repeat-events-live.cjs (test-truck only); the pages themselves were checked on localhost
// (docs/website-content-v3/). Nothing here reads the database or the network.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'website-content-v3' })
const REPO = kit.REPO

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const json = l => JSON.parse(read(`messages/${l}.json`))
const chars = s => [...String(s)].length
const norm = s => String(s).replace(/[’‘]/g, "'").replace(/[“”„]/g, '"')
const placeholders = s => [...String(s).matchAll(/\{(\w+)/g)].map(m => m[1]).sort().join()
const tags = s => [...String(s).matchAll(/<(\w+)>/g)].map(m => m[1]).sort().join()

const BASES = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.slice(0, -5))
  .filter(l => { const m = json(l); return m.landingNew && m.comparison && Object.keys(m).length > 120 })

;(async () => {
  const L = await kit.bundle('website-content-v3-lib', [
    "export { comparisonChanges, changeDate } from '@/lib/comparison-changes'",
    "export { allergenVocab } from '@/lib/allergens'",
    "export { countryPagePath, countryPageOf } from '@/lib/marketing-country'",
    "export { TSE_WORDS, TSE_PATH } from '@/lib/tse-page'",
    "export { comparisonAddressOf } from '@/lib/comparison-flags'",
    "export { guideGraph } from '@/lib/structured-data'",
  ].join('\n'))
  const spec = norm(read('scripts/fixtures/website-content-v3-spec.md'))
  const en = json('en-GB')
  const g = en.guides.preOrders

  head('1 · the guide — the approved English, word for word')
  t(`title "${g.title}" (${chars(g.title)} ≤ 60) and meta (${chars(g.description)} ≤ 155) as approved`,
    spec.includes(`Title: ${norm(g.title)}`) && spec.includes(`Meta: ${norm(g.description)}`) && chars(g.title) <= 60 && chars(g.description) <= 155)
  const body = ['h1', 'intro', 'defA', ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap(n => [`s${n}Title`, `s${n}`]), 'lookTitle', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `look${n}`), 'faqTitle', 'q1', 'a1', 'q2', 'a2', 'q3', 'a3', 'closing']
  const missing = body.filter(k => !spec.includes(norm(g[k])))
  t(`all ${body.length} body strings appear in the approved text exactly (h1, intro, definition, 8 steps, 9 checks, 3 questions, closing)`, missing.length === 0, missing.map(k => [k, g[k]]))
  t('the definition question in bold, as approved', spec.includes(`**${norm(g.defQ)}**`))
  const over = BASES.filter(l => { const p = json(l).guides?.preOrders; return !p || chars(p.title) > 60 || !/\| HatchGrab$/.test(p.title) || chars(p.description) > 155 })
  t(`every language (${BASES.length}) has the guide, title ≤ 60 ending "| HatchGrab", description ≤ 155`, over.length === 0, over)
  const keyGaps = BASES.flatMap(l => { const p = json(l).guides?.preOrders || {}; return Object.keys(g).filter(k => !p[k] || placeholders(p[k]) !== placeholders(g[k])).map(k => `${l}:${k}`) })
  t('…with every key and the English placeholders', keyGaps.length === 0, keyGaps.slice(0, 20))
  const gp = read('app/(public)/(site)/_guide/guide-page.tsx'), gr = read('app/(public)/[country]/guides/food-truck-pre-orders/page.tsx')
  t('built ahead and cached as the search pages (revalidate false, dynamicParams, BUILT_AHEAD_COUNTRIES)', /revalidate = false/.test(gr) && /dynamicParams = true/.test(gr) && /BUILT_AHEAD_COUNTRIES/.test(gr))
  t('canonical and hreflang through countryPageAlternates (self canonical, hreflangOf per country)', /countryPageAlternates\(/.test(gp))
  t('Article + FAQPage JSON-LD (guideGraph) from the same three visible questions; the Upload my menu demo closes it', /guideGraph\(/.test(gp) && /<DemoCta /.test(gp) && /q1|q\$\{/.test(gp))
  const FAQ_PAIRS = [[g.q1, g.a1], [g.q2, g.a2], [g.q3, g.a3]].map(([q, a]) => ({ q, a }))
  const ld = L.guideGraph({ countryCode: 'GB', pageUrl: 'https://www.hatchgrab.com/uk/guides/food-truck-pre-orders', inLanguage: 'en-GB', headline: g.h1, description: g.description, image: 'https://www.hatchgrab.com/x.png', faq: FAQ_PAIRS, datePublished: '2026-12-22', dateModified: '2026-12-22' })
  const types = (ld['@graph'] || []).map(n => n['@type'])
  const faq = (ld['@graph'] || []).find(n => n['@type'] === 'FAQPage')
  t(`the graph: ${types.join(', ')}; FAQPage has the three questions word for word`, types.includes('Article') && types.includes('FAQPage') && faq && faq.mainEntity.length === 3 && faq.mainEntity[0].name === g.q1 && faq.mainEntity[2].acceptedAnswer.text === g.a3, ld)
  t('/uk/guides/food-truck-pre-orders is a country page (countryPagePath / countryPageOf)', L.countryPagePath('GB', 'guides/food-truck-pre-orders') === '/uk/guides/food-truck-pre-orders'
    && JSON.stringify(L.countryPageOf('/de/guides/food-truck-pre-orders')) === JSON.stringify({ code: 'DE', page: 'guides/food-truck-pre-orders' }))
  t('a guide is never a comparison address (proxy.ts would mark it noindex / no-store where the comparison is not live)', L.comparisonAddressOf('/ie/guides/food-truck-pre-orders') === null
    && L.comparisonAddressOf('/de/vergleich/foodtruck-bestellsystem') !== null)
  const sm = read('lib/sitemap-hatchgrab.ts'), ll = read('lib/llms-text.ts')
  t('sitemap and /llms.txt list the guide per live country, and the TSE page for Germany', /GUIDE_PAGES/.test(sm) && /TSE_PATH/.test(sm) && /GUIDE_PAGES|guideT/.test(ll) && /TSE_PATH/.test(ll))
  t('the three search pages and the product information page link to the guide', /GUIDE_PAGES/.test(read('app/(public)/(site)/_solution/solution-page.tsx')) && /guides\/food-truck-pre-orders|GUIDE_PAGES/.test(read('app/(public)/(site)/product-information/page.tsx')))

  head('2 · /de/tse-kasse-foodtruck — the approved German, word for word; Germany only')
  const W = L.TSE_WORDS
  const tseStrings = [W.title, W.description, W.h1, W.intro, W.hatchgrabTitle, ...W.hatchgrab, W.tillTitle, ...W.till, W.togetherTitle, ...W.together, W.bookkeepingTitle, W.bookkeeping, W.closing]
  const tseMissing = tseStrings.filter(s => !spec.includes(norm(s)))
  t(`all ${tseStrings.length} German strings appear in the approved text exactly (step 4, the CSV, kept: it is on every plan)`, tseMissing.length === 0 && W.together.length === 4, tseMissing)
  t(`title ${chars(W.title)} ≤ 60, description ${chars(W.description)} ≤ 155`, chars(W.title) <= 60 && chars(W.description) <= 155)
  const tr = read('app/(public)/[country]/tse-kasse-foodtruck/page.tsx')
  t('built for de only (dynamicParams false), canonical itself, hreflang itself only', /dynamicParams = false/.test(tr) && /\[\{ country: 'de' \}\]/.test(tr) && /hreflangOf\(/.test(tr))
  t('proxy.ts lets the address through on HatchGrab\'s host', /tse-kasse-foodtruck/.test(read('proxy.ts')))
  const tl = read('components/public/TseLink.tsx')
  t('linked from the FAQ and the comparison page through TseLink, which renders for DE only', /code !== TSE_COUNTRY|TSE_COUNTRY !==|!== 'DE'|=== TSE_COUNTRY/.test(tl)
    && /<TseLink /.test(read('app/(public)/(site)/faq/page.tsx')) && /<TseLink /.test(read('app/(public)/[country]/[section]/[slug]/page.tsx')))

  head('3 · C1–C3 (comparison) and C4–C5 (landing)')
  t('C1 and C2 as approved (the address a placeholder: the country\'s own)', norm(en.comparison.about.published).replace('<mail>{email}</mail>', 'hello@hatchgrab.com') === norm(spec.match(/C1\. Comparison pages, at the top: (.*?) \(Use/)[1])
    && spec.includes(norm(en.comparison.about.purpose)))
  const cmp = read('app/(public)/[country]/[section]/[slug]/page.tsx')
  t('C1 uses countryEmail with the mail aliases (as the FAQ); C3 hidden when empty', /countryEmail\(settings\.locale, await readMailAliases\(\)/.test(cmp) && /changes\.length > 0 &&/.test(cmp))
  const cGaps = BASES.flatMap(l => { const m = json(l).comparison || {}; return [['about', 'published'], ['about', 'purpose'], ['changes', 'title'], ['changes', 'price'], ['changes', 'featureYes'], ['changes', 'featurePartial'], ['changes', 'featureNo']]
    .filter(([a, b]) => !m[a]?.[b] || placeholders(m[a][b]) !== placeholders(en.comparison[a][b]) || tags(m[a][b]) !== tags(en.comparison[a][b])).map(([a, b]) => `${l}:${a}.${b}`) })
  t(`C1–C3 words in every language (${BASES.length}), placeholders and the <mail> tag as English`, cGaps.length === 0, cGaps.slice(0, 20))
  // the "Changes" rules, on cases
  const V = (o) => ({ competitorId: 'x', featureKey: 'kds', countryCode: 'GB', value: 'yes', checkedOn: null, createdAt: '2026-11-01T00:00:00Z', visible: true, ...o })
  const P = (o) => ({ competitorId: 'x', planName: 'Pro', currency: 'GBP', monthlyMinor: 2900, priceHidden: false, checkedOn: null, createdAt: '2026-11-01T00:00:00Z', visible: true, ...o })
  const run = (values, plans) => L.comparisonChanges({ countryCode: 'GB', values, plans, competitors: new Set(['x']), features: new Set(['kds']) })
  const c1 = run([V({ value: 'no' }), V({ value: 'yes', checkedOn: '2026-12-20', createdAt: '2026-12-20T09:00:00Z' })], [P({}), P({ monthlyMinor: 3500, checkedOn: '2026-12-21', createdAt: '2026-12-21T09:00:00Z' })])
  t('a feature no → yes and a price £29 → £35 are listed, newest first', c1.length === 2 && c1[0].kind === 'price' && c1[0].from === 2900 && c1[0].to === 3500 && c1[0].date === '2026-12-21' && c1[1].kind === 'featureYes', c1)
  t('unknown → yes (first research) and "not_mentioned" are not changes', run([V({ value: 'unknown' }), V({ value: 'yes', createdAt: '2026-12-01T00:00:00Z' }), V({ value: 'not_mentioned', createdAt: '2026-12-02T00:00:00Z' })], []).length === 0)
  t('an unverified newer row, a hidden price, a currency switch, another competitor or a row the page does not show: nothing',
    run([V({ value: 'no' }), V({ value: 'yes', createdAt: '2026-12-01T00:00:00Z', visible: false })], [P({}), P({ priceHidden: true, monthlyMinor: 1, createdAt: '2026-12-01T00:00:00Z' })]).length === 0
    && run([], [P({}), P({ currency: 'EUR', monthlyMinor: 3000, createdAt: '2026-12-01T00:00:00Z' })]).length === 0
    && run([V({ competitorId: 'y', value: 'no' }), V({ competitorId: 'y', createdAt: '2026-12-01T00:00:00Z' }), V({ featureKey: 'z', value: 'no' }), V({ featureKey: 'z', createdAt: '2026-12-01T00:00:00Z' })], []).length === 0)
  t('a country\'s own answers are its chain (the all-country rows are not mixed in)', run([V({ countryCode: null, value: 'no' }), V({ countryCode: 'GB', value: 'yes', createdAt: '2026-12-01T00:00:00Z' })], []).length === 0)
  t('the full month name in the page\'s language: 22 December 2026 / 22. Dezember 2026', L.changeDate('2026-12-22', 'en-GB') === '22 December 2026' && L.changeDate('2026-12-22', 'de-DE') === '22. Dezember 2026')
  // C4 and C5
  t('C5 is the line under the headline, as approved', spec.includes(`C5. Landing page, under the headline: ${norm(en.landingNew.hero.subtitle)}`))
  const sets = { uk14: 14, us9: 9, anz: 23, ca: 13, jp: 28, br: 22, codex: 9 }
  // (the app's messages are precompiled by Next at build time, so this bundle cannot format an ICU plural: the English "other" branch is
  // filled in here, and the page itself was checked on localhost)
  const fillOther = (msg, n) => msg.match(/other \{(.*)\}\}$/)[1].replace('#', String(n))
  const c4 = Object.entries(sets).map(([s, n]) => [s, n, L.allergenVocab(s).length])
  const wid = read('components/public/landing/what-it-does-copy.ts'), wns = read('components/public/landing/landing-new-sections.tsx')
  t('C4: the country\'s own count — uk14 14, us9 9, anz 23, ca 13, jp 28, br 22, codex 9 (allergenVocab of country_settings.allergen_set)', c4.every(([, n, len]) => len === n), c4)
  t('…appended to the section\'s subtitle as does.allergens with that count; the landing passes the page country\'s set',
    /t\('does\.allergens', \{ count: allergenVocab\(allergenSet\)\.length \}\)/.test(wid) && (wns.match(/whatItDoesCopyFor\(ctx\.s\.locale, heroTimeOf\(ctx\.s\), ctx\.s\.allergenSet\)/g) || []).length === 2)
  t('C4 is the approved sentence (UK, 14)', spec.includes(norm(fillOther(en.landingNew.does.allergens, 14))))
  t('C4: Chinese and Japanese join it without a space', /\^\(zh\|ja\)/.test(wid))
  const lGaps = BASES.filter(l => { const m = json(l).landingNew; return !m?.hero?.subtitle || !m?.does?.allergens || !/#/.test(m.does.allergens) })
  t('C4/C5 words in every language (the count as #)', lGaps.length === 0, lGaps)
  const heroOverrides = fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).filter(l => !BASES.includes(l))
    .filter(l => { const m = json(l); return m.landingNew?.hero?.subtitle && !m.guides })
  t('no regional override keeps an old line under the headline (each that sets one also has the new guide words)', heroOverrides.length === 0, heroOverrides)

  head('4 · the footer — Resources between Product and Company; four columns; two by two on a phone')
  const ft = read('components/public/landing/LandingFooter.tsx')
  const order = ['preOrderSystem', 'onlineOrdering', 'kds', 'productInfo', 'guides']
  const rs = ft.slice(ft.indexOf('const RESOURCES'), ft.indexOf('] as const', ft.indexOf('const RESOURCES')))
  t('the five links in Dominic\'s order, each the visitor\'s own country\'s page', order.every((k, i) => rs.indexOf(`'${k}'`) > (i ? rs.indexOf(`'${order[i - 1]}'`) : -1)) && /countryPagePath\(code \?\? 'GB', page\)/.test(ft))
  const links = ft.slice(ft.indexOf('<div className="foot-links">'), ft.indexOf('{country && <CountryMenu'))
  const groups = [...links.matchAll(/columns\.(\w+)/g)].map(m => m[1])
  t(`.foot-links: ${groups.join(', ')}, then two empty slots, then the country menu (the seventh child, React's ids unchanged)`, groups.join() === 'product,resources,company,legal' && /\{null\}\{null\}\n/.test(links) && !/\{null\}\{null\}\{null\}/.test(links))
  t('Product information is in the footer once (Resources) and nowhere else', (ft.match(/productInfo|product-information/g) || []).length === 2)
  const css = read('app/(public)/(site)/landing/landing.css'), mod = read('components/public/landing/footer.module.css')
  t('laptop/desktop: four column areas (brand c1 c2 c3 c4), tablet c1–c4, wide repeat(5, auto)', /"brand c1 c2 c3 c4" "apps c1 c2 c3 c4"/.test(css) && /"c1 c2 c3 c4"/.test(css) && /repeat\(5, auto\)/.test(css) && /nth-child\(4\) \{ grid-area: c4; \}/.test(css))
  t('phone (< 760px): two by two (half width each), never narrower than the longest word (min-content), no hyphen-free rule lost', /flex: 1 1 calc\(50% - \.5rem\)/.test(mod) && /min-width: min-content/.test(mod) && /line-break: strict/.test(mod))
  const fGaps = BASES.filter(l => { const f = json(l).landingFooter; return !f?.columns?.resources || order.some(k => !f[k]) })
  t(`the heading and link names in every language (${BASES.length})`, fGaps.length === 0, fGaps)

  head('7 · regular pitches — "Stopped" with its next date; ended pitches folded')
  const sv = read('lib/regular-pitches/server.ts'), ui = read('components/manage/RegularPitches.tsx')
  t('halted: stopped, with a later date that has orders still to come — not ended until that date has passed', /const halted = /.test(sv) && /const stopped = !halted &&/.test(sv))
  t('its card: "Stopped", "Next: <date>", no Edit / Stop buttons', /p\.halted \? t\('panel\.stopped'\)/.test(ui) && /!p\.stopped && !p\.halted &&/.test(ui))
  t('ended pitches in a folded "Ended (n)" at the bottom; active first', /pitches\.filter\(p => !p\.stopped\)\.map\(card\)/.test(ui) && /<details[^>]*data-ended-section/.test(ui) && /panel\.endedSection/.test(ui))
  const rGaps = BASES.filter(l => { const p = json(l).regularPitches?.panel; return !p?.stopped || !/\{count/.test(p?.endedSection || '') })
  t('"Stopped" and "Ended ({count})" in every language', rGaps.length === 0, rGaps)

  console.log(`\n${fail ? '🔴' : '✅'} website-content-v3: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
