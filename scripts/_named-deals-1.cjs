// scripts/_named-deals-1.cjs — deals-1's (and deals-1b's) edits to files older harnesses compare byte for byte (16 December 2026,
// docs/deals-1b-report.md; the work: docs/deals-1-report.md), so those harnesses can take them back EXACTLY:
//   • lib/email.ts, lib/printing/ticket.ts, components/dashboard/OrderCard.tsx — a deal's picks shown grouped (groupDealPicks: "2× Margherita");
//   • app/api/orders/submit/route.ts, app/api/dashboard/action/route.ts — every deal's picks checked (checkDealPicks, deal_pick_invalid);
//   • app/api/menu/[truckId]/route.ts, app/api/manage/route.ts — every deal's slots resolved (deal_slots, the stock warning, upsert_bundle);
//   • components/dashboard/types.ts, components/dashboard/DealsModal.tsx, lib/i18n/namespaces.ts — the types, the modal, Manage's `deals`.
// Pairs [now, before] in scripts/fixtures/deals-1-edits.json, generated from `git diff HEAD` at 4318e30b on the text AFTER delivery-1's
// chain (scripts/_named-delivery-1.cjs) — so delivery-1/1b/1c's hunks in the same files are left to it. Checked: every file above, undone
// by this chain, is HEAD's file plus delivery's own uncommitted edits and nothing else (email.ts, DealsModal.tsx and namespaces.ts are
// HEAD's byte for byte).
// CHAINED, newest first: undoCode takes delivery-1's chain back first, then deals-1's pairs. scripts/_named-demo-v3-1.cjs (so every older
// `_named-*` chain), scripts/_dk2-named.cjs (undoLater) and scripts/_lp-till-pack-5-6.cjs (asBefore) call this module in place of
// delivery-1's. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; one that is not there is left alone
// (a tree before deals-1); one there more than once → null.
//
// AND THE CHECK, FOR HARNESSES THAT BUNDLE THE LIVE ROUTES (patchesAsBefore): order-charges and france-notes-1 post a fixture deal ("Meal
// Deal": a bundles_db row with no slots, picks under named keys) that predates deals. deals-1b checks EVERY deal's picks, so that order is
// now refused (400 deal_pick_invalid) where HEAD accepted it. patchesAsBefore() gives the {file, from, to} patches (the render kit's and
// france-notes-1's format) that take the three checks back out — `if (false)` in place of their guard, exactly HEAD's behaviour (no
// check, no catalogue read). Only for a bundle of THIS tree; a tree before deals-1 has no such guard (the patch would not apply).
//
// NEW FILES (no "before": absent before deals-1): lib/deal-slots.ts, lib/deal-slots-resolve.ts, components/manage/DealSlotsEditor.tsx.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/deals-1-edits.json')

function undoCode(file, src) {
  src = require('./_named-delivery-1.cjs').undoCode(file, src)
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
  if (r === null) throw new Error(`deals-1: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}

/** The three deal-pick checks taken back out of a bundle of this tree (fresh objects: a global RegExp keeps state). */
function patchesAsBefore() {
  return [
    { file: 'app/api/orders/submit/route.ts', from: /if \(Array\.isArray\(deals\) && deals\.length > 0\) \{(?=\s*let refusal: ReturnType<typeof checkDealPicks>)/, to: 'if (false) {' },
    { file: 'app/api/dashboard/action/route.ts', from: /if \((?:editedDeals !== undefined && Array\.isArray\(effDeals\) && effDeals\.length > 0|Array\.isArray\(deals\) && deals\.length > 0)\) \{(?=\s*(?:const pickSig|let refusal: ReturnType<typeof checkDealPicks>))/g, to: 'if (false) {' },
  ]
}

/** True on a tree with deals-1 (its slots module exists). */
const LANDED = fs.existsSync(path.join(__dirname, '..', 'lib/deal-slots.ts'))
const NEW_FILES = ['lib/deal-slots.ts', 'lib/deal-slots-resolve.ts', 'components/manage/DealSlotsEditor.tsx']
/** deals-1/1b's files while they are uncommitted (till-pack-5-6 H6/H7 read `git diff HEAD`): no effect once committed. Screens, then
 *  the 64 language files deals-1 added its 16 keys to (messages/<locale>.json; their split namespaces are generated). */
const WORKING_FILES = [
  ...NEW_FILES,
  'components/dashboard/DealsModal.tsx', 'app/(app)/manage/[token]/page.tsx', 'app/(app)/trucks/[slug]/order/page.tsx',
  'components/dashboard/AddOrderPanel.tsx', 'app/(app)/dashboard/[token]/page.tsx', 'components/dashboard/OrderCard.tsx',
  'components/dashboard/types.ts', 'lib/email.ts', 'lib/printing/ticket.ts', 'app/api/manage/route.ts', 'app/api/menu/[truckId]/route.ts',
  'app/api/orders/submit/route.ts', 'app/api/dashboard/action/route.ts', 'lib/i18n/namespaces.ts',
]
/** A messages file deals-1 edited (every language base, en-GB/en-US and the voseo overrides) — named, not listed one by one. */
const isWorkingMessages = f => /^messages\/[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)

// The language-phase-1d2 shell stubs Manage's tabs and records their props: deals-1 hands DealsTab `subcategories` right after
// `categories` (the slot editor offers a category's sub-categories). PRECISE: exactly that prop, recorded as the stub records data.
const insertAfter = (o, after, add) => { const out = {}; for (const [k, v] of Object.entries(o)) { out[k] = v; if (k === after) Object.assign(out, add) } return out }
const dealsTabProp = p => ('categories' in p && 'bundles' in p && !('subcategories' in p) ? insertAfter(p, 'categories', { subcategories: '[data]' }) : p)

module.exports = { EDITED_FILES: Object.keys(EDITS), undoCode, asBefore, patchesAsBefore, LANDED, NEW_FILES, WORKING_FILES, isWorkingMessages, dealsTabProp }
