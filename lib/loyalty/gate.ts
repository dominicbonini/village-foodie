// lib/loyalty/gate.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): IS LOYALTY SWITCHED ON AT ALL?
// 🔴 platform_switches.loyalty_enabled (false) decides for every page and route: while it is off, Manage shows no Loyalty section,
// checkout never looks up a reward, the order confirmation shows no card and the job stamps nothing.
// LOCAL-ONLY OVERRIDE (for testing on localhost, Dominic's brief): the cookie `hg-loyalty-local=on` counts as ON — honoured ONLY when
// NODE_ENV is 'development' (the dev server). A production build ignores it completely, so it cannot switch anything on live.
// reports-sales-1 (27 December 2026, docs/reports-sales-1-report.md): DEV PREVIEW ON BY DEFAULT — on the dev server, a request with no
// cookie also counts as ON; only `hg-loyalty-local=off` turns it off (the ? menu's "Dev preview › Loyalty" switch writes the cookie).
// Only for a real request: jobs and crons (no request) still follow the global switch, and production ignores the cookie entirely.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

export const LOCAL_OVERRIDE_COOKIE = 'hg-loyalty-local'

/** The dev-server-only override: `on` in development, ignored everywhere else. */
export const localOverrideOn = (cookieValue: string | null | undefined): boolean =>
  process.env.NODE_ENV === 'development' && cookieValue === 'on'

/** Read a cookie from a request's Cookie header (works for NextRequest and Request alike). */
export function cookieOf(req: { headers: { get(name: string): string | null } } | null | undefined, name: string): string | null {
  const raw = req?.headers.get('cookie') ?? ''
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=')
    if (k === name) return decodeURIComponent(v.join('='))
  }
  return null
}

/** reports-sales-1: the dev-server default — ON for any request unless the cookie says `off`. Never in production, never without a request. */
export const devPreviewOn = (hasRequest: boolean, cookieValue: string | null | undefined): boolean =>
  process.env.NODE_ENV === 'development' && hasRequest && cookieValue !== 'off'

let cached: { at: number; on: boolean } | null = null
const CACHE_MS = 60_000   // one row, read at most once a minute per server instance (production reads stay light)

/** The global switch (cached a minute; unreadable = off), or the local override. */
export async function loyaltySwitchOn(db: SupabaseClient, req?: { headers: { get(name: string): string | null } } | null): Promise<boolean> {
  const local = cookieOf(req, LOCAL_OVERRIDE_COOKIE)
  if (localOverrideOn(local) || devPreviewOn(!!req, local)) return true
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.on
  let on = false
  try {
    const { data, error } = await db.from('platform_switches').select('loyalty_enabled').limit(1).maybeSingle()
    on = !error && (data as { loyalty_enabled?: boolean } | null)?.loyalty_enabled === true
  } catch { on = false }
  cached = { at: Date.now(), on }
  return on
}

/** Tests only: forget the cached switch. */
export const resetLoyaltySwitchCache = () => { cached = null }
