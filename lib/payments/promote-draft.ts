// lib/payments/promote-draft.ts
// 🔴 THE ONLY PLACE AN ORDER IS CREATED FROM A DRAFT. One function, two callers:
//   • app/api/webhooks/stripe        — the AUTHORITATIVE trigger. Fires whether or not the customer
//                                      ever comes back to the site.
//   • app/api/payments/return        — the OPTIMISATION. Fires while the customer is watching, so the
//                                      order exists by the time the confirmation renders.
// Whichever arrives first wins. The loser learns it lost and does nothing, without erroring.
//
// ── WHAT PROMOTION IS ───────────────────────────────────────────────────────────────────────────────
// A draft is a wish; an authorisation is a commitment. Promotion is the moment the commitment turns into
// an order, and it is the FIRST moment this system reserves anything: until it runs, no capacity is
// booked, no stock is counted, no display number is consumed and no email has been sent.
//
// ── 🔴 AND IT IS A CONFIRMATION SITE. CAPTURE HAPPENS HERE (step 8a). ───────────────────────────────
// This function decides auto-accept for every card order and writes 'confirmed' itself. app/api/orders/
// submit does the same for PAY-AT-HATCH orders and captures there — but a card order returns from that
// route 248 lines before its capture call, so that site can never see one. For four days that meant
// every auto-accepted card order was confirmed and never captured, and the money sat held until Stripe
// expired it. If you ever move the auto-accept decision out of this file, THE CAPTURE MOVES WITH IT.
//
// ── 🔴 THE FOUR BINDING PHASES RUN AGAIN, INSIDE THE LOCK, AND THAT IS THE POINT ────────────────────
// They ran once before the draft was written, advisory, to avoid taking money for an order that was
// obviously impossible. That answer is stale by the time the customer has typed their card number:
// other people have been ordering. So closed-category, stock, option-ceiling and the slot fit all run
// AGAIN here, under the per-event lock, exactly as app/api/orders/submit runs them — because a check
// that is not held under the lock through to the insert is a check two concurrent orders can both pass.
//
// ── 🔴 AND IF THEY FAIL, SOMEONE HAS PAID FOR SOMETHING WE CANNOT SERVE ─────────────────────────────
// That is the case this whole design exists to handle honestly. No order is created, the authorisation
// is CANCELLED immediately (a hold released, never a charge refunded), the draft records why, and the
// customer — if one is present — is told plainly that no money was taken. See the caller in
// app/api/payments/return for the exact words they read.
//
// ── WHY NOT place_order_atomic ──────────────────────────────────────────────────────────────────────
// 🔴 IT CANNOT WRITE THE DRAFT'S order_key. Its INSERT column list is fixed SQL that does not include
// order_key, so the row takes the `gen_random_uuid()` column default — and the whole correlation chain
// (Stripe metadata → webhook → ledger) depends on the order carrying the key the draft minted. Changing
// that function is out of scope by instruction, and duplicating ~90 lines of money-path SQL into a
// near-identical second RPC is exactly the transcription risk its own migration header warns about.
// ⚠️ SO PROMOTION USES THE WALK-UP PATH'S SHAPE INSTEAD, which already supplies an order_key on INSERT
// and is shipped, load-bearing code: nextOrderId() under the lock → INSERT with the supplied key →
// rebuildProductionSlotUsage(). Both writes happen under the SAME event lock, so the oversell guarantee
// is unchanged: nothing is inserted without the lock and without passing the stock check.
// 🔴 THE COST, STATED: the order INSERT and the capacity write are two statements, not one transaction.
// A failure between them leaves a real order whose capacity row is stale — which is EXACTLY the walk-up
// path's existing behaviour, documented there as "reported, NOT rolled back", and self-heals on the next
// rebuild. Losing the order would be far worse than a stale board.
import { finaliseRedemption } from '@/lib/loyalty/checkout'   // loyalty-2
import type { SupabaseClient } from '@supabase/supabase-js'
import { claimOrderDraft, erasePii, markPromotionFailed, markAuthorizationCancelled, type OrderDraftRow } from '@/lib/payments/order-drafts'
import { cancelAuthorization, stripeAccountForTruck } from '@/lib/payments/authorize'
import { captureOnConfirmation, type CaptureResult } from '@/lib/payments/capture'
import { resolveEmailPaymentState } from '@/lib/payments/email-payment-state'
import { acquireEventLock, releaseEventLock, checkStockShortfall, checkClosedCategories } from '@/lib/stock-guard'
import { checkOptionCeilingShortfall, findSoldOutOption } from '@/lib/option-stock'
import { buildItemCatMap, normaliseOrderLines, rebuildProductionSlotUsage } from '@/lib/slot-bookings'
import { buildCatConfigs } from '@/lib/prep-utils'
import { eventKitchenCapacity, placeOrderInSlotLocked } from '@/lib/orders/place-in-slot'
import { resolveIntervalsFor } from '@/lib/slot-interval'
// 🔴 THE ONE AUTO-ACCEPT DECISION, SHARED WITH app/api/orders/submit. This file used to compute its own
// and the two drifted — see that module's header for what it cost.
import { decideAutoAccept } from '@/lib/orders/auto-accept'
import { truckPlanSwitch } from '@/lib/plans'
import { readPlanCatalog } from '@/lib/plans-server'
import type { PreorderConfig } from '@/lib/preorder'
import { nextOrderId } from '@/lib/order-utils'
import { enforceStockLimits } from '@/lib/stock-availability'
import { formatConfirmationEmail, formatNewOrderEmail, sendConfirmationEmail } from '@/lib/email'
import { moneyFormatForOrder } from '@/lib/money-server'
import { truckTimeZone, truckTimeSettings } from '@/lib/truck-time'
import { getLocalDateInTz } from '@/lib/time-utils'
import { isDemoIdentifier } from '@/lib/demo'
import { toMinor } from '@/lib/order-repricing'
import { chargeColumnsOf } from '@/lib/order-charges'
import { chargeSourceOf } from '@/lib/order-charge-lines'
// 🔴 THE SOLD-OUT SENTENCE LIVES IN ONE PLACE. Three runtimes render it — here, the return route when the
// OTHER trigger refused and only the machine reason survived, and the order page for a pay-at-hatch
// refusal that has no server sentence at all. See lib/payments/sold-out-copy.
import { soldOutRefusal } from '@/lib/payments/sold-out-copy'
import { translatorFor } from '@/lib/i18n/translator'
import { localeForTruck } from '@/lib/i18n/server-locale'
import type { CustomerErrorCode, CustomerErrorParams } from '@/lib/i18n/customer-errors'
import { writeCookingReservation, writeReservationRecord } from '@/lib/orders/cooking-reservation'
import { resolveBatchReservations } from '@/lib/features'
import type { StoredCookingReservation } from '@/lib/slot-bookings'
import '@/lib/i18n/catalog/errorsCustomer'
import { readEventRegion } from '@/lib/event-region-read'
import { addressFormatForTruck } from '@/lib/country-settings'   // address-formats-1
import { logOrderEvent } from '@/lib/audit/order-audit'   // france-records-1
import { receiptForOrderKey } from '@/lib/receipt-server'   // france-receipts-1
// delivery-1
import { eventWindowCounts } from '@/lib/delivery/server'
import { deliveryOneLineFor } from '@/lib/delivery/address'   // delivery-2: the address in the truck's country format
import { deliveryTimeFor, addressOf, addressOneLine, deliverySettingsOf, windowHasRoom, lastReadyMins, hhmmToMins, minsToHhmm, windowStartMins } from '@/lib/delivery/rules'
import { eventTimeMins, eventEndMins } from '@/lib/event-window'
import { deliveryDueAt } from '@/lib/delivery/due'
import { withSplitNotes } from '@/lib/line-notes'   // france-notes-1

/** What a refusal tells the customer: the sentence, in the truck's language, and the code and values it was
 *  made from — which /api/payments/return carries to the page (?payment_failed=, and its JSON reply) so the
 *  page renders the words from its own message file (Language Phase 1a; messages/en-GB.json `errorsCustomer`). */
type CustomerRefusal = { customerMessage: string; customerCode: CustomerErrorCode; customerParams: CustomerErrorParams }
function refusalFor(locale: string | null | undefined, code: CustomerErrorCode, params: CustomerErrorParams = {}): CustomerRefusal {
  const t = translatorFor(locale, 'errorsCustomer') as unknown as (c: CustomerErrorCode, p: CustomerErrorParams) => string
  return { customerMessage: t(code, params), customerCode: code, customerParams: params }
}
/** The sold-out sentence for the names the guard refused on — or, with no name to give, the one refusal we
 *  cannot name a cause for (`order_not_placed`; it was GENERIC_REFUSAL here). Every other branch says what happened. */
function soldOutRefusalFor(locale: string | null | undefined, names: string[]): CustomerRefusal {
  const r = soldOutRefusal(names, 'paying', locale)
  return r ? refusalFor(locale, r.code, r.params) : refusalFor(locale, 'order_not_placed')
}

export type PromoteResult =
  /** An order now exists for this draft — created by this call. */
  | { status: 'promoted'; orderKey: string; orderId: string; truckSlug: string | null; confirmedSlot: string | null }
  /** Someone else got there first, or there is no such draft. NOT an error. */
  | { status: 'already'; orderKey: string }
  /** The re-check refused. The authorisation has been cancelled; no order and no money. */
  | ({ status: 'refused'; orderKey: string; reason: string; cancelled: boolean } & CustomerRefusal)
  /** We could not complete promotion for a reason that is OURS, not the customer's. Retryable. */
  | { status: 'error'; orderKey: string; detail: string }

/**
 * 🔴 CANCEL THE HOLD, THEN RECORD IT. In that order, always.
 * Marking first and failing to cancel would leave money held with a row claiming it was released — and
 * the sweep, which looks for uncancelled authorisations, would never look at it again.
 */
// 🔴 EXPORTED FOR lib/payments/release-hold, AND FOR THAT REASON ONLY. A cancelled order's hold is the
// same act as a refused promotion's: cancel at Stripe, then stamp the draft, in that order. Writing a
// second one would be a second place for the ordering above to be got wrong.
// ⚠️ VISIBILITY ONLY. Not one character of the body changed.
export async function releaseHold(
  supabase: SupabaseClient,
  draft: Pick<OrderDraftRow, 'order_key' | 'truck_id' | 'payment_intent_id'>,
): Promise<boolean> {
  if (!draft.payment_intent_id) return true   // nothing was ever authorised
  const account = await stripeAccountForTruck(supabase, draft.truck_id)
  if (!account) {
    console.error(
      `[promote] 🔴 CANNOT CANCEL pi=${draft.payment_intent_id} for draft=${draft.order_key} — no Stripe ` +
      `account for truck ${draft.truck_id}. A hold may remain on a customer's card. Reconcile by hand.`,
    )
    return false
  }
  const res = await cancelAuthorization({ paymentIntentId: draft.payment_intent_id, stripeAccountId: account })
  if (!res.ok) {
    console.error(
      `[promote] 🔴 CANCEL FAILED pi=${draft.payment_intent_id} draft=${draft.order_key}: ${res.detail}. ` +
      `The hold may still be on the customer's card — the sweep will retry.`,
    )
    return false
  }
  await markAuthorizationCancelled(supabase, draft.order_key)
  console.log(`[promote] hold released pi=${draft.payment_intent_id} draft=${draft.order_key} (${res.detail ?? 'cancelled'})`)
  return true
}

/**
 * Turn an authorised draft into an order.
 *
 * @param trigger which caller this is — logged, so "did the webhook or the redirect win" is answerable
 *                from the logs rather than by inference.
 */
export async function promoteDraft(
  supabase: SupabaseClient,
  orderKey: string,
  trigger: 'webhook' | 'redirect',
): Promise<PromoteResult> {
  // ── 1. CLAIM. The constraint that makes double-promotion impossible. ───────────────────────────
  // A conditional UPDATE guarded on `promoted_at is null`. Two concurrent claims serialise on the row
  // lock: the winner gets the row, the loser gets null and NO error. Nothing below this line runs twice
  // for one draft.
  // ⚠️ THE RETURNED ROW CARRIES THE CUSTOMER'S DETAILS, and it only does so because claimOrderDraft
  // reads before it claims — see the defect note there. The erasure happens at step 7b, after the order
  // exists, not here.
  const draft = await claimOrderDraft(supabase, orderKey)
  if (!draft) {
    console.log(`[promote:${trigger}] draft=${orderKey} not claimed — already promoted, or no such draft`)
    return { status: 'already', orderKey }
  }

  // ⚠️ FROM HERE THE DRAFT IS CLAIMED AND CANNOT BE CLAIMED AGAIN. Every exit below must either create
  // the order or release the hold — a claimed draft that does neither is money held against nothing.
  try {
    const { data: truck } = await supabase.from('trucks').select('*').eq('id', draft.truck_id).single()
    if (!truck) {
      await markPromotionFailed(supabase, orderKey, 'truck_missing')
      const cancelled = await releaseHold(supabase, draft)
      return { status: 'refused', orderKey, reason: 'truck_missing', cancelled,
               ...refusalFor(null, 'truck_not_taking_orders') }
    }
    const locale = await localeForTruck(truck)
    // delivery-1: a delivery draft — its half-hour limit is the truck's NOW (a setting changed while paying applies).
    const isDelivery = draft.order_type === 'delivery'
    const deliveryMax = deliverySettingsOf(truck).maxPer30

    // 🔴 THE TRUCK'S CLOCK (Phase 2B) — its zone decides "today" here and in placement / auto-accept below.
    const truckTz = await truckTimeZone(truck)
    const eventDate = draft.event_date ?? getLocalDateInTz(truckTz)
    const items = draft.items as unknown[]
    const deals = (draft.deals ?? null) as unknown[] | null
    const orderLines = normaliseOrderLines(items as never, deals as never)

    const [itemCatMap, catConfigs] = await Promise.all([
      buildItemCatMap(supabase, draft.truck_id),
      buildCatConfigs(supabase, draft.truck_id),
    ])

    // Per-item auto-accept + the event row, read exactly as app/api/orders/submit reads them.
    const { data: menuItems } = await supabase
      .from('menu_items_db')
      // ⚠️ `preorder_enabled` IS THE ONE COLUMN ADDED HERE, and only because the shared decision's
      // force-pending term reads it. A NAMED select, so it must exist before this deploys — it does:
      // the customer submit path has named it since June.
      .select('name, auto_accept, preorder_enabled')
      .eq('truck_id', draft.truck_id)
    const autoAcceptByName: Record<string, boolean> = {}
    ;(menuItems || []).forEach(m => { autoAcceptByName[m.name] = m.auto_accept !== false })

    let eventRow: { id: string; start_time: string | null; end_time: string | null; venue_name: string | null
                    town: string | null; postcode: string | null; van_id: string | null
                    offline_no_autoaccept_until: string | null } | null = null
    if (draft.event_id) {
      const { data } = await supabase
        .from('truck_events')
        // ⚠️ `offline_no_autoaccept_until` IS THE ONE COLUMN ADDED HERE. Without it the offline term
        // could not enter this function at all — the marker was not merely unused, it was never fetched.
        // 🔴 A NAMED SELECT, SO THE MIGRATION MUST LAND FIRST: PostgREST answers 42703 for a column that
        // does not exist and fails the whole statement, which here would fail the promotion of a card
        // order whose money is already authorised. 20260818_offline_protection_mode.sql is applied.
        .select('id, start_time, end_time, venue_name, town, postcode, van_id, offline_no_autoaccept_until')
        .eq('id', draft.event_id)
        .eq('truck_id', draft.truck_id)
        .neq('status', 'cancelled')
        .maybeSingle()
      eventRow = data
    }

    // ── 2. THE OPTION SOLD-OUT BACKSTOP, pre-lock, as submit runs it. ──────────────────────────
    const soldOutOption = await findSoldOutOption(supabase, draft.truck_id, items as never, deals as never, draft.event_id)
    if (soldOutOption) {
      await markPromotionFailed(supabase, orderKey, `option_sold_out: ${soldOutOption}`)
      const cancelled = await releaseHold(supabase, draft)
      return { status: 'refused', orderKey, reason: `option_sold_out: ${soldOutOption}`, cancelled,
               ...soldOutRefusalFor(locale, [soldOutOption]) }
    }

    // ── 3. THE LOCK. Everything binding happens inside it. ─────────────────────────────────────
    // P3: the switch from the truck row read above (select('*')); the record the walk admitted.
    const batchReservationsOn = resolveBatchReservations(truck)
    let claimReservation: StoredCookingReservation | null = null
    const lock = await acquireEventLock(draft.truck_id, eventDate)
    if (!lock.ok) {
      // 🔴 NOT A REFUSAL — OURS, AND RETRYABLE. Contention is not the customer's fault and their money is
      // still legitimately held. The draft is left CLAIMED, which means the other trigger will not retry
      // it either, so this returns `error` and the caller decides. The sweep is the final backstop: if
      // nothing ever promotes it, the hold is cancelled when it expires.
      console.warn(`[promote:${trigger}] lock not acquired for ${draft.truck_id}/${eventDate} — draft=${orderKey} left claimed`)
      return { status: 'error', orderKey, detail: 'lock contention' }
    }

    let orderId = ''
    let confirmedSlot: string | null = draft.requested_slot
    let slotChanged = false
    let autoAccepted = false

    try {
      if (eventRow?.id) {
        const closed = await checkClosedCategories(draft.truck_id, eventRow.id, orderLines, itemCatMap)
        if (closed) {
          await markPromotionFailed(supabase, orderKey, `category_closed: ${closed.join(', ')}`)
          const cancelled = await releaseHold(supabase, draft)
          return { status: 'refused', orderKey, reason: `category_closed: ${closed[0]}`, cancelled,
                   ...refusalFor(locale, 'category_closed_paying', { category: closed[0] }) }
        }
        const shortfall = await checkStockShortfall(draft.truck_id, eventRow.id, eventDate, orderLines, itemCatMap)
        if (shortfall) {
          const names = shortfall.map(s => s.name).join(', ')
          await markPromotionFailed(supabase, orderKey, `stock: ${names}`)
          const cancelled = await releaseHold(supabase, draft)
          // 🔴 EVERY NAME, NOT THE FIRST. The guard can refuse on several lines at once, the page removes
          // all of them, and a sentence that admits to one is a sentence the basket then contradicts.
          return { status: 'refused', orderKey, reason: `stock: ${names}`, cancelled,
                   ...soldOutRefusalFor(locale, shortfall.map(s => s.name)) }
        }
        const optShort = await checkOptionCeilingShortfall(supabase, draft.truck_id, eventRow.id, items as never, deals as never)
        if (optShort && optShort.length) {
          await markPromotionFailed(supabase, orderKey, `option_ceiling: ${optShort[0].name}`)
          const cancelled = await releaseHold(supabase, draft)
          return { status: 'refused', orderKey, reason: `option_ceiling: ${optShort[0].name}`, cancelled,
                   ...soldOutRefusalFor(locale, optShort.map(o => o.name)) }
        }
      }

      // ── 4. SLOT. The SAME engine the pay-at-hatch path uses (lib/orders/place-in-slot), so a card
      //      customer and a cash customer with the same basket are placed identically.
      //      ⚠️ A FULL EVENT IS NOT A REFUSAL. booked=false means pending+unbooked, exactly as it does on
      //      the pay-at-hatch path — the customer is never rejected for capacity, only for stock.
      let finalSlot: string | null = draft.requested_slot
      let booked = false
      if (draft.event_date) {
        const { kitchenCapacity, capacityWindowMins, vanId } = await eventKitchenCapacity(draft.truck_id, draft.event_date, eventRow?.id ?? null)
        // Same van, same rule as the pay-at-hatch path — a card order must be placed on the identical grid.
        // Same three-layer rule as the pay-at-hatch path — a card order is placed on the identical grid.
        const vanIv = await resolveIntervalsFor(supabase, vanId, eventRow?.id ?? null)
        const customerIntervalMins = (vanId || vanIv.fromEvent) ? vanIv.customer : (truck.collection_interval_mins ?? 0)
        const place = (requested: string | null) => placeOrderInSlotLocked(
          draft.truck_id, draft.event_date as string, eventRow?.id ?? null, requested, orderLines,
          itemCatMap, catConfigs,
          eventRow?.start_time ?? null, eventRow?.end_time ?? null,
          customerIntervalMins,
          truck.slot_duration_mins ?? customerIntervalMins,
          kitchenCapacity, capacityWindowMins,
          undefined,
          batchReservationsOn,
          truckTz,
        )
        let claim = await place(draft.requested_slot)
        // ── delivery-1: THE HALF-HOUR LIMIT, CHECKED AND RESERVED HERE, UNDER THE EVENT LOCK ──────────────────────────────
        // Every delivery order (online promotion, phone, edits) is counted and written under this same per-event lock, so two
        // customers can never both take the last place in a half-hour. ASAP walks forward to the first half-hour with room;
        // a time the customer CHOSE whose half-hour filled while they paid is refused and the hold released (no money taken).
        if (isDelivery && claim.booked && claim.finalSlot) {
          const dmins = Number(draft.delivery_mins ?? 0)
          const limits = { mins: dmins, maxPer30: deliveryMax }
          const counts = await eventWindowCounts(supabase, eventRow?.id ?? null)
          const last = lastReadyMins(eventEndMins(eventRow?.start_time, eventRow?.end_time), dmins)
          const tooLate = (slot: string) => { const m = eventTimeMins(eventRow?.start_time, eventRow?.end_time, slot); return last != null && m != null && m > last }
          let guard = 0
          while (claim.booked && claim.finalSlot && !draft.requested_slot && !windowHasRoom(claim.finalSlot, limits, counts) && !tooLate(claim.finalSlot) && guard++ < 48) {
            const r = hhmmToMins(claim.finalSlot) as number
            claim = await place(minsToHhmm(windowStartMins(r + dmins) + 30 - dmins))
          }
          if (!claim.booked || !claim.finalSlot || !windowHasRoom(claim.finalSlot, limits, counts) || tooLate(claim.finalSlot)) {
            await markPromotionFailed(supabase, orderKey, 'delivery_window_full')
            const cancelled = await releaseHold(supabase, draft)
            return { status: 'refused', orderKey, reason: 'delivery_window_full', cancelled, ...refusalFor(locale, 'delivery_window_full') }
          }
        }
        claimReservation = claim.reservation ?? null
        if (claim.booked && claim.finalSlot) {
          booked = true
          finalSlot = claim.finalSlot
          confirmedSlot = claim.finalSlot
          slotChanged = !!draft.requested_slot && claim.finalSlot !== draft.requested_slot
          // 🔴 THIS FLAG IS THE CONFIRMATION, AND CAPTURE NOW FOLLOWS IT — see step 8a, after the lock.
          // The comment that stood here said "capture does not follow it here, in a later phase.
          // Nothing in this file captures anything". That later phase arrived and hooked the OTHER
          // auto-accept (place_order_atomic, on the pay-at-hatch path), not this one, so every
          // auto-accepted card order was confirmed and never captured. Do not restore that sentence.
          // ⚠️ AN ORDER THAT STAYS PENDING IS STILL PENDING AND UNCAPTURED, exactly as before. Its hold
          // is correct and stays held until a human confirms it.
          // ── 🔴 THE SHARED DECISION. THIS PATH USED TO COMPUTE ITS OWN AND IT WAS TWO TERMS SHORT. ──
          // It had `truck.auto_accept`, the per-item flag and the notes rule — but not the pre-order
          // force-pending term (which predated this file by seven weeks) and not the offline marker
          // (which postdated it by six days, and whose column this select did not even fetch). A card
          // order therefore auto-confirmed, AND CAPTURED at 8a, where the identical pay-at-hatch order
          // waited for a human. Both terms now arrive with everything else, from one place.
          // ⚠️ THE REFUSALS ABOVE ARE NOT PART OF THIS AND HAVE NOT MOVED. Sold-out, closed-category and
          // option-ceiling answer "may this order exist at all" and release the hold; this answers
          // "should a human look at it first". Different questions, deliberately still separate.
          const preorderByName: Record<string, PreorderConfig> = {}
          ;(menuItems || []).forEach(m => {
            preorderByName[m.name] = {
              enabled: (m as { preorder_enabled?: boolean | null }).preorder_enabled ?? null,
              deadlineType: (truck as any).preorder_deadline_type,
              deadlineValue: (truck as any).preorder_deadline_value,
              pastAction: (truck as any).preorder_past_action,
            }
          })
          let eventStartMins: number | null = null
          if (eventRow?.start_time) {
            const [sh, sm] = String(eventRow.start_time).split(':').map(Number)
            eventStartMins = (sh || 0) * 60 + (sm || 0)
          }
          autoAccepted = decideAutoAccept({
            truck: truck as never,
            orderLines,
            autoAcceptByName,
            preorderByName,
            eventDate,
            eventStartMins,
            offlineNoAutoAcceptUntil: eventRow?.offline_no_autoaccept_until ?? null,
            notes: draft.notes,
            items,
            deals,
            timeZone: truckTz,
            // Stage A2: the truck's EFFECTIVE plan's switches, read through the client this path runs on.
            planAllows: truckPlanSwitch(truck, await readPlanCatalog(supabase)),
          })
        }
      }

      // ── 5. THE DISPLAY NUMBER, under the lock, from the same counter every other order uses. ────
      try {
        orderId = await nextOrderId(eventRow?.id ?? null, draft.truck_id)
      } catch (err) {
        console.error(`[promote:${trigger}] order counter failed for draft=${orderKey}:`, err instanceof Error ? err.message : err)
        return { status: 'error', orderKey, detail: 'order counter failed' }
      }

      // ── 6. THE INSERT, CARRYING THE DRAFT'S OWN order_key. ─────────────────────────────────────
      // 🔴 THIS IS WHY THE KEY WAS MINTED EARLY. Stripe already holds it in metadata; the ledger will key
      // its idempotency off the PaymentIntent; the confirmation URL already points at it. Supplying it
      // here is the same thing the offline walk-up path does every day.
      // ⚠️ payment_status stays 'unpaid' AND IS NEVER WRITTEN AGAIN BY THIS FILE, EVEN THOUGH STEP 8a
      // MAY CAPTURE SECONDS LATER. That column is not what makes an order paid — the LEDGER is, through
      // getOrderBalance, and captureOnConfirmation writes the ledger row. Setting this to 'paid' here
      // would be a second, divergent answer to a question that already has one.
      // france-notes-1: the draft's lines come merged (getOrderDraft); their notes go to line_notes, not into items / deals.
      const { data: inserted, error: insertErr } = await supabase
        .from('orders')
        .insert(withSplitNotes({
          order_key:      draft.order_key,
          id:             orderId,
          truck_id:       draft.truck_id,
          customer_name:  draft.customer_name,
          customer_email: draft.customer_email,
          customer_phone: draft.customer_phone,
          order_type:     draft.order_type ?? 'collection',
          table_ref:      draft.table_ref,
          slot:           finalSlot,
          requested_slot: draft.requested_slot,
          asap_estimate:  draft.asap_estimate,
          event_date:     eventDate,
          event_id:       eventRow?.id ?? null,
          van_id:         eventRow?.van_id ?? draft.van_id ?? null,
          items:          draft.items,
          deals:          draft.deals,
          extras:         draft.extras,
          bundle:         draft.bundle,
          discount_code:  draft.discount_code,
          subtotal:       draft.subtotal,
          discount_amt:   draft.discount_amt,
          total:          draft.total,
          total_minor:    draft.total_minor ?? toMinor(draft.total, draft.currency),
          // 🔴 THE DRAFT'S CURRENCY — the one the hold was authorised in. orders_fill_currency_country
          // (20261010_07) would otherwise copy the truck's, which is the same today; naming it here makes
          // the order record what the customer was actually charged in. `country` is left to the trigger.
          currency:       draft.currency,
          notes:          draft.notes,
          // delivery-1: the address and the server's area check, from the draft; the promised arrival from the PLACED slot
          // (stored, never recomputed). delivery_fee_minor arrives with the charges below.
          ...(isDelivery ? {
            delivery_address: draft.delivery_address ?? null, delivery_note: draft.delivery_note ?? null,
            delivery_lat: draft.delivery_lat ?? null, delivery_lng: draft.delivery_lng ?? null,
            delivery_distance_m: draft.delivery_distance_m ?? null, delivery_mins: draft.delivery_mins ?? null,
            delivery_override: draft.delivery_override ?? null,
            delivery_due_at: deliveryDueAt(eventDate, eventRow?.start_time, eventRow?.end_time, finalSlot, Number(draft.delivery_mins ?? 0), truckTz),
          } : {}),
          status:         autoAccepted ? 'confirmed' : 'pending',
          payment_status: 'unpaid',
          // ⚠️ SERVER-MINTED, matching the customer path's rule. This IS the moment of sale for a card
          // order: the request that creates it is the request that commits it.
          placed_at:      new Date().toISOString(),
          // 🔴 Phase 3: THE DRAFT'S CHARGES, COPIED — never re-derived. The card was authorised for exactly
          // these (total_minor above is their grand total); recomputing here could disagree with the hold.
          // ⚠️ A draft written before 20261010_17's code has none of the columns' values (its food_minor is
          // NULL), and the order then keeps the same NULL/0 defaults an order placed before Phase 3 has.
          ...chargeColumnsOf(draft as unknown as Record<string, unknown>),
          // france-receipts-1: the VAT regime the draft was priced under (stamped when it was written), so a franchise en base order
          // keeps its « TVA non applicable » line even if the truck's regime changed in between. Absent: the trigger copies the truck's.
          ...((draft as { vat_regime?: string | null }).vat_regime ? { vat_regime: (draft as { vat_regime?: string | null }).vat_regime } : {}),
        }))
        .select('order_key')
        .single()

      if (insertErr || !inserted) {
        // 🔴 THE MONEY IS STILL HELD AND THERE IS NO ORDER. Refuse honestly and release it — leaving a
        // hold against nothing is the one outcome this design must never produce.
        console.error(`[promote:${trigger}] 🔴 INSERT FAILED for draft=${orderKey}:`, insertErr?.message)
        await markPromotionFailed(supabase, orderKey, `insert_failed: ${insertErr?.message ?? 'unknown'}`)
        const cancelled = await releaseHold(supabase, draft)
        return { status: 'refused', orderKey, reason: 'insert_failed', cancelled,
                 ...refusalFor(locale, 'order_not_placed') }
      }
      // P2: record today's split for the promoted order (best-effort, separate UPDATE; null on failure).
      if (batchReservationsOn && claimReservation) await writeReservationRecord(supabase, { truckId: draft.truck_id, orderKey, record: claimReservation })
      else await writeCookingReservation(supabase, { truckId: draft.truck_id, eventId: eventRow?.id ?? null, orderKey })

      // loyalty-2: a stamp card reward the draft carries is redeemed against the new order (idempotent; never stops the promotion).
      await finaliseRedemption(supabase, orderKey, draft.items, draft.discount_code)

      // france-records-1: the placement (a card order, promoted), in action_audit_log (best-effort — never stops the promotion).
      await logOrderEvent(supabase, { action: 'order_placed', truckId: draft.truck_id, orderKey, after: { ...(draft as unknown as Record<string, unknown>), status: (inserted as { status?: unknown } | null)?.status ?? null },
        note: { path: 'card_promoted', trigger }, actor: { actorKind: 'system', actorId: null, actorLabel: `promotion:${trigger}` }, source: 'system' })

      // ── 7a. 🔴 THE ORDER EXISTS. ERASE THE DRAFT'S COPY OF THE CUSTOMER'S DETAILS. ─────────────
      // Only now: the order holds them from this point, so the draft must not. Deliberately after the
      // insert rather than inside the claim — erasing earlier destroys the only copy a failed promotion
      // would need to reconstruct the order.
      await erasePii(supabase, draft.order_key)

      // ── 7b. CAPACITY. Rebuilt from the live orders, deterministic and idempotent — the SAME call the
      //      walk-up path makes after its insert. Under the same lock, so the count includes this order
      //      and nothing concurrent can interleave.
      //      ⚠️ REPORTED, NOT ROLLED BACK: the order is saved and correct. A stale board self-heals on
      //      the next rebuild; losing the order would not.
      if (eventRow?.id && booked) {
        try {
          await rebuildProductionSlotUsage(supabase, draft.truck_id, eventDate)
        } catch (err) {
          console.error(`[promote:${trigger}] capacity rebuild failed (ORDER WAS SAVED) for ${orderKey}:`, err)
        }
      }
    } finally {
      await releaseEventLock(draft.truck_id, eventDate)
    }

    // ── 8a. 🔴 CAPTURE. THE CARD PATH'S AUTO-ACCEPT CONFIRMATION SITE. ─────────────────────────────
    // 🔴 GATED ON `autoAccepted`, AND ON NOTHING ELSE. That flag IS the confirmation: it is the value
    // this function just wrote into `orders.status` as 'confirmed'. A promoted order that landed
    // 'pending' has NOT been confirmed, so it must NOT capture — its hold is legitimately held, waiting
    // for a human, and it captures at the operator-confirm site instead.
    // 🔴 WHY IT IS HERE AND NOT AT app/api/orders/submit. A card order returns from that route at :820
    // with a client secret and never reaches place_order_atomic, so the auto-accept capture site 248
    // lines below that return is unreachable for it. THIS function is where a card order is created and
    // where its status is decided, so this is the only place its confirmation can be hooked.
    // ⚠️ OUTSIDE THE EVENT LOCK, DELIBERATELY. Capture is a Stripe round trip; holding a per-truck,
    // per-day lock across it would stall every other order for that service while the network answers.
    // ⚠️ BEFORE THE EMAILS, ALSO DELIBERATELY. Money first: an invocation that dies during a slow mail
    // send must not be what loses a capture. The cost is stated at the email below.
    // ⚠️ AWAITED, AND IT CANNOT THROW — captureOnConfirmation returns every failure as a value and
    // records it. The order is already committed; nothing here may undo it.
    // ⚠️ HOISTED SO THE CONFIRMATION EMAIL CAN READ IT. It used to be a `const` inside the branch and
    // was discarded — the same defect the operator-confirm branch had, and for the same reason: the
    // email is composed forty lines later and re-derives what this already knows.
    let captureNote = 'no authorisation'
    let captureResult: CaptureResult | undefined
    if (autoAccepted) {
      captureResult = await captureOnConfirmation(supabase, {
        orderKey: draft.order_key, truckId: draft.truck_id, trigger: 'promote_auto_accept',
      })
      captureNote = captureResult.status
    } else if (draft.payment_intent_id) {
      captureNote = 'held, pending confirmation'
    }

    // ── 8b. EVERYTHING BELOW IS POST-SAVE AND BEST-EFFORT. The order exists; nothing here may undo it.
    try {
      if (eventRow?.id) await enforceStockLimits(supabase, draft.truck_id, eventRow.id, itemCatMap)
    } catch (err) {
      console.error(`[promote:${trigger}] stock limit enforcement failed:`, err)
    }

    const isDemoTruck = isDemoIdentifier(truck.id)

    // ── 9. THE CONFIRMATION EMAIL. It sends HERE and only here for a card order — which is the whole
    //      point: under order-first it went out before anyone had entered a card number, so an abandoned
    //      checkout left a customer holding a confirmation for an order nobody paid for.
    if (!isDemoTruck && draft.customer_email) {
      try {
        // ── 🔴 WHAT THIS CUSTOMER OWES, FROM THE SAME RESOLVER ALL FOUR OPERATOR EMAILS USE. ────────
        // 🔴 THE CAPTURE RESULT FIRST, BECAUSE IT IS THE MOST ACCURATE SOURCE THERE IS, and this
        // function has one in hand. Step 8a captured moments ago; an `expired` result means Stripe
        // refused because the hold is gone, and the draft row does not know that yet — a database read
        // at this instant would answer "held" and promise a customer their card is covering an order
        // it is not. Exactly the reasoning the operator-confirm branch now follows.
        // ⚠️ `captureResult` IS UNDEFINED FOR AN ORDER THAT LANDED PENDING, deliberately: nothing was
        // captured, so there is nothing to report from, and the resolver reads — answering 'held' for a
        // live authorisation and 'hatch' for a draft that never had one.
        // ⚠️ INSIDE THE EMAIL GUARD, so a demo truck or an order with no email address pays nothing.
        const paymentState = await resolveEmailPaymentState(supabase, draft.order_key, captureResult)
        const { subject, html, text } = formatConfirmationEmail({
          // The order's currency is the draft's (written on the insert above); its country the truck's (trigger).
          money:        await moneyFormatForOrder({ currency: draft.currency, country: truck.country }),
          time: await truckTimeSettings(truck),
          // france-receipts-1: the receipt facts of the order just promoted (lib/receipt-server.ts; never the reason the email fails).
          receipt:      await receiptForOrderKey(supabase, draft.order_key, truck, await truckTimeSettings(truck), (await moneyFormatForOrder({ currency: draft.currency, country: truck.country })).locale),
          phoneCountry: truck.country,
          orderId,
          orderKey:     draft.order_key,
          truckName:    truck.name,
          customerName: draft.customer_name ?? '',
          slot:         confirmedSlot,
          requestedSlot: draft.requested_slot,
          slotChanged,
          items:        draft.items as never,
          deals:        (draft.deals ?? []) as never,
          discountAmt:  draft.discount_amt ?? 0,
          discountCode: draft.discount_code ?? null,   // loyalty-rewards-3
          total:        draft.total,
          charges:      chargeSourceOf(draft as unknown as Record<string, unknown>),   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
          notes:        draft.notes ?? null,
          autoAccepted,
          // ── 🔴 THE PAYMENT SENTENCE. RESOLVED, NOT ASSUMED. ───────────────────────────────────────
          // This email used to tell a customer who had just authorised their card to "Pay at the truck
          // on collection" — a hardcoded constant, because formatConfirmationEmail took no payment
          // parameter at all. The first fix gave it `cardHeld: !!draft.payment_intent_id`, which was
          // accurate for exactly as long as this file captured nothing.
          // 🔴 THAT STOPPED BEING TRUE WHEN STEP 8a WAS ADDED. Capture now runs inline, BEFORE this
          // line, so an auto-accepted card order was being told "your card is held, not charged" about
          // money that had already moved. A boolean cannot say otherwise: its two branches are "held"
          // and "pay at the truck", and the second would bill someone who has just been charged.
          // ⚠️ SO IT IS A STATE, NOT A FLAG, AND THE SAME ONE THE OTHER FOUR EMAILS READ. 'captured'
          // when the money moved, 'held' when it has not yet, 'hatch' when it is genuinely owed, and
          // 'unknown' when we could not tell — which says neither and asks them not to pay twice.
          // ⚠️ A DRAFT WITH NO AUTHORISATION STILL RESOLVES TO 'hatch', so anything reaching this file
          // without an intent renders the block it always rendered, character for character.
          paymentState,
          venueName:              eventRow?.venue_name ?? null,
          venueTown:              eventRow?.town ?? null,
          venuePostcode:          eventRow?.postcode ?? null,
          venueRegion:            await readEventRegion(supabase, eventRow?.id, await addressFormatForTruck(truck)),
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
          // delivery-1: the DELIVERY box — the delivery time (placed slot + minutes) and the address.
          ...(isDelivery ? { delivery: { time: deliveryTimeFor(confirmedSlot, Number(draft.delivery_mins ?? 0)), address: deliveryOneLineFor(draft.delivery_address, await addressFormatForTruck(truck)) } } : {}),
        })
        await sendConfirmationEmail({ to: draft.customer_email, subject, html, text, truckName: truck.name })
      } catch (emailErr) {
        console.error(`[promote:${trigger}] confirmation email failed (non-fatal, order saved):`, emailErr)
      }
    }

    // The truck's own "new order" notification, gated by the same toggle the pay-at-hatch path uses.
    if (!isDemoTruck && truck.contact_email && (truck as { truck_order_email_enabled?: boolean }).truck_order_email_enabled !== false) {
      try {
        const { subject, html, text } = formatNewOrderEmail({
          money:         await moneyFormatForOrder({ currency: draft.currency, country: truck.country }),
          time: await truckTimeSettings(truck),
          orderId,
          customerName:  draft.customer_name ?? '',
          customerPhone: draft.customer_phone ?? null,
          slot:          confirmedSlot,
          // delivery-1: "DELIVERY" and the address at the top of the operator's email.
          ...(isDelivery ? { delivery: { address: deliveryOneLineFor(draft.delivery_address, await addressFormatForTruck(truck)), note: draft.delivery_note ?? null, time: deliveryTimeFor(confirmedSlot, Number(draft.delivery_mins ?? 0)) } } : {}),
          items:         draft.items as never,
          deals:         (draft.deals ?? []) as never,
          total:         draft.total,
          charges:       chargeSourceOf(draft as unknown as Record<string, unknown>),   // Phase 3 screens: tax, fee and tip rows (none for a UK order)
          notes:         draft.notes ?? null,
          venueName:     eventRow?.venue_name ?? null,
          venueTown:     eventRow?.town ?? null,
          venuePostcode: eventRow?.postcode ?? null,
          venueRegion:   await readEventRegion(supabase, eventRow?.id, await addressFormatForTruck(truck)),
          addressFormat: await addressFormatForTruck(truck),   // address-formats-1: the truck's address format
          autoAccepted,
        })
        await sendConfirmationEmail({ to: truck.contact_email, subject, html, text, senderName: 'HatchGrab' })
      } catch (err) {
        console.error(`[promote:${trigger}] truck email failed (non-fatal, order saved):`, err)
      }
    }

    // ⚠️ THE CAPTURE OUTCOME IS ON THE PROMOTION LINE ON PURPOSE. This log line used to end
    // "(UNCAPTURED)" unconditionally, which was true of every order and therefore told nobody anything.
    // One line now answers "was this order's money taken, and if not, why not".
    console.log(
      `[promote:${trigger}] PROMOTED draft=${orderKey} -> order #${orderId} truck=${draft.truck_id} ` +
      `slot=${confirmedSlot ?? 'ASAP'} status=${autoAccepted ? 'confirmed' : 'pending'} capture=${captureNote}`,
    )
    return { status: 'promoted', orderKey, orderId, truckSlug: truck.slug ?? null, confirmedSlot }
  } catch (err) {
    // 🔴 THE DRAFT IS CLAIMED AND WE DO NOT KNOW WHETHER AN ORDER EXISTS. Do NOT cancel the hold here:
    // cancelling money for an order that may have been created is worse than a hold that the sweep will
    // resolve. Loud, named, and left for a human plus the sweep.
    console.error(
      `[promote:${trigger}] 🔴 UNEXPECTED FAILURE for draft=${orderKey} — the draft is CLAIMED and the ` +
      `authorisation is NOT cancelled. Check whether an order exists before touching the hold:`,
      err instanceof Error ? err.message : err,
    )
    return { status: 'error', orderKey, detail: err instanceof Error ? err.message : 'unknown' }
  }
}
