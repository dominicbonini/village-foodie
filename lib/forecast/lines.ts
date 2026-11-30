// lib/forecast/lines.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md; the design is docs/forecast-0-report.md §2.2, §8.1).
// 🔴 THE ONE EXPANSION OF AN ORDER INTO LINES for the prep summary and the forecast. Pure and client-safe: no database, no clock.
//
//   An item line   { name, quantity, unit_price, modifiers?: [{ name, price }], specialInstructions?, cartKey?, source? }
//                  → one line: its dish, its quantity (a string is read as parseInt(…) || 1, as every reader since V6 does), its
//                    options in the order stored, its note.
//   A deal         { name, price, slots: { <category>: <dish> }, slotModifiers?: { <category>: [{ name }] }, slotNotes?: { <category>: text } }
//                  → one line PER FILLED SLOT: quantity 1 (a deal has no quantity; two deals are two entries), that slot's options and note,
//                    with the deal's name and the slot it filled.
//   Line notes     kept outside the lines since france-notes-1 (`orders.line_notes`) are merged back first (lib/line-notes.ts
//                  mergeLineNotes), so a note reads the same whichever way the order was stored.
//   The order's    collection slot (`orders.slot`, "HH:MM"; null = ASAP) travels on every line.
// ⚠️ NEVER GROUPED BY cartKey: older lines carry free text in it (`Name::Option|Option::note:…`). The option combination is the SORTED set
//    of option names, so "Olives + Extra cheese" and "Extra cheese + Olives" are one combination.
// ⚠️ NOT YET THE ONLY COPY. lib/slot-bookings.ts `normaliseOrderLines` and lib/stock-availability.ts `tallyItemCounts` (both on the order
//    path: the slot capacity and the stock guard) expand the same shapes without options. They are left as they are — moving the order path
//    onto this file needs the order-path proof rule and a deploy of its own — and scripts/forecast-3.cjs proves that this file's per-dish
//    totals equal theirs on every shape (docs/forecast-3-report.md §2).
import { mergeLineNotes } from '@/lib/line-notes'

export type OrderLine = {
  /** The dish as ordered (its name: orders store no dish id). */
  dish: string
  qty: number
  /** Option names, in the order stored. */
  options: string[]
  /** The deal's name when the dish came inside a deal. */
  deal: string | null
  /** The deal slot (category key) the dish filled. */
  dealSlot: string | null
  /** The line's note (an item's specialInstructions, a deal slot's note), trimmed; null when none. */
  note: string | null
  /** The order's collection slot "HH:MM"; null = ASAP. */
  slot: string | null
}

export type OrderShape = { items?: unknown; deals?: unknown; line_notes?: unknown; slot?: unknown }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)
/** A dish name exactly as stored (not trimmed: the order-path readers key on the raw name). */
const rawName = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

/** A stored quantity: a number, or a string read as parseInt(…) || 1 — exactly the rule of tallyItemCounts / normaliseOrderLines. */
export function parseQty(q: unknown): number {
  const n = parseInt(String(q))
  return n || 1
}

const optionNames = (mods: unknown): string[] =>
  (Array.isArray(mods) ? mods : []).map(m => (isObj(m) ? text(m.name) : text(m))).filter((x): x is string => !!x)

/** The collection slot "HH:MM" of an order, or null (ASAP / none). */
export function slotOf(order: OrderShape): string | null {
  const s = typeof order.slot === 'string' ? order.slot.trim() : ''
  const m = /^(\d{1,2}):(\d{2})/.exec(s)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

/** 🔴 THE EXPANSION. `withNotes: false` leaves every note null (staff never see customer text). */
export function orderLines(order: OrderShape, opts: { withNotes?: boolean } = {}): OrderLine[] {
  const merged = mergeLineNotes(Array.isArray(order.items) ? order.items : [], Array.isArray(order.deals) ? order.deals : [], order.line_notes)
  const slot = slotOf(order)
  const withNotes = opts.withNotes !== false
  const out: OrderLine[] = []
  for (const i of merged.items as unknown[]) {
    if (!isObj(i)) continue
    const dish = rawName(i.name)
    if (!dish) continue
    out.push({ dish, qty: parseQty(i.quantity), options: optionNames(i.modifiers), deal: null, dealSlot: null, note: withNotes ? text(i.specialInstructions) : null, slot })
  }
  for (const d of merged.deals as unknown[]) {
    if (!isObj(d)) continue
    const slots = isObj(d.slots) ? d.slots : {}
    const mods = isObj(d.slotModifiers) ? d.slotModifiers : {}
    const notes = isObj(d.slotNotes) ? d.slotNotes : {}
    for (const [cat, name] of Object.entries(slots)) {
      const dish = rawName(name)
      if (!dish) continue
      out.push({ dish, qty: 1, options: optionNames(mods[cat]), deal: text(d.name), dealSlot: cat, note: withNotes ? text(notes[cat]) : null, slot })
    }
  }
  return out
}

/** The option combination's key: the sorted, de-duplicated option names joined with " + " ("" = no options). */
export function comboKey(options: string[]): string {
  return [...new Set(options)].sort((a, b) => a.localeCompare(b)).join(' + ')
}

/** Units per dish over many orders' lines. */
export function dishTotals(lines: OrderLine[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const l of lines) out[l.dish] = (out[l.dish] ?? 0) + l.qty
  return out
}
