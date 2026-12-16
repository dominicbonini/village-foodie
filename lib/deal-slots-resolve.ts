// lib/deal-slots-resolve.ts — deals-1 (15 December 2026, docs/deals-1-report.md): a deal's slots against the truck's
// own categories, sub-categories and dishes. Pure — the menu route, the manage route and both order-creation routes pass in the
// rows they already read (or read them through `loadDealCatalog`). The browser never imports this file.
//
// 🔴 A CHOICE WHOSE CATEGORY OR SUB-CATEGORY HAS BEEN DELETED HIDES THE DEAL; IT IS NEVER SILENTLY CHANGED.
// Categories and sub-categories are soft-deleted (is_active = false), so a choice pointing at one is "gone": the menu route leaves
// the deal out (like a slot with nothing in stock), Manage shows the existing stock warning naming it, and an order naming the
// deal is refused. The deal's stored choices are never rewritten.

import {
  type DealSlotColumns, type ResolvedDealChoice, type ClientDealSlot, type StoredDealChoice,
  storedSlotDefs, expectedPickKeys,
} from './deal-slots'

export interface CatRow { id: string; name: string; slug?: string | null; is_active?: boolean | null }
export interface SubRow { id: string; category_id: string; name: string; is_active?: boolean | null }
export interface ItemRow {
  /** delivery-6: needed to match a single-dish choice; a row without it never fills one (the deal stays hidden — fail safe). */
  id?: string
  name: string
  category_id: string | null
  subcategory_id?: string | null
  is_active?: boolean | null
  is_available?: boolean | null
  stock_count?: number | null
}

export interface ResolvedSlot {
  qty: number
  choices: (ResolvedDealChoice & { category_id: string })[]
  /** The first deleted (inactive or missing) choice, for the warning — null when every choice is live. */
  gone: { category: string; subcategory?: string | null; item?: string | null } | null
}

/** The category a slot_N_category names: by slug (what every editor has written), else — for rows older than slugs — by name. */
function categoryOfSlug(value: string, cats: CatRow[]): CatRow | undefined {
  return cats.find(c => c.slug === value) ?? cats.find(c => c.name?.toLowerCase() === value?.toLowerCase())
}

/**
 * Every used slot of a deal, resolved (deals-1b: one path for every deal).
 *   • choices set, and slot_N_category is the slug of the FIRST choice's category (what this editor writes) → the choices;
 *   • choices NULL (a slot saved by the still-deployed editor, which knows only slot_N_category) → [{that category}];
 *   • choices set, but slot_N_category names ANOTHER category of the truck → the still-deployed editor re-pointed the slot and could
 *     not clear its choices, so slot_N_category wins: [{that category}];
 *   • choices set and slot_N_category names no category (a renamed category changed its slug) → the choices.
 * Categories / sub-categories must include inactive rows to name what's gone (the menu route passes live ones only, where a
 * deleted category simply isn't found — the deal is hidden either way).
 */
export function resolveDealSlots(bundle: DealSlotColumns, cats: CatRow[], subs: SubRow[], items: ItemRow[] = []): ResolvedSlot[] {
  return storedSlotDefs(bundle).map(def => {
    let stored: StoredDealChoice[] = def.choices ?? []
    let gone: ResolvedSlot['gone'] = null
    const named = categoryOfSlug(def.category, cats)
    const first = def.choices?.[0] ? cats.find(c => c.id === def.choices![0].category_id) : undefined
    const repointed = !!def.choices && !!named && !(first && first.slug === def.category) && named.id !== first?.id
    if (!def.choices || def.choices.length === 0 || repointed) {
      if (named) stored = [{ category_id: named.id }]
      else gone = { category: def.category }
    }
    const choices: ResolvedSlot['choices'] = []
    for (const ch of stored) {
      // delivery-6: a single dish, by id. Deleted (inactive or missing — `items` must hold the truck's dishes, inactive ones too where
      // the deal must be NAMED; the menu route passes live ones only) or in a deleted category → gone, exactly like a deleted category.
      if (ch.item_id) {
        const it = items.find(i => i.id === ch.item_id)
        const icat = cats.find(c => c.id === (it?.category_id ?? ch.category_id))
        if (!it || it.is_active === false || !icat || icat.is_active === false) {
          gone ??= { category: icat?.name ?? '?', item: it?.name ?? '?' }
          continue
        }
        choices.push({ category: icat.name, category_id: icat.id, item_id: it.id!, item: it.name })
        continue
      }
      const cat = cats.find(c => c.id === ch.category_id)
      const sub = ch.subcategory_id ? subs.find(s => s.id === ch.subcategory_id) : null
      const catLive = !!cat && cat.is_active !== false
      const subLive = !ch.subcategory_id || (!!sub && sub.is_active !== false && sub.category_id === ch.category_id)
      if (!catLive || !subLive) {
        gone ??= { category: cat?.name ?? '?', subcategory: ch.subcategory_id ? (sub?.name ?? '?') : null }
        continue
      }
      choices.push(ch.subcategory_id
        ? { category: cat!.name, category_id: cat!.id, subcategory_id: sub!.id, subcategory: sub!.name }
        : { category: cat!.name, category_id: cat!.id })
    }
    if (choices.length === 0 && !gone) gone = { category: def.category }
    return { qty: def.qty, choices, gone }
  })
}

/** The browser's view of a deal's slots (`bundles[].deal_slots`). */
export function clientDealSlots(slots: ResolvedSlot[]): ClientDealSlot[] {
  return slots.map(s => ({ qty: s.qty, choices: s.choices.map(c => ({ ...c })) }))
}

export function itemFitsResolved(item: ItemRow, slot: ResolvedSlot): boolean {
  return slot.choices.some(c => (c.item_id
    ? !!item.id && item.id === c.item_id   // delivery-6: a single dish, by id only
    : item.category_id === c.category_id && (!c.subcategory_id || (item.subcategory_id ?? null) === c.subcategory_id)))
}

/**
 * The slot that keeps this deal off the menu, or null. A slot is unavailable when it has no live dish that is available and in
 * stock, or when every such dish has a count and together they can't fill its quantity. With quantity 1 this is exactly the
 * legacy rule ("at least one available item").
 */
export function unavailableSlot(slots: ResolvedSlot[], items: ItemRow[]): { slot: ResolvedSlot; reason: 'gone' | 'stock' } | null {
  for (const s of slots) {
    if (s.gone) return { slot: s, reason: 'gone' }
    const live = items.filter(i => i.is_active !== false && itemFitsResolved(i, s) && i.is_available && (i.stock_count == null || i.stock_count > 0))
    if (live.length === 0) return { slot: s, reason: 'stock' }
    if (s.qty > 1 && live.every(i => i.stock_count != null) && live.reduce((n, i) => n + Number(i.stock_count), 0) < s.qty) return { slot: s, reason: 'stock' }
  }
  return null
}

/** The words for a slot in a warning: its first deleted choice, or its choices ("Sides › Chips"). Joined with ", " — the
 *  warning sentence (manageApi.stockWarning) quotes it as a name. */
export function warningName(slot: ResolvedSlot, sep = ' › '): string {
  if (slot.gone) return slot.gone.item ? slot.gone.item : slot.gone.subcategory ? `${slot.gone.category}${sep}${slot.gone.subcategory}` : slot.gone.category
  return slot.choices.map(c => (c.item ? c.item : c.subcategory ? `${c.category}${sep}${c.subcategory}` : c.category)).join(', ')
}

// ── THE SERVER'S CHECK OF AN ORDER'S DEAL PICKS ───────────────────────────────────────────────────────────────
export interface DealPickRefusal { deal: string; reason: 'gone' | 'keys' | 'dish' }

/**
 * EVERY deal on an order (deals-1b: no legacy exemption): the picks must be exactly the slot's quantity (keys "0", "0.01", …), each a
 * live dish of this truck from the slot's choices, and modifiers / notes may only sit on those keys. A deal whose name is no deal of
 * this truck is left to repriceOrder (the customer path refuses it as unresolved; the dashboard asks the operator to acknowledge
 * it). `skip` lets the edit path leave a deal that is already on the order alone.
 */
export function checkDealPicks(
  deals: unknown,
  bundles: (DealSlotColumns & { name: string })[],
  cats: CatRow[],
  subs: SubRow[],
  items: ItemRow[],
  skip?: (deal: Record<string, unknown>, index: number) => boolean,
): DealPickRefusal | null {
  if (!Array.isArray(deals)) return null
  for (let i = 0; i < deals.length; i++) {
    const d = deals[i] as Record<string, unknown> | null
    if (!d || typeof d !== 'object') continue
    if (skip?.(d, i)) continue
    const name = String(d.name ?? '')
    const bundle = bundles.find(b => b.name === name)
    if (!bundle) continue
    const slots = resolveDealSlots(bundle, cats, subs, items)
    if (slots.some(s => s.gone)) return { deal: name, reason: 'gone' }
    const expected = expectedPickKeys(slots.map(s => s.qty))
    const picks = (d.slots && typeof d.slots === 'object') ? d.slots as Record<string, unknown> : {}
    const keys = Object.keys(picks)
    if (keys.length !== expected.length || !expected.every(k => keys.includes(k))) return { deal: name, reason: 'keys' }
    for (const side of ['slotModifiers', 'slotNotes'] as const) {
      const extra = d[side] && typeof d[side] === 'object' ? Object.keys(d[side] as object) : []
      if (extra.some(k => !expected.includes(k))) return { deal: name, reason: 'keys' }
    }
    for (const k of expected) {
      const dish = typeof picks[k] === 'string' ? (picks[k] as string) : ''
      const slot = slots[Number(k.split('.')[0])]
      if (!dish || !slot || !items.some(it => it.name === dish && it.is_active !== false && itemFitsResolved(it, slot))) return { deal: name, reason: 'dish' }
    }
  }
  return null
}

/** Reads what checkDealPicks needs — only when an order carries a deal. Every category / sub-category, active or not (a deleted
 *  one must be recognised as gone, not as unknown). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadDealCatalog(supabase: any, truckId: string): Promise<{ bundles: (DealSlotColumns & { name: string })[]; cats: CatRow[]; subs: SubRow[]; items: ItemRow[] }> {
  const [b, c, s, i] = await Promise.all([
    supabase.from('bundles_db').select('*').eq('truck_id', truckId),
    supabase.from('menu_categories').select('id, name, slug, is_active').eq('truck_id', truckId),
    supabase.from('menu_subcategories').select('id, category_id, name, is_active').eq('truck_id', truckId),
    supabase.from('menu_items_db').select('id, name, category_id, subcategory_id, is_active').eq('truck_id', truckId).eq('is_active', true),
  ])
  // Fail closed: an order with a deal is not accepted on a catalogue that could not be read.
  const err = b.error || c.error || s.error || i.error
  if (err) throw new Error(`deal catalogue: ${err.message ?? err}`)
  return { bundles: b.data || [], cats: c.data || [], subs: s.data || [], items: i.data || [] }
}
