// app/api/slots/[truckId]/route.ts
// Returns available collection slots for a truck on a given date
// Accounts for: slot capacity, past times, AND prep time based on queue

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getCatConfig, calcMinReadyMins, type CatConfig } from '@/lib/prep-utils'
import { getProductionSlotUnits, readCookingReservations } from '@/lib/slot-bookings'
import { buildSlotAvailability } from '@/lib/slot-availability'
import { generateCollectionTimes } from '@/lib/slot-generation'
import { getNowMinsInTz, getLocalDateInTz } from '@/lib/time-utils'
import { engineClock, nowOnEvent } from '@/lib/event-window'
import { truckTimeZone } from '@/lib/truck-time'
import { normaliseInterval, resolveIntervalsFor } from '@/lib/slot-interval'
import { resolveCategoriesForVan } from '@/lib/van-category-settings'
import { resolveBatchReservations } from '@/lib/features'
import { DEFAULT_CATEGORY_KEY } from '@/lib/category-key'
import { customerErrorBody } from '@/lib/i18n/customer-errors'
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'
import { eventWindowCounts } from '@/lib/delivery/server'
import { deliverySettingsOf, lastReadyMins } from '@/lib/delivery/rules'
import { eventEndMins as eventEndOnClock } from '@/lib/event-window'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export const revalidate = 0

/** Normalise dd/mm/yyyy or yyyy-mm-dd to yyyy-mm-dd for Supabase. */
function normalizeEventDate(raw: string, todayInTruckTz: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw
  const m = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
  if (m) {
    const [, d, mo, y] = m
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`
  }
  return todayInTruckTz
}

interface TruckRow {
  id: string
  extra_wait_mins: number
  extra_wait_started_at: string | null
  collection_interval_mins: number | null
  slot_duration_mins: number | null
  timezone: string | null
  country: string | null
}

// ── 🔴 WHO IS ASKING: OPERATOR OR CUSTOMER? ──────────────────────────────────────────────────────────
// The Add Order panel sends the DASHBOARD TOKEN it already holds (`?token=`, the same way it calls
// /api/events/manage). It is verified here against `trucks.dashboard_token` FOR THIS TRUCK — the identical
// check /api/dashboard performs — so "operator" is decided by authentication the server already trusts,
// never by a client-supplied flag. A missing, wrong, or other-truck token is simply a customer request:
// the customer grid, never an error, so a stale operator link can only ever see what a customer sees.
async function isOperatorOf(truckId: string, token: string | null): Promise<boolean> {
  if (!token) return false
  const { data } = await supabase.from('trucks').select('id').eq('dashboard_token', token).maybeSingle()
  return !!data && (data as { id: string }).id === truckId
}

async function resolveTruck(truckIdOrSlug: string): Promise<TruckRow | null> {
  // 🔴 THIS SELECT IS UNCHANGED, AND THAT IS THE POINT. Both interval settings now live on truck_vans
  // and are read by readVanIntervals — a SEPARATE, capability-probed select. This route serves every
  // customer order page; if it named a column the (hand-applied) migration has not created yet, every
  // customer would get a 42703 instead of a menu.
  // ⚠️ `trucks.collection_interval_mins` IS STILL READ HERE and is still needed: it is the customer
  // interval for an event whose van cannot be resolved, and it carries the legacy
  // "interval 0 ⇒ fall back to the collection_times table" contract. It is simply no longer editable.
  // P3: plan + feature_overrides are EXISTING columns (named here for the batch-reservations switch).
  const cols = 'id, collection_interval_mins, slot_duration_mins, plan, feature_overrides, timezone, country' // extra-wait is now event-scoped
  const bySlug = await supabase.from('trucks').select(cols).eq('slug', truckIdOrSlug).single()
  if (bySlug.data) return bySlug.data as unknown as TruckRow
  const byId = await supabase.from('trucks').select(cols).eq('id', truckIdOrSlug).single()
  return (byId.data ?? null) as unknown as TruckRow | null
}

function effectiveExtraWaitMins(mins: number, startedAt: string | null): number {
  if (!mins || !startedAt) return 0
  const elapsed = (Date.now() - new Date(startedAt).getTime()) / 60000
  return Math.max(0, Math.ceil(mins - elapsed))
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ truckId: string }> }) {
  const { truckId: truckIdParam } = await params
  const paramStart = req.nextUrl.searchParams.get('start') || null
  const paramEnd   = req.nextUrl.searchParams.get('end')   || null
  const eventIdParam = req.nextUrl.searchParams.get('event_id')
  const tokenParam = req.nextUrl.searchParams.get('token') || null

  const truck = await resolveTruck(truckIdParam)
  if (!truck) {
    // A refusal carries a code and its values (Language Phase 1a); en-GB, as no truck is known.
    return NextResponse.json(customerErrorBody(DEFAULT_LOCALE, 'truck_not_found'), { status: 404 })
  }
  const truckId = truck.id
  // 🔴 THE TRUCK'S CLOCK (Phase 2B): trucks.timezone, else its country's default — was a fixed London for
  // "now" and the UTC date for a request that names no date (yesterday, 00:00–01:00 BST).
  const eventTz = await truckTimeZone(truck)
  const rawDate = req.nextUrl.searchParams.get('date') || getLocalDateInTz(eventTz)
  const date = normalizeEventDate(rawDate, getLocalDateInTz(eventTz))

  // Resolve THE event for this slot view (re-key fix): prefer the explicit event_id the
  // customer page passes (event.id). Fall back to the sole non-cancelled event on the
  // date — warning on an ambiguous date so a two-same-date-event truck doesn't project
  // the wrong event. The resolved id scopes the production-usage read below.
  type EventRow = { id: string; start_time: string | null; end_time: string | null; van_id: string | null; extra_wait_mins: number | null; extra_wait_started_at: string | null }
  let todayEvent: EventRow | null = null
  if (eventIdParam) {
    const { data } = await supabase
      .from('truck_events')
      .select('id, start_time, end_time, van_id, extra_wait_mins, extra_wait_started_at')
      .eq('truck_id', truckId)
      .eq('id', eventIdParam)
      .maybeSingle()
    todayEvent = (data as EventRow) ?? null
    if (!todayEvent) console.warn(`[slots] event_id ${eventIdParam} not found for truck ${truckId} — date fallback`)
  }
  if (!todayEvent) {
    const { data, count } = await supabase
      .from('truck_events')
      .select('id, start_time, end_time, van_id, extra_wait_mins, extra_wait_started_at', { count: 'exact' })
      .eq('truck_id', truckId)
      .eq('event_date', date)
      .neq('status', 'cancelled')
      .order('start_time', { ascending: true })
      .limit(1)
    todayEvent = (data?.[0] as EventRow) ?? null
    if (!eventIdParam && (count ?? 0) > 1) {
      console.warn(`[slots] ${count} events on ${date} for truck ${truckId} and no event_id — using earliest (${todayEvent?.id})`)
    }
  }
  // EVENT-scoped extra-wait (was truck.extra_wait_*).
  const extraWaitMins = effectiveExtraWaitMins(todayEvent?.extra_wait_mins ?? 0, todayEvent?.extra_wait_started_at ?? null)

  // Queue read for queueByCat: scope to the SAME resolved event as the units read
  // below (getProductionSlotUnits(todayEvent.id)), never the date's pooled orders.
  // The event_id eq also excludes null-event rows. No event resolved (param
  // start/end legacy path) → fall back to date scope, mirroring the units read ({}).
  let existingOrdersQuery = supabase
    .from('orders')
    .select('items')
    .eq('truck_id', truckId)
    .in('status', ['pending', 'confirmed', 'modified'])
  existingOrdersQuery = todayEvent?.id
    ? existingOrdersQuery.eq('event_id', todayEvent.id)
    : existingOrdersQuery.eq('event_date', date)

  // Fetch everything else in parallel
  const [
    { data: staticTimes },
    { data: existingOrders },
    { data: categories },
    { data: menuItems },
  ] = await Promise.all([
    supabase
      .from('collection_times')
      .select('collection_time, production_slot')
      .eq('truck_id', truckId)
      .order('collection_time', { ascending: true }),

    existingOrdersQuery,

    supabase
      .from('menu_categories')
      .select('id, name, prep_secs, batch_size, counts_toward_capacity')
      .eq('truck_id', truckId),

    supabase
      .from('menu_items_db')
      .select('name, category_id')
      .eq('truck_id', truckId),
  ])

  // Use dynamically generated times: prefer truck_events row, fall back to caller-supplied
  // start/end params (e.g. from Google Sheets), then static collection_times table
  // ── 🔴 TWO GRIDS, ONE ROUTE. Customer by default; the TRUCK grid only for an authenticated operator.
  // `intervalMins` keeps its legacy 0-means-"no grid" contract for the generator gate below; the
  // DISPLAY interval handed to the dot reader is always normalised into the vocabulary.
  // 🔴 THE INTERVALS COME FROM THE EVENT, THEN ITS VAN — the SAME van_id this route already resolves
  // kitchen_capacity and capacity_window_mins from below. One van, one resolution, four settings.
  // A tolerant probe, never a named column on the customer select: see readVanIntervals.
  const vanIntervals = await resolveIntervalsFor(supabase, todayEvent?.van_id ?? null, todayEvent?.id ?? null)
  const operator = await isOperatorOf(truckId, tokenParam)
  // 🔴 NO VAN ⇒ THE LEGACY CONTRACT, UNCHANGED. `intervalMins` keeps its 0-means-"no grid" meaning for
  // the generator gate below, and 0 can only come from trucks.collection_interval_mins — which is what
  // this route has always read, and which still falls through to the static collection_times table.
  // A van that DOES resolve always yields 5-30, so the gate always passes and the fallback is unreachable.
  const customerInterval = todayEvent?.van_id ? vanIntervals.customer : (truck.collection_interval_mins ?? 0)
  const intervalMins = operator ? vanIntervals.truck : customerInterval
  const displayIntervalMins = normaliseInterval(intervalMins)
  const slotDurationMins = truck.slot_duration_mins ?? intervalMins
  const eventStart = todayEvent?.start_time || paramStart
  const eventEnd   = todayEvent?.end_time   || paramEnd
  const GRACE_MINS = 30
  const rawTimes =
    eventStart && eventEnd && intervalMins > 0
      ? generateCollectionTimes(eventStart, eventEnd, intervalMins, slotDurationMins, GRACE_MINS)
      : (staticTimes ?? [])

  // WINDOW-KEY MAP: collection_time → production_slot from the static collection_times table — the
  // EXACT source the WRITE keys production_slot_usage by (slot-bookings.ts fetchCollectionTimeMap).
  // Pre-resolve the per-slot window key here (= timeMap[ct] || ct) so the day-load dots read the SAME
  // key the write stored under. Empty collection_times ⇒ empty map ⇒ key degenerates to ct (= write key).
  const timeMap: Record<string, string> = {}
  ;(staticTimes ?? []).forEach(r => { timeMap[r.collection_time] = r.production_slot })
  const times = rawTimes.map(t => ({
    ...t,
    production_window_key: timeMap[t.collection_time] || t.collection_time,
  }))

  // ── Build category config map (always needed for ASAP calculation) ────────
  /* 🔴 PER-VAN CATEGORY SETTINGS, FROM THE SAME `van_id` THIS ROUTE ALREADY RESOLVED. Prep, batch
   * and "counts toward capacity" are per-van (`van_category_settings`); the comment above
   * `resolveIntervalsFor` calls this "one van, one resolution, four settings" — it is now seven, from
   * the same single `todayEvent.van_id`.
   * ⚠️ NO VAN, NO ROWS, OR A FAILED READ ⇒ `categories` PASSES THROUGH UNTOUCHED, so the map built
   * below is byte-for-byte what it was before per-van settings existed. The `|| 1` batch default and
   * every other expression here are deliberately unchanged. */
  const vanCategories = await resolveCategoriesForVan(supabase, todayEvent?.van_id ?? null, categories)
  const catConfigs: Record<string, CatConfig> = {}
  ;(vanCategories.categories || []).forEach(c => {
    catConfigs[c.name.toLowerCase()] = {
      secs: c.prep_secs || 0,
      batch: c.batch_size || 1,
      countsToCapacity: !!c.counts_toward_capacity,
    }
  })

  // ── Build item → category name map ───────────────────────────────────────
  const itemCatMap: Record<string, string> = {}
  ;(menuItems || []).forEach(item => {
    const cat = categories?.find(c => c.id === item.category_id)
    if (cat) itemCatMap[item.name] = cat.name.toLowerCase()
  })

  // ── Count queue items by category from existing orders ───────────────────
  const queueByCat: Record<string, number> = {}
  ;(existingOrders || []).forEach(order => {
    const items = Array.isArray(order.items) ? order.items : []
    items.forEach((item: { name: string; quantity: number }) => {
      const cat = itemCatMap[item.name] || DEFAULT_CATEGORY_KEY
      queueByCat[cat] = (queueByCat[cat] || 0) + (item.quantity || 1)
    })
  })

  if (!times || times.length === 0) {
    return NextResponse.json({ slots: [], catConfigs, queueByCat })
  }

  // ── Calculate minimum ready time ─────────────────────────────────────────
  // The TRUCK's zone (resolved above). now/today run in it, NOT the server's (UTC on Vercel) — otherwise
  // in BST the server is an hour behind and wrongly marks a just-passed slot as still available. The client
  // reads `tz` from the response and derives `isSlotPast` live in the same tz, so server + clients agree.
  const today = getLocalDateInTz(eventTz)
  const nowMins = getNowMinsInTz(eventTz)

  // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT (lib/event-window.ts): the engine reads slot strings as minute of day, so its
  // times, occupancy keys and reservations go in on the ENGINE CLOCK ("00:15" → "24:15", after "23:55"), its end reads
  // 24:30, and "now" is read on the event's own timeline (`eventNow`, also its date and the next). What comes out goes
  // back to canonical "HH:MM" before it is returned. For every other event `ec` is the identity and `eventNow` unused.
  const ec = engineClock(eventStart, eventEnd)
  const eventNow = ec.overnight ? nowOnEvent(date, eventTz) : undefined
  // Customers cannot book slots before the event start time
  const toMins = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
  const eventStartMins = eventStart ? toMins(eventStart) : 0
  const eventEndMins = eventEnd ? toMins(ec.to(eventEnd)) : undefined
  // Slot TIME floor — capacity is now per-window via fitOrderBackward (backward model), NOT a
  // front-of-queue cumulative push. So the floor is purely:
  //   - never before event start (eventStartMins), and
  //   - today only: not before now + minimal prep + operator extra-wait (the "don't offer a
  //     past/too-soon-TODAY slot" guard that fitOrderBackward has no "now" awareness for).
  // The old `eventStartMins + queuePushMins` term added the existing queue's cumulative
  // pre-prep push (a retired-(b) artifact): under the backward model the queue's load lives in
  // its own cooking windows, so a new order at event start fits — the push double-counted the
  // queue and wrongly floored future events past their opening (e.g. 17:00 → 17:10). Removed.
  //
  // NOW-FLOOR (today): the SAME serial-queue push had survived here as calcMinReadyMins(queueByCat)
  // — it serially cleared the WHOLE existing queue from now (ceil(qty/batch)×prep), ignoring WHEN
  // those items are scheduled to cook. A 5-pizza order booked at 14:30 cooks 14:20–14:30 (oven idle
  // at 14:15), yet it floored a new order to 14:25 as if all 5 were cooking now. The existing queue's
  // per-window occupancy is ALREADY enforced downstream by fitOrderBackward (each window's existing
  // load + the order ≤ batch), so this floor must NOT scale with the queue. It carries ONLY the
  // physical "you can't collect before one cook cycle from now": feed calcMinReadyMins a synthetic
  // ONE-BATCH-per-cooking-category queue → it returns max over categories of a single batch's prep
  // (the slowest cooking category's one cycle), keeping its built-in 2-min floor. Queue-SIZE no longer
  // pushes the floor; a genuinely-busy current window is still blocked by fitOrderBackward, not here.
  const oneBatchByCat: Record<string, number> = {}
  for (const [cat, cfg] of Object.entries(catConfigs)) {
    if (cfg.secs > 0) oneBatchByCat[cat] = Math.max(1, cfg.batch)
  }
  // An overnight event: now + prep on its timeline, on its date or the next (lib/event-window.ts); below its start before.
  const earliestCollectionMins = Math.max(
    eventStartMins,
    eventNow !== undefined
      ? eventNow + calcMinReadyMins(oneBatchByCat, catConfigs) + extraWaitMins
      : date === today ? nowMins + calcMinReadyMins(oneBatchByCat, catConfigs) + extraWaitMins : 0,
  )

  // ── Live category-aware capacity inputs ───────────────────────────────────
  // kitchen_capacity comes from the event's van (truck_vans), computed live — the
  // slot_capacity batch cache is no longer consulted for the decision.
  let kitchenCapacity: number | null = null
  let capacityWindowMins = 5
  if (todayEvent?.van_id) {
    const { data: van } = await supabase
      .from('truck_vans')
      .select('kitchen_capacity, capacity_window_mins')
      .eq('id', todayEvent.van_id)
      .single()
    kitchenCapacity = van?.kitchen_capacity ?? null
    capacityWindowMins = van?.capacity_window_mins ?? 5
  }
  // Event-scoped usage (re-key fix): only the resolved event's load, never pooled with
  // other same-date events. No event resolved → empty (slots still generated from times).
  const productionSlotUnits = todayEvent?.id
    ? await getProductionSlotUnits(supabase, truckId, todayEvent.id)
    : {}
  // P1: the counting orders' cooking reservations (probed; [] on any failure ⇒ today's projection).
  const reservations = todayEvent?.id ? await readCookingReservations(supabase, truckId, todayEvent.id) : []
  // P3: the per-truck switch, resolved from the truck row this route already read.
  const batchReservations = resolveBatchReservations(truck as { plan?: string | null; feature_overrides?: Record<string, unknown> | null })

  const engineSlots = buildSlotAvailability({
    // On the engine clock for an overnight event (see `ec`); exactly the canonical inputs for any other.
    times: ec.overnight ? times.map(t => ({ ...t, collection_time: ec.to(t.collection_time), production_slot: ec.to(t.production_slot), production_window_key: ec.to(t.production_window_key) })) : times,
    productionSlotUnits: ec.keysTo(productionSlotUnits),
    catConfigs,
    kitchenCapacity,
    capacityWindowMins,
    displayIntervalMins,
    reservations: ec.overnight ? reservations.map(r => ({ ...r, slot: ec.to(r.slot) })) : reservations,
    batchReservations,
    date,
    nowMins,
    earliestCollectionMins,
    eventStartMins,
    eventEndMins,
    tz: eventTz,
    eventNowMins: eventNow,
  })
  // Back to canonical "HH:MM" (an overnight event's "24:15" → "00:15"), still in the event's chronological order.
  const slots = ec.overnight
    ? engineSlots.map(s => ({ ...s, collection_time: ec.from(s.collection_time), production_slot: ec.from(s.production_slot), production_window_key: ec.from(s.production_window_key) }))
    : engineSlots

  // delivery-1: THE HALF-HOUR COUNTS, so the order page and the phone panel grey a full half-hour and stop at end − delivery time.
  // A SEPARATE, tolerant select (the cols above stay as they are — a missing column there would cost every customer their menu).
  // Only for a truck with delivery on; the server re-checks every half-hour under the event lock anyway.
  let deliveryWindows: { counts: Record<string, number>; maxPer30: number | null; mins: number; lastReadyMins: number | null } | null = null
  if (todayEvent?.id) {
    const { data: dRow, error: dErr } = await supabase.from('trucks').select('delivery_on, delivery_mins, delivery_max_per_30').eq('id', truckId).maybeSingle()
    if (!dErr && dRow && (dRow as { delivery_on?: boolean }).delivery_on === true) {
      const ds = deliverySettingsOf(dRow as Parameters<typeof deliverySettingsOf>[0])
      deliveryWindows = {
        counts: await eventWindowCounts(supabase, todayEvent.id),
        maxPer30: ds.maxPer30,
        mins: ds.mins,
        lastReadyMins: lastReadyMins(eventEndOnClock(todayEvent.start_time, todayEvent.end_time), ds.mins),
      }
    }
  }

  // Engine inputs so the operator panel can recompute basket-inclusive tones with
  // the SAME buildSlotAvailability (one engine — dot, modal, autoConfirm agree).
  return NextResponse.json({
    slots,
    ...(deliveryWindows ? { deliveryWindows } : {}),
    queueByCat,
    catConfigs,
    tz: eventTz, // event timezone — client derives isSlotPast/ASAP live in this tz
    queryDate: date, // the event date these slots belong to (for isSlotPast future/prior-day guard)
    capacityInputs: {
      // 🔴 The interval THIS grid was built on, so the client's own dot reads cover the same windows.
      intervalMins: displayIntervalMins,
      productionSlotUnits,
      // P1: so the customer page and the panel project with the SAME reservations the server used.
      reservations,
      batchReservations,
      kitchenCapacity,
      capacityWindowMins,
      eventStartMins,
      // 🔴 An overnight event (lib/event-window.ts): these three minute values are on the EVENT TIMELINE (its end 24:30,
      // "now" 24:15 after midnight), the axis an engine-clock re-run needs; productionSlotUnits/reservations stay
      // canonical, as stored — a client re-running the engine maps them with engineClock(start, end) itself.
      eventEndMins: eventEndMins ?? null,
      earliestCollectionMins,
      date,
      nowMins: eventNow ?? nowMins,
      // real production-window interval (slot config, never hardcoded) for the
      // oven-occupancy projection's rate scaling.
      windowSecs: (slotDurationMins > 0 ? slotDurationMins : intervalMins > 0 ? intervalMins : 5) * 60,
    },
  })
}