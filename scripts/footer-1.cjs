#!/usr/bin/env node
// scripts/footer-1.cjs — footer-1 (30 November 2026, docs/footer-1-report.md): the desktop footer in columns (Dominic's approved mockup).
//   node scripts/footer-1.cjs        (swept; NO NETWORK, NO DATABASE — server renders through the render kit, files and git only)
//   1 · the render: today's footer and the footer as it was before footer-1 (components/landing/LandingFooter.tsx at FOOTER1~1, bundled
//       from git), rendered with the same props — every combination of FAQ / Compare (live, admin, none) / badges / country menu, in
//       en-GB, de-DE and ar-AE — and scripts/_lp-footer-1.cjs asBefore(today) === before, byte for byte: the same links, hrefs, order
//       in the HTML, badges, bottom line and React ids; today's three groups carry the page's language's headings
//   2 · the words: landingFooter.columns.{product,company,legal} in en-GB and every language base, no regional override
//   3 · the stylesheet: the phone block keeps its look (wrappers dissolved, headings visually hidden, About moved up, the nine-item
//       row); the desktop block from 721px (grid areas, the pill, no z-index), the tablet block; only today's colours;
//       cssAsBefore(today) === the stylesheet at FOOTER1~1
//   3b · footer-1b (30 November 2026, docs/footer-1b-report.md): the 40px wordmark from 721px; from 900px four content-wide columns spread
//       with space-between (equal gaps, Legal ending at the divider's end), the badges kept side by side; the tablet block's exact bounds
//       and the 900px block its complement; cssBefore1b(today) === the stylesheet at FOOTER1B~1 (as footer-1 left it)
//   4 · the component: the slots that keep React's ids; the badges' and Compare's rules unchanged
//   4b · footer-1c (30 November 2026, docs/footer-1c-report.md): the wordmark links home — on the real /uk, /de, /ae landings, the unlisted
//       preview and /uk/features the footer link's href and accessible name are the header logo's; the link's one CSS rule;
//       cssBefore1c(today) === the stylesheet at FOOTER1C~1
//   5 · footer-mobile-1 (7 December 2026, docs/footer-mobile-1-report.md): the phone footer to Dominic's phone design, CSS only — the
//       ≤720px block's grid (wordmark · badges on one row · three headed columns · divider · centred bottom line · centred pill), only
//       today's colours; cssBeforeM1(today) === the stylesheet at FOOTERM1~1 (every byte outside the phone block, the desktop and tablet
//       blocks included, unchanged); the component renders byte-identically to FOOTERM1~1's for every combination (comments only).
//       ⚠️ Section 3's four phone checks describe the phone footer BEFORE footer-mobile-1 and read cssBeforeM1(today) since then.
// The phone footer's pixel identity and the desktop / tablet / RTL renders are proved in a browser, by hand (docs/footer-1-report.md §4–5;
// footer-mobile-1: docs/footer-mobile-1/shots.cjs).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'footer-1' })
const FT1 = require('./_lp-footer-1.cjs')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const git = (...a) => execFileSync('git', a, { cwd: REPO, maxBuffer: 64e6 }).toString()
const CSS_FILE = 'app/(public)/(site)/landing/landing.css'
const GLOBE = /<svg class="cc-globe"[^>]*>[\s\S]*?<\/svg>/g

;(async () => {
  t('footer-1 is in this tree (scripts/_lp-footer-1.cjs LANDED) and FOOTER1 names a commit', FT1.LANDED && /^[0-9a-f]{8}$/.test(FT1.FOOTER1) && git('cat-file', '-t', FT1.FOOTER1).trim() === 'commit')

  // ══ 1 ══
  head('1 · the render: asBefore(today) === the footer before footer-1, for every combination')
  const NOW = await kit.bundle('ft1-now', "export { LandingFooter } from '@/components/landing/LandingFooter'")
  const OLD = await kit.bundle('ft1-old', git('show', `${FT1.FOOTER1}~1:components/landing/LandingFooter.tsx`))
  const opt = (code, ownName, lang) => ({ code, name: ownName, shortName: ownName, ownName, lang, flag: null })
  const menu = { current: opt('GB', 'United Kingdom', 'en-GB'), options: [opt('GB', 'United Kingdom', 'en-GB'), opt('DE', 'Deutschland', 'de-DE'), opt('AE', 'الإمارات', 'ar-AE')], remember: null }
  const cmp = mode => ({ mode, href: '/uk/compare/food-truck-ordering-system', heading: 'Compare', link: 'Ordering system comparison' })
  const combos = []
  for (const locale of ['en-GB', 'de-DE', 'ar-AE'])
    for (const faqHref of [undefined, '/uk/faq'])
      for (const comparison of [undefined, cmp('live'), cmp('admin')])
        for (const apps of [{ ios: true, android: true }, { ios: false, android: false }, { ios: true, android: false }])
          for (const country of [menu, undefined])
            combos.push({ landingHref: '/uk', featuresHref: '/uk/features', locale, faqHref, comparison, apps, country })
  let same = 0
  const bad = []
  for (const p of combos) {
    const now = kit.renderStatic(kit.h(NOW.LandingFooter, p)), old = kit.renderStatic(kit.h(OLD.LandingFooter, p))
    let back
    try { back = FT1.asBefore(now) } catch (e) { back = String(e.message) }
    if (back === old.replace(GLOBE, '')) same++; else bad.push({ locale: p.locale, faq: !!p.faqHref, cmp: p.comparison?.mode, apps: p.apps, menu: !!p.country })
  }
  t(`${combos.length} combinations (3 languages × FAQ × Compare live / admin / none × badges × country menu): asBefore(today) is the old footer byte for byte (the globe aside — the old file renders today's CountryMenu)`, same === combos.length, bad.slice(0, 4))
  const words = l => JSON.parse(read(`messages/${l}.json`)).landingFooter
  for (const locale of ['en-GB', 'de-DE', 'ar-AE']) {
    const html = kit.renderStatic(kit.h(NOW.LandingFooter, { landingHref: '/uk', locale, faqHref: '/uk/faq', comparison: cmp('live'), apps: { ios: true, android: true }, country: menu }))
    const w = words(locale)
    const heads = [...html.matchAll(/<h2 class="foot-h">([^<]*)<\/h2>/g)].map(m => m[1])
    const groups = [...html.matchAll(/<div class="foot-group">([\s\S]*?)<\/div>/g)].map(m => [...m[1].matchAll(/<a href="([^"]*)"/g)].map(x => x[1]))
    t(`${locale}: three groups headed "${heads.join(' · ')}" (landingFooter.columns), in order Product · Company · Legal`, heads.join('|') === [w.columns.product, w.columns.company, w.columns.legal].join('|'))
    t(`${locale}: Product = Features, Pricing, FAQ, Compare; Company = About, Contact; Legal = Privacy, Terms`, groups.length === 3 && groups[0].length === 4 && groups[0][0] === '/features' && groups[0][1] === '/uk#pricing' && groups[0][2] === '/uk/faq' && groups[0][3] === '/uk/compare/food-truck-ordering-system'
      && groups[1].length === 2 && groups[1][0] === '/about' && /^\/contact\?topic=/.test(groups[1][1]) && groups[2].length === 2 && /privacy$/.test(groups[2][0]) && /terms$/.test(groups[2][1]), groups)
    t(`${locale}: the country menu is the links' last item (after the Legal group), the badges after the links, then the bottom line (© · the Village Foodie line)`, /<\/div><span class="cc cc-foot">[\s\S]*<\/span><\/div><div class="foot-apps/.test(html) && /<div class="foot-base"><span>[^<]*HatchGrab<\/span><span class="vf">/.test(html))
    t(`${locale}: the trigger carries the globe (desktop) and still the flag, code and chevron (phone)`, /<button type="button" class="cc-btn"[^>]*><svg class="cc-globe"[\s\S]*?<\/svg><span class="cc-flag cc-flag-none" aria-hidden="true"><\/span><span class="cc-code">GB<\/span><svg class="cc-chev"/.test(html))
  }

  // ══ 2 ══
  head('2 · the words')
  const LOC = fs.readFileSync(path.join(REPO, 'lib/i18n/locales.ts'), 'utf8')
  const BASES = (/export const LANGUAGE_BASES[^=]*=\s*\[([^\]]*)\]/.exec(LOC) || [, ''])[1].match(/'[a-z]{2,3}-[A-Z]{2}'/g).map(x => x.slice(1, -1))
  const ALL = (/export const LOCALES = \[([^\]]*)\]/.exec(LOC) || [, ''])[1].match(/'[a-z]{2,3}-[A-Z]{2}'/g).map(x => x.slice(1, -1))
  const missing = ['en-GB', ...BASES].filter(l => { const c = words(l).columns; return !c || !['product', 'company', 'legal'].every(k => typeof c[k] === 'string' && c[k].trim() && c[k].length <= 40) })
  t(`landingFooter.columns.{product, company, legal} in en-GB and all ${BASES.length} language bases (non-empty, ≤ 40 characters)`, BASES.length >= 59 && !missing.length, missing)
  const others = ALL.filter(l => l !== 'en-GB' && !BASES.includes(l)).filter(l => JSON.parse(read(`messages/${l}.json`)).landingFooter?.columns)
  t('no regional variant or other English locale overrides them (each reads its base, or en-GB)', !others.length, others)
  // ⚠️ RE-PINNED (release-batch-2, 23 Dec 2026): website-content-v3 (694750af) added the Resources column — four link columns (c1–c4), so the grids gained one column; nothing else in these blocks changed.
  t('en-GB: "Product", "Company", "Legal" (+ "Resources", website-content-v3)', JSON.stringify(words('en-GB').columns) === '{"product":"Product","company":"Company","legal":"Legal","resources":"Resources"}')
  t('the generated per-namespace files carry them (messages/ns/<base>/landingFooter.json)', ['en-GB', ...BASES].every(l => JSON.stringify(JSON.parse(read(`messages/ns/${l}/landingFooter.json`)).columns) === JSON.stringify(words(l).columns)))

  // ══ 3 ══
  head('3 · the stylesheet')
  const css = read(CSS_FILE)
  // 🔁 footer-mobile-1 replaced this phone block: these four checks now read the stylesheet as it was before it (cssBeforeM1); §5 checks today's.
  const phone = (FT1.cssBeforeM1(css).match(/@media\(max-width:720px\)\{\n  \.hg-landing \.foot-grid \{ flex-direction: column;[\s\S]*?\n\}\n/) || [''])[0]
  t('phone: the groups dissolve (display: contents) and the headings are visually hidden, still read by a screen reader', /\.hg-landing \.foot-group \{ display: contents; \}/.test(phone) && /\.hg-landing \.foot-h \{ position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset\(50%\); white-space: nowrap; \}/.test(phone) && !/\.foot-h \{[^}]*display: none/.test(phone))
  t('phone: every link and the country menu a 44px cell, as before (four to a row, unchanged)', /\.hg-landing \.foot-group > a, \.hg-landing \.foot-links > \.cc \{ display: flex; align-items: center; justify-content: center; min-width: 0; min-height: 44px; line-height: 1\.2; overflow-wrap: anywhere; hyphens: auto; \}/.test(phone) && /\.foot-links \{ grid-template-columns: repeat\(4, minmax\(0, 1fr\)\); gap: 0 8px;/.test(phone))
  t('phone: painted "Features · Pricing · FAQ · About / Privacy · Terms · Contact · GB" — Legal 1, Contact 2, the menu 3', /\.foot-group:nth-child\(3\) > a \{ order: 1; \}/.test(phone) && /\.foot-group:nth-child\(2\) > a:last-child \{ order: 2; \}/.test(phone) && /\.foot-links > \.cc \{ order: 3; \}/.test(phone))
  t('phone: with FAQ and Compare (a fourth Product link) the menu takes a row of its own, as before', /\.foot-links:has\(> \.foot-group:first-child > a:nth-of-type\(4\)\) > \.cc \{ grid-column: 1 \/ -1; \}/.test(phone))
  const desk = (css.match(/@media not all and \(max-width:720px\)\{\n[\s\S]*?\n\}\n/) || [''])[0]
  // 🔁 footer-1b: the tablet block's bounds are exact in Chromium's 1/64px (720.015625 / 899.5; footer-1's 720.01 / 899.99 rounded to 720 / 900)
  const tab = (css.match(/@media \(min-width:720\.015625px\) and \(max-width:899\.5px\)\{\n[\s\S]*?\n\}\n/) || [''])[0]
  const wide = (css.match(/@media not all and \(max-width:899\.5px\)\{\n[\s\S]*?\n\}\n/) || [''])[0]
  t('desktop: from 721px exactly (`not all and (max-width:720px)`, the phone block\'s complement)', !!desk)
  // ⚠️ RE-PINNED (release-batch-2, 23 Dec 2026): website-content-v3 (694750af) added the Resources column — four link columns (c1–c4), so the grids gained one column; nothing else in these blocks changed.
  t('desktop: one grid on .foot-wrap — "brand c1 c2 c3 c4" / "apps c1 c2 c3 c4" / "base base base base base"; .foot-grid, .foot-right, .foot-links dissolve', /grid-template-areas: "brand c1 c2 c3 c4" "apps c1 c2 c3 c4" "base base base base base"/.test(desk) && /\.hg-landing \.foot-grid, \.hg-landing \.foot-right, \.hg-landing \.foot-links \{ display: contents; \}/.test(desk) && /grid-template-columns: minmax\(0, 1\.5fr\) repeat\(4, minmax\(0, 1fr\)\)/.test(desk) && /\.foot-group:nth-child\(4\) \{ grid-area: c4; \}/.test(desk))
  t('desktop: labels wrap inside their column (min-width 0, break-word), never overflow', /\.foot-group \{ display: flex; flex-direction: column; align-items: flex-start; gap: \.75rem; min-width: 0; \}/.test(desk) && /\.foot-group > a \{[^}]*overflow-wrap: break-word/.test(desk) && /\.foot-h \{[^}]*overflow-wrap: break-word/.test(desk))
  t('desktop: the badges under the wordmark with 20px between (Apple\'s clear space is 10px)', /\.foot-apps \{ grid-area: apps; align-self: start; margin-top: 1\.25rem; \}/.test(desk) && /\.hg-landing \.foot-apps \{ display: flex; flex-wrap: wrap; gap: 1\.25rem; \}/.test(css))
  t('desktop: the bottom line — © start, the Village Foodie line centred, the pill at the end (grid-area: base) — a 2rem pill, no z-index', /\.foot-base \{ grid-area: base; display: grid; grid-template-columns: minmax\(0, 1fr\) auto minmax\(5\.5rem, 1fr\);/.test(desk) && /\.foot-links > \.cc \{ grid-area: base; justify-self: end; align-self: start; margin-top: calc\(2\.4rem \+ 1\.4rem \+ 1px\); position: relative; \}/.test(desk) && !/z-index/.test(desk.replace(/\/\*[\s\S]*?\*\//g, '')))
  t('desktop: the pill — rounded, outlined, globe + code (the flag and chevron hidden); the globe hidden below 721px', /\.hg-landing footer \.cc-btn \{ height: 2rem; padding: 0 \.8rem; gap: \.4rem; border: 1px solid rgba\(255,255,255,\.18\); border-radius: 999px; \}/.test(desk) && /\.cc-btn \.cc-flag, \.hg-landing \.cc-btn \.cc-chev \{ display: none; \}/.test(desk) && /\n\.hg-landing \.cc-globe \{ display: none; \}\n/.test(css) && css.indexOf('\n.hg-landing .cc-globe { display: none; }\n') < css.indexOf('\n@media not all and (max-width:720px){\n'))
  // ⚠️ RE-PINNED (release-batch-2, 23 Dec 2026): website-content-v3 (694750af) added the Resources column — four link columns (c1–c4), so the grids gained one column; nothing else in these blocks changed.
  t('tablet (721–899px): the brand row above the four columns', /grid-template-areas: "brand brand brand brand" "apps apps apps apps" "c1 c2 c3 c4" "base base base base"/.test(tab))
  const colours = [...(desk + tab + wide).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/#[0-9A-Fa-f]{3,6}\b|rgba?\([^)]*\)/g)].map(m => m[0])
  t(`only today's footer colours (${[...new Set(colours)].join(', ')}): #fff and the flags' rgba(255,255,255,.18) — no background`, colours.every(c => ['#fff', 'rgba(255,255,255,.18)'].includes(c)) && !/background/.test((desk + tab + wide).replace(/\/\*[\s\S]*?\*\//g, '')))
  t('cssAsBefore(today) === the stylesheet at FOOTER1~1, byte for byte (footer-1b hunks first, then footer-1 hunks — the change is exactly the named hunks)', FT1.cssAsBefore(css) === git('show', `${FT1.FOOTER1}~1:${CSS_FILE}`))

  head('3b · footer-1b: the 40px wordmark and balanced columns')
  t('the wordmark is 40px tall from 721px, its width from its own proportions (desktop block only; the phone and the header untouched)', /\.hg-landing \.foot-brand \.foot-logo \{ height: 40px; width: auto; \}/.test(desk) && !/foot-logo \{[^}]*height/.test(phone) && !/\.nav-logo[^{]*\{[^}]*height: 40px/.test(desk))
  // ⚠️ RE-PINNED (release-batch-2, 23 Dec 2026): website-content-v3 (694750af) added the Resources column — four link columns (c1–c4), so the grids gained one column; nothing else in these blocks changed.
  t('the tablet block is exact (720.015625px–899.5px) and still the brand row above the (now four) columns', !!tab && /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/.test(tab))
  t('from 900px — the tablet block\'s complement (`not all and (max-width:899.5px)`), so every width gets one arrangement', !!wide)
  // ⚠️ RE-PINNED (release-batch-2, 23 Dec 2026): website-content-v3 (694750af) added the Resources column — four link columns (c1–c4), so the grids gained one column; nothing else in these blocks changed.
  t('from 900px: five content-wide columns (badges + four) spread by space-between — equal gaps, the last column ending at the grid\'s end (the divider\'s and the pill\'s)', /\.hg-landing \.foot-wrap \{ grid-template-columns: repeat\(5, auto\); justify-content: space-between; \}/.test(wide) && /column-gap: 2rem/.test(desk))
  t('from 900px the badges stay side by side (nowrap), so the first column is exactly their width', /\.hg-landing \.foot-apps \{ flex-wrap: nowrap; \}/.test(wide))
  t('text stays start-aligned in each column (flex-start; no right / end alignment added)', /\.foot-group \{ display: flex; flex-direction: column; align-items: flex-start;/.test(desk) && !/text-align: (right|end)|justify-items/.test(wide))
  t('cssBefore1b(today) === the stylesheet at FOOTER1B~1, byte for byte (footer-1b is exactly its hunks)', FT1.cssBefore1b(css) === git('show', `${FT1.FOOTER1B}~1:${CSS_FILE}`))
  t('footer-1b changed only landing.css (CSS only: no markup, words, links, badges or picker)', git('show', '--name-only', '--format=', FT1.FOOTER1B).trim() === CSS_FILE)

  // ══ 4 ══
  head('4 · the component')
  const src = read('components/landing/LandingFooter.tsx')
  t('the slots that keep React\'s ids: .foot-grid\'s {null} before .foot-right; three {null} before the country menu (its seventh child)', /<\/div>\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?\{null\}\s*<div className="foot-right">/.test(src) && /\{null\}\{null\}\{null\}\s*(?:\{\/\*[\s\S]*?\*\/\}\s*)?\{country && <CountryMenu menu=\{country\} \/>\}/.test(src))
  t('Compare\'s rule unchanged: live in the server HTML, admin through AdminOnly, absent otherwise', /comparison\.mode === 'live'\s*\? <a href=\{comparison\.href\} className="foot-compare" data-footer-comparison="live">\{comparison\.heading\}<\/a>\s*: <AdminOnly><a href=\{comparison\.href\} className="foot-compare" data-footer-comparison="admin">/.test(src))
  t('the badges: the one StoreBadges component, the same props as before (each only where its app is in the country\'s store)', src.includes('<StoreBadges className="foot-apps" linkClassName="foot-badge" countryCode={country?.current.code} locale={locale} apps={apps ?? { ios: false, android: false }} />'))
  t('the footer bar\'s colour is still HEADER_BG', /<footer className=\{HEADER_BG\}>/.test(src))

  head('4b · footer-1c: the wordmark links home, exactly as the header logo does')
  t('the component: the same rule as the header — href={landingHref || \'#\'}, aria-label = landingNav.homeLabel — around the same wordmark', /<a href=\{landingHref \|\| '#'\} className="foot-home" aria-label=\{tNav\('homeLabel'\)\}>\s*<HatchGrabWordmark variant="dark" className="block foot-logo" \/>\s*<\/a>/.test(src) && /const tNav = translatorFor\(locale, 'landingNav'\)/.test(src) && /<a href=\{landingHref \|\| '#'\} className="nav-logo" aria-label=\{t\('homeLabel'\)\}>/.test(read('components/landing/LandingNav.tsx')))
  t('its one rule: a block as wide as the logo, no colour, underline or hover of its own', /\n\.hg-landing \.foot-home \{ display: block; width: fit-content; text-decoration: none; \}\n/.test(css) && !/\.foot-home[^{]*:hover/.test(css))
  const SC = require('./_site-chrome-1-render.cjs').renderer(require('./_render-kit.cjs')({ cacheTag: 'footer-1-pages' }), REPO)
  const linkOf = (html, cls) => { const m = new RegExp(`<a href="([^"]*)" class="${cls}" aria-label="([^"]*)">`).exec(html); return m ? { href: m[1], name: m[2] } : null }
  for (const [label, render] of [['/uk', () => SC.PAGES.landing('uk')], ['/de', () => SC.PAGES.landing('de')], ['/ae', () => SC.PAGES.landing('ae')],
    ['the unlisted preview (the landing module, no country segment)', () => SC.PAGES.landing(undefined)], ['/uk/features', () => SC.PAGES.features('uk')]]) {
    const html = String(await render())
    const nav = linkOf(html, 'nav-logo'), foot = linkOf((/<footer[\s\S]*<\/footer>/.exec(html) || [''])[0], 'foot-home')
    t(`${label}: the footer logo links where the header logo does — "${foot?.href}", named "${foot?.name}"`, !!nav && !!foot && foot.href === nav.href && foot.name === nav.name, { nav, foot })
  }
  t('cssBefore1c(today) === the stylesheet at FOOTER1C~1, byte for byte (footer-1c is exactly its hunk)', FT1.cssBefore1c(css) === git('show', `${FT1.FOOTER1C}~1:${CSS_FILE}`))
  t('footer-1c changed only the footer and its stylesheet', git('show', '--name-only', '--format=', FT1.FOOTER1C).trim().split('\n').sort().join() === [CSS_FILE, 'components/landing/LandingFooter.tsx'].sort().join())

  // ══ 5 ══
  head('5 · footer-mobile-1: the phone footer to Dominic\'s phone design (CSS only)')
  const m1 = (css.match(/\n@media\(max-width:720px\)\{\n  \.hg-landing footer \{ padding: 2\.5rem 0 2rem; \}[\s\S]*?\n\}\n/) || [''])[0]
  const m1Rules = m1.replace(/\/\*[\s\S]*?\*\//g, '')
  t('the phone block is there, up to 720px (the desktop block from 721px is its exact complement)', !!m1 && !!desk)
  t('one grid on .foot-wrap: "brand brand brand" / "apps apps apps" / "c1 c2 c3" / "base base base" / "cc cc cc", three minmax(0, 1fr) columns; .foot-grid, .foot-right, .foot-links dissolve',
    /\.hg-landing \.foot-wrap \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); column-gap: 1rem;\s*grid-template-areas: "brand brand brand" "apps apps apps" "c1 c2 c3" "base base base" "cc cc cc"; \}/.test(m1) && /\.hg-landing \.foot-grid, \.hg-landing \.foot-right, \.hg-landing \.foot-links \{ display: contents; \}/.test(m1))
  t('the badges on one row under the wordmark: .foot-apps keeps its flex row and its flex-wrap (a pair wider than the screen wraps, never overflows); 12px between them (Apple: 10px)',
    /\.hg-landing \.foot-apps \{ grid-area: apps; margin-top: 1\.5rem; gap: \.75rem; \}/.test(m1) && /\n\.hg-landing \.foot-apps \{ display: flex; flex-wrap: wrap; gap: 1\.25rem; \}\n/.test(css) && !/flex-direction: column|justify-content: center/.test((/\.foot-apps \{[^}]*\}/.exec(m1) || [''])[0]))
  t('the three columns side by side — Product · Company · Legal in c1 · c2 · c3 — the headings visible (bold, white), every label wraps inside its column',
    [1, 2, 3].every(n => m1.includes(`.hg-landing .foot-group:nth-child(${n}) { grid-area: c${n}; }`)) && /\.hg-landing \.foot-group \{ display: flex; flex-direction: column; align-items: flex-start; min-width: 0;/.test(m1)
    && /\.hg-landing \.foot-h \{[^}]*font-weight: 600;[^}]*color: #fff;[^}]*overflow-wrap: break-word;[^}]*line-break: strict; \}/.test(m1) && !/\.foot-h \{[^}]*(position: absolute|clip-path|display: none)/.test(m1)
    && /\.hg-landing \.foot-group > a \{[^}]*max-width: 100%; overflow-wrap: break-word; hyphens: auto; line-break: strict; \}/.test(m1))
  t('no reordering on the phone any more (no `order`): the columns read in the DOM\'s order, as the Tab key meets them', !/\border:/.test(m1Rules))
  t('the bottom line: one centred line, the copyright · the Village Foodie line (a CSS dot, not read aloud), above the divider\'s padding',
    /\.hg-landing \.foot-base \{ grid-area: base; display: block; margin-top: 2\.25rem; padding-top: 1\.5rem; text-align: center;/.test(m1) && m1.includes('.hg-landing .foot-base .vf::before { content: "\\00a0·\\0020"; content: "\\00a0·\\0020" / ""; color: #7C8698; }'))
  t('the country pill centred under it (grid-area: cc): the desktop\'s pill — globe + code, the flag and chevron hidden — 2rem tall with a 44px tap area',
    /\.hg-landing \.foot-links > \.cc \{ grid-area: cc; justify-self: center; margin-top: 1\.25rem; \}/.test(m1) && /\.hg-landing footer \.cc-btn \{ position: relative; height: 2rem; min-height: 0; padding: 0 \.8rem; gap: \.4rem; border: 1px solid rgba\(255,255,255,\.18\); border-radius: 999px; \}/.test(m1)
    && /\.hg-landing footer \.cc-btn::after \{ content: ""; position: absolute; inset: -6px 0; \}/.test(m1) && /\.hg-landing footer \.cc-globe \{ display: block;/.test(m1) && /\.hg-landing footer \.cc-btn \.cc-flag, \.hg-landing footer \.cc-btn \.cc-chev \{ display: none; \}/.test(m1))
  t('the wordmark as it is: no size or centring rule on the phone (it sits at the start — the right in RTL)', !/foot-logo/.test(m1Rules) && !/foot-brand \{[^}]*(justify|text-align)/.test(m1Rules))
  const m1Colours = [...m1Rules.matchAll(/#[0-9A-Fa-f]{3,6}\b|rgba?\([^)]*\)/g)].map(m => m[0])
  t(`only today\'s footer colours (${[...new Set(m1Colours)].join(', ')}): #fff, the bottom line\'s #7C8698, the flags\' rgba(255,255,255,.18) — no background`, m1Colours.every(c => ['#fff', '#7C8698', 'rgba(255,255,255,.18)'].includes(c)) && !/background/.test(m1Rules))
  t('cssBeforeM1(today) === the stylesheet at FOOTERM1~1, byte for byte — footer-mobile-1 is exactly its hunks, all inside the phone block', FT1.cssBeforeM1(css) === git('show', `${FT1.FOOTERM1}~1:${CSS_FILE}`))
  const prevCss = git('show', `${FT1.FOOTERM1}~1:${CSS_FILE}`)
  const blk = (c, re) => (c.match(re) || [''])[0]
  const DESK = /@media not all and \(max-width:720px\)\{\n[\s\S]*?\n\}\n/, TAB = /@media \(min-width:720\.015625px\) and \(max-width:899\.5px\)\{\n[\s\S]*?\n\}\n/, WIDE = /@media not all and \(max-width:899\.5px\)\{\n[\s\S]*?\n\}\n/
  // ⚠️ RE-PINNED (release-batch-2, 23 Dec 2026): website-content-v3 (694750af) added the Resources column — four link columns (c1–c4), so the grids gained one column; nothing else in these blocks changed. The check now undoes exactly website-content-v3's four footer hunks (its diff, verbatim) and still demands byte-identity.
  const V3 = 'website-content-v3'
  const undoV3 = c => c
    .replace('  /* ' + V3 + ' (22 December 2026): FOUR columns — Product, Resources, Company, Legal (c1–c4). The live-look-off footer\n     (components/landing/LandingFooter.tsx, dev only) still has three: its c4 stays empty. */\n  .hg-landing .foot-wrap { display: grid; grid-template-columns: minmax(0, 1.5fr) repeat(4, minmax(0, 1fr)); grid-template-rows: auto 1fr auto;\n    grid-template-areas: "brand c1 c2 c3 c4" "apps c1 c2 c3 c4" "base base base base base"; column-gap: 2rem; }',
      '  .hg-landing .foot-wrap { display: grid; grid-template-columns: minmax(0, 1.5fr) repeat(3, minmax(0, 1fr)); grid-template-rows: auto 1fr auto;\n    grid-template-areas: "brand c1 c2 c3" "apps c1 c2 c3" "base base base base"; column-gap: 2rem; }')
    .replace('\n  .hg-landing .foot-group:nth-child(4) { grid-area: c4; }', '')
    .replace('  .hg-landing .foot-wrap { grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: none;\n    grid-template-areas: "brand brand brand brand" "apps apps apps apps" "c1 c2 c3 c4" "base base base base"; }',
      '  .hg-landing .foot-wrap { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: none;\n    grid-template-areas: "brand brand brand" "apps apps apps" "c1 c2 c3" "base base base"; }')
    .replace('  .hg-landing .foot-wrap { grid-template-columns: repeat(5, auto); justify-content: space-between; }   /* ' + V3 + ': badges + four columns */',
      '  .hg-landing .foot-wrap { grid-template-columns: repeat(4, auto); justify-content: space-between; }')
  t('the desktop (721px+), tablet and wide blocks are byte-identical to FOOTERM1~1\'s once website-content-v3\'s four footer hunks are undone', [DESK, TAB, WIDE].every(re => blk(css, re) && blk(undoV3(css), re) === blk(prevCss, re)))
  t('footer-mobile-1 changed only landing.css and LandingFooter.tsx', git('show', '--name-only', '--format=', FT1.FOOTERM1).trim().split('\n').sort().join() === [CSS_FILE, 'components/landing/LandingFooter.tsx'].sort().join())
  const PREV = await kit.bundle('ft1-prev-m1', git('show', `${FT1.FOOTERM1}~1:components/landing/LandingFooter.tsx`))
  const diffM1 = combos.filter(p => kit.renderStatic(kit.h(NOW.LandingFooter, p)) !== kit.renderStatic(kit.h(PREV.LandingFooter, p)))
  t(`the markup is unchanged: today\'s footer renders byte-identically to FOOTERM1~1\'s in all ${combos.length} combinations (LandingFooter.tsx: comments only)`, !diffM1.length, diffM1.slice(0, 3))

  console.log(`\nfooter-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
