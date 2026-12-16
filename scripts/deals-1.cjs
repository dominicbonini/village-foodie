#!/usr/bin/env node
// scripts/deals-1.cjs — deals-1 (15 December 2026, docs/deals-1-report.md): DEAL SLOTS WITH A QUANTITY AND SUB-CATEGORIES; deals-1b
// (16 December 2026, docs/deals-1b-report.md): ONE CODE PATH FOR EVERY DEAL (the existing deals converted, every deal checked).
// PURE: no database, no server, no network. It bundles the real modules with esbuild and checks:
//   1. lib/deal-slots.ts — pick keys ("0", "0.01" …), their order (incl. Postgres' jsonb key order), the display groups, labels
//      (Intl disjunction), matching by category id (a multi-word category matches) and "max deals from the basket";
//   2. lib/deal-slots-resolve.ts — choices resolved against categories / sub-categories (a deleted one is "gone"), a NULL-choices
//      slot read from slot_N_category, slot availability with a quantity, and the SERVER'S PICK CHECK on EVERY deal;
//   3. OLD ORDERS DISPLAY EXACTLY AS TODAY — the printed ticket and the email's order rows for an order with positional keys
//      ("0", "1"), rendered by HEAD's code and by the working tree's, are byte-identical; a deal with quantities prints "- 4x Margherita";
//   4. the wiring, read from the source (menu route, manage route, submit, dashboard action, DealsModal, Manage, displays, migrations);
//   5. the 16 new words: in en-GB, in every language base, ICU that parses, the same placeholders as en-GB.
//   node scripts/deals-1.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path'); const os = require('os'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
const { parse } = require(path.join(REPO, 'node_modules/@formatjs/icu-messageformat-parser'))

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'deals-1-'))
process.on('exit', () => { try { fs.rmSync(TMP, { recursive: true, force: true }) } catch { /* gone */ } })
async function bundle(tag, contents, { overrides = {} } = {}) {
  const out = path.join(REPO, 'node_modules/.cache', `deals-1-${tag}-${process.pid}.cjs`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  await esbuild.build({
    stdin: { contents, resolveDir: REPO, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error',
    alias: { '@': REPO }, define: { 'process.env.NODE_ENV': '"production"' }, external: ['@supabase/supabase-js', 'next', 'next/*', 'react', 'react-dom'], loader: { '.json': 'json' }, target: 'node20',
    plugins: [{ name: 'deals-1', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: '', loader: 'js' }))
      for (const [file, src] of Object.entries(overrides)) {
        const abs = path.join(REPO, file).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        b.onLoad({ filter: new RegExp(abs + '$') }, () => ({ contents: src, loader: 'ts' }))
      }
    } }],
  })
  const m = require(out); fs.rmSync(out, { force: true }); return m
}

;(async () => {
  const D = await bundle('slots', "export * from '@/lib/deal-slots'; export * as R from '@/lib/deal-slots-resolve'")
  const R = D.R

  head('1 · lib/deal-slots — keys, order, groups, labels')
  t('pickKey: the first pick keeps the old key; later picks are two-digit', D.pickKey(2, 0) === '2' && D.pickKey(2, 1) === '2.01' && D.pickKey(0, 19) === '0.19')
  t('parsePickKey round-trips and rejects other keys', JSON.stringify(D.parsePickKey('3.07')) === '{"slot":3,"pick":7}' && D.parsePickKey('pizza') === null && D.parsePickKey('1.1') === null)
  t('expectedPickKeys([1,4,2]) = 0 · 1 1.01 1.02 1.03 · 2 2.01', D.expectedPickKeys([1, 4, 2]).join(' ') === '0 1 1.01 1.02 1.03 2 2.01')
  // Postgres jsonb returns keys shortest first, then byte order; JS then puts integer keys first. Both must display slot by slot.
  const jsonbOrder = ['0', '1', '2', '1.01', '1.02', '1.03', '2.01']
  t('orderedPickKeys puts jsonb order back slot by slot', D.orderedPickKeys(Object.fromEntries(jsonbOrder.map(k => [k, 'x']))).join(' ') === '0 1 1.01 1.02 1.03 2 2.01')
  t('a plain string sort keeps a slot\'s picks together (what the order page and Add order already do)', [...jsonbOrder].sort().join(' ') === '0 1 1.01 1.02 1.03 2 2.01')
  t('orderedPickKeys leaves a row with non-pick keys in its own order', D.orderedPickKeys({ main: 'a', drink: 'b' }).join(' ') === 'main drink')

  const legacy = { slots: { 0: 'Margherita', 1: 'Coca-cola' }, slotModifiers: { 0: [{ name: 'Extra cheese', price: 1.5 }] }, slotNotes: { 1: 'no ice' } }
  const lg = D.groupDealPicks(legacy)
  t('an old order (one pick per slot): one group per slot, count 1, its own modifiers and note', JSON.stringify(lg.map(g => [g.key, g.name, g.count, g.mods.map(m => m.name), g.note || null])) === JSON.stringify([['0', 'Margherita', 1, ['Extra cheese'], null], ['1', 'Coca-cola', 1, [], 'no ice']]), lg)
  const twoSame = D.groupDealPicks({ slots: { 0: 'Margherita', 1: 'Margherita' } })
  t('two slots of an old order holding the same dish are NOT merged (old display unchanged)', twoSame.length === 2 && twoSame.every(g => g.count === 1))
  const fam = { slots: { 0: 'Margherita', 1: 'Chips', 2: 'Coke', '0.01': 'Margherita', '0.02': 'Pepperoni', '0.03': 'Margherita', '1.01': 'Chips', '2.01': 'Coke' }, slotModifiers: { '0.03': [{ name: 'Extra cheese', price: 1 }] }, slotNotes: { '2.01': 'no ice' } }
  const fg = D.groupDealPicks(fam)
  t('a deal with quantities: repeats in a slot merge only when dish, options and note match', JSON.stringify(fg.map(g => `${g.count}× ${g.name}${g.mods.length ? '+' : ''}${g.note ? '📝' : ''}`)) === JSON.stringify(['2× Margherita', '1× Pepperoni', '1× Margherita+', '2× Chips', '1× Coke', '1× Coke📝']), fg.map(g => [g.keys, g.name, g.count]))

  const spread = D.groupDealPicks({ slots: { 0: 'Margherita', '0.01': 'Pepperoni', '0.02': 'Margherita', 1: 'Margherita' } })
  t('repeats merge anywhere in their slot, never across slots ("2× Margherita, Pepperoni" then the next slot\'s Margherita)', JSON.stringify(spread.map(g => [g.count, g.name, g.keys])) === JSON.stringify([[2, 'Margherita', ['0', '0.02']], [1, 'Pepperoni', ['0.01']], [1, 'Margherita', ['1']]]), spread)

  const b0 = { slot_1_category: 'pizza', slot_2_category: 'drinks', slot_3_category: null }
  t('deals-1b: no "old-style deal" test any more (isNewStyleDeal is gone; one code path)', D.isNewStyleDeal === undefined)
  t('storedSlotDefs: the used slots of a row from before (no qty / choices) — qty 1, choices null', JSON.stringify(D.storedSlotDefs(b0).map(s => [s.index, s.qty, s.category, s.choices])) === JSON.stringify([[0, 1, 'pizza', null], [1, 1, 'drinks', null]]))
  t('clampQty: 1–20', D.clampQty(0) === 1 && D.clampQty(25) === 20 && D.clampQty('4') === 4 && D.clampQty(NaN) === 1)
  const sub = (c, s) => `${c} › ${s}`
  t('slotLabel en-GB: "Pizza, Pasta or Panini"', D.slotLabel([{ category: 'Pizza' }, { category: 'Pasta' }, { category: 'Panini' }], 'en-GB', sub) === 'Pizza, Pasta or Panini')
  t('slotLabel fr-FR: "Pizza, Pasta ou Panini"', D.slotLabel([{ category: 'Pizza' }, { category: 'Pasta' }, { category: 'Panini' }], 'fr-FR', sub) === 'Pizza, Pasta ou Panini')
  t('slotLabel: a sub-category reads "Sides › Chips"', D.slotLabel([{ category: 'Sides', subcategory: 'Chips' }], 'en-GB', sub) === 'Sides › Chips')
  const menu = [{ name: 'Margherita', category: 'Pizza' }, { name: 'Carbonara', category: 'Pasta' }, { name: 'Chips', category: 'Sides', subcategory_id: 's-chips' }, { name: 'Salad', category: 'Sides', subcategory_id: 's-salad' }]
  const ui = D.uiSlotsOf({ deal_slots: [{ qty: 2, choices: [{ category: 'Pizza' }, { category: 'Pasta' }] }, { qty: 2, choices: [{ category: 'Sides', subcategory_id: 's-chips', subcategory: 'Chips' }] }] })
  t('itemFitsUiSlot: a sub-category choice takes only that sub-category', D.itemFitsUiSlot(menu[2], ui[1]) && !D.itemFitsUiSlot(menu[3], ui[1]))
  t('maxDealsFromBasket counts quantities (4 mains + 4 chips → 2 deals; 3 chips → 1)', D.maxDealsFromBasket(ui, [{ name: 'Margherita', quantity: 2 }, { name: 'Carbonara', quantity: 2 }, { name: 'Chips', quantity: 4 }], menu) === 2
    && D.maxDealsFromBasket(ui, [{ name: 'Margherita', quantity: 4 }, { name: 'Chips', quantity: 3 }], menu) === 1)
  const noPayload = D.uiSlotsOf({ slot_1_category: 'pizza', slot_2_category: null, slot_3_category: 'drinks' })
  t('uiSlotsOf without deal_slots (a page loaded before this code): the slots, with no choices — nothing fits, the deal can\'t be applied', noPayload.length === 2 && noPayload[1].index === 1 && noPayload.every(s => s.choices.length === 0) && !D.itemFitsUiSlot({ category: 'Pizza' }, noPayload[0]))
  // deals-1b: matching by category id — the old modal compared the slug ("dough-balls") with the lower-cased name ("dough balls") and never matched.
  const db = D.uiSlotsOf({ deal_slots: [{ qty: 1, choices: [{ category: 'Dough Balls', category_id: 'c-db' }] }] })[0]
  t('MULTI-WORD CATEGORY: "Dough Balls" fills its slot by id (the old slug-vs-name bug gone)', D.itemFitsUiSlot({ name: 'Garlic balls', category: 'Dough Balls', category_id: 'c-db' }, db))
  t('…by id, not by name: a dish of ANOTHER category that happens to share the name does not fit', !D.itemFitsUiSlot({ name: 'X', category: 'Dough Balls', category_id: 'c-other' }, db))
  t('…a payload without item ids still matches by name (exact)', D.itemFitsUiSlot({ name: 'Garlic balls', category: 'Dough Balls' }, db) && !D.itemFitsUiSlot({ name: 'Garlic balls', category: 'dough-balls' }, db))

  head('2 · lib/deal-slots-resolve — choices, availability, the server\'s pick check')
  const cats = [{ id: 'c-pizza', name: 'Pizza', slug: 'pizza' }, { id: 'c-pasta', name: 'Pasta', slug: 'pasta' }, { id: 'c-sides', name: 'Sides', slug: 'sides' }, { id: 'c-old', name: 'Old', slug: 'old', is_active: false }]
  const subs = [{ id: 's-chips', category_id: 'c-sides', name: 'Chips' }, { id: 's-moz', category_id: 'c-sides', name: 'Mozzarella fritta' }, { id: 's-gone', category_id: 'c-sides', name: 'Gone', is_active: false }]
  const items = [
    { name: 'Margherita', category_id: 'c-pizza', is_available: true, stock_count: null },
    { name: 'Carbonara', category_id: 'c-pasta', is_available: true, stock_count: null },
    { name: 'Chips', category_id: 'c-sides', subcategory_id: 's-chips', is_available: true, stock_count: null },
    { name: 'Mozzarella fritta', category_id: 'c-sides', subcategory_id: 's-moz', is_available: true, stock_count: 3 },
  ]
  const fam2 = { name: 'Family Deal', slot_1_category: 'pizza', slot_1_qty: 2, slot_1_choices: [{ category_id: 'c-pizza' }, { category_id: 'c-pasta' }], slot_2_category: 'sides', slot_2_qty: 2, slot_2_choices: [{ category_id: 'c-sides', subcategory_id: 's-chips' }] }
  const rs = R.resolveDealSlots(fam2, cats, subs)
  t('resolveDealSlots: names, ids and quantities', rs.length === 2 && rs[0].qty === 2 && rs[0].choices.map(c => c.category).join('/') === 'Pizza/Pasta' && rs[1].choices[0].subcategory === 'Chips' && !rs[0].gone && !rs[1].gone, rs)
  const goneSub = R.resolveDealSlots({ ...fam2, slot_2_choices: [{ category_id: 'c-sides', subcategory_id: 's-gone' }] }, cats, subs)
  t('a deleted sub-category is "gone" and named — never silently dropped into a looser slot', goneSub[1].gone?.subcategory === 'Gone' && R.unavailableSlot(goneSub, items)?.reason === 'gone' && R.warningName(goneSub[1]) === 'Sides › Gone', goneSub[1])
  // (slot_N_category is the first choice's slug, as the editor writes it — deals-1b reads a slot whose slug names another category as re-pointed)
  const goneCat = R.resolveDealSlots({ ...fam2, slot_1_category: 'old', slot_1_choices: [{ category_id: 'c-old' }, { category_id: 'c-pizza' }] }, cats, subs)
  t('a deleted category is "gone" even beside a live one', goneCat[0].gone?.category === 'Old')
  t('availability: in stock → shown', R.unavailableSlot(rs, items) === null)
  const mozDeal = R.resolveDealSlots({ name: 'M', slot_1_category: 'sides', slot_1_qty: 4, slot_1_choices: [{ category_id: 'c-sides', subcategory_id: 's-moz' }] }, cats, subs)
  t('availability: 4 needed, only 3 counted in stock → hidden (quantity counts)', R.unavailableSlot(mozDeal, items)?.reason === 'stock')
  t('availability: quantity 1 is exactly the old rule (any one available)', R.unavailableSlot(R.resolveDealSlots({ name: 'M', slot_1_category: 'sides', slot_1_qty: 3, slot_1_choices: [{ category_id: 'c-sides', subcategory_id: 's-moz' }] }, cats, subs), items) === null)

  const ok = { name: 'Family Deal', price: 1, slots: { 0: 'Margherita', '0.01': 'Carbonara', 1: 'Chips', '1.01': 'Chips' }, slotModifiers: { '0.01': [{ name: 'x', price: 0 }] }, slotNotes: { 1: 'well done' } }
  const chk = d => R.checkDealPicks([d], [fam2], cats, subs, items)
  t('checkDealPicks: exact picks from the choices → accepted', chk(ok) === null)
  t('refused: a pick missing (3 of 4)', chk({ ...ok, slots: { 0: 'Margherita', '0.01': 'Carbonara', 1: 'Chips' } })?.reason === 'keys')
  t('refused: an extra pick', chk({ ...ok, slots: { ...ok.slots, '1.02': 'Chips' } })?.reason === 'keys')
  t('refused: a dish from outside the slot (Chips as a main)', chk({ ...ok, slots: { ...ok.slots, '0.01': 'Chips' } })?.reason === 'dish')
  t('refused: the right category but the wrong sub-category', chk({ ...ok, slots: { ...ok.slots, '1.01': 'Mozzarella fritta' } })?.reason === 'dish')
  t('refused: an unknown dish', chk({ ...ok, slots: { ...ok.slots, 0: 'Caviar' } })?.reason === 'dish')
  t('refused: a modifier or note on a key that is not a pick', chk({ ...ok, slotNotes: { 9: 'x' } })?.reason === 'keys')
  t('refused: a deal whose choice was deleted', R.checkDealPicks([ok], [{ ...fam2, slot_2_choices: [{ category_id: 'c-sides', subcategory_id: 's-gone' }] }], cats, subs, items)?.reason === 'gone')
  // deals-1b: EVERY deal is checked — a deal with NULL choices (saved by the still-deployed editor) reads its slot_N_category's category.
  const oldDeal = { name: 'Old Deal', slot_1_category: 'pizza', slot_2_category: 'sides' }
  t('EVERY DEAL CHECKED: a NULL-choices deal with a dish from outside its slot is refused (it was accepted before)', R.checkDealPicks([{ name: 'Old Deal', slots: { 0: 'anything', 1: 'Chips' } }], [oldDeal], cats, subs, items)?.reason === 'dish')
  t('…a NULL-choices deal with the right picks is accepted (keys "0", "1", as old orders always had)', R.checkDealPicks([{ name: 'Old Deal', slots: { 0: 'Margherita', 1: 'Chips' } }], [oldDeal], cats, subs, items) === null)
  t('…and a missing or extra pick is refused on it too', R.checkDealPicks([{ name: 'Old Deal', slots: { 0: 'Margherita' } }], [oldDeal], cats, subs, items)?.reason === 'keys' && R.checkDealPicks([{ name: 'Old Deal', slots: { 0: 'Margherita', 1: 'Chips', 2: 'Chips' } }], [oldDeal], cats, subs, items)?.reason === 'keys')
  t('a deal with no used slot (LE ROI DU CHURRASCO\'s three) takes an order with no picks, exactly as today, and refuses invented ones', R.checkDealPicks([{ name: 'Menu', slots: {} }], [{ name: 'Menu' }], cats, subs, items) === null && R.checkDealPicks([{ name: 'Menu', slots: { 0: 'x' } }], [{ name: 'Menu' }], cats, subs, items)?.reason === 'keys')
  t('an unknown deal name is left to the re-pricing (as before)', R.checkDealPicks([{ name: 'Nope', slots: {} }], [fam2], cats, subs, items) === null)
  t('skip(): the edit path leaves a deal already on the order alone', R.checkDealPicks([{ ...ok, slots: { 0: 'x' } }], [fam2], cats, subs, items, () => true) === null)

  // ── deals-1b: the NULL-choices fallback and the converted deals ──
  const nullSlot = R.resolveDealSlots({ slot_1_category: 'pizza', slot_1_choices: null }, cats, subs)
  t('NULL-CHOICES FALLBACK: a used slot with no choices reads as [{the category whose slug is slot_N_category}]', nullSlot.length === 1 && nullSlot[0].choices.length === 1 && nullSlot[0].choices[0].category_id === 'c-pizza' && !nullSlot[0].gone, nullSlot)
  const cats2 = [...cats, { id: 'c-db', name: 'Dough Balls', slug: 'dough-balls' }, { id: 'c-db-old', name: 'Dough Balls (old)', slug: 'dough-balls-old', is_active: false }]
  t('…a multi-word slug ("dough-balls") finds "Dough Balls" by slug', R.resolveDealSlots({ slot_1_category: 'dough-balls' }, cats2, subs)[0].choices[0]?.category === 'Dough Balls')
  t('…a slug whose category was deleted is "gone" (the deal hides, named in the warning)', R.resolveDealSlots({ slot_1_category: 'dough-balls-old' }, cats2, subs)[0].gone?.category === 'Dough Balls (old)')
  const repointed = R.resolveDealSlots({ slot_1_category: 'pasta', slot_1_choices: [{ category_id: 'c-pizza' }] }, cats, subs)
  t('…a slot the still-deployed editor RE-POINTED (slot_N_category now names another category than its first choice) reads slot_N_category', repointed[0].choices.length === 1 && repointed[0].choices[0].category_id === 'c-pasta', repointed)
  const renamed = R.resolveDealSlots({ slot_1_category: 'pizzas-before-rename', slot_1_choices: [{ category_id: 'c-pizza' }, { category_id: 'c-pasta' }] }, cats, subs)
  t('…a stale slug (the category was renamed) keeps the choices', renamed[0].choices.map(c => c.category_id).join(',') === 'c-pizza,c-pasta')
  const own = R.resolveDealSlots({ slot_1_category: 'pizza', slot_1_choices: [{ category_id: 'c-pizza' }, { category_id: 'c-pasta' }], slot_2_category: 'sides', slot_2_choices: [{ category_id: 'c-sides', subcategory_id: 's-chips' }] }, cats, subs)
  t('…what this editor writes (slot_N_category = first choice\'s slug) is read as its choices, sub-categories included', own[0].choices.length === 2 && own[1].choices[0].subcategory_id === 's-chips')
  // The converted rows, exactly as migration 20261171 writes them (Old Style Duo; App Tester's three), read back the same as before.
  const conv = [
    ['Old Style Duo', { slot_1_category: 'pizza', slot_1_choices: [{ category_id: 'c-pizza' }], slot_2_category: 'sides', slot_2_choices: [{ category_id: 'c-sides' }] }],
    ['Dough Balls + Drink', { slot_1_category: 'dough-balls-old', slot_1_choices: [{ category_id: 'c-db-old' }], slot_2_category: 'sides', slot_2_choices: [{ category_id: 'c-sides' }] }],
  ]
  t('CONVERTED DEALS: [{category_id}] of its slug, qty 1 — resolves to exactly the category its slug named before', JSON.stringify(R.resolveDealSlots(conv[0][1], cats2, subs).map(s => [s.qty, s.choices.map(c => c.category)])) === JSON.stringify(R.resolveDealSlots({ slot_1_category: 'pizza', slot_2_category: 'sides' }, cats2, subs).map(s => [s.qty, s.choices.map(c => c.category)])))
  t('…the converted deal pointing at a DELETED category (Dough Balls + Drink, decision A) is gone: hidden with the warning naming it', R.resolveDealSlots(conv[1][1], cats2, subs)[0].gone?.category === 'Dough Balls (old)' && R.warningName(R.resolveDealSlots(conv[1][1], cats2, subs)[0]) === 'Dough Balls (old)')
  t('…and an order naming it is refused (gone)', R.checkDealPicks([{ name: 'DB', slots: { 0: 'x', 1: 'Chips' } }], [{ name: 'DB', ...conv[1][1] }], cats2, subs, items)?.reason === 'gone')
  const mig71 = read('supabase/migrations/20261171_deals_1b_convert.sql'), mig71c = mig71.replace(/--.*$/gm, '')
  t('migration 20261171: writes bundles_db only — six updates of slot_N_choices from the same truck\'s category by slug, NULL choices and used slots only', (mig71c.match(/update public\.bundles_db b set slot_[1-6]_choices = jsonb_build_array\(jsonb_build_object\('category_id', c\.id\)\)/g) || []).length === 6
    && (mig71c.match(/where b\.slot_[1-6]_choices is null and nullif\(btrim\(b\.slot_[1-6]_category\), ''\) is not null and c\.truck_id = b\.truck_id and c\.slug = b\.slot_[1-6]_category/g) || []).length === 6
    && !/\b(delete\s+from|truncate|drop\s+(table|column|constraint|function|policy|trigger)|alter\s+table)/i.test(mig71c) && !/\bupdate\s+(?!(public\.)?bundles_db\b)/i.test(mig71c) && !/slot_[1-6]_(qty|category)\s*=/.test(mig71c))
  t('migration 20261171: its self-check rolls back on any surprise (row count, NULL choices left, foreign/deleted category, slug, exactly 8 slots on 4 deals) and allows ONLY the one known deleted reference', ['(a)', '(b)', '(c)', '(d)', '(e)', '(f)', '(g)'].every(x => mig71.includes(`self-check ${x}`))
    && mig71.includes("known_bundle constant uuid := 'd0000001-0000-4000-8000-00000000a002'") && mig71.includes("known_cat    constant uuid := '6528c82e-bc10-4ce1-a08d-508803aee053'") && mig71.includes('not coalesce(b.id = known_bundle and c.id = known_cat, false)') && /if changed_slots <> 8/.test(mig71))

  head('3 · old orders display exactly as today (HEAD\'s code against the working tree\'s)')
  const headSrc = f => execFileSync('git', ['show', `HEAD:${f}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })
  const legacyOrder = {
    id: '12', customer_name: 'Sam', collection_time: '12:30', total: 17.5, locale: 'en-GB', money: { currency: 'GBP', locale: 'en-GB' }, paymentStatus: 'paid',
    items: [{ name: 'Fanta', quantity: 2, unit_price: 1.5 }],
    deals: [{ name: 'Pizza + Drink', price: 14.5, slots: { 0: 'Margherita', 1: 'Coca-cola' }, slotModifiers: { 0: [{ name: 'Extra cheese', price: 1.5 }] }, slotNotes: { 1: 'no ice' } }],
  }
  const cfg = { paper_width: 80 }
  try {
    const NOW = await bundle('ticket-now', "export { buildTicketLines } from '@/lib/printing/ticket'; export { renderOrderLinesHtml } from '@/lib/email'")
    const OLD = await bundle('ticket-head', "export { buildTicketLines } from '@/lib/printing/ticket'; export { renderOrderLinesHtml } from '@/lib/email'",
      { overrides: { 'lib/printing/ticket.ts': headSrc('lib/printing/ticket.ts'), 'lib/email.ts': headSrc('lib/email.ts') } })
    const now = JSON.stringify(NOW.buildTicketLines(legacyOrder, cfg, 'combined'))
    t('the old order\'s ticket really prints its deal (fixture sanity: "- Margherita", "+ Extra cheese", "no ice")', /- Margherita/.test(now) && /Extra cheese/.test(now) && /no ice/.test(now), now.slice(0, 600))
    const old = JSON.stringify(OLD.buildTicketLines(legacyOrder, cfg, 'combined'))
    t('printed ticket of an old order (positional keys): byte-identical to HEAD', now === old, { now: now.slice(0, 400), old: old.slice(0, 400) })
    const money = { currency: 'GBP', locale: 'en-GB', minorDigits: 2 }
    const hNow = NOW.renderOrderLinesHtml(legacyOrder.items, legacyOrder.deals, money)
    const hOld = OLD.renderOrderLinesHtml(legacyOrder.items, legacyOrder.deals, money)
    t('email order rows of an old order (positional keys): byte-identical to HEAD', hNow === hOld)
    const famOrder = { ...legacyOrder, deals: [{ name: 'Family Deal', price: 48.99, slots: { 0: 'Margherita', 1: 'Chips', '0.01': 'Margherita', '0.02': 'Margherita', '0.03': 'Pepperoni', '1.01': 'Chips' } }] }
    const famLines = NOW.buildTicketLines(famOrder, cfg, 'combined').map(l => l.text || '')
    t('a deal with quantities prints "  - 3x Margherita", "  - Pepperoni", "  - 2x Chips" (the item line\'s words)', famLines.includes('  - 3x Margherita') && famLines.includes('  - Pepperoni') && famLines.includes('  - 2x Chips'), famLines)
    const famHtml = NOW.renderOrderLinesHtml([], famOrder.deals, money)
    t('…and its email reads "Family Deal: 3× Margherita, Pepperoni, 2× Chips"', famHtml.includes('Family Deal: 3× Margherita, Pepperoni, 2× Chips'), famHtml.slice(0, 300))
  } catch (e) { t('ticket / email bundles build', false, String(e.message).slice(0, 500)) }

  head('4 · the wiring (source)')
  const menuRoute = read('app/api/menu/[truckId]/route.ts')
  t('menu route: deal_slots for EVERY deal; items carry category_id (deals-1b)', /\n\s*deal_slots: clientDealSlots\(resolveDealSlots\(b, /.test(menuRoute) && /category_id: \(i as any\)\.category_id \?\? null,/.test(menuRoute))
  t('menu route: ONE availability rule — every deal hidden when a choice is gone or a slot can\'t be filled; the slug rule is gone', /filteredBundles = filteredBundles\.filter\(bundle => !unavailableSlot\(resolveDealSlots\(bundle, /.test(menuRoute) && !menuRoute.includes('menuSlotKeys'))
  const manage = read('app/api/manage/route.ts')
  t('manage upsert_bundle: a client that sends no choices (a page from before) writes slot_N_category only — the stored choices stay', manage.includes("for (const n of SLOT_NUMBERS) { delete fields[`slot_${n}_choices`]; delete fields[`slot_${n}_qty`] }"))
  t('manage upsert_bundle: a deleted choice THIS deal already holds is kept (never dropped by saving the name or price); a new one is not', manage.includes('if (!live && !held.has(key)) return false') && manage.includes(".from('bundles_db').select('*').eq('id', id).eq('truck_id', truck.id).maybeSingle()"))
  t('manage upsert_bundle: slot_N_category = the first choice\'s slug (the deployed code keeps working)', manage.includes('fields[`slot_${n}_category`] = c0?.slug || c0?.name || null'))
  t('manage GET: EVERY deal\'s warning names the deleted / empty slot through the existing stockWarning; deleted choices named (deal_gone_names)', manage.includes('return bad ? warningName(bad.slot) : null') && !manage.includes('const slotKeys = [') && manage.includes('deal_gone_names: gone'))
  const mp = read('app/(app)/manage/[token]/page.tsx'), ed = read('components/manage/DealSlotsEditor.tsx')
  t('Manage › Deals: the editor ALWAYS saves its choices (no "untouched deal" path) and the list shows every deal as "qty label"', mp.includes("await api('upsert_bundle', { ...rest, ...draftToFields(slotDraft) })") && !mp.includes('slotsDirty') && !mp.includes('isNewStyleDeal'))
  t('editor: a deleted choice is shown ticked and struck through (untick to remove), named from deal_gone_names', ed.includes('data-deal-gone-choice') && ed.includes('line-through') && mp.includes('gone={editing.deal_gone_names}'))
  const ALLSRC = ['lib/deal-slots.ts', 'lib/deal-slots-resolve.ts', 'components/dashboard/DealsModal.tsx', 'app/api/menu/[truckId]/route.ts', 'app/api/manage/route.ts', 'app/(app)/manage/[token]/page.tsx', 'app/(app)/trucks/[slug]/order/page.tsx', 'components/dashboard/AddOrderPanel.tsx', 'app/(app)/dashboard/[token]/page.tsx', 'components/manage/DealSlotsEditor.tsx']
  t('no old-style branch left: isNewStyleDeal / legacyCategory appear nowhere in the deal code', ALLSRC.every(f => !/isNewStyleDeal|legacyCategory/.test(read(f))), ALLSRC.filter(f => /isNewStyleDeal|legacyCategory/.test(read(f))))
  const submit = read('app/api/orders/submit/route.ts'), action = read('app/api/dashboard/action/route.ts')
  t('submit: checkDealPicks before the card fork; refusal deal_pick_invalid, fails closed', submit.indexOf('checkDealPicks(deals') > 0 && submit.indexOf('checkDealPicks(deals') < submit.indexOf('── 🔴 THE CARD FORK.') && submit.includes("customerErrorBody(locale, 'deal_pick_invalid'"))
  t('dashboard: Add order (manual) and edit both check picks (kErr deal_pick_invalid)', (action.match(/kErr\('deal_pick_invalid'/g) || []).length === 2)
  const dm = read('components/dashboard/DealsModal.tsx')
  t('DealsModal: the old slot markup and slug chips are gone (one path: labels from the choices, matched by id)', !dm.includes("uppercase\">{cat}</label>") && !dm.includes('getBundleSlotCats') && !dm.includes('isNew(') && dm.includes('category_id?: string | null'))
  t('DealsModal: new-style progress, "Choose {i} of {n}…", one-dish auto-fill, Apply gated on every pick', dm.includes("t('slotProgress'") && dm.includes("t('choosePick'") && dm.includes("t('autoFilled'") && dm.includes('picksOf(selectedDeal).every(({ key }) => slotSelections[key])'))
  for (const f of ['components/dashboard/OrderCard.tsx', 'lib/printing/ticket.ts', 'lib/email.ts', 'app/(app)/trucks/[slug]/order/page.tsx', 'components/dashboard/AddOrderPanel.tsx', 'app/(app)/dashboard/[token]/page.tsx'])
    t(`${f}: deal picks shown through groupDealPicks`, read(f).includes('groupDealPicks('))
  const mig = read('supabase/migrations/20261170_deals_1.sql')
  t('migration 20261170: additive (add column / constraint only; no update, delete or drop column)', !/\b(update|delete\s+from|drop\s+column|truncate)\b/i.test(mig.replace(/--.*$/gm, '')) && (mig.match(/add column if not exists/g) || []).length === 12)

  head('5 · the 16 new words, in every language')
  const KEYS = ['deals.slotProgress', 'deals.choosePick', 'deals.autoFilled', 'deals.qtyLabel', 'deals.subLabel', 'manageDeals.howMany', 'manageDeals.slotPanelTitle', 'manageDeals.slotPanelHelp', 'manageDeals.all', 'manageDeals.showsAs', 'manageDeals.done', 'manageDeals.summary', 'manageDeals.fewer', 'manageDeals.more', 'errorsCustomer.deal_pick_invalid', 'errorsKitchen.deal_pick_invalid']
  const get = (o, k) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o)
  const args = msg => { const out = new Set(); const walk = els => { for (const e of els) { if (e.value !== undefined && e.type !== 0) out.add(e.value); if (e.options) for (const o of Object.values(e.options)) walk(o.value) } }; walk(parse(msg, { ignoreTag: false, requiresOtherClause: false })); return [...out].sort().join(',') }
  const enGB = JSON.parse(read('messages/en-GB.json'))
  t('en-GB has all 16', KEYS.every(k => typeof get(enGB, k) === 'string'), KEYS.filter(k => typeof get(enGB, k) !== 'string'))
  const localesSrc = read('lib/i18n/locales.ts')
  const BASES = JSON.parse(localesSrc.match(/export const LANGUAGE_BASES: readonly AppLocale\[\] = (\[[^\]]+\])/)[1].replace(/'/g, '"'))
  const missing = [], bad = []
  for (const loc of BASES) {
    const j = JSON.parse(read(`messages/${loc}.json`))
    for (const k of KEYS) {
      const v = get(j, k)
      if (typeof v !== 'string') { missing.push(`${loc}:${k}`); continue }
      try { if (args(v) !== args(get(enGB, k))) bad.push(`${loc}:${k} args ${args(v)}`) } catch (e) { bad.push(`${loc}:${k} ${e.message}`) }
    }
  }
  t(`all ${BASES.length} language bases have the 16 keys`, missing.length === 0, missing.slice(0, 30))
  t('every translation parses and keeps en-GB\'s placeholders', bad.length === 0, bad.slice(0, 30))
  const enUS = JSON.parse(read('messages/en-US.json'))
  // ⚠️ RE-PINNED (delivery-6, 16 December 2026, docs/delivery-6-report.md): the help line now names single items too.
  t('en-US: "Check a whole category…" (US "check" for "tick")', get(enUS, 'manageDeals.slotPanelHelp') === 'Check a whole category, or open it to pick sub-categories or single items.')
  for (const loc of ['es-AR', 'es-UY', 'es-PY']) {
    const j = JSON.parse(read(`messages/${loc}.json`))
    t(`${loc}: voseo for the new imperatives`, /Eleg[ií]/.test(get(j, 'deals.choosePick') || '') && /Marc[aá]/.test(get(j, 'manageDeals.slotPanelHelp') || ''), [get(j, 'deals.choosePick'), get(j, 'manageDeals.slotPanelHelp')])
  }

  console.log(`\ndeals-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
