// lib/loyalty/free-item.ts — loyalty-rewards-1 (29 December 2026, docs/loyalty-rewards-1-report.md): WHICH ITEM A "FREE ITEM" REWARD
// MAKES FREE. Pure (no React, no server imports): the customer checkout, + Add order and the server all call these, so the three can
// never disagree about which line is free or how much comes off.
//
// The rule (Dominic's brief, board 2j):
//   • Only items the reward covers (the categories and items ticked when it was earned), never a line inside a meal deal, never a line an
//     operator priced by hand.
//   • Each line is valued as charged at that event (festival prices) with its chosen size: the dish's price plus the options it HAD to
//     pick one of (a required, pick-one group such as Size or Base). Extras and toppings (any other option) stay charged.
//   • The line that saves the most wins: saving = that value, or the cap when the cap is lower. A tie goes to the dearer item, then to the
//     line first in the basket.
//   • ONE free item per order, even with two of the same dish (one unit of that line).
//   • Nothing covered left on the menu at all → the reward is money off instead, up to the highest price copied when it was earned (and
//     never more than the cap).
import type { RewardTerms } from './model'

/** What a reward covers: categories (every item in them, added later too), single items, and the most it takes off (null = any price). */
export interface RewardScope { categoryIds: string[]; itemIds: string[]; capMinor: number | null }

/** The scope a reward's terms give. A loyalty-2 single-dish reward reads as a list of one. */
export function scopeOfTerms(t: Pick<RewardTerms, 'menuItemId'> & Partial<Pick<RewardTerms, 'categoryIds' | 'itemIds' | 'capMinor'>>): RewardScope {
  const cats = (t.categoryIds ?? []).filter(Boolean)
  const items = (t.itemIds ?? []).filter(Boolean)
  if (!cats.length && !items.length && t.menuItemId) items.push(t.menuItemId)
  return { categoryIds: cats, itemIds: items, capMinor: typeof t.capMinor === 'number' && t.capMinor > 0 ? t.capMinor : null }
}

/** A menu dish as the scope sees it. `visible` = on the menu and orderable now (active and not hidden). */
export interface ScopeDish { id: string; name: string; categoryId: string | null; priceMinor: number; visible: boolean }

/** The dishes a scope covers (in menu order). Hidden ones are left out unless `includeHidden`. */
export function coveredDishes(menu: ScopeDish[], scope: RewardScope, includeHidden = false): ScopeDish[] {
  const cats = new Set(scope.categoryIds), items = new Set(scope.itemIds)
  return menu.filter(d => (includeHidden || d.visible) && (items.has(d.id) || (!!d.categoryId && cats.has(d.categoryId))))
}

/** The highest price among the dishes covered now (what a reward copies when it is earned): 0 when none. */
export const highestPriceMinor = (dishes: Pick<ScopeDish, 'priceMinor'>[]): number => dishes.reduce((m, d) => Math.max(m, Math.max(0, Math.round(d.priceMinor))), 0)

/** A basket line as the rule sees it. `itemMinor` = the dish at this event + its required pick-one options (size), WITHOUT extras. */
export interface PickLine {
  key: string
  name: string
  quantity: number
  itemMinor: number
  /** Part of a meal deal, or priced by hand: never free. */
  excluded?: boolean
}
export interface FreePick { key: string; name: string; itemMinor: number; savingMinor: number; capped: boolean }

/** The line whose one unit becomes free, or null when nothing covered is in the basket. `covered` = names of the dishes covered. */
export function pickFreeItem(lines: PickLine[], covered: Iterable<string>, capMinor: number | null): FreePick | null {
  const names = covered instanceof Set ? covered as Set<string> : new Set(covered)
  let best: FreePick | null = null
  for (const l of lines) {
    if (l.excluded || !(Number(l.quantity) >= 1) || !names.has(l.name)) continue
    const item = Math.max(0, Math.round(l.itemMinor))
    const saving = capMinor !== null && capMinor < item ? capMinor : item
    if (!best || saving > best.savingMinor || (saving === best.savingMinor && item > best.itemMinor)) {
      best = { key: l.key, name: l.name, itemMinor: item, savingMinor: saving, capped: saving < item }
    }
  }
  return best
}

/** The money-off amount a reward gives when nothing it covers is left on the menu: the highest price copied, never above the cap. */
export function fallbackOffMinor(valueMinor: number | null | undefined, capMinor: number | null): number {
  const v = Math.max(0, Math.round(Number(valueMinor) || 0))
  return capMinor !== null ? Math.min(v, capMinor) : v
}

/** A modifier group as the order screens carry it (lib/modifier-rules ModRuleGroup's fields that matter here). */
export interface ChoiceGroup { is_required?: boolean | null; min_choices?: number | null; max_choices?: number | null; options?: { name: string }[] | null }
/** A required, pick-one group (Size, Base…): its option is part of the item, not an extra. */
export const isChoiceGroup = (g: ChoiceGroup): boolean =>
  Number(g.max_choices) === 1 && (g.is_required === true || Number(g.min_choices) >= 1)
/** The option names of a dish that are part of the item (from its required pick-one groups). */
export function choiceOptionNames(groups: ChoiceGroup[] | null | undefined): Set<string> {
  const out = new Set<string>()
  for (const g of groups ?? []) if (isChoiceGroup(g)) for (const o of g.options ?? []) if (o?.name) out.add(o.name)
  return out
}
/** A line's value for the rule: the dish's price plus its chosen size (required pick-one options); extras left out. Minor units. */
export function lineItemMinor(dishPriceMinor: number, modifiers: { name?: unknown; priceMinor: number }[] | null | undefined, choiceNames: Set<string>): number {
  let v = Math.round(dishPriceMinor)
  for (const m of modifiers ?? []) if (typeof m.name === 'string' && choiceNames.has(m.name)) v += Math.round(m.priceMinor)
  return Math.max(0, v)
}

/** The checkout's / + Add order's reward row, from the basket:
 *  'ready'  — something covered is in the basket, or the reward covers ONE dish (Use adds it): "🎁 {reward} is ready" + Use;
 *  'add'    — nothing covered in the basket: "🎁 {reward}: add one to use it";
 *  'used'   — in use and a line is free: "Free: {item}" + Undo.
 *  (In use but nothing covered left in the basket reads as 'add' — the screen drops the use.) */
export type RewardRowState = 'ready' | 'add' | 'used'
export function rewardRowState(a: { inUse: boolean; pick: FreePick | null; singleDish: string | null }): RewardRowState {
  if (a.pick) return a.inUse ? 'used' : 'ready'
  return a.singleDish && !a.inUse ? 'ready' : 'add'
}
