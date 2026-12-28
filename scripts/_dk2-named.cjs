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
//   • undoLater(file, text)    — demo-v3-1 (14 December 2026): the NEWER rounds' edits to the same shared files, taken back first
//                                (scripts/fixtures/demo-v3-1-pairs.json): demo-v3-1's own (layer v31, every one demo-gated, checked by
//                                undoAll with V31_GATE) and event-once-1's (layer eo1 — a deliberate change to the operator dashboard,
//                                Add order and the kitchen screen, docs/event-once-1-report.md; reported, not gate-checked).
//                                demo-v3-2 (14 December 2026) adds two newer layers, undone first: v32 — its own edit to the order page's
//                                banner (the label from lib/demo-banner.ts; inside the demo-only banner block, plus its import and one
//                                locale hook) — and eo2 — event-once-2's dashboard / kitchen-screen edits ("day first" on phones, the date
//                                line), a deliberate change for every truck (docs/event-once-2-report.md) that no fixture had recorded, so
//                                demo-2 §12 / §13 failed after it. Both reported, not gate-checked, like eo1.
'use strict'
const fs = require('fs')
const path = require('path')
const { execFileSync } = require('child_process')

const REPO = path.resolve(__dirname, '..')
const PAIRS = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/fixtures/demo-kitchen-2-pairs.json'), 'utf8'))
const START = PAIRS.start
const LATER = JSON.parse(fs.readFileSync(path.join(REPO, 'scripts/fixtures/demo-v3-1-pairs.json'), 'utf8'))
const LAYERS = ['v32', 'eo2', 'v31', 'eo1']   // newest first (demo-v3-2 added v32 and eo2)
/** The newer rounds' edits taken back (newest first). IDEMPOTENT: an edit whose `after` is there once is put back, one not there is
 *  left alone (a tree from before that round), one there more than once → null. */
function undoLater(file, text, only) {
  // delivery-1c (15 December 2026): delivery-1's edits to the kitchen screen and the order card (scripts/_named-delivery-1.cjs) are newer
  // than every layer here — taken back first, as the chain does everywhere else.
  // deals-1b (16 December 2026): deals-1's edits to the order card (scripts/_named-deals-1.cjs, which takes delivery-1's back first).
  let out = only ? text : require('./_named-deals-1.cjs').undoCode(file, text)
  if (out === null) return null
  for (const layer of only ? [only] : LAYERS) {
    for (const [before, after] of LATER[layer][file] || []) {
      const n = out.split(after).length - 1
      if (n === 1) { out = out.replace(after, () => before); continue }
      if (n > 1) return null
    }
  }
  return out
}

// A demo gate: the kitchen screen's walkthrough switch, the demo-visitor guard, the demo prefix, or the admin flag on a count.
// demo-kitchen-3 adds two gate forms: `onOrderKey` — AddOrderPanel's optional callback, passed ONLY by the dashboard's walkthrough mode
// (`onOrderKey={walk?.addOrderKey}`, undefined for an operator) — and an edit that sits inside an existing `{isDemo && (` render block
// (checked on the edit's own context, below).
// demo-kitchen-4 adds `{isDemo ? (<>` — the order page's closed banner splits into a demo branch ("This service has ended" + "Start a new
// service") and the operator's branch, whose words and markup are the ones it had (the demo arm of its old ternary is all that left it).
// demo-v3-1 (14 December 2026) adds: `walkCards` (the dashboard's phone "Your screen", = inWalk && walk.cardsOnly), `{isDemo && …` /
// `{!isDemo && …` on the order page (isDemo = isDemoIdentifier(slug)), isDemoIdentifier(slug) itself, and a lone `)}` / `</p>)}`
// closing a block the same edit's gate opened.
const V31_GATE = /\bwalkCards\b|\{!?isDemo &&|isDemoIdentifier\(slug\)/
const GATE = /\{isDemo \? \(<>|\bonOrderKey\b|tokenProp|routeToken|\binWalk\b|\bdemoWalk\b|DemoWalkKitchen|keepWalkOrders|\bwalk\b|isDemoVisitor|DEMO_VISITOR_ACTIONS|isDemoIdentifier\(truck\.id\)|isDemoTruck|byAdmin|isAdminRequest/

const lines = s => s.split('\n')
function added(before, after) {
  const pool = lines(before).slice()
  const out = []
  for (const l of lines(after)) { const i = pool.indexOf(l); if (i >= 0) pool.splice(i, 1); else out.push(l) }
  return { added: out, removed: pool }
}
// Comments are not code: whole-line // and /* */ comments, and JSX / block comments that run over several added lines (demo-kitchen-3).
const stripComments = ls => ls.join('\n').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').split('\n')
const codeOnly = ls => stripComments(ls).filter(l => l.trim() && !/^\s*(\/\/|\/?\*|\{\/\*)/.test(l))

/** Undo every pair; compare with the file at START; report any edit that adds no demo gate. */
function undoAll(read) {
  const mismatch = [], ungated = [], later = { v31: 0, eo1: 0, eo2: 0, v32: 0 }, v31Ungated = []
  let pairs = 0
  const gatedEdit = (before, after, extra) => {
    const d = added(before, after)
    const code = codeOnly(d.added)
    const inDemoBlock = /\{isDemo && \(\s*$/m.test(after)
    return inDemoBlock || code.some(l => GATE.test(l) || (extra && extra.test(l))) || code.every(l => /^\s*import /.test(l))
      || (code.length > 0 && code.every(l => /^\s*(<\/[A-Za-z.]+>)?\)?\}\s*$/.test(l)))
  }
  // demo-v3-1: its edits to the operator files that are not in demo-kitchen-2's list (the order card, the global stylesheet) — undone,
  // each must be the committed file (HEAD); its edits to demo-kitchen-2's files are undone inside the loop below.
  for (const file of Object.keys(LATER.v31)) {
    for (const [before, after] of LATER.v31[file]) { later.v31++; if (!gatedEdit(before, after, V31_GATE)) v31Ungated.push(`${file}: ${codeOnly(added(before, after).added).slice(0, 2).join(' / ').trim().slice(0, 160)}`) }
    if (file in PAIRS.files) continue
    const back = undoLater(file, read(file))
    let head = ''
    try { head = execFileSync('git', ['show', `HEAD:${file}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) } catch { mismatch.push(`${file}: cannot read HEAD`); continue }
    if (back !== head) mismatch.push(`${file}: demo-v3-1 undone, it is not the committed file`)
  }
  for (const layer of ['eo1', 'eo2', 'v32']) for (const f of Object.keys(LATER[layer] || {})) later[layer] += LATER[layer][f].length
  for (const [file, list] of Object.entries(PAIRS.files)) {
    let text = undoLater(file, read(file))
    if (text === null) { mismatch.push(`${file}: a newer round's edit is there more than once`); continue }
    for (const [before, after] of list) {
      pairs++
      if (text.split(after).length !== 2) { mismatch.push(`${file}: an edit is no longer found exactly once`); continue }
      text = text.replace(after, before)
      const d = added(before, after)
      const code = codeOnly(d.added)
      // A bare JSX closer (`</AppLink>}`) closes a `{!inWalk && …` opened by the edit just before it — the gate is on that line.
      const inDemoBlock = /\{isDemo && \(\s*$/m.test(after)   // demo-kitchen-3: the edit is inside a demo-only render block
      const gated = inDemoBlock || code.some(l => GATE.test(l)) || code.every(l => /^\s*import /.test(l)) || (code.length > 0 && code.every(l => /^\s*<\/[A-Za-z.]+>\}\s*$/.test(l)))
      // (d) the one REMOVAL: /api/dashboard's demo block loses `email` (and the dashboard's type with it) — nothing added but comments.
      const emailOnly = code.length === 0 || (codeOnly(d.removed).length > 0 && codeOnly(d.removed).every(l => /\bemail\b/.test(l)) && code.every(l => !/\bemail\b/.test(l)))
      if (!gated && !emailOnly) ungated.push(`${file}: ${code.slice(0, 2).join(' / ').trim().slice(0, 160)}`)
    }
    let start = ''
    try { start = execFileSync('git', ['show', `${START}:${file}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) } catch { mismatch.push(`${file}: cannot read ${START}`); continue }
    if (text !== start) mismatch.push(`${file}: undone, it is not the file at ${START}`)
  }
  return { files: Object.keys(PAIRS.files).length, pairs, mismatch, ungated, later, v31Ungated, v31Files: Object.keys(LATER.v31) }
}

function manageAllowlist(src) {
  const m = /const DEMO_VISITOR_ACTIONS: ReadonlySet<string> = new Set\(\[([^\]]*)\]\)/.exec(src)
  return m ? (m[1].match(/'[^']+'/g) || []).map(x => x.slice(1, -1)) : []
}

const TOKEN_ROUTES = ['app/api/manage/process-menu/route.ts', 'app/api/manage/process-schedule/route.ts', 'app/api/manage/process-allergens/route.ts',
  'app/api/manage/commit-menu/route.ts', 'app/api/manage/whatsapp-preview/route.ts', 'app/api/manage/whatsapp-signup/route.ts', 'app/api/weekly-post/route.ts',
  'app/api/manage/paperwork/route.ts', 'app/api/native/bind-device/route.ts']
const GUARD_COUNT = Object.fromEntries(TOKEN_ROUTES.map(f => [f, /weekly-post|bind-device/.test(f) ? 2 : 1]))

// ⚠️ RE-PINNED (demo-v3-1, 14 December 2026): demoWalk.bandStart ("Start free, keep my menu", the band's button) is retired — the band
// and sheet say "Start free – {months} months free" now. What stays: the order page's upload button keeps its words and arrow in every
// file that has it, and the link email names the file's OWN "Start free" — the =0 arm of demoWalk.startFreeMonths.
/** The "Start free" words of a message file: the =0 arm of demoWalk.startFreeMonths. */
const startFreeWords = m => ((/=0 \{([^}]*)\}/.exec(m.demoWalk?.startFreeMonths || '') || [])[1] || '').trim()
function bannerButtonMismatches(repo) {
  const out = []
  for (const f of fs.readdirSync(path.join(repo, 'messages')).filter(n => n.endsWith('.json'))) {
    const m = JSON.parse(fs.readFileSync(path.join(repo, 'messages', f), 'utf8'))
    const up = m.demoGetStarted?.upload?.bannerButton
    if (up !== undefined && !/[→←]$/.test(up.trim())) out.push(`${f}: ${up} has no arrow`)
    if (m.demoWalk?.bandStart !== undefined) out.push(`${f}: retired demoWalk.bandStart still there`)
  }
  return out
}

// ⚠️ RE-PINNED (demo-emails-dedupe-2, 28 Dec 2026 — docs/demo-emails-dedupe-2-report.md): `stop` ("Reply stop") became `stopLink` ("Stop these
// emails", a link). The five bases no enabled country uses (UNUSED_BASES) were not translated in that round: their stopLink / keepUntil
// fall back to en-GB, so a missing one there is not a gap.
const FOLLOWUP_KEYS = ['subject', 'greeting', 'intro', 'help', 'signoff', 'role', 'stopLink']
const UNUSED_BASES = ['vi-VN', 'hi-IN', 'ur-PK', 'fil-PH', 'ta-LK']
function followupMissing(repo) {
  const src = fs.readFileSync(path.join(repo, 'lib/i18n/locales.ts'), 'utf8')
  const bases = ['en-GB', ...((/export const LANGUAGE_BASES[^=]*= \[([^\]]*)\]/.exec(src) || [])[1] || '').match(/'[^']+'/g).map(x => x.slice(1, -1))]
  const out = []
  for (const b of bases) {
    const m = JSON.parse(fs.readFileSync(path.join(repo, 'messages', `${b}.json`), 'utf8'))
    const f = m.demoFollowup || {}
    const miss = FOLLOWUP_KEYS.filter(k => (typeof f[k] !== 'string' || !f[k].trim()) && !(k === 'stopLink' && UNUSED_BASES.includes(b)))
    if (miss.length || (b !== 'en-GB' && !String(f.intro).includes('Dominic')) || !String(f.role).includes('HatchGrab')) out.push(`${b}: ${miss.join(',') || 'names'}`)
  }
  return out
}

/** One file with every demo-kitchen-2 edit taken back (null if an edit is not there exactly once) — for the harnesses that compare a
 *  shared file with an older tree line by line (scripts/event-types.cjs re-pin). */
function undoFile(file, text) {
  const list = PAIRS.files[file]
  if (!list) return text
  let out = undoLater(file, text)
  if (out === null) return null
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
  let out = undoLater(file, text)
  if (out === null) return null
  for (const [now, before] of list) { if (out.split(now).length !== 2) return null; out = out.replace(now, () => before) }
  return { text: out }
}

/** A file exactly as it was at START (de650ec7, the commit before demo-kitchen-2) — '' if it did not exist. */
function atStart(file) {
  try { return execFileSync('git', ['show', `${START}:${file}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }) } catch { return '' }
}

// demo-kitchen-3 (7 December 2026): the new words — the slim strip, the marker, the step label, the dashboard guide — and the link
// email's new instruction, which must name that language's own "Start free, keep my menu" (demoWalk.bandStart) and no 14 days.
/** demo-kitchen-4: the demo keys nothing uses any more — gone from every message file. */
const DK4_RETIRED = ['demo.slimBanner', 'demo.walkBanner', 'order.closedDemo', 'order.demoFormNote', ...['step1', 'paymentTitle', 'step2', 'bubbleTitle', 'bubbleArrived',
  'bubbleReady', 'step3', 'told', 'waitingTitle', 'waitingBody', 'startCooking', 'ready', 'readyForCollection', 'cooking', 'readyBadge', 'newBadge', 'orderNumber',
  'collectAt', 'collectAsap', 'phoneReadyBody', 'bandTitle', 'goneBody', 'formNote', 'step1Short', 'boardTitle', 'boardArrived', 'boardReady'].map(k => `demoWalk.${k}`)]

/** demo-v3-1 (14 December 2026): the keys its rebuild retired — gone from every message file. */
const V31_RETIRED = [...['paymentPanel', 'barOrder', 'barArrives', 'barReady', 'boardGuide', 'thatsIt', 'noOrders', 'startFree', 'bandStart'].map(k => `demoWalk.${k}`),
  'demoLinkEmail.deletion', 'demoLinkEmail.deletionSoon', 'demoUpload.emailNote', 'demoUpload.marketing', 'landingNew.upload.emailNote']
function dk3Missing(repo) {
  const src = fs.readFileSync(path.join(repo, 'lib/i18n/locales.ts'), 'utf8')
  const bases = ['en-GB', ...((/export const LANGUAGE_BASES[^=]*= \[([^\]]*)\]/.exec(src) || [])[1] || '').match(/'[^']+'/g).map(x => x.slice(1, -1))]
  const out = []
  for (const b of bases) {
    const m = JSON.parse(fs.readFileSync(path.join(repo, 'messages', `${b}.json`), 'utf8'))
    // demo-kitchen-4 (7 December 2026): the scaled-back wording — the strip ("Demo" = demo.marker), the step labels, the guide's one
    // line with the button's own label, "That's it", "Questions?" and its sheet, the ended / error words. The retired keys must be gone.
    // ⚠️ RE-PINNED (demo-v3-1): the banners' "Customer view" / "Your screen", the end sheet / band, the email box and the empty state in
    // place of the step bar, the payment panel, the guide and "That's it".
    const need = [['demo', 'slimStart'], ['demo', 'marker'], ...['customerView', 'yourScreen', 'bannerStart', 'systemReady', 'startFreeMonths', 'emailLink', 'linkSent', 'waitingFirst',
      'phoneLabel', 'kitchenLabel', 'questions', 'phoneReadyTitle', 'failed', 'askTitle', 'askPlaceholder', 'askSend', 'askReply', 'askSent', 'endedTitle', 'startNew', 'backToMenu'].map(k => ['demoWalk', k])]
    const miss = need.filter(([ns, k]) => typeof m[ns]?.[k] !== 'string' || !m[ns][k].trim()).map(([ns, k]) => `${ns}.${k}`)
    if (!/=0 \{/.test(m.demoWalk?.startFreeMonths || '') || !/\{months, plural,/.test(m.demoWalk?.startFreeMonths || '')) miss.push('startFreeMonths =0')
    for (const k of [...DK4_RETIRED, ...V31_RETIRED]) if (k.split('.').reduce((o, x) => (o == null ? o : o[x]), m) !== undefined) miss.push(`retired ${k}`)
    if (/kitchen|KDS/i.test(m.demoLinkEmail?.intro || '') && b === 'en-GB') miss.push('demoLinkEmail.intro')
    // ⚠️ RE-PINNED (demo-emails-dedupe-2): one `keepUntil` sentence (the stored date, always known) in place of deletionOn / deletionWeek —
    // still with that language's own "Start free", still no 14 days / 24 hours. Not checked in the five unused bases (en-GB fallback).
    const band = startFreeWords(m)
    if (!UNUSED_BASES.includes(b)) {
      const v = m.demoLinkEmail?.keepUntil || ''
      if (!band || !v.includes(band) || /14|24/.test(v)) miss.push('demoLinkEmail.keepUntil')
      if (!/\{date\}/.test(v)) miss.push('keepUntil {date}')
    }
    for (const k of ['deletionOn', 'deletionWeek']) if (m.demoLinkEmail?.[k] !== undefined) miss.push(`retired demoLinkEmail.${k}`)
    if (miss.length) out.push(`${b}: ${miss.join(', ')}`)
  }
  return out
}

module.exports = { START, undoLater, V31_GATE, undoAll, undoFile, undoAny, ALL_FILES, atStart, dk3Missing, DK4_RETIRED, V31_RETIRED, startFreeWords, manageAllowlist, TOKEN_ROUTES, GUARD_COUNT, bannerButtonMismatches, followupMissing, UNUSED_BASES }
