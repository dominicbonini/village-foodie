// scripts/_named-demo-v3-1.cjs — demo-v3-1's legal edits (14 December 2026, docs/demo-v3-1-report.md), named so the byte-identity
// harnesses can take them back EXACTLY:
//   • content/legal/privacy-policy.md — the demo section: the demo no longer asks for an email ("You can try the demo without giving us
//     your email address. If you give us your email address in the demo, we use it to send you a link …"; the tips/news sentence is gone,
//     the pop-up has no tick box any more), demo life 24 hours → 7 days (section 5 and the retention list), the date 8 → 14 December 2026;
//   • content/legal/<locale>/privacy-policy.md, the 54 language bases an enabled country uses — the same three lines translated, in the
//     same places, and the source stamp moved to the new English text's sha256 (the 5 unused bases are untouched, as every earlier round
//     left them);
//   • lib/legal.ts — PRIVACY_UPDATED '8 December 2026' → '14 December 2026', TERMS_VERSION '2026-12-08' → '2026-12-14' and its comment.
// Pairs [now, before] in scripts/fixtures/demo-v3-1-legal-edits.json (generated from the diff against 94cb3b58 and checked to give it back
// byte for byte). CHAINED FIRST by scripts/_named-demo-privacy-1.cjs undoCode (newest change first). IDEMPOTENT, the chain's rule: a pair
// whose `now` is there exactly once is put back; one that is not there is left alone; one there more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/demo-v3-1-legal-edits.json')
// delivery-1b (15 December 2026) changed the same files after this round: taken back first, newest change first.
const D1B = require('./_named-delivery-1b.cjs')

function undoCode(file, src) {
  // delivery-1c: delivery-1's code edits (scripts/_named-delivery-1.cjs, which takes delivery-1b's back first) — newest first.
  // deals-1b (16 December 2026): deals-1's edits (scripts/_named-deals-1.cjs, which takes delivery-1's chain back first) — newest first.
  src = require('./_named-deals-1.cjs').undoCode(file, src)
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
  if (r === null) throw new Error(`demo-v3-1: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's legal change. */
const LANDED = D1B.LANDED || (() => { try { return /export const PRIVACY_UPDATED = '14 December 2026'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
// The "after" date is the tree's newest (delivery-1b's when landed), as demo-privacy-1 forwards this round's.
const LASTMOD = { privacy: ['2026-12-08T00:00:00.000Z', D1B.LANDED ? D1B.LASTMOD.privacy[1] : '2026-12-14T00:00:00.000Z'] }
const PRIVACY_DATE = ['8 December 2026', D1B.LANDED ? D1B.PRIVACY_DATE[1] : '14 December 2026']
const TERMS_VERSION = ['2026-12-08', D1B.LANDED ? D1B.TERMS_VERSION[1] : '2026-12-14']
/** The new demo-section sentences and figures, English. */
const LINE_NO_EMAIL = 'You can try the demo without giving us your email address.'
const LINE_IF_EMAIL = 'If you give us your email address in the demo, we use it to send you a link to your demo'
const LIFE = '7 days after you build it'
const RETENTION = '- **Demo data:** 7 days,'

module.exports = { EDITED_FILES: [...new Set([...Object.keys(EDITS), ...D1B.EDITED_FILES])], undoCode, asBefore, LANDED, LASTMOD, PRIVACY_DATE, TERMS_VERSION, LINE_NO_EMAIL, LINE_IF_EMAIL, LIFE, RETENTION }
