import { NextRequest, NextResponse } from 'next/server'
import { loyaltyForOrder } from '@/lib/loyalty/view'   // loyalty-2
import { loyaltyMoneyOff } from '@/lib/loyalty/reward-line'   // loyalty-rewards-3
import { createClient } from '@supabase/supabase-js'
import { resolveTruckLogo } from '@/lib/truck-logo'
import { moneyFormatForOrder } from '@/lib/money-server'
import { truckTimeSettings } from '@/lib/truck-time'
import { chargesForResponse } from '@/lib/order-charge-lines'
import { customerErrorBody } from '@/lib/i18n/customer-errors'
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'
import { receiptForRow } from '@/lib/receipt-server'   // france-receipts-1
import { withLineNotes } from '@/lib/line-notes'   // france-notes-1
import { addressFormatForTruck } from '@/lib/country-settings'   // delivery-2
import { deliveryAddressLines, deliveryAddressOf } from '@/lib/delivery/address'   // delivery-2

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // [id] is the order_key UUID — globally unique, so no truck scoping needed.
  // id (the display number) stays in the SELECT for the "Order #N" header.
  const { id } = await params

  // -- ⚠️ OPTIONAL TRUCK SCOPING — ADDED 11 August 2026, AND IT IS OPT-IN -------------------------
  // The order_key is an unguessable UUID, so the unscoped read above is not a leak and the email link
  // that has always used this route must keep working exactly as it does — it carries no slug and can
  // supply none. But the customer CONFIRMATION lives at /trucks/<slug>/order and does carry one, and a
  // slug that disagrees with the order's truck would render one truck's order under another truck's
  // header and logo. Not a leak; a correctness fault, and a confusing one.
  // SO THE SCOPING IS A PARAMETER, NOT A RULE: absent => behaviour is byte-identical to before.
  // A caller that knows which truck it is showing passes `?truck=<slug-or-id>` and gets a 404 on a
  // mismatch; a caller that does not, does not.
  const truckParam = req.nextUrl.searchParams.get('truck')

  const { data: orderRow, error } = await supabase
    .from('orders')
    .select(`
      id,
      status,
      customer_name,
      customer_email,
      slot,
      requested_slot,
      asap_estimate,
      event_date,
      items,
      deals,
      deal_savings,
      total,
      discount_code,
      discount_amt,
      payment_status,
      truck_id,
      currency,
      country,
      food_minor,
      tax_minor,
      tax_rate_milli,
      tax_label,
      tip_minor,
      tip_pct_bps,
      service_fee_minor,
      card_surcharge_minor,
      tax_breakdown,
      receipt_no,
      placed_at,
      created_at,
      vat_regime,
      line_notes,
      event_id,
      collected_at,
      trucks!truck_id (
        name,
        slug,
        logo_storage_path,
        allow_customer_cancellation,
        cancellation_cutoff_mins,
        timezone,
        country,
        legal_name,
        registered_address,
        registration_number,
        vat_number
      )
    `)
    .eq('order_key', id)
    .single()
  // france-notes-1: the line notes merged back into items / deals, the key dropped (lib/line-notes.ts) — the answer is as before.
  const order = withLineNotes(orderRow)

  // Both 404s below are the SAME body on purpose (see the mismatch note), so both are en-GB — a translated
  // "not found" on one of them would tell a prober the order exists (Language Phase 1a).
  if (error || !order) {
    return NextResponse.json(customerErrorBody(DEFAULT_LOCALE, 'order_not_found'), { status: 404 })
  }

  const truck = order.trucks as any

  // ⚠️ THE MISMATCH IS A 404, NOT A 403, AND DELIBERATELY THE SAME BODY AS "not found". A caller asking
  // about an order on the wrong truck should learn nothing about whether that order exists elsewhere —
  // the same reasoning the hidden-truck gate in /api/orders/submit uses for its own 404. Matched against
  // BOTH the slug and the id, because a truck is addressable either way across this codebase.
  if (truckParam && truckParam !== truck?.slug && truckParam !== order.truck_id) {
    return NextResponse.json(customerErrorBody(DEFAULT_LOCALE, 'order_not_found'), { status: 404 })
  }

  // Fetch venue name via truck_id + event_date (orders have no direct FK to truck_events)
  let venueName: string | null = null
  // The event's times too (17 October 2026): an event that runs past midnight puts a slot earlier than its start on the
  // NEXT day (lib/event-window.ts), and the receipt's cancellation window reads the slot through that rule.
  let eventTimes: { start_time: string | null; end_time: string | null } = { start_time: null, end_time: null }
  if (order.truck_id && order.event_date) {
    const { data: event } = await supabase
      .from('truck_events')
      .select('venue_name, start_time, end_time')
      .eq('truck_id', order.truck_id)
      .eq('event_date', order.event_date)
      .maybeSingle()
    venueName = event?.venue_name ?? null
    eventTimes = { start_time: event?.start_time ?? null, end_time: event?.end_time ?? null }
  }

  // The truck's logo, resolved by the SAME shared resolver /api/menu uses, so the confirmation's header
  // is identical whichever way the customer reached it. Isolated in its own await: a logo is decoration
  // and must never be the reason an order fails to render.
  let truckLogo: string | null = null
  if (order.truck_id) {
    try {
      truckLogo = await resolveTruckLogo(supabase, order.truck_id, truck?.logo_storage_path ?? null)
    } catch (e) {
      console.error('[orders/:id] logo resolve failed — rendering without it:', e instanceof Error ? e.message : e)
    }
  }

  // 🔴 THE TRUCK'S CLOCK AND STYLE (Phase 2B) — the receipt's cancellation window is the truck's wall clock
  // and its collection time reads in the truck's country's style. A failure here sends none, and the page
  // falls back (loudly) rather than refusing to show a customer their order.
  let time = null
  try {
    time = await truckTimeSettings({ timezone: truck?.timezone ?? null, country: truck?.country ?? order.country ?? null })
  } catch (e) {
    console.error('[orders/:id] truck time settings unavailable — sending none:', e instanceof Error ? e.message : e)
  }

  // ── france-receipts-1 (docs/france-receipts-1-report.md): THE RECEIPT'S OWN FACTS, worked out here in the truck's language
  // (lib/receipt.ts — the same function the email and the ticket use): the receipt number (only when the order has one), the date and
  // time of sale, the business details the truck has filled in, France's franchise en base line. Each key only when it has a value.
  // ── delivery-1: THE DELIVERY FACTS, in a SEPARATE, tolerant read — the named select above stays exactly as it was, so this route
  // never 42703s on a database without the delivery columns. Only a delivery order gains keys; no distance is ever sent to a customer.
  let delivery: { address: unknown; fee_minor: number; due_at: string | null; mins: number | null; lines?: string[] } | null = null
  {
    const { data: dRow, error: dErr } = await supabase.from('orders')
      .select('order_type, delivery_address, delivery_fee_minor, delivery_due_at, delivery_mins').eq('order_key', id).maybeSingle()
    const d = dRow as { order_type?: string; delivery_address?: unknown; delivery_fee_minor?: number | null; delivery_due_at?: string | null; delivery_mins?: number | null } | null
    if (!dErr && d?.order_type === 'delivery') {
      delivery = { address: d.delivery_address ?? null, fee_minor: Number(d.delivery_fee_minor ?? 0), due_at: d.delivery_due_at ?? null, mins: d.delivery_mins ?? null }
      // delivery-2: the address's lines in the truck's country format (the page prints them as they are). GB: delivery-1's lines.
      try {
        const fk = await addressFormatForTruck({ country: truck?.country ?? order.country ?? null })
        if (fk) { const { addressFormatOrDefault } = await import('@/lib/address-formats'); const f = addressFormatOrDefault(fk); delivery.lines = deliveryAddressLines(deliveryAddressOf(d.delivery_address, f), f) }
      } catch { /* the page falls back to delivery-1's lines */ }
      ;(order as Record<string, unknown>).delivery_fee_minor = delivery.fee_minor
    }
  }
  const money = await moneyFormatForOrder(order)
  let loyalty: Awaited<ReturnType<typeof loyaltyForOrder>> = null
  try {
    loyalty = await loyaltyForOrder(supabase, req, { orderKey: id, truckId: String(order.truck_id), email: order.customer_email ?? null,
      eventId: (order as { event_id?: string | null }).event_id ?? null, at: (order as { collected_at?: string | null }).collected_at ?? order.placed_at ?? order.created_at ?? null })
  } catch (e) { console.error('[loyalty] the order confirmation card could not be built (left out):', e instanceof Error ? e.message : e) }
  const facts = await receiptForRow(order as never, truck, time, time?.locale ?? money.locale)
  const receipt = facts ? {
    ...(facts.receiptNo ? { receiptNo: facts.receiptNo } : {}),
    ...(facts.soldAt ? { soldAt: facts.soldAt } : {}),
    ...(facts.business.length ? { business: facts.business } : {}),
    ...(facts.franchiseNote ? { franchiseNote: facts.franchiseNote } : {}),
  } : null

  return NextResponse.json({
    id: order.id,
    status: order.status,
    customer_name: order.customer_name,
    slot: order.slot,
    event_date: order.event_date,
    event_start_time: eventTimes.start_time,
    event_end_time: eventTimes.end_time,
    items: order.items,
    deals: order.deals,
    total: order.total,
    // ⚠️ THE ORDER'S OWN STATE, NOT A CLAIM FROM A URL. The customer can land here straight from an
    // authorisation, from a bookmark, or minutes later — so what they are told about money must come
    // from the row, never from a query parameter that a failed payment happens to carry.
    payment_status: order.payment_status ?? 'unpaid',
    truck_name: truck?.name ?? null,
    venue_name: venueName,
    allow_cancellation: truck?.allow_customer_cancellation ?? false,
    cancellation_cutoff_mins: truck?.cancellation_cutoff_mins ?? 0,
    // -- ADDED 11 August 2026 for the URL-reachable confirmation ------------------------------------
    // ⚠️ PURELY ADDITIVE. /order/[id]/manage types its response as OrderState and reads it field by
    // field, so extra keys are inert there — nothing filters, nothing iterates the object.
    customer_email: order.customer_email ?? null,
    requested_slot: order.requested_slot ?? null,
    asap_estimate: order.asap_estimate ?? null,
    deal_savings: order.deal_savings ?? null,
    truck_logo: truckLogo,
    // 🔴 THE ORDER'S OWN currency (orders.currency) and its country's locale — {currency, locale} only.
    money,
    time,
    // Phase 3 screens: the tax, fee and tip lines' source — a key only when there is a line to draw, so a
    // UK order's response is unchanged. (Named select: needs 20261010_17 and _18.)
    ...(chargesForResponse(order as unknown as Record<string, unknown>) ? { charges: chargesForResponse(order as unknown as Record<string, unknown>) } : {}),
    ...(receipt && Object.keys(receipt).length ? { receipt } : {}),
    // delivery-1: only for a delivery order ('collected' status = out for delivery).
    ...(delivery ? { order_type: 'delivery', delivery } : {}),
    // loyalty-2: the stamp card, only when loyalty is on and the order has an email (lib/loyalty/view.ts) — absent otherwise, so the
    // answer is unchanged while loyalty is switched off.
    ...(loyalty ? { loyalty } : {}),
    // loyalty-rewards-3: what a money-off loyalty reward took off (major units), for "Loyalty reward −£3.00" — the AMOUNT only, never the
    // stored code; a key only on such an order, so every other answer is unchanged.
    ...(loyaltyMoneyOff(order) > 0 ? { loyaltyRewardOff: loyaltyMoneyOff(order) } : {}),
  })
}
