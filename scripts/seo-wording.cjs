#!/usr/bin/env node
// scripts/seo-wording.cjs — seo-wording (Dominic, 22 December 2026; docs/seo-wording-report.md). Proves, against the real modules and
// messages (no network, no database):
//   1 · the UK titles and descriptions are exactly the approved wording (landing, /features, /faq, the comparison page with Hatches Up);
//   2 · every language with `seo` words: titles under 60 characters and descriptions under 155 for every live country name in that
//       language (scripts/fixtures/seo-wording-names.json, read from country_settings on 22 December 2026), placeholders kept;
//   3 · the FAQ: show_in 'country:GB' shows in GB only; a [words](https://www.hatchgrab.com/…) answer becomes a link and plain text;
//   4 · the landing page changes its head only (seoMeta('home'), no product-information link); /features and /faq link to
//       /<country>/product-information; the footer does not;
//   5 · the product information page is a country page (routes, proxy, sitemap) and no JSON-LD carries a rating or review;
//   6 · the migration: the show_in CHECK, meta_vendor_id, 13 FAQ rows.
require('./_harness-tmp.cjs') // tmp-cleanup-1
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'seo-wording' })
const REPO = kit.REPO

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const chars = s => [...s].length

;(async () => {
  const L = await kit.bundle('seo-wording-lib', [
    "export { fitTo, TITLE_MAX, DESCRIPTION_MAX } from '@/lib/seo-meta'",
    "export { answerLinks } from '@/lib/faq/links'",
    "export { SHOW_IN_COUNTRY } from '@/lib/faq/live-values'",
  ].join('\n'))

  // ⚠️ A harness bundle reads messages/<locale>.json uncompiled, and the app's translator (next-intl precompile) cannot format an
  // uncompiled message that takes values (INVALID_MESSAGE — seo-fixes meets the same). The `seo` words take only {country} and
  // {vendor}, plain placeholders, so this file fills them itself and repeats lib/seo-meta.ts's choices (section 0 proves the file's
  // choices are those); the built pages' own titles are checked in the report (docs/seo-wording-report.md §6).
  const SEO = locale => {
    const base = JSON.parse(read('messages/en-GB.json')).seo
    const chain = [base]
    let l = locale
    const PARENT = { 'es-MX': 'es-ES', 'en-US': 'en-GB' }
    const seen = []
    while (l && l !== 'en-GB' && !seen.includes(l)) { seen.push(l); const m = JSON.parse(read(`messages/${l}.json`)).seo; if (m) chain.push(m); l = PARENT[l] }
    const get = k => { for (const m of chain.slice().reverse()) { const v = k.split('.').reduce((o, x) => (o == null ? o : o[x]), m); if (typeof v === 'string') return v } return `seo.${k}` }
    return (k, values = {}) => get(k).replace(/\{(\w+)\}/g, (m, x) => (x in values ? String(values[x]) : m))
  }
  const seoMeta = (page, s, opts = {}) => {
    const t = SEO(s.locale), country = s.shortName ?? s.name, d = s.deliveryOffered === true
    if (page === 'home') return { title: t('home.title'), description: t('home.description') }
    if (page === 'features' || page === 'faq') return { title: L.fitTo(59, t(`${page}.title`, { country }), t(`${page}.titleNoCountry`)), description: t(d ? `${page}.description` : `${page}.descriptionNoDelivery`) }
    if (page === 'comparison') { const plain = t('comparison.description', { country }); return { title: L.fitTo(59, t('comparison.title', { country }), t('comparison.titleNoCountry')), description: opts.vendor ? L.fitTo(154, t('comparison.descriptionNamed', { country, vendor: opts.vendor }), plain) : plain } }
    return { title: L.fitTo(59, t('productInfo.title', { country }), t('productInfo.titleNoCountry')), description: L.fitTo(154, t('productInfo.description', { country }), t('productInfo.descriptionNoCountry')) }
  }
  L.seoMeta = seoMeta
  L.appDescriptionOf = l => SEO(l)('appDescription')
  L.productInfoLinkText = l => SEO(l)('productInfoLink')

  head('0 · lib/seo-meta.ts makes the choices this file repeats')
  const SM = read('lib/seo-meta.ts')
  t('titles fall back to titleNoCountry at 60 characters; features/FAQ descriptions follow deliveryOffered; the comparison names a vendor only when given one',
    /fitTo\(TITLE_MAX, t\('features\.title', \{ country \}\), t\('features\.titleNoCountry'\)\)/.test(SM) && /t\(delivery \? 'faq\.description' : 'faq\.descriptionNoDelivery'\)/.test(SM)
    && /opts\.vendor \? fitTo\(DESCRIPTION_MAX, t\('comparison\.descriptionNamed', \{ country, vendor: opts\.vendor \}\), plain\) : plain/.test(SM)
    && /TITLE_MAX = 59/.test(SM) && /DESCRIPTION_MAX = 154/.test(SM) && /const country = marketingCountry\(s\)\.short/.test(SM))

  head('1 · the UK wording, exactly as approved')
  const GB = { locale: 'en-GB', shortName: 'UK', name: 'United Kingdom', deliveryOffered: true }
  const want = {
    // ⚠️ RE-PINNED (seo-wording-2, 22 December 2026, docs/seo-wording-2-report.md): the home and FAQ words are the v2 wording's
    // (section 2); scripts/seo-wording-2.cjs checks the three new pages.
    home: ['Food Truck Ordering System & Online Pre-Orders | HatchGrab', 'Online ordering software for food trucks and street food vans. Pre-orders, collection times, kitchen orders and stock in one place. Free trial.'],
    features: ['Food Truck Ordering Features & Plans | HatchGrab UK', 'Pre-orders, collection times, kitchen display, stock, allergens, meal deals, delivery and ticket printing for food trucks. Compare every plan.'],
    faq: ['Food Truck Ordering Software FAQ | HatchGrab UK', 'Answers on pricing, fees, equipment, card terminals, delivery and how online ordering and pre-orders work for food trucks and food vans.'],
    comparison: ['Food Truck Ordering Systems Compared (UK) | HatchGrab', 'Prices, fees and features of UK food truck ordering systems, including Hatches Up, with sources and the date each was checked.'],
  }
  for (const [page, [title, description]] of Object.entries(want)) {
    const m = L.seoMeta(page, GB, page === 'comparison' ? { vendor: 'Hatches Up' } : {})
    t(`/uk ${page}: "${title}" (${chars(title)}) and its description (${chars(description)})`, m.title === title && m.description === description, m)
  }
  const pi = L.seoMeta('productInfo', GB)
  t(`/uk/product-information: "${pi.title}" within the limits`, chars(pi.title) <= 59 && chars(pi.description) <= 154 && /HatchGrab/.test(pi.title), pi)
  t('no delivery where it is not offered: the features and FAQ descriptions drop it', !/delivery/i.test(L.seoMeta('features', { ...GB, deliveryOffered: false }).description) && !/delivery/i.test(L.seoMeta('faq', { ...GB, deliveryOffered: false }).description))
  t('the comparison description names no competitor without a vendor', !/Hatches Up/.test(L.seoMeta('comparison', GB).description))
  // ⚠️ RE-PINNED (seo-wording-2): the v2 standard definition (section 1) replaced the short description.
  t('the SoftwareApplication description is the approved standard definition', L.appDescriptionOf('en-GB') === 'HatchGrab is online ordering and kitchen management software for food trucks and mobile caterers. It lets customers order ahead from their phones, while operators manage online pre-orders and walk-up orders together on one kitchen screen.')

  head('2 · every language: limits for every live country name')
  const names = JSON.parse(read('scripts/fixtures/seo-wording-names.json'))
  const locales = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.slice(0, -5))
    .filter(l => JSON.parse(read(`messages/${l}.json`)).seo)
  t(`${locales.length} language files carry seo words (54 bases + en-US and es-MX overrides)`, locales.length >= 56, locales.length)
  const over = [], missing = []
  for (const locale of locales) {
    const lang = locale.split('-')[0]
    const list = names[lang] ?? names[locale] ?? ['UK']
    for (const name of list) {
      const s = { locale, shortName: name, name, deliveryOffered: true }
      for (const page of ['home', 'features', 'faq', 'comparison', 'productInfo']) {
        for (const d of [true, false]) {
          const m = L.seoMeta(page, { ...s, deliveryOffered: d }, page === 'comparison' ? { vendor: 'Hatches Up' } : {})
          if (chars(m.title) > 59 || chars(m.description) > 154) over.push(`${locale} ${name} ${page}: ${chars(m.title)}/${chars(m.description)}`)
          if (/\{|seo\./.test(m.title + m.description)) missing.push(`${locale} ${page}`)
        }
      }
    }
    if (!L.appDescriptionOf(locale) || /seo\./.test(L.appDescriptionOf(locale)) || !L.productInfoLinkText(locale)) missing.push(`${locale} appDescription/productInfoLink`)
  }
  t('no title of 60 characters or more, no description of 155 or more, in any language for any country name', !over.length, over.slice(0, 20))
  t('no placeholder or key left in any title or description', !missing.length, missing.slice(0, 20))

  head('3 · the FAQ: one country, links')
  t("show_in 'country:GB' is a country rule; 'country:gb' and 'country:GBR' are not", L.SHOW_IN_COUNTRY.test('country:GB') && !L.SHOW_IN_COUNTRY.test('country:gb') && !L.SHOW_IN_COUNTRY.test('country:GBR'))
  const lv = read('lib/faq/live-values.ts')
  t('shownIn: a country rule shows only in that country', /const only = SHOW_IN_COUNTRY\.exec\(showIn\)/.test(lv) && /if \(only\) return country\.settings\.countryCode === only\[1\]/.test(lv), lv.slice(lv.indexOf('const only = SHOW_IN_COUNTRY'), lv.indexOf('const only = SHOW_IN_COUNTRY') + 200))
  const al = L.answerLinks('See [the comparison page](https://www.hatchgrab.com/uk/comparison/food-truck-ordering-system) for prices.')
  t('answerLinks: the link becomes a part with its href, the plain text keeps the words', al.plain === 'See the comparison page for prices.' && al.parts?.length === 3 && al.parts[1].href === 'https://www.hatchgrab.com/uk/comparison/food-truck-ordering-system', al)
  t('answerLinks: a link off HatchGrab stays text', L.answerLinks('[x](https://example.com/a)').parts === null)

  head('4 · the landing: head only; links from /features and /faq')
  const landing = read('app/(public)/(site)/landing/page.tsx')
  t("the landing's metadata comes from seoMeta('home')", /seoMeta\('home'/.test(landing))
  // ⚠️ RE-PINNED (website-content-v3, 22 December 2026): the shared footer's "Resources" column links to the visitor's country's product
  // information page (Dominic's footer change) — once, nowhere else in the footer. The landing page and the dev-only old-look footer still don't.
  t('the landing page and its sections carry no product-information link; the shared footer has it once (Resources)', !/ProductInfoLink|href=[^>]*product-information|countryPagePath\([^)]*'product-information'/.test(landing + read('components/public/landing/landing-current-sections.tsx'))
    && !/product-information/.test(read('components/landing/LandingFooter.tsx')) && (read('components/public/landing/LandingFooter.tsx').match(/'product-information'/g) || []).length === 1)
  for (const f of ['app/(public)/(site)/features/page.tsx', 'app/(public)/(site)/faq/page.tsx']) {
    const s = read(f)
    // ⚠️ RE-PINNED (seo-wording-2): the link component now takes the country and builds the product-information address itself.
    t(`${f}: links to /<country>/product-information`, /<ProductInfoLink code=\{settings\.countryCode\} locale=\{settings\.locale\} \/>/.test(s)
      && /countryPagePath\(code, 'product-information'\)/.test(read('components/public/ProductInfoLink.tsx')))
  }

  head('5 · the product information page: a country page, no ratings')
  t('the page and its [country] re-export exist', fs.existsSync(path.join(REPO, 'app/(public)/(site)/product-information/page.tsx')) && fs.existsSync(path.join(REPO, 'app/(public)/[country]/product-information/page.tsx')))
  t('routes: MarketingPage, ROUTER_PATH, the proxy and the one-segment list know product-information',
    /'product-information'/.test(read('lib/marketing-country.ts')) && /product-information/.test(read('proxy.ts')) && /'product-information'/.test(read('lib/top-level-routes.ts')) && /'product-information'/.test(read('lib/visitor-country.ts')))
  t('the sitemap lists it for every country, monthly', /product-information/.test(read('lib/sitemap-hatchgrab.ts')) && /changeFrequency: 'monthly'/.test(read('lib/sitemap-hatchgrab.ts')))
  const page = read('app/(public)/(site)/product-information/page.tsx')
  const pageCode = page.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')   // comments may quote the UK prices
  t('the page reads plans and features from the shared data (offerPlans, plan features), no price typed', /offerPlans\(catalog, s\.countryCode\)/.test(page) && !/£\d|\$\d|€\d/.test(pageCode), (pageCode.match(/.{0,40}(£\d|\$\d|€\d).{0,20}/g) || []))
  t('no rating or review in any JSON-LD module', ![read('lib/structured-data.ts'), read('lib/software-app-ld.ts'), page].some(s => /aggregateRating\s*:|reviewCount|ratingValue|'@type': '(Review|AggregateRating)'/.test(s)))

  head('6 · the migration')
  const sql = read('supabase/migrations/20261176_seo_wording.sql')
  t("show_in accepts 'country:<CC>'", /show_in ~ '\^country:\[A-Z\]\{2\}\$'/.test(sql))
  t('comparison_country_copy.meta_vendor_id, GB set to Hatches Up', /add column if not exists meta_vendor_id uuid references public\.competitors\(id\) on delete set null/.test(sql) && /fbbf6c37-2dd0-5f11-9e68-a0be5d563629/.test(sql))
  t('13 FAQ rows: 9 published, 4 drafts', (sql.match(/'fa000002-0000-4000-8000-0000000051?0\d\d'/g) || []).length >= 13 || (sql.match(/fa000002-0000-4000-8000-0000000051?\d\d/g) || []).length >= 13)

  console.log(`\n${fail ? '🔴' : '✅'} seo-wording: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
