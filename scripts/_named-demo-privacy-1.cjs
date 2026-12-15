// scripts/_named-demo-privacy-1.cjs — demo-privacy-1's legal edits (8 December 2026, docs/demo-privacy-1-report.md), named so the
// byte-identity harnesses can take them back EXACTLY:
//   • content/legal/privacy-policy.md — the demo section's new sentence ("If you send us a question from the demo, we keep it and your
//     email like any contact-form message.", Dominic's wording), directly after the one about deleting the demo email when the demo
//     expires, and the date 7 → 8 December 2026;
//   • content/legal/<locale>/privacy-policy.md, the 54 language bases an enabled country uses — the same sentence translated, in the same
//     place, and the source stamp moved to the new English text's sha256 (the 5 unused bases are untouched, as every earlier round left them);
//   • lib/legal.ts — PRIVACY_UPDATED '7 December 2026' → '8 December 2026', TERMS_VERSION '2026-12-07' → '2026-12-08' and its comment.
// Pairs [now, before] in scripts/fixtures/demo-privacy-1-legal-edits.json (generated from the diff against 449a5ad0 and checked to give it
// back byte for byte). CHAINED FIRST by scripts/_named-demo-kitchen-2.cjs undoCode (newest change first), so every helper that takes the
// older rounds back takes this one back too. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; one that
// is not there is left alone; one there more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/demo-privacy-1-legal-edits.json')
// demo-v3-1 (14 December 2026) changed the same files after this round: taken back first, newest change first.
const V31 = require('./_named-demo-v3-1.cjs')

function undoCode(file, src) {
  src = V31.undoCode(file, src)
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
  if (r === null) throw new Error(`demo-privacy-1: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's legal change. */
const LANDED = V31.LANDED || (() => { try { return /export const PRIVACY_UPDATED = '8 December 2026'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
/** The sitemap's /privacy lastmod (English and every translated address carry the English date). */
const LASTMOD = { privacy: ['2026-12-07T00:00:00.000Z', V31.LANDED ? V31.LASTMOD.privacy[1] : '2026-12-08T00:00:00.000Z'] }
/** The shown date of /privacy (the English and every translation carry the English "Last updated"). */
const PRIVACY_DATE = ['7 December 2026', V31.LANDED ? V31.PRIVACY_DATE[1] : '8 December 2026']
/** TERMS_VERSION, written at signup (operators.terms_version). */
const TERMS_VERSION = ['2026-12-07', V31.LANDED ? V31.TERMS_VERSION[1] : '2026-12-08']
/** The new sentence, English. */
const LINE = 'If you send us a question from the demo, we keep it and your email like any contact-form message.'

module.exports = { EDITED_FILES: [...new Set([...Object.keys(EDITS), ...V31.EDITED_FILES])], undoCode, asBefore, LANDED, LASTMOD, PRIVACY_DATE, TERMS_VERSION, LINE }
