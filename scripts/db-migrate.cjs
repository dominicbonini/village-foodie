#!/usr/bin/env node
// scripts/db-migrate.cjs — 🔴 RUNS ONE COMMITTED MIGRATION FILE AGAINST THE LIVE DATABASE (db-run-1, 2 November 2026, Dominic's
// decision Q1 → C). It WRITES TO PRODUCTION, so it is in harnesses.json's `operational_refused` group: no sweep ever runs it.
//
//   npx -y -p pg@8.13.1 node scripts/db-migrate.cjs --probe
//        read-only proof of the path: `select current_user, now()` inside a READ ONLY transaction, then rolled back
//   npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/<file>.sql
//        run that file as ONE transaction that stops on the first error (and rolls back), then verify read-only (the MCP)
//   … <file>.sql --no-revalidate
//        db-load-fixes: the same, but the site is NOT asked to refresh — prints "revalidate later: <tags>" (a migration right after a deploy;
//        vercel-usage-2: the release order is deploy → these migrations with --no-revalidate → refresh any printed tags → warm-up)
//   … <file>.sql --revalidate-all
//        vercel-usage-1: refresh every marketing tag whatever tables the file names (by default only the tags of the tables it names)
//
// The `pg` driver comes from npx's cache (-p pg@8.13.1) and is NEVER added to the project's package.json or node_modules.
// The connection string is SUPABASE_DB_URL, read from .env.local (git-ignored) by this script alone: it is never printed, never
// written anywhere, and scrubbed from any error message. No other key of .env.local is read.
//
// 🔴 THE RULES IT ENFORCES (.cursor/rules/working-rules.mdc, "Running migrations"):
//   • only a file under supabase/migrations/, tracked by git and identical to HEAD (committed exactly);
//   • a file that UPDATEs, DELETEs FROM or TRUNCATEs trucks, orders, plans, plan_prices, plan_features or country_settings, or
//     names pizzeria-gusto, is REFUSED unless --approved-by-dominic is given — ask him first;
//   • never `supabase db push`; never ad-hoc write SQL (there is no "run this string" mode, only --probe and a file).
// ONE TRANSACTION: the whole file is sent as one simple query. Postgres runs a multi-statement simple query as a single
// transaction (or inside the file's own begin; … commit;), stops at the first error and runs nothing after it; the runner then
// sends ROLLBACK and exits non-zero. TLS: encrypted without certificate verification — what psql's sslmode=require does.
// perf-1 (5 November 2026): after a file APPLIES, it asks the site to refresh the marketing pages' cached data
// (scripts/revalidate-pages.cjs, REVALIDATE_SECRET from process.env). Missing or unreachable → a WARNING line; it never fails a run.
// db-load-fixes (24 December 2026, docs/db-load-fixes-report.md): the refresh is stale-while-revalidate now; `--no-revalidate` skips it
// and prints "revalidate later: <tags>" — for a migration run soon after a deploy (vercel-usage-2: run scripts/revalidate-pages.cjs with those
// tags straight after the migrations, BEFORE the warm-up).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS operational script, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')

const PROTECTED = /\b(update|delete\s+from|truncate(\s+table)?)\s+(only\s+)?(public\.)?"?(trucks|orders|plans|plan_prices|plan_features|country_settings)"?\b/i
const GUSTO = /pizzeria-gusto/i

function die(msg, code = 2) { console.error(`db-migrate: ${msg}`); process.exit(code) }

/** SUPABASE_DB_URL from .env.local — that one line only. Never printed. */
function dbUrl() {
  let text
  try { text = fs.readFileSync(path.join(REPO, '.env.local'), 'utf8') } catch { die('.env.local could not be read') }
  const m = /^SUPABASE_DB_URL=(.*)$/m.exec(text)
  if (!m) die('SUPABASE_DB_URL is not in .env.local')
  const v = m[1].trim().replace(/^(['"])(.*)\1$/, '$2')
  if (!/^postgres(ql)?:\/\//.test(v)) die('SUPABASE_DB_URL is not a postgres:// URL')
  return v
}

/** Any message with the connection string, its password and its user@host part removed. */
function scrub(msg, url) {
  let s = String(msg ?? '')
  try {
    const u = new URL(url)
    for (const secret of [url, decodeURIComponent(u.password || ''), u.password, u.username && u.host ? `${u.username}@${u.host}` : '']) if (secret) s = s.split(secret).join('[redacted]')
  } catch { s = s.split(url).join('[redacted]') }
  return s
}

/** The pg driver from npx's cache (`npx -p pg@…` puts its node_modules/.bin on PATH), else a resolvable one. */
function loadPg() {
  for (const dir of String(process.env.PATH || '').split(path.delimiter)) {
    if (/[\\/]_npx[\\/][^\\/]+[\\/]node_modules[\\/]\.bin$/.test(dir)) {
      const p = path.join(dir, '..', 'pg')
      if (fs.existsSync(p)) return require(p)
    }
  }
  try { return require('pg') } catch { die('the pg driver is not available — run through: npx -y -p pg@8.13.1 node scripts/db-migrate.cjs …') }
}

/** The connection string without sslmode (TLS is set below, as psql's sslmode=require: encrypted, not verified). */
function withoutSslmode(url) {
  try { const u = new URL(url); u.searchParams.delete('sslmode'); return u.toString() } catch { return url }
}

async function main() {
  const args = process.argv.slice(2)
  const probe = args.includes('--probe')
  const approved = args.includes('--approved-by-dominic')
  const noRevalidate = args.includes('--no-revalidate')
  const files = args.filter(a => !a.startsWith('--'))
  if (probe === (files.length === 1) || files.length > 1) die('usage: --probe | <one supabase/migrations/*.sql file> [--approved-by-dominic] [--no-revalidate] [--revalidate-all]')

  let sql = null, rel = null
  if (!probe) {
    rel = path.relative(REPO, path.resolve(REPO, files[0])).split(path.sep).join('/')
    if (!/^supabase\/migrations\/[^/]+\.sql$/.test(rel)) die(`${rel} is not a file under supabase/migrations/`)
    if (!fs.existsSync(path.join(REPO, rel))) die(`${rel} does not exist`)
    try { execFileSync('git', ['ls-files', '--error-unmatch', rel], { cwd: REPO, stdio: 'ignore' }) } catch { die(`${rel} is not committed`) }
    try { execFileSync('git', ['diff', '--quiet', 'HEAD', '--', rel], { cwd: REPO, stdio: 'ignore' }) } catch { die(`${rel} differs from HEAD — commit it first`) }
    sql = fs.readFileSync(path.join(REPO, rel), 'utf8')
    const code = sql.replace(/--[^\n]*/g, '')
    const hits = [PROTECTED.test(code) && 'updates/deletes a protected table', GUSTO.test(sql) && 'names pizzeria-gusto'].filter(Boolean)
    if (hits.length && !approved) die(`${rel} ${hits.join(' and ')} — STOP and ask Dominic first (then pass --approved-by-dominic)`)
    console.log(`db-migrate: ${rel} · sha256 ${crypto.createHash('sha256').update(sql).digest('hex').slice(0, 16)} · committed at ${execFileSync('git', ['log', '-1', '--format=%h', '--', rel], { cwd: REPO, encoding: 'utf8' }).trim()}`)
  }

  const url = dbUrl()
  const { Client } = loadPg()
  const client = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 120000, application_name: 'db-migrate (Claude Code)' })
  client.on('notice', n => console.log(`  notice: ${scrub(n.message, url)}`))
  try {
    await client.connect()
    if (probe) {
      await client.query('begin read only')
      const r = await client.query('select current_user, now(), current_setting(\'transaction_read_only\') as read_only, current_setting(\'server_version\') as server_version')
      await client.query('rollback')
      const row = r.rows[0]
      console.log(`db-migrate --probe: current_user=${row.current_user} · now()=${new Date(row.now).toISOString()} · transaction_read_only=${row.read_only} · server ${row.server_version}`)
    } else {
      await client.query(sql)
      console.log(`db-migrate: ${rel} applied — one transaction, no error`)
    }
  } catch (e) {
    try { await client.query('rollback') } catch { /* no transaction left, or the connection failed */ }
    console.error(`db-migrate: FAILED — nothing after the error ran, and the transaction was rolled back: ${scrub(e && e.message, url)}`)
    process.exitCode = 1
  } finally {
    try { await client.end() } catch { /* already closed */ }
  }
  // perf-1 (5 November 2026, docs/perf-1-report.md): after a migration that APPLIED, ask the site to refresh the marketing pages'
  // cached data (every tag — a migration can touch countries, plans or the FAQ). Read from process.env only (REVALIDATE_SECRET,
  // REVALIDATE_BASE_URL); a missing secret or an unreachable site is one WARNING line — never a failure, never a changed exit code.
  if (!probe && !process.exitCode) await refreshAfterApply(rel, { noRevalidate })
}

/** vercel-usage-1 (30 December 2026, docs/vercel-usage-1-report.md): WHICH MARKETING TAGS A MIGRATION CAN CHANGE, from the tables its
 *  SQL names (comments left out). Refreshing a tag regenerates every marketing page that carries it on its next visit (each ~135 ISR
 *  write units) and rewrites its data-cache entries — and every marketing page carries all three tags (the footer reads the country
 *  list, the plans and the FAQ) — so a migration that touches none of their tables (orders, loyalty, trucks …: most of them) now
 *  refreshes nothing. Tables a marketing page reads WITHOUT a tag of their own (card terminal brands, the mail aliases in
 *  outreach_settings, platform switches, the comparison tables) refresh every tag, as before. Returns the tags (possibly none). */
const TAG_TABLES = {
  'marketing-countries': ['country_settings', 'comparison_publish'],
  'marketing-plans': ['plans', 'plan_prices', 'plan_features'],
  'marketing-faq': ['faq_sections', 'faq_items', 'faq_translations'],
}
const EVERY_TAG_TABLES = ['card_terminal_brands', 'outreach_settings', 'platform_switches', 'country_benchmarks', /^competitor_\w+$/, /^comparison_\w+$/, /^faq_\w+$/]
function migrationTags(sql) {
  const rp = require('./revalidate-pages.cjs')
  const code = String(sql).replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '').toLowerCase()
  const named = new Set([...code.matchAll(/(?:^|[^a-z0-9_])(?:public\.)?"?([a-z_][a-z0-9_]*)"?/g)].map(m => m[1]))
  if (EVERY_TAG_TABLES.some(t => [...named].some(n => (typeof t === 'string' ? n === t : t.test(n)) && !Object.values(TAG_TABLES).flat().includes(n)))) return [...rp.TAGS]
  return rp.TAGS.filter(tag => (TAG_TABLES[tag] || []).some(t => named.has(t)))
}
/** The committed file's SQL, or null when it cannot be read (then every tag is refreshed, as before). */
function migrationSql(rel) { try { return fs.readFileSync(path.join(REPO, rel), 'utf8') } catch { return null } }

/** After a migration APPLIED: ask the site to refresh (stale-while-revalidate), or — `--no-revalidate` (db-load-fixes) — print the tags to
 *  refresh later and ask nothing. Never throws. Exported so scripts/db-load-fixes.cjs can prove the flag without running a migration.
 *  vercel-usage-1: only the tags of the tables the file names (migrationTags); none → nothing is asked. `--revalidate-all`, or a file
 *  that cannot be read, → every tag, as before. */
async function refreshAfterApply(rel, { noRevalidate = false, log = m => console.log(`db-migrate: ${m}`), revalidate, all = process.argv.includes('--revalidate-all') } = {}) {
  const rp = require('./revalidate-pages.cjs')
  const sql = all ? null : migrationSql(rel)
  const tags = sql === null ? null : migrationTags(sql)
  if (tags && !tags.length) {
    log(`no marketing table named in ${rel} — the pages are not refreshed (to refresh anyway: --revalidate-all, or node scripts/revalidate-pages.cjs)`)
    return false
  }
  if (noRevalidate) {
    log(`revalidate later: ${(tags || rp.TAGS).join(', ')} (--no-revalidate; right after a deploy, refresh them BEFORE the warm-up: REVALIDATE_SECRET=… node scripts/revalidate-pages.cjs${tags && tags.length < rp.TAGS.length ? ` ${tags.join(' ')}` : ''})`)
    return false
  }
  if (tags && tags.length < rp.TAGS.length) {
    try { return await (revalidate || rp.revalidatePages)(tags, { why: `migration ${rel}`, log }) }
    catch (e) { log(`WARNING — the pages could not be told about ${rel}: ${e && e.message ? e.message : e}`); return false }
  }
  try { return await (revalidate || rp.revalidatePages)(undefined, { why: `migration ${rel}`, log }) }
  catch (e) { log(`WARNING — the pages could not be told about ${rel}: ${e && e.message ? e.message : e}`); return false }
}

// france-records-1 (24 November 2026): the connection helpers, for scripts/db-rollback-proofs.cjs (the one other operational script
// that connects — every transaction it opens ends in ROLLBACK). Run as a command, this file behaves exactly as before.
module.exports = { dbUrl, scrub, loadPg, withoutSslmode, refreshAfterApply, migrationTags }
if (require.main === module) main().catch(e => { console.error(`db-migrate: ${e && e.message ? e.message.replace(/postgres(ql)?:\/\/\S+/g, '[redacted]') : e}`); process.exit(1) })
