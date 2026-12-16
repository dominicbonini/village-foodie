// scripts/_named-delivery-1b.cjs — delivery-1b's legal edits (15 December 2026, docs/delivery-1b-report.md), named so the byte-identity
// harnesses can take them back EXACTLY:
//   • content/legal/privacy-policy.md (English only — the translations follow in the next legal translation round) — section 4: a phone
//     number is needed for a delivery order; the delivery address and driver's note; "the collection or delivery time"; the new
//     "Delivery postcodes" paragraph (the postcode only, to postcodes.io, run by Ideal Postcodes with ONS data); section 6: the
//     postcodes.io (Ideal Postcodes) row, United Kingdom / European Union; section 7: the delivery address and driver's note removed after
//     12 months; section 8: delivery addresses removed on account deletion; the date 14 → 15 December 2026 (Dominic approved, 15 Dec);
//   • content/legal/<locale>/privacy-policy.md, the 54 language bases an enabled country uses — the same edits translated (delivery-1c's
//     legal translation round, docs/delivery-1c-report.md) and the source stamp moved to the new English sha256; one [now, before] pair
//     per file (the changed region), checked to give 7c99d349's text back byte for byte. The 5 unused bases are untouched;
//   • lib/legal.ts — PRIVACY_UPDATED '14 December 2026' → '15 December 2026', TERMS_VERSION '2026-12-14' → '2026-12-15' and its comment.
// Pairs [now, before] in scripts/fixtures/delivery-1b-legal-edits.json (checked to give 5aa17213's text back byte for byte). CHAINED FIRST
// by scripts/_named-demo-v3-1.cjs undoCode (newest change first). IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once
// is put back; one that is not there is left alone; one there more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/delivery-1b-legal-edits.json')

function undoCode(file, src) {
  // delivery-2 (16 December 2026): the newer legal edits (scripts/_named-delivery-2.cjs) are taken back first, newest first.
  src = require('./_named-delivery-2.cjs').undoCode(file, src)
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
  if (r === null) throw new Error(`delivery-1b: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's legal change. */
// delivery-2 (16 December 2026) is newer: once it has landed this round has too, and the "after" dates are the tree's newest (delivery-2's).
const D2 = require('./_named-delivery-2.cjs')
const LANDED = D2.LANDED || (() => { try { return /export const PRIVACY_UPDATED = '15 December 2026'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
const LASTMOD = { privacy: ['2026-12-14T00:00:00.000Z', D2.LANDED ? D2.LASTMOD.privacy[1] : '2026-12-15T00:00:00.000Z'] }
const PRIVACY_DATE = ['14 December 2026', D2.LANDED ? D2.PRIVACY_DATE[1] : '15 December 2026']
const TERMS_VERSION = ['2026-12-14', D2.LANDED ? D2.TERMS_VERSION[1] : '2026-12-15']

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, LANDED, LASTMOD, PRIVACY_DATE, TERMS_VERSION }
