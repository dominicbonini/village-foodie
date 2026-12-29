#!/usr/bin/env node
// scripts/loyalty-rewards-1.cjs — loyalty-rewards-1 (29 December 2026, docs/loyalty-rewards-1-report.md). A FREE ITEM REWARD COVERS THE
// CATEGORIES AND ITEMS THE TRUCK TICKS, with an optional cap. Logic only (no browser, no database): the one picking rule the checkout,
// + Add order and the server share (lib/loyalty/free-item.ts), the server's split and finish (lib/loyalty/checkout.ts), what a ready reward
// offers against today's menu (lib/loyalty/offer.ts), the settings rule (lib/loyalty/model.ts nextSettings), migration 20261195's text and
// the new words in every used language.
//   node scripts/loyalty-rewards-1.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'loyalty-rewards-1' })
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const J = JSON.stringify

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : J(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

const U = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const PIZZA = U(1), PASTA = U(2), SIDES = U(3)
const MARG = U(11), PEPP = U(12), CARB = U(21), BREAD = U(31), CALZ = U(13)
const dish = (id, name, categoryId, priceMinor, visible = true) => ({ id, name, categoryId, priceMinor, visible })
const MENU = [dish(MARG, 'Margherita', PIZZA, 900), dish(PEPP, 'Pepperoni', PIZZA, 1100), dish(CALZ, 'Calzone', PIZZA, 1200, false), dish(CARB, 'Carbonara', PASTA, 1050), dish(BREAD, 'Garlic bread', SIDES, 450)]
const line = (key, name, itemMinor, quantity = 1, excluded = false) => ({ key, name, itemMinor, quantity, excluded })

;(async () => {
  const L = await kit.bundle('loyalty-rewards-1', [
    "export * as F from '@/lib/loyalty/free-item'",
    "export { offerFor } from '@/lib/loyalty/offer'",
    "export { withSingleDish, splitFreeUnit, finishFreeLine } from '@/lib/loyalty/checkout'",
    "export * as M from '@/lib/loyalty/model'",
    "export { rewardWords } from '@/lib/loyalty/view'",
  ].join('\n'), { stubs: { 'server-only': 'module.exports = {}' } })
  const { F, M } = L

  // ══ 1 ══
  head('1 · which item is free: the biggest saving, capped; a tie goes to the dearer item')
  {
    const covered = ['Margherita', 'Pepperoni', 'Carbonara']
    let p = F.pickFreeItem([line('0', 'Margherita', 900), line('1', 'Pepperoni', 1100), line('2', 'Garlic bread', 450)], covered, null)
    t('no cap: the dearest covered item (Pepperoni £11), all of it off; Garlic bread (not covered) never', p?.name === 'Pepperoni' && p.savingMinor === 1100 && !p.capped, p)
    p = F.pickFreeItem([line('0', 'Margherita', 900), line('1', 'Pepperoni', 1100)], covered, 1000)
    t('cap £10 below the dearest: Pepperoni, £10 off (capped)', p?.name === 'Pepperoni' && p.savingMinor === 1000 && p.capped === true, p)
    p = F.pickFreeItem([line('0', 'Margherita', 900), line('1', 'Carbonara', 1050)], covered, 800)
    t('cap below both (£8): the same saving — the tie goes to the dearer item (Carbonara)', p?.name === 'Carbonara' && p.savingMinor === 800, p)
    p = F.pickFreeItem([line('0', 'Margherita', 900), line('1', 'Margherita', 900)], covered, null)
    t('an exact tie at the same price: the line first in the basket', p?.key === '0', p)
    p = F.pickFreeItem([line('0', 'Pepperoni', 1100, 1, true), line('1', 'Margherita', 900)], covered, null)
    t('a meal-deal or hand-priced line (excluded) is never free, however dear: Margherita instead', p?.name === 'Margherita', p)
    t('nothing covered in the basket: null', F.pickFreeItem([line('0', 'Garlic bread', 450)], covered, null) === null)
    p = F.pickFreeItem([line('0', 'Margherita', 900, 2)], covered, null)
    t('quantity 2: still ONE free item (one unit of that line)', p?.key === '0' && p.savingMinor === 900, p)
    t('a line at quantity 0 is not in the basket', F.pickFreeItem([line('0', 'Margherita', 900, 0)], covered, null) === null)
  }

  // ══ 2 ══
  head('2 · each line valued at the event\'s price with its chosen size; extras and toppings stay charged')
  {
    const groups = [{ is_required: true, min_choices: 1, max_choices: 1, options: [{ name: 'Small' }, { name: 'Large' }] }, { is_required: false, min_choices: 0, max_choices: 5, options: [{ name: 'Extra cheese' }] }]
    const choice = F.choiceOptionNames(groups)
    t('a required pick-one group (Size) is part of the item; a multi-pick extras group is not', choice.has('Large') && choice.has('Small') && !choice.has('Extra cheese'), [...choice])
    t('an optional pick-one group is an extra (not required)', !F.isChoiceGroup({ is_required: false, min_choices: 0, max_choices: 1 }) && F.isChoiceGroup({ is_required: false, min_choices: 1, max_choices: 1 }))
    t('lineItemMinor: dish + size, extras left out (900 + Large 200, Extra cheese 150 not counted)', F.lineItemMinor(900, [{ name: 'Large', priceMinor: 200 }, { name: 'Extra cheese', priceMinor: 150 }], choice) === 1100)
    // the server's split, from its own price book (festival prices), never the browser's price
    const plan = { covered: new Set(['Margherita', 'Pepperoni']), capMinor: null, single: null }
    const book = { itemPrice: { Margherita: 11, Pepperoni: 10, Coke: 2 }, optionPrice: { Margherita: { Large: 2.5, 'Extra cheese': 1.5 } } }
    const ch = new Map([['Margherita', new Set(['Small', 'Large'])]])
    const items = [{ name: 'Pepperoni', quantity: 1, unit_price: 0.01 }, { name: 'Coke', quantity: 1 }, { name: 'Margherita', quantity: 2, unit_price: 0, modifiers: [{ name: 'Large' }, { name: 'Extra cheese' }] }]
    const sp = L.splitFreeUnit(items, plan, book, ch, 'GBP')
    t('festival prices (Margherita £11 at this event, Pepperoni £10) + Large £2.50: Margherita Large wins at £13.50; the browser\'s unit_price is ignored', sp?.pick.name === 'Margherita' && sp.pick.savingMinor === 1350, sp?.pick)
    t('quantity 2 → one unit split off LAST (the line before keeps 1), the other lines untouched', sp && sp.items.length === 4 && sp.items[2].quantity === 1 && sp.items[3].name === 'Margherita' && sp.items[3].quantity === 1 && J(sp.items[3].modifiers) === J(items[2].modifiers) && sp.items[0].name === 'Pepperoni', sp?.items)
    const one = L.splitFreeUnit([{ name: 'Pepperoni', quantity: 1 }, { name: 'Coke', quantity: 1 }], plan, book, ch, 'GBP')
    t('quantity 1 → the line itself moves last', one?.items.map(i => i.name).join() === 'Coke,Pepperoni', one?.items)
    t('a dish not in the price book (unknown, or a deal\'s) is never free', L.splitFreeUnit([{ name: 'Mystery', quantity: 1 }], { covered: new Set(['Mystery']), capMinor: null, single: null }, book, ch, 'GBP') === null)
    t('an excluded line (priced by hand) is skipped', L.splitFreeUnit(items, plan, book, ch, 'GBP', i => i === 2)?.pick.name === 'Pepperoni')
    // after pricing: the free unit at its price less the saving, extras still charged, totals down by the saving, no discount
    const priced = { items: [{ name: 'Pepperoni', quantity: 1, unit_price: 10 }, { name: 'Coke', quantity: 1, unit_price: 2 }, { name: 'Margherita', quantity: 1, unit_price: 15, modifiers: items[2].modifiers }, { name: 'Margherita', quantity: 1, unit_price: 15, modifiers: items[2].modifiers }],
      calculation: { itemsTotal: 42, dealsTotal: 0, dealSavings: 0, subtotal: 42, discountAmt: 0, total: 42 } }
    const fin = L.finishFreeLine(priced, sp.pick, { rewardId: U(99), ref: 'checkout-x1', terms: { label: 'A free pizza' } }, 'GBP')
    const free = fin.items[3]
    t('the free line: £15 − £13.50 = £1.50 (Extra cheese still charged), loyalty: true, the words, loyalty_value 13.5', free.unit_price === 1.5 && free.loyalty === true && free.loyalty_label === 'A free pizza' && free.loyalty_value === 13.5 && free.loyalty_reward_id === U(99) && free.loyalty_ref === 'checkout-x1', free)
    t('the totals come down by the saving (42 → 28.50); never a discount', fin.calculation.itemsTotal === 28.5 && fin.calculation.subtotal === 28.5 && fin.calculation.total === 28.5 && fin.calculation.discountAmt === 0, fin.calculation)
    const capped = L.finishFreeLine(priced, { ...sp.pick, savingMinor: 1000, capped: true }, { rewardId: U(99), ref: 'checkout-x1', terms: { label: 'A free pizza' } }, 'GBP')
    t('a cap of £10: £5 left to pay on that line, loyalty_value 10', capped.items[3].unit_price === 5 && capped.items[3].loyalty_value === 10 && capped.calculation.total === 32, capped.items[3])
  }

  // ══ 3 ══
  head('3 · one ticked item: Use adds it; the basket changing after Use; the row\'s three states')
  {
    const single = { covered: new Set(['Margherita']), capMinor: null, single: 'Margherita' }
    const added = L.withSingleDish([{ name: 'Coke', quantity: 1 }], single)
    t('ONE ticked item not in the basket: Use adds it (one, no options)', added.length === 2 && added[1].name === 'Margherita' && added[1].quantity === 1 && J(added[1].modifiers) === '[]', added)
    t('…already in the basket: nothing added', L.withSingleDish([{ name: 'Margherita', quantity: 1 }], single).length === 1)
    t('several covered: nothing added (the customer picks)', L.withSingleDish([], { covered: new Set(['Margherita', 'Pepperoni']), capMinor: null, single: null }).length === 0)
    const covered = ['Margherita', 'Pepperoni']
    let basket = [line('0', 'Margherita', 900), line('1', 'Pepperoni', 1100)]
    let pick = F.pickFreeItem(basket, covered, null)
    t('Use → "used" on the dearest (Pepperoni)', F.rewardRowState({ inUse: true, pick, singleDish: null }) === 'used' && pick.name === 'Pepperoni')
    basket = [line('0', 'Margherita', 900)]
    pick = F.pickFreeItem(basket, covered, null)
    t('the Pepperoni removed after Use: it re-picks (Margherita), still "used"', pick?.name === 'Margherita' && F.rewardRowState({ inUse: true, pick, singleDish: null }) === 'used')
    basket = [line('0', 'Garlic bread', 450)]
    pick = F.pickFreeItem(basket, covered, null)
    t('nothing covered left in the basket: "add" (the screen drops the use)', pick === null && F.rewardRowState({ inUse: true, pick, singleDish: null }) === 'add')
    t('not in use with a covered item in the basket: "ready"', F.rewardRowState({ inUse: false, pick: F.pickFreeItem([line('0', 'Margherita', 900)], covered, null), singleDish: null }) === 'ready')
    t('not in use, nothing covered, but ONE ticked dish: "ready" (Use adds it)', F.rewardRowState({ inUse: false, pick: null, singleDish: 'Margherita' }) === 'ready')
    t('not in use, nothing covered, several dishes: "add"', F.rewardRowState({ inUse: false, pick: null, singleDish: null }) === 'add')
  }

  // ══ 4 ══
  head('4 · what a ready reward offers against today\'s menu; the menu emptied → money off')
  {
    const terms = (more = {}) => ({ type: 'free_item', menuItemId: null, itemName: null, amountMinor: null, valueMinor: 1100, label: 'A free pizza or pasta', categoryIds: [PIZZA], itemIds: [CARB], capMinor: null, ...more })
    let o = L.offerFor(terms(), MENU)
    t('a category + an item: the visible dishes they cover (Margherita, Pepperoni, Carbonara — the hidden Calzone and Garlic bread not)', o?.type === 'free_item' && J(o.covered) === J(['Margherita', 'Pepperoni', 'Carbonara']) && o.single === null && !o.fallback, o)
    o = L.offerFor(terms({ categoryIds: [], itemIds: [MARG] }), MENU)
    t('one ticked item: single = it (Use adds it)', o?.single === 'Margherita' && J(o.covered) === J(['Margherita']))
    o = L.offerFor(terms(), [...MENU, dish(U(14), 'Diavola', PIZZA, 1150)])
    t('a dish added to a ticked category later is covered', o?.covered.includes('Diavola'))
    o = L.offerFor(terms({ categoryIds: [], itemIds: [], menuItemId: MARG }), MENU)
    t('a loyalty-2 reward (one dish id, no lists) reads as a list of one', o?.single === 'Margherita')
    o = L.offerFor(terms({ capMinor: 1000 }), MENU.filter(d => d.categoryId !== PIZZA && d.id !== CARB))
    t('the menu emptied of everything it covers: money off up to the highest price copied, capped (min(£11, £10) = £10)', o?.type === 'amount_off' && o.amountMinor === 1000 && o.fallback === true, o)
    o = L.offerFor(terms(), [])
    t('…no cap: the highest price copied (£11)', o?.amountMinor === 1100 && o.fallback)
    o = L.offerFor(terms({ valueMinor: null, categoryIds: [], itemIds: [CALZ] }), MENU)
    t('only HIDDEN dishes left and no copied price: their price (Calzone £12)', o?.type === 'amount_off' && o.amountMinor === 1200, o)
    t('money off: its own amount', L.offerFor({ type: 'amount_off', menuItemId: null, itemName: null, amountMinor: 300, valueMinor: null, label: '£3 off' }, MENU)?.amountMinor === 300)
    t('fallbackOffMinor: min(value, cap); no value → 0', F.fallbackOffMinor(900, 500) === 500 && F.fallbackOffMinor(900, null) === 900 && F.fallbackOffMinor(null, 500) === 0)
    t('scopeOfTerms drops a cap of 0 and keeps lists over the legacy dish', J(F.scopeOfTerms({ menuItemId: MARG, categoryIds: [PIZZA], itemIds: [], capMinor: 0 })) === J({ categoryIds: [PIZZA], itemIds: [], capMinor: null }))
    t('coveredDishes / highestPriceMinor (what a reward copies when earned)', F.highestPriceMinor(F.coveredDishes(MENU, { categoryIds: [PIZZA], itemIds: [], capMinor: null })) === 1100 && F.highestPriceMinor(F.coveredDishes(MENU, { categoryIds: [PIZZA], itemIds: [], capMinor: null }, true)) === 1200)
  }

  // ══ 5 ══
  head('5 · settings: categories and items, the cap, at least one ticked before switching on')
  {
    const NOW = '2026-12-29T12:00:00.000Z'
    const mine = new Set([PIZZA, PASTA, MARG, CARB])
    const own = id => mine.has(id)
    const base = { enabled: true, stampsRequired: 8, rewardType: 'free_item', rewardLabel: 'A free pizza or pasta', rewardExpiry: '6m' }
    let r = M.nextSettings('tr', null, { ...base, rewardCategoryIds: [PIZZA], rewardItemIds: [CARB], rewardCapMinor: 1000 }, NOW, own)
    t('a category + an item + a £10 cap: saved; the old single dish cleared', r.ok && J(r.value.rewardCategoryIds) === J([PIZZA]) && J(r.value.rewardItemIds) === J([CARB]) && r.value.rewardCapMinor === 1000 && r.value.rewardMenuItemId === null, r)
    r = M.nextSettings('tr', null, { ...base, rewardCategoryIds: [], rewardItemIds: [] }, NOW, own)
    t('nothing ticked: refused (reward_menu_item) — loyalty can\'t be switched on', !r.ok && r.problems.includes('reward_menu_item'), r)
    r = M.nextSettings('tr', null, { ...base, rewardCategoryIds: [SIDES] }, NOW, own)
    t('another truck\'s category: refused', !r.ok && r.problems.includes('reward_menu_item'))
    r = M.nextSettings('tr', null, { ...base, rewardItemIds: [MARG], rewardCapMinor: 0 }, NOW, own)
    t('a cap of 0: refused (reward_cap)', !r.ok && r.problems.includes('reward_cap'))
    r = M.nextSettings('tr', null, { ...base, rewardMenuItemId: MARG }, NOW, own)
    t('an old single-dish input is read as one item (the old column keeps its id for older readers)', r.ok && J(r.value.rewardItemIds) === J([MARG]) && J(r.value.rewardCategoryIds) === J([]), r)
    r = M.nextSettings('tr', null, { ...base, rewardItemIds: ['not-a-uuid'] }, NOW, own)
    t('a list that is not ids: refused', !r.ok)
    const was = M.nextSettings('tr', null, { ...base, rewardCategoryIds: [PIZZA], rewardCapMinor: 500 }, NOW, own).value
    r = M.nextSettings('tr', was, { rewardType: 'amount_off', rewardAmountMinor: 300, rewardLabel: '£3 off' }, NOW, own)
    t('switching to money off clears the lists and the cap', r.ok && !r.value.rewardCategoryIds.length && !r.value.rewardItemIds.length && r.value.rewardCapMinor === null, r)
    const asked = []
    const fakeDb = { from: () => ({ select: () => ({ eq: (_c, id) => ({ maybeSingle: async () => { asked.push(id); return { data: { name: 'Margherita' } } } }) }) }) }
    const S = more => ({ truckId: 'tr', enabled: true, enabledAt: NOW, stampsRequired: 8, rewardType: 'free_item', rewardMenuItemId: null, rewardCategoryIds: [], rewardItemIds: [], rewardCapMinor: null, rewardAmountMinor: null, rewardLabel: 'A free pizza', rewardExpiresDays: null, rewardExpiry: '6m', stampStyle: null, ...more })
    const one = await L.rewardWords(fakeDb, S({ rewardItemIds: [MARG] }))
    const cat = await L.rewardWords(fakeDb, S({ rewardCategoryIds: [PIZZA] }))
    const two = await L.rewardWords(fakeDb, S({ rewardItemIds: [MARG, CARB] }))
    t('the card names a dish only for ONE ticked item and no category (a category or two items: the words alone)', one?.dish === 'Margherita' && cat?.dish === null && two?.dish === null && J(asked) === J([MARG]), { one, cat, two, asked })
  }

  // ══ 6 ══
  head('6 · one rule everywhere; the server never trusts a browser price; the delete block gone')
  {
    const page = read('app/(app)/trucks/[slug]/order/page.tsx'), panel = read('components/dashboard/AddOrderPanel.tsx')
    const submit = read('app/api/orders/submit/route.ts'), action = read('app/api/dashboard/action/route.ts')
    t('the checkout and + Add order pick with the shared pickFreeItem', /pickFreeItem\(/.test(page) && /pickFreeItem\(/.test(panel) && /from '@\/lib\/loyalty\/free-item'/.test(page) && /from '@\/lib\/loyalty\/free-item'/.test(panel))
    t('the server splits from its own price book and finishes after pricing (submit and the walk-up)', /splitFreeUnit\(/.test(submit) && /finishFreeLine\(/.test(submit) && /splitFreeUnit\(/.test(action) && /finishFreeLine\(/.test(action))
    t('the checkout sends only { use, ref } — no price, no dish', /loyaltyReward: \{ use: true, ref: loyaltyRef\.current \}/.test(page))
    // ⚠️ RE-PINNED (loyalty-rewards-2, 29 December 2026): + Add order takes money off (and the fallback) as online — no freeItemOnly
    t('+ Add order takes money off as online (no freeItemOnly; the marker stored and redeemed)', !/freeItemOnly/.test(action) && /discount_code: walkupDiscountCode/.test(action) && /finaliseRedemption\(supabase, manualOrderKey, pricedItems, walkupDiscountCode\)/.test(action))
    t('the manage route no longer blocks deleting a reward dish', !/loyaltyRewardsHolding/.test(read('app/api/manage/route.ts')))
    t('the kitchen keeps its LOYALTY badge / (LOYALTY) — the free line still carries loyalty: true', /loyalty: true/.test(read('lib/loyalty/checkout.ts')))
    t('the accounting summary is unchanged (free dishes counted from loyalty_value)', /freeValue \+= Math\.round\(\(Number\(it\.loyalty_value\)/.test(read('lib/accounting/model.ts')))
  }

  // ══ 7 ══
  head('7 · migration 20261195: guarded and additive')
  {
    const sql = read('supabase/migrations/20261195_loyalty_rewards_1.sql')
    t('adds the lists and the cap to settings and rewards (add column if not exists)', ['reward_category_ids', 'reward_item_ids', 'reward_cap_minor'].every(c => (sql.match(new RegExp(`add column if not exists ${c}`, 'g')) || []).length === 2))
    // service_role keeps execute through Supabase's default privileges (checked live 29 December 2026: service_role true, anon / authenticated false)
    t('the two wrappers: security invoker, revoked from public / anon / authenticated', ['loyalty_apply_stamp_4', 'loyalty_manual_stamp_2'].every(f => new RegExp(`create or replace function public\\.${f}\\(`).test(sql) && new RegExp(`revoke all on function public\\.${f}\\(`).test(sql)) && !/security definer/i.test(sql))
    t('nothing dropped (no drop table / drop column / delete from)', !/drop table|drop column|delete from/i.test(sql))
    t('the store stamps through the new wrappers (loyalty-rewards-2: or their 20261196 successors)', /loyalty_apply_stamp_[45]/.test(read('lib/loyalty/store.ts')) && /loyalty_manual_stamp_[23]/.test(read('lib/loyalty/panel.ts')))
  }

  // ══ 8 ══
  head('8 · the new words in every used language')
  {
    const BASES = ['am-ET', 'ar-AE', 'az-AZ', 'bg-BG', 'bn-BD', 'bs-BA', 'ca-AD', 'cs-CZ', 'da-DK', 'de-DE', 'el-GR', 'es-ES', 'et-EE', 'fi-FI', 'fr-FR', 'he-IL', 'hr-HR', 'hu-HU', 'hy-AM', 'id-ID', 'is-IS', 'it-IT', 'ja-JP', 'ka-GE', 'kk-KZ', 'km-KH', 'ko-KR', 'lo-LA', 'lt-LT', 'lv-LV', 'mk-MK', 'mn-MN', 'ms-MY', 'nb-NO', 'ne-NP', 'nl-NL', 'pl-PL', 'pt-BR', 'pt-PT', 'ro-RO', 'ru-KZ', 'si-LK', 'sk-SK', 'sl-SI', 'sq-AL', 'sr-RS', 'sv-SE', 'sw-TZ', 'th-TH', 'tr-TR', 'uk-UA', 'uz-UZ', 'zh-HK', 'zh-TW']
    const KEYS = { order: ['addToUse', 'usedFree', 'usedCapped'], dashboard: ['lineAddToUse', 'lineFree', 'lineCapOff', 'free'], manageSettings: ['whichItems', 'chooseItems', 'partCount', 'capLabel', 'capHelp', 'customersSee', 'autoFreeList', 'needItems', 'noMenu'] }
    const PH = { addToUse: ['{reward}'], lineAddToUse: ['{reward}'], usedFree: ['{item}'], lineFree: ['{item}'], usedCapped: ['{amount}', '{item}'], lineCapOff: ['{amount}', '{item}'], partCount: ['{n}', '{total}'], autoFreeList: ['{items}'] }
    const missing = []
    for (const loc of ['en-GB', ...BASES]) {
      const m = JSON.parse(read(`messages/${loc}.json`))
      for (const [ns, ks] of Object.entries(KEYS)) for (const k of ks) {
        const v = m[ns]?.loyalty?.[k]
        if (typeof v !== 'string' || !v.trim() || !(PH[k] ?? []).every(p => v.includes(p))) missing.push(`${loc} ${ns}.loyalty.${k}`)
      }
    }
    t(`all 16 new strings in en-GB and the 54 used bases, with their placeholders`, !missing.length, missing.slice(0, 12))
    const ar = JSON.parse(read('messages/es-AR.json')), us = JSON.parse(read('messages/en-US.json'))
    t('regional words: es-AR voseo ("agregá"), en-US "Check" for "Tick"', /agregá/.test(ar.order?.loyalty?.addToUse || '') && /^Check /.test(us.manageSettings?.loyalty?.needItems || ''))
    const en = JSON.parse(read('messages/en-GB.json'))
    t('short: every new English string 64 characters or fewer', Object.entries(KEYS).every(([ns, ks]) => ks.every(k => en[ns].loyalty[k].length <= 64)))
  }

  console.log(`\n${fail ? '🔴' : '✓'} loyalty-rewards-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
