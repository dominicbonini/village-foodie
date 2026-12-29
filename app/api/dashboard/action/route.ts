// app/api/dashboard/action/route.ts

// delivery-1
import { isLoyaltyCode, resolveCheckoutReward, finaliseRedemption, LOYALTY_LINE_FIELDS, splitFreeUnit, finishFreeLine, choiceNamesByDish } from '@/lib/loyalty/checkout'   // loyalty-2 (+ loyalty-3: + Add order's reward)
import { loyaltyDashboardState, panelList, panelCustomer, panelOp, addOrderLookup } from '@/lib/loyalty/panel'   // loyalty-3
import { deliverySettingsOf, addressOf, addressOneLine, formatPostcode, phoneDeliveryFeeFor, maxEditedDeliveryFeeMinor, editedDeliveryFeeOf, windowHasRoom, lastReadyMins, deliveryTimeFor, hhmmToMins, minsToHhmm, windowStartMins } from '@/lib/delivery/rules'
import { eventKitchenCapacity, placeOrderInSlotLocked } from '@/lib/orders/place-in-slot'   // delivery-1c
import { buildCatConfigs } from '@/lib/prep-utils'   // delivery-1c
import { checkDeliveryArea } from '@/lib/delivery/geo'
import { openDeliveryCount, deliveryGate, eventWindowCounts, deliveryGeoFor, DELIVERY_EVENT_COLUMNS } from '@/lib/delivery/server'
import { parseDeliveryAddress, deliveryAddressOf, tidyPostcode, deliveryOneLineFor } from '@/lib/delivery/address'   // delivery-2
import { deliveryDueAt } from '@/lib/delivery/due'
import { getPlanCatalog } from '@/lib/plans-server'
import { eventTimeMins, eventEndMins } from '@/lib/event-window'
import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { formatConfirmationEmail, formatNewOrderEmail, sendConfirmationEmail, sendRefundEmail, cancellationPaymentSentence, notifyCustomer, formatOnItsWayEmail } from '@/lib/email'
import { moneyFormatForOrder, moneyFormatForTruck } from '@/lib/money-server'
import { truckTimeZone, truckTimeSettings } from '@/lib/truck-time'
import { getLocalDateInTz, getNowMinsInTz, addDaysYmd } from '@/lib/time-utils'
// events-overlap-2: the walk-up approval gate and the offline-replay move onto the overlapping approved event.
import { approvedOverlaps, overlapTarget, timesOverlap } from '@/lib/event-default'
// events-create-2: "Create event now" makes events exactly as Manage does.
import { insertTruckEvent, seedEventDeals, refreshEventCapacity } from '@/lib/events/create-event'
import type { ConflictEvent } from '@/lib/event-conflicts'
import { crossesMidnight, isUpcomingOrRunning, upcomingQueryFloor, clockMins } from '@/lib/event-window'
import { formatMajor } from '@/lib/money-format'
import { translatorFor, translatorLocale } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/errorsKitchen'
import { kitchenErrorBody, type KitchenErrorCode, type KitchenErrorParams } from '@/lib/i18n/kitchen-errors'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'
import { callerLocale } from '@/lib/i18n/caller-locale'   // security-tidy-1: a bad link's refusal in the page's language
// 🔴 THE ONE RESOLVER EVERY EMAIL IN THIS FILE ASKS. Four sites here used to print "Pay at the truck on
// collection" unconditionally — to customers whose card was held, and to customers already charged.
// None of them works the answer out for itself; they all call this. See lib/payments/email-payment-state.
import { resolveEmailPaymentState, resolveEmailPayment } from '@/lib/payments/email-payment-state'
// 🔴 THE SERVER-SIDE HALF OF "DO NOT COLLECT THIS AT THE HATCH". The order card hides the button; these
// two branches are what stops an offline replay, a stale board or the KDS booking the payment anyway.
// Same resolver the CARD HELD chip reads, so the button and the guard cannot disagree.
import { hasHeldAuthorisation } from '@/lib/payments/held-authorisation'
import { isDemoIdentifier } from '@/lib/demo'
import { recordDemoEvent } from '@/lib/demo-events'   // demo-kitchen-2: the walkthrough's kitchen steps
import { isAdminRequest } from '@/lib/demo-guard'   // demo-kitchen-2
import { isCompanionOrder } from '@/lib/demo-companion'   // demo-v3-1: the walkthrough's extra order is never counted
// events-create-2: the order-ready seed for new events is in lib/events/create-event.ts (the draft insert here is gone)
import { hasValidEventTimes } from '@/lib/time-utils'
import {
  addOrderToProductionSlot,
  removeOrderFromProductionSlot,
  moveSlotBooking,
  buildItemCatMap,
  normaliseOrderLines,
  deriveProductionSlot,
  rebuildProductionSlotUsage,
} from '@/lib/slot-bookings'
import { nextOrderId } from '@/lib/order-utils'
/* ⚠️ `loadPriceBook` IS NO LONGER IMPORTED HERE, AND THAT IS THE POINT: this route reaches it
 * through `loadEventPriceBook` (below), which is the ONE place the event-aware wrapper is
 * applied. An import of the raw book beside the wrapper is an invitation to call the wrong one. */
import { repriceOrder, toMinor, fromMinor, taxBookOf, type RepriceItem } from '@/lib/order-repricing'
import { lineTax, stampItems, stampDeals } from '@/lib/order-tax'   // france-vat-1
import { logOrderEvent } from '@/lib/audit/order-audit'   // france-records-1
import { receiptForOrderKey, receiptForRow } from '@/lib/receipt-server'   // france-receipts-1
import { franchiseApplies, franchiseRules, franchiseTaxBook } from '@/lib/receipt'   // france-receipts-1
import { splitLineNotes, withLineNotes, withSplitNotes } from '@/lib/line-notes'   // france-notes-1: every order row read here is merged (withLineNotes); every write splits
/** france-vat-1: the statuses after which an order is a finished record — refused by `edit` and `cancel`. */
const FINISHED_STATUSES = new Set(['collected', 'cancelled', 'rejected'])
// Phase 3: tax, tip and fees — the same engine and rules as the customer path (docs/phase-3-foundations-report.md).
import { computeOrderCharges, chargesForEdit, rulesForStoredOrder } from '@/lib/order-charges'
import { chargeSourceOf } from '@/lib/order-charge-lines'
import { loadChargeRules } from '@/lib/order-charge-rules'
/* 🔴 EVENT PRICING (§70, October 2026). The walk-up path prices NEW lines, so it prices at the
 * event; the edit path prices only what an edit ADDS, under price-lock. */
import { loadEventPriceBook, stampEditedLines } from '@/lib/event-pricing/read'
// 🔴 recalcOrderPayment IS THE ONLY WRITER OF orders.payment_status / amount_paid, and the edit handler
// is the only thing that moves the other side of `balance = total_minor - paid`. See the EDIT branch.
import { recordCollectionPayment, reverseCollectionPayment, recalcOrderPayment, readLedger } from '@/lib/payments/ledger'
import { captureOnConfirmation } from '@/lib/payments/capture'
// 🔴 EVERY REFUND GUARD LIVES IN THAT MODULE, NOT HERE. This route validates the request's shape and
// renders the outcome; the amount, the already-refunded figure and the fit are decided there.
import { refundOrder, REFUND_REASONS, refundCounterOnCancel } from '@/lib/payments/refund'
// till-pack-2: the guard's refusals as one 409, the actor's role behind a correction, an offline walk-up's device fingerprint.
import { isTillGuardError } from '@/lib/till/guard-errors'
import { tillRoleOf, tillHeadSeq, noteTillActor } from '@/lib/till/actor-role'
import { parseTillDevice } from '@/lib/till/device-fingerprint'
// 🔴 THE HOLD BEHIND A CANCELLED ORDER. Release only — it cannot capture and it refuses a captured order.
import { releaseHoldForTerminalOrder } from '@/lib/payments/release-hold'
// 🔴 THE REJECT PATH, EXTRACTED. It releases a card hold, so it must have exactly one implementation —
// see the module header. Nothing else calls it yet; that is why it was extracted before there is.
import { rejectOrder } from '@/lib/orders/reject-order'
import { resolveActor, resolveActorSafe, resolveActorSource } from '@/lib/audit/actor'
import { requireMember, type AuthGroup } from '@/lib/auth/require-member'   // dashboard-auth-2: the member gate (log mode)
/** dashboard-auth-2: which enforcement group each action belongs to (docs/dashboard-auth-1-report.md §5). Reads are
 *  throttled in the shadow log; an action not listed is group 2 (orders, payments, stock, service controls, settings). */
const DASHBOARD_READ_ACTIONS = new Set(['get_item_overrides', 'get_stock', 'get_events', 'create_event_places', 'delivery_check',
  'loyalty_lookup', 'loyalty_panel_list', 'loyalty_panel_customer'])   // loyalty-3: the panel's and + Add order's reads
const DASHBOARD_GROUP1_ACTIONS = new Set(['refund', 'update_event', 'create_event_now'])
function dashboardActionGroup(action: unknown): AuthGroup {
  const a = typeof action === 'string' ? action : ''
  return DASHBOARD_READ_ACTIONS.has(a) ? 'read' : DASHBOARD_GROUP1_ACTIONS.has(a) ? 'group1' : 'group2'
}
import { resolvePaidStep } from '@/lib/payments/paid-step'
import { readEventType } from '@/lib/event-types/read'
import { assignBuzzer } from '@/lib/buzzer'
import { logAction, logActionOrThrow } from '@/lib/audit/actionAudit'
import { writeCategoryCapacityForTruck, capacityPatchOf } from '@/lib/category-capacity-write'
import type { DiscountCode } from '@/lib/order-calculations'
import { validateModifierSelection, hasUnsatisfiableRequiredGroup } from '@/lib/modifier-rules'
import { getLiveItemCounts, enforceStockLimits } from '@/lib/stock-availability'
import { acquireEventLock, releaseEventLock, checkStockShortfall, checkClosedCategories } from '@/lib/stock-guard'
import { findSoldOutOption, checkOptionCeilingShortfall } from '@/lib/option-stock'
import { INTERVAL_CHOICES, isIntervalChoice, resolveIntervalsFor } from '@/lib/slot-interval'
import { writeCookingReservation, writeReservationRecord, admitForManual } from '@/lib/orders/cooking-reservation'
import { resolveBatchReservations } from '@/lib/features'
import { WALK_UP_NAME } from '@/lib/walk-up'
import '@/lib/i18n/catalog/emailCustomer'
import { readEventRegion } from '@/lib/event-region-read'
import { addressFormatForTruck } from '@/lib/country-settings'   // address-formats-1
import { checkDealPicks, loadDealCatalog } from '@/lib/deal-slots-resolve'   // deals-1
import { privacyFooterHtml, privacyFooterText } from '@/lib/email-privacy'

// ── \u{1F534} PER-ROUTE CEILING: 300s, AND THAT IS A DECISION, NOT AN INHERITED DEFAULT ─────────────────
// OPERATOR WRITES. Most handlers are fast DB writes, but this route imports captureOnConfirmation
// (lib/payments/capture.ts) and refundOrder (lib/payments/refund.ts), BOTH of which construct a Stripe
// client — so a capture or a refund on this route carries the same floor as checkout. This one is NOT, and the reason is measured rather than assumed.
//
// THE FLOOR WAS SET BY THE STRIPE SDK DEFAULTS, READ FROM node_modules/stripe/cjs/stripe.core.js:
//     DEFAULT_TIMEOUT      = 80000            (:99)
//     maxNetworkRetries    = 2  (default)     (:171)
// Every client was `new Stripe(stripeSecretKey())` with NO options, so each took both: one Stripe call
// could legitimately run 80s, and with retries ~240s, before the SDK gave up. THAT is what 300 was for.
//
// 🟢 THAT FLOOR IS GONE. Every client is now built by lib/stripe/client.ts with
//     timeout: 20_000, maxNetworkRetries: 1   ->  worst case ~40s per call
// and every money-moving call (create / capture / refund / cancel) sends an idempotency key derived from
// the order key or the payment-intent id, so a bounded retry cannot double-charge.
//
// 🔴 THIS CEILING IS DELIBERATELY STILL 300. Bounding the client and lowering the ceiling are two
// changes, and only the first has been made and measured. Lowering it is now SAFE to do as its own
// change — but it is not this change, and it must not be bundled in.
// ⚠️ BEFORE LOWERING IT, count the whole route, not one Stripe call: this handler can make several
// (create, plus the ledger and Supabase writes around it). The ceiling must clear the sum, not the 40s.
export const maxDuration = 300



/** Resolve the paid-step settings for ONE event, server-side, through the SAME helper the client uses.
 *  🔴 The ?? chain lives in lib/payments/paid-step.ts and nowhere else — this only supplies the event
 *  row. A second inline `?? truck.show_paid_step` anywhere would let the server and the order card
 *  disagree about whether the paid step is split, which is the divergence this design exists to make
 *  impossible. A missing eventId resolves to the truck default, which is the correct fallback. */
async function paidStepFor(truck: any, eventId: string | null | undefined) {
  if (!eventId) return resolvePaidStep(truck, null)
  const { data: ev, error: evErr } = await supabase
    .from('truck_events')
    // 🔴 DEPLOY-COUPLED, IN ONE DIRECTION ONLY. `completion_presses_override` was added here on
    // 10 August 2026, which makes THIS BUILD REQUIRE supabase/migrations/
    // 20260810_truck_events_completion_presses_override.sql TO HAVE BEEN APPLIED FIRST. A named select
    // on a column that does not exist is 42703 and fails the WHOLE statement — see the handler below,
    // which then falls back to the truck defaults and silently ignores every per-event override.
    // Migration first, then deploy. The reverse order is the failure this file already documents.
    .select('show_paid_step_override, takes_cash_override, completion_presses_override')
    .eq('id', eventId)
    .eq('truck_id', truck.id)
    .maybeSingle()
  // ── ⚠️ THIS FAILS TO A WRONG VALUE, NOT TO A CRASH (V9.5) ────────────────────────────────────────
  // A NAMED select on the two override columns, so it carries the same 42703 exposure that emptied the
  // dashboard board. Here the consequence is quieter and therefore worse: `ev` is null, resolvePaidStep
  // falls back to the TRUCK DEFAULTS, and `collected` / `undo_collected` / the walk-up paid-at-order path
  // all proceed with the event's override SILENTLY IGNORED. Today both defaults are false so the
  // fallback happens to be right — and it will not stay right. The first operator to enable cash for one
  // event would get card-only behaviour server-side with no signal anywhere.
  //
  // We log and continue: refusing the action would block a collection mid-service, which is a far worse
  // outcome than resolving one setting from the default. The log is what makes the divergence findable.
  if (evErr) {
    console.error(
      `[action] paid-step lookup FAILED for event ${eventId} (truck ${truck.id}) — falling back to the ` +
      `TRUCK DEFAULTS, so any per-event show_paid_step/takes_cash override is being IGNORED for this ` +
      `action:`, evErr.message,
    )
  }
  /* 🔴 THE EVENT'S TYPE, READ SEPARATELY AND PROBED (October 2026). It is NOT added to the named
   * select above, deliberately: that select's own comment records that one absent column is 42703 and
   * silently ignores every per-event override. `readEventType` resolves to "no type" on any failure,
   * so a deploy ahead of 20261009 costs the TYPE and leaves this path exactly as it is today.
   * ⚠️ ONE MORE ROUND TRIP ON A PATH THAT ALREADY MAKES ONE. Stated rather than hidden; it runs on
   * collect/undo-collect and the walk-up paid-at-order path, not on a poll. */
  const et = await readEventType(supabase, eventId)
  return resolvePaidStep(truck, ev as any, et.type)
}

// ── 🔴 THREE CAUSES USED TO COLLAPSE INTO ONE `null`, AND ONE OF THEM IS A CREDENTIAL CHECK ───────
// This returned `null` for: the read FAILED · the token does not EXIST · the PIN is WRONG. The route
// turned all three into `401 Unauthorised`. So during the 1 September degradation every operator
// action — accept, ready, collect, reject, cancel, stock — was answered "Unauthorised", which is a
// statement about the operator's credential and was false in the only case that actually occurred.
// ⚠️ `maybeSingle()` for the same reason as the GET route: `single()` raises PGRST116 on zero rows and
// would put "no such token" back into the same bucket as a transport failure.
// The return type is INFERRED as a discriminated union rather than annotated, so `truck` keeps the row
// type `select('*')` actually produces. An explicit alias here would have needed `truck: any` and the
// call site would have lost every field it reads.
//   'unavailable' → 503. We could not check.
//   'no_truck'    → 401. We checked; the token does not exist.
//   'bad_pin'     → 401 + requiresPin. We checked; the PIN is wrong.
async function verifyToken(token: string, pin?: string) {
  const { data: truck, error } = await supabase
    .from('trucks').select('*').eq('dashboard_token', token).maybeSingle()
  if (error) {
    console.error('[dashboard/action] truck lookup FAILED (not an auth failure) — returning 503:', error.message, error.code)
    return { ok: false as const, reason: 'unavailable' as const }
  }
  if (!truck) return { ok: false as const, reason: 'no_truck' as const }
  if (truck.dashboard_pin && truck.dashboard_pin !== pin) return { ok: false as const, reason: 'bad_pin' as const }
  return { ok: true as const, truck }
}

// ── 🔴 DEMO TRUCKS NEVER SEND EMAIL ────────────────────────────────────────────────────────────────────
// A demo's order addresses are whatever the prospect typed into their own test order — fake or throwaway.
// Sending produces hard bounces that damage the SHARED sender reputation every real truck's confirmations
// depend on, and Brevo Free is a 300/day shared cap that stops sending SILENTLY once hit.
//
// This file had EIGHT send sites (ready / confirm / reject / cancel / edit / manual-customer / manual-truck
// / bulk-update). Guarding each one individually would be eight chances to miss one — and a missed one is
// invisible until the bounce rate moves. So every send goes through ONE wrapper: the guard cannot be
// bypassed by adding a new call site that follows the existing pattern, and `sendConfirmationEmail` is no
// longer called directly anywhere below.
async function sendEmailUnlessDemo(
  truck: { id?: string | null; name?: string | null } | null | undefined,
  params: Parameters<typeof sendConfirmationEmail>[0],
) {
  if (isDemoIdentifier(truck?.id)) {
    console.log(`[dashboard/action] demo truck ${truck?.id} — email to ${params.to} suppressed`)
    return
  }
  await sendConfirmationEmail(params)
}

// Build + send the customer "order ready" email (variant:'ready'). Extracted so BOTH the synchronous path
// (KDS / non-deferred 'ready') and the deferred path ('send_ready_email', fired ~4s after the dashboard
// Ready click if not undone) share ONE implementation. Resolves the venue by the order's own event_id.
async function deliverReadyEmail(order: any, truck: any) {
  if (!order.customer_email) return
  // delivery-1: a delivery order gets NO "ready to collect" email — its customer hears "on its way" at Out for delivery.
  if (order.order_type === 'delivery') return
  let eventQuery = supabase
    .from('truck_events')
    .select('id, venue_name, town, postcode')
    .eq('truck_id', truck.id)
  eventQuery = order.event_id
    ? eventQuery.eq('id', order.event_id)
    : eventQuery.eq('event_date', order.event_date).neq('status', 'cancelled')
  const { data: eventRow } = await eventQuery.maybeSingle()
  // ── 🔴 THE READY EMAIL SAID "Pay at the truck." TWICE, TO EVERYONE. ─────────────────────────────
  // Once in the headline ("come and collect from X. Pay at the truck.") and once in the payment box.
  // For a card order that has been confirmed and captured, both were a bill for money already taken —
  // and this is the last email before the customer walks up to the window.
  // ⚠️ NO CAPTURE RESULT EXISTS HERE. Ready happens long after any confirmation, so this reads.
  const paymentState = await resolveEmailPaymentState(supabase, order.order_key)
  const { subject, html, text } = formatConfirmationEmail({
    money: await moneyFormatForOrder(order),
    time: await truckTimeSettings(truck),
    phoneCountry: truck.country,
    variant: 'ready',
    paymentState,
    orderId: order.id,
    orderKey: order.order_key,
    customerName: order.customer_name,
    truckName: truck.name,
    items: order.items || [],
    deals: order.deals || [],
    slot: order.slot ?? null,
    discountAmt: order.discount_amt ?? 0,
    discountCode: order.discount_code ?? null,   // loyalty-rewards-3: a money-off reward's line
    total: Number(order.total),
    charges: chargeSourceOf(order),   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
    notes: order.notes ?? null,
    venueName: eventRow?.venue_name ?? null,
    venueTown: eventRow?.town ?? null,
    venuePostcode: eventRow?.postcode ?? null,
    venueRegion: await readEventRegion(supabase, eventRow?.id, await addressFormatForTruck(truck)),
    addressFormat: await addressFormatForTruck(truck),   // address-formats-1: the truck's address format
    preferredContactMethod: truck.preferred_contact_method ?? null,
    contactPhone: truck.contact_phone ?? null,
    whatsappSender: truck.whatsapp_sender ?? null,
    socialFacebook: truck.social_facebook ?? null,
    socialInstagram: truck.social_instagram ?? null,
    contactEmail: truck.contact_email ?? null,
    baseUrl: process.env.NEXT_PUBLIC_HATCHGRAB_URL,
    truckSlug: truck.slug ?? undefined,
  })
  await sendEmailUnlessDemo(truck, { to: order.customer_email, subject, html, text, senderName: truck.name })
}


// ── 🔴 EVENT_OPTION_STOCK WRITE FAILURES ARE REPORTED, NOT SWALLOWED ────────────────────────────
// Both option-stock writes used to be `await supabase.from(...).upsert(...)` with the result DISCARDED,
// followed by an unconditional `{ success: true }`. Every one of them has failed since the table was
// created — truck_id is uuid and every caller passes a slug, so PostgREST returns 22P02 — and the route
// reported success for a row that was never inserted. The table holds zero rows.
// The classification mirrors lib/native/orderGate.ts's isRetryableFailure, so the operator's offline
// queue does the right thing with each:
//   • 22xxx (data exception, incl. 22P02 invalid uuid) → 400. TERMINAL: the same bytes will fail again,
//     so it must NOT be queued and retried — it needs a schema fix, not another attempt.
//   • anything else → 503 + Retry-After, marked `retryable`, so a genuine blip is queued and replayed.
function optionStockWriteFailure(where: string, err: { code?: string; message?: string; details?: string }, locale: string) {
  const terminal = typeof err.code === 'string' && err.code.startsWith('22')
  console.error(`[dashboard/action] ${where}: event_option_stock write FAILED —`, err.code, err.message, err.details)
  return terminal
    // ⚠️ THE TERMINAL BODY KEEPS ITS OWN `code` — the database's error code, which the offline queue reads — so it
    // gets no kitchen code beside it (Language Phase 1b; listed in docs/language-phase-1b-report.md).
    // languages-1: its sentence in the truck's language (`errorsKitchen.stock_table_attention`; en-GB exactly as before).
    ? NextResponse.json({ error: translatorFor(locale, 'errorsKitchen')('stock_table_attention'), code: err.code }, { status: 400 })
    : NextResponse.json(kitchenErrorBody(locale, 'service_unavailable', {}, { retryable: true }), { status: 503, headers: { 'Retry-After': '10' } })
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    // order_key (UUID) is the row identity for every order op. orderId is gone as a
    // lookup key — orders are addressed only by order_key now.
    const { token, pin, action, order_key: orderKey, manualOrder, itemName, available, editedOrder } = body

    const verified = await verifyToken(token, pin)
    // 🔴 503 IS RETRYABLE AND MUST NOT READ AS AN AUTH FAILURE. The client's gate already queues a
    // write it could not deliver; telling it "Unauthorised" instead invites a sign-out prompt for a
    // database that was merely slow.
    if (!verified.ok && verified.reason === 'unavailable') {
      return NextResponse.json(
        kitchenErrorBody(DEFAULT_LOCALE, 'service_unavailable', {}, { retryable: true }),
        { status: 503, headers: { 'Retry-After': '10' } },
      )
    }
    if (!verified.ok && verified.reason === 'bad_pin') {
      return NextResponse.json(kitchenErrorBody(DEFAULT_LOCALE, 'invalid_pin', {}, { requiresPin: true }), { status: 401 })
    }
    if (!verified.ok) return NextResponse.json(kitchenErrorBody(callerLocale(req), 'link_invalid'), { status: 401 })
    const truck = verified.truck
    // 🔴 EVERY REFUSAL BELOW CARRIES A CODE AND ITS VALUES (Language Phase 1b, lib/i18n/kitchen-errors.ts), in the
    // truck's language — read only when a refusal is built, so a request that succeeds reads nothing extra.
    const kErr = async <X extends Record<string, unknown>>(code: KitchenErrorCode, params: KitchenErrorParams = {}, extra?: X) =>
      kitchenErrorBody(await localeForTruck(truck), code, params, extra)

    // ── ACTOR ATTRIBUTION (V9.4) — LOGGING ONLY, NEVER AUTHORISATION ───────────────────────────────
    // This route previously discarded identity entirely: verifyToken above resolves a TRUCK from a
    // shared per-truck token, and nothing ever asked who the human was — even though the cookie was
    // sitting right there on every web request. resolveActor is the SAME implementation the dashboard
    // GET uses (lib/audit/actor.ts, extracted from app/api/dashboard/route.ts).
    //
    // 🔴 THE GATE IS UNCHANGED AND STAYS UNCHANGED. verifyToken above is still the only thing that can
    // refuse a request. resolveActor never throws and never returns a refusal — it reports what it could
    // determine, and every failure path degrades to actor_kind 'unknown'. In particular `foreignOperator`
    // (which the dashboard GET turns into a 403) is DELIBERATELY IGNORED here: a logging concern must
    // never become a new way for a live operator action to be refused at the hatch mid-service.
    // Where identity is genuinely not determinable, that FACT is recorded — actor_kind 'token' with a
    // null actor_id — so the log distinguishes "a shared token acted" from "we failed to ask".
    const actor = await resolveActorSafe(req, supabase, truck)
    const actorSource = resolveActorSource(req, body)
    // ── till-pack-2: THE TILL'S VIEW OF A CORRECTION ──────────────────────────────────────────────────────────────────────
    // The truck's chain head BEFORE a correction (edit, undo, refund, cancel), so the role of whoever made it is linked to exactly the entries
    // it made (lib/till/actor-role.ts) — best-effort, never a refusal; one cheap read on those five actions only. And the guard's refusal
    // (a sealed sale after its close — till-pack-3's enforce mode; nothing raises in observe mode) answers 409 with one short message.
    const tillRole = tillRoleOf(actor)
    const tillFromSeq = ['cancel', 'undo_collected', 'undo_mark_paid', 'edit', 'refund'].includes(String(action)) ? await tillHeadSeq(supabase, truck.id) : 0
    const tillClosed = async (e: unknown) => (isTillGuardError(e) ? NextResponse.json(await kErr('sale_closed'), { status: 409 }) : null)
    // till-pack-4 (Part B): an UNDO asks the till FIRST whether its guard would refuse this correction (public.till_correction_check: 'HGT02'
    // only in ENFORCE mode for a sealed order whose day is closed — always NULL in observe mode, so nothing changes today). So once the guard
    // enforces, an undo is wholly done or wholly refused before any write — never the payment reversed with the status left, or the reverse.
    // If the check itself cannot run (an error), the undo goes ahead exactly as before; the guard's own refusal still answers 409 below.
    const tillPrecheck = async () => {
      const { data, error } = await supabase.rpc('till_correction_check', { p_order_key: orderKey })
      return !error && typeof data === 'string' ? tillClosed({ code: data }) : null
    }
    // ── dashboard-auth-2: THE MEMBER GATE, IN LOG MODE (lib/auth/require-member.ts) ─────────────────────────────────
    // Records — after the response, never refusing — a write (or read) the planned "signed-in team members only" rule
    // would refuse. Reuses `actor` above, so it adds no lookup. Flipping AUTH_MODE for a group makes this line refuse.
    {
      const gate = await requireMember(req, supabase, truck, action, { route: '/api/dashboard/action', group: dashboardActionGroup(action), actor, replay: actorSource === 'offline_replay' })
      if (gate.refuse) return gate.refuse
    }

    // ── Offline-replay conflict guard (Phase 1) ───────────────────────────────
    // A status op replayed from the offline outbox carries `expected_from` (the statuses it may apply FROM,
    // incl. its target). If the order has since moved to a state NOT in that set — e.g. a customer
    // cancelled/rejected it online while the operator advanced it offline — return 409 so the outbox FLAGS it
    // for review instead of overwriting the cancel. Online requests omit expected_from → zero behaviour change.
    if (Array.isArray(body.expected_from) && orderKey && action !== 'manual') {
      const { data: cur } = await supabase.from('orders').select('status').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      if (cur && !body.expected_from.includes(cur.status)) {
        return NextResponse.json(await kErr('conflict', {}, { current_status: cur.status }), { status: 409 })
      }
    }

    // ── loyalty-3: THE LOYALTY PANEL AND + ADD ORDER'S LOYALTY LINE (lib/loyalty/panel.ts) ─────────────────────────────────────
    // Named actions behind the same token / PIN / member gate as every other. Each answers { ok: true, enabled: false } when the truck
    // isn't on a plan with loyalty or loyalty is off — the screens then show nothing.
    if (action === 'loyalty_lookup' || action === 'loyalty_panel_list' || action === 'loyalty_panel_customer' || action === 'loyalty_panel_op') {
      try {
        const state = await loyaltyDashboardState(supabase, req, truck)
        if (!state) return NextResponse.json({ ok: true, enabled: false })
        if (action === 'loyalty_lookup') return NextResponse.json({ ok: true, enabled: true, answer: await addOrderLookup(supabase, truck, state, { email: body.email, phone: body.phone, eventId: body.eventId }) })
        if (action === 'loyalty_panel_list') return NextResponse.json({ ok: true, enabled: true, ...(await panelList(supabase, truck, state, { filter: body.filter, q: body.q })) })
        if (action === 'loyalty_panel_customer') return NextResponse.json({ ok: true, enabled: true, customer: await panelCustomer(supabase, truck, state, { cardId: body.cardId, email: body.email, phone: body.phone }) })
        const result = await panelOp(supabase, truck, { cardId: body.cardId, op: body.op, rewardId: body.rewardId, actor: actor?.actorLabel ?? null })
        const customer = await panelCustomer(supabase, truck, state, { cardId: body.cardId })
        return NextResponse.json({ ok: true, enabled: true, result, customer })
      } catch (e) {
        console.error('[dashboard/action] loyalty failed:', e instanceof Error ? e.message : e)
        return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503 })
      }
    }

    // ── CONFIRM ───────────────────────────────────────────────────────────────
    if (action === 'confirm') {
      const { data: orderRow } = await supabase.from('orders').select('*').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      const order = withLineNotes(orderRow)
      if (!order) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      await supabase.from('orders').update({ status: 'confirmed' }).eq('order_key', orderKey).eq('truck_id', truck.id)

      // ── 🔴 CAPTURE SITE 2 of 4: THE OPERATOR CONFIRM — AND EVERY OFFLINE REPLAY OF IT. ──────────
      // ⚠️ THIS IS ALSO WHERE A CARD ORDER THAT LANDED `pending` CAPTURES. Its hold sat correctly held
      // from promotion until this tap; site 4 (promote-draft) deliberately did not take it.
      // The native outbox replays a queued confirm as this same `action: 'confirm'`, differing only by
      // the `expected_from` guard checked at the top of this route. There is no separate replay handler,
      // so this one call covers both — including a replay that lands long after the tap, where the hold
      // may since have expired (captureOnConfirmation reports that as `expired`, never as a capture).
      // ⚠️ AFTER the status write, deliberately: the confirmation is the thing that must happen.
      // ⚠️ AWAITED AND CANNOT THROW — every failure comes back as a value. The order is already
      // confirmed by the line above and stays confirmed whatever this returns.
      const captureResult = await captureOnConfirmation(supabase, { orderKey, truckId: truck.id, trigger: 'confirm' })

      if (order.customer_email) {
        // ── 🔴 THE RESULT ON THE LINE ABOVE IS WHAT THE EMAIL NEEDS, AND IT USED TO BE DISCARDED. ──
        // This branch called captureOnConfirmation, threw the answer away, and then composed an email
        // twenty-six lines later that told the customer to pay at the truck — money it had just taken.
        // 🔴 IT IS ALSO MORE ACCURATE THAN RE-READING. An `expired` capture means Stripe refused because
        // the hold is gone: the draft row does not know that yet, so a database read would answer
        // "held" and promise a customer their card is covering an order it is not.
        // ⚠️ `none` (no authorisation on this order) is not decisive, and the resolver falls through to
        // the database — which answers 'hatch' for every pay-at-hatch order, exactly as today.
        const paymentState = await resolveEmailPaymentState(supabase, orderKey, captureResult)
        // Resolve the venue strictly by the order's OWN event_id (cross-event fix): an
        // event_date+maybeSingle lookup returns null/the wrong row on multi-event dates,
        // putting the wrong venue in the confirmation email. Fall back to date only when the
        // order has no event_id (legacy rows).
        let eventQuery = supabase
          .from('truck_events')
          .select('id, venue_name, town, postcode')
          .eq('truck_id', truck.id)
        eventQuery = order.event_id
          ? eventQuery.eq('id', order.event_id)
          : eventQuery.eq('event_date', order.event_date).neq('status', 'cancelled')
        const { data: eventRow } = await eventQuery.maybeSingle()
        const { subject, html, text } = formatConfirmationEmail({
          money: await moneyFormatForOrder(order),
          time: await truckTimeSettings(truck),
          // france-receipts-1: the receipt number, the date of sale, the business details, France's franchise line (lib/receipt.ts)
          receipt: await receiptForRow(order, truck, await truckTimeSettings(truck), (await moneyFormatForOrder(order)).locale),
          phoneCountry: truck.country,
          orderId: order.id,
          orderKey: order.order_key,
          customerName: order.customer_name,
          truckName: truck.name,
          items: order.items || [],
          deals: order.deals || [],
          slot: order.slot ?? null,
          discountAmt: order.discount_amt ?? 0,
          discountCode: order.discount_code ?? null,   // loyalty-rewards-3
          total: Number(order.total),
          charges: chargeSourceOf(order),   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
          notes: order.notes ?? null,
          autoAccepted: true,
          paymentState,
          venueName: eventRow?.venue_name ?? null,
          venueTown: eventRow?.town ?? null,
          venuePostcode: eventRow?.postcode ?? null,
          venueRegion: await readEventRegion(supabase, eventRow?.id, await addressFormatForTruck(truck)),
          addressFormat: await addressFormatForTruck(truck),   // address-formats-1: the truck's address format
          preferredContactMethod: truck.preferred_contact_method ?? null,
          contactPhone: truck.contact_phone ?? null,
          whatsappSender: truck.whatsapp_sender ?? null,
          socialFacebook: truck.social_facebook ?? null,
          socialInstagram: truck.social_instagram ?? null,
          contactEmail: truck.contact_email ?? null,
          allowCancellation: truck.allow_customer_cancellation ?? true,
          cancellationCutoffMins: truck.cancellation_cutoff_mins ?? 30,
          baseUrl: process.env.NEXT_PUBLIC_HATCHGRAB_URL,
          truckSlug: truck.slug ?? undefined,
        })
        await sendEmailUnlessDemo(truck, { to: order.customer_email, subject, html, text, senderName: truck.name })
      }
      return NextResponse.json({ success: true, status: 'confirmed' })
    }

    // ── REJECT ────────────────────────────────────────────────────────────────
    if (action === 'reject') {
      // ⚠️ THE LOGIC MOVED, THE ANSWER DID NOT. Both responses below are the ones this branch already
      // returned, built from the outcome without re-deriving anything.
      const { rejectionReason } = body
      const rejected = await rejectOrder(supabase, {
        orderKey, truck, rejectionReason, actor, source: actorSource,
      })
      if (!rejected.ok) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      // ⚠️ ADDITIVE FIELD. `success` and `status` are unchanged and mean exactly what they meant; the
      // rejection did happen. `hold_release` is the money half of the answer, which had no field before
      // because there was no money half.
      return NextResponse.json({ success: true, status: 'rejected', hold_release: rejected.holdRelease })
    }

    // ── CANCEL ────────────────────────────────────────────────────────────────
    if (action === 'cancel') {
      const { cancellationReason } = body
      const { data: orderRow } = await supabase.from('orders').select('*').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      const order = withLineNotes(orderRow)
      if (!order) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      // 🔴 france-vat-1: A FINISHED ORDER IS NOT CANCELLED — for every actor and every path (web, the apps, offline replay all
      // arrive here). The screen already offers no cancel on these; this makes the server agree.
      if (FINISHED_STATUSES.has(String(order.status))) return NextResponse.json(await kErr('order_finished_cancel'), { status: 409 })
      // ── 🔴 WHAT THE MONEY WAS DOING, ASKED BEFORE ANYTHING MOVES. ────────────────────────────────
      // Resolved here rather than after the release, because releasing stamps `authorization_cancelled_at`
      // and the resolver would then answer 'hatch' — "Pay at the truck on collection" — to a customer
      // whose order has just been cancelled. One read, one answer, used by the email below.
      const cancelPaymentState = await resolveEmailPaymentState(supabase, orderKey)
      const { error: cancelErr } = await supabase.from('orders').update({ status: 'cancelled', cancellation_reason: cancellationReason || null }).eq('order_key', orderKey).eq('truck_id', truck.id)
      { const refusal = await tillClosed(cancelErr); if (refusal) return refusal }
      // france-records-1: the cancellation, in action_audit_log (best-effort — never stops the cancel).
      await logOrderEvent(supabase, { action: 'order_cancelled', truckId: truck.id, orderKey, before: order, after: { ...order, status: 'cancelled' }, note: { by: 'operator' }, actor, source: actorSource })
      // ── 🔴 THE ORDER IS CANCELLED FIRST, AND THE HOLD IS RELEASED AFTER. ────────────────────────
      // ── WHY THIS ORDERING, WHEN THE REFUND-ON-CANCEL USES THE OPPOSITE ONE ─────────────────────
      // The refund goes FIRST because a refund that fails must not leave a cancelled order with the
      // customer's money still taken and nobody looking at it — money OUT is the thing that must not be
      // silently skipped. A HOLD is not money out: nothing has been taken, and a release that fails
      // leaves an authorisation that expires on its own in about a week. So the costs are reversed, and
      // so is the ordering: an operator cancelling mid-service must never be blocked by Stripe being
      // slow or unreachable, and this call cannot fail the request — every outcome is a return value.
      // ⚠️ IT ONLY EVER RELEASES. See lib/payments/release-hold: a captured order is refused outright.
      const released = await releaseHoldForTerminalOrder(supabase, {
        orderKey, truckId: truck.id, trigger: 'operator_cancel', actor, source: actorSource,
      })
      if (released.status === 'released') {
        console.log(`[cancel] hold released pi=${released.paymentIntentId} order_key=${orderKey} (operator)`)
      }
      if (order.event_date) {
        // order.slot may be null (ASAP) — resolved to the event-start window so it unbooks.
        const itemCatMap = await buildItemCatMap(supabase, truck.id)
        await removeOrderFromProductionSlot(
          supabase, truck.id, order.event_id, order.slot,
          normaliseOrderLines(order.items || [], order.deals), itemCatMap
        )
      }
      // Ceiling model (step 3): NO option-stock reversal — cancelling removes this order from the live
      // ceiling tally automatically (was: releaseOptionStock, the removed decrement pool).
      if (order.customer_email) {
        const reasonLine = cancellationReason ? `<p style="color:#475569">${cancellationReason}</p>` : ''
        // 🔴 THE RESOLVER, NOT `paid_at`. That column is never set by the capture path, so this line
        // could never fire for a card order at all — the gate was as wrong as the sentence was. The same
        // resolver every other order email asks now decides, and it distinguishes the case this build
        // exists for: a HELD card, where nothing was taken and the hold has just been released.
        // 🔴 AT THE MOMENT OF CANCELLING, THE OPERATOR HAS DECIDED — so this email says what happened
        // rather than hedging. The decision arrives with the request: `refunded_minor` when the refund
        // was sent and settled, `refund_declined` when they were offered it and kept the money.
        // ⚠️ ONE SENTENCE, SHARED WITH THE CUSTOMER CANCEL PATH. See cancellationPaymentSentence.
        const refundedMinor = typeof body.refunded_minor === 'number' && body.refunded_minor > 0
          ? Math.round(body.refunded_minor) : null
        const cancelMoney = cancellationPaymentSentence({
          money: await moneyFormatForOrder(order),
          truckName: truck.name,
          paymentState: cancelPaymentState,
          refundedMinor,
          refundDeclined: body.refund_declined === true,
        })
        const refundLine = cancelMoney.html
        // The words: messages/en-GB.json `emailCustomer` (Language Phase 1a) — the same sentences as the
        // customer-cancel email (lib/email.ts sendCancellationEmail), in the order's language.
        const tCancel = translatorFor((await moneyFormatForOrder(order)).locale, 'emailCustomer')
        const named = { withName: order.customer_name ? 'yes' : 'no', name: order.customer_name || '' }
        await notifyCustomer(truck, order.customer_email, tCancel('cancellation.subject', { truck: truck.name }),
          `<body style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#334155">
            <p>${tCancel('common.hi', named)}</p>
            <p>${tCancel.markup('cancellation.body', { id: order.id, truck: truck.name, b: chunks => `<strong>${chunks}</strong>` })}</p>
            ${reasonLine}
            ${refundLine}
            <p>${tCancel('common.sorry')}</p>
            <p>${truck.name}</p>
            <p style="color:#94a3b8;font-size:12px">${tCancel('common.poweredByDot')}${privacyFooterHtml(tCancel as never)}</p>
          </body>`,
          // THE TEXT TWIN, from the SAME sentence, so the two cannot disagree about money.
          tCancel('cancellation.textLead', { ...named, id: order.id, truck: truck.name })
          + `${cancellationReason ? ' ' + cancellationReason : ''}${cancelMoney.text}`
          + ` ${tCancel('common.sorry')} ${tCancel('common.poweredByText')} ${privacyFooterText(tCancel as never)}`,
          translatorLocale(tCancel))   // emails-i18n-1: the order's language's direction
      }
      // ── 🔴 till-pack-2, Q5: money taken AT THE COUNTER is recorded as refunded, with its original method — AFTER the email above, which
      // is therefore exactly as before. Online card money is not touched here (its refund is the operator's, through Stripe, as before).
      const q5 = await refundCounterOnCancel(supabase, { orderKey, truckId: truck.id, createdBy: actor.actorId })
      await noteTillActor(supabase, { truckId: truck.id, fromSeq: tillFromSeq, orderKey, action: q5.refunded.length ? 'cancel_counter_refund' : 'cancel', role: tillRole })
      return NextResponse.json({ success: true, status: 'cancelled' })
    }

    // ── READY ─────────────────────────────────────────────────────────────────
    // Sets status='ready'. The customer "ready" email is sent INLINE for non-deferred callers (KDS cook
    // screen — body.defer_email falsy), but DEFERRED for the main dashboard (body.defer_email === true):
    // the client shows a 4s undo toast and fires `send_ready_email` only after the window closes, so an
    // undo within 4s sends no email. Either way the email always fires for a ready (model A) — KDS
    // immediately, dashboard after the undo window.
    if (action === 'ready') {
      const { data: orderRow } = await supabase.from('orders').select('*').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      const order = withLineNotes(orderRow)
      if (!order) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      await supabase.from('orders').update({ status: 'ready' }).eq('order_key', orderKey).eq('truck_id', truck.id)
      // RELEASE kitchen-capacity occupancy at ready (done cooking). buildUnitsFromOrders no longer counts a
      // 'ready' order, so the rebuild frees its production slot — shared with every capacity reader (the
      // orders-screen day load + the seating projection; queued/new orders can then seat into the freed
      // window). The order itself stays in the list/counts — only its capacity occupancy clears.
      if (order.event_date) await rebuildProductionSlotUsage(supabase, truck.id, order.event_date)
      if (!body.defer_email) {
        await deliverReadyEmail(order, truck)
      }
      // demo-kitchen-2: the demo funnel's "pressed Ready" — demo trucks only, admins not counted (no email: sendEmailUnlessDemo).
      if (isDemoIdentifier(truck.id) && !(await isCompanionOrder(supabase, truck.id, orderKey))) await recordDemoEvent(supabase, { demoId: truck.id, event: 'ready_pressed', byAdmin: await isAdminRequest(req) })
      return NextResponse.json({ success: true, status: 'ready' })
    }

    // ── SEND READY EMAIL (deferred) ─────────────────────────────────────────────
    // Fired by the dashboard ~4s after a Ready click if it wasn't undone. GUARDED on status==='ready' so a
    // raced undo (status back to 'confirmed') sends nothing. Double-send is prevented client-side (the 4s
    // timer is cleared whenever the flush path fires), with this status guard as the server backstop.
    if (action === 'send_ready_email') {
      const { data: orderRow } = await supabase.from('orders').select('*').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      const order = withLineNotes(orderRow)
      if (!order) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      if (order.status !== 'ready') return NextResponse.json({ success: true, skipped: 'not ready' })
      await deliverReadyEmail(order, truck)
      return NextResponse.json({ success: true })
    }

    // ── delivery-1: SEND "ON ITS WAY" (deferred) ────────────────────────────────────────────────────
    // Fired by the dashboard / kitchen screen after the "Out for delivery" undo window. GUARDED: a delivery order, still
    // collected (an undo within the window put it back, so nothing is sent), and only to an order with an email.
    if (action === 'send_on_its_way_email') {
      // Named columns (no notes are read, so no withLineNotes merge is needed — france-notes-1 §F counts every select('*')).
      const { data: order } = await supabase.from('orders').select('id, order_key, order_type, status, customer_email, delivery_address, currency, country').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      if (!order) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      if (order.order_type !== 'delivery' || order.status !== 'collected' || !order.customer_email) return NextResponse.json({ success: true, skipped: 'not sent' })
      const money = await moneyFormatForOrder(order)
      const base = process.env.NEXT_PUBLIC_HATCHGRAB_URL || 'https://www.hatchgrab.com'
      const { subject, html, text } = formatOnItsWayEmail({
        orderId: String(order.id), truckName: truck.name, address: deliveryOneLineFor(order.delivery_address, await addressFormatForTruck(truck)),
        viewUrl: `${base}/trucks/${truck.slug ?? truck.id}/order?confirm=${order.order_key}`, money,
      })
      await sendEmailUnlessDemo(truck, { to: order.customer_email, subject, html, text, senderName: truck.name })
      return NextResponse.json({ success: true })
    }

    // ── delivery-1: THE PER-EVENT SWITCH (dashboard › Settings › Delivery) — truck_events.delivery_off ──────────────────
    // true = no NEW delivery orders for this event; open ones carry on. Pickup is untouched.
    if (action === 'set_delivery_off') {
      const eventId = typeof body.eventId === 'string' ? body.eventId : null
      if (!eventId) return NextResponse.json(await kErr('order_not_found'), { status: 400 })
      const { error } = await supabase.from('truck_events').update({ delivery_off: body.off === true }).eq('id', eventId).eq('truck_id', truck.id)
      if (error) return NextResponse.json(await kErr('service_unavailable'), { status: 500 })
      return NextResponse.json({ success: true, delivery_off: body.off === true, open: await openDeliveryCount(supabase, truck.id, eventId) })
    }

    // ── delivery-1: THE PHONE PANEL'S POSTCODE CHECK — the area from the event's place, with the distance ──────────────
    // delivery-2: in the country's way — by the postal code (`postcode`), or by the address (`address` {street, town, region},
    // with the postcode where the format has one): an 'address' format always, a 'postcodeThenAddress' format when asked.
    if (action === 'delivery_check') {
      const eventId = typeof body.eventId === 'string' ? body.eventId : null
      const { data: ev } = eventId ? await supabase.from('truck_events').select(DELIVERY_EVENT_COLUMNS).eq('id', eventId).eq('truck_id', truck.id).maybeSingle() : { data: null }
      const s = deliverySettingsOf(truck)
      const g = await deliveryGeoFor(truck.country)
      const pcIn = g.check === 'address' ? '' : String(body.postcode ?? '').slice(0, 12)
      const byAddress = g.check !== 'postcode' && body.address && typeof body.address === 'object'
      const { addr } = parseDeliveryAddress({ ...(byAddress ? body.address as Record<string, unknown> : {}), postcode: pcIn }, g.format)
      const area = await checkDeliveryArea({ country: truck.country, ctx: g.geo, event: ev ?? {}, radiusM: s.radiusM, by: byAddress ? 'address' : 'postcode', customer: addr })
      return NextResponse.json({
        success: true, result: area.result, distance_m: area.distanceM, radius_m: s.radiusM,
        postcode: g.provider === 'postcodes_io' && area.point?.postcode ? tidyPostcode(g.format, area.point.postcode) : addr.postcode,
        town: area.point?.town ?? null, lat: area.point?.lat ?? null, lng: area.point?.lng ?? null,
        ...(byAddress ? { by: 'address' } : {}),
      })
    }

    // ── UNDO READY ──────────────────────────────────────────────────────────────
    // Reverts status ready→confirmed (the dashboard undo). Status-only: unlike undo_collected, marking
    // ready never freed a production slot, so there is NO production_slot_usage rebuild here.
    if (action === 'undo_ready') {
      const { data: order } = await supabase.from('orders').select('event_date').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      await supabase.from('orders').update({ status: 'confirmed' }).eq('order_key', orderKey).eq('truck_id', truck.id)
      // RE-BOOK: 'confirmed' occupies capacity again, so rebuild to reclaim the slot ready had freed —
      // else the undo leaves an undercount (oversell). Mirrors the §-engine release-at-ready symmetry.
      if (order?.event_date) await rebuildProductionSlotUsage(supabase, truck.id, order.event_date)
      return NextResponse.json({ success: true, status: 'confirmed' })
    }

    // ── COLLECTED ─────────────────────────────────────────────────────────────
    if (action === 'cooking') {
      await supabase.from('orders').update({ status: 'cooking' }).eq('order_key', orderKey).eq('truck_id', truck.id)
      // demo-kitchen-2 (7 December 2026): the walkthrough's kitchen is this real screen now, so the demo funnel's step is
      // counted here — demo trucks only (a signed-in admin's own presses are not counted; lib/demo-guard).
      if (isDemoIdentifier(truck.id) && !(await isCompanionOrder(supabase, truck.id, orderKey))) await recordDemoEvent(supabase, { demoId: truck.id, event: 'cooking_started', byAdmin: await isAdminRequest(req) })
      return NextResponse.json({ success: true, status: 'cooking' })
    }

    // ── 🔴 THREE NAMES, ONE HANDLER. ────────────────────────────────────────────────────────────
    // `collected` is the plain one-press completion. `collected_cash` / `collected_card` are the SAME
    // action with the operator's answer to "which did they hand over" attached — they exist as separate
    // names so the two buttons keep separate pending state and an offline replay carries which was
    // tapped, exactly as `mark_paid_cash` / `mark_paid_card` do.
    // ⚠️ NOTHING ELSE IN THIS BRANCH BRANCHES ON THE NAME. The status write, the from-status capture, the
    // held-authorisation check, the fail-open ledger write, the slot rebuild and the response are shared,
    // so the two new names cannot drift from the one that has been running since V9.4.
    if (action === 'collected' || action === 'collected_cash' || action === 'collected_card') {
      // 🔴 WHAT THE CUSTOMER PHYSICALLY HANDED OVER, AND NOTHING MORE. `channel` stays
      // 'in_person_other' for all three — the money arrived at the hatch, outside the platform, either
      // way — and 'card' here means THE TRUCK'S OWN CARD MACHINE, never an online payment. A method is a
      // label on a money event and no arithmetic reads it (20260730_takes_cash_and_payment_method.sql).
      // ⚠️ THE PLAIN NAME NO LONGER FORCES NULL — IT NOW HONOURS `body.method`, exactly as `mark_paid`
      // has since the split was built. It could not before, so a ONE-PRESS truck using
      // "Mark paid & collected" could never record a method however it was configured.
      // 🔴 THE CLIENT ONLY SENDS ONE WHEN THE TRUCK'S OWN SETTING ANSWERS THE QUESTION. `takes_cash` is a
      // DECLARATION — Manage → Order settings, "Do you take cash?" — so with it OFF a plain completion is
      // a card payment by the operator's own configuration, and the client says so. With it ON the plain
      // names are not what the card renders, nothing is sent, and this stays NULL.
      // ⚠️ ABSENT OR UNRECOGNISED ⇒ NULL, AND THE `CHECK` CANNOT BE VIOLATED. The only values that can
      // reach the column are the two string literals in this expression — anything else, including a
      // hand-rolled POST sending `method: 'cheque'`, falls to null. This is the SAME shape mark_paid uses
      // (route.ts:~2273); the vocabulary is validated here rather than relying on a 23514.
      // ⚠️ NOTHING ELSE IN THIS BRANCH MOVED: `channel` is still 'in_person_other', the amount is still
      // the outstanding balance, the three idempotency layers still key on order + amounts, and the
      // held-authorisation guard above still skips the money write entirely.
      const collectMethod: 'cash' | 'card' | null =
        action === 'collected_cash' ? 'cash'
        : action === 'collected_card' ? 'card'
        : (body.method === 'cash' || body.method === 'card' ? body.method : null)
      const now = new Date().toISOString()
      const { data: order } = await supabase.from('orders').select('slot, event_date, event_id, status').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      // Record the from-status so Undo reverts ONE stage to the ACTUAL previous status (ready if it was
      // ready, confirmed/modified if collected directly) — never a hardcoded 'confirmed'. Guard against
      // re-firing on an already-collected order: don't overwrite a real prior status with 'collected'.
      const fromStatus = order?.status && order.status !== 'collected' ? order.status : null
      // ── PAYMENT FIRST, FULFILMENT SECOND — AND FAIL OPEN (V9.4) ────────────────────────────────────
      // The ledger row is booked BEFORE the status write so a failure cannot pass unnoticed. But it must
      // NOT block the collection: SURFACING a failure is not the same as REFUSING the action. The
      // operator is at the hatch with cash already in hand — refused mid-service they cannot clear the
      // order from the board, the queue backs up and customers wait. What failed is an ACCOUNTING write
      // for money that has ALREADY physically moved.
      // So the failure is surfaced three ways instead of one: the order is still collected, a
      // paymentWarning rides back on the success response (the slotWarning shape, :546 — same reasoning,
      // the operator's action is never rolled back over a secondary write), and the server log carries
      // the order_key so the reconciliation query in lib/payments/ledger.ts has something to correlate
      // against. Recovery is re-running recalcOrderPayment for that order: the ledger is the truth, it is
      // repairable, and an order collected-with-no-payment-record is a detectable, fixable state. An
      // operator stuck at the hatch is neither.
      // ⚠️ EXPIRY CONDITION — REVISIT WHEN THIS STOPS BEING TRUE. Fail-open is correct only while the
      // ledger is PASSIVE: today it drives no UI, no platform fee and no Stripe reconciliation, so a
      // missing row costs nothing until it is repaired. Once it drives the 0.99% fee or Stripe
      // settlement (§37), a missing row IS A MISSING FEE — money silently not charged — and this branch
      // must be reconsidered deliberately, not inherited.
      let paymentWarning: string | null = null
      let chargedMinor: number | null = null
      // ── 🔴 THE SAME GUARD, SHAPED DIFFERENTLY, BECAUSE THIS ACTION IS NOT ABOUT MONEY. ───────────
      // One-press completion books the SAME in-person row as mark_paid — recordCollectionPayment,
      // channel 'in_person_other', the full outstanding balance — so a held order double-charges here
      // too. But `collected` is a FULFILMENT action, and refusing it strands an operator at the hatch
      // with food in their hand, which this file says repeatedly must never happen.
      // 🔴 SO THE ACTION PROCEEDS AND ONLY THE MONEY WRITE IS SKIPPED. The order completes, the queue
      // clears, and nothing is charged twice. The customer's card already covers this order and is
      // captured at confirmation.
      // ⚠️ For a held order that has ALREADY been captured this changes nothing: the balance is zero,
      // so recordCollectionPayment's own `before.balanceMinor <= 0` guard was already booking nothing.
      // This branch is for the window where the capture has not landed yet.
      const heldOnCollect = await hasHeldAuthorisation(supabase, orderKey)
      if (heldOnCollect) {
        console.warn(
          `[collected] order_key=${orderKey} truck=${truck.id} has a LIVE CARD HOLD — completing the ` +
          `order but booking NO in-person payment. The card is charged at confirmation.`,
        )
      }
      try {
        const res = heldOnCollect
          ? { chargedMinor: 0 }
          : await recordCollectionPayment(supabase, { orderKey, truckId: truck.id, createdBy: actor.actorId, method: collectMethod })
        chargedMinor = res.chargedMinor
      } catch (err) {
        console.error(`[collected] LEDGER WRITE FAILED for order_key=${orderKey} truck_id=${truck.id} — the order WAS still marked collected (fail-open). Re-run recalcOrderPayment for this order_key to repair; the reconciliation query in lib/payments/ledger.ts will list it until then:`, err)
        paymentWarning = translatorFor(await localeForTruck(truck), 'errorsKitchen')('completed_payment_not_recorded')   // languages-1
      }
      // AUDIT (append-only, best-effort). Written AFTER the fact because nothing is destroyed here — the
      // ledger row and the order row both persist, so a lost audit row is a gap, not an erasure. It uses
      // the swallowing `logAction` for the same reason the ledger write fails open: a logging failure must
      // not block a hatch mid-service. Contrast undo_collected below, which fails CLOSED.
      // `ledger_failed` is recorded so the log itself shows when the money record is known-missing.
      await logAction(supabase, {
        action: 'collected', truckId: truck.id, orderKey, amountMinor: chargedMinor,
        beforeState: { status: order?.status ?? null, paid_at: null, collected_at: null },
        afterState: { status: 'collected', paid_at: now, collected_at: now, charged_minor: chargedMinor, ledger_failed: paymentWarning !== null },
        actor, source: actorSource,
      })
      const { error: collectErr } = await supabase.from('orders').update({ status: 'collected', paid_at: now, collected_at: now, ...(fromStatus ? { status_before_collected: fromStatus } : {}) }).eq('order_key', orderKey).eq('truck_id', truck.id)
      { const refusal = await tillClosed(collectErr); if (refusal) return refusal }
      if (collectErr) {
        // Still fail-CLOSED, and correctly so: this is the FULFILMENT write, not the accounting one. If
        // it fails the order genuinely is not collected, so there is nothing to fail open about — the
        // operator must see that the action did not take. (A ledger row may or may not have been booked
        // above; the reconciliation query surfaces the orphan and a retry is idempotent on its key.)
        console.error(`[collected] status update FAILED for order_key=${orderKey} — order is NOT collected:`, collectErr)
        return NextResponse.json({ error: collectErr.message }, { status: 500 })
      }
      // Free kitchen usage on collect by REBUILDING the date's production_slot_usage from the live
      // orders (deterministic), not an incremental subtract. The order is now 'collected' so the
      // rebuild (buildUnitsFromOrders filters pending/confirmed/modified) excludes it → its capacity
      // is freed AND co-located orders in the same slot are preserved exactly. This replaces the old
      // removeOrderFromProductionSlot, whose read-only reseed could wipe co-located orders and drift.
      // Idempotent: re-firing (or completing an already-collected order) yields the same state.
      if (order?.event_date) {
        await rebuildProductionSlotUsage(supabase, truck.id, order.event_date)
      }
      return NextResponse.json({ success: true, status: 'collected', ...(paymentWarning ? { paymentWarning } : {}) })
    }

    // ── UNDO COLLECTED ────────────────────────────────────────────────────────
    if (action === 'undo_collected') {
      { const refusal = await tillPrecheck(); if (refusal) return refusal }
      const { data: order } = await supabase.from('orders').select('slot, event_date, event_id, status_before_collected').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      // Revert ONE stage, to the order's ACTUAL previous status (recorded by 'collected'): 'ready' if it
      // was ready, 'confirmed'/'modified' if collected directly. Fallback 'confirmed' for legacy rows with
      // no recorded from-status (pre-migration) — the old behaviour, but only as a fallback now.
      const revertTo = order?.status_before_collected || 'confirmed'
      // ── REVERSE THE PAYMENT, THEN THE FULFILMENT STATE (V9.4) ──────────────────────────────────────
      // Mirrors 'collected': ledger first so a failure leaves the order collected-and-paid (a coherent
      // state the operator can retry) rather than reverted-but-still-paid. Errors SURFACE.
      //
      // 🔴 THIS BRANCH FAILS CLOSED, AND THAT IS THE INVERSE OF 'collected' ON PURPOSE.
      // 'collected' fails OPEN because blocking an operator at the hatch with cash in hand is worse than
      // a recoverable accounting gap the reconciliation query will surface. Undo is the opposite case: it
      // DELETES a payment row, and an erased payment record with no log of the erasure is precisely the
      // fraud vector this table exists to prevent (mark paid → take cash → undo → no trace). So the audit
      // row is written FIRST, via logActionOrThrow, and passed as `beforeDelete` — if that insert fails
      // the delete never runs, the ledger row survives, and the undo is refused with a 500. Losing an
      // undo is recoverable; losing the evidence of one is not.
      // before_state carries the FULL contents of the row about to be destroyed (amount, channel,
      // idempotency_key, created_at, created_by, note, currency, state, external_ref, id) so the deletion
      // is fully reconstructable from the log alone.
      // ── TWO-STAGE UNDO (V9.4) — WHETHER THIS ALSO REVERSES THE PAYMENT DEPENDS ON THE PRESSES ──────
      // ONE press: "Mark paid and collected" is ONE action, so its undo must reverse BOTH halves —
      //   status and payment. Unchanged from phase 1a.
      // TWO presses: paying and completing are two separate taps with two separate toasts, so an undo
      //   must reverse exactly ONE stage. Undoing "Done" reverts the STATUS ONLY and leaves the payment
      //   standing; the payment has its own undo (undo_mark_paid) on its own toast. Reversing both here
      //   would silently undo a tap the operator did not just make.
      //
      // 🔴 KEYED ON completionPresses, NOT show_paid_step (10 August 2026). Those were the same boolean
      // until the settings were split, and this is the branch that makes the split matter: it decides
      // what an undo MEANS. `show_paid_step` now answers a question about ORDER ENTRY (can an order be
      // placed unpaid from the Add Order panel) and has no bearing on whether completion was one tap or
      // two — so reading it here would, on a truck with entry unpaid-capable but completion in one tap,
      // leave a payment standing that the single tap had just booked.
      // ⚠️ `completionPresses` comes from the TRUCK object, which paidStepFor already has via
      // select('*') — NOTHING was added to that function's named truck_events select. That select is on
      // the path the outbox replays through and fails to a WRONG VALUE rather than a crash; keeping this
      // column off it is why this change carries no 42703 exposure.
      const splitPaidStep = (await paidStepFor(truck, (order as any)?.event_id)).completionPresses === 'two'
      let reversal: 'reversed' | 'refunded' | 'none' = 'none'
      try {
        if (splitPaidStep) {
          // Status-only revert. Nothing is destroyed, so there is nothing to capture before the fact.
          await logAction(supabase, {
            action: 'undo_collected', truckId: truck.id, orderKey, amountMinor: null,
            beforeState: { status: 'collected' },
            afterState: { status: revertTo, reversal: 'status_only', payment_left_intact: true },
            actor, source: actorSource,
          })
        } else {
        // till-pack-2: the charge is REVERSED (a reversal row points at it), never deleted — the audit write still comes first and still
        // aborts the undo if it fails. Nothing reads ledger_row_deleted; the after-state now says what happened.
        const res = await reverseCollectionPayment(supabase, {
          orderKey, truckId: truck.id, createdBy: actor.actorId, reason: 'undo_collected',
          beforeReverse: async (reversedRow) => {
            await logActionOrThrow(supabase, {
              action: 'undo_collected', truckId: truck.id, orderKey,
              amountMinor: reversedRow.amount_minor,
              beforeState: { ledger_row: reversedRow, status: 'collected' },
              afterState: { ledger_row_reversed: true, status: revertTo },
              actor, source: actorSource,
            })
          },
        })
        reversal = res.reversal
        }
      } catch (err) {
        console.error(`[undo_collected] REFUSED for order_key=${orderKey} truck_id=${truck.id} — ledger reversal or its audit write failed; the payment was NOT reversed and the order was NOT reverted:`, err)
        { const refusal = await tillClosed(err); if (refusal) return refusal }
        return NextResponse.json({ error: err instanceof Error ? err.message : translatorFor(await localeForTruck(truck), 'errorsKitchen')('payment_not_reversed') }, { status: 500 })
      }
      // The 'deleted' path already logged inside beforeDelete (it HAD to, before the row vanished), and
      // the split-paid-step path logged its status-only revert above. The other two destroy nothing —
      // 'refunded' appends a compensating row, 'none' found nothing to reverse — so they log here,
      // best-effort, purely so that EVERY undo appears in the trail.
      if (!splitPaidStep && reversal !== 'reversed') {
        await logAction(supabase, {
          action: 'undo_collected', truckId: truck.id, orderKey, amountMinor: null,
          beforeState: { status: 'collected' },
          afterState: { status: revertTo, reversal },
          actor, source: actorSource,
        })
      }
      // paid_at AND collected_at are BOTH cleared (V9.4). Previously neither was: an order reverted to
      // confirmed/ready kept both timestamps, so the operator-cancel path (:254) and the event-cancel
      // path (events/action:202) — which both read paid_at — would promise a cash customer a refund on
      // an order that was never paid. payment_status is now canonical; paid_at remains only as a
      // compatibility timestamp, so it must not be left contradicting the ledger.
      const { error: undoErr } = await supabase.from('orders').update({ status: revertTo, status_before_collected: null, paid_at: null, collected_at: null }).eq('order_key', orderKey).eq('truck_id', truck.id)
      { const refusal = await tillClosed(undoErr); if (refusal) return refusal }
      if (undoErr) {
        console.error('[undo_collected] status update failed after the ledger was reversed:', undoErr)
        return NextResponse.json({ error: undoErr.message }, { status: 500 })
      }
      // Rebuild the date's production_slot_usage from the live orders (deterministic, idempotent — two undo
      // entry points: toast + completed list). Capacity follows the reverted status automatically because
      // the rebuild reads it AFTER this update: revert→'ready' stays FREED (buildUnitsFromOrders excludes
      // ready); revert→'confirmed'/'modified' RE-OCCUPIES the cook slot. No special-casing needed.
      if (order?.event_date) {
        await rebuildProductionSlotUsage(supabase, truck.id, order.event_date)
      }
      await noteTillActor(supabase, { truckId: truck.id, fromSeq: tillFromSeq, orderKey, action: 'undo_collected', role: tillRole })
      return NextResponse.json({ success: true, status: revertTo })
    }

    // ── EDIT ORDER ────────────────────────────────────────────────────────────
    if (action === 'edit') {
      const {
        items, slot, notes, deals: editedDeals, customerName, customerEmail, customerPhone,
        // The operator's explicit acknowledgement that lines which are NOT on the menu are being
        // saved at their advisory price: the exact server total they were shown. Echoed back so we
        // confirm the figure they saw, not whatever we happen to compute now.
        confirmUnresolvedTotal,
      } = editedOrder || {}
      const { data: orderRow } = await supabase.from('orders').select('*').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      const order = withLineNotes(orderRow)
      if (!order) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      // 🔴 france-vat-1: A FINISHED ORDER IS NOT EDITED — for every actor and every path. The screen offers Edit only on pending,
      // confirmed, modified, cooking and ready orders; the server now refuses the rest too.
      if (FINISHED_STATUSES.has(String(order.status))) return NextResponse.json(await kErr('order_finished_edit'), { status: 409 })

      // ── SERVER-AUTHORITATIVE PRICING, PRICE-LOCKED ─────────────────────────────────────────────
      // The request body's unit_price / modifier prices / deal price are ADVISORY ONLY — they say
      // WHAT was selected, never what it costs.
      //
      // PRICE-LOCK: the authoritative price for a line ALREADY on this order is the one STORED on the
      // row (`order.items` / `order.deals`, selected above). A menu price change since placement must
      // never reach an existing order — it applies to future orders only. The live menu is loaded
      // solely to price something this edit genuinely ADDS.
      //
      // The money arithmetic is delegated to calculateOrderTotal (lib/order-calculations) — the SAME
      // function the customer path and Add Order use. This replaces the third inline formula that
      // lived here, so subtotal now INCLUDES deals (order-calculations.ts:108) instead of being
      // items-only, and discount_amt is RECOMPUTED (a percentage code rescales with the edited
      // basket) instead of being read, subtracted and never written back.
      // ── loyalty-3 (the loyalty-2 review, item 7d): A REWARD LINE IN AN EDIT. Its price can't be changed (it stays exactly as stored, at
      // 0), an edit can't add one, and removing it gives the customer the reward back (as a full refund does) — loyalty_restore_reward
      // after the save. It is taken out before pricing and put back after, so the price book never sees it.
      const storedRewardLine = ((order.items || []) as Record<string, unknown>[]).find(l => l?.loyalty === true) ?? null
      const sentItems = Array.isArray(items) ? (items as Record<string, unknown>[]) : null
      const keepRewardLine = !!storedRewardLine && (sentItems === null || sentItems.some(l => l?.loyalty === true))
      const rewardRemoved = !!storedRewardLine && !keepRewardLine
      const noReward = (ls: Record<string, unknown>[]) => ls.filter(l => l?.loyalty !== true).map(l => { const c = { ...l }; for (const f of LOYALTY_LINE_FIELDS) delete c[f]; return c })
      const effItems = sentItems ? noReward(sentItems) : noReward((order.items || []) as Record<string, unknown>[])
      const storedItemsNoReward = noReward((order.items || []) as Record<string, unknown>[])
      const effDeals = editedDeals !== undefined ? editedDeals : (order.deals || [])
      // deals-1: a deal this edit ADDS (or whose picks it changes) is checked like a new order's — exactly its picks, each from its
      // slot's choices. A deal already on the order with the same picks is left alone (its deal may have been edited since).
      if (editedDeals !== undefined && Array.isArray(effDeals) && effDeals.length > 0) {
        const pickSig = (d: Record<string, unknown> | null | undefined) =>
          `${String(d?.name ?? '')}|${JSON.stringify(Object.entries((d?.slots ?? {}) as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))}`
        const storedSigs = ((order.deals || []) as Record<string, unknown>[]).map(pickSig)
        let refusal: ReturnType<typeof checkDealPicks> = null
        try {
          const cat = await loadDealCatalog(supabase, truck.id)
          refusal = checkDealPicks(effDeals, cat.bundles, cat.cats, cat.subs, cat.items, d => {
            const i = storedSigs.indexOf(pickSig(d))
            if (i < 0) return false
            storedSigs.splice(i, 1)
            return true
          })
        } catch (err) {
          console.error('[edit] deal pick check failed — refusing:', err)
          return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503 })
        }
        if (refusal) return NextResponse.json(await kErr('deal_pick_invalid', { deal: refusal.deal }, { dealPick: refusal.reason }), { status: 400 })
      }
      /* ── 🔴 THE EVENT-AWARE BOOK, FOR THE **NEW** LINES ONLY (§70) ────────────────────────────────
       * Price-lock is unchanged and is what decides: a line already on this order keeps its STORED
       * price, and the book is consulted ONLY for something this edit genuinely adds. So what event
       * pricing changes here is the price of a line the operator adds to a festival order — which is
       * the same question the walk-up path asks, and must get the same answer.
       * ⚠️ `order.event_id` IS THE ORDER'S OWN EVENT, read off the row (selected with `*` above). It
       * is NOT re-derived from the date: this order has already been placed and already says which
       * event it belongs to, so there is nothing to resolve and nothing to be ambiguous about. A null
       * event_id (an old ambiguous walk-up) resolves to menu prices, which is "do not guess".
       * ⚠️ `loadPriceBook` IS UNCHANGED AND IS WHAT THIS CALLS. */
      const eventBook = await loadEventPriceBook(supabase, truck.id, order.event_id ?? null, truck.currency ?? null)
      const priceBook = eventBook.book

      // DISCOUNT resolution. Deliberately NOT filtered on is_active: the order already carries this
      // code, and an operator deactivating a code for NEW customers must not retroactively re-charge
      // an existing one. If the code row is gone entirely we cannot rescale it, so we honour the
      // amount already promised as a FIXED discount and flag it as unresolvable (below) so the
      // operator sees that the server could not verify it. No discount_code ⇒ no discount, full stop:
      // that is what makes discount_amt mean "money deducted" on every path (see §4b).
      let discountCodeRow: DiscountCode | null = null
      const unresolvedDiscount: { kind: 'discount'; name: string; advisoryPrice: number }[] = []
      if (isLoyaltyCode(order.discount_code)) {
        // loyalty-2: a stamp card's money-off reward — the amount promised at checkout, kept as a fixed discount (no code row exists).
        discountCodeRow = { code: String(order.discount_code), type: 'fixed', value: Number(order.discount_amt) || 0 }
      } else if (order.discount_code) {
        const { data: codeRow } = await supabase
          .from('discount_codes_db')
          .select('code, type, value')
          .eq('truck_id', truck.id)
          .eq('code', String(order.discount_code).toUpperCase())
          .maybeSingle()
        if (codeRow) {
          discountCodeRow = codeRow as unknown as DiscountCode
        } else {
          const stored = Number(order.discount_amt) || 0
          discountCodeRow = { code: String(order.discount_code), type: 'fixed', value: stored }
          unresolvedDiscount.push({ kind: 'discount', name: String(order.discount_code), advisoryPrice: stored })
        }
      }

      // The stored row IS the price source. `order` was selected with `*` at the top of this handler,
      // so items/deals here are exactly what is persisted — never anything from the request body.
      const repriced = repriceOrder(
        effItems as never, effDeals, priceBook,
        { items: storedItemsNoReward as never, deals: order.deals },   // loyalty-3: the reward line priced by nobody
        discountCodeRow,
      )
      const newSubtotal = repriced.calculation.subtotal     // items + deals (order-calculations.ts:108)
      const newDiscountAmt = repriced.calculation.discountAmt
      // PENCE FIRST, then pounds from the pence. A percentage code is the one way an order total can
      // land on a fraction of a penny (10% of £10.05 = £1.005); rounding to pence HERE and deriving
      // `total` from that means total and total_minor are the same number by construction, instead of
      // JS float rounding and Postgres numeric(8,2) rounding independently and disagreeing by 1p.
      // For every total that is already 2dp — i.e. all of them today — this is an exact round-trip.
      // ── 🔴 Phase 3: RE-PRICED THROUGH THE ENGINE (lib/order-charges chargesForEdit). Tax is recomputed on
      // the new food under the order's own snapshot (D4); an online tip keeps its percentage, never above
      // the original amount (D14); a service fee is recomputed, never above the original; and an edit
      // never ADDS a charge the order did not have. GB: tax included, nothing else → the grand total is
      // the food, the same number as before Phase 3.
      // world-countries-1: in the ORDER's currency's minor units (whole yen for JPY).
      const editFoodMinor = toMinor(repriced.calculation.total, order.currency ?? truck.currency)
      // ── 🔴 france-vat-1: THE RATES, LOCKED LIKE THE PRICES (lib/order-tax.ts). A line already on the order keeps the rate it was
      // stamped with (an older, unstamped line: the order's own stored rate); a line this edit adds takes its dish's rate, else the
      // order's stored default (D4). The discount is spread again over the edited food.
      const editRules = await loadChargeRules(truck)
      // france-receipts-1: an order SOLD under franchise en base (its own stamp, orders.vat_regime — not the truck's regime today) stays
      // at 0 %: a line this edit adds is at 0 % too. Every other order is re-priced exactly as before.
      const editFranchise = order.vat_regime === 'franchise' && franchiseApplies(order.country ?? truck.country, 'franchise')
      const editTax = lineTax({
        items: repriced.items, deals: repriced.deals, foodMinor: editFoodMinor,
        book: editFranchise ? franchiseTaxBook(taxBookOf(priceBook, order.currency ?? truck.currency)) : taxBookOf(priceBook, order.currency ?? truck.currency),
        defaultRate: rulesForStoredOrder(editRules, order).taxRateMilli,
        currency: order.currency ?? truck.currency,
        stored: { items: order.items, deals: order.deals },
      })
      // delivery-1: an edit never turns delivery into pickup (order_type is not in the patch). Free-from is re-applied to the new food
      // total: at or over it the charge is 0; under it the order keeps the charge it was placed with (the truck's, if it was free).
      const isDeliveryEdit = order.order_type === 'delivery'
      const editDs = isDeliveryEdit ? deliverySettingsOf(truck) : null
      // delivery-7: a charge staff edited in Add order is kept exactly as set; a phone order (source 'manual') that was free starts
      // again from the phone-order charge, not the online one.
      const editBaseFee = editDs ? (order.source === 'manual' ? (editDs.phoneFeeMinor ?? editDs.feeMinor) : editDs.feeMinor) : 0
      const editDeliveryMinor = editDs
        ? (order.delivery_fee_edited === true ? Number(order.delivery_fee_minor ?? 0)
          : editDs.freeFromMinor != null && editFoodMinor >= editDs.freeFromMinor ? 0 : (Number(order.delivery_fee_minor ?? 0) > 0 ? Number(order.delivery_fee_minor) : editBaseFee))
        : undefined
      const editCharges = chargesForEdit(editFoodMinor, editRules, order, editTax.parts, editDeliveryMinor)
      const newTotalMinor = editCharges.totalMinor
      const newTotal = fromMinor(newTotalMinor, order.currency ?? truck.currency)
      const unresolved = [...repriced.unresolved, ...unresolvedDiscount]

      // ── CONFIRM UNPRICEABLE NEW LINES ──────────────────────────────────────────────────────────
      // Under price-lock there is no menu-drift delta to surface: an existing line's price CANNOT
      // move, and a new line is priced off the same live menu the operator's modal is showing, so
      // client and server agree by construction. The only thing left worth stopping for is a
      // genuinely NEW item / modifier / bundle whose name is not on the menu at all — there is no
      // authoritative price for it, so we fall back to the advisory figure and make the operator say
      // yes to that explicitly. Nothing is written on this branch.
      //
      // Rare by construction: the edit modal only offers names that exist on the live menu, so this
      // needs the menu to have changed under the operator (or a hand-crafted request).
      //
      // A DELETED DISCOUNT CODE rides in the same set. It is not a "new line", but it is the same
      // class of problem — a name we cannot price, where the fallback is a guess — and unlike a menu
      // price it is not locked (a code must rescale to the edited basket). Silently applying a
      // guessed discount is worse than asking, so it prompts too.
      //
      // Strictly `typeof number` — Number(null) and Number('') are 0, which would read as a genuine
      // acknowledgement of a £0.00 total.
      const acknowledged = typeof confirmUnresolvedTotal === 'number'
        && Number.isFinite(confirmUnresolvedTotal)
        && Math.abs(confirmUnresolvedTotal - newTotal) <= 0.005
      if (unresolved.length > 0 && !acknowledged) {
        return NextResponse.json({
          needsPriceConfirm: true,
          total:             newTotal,
          subtotal:          newSubtotal,
          discountAmt:       newDiscountAmt,
          unresolved,
        }, { status: 409 })
      }

      // Persist deals in EXACTLY the Add Order shape {name, slots, slotModifiers, slotNotes,
      // price} — price is the AUTHORITATIVE bundle price (the stored one for a deal already on the
      // order, the current bundles_db one for a newly added deal), which is the same figure the total
      // uses and what OrderCard's deal price column reads. UI-only fields (isNew /
      // itemsTakenFromBasket) are dropped, so an edit-saved deal renders byte-identically to an
      // Add-Order deal.
      const dealsCanonical = repriced.deals.map(d => ({
        name: d.name,
        slots: d.slots ?? {},
        slotModifiers: d.slotModifiers ?? {},
        slotNotes: d.slotNotes ?? {},
        price: Number(d.price) || 0,
      }))
      // An untouched order that never had deals keeps its stored value (null stays null) — only an
      // order that HAS deals, or whose deals were edited, gets the canonical array written.
      // france-vat-1: each deal carries its rate split (stamped in repriced.deals' order, which dealsCanonical keeps).
      const dealsToStore = (editedDeals === undefined && dealsCanonical.length === 0) ? order.deals : stampDeals(dealsCanonical, editTax.dealStamps)

      const newSlot = slot !== undefined ? slot : order.slot
      // ── P3: THE EDIT LOCK, TAKEN BEFORE THE ROW IS WRITTEN (19 September 2026) ─────────────────
      // With the batch-reservation switch ON an edit is an admission: it frees this order's load and
      // reservation and re-admits it at its (possibly new) time against the state read under the SAME
      // per-event lock the placements hold. The lock used to be taken just before the re-booking, AFTER
      // the row update below — so a contended edit that could not get the lock had already saved the
      // edit and then either ran the re-booking unlocked (the first P3 build) or, had it refused, would
      // have said "try again" about an order it had already changed. Now: no lock ⇒ NOTHING is written,
      // and the operator gets the manual path's busy answer (same status, same shape, same handling).
      // 🔴 SWITCH OFF ⇒ NO LOCK, NO REFUSAL, NO CHANGE: editNeedsLock is false, editLock is null, the
      // try/finally below adds nothing — the OFF edit flow is byte-for-byte HEAD's.
      // The lock condition is the re-booking block's own (an event date and an item or slot change).
      const editBatchOn = resolveBatchReservations(truck)
      // delivery-1: a delivery order's time change takes the lock too — its half-hour is re-checked under it.
      const deliverySlotMoved = isDeliveryEdit && slot !== undefined && slot !== order.slot
      const editNeedsLock = (editBatchOn || deliverySlotMoved) && !!order.event_date && !!(items || slot !== undefined)
      const editLock = editNeedsLock ? await acquireEventLock(truck.id, order.event_date) : null
      if (editNeedsLock && !editLock?.ok) {
        // The manual path's busy response, verbatim in status and shape (409, { error, retry: true }):
        // the dashboard reads `retry` and keeps the operator's edits on screen for another go.
        return NextResponse.json(
          await kErr('busy_retry_edit', {}, { retry: true }),
          { status: 409 },
        )
      }
      let slotWarning: string | null = null
      const deliveryPatch: Record<string, unknown> = {}
      let deliveryWarning: string | null = null
      try {
      // ── delivery-1: THE TIME (the half-hour re-checked with this order left out; the promised time moves with it) and THE ADDRESS
      // (the area re-checked — a warning, never a block: outside or unchecked sets delivery_override).
      if (isDeliveryEdit && editDs) {
        const { data: dEv } = order.event_id
          ? await supabase.from('truck_events').select(`${DELIVERY_EVENT_COLUMNS}, start_time, end_time`).eq('id', order.event_id).maybeSingle()
          : { data: null as { postcode?: string | null; start_time?: string | null; end_time?: string | null } | null }
        if (deliverySlotMoved && newSlot) {
          const limits = { mins: Number(order.delivery_mins ?? editDs.mins), maxPer30: editDs.maxPer30 }
          const counts = await eventWindowCounts(supabase, order.event_id ?? null, orderKey)
          const last = lastReadyMins(eventEndMins(dEv?.start_time, dEv?.end_time), limits.mins)
          const readyM = eventTimeMins(dEv?.start_time, dEv?.end_time, String(newSlot))
          // delivery-1b (Dominic, 15 Dec): staff may move a delivery into a FULL half-hour after a warning — accepted only with
          // the explicit `deliveryWindowAck`. Past the event's end stays refused (there is no time left to deliver in).
          if (last != null && readyM != null && readyM > last) return NextResponse.json(await kErr('delivery_window_full'), { status: 409 })
          if (!windowHasRoom(String(newSlot), limits, counts) && editedOrder?.deliveryWindowAck !== true) {
            return NextResponse.json({ ...(await kErr('delivery_window_full')), needsWindowConfirm: true }, { status: 409 })
          }
          deliveryPatch.delivery_due_at = order.event_date
            ? deliveryDueAt(order.event_date, dEv?.start_time, dEv?.end_time, String(newSlot), limits.mins, await truckTimeZone(truck))
            : null
        }
        const ed = editedOrder?.delivery && typeof editedOrder.delivery === 'object' ? editedOrder.delivery as Record<string, unknown> : null
        if (ed) {
          const str = (k: string, max: number) => (typeof ed[k] === 'string' ? (ed[k] as string).trim().slice(0, max) : '')
          // delivery-2: read in the country's format; a field the edit leaves out keeps the stored one.
          const g = await deliveryGeoFor(truck.country)
          const before = deliveryAddressOf(order.delivery_address, g.format)
          const { addr } = parseDeliveryAddress({
            street: str('street', 120) || before?.street || '',
            flat: typeof ed.flat === 'string' ? str('flat', 80) : (before?.flat ?? ''),
            town: str('town', 80) || before?.town || '',
            region: str('region', 40) || before?.region || '',
            postcode: str('postcode', 12) || before?.postcode || '',
          }, g.format)
          deliveryPatch.delivery_address = addr
          if (typeof ed.note === 'string') deliveryPatch.delivery_note = str('note', 300) || null
          // The area is re-checked when what it is decided by changes: the postcode (GB), else the street, town, region or postcode.
          const keyOf = (a: { street?: string; town?: string; region?: string; postcode?: string } | null) => g.check === 'postcode'
            ? String(a?.postcode ?? '').replace(/\s/g, '').toUpperCase()
            : [a?.street, a?.town, a?.region, a?.postcode].map(x => String(x ?? '').replace(/\s+/g, ' ').trim().toLowerCase()).join('|')
          if (keyOf(addr) !== keyOf(before)) {
            const area = await checkDeliveryArea({ country: truck.country, ctx: g.geo, event: dEv ?? {}, radiusM: editDs.radiusM, by: g.check === 'postcode' ? 'postcode' : 'address', customer: addr })
            deliveryPatch.delivery_lat = area.point?.lat ?? null
            deliveryPatch.delivery_lng = area.point?.lng ?? null
            deliveryPatch.delivery_distance_m = area.distanceM
            deliveryPatch.delivery_override = area.result === 'inside' ? null : area.result === 'outside' ? 'outside_area' : 'not_checked'
            if (area.result !== 'inside') deliveryWarning = String(deliveryPatch.delivery_override)
          }
        }
      }
      // CHECK THE WRITE. This update used to discard its result and the handler reported success
      // regardless — a failed write looked identical to a saved edit, and the operator only found out
      // when a later refetch showed the old order. Now a failure is a real error.
      /* ── 🔴 THE AUDIT FIELDS, PAIRED AGAINST THE STORED LINES ─────────────────────────────────
       * A LOCKED line keeps the `menu_price` / `price_basis` that were stored WITH its locked price;
       * a line this edit ADDED gets today's. `stampEditedLines` replicates `repriceOrder`'s own
       * identity-queue pairing so duplicates line up — see its header. With nothing stored and no
       * event pricing it returns `repriced.items` itself, so an ordinary edit writes the same bytes
       * as before this build. */
      // france-vat-1: + each line's dish id and rate (stampEditedLines keeps repriced.items' order, so the stamps line up).
      const itemsToStoreNoReward = stampItems(stampEditedLines(repriced.items, storedItemsNoReward as never, eventBook.menuPrice, eventBook.basisByName), editTax.itemStamps)
      const itemsToStore = keepRewardLine ? [...itemsToStoreNoReward, storedRewardLine] : itemsToStoreNoReward   // loyalty-3: kept exactly as stored

      // france-records-1: the patch is kept so the edit's audit row can say what changed (before → after).
      const editPatch = {
        // Items carry the AUTHORITATIVE unit_price (and modifier prices): the locked-in figure for a
        // line already on the order, the current menu figure for one this edit added. Writing them
        // back means the stored line prices and the stored total can never disagree — and it is what
        // keeps the price locked for the NEXT edit too, since that edit reads this row.
        items:    itemsToStore,
        deals:    dealsToStore,
        slot:     newSlot,
        notes:    notes    !== undefined ? notes : order.notes,
        // Customer contact — all optional; blank clears to null. Preserve when not sent.
        // Blank name → the "Walk-up" sentinel (same default as the manual insert), so a
        // walk-up edited with the name left empty still reads "Walk-up", not blank.
        customer_name:  customerName  !== undefined ? ((customerName || '').trim() || WALK_UP_NAME) : order.customer_name,
        customer_email: customerEmail !== undefined ? (customerEmail || null) : order.customer_email,
        customer_phone: customerPhone !== undefined ? (customerPhone || null) : order.customer_phone,
        total:       newTotal,
        subtotal:    newSubtotal,
        discount_amt: newDiscountAmt,
        // §4a — pence, derived server-side from the server total. Never client-supplied.
        total_minor: newTotalMinor,
        // Phase 3: the whole snapshot, re-written with the re-priced amounts.
        ...editCharges.snapshot,
        ...deliveryPatch,   // delivery-1 (never order_type)
        status:   'modified',
      }
      const editSplit = splitLineNotes(editPatch.items, editPatch.deals)   // france-notes-1: notes → line_notes (cleared once none is left)
      const editStored = { ...editPatch, items: editSplit.items, deals: editSplit.deals, ...(editSplit.line_notes || orderRow?.line_notes != null ? { line_notes: editSplit.line_notes } : {}) }
      const { error: updateErr } = await supabase.from('orders').update(editStored).eq('order_key', orderKey).eq('truck_id', truck.id)
      { const refusal = await tillClosed(updateErr); if (refusal) return refusal }
      if (updateErr) {
        console.error('[edit] order update failed:', updateErr.message, updateErr.details, updateErr.hint)
        return NextResponse.json(await kErr('edit_save_failed'), { status: 500 })
      }
      // loyalty-3: the free dish was taken off — the customer gets their reward back (idempotent; never fails the edit)
      if (rewardRemoved) {
        try {
          const { error: rErr } = await supabase.rpc('loyalty_restore_reward', { p_order_key: orderKey, p_now: new Date().toISOString() })
          if (rErr) console.error('[edit] the reward could not be restored (order saved):', rErr.message)
        } catch (e) { console.error('[edit] the reward could not be restored (order saved):', e instanceof Error ? e.message : e) }
      }
      // france-records-1: the edit, in action_audit_log — items, deals and totals before and after (no customer details, no notes).
      await logOrderEvent(supabase, { action: 'order_edited', truckId: truck.id, orderKey, before: order, after: { ...order, ...editPatch }, actor, source: actorSource })

      // ── 🔴 THE TOTAL MOVED, SO THE MONEY QUESTION HAS A NEW ANSWER. RECOMPUTE IT. ────────────────
      // ── WHAT THIS FIXES ─────────────────────────────────────────────────────────────────────────
      // Order 59, 13 August: paid 650 by card, edited to 1300, and `orders.payment_status` still read
      // 'paid' with `amount_paid` 6.50 against a total of 13.00. balance = total_minor - paid, and this
      // handler is the ONLY thing in the codebase that moves the first term. Every ledger writer already
      // recalculates; nothing did when the OTHER side of the subtraction changed.
      // 🔴 HERE, NOT LATER. Directly after the write that changed the total and BEFORE the email below,
      // so the resolver that composes the customer's sentence and the row a refetching dashboard reads
      // are looking at the same recomputed state. Later would be a window; earlier would recompute
      // against the old total.
      // ⚠️ IT DOES NOT DECIDE ANYTHING — it recomputes from the ledger, which this handler does not
      // touch. `amount_paid` cannot move (no payment happened); only `payment_status` can, and only to
      // the answer getOrderBalance was already giving the operator's card. An upward edit of a paid
      // order goes 'paid' -> 'part_paid', which is the chip they are already looking at.
      // ⚠️ NON-FATAL, and deliberately the same shape as the slot re-booking below: the edit is already
      // saved and correct, the LEDGER is untouched and still authoritative, and every ledger-derived
      // surface (the card, the ticket, the emails) is right with or without this line. Losing an
      // operator's edit over a cache write would be far worse than a stale cache that the next payment
      // event repairs.
      try {
        const recalculated = await recalcOrderPayment(supabase, orderKey)
        console.log(
          `[edit] order_key=${orderKey} repriced to ${newTotalMinor} — payment cache recomputed: ` +
          `status=${recalculated.status} paid_minor=${recalculated.paidMinor} balance_minor=${recalculated.balanceMinor}`,
        )
      } catch (recalcErr) {
        console.error(
          `[edit] 🔴 PAYMENT CACHE NOT UPDATED for order_key=${orderKey} after repricing to ${newTotalMinor} — ` +
          `orders.payment_status and amount_paid still describe the OLD total. The edit IS saved and the ` +
          `ledger is unaffected; re-run recalcOrderPayment for this order to repair:`,
          recalcErr instanceof Error ? recalcErr.message : recalcErr,
        )
      }

      // Slot re-booking is reported, NOT rolled back: the order above is already saved and correct.
      // A capacity-board write failure is a display/planning problem that the next rebuild self-heals
      // — losing the operator's edit over it would be far worse.
      if (order.event_date && (items || slot !== undefined)) {
        // P3: with the switch ON this runs under the edit lock taken above the row update — free this
        // order's own load and reservation, re-check it from scratch at its (possibly new) time against
        // the state read under the lock, reserve; the finally below releases. Nothing else moves.
        // `acquireEventLock` is NOT re-entrant (one booking_locks row per truck+date), so nothing called
        // in here may take it again — scripts/batch-reservation-edit-lock.cjs checks.
        const itemCatMap = await buildItemCatMap(supabase, truck.id)
        // REMOVE uses the PRIOR stored state (old items + old deals) to subtract exactly
        // what was previously booked. ADD uses the EDITED state — the SAME items+deals
        // written to the row above — so a deal CHANGE re-counts production usage correctly
        // (Gap 4). Deal constituents are counted via normaliseOrderLines' deals arg.
        const oldLines = normaliseOrderLines(order.items || [], order.deals)
        const newDeals = editedDeals !== undefined ? editedDeals : order.deals
        const newLines = normaliseOrderLines(items || order.items || [], newDeals)
        // No slot gate: order.slot / newSlot may be null (ASAP) — both resolve to the
        // event-start window inside the helpers, so old usage is freed and new re-booked.
        const unbooked = await removeOrderFromProductionSlot(
          supabase, truck.id, order.event_id, order.slot, oldLines, itemCatMap
        )
        const rebooked = await addOrderToProductionSlot(
          supabase, truck.id, order.event_id, newSlot, newLines, itemCatMap
        )
        // P2/P3: the edited order's reservation, its own row only. Switch ON ⇒ re-admitted from scratch at
        // newSlot against the state WITHOUT this order (units after the unbook, reservations excluding
        // it); fits ⇒ 'fit', else 'override' (the operator confirmed the warning client-side). OFF ⇒ P2.
        if (order.event_id) {
          if (editBatchOn && newSlot) {
            const rec = await admitForManual(supabase, truck.id, order.event_id, order.event_date, orderKey, String(newSlot), newLines, itemCatMap)
            await writeReservationRecord(supabase, { truckId: truck.id, orderKey, record: rec })
          } else await writeCookingReservation(supabase, { truckId: truck.id, eventId: order.event_id, orderKey })
        }
        const slotErrors = [unbooked.error, rebooked.error].filter(Boolean)
        if (slotErrors.length) {
          console.error('[edit] production slot re-booking failed (order WAS saved):', slotErrors.join(' | '))
          slotWarning = translatorFor(await localeForTruck(truck), 'errorsKitchen')('slot_board_not_updated')   // languages-1
        }
      }
      } finally { if (editLock?.ok) await releaseEventLock(truck.id, order.event_date) }

      if (order.customer_email) {
        // ── 🔴 WAS "THE ONE SITE THAT DOES NOT USE formatConfirmationEmail". IT DOES NOW. ────────
        // The hand-built template that stood here is gone; see the note at the send below for what it
        // rendered and why 12px grey was the wrong place for the only fact this email exists to carry.
        // ⚠️ NO CAPTURE HAPPENS ON THIS PATH, so this reads. An edit does not confirm anything.
        // ⚠️ AND A LIMIT, STATED RATHER THAN PAPERED OVER: editing an order whose card is ALREADY
        // CAPTURED changes the total, and the captured amount does not follow it. The customer is told
        // the new total and that their payment has gone through, which are both true and do not add up.
        // Reconciling a repriced capture is a money change and is out of scope here.
        // ── 🔴 THE STATE AND THE FIGURES, FROM ONE RESOLUTION. ────────────────────────────────────
        // An edit is the one action that can turn a settled order into a part-paid one, or leave a hold
        // covering only part of the new total — so this is the site most likely to render 'part_paid' or
        // 'held_short', and a customer reading "New total £13.00" needs the numbers, not a vague
        // sentence. Read AFTER the repricing above, so the balance is the new total minus what was taken.
        // ⚠️ THIS USED TO BE TWO CALLS — resolveEmailPaymentState, then readOrderBalance a dozen lines
        // later for the same two rows. resolveEmailPayment returns the figures it already computed, so
        // the second read is gone and the sentence and the numbers can no longer come from two reads
        // taken at different instants.
        const payFacts = await resolveEmailPayment(supabase, orderKey)
        const paymentState = payFacts.state
        const payAmounts = typeof payFacts.paidMinor === 'number' && typeof payFacts.balanceMinor === 'number'
          ? { paidMinor: payFacts.paidMinor, balanceMinor: payFacts.balanceMinor, heldMinor: payFacts.heldMinor }
          : undefined
        // ⚠️ `paymentNote` is no longer called here — formatConfirmationEmail resolves the same sentence
        // from `paymentState` + the figures below and renders its PROMINENT form. One resolution, one
        // renderer; this call site no longer picks which of the four strings to show.
        // The SERVER-priced items/deals — the same figures that were just persisted, so the
        // customer's email can never quote a price the order row doesn't hold.
        const finalItems = repriced.items.map(i => ({
          name: i.name,
          quantity: i.quantity,
          unit_price: i.unit_price,
          modifiers: i.modifiers,
          specialInstructions: typeof i.specialInstructions === 'string' ? i.specialInstructions : undefined,
        }) as Record<string, unknown>)
        // loyalty-3: the free dish the order kept, "{dish} (loyalty reward)" at 0 in the email (lib/email.ts reads `loyalty`)
        if (keepRewardLine && storedRewardLine) finalItems.push({ name: storedRewardLine.name, quantity: 1, unit_price: 0, modifiers: [], loyalty: true })
        const emailDeals = dealsCanonical
        const slotToShow = slot !== undefined ? slot : order.slot

        // ── 🔴 THIS EMAIL NOW USES formatConfirmationEmail, LIKE EVERY OTHER ONE. ────────────────────
        // ── WHAT IT REPLACES, AND WHY THE HAND-BUILT TEMPLATE HAD TO GO ─────────────────────────────
        // It built its own HTML and rendered `payNote.short` into
        //     <p style="color:#94a3b8;font-size:12px">... · Powered by HatchGrab · hatchgrab.com</p>
        // — 12px, grey, sharing a line with the footer credit. So the ONE email whose entire purpose is
        // that the money changed put the money sentence where a reader's eye goes last, styled as
        // boilerplate. The shared template renders the SAME sentence as `payNote.html`: a bordered,
        // centred, 16px box — amber when something is still to pay, indigo for a hold, green when it is
        // settled. The sentence, the figures and the colours already existed; only the placement moves.
        // ⚠️ NOTHING ABOUT THE MONEY CHANGES. No amount, no arithmetic, no capture — `payFacts` above is
        // the same single resolution it always was, and it is passed through rather than re-derived.
        // ✅ It also brings the cancel link, the venue and the contact block this template never had —
        // and that link is now honest, because 'modified' can be cancelled again (orders/cancel/route.ts).
        // ⚠️ Venue is passed as null: the hand-built template showed none, so nothing is lost, and looking
        // it up would add a query to the edit path for a field this email has never carried.
        const editMoney = await moneyFormatForOrder(order)
        const { html, text } = formatConfirmationEmail({
          money: editMoney,
          time: await truckTimeSettings(truck),
          // france-receipts-1: the receipt number, the date of sale, the business details, France's franchise line (lib/receipt.ts)
          receipt: await receiptForRow(order, truck, await truckTimeSettings(truck), editMoney.locale),
          phoneCountry: truck.country,
          orderId: order.id,
          orderKey,
          customerName: order.customer_name,
          truckName: truck.name,
          items: finalItems as never,
          deals: emailDeals,
          slot: slotToShow,
          discountAmt: newDiscountAmt,
          discountCode: order.discount_code ?? null,   // loyalty-rewards-3: the edit keeps a reward's marker
          total: newTotal,
          charges: editCharges.snapshot,   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
          notes: notes !== undefined ? notes : order.notes,
          autoAccepted: true,
          paymentState,
          paidMinor: payAmounts?.paidMinor,
          balanceMinor: payAmounts?.balanceMinor,
          heldMinor: payAmounts?.heldMinor,
          venueName: null,
          venueTown: null,
          venuePostcode: null,
          preferredContactMethod: truck.preferred_contact_method ?? null,
          contactPhone: truck.contact_phone ?? null,
          whatsappSender: truck.whatsapp_sender ?? null,
          socialFacebook: truck.social_facebook ?? null,
          socialInstagram: truck.social_instagram ?? null,
          contactEmail: truck.contact_email ?? null,
          allowCancellation: truck.allow_customer_cancellation ?? true,
          cancellationCutoffMins: truck.cancellation_cutoff_mins ?? 30,
          baseUrl: process.env.NEXT_PUBLIC_HATCHGRAB_URL,
          truckSlug: truck.slug ?? undefined,
        })

        // ── 🔴 THE DIRECTION OF THE CHANGE GOES IN THE SUBJECT LINE. ────────────────────────────────
        // The body says what is still to pay; it does not say whether this edit made the order dearer or
        // cheaper, and the shared template has no "previous total" to show without changing a template
        // every other email depends on. The subject is this call site's own, so the plainest possible
        // English goes there — it is also the only part a customer reads before deciding to open anything.
        //   dearer   "Order #12 updated - now £13.00 (was £10.00)"
        //   cheaper  "Order #12 updated - now £6.50 (was £10.00)"
        //   same     "Order #12 updated"
        // ⚠️ NO WORD ABOUT CHARGING OR REFUNDING. A downward edit RELEASES part of a hold, which is not a
        // refund, and an upward one may be owed at the hatch rather than taken from the card. Both facts
        // belong to the payment box, which states them from the resolver. This line states the totals and
        // stops — two numbers a customer can check against their own memory of the order.
        const oldTotal = Number(order.total)
        const totalMoved = Number.isFinite(oldTotal) && Math.abs(oldTotal - newTotal) >= 0.005
        const tEdit = translatorFor(editMoney.locale, 'emailCustomer')
        const subject = totalMoved
          ? tEdit('updated.subjectTotalMoved', { id: order.id, total: formatMajor(newTotal, editMoney), previous: formatMajor(oldTotal, editMoney) })
          : tEdit('updated.subject', { id: order.id })

        // Send via the shared, HatchGrab-branded, Brevo-verified sender (same path as the
        // confirmation/new-order emails) — replaces the inline notifyCustomer (Village Foodie).
        await sendEmailUnlessDemo(truck, {
          to: order.customer_email,
          subject,
          html,
          text,
          truckName: truck.name,
        })
      }
      await noteTillActor(supabase, { truckId: truck.id, fromSeq: tillFromSeq, orderKey, action: 'edit', role: tillRole })
      return NextResponse.json({
        success: true,
        status: 'modified',
        total: newTotal,
        ...(slotWarning ? { slotWarning } : {}),
        ...(deliveryWarning ? { deliveryWarning } : {}),   // delivery-1: 'outside_area' | 'not_checked' — saved, flagged
      })
    }

    // ── 🔴 REFUND — OPERATOR-AUTHORISED, CARD ONLY ────────────────────────────────────────────────
    // ── WHAT THIS ROUTE DOES AND DOES NOT DECIDE ──────────────────────────────────────────────────
    // It decides NOTHING about money. The amount, the reason and the note arrive from a form; every
    // question that matters — is there a card charge, how much has already gone back, does this fit —
    // is answered inside lib/payments/refund, from our ledger and from Stripe. This handler validates
    // the SHAPE of the request and renders the outcome.
    // ⚠️ NOT OFFLINE-REPLAYABLE, AND DELIBERATELY NOT IN THE OUTBOX. A queued refund would be a Stripe
    // call replayed blind against a position that has since moved. The card submits it online only.
    if (action === 'refund') {
      const rawAmount = body.amount_minor
      const reason = body.reason
      const note = typeof body.note === 'string' ? body.note.trim() : ''
      if (!REFUND_REASONS.includes(reason)) {
        return NextResponse.json(await kErr('refund_reason_required'), { status: 400 })
      }
      // ⚠️ THE NOTE IS REQUIRED FOR 'other' AND THE SERVER SAYS SO TOO. A required field enforced only in
      // the browser is a field that is empty in the audit log the first time somebody uses a stale tab.
      if (reason === 'other' && !note) {
        return NextResponse.json(await kErr('refund_note_required'), { status: 400 })
      }
      const amountMinor = typeof rawAmount === 'number' ? Math.round(rawAmount) : NaN
      if (!Number.isFinite(amountMinor) || amountMinor <= 0) {
        return NextResponse.json(await kErr('refund_amount_invalid'), { status: 400 })
      }
      // till-pack-2: a COUNTER refund (API only — no screen sends this yet): `refund_channel: 'in_person'` with `method` 'cash' | 'card'.
      // Absent, the refund is the online card refund exactly as before. A counter refund sends no customer email (no customer output changes).
      const inPerson = body.refund_channel === 'in_person' && (body.method === 'cash' || body.method === 'card') ? { method: body.method as 'cash' | 'card' } : null
      if (body.refund_channel === 'in_person' && !inPerson) return NextResponse.json(await kErr('refund_amount_invalid'), { status: 400 })
      const outcome = await refundOrder(supabase, {
        orderKey, truckId: truck.id, amountMinor, reason, note: note || null, actor, source: actorSource, inPerson,
      })
      if (outcome.status === 'refunded') await noteTillActor(supabase, { truckId: truck.id, fromSeq: tillFromSeq, orderKey, action: inPerson ? 'counter_refund' : 'refund', role: tillRole })
      // ── 🔴 TELL THE CUSTOMER, AND ONLY WHEN THE MONEY HAS ACTUALLY MOVED. ───────────────────────
      // ⚠️ NOT WHEN THIS REFUND IS PART OF A CANCELLATION. The cancellation email says what happened to
      // the money in its own sentence, so sending this too would be two emails about one event. The
      // client's cancel flow sets `refund_context: 'cancellation'`.
      // ⚠️ AND NOT ON A PENDING REFUND. Stripe has accepted it and nothing has left the account; an
      // email saying "refunded" would be the false-success class in the customer's inbox, where it
      // cannot be corrected. The webhook settles it later and the operator sees the pending sentence.
      if (outcome.status === 'refunded' && body.refund_context !== 'cancellation' && !inPerson) {
        const { data: refundedOrder } = await supabase
          .from('orders').select('id, customer_name, customer_email, currency, country').eq('order_key', orderKey).eq('truck_id', truck.id).single()
        if (refundedOrder?.customer_email && !isDemoIdentifier(truck.id)) {
          // The CHARGED total, so the email can tell a full refund from a partial one without guessing.
          const rows = await readLedger(supabase, orderKey)
          const chargedMinor = rows
            .filter(r => r.kind === 'charge' && r.channel === 'online')
            .reduce((sum, r) => sum + r.amount_minor, 0)
          try {
            await sendRefundEmail({
              money: await moneyFormatForOrder(refundedOrder),
              to: refundedOrder.customer_email,
              customerName: refundedOrder.customer_name || 'there',
              orderId: String(refundedOrder.id),
              truckName: truck.name,
              amountMinor: outcome.amountMinor,
              chargedMinor: chargedMinor || outcome.amountMinor,
            })
          } catch (mailErr) {
            // The money has gone back either way. An email failure must not read as a refund failure.
            console.error(`[refund] email failed for order_key=${orderKey} (the refund itself succeeded):`, mailErr)
          }
        }
      }
      switch (outcome.status) {
        case 'refunded':
          return NextResponse.json({
            success: true, refunded: true, refundId: outcome.refundId, amountMinor: outcome.amountMinor,
            status: outcome.balance?.status ?? null,
          })
        case 'pending':
          // 🔴 A 200, AND IT MUST NOT SAY "REFUNDED". Stripe has accepted it and the money has not moved;
          // the ledger is untouched and the order still reads paid. Reporting success here is the
          // false-success class this codebase has already paid for twice.
          return NextResponse.json({
            success: true, refunded: false, pending: true, refundId: outcome.refundId, amountMinor: outcome.amountMinor,
          })
        case 'refused':
          // 409, like every other guard refusal on this route, carrying the figure the operator needs.
          return NextResponse.json(
            await kErr(outcome.code, outcome.params, { refundRefused: outcome.reason, remainingMinor: outcome.remainingMinor }),
            { status: 409 },
          )
        default:
          // Our own failure carries its code; Stripe's or the network's words are passed on as they came.
          return NextResponse.json(outcome.code ? await kErr(outcome.code, outcome.params) : { error: outcome.detail }, { status: 502 })
      }
    }

    // ── ITEM AVAILABILITY (sold out toggle) — PER-EVENT (Phase 5) ──────────────
    if (action === 'set_item_availability') {
      if (!itemName) return NextResponse.json(await kErr('item_name_required'), { status: 400 })
      const { event_id } = body
      if (!event_id) return NextResponse.json(await kErr('event_id_required'), { status: 400 })
      // Omit stock_count → preserved on an existing row, defaults null on a new row (no ceiling
      // override). Writes only this event's row (onConflict event_id,item_name).
      await supabase.from('event_item_stock').upsert({
        truck_id:  truck.id,
        event_id,
        item_name: itemName,
        available: available !== false,
      }, { onConflict: 'event_id,item_name' })
      return NextResponse.json({ success: true, item: itemName, available })
    }

    // ── GET ITEM OVERRIDES — PER-EVENT (Phase 5) ───────────────────────────────
    if (action === 'get_item_overrides') {
      const { event_id } = body
      if (!event_id) return NextResponse.json({ success: true, soldOut: [] })
      const { data } = await supabase
        .from('event_item_stock').select('item_name')
        .eq('truck_id', truck.id).eq('event_id', event_id).eq('available', false)
      return NextResponse.json({ success: true, soldOut: (data || []).map((r: any) => r.item_name) })
    }

    // ── UPDATE EVENT TIMES ────────────────────────────────────────────────────
    if (action === 'update_event') {
      // events-create-2: `event_date` and the truck's-today default it fed (Phase 2B) served only the draft insert removed below.
      const { event_id, start_time, end_time } = body
      if (event_id) {
        // LIVE-TIME GATE: never leave a LIVE event (confirmed/open) timeless. A draft may still be cleared.
        const { data: cur } = await supabase.from('truck_events').select('status, start_time, end_time, regular_pitch_id, website_time').eq('id', event_id).eq('truck_id', truck.id).single()
        const isLive = cur?.status === 'confirmed' || cur?.status === 'open'
        if (isLive && !hasValidEventTimes(start_time, end_time)) {
          return NextResponse.json(await kErr('live_event_needs_times'), { status: 400 })
        }
        // repeat-events: a regular pitch's date whose times change here is "Changed for this date"; the scraper's flag goes with it.
        const moved = String(start_time ?? '').slice(0, 5) !== String(cur?.start_time ?? '').slice(0, 5) || String(end_time ?? '').slice(0, 5) !== String(cur?.end_time ?? '').slice(0, 5)
        const pitchCols: Record<string, unknown> = {}
        if (moved && cur?.regular_pitch_id) pitchCols.changed_for_date = true
        if (moved && cur?.website_time) pitchCols.website_time = null
        await supabase.from('truck_events')
          .update({ start_time, end_time, updated_at: new Date().toISOString(), ...pitchCols })
          .eq('id', event_id)
          .eq('truck_id', truck.id)
      } else {
        // events-create-2 (D11, 17 November 2026): THE DRAFT INSERT THAT STOOD HERE IS GONE. It had no caller anywhere,
        // and it could not have worked — it set no `venue_name`, which is NOT NULL with no default. Events are made from
        // the dashboard by `create_event_now` below; an update without an event id is now refused.
        return NextResponse.json(await kErr('event_id_required'), { status: 400 })
      }
      return NextResponse.json({ success: true })
    }

    // ══ events-create-2: "CREATE EVENT NOW" — the places list for the sheet (a READ) ═══════════════════════════════════
    // Up to six of the truck's places (favourites first, then most recently traded), each with its last times, plus the
    // active vans and whether this caller may create (a signed-in member — see create_event_now). Nothing is written.
    if (action === 'create_event_places') {
      const tz = await truckTimeZone(truck)
      const today = getLocalDateInTz(tz)
      const [{ data: placeRows, error: pErr }, { data: vanRows, error: vErr }] = await Promise.all([
        supabase.from('truck_places').select('id, name, area, postcode, address, is_favourite, is_hidden, merged_into_id, created_at').eq('truck_id', truck.id),
        supabase.from('truck_vans').select('id, name, active, created_at').eq('truck_id', truck.id).eq('active', true).order('created_at', { ascending: true }),
      ])
      if (pErr || vErr) return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503 })
      const places = ((placeRows ?? []) as { id: string; name: string; area: string | null; postcode: string | null; address: string | null; is_favourite: boolean | null; is_hidden: boolean | null; merged_into_id: string | null; created_at: string | null }[])
        .filter(p => !p.is_hidden && !p.merged_into_id)
      const last = new Map<string, { date: string; start: string | null; end: string | null }>()
      if (places.length) {
        const { data: evs } = await supabase.from('truck_events')
          .select('truck_place_id, event_date, start_time, end_time')
          .eq('truck_id', truck.id).in('truck_place_id', places.map(p => p.id))
          .in('status', ['confirmed', 'open', 'closed']).lte('event_date', today)
          .order('event_date', { ascending: false }).limit(1000)
        for (const e of (evs ?? []) as { truck_place_id: string; event_date: string; start_time: string | null; end_time: string | null }[]) {
          if (!last.has(e.truck_place_id)) last.set(e.truck_place_id, { date: e.event_date, start: e.start_time, end: e.end_time })
        }
      }
      const ranked = places
        .map(p => ({ id: p.id, name: p.name, area: p.area, postcode: p.postcode, address: p.address, is_favourite: !!p.is_favourite,
          last_date: last.get(p.id)?.date ?? null, last_start: last.get(p.id)?.start ?? null, last_end: last.get(p.id)?.end ?? null }))
        .sort((a, b) => Number(b.is_favourite) - Number(a.is_favourite)
          || String(b.last_date ?? '').localeCompare(String(a.last_date ?? ''))
          || a.name.localeCompare(b.name))
        .slice(0, 6)
      const actor = await resolveActorSafe(req, supabase, truck)
      return NextResponse.json({ ok: true, today, places: ranked, vans: (vanRows ?? []).map(v => ({ id: v.id, name: v.name })),
        can_create: !!actor.userRole && !actor.foreignOperator })
    }

    // ══ events-create-2: "CREATE EVENT NOW" ════════════════════════════════════════════════════════════════════════════
    // Staff trading with no approved event make one on the spot: approved, STARTED and (by the client) selected, so the
    // next walk-up lands on it. Made by the same code as Manage › Schedule (lib/events/create-event.ts).
    //   • WHO (D1): a SIGNED-IN member of this truck — owner, manager, staff or admin (lib/audit/actor.ts). The token and
    //     PIN alone are refused: a leaked dashboard link must not publish events.
    //   • WHAT IS CHECKED: a name; start and end, end after start (same day); the truck's today; on a truck with more than
    //     one active van, a van of this truck. Any failure → 400 `event_details_invalid` with the reason.
    //   • OVERLAP (D4): an approved/started event at an overlapping time → 409 `event_overlaps` { kind: 'approved', … },
    //     else an unapproved one → { kind: 'unapproved', … }. The client asks; `confirm_overlap: true` creates anyway.
    //   • STORED (D2/D10): status 'open', confirmed_at and opened_at now, source 'dashboard', auto_open false (it is already
    //     open), auto_close from the truck's setting (default true). Public like any event (D3).
    if (action === 'create_event_now') {
      let actor
      try { actor = await resolveActor(req, supabase, truck) }
      catch { return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503 }) }
      if (!actor.userRole || actor.foreignOperator) return NextResponse.json(await kErr('sign_in_to_create'), { status: 403 })

      const tz = await truckTimeZone(truck)
      const today = getLocalDateInTz(tz)
      const bad = async (reason: 'name' | 'times' | 'end' | 'van' | 'date') =>
        NextResponse.json(await kErr('event_details_invalid', { reason }, { reason }), { status: 400 })
      const name = typeof body.venue_name === 'string' ? body.venue_name.trim().slice(0, 120) : ''
      if (!name) return bad('name')
      const start = typeof body.start_time === 'string' ? body.start_time.trim() : ''
      const end = typeof body.end_time === 'string' ? body.end_time.trim() : ''
      // Two readable times with the end at or before the start say so ("…after the start"), not "add the times".
      const startM = start ? clockMins(start) : null, endM = end ? clockMins(end) : null
      if (startM != null && endM != null && endM <= startM) return bad('end')
      if (!hasValidEventTimes(start, end)) return bad('times')
      if (body.event_date !== undefined && body.event_date !== today) return bad('date')
      const { data: vans, error: vansErr } = await supabase.from('truck_vans').select('id').eq('truck_id', truck.id).eq('active', true)
      if (vansErr) return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503 })
      const vanIds = (vans ?? []).map(v => String(v.id))
      const asked = typeof body.van_id === 'string' && body.van_id ? body.van_id : null
      let vanId: string | null = null
      if (vanIds.length > 1) { if (!asked || !vanIds.includes(asked)) return bad('van'); vanId = asked }
      else if (vanIds.length === 1) { if (asked && asked !== vanIds[0]) return bad('van'); vanId = vanIds[0] }
      const opt = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
      const town = opt(body.town, 120), postcode = opt(body.postcode, 20)
      const pickedPlaceId = typeof body.truck_place_id === 'string' && body.truck_place_id ? body.truck_place_id : null

      if (body.confirm_overlap !== true) {
        const { data: near, error: nearErr } = await supabase.from('truck_events')
          .select('id, status, event_date, start_time, end_time, venue_name, postcode, van_id')
          // repeat-events (Q1 = B): closed events never clash either — only cancelled ones were left out before.
          .eq('truck_id', truck.id).in('event_date', [addDaysYmd(today, -1), today, addDaysYmd(today, 1)]).not('status', 'in', '(cancelled,closed)')
        if (nearErr) return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503 })
        const rows = (near ?? []) as ConflictEvent[]
        const candidate: ConflictEvent = { id: '__new__', status: 'unconfirmed', event_date: today, start_time: start, end_time: end, venue_name: name, postcode, van_id: vanId }
        const approved = approvedOverlaps(candidate, rows)
        let overlap: { kind: 'approved' | 'unapproved'; id: string; name: string; start: string | null; end: string | null } | null = null
        if (approved.length) {
          const counts: Record<string, number> = {}
          await Promise.all(approved.map(async o => {
            const { count } = await supabase.from('orders').select('order_key', { count: 'exact', head: true }).eq('truck_id', truck.id).eq('event_id', o.id).neq('status', 'cancelled')
            counts[o.id] = count ?? 0
          }))
          const t = overlapTarget(approved, counts)!
          overlap = { kind: 'approved', id: t.id, name: String(t.venue_name ?? ''), start: t.start_time, end: t.end_time }
        } else {
          // repeat-events (Q1 = B): van-aware — a suggestion with a different van never clashes (one with no van might be this one).
          const pending = rows.filter(r => r.status === 'unconfirmed' && (!vanId || !r.van_id || r.van_id === vanId) && timesOverlap(candidate, r))
            .sort((a, b) => (clockMins(a.start_time) ?? 0) - (clockMins(b.start_time) ?? 0))
          if (pending[0]) overlap = { kind: 'unapproved', id: pending[0].id, name: String(pending[0].venue_name ?? ''), start: pending[0].start_time, end: pending[0].end_time }
        }
        if (overlap) return NextResponse.json(await kErr('event_overlaps', {}, { overlap }), { status: 409 })
      }

      const now = new Date().toISOString()
      const { data: created, error: insErr } = await insertTruckEvent(supabase, truck.id, {
        venue_name: name, town, postcode, address: null, event_date: today, start_time: start, end_time: end, notes: null,
        // No type is named: the helper stores Standard (null), and the order-ready seed applies as for an untyped Manage event.
        van_id: vanId, picked_place_id: pickedPlaceId,
        status: 'open', source: 'dashboard', auto_open: false, auto_close: truck.default_auto_close ?? true, opened_at: now,
      }, now)
      if (insErr || !created) {
        console.error('[create_event_now] insert failed:', insErr?.message)
        return NextResponse.json(await kErr('save_failed'), { status: 500 })
      }
      await seedEventDeals(supabase, truck.id, created.id)
      await refreshEventCapacity(supabase, truck.id, created as { van_id?: unknown }, today, start, end)
      console.log(`[create_event_now] ${truck.id}: event ${String(created.id)} by ${actor.actorKind}:${actor.actorLabel ?? actor.actorId ?? '?'}`)
      return NextResponse.json({ ok: true, event: created })
    }

    // ── MANUAL ORDER ──────────────────────────────────────────────────────────
    if (action === 'manual') {
      // §4b: `dealSavings` is a NOTIONAL "saved vs à la carte" figure, NOT money deducted — it used
      // to be shipped in the discountAmt slot and stored as if it were a discount. It now has its own
      // column (orders.deal_savings) and discountAmt means money-off on this path like every other.
      // 🔴 `total`, `subtotal`, `discountAmt` and `dealSavings` ARE DELIBERATELY NOT DESTRUCTURED ANY
      // MORE. The panel still sends all four and the server now reads none of them — every one is
      // resolved below from the price book. Leaving them bound would leave four client money values in
      // scope for a future edit to reach for by accident, which is the whole failure mode this change
      // exists to close. (§4b's rule still holds and is now enforced by the engine: dealSavings is
      // notional and lands in orders.deal_savings; discount_amt means money actually deducted.)
      const { customerName, customerPhone, customerEmail, slot: slotIn, items: itemsSent, notes, event_date: rawPassedEventDate, event_id: rawPassedEventId } = manualOrder
      // loyalty-3: a loyalty reward line is the SERVER's to write (below, from the customer's own card) — any the panel sent is dropped,
      // and the loyalty fields are stripped from every other line, exactly as on the customer path.
      const wantsReward = manualOrder?.loyaltyReward?.use === true
      const items = Array.isArray(itemsSent)
        ? (itemsSent as Record<string, unknown>[]).filter(it => it?.loyalty !== true).map(it => { const c = { ...it }; for (const f of LOYALTY_LINE_FIELDS) delete c[f]; return c })
        : itemsSent
      // delivery-1c: `let`, because a phone DELIVERY sent with no time is given one under the event lock below (never stored without).
      let slot = slotIn
      const deals = manualOrder.deals ?? null
      if (!items?.length && !deals?.length && !wantsReward) {
        return NextResponse.json(await kErr('items_required'), { status: 400 })
      }
      // deals-1 / deals-1b: every pick of every deal, checked as on the customer path.
      if (Array.isArray(deals) && deals.length > 0) {
        let refusal: ReturnType<typeof checkDealPicks> = null
        try {
          const cat = await loadDealCatalog(supabase, truck.id)
          refusal = checkDealPicks(deals, cat.bundles, cat.cats, cat.subs, cat.items)
        } catch (err) {
          console.error('[manual] deal pick check failed — refusing:', err)
          return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503 })
        }
        if (refusal) return NextResponse.json(await kErr('deal_pick_invalid', { deal: refusal.deal }, { dealPick: refusal.reason }), { status: 400 })
      }

      // ══ 🔴 events-overlap-2: A WALK-UP GOES ONLY ON AN APPROVED EVENT (17 November 2026) ═══════════════════════════════
      // This route used the panel's event id as sent and never read its status, so on 13 November Pizzeria Gusto's staff
      // took 23 walk-ups on a scraped event nobody had approved, beside the live one (docs/events-overlap-1-report.md §5).
      //   • CONFIRMED, OPEN and CLOSED events take walk-ups, as before (Q5 → B: a late customer after the finish is fine).
      //   • LIVE request on an UNCONFIRMED event → 409 `event_not_approved`; the dashboard opens its approve dialog.
      //   • LIVE request on a CANCELLED event → 409 `event_not_open` (the event's status in params).
      //   • OFFLINE REPLAY (the outbox stamps `placed_offline: true` on every queued body, lib/native/orderGate.ts) — the
      //     same rule; the food has usually been handed over already, so:
      //       – an UNCONFIRMED event → moved onto the APPROVED or STARTED event it overlaps (the one with the most orders,
      //         lib/event-default.ts overlapTarget) — its number then comes from that event's counter;
      //       – nothing overlaps → 409 `event_not_approved` with `keep_queued: true`: the outbox keeps it PENDING (never
      //         dropped, never a silent conflict) until the event is approved and the next drain retries it.
      //       – a CANCELLED event → 409 `event_not_open` without keep_queued: the outbox flags it as a conflict (the red
      //         banner, kept on the device) — a cancelled event will not come back, so retrying would never succeed;
      //   • A read failure is a 503 `retryable`, so a queued order waits rather than being judged on no data.
      // No event id at all (the date fallback below) is unchanged: it resolves at most ONE event, and that one is checked
      // by the same rule after it resolves.
      const isReplay = body?.placed_offline === true
      let passedEventId: string | null = rawPassedEventId || null
      let passedEventDate: string | null = rawPassedEventDate || null
      let movedFromEventId: string | null = null
      const approvalGate = async (eventId: string): Promise<NextResponse | null> => {
        const { data: ev, error: evErr } = await supabase
          .from('truck_events')
          .select('id, status, event_date, start_time, end_time, venue_name, postcode, van_id')
          .eq('id', eventId)
          .eq('truck_id', truck.id)
          .maybeSingle()
        if (evErr) return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503, headers: { 'Retry-After': '10' } })
        const status = String(ev?.status ?? 'missing')
        if (status === 'confirmed' || status === 'open' || status === 'closed') return null
        if (status === 'unconfirmed' && isReplay && ev) {
          const { data: sameDays, error: sdErr } = await supabase
            .from('truck_events')
            .select('id, status, event_date, start_time, end_time, venue_name, postcode, van_id')
            .eq('truck_id', truck.id)
            .in('event_date', [addDaysYmd(ev.event_date, -1), ev.event_date, addDaysYmd(ev.event_date, 1)])
            .in('status', ['confirmed', 'open'])
          if (sdErr) return NextResponse.json(await kErr('service_unavailable', {}, { retryable: true }), { status: 503, headers: { 'Retry-After': '10' } })
          const overlaps = approvedOverlaps(ev as ConflictEvent, (sameDays ?? []) as ConflictEvent[])
          if (overlaps.length) {
            const counts: Record<string, number> = {}
            await Promise.all(overlaps.map(async o => {
              const { count } = await supabase.from('orders').select('order_key', { count: 'exact', head: true })
                .eq('truck_id', truck.id).eq('event_id', o.id).neq('status', 'cancelled')
              counts[o.id] = count ?? 0
            }))
            const target = overlapTarget(overlaps, counts)!
            console.warn(`[manual] offline replay for unapproved event ${eventId} moved to overlapping approved event ${target.id}`)
            movedFromEventId = eventId
            passedEventId = target.id
            passedEventDate = target.event_date
            return null
          }
        }
        if (status === 'unconfirmed' || status === 'missing') {
          return NextResponse.json(await kErr('event_not_approved', {}, { event_id: eventId, event_status: status, ...(isReplay ? { keep_queued: true } : {}) }), { status: 409 })
        }
        return NextResponse.json(await kErr('event_not_open', { status }, { event_id: eventId, event_status: status }), { status: 409 })
      }
      if (passedEventId) {
        const refused = await approvalGate(passedEventId)
        if (refused) return refused
      }

      // ── Required-modifier completeness guard (operator backstop; mirrors the §15 customer-submit
      // guard) ───────────────────────────────────────────────────────────────────────────────────
      // The operator UI now forces required items through the modal (addOrCustomise); this is the
      // SERVER net for that path — operator orders submit here, NOT via /api/orders/submit, so they
      // skip §15. Resolves each line's required groups PER-ITEM (Stage B: name → id → item_modifier_
      // groups) and runs the shared validateModifierSelection. Standalone `items` only (deal-slot
      // constituents are out of scope, same as §15). FAIL-SAFE: any INTERNAL error → log + PROCEED
      // (never block a valid operator order on the guard's own bug); unknown/renamed names skipped.
      try {
        const requiredUnmet = await (async () => {
          const { data: groupsRaw } = await supabase
            .from('modifier_groups')
            .select('id, name, is_required, min_choices, max_choices')
            .eq('truck_id', truck.id)
          const requiredIds = new Set((groupsRaw || [])
            .filter(g => g.is_required || (g.min_choices ?? 0) >= 1)
            .map(g => g.id))
          if (requiredIds.size === 0) return null // no required groups → nothing to enforce

          const [{ data: itemLinks }, { data: optsRaw }, { data: itemRows }] = await Promise.all([
            supabase.from('item_modifier_groups').select('menu_item_id, group_id'),
            supabase.from('modifier_options').select('id, group_id, name, price_adjustment, available, stock_count').in('group_id', Array.from(requiredIds)),
            supabase.from('menu_items_db').select('id, name').eq('truck_id', truck.id),
          ])
          const itemIdByName: Record<string, string> = {}
          ;(itemRows || []).forEach(i => { itemIdByName[i.name] = i.id })
          // Stage-2 follow-up: event-scope the option availability/stock used by this required-group
          // guard (event_option_stock(this event) ?? template), so an operator-placed order honours a
          // per-event sold-out/stock-0 extra like the customer path (findSoldOutOption / the menu read).
          let optList = optsRaw || []
          if (passedEventId && optList.length) {
            const { data: ovRows, error: ovErr } = await supabase
              .from('event_option_stock')
              .select('option_id, stock_count, available')
              .eq('truck_id', truck.id)
              .eq('event_id', passedEventId)
              .in('option_id', optList.map(o => o.id))
            // 🔴 THE ERROR WAS DISCARDED HERE. On failure the override map stays empty and every option
            // silently falls back to the modifier_options TEMPLATE — which is the right behaviour for an
            // order guard (never block a valid order on a read blip) but must be SAID, not pretended.
            if (ovErr) console.error('[dashboard/action] required-group guard: event_option_stock read FAILED — falling back to the TEMPLATE, per-event sold-out NOT enforced:', ovErr.code, ovErr.message)
            const ovById: Record<string, { stock_count: number | null; available: boolean | null }> = {}
            ;(ovRows as any[] | null || []).forEach(r => { ovById[r.option_id] = { stock_count: r.stock_count ?? null, available: r.available ?? null } })
            optList = optList.map(o => {
              const x = ovById[o.id]
              if (!x) return o
              return { ...o, available: x.available != null ? x.available : o.available, stock_count: x.stock_count != null ? x.stock_count : o.stock_count }
            })
          }
          const groupsById = new Map((groupsRaw || []).map(g => [g.id, { ...g, options: optList.filter(o => o.group_id === g.id) }]))
          const reqGroupsByItemId: Record<string, any[]> = {}
          ;(itemLinks || []).forEach(link => {
            if (!requiredIds.has(link.group_id)) return
            const g = groupsById.get(link.group_id); if (!g) return
            ;(reqGroupsByItemId[link.menu_item_id] ||= []).push(g)
          })
          for (const it of (items || [])) {
            const itemId = itemIdByName[it.name]
            if (!itemId) continue // unknown/renamed item → can't resolve → skip (never fail on a name miss)
            const groups = reqGroupsByItemId[itemId] || []
            if (groups.length === 0) continue
            // §36 backstop: a required group with no selectable option → item is sold out (unorderable).
            if (hasUnsatisfiableRequiredGroup(groups)) return { item: it.name, soldOut: true }
            const selected = Array.isArray(it.modifiers) ? it.modifiers : []
            const { unmetGroupNames } = validateModifierSelection(groups, selected)
            if (unmetGroupNames.length > 0) return { item: it.name, group: unmetGroupNames[0] }
          }
          // DEAL-SLOT items (§29 fix): a slot item with a required group must have it satisfied via
          // deal.slotModifiers[slotKey] — same resolution as standalone, validated per slot.
          for (const d of (deals || [])) {
            const slots = d?.slots || {}
            const slotMods = d?.slotModifiers || {}
            for (const slotKey of Object.keys(slots)) {
              const itemId = itemIdByName[slots[slotKey]]
              if (!itemId) continue // unknown/renamed slot item → skip (never fail on a name miss)
              const groups = reqGroupsByItemId[itemId] || []
              if (groups.length === 0) continue
              if (hasUnsatisfiableRequiredGroup(groups)) return { item: slots[slotKey], soldOut: true }
              const selected = Array.isArray(slotMods[slotKey]) ? slotMods[slotKey] : []
              const { unmetGroupNames } = validateModifierSelection(groups, selected)
              if (unmetGroupNames.length > 0) return { item: slots[slotKey], group: unmetGroupNames[0] }
            }
          }
          return null
        })()
        if (requiredUnmet) {
          return NextResponse.json(
            requiredUnmet.soldOut
              ? await kErr('item_sold_out', { item: requiredUnmet.item }, { requiredModifier: true })
              : await kErr('choose_group', { group: requiredUnmet.group ?? '', item: requiredUnmet.item }, { requiredModifier: true }),
            { status: 400 },
          )
        }
      } catch (err) {
        console.error('[manual] required-modifier guard error — proceeding (fail-safe):', err)
      }

      let eventDate = passedEventDate || getLocalDateInTz(await truckTimeZone(truck))
      // 🔴 NO DATE FROM THE PANEL, PAST MIDNIGHT (lib/event-window.ts): an overnight event from YESTERDAY that is still
      // running is the event being traded — the order belongs to it, not to an empty "today". Only when exactly one
      // such event is running (and it is the one named, if an id came). With a date, nothing here runs.
      if (!passedEventDate) {
        const tz = await truckTimeZone(truck)
        const today = getLocalDateInTz(tz), nowM = getNowMinsInTz(tz)
        const { data: yEvents } = await supabase
          .from('truck_events')
          .select('id, event_date, start_time, end_time')
          .eq('truck_id', truck.id)
          .eq('event_date', upcomingQueryFloor(tz))
          .neq('status', 'cancelled')
        const running = (yEvents || []).filter(e => crossesMidnight(e.start_time, e.end_time) && isUpcomingOrRunning(e, today, nowM) && (!passedEventId || e.id === passedEventId))
        if (running.length === 1) eventDate = running[0].event_date
      }
      // Resolve event_id: prefer the explicit ID from the panel; fall back to a
      // truck_id + event_date lookup ONLY when exactly one event matches that date
      // (same-day multi-event would be ambiguous — leave null and let the display
      // fallback in the dashboard handle it).
      let orderEventId: string | null = passedEventId || null
      if (!orderEventId) {
        const { data: dateEvents } = await supabase
          .from('truck_events')
          .select('id')
          .eq('truck_id', truck.id)
          .eq('event_date', eventDate)
          .neq('status', 'cancelled')
        if (dateEvents?.length === 1) {
          orderEventId = dateEvents[0].id
        } else if ((dateEvents?.length ?? 0) > 1) {
          console.warn(`[manual] ${dateEvents!.length} events on ${eventDate} for truck ${truck.id} — leaving event_id null`)
        }
        // events-overlap-2: the one event the date resolved is held to the same rule as a named one.
        if (orderEventId) {
          const refused = await approvalGate(orderEventId)
          if (refused) return refused
          if (movedFromEventId) { orderEventId = passedEventId; if (passedEventDate) eventDate = passedEventDate }
        }
      }
      // Walk-up / manual orders ALWAYS confirm (Section 5): the operator is present and
      // knows the queue, so the manual path bypasses auto_accept and ALL capacity gating
      // (that gate lives only on the customer path / claimAvailableSlot). The order still
      // occupies the oven via addOrderToProductionSlot below — confirm always, occupy always.
      // Pass `deals` so a deal's cookable constituents (deals[].slots) count toward oven
      // capacity, exactly like standalone items — same shared extractor every other path
      // uses (submit/edit/rebuild). Without it, walk-up deal pizzas were dropped from the
      // incremental capacity write. Instant constituents are skipped later by projectOvenOccupancy.
      const manualLines = normaliseOrderLines(items || [], deals)
      const itemCatMap = await buildItemCatMap(supabase, truck.id)

      // ── 🔴 SERVER-AUTHORITATIVE PRICING (WALK-UP) ──────────────────────────────────────────────
      // The same engine the customer path and the edit path use — lib/order-repricing. There is ONE
      // pricing implementation in this codebase and this is a call into it, not a copy of it.
      // What stood here was `items.reduce((s,i) => s + parseFloat(i.unit_price) * parseInt(i.quantity))`
      // — the panel's own arithmetic, re-added up. It agreed with the client because it WAS the client.
      //
      // ── 🔴 AND THE OPERATOR PRICE OVERRIDE, WHICH IS THE ONE THING THAT SURVIVES CLIENT-SIDE ────
      // AddOrderPanel's InlinePriceEditor lets an operator set a line price by hand: a walk-up
      // discount, a damaged item, goodwill. That is a real capability and it stays. What changes is
      // that it is now EXPLICIT rather than indistinguishable from a normal price.
      //
      // 🔴 THE FIELD NAMES.
      //   ON THE WIRE   items[].price_override  — the operator's hand-set UNIT price, in pounds.
      //                                           Absent on every line they did not touch.
      //   IN THE ROW    items[].unit_price      — the EFFECTIVE price (the override where one was set,
      //                                           the book price otherwise). Unchanged meaning, so all
      //                                           thirty-odd existing readers are untouched.
      //                 items[].price_override  — the operator's figure, echoed. Its PRESENCE is the
      //                                           audit marker: a line carrying it was priced by a
      //                                           human, and no other line can be.
      //                 items[].book_price      — WHAT THE SYSTEM WOULD HAVE CHARGED at that moment.
      //                                           Written only alongside an override, so the
      //                                           adjustment is reconstructable later without a menu
      //                                           archaeology dig.
      //   🔴 `book_price` IS NOT "THE MENU PRICE", AND SINCE EVENT PRICING (§70) THE TWO CAN DIFFER.
      //   It is pass 1's figure — the EVENT's price where event pricing applies, the menu price
      //   otherwise. That is the right quantity for an override audit ("the operator knocked £2 off
      //   what we were going to charge"), and it is why the MENU price has its own field,
      //   `items[].menu_price`, rather than being folded into this one. The comment above used to say
      //   "what the menu said", which was true until this build and is the kind of stale line §37 of
      //   the manual is about. ⚠️ NOTHING IN THE PRODUCT READS `book_price` TODAY (one writer, below,
      //   and no readers — checked across the repo), so correcting the meaning changes no behaviour.
      //                 items[].menu_price      — menu_items_db.price, written only on a line whose
      //                                           price EVENT PRICING moved.
      //                 items[].price_basis     — 'event_type' | 'event', beside menu_price.
      // The customer path STRIPS price_override before it reaches the engine (see
      // app/api/orders/submit) — this field is operator-only by construction, not by convention.
      //
      // ⚠️ THE OVERRIDE IS APPLIED THROUGH PRICE-LOCK, NOT AROUND IT. Pass 1 prices everything from
      // the book. Pass 2 re-runs the SAME engine with pass 1 as the stored/locked price source, with
      // the operator's unit price substituted on the lines they set — so the engine treats an override
      // exactly as it treats an already-locked line, and the totals still come out of
      // calculateOrderTotal. No money arithmetic is performed at this call site.
      //
      // 🔴 THIS RUNS BEFORE THE STOCK GUARDS HERE TOO (lock → checkClosedCategories →
      // checkStockShortfall → checkOptionCeilingShortfall → findSoldOutOption → INSERT, all below), and
      // it is safe for the SAME single reason: loadPriceBook filters on truck_id and nothing else, so a
      // sold-out item still prices and still reaches its own guard. Adding an availability filter there
      // would turn every sold-out line into a needsPriceConfirm prompt at the hatch. See the header on
      // loadPriceBook in lib/order-repricing.ts and the matching note in app/api/orders/submit/route.ts.
      /* ── 🔴 THE EVENT-AWARE BOOK (§70). `orderEventId` IS ALREADY RESOLVED ABOVE, AND IT IS
       * ALREADY NULL WHEN THE DATE IS AMBIGUOUS — this path has never guessed between two same-date
       * events (it logs and leaves `event_id` null), so decision 7 needs NOTHING added here: a null
       * event resolves to menu prices, which is exactly "do not guess".
       * ⚠️ `loadPriceBook` IS UNCHANGED AND IS WHAT THIS CALLS. With no event types and no event
       * own-prices, `eventBook.book` IS its return value by reference and `menuPrice` is empty. */
      const eventBook = await loadEventPriceBook(supabase, truck.id, orderEventId, truck.currency ?? null)
      const priceBook = eventBook.book

      // An override is a finite, non-negative number and nothing else. A blank editor, a null, a string
      // that does not parse, or a negative all mean NO OVERRIDE — never a silent £0 or a credit.
      const readOverride = (it: { price_override?: unknown } | null | undefined): number | null => {
        const v = it?.price_override
        if (v === null || v === undefined || v === '') return null
        const n = typeof v === 'number' ? v : parseFloat(String(v))
        return Number.isFinite(n) && n >= 0 ? n : null
      }
      // ── loyalty-3 / loyalty-rewards-1: + ADD ORDER'S "USE IT" — the reward decided from the customer's own card (by the email, else the
      // phone typed here) and CLAIMED for this order (lib/loyalty/checkout.ts, the customer path's own function). The free item is one
      // unit of a basket line — the line that saves the most at this event's prices (never a hand-priced line), split off LAST and brought
      // down by the saving after pricing — then redeemed against the order once it exists. loyalty-rewards-2: a money-off reward (its own
      // amount, or a free item with nothing it covers left on the menu) is used here too, exactly as online: a fixed discount handed to
      // the pricing engine (never more than the food), its marker stored as discount_code, redeemed against the order.
      let walkupReward: Awaited<ReturnType<typeof resolveCheckoutReward>> extends infer R ? (R extends { ok: true; reward: infer W } ? W : null) : null = null
      let freeSplit: ReturnType<typeof splitFreeUnit<RepriceItem>> = null
      let offlineFree: { rewardId: string; ref: string; terms: { label: string } } | null = null
      let walkupDiscount: DiscountCode | null = null          // loyalty-rewards-2: the money-off reward, as the engine takes it
      let walkupDiscountCode: string | null = null            // …and as the order stores it (LOYALTY:<reward>:<ref>; offline: LOYALTY:offline:<ref>)
      const baseItems = (items || []) as RepriceItem[]
      if (wantsReward) {
        const ref = `dash-${typeof manualOrder?.order_key === 'string' && /^[0-9a-f-]{36}$/i.test(manualOrder.order_key) ? manualOrder.order_key : crypto.randomUUID()}`
        const d = await resolveCheckoutReward({ db: supabase, req, truck: { id: truck.id, currency: truck.currency ?? null, country: truck.country ?? null },
          email: customerEmail, phone: customerPhone, discountCode: null, request: { use: true, ref } })
        if (d.ok && d.reward?.discount && d.reward.discountCode) {
          walkupReward = d.reward; walkupDiscount = d.reward.discount; walkupDiscountCode = d.reward.discountCode
        } else if (d.ok && d.reward?.freeItem) {
          try { freeSplit = splitFreeUnit(baseItems, d.reward.freeItem, priceBook, await choiceNamesByDish(supabase, truck.id), truck.currency ?? 'GBP', i => readOverride(baseItems[i] as { price_override?: unknown }) !== null) }
          catch (e) { console.error('[manual] free item could not be decided:', e instanceof Error ? e.message : e) }
          if (freeSplit) walkupReward = d.reward
        }
        if (!walkupReward) {
          if (d.ok && d.reward) { try { await supabase.rpc('loyalty_release_claim', { p_reward_id: d.reward.rewardId, p_ref: ref }) } catch { /* it lapses in 30 minutes */ } }
          if (!isReplay) return NextResponse.json(await kErr('loyalty_reward_unavailable'), { status: 409 })
          // an OFFLINE walk-up: the item was already handed over — the panel's free unit is kept (its saving, never more than the line) with
          // no reward used, and logged, never dropped. loyalty-rewards-2: the same for money off — the panel's amount is kept as a fixed
          // discount (never more than the food), marked LOYALTY:offline:<ref> so Reports and accounting count it as a reward, none redeemed.
          const hint = manualOrder?.loyaltyReward as { item?: unknown; savingMinor?: unknown; amountMinor?: unknown } | undefined
          const hintName = typeof hint?.item === 'string' ? hint.item : null
          const hintSaving = Number.isSafeInteger(hint?.savingMinor) && Number(hint?.savingMinor) > 0 ? Number(hint?.savingMinor) : null
          const hintOff = Number.isSafeInteger(hint?.amountMinor) && Number(hint?.amountMinor) > 0 && Number(hint?.amountMinor) <= 100_000_000 ? Number(hint?.amountMinor) : null
          if (hintOff && !hintName) {
            walkupDiscount = { code: 'LOYALTY', type: 'fixed', value: fromMinor(hintOff, truck.currency ?? 'GBP') }
            walkupDiscountCode = `LOYALTY:offline:${ref}`
          } else if (hintName && hintSaving) {
            freeSplit = splitFreeUnit(baseItems, { covered: new Set([hintName]), capMinor: hintSaving, single: null }, priceBook, new Map(), truck.currency ?? 'GBP', i => readOverride(baseItems[i] as { price_override?: unknown }) !== null)
            if (freeSplit) offlineFree = { rewardId: 'offline', ref: 'offline', terms: { label: '' } }
          }
          console.warn(`[manual] offline walk-up ${String(manualOrder?.order_key)} asked for a loyalty reward that could not be used — ${offlineFree ? 'the free unit kept' : walkupDiscount ? 'the money off kept' : 'nothing to keep'}`)
        }
      }
      const itemsForPricing = freeSplit ? freeSplit.items : baseItems
      const overrideByIndex: (number | null)[] = itemsForPricing.map(it => readOverride(it as { price_override?: unknown }))

      // Strip the operator's money fields before the engine sees them: the engine passes unknown keys
      // straight through to the stored row, so an unparsed `price_override` (or a hand-crafted
      // `book_price`) would otherwise persist and read as if the server had written it. We re-attach
      // our own, derived, below.
      const manualItemsIn: RepriceItem[] = itemsForPricing.map((it: RepriceItem) => {
        const copy = { ...it }
        delete copy.price_override
        delete copy.book_price
        /* ⚠️ EVENT PRICING'S TWO FIELDS GO THE SAME WAY, for the same reason: the engine passes
         * unknown keys through, so a stale pair from a re-submitted panel payload would persist and
         * read as the server's own. They are re-attached below from the server's figures. */
        delete copy.menu_price
        delete copy.price_basis
        return copy
      })

      // PASS 1 — the book, and only the book. This is also where `unresolved` is decided: pass 2 can
      // never report one, because everything is locked by then.
      const booked = repriceOrder(manualItemsIn, deals, priceBook, {}, walkupDiscount)
      const hasOverride = overrideByIndex.some(v => v !== null)
      // PASS 2 — the same engine, price-locked to pass 1, with the operator's figures substituted.
      const pricedRaw = hasOverride
        ? repriceOrder(manualItemsIn, deals, priceBook, {
            items: booked.items.map((line, i) =>
              overrideByIndex[i] === null ? line : { ...line, unit_price: overrideByIndex[i] }),
            deals: booked.deals,
          }, walkupDiscount)
        : booked
      // loyalty-rewards-2: money off that comes to nothing (an empty basket) is not a use of the reward — refused (an offline replay: dropped)
      if (walkupDiscount && !(pricedRaw.calculation.discountAmt > 0)) {
        if (walkupReward) { try { await supabase.rpc('loyalty_release_claim', { p_reward_id: walkupReward.rewardId, p_ref: walkupReward.ref }) } catch { /* it lapses in 30 minutes */ } }
        if (!isReplay) return NextResponse.json(await kErr('loyalty_reward_unavailable'), { status: 409 })
        walkupReward = null; walkupDiscount = null; walkupDiscountCode = null
      }
      // loyalty-rewards-1: the free unit (last line) at its price less the saving; the totals with it
      const freeReward = walkupReward ?? (offlineFree as unknown as typeof walkupReward)
      const priced = freeSplit && freeReward ? finishFreeLine(pricedRaw, freeSplit.pick, freeReward, truck.currency ?? 'GBP') : pricedRaw
      if (offlineFree) { const l = priced.items[priced.items.length - 1] as Record<string, unknown>; delete l.loyalty_reward_id; delete l.loyalty_ref; delete l.loyalty_label }

      // ── UNPRICEABLE LINE — THE OPERATOR IS ASKED, NOT REFUSED ──────────────────────────────────
      // A human is standing at the hatch, so this follows the edit handler's existing 409
      // needsPriceConfirm pattern rather than failing the order: the server reports what it could not
      // price and the total it would store, and the panel asks the operator to confirm that figure.
      // Nothing is written on this branch — no lock is taken, no counter advanced, no row inserted.
      // 🔴 An OVERRIDE is not an unresolved. The operator setting a price is an answer, not a question.
      // ── 🔴 Phase 3: A WALK-UP IS TAXED (D9) AND CARRIES NO SERVICE FEE, SURCHARGE OR ONLINE TIP. The same
      // engine and rules as the customer path, channel 'walk_up'. GB: tax included → total = food.
      // ── 🔴 france-vat-1: each line's rate from the server's menu (lib/order-tax.ts), the food split by rate. The prices are
      // `priced`'s, which `pricedItems` / `pricedDeals` below keep line for line, so the stamps line up by index.
      const walkupFoodMinor = toMinor(priced.calculation.total, truck.currency)   // world-countries-1: the truck's currency's minor units
      // france-receipts-1: franchise en base (the truck's regime NOW) — every line and deal at 0 %, the truck's saved rates untouched.
      const walkupFranchise = franchiseApplies(truck.country, truck.vat_regime)
      const walkupRules = walkupFranchise ? franchiseRules(await loadChargeRules(truck)) : await loadChargeRules(truck)
      const walkupTax = lineTax({
        items: priced.items, deals: deals ? priced.deals : [], foodMinor: walkupFoodMinor,
        book: walkupFranchise ? franchiseTaxBook(taxBookOf(priceBook, truck.currency)) : taxBookOf(priceBook, truck.currency), defaultRate: walkupRules.taxRateMilli, currency: truck.currency,
      })
      // ── delivery-1: A PHONE DELIVERY ORDER. The gate (no card needed), the area re-checked here (a tick in "Deliver anyway" is the
      // only way past an outside / not-found / unchecked postcode, and it is recorded as delivery_override), the charge with free-from
      // (NO minimum on the phone). The half-hour limit is checked below, under the event lock.
      const isDeliveryManual = manualOrder?.orderType === 'delivery'
      let manualDelivery: Record<string, unknown> | null = null
      let manualDeliveryFee = 0
      let manualDeliveryEvent: { id: string; start_time: string | null; end_time: string | null; postcode: string | null } | null = null
      if (isDeliveryManual) {
        const { data: dEv } = orderEventId ? await supabase.from('truck_events').select(`${DELIVERY_EVENT_COLUMNS}, start_time, end_time`).eq('id', orderEventId).eq('truck_id', truck.id).maybeSingle() : { data: null }
        manualDeliveryEvent = dEv
        const gate = await deliveryGate(supabase, truck, await getPlanCatalog(), dEv, { cardReady: false })
        if (!gate.phone) return NextResponse.json(await kErr('delivery_unavailable'), { status: 409 })
        const d = (manualOrder.delivery && typeof manualOrder.delivery === 'object' ? manualOrder.delivery : {}) as Record<string, unknown>
        const str = (k: string, max: number) => (typeof d[k] === 'string' ? (d[k] as string).trim().slice(0, max) : '')
        // delivery-2: the address in the country's format (region where it has one; no postcode for an 'address' format).
        const { addr, complete } = parseDeliveryAddress(d, gate.format)
        if (!String(customerName ?? '').trim() || !String(customerPhone ?? '').trim() || !complete) {
          return NextResponse.json(await kErr('delivery_details'), { status: 400 })
        }
        // GB (a 'postcode' format) by the postcode; every other format by the full address — the panel's postcode check was
        // only the quick one. Outside / not found → "Deliver anyway" (the answer carries the result for the panel to show).
        const byAddress = gate.check !== 'postcode'
        const area = await checkDeliveryArea({ country: truck.country, ctx: gate.geo, event: dEv ?? {}, radiusM: gate.settings.radiusM, by: byAddress ? 'address' : 'postcode', customer: addr })
        let deliveryOverride: string | null = null
        if (area.result !== 'inside') {
          if (d.deliverAnyway !== true) {
            if (!byAddress) return NextResponse.json(await kErr('delivery_details'), { status: 409 })
            const code = area.result === 'outside' ? 'delivery_outside_address' as const : 'delivery_address_not_found' as const
            return NextResponse.json(await kErr(code, {}, { deliveryArea: { result: area.result, distance_m: area.distanceM, radius_m: gate.settings.radiusM } }), { status: 409 })
          }
          deliveryOverride = area.result === 'outside' ? 'outside_area' : 'not_checked'
        }
        // delivery-7: a phone order is charged the phone-order charge when the truck has one (free-from still applies) — or what
        // staff set on THIS order in Add order (d.feeMinor, minor units). That figure is taken ONLY here, on the staff path (the
        // customer checkout never reads one): a whole number from 0 up to the typo guard, else the order is refused.
        const manualFoodMinor = toMinor(priced.calculation.total, truck.currency)
        let feeEdited = false
        manualDeliveryFee = phoneDeliveryFeeFor(manualFoodMinor, gate.settings)
        if (d.feeMinor !== undefined && d.feeMinor !== null) {
          const edited = editedDeliveryFeeOf(d.feeMinor, maxEditedDeliveryFeeMinor(manualFoodMinor, gate.settings.feeMinor, toMinor(100, truck.currency)))
          if (edited == null) return NextResponse.json(await kErr('invalid'), { status: 400 })
          if (edited !== manualDeliveryFee) { manualDeliveryFee = edited; feeEdited = true }
        }
        manualDelivery = {
          ...(feeEdited ? { delivery_fee_edited: true } : {}),
          delivery_address: addr, delivery_note: str('note', 300) || null,
          delivery_lat: area.point?.lat ?? null, delivery_lng: area.point?.lng ?? null,
          delivery_distance_m: area.distanceM, delivery_mins: gate.settings.mins, delivery_override: deliveryOverride,
          delivery_due_at: deliveryDueAt(eventDate, dEv?.start_time, dEv?.end_time, slot || null, gate.settings.mins, await truckTimeZone(truck)),
        }
      }
      const walkupCharges = computeOrderCharges({
        foodMinor: walkupFoodMinor,
        rules: walkupRules,
        channel: 'walk_up',
        foodParts: walkupTax.parts,
        deliveryMinor: manualDeliveryFee,
      })
      const serverTotalMinor = walkupCharges.totalMinor
      const serverTotal = fromMinor(serverTotalMinor, truck.currency)
      const serverSubtotal = priced.calculation.subtotal
      const serverDiscountAmt = priced.calculation.discountAmt
      const serverDealSavings = priced.calculation.dealSavings
      {
        // Strictly `typeof number` — Number(null) and Number('') are 0, which would read as a genuine
        // acknowledgement of a £0.00 total. Same test the edit handler uses, same field name.
        const ack = manualOrder?.confirmUnresolvedTotal
        const acknowledged = typeof ack === 'number' && Number.isFinite(ack) && Math.abs(ack - serverTotal) <= 0.005
        if (booked.unresolved.length > 0 && !acknowledged) {
          return NextResponse.json({
            needsPriceConfirm: true,
            total:             serverTotal,
            subtotal:          serverSubtotal,
            discountAmt:       serverDiscountAmt,
            unresolved:        booked.unresolved,
          }, { status: 409 })
        }
      }

      // The rows as they will be stored. `unit_price` is already the effective price on an overridden
      // line (pass 2 locked it there); the two extra keys are what make it auditable.
      /* ── 🔴 THE STORED ROWS, AND THE THREE PRICES A LINE CAN NOW CARRY ────────────────────────
       * `unit_price` is the effective price (pass 2 locked an override there). Beside it:
       *   • `price_override` + `book_price` — an OPERATOR hand-price, and what the system would
       *     otherwise have charged. Written only on a line the operator touched.
       *   • `menu_price` + `price_basis` — what the MENU says, and which setup moved it. Written only
       *     on a line EVENT PRICING moved.
       * 🔴 BOTH PAIRS CAN APPEAR ON ONE LINE, AND THAT IS THE AUDIT WORKING. A £10 pizza at a
       * festival (+10% → £11) that the operator knocked to £9 stores unit_price 9, price_override 9,
       * book_price 11, menu_price 10, price_basis 'event_type' — and the operator's override still
       * wins, which is decision 6.
       * ⚠️ WHEN NEITHER APPLIES THIS IS `priced.items`, THE SAME ARRAY, so an ordinary walk-up order
       * on a truck not using this feature stores the same bytes as before this build. */
      /* ⚠️ THE BASIS IS PER ITEM since 5 October 2026. The two maps share their keys, and requiring
       * both below makes "stamped together or not at all" a property of this code rather than of the
       * loader that filled them. */
      const anyEventPrice = Object.keys(eventBook.menuPrice).length > 0
      const pricedItemsBeforeTax = (!hasOverride && !anyEventPrice)
        ? priced.items
        : priced.items.map((line, i) => {
            const ov = overrideByIndex[i]
            const name = String(line.name)
            const menu = anyEventPrice ? eventBook.menuPrice[name] : undefined
            const basis = anyEventPrice ? eventBook.basisByName[name] : undefined
            let out = line
            if (ov !== null) out = { ...out, price_override: ov, book_price: booked.items[i]?.unit_price ?? null }
            if (menu !== undefined && basis !== undefined) out = { ...out, menu_price: menu, price_basis: basis }
            return out
          })
      // Deals in EXACTLY the shape the edit path persists — price is the AUTHORITATIVE bundle price.
      // `deals ? … : null` preserves the existing null-vs-[] distinction on this column.
      const pricedDealsBeforeTax = deals
        ? priced.deals.map(d => ({
            name: d.name,
            slots: d.slots ?? {},
            slotModifiers: d.slotModifiers ?? {},
            slotNotes: d.slotNotes ?? {},
            price: Number(d.price) || 0,
          }))
        : null
      // france-vat-1: the stamps — each line's dish id and rate, each deal's split.
      const pricedItemsNoReward = stampItems(pricedItemsBeforeTax, walkupTax.itemStamps)
      const pricedItems = pricedItemsNoReward   // loyalty-rewards-1: the free unit is already the last priced line (above)
      const pricedDeals = pricedDealsBeforeTax ? stampDeals(pricedDealsBeforeTax, walkupTax.dealStamps) : null

      // Informed-override flag: the operator only sees this AFTER an atomic check reported the
      // real shortfall, then consciously chooses to proceed. It does NOT skip the check.
      const override = manualOrder.override === true

      // ── Atomic stock guard + insert under the per-event lock (Stage 3) ──
      // SAME race-proof guarantee as the customer path: NO order inserts without holding the
      // lock AND (for a non-override submit) passing the stock check, so ACCIDENTAL oversell is
      // impossible. The ONLY oversell is a deliberate, INFORMED override — the check still RUNS
      // (the operator was shown the real remaining); override just inserts past the reported
      // shortfall. Contended past the retry budget → bail WITHOUT inserting (never unguarded).
      const haveLock = (await acquireEventLock(truck.id, eventDate)).ok
      let newOrderId = ''
      let manualOrderKey = ''
      try {
        if (!haveLock) {
          return NextResponse.json(
            await kErr('busy_retry', {}, { retry: true }),
            { status: 409 },
          )
        }

        // (a) STOCK CHECK — atomic (deal-inclusive). Null event → no-op (no event-scoped count
        //     possible; never block a null-event walk-up). On a shortfall WITHOUT override → do
        //     NOT insert; return the real per-item remaining so the operator can decide. With
        //     override:true → the operator has SEEN the shortfall and proceeds (informed oversell).
        if (orderEventId && !override) {
          // Category CLOSED gate — honest hard stop, checked before the count shortfall. Gated by
          // !override so an INFORMED operator can still add for the hatch (they close ONLINE orders but
          // keep serving the window); the AddOrderPanel prompts "add anyway?" → resubmits override:true.
          const closed = await checkClosedCategories(truck.id, orderEventId, manualLines, itemCatMap)
          if (closed) {
            return NextResponse.json(await kErr('category_closed', { category: closed[0] }, { categoryClosed: true, categories: closed }), { status: 409 })
          }
          const shortfall = await checkStockShortfall(truck.id, orderEventId, eventDate, manualLines, itemCatMap)
          if (shortfall) {
            return NextResponse.json(await kErr('not_enough_stock', {}, { stock: true, items: shortfall }), { status: 409 })
          }
          // Extras ceiling check (step 2) — SAME shared engine as items (no secondary axis), so operator
          // orders honour the per-event option ceiling too. !override only: an informed override skips it
          // (like the item check). The decrement-pool draw below still runs (additive — removed in step 3).
          const optShort = await checkOptionCeilingShortfall(supabase, truck.id, orderEventId, items, deals)
          if (optShort && optShort.length) {
            return NextResponse.json(await kErr('option_sold_out', { option: optShort[0].name }, { optionStock: true, optionName: optShort[0].name }), { status: 409 })
          }
        }

        // (a2) OPTION available=false HARD-OFF backstop (ceiling model). The QUANTITY ceiling is the (a)
        //      check above (checkOptionCeilingShortfall, event-scoped via the shared engine); this catches
        //      a MANUAL sold-out / stock-0 the count math wouldn't. !override only (an informed override
        //      proceeds past it). The decrement-pool draw was REMOVED (step 3) — nothing is decremented;
        //      the ceiling is computed live from active orders.
        // delivery-1: THE HALF-HOUR LIMIT, under the event lock (the same lock every delivery placement takes), and the event's end.
        // ── delivery-1c: A PHONE DELIVERY WITH NO TIME IS GIVEN ONE HERE, THE WAY THE CARD PROMOTION DOES (lib/payments/promote-draft.ts):
        // the kitchen's first ready time for this basket (the same resolve-only engine, under this same lock), then forward to the first
        // half-hour with room before the event's last ready time. With the operator's `deliveryWindowAck` the half-hour limit is
        // waived and the kitchen's time stands. No time at all ⇒ refused: a delivery order is never stored without a promised time.
        if (isDeliveryManual && manualDelivery && !slot) {
          const ds = deliverySettingsOf(truck)
          const tz = await truckTimeZone(truck)
          const catConfigs = await buildCatConfigs(supabase, truck.id)
          const { kitchenCapacity, capacityWindowMins, vanId } = await eventKitchenCapacity(truck.id, eventDate, orderEventId ?? null)
          const vanIv = await resolveIntervalsFor(supabase, vanId, orderEventId ?? null)
          const customerIntervalMins = (vanId || vanIv.fromEvent) ? vanIv.customer : (truck.collection_interval_mins ?? 0)
          const evStart = manualDeliveryEvent?.start_time ?? null
          const evEnd = manualDeliveryEvent?.end_time ?? null
          const place = (requested: string | null) => placeOrderInSlotLocked(
            truck.id, eventDate, orderEventId ?? null, requested, manualLines, itemCatMap, catConfigs,
            evStart, evEnd, customerIntervalMins, truck.slot_duration_mins ?? customerIntervalMins,
            kitchenCapacity, capacityWindowMins, undefined, resolveBatchReservations(truck), tz,
          )
          const counts = await eventWindowCounts(supabase, orderEventId)
          const last = lastReadyMins(eventEndMins(evStart, evEnd), ds.mins)
          const tooLate = (t: string) => { const m = eventTimeMins(evStart, evEnd, t); return last != null && m != null && m > last }
          const ack = manualOrder?.deliveryWindowAck === true
          let claim = await place(null)
          let guard = 0
          while (!ack && claim.booked && claim.finalSlot && !windowHasRoom(claim.finalSlot, ds, counts) && !tooLate(claim.finalSlot) && guard++ < 48) {
            const r = hhmmToMins(claim.finalSlot) as number
            claim = await place(minsToHhmm(windowStartMins(r + ds.mins) + 30 - ds.mins))
          }
          if (!claim.booked || !claim.finalSlot || tooLate(claim.finalSlot)) {
            // The kitchen's first time is already past the last delivery time (or the event is full): nothing to promise.
            const first = ack ? null : await place(null)
            if (first?.booked && first.finalSlot && !tooLate(first.finalSlot)) {
              return NextResponse.json({ ...(await kErr('delivery_window_full')), needsWindowConfirm: true }, { status: 409 })
            }
            return NextResponse.json(await kErr('delivery_no_time'), { status: 409 })
          }
          if (!ack && !windowHasRoom(claim.finalSlot, ds, counts)) {
            return NextResponse.json({ ...(await kErr('delivery_window_full')), needsWindowConfirm: true }, { status: 409 })
          }
          slot = claim.finalSlot
          manualDelivery.delivery_due_at = deliveryDueAt(eventDate, evStart, evEnd, slot, ds.mins, tz)
        }
        if (isDeliveryManual && manualDelivery && slot) {
          const ds = deliverySettingsOf(truck)
          const counts = await eventWindowCounts(supabase, orderEventId)
          const last = lastReadyMins(eventEndMins(manualDeliveryEvent?.start_time, manualDeliveryEvent?.end_time), ds.mins)
          const readyM = eventTimeMins(manualDeliveryEvent?.start_time, manualDeliveryEvent?.end_time, String(slot))
          // delivery-1b (Dominic, 15 Dec): a FULL half-hour is the operator's call — the panel warns (the over-capacity
          // "Place it anyway" modal) and re-sends with `deliveryWindowAck: true`; only then is it accepted, still under this lock.
          // Past the event's end stays refused. Online customers stay hard-blocked (submit and promotion are unchanged).
          if (last != null && readyM != null && readyM > last) return NextResponse.json(await kErr('delivery_window_full'), { status: 409 })
          if (!windowHasRoom(String(slot), ds, counts) && manualOrder?.deliveryWindowAck !== true) {
            return NextResponse.json({ ...(await kErr('delivery_window_full')), needsWindowConfirm: true }, { status: 409 })
          }
        }

        if (!override) {
          const soldOut = await findSoldOutOption(supabase, truck.id, items, deals, passedEventId)
          if (soldOut) {
            return NextResponse.json(await kErr('option_sold_out', { option: soldOut }, { optionStock: true, optionName: soldOut }), { status: 409 })
          }
        }

        // (b) Display number (per-event, restarts at 1) — under the lock. order_key UUID is set
        //     by the column default. orderEventId may be null (ambiguous/no event) → truck fallback.
        // Offline-origin orders KEEP their device-prefixed provisional number (e.g. 'M3') as the PERMANENT
        // display id — skip the server counter so a synced order isn't renumbered (M3 → 3). order_key
        // idempotency (the upsert below) still prevents a double-insert on replay. Online orders (no
        // provisional) take the next server sequential exactly as before.
        const provisionalId: string | null =
          typeof manualOrder?.provisional_id === 'string' && manualOrder.provisional_id ? manualOrder.provisional_id : null
        // ── 🔴 AN ISSUED NUMBER IS NEVER CHANGED. THE PROVISIONAL ID IS ADOPTED VERBATIM. ──────────
        // The customer was shown 'N4' on the device the moment the order was taken. That number is an
        // IDENTIFIER, not a count, and it is final: not renumbered on sync, not re-prefixed, not
        // reassigned. So a submit carrying a provisional_id takes it EXACTLY as given — no prefixing,
        // no stripping, no re-casing, no transformation of any kind.
        // 🔴 AND THE COUNTER IS NOT CALLED FOR IT. A prefixed order consumes no counter value and the
        // counter is never advanced to compensate: while a device is offline, customers keep taking bare
        // numbers (4, 5, 6) and the next online order after an N4/N5 replay is simply the next unused
        // counter value. The two sequences are independent by design.
        // ⚠️ THIS REPLACES THE f9c6972 SCHEME, WHICH IS DELETED. That block called the counter for an
        // offline order and then prefixed the RESULT ('N38' on the device became 'ON40' in the database)
        // — it replaced the number the customer had already been given, which is the one thing this rule
        // forbids. Do not reintroduce it.
        // ⚠️ Collision is structurally impossible against online numbers: 'N4' and '4' are different
        // strings under UNIQUE (event_id, id). A genuine duplicate now FAILS LOUDLY — see the 409 below.
        if (provisionalId) {
          newOrderId = provisionalId
        } else {
          try {
            newOrderId = await nextOrderId(orderEventId, truck.id)
          } catch (err: any) {
            console.error('[manual] order counter failed:', err.message)
            return NextResponse.json(await kErr('order_id_failed'), { status: 500 })
          }
        }

        // (c) INSERT — walk-up/manual orders ALWAYS confirm (operator present). .select() returns
        //     the default-generated order_key for the cancel link.
        // Accept a CLIENT-minted order_key (offline outbox) → idempotent replay: a re-sent already-synced
        // walk-up is a no-op (order_key PK conflict → ignored), never a duplicate. Online walk-ups (no client
        // key) keep the server-default order_key + a plain insert, exactly as before.
        const clientOrderKey: string | undefined = typeof manualOrder?.order_key === 'string' ? manualOrder.order_key : undefined
        const insertPayload: Record<string, any> = {
          id: newOrderId, truck_id: truck.id,
          customer_name: customerName || WALK_UP_NAME, customer_phone: customerPhone || null,
          customer_email: customerEmail || null,
          slot: slot || null, order_type: isDeliveryManual ? 'delivery' : 'collection', event_date: eventDate,
          ...(manualDelivery ?? {}),   // delivery-1
          event_id: orderEventId,
          // 🔴 EVERY MONEY FIELD BELOW IS SERVER-DERIVED. The panel's `total`, `subtotal`, `discountAmt`
          // and `dealSavings` are still destructured (an offline outbox replay from an older build still
          // sends them) and are now read by NOTHING. The only client figure that reaches money is an
          // explicit per-line price_override, which is recorded as such on the row.
          items: pricedItems, deals: pricedDeals, discount_code: walkupDiscountCode,   // loyalty-rewards-2: a money-off reward's marker, as online
          subtotal: serverSubtotal, discount_amt: serverDiscountAmt, total: serverTotal,
          // §4b — the notional deal saving, in its own column. Never subtracted from `total`.
          // Now computed by calculateOrderTotal (inside the engine) rather than sent by the panel.
          deal_savings: serverDealSavings > 0 ? serverDealSavings : null,
          // §4a — pence, derived here from the server-held total. Never client-supplied.
          total_minor: serverTotalMinor,
          // Phase 3: the snapshot.
          ...walkupCharges.snapshot,
          // OVER-CAPACITY ACKNOWLEDGEMENT. Set only when the operator was shown the over-capacity
          // modal (AddOrderPanel, submit-time fresh fit check) and chose "Place it anyway". The
          // TIMESTAMP is server-minted — the client sends a boolean intent, never a time it could
          // backdate. Null = no acknowledgement, which is every other order: a normal placement, or
          // one that arrived unattended (offline collision / sync race). Nothing reads it yet;
          // narrowing the breach banner to unacknowledged breaches is a later task.
          capacity_ack_at: manualOrder?.capacityAcknowledged === true ? new Date().toISOString() : null,
          notes: notes || null, status: 'confirmed',
          // WHICH ROUTE THIS ROW TOOK. Written explicitly rather than left to the column default, which
          // is what made `source` useless: every row read 'web' whatever created it.
          // orders_source_check  CHECK (source = ANY (ARRAY['web', 'manual', 'whatsapp']))
          // 'manual' is in that list and is honest -- these are operator-created orders, placed at the
          // hatch or replayed from this device's outbox. OFFLINE-NESS IS NOT CARRIED HERE: 'offline' is
          // NOT an allowed value, and the O-prefix on the display id says it instead.
          // A FOURTH VALUE NEEDS THE CHECK CHANGED FIRST -- a value outside that list is a 23514 that
          // fails the whole insert, i.e. the order is lost, not degraded.
          source: 'manual',
          payment_status: 'unpaid',
          // ── placed_at — THE MOMENT OF SALE, CLIENT-MINTED ────────────────────────────────────────
          // ⚠️ This one IS taken from the client, unlike capacity_ack_at directly above, and the
          // difference is deliberate. capacity_ack_at records a decision the SERVER witnessed, so a
          // client-supplied time there could be backdated to disguise an override. placed_at records
          // when the operator physically took the order, which for an offline walk-up the server never
          // saw and CANNOT reconstruct — created_at will be the sync time, possibly hours later.
          // The client is the only witness, so it is the only possible source.
          // Null-safe: an old client that does not send it leaves the column null, which every reader
          // treats as unknown and falls back to created_at.
          placed_at: typeof manualOrder?.placedAt === 'string' && manualOrder.placedAt ? manualOrder.placedAt : null,
          // Buzzer chosen DURING order entry (the Add Order grid button). Written straight onto the
          // insert so the number is on the row from the first read. When it collides with another
          // order the operator has already confirmed the take in the grid; the clear happens in the
          // assignBuzzer call below, which cannot run until this row exists.
          buzzer_number: Number.isInteger(manualOrder?.buzzerNumber) && manualOrder.buzzerNumber >= 1
            ? manualOrder.buzzerNumber
            : null,
        }
        if (clientOrderKey) insertPayload.order_key = clientOrderKey
        // france-notes-1: the line notes go to line_notes, not into items / deals (lib/line-notes.ts) — the insert AND the offline replay.
        const storedPayload = withSplitNotes(insertPayload)
        let manualOrderRow: { order_key: string } | null = null
        let insertErr: { message?: string; details?: string; hint?: string } | null = null
        if (clientOrderKey) {
          // ── till-pack-2 (law change 8): an OFFLINE walk-up's device fingerprint, stored BEFORE the order row so its first sealed till entry
          // carries it (and the till number names the device). Sent only by a queued create (lib/native/orderGate.ts); an older app sends
          // none and nothing here runs. Best-effort: it can never fail the sale.
          const tillDevice = parseTillDevice(body?.till_device)
          if (tillDevice) {
            try {
              const { error: devErr } = await supabase.rpc('till_record_device', { p_order_key: clientOrderKey, p_truck: truck.id, p_device_id: tillDevice.device_id,
                p_fingerprint: tillDevice.fingerprint, p_device_created_at: tillDevice.created_at })
              if (devErr) console.warn('[manual] till device fingerprint not stored (the order goes ahead):', devErr.message)
            } catch (e) { console.warn('[manual] till device fingerprint not stored (the order goes ahead):', e instanceof Error ? e.message : e) }
          }
          const up = await supabase.from('orders').upsert(storedPayload, { onConflict: 'order_key', ignoreDuplicates: true }).select('order_key').maybeSingle()
          insertErr = up.error; manualOrderRow = up.data
          if (!manualOrderRow && !insertErr) {
            // Already present (replay of an already-synced order) → return its identity so the ACK is stable.
            const existing = await supabase.from('orders').select('order_key').eq('order_key', clientOrderKey).eq('truck_id', truck.id).maybeSingle()
            manualOrderRow = existing.data
          }
        } else {
          const ins = await supabase.from('orders').insert(storedPayload).select('order_key').single()
          insertErr = ins.error; manualOrderRow = ins.data
        }
        // ── 🔴 A DUPLICATE DISPLAY NUMBER FAILS LOUDLY. IT IS NEVER SILENTLY RENUMBERED. ───────────
        // 23505 = unique_violation. On this insert that means UNIQUE (event_id, id) — the display number
        // is already taken on this event. Renumbering to dodge it is exactly what this change removes,
        // so it is refused instead, with a 409.
        // 🔴 409 IS DELIBERATE AND IS THE OUTBOX'S DEAD-LETTER TRIGGER — confirmed in the drain
        // (lib/native/orderGate.ts): `if (res.status === 409) { await saveOp({ …, state: 'conflict' }) }`.
        // A 500 would be retried to MAX_ATTEMPTS against an insert that can never succeed; a 409 parks
        // the op immediately and surfaces it to the operator for review. The op is never deleted.
        if (insertErr && (insertErr as { code?: string }).code === '23505') {
          console.error('[manual] duplicate display number refused (never renumbered):', newOrderId, insertErr.message)
          return NextResponse.json(await kErr('order_number_used', { number: String(newOrderId) }, { duplicateOrderId: true }), { status: 409 })
        }
        if (insertErr || !manualOrderRow) {
          console.error('[manual] order insert failed:', insertErr?.message, insertErr?.details, insertErr?.hint)
          return NextResponse.json(await kErr('save_failed'), { status: 500 })
        }
        manualOrderKey = manualOrderRow.order_key
        // loyalty-3: the reward this walk-up used is redeemed against it now (idempotent; never throws)
        if (walkupReward) await finaliseRedemption(supabase, manualOrderKey, pricedItems, walkupDiscountCode)   // loyalty-rewards-2: + money off
        // france-records-1: the walk-up placement, in action_audit_log (best-effort). An offline replay of an order already synced
        // (the upsert above did nothing) is not a new placement and is not logged again.
        if (!clientOrderKey || ((await supabase.from('action_audit_log').select('id', { count: 'exact', head: true }).eq('order_key', manualOrderKey).eq('action', 'order_placed')).count ?? 0) === 0) {
          await logOrderEvent(supabase, { action: 'order_placed', truckId: truck.id, orderKey: manualOrderKey, after: { ...insertPayload, order_key: manualOrderKey }, note: { path: 'walk_up' }, actor, source: actorSource })
        }

        // (c2) THE COUNTER ADOPTION THAT SAT HERE IS DELETED.
        //      It read: if (provNum > order_counter) update order_counter = provNum -- raising the EVENT
        //      counter to whatever number a device had minted locally. That is what put Test Kitchen's
        //      counter at 19 with seven rows: the device's lifelong hg_prov_seq was transplanted onto a
        //      per-event sequence, and numbers 6-17 were never consumed by anything, only skipped.
        //      THE COUNTER NOW ADVANCES BY EXACTLY ONE PER SUCCESSFUL ROW AND BY NOTHING ELSE. The only
        //      writers left are the two RPCs (increment_event_order_counter / increment_order_counter),
        //      both UPDATE .. SET order_counter = order_counter + 1 .. RETURNING. No client value reaches
        //      the column by any path.
        //      Existing rows are NOT renumbered and existing counters are NOT rewound: Test Kitchen stays
        //      at 19 and its next order is 20.

        // (c3) BUZZER TAKEN FROM ANOTHER ORDER. The number is already ON the new row (it went in with
        //      the insert), so this call exists only to CLEAR it from whichever other order in this
        //      event was still holding it — the operator confirmed that take in the grid before
        //      submitting. assignBuzzer re-writes the same number onto this row too, which is a no-op.
        //      ⚠️ Best-effort: the ORDER IS ALREADY CREATED and must stay created. Fail-open here
        //      matches the ledger write at the foot of this handler (:1189-1191) — the worst case is
        //      one number appearing on two cards until an operator re-assigns, which is visible and
        //      fixable, whereas refusing the order strands someone at the hatch.
        //      ✅ PHASE 2: assignBuzzer is now ONE RPC in ONE TRANSACTION, so the "one number on two
        //      cards" window this comment used to warn about is closed. The call is unchanged and
        //      still non-replay: a walk-up placed from the grid is an operator-confirmed take.
        if (insertPayload.buzzer_number != null && manualOrderKey) {
          try {
            await assignBuzzer(supabase, {
              truckId: truck.id,
              eventId: orderEventId,
              orderKey: manualOrderKey,
              buzzerNumber: insertPayload.buzzer_number as number,
            })
          } catch (err) {
            console.error(`[manual] buzzer assign failed for order_key=${manualOrderKey} — the ORDER WAS STILL CREATED and carries the number; another order may still show it until re-assigned:`, err)
          }
        }

        // (d) Occupy the oven window — REBUILD from orders (deterministic; the SAME path cancel/reject/
        //     collect use) instead of the old incremental read-merge-blind-SET (clobber/drift vector).
        //     Recomputes the slot total = the true sum of this event's orders (incl. the just-inserted
        //     one; an override order PUSHES the total further over capacity, never clobbers). Under the
        //     SAME event lock. Null event → nothing to rebuild (matches the old addOrderToProductionSlot
        //     skip; a null-event walk-up isn't counted by buildUnitsFromOrders anyway). Event-date-scoped.
        if (orderEventId) await rebuildProductionSlotUsage(supabase, truck.id, eventDate)
        // P2/P3: the walk-up's reservation, INSIDE the lock. Switch ON ⇒ admit by Dominic's rule against
        // the state read here (units + reservations, this order excluded) and store exactly those
        // windows — 'fit' if it fits, else 'override' with the shortfall in the nearest window (P4: a
        // walk-up is never refused; "Place it anyway" and an outbox replay land here too). OFF ⇒ P2.
        if (orderEventId && manualOrderRow?.order_key) {
          const okey = String(manualOrderRow.order_key)
          if (resolveBatchReservations(truck) && slot) {
            const rec = await admitForManual(supabase, truck.id, orderEventId, eventDate, okey, String(slot), manualLines, itemCatMap)
            await writeReservationRecord(supabase, { truckId: truck.id, orderKey: okey, record: rec })
          } else await writeCookingReservation(supabase, { truckId: truck.id, eventId: orderEventId, orderKey: okey })
        }
      } finally {
        if (haveLock) await releaseEventLock(truck.id, eventDate)
        // (Ceiling model — no option-draw compensation: nothing is decremented at placement, so a
        // non-placed order leaves no pool draw to credit back. Was: compensateOptionDraws.)
      }

      // Venue strictly by the resolved orderEventId (cross-event fix) — date+maybeSingle
      // returns the wrong/no row on multi-event dates. Fall back to date only when ambiguous
      // (orderEventId null), mirroring the order row that was just written.
      let manualEventQuery = supabase
        .from('truck_events')
        .select('id, venue_name, town, postcode')
        .eq('truck_id', truck.id)
      manualEventQuery = orderEventId
        ? manualEventQuery.eq('id', orderEventId)
        : manualEventQuery.eq('event_date', eventDate).neq('status', 'cancelled')
      const { data: manualEventRow } = await manualEventQuery.maybeSingle()

      // Built from the SERVER-priced rows, not the request body — the same figures just written to
      // the order, so neither email can quote a price the row does not hold. An overridden line shows
      // its overridden price, which is what the customer was charged and what the operator agreed.
      const manualEmailItems = pricedItems.map((i: any) => ({
        name: i.name,
        quantity: parseInt(i.quantity) || 1,
        unit_price: parseFloat(i.unit_price) || 0,
        modifiers: i.modifiers,
        specialInstructions: i.specialInstructions,
      }))
      // The order was created a moment ago in THIS request, from this truck: the 20261010 trigger copied
      // trucks.currency onto it at insert, so the truck's format IS the order's.
      const walkUpMoney = await moneyFormatForTruck(truck)

      if (customerEmail) {
        const { subject, html, text } = formatConfirmationEmail({
          money: walkUpMoney,
          time: await truckTimeSettings(truck),
          // france-receipts-1: the receipt number, the date of sale, the business details, France's franchise line (lib/receipt.ts)
          receipt: await receiptForOrderKey(supabase, manualOrderKey, truck, await truckTimeSettings(truck), walkUpMoney.locale),
          phoneCountry: truck.country,
          orderId: newOrderId,
          orderKey: manualOrderKey,
          truckName: truck.name,
          customerName,
          slot: slot || null,
          items: manualEmailItems,
          deals: pricedDeals || [],
          discountAmt: serverDiscountAmt,
          discountCode: walkupDiscountCode,   // loyalty-rewards-3: a money-off reward at the truck
          total: serverTotal,
          charges: walkupCharges.snapshot,   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
          notes: notes || null,
          autoAccepted: true,
          venueName:              manualEventRow?.venue_name ?? null,
          venueTown:              manualEventRow?.town ?? null,
          venuePostcode:          manualEventRow?.postcode ?? null,
          venueRegion:            await readEventRegion(supabase, manualEventRow?.id, await addressFormatForTruck(truck)),
          addressFormat:          await addressFormatForTruck(truck),   // address-formats-1: the truck's address format
          preferredContactMethod: truck.preferred_contact_method ?? null,
          contactPhone:           truck.contact_phone ?? null,
          whatsappSender:         truck.whatsapp_sender ?? null,
          socialFacebook:         truck.social_facebook ?? null,
          socialInstagram:        truck.social_instagram ?? null,
          contactEmail:           truck.contact_email ?? null,
          allowCancellation:      truck.allow_customer_cancellation ?? true,
          cancellationCutoffMins: truck.cancellation_cutoff_mins ?? 30,
          baseUrl:                process.env.NEXT_PUBLIC_HATCHGRAB_URL,
          truckSlug:              truck.slug ?? undefined,
          ...(manualDelivery ? { delivery: { time: deliveryTimeFor(slot || null, Number(manualDelivery.delivery_mins ?? 0)), address: deliveryOneLineFor(manualDelivery.delivery_address, await addressFormatForTruck(truck)) } } : {}),
        })
        await sendEmailUnlessDemo(truck, { to: customerEmail, subject, html, text, truckName: truck.name })
      }

      if (truck.contact_email && (truck as any).truck_order_email_enabled !== false) {
        // Truck gets the canonical 🔔 New order notification (shared builder) — the
        // SAME email the customer self-order path sends the truck. Never a copy of the
        // customer confirmation. The customer email above is unchanged. Gated by the
        // "Email me new orders" toggle (trucks.truck_order_email_enabled, default true).
        const { subject, html, text } = formatNewOrderEmail({
          money: walkUpMoney,
          time: await truckTimeSettings(truck),
          orderId: newOrderId,
          customerName: customerName || WALK_UP_NAME,
          customerPhone: customerPhone || null,
          slot: slot || null,
          ...(manualDelivery ? { delivery: { address: deliveryOneLineFor(manualDelivery.delivery_address, await addressFormatForTruck(truck)), note: (manualDelivery.delivery_note as string | null) ?? null, time: deliveryTimeFor(slot || null, Number(manualDelivery.delivery_mins ?? 0)) } } : {}),
          items: manualEmailItems,
          deals: pricedDeals || [],
          total: serverTotal,
          charges: walkupCharges.snapshot,   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
          notes: notes || null,
          venueName:     manualEventRow?.venue_name ?? null,
          venueTown:     manualEventRow?.town ?? null,
          venuePostcode: manualEventRow?.postcode ?? null,
          venueRegion: await readEventRegion(supabase, manualEventRow?.id, await addressFormatForTruck(truck)),
          addressFormat: await addressFormatForTruck(truck),   // address-formats-1: the truck's address format
          autoAccepted: true,
        })
        await sendEmailUnlessDemo(truck, {
          to: truck.contact_email,
          subject,
          html,
          text,
          truckName: truck.name,
          senderName: 'HatchGrab',
        })
      }

      // ── WALK-UP PAID AT ORDER (V9.4) ────────────────────────────────────────────────────────────
      // The operator took the money as part of placing the order (the confirm bar's payment button).
      // 🔴 THE ORDER AND THE PAYMENT ARE ONE SERVER ACTION, ONE REQUEST, ONE OUTBOX OP. The order was
      // created above in this same handler and the ledger row is booked here — the client makes a single
      // `gatedAction({ kind: 'create' })` carrying `paymentTaken`, and NOTHING dispatches a separate
      // payment op beside it. That is not an implementation detail: the outbox marks a conflicted op
      // `conflict`, SKIPS it and continues, so a create that landed while a payment conflicted would
      // leave an unpaid order looking paid. Do not split this into two dispatches.
      // ⚠️ SAME LEDGER ROW A LATER "Mark paid" WOULD WRITE — same `recordCollectionPayment`, same
      // `collect:{order_key}:{paidBefore}:{balance}` key, same `channel: 'in_person_other'`. One order,
      // one ledger, whichever route the money arrived by; only the moment differs.
      // ⚠️ FAILS OPEN, matching `collected` and `mark_paid`: the order is ALREADY CREATED above and must
      // stay created. An accounting failure must never undo or block order entry at the hatch — the
      // warning rides back on the success response (and is now surfaced; see docs/payments-report.md).
      //
      // ── 🔴 THE `showPaidStep &&` GATE WAS REMOVED, 10 August 2026. IT WAS HALF OF A LIVE DEFECT. ──
      // This read `if (paidStepFor(...).showPaidStep && paymentTaken === true && …)`. Its stated purpose
      // was to stop a stale client booking a payment on a truck that had not enabled the flow — but the
      // setting does not mean that and never did. `show_paid_step` answers "can this panel ALSO place an
      // order UNPAID?", so with it OFF the truck is saying they ALWAYS take payment at order time, and
      // this gate refused a payment in precisely the configuration that always takes one. Combined with
      // the client forcing `paymentTaken: false` in the same state, the OFF setting could not record a
      // payment by any route — the operator had to mark the order paid on the card afterwards.
      // 🔴 THERE IS NO TRUCK CONFIGURATION UNDER WHICH A `paymentTaken: true` FROM THIS PANEL SHOULD BE
      // REFUSED. Both settings offer a payment button; only the presence of an UNPAID button differs. So
      // the condition is the operator's action alone, and no config is consulted. Do not re-add a
      // settings gate here — if the panel offered the button, the server honours it.
      let manualPaymentWarning: string | null = null
      if (manualOrder?.paymentTaken === true && manualOrderKey) {
        let chargedMinor = 0
        try {
          const manualMethod: 'cash' | 'card' | null =
            manualOrder?.paymentMethod === 'cash' || manualOrder?.paymentMethod === 'card' ? manualOrder.paymentMethod : null
          const res = await recordCollectionPayment(supabase, { orderKey: manualOrderKey, truckId: truck.id, createdBy: actor.actorId, method: manualMethod })
          chargedMinor = res.chargedMinor
        } catch (err) {
          console.error(`[manual] LEDGER WRITE FAILED for order_key=${manualOrderKey} truck_id=${truck.id} — the ORDER WAS STILL CREATED (fail-open). Re-run recalcOrderPayment to repair:`, err)
          manualPaymentWarning = translatorFor(await localeForTruck(truck), 'errorsKitchen')('created_payment_not_recorded')   // languages-1
        }
        await logAction(supabase, {
          action: 'manual_paid_at_order', truckId: truck.id, orderKey: manualOrderKey, amountMinor: chargedMinor,
          beforeState: { payment: 'none', order: 'created' },
          afterState: { charged_minor: chargedMinor, ledger_failed: manualPaymentWarning !== null },
          actor, source: actorSource,
        })
      }

      return NextResponse.json({ success: true, orderId: newOrderId, autoConfirmed: true, ...(manualPaymentWarning ? { paymentWarning: manualPaymentWarning } : {}) })
    }

    // ── GET STOCK ─────────────────────────────────────────────────────────────
    if (action === 'get_stock') {
      // Per-event (Phase 5): the dashboard shows the override for the SELECTED event so it edits and
      // displays the same per-event value. No event selected → no override rows + empty counts (shows
      // live Settings defaults). Reads are scoped by the SAME event_id the writes/guard/menu use.
      const eventId: string | null = body.eventId ?? null
      const [{ data: overrides }, { data: cats }, liveItemCounts, { data: menuItems }, { data: menuCats }] = await Promise.all([
        eventId
          ? supabase.from('event_item_stock')
              .select('item_name, available, stock_count, no_item_cap')
              .eq('truck_id', truck.id).eq('event_id', eventId)
          : Promise.resolve({ data: [] as any[] }),
        eventId
          ? supabase.from('event_category_stock')
              .select('category, stock_count, available')
              .eq('truck_id', truck.id).eq('event_id', eventId)
          : Promise.resolve({ data: [] as any[] }),
        eventId ? getLiveItemCounts(supabase, truck.id, eventId) : Promise.resolve({} as Record<string, number>),
        supabase.from('menu_items_db')
          .select('name, menu_categories!category_id(name)')
          .eq('truck_id', truck.id),
        supabase.from('menu_categories')
          .select('*')
          .eq('truck_id', truck.id),
      ])

      // Build item→category map from menu for category order counting
      const itemCatMap: Record<string, string> = {}
      for (const item of menuItems || []) {
        const cat = (item.menu_categories as any)?.name
        if (cat) itemCatMap[item.name] = cat
      }

      // Merge overrides + live counts; also include items that were ordered today
      // but have no explicit override row (so ordered counts show for everyone)
      const overrideMap: Record<string, any> = {}
      for (const r of overrides || []) overrideMap[r.item_name] = r

      const allNames = new Set([
        ...Object.keys(overrideMap),
        ...Object.keys(liveItemCounts),
      ])

      const stocks = Array.from(allNames)
        // Surface a row if it has sales, an explicit cap, OR a no_item_cap flag (follow-category state
        // has stock_count=null, so it must be included explicitly or the dashboard would miss it).
        .filter(name => (liveItemCounts[name] || 0) > 0 || overrideMap[name]?.stock_count != null || overrideMap[name]?.no_item_cap === true)
        .map(name => {
          const override = overrideMap[name]
          return {
            name,
            available:   override?.available ?? true,
            stock_count: override?.stock_count ?? null,
            no_item_cap: override?.no_item_cap ?? false,
            orders_count: liveItemCounts[name] || 0,
            category:    itemCatMap[name] ?? null,  // event_item_stock has no category — map via menu
          }
        })

      // Live category order counts
      const liveCatCounts: Record<string, number> = {}
      for (const [itemName, qty] of Object.entries(liveItemCounts)) {
        const cat = itemCatMap[itemName]
        if (cat) liveCatCounts[cat] = (liveCatCounts[cat] || 0) + qty
      }

      // category_stock row takes precedence; fall back to default_stock from menu_categories
      const catDefaultMap: Record<string, number | null> = {}
      for (const mc of menuCats || []) catDefaultMap[mc.name] = mc.default_stock ?? null

      const catStockMap: Record<string, number | null> = {}
      const catAvailableMap: Record<string, boolean> = {}
      for (const r of cats || []) { catStockMap[r.category] = r.stock_count; if (r.available === false) catAvailableMap[r.category] = false }

      // Build merged list: all categories that have either explicit stock or a default
      const allCatNames = new Set([
        ...Object.keys(catStockMap),
        ...Object.keys(catDefaultMap).filter(n => catDefaultMap[n] !== null),
        ...Object.keys(liveCatCounts),
      ])

      const categoryStocks = Array.from(allCatNames).map(category => ({
        category,
        stock_count:   catStockMap[category] ?? null,
        default_stock: catDefaultMap[category] ?? null,
        orders_count:  liveCatCounts[category] || 0,
        available:     catAvailableMap[category] ?? true,
      }))

      return NextResponse.json({ success: true, stocks, categoryStocks })
    }

    // ── SET MODIFIER OPTION AVAILABILITY — PER-EVENT (extras stock-scoping fix, stage 1) ───────────
    // Was an UPDATE on the SHARED modifier_options row (leaked to manage + every event). Now writes a
    // PER-EVENT override row in event_option_stock (mirrors set_stock / event_item_stock for menu items).
    // modifier_options.available stays the TEMPLATE (set in manage). NOTE: order-time DECREMENT is still
    // template (stage 2) — only the dashboard write + customer read are event-scoped this stage.
    if (action === 'set_modifier_option_available') {
      const { optionId, available, event_id } = body
      if (!optionId) return NextResponse.json(await kErr('option_id_required'), { status: 400 })
      if (!event_id) return NextResponse.json(await kErr('event_id_required'), { status: 400 })
      // Verify the option belongs to this truck via its group
      const { data: opt, error: optErr } = await supabase.from('modifier_options').select('group_id').eq('id', optionId).single()
      // 🔴 `if (opt) { ... }` USED TO WRAP THE WHOLE WRITE, and the success return sat OUTSIDE it — so a
      // missing option, or a failed lookup, skipped the write and still answered `{ success: true }`.
      if (optErr || !opt) return optionStockWriteFailure('set_modifier_option_available (option lookup)', optErr ?? { code: 'PGRST116', message: 'option not found' }, await localeForTruck(truck))
      const { data: grp } = await supabase.from('modifier_groups').select('id').eq('id', opt.group_id).eq('truck_id', truck.id).single()
      if (!grp) return NextResponse.json(await kErr('not_found'), { status: 404 })
      const { error: eosErr } = await supabase.from('event_option_stock').upsert({
        truck_id: truck.id, event_id, option_id: optionId, available: available !== false,
      }, { onConflict: 'event_id,option_id' })
      if (eosErr) return optionStockWriteFailure('set_modifier_option_available', eosErr, await localeForTruck(truck))
      return NextResponse.json({ success: true })
    }

    // ── SET MODIFIER-OPTION STOCK — PER-EVENT (extras stock-scoping fix, stage 1) ───────────────────
    // Was an UPDATE on the SHARED modifier_options row (leaked to manage + every event). Now writes a
    // PER-EVENT override row in event_option_stock (mirrors set_stock / event_item_stock). NULL/blank =
    // inherit the template (modifier_options.stock_count, set in manage). NOTE: the order-time DECREMENT
    // still draws the shared template pool (stage 2 — the §54 atomic hot path); only the dashboard write
    // + customer read are event-scoped this stage. Same group→truck guard.
    if (action === 'set_modifier_option_stock') {
      const { optionId, stockCount, event_id } = body
      if (!optionId) return NextResponse.json(await kErr('option_id_required'), { status: 400 })
      if (!event_id) return NextResponse.json(await kErr('event_id_required'), { status: 400 })
      const { data: opt, error: optErr } = await supabase.from('modifier_options').select('group_id').eq('id', optionId).single()
      // Same fall-through as above: a missing option must not answer success.
      if (optErr || !opt) return optionStockWriteFailure('set_modifier_option_stock (option lookup)', optErr ?? { code: 'PGRST116', message: 'option not found' }, await localeForTruck(truck))
      const { data: grp } = await supabase.from('modifier_groups').select('id').eq('id', opt.group_id).eq('truck_id', truck.id).single()
      if (!grp) return NextResponse.json(await kErr('not_found'), { status: 404 })
      const next = (stockCount === null || stockCount === undefined || stockCount === '') ? null : Math.max(0, parseInt(String(stockCount), 10) || 0)
      const { error: eosErr } = await supabase.from('event_option_stock').upsert({
        truck_id: truck.id, event_id, option_id: optionId, stock_count: next,
      }, { onConflict: 'event_id,option_id' })
      if (eosErr) return optionStockWriteFailure('set_modifier_option_stock', eosErr, await localeForTruck(truck))
      return NextResponse.json({ success: true })
    }

    // ── SET ITEM STOCK — PER-EVENT (Phase 5) ──────────────────────────────────
    if (action === 'set_stock') {
      const { itemName, available, stockCount, noItemCap, event_id } = body
      if (!itemName) return NextResponse.json(await kErr('item_name_required'), { status: 400 })
      if (!event_id) return NextResponse.json(await kErr('event_id_required'), { status: 400 })
      // Writes stock_count, available AND no_item_cap together for THIS event. no_item_cap=true =
      // "follow category" (ceiling resolves to null); false + stock_count=null = "use default". This
      // is the RECOVERY path Phase 4 flagged: available !== false clears a prior enforce-set sold-out.
      // (event_item_stock has no category/updated_at columns.)
      await supabase.from('event_item_stock').upsert({
        truck_id:    truck.id,
        event_id,
        item_name:   itemName,
        available:   available !== false,
        stock_count: stockCount ?? null,
        no_item_cap: noItemCap === true,
      }, { onConflict: 'event_id,item_name' })
      return NextResponse.json({ success: true })
    }

    // ── SET CATEGORY STOCK — PER-EVENT (Phase 5) ──────────────────────────────
    if (action === 'set_category_stock') {
      const { category, stockCount, event_id } = body
      if (!category) return NextResponse.json(await kErr('category_required'), { status: 400 })
      if (!event_id) return NextResponse.json(await kErr('event_id_required'), { status: 400 })
      await supabase.from('event_category_stock').upsert({
        truck_id:    truck.id,
        event_id,
        category,
        stock_count: stockCount ?? null,
      }, { onConflict: 'event_id,category' })
      return NextResponse.json({ success: true })
    }

    // ── SET CATEGORY AVAILABLE (enable/disable) — PER-EVENT, GATE model ─────────
    // Mirrors set_item_availability / set_modifier_option_available. Omit stock_count → preserved on an
    // existing row (no-clobber), defaults null on a new row (disabling never invents a ceiling). available
    // === false closes the whole category for THIS event (menu-hide + submit gate); auto-reverts next event.
    if (action === 'set_category_available') {
      const { category, available, event_id } = body
      if (!category) return NextResponse.json(await kErr('category_required'), { status: 400 })
      if (!event_id) return NextResponse.json(await kErr('event_id_required'), { status: 400 })
      // Check .error — a swallowed write is the V7.1 trap: the client believes it succeeded, then a
      // refetch returns pre-write state and the toggle "reverts" with no clue why. Surface it as 500.
      const { error: catAvailErr } = await supabase.from('event_category_stock').upsert({
        truck_id:    truck.id,
        event_id,
        category,
        available:   available !== false,
      }, { onConflict: 'event_id,category' })
      if (catAvailErr) {
        console.error('[set_category_available] upsert failed:', catAvailErr.message)
        return NextResponse.json({ error: catAvailErr.message }, { status: 500 })
      }
      return NextResponse.json({ success: true, category, available: available !== false })
    }

    // ── DECREMENT STOCK ON ORDER ──────────────────────────────────────────────
    // NOTE: no live client caller (kept for completeness). enforceStockLimits is per-event (Phase 4)
    // — pass event_id from the body; it no-ops without one.
    if (action === 'decrement_stock') {
      const { categoryMap, event_id } = body
      // Live counts are read from the orders table — no counters to maintain.
      // categoryMap: { itemName: categoryName } from the caller.
      await enforceStockLimits(supabase, truck.id, event_id, categoryMap || {})
      return NextResponse.json({ success: true })
    }

    // ── adjust_slot ───────────────────────────────────────────────────────────
    if (action?.startsWith('adjust_slot_+')) {
      const mins = parseInt(action.replace('adjust_slot_+', ''))
      if (!orderKey || isNaN(mins)) return NextResponse.json(await kErr('invalid'), { status: 400 })
      // ── 🔴 OWNERSHIP IS ESTABLISHED HERE, ON THE READ, AND NOT ON THE WRITES BELOW. ─────────────
      // A foreign `order_key` must fail BEFORE any side effect, and this is the only place that can be
      // true: `ord` gates everything that follows — the re-slot, the status write, moveSlotBooking,
      // captureOnConfirmation and the customer email all depend on it, and the guard on the next line
      // returns 400 when it is missing. Scoping the read therefore closes the whole branch.
      // ⚠️ FILTERING THE WRITE INSTEAD WOULD HAVE BEEN WORSE THAN NOTHING. The status update's result is
      // discarded and this branch returns `{ success: true, newSlot }` unconditionally, so a filtered
      // write would report SUCCESS for an order that never moved — while the booking, the capture and
      // the email still ran. That is the silent-no-op trap the cross-truck cancel hole hid behind.
      // france-notes-1: + line_notes, merged back below, so the email about the new time shows the lines' notes as before.
      const { data: ordRow } = await supabase.from('orders').select('id,slot,event_date,event_id,customer_email,customer_name,items,deals,total,notes,discount_amt,discount_code,currency,country,food_minor,tax_minor,tax_rate_milli,tax_label,tip_minor,tip_pct_bps,service_fee_minor,card_surcharge_minor,tax_breakdown,line_notes').eq('order_key', orderKey).eq('truck_id', truck.id).single()
      const ord = withLineNotes(ordRow)
      if (!ord?.slot) return NextResponse.json(await kErr('no_slot'), { status: 400 })
      const [h, m] = ord.slot.split(':').map(Number)
      const newTotal = h * 60 + m + mins
      // `% 24` keeps it canonical: "+10m" on an overnight event's 23:55 is "00:05" (lib/event-window.ts — storage holds
      // canonical "HH:MM"; the readers that need its order put it on the engine clock from the event's times).
      const newSlot = `${String(Math.floor(newTotal / 60) % 24).padStart(2, '0')}:${String(newTotal % 60).padStart(2, '0')}`
      if (ord.event_date) {
        const full = await supabase.from('orders').select('items, deals, line_notes').eq('order_key', orderKey).single()
        if (full.data) full.data = withLineNotes(full.data)   // france-notes-1: the notes merged back
        if (full.data) {
          const itemCatMap = await buildItemCatMap(supabase, truck.id)
          await moveSlotBooking(
            supabase, truck.id, ord.event_id, ord.slot, newSlot,
            normaliseOrderLines(full.data.items || [], full.data.deals), itemCatMap
          )
        }
      }
      await supabase.from('orders').update({ slot: newSlot, status: 'confirmed' }).eq('order_key', orderKey)

      // ── 🔴 CAPTURE SITE: QUICK-TIME-ADJUST, WHICH IS A CONFIRMATION IN DISGUISE. ───────────────
      // ⚠️ THE NUMBER IS GONE RATHER THAN CORRECTED. This read "3 of 4" when there are FIVE capture
      // sites — the stranded sweep was added after the numbering and no denominator was updated. A count
      // maintained by hand in four comments goes stale again; the authoritative list is one command:
      //     grep -rn "captureOnConfirmation(" app lib
      // ⚠️ THE SIBLING COMMENTS AT app/api/orders/submit (1 of 4) AND AT THE CONFIRM BRANCH ABOVE
      // (2 of 4) STILL CARRY THE SAME STALE DENOMINATOR. They were outside this change's stated scope
      // and are deliberately untouched, not overlooked.
      // The line above writes `status: 'confirmed'` UNCONDITIONALLY alongside the new slot, and the
      // control is offered on PENDING orders only — so pressing "+10m" confirms the order. A held
      // authorisation must capture here exactly as it does at the Confirm button, or a customer who was
      // "confirmed" by a time change keeps a hold that expires unclaimed.
      // ⚠️ The rolled-forward slot changes nothing about the money: the amount was fixed at
      // authorisation and capture takes that amount.
      // ⚠️ AWAITED AND CANNOT THROW. The order is already confirmed and re-slotted above.
      const adjustCapture = await captureOnConfirmation(supabase, { orderKey, truckId: truck.id, trigger: 'time_adjust' })

      // Notify customer of time change
      if (ord.customer_email) {
        // 🔴 THE SAME DISCARDED-ANSWER DEFECT AS THE CONFIRM BRANCH. This is a confirmation, it takes
        // the money, and the email it sends about the new time said "Pay at the truck on collection".
        const paymentState = await resolveEmailPaymentState(supabase, orderKey, adjustCapture)
        const { data: slotEventRow } = await supabase
          .from('truck_events')
          .select('id, venue_name, town, postcode')
          .eq('truck_id', truck.id)
          .eq('event_date', ord.event_date)
          .neq('status', 'cancelled')
          .maybeSingle()
        const { html, text } = formatConfirmationEmail({
          money: await moneyFormatForOrder(ord),
          time: await truckTimeSettings(truck),
          // france-receipts-1: the receipt number, the date of sale, the business details, France's franchise line (lib/receipt.ts)
          receipt: await receiptForOrderKey(supabase, orderKey, truck, await truckTimeSettings(truck), (await moneyFormatForOrder(ord)).locale),
          phoneCountry: truck.country,
          orderId: ord.id,
          orderKey,
          customerName: ord.customer_name,
          truckName: truck.name,
          items: ord.items || [],
          deals: ord.deals || [],
          slot: newSlot,
          slotAdjustedFrom: ord.slot,
          discountAmt: ord.discount_amt ?? 0,
          discountCode: ord.discount_code ?? null,   // loyalty-rewards-3
          total: Number(ord.total),
          charges: chargeSourceOf(ord as Record<string, unknown>),   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
          notes: ord.notes ?? null,
          autoAccepted: true,
          paymentState,
          venueName: slotEventRow?.venue_name ?? null,
          venueTown: slotEventRow?.town ?? null,
          venuePostcode: slotEventRow?.postcode ?? null,
          venueRegion: await readEventRegion(supabase, slotEventRow?.id, await addressFormatForTruck(truck)),
          addressFormat: await addressFormatForTruck(truck),   // address-formats-1: the truck's address format
          preferredContactMethod: truck.preferred_contact_method ?? null,
          contactPhone: truck.contact_phone ?? null,
          whatsappSender: truck.whatsapp_sender ?? null,
          socialFacebook: truck.social_facebook ?? null,
          socialInstagram: truck.social_instagram ?? null,
          contactEmail: truck.contact_email ?? null,
          allowCancellation: truck.allow_customer_cancellation ?? true,
          cancellationCutoffMins: truck.cancellation_cutoff_mins ?? 30,
          baseUrl: process.env.NEXT_PUBLIC_HATCHGRAB_URL,
          truckSlug: truck.slug ?? undefined,
        })
        await sendEmailUnlessDemo(truck, {
          to: ord.customer_email,
          subject: translatorFor((await moneyFormatForOrder(ord)).locale, 'emailCustomer')('updated.subjectSlotMoved', { id: ord.id }),
          html,
          text,
          senderName: truck.name,
        })
      }
      return NextResponse.json({ success: true, newSlot })
    }

    // (update_keep_screen_on removed — keep-screen-on is a PER-DEVICE localStorage pref, no DB write.
    //  trucks.keep_screen_on is dormant, to be dropped with the interface field in a cleanup pass.)

    // ── set_auto_accept ──────────────────────────────────────────────────────
    // ── PAID STEP SETTINGS (V9.4) ─────────────────────────────────────────────
    // show_paid_step=false is today's behaviour EXACTLY and is the default; nothing in the operator
    // surface changes until a truck opts in.
    // ── set_show_paid_step_override ── EVENT-scoped (truck_events), mirrors set_order_ready_override.
    // 🔴 This writes truck_events ONLY. The truck DEFAULT (trucks.show_paid_step) is owned by
    // Manage → Settings; the dashboard must never write it. Writes a concrete true/false for THIS event,
    // which is what makes it survive a later change to the default — see lib/payments/paid-step.ts.
    //
    // ── 🔴 NULL CLEARS THE OVERRIDE. IT IS A VALUE, NOT A MISSING ARGUMENT (10 August 2026) ─────────
    // This used to coerce with `!!value`, so it could ONLY ever write a concrete true/false — which made
    // the override a ONE-WAY DOOR. An operator who tried a setting on one event could never return that
    // event to "follow the truck default": they could only guess the default and match it by hand, and
    // the event would then silently stop tracking the default when it later changed. Coinciding with the
    // default and INHERITING it are different states, and only one of them was reachable.
    // `value === null` now writes NULL, which is exactly the "inherit" the schema has always defined
    // (truck_events.show_paid_step_override is `boolean default null`, and lib/payments/paid-step.ts
    // resolves `event?.show_paid_step_override ?? truck?.show_paid_step`).
    // ⚠️ RESOLUTION ORDER IS UNTOUCHED. This changes only which values can be STORED, never how a stored
    // value is read. Nothing in paidStepFor or the resolver moved.
    // ⚠️ VALIDATED, NOT COERCED — `!!value` would silently turn a typo'd string into `true`. Anything
    // that is not a boolean or null is now a 400, the same discipline set_completion_presses_override
    // uses. `undefined` is REJECTED rather than treated as null: an omitted field is a client bug, and
    // silently clearing an override on one would be the quiet kind of wrong.
    if (action === 'set_show_paid_step_override') {
      const { value, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('missing_event_id'), { status: 400 })
      if (value !== null && typeof value !== 'boolean') {
        return NextResponse.json(await kErr('value_bool_or_clear'), { status: 400 })
      }
      // ── SERVER-CONFIRMED UPDATE (V9.6) ─────────────────────────────────────────────────────────
      // Returns the UPDATED ROW so the client can set state FROM THE RESPONSE instead of guessing
      // (optimistic) or re-reading (full refetch). The response IS the source, so it cannot refresh the
      // wrong object — the failure that made a saved paid-step invisible to Add Order.
      // ⚠️ select('*'), NOT a named list: a named select naming a column that does not exist fails the
      // WHOLE statement with 42703 (§35). '*' cannot, and it returns a complete row the client can merge.
      // ⚠️ NO .single(): it throws PGRST116 on zero rows, which would turn a no-op into a 500. An array
      // lets a zero-row result fall through to `event: null` → the client's refetch fallback.
      const { data: rows, error } = await supabase.from('truck_events')
        .update({ show_paid_step_override: value }).eq('id', eventId).eq('truck_id', truck.id)
        .select('*')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      // Row absent ⇒ still success. The UPDATE and the representation are ONE PostgREST statement, so
      // `error` unset means the write committed; a missing row is not a failed write and must never be
      // reported as one. The client falls back to its refetch.
      return NextResponse.json({ success: true, event: rows?.[0] ?? null })
    }

    // ── set_completion_presses_override ── EVENT-scoped (truck_events), mirrors set_show_paid_step_override.
    // 🔴 Writes truck_events ONLY. The truck DEFAULT (trucks.completion_presses) is owned by Manage →
    // Settings and the dashboard must never write it — the same rule the other two overrides follow.
    //
    // ── 🔴 NULL IS A REAL VALUE HERE: IT MEANS "CLEAR THE OVERRIDE, GO BACK TO MY USUAL SETTING" ─────
    // The other two overrides coerce with `!!value`, so they can only ever write a CONCRETE true/false —
    // which means once an operator touches one for an event, that event is pinned to a literal value
    // forever and changing the truck default no longer reaches it. There is no route back to inherit.
    // That is a real gap in those two (named in docs/payments-report.md), and it is not repeated here:
    // `value === null` writes NULL, which is exactly the "inherit" the schema already defines.
    // ⚠️ VALIDATED, NOT COERCED. An unrecognised value is a 400 rather than a silent write of something
    // the CHECK would reject with a 23514 — the same discipline mark_paid uses for `method`.
    if (action === 'set_completion_presses_override') {
      const { value, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('missing_event_id'), { status: 400 })
      if (value !== null && value !== 'one' && value !== 'two') {
        return NextResponse.json(await kErr('value_presses_or_clear'), { status: 400 })
      }
      // Server-confirmed update — same contract as set_show_paid_step_override above: select('*') and
      // NOT a named list (a named select naming a column that does not exist fails the WHOLE statement
      // with 42703), no .single() (PGRST116 on zero rows would turn a no-op into a 500), and a missing
      // row is still success because the UPDATE and its representation are ONE statement.
      const { data: rows, error } = await supabase.from('truck_events')
        .update({ completion_presses_override: value }).eq('id', eventId).eq('truck_id', truck.id)
        .select('*')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true, event: rows?.[0] ?? null })
    }

    // ── set_buzzer_prompt_override ── EVENT-scoped (truck_events), mirrors the two payment overrides.
    // 🔴 Writes truck_events ONLY. The VAN default (truck_vans.buzzer_count) is owned by Manage →
    // Settings and the dashboard must never write it — this toggle governs the after-order PROMPT for
    // one event, not whether the van carries buzzers at all.
    // Writes a concrete true/false; NULL (inherit) is only ever the absence of a write. Nothing seeds
    // this column onto new events, so an override expires by itself — the paid-step model, and the
    // reasoning is recorded at lib/payments/paid-step.ts:18-34.
    if (action === 'set_buzzer_prompt_override') {
      const { value, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('missing_event_id'), { status: 400 })
      // Server-confirmed update — same contract as set_show_paid_step_override above; the reasoning for
      // select('*'), the absent .single() and the row-absent-is-still-success rule is recorded there.
      const { data: rows, error } = await supabase.from('truck_events')
        .update({ buzzer_prompt: !!value }).eq('id', eventId).eq('truck_id', truck.id)
        .select('*')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true, event: rows?.[0] ?? null })
    }

    // ── set_buzzer ── ASSIGN / CLEAR A PHYSICAL BUZZER NUMBER ────────────────────────────────────
    // 🔴 THIS IS DELIBERATELY NOT THE `edit` ACTION, AND MUST NEVER BE ROUTED THROUGH IT.
    // `edit` forces status:'modified' (:675), re-books production slot capacity (:686-708) and emails
    // the customer that their order changed (:710-748). Handing someone a pager is none of those
    // things: the order has not changed, the kitchen load has not changed, and a customer receiving
    // "your order has been updated" because a buzzer was assigned would be a support ticket.
    // This handler writes `buzzer_number` and NOTHING else. No status, no timestamps, no email, no
    // capacity rebuild. (orders_set_updated_at still bumps updated_at — required, so the client merge
    // at lib/orders/mergeOrders.ts accepts the read that carries the new number.)
    //
    // ⚠️ TWO-ROW WRITE, NOT YET ATOMIC — PHASE 2 REPLACES THIS WITH AN RPC. Taking a buzzer from
    // another order is two sequential statements inside assignBuzzer (lib/buzzer.ts). The clear runs
    // first on purpose; the ordering argument and the phase-2 plan are written up there.
    //
    // Uniqueness per (event, buzzer) is an APPLICATION invariant enforced here and pre-warned in the
    // grid — there is deliberately no unique index, because the confirmed take-it path would then 500
    // at the hatch. See supabase/migrations/20260803_orders_buzzer_number_placed_at.sql.
    if (action === 'set_buzzer') {
      if (!orderKey) return NextResponse.json(await kErr('missing_order_key'), { status: 400 })
      const raw = body.buzzerNumber
      // null / '' / undefined ⇒ CLEAR. Anything else must be a positive integer.
      const buzzerNumber: number | null =
        raw === null || raw === undefined || raw === '' ? null : Number(raw)
      if (buzzerNumber !== null && (!Number.isInteger(buzzerNumber) || buzzerNumber < 1)) {
        return NextResponse.json(await kErr('invalid_buzzer_number'), { status: 400 })
      }
      // The order's OWN event scopes the clear — never a client-supplied event id, so a stale or
      // hostile client cannot free a buzzer on some other event.
      // Status is deliberately NOT checked: an operator correcting the record on an already-collected
      // order is legitimate, and refusing it would be friction with no safety gain.
      const { data: target } = await supabase.from('orders')
        .select('event_id, placed_at').eq('order_key', orderKey).eq('truck_id', truck.id).maybeSingle()
      if (!target) return NextResponse.json(await kErr('order_not_found'), { status: 404 })
      // ── REPLAY MARKER — QUEUED OPS ONLY ────────────────────────────────────────────────────────
      // `replay` rides on the outbox body alone (gatedAction's queuedExtra), never on an online
      // request. It is what switches assign_buzzer_atomic from "the operator confirmed this take, just
      // do it" to "nobody was asked — arbitrate on placed_at and flag the loser".
      const isReplay = body.replay === true
      // ── THE OP'S CARRIED placed_at ─────────────────────────────────────────────────────────────
      // A replayed buzzer op carries the ORDER'S placed_at. It is REPAIR-ONLY: the RPC arbitrates on
      // the ROW's value, and an operator-created order already has one (client-minted at the tap), so
      // this fires only for a pre-migration row that has none. Writing it makes the carried value
      // load-bearing rather than decorative, and gives conflict resolution something better than
      // created_at to compare. Never overwrites an existing placed_at.
      if (isReplay && !(target as any).placed_at && typeof body.placedAt === 'string' && body.placedAt) {
        await supabase.from('orders')
          .update({ placed_at: body.placedAt })
          .eq('order_key', orderKey).eq('truck_id', truck.id).is('placed_at', null)
      }
      try {
        const { assigned, clearedFrom, lost } = await assignBuzzer(supabase, {
          truckId: truck.id,
          eventId: (target as any).event_id ?? null,
          orderKey,
          buzzerNumber,
          replay: isReplay,
        })
        // 🔴 A LOST REPLAY IS STILL A 2xx, AND THAT IS DELIBERATE. `assigned: false` means conflict
        // resolution ran and this order lost the buzzer on placed_at — the server did exactly what it
        // was asked to. Returning 409 would flag the op 'conflict' in the outbox and leave it sitting
        // there for a human to re-run, re-running a decision that has already been made correctly.
        // The operator is told through the banner instead (orders.buzzer_lost_at), which names the
        // order and offers Assign — an actionable prompt rather than a dead queue entry.
        return NextResponse.json({ success: true, assigned, buzzerNumber: assigned ? buzzerNumber : null, clearedFrom, lost })
      } catch (err) {
        console.error(`[set_buzzer] failed for order_key=${orderKey} truck_id=${truck.id}:`, err)
        return NextResponse.json(await kErr('buzzer_save_failed'), { status: 500 })
      }
    }

    // ── set_takes_cash_override ── EVENT-scoped (truck_events), mirrors set_show_paid_step_override.
    // 🔴 Writes truck_events ONLY. The truck DEFAULT (trucks.takes_cash) is owned by Manage → Settings.
    // The intended use is a card terminal failing mid-service: cash on for TONIGHT, from the dashboard.
    // Nothing is seeded onto future events, so the override expires by itself.
    // 🔴 NULL CLEARS THE OVERRIDE, exactly as on set_show_paid_step_override above — read the full
    // reasoning there. In short: `!!value` made this a one-way door, and coinciding with the truck
    // default is not the same state as inheriting it. Resolution order is untouched.
    if (action === 'set_takes_cash_override') {
      const { value, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('missing_event_id'), { status: 400 })
      if (value !== null && typeof value !== 'boolean') {
        return NextResponse.json(await kErr('value_bool_or_clear'), { status: 400 })
      }
      // Server-confirmed update — same contract as set_show_paid_step_override above; the reasoning for
      // select('*'), the absent .single() and the row-absent-is-still-success rule is recorded there.
      const { data: rows, error } = await supabase.from('truck_events')
        .update({ takes_cash_override: value }).eq('id', eventId).eq('truck_id', truck.id)
        .select('*')
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true, event: rows?.[0] ?? null })
    }

    // ── MARK PAID (V9.4) — the FIRST half of the split "Mark paid & done" ─────
    // Takes the full OUTSTANDING balance and does NOT touch order status: the order stays exactly where
    // it is in the queue. Reuses recordCollectionPayment, so it books the same ledger row under the same
    // `collect:{order_key}` key that a one-tap completion would — the money event is identical, only the
    // moment differs. Re-firing is therefore a safe no-op (balance already zero).
    // Fails OPEN, like `collected`: the operator has the cash in hand, so an accounting failure must not
    // strand the order. The warning rides back on the success response.
    // Three action names, ONE handler. The cash/card split sends `mark_paid_cash` / `mark_paid_card`
    // rather than `mark_paid` + a body field, so the client's per-button loading key
    // (`${action}-${order_key}`) is naturally DISTINCT per button — without that, tapping Cash would
    // put BOTH buttons into the pending state, which is exactly the bug fixed on the confirm bar.
    // `mark_paid` (no suffix) stays valid for a truck that does not split, and still honours an explicit
    // body.method if one is ever sent.
    if (action === 'mark_paid' || action === 'mark_paid_cash' || action === 'mark_paid_card') {
      // ── 🔴 THE SERVER-SIDE GUARD. A LIVE CARD HOLD REFUSES AN IN-PERSON PAYMENT. ─────────────────
      // The order card already hides this button for a held order (OrderCard.tsx:322, "pressing it
      // books a SECOND payment at the hatch for an order the customer has already authorised"). That
      // reasoning was right and it was written down — AND IT WAS THE ONLY THING PROTECTING THE MONEY.
      // 🔴 ON 12 AUGUST 2026 IT WAS NOT ENOUGH. Orders 18 and 19 were marked paid at 21:14 and their
      // held cards captured 70 seconds later; both customers were charged twice. A button label cannot
      // defend a route that an offline replay, a stale board, the KDS or a direct POST can all reach.
      // ⚠️ THIS ONE FAILS CLOSED, UNLIKE EVERY OTHER MONEY WRITE IN THIS FILE. `collected` and the
      // ledger writes below fail OPEN because refusing them strands an operator at the hatch with cash
      // in hand. Refusing HERE strands nobody: the money has not been taken yet, the customer's card
      // already covers the order, and the correct action is to do nothing. Fail-open is for recording
      // money that has already moved; this is preventing money from moving twice.
      // ⚠️ 409, NOT 400. The request is well-formed; it conflicts with the order's current state.
      if (await hasHeldAuthorisation(supabase, orderKey)) {
        console.warn(
          `[${action}] REFUSED for order_key=${orderKey} truck=${truck.id} — the card is authorised and ` +
          `uncaptured. Recording an in-person payment here is the double-charge of 12 August.`,
        )
        await logAction(supabase, {
          action: `${action}_refused_card_held`, truckId: truck.id, orderKey,
          beforeState: { reason: 'held_authorisation' },
          afterState: { recorded: false, meaning: 'refused: this order has a live card hold against it' },
          actor, source: actorSource,
        })
        return NextResponse.json(await kErr('already_paid_by_card'), { status: 409 })
      }
      let paymentWarning: string | null = null
      let charged = 0
      // HOW the money arrived. Validated against the same vocabulary as the DB CHECK so a bad value
      // fails as a 400 rather than a 23514. Absent/invalid ⇒ null ⇒ "not recorded", the honest value
      // for a truck that does not split cash from card.
      const method: 'cash' | 'card' | null =
        action === 'mark_paid_cash' ? 'cash'
        : action === 'mark_paid_card' ? 'card'
        : (body.method === 'cash' || body.method === 'card' ? body.method : null)
      try {
        const res = await recordCollectionPayment(supabase, { orderKey, truckId: truck.id, createdBy: actor.actorId, method })
        charged = res.chargedMinor
      } catch (err) {
        console.error(`[mark_paid] LEDGER WRITE FAILED for order_key=${orderKey} truck_id=${truck.id} — the order was NOT marked paid in the ledger (fail-open; status untouched). Re-run recalcOrderPayment to repair:`, err)
        paymentWarning = translatorFor(await localeForTruck(truck), 'errorsKitchen')('payment_not_recorded')   // languages-1
      }
      await logAction(supabase, {
        action, truckId: truck.id, orderKey, amountMinor: charged,
        beforeState: { payment: 'outstanding' },
        afterState: { charged_minor: charged, method, ledger_failed: paymentWarning !== null },
        actor, source: actorSource,
      })
      return NextResponse.json({ success: true, chargedMinor: charged, ...(paymentWarning ? { paymentWarning } : {}) })
    }

    // ── UNDO MARK PAID (V9.4) — the payment half of the two-stage undo ────────
    // Same rule as undo_collected's reversal and for the same reason: this is a mis-tap seconds old, no
    // real money moved, so the row is DELETED rather than compensated (a refund row for a payment that
    // never happened would corrupt the §37 fee figures). Audit FIRST — if the audit write fails the
    // delete is aborted and the undo refused. FAILS CLOSED, deliberately: erasing a payment record with
    // no log of the erasure is the exact state action_audit_log exists to prevent.
    if (action === 'undo_mark_paid') {
      { const refusal = await tillPrecheck(); if (refusal) return refusal }
      try {
        // till-pack-2: reversed, never deleted (see undo_collected).
        await reverseCollectionPayment(supabase, {
          orderKey, truckId: truck.id, createdBy: actor.actorId, reason: 'undo_mark_paid',
          beforeReverse: async (reversedRow) => {
            await logActionOrThrow(supabase, {
              action: 'undo_mark_paid', truckId: truck.id, orderKey,
              amountMinor: reversedRow.amount_minor,
              beforeState: { ledger_row: reversedRow },
              afterState: { ledger_row_reversed: true },
              actor, source: actorSource,
            })
          },
        })
      } catch (err) {
        console.error(`[undo_mark_paid] REFUSED for order_key=${orderKey} truck_id=${truck.id} — the payment was NOT reversed:`, err)
        { const refusal = await tillClosed(err); if (refusal) return refusal }
        return NextResponse.json({ error: err instanceof Error ? err.message : translatorFor(await localeForTruck(truck), 'errorsKitchen')('payment_not_reversed') }, { status: 500 })
      }
      await noteTillActor(supabase, { truckId: truck.id, fromSeq: tillFromSeq, orderKey, action: 'undo_mark_paid', role: tillRole })
      return NextResponse.json({ success: true })
    }

    if (action === 'set_auto_accept') {
      const { value } = body
      await supabase.from('trucks').update({ auto_accept: !!value }).eq('id', truck.id)
      return NextResponse.json({ success: true })
    }

    // ── set_online_payments_paused ── 🔴 TEMPORARY. DELETE THIS HANDLER WITH THE SWITCH ──────────────
    // Turns online card payments off (and back on) for THIS TRUCK, across every event. The rule itself
    // lives in lib/payments/online-payments-switch.ts — this handler writes the column and never decides.
    //
    // 🔴 TRUCK-WIDE, AND UNLIKE EVERY OTHER SETTING ON THE DASHBOARD SETTINGS TAB. The three paid-step
    // overrides and the buzzer prompt all write truck_events for the ACTIVE EVENT and expire by
    // themselves. This writes `trucks` and persists until an operator clears it. That is correct for a
    // payment incident — an outage does not end because the service did — and it is exactly why the
    // dashboard carries a persistent banner while it is set. Do NOT re-scope this to an event.
    //
    // ⚠️ THE TIMESTAMP IS SERVER-MINTED. The client sends a boolean intent and never a time it could
    // backdate — the same discipline capacity_ack_at uses on the walk-up insert.
    //
    // ⚠️ VALIDATED, NOT COERCED — `!!value` would silently read a typo'd string as `true` and pause a
    // truck's payments. Anything that is not a boolean is a 400, the same rule
    // set_show_paid_step_override follows. There is no `null` here: unlike a per-event override this
    // column has no third "inherit" state, so `false` IS the un-paused value.
    if (action === 'set_online_payments_paused') {
      const { value } = body
      if (typeof value !== 'boolean') {
        return NextResponse.json(await kErr('value_bool'), { status: 400 })
      }
      // ⚠️ select('*'), NOT a named list — the same rule set_show_paid_step_override follows: a named
      // select naming a column that does not exist fails the WHOLE statement with 42703 (§35), and '*'
      // cannot. 🔴 But unlike that handler the ROW IS NOT RETURNED: `trucks` carries tokens and pins,
      // which /api/dashboard strips through publicTruckFields before they reach a browser. Only the one
      // column is echoed back, which is all the client sets state from.
      // ⚠️ NO .single(): it throws PGRST116 on zero rows, turning a no-op into a 500.
      const { data: rows, error } = await supabase.from('trucks')
        .update({ online_payments_paused_at: value ? new Date().toISOString() : null })
        .eq('id', truck.id)
        .select('*')
      if (error) {
        console.error('[set_online_payments_paused] update failed:', error.message)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      // Row absent still means success — the UPDATE and its representation are ONE PostgREST statement,
      // so `error` unset means the write committed. The client falls back to its refetch.
      return NextResponse.json({
        success: true,
        online_payments_paused_at: rows?.[0]?.online_payments_paused_at ?? null,
      })
    }

    // ── set_print_trigger_mode ── WHEN a kitchen ticket prints. TRUCK-level, not device-level: it is a
    //    workflow policy ("we print when we accept" vs "ten minutes before"), and two devices holding
    //    DIFFERENT modes would print the same order twice at two different times, which reads as a
    //    malfunction rather than a duplicate. See 20260806_trucks_print_trigger_mode.sql.
    //    ⚠️ WHITELISTED, not passed through. The column has a CHECK constraint, so an unexpected value
    //    would 400 from Postgres; coercing to the safe default here keeps the failure quiet and correct,
    //    matching set_sound_config's sanitising idiom rather than trusting the client.
    if (action === 'set_print_trigger_mode') {
      const mode = body.value === 'on_confirmed' ? 'on_confirmed' : 'lead_time'
      const { error } = await supabase.from('trucks').update({ print_trigger_mode: mode }).eq('id', truck.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true, print_trigger_mode: mode })
    }

    // ⚠️ `set_notes_require_review` WAS REMOVED HERE. Holding a NOTED order for a human is
    // unconditional now (lib/orders/auto-accept), so there is nothing for an action to set. The COLUMN
    // is deliberately left in place and is now unread — retiring it is its own decision.
    // 🔴 THE VALUE IS WHITELISTED HERE, NOT COERCED. A BOOLEAN action could take `!!value`
    // because a boolean column cannot hold a wrong string; this is `text` with no CHECK constraint, so
    // an unexpected body would otherwise be stored verbatim and every reader would silently fall back
    // to 'tabs' — a setting that appears to save and does nothing. Anything that is not exactly
    // 'scroll' or 'tabs' is REJECTED rather than written.
    if (action === 'set_add_order_layout') {
      const { value } = body
      if (value !== 'tabs' && value !== 'scroll') {
        return NextResponse.json(await kErr('invalid_layout'), { status: 400 })
      }
      const { error } = await supabase.from('trucks').update({ add_order_layout: value }).eq('id', truck.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ success: true })
    }

    // ── set_sound_config ── per-truck SOUND POLICY (which alerts fire). Same trucks.sound_config column
    //    the Manage settings write → the two surfaces mirror automatically. Sanitised defensively: the
    //    'off' new_orders value stays VALID (spec'd + may be API/DB-set) even though the UI no longer offers it.
    if (action === 'set_sound_config') {
      const v = body.value ?? {}
      const no = ['needs_confirming', 'all', 'off'].includes(v.new_orders) ? v.new_orders : 'needs_confirming'
      const sound_config = { new_orders: no, order_due: !!v.order_due }
      const { error } = await supabase.from('trucks').update({ sound_config }).eq('id', truck.id)
      if (error) {
        console.error('[set_sound_config] write failed:', error.message)
        return NextResponse.json({ error: error.message }, { status: 500 })
      }
      return NextResponse.json({ success: true, sound_config })
    }

    // ── set_paused ── EVENT-scoped (truck_events), not truck/van ───────────────
    if (action === 'set_paused') {
      const { paused_until, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('eventid_required'), { status: 400 })
      const resuming = !paused_until // null/undefined ⇒ "Resume orders"
      // Resume = operator forcing orders back on for THIS event → clear both the manual pause and
      // any offline auto-pause on the event. (If still genuinely offline, the heartbeat-monitor
      // re-applies online_paused_until on its next run for the live event; the heartbeat clears it
      // while the device beats.) Pause sets only paused_until, leaving any offline pause untouched.
      const patch = resuming
        ? { paused_until: null, online_paused_until: null }
        : { paused_until }
      await supabase.from('truck_events').update(patch).eq('id', eventId).eq('truck_id', truck.id)
      return NextResponse.json({ success: true })
    }

    /* ══ ⛔ THREE DEAL ACTIONS DELETED HERE (5 October 2026) ═════════════════════════════════════════
     *     set_event_deal · reset_event_deals · get_event_deals
     *
     * They existed only for the deleted "This event" card's DEALS section, and that section was a
     * DUPLICATE: `origin/main` — the live site — lets an operator switch a deal on or off for one
     * event in **Manage › Schedule, on the event itself**, through `update_event_deal` in
     * app/api/manage/route.ts. That is still its only home and it is untouched.
     *
     * 🔴 SO THIS IS A DUPLICATE BEING REMOVED, NOT A CONTROL BEING TAKEN AWAY. The card's own comment
     * above `set_event_deal` admitted the write was "THE SAME UPSERT, column for column" as the Manage
     * one and only existed because /api/manage refuses token+PIN auth. With the card gone there is
     * nothing on the dashboard to serve.
     *
     * ⚠️ `event_deals` ROWS ALREADY WRITTEN BY THE CARD ARE LEFT EXACTLY AS THEY ARE, and they keep
     * working: the customer menu reads them, and Manage can still change or clear them. Nothing is
     * deleted and no migration is needed.
     * ⚠️ `reset_event_deals` WAS ALSO CALLED BY "Reset to <type>", which went with the card. The
     * remaining reset — "Clear my changes and use <type> exactly" inside the Change-event-type
     * confirm — clears the SERVICE columns and the event's typed prices, and deliberately does not
     * touch deals: a deal switched off for one event is a statement about what is on sale, not a
     * service setting the type has an opinion about. */

    // ── set_offline_protection ── EVENT-scoped offline_protection_override (truck_events) ──────────
    // SERVICE-ROLE write (the dashboard toggle used to write via the browser anon client, which RLS
    // silently no-op'd → the toggle never persisted). value: true (force on) / false (force off) /
    // null (reset to the van default). Disabling (false) ALSO clears any active offline auto-pause
    // (online_paused_until) for this event — "don't offline-pause this event" should take effect now,
    // not wait for the AND-gate with a leftover value. NEVER touches paused_until (a manual pause is
    // separate). Mirrors the set_paused clear, but offline-only.
    if (action === 'set_offline_protection') {
      const { value, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('eventid_required'), { status: 400 })
      if (value !== true && value !== false && value !== null) {
        return NextResponse.json(await kErr('value_bool_or_null'), { status: 400 })
      }
      const patch: Record<string, unknown> = { offline_protection_override: value }
      if (value === false) patch.online_paused_until = null // disabling clears the offline pause too
      // 🔴 AND IT CLEARS THE OTHER MODE'S MARKER TOO. `offline_no_autoaccept_until` is what makes new
      // orders arrive `pending`; turning the whole feature off must stop that as immediately as it stops
      // the pause, or an operator would switch off and still see nothing auto-confirm.
      if (value === false) patch.offline_no_autoaccept_until = null
      // The MODE, optional and independent: `mode` may arrive with or without a `value`, and an absent or
      // unrecognised mode leaves the column untouched (null = inherit the van, exactly like `value`).
      const { mode } = body as { mode?: unknown }
      if (mode === 'pause' || mode === 'no_auto_accept' || mode === null) patch.offline_protection_mode_override = mode
      // The auto-reject delay's EVENT override, on the same optional-and-independent rule as the mode:
      // absent leaves the column untouched, null clears it back to inheriting the van, and a number is
      // range-checked to the same 5-30 the DB CHECK enforces.
      // 🔴 `autoRejectMins === null` IS A WRITE, NOT AN ABSENCE. That is how an operator turns it off for
      // one event without changing the van default.
      const { autoRejectMins } = body as { autoRejectMins?: unknown }
      if (autoRejectMins === null) patch.offline_auto_reject_mins_override = null
      else if (typeof autoRejectMins === 'number' && Number.isInteger(autoRejectMins)
               && autoRejectMins >= 5 && autoRejectMins <= 30) {
        patch.offline_auto_reject_mins_override = autoRejectMins
      }
      const { error } = await supabase.from('truck_events').update(patch).eq('id', eventId).eq('truck_id', truck.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true })
    }

    // ── set_collection_intervals_override ── EVENT-scoped, BOTH columns in ONE statement ───────────
    // 🔴 THE PAIR IS WRITTEN TOGETHER, ALWAYS. The customer column is the switch: an event HAS an
    // override iff it is non-null. Writing one without the other would leave a row whose operator value
    // has no customer grid to sit beside — see the migration header. One UPDATE, both columns, every time.
    //
    // 🔴 UNTICKING WRITES NULL, NOT THE OLD NUMBER. "Use different times for orders I add" unticked means
    // "same as customers for THIS event". If this wrote back the previous operator value instead, an
    // operator who tried 10 and then unticked would silently keep the 10 — the box would say the
    // operator follows customers while the grid disagreed.
    //
    // 🔴 BOTH NULL CLEARS THE EVENT ENTIRELY ("Use my usual setting") and the event follows its van again.
    // That is the only route back from an override; without it a hand-matched value silently stops
    // tracking the van. See app/dashboard/[token]/page.tsx's note above USUAL_SETTING_TOAST.
    //
    // ⚠️ VALIDATED, NOT COERCED, and `undefined` is REJECTED — the same discipline
    // set_show_paid_step_override uses. An omitted field is a client bug, and silently clearing an
    // override on one would be the quiet kind of wrong.
    if (action === 'set_collection_intervals_override') {
      const { customer, operator, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('missing_event_id'), { status: 400 })
      if (customer !== null && !isIntervalChoice(customer)) {
        return NextResponse.json(await kErr('intervals_choices', { choices: INTERVAL_CHOICES.join(', ') }), { status: 400 })
      }
      if (operator !== null && !isIntervalChoice(operator)) {
        return NextResponse.json(await kErr('intervals_choices', { choices: INTERVAL_CHOICES.join(', ') }), { status: 400 })
      }
      // 🔴 E2's INVALID SHAPE. An operator value with no customer value has no defensible meaning —
      // there is no answer to "which customer grid does this event use" — so it is refused rather than
      // stored and ignored later.
      if (customer === null && operator !== null) {
        return NextResponse.json(await kErr('intervals_customer_first'), { status: 400 })
      }
      // ⚠️ select('*'), NOT a named list — the same rule set_show_paid_step_override follows: a named
      // select naming a column that does not exist fails the WHOLE statement with 42703.
      const { data: rows, error } = await supabase.from('truck_events')
        .update({ collection_interval_mins_override: customer, operator_collection_interval_mins_override: operator })
        .eq('id', eventId).eq('truck_id', truck.id)
        .select('*')
      if (error) {
        const code = (error as { code?: string }).code
        if (code === 'PGRST204') console.warn(`[slot-interval] event ${eventId}: override save rejected — columns not in PostgREST's schema cache (PGRST204); reload the schema`)
        else if (code === '42703') console.warn(`[slot-interval] event ${eventId}: override save rejected — columns absent (42703); migration not applied`)
        else console.warn(`[slot-interval] event ${eventId}: override save failed (${code ?? 'no code'}): ${error.message}`)
        return NextResponse.json(await kErr('intervals_save_failed'), { status: 500 })
      }
      return NextResponse.json({ success: true, event: rows?.[0] ?? null })
    }

    // ── set_order_ready_override ── EVENT-scoped order_ready_override (truck_events) ────────────────
    // Per-event order-ready on/off. value: true (on) / false (off). The dashboard toggle only ever sends
    // true/false (master-switch model — every event has a concrete value); null is still accepted as a
    // legacy/no-op input. Governs ONLY the orders-screen Ready button (model A — the ready email is never
    // gated). effectiveOrderReady resolves from this in /api/dashboard, so a refetch picks up the new value.
    if (action === 'set_order_ready_override') {
      const { value, eventId } = body
      if (!eventId) return NextResponse.json(await kErr('eventid_required'), { status: 400 })
      if (value !== true && value !== false && value !== null) {
        return NextResponse.json(await kErr('value_bool_or_null'), { status: 400 })
      }
      /* 🔴 `order_ready_source: 'truck'` IS WHAT MAKES THIS A HAND CHANGE. This is the only writer
       * that records a per-event CHOICE for the mark-ready step, and it is why a type cannot overrule
       * what the truck set here — decision 2. Every other writer records 'seed'. */
      const { error } = await supabase.from('truck_events').update({ order_ready_override: value, order_ready_source: 'truck' }).eq('id', eventId).eq('truck_id', truck.id)
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ success: true })
    }

    // ── set_extra_wait ── EVENT-scoped (truck_events), not trucks ──────────────
    if (action === 'set_extra_wait') {
      const { eventId } = body
      if (!eventId) return NextResponse.json(await kErr('eventid_required'), { status: 400 })
      const mins = parseInt(body.minutes) || 0
      await supabase.from('truck_events').update({
        extra_wait_mins: mins,
        extra_wait_started_at: mins > 0 ? new Date().toISOString() : null,
      }).eq('id', eventId).eq('truck_id', truck.id)
      return NextResponse.json({ success: true })
    }

    // ── SAVE PREP CONFIGS ─────────────────────────────────────────────────────
    if (action === 'save_prep_configs') {
      const configs: Record<string, { secs: number; batch: number }> = body.configs || {}
      const { data: cats } = await supabase
        .from('menu_categories')
        .select('id, name')
        .eq('truck_id', truck.id)
      for (const cat of (cats || [])) {
        const cfg = configs[cat.name.toLowerCase()]
        if (!cfg) continue
        // 🔴 capacity-one-source-1: through the ONE writer (first van + followers + menu_categories mirror).
        await writeCategoryCapacityForTruck(supabase, truck.id, cat.id, { prep_secs: cfg.secs, batch_size: cfg.batch })
      }
      return NextResponse.json({ success: true })
    }

    // ── UPDATE CATEGORY ───────────────────────────────────────────────────────
    if (action === 'update_category') {
      const { categoryId, name, prep_secs, batch_size, allow_notes, counts_toward_capacity } = body
      if (!categoryId) return NextResponse.json(await kErr('category_id_required'), { status: 400 })
      // 🔴 capacity-one-source-1: only the menu fields here; prep / items per batch / counts go through
      // the ONE writer (lib/category-capacity-write.ts), never straight into menu_categories.
      await supabase.from('menu_categories')
        .update({ name, allow_notes })
        .eq('id', categoryId)
        .eq('truck_id', truck.id)
      const cap = capacityPatchOf({ prep_secs, batch_size, counts_toward_capacity })
      if (Object.keys(cap).length) await writeCategoryCapacityForTruck(supabase, truck.id, categoryId, cap)
      return NextResponse.json({ success: true })
    }

    // ── GET EVENTS ────────────────────────────────────────────────────────────
    if (action === 'get_events') {
      const tz = await truckTimeZone(truck)
      const today = getLocalDateInTz(tz)
      // 🔴 UPCOMING (lib/event-window.ts): read from YESTERDAY and keep a row that is today or later, or an overnight
      // event from yesterday still running — so it stays selectable past midnight until it ends. The 20-row LIMIT is
      // applied AFTER that filter; for events that do not cross midnight the list is exactly the old one.
      const { data: events } = await supabase
        .from('truck_events')
        .select('id, event_date, start_time, end_time, venue_name')
        .eq('truck_id', truck.id)
        .neq('status', 'cancelled')
        .gte('event_date', upcomingQueryFloor(tz))
        .order('event_date', { ascending: true })
        .order('start_time', { ascending: true })
      const nowM = getNowMinsInTz(tz)
      return NextResponse.json({ success: true, events: (events || []).filter(e => isUpcomingOrRunning(e, today, nowM)).slice(0, 20) })
    }

    return NextResponse.json(await kErr('unknown_action'), { status: 400 })

  } catch (err: any) {
    console.error('Dashboard action error:', err)
    // till-pack-2: the till guard refusing a write (till-pack-3's enforce mode) is a 409 with one short message, never a 500.
    if (isTillGuardError(err)) return NextResponse.json(kitchenErrorBody(DEFAULT_LOCALE, 'sale_closed'), { status: 409 })
    return NextResponse.json(kitchenErrorBody(DEFAULT_LOCALE, 'something_went_wrong'), { status: 500 })
  }
}