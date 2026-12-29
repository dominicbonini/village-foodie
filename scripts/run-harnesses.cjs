#!/usr/bin/env node
// scripts/run-harnesses.cjs — runs EXACTLY the files named in scripts/harnesses.json, in order, and
// nothing else. Usage:
//   node scripts/run-harnesses.cjs                    # run them all
//   node scripts/run-harnesses.cjs --list=<file.json> # run a different list (used by the broken variant)
//   node scripts/run-harnesses.cjs --dry-run          # screen every listed file, run none
//
// ── 🔴 WHY THIS EXISTS ────────────────────────────────────────────────────────────────────────────────
// On 17 September 2026 a verification sweep written as `ls scripts/*.cjs | grep -v '/_'` ran
// scripts/migrate-from-sheets.cjs against the LIVE database with the service role: 132 rows of
// public.discovery_trucks overwritten from a Google Sheet and 19 inserted, in 1.2 seconds, with no
// confirmation and no audit trail. docs/discovery-upsert-incident-report.md has the full account.
// A glob cannot tell a proof from a migration. This runner does two independent things about that:
//   1. it runs a COMMITTED LIST, never a glob — a new file is invisible to it until someone lists it;
//   2. it SCREENS every listed file's source before running it, so listing the wrong file is still safe.
// (2) is the one that matters: a list is only as good as the hand that edits it, and the incident was
// caused by exactly such a hand. The screen is a property of the FILE, not of anyone's intent.
require('./_disk-guard.cjs').guard(__filename) // disk-cleanup-1: refuses below 40 GB free, stops below 20 GB (docs/reference-manual.md, "Disk space")
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

const REPO = path.resolve(__dirname, '..')
const argv = process.argv.slice(2)
const DRY = argv.includes('--dry-run')
const listArg = argv.find(a => a.startsWith('--list='))
const LIST_PATH = path.resolve(REPO, listArg ? listArg.slice('--list='.length) : 'scripts/harnesses.json')

// ── THE SCREEN ───────────────────────────────────────────────────────────────────────────────────────
// Five markers. The first four are plain substrings — any occurrence is disqualifying, including one in
// a comment, because a file that so much as discusses building a production client is not a file this
// runner should execute unattended. `stripe` is matched case-insensitively as a WHOLE WORD so that a
// harness may still be named after, say, a striped layout without being refused.
// The fifth is `fetch(` to anywhere but the loopback: a harness may talk to a local fixture server
// (scripts/dev-virtual-printer.cjs is one), but never to the network.
const BANNED = [
  { name: 'createClient',              test: s => s.includes('createClient') },
  { name: 'SUPABASE_SERVICE_ROLE_KEY', test: s => s.includes('SUPABASE_SERVICE_ROLE_KEY') },
  { name: 'googleapis',                test: s => s.includes('googleapis') },
  { name: 'stripe',                    test: s => /\bstripe\b/i.test(s) },
]
/**
 * Every `fetch(` whose target is not provably the loopback.
 * 🔴 UNPROVABLE MEANS REFUSED. `fetch(url)` where `url` is a variable is rejected, not allowed: the
 * whole point is that the runner decides from the source text alone, and a variable could hold
 * anything. A harness that genuinely needs a local fetch writes the literal and passes.
 */
function badFetches(src) {
  const out = []
  const re = /\bfetch\s*\(/g
  let m
  while ((m = re.exec(src)) !== null) {
    const arg = src.slice(m.index + m[0].length, m.index + m[0].length + 160)
    const lit = arg.match(/^\s*(['"`])([^'"`]*)\1/)
    const line = src.slice(0, m.index).split('\n').length
    if (!lit) { out.push(`line ${line}: fetch(<non-literal>) — cannot prove it is local`); continue }
    const url = lit[2]
    const local = /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(url) || url.startsWith('/')
    if (!local) out.push(`line ${line}: fetch('${url.slice(0, 60)}') — not localhost`)
  }
  return out
}
// ── 🔴 A MENTION IS NOT A USE — THE ONLY EXEMPTIONS (forecast-3, 30 November 2026; docs/forecast-3-report.md) ───────────────────────────
// Two harnesses PROVE that other files do not use a production client, and say so in their own assertions: a regex naming the words. The
// substring screen cannot tell that from a use, so it refused them — and with them the WHOLE sweep. The exemption is the exact LINE, by the
// sha256 of its trimmed text, per file: only those lines are taken out before screening. Any other occurrence still refuses the file, and a
// listed line that is edited no longer matches its hash, so it is screened again. Adding a line here is a deliberate act, never a glob.
//   compare-fix-2.cjs:288   the check that every importer connects through comparison-db.ts, with no createClient / service-role key / dotenv
//   checker-prep-1.cjs:38   the check that the import step keeps its two REST secrets (it reads the workflow file as text)
//   checker-prep-1.cjs:53   the check that the checker step keeps its REST store and gets no SUPABASE_DB_URL
//   delivery-2.cjs:111      (delivery-4, 16 Dec 2026) the check that the address lookup asks Google's geocode URL — a stubbed fetch records
//                           the URL and the harness compares it as a string; nothing leaves the machine (no real key, no real request)
//   emails-i18n-1.cjs:414   (delivery-5, 16 Dec 2026) the check that the empty-schedule route returns 'switched off' BEFORE it creates a
//                           database client — it reads the route as text and compares two indexOf positions; the harness itself connects
//                           to nothing and sends no email (every email is rendered in-process)
//   demo-emails-dedupe-2.cjs:141/142/144  (reports-one-2, 29 Dec 2026) the check that NO stop link is made when no secret is set: it saves,
//                           blanks and restores the service-role variable IN ITS OWN PROCESS (the link's fallback secret); it creates no
//                           client and connects to nothing
//   app-token-gap.cjs:202   (reports-one-2, 29 Dec 2026) the geocode check's stubbed fetch, which answers the Gemini host only and throws
//                           for anything else — the URL is compared as a string; nothing leaves the machine
const SCREEN_EXEMPT_LINES = {
  'compare-fix-2.cjs': ['2e4644cc1eeef40d405d220ad0996f326bb7ff760e40f7b36ae5e673fc2bf11e'],
  'checker-prep-1.cjs': ['5bd59a01bd08d958fc42b8b3a2db1a032927583f97f94938c958d73af5945121', '998db4f527c8c1c3ca816c9b8da79f3584fb18e1f1edbe5f250768a8ca410bc2'],
  'delivery-2.cjs': ['4e3681ad16ce3895e8f322f5531dd068ff1bededb87167bf1e30861ef7f725cd'],
  'emails-i18n-1.cjs': ['94ac29261ecc4149edc4527f92c229a6bfec0a8c08a53ca861efc14f4d84cd4b'],
  'demo-emails-dedupe-2.cjs': ['349853664f2d4457f7518d68b51f973e9dc527d8fb23b60896556ae18650afab', 'e9e21a2f9c4bb733bb8bcafaf851b038e3a3b11626e363aeb573d7d9734197e4', 'c8d05b5960ac69520a78a6a1a4e1da6c890fcc53ee55e08a06b12d9c86faa469'],
  'app-token-gap.cjs': ['cf86bafae41e24a500f363c9e886392425c713316102c505c6e17071b21b3177'],
}
const lineHash = l => require('crypto').createHash('sha256').update(l.trim()).digest('hex')
function screen(file, src) {
  const exempt = new Set(SCREEN_EXEMPT_LINES[path.basename(file)] || [])
  const text = exempt.size ? src.split('\n').filter(l => !exempt.has(lineHash(l))).join('\n') : src
  const hits = BANNED.filter(b => b.test(text)).map(b => b.name).concat(badFetches(text))
  return hits
}

// ── LOAD THE LIST ────────────────────────────────────────────────────────────────────────────────────
let doc
try { doc = JSON.parse(fs.readFileSync(LIST_PATH, 'utf8')) }
catch (e) { console.error(`🔴 cannot read the harness list ${path.relative(REPO, LIST_PATH)}: ${e.message}`); process.exit(2) }
const listed = Array.isArray(doc) ? doc : doc.harnesses
if (!Array.isArray(listed) || listed.length === 0) { console.error('🔴 the list is empty or malformed'); process.exit(2) }
console.log(`list: ${path.relative(REPO, LIST_PATH)} — ${listed.length} harnesses`)

// ── DRIFT: is every scripts/*.cjs accounted for? Informational, never fatal. ──────────────────────────
{
  const onDisk = fs.readdirSync(path.join(REPO, 'scripts')).filter(f => f.endsWith('.cjs')).sort()
  const excluded = new Set()
  for (const group of Object.values((Array.isArray(doc) ? {} : doc.excluded) || {}))
    if (group && Array.isArray(group.files)) for (const f of group.files) excluded.add(f)
  const known = new Set([...listed, ...excluded, 'run-harnesses.cjs'])
  const unregistered = onDisk.filter(f => !known.has(f))
  if (unregistered.length) {
    console.log(`\n⚠️  ${unregistered.length} file(s) in scripts/ are in neither the list nor the excluded groups:`)
    for (const f of unregistered) console.log(`      ${f}   ← add it to scripts/harnesses.json, or to an excluded group with a reason`)
  }
}

// ── SCREEN EVERYTHING FIRST, THEN RUN ────────────────────────────────────────────────────────────────
// Deliberately two passes: if any listed file is disqualified the runner refuses the WHOLE run rather
// than running the safe ones first. A list containing a production script is a broken list, and a
// broken list should be fixed before any of it is trusted.
console.log('\n── SCREENING ────────────────────────────────────────────────────────────────────────────')
const refused = []
const missing = []
for (const name of listed) {
  const file = path.join(REPO, 'scripts', name)
  if (!fs.existsSync(file)) { missing.push(name); console.log(`  🔴 ${name} — LISTED BUT NOT ON DISK`); continue }
  const hits = screen(name, fs.readFileSync(file, 'utf8'))
  if (hits.length) { refused.push({ name, hits }); console.log(`  🔴 REFUSED ${name} — ${hits.join('; ')}`) }
}
if (missing.length || refused.length) {
  console.log(`\n🔴 REFUSING THE ENTIRE RUN. ${refused.length} file(s) failed the screen, ${missing.length} missing.`)
  for (const r of refused) console.log(`   ${r.name}: ${r.hits.join('; ')}`)
  console.log('   Nothing was executed. A listed file that can reach production is a bug in the list.')
  process.exit(3)
}
console.log(`  ✓ all ${listed.length} listed files pass the screen (no createClient, no service-role key, no googleapis, no stripe, no non-local fetch)`)
if (DRY) { console.log('\n--dry-run: nothing executed.'); process.exit(0) }

// ── TEMP (tmp-cleanup-1, 16 November 2026) ──────────────────────────────────────────────────────────────────────────
// Harnesses used to leave every temp folder they made in $TMPDIR (90 GB by 16 Nov, ~30–45 GB per sweep). Now:
//   • start: remove harness runs older than 24 h, snapshot $TMPDIR;
//   • each harness runs with `--require _harness-tmp.cjs`: its os.tmpdir() is hatchgrab-harness/<run-id>/<pid>/, removed
//     when it ends (exit, crash, SIGINT/SIGTERM/SIGHUP). A folder still there afterwards (SIGKILL) is removed here and
//     reported as LEFT BEHIND;
//   • end: the temp report (_disk-guard.cjs tempReport): what was used, what was left behind, $TMPDIR before → after.
const { ROOT: TMP_ROOT } = require('./_harness-tmp-paths.cjs')
const { pruneOldRuns, sizeOf: tmpSize, fmt: tmpFmt } = require('./harness-tmp-clean.cjs')
const { tempSnapshot, tempReport } = require('./_disk-guard.cjs')
const pruned = pruneOldRuns()
if (pruned.removed) console.log(`\n  temp: removed ${pruned.removed} harness run(s) older than 24 h (${tmpFmt(pruned.freed)})`)
const RUN_ID = `sweep-${Date.now().toString(36)}`
const RUN_DIR = path.join(TMP_ROOT, RUN_ID)
fs.mkdirSync(RUN_DIR, { recursive: true })
const tmpBefore = tempSnapshot()
const HARNESS_TMP = path.join(__dirname, '_harness-tmp.cjs')
const leftovers = []
function collectLeftovers(name) {
  let es = []; try { es = fs.readdirSync(RUN_DIR).filter(e => e !== '.usage') } catch {}
  for (const e of es) {
    const p = path.join(RUN_DIR, e)
    leftovers.push({ name, bytes: tmpSize(p) })
    try { fs.rmSync(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }) } catch {}
  }
}

console.log('\n── RUNNING ──────────────────────────────────────────────────────────────────────────────')
const results = []
for (const name of listed) {
  const t0 = Date.now()
  const r = spawnSync(process.execPath, ['--require', HARNESS_TMP, path.join('scripts', name)], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: { ...process.env, HG_HARNESS_RUN: RUN_ID },
  })
  collectLeftovers(name)
  // 🔴 THE TRUE EXIT CODE. A signal death (SIGKILL on an OOM, say) has a null status and MUST NOT be
  // read as 0 — that is how a failing sweep reports success. Signals are reported as 128+n, as a shell does.
  const code = r.status === null ? (r.signal ? 128 : 1) : r.status
  const out = (r.stdout || '') + (r.stderr || '')
  const last = out.split('\n').filter(l => /^(✅|🔴)/.test(l)).pop() || (r.signal ? `killed by ${r.signal}` : '')
  results.push({ name, code, signal: r.signal || null, secs: ((Date.now() - t0) / 1000).toFixed(1), last, out })
  // reports-one-2: HG_SWEEP_OUT=<dir> keeps every harness's whole output (<name>.log) and its exit code, to compare two sweeps line by line.
  if (process.env.HG_SWEEP_OUT) { fs.mkdirSync(process.env.HG_SWEEP_OUT, { recursive: true }); fs.writeFileSync(path.join(process.env.HG_SWEEP_OUT, `${name}.log`), `rc=${code}\n${out}`) }
  console.log(`  ${code === 0 ? '✓' : '🔴'} rc=${String(code).padEnd(3)} ${String(results[results.length - 1].secs).padStart(5)}s  ${name.padEnd(46)} ${last.slice(0, 84)}`)
}

console.log('\n── SUMMARY ──────────────────────────────────────────────────────────────────────────────')
const failed = results.filter(r => r.code !== 0)
for (const r of results) console.log(`  rc=${String(r.code).padEnd(3)} ${r.name}`)
console.log(`\n  ${results.length} run · ${results.length - failed.length} passed · ${failed.length} failed`)
if (failed.length) {
  console.log('\n🔴 FAILURES, with their output:')
  for (const f of failed) {
    console.log(`\n── ${f.name} (rc=${f.code}${f.signal ? ', ' + f.signal : ''}) ──`)
    console.log(f.out.split('\n').slice(-25).join('\n'))
  }
}
console.log('\n── TEMP ─────────────────────────────────────────────────────────────────────────────────')
tempReport(tmpBefore, RUN_DIR, leftovers)
try { fs.rmSync(RUN_DIR, { recursive: true, force: true }) } catch {}
console.log(failed.length ? `\n🔴 ${failed.length} HARNESS(ES) FAILED` : '\n✅ every listed harness passed')
process.exit(failed.length ? 1 : 0)
