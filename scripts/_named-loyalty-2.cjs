// scripts/_named-loyalty-2.cjs — loyalty-2's edits to files that older harnesses compare byte for byte (25 December 2026,
// docs/loyalty-2-report.md), named so those harnesses can take them back EXACTLY: the stamp card on the order page (checkout box,
// confirmation card), the submit / order / dashboard-action routes and the card promotion (the reward line, redemption), the Manage
// route and page (Settings › Loyalty, the delete block), the kitchen card's LOYALTY badge, the printed ticket's "(LOYALTY)", the
// customer email's "(stamp card reward)", the cron route's sender, the 'loyalty' feature key and the lookup rate limit.
// Pairs [now, before] in scripts/fixtures/loyalty-2-edits.json give batch-2's 834934a3 text back byte for byte.
// CHAINED FIRST by scripts/_named-reviews-1.cjs undoCode (newest change first), so every older `_named-*` chain includes it; it chains
// scripts/_named-accounting-1.cjs (the newest) first of all. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
// Files loyalty-2 CREATED (lib/loyalty's new modules, the lookup / mark routes, components/loyalty, the Settings card) are listed in
// NEW_FILES: they did not exist before it.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/loyalty-2-edits.json')

function undoCode(file, src) {
  // accounting-1 (25 December 2026): the newer accounting edits (scripts/_named-accounting-1.cjs) are taken back FIRST — newest change first.
  if (typeof src === 'string') { src = require('./_named-accounting-1.cjs').undoCode(file, src); if (src === null) return null }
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
  if (r === null) throw new Error(`loyalty-2: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
const NEW_FILES = [
  'app/api/orders/loyalty-reward/route.ts', 'app/api/loyalty/mark/[truckId]/route.ts',
  'components/loyalty/StampCard.tsx', 'components/loyalty/OrderStampCard.tsx', 'components/manage/LoyaltySettings.tsx',
  'lib/loyalty/checkout.ts', 'lib/loyalty/email.ts', 'lib/loyalty/gate.ts', 'lib/loyalty/icons.ts', 'lib/loyalty/mark.ts',
  'lib/loyalty/settings.ts', 'lib/loyalty/view.ts', 'lib/loyalty/words.ts',
]
/** True on a tree with this round's order-page change. */
const LANDED = (() => { try { return /loyalty-2/.test(fs.readFileSync(path.join(__dirname, '..', 'app/api/orders/submit/route.ts'), 'utf8')) } catch { return false } })()

module.exports = { EDITED_FILES: Object.keys(EDITS), NEW_FILES, undoCode, asBefore, LANDED }
