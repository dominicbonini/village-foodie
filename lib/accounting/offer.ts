// lib/accounting/offer.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): WHICH IMPORT FILES A TRUCK IS OFFERED (Manage ›
// Reports › "Download for your accounting software"). Pure — read by the screen and by the server (lib/accounting/export.ts), same rule.
//   • QuickBooks Online can't import invoices once sales tax is set up (Intuit, US): hidden for a US truck that charges sales tax, with the
//     line "QuickBooks can't import invoices when sales tax is set up…" (Dominic, Q2 B).
//   • Sage's Sales Quick Entries format with its VAT rate names is the UK/Irish one: GB and IE trucks only (Q3 A).
export const SAGE_COUNTRIES = ['GB', 'IE']
/** `taxRateMilli`: the rate the truck charges (loadChargeRules — its own rate, else its region's), not just the column. */
export const quickBooksHidden = (truck: { country?: string | null; tax_rate_milli?: number | null }, taxRateMilli?: number | null) => truck.country === 'US' && Number(taxRateMilli ?? truck.tax_rate_milli) > 0
export const sageOffered = (truck: { country?: string | null }) => SAGE_COUNTRIES.includes(String(truck.country ?? ''))
