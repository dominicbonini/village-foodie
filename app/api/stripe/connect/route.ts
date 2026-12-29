// app/api/stripe/connect/route.ts
// The operator-facing Connect endpoint: create the account, mint an Account Session, reconcile readiness.
//
// ── 🔴 OWNER FOR EVERYTHING; PLATFORM ADMIN FOR READS ONLY ─────────────────────────────────────────
// The Payments tab is owner-only in the UI, but a tab filter is a rendering decision and this route is
// reachable without it. So every action re-derives the caller server-side: session user →
// `operators.auth_user_id` → is this truck's `operator_id`? A manager or staff member holding the
// dashboard token gets a 403, not a connected account.
// ⚠️ SINCE 13 AUGUST 2026 A PLATFORM ADMIN (`operators.is_admin`, via lib/auth/admin's `verifyAdmin`)
// may ALSO reach this route — but for `status` and `requirements` ONLY, so support can see exactly what
// an operator sees. `create_account` and `account_session` stay owner-only: one is irreversible and the
// other opens Stripe's own bank-details-and-ID form. Seeing is not pressing.
// ⚠️ NOTHING ABOUT THE OWNER PATH CHANGED. `requireOwner` is attempted first and unmodified; the admin
// fallback runs only after it has refused, and `truck_users` is still consulted nowhere in this file.
// ⚠️ The account is created against the OPERATOR, so the truck token is only ever an authentication
// device here. What gets written is `operators.stripe_account_id` for the truck's `operator_id`.
//
// ── 🔴 THE MODE IS THE KEY'S MODE ──────────────────────────────────────────────────────────────────
// Every path goes through lib/stripe/connect.ts, which USED TO REFUSE a key that was not `sk_test_` and
// no longer does. An account created here is live when STRIPE_SECRET_KEY is live, and the mode is not
// assumed from that — it is READ BACK off the created account, below, and written to
// `operators.stripe_account_livemode` in the same statement as the id.
//
// ── ⚠️ NOTHING HERE TOUCHES THE PAYMENT LEDGER ─────────────────────────────────────────────────────
// No `order_payments` write, no `recordCollectionPayment`, no resolver, no setting. Connect onboarding
// and the in-person ledger are separate systems that will meet later, at the PaymentIntent — which is
// explicitly not this pass.
import { translatorFor } from '@/lib/i18n/translator'
import { localeForTruck } from '@/lib/i18n/server-locale'
import '@/lib/i18n/catalog/errorsManage'
import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
// mondo-payments-1 (29 December 2026): the caller is found the way Manage finds it — cookie, then the native app's Bearer.
import { resolveCallerId } from '@/lib/truck-access'
import '@/lib/i18n/catalog/managePayments'
// ⚠️ THE CANONICAL PLATFORM-ADMIN CHECK, NOT A NEW ONE. Authority is `operators.is_admin`; the same
// function gates the admin console and the /landing preview. Its own header says "Do not fork this".
import { verifyAdmin } from '@/lib/auth/admin'
import {
  createConnectedAccount, createAccountSession, readAccountReadiness,
  readAccountPosture, postureMismatches, readAccountRequirements,
  registerPaymentMethodDomains, platformKeyLivemode,
} from '@/lib/stripe/connect'

/** Who is asking. `operatorId` is ALWAYS the TRUCK's operator — the account being read or written —
 *  never the caller's own, which for a platform admin is a different row entirely. */
type Ctx = { operatorId: string; email: string | null; country: string | null; viewer: Viewer }

/** 🔴 TWO CALLERS, AND ONLY ONE OF THEM MAY ACT.
 *  'owner'          — the operator whose bank account this is. Unchanged: everything.
 *  'platform_admin' — operators.is_admin, supporting a truck. READ ONLY. See the action gate below. */
type Viewer = 'owner' | 'platform_admin'

/** Actions a platform admin may perform. Everything absent from this set is owner-only.
 *  ⚠️ AN ALLOW-LIST, NOT A DENY-LIST, DELIBERATELY: a new action added later is owner-only by default,
 *  which is the safe direction to be wrong in. */
const ADMIN_READABLE_ACTIONS = new Set(['status', 'requirements'])

/** Resolve the calling user and prove they OWN this truck. Returns null for everyone else.
 *  ⚠️ NO PIN CHECK, DELIBERATELY. The dashboard PIN is a SHARED secret that gates the token; this route
 *  requires something strictly stronger — a logged-in session whose `operators` row IS this truck's
 *  `operator_id`. Adding a PIN test on top would not raise the bar, and it WOULD break every call from
 *  Manage, which authenticates by session and holds no PIN. */
async function requireOwner(token: string, req: NextRequest): Promise<Ctx | null> {
  // ⚠️ `country` is read here ONLY because Accounts v2 requires it at creation — see the note on
  // createConnectedAccount. The account belongs to the OPERATOR, so the authenticating truck's country
  // is the only country signal available at this point; every truck row is 'GB' today.
  const { data: truck } = await supabase
    .from('trucks')
    .select('id, operator_id, country')
    .eq('dashboard_token', token)
    .single()
  if (!truck) return null
  if (!truck.operator_id) return null

  // 🔴 mondo-payments-1 (29 December 2026): COOKIE, THEN BEARER. This read the cookie only, so in the native app — whose
  // session lives in Preferences and reaches the server as `Authorization: Bearer` (lib/native/session.ts) — the truck's
  // REAL owner was refused with a bare "Unauthorised" while Manage (which reads both) showed them the Payments tab.
  // The owner test below is unchanged: the caller's `operators` row must BE this truck's `operator_id`.
  const userId = await resolveCallerId(supabase, req)
  if (!userId) return null

  const { data: sessionOperator } = await supabase
    .from('operators')
    .select('id, email')
    .eq('auth_user_id', userId)
    .maybeSingle()
  // 🔴 OWNERSHIP, not membership. `truck_users` role is deliberately NOT consulted: a 'manager' row
  // would satisfy a membership test and must not reach account creation.
  if (!sessionOperator || sessionOperator.id !== truck.operator_id) return null
  return {
    operatorId: sessionOperator.id,
    email: sessionOperator.email ?? null,
    country: truck.country ?? null,
    viewer: 'owner',
  }
}

/**
 * 🔴 THE PLATFORM-ADMIN FALLBACK. READ-ONLY, AND IT DOES NOT TOUCH `requireOwner`.
 *
 * Tried only AFTER `requireOwner` has already returned null, so nothing about the owner path changes and
 * no non-admin gains anything. `truck_users` is still never consulted anywhere in this file: a 'manager'
 * or 'staff' row grants nothing here, exactly as before.
 *
 * ⚠️ IT REUSES `verifyAdmin` FROM lib/auth/admin — the SAME check the admin console and the /landing gate
 * use, whose authority is `operators.is_admin`. No second notion of admin is introduced, and `req` is
 * passed so the native app's Bearer path works identically to the web's cookie path.
 *
 * 🔴 `operatorId` IS THE TRUCK'S OPERATOR, NOT THE ADMIN'S. This is the whole subtlety. `requireOwner`
 * can return the session operator's id because for an owner the two are equal by definition; for an admin
 * they are DIFFERENT ROWS, and returning the admin's own id here would have made `status` read and cache
 * readiness against the admin's Stripe account while displaying it as the truck's. Wrong data, silently.
 *
 * ⚠️ `email` IS NULL, DELIBERATELY. The only consumer is `createConnectedAccount`, which an admin may not
 * reach — so there is no value to supply and no reason to carry the operator's address into a context
 * that must never create anything.
 */
async function requirePlatformAdmin(token: string, req: NextRequest): Promise<Ctx | null> {
  const { data: truck } = await supabase
    .from('trucks')
    .select('id, operator_id, country')
    .eq('dashboard_token', token)
    .single()
  if (!truck) return null
  if (!truck.operator_id) return null
  if (!(await verifyAdmin(req))) return null
  return {
    operatorId: truck.operator_id,
    email: null,
    country: truck.country ?? null,
    viewer: 'platform_admin',
  }
}

/** Write the readiness cache. ⚠️ Stripe is the truth; this only ever mirrors a value just read from it. */
async function cacheReadiness(operatorId: string, chargesEnabled: boolean) {
  await supabase
    .from('operators')
    .update({ stripe_charges_enabled: chargesEnabled, stripe_account_synced_at: new Date().toISOString() })
    .eq('id', operatorId)
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Bad JSON' }, { status: 400 }) }

  const token = typeof body.token === 'string' ? body.token : null
  const action = typeof body.action === 'string' ? body.action : null
  if (!token || !action) return NextResponse.json({ error: 'Missing token or action' }, { status: 400 })

  // ── 🔴 OWNER FIRST, ADMIN SECOND, AND THE ORDER IS LOAD-BEARING ─────────────────────────────────
  // `requireOwner` is attempted unchanged and unweakened. Only when it refuses is the platform-admin
  // fallback tried, so an owner's context is never replaced by an admin's and nobody who is neither
  // gains anything. A `truck_users` membership still grants nothing on this route.
  const ctx = (await requireOwner(token, req)) ?? (await requirePlatformAdmin(token, req))
  if (!ctx) {
    // ⚠️ THE CODE IS NEW; THE STATUS IS NOT. Still 403, still the same shape — but the client can now
    // tell a permissions answer from a configuration one instead of rendering both as "not configured".
    // mondo-payments-1 (29 December 2026): the words are no longer a bare "Unauthorised" — it is the tab's own
    // "Only the truck's owner can set up payments", in the truck's language. It names no one: whoever holds only the
    // token learns nothing about the owner. The tab adds the owner's shortened email itself, from what Manage already has.
    const { data: refused } = await supabase.from('trucks').select('country').eq('dashboard_token', token).maybeSingle()
    const words = translatorFor(await localeForTruck({ country: refused?.country ?? null }), 'managePayments')
    return NextResponse.json({ error: words('permission.title'), code: 'NOT_PERMITTED' }, { status: 403 })
  }

  // ── 🔴 SEEING IS NOT PRESSING. THE ADMIN ALLOW-LIST IS ENFORCED HERE, ONCE, FOR EVERY ACTION. ────
  // `create_account` creates a REAL connected account that cannot be deleted and binds this operator's
  // business to Stripe; `account_session` mints the secret that mounts Stripe's own form asking for
  // BANK DETAILS AND PHOTO ID. Neither is a thing a platform admin may do on someone's behalf, however
  // convenient it would be during support — the operator is the one entering into that relationship.
  // Reads carry no such weight, so `status` and `requirements` are allowed.
  if (ctx.viewer === 'platform_admin' && !ADMIN_READABLE_ACTIONS.has(action)) {
    console.warn(`[stripe/connect] admin READ-ONLY refusal action=${action} operator=${ctx.operatorId}`)
    return NextResponse.json(
      { error: 'Only the truck\'s owner can do this', code: 'ADMIN_READ_ONLY' },
      { status: 403 },
    )
  }

  // languages-1 (22 October 2026): this route's refusals in the truck's language (`errorsManage`; en-GB exactly as before). The
  // screen shows `error` as it is, so it is worded here; the shape of every body is unchanged.
  const routeWords = async (code: 'stripe_account_not_saved' | 'stripe_no_account' | 'stripe_request_failed') =>
    translatorFor(await localeForTruck({ country: ctx.country }), 'errorsManage')(code)

  const { data: operator } = await supabase
    .from('operators')
    .select('id, stripe_account_id, stripe_charges_enabled, stripe_account_synced_at')
    .eq('id', ctx.operatorId)
    .single()

  try {
    // ── STATUS ── the tab's own read, and the reconcile-on-open.
    // 🔴 RECONCILE READS STRIPE, it does not trust the cache. The cached value exists so a render need
    // not block on an API call; the point of opening the tab is to find out whether it is still true.
    if (action === 'status') {
      if (!operator?.stripe_account_id) {
        return NextResponse.json({
          accountId: null, chargesEnabled: false, syncedAt: null,
          detailsSubmitted: false, cardPaymentsStatus: null,
          // ⚠️ ADDITIVE. The tab needs to know WHO IS LOOKING so it can hide controls that are not this
          // viewer's to press. Every existing field is unchanged; an older client ignoring this reads
          // exactly what it read before.
          viewer: ctx.viewer,
          // ── 🔴 THE SERVER'S OWN KEY MODE. THE ONE THE ACCOUNT WOULD BE CREATED WITH. ────────────
          // `true` for sk_live_, `false` for sk_test_, `null` for neither — platformKeyLivemode() refuses
          // to guess. It is sent because the CLIENT CANNOT WORK IT OUT: the browser holds only the
          // publishable key, which is inlined at BUILD time while this is read PER REQUEST. Those two
          // are exactly what can drift apart, so the comparison needs one value from each side.
          livemode: platformKeyLivemode(),
        })
      }
      // ⚠️ `detailsSubmitted` and `cardPaymentsStatus` are read for the tab's STATE MACHINE, not for the
      // money gate. Only `chargesEnabled` is cached below; the other two are per-request and are never
      // written to the database, because a stale "Stripe is checking" is worse than no answer.
      const { chargesEnabled, detailsSubmitted, cardPaymentsStatus } =
        await readAccountReadiness(operator.stripe_account_id)
      if (chargesEnabled !== operator.stripe_charges_enabled) {
        // The cache was wrong. This is the expected case immediately after onboarding completes, and the
        // interesting case when it flips back to false — see the report's customer-facing decision.
        console.log(
          `[stripe/connect] readiness drift for operator=${ctx.operatorId} account=${operator.stripe_account_id}: ` +
          `cached=${operator.stripe_charges_enabled} stripe=${chargesEnabled} — writing Stripe's value`,
        )
      }
      await cacheReadiness(ctx.operatorId, chargesEnabled)
      return NextResponse.json({
        accountId: operator.stripe_account_id,
        chargesEnabled,
        syncedAt: new Date().toISOString(),
        detailsSubmitted,
        cardPaymentsStatus,
        viewer: ctx.viewer,
        livemode: platformKeyLivemode(),
      })
    }

    // ── REQUIREMENTS ── the Payments tab badge's only source.
    // ⚠️ SEPARATE FROM `status`, DELIBERATELY. `status` makes TWO Stripe calls and WRITES the readiness
    // cache; it is the tab's own reconcile-on-open and is far too heavy to run on every Manage page
    // load. This one makes a single v1 retrieve and writes nothing.
    // 🔴 NO ACCOUNT ⇒ NO STRIPE CALL AND NO BADGE. "Not connected" is not an outstanding requirement —
    // it is a feature the truck has not adopted, and Pay-at-Hatch is a complete way to trade. Badging
    // every unconnected truck would nag eleven of twelve about something they may never want. This
    // short-circuit is also why the endpoint costs nothing for those eleven.
    if (action === 'requirements') {
      if (!operator?.stripe_account_id) {
        return NextResponse.json({ connected: false, actionRequired: false })
      }
      const req = await readAccountRequirements(operator.stripe_account_id)
      if (req.actionRequired) {
        console.log(
          `[stripe/connect] requirements outstanding operator=${ctx.operatorId} account=${operator.stripe_account_id} ` +
          `currently_due=${req.currentlyDue.length} past_due=${req.pastDue.length} disabled_reason=${req.disabledReason ?? 'null'}`,
        )
      }
      return NextResponse.json({ connected: true, ...req })
    }

    // ── CREATE ACCOUNT ──
    // ⚠️ IDEMPOTENT BY READ, not by an idempotency key: if a row already carries an account we return it
    // rather than creating a second one. A duplicate `acct_…` cannot be merged or deleted, so the cheap
    // guard is worth more here than anywhere else.
    if (action === 'create_account') {
      if (operator?.stripe_account_id) {
        return NextResponse.json({ accountId: operator.stripe_account_id, alreadyExisted: true })
      }
      const account = await createConnectedAccount({
        email: ctx.email,
        country: ctx.country,
        businessUrl: null,
      })

      // ── 🔴 PERSIST FIRST. NOTHING GOES BETWEEN THE CREATE AND THIS WRITE. ───────────────────────
      // The account already exists at Stripe by this line and CANNOT BE DELETED. If the id is not
      // recorded, the operator row points at nothing and the whole downstream chain is a silent no-op:
      // the v1 `account.updated` webhook matches on `operators.stripe_account_id` and would find zero
      // rows, so readiness would never update and the failure would look like nothing happening.
      // ⚠️ The posture verification below is deliberately AFTER this — it is a check, and a check must
      // never be the reason an account id is lost.
      // ── 🔴 THE ACCOUNT'S MODE, READ OFF STRIPE'S OWN OBJECT — NOT INFERRED FROM OUR KEY ────────────
      // The v2 Account object carries `livemode: boolean` as a NON-OPTIONAL field — "Has the value `true`
      // if the object exists in live mode or the value `false` if the object exists in test mode". So the
      // mode is READ BACK, exactly as the posture is read back below, rather than assumed from the key
      // that made the call. A 200 on the create is not evidence about what landed.
      //
      // ⚠️ WHY DERIVING A MODE WOULD BE LEGITIMATE HERE, WHILE IT IS FORBIDDEN FOR A WEBHOOK EVENT.
      // Not a double standard — two different kinds of fact:
      //   AN ACCOUNT'S MODE IS A PROPERTY OF THE KEY THAT CREATED IT. A test key creates a test account
      //   and can create nothing else, and the account cannot later change mode. The key would be a sound
      //   source; the object agreeing with it is confirmation, not coincidence.
      //   AN EVENT'S MODE IS A PROPERTY OF THE EVENT. A production Connect webhook URL receives BOTH live
      //   and test events by design, so neither the endpoint nor the key says anything about a callback
      //   that arrived unbidden — which is why order_payments.livemode and stripe_webhook_events.livemode
      //   are copied verbatim from the event and may never be inferred.
      // The object is authoritative and is used; the fallback below exists only so a shape change cannot
      // silently write NULL, which the consumers read as "no connected account".
      const accountLivemode =
        typeof (account as { livemode?: unknown }).livemode === 'boolean'
          ? (account as { livemode: boolean }).livemode
          : !process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')
      const { error } = await supabase
        .from('operators')
        .update({
          stripe_account_id: account.id,
          // 🔴 WRITTEN IN THE SAME STATEMENT AS THE ID, DELIBERATELY. An account id without its mode is
          // exactly the state this column exists to end: the id is recorded, the payments arrive, and
          // nothing can classify them. One statement means the pair can never be half-written.
          stripe_account_livemode: accountLivemode,
          stripe_account_synced_at: new Date().toISOString(),
        })
        .eq('id', ctx.operatorId)
      if (error) {
        // 🔴 THE ACCOUNT EXISTS AT STRIPE AND WE FAILED TO RECORD IT. Say so loudly with the id: it is
        // recoverable by hand and unrecoverable if this line is the only place the id ever appeared.
        console.error(
          `[stripe/connect] ACCOUNT CREATED BUT NOT PERSISTED — operator=${ctx.operatorId} account=${account.id} ` +
          `— record it by hand before retrying, or a second account will be created:`, error.message,
        )
        return NextResponse.json({ error: await routeWords('stripe_account_not_saved') }, { status: 500 })
      }
      // 🔴 `livemode` IS ON THE LINE, AND NOW IT IS THE ONLY PLACE THE MODE OF A NEW ACCOUNT IS STATED.
      // It must AGREE WITH THE KEY THAT MADE THE CALL: a `livemode` that disagrees with STRIPE_SECRET_KEY
      // means the object read back is not the object we think we created, and no truck should be trading
      // on it. Nothing here refuses on that basis, because Stripe is the authority and it answered — but
      // a disagreement on this line is a first-class incident, not a curiosity.
      console.log(`[stripe/connect] account created operator=${ctx.operatorId} account=${account.id} livemode=${accountLivemode}`)

      // ── 🔴 READ THE POSTURE BACK. NEVER INFER IT FROM WHAT WAS SENT. ───────────────────────────
      // `requirements_collector` is COMPUTED by Stripe and is never sent, so it can only be checked this
      // way; and `fees_collector` is the property that has inverted between API versions twice, where a
      // wrong value means HatchGrab silently pays every truck's Stripe fees. A 200 from the create call
      // is not evidence that the commercial position landed.
      // ⚠️ BEST-EFFORT AND NON-FATAL, DELIBERATELY. The account exists and is already recorded; failing
      // the request now would strand the operator without changing anything at Stripe. A mismatch is a
      // HatchGrab problem to fix by hand, so it is shouted into the log rather than shown to the truck.
      try {
        const posture = await readAccountPosture(account.id)
        const mismatches = postureMismatches(posture)
        if (mismatches.length) {
          console.error(
            `[stripe/connect] 🔴 POSTURE MISMATCH on account=${account.id} operator=${ctx.operatorId} — ` +
            `THE ACCOUNT WAS CREATED WITH A DIFFERENT COMMERCIAL POSITION THAN INTENDED. ` +
            `${mismatches.join('; ')}. ` +
            `If feesCollector is not 'stripe', HATCHGRAB IS PAYING THIS TRUCK'S STRIPE FEES. ` +
            `The account cannot be deleted — resolve it in the Stripe Dashboard.`,
          )
        } else {
          console.log(
            `[stripe/connect] posture verified account=${account.id} dashboard=${posture.dashboard} ` +
            `fees=${posture.feesCollector} losses=${posture.lossesCollector} ` +
            `requirements=${posture.requirementsCollector}`,
          )
        }
      } catch (postureErr) {
        console.error(
          `[stripe/connect] could not READ BACK posture for account=${account.id} — the account exists ` +
          `and is recorded, but its commercial position is UNVERIFIED:`,
          postureErr instanceof Error ? postureErr.message : postureErr,
        )
      }
      // ── 🔴 REGISTER THE PAYMENT METHOD DOMAIN ON THE NEW ACCOUNT. ONCE, HERE, AND NOWHERE ELSE. ──
      // This is what makes Apple Pay and Google Pay render in the Payment Element. It is per-CONNECTED-
      // ACCOUNT because these are direct charges — the truck is the merchant of record — and registering
      // the domain on the platform does nothing for them. See the header on registerPaymentMethodDomains.
      //
      // 🔴 IT RUNS HERE BECAUSE THIS IS THE ONLY PLACE AN ACCOUNT COMES INTO EXISTENCE. `create_account`
      // returns early when `operator.stripe_account_id` is already set, so this cannot fire twice for one
      // truck through the normal flow — and the helper is idempotent anyway, so a hand-run or a retry is
      // a pair of reads and no writes.
      // ⚠️ A TRUCK ONBOARDED BEFORE THIS EXISTED HAS NO REGISTRATION AND NO WALLETS, SILENTLY. That is a
      // one-off backfill per account; see scripts/register-payment-domain.cjs.
      //
      // ⚠️ AFTER the persist and after the posture read, deliberately: those two decide whether the
      // operator has a usable account and whether HatchGrab is paying their fees. This decides whether a
      // wallet button appears. It is last because it matters least.
      // 🔴 NON-FATAL, AND IT CANNOT THROW — registerPaymentMethodDomains captures every failure into its
      // result rows. Onboarding must never break over a wallet: the account already exists at Stripe and
      // cannot be deleted, so failing the request now would strand the operator without undoing anything.
      // A truck with no wallet registration still takes cards perfectly well.
      const domainResults = await registerPaymentMethodDomains(account.id)
      for (const r of domainResults) {
        if (r.status === 'failed') {
          console.error(
            `[stripe/connect] 🔴 PAYMENT METHOD DOMAIN NOT REGISTERED — account=${account.id} ` +
            `domain=${r.domain}: ${r.detail}. The account is FINE and can take cards; Apple Pay and ` +
            `Google Pay will NOT appear for this truck until it is registered by hand ` +
            `(scripts/register-payment-domain.cjs).`,
          )
        } else {
          console.log(
            `[stripe/connect] payment method domain ${r.status} account=${account.id} domain=${r.domain} ` +
            `applePay=${r.applePay ?? 'unknown'} googlePay=${r.googlePay ?? 'unknown'}`,
          )
        }
      }

      // Readiness is NOT assumed here. A brand-new account is not `charges_enabled`, and the column's
      // default false already says so.
      return NextResponse.json({ accountId: account.id, alreadyExisted: false })
    }

    // ── ACCOUNT SESSION ── the client secret the embedded components mount against.
    // ⚠️ A FRESH SESSION EVERY CALL, per the docs: Connect.js re-invokes fetchClientSecret when the
    // session expires, so returning a cached secret would hand back a dead one on a long-lived tab.
    if (action === 'account_session') {
      if (!operator?.stripe_account_id) {
        return NextResponse.json({ error: await routeWords('stripe_no_account') }, { status: 409 })
      }
      const session = await createAccountSession(operator.stripe_account_id)
      return NextResponse.json({ clientSecret: session.client_secret })
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
  } catch (err) {
    // A missing STRIPE_SECRET_KEY throws through here, which is intended: a misconfigured key must
    // surface as a refusal the operator can see, not a silent no-op.
    const message = err instanceof Error ? err.message : await routeWords('stripe_request_failed')
    console.error(`[stripe/connect] action=${action} operator=${ctx.operatorId} FAILED:`, message)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
