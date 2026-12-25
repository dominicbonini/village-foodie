// scripts/_named-terms-version.cjs — terms-version's edit to a file older harnesses compare byte for byte (23 December 2026,
// docs/terms-version-report.md), named so those harnesses can take it back EXACTLY:
//   • lib/legal.ts — TERMS_VERSION '2026-12-16' → '2026-12-23' (to match privacy-country's Privacy Policy date) and the newest line of
//     its doc comment.
// Pairs [now, before] in scripts/fixtures/terms-version-edits.json give privacy-country's lib/legal.ts (74e7284e) back byte for byte.
// CHAINED FIRST by scripts/_named-privacy-country.cjs undoCode (newest change first), so every older `_named-*` chain includes it.
// IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/terms-version-edits.json')

function undoCode(file, src) {
  // reviews-1 (25 December 2026): the newer Privacy Policy paragraph, dates and TERMS_VERSION (scripts/_named-reviews-1.cjs) are taken back
  // first, newest first.
  if (typeof src === 'string') { src = require('./_named-reviews-1.cjs').undoCode(file, src); if (src === null) return null }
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
  if (r === null) throw new Error(`terms-version: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's change. */
// reviews-1 (25 December 2026) is newer: once it has landed this round has too, and TERMS_VERSION's "after" is the tree's newest (reviews-1's).
const R1 = require('./_named-reviews-1.cjs')
const LANDED = R1.LANDED || (() => { try { return /export const TERMS_VERSION = '2026-12-23'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
const TERMS_VERSION = ['2026-12-16', R1.LANDED ? R1.TERMS_VERSION[1] : '2026-12-23']

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, LANDED, TERMS_VERSION }
