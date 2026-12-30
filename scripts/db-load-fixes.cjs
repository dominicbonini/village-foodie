#!/usr/bin/env node
// scripts/db-load-fixes.cjs — db-load-fixes (24 December 2026, docs/db-load-fixes-report.md): the 23 Dec outage fixes #1, #2, #4, #5.
//   node scripts/db-load-fixes.cjs        (NO NETWORK beyond 127.0.0.1, NO DATABASE, NO .env FILE)
// Proves, in order:
//   1 · fix #5 — coalesced(): identical concurrent misses share ONE in-flight read; different arguments do not; a settled or failed read
//       is forgotten (the next call reads again); results and errors pass through unchanged; shared() wraps the READ, not the cache call;
//   2 · fix #2 — faqRowLocales(locale) is exactly the set shownRow consults: for every locale, with every locale's rows present (fresh,
//       stale, failed, missing — random), shownRow over ONLY faqRowLocales' rows answers exactly as over all rows; readFaqTranslations
//       asks the table for those locales only ([] = no query), readPublished = English + those translations; the shared cache keeps
//       the English once and one entry per translation locale, and computeFaqCountries reads each piece once;
//   3 · fix #1 — refreshProfile: 'max' (stale-while-revalidate) by default, { expire: 0 } only for an explicit now === true;
//       /api/revalidate: default call → revalidateTag(tag, 'max') for every tag, mode "stale-while-revalidate"; {"now": true} →
//       { expire: 0 }; scripts/revalidate-pages.cjs sends {tags} by default and {tags, now: true} only with now / --now;
//   4 · db-migrate --no-revalidate prints "revalidate later: <tags>" and asks nothing; without it, it calls revalidatePages;
//   5 · fix #4 — warm-cache: GET only, the sitemap's own public addresses on --base only, never /api, /trucks, /o/, order, checkout,
//       dashboard …; the rate, concurrency (1 or 2), limit and error stop; no retries (each address requested once).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const http = require('http')
const kit = require('./_render-kit.cjs')({ cacheTag: 'db-load-fixes' })
const { REPO } = kit

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 600) : JSON.stringify(detail).slice(0, 600)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const code = f => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const tick = () => new Promise(r => setImmediate(r))

// next/cache and react stand-ins that record what is asked of them.
const NEXT_CACHE = `
export const calls = globalThis.__dlfCalls ??= { revalidateTag: [], unstable_cache: [] }
export function revalidateTag(tag, profile) { calls.revalidateTag.push([tag, profile]) }
export function unstable_cache(fn, keyParts, opts) { calls.unstable_cache.push({ keyParts, opts }); return fn }`
const NEXT_SERVER = `
export class NextResponse { static json(body, init) { return { status: (init && init.status) || 200, body } } }
export class NextRequest {}
export function after(task) { (globalThis.__dlfAfter ??= []).push(task) }   // vercel-usage-2: the revalidate route now schedules the FAQ-links check after its answer`
const STUBS = { 'next/cache': NEXT_CACHE, 'next/server': NEXT_SERVER }

;(async () => {
  const calls = globalThis.__dlfCalls = { revalidateTag: [], unstable_cache: [] }

  head('1 · fix #5: identical concurrent misses share one in-flight read (lib/marketing-cache.ts coalesced)')
  const MC = await kit.bundle('dlf-mc', "export * from '@/lib/marketing-cache'", { stubs: STUBS })
  {
    let reads = 0
    const gates = []
    const slow = async (a, b) => { reads++; await new Promise(r => gates.push(r)); return { a, b, n: reads } }
    const f = MC.coalesced('k', slow)
    const p1 = f('GB', 'en-GB'), p2 = f('GB', 'en-GB'), p3 = f('FR', 'fr-FR')
    await tick()
    t('three concurrent calls, two distinct argument lists → two reads (not three)', reads === 2, reads)
    t('the two identical calls get THE SAME promise', p1 === p2)
    gates.forEach(g => g()); const [r1, r2, r3] = await Promise.all([p1, p2, p3])
    t('the shared result is the read\'s own result, unchanged', r1 === r2 && r1.a === 'GB' && r3.a === 'FR', [r1, r3])
    const p4 = f('GB', 'en-GB'); await tick()
    t('once settled it is forgotten: the next call reads again (no caching of its own — the data cache does that)', reads === 3, reads)
    gates.forEach(g => g()); await p4
    let n = 0
    const bad = MC.coalesced('bad', async () => { n++; await tick(); throw new Error('db down') })
    const e1 = bad().catch(e => e.message), e2 = bad().catch(e => e.message)
    t('a failure reaches every waiter unchanged, from ONE read', (await e1) === 'db down' && (await e2) === 'db down' && n === 1, { n })
    await bad().catch(() => {})
    t('a failed read is forgotten too (the next call reads again)', n === 2, n)
    const other = MC.coalesced('other', async () => 'x')
    const a = MC.coalesced('k2', async () => { await tick(); return 1 }), b = MC.coalesced('k3', async () => { await tick(); return 2 })
    t('different keys never share, even with the same arguments', (await Promise.all([a(), b()])).join() === '1,2' && (await other()) === 'x')
    const src = code('lib/marketing-cache.ts')
    t('shared() wraps the READ in coalesced, inside unstable_cache (so the page still collects the tags on every call)',
      /cache\(unstable_cache\(coalesced\(key, read\), \['perf-1', key, DEPLOYMENT_KEY\], \{ tags, revalidate: MARKETING_REVALIDATE \}\)\)/.test(src), src.match(/export function shared[\s\S]{0,300}/)?.[0])
  }

  head('2 · fix #2: the FAQ reads one locale (lib/faq/public.ts, lib/faq/public-cache.ts)')
  {
    const LOC = await kit.bundle('dlf-loc', "export * from '@/lib/i18n/locales'")
    const TR = await kit.bundle('dlf-tr', "export { shownRow } from '@/lib/faq/translation'")
    const pub = code('lib/faq/public.ts')
    t('faqRowLocales(locale) is overrideChain(locale) — the chain shownRow walks', /export const faqRowLocales = \(locale: string\): string\[\] => \[\.\.\.overrideChain\(locale as AppLocale\)\]/.test(pub))
    t('shownRow still walks overrideChain and nothing else (if it ever looks further, faqRowLocales must change with it)',
      /const chain = \[\.\.\.overrideChain\(locale as AppLocale\)\]\.reverse\(\)/.test(code('lib/faq/translation.ts')))
    const faqRowLocales = l => [...LOC.overrideChain(l)]
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    const HASH = 'h-now'
    let cases = 0, bad = []
    for (let round = 0; round < 40; round++) {
      const rows = []
      for (const l of LOC.LOCALES) {
        const r = rnd()
        if (r < 0.25) continue                              // no row in this locale
        rows.push({ itemId: 'i', sectionId: null, locale: l, question: `q-${l}`, answer: `a-${l}`, answerSinglePlan: null, title: null,
          sourceHash: r < 0.4 ? 'h-old' : HASH, model: null, translatedAt: '2026-12-01T00:00:00Z', status: r < 0.5 ? 'failed' : 'ok', reason: null })
      }
      for (const l of [...LOC.LOCALES, 'fr-NC', 'xx-YY']) {   // and two tags no locale list holds
        const keep = new Set(faqRowLocales(l))
        const all = TR.shownRow(l, rows, HASH), only = TR.shownRow(l, rows.filter(r => keep.has(r.locale)), HASH)
        cases++
        const k = x => (x === null ? 'null' : x === 'english' ? 'english' : x.locale)
        if (k(all) !== k(only)) bad.push({ l, all: k(all), only: k(only) })
      }
    }
    t(`shownRow over ONLY faqRowLocales' rows = shownRow over every locale's rows — ${cases} cases (${LOC.LOCALES.length} locales + 2 unknown tags × 40 random tables of fresh, stale, failed and missing rows)`, bad.length === 0, bad.slice(0, 5))
    t('en-GB reads no translations; fr-FR (France, New Caledonia) reads fr-FR; fr-SN reads fr-FR + fr-SN; de-CH reads de-DE + de-CH; en-CA reads en-US + en-CA',
      faqRowLocales('en-GB').length === 0 && faqRowLocales('fr-FR').join() === 'fr-FR' && faqRowLocales('fr-SN').join() === 'fr-FR,fr-SN' && faqRowLocales('de-CH').join() === 'de-DE,de-CH' && faqRowLocales('en-CA').join() === 'en-US,en-CA',
      { gb: faqRowLocales('en-GB'), sn: faqRowLocales('fr-SN'), ch: faqRowLocales('de-CH'), ca: faqRowLocales('en-CA') })

    // readFaqTranslations / readPublished against a recording database.
    const asked = []
    globalThis.__harnessDb = {
      from(table) {
        const q = { table, filters: [] }; asked.push(q)
        const rows = table === 'faq_sections' ? [{ id: 's1', position: 1, title_en: 'Pricing' }]
          : table === 'faq_items' ? [{ id: 'i1', section_id: 's1', position: 1, question_en: 'Q', answer_en: 'A', answer_single_plan_en: null, show_in: 'all', status: 'published', published_at: null }]
          : [{ item_id: 'i1', section_id: null, locale: 'fr-FR', question: 'Qfr', answer: 'Afr', answer_single_plan: null, title: null, source_hash: 'x', status: 'ok', translated_at: 't' },
             { item_id: 'i1', section_id: null, locale: 'de-DE', question: 'Qde', answer: 'Ade', answer_single_plan: null, title: null, source_hash: 'x', status: 'ok', translated_at: 't' }]
        const c = {
          select(cols) { q.cols = cols; return c }, eq(k, v) { q.filters.push(['eq', k, v]); return c },
          in(k, vs) { q.filters.push(['in', k, vs]); return c },
          then(res, rej) { const ins = q.filters.find(f => f[0] === 'in'); return Promise.resolve({ data: ins ? rows.filter(r => ins[2].includes(r[ins[1]])) : rows, error: null }).then(res, rej) },
        }
        return c
      },
    }
    const PUB = await kit.bundle('dlf-pub', "export { readPublished, readFaqTranslations, readFaqEnglish, faqRowLocales } from '@/lib/faq/public'",
      { stubs: STUBS })
    asked.length = 0
    const fr = await PUB.readPublished(true, PUB.faqRowLocales('fr-FR'))
    const trq = asked.filter(q => q.table === 'faq_translations')
    t('readPublished for fr-FR asks faq_translations for locale IN (fr-FR) only, once', trq.length === 1 && JSON.stringify(trq[0].filters) === JSON.stringify([['in', 'locale', ['fr-FR']]]), trq)
    t('… and gets back only fr-FR rows, with the English sections and questions', fr.translations.length === 1 && fr.translations[0].locale === 'fr-FR' && fr.sections.length === 1 && fr.items.length === 1, fr)
    t('… in the same shape as before (translations, sections, items)', JSON.stringify(Object.keys(fr)) === JSON.stringify(['translations', 'sections', 'items']), Object.keys(fr))
    asked.length = 0
    const gb = await PUB.readPublished(true, PUB.faqRowLocales('en-GB'))
    t('readPublished for en-GB sends NO translations query at all', !asked.some(q => q.table === 'faq_translations') && gb.translations.length === 0, asked.map(q => q.table))
    asked.length = 0
    await PUB.readFaqTranslations(true, undefined)
    t('readFaqTranslations(undefined) still reads every locale (no caller passes it)', asked.length === 1 && asked[0].filters.length === 0)
    t('no caller reads every locale any more (readPublished/readFaqTranslations always get a locale list)',
      !/readPublished\((true|false)\)/.test(pub + code('lib/faq/public-cache.ts')) && !/readFaqTranslations\((true|false)\)/.test(pub + code('lib/faq/public-cache.ts')))

    // Strictness (perf-1's rule, unchanged): the shared cache's reads THROW on a failed read, so a failure is never kept.
    const failing = which => ({ from(table) { const c = { select() { return c }, eq() { return c }, in() { return c },
      then(res, rej) { return Promise.resolve(table === which ? { data: null, error: { message: `${table} unreadable` } } : { data: [], error: null }).then(res, rej) } }; return c } })
    globalThis.__harnessDb = failing('faq_translations')
    const strictErr = await PUB.readFaqTranslations(true, ['fr-FR']).then(() => null, e => e.message)
    const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.join(' '))
    const loose = await PUB.readFaqTranslations(false, ['fr-FR']).finally(() => { console.error = ce })
    t('strict (the shared cache): an unreadable translations table THROWS — never kept', strictErr === 'translations: faq_translations unreadable', strictErr)
    t('not strict (the plain path): it is logged and reads empty, exactly as before (faq-2)', Array.isArray(loose) && loose.length === 0 && errs.some(e => /could not read the translations/.test(e)), errs)
    globalThis.__harnessDb = failing('faq_sections')
    t('an unreadable sections or questions table THROWS on both paths (as before)', (await PUB.readFaqEnglish().then(() => null, e => e.message)) === 'sections: faq_sections unreadable')
    globalThis.__harnessDb = failing('faq_items')
    t('… questions too', (await PUB.readPublished(false, ['fr-FR']).then(() => null, e => e.message)) === 'questions: faq_items unreadable')
    t('the shared cache reads the translations strictly (readFaqTranslations(true, [locale]))', /readFaqTranslations\(true, \[locale\]\)/.test(code('lib/faq/public-cache.ts')))
    const pc = code('lib/faq/public-cache.ts')
    t('the shared cache: ONE English entry (faq-english) and ONE entry per translation locale (faq-translations-of-locale, the locale in its arguments)',
      /shared\('faq-english', \[MARKETING_TAGS\.faq\]/.test(pc) && /shared\('faq-translations-of-locale', \[MARKETING_TAGS\.faq\], async \(locale: string\) =>/.test(pc) && /readFaqTranslations\(true, \[locale\]\)/.test(pc))
    t('the old every-locale entry (faq-rows) is gone', !/shared\('faq-rows'/.test(pc))
    t('a page composes its rows from the English + its chain\'s locales (marketingFaqRows(locale))', /faqRowLocales\(locale\)\.map\(l => marketingFaqLocale\(l\)\)/.test(pc))
    t('computeFaqCountries / computeFaqPage read each piece ONCE per computation (one English promise, one promise per translation locale)',
      /english \?\?= fc\.marketingFaqEnglish\(\)/.test(pub) && /perLocale\.get\(l\)/.test(pub) && /p = fc\.marketingFaqLocale\(l\); perLocale\.set\(l, p\)/.test(pub))
    t('computeFaqCountries fetches a few page locales at a time (4), never all at once', /for \(let i = 0; i < locales\.length; i \+= 4\)/.test(pub))
    t('the in-memory (non-marketing) cache is per locale too', /const rowsCache = new Map<string, \{ at: number; value: Published \}>\(\)/.test(pub) && /readPublished\(false, faqRowLocales\(locale\)\)/.test(pub))
  }

  head('3 · fix #1: stale-while-revalidate by default; immediate only when asked (refreshProfile, /api/revalidate, revalidate-pages)')
  {
    t("refreshProfile(): 'max' (stale-while-revalidate) by default", MC.refreshProfile(undefined) === 'max' && MC.refreshProfile(false) === 'max')
    t('refreshProfile(true): { expire: 0 } (the old immediate expiry) — only for an explicit true', JSON.stringify(MC.refreshProfile(true)) === '{"expire":0}' && MC.refreshProfile('true') === 'max')
    calls.revalidateTag.length = 0
    MC.revalidateMarketing(['marketing-plans'], 'harness')
    t("revalidateMarketing(tags, why) — the app's admin writers' call — refreshes stale-while-revalidate", JSON.stringify(calls.revalidateTag) === '[["marketing-plans","max"]]', calls.revalidateTag)
    calls.revalidateTag.length = 0
    MC.revalidateMarketing(['marketing-plans'], 'harness', { now: true })
    t('revalidateMarketing(…, { now: true }) expires at once', JSON.stringify(calls.revalidateTag) === '[["marketing-plans",{"expire":0}]]', calls.revalidateTag)
    t('no { expire: 0 } is written into lib/marketing-cache.ts except inside refreshProfile', (code('lib/marketing-cache.ts').match(/expire: 0/g) || []).length === 2, code('lib/marketing-cache.ts').match(/.*expire: 0.*/g))

    process.env.REVALIDATE_SECRET = 'harness-only-not-a-real-secret'
    const RT = await kit.bundle('dlf-route', "export { POST } from '@/app/api/revalidate/route'", { stubs: STUBS })
    const req = (body, secret = process.env.REVALIDATE_SECRET) => ({ headers: { get: k => (k === 'x-revalidate-secret' ? secret : null) }, json: async () => body })
    const quiet = async f => { const l = console.log; const out = []; console.log = (...a) => out.push(a.join(' ')); try { return [await f(), out] } finally { console.log = l } }
    calls.revalidateTag.length = 0
    const [r1, log1] = await quiet(() => RT.POST(req({ tags: ['marketing-faq', 'marketing-plans', 'comparison-GB'] })))
    console.log(`      POST /api/revalidate {"tags":["marketing-faq","marketing-plans","comparison-GB"]} → ${r1.status} ${JSON.stringify(r1.body)}`)
    console.log(`      revalidateTag calls: ${JSON.stringify(calls.revalidateTag)} · log: ${log1.join(' | ')}`)
    t("/api/revalidate by default: revalidateTag(tag, 'max') for every tag (comparison tags too), answer mode \"stale-while-revalidate\"",
      r1.status === 200 && r1.body.mode === 'stale-while-revalidate' && calls.revalidateTag.length === 3 && calls.revalidateTag.every(([, p]) => p === 'max'), { r1, calls: calls.revalidateTag })
    calls.revalidateTag.length = 0
    const [r2, log2] = await quiet(() => RT.POST(req({ tags: ['marketing-faq'], now: true })))
    console.log(`      POST /api/revalidate {"tags":["marketing-faq"],"now":true} → ${r2.status} ${JSON.stringify(r2.body)} · revalidateTag calls: ${JSON.stringify(calls.revalidateTag)} · log: ${log2.join(' | ')}`)
    t('/api/revalidate with "now": true expires at once ({ expire: 0 }), mode "now"', r2.status === 200 && r2.body.mode === 'now' && JSON.stringify(calls.revalidateTag) === '[["marketing-faq",{"expire":0}]]', { r2, calls: calls.revalidateTag })
    calls.revalidateTag.length = 0
    const [r3] = await quiet(() => RT.POST(req({ tags: ['marketing-faq'], now: 'yes' })))
    t('"now" must be exactly true — anything else is stale-while-revalidate', r3.body.mode === 'stale-while-revalidate' && calls.revalidateTag.every(([, p]) => p === 'max'))
    calls.revalidateTag.length = 0
    const [r4] = await quiet(() => RT.POST(req({ tags: ['marketing-faq'] }, 'wrong')))
    const [r5] = await quiet(() => RT.POST(req({ tags: ['orders'] })))
    t('unchanged: a wrong secret → 401, an unknown tag → 400, and nothing refreshed', r4.status === 401 && r5.status === 400 && calls.revalidateTag.length === 0, { r4: r4.status, r5: r5.status })

    // scripts/revalidate-pages.cjs against a stand-in site on 127.0.0.1.
    const bodies = []
    const server = http.createServer((q, s) => { let b = ''; q.on('data', d => (b += d)); q.on('end', () => { bodies.push({ method: q.method, url: q.url, body: b, secretSent: q.headers['x-revalidate-secret'] === process.env.REVALIDATE_SECRET }); s.writeHead(200, { 'content-type': 'application/json' }); s.end('{}') }) })
    await new Promise(r => server.listen(0, '127.0.0.1', r))
    process.env.REVALIDATE_BASE_URL = `http://127.0.0.1:${server.address().port}`
    const RP = require('./revalidate-pages.cjs')
    const lines = []
    await RP.revalidatePages(undefined, { why: 'harness', log: m => lines.push(m) })
    await RP.revalidatePages(['marketing-faq'], { why: 'harness', log: m => lines.push(m), now: true })
    console.log(`      revalidate-pages bodies: ${bodies.map(b => b.body).join('  ·  ')}`)
    console.log(`      revalidate-pages log: ${lines.join('  ·  ')}`)
    t('revalidate-pages.cjs sends {"tags":[…]} by default — no "now" (the site refreshes stale-while-revalidate)', bodies[0] && bodies[0].method === 'POST' && bodies[0].url === '/api/revalidate' && bodies[0].body === JSON.stringify({ tags: RP.TAGS }) && bodies[0].secretSent, bodies[0])
    t('revalidate-pages.cjs sends "now": true only when asked (now / --now)', bodies[1] && bodies[1].body === '{"tags":["marketing-faq"],"now":true}', bodies[1])
    t('… and says which it asked for', /stale-while-revalidate/.test(lines[0] || '') && /NOW \(expired at once: --now\)/.test(lines[1] || ''), lines)
    t('the command line takes --now (off by default) and never sends "--now" as a tag', /const now = argv\.includes\('--now'\)/.test(read('scripts/revalidate-pages.cjs')) && /argv\.filter\(a => !a\.startsWith\('--'\)\)/.test(read('scripts/revalidate-pages.cjs')))

    head('4 · db-migrate --no-revalidate prints the tags instead of refreshing')
    const DM = require('./db-migrate.cjs')
    const out = []; let asked = 0
    const r = await DM.refreshAfterApply('supabase/migrations/x.sql', { noRevalidate: true, log: m => out.push(m), revalidate: async () => { asked++; return true } })
    console.log(`      db-migrate: ${out.join(' | ')}`)
    t('--no-revalidate: prints "revalidate later: marketing-countries, marketing-plans, marketing-faq" and asks the site nothing', r === false && asked === 0 && out.length === 1 && out[0].startsWith('revalidate later: marketing-countries, marketing-plans, marketing-faq'), out)
    const out2 = []
    const r2b = await DM.refreshAfterApply('supabase/migrations/x.sql', { log: m => out2.push(m), revalidate: async (tags, o) => { asked++; out2.push(`asked: ${tags === undefined ? 'every tag' : tags} (${o.why})`); return true } })
    t('without it: revalidatePages is called (every tag, why = the migration) — stale-while-revalidate, the default', r2b === true && asked === 1 && /asked: every tag \(migration supabase\/migrations\/x\.sql\)/.test(out2.join()), out2)
    const out3 = []
    const r3b = await DM.refreshAfterApply('x.sql', { log: m => out3.push(m), revalidate: async () => { throw new Error('boom') } })
    t('a failed refresh never fails the migration run (a WARNING line, false)', r3b === false && /WARNING/.test(out3.join()), out3)
    const dm = read('scripts/db-migrate.cjs')
    t('main() reads the flag and passes it on', /const noRevalidate = args\.includes\('--no-revalidate'\)/.test(dm) && /await refreshAfterApply\(rel, \{ noRevalidate \}\)/.test(dm))
    server.close()
  }

  head('5 · fix #4: scripts/warm-cache.cjs — public pages only, steady rate, no retries, stops on errors')
  {
    const W = require('./warm-cache.cjs')
    const base = 'https://www.hatchgrab.com'
    t('defaults: production base, 5 a second, one at a time, stop after 10 errors', (() => { const o = W.parseArgs([]); return o.base === base && o.rate === 5 && o.concurrency === 1 && o.maxErrors === 10 && o.sitemap === `${base}/sitemap.xml` && !o.dryRun })())
    t('--limit 20 and --limit=20 both work', W.parseArgs(['--limit', '20']).limit === 20 && W.parseArgs(['--limit=20']).limit === 20)
    const throws = a => { try { W.parseArgs(a); return false } catch { return true } }
    t('refused: concurrency 3, a rate over 10/s, an unknown option, a base with a path', throws(['--concurrency=3']) && throws(['--rate=50']) && throws(['--retries=3']) && throws(['--base=https://www.hatchgrab.com/x']))
    const privateOnes = ['/api/revalidate', '/trucks/test-kitchen', '/trucks/test-kitchen/order', '/o/abc', '/uk/order', '/checkout', '/dashboard', '/manage/menu', '/admin', '/login', '/auth/callback', '/embed/x', '/demo/abc', '/uk/faq?x=1']
    const refusedAll = privateOnes.every(p => W.refuse(base + p, base) !== null)
    t('refused: /api, /trucks (every truck\'s ordering), /o/, order, checkout, dashboard, manage, admin, login, auth, embed, demo, any query', refusedAll, privateOnes.filter(p => W.refuse(base + p, base) === null))
    t('refused: another origin (e.g. Village Foodie, or http://)', W.refuse('https://www.villagefoodie.co.uk/uk', base) !== null && W.refuse('http://www.hatchgrab.com/uk', base) !== null)
    const publicOnes = ['/uk', '/uk/faq', '/fr/features', '/uk/food-truck-pre-order-system', '/uk/food-truck-online-ordering', '/uk/guides/food-truck-pre-orders', '/uk/terms', '/de/tse-kasse-foodtruck', '/fr/comparatif/logiciel-de-commande-food-truck', '/contact']
    t('allowed: the marketing pages (country pages, FAQ, features, solutions, guide, legal, comparison, contact)', publicOnes.every(p => W.refuse(base + p, base) === null), publicOnes.filter(p => W.refuse(base + p, base) !== null))
    const xml = `<urlset><url><loc>${base}/uk</loc></url><url><loc>${base}/uk/faq</loc></url><url><loc>${base}/api/x</loc></url><url><loc>${base}/uk</loc></url></urlset>`
    const p = W.plan([...new Set(W.locs(xml))], { base, rebase: false, limit: Infinity })
    t('plan: the sitemap\'s addresses, de-duplicated, minus the refused ones', JSON.stringify(p.urls) === JSON.stringify([`${base}/uk`, `${base}/uk/faq`]) && p.refused.length === 1, p)
    const src = read('scripts/warm-cache.cjs')
    t('every request is a GET (no POST/PUT/DELETE anywhere in the script)', !/method: '(POST|PUT|PATCH|DELETE)'/.test(src) && (src.match(/method: 'GET'/g) || []).length === 2)

    // A stand-in site on 127.0.0.1: the rate, the concurrency, no retries, the error stop.
    const hits = []; let inFlight = 0, maxInFlight = 0
    const site = http.createServer((q, s) => {
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight); hits.push({ t: Date.now(), url: q.url, method: q.method })
      setTimeout(() => { inFlight--; const fail = q.url.startsWith('/fail'); s.writeHead(fail ? 503 : 200); s.end('ok') }, 30)
    })
    await new Promise(r => site.listen(0, '127.0.0.1', r))
    const local = `http://127.0.0.1:${site.address().port}`
    const urls = Array.from({ length: 10 }, (_, i) => `${local}/p${i}`)
    const logs = []
    const r1 = await W.warm(urls, { rate: 10, concurrency: 1, maxErrors: 3, timeout: 5000 }, m => logs.push(m))
    const gaps = hits.slice(1).map((h, i) => h.t - hits[i].t)
    t('10 pages at 10/s, one at a time: each requested once, ~100 ms apart, never two at once', r1.done === 10 && r1.ok === 10 && hits.length === 10 && maxInFlight === 1 && Math.min(...gaps) >= 85, { gaps, maxInFlight })
    t('a progress line is printed', logs.some(l => /^\[10\/10\] ok 10 · errors 0\/3/.test(l)), logs)
    hits.length = 0; maxInFlight = 0
    await W.warm(urls.slice(0, 6), { rate: 10, concurrency: 2, maxErrors: 3, timeout: 5000 }, () => {})
    t('concurrency 2: never more than two in flight', maxInFlight <= 2 && hits.length === 6, maxInFlight)
    hits.length = 0
    const failing = Array.from({ length: 12 }, (_, i) => `${local}/fail${i}`)
    const r2 = await W.warm(failing, { rate: 10, concurrency: 1, maxErrors: 3, timeout: 5000 }, () => {})
    t('it stops on its own once errors pass --max-errors (3): 4 requested of 12, no retries', r2.stopped && r2.errors === 4 && hits.length === 4 && new Set(hits.map(h => h.url)).size === 4, { r2, hits: hits.length })
    t('every request was a GET', hits.every(h => h.method === 'GET'))
    site.close()
  }

  console.log(`\n${fail === 0 ? '✅' : '🔴'} db-load-fixes: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
