// lib/event-clash.ts — repeat-events (22 December 2026, docs/repeat-events-build-report.md). THE SAME-VAN CLASH: one rule for every
// place an event is created or changed. Pure (browser-safe); the server's reads are lib/event-clash-server.ts.
//
// Dominic (Q1 = B): "Block same-van overlapping times everywhere in Manage (Add event, Copy, import, approval) and for regular pitches,
// with no 'anyway'. On the dashboard, keep 'Create anyway' for today's event, but make its check van-aware (different vans never clash;
// closed and cancelled events never clash)."
//
//   • ONLY EVENTS THAT ARE ON clash: 'confirmed' and 'open'. Cancelled and closed never do; an unapproved scraped suggestion
//     ('unconfirmed') does not block anything — approving it is checked instead.
//   • ONLY THE SAME VAN clashes. Two vans at one place, or anywhere, at the same time are fine. An event with no van counts as the truck's
//     only van when it has one; on a truck with two or more vans an event with no van is treated as possibly any van (it clashes) —
//     Manage requires a van there, so that is only an unapproved scraped event being approved.
//   • OVERLAP, NOT TOUCHING: 17:00–20:30 and 20:30–22:00 are fine ("back-to-back events on one day are fine"). Runs past midnight are
//     placed on one timeline (lib/event-default.ts timesOverlap), so a 22:00–01:00 event clashes with 00:30–02:00 the next day.
//   • An event without both times cannot be placed, so it never clashes (a live event always has both — the live-time gate).
import { timesOverlap } from '@/lib/event-default'

export interface ClashEvent {
  id?: string | null
  event_date: string
  start_time: string | null
  end_time: string | null
  van_id: string | null
  status?: string | null
}

export const CLASHING_STATUSES = ['confirmed', 'open'] as const

/** Do these two events' vans count as the same van? */
export function sameVan(a: string | null | undefined, b: string | null | undefined, soleVanId: string | null): boolean {
  const va = a ?? soleVanId, vb = b ?? soleVanId
  if (va == null || vb == null) return true
  return va === vb
}

/** The events `candidate` clashes with: same van, overlapping times, on (confirmed/open), never itself or an id in `ignoreIds`. */
export function vanClashes<T extends ClashEvent>(candidate: ClashEvent, others: readonly T[], soleVanId: string | null, ignoreIds: readonly string[] = []): T[] {
  if (!candidate.start_time || !candidate.end_time) return []
  const skip = new Set([candidate.id, ...ignoreIds].filter(Boolean) as string[])
  return others.filter(o =>
    !(o.id && skip.has(o.id))
    && (CLASHING_STATUSES as readonly string[]).includes(String(o.status ?? ''))
    && !!o.start_time && !!o.end_time
    && sameVan(candidate.van_id, o.van_id, soleVanId)
    && timesOverlap(
      { event_date: candidate.event_date, start_time: candidate.start_time, end_time: candidate.end_time },
      { event_date: o.event_date, start_time: o.start_time, end_time: o.end_time },
    ))
}
