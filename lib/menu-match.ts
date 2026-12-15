// lib/menu-match.ts — menu-import-pages-1 (14 December 2026, docs/menu-import-pages-1-report.md).
//
// ONE place that decides when two dish names, or two category names, are "the same" — used by the extraction (the same
// dish on two pages becomes one item; a category is put under the truck's existing one) and by Manage's review (a dish
// already on the menu is left out). Pure, no I/O: the browser and the server import the same functions.
//
// DISH NAMES — dishKey: case, accents, punctuation, emoji and dietary markers are ignored.
//   "Margherita (V)" = "margherita" = "MARGHERITA 🌱" = "Margherita V"; "Pollo & Funghi" = "Pollo and Funghi";
//   "Crème Brûlée" = "Creme Brulee". A bracket is dropped ONLY when everything in it is a marker ("(V)", "(VG, GF)",
//   "[vegan]"), so "Pizza (12 inch)" and "Pizza (9 inch)" stay two dishes. A trailing bare marker ("Margherita V") is
//   dropped only when a name is left. Plurals are NOT folded for dishes ("Wings" ≠ "Wing").
// CATEGORY NAMES — categoryKey: the same, plus each word's plural "s" folded ("Pizzas" = "Pizza", "Dips & Sauces" =
//   "Dip and Sauce", "Side Dishes" = "Side Dish"), so a menu that prints "PIZZAS" lands in the truck's "Pizza".

const MARKER_WORDS = new Set([
  'v', 'vg', 've', 'veg', 'vegan', 'veggie', 'vegetarian', 'gf', 'gluten', 'free', 'df', 'dairy', 'n', 'nut', 'nuts', 'contains',
  'h', 'halal', 'k', 'kosher', 'spicy', 'hot', 'mild', 'new', 'pb', 'plant', 'based', 'lf', 'sf', 'nf',
])
/** Bare markers that may trail a name ("Margherita V"). Kept to the unambiguous short labels. */
const TRAILING_MARKERS = new Set(['v', 'vg', 've', 'gf', 'df', 'n', 'h', 'pb', 'nf'])

function fold(s: string): string {
  return String(s ?? '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')      // accents
    .replace(/\p{Extended_Pictographic}|️|‍/gu, ' ') // emoji (🌶, 🌱) and their joiners
    .toLowerCase()
    .replace(/&/g, ' and ')
}
const words = (s: string) => s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean)

function dropMarkerBrackets(s: string): string {
  return s.replace(/[([{]([^)\]}]*)[)\]}]/g, (whole, inner: string) => {
    const w = words(inner)
    return w.length > 0 && w.every(x => MARKER_WORDS.has(x)) ? ' ' : ` ${inner} `
  })
}

/** The identity of a dish name. Empty for an empty name (never matches anything — see sameDish). */
export function dishKey(name: string | null | undefined): string {
  const w = words(dropMarkerBrackets(fold(name ?? '')))
  while (w.length > 1 && TRAILING_MARKERS.has(w[w.length - 1])) w.pop()
  return w.join(' ')
}

/** The identity of a category name: dishKey's folding plus each word's plural "s". */
export function categoryKey(name: string | null | undefined): string {
  return words(dropMarkerBrackets(fold(name ?? '')))
    .map(x => (x.length > 4 && /(ss|x|z|ch|sh)es$/.test(x) ? x.slice(0, -2) : x.length > 3 && x.endsWith('s') && !x.endsWith('ss') ? x.slice(0, -1) : x))
    .join(' ')
}

export const sameDish = (a: string, b: string) => { const k = dishKey(a); return k !== '' && k === dishKey(b) }

type ExtractedItem = {
  name: string; category: string; price: number; price_missing?: boolean; description?: string
  allergens?: string[]; dietary?: string[]; modifierGroups?: unknown[]; [k: string]: unknown
}

/**
 * Puts each extracted category under the truck's existing category with the same categoryKey (its exact stored name),
 * and folds extracted categories that differ only by case, spacing, accents or plural into one. Items move with their
 * category. Every item's category ends up in `categories` (commit-menu drops an item whose category does not resolve).
 */
export function canonicaliseCategories<T extends { categories: string[]; items: ExtractedItem[] }>(ext: T, existingNames: string[]): T {
  const byKey = new Map<string, string>()
  for (const n of existingNames) { const k = categoryKey(n); if (k && !byKey.has(k)) byKey.set(k, n) }
  const canon = (n: string) => {
    const k = categoryKey(n)
    if (!k) return n
    const hit = byKey.get(k)
    if (hit) return hit
    byKey.set(k, n)
    return n
  }
  const categories: string[] = []
  const add = (c: string) => { if (!categories.includes(c)) categories.push(c) }
  for (const c of ext.categories || []) if (String(c).trim()) add(canon(String(c)))
  const items = (ext.items || []).map(it => {
    const category = canon(String(it.category ?? ''))
    if (category.trim()) add(category)
    return category === it.category ? it : { ...it, category }
  })
  return { ...ext, categories, items }
}

/**
 * The same dish twice in one extraction (the same dishKey under the same categoryKey) becomes one item — the usual
 * case is a dish printed on two pages. Merged only when the prices agree, or one of them is missing: two different
 * prices under one name are left for the operator to see. The first keeps its place; a missing price, description,
 * allergens and dietary labels are filled from the later copy.
 */
export function mergeRepeatedDishes<T extends { items: ExtractedItem[] }>(ext: T): { extraction: T; merged: number } {
  const out: ExtractedItem[] = []
  const at = new Map<string, number>()
  let merged = 0
  for (const it of ext.items || []) {
    const key = `${categoryKey(it.category)}\u0000${dishKey(it.name)}`
    const i = dishKey(it.name) ? at.get(key) : undefined
    if (i === undefined) { if (dishKey(it.name)) at.set(key, out.length); out.push(it); continue }
    const first = out[i]
    const p1 = Number(first.price) || 0, p2 = Number(it.price) || 0
    if (p1 > 0 && p2 > 0 && Math.abs(p1 - p2) > 0.005) { out.push(it); continue }
    const union = (a?: string[], b?: string[]) => [...new Set([...(a || []), ...(b || [])])]
    out[i] = {
      ...first,
      ...(p1 > 0 ? {} : { price: p2, price_missing: !(p2 > 0) }),
      description: (first.description && String(first.description).length >= String(it.description ?? '').length) ? first.description : it.description,
      allergens: union(first.allergens, it.allergens),
      dietary: union(first.dietary, it.dietary),
      ...(first.modifierGroups?.length ? {} : it.modifierGroups?.length ? { modifierGroups: it.modifierGroups } : {}),
    }
    merged++
  }
  return { extraction: { ...ext, items: out }, merged }
}

/** A dish already on the truck's menu that an extracted item matches: same dishKey, and the same (or matching)
 *  category by categoryKey. null when there is none. */
export function findExistingDish<E extends { name: string; category: string }>(
  item: { name: string; category: string }, existing: E[],
): E | null {
  const dk = dishKey(item.name)
  if (!dk) return null
  const ck = categoryKey(item.category)
  return existing.find(e => dishKey(e.name) === dk && categoryKey(e.category) === ck) ?? null
}

// ── menu-import-pages-1 (Q2, 15 December 2026): A CLOSE NAME IS LABELLED, NEVER MATCHED ─────────────────────────────────────────
// Exact matching (above) stays the only thing that leaves a dish out. A dish that is NOT the same but whose name is close to one on
// the menu, in the same category, is kept ticked as new and labelled "Similar to {name} on your menu" so the operator can untick it.
// Nothing is ever merged on this basis. "Close" (on the dish keys, spaces removed; each side at least 4 letters):
//   • one is the start of the other and at least half its length — "Napoli" / "Napolitano", "Roma" / "Romana"
//     ("Chips" / "Chips & Cheese" is under half: not close);
//   • the same words in another order — "Pizza Nutella" / "Nutella Pizza";
//   • at most a quarter of the letters differ (edit distance) — "Ham & Mushroom" / "Ham & Shroom", "Pepperoni" / "Peperoni".
// The closest one wins (the highest score); ties keep the menu's order.

function editDistance(a: string, b: string): number {
  if (a === b) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

/** How close two dish names are, 0 (not close) to 1; 0 for the same dish (that is findExistingDish's job). */
export function dishCloseness(a: string, b: string): number {
  const ka = dishKey(a), kb = dishKey(b)
  if (!ka || !kb || ka === kb) return 0
  const ca = ka.replace(/ /g, ''), cb = kb.replace(/ /g, '')
  if (ca.length < 4 || cb.length < 4) return 0
  if (ca === cb) return 1                                             // only the spacing differs
  const [short, long] = ca.length <= cb.length ? [ca, cb] : [cb, ca]
  let score = 0
  if (long.startsWith(short) && short.length / long.length >= 0.5) score = Math.max(score, short.length / long.length)
  if ([...ka.split(' ')].sort().join(' ') === [...kb.split(' ')].sort().join(' ')) score = Math.max(score, 0.95)
  const ratio = 1 - editDistance(ca, cb) / long.length
  if (ratio >= 0.75) score = Math.max(score, ratio)
  return score
}

/** The dish on the menu, in the same or matching category, whose name is closest to this one — or null when none is close. */
export function findSimilarDish<E extends { name: string; category: string }>(
  item: { name: string; category: string }, existing: E[],
): E | null {
  const ck = categoryKey(item.category)
  let best: E | null = null, bestScore = 0
  for (const e of existing) {
    if (categoryKey(e.category) !== ck) continue
    const s = dishCloseness(item.name, e.name)
    if (s > bestScore) { best = e; bestScore = s }
  }
  return best
}
