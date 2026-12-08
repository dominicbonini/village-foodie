// scripts/_named-demo-kitchen-2.cjs — demo-kitchen-2's legal edits (7 December 2026, docs/demo-kitchen-2-report.md), named so the
// byte-identity harnesses can take them back EXACTLY:
//   • content/legal/privacy-policy.md — the demo section's new line ("After your demo, our founder may send you one email to ask if you
//     have any questions.", Dominic's wording) and the date 27 November → 7 December 2026;
//   • content/legal/<locale>/privacy-policy.md, the 54 language bases an enabled country uses — the same line translated, after the demo
//     section's first paragraph, and the source stamp moved to the new English text's sha256 (the 5 unused bases are untouched, as
//     every earlier round left them);
//   • lib/legal.ts — PRIVACY_UPDATED '27 November 2026' → '7 December 2026', TERMS_VERSION '2026-11-27' → '2026-12-07' and its comment.
// Pairs [now, before] in scripts/fixtures/demo-kitchen-2-legal-edits.json (generated from the diff against de650ec7 and checked to give it
// back byte for byte). CHAINED FIRST by scripts/_named-privacy-processors-1.cjs undoCode (newest change first), so every helper that takes
// the older rounds back takes this one back too. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; one
// that is not there is left alone; one there more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/demo-kitchen-2-legal-edits.json')

function undoCode(file, src) {
  // ⚠️ RE-PINNED (demo-privacy-1, 8 December 2026, docs/demo-privacy-1-report.md): the newer round's legal edit (the demo section's
  // question sentence, the date 8 December 2026, TERMS_VERSION) is taken back FIRST — newest change first.
  src = require('./_named-demo-privacy-1.cjs').undoCode(file, src)
  if (src === null) return null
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
  if (r === null) throw new Error(`demo-kitchen-2: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
/** True on a tree with this round's legal change. */
// ⚠️ RE-PINNED (demo-privacy-1, 8 December 2026): this round's change is also there when a newer round has moved the date on (the shown
// date, lastmod and TERMS_VERSION below are then the newest round's, which carries this round's line too).
const DP1 = require('./_named-demo-privacy-1.cjs')
const LANDED = DP1.LANDED || (() => { try { return /export const PRIVACY_UPDATED = '7 December 2026'/.test(fs.readFileSync(path.join(__dirname, '..', 'lib/legal.ts'), 'utf8')) } catch { return false } })()
/** The sitemap's /privacy lastmod (English and every translated address carry the English date). */
const LASTMOD = { privacy: ['2026-11-27T00:00:00.000Z', DP1.LANDED ? DP1.LASTMOD.privacy[1] : '2026-12-07T00:00:00.000Z'] }
/** The shown date of /privacy (the English and every translation carry the English "Last updated"). */
const PRIVACY_DATE = ['27 November 2026', DP1.LANDED ? DP1.PRIVACY_DATE[1] : '7 December 2026']
/** TERMS_VERSION, written at signup (operators.terms_version). */
const TERMS_VERSION = ['2026-11-27', DP1.LANDED ? DP1.TERMS_VERSION[1] : '2026-12-07']
/** The new line, English. */
const LINE = 'After your demo, our founder may send you one email to ask if you have any questions.'

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, LANDED, LASTMOD, PRIVACY_DATE, TERMS_VERSION, LINE }
