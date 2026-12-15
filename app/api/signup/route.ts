// app/api/signup/route.ts
// Self-serve account creation (spec Phase 4, step 14). Creates the auth user + operators row and NOTHING
// ELSE — the truck is created at the END of the identity step, not here (see /api/setup).
//
// ── WHY NO TRUCK HERE ──────────────────────────────────────────────────────────────────────────────
// For an operator truck `id` IS the name-slug (provision-truck.ts: operatorIdentity → createSlug(name)),
// it is the public order URL, and it is referenced by ~26 tables. Creating a truck before a name exists
// means either a permanent random slug on their printed QR code, or a 26-table rename migration per
// signup. Deferring one screen costs nothing and avoids both.
//
// ── ADMIN-GATED UNTIL EXPLICITLY OPENED ────────────────────────────────────────────────────────────
// Public signup ships OFF. `SIGNUP_PUBLIC=true` opens it; until then only an admin session may create an
// account, so the whole path — real inbox, real verification email, real wizard — can be exercised before
// the first real prospect meets it. Enforced SERVER-SIDE: the page's UI state is a courtesy, this is the gate.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomBytes } from 'crypto'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { signupRatelimit, signupEmailRatelimit } from '@/lib/ratelimit'
import { sendSignupVerificationEmail, firstNameFrom } from '@/lib/email-signup'
import { isDemoIdentifier } from '@/lib/demo'
import { recordDemoEvent } from '@/lib/demo-events'
import { isAdminRequest } from '@/lib/demo-guard'   // demo-kitchen-2: an admin's own steps are not counted
// Language Phase 1c: a refusal of ours is `{ ok: false, error, …, code, params }` (lib/i18n/onboarding-errors.ts).
// Signup asks for no country, so its words are en-GB. ⚠️ Supabase's own message (a refused createUser) is passed on
// as it came, without a code.
import { onboardingErrorBody, type OnboardingErrorCode, type OnboardingErrorParams } from '@/lib/i18n/onboarding-errors'
import { DEFAULT_LOCALE, LOCALES } from '@/lib/i18n/locales'
import { localeForTruck, localeForOperator } from '@/lib/i18n/server-locale'
import { visitorCountryCodeOf } from '@/lib/visitor-country'
// Which document they agreed to — the documents' own version (lib/legal.ts TERMS_VERSION), not typed here: it went stale
// here once. Accounts that signed up under 'holding-2026-07-23' are still queryable by that value for re-consent.
import { TERMS_VERSION } from '@/lib/legal'
import { recordRedemption } from '@/lib/partner-codes-server'   // partners-2

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

/** 30, not 7. The verification copy deliberately says this is not urgent, an operator may take weeks
 *  over their menu, and there is NO resend path yet — so a short window strands them silently. */
const VERIFY_TTL_DAYS = 30
const MIN_PASSWORD = 8

/** `{ ok: false, error, …extra, code, params }` with the given status. */
function refuse(code: OnboardingErrorCode, status: number, params: OnboardingErrorParams = {}, extra?: Record<string, unknown>) {
  return NextResponse.json({ ok: false, ...onboardingErrorBody(DEFAULT_LOCALE, code, params, extra) }, { status })
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  if (!body) return refuse('bad_request', 400)

  const email = String(body.email ?? '').trim().toLowerCase()
  const password = String(body.password ?? '')
  const marketingOptIn = body.marketing_opt_in === true
  const demoToken = typeof body.demo === 'string' ? body.demo : null
  // emails-i18n-1: the sign-up page's language (a known locale only), for the verification email.
  const pageLocale = typeof body.locale === 'string' && (LOCALES as readonly string[]).includes(body.locale) ? body.locale : null
  // ── J2: THE SIGNUP PROMO CODE ────────────────────────────────────────────────────────────────────
  // Trimmed and length-capped, otherwise stored EXACTLY as typed — case and all. There is no list to
  // check it against and no validation of any kind by design: a code is a marketing artifact, and
  // nothing about it may stand between an operator and an account. An unrecognised code is a recorded
  // fact, not an error. 40 chars is a bound on abuse (the column is text), not a format rule.
  const signupPromoCode = String(body.signup_code ?? '').trim().slice(0, 40) || null
  // ── V1: FIRST AND LAST NAME, AS TYPED ────────────────────────────────────────────────────────────
  // 🔴 NEVER DERIVED FROM EACH OTHER OR FROM `name`. The wizard asks for two fields precisely so that
  // no split has to be guessed; reconstructing one from the other here would reintroduce the guess.
  // Optional on the wire: /signup (the plain page) does not collect them and must keep working.
  const firstName = String(body.first_name ?? '').trim().slice(0, 80) || null
  const lastName = String(body.last_name ?? '').trim().slice(0, 80) || null

  if (!email.includes('@') || email.length > 254) {
    return refuse('email_invalid', 400)
  }
  if (password.length < MIN_PASSWORD) {
    return refuse('password_too_short', 400, { min: MIN_PASSWORD })
  }

  // ── GATE ────────────────────────────────────────────────────────────────────────────────────────
  if (process.env.SIGNUP_PUBLIC !== 'true') {
    const supabaseAuth = await createSupabaseServerClient()
    const { data: { user } } = await supabaseAuth.auth.getUser()
    const { data: caller } = user
      ? await supabase.from('operators').select('is_admin').eq('auth_user_id', user.id).maybeSingle()
      : { data: null }
    if (!caller?.is_admin) {
      return refuse('signup_closed', 403)
    }
  }

  // ── RATE LIMITS: two dimensions, two different attacks ──────────────────────────────────────────
  // Per-IP protects our costs and Brevo's shared daily cap (whose first casualty when exhausted is order
  // confirmations for LIVE trucks). Per-EMAIL protects a third party from having their inbox filled with
  // verification mail by someone who simply rotates IP. Fail-OPEN if the limiter is unreachable — the
  // limiter being down must not stop legitimate signups.
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
    const [byIp, byEmail] = await Promise.all([
      signupRatelimit.limit(`ip:${ip}`),
      signupEmailRatelimit.limit(`email:${email}`),
    ])
    if (!byIp.success || !byEmail.success) {
      return refuse('too_many_attempts', 429)
    }
  } catch { /* limiter unavailable → allow */ }

  // ── CREATE THE AUTH USER ────────────────────────────────────────────────────────────────────────
  // email_confirm:true mirrors the existing admin path — they can sign in immediately. Our OWN verification
  // (below) is separate and non-blocking; it gates GO-LIVE, not access (spec O11).
  // must_change_password:false — they chose this password. The admin path sets it true because it issues a
  // temporary one; copying that here would force a reset on a password they just typed.
  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { must_change_password: false },
  })

  if (authError || !authData?.user) {
    // Supabase's own message, when it gave one — passed on as it came. Without one, our sentence (with a code).
    const msg = authError?.message
    // Existing account: we tell them plainly. This leaks that the address is registered — accepted
    // deliberately (near-universal in B2B signup), because the alternative punishes the far commoner case
    // of someone who forgot they already have an account.
    if (msg != null && /already|registered|exists/i.test(msg)) {
      return refuse('account_exists', 409, {}, { existing: true })
    }
    if (msg != null) return NextResponse.json({ ok: false, error: msg }, { status: 400 })
    return refuse('account_create_failed', 400)
  }

  const authUserId = authData.user.id

  // ── CREATE THE OPERATOR ROW, OR UNDO THE AUTH USER ──────────────────────────────────────────────
  // 🔴 COMPENSATING DELETE. An auth user with no operators row can sign in while the app cannot find them
  // — an unusable account that looks like ours breaking, from which they cannot recover. Deleting is safe
  // here and ONLY here: the user is seconds old and owns nothing, so this turns a broken state into
  // "nothing happened", which is a state they can simply retry from.
  // If the delete ITSELF fails, /api/auth/post-login repairs on next login.
  // ── V1: `name` IS DERIVED FROM THE TWO FIELDS, NOT THE OTHER WAY ROUND ──────────────────────────
  // operators.name still exists and is still written: /api/auth/me, the admin console, the Team tab and
  // truck_users all read it. It is now the two typed fields joined, and falls back to the email's local
  // part ONLY when they are absent — which is the /signup page, whose form has no name fields at all.
  const operatorName = [firstName, lastName].filter(Boolean).join(' ') || email.split('@')[0]
  const { data: operator, error: opError } = await supabase
    .from('operators')
    .insert({
      auth_user_id: authUserId,
      email,
      name: operatorName,
      // V1: written on the FIRST insert, so nothing has to backfill them and the verification email
      // (sent below, inside this same request) can use the real first name.
      first_name: firstName,
      last_name: lastName,
      terms_accepted_at: new Date().toISOString(),
      terms_version: TERMS_VERSION,
      marketing_opt_in: marketingOptIn,
    })
    .select('id')
    .single()

  if (opError || !operator) {
    const { error: undoError } = await supabase.auth.admin.deleteUser(authUserId)
    if (undoError) {
      console.error(`[signup] ORPHAN AUTH USER ${authUserId} — operators insert failed (${opError?.message}) ` +
        `and the compensating delete also failed (${undoError.message}). post-login will repair it.`)
    }
    return refuse('account_finish_failed', 500)
  }

  // ── J2: RECORD THE PROMO CODE — A SEPARATE, BEST-EFFORT WRITE ───────────────────────────────────
  // 🔴 DELIBERATELY NOT A FIELD ON THE INSERT ABOVE, AND THIS IS THE WHOLE J1 TOLERANCE STORY.
  // `operators.signup_promo_code` does not exist until the migration is run by hand, and this code
  // deploys to preview BEFORE that happens. PostgREST rejects an insert naming an unknown column with
  // PGRST204 and fails the WHOLE statement — so putting it in the insert would make every signup fail
  // its operators row, fire the compensating delete, and return "Could not finish creating your
  // account". A marketing field would have taken signup down.
  // As a separate UPDATE it cannot do that: the account already exists and is committed, the error is
  // logged, and the operator's signup completes exactly as if no code had been typed. When the
  // migration lands the same code starts working with no redeploy.
  if (signupPromoCode) {
    const { error: codeErr } = await supabase
      .from('operators').update({ signup_promo_code: signupPromoCode }).eq('id', operator.id)
    if (codeErr) {
      console.error(`[signup] promo code "${signupPromoCode}" NOT recorded for operator ${operator.id} ` +
        `— has 20260804_operators_signup_promo_code.sql been run? (${codeErr.message})`)
    }
  }
  // ── partners-2 (16 November 2026): A PARTNER CODE — the same field. If the code is a live partner code, the redemption is
  // recorded (lib/partner-codes-server.ts): its deal is applied when the truck is created (/api/setup create_truck), and the
  // truck is attributed to it. Best effort, like the line above: an unknown, expired or used-up code is simply not recorded,
  // and nothing here can fail the signup.
  if (signupPromoCode) await recordRedemption(supabase, operator.id, signupPromoCode)

  // ── CLAIM THE DEMO ──────────────────────────────────────────────────────────────────────────────
  // Marks which demo this account came from. Two jobs: it stops the cleanup job deleting a demo mid-
  // migration, and it is what the identity step reads to find the stored extraction to re-commit from.
  // Best-effort — a signup must never fail because a demo could not be linked.
  //
  // ⚠️ RUNS BEFORE THE EMAIL, and that ordering is now load-bearing: the verification copy names the
  // truck, and this is the ONLY place a name exists at signup. No truck is created here (see the
  // header) — so unless the account came from a demo there is nothing to name, and the copy falls back.
  let demoTruckName: string | null = null
  // Language Phase 1c: the verification email is written in the demo truck's language when the account came from
  // one; otherwise the locale is left out and lib/email-signup.ts writes it in en-GB.
  let demoLocale: string | undefined
  // 🔴 demo-2 (30 Oct 2026): BY TOKEN OR BY SLUG. The demo walkthrough (/try/<slug>) never holds the dashboard token —
  // it works from the slug the customer order page already shows — so "Start free" claims by slug. The truck's OWN id
  // must still be a demo, and a slug claim only takes a demo NOBODY has claimed yet (a slug is shared more widely than
  // a token: it is in the order page's address), so it can never move someone else's claimed menu to a new account.
  // ⛔ demo-kitchen-2: a token claim now takes only an unclaimed demo too (below).
  if (demoToken && isDemoIdentifier(demoToken)) {
    const byToken = await supabase
      .from('trucks').select('id, name, country').eq('dashboard_token', demoToken).maybeSingle()
    const bySlug = byToken.data ? null : await supabase
      .from('trucks').select('id, name, country').eq('slug', demoToken).maybeSingle()
    const demoTruck = byToken.data ?? bySlug?.data ?? null
    if (demoTruck && isDemoIdentifier(String(demoTruck.id))) {
      demoTruckName = (demoTruck.name ?? '').trim() || null
      demoLocale = await localeForTruck(demoTruck)
      // 🔴 demo-kitchen-2 (7 December 2026): A TOKEN CLAIM FOLLOWS THE SLUG RULE — unclaimed demos only, never over an
      // existing claim. A token used to overwrite one; since the walkthrough mounts the real kitchen screen, a demo's
      // token reaches the visitor's browser, so it is no stronger than the slug and must not be able to move someone
      // else's claimed demo (and with it the menu carry-over, lib/demo-menu-carry.ts) to a new account.
      await supabase.from('demo_sessions')
        .update({ claimed_by_operator_id: operator.id }).eq('truck_id', demoTruck.id).is('claimed_by_operator_id', null)
      // demo-kitchen-2: a signed-in admin's own test sign-up is not counted (lib/demo-guard).
      await recordDemoEvent(supabase, { demoId: String(demoTruck.id), event: 'signup_done', byAdmin: await isAdminRequest(req) })
    }
  }

  // ── VERIFICATION EMAIL — sent now, ENFORCED NOWHERE YET ─────────────────────────────────────────
  // Non-blocking by design: an inbox round-trip at the moment of highest intent costs conversions to solve
  // a problem that is not yet urgent (nothing is public during setup). Sent NOW because this is when the
  // address is freshest and a typo is most likely to be spotted.
  //
  // 🔴 CORRECTED — THIS COMMENT USED TO CLAIM lib/go-live-checks.ts MADE IT MATTER. IT DOES NOT.
  // As of 3 August 2026, `operator_email_verifications.verified_at` is WRITTEN (by
  // /api/auth/verify-signup) and READ BY NOTHING that gates anything. `checkGoLive` — the function that
  // defines the `email_unverified` issue — has ZERO call sites and lib/go-live-checks.ts is imported by
  // no file. So verification currently gates NO access, NO ordering, NO go-live and NO UI state; two
  // signups on 24 July with `verified_at` NULL and expired rows both produced fully working trucks.
  // The intent stands and the module is kept for it, but do not read this as a live control.
  const token = randomBytes(32).toString('hex')
  const expiresAt = new Date(Date.now() + VERIFY_TTL_DAYS * 86_400_000).toISOString()
  const { error: verifyErr } = await supabase.from('operator_email_verifications')
    .insert({ operator_id: operator.id, email, token, expires_at: expiresAt })

  if (verifyErr) {
    // Account is fine; only the verification record failed. Never fail the signup for it.
    console.error('[signup] verification row failed:', verifyErr.message)
  } else {
    const origin = req.nextUrl.origin
    const link = `${origin}/api/auth/verify-signup?token=${token}`
    // Never throws — email failure must not fail signup. The welcome email is NOT sent here; it goes
    // out when this link is clicked (/api/auth/verify-signup).
    await sendSignupVerificationEmail({
      to: email,
      // V1(e) THE FALLBACK CHAIN: the typed first_name → the first word of operators.name → "there".
      // firstNameFrom already supplies the last link.
      firstName: firstName ?? firstNameFrom(operatorName),
      truckName: demoTruckName,
      verifyUrl: link,
      // emails-i18n-1 (15 December 2026): the language the account was made in — the demo's when it came from one, else the sign-up
      // page's own (it sends it: ?lang= or the visitor's country, proxy.ts), else the visitor's country's. It used to be en-GB for
      // every sign-up without a demo. An English page gives English, exactly as before.
      locale: demoLocale ?? pageLocale ?? await localeForOperator(supabase, operator.id, await visitorCountryCodeOf(req)),
    })
  }

  return NextResponse.json({ ok: true, operatorId: operator.id })
}
