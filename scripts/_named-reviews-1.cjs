// scripts/_named-reviews-1.cjs — reviews-1's edits to files that older harnesses compare byte for byte (25 December 2026,
// docs/reviews-1-report.md), named so those harnesses can take them back EXACTLY:
//   • content/legal/privacy-policy.md — the "Review requests." paragraph in section 4 (after "Delivery addresses."), the date 23 → 25 December 2026;
//   • content/legal/<locale>/privacy-policy.md, the 54 language bases an enabled country uses — the same paragraph translated, and the new
//     source stamp (the 5 unused bases untouched, as every round has left them);
//   • lib/legal.ts — PRIVACY_UPDATED '25 December 2026', TERMS_VERSION '2026-12-25' and the newest line of TERMS_VERSION's doc comment.
// Pairs [now, before] in scripts/fixtures/reviews-1-legal-edits.json give batch-2's 1f7dce0a text back byte for byte.
// CHAINED FIRST by scripts/_named-terms-version.cjs undoCode (it chains scripts/_named-loyalty-2.cjs, the newest, first of all) (newest change first), so every older `_named-*` chain
// includes it. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/reviews-1-legal-edits.json')

function undoCode(file, src) {
  // loyalty-2 (25 December 2026): the newer stamp-card edits (scripts/_named-loyalty-2.cjs) are taken back FIRST — newest change first.
  if (typeof src === 'string') { src = require('./_named-loyalty-2.cjs').undoCode(file, src); if (src === null) return null }
  const pairs = EDITS[file]
  if (!pairs || typeof src !== 'string') return src
  let out = src
  for (const [now, before] of pairs) {
    const n = out.split(now).length - 1
    if (n === 1) { out = out.replace(now, () => before); continue }
    if (n === 0) continue
    return null
  }
  return out
}
function asBefore(file, text) {
  const r = undoCode(file, text)
  if (r === null) throw new Error(`reviews-1: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's legal change. */
const LANDED = (() => { try { return /export const PRIVACY_UPDATED = '25 December 2026'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
const PRIVACY_DATE = ['23 December 2026', '25 December 2026']
const LASTMOD = { privacy: ['2026-12-23T00:00:00.000Z', '2026-12-25T00:00:00.000Z'] }
const TERMS_VERSION = ['2026-12-23', '2026-12-25']

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, LANDED, PRIVACY_DATE, LASTMOD, TERMS_VERSION }
