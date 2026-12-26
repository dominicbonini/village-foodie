// scripts/_named-accounting-1.cjs — accounting-1's edits to files that older harnesses compare byte for byte (25 December 2026,
// docs/accounting-1-report.md), named so those harnesses can take them back EXACTLY: the Manage page (Settings › Accounting section and
// its jump-bar entry, Reports' "Download for your accounting software" — also in its own card when the period has no orders), the Manage
// route (the six accounting actions, staff and demo refusals, the offer's range), the 'accounting_connection' feature key (lib/features.ts,
// lib/feature-table.ts), the hourly cron (vercel.json) and — the review — the Xero / QuickBooks revoke in both truck deletions
// (lib/delete-truck.ts, lib/account-deletion.ts).
// Pairs [now, before] in scripts/fixtures/accounting-1-edits.json give batch-2's 07c2085b text back byte for byte.
// CHAINED FIRST by scripts/_named-loyalty-2.cjs undoCode (newest change first), so every older `_named-*` chain includes it — and it takes back
// scripts/_named-reports-layout-1.cjs (the newest link) first of all. IDEMPOTENT, the chain's rule: a pair whose `now` is there exactly once is put back; not there → left alone; more than once → null.
// Files accounting-1 CREATED are listed in NEW_FILES: they did not exist before it.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'), path = require('path')
const EDITS = require('./fixtures/accounting-1-edits.json')

function undoCode(file, src) {
  // reports-layout-1 (26 December 2026): the newer edits (scripts/_named-reports-layout-1.cjs) are taken back FIRST — newest change first.
  if (typeof src === 'string') { src = require('./_named-reports-layout-1.cjs').undoCode(file, src); if (src === null) return null }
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
  if (r === null) throw new Error(`accounting-1: ${file} — an edit is neither there exactly once nor already taken back`)
  return r
}
const NEW_FILES = [
  'app/api/accounting/connect/[provider]/route.ts', 'app/api/accounting/callback/[provider]/route.ts', 'app/api/cron/accounting-post/route.ts',
  'components/manage/AccountingSettings.tsx', 'components/manage/AccountingDownloads.tsx',
  'lib/accounting/model.ts', 'lib/accounting/close.ts', 'lib/accounting/store.ts', 'lib/accounting/files.ts', 'lib/accounting/coding.ts',
  'lib/accounting/export.ts', 'lib/accounting/offer.ts', 'lib/accounting/config.ts', 'lib/accounting/crypto.ts', 'lib/accounting/mapping.ts',
  'lib/accounting/post.ts', 'lib/accounting/service.ts', 'lib/accounting/email.ts', 'lib/accounting/oauth.ts',
  'lib/accounting/revoke.ts',
  'lib/accounting/providers/types.ts', 'lib/accounting/providers/xero.ts', 'lib/accounting/providers/quickbooks.ts',
  'lib/i18n/catalog/emailAccounting.ts',
]
/** True on a tree with this round's Manage route change. */
const LANDED = (() => { try { return /accounting-1/.test(fs.readFileSync(path.join(__dirname, '..', 'app/api/manage/route.ts'), 'utf8')) } catch { return false } })()

module.exports = { EDITED_FILES: Object.keys(EDITS), NEW_FILES, undoCode, asBefore, LANDED }
