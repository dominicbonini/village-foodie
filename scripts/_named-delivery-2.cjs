// scripts/_named-delivery-2.cjs — delivery-2's edits to files that older harnesses compare byte for byte (16 December 2026,
// docs/delivery-2-report.md), named so those harnesses can take them back EXACTLY:
//   • content/legal/privacy-policy.md — the "Delivery addresses" paragraph (postcodes.io in the UK, Google elsewhere) in place of
//     "Delivery postcodes"; the Google (Geocoding) row, United States; delivery address checks in the transfers paragraph; Google
//     locations deleted within 30 days; the date 15 → 16 December 2026;
//   • content/legal/terms-and-conditions.md — §8's Google Maps notice (two links); the date 19 November → 16 December 2026;
//   • content/legal/<locale>/privacy-policy.md and terms-and-conditions.md, the 54 language bases an enabled country uses — the same
//     edits translated, and the new source stamps (the 5 unused bases untouched);
//   • lib/legal.ts — PRIVACY_UPDATED and TERMS_UPDATED '16 December 2026', TERMS_VERSION '2026-12-16' and its comment;
//   • components/dashboard/OrderCard.tsx — the address in the country's format, the unit from delivery_display (each pair gives the span
//     back as HEAD has it, so delivery-1's pairs inside it have nothing left to do there);
//   • lib/order-retention.ts — the 30-day Google point pass.
// Pairs [now, before] in scripts/fixtures/delivery-2-edits.json. The legal pairs give the 15 December working text back (delivery-1b's
// and 1c's named pairs then take it to HEAD); the code pairs, with delivery-1's after them, give HEAD back apart from deals-1's hunks.
// CHAINED FIRST by scripts/_named-delivery-1.cjs undoCode (newest change first), so every older `_named-*` chain includes it.
// IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/delivery-2-edits.json')

function undoCode(file, src) {
  // privacy-country (23 December 2026): the newer Privacy Policy edits (scripts/_named-privacy-country.cjs) are taken back first,
  // newest first.
  if (typeof src === 'string') { src = require('./_named-privacy-country.cjs').undoCode(file, src); if (src === null) return null }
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
  if (r === null) throw new Error(`delivery-2: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's legal change. */
// privacy-country (23 December 2026) is newer: once it has landed this round has too, and the Privacy "after" dates are the tree's
// newest (privacy-country's). The Terms date did not move; TERMS_VERSION moved later, in terms-version (23 December 2026), and its
// "after" is forwarded the same way.
const PC = require('./_named-privacy-country.cjs')
const LANDED = PC.LANDED || (() => { try { return /export const PRIVACY_UPDATED = '16 December 2026'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
const LASTMOD = { privacy: ['2026-12-15T00:00:00.000Z', PC.LANDED ? PC.LASTMOD.privacy[1] : '2026-12-16T00:00:00.000Z'], terms: ['2026-11-19T00:00:00.000Z', '2026-12-16T00:00:00.000Z'] }
const PRIVACY_DATE = ['15 December 2026', PC.LANDED ? PC.PRIVACY_DATE[1] : '16 December 2026']
const TERMS_DATE = ['19 November 2026', '16 December 2026']
const TV = require('./_named-terms-version.cjs')
const TERMS_VERSION = ['2026-12-15', TV.LANDED ? TV.TERMS_VERSION[1] : '2026-12-16']

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, LANDED, LASTMOD, PRIVACY_DATE, TERMS_DATE, TERMS_VERSION }
