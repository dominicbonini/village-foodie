// lib/order-retention.ts — THE PRIVACY POLICY'S 12-MONTH PROMISE, KEPT (19 October 2026; docs/legal-follow-ups-report.md).
//
// The published policy (content/legal/privacy-policy.md, section 7) says order records containing customer details are
// kept for 12 months, "after which the customer's name, email and phone are removed and only anonymised order data
// remains". Until this file NOTHING DID THAT — no cron, no pg_cron job; only account deletion and the draft erase at
// promotion blanked those columns. This is the job, run daily by app/api/cron/order-retention.
//
// For every ORDER (and every PROMOTED card draft) created more than RETENTION_MONTHS ago it removes:
//   • customer_name → '' (the column is NOT NULL; the empty string is the smallest safe value — every screen already
//     falls back to "Unknown customer" for a blank name), customer_email → null, customer_phone → null (drafts: all three
//     null — nullable there, and erasePii already nulls them at promotion);
//   • notes → null (the order note, which can carry allergy or dietary text);
//   • each item's `specialInstructions` → '' (the per-dish note) and each deal's `slotNotes` → {} (per-slot notes).
//     france-notes-1 (24 November 2026, docs/france-notes-1-report.md): an order or draft written since then keeps those notes in its own
//     `line_notes` column (lib/line-notes.ts) — for it, THAT is blanked (each note '' / {}) and its items and deals are NEVER rewritten.
//     A row with no line_notes (every older order, and any the deployed code writes) is cleaned exactly as before, inside items / deals.
// 🔴 IT KEEPS EVERYTHING ELSE: totals, line items (names, quantities, prices, modifiers), deals, payments, timestamps —
// the anonymised trading history the policy says remains. order_payments carries no customer identifiers and is not
// touched. IDEMPOTENT: a row with nothing left to remove is not written.
// It also calls purge_order_drafts() — the existing GDPR erasure of ABANDONED card drafts (expired, never placed, no live
// card hold), which nothing was calling: it was never scheduled.
// And (Dominic, 19 October 2026; privacy section 7, "WhatsApp messages your customers send a truck, and our automatic
// replies: 12 months") it DELETES every `whatsapp_logs` row and every `messages` row (the WhatsApp send log) created
// more than RETENTION_MONTHS ago — the whole row: the customer's number, their message and our reply are all it holds.
// A row with no `created_at` cannot be aged and is left (none exist today). Bounded and idempotent like the rest: a
// deleted row is not there to delete twice.
// contact-1 (2 November 2026; privacy section 7, "Support correspondence: 24 months"): it also DELETES every
// `contact_messages` row (HatchGrab's own contact form) created more than CONTACT_RETENTION_MONTHS ago — the whole row.
// inbox-1 (23 November 2026; Dominic's decision 2, enquiries-backend-1 §7): and the ENQUIRIES — `enquiries`, with their `enquiry_messages`
// and `enquiry_drafts` (and the Inbox's own drafts, comments and sent records for them), deleted 24 months after the conversation's LAST
// message, the same 24 months as `contact_messages`. "Last message" is `enquiries.last_message_at`, which a trigger keeps at the newest
// message (either direction, 20261123_inbox_1.sql); an enquiry with no message at all is aged by its own `created_at`. Deleting the
// enquiry deletes the rest (on delete cascade). Bounded and idempotent like the rest.
// delivery-2 (16 December 2026, docs/delivery-2-report.md; Google Maps Service Specific Terms §6.3.1): a delivery order whose location
// came from GOOGLE (every country but GB) loses delivery_lat, delivery_lng AND delivery_distance_m 30 days after it was placed
// (GOOGLE_POINT_RETENTION_DAYS) — the point is Google content, and the distance is worked out from it. GB orders (postcodes.io) keep
// the 12-month rule above. Drafts carry no country, so theirs is read from the truck. Bounded and idempotent like the rest.
// loyalty-1 (5 November 2026): and the loyalty tables past 12 months — old stamps, finished rewards and cards with no stamp for
// 12 months (lib/loyalty/retention.ts says exactly what), so no loyalty row still ties an anonymised order to a customer.
import type { SupabaseClient } from '@supabase/supabase-js'
import { purgeOldLoyalty, type LoyaltyPurgeResult } from '@/lib/loyalty/retention'
import { blankLineNotes } from '@/lib/line-notes'   // france-notes-1
import { POSTCODES_IO_COUNTRIES } from '@/lib/delivery/providers'   // delivery-2

export const RETENTION_MONTHS = 12
/** Work per run: bounded, so one run cannot outlive its timeout; the next day's run takes the rest. */
export const RETENTION_BATCH = 500
export const RETENTION_MAX_PER_RUN = 5000
/** A row created within this many days BEFORE the cutoff is always looked at, even with its name already blank, so a
 *  note on an order that never had a name (or a run that was missed) is still caught. Older rows are looked at only
 *  while they still hold a name, email, phone or note. */
export const RETENTION_RECHECK_DAYS = 30

/** The instant before which an order's customer details are removed: RETENTION_MONTHS calendar months ago (UTC). */
export function retentionCutoff(now: Date = new Date(), months: number = RETENTION_MONTHS): Date {
  const d = new Date(now.getTime())
  d.setUTCMonth(d.getUTCMonth() - months)
  return d
}

/** contact-1: a contact-form message is support correspondence — kept 24 months (privacy section 7), then deleted. */
export const CONTACT_RETENTION_MONTHS = 24
/** inbox-1: an enquiry conversation — the same 24 months, counted from its last message. */
export const ENQUIRY_RETENTION_MONTHS = CONTACT_RETENTION_MONTHS

type Json = unknown
const blank = (v: unknown) => v == null || (typeof v === 'string' && v === '')

/** Items with every `specialInstructions` blanked. Returns the same array (by value) when there was nothing to blank. */
export function scrubItems(items: Json): { value: Json; changed: boolean } {
  if (!Array.isArray(items)) return { value: items, changed: false }
  let changed = false
  const value = items.map(it => {
    if (it && typeof it === 'object' && 'specialInstructions' in it && !blank((it as Record<string, unknown>).specialInstructions)) {
      changed = true
      return { ...(it as Record<string, unknown>), specialInstructions: '' }
    }
    return it
  })
  return { value: changed ? value : items, changed }
}

/** Deals with every `slotNotes` emptied ({}). */
export function scrubDeals(deals: Json): { value: Json; changed: boolean } {
  if (!Array.isArray(deals)) return { value: deals, changed: false }
  let changed = false
  const value = deals.map(d => {
    const notes = d && typeof d === 'object' ? (d as Record<string, unknown>).slotNotes : undefined
    if (notes && typeof notes === 'object' && Object.values(notes as Record<string, unknown>).some(n => !blank(n))) {
      changed = true
      return { ...(d as Record<string, unknown>), slotNotes: {} }
    }
    return d
  })
  return { value: changed ? value : deals, changed }
}

interface Row {
  order_key: string; customer_name?: string | null; customer_email?: string | null; customer_phone?: string | null; notes?: string | null; items?: Json; deals?: Json; line_notes?: Json
  /** delivery-1: the delivery address, the driver note and the postcode's point. */
  delivery_address?: Json; delivery_note?: string | null; delivery_lat?: number | null; delivery_lng?: number | null
}

/** The NOTES half of a row's patch: the order note, and the line notes — in `line_notes` when the row has it, else inside items /
 *  deals. Empty when there is no note text left. france-privacy-1 (24 November 2026, docs/france-privacy-1-report.md): shared with
 *  account deletion (lib/account-deletion.ts), so the two clear notes in exactly the same way. */
export function notesPatch(row: Pick<Row, 'notes' | 'items' | 'deals' | 'line_notes'>): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  if (!blank(row.notes)) patch.notes = null
  if (row.line_notes != null) {
    // france-notes-1: the notes live in line_notes — blank them there; the lines are never touched.
    const ln = blankLineNotes(row.line_notes); if (ln.changed) patch.line_notes = ln.value
  } else {
    const items = scrubItems(row.items); if (items.changed) patch.items = items.value
    const deals = scrubDeals(row.deals); if (deals.changed) patch.deals = deals.value
  }
  return patch
}

/** What to write to one row, or null when it holds nothing left to remove. `nameEmpty` is the value a cleared name takes. */
export function retentionPatch(row: Row, nameEmpty: '' | null): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {}
  if (!blank(row.customer_name)) patch.customer_name = nameEmpty
  if (!blank(row.customer_email)) patch.customer_email = null
  if (!blank(row.customer_phone)) patch.customer_phone = null
  // delivery-1 (15 December 2026): a delivery order's address, driver note and postcode point go too. The distance, charge and
  // times stay — they hold nothing about the person.
  if (row.delivery_address != null) patch.delivery_address = null
  if (!blank(row.delivery_note)) patch.delivery_note = null
  if (row.delivery_lat != null) patch.delivery_lat = null
  if (row.delivery_lng != null) patch.delivery_lng = null
  Object.assign(patch, notesPatch(row))   // france-privacy-1: the notes half, shared with account deletion
  return Object.keys(patch).length ? patch : null
}

/** delivery-2: how long an order may keep a Google-sourced point and the distance worked out from it. */
export const GOOGLE_POINT_RETENTION_DAYS = 30
/** delivery-2: is this country's delivery point Google's (every country postcodes.io does not serve)? */
export const googleSourcedCountry = (country: string | null | undefined): boolean =>
  !!String(country ?? '').trim() && !POSTCODES_IO_COUNTRIES.includes(String(country).trim().toUpperCase())
/** delivery-2: the patch that drops a Google-sourced point and distance, or null when there is none left. */
export function googlePointPatch(row: { delivery_lat?: number | null; delivery_lng?: number | null; delivery_distance_m?: number | null }): Record<string, null> | null {
  return row.delivery_lat != null || row.delivery_lng != null || row.delivery_distance_m != null
    ? { delivery_lat: null, delivery_lng: null, delivery_distance_m: null }
    : null
}

/** delivery-2: orders (by their own country) and drafts (by their truck's) placed before `cutoffIso` with a Google point or distance. */
async function googlePointPass(supabase: SupabaseClient, table: 'orders' | 'order_drafts', cutoffIso: string, out: { cleared: number; failures: string[] }): Promise<void> {
  let after: string | null = null
  let seen = 0
  const gbList = `(${POSTCODES_IO_COUNTRIES.map(c => `"${c}"`).join(',')})`
  while (seen < RETENTION_MAX_PER_RUN) {
    let q = supabase.from(table).select(table === 'orders' ? 'order_key, country' : 'order_key, truck_id')
      .eq('order_type', 'delivery').lt('created_at', cutoffIso)
      .or('delivery_lat.not.is.null,delivery_lng.not.is.null,delivery_distance_m.not.is.null')
    if (table === 'orders') q = q.not('country', 'in', gbList)
    if (after) q = q.gt('order_key', after)
    const { data, error } = await q.order('order_key', { ascending: true }).limit(RETENTION_BATCH)
    if (error) { out.failures.push(`${table} google points read: ${error.message}`); return }
    const rows = (data || []) as Array<{ order_key: string; country?: string | null; truck_id?: string | null }>
    if (!rows.length) return
    seen += rows.length
    let keys: string[]
    if (table === 'orders') keys = rows.filter(r => googleSourcedCountry(r.country)).map(r => r.order_key)
    else {
      const truckIds = [...new Set(rows.map(r => r.truck_id).filter((x): x is string => !!x))]
      const { data: trucks, error: tErr } = truckIds.length ? await supabase.from('trucks').select('id, country').in('id', truckIds) : { data: [], error: null }
      if (tErr) { out.failures.push(`${table} google points trucks: ${tErr.message}`); return }
      const google = new Set(((trucks || []) as Array<{ id: string; country: string | null }>).filter(t => googleSourcedCountry(t.country)).map(t => t.id))
      keys = rows.filter(r => r.truck_id && google.has(r.truck_id)).map(r => r.order_key)
    }
    if (keys.length) {
      const { error: wErr } = await supabase.from(table).update({ delivery_lat: null, delivery_lng: null, delivery_distance_m: null }).in('order_key', keys)
      if (wErr) out.failures.push(`${table} google points: ${wErr.message}`)
      else out.cleared += keys.length
    }
    after = rows[rows.length - 1].order_key
    if (rows.length < RETENTION_BATCH) return
  }
}

export interface RetentionResult {
  cutoff: string; ordersExamined: number; ordersCleared: number; draftsExamined: number; draftsCleared: number; draftsPurged: number | null
  whatsappLogsDeleted: number; messagesDeleted: number; contactMessagesDeleted: number
  /** inbox-1: enquiry conversations whose last message is past 24 months, deleted (their messages and drafts with them). */
  enquiriesDeleted: number
  /** loyalty-1: stamps, finished rewards and idle cards past 12 months, deleted. */
  loyalty: LoyaltyPurgeResult
  /** delivery-2: orders and drafts whose Google-sourced point and distance were dropped (30 days). */
  googlePointsCleared: number
  failures: string[]
}

const COLS = 'order_key, created_at, customer_name, customer_email, customer_phone, notes, items, deals, line_notes, delivery_address, delivery_note, delivery_lat, delivery_lng'   // france-notes-1: + line_notes; delivery-1: + the delivery details

/** One table's pass: page through the old rows that may still hold details, write each patch. */
async function pass(supabase: SupabaseClient, table: 'orders' | 'order_drafts', cutoffIso: string, recheckFromIso: string, nameEmpty: '' | null,
  out: { examined: number; cleared: number; failures: string[] }): Promise<void> {
  let after: string | null = null
  while (out.examined < RETENTION_MAX_PER_RUN) {
    let q = supabase.from(table).select(COLS).lt('created_at', cutoffIso)
    // Only rows that may still hold something: a name, email, phone or note — or anything in the recheck window.
    q = q.or(`customer_name.neq."",customer_email.not.is.null,customer_phone.not.is.null,notes.not.is.null,delivery_address.not.is.null,delivery_note.not.is.null,delivery_lat.not.is.null,created_at.gte."${recheckFromIso}"`)
    if (table === 'order_drafts') q = q.not('promoted_at', 'is', null)   // abandoned drafts are DELETED by purge_order_drafts
    if (after) q = q.gt('order_key', after)
    const { data, error } = await q.order('order_key', { ascending: true }).limit(RETENTION_BATCH)
    if (error) { out.failures.push(`${table} read: ${error.message}`); return }
    const rows = (data || []) as Row[]
    if (!rows.length) return
    for (const r of rows) {
      out.examined++
      const patch = retentionPatch(r, nameEmpty)
      if (!patch) continue
      const { error: wErr } = await supabase.from(table).update(patch).eq('order_key', r.order_key)
      if (wErr) out.failures.push(`${table} ${r.order_key}: ${wErr.message}`)
      else out.cleared++
    }
    after = rows[rows.length - 1].order_key
    if (rows.length < RETENTION_BATCH) return
  }
}

/** The WhatsApp logs (and, contact-1, the contact form's messages) past their cutoff, deleted in id-keyed batches (each table's
 *  `id` is its primary key). */
export const WHATSAPP_TABLES = ['whatsapp_logs', 'messages'] as const
async function deleteOld(supabase: SupabaseClient, table: (typeof WHATSAPP_TABLES)[number] | 'contact_messages', cutoffIso: string, failures: string[]): Promise<number> {
  let deleted = 0
  while (deleted < RETENTION_MAX_PER_RUN) {
    const { data, error } = await supabase.from(table).select('id').lt('created_at', cutoffIso).order('id', { ascending: true }).limit(RETENTION_BATCH)
    if (error) { failures.push(`${table} read: ${error.message}`); return deleted }
    const ids = ((data || []) as { id: string | number }[]).map(r => r.id)
    if (!ids.length) return deleted
    const { error: dErr } = await supabase.from(table).delete().in('id', ids)
    if (dErr) { failures.push(`${table} delete: ${dErr.message}`); return deleted }
    deleted += ids.length
    if (ids.length < RETENTION_BATCH) return deleted
  }
  return deleted
}

/**
 * inbox-1: the enquiries whose conversation's last message is older than `cutoffIso` (or, with no message, created before it) — deleted
 * with everything that hangs off them. Two id-keyed passes (a last message, then none), each bounded like `deleteOld`.
 */
export async function deleteOldEnquiries(supabase: SupabaseClient, cutoffIso: string, failures: string[]): Promise<number> {
  let deleted = 0
  for (const pick of [
    (q: ReturnType<ReturnType<SupabaseClient['from']>['select']>) => q.lt('last_message_at', cutoffIso),
    (q: ReturnType<ReturnType<SupabaseClient['from']>['select']>) => q.is('last_message_at', null).lt('created_at', cutoffIso),
  ]) {
    while (deleted < RETENTION_MAX_PER_RUN) {
      const { data, error } = await pick(supabase.from('enquiries').select('id')).order('id', { ascending: true }).limit(RETENTION_BATCH)
      if (error) { failures.push(`enquiries read: ${error.message}`); return deleted }
      const ids = ((data || []) as { id: string }[]).map(r => r.id)
      if (!ids.length) break
      const { error: dErr } = await supabase.from('enquiries').delete().in('id', ids)
      if (dErr) { failures.push(`enquiries delete: ${dErr.message}`); return deleted }
      deleted += ids.length
      if (ids.length < RETENTION_BATCH) break
    }
  }
  return deleted
}

/** The daily run: purge abandoned drafts, clear the details of every order and promoted draft past the cutoff, and
 *  delete the WhatsApp logs past it. */
export async function runOrderRetention(supabase: SupabaseClient, now: Date = new Date()): Promise<RetentionResult> {
  const cutoff = retentionCutoff(now)
  const recheckFrom = new Date(cutoff.getTime() - RETENTION_RECHECK_DAYS * 86400000)
  const failures: string[] = []
  // 1 · abandoned card drafts (expired, never placed, no live card hold) — the existing function, now actually called.
  let draftsPurged: number | null = null
  const { data: purged, error: pErr } = await supabase.rpc('purge_order_drafts')
  if (pErr) failures.push(`purge_order_drafts: ${pErr.message}`)
  else draftsPurged = typeof purged === 'number' ? purged : null
  // 2 · orders, and 3 · promoted drafts (their name, email and phone are already gone; their notes are not)
  const o = { examined: 0, cleared: 0, failures }
  await pass(supabase, 'orders', cutoff.toISOString(), recheckFrom.toISOString(), '', o)
  const d = { examined: 0, cleared: 0, failures }
  await pass(supabase, 'order_drafts', cutoff.toISOString(), recheckFrom.toISOString(), null, d)
  // 4 · the WhatsApp logs: the customer's messages to a truck and our automatic replies, and the send log
  const whatsappLogsDeleted = await deleteOld(supabase, 'whatsapp_logs', cutoff.toISOString(), failures)
  const messagesDeleted = await deleteOld(supabase, 'messages', cutoff.toISOString(), failures)
  // 5 · contact-1: the contact form's messages past 24 months
  const contactMessagesDeleted = await deleteOld(supabase, 'contact_messages', retentionCutoff(now, CONTACT_RETENTION_MONTHS).toISOString(), failures)
  // 5b · inbox-1: enquiry conversations whose last message is past 24 months
  const enquiriesDeleted = await deleteOldEnquiries(supabase, retentionCutoff(now, ENQUIRY_RETENTION_MONTHS).toISOString(), failures)
  // 6 · loyalty-1: the loyalty tables past 12 months
  const loyalty = await purgeOldLoyalty(supabase, cutoff.toISOString(), RETENTION_BATCH, RETENTION_MAX_PER_RUN, failures)
  // 7 · delivery-2: Google-sourced delivery points and distances past 30 days (orders by their country, drafts by their truck's)
  const gp = { cleared: 0, failures }
  const googleCutoff = new Date(now.getTime() - GOOGLE_POINT_RETENTION_DAYS * 86400000).toISOString()
  await googlePointPass(supabase, 'orders', googleCutoff, gp)
  await googlePointPass(supabase, 'order_drafts', googleCutoff, gp)
  return {
    cutoff: cutoff.toISOString(), ordersExamined: o.examined, ordersCleared: o.cleared, draftsExamined: d.examined, draftsCleared: d.cleared,
    draftsPurged, whatsappLogsDeleted, messagesDeleted, contactMessagesDeleted, enquiriesDeleted, loyalty, googlePointsCleared: gp.cleared, failures,
  }
}
