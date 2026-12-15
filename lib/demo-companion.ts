// lib/demo-companion.ts — demo-v3-1 (14 December 2026, docs/demo-v3-1-report.md): THE WALKTHROUGH'S ONE EXTRA ORDER ("Sam").
//
// About 4 seconds after the visitor's own order shows on their screen, a second order arrives under it, so the board looks like a
// service rather than one lonely ticket. It is a REAL order on the demo truck, placed through the real pipeline — the customer menu
// (/api/menu), the slot grid (/api/slots) and the order route (/api/orders/submit), called in-process with the same request a
// customer's page sends — so it looks and behaves exactly like theirs (auto-accepted, numbered, on the board, Ready works).
//
//   • who   — customer "Sam", no email, no phone (a demo order needs no email; a demo truck never emails anyone — submit's guard);
//   • what  — ONE of the visitor's own dishes: the first one on THEIR menu that is available, in stock, auto-accepted and has no
//             required options (so it needs no choices made for it);
//   • when  — the next valid collection slot after the visitor's (the grid /api/slots offers: not past, not too soon, not the grace
//             slot); none later → no extra order at all (skipped, never an error the visitor sees);
//   • once  — per run: demo_sessions.companion_after_key holds the visitor order it follows, companion_order_key its own key. Asked
//             again for the same visitor order (a second tab, a double effect) → the same order back, never a second one;
//   • never counted — the submit route asks isCompanionRequest(req) and skips its order_placed; the dashboard's Ready / Start cooking
//             skip their counts for this key (isCompanionOrder). Admin › Demos reads only demo_events, so it never sees it.
//
// 🔴 DEMO TRUCKS ONLY, CHECKED TWICE, LIKE lib/demo-guard: the caller resolves the truck by slug and requires its own id to be a
// demo id, and makeCompanionOrder refuses anything else again before it reads or writes a thing. An operator truck can never get one.
import type { SupabaseClient } from '@supabase/supabase-js'
import { NextRequest } from 'next/server'
import { isDemoIdentifier } from '@/lib/demo'

export const COMPANION_NAME = 'Sam'

// ── The request marker. In-process only: a WeakSet of the Request objects this module built, so nothing a browser sends (no header,
//    no body field) can make an order skip its count.
const companionRequests = new WeakSet<object>()
export function isCompanionRequest(req: object): boolean { return companionRequests.has(req) }

type MenuGroup = { is_required?: boolean; min_choices?: number }
type MenuItem = { name: string; price: number; category?: string; available?: boolean; auto_accept?: boolean; modifierGroups?: MenuGroup[]; preorderState?: string | null }
type Menu = { categories?: { name: string }[]; items?: MenuItem[] }

/** The first dish on the menu, in the menu's own order (category by category), that a customer could add with one tap. */
export function pickCompanionItem(menu: Menu | null | undefined): MenuItem | null {
  const items = (menu?.items ?? []).filter(i => i && typeof i.name === 'string' && typeof i.price === 'number'
    && i.available !== false && i.auto_accept !== false && !i.preorderState
    && !(i.modifierGroups ?? []).some(g => g?.is_required || (g?.min_choices ?? 0) > 0))
  const order = (menu?.categories ?? []).map(c => c.name)
  const rank = (i: MenuItem) => { const n = order.indexOf(i.category ?? ''); return n < 0 ? order.length : n }
  return items.map((i, n) => ({ i, n })).sort((a, b) => rank(a.i) - rank(b.i) || a.n - b.n)[0]?.i ?? null
}

type SlotRow = { collection_time: string; too_soon?: boolean; is_grace?: boolean; past?: boolean }
const mins = (hhmm: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(hhmm); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN }

/** The next slot after `after` ("HH:MM") in the grid, in the grid's own (chronological) order — skipping too-soon and grace slots and
 *  anything at or before the visitor's. `after` null (an ASAP order) → the first such slot after `nowMins`. */
export function nextSlotAfter(slots: SlotRow[], after: string | null, nowMins: number | null): string | null {
  const ok = slots.filter(s => typeof s?.collection_time === 'string' && !s.too_soon && !s.is_grace && !s.past)
  if (after) {
    const i = ok.findIndex(s => s.collection_time === after)
    const later = i >= 0 ? ok.slice(i + 1) : ok.filter(s => mins(s.collection_time) > mins(after))
    return later[0]?.collection_time ?? null
  }
  return ok.find(s => nowMins == null || mins(s.collection_time) > nowMins)?.collection_time ?? null
}

export type CompanionDeps = {
  menu: (slug: string, eventId: string | null) => Promise<Menu | null>
  slots: (truckId: string, date: string, eventId: string | null) => Promise<{ slots: SlotRow[]; nowMins: number | null }>
  submit: (body: Record<string, unknown>) => Promise<{ ok: boolean; orderKey?: string; error?: string }>
}

export type CompanionResult = { ok: true; orderKey: string; reused: boolean } | { ok: false; skipped: string }

/**
 * The extra order for the visitor's order `afterKey` on demo truck `truck` — made once, or the one already made for it.
 */
export async function makeCompanionOrder(
  supabase: SupabaseClient, truck: { id: string; slug: string }, afterKey: string, deps: CompanionDeps,
): Promise<CompanionResult> {
  if (!isDemoIdentifier(truck.id) || !isDemoIdentifier(truck.slug)) return { ok: false, skipped: 'not_a_demo' }
  const { data: session } = await supabase.from('demo_sessions').select('companion_order_key, companion_after_key').eq('truck_id', truck.id).maybeSingle()
  if (!session) return { ok: false, skipped: 'demo_gone' }
  const s = session as { companion_order_key?: string | null; companion_after_key?: string | null }
  if (s.companion_after_key === afterKey && s.companion_order_key) {
    const { data: still } = await supabase.from('orders').select('order_key').eq('truck_id', truck.id).eq('order_key', s.companion_order_key).maybeSingle()
    if (still) return { ok: true, orderKey: s.companion_order_key, reused: true }
  }
  if (s.companion_order_key && s.companion_order_key === afterKey) return { ok: false, skipped: 'after_is_companion' }

  const { data: theirs } = await supabase.from('orders').select('order_key, slot, event_id, event_date, status')
    .eq('truck_id', truck.id).eq('order_key', afterKey).maybeSingle()
  if (!theirs) return { ok: false, skipped: 'order_not_found' }
  const o = theirs as { slot: string | null; event_id: string | null; event_date: string | null; status: string }
  if (['cancelled', 'rejected'].includes(o.status)) return { ok: false, skipped: 'order_cancelled' }

  const menu = await deps.menu(truck.slug, o.event_id).catch(() => null)
  const item = pickCompanionItem(menu)
  if (!item) return { ok: false, skipped: 'no_simple_item' }
  if (!o.event_date) return { ok: false, skipped: 'no_event_date' }
  const grid = await deps.slots(truck.id, o.event_date, o.event_id).catch(() => ({ slots: [] as SlotRow[], nowMins: null }))
  const slot = nextSlotAfter(grid.slots, o.slot ? o.slot.slice(0, 5) : null, grid.nowMins)
  if (!slot) return { ok: false, skipped: 'no_later_slot' }

  // Claimed BEFORE the order is placed: two overlapping asks for the same visitor order cannot both place one.
  const { data: claimed } = await supabase.from('demo_sessions').update({ companion_after_key: afterKey, companion_order_key: null })
    .eq('truck_id', truck.id).or(`companion_after_key.is.null,companion_after_key.neq.${afterKey}`).select('truck_id')
  if (!claimed || !(claimed as unknown[]).length) return { ok: false, skipped: 'already_claimed' }

  const placed = await deps.submit({
    truckId: truck.slug, customerName: COMPANION_NAME, customerEmail: '', customerPhone: '',
    slot, eventDate: o.event_date, eventId: o.event_id, privateToken: null,
    items: [{ name: item.name, quantity: 1, unit_price: item.price, source: 'direct' }], deals: [],
    discountCode: null, subtotal: item.price, discountAmt: 0, total: item.price, notes: null, upsellEvents: [], asapEstimate: null,
  }).catch(err => ({ ok: false as const, error: err instanceof Error ? err.message : 'submit failed' }))
  if (!placed.ok || !placed.orderKey) {
    // Released, so a later ask may try again.
    await supabase.from('demo_sessions').update({ companion_after_key: null }).eq('truck_id', truck.id).eq('companion_after_key', afterKey)
    return { ok: false, skipped: `submit_failed${placed.error ? `: ${placed.error}` : ''}` }
  }
  await supabase.from('demo_sessions').update({ companion_order_key: placed.orderKey }).eq('truck_id', truck.id).eq('companion_after_key', afterKey)
  return { ok: true, orderKey: placed.orderKey, reused: false }
}

/** Is this order a demo's extra order? (The dashboard's Ready / Start cooking skip their counts for it.) Never throws; operator trucks → false
 *  without a read. */
export async function isCompanionOrder(supabase: SupabaseClient, truckId: string | null | undefined, orderKey: string | null | undefined): Promise<boolean> {
  if (!truckId || !orderKey || !isDemoIdentifier(truckId)) return false
  try {
    const { data } = await supabase.from('demo_sessions').select('companion_order_key').eq('truck_id', truckId).maybeSingle()
    return !!data && (data as { companion_order_key?: string | null }).companion_order_key === orderKey
  } catch { return false }
}

/** The production wiring: the three real route handlers, called in-process. Imported lazily so this module stays light for its
 *  pure helpers (and the harness). */
export function realCompanionDeps(origin: string): CompanionDeps {
  return {
    menu: async (slug, eventId) => {
      const { GET } = await import('@/app/api/menu/[truckId]/route')
      const u = new URL(`/api/menu/${encodeURIComponent(slug)}`, origin)
      if (eventId) u.searchParams.set('event_id', eventId)
      const res = await GET(new NextRequest(u), { params: Promise.resolve({ truckId: slug }) })
      if (!res.ok) return null
      return ((await res.json()) as { menu?: Menu }).menu ?? null
    },
    slots: async (truckId, date, eventId) => {
      const { GET } = await import('@/app/api/slots/[truckId]/route')
      const u = new URL(`/api/slots/${encodeURIComponent(truckId)}`, origin)
      u.searchParams.set('date', date)
      if (eventId) u.searchParams.set('event_id', eventId)
      const res = await GET(new NextRequest(u), { params: Promise.resolve({ truckId }) })
      if (!res.ok) return { slots: [], nowMins: null }
      const d = (await res.json()) as { slots?: SlotRow[]; capacityInputs?: { nowMins?: number } }
      return { slots: d.slots ?? [], nowMins: d.capacityInputs?.nowMins ?? null }
    },
    submit: async body => {
      const { POST } = await import('@/app/api/orders/submit/route')
      const req = new NextRequest(new URL('/api/orders/submit', origin), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
      companionRequests.add(req)
      const res = await POST(req)
      const d = (await res.json().catch(() => ({}))) as { success?: boolean; orderKey?: string; error?: string }
      return { ok: res.ok && !!d.success, orderKey: d.orderKey, error: d.error }
    },
  }
}
