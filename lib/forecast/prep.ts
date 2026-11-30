// lib/forecast/prep.ts — forecast-3 (30 November 2026, docs/forecast-3-report.md; design docs/forecast-0-report.md §8.1). THE PREP SUMMARY
// for one market, pure: from its orders, per collection slot (ASAP last), per dish, the count for each option combination; each dish's and
// each option's total; deal dishes counted with their slot's options (lib/forecast/lines.ts). The same grouping as the kitchen dashboard's
// "Prep needed now / Coming up" (dish + its options; deal dishes like standalone ones).
//   • Counted orders (confirmed / modified / cooking / ready / collected) make the prep. PENDING ones are counted SEPARATELY (Dominic, 29
//     Nov): they may still be rejected. Cancelled / rejected never count.
//   • Notes (each line's note and the order's own note) are customer text: only when `withNotes` (owners and managers — Dominic, 29 Nov);
//     otherwise `notes` is null and no line carries one.
//   • ahead / atMarket per dish (lib/forecast/markets.ts): placed before the market's start, or at or after it.
import { orderLines, comboKey, slotOf, type OrderShape } from './lines'
import { COUNTED_STATUSES, PENDING_STATUS, whenPlaced, type OrderTimes } from './markets'
import { eventTimeMins } from '@/lib/event-window'

export type PrepOrder = OrderShape & OrderTimes & { status: string; notes?: string | null }
export type PrepCombo = { options: string[]; count: number }
export type PrepDish = { dish: string; total: number; ahead: number; atMarket: number; combos: PrepCombo[]; options: Record<string, number> }
export type PrepSlot = { slot: string | null; units: number; dishes: PrepDish[] }
export type PrepNote = { slot: string | null; dish: string | null; options: string[]; note: string; kind: 'line' | 'order' }
export type PrepPart = { orders: number; units: number; slots: PrepSlot[]; dishes: PrepDish[]; options: Record<string, number> }
export type Prep = PrepPart & {
  /** Orders by kind: counted; pending (separate); ASAP (no slot, counted); ahead / atMarket (counted). */
  counts: { counted: number; pending: number; asap: number; ahead: number; atMarket: number }
  pending: PrepPart
  /** Customer text — null when the caller may not see it. */
  notes: PrepNote[] | null
}

type Acc = { total: number; ahead: number; atMarket: number; combos: Map<string, PrepCombo>; options: Map<string, number> }
const sortedOptions = (m: Map<string, number>) => Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])))
const toDishes = (m: Map<string, Acc>): PrepDish[] => [...m.entries()]
  .map(([dish, a]) => ({ dish, total: a.total, ahead: a.ahead, atMarket: a.atMarket,
    combos: [...a.combos.values()].sort((x, y) => y.count - x.count || comboKey(x.options).localeCompare(comboKey(y.options))), options: sortedOptions(a.options) }))
  .sort((x, y) => y.total - x.total || x.dish.localeCompare(y.dish))

function part(orders: PrepOrder[], market: { start_time: string | null; end_time: string | null }, startMs: number | null): PrepPart {
  const bySlot = new Map<string, Map<string, Acc>>(), all = new Map<string, Acc>(), opts = new Map<string, number>()
  let units = 0
  const add = (m: Map<string, Acc>, dish: string, qty: number, options: string[], when: 'ahead' | 'atMarket' | null) => {
    const a = m.get(dish) ?? { total: 0, ahead: 0, atMarket: 0, combos: new Map(), options: new Map() }
    a.total += qty
    if (when === 'ahead') a.ahead += qty; else if (when === 'atMarket') a.atMarket += qty
    const k = comboKey(options)
    const c = a.combos.get(k) ?? { options: k ? k.split(' + ') : [], count: 0 }
    c.count += qty; a.combos.set(k, c)
    for (const o of new Set(options)) a.options.set(o, (a.options.get(o) ?? 0) + qty)
    m.set(dish, a)
  }
  for (const o of orders) {
    const when = whenPlaced(o, startMs)
    for (const l of orderLines(o, { withNotes: false })) {
      const sk = l.slot ?? ''
      if (!bySlot.has(sk)) bySlot.set(sk, new Map())
      add(bySlot.get(sk)!, l.dish, l.qty, l.options, when)
      add(all, l.dish, l.qty, l.options, when)
      for (const op of new Set(l.options)) opts.set(op, (opts.get(op) ?? 0) + l.qty)
      units += l.qty
    }
  }
  const order = (s: string) => (s === '' ? Number.POSITIVE_INFINITY : eventTimeMins(market.start_time, market.end_time, s) ?? Number.POSITIVE_INFINITY)
  const slots = [...bySlot.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]))
    .map(([s, m]) => { const dishes = toDishes(m); return { slot: s || null, units: dishes.reduce((n, d) => n + d.total, 0), dishes } })
  return { orders: orders.length, units, slots, dishes: toDishes(all), options: sortedOptions(opts) }
}

/** 🔴 THE PREP SUMMARY of one market. `startMs` = its start instant (lib/forecast/markets.ts marketStart), null without one. */
export function buildPrep(market: { start_time: string | null; end_time: string | null }, orders: PrepOrder[], opts: { startMs: number | null; withNotes: boolean }): Prep {
  const counted = orders.filter(o => (COUNTED_STATUSES as readonly string[]).includes(o.status))
  const pending = orders.filter(o => o.status === PENDING_STATUS)
  const main = part(counted, market, opts.startMs)
  let notes: PrepNote[] | null = null
  if (opts.withNotes) {
    notes = []
    for (const o of [...counted, ...pending]) {
      for (const l of orderLines(o, { withNotes: true })) if (l.note) notes.push({ slot: l.slot, dish: l.dish, options: l.options, note: l.note, kind: 'line' })
      const on = typeof o.notes === 'string' && o.notes.trim() ? o.notes.trim() : null
      if (on) notes.push({ slot: slotOf(o), dish: null, options: [], note: on, kind: 'order' })
    }
  }
  const whens = counted.map(o => whenPlaced(o, opts.startMs))
  return {
    ...main,
    counts: { counted: counted.length, pending: pending.length, asap: counted.filter(o => slotOf(o) == null).length,
      ahead: whens.filter(w => w === 'ahead').length, atMarket: whens.filter(w => w === 'atMarket').length },
    pending: part(pending, market, opts.startMs),
    notes,
  }
}
