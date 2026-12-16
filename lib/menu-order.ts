// lib/menu-order.ts — menu-order-1 (16 December 2026, docs/menu-order-1-report.md): THE ORDER OF A TRUCK'S DISHES, everywhere.
//
// Manage › Menu › Items is where the order is set: drag a dish within its category — or, where the category has sub-categories,
// within its own sub-category group — and every dish of that group gets sort_order 1, 2, 3, … So sort_order is a position INSIDE
// a group, not across the category. A list that shows a category flat (Add order) or several categories at once (a deal slot's
// picker) must therefore order by the group first, or the groups' 1, 2, 3 would interleave. This puts the dishes in exactly the
// order Manage shows them:
//   1. the category, in the truck's category order;
//   2. the group: dishes with no sub-category (or an unknown one) first, then each sub-category in its own order;
//   3. sort_order inside the group;
//   4. the name, to break a tie.
// /api/menu returns its items in this order, so the customer order page (list and tabs), Add order, the dashboard's Menu & Stock,
// the edit-order "Add items" list and the deal pickers all follow it without sorting again.

type Row = { name: string; category_id?: string | null; subcategory_id?: string | null; sort_order?: number | null }

export function sortMenuItemsLikeManage<T extends Row>(
  items: readonly T[],
  categories: readonly { id: string }[],
  subcategories: readonly { id: string; category_id: string; sort_order?: number | null }[],
): T[] {
  const catRank = new Map(categories.map((c, i) => [c.id, i]))
  // Each category's sub-categories by their own sort_order (stable, as groupBySubcategory sorts them).
  const subRank = new Map<string, { cat: string; rank: number }>()
  const byCat = new Map<string, { id: string; sort_order?: number | null }[]>()
  for (const s of subcategories) { const l = byCat.get(s.category_id) ?? []; l.push(s); byCat.set(s.category_id, l) }
  for (const [cat, l] of byCat) [...l].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)).forEach((s, i) => subRank.set(s.id, { cat, rank: i + 1 }))
  const groupOf = (it: T) => {
    const s = it.subcategory_id ? subRank.get(it.subcategory_id) : undefined
    return s && s.cat === it.category_id ? s.rank : 0   // no sub-category, or one of another category → the ungrouped group
  }
  const big = Number.MAX_SAFE_INTEGER
  return [...items].sort((a, b) =>
    (catRank.get(a.category_id ?? '') ?? big) - (catRank.get(b.category_id ?? '') ?? big)
    || groupOf(a) - groupOf(b)
    || (a.sort_order ?? big) - (b.sort_order ?? big)
    || a.name.localeCompare(b.name))
}
