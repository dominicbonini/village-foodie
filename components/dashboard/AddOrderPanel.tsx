'use client'

import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import type {
  TruckData, TruckMenu, MenuItem, Slot, Bundle, BasketItem, AppliedDeal,
  ItemStock, CategoryStock, ModifierGroup, ModifierOption, Order,
} from '@/components/dashboard/types'
import { getAsapSlot, calcReadyTime, getCatConfig } from '@/components/dashboard/helpers'
import { isSlotPast } from '@/lib/slot-utils'
import { calcQueueAwareReadySecs, calcQueuePushSecs } from '@/lib/prep-utils'
import { earliestBackwardFitSlot, projectBackwardOccupancy, fitOrderBackward, backwardWindowStepMins, coverDotWindows, type EngineReservation } from '@/lib/slot-availability'
import { buildSlotIndicators, formatFitSuffix, type SlotIndicator } from '@/lib/slot-display'
import { buildFitMessage, type FitMessage } from '@/lib/slot-fit-message'
import type { FitWhy } from '@/lib/slot-availability'
import { InlinePriceEditor } from '@/components/dashboard/OrderCard'
import { DealsModal } from '@/components/dashboard/DealsModal'
import { groupDealPicks } from '@/lib/deal-slots'   // deals-1
import { BuzzerGrid } from '@/components/dashboard/BuzzerGrid'
import { calculateOrderTotal } from '@/lib/order-calculations'
import { isModifierAvailable } from '@/lib/modifier-utils'
import { toggleWithGroupRules, validateModifierSelection, minRequiredForGroup, sortGroupsRequiredFirst, groupRuleLabel } from '@/lib/modifier-rules'
import { OrderLineItem } from '@/components/dashboard/OrderLineItem'
import { calcStockRemaining, calcAddableRemaining } from '@/lib/stock-utils'
import { isOrderNonEmpty, consumeBasketItemsForDeal, dealConsumedCartKeys, tallyBasketOptionQtys, buildOptionStockByName, optionDrawBlocked, optionRemaining } from '@/lib/basket-utils'
import { OptionStockBadge } from '@/components/OptionStockBadge'
import { formatTime, getNowMinsInTz, getLocalDateInTz, instantOfLocal, clockOfInstantInTz, formatYmdShortMonth, formatSlot, formatInstantClock, timeSettingsOr } from '@/lib/time-utils'
import { engineClock, crossesMidnight, eventEndMins, nowOnEvent } from '@/lib/event-window'
import { EventPickerPanel } from '@/components/shared/EventPickerPanel'
// events-overlap-2: the switch question, the list order and the "possible duplicate" rule.
import { SwitchEventDialog } from '@/components/shared/EventGateDialogs'
import { NoEventBox } from '@/components/dashboard/NoEventBox'   // events-create-2
import { pickDefaultApprovedEvent } from '@/lib/event-default'
import { useAndroidBack } from '@/lib/native/backHandler'
import { gatedAction, seedProvisionalSeq } from '@/lib/native/orderGate'
import { ORANGE_SOLID, ORANGE_OUTLINE } from '@/lib/ui-tokens'
import { resolvePaidStep } from '@/lib/payments/paid-step'
import { isNativeApp } from '@/lib/native/device'
import { newUuid } from '@/lib/native/outbox'
import { isOnline } from '@/lib/native/reachability'
import { createCapacityRefresher, type CapacityRefresher } from '@/lib/capacity-refresh'
import { MoneyProvider } from '@/components/MoneyContext'
import { formatMajorOrBare, toMinorUnits, toMajor, minorDigits } from '@/lib/money-format'
import { choiceOptionNames, pickFreeItem, rewardRowState } from '@/lib/loyalty/free-item'   // loyalty-rewards-1
// Phase 3 screens: the offline walk-up total, worked out by the server's own pure engine.
import { computeOrderCharges, rulesFromCheckout } from '@/lib/order-charges'
import { lineTax, taxBookFrom, bookHasOwnRates } from '@/lib/order-tax'   // france-vat-1
import { WALK_UP_NAME } from '@/lib/walk-up'
import { DEFAULT_CATEGORY_KEY } from '@/lib/category-key'
import { contactOf } from '@/lib/loyalty/contact'   // loyalty-3
import '@/lib/i18n/catalog/dashboard'
import '@/lib/i18n/catalog/orderCard'
import '@/lib/i18n/catalog/order'   // loyalty-rewards-2: the money-off reward's total line, in the checkout's own words
import { useT, useAppLocale } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/addOrder'
import '@/lib/i18n/catalog/deals'
// delivery-7: its "Required" (manageExtras.required), reused under a missing box
import '@/lib/i18n/catalog/manageExtras'
import { errorText } from '@/lib/i18n/customer-errors'
import '@/lib/i18n/catalog/errorsKitchen'
// event-once-1: "Change event" (actions.changeEvent)
import '@/lib/i18n/catalog/kitchenModals'
import { staffFetch } from '@/lib/native/staffFetch'   // dashboard-auth-2: staff calls carry the sign-in, read at send time
// delivery-1: phone delivery orders — the SAME pure rules the order page and the server run (charge, free-from, half-hours).
import '@/lib/i18n/catalog/delivery'
import { deliverySettingsOf, phoneDeliveryFeeFor, maxEditedDeliveryFeeMinor, deliveryTimeFor, windowHasRoom, hhmmToMins, metresToUnit, formatPostcode, normalisePostcode } from '@/lib/delivery/rules'
import { deliveryCheckOf, deliveryFieldsOf, tidyPostcode } from '@/lib/delivery/address'   // delivery-2: the country's address format
import { addressFormatOf, addressFormatOrDefault, postalLabelOf } from '@/lib/address-formats'
import '@/lib/i18n/catalog/address'

// ─── helpers ─────────────────────────────────────────────────────────────────

function getAsapBaseTime(event: { event_date: string; start_time: string } | null, tz: string): Date {
  // 🔴 THE TRUCK'S CLOCK (Phase 2B): the event's start is its date + time on the truck's wall clock, and
  // "today" is the truck's — was the device's (a tablet set to another zone shifted the ASAP base).
  if (!event) return new Date()
  const now = new Date()
  const todayStr = getLocalDateInTz(tz)
  const start = (event.start_time || '00:00').slice(0, 5)
  if (event.event_date > todayStr) return new Date(instantOfLocal(event.event_date, start, tz))
  if (event.event_date === todayStr) {
    const eventStart = new Date(instantOfLocal(event.event_date, start, tz))
    return now < eventStart ? eventStart : now
  }
  return now
}

// ── "HH:MM" → minutes from midnight ────────────────────────────────────────────────────────────────
// 🔴 MODULE LEVEL, AND IT MUST STAY THERE (18 September 2026). This was a `const` arrow declared partway
// down the component body. It is pure — it reads only its argument — so the position was arbitrary, until
// `manualFitWhy` (added the day before) called it from a useMemo declared ABOVE it. A useMemo body runs
// DURING render, so the call landed in the temporal dead zone and every Add Order render with an item in
// the basket threw `ReferenceError: Cannot access 'readyToMins' before initialization`.
// ⚠️ NEITHER tsc NOR next build CAN SEE THIS: both are happy with a const referenced earlier in source
// order, because whether it has been initialised depends on the ORDER THE CODE RUNS, not its types. Only
// rendering the component finds it — which is what scripts/add-order-render.cjs now does.
// Hoisting rather than moving the memo keeps every existing caller's behaviour identical and removes the
// whole class of error for this helper, instead of re-creating the closure on every render.
function readyToMins(t: string): number { const [h, m] = t.split(':').map(Number); return (h || 0) * 60 + (m || 0) }

function makeCartKey(itemName: string, mods: { name: string }[], notes?: string): string {
  const parts: string[] = []
  const modStr = [...mods].map(m => m.name).sort().join('|')
  if (modStr) parts.push(modStr)
  const noteStr = (notes || '').trim()
  if (noteStr) parts.push(`note:${noteStr}`)
  return parts.length > 0 ? `${itemName}::${parts.join('::')}` : itemName
}

/** delivery-1: /api/slots' delivery half-hours (lib/delivery/rules.ts windowCounts) for the event. */
type DeliveryWindows = { counts: Record<string, number>; maxPer30: number | null; mins: number; lastReadyMins: number | null }
/** delivery-1: the dashboard's `delivery_check` answer. */
type DeliveryCheck = { result: 'inside' | 'outside' | 'not_found' | 'unavailable'; distance_m: number | null; radius_m: number | null; postcode: string; town: string | null; /** delivery-2: checked by the address (its fingerprint) */ by?: 'address'; key?: string }

type EventRecord = {
  id: string
  event_date: string
  start_time: string
  end_time: string
  venue_name?: string | null
  town?: string | null
  status?: string
  /** events-overlap-2: what detectEventConflicts reads, and when "Keep {other}" was chosen. Optional — the panel's own
   *  fallback list (fetched when no `events` prop is passed) carries them too. */
  postcode?: string | null
  van_id?: string | null
  opened_at?: string | null
  overlap_dismissed_at?: string | null
}

/** "Village Hall - Wickhambrook", but skip town if already in venue name */

// ─── props ────────────────────────────────────────────────────────────────────

// loyalty-3: the loyalty line's answer (lib/loyalty/panel.ts addOrderLookup)
type LoyaltyLookup =
  | { state: 'new' }
  | { state: 'found'; cardId: string; stamps: number; target: number; alreadyThisVisit: boolean
      // loyalty-rewards-1: the covered dishes (names), the one dish when it covers one, the cap; or money off (`fallback`)
      ready: { rewardId: string; label: string; type: 'free_item' | 'amount_off'; covered: string[]; single: string | null; capMinor: number | null; amountMinor: number | null; fallback: boolean } | null }

interface AddOrderPanelProps {
  truck: TruckData
  truckMenu: TruckMenu | null
  menuGroups: Record<string, MenuItem[]>
  itemStocks: ItemStock[]
  /** 🔴 OFFLINE CONSUMPTION, ALREADY COMPUTED BY THE DASHBOARD — NOT A SECOND MECHANISM.
   *  The SAME two Maps the Menu & Stock list reads, built once in app/dashboard/[token]/page.tsx from
   *  `deviceQueuedOrders`. Without them this panel showed the raw server `orders_count` while Menu &
   *  Stock showed the folded one, so the two surfaces on the same screen disagreed offline — and the
   *  disagreeing one was where orders are composed.
   *  ⚠️ ABSENT ⇒ empty, so every existing caller and the demo dashboard render byte-identically. */
  offlineConsumedByItem?: ReadonlyMap<string, number>
  offlineConsumedByCat?: ReadonlyMap<string, number>
  /** 🔴 WHAT THE STOCK NUMBERS ON THIS PANEL ARE WORTH. 'live' = fetched and current. 'stale' = frozen
   *  (last fetch failed / board degraded) — they do NOT tick down as offline orders are taken. 'unknown'
   *  = never loaded on this device, so no badge renders at all and the + is never disabled.
   *  ⚠️ ABSENT ⇒ 'live', so every existing caller and the demo dashboard render byte-identically. */
  stockStatus?: 'live' | 'stale' | 'unknown'
  /** When the board last loaded successfully — named in the stale line so the operator judges the age
   *  against their own day rather than being handed arithmetic. */
  stockCheckedAt?: Date
  categoryStocks: CategoryStock[]
  categoryConfigs: Record<string, { secs: number; batch: number }>
  categoryAllowNotes: Record<string, boolean>
  orders: Order[]
  waitMinutes: number
  token: string
  pin: string
  todayEvent: EventRecord | null
  categoryOrder: string[]
  itemCategoryMap: Record<string, string>
  // WIDENED to accept the third `opts` argument (duration/action), never narrowed. The only caller
  // (app/dashboard/[token]/page.tsx) already passes useToasts' own showToast, so this changes nothing at
  // the call site — it stops the local type from hiding options the real function has always had.
  // Needed by the PAYMENT NOT RECORDED toast below, which must outlive the 3.5s default.
  showToast: (msg: string, type?: 'success' | 'error', opts?: { duration?: number }) => void
  onOrderPlaced: (optimistic?: Order) => void
  /** demo-kitchen-3 (7 December 2026): the new order's key, the moment it is placed — the demo walkthrough adds it to the
   *  orders its board shows (lib/demo-walk). Optional; nothing else passes it, so an operator's panel is unchanged. */
  onOrderKey?: (orderKey: string) => void
  onOpenEvent?: (eventId: string) => void
  requestEventPickerOpen?: boolean
  onEventPickerOpened?: () => void
  onEventChange?: (eventId: string) => void
  controlledEvent?: EventRecord | null
  /** events-overlap-2: the dashboard's own event list (the one it polls) and its order counts. When passed, the picker
   *  lists THESE — started, then approved, then "Needs approval" — with each row's order count and the "possible
   *  duplicate" tag. Absent → the panel's own fetch, as before. */
  events?: EventRecord[] | null
  orderCounts?: Record<string, number> | null
  /** events-overlap-2: an UNAPPROVED event was tapped in the picker, or the server refused a walk-up because its event
   *  is not approved. The dashboard opens its approve dialog; the panel never selects an unapproved event itself. */
  onRequestApprove?: (eventId: string) => void
  /** events-create-2: "Create event now" — in the picker only (top or bottom, per the dashboard; events-create-4 took it
   *  out of the no-event box). Absent → no create button (a demo). The label and disabled note come from the dashboard. */
  createEvent?: { position: 'top' | 'bottom'; label: string; disabled?: boolean; note?: string | null; onClick: () => void } | null
  /** EVENT-SWITCH GATE (Option A): offline, only events whose data was loaded this session are switchable.
   *  isOffline false / isEventLoaded absent → no gating (online = every event switchable as today). */
  isOffline?: boolean
  /** OFFLINE advisory capacity for the active event, from the dashboard's SW-cached /api/dashboard inputs +
   *  the shared offlineOccupancy fold. The panel derives its capacityInputs/slots from this when its own
   *  /api/slots fetch is unavailable (offline) → advisory traffic lights instead of bare times, draining live
   *  as offline orders queue. Scoped by eventId (only the active event is cached offline). */
  offlineCapacity?: {
    eventId: string
    slots: Slot[]
    productionSlotUnits: Record<string, Record<string, number>>
    kitchenCapacity: number | null
    intervalMins?: number
    capacityWindowMins: number
    eventStartMins: number
    catConfigs: Record<string, { secs: number; batch: number }>
    /** P1/P3: the cached cooking reservations and the per-truck switch, as /api/dashboard sent them. */
    reservations?: EngineReservation[]
    batchReservations?: boolean
  } | null
  isEventLoaded?: (eventId: string) => boolean
  /** Always-mounted tab pattern (manual s.22): panel stays mounted, data effects
   *  only run while the tab is visible. Basket state survives tab switches. */
  isActive?: boolean
  /** DEMO: lock the EVENT controls (Change / Start / Restart) — SHOW them, but clicking opens the parent's
   *  explainer instead of mutating. Order submit + stock stay fully live (the demo's central loop). */
  isDemo?: boolean
  onLockedEventAction?: () => void
  /** The VAN's buzzer rack size, resolved server-side (lib/buzzer.ts). Null ⇒ this van has no buzzers
   *  and every buzzer affordance in this panel is absent — the confirm bar is byte-identical to before. */
  buzzerCount?: number | null
  /** loyalty-3: opens the dashboard's Loyalty panel (for one customer when given). Absent = loyalty not available → no loyalty line. */
  onOpenLoyalty?: (target: { cardId?: string; email?: string; phone?: string } | null) => void
  /** RESOLVED per-event prompt (event override ?? van-has-buzzers). Gates ONLY the after-order prompt;
   *  the during-entry button is gated on buzzerCount alone, because assigning by hand is always valid. */
  buzzerPromptEnabled?: boolean
  /** 🔴 THE DASHBOARD'S OWN `saveBuzzer`, PASSED DOWN — not a second mechanism.
   *  This path used a raw `fetch`, so offline the buzzer number was silently LOST: a pager already in a
   *  customer's hand, with no record anywhere and nothing to re-derive it from. Reusing saveBuzzer gets
   *  the whole treatment for free — gatedAction(kind:'buzzer'), the durable outbox, the optimistic
   *  pendingWritesRef guard, planOptimisticBuzzer's full local effect (this order gains the number, any
   *  other order holding it loses it), and the queued-only `replay`/`placedAt` that lets the server
   *  arbitrate a two-device conflict on placed_at instead of last-writer-wins.
   *  ⚠️ Optional so the demo dashboard and any future caller that has no buzzers render unchanged. When
   *  absent this path is simply not offered — it is never silently downgraded back to a raw fetch. */
  onSaveBuzzer?: (orderKey: string, buzzerNumber: number | null) => Promise<void>
  /**
   * `truck_vans.takes_cash` for the van running this event (5 October 2026).
   *
   * 🔴 THE RAW NULLABLE VAN VALUE, NOT A RESOLVED BOOLEAN — it is an INPUT to `resolvePaidStep`,
   * which is the one place `event ?? type ?? van ?? truck` lives. A resolved boolean here would be a
   * second copy of that chain on the busiest screen in the product.
   * ⚠️ `null`/omitted ⇒ this van follows `trucks.takes_cash`, which is every van before 20261012 is
   * applied — so an un-passed prop renders exactly today's Cash/Card split.
   */
  vanTakesCash?: boolean | null
}

// ─── SCROLL LAYOUT (trucks.add_order_layout === 'scroll', V11.15) ─────────────────────────────────
// One continuous item list with sticky category headings. Nothing here runs for a truck on 'tabs' —
// the component is not mounted at all, so the default path has no code from this block in it.
//
// ── 🔴 THE CHIP BAR AND THE WHOLE SCROLL-SPY WERE REMOVED, 14 August 2026 ───────────────────────────
// Scroll mode used to render the tabs bar's chips as a jump-list with a scroll-spy: tap to scroll,
// scroll to re-highlight. That is gone. In scroll mode there are NO category buttons — navigation is
// scrolling — and the STICKY HEADING is the whole positional signal.
// ⚠️ SO THE HEADING'S PIN IS NOT DECORATION, IT IS THE FEATURE. The bar was the pinned element that
// told an operator which category they were in; taking it away without a pinned heading would leave a
// long list with no answer to "where am I". Do not un-stick the heading without putting something else
// pinned in its place.
// ⚠️ EVERYTHING THE CHIPS NEEDED WENT WITH THEM, deliberately, rather than being left running against
// nothing: the tap-lock and its safety timer, the arrival / touchstart / wheel / scrollend releases,
// the rAF-throttled spy, the scroller resolution (nearestScrollParent), the reduced-motion check, the
// measured bar height, the section ref map and the active-category state. The scroll listener was the
// SPY'S OWN — it was attached by this component, called only the spy and the lock release, and was
// shared with nothing else on this panel — so removing it removes no other behaviour.
// The tabs layout keeps its own chip bar, untouched, in the main component below.

/**
 * Sticky-headed sections for the continuous-scroll layout.
 *
 * 🔴 `cats` IS THE ONE ARRAY — the caller passes the same already-filtered `menuCats` the tabs layout
 * uses, which drops empty categories (Gusto's `Specials` holds 0 items and has never had a tab). With
 * the chips gone there is no second consumer to drift from, but the rule stands: never derive a
 * category list here.
 *
 * ⚠️ BOTH PANES MOUNT THIS AT ONCE. The tablet split is `hidden md:flex` and the phone column is
 * `md:hidden`, so at any width one instance is inside a `display:none` subtree. That instance now has
 * no state, no refs, no effects and no listeners, so it costs a render and nothing else.
 */
function ScrollMenuSections({ cats, categoryStocks, renderCategory }: {
  cats: string[]
  categoryStocks: CategoryStock[]
  renderCategory: (cat: string) => React.ReactNode
}) {
  const t = useT('addOrder')
  return (
    <div>
      {cats.map(cat => {
        const closed = categoryStocks.find(s => s.category === cat)?.available === false
        return (
          <section key={cat} className="mb-4">
            {/* 🔴 STICKY AT `top-0` — THE TOP OF THE SCROLLING PANE, which is now the whole pinned
                stack inside it. It used to pin at the measured chip-bar height; with the bar gone
                there is nothing above it in the scroller, so the offset is 0 and the measurement it
                needed is gone with it. The event banner and the deals button sit OUTSIDE this
                scroller (they are the pane's `shrink-0` header in scroll mode), so they cannot
                overlap it.
                Sticky is scoped to this <section>, so each heading releases as its own category ends
                and the next takes over — the standard nested-sticky behaviour, and the only thing
                telling the operator where they are now that the chips are gone.
                ⚠️ COLOUR, SIZE, WEIGHT AND TRACKING ARE UNCHANGED: text-xs, font-black, uppercase,
                tracking-wide, text-orange-600, `py-1.5`, the translucent backdrop. 🔴 THE `-mx-1 px-1`
                THIS LINE USED TO NAME IS GONE — see the block immediately above the element for why it
                was the horizontal-overflow defect, and note that the pair CANCELLED, so removing both
                left the text where it was.
                z-10 (was z-[9], which existed solely to slide UNDER the chip bar's z-10).
                ⚠️ `bg-slate-50/95`, NOT `bg-white/95` — IT MUST MATCH THE PANE, NOT CONTRAST WITH IT.
                The app shell is `bg-slate-50` (app/dashboard/[token]/page.tsx) and neither pane sets a
                background, so the scroller behind this band is slate-50. A white band drew as a bright
                stripe across a grey pane at every heading — reported on Tikka Tonic. The item tiles are
                ALSO `bg-slate-50`, so they read by their border rather than their fill; the heading has
                no border and would have been the only white thing on the pane.
                ⚠️ STILL 95% + backdrop-blur, NOT transparent: it is sticky, so items scroll UNDERNEATH
                it and it has to occlude them. Matching the pane is what makes that invisible. */}
            {/* ── 🔴 THE BLEED IS GONE — `-mx-1 px-1` REMOVED. THIS IS THE OVERFLOW. ─────────────────
                This heading is the ONLY element in the whole one-page branch that is WIDER THAN ITS
                CONTAINING BLOCK: `-mx-1` pushed it 4px past each edge of a parent chain with NO
                horizontal padding to absorb it (section -> ScrollMenuSections root -> the
                `overflow-y-auto pb-24` scroller, none of which sets `px-`). A box with overflow on
                one axis computes the OTHER to `auto`, so that scroller became scrollable
                HORIZONTALLY by exactly those 8px. 🔴 THE PREVIOUS PASS EXONERATED THIS ON THE BOX
                MODEL — "<main>'s px-4 absorbs it" — WHICH IS THE WRONG PARENT. What has to absorb a
                negative margin is the box that establishes the width, not an ancestor several
                levels up outside the scroller.
                🔴 AND THE CUSTOMER ORDER PAGE PROVES IT, BECAUSE IT DOES THE SAME THING AND WORKS:
                its sticky subcategory heading carries a BIGGER bleed (`-mx-2 px-2 sm:-mx-4 sm:px-4`)
                and its own comment says that tracks "the card's `px-2 sm:px-4` so the band spans the
                padding and no further". Matched. Ours was not. The negative margin was never the
                defect — an UNMATCHED one inside a scroll container is.
                ⚠️ NOTHING ELSE CHANGES. The text still starts at the same x — it was `-4px` margin
                plus `4px` padding, which cancelled — and the band still spans the FULL width of the
                items it occludes, because that width is the container it now ends at. It is 4px
                narrower on each side than it was, and that 4px was outside the panel.
                🔴 STICKY IS UNTOUCHED: `sticky top-0 z-10` stays, the headings still pin and still
                release per section. No `overflow-x-hidden` anywhere — the width is removed, not
                hidden. */}
            <div className="sticky top-0 z-10 py-1.5 bg-slate-50/95 backdrop-blur-sm flex items-center gap-2">
              {/* 🔴 orange-600 — THE SAME VALUE AS THE PRIMARY BUTTONS' FILL, AND IT IS A DELIBERATE,
                  SIGHTED DECISION BY THE OPERATOR. DO NOT "CORRECT" IT TO 700.
                  This shipped as orange-700 first, on the contrast reasoning in lib/ui-tokens.ts (orange
                  TEXT on white is 700 there, because 600 as text is the same 3.59:1 as white-on-600).
                  Measured on white, from the Tailwind v4 OKLCH palette this project uses unmodified:
                    orange-600  #f54900  3.59:1  — below the 4.5:1 WCAG AA floor for normal text
                    orange-700  #ca3500  5.23:1  — passes
                  At text-xs (12px) this is NORMAL text, not large (large = 18.66px bold / 24px), so the
                  3:1 large-text allowance does not apply, and the slate-500 this replaced was 4.77:1.
                  ⚠️ SO THIS IS A KNOWN AA SHORTFALL, ACCEPTED ON PURPOSE. 700 was rejected on sight —
                  it read as a different, muddier colour rather than as the brand orange.
                  ⚠️ THE CHIP IT WAS MATCHED TO NO LONGER EXISTS IN THIS LAYOUT (the chips were removed
                  14 August 2026), so the "matches the active chip" half of that reasoning is now only
                  historical — it still matches the primary buttons, which is why it stands. Worth
                  re-weighing against the AA numbers above if this is ever revisited.
                  ⚠️ IT DIVERGES FROM ORANGE_OUTLINE (lib/ui-tokens.ts), which uses text-orange-700 for
                  orange text on white. That token is NOT changed by this: it governs BUTTON labels. */}
              <p className="text-xs font-black uppercase tracking-wide text-orange-600">{cat.charAt(0).toUpperCase() + cat.slice(1)}</p>
              {closed && <span aria-hidden>🔒</span>}
            </div>
            {/* The per-category closed notice rides WITH its section here. In tabs there is one banner
                for the one visible category; in a continuous list a single banner could not say which
                category it meant. */}
            {closed && (
              <div className="mb-2 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
                <span aria-hidden>🔒</span>
                <span>{t('catClosed', { cat: cat.charAt(0).toUpperCase() + cat.slice(1) })}</span>
              </div>
            )}
            {renderCategory(cat)}
          </section>
        )
      })}
    </div>
  )
}

// ─── component ───────────────────────────────────────────────────────────────

/** Shared frozen default so an absent prop does not mint a new Map on every render. */
const EMPTY_CONSUMED: ReadonlyMap<string, number> = new Map()
// ── STABLE EMPTIES (18 September 2026) ────────────────────────────────────────────────────────────
// `?? []` and `?? {}` inside a component body mint a NEW object on every render, which silently defeats
// every useMemo downstream that lists the value as a dependency — the memo's deps compare unequal, so it
// recomputes on every keystroke. These are the one shared instance each, so the fallback branch is
// referentially stable. They are never mutated.
const EMPTY_SLOTS: Slot[] = []
const EMPTY_CAT_CONFIGS: Record<string, { secs: number; batch: number }> = {}

export function AddOrderPanel({
  truck, truckMenu, menuGroups,
  itemStocks, categoryStocks, categoryConfigs, categoryAllowNotes, stockStatus = 'live', stockCheckedAt,
  offlineConsumedByItem = EMPTY_CONSUMED, offlineConsumedByCat = EMPTY_CONSUMED,
  orders, waitMinutes, token, pin, todayEvent,
  categoryOrder, itemCategoryMap,
  showToast, onOrderPlaced, onOrderKey, onOpenEvent,
  requestEventPickerOpen, onEventPickerOpened,
  onEventChange, controlledEvent, events: eventsProp = null, orderCounts = null, onRequestApprove, createEvent = null,
  isOffline = false, offlineCapacity = null, isEventLoaded,
  isActive = true,
  isDemo = false, onLockedEventAction,
  buzzerCount = null, buzzerPromptEnabled = false, onSaveBuzzer, vanTakesCash = null,
  onOpenLoyalty,
}: AddOrderPanelProps) {
  // 🔴 THE TRUCK'S CURRENCY — this order does not exist yet (/api/dashboard's truck.money). The panel
  // provides it to its leaves (the basket lines, the price editor, the deals modal) as well.
  const amount = (major: number) => formatMajorOrBare(major, truck.money, 'add order')
  const t = useT('addOrder')
  const tDeals = useT('deals')   // deals-1: a deal pick's count
  const tDash = useT('dashboard')   // loyalty-3: the loyalty line's words
  const tCard = useT('orderCard')   // loyalty-3: the LOYALTY badge on the free dish
  const tOrder = useT('order')      // loyalty-rewards-2: "{reward} (loyalty reward)" above the total, as the customer's checkout shows it
  const tRequired = useT('manageExtras')   // delivery-7: "Required" under a missing delivery box
  const appLocale = useAppLocale()   // languages-1: the modifier rule hints in the truck's language
  // languages-1: the fit suffix and the "Can't be ready" popup in the truck's language — the engine modules stay import-free and
  // take the words from here (`addOrder.fitSuffix`, `addOrder.fitMessage`).
  const fitSuffixWords = (hasLabel: boolean) => t('fitSuffix', { hasLabel: hasLabel ? 'yes' : 'no' })
  const fitWords = (key: string, values?: Record<string, string>) => t(key as never, values as never)
  // /api/dashboard/action's refusals, worded from their code (errorsKitchen) — US polish batch, 19 October 2026.
  const tErr = useT('errorsKitchen')
  // event-once-1: "Change event" in the event actions row — the Manage event menu's own words (kitchenModals.actions.changeEvent).
  const tModals = useT('kitchenModals')

  // ── order state ─────────────────────────────────────────────────────────────
  const [manualName, setManualName] = useState('')
  const [manualEmail, setManualEmail] = useState('')
  const [manualPhone, setManualPhone] = useState('')
  const [manualNotes, setManualNotes] = useState('')
  // ── loyalty-3: THE LOYALTY LINE under the email and phone fields (only inside the open "Email / phone / notes" section) ──────────
  // Looked up as soon as a valid email OR phone number is typed (debounced; dashboard action loyalty_lookup — never creates anything).
  // "Use it" adds the reward dish at 0 with the LOYALTY badge (or makes one already in the basket free); the server re-decides the
  // reward from the customer's own card when the order is placed (app/api/dashboard/action 'manual').
  const [loyaltyAnswer, setLoyaltyAnswer] = useState<LoyaltyLookup | null>(null)
  const [contactOpen, setContactOpen] = useState(false)   // loyalty-polish-1: is "+ Add email / phone / notes" open (its summary row changes when closed)
  // loyalty-rewards-1: in use; `added` = the basket line Use put in (the one covered dish) — Undo takes that unit back out
  const [loyaltyUsed, setLoyaltyUsed] = useState<{ rewardId: string; label: string; added: string | null } | null>(null)
  const [manualSlot, setManualSlot] = useState('')
  // Operator Add Order: which top-level category tab is selected (null ⇒ default to the first).
  const [activeMenuCat, setActiveMenuCat] = useState<string | null>(null)
  const [manualItems, setManualItems] = useState<BasketItem[]>([])
  const [appliedDeals, setAppliedDeals] = useState<AppliedDeal[]>([])
  const [loading, setLoading] = useState(false)

  // ── event / slot state ──────────────────────────────────────────────────────
  const [manualEvent, setManualEvent] = useState<EventRecord | null>(todayEvent)

  // Seed THIS EVENT'S offline provisional counter so offline numbers continue from that event's highest
  // known order (orders 1-3 → offline N4) instead of restarting at 1 or continuing another event's run.
  // Native only; still monotonic — seedProvisionalSeq only ever RAISES, within this event's key.
  // 🔴 FILTERED TO `manualEvent`, AND THAT FILTER IS LOAD-BEARING. The `orders` prop is the dashboard's
  // UNSCOPED list (page.tsx passes `orders`, not `eventOrders`), so seeding an event's key from all of
  // them would carry the highest number across every event straight back in — exactly the defect the
  // per-event key exists to remove. No event selected ⇒ nothing to seed from, so the no-event key is
  // left alone rather than seeded with a foreign maximum.
  // 🔴 DECLARED HERE, BELOW `manualEvent`, NOT WITH THE OTHER EFFECTS ABOVE. The dep array is evaluated
  // during render, so referencing `manualEvent` from its old position (above the useState) would be a
  // TDZ ReferenceError on every render, not a stale value.
  // id letter prefix is stripped ("N5"→5, "4"→4).
  useEffect(() => {
    if (!isNativeApp()) return
    if (!manualEvent?.id) return
    const highest = orders
      .filter(o => o.event_id === manualEvent.id)
      .reduce((m, o) => Math.max(m, parseInt(String(o.id).replace(/^\D+/, ''), 10) || 0), 0)
    void seedProvisionalSeq(manualEvent.id, highest)
  }, [orders, manualEvent])
  const [apiSlots, setApiSlots] = useState<Slot[]>([])   // raw /api/slots; `manualSlots` below derives the offline fallback
  // Event timezone from /api/slots (default London); ASAP + isSlotPast derive in this tz.
  // 🔴 THE TRUCK'S ZONE (Phase 2B; was a fixed London), then whatever /api/slots answers — the same zone.
  const [eventTz, setEventTz] = useState(() => timeSettingsOr(truck.time, 'add order').timeZone)
  /** The truck's display settings — how every time and date on this panel reads (GB: as before). */
  const panelTime = timeSettingsOr(truck.time, 'add order')
  // Live 30s tick → re-render so manualAsapSlot + the dropdown's isSlotPast re-evaluate as the clock
  // advances even without a refetch (a just-passed slot drops out automatically). Value unused — the
  // re-render it triggers is the point.
  const [, setNowTick] = useState(0)
  const [apiQueueByCat, setApiQueueByCat] = useState<Record<string, number>>({})
  // Engine inputs from /api/slots so the dot/modal can recompute basket-inclusive
  // tones with the SAME buildSlotAvailability the server traffic-light uses.
  type ApiCapacityInputs = { reservations?: EngineReservation[]; batchReservations?: boolean;
    productionSlotUnits: Record<string, Record<string, number>>
    kitchenCapacity: number | null
    capacityWindowMins?: number
    /** The TRUCK interval the grid was built on, from /api/slots (operator) or the offline snapshot. */
    intervalMins?: number
    eventStartMins: number
    eventEndMins: number | null
    earliestCollectionMins: number
    date: string
    nowMins: number
    windowSecs: number
  }
  /** One /api/slots response body, as fetchFreshSlots returns it and applyFreshSlots consumes it. */
  type FreshSlotsBody = { slots?: Slot[]; queueByCat?: Record<string, number>; capacityInputs?: ApiCapacityInputs | null
    catConfigs?: Record<string, { secs: number; batch: number }>; tz?: string
    /** delivery-1: the event's delivery half-hour counts — only sent for a truck with delivery on. */
    deliveryWindows?: DeliveryWindows | null }
  const [apiCapacityInputs, setApiCapacityInputs] = useState<ApiCapacityInputs | null>(null)
  // delivery-1: the delivery half-hour counts from /api/slots (absent ⇒ no limits known; the server re-checks under the lock anyway).
  const [deliveryWindows, setDeliveryWindows] = useState<DeliveryWindows | null>(null)
  // Server catConfigs from /api/slots — the SAME complete object the customer page feeds the
  // engine. It carries countsToCapacity (mapped from counts_toward_capacity at /api/slots:155);
  // the flag-less `categoryConfigs` prop does NOT, which is why instant items never counted on
  // the operator path. Typed {secs,batch} (countsToCapacity is optional on CatConfig and read at
  // runtime), identical to the customer page's serverCatConfigs.
  const [apiCatConfigs, setApiCatConfigs] = useState<Record<string, { secs: number; batch: number }>>({})
  // ── EFFECTIVE inputs: authoritative /api/slots when present, else the dashboard's cached ADVISORY
  //    offlineCapacity for THIS event (offline / pre-first-fetch). All consumers below read these derived
  //    consts unchanged, so the offline fallback flows everywhere AND drains live as offlineCapacity re-folds.
  const offlineForThisEvent = offlineCapacity && (!manualEvent || offlineCapacity.eventId === manualEvent.id) ? offlineCapacity : null
  const manualSlots: Slot[] = apiSlots.length ? apiSlots : (offlineForThisEvent?.slots ?? EMPTY_SLOTS)
  // 🔴 MEMOISED (18 September 2026), AND THE VALUE IS UNCHANGED. The offline branch built a fresh object
  // literal on EVERY render, so `capacityInputs` was never referentially equal to itself and the three
  // memos that depend on it — slotIndicators, manualFitWhy, manualPlacement — recomputed on every
  // keystroke while offline. Measured worst case for manualFitWhy alone on a full 15-hour, 5-minute,
  // three-category board: 37 ms per recompute, well past a 16 ms frame. Online this was already stable
  // (apiCapacityInputs is state); this makes the offline path behave the same way. Same fields, same
  // order, same nulls — only its identity is now held across renders.
  const capacityInputs = useMemo(() => apiCapacityInputs ?? (offlineForThisEvent ? {
    intervalMins: offlineForThisEvent.intervalMins ?? 5,
    productionSlotUnits: offlineForThisEvent.productionSlotUnits,
    kitchenCapacity: offlineForThisEvent.kitchenCapacity,
    capacityWindowMins: offlineForThisEvent.capacityWindowMins,
    eventStartMins: offlineForThisEvent.eventStartMins,
    reservations: offlineForThisEvent.reservations ?? [],            // P1/P3 — absent from an older cache ⇒ today
    batchReservations: offlineForThisEvent.batchReservations === true,
    eventEndMins: null, earliestCollectionMins: 0, date: '', nowMins: 0, windowSecs: 0,   // unused by the panel
  } : null), [apiCapacityInputs, offlineForThisEvent])
  const serverCatConfigs = Object.keys(apiCatConfigs).length ? apiCatConfigs : (offlineForThisEvent?.catConfigs ?? EMPTY_CAT_CONFIGS)
  // ── 🔴 AN EVENT THAT RUNS PAST MIDNIGHT — THE ENGINE CLOCK (17 October 2026, lib/event-window.ts) ────────────────
  // The capacity engine reads a slot as minute-of-day, so a 20:00–00:30 event's 00:15 would sit before its own 20:00.
  // Every engine call below is handed the event's times on the EXTENDED clock ("00:15" → "24:15") through `ec`, and
  // every time it hands back is turned canonical again (`ec.from`) before it is shown, stored or looked up. For any
  // other event `ec` is the identity and these are the very objects the engine was given before.
  const ec = useMemo(() => engineClock(manualEvent?.start_time, manualEvent?.end_time), [manualEvent?.start_time, manualEvent?.end_time])
  const toEngineSlots = useCallback(<S extends { collection_time: string; production_slot?: string; production_window_key?: string }>(list: S[]): S[] => (ec.overnight
    ? list.map(sl => ({ ...sl, collection_time: ec.to(sl.collection_time),
        ...(sl.production_slot ? { production_slot: ec.to(sl.production_slot) } : {}),
        ...(sl.production_window_key ? { production_window_key: ec.to(sl.production_window_key) } : {}) }))
    : list), [ec])
  const toEngineReservations = useCallback((list: EngineReservation[]): EngineReservation[] => (ec.overnight ? list.map(r => ({ ...r, slot: ec.to(r.slot) })) : list), [ec])
  /** The engine's now-clamp: now on the event's timeline once it has begun (or, for any other event, now-mins on its
   *  own date), else -Infinity — the SAME rule as before for every event that does not cross midnight. */
  const fitNowClamp = useCallback((ev: { event_date: string } | null): number => {
    if (ev && ec.overnight) { const n = nowOnEvent(ev.event_date, eventTz); return n >= 0 ? n : Number.NEGATIVE_INFINITY }
    return ev?.event_date === getLocalDateInTz(eventTz) ? getNowMinsInTz(eventTz) : Number.NEGATIVE_INFINITY
  }, [ec, eventTz])
  const [showEventPicker, setShowEventPicker] = useState(false)
  /** events-overlap-2: the event picked while the STARTED one is selected — waiting on "Switch to {event}?". */
  const [switchTarget, setSwitchTarget] = useState<EventRecord | null>(null)
  const [upcomingEvents, setUpcomingEvents] = useState<EventRecord[]>([])
  // ── 🔴 liveEvent — THE FRESH VERSION OF WHICHEVER EVENT manualEvent NAMES (V9.6) ─────────────────
  // THE BUG THIS CLOSES: manualEvent is a PRIVATE COPY, seeded once by `useState(todayEvent)`. Its
  // re-sync effect is keyed on `controlledEvent?.id` AND early-returns when the id matches, so a change
  // to a field on the SAME event (a paid-step or cash override toggled in dashboard Settings) never
  // reached it. The panel is hidden via CSS and never unmounted — deliberately, so the basket survives
  // a tab switch — so only a full page refresh ever refreshed the copy.
  // Two fields had already been patched through that hole one at a time (`status` had its own effect);
  // this was the third. So: stop copying VALUES, and read them live.
  //
  // ⚠️ IDENTITY vs VALUES — the distinction the whole fix turns on:
  //   • manualEvent still decides WHICH event the order is for. Unchanged. It is how an operator takes a
  //     phone pre-order for Saturday while looking at Friday, and it is what keeps the basket alive.
  //   • liveEvent is the SAME event, with FRESH FIELDS. It never changes which event is selected.
  // 🔴 Resolving against controlledEvent alone would be WRONG: the payment is recorded against the event
  // the ORDER is for, so a settings lookup must follow manualEvent's identity, not the dashboard's.
  //
  // Precedence, freshest first:
  //   1. controlledEvent when it names the same event — the parent re-fetches it via fetchAll() on every
  //      poll and after every settings save, so it is the only genuinely live source here.
  //   2. this panel's own upcomingEvents entry — fetched when the event picker loaded. Fresher than the
  //      mount-time copy for an event the operator picked later.
  //   3. manualEvent itself — right identity, possibly stale fields. Never null-ier than before.
  // ⚠️ CASE 2/3 CAN STILL BE STALE, and there is no live source for them in this component:
  // `upcomingEvents` here is LOCAL STATE (fetched once when empty), not a prop. This does not affect the
  // reported bug — the operator toggling a setting is on the dashboard's active event, which is case 1 —
  // but if a non-active event's settings ever need to be live, the fix is to pass the PARENT's
  // upcomingEvents down as a prop rather than to add another sync effect.
  const liveEvent: EventRecord | null = !manualEvent
    ? (controlledEvent ?? null)
    : (controlledEvent?.id === manualEvent.id ? controlledEvent : null)
      ?? upcomingEvents.find(e => e.id === manualEvent.id)
      ?? manualEvent
  const [eventsLoading, setEventsLoading] = useState(false)
  // True once a fetch has SUCCEEDED at least once — so "No events" only shows
  // after a confirmed-empty load, never on cold start or a failed fetch (S5).
  const [eventsLoaded, setEventsLoaded] = useState(false)

  // ── item modifier modal ─────────────────────────────────────────────────────
  const [itemModal, setItemModal] = useState<{ item: MenuItem; modGroups: ModifierGroup[]; editCartKey?: string } | null>(null)
  const [modalMods, setModalMods] = useState<{ name: string; price: number; allergens?: string[]; dietary?: string[] }[]>([])
  const [modalNotes, setModalNotes] = useState('')

  // ── deal modal ──────────────────────────────────────────────────────────────
  const [showDealsModal, setShowDealsModal] = useState(false)
  const [activeDealBundle, setActiveDealBundle] = useState<Bundle | null>(null)

  // ── slot capacity confirmation ──────────────────────────────────────────────
  // Set only when the kitchen genuinely CAN'T produce the order by the chosen slot (per the
  // SAME engine the traffic-light/booking use). `reason` = a human sentence ("too soon to make
  // N Pizza by 18:05"). A slot the order fits selects silently — no nag.

  // ── BUZZERS (phase 1, online only) ──────────────────────────────────────────
  // manualBuzzer = the number chosen DURING entry (null = none). It rides into the insert payload, so
  // the number is on the row from the very first read rather than needing a second write.
  const [manualBuzzer, setManualBuzzer] = useState<number | null>(null)
  const [showBuzzerPicker, setShowBuzzerPicker] = useState(false)
  // The AFTER-ORDER PROMPT. Holds the just-placed order's identity while the blocking grid is up.
  // `resolve` is the promise handle submitManual awaits on — see the prompt block in submitManual.
  const [buzzerPrompt, setBuzzerPrompt] = useState<{ orderKey: string; orderId: string; resolve: () => void } | null>(null)
  const [savingPromptBuzzer, setSavingPromptBuzzer] = useState(false)

  // ── phone bottom sheet ──────────────────────────────────────────────────────
  const [showOrderSheet, setShowOrderSheet] = useState(false)
  // OVER-CAPACITY CONFIRMATION. Set at SUBMIT time (never at slot-select — that trigger was removed in
  // 448130f as operator friction and stays removed) when the fresh fit check fails. Holds everything the
  // modal renders; `override` carries the stock-override flag through the re-entry so accepting here
  // can't silently drop a stock decision the operator already made. Null ⇒ no modal.
  const [capacityConfirm, setCapacityConfirm] = useState<{
    slot: string
    /** 'filled' = the window got worse while they were building the order; 'over' = it already was, or
     *  this basket is what tips it; 'toosoon' = a LEAD failure, not a capacity one (see the copy). */
    variant: 'over' | 'filled' | 'toosoon'
    /** 🔴 THE WHOLE MESSAGE, BUILT FROM fitOrderBackward's `why` (18 September 2026) — the modal renders
     *  these strings and computes nothing. It replaces `bind`/`unitWord`/`windowFrom`/`contributors`/
     *  `thisOrderQty`, every one of which existed so the modal could RE-DERIVE figures the engine had
     *  already discarded. That is how it came to print "it would need 16" for two batches of 8. */
    message: FitMessage
    /** TRUE when the projection came from CACHED inputs because the device was offline. The modal says
     *  so: a stale check can MISS a breach (an order placed since the last poll is invisible to it), so
     *  the operator must know the answer is provisional rather than authoritative. */
    stale?: boolean
    override: boolean
    /** delivery-1b: 'delivery' = the DELIVERY half-hour is full (not kitchen capacity). Same modal, same two buttons; "Place it
     *  anyway" sets deliveryWindowAckRef and re-submits WITH the kitchen fit check still to run. */
    kind?: 'delivery'
  } | null>(null)

  // ── 🔴 ANDROID HARDWARE BACK — AND THIS IS THE SURFACE THAT HOLDS UNFINISHED WORK ──────────────
  // ORDERED INNERMOST FIRST. Every entry below dismisses EXACTLY what tapping outside that overlay
  // already does today, so back is not a new way to lose anything — it is the existing dismissal
  // reached by a different gesture.
  //
  // 🔴 THE BASKET IS NEVER TOUCHED. Closing the order sheet returns to the menu with every line
  // intact; closing the item modal discards only the modifiers chosen for THAT item, which is what
  // its own backdrop tap already does (`onClick={() => setItemModal(null)}` on that overlay).
  // Nothing here clears `manualItems`, and no entry submits anything.
  // ⚠️ `capacityConfirm` is a DECISION modal — dismissing it is the CANCEL arm, never the "place it
  // anyway" arm. Back must never become a way to commit an order past a capacity warning.
  // ⚠️ DECLARED HERE, BELOW ALL FOUR useState CALLS, AND THAT IS LOAD-BEARING: the array is built
  // during render, not inside a closure, so a placement above any of them is a temporal-dead-zone
  // error. tsc caught exactly that on the first attempt.
  useAndroidBack([
    [!!capacityConfirm, () => setCapacityConfirm(null)],
    [!!itemModal, () => setItemModal(null)],
    [showEventPicker, () => setShowEventPicker(false)],
    [showOrderSheet, () => setShowOrderSheet(false)],
  ])

  // ── derived ─────────────────────────────────────────────────────────────────
  // `manualEvent` passed: an overnight event's past-midnight slots are the next day's (lib/event-window.ts).
  const manualAsapSlot = getAsapSlot(manualSlots, manualEvent?.event_date, eventTz, manualEvent)
  const availableDeals = (truckMenu?.bundles || []).filter(b => b.available)

  // ── loyalty-rewards-1: WHICH LINE IS FREE — the shared rule (lib/loyalty/free-item.ts) the server re-runs when the order is placed:
  // covered dishes only, never a deal's or a hand-priced line, valued at the line's price with its chosen size (extras left out), the
  // line that saves the most (the cap when it's lower). Re-picked whenever the basket changes.
  const freePick = useMemo(() => {
    const r = loyaltyAnswer?.state === 'found' ? loyaltyAnswer.ready : null
    if (!r || r.type !== 'free_item') return null
    const dp = minorDigits(truck.money?.currency ?? 'GBP')
    const mi = (v: number) => Math.round((Number(v) || 0) * 10 ** dp)
    return pickFreeItem(manualItems.map(i => {
      const choice = choiceOptionNames(truckMenu?.items.find(m => m.name === i.name)?.modifierGroups)
      const extras = (i.modifiers || []).filter(m => !choice.has(m.name)).reduce((t0, m) => t0 + mi(m.price), 0)
      return { key: i.cartKey || i.name, name: i.name, quantity: i.quantity, itemMinor: Math.max(0, mi(i.unit_price) - extras), excluded: i.price_override != null || i.loyalty === true }
    }), r.covered, r.capMinor)
  }, [loyaltyAnswer, manualItems, truckMenu, truck.money?.currency])
  const freeOn = !!loyaltyUsed && !!freePick
  const freeSaving = freeOn ? freePick!.savingMinor / 10 ** minorDigits(truck.money?.currency ?? 'GBP') : 0
  // loyalty-rewards-2: a MONEY-OFF reward (its own amount, or a free item with nothing it covers left on the menu — `fallback`) is used
  // here as online: a fixed discount, never more than the food (calculateOrderTotal caps it; the server works it out again).
  const offReady = loyaltyAnswer?.state === 'found' && loyaltyAnswer.ready?.type === 'amount_off' && (loyaltyAnswer.ready.amountMinor ?? 0) > 0
    ? loyaltyAnswer.ready : null
  const offOn = !!loyaltyUsed && !!offReady && loyaltyUsed.rewardId === offReady.rewardId
  const offDiscount = useMemo(() => offOn && offReady
    ? { code: 'LOYALTY', type: 'fixed' as const, value: offReady.amountMinor! / 10 ** minorDigits(truck.money?.currency ?? 'GBP') } : null,
  [offOn, offReady, truck.money?.currency])
  const calculation = useMemo(() => calculateOrderTotal(
    manualItems.flatMap(item => {
      const line = { name: item.name, price: item.unit_price, quantity: item.quantity }
      if (!freeOn || freePick!.key !== (item.cartKey || item.name)) return [line]
      return [...(item.quantity > 1 ? [{ ...line, quantity: item.quantity - 1 }] : []), { ...line, price: Math.max(0, item.unit_price - freeSaving), quantity: 1 }]
    }),
    appliedDeals,
    truckMenu?.items || [],
    offDiscount,
  ), [manualItems, appliedDeals, truckMenu, freeOn, freePick, freeSaving, offDiscount])

  const { itemsTotal: manualItemsSubtotal, dealSavings, total: manualTotal, discountAmt: manualDiscountAmt } = calculation

  // In-progress basket as items-by-category INCLUDING deal constituents (deals[].slots),
  // mirroring the customer page. ONE conversion, reused by the ASAP estimate (#2), the
  // tail-completion slot (#3), and the capacity fit-check — so the deal's cookable items
  // are counted everywhere. Instant categories land here too but are ignored downstream
  // (projection: secs 0; fit-check: no rateByCat entry).
  const basketByCat = useMemo(() => {
    const itemCatMap: Record<string, string> = {}
    ;(truckMenu?.items || []).forEach(i => { itemCatMap[i.name] = (i.category || DEFAULT_CATEGORY_KEY).toLowerCase() })
    const byCat: Record<string, number> = {}
    manualItems.forEach(i => { const c = itemCatMap[i.name] || DEFAULT_CATEGORY_KEY; byCat[c] = (byCat[c] || 0) + i.quantity })
    appliedDeals.forEach(d => Object.values(d.slots || {}).filter(Boolean).forEach(name => {
      const c = itemCatMap[String(name)] || DEFAULT_CATEGORY_KEY; byCat[c] = (byCat[c] || 0) + 1
    }))
    return byCat
  }, [manualItems, appliedDeals, truckMenu])

  // Single formula for both pre-event and live: queue from API, new items from basket.
  // Base time = max(now, eventStart) so pre-event orders anchor to event start correctly.
  const queueAware = useMemo(() => {
    if (!manualItems.length && !appliedDeals.length) return { readyTime: '', minsFromNow: 0 }
    const newByCat = basketByCat
    // Prep (kitchen-set) + operator extra-wait is the truth — NO phantom +120s buffer.
    // (waitMinutes is the deliberate operator control; the max(30,…) floor stays in the helper.)
    const totalSecs = calcQueueAwareReadySecs(newByCat, apiQueueByCat, categoryConfigs, waitMinutes * 60)
    if (totalSecs === 0) return { readyTime: '', minsFromNow: 0 }
    // Unified ASAP formula (manual s.6): max(now + totalSecs, eventStart + pushSecs).
    // - now + totalSecs: live-service term — full prep from now, nothing pre-prepped.
    // - eventStart + pushSecs: pre-prep term — batch 1 ready AT event start, this
    //   order's final batch lands (batches-1) cycles later. Empty queue ⇒ push 0 ⇒
    //   exactly event start (never eventStart + prep, per the manual rule).
    // Future date: now-term is today, so eventStart+push wins (queue-aware fix).
    // Today pre-start: continuous crossover, queue-aware, old empty-queue behaviour.
    // Underway: base=now and totalSecs > pushSecs always, so now+totalSecs wins —
    // identical to the pre-fix path. No step at the event-start boundary.
    const base = getAsapBaseTime(manualEvent, eventTz)
    const t = new Date(Math.max(
      Date.now() + totalSecs * 1000,
      base.getTime() + calcQueuePushSecs(newByCat, apiQueueByCat, categoryConfigs) * 1000,
    ))
    return {
      readyTime: clockOfInstantInTz(t, eventTz),
      minsFromNow: Math.max(0, Math.ceil((t.getTime() - Date.now()) / 60000)),
    }
  }, [manualItems, appliedDeals, basketByCat, apiQueueByCat, manualEvent, categoryConfigs, waitMinutes, eventTz])

  // Dots + pick-slot indicator: per-window OVEN OCCUPANCY via the SHARED helper
  // (lib/slot-display) — the SAME projection→tone/label mapping the Edit Order picker
  // uses, so the two surfaces can never diverge. Keyed by collection_time. windowSecs
  // comes from the slot config (rate scaling, never 5).
  const slotIndicators = useMemo(() => {
    if (!capacityInputs || !manualSlots.length) return new Map<string, SlotIndicator>()
    // Engine clock in (ec), canonical keys out — lib/event-window.ts. Identity for any event not crossing midnight.
    const ind = buildSlotIndicators(
      toEngineSlots(manualSlots),
      ec.keysTo(capacityInputs.productionSlotUnits || {}),
      serverCatConfigs,
      capacityInputs.kitchenCapacity ?? null,
      capacityInputs.eventStartMins,
      categoryOrder,
      capacityInputs.capacityWindowMins ?? 5,
      capacityInputs.intervalMins ?? 5,
      toEngineReservations(capacityInputs.reservations ?? []),
      capacityInputs.batchReservations === true,
    )
    return ec.overnight ? new Map([...ind].map(([k, v]) => [ec.from(k), v] as const)) : ind
  }, [capacityInputs, manualSlots, serverCatConfigs, categoryOrder, ec, toEngineSlots, toEngineReservations])

  // The engine speaks in lowercase keys (orderItemsToQtyByCat lowercases every category); the operator
  // reads the truck's own spelling. `categoryOrder` and `itemCategoryMap` both carry menu_categories.name
  // as stored, so this inverts them once. Unknown key ⇒ the builder's own capitalising fallback.
  const catLabelFor = useMemo(() => {
    const m = new Map<string, string>()
    for (const name of categoryOrder) if (name) m.set(name.toLowerCase(), name)
    for (const name of Object.values(itemCategoryMap)) if (name && !m.has(name.toLowerCase())) m.set(name.toLowerCase(), name)
    return (cat: string) => m.get(cat) ?? ''
  }, [categoryOrder, itemCategoryMap])

  // ── B3: WHICH LISTED TIMES THIS ORDER WILL NOT FIT (18 September 2026) ────────────────────────────
  // 🔴 THE DOTS ABOVE ARE BASKET-AGNOSTIC AND ALWAYS WERE. buildSlotIndicators answers "how busy is this
  // window", which is the right question with an empty order and the WRONG one once there is a basket:
  // a green 18:45 can still be impossible for 9 pizzas. The customer picker has answered the basket-aware
  // question since Stage 3 (`unfittableSlots` in app/trucks/[slug]/order/page.tsx); the operator never
  // did, so the only way to discover it was to place the order and meet the popup. This is that same
  // memo, same engine, same inputs — the DOT IS UNTOUCHED, a label is appended beside it.
  // COST: one projectBackwardOccupancy plus one fitOrderBackward per listed time — ~43 fits for a
  // 17:00–21:00 five-minute grid, sub-millisecond in total (measured in scripts/add-order-fit-message.cjs)
  // — memoised on the basket, the grid and the capacity inputs, so typing a name recomputes nothing.
  // 🔴 NO DATA ⇒ NO LABEL. An empty map is returned when capacityInputs is absent (offline with no cached
  // grid, or a failed read). A label is a verdict; without inputs there is no verdict to report, and
  // "Not enough time" on a slot that fits fine would be worse than silence.
  const manualFitWhy = useMemo(() => {
    const out = new Map<string, FitWhy>()
    if (!capacityInputs || !manualSlots.length) return out
    if (!Object.keys(basketByCat).length) return out            // empty order ⇒ the list is unchanged
    // Engine clock in (ec) — lib/event-window.ts; the map stays keyed by the canonical slot.
    const units = ec.keysTo(capacityInputs.productionSlotUnits || {})
    const back = projectBackwardOccupancy(
      units,
      serverCatConfigs,
      capacityInputs.eventStartMins,
      capacityInputs.kitchenCapacity ?? null,
      capacityInputs.capacityWindowMins ?? 5,
      toEngineReservations(capacityInputs.reservations ?? []),
      capacityInputs.batchReservations === true,
    )
    // The SAME now-clamp rule the popup's fit and the customer page use.
    const nowClamp = fitNowClamp(manualEvent)
    for (const s of manualSlots) {
      if (s.is_grace) continue
      const fit = fitOrderBackward(
        back,
        readyToMins(ec.to(s.collection_time)),
        basketByCat,
        serverCatConfigs,
        capacityInputs.kitchenCapacity ?? null,
        capacityInputs.eventStartMins,
        capacityInputs.capacityWindowMins ?? 5,
        nowClamp,
        units[ec.to(s.collection_time)] || {},
        capacityInputs.batchReservations === true,
      )
      if (!fit.fits) out.set(s.collection_time, fit.why)
    }
    return out
  }, [capacityInputs, manualSlots, serverCatConfigs, basketByCat, manualEvent, ec, toEngineReservations, fitNowClamp])

  const slotIndicatorFor = (s: Slot): SlotIndicator =>
    slotIndicators.get(s.collection_time) ?? { tone: 'green', emoji: '🟢', label: '', overTotal: 0, occ: null, overlap: null, ownLabel: false }

  // ASAP "ready around" slot — the BASKET-AWARE earliest BACKWARD-FITTING slot (Stage 3):
  // the earliest collection slot whose cooking windows have room for this order, via the SAME
  // fitOrderBackward engine the picker/server use (no forward tail). The one place the
  // in-progress basket influences the display, and it now agrees with what the picker offers.
  const asapResult = useMemo(() => {
    if (!manualSlots.length || !capacityInputs) return { slot: manualAsapSlot, noFit: false }
    // 🔴 ASAP SEARCHES FROM THE FIRST OFFERABLE TIME, NOT THE FIRST `available` ONE (19 September 2026).
    // It used to start at `manualAsapSlot` = getAsapSlot(...), whose rule is "the first not-past,
    // server-`available`, non-grace slot". `available` is the NO-BASKET dot tone, and a dot stands for a
    // stretch that can be longer than an order's cooking window — so on a grid wider than the prep a time
    // can read red (something fills part of its stretch) while a short order still fits in the free part.
    // ASAP then skipped a time the picker accepts, which is exactly what Dominic saw: "ASAP — 12:30" over
    // a bookable 12:15. The capacity question is `fitOrderBackward`'s, and the loop below asks it at every
    // time; pre-filtering on a second, coarser answer could only ever disagree with it.
    // ⚠️ NOT-PAST AND NON-GRACE STILL APPLY — they are not capacity, and `isSlotPast` remains the single
    // source of truth for the first of them. getAsapSlot itself is untouched: other surfaces use it for
    // "the earliest SELECTABLE slot", which is a different question from "the earliest this order fits".
    const asapStart = manualSlots.find(s => !s.is_grace && !isSlotPast(s, eventTz, manualEvent?.event_date, manualEvent))?.collection_time
      ?? manualSlots.find(s => !s.is_grace)?.collection_time
    if (!asapStart) return { slot: manualAsapSlot, noFit: false }
    // Engine clock in, canonical out (ec — lib/event-window.ts): an overnight event's 00:15 is searched as 24:15.
    const [sh, sm] = ec.to(asapStart).split(':').map(Number)
    // NOW-CLAMP (today only — mins-of-day would mis-compare for a future-date event): the operator
    // ASAP can't place cooking windows before now, so a large order pushes out by its real cook span.
    const nowClamp = fitNowClamp(manualEvent)
    const fitTime = earliestBackwardFitSlot(
      toEngineSlots(manualSlots.map(s => ({ collection_time: s.collection_time, production_slot: s.production_slot }))),
      ec.keysTo(capacityInputs.productionSlotUnits || {}),
      serverCatConfigs,
      capacityInputs.kitchenCapacity ?? null,
      capacityInputs.eventStartMins,
      basketByCat,
      (sh || 0) * 60 + (sm || 0),
      capacityInputs.capacityWindowMins ?? 5,
      nowClamp,
      toEngineReservations(capacityInputs.reservations ?? []),
      capacityInputs.batchReservations === true,
    )
    const fitSlot = fitTime ? manualSlots.find(s => s.collection_time === ec.from(fitTime)) : null
    // noFit = there IS a basket but the engine found NO genuinely-fitting slot all day (truly full /
    // over capacity). With the window-scoped ceiling fix this is rare (only a genuinely full day),
    // not the old "any earlier breach reds out everything". The placement slot still falls back so the
    // operator can override ONTO it (the override confirm fires), but the DISPLAY must tell the truth —
    // never a basket-blind "ASAP — 16:40".
    const hasBasket = Object.keys(basketByCat).length > 0
    return {
      slot: fitSlot ?? manualSlots.find(s => !s.is_grace && s.available) ?? manualAsapSlot,
      noFit: hasBasket && !fitSlot,
    }
  }, [manualSlots, capacityInputs, serverCatConfigs, basketByCat, manualAsapSlot, eventTz, manualEvent, ec, toEngineSlots, toEngineReservations, fitNowClamp])
  const adjustedAsapSlot = asapResult.slot
  const asapNoFit = asapResult.noFit

  // "Ready around" (DISPLAY-ONLY readout — NOT placement): must ALWAYS agree with the ASAP slot, which
  // is the engine's load + kitchen-capacity-ceiling-aware earliest-ready (adjustedAsapSlot →
  // earliestBackwardFitSlot). So ready is ANCHORED to that slot (fitReadyTime), shown honest-early ONLY
  // when the slot is late purely by GRIDDING (food genuinely done before the gridded mark, light queue).
  //  • fitReadyTime = the engine's backward-fit collection slot — load + ceiling aware, the authoritative
  //    earliest the food can ACTUALLY be ready. Taken only once there's a basket (an empty order "fits"
  //    every slot).
  //  • queueAware = ungridded now+prep / eventStart+push. It models per-category batch throughput but is
  //    BLIND to the global concurrency ceiling, so under load it UNDER-counts (e.g. a 7th dessert trips
  //    the ceiling → the slot moves 17:10→17:15 but queueAware stays 17:10). It is therefore only safe to
  //    surface when it AGREES with the engine's reasoning.
  // DISCRIMINATOR (gridding vs load): grid queueAware UP to its own collection slot. If that equals the
  // engine slot, the gap is PURE GRIDDING ⇒ show honest-early (the ungridded queueAware, ≤ the slot). If
  // the engine slot is LATER than gridded-queueAware, something queueAware can't see (existing load OR the
  // order's own size tripping a window/capacity ceiling) pushed the slot ⇒ ready FOLLOWS the slot. Either
  // way ready ≈ the slot and NEVER exceeds it. The dropdown/submit slot (:504/:591) is unchanged — this
  // only changes what the readout READS. Fallback to queueAware/calcReadyTime only when there's no fit slot.
  const hasBasketForReady = manualItems.length > 0 || appliedDeals.length > 0
  const fitReadyTime = (hasBasketForReady && capacityInputs) ? (adjustedAsapSlot?.collection_time || null) : null
  // The collection slot that gridding the honest queueAware estimate UP lands on (earliest slot ≥ it).
  const queueAwareGridSlot = queueAware.readyTime
    ? (manualSlots
        .map(s => s.collection_time)
        // On the engine clock (ec — lib/event-window.ts), so an overnight event's 00:05 is after its 23:55.
        .filter(t => readyToMins(ec.to(t)) >= readyToMins(ec.to(queueAware.readyTime)))
        .sort((a, b) => readyToMins(ec.to(a)) - readyToMins(ec.to(b)))[0] ?? null)
    : null
  const readyTime = !fitReadyTime
    ? (queueAware.readyTime || calcReadyTime(manualItems, waitMinutes * 60, truckMenu?.items, categoryConfigs, eventTz))
    : (queueAware.readyTime && queueAwareGridSlot === fitReadyTime)
      ? queueAware.readyTime   // gridding-only gap ⇒ honest-early (food done before the gridded slot)
      : fitReadyTime           // load/ceiling pushed the slot past queueAware ⇒ ready follows the slot
  // "~N mins" wait — derived from the now-consistent readyTime so the number agrees with the shown time
  // (never more minutes than the slot implies). When honest-early won, reuse queueAware's sub-minute-
  // precise count; when ready followed the engine slot (or a calcReadyTime fallback), compute from that HH:MM.
  // (Only rendered on the same-day branch; future-day shows a date label, not a wait.)
  const readyMinsFromNow = (readyTime && readyTime === queueAware.readyTime)
    ? queueAware.minsFromNow
    : readyTime
    ? (() => {
        // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT: ready time and now both on the event's timeline (lib/event-window.ts),
        // so a 00:05 ready time at 23:50 is 15 minutes away, not none.
        if (ec.overnight && manualEvent) return Math.max(0, readyToMins(ec.to(readyTime)) - nowOnEvent(manualEvent.event_date, eventTz))
        const nowM = getNowMinsInTz(eventTz)
        return Math.max(0, readyToMins(readyTime) - nowM)
      })()
    : queueAware.minsFromNow

  const isEventEnded = manualEvent ? (() => {
    // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT has ended only once now (on its timeline) is past its NEXT-day end
    // (lib/event-window.ts): open at 00:15, ended at 00:31. Any other event: the lines below, unchanged.
    if (crossesMidnight(manualEvent.start_time, manualEvent.end_time)) {
      return nowOnEvent(manualEvent.event_date, eventTz) > (eventEndMins(manualEvent.start_time, manualEvent.end_time) as number)
    }
    const today = getLocalDateInTz(eventTz) // the TRUCK's date (Phase 2B) — pairs with its clock below
    if (manualEvent.event_date > today) return false
    if (manualEvent.event_date < today) return true
    const [h, m] = manualEvent.end_time.split(':').map(Number)
    return getNowMinsInTz(eventTz) > h * 60 + m
  })() : false

  const hasItems = isOrderNonEmpty(manualItems, appliedDeals)

  // ── delivery-1: PHONE DELIVERY ─────────────────────────────────────────────────────────────────────
  // 🔴 ENTIRELY INERT unless /api/dashboard says phone delivery is allowed now (truck.delivery.phone — the truck's switch, the plan,
  // the country, an area set, and the dashboard's event not switched off). Then: deliveryOn is false, orderMode stays 'pickup', and
  // every piece of the panel below renders exactly as before.
  const tD = useT('delivery')
  const deliveryCtx = truck.delivery
  const deliveryOn = deliveryCtx?.phone === true && (!deliveryCtx.event_id || !manualEvent || deliveryCtx.event_id === manualEvent.id)
  const [orderMode, setOrderMode] = useState<'pickup' | 'delivery'>('pickup')
  const isDeliveryMode = deliveryOn && orderMode === 'delivery'
  const [dPostcode, setDPostcode] = useState('')
  const [dCheck, setDCheck] = useState<DeliveryCheck | null>(null)
  const [dChecking, setDChecking] = useState(false)
  const [dStreet, setDStreet] = useState('')
  const [dFlat, setDFlat] = useState('')
  const [dTown, setDTown] = useState('')
  const [dRegion, setDRegion] = useState('')   // delivery-2: where the format has a region
  const [dNote, setDNote] = useState('')
  // delivery-2: the truck's country address format — how it checks, its fields, its postal and town words.
  const tAddr = useT('address')
  const dFormat = addressFormatOf(deliveryCtx?.format) ?? addressFormatOrDefault(null)
  const dCheckMode = deliveryCheckOf(dFormat)
  const dFields = deliveryFieldsOf(dFormat)
  const dRegionField = dFields.find(f => f.key === 'region') ?? null
  const dPostalLabel = postalLabelOf(dFormat)
  const dTownWord = tD(`townLabel.${dFields.find(f => f.key === 'locality')?.label ?? 'area'}` as never)
  const dAddrKey = [dStreet, dTown, dRegion].map(x => x.trim().replace(/\s+/g, ' ').toLowerCase()).join('|')
  const [dAnyway, setDAnyway] = useState(false)
  const deliverySettings = deliverySettingsOf(truck)
  const deliveryUnit = deliveryCtx?.unit === 'km' ? 'km' : 'miles'
  const distanceText = (m: number | null | undefined) => (m == null ? '' : tD('card.distance', { unit: deliveryUnit, n: String(metresToUnit(m, deliveryUnit)) }))
  const panelCurrency = truck.money?.currency ?? truck.currency ?? 'GBP'
  // The charge with free-from on the food total after deals (the minimum is for online orders only, never the phone).
  // delivery-7: a phone order starts from the phone-order charge when the truck has one (free-from still applies); staff may change
  // it on this order (dFeeEdit, minor units — null = not changed). Pickup drops it; switching back starts again from the setting.
  const [dFeeEdit, setDFeeEdit] = useState<number | null>(null)
  const deliveryFoodMinor = toMinorUnits(manualTotal, panelCurrency)
  const deliveryBaseFeeMinor = isDeliveryMode ? phoneDeliveryFeeFor(deliveryFoodMinor, deliverySettings) : 0
  /** "· phone order" beside the line: the phone-order charge is what applied (set, not edited, free-from not reached). */
  const deliveryPhoneRate = isDeliveryMode && dFeeEdit == null && deliverySettings.phoneFeeMinor != null
    && !(deliverySettings.freeFromMinor != null && deliveryFoodMinor >= deliverySettings.freeFromMinor)
  const deliveryFeeMinor = isDeliveryMode ? (dFeeEdit ?? deliveryBaseFeeMinor) : 0
  const deliveryFeeMaxMinor = maxEditedDeliveryFeeMinor(deliveryFoodMinor, deliverySettings.feeMinor, toMinorUnits(100, panelCurrency))
  /** The pencil's answer (major units): £0 or more, up to the typo guard; the base charge again = not edited. */
  const editDeliveryFee = (major: number) => {
    const minor = toMinorUnits(major, panelCurrency)
    if (!Number.isFinite(minor) || minor < 0 || minor > deliveryFeeMaxMinor) return
    setDFeeEdit(minor === deliveryBaseFeeMinor ? null : minor)
  }
  const deliveryFeeMajor = toMajor(deliveryFeeMinor, panelCurrency)
  /** What the payment buttons name: food, plus the delivery charge on a delivery order (pickup: manualTotal, unchanged). */
  const payTotal = isDeliveryMode ? manualTotal + deliveryFeeMajor : manualTotal
  const deliveryMins = deliveryWindows?.mins ?? deliverySettings.mins
  const deliveryLimits = { mins: deliveryMins, maxPer30: deliveryWindows?.maxPer30 ?? deliverySettings.maxPer30 }
  // delivery-1b: the full-half-hour warning, in the over-capacity modal's shape (a title and its lines).
  const deliveryWindowMessage = (slot: string) => ({
    title: tD('phone.windowFullTitle', { time: formatSlot(deliveryTimeFor(slot, deliveryMins) ?? slot, panelTime) }),
    lines: [tD('phone.windowFullLine', { n: deliveryLimits.maxPer30 ?? 0 })],
  })
  /** Is this kitchen ready time a deliverable one — its half-hour not full, and the delivery by the event's end. */
  const deliverySlotOk = (slot: string) => {
    if (deliveryWindows && !windowHasRoom(slot, deliveryLimits, deliveryWindows.counts)) return false
    const last = deliveryWindows?.lastReadyMins
    const r = hhmmToMins(ec.to(slot))
    return !(last != null && r != null && r > last)
  }
  // ASAP for delivery: the kitchen's own earliest fit, walked on to the first time whose half-hour has room.
  const deliveryAsapSlot: string | null = isDeliveryMode
    ? (() => {
        const base = adjustedAsapSlot?.collection_time ?? null
        if (base && deliverySlotOk(base)) return base
        const baseM = base ? readyToMins(ec.to(base)) : -Infinity
        const next = manualSlots.find(s => !s.is_grace && !isSlotPast(s, eventTz, manualEvent?.event_date, manualEvent)
          && readyToMins(ec.to(s.collection_time)) >= baseM && deliverySlotOk(s.collection_time))
        return next?.collection_time ?? null
      })()
    : null
  const deliveryReadySlot = isDeliveryMode ? (manualSlot || deliveryAsapSlot) : null
  const deliveryAt = deliveryReadySlot ? deliveryTimeFor(deliveryReadySlot, deliveryMins) : null
  // delivery-2: an 'address' country is checked by its address (the check stands while the street, town and region are unchanged).
  const deliveryChecked = dCheckMode === 'address'
    ? !!dCheck && dCheck.key === dAddrKey
    : !!dCheck && normalisePostcode(dCheck.postcode) === normalisePostcode(dPostcode)
  const deliveryAreaOk = deliveryChecked && (dCheck!.result === 'inside' || dAnyway)
  /** Delivery's extra requirement on the buttons: name, phone and a checked address. Pickup: always true (unchanged). */
  const deliveryReady = !isDeliveryMode || (
    manualName.trim() !== '' && manualPhone.trim() !== '' && deliveryAreaOk && dStreet.trim() !== '' && dTown.trim() !== ''
    && (!dRegionField?.required || dRegion.trim() !== '')
  )
  const checkDeliveryPostcode = async () => {
    // delivery-2: an 'address' country checks the street, town and region (no postal code); every other the postal code, tidied
    // its own way (GB: formatPostcode, as delivery-1).
    const byAddress = dCheckMode === 'address'
    const pc = byAddress ? '' : dPostcode.trim()
    if ((byAddress ? !(dStreet.trim() && dTown.trim() && (!dRegionField?.required || dRegion.trim())) : !pc) || !manualEvent?.id) return
    const shownPc = byAddress ? '' : (dFormat.key === 'gb' ? formatPostcode(pc) : tidyPostcode(dFormat, pc))
    const key = byAddress ? dAddrKey : undefined
    setDChecking(true); setDAnyway(false)
    try {
      const res = await staffFetch('/api/dashboard/action', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(byAddress
          ? { token, pin, action: 'delivery_check', eventId: manualEvent.id, address: { street: dStreet, town: dTown, region: dRegion } }
          : { token, pin, action: 'delivery_check', eventId: manualEvent.id, postcode: pc }),
      })
      const data = await res.json().catch(() => null) as (DeliveryCheck & { success?: boolean }) | null
      const r: DeliveryCheck = data?.result
        ? { result: data.result, distance_m: data.distance_m ?? null, radius_m: data.radius_m ?? null, postcode: shownPc, town: data.town ?? null, ...(byAddress ? { by: 'address' as const, key } : {}) }
        : { result: 'unavailable', distance_m: null, radius_m: null, postcode: shownPc, town: null, ...(byAddress ? { by: 'address' as const, key } : {}) }
      setDCheck(r)
      if (!byAddress) setDPostcode(r.postcode)
      if (r.town && !dTown.trim()) setDTown(r.town)
    } catch {
      setDCheck({ result: 'unavailable', distance_m: null, radius_m: null, postcode: shownPc, town: null, ...(byAddress ? { by: 'address' as const, key } : {}) })
    } finally { setDChecking(false) }
  }
  const resetDelivery = () => {
    setOrderMode('pickup'); setDPostcode(''); setDCheck(null); setDStreet(''); setDFlat(''); setDTown(''); setDRegion(''); setDNote(''); setDAnyway(false)
    setDPanel(false); setDTried(false); setDFeeEdit(null)
  }

  // ── delivery-5: THE "DELIVERY DETAILS" PANEL ────────────────────────────────────────────────────────
  // Tapping Delivery opens it OVER THE MENU (the basket and the right-hand panel stay visible); a narrow split (iPad portrait,
  // a phone) gets it as a full-screen sheet. Closing it (Done, ✕, the dim, Escape) never clears anything — only a placed order
  // (resetDelivery) does. The first missing detail, in the panel's own order, is what a refused Place order focuses.
  type DMissing = 'name' | 'phone' | 'postcode' | 'anyway' | 'street' | 'town' | 'region' | 'check'
  const [dPanel, setDPanel] = useState(false)
  const [dTried, setDTried] = useState(false)   // a Place order / Take payment was refused: mark what is missing
  const [dFocus, setDFocus] = useState<DMissing | null>(null)
  const dRefs = useRef<Partial<Record<DMissing, HTMLInputElement | HTMLSelectElement | HTMLButtonElement | null>>>({})
  const dRef = (k: DMissing) => (el: HTMLInputElement | HTMLSelectElement | HTMLButtonElement | null) => { dRefs.current[k] = el }
  const dRegionMissing = !!dRegionField?.required && !dRegion.trim()
  /** The first detail a delivery still needs, in the panel's order (null = ready). Not gated on the mode: the switch asks it first. */
  // delivery-7: in the panel's order — the address first (so an empty panel starts in Postcode), then the customer.
  const dMissingCore: DMissing | null =
    (dCheckMode === 'address'
      ? (!dStreet.trim() ? 'street' : !dTown.trim() ? 'town' : dRegionMissing ? 'region' : !deliveryChecked ? 'check' : !deliveryAreaOk ? 'anyway' : null)
      : (!deliveryChecked ? 'postcode' : !deliveryAreaOk ? 'anyway' : !dStreet.trim() ? 'street' : !dTown.trim() ? 'town' : dRegionMissing ? 'region' : null))
    ?? (!manualName.trim() ? 'name' : !manualPhone.trim() ? 'phone' : null)
  const deliveryMissing = isDeliveryMode ? dMissingCore : null
  /** delivery-7: EVERY detail still missing (each gets its red border and "Required" after a refused Place order). */
  const dMissingAll = new Set<DMissing>([
    ...(dCheckMode === 'address'
      ? [!dStreet.trim() && 'street', !dTown.trim() && 'town', dRegionMissing && 'region', !deliveryChecked && 'check', deliveryChecked && !deliveryAreaOk && 'anyway']
      : [!deliveryChecked && 'postcode', deliveryChecked && !deliveryAreaOk && 'anyway', deliveryChecked && !dStreet.trim() && 'street', deliveryChecked && !dTown.trim() && 'town', deliveryChecked && dRegionMissing && 'region']),
    !manualName.trim() && 'name', !manualPhone.trim() && 'phone',
  ].filter((k): k is DMissing => typeof k === 'string'))
  const openDeliveryPanel = (focus: DMissing | null) => { setDPanel(true); setDFocus(focus) }
  const closeDeliveryPanel = () => { setDPanel(false); setDFocus(null) }
  useEffect(() => {
    if (!dPanel || !dFocus) return
    const id = requestAnimationFrame(() => {
      const el = dRefs.current[dFocus]
      if (el) { el.focus(); el.scrollIntoView?.({ block: 'nearest' }) }
      setDFocus(null)
    })
    return () => cancelAnimationFrame(id)
  }, [dPanel, dFocus])
  useEffect(() => {
    if (!dPanel) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setDPanel(false); setDFocus(null) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dPanel])
  // The split's width decides overlay or sheet: the menu column (58%) must hold the 460px card with room to spare.
  const splitRef = useRef<HTMLDivElement | null>(null)
  const [splitW, setSplitW] = useState(0)
  useEffect(() => {
    const el = splitRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(() => setSplitW(el.clientWidth))
    ro.observe(el); setSplitW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const dNarrow = splitW * 0.58 < 520
  // The right-hand panel: one scroller (basket + details) over the pinned buttons; the shadow shows only when it overflows.
  const rightScrollRef = useRef<HTMLDivElement | null>(null)
  const [rightOverflow, setRightOverflow] = useState(false)
  useEffect(() => {
    const el = rightScrollRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const upd = () => setRightOverflow(el.scrollHeight > el.clientHeight + 1)
    const ro = new ResizeObserver(upd)
    ro.observe(el); Array.from(el.children).forEach(c => ro.observe(c)); upd()
    return () => ro.disconnect()
  }, [])
  /** Browsers must not fill the OPERATOR's own name, phone or address into a customer's order. Safari ignores
   *  autocomplete="off" on contact fields; a field named "…search…" (and no tel/email type) is one it leaves alone. */
  const noFill = (k: string) => ({
    autoComplete: 'off', name: `hg-search-${k}`, autoCorrect: 'off', spellCheck: false,
    'data-1p-ignore': 'true', 'data-lpignore': 'true', 'data-form-type': 'other',
  } as const)

  const totalItemCount = manualItems.reduce((s, i) => s + i.quantity, 0) + appliedDeals.length

  // ── fetch events / slots ────────────────────────────────────────────────────


  const fetchUpcomingEvents = useCallback(async () => {
    if (!token) return
    setEventsLoading(true)
    try {
      const res = await staffFetch(`/api/events/manage?token=${token}&upcoming=true`)
      if (!res.ok) return // S5: never setState from a failed fetch (e.g. 429)
      const data = await res.json()
      if (!Array.isArray(data.events)) return // malformed body — don't blank the list
      // 🔴 THE STATUS FILTER IS GONE (1 September 2026, by decision). It kept only
      // ['confirmed','open','closed'], so an `unconfirmed` or `cancelled` upcoming event appeared in
      // the KDS picker and NOT here — two pickers, one endpoint, different answers, and nothing said
      // why. Both now show everything the dashboard shows. See docs/last-report.md.
      const mapped: EventRecord[] = data.events
        .map((ev: any) => ({
          id: ev.id,
          event_date: ev.event_date,
          start_time: ev.start_time || '',
          end_time: ev.end_time || '',
          venue_name: ev.venue_name || null,
          town: ev.town || null,
          status: ev.status,
          postcode: ev.postcode ?? null,
          van_id: ev.van_id ?? null,
          opened_at: ev.opened_at ?? null,
          overlap_dismissed_at: ev.overlap_dismissed_at ?? null,
        }))
      // Set even when empty: a confirmed 200 with zero events is a legit empty.
      setUpcomingEvents(mapped)
      setEventsLoaded(true)
    } catch { /* S5: swallow — a failed/aborted fetch must not wipe the list */ }
    finally { setEventsLoading(false) }
  }, [token])

  // ── THE ONE FRESH READ (18 September 2026) ──────────────────────────────────────────────────────
  // Every /api/slots read this panel makes — the tab/event fetch, submitManual's re-check, and the
  // safety-net refresh — goes through this function, so the list and the popup are always judged on
  // the same call: same grid (the operator token), same event scope, same `cache: 'no-store'`.
  // Returns the parsed body; throws on a network failure. It applies NO state — the callers decide.
  const fetchFreshSlots = useCallback(async (ev: { event_date: string; start_time?: string | null; end_time?: string | null; id?: string | null }) => {
    const p = new URLSearchParams({ date: ev.event_date })
    if (ev.start_time) p.set('start', ev.start_time)
    if (ev.end_time) p.set('end', ev.end_time)
    // event_id scopes the panel's capacity projection to THIS event (re-key fix).
    if (ev.id) p.set('event_id', ev.id)
    // 🔴 THE DASHBOARD TOKEN IDENTIFIES THIS CALLER AS THE OPERATOR, so /api/slots serves the TRUCK grid
    // (operator_collection_interval_mins) rather than the customer's. Verified server-side against
    // trucks.dashboard_token for this truck — the same check /api/dashboard makes; a bad token gets the
    // customer grid, never an error. Same `?token=` shape this file already uses for /api/events/manage.
    p.set('token', token)
    const res = await fetch(`/api/slots/${truck.id}?${p}`, { cache: 'no-store' })
    return res.json() as Promise<FreshSlotsBody>
  }, [truck.id, token])

  /** Puts one /api/slots body into the panel's state — the list's dots and labels recompute from it. */
  /** When the panel last APPLIED an /api/slots body. Read by the max-age backstop below; a failed read
   *  does not stamp it, so a run of failures keeps asking rather than pretending the data is fresh. */
  // Seeded to MOUNT time, not 0, for two reasons: the mount's own direct read is already in flight, so a
  // backstop read here would simply double it; and if that mount read FAILS it never stamps this ref, so
  // the backstop fires 10 s later and retries — which a `0` seed would have done immediately and forever.
  const lastAppliedAtRef = useRef(Date.now())
  const applyFreshSlots = useCallback((data: FreshSlotsBody) => {
    lastAppliedAtRef.current = Date.now()
    setApiSlots(data.slots || [])
    setApiQueueByCat(data.queueByCat || {})
    setApiCapacityInputs(data.capacityInputs ?? null)
    setApiCatConfigs(data.catConfigs || {})
    setDeliveryWindows(data.deliveryWindows ?? null)   // delivery-1
    if (data.tz) setEventTz(data.tz)
  }, [])

  const fetchManualSlots = useCallback(async (eventDate: string, startTime?: string, endTime?: string, eventId?: string) => {
    if (!truck?.id) return
    try {
      applyFreshSlots(await fetchFreshSlots({ event_date: eventDate, start_time: startTime, end_time: endTime, id: eventId }))
      // Null the raw /api/slots state on failure (offline). NOT bare times — the derived `manualSlots`/
      // `capacityInputs` fall back to the cached advisory `offlineCapacity`, so the picker keeps its lights.
    } catch { setApiSlots([]); setApiQueueByCat({}); setApiCapacityInputs(null); setApiCatConfigs({}) }
  }, [truck?.id, fetchFreshSlots, applyFreshSlots])

  // ── THE SAFETY NET — see lib/capacity-refresh.ts for the rules it enforces ────────────────────────
  // Latest-value refs, so the refresher (created once) never reads a stale event or a stale online flag.
  const manualEventRef = useRef(manualEvent); manualEventRef.current = manualEvent
  const isOfflineRef = useRef(isOffline); isOfflineRef.current = isOffline
  const fetchFreshRef = useRef(fetchFreshSlots); fetchFreshRef.current = fetchFreshSlots
  const applyFreshRef = useRef(applyFreshSlots); applyFreshRef.current = applyFreshSlots
  // ── 🔴 CREATED IN AN EFFECT, NOT IN useMemo — THE BUG BEHIND THREE STALE-LIST ROUNDS (19 Sept 2026) ──
  // The refresher used to be built once in `useMemo(() => createCapacityRefresher(...), [])` with a
  // cleanup effect that called `dispose()`. Under React StrictMode — Next's DEV DEFAULT, i.e. Dominic's
  // localhost — every mount is simulated as mount → unmount → mount. The memoised OBJECT survives that,
  // but the cleanup ran on the simulated unmount and set its `disposed` flag, and nothing ever unset it.
  // From then on every `request()` returned false before doing anything: no cancel, basket change,
  // dropdown open, tab switch or max-age tick could ever read /api/slots. The mount's own direct read
  // (`fetchManualSlots`) bypasses the refresher, which is why a page reload "fixed" it and why the list
  // loaded correctly in the first place. Production builds do not double-invoke, so this never reached
  // a live truck — it only ever broke where Dominic looks. The fixture harnesses mounted without
  // StrictMode and so proved the logic of an object the real page had already killed.
  // The rule: anything with a dispose() belongs in an effect's SETUP, disposed in its CLEANUP, so that a
  // remount — simulated or real — gets a fresh instance. The facade below keeps every call site the same.
  const refresherRef = useRef<CapacityRefresher | null>(null)
  useEffect(() => {
    const r = createCapacityRefresher<FreshSlotsBody>({
      fetchFresh: () => { const ev = manualEventRef.current; return ev ? fetchFreshRef.current(ev) : Promise.reject(new Error('no event')) },
      apply: data => applyFreshRef.current(data),
      isOnline: () => !isOfflineRef.current && isOnline(),
      minIntervalMs: 5000,
    })
    refresherRef.current = r
    return () => { r.dispose(); if (refresherRef.current === r) refresherRef.current = null }
  }, [])
  /** Stable handle for the triggers. Before the effect above has run there is nothing to ask, and that is
   *  correct: the mount's own direct read is already in flight. */
  const capacityRefresher = useMemo(() => ({
    request: (reason: string): boolean => refresherRef.current?.request(reason) ?? false,
    get pending(): boolean { return refresherRef.current?.pending ?? false },
  }), [])

  // Live 30s tick so the ASAP label + the dropdown's isSlotPast re-evaluate as time passes.
  useEffect(() => {
    const id = setInterval(() => setNowTick(t => t + 1), 30000)
    return () => clearInterval(id)
  }, [])

  // Category tabs sticky offset — now a plain `top-0`. The OLD measured `--addorder-sticky-top` (event-bar
  // bottom) assumed MOBILE used WINDOW scroll, so the header had to offset below the sticky chrome. The KDS
  // app-shell (h-dvh flex-col; the header/tabs/event-bar are shrink-0 OUTSIDE the single <main> scroller)
  // eliminated that path: on EVERY width the category header lives inside <main>, so `top-0` pins it flush at
  // the top of the scroller — i.e. right below the fixed chrome — exactly the pre-app-shell mobile look. The
  // measured offset double-counted the chrome height (shifted the header down ~145px) → removed.

  useEffect(() => {
    if (!isActive) return
    fetchUpcomingEvents()
  }, [fetchUpcomingEvents, isActive])

  // Open the picker reusing the already-loaded events for an INSTANT list. Only
  // fetch when we have nothing cached (cold start, or a prior failed load) and
  // aren't already loading — so rapid re-opens never trigger redundant fetches
  // and never flash an empty list.
  const openEventPicker = useCallback(() => {
    // DEMO HARD STOP (§3: styling is not enforcement). Switching events is locked; open the explainer
    // instead of the picker. Belt-and-braces with the swapped onClick below.
    if (isDemo) { onLockedEventAction?.(); return }
    if (upcomingEvents.length === 0 && !eventsLoading) fetchUpcomingEvents()
    setShowEventPicker(true)
  }, [isDemo, onLockedEventAction, upcomingEvents.length, eventsLoading, fetchUpcomingEvents])

  useEffect(() => {
    if (!requestEventPickerOpen) return
    openEventPicker()
    onEventPickerOpened?.()
  }, [requestEventPickerOpen]) // eslint-disable-line react-hooks/exhaustive-deps

  // Sync manualEvent when the dashboard switches to a different event
  // isActive in deps: re-sync on tab activation if the event changed while hidden
  // ══ 🔴 event-once-1 (14 December 2026): THE DASHBOARD'S SELECTION IS THE SOURCE OF TRUTH, "NO EVENT" INCLUDED ═══════════
  // The dashboard always passes `controlledEvent` (its activeEvent, which may be null). Before, a null was ignored here, so
  // the panel could hold an event the bar was not showing:
  //   • the event was cancelled (the dashboard clears its selection) and there was no other — the panel kept the cancelled one;
  //   • today had only unapproved events — the dashboard selects NOTHING ("Approve an event to take orders") while the panel's
  //     own cold-start default (pickDefaultApprovedEvent, without that carve-out) picked a later approved event.
  // Now a null clears the panel's event too (the basket is KEPT — nothing was switched, and an order cannot be sent without
  // an event anyway), and the cold-start default below runs only when no parent controls the panel.
  // ⚠️ `manualEvent?.id` IS IN THE DEPS so a panel pick the dashboard refuses (the offline never-loaded gate in its
  // onEventChange) snaps back to the bar's event instead of silently disagreeing with it. A pick the dashboard accepts lands
  // in the same render as the parent's new selection, so the ids already match and this returns.
  useEffect(() => {
    if (!isActive) return
    if (controlledEvent === undefined) return // not controlled by a parent
    if (controlledEvent === null) {
      if (manualEvent) { setManualEvent(null); setManualSlot('') }
      return
    }
    if (controlledEvent.id === manualEvent?.id) return // tab switch / identical re-selection
    // Operator ruling (supersedes the V6.4 persist-on-event-change rule): a genuine
    // event CHANGE resets the in-progress basket + customer fields. manualEvent here is
    // still the PREVIOUS event (setManualEvent below hasn't applied) — reset only when
    // there was a prior event that differs, never on the first sync. Reset BEFORE the
    // slot re-fetch so no slot from the old event lingers selected.
    if (manualEvent && manualEvent.id !== controlledEvent.id) resetManual()
    setManualEvent(controlledEvent)
    fetchManualSlots(controlledEvent.event_date, controlledEvent.start_time, controlledEvent.end_time, controlledEvent.id)
    setManualSlot('')
  }, [controlledEvent === null, controlledEvent?.id, manualEvent?.id, isActive]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── ONE RULE: THE LIST REFRESHES WHENEVER ANYTHING THE LIST IS MADE OF CHANGES (19 September 2026) ──
  //
  // 🔴 WHAT WAS WRONG. This key covered THREE fields — productionSlotUnits, reservations and the switch —
  // so only a change to the ORDERS ever asked for a fresh read. Everything else that shapes the list was
  // invisible to it: the collection-times grid, the cooking categories (prep, batch, counts_toward_
  // capacity), the van's kitchen capacity and capacity window, and the event's own slot flags (paused,
  // extra wait, grace, past). Dominic set the van to 2 per batch with a 5-minute cook and the times to
  // every 5 minutes: the dashboard strip changed at once (it reads the payload directly) while Add Order
  // kept showing 4-per-batch counts on a 15-minute grid, because nothing told it to look again.
  //
  // 🔴 THE RULE, rather than a list of special cases: the key is EVERY capacity-relevant field of the
  // dashboard's own payload for this event — the same object the strip renders from. If the strip can see
  // a change, so can this key, and the panel re-reads. That covers every trigger at once, whatever its
  // origin: a customer or operator order arriving, a cancel, reject, refund, ready/collected, an edit, a
  // Manage or dashboard Settings save (grid, capacity, event override), a Menu & Stock prep/batch change,
  // extra wait, pause/resume, opening or closing the event, an offline replay, and the same done in
  // another tab or on another device — all of them reach /api/dashboard and land in this payload.
  //
  // 🔴 IT COSTS NOTHING EXTRA ON THE DASHBOARD. No new endpoint and no new polling: the key is derived
  // from a payload the page already holds. One change ⇒ at most ONE /api/slots read, throttled to one
  // per 5 s with a trailing call, so a burst of orders collapses into one read at the window's end.
  // 🔴 AND IT NEVER REFRESHES THE SCREEN. The result goes through `applyFreshSlots`, which sets the
  // list's own state only — the basket, the customer fields and the scroll position are untouched.
  const capacitySignature = useMemo(() => {
    const c = offlineForThisEvent
    if (!c) return ''
    return JSON.stringify([
      // the GRID and each time's own state (available / past / too soon / grace ⇒ pauses, extra wait, closing)
      (c.slots ?? []).map(s => `${s.collection_time}|${s.production_window_key ?? s.production_slot ?? ''}|${s.available ? 1 : 0}|${s.is_past ? 1 : 0}|${s.too_soon ? 1 : 0}|${s.is_grace ? 1 : 0}`),
      c.catConfigs ?? null,          // prep, batch, counts_toward_capacity
      c.kitchenCapacity ?? null,     // van kitchen capacity
      c.capacityWindowMins ?? null,  // van capacity window
      c.intervalMins ?? null,        // the truck/event collection interval the grid was built on
      c.eventStartMins ?? null,      // event start (its times moving re-bases every window)
      c.productionSlotUnits,         // the orders' load
      c.reservations ?? null,        // their cooking reservations
      c.batchReservations ?? null,   // the per-truck switch
    ])
  }, [offlineForThisEvent])
  // ── 🔴 THE HALF OF THE KEY THAT NOTICES A STATUS CHANGE (18 September 2026) ────────────────────
  // `capacitySignature` above is built from `offlineCapacity`, which is a FOLD: the dashboard's
  // buildOfflineOccupancy sums the items of the orders it considers OCCUPYING. It is therefore an
  // INDIRECT witness to a cancellation — it moves only in so far as the cancelled order's items
  // survived the fold, and it says nothing at all about a status change that does not alter oven load
  // (an order marked collected out of a window already at zero, a reject of an order whose items
  // mapped to no category). The fold is also the only thing that changes: the per-slot flags in the
  // key (available/is_past/too_soon/is_grace) do not move when an order's status does.
  // So the key now carries the ORDERS THEMSELVES — order key, STATUS, slot and total quantity, sorted.
  // Status is a literal field of the key, so ANY transition (cancel, reject, refund, collected, an
  // edit's quantity change, a new order, one made on another device and delivered by realtime) changes
  // the string by construction rather than by inference. Scoped to the panel's own event so another
  // event's traffic cannot churn it. `orders` is already a prop — no new data source, no new fetch.
  const ordersSignature = useMemo(() => {
    const evId = manualEvent?.id
    if (!evId) return ''
    const rows: string[] = []
    for (const o of orders) {
      const r = o as unknown as { order_key?: string; id?: string | number; event_id?: string | null
        status?: string | null; slot?: string | null; items?: Array<{ name?: string; quantity?: number | string }> | null }
      if (r.event_id !== evId) continue
      let qty = 0
      for (const it of r.items ?? []) qty += Number(it?.quantity) || 0
      rows.push(`${r.order_key ?? r.id ?? ''}|${r.status ?? ''}|${r.slot ?? ''}|${qty}`)
    }
    rows.sort()
    return rows.join(';')
  }, [orders, manualEvent?.id])
  /** The whole snapshot key: the capacity view AND the orders' statuses. Either half moving asks for a read. */
  const snapshotKey = `${capacitySignature}\u00a6${ordersSignature}`
  // DEV-ONLY DIAGNOSTIC (19 September 2026): the browser trace in scripts/add-order-stale-browser.cjs reads
  // the key before and after a cancel to say whether it moved. Never set in production builds.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    ;(window as unknown as { __hgSnapshotKey?: string }).__hgSnapshotKey = snapshotKey
  }, [snapshotKey])
  const lastSignatureRef = useRef<string | null>(null)
  // 🔴 A CHANGE WHILE THE TAB IS HIDDEN IS REMEMBERED, NOT DISCARDED. The old effect advanced its ref and
  // THEN bailed on `!isActive`, so a cancel made from the Orders tab was consumed with no read asked for
  // and, the signature now matching, never asked for again. It is now held and fired on activation.
  const signatureDirtyRef = useRef(false)
  useEffect(() => {
    if (lastSignatureRef.current === null) { lastSignatureRef.current = snapshotKey; return }
    if (snapshotKey !== lastSignatureRef.current) { lastSignatureRef.current = snapshotKey; signatureDirtyRef.current = true }
    if (!signatureDirtyRef.current) return
    if (!isActive || !manualEvent) return                 // held: the activation run below picks it up
    // 🔴 THE FLAG IS CONSUMED ONLY WHEN THE READ WILL ACTUALLY HAPPEN. `request()` returns false for
    // three unlike reasons; two of them (throttled, in flight) schedule a TRAILING read and so carry
    // the change, while OFFLINE carries nothing. Clearing on the bare call dropped an offline change
    // for good — the key had already advanced, so it never asked again. `pending` separates them.
    const started = capacityRefresher.request('capacity-changed')
    if (started || capacityRefresher.pending) signatureDirtyRef.current = false
  }, [snapshotKey, isActive, manualEvent, capacityRefresher])

  // RECONNECT: fetchManualSlots is keyed on manualEvent id/date/times, so if the panel stays OPEN on the same
  // event across a reconnect it won't refire on its own → refetch authoritative /api/slots when we come back
  // online, replacing the advisory offlineCapacity view with server truth. (The strip corrects via reseedRef.)
  const wasOfflineRef = useRef(isOffline)
  useEffect(() => {
    if (wasOfflineRef.current && !isOffline && isActive && manualEvent) {
      fetchManualSlots(manualEvent.event_date, manualEvent.start_time, manualEvent.end_time, manualEvent.id)
    }
    wasOfflineRef.current = isOffline
  }, [isOffline, isActive, manualEvent, fetchManualSlots])

  // ── ⚠️ THE status-ONLY SYNC EFFECT THAT USED TO LIVE HERE IS GONE (V9.6) ────────────────────────
  // It existed to patch ONE field (`status`) through the hole described at `liveEvent` below. Every
  // server-owned field read now goes through `liveEvent`, which is always fresh, so there is nothing
  // left for it to patch — keeping it would have re-introduced a copy of a value we already read live.
  // 🔴 DO NOT ADD A REPLACEMENT FOR THE NEXT FIELD. If a server-owned field reads stale, the fix is to
  // read it from `liveEvent`, not to add a fourth sync effect. That pattern is what produced this bug.

  useEffect(() => {
    // event-once-1: only when NO parent controls the panel — on the dashboard the bar's event is the panel's event (see the
    // sync effect above), so a second, panel-only default could show an event the bar does not.
    if (controlledEvent !== undefined) return
    if (manualEvent || upcomingEvents.length === 0) return
    // Status-INDEPENDENT default (cross-event fix): current-by-time, else earliest upcoming —
    // never "the single today event" by UTC date, which could seat a stale-live event. The
    // dashboard's controlledEvent (activeEvent) remains the authoritative driver via the sync
    // effect above; this is only the no-controlledEvent cold-start default.
    // events-overlap-2: approved-only (lib/event-default.ts) — never an unconfirmed event, and nothing rather than a past one.
    setManualEvent(pickDefaultApprovedEvent(upcomingEvents, eventTz))
  }, [upcomingEvents, eventTz]) // eslint-disable-line react-hooks/exhaustive-deps

  // An EVENT change (id/date/times) fetches immediately — a new grid must never wait on a throttle. The
  // tab merely being SHOWN again on the same event is the safety net's job (throttled, never dropped).
  const fetchedEventKeyRef = useRef<string | null>(null)
  useEffect(() => {
    if (!isActive) return
    if (!manualEvent?.event_date) return
    const key = `${manualEvent.id}|${manualEvent.event_date}|${manualEvent.start_time}|${manualEvent.end_time}`
    if (fetchedEventKeyRef.current !== key) {
      fetchedEventKeyRef.current = key
      fetchManualSlots(manualEvent.event_date, manualEvent.start_time, manualEvent.end_time, manualEvent.id)
    } else {
      capacityRefresher.request('tab-shown')
    }
  }, [manualEvent?.id, manualEvent?.event_date, manualEvent?.start_time, manualEvent?.end_time, fetchManualSlots, isActive, capacityRefresher])

  // ── 🔴 THE BASKET IS A REFRESH TRIGGER (18 September 2026) ──────────────────────────────────────
  // Adding the FIRST item is the moment the list stops being decoration and starts being a promise:
  // the crosses, the greying and the "Not enough time" labels all appear, and they are computed from
  // whatever snapshot the panel happens to be holding. Before this, that snapshot could be minutes old
  // — taken when the tab was shown — so the operator could be shown a time the kitchen had since lost,
  // and only the submit's own re-check would say so, by refusing. Every basket change now asks for a
  // read; the 5 s throttle collapses a burst of taps into one read plus a trailing one.
  const basketSignature = useMemo(
    () => `${manualItems.map(i => `${i.name}\u00d7${i.quantity}`).sort().join(',')}|${appliedDeals.length}`,
    [manualItems, appliedDeals])
  // Only a CHANGE asks for a read: the first run merely records the basket the panel mounted with (the
  // mount's own read already covers it), and a re-run caused by the tab being shown is not a basket change.
  const lastBasketSigRef = useRef<string | null>(null)
  useEffect(() => {
    if (lastBasketSigRef.current === null) { lastBasketSigRef.current = basketSignature; return }
    if (basketSignature === lastBasketSigRef.current) return
    lastBasketSigRef.current = basketSignature
    if (!isActive || !manualEvent) return
    capacityRefresher.request('basket-changed')
  }, [basketSignature, isActive, manualEvent, capacityRefresher])

  // ── 🔴 THE MAX-AGE BACKSTOP — SLOT_SNAPSHOT_MAX_AGE_MS ──────────────────────────────────────────
  // Runs after EVERY render, so it is checked before the operator acts on whatever that render drew.
  // It does not replace the triggers above; it makes the list's worst case a bounded 10 s rather than
  // "until something fires". That matters because the triggers depend on the dashboard noticing the
  // change first, and the dashboard's own post-action refetch was being dropped whenever a poll was
  // outstanding (fixed in app/dashboard/[token]/page.tsx — but the list should not depend on it).
  // Cheap: a clock comparison, then the refresher's own 5 s throttle. Hidden tab or offline → nothing.
  // A FAILED read does not stamp lastAppliedAtRef, so failures keep asking instead of going quiet.
  const requestIfStale = useCallback(() => {
    if (Date.now() - lastAppliedAtRef.current < SLOT_SNAPSHOT_MAX_AGE_MS) return
    capacityRefresher.request('stale-snapshot')
  }, [capacityRefresher])
  // (i) before the operator can act on what this render drew…
  useEffect(() => { if (isActive && manualEvent) requestIfStale() })
  // (ii) …and on a clock of its own, because a screen nobody is touching does not re-render, so the
  // render-time check above would never run again — which is precisely the case this backstop is for:
  // the dashboard failed to tell the panel anything, so nothing re-rendered, so nothing re-checked.
  // The tick is cheap (one subtraction); a READ happens only when the snapshot is actually past its age,
  // and is still subject to the 5 s throttle, the hidden-tab gate and the offline gate.
  useEffect(() => {
    if (!isActive || !manualEvent) return
    // A TENTH of the max age, so the guarantee is "10 s, plus at most one tick" rather than "somewhere
    // between 10 and 12". One subtraction per second; a read only when the snapshot is genuinely past it.
    const id = setInterval(requestIfStale, Math.round(SLOT_SNAPSHOT_MAX_AGE_MS / 10))
    return () => clearInterval(id)
  }, [isActive, manualEvent, requestIfStale])

  // ── item manipulation ───────────────────────────────────────────────────────
  // Option shared-pool pre-warning (D2): would drawing one more of `optNames` exceed any option's
  // BASKET-WIDE pool? Returns the blocked option name (else null). Untracked options never block.
  // The submit-time atomic draw is the real guard; this is the iPhone-settings-style pre-warn.
  const optionAddBlocked = (optNames: string[]): string | null => {
    if (!optNames.length) return null
    const tally = tallyBasketOptionQtys(manualItems.map(i => ({ quantity: i.quantity, modifiers: i.modifiers })))
    const stockMap = buildOptionStockByName(truckMenu?.items || [])
    return optionDrawBlocked(tally, optNames, stockMap, 1)
  }

  // Basket-aware remaining for a modal option pill (display agrees with the §28 gate). null = untracked.
  const optionRemainingFor = (optName: string, stockCount: number | null | undefined): number | null =>
    optionRemaining(stockCount, tallyBasketOptionQtys(manualItems.map(i => ({ quantity: i.quantity, modifiers: i.modifiers })))[optName] || 0)

  const addManualItem = (item: MenuItem, mods: { name: string; price: number; allergens?: string[]; dietary?: string[] }[] = [], notes = '') => {
    const blocked = optionAddBlocked(mods.map(m => m.name))
    if (blocked) { showToast(t('optionLeftToast', { count: String(buildOptionStockByName(truckMenu?.items || [])[blocked]), option: blocked }), 'error'); return }
    const key = makeCartKey(item.name, mods, notes)
    const unitPrice = item.price + mods.reduce((s, m) => s + m.price, 0)
    setManualItems(prev => {
      const ex = prev.find(i => i.cartKey === key)
      if (ex) return prev.map(i => i.cartKey === key ? { ...i, quantity: i.quantity + 1 } : i)
      return [...prev, { name: item.name, quantity: 1, unit_price: unitPrice, modifiers: mods, specialInstructions: notes || undefined, cartKey: key }]
    })
  }

  // ── loyalty-3: the loyalty line's lookup and its "Use it" / "Undo" ─────────────────────────────────────────────────────────
  const loyaltyAvailable = !!onOpenLoyalty && !!truck.loyalty_panel?.on && !isDemo
  const loyaltyContact = useMemo(() => contactOf(manualEmail, manualPhone, truck.phone?.phoneCountry ?? truck.country ?? 'GB'),
    [manualEmail, manualPhone, truck.phone?.phoneCountry, truck.country])
  const loyaltyKey = loyaltyAvailable && (loyaltyContact.email || loyaltyContact.phone) ? `${loyaltyContact.email ?? ''}|${loyaltyContact.phone ?? ''}|${manualEvent?.id ?? ''}` : ''
  useEffect(() => {
    if (!loyaltyKey) { const clear = setTimeout(() => setLoyaltyAnswer(null), 0); return () => clearTimeout(clear) }
    let live = true
    const timer = setTimeout(() => {
      staffFetch('/api/dashboard/action', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, pin, action: 'loyalty_lookup', email: loyaltyContact.email, phone: loyaltyContact.phone ? manualPhone : null, eventId: manualEvent?.id ?? null }) })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (live) setLoyaltyAnswer(d?.enabled ? (d.answer ?? null) : null) })
        .catch(() => { if (live) setLoyaltyAnswer(null) })
    }, 450)
    return () => { live = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key carries the contact and the event
  }, [loyaltyKey])
  const undoLoyalty = () => {
    const used = loyaltyUsed
    if (!used) return
    if (used.added) { const key = used.added; setManualItems(prev => prev.flatMap(i => (i.cartKey || i.name) !== key ? [i] : i.quantity > 1 ? [{ ...i, quantity: i.quantity - 1 }] : [])) }
    setLoyaltyUsed(null)
  }
  const useLoyalty = () => {
    if (loyaltyAnswer?.state !== 'found' || !loyaltyAnswer.ready || loyaltyUsed) return
    const r = loyaltyAnswer.ready
    if (r.type === 'amount_off') { if ((r.amountMinor ?? 0) > 0) setLoyaltyUsed({ rewardId: r.rewardId, label: r.label, added: null }); return }   // loyalty-rewards-2
    if (freePick) { setLoyaltyUsed({ rewardId: r.rewardId, label: r.label, added: null }); return }
    // nothing covered in the basket and the reward covers ONE dish: Use adds it (its options asked first when it must have some)
    const item = r.single ? truckMenu?.items.find(m => m.name === r.single) : undefined
    if (!item) return
    const groups = item.modifierGroups || []
    if (groups.some(g => g.is_required || Number(g.min_choices) > 0)) { openManualItemModal(item, groups); return }
    addManualItem(item, [], '')
    setLoyaltyUsed({ rewardId: r.rewardId, label: r.label, added: makeCartKey(item.name, [], '') })
  }
  // a different customer (or the card no longer has the reward) stops the reward; nothing covered left in the basket → back to "add one"
  useEffect(() => {
    if (!loyaltyUsed) return
    const stillReady = loyaltyAnswer?.state === 'found' && loyaltyAnswer.ready?.rewardId === loyaltyUsed.rewardId
    if (!stillReady && loyaltyAnswer !== null) { const t0 = setTimeout(() => undoLoyalty(), 0); return () => clearTimeout(t0) }
    if (!loyaltyKey) { const t0 = setTimeout(() => undoLoyalty(), 0); return () => clearTimeout(t0) }
    if (!freePick && !offReady) { const t0 = setTimeout(() => setLoyaltyUsed(null), 0); return () => clearTimeout(t0) }   // money off stays on
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the answer, the contact or the pick changes
  }, [loyaltyAnswer, loyaltyKey, freePick])
  const loyaltyLine = (() => {
    if (!loyaltyAvailable || !loyaltyAnswer) return null
    const a = loyaltyAnswer
    // loyalty-rewards-1: a free item's line follows the basket (the checkout's three states): ready + Use, "add one", or "✓ Free: {item}"
    // loyalty-rewards-2: money off — ready + Use, then "✓ {reward} added" (the fallback names what comes off: "✓ £9.00 off: {reward}")
    const row = a.state === 'found' && a.ready?.type === 'free_item' ? rewardRowState({ inUse: !!loyaltyUsed, pick: freePick, singleDish: a.ready.single })
      : offReady ? (offOn ? 'used' : 'ready') : null
    const canUse = row === 'ready'
    const text = a.state === 'new' ? tDash('loyalty.lineNew')
      : row === 'used' && offOn && offReady ? (offReady.fallback ? tDash('loyalty.lineCapOff', { amount: amount(manualDiscountAmt), item: offReady.label }) : tDash('loyalty.lineAdded', { reward: offReady.label }))
      : row === 'used' && freePick ? (freePick.capped ? tDash('loyalty.lineCapOff', { amount: amount(freeSaving), item: freePick.name }) : tDash('loyalty.lineFree', { item: freePick.name }))
      : row === 'add' && a.state === 'found' && a.ready ? tDash('loyalty.lineAddToUse', { reward: a.ready.label })
      : a.state === 'found' && a.ready ? tDash('loyalty.lineReady', { reward: a.ready.label })
      : a.alreadyThisVisit ? tDash('loyalty.lineAlready')
      : tDash('loyalty.lineFound', { n: a.stamps, target: a.target })
    const open = a.state === 'found' ? () => onOpenLoyalty?.({ cardId: a.cardId }) : undefined
    const state = a.state === 'new' ? 'new' : row === 'used' ? 'added' : row === 'add' ? 'add' : a.ready ? 'ready' : a.alreadyThisVisit ? 'already' : 'found'
    return (
      <div className="flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-2" data-loyalty-line={state}>
        <button type="button" onClick={open} disabled={!open} title={open ? tDash('loyalty.openCustomer') : undefined}
          className="flex-1 min-w-0 text-left text-sm font-medium text-green-800 disabled:cursor-default" data-loyalty-line-open="">{text}</button>
        {state === 'ready' && canUse && (
          <button type="button" onClick={useLoyalty} className="shrink-0 rounded-lg bg-orange-600 px-3 py-1.5 text-sm font-semibold text-white" data-loyalty-line-use="">{tDash('loyalty.useIt')}</button>
        )}
        {state === 'added' && (
          <button type="button" onClick={undoLoyalty} className="shrink-0 rounded-lg border border-green-300 bg-white px-3 py-1.5 text-sm font-semibold text-green-800" data-loyalty-line-undo="">{tDash('loyalty.undo')}</button>
        )}
      </div>
    )
  })()

  /** loyalty-rewards-1: under the free line — the LOYALTY badge, "1 × {price crossed out} Free" (or what's left to pay: extras, or the part
   *  above the cap). The line itself keeps its quantity and stepper; the total comes down by the saving. */
  const freeNote = (rowKey: string, unit: number) => {
    if (!freeOn || freePick!.key !== rowKey) return null
    const left = Math.max(0, unit - freeSaving)
    return (
      <p className="mt-0.5 flex items-center gap-1.5 text-xs" data-basket-loyalty="">
        <span className="text-[10px] font-black tracking-wide text-violet-700 bg-violet-100 rounded px-1.5 py-0.5">{tCard('loyaltyBadge')}</span>
        <span className="text-slate-500">1 ×</span>
        <s className="text-slate-400 tabular-nums">{amount(unit)}</s>
        <span className="font-semibold text-green-700 tabular-nums">{left > 0 ? amount(left) : tDash('loyalty.free')}</span>
      </p>
    )
  }
  const adjustManualQty = (cartKey: string, delta: number) => {
    if (delta > 0) {
      const line = manualItems.find(i => (i.cartKey || i.name) === cartKey)
      const blocked = optionAddBlocked((line?.modifiers || []).map(m => m.name))
      if (blocked) { showToast(t('optionLeftToast', { count: String(buildOptionStockByName(truckMenu?.items || [])[blocked]), option: blocked }), 'error'); return }
    }
    setManualItems(prev =>
      prev.map(i => (i.cartKey || i.name) === cartKey ? { ...i, quantity: i.quantity + delta } : i).filter(i => i.quantity > 0)
    )
  }

  const openManualItemModal = (item: MenuItem, modGroups: ModifierGroup[], editCartKey?: string) => {
    const existing = editCartKey ? manualItems.find(i => (i.cartKey || i.name) === editCartKey) : undefined
setItemModal({ item, modGroups, editCartKey })
    setModalMods(existing?.modifiers || [])
    setModalNotes(existing?.specialInstructions || '')
  }

  // Required-modifier gate at the ADD point: an item with a REQUIRED group MUST go through the modal
  // (where the A2 gate runs) — a bare quick-add would bypass it and land an unsatisfied line. OPTIONAL
  // extras still quick-add (the modal is not forced for them). Mirrors the customer page, which always
  // opens the modal for modifier items. modifierGroups is per-item (Stage B), available on the tile.
  const addOrCustomise = (item: MenuItem) => {
    const groups = item.modifierGroups || []
    const hasRequired = groups.some(g => g.is_required || (g.min_choices ?? 0) >= 1)
    if (hasRequired) openManualItemModal(item, groups) // fresh add (no editCartKey)
    else addManualItem(item)
  }

  // Group-aware toggle (A2) — single-select groups deselect siblings (radio), multi respects any
  // max cap, via the SAME shared lib/modifier-rules helper the customer modal uses (A1). One source
  // of truth — no duplicated rule logic.
  const toggleModalMod = (opt: ModifierOption, group: ModifierGroup) => {
    setModalMods(prev => toggleWithGroupRules(prev, opt, group))
  }

  // Required-group enforcement for the open modal (recomputed each render off the live selection) —
  // drives the per-group "unmet" highlight AND the Add/Save disable. Applies to BOTH add and edit-save.
  const modalUnmetGroupIds = itemModal
    ? validateModifierSelection(itemModal.modGroups, modalMods).unmetGroupIds
    : []

  const confirmAddFromModal = () => {
    if (!itemModal) return
    // Required-group gate (A2) — blocks both a new add AND an edit re-save (a line saved before a
    // group became required seeds empty → unmet → operator must choose before saving). Defense-in-
    // depth; the Add/Save button is also disabled while unmet.
    if (validateModifierSelection(itemModal.modGroups, modalMods).unmetGroupIds.length > 0) return
    const newKey = makeCartKey(itemModal.item.name, modalMods, modalNotes)
    const newUnitPrice = itemModal.item.price + modalMods.reduce((s, m) => s + m.price, 0)
    if (itemModal.editCartKey) {
      setManualItems(prev => {
        const editEntry = prev.find(i => (i.cartKey || i.name) === itemModal.editCartKey)
        if (!editEntry) return prev
        const without = prev.filter(i => (i.cartKey || i.name) !== itemModal.editCartKey)
        const collision = without.find(i => i.cartKey === newKey)
        if (collision) return without.map(i => i.cartKey === newKey ? { ...i, quantity: i.quantity + editEntry.quantity } : i)
        // ⚠️ `price_override: undefined` IS LOAD-BEARING. This spreads the existing line, so an
        // override set before the modifiers were changed would survive onto a line whose composition
        // — and therefore whose correct price — is now different, and the server would honour it. The
        // operator re-prices the new line if they still want to; the old figure does not follow it.
        return without.concat({ ...editEntry, modifiers: modalMods, specialInstructions: modalNotes || undefined, unit_price: newUnitPrice, price_override: undefined, cartKey: newKey })
      })
    } else {
      addManualItem(itemModal.item, modalMods, modalNotes)
    }
    setItemModal(null); setModalMods([]); setModalNotes('')
  }

  const resetManual = () => {
    deliveryWindowAckRef.current = false   // delivery-1b
    setManualName(''); setManualEmail(''); setManualPhone(''); setManualNotes('')
    setManualSlot(''); setManualItems([]); setAppliedDeals([])
    setLoyaltyUsed(null); setLoyaltyAnswer(null)   // loyalty-3
    setActiveDealBundle(null)
    // The buzzer choice is per-order, exactly like the payment choice below it. Nothing carries over —
    // the next order starts with no buzzer and either gets one during entry or via the prompt.
    setManualBuzzer(null)
    // Clear the per-order payment choice. Nothing is remembered between orders by design — the next
    // order presents both actions again with neither pre-selected.
    takePaymentRef.current = false
    paymentMethodRef.current = null
    resetDelivery()   // delivery-1: the next order starts as pickup, with no address
  }

  // ── slot change handler ─────────────────────────────────────────────────────
  // Operator can pick ANY visible slot (manual s.10). The ONLY confirmation is capacity
  // Operator picks a slot → place at it directly, no confirmation. The traffic-light dots already
  // show each slot's load + per-category label, so the operator reads them and makes their own call;
  // the over-capacity "This slot is too full … Use anyway?" modal was removed (operator-only friction,
  // Dominic 2026-06). The CUSTOMER path is unaffected — it's hard-blocked server-side by the same fit
  // check (an over-capacity/too-soon slot is never offered to a customer); this only drops the operator
  // prompt. Empty value clears the selection.
  const handleSlotChange = (value: string) => {
    setManualSlot(value)
  }

  // ── PAID STEP (V9.4) ────────────────────────────────────────────────────────
  // Whether THIS order takes money now. Seeded from the truck default and reset to it after every
  // submit (see resetManual). Entirely inert when the truck has not opted in: showPaidStep false means
  // the confirm bar renders exactly as it did before, and `paymentTaken` is never sent.
  // Resolved by the SHARED helper against the event this order is being placed into — never inline.
  // ⚠️ Reads `liveEvent`, NOT `manualEvent` — see the note at liveEvent. Same event, fresh fields:
  // a walk-up added to Saturday's festival still gets SATURDAY's setting even if the operator is
  // looking at the dashboard on Friday, because liveEvent preserves manualEvent's IDENTITY and only
  // refreshes its VALUES.
  /* ⚠️ THE VAN'S OWN CASH SETTING IS THE FOURTH ARGUMENT (5 October 2026) — a prop, for the reason
   * OrderCard's note gives. Undefined ⇒ the truck default, i.e. today. */
  const { showPaidStep, takesCash } = resolvePaidStep(truck, liveEvent as any, null, vanTakesCash)
  // 🔴 NO REMEMBERED DEFAULT — open-check semantics. Walk-ups and phone orders come through THIS panel
  // with OPPOSITE payment timings, so any truck-level default is wrong about half the time and the
  // operator has to check and flip on every order anyway — worse than no default at all. Instead the
  // confirm bar offers TWO equal actions and the operator picks one per order, at the moment of sale,
  // which is what they are doing regardless.
  // A REF, not state: it is set at the instant of the tap and read inside submitManual, so it survives
  // the override/re-submit recursion (submitManual(true, true) retries) without threading a parameter
  // through three call sites, and it never triggers a render or looks like a sticky selection.
  const takePaymentRef = useRef(false)

  /** The server total the operator confirmed when a line could not be priced from the menu. A REF for
   *  the same reason takePaymentRef is one: it must survive the re-submit recursion without threading
   *  another parameter through submitManual's signature. Echoed back so the server confirms the exact
   *  figure the operator was shown, not whatever it happens to compute on the second pass. Cleared on
   *  every fresh submit so a stale acknowledgement can never authorise a different total. */
  const confirmUnresolvedTotalRef = useRef<number | null>(null)
  // delivery-1b (Dominic, 15 Dec): the operator chose "Place it anyway" on a FULL delivery half-hour. Rides on the payload as
  // `deliveryWindowAck` — the only thing the server accepts a full half-hour with. One order only: cleared by resetManual and
  // by "Pick another time".
  const deliveryWindowAckRef = useRef(false)
  // 🔴 WHICH button is submitting — NOT just "is something submitting". `loading` is one shared boolean,
  // so both confirm buttons read it and BOTH switched to "Confirming…". Only the pressed one should say
  // that; the other must simply disable with its label intact, or the operator cannot tell which action
  // they actually triggered at the moment it matters most.
  // State, not a ref: this drives a LABEL, and a ref change does not re-render.
  const [submitting, setSubmitting] = useState<'take' | 'take-cash' | 'take-card' | 'plain' | null>(null)
  /** WHICH tender, when the truck splits cash from card. Null when it does not — the payment is still
   *  taken, its method simply is not recorded, which is the honest value. Ref for the same reason as
   *  takePaymentRef: it must survive the override/re-submit recursion. */
  // ── 🔴 WHAT THE PLAIN "Take payment" BUTTON RECORDS: `card`, ALWAYS ──────────────────────────
  // Both plain mounts used to set this to `null`, so a walk-up order paid at the hatch booked a ledger
  // row that said nothing about how the money arrived — while the SAME truck's "Mark paid" on an order
  // card recorded `card`. Two paid presses, two answers, one truck.
  // 🔴 THE RULE, AND IT NO LONGER CONSULTS `takes_cash`: an explicit Cash press records `cash`, an
  // explicit Card press records `card`, and a PLAIN press records `card`. `takes_cash` adds a BUTTON;
  // it does not change what the plain button MEANS. An operator with a Cash button in front of them who
  // presses plain instead has taken a card payment, and that is the honest reading.
  // ⚠️ THIS PANEL CANNOT CREATE A STRIPE-SETTLED ORDER — there is no Stripe path in this file at all
  // (its only "stripe" is the word in a comment about a colour band). Every order it books is money
  // taken at the hatch, `channel: 'in_person_other'`, so nothing here can reach an `online` row.
  // ⚠️ `null` REMAINS REACHABLE AND MUST: it is what rides when `takePaymentRef` is false, i.e. an
  // order saved UNPAID, where no payment row is written at all.
  const paymentMethodRef = useRef<'cash' | 'card' | null>(null)
  // 🔴 THE MODAL'S WORDS, NOT A SECOND VOCABULARY. `PaymentActionsModal` prints `Paid in cash` and
  // `Paid on your card machine`; `useGatedActionResult` reuses the lower-case forms for its toasts, and
  // so does this. One fact, one set of words, three surfaces.
  /** How the toast names the payment taken with this order: 'cash', 'card' or 'none' (the words are the toast's). */
  const paidMethod = (): 'cash' | 'card' | 'none' => {
    if (!takePaymentRef.current) return 'none'
    const m = paymentMethodRef.current
    return m === 'cash' ? 'cash' : m === 'card' ? 'card' : 'none'
  }

  // ── submit ──────────────────────────────────────────────────────────────────
  // override=false: normal submit, runs the atomic stock check. On a shortfall the server
  // returns 409 {stock} WITHOUT inserting — we show the real remaining and let the operator
  // choose. override=true (resubmit after "Proceed anyway"): the operator has SEEN the shortfall
  // and deliberately oversells — the server still runs the check, then inserts past it.
  // capacityAck: the operator pressed "Place it anyway" on the over-capacity modal. Distinct from
  // skipFitCheck (a re-entry guard) because it is PERSISTED — it becomes orders.capacity_ack_at, so a
  // deliberate, informed over-capacity placement is later distinguishable from one that arrived via an
  // offline collision. Never set by any other path.
  const submitManual = async (override = false, skipFitCheck = false, capacityAck = false) => {
    if (!hasItems) return
    // delivery-5: the buttons stay live on a delivery with something missing — a press places NOTHING, opens the details panel
    // at the first missing box and marks it (red, "Needed for delivery"); the summary card says what is missing until it is fixed.
    if (!deliveryReady) { setDTried(true); openDeliveryPanel(deliveryMissing); return }
    // delivery-1: a delivery order's ASAP is the first kitchen time whose half-hour has room (pickup: unchanged).
    const effectiveSlot = isDeliveryMode ? (manualSlot || deliveryAsapSlot) : (manualSlot || adjustedAsapSlot?.collection_time || null)

    // ── Confirm-time LIVE capacity check (advisory — never blocks) ───────────────
    // FRESH /api/slots read (no-store) → run the SAME backward-fit engine the customer
    // page uses (projectBackwardOccupancy + fitOrderBackward, mirroring its `unfittableSlots`
    // memo) against the CHOSEN slot for THIS exact basket. The manual path books-as-chosen by
    // design, so this is purely advisory: if the basket doesn't fit, warn so the operator can
    // override (book anyway, maybe moving another customer) or cancel and re-pick. The check
    // fetch is for the CHECK ONLY — it does NOT touch the visible slot state (the post-submit
    // refetch below still refreshes the dots). FAILS OPEN — a flaky/missing check never stops a
    // manual order. skipFitCheck re-entry (the "use anyway" path + the stock-override re-entry)
    // avoids re-looping the prompt. Null/ASAP-unresolved slot → nothing to check.
    // -- THE FIT CHECK NO LONGER STOPS AT THE DEVICE'S CONNECTION -----------------------------------
    // IT USED TO READ `... && isOnline()`, so an order placed offline never consulted capacity at all:
    // no modal, no `capacity_ack_at`, and two customers could hold the same slot with nobody told. The
    // check belongs wherever an order ENTERS THE QUEUE, not wherever the device happens to be online.
    // ONLINE IS UNCHANGED, BYTE FOR BYTE: the fresh no-store `/api/slots` read below still runs and its
    // result still drives the modal. OFFLINE now falls back to the SAME cached inputs the capacity strip
    // in this panel already renders from -- `capacityInputs` and `serverCatConfigs`, which the panel
    // already resolves as `apiCapacityInputs ?? offlineForThisEvent`. No new data source, no new fetch.
    // NOTE: THE OFFLINE ANSWER IS PROVISIONAL AND THE MODAL SAYS SO. Cached occupancy is as fresh as the
    // last successful poll and cannot see orders placed since -- by a customer, or on another device.
    // It can therefore MISS a breach. It cannot invent one that the cached data does not show.
    // NOTE: NO CACHED INPUTS => NO CHECK, exactly as before. An offline device that has never loaded this
    // event has nothing to project from, and a check with no data must not pretend to have run.
    // ── delivery-1b: A FULL DELIVERY HALF-HOUR — warn, then allow (Dominic, 15 Dec). The SAME modal and buttons as an over-capacity
    // kitchen slot; nothing is submitted until the operator answers. Checked from the counts the list was drawn from (the server
    // re-checks under the event lock and answers needsWindowConfirm if the half-hour filled meanwhile — handled below).
    if (isDeliveryMode && effectiveSlot && !deliveryWindowAckRef.current && deliveryWindows && !windowHasRoom(effectiveSlot, deliveryLimits, deliveryWindows.counts)) {
      setCapacityConfirm({ slot: effectiveSlot, variant: 'over', kind: 'delivery', message: deliveryWindowMessage(effectiveSlot), override, stale: false })
      return
    }
    if (!skipFitCheck && effectiveSlot && manualEvent) {
      try {
        let ci: { productionSlotUnits?: Record<string, Record<string, number>>; kitchenCapacity?: number | null; eventStartMins: number; capacityWindowMins?: number; intervalMins?: number; reservations?: EngineReservation[]; batchReservations?: boolean } | null = null
        let freshCfgs: Record<string, { secs: number; batch: number }> = {}
        let stale = false
        if (isOnline()) {
          // 🔴 THE SAME READ THE LIST USES (fetchFreshSlots: operator token, event scope, no-store), and its
          // body is applied to the list too — so after any submit the dots, the labels and the popup were
          // all judged on one response and cannot disagree.
          const checkData = await fetchFreshSlots(manualEvent)
          applyFreshSlots(checkData)
          ci = checkData.capacityInputs ?? null
          freshCfgs = checkData.catConfigs || {}
        } else if (capacityInputs) {
          ci = capacityInputs
          freshCfgs = serverCatConfigs as Record<string, { secs: number; batch: number }>
          stale = true
        }
        if (ci) {
          // Engine clock in (ec — lib/event-window.ts): an overnight event's 00:15 is judged as 24:15. Identity otherwise.
          const ciUnits = ec.keysTo(ci.productionSlotUnits || {})
          const engSlot = ec.to(effectiveSlot)
          const back = projectBackwardOccupancy(
            ciUnits,
            freshCfgs,
            ci.eventStartMins,
            ci.kitchenCapacity ?? null,
            ci.capacityWindowMins ?? 5,
            toEngineReservations(ci.reservations ?? []),
            ci.batchReservations === true,
          )
          // SAME now-clamp rule the panel/customer page use: now-mins for a today event,
          // -Infinity for a future-dated event (mins-of-day would mis-compare across days).
          const nowClamp = fitNowClamp(manualEvent)
          const fit = fitOrderBackward(
            back,
            readyToMins(engSlot),
            basketByCat,
            freshCfgs,
            ci.kitchenCapacity ?? null,
            ci.eventStartMins,
            ci.capacityWindowMins ?? 5,
            nowClamp,
            ciUnits[engSlot] || {},
            ci.batchReservations === true,
          )
          if (!fit.fits) {
            // ── THE COPY IS NOW ENTIRELY fit.why ─────────────────────────────────────────────────
            // Everything that used to live here — capWord/isCounted, the bound_by regex, unitWord, the
            // contributing-orders scan, contributingProductionSlots, fit.peak — was the modal working
            // out for itself what the engine had just decided and thrown away. It is gone. The engine
            // records the windows as it judges them (FitWhy) and lib/slot-fit-message.ts turns them into
            // sentences. ONE calculation, in the place that owns it.
            // `seenTone` vs `freshTone` stays: it is not about capacity arithmetic but about whether the
            // board moved while the operator was typing, which only this component can know.
            const seenTone = slotIndicators.get(effectiveSlot)?.tone ?? 'green'
            const freshStep = backwardWindowStepMins(freshCfgs)
            const freshInterval = ci.intervalMins ?? 5
            const freshPrev = (() => { const ms = manualSlots.map(sl => readyToMins(ec.to(sl.collection_time))).sort((x, y) => x - y); const i = ms.indexOf(readyToMins(engSlot)); return i > 0 ? ms[i - 1] : null })()
            const freshW = freshInterval > 5
              ? coverDotWindows(back, readyToMins(engSlot), freshPrev, freshStep, ci.eventStartMins)
              : (back.pileByStart.get(readyToMins(engSlot)) ?? back.byStart.get(readyToMins(engSlot) - freshStep) ?? null)
            const freshTone = freshW?.tone ?? 'green'

            setCapacityConfirm({
              slot: effectiveSlot,
              variant: fit.why.some(w => w.kind === 'preopen') ? 'toosoon' : (seenTone !== 'red' && freshTone === 'red') ? 'filled' : 'over',
              // Language Phase 2: the slot and the window times in the truck's style (GB as before, US "6:45 PM").
              message: buildFitMessage({ slotLabel: String(formatSlot(effectiveSlot, panelTime)), why: fit.why, catLabel: catLabelFor, clock: hm => formatTime(hm, panelTime), t: fitWords }),
              override,
              stale,
            })
            return // NOTHING is submitted — the modal's buttons decide.
          }
        }
      } catch { /* FAIL OPEN — a flaky check must never block a manual order */ }
    }

    setLoading(true)
    setSubmitting(takePaymentRef.current ? (paymentMethodRef.current ? `take-${paymentMethodRef.current}` as const : 'take') : 'plain')
    try {
      // Client-mint the identity so an OFFLINE create is idempotent on replay (order_key) and carries a
      // stable device-prefixed provisional number until the server assigns the real one.
      const orderKey = newUuid()
      // 🔴 NO PROVISIONAL IS MINTED HERE ANY MORE. It used to be `isOnline() ? '' : mint()`, deciding
      // the customer's number from a DEBOUNCED BANNER SIGNAL that stays true for ~30s after real
      // connectivity loss — so an order placed in that window was sent unmarked, queued unmarked, and
      // renumbered by the server while the card showed a number minted somewhere else entirely.
      // The mint now happens at ENQUEUE time inside gatedAction's queue(), which is the only moment
      // that knows the order is actually going to the outbox, and its value is returned for display.
      // ── placed_at — CLIENT-MINTED AT THE MOMENT OF COMMIT ────────────────────────────────────────
      // Minted HERE, beside order_key, for the same reason order_key is: this is the instant the
      // operator committed, and it is the only instant the server can never reconstruct. created_at is
      // when the ROW was inserted — for an order taken offline and replayed later that is the sync
      // time, hours after the sale. Null-safe end to end: the column is nullable with no default and
      // no backfill, and every reader falls back to created_at when it is absent.
      const placedAt = new Date().toISOString()
      const manualOrder = {
        order_key: orderKey,
        placedAt,
        // Buzzer chosen DURING entry via the grid button below. Null ⇒ none chosen, which is what makes
        // the after-order prompt fire (when the event override is on).
        buzzerNumber: isDeliveryMode ? null : manualBuzzer,   // delivery-1: no buzzer for a delivery order
        // Offline → send the device-prefixed provisional (e.g. 'M3') so the server KEEPS it as the permanent
        // display id (skips its counter) → no renumber on sync. Online → '' → null → server assigns normally.
        // Null on the wire for a LIVE submit — an online order takes the server counter, unchanged.
        // gatedAction's queue() overwrites this key when (and only when) the order is enqueued.
        provisional_id: null,
        customerName: manualName,
        customerPhone: manualPhone || null,
        customerEmail: manualEmail || null,
        // loyalty-3: "use this customer's reward" — an intent; the server decides the reward from the card for this email / phone
        // loyalty-rewards-1: the server picks the free line itself; `item` + `savingMinor` only matter to an OFFLINE replay whose reward
        // can't be used any more (the item was handed over: that unit stays free, no reward used)
        // loyalty-rewards-2: money off sends `amountMinor` (what came off here, never more than the food) for the same offline case
        ...(offOn ? { loyaltyReward: { use: true, amountMinor: toMinorUnits(manualDiscountAmt, truck.money?.currency ?? 'GBP') } }
          : freeOn && freePick ? { loyaltyReward: { use: true, item: freePick.name, savingMinor: freePick.savingMinor } } : {}),
        slot: effectiveSlot,
        items: manualItems,
        deals: appliedDeals.map(d => ({
          name: d.bundle.name,
          slots: d.slots,
          slotModifiers: d.slotModifiers,
          slotNotes: d.slotNotes,
          price: d.bundle.bundle_price,
        })),
        // dealSavings is NOTIONAL ("saved vs buying the deal's items à la carte") — it is NOT money
        // deducted from what the customer pays (manualTotal already IS the deal price). It used to be
        // sent as discountAmt and stored in orders.discount_amt, where every reader treats it as money
        // off: the edit path subtracted it AGAIN from the total, and the confirmation email printed it
        // as a discount line. It now travels in its own field → orders.deal_savings, and discountAmt
        // is a true zero here because a walk-up carries no discount code. loyalty-rewards-2: except a money-off loyalty reward (the server
        // works it out again; this figure is the offline card's only).
        discountAmt: offOn ? manualDiscountAmt : 0,
        dealSavings,
        total: manualTotal,
        subtotal: manualItemsSubtotal,
        notes: manualNotes || null,
        event_id: manualEvent?.id || null,
        event_date: manualEvent?.event_date || null,
        override,
        // The operator was shown the over-capacity modal and chose "Place it anyway". Persisted as
        // orders.capacity_ack_at so an INFORMED over-capacity placement is later distinguishable from
        // one that arrived unattended (offline collision / sync race). Nothing reads it yet.
        capacityAcknowledged: capacityAck,
        // Present ONLY on a re-submit after the operator confirmed a total for lines the menu could
        // not price (409 needsPriceConfirm, below). Null on every normal submit.
        confirmUnresolvedTotal: confirmUnresolvedTotalRef.current,
        // ── 🔴 THE `showPaidStep ? … : false` GATE IS GONE, AND ITS REMOVAL IS HALF THE FIX ──────────
        // It read `paymentTaken: showPaidStep ? takePaymentRef.current : false`, which forced FALSE
        // whenever "Take orders without payment" was OFF — so the one state that means "we ALWAYS take
        // payment at order time" was the one state that could never record one. The button said
        // `Confirm order · £X` and the payload said `paymentTaken: false`, and they agreed with each
        // other while both contradicting the setting.
        // 🔴 THE VALUE NOW COMES FROM THE BUTTON THE OPERATOR PRESSED, and nothing else. Both settings
        // legitimately take payment here — OFF always, ON via the primary button — so there is no truck
        // configuration under which a `true` from this panel should be refused. The server's matching
        // re-check was removed for the same reason; see app/api/dashboard/action/route.ts.
        // ⚠️ `takePaymentRef` is set by EVERY button in the confirm bar before it calls submitManual, so
        // it can never carry a stale value from a previous press. The unpaid button sets it false.
        paymentTaken: takePaymentRef.current,
        paymentMethod: takePaymentRef.current ? paymentMethodRef.current : null,
        // delivery-1: only on a delivery order (a pickup payload is unchanged). The server re-checks the area and the half-hour.
        ...(isDeliveryMode ? {
          orderType: 'delivery' as const,
          ...(deliveryWindowAckRef.current ? { deliveryWindowAck: true } : {}),   // delivery-1b: the operator's "Place it anyway"
          delivery: { street: dStreet.trim(), flat: dFlat.trim() || null, town: dTown.trim(), postcode: dCheckMode === 'address' ? '' : (dFormat.key === 'gb' ? formatPostcode(dPostcode) : tidyPostcode(dFormat, dPostcode)), note: dNote.trim() || null, deliverAnyway: dCheck?.result !== 'inside' && dAnyway, ...(dRegion.trim() ? { region: dRegion.trim() } : {}),
            // delivery-7: staff changed the charge on this order — minor units; the server checks it (staff path only) and marks it edited.
            ...(dFeeEdit != null ? { feeMinor: dFeeEdit } : {}) },
        } : {}),
      }
      // 🔴 ONE-SHOT, CONSUMED THE MOMENT IT IS READ. An acknowledgement authorises ONE total on ONE
      // submit. Left set, it would ride silently onto the next order and could authorise a figure the
      // operator never saw. If this submit comes back needing a price confirmation again — a stock
      // override re-submit, say — the operator is asked again, which is the correct cost.
      confirmUnresolvedTotalRef.current = null
      // Through the offline GATE: online → normal write; native + unreachable → durable outbox + queued.
      const result = await gatedAction({
        url: '/api/dashboard/action',
        kind: 'create', order_key: orderKey, eventId: manualEvent?.id ?? null, online: isOnline(),
        body: { token, pin, action: 'manual', manualOrder },
      })
      // OFFLINE → durably queued. Optimistically add to the isolated device-queued list so the walk-up shows
      // now (cleared on the reconnect drain; the merge NEVER touches fetchAll). Skip the online-only 409
      // override flow + stock decrement below.
      if (result.queued) {
        // ── 🔴 THE PLACEHOLDER FOLLOWS THE QUEUE DECISION, NOT A SEPARATE CONNECTIVITY GUESS ──────────
        // DEVICE-CONFIRMED 14 August 2026: a bare '#' card and a '#N7' card on screen at the same time.
        // TWO things decided the same outcome and disagreed. `isOnline()` at :1031 decided the NUMBER;
        // `gatedAction` decided whether the order QUEUED — and it has TWO routes into queue(): the
        // known-offline check on `online === false`, and a CATCH on a thrown fetch. Reachability needs
        // three consecutive failed pings (~30s) to flip, so inside that window the app believes it is
        // online (no placeholder minted, `provisional === ''`) while the POST is already failing and the
        // order queues anyway. The card then rendered `#{order.id}` over an empty string: a bare '#'.
        // 🔴 `result.queued` IS THE AUTHORITY, because it is the thing that queued it. One decision, one
        // answer — and it is available here, before the optimistic object exists.
        // ── 🔴 THE DISPLAY READS WHAT WAS SENT. THERE IS NO SECOND MINT. ─────────────────────────
        // This line used to mint a FRESH number whenever the pre-mint had been skipped — so the card
        // showed N41 while the queued body carried null and the server assigned 41. Two expressions, two
        // answers, and the customer held the one that lost.
        // 🔴 THE REASSURING COMMENT THAT STOOD HERE IS DELETED, NOT ANNOTATED. It declared this number
        // inconsequential, which was true when written — the server renumbered EVERY offline order then,
        // so a display-only number cost nothing. Adopt-verbatim turned the displayed number into a
        // promise to a customer and nothing re-examined the claim. Removed rather than left standing
        // beside its correction: a stale reassurance is worse than no comment at all.
        // ⚠️ `result.provisional_id` is set by queue() for every queued create, so this cannot be empty
        // on this branch; the `?? ''` is a type guard, not a fallback path.
        const displayId = result.provisional_id ?? ''
        const optimistic = {
          id: displayId, order_key: orderKey,
          customer_name: manualName || WALK_UP_NAME, customer_phone: manualPhone || null, customer_email: manualEmail || null,
          slot: effectiveSlot, event_date: manualEvent?.event_date ?? null, event_id: manualEvent?.id ?? null,
          van_id: null, status: 'confirmed', items: manualItems, deals: manualOrder.deals,
          subtotal: manualItemsSubtotal, total: payTotal, notes: manualNotes || null,   // delivery-7: payTotal = manualTotal on pickup
          /* ── 🔴 PHASE 3 SCREENS — THE OFFLINE WALK-UP TOTAL INCLUDES TAX (foundations gap 1) ──────────
           * Where tax is added at checkout the server stores food + tax for a walk-up, so the card shown
           * before the round trip must too. The SAME pure engine, channel `walk_up` (tax yes, no fee, no
           * tip), on the truck's rules from /api/dashboard (`truck.charge_rules`). Spread AFTER `total`, so
           * it overrides it. 🔴 A UK TRUCK HAS NO `charge_rules`: nothing is spread, the object is exactly
           * what it was, and food = total as before. */
          ...(truck.charge_rules ? (() => {
            // world-countries-1: the truck's currency's minor units (whole yen for JPY), never ×100.
            const cur = truck.money?.currency ?? 'GBP'
            const foodMinor = toMinorUnits(manualTotal, cur)
            const rules = rulesFromCheckout(truck.charge_rules)
            // france-vat-1: where tax is ADDED and a dish has its own rate, split the food by rate as the server will (lib/order-tax.ts).
            const book = !rules.taxInclusive ? taxBookFrom(truckMenu?.items ?? [], cur) : null
            const foodParts = book && bookHasOwnRates(book) ? lineTax({
              items: manualItems, deals: appliedDeals.map(d => ({ name: d.bundle.name, price: d.bundle.bundle_price + (d.modifierExtra || 0), slots: d.slots, slotModifiers: {} })),
              foodMinor, book, defaultRate: rules.taxRateMilli, currency: cur,
            }).parts : null
            const c = computeOrderCharges({ foodMinor, rules, channel: 'walk_up', foodParts, ...(isDeliveryMode ? { deliveryMinor: deliveryFeeMinor } : {}) })
            return { total: toMajor(c.totalMinor, cur), total_minor: c.totalMinor, ...c.snapshot }
          })() : {}),
          // delivery-7: the card before the round trip carries the charge, and whether staff changed it (as the server stores).
          ...(!truck.charge_rules && isDeliveryMode ? { delivery_fee_minor: deliveryFeeMinor } : {}),
          ...(isDeliveryMode ? { delivery_fee_edited: dFeeEdit != null } : {}),
          // 🔴 DERIVED FROM THE SAME VALUE THAT WAS QUEUED, NOT A LITERAL (14 August 2026). This read
          // `payment_status: 'unpaid'` — a hardcoded string, eight lines after `paymentTaken` was
          // captured at :1093 and queued correctly at :1102. The payload was always right; only this
          // object said otherwise. Reading `manualOrder.paymentTaken` means the local object and the
          // outbox body cannot diverge, because they are now the same value.
          // 🔴 THIS ALONE DOES NOT MAKE THE CARD RENDER AS PAID, AND MUST NOT BE READ AS THE FIX FOR
          // THAT. OrderCard decides paid-ness from `getOrderBalance(order, ledgerRows)`, whose
          // BalanceableOrder type is `{ total_minor?, total? }` — it never reads payment_status at all.
          // Offline there are no ledger rows, so the balance is still the full total and "Mark paid"
          // still renders. See docs/offline-paid-state-report.md.
          // ⚠️ types.ts records that payment_status is a DERIVED CACHE that "must never be hand-written",
          // and this line hand-writes it either way. It is corrected here rather than removed because
          // removing a field from the optimistic object is a wider change than this task allows.
          order_type: isDeliveryMode ? 'delivery' : 'collection', payment_status: manualOrder.paymentTaken ? 'paid' : 'unpaid', created_at: new Date().toISOString(),
          // 🔴 THE TRUCK'S CURRENCY AND COUNTRY — exactly what the 20261010 trigger stamps on the real row,
          // so the card and a ticket printed before the round trip show the same currency the server will.
          currency: truck.currency ?? truck.money?.currency ?? null, country: truck.country ?? null,
        } as unknown as Order
        onOrderKey?.(orderKey)   // demo-kitchen-3: the walkthrough's board shows this order too (inert unless passed)
        onOrderPlaced(optimistic)
        // Same value as the card, for the same reason: on route 2 this read "Order  saved" with a hole
        // where the number belongs.
        // ⚠️ THE SYNC CLAUSE IS GONE ON PURPOSE (14 August 2026): OfflineBanner says "will sync when you're
        // back online" persistently, with a count. The toast's job is IDENTITY — which order was saved.
        // ⚠️ THE METHOD RIDES BESIDE THE IDENTITY, IN PaymentActionsModal's OWN WORDS — `paid in cash` /
        //    `paid on your card machine`. Silent when nothing was recorded (an unpaid save), which is
        //    the string this line always was.
        showToast(t('savedToast', { id: displayId, paid: paidMethod() }), 'success')
        resetManual(); setShowOrderSheet(false); setLoading(false); setSubmitting(null)
        return
      }
      const data = result.data ?? {}
      // events-overlap-2: the event is not approved. Nothing was inserted; the basket stays. The dashboard opens its
      // approve dialog for that event (app/api/dashboard/action/route.ts `event_not_approved`).
      if (result.status === 409 && data?.code === 'event_not_approved') {
        showToast(errorText(tErr, data, ''), 'error')
        if (onRequestApprove && manualEvent?.id) onRequestApprove(String(data.event_id || manualEvent.id))
        return
      }
      // delivery-1b: the half-hour filled after the list was drawn — the same warning; "Place it anyway" re-sends with the ack.
      // delivery-2: the server checked the FULL address (a 'postcodeThenAddress' country) and it is outside the area or not found —
      // shown on the result line, where "Deliver anyway" takes it.
      if (result.status === 409 && data?.deliveryArea && typeof data.deliveryArea === 'object') {
        const a = data.deliveryArea as { result?: DeliveryCheck['result']; distance_m?: number | null; radius_m?: number | null }
        setDCheck({ result: a.result ?? 'not_found', distance_m: a.distance_m ?? null, radius_m: a.radius_m ?? null, postcode: dCheck?.postcode ?? dPostcode, town: null, by: 'address' })
        setDAnyway(false)
        return
      }
      if (result.status === 409 && data?.needsWindowConfirm && effectiveSlot) {
        setCapacityConfirm({ slot: effectiveSlot, variant: 'filled', kind: 'delivery', message: deliveryWindowMessage(effectiveSlot), override, stale: false })
        return
      }
      // Lock contention past the budget (rare): server did NOT insert — keep the order, retry.
      if (result.status === 409 && data?.retry) {
        showToast(t('busyRetry'), 'error')
        return
      }
      // Category CLOSED: the operator turned this category off for the event (online orders closed). They
      // can still add for the HATCH via the informed override (same shape as the stock override). Checked
      // before the stock branch — it's a hard stop, not a shortfall.
      if (result.status === 409 && data?.categoryClosed) {
        const cats: string[] = Array.isArray(data.categories) ? data.categories : []
        const detail = cats.length ? t('catsClosed', { n: cats.length, cats: cats.join(', ') }) : t('aCatClosed')
        const proceed = window.confirm(t('addAnywayConfirm', { detail }))
        if (proceed) { await submitManual(true, true); return }
        return // Edit/Cancel — keep the order in the panel
      }
      // Stock shortfall: the atomic check RAN and reported the real remaining. INFORMED override
      // — operator proceeds anyway (deliberate oversell) or cancels to edit. Not inserted yet.
      if (result.status === 409 && data?.stock) {
        const shortItems: { name: string; remaining: number }[] = Array.isArray(data.items) ? data.items : []
        const detail = shortItems.length
          ? shortItems.map(s => t('stockShort', { name: s.name, remaining: String(s.remaining) })).join('\n')
          : t('stockLow')
        const proceed = window.confirm(t('oversellConfirm', { detail }))
        // skipFitCheck=true: the fit check already ran (and passed/was overridden) before this
        // POST — re-entry for the stock override must not re-prompt the fit modal.
        if (proceed) { await submitManual(true, true); return }
        return // Edit/Cancel — keep the order in the panel for adjustment, not inserted
      }
      // ── 🔴 A LINE THE MENU CANNOT PRICE ────────────────────────────────────────────────────────
      // The server prices every line from this truck's menu. A name it cannot find there — a dish
      // renamed or deleted since this basket was built, an extra no longer offered on that dish — has
      // no authoritative price, so rather than guessing (which would be the client pricing the order
      // again) it reports what it could not price and the total it WOULD store, and asks. An operator
      // is standing here, so this is a question; the customer path, where nobody is, refuses instead.
      // Nothing was inserted — the basket is intact either way.
      // ⚠️ A hand-set price is NOT an unresolved: the operator answering is the answer.
      if (result.status === 409 && data?.needsPriceConfirm) {
        const list: { kind: string; name: string; on?: string }[] = Array.isArray(data.unresolved) ? data.unresolved : []
        const detail = list.length
          ? list.map(u => t('notOnMenu', { name: u.name, hasOn: u.on ? 'yes' : 'no', on: u.on ?? '' })).join('\n')
          : t('somethingNotOnMenu')
        const proceed = window.confirm(t('saveAtConfirm', { detail, amount: amount(Number(data.total ?? 0)) }))
        if (proceed) {
          confirmUnresolvedTotalRef.current = Number(data.total ?? 0)
          // skipFitCheck=true for the same reason the stock override passes it: the fit check already
          // ran before this POST and must not re-prompt. `override` is carried through unchanged —
          // this is a pricing answer, not a stock decision, and must not silently authorise an oversell.
          await submitManual(override, true)
          return
        }
        return // Edit/Cancel — keep the order in the panel, nothing written
      }
      // Option shared-pool shortfall (D2): a tracked modifier option ran out. SHARED POOL — overriding
      // oversells it across ALL dishes that use it (not just this one). Same override→re-submit shape.
      if (result.status === 409 && data?.optionStock) {
        const opt = data.optionName || t('anOption')
        const proceed = window.confirm(t('optionOversellConfirm', { option: opt }))
        if (proceed) { await submitManual(true, true); return }
        return // Edit/Cancel — keep the order in the panel
      }
      // WEB offline: the gate couldn't reach the server (fetch threw → no HTTP status, and nothing was
      // queued). The web dashboard has NO durable outbox, so instead of the bare "Failed" toast, be explicit:
      // the order was NOT sent and the basket stays in this panel (no resetManual on this path) so the operator
      // can retry on reconnect WITHOUT re-entering it. Do NOT imply durability — a refresh/navigation loses it.
      // (Native never reaches here: the gate queues to the outbox and returns result.queued, handled above.)
      if (!isNativeApp() && !result.queued && result.status == null) {
        showToast(t('offlineNotSent'), 'error')
        return
      }
      if (!result.ok) throw new Error(errorText(tErr, data, ''))
      // ── "Take payment £X" WENT THROUGH; THE MONEY DID NOT ────────────────────────────────────────
      // 🔴 THE THIRD paymentWarning PRODUCER, and the one whose lie lasts longest. The walk-up
      // paid-at-order path fails OPEN on the ledger write (action/route.ts:~1237): the ORDER is created
      // and only the charge is lost, so the operator who just took £X at the counter sees "confirmed"
      // and a card with no PAID chip. Nothing said the money was not recorded.
      // ⚠️ REPLACES the confirmation toast rather than following it — same rule as the dashboard's
      // completion toast. The order really was created; saying so in green alongside a red warning is
      // how an operator ends up reading only the green one.
      // The card marker is the durable half: this order stays ON the board, so the next poll renders
      // ⚠ PAYMENT NOT RECORDED on its card with a repair beside it. No new alerting mechanism here.
      if (data.paymentWarning) {
        showToast(t('paymentNotRecorded', { id: String(data.orderId) }), 'error', { duration: 20000 })
      } else {
        showToast(t('confirmedToast', { id: String(data.orderId), paid: paidMethod() }))
      }
      if (manualItems.length) {
        const categoryMap: Record<string, string> = {}
        manualItems.forEach(item => {
          const mi = truckMenu?.items.find(m => m.name === item.name)
          if (mi) categoryMap[item.name] = mi.category
        })
        await staffFetch('/api/dashboard/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, pin, action: 'decrement_stock', items: manualItems, categoryMap }),
        }).catch(() => null)
      }
      // ── AFTER-ORDER BUZZER PROMPT ────────────────────────────────────────────────────────────────
      // 🔴 FIRED HERE, AFTER THE SUCCESS TOAST AND BEFORE resetManual(), AND THE POSITION IS THE POINT.
      // The operator still has the order in front of them — the basket, the name, the total are all
      // still on screen — so "which buzzer did you just hand them" is a question about something they
      // can still see. Move it below resetManual() and they are staring at an empty panel; move it
      // above the toast and they have no confirmation the order even saved.
      //
      // 🔴 BLOCKING, WITH NO BACKDROP DISMISS. A mis-tap outside the modal during a rush is the exact
      // failure this exists to prevent: a pager handed over with no record of which one. The only two
      // exits are picking a number and pressing "No buzzer", and BOTH are active choices.
      // ⚠️ The escape reads "No buzzer", NEVER "Skip" — no skip affordance exists anywhere in this app,
      // and "skip" frames a made decision as something left undone.
      //
      // CREATION ONLY. The edit path never re-prompts: an operator amending an order has not just
      // handed over a new pager, and a modal on every edit would be noise.
      //
      // Conditions: the van has buzzers AND this event prompts AND no buzzer was chosen during entry.
      // A failure inside the prompt must never strand the panel — the whole block is best-effort and
      // the flow continues to resetManual() regardless.
      if (buzzerCount != null && buzzerPromptEnabled && manualBuzzer == null && data?.orderId && !isDeliveryMode) {
        try {
          await new Promise<void>(resolve => {
            setBuzzerPrompt({ orderKey, orderId: String(data.orderId), resolve })
          })
        } catch { /* never block the reset on the prompt's own failure */ }
      }

      resetManual()
      setShowOrderSheet(false)
      if (manualEvent) {
        await fetchManualSlots(manualEvent.event_date, manualEvent.start_time, manualEvent.end_time)
      }
      onOrderKey?.(orderKey)   // demo-kitchen-3: the walkthrough's board shows this order too (inert unless passed)
      onOrderPlaced()
    } catch (err: any) {
      showToast(err.message || t('failed'), 'error')
    } finally {
      setLoading(false)
      setSubmitting(null)
    }
  }

  // ── shared JSX pieces ───────────────────────────────────────────────────────

  // ── THE SLOT <select> LOOK — SHARED BY BOTH BRANCHES ────────────────────────────────────────────
  // 🔴 appearance-none IS WHY THIS EXISTS. The class list already said rounded-xl, the same as the
  // customer-name input and the buzzer button beside it — but a native <select> on macOS/desktop keeps
  // the OS control chrome, and that chrome's own corner radius WINS over border-radius. So the box
  // rendered squarer than everything around it on desktop while looking correct on iOS, which does not
  // apply that chrome. appearance-none drops it and lets rounded-xl actually take effect.
  // ⚠️ Dropping the native chrome also drops the native dropdown arrow, so one is supplied here as a
  // background SVG rather than a wrapper element: the select is a flex child (flex-1 min-w-0) in the
  // time+buzzer row, and wrapping it would move that sizing onto a div and re-open the width work.
  // pl-3 pr-9 (was px-3) reserves the arrow's column so a long option label can never run under it.
  // Defined once and used by BOTH branches below — they were already byte-identical and must stay so.
  // ── THE REFUSAL MARKER (19 September 2026) ──────────────────────────────────────────────────────
  // 🔴 A TEXT CROSS, BECAUSE THE LIST IS A NATIVE <select>. The rows are OS-drawn <option> elements and
  // the dot is an emoji INSIDE the option's text: there is no element to stroke, and per-option styling is
  // ignored on macOS and iOS (the `color` below still greys on Android and desktop Chrome, so it stays).
  // So the mark is a character, LEADING the row, where the eye scans first.
  //
  // ⚠️ EVERY ROW CARRIES A MARKER so the times — and with them the dots — stay in one column, and the two
  // markers must be the SAME WIDTH. That is the whole difficulty: an <option> is drawn in the OS's own
  // proportional UI font, which the page can neither measure nor override.
  //
  // 🔴 THE PAIR IS MATCHED BY DEFINITION, NOT BY EYE. Guessing a space was a dead end — U+2007 FIGURE
  // SPACE came out slightly wider than ✕ (U+2715), U+2002 EN SPACE slightly narrower, and there is no
  // standard space in between. So the marker is now `×` U+00D7 MULTIPLICATION SIGN, a MATHEMATICAL
  // OPERATOR, which text fonts set to the width of a DIGIT so that operators line up in columns of
  // figures — and U+2007 FIGURE SPACE *is*, by its Unicode definition, the width of a digit. The two are
  // specified to match, in any font that honours either, rather than happening to match in one.
  // 🔴 IF IT IS STILL OFF, the font does not honour the convention, and no other character will fix it:
  // the answer is then to drop the padding and put the mark AFTER the dot, where every row begins with a
  // fixed-width "HH:MM " and alignment needs no matching at all.
  // ⚠️ NEITHER IS RENDERED ON AN EMPTY ORDER: with nothing in the basket no time can be refused, and the
  // list must look exactly as it does today.
  /** 🔴 THE BACKSTOP. However the list was reached, a snapshot older than this is re-read BEFORE the
 *  list is used. It is not a poll: the 5 s throttle still applies, and nothing is read while the tab is
 *  hidden or the device offline. It exists so that a refresh trigger which fails to fire — a dropped
 *  dashboard refetch, a realtime event that never arrived, a tab restored from bfcache — costs the
 *  operator 10 s of staleness rather than a page reload. */
const SLOT_SNAPSHOT_MAX_AGE_MS = 10_000
const CROSS_MARK = '\u00d7 '        // × + space — this order cannot be ready by then
  const BLANK_MARK = '\u2007 '        // figure space + space — a digit's width, the same as ×, no mark
  const SLOT_SELECT_CLASS = 'flex-1 min-w-0 appearance-none border border-slate-200 rounded-xl pl-3 pr-9 py-3 text-sm font-medium text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-teal-400'
  const SLOT_SELECT_STYLE: React.CSSProperties = {
    backgroundImage:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='%2364748b' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 8l4 4 4-4'/%3E%3C/svg%3E\")",
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'right 0.75rem center',
    backgroundSize: '1.1rem',
  }

  // loyalty-3: from a 390px-wide panel (400px until website-features-1) the name and the time share ONE row (name flexible, time 170px) — the wrappers below turn into
  // `display: contents` there, so the select, the buzzer and the ready line become cells of submitFields' name/time grid; under 390px
  // everything stacks exactly as before. The buzzer (when the van has them) takes its own row under the pair, so nothing gets taller.
  // website-features-1 item 8b (Dominic, the loyalty-3 review): the one-row threshold is 390px (was 400px), so the 1024 and 1512 laptop
  // widths get the one-row layout too.
  const NT_SELECT = ` @min-[390px]:col-start-2 @min-[390px]:row-start-1`
  // ── website-features-1 item 8a: THE CLOSED PICKER SHOWS ONLY THE TIME ──────────────────────────────────────────────────────────
  // A native <select> draws its closed box from the chosen <option>'s text, and that text is the full row ("12:15 🟠 3 Pizza · Not enough
  // time") — too long for the 170px box. So the select's own text is transparent and a span drawn OVER it shows only the time ("12:15";
  // ASAP: "⚡" and its time, or "⚡ ASAP" with none), plus a small warning triangle when the time is tight (amber), full or over capacity
  // (red), can't be ready for this basket, or is after closing. The open list is untouched (each <option> sets its own colour back), and
  // assistive tech still reads the chosen option's full text from the select itself — the span is aria-hidden.
  const closedSlot = (() => {
    if (!manualSlot) {
      const time = hasItems && adjustedAsapSlot && !asapNoFit ? formatSlot(adjustedAsapSlot.collection_time, panelTime) : null
      return { text: `⚡ ${time ?? t('asap')}`, warn: asapNoFit ? 'red' as const : null }
    }
    const slot = manualSlots.find(x => x.collection_time === manualSlot)
    const text = String(formatSlot(manualSlot, panelTime))
    if (!slot) return { text, warn: null }
    if (slot.is_grace) return { text, warn: 'amber' as const }
    const ind = slotIndicatorFor(slot)
    const wontFit = hasItems && manualFitWhy.has(slot.collection_time)
    return { text, warn: ind.tone === 'red' || ind.overTotal > 0 || wontFit ? 'red' as const : ind.tone === 'amber' ? 'amber' as const : null }
  })()
  const pickupSlotSelector = (
    <div className="@min-[390px]:contents">
      {/* ── TIME + BUZZER SHARE ONE ROW ───────────────────────────────────────────────────────────
          items-stretch, so both controls are exactly the height of the taller one — the buzzer button
          can never end up a shorter target than the select it sits beside.
          🔴 TOUCH TARGET: both are px-3 py-3 text-sm ⇒ 20px line + 24px padding + 2px border = 46px,
          and the button additionally carries an explicit min-h-[44px] floor so no future text or font
          change can take it under the 44px minimum. This is tapped mid-service on an iPad.
          WIDTHS: the select is flex-1 min-w-0 (takes everything left over and is allowed to shrink);
          the button is shrink-0 (keeps its natural ~110px and never compresses). The select therefore
          gives up width, never the touch target. */}
      <div className="flex items-stretch gap-2 @min-[390px]:contents">
      {manualSlots.length > 0 ? (
        <div className={'relative flex flex-1 min-w-0' + NT_SELECT} data-slot-picker="">
        <select
          value={manualSlot}
          onChange={e => handleSlotChange(e.target.value)}
          // SAFETY NET (18 September 2026): opening the list asks for a fresh read — pointer or keyboard —
          // through the throttled refresher. Synchronous and fire-and-forget: it never delays the open.
          onPointerDown={() => { capacityRefresher.request('dropdown-open') }}
          onFocus={() => { capacityRefresher.request('dropdown-focus') }}
          className={SLOT_SELECT_CLASS + ' w-full text-transparent [&>option]:text-slate-900'}
          style={SLOT_SELECT_STYLE}
        >
          {/* Show the concrete earliest-fitting time ONLY once the basket has items — empty-basket
              "earliest" (event open) is misleading and jumps as soon as an item is added. Display-only. */}
          <option value="">{`⚡ ${asapNoFit ? t('asapNoFit') : (hasItems && adjustedAsapSlot) ? t('asapAt', { time: formatSlot(adjustedAsapSlot.collection_time, panelTime) }) : t('asap')}`}</option>
          {/* PAST = the SINGLE live source of truth isSlotPast(eventTz) — never the cached server
              is_past flag (stale once the clock advances; on Vercel it's UTC, an hour off in BST).
              Operators see every slot from NOW including the imminent next one (isSlotPast excludes
              only genuinely-elapsed slots, no +5 grace); too-soon/full slots stay visible with their
              traffic-light. */}
          {manualSlots.filter(s => s.is_grace || !isSlotPast(s, eventTz, manualEvent?.event_date, manualEvent)).map(s => {
            if (s.is_grace) return <option key={s.collection_time} value={s.collection_time}>{`⚠️ ${t('afterClosing', { time: formatSlot(s.collection_time, panelTime) })}`}</option>
            const ind = slotIndicatorFor(s)
            // ❗ = this window is STRICTLY OVER the ceiling, not merely full. Red alone conflates the
            // two (tone goes red at conc >= ceiling), so an at-capacity slot and an over-subscribed
            // one were indistinguishable. A permanent property of the slot's load — it does NOT clear
            // when an operator acknowledges a placement. Mark only, no wording, by design.
            // B3: the basket-aware verdict, AFTER the dot and its "{n} {Category}" label, both untouched.
            // 19 September 2026: the wording, the separators AND the decision to show it at all now live in
            // ONE place — formatFitSuffix (lib/slot-display). "Not enough time", on GREEN and AMBER only; a red
            // dot already says the kitchen is full and does not repeat itself.
            // Still selectable — picking it is allowed and raises the same popup at submit, which is the
            // one place the operator can read WHY and choose "Place it anyway".
            const wontFit = manualFitWhy.has(s.collection_time)
            // A time blocked by an OVERLAPPING batch carries a reason ("Full" / "{n} free") instead of a
            // count; a time with its own booking keeps the count. Both are `ind.label`, from the ONE shared
            // formatter in lib/slot-display.
            // 🔴 THIS PANEL NO LONGER RE-FORMATS THE LABEL (19 September 2026). It used to call
            // formatOverlapLabel again with its own "next free" — the earliest later time THIS order fits —
            // because the label carried that wording and the order in hand had a different answer to it
            // than an empty basket would. The wording is gone, so the two answers collapsed into one and
            // the second calculation went. One helper, one string, every operator surface.
            const label = ind.label
            // 🔴 NEVER `disabled`. A refused time stays SELECTABLE: picking it raises the "Can't be ready
            // by {T}" popup, which is the one place the operator reads why and can choose "Place it
            // anyway". `disabled` would take the row out of the tab order and out of the picker entirely,
            // which is the opposite of what the mark is for — it flags the time, it does not withhold it.
            const mark = hasItems ? (wontFit ? CROSS_MARK : BLANK_MARK) : ''
            return <option key={s.collection_time} value={s.collection_time} style={wontFit ? { color: '#94a3b8' } : undefined}>{mark}{formatSlot(s.collection_time, panelTime)} {ind.emoji}{ind.overTotal > 0 ? '❗' : ''}{label ? ` ${label}` : ''}{formatFitSuffix(ind.tone, wontFit, !!label, fitSuffixWords)}</option>
          })}
        </select>
        {/* item 8a: the closed box's words — the time only, and the warning triangle (see closedSlot) */}
        <span aria-hidden="true" data-slot-closed={closedSlot.warn ?? 'ok'}
          className="pointer-events-none absolute inset-y-0 left-0 right-9 flex items-center gap-1.5 pl-3 text-sm font-medium text-slate-900 min-w-0">
          <span className="truncate">{closedSlot.text}</span>
          {closedSlot.warn && (
            <svg viewBox="0 0 20 20" className={`h-4 w-4 shrink-0 ${closedSlot.warn === 'red' ? 'text-red-600' : 'text-amber-500'}`} fill="currentColor" data-slot-warn={closedSlot.warn}>
              <path fillRule="evenodd" d="M8.48 2.64a1.75 1.75 0 0 1 3.04 0l6.25 11.1A1.75 1.75 0 0 1 16.25 16.35H3.75a1.75 1.75 0 0 1-1.52-2.61l6.25-11.1ZM10 6.5a.85.85 0 0 0-.85.85v3.6a.85.85 0 1 0 1.7 0v-3.6A.85.85 0 0 0 10 6.5Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" clipRule="evenodd" />
            </svg>
          )}
        </span>
        </div>
      ) : (
        <select
          value={manualSlot}
          onChange={e => setManualSlot(e.target.value)}
          className={SLOT_SELECT_CLASS + NT_SELECT}
          style={SLOT_SELECT_STYLE}
        >
          <option value="">{`⚡ ${t('asap')}`}</option>
          {(() => {
            const startMins = manualEvent ? (() => { const [h, m] = manualEvent.start_time.split(':').map(Number); return h * 60 + m })() : 10 * 60
            // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT ends on the next day (lib/event-window.ts): the loop runs to its end on
            // the event's timeline (00:30 → 1470) and writes each time canonically (t % 1440 → "00:15"). Otherwise as before.
            const endMins = manualEvent ? (crossesMidnight(manualEvent.start_time, manualEvent.end_time)
              ? eventEndMins(manualEvent.start_time, manualEvent.end_time) as number
              : (() => { const [h, m] = manualEvent.end_time.split(':').map(Number); return h * 60 + m })()) : 22 * 60 + 30
            const opts: string[] = []
            for (let t = startMins; t <= endMins; t += 5) {
              opts.push(`${String(Math.floor((t % 1440) / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`)
            }
            // Same INVARIANT as the capacity dropdown: never offer a slot before now (this fallback
            // previously had NO past filter — a past time was selectable). isSlotPast in the event tz.
            return opts
              .filter(time => !isSlotPast({ collection_time: time }, eventTz, manualEvent?.event_date, manualEvent))
              .map(time => <option key={time} value={time}>{formatSlot(time, panelTime)}</option>)
          })()}
        </select>
      )}
      {/* ── BUZZER, DURING ENTRY ─────────────────────────────────────────────────────────────────
          Gated on buzzerCount alone (NOT buzzerPromptEnabled): assigning by hand is always valid, and
          an event that has turned the automatic prompt off has not stopped handing out buzzers.
          Neutral until set, then it states the number and switches to the same white-on-slate chip
          treatment the order card uses — one visual language for "this order has buzzer N", not two.
          shrink-0 + whitespace-nowrap + min-h-[44px]: it keeps its natural width and its full height at
          every viewport, so a narrow screen costs the SELECT width, never this touch target. */}
      {buzzerCount != null && (
        <button
          type="button"
          onClick={() => setShowBuzzerPicker(true)}
          className={`shrink-0 min-h-[44px] whitespace-nowrap rounded-xl px-3 py-3 text-sm font-semibold border transition-colors @min-[390px]:col-span-2 @min-[390px]:row-start-2 @min-[390px]:justify-self-start ${
            manualBuzzer != null
              ? 'bg-white text-slate-900 border-slate-300'
              : 'bg-white text-slate-400 border-slate-200 hover:text-slate-600 hover:border-slate-300'
          }`}
        >
          {`🔔 ${manualBuzzer != null ? t('buzzerN', { number: String(manualBuzzer) }) : t('addBuzzer')}`}
        </button>
      )}
      </div>
      {/* ASAP-only: the ready estimate is meaningless once a specific slot is picked
          (manualSlot set). manualSlot === '' is the ASAP/default state (the "ASAP — {time}"
          option's value=""), the same truth the dropdown uses — no new source. */}
      {!manualSlot && asapNoFit ? (
        // Engine found NO genuinely-fitting slot all day (truly over capacity). Tell the truth — do
        // NOT show a basket-blind "around 16:40". The operator can still pick a specific slot + override.
        <p className="text-xs text-red-600 font-semibold mt-1.5 @min-[390px]:col-span-2 @min-[390px]:-mt-1.5">⚠ {t('noSlotFits')}</p>
      ) : !manualSlot && readyTime && (() => {
        const isFutureDay = manualEvent && manualEvent.event_date > getLocalDateInTz(eventTz)
        const dateLabel = isFutureDay
          ? formatYmdShortMonth(manualEvent!.event_date, panelTime, { weekday: 'short', day: 'numeric', month: 'short' })
          : null
        // Sub-label time + minutes come from `readyTime`/`readyMinsFromNow`, anchored to the engine's
        // ASAP slot (adjustedAsapSlot): ready ALWAYS agrees with the dropdown slot — equal to it when
        // load/ceiling set the slot, or honest-early (the ungridded estimate ≤ the slot) only when the
        // slot is late purely by gridding. Falls back to the queue-batch estimate when there's no fit slot.
        const m = readyMinsFromNow
        const hrs = Math.round(m / 30) / 2
        const wait = m < 60
          ? t('waitMins', { n: m, count: String(m) })
          : t('waitHours', { n: hrs, count: String(hrs) })
        return isFutureDay ? (
          <div className="mt-2 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2.5 flex items-center gap-2 @min-[390px]:col-span-2 @min-[390px]:-mt-1">
            <span className="text-teal-600 text-base">⚡</span>
            <div>
              <p className="text-sm font-black text-teal-800">{t('readyAround', { time: formatSlot(readyTime, panelTime) })}</p>
              <p className="text-xs text-teal-600 font-medium">{dateLabel}</p>
            </div>
          </div>
        ) : (
          <p className="text-xs text-green-600 font-medium mt-1.5 @min-[390px]:col-span-2 @min-[390px]:-mt-1.5">⚡ {t('readyWait', { wait, time: formatSlot(readyTime, panelTime) })}</p>
        )
      })()}
    </div>
  )

  // ── delivery-1: THE DELIVERY TIME LIST ─────────────────────────────────────────────────────────────
  // The SAME kitchen times (the value sent is still the kitchen READY slot — the server adds the delivery minutes), each shown as
  // its DELIVERY time. A full half-hour is greyed and cannot be picked; nothing is offered whose delivery would land after the
  // event's end. No buzzer for a delivery order. The kitchen's dot rides along so the load is still visible.
  const deliveryNowMins = manualEvent && ec.overnight ? nowOnEvent(manualEvent.event_date, eventTz) : getNowMinsInTz(eventTz)
  const deliveryIsToday = !!manualEvent && manualEvent.event_date <= getLocalDateInTz(eventTz)
  const deliverySlotSelector = (
    <div>
      <div className="flex items-stretch gap-2">
        <select
          value={manualSlot}
          onChange={e => handleSlotChange(e.target.value)}
          onPointerDown={() => { capacityRefresher.request('dropdown-open') }}
          onFocus={() => { capacityRefresher.request('dropdown-focus') }}
          className={SLOT_SELECT_CLASS}
          style={SLOT_SELECT_STYLE}
          data-delivery-times
        >
          <option value="">{`⚡ ${hasItems && deliveryAsapSlot ? t('asapAt', { time: formatSlot(deliveryTimeFor(deliveryAsapSlot, deliveryMins) ?? deliveryAsapSlot, panelTime) }) : t('asap')}`}</option>
          {manualSlots
            .filter(s => !s.is_grace && !isSlotPast(s, eventTz, manualEvent?.event_date, manualEvent))
            .filter(s => { const last = deliveryWindows?.lastReadyMins; const r = hhmmToMins(ec.to(s.collection_time)); return !(last != null && r != null && r > last) })
            .map(s => {
              const full = !!deliveryWindows && !windowHasRoom(s.collection_time, deliveryLimits, deliveryWindows.counts)
              const at = deliveryTimeFor(s.collection_time, deliveryMins) ?? s.collection_time
              const ind = slotIndicatorFor(s)
              return (
                // delivery-1b: a full half-hour stays greyed and marked, but can be chosen — submitting warns first.
                <option key={s.collection_time} value={s.collection_time} style={full ? { color: '#94a3b8' } : undefined}>
                  {formatSlot(at, panelTime)}{full ? ` · ${tD('phone.windowFull')}` : ` ${ind.emoji}`}
                </option>
              )
            })}
        </select>
      </div>
      {hasItems && deliveryAt && deliveryIsToday && (
        <p className="text-xs text-green-600 font-medium mt-1.5" data-delivery-ready-line>
          {tD('phone.readyLine', { n: String(Math.max(0, readyToMins(ec.to(deliveryAt)) - deliveryNowMins)), time: formatSlot(deliveryAt, panelTime) })}
        </p>
      )}
    </div>
  )
  const slotSelector = isDeliveryMode ? deliverySlotSelector : pickupSlotSelector

  // ── delivery-1: THE ADDRESS GROUP — phone (required), postcode + Check, the result, then the address once checked ──
  // delivery-5: it lives in the "Delivery details" panel now. Empty required boxes turn red only after a refused Place order
  // (dTried) — a fresh panel is not a page of errors. delivery-7: then EVERY missing one says "Required" under it; an unticked
  // "Deliver anyway" (outside the area) is outlined in red, with no words.
  const reqClass = (v: string) => (!dTried || v.trim() ? 'border-slate-200' : 'border-red-400')
  const dRing = 'focus:outline-none focus:ring-2 focus:ring-[#4338CA]'   // delivery-5: purple for the delivery panel's focus ring only
  const need = (k: DMissing) => (isDeliveryMode && dTried && k !== 'anyway' && dMissingAll.has(k)
    ? <p className="-mt-1 text-xs font-semibold text-red-600" data-delivery-needed={k}>{tRequired('required')}</p>
    : null)
  const dGb = dFormat.key === 'gb'
  // delivery-2: the address fields in the format's words — street, flat + the format's town word, and its region (a list or a box).
  // delivery-5: GB — each on its own line: "House name or number, and street", "Flat, building or more — optional", the town.
  // Every other format: exactly as before (flat and town side by side, the format's own words).
  const dFlatInput = (
    <input type="text" placeholder={dGb ? `${tD('gbFlat')} — ${tD('optional')}` : tD('phone.flat')} value={dFlat} onChange={e => setDFlat(e.target.value)} {...noFill('line2')}
      className={`${dGb ? 'w-full' : 'flex-1 min-w-0'} border border-slate-200 rounded-xl px-3 py-3 text-sm ${dRing}`} />
  )
  const dTownInput = (
    <input type="text" ref={dRef('town')} placeholder={`${dTownWord} *`} value={dTown} onChange={e => setDTown(e.target.value)} {...noFill('town')}
      className={`${dGb ? 'w-full' : 'flex-1 min-w-0'} border ${reqClass(dTown)} rounded-xl px-3 py-3 text-sm ${dRing}`} />
  )
  const dAddressFields = (
    <>
      <input type="text" ref={dRef('street')} placeholder={`${dGb ? tD('gbStreet') : tD('phone.street')} *`} value={dStreet} onChange={e => setDStreet(e.target.value)} {...noFill('line1')}
        className={`w-full border ${reqClass(dStreet)} rounded-xl px-3 py-3 text-sm ${dRing}`} />
      {need('street')}
      {dGb ? (
        <>{dFlatInput}{dTownInput}{need('town')}</>
      ) : (
        <><div className="flex gap-2">{dFlatInput}{dTownInput}</div>{need('town')}</>
      )}
      {dRegionField && (dRegionField.options ? (
        <select ref={dRef('region')} value={dRegion} onChange={e => setDRegion(e.target.value)} aria-label={tAddr(`label.${dRegionField.label}` as never)} data-delivery-region {...noFill('region')}
          className={`w-full border ${dRegionField.required ? reqClass(dRegion) : 'border-slate-200'} rounded-xl px-3 py-3 text-sm bg-white ${dRing}`}>
          <option value="">{`${tAddr(`label.${dRegionField.label}` as never)}${dRegionField.required ? ' *' : ''}`}</option>
          {dRegionField.options.map(o => <option key={o.code} value={o.code}>{o.name}</option>)}
        </select>
      ) : (
        <input type="text" ref={dRef('region')} placeholder={`${tAddr(`label.${dRegionField.label}` as never)}${dRegionField.required ? ' *' : ''}`} value={dRegion} onChange={e => setDRegion(e.target.value)} maxLength={40} data-delivery-region {...noFill('region')}
          className={`w-full border ${dRegionField.required ? reqClass(dRegion) : 'border-slate-200'} rounded-xl px-3 py-3 text-sm ${dRing}`} />
      ))}
      {need('region')}
    </>
  )
  /** The area check's words — the panel's result line and the summary card's third line say the same thing. */
  const dResultText = (c: DeliveryCheck) => (c.result === 'inside'
    ? tD('phone.inArea', { distance: distanceText(c.distance_m) })
    : c.result === 'outside'
      ? tD('phone.outside', { distance: distanceText(c.distance_m), radius: distanceText(c.radius_m) })
      : c.by === 'address'
        ? (c.result === 'not_found' ? tD('phone.addressNotFound') : tD('phone.addressLookupDown'))
        : c.result === 'not_found' ? tD(`phone.notFoundBy.${dPostalLabel}` as never) : tD(`phone.lookupDownBy.${dPostalLabel}` as never))
  // delivery-5: the panel's contents. delivery-7 (approved mockup): two groups — "Address" (postcode + Check and its result, the
  // address, the driver's note), then a thin line and "Customer" (name and phone side by side; stacked on narrow screens).
  const dGroupHeading = 'text-[11px] font-bold uppercase tracking-wide text-slate-500'
  const deliveryDetailsBody = isDeliveryMode ? (
    <div className="flex flex-col gap-2" data-delivery-address>
      <p className={dGroupHeading} data-delivery-group="address">{tD('phone.addressHeading')}</p>
      {/* delivery-2: a country that checks by address has no postal code box here — its address fields, then Check (below). */}
      {dCheckMode !== 'address' && <div className="flex items-stretch gap-2">
        <input type="text" ref={dRef('postcode')} placeholder={`${tAddr(`label.${dPostalLabel}` as never)} *`} value={dPostcode} autoCapitalize="characters" {...noFill('postcode')}
          onChange={e => { setDPostcode(e.target.value.toUpperCase()); setDAnyway(false) }}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void checkDeliveryPostcode() } }}
          className={`flex-1 min-w-0 border ${deliveryChecked || !dTried ? 'border-slate-200' : 'border-red-400'} rounded-xl px-3 py-3 text-sm ${dRing}`} />
        <button type="button" onClick={() => void checkDeliveryPostcode()} disabled={!dPostcode.trim() || dChecking || !manualEvent}
          className="shrink-0 min-h-[44px] whitespace-nowrap rounded-xl px-3 py-3 text-sm font-semibold border bg-white text-slate-900 border-slate-300 hover:border-slate-400 disabled:opacity-50 transition-colors">
          {dChecking ? '…' : tD('phone.check')}
        </button>
      </div>}
      {need('postcode')}
      {dCheckMode === 'address' && dAddressFields}
      {dCheckMode === 'address' && (
        <button type="button" ref={dRef('check')} onClick={() => void checkDeliveryPostcode()} disabled={!dStreet.trim() || !dTown.trim() || (!!dRegionField?.required && !dRegion.trim()) || dChecking || !manualEvent} data-delivery-check-address
          className="min-h-[44px] whitespace-nowrap rounded-xl px-3 py-3 text-sm font-semibold border bg-white text-slate-900 border-slate-300 hover:border-slate-400 disabled:opacity-50 transition-colors">
          {dChecking ? '…' : tD('phone.check')}
        </button>
      )}
      {need('check')}
      {deliveryChecked && dCheck && (dCheck.result === 'inside' ? (
        <p className="text-xs text-green-600 font-medium" data-delivery-result="inside">{dResultText(dCheck)}</p>
      ) : (
        <div className="flex flex-col gap-1.5" data-delivery-result={dCheck.result}>
          <p className="text-xs text-amber-700 font-semibold">{dResultText(dCheck)}</p>
          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 select-none">
            <input type="checkbox" ref={dRef('anyway')} checked={dAnyway} onChange={e => setDAnyway(e.target.checked)}
              className={`h-4 w-4 accent-orange-600 ${dTried && !dAnyway ? 'outline outline-2 outline-offset-1 outline-red-500 rounded-sm' : ''}`}
              {...(dTried && !dAnyway ? { 'data-delivery-needed': 'anyway' } : {})} />
            {tD('phone.deliverAnyway')}
          </label>
        </div>
      ))}
      {deliveryChecked && (
        <>
          {dCheckMode !== 'address' && dAddressFields}
          <input type="text" placeholder={tD('phone.driverNote')} value={dNote} onChange={e => setDNote(e.target.value)} {...noFill('note')}
            className={`w-full border border-slate-200 rounded-xl px-3 py-3 text-sm ${dRing}`} />
        </>
      )}
      <div className="border-t border-slate-200 mt-2 pt-3" data-delivery-group="customer">
        <p className={`${dGroupHeading} mb-2`}>{tD('phone.customerHeading')}</p>
        <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
          <div className="flex flex-col gap-2 min-w-0">
            <input type="text" ref={dRef('name')} placeholder={`${tD('phone.name')} *`} value={manualName} onChange={e => setManualName(e.target.value)} {...noFill('name')}
              className={`w-full border ${reqClass(manualName)} rounded-xl px-3 py-3 text-sm ${dRing}`} />
            {need('name')}
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <input type="text" inputMode="tel" ref={dRef('phone')} placeholder={`${tD('phone.phone')} *`} value={manualPhone} onChange={e => setManualPhone(e.target.value)} {...noFill('phone')}
              className={`w-full border ${reqClass(manualPhone)} rounded-xl px-3 py-3 text-sm ${dRing}`} />
            {need('phone')}
          </div>
        </div>
      </div>
    </div>
  ) : null
  // The panel itself: a header with ✕, the fields (they scroll), Done at the bottom. Over the menu, or a full-screen sheet.
  const deliveryPanelInner = (
    <>
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 shrink-0">
        <p className="font-black text-slate-900">{tD('phone.details')}</p>
        <button type="button" onClick={closeDeliveryPanel} aria-label={tD('done')} data-delivery-panel-close
          className="text-slate-400 hover:text-slate-600 text-xl font-bold w-8 h-8 flex items-center justify-center">✕</button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-4">{deliveryDetailsBody}</div>
      <div className="shrink-0 px-4 pb-4 pt-3 border-t border-slate-100">
        <button type="button" onClick={closeDeliveryPanel} data-delivery-panel-done
          className={`w-full ${ORANGE_SOLID} font-semibold py-3 rounded-xl text-base transition-colors active:scale-[0.98]`}>{tD('done')}</button>
      </div>
    </>
  )
  const deliveryPanelOpen = isDeliveryMode && dPanel

  // delivery-5: the summary card under the switch (the panel closed) — DELIVERY tag + Change, name · phone, the address on one
  // line, the area result; what is still missing in red. Nothing typed yet: a dashed "Delivery details…" card. Both open the panel.
  const dHasAny = [manualName, manualPhone, dPostcode, dStreet, dFlat, dTown].some(v => v.trim() !== '') || !!dCheck
  const dWho = [manualName.trim(), manualPhone.trim()].filter(Boolean).join(' · ')
  const dWhere = [dStreet.trim(), dFlat.trim(), dTown.trim(), dRegion.trim(), dCheckMode === 'address' ? '' : (deliveryChecked && dCheck ? dCheck.postcode : dPostcode.trim())].filter(Boolean).join(', ')
  const dArea = deliveryChecked && dCheck
    ? `${dResultText(dCheck)}${dCheck.result !== 'inside' && dAnyway ? ` · ${tD('phone.deliveringAnyway')}` : ''}`
    : ''
  // delivery-7: one line, whatever is missing — tapping the card opens the panel at the first missing box.
  const dMissingText = deliveryMissing ? tD('phone.detailsMissing') : ''
  const deliverySummary = isDeliveryMode ? (dHasAny ? (
    <div role="button" tabIndex={0} onClick={() => openDeliveryPanel(deliveryMissing)} data-delivery-card="details"
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDeliveryPanel(deliveryMissing) } }}
      className={`rounded-xl border bg-[#EEF2FF] px-3 py-2.5 cursor-pointer ${dTried && deliveryMissing ? 'border-red-400' : 'border-[#C7D2FE]'} ${dRing}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white bg-[#4338CA]">{tD('card.word')}</span>
        <button type="button" onClick={e => { e.stopPropagation(); openDeliveryPanel(deliveryMissing) }} className="text-sm font-semibold text-[#4338CA] hover:underline">{tD('change')}</button>
      </div>
      {dWho && <p className="mt-1.5 text-sm font-semibold text-slate-900 truncate">{dWho}</p>}
      {dWhere && <p className="text-sm text-slate-600 truncate">{dWhere}</p>}
      {dArea && <p className={`text-xs font-medium truncate ${dCheck?.result === 'inside' ? 'text-green-600' : 'text-amber-700'}`}>{dArea}</p>}
      {dMissingText && <p className="mt-0.5 text-xs font-semibold text-red-600" data-delivery-missing={deliveryMissing ?? ''}>{dMissingText}</p>}
    </div>
  ) : (
    <button type="button" onClick={() => openDeliveryPanel(deliveryMissing)} data-delivery-card="empty"
      className={`w-full rounded-xl border-2 border-dashed ${dTried ? 'border-red-400' : 'border-[#A5B4FC]'} bg-white px-3 py-3 text-sm font-semibold text-[#4338CA] text-left hover:bg-[#EEF2FF] ${dRing}`}>
      {tD('phone.detailsPrompt')}
    </button>
  )) : null

  // loyalty-polish-1 (27 Dec 2026): with the section CLOSED, its own summary row says what the loyalty line inside says, in short —
  // "{email or phone} · ✓ Loyalty 7 of 8" / "· ✓ New loyalty card" / "· 🎁 {reward} added" / "· 🎁 {reward} ready". One line: a long email
  // is cut with "…", the loyalty part never is. Nothing typed, no answer yet, loyalty off, or the section open → the row reads as before.
  const loyaltySummary = (() => {
    if (contactOpen || !loyaltyAvailable || !loyaltyAnswer || !loyaltyKey) return null
    const a = loyaltyAnswer
    const status = a.state === 'new' ? tDash('loyalty.summaryNew')
      : freeOn && freePick ? tDash('loyalty.lineFree', { item: freePick.name })
      : offOn && a.ready ? tDash('loyalty.summaryAdded', { reward: a.ready.label })   // loyalty-rewards-2
      : a.ready ? tDash('loyalty.lineReady', { reward: a.ready.label })
      : tDash('loyalty.summaryFound', { n: a.stamps, target: a.target })
    const who = loyaltyContact.email ? manualEmail.trim() : manualPhone.trim()
    return (
      <span className="inline-flex max-w-[calc(100%-1rem)] align-bottom whitespace-nowrap" data-contact-summary="">
        <span className="min-w-0 truncate text-slate-600" data-summary-contact="">{who}</span>
        <span className="shrink-0 font-medium text-green-700" data-summary-loyalty="">{'\u00A0·\u00A0'}{status}</span>
      </span>
    )
  })()

  const contactDetails = (
    <details onToggle={e => setContactOpen(e.currentTarget.open)}>
      {/* delivery-1: on a delivery order the phone has moved into the address group — this keeps email and notes only. */}
      {/* review-fixes-1 (26 Dec 2026): the small pale grey is the heading's only — it sat on <details>, so the email, phone and notes boxes
          inherited it and typed text looked like a placeholder. They now take the panel's normal text colour, like the name box; their
          placeholders stay pale (the same half-strength placeholder as the name box). */}
      <summary className="cursor-pointer select-none py-1 text-xs text-slate-400">{loyaltySummary ?? (isDeliveryMode ? tD('phone.addEmailNotes') : t('addContact'))}</summary>
      <div className="mt-2 flex flex-col gap-2">
        <input type="text" inputMode="email" placeholder={t('emailPlaceholder')} value={manualEmail} {...noFill('email')}
          onChange={e => setManualEmail(e.target.value)}
          className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />
        {!isDeliveryMode && <input type="text" inputMode="tel" placeholder={t('phonePlaceholder')} value={manualPhone} {...noFill('phone')}
          onChange={e => setManualPhone(e.target.value)}
          className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400" />}
        {/* loyalty-3: ONE full-width loyalty line directly under the email and phone fields (inside the open section only) */}
        {loyaltyLine}
        <textarea placeholder={t('notesPlaceholder')} value={manualNotes} onChange={e => setManualNotes(e.target.value)} {...noFill('notes')}
          rows={2} className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 resize-none" />
      </div>
    </details>
  )

  // delivery-5: THE RIGHT-HAND PANEL IN TWO PARTS — the details (they scroll with the basket) and the buttons (pinned below).
  // Pickup reads exactly as before: switch, Total, the name, the time, "+ Add contact", then the buttons.
  const submitFields = (
    <>
      {/* delivery-1: Pickup | Delivery — only when phone delivery is allowed now; absent otherwise (the panel as before). */}
      {deliveryOn && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="group" data-delivery-switch>
          {(['pickup', 'delivery'] as const).map(m => (
            <button key={m} type="button" aria-pressed={orderMode === m}
              onClick={() => {
                if (m !== orderMode) { setManualSlot(''); setDFeeEdit(null) }   // delivery-7: Pickup drops an edited charge
                setOrderMode(m)
                // delivery-5: Delivery opens the details panel at the first empty box; Pickup closes it — nothing typed is lost.
                if (m === 'delivery') openDeliveryPanel(dMissingCore)
                else closeDeliveryPanel()
              }}
              className={`rounded-lg py-2 text-sm font-semibold transition-colors ${orderMode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>
              {tD(m === 'pickup' ? 'phone.pickup' : 'phone.delivery')}
            </button>
          ))}
        </div>
      )}
      {deliverySummary}
      {hasItems && isDeliveryMode && (
        /* delivery-7 (approved mockup): the charge with the item prices' pencil — "· phone order" when the phone-order charge
           applied, "edited" once staff changed it. The customer sees only the amount. */
        <div className="flex items-center justify-between gap-2 text-sm font-medium text-slate-600" data-delivery-fee={dFeeEdit != null ? 'edited' : deliveryPhoneRate ? 'phone' : 'standard'}>
          <span className="min-w-0">
            {tD('phone.delivery')}
            {deliveryPhoneRate && <span className="text-xs font-normal text-slate-400" data-delivery-fee-phone>{` · ${tD('phone.phoneOrder')}`}</span>}
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            {dFeeEdit != null && <span className="text-[10px] font-semibold text-slate-400 bg-slate-100 rounded px-1 py-0.5" data-delivery-fee-edited>{tD('phone.edited')}</span>}
            <InlinePriceEditor key={`${deliveryFeeMinor}`} price={deliveryFeeMajor} quantity={1} onChange={editDeliveryFee}
              display={deliveryFeeMinor > 0 ? undefined : tD('free')} freeLabel={tD('free')} />
          </span>
        </div>
      )}
      {hasItems && offOn && offReady && manualDiscountAmt > 0 && (
        /* loyalty-rewards-2: the money-off reward above the total, in the checkout's words ("{reward} (loyalty reward)  −£5.00") */
        <div className="flex justify-between gap-2 text-sm font-medium text-green-700" data-loyalty-off="">
          <span className="min-w-0">{tOrder('loyalty.rewardLine', { dish: offReady.label })}</span>
          <span className="shrink-0 tabular-nums">-{amount(manualDiscountAmt)}</span>
        </div>
      )}
      {hasItems && (
        <div className="flex justify-between text-base font-semibold text-slate-900">
          <span>{t('total')}</span>
          <span>{amount(payTotal)}</span>
        </div>
      )}
      {/* Pickup's name box. A delivery takes the name in the details panel. loyalty-3: from a 390px-wide panel (400px until website-features-1) the name and the time
          share one row (pickupSlotSelector above); narrower, they stack as before. */}
      {isDeliveryMode ? slotSelector : (
        <div className="@container" data-name-time="">
          <div className="grid gap-3 @min-[390px]:grid-cols-[minmax(0,1fr)_170px] @min-[390px]:gap-x-2">
            <input
              type="text"
              placeholder={t('namePlaceholder')}
              value={manualName}
              onChange={e => setManualName(e.target.value)}
              {...noFill('name')}
              className="w-full min-w-0 border border-slate-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400 @min-[390px]:col-start-1 @min-[390px]:row-start-1"
            />
            {pickupSlotSelector}
          </div>
        </div>
      )}
      {contactDetails}
    </>
  )

  const submitButtons = (
    <>
      {/* ── PAYMENT DECISION — TAKING PAYMENT IS THE DEFAULT, PLACING UNPAID IS THE OPTION ─────────
          🔴 REBUILT 10 August 2026. THE OLD BAR WAS INVERTED, AND THIS IS THE DEFECT IT CAUSED.
          With "Take orders without payment" OFF it rendered ONE button reading `Confirm order · £X`
          that created the order and recorded NOTHING — so turning the setting OFF produced an order
          taken WITHOUT payment, the exact inverse of what the setting says. The operator hit it in
          testing and had to go to the order card afterwards to mark it paid and collected.
          The client half was only half the bug: `paymentTaken: showPaidStep ? … : false` (see
          submitManual) forced FALSE whenever the setting was off, and the SERVER re-checked
          `showPaidStep` before booking, so even a client that sent true would have been refused.
          BOTH gates are gone; see the note at each.
          ── WHAT IT DOES NOW ────────────────────────────────────────────────────────────────────
          OFF  → ONE button, and it TAKES PAYMENT. There is deliberately NO route to place an unpaid
                 order from this panel: the truck has said they always take payment at order time.
                 ⚠️ ACCEPTED CONSEQUENCE, ruled on by the operator — a truck that takes phone
                 pre-orders turns the setting ON. Do NOT add a third state or a workaround here.
          ON   → TWO buttons. The payment one is PRIMARY (solid); the unpaid one is SECONDARY
                 (outline) and says what it does and does not do.
          ── LABELS: THE BUTTON MUST SAY WHICH ONE TAKES MONEY ───────────────────────────────────
          `Confirm order` was the whole problem — it sounds like the primary action and says nothing
          about payment, so on a two-button bar it read as the safe default. The payment button keeps
          "Take payment" over the amount — that shape is unchanged and already correct.
          🔴 THE SECONDARY IS **"Place order"**, AND IT IS DELIBERATELY SHORT. DO NOT LENGTHEN IT.
          It was briefly "Place order, pay later"; that was DEFENSIVE, and the defence is unnecessary
          because it never stands alone — **it sits beside "Take payment £10.00", and the contrast
          carries the meaning: one button names a price, the other does not.** An operator who has
          turned "Take orders without payment" ON knows what they configured. The longer label also
          cost width in a row that is tight on a phone.
          ⚠️ AND IT IS NOT "Confirm order", which is what it will drift back to if anyone shortens it
          without reading this. Two reasons, both live: "confirm" reads as THE primary action, which is
          the inversion this bar was rebuilt to remove; and **"Confirm" is the customer-order flow's own
          word for accepting an order into the queue** (the order card's `✓ Confirm`, the pending
          bucket), so it already means something else in this product. "Place order" is unambiguous
          next to a button that names a price.
          ⚠️ THE AMOUNT STAYS STACKED UNDER THE LABEL, not inline: it cannot clip at narrow widths.
          A ROW, not a stack of full-width primaries — two stacked primaries create a "which is the
          default?" problem and put the second target under the thumb's travel from the first.
          🔴 ONE PRESS = ONE SERVER ACTION, ONE REQUEST, ONE OUTBOX OP. Every button here calls
          `submitManual`, which makes ONE `gatedAction({ kind: 'create' })` carrying `paymentTaken`;
          the server creates the order and books the ledger row inside the SAME handler. Nothing here
          dispatches a payment op alongside a create — the outbox skips a conflicted op and continues,
          so a create that landed beside a payment that conflicted would leave an unpaid order looking
          paid. Do not split this into two dispatches. */}
      {showPaidStep ? (
        <div className="flex gap-2">
          <button
            onClick={() => { takePaymentRef.current = false; void submitManual() }}
            disabled={loading || !hasItems || !manualEvent}
            className={`flex-1 min-w-0 ${ORANGE_OUTLINE} font-semibold py-3 rounded-xl text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors active:scale-[0.98]`}
          >
            {submitting === 'plain' ? t('confirming') : !manualEvent ? t('selectAnEvent') : t('placeOrder')}
          </button>
          {takesCash ? (
            /* CASH/CARD — both blue (both are money actions; no fourth colour), one tap each, no modal.
               Distinct `submitting` keys keep the pending label per button. The amount rides on BOTH
               because this bar has the width the order card does not. */
            <>
              <button
                onClick={() => { takePaymentRef.current = true; paymentMethodRef.current = 'cash'; void submitManual() }}
                disabled={loading || !hasItems || !manualEvent}
                className={`flex-1 min-w-0 ${ORANGE_SOLID} font-semibold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-colors active:scale-[0.98] flex flex-col items-center justify-center leading-tight`}
              >
                {submitting === 'take-cash' ? <span className="text-sm">{t('confirming')}</span> : (
                  <><span className="text-sm">{`${t('cashIcon')} `}{t('cash')}</span><span className="text-base font-black">{amount(payTotal)}</span></>
                )}
              </button>
              <button
                onClick={() => { takePaymentRef.current = true; paymentMethodRef.current = 'card'; void submitManual() }}
                disabled={loading || !hasItems || !manualEvent}
                className={`flex-1 min-w-0 ${ORANGE_SOLID} font-semibold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-colors active:scale-[0.98] flex flex-col items-center justify-center leading-tight`}
              >
                {submitting === 'take-card' ? <span className="text-sm">{t('confirming')}</span> : (
                  <><span className="text-sm">💳 {t('card')}</span><span className="text-base font-black">{amount(payTotal)}</span></>
                )}
              </button>
            </>
          ) : (
            <button
              onClick={() => { takePaymentRef.current = true; paymentMethodRef.current = 'card'; void submitManual() }}
              disabled={loading || !hasItems || !manualEvent}
              className={`flex-1 min-w-0 ${ORANGE_SOLID} font-semibold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-colors active:scale-[0.98] flex flex-col items-center justify-center leading-tight`}
            >
              {submitting === 'take' ? <span className="text-sm">{t('confirming')}</span> : (
                <><span className="text-sm">{t('takePayment')}</span><span className="text-base font-black">{amount(payTotal)}</span></>
              )}
            </button>
          )}
        </div>
      ) : takesCash ? (
        /* OFF + cash/card — still ONE ACT, offered as two one-tap choices, exactly as the ON branch
           and the order card do it. Both create the order AND record the payment; they differ only in
           the `method` recorded. Same solid colour, distinguished by ICON, never by colour. */
        <div className="flex gap-2">
          <button
            onClick={() => { takePaymentRef.current = true; paymentMethodRef.current = 'cash'; void submitManual() }}
            disabled={loading || !hasItems || !manualEvent}
            className={`flex-1 min-w-0 ${ORANGE_SOLID} font-semibold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-colors active:scale-[0.98] flex flex-col items-center justify-center leading-tight`}
          >
            {submitting === 'take-cash' ? <span className="text-sm">{t('confirming')}</span> : !manualEvent ? <span className="text-sm">{t('selectAnEvent')}</span> : (
              <><span className="text-sm">{`${t('cashIcon')} `}{t('cash')}</span><span className="text-base font-black">{amount(payTotal)}</span></>
            )}
          </button>
          <button
            onClick={() => { takePaymentRef.current = true; paymentMethodRef.current = 'card'; void submitManual() }}
            disabled={loading || !hasItems || !manualEvent}
            className={`flex-1 min-w-0 ${ORANGE_SOLID} font-semibold py-3 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-colors active:scale-[0.98] flex flex-col items-center justify-center leading-tight`}
          >
            {submitting === 'take-card' ? <span className="text-sm">{t('confirming')}</span> : !manualEvent ? <span className="text-sm">{t('selectAnEvent')}</span> : (
              <><span className="text-sm">💳 {t('card')}</span><span className="text-base font-black">{amount(payTotal)}</span></>
            )}
          </button>
        </div>
      ) : (
        /* 🔴 OFF — THE SINGLE BUTTON TAKES PAYMENT. It used to read `Confirm order · £X` and record
           nothing, which is the inversion this rebuild fixes: with the setting OFF the truck has said
           they always take payment at order time, so the one button must do both.
           ⚠️ `takePaymentRef.current = true` is what the old branch was missing — it called
           `submitManual()` bare, leaving the ref at whatever the last press set it to and the
           `paymentTaken` expression forcing false anyway.
           The label names the ACT and the AMOUNT, matching the primary button in the ON branch, so an
           operator moving between the two states meets the same words for the same outcome. */
        <button
          onClick={() => { takePaymentRef.current = true; paymentMethodRef.current = 'card'; void submitManual() }}
          disabled={loading || !hasItems || !manualEvent}
          className="w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold py-4 rounded-xl text-base disabled:opacity-50 disabled:cursor-not-allowed transition-colors active:scale-[0.98]"
        >
          {loading ? t('confirmingDots') : !manualEvent ? t('selectEventToConfirm') : payTotal > 0 ? t('takePaymentAmount', { amount: amount(payTotal) }) : t('takePayment')}
        </button>
      )}
    </>
  )

  const cartLines = (
    <div className="space-y-1">
      {/* Deals first — always with category header */}
      {appliedDeals.length > 0 && (
        <p className="text-[10px] font-black text-orange-500 uppercase tracking-wide mb-1">{t('deals')}</p>
      )}
      {appliedDeals.map((d, i) => (
        <div key={i} className="py-1">
          {/* Deal header — same visual weight as standalone item rows */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1 flex-1 min-w-0">
              <span className="text-sm font-bold text-slate-900 truncate">🎁 {d.bundle.name}</span>
              <button
                onClick={() => {
                  if (d.itemsTakenFromBasket?.length > 0) {
                    setManualItems(prev => prev.filter(item => !d.itemsTakenFromBasket.includes(item.cartKey || item.name)))
                  }
                  setAppliedDeals(prev => prev.filter((_, n) => n !== i))
                }}
                className="text-slate-300 hover:text-red-500 ml-1 text-sm leading-none shrink-0"
              >×</button>
            </div>
            <InlinePriceEditor
              price={d.bundle.bundle_price}
              quantity={1}
              onChange={p => setAppliedDeals(prev => prev.map((deal, idx) =>
                idx === i ? { ...deal, bundle: { ...deal.bundle, bundle_price: p } } : deal
              ))}
            />
          </div>
          {/* Constituent items — indented, muted */}
          {/* deals-1: a slot's repeated picks once, with their count ("Margherita × 4"); a single pick as before. */}
          {groupDealPicks(d).map(({ key: slotKey, name: itemName, count, mods, note }) => {
            return (
              <div key={slotKey}>
                <div className="pl-4 text-xs text-slate-500">{count > 1 ? tDeals('autoFilled', { dish: itemName, n: String(count) }) : itemName}</div>
                {mods.map(m => (
                  <div key={m.name} className="flex justify-between pl-8 text-xs text-slate-400">
                    <span>{m.name}</span>
                    {m.price > 0 && <span className="text-slate-500">+{amount(m.price)}</span>}
                  </div>
                ))}
                {note && <div className="pl-8 text-xs text-slate-400 italic">📝 {note}</div>}
              </div>
            )
          })}
        </div>
      ))}
      {/* Items — sorted by menu category order, always show category header */}
      {(() => {
        const grouped: Record<string, BasketItem[]> = {}
        manualItems.forEach(item => {
          const cat = truckMenu?.items.find(m => m.name === item.name)?.category || 'other'
          if (!grouped[cat]) grouped[cat] = []
          grouped[cat].push(item)
        })
        const sortedCats = [
          ...categoryOrder.filter(cat => grouped[cat]),
          ...Object.keys(grouped).filter(cat => !categoryOrder.includes(cat)),
        ]
        return sortedCats.map(cat => (
          <div key={cat}>
            <p className="text-[10px] font-black text-orange-500 uppercase tracking-wide mb-1 mt-2 first:mt-0">{cat}</p>
            {grouped[cat].map(item => {
              const rowKey = item.cartKey || item.name
              const fullMenuItem = truckMenu?.items.find(m => m.name === item.name)
              // Stage B: per-item groups are the sole source (replaces category name-match).
              const itemCatModGroups = fullMenuItem?.modifierGroups || []
              // Edit shows on EVERY line — the truck can ALWAYS add notes (asymmetric model, backlog #2), so
              // this is no longer gated on the category allow_notes flag (now customer-only). Guard on
              // fullMenuItem only because the modal needs the item to open. Items with extras also edit extras.
              const showCustomise = !!fullMenuItem
              // Option shared-pool gate (D2): disable "+" if one more of this line's options would
              // exceed the basket-wide pool. Reuses the item "max" affordance.
              const optBlocked = optionAddBlocked((item.modifiers || []).map(m => m.name))
              return (
                <div key={rowKey} className="flex items-start gap-2 py-1">
                  <div className="flex items-center gap-1 shrink-0 mt-0.5">
                    <button onClick={() => adjustManualQty(rowKey, -1)} className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center font-bold hover:bg-red-100 hover:text-red-600 text-sm leading-none">−</button>
                    <span className="w-5 text-center font-black text-sm text-slate-900">{item.quantity}</span>
                    {/* Option-pool limit feedback is the DISABLED "+" + its tooltip (consistent with how
                        items behave on the basket line — no static "max" label on this confirmation surface;
                        the count lives in the add modal §29). V7.8 §32 removed the basket-line "max" badge. */}
                    <button onClick={() => adjustManualQty(rowKey, 1)} disabled={!!optBlocked} title={optBlocked ? t('optionLeftTitle', { count: String(buildOptionStockByName(truckMenu?.items || [])[optBlocked]), option: optBlocked }) : undefined} className={`w-6 h-6 rounded-full flex items-center justify-center font-bold text-sm leading-none ${optBlocked ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-slate-200 hover:bg-orange-100 hover:text-orange-600'}`}>+</button>
                  </div>
                  <div className="flex-1 min-w-0">
                    <OrderLineItem
                      name={item.name}
                      quantity={item.quantity}
                      unitPrice={item.unit_price}
                      modifiers={item.modifiers}
                      specialInstructions={item.specialInstructions}
                      variant="operator"
                      nameSuffix={showCustomise ? (
                        <button onClick={() => openManualItemModal(fullMenuItem!, itemCatModGroups, rowKey)}
                          className="text-[10px] font-bold text-orange-500 border border-orange-200 rounded-md px-1.5 py-0.5 hover:bg-orange-50 shrink-0">
                          ✏ {t('edit')}
                        </button>
                      ) : undefined}
                      rightSlot={
                        /* 🔴 THE OPERATOR PRICE OVERRIDE. Writes BOTH fields, on purpose.
                           `unit_price` keeps this panel's running total, line totals and payment
                           button correct with no other change — every one of them reads it.
                           `price_override` is the DECLARATION: it tells the server this figure was
                           set by a human, so the server prices the line from the menu like every
                           other and then honours this instead, and stores it as an override rather
                           than as an ordinary price. Without the second field the server cannot tell
                           a deliberate £4 pizza from a stale or crafted one. */
                        <InlinePriceEditor price={item.unit_price} quantity={item.quantity}
                          onChange={p => setManualItems(prev => prev.map(i => (i.cartKey || i.name) === rowKey ? { ...i, unit_price: p, price_override: p } : i))} />
                      }
                    />
                    {freeNote(rowKey, item.unit_price)}
                  </div>
                </div>
              )
            })}
          </div>
        ))
      })()}
    </div>
  )

  // ── Operator Add Order menu navigation ──────────────────────────────────────
  // Top-level category TABS (no long scroll) + FLAT items in the menu's own order (menu-order-1). Subcategory headings are
  // NOT used on THIS screen (the customer order page + Menu & Stock editor still group by subcategory
  // — that feature/data is untouched). Same category ordering both render paths used.
  const menuCats = [
    ...categoryOrder.filter(cat => menuGroups[cat]?.length),
    ...Object.keys(menuGroups).filter(cat => !categoryOrder.includes(cat) && menuGroups[cat]?.length),
  ]
  // Default to the first category; self-heal if the active tab disappears (menu reload / now-empty cat).
  const selectedMenuCat = (activeMenuCat && menuCats.includes(activeMenuCat)) ? activeMenuCat : (menuCats[0] ?? null)
  // FLAT list, structured for a FUTURE "featured / bestseller" tier: items with a higher `sort_priority`
  // (or a `featured` flag) float to the TOP in priority order. No such column exists on menu_items_db today,
  // so both read undefined ⇒ priority 0 for all.
  // ⚠️ menu-order-1 (16 Dec 2026): the REST keep the MENU'S OWN ORDER — the order the truck set by dragging in
  // Manage › Menu (/api/menu returns its items that way: sub-category group, then sort_order, then name;
  // lib/menu-order.ts). It was alphabetical. Array.prototype.sort is stable, so equal priorities keep it.
  const sortMenuItems = (items: MenuItem[]) => {
    const priorityOf = (i: MenuItem) => {
      const f = i as { sort_priority?: number; featured?: boolean }
      return Number(f.sort_priority ?? (f.featured ? 1 : 0)) || 0
    }
    return [...items].sort((a, b) => priorityOf(b) - priorityOf(a))
  }
  // ── 🔴 SAY WHAT THE STOCK NUMBERS ARE WORTH, WHEN THEY ARE NOT WORTH THEIR FACE VALUE ──────────
  // A frozen count and a live count look identical on the tiles, and an ABSENT count looks exactly like
  // "no limit set" — so an operator could read "no badge" as "plenty" when the truth is "we have no
  // idea". This says which it is, once, above the menu.
  // ⚠️ IT DOES NOT DISABLE ANYTHING. An operator with no stock data must still be able to take an
  // order — they can see the counter and the software cannot. The + control is untouched.
  // ⚠️ There is no existing operator-visible "advisory" convention to copy: capacity calls itself
  // advisory only in code comments. This follows the DEGRADED-BAR convention instead (name the time,
  // state what may be wrong, claim nothing) — the same shape as the dashboard's own
  // "Showing orders from HH:MM" strip and the OfflineBanner family.
  const stockNotice = stockStatus === 'live' ? null : (
    <div className={`rounded-xl px-3 py-2 mb-2 text-xs font-semibold ${stockStatus === 'unknown' ? 'bg-slate-100 text-slate-600' : 'bg-amber-50 text-amber-800'}`}>
      {stockStatus === 'unknown'
        ? t('stockUnknown')
        : t('stockStale', { hasTime: stockCheckedAt ? 'yes' : 'no', time: stockCheckedAt ? formatInstantClock(stockCheckedAt, panelTime) : '' })}
    </div>
  )

  // Sticky, finger-sized (≥44px) category tab bar. Horizontal-scrolls on a narrow width — never off-screen.
  const categoryTabs = menuCats.length > 1 ? (
    <div className="sticky top-0 z-10 bg-white pt-3 pb-2 mb-2 border-b border-slate-100">
      <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
        {menuCats.map(cat => (
          <button
            key={cat}
            onClick={() => setActiveMenuCat(cat)}
            className={`shrink-0 inline-flex items-center justify-center min-h-[44px] px-4 rounded-xl text-sm font-black uppercase tracking-wide transition-colors active:scale-95 ${
              cat === selectedMenuCat ? 'bg-orange-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {cat.charAt(0).toUpperCase() + cat.slice(1)}{categoryStocks.find(s => s.category === cat)?.available === false && ' 🔒'}
          </button>
        ))}
      </div>
    </div>
  ) : null

  // Per-event category closed (GATE): items stay tappable so staff can add for the hatch (the submit
  // override prompts "add anyway?"); this banner + the tab 🔒 make the closed state unmistakable.
  const selectedCatClosed = !!selectedMenuCat && categoryStocks.find(s => s.category === selectedMenuCat)?.available === false
  const closedBanner = selectedCatClosed ? (
    <div className="mb-2 flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-800">
      <span aria-hidden>🔒</span>
      <span>{t('catClosed', { cat: (selectedMenuCat as string).charAt(0).toUpperCase() + (selectedMenuCat as string).slice(1) })}</span>
    </div>
  ) : null

  // ── ONE COPY OF EACH ITEM RENDERER, CALLED PER CATEGORY ───────────────────────────────────────────
  // Extracted so the tabs layout and the scroll layout share it. Both used to read `selectedMenuCat`
  // directly; they now take the category as an argument, which is the ONLY change to their bodies.
  // ⚠️ In tabs mode the argument is `selectedMenuCat`, so the rendered output is identical.
  // 🔴 `catSt` and `catBasketQty` are the reason this had to be a parameter rather than a closure: both
  // are per-CATEGORY values computed inside a per-ITEM loop, so in a continuous list they would have
  // been the selected category's stock for every section — wrong "N left" on every tile but one.
  const renderGridItems = (cat: string) => (
        <div className="grid gap-2 grid-cols-2 @sm:grid-cols-3">
          {/* UNIFORM TILE GRID (Square/Toast/Clover POS pattern): equal-width tiles in clean columns, so
              tap targets are consistent and the whitespace reads as an intentional grid. Column count is
              DELIBERATE per orientation and driven by the PANEL width (this menu column is `@container`),
              NOT the viewport — the panel is only 58% of the screen, so viewport `lg:` breakpoints would
              misfire. `@sm` = 24rem/384px container width: iPad landscape panel (~684pt) and portrait
              panel (~476pt) both clear it ⇒ 3 comfortable columns in BOTH orientations (~212pt / ~143pt
              tiles). Below a 384px panel it drops to grid-cols-2 as a graceful floor (phone uses the
              separate menuList, so it never forces oversized tiles). NO reflow on selection: the grid
              track widths are fixed by the container, and the quantity is an ABSOLUTE corner badge (adds
              no width), so selecting only recolours a tile — neighbours can't shift. */}
          {sortMenuItems(menuGroups[cat] || []).map(item => {
            const stock = itemStocks.find(s => s.name === item.name)
            // Sold-out mirrors the SERVER rule (menu route AND-composition): menu-level flag OFF
            // (item.available — standing Settings availability) OR per-event override OFF
            // (stock.available — the sold-out-for-tonight toggle). Read from the SAME optimistically-
            // updated itemStocks slice the stock count uses, so a toggle reflects instantly instead of
            // lagging the 60s menu poll. No event override row ⇒ stock.available undefined ⇒ menu flag wins.
            const isSoldOut = !(item.available ?? true) || stock?.available === false
            const catSt = categoryStocks.find(s => s.category === cat)
            // 🔴 SERVER COUNT + OFFLINE-QUEUED CONSUMPTION, exactly as the Menu & Stock list does
            // (page.tsx:4848 / :4904). The two surfaces now read the same number.
            // ⚠️ NOT A DOUBLE-FOLD WITH THE BASKET. This counts SUBMITTED orders; `itemBasketQty` /
            // `catBasketQty` below count the basket still being composed. They are disjoint: the panel
            // calls onOrderPlaced (which queues) and resetManual (which clears the basket) in ONE
            // synchronous block with no await between them, so no render exists where an order is in both.
            const itemRem = calcStockRemaining(stock?.stock_count ?? null, (stock?.orders_count ?? 0) + (offlineConsumedByItem.get(item.name) ?? 0))
            const catRem = calcStockRemaining(catSt?.stock_count ?? null, (catSt?.orders_count ?? 0) + (offlineConsumedByCat.get(cat) ?? 0))
            const totalInBasket = manualItems.filter(i => i.name === item.name).reduce((s, i) => s + i.quantity, 0)
            // ONE rule with the submit gate (calcAddableRemaining ⟷ checkCeilingShortfall): fold THIS order's
            // basket per axis. catBasketQty = the whole category's in-progress qty (basketByCat, deal slots
            // already folded), so a category cap can't be over-filled by adding 4 of each item. addable = what
            // you can still add; addable<=0 disables the +. (totalInBasket kept for the count pill / lines.)
            const catBasketQty = basketByCat[cat.toLowerCase()] || 0
            const { addable } = calcAddableRemaining({ itemRem, catRem, itemBasketQty: totalInBasket, catBasketQty })
            const isLow = !isSoldOut && addable !== null && addable <= 10
            const atStockLimit = addable !== null && addable <= 0
            if (isSoldOut) return (
              <div key={item.name} className="flex flex-col items-start justify-center gap-0.5 px-3 py-2.5 rounded-xl border border-slate-100 bg-slate-50 cursor-not-allowed opacity-60 min-h-[56px]">
                <span className="text-xs text-slate-500 line-through leading-tight">{item.name}</span>
                <span className="text-[10px] text-red-400 font-bold">{t('soldOut')}</span>
              </div>
            )
            return (
              <button
                key={item.name}
                onClick={() => !atStockLimit && addOrCustomise(item)}
                disabled={atStockLimit}
                className={`relative flex flex-col items-start gap-0.5 px-3 py-2.5 rounded-xl border text-sm font-bold transition-all min-h-[56px] ${
                  atStockLimit ? 'opacity-50 cursor-not-allowed bg-slate-100 border-slate-200 text-slate-400'
                  : totalInBasket > 0 ? 'bg-orange-600 border-orange-600 text-white active:scale-95'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-orange-300 hover:bg-white active:scale-95'
                }`}
              >
                {/* Quantity as an ABSOLUTE corner badge — out of the text flow, so it never shifts the name or
                    changes the box width. With the fixed-column grid, selecting an item changes ONLY the
                    colour + this badge: the grid can't reflow, and the resting name sits hard-LEFT with no
                    reserved indent. `pr-6` reserves the corner (constant in both states → no shift) so a long,
                    wrapping name can't run under the badge. */}
                {totalInBasket > 0 && (
                  <span className={`absolute top-1.5 right-2 text-[11px] font-black tabular-nums ${atStockLimit ? 'text-slate-500' : 'text-white/90'}`}>{totalInBasket}×</span>
                )}
                <span className="pr-6 text-left leading-tight">{item.name}</span>
                <div className="flex items-center gap-1.5">
                  <span className={`text-xs font-normal ${atStockLimit ? 'text-slate-400' : totalInBasket > 0 ? 'text-orange-200' : 'text-slate-400'}`}>{amount(item.price)}</span>
                  {atStockLimit && <span className="text-[10px] text-red-500 font-black">{t('max')}</span>}
                  {!atStockLimit && isLow && <span className={`text-[10px] font-black ${totalInBasket > 0 ? 'text-white' : 'text-orange-500'}`}>{t('leftParen', { count: String(addable) })}</span>}
                </div>
              </button>
            )
          })}
        </div>
  )

  const renderListItems = (cat: string) => (
        <div>
          {sortMenuItems(menuGroups[cat] || []).map(item => {
            const stock = itemStocks.find(s => s.name === item.name)
            // Sold-out mirrors the SERVER rule (menu route AND-composition): menu-level flag OFF
            // (item.available — standing Settings availability) OR per-event override OFF
            // (stock.available — the sold-out-for-tonight toggle). Read from the SAME optimistically-
            // updated itemStocks slice the stock count uses, so a toggle reflects instantly instead of
            // lagging the 60s menu poll. No event override row ⇒ stock.available undefined ⇒ menu flag wins.
            const isSoldOut = !(item.available ?? true) || stock?.available === false
            const catSt = categoryStocks.find(s => s.category === cat)
            // 🔴 SERVER COUNT + OFFLINE-QUEUED CONSUMPTION, exactly as the Menu & Stock list does
            // (page.tsx:4848 / :4904). The two surfaces now read the same number.
            // ⚠️ NOT A DOUBLE-FOLD WITH THE BASKET. This counts SUBMITTED orders; `itemBasketQty` /
            // `catBasketQty` below count the basket still being composed. They are disjoint: the panel
            // calls onOrderPlaced (which queues) and resetManual (which clears the basket) in ONE
            // synchronous block with no await between them, so no render exists where an order is in both.
            const itemRem = calcStockRemaining(stock?.stock_count ?? null, (stock?.orders_count ?? 0) + (offlineConsumedByItem.get(item.name) ?? 0))
            const catRem = calcStockRemaining(catSt?.stock_count ?? null, (catSt?.orders_count ?? 0) + (offlineConsumedByCat.get(cat) ?? 0))
            const totalInBasket = manualItems.filter(i => i.name === item.name).reduce((s, i) => s + i.quantity, 0)
            // ONE rule with the submit gate (calcAddableRemaining ⟷ checkCeilingShortfall): fold THIS order's
            // basket per axis. catBasketQty = the whole category's in-progress qty (basketByCat, deal slots
            // already folded), so a category cap can't be over-filled by adding 4 of each item. addable = what
            // you can still add; addable<=0 disables the +. (totalInBasket kept for the count pill / lines.)
            const catBasketQty = basketByCat[cat.toLowerCase()] || 0
            const { addable } = calcAddableRemaining({ itemRem, catRem, itemBasketQty: totalInBasket, catBasketQty })
            const isLow = !isSoldOut && addable !== null && addable <= 10
            const atStockLimit = addable !== null && addable <= 0
            // PER-LINE mobile menu (mirrors Review-order / cartLines): the ADD row's "+" quick-adds a base unit
            // (or opens the modal for a required-group item — addOrCustomise, BYTE-IDENTICAL). Each existing
            // cart LINE of this item then renders as its own row with a cartKey-bound stepper + its extras/notes
            // shown + Edit. Displayed == controlled → nothing strands, and the tile never shows a lying sum.
            const lines = manualItems.filter(i => i.name === item.name)
            const itemModGroups = item.modifierGroups || []
            // Edit shows on EVERY line — the truck can ALWAYS add notes (asymmetric model, backlog #2), and
            // items with extras also get their extras in the modal. (allow_notes is now CUSTOMER-only.)
            return (
              <div key={item.name} className={`py-2 border-b border-slate-50 ${isSoldOut ? 'opacity-60' : ''}`}>
                {/* ADD row — name/price/stock + base "+" quick-add (unchanged addOrCustomise: plain add, or the
                    modal for a required-group item). Adds another BASE unit; per-line rows below own the rest. */}
                <div className="flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className={`text-sm font-semibold truncate ${isSoldOut ? 'line-through text-slate-400' : 'text-slate-800'}`}>{item.name}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-xs text-slate-400">{amount(item.price)}</span>
                      {isSoldOut && <span className="text-[10px] text-red-400 font-bold">{t('soldOut')}</span>}
                      {!isSoldOut && atStockLimit && <span className="text-[10px] text-red-500 font-black">{t('maxReached')}</span>}
                      {!atStockLimit && isLow && <span className="text-[10px] text-orange-500 font-black">{t('left', { count: String(addable) })}</span>}
                    </div>
                  </div>
                  {!isSoldOut && (
                    <button
                      onClick={() => !atStockLimit && addOrCustomise(item)}
                      disabled={atStockLimit}
                      title={t('add')}
                      className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xl leading-none shrink-0 ${atStockLimit ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-orange-100 text-orange-600 active:scale-90'}`}
                    >+</button>
                  )}
                </div>
                {/* PER-LINE rows (operator MOBILE only) — each cart line, keyed by cartKey. ONE compact,
                    vertically-centred row: [stepper] | customisation + note (stacked) | Edit | price. Bespoke
                    inline layout (NOT the shared OrderLineItem, which stacks each mod/note on its own row —
                    too many rows on a phone); desktop cart + Review keep OrderLineItem. Stepper bound to THAT
                    line (adjustManualQty); Edit opens the modal in EDIT mode with this line's cartKey. */}
                {lines.map(line => {
                  const rowKey = line.cartKey || line.name
                  const optBlocked = optionAddBlocked((line.modifiers || []).map(m => m.name))
                  const modLabel = (line.modifiers || []).map(m => `${m.name}${m.price > 0 ? ` +${amount(m.price)}` : ''}`).join(', ')
                  const note = line.specialInstructions
                  return (
                    <div key={rowKey} className="flex items-center gap-2 py-1.5 pl-3 mt-1">
                      {/* Stepper (left) */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button onClick={() => adjustManualQty(rowKey, -1)} className="w-7 h-7 rounded-full bg-slate-200 flex items-center justify-center font-bold hover:bg-red-100 hover:text-red-600 text-sm leading-none active:scale-90">−</button>
                        <span className="w-5 text-center font-black text-sm text-slate-900">{line.quantity}</span>
                        <button onClick={() => adjustManualQty(rowKey, 1)} disabled={!!optBlocked} title={optBlocked ? t('optionLeftTitle', { count: String(buildOptionStockByName(truckMenu?.items || [])[optBlocked]), option: optBlocked }) : undefined} className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-sm leading-none active:scale-90 ${optBlocked ? 'bg-slate-100 text-slate-300 cursor-not-allowed' : 'bg-slate-200 hover:bg-orange-100 hover:text-orange-600'}`}>+</button>
                      </div>
                      {/* Detail block — STACK each extra on its own line + note beneath (break-words, NEVER
                          truncate: the operator must see exactly what was chosen). rem type sizes scale w/ OS. */}
                      <div className="flex-1 min-w-0">
                        {(line.modifiers || []).map(m => (
                          <p key={m.name} className="text-sm text-slate-700 break-words">{m.name}{m.price > 0 ? ` +${amount(m.price)}` : ''}</p>
                        ))}
                        {note && <p className="text-sm italic text-slate-400 break-words">📝 {note}</p>}
                        {freeNote(rowKey, line.unit_price)}
                      </div>
                      {/* Edit — PENCIL only (dropped the "Edit" text: horizontal space is scarce and was
                          driving the truncation). Padded ~44px tap target so operator speed isn't hurt.
                          Vertically centred against the detail block, beside the price. */}
                      <button onClick={() => openManualItemModal(item, itemModGroups, rowKey)} aria-label={t('edit')}
                        className="shrink-0 min-w-[2.75rem] min-h-[2.75rem] flex items-center justify-center text-slate-400 active:scale-95">✏️</button>
                      {/* Price (right) */}
                      <span className="shrink-0 text-sm font-bold text-slate-900 tabular-nums">{amount(line.unit_price * line.quantity)}</span>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
  )

  // ── LAYOUT SWITCH — trucks.add_order_layout ────────────────────────────────────────────────────
  // 🔴 ANYTHING THAT IS NOT EXACTLY 'scroll' IS 'tabs'. Absent (before the migration runs), null, or an
  // unrecognised value all take the path every truck is on today, so Pizzeria Gusto's screen cannot
  // change without its operator picking the other option in Manage > Settings. The identical expression
  // is in the Manage control, so the two surfaces cannot show different answers.
  const addOrderLayout: 'tabs' | 'scroll' = truck?.add_order_layout === 'scroll' ? 'scroll' : 'tabs'

  // ⚠️ `menuCats` IS PASSED STRAIGHT THROUGH — the chips and the sections inside ScrollMenuSections both
  // map over this one array. Do not recompute a category list at either site.
  const menuGrid = addOrderLayout === 'scroll' ? (
    <ScrollMenuSections cats={menuCats} categoryStocks={categoryStocks} renderCategory={renderGridItems} />
  ) : (
    <div>
      {stockNotice}
      {categoryTabs}
      {closedBanner}
      {selectedMenuCat && renderGridItems(selectedMenuCat)}
    </div>
  )

  const menuList = addOrderLayout === 'scroll' ? (
    <ScrollMenuSections cats={menuCats} categoryStocks={categoryStocks} renderCategory={renderListItems} />
  ) : (
    <div>
      {stockNotice}
      {categoryTabs}
      {closedBanner}
      {selectedMenuCat && renderListItems(selectedMenuCat)}
    </div>
  )

  const dealsButton = availableDeals.length > 0 ? (
    <button
      onClick={() => {
        if (availableDeals.length === 1) { setActiveDealBundle(availableDeals[0]); setShowDealsModal(true) }
        else { setActiveDealBundle(null); setShowDealsModal(true) }
      }}
      className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-dashed border-orange-300 text-orange-600 hover:bg-orange-50 transition-colors text-sm font-bold active:scale-[0.99] mb-4"
    >
      <span>🎁</span>
      <span>{appliedDeals.length > 0 ? t('addAnotherDeal') : t('applyDeal')}</span>
      {appliedDeals.length > 0 && <span className="text-xs text-orange-400 font-normal">{t('dealsApplied', { count: String(appliedDeals.length) })}</span>}
    </button>
  ) : null

  // ── events-overlap-2/-5: THE PICKER'S LIST. The dashboard's polled list when it passes one — the picker groups it by date
  // and attaches each likely duplicate under its approved event (lib/event-default.ts buildEventListGroups) — else this
  // panel's own fetch, listed flat exactly as before.
  const pickerEvents: EventRecord[] = eventsProp ?? upcomingEvents
  /** The picker's own select (unchanged from before events-overlap-2): reset the basket, refetch slots, tell the parent. */
  const selectPickedEvent = (ev: EventRecord) => {
    if (manualEvent && manualEvent.id !== ev.id) resetManual()
    setManualEvent(ev); setShowEventPicker(false); fetchManualSlots(ev.event_date, ev.start_time, ev.end_time, ev.id); setManualSlot(''); onEventChange?.(ev.id)
  }

  // events-create-2: the no-event box, shared with the Orders tab. events-create-4: "Select event" only — "Create event
  // now" is in the picker alone.
  const noEventBox = (
    <NoEventBox message={t('noEventSelected')} selectLabel={t('selectEvent')} onSelect={openEventPicker} />
  )
  // ══ 🔴 event-once-1 (14 December 2026, Dominic): THE EVENT IS NEVER SHOWN TWICE ON ONE SCREEN ═══════════════════════
  // The dashboard's dark event bar sits above this panel on every viewport and already shows the event (venue or private
  // name · times, and the date from 640px). So NOTHING here repeats the venue, the date or the times:
  //   • the phone's "📍 venue · times" line (events-overlap-2, 17 November, built on docs/events-overlap-1-report.md §3c's
  //     wrong reading that a phone showed no event on this tab — it missed the page-level bar) is GONE. It also printed a
  //     PRIVATE event's venue, which the bar deliberately never shows;
  //   • the card at 640px and up keeps only its ACTIONS and NOTES (Start / Restart, Change event, the three notes).
  // A phone with NO event still gets the "Select event" box — the bar then shows no event, so nothing is repeated.
  // Changing event on a phone: Manage event ▾ → Change event (the bar's menu), unchanged.
  // ⛔ DO NOT ADD THE EVENT'S NAME, DATE OR TIMES BACK ANYWHERE IN THIS PANEL. scripts/event-once-1-screens.cjs fails if you do.
  const phoneNoEventBox = manualEvent ? null : (
    // events-create-2: a phone with NO event saw nothing here (the box below is `hidden sm:block`) — it gets the box.
    <div className="sm:hidden mb-3">{noEventBox}</div>
  )

  // status read via liveEvent — the dedicated status-sync effect is gone (see the note where it was).
  const eventBanner = liveEvent?.status !== 'open' ? (
    <div className="hidden sm:block mb-4">
      {manualEvent ? (
        // event-once-1: ACTIONS ONLY — the venue, the date and the times are in the event bar above. A row of buttons, not an
        // orange card with nothing in it: Start / Restart (full width) with Change event beside it, or Change event alone.
        <div className="flex items-center gap-2" data-add-order-event-actions>
          {(liveEvent?.status === 'confirmed' || liveEvent?.status === 'closed') && onOpenEvent && (
            // Start / Restart — SHOWN but locked in demo: clicking opens the explainer, never mutates
            // (openEvent in the parent also hard-stops on isDemo as the handler-level backstop).
            <button
              onClick={() => isDemo ? onLockedEventAction?.() : onOpenEvent(manualEvent.id)}
              className={`flex-1 min-w-0 font-bold py-2.5 rounded-xl text-sm transition-all ${isDemo ? 'bg-slate-100 text-slate-400 border border-slate-200 cursor-pointer' : 'bg-orange-600 text-white hover:bg-orange-700 active:scale-[0.98]'}`}>
              {isDemo && <span aria-hidden>🔒 </span>}{t('startEvent', { restart: liveEvent?.status === 'closed' ? 'yes' : 'no' })}
            </button>
          )}
          {/* Change event — SHOWN but locked in demo (opens the explainer via openEventPicker's guard). "Change event", not
              "Change": with the venue gone from beside it, a bare "Change" would not say what it changes. The words are the
              Manage event menu's own (kitchenModals.actions.changeEvent), so both routes read the same. */}
          <button onClick={openEventPicker}
            className={`text-sm font-bold rounded-xl px-3 py-2.5 shrink-0 ${isDemo ? 'text-slate-400 border border-slate-300 cursor-pointer' : 'text-orange-600 border border-orange-300 bg-white hover:bg-orange-50 active:scale-95'}`}>
            {isDemo && <span aria-hidden>🔒 </span>}{tModals('actions.changeEvent')}
          </button>
        </div>
      ) : noEventBox}
      {/* ── 🔴 THESE TWO PANELS CAME OUT OF THE PICKER MODAL, AND THAT IS AN IMPROVEMENT. ──────────────
          They describe the CHOSEN event — "orders will appear when the event opens", "today's event is
          not open yet" — but they lived inside the modal, so they were only ever visible while the
          picker was open and vanished the instant a choice was made. Out here they sit with
          `isEventEnded` below, which is the same kind of statement about the same selection, and they
          persist while the operator is actually building the order.
          ⚠️ THE COPY AND THE CONDITIONS ARE VERBATIM. Only their position changed. */}
      {manualEvent && manualEvent.event_date > getLocalDateInTz(eventTz) && (
        <div className="mt-2 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          <span className="text-amber-500 flex-shrink-0 text-sm">⚠️</span>
          <p className="text-xs text-amber-700">
            {/* event-once-1: the note WITHOUT the date — the bar above shows it (futureEventSelected carried "{date}"). */}
            {t('futureEventNote')}
          </p>
        </div>
      )}
      {manualEvent && manualEvent.event_date === getLocalDateInTz(eventTz) && liveEvent?.status === 'confirmed' && (
        <div className="mt-2 flex items-start gap-2 bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
          <span className="text-blue-500 flex-shrink-0 text-sm">ℹ️</span>
          <p className="text-xs text-blue-700">
            {t('todayNotOpen')}
          </p>
        </div>
      )}
      {isEventEnded && (
        <div className="mt-2 bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
          ⚠️ {t('eventEnded')}
        </div>
      )}
    </div>
  ) : null

  // ── render ────────────────────────────────────────────────────────────────

  return (
    <MoneyProvider fmt={truck.money}>
      {/* ── iPad / desktop: two-column split ── */}
      <div ref={splitRef} className="hidden md:flex flex-1 min-h-0 -mx-4 relative">

        {/* LEFT — scrollable menu.
            🔴 TWO SHAPES, AND THE 'tabs' ONE IS THE ORIGINAL ELEMENT UNCHANGED. In tabs the pane is a
            single scroller with the event banner and deals button INSIDE it, scrolling away with the
            items — exactly as today, so a truck on the default cannot see a layout change.
            In scroll the pane becomes a flex column: banner + deals `shrink-0` at the top, the menu
            `flex-1 min-h-0 overflow-y-auto` beneath. Start Event is an ACTION, not content, and in a
            list that never ends there is no natural moment for it to come back.
            ⚠️ `@container` MOVES ONTO THE SCROLLER in that shape, because the tiles' `@sm:grid-cols-3`
            is resolved against the nearest container — leaving it on the outer div would still work but
            would measure a box the tiles no longer live in. Padding is split (`px-4 pt-4` / `px-4 pb-4`)
            so the visible inset is the old `p-4` on both halves.
            ⚠️ The RIGHT pane is untouched in both shapes: the cart keeps its own scroller and the
            submit panel stays outside it. Nothing here can make the cart scroll with the items. */}
        {addOrderLayout === 'scroll' ? (
          <div className="w-[58%] flex flex-col min-h-0 border-r border-slate-200">
            <div className="shrink-0 px-4 pt-4">
              {eventBanner}
              {dealsButton}
            </div>
            <div className="@container flex-1 min-h-0 overflow-y-auto px-4 pb-4">
              {truckMenu ? menuGrid : <p className="text-slate-400 text-sm animate-pulse">{t('loadingMenu')}</p>}
            </div>
          </div>
        ) : (
          <div className="@container w-[58%] min-h-0 overflow-y-auto border-r border-slate-200 p-4">
            {eventBanner}
            {dealsButton}
            {truckMenu ? menuGrid : <p className="text-slate-400 text-sm animate-pulse">{t('loadingMenu')}</p>}
          </div>
        )}

        {/* delivery-5: "Delivery details" OVER THE MENU — a light dim (a tap closes it) and the card; the right-hand panel stays
            visible and live beside it. A narrow split gets the full-screen sheet instead (below, outside this split). */}
        {deliveryPanelOpen && !dNarrow && (
          <div className="absolute inset-y-0 left-0 w-[58%] z-30 flex items-start justify-center p-4" data-delivery-panel="overlay">
            <div className="absolute inset-0 bg-slate-900/25" onClick={closeDeliveryPanel} data-delivery-panel-dim />
            <div role="dialog" aria-label={tD('phone.details')} className="relative w-full max-w-[460px] max-h-full flex flex-col bg-white rounded-2xl shadow-2xl ring-1 ring-slate-200">
              {deliveryPanelInner}
            </div>
          </div>
        )}

        {/* RIGHT — cart + submit.
            delivery-5: ONE scroller holds the basket AND the details (switch, delivery card, Total, name, time, contact), and the
            payment buttons are PINNED beneath it — choosing Delivery can no longer push them off screen or hide the basket.
            With room to spare it reads exactly as before (the fields sit at the bottom, the buttons under them); only when it
            overflows does the pinned row get its rule and light shadow. */}
        <div className="w-[42%] flex flex-col min-h-0 bg-white overflow-hidden">
          <div ref={rightScrollRef} className="flex-1 min-h-0 overflow-y-auto flex flex-col" data-add-order-scroller>
            <div className="flex-[1_0_auto] p-4 flex flex-col">
              {hasItems ? cartLines : (
                <div className="flex-1 flex flex-col items-center justify-center text-slate-300 gap-2 select-none">
                  <span className="text-4xl">🛒</span>
                  <span className="text-sm">{t('tapItems')}</span>
                </div>
              )}
            </div>
            <div className="shrink-0 border-t border-slate-200 px-4 pt-4 pb-3 flex flex-col gap-3 bg-white">
              {submitFields}
            </div>
          </div>
          <div className={`shrink-0 bg-white px-4 pb-4 ${rightOverflow ? 'pt-3 border-t border-slate-200 shadow-[0_-8px_16px_-12px_rgba(15,23,42,0.35)]' : ''}`} data-add-order-buttons>
            {submitButtons}
          </div>
        </div>
      </div>

      {/* delivery-5: a narrow split (iPad portrait) or a phone — the details panel as a full-screen sheet, Done at the bottom. */}
      {deliveryPanelOpen && dNarrow && (
        <div role="dialog" aria-label={tD('phone.details')} className="fixed inset-0 z-[60] bg-white flex flex-col" data-delivery-panel="sheet">
          {deliveryPanelInner}
        </div>
      )}

      {/* ── Phone: single column — the same two shapes, same reasoning as the pane above.
          ⚠️ `pb-24` MOVES ONTO THE SCROLLER in the scroll shape: it is clearance for the fixed bottom
          bar, so it has to sit on the element that scrolls under it, not on a static wrapper.
          ⚠️ On a true phone `eventBanner` is `hidden sm:block` and renders nothing, so the pinned
          header there is the deals button alone (or, with no deals, nothing at all — an empty
          `shrink-0` div of zero height, which is why it needs no conditional). */}
      {addOrderLayout === 'scroll' ? (
        /* ── 🔴 `min-w-0` ON BOTH, AND ONLY THIS SHAPE HAS THE PROBLEM IT SOLVES ────────────────────
           A flex child's `min-width` is `auto`, which means IT CANNOT SHRINK BELOW ITS CONTENT. The
           TABS shape below is a single `overflow-y-auto` box, and a box with overflow on one axis
           computes the other to `auto` too — so it is a scroll container that ABSORBS any wide
           descendant. This shape is a `flex flex-col` whose header child is a PLAIN `shrink-0` div
           with no overflow of its own: a wide descendant there is not absorbed, and the column above
           it cannot shrink to the viewport either. That is the only structural difference between the
           two layouts, and it is the one that matches the hardware evidence.
           🔴 `min-w-0` REMOVES THE WIDTH, IT DOES NOT HIDE IT — the boxes may now shrink to their
           container instead of being forced open by content. No `overflow-x-hidden` anywhere.
           ⚠️ INERT UNLESS SOMETHING IS ACTUALLY FORCING WIDTH. If nothing is, this changes nothing and
           the defect is elsewhere — see docs/add-order-overflow-fix-report.md, which states plainly
           that the wide DESCENDANT was never demonstrated, only the mechanism that would let one
           escape. ⚠️ BOTH BRANCHES ARE `md:hidden`, so nothing at 768px and above can be affected. */
        <div className="md:hidden flex-1 min-h-0 min-w-0 flex flex-col">
          <div className="shrink-0 min-w-0">
            {phoneNoEventBox}
            {eventBanner}
            {dealsButton}
          </div>
          {/* ⚠️ `scrollbar-hide` HIDES THE BAR, NEVER THE SCROLLING. The utility (app/globals.css:58)
              sets `scrollbar-width: none` and the WebKit pseudo-element to `display: none` and nothing
              else — the box is still `overflow-y-auto`, so the wheel, the swipe, the keyboard and the
              scroll position all behave exactly as they did. It is the same utility the customer order
              page uses on its category row, so this is the file's existing answer to this, not a new one.
              ⚠️ SCOPED TO THIS ONE-PAGE SCROLLER. The tabs layout's box is untouched — it was not what
              was asked about, and a truck on that layout sees exactly what it saw yesterday. */}
          <div className="flex-1 min-h-0 min-w-0 overflow-y-auto scrollbar-hide pb-24">
            {truckMenu ? menuList : <p className="text-slate-400 text-sm animate-pulse">{t('loadingMenu')}</p>}
          </div>
        </div>
      ) : (
        <div className="md:hidden flex-1 min-h-0 overflow-y-auto pb-24">
          {phoneNoEventBox}
          {eventBanner}
          {dealsButton}
          {truckMenu ? menuList : <p className="text-slate-400 text-sm animate-pulse">{t('loadingMenu')}</p>}
        </div>
      )}

      {/* ── Phone: sticky bottom bar ── */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 px-4 py-3 flex items-center justify-between gap-3 z-20">
        <div>
          <p className="text-sm font-bold text-slate-900">{amount(payTotal)}</p>
          <p className="text-xs text-slate-400">{t('itemCount', { n: totalItemCount, count: String(totalItemCount) })}</p>
        </div>
        <button
          onClick={() => setShowOrderSheet(true)}
          disabled={!hasItems}
          className="flex-1 max-w-xs bg-orange-600 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-40 active:scale-95"
        >
          {t('reviewOrder')} →
        </button>
      </div>

      {/* ── Phone: bottom sheet ── */}
      {showOrderSheet && (
        <div className="md:hidden fixed inset-0 z-50 flex items-end" onClick={() => setShowOrderSheet(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative w-full bg-white rounded-t-2xl shadow-2xl max-h-[85vh] flex flex-col"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-slate-100">
              <p className="font-black text-slate-900">{t('confirmOrder')}</p>
              <button onClick={() => setShowOrderSheet(false)}
                className="text-slate-400 hover:text-slate-600 text-xl font-bold w-8 h-8 flex items-center justify-center">✕</button>
            </div>
            {/* delivery-5: the basket and the details scroll together; the buttons stay pinned at the foot of the sheet. */}
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 max-h-48 overflow-y-auto">
                {cartLines}
              </div>
              <div className="px-4 pt-4 pb-3 flex flex-col gap-3 bg-white">
                {submitFields}
              </div>
            </div>
            <div className="shrink-0 bg-white px-4 pb-4 pt-3 border-t border-slate-200">
              {submitButtons}
            </div>
          </div>
        </div>
      )}

      {/* ── BUZZER GRID (a) — DURING ENTRY ────────────────────────────────────────────────────────
          Non-blocking: the operator opened it deliberately, so a backdrop tap closes it. The order row
          does not exist yet, so targetOrderKey is '' — every number held by a REAL order belongs to
          someone else, which is correct. The PENDING selection travels in `currentNumber`: the grid
          renders it in the taken state ("This order") so reopening the picker cannot show a number as
          free after the operator has chosen it. The chosen number rides into the insert payload. */}
      {showBuzzerPicker && buzzerCount != null && (
        <BuzzerGrid
          open
          buzzerCount={buzzerCount}
          orders={orders}
          eventId={manualEvent?.id ?? null}
          targetOrderKey=""
          targetOrderId=""
          currentNumber={manualBuzzer}
          // keepOpen is the grid's own "this order already had a buzzer when I opened" flag. A FIRST
          // pick assigns and closes as before; once one is set, switching and deselecting both leave
          // the picker up so the operator can see the change, and Done closes it.
          onAssign={(n, keepOpen) => { setManualBuzzer(n); if (!keepOpen) setShowBuzzerPicker(false) }}
          onClose={() => setShowBuzzerPicker(false)}
        />
      )}

      {/* ── BUZZER GRID (b) — THE AFTER-ORDER PROMPT ──────────────────────────────────────────────
          🔴 blocking: no backdrop dismiss, no ✕, "No buzzer" is the only non-assigning exit and it is
          an ACTIVE CHOICE. See the fire site in submitManual for why it sits where it does.
          Both exits resolve the awaited promise so submitManual continues to resetManual(); a failed
          write still resolves — the order is placed and the operator can assign from the card. */}
      {buzzerPrompt && buzzerCount != null && (
        <BuzzerGrid
          open
          blocking
          buzzerCount={buzzerCount}
          orders={orders}
          eventId={manualEvent?.id ?? null}
          targetOrderKey={buzzerPrompt.orderKey}
          targetOrderId={buzzerPrompt.orderId}
          currentNumber={null}
          saving={savingPromptBuzzer}
          onAssign={async (n) => {
            const p = buzzerPrompt
            if (n == null) { setBuzzerPrompt(null); p.resolve(); return }
            setSavingPromptBuzzer(true)
            try {
              // 🔴 ROUTED THROUGH THE DASHBOARD'S saveBuzzer — was a raw fetch, which lost the number
              // offline. set_buzzer writes buzzer_number and NOTHING else; deliberately not `edit`,
              // which would force status:'modified', re-book capacity and email the customer.
              // ⚠️ saveBuzzer owns the toast on both the online and the queued path, so this branch
              // deliberately shows none of its own — two toasts for one tap was the alternative.
              if (!onSaveBuzzer) throw new Error('buzzer save unavailable')
              await onSaveBuzzer(p.orderKey, n)
            } catch {
              // The ORDER IS ALREADY PLACED. Say what failed and let the flow finish — trapping the
              // operator in a modal over a buzzer write would be worse than the missing number.
              showToast(t('buzzerSaveFailed'), 'error')
            } finally {
              setSavingPromptBuzzer(false)
              setBuzzerPrompt(null)
              p.resolve()
            }
          }}
          onClose={() => { const p = buzzerPrompt; setBuzzerPrompt(null); p.resolve() }}
        />
      )}

      {/* ── Over-capacity confirmation ──────────────────────────────────────────────────────────
          Fires at SUBMIT, off the fresh cache:'no-store' read — never at slot-select (that trigger
          was removed in 448130f and stays removed). Replaces a native window.confirm() that showed
          one fixed sentence and threw away fit.bound_by. INFORMED CONSENT, not a block: the operator
          can always proceed, and their choice is recorded (capacity_ack_at). Nothing has been
          submitted at this point — both buttons decide. */}
      {capacityConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative bg-white rounded-2xl w-full max-w-md shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 pt-5 pb-5">
              <h3 className="font-black text-slate-900 text-lg mb-1">{capacityConfirm.message.title}</h3>

              {capacityConfirm.variant === 'filled' && (
                <p className="text-sm text-slate-600 mb-2">{t('anotherOrderCameIn')}</p>
              )}

              {/* 🔴 STRINGS ONLY. Every line came from lib/slot-fit-message.ts, which read
                  fitOrderBackward's `why`. This block does no arithmetic and must never start: the
                  moment it recomputes a figure, the popup can disagree with the engine that refused
                  the slot — which is exactly how "it would need 16" survived for weeks.
                  A window line ("18:15–18:30 · Pizza · Full") is set slightly back and in tabular
                  numerals so a column of them scans as a list of batches rather than prose. */}
              <div className="space-y-1">
                {capacityConfirm.message.lines.map((ln, i) => (
                  ln.includes(' · ')
                    ? <p key={i} className="text-sm text-slate-600 pl-3 tabular-nums">{ln}</p>
                    : <p key={i} className="text-sm text-slate-600">{ln}</p>
                ))}
              </div>

              {capacityConfirm.stale && (
                <p className="mt-3 text-xs font-semibold text-amber-700">
                  {t('staleCheck')}
                </p>
              )}
              <div className="flex gap-2 mt-5">
                <button
                  type="button"
                  onClick={() => { deliveryWindowAckRef.current = false; setManualSlot(''); setCapacityConfirm(null) }}
                  className="flex-1 bg-slate-100 text-slate-700 font-bold py-3 rounded-xl hover:bg-slate-200 text-sm"
                >{t('pickAnotherTime')}</button>
                <button
                  type="button"
                  onClick={() => {
                    const ov = capacityConfirm.override
                    // delivery-1b: a full DELIVERY half-hour — remember the answer and submit again WITH the kitchen fit check.
                    if (capacityConfirm.kind === 'delivery') { deliveryWindowAckRef.current = true; setCapacityConfirm(null); void submitManual(ov, false, false); return }
                    setCapacityConfirm(null)
                    // skipFitCheck=true so the modal can't re-loop; capacityAck=true so the decision
                    // is persisted. `ov` carries any stock override already granted.
                    void submitManual(ov, true, true)
                  }}
                  className="flex-1 bg-orange-600 text-white font-bold py-3 rounded-xl hover:bg-orange-700 text-sm"
                >{t('placeAnyway')}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Item modifier modal ── */}
      {itemModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setItemModal(null)} />
          <div className="relative bg-white rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="px-5 pt-5 pb-4">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="font-black text-slate-900 text-lg">{itemModal.item.name}</h3>
                  <p className="text-slate-400 text-sm">{t('basePrice', { amount: amount(itemModal.item.price) })}</p>
                </div>
                <button onClick={() => setItemModal(null)} className="text-slate-400 hover:text-slate-600 text-xl font-bold leading-none ml-4 mt-0.5">✕</button>
              </div>
              <div className="space-y-4">
                {sortGroupsRequiredFirst(itemModal.modGroups).map(group => {
                  const isUnmet = modalUnmetGroupIds.includes(group.id)
                  // Shared groupRuleLabel (ONE source across manage modal + both order screens). Amber
                  // colour is the sole unmet cue (mirrors the customer order page).
                  const ruleHint = groupRuleLabel(group, 'customer', appLocale)
                  return (
                    <div key={group.id}>
                      <p className="text-xs font-black uppercase tracking-wider mb-2">
                        <span className="text-slate-500">{group.name}</span>
                        {ruleHint && (
                          <span className={`ml-2 font-bold ${isUnmet ? 'text-amber-600' : 'text-slate-400'}`}>· {ruleHint}</span>
                        )}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {group.options.filter(isModifierAvailable).map((opt: ModifierOption) => {
                          const selected = modalMods.some(m => m.name === opt.name)
                          // Basket-aware remaining (§28 gate, mirrored to display). Sold-out when the
                          // basket already drew the pool to 0 — unselectable, but a SELECTED option stays
                          // toggleable so it can be deselected.
                          const rem = optionRemainingFor(opt.name, opt.stock_count)
                          const soldOut = rem != null && rem <= 0
                          const lock = soldOut && !selected
                          return (
                            <button key={opt.id} onClick={() => { if (!lock) toggleModalMod(opt, group) }} disabled={lock}
                              className={`flex items-center gap-1.5 text-sm font-bold px-3.5 py-2 transition-all active:scale-95 border-2 rounded-xl ${selected ? 'bg-orange-600 border-orange-600 text-white' : lock ? 'bg-slate-50 border-slate-200 text-slate-400 line-through cursor-not-allowed opacity-60' : `bg-white text-slate-700 hover:border-orange-300 ${isUnmet ? 'border-amber-300' : 'border-slate-200'}`}`}>
                              <span>{opt.name}</span>
                              {opt.price_adjustment > 0 && <span className={selected ? 'text-orange-200' : 'text-orange-500'}>+{amount(opt.price_adjustment)}</span>}
                              {/* "N left" / sold-out (basket-aware) — shared badge, same thresholds as item stock. */}
                              <OptionStockBadge remaining={rem} />
                              {/* Per-option allergens (Stage C) NOT shown on the operator selection (V7.8 §25) —
                                  the operator knows their menu; still carried onto the line for the email. */}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )
                })}
                {/* TRUCK notes are ALWAYS available (asymmetric model, backlog #2): un-gated from the category
                    allow_notes flag, which now controls CUSTOMER notes only. The operator may need to note an
                    allergy / "no onions" / "extra crispy" on ANY item regardless of config. For a no-extras item
                    (e.g. a drink) this is the modal's only body row → it renders cleanly on its own. */}
                <div>
                  <p className="text-xs font-black text-slate-500 uppercase tracking-wider mb-2">{t.rich('noteOptional', { s: c => <span className="font-normal normal-case text-slate-400">{c}</span> })}</p>
                  <textarea value={modalNotes} onChange={e => setModalNotes(e.target.value.slice(0, 60))}
                    placeholder={t('notePlaceholder')} rows={2}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white resize-none" />
                  <p className="text-right text-[10px] text-slate-400 mt-0.5">{modalNotes.length}/60</p>
                </div>
              </div>
            </div>
            <div className="px-5 pb-5 pt-2 border-t border-slate-100">
              <button onClick={confirmAddFromModal}
                disabled={modalUnmetGroupIds.length > 0}
                className="w-full bg-orange-600 text-white font-black py-3.5 rounded-xl hover:bg-orange-700 transition-colors active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed">
                {modalUnmetGroupIds.length > 0
                  ? t('chooseRequired')
                  : t('addLine', { edit: itemModal.editCartKey ? 'yes' : 'no', amount: amount(itemModal.item.price + modalMods.reduce((s, m) => s + m.price, 0)) })}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Deals modal ── */}
      {showDealsModal && (
        <DealsModal
          bundles={activeDealBundle ? [activeDealBundle] : availableDeals}
          menuItems={truckMenu?.items || []}
          menuCategories={truckMenu?.categories || []}
          basketItems={manualItems.map(i => ({ name: i.name, quantity: i.quantity, unit_price: i.unit_price, cartKey: i.cartKey, modifiers: i.modifiers, specialInstructions: i.specialInstructions }))}
          existingDeals={appliedDeals}
          onApply={(deal, slots, price, discount, rawSlots, modifierExtra, slotModifiers, slotNotes) => {
            const itemsTakenFromBasket = dealConsumedCartKeys(rawSlots)
            setManualItems(prev => consumeBasketItemsForDeal(prev, rawSlots))
            setAppliedDeals(prev => [...prev, {
              bundle: { ...deal, available: true, start_time: deal.start_time ?? null, end_time: deal.end_time ?? null },
              slots, itemsTakenFromBasket, modifierExtra, slotModifiers, slotNotes,
            }])
            setShowDealsModal(false)
            setActiveDealBundle(null)
          }}
          onClose={() => { setShowDealsModal(false); setActiveDealBundle(null) }}
        />
      )}


      {/* ── Event picker sheet ── */}
      {/* ── 🔴 THE SHARED PANEL. Rows, card and scrolling now come from one place. ──────────────────
          ⚠️ THE SIX-STATEMENT SELECT IS UNCHANGED and stays here: resetting the basket, refetching
          slots and notifying the parent are this panel's job, not the picker's.
          ⚠️ THE WARNING PANELS MOVED OUT, NOT AWAY. The future-event and today's-not-yet-open notes
          used to sit inside the modal; they now render beneath the trigger, because they describe the
          CHOSEN event and were only ever visible in the modal for as long as it was open — which was
          never when the operator needed them.
          🔴 THE CARD IS NOW max-h-[85dvh], NOT 80vh. `dvh` tracks a webview's dynamic toolbars and
          `vh` does not; this surface runs inside the iOS and Android shells. */}
      <EventPickerPanel
        time={truck.time}
        open={showEventPicker}
        isDemo={isDemo}
        events={pickerEvents}
        isSelected={ev => manualEvent?.id === ev.id}
        isEventBlocked={ev => isOffline && manualEvent?.id !== ev.id && !!isEventLoaded && !isEventLoaded(ev.id)}
        onSelect={ev => {
          // events-overlap-2: an UNAPPROVED event is never selected here — the dashboard asks (approve / keep the other).
          if (ev.status === 'unconfirmed' && onRequestApprove) { setShowEventPicker(false); onRequestApprove(ev.id); return }
          // Leaving the STARTED event asks first; nothing started → no question.
          if (manualEvent && manualEvent.id !== ev.id && liveEvent?.status === 'open') { setShowEventPicker(false); setSwitchTarget(ev); return }
          selectPickedEvent(ev)
        }}
        groupByDate={!!eventsProp}
        orderCount={orderCounts ? (ev => orderCounts[ev.id] ?? 0) : undefined}
        createAction={createEvent ? { ...createEvent, onClick: () => { setShowEventPicker(false); createEvent.onClick() } } : undefined}
        onClose={() => setShowEventPicker(false)}
        title={t('selectEvent')}
        closeLabel={t('done')}
        emptyState={(eventsLoading || !eventsLoaded)
          ? <>{[0, 1, 2].map(i => <div key={i} className="h-[58px] rounded-xl bg-slate-100 animate-pulse" />)}</>
          : <p className="text-sm text-slate-400 text-center py-6">{t('noUpcomingEvents')}</p>}
      />
      {switchTarget && (
        <SwitchEventDialog event={switchTarget} onCancel={() => setSwitchTarget(null)}
          onSwitch={() => { const ev = switchTarget; setSwitchTarget(null); selectPickedEvent(ev) }} />
      )}
    </MoneyProvider>
  )
}
