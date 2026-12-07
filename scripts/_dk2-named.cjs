// scripts/_dk2-named.cjs — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): the shared facts scripts/demo-2.cjs
// §11–15 check. A MODULE (asserts nothing on its own; listed under shared_modules in scripts/harnesses.json).
//
//   • undoAll(read)            — every demo-kitchen-2 edit to a file an OPERATOR truck also runs, as [before, after] pairs
//                                (scripts/fixtures/demo-kitchen-2-pairs.json, generated from the diff against de650ec7). Undone,
//                                each file must come back byte for byte, and every edit must add a demo gate.
//   • manageAllowlist(src)     — the Manage actions a demo visitor may send (app/api/manage/route.ts DEMO_VISITOR_ACTIONS).
//   • TOKEN_ROUTES/GUARD_COUNT — the token-only routes that refuse a demo visitor, and how many guards each carries.
//   • bannerButtonMismatches   — PART C: demoGetStarted.upload.bannerButton must be the file's own demoWalk.bandStart + its arrow.
//   • followupMissing          — PART D: every language base carries the seven follow-up words.
'use strict'
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const REPO = path.resolve(__dirname, '..')
const PAIRS = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/fixtures/demo-kitchen-2-pairs.json'), 'utf8'))
const START = PAIRS.start

// A demo gate: the kitchen screen's walkthrough switch, the demo-visitor guard, the demo prefix, or the admin flag on a count.
const GATE = /\binWalk\b|\bdemoWalk\b|DemoWalkKitchen|keepWalkOrders|\bwalk\b|isDemoVisitor|DEMO_VISITOR_ACTIONS|isDemoIdentifier\(truck\.id\)|isDemoTruck|byAdmin|isAdminRequest/

const lines = s => s.split('\n')
function added(before, after) {
  const pool = lines(before).slice()
  const out = []
  for (const l of lines(after)) { const i = pool.indexOf(l); if (i >= 0) pool.splice(i, 1); else out.push(l) }
  return { added: out, removed: pool }
}
const codeOnly = ls => ls.filter(l => l.trim() && !/^\s*(\/\/|\/?\*|\{\/\*)/.test(l))

/** Undo every pair; compare with the file at START; report any edit that adds no demo gate. */
function undoAll(read) {
  const mismatch = [], ungated = []
  let pairs = 0
  for (const [file, list] of Object.entries(PAIRS.files)) {
    let text = read(file)
    for (const [before, after] of list) {
      pairs++
      if (text.split(after).length !== 2) { mismatch.push(`${file}: an edit is no longer found exactly once`); continue }
      text = text.replace(after, before)
      const d = added(before, after)
      const code = codeOnly(d.added)
      // A bare JSX closer (`</AppLink>}`) closes a `{!inWalk && …` opened by the edit just before it — the gate is on that line.
      const gated = code.some(l => GATE.test(l)) || code.every(l => /^\s*import /.test(l)) || (code.length > 0 && code.every(l => /^\s*<\/[A-Za-z.]+>\}\s*$/.test(l)))
      // (d) the one REMOVAL: /api/dashboard's demo block loses `email` (and the dashboard's type with it) — nothing added but comments.
      const emailOnly = code.length === 0 || (codeOnly(d.removed).length > 0 && codeOnly(d.removed).every(l => /\bemail\b/.test(l)) && code.every(l => !/\bemail\b/.test(l)))
      if (!gated && !emailOnly) ungated.push(`${file}: ${code.slice(0, 2).join(' / ').trim().slice(0, 160)}`)
    }
    let start = ''
    try { start = execFileSync('git', ['show', `${START}:${file}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) } catch { mismatch.push(`${file}: cannot read ${START}`); continue }
    if (text !== start) mismatch.push(`${file}: undone, it is not the file at ${START}`)
  }
  return { files: Object.keys(PAIRS.files).length, pairs, mismatch, ungated }
}

function manageAllowlist(src) {
  const m = /const DEMO_VISITOR_ACTIONS: ReadonlySet<string> = new Set\(\[([^\]]*)\]\)/.exec(src)
  return m ? (m[1].match(/'[^']+'/g) || []).map(x => x.slice(1, -1)) : []
}

const TOKEN_ROUTES = ['app/api/manage/process-menu/route.ts', 'app/api/manage/process-schedule/route.ts', 'app/api/manage/process-allergens/route.ts',
  'app/api/manage/commit-menu/route.ts', 'app/api/manage/whatsapp-preview/route.ts', 'app/api/manage/whatsapp-signup/route.ts', 'app/api/weekly-post/route.ts',
  'app/api/manage/paperwork/route.ts', 'app/api/native/bind-device/route.ts']
const GUARD_COUNT = Object.fromEntries(TOKEN_ROUTES.map(f => [f, /weekly-post|bind-device/.test(f) ? 2 : 1]))

function bannerButtonMismatches(repo) {
  const out = []
  for (const f of fs.readdirSync(path.join(repo, 'messages')).filter(n => n.endsWith('.json'))) {
    const m = JSON.parse(fs.readFileSync(path.join(repo, 'messages', f), 'utf8'))
    const up = m.demoGetStarted?.upload?.bannerButton, bs = m.demoWalk?.bandStart
    if (!up && !bs) continue
    if (!up || !bs || !(up === `${bs} →` || up === `${bs} ←`)) out.push(`${f}: ${up} ≠ ${bs} + arrow`)
  }
  return out
}

const FOLLOWUP_KEYS = ['subject', 'greeting', 'intro', 'help', 'signoff', 'role', 'stop']
function followupMissing(repo) {
  const src = fs.readFileSync(path.join(repo, 'lib/i18n/locales.ts'), 'utf8')
  const bases = ['en-GB', ...((/export const LANGUAGE_BASES[^=]*= \[([^\]]*)\]/.exec(src) || [])[1] || '').match(/'[^']+'/g).map(x => x.slice(1, -1))]
  const out = []
  for (const b of bases) {
    const m = JSON.parse(fs.readFileSync(path.join(repo, 'messages', `${b}.json`), 'utf8'))
    const f = m.demoFollowup || {}
    const miss = FOLLOWUP_KEYS.filter(k => typeof f[k] !== 'string' || !f[k].trim())
    if (miss.length || (b !== 'en-GB' && !String(f.intro).includes('Dominic')) || !String(f.role).includes('HatchGrab')) out.push(`${b}: ${miss.join(',') || 'names'}`)
  }
  return out
}

/** One file with every demo-kitchen-2 edit taken back (null if an edit is not there exactly once) — for the harnesses that compare a
 *  shared file with an older tree line by line (scripts/event-types.cjs re-pin). */
function undoFile(file, text) {
  const list = PAIRS.files[file]
  if (!list) return text
  let out = text
  for (const [before, after] of list) { if (out.split(after).length !== 2) return null; out = out.replace(after, () => before) }
  return out
}

// ── undoAny: EVERY demo-kitchen-2 source edit (scripts/fixtures/demo-kitchen-2-all.json) — for scripts/_moved-paths.cjs changedSince,
// whose chain takes each newer round's recorded edits back FIRST before comparing a file with an older revision. Returns
// { text } with the edits taken back, { absent: true } for a file demo-kitchen-2 created that is exactly as committed, or null when an
// edit is not there exactly once (the caller then leaves the file as it is, and its comparison fails loudly).
let ALL = null
const allEdits = () => (ALL ??= JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/fixtures/demo-kitchen-2-all.json'), 'utf8')))
const ALL_FILES = () => [...Object.keys(allEdits().files), ...Object.keys(allEdits().created)]
function undoAny(file, text) {
  const A = allEdits()
  if (file in A.created) return require('crypto').createHash('sha256').update(text, 'utf8').digest('hex') === A.created[file] ? { absent: true } : null
  const list = A.files[file]
  if (!list) return { text }
  let out = text
  for (const [now, before] of list) { if (out.split(now).length !== 2) return null; out = out.replace(now, () => before) }
  return { text: out }
}

module.exports = { START, undoAll, undoFile, undoAny, ALL_FILES, manageAllowlist, TOKEN_ROUTES, GUARD_COUNT, bannerButtonMismatches, followupMissing }
