// components/public/landing/site-look.ts — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// THE "NEW LOOK" SWITCH FOR THE PUBLIC MARKETING PAGES — BACKGROUND WORK. With it ON, the pages that draw their chrome through
// components/landing/MarketingFrame.tsx ('page' and 'split': /features, /faq, /about, /compare, the comparison pages, /contact and the
// legal pages on the HatchGrab host) show the NEW header and footer (LandingHeader / LandingFooter in this folder) in place of the
// live ones, and /features its compact plan table (FeaturesPlanTable.tsx). Nothing else changes.
//
// 🔴 OFF IN PRODUCTION, ALWAYS: under `next build` / Vercel (NODE_ENV "production") this returns OFF before anything is read — no cookie
// is touched, so every page renders and caches exactly as before (the built-ahead country pages and the cached comparison pages read
// no request). In development it reads one cookie, `hg-look=new` (set by the dev-only toggle SiteLookToggle.tsx, by ?look=new on any
// marketing page, and by /dev/landing-preview automatically — SiteLookAutoOn.tsx). Default OFF.
// `hg-look-pseudo=1` (?pseudo=1 on a marketing page, dev only) pseudo-localises the new pieces' own words while the switch is ON.
// ⛔ Not for the landing (variant 'landing'), Manage, the dashboard, Admin, the kitchen screen, ordering / truck / schedule pages, the
// demo, the apps or e-mails: none of them calls this.

import { SITE_LOOK_COOKIE, SITE_LOOK_PSEUDO_COOKIE } from './site-look-names'
export { SITE_LOOK_COOKIE, SITE_LOOK_PSEUDO_COOKIE }

export interface SiteLook { on: boolean; pseudo: boolean }
const OFF: SiteLook = { on: false, pseudo: false }

/** Whether the new marketing header / footer are switched on for this request (development only; OFF in production). */
export async function siteLook(): Promise<SiteLook> {
  if (process.env.NODE_ENV === 'production') return OFF
  const { cookies } = await import('next/headers')
  const k = await cookies()
  const on = k.get(SITE_LOOK_COOKIE)?.value === 'new'
  return { on, pseudo: on && k.get(SITE_LOOK_PSEUDO_COOKIE)?.value === '1' }
}
