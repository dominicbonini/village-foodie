// lib/accounting/connection-shown.ts — website-features-1 (26 December 2026, docs/website-features-1-report.md): WHETHER THE WEBSITE
// MENTIONS THE XERO / QUICKBOOKS CONNECTION. Server only.
//   • In production: exactly accounting-1's own check — at least one program's environment variables are set (lib/accounting/config.ts
//     configuredProviders: the token key plus that program's client id and secret). Nothing is read from the request, so the built-ahead
//     marketing pages stay static.
//   • In development only: the cookie `hg-accounting-connection=on|off` overrides it, so both versions of the pages can be looked at on
//     localhost without touching any environment file (the precedent: site-look's `hg-look`, loyalty's `hg-loyalty-local`).
//   • reports-sales-1 (27 December 2026): on the dev server the connection is SHOWN BY DEFAULT (no cookie = on); only `off` hides it — the
//     same default as Settings › Accounting's preview (lib/accounting/preview.ts). Production is unchanged.
// Used by the landing ("Profit, forecasts & accounting" card), the pricing cards, the features table, the product information page and
// /llms.txt. The connection is still gated per plan by `accounting_connection` (plan_features) wherever a plan is named.
import 'server-only'
import { configuredProviders } from '@/lib/accounting/config'

export const CONNECTION_PREVIEW_COOKIE = 'hg-accounting-connection'

export async function accountingConnectionShown(): Promise<boolean> {
  const live = configuredProviders().length > 0
  if (process.env.NODE_ENV === 'production') return live
  try {
    const { cookies } = await import('next/headers')
    const v = (await cookies()).get(CONNECTION_PREVIEW_COOKIE)?.value
    return process.env.NODE_ENV === 'development' ? v !== 'off' : v === 'on' ? true : v === 'off' ? false : live
  } catch {
    return live   // outside a request (a script, a build step): the environment alone
  }
}
