// scripts/_reports-sales-1-keys.cjs — reports-sales-1 Q1 / Q2 (27 December 2026, docs/reports-sales-1-report.md §7):
//   Q1 A: three strings now say "daily summary" instead of "the file for your accountant" (CHANGED: key → the en-GB text now);
//   Q2 A: sixteen manageReports keys the Reports › Sales rebuild left unused were removed from every language file (REMOVED).
// Older rounds' translation checks list these keys in their docs/<round>/strings-en.json; they read that list through
// `current()` so a removed key is no longer required and a changed one is checked at its new English.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness helper, like every scripts/*.cjs */
'use strict'
const REMOVED = [
  'summary.totals', 'filter.show', 'itemsSold.title', 'sections.accounting',
  'accounting.title', 'accounting.accountant', 'accounting.line', 'accounting.rangeFrom', 'accounting.rangeTo',
  'accounts.downloadOrders', 'accounts.downloadEvents', 'accounts.downloadHelp',
  'accountingTab.sending', 'accountingTab.asDrafts', 'accountingTab.eachMorning', 'accountingTab.loadError',
].map(k => `manageReports.${k}`)
const CHANGED = {
  'manageReports.accounting.qbHidden': "QuickBooks can't import invoices when sales tax is set up. Use the daily summary, or connect QuickBooks in Settings.",
  'manageReports.accounting.help.quickbooks': 'In QuickBooks, go to New › Import data › Invoices. The file has daily invoices only: enter refunds and changes by hand from the daily summary.',
  'manageReports.accounting.err.sageRate': "Sage can't import sales at {rate}. Use the daily summary.",
}
/** A round's { key: English } list as it stands after reports-sales-1 Q1 / Q2: removed keys dropped, changed keys at their new English.
 *  ⚠️ RE-PINNED (reports-one-1, 29 December 2026): reports-one-1's removed and renamed keys too (scripts/_reports-one-1-keys.cjs). */
const RO1 = require('./_reports-one-1-keys.cjs')
function current(list) {
  const out = {}
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k)
  for (const [k, v] of Object.entries(list)) if (!REMOVED.includes(k) && !RO1.REMOVED.includes(k)) out[k] = has(CHANGED, k) ? CHANGED[k] : has(RO1.CHANGED, k) ? RO1.CHANGED[k] : v
  return out
}
module.exports = { REMOVED, CHANGED, current }
