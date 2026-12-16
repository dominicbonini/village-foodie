#!/usr/bin/env node
// scripts/delivery-6.cjs — delivery-6 (16 December 2026, docs/delivery-6-report.md), PURE (no database, nothing sent):
//   A · deal slots that hold single dishes — lib/deal-slots.ts / lib/deal-slots-resolve.ts;
//   B · the customer confirmation email: the receipt number at the BOTTOM of the receipt box (GB, rendered in-process, never sent);
//   C · lib/delivery/geo.ts compiles under a harness's own tsconfig (TS2556 gone);
//   D · emails rendered as raw keys (delivery-5 flag 6): a bundling artefact, not the app — shown both ways.
//
//   node scripts/delivery-6.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path'); const os = require('os'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
const CACHE = path.join(REPO, 'node_modules/.cache/delivery-6'); fs.mkdirSync(CACHE, { recursive: true })
const OUT = path.join(REPO, 'docs/delivery-6'); fs.mkdirSync(OUT, { recursive: true })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${label}`) } else { fail++; console.log(`  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

async function bundle(name, contents, opts = {}) {
  const out = path.join(CACHE, `${name}.cjs`)
  await esbuild.build({ stdin: { contents, resolveDir: REPO, loader: 'ts' }, bundle: true, platform: 'node', format: 'cjs', outfile: out, alias: { '@': REPO, ...(opts.alias || {}) },
    logLevel: 'error', target: 'node20', loader: { '.json': 'json' }, external: ['next', 'next/*', 'react', 'react-dom'], define: opts.define || {},
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: '', loader: 'js' }))
    } }] })
  delete require.cache[out]
  return require(out)
}

;(async () => {
  // ══ A · SINGLE DISHES IN A SLOT ═══════════════════════════════════════════════════════════════════════════════════════════
  head('A · deal slots that hold single dishes')
  const S = await bundle('slots', "export * from '@/lib/deal-slots'\nexport * as R from '@/lib/deal-slots-resolve'")
  const R = S.R
  t('parseChoices keeps item_id ({category_id, subcategory_id, item_id}); a category or sub-category choice reads exactly as before',
    JSON.stringify(S.parseChoices([{ category_id: 'c', subcategory_id: 's', item_id: 'i' }, { category_id: 'c' }, { category_id: 'c', subcategory_id: 's' }, { item_id: 'x' }]))
      === JSON.stringify([{ category_id: 'c', subcategory_id: 's', item_id: 'i' }, { category_id: 'c' }, { category_id: 'c', subcategory_id: 's' }]))
  const cats = [{ id: 'piz', name: 'Pizza', slug: 'pizza' }, { id: 'sid', name: 'Sides', slug: 'sides' }, { id: 'pas', name: 'Pasta', slug: 'pasta' }]
  const subs = [{ id: 'mf', category_id: 'sid', name: 'Mozzarella fritta' }, { id: 'ch', category_id: 'sid', name: 'Chips' }]
  const items = [
    { id: 'i1', name: 'Margherita', category_id: 'piz', is_active: true, is_available: true, stock_count: null },
    { id: 'i2', name: 'Mozzarella fritta', category_id: 'sid', subcategory_id: 'mf', is_active: true, is_available: true, stock_count: null },
    { id: 'i3', name: 'Mozzarella balls', category_id: 'sid', subcategory_id: 'mf', is_active: true, is_available: true, stock_count: null },
    { id: 'i4', name: 'Garlic bread', category_id: 'sid', is_active: true, is_available: true, stock_count: null },
    { id: 'i5', name: 'Lasagne', category_id: 'pas', is_active: true, is_available: true, stock_count: null },
    { id: 'i6', name: 'Carbonara', category_id: 'pas', is_active: true, is_available: true, stock_count: null },
  ]
  const duo = { name: 'Fritta Duo test', slot_1_category: 'pizza', slot_1_qty: 1, slot_1_choices: [{ category_id: 'piz' }], slot_2_category: 'sides', slot_2_qty: 2, slot_2_choices: [{ category_id: 'sid', subcategory_id: 'mf', item_id: 'i2' }] }
  const rs = R.resolveDealSlots(duo, cats, subs, items)
  t('resolved: slot 2 = the dish "Mozzarella fritta" (item_id, its name), not its sub-category', JSON.stringify(R.clientDealSlots(rs)[1]) === JSON.stringify({ qty: 2, choices: [{ category: 'Sides', category_id: 'sid', item_id: 'i2', item: 'Mozzarella fritta' }] }), R.clientDealSlots(rs))
  t('server fit: Mozzarella fritta fits; Mozzarella balls (same sub-category) and Garlic bread (same category) do not', R.itemFitsResolved(items[1], rs[1]) && !R.itemFitsResolved(items[2], rs[1]) && !R.itemFitsResolved(items[3], rs[1]))
  t('…a row without an id never fills a single-dish choice (fails safe)', !R.itemFitsResolved({ name: 'Mozzarella fritta', category_id: 'sid', subcategory_id: 'mf' }, rs[1]))
  const ui = S.uiSlotsOf({ deal_slots: R.clientDealSlots(rs) })
  t('browser fit (customer menu, no ids): by name in its category — Mozzarella fritta yes; Mozzarella balls, Garlic bread no', S.itemFitsUiSlot({ name: 'Mozzarella fritta', category_id: 'sid', subcategory_id: 'mf' }, ui[1]) && !S.itemFitsUiSlot({ name: 'Mozzarella balls', category_id: 'sid', subcategory_id: 'mf' }, ui[1]) && !S.itemFitsUiSlot({ name: 'Garlic bread', category_id: 'sid' }, ui[1]))
  t('browser fit (Add order, ids): by id — a same-named dish of another id does not fit', S.itemFitsUiSlot({ id: 'i2', name: 'Mozzarella fritta', category_id: 'sid' }, ui[1]) && !S.itemFitsUiSlot({ id: 'zz', name: 'Mozzarella fritta', category_id: 'sid' }, ui[1]))
  const sub = s => `${s}`
  t('labels: one dish "Mozzarella fritta"; two "Lasagne or Carbonara"; mixed "Pizza or Lasagne"; categories and sub-categories as before ("Pizza, Pasta or Sides › Chips")',
    S.slotLabel([{ category: 'Sides', item: 'Mozzarella fritta' }], 'en-GB', (c, x) => `${c} › ${x}`) === 'Mozzarella fritta'
    && S.slotLabel([{ category: 'Pasta', item: 'Lasagne' }, { category: 'Pasta', item: 'Carbonara' }], 'en-GB', sub) === 'Lasagne or Carbonara'
    && S.slotLabel([{ category: 'Pizza' }, { category: 'Pasta', item: 'Lasagne' }], 'en-GB', sub) === 'Pizza or Lasagne'
    && S.slotLabel([{ category: 'Pizza' }, { category: 'Pasta' }, { category: 'Sides', subcategory: 'Chips' }], 'en-GB', (c, x) => `${c} › ${x}`) === 'Pizza, Pasta or Sides › Chips')
  // The server's check of an order.
  const picks = { 0: 'Margherita', 1: 'Mozzarella fritta', '1.01': 'Mozzarella fritta' }
  const chk = slots => R.checkDealPicks([{ name: 'Fritta Duo test', slots }], [duo], cats, subs, items)
  t('checkDealPicks: the right picks pass; Garlic bread or Mozzarella balls in the dish slot → "dish"; a third fritta → "keys"',
    chk(picks) === null && chk({ ...picks, '1.01': 'Garlic bread' })?.reason === 'dish' && chk({ ...picks, 1: 'Mozzarella balls' })?.reason === 'dish' && chk({ ...picks, '1.02': 'Mozzarella fritta' })?.reason === 'keys')
  t('mixing: [all of Pizza] + [Lasagne] — Margherita and Lasagne fit, Carbonara does not', (() => { const r = R.resolveDealSlots({ slot_1_category: 'pizza', slot_1_choices: [{ category_id: 'piz' }, { category_id: 'pas', item_id: 'i5' }] }, cats, subs, items)[0]; return R.itemFitsResolved(items[0], r) && R.itemFitsResolved(items[4], r) && !R.itemFitsResolved(items[5], r) })())
  // Deleted and sold out.
  const goneRs = R.resolveDealSlots(duo, cats, subs, items.map(i => (i.id === 'i2' ? { ...i, is_active: false } : i)))
  t('a deleted chosen dish: slot gone, named by the dish → unavailable "gone" (the deal hides, as a deleted category)', goneRs[1].gone?.item === 'Mozzarella fritta' && R.unavailableSlot(goneRs, items)?.reason === 'gone' && R.warningName(goneRs[1]) === 'Mozzarella fritta')
  t('a missing chosen dish (not in the rows at all) → gone too', !!R.resolveDealSlots(duo, cats, subs, items.filter(i => i.id !== 'i2'))[1].gone)
  t('the chosen dish sold out → unavailable "stock" (the existing pattern); Mozzarella balls being in stock does not save it', R.unavailableSlot(rs, items.map(i => (i.id === 'i2' ? { ...i, is_available: false } : i)))?.reason === 'stock')
  t('two of it needed, one left (stock 1) → "stock"; two left → offered', R.unavailableSlot(rs, items.map(i => (i.id === 'i2' ? { ...i, stock_count: 1 } : i)))?.reason === 'stock' && R.unavailableSlot(rs, items.map(i => (i.id === 'i2' ? { ...i, stock_count: 2 } : i))) === null)
  // Existing deals: identical to before for a category / sub-category deal, with or without dishes passed.
  const fam = { slot_1_category: 'pizza', slot_1_qty: 4, slot_1_choices: [{ category_id: 'piz' }, { category_id: 'pas' }], slot_2_category: 'sides', slot_2_qty: 2, slot_2_choices: [{ category_id: 'sid', subcategory_id: 'ch' }], slot_3_category: 'sides', slot_3_qty: 2, slot_3_choices: [{ category_id: 'sid', subcategory_id: 'mf' }] }
  t('an existing deal resolves the same with the dishes passed or not (the new argument changes nothing for it)', JSON.stringify(R.resolveDealSlots(fam, cats, subs, items)) === JSON.stringify(R.resolveDealSlots(fam, cats, subs)))
  t('…and its sub-category slot still takes both Mozzarella fritta and Mozzarella balls', R.itemFitsResolved(items[1], R.resolveDealSlots(fam, cats, subs)[2]) && R.itemFitsResolved(items[2], R.resolveDealSlots(fam, cats, subs)[2]))

  // ══ B · THE RECEIPT NUMBER, LOWER DOWN ═════════════════════════════════════════════════════════════════════════════════════
  head('B · GB confirmation email (in-process, production words, never sent): the receipt number at the bottom of the box')
  process.env.NODE_ENV = 'production'
  const M = await bundle('email', "export * as Mail from '@/lib/email'\nexport * as Rc from '@/lib/receipt'", { define: { 'process.env.NODE_ENV': '"production"' } })
  const time = { timeZone: 'Europe/London', timeFormat: '24h', locale: 'en-GB' }
  const money = { currency: 'GBP', locale: 'en-GB' }
  const row = { id: '8', order_key: 'k8', receipt_no: 126, created_at: '2026-12-16T12:41:00Z', total: 12.5, items: [], deals: [{ name: 'Fritta Duo test', price: 12.5, slots: picks, slotModifiers: {}, slotNotes: {} }] }
  const facts = M.Rc.receiptFactsOf(row, { country: 'GB' }, { time, locale: 'en-GB' })
  const e = M.Mail.formatConfirmationEmail({ orderId: '8', orderKey: 'k8', truckName: 'Pizza Kitchen', customerName: 'Sam', slot: '12:30', items: [], deals: row.deals, discountAmt: 0, notes: null, autoAccepted: true,
    phoneCountry: 'GB', money, time, total: 12.5, venueName: 'Market Square', venueTown: 'Halstead', allowCancellation: false, baseUrl: 'https://www.hatchgrab.com', truckSlug: 'test-truck', receipt: facts })
  fs.writeFileSync(path.join(OUT, 'email-gb-receipt.html'), e.html)
  const top = /letter-spacing:0\.06em">([^<]*)/.exec(e.html)?.[1]
  const box = e.html.slice(e.html.indexOf('letter-spacing:0.06em">'), e.html.indexOf('</div>', e.html.indexOf('letter-spacing:0.06em">')))
  t(`receipt facts: "${facts.receiptNo}", sold "${facts.soldAt}"`, facts.receiptNo === 'Receipt no. 126' && /^16\/12\/2026 12:41$/.test(facts.soldAt || ''), facts)
  t(`the top line is the order number only ("${top}") — the date of sale under it, as before`, top === 'Order #8' && box.includes('16/12/2026 12:41'), top)
  t('"Receipt no. 126" is a small grey line at the bottom of the receipt box, after the totals (12 px, #94a3b8)', /<\/table>\s*<p style="margin:10px 0 0;font-size:12px;color:#94a3b8">Receipt no\. 126<\/p>\s*$/.test(box) && e.html.split('Receipt no. 126').length === 2, box.slice(-300))
  const tl = e.text.split('\n'), ri = tl.indexOf('Receipt no. 126')
  t('text part: the receipt number right after the total line, once', ri > 0 && /Total/.test(tl[ri - 1]) && tl.filter(l => l === 'Receipt no. 126').length === 1, tl.slice(0, ri + 2))
  t('words, not keys (subject and body)', !/confirmation\.|charges\.receipt/.test(e.subject + e.html), e.subject)
  t('…the "ready" variant still carries no receipt facts', !M.Mail.formatConfirmationEmail({ orderId: '8', orderKey: 'k8', truckName: 'Pizza Kitchen', customerName: 'Sam', slot: '12:30', items: [], deals: row.deals, discountAmt: 0, notes: null, autoAccepted: true, phoneCountry: 'GB', money, time, total: 12.5, receipt: facts, variant: 'ready' }).html.includes('Receipt no.'))

  // ══ C · geo.ts under a harness's own tsconfig ═══════════════════════════════════════════════════════════════════════════════
  head('C · lib/delivery/geo.ts compiles under a stand-alone tsconfig (as whatsapp-background-jobs-harness writes one)')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'd6-geo-'))
  fs.writeFileSync(path.join(tmp, 'tsconfig.json'), JSON.stringify({ compilerOptions: { module: 'commonjs', target: 'es2020', outDir: tmp, skipLibCheck: true, esModuleInterop: true, moduleResolution: 'node', resolveJsonModule: true, baseUrl: REPO, paths: { '@/*': ['./*'] }, rootDir: REPO }, files: [path.join(REPO, 'lib/whatsapp/alerts.ts'), path.join(REPO, 'lib/delivery/geo.ts')] }))
  let tsOut = ''
  try { execFileSync(path.join(REPO, 'node_modules/.bin/tsc'), ['-p', path.join(tmp, 'tsconfig.json')], { stdio: 'pipe' }) } catch (err) { tsOut = String(err.stdout || err.message) }
  t('tsc: no errors (it was TS2556 at lib/delivery/geo.ts:57 and :58)', tsOut === '', tsOut.slice(0, 600))
  fs.rmSync(tmp, { recursive: true, force: true })

  // ══ D · RAW KEYS IN EMAILS: THE BUNDLE, NOT THE APP ═════════════════════════════════════════════════════════════════════════
  head('D · delivery-5 flag 6 (emails as raw keys): a plain esbuild bundle in development mode, not the app')
  const sub8 = mod => { try { return mod.Mail.formatConfirmationEmail({ orderId: '8', orderKey: 'k8', truckName: 'Pizza Kitchen', customerName: 'Sam', slot: '12:30', items: [], deals: [], discountAmt: 0, notes: null, autoAccepted: true, phoneCountry: 'GB', money, time, total: 1 }).subject } catch (err) { return `THREW ${err.message}` } }
  process.env.NODE_ENV = 'development'
  const devPlain = await bundle('email-dev-plain', "export * as Mail from '@/lib/email'", { define: { 'process.env.NODE_ENV': '"development"' } })
  const plain = sub8(devPlain)
  // What Next does (next-intl's plugin, experimental.messages.precompile: true — dev AND production builds): `use-intl/format-message` is
  // aliased to its format-only build, which takes the precompiled messages lib/i18n/dev-files.ts reads in development.
  const devNext = await bundle('email-dev-next', "export * as Mail from '@/lib/email'", { define: { 'process.env.NODE_ENV': '"development"' }, alias: { 'use-intl/format-message': path.join(REPO, 'node_modules/use-intl/dist/esm/development/format-message/format-only.js') } })
  const asNext = sub8(devNext)
  process.env.NODE_ENV = 'production'
  const prod = sub8(M)
  console.log(`  · development, plain bundle: "${plain.slice(0, 120)}"\n  · development, Next's alias: "${asNext}"\n  · production: "${prod}"`)
  t('a plain bundle in development pairs precompiled messages (dev-files) with use-intl\'s parsing formatter → a raw key or a throw (the 1415 run)', /^confirmation\.|INVALID_MESSAGE|THREW/.test(plain) || plain.includes('confirmation.'), plain)
  t('the same code with Next\'s alias (format-only), in development → words', !/confirmation\.|THREW/.test(asNext) && asNext.length > 0, asNext)
  t('production → words (what every deployed email and every in-process harness with NODE_ENV production renders)', !/confirmation\.|THREW/.test(prod) && prod === asNext, [prod, asNext])

  console.log(`\ndelivery-6: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(String(e && e.stack || e).slice(0, 3000)); process.exit(1) })
