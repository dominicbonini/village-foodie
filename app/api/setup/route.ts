// app/api/setup/route.ts
// The onboarding wizard's server side. Session-authenticated (these are real operators now, not demo
// token-holders), and it owns the one irreversible act in the flow: creating the real truck.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { resolveCallerId } from '@/lib/truck-access'   // app-token-gap-1: cookie, then the app's Bearer
import { provisionTruck } from '@/lib/provision-truck'
import { createSlug } from '@/lib/utils'
import { DEMO_PREFIX } from '@/lib/demo'
import { linkDiscoveryRowForSelfServe } from '@/lib/self-serve-discovery-link'
// I4: the SAME phone check Manage Settings and the signup modal use (lib/phone.ts, Phase 2C) — one rule,
// so a number the client accepts can never be rejected here.
import { isPlausiblePhone } from '@/lib/phone'
import { phoneCopyOf } from '@/lib/phone-copy'
import { resolveOperatorTruck } from '@/lib/resolve-operator-truck'
// demo-claim-2: the claimed demo's OWN menu is committed to the real truck here, in the request that creates it.
import { carryClaimedDemoMenu, carryClaimedDemoLogo, carryPricesOf, demoTruckCurrency } from '@/lib/demo-menu-carry'
import { getCountrySettings } from '@/lib/country-settings'
import type { CountrySettings } from '@/lib/country-settings-types'
import { checkSignupCountry, checkTradeArea } from '@/lib/trade-area'
// Language Phase 1c: a refusal of ours is `{ ok: false, error, code, params }` (lib/i18n/onboarding-errors.ts). Its
// words are en-GB until the chosen signup country is known, then that country's (docs/language-phase-1c-report.md).
// ⚠️ PASSED ON AS THEY COME, WITHOUT A CODE: provisionTruck's exception message and the database's error.
// Language Phase 1d: lib/trade-area.ts's country, zone and town refusals are codes now, so they are
// `{ ok: false, error, code, params }` too — from the `tradeArea` namespace (`tradeAreaErrorBody`), `error` unchanged.
import { onboardingErrorBody, type OnboardingErrorCode, type OnboardingErrorParams } from '@/lib/i18n/onboarding-errors'
import { tradeAreaErrorBody } from '@/lib/i18n/manage-errors'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { applyPartnerDeal } from '@/lib/partner-codes-server'   // partners-2
import { recordCountrySignals, claimedDemoOf } from '@/lib/country-signals'   // country-detection
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'

// 🔴 THE COUNTRY IS THE OPERATOR'S ANSWER (Phase 2D-1) — "Where's your truck based?", the wizard's first step.
// The fixed signup country ('GB') is gone. The chosen country must be switched on (country_settings.enabled) and its zone
// one of the country's own; the truck is provisioned in it, its phone is checked by its rule, and refused in
// its words. All of it is checked HERE, server-side, whatever the browser sent.

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

/**
 * `demo-` is a SECURITY BOUNDARY — proxy.ts exempts /dashboard/demo-* from the session gate, so a real
 * truck whose id began `demo-` would have a publicly reachable operator console. provisionTruck asserts
 * this and THROWS.
 *
 * That assertion was written for an admin tool, where an error message about reserved prefixes is fine.
 * Here it would be a real operator hitting a wall for a legitimate business name ("Demo Kitchen",
 * "Demolition Dogs"), so we resolve it SILENTLY instead: drop the hyphen that creates the prefix.
 * "demo-kitchen" → "demokitchen". Still readable, still theirs, no longer the reserved prefix, and no
 * explanation demanded of someone who does not care how our routing works.
 */
/** `{ ok: false, error, code, params }` with the given status. */
function refuse(locale: string, code: OnboardingErrorCode, status: number, params: OnboardingErrorParams = {}) {
  return NextResponse.json({ ok: false, ...onboardingErrorBody(locale, code, params) }, { status })
}

function safeSlug(name: string): string {
  const base = createSlug(name)
  return base.startsWith(DEMO_PREFIX) ? base.replace('-', '') : base
}

export async function POST(req: NextRequest) {
  // app-token-gap-1 (29 December 2026): the caller is found as Manage finds it — the cookie, then the native app's Bearer
  // (lib/truck-access resolveCallerId). Cookie only, Manage's "?import=demo" read was refused inside the app.
  const userId = await resolveCallerId(supabase, req)
  if (!userId) return refuse(DEFAULT_LOCALE, 'not_signed_in', 401)
  const user = { id: userId }

  const { data: operator } = await supabase
    .from('operators').select('id, email').eq('auth_user_id', user.id).maybeSingle()
  if (!operator) return refuse(DEFAULT_LOCALE, 'no_operator_record', 401)

  const body = await req.json().catch(() => null)
  if (!body) return refuse(DEFAULT_LOCALE, 'bad_request', 400)

  // ── IDENTITY STEP → the truck comes into existence here ─────────────────────────────────────────
  if (body.action === 'create_truck') {
    const name = String(body.name ?? '').trim()
    const contactEmail = String(body.contact_email ?? '').trim() || operator.email || null
    // The words of a refusal here: the chosen country's language (en-GB for a country we do not offer).
    const signupLocale = () => localeForTruck({ country: String(body.country ?? '').trim().toUpperCase() || null })
    if (name.length < 2) {
      return refuse(await signupLocale(), 'truck_name_missing', 400)
    }

    // ── I4: CONTACT PHONE IS REQUIRED AT SIGNUP ─────────────────────────────────────────────────
    // 🔴 ENFORCED HERE AND NOWHERE ELSE, AND THAT IS THE WHOLE POINT. The obvious place looks like
    // `update_settings` (app/api/manage/route.ts) — the action that actually writes contact_phone —
    // but that is the SAME action Manage Settings saves through, for every truck that already exists.
    // A required check there would reject a save from an operator whose phone is blank today, i.e. it
    // would retro-apply this rule to live trucks and could lock one out of their own Settings. This
    // route is reached ONLY by an operator who has no truck yet: Pizzeria Gusto and Real Thai Food
    // have never called it and cannot.
    //
    // DELIBERATELY PERMISSIVE — lib/phone.ts `isPlausiblePhone` (Phase 2C): a number of a plausible length
    // for the signup country, or for its own country when it starts with +, in any spacing or punctuation.
    // A signup blocked by a fussy check costs far more than a loosely formatted number in a column, so
    // this checks length, not correctness.
    const contactPhone = String(body.contact_phone ?? '').trim()
    if (!contactPhone) {
      return refuse(await signupLocale(), 'contact_phone_required', 400)
    }
    // ── Phase 2D-1: THE COUNTRY AND WHERE THE TRUCK TRADES — before the phone, which is checked by it ──────
    const countryCode = String(body.country ?? '').trim().toUpperCase()
    let countryRow: CountrySettings | null = null
    if (/^[A-Z]{2}$/.test(countryCode)) { try { countryRow = await getCountrySettings(countryCode) } catch { countryRow = null } }
    const countryError = checkSignupCountry(countryCode, countryRow)
    if (countryError || !countryRow) return NextResponse.json({ ok: false, ...tradeAreaErrorBody(await signupLocale(), countryError ?? { code: 'country_missing', params: {} }) }, { status: 400 })
    const trade = checkTradeArea({
      timezone: body.timezone, base_place_id: body.base_place_id, base_place_name: body.base_place_name,
      base_region: body.base_region, base_lat: body.base_lat, base_lng: body.base_lng,
      base_region_code: body.base_region_code,
    }, countryRow)
    if (!trade.ok) return NextResponse.json({ ok: false, ...tradeAreaErrorBody(await localeForTruck({ country: countryRow.countryCode }), trade) }, { status: 400 })

    // The chosen country's own phone check (country_settings.phone_check) decides, and its words refuse.
    const signupPhone = phoneCopyOf(countryRow)
    if (!isPlausiblePhone(contactPhone, signupPhone.phoneCountry, signupPhone.phoneCheck)) {
      // The same sentence as the phone box's own (`phone.invalidPhoneNumber`, lib/phone-message.ts), as a code.
      return refuse(await localeForTruck({ country: countryRow.countryCode }), 'phone_invalid', 400, {
        withName: signupPhone.short_name ? 'yes' : 'no', name: signupPhone.short_name ?? '',
        withExample: signupPhone.phone_example ? 'yes' : 'no', example: signupPhone.phone_example ?? '',
      })
    }

    // Idempotence: a double-submit (or a retry after a flaky response) must not mint a second truck.
    const { data: existing } = await supabase
      .from('trucks').select('id, dashboard_token, setup_step')
      .eq('operator_id', operator.id).not('setup_step', 'is', null).neq('setup_step', 'done').limit(1)
    // demo-claim-2: the operator who created the account (the carry-over's audit actor), as commit-menu records one.
    const ownerActor = { actor_user_id: user.id, actor_role: 'owner', auth_method: 'authenticated' as const }
    if (existing && existing.length > 0) {
      // ── demo-claim-2: A RESUMED TRUCK GETS THE CARRY-OVER TOO ───────────────────────────────────────────
      // A retry after a flaky response, or /setup finished on a second device, lands here — so a carry-over that did
      // not happen (or failed) the first time is attempted again. It is a no-op once done, or once the truck has a menu.
      const menuCarry = await carryClaimedDemoMenu(supabase, operator.id, { id: existing[0].id }, ownerActor)
      return NextResponse.json({ ok: true, truck: existing[0], resumed: true, menuCarry: menuCarry.status })
    }

    try {
      const result = await provisionTruck(supabase, {
        kind: 'operator',
        // 🔴 THE CHOSEN COUNTRY, ZONE AND TRADE AREA (Phase 2D-1) — provisionTruck checks them again, as the
        // writer, and takes the currency from the country's settings.
        country: countryRow.countryCode,
        timezone: trade.values.timezone,
        tradeArea: { ...trade.values },
        name,
        slug: safeSlug(name),
        contactEmail,
        // P2/P3 — the phone and its WhatsApp tick now travel INTO provisioning rather than being
        // patched on afterwards, so the truck row is correct on its first insert: contact_phone,
        // whatsapp and preferred_contact_method are all set together from one input.
        contactPhone,
        phoneIsWhatsapp: body.phone_is_whatsapp === true,
        // HIDDEN — the default, restated because it is the security property that matters most here.
        // A truck goes public at NOMINATION (Stage 8), never at creation.
        visibility: 'hidden',
        // Capacity is left BLANK deliberately: it must be an active decision, not an inherited guess.
        // A silently-inherited number means promising collection times the kitchen cannot hit, which is
        // the exact failure the capacity engine exists to prevent.
        // 🔴 CORRECTED — this used to say "lib/go-live-checks.ts blocks go-live until it is set". IT
        // DOES NOT. `checkGoLive` has ZERO call sites and that module is imported by no file, so nothing
        // currently blocks go-live on capacity or on anything else. Leaving capacity blank is still
        // right; it is simply not enforced yet.
        van: { kitchen_capacity: null },
      })

      // ⚠️ contact_phone WAS written here (slice I). It has MOVED into provisionTruck as an OPTION —
      // which is the same reasoning that kept it out of ProvisionProfile then: nothing in provisioning
      // *decides* a phone number, so it is per-call data, not a profile field. P2/P3 need it during
      // the insert (whatsapp and preferred_contact_method are derived from it), so one writer is now
      // better than two. Still stored verbatim — the phone check does not normalise.
      await supabase.from('trucks')
        .update({ operator_id: operator.id, setup_step: 'menu' })
        .eq('id', result.truck.id)

      // ── partners-2 (16 November 2026): THE PARTNER CODE'S DEAL — if this operator signed up with a partner code, its deal is
      // applied to the new truck through the existing plan mechanism (extra months → the trial end, Admin's "Extend trial"
      // rule) and the truck is attributed to the code (set once; the database refuses a change). Never fails the create.
      await applyPartnerDeal(supabase, operator.id, { id: result.truck.id })

      // ── THE DISCOVERY LINK — self-serve conversion of an OUTREACH demo ──────────────────────────
      // If this operator came from a demo that was built FOR a discovery truck (demo_sessions.
      // discovery_truck_id, set by the admin "Create Demo" action and never by the landing page), the
      // discovery row is now pointed at the NEW REAL truck: discovery_trucks.hatchgrab_truck_id =
      // result.truck.id, plus the same shadow exclusion the admin promote's create-operator step applies.
      // Without this the business exists twice — once as a discovery row, once as an operator.
      //
      // 🔴 FAILURE POLICY — DELIBERATELY NOT THE ADMIN PROMOTE'S. /api/admin/create-truck treats a failed
      // link as a failed create and rolls the truck back with deleteTruckCascade. That is right when the
      // admin is driving and wrong here: this is a real operator who just typed their details, and their
      // truck is never deleted because a discovery link did not land. The truck is created regardless;
      // the outcome is RECORDED on the demo session (discovery_link_status / _truck_id / _note) and logged
      // with a greppable tag, so the admin can reconcile. Nothing in this block can throw past the
      // response — the response is identical whether the link succeeded, conflicted, failed or was never
      // attempted.
      //
      // ANONYMOUS DEMOS (no discovery_truck_id) and operators who never had a demo: the select below finds
      // nothing and the block is a no-op — no write, no log line, the same response as before.
      const discoveryLink = await linkDiscoveryRowForSelfServe(supabase, operator.id, result.truck.id)

      // ── demo-claim-2: THE DEMO'S MENU ARRIVES WITH THE TRUCK ──────────────────────────────────────────────
      // If this operator signed up from a demo built from their OWN uploaded menu (extraction_source 'upload'), that
      // menu is committed to the new truck NOW — server-side, so it is there on whatever device they continue on.
      // The same decisions as the review accepted without changes (lib/menu-import-review.ts); never a sample menu;
      // never twice; never over a menu. NEVER FAILS THIS REQUEST: a failed commit is wiped and recorded on the demo
      // session, and the ?import=demo offer stays the fallback. See lib/demo-menu-carry.ts.
      const menuCarry = await carryClaimedDemoMenu(supabase, operator.id, { id: result.truck.id }, ownerActor)
      // …and the one other thing a demo can hold that is the truck's own: a branded demo's logo (only into a truck with none).
      await carryClaimedDemoLogo(supabase, operator.id, { id: result.truck.id })
      // country-detection (23 December 2026, docs/country-detection-report.md §7): what the signup saw — the IP country, the hg_country choice,
      // the device zone and its country, Accept-Language's first entry, the page's / demo's country, the pre-filled country and the one
      // chosen (this truck's), and so whether it was changed. Country codes only; never fails this request (lib/country-signals.ts).
      const signals = body.signals && typeof body.signals === 'object' ? body.signals as Record<string, unknown> : {}
      await recordCountrySignals(supabase, req, {
        kind: 'signup', truckId: String(result.truck.id), demoId: (await claimedDemoOf(supabase, operator.id))?.demoId ?? null,
        pageCountry: signals.page_country, timezone: signals.device_timezone, guessedCountry: signals.guessed_country, countryUsed: countryCode,
      })

      return NextResponse.json({ ok: true, truck: result.truck, warnings: result.warnings, menuCarry: menuCarry.status, ...(discoveryLink ? { discoveryLink } : {}) })
    } catch (e) {
      // An exception's own message is passed on as it came; only our fallback carries a code.
      if (e instanceof Error) {
        console.error('[setup] provisionTruck failed:', e.message)
        return NextResponse.json({ ok: false, error: e.message }, { status: 400 })
      }
      const refusal = onboardingErrorBody(await localeForTruck({ country: countryRow.countryCode }), 'truck_create_failed')
      console.error('[setup] provisionTruck failed:', refusal.error)
      return NextResponse.json({ ok: false, ...refusal }, { status: 400 })
    }
  }

  // ── STEP MARKER — coarse resume (see 20260723_truck_setup_step.sql) ─────────────────────────────
  if (body.action === 'set_step') {
    const step = String(body.step ?? '')
    const truckId = String(body.truck_id ?? '')
    if (!['identity', 'menu', 'event', 'done'].includes(step)) {
      return refuse(DEFAULT_LOCALE, 'unknown_step', 400)
    }
    // Scoped to the caller's own truck — a step marker must never be writable across tenants.
    const { error } = await supabase.from('trucks')
      .update({ setup_step: step }).eq('id', truckId).eq('operator_id', operator.id)
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }

  return refuse(DEFAULT_LOCALE, 'unknown_action', 400)
}

// ── GET: the stored demo extraction, for the wizard to re-commit FROM ──────────────────────────────
// The demo→real migration is a RE-COMMIT, not a row copy: the demo stored the raw MenuExtraction in
// demo_sessions.extraction, and that is byte-for-byte the shape the import wizard's review step consumes
// (process-menu returns exactly extractMenu()). So the menu step feeds this straight into the SAME wizard
// — grouped-vs-separate genuinely re-asked, price gate applied, allergens re-decided — losing nothing a
// copy would keep (menu editing is hidden in the demo, so the committed rows are a pure function of this).
//
// AUTH: session (this is a real operator now). Scoped to a demo THEY claimed at signup
// (demo_sessions.claimed_by_operator_id) — so one operator can't pull another's extraction.
export async function GET(req: NextRequest) {
  // app-token-gap-1 (29 December 2026): the caller is found as Manage finds it — the cookie, then the native app's Bearer
  // (lib/truck-access resolveCallerId). Cookie only, Manage's "?import=demo" read was refused inside the app.
  const userId = await resolveCallerId(supabase, req)
  if (!userId) return refuse(DEFAULT_LOCALE, 'not_signed_in', 401)
  const user = { id: userId }

  const { data: operator } = await supabase
    .from('operators').select('id').eq('auth_user_id', user.id).maybeSingle()
  if (!operator) return refuse(DEFAULT_LOCALE, 'no_operator_record', 401)

  // ── ?check=truck — "does this operator already have a truck?" (A3) ───────────────────────────────
  // /setup used to render "What's your truck called?" with no lookup at all, so an operator who had
  // already finished the in-modal wizard was asked to name a truck that existed — and create_truck's
  // idempotence guard then discarded the answer. The page needs to know BEFORE it renders.
  //
  // A separate branch rather than a new field on the extraction response, and it RETURNS EARLY: the
  // no-param response below is byte-identical to what it was, so the Manage ?import=demo bootstrap —
  // the only other consumer — is untouched and does not pay for a query it does not use.
  // Same truck-selection rule as verify-signup: prefer one still in setup, else the oldest.
  if (req.nextUrl.searchParams.get('check') === 'truck') {
    // E2: this was the SECOND hand-written copy of the rule its own comment above says it shares with
    // verify-signup. Both now call the one helper, so they cannot drift. Response shape unchanged.
    const truck = await resolveOperatorTruck(supabase, operator.id)
    // Phase 2C: + the signup country's phone copy, which the page words its phone box from.
    // (The phone copy that rode here in Phase 2C now comes per country from /api/setup/countries.)
    return NextResponse.json({ ok: true, truck: truck ? { dashboard_token: truck.dashboard_token } : null })
  }

  // Query the claimed session WITHOUT the extraction filter, so we can tell three cases apart. The old
  // query folded `.not('extraction','is',null)` into the same statement, which made "no claimed demo" and
  // "claimed demo whose payload is gone" both return null — indistinguishable, so the bootstrap could only
  // ever show a silent blank upload. `reason` is the signal; status stays 200 (a missing demo isn't a
  // failure). null extraction is a REAL condition now that persistExtraction exists: the demo was swept
  // (truck_id → trucks is ON DELETE CASCADE), predates the migration, or the best-effort persist failed.
  const { data: session } = await supabase
    .from('demo_sessions')
    .select('truck_id, extraction, extraction_source, menu_carry_status')
    .eq('claimed_by_operator_id', operator.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!session) {
    // This operator did not come from a demo (or the claim never landed). Nothing to say — a normal upload
    // is the correct, unremarkable experience.
    return NextResponse.json({ ok: true, extraction: null, reason: 'no_claim' })
  }
  // 🔴 A SAMPLE MENU MUST NEVER LAND ON A REAL TRUCK. If the demo they converted from was a Pizza/Burger/
  // Curry template (extraction_source = 'template'), the stored payload is NEVER returned here under any
  // circumstance. That is unchanged and must stay. (The return path still uses it — that is a different
  // surface; see /api/demo/return.)
  //
  // ── B1: 'template_withheld' IS ITS OWN REASON, SPLIT OUT OF 'no_extraction' ──────────────────────
  // Both cases return extraction:null, but they are NOT the same event and folding them together made
  // the client say something false. 'no_extraction' means the payload is GONE — swept, pre-migration, or
  // the best-effort persist failed — and telling the operator "your demo menu is no longer available" is
  // honest. 'template_withheld' means the payload is intact and we are DELIBERATELY not giving it to
  // them, because it was a sample and was never theirs. Reporting a deliberate withholding as a loss
  // apologised for something that had not happened, on every single sample signup.
  // ── demo-claim-2: 'carried_over' — THE MENU IS ALREADY ON THE TRUCK ─────────────────────────────────────
  // create_truck committed it server-side (lib/demo-menu-carry.ts). Handing the extraction back now would put the
  // "Use the menu from your demo?" offer in front of a menu that is already there — and accepting it re-commits with
  // clearFirst, WIPING whatever they have edited since. So once the carry-over is 'done' the payload is withheld and
  // the bootstrap stands down. Any other status ('started' that never finished, 'failed', or none) still returns it:
  // the offer is the fallback, and its clearFirst re-commit repairs whatever a failed attempt left.
  if (session.menu_carry_status === 'done') {
    return NextResponse.json({ ok: true, extraction: null, reason: 'carried_over' })
  }
  if (!session.extraction) {
    return NextResponse.json({ ok: true, extraction: null, reason: 'no_extraction' })
  }
  if (session.extraction_source === 'template') {
    return NextResponse.json({ ok: true, extraction: null, reason: 'template_withheld' })
  }

  // demo-email-fixes (23 December 2026, open item 125): the same price rule as the server-side carry — the demo's prices only into a truck
  // in the demo truck's currency, else every price 0. The truck is the one this operator is sent to.
  const target = await resolveOperatorTruck(supabase, operator.id)
  const { data: targetRow } = target
    ? await supabase.from('trucks').select('currency').eq('dashboard_token', target.dashboard_token).maybeSingle()
    : { data: null }
  const priced = carryPricesOf(session.extraction, await demoTruckCurrency(supabase, String(session.truck_id)), (targetRow as { currency?: string | null } | null)?.currency ?? null)
  return NextResponse.json({ ok: true, extraction: priced.extraction })
}

