// scripts/_named-delivery-1.cjs — delivery-1's edits to files older harnesses compare byte for byte (15 December 2026,
// docs/delivery-1-report.md; named in delivery-1c, docs/delivery-1c-report.md), so those harnesses can take them back EXACTLY:
//   • lib/account-deletion.ts — the deletion step also clears the delivery address, driver note and point (orders and drafts);
//   • lib/order-retention.ts — retention blanks the same four columns after 12 months (COLS, the patch, the draft sweep);
//   • app/(app)/dashboard/[token]/kds/page.tsx — the kitchen screen passes the truck's delivery settings to the card;
//   • components/dashboard/OrderCard.tsx — the DELIVERY strip, the address, "Out for delivery" (1b's labels and 1c's strip text are
//     in the same spans, so they are in the same pairs);
//   • lib/email.ts — the DELIVERY parts of the confirmation and new-order emails, and the "on its way" email.
// Pairs [now, before] in scripts/fixtures/delivery-1-edits.json, generated from `git diff HEAD` at 7c99d349 with deals-1's hunks LEFT OUT
// (deals-1 edits OrderCard and lib/email.ts in the same working tree; its lines carry "deals-1" / groupDealPicks). Checked: every file,
// undone, is 7c99d349's byte for byte, apart from deals-1's own edits.
// And THE ORDER ROWS' NEW COLUMNS (rowAsBefore): delivery-1 (migration 20261163) gave orders and order_drafts delivery columns, and the
// code now writes their "no delivery" value (null; delivery_fee_minor 0) into rows an older harness compares with its START run.
// rowAsBefore drops exactly those keys WHEN they hold the no-delivery value — a real delivery value is left in, so it still shows.
// CHAINED: undoCode takes delivery-1b's edits back first (newest first), and scripts/_named-demo-v3-1.cjs, scripts/_dk2-named.cjs
// (undoLater) and scripts/_lp-till-pack-5-6.cjs call this module first. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly
// once is put back; one that is not there is left alone (a tree before delivery-1); one there more than once → null.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/delivery-1-edits.json')

function undoCode(file, src) {
  src = require('./_named-delivery-2.cjs').undoCode(file, src)   // delivery-2 (16 Dec 2026), newest first
  src = require('./_named-delivery-1b.cjs').undoCode(file, src)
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
  if (r === null) throw new Error(`delivery-1: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}

/** The delivery columns of orders / order_drafts (20261163), each with its "no delivery" value. */
const ROW_COLUMNS = {
  delivery_address: null, delivery_note: null, delivery_lat: null, delivery_lng: null, delivery_distance_m: null,
  delivery_mins: null, delivery_due_at: null, delivery_override: null, delivery_fee_minor: 0,
}
/** A row (or a patch) without the delivery columns that hold their no-delivery value; anything else is returned as it is. */
function rowAsBefore(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return row
  let out = row
  for (const [k, none] of Object.entries(ROW_COLUMNS)) {
    if (k in out && (out[k] === none || (none === null && out[k] === undefined))) { if (out === row) out = { ...row }; delete out[k] }
  }
  return out
}
/** Every row of a list, as rowAsBefore. */
const rowsAsBefore = rows => (Array.isArray(rows) ? rows.map(rowAsBefore) : rows)
/** Any value (a table, an API answer, a report): every object in it that is an order or draft row (it has order_key), as rowAsBefore. */
function deepRowsAsBefore(v) {
  if (Array.isArray(v)) return v.map(deepRowsAsBefore)
  if (!v || typeof v !== 'object') return v
  const o = {}
  for (const [k, x] of Object.entries(v)) o[k] = deepRowsAsBefore(x)
  return 'order_key' in o ? rowAsBefore(o) : o
}

/** True on a tree with delivery-1 (its rules module exists). */
const LANDED = fs.existsSync(path.join(__dirname, '..', 'lib/delivery/rules.ts'))
/** delivery-1/1b/1c's files while they are uncommitted (till-pack-5-6 H6/H8 read `git diff HEAD`): empty once committed has no effect. */
const WORKING_FILES = [
  'app/(app)/dashboard/[token]/kds/page.tsx', 'app/(app)/dashboard/[token]/page.tsx', 'app/(app)/manage/[token]/page.tsx',
  'app/(app)/trucks/[slug]/order/page.tsx', 'components/TruckListCard.tsx', 'components/dashboard/AddOrderPanel.tsx',
  'components/dashboard/OrderCard.tsx', 'components/dashboard/types.ts',
  'components/pricing/PlanTable.tsx', 'components/public/landing/FeaturesPlanTable.tsx', 'lib/native/useGatedActionResult.tsx',
  'components/manage/DeliverySettingsCard.tsx', 'lib/email.ts', 'app/api/manage/route.ts',
]

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, ROW_COLUMNS, rowAsBefore, rowsAsBefore, deepRowsAsBefore, LANDED, WORKING_FILES }
