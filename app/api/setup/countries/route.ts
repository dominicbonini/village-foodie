// GET /api/setup/countries — the switched-on countries a truck can be created in, and the pre-filled guess
// (Phase 2D-1). PUBLIC: the demo modal's signup asks "Where's your truck based?" before an account exists.
// It returns names, zones, distance units, phone copy and flags — never a settings row.
// country-detection (23 December 2026, docs/country-detection-report.md §5): ?tz= the device time zone and ?page= the page's / demo's country
// (the demo modal sends the demo truck's). With ?ctx=setup and no ?page (the /setup page knows neither), the signed-in operator's claimed
// demo's country is used, when there is one. lib/signup-countries.ts guessSignupCountry applies the time-zone rule; `pageCountry` comes back
// so the signup can record what the guess was made from (lib/country-signals.ts). Nothing here is stored.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { signupCountries, guessSignupCountry } from '@/lib/signup-countries'
import { claimedDemoOf } from '@/lib/country-signals'
import { cleanCountry, cleanZone } from '@/lib/timezone-country'
// Language Phase 1c: the refusal carries a code (lib/i18n/onboarding-errors.ts); no country is chosen yet, so en-GB.
import { onboardingErrorBody } from '@/lib/i18n/onboarding-errors'
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'

export const dynamic = 'force-dynamic'

/** /setup: the signed-in operator's claimed demo's country, or null (not signed in, no operator, no claim). */
async function setupDemoCountry(): Promise<string | null> {
  try {
    const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser()
    if (!user) return null
    const supabase = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    const { data: operator } = await supabase.from('operators').select('id').eq('auth_user_id', user.id).maybeSingle()
    if (!operator) return null
    return (await claimedDemoOf(supabase, operator.id as string))?.country ?? null
  } catch {
    return null
  }
}

export async function GET(req: NextRequest) {
  try {
    const q = req.nextUrl.searchParams
    const countries = await signupCountries()
    const pageCountry = cleanCountry(q.get('page')) ?? (q.get('ctx') === 'setup' ? await setupDemoCountry() : null)
    const guess = guessSignupCountry(countries, req.headers.get('x-vercel-ip-country'), { pageCountry, timezone: cleanZone(q.get('tz')) })
    return NextResponse.json({ ok: true, countries, guess, pageCountry }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (e) {
    console.error('[setup/countries] could not list countries:', e instanceof Error ? e.message : e)
    return NextResponse.json({ ok: false, ...onboardingErrorBody(DEFAULT_LOCALE, 'countries_unavailable') }, { status: 500 })
  }
}
