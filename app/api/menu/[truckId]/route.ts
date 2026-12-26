// app/api/menu/[truckId]/route.ts
// Supabase-only menu API

import { deliveryGate } from '@/lib/delivery/server'   // delivery-1
import { sortMenuItemsLikeManage } from '@/lib/menu-order'   // menu-order-1
import { deliveryPayAtTruckForTesting } from '@/lib/delivery/test-pay-at-truck'   // delivery-4: testing only
import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { loyaltyDashboardState } from '@/lib/loyalty/panel'   // loyalty-3
import { calcStockRemaining, calcEffectiveRemaining } from '@/lib/stock-utils'
import { getLiveItemCounts } from '@/lib/stock-availability'
import { resolveTruckLogo } from '@/lib/truck-logo'
import { resolveDealSlots, unavailableSlot, clientDealSlots } from '@/lib/deal-slots-resolve'   // deals-1
import { hasUnsatisfiableRequiredGroup } from '@/lib/modifier-rules'
import { getNowMinsInTz, getLocalDateInTz } from '@/lib/time-utils'
import { upcomingQueryFloor, isUpcomingOrRunning } from '@/lib/event-window'
import { isPreorderDeadlinePassed, preorderDeadlineClock, formatPreorderLabel, isPreorderOpenYet, formatPreorderOpenLabel } from '@/lib/preorder'
import { truckCan, payAtHatchOn } from '@/lib/plans'
// billing-1: billing's gate — pauses online ordering / Pay at Hatch only while platform_switches.billing_enabled is on.
import { billingGateForTruck } from '@/lib/billing/gate'
import { getPlanCatalog } from '@/lib/plans-server'
import { resolveCategoriesForVan } from '@/lib/van-category-settings'
// ⚠️ TEMPORARY — delete with the online-payments switch. See the migration named in that file.
import { resolveOnlineCardPayments } from '@/lib/payments/online-payments-switch'
import { resolveOfflineWithType } from '@/lib/event-types/resolve'
import { readEventType } from '@/lib/event-types/read'
/* 🔴 THE PRICE LEG (§70, October 2026). Probed and SEPARATE from every select above, so a pricing
 * migration that has not been applied cannot fail the statement that fetches the MENU — it resolves
 * to "menu prices", which is what this route served before this build. See lib/event-pricing/read.ts. */
import { readEventPricing } from '@/lib/event-pricing/read'
import { moneyFormatForTruck } from '@/lib/money-server'
import { countrySettingsForTruck } from '@/lib/country-settings'   // allergen-card-country
import { kitchenAllergens, type KitchenDish, type KitchenOption } from '@/lib/allergen-kitchen'   // allergen-kitchen-1
import type { AllergenSet } from '@/lib/allergens'
// Phase 3 screens: what the order page needs to SHOW tax, a tip and a service fee (never to decide them).
import { loadChargeRules } from '@/lib/order-charge-rules'
import { checkoutRulesFrom } from '@/lib/order-charges'
import { truckTimeSettings } from '@/lib/truck-time'
import { phoneCopyForTruck } from '@/lib/phone-copy'
import { priceAtEvent, pricingApplies, toPence, toPounds } from '@/lib/event-pricing/price'
/* ⛔ THE AUTO-DETECT MUST NEVER PICK A PRIVATE EVENT. See the note at the `else` branch below. */
import { isEventPrivate } from '@/lib/private-events/read'
import { customerErrorBody } from '@/lib/i18n/customer-errors'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'

// ── PER-ROUTE CEILING ─────────────────────────────────────────────────────────────────────────────
// THE CUSTOMER MENU. Read-only: menu items, categories, modifier groups/options, per-event stock
// overrides and one `operators.stripe_charges_enabled` column read. \u{1F534} NO STRIPE API CALL — the only
// Stripe here is that column (:679), so nothing on this path can be cut mid-payment.
// SLOWEST LEGITIMATE CASE IT MUST SURVIVE: a large menu on a cold Postgres connection — a dozen or so
// sequential Supabase round trips plus the per-event override reads. Healthy is well under a second.
// 20s is ~20x that headroom.
// IF EXCEEDED: the platform kills the invocation and returns 504. The customer page treats a non-ok
// menu response as "no menu" and shows its existing empty/closed state — a handled failure.
export const maxDuration = 20


const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''

export const revalidate = 0  // No cache

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ truckId: string }> }
) {
  const { truckId } = await params
  const isDashboard = req.nextUrl.searchParams.get('dashboard') === '1'

  console.log('[MENU API] Looking up truck:', truckId)
  
  // Try slug first (customer-facing URLs use slug), then fall back to ID
  // Note: we don't filter by active here — if truck exists, show menu
  // The truck can control ordering via the paused state in the dashboard
  let truckQuery = await supabase
    .from('trucks')
    .select('*')
    .eq('slug', truckId)
    .single()

  if (truckQuery.error || !truckQuery.data) {
    truckQuery = await supabase
      .from('trucks')
      .select('*')
      .eq('id', truckId)
      .single()
  }

  const truck = truckQuery.data
  const truckError = truckQuery.error

  console.log('[MENU API] Truck found:', truck?.name, 'Error:', truckError)

  if (truckError || !truck) {
    // A refusal carries a code and its values (Language Phase 1a); en-GB, as no truck is known.
    return NextResponse.json(customerErrorBody(DEFAULT_LOCALE, 'truck_not_found'), { status: 404 })
  }

  // ── allergen-card-country (21 October 2026) ──────────────────────────────────────────────────────────────────────
  // Where the truck's country does not allow an allergen card ON ITS OWN (country_settings.allergen_card_only_allowed —
  // off for Ireland, whose law needs allergens per dish), a truck still saved as 'card' is shown PER DISH: its
  // confirmed dishes' allergens show, an unconfirmed dish is hidden as in per-dish mode, and Manage asks it to confirm
  // its dishes. Every other truck's mode is exactly what is stored. A country that cannot be read changes nothing.
  let cardOnlyAllowed = true
  if ((truck.allergen_display_mode ?? null) === 'card') {
    try { cardOnlyAllowed = (await countrySettingsForTruck(truck)).allergenCardOnlyAllowed !== false } catch { cardOnlyAllowed = true }
  }
  const allergenDisplayMode = ((truck.allergen_display_mode ?? null) === 'card' && !cardOnlyAllowed ? 'per_dish' : (truck.allergen_display_mode ?? null)) as 'per_dish' | 'card' | 'both' | null
  // allergen-kitchen-1 (13 November 2026): the country's allergen list, for "Allergens handled in this kitchen" (per-dish mode only —
  // card mode shows the card, so it is never read there). A country that cannot be read uses the UK list, as every allergen reader does.
  let kitchenSet: AllergenSet = 'uk14'
  if (allergenDisplayMode !== 'card') {
    try { kitchenSet = (await countrySettingsForTruck(truck)).allergenSet } catch { kitchenSet = 'uk14' }
  }

  // Fetch all menu data from Supabase
  const [
    { data: categories, error: catError },
    { data: itemsUnsorted, error: itemsError },
    { data: subcategories },
    { data: bundles },
    { data: upsellRules },
    { data: modifierGroups },
    { data: modifierOptions },
    { data: itemModGroups },
  ] = await Promise.all([
    supabase
      .from('menu_categories')
      .select('*')
      .eq('truck_id', truck.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name'),

    supabase
      .from('menu_items_db')
      .select('*, default_stock, menu_categories!category_id(name)')
      .eq('truck_id', truck.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })   // menu-order-1: the truck's own order (Manage › Menu drag), name breaks a tie
      .order('name'),

    supabase
      .from('menu_subcategories')
      .select('id, category_id, name, sort_order')
      .eq('truck_id', truck.id)
      .eq('is_active', true)
      .order('sort_order', { ascending: true }),

    supabase
      .from('bundles_db')
      .select('*, apply_to_new_events')
      // deals-order-1 (13 November 2026): THE TRUCK'S ORDER (Manage › Menu › Deals, drag to reorder). Every list of formules reads
      // this response — the order page's Formules tab and the dashboard's deals — and every filter below keeps the order.
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true })
      .eq('truck_id', truck.id),

    supabase
      .from('upsell_rules')
      .select('*')
      .eq('truck_id', truck.id),

    // 🔴 NO DISCOUNT CODES (audit D31, docs/audit-fixes-report.md). This public route used to send every
    // active code — its value included — to anyone who opened a menu. Nothing in the browser used them
    // (the order page has no code box); a code is looked up by the SERVER on submit, from
    // discount_codes_db with is_active (app/api/orders/submit/route.ts), and never trusted from here.
    // The operator's own list comes from the authenticated Manage route.

    supabase
      .from('modifier_groups')
      .select('id, name, is_required, min_choices, max_choices, hide_name')
      .eq('truck_id', truck.id),

    supabase
      .from('modifier_options')
      .select('id, group_id, name, price_adjustment, available, allergens, dietary_info, stock_count')
      .in('group_id',
        (await supabase.from('modifier_groups').select('id').eq('truck_id', truck.id)).data?.map((g: { id: string }) => g.id) || []
      )
      .order('sort_order', { ascending: true }),

    // Stage B: per-item modifier-group links are now the SOLE source of truth for resolution.
    // category_modifier_groups is RETIRED here — item_modifier_groups(menu_item_id, group_id)
    // drives which groups each dish carries.
    supabase
      .from('item_modifier_groups')
      .select('menu_item_id, group_id, excluded_option_ids'),
  ])

  // menu-order-1: the dishes in exactly the order Manage › Menu shows them — category, then the sub-category group (none first),
  // then sort_order, then name (lib/menu-order.ts). Every reader of this payload keeps the order: the customer page (list and tabs),
  // Add order, Menu & Stock, the edit-order list and the deal pickers.
  const items = itemsUnsorted ? sortMenuItemsLikeManage(itemsUnsorted, categories || [], subcategories || []) : itemsUnsorted

  console.log('[MENU API] Query results:')
  console.log('  categories:', categories?.length || 0, catError)
  console.log('  items:', items?.length || 0, itemsError)
  console.log('  items data:', items)
  console.log('  bundles:', bundles?.length || 0)

  // Filter bundles by event_deals: use explicit event_id param, or auto-detect the current open/confirmed event
  let filteredBundles = bundles || []
  const eventIdParam = req.nextUrl.searchParams.get('event_id')
  let effectiveEventId = eventIdParam
  let orderingAvailable = true

  if (eventIdParam) {
    // Explicit event — deals/pause/ordering resolve strictly from THIS id (cross-event fix);
    // no status auto-detect runs. Customer surface still gates ordering on a not-yet-confirmed
    // event; the operator dashboard (dashboard=1) bypasses the gate so it can load any event's
    // menu/deals regardless of status.
    const { data: explicitEvent } = await supabase
      .from('truck_events')
      .select('id, status')
      .eq('id', eventIdParam)
      .eq('truck_id', truck.id)
      .maybeSingle()

    if (!isDashboard && explicitEvent && !['confirmed', 'open'].includes(explicitEvent.status)) {
      return NextResponse.json(customerErrorBody(await localeForTruck(truck), 'event_not_confirmed', {}, {
        event_status: explicitEvent.status,
        ordering_available: false,
      }), { status: 404 })
    }
  } else {
    // The truck's today (Phase 2B; the UTC date was yesterday from 00:00 to 01:00 BST).
    const detectTz = (await truckTimeSettings(truck)).timeZone
    const today = getLocalDateInTz(detectTz)
    // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT (lib/event-window.ts): after midnight the event that started yesterday is still
    // the one running, until its end. So read from yesterday and keep what is upcoming or still running, THEN take the
    // first — the limit applies after the filter. A normal event from yesterday is dropped, so the pick is as before.
    const detectNow = getNowMinsInTz(detectTz)
    const upcomingFirst = <T extends { event_date: string | null; start_time?: string | null; end_time?: string | null }>(rows: T[] | null): T | null =>
      (rows ?? []).find(e => isUpcomingOrRunning(e, today, detectNow)) ?? null
    const { data: openEvents } = await supabase
      .from('truck_events')
      .select('id, event_date, start_time, end_time')
      .eq('truck_id', truck.id)
      .in('status', ['open', 'confirmed'])
      .gte('event_date', upcomingQueryFloor(detectTz))
      .order('event_date', { ascending: true })
    const openEvent = upcomingFirst(openEvents)
    effectiveEventId = openEvent?.id ?? null

    /* ══ ⛔ THE AUTO-DETECT MUST NEVER LAND ON A PRIVATE EVENT (20261014) ════════════════════════
     * This branch runs when a customer arrives with NO event id — a QR code on the hatch, the truck's
     * order page, a bare link. It picks "the earliest upcoming confirmed/open event" and serves that
     * event's menu, deals and prices. §70.2 names this as a surface private events must change, and
     * the reason is concrete: a truck whose next event is a wedding would otherwise serve the
     * wedding's menu and ITS EVENT PRICES to anyone who scanned the hatch QR, and the order would be
     * placed against the private event without a token.
     * 🔴 SO A PRIVATE PICK IS DISCARDED, AND NOTHING ELSE IS SUBSTITUTED. Ordering is only ever by the
     * private link (decision 6), so the right answer is the same as having no open event at all: the
     * customer gets the menu with no event context, exactly as a truck with nothing on today.
     * ⚠️ THE QUERY ABOVE IS **UNCHANGED**, deliberately. Adding `.eq('is_private', false)` to it would
     * make a missing migration break the whole auto-detect for every truck; a separate probed read
     * fails closed on its own. That is the lib/event-pricing/read.ts pattern, with the opposite
     * failure direction — see lib/private-events/read.ts.
     * ⚠️ IT DOES NOT FALL THROUGH TO THE NEXT PUBLIC EVENT. "The earliest" is the contract this
     * endpoint has always had, and silently skipping to a later date would serve a menu for a day the
     * customer did not ask about. */
    if (effectiveEventId && await isEventPrivate(supabase, effectiveEventId, '/api/menu auto-detect')) {
      effectiveEventId = null
    }

    // If no confirmed/open event, check for unconfirmed upcoming events
    if (!effectiveEventId) {
      // The same upcoming-or-running read as above (lib/event-window.ts), the limit after the filter.
      const { data: unconfirmedEvents } = await supabase
        .from('truck_events')
        .select('id, event_date, start_time, end_time')
        .eq('truck_id', truck.id)
        .eq('status', 'unconfirmed')
        .gte('event_date', upcomingQueryFloor(detectTz))
      const unconfirmedEvent = upcomingFirst(unconfirmedEvents)
      if (unconfirmedEvent) orderingAvailable = false
    }
  }

  // event_deals.active is the CUSTOMER visibility toggle (per-event "show this deal"). It must NOT
  // gate the OPERATOR add-order list — the operator can always see/add any deal regardless of whether
  // it's live to customers. So this filter runs for the customer surface only (!isDashboard); the
  // operator (dashboard=1) keeps the full bundle list. Customer behaviour is unchanged.
  if (effectiveEventId && !isDashboard) {
    const { data: eventDeals } = await supabase
      .from('event_deals')
      .select('bundle_id, active')
      .eq('event_id', effectiveEventId)

    if (eventDeals && eventDeals.length > 0) {
      const activeBundleIds = new Set(eventDeals.filter(d => d.active).map(d => d.bundle_id))
      filteredBundles = filteredBundles.filter(b => activeBundleIds.has(b.id))
    } else {
      filteredBundles = filteredBundles.filter(b => b.apply_to_new_events)
    }
  }

  // Stock check: filter out bundles where a slot can't be filled.
  // deals-1 / deals-1b: EVERY deal is checked slot by slot against its choices (a NULL-choices slot reads its slot_N_category's
  // category) — hidden when a chosen category or sub-category was deleted, or when a slot can't be filled. A deal with no used
  // slot is kept, as before.
  filteredBundles = filteredBundles.filter(bundle => !unavailableSlot(resolveDealSlots(bundle, categories || [], subcategories as any[] || [], (items || []) as any[]), (items || []) as any[]))

  // EVENT-scoped pause: read this event's own paused_until / online_paused_until (truck/van pause
  // are no longer consulted — they bled across events). offline-protection effective = the event's
  // override ?? the van's auto_pause_on_offline default. No live-gate: the write side only ever
  // stamps the correct (live) event.
  let isPaused = false
  // 'account_closing' — the account is pending deletion. Distinct from a pause because it is not
  // temporary and is not event-scoped; the customer copy differs and it must not read as "back soon".
  let pauseReason: 'manual' | 'offline' | 'account_closing' | null = null
  // EVENT-scoped extra-wait (replaces truck.extra_wait_*). Captured here from the resolved event.
  let eventExtraWaitMins = 0
  let eventExtraWaitStartedAt: string | null = null
  // PRE-ORDER (Stage 3): the resolved event's start (→ minutes-of-day, event-tz) + local date, fed to
  // isPreorderDeadlinePassed. Null when no event resolves ⇒ the deadline term stays inert.
  let preorderEventStartMins: number | null = null
  let preorderEventDate: string | null = null
  /* 🔴 THE EVENT'S VAN, HOISTED OUT OF THE `if (ev)` BLOCK so the category payload below can be
   * resolved against it. Prep, batch and "counts toward capacity" are per-van settings now
   * (`van_category_settings`), and this route already reads `van_id` from the event for the
   * offline-protection check — this is the same id, used once more rather than resolved twice. */
  let eventVanId: string | null = null

  if (effectiveEventId) {
    const { data: ev } = await supabase
      .from('truck_events')
      .select('van_id, paused_until, online_paused_until, offline_protection_override, extra_wait_mins, extra_wait_started_at, start_time, end_time, event_date')
      .eq('id', effectiveEventId)
      .single()

    if (ev) {
      // ORDERING GATE (durable, catches ANY null-time event regardless of how it went live): the slot
      // engine needs both times — a null-time event is NOT orderable. Block ordering gracefully (the order
      // page renders an intentional "not available yet" state, never the ordering UI / never a crash).
      if (!ev.start_time || !ev.end_time) orderingAvailable = false
      eventExtraWaitMins = ev.extra_wait_mins ?? 0
      eventExtraWaitStartedAt = ev.extra_wait_started_at ?? null
      if (ev.start_time) {
        const [sh, sm] = String(ev.start_time).split(':').map(Number)
        preorderEventStartMins = (sh || 0) * 60 + (sm || 0)
      }
      preorderEventDate = ev.event_date ?? null
      eventVanId = ev.van_id ?? null
      /* 🔴 THE EVENT'S TYPE, READ SEPARATELY AND PROBED. NOT added to the named select above: this
       * route serves the CUSTOMER menu, and a 42703 there would fail the whole statement and take the
       * pause state, the times and the extra-wait with it. `readEventType` resolves to "no type" on
       * any failure, which is today's behaviour for every event. */
      const eventTypeForOffline = (await readEventType(supabase, effectiveEventId)).type
      let vanAutoPause = false
      if (ev.van_id) {
        const { data: van } = await supabase
          .from('truck_vans')
          .select('auto_pause_on_offline')
          .eq('id', ev.van_id)
          .single()
        vanAutoPause = van?.auto_pause_on_offline ?? false
      }
      /* 🔴 THROUGH THE RESOLVER (October 2026). This decided the CUSTOMER pause gate from the event
       * override and the van default; a type can now sit between them, and this is the surface that
       * tells a customer whether they can order — so it must agree with the monitor that pauses and
       * with the dashboard that displays. With no type it is exactly the expression it replaced.
       * ⚠️ ONLY `.enabled` IS USED HERE. The mode decides which marker the monitor writes; this gate
       * reads `online_paused_until`, which only the pause mode ever sets. */
      const offlineProtectionEnabled = resolveOfflineWithType(
        ev as never,
        eventTypeForOffline,
        { auto_pause_on_offline: vanAutoPause },
      ).enabled

      const manualPaused = ev.paused_until ? new Date(ev.paused_until) > new Date() : false
      const offlinePaused = offlineProtectionEnabled && ev.online_paused_until
        ? new Date(ev.online_paused_until) > new Date()
        : false

      if (offlinePaused) { isPaused = true; pauseReason = 'offline' }
      if (manualPaused) { isPaused = true; pauseReason = 'manual' }
    }
  }

  // ── 🔴 ACCOUNT PENDING DELETION — OUTRANKS EVERY EVENT-SCOPED PAUSE ────────────────────────────────
  // Read off the truck row this route already fetched, so it costs no extra query.
  // ⚠️ IT SITS OUTSIDE THE EVENT BLOCK DELIBERATELY. Pause is EVENT-scoped, so a truck with no event
  // today has nothing to pause and would still render an orderable menu. Account closure is not a
  // property of an event, and it must hold whether or not one exists.
  // ⚠️ LAST, so it cannot be overwritten by the pause branches above — this is the reason ordering
  // stopped, and the customer-facing copy should say the business is closing, not that it is "paused".
  if (truck.deletion_requested_at) { isPaused = true; pauseReason = 'account_closing' }

  // ── 🔴 EVENT PRICING — WHAT THIS EVENT CHARGES FOR EACH ITEM (§70) ───────────────────────────────
  // `effective = the event's own prices ?? its type's prices ?? the menu`, resolved on read by the ONE
  // implementation in lib/event-pricing/price.ts. This is the surface that tells a CUSTOMER what a
  // dish costs, so it must agree to the penny with app/api/orders/submit, which charges them — and it
  // does, because both ask the same function the same question.
  //
  // 🔴 A SEPARATE, PROBED READ, NOT A COLUMN ON THE TRUCK/EVENT SELECTS ABOVE. Those are NAMED
  // selects: one column PostgREST cannot see answers 42703 for the WHOLE statement, and the blast
  // radius here is every customer's menu. `readEventPricing` resolves to "menu prices" on any
  // failure, which is this route's behaviour for every truck before this build and for every truck
  // that never uses the feature.
  // ⚠️ IT COSTS ONE SELECT, AND ONLY FOR AN EVENT THAT RESOLVED. No event ⇒ no read and no map.
  // ⚠️ NO AVAILABILITY TERM. It prices `items`, which this route has ALREADY filtered to
  //    `is_active = true`; a sold-out-but-active dish is still in that list and still gets its price,
  //    so the crossed-out line a customer sees carries the event's price like every other.
  // 🔴 THE MAP IS KEYED BY ITEM ID, NOT NAME. A typed price is stored against `menu_items_db.id`
  //    (20261011), and two dishes may share a name; the emit below has the row in hand, so it looks up
  //    by the id it already has.
  const eventItemPrice: Record<string, number> = {}
  if (effectiveEventId) {
    const pricing = await readEventPricing(supabase, effectiveEventId, truck.currency ?? null)
    if (pricingApplies(pricing.resolved)) {
      for (const i of (items || []) as { id: string; price: unknown }[]) {
        const menuPence = toPence(i.price)
        /* 🔴 `priceAtEvent` — THE SAME FUNCTION THE SUBMIT ROUTE CHARGES WITH, and since 5 October
         * 2026 it resolves PER ITEM: the event's own price for this dish, else the type's typed price
         * or rule, else the menu. A customer is shown exactly what they will be charged. */
        const { pence, basis } = priceAtEvent(menuPence, i.id, pricing.resolved)
        /* ⚠️ ONLY WHERE IT MOVED — `basis` is null exactly then. An unchanged item is absent from the
         * map and the emit below reads `i.price` exactly as it did before this build, so the response
         * for a truck not using this feature is byte-identical, not merely equal. */
        if (basis !== null) eventItemPrice[i.id] = toPounds(pence)
      }
    }
  }

  // Live order counts — event-scoped (V6.4 invariant), using the resolved event.
  // No confirmed/open event → empty counts.
  const liveItemCounts = effectiveEventId
    ? await getLiveItemCounts(supabase, truck.id, effectiveEventId)
    : {}

  // Per-event stock override (sparse) — fetched for the SAME effectiveEventId as liveItemCounts above,
  // so the ceiling and the sold count belong to one event. A missing row falls through to the live
  // menu_items_db default below (never unlimited-by-accident). Empty until a dashboard edit (Phase 5).
  const eventItemOverride: Record<string, { stock_count: number | null; available: boolean }> = {}
  if (effectiveEventId) {
    const { data: eis } = await supabase
      .from('event_item_stock')
      .select('item_name, stock_count, available')
      .eq('truck_id', truck.id)
      .eq('event_id', effectiveEventId)
    ;(eis || []).forEach((o: any) => {
      eventItemOverride[o.item_name] = { stock_count: o.stock_count ?? null, available: o.available }
    })
  }

  // Per-event CATEGORY stock override (sparse) — mirrors eventItemOverride, keyed by category NAME
  // (lowercased, as checkStockShortfall does). Same source the submit gate reads
  // (event_category_stock.stock_count(eventId)); a null stock_count / missing row falls through to
  // menu_categories.default_stock below. Feeds the CATEGORY leg of the customer stock countdown so
  // "hidden on the menu" == "would be blocked at submit".
  const eventCategoryOverride: Record<string, number> = {}
  // Per-event category ENABLE/DISABLE (GATE, not bulk-write): available === false ⇒ the whole category
  // is closed for THIS event. DISTINCT from exhaustion — a disabled category's items are OMITTED from
  // the CUSTOMER response entirely (below), so its tab vanishes (groupByCategory emits only categories
  // with ≥1 item); a naturally sold-out category keeps its tab with crossed-out items. Additive column,
  // mirrors event_item_stock.available. Empty until a dashboard toggle.
  const disabledCategories = new Set<string>()
  if (effectiveEventId) {
    const { data: ecs } = await supabase
      .from('event_category_stock')
      .select('category, stock_count, available')
      .eq('truck_id', truck.id)
      .eq('event_id', effectiveEventId)
    ;(ecs || []).forEach((r: any) => {
      if (r.stock_count != null) eventCategoryOverride[(r.category || '').toLowerCase()] = r.stock_count
      if (r.available === false) disabledCategories.add((r.category || '').toLowerCase())
    })
  }

  // Per-event EXTRA (modifier-option) overrides — mirrors eventItemOverride. Keyed by option_id. Both
  // columns are NULLABLE (NULL = inherit the template) because the dashboard sets stock + available via
  // two independent toggles, so each must inherit independently. resolveGroup resolves
  // event_option_stock ?? modifier_options per column. Empty until a dashboard edit (sparse override).
  const eventOptionOverride: Record<string, { stock_count: number | null; available: boolean | null }> = {}
  if (effectiveEventId) {
    const { data: eos, error: eosErr } = await supabase
      .from('event_option_stock')
      .select('option_id, stock_count, available')
      .eq('truck_id', truck.id)
      .eq('event_id', effectiveEventId)
    // 🔴 THE ERROR WAS DISCARDED. An empty override map is INDISTINGUISHABLE from "this event has no
    // overrides", so a failed read served the TEMPLATE as though it were the event's truth — an extra the
    // operator marked sold out FOR THIS EVENT stayed on sale to customers, silently. Falling back to the
    // template is still the right customer behaviour (never hide a menu on a read blip), but it is now
    // stated in the log instead of being indistinguishable from success.
    if (eosErr) console.error('[api/menu] event_option_stock read FAILED — serving the TEMPLATE, per-event extra overrides NOT applied:', eosErr.code, eosErr.message)
    ;(eos || []).forEach((o: any) => {
      eventOptionOverride[o.option_id] = { stock_count: o.stock_count ?? null, available: o.available ?? null }
    })
  }

  // Build a resolved group object (with its options) for a given group id. Shared by the per-item
  // map below. Returns null if the group isn't found.
  type ResolvedGroup = { id: string; name: string; hide_name: boolean; is_required: boolean; min_choices: number; max_choices: number; options: { id: string; name: string; price_adjustment: number; allergens: string[]; dietary: string[]; available: boolean; stock_count: number | null }[] }
  const resolveGroup = (groupId: string, excludedOptionIds?: string[] | null): ResolvedGroup | null => {
    const group = (modifierGroups || []).find(g => g.id === groupId)
    if (!group) return null
    // Per-dish availability (model C): drop options this dish excludes for this group. The exclusion
    // comes from THIS link's excluded_option_ids and is applied to BOTH customer + dashboard reads
    // (it's "not offered on this dish", a hard hide — unlike `available`, which is dashboard-visible).
    // A fresh options array is built per call, so two dishes sharing a group don't cross-contaminate.
    const excluded = new Set(excludedOptionIds || [])
    // Per-option effective values = event_option_stock(this event) ?? modifier_options template.
    const effOption = (o: any) => {
      const ov = eventOptionOverride[o.id]
      return {
        available: (ov && ov.available != null) ? ov.available : (o.available !== false),
        stock_count: (ov && ov.stock_count != null) ? ov.stock_count : ((o.stock_count as number) ?? null),
      }
    }
    const options = (modifierOptions || [])
      .filter(o => o.group_id === group.id && (isDashboard || effOption(o).available) && !excluded.has(o.id))
      .map(o => {
        const eff = effOption(o)
        return {
          id: o.id,
          name: o.name,
          price_adjustment: o.price_adjustment ?? 0,
          // Per-option allergens/dietary (Stage C) — independent of the dish's own allergens.
          // Surfaced at selection + carried onto the basket line/ticket/email (safety field).
          allergens: (o.allergens as string[]) || [],
          dietary: (o.dietary_info as string[]) || [],
          // available emitted to CUSTOMERS too (Stage D1). Now EVENT-SCOPED: a sold-out-for-this-event
          // override hides it from customers (filter above) and reflects on the dashboard display.
          available: eff.available,
          stock_count: eff.stock_count,
        }
      })
    return {
      id: group.id,
      name: group.name,
      // hide_name: AI-import-inferred custom-extra groups carry an internal "Category - Name N" name the
      // customer must NOT see — the order page shows "Choose an option" instead. Operator screens still
      // read `name`. Defaults false so manual / AI-extras groups keep showing their meaningful name.
      hide_name: (group as any).hide_name === true,
      // Selection rules — consumed by the customer modal (A1) + operator modal (A2). Defaults
      // mirror the column defaults (not required, multi-select) so an un-set group behaves as today.
      is_required: (group as any).is_required ?? false,
      min_choices: (group as any).min_choices ?? 0,
      max_choices: (group as any).max_choices ?? 99,
      options,
    }
  }

  // Stage B: per-ITEM modifier-group map keyed by menu_item_id (the SOLE resolution source).
  // Each dish carries its OWN groups; category_modifier_groups no longer participates.
  const itemGroupMap: Record<string, ResolvedGroup[]> = {}
  ;(itemModGroups || []).forEach(link => {
    const g = resolveGroup(link.group_id, (link as { excluded_option_ids?: string[] }).excluded_option_ids)
    if (!g) return
    ;(itemGroupMap[link.menu_item_id] ||= []).push(g)
  })

  // Sub-categories grouped by category_id (display-only labels, sorted by sort_order).
  const subcatMap: Record<string, { id: string; name: string; sort_order: number }[]> = {}
  for (const s of (subcategories || [])) {
    ;(subcatMap[s.category_id] ||= []).push({ id: s.id, name: s.name, sort_order: s.sort_order ?? 0 })
  }

  // PRE-ORDER (Stage 3) — read-time context for the sold-out term. Event-tz now (NEVER device-local
  // new Date().getHours()), and the plan gate: when the truck isn't on advance_preordering, the term
  // is inert (a Pro→Starter downgrade stops stored config applying). The zone is the TRUCK's (Phase 2B).
  const truckTime = await truckTimeSettings(truck)
  const preorderTz = truckTime.timeZone
  const preorderNowMins = getNowMinsInTz(preorderTz)
  const preorderNowDate = getLocalDateInTz(preorderTz)
  // Stage A2: override → the truck's EFFECTIVE plan's switch → allowed (lib/plans.ts). One catalogue read, cached 60 s.
  const planCatalog = await getPlanCatalog()
  const preorderFeatureOn = truckCan(truck, planCatalog, 'advance_preordering')
  // MASTER toggle (V7.8): truck-level preorders_enabled gates ALL pre-order effects. !== false so a
  // null/pre-migration column reads as ENABLED (existing trucks unaffected). Per-item config is NOT
  // cleared when off — this gates at READ time only; the config persists ("saved but disabled").
  const preorderActive = preorderFeatureOn && preorderEventDate != null && preorderEventStartMins != null
    && (truck as any).preorders_enabled !== false

  // CUSTOMER-FACING pre-order label (V7.8) — computed ONCE, server-side, in event-tz. GLOBAL config:
  // the deadline clock is the ONE truck-level rule (trucks.preorder_*), identical for every enabled
  // item, so the "before" string is shared. Per-item enablement only flips whether an item GETS a
  // label (below). null when the feature/event gate is off ⇒ no labels anywhere. Reuses the helper's
  // cross-day math (preorderDeadlineClock) — NO client-side time, NO duplicated date arithmetic.
  let preorderBeforeLabel: string | null = null
  if (preorderActive) {
    const clock = preorderDeadlineClock(
      { enabled: true, deadlineType: (truck as any).preorder_deadline_type,
        deadlineValue: (truck as any).preorder_deadline_value, pastAction: (truck as any).preorder_past_action },
      preorderEventDate as string, preorderEventStartMins as number,
    )
    // Language Phase 2: in the truck's settings — GB "Pre-order by 16:30, Sat 10 Oct", US "Pre-order by 4:30 PM, Sat, Oct 10".
    if (clock) preorderBeforeLabel = formatPreorderLabel('before', clock.mins, clock.date, preorderEventDate as string, truckTime)
  }
  // The post-cutoff force-pending string is config-independent (the helper ignores mins/date for it).
  const preorderClosedLabel = formatPreorderLabel('closed_pending', 0, '', '', truckTime)
  // OPEN-WINDOW (V8.3): "Pre-orders open Ddd D Mon" — the truck-level open rule, shared like the deadline.
  // null for 'on_confirm'/unset (open as soon as confirmed → no future-open label).
  const preorderOpenLabel = preorderActive
    ? formatPreorderOpenLabel((truck as any).preorder_open_rule, preorderEventDate as string, truckTime)
    : null

  // ── Customer stock countdown: CATEGORY leg ──────────────────────────────────────────────────────
  // The per-item stockRemaining already reflects the ITEM cap; fold in the CATEGORY cap so a
  // category-capped menu (e.g. 72 pizzas, no per-item caps) counts down + sells out on the customer
  // menu, not only at submit. Ceiling + sold come from the SAME sources as checkStockShortfall so the
  // menu's sold-out point is identical to the submit gate's block point:
  //   ceiling = event_category_stock.stock_count ?? menu_categories.default_stock (lowercased key)
  //   sold    = the EXISTING deal-aware liveItemCounts, aggregated per category (NO new tally/query)
  const catDefault: Record<string, number | null> = {}
  ;(categories || []).forEach((c: any) => { catDefault[(c.name || '').toLowerCase()] = c.default_stock ?? null })
  const catCeiling = (cat: string): number | null =>
    cat in eventCategoryOverride ? eventCategoryOverride[cat] : (catDefault[cat] ?? null)
  // Sold-per-category: map each already-counted item name to its category and sum. liveItemCounts is
  // deal-inclusive AND excludes cancelled/rejected (tallyItemCounts), so no double-count divergence
  // from the gate. An ordered name absent from the current menu (delisted mid-event) is skipped — that
  // undercounts sold → catRem higher → the SAFE direction (never over-hides; submit still backstops).
  const nameToCat: Record<string, string> = {}
  ;(items || []).forEach((i: any) => { nameToCat[i.name] = ((i.menu_categories as any)?.name || '').toLowerCase() })
  const catSold: Record<string, number> = {}
  for (const [name, n] of Object.entries(liveItemCounts)) {
    const cat = nameToCat[name]
    if (cat === undefined) continue
    catSold[cat] = (catSold[cat] || 0) + n
  }

  /* 🔴 PER-VAN CATEGORY SETTINGS. The customer's ASAP estimate falls back to these three fields
   * when /api/slots has not answered yet (app/trucks/[slug]/order/page.tsx:1560), and the dashboard's
   * menu editor reads them too — so this payload has to describe the van that is trading, not the
   * truck average.
   * ⚠️ NO `event_id`, NO VAN, NO ROWS, OR A FAILED READ ⇒ UNTOUCHED, so a request without an event
   * (the plain menu) returns exactly what it always has. */
  const vanCategories = await resolveCategoriesForVan(supabase, eventVanId, categories)

  // delivery-6: each listed dish's availability for this event, filled in as menu.items is built (read by the deal check after it).
  const dealStock: Record<string, { available: boolean; remaining: number | null }> = {}
  // Build menu response
  const menu = {
    categories: (vanCategories.categories || []).map(c => ({
      id: c.id,
      name: c.name,
      prep_secs: c.prep_secs ?? null,
      batch_size: c.batch_size ?? null,
      allowNotes: c.allow_notes ?? false,
      default_stock: c.default_stock ?? null,
      counts_toward_capacity: c.counts_toward_capacity ?? false,
      // RETIRED for resolution (Stage B): groups now live on each item. Kept as an empty array so
      // any lingering category-level reader degrades to "no groups" rather than crashing.
      modifierGroups: [],
      subcategories: subcatMap[c.id] || [],
    })),
    
    // SAFETY (per-dish visibility gate): in PER-DISH display mode, the CUSTOMER menu HIDES any item whose
    // allergens aren't confirmed (allergens_verified === false) — a dish shown without confirmed allergens
    // reads as "allergen-free" (under-warn trap). Only explicit false hides; null/legacy + true stay visible.
    // Scoped to the CUSTOMER context (!isDashboard) — the OPERATOR (dashboard=1) still sees + can order
    // against unconfirmed items. CARD mode is unaffected (the card is the display; per-item data isn't shown).
    items: (items || [])
      .filter(i => {
        // Category ENABLE/DISABLE gate (CUSTOMER-only): a disabled category's items are omitted entirely
        // so the customer's tab disappears. The OPERATOR (dashboard=1) keeps them — to re-enable and to
        // override-add for the hatch (AddOrderPanel reads categoryStocks.available for the "closed" state).
        if (!isDashboard && disabledCategories.has(((i.menu_categories as any)?.name || '').toLowerCase())) return false
        const perDish = (allergenDisplayMode as string | null) !== 'card'   // allergen-card-country: the effective mode
        if (isDashboard || !perDish) return true                 // operator OR card mode → show everything
        return (i as any).allergens_verified !== false           // customer + per-dish → hide explicit-unconfirmed
      })
      .map(i => {
      const override = eventItemOverride[i.name]
      const liveOrdered = liveItemCounts[i.name] || 0
      // Per-event override stock_count takes precedence; fall back to live menu_items_db.default_stock.
      const effectiveStockCount = override?.stock_count ?? i.default_stock ?? null
      const itemRem = calcStockRemaining(effectiveStockCount, liveOrdered)
      // CATEGORY leg — fold the category cap in via the SHARED calcEffectiveRemaining (min of the two),
      // using catCeiling/catSold (built above from the same sources as checkStockShortfall). So a
      // category-capped item counts down + sells out here exactly where the submit gate would block.
      const itemCatKey = ((i.menu_categories as any)?.name || '').toLowerCase()
      const catRem = calcStockRemaining(catCeiling(itemCatKey), catSold[itemCatKey] || 0)
      const stockRemaining = calcEffectiveRemaining(itemRem, catRem)
      // Which leg bounds the number (for copy: 'item' → "Only 3 left"; 'category' → "Only 3 pizzas
      // left"). null = uncapped. Ties resolve to 'item' (mirrors calcEffectiveRemaining's min).
      let stockBound: 'item' | 'category' | null = null
      if (stockRemaining !== null) {
        stockBound = itemRem === null ? 'category' : catRem === null ? 'item' : (catRem < itemRem ? 'category' : 'item')
      }
      // Availability via AND-composition (event_item_stock.available is NOT NULL DEFAULT true, so it
      // can't represent "unset"): Settings is_available propagates (a Settings-disabled item stays
      // disabled everywhere), a per-event override can only RESTRICT (available=false = per-event
      // sold-out), never force-available. Stock exhaustion also marks unavailable.
      // PRE-ORDER sold-out (Stage 3): past a 'sold_out' pre-order deadline ⇒ hide like a manual
      // sold-out. Read-time only (no stored write, auto-reverts), via the shared Stage-2 helper so
      // display (here) and submit enforcement (Stage 4) can't diverge. Inert when the feature is off
      // or no event resolved (preorderActive false), or the item isn't a configured pre-order item.
      // GLOBAL config (V7.8): `enabled` (inclusion) is per-ITEM; the deadline type/value/action are the
      // ONE truck-level rule (trucks.preorder_*), applied to every included item. Helper untouched.
      const pre = preorderActive
        ? isPreorderDeadlinePassed(
            { enabled: (i as any).preorder_enabled, deadlineType: (truck as any).preorder_deadline_type,
              deadlineValue: (truck as any).preorder_deadline_value, pastAction: (truck as any).preorder_past_action },
            preorderEventDate as string, preorderEventStartMins as number, preorderNowDate, preorderNowMins,
          )
        : { isPreorder: false, passed: false, pastAction: null as null | 'sold_out' | 'force_pending' }
      const preorderSoldOut = pre.isPreorder && pre.passed && pre.pastAction === 'sold_out'
      // Customer-facing label/state for THIS item (reusing the SAME `pre` verdict — one verdict source).
      // 'before' = deadline not passed; 'closed_pending' = passed & force_pending (still orderable,
      // kitchen approves). passed & sold_out ⇒ null (the item is available:false/hidden, no label).
      // Non-enabled item ⇒ pre.isPreorder false ⇒ both null. The strings come from the global compute.
      // OPEN-WINDOW gate (V8.3): a pre-order-tagged item on an active event is NOT orderable before its open
      // moment. Gated like the deadline (master toggle + resolved event = preorderActive; per-item tag).
      // Independent of the deadline config (an item can have an open rule without a deadline set).
      const itemIsPreorder = preorderActive && (i as any).preorder_enabled === true
      const preorderNotOpenYet = itemIsPreorder
        && !isPreorderOpenYet((truck as any).preorder_open_rule, preorderEventDate as string, preorderNowDate)
      let preorderState: 'before' | 'closed_pending' | 'not_open_yet' | null = null
      let preorderLabel: string | null = null
      if (preorderNotOpenYet) {
        // Before open takes precedence over the deadline (the window hasn't started yet).
        preorderState = 'not_open_yet'; preorderLabel = preorderOpenLabel
      } else if (pre.isPreorder) {
        if (!pre.passed) { preorderState = 'before'; preorderLabel = preorderBeforeLabel }
        else if (pre.pastAction === 'force_pending') { preorderState = 'closed_pending'; preorderLabel = preorderClosedLabel }
      }
      const isAvailable = (i.is_available !== false)
        && (override ? override.available !== false : true)
        && (stockRemaining === null || stockRemaining > 0)
        // Sold-out if a REQUIRED group has no selectable option left (e.g. all proteins out) — there's
        // a mandatory choice with nothing to pick, so the item is unorderable. Single source: this
        // flag propagates to the customer list, operator tiles, and the modal (a sold-out item never
        // opens orderable). Keys only on required groups (validateModifierSelection skips the group).
        && !hasUnsatisfiableRequiredGroup(itemGroupMap[i.id] || [])
        && !preorderSoldOut          // ← pre-order past 'sold_out' deadline (read-time, plan-gated)
        && !preorderNotOpenYet       // ← pre-order before its OPEN moment (V8.3) — not orderable yet
      dealStock[i.id] = { available: isAvailable, remaining: stockRemaining }   // delivery-6: the deal check below
      return {
        /* ══ 🔴 THE ITEM'S ID, **ONLY** FOR THE OPERATOR DASHBOARD (5 October 2026) ══════════════════
         * The dashboard's Menu & Stock Price column writes `event_item_prices`, which is keyed on
         * `menu_items_db.id` — a real FK, so a RENAMED dish keeps its prices and a DELETED one takes
         * them with it. The column therefore needs the id, and this is the only payload the dashboard
         * reads its menu from.
         * ⛔ `isDashboard` ONLY, AND THE CUSTOMER RESPONSE IS BYTE-IDENTICAL. A conditional spread of
         * `{}` adds no key at all, so a customer's menu JSON does not gain a field — which matters
         * because this is the most-requested endpoint in the product and its shape is a contract with
         * three clients.
         * ⚠️ IT IS NOT A SECRET. `menu_items_db.id` already reaches customers as the key of
         * `modifierGroups`' parent lookups; the reason for the gate is payload discipline, not
         * secrecy. ⚠️ AND NAME WOULD NOT DO: two dishes may share a name (the price module's own note
         * records why `event_item_prices` keys on the id), and a price written against the wrong one
         * is money. */
        ...(isDashboard ? { id: i.id } : {}),
        name: i.name,
        description: i.description || '',
        /* 🔴 THE EVENT'S PRICE, OR THE MENU'S. ⚠️ JUST THE NUMBER — no crossed-out "was" price and no
         * second field, by decision 9: a customer at a festival is being quoted a price, not shown a
         * discount they are not getting. The menu price reaches the operator's screens through
         * /api/event-types and the dashboard, never through here.
         * ⚠️ `?? i.price` AND NOT `|| i.price`: a typed price of £0 is a real instruction. */
        price: eventItemPrice[i.id] ?? i.price,
        // france-vat-1: the dish's own tax rate — ONLY when it has one, so every menu without item rates answers exactly as before.
        // The order page's totals preview splits by it where tax is added at checkout; the server re-prices regardless.
        ...(typeof (i as any).tax_rate_milli === 'number' ? { tax_rate_milli: (i as any).tax_rate_milli } : {}),
        category: (i.menu_categories as any)?.name || 'Uncategorized',
        // deals-1b: the dish's category id — deal slots match dishes by id, so a multi-word or renamed category always matches.
        category_id: (i as any).category_id ?? null,
        // Stage B: per-item modifier groups (SOLE resolution source). Customer modal + operator
        // AddOrderPanel read item.modifierGroups directly (no more category name-match).
        modifierGroups: itemGroupMap[i.id] || [],
        subcategory_id: (i as any).subcategory_id ?? null,
        available: isAvailable,
        stock_remaining: stockRemaining,
        // Which cap bounds stock_remaining: 'item' | 'category' | null (uncapped) — drives the badge
        // copy so a category countdown reads "3 pizzas left", not "3 left" against each of 18 pizzas.
        stock_bound: stockBound,
        // The two legs SEPARATELY (committed remaining = ceiling − other live orders). The client folds
        // in its own in-progress basket per axis via calcAddableRemaining — the category leg can be
        // consumed by OTHER items in the category, so the folded stock_remaining alone can't gate adds.
        item_remaining: itemRem,
        category_remaining: catRem,
        default_stock: i.default_stock ?? null,
        photo_url: i.image_path
          ? `${supabaseUrl}/storage/v1/object/public/truck-media/${i.image_path}`
          : null,
        // SAFETY (allergen invariant): an item whose allergens are NOT verified (allergens_verified === false,
        // e.g. AI-detected on import + not yet human-confirmed) must NOT show its allergen/dietary data to
        // customers as if reliable — emit empty so no chips render. true/null (confirmed or legacy) show as
        // before. The truck-level `allergensVerified` flag (below) drives the customer "ask staff" caveat.
        allergens: (i.allergens_verified === false) ? [] : ((i.allergens as string[]) || []),
        dietary: (i.allergens_verified === false) ? [] : ((i.dietary_info as string[]) || []),
        spiciness: (i.spiciness as number) ?? null,
        // Operator-only routing flag — read so the Manage editor reflects the saved value.
        // NOT consumed by the customer page (invisible to customers).
        auto_accept: (i.auto_accept as boolean) ?? true,
        // Customer-facing pre-order label (server-computed, event-tz). null when the item isn't an
        // enabled pre-order item or the feature/event gate is off. The customer page renders it as-is.
        preorderState,
        preorderLabel,
      }
    }),
    
    bundles: filteredBundles.map(b => ({
      name: b.name,
      description: b.description || '',
      bundle_price: b.bundle_price,
      original_price: b.original_price,
      slot_1_category: b.slot_1_category,
      slot_2_category: b.slot_2_category,
      slot_3_category: b.slot_3_category,
      slot_4_category: b.slot_4_category,
      slot_5_category: b.slot_5_category,
      slot_6_category: b.slot_6_category,
      start_time: b.start_time,
      end_time: b.end_time,
      available: true,
      // deals-1 / deals-1b: EVERY deal — its used slots in order, each with its quantity and its choices (category id and name,
      // sub-category id and name). The screens match dishes by category id (items carry `category_id`).
      deal_slots: clientDealSlots(resolveDealSlots(b, categories || [], subcategories as any[] || [], (items || []) as any[])),
    })),
    
    upsell_rules: (upsellRules || []).map(r => ({
      id: r.id,
      trigger_category: r.trigger_category,
      suggest_category: r.suggest_category,
      max_suggestions: r.max_suggestions,
      show_at_checkout: r.show_at_checkout ?? false,
    })),
    // (No `codes` — see the note on the reads above: the public menu carries no discount code.)
  }

  // ── delivery-6 (16 December 2026): A DEAL WITH A SLOT NOTHING CAN FILL FOR THIS EVENT IS LEFT OUT ─────────────────────────────
  // The check above reads the dishes' own switches (is_available, stock_count). A dish can also be sold out for THIS event only
  // (event_item_stock, the event's counts, a category cap) — that is `available` / `stock_remaining` on menu.items. The same rule
  // (lib/deal-slots-resolve.ts unavailableSlot) runs again on those, so a deal whose only dish is sold out for the event is left out
  // exactly as one whose dish is switched off: the existing pattern, no new state. Only dishes this response lists count (a dish the
  // customer can't see can't fill a slot).
  {
    const eventRows = (items || []).filter(i => dealStock[i.id]).map(i => ({ ...i, is_available: dealStock[i.id].available, stock_count: dealStock[i.id].remaining }))
    const keep = filteredBundles.map(b => !unavailableSlot(resolveDealSlots(b, categories || [], subcategories as any[] || [], eventRows as any[]), eventRows as any[]))
    menu.bundles = menu.bundles.filter((_, k) => keep[k])
  }

  console.log('[MENU API] Returning menu with', menu.items.length, 'items')

  // Logo: operator upload → Village Foodie discovery fallback (shared resolver, Section 14/27).
  const logo = await resolveTruckLogo(supabase, truck.id, truck.logo_storage_path)

  // ── 🔴 CARD-PAYMENT READINESS — A SEPARATE QUERY, DELIBERATELY ──────────────────────────────────
  // Readiness lives on `operators.stripe_charges_enabled`, but this page is truck-slug-scoped, so it
  // has to be reached through `trucks.operator_id`.
  //
  // 🔴 IT IS NOT AN EMBEDDED SELECT, AND THAT IS THE WHOLE POINT. Adding `operators(...)` to the truck
  // query above would fold readiness into the statement that fetches the MENU — and a named select that
  // cannot resolve fails the WHOLE statement (the 42703 class this codebase has been bitten by, where a
  // missing column answers HTTP 200 with an empty board). The blast radius would be every customer
  // seeing no menu at all, to decide whether to show a card button. Isolated, the worst case is
  // `false`, which is the safe answer anyway: no card option, Pay-at-Hatch, exactly as today.
  //
  // ⚠️ WHAT IT COSTS: one extra indexed primary-key lookup per menu load, on the hottest customer
  // endpoint in the product. It is skipped entirely when the truck has no operator, and it is a single
  // boolean read — but it IS a real cost and it is on the critical path, so it is recorded rather than
  // waved through. If it ever matters, the fix is to denormalise readiness onto `trucks`, not to fold
  // this back into the menu query.
  //
  // ⚠️ THIS IS A RENDERING HINT, NEVER A GATE. The server re-reads readiness at Checkout creation
  // (lib/payments/authorize.ts). A customer holding a stale `true` cannot force a payment.
  // ⚠️ TEMPORARY: the operator's online-payments pause is ANDed in here, via the one resolver in
  // lib/payments/online-payments-switch.ts. `truck` above is select('*'), so before that migration is
  // applied the column arrives undefined and the resolver reads it as "not paused" — today's behaviour
  // exactly. Delete the import and this call when the switch goes; see the migration for the list.
  let cardPaymentsReady = false
  if (truck.operator_id) {
    const { data: op, error: opErr } = await supabase
      .from('operators')
      .select('stripe_charges_enabled')
      .eq('id', truck.operator_id)
      .maybeSingle()
    if (opErr) {
      console.error('[MENU API] readiness lookup failed — falling back to Pay-at-Hatch:', opErr.message)
    }
    cardPaymentsReady = resolveOnlineCardPayments(op, truck).offered
  }
  /* 🔴 PAY AT HATCH IS THE PLAN'S TO ALLOW (Stage A2, plans.pay_at_hatch_allowed — enforced; true on every plan as seeded).
   * Off → the customer is not offered it, and /api/orders/submit refuses it. With no card option either, nothing can be
   * paid online, so online ordering is unavailable — the existing "not taking orders" state, never a dead checkout. */
  /* 🔴 billing-1: BILLING'S GATE. Switch off (today) → { paused: false, Pay at Hatch allowed }, so this response is byte-identical.
   * Switch on → an unpaid account (5 days) or an ended trial with no payment method pauses ONLINE ordering — the same "not
   * taking orders" state — and after the trial Pay at Hatch needs post-pay and a payment method on file (lib/billing/rules.ts). */
  const billingGate = await billingGateForTruck(truck, planCatalog)
  // billing-2: a post-pay truck's customers pay at the truck — no card option (switch off: always allowed, so unchanged).
  if (!billingGate.cardPaymentsAllowed) cardPaymentsReady = false
  const payAtHatchOffered = payAtHatchOn(truck, planCatalog) && billingGate.payAtHatchAllowed
  let loyaltyOn = false
  if (!isDashboard) { try { loyaltyOn = !!(await loyaltyDashboardState(supabase, req, truck as never)) } catch { loyaltyOn = false } }   // loyalty-3
  if (!payAtHatchOffered && !cardPaymentsReady) orderingAvailable = false
  if (billingGate.onlineOrderingPaused) orderingAvailable = false

  // 🔴 THE TRUCK'S MONEY FORMAT — {currency, locale} only, never the settings row. Every price on the
  // customer page is shown in it. A truck with no currency or country is a LOUD error (it cannot happen:
  // both columns are NOT NULL), never a guessed £.
  const money = await moneyFormatForTruck(truck)

  /* ── 🔴 THE CHECKOUT RULES (Phase 3 screens) — ONE KEY, AND ONLY WHEN THE PAGE WOULD SHOW SOMETHING ────
   * Tax added at checkout, tips on, or a service fee on card orders. A UK truck has none of the three, so
   * `checkout` is absent and this response is byte-identical to before. The page uses these to DISPLAY
   * amounts; the submit route re-prices on its own rules and takes only the tip choice from the browser. */
  const checkout = checkoutRulesFrom(await loadChargeRules(truck))

  // delivery-1: is delivery offered at truck level (switched on, the plan has it, the country offers it, an area set, card payments
  // ready)? Absent when not — so a truck without delivery gets a byte-identical response. The event's own switch, its postcode and a
  // private event are checked by /api/delivery/check for the chosen event; /api/orders/submit re-checks everything.
  let deliveryHint: { mins: number } | null = null
  // delivery-4: or the test truck on a non-production server, paid at the truck (lib/delivery/test-pay-at-truck.ts — testing only).
  if (truck.delivery_on === true && (cardPaymentsReady || deliveryPayAtTruckForTesting(truck.id))) {
    const gate = await deliveryGate(supabase, truck, planCatalog, { id: '', postcode: 'x' }, { cardReady: cardPaymentsReady })
    if (gate.online) deliveryHint = { mins: gate.settings.mins }
  }

  return NextResponse.json({
    truck: {
      id: truck.id,
      name: truck.name,
      money,
      // 🔴 The truck's time settings — its zone and how its times and dates look (Phase 2B).
      time: truckTime,
      // 🔴 The phone box's country, name and example — { phoneCountry, short_name, phone_example } only,
      // never the settings row (Phase 2C). Loud like `money`: a truck with no country does not get here.
      phone: await phoneCopyForTruck(truck),
      logo,
      mode: truck.mode,
      venue_name: truck.venue_name,
      time_selection_enabled: truck.time_selection_enabled ?? false,
      // 🔴 THE CUSTOMER INTERVAL, for the page's fallback picker — the ONLY client-side grid left, and it
      // must build from the same rule the server does (clockGridMinutes). Normalised into the vocabulary
      // so a null column reads 5 here exactly as it does in /api/slots.
      paused: isPaused,
      pauseReason: pauseReason,
      extra_wait_mins: (() => {
        // EVENT-scoped extra-wait (was truck.extra_wait_*).
        const mins = eventExtraWaitMins
        const startedAt = eventExtraWaitStartedAt
        if (!mins || !startedAt) return 0
        const elapsed = (Date.now() - new Date(startedAt).getTime()) / 60000
        return Math.max(0, Math.ceil(mins - elapsed))
      })(),
      plan: String(truck.plan ?? ''),
      /** Whether advance pre-ordering is on for this truck — its override, else its effective plan's switch. */
      preordering_on: preorderFeatureOn,
      /** Whether customers may choose Pay at Hatch — the plan's flag and switch, and the truck's override. */
      pay_at_hatch_on: payAtHatchOffered,
      allergen_info_url: truck.allergen_info_url ?? null,
      allergen_info_text: truck.allergen_info_text ?? null,
      // Allergen display mode (Slice 4): 'per_dish' | 'card' | 'both' | null. null = unset/legacy →
      // the customer page treats it as 'both' (show whatever exists) for backward compatibility.
      allergen_display_mode: allergenDisplayMode,   // allergen-card-country: 'card' read as 'per_dish' where the country does not allow it
      // allergen-kitchen-1: "Allergens handled in this kitchen" — the truck's CONFIRMED active dishes ∪ its available extras ∪ the
      // allergens it added (lib/allergen-kitchen.ts, the one definition). Labels of the country's list only, nothing else. Per-dish
      // mode only (card mode: [] — the card is the display there).
      kitchen_allergens: allergenDisplayMode === 'card' ? [] : kitchenAllergens({
        dishes: (items || []) as KitchenDish[], options: (modifierOptions || []) as KitchenOption[],
        extra: (truck as { allergen_kitchen_extra?: unknown }).allergen_kitchen_extra as unknown[] | null, allergenSet: kitchenSet,
      }).all,
      preorder_open_rule: ((truck as any).preorder_open_rule ?? null) as string | null,   // V8.3 calendar "opens [date]"
      ordering_available: orderingAvailable,
      /** 🔴 Whether to OFFER a card option. `false` for every truck whose operator has not completed
       *  Stripe onboarding — which is all of them until one does — and the customer simply sees
       *  Pay-at-Hatch, exactly as before. Never a card option that then fails. */
      card_payments_ready: cardPaymentsReady,
      // loyalty-3: present (true) only when the truck is on a plan with loyalty AND loyalty is on — checkout's email hint then reads
      // "for your confirmation and loyalty card". Absent otherwise, so every other answer is unchanged.
      ...(loyaltyOn ? { loyalty_on: true } : {}),
      // Truck-level allergen-verification flag: false when ANY live menu item is unverified
      // (allergens_verified === false). Drives the customer "allergen info not verified — ask staff"
      // safety notice. true when every item is verified/legacy (no false) → no notice (e.g. Gusto).
      // CARD mode with a saved card → the card supplies the allergen info → treat as verified (display-
      // mode-aware, mirrors the per-dish gate above :438). Else the per-dish computation. No live consumer
      // today (the customer "ask staff" banner was removed); gated for consistency so a future re-consumer
      // isn't misled in card mode.
      allergensVerified: (allergenDisplayMode === 'card' && !!(truck.allergen_info_url || truck.allergen_info_text))
        ? true
        : !(items || []).some((i: any) => i.allergens_verified === false),
      ...(checkout ? { checkout } : {}),
      ...(deliveryHint ? { delivery: deliveryHint } : {}),
    },
    menu,
  })
}