// lib/forecast/event-notes.ts — forecast-2 (30 November 2026, docs/forecast-2-report.md): NOTES ON A MARKET (public.event_notes),
// for the Manage actions add_event_note / update_event_note / delete_event_note / list_event_notes (app/api/manage/route.ts).
// No screen yet. Server only: the table is service role only (RLS on, no policy).
//
// 🔴 WHO MAY DO WHAT (Dominic, forecast-2; delete changed by forecast-3, 30 Nov): the owner and managers (and an admin) everything;
//    staff add and list, and edit and delete only the notes they wrote themselves (author_user_id = their sign-in).
// Every note is the truck's own: a market of another truck, or a note of another truck, is "not found".
// A delete is soft (deleted_at); a deleted note is never listed, edited or deleted again.
// Refusals are existing errorsManage codes (no new wording to translate): a malformed request or a note that isn't there
// (any more) → event_id_required ("Something went wrong — refresh the page and try again."); a market that isn't the truck's →
// event_not_found; a body over 1,000 characters → business_too_long ("That's too long — please shorten it."); a role that may
// not → insufficient_permissions.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

export const NOTE_TAGS = ['weather', 'nearby_event', 'holiday', 'staffing', 'stock', 'equipment', 'other'] as const
export type NoteTag = typeof NOTE_TAGS[number]
export const NOTE_MAX_CHARS = 1000
const PAGE = 1000   // the API's row cap: every list is read in pages

export type NoteActor = {
  truckId: string
  role: 'owner' | 'manager' | 'staff'
  /** The signed-in user (null only on a demo truck's token). */
  userId: string | null
  isAdmin: boolean
  /** The truck's language, for a note that doesn't say which language it is in. */
  defaultLanguage: string
}
export type EventNote = {
  id: string; event_id: string; event_date: string | null; author_user_id: string | null; author_role: string | null
  tag: NoteTag | null; body: string; language: string | null; created_at: string; updated_at: string
  /** The caller's own note. */ mine: boolean
  /** The caller may edit it (and, unless staff, delete it). */ can_edit: boolean
}
export type NoteRefusal = { ok: false; status: number; code: 'event_id_required' | 'event_not_found' | 'business_too_long' | 'insufficient_permissions' }
export type NoteFailure = { ok: false; status: 500; message: string }

const COLS = 'id, event_id, author_user_id, author_role, tag, body, language, created_at, updated_at'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const YMD = /^\d{4}-\d{2}-\d{2}$/
const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/

const refusal = (status: number, code: NoteRefusal['code']): NoteRefusal => ({ ok: false, status, code })
const failure = (message: string): NoteFailure => ({ ok: false, status: 500, message })
const malformed = () => refusal(400, 'event_id_required')
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v)
const isYmd = (v: unknown): v is string => typeof v === 'string' && YMD.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))

/** The body: a string, trimmed, 1 … 1,000 characters. */
export function checkBody(v: unknown): { ok: true; body: string } | NoteRefusal {
  if (typeof v !== 'string') return malformed()
  const body = v.trim()
  if (!body) return malformed()
  if ([...body].length > NOTE_MAX_CHARS) return refusal(400, 'business_too_long')
  return { ok: true, body }
}
/** The tag: absent or null → none; otherwise one of NOTE_TAGS. */
export function checkTag(v: unknown): { ok: true; tag: NoteTag | null } | NoteRefusal {
  if (v === undefined || v === null || v === '') return { ok: true, tag: null }
  return typeof v === 'string' && (NOTE_TAGS as readonly string[]).includes(v) ? { ok: true, tag: v as NoteTag } : malformed()
}
/** The language: a code such as "en-GB" or "fr"; absent → the truck's. */
export function checkLanguage(v: unknown, fallback: string): { ok: true; language: string | null } | NoteRefusal {
  if (v === undefined || v === null || v === '') return { ok: true, language: LANG.test(fallback) ? fallback : null }
  return typeof v === 'string' && v.length <= 35 && LANG.test(v) ? { ok: true, language: v } : malformed()
}

export const canEditNote = (a: NoteActor, n: { author_user_id: string | null }) =>
  a.role !== 'staff' || (a.userId != null && n.author_user_id === a.userId)
/** forecast-3 (Dominic, 30 Nov): staff may soft-delete their OWN notes too; the owner and managers any note. */
export const canDeleteNote = (a: NoteActor, n: { author_user_id: string | null }) => canEditNote(a, n)

type Row = { id: string; event_id: string; author_user_id: string | null; author_role: string | null; tag: NoteTag | null; body: string; language: string | null; created_at: string; updated_at: string }
const view = (a: NoteActor, r: Row, eventDate: string | null): EventNote => ({
  ...r, event_date: eventDate, mine: a.userId != null && r.author_user_id === a.userId, can_edit: canEditNote(a, r),
})

async function ownMarket(db: SupabaseClient, a: NoteActor, eventId: string): Promise<{ ok: true; eventDate: string | null } | NoteRefusal | NoteFailure> {
  const { data, error } = await db.from('truck_events').select('id, event_date').eq('id', eventId).eq('truck_id', a.truckId).maybeSingle()
  if (error) return failure(error.message)
  if (!data) return refusal(404, 'event_not_found')
  return { ok: true, eventDate: (data as { event_date?: string | null }).event_date ?? null }
}
async function liveNote(db: SupabaseClient, a: NoteActor, noteId: string): Promise<{ ok: true; row: Row } | NoteRefusal | NoteFailure> {
  const { data, error } = await db.from('event_notes').select(COLS).eq('id', noteId).eq('truck_id', a.truckId).is('deleted_at', null).maybeSingle()
  if (error) return failure(error.message)
  if (!data) return refusal(404, 'event_id_required')
  return { ok: true, row: data as Row }
}

/** add_event_note { eventId, body, tag?, language? } — anyone with access (staff too). */
export async function addEventNote(db: SupabaseClient, a: NoteActor, input: Record<string, unknown>): Promise<{ ok: true; note: EventNote } | NoteRefusal | NoteFailure> {
  if (!isUuid(input.eventId)) return malformed()
  const b = checkBody(input.body); if (!b.ok) return b
  const t = checkTag(input.tag); if (!t.ok) return t
  const l = checkLanguage(input.language, a.defaultLanguage); if (!l.ok) return l
  const m = await ownMarket(db, a, input.eventId); if (!m.ok) return m
  const { data, error } = await db.from('event_notes').insert({
    truck_id: a.truckId, event_id: input.eventId, author_user_id: a.userId, author_role: a.isAdmin ? 'admin' : a.role,
    tag: t.tag, body: b.body, language: l.language,
  }).select(COLS).single()
  if (error || !data) return failure(error?.message ?? 'not saved')
  return { ok: true, note: view(a, data as Row, m.eventDate) }
}

/** update_event_note { noteId, body?, tag?, language? } — the owner and managers any note; staff only their own. */
export async function updateEventNote(db: SupabaseClient, a: NoteActor, input: Record<string, unknown>): Promise<{ ok: true; note: EventNote } | NoteRefusal | NoteFailure> {
  if (!isUuid(input.noteId)) return malformed()
  const patch: Record<string, unknown> = {}
  if ('body' in input) { const b = checkBody(input.body); if (!b.ok) return b; patch.body = b.body }
  if ('tag' in input) { const t = checkTag(input.tag); if (!t.ok) return t; patch.tag = t.tag }
  if ('language' in input) { const l = checkLanguage(input.language, a.defaultLanguage); if (!l.ok) return l; patch.language = l.language }
  if (!Object.keys(patch).length) return malformed()
  const n = await liveNote(db, a, input.noteId); if (!n.ok) return n
  if (!canEditNote(a, n.row)) return refusal(403, 'insufficient_permissions')
  patch.updated_at = new Date().toISOString()
  const { data, error } = await db.from('event_notes').update(patch).eq('id', input.noteId).eq('truck_id', a.truckId).is('deleted_at', null).select(COLS).maybeSingle()
  if (error) return failure(error.message)
  if (!data) return refusal(404, 'event_id_required')
  const m = await ownMarket(db, a, (data as Row).event_id)
  return { ok: true, note: view(a, data as Row, m.ok ? m.eventDate : null) }
}

/** delete_event_note { noteId } — soft (deleted_at). The owner and managers any note; staff only their own. */
export async function deleteEventNote(db: SupabaseClient, a: NoteActor, input: Record<string, unknown>): Promise<{ ok: true; id: string } | NoteRefusal | NoteFailure> {
  if (!isUuid(input.noteId)) return malformed()
  const n = await liveNote(db, a, input.noteId); if (!n.ok) return n
  if (!canDeleteNote(a, n.row)) return refusal(403, 'insufficient_permissions')
  const at = new Date().toISOString()
  const { data, error } = await db.from('event_notes').update({ deleted_at: at, updated_at: at }).eq('id', input.noteId).eq('truck_id', a.truckId).is('deleted_at', null).select('id').maybeSingle()
  if (error) return failure(error.message)
  if (!data) return refusal(404, 'event_id_required')
  return { ok: true, id: input.noteId }
}

/** list_event_notes { eventId?, from?, to? } — anyone with access. One market's notes, or the notes of the truck's markets dated
 *  from … to (YYYY-MM-DD, the market's date, either end optional); neither → every market's. Oldest first within a market; the
 *  markets newest first. Read in pages (the API's 1,000-row cap). */
export async function listEventNotes(db: SupabaseClient, a: NoteActor, input: Record<string, unknown>): Promise<{ ok: true; notes: EventNote[] } | NoteRefusal | NoteFailure> {
  const eventId = input.eventId ?? null, from = input.from ?? null, to = input.to ?? null
  if (eventId !== null && !isUuid(eventId)) return malformed()
  if ((from !== null && !isYmd(from)) || (to !== null && !isYmd(to)) || (isYmd(from) && isYmd(to) && from > to)) return malformed()
  const dates = new Map<string, string | null>()
  if (eventId) {
    const m = await ownMarket(db, a, eventId); if (!m.ok) return m
    dates.set(eventId, m.eventDate)
  }
  const rows: Row[] = []
  for (let i = 0; ; i += PAGE) {
    let qy = db.from('event_notes').select(COLS).eq('truck_id', a.truckId).is('deleted_at', null)
    if (eventId) qy = qy.eq('event_id', eventId)
    const { data, error } = await qy.order('created_at', { ascending: true }).order('id', { ascending: true }).range(i, i + PAGE - 1)
    if (error) return failure(error.message)
    rows.push(...((data ?? []) as Row[]))
    if ((data ?? []).length < PAGE) break
  }
  const missing = [...new Set(rows.map(r => r.event_id))].filter(id => !dates.has(id))
  for (let i = 0; i < missing.length; i += 200) {
    const { data, error } = await db.from('truck_events').select('id, event_date').eq('truck_id', a.truckId).in('id', missing.slice(i, i + 200))
    if (error) return failure(error.message)
    for (const e of (data ?? []) as { id: string; event_date: string | null }[]) dates.set(e.id, e.event_date)
  }
  const inRange = (d: string | null) => (from === null || (d != null && d >= (from as string))) && (to === null || (d != null && d <= (to as string)))
  const notes = rows.filter(r => dates.has(r.event_id) && inRange(dates.get(r.event_id) ?? null)).map(r => view(a, r, dates.get(r.event_id) ?? null))
  notes.sort((x, y) => (y.event_date ?? '').localeCompare(x.event_date ?? '') || x.event_id.localeCompare(y.event_id) || x.created_at.localeCompare(y.created_at))
  return { ok: true, notes }
}
