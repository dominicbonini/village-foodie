// scripts/_named-privacy-country.cjs — privacy-country's edits to files that older harnesses compare byte for byte (23 December 2026,
// docs/privacy-country-report.md), named so those harnesses can take them back EXACTLY:
//   • content/legal/privacy-policy.md — the demo reminder sentence, "14 days if you give us your email address" (sections 5 and 7), the
//     "Showing the right country" paragraph after Cookies, the section 7 bullet for country records, the date 16 → 23 December 2026;
//   • content/legal/<locale>/privacy-policy.md, the 54 language bases an enabled country uses — the same edits translated, and the new
//     source stamps (the 5 unused bases untouched, as every round has left them);
//   • lib/legal.ts — PRIVACY_UPDATED '23 December 2026' (TERMS_VERSION left at '2026-12-16' here; moved to
//     '2026-12-23' afterwards by terms-version, scripts/_named-terms-version.cjs).
// Pairs [now, before] in scripts/fixtures/privacy-country-legal-edits.json give HEAD 28df456d's text back byte for byte.
// CHAINED FIRST by scripts/_named-delivery-2.cjs undoCode (newest change first), so every older `_named-*` chain includes it.
// IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/privacy-country-legal-edits.json')

function undoCode(file, src) {
  // terms-version (23 December 2026): TERMS_VERSION's later move (scripts/_named-terms-version.cjs) is taken back first, newest first.
  if (typeof src === 'string') { src = require('./_named-terms-version.cjs').undoCode(file, src); if (src === null) return null }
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
  if (r === null) throw new Error(`privacy-country: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's legal change. */
// reviews-1 (25 December 2026) is newer: once it has landed this round has too, and the Privacy "after" dates are the tree's newest
// (reviews-1's), forwarded the same way delivery-2 forwards this round's.
const R1 = require('./_named-reviews-1.cjs')
const LANDED = R1.LANDED || (() => { try { return /export const PRIVACY_UPDATED = '23 December 2026'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
const LASTMOD = { privacy: ['2026-12-16T00:00:00.000Z', R1.LANDED ? R1.LASTMOD.privacy[1] : '2026-12-23T00:00:00.000Z'] }
const PRIVACY_DATE = ['16 December 2026', R1.LANDED ? R1.PRIVACY_DATE[1] : '23 December 2026']

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, LANDED, LASTMOD, PRIVACY_DATE }
