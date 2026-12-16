'use client'
// components/dashboard/DealsModal.tsx
// Unified deal selection modal for both truck dashboard and customer ordering

import { useState } from 'react'
import { useMoney } from '@/components/MoneyContext'
import { formatMajorOrBare } from '@/lib/money-format'
import { toggleWithGroupRules, validateModifierSelection, minRequiredForGroup, sortGroupsRequiredFirst, type ModRuleGroup, type ModRuleOption } from '@/lib/modifier-rules'
import { tallyBasketOptionQtys, optionRemaining } from '@/lib/basket-utils'
import { OptionStockBadge } from '@/components/OptionStockBadge'
import { isModifierAvailable } from '@/lib/modifier-utils'
import { useT, useAppLocale } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/deals'
// deals-1: slot quantities and chosen categories / sub-categories (lib/deal-slots.ts). deals-1b: one code path for every deal.
import { uiSlotsOf, itemFitsUiSlot, pickKey, slotLabel, type UiSlot, type ClientDealSlot } from '@/lib/deal-slots'

interface Bundle {
  name: string
  description: string
  bundle_price: number
  original_price: number | null
  slot_1_category: string | null
  slot_2_category: string | null
  slot_3_category: string | null
  slot_4_category: string | null
  slot_5_category: string | null
  slot_6_category: string | null
  start_time?: string | null
  end_time?: string | null
  /** deals-1: the deal's slots (from /api/menu; every deal has them since deals-1b). */
  deal_slots?: ClientDealSlot[]
}

// Slot option/group shapes ALIAS the shared rule types (lib/modifier-rules) so the required/
// single-select machinery + per-option stock/allergen display work exactly like the item modal.
type SlotModifierOption = ModRuleOption
type SlotModifierGroup = ModRuleGroup

interface MenuItem {
  name: string
  category: string
  /** deals-1b: the dish's category id (from /api/menu) — deal slots match by id. */
  category_id?: string | null
  price: number
  available?: boolean
  subcategory_id?: string | null
  // Stage B: per-item modifier groups (sole resolution source — replaces the retired category path).
  modifierGroups?: SlotModifierGroup[]
}

interface BasketItem {
  name: string
  quantity: number
  unit_price?: number
  cartKey?: string
  modifiers?: { name: string; price: number }[]
  specialInstructions?: string
}

interface MenuCategory { name: string; allowNotes?: boolean }

export function DealsModal({
  bundles,
  menuItems,
  basketItems,
  menuCategories,
  onApply,
  onClose,
  existingDeals = [],
}: {
  bundles: Bundle[]
  menuItems: MenuItem[]
  basketItems: BasketItem[]
  menuCategories?: MenuCategory[]
  onApply: (
    deal: Bundle,
    slots: Record<string, string>,
    dealPrice: number,
    discountAmt: number,
    rawSlots: Record<string, string>,
    modifierExtra: number,
    slotModifiers: Record<string, { name: string; price: number }[]>,
    slotNotes: Record<string, string>
  ) => void
  onClose: () => void
  existingDeals?: Array<{ bundle: Bundle; slots: Record<string, string>; itemsTakenFromBasket?: string[]; slotModifiers?: Record<string, { name: string; price: number }[]> }>
}) {
  // The basket's currency — the customer page's or the Add Order panel's provider (the truck's format).
  const fmt = useMoney()
  const t = useT('deals')
  const amount = (major: number) => formatMajorOrBare(major, fmt, 'deals')
  const locale = useAppLocale()

  const itemKey = (b: BasketItem) => b.cartKey || b.name
  // Strip ::unit{n} suffix added internally for per-unit dedup — callers never see it
  const stripUnit = (key: string) => key.replace(/::unit\d+$/, '')

  const fullyUsedKeys = new Set<string>(
    existingDeals.flatMap(d => d.itemsTakenFromBasket || [])
  )

  // ── deals-1: THE DEAL'S SLOTS AND PICKS ───────────────────────────────────────────────────────────────────
  // Every deal (deals-1b): each slot has a quantity — its picks are keyed "2", "2.01", "2.02", … (lib/deal-slots pickKey; a slot of
  // one keeps the old key "2") — and its dishes are the items in its chosen categories / sub-categories, matched by category id.
  const optsFor = (slot: UiSlot) => menuItems.filter(i => itemFitsUiSlot(i, slot))
  const picksOf = (b: Bundle) => uiSlotsOf(b).flatMap(slot => Array.from({ length: slot.qty }, (_, p) => ({ key: pickKey(slot.index, p), slot, p })))
  const labelOf = (slot: UiSlot) => slotLabel(slot.choices, locale, (category, sub) => t('subLabel', { category, sub }))
  /** A slot whose choices hold exactly one dish: its picks are that dish, filled in for the customer. */
  const isAutoSlot = (slot: UiSlot) => optsFor(slot).length === 1

  /** A deal's starting picks: units already in the basket first (each unit once, across the whole deal), then a
   *  one-dish slot's remaining picks filled with that dish. */
  const prefill = (bundle: Bundle) => {
    const sel: Record<string, string> = {}
    const mods: Record<string, { name: string; price: number }[]> = {}
    const notes: Record<string, string> = {}
    const claimed: Record<string, number> = {}
    for (const slot of uiSlotsOf(bundle)) {
      const opts = optsFor(slot)
      for (let p = 0; p < slot.qty; p++) {
        const key = pickKey(slot.index, p)
        const line = basketItems.find(b => !fullyUsedKeys.has(itemKey(b)) && opts.some(m => m.name === b.name) && (claimed[itemKey(b)] ?? 0) < b.quantity)
        if (line) {
          const unit = claimed[itemKey(line)] ?? 0
          claimed[itemKey(line)] = unit + 1
          sel[key] = `USE_EXISTING:${itemKey(line)}::unit${unit}`
          if (line.modifiers?.length) mods[key] = line.modifiers
          if (line.specialInstructions) notes[key] = line.specialInstructions
        } else if (opts.length === 1) {
          sel[key] = opts[0].name
        }
      }
    }
    return { sel, mods, notes }
  }
  const initialDeal: Bundle | null = bundles.length === 1 ? bundles[0] : null
  // A deal opened alone starts with its prefill.
  const [initial] = useState(() => (initialDeal ? prefill(initialDeal) : { sel: {}, mods: {}, notes: {} }))

  const [selectedDeal, setSelectedDeal] = useState<Bundle | null>(initialDeal)
  const [slotSelections, setSlotSelections] = useState<Record<string, string>>(initial.sel)
  const [slotMods, setSlotMods] = useState<Record<string, { name: string; price: number }[]>>(initial.mods)
  const [slotNotes, setSlotNotes] = useState<Record<string, string>>(initial.notes)

  /** The dish a pick holds (a basket unit resolved to its dish name), or '' when empty. */
  const pickItemName = (raw: string | undefined): string => {
    if (!raw) return ''
    const isExisting = raw.startsWith('USE_EXISTING:')
    const id = stripUnit(raw.replace('USE_EXISTING:', ''))
    return isExisting ? (basketItems.find(b => itemKey(b) === id)?.name || id) : id
  }

  // Stage B per-item resolution (the §21 regression fix): groups live on the ITEM now, not the
  // category (category.modifierGroups was emptied to []). Reads the same per-item groups the
  // standalone item modal uses, so required/single-select + stock/allergens all flow.
  const getModGroups = (itemName: string): SlotModifierGroup[] => {
    return sortGroupsRequiredFirst(menuItems.find(m => m.name === itemName)?.modifierGroups || [])
  }

  // BASKET-WIDE draw of each option — must match the §28 submit enforcement (which counts ALL
  // standalone items + ALL deals). Sums: (a) committed standalone basket, (b) every ALREADY-APPLIED
  // deal's slotModifiers, (c) THIS deal's other slots (excluding `excludeSlot` so a pill reads
  // remaining BEFORE its own pick). Without (b) the display under-counts across multiple deals
  // (showed "3 left" again on a 2nd deal) and disagreed with the gate.
  const dealOptionTally = (excludeSlot?: string): Record<string, number> =>
    tallyBasketOptionQtys([
      ...basketItems.map(b => ({ quantity: b.quantity, modifiers: b.modifiers })),
      ...existingDeals.flatMap(d => Object.values(d.slotModifiers || {}).map(mods => ({ quantity: 1, modifiers: mods }))),
      ...Object.entries(slotMods).filter(([k]) => k !== excludeSlot).map(([, mods]) => ({ quantity: 1, modifiers: mods })),
    ])

  const getAllowNotes = (itemName: string): boolean => {
    if (!menuCategories) return false
    const item = menuItems.find(m => m.name === itemName)
    if (!item) return false
    return menuCategories.find(c => c.name === item.category)?.allowNotes ?? false
  }

  const selectDeal = (bundle: Bundle) => {
    setSelectedDeal(bundle)
    const p = prefill(bundle)
    setSlotSelections(p.sel); setSlotMods(p.mods); setSlotNotes(p.notes)
  }

  // Group-aware toggle (DRY) — single-select groups behave as RADIO (a required "choose one"
  // protein deselects siblings), multi respects any cap. Same shared helper the item modals use.
  const toggleSlotMod = (slotKey: string, opt: SlotModifierOption, group: SlotModifierGroup) => {
    setSlotMods(prev => ({ ...prev, [slotKey]: toggleWithGroupRules(prev[slotKey] || [], opt, group) }))
  }

  const applyDeal = () => {
    if (!selectedDeal) return
    // deals-1: every PICK of the deal (a slot of one has one, keyed "0", "1", … as always).
    const pickKeys = picksOf(selectedDeal).map(x => x.key)
    if (!pickKeys.every(k => slotSelections[k])) return
    // Required-modifier gate (defense-in-depth; the button is also disabled). A filled slot whose
    // item has an unmet required group blocks apply — the operator/customer must choose first.
    if (pickKeys.some(k => validateModifierSelection(getModGroups(pickItemName(slotSelections[k])), slotMods[k] || []).unmetGroupIds.length > 0)) return

    const cleanSlots: Record<string, string> = {}
    const rawSlots: Record<string, string> = {}
    const slotModifiers: Record<string, { name: string; price: number }[]> = {}
    let originalPrice = 0
    let modifierExtra = 0

    pickKeys.forEach(slotKey => {
      const raw = slotSelections[slotKey]
      const isExisting = raw.startsWith('USE_EXISTING:')
      const identifier = stripUnit(raw.replace('USE_EXISTING:', ''))
      const dealModalMods = slotMods[slotKey] || []
      const dealModalCost = dealModalMods.reduce((s, m) => s + m.price, 0)
      // rawSlots uses base cartKey (no unit suffix) so callers can filter basket entries as before
      rawSlots[slotKey] = isExisting ? `USE_EXISTING:${identifier}` : raw

      if (isExisting) {
        const basketItem = basketItems.find(b => itemKey(b) === identifier)
        const displayName = basketItem?.name || identifier
        cleanSlots[slotKey] = displayName
        const basePrice = menuItems.find(m => m.name === displayName)?.price ?? 0
        const dealModalCost = dealModalMods.reduce((s, m) => s + m.price, 0)
        originalPrice += basePrice + dealModalCost
        modifierExtra += dealModalCost
        if (dealModalMods.length) slotModifiers[slotKey] = dealModalMods
      } else {
        cleanSlots[slotKey] = identifier
        originalPrice += (menuItems.find(m => m.name === identifier)?.price ?? 0) + dealModalCost
        modifierExtra += dealModalCost
        if (dealModalMods.length) slotModifiers[slotKey] = dealModalMods
      }
    })

    const effectiveDealPrice = selectedDeal.bundle_price + modifierExtra
    const discount = Math.max(0, originalPrice - effectiveDealPrice)

    // Only the notes of this deal's picks (a pick changed to another dish clears its note; nothing else is carried).
    const cleanNotes = Object.fromEntries(Object.entries(slotNotes).filter(([k]) => pickKeys.includes(k)))
    onApply(selectedDeal, cleanSlots, effectiveDealPrice, discount, rawSlots, modifierExtra, slotModifiers, cleanNotes)
  }

  // Live button price
  let buttonPrice = selectedDeal?.bundle_price ?? 0
  if (selectedDeal) {
    picksOf(selectedDeal).forEach(({ key: slotKey }) => {
      const raw = slotSelections[slotKey]
      if (!raw) return
      buttonPrice += (slotMods[slotKey] || []).reduce((s, m) => s + m.price, 0)
    })
  }

  // Required-modifier gate (mirrors the item modal's modalUnmetGroupIds): a FILLED slot whose
  // chosen item has a required group not yet satisfied blocks "Apply deal". Shared lib/modifier-rules.
  const allSlotsFilled = !!selectedDeal && picksOf(selectedDeal).every(({ key }) => slotSelections[key])
  const dealHasUnmetRequired = !!selectedDeal && picksOf(selectedDeal).some(({ key: slotKey }) => {
    const raw = slotSelections[slotKey]
    if (!raw) return false
    return validateModifierSelection(getModGroups(pickItemName(raw)), slotMods[slotKey] || []).unmetGroupIds.length > 0
  })

  // ── One pick: its dish picker (basket units, then the slot's dishes), the dish's options and its note. A slot renders one of
  // these per pick (or, for a one-dish slot, the options and note only — `withSelect` false).
  const renderPick = (deal: Bundle, slot: UiSlot, slotKey: string, placeholder: string, withSelect: boolean) => {
    const allOpts = optsFor(slot)
    const inBasketOpts = basketItems.filter(b => allOpts.some(m => m.name === b.name))
    // Expand basket items by quantity — one selectable unit per item copy
    const expandedBasketOpts = inBasketOpts.flatMap(b =>
      Array.from({ length: b.quantity }, (_, i) => ({ ...b, _unitIdx: i, _unitKey: `${itemKey(b)}::unit${i}` }))
    )
    const isFilled = !!slotSelections[slotKey]
    const selectedItemName = pickItemName(slotSelections[slotKey] || '')
    const modGroups = isFilled && selectedItemName ? getModGroups(selectedItemName) : []
    const currentSlotMods = slotMods[slotKey] || []
    const currentNote = slotNotes[slotKey] || ''
    return (
      <>
        {/* Item picker dropdown */}
        {withSelect && (
        <select
          value={slotSelections[slotKey] || ''}
          onChange={e => {
            const val = e.target.value
            setSlotSelections(prev => ({ ...prev, [slotKey]: val }))
            if (val.startsWith('USE_EXISTING:')) {
              const bi = basketItems.find(b => itemKey(b) === stripUnit(val.replace('USE_EXISTING:', '')))
              setSlotMods(prev => ({ ...prev, [slotKey]: bi?.modifiers || [] }))
              setSlotNotes(prev => ({ ...prev, [slotKey]: bi?.specialInstructions || '' }))
            } else {
              setSlotMods(prev => ({ ...prev, [slotKey]: [] }))
              setSlotNotes(prev => ({ ...prev, [slotKey]: '' }))
            }
          }}
          className={`w-full border rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 ${isFilled ? 'border-green-300' : 'border-slate-200'}`}>
          <option value="">{placeholder}</option>

          {expandedBasketOpts.length > 0 && <option disabled>{t('inYourBasket')}</option>}
          {(() => {
            // takenByOtherSlots collects full unit keys (cartKey::unitN) from every OTHER pick of this deal
            const takenByOtherSlots = new Set<string>(
              picksOf(deal).flatMap(({ key }) => {
                if (key === slotKey) return []
                const r = slotSelections[key] || ''
                return r.startsWith('USE_EXISTING:') ? [r.replace('USE_EXISTING:', '')] : []
              })
            )
            return expandedBasketOpts.map(u => {
              const isUsed = fullyUsedKeys.has(itemKey(u))
              const isTaken = takenByOtherSlots.has(u._unitKey)
              return (
                <option key={`USE_EXISTING:${u._unitKey}`} value={`USE_EXISTING:${u._unitKey}`} disabled={isUsed || isTaken}>
                  {t('basketUnit', { name: u.name, withMods: u.modifiers?.length ? 'yes' : 'no', mods: (u.modifiers ?? []).map(m => m.name).join(', '), state: isUsed ? 'used' : isTaken ? 'taken' : 'free' })}
                </option>
              )
            })
          })()}

          {inBasketOpts.length > 0 && <option disabled>{t('addNew')}</option>}
          {allOpts.map(item => (
            <option key={item.name} value={item.name}>
              {t('itemWithPrice', { name: item.name, price: amount(item.price) })}
            </option>
          ))}
        </select>
        )}
        {/* Inline modifiers (incl. REQUIRED groups) — radio for single-select, gate below. */}
        {isFilled && modGroups.length > 0 && (
          <div className="mt-2.5 space-y-2.5">
            {modGroups.map(group => {
              const isSingle = (group.max_choices ?? 99) === 1
              const isRequired = minRequiredForGroup(group) > 0
              const unmet = validateModifierSelection([group], currentSlotMods).unmetGroupIds.length > 0
              const ruleHint = isRequired ? (isSingle ? 'requiredOne' : 'required') : (isSingle ? 'one' : null)
              // Basket-aware draw EXCLUDING this slot — so a pill reads remaining before this slot picks it.
              const tally = dealOptionTally(slotKey)
              return (
                <div key={group.id}>
                  <p className="text-[10px] font-black uppercase tracking-wide mb-1.5">
                    <span className="text-slate-400">{group.name}</span>
                    {ruleHint && <span className={`ml-2 font-bold ${unmet ? 'text-amber-600' : 'text-slate-400'}`}>{t('ruleHint', { rule: ruleHint, unmet: unmet ? 'yes' : 'no' })}</span>}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {group.options.filter(isModifierAvailable).map(opt => {
                      const isSelected = currentSlotMods.some(m => m.name === opt.name)
                      const rem = optionRemaining(opt.stock_count, tally[opt.name] || 0)
                      const soldOut = rem != null && rem <= 0
                      const lock = soldOut && !isSelected
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => { if (!lock) toggleSlotMod(slotKey, opt, group) }}
                          disabled={lock}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-sm font-medium transition-all active:scale-95 ${
                            isSelected ? 'border-orange-500 bg-orange-500 text-white'
                            : lock ? 'border-slate-200 bg-slate-50 text-slate-400 line-through cursor-not-allowed opacity-60'
                            : `bg-white text-slate-700 hover:border-orange-300 ${unmet ? 'border-amber-300' : 'border-slate-200'}`
                          }`}>
                          <span>{opt.name}</span>
                          {opt.price_adjustment > 0 && <span className={isSelected ? 'text-orange-200' : 'text-orange-500'}>+{amount(opt.price_adjustment)}</span>}
                          <OptionStockBadge remaining={rem} />
                          {/* Allergen chip removed from selection (V7.8 §31) — the allergen still
                              travels on the modifier (toggleWithGroupRules→selectedFromOption) to the order/email. */}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Notes field — only shown if category allows notes */}
        {isFilled && getAllowNotes(selectedItemName) && (
          <div className="mt-2">
            <input
              type="text"
              maxLength={60}
              value={currentNote}
              onChange={e => setSlotNotes(prev => ({ ...prev, [slotKey]: e.target.value }))}
              placeholder={t('notePlaceholder')}
              className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-700 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-orange-400 focus:border-orange-400 bg-white"
            />
          </div>
        )}
      </>
    )
  }

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4"
      onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl max-h-[85vh] overflow-y-auto">

        {/* Header */}
        <div className="flex justify-between items-center mb-4">
          <div>
            {selectedDeal && bundles.length > 1 && (
              <button onClick={() => setSelectedDeal(null)} className="text-orange-600 text-sm font-bold flex items-center gap-1 mb-1">
                {t('back')}
              </button>
            )}
            <h3 className="font-black text-slate-900">
              {selectedDeal ? selectedDeal.name : t('title')}
            </h3>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 text-xl font-bold w-8 h-8 flex items-center justify-center shrink-0">×</button>
        </div>

        {!selectedDeal ? (
          // ── Deal list ──────────────────────────────────────────────────────────
          <div className="space-y-3">
            {bundles.map(bundle => {
              const saving = bundle.original_price && bundle.original_price > 0
                ? bundle.original_price - bundle.bundle_price : null
              return (
                <button key={bundle.name} onClick={() => selectDeal(bundle)}
                  className="w-full text-left border border-slate-200 rounded-xl p-3 hover:border-orange-300 hover:bg-orange-50 transition-all active:scale-[0.99]">
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex-1">
                      <p className="font-black text-slate-900 text-sm mb-0.5">{bundle.name}</p>
                      <p className="text-slate-500 text-xs">{bundle.description}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-black text-orange-600">{amount(bundle.bundle_price)}</p>
                      {saving && saving > 0 && (
                        <span className="text-[10px] bg-green-100 text-green-700 font-bold px-1.5 py-0.5 rounded-full">{t('save', { amount: amount(saving) })}</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {uiSlotsOf(bundle).map(slot => {
                      // deals-1: one chip per slot — "4 Pizza, Pasta or Panini" — ticked when the basket already holds enough of it.
                      const opts = optsFor(slot)
                      const units = basketItems.reduce((n, b) => (opts.some(m => m.name === b.name) ? n + b.quantity : n), 0)
                      const inBasket = units >= slot.qty
                      return (
                        <span key={`slot:${slot.index}`} className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${inBasket ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'}`}>
                          {t('qtyLabel', { qty: String(slot.qty), label: labelOf(slot) })}{inBasket ? ' ✓' : ''}
                        </span>
                      )
                    })}
                  </div>
                </button>
              )
            })}
          </div>
        ) : (
          // ── Slot picker ────────────────────────────────────────────────────────
          <div>
            <div className="border border-orange-200 bg-orange-50 rounded-xl p-3 mb-4">
              <div className="flex items-center justify-between">
                <p className="text-slate-700 text-xs font-bold">{selectedDeal.description}</p>
                <p className="font-black text-orange-600 text-sm">{amount(selectedDeal.bundle_price)}</p>
              </div>
            </div>

            <p className="text-xs font-black text-slate-500 uppercase tracking-wide mb-3">{t('selectItems')}</p>

            {uiSlotsOf(selectedDeal).map(slot => {
              const index = slot.index
              // ── deals-1: a slot — its label and progress, then one picker per pick ("Choose 2 of 4…"), or, when the
              // slot can only ever be one dish, that dish × its quantity (each pick's options still choosable).
              const label = labelOf(slot)
              const keys = Array.from({ length: slot.qty }, (_, p) => pickKey(index, p))
              const filled = keys.filter(k => slotSelections[k]).length
              const done = filled === slot.qty
              const auto = isAutoSlot(slot)
              const autoDish = auto ? optsFor(slot)[0].name : ''
              const autoNeedsPerPick = auto && (getModGroups(autoDish).length > 0 || getAllowNotes(autoDish))
              // delivery-6: a slot only one dish can fill is INCLUDED — a plain grey line ("Mozzarella fritta × 2") and a small grey
              // "Included" pill: no box, no tick, no counter, nothing to tap. Its picks are filled in (prefill), so it counts for Apply;
              // a dish with options or notes still shows them per pick.
              if (auto) return (
                <div key={`slot:${index}`} className="mb-5" data-deal-slot={index} data-deal-included>
                  <div className="flex items-center gap-2 flex-wrap text-sm text-slate-500">
                    <span className="min-w-0 break-words">{t('autoFilled', { dish: autoDish, n: String(slot.qty) })}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 shrink-0" data-deal-included-pill>{t('included')}</span>
                  </div>
                  {autoNeedsPerPick && keys.map((k, p) => (
                    <div key={k} className="mt-2 pl-3 border-l-2 border-slate-100">
                      {slot.qty > 1 && <p className="text-[10px] font-bold text-slate-400">{t('slotProgress', { x: String(p + 1), n: String(slot.qty) })}</p>}
                      {renderPick(selectedDeal, slot, k, '', false)}
                    </div>
                  ))}
                </div>
              )
              return (
                <div key={`slot:${index}`} className="mb-5" data-deal-slot={index}>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="text-xs font-black text-slate-700 min-w-0 break-words">{label}</label>
                    <span className={`text-xs font-bold shrink-0 ${done ? 'text-green-600' : 'text-slate-400'}`} data-deal-progress>
                      {done ? '✓ ' : ''}{t('slotProgress', { x: String(filled), n: String(slot.qty) })}
                    </span>
                  </div>
                  {keys.map((k, p) => (
                    <div key={k} className={p > 0 ? 'mt-2' : ''} data-deal-pick={k}>
                      {renderPick(selectedDeal, slot, k, slot.qty > 1 ? t('choosePick', { i: String(p + 1), n: String(slot.qty) }) : t('choose', { category: label }), true)}
                    </div>
                  ))}
                </div>
              )
            })}

            {/* Savings panel */}
            {picksOf(selectedDeal).every(({ key }) => slotSelections[key]) && (() => {
              let orig = 0
              picksOf(selectedDeal).forEach(({ key: slotKey }) => {
                const raw = slotSelections[slotKey]
                const isEx = raw?.startsWith('USE_EXISTING:')
                const id = raw?.replace('USE_EXISTING:', '') || ''
                if (isEx) {
                  const b = basketItems.find(bi => itemKey(bi) === stripUnit(id))
                  const baseP = menuItems.find(m => m.name === b?.name)?.price ?? 0
                  orig += baseP + (slotMods[slotKey] || []).reduce((s, m) => s + m.price, 0)
                } else {
                  orig += menuItems.find(m => m.name === id)?.price ?? 0
                  orig += (slotMods[slotKey] || []).reduce((s, m) => s + m.price, 0)
                }
              })
              const saving = Math.max(0, orig - buttonPrice)
              return saving > 0 ? (
                <div className="bg-green-50 border border-green-200 rounded-xl p-3 mb-4 text-center">
                  <p className="text-green-700 font-black text-sm">{t('save', { amount: amount(saving) })}</p>
                  <p className="text-green-600 text-xs">{amount(orig)} → {amount(buttonPrice)}</p>
                </div>
              ) : null
            })()}

            <div className="flex gap-2">
              <button onClick={bundles.length > 1 ? () => setSelectedDeal(null) : onClose}
                className="flex-1 bg-slate-100 text-slate-700 font-bold py-2.5 rounded-xl hover:bg-slate-200 text-sm">
                {bundles.length > 1 ? t('backButton') : t('cancel')}
              </button>
              <button onClick={applyDeal}
                disabled={!allSlotsFilled || dealHasUnmetRequired}
                className="flex-1 bg-orange-600 text-white font-bold py-2.5 rounded-xl hover:bg-orange-700 text-sm disabled:opacity-40">
                {allSlotsFilled && dealHasUnmetRequired ? t('chooseRequired') : t('apply', { amount: amount(buttonPrice) })}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
