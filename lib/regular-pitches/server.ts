// lib/regular-pitches/server.ts — repeat-events (22 December 2026, docs/repeat-events-build-report.md). REGULAR PITCHES ON THE SERVER.
// The spec: ~/Downloads/repeat-events-spec.md; the review and its approved defaults: docs/repeat-events-report.md §3.
//
// 🔴 EACH DATE IS AN ORDINARY truck_events ROW (spec principle 1), made by the SAME insert as Add event (lib/events/create-event.ts
// insertTruckEvent → seedEventDeals → refreshEventCapacity), status 'confirmed', source 'pitch', linked by regular_pitch_id. Orders,
// the dashboard, capacity, the order page, the schedule page, the map, posts, deals and reports read it as they read any event.
// 🔴 ONCE MADE, THE DATE IS THE RECORD (principle 2). The pitch only supplies defaults for FUTURE dates.
// 🔴 EXISTING ORDERS ALWAYS WIN (principle 3): nothing here changes or removes a date with orders, today's date, or an open one.
// 🔴 PAST DATES ARE NEVER MADE, CHANGED OR REMOVED (principle 4): every write is to dates after the truck's today (its own zone).
// 🔴 EVERY PLAN (principle 5): no feature gate here. A pitch's DEFAULT event type still needs the plan's event types (the route checks).
//
// Writes only: public.regular_pitches, and the pitch's own future truck_events rows (+ their event_deals / stock rows when one is
// removed). Never another event, never an order.
import type { SupabaseClient } from '@supabase/supabase-js'
import { insertTruckEvent, seedEventDeals, refreshEventCapacity, resolveEventPlaceId } from '@/lib/events/create-event'
import { pitchDates, isPitchDate, addDays, isYmd, TOP_UP_DAYS, type PitchRule } from '@/lib/regular-pitches/dates'
import { findVanClashes, type ClashCheck } from '@/lib/event-clash-server'
import type { ClashEvent } from '@/lib/event-clash'

export interface PitchRow extends PitchRule {
  id: string
  truck_id: string
  van_id: string | null
  truck_place_id: string | null
  venue_name: string
  town: string | null
  postcode: string | null
  address: string | null
  region: string | null
  suburb: string | null
  latitude: number | null
  longitude: number | null
  start_time: string
  end_time: string
  generated_until: string | null
  event_type_id: string | null
  deal_bundle_ids: string[] | null
  collection_interval_mins: number | null
  delivery_off: boolean
  notes: string | null
  created_at?: string
  updated_at?: string
}

/** The truck fields this module reads. */
export interface PitchTruck { id: string; default_auto_open?: boolean | null; default_auto_close?: boolean | null }

export const PITCH_COLUMNS = 'id, truck_id, van_id, truck_place_id, venue_name, town, postcode, address, region, suburb, latitude, longitude, start_time, end_time, first_date, repeat_kind, interval_weeks, days, monthly_nth, monthly_weekday, end_date, skip_dates, generated_until, event_type_id, deal_bundle_ids, collection_interval_mins, delivery_off, notes, created_at, updated_at'
const INTERVALS = [5, 10, 15, 20, 30, 45, 60]
const hhmm = (t: unknown): string | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? '').trim())
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null
  return `${m[1].padStart(2, '0')}:${m[2]}`
}
const text = (v: unknown, max: number): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : (typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null))
const uuidish = (v: unknown): string | null => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null)

export type PitchRefusal = { code: 'pitch_invalid' | 'pitch_no_dates' | 'pitch_past_date' | 'pitch_not_found' | 'pitch_date_not_skipped' | 'pitch_date_past' | 'pitch_date_after_end' | 'van_clash'; params?: Record<string, string | number>; clash?: ClashCheck }

/** The fields a pitch is saved with, checked. `null` = not a pitch the rules allow. */
export interface PitchInput {
  van_id: string | null
  truck_place_id: string | null
  venue_name: string
  town: string | null
  postcode: string | null
  address: string | null
  region: string | null
  suburb: string | null
  latitude: number | null
  longitude: number | null
  start_time: string
  end_time: string
  first_date: string
  repeat_kind: 'weekly' | 'monthly'
  interval_weeks: number
  days: number[]
  monthly_nth: number | null
  monthly_weekday: number | null
  end_date: string | null
  skip_dates: string[]
  event_type_id: string | null
  deal_bundle_ids: string[] | null
  collection_interval_mins: number | null
  delivery_off: boolean
  notes: string | null
}

/** Read a pitch from a request body. Returns null when a required part is missing or out of range. */
export function pitchInputOf(b: Record<string, unknown>): PitchInput | null {
  const venue_name = text(b.venue_name, 200)
  const start_time = hhmm(b.start_time), end_time = hhmm(b.end_time)
  const first_date = isYmd(b.first_date) ? b.first_date : null
  const repeat_kind = b.repeat_kind === 'monthly' ? 'monthly' : b.repeat_kind === 'weekly' ? 'weekly' : null
  if (!venue_name || !start_time || !end_time || start_time === end_time || !first_date || !repeat_kind) return null
  const end_date = b.end_date == null || b.end_date === '' ? null : (isYmd(b.end_date) ? b.end_date : undefined)
  if (end_date === undefined || (end_date && end_date < first_date)) return null
  const interval_weeks = repeat_kind === 'weekly' ? Math.round(num(b.interval_weeks) ?? 1) : 1
  if (interval_weeks < 1 || interval_weeks > 4) return null
  const days = repeat_kind === 'weekly'
    ? [...new Set((Array.isArray(b.days) ? b.days : []).map(Number).filter(d => Number.isInteger(d) && d >= 1 && d <= 7))].sort()
    : []
  if (repeat_kind === 'weekly' && !days.length) return null
  const monthly_nth = repeat_kind === 'monthly' ? num(b.monthly_nth) : null
  const monthly_weekday = repeat_kind === 'monthly' ? num(b.monthly_weekday) : null
  if (repeat_kind === 'monthly' && (![1, 2, 3, 4, -1].includes(monthly_nth as number) || !Number.isInteger(monthly_weekday) || (monthly_weekday as number) < 1 || (monthly_weekday as number) > 7)) return null
  const skip_dates = [...new Set((Array.isArray(b.skip_dates) ? b.skip_dates : []).filter(isYmd))].sort() as string[]
  const ci = num(b.collection_interval_mins)
  if (ci != null && !INTERVALS.includes(ci)) return null
  const deals = b.deal_bundle_ids == null ? null : (Array.isArray(b.deal_bundle_ids) ? [...new Set(b.deal_bundle_ids.map(uuidish).filter(Boolean) as string[])] : null)
  return {
    van_id: uuidish(b.van_id), truck_place_id: uuidish(b.truck_place_id),
    venue_name, town: text(b.town, 120), postcode: text(b.postcode, 20), address: text(b.address, 300),
    region: text(b.region, 60), suburb: text(b.suburb, 120), latitude: num(b.latitude), longitude: num(b.longitude),
    start_time, end_time, first_date, repeat_kind, interval_weeks, days,
    monthly_nth: monthly_nth as number | null, monthly_weekday: monthly_weekday as number | null,
    end_date, skip_dates,
    event_type_id: uuidish(b.event_type_id), deal_bundle_ids: deals, collection_interval_mins: ci,
    delivery_off: b.delivery_off === true, notes: text(b.notes, 2000),
  }
}

/** Where a new pitch makes dates now: up to its end date, or 12 weeks ahead when it has none. */
export const horizonOf = (rule: Pick<PitchRule, 'end_date'>, today: string): string => rule.end_date ?? addDays(today, TOP_UP_DAYS)

const candidateOf = (p: Pick<PitchInput, 'start_time' | 'end_time' | 'van_id'>, date: string, id?: string): ClashEvent =>
  ({ id: id ?? null, event_date: date, start_time: p.start_time, end_time: p.end_time, van_id: p.van_id, status: 'confirmed' })

/** The van a pitch's dates are for: the chosen one, else the truck's only active van (as Add event does), else none. */
async function vanFor(db: SupabaseClient, truckId: string, asked: string | null): Promise<string | null> {
  const { data } = await db.from('truck_vans').select('id, active').eq('truck_id', truckId)
  const vans = (data ?? []) as { id: string; active: boolean | null }[]
  if (asked && vans.some(v => v.id === asked)) return asked
  const active = vans.filter(v => v.active !== false)
  return active.length === 1 ? active[0].id : null
}

/**
 * Make one date of a pitch, the way Add event makes an event — then the pitch's defaults on top.
 * Returns the new event id, or null when the date already exists for this pitch (the unique key) or the insert failed (logged).
 */
export async function createPitchDate(db: SupabaseClient, truck: PitchTruck, pitch: PitchRow, date: string): Promise<string | null> {
  const { data, error } = await insertTruckEvent(db, truck.id, {
    venue_name: pitch.venue_name, town: pitch.town, postcode: pitch.postcode, address: pitch.address,
    event_date: date, start_time: pitch.start_time, end_time: pitch.end_time, notes: pitch.notes,
    latitude: pitch.latitude, longitude: pitch.longitude,
    van_id: pitch.van_id, picked_place_id: pitch.truck_place_id, event_type_id: pitch.event_type_id,
    status: 'confirmed', source: 'pitch', auto_open: truck.default_auto_open ?? true, auto_close: truck.default_auto_close ?? true,
    regular_pitch_id: pitch.id,
  })
  if (error || !data) {
    if (error?.code !== '23505') console.error(`[regular-pitches] ${pitch.id} ${date}: date not made — ${error?.message ?? 'no row'}`)
    return null
  }
  const id = String(data.id)
  await seedEventDeals(db, truck.id, id)
  if (pitch.deal_bundle_ids) {
    const on = new Set(pitch.deal_bundle_ids)
    const { data: rows } = await db.from('event_deals').select('bundle_id, active').eq('event_id', id)
    for (const r of (rows ?? []) as { bundle_id: string; active: boolean }[]) {
      const want = on.has(r.bundle_id)
      if (r.active !== want) await db.from('event_deals').update({ active: want }).eq('event_id', id).eq('bundle_id', r.bundle_id)
    }
  }
  const extra: Record<string, unknown> = {}
  if (pitch.delivery_off) extra.delivery_off = true
  if (pitch.collection_interval_mins) extra.collection_interval_mins_override = pitch.collection_interval_mins
  if (pitch.region) extra.region = pitch.region
  if (pitch.suburb) extra.suburb = pitch.suburb
  if (Object.keys(extra).length) {
    const { error: xErr } = await db.from('truck_events').update(extra).eq('id', id).eq('truck_id', truck.id)
    if (xErr) console.warn(`[regular-pitches] ${id}: defaults not all saved — ${xErr.message}`)
  }
  await refreshEventCapacity(db, truck.id, data as { van_id?: unknown }, date, pitch.start_time, pitch.end_time)
  return id
}

/** Make the dates in `dates` (already free of skips); clashing ones are passed in `skip` and left out. Returns how many were made. */
async function makeDates(db: SupabaseClient, truck: PitchTruck, pitch: PitchRow, dates: readonly string[]): Promise<number> {
  let made = 0
  for (const d of dates) if (await createPitchDate(db, truck, pitch, d)) made++
  return made
}

/**
 * Add a regular pitch and make its dates (spec "Generating dates"): every date up to the end date at once, or 12 weeks ahead with no
 * end date. Refused when a date is in the past, when there are no dates, or when ANY date clashes with the same van (the refusal names
 * the first and carries every clashing date, so the screen can offer to skip them).
 */
export async function createPitch(db: SupabaseClient, truck: PitchTruck, input: PitchInput, today: string): Promise<{ ok: true; pitch: PitchRow; made: number } | { ok: false; refusal: PitchRefusal }> {
  if (input.first_date < today) return { ok: false, refusal: { code: 'pitch_past_date' } }
  const van_id = await vanFor(db, truck.id, input.van_id)
  // The place once, for the pitch (Add event's rule: the picked place, else the place the typed name belongs to, created if new).
  const truck_place_id = await resolveEventPlaceId(db, truck.id, input.truck_place_id, input.venue_name, input.town)
  const withVan = { ...input, van_id, truck_place_id }
  const dates = pitchDates(withVan, today, horizonOf(withVan, today))
  if (!dates.length) return { ok: false, refusal: { code: 'pitch_no_dates' } }
  const clash = await findVanClashes(db, truck.id, dates.map(d => candidateOf(withVan, d)))
  if (clash.hits.length) return { ok: false, refusal: { code: 'van_clash', clash } }
  const { data, error } = await db.from('regular_pitches').insert({
    truck_id: truck.id, ...withVan, generated_until: horizonOf(withVan, today),
  }).select(PITCH_COLUMNS).single()
  if (error || !data) throw new Error(`regular pitch not saved: ${error?.message ?? 'no row'}`)
  const pitch = data as unknown as PitchRow
  const made = await makeDates(db, truck, pitch, dates)
  return { ok: true, pitch, made }
}

/**
 * The light scheduled top-up (spec): a pitch with no end date keeps dates made 12 weeks ahead. From the day after the last one made (or
 * today, whichever is later — never backfilling) to today + 84. A date that would clash with the same van is left out. The caller has
 * already checked the truck can trade.
 */
export async function topUpPitch(db: SupabaseClient, truck: PitchTruck, pitch: PitchRow, today: string): Promise<number> {
  if (pitch.end_date) return 0
  const to = addDays(today, TOP_UP_DAYS)
  const from = [today, pitch.generated_until ? addDays(pitch.generated_until, 1) : pitch.first_date, pitch.first_date].sort().pop()!
  if (from > to) return 0
  const dates = pitchDates(pitch, from, to)
  let made = 0
  if (dates.length) {
    const clash = await findVanClashes(db, truck.id, dates.map(d => candidateOf(pitch, d)))
    const clashing = new Set(clash.hits.map(h => h.candidate.event_date))
    made = await makeDates(db, truck, pitch, dates.filter(d => !clashing.has(d)))
    if (clashing.size) console.log(`[regular-pitches] ${pitch.id}: ${clashing.size} date(s) left out — the van already has an event then`)
  }
  await db.from('regular_pitches').update({ generated_until: to, updated_at: new Date().toISOString() }).eq('id', pitch.id)
  return made
}

export interface PitchDateRow { id: string; event_date: string; start_time: string | null; end_time: string | null; status: string; changed_for_date: boolean; van_id: string | null; event_type_id: string | null; notes: string | null; delivery_off: boolean; collection_interval_mins_override: number | null; operator_collection_interval_mins_override: number | null }

/** A pitch's dates after `afterDate` (not cancelled), with each one's order counts (live = not cancelled; any = every status). */
export async function futureDatesOf(db: SupabaseClient, truckId: string, pitchId: string, afterDate: string): Promise<{ dates: PitchDateRow[]; live: Record<string, number>; any: Record<string, number> }> {
  const { data, error } = await db.from('truck_events')
    .select('id, event_date, start_time, end_time, status, changed_for_date, van_id, event_type_id, notes, delivery_off, collection_interval_mins_override, operator_collection_interval_mins_override')
    .eq('truck_id', truckId).eq('regular_pitch_id', pitchId).neq('status', 'cancelled').gt('event_date', afterDate)
    .order('event_date', { ascending: true })
  if (error) throw new Error(`pitch dates: ${error.message}`)
  const dates = (data ?? []) as PitchDateRow[]
  const live: Record<string, number> = {}, any: Record<string, number> = {}
  const ids = dates.map(d => d.id)
  for (let i = 0; i < ids.length; i += 200) {
    const { data: orders, error: oErr } = await db.from('orders').select('event_id, status').eq('truck_id', truckId).in('event_id', ids.slice(i, i + 200))
    if (oErr) throw new Error(`pitch orders: ${oErr.message}`)
    for (const o of (orders ?? []) as { event_id: string; status: string }[]) {
      any[o.event_id] = (any[o.event_id] ?? 0) + 1
      if (o.status !== 'cancelled') live[o.event_id] = (live[o.event_id] ?? 0) + 1
    }
  }
  return { dates, live, any }
}

/** What a future-date change did — the notice after saving (spec screen 4). */
export interface FutureChangeResult {
  updated: number
  withOrders: { id: string; date: string; orders: number }[]
  keptOwn: number
}

/** The fields a future-date change may set (all optional; absent = unchanged). */
export interface PitchPatch {
  start_time?: string
  end_time?: string
  van_id?: string | null
  /** The place: venue fields + the place link, always together. */
  place?: Pick<PitchInput, 'truck_place_id' | 'venue_name' | 'town' | 'postcode' | 'address' | 'region' | 'suburb' | 'latitude' | 'longitude'>
  event_type_id?: string | null
  deal_bundle_ids?: string[] | null
  collection_interval_mins?: number | null
  delivery_off?: boolean
  notes?: string | null
}

/**
 * "This date and future dates" / "Edit future dates" (spec "Editing"). Changes the pitch's own values, then every future date after
 * `afterDate` (never before the truck's tomorrow) EXCEPT dates with orders, open dates and dates changed on their own.
 *   • times, van, place: set on every such date — after the clash check, which refuses the whole change when any of them would clash.
 *   • the defaults (type, deals, spacing, delivery, notes): set only on dates still showing the OLD default, so a date someone changed on
 *     the dashboard (its delivery, its spacing, its deals) keeps that — the approved default in docs/repeat-events-report.md §3.
 * `skipEventId` is the date being edited from Edit event ("This date and future dates"): it is saved by the edit itself.
 */
export async function applyFutureChange(db: SupabaseClient, truck: PitchTruck, pitch: PitchRow, patch: PitchPatch, afterDate: string, skipEventId: string | null = null): Promise<{ ok: true; result: FutureChangeResult; pitch: PitchRow } | { ok: false; refusal: PitchRefusal }> {
  const { dates, live } = await futureDatesOf(db, truck.id, pitch.id, afterDate)
  const others = dates.filter(d => d.id !== skipEventId)
  const withOrders = others.filter(d => (live[d.id] ?? 0) > 0)
  const keptOwn = others.filter(d => !(live[d.id] > 0) && d.changed_for_date)
  const open = new Set(others.filter(d => d.status !== 'confirmed').map(d => d.id))
  const eligible = others.filter(d => !(live[d.id] > 0) && !d.changed_for_date && !open.has(d.id))

  const start = patch.start_time ?? pitch.start_time, end = patch.end_time ?? pitch.end_time
  const van = patch.van_id !== undefined ? await vanFor(db, truck.id, patch.van_id) : pitch.van_id
  const movesTime = start !== pitch.start_time || end !== pitch.end_time || van !== pitch.van_id
  if (movesTime && eligible.length) {
    const clash = await findVanClashes(db, truck.id, eligible.map(d => candidateOf({ start_time: start, end_time: end, van_id: van }, d.event_date, d.id)), [...eligible.map(d => d.id), ...(skipEventId ? [skipEventId] : [])])
    if (clash.hits.length) return { ok: false, refusal: { code: 'van_clash', clash } }
  }

  const now = new Date().toISOString()
  const ids = eligible.map(d => d.id)
  // 1. The pitch's own values (future dates the top-up makes follow them).
  const pitchPatch: Record<string, unknown> = { updated_at: now }
  if (patch.start_time !== undefined) pitchPatch.start_time = start
  if (patch.end_time !== undefined) pitchPatch.end_time = end
  if (patch.van_id !== undefined) pitchPatch.van_id = van
  if (patch.place) Object.assign(pitchPatch, patch.place)
  if (patch.event_type_id !== undefined) pitchPatch.event_type_id = patch.event_type_id
  if (patch.deal_bundle_ids !== undefined) pitchPatch.deal_bundle_ids = patch.deal_bundle_ids
  if (patch.collection_interval_mins !== undefined) pitchPatch.collection_interval_mins = patch.collection_interval_mins
  if (patch.delivery_off !== undefined) pitchPatch.delivery_off = patch.delivery_off
  if (patch.notes !== undefined) pitchPatch.notes = patch.notes
  const { data: saved, error: pErr } = await db.from('regular_pitches').update(pitchPatch).eq('id', pitch.id).eq('truck_id', truck.id).select(PITCH_COLUMNS).single()
  if (pErr || !saved) throw new Error(`regular pitch not saved: ${pErr?.message ?? 'no row'}`)

  // 2. Times, van and place on every eligible date.
  const updated = new Set<string>()
  if (ids.length) {
    const always: Record<string, unknown> = {}
    if (start !== pitch.start_time) always.start_time = start
    if (end !== pitch.end_time) always.end_time = end
    if (van !== pitch.van_id) always.van_id = van
    if (patch.place) Object.assign(always, patch.place)
    if (Object.keys(always).length) {
      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await db.from('truck_events').update({ ...always, updated_at: now }).in('id', ids.slice(i, i + 200)).eq('truck_id', truck.id)
        if (error) throw new Error(`pitch dates not updated: ${error.message}`)
      }
      ids.forEach(id => updated.add(id))
    }
    // 3. The defaults, where a date still shows the old one.
    const byOld = async (col: string, oldVal: unknown, newVal: unknown, extra: Record<string, unknown> = {}) => {
      if (newVal === undefined || newVal === oldVal) return
      const match = eligible.filter(d => ((d as unknown as Record<string, unknown>)[col] ?? null) === (oldVal ?? null)
        && (col !== 'collection_interval_mins_override' || d.operator_collection_interval_mins_override == null)).map(d => d.id)
      for (let i = 0; i < match.length; i += 200) {
        const { error } = await db.from('truck_events').update({ [col]: newVal, ...extra, updated_at: now }).in('id', match.slice(i, i + 200)).eq('truck_id', truck.id)
        if (error) throw new Error(`pitch dates not updated (${col}): ${error.message}`)
      }
      match.forEach(id => updated.add(id))
    }
    await byOld('event_type_id', pitch.event_type_id, patch.event_type_id)
    await byOld('notes', pitch.notes, patch.notes)
    await byOld('delivery_off', pitch.delivery_off, patch.delivery_off)
    await byOld('collection_interval_mins_override', pitch.collection_interval_mins, patch.collection_interval_mins)
    if (patch.deal_bundle_ids !== undefined) {
      const { data: bundles } = await db.from('bundles_db').select('id, apply_to_new_events').eq('truck_id', truck.id)
      const defaultOn = new Map(((bundles ?? []) as { id: string; apply_to_new_events: boolean }[]).map(b => [b.id, b.apply_to_new_events]))
      const isOn = (list: string[] | null, id: string) => (list ? list.includes(id) : defaultOn.get(id) === true)
      for (const bundleId of defaultOn.keys()) {
        const was = isOn(pitch.deal_bundle_ids, bundleId), will = isOn(patch.deal_bundle_ids, bundleId)
        if (was === will) continue
        const { data: rows, error } = await db.from('event_deals').update({ active: will }).in('event_id', ids).eq('bundle_id', bundleId).eq('active', was).select('event_id')
        if (error) throw new Error(`pitch deals not updated: ${error.message}`)
        for (const r of (rows ?? []) as { event_id: string }[]) updated.add(r.event_id)
      }
    }
    if (movesTime) for (const d of eligible) await refreshEventCapacity(db, truck.id, { van_id: van }, d.event_date, start, end)
  }
  return {
    ok: true,
    pitch: saved as unknown as PitchRow,
    result: { updated: updated.size, withOrders: withOrders.map(d => ({ id: d.id, date: d.event_date, orders: live[d.id] })), keptOwn: keptOwn.length },
  }
}

/**
 * "Stop future dates" (spec screen 5): keep dates up to `lastKeep`; later dates without orders are removed and no new dates are made;
 * dates with orders stay and are listed. A date whose only orders were cancelled is cancelled rather than removed, so those orders keep
 * their event. `lastKeep` is never before the truck's today.
 */
export async function stopFutureDates(db: SupabaseClient, truck: PitchTruck, pitch: PitchRow, lastKeep: string, today: string): Promise<{ removed: number; kept: { id: string; date: string; orders: number }[] }> {
  const keep = lastKeep < today ? today : lastKeep
  const { dates, live, any } = await futureDatesOf(db, truck.id, pitch.id, keep)
  const kept = dates.filter(d => (live[d.id] ?? 0) > 0 || d.status !== 'confirmed')
  const cancelOnly = dates.filter(d => !kept.includes(d) && (any[d.id] ?? 0) > 0)
  const remove = dates.filter(d => !kept.includes(d) && !cancelOnly.includes(d)).map(d => d.id)
  const now = new Date().toISOString()
  // The pitch first: from here on nothing tops it up past `keep`.
  const { error: pErr } = await db.from('regular_pitches')
    .update({ end_date: keep < pitch.first_date ? pitch.first_date : keep, generated_until: keep, updated_at: now })
    .eq('id', pitch.id).eq('truck_id', truck.id)
  if (pErr) throw new Error(`regular pitch not stopped: ${pErr.message}`)
  for (let i = 0; i < remove.length; i += 200) {
    const part = remove.slice(i, i + 200)
    // Stock rows have no foreign key to the event (docs/repeat-events-report.md §1.3): removed with it, never orphaned.
    await db.from('event_item_stock').delete().in('event_id', part)
    await db.from('event_category_stock').delete().in('event_id', part)
    const { error } = await db.from('truck_events').delete().in('id', part).eq('truck_id', truck.id).eq('regular_pitch_id', pitch.id).gt('event_date', keep)
    if (error) throw new Error(`pitch dates not removed: ${error.message}`)
  }
  if (cancelOnly.length) await db.from('truck_events').update({ status: 'cancelled', updated_at: now }).in('id', cancelOnly.map(d => d.id)).eq('truck_id', truck.id)
  for (const d of dates.filter(x => !kept.includes(x))) if (d.event_date) await refreshEventCapacity(db, truck.id, null, d.event_date, null, null)
  return { removed: remove.length + cancelOnly.length, kept: kept.map(d => ({ id: d.id, date: d.event_date, orders: live[d.id] ?? 0 })) }
}

/** A cancelled pitch date becomes one of its skipped dates (so it is listed with "Add this date back", and the scraper leaves it alone). */
export async function markDateSkipped(db: SupabaseClient, truckId: string, pitchId: string, date: string): Promise<void> {
  const { data } = await db.from('regular_pitches').select('skip_dates').eq('id', pitchId).eq('truck_id', truckId).maybeSingle()
  if (!data) return
  const skip = new Set(((data as { skip_dates: string[] | null }).skip_dates ?? []))
  if (skip.has(date)) return
  skip.add(date)
  await db.from('regular_pitches').update({ skip_dates: [...skip].sort(), updated_at: new Date().toISOString() }).eq('id', pitchId).eq('truck_id', truckId)
}

/** "Add this date back": a skipped date (today or later, inside the pitch's dates) is made again with the pitch's settings, after the
 *  clash check. */
export async function addDateBack(db: SupabaseClient, truck: PitchTruck, pitch: PitchRow, date: string, today: string): Promise<{ ok: true; eventId: string | null } | { ok: false; refusal: PitchRefusal }> {
  if (!isYmd(date) || !(pitch.skip_dates ?? []).includes(date)) return { ok: false, refusal: { code: 'pitch_date_not_skipped' } }
  if (date < today) return { ok: false, refusal: { code: 'pitch_date_past' } }
  if (pitch.end_date && date > pitch.end_date) return { ok: false, refusal: { code: 'pitch_date_after_end' } }
  if (!isPitchDate(pitch, date)) return { ok: false, refusal: { code: 'pitch_date_not_skipped' } }
  const { data: existing } = await db.from('truck_events').select('id').eq('regular_pitch_id', pitch.id).eq('event_date', date).neq('status', 'cancelled').maybeSingle()
  if (!existing) {
    const clash = await findVanClashes(db, truck.id, [candidateOf(pitch, date)])
    if (clash.hits.length) return { ok: false, refusal: { code: 'van_clash', clash } }
  }
  const skip = (pitch.skip_dates ?? []).filter(d => d !== date)
  const { error } = await db.from('regular_pitches').update({ skip_dates: skip, updated_at: new Date().toISOString() }).eq('id', pitch.id).eq('truck_id', truck.id)
  if (error) throw new Error(`regular pitch not saved: ${error.message}`)
  if (existing) return { ok: true, eventId: (existing as { id: string }).id }
  // Only made now when it is inside the dates already made (a later date is made by the top-up as usual).
  if (!pitch.end_date && pitch.generated_until && date > pitch.generated_until) return { ok: true, eventId: null }
  return { ok: true, eventId: await createPitchDate(db, truck, { ...pitch, skip_dates: skip }, date) }
}

/** The truck's pitches with what the Regular pitches screen shows: the next real date, how many future dates, the skipped dates. */
export async function listPitches(db: SupabaseClient, truckId: string, today: string): Promise<(PitchRow & { next: { id: string; date: string; start_time: string | null; end_time: string | null } | null; upcoming: number; skipped: string[]; stopped: boolean; halted: boolean; ended_on: string | null })[]> {
  const { data, error } = await db.from('regular_pitches').select(PITCH_COLUMNS).eq('truck_id', truckId).order('created_at', { ascending: true })
  if (error) throw new Error(`regular pitches: ${error.message}`)
  const pitches = (data ?? []) as unknown as PitchRow[]
  if (!pitches.length) return []
  const { data: evs, error: eErr } = await db.from('truck_events').select('id, regular_pitch_id, event_date, start_time, end_time, status')
    .eq('truck_id', truckId).in('regular_pitch_id', pitches.map(p => p.id)).gte('event_date', today).in('status', ['confirmed', 'open'])
    .order('event_date', { ascending: true }).order('start_time', { ascending: true })
  if (eErr) throw new Error(`regular pitch dates: ${eErr.message}`)
  const rows = (evs ?? []) as { id: string; regular_pitch_id: string; event_date: string; start_time: string | null; end_time: string | null }[]
  const out = pitches.map(p => {
    const mine = rows.filter(r => r.regular_pitch_id === p.id)
    const n = mine[0]
    /* Ended: its last date has passed — or it was stopped before its last date (Stop future dates leaves generated_until at the last
     * date kept, earlier than end_date only when the pitch was stopped before its first date) and has no date left. A pitch whose dates
     * were each cancelled on its own is NOT ended: its skipped dates can still be added back. */
    const stoppedEarly = !!p.end_date && mine.length === 0 && !!p.generated_until && p.generated_until < p.end_date
    /* website-content-v3 (22 December 2026; Open items 112): HALTED — stopped, but a later date with orders was kept (Stop future dates keeps
     * a date that has orders, after the new end date; or, stopped before its first date, nothing is made after the stop day, which is then
     * before the first date). Its card says "Stopped" with "Next: <that date>" and has no Edit / Stop buttons: nothing is left for them to
     * change. It is not ended while that date is to come (it was "Ended" from the day after the stop day). */
    const halted = !!p.end_date && mine.length > 0 && (mine.every(r => r.event_date > p.end_date!) || (!!p.generated_until && p.generated_until < p.first_date))
    const stopped = !halted && ((!!p.end_date && p.end_date < today) || stoppedEarly)
    return {
      ...p,
      next: n ? { id: n.id, date: n.event_date, start_time: n.start_time, end_time: n.end_time } : null,
      upcoming: mine.length,
      skipped: stopped || halted ? [] : (p.skip_dates ?? []).filter(d => d >= today && (!p.end_date || d <= p.end_date)).sort(),
      stopped,
      halted,
      /** The day it ended, for "Ended …". */
      ended_on: stopped ? (stoppedEarly ? p.generated_until : p.end_date) : null,
    }
  })
  // Running pitches first, ended ones after (each group in the order they were made) — the screen folds the ended ones away.
  return [...out.filter(p => !p.stopped), ...out.filter(p => p.stopped)]
}

/** One of the truck's pitches, or null. */
export async function readPitch(db: SupabaseClient, truckId: string, pitchId: unknown): Promise<PitchRow | null> {
  const id = uuidish(pitchId)
  if (!id) return null
  const { data } = await db.from('regular_pitches').select(PITCH_COLUMNS).eq('id', id).eq('truck_id', truckId).maybeSingle()
  return (data as unknown as PitchRow | null) ?? null
}
