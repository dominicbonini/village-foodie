#!/usr/bin/env node
// scripts/vercel-usage-1.cjs — vercel-usage-1 (30 December 2026, docs/vercel-usage-1-report.md): THE CHECKS FOR THE COST FIXES.
//
//   node scripts/vercel-usage-1.cjs                     the source and unit checks (no network, no database)
//   node scripts/vercel-usage-1.cjs --capture <dir>     save the pages below from the dev server (http://hatchgrab.localhost:3000)
//   node scripts/vercel-usage-1.cjs --compare <a> <b>   the two captures answer the same (status, headers that matter, body after
//                                                       stripping what differs between any two renders: nonces, dev build ids)
//
// Read-only. The capture GETs public pages and the TEST truck's menu only (never a live truck).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS check script, like every scripts/*.cjs */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const REPO = path.resolve(__dirname, '..')
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

let pass = 0, fail = 0
const t = (name, ok, extra) => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra !== undefined ? `  → ${JSON.stringify(extra).slice(0, 400)}` : ''}`) }

const PAGES = ['/uk', '/uk/features', '/uk/faq', '/uk/product-information', '/fr', '/about', '/llms.txt', '/sitemap.xml', '/robots.txt', '/api/menu/test-kitchen']
const BASE = 'http://hatchgrab.localhost:3000'

function sourceChecks() {
  // 1 · db-migrate refreshes only the tags of the tables a migration names
  const DM = require('./db-migrate.cjs')
  const RP = require('./revalidate-pages.cjs')
  const tags = sql => DM.migrationTags(sql).join('+') || 'none'
  t('a loyalty-only migration refreshes nothing', tags('alter table loyalty_cards add column x int;') === 'none')
  t('orders/trucks writes refresh nothing', tags('update public.orders set x = 1; insert into trucks (id) values (1);') === 'none')
  t('country_settings → marketing-countries only', tags('alter table public.country_settings add column y text;') === 'marketing-countries')
  t('plan_prices → marketing-plans only', tags('insert into plan_prices (plan_id) values (1);') === 'marketing-plans')
  t('faq_items → marketing-faq only', tags('update faq_items set answer_en = \'x\';') === 'marketing-faq')
  t('plans + faq → both, not countries', tags('update plans set x=1; insert into faq_translations values (1);') === 'marketing-plans+marketing-faq')
  t('a table read untagged (card_terminal_brands) → every tag', tags('insert into card_terminal_brands values (1);') === RP.TAGS.join('+'))
  t('an unknown faq_ table → every tag (fail-safe)', tags('create table faq_votes (id int);') === RP.TAGS.join('+'))
  t('a table named only in a comment refreshes nothing', tags('-- touches country_settings later\nalter table orders add column z int;') === 'none')
  t('a migration of the last six weeks still refreshing what it changed: 20261184 (plans) → marketing-plans', tags(read('supabase/migrations/20261184_forecast_ui_1_plans.sql')) === 'marketing-plans')
  t('… 20261192 (FAQ answers + plans) → plans + faq', tags(read('supabase/migrations/20261192_faq_new_features.sql')) === 'marketing-plans+marketing-faq')
  t('… 20261195 (loyalty rewards) → nothing', tags(read('supabase/migrations/20261195_loyalty_rewards_1.sql')) === 'none')
  const files = fs.readdirSync(path.join(REPO, 'supabase/migrations')).filter(f => f >= '20261150' && f.endsWith('.sql'))
  const none = files.filter(f => DM.migrationTags(read(`supabase/migrations/${f}`)).length === 0)
  console.log(`      (since 20261150: ${none.length} of ${files.length} migrations would refresh nothing)`)
  return (async () => {
    const asked = []
    const fake = async (tg, o) => { asked.push(tg === undefined ? 'every tag' : tg.join('+')); return true }
    const quiet = () => {}
    await DM.refreshAfterApply('supabase/migrations/20261195_loyalty_rewards_1.sql', { log: quiet, revalidate: fake, all: false })
    t('refreshAfterApply: a loyalty migration asks the site nothing', asked.length === 0, asked)
    await DM.refreshAfterApply('supabase/migrations/20261184_forecast_ui_1_plans.sql', { log: quiet, revalidate: fake, all: false })
    t('refreshAfterApply: a plans migration asks for marketing-plans only', asked[0] === 'marketing-plans', asked)
    await DM.refreshAfterApply('supabase/migrations/20261195_loyalty_rewards_1.sql', { log: quiet, revalidate: fake, all: true })
    t('refreshAfterApply: --revalidate-all asks for every tag', asked[1] === 'every tag', asked)
    await DM.refreshAfterApply('supabase/migrations/does-not-exist.sql', { log: quiet, revalidate: fake, all: false })
    t('refreshAfterApply: a file it cannot read asks for every tag (as before)', asked[2] === 'every tag', asked)
    const out = []
    await DM.refreshAfterApply('supabase/migrations/20261184_forecast_ui_1_plans.sql', { noRevalidate: true, log: m => out.push(m), revalidate: fake, all: false })
    t('--no-revalidate prints only the tags that file needs', /revalidate later: marketing-plans \(/.test(out[0] || '') && asked.length === 3, out)

    // 2 · warm-up: the core pages by default, everything with --all
    const W = require('./warm-cache.cjs')
    const base = 'https://www.hatchgrab.com'
    const addresses = ['/uk', '/fr', '/mt', '/uk/features', '/uk/faq', '/uk/product-information', '/mt/features', '/mt/faq', '/uk/food-truck-online-ordering',
      '/uk/guides/food-truck-pre-orders', '/fr/privacy', '/privacy', '/de/tse-kasse-foodtruck', '/de/vergleich/foodtruck-bestellsystem', '/trucks/x/order'].map(p => base + p)
    const core = W.plan(addresses, { base, rebase: false, limit: Infinity, all: false })
    const all = W.plan(addresses, { base, rebase: false, limit: Infinity, all: true })
    const short = r => r.urls.map(u => u.slice(base.length))
    t('default warm-up = landing pages + the built-ahead countries\' main pages + the TSE page', JSON.stringify(short(core)) === JSON.stringify(['/uk', '/fr', '/mt', '/uk/features', '/uk/faq', '/uk/product-information', '/de/tse-kasse-foodtruck']), short(core))
    t('… and says how many it left to their first visit', core.skipped === 7, core.skipped)
    t('--all = every public sitemap address, as before', all.urls.length === 14 && all.refused.length === 1, { n: all.urls.length, refused: all.refused })
    t('truck pages are refused either way', !core.urls.concat(all.urls).some(u => u.includes('/trucks/')))
    const ts = read('lib/built-ahead-countries.ts')
    const built = (ts.match(/BUILT_AHEAD_COUNTRIES[^=]*=\s*\[([^\]]*)\]/) || [])[1] || ''
    const codes = [...built.matchAll(/'([A-Z]{2})'/g)].map(m => m[1])
    const segOf = { GB: 'uk', US: 'us', IE: 'ie', AU: 'au', NZ: 'nz', CA: 'ca', FR: 'fr', DE: 'de' }
    t('warm-cache CORE_SEGMENTS = lib/built-ahead-countries.ts', JSON.stringify(codes.map(c => segOf[c])) === JSON.stringify(W.CORE_SEGMENTS), { codes, core: W.CORE_SEGMENTS })
    const mc = read('lib/marketing-country.ts')
    t('… and those segments are the country-address table\'s', codes.every(c => new RegExp(`${c}: '${segOf[c]}'`).test(mc)))

    // 3 · function bundles
    const about = read('lib/about-server.ts'), aboutConst = read('lib/about.ts')
    t('about-server checks public/about/dominic.jpg in literals (the tracer copies one file, not public/)', /path\.join\(process\.cwd\(\), 'public', 'about', 'dominic\.jpg'\)/.test(about) && /ABOUT_PHOTO_PATH = '\/about\/dominic\.jpg'/.test(aboutConst))
    t('no other process.cwd() + public + an imported constant in the marketing code', !/process\.cwd\(\), 'public', [A-Z_]+\)/.test(about))
    const nc = read('next.config.ts')
    t('next.config: typescript excluded from every function trace', /outputFileTracingExcludes:\s*\{\s*'\/\*\*': \['node_modules\/typescript\/\*\*'\]/.test(nc))
    const appSrc = []
    const walk = d => { for (const e of fs.readdirSync(path.join(REPO, d), { withFileTypes: true })) { const p = `${d}/${e.name}`; if (e.isDirectory()) { if (!['node_modules', '.next'].includes(e.name)) walk(p) } else if (/\.(ts|tsx)$/.test(e.name)) appSrc.push(p) } }
    walk('app'); walk('lib'); walk('components')
    t('no server code imports the typescript compiler', !appSrc.some(f => /from 'typescript'|require\('typescript'\)/.test(read(f))))

    // 4 · logging and the CDN
    t('menu API: no per-request console.log left', !/console\.log/.test(read('app/api/menu/[truckId]/route.ts')))
    t('FAQ: no line per hidden question', !/is hidden here by show_in/.test(read('lib/faq/public.ts')) && /if \(!shownIn\(item\.showIn, country, w\)\) continue/.test(read('lib/faq/public.ts')))
    t('llms.txt: CDN keeps it an hour (s-maxage=3600), the browser as before', /'Cache-Control': 'public, max-age=3600, s-maxage=3600'/.test(read('app/llms.txt/route.ts')))
  })()
}

async function capture(dir) {
  fs.mkdirSync(dir, { recursive: true })
  for (const p of PAGES) {
    const res = await fetch(BASE + p, { redirect: 'manual', headers: { 'user-agent': 'vercel-usage-1-check' }, signal: AbortSignal.timeout(180000) })
    const body = await res.text()
    const keep = ['content-type', 'cache-control', 'x-robots-tag', 'location', 'link']
    const head = Object.fromEntries(keep.map(k => [k, res.headers.get(k)]).filter(([, v]) => v !== null))
    fs.writeFileSync(path.join(dir, encodeURIComponent(p) + '.json'), JSON.stringify({ path: p, status: res.status, head, body }))
    console.log(`  ${res.status} ${String(body.length).padStart(7)}  ${p}`)
  }
}

/** What differs between any two renders of the same code in dev: nonces, dev build/asset ids, the RSC stream's own ids
 *  (self.__next_r), and the attribute order of a tag on the first render after a compile — so each tag's attributes are sorted. */
const sortAttrs = s => s.replace(/<([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)+)\s*(\/?)>/g, (m, tag, attrs, slash) =>
  `<${tag} ${(attrs.match(/[\w:-]+(?:="[^"]*")?/g) || []).sort().join(' ')}${slash}>`)
const norm = s => sortAttrs(s
  .replace(/self\.__next_r="[^"]*"/g, 'self.__next_r=""'))
  .replace(/nonce="[^"]*"/g, 'nonce=""')
  .replace(/\?v=\d+|\?dpl=[\w-]+|\bdpl_[\w-]+/g, '')
  .replace(/"buildId":"[^"]*"|"b":"[^"]*"/g, '"b":""')
  .replace(/_next\/static\/[^"' )]+/g, '_next/static/X')

function compare(a, b) {
  for (const p of PAGES) {
    const f = encodeURIComponent(p) + '.json'
    const A = JSON.parse(fs.readFileSync(path.join(a, f), 'utf8')), B = JSON.parse(fs.readFileSync(path.join(b, f), 'utf8'))
    const sameStatus = A.status === B.status
    const headA = { ...A.head }, headB = { ...B.head }
    if (p === '/llms.txt') { delete headA['cache-control']; delete headB['cache-control'] }   // the one intended change
    const sameHead = JSON.stringify(headA) === JSON.stringify(headB)
    // The visible document: <script> elements left out (in dev their RSC stream carries debug records whose order varies between any two
    // renders), and the <link> tags compared as a set (dev streams the image preloads in compile order).
    const visible = body => { const n = norm(body).replace(/<script\b[\s\S]*?<\/script>/g, ''); const links = (n.match(/<link\b[^>]*>/g) || []).sort(); return links.join('\n') + '\n' + n.replace(/<link\b[^>]*>/g, '') }
    const na = p.startsWith('/api/') || /\.(txt|xml)$/.test(p) ? norm(A.body) : visible(A.body), nb = p.startsWith('/api/') || /\.(txt|xml)$/.test(p) ? norm(B.body) : visible(B.body)
    let at = -1
    if (na !== nb) { at = 0; while (at < na.length && na[at] === nb[at]) at++ }
    const canon = s => [...s.matchAll(/<link[^>]+rel="(?:canonical|alternate)"[^>]*>/g)].map(m => m[0]).join('\n')
    t(`${p}: same status (${A.status}), headers${p === '/llms.txt' ? ' (but cache-control)' : ''}, canonical/hreflang and body`, sameStatus && sameHead && canon(A.body) === canon(B.body) && na === nb,
      at >= 0 ? { status: [A.status, B.status], at, a: na.slice(Math.max(0, at - 80), at + 120), b: nb.slice(Math.max(0, at - 80), at + 120) } : { status: [A.status, B.status], headA, headB })
  }
}

;(async () => {
  const args = process.argv.slice(2)
  if (args[0] === '--capture') { await capture(args[1]); return }
  if (args[0] === '--compare') compare(args[1], args[2])
  else await sourceChecks()
  console.log(`\nvercel-usage-1: ${pass} passed, ${fail} failed`)
  process.exitCode = fail ? 1 : 0
})().catch(e => { console.error(e); process.exit(1) })
