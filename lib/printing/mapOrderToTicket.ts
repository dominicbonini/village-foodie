// ── Order → TicketOrder — THE ONE MAPPER ──────────────────────────────────────────────────────────────
// Pure. No React, no fetch, no clock: everything time-dependent is an input. A dashboard `Order` is a wide
// runtime row; a `TicketOrder` is the narrow thing paper needs. This is the only place the two meet.
//
// ── 🔴 THE FAILURE MODE THIS FILE IS SHAPED AROUND ──────────────────────────────────────────────────
// Only FOUR of TicketOrder's fields are required (id, customer_name, items, total). Every other field is
// optional, and the renderer OMITS a line rather than printing a blank one — deliberately, because a blank
// buzzer field reads as "buzzer 0" or as a printer fault. The consequence is that a mapping mistake does
// not throw, does not fail to compile and does not look wrong in a preview: it produces A MISSING LINE ON
// PAPER, discovered by a cook who never learns that a line was supposed to be there.
//
// TWO DEFENCES, because neither alone is enough:
//   1. `ExhaustiveTicketOrder` below — the compiler requires EVERY key to be written. A field added to
//      TicketOrder that nothing maps, or a field deleted from the mapper, is a BUILD ERROR. Deliberate
//      absence must be spelled `undefined`, so "not mapped" and "mapped to nothing" stop looking alike.
//      ⚠️ It CANNOT catch a field mapped from the wrong source (customer_name ← customer_phone).
//   2. The field-by-field assertion in /dev/ticket-preview, which derives each expected value from the
//      Order INDEPENDENTLY of this file and flags any disagreement. That is what catches (1)'s blind spot.
//
// ── PAYMENT ─────────────────────────────────────────────────────────────────────────────────────────
// 🔴 RESOLVED HERE, NEVER IN THE RENDERER. resolvePaidStep() is the single paid-step resolver (this is its
// ninth consumer) and getOrderBalance() is the single balance resolver. ticket.ts does no payment
// arithmetic and reads none of trucks.show_paid_step / trucks.takes_cash / show_paid_step_override.
import { addressOf, addressLines, deliveryTimeFor } from '@/lib/delivery/rules'   // delivery-1
import { deliveryAddressOf, deliveryAddressLines } from '@/lib/delivery/address'   // delivery-2
import { addressFormatOf } from '@/lib/address-formats'
import { getOrderBalance, type LedgerRow } from '@/lib/payments/ledger'
import { resolvePaidStep } from '@/lib/payments/paid-step'
import type { TicketOrder, TicketReprint } from '@/lib/printing/ticket'
import { orderMoney } from '@/lib/money-format'
import { formatSlot } from '@/lib/time-utils'
import { chargeLinesFor, chargeSourceOf, includedTaxLines } from '@/lib/order-charge-lines'
import type { Order, TruckData, TruckEvent } from '@/components/dashboard/types'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/ticket'
import { loyaltyMoneyOff } from '@/lib/loyalty/reward-line'   // loyalty-rewards-3
import { receiptFactsOf, type ReceiptOrder, type ReceiptTruck } from '@/lib/receipt'   // france-receipts-1

/** Every TicketOrder key becomes REQUIRED while keeping its original value type (which still includes
 *  `undefined` for optional props). So the key cannot be forgotten, but "deliberately absent" is still
 *  expressible — as an explicit `undefined` that a reader can see. */
type ExhaustiveTicketOrder = { [K in keyof Required<TicketOrder>]: TicketOrder[K] }

export interface MapTicketInput {
  order: Order
  truck: TruckData | null | undefined
  event: TruckEvent | null | undefined
  /** This order's `order_payments` rows — /api/dashboard ships them as `payments[order_key]`. */
  ledgerRows: LedgerRow[] | null | undefined
  /** Caller-formatted print time, e.g. "18:37". */
  printedLabel?: string
  /** From usePrintWatcher's PrintAttemptContext — see reprintFromContext below. */
  reprint?: TicketReprint | null
  /** 🔴 Does this order have a live, UNCAPTURED card authorisation? Comes from /api/dashboard's
   *  `heldAuthorisations` (lib/payments/held-authorisation.ts) — the SAME answer the order card and the
   *  KDS read. Never derived from the ledger here: an uncaptured hold writes no ledger row, which is
   *  exactly why the ticket used to print `TO PAY`. */
  heldAuthorisation?: boolean
}

/** 🔴 The bridge from the watcher's attempt history to the ticket's banner, in ONE place so the rule is
 *  not re-derived per call site. `mayDuplicate` (an earlier attempt ended UNKNOWN ⇒ paper may exist)
 *  becomes a banner; a retry after a clean 'failed' gets NOTHING, because nothing came out and that
 *  ticket is the first one. Banner-on-every-retry would train the kitchen to ignore the banner. */
export function reprintFromContext(ctx: { attempt: number; mayDuplicate: boolean }): TicketReprint | undefined {
  if (!ctx.mayDuplicate) return undefined
  return { reason: 'possible_duplicate', attempt: ctx.attempt }
}

/** "18:45" / "18:45:00" / null → "18:45" / null. The renderer prints `DUE ASAP` for null. */
function hhmm(slot: string | null | undefined): string | null {
  if (!slot) return null
  const m = /^(\d{1,2}):(\d{2})/.exec(slot)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

export function mapOrderToTicket(input: MapTicketInput): TicketOrder {
  const { order, truck, event, ledgerRows, printedLabel, reprint } = input

  // ── PAYMENT — both resolvers called, their OUTPUT passed on. No arithmetic below this line.
  // ⚠️ `takesCash` is resolved and deliberately UNUSED: a ticket has no cash/card concept. It is the
  // handover method, not a property of the order, and printing it would invent a fact.
  const { showPaidStep } = resolvePaidStep(truck, event)
  const balance = getOrderBalance(order, ledgerRows ?? [])

  // 🔴 showPaidStep FALSE ⇒ NO PAYMENT FIELDS AT ALL — not "unpaid". A truck without the paid step has no
  // concept of an unpaid order at handover, so carrying a real status here (which the renderer happens to
  // guard against) would still be putting a state on the object that the truck does not have. Pizzeria
  // Gusto is exactly this truck.
  const paymentStatus = showPaidStep ? balance.status : undefined
  const balanceMinor = showPaidStep ? balance.balanceMinor : undefined

  // ⚠️ SAME `slot` FIELD AS THE TRIGGER READS, so the printed collection time and the watcher's due
  // DECISION cannot drift apart. An order with no parseable slot is ASAP in both — "COLLECT ASAP" on
  // paper, due-now to the selector.
  // 🔴 NO COUNTDOWN IS COMPUTED. `minutesUntilDue` was removed from TicketOrder — see the note there.
  const collection_time = hhmm(order.slot)

  // 🔴 THE TICKET'S LANGUAGE IS THE TRUCK'S (Language Phase 1b): its country's locale, carried on its time settings.
  // Derived HERE from what the mapper already receives, so no caller (dashboard, KDS, dev preview) changes.
  const locale = truck?.time?.locale ?? null

  // france-receipts-1: the receipt's own facts (lib/receipt.ts — the email's and the status page's function), for paper: the receipt
  // number, the date and time of sale (placed_at, else created_at), the business details (registration number as digits), and France's
  // franchise en base line. The truck's address format rides on the dashboard payload only when it has a registered address.
  const facts = receiptFactsOf(order as unknown as ReceiptOrder, truck as unknown as ReceiptTruck, {
    time: truck?.time ?? null, locale, addressFormat: (truck as { address_format?: unknown } | null | undefined)?.address_format, forTicket: true,
  })
  const receiptPart = facts.receiptNo || facts.soldAt || facts.business.length ? { receiptNo: facts.receiptNo, soldAt: facts.soldAt, business: facts.business } : undefined

  const t: ExhaustiveTicketOrder = {
    id: order.id,
    customer_name: order.customer_name,
    customer_phone: order.customer_phone,
    // 🔴 PRINTED IN THE TRUCK'S STYLE (Phase 2B): GB "18:45" exactly as before, US "6:45pm".
    collection_time: collection_time ? formatSlot(collection_time, truck?.time) : null,
    buzzer_number: order.buzzer_number ?? null,

    // ⚠️ modifiers' `allergens` / `dietary` are NOT carried — see the report. No surface renders them
    // today, so dropping them is parity with the dashboard rather than a new loss, but it is named there
    // rather than left silent, because they are allergy data.
    items: (order.items ?? []).map(it => ({
      name: it.name,
      quantity: it.quantity,
      unit_price: it.unit_price,
      modifiers: it.modifiers?.map(m => ({ name: m.name, price: m.price })),
      specialInstructions: it.specialInstructions,
      ...((it as { loyalty?: unknown }).loyalty === true ? { loyalty: true } : {}),   // loyalty-2: printed "(LOYALTY)" after the line
    })),

    // 🔴 slotModifiers / slotNotes carried through — a deal slot's "no peanuts" used to have nowhere to go.
    deals: (order.deals ?? []).map(d => ({
      name: d.name,
      price: d.price,
      slots: d.slots,
      slotModifiers: d.slotModifiers,
      slotNotes: d.slotNotes,
    })),

    notes: order.notes,
    // delivery-1: the delivery block — undefined for every other order, which prints exactly as before.
    delivery: order.order_type === 'delivery' ? {
      readyTime: collection_time ? formatSlot(collection_time, truck?.time) : null,
      deliverTime: (() => { const d = deliveryTimeFor(collection_time, Number(order.delivery_mins ?? 0)); return d ? formatSlot(d, truck?.time) : null })(),
      // delivery-2: the truck's country address format (GB: delivery-1's lines exactly).
      address: (() => {
        const f = addressFormatOf(truck?.delivery_display?.format ?? truck?.delivery?.format)
        return f ? deliveryAddressLines(deliveryAddressOf(order.delivery_address, f), f) : addressLines(addressOf(order.delivery_address))
      })(),
      note: order.delivery_note ?? null,
      phone: order.customer_phone ?? null,
    } : undefined,
    // 🔴 Phase 3 screens — the kitchen's words ("Service fee", "Tip"). `undefined` when there are none, which
    // is every UK order: the renderer then prints exactly what it printed before.
    adjustments: (() => {
      // france-vat-1: a receipt — one tax line per rate on a mixed-rate order (one rate: the line it always had).
      const lines = chargeLinesFor(chargeSourceOf(order as unknown as Record<string, unknown>), 'kitchen', locale, { perRate: true })
      if (!lines.length) return undefined
      const t = translatorFor(locale, 'ticket')
      return lines.map(l => ({ label: l.rate ? t('chargeWithRate', { label: l.label, rate: l.rate }) : l.label, minor: l.minor }))
    })(),
    // loyalty-rewards-3: a money-off loyalty reward ("Loyalty reward  -£3.00" above TOTAL) — undefined for every other order.
    reward: (() => {
      const off = loyaltyMoneyOff(order)
      return off > 0 ? { label: translatorFor(locale, 'ticket')('loyaltyReward'), amount: off } : undefined
    })(),
    // france-1: the tax the total includes (France's TVA) — undefined for every other order, which prints as before.
    // france-vat-1: one line per rate, ascending. ONE line (every single-rate order) stays the single object it always was;
    // only a mixed-rate order carries a list.
    includedTax: (() => {
      const ls = includedTaxLines(chargeSourceOf(order as unknown as Record<string, unknown>), locale).map(l => ({ label: `${l.label} ${l.rate}`, minor: l.minor }))
      return ls.length === 0 ? undefined : ls.length === 1 ? ls[0] : ls
    })(),
    franchiseNote: facts.franchiseNote ?? undefined,
    receipt: receiptPart,
    total: order.total,

    showPaidStep,
    paymentStatus,
    balanceMinor,
    // 🔴 GATED ON showPaidStep LIKE ITS TWO NEIGHBOURS. A truck that does not use the paid step prints
    // no payment line at all, and must not start printing one because a card was held.
    heldAuthorisation: showPaidStep ? (input.heldAuthorisation ?? false) : undefined,

    truck_name: truck?.name,
    printedLabel,
    reprint: reprint ?? null,
    // 🔴 THE ORDER'S OWN CURRENCY (orders.currency), with its country's locale from the truck payload. An
    // optimistic offline order carries the truck's (see the dashboard's optimistic insert). Null ⇒ the
    // ticket prints bare figures and warns — never a £ it cannot vouch for.
    money: orderMoney(order, truck?.money),
    locale,
  }
  return t
}
