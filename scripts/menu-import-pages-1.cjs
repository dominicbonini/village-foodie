#!/usr/bin/env node
// scripts/menu-import-pages-1.cjs — menu-import-pages-1 (14 December 2026, docs/menu-import-pages-1-report.md).
//   node scripts/menu-import-pages-1.cjs        (NO NETWORK, NO DATABASE — the pure halves; the browser and live half is
//                                                 scripts/menu-import-pages-1-live.cjs)
//   1 · lib/menu-match.ts — dishKey / categoryKey (case, accents, punctuation, "(V)"-type markers; plural only for categories),
//       findExistingDish, canonicaliseCategories (put under the truck's existing category, never a case/space twin) and
//       mergeRepeatedDishes (the same dish on two pages → one item; two different prices are left alone).
//   2 · lib/menu-pages.ts countPdfPages — PDFs of 1–4 pages made by Chromium (object streams) and a hand-written classic one.
//   3 · lib/menu-pages-server.ts readMenuPages — every `file` field in order; over 3 pages / over the total refused.
//   4 · the source: every route that takes an upload reads the pages; Manage shows a failed import; the extraction sends every page.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs'); const os = require('os'); const path = require('path'); const zlib = require('zlib')
const kit = require('./_render-kit.cjs')({ cacheTag: 'menu-import-pages-1' })
const { REPO } = kit

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

/** A classic (no object stream) PDF of n blank pages, written by hand. */
function classicPdf(n) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${Array.from({ length: n }, (_, i) => `${3 + i} 0 R`).join(' ')}] /Count ${n} >>`]
  for (let i = 0; i < n; i++) objs.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>')
  let s = '%PDF-1.4\n'; const offs = []
  objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const x = s.length
  s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`
  return Buffer.from(s, 'latin1')
}
/** A PDF whose page objects live ONLY inside a compressed object stream, and whose page tree has no readable /Count. */
function objStmPdf(n) {
  const inner = Array.from({ length: n }, () => '<< /Type /Page /Parent 2 0 R >>').join('\n')
  const data = zlib.deflateSync(Buffer.from(inner, 'latin1'))
  const head0 = Buffer.from(`%PDF-1.5\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n9 0 obj\n<< /Type /ObjStm /N ${n} /First 0 /Filter /FlateDecode /Length ${data.length} >>\nstream\n`, 'latin1')
  return Buffer.concat([head0, data, Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1')])
}

;(async () => {
  const L = await kit.bundle('mip1', [
    "export { dishKey, categoryKey, sameDish, findExistingDish, findSimilarDish, dishCloseness, canonicaliseCategories, mergeRepeatedDishes } from '@/lib/menu-match'",
    "export { countPdfPages, MAX_MENU_PAGES, MENU_UPLOAD_TOTAL_BYTES, isPdf } from '@/lib/menu-pages'",
    "export { readMenuPages, menuPagesRefusal, serverPagesInFile } from '@/lib/menu-pages-server'",
  ].join('\n'))

  head('1 · the same dish, the same category')
  {
    const same = [['Margherita (V)', 'margherita'], ['MARGHERITA V', 'Margherita'], ['Margherita 🌱', 'Margherita'], ['Crème Brûlée', 'Creme Brulee'],
      ['Pollo & Funghi', 'Pollo and Funghi'], ['Ham & Mushroom', 'HAM AND MUSHROOM'], ['Chips (V, GF)', 'chips'], ['Coca-Cola', 'Coca Cola'], ['  Napoli  ', 'napoli'],
      ['Garlic Bread [vegan]', 'Garlic Bread']]
    for (const [a, b] of same) t(`"${a}" = "${b}"`, L.sameDish(a, b), [L.dishKey(a), L.dishKey(b)])
    const diff = [['Pizza (12 inch)', 'Pizza (9 inch)'], ['Chicken Wings', 'Chicken Wing'], ['Chips', 'Chips & Cheese'], ['Roma', 'Romana'], ['V', ''], ['', '']]
    for (const [a, b] of diff) t(`"${a}" ≠ "${b}"`, !L.sameDish(a, b), [L.dishKey(a), L.dishKey(b)])
    t('a lone marker is kept as the name ("V" stays "v")', L.dishKey('V') === 'v')
    t('categories fold the plural: "PIZZAS" = "Pizza", "Dips & Sauces" = "dip and sauce", "Side Dishes" = "Side Dish", "Glass" stays', L.categoryKey('PIZZAS') === L.categoryKey('Pizza') && L.categoryKey('Dips & Sauces') === 'dip and sauce' && L.categoryKey('Side Dishes') === L.categoryKey('side dish') && L.categoryKey('Glass') === 'glass')
    const existing = [{ id: 'a', name: 'Margherita', category: 'Pizza', price: 10 }, { id: 'b', name: 'Tiramisu', category: 'Desserts', price: 8 }, { id: 'c', name: 'Coca-cola', category: 'Drinks', price: 1.5 }]
    t('findExistingDish: "MARGHERITA V" under "Pizzas" → Margherita (Pizza)', L.findExistingDish({ name: 'MARGHERITA V', category: 'Pizzas' }, existing)?.id === 'a')
    t('findExistingDish: "Tiramisu" under "Dessert" → Tiramisu (Desserts)', L.findExistingDish({ name: 'Tiramisu', category: 'Dessert' }, existing)?.id === 'b')
    t('findExistingDish: "Margherita" under "Pasta" → none (another category)', L.findExistingDish({ name: 'Margherita', category: 'Pasta' }, existing) === null)
    t('findExistingDish: "Coca Cola Zero" → none (another dish)', L.findExistingDish({ name: 'Coca Cola Zero', category: 'Drinks' }, existing) === null)
  }

  head('1b · categories go under the existing ones; one dish twice becomes one item')
  {
    const ext = { categories: ['pizzas', 'Side Dishes', 'Desserts ', 'Pizza'], items: [
      { name: 'Margherita', category: 'pizzas', price: 8 }, { name: 'Chips', category: 'Side Dishes', price: 4 }, { name: 'Tiramisu', category: 'Desserts ', price: 6 },
      { name: 'Roma', category: 'Pizza', price: 9 }, { name: 'Calzone', category: 'CALZONES', price: 13 }] }
    const c = L.canonicaliseCategories(ext, ['Pizza', 'Desserts', 'Drinks'])
    t('"pizzas" and "Pizza" both become the truck\'s "Pizza"; "Desserts " → "Desserts"; "Side Dishes" stays new; "CALZONES" (an item\'s only) is added',
      JSON.stringify(c.categories) === JSON.stringify(['Pizza', 'Side Dishes', 'Desserts', 'CALZONES']), c.categories)
    t('every item\'s category is in the list (commit-menu drops one that is not)', c.items.every(i => c.categories.includes(i.category)), c.items)
    t('a category that differs only by case or spacing is never created twice', new Set(c.categories.map(L.categoryKey)).size === c.categories.length)
    const twins = L.canonicaliseCategories({ categories: ['Side Dishes', 'SIDE DISHES', 'side  dishes'], items: [{ name: 'x', category: 'SIDE DISHES', price: 1 }] }, [])
    t('three spellings of one new category → one ("Side Dishes", the first)', JSON.stringify(twins.categories) === '["Side Dishes"]' && twins.items[0].category === 'Side Dishes', twins)
    const r = L.mergeRepeatedDishes({ items: [
      { name: 'Tiramisu', category: 'Dessert', price: 6, description: '', allergens: ['Eggs'] },
      { name: 'TIRAMISU', category: 'Desserts', price: 6, description: 'Coffee and mascarpone', allergens: ['Dairy'] },
      { name: 'Roma', category: 'Pizza', price: 9 }, { name: 'Roma', category: 'Panini', price: 10 },
      { name: 'Cola', category: 'Drinks', price: 2 }, { name: 'Cola', category: 'Drinks', price: 2.5 },
      { name: 'Chips', category: 'Sides', price: 0, price_missing: true }, { name: 'chips (v)', category: 'Sides', price: 4 }] })
    const names = r.extraction.items.map(i => `${i.name}/${i.category}/${i.price}`)
    t('Tiramisu twice (same price) → one, with the longer description and both allergens', r.extraction.items.filter(i => L.sameDish(i.name, 'tiramisu')).length === 1 && r.extraction.items[0].description === 'Coffee and mascarpone' && r.extraction.items[0].allergens.join() === 'Eggs,Dairy', names)
    t('Roma under Pizza and under Panini → two (different categories)', r.extraction.items.filter(i => i.name === 'Roma').length === 2)
    t('Cola at 2.00 and at 2.50 → two (different prices are left for the operator)', r.extraction.items.filter(i => i.name === 'Cola').length === 2)
    t('Chips with no price + "chips (v)" £4 → one, priced £4', r.extraction.items.filter(i => L.sameDish(i.name, 'chips')).length === 1 && r.extraction.items.find(i => L.sameDish(i.name, 'chips')).price === 4)
    t('merged = 2', r.merged === 2, r.merged)
  }

  head('1c · a close name is labelled "Similar to … on your menu" — never matched, never merged (Q2)')
  {
    const close = [['Napoli', 'Napolitano'], ['Ham & Mushroom', 'Ham & Shroom'], ['Pepperoni', 'Peperoni'], ['Pizza Nutella', 'Nutella Pizza'], ['Roma', 'Romana'], ['Chicken Wings', 'Chicken Wing']]
    const far = [['Chips', 'Chips & Cheese'], ['Margherita', 'Marinara'], ['Napoli', 'Napoli Special'], ['Napoli', 'Cantanapoli'], ['Tiramisu', 'Nutella Cheesecake'], ['Margherita', 'Margherita'], ['Pie', 'Pies']]
    for (const [a, b] of close) t(`close: "${a}" ~ "${b}" (${L.dishCloseness(a, b).toFixed(2)})`, L.dishCloseness(a, b) > 0)
    for (const [a, b] of far) t(`not close: "${a}" / "${b}"${a === b ? ' (the same dish — exact matching\'s job)' : ''}`, L.dishCloseness(a, b) === 0)
    const menu = [{ id: 'n', name: 'Napolitano', category: 'Pizza' }, { id: 's', name: 'Napoli Special', category: 'Pizza' }, { id: 'c', name: 'Cantanapoli', category: 'Pizza' }, { id: 'h', name: 'Ham & Shroom', category: 'Pizza' }]
    t('findSimilarDish: "Napoli" under Pizza → Napolitano (the closest of three Napoli-ish names)', L.findSimilarDish({ name: 'Napoli', category: 'Pizza' }, menu)?.id === 'n')
    t('findSimilarDish: "Ham & Mushroom" under "Pizzas" → Ham & Shroom', L.findSimilarDish({ name: 'Ham & Mushroom', category: 'Pizzas' }, menu)?.id === 'h')
    t('findSimilarDish: "Napoli" under Mains (the pasta) → none (another category)', L.findSimilarDish({ name: 'Napoli', category: 'Mains' }, menu) === null)
    t('findExistingDish still finds none for "Napoli" — exact matching unchanged', L.findExistingDish({ name: 'Napoli', category: 'Pizza' }, menu) === null)
    const mg = read('app/(app)/manage/[token]/page.tsx')
    t('Manage: a similar row is only labelled (_similar), never _skip or _existing', /return near \? \{ \.\.\.it, _similar: \{ name: near\.name \} \} : it/.test(mg) && /data-import-similar-label/.test(mg) && /ti\('review\.similarTo', \{ name: item\._similar\.name \}\)/.test(mg))
  }

  head('2 · a PDF counts by its pages')
  {
    const inflate = async d => new Uint8Array(zlib.inflateSync(d))
    for (const n of [1, 2, 3, 4]) t(`a classic ${n}-page PDF → ${n}`, await L.countPdfPages(new Uint8Array(classicPdf(n)), inflate) === n)
    for (const n of [2, 4]) t(`a ${n}-page PDF whose pages are only inside a compressed object stream → ${n}`, await L.countPdfPages(new Uint8Array(objStmPdf(n)), inflate) === n)
    // Chromium-printed PDFs of the test menu (the live harness makes them; counted when present)
    const dir = process.env.MIP1_PDFS
    if (dir && fs.existsSync(dir)) for (const [f, n] of [['two-page.pdf', 2], ['three-page.pdf', 3], ['four-page.pdf', 4]]) {
      if (fs.existsSync(path.join(dir, f))) t(`Chromium's ${f} → ${n}`, await L.countPdfPages(new Uint8Array(fs.readFileSync(path.join(dir, f))), inflate) === n)
    }
    t('not a PDF at all → 0 (the caller counts it as 1 page)', await L.countPdfPages(new Uint8Array(Buffer.from('hello')), inflate) === 0)
  }

  head('3 · the server reads every page, refuses over 3 pages or over the total')
  {
    const jpg = (name, bytes) => new File([Buffer.alloc(bytes, 1)], name, { type: 'image/jpeg' })
    const pdf = (name, n) => new File([classicPdf(n)], name, { type: 'application/pdf' })
    const form = files => { const f = new FormData(); f.append('token', 'x'); for (const x of files) f.append('file', x); return f }
    let r = await L.readMenuPages(form([jpg('a.jpg', 1000), jpg('b.jpg', 1000)]))
    t('two photos → ok, 2 pages, in order', r.ok && r.pages === 2 && r.files.map(f => f.name).join() === 'a.jpg,b.jpg', r)
    r = await L.readMenuPages(form([jpg('a.jpg', 1000), pdf('m.pdf', 2)]))
    t('a photo + a 2-page PDF → ok, 3 pages', r.ok && r.pages === 3, r)
    r = await L.readMenuPages(form([jpg('a.jpg', 1000), jpg('b.jpg', 1000), jpg('c.jpg', 1000), jpg('d.jpg', 1000)]))
    t('four photos → refused, too_many_pages', !r.ok && r.reason === 'too_many_pages' && r.pages === 4, r)
    r = await L.readMenuPages(form([pdf('m.pdf', 4)]))
    t('one 4-page PDF → refused, too_many_pages', !r.ok && r.reason === 'too_many_pages', r)
    r = await L.readMenuPages(form([jpg('a.jpg', 2_500_000), jpg('b.jpg', 2_000_000)]))
    t(`4.5 MB in all (over ${L.MENU_UPLOAD_TOTAL_BYTES}) → refused, too_big`, !r.ok && r.reason === 'too_big', r)
    r = await L.readMenuPages(form([]))
    t('no file → ok with none (the text path)', r.ok && r.files.length === 0)
    t('the refusal bodies: "Up to 3 pages" / code too_many_pages; file_too_big with mb 4', L.menuPagesRefusal({ ok: false, reason: 'too_many_pages' }).code === 'too_many_pages' && L.menuPagesRefusal({ ok: false, reason: 'too_big' }).params.mb === 4)
  }

  head('4 · the source')
  {
    const ex = read('lib/menu-extract.ts'), pm = read('app/api/manage/process-menu/route.ts'), dm = read('app/api/demo/route.ts'), ad = read('app/api/admin/provision-demo/route.ts')
    t('extractMenu sends every page as its own inlineData part, after one "split across N files" paragraph (only when N > 1)', /for \(const f of files\) parts\.push\(\{ inlineData/.test(ex) && /files\.length > 1\s*\?\s*`\\n\\nTHIS MENU IS SPLIT ACROSS/.test(ex))
    t('…and canonicalises categories, merges repeats and returns existing_items', /canonicaliseCategories\(/.test(ex) && /mergeRepeatedDishes\(/.test(ex) && /existing_items:/.test(ex))
    t('process-menu, /api/demo and Admin\'s provision-demo all read the pages (readMenuPages)', [pm, dm, ad].every(s => /readMenuPages\(/.test(s)))
    const mg = read('app/(app)/manage/[token]/page.tsx')
    t('Manage: every page appended; a non-JSON 413 read as "too big"; the failure is SHOWN (importError), never a silent return', /for \(const f of importFiles\) fd\.append\('file', f\)/.test(mg) && /res\.status === 413/.test(mg) && /setImportError\(/.test(mg) && /data-import-error/.test(mg))
    t('Manage: existing dishes marked and left out; the summary line, "Update price", the "new" chip; priceUpdates to commit-menu', /markExistingDishes\(withImpUids/.test(mg) && /data-import-existing-summary/.test(mg) && /data-import-update-price/.test(mg) && /data-import-new-category/.test(mg) && /priceUpdates:/.test(mg))
    const cm = read('app/api/manage/commit-menu/route.ts')
    t('commit-menu: a price update touches one active row of THIS truck, never on a clear-first commit', /\.eq\('id', id\)\.eq\('truck_id', truck\.id\)\.eq\('is_active', true\)/.test(cm) && /!clearFirst/.test(cm))
    t('the demo bucket keeps every page (page-<n>- names) and Admin › Trucks lists them (files_of)', /page-\$\{i \+ 1\}-/.test(read('lib/demo-menu-files.ts')) && /files_of/.test(read('app/api/admin/demos/route.ts')) && /<DemoMenuFiles/.test(read('app/(app)/admin/page.tsx')))
    const en = JSON.parse(read('messages/en-GB.json'))
    const want = { 'demoUpload.fields.addPage': '+ Add page', 'demoUpload.fields.page': 'Page {n}', 'demoUpload.fields.onePage': '1 page', 'demoUpload.fields.pages': '{n} pages', 'demoUpload.fields.maxPages': 'Up to 3 pages',
      'manageMenuImport.review.alreadyOnMenu': 'Already on your menu', 'manageMenuImport.review.show': 'Show', 'manageMenuImport.review.hide': 'Hide', 'manageMenuImport.review.newPrice': 'new price {price}', 'manageMenuImport.review.updatePrice': 'Update price', 'manageMenuImport.review.existing': 'existing', 'manageMenuImport.review.newCategory': 'new', 'manageMenuImport.review.similarTo': 'Similar to {name} on your menu' }
    const get = k => k.split('.').reduce((a, b) => a?.[b], en)
    t('the brief\'s English strings, exactly', Object.entries(want).every(([k, v]) => get(k) === v), Object.entries(want).filter(([k, v]) => get(k) !== v))
    t('"{count} items left out" as a plural (other = "# items left out")', get('manageMenuImport.review.leftOut') === '{count, plural, one {# item left out} other {# items left out}}')
  }

  console.log(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
