#!/usr/bin/env node
// scripts/menu-order-1.cjs — menu-order-1 (16 December 2026, docs/menu-order-1-report.md), PURE (no database, nothing sent):
//   · lib/menu-order.ts — the dishes in Manage's own order (category → sub-category group, none first → sort_order → name);
//   · components/manage/ReorderDrag.tsx — each list answers only for its own rows (a dish's drag never moves its category);
//   · the wiring: /api/manage update_item_order (sort_order only, this truck only), /api/menu returns that order, Add order keeps it,
//     Manage's own read breaks a tie by name, the dish rows use reorderRowProps + DragHandle, the photo slot lets a row drag through.
//
//   node scripts/menu-order-1.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
const CACHE = path.join(REPO, 'node_modules/.cache/menu-order-1'); fs.mkdirSync(CACHE, { recursive: true })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${label}`) } else { fail++; console.log(`  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = p => fs.readFileSync(path.join(REPO, p), 'utf8')

;(async () => {
  head('lib/menu-order.ts — Manage\'s own order')
  const out = path.join(CACHE, 'menu-order.cjs')
  await esbuild.build({ entryPoints: [path.join(REPO, 'lib/menu-order.ts')], bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'error', target: 'node20' })
  const { sortMenuItemsLikeManage: sort } = require(out)
  const cats = [{ id: 'piz' }, { id: 'sid' }]
  const subs = [{ id: 'chips', category_id: 'sid', sort_order: 2 }, { id: 'moz', category_id: 'sid', sort_order: 1 }, { id: 'spec', category_id: 'piz', sort_order: 1 }]
  const items = [
    { name: 'Mozzarella balls', category_id: 'sid', subcategory_id: 'moz', sort_order: 1 },
    { name: 'Garlic bread', category_id: 'sid', subcategory_id: null, sort_order: 2 },
    { name: 'Chips', category_id: 'sid', subcategory_id: 'chips', sort_order: 1 },
    { name: 'Mozzarella fritta', category_id: 'sid', subcategory_id: 'moz', sort_order: 2 },
    { name: 'Bruschetta', category_id: 'sid', subcategory_id: null, sort_order: 1 },
    { name: 'Genovese', category_id: 'piz', subcategory_id: 'spec', sort_order: 1 },
    { name: 'Marinara', category_id: 'piz', subcategory_id: null, sort_order: 5 },
    { name: 'Focaccia', category_id: 'piz', subcategory_id: null, sort_order: 5 },
    { name: 'Orphan', category_id: 'sid', subcategory_id: 'gone', sort_order: 3 },
    { name: 'Foreign sub', category_id: 'sid', subcategory_id: 'spec', sort_order: 0 },
    { name: 'No category', category_id: null, subcategory_id: null, sort_order: 1 },
  ]
  const got = sort(items, cats, subs).map(i => i.name)
  t('category order; inside it the ungrouped dishes first, then each sub-category by its own order; sort_order; name on a tie',
    JSON.stringify(got) === JSON.stringify(['Focaccia', 'Marinara', 'Genovese', 'Foreign sub', 'Bruschetta', 'Garlic bread', 'Orphan', 'Mozzarella balls', 'Mozzarella fritta', 'Chips', 'No category']), got)
  t('…a group\'s 1, 2, 3 never interleaves with another group\'s (Bruschetta 1 and Chips 1 are in different groups)', got.indexOf('Garlic bread') < got.indexOf('Chips'))
  t('…a dish whose sub-category is gone, or belongs to another category, reads as ungrouped (as groupBySubcategory does)', got.indexOf('Orphan') < got.indexOf('Mozzarella balls') && got.indexOf('Foreign sub') < got.indexOf('Bruschetta'))
  t('…a NULL sort_order goes last in its group, like Postgres', JSON.stringify(sort([{ name: 'B', category_id: 'piz', sort_order: null }, { name: 'A', category_id: 'piz', sort_order: 9 }], cats, []).map(i => i.name)) === '["A","B"]')
  t('…the input is not changed', items[0].name === 'Mozzarella balls')

  head('components/manage/ReorderDrag.tsx — each list answers for its own rows')
  const rd = read('components/manage/ReorderDrag.tsx')
  t('dragstart stops at the row and remembers it; dragend forgets it', /onDragStart:[\s\S]{0,200}e\.stopPropagation\(\)[\s\S]{0,120}draggingId = row\.id/.test(rd) && /onDragEnd:[\s\S]{0,80}draggingId = null/.test(rd))
  t('dragover / dragleave / drop act only when the dragged row is in THIS list (ours()), else pass up untouched', (rd.match(/if \(!ours\(\)\) return/g) || []).length === 3 && /const ours = \(\) => draggingId != null && list\.some\(r => r\.id === draggingId\)/.test(rd))
  t('the drop line, the lifted row and the "drop on a row → its place" rule are unchanged', /borderTop = '3px solid #fb923c'/.test(rd) && /border = '2px dashed #fb923c'/.test(rd) && /next\.splice\(targetIndex, 0, removed\)/.test(rd))
  const ids = read('components/manage/ImageDropSlot.tsx')
  t('the photo slot lets a row being reordered pass through (isReorderDragging); a file drop as before', /isReorderDragging/.test(ids) && /if \(!isReorderDragging\(\)\) h\(e\)/.test(ids))

  head('the wiring')
  const page = read('app/(app)/manage/[token]/page.tsx')
  const rowAt = page.indexOf('{group.items.map((item, itemIndex) => (')
  const row = page.slice(rowAt, rowAt + 2400)
  t('Manage › Menu › Items: each dish row spreads reorderRowProps(group.items, …) — its OWN group — and shows DragHandle before the photo',
    rowAt > 0 && /\{\.\.\.reorderRowProps\(group\.items, itemIndex,/.test(row) && row.indexOf('<DragHandle') < row.indexOf('<ImageDropSlot') && row.indexOf('<DragHandle') > 0)
  t('…saves update_item_order 1, 2, 3 … for that group, reloads, and shows "Item order updated" (menu-order-1, Dominic 16 Dec 2026)', /api\('update_item_order', \{ id: it\.id, sort_order: i \+ 1 \}\)/.test(row) && /reload\(\)\s*\n\s*showToast\(t\('toast\.itemOrderUpdated'\)\)/.test(row))
  t('…the category list keeps "Category order updated"; the dish rows never show it', (page.match(/showToast\(t\('toast\.categoryOrderUpdated'\)\)/g) || []).length === 1 && !/toast\.categoryOrderUpdated/.test(row) && page.indexOf("showToast(t('toast.categoryOrderUpdated'))") < rowAt)
  {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..')
    const bases = fs.readdirSync(path.join(root, 'messages')).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(root, 'messages', f), 'utf8'))]).filter(([, j]) => j.manageMenu && j.manageMenu.toast && 'categoryOrderUpdated' in j.manageMenu.toast)
    const noKey = bases.filter(([, j]) => !(typeof j.manageMenu.toast.itemOrderUpdated === 'string' && j.manageMenu.toast.itemOrderUpdated.trim())).map(([l]) => l)
    const sameAsCat = bases.filter(([l, j]) => j.manageMenu.toast.itemOrderUpdated === j.manageMenu.toast.categoryOrderUpdated).map(([l]) => l)
    const gb = bases.find(([l]) => l === 'en-GB')
    t(`manageMenu.toast.itemOrderUpdated in every messages file that has categoryOrderUpdated (${bases.length}), never the same words; en-GB "Item order updated"`, bases.length >= 61 && !noKey.length && !sameAsCat.length && gb && gb[1].manageMenu.toast.itemOrderUpdated === 'Item order updated', { n: bases.length, noKey, sameAsCat })
    const backs = fs.readdirSync(path.join(root, 'docs/i18n/back')).filter(f => f.endsWith('.json')).map(f => [f, JSON.parse(fs.readFileSync(path.join(root, 'docs/i18n/back', f), 'utf8'))]).filter(([, j]) => 'manageMenu.toast.categoryOrderUpdated' in j)
    const noBack = backs.filter(([, j]) => !j['manageMenu.toast.itemOrderUpdated']).map(([f]) => f)
    t(`…and a back-translation beside every categoryOrderUpdated one (${backs.length})`, backs.length >= 60 && !noBack.length, noBack)
  }
  t('…no copy of the mechanism: one import, used by categories, deals and dishes', (page.match(/from '@\/components\/manage\/ReorderDrag'/g) || []).length === 1 && (page.match(/reorderRowProps\(/g) || []).length === 3 && !/onDragStart=/.test(page))
  const mr = read('app/api/manage/route.ts')
  t('/api/manage update_item_order: in the Menu actions; writes sort_order ONLY, this truck\'s dish only; refuses a non-integer; 404 when not this truck\'s',
    /'update_category_order', 'update_item_order'/.test(mr) && /\.from\('menu_items_db'\)\.update\(\{ sort_order \}\)\.eq\('id', id\)\.eq\('truck_id', truck\.id\)/.test(mr) && /!Number\.isInteger\(sort_order\)/.test(mr) && /not_found/.test(mr))
  t('/api/manage GET: dishes by sort_order, then name', /from\('menu_items_db'\)\.select\('\*'\)\.eq\('truck_id', truck\.id\)\.eq\('is_active', true\)\.order\('sort_order'\)\.order\('name'\)/.test(mr))
  const menu = read('app/api/menu/[truckId]/route.ts')
  t('/api/menu: reads by sort_order then name, and returns sortMenuItemsLikeManage(…) — the order every page reads', /\.order\('sort_order', \{ ascending: true \}\)[^\n]*\n\s*\.order\('name'\),/.test(menu) && /const items = itemsUnsorted \? sortMenuItemsLikeManage\(itemsUnsorted, categories \|\| \[\], subcategories \|\| \[\]\)/.test(menu))
  const aop = read('components/dashboard/AddOrderPanel.tsx')
  const sm = aop.slice(aop.indexOf('const sortMenuItems'), aop.indexOf('const sortMenuItems') + 400)
  t('Add order: no longer alphabetical — keeps the menu\'s order (a stable sort on the future priority only)', /return \[\.\.\.items\]\.sort\(\(a, b\) => priorityOf\(b\) - priorityOf\(a\)\)/.test(sm) && !/localeCompare/.test(sm))

  console.log(`\nmenu-order-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
