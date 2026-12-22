// lib/event-clash-server.ts — repeat-events (22 December 2026). THE SAME-VAN CLASH CHECK'S READS, and the sentence it refuses with.
// The rule is lib/event-clash.ts. Used by Manage's Add/Edit/Copy/import (app/api/manage `upsert_event`), approval
// (app/api/events/action `confirm`) and regular pitches (lib/regular-pitches/server.ts).
//
// The refusal (errorsManage.van_clash): "Van 1 already has an event on Tue 12 Jan from 17:00 to 20:30." — the van's own name, the date
// and times in the truck's style (formatYmd / formatTime, lib/time-utils.ts). With more than one clashing date (a regular pitch):
// van_clash_more, "… (and 3 more dates)".
import type { SupabaseClient } from '@supabase/supabase-js'
import { vanClashes, CLASHING_STATUSES, type ClashEvent } from '@/lib/event-clash'
import { addDays } from '@/lib/regular-pitches/dates'
import { formatYmd, formatTime, type TimeSettings } from '@/lib/time-utils'
import type { ManageErrorCode, ManageErrorParams } from '@/lib/i18n/manage-errors'

export interface ClashRow extends ClashEvent { id: string; venue_name?: string | null }
export interface ClashHit { candidate: ClashEvent; with: ClashRow }
export interface ClashCheck {
  hits: ClashHit[]
  /** The van names by id ('' when a van has no name). */
  vanNames: Map<string, string>
  soleVanId: string | null
}

/** Every candidate's clashes with the truck's other events (one read for all of them). A failed read THROWS: a check that could not
 *  run must not let a clash through. */
export async function findVanClashes(db: SupabaseClient, truckId: string, candidates: readonly ClashEvent[], ignoreIds: readonly string[] = []): Promise<ClashCheck> {
  const { data: vans, error: vErr } = await db.from('truck_vans').select('id, name, active').eq('truck_id', truckId)
  if (vErr) throw new Error(`clash check (vans): ${vErr.message}`)
  const vanRows = (vans ?? []) as { id: string; name: string | null; active: boolean | null }[]
  const vanNames = new Map(vanRows.map(v => [v.id, String(v.name ?? '').trim()]))
  const activeVans = vanRows.filter(v => v.active !== false)
  const soleVanId = activeVans.length === 1 ? activeVans[0].id : (vanRows.length === 1 ? vanRows[0].id : null)
  const dated = candidates.filter(c => c.start_time && c.end_time && c.event_date)
  if (!dated.length) return { hits: [], vanNames, soleVanId }
  const dates = dated.map(c => c.event_date).sort()
  const { data, error } = await db.from('truck_events')
    .select('id, event_date, start_time, end_time, van_id, status, venue_name')
    .eq('truck_id', truckId)
    .in('status', CLASHING_STATUSES as unknown as string[])
    .gte('event_date', addDays(dates[0], -1))
    .lte('event_date', addDays(dates[dates.length - 1], 1))
    .order('event_date', { ascending: true })
    .order('start_time', { ascending: true })
  if (error) throw new Error(`clash check (events): ${error.message}`)
  const rows = (data ?? []) as ClashRow[]
  const hits: ClashHit[] = []
  for (const c of dated) {
    const near = rows.filter(r => Math.abs(Date.parse(r.event_date) - Date.parse(c.event_date)) <= 86_400_000)
    for (const w of vanClashes(c, near, soleVanId, ignoreIds)) hits.push({ candidate: c, with: w })
  }
  return { hits, vanNames, soleVanId }
}

/** The refusal's code and values for the first clash (and how many more dates clash). */
export function clashRefusal(check: ClashCheck, ts: TimeSettings): { code: ManageErrorCode; params: ManageErrorParams } {
  const first = check.hits[0]
  const vanId = first.with.van_id ?? first.candidate.van_id ?? check.soleVanId
  const van = vanId ? check.vanNames.get(vanId) ?? '' : ''
  const params: ManageErrorParams = {
    date: formatYmd(first.with.event_date, ts, { weekday: 'short', day: 'numeric', month: 'short' }),
    start: formatTime(String(first.with.start_time ?? ''), ts),
    end: formatTime(String(first.with.end_time ?? ''), ts),
  }
  const more = new Set(check.hits.map(h => h.candidate.event_date)).size - 1
  if (van) params.van = van
  if (more > 0) params.count = more
  const code = (van ? (more > 0 ? 'van_clash_more' : 'van_clash') : (more > 0 ? 'van_clash_unnamed_more' : 'van_clash_unnamed')) as ManageErrorCode
  return { code, params }
}

/** The dates (of the candidates) that clash — the Add event screen offers to skip them. */
export const clashDates = (check: ClashCheck): string[] => [...new Set(check.hits.map(h => h.candidate.event_date))].sort()
