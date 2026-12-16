// lib/deal-slots.ts — deals-1 (15 December 2026, docs/deals-1-report.md): DEAL SLOTS WITH A QUANTITY AND SUB-CATEGORIES.
// Pure (no imports, no I/O): the browser (DealsModal, Manage › Deals, every display) and the server (menu route, manage route,
// order validation) share it.
//
// 🔴 THE STORAGE RULE — ONE KEY PER PICK, SO NOTHING THAT COUNTS HAD TO CHANGE.
// An order's deal is { name, price, slots: {key → dish}, slotModifiers: {key → [...]}, slotNotes: {key → note} }. Before deals-1 a
// slot held one dish under key "0", "1", … (its position among the deal's USED slots). A slot with a quantity now stores each of
// its picks under its own key: the first pick keeps the old key ("2"), the others are "2.01", "2.02", … (two digits, so a plain
// string sort and Postgres' jsonb order both keep a slot's picks together and in order). Every reader that counts dishes — stock,
// option stock, kitchen capacity, the forecast, the tax split, the till records — already iterates the values, so a quantity-4
// slot counts 4 with no change. A deal with no quantity has exactly the keys it always had, so old orders are byte-identical.
//
// 🔴 THE DEAL RULE — ONE CODE PATH FOR EVERY DEAL (deals-1b, 16 December 2026, docs/deals-1b-report.md).
// Every deal's slots are its chosen categories / sub-categories (bundles_db.slot_N_choices) with a quantity (slot_N_qty, migration
// 20261170); migration 20261171 gave every existing deal its choices. A used slot whose choices are NULL (one saved later by the
// still-deployed editor, which knows only slot_N_category) is read as [{the category whose slug is slot_N_category}] — see
// lib/deal-slots-resolve.ts. There is no "legacy deal" path any more; old ORDERS (one key per slot) still display exactly as before.

export const MAX_SLOT_QTY = 20
export const SLOT_NUMBERS = [1, 2, 3, 4, 5, 6] as const

/** A stored choice (bundles_db.slot_N_choices[]): a whole category (sub-categories added later included), one sub-category, or
 *  (delivery-6, 16 December 2026) one dish — { category_id, subcategory_id when the dish has one, item_id }. A dish choice is
 *  matched by item_id only; its category_id / subcategory_id record where it sat, and slot_N_category is its category's slug. */
export interface StoredDealChoice { category_id: string; subcategory_id?: string | null; item_id?: string | null }

/** A choice as the menu route sends it to a browser: resolved to names (the screens match menu items by category name). */
export interface ResolvedDealChoice {
  category: string
  category_id?: string
  subcategory_id?: string | null
  subcategory?: string | null
  /** delivery-6: a single dish — its id and its name (the slot's label reads the name). */
  item_id?: string | null
  item?: string | null
}

/** One USED slot of a deal as the menu route sends it (`bundles[].deal_slots`, in slot order). */
export interface ClientDealSlot { qty: number; choices: ResolvedDealChoice[] }

/** The bundles_db columns this module reads. Every field optional: a row from before 20261170 simply has none of the new ones. */
export type DealSlotColumns = {
  [K in `slot_${1 | 2 | 3 | 4 | 5 | 6}_category`]?: string | null
} & {
  [K in `slot_${1 | 2 | 3 | 4 | 5 | 6}_qty`]?: number | null
} & {
  [K in `slot_${1 | 2 | 3 | 4 | 5 | 6}_choices`]?: unknown
}

export function clampQty(n: unknown): number {
  const v = Math.round(Number(n))
  if (!Number.isFinite(v) || v < 1) return 1
  return Math.min(MAX_SLOT_QTY, v)
}

/** A stored choices value, cleaned: only objects with a string category_id. null when absent or not an array. */
export function parseChoices(raw: unknown): StoredDealChoice[] | null {
  if (!Array.isArray(raw)) return null
  const out: StoredDealChoice[] = []
  for (const c of raw) {
    if (!c || typeof c !== 'object') continue
    const cat = (c as Record<string, unknown>).category_id
    const sub = (c as Record<string, unknown>).subcategory_id
    const item = (c as Record<string, unknown>).item_id
    if (typeof cat !== 'string' || !cat) continue
    const one: StoredDealChoice = typeof sub === 'string' && sub ? { category_id: cat, subcategory_id: sub } : { category_id: cat }
    if (typeof item === 'string' && item) one.item_id = item
    out.push(one)
  }
  return out
}

/** The deal's USED slots in order — a slot is used when slot_N_category is set (the deployed code's rule, kept). */
export interface StoredSlotDef { n: number; index: number; qty: number; category: string; choices: StoredDealChoice[] | null }
export function storedSlotDefs(b: DealSlotColumns): StoredSlotDef[] {
  const out: StoredSlotDef[] = []
  for (const n of SLOT_NUMBERS) {
    const category = b[`slot_${n}_category`]
    if (!category) continue
    out.push({ n, index: out.length, qty: clampQty(b[`slot_${n}_qty`] ?? 1), category, choices: parseChoices(b[`slot_${n}_choices`]) })
  }
  return out
}

// ── PICK KEYS ─────────────────────────────────────────────────────────────────────────────────────────────────
/** The key of pick `pick` (0-based) of the slot at position `slot` (0-based, among used slots). Pick 0 keeps the old key. */
export function pickKey(slot: number, pick: number): string {
  return pick === 0 ? String(slot) : `${slot}.${String(pick).padStart(2, '0')}`
}
/** "2" → {slot 2, pick 0}; "2.03" → {slot 2, pick 3}. null for any other key (an old row may use other keys). */
export function parsePickKey(key: string): { slot: number; pick: number } | null {
  const m = /^(\d+)(?:\.(\d{2}))?$/.exec(key)
  if (!m) return null
  return { slot: Number(m[1]), pick: m[2] ? Number(m[2]) : 0 }
}
/** Every key a deal with these quantities must carry, slot by slot. */
export function expectedPickKeys(qtys: number[]): string[] {
  return qtys.flatMap((q, slot) => Array.from({ length: q }, (_, pick) => pickKey(slot, pick)))
}
/** A stored deal's slot keys in display order: by slot, then pick. A row with any key that is not a pick key keeps its own
 *  order (exactly what every display did before), so nothing old is re-ordered. */
export function orderedPickKeys(slots: Record<string, unknown> | null | undefined): string[] {
  const keys = Object.keys(slots || {})
  const parsed = keys.map(k => parsePickKey(k))
  if (parsed.some(p => p === null)) return keys
  return keys
    .map((k, i) => ({ k, p: parsed[i]! }))
    .sort((a, b) => a.p.slot - b.p.slot || a.p.pick - b.p.pick)
    .map(x => x.k)
}

// ── DISPLAY GROUPS ────────────────────────────────────────────────────────────────────────────────────────────
type Mod = { name: string; price?: number | string | null; [k: string]: unknown }
export interface DealPickGroup<M extends Mod = Mod> {
  /** The first pick's key (React key, modifier/note lookups). */
  key: string
  keys: string[]
  name: string
  count: number
  mods: M[]
  note?: string
}
/**
 * A stored deal's picks for display: in slot order, with the SAME dish picked more than once in the SAME slot, with the same
 * options and the same note, shown once with a count ("4× Margherita"). Picks of different slots are never merged, so a deal
 * from before deals-1 (one pick per slot) gives one group per slot with count 1 — every display stays as it was.
 */
export function groupDealPicks<M extends Mod = Mod>(deal: {
  slots?: Record<string, unknown> | null
  slotModifiers?: Record<string, M[] | undefined> | null
  slotNotes?: Record<string, string | undefined> | null
}): DealPickGroup<M>[] {
  const slots = deal.slots || {}
  const out: DealPickGroup<M>[] = []
  const slotOf: (number | null)[] = []   // out[i]'s slot
  for (const key of orderedPickKeys(slots)) {
    const raw = slots[key]
    if (!raw) continue
    const name = String(raw)
    const mods = ((deal.slotModifiers || {})[key] || []) as M[]
    const note = (deal.slotNotes || {})[key] || undefined
    const slot = parsePickKey(key)?.slot ?? null
    // The same dish with the same options and note, anywhere earlier IN THE SAME SLOT, takes this pick ("Margherita, Pepperoni,
    // Margherita" → "2× Margherita, Pepperoni"). Never across slots, never for a key that is not a pick key — so a deal from before
    // (one pick per slot) gives exactly one line per slot, as it always did.
    const i = slot === null ? -1 : out.findIndex((g, j) => slotOf[j] === slot && g.name === name && (g.note || '') === (note || '') && sameMods(g.mods, mods))
    if (i >= 0) {
      out[i].count += 1
      out[i].keys.push(key)
    } else {
      out.push({ key, keys: [key], name, count: 1, mods, note })
      slotOf.push(slot)
    }
  }
  return out
}
function sameMods(a: Mod[], b: Mod[]): boolean {
  if (a.length !== b.length) return false
  return a.every((m, i) => m.name === b[i].name && Number(m.price ?? 0) === Number(b[i].price ?? 0))
}

// ── MATCHING A DISH TO A SLOT ─────────────────────────────────────────────────────────────────────────────────
/** Does a menu item fill a resolved choice? By category ID when both sides carry one (the menu route sends `category_id` on every
 *  item and every choice since deals-1b), so two words, a hyphen or a renamed category never matter; by category name only for
 *  a payload without ids. The sub-category is always by id. */
export function itemMatchesChoices(item: { id?: string | null; name?: string | null; category?: string | null; category_id?: string | null; subcategory_id?: string | null }, choices: ResolvedDealChoice[]): boolean {
  return choices.some(c => (c.item_id
    // delivery-6: a single dish — by id where the menu sends one (the dashboard), else by its name in its category (the customer
    // menu carries no item ids). The server checks every pick by id (lib/deal-slots-resolve.ts itemFitsResolved).
    ? (item.id ? item.id === c.item_id : (!!c.item && item.name === c.item && (!c.category_id || !item.category_id || item.category_id === c.category_id)))
    : (item.category_id && c.category_id ? item.category_id === c.category_id : (item.category ?? '') === c.category)
      && (!c.subcategory_id || (item.subcategory_id ?? null) === c.subcategory_id)))
}

/** How a deal's slot reads ("Pizza, Pasta or Panini"; a sub-category as "Sides › Chips" through `subLabel`). */
// Intl.ListFormat through a local constructor type: some harnesses compile this file with an older `lib` (no ES2021.Intl), where the
// global's type is missing although every runtime the app supports has it.
type ListFormatCtor = new (locale: string, opts: { type: 'conjunction' | 'disjunction'; style: 'long' }) => { format(list: string[]): string }
const ListFormat = (Intl as unknown as { ListFormat: ListFormatCtor }).ListFormat

export function slotLabel(
  choices: { category: string; subcategory?: string | null; item?: string | null }[],
  locale: string,
  subLabel: (category: string, sub: string) => string,
): string {
  // delivery-6: a single dish reads as its own name ("Mozzarella fritta"; several: "Lasagne or Carbonara").
  const names = choices.map(c => (c.item ? c.item : c.subcategory ? subLabel(c.category, c.subcategory) : c.category))
  if (names.length <= 1) return names[0] ?? ''
  try {
    return new ListFormat(locale, { type: 'disjunction', style: 'long' }).format(names)
  } catch {
    return new ListFormat('en', { type: 'disjunction', style: 'long' }).format(names)
  }
}

/** A list joined with "and" in the page's language — the summary's parts. */
export function andList(parts: string[], locale: string): string {
  if (parts.length <= 1) return parts[0] ?? ''
  try { return new ListFormat(locale, { type: 'conjunction', style: 'long' }).format(parts) }
  catch { return parts.join(', ') }
}

/** The client's view of a bundle's slots: the menu route's `deal_slots` (every deal has them since deals-1b). A payload without
 *  them (a page loaded from the menu route before this code was deployed) gives slots with no choices: nothing fits, so the deal
 *  can't be applied there — the server would refuse picks it can't place anyway. */
export interface UiSlot {
  index: number
  qty: number
  choices: ResolvedDealChoice[]
}
export function uiSlotsOf(bundle: DealSlotColumns & { deal_slots?: ClientDealSlot[] | null }): UiSlot[] {
  if (Array.isArray(bundle.deal_slots)) {
    return bundle.deal_slots.map((s, index) => ({ index, qty: clampQty(s.qty), choices: s.choices || [] }))
  }
  return storedSlotDefs(bundle).map(s => ({ index: s.index, qty: clampQty(s.qty), choices: [] }))
}
/** Does this menu item fill this UI slot? By the slot's choices (category name + sub-category id, as the menu route sends items). */
export function itemFitsUiSlot(item: { id?: string | null; name?: string | null; category?: string | null; category_id?: string | null; subcategory_id?: string | null }, slot: UiSlot): boolean {
  return itemMatchesChoices(item, slot.choices)
}

/** How many of this deal the basket could fill on its own (each slot needs `qty` units from its own choices). */
export function maxDealsFromBasket(
  slots: UiSlot[],
  basket: { name: string; quantity: number }[],
  menuItems: { name: string; category?: string | null; category_id?: string | null; subcategory_id?: string | null }[],
): number {
  if (!slots.length) return 0
  return Math.min(...slots.map(s => {
    const units = basket.reduce((n, b) => {
      const m = menuItems.find(i => i.name === b.name)
      return m && itemFitsUiSlot(m, s) ? n + (Number(b.quantity) || 0) : n
    }, 0)
    return Math.floor(units / s.qty)
  }))
}
