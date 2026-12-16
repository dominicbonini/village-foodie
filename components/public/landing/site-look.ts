// components/public/landing/site-look.ts — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// THE "NEW LOOK" SWITCH FOR THE PUBLIC MARKETING PAGES — LIVE SINCE release-17. With it ON, the pages that draw their chrome through
// components/landing/MarketingFrame.tsx ('page' and 'split': /features, /faq, /about, /compare, the comparison pages, /contact and the
// legal pages on the HatchGrab host) show the NEW header and footer (LandingHeader / LandingFooter in this folder) in place of the
// live ones, and /features its compact plan table (FeaturesPlanTable.tsx). Nothing else changes.
//
// 🔴 release-17 (16 December 2026, Dominic): ON IN PRODUCTION, ALWAYS — under `next build` / Vercel (NODE_ENV "production") this returns
// ON before anything is read: no cookie is touched, so the built-ahead country pages and the cached comparison pages still read no
// request. (Until release-17 it was OFF in production and a dev-only switch.) In development it is ON too unless the dev pill
// (SiteLookToggle.tsx) or ?look=old set the cookie `hg-look=old` — the way to compare with the old header and footer while working.
// `hg-look-pseudo=1` (?pseudo=1 on a marketing page, dev only) pseudo-localises the new pieces' own words while the switch is ON.
// ⛔ Not for the landing (variant 'landing'), Manage, the dashboard, Admin, the kitchen screen, ordering / truck / schedule pages, the
// demo, the apps or e-mails: none of them calls this.

import { SITE_LOOK_COOKIE, SITE_LOOK_PSEUDO_COOKIE } from './site-look-names'
export { SITE_LOOK_COOKIE, SITE_LOOK_PSEUDO_COOKIE }

export interface SiteLook { on: boolean; pseudo: boolean }
const ON: SiteLook = { on: true, pseudo: false }

/** Whether the new marketing header / footer are on for this request: always in production (release-17); in development unless the
 *  dev switch set `hg-look=old`. */
export async function siteLook(): Promise<SiteLook> {
  if (process.env.NODE_ENV === 'production') return ON
  const { cookies } = await import('next/headers')
  const k = await cookies()
  const on = k.get(SITE_LOOK_COOKIE)?.value !== 'old'
  return { on, pseudo: on && k.get(SITE_LOOK_PSEUDO_COOKIE)?.value === '1' }
}
