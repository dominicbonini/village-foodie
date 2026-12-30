#!/usr/bin/env node
// scripts/vercel-usage-2.cjs — vercel-usage-2 (30 December 2026, docs/vercel-usage-2-report.md): THE CHECKS FOR THE FOLLOW-UPS.
//
//   node scripts/vercel-usage-2.cjs                     source and unit checks (no network, no database)
//   node scripts/vercel-usage-2.cjs --capture <dir>     save the 10 vercel-usage-1 pages from the dev server (http://hatchgrab.localhost:3000)
//   node scripts/vercel-usage-2.cjs --compare <a> <b>   flags: every country-picker flag of <a> (data URI) is the same SVG as <b>'s static
//                                                       file at the same place; with the flags set aside, the visible HTML, status,
//                                                       headers and canonical/hreflang are identical; prints each page's size in both
//
// Read-only. The capture GETs public pages and the TEST truck's menu only (never a live truck).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS check script, like every scripts/*.cjs */
'use strict'
const fs = require('node:fs')
const path = require('node:path')
const REPO = path.resolve(__dirname, '..')
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const code = f => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

let pass = 0, fail = 0
const t = (name, ok, extra) => { if (ok) pass++; else fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && extra !== undefined ? `  → ${JSON.stringify(extra).slice(0, 500)}` : ''}`) }
const head = s => console.log(`\n── ${s}`)

const PAGES = ['/uk', '/uk/features', '/uk/faq', '/uk/product-information', '/fr', '/about', '/llms.txt', '/sitemap.xml', '/robots.txt', '/api/menu/test-kitchen']
const BASE = 'http://hatchgrab.localhost:3000'

async function sourceChecks() {
  head('1 · flags as static files')
  const F = require('country-flag-icons/string/3x2')
  const codes = Object.keys(F).filter(k => /^[A-Z]{2}$/.test(k) && typeof F[k] === 'string')
  const dir = path.join(REPO, 'public/flags/3x2')
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.svg'))
  const same = codes.filter(c => fs.existsSync(path.join(dir, `${c}.svg`)) && fs.readFileSync(path.join(dir, `${c}.svg`), 'utf8') === F[c])
  t(`public/flags/3x2 holds every flag of the pinned package byte for byte (${same.length}/${codes.length}), nothing else`, same.length === codes.length && files.length === codes.length, { same: same.length, codes: codes.length, files: files.length })
  t('the package is still pinned exactly (a new version → rewrite the files)', /"country-flag-icons": "\d+\.\d+\.\d+"/.test(read('package.json')))
  const flags = code('lib/flags.ts')
  t('flagPath → /flags/3x2/<CODE>.svg, only for a code the package knows', /export function flagPath\(code: string\)/.test(flags) && /`\/flags\/3x2\/\$\{k\}\.svg`/.test(flags) && /typeof \(FLAGS as unknown as Record<string, string \| undefined>\)\[k\] === 'string'/.test(flags))
  t('the marketing country menu uses flagPath (no data URIs)', /flag: flagPath\(c\.countryCode\)/.test(code('lib/visitor-country.ts')) && !/flagDataUri/.test(code('lib/visitor-country.ts')))
  const menu = code('components/landing/CountryMenu.tsx')
  t('every picker flag is loading="lazy" (the closed dialog fetches none on page load)', /<img className="cc-flag" src=\{src\} alt="" width=\{21\} height=\{14\} loading="lazy" \/>/.test(menu))
  t('the trigger fetches every flag on hover, focus, touch and click — once', /onPointerEnter=\{fetchFlags\} onFocus=\{fetchFlags\} onTouchStart=\{fetchFlags\}/.test(menu) && /onClick=\{\(\) => \{ fetchFlags\(\); setRegion\(home\); setOpen\(true\) \}\}/.test(menu) && /if \(flagsFetched\.current\) return/.test(menu) && /for \(const o of menu\.options\) if \(o\.flag\) \{ const img = new Image\(\); img\.src = o\.flag \}/.test(menu))
  t('the proxy skips /flags/ (no function call per flag)', /\|flags\/\|/.test(read('proxy.ts')))
  const vj = JSON.parse(read('vercel.json'))
  const fh = (vj.headers || []).find(h => h.source === '/flags/(.*)')
  t('vercel.json: /flags/* cached a week by browsers and the CDN', !!fh && fh.headers.some(h => h.key === 'Cache-Control' && /max-age=604800/.test(h.value)))

  head('2 · the FAQ link has its own tag')
  const tags = read('lib/marketing-tags.ts')
  t('MARKETING_TAGS.faqLinks = marketing-faq-links (and so on the /api/revalidate allow-list)', /faqLinks: 'marketing-faq-links'/.test(tags))
  const RP = require('./revalidate-pages.cjs')
  t('revalidate-pages.cjs default = all four tags', JSON.stringify(RP.TAGS) === JSON.stringify(['marketing-countries', 'marketing-plans', 'marketing-faq', 'marketing-faq-links']))
  const pc = code('lib/faq/public-cache.ts')
  t('the links entry is tagged countries + plans + faq-links — NOT marketing-faq', /shared\('faq-links', \[MARKETING_TAGS\.countries, MARKETING_TAGS\.plans, MARKETING_TAGS\.faqLinks\]/.test(pc))
  const pub = code('lib/faq/public.ts')
  const href = pub.slice(pub.indexOf('export async function faqHrefFor'), pub.indexOf('export async function faqCountries'))
  t('faqHrefFor in a marketing render reads the links entry, before (and instead of) the FAQ page', /if \(isMarketingRender\(\)\) \{\s*try \{ return \(await \(await import\('@\/lib\/faq\/public-cache'\)\)\.marketingFaqLinks\(\)\)\.includes\(settings\.countryCode\) \? path : undefined \}/.test(href) && href.indexOf('marketingFaqLinks') < href.indexOf('faqPage('))
  t('… a failed read on a built-ahead page throws (never stored degraded), elsewhere falls back as before', /catch \(e\) \{ if \(isBuiltAheadRender\(\)\) throw e/.test(href) && /return \(await faqPage\(settings\)\) \? path : undefined/.test(href))
  // Which modules can pull FAQ CONTENT into a page: only the FAQ page, the sitemap, llms.txt (shows the FAQ), Admin and the enquiry
  // answer pack. Every other marketing module may only ask faqHrefFor.
  const walk = (d, out = []) => { for (const e of fs.readdirSync(path.join(REPO, d), { withFileTypes: true })) { const p = `${d}/${e.name}`; if (e.isDirectory()) { if (!['node_modules', '.next'].includes(e.name)) walk(p, out) } else if (/\.(ts|tsx)$/.test(e.name)) out.push(p) } return out }
  const srcs = [...walk('app'), ...walk('components'), ...walk('lib')]
  const contentReaders = srcs.filter(f => !f.startsWith('lib/faq/') && /import \{[^}]*\b(faqPage|faqCountries|landingFaq|marketingFaqPage|marketingFaqCountries|marketingFaqRows)\b[^}]*\} from '@\/lib\/faq\/(public|public-cache)'|import\('@\/lib\/faq\/(public|public-cache)'\)\)\.(faqPage|faqCountries|marketingFaqCountries|marketingFaqPage)/.test(read(f)))
  const allowed = ['app/(public)/(site)/faq/page.tsx', 'app/llms.txt/route.ts', 'app/api/admin/faq/route.ts', 'lib/enquiries/answer-pack-server.ts', 'lib/sitemap-hatchgrab.ts']
  t('FAQ content is read only by the FAQ page, the sitemap, llms.txt, Admin › FAQ and the enquiry answer pack', contentReaders.every(f => allowed.includes(f)), contentReaders.filter(f => !allowed.includes(f)))
  t('the sitemap keeps marketing-faq (its FAQ addresses and their lastmod)', /tags: \[MARKETING_TAGS\.countries, MARKETING_TAGS\.plans, MARKETING_TAGS\.faq\], revalidate: SITEMAP_REVALIDATE_SECONDS/.test(read('lib/sitemap-hatchgrab.ts')))
  t('the FAQ page itself still reads the resolved page and the FAQ countries (tag marketing-faq)', /shared\('faq-page', ALL/.test(pc) && /shared\('faq-countries', ALL/.test(pc) && /await faqPage\(visitor\.settings\)/.test(read('app/(public)/(site)/faq/page.tsx')))
  const adm = code('app/api/admin/faq/route.ts')
  t('Admin › FAQ saves: marketing-faq, then the links check after the answer', /revalidateMarketing\(\[MARKETING_TAGS\.faq\], 'admin\/faq'\)\s*keepAlive\(\(\) => refreshFaqLinksIfChanged\('admin\/faq'\), 'faq links'\)/.test(adm))
  t('the FAQ translator sends marketing-faq only', /await revalidatePages\(\['marketing-faq'\], \{ why: 'faq-translate', log \}\)/.test(read('scripts/faq-translate/main.ts')))
  const rv = code('app/api/revalidate/route.ts')
  t('/api/revalidate: marketing-faq without marketing-faq-links → the links check after the answer', /if \(unique\.includes\(MARKETING_TAGS\.faq\) && !unique\.includes\(MARKETING_TAGS\.faqLinks\)\) \{\s*keepAlive\(/.test(rv) && /refreshFaqLinksIfChanged\('api\/revalidate', \{ now \}\)/.test(rv))
  t('the fresh computation reads the FAQ rows from the database, not the entries just marked stale', /const fc = opts\.fresh \? \{ marketingFaqEnglish: \(\) => readFaqEnglish\(\), marketingFaqLocale: \(l: string\) => readFaqTranslations\(true, \[l\]\) \} : shared/.test(pub) && /computeFaqCountries\(\{ fresh: true \}\)/.test(pc))

  // refreshFaqLinksIfChanged itself, against stand-ins for the shared cache and the FAQ computation.
  const kit = require('./_render-kit.cjs')({ cacheTag: 'vercel-usage-2' })
  const MC_STUB = `
export const st = globalThis.__vu2 ??= { tags: {}, cached: {}, refreshed: [], fresh: null, freshArgs: [] }
export function shared(key, tags, read) { st.tags[key] = tags; return async (...a) => { if (key in st.cached) return st.cached[key]; return read(...a) } }
export function revalidateMarketing(tags, why, opts) { st.refreshed.push({ tags: [...tags], why, opts }) }`
  const PUB_STUB = `
export async function computeFaqCountries(o) { const st = globalThis.__vu2; st.freshArgs.push(o); if (st.fresh instanceof Error) throw st.fresh; return st.fresh.map(code => ({ code, locale: 'x', updatedAt: null })) }`
  const PC = await kit.bundle('vu2-pc', "export { marketingFaqLinks, refreshFaqLinksIfChanged } from '@/lib/faq/public-cache'", { stubs: { '@/lib/marketing-cache': MC_STUB, '@/lib/faq/public': PUB_STUB } })
  const st = globalThis.__vu2
  t('the bundled links entry carries countries, plans, faq-links', JSON.stringify(st.tags['faq-links']) === JSON.stringify(['marketing-countries', 'marketing-plans', 'marketing-faq-links']), st.tags['faq-links'])
  st.cached['faq-links'] = ['AU', 'GB', 'IE']; st.fresh = ['IE', 'GB', 'AU']; st.refreshed = []
  t('same countries (any order) → "unchanged", nothing refreshed', await PC.refreshFaqLinksIfChanged('check') === 'unchanged' && st.refreshed.length === 0, st.refreshed)
  t('… computed fresh ({ fresh: true })', st.freshArgs.at(-1) && st.freshArgs.at(-1).fresh === true)
  st.fresh = ['AU', 'GB', 'IE', 'NZ']; st.refreshed = []
  t('a country gained a FAQ → "changed", marketing-faq-links refreshed (only)', await PC.refreshFaqLinksIfChanged('check', { now: true }) === 'changed' && st.refreshed.length === 1 && JSON.stringify(st.refreshed[0].tags) === '["marketing-faq-links"]' && st.refreshed[0].opts.now === true, st.refreshed)
  st.fresh = ['GB']; st.refreshed = []
  t('a country lost its FAQ → "changed", refreshed', await PC.refreshFaqLinksIfChanged('check') === 'changed' && st.refreshed.length === 1)
  st.fresh = new Error('db down'); st.refreshed = []
  const errLog = console.error; console.error = () => {}
  const r = await PC.refreshFaqLinksIfChanged('check'); console.error = errLog
  t('the compare fails → refreshed anyway (never a dead or missing link kept)', r === 'refreshed-after-error' && st.refreshed.length === 1 && st.refreshed[0].tags[0] === 'marketing-faq-links', { r, refreshed: st.refreshed })

  head('3 · the release order')
  const wc = read('scripts/warm-cache.cjs')
  t('warm-cache.cjs help: deploy → migrations with --no-revalidate (refresh printed tags) → warm-up (235 core, --all) → FAQ translator', /2\. Run the post-deploy migrations straight away, each with --no-revalidate/.test(wc) && /4\. node scripts\/warm-cache\.cjs\s+← vercel-usage-1: the 235 CORE pages/.test(wc) && /5\. Then re-enable the FAQ translator/.test(wc) && !/Only when it has finished: run any post-deploy migrations/.test(wc))
  const dm = read('scripts/db-migrate.cjs')
  t('db-migrate.cjs: "revalidate later" says to refresh BEFORE the warm-up', /right after a deploy, refresh them BEFORE the warm-up/.test(dm) && !/after the warm-up run: REVALIDATE_SECRET/.test(dm) && !/revalidate-pages\.cjs after the warm-up\)/.test(dm))
  const man = read('docs/reference-manual.md')
  const s49 = man.slice(man.indexOf('# 49. Deploy posture'), man.indexOf('# 50. The operator manage screen'))
  t('manual # 49: the release rule is DEPLOY, MIGRATE, WARM UP, THEN THE TRANSLATOR', /RELEASE RULE — DEPLOY, MIGRATE \(--no-revalidate\), WARM UP, THEN THE TRANSLATOR/.test(s49))
  t('manual # 49: 235 core pages and --all; the old "~2,200 pages" line is struck', /235/.test(s49) && /--all/.test(s49) && !/\n2\. \*\*Straight after the deployment is Ready, warm the cache gradually:\*\* `node scripts\/warm-cache\.cjs` — every public address/.test(s49))
}

async function capture(dir) {
  fs.mkdirSync(dir, { recursive: true })
  for (const p of PAGES) {
    const res = await fetch(BASE + p, { redirect: 'manual', headers: { 'user-agent': 'vercel-usage-2-check' }, signal: AbortSignal.timeout(180000) })
    const body = await res.text()
    const keep = ['content-type', 'cache-control', 'x-robots-tag', 'location', 'link']
    const hd = Object.fromEntries(keep.map(k => [k, res.headers.get(k)]).filter(([, v]) => v !== null))
    fs.writeFileSync(path.join(dir, encodeURIComponent(p) + '.json'), JSON.stringify({ path: p, status: res.status, head: hd, body }))
    console.log(`  ${res.status} ${String(Buffer.byteLength(body)).padStart(7)}  ${p}`)
  }
}

// Dev noise between any two renders (vercel-usage-1): nonces, self.__next_r, attribute order on the first render after a compile, <link>
// order; <script> left out of the visible document (the dev RSC stream's debug records reorder).
const sortAttrs = s => s.replace(/<([a-zA-Z][\w-]*)((?:\s+[\w:-]+(?:="[^"]*")?)+)\s*(\/?)>/g, (m, tag, attrs, slash) => `<${tag} ${(attrs.match(/[\w:-]+(?:="[^"]*")?/g) || []).sort().join(' ')}${slash}>`)
const norm = s => sortAttrs(s.replace(/self\.__next_r="[^"]*"/g, 'self.__next_r=""')).replace(/nonce="[^"]*"/g, 'nonce=""')
const visible = body => { const n = norm(body).replace(/<script\b[\s\S]*?<\/script>/g, ''); const links = (n.match(/<link\b[^>]*>/g) || []).sort(); return links.join('\n') + '\n' + n.replace(/<link\b[^>]*>/g, '') }
const FLAG_IMG = /<img\b[^>]*\bclass="cc-flag"[^>]*>/g
const svgOf = src => {
  if (src.startsWith('data:image/svg+xml')) return decodeURIComponent(src.slice(src.indexOf(',') + 1))
  const m = /^\/flags\/3x2\/([A-Z]{2})\.svg$/.exec(src)
  return m ? fs.readFileSync(path.join(REPO, 'public/flags/3x2', `${m[1]}.svg`), 'utf8') : null
}
const decodeAttr = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

function compare(a, b) {
  console.log(`\n${'page'.padEnd(26)} ${'before'.padStart(9)} ${'after'.padStart(9)}  saved`)
  let totA = 0, totB = 0
  for (const p of PAGES) {
    const f = encodeURIComponent(p) + '.json'
    const A = JSON.parse(fs.readFileSync(path.join(a, f), 'utf8')), B = JSON.parse(fs.readFileSync(path.join(b, f), 'utf8'))
    const la = Buffer.byteLength(A.body), lb = Buffer.byteLength(B.body); totA += la; totB += lb
    console.log(`${p.padEnd(26)} ${String(la).padStart(9)} ${String(lb).padStart(9)}  ${la - lb > 0 ? `${((la - lb) / 1024).toFixed(0)} KB (${(100 * (la - lb) / la).toFixed(0)}%)` : '—'}`)
    // the flags, place by place: the same SVG
    const fa = A.body.match(FLAG_IMG) || [], fb = B.body.match(FLAG_IMG) || []
    const srcOf = tag => decodeAttr((/\bsrc="([^"]*)"/.exec(tag) || [])[1] || '')
    const flagsSame = fa.length === fb.length && fa.every((tag, i) => { const x = svgOf(srcOf(tag)), y = svgOf(srcOf(fb[i])); return x !== null && x === y })
    const lazyAll = fb.every(tag => /\bloading="lazy"/.test(tag))
    // everything else: identical once each flag tag is set aside
    const strip = s => s.replace(FLAG_IMG, '<img class="cc-flag"/>')
    const sameStatus = A.status === B.status
    const sameHead = JSON.stringify(A.head) === JSON.stringify(B.head)
    const isDoc = !(p.startsWith('/api/') || /\.(txt|xml)$/.test(p))
    const na = isDoc ? visible(strip(A.body)) : norm(A.body), nb = isDoc ? visible(strip(B.body)) : norm(B.body)
    let at = -1
    if (na !== nb) { at = 0; while (at < na.length && na[at] === nb[at]) at++ }
    const canon = s => [...s.matchAll(/<link[^>]+rel="(?:canonical|alternate)"[^>]*>/g)].map(m => m[0]).join('\n')
    t(`${p}: ${fa.length ? `${fa.length} flags — the same SVG at each place, all lazy; ` : ''}status ${A.status}, headers, canonical/hreflang and everything else identical`,
      sameStatus && sameHead && canon(A.body) === canon(B.body) && na === nb && flagsSame && lazyAll,
      { flags: [fa.length, fb.length, flagsSame, lazyAll], status: [A.status, B.status], head: sameHead, at, a: at >= 0 ? na.slice(Math.max(0, at - 100), at + 150) : '', b: at >= 0 ? nb.slice(Math.max(0, at - 100), at + 150) : '' })
  }
  console.log(`${'all 10'.padEnd(26)} ${String(totA).padStart(9)} ${String(totB).padStart(9)}  ${((totA - totB) / 1024).toFixed(0)} KB (${(100 * (totA - totB) / totA).toFixed(0)}%)`)
}

;(async () => {
  const args = process.argv.slice(2)
  if (args[0] === '--capture') { await capture(args[1]); return }
  if (args[0] === '--compare') compare(args[1], args[2])
  else await sourceChecks()
  console.log(`\nvercel-usage-2: ${pass} passed, ${fail} failed`)
  process.exitCode = fail ? 1 : 0
})().catch(e => { console.error(e); process.exit(1) })
