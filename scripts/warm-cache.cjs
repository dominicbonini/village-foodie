#!/usr/bin/env node
// scripts/warm-cache.cjs — db-load-fixes (24 December 2026, docs/db-load-fixes-report.md — fix #4 of the 23 Dec outage report §5)
//
// GRADUAL WARM-UP AFTER A DEPLOY. Every deploy starts the marketing pages' data cache cold (lib/marketing-cache.ts: the deployment id
// is in every key). Left alone, the first visitors and crawlers fill it all at once: on 23 Dec 2026 that, plus a wholesale expiry,
// stalled the production database (Supabase Micro). This script fills it ON PURPOSE and SLOWLY: it reads the production sitemap and
// GETs each public page once, at a steady rate (default 5 a second), one request at a time (or 2 at most), so the database sees a
// gentle, even trickle instead of a stampede.
//
// 🔴 PUBLIC PAGES ONLY. It requests only the sitemap's own addresses, only on the --base origin, only with GET, and it refuses any
//    address that is not a public marketing page — /api, /trucks (every truck's ordering page and endpoint), /o/, order, checkout,
//    pay, dashboard, manage, admin, login, auth, account, embed, demo — even if the sitemap ever listed one. Never an order flow.
// 🔴 NO RETRIES. A failed page is counted and left; the next visitor renders it as normal. Retrying would add load at the moment the
//    database is already struggling.
// 🔴 IT STOPS ON ITS OWN when the errors (5xx, 429, timeouts, network failures) pass --max-errors — a struggling database shows up as
//    exactly those, and the warm-up must never be what pushes it over.
//
// HOW TO RUN IT, RIGHT AFTER A DEPLOY (reference manual # 49, the release rule — vercel-usage-2, 30 December 2026: MIGRATIONS FIRST):
//   1. Deploy at a quiet hour. Wait until Vercel shows the deployment Ready.
//   2. Run the post-deploy migrations straight away, each with --no-revalidate (npx -y -p pg@8.13.1 node scripts/db-migrate.cjs <file>
//      --no-revalidate): almost nothing is cached yet, so there is nothing to refresh. If any printed "revalidate later: <tags>", refresh
//      those tags once now (REVALIDATE_SECRET=… node scripts/revalidate-pages.cjs <tags>) — only the few pages opened since Ready.
//   3. node scripts/warm-cache.cjs --dry-run --limit 20      ← optional: shows what it will fetch (reads the sitemap only)
//   4. node scripts/warm-cache.cjs                           ← vercel-usage-1: the 235 CORE pages (≈ 1 minute at 5 a second)
//      node scripts/warm-cache.cjs --all                     ← the old run: every sitemap address (~2,400 ≈ 8 minutes)
//      It warms the pages with the migrated data, so nothing it writes is re-staled afterwards (the old order — warm up, then migrate —
//      threw the warm-up away: each migration's refresh re-staled every page it had just written).
//   5. Then re-enable the FAQ translator (GitHub Actions › faq-translate) if it was disabled.
//   If it stops on errors: check Supabase (Reports › Database, Logs), wait, then run it again — the pages it already warmed are hits.
//
// OPTIONS
//   --base=<origin>       the site to warm (default https://www.hatchgrab.com)
//   --sitemap=<url|file>  where the address list comes from (default <base>/sitemap.xml; a sitemap index is followed one level)
//   --rate=<n>            requests started per second, 0.2–10 (default 5)
//   --concurrency=<1|2>   requests in flight at once (default 1)
//   --limit=<n>           only the first n addresses
//   --max-errors=<n>      stop once more than n requests have failed (default 10)
//   --timeout=<ms>        per request (default 30000)
//   --rebase              rewrite the sitemap's origin to --base (to try it against a local dev server)
//   --dry-run             read the sitemap and list the addresses it WOULD fetch; requests no page
//   --all                 every sitemap address, as before vercel-usage-1 (default: the core pages only — see CORE below)
//
// vercel-usage-1 (30 December 2026, docs/vercel-usage-1-report.md): THE CORE PAGES BY DEFAULT. Every warmed page is a full render and an
// ISR write (a marketing page is ~730 KB of HTML + ~350 KB of RSC ≈ 135 write units of 8 KB), so warming all ~2,400 sitemap addresses
// cost ~250k–320k ISR write units a deploy, mostly for pages nobody opens before the next deploy. The data cache the warm-up exists
// for (the 23 Dec stampede) is filled by far fewer pages: every country's landing page reads the shared country list, plan catalogue,
// comparison switches and that country's FAQ entry (its footer link) — so the default warms:
//   • every country's landing page (/<segment>, ~215) — the data cache, the landing (pricing is on it) for every market;
//   • /features, /faq and /product-information of the built-ahead countries (lib/built-ahead-countries.ts: GB US IE AU NZ CA FR DE);
//   • /de/tse-kasse-foodtruck.
// DROPPED (they fill on their first visit, as any page did before db-load-fixes): the food-truck-* solution pages, the guides, the
// other countries' features / faq / product-information, the comparison pages (30-day ISR) and the legal pages — those are rendered
// on every request (force-dynamic), so warming them cached nothing at all. Truck ordering pages are never warmed (refused below; they
// are dynamic, and a warm-up must never touch a live truck).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
const fs = require('node:fs')

const DEFAULT_BASE = 'https://www.hatchgrab.com'
const UA = 'hatchgrab-warm-cache/1 (after-deploy cache warm-up)'

/** Paths that are never a public marketing page — refused even if a sitemap listed them. */
const PRIVATE = [
  /^\/api(\/|$)/, /^\/trucks(\/|$)/, /^\/o(\/|$)/, /^\/embed(\/|$)/, /^\/demo(\/|$)/, /^\/auth(\/|$)/,
  /(^|\/)(order|orders|checkout|pay|payment|dashboard|manage|admin|login|signin|signup|account|kds|till)(\/|$)/i,
]

/** Is this address a public page on `base` this script may GET? Returns null when it may, else the reason it may not. */
function refuse(address, base) {
  let u
  try { u = new URL(address) } catch { return 'not an address' }
  if (u.origin !== new URL(base).origin) return `other origin (${u.origin})`
  if (u.search || u.hash) return 'has a query or fragment'
  if (PRIVATE.some(re => re.test(u.pathname))) return 'not a public marketing page'
  return null
}

/** vercel-usage-1: the built-ahead countries' address segments (lib/built-ahead-countries.ts BUILT_AHEAD_COUNTRIES through
 *  lib/marketing-country.ts COUNTRY_PATH_SEGMENTS — checked by scripts/vercel-usage-1.cjs). */
const CORE_SEGMENTS = ['uk', 'us', 'ie', 'au', 'nz', 'ca', 'fr', 'de']
/** vercel-usage-1: the core pages the default run warms (see the header). */
const CORE = [
  /^\/[a-z]{2}$/,                                                                         // every country's landing page
  new RegExp(`^/(${CORE_SEGMENTS.join('|')})/(features|faq|product-information)$`),      // the busiest countries' main pages
  /^\/de\/tse-kasse-foodtruck$/,
]
const isCore = address => { try { return CORE.some(re => re.test(new URL(address).pathname)) } catch { return false } }

function parseArgs(argv) {
  const o = { base: DEFAULT_BASE, sitemap: null, rate: 5, concurrency: 1, limit: Infinity, maxErrors: 10, timeout: 30000, rebase: false, dryRun: false, all: false }
  const VALUED = ['--base', '--sitemap', '--rate', '--concurrency', '--limit', '--max-errors', '--timeout']
  for (let n = 0; n < argv.length; n++) {
    const a = argv[n]
    // --limit=20 or --limit 20
    let [k, v] = a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined]
    if (v === undefined && VALUED.includes(k)) { v = argv[++n]; if (v === undefined) throw new Error(`${k} needs a value`) }
    if (k === '--base') o.base = String(v).replace(/\/+$/, '')
    else if (k === '--sitemap') o.sitemap = v
    else if (k === '--rate') o.rate = Number(v)
    else if (k === '--concurrency') o.concurrency = Number(v)
    else if (k === '--limit') o.limit = Number(v)
    else if (k === '--max-errors') o.maxErrors = Number(v)
    else if (k === '--timeout') o.timeout = Number(v)
    else if (k === '--rebase') o.rebase = true
    else if (k === '--dry-run') o.dryRun = true
    else if (k === '--all') o.all = true
    else throw new Error(`unknown option ${a}`)
  }
  if (!/^https?:\/\/[^/]+$/.test(o.base)) throw new Error(`--base must be an origin like ${DEFAULT_BASE}`)
  if (!(o.rate >= 0.2 && o.rate <= 10)) throw new Error('--rate must be between 0.2 and 10 a second')
  if (o.concurrency !== 1 && o.concurrency !== 2) throw new Error('--concurrency must be 1 or 2')
  if (!(o.limit >= 1)) throw new Error('--limit must be 1 or more')
  if (!(o.maxErrors >= 0)) throw new Error('--max-errors must be 0 or more')
  if (!(o.timeout >= 1000)) throw new Error('--timeout must be at least 1000 ms')
  if (!o.sitemap) o.sitemap = `${o.base}/sitemap.xml`
  return o
}

const locs = xml => [...String(xml).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map(m => m[1].replace(/&amp;/g, '&'))

async function readText(where, timeout) {
  if (!/^https?:\/\//.test(where)) return fs.readFileSync(where, 'utf8')
  const res = await fetch(where, { method: 'GET', redirect: 'manual', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(timeout) })
  if (res.status !== 200) throw new Error(`${where} answered ${res.status}`)
  return res.text()
}

/** The sitemap's addresses (a sitemap index is followed one level), in order, without duplicates. */
async function sitemapAddresses(where, timeout) {
  const xml = await readText(where, timeout)
  let out = locs(xml)
  if (/<sitemapindex[\s>]/.test(xml)) {
    const nested = []
    for (const child of out) nested.push(...locs(await readText(child, timeout)))
    out = nested
  }
  return [...new Set(out)]
}

/** What will be fetched: the sitemap's addresses (rebased if asked), minus refused ones, then (vercel-usage-1) only the core pages
 *  unless --all, up to --limit. `skipped` counts the public pages left to fill on their first visit. */
function plan(addresses, o) {
  const keep = [], refused = []
  let skipped = 0
  for (const raw of addresses) {
    const a = o.rebase ? (() => { const u = new URL(raw); return o.base + u.pathname })() : raw
    const why = refuse(a, o.base)
    if (why) refused.push({ address: a, why })
    else if (!o.all && !isCore(a)) skipped++
    else keep.push(a)
  }
  return { urls: keep.slice(0, o.limit), total: keep.length, refused, skipped }
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function warm(urls, o, log = s => console.log(s)) {
  const interval = 1000 / o.rate
  const started = Date.now()
  let next = Date.now(), done = 0, ok = 0, errors = 0, notFound = 0, redirects = 0, stopped = false
  const statusCount = {}
  const one = async url => {
    const t0 = Date.now()
    let line
    try {
      const res = await fetch(url, { method: 'GET', redirect: 'manual', headers: { 'user-agent': UA, accept: 'text/html' }, signal: AbortSignal.timeout(o.timeout) })
      await res.arrayBuffer()   // read the page to the end, so its render (and its cache fill) completes
      statusCount[res.status] = (statusCount[res.status] || 0) + 1
      if (res.status >= 500 || res.status === 429) { errors++; line = `ERROR ${res.status}` }
      else if (res.status >= 300 && res.status < 400) { redirects++; line = `redirect ${res.status} → ${res.headers.get('location')}` }
      else if (res.status >= 400) { notFound++; line = `${res.status}` }
      else ok++
    } catch (e) {
      errors++; line = `ERROR ${e && e.name === 'TimeoutError' ? `timeout after ${o.timeout} ms` : (e && e.message) || e}`
    }
    done++
    const ms = Date.now() - t0
    if (line) log(`  ${line}  ${ms} ms  ${url}`)
    if (line || done % 25 === 0 || done === urls.length) {
      const secs = (Date.now() - started) / 1000
      log(`[${done}/${urls.length}] ok ${ok} · errors ${errors}/${o.maxErrors} · 4xx ${notFound} · 3xx ${redirects} · ${secs.toFixed(0)} s · ${(done / Math.max(secs, 0.001)).toFixed(1)}/s`)
    }
    if (errors > o.maxErrors && !stopped) { stopped = true; log(`STOPPING: more than ${o.maxErrors} errors — check the database (Supabase › Reports, Logs) before running it again.`) }
  }
  const running = new Set()
  for (const url of urls) {
    if (stopped) break
    while (running.size >= o.concurrency) await Promise.race(running)
    if (stopped) break
    const wait = next - Date.now()
    if (wait > 0) await sleep(wait)
    next = Math.max(next + interval, Date.now())
    const p = one(url).finally(() => running.delete(p))
    running.add(p)
  }
  await Promise.all(running)
  return { done, ok, errors, notFound, redirects, stopped, statusCount, seconds: (Date.now() - started) / 1000 }
}

async function main() {
  let o
  try { o = parseArgs(process.argv.slice(2)) } catch (e) { console.error(`warm-cache: ${e.message}`); process.exit(2) }
  console.log(`warm-cache: sitemap ${o.sitemap}${o.rebase ? ` (rebased to ${o.base})` : ''}`)
  const addresses = await sitemapAddresses(o.sitemap, o.timeout)
  const { urls, total, refused, skipped } = plan(addresses, o)
  console.log(`warm-cache: ${addresses.length} addresses in the sitemap · ${total} ${o.all ? 'public' : 'core'} pages on ${o.base}${o.all ? '' : ` (${skipped} others fill on their first visit; --all warms them too)`} · ${refused.length} refused · ${urls.length} to fetch`)
  for (const r of refused.slice(0, 10)) console.log(`  refused (${r.why}): ${r.address}`)
  const minutes = urls.length / o.rate / 60
  if (o.dryRun) {
    console.log(`warm-cache: DRY RUN — no page requested. At ${o.rate}/s, ${o.concurrency} at a time, this would take about ${minutes.toFixed(1)} minutes:`)
    urls.forEach((u, i) => console.log(`  ${String(i + 1).padStart(4)}  GET ${u}`))
    return
  }
  console.log(`warm-cache: GET ${urls.length} pages at ${o.rate}/s, ${o.concurrency} at a time, no retries, stop after ${o.maxErrors} errors (about ${minutes.toFixed(1)} minutes)`)
  const r = await warm(urls, o)
  console.log(`warm-cache: ${r.stopped ? 'STOPPED EARLY' : 'done'} — ${r.done} requested in ${r.seconds.toFixed(0)} s · ok ${r.ok} · errors ${r.errors} · 4xx ${r.notFound} · 3xx ${r.redirects} · statuses ${JSON.stringify(r.statusCount)}`)
  if (r.stopped) process.exitCode = 1
}

module.exports = { parseArgs, refuse, plan, locs, warm, sitemapAddresses, isCore, CORE_SEGMENTS, DEFAULT_BASE, UA }
if (require.main === module) main().catch(e => { console.error(`warm-cache: ${e && e.message || e}`); process.exit(1) })
