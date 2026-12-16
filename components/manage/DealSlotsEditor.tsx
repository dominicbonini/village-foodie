'use client'
// components/manage/DealSlotsEditor.tsx — deals-1 (15 December 2026, docs/deals-1-report.md): Manage › Menu › Deals › New / Edit
// deal — the six slots. Each slot: a button that shows "— Not used —" or what the slot holds ("Pizza, Pasta or Panini", a
// sub-category as "Sides › Chips"), and a "How many" stepper (1–20, greyed while the slot is not used). The button opens
// "Slot {n} – what can they choose?": every category (bold) with its sub-categories indented beneath, each with a tick box; a
// ticked category reads "all" and its sub-categories show ticked in a lighter shade. Under the slots: "Customers choose {n} items:
// 4 Pizza, Pasta or Panini · 2 Chips".
// The page keeps the draft (six slots) and always saves its choices (deals-1b, 16 December 2026: one code path for every deal;
// app/api/manage upsert_bundle). A choice whose category or sub-category was deleted is kept as it is, named from `gone`.
// delivery-6 (16 December 2026, docs/delivery-6-report.md): SINGLE DISHES. Each category in the panel is one line, collapsed, with
// "N items ▸" on the right; opened ("Close ▾") it shows its sub-categories (each opens the same way) and its dishes, each with a tick
// box. A whole category or sub-category means all of its dishes, later ones included; a dish ticked alone means only that dish; a
// category with only some of its sub-categories or dishes ticked shows a dash. A slot only one dish can fill is "fixed": the summary
// names it as included ("… · 2 Mozzarella fritta included").

import { useState } from 'react'
import { useT, useAppLocale } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageDeals'
import '@/lib/i18n/catalog/deals'
import { Btn } from '@/components/manage/primitives'
import { MAX_SLOT_QTY, SLOT_NUMBERS, slotLabel, parseChoices, clampQty, andList, type StoredDealChoice } from '@/lib/deal-slots'

export interface DraftCategory { id: string; name: string; slug: string; sort_order?: number }
export interface DraftSubcategory { id: string; category_id: string; name: string; sort_order?: number }
/** delivery-6: the truck's live dishes, in menu order (Manage's items). */
export interface DraftItem { id: string; name: string; category_id: string | null; subcategory_id?: string | null }

/** The dishes a slot's choices hold (a dish by id; a category / sub-category by where the dish sits). */
export function dishesOf(choices: StoredDealChoice[], items: DraftItem[]): DraftItem[] {
  return items.filter(it => choices.some(c => (c.item_id
    ? it.id === c.item_id
    : it.category_id === c.category_id && (!c.subcategory_id || (it.subcategory_id ?? null) === c.subcategory_id))))
}
export interface SlotDraft { qty: number; choices: StoredDealChoice[] }

type SlotCols = Record<string, unknown>

/** The six slots of a deal as the editor holds them — the rule of lib/deal-slots-resolve.ts `resolveDealSlots`: the stored choices,
 *  unless the slot has none (a slot saved by the still-deployed editor) or its slot_N_category names another live category than its
 *  first choice (the deployed editor re-pointed it) — then that category, whole. */
export function draftFromBundle(b: SlotCols, cats: DraftCategory[]): SlotDraft[] {
  return SLOT_NUMBERS.map(n => {
    const category = b[`slot_${n}_category`] as string | null | undefined
    if (!category) return { qty: 1, choices: [] }
    const stored = parseChoices(b[`slot_${n}_choices`])
    const named = cats.find(x => x.slug === category) ?? cats.find(x => x.name.toLowerCase() === category.toLowerCase())
    const first = stored?.[0] ? cats.find(x => x.id === stored[0].category_id) : undefined
    const repointed = !!stored && !!named && !(first && first.slug === category) && named.id !== first?.id
    if (stored && stored.length > 0 && !repointed) return { qty: clampQty(b[`slot_${n}_qty`] ?? 1), choices: stored }
    return { qty: clampQty(b[`slot_${n}_qty`] ?? 1), choices: named ? [{ category_id: named.id }] : [] }
  })
}

/** The fields upsert_bundle takes for the six slots (the server rebuilds slot_N_category from the first choice). */
export function draftToFields(draft: SlotDraft[]): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  SLOT_NUMBERS.forEach((n, i) => {
    const d = draft[i]
    out[`slot_${n}_choices`] = d.choices
    out[`slot_${n}_qty`] = d.choices.length ? clampQty(d.qty) : 1
  })
  return out
}

/** A slot's words: its choices' names, in the page's language ("Pizza, Pasta or Panini"; "Sides › Chips"). `short`: a
 *  sub-category by its own name ("Chips") — the summary's form ("Customers choose 12 items: 4 Pizza, Pasta or Panini · 2 Chips · …"). */
export function useSlotLabel(cats: DraftCategory[], subs: DraftSubcategory[], gone: Record<string, string> = {}, items: DraftItem[] = []) {
  const tDeals = useT('deals')
  const locale = useAppLocale()
  return (choices: StoredDealChoice[], short = false, extraGone?: Record<string, string>): string => slotLabel(
    choices.map(c => {
      const cat = cats.find(x => x.id === c.category_id)
      // delivery-6: a single dish reads as its own name.
      if (c.item_id) return { category: cat?.name ?? '', item: items.find(x => x.id === c.item_id)?.name ?? gone[c.item_id] ?? extraGone?.[c.item_id] ?? '?' }
      const sub = c.subcategory_id ? subs.find(x => x.id === c.subcategory_id) : null
      return { category: cat?.name ?? gone[c.category_id] ?? extraGone?.[c.category_id] ?? '?', subcategory: c.subcategory_id ? (sub?.name ?? gone[c.subcategory_id] ?? extraGone?.[c.subcategory_id] ?? '?') : null }
    }),
    locale,
    (category, sub) => (short ? sub : tDeals('subLabel', { category, sub })),
  )
}

/** Choices in the menu's order: category order, then each category's sub-categories in their order, then its dishes. */
function sorted(choices: StoredDealChoice[], cats: DraftCategory[], subs: DraftSubcategory[], items: DraftItem[] = []): StoredDealChoice[] {
  const ci = (id: string) => { const i = cats.findIndex(c => c.id === id); return i < 0 ? 1e6 : i }
  const si = (id?: string | null) => { if (!id) return -1; const i = subs.findIndex(s => s.id === id); return i < 0 ? 1e6 : i }
  const ii = (id?: string | null) => { if (!id) return -1; const i = items.findIndex(s => s.id === id); return i < 0 ? 1e6 : i }
  return [...choices].sort((a, b) => ci(a.category_id) - ci(b.category_id) || si(a.subcategory_id) - si(b.subcategory_id) || ii(a.item_id) - ii(b.item_id))
}

/** A tick box that can show a dash ("some of it ticked"). */
function TickBox({ checked, some = false, disabled = false, faint = false, onChange, label }: {
  checked: boolean; some?: boolean; disabled?: boolean; faint?: boolean; onChange: () => void; label?: string
}) {
  return (
    <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange} aria-label={label}
      ref={el => { if (el) el.indeterminate = some && !checked }}
      data-tick-state={checked ? 'on' : some ? 'some' : 'off'}
      className={`w-4 h-4 accent-orange-600 shrink-0 ${faint ? 'opacity-40' : ''}`} />
  )
}

export function DealSlotsEditor({ categories, subcategories, items = [], gone, value, onChange }: {
  categories: DraftCategory[]
  subcategories: DraftSubcategory[]
  /** delivery-6: the truck's live dishes, so a slot can hold single dishes. */
  items?: DraftItem[]
  /** Names of deleted categories / sub-categories a stored choice still points at (Manage's `deal_gone_names`), for the label. */
  gone?: Record<string, string>
  value: SlotDraft[]
  onChange: (next: SlotDraft[]) => void
}) {
  const t = useT('manageDeals')
  const tDeals = useT('deals')
  const locale = useAppLocale()
  const labelOf = useSlotLabel(categories, subcategories, gone, items)
  const [panel, setPanel] = useState<number | null>(null)
  // delivery-6: which categories / sub-categories are open in the panel — all closed each time it opens.
  const [open, setOpen] = useState<Set<string>>(new Set())
  const openPanel = (i: number) => { setOpen(new Set()); setPanel(i) }
  const flip = (id: string) => setOpen(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const subsSorted = [...subcategories].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
  const subsOf = (catId: string) => subsSorted.filter(s => s.category_id === catId)
  const liveSub = (id?: string | null) => !!id && subsSorted.some(s => s.id === id)
  const itemsOfCat = (catId: string) => items.filter(it => it.category_id === catId)
  const itemsOfSub = (subId: string) => items.filter(it => it.subcategory_id === subId)
  /** A category's dishes that sit in no (live) sub-category. */
  const looseItemsOf = (catId: string) => itemsOfCat(catId).filter(it => !liveSub(it.subcategory_id))

  const setSlot = (i: number, next: SlotDraft) => onChange(value.map((d, j) => (j === i ? next : d)))
  const put = (i: number, choices: StoredDealChoice[]) => setSlot(i, { ...value[i], choices: sorted(choices, categories, subsSorted, items) })

  const isWhole = (d: SlotDraft, catId: string) => d.choices.some(c => c.category_id === catId && !c.subcategory_id && !c.item_id)
  const isWholeSub = (d: SlotDraft, subId: string) => d.choices.some(c => c.subcategory_id === subId && !c.item_id)
  const isItem = (d: SlotDraft, itemId: string) => d.choices.some(c => c.item_id === itemId)

  /** A category's box: ticked → unticked (everything of it goes); unticked or "some" → the whole category (its parts go). */
  const toggleWhole = (i: number, catId: string) => {
    const d = value[i]
    const rest = d.choices.filter(c => c.category_id !== catId)
    put(i, isWhole(d, catId) ? rest : [...rest, { category_id: catId }])
  }
  /** A sub-category's box: ticked → unticked; otherwise the whole sub-category (its single dishes go). */
  const toggleSub = (i: number, catId: string, subId: string) => {
    const d = value[i]
    const rest = d.choices.filter(c => c.subcategory_id !== subId)
    put(i, isWholeSub(d, subId) ? rest : [...rest, { category_id: catId, subcategory_id: subId }])
  }
  /** A dish's box: only that dish. */
  const toggleItem = (i: number, it: DraftItem) => {
    const d = value[i]
    const rest = d.choices.filter(c => c.item_id !== it.id)
    if (isItem(d, it.id)) { put(i, rest); return }
    const one: StoredDealChoice = it.subcategory_id && liveSub(it.subcategory_id)
      ? { category_id: it.category_id!, subcategory_id: it.subcategory_id, item_id: it.id }
      : { category_id: it.category_id!, item_id: it.id }
    put(i, [...rest, one])
  }

  const used = value.map((d, i) => ({ d, i })).filter(x => x.d.choices.length > 0)
  const total = used.reduce((n, x) => n + x.d.qty, 0)
  // delivery-6: a slot only one dish can fill is "fixed" — included, nothing to choose. Without any, the summary is exactly as before.
  const fixed = (d: SlotDraft) => items.length > 0 && dishesOf(d.choices, items).length === 1
  const partOf = (d: SlotDraft) => tDeals('qtyLabel', { qty: String(d.qty), label: labelOf(d.choices, true) })
  const chosen = used.filter(x => !fixed(x.d))
  const included = used.filter(x => fixed(x.d))
  const chosenCount = chosen.reduce((n, x) => n + x.d.qty, 0)
  const includedCount = included.reduce((n, x) => n + x.d.qty, 0)
  const summaryText = included.length === 0
    ? t('summary', { n: total, count: String(total), parts: used.map(x => partOf(x.d)).join(' · ') })
    : chosen.length === 0
      ? t('summaryAllIncluded', { n: includedCount, count: String(includedCount), included: andList(included.map(x => partOf(x.d)), locale) })
      : t('summaryIncluded', { n: chosenCount, count: String(chosenCount), inc: String(includedCount), parts: chosen.map(x => partOf(x.d)).join(' · '), included: andList(included.map(x => partOf(x.d)), locale) })

  return (
    <div data-deal-slots-editor>
      <div className="flex items-end justify-between gap-2 mb-2">
        <p className="text-xs font-bold text-slate-600">{t('slots')}</p>
        <p className="text-[11px] font-bold text-slate-400 shrink-0 text-center min-w-[96px]">{t('howMany')}</p>
      </div>
      {value.map((d, i) => {
        const isUsed = d.choices.length > 0
        return (
          <div key={i} className="flex items-center gap-2 mb-1.5" data-deal-slot-row={i + 1}>
            <span className="text-xs text-slate-400 w-12 shrink-0">{t('slot', { n: String(i + 1) })}</span>
            <button type="button" onClick={() => openPanel(i)}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white text-left hover:border-orange-300 focus:outline-none focus:ring-2 focus:ring-orange-400">
              <span className={`min-w-0 break-words ${isUsed ? 'text-slate-800' : 'text-slate-500'}`}>{isUsed ? labelOf(d.choices) : t('notUsed')}</span>
              <span className="text-slate-400 shrink-0" aria-hidden>▾</span>
            </button>
            <div className={`flex items-center shrink-0 min-w-[96px] justify-between border border-slate-200 rounded-xl bg-white ${isUsed ? '' : 'opacity-40'}`}>
              <button type="button" aria-label={t('fewer')} disabled={!isUsed || d.qty <= 1}
                onClick={() => setSlot(i, { ...d, qty: clampQty(d.qty - 1) })}
                className="w-8 h-9 text-lg font-bold text-slate-600 disabled:text-slate-300">−</button>
              <span className="text-sm font-bold tabular-nums text-slate-800 text-center flex-1" data-deal-qty>{d.qty}</span>
              <button type="button" aria-label={t('more')} disabled={!isUsed || d.qty >= MAX_SLOT_QTY}
                onClick={() => setSlot(i, { ...d, qty: clampQty(d.qty + 1) })}
                className="w-8 h-9 text-lg font-bold text-slate-600 disabled:text-slate-300">+</button>
            </div>
          </div>
        )
      })}

      {used.length > 0 && (
        <div className="mt-2 bg-orange-50 border border-orange-100 rounded-xl px-3 py-2" data-deal-summary>
          <p className="text-xs text-slate-700">{summaryText}</p>
        </div>
      )}

      {panel !== null && (() => {
        const i = panel
        const d = value[i]
        const label = d.choices.length ? labelOf(d.choices) : t('notUsed')
        return (
          <div className="fixed inset-0 bg-black/40 z-[60] flex items-center justify-center p-4" onClick={e => { if (e.target === e.currentTarget) setPanel(null) }}>
            <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl max-h-[85vh] flex flex-col" data-deal-slot-panel={i + 1} lang={locale}>
              <h4 className="font-black text-slate-900">{t('slotPanelTitle', { n: String(i + 1) })}</h4>
              <p className="text-xs text-slate-500 mt-1 mb-3">{t('slotPanelHelp')}</p>
              <div className="overflow-y-auto flex-1 -mx-1 px-1">
                {/* deals-1b: a stored choice whose category or sub-category was deleted (it hides the deal) — shown ticked and struck
                    through, so the operator can untick it; it is never dropped without them. */}
                {d.choices.filter(x => (x.item_id
                  ? !items.some(it => it.id === x.item_id)
                  : !categories.some(c => c.id === x.category_id) || (x.subcategory_id && !subcategories.some(s => s.id === x.subcategory_id)))).map(x => (
                  <label key={`${x.category_id}/${x.subcategory_id ?? ''}/${x.item_id ?? ''}`} className="flex items-center gap-2.5 py-1.5 cursor-pointer" data-deal-gone-choice>
                    <input type="checkbox" checked onChange={() => setSlot(i, { ...d, choices: d.choices.filter(y => y !== x) })} className="w-4 h-4 accent-orange-600 shrink-0" />
                    <span className="text-sm text-slate-400 line-through flex-1 min-w-0 break-words">{labelOf([x])}</span>
                  </label>
                ))}
                {categories.map(c => {
                  const whole = isWhole(d, c.id)
                  const subs = subsOf(c.id)
                  const loose = looseItemsOf(c.id)
                  const catCount = itemsOfCat(c.id).length
                  // A dash: some of its sub-categories or dishes ticked, not the whole category.
                  const some = !whole && d.choices.some(x => x.category_id === c.id)
                  const isOpen = open.has(c.id)
                  // delivery-6: "N items ▸" opens a category (or a sub-category); "Close ▾" closes it.
                  const opener = (id: string, n: number, on: boolean) => (n > 0 || on) && (
                    <button type="button" onClick={() => flip(id)} data-deal-open={id} aria-expanded={on}
                      className="text-xs font-bold text-orange-600 hover:text-orange-700 shrink-0 whitespace-nowrap px-1">
                      {on ? `${t('close')} ▾` : `${t('items', { n, count: String(n) })} ▸`}
                    </button>
                  )
                  const itemRow = (it: DraftItem, indent: string, covered: boolean) => (
                    <label key={it.id} className={`flex items-center gap-2.5 py-1 ${indent} ${covered ? 'cursor-default' : 'cursor-pointer'}`} data-deal-item={it.id}>
                      <TickBox checked={covered || isItem(d, it.id)} disabled={covered} faint={covered} onChange={() => toggleItem(i, it)} />
                      <span className={`text-sm min-w-0 break-words ${covered ? 'text-slate-400' : 'text-slate-700'}`}>{it.name}</span>
                    </label>
                  )
                  return (
                    <div key={c.id} className="py-0.5" data-deal-category={c.id}>
                      <div className="flex items-center gap-2.5 py-1.5">
                        <label className="flex items-center gap-2.5 flex-1 min-w-0 cursor-pointer">
                          <TickBox checked={whole} some={some} onChange={() => toggleWhole(i, c.id)} />
                          <span className="text-sm font-bold text-slate-900 flex-1 min-w-0 break-words">{c.name}</span>
                        </label>
                        {whole && subs.length > 0 && <span className="text-xs text-slate-400 shrink-0">{t('all')}</span>}
                        {opener(c.id, catCount, isOpen)}
                      </div>
                      {isOpen && subs.map(sb => {
                        const subWhole = isWholeSub(d, sb.id)
                        const on = whole || subWhole
                        const subItems = itemsOfSub(sb.id)
                        const subSome = !on && d.choices.some(x => x.item_id && x.subcategory_id === sb.id)
                        const subOpen = open.has(sb.id)
                        return (
                          <div key={sb.id} data-deal-subcategory={sb.id}>
                            <div className="flex items-center gap-2.5 py-1 pl-7">
                              <label className={`flex items-center gap-2.5 flex-1 min-w-0 ${whole ? 'cursor-default' : 'cursor-pointer'}`}>
                                <TickBox checked={on} some={subSome} disabled={whole} faint={whole} onChange={() => toggleSub(i, c.id, sb.id)} />
                                <span className={`text-sm min-w-0 break-words ${whole ? 'text-slate-400' : 'text-slate-700'}`}>{sb.name}</span>
                              </label>
                              {opener(sb.id, subItems.length, subOpen)}
                            </div>
                            {subOpen && subItems.map(it => itemRow(it, 'pl-14', on))}
                          </div>
                        )
                      })}
                      {isOpen && loose.map(it => itemRow(it, 'pl-7', whole))}
                    </div>
                  )
                })}
              </div>
              <p className="text-xs text-slate-500 mt-3 mb-3 break-words" data-deal-shows-as>{t('showsAs', { label })}</p>
              <Btn label={t('done')} onClick={() => setPanel(null)} />
            </div>
          </div>
        )
      })()}
    </div>
  )
}
