// scripts/_named-reports-layout-1.cjs — reports-layout-1's edits to files that older harnesses compare byte for byte (26 December 2026,
// docs/reports-layout-1-report.md), named so those harnesses can take them back EXACTLY: the Manage page (Reports' three pills — Sales &
// profit / Forecasts / Accounting —, accounting-1's download block moved out of Sales & profit, Settings › Accounting's "See what's been
// sent ›"), the Manage route (get_forecast_review, get_accounting_history, the waiting day on get_accounting_settings),
// components/manage/AccountingSettings.tsx (the link and the waiting line) and the dashboard page (the "Next market" panel taken off — back
// to the page before forecast-ui-1).
// Pairs [now, before] in scripts/fixtures/reports-layout-1-edits.json give batch-2's 6774c813 text back byte for byte.
// CHAINED FIRST by scripts/_named-accounting-1.cjs undoCode (newest change first), so every older `_named-*` chain includes it; it in turn
// chains scripts/_named-loyalty-3.cjs (the newest link) first. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
// Files this round CREATED are in NEW_FILES; components/dashboard/NextMarketPanel.tsx was REMOVED (REMOVED_FILES; git show 6774c813:<file>).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/reports-layout-1-edits.json')

function undoCode(file, src) {
  // loyalty-3 (26 December 2026): the newer edits (scripts/_named-loyalty-3.cjs) are taken back FIRST — newest change first.
  if (typeof src === 'string') { src = require('./_named-loyalty-3.cjs').undoCode(file, src); if (src === null) return null }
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
  if (r === null) throw new Error(`reports-layout-1: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
const NEW_FILES = [
  // reports-sales-1: ReportsAccounting.tsx was renamed ReportsSent.tsx (kept here as this round created it)
  'components/manage/reports/ReportsForecasts.tsx', 'components/manage/reports/ReportsAccounting.tsx',
  'lib/forecast/week.ts', 'lib/forecast/review.ts', 'lib/accounting/history.ts',
]
const REMOVED_FILES = ['components/dashboard/NextMarketPanel.tsx']
/** True on a tree with this round's Manage route change. */
const LANDED = (() => { try { return /reports-layout-1/.test(fs.readFileSync(path.join(__dirname, '..', 'app/api/manage/route.ts'), 'utf8')) } catch { return false } })()

module.exports = { EDITED_FILES: Object.keys(EDITS), NEW_FILES, REMOVED_FILES, undoCode, asBefore, LANDED }
