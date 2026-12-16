// lib/delivery/due.ts — delivery-1 (15 December 2026). THE PROMISED ARRIVAL: the ready slot's instant on the event (truck's zone,
// the next day for an overnight event's small hours) plus the order's delivery minutes. Stored on the order at placement and moved only
// by a time change — never recomputed from the truck's current minutes.
import { eventTimeInstant } from '@/lib/event-window'

export function deliveryDueAt(eventDate: string, start: string | null | undefined, end: string | null | undefined, slot: string | null, mins: number, tz: string): string | null {
  if (!slot) return null
  try { return new Date(eventTimeInstant(eventDate, start, end, slot, tz) + mins * 60000).toISOString() } catch { return null }
}
