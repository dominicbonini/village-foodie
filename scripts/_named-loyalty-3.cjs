// scripts/_named-loyalty-3.cjs — loyalty-3's edits to files that older harnesses compare byte for byte (26 December 2026,
// docs/loyalty-3-report.md), named so those harnesses can take them back EXACTLY: the rename, phone numbers as well as email, the Loyalty
// panel (dashboard page, user menu, dashboard and menu routes, dashboard action route), + Add order's loyalty line and the name / time row,
// the checkout row, the loyalty-2 review fixes (stamp rows, card colour, the ready-first confirmation, the edit-order reward line) and the
// reports-layout-1 review (no "Send now" in Settings › Accounting, "Sending soon").
// Pairs [now, before] in scripts/fixtures/loyalty-3-edits.json give batch-2's a7307474 text back byte for byte.
// THE NEWEST LINK: CHAINED FIRST by scripts/_named-reports-layout-1.cjs undoCode (newest change first), so every older `_named-*` chain
// includes it. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
// Files this round CREATED are in NEW_FILES.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/loyalty-3-edits.json')

function undoCode(file, src) {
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
  if (r === null) throw new Error(`loyalty-3: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
const NEW_FILES = ['components/dashboard/LoyaltyPanel.tsx', 'lib/loyalty/contact.ts', 'lib/loyalty/keys.ts', 'lib/loyalty/panel.ts', 'lib/loyalty/rows.ts']
/** True on a tree with this round's panel. */
const LANDED = (() => { try { return fs.existsSync(path.join(__dirname, '..', 'lib/loyalty/panel.ts')) } catch { return false } })()

module.exports = { EDITED_FILES: Object.keys(EDITS), NEW_FILES, undoCode, asBefore, LANDED }
