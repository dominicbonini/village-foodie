#!/usr/bin/env node
// scripts/accounting-1-screens.cjs — accounting-1 (25 December 2026, docs/accounting-1-report.md): Manage › Settings › Accounting and Reports'
// "Download for your accounting software", ON SCREEN (GB, en-GB), at 390 px (phone) and 1280 px (laptop), in ONE headless Chromium.
//   node scripts/accounting-1-screens.cjs     (NO dev server, NO build: the real components are bundled for the browser with esbuild and the
//                                              stylesheet compiled from app/(app)/globals.css with Tailwind's own PostCSS plugin — the
//                                              costs-accounts-1-screens pattern; every api() call is answered from fixtures, nothing leaves
//                                              the machine)
//   • SETTINGS — the real AccountingSettings card inside a Settings-style section: not connected (Connect Xero / Connect QuickBooks),
//     connected to Xero (drafts on, last sent, the eight rows, Create these for me, the Stripe note — Send now gone since loyalty-3 9b), paused (cash account
//     deleted: the message and the row marked), a day of failures, revoked, connected to QuickBooks (no drafts switch), Pay as you go (locked).
//   • RE-PINNED (reports-sales-1): REPORTS is Reports › Sales' one accountant card ("For your accountant": the import buttons, the two
//     spreadsheets, Daily summary, the new help line); the rules below are accounting-1's and unchanged.
//   • REPORTS — the real ReportsTab: the accountant card with the four buttons and the line (GB: Xero, QuickBooks, Sage, For your
//     accountant), a download (the note and Xero's help), and a US truck with sales tax (QuickBooks hidden, its line; no Sage).
// Checks: the exact English, nothing sticks out of its box or the screen, no sideways scroll, no page error. Writes
// docs/accounting-1/screens-<step>-<width>.png and screens-results.json (images stay out of git).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/accounting-1')
fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

async function css() {
  const postcss = require(require.resolve('postcss', { paths: [REPO] }))
  const tw = require(require.resolve('@tailwindcss/postcss', { paths: [REPO] }))
  const src = fs.readFileSync(path.join(REPO, 'app/(app)/globals.css'), 'utf8').replace(/@import "leaflet[^"]*";\n?/, '')
  return (await postcss([tw({ base: REPO })]).process(src, { from: path.join(REPO, 'app/(app)/globals.css') })).css
}
const STUBS = {
  'next/navigation': "export const useRouter = () => ({ push(){}, replace(){}, refresh(){}, back(){}, prefetch(){} }); export const usePathname = () => '/manage'; export const useSearchParams = () => new URLSearchParams(location.search); export const useParams = () => ({ token: 'harness' }); export const notFound = () => {}; export const redirect = () => {}",
  'next/link': "import React from 'react'; export default function Link(p) { const { href, children, prefetch, replace, scroll, ...rest } = p; return React.createElement('a', { href: typeof href === 'string' ? href : '#', ...rest }, children) }",
  'next/image': "import React from 'react'; export default function Image(p) { const { src, alt, fill, priority, quality, placeholder, blurDataURL, unoptimized, loader, ...rest } = p; return React.createElement('img', { src: typeof src === 'string' ? src : '', alt, ...rest }) }",
}
async function bundle(entrySrc) {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-acc1-'))
  const entry = path.join(dir, 'entry.tsx'); fs.writeFileSync(entry, entrySrc)
  const MANAGE = path.join(REPO, 'app/(app)/manage/[token]/page.tsx')
  await esbuild.build({
    entryPoints: [entry], bundle: true, outfile: path.join(dir, 'bundle.js'), format: 'iife', platform: 'browser',
    jsx: 'automatic', target: 'es2020', logLevel: 'error', alias: { '@': REPO }, nodePaths: [path.join(REPO, 'node_modules')],
    banner: { js: 'window.process = window.process || { env: {} };' }, loader: { '.svg': 'text', '.png': 'empty' },
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_SUPABASE_URL': '"http://127.0.0.1:9"', 'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '"harness"' },
    plugins: [{ name: 'stubs', setup(b) {
      b.onResolve({ filter: /^next\/(navigation|link|image)$/ }, a => ({ path: a.path, namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: STUBS[a.path], loader: 'js', resolveDir: REPO }))
      b.onLoad({ filter: /app\/\(app\)\/manage\/\[token\]\/page\.tsx$/ }, a => (a.path === MANAGE
        // RE-PINNED (reports-sales-1, 27 December 2026): the download block is now Reports › Sales' ONE accountant card ("For your accountant",
        // the report's dates), so this harness bundles today's page and checks accounting-1's rules (country, QuickBooks' sales tax, the note)
        // on that card. (reports-layout-1 had bundled accounting-1's own layout via scripts/_named-reports-layout-1.cjs.)
        ? { contents: fs.readFileSync(MANAGE, 'utf8') + '\nexport { ReportsTab }\n', loader: 'tsx', resolveDir: path.dirname(MANAGE) } : undefined))
    } }],
  })
  return fs.readFileSync(path.join(dir, 'bundle.js'), 'utf8')
}

const ENTRY = `import { createRoot } from 'react-dom/client'
import { ReportsTab } from '@/app/(app)/manage/[token]/page'
import { AccountingSettings } from '@/components/manage/AccountingSettings'
import { CountrySettingsProvider } from '@/components/CountrySettingsProvider'
import { TruckTimeContext } from '@/components/TruckTimeContext'
import { LEGACY_UK_TIME_SETTINGS } from '@/lib/time-utils'
import { accountRows } from '@/lib/accounts/ledger'
const q = new URLSearchParams(location.search)
const view = q.get('view'), state = q.get('state')
window.__calls = []; window.__toasts = []
const acc = (id, code, name) => ({ id, label: code + ' · ' + name })
const SALES = [acc('A200', '200', 'Sales'), acc('A260', '260', 'Other Revenue')]
const PAYABLE = [acc('ACRD', '612', 'Card reader clearing'), acc('ACSH', '611', 'Cash takings'), acc('ASTR', '610', 'Stripe clearing'), acc('AWLK', '613', 'Walk-up takings'), acc('A090', '090', 'Business Bank Account')]
const ALL = [...SALES, acc('ATIP', '820', 'Tips'), ...PAYABLE]
const rows = (paused) => [
  { row: 'sales', picked: 'A200', choices: ALL }, { row: 'delivery', picked: 'A200', choices: ALL }, { row: 'tips', picked: 'ATIP', choices: ALL },
  { row: 'online', picked: 'ASTR', choices: PAYABLE }, { row: 'cash', picked: paused ? 'AGONE' : 'ACSH', choices: PAYABLE }, { row: 'card', picked: 'ACRD', choices: PAYABLE }, { row: 'unmarked', picked: 'AWLK', choices: PAYABLE }]
const conn = (over) => ({ provider: 'xero', program: 'Xero', orgName: 'Pizza Kitchen Ltd', status: 'active', pauseReason: null, pausePart: null, pausePartLabel: null,
  drafts: true, draftsAvailable: true, lastSent: { at: '2 Dec, 05:04', day: 'Tue 1 Dec', amount: '£604.50', reference: 'HG-20261201-SALES' }, failure: null,
  rows: rows(false), taxRows: [{ key: 'none', rateMilli: null, picked: 'NONE', choices: [{ id: 'NONE', label: 'No VAT' }] }, { key: 'taxable:20000', rateMilli: 20000, picked: 'OUTPUT2', choices: [{ id: 'OUTPUT2', label: '20% (VAT on Income)' }] }],
  creatable: [], chartAt: '2026-12-02T05:04:00Z', stale: false, ...over })
const PAGES = {
  none: { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT', connection: null },
  connected: { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT', connection: conn({ creatable: ['unmarked'] }) },
  paused: { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT', connection: conn({ status: 'paused', pauseReason: 'account_missing', pausePart: 'cash', pausePartLabel: 'Paid at the truck — cash', rows: rows(true), creatable: ['cash'] }) },
  failure: { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT', connection: conn({ failure: { day: 'Tue 1 Dec' } }) },
  revoked: { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT', connection: conn({ status: 'revoked', pauseReason: 'revoked' }) },
  quickbooks: { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT', connection: conn({ provider: 'quickbooks', program: 'QuickBooks', orgName: 'Pizza Kitchen', draftsAvailable: false, lastSent: null }) },
  payg: { available: true, providers: ['xero', 'quickbooks'], planAllows: false, taxWord: 'VAT', connection: null },
}
const api = async (action, body) => {
  window.__calls.push({ action, body })
  if (action === 'get_accounting_settings') return PAGES[state] || PAGES.none
  if (action === 'update_accounting_settings') return { ok: true }
  if (action === 'accounting_send_now') return { ok: true, result: { sent: ['HG-20261201-SALES'], drafted: [] } }
  if (action === 'accounting_create_accounts') return { ok: true, created: ['Walk-up takings'] }
  if (action === 'get_accounting_file') {
    if (body.format === 'offer') return { ...(q.get('country') === 'US' ? { quickbooks: false, sage: false } : { quickbooks: true, sage: true }), ...(q.get('empty') ? { hasSales: false } : body.from ? { hasSales: true } : {}) }
    return { ok: true, filename: 'hatchgrab-' + body.format + '-' + body.from + '-to-' + body.to + '.csv', csv: 'a,b\\n1,2\\n', days: 3, note: body.format === 'accountant' ? null : body.format }
  }
  if (action === 'get_vans') return { vans: [] }
  if (action === 'get_recent_events') return { events: [] }
  if (action === 'get_accounts_settings') return { ok: true, taxYearStart: { month: 4, day: 6 } }
  // accounting-1 review: a period with no orders at all (the accountant card is absent; the download block stands in its own card)
  if (action === 'get_report') return { ok: true, report: q.get('empty') ? { ...report, totalOrders: 0, orders: [], topItems: [], accounts: { ...report.accounts, rows: [] } } : report }
  return {}
}
const ev = { id: 'ev-a', venue_name: 'Market Square', town: 'Ely', van_id: null, event_date: '2026-12-01' }
const orders = [1, 2, 3].map(n => ({ order_key: 'k' + n, id: String(n), customer_name: 'Ann', customer_email: n === 1 ? 'ann@example.test' : null, status: 'collected', slot: '12:30', total: 12, discount_amt: 0,
  created_at: '2026-12-01T12:1' + n + ':00.000Z', items: [{ name: 'Margherita', quantity: 1, unit_price: 12 }], deals: [], event_date: ev.event_date, event_id: ev.id, currency: 'GBP' }))
const arows = accountRows({ orders, payments: [{ order_key: 'k1', kind: 'charge', channel: 'online', amount_minor: 1200, state: 'succeeded' }], costs: [], itemIdByName: {}, tax: { inclusive: true, rateMilli: 20000 }, timeZone: 'Europe/London', currency: 'GBP' })
const report = { totalOrders: 3, orders, eventsMap: { 'ev-a': ev }, eventsByDate: {}, itemCategories: { Margherita: 'Pizzas' }, categoryOrder: ['Pizzas'], topItems: [{ name: 'Margherita', qty: 3, revenue: 36 }], accounts: { rows: arows, currency: 'GBP', taxLabel: 'VAT', taxInclusive: true } }
const truck = { id: 'test-truck', name: 'Pizza Kitchen', plan: 'pro', country: q.get('country') || 'GB', currency: 'GBP', feature_overrides: {} }
const settings = { countryCode: 'GB', currency: 'GBP', locale: 'en-GB', pricesIncludeTax: true, taxLabel: 'VAT', dateOrder: 'dmy', timeFormat: '24h', weekStart: 'monday' }
createRoot(document.getElementById('root')).render(
  <CountrySettingsProvider settings={settings}>
    <TruckTimeContext.Provider value={LEGACY_UK_TIME_SETTINGS}>
      <div className="min-h-screen bg-slate-50 px-4 py-6 max-w-5xl mx-auto">
        {view === 'reports'
          ? <ReportsTab truck={truck} api={api} />
          : <section id="accounting" className="space-y-6" data-settings-accounting="">
              <h2 className="text-lg font-black text-slate-900">Accounting</h2>
              <AccountingSettings api={api} showToast={(m, k) => window.__toasts.push([m, k])} onAvailable={a => { window.__available = a }} connectHref={p => '/api/accounting/connect/' + p + '?token=tok'} />
            </section>}
      </div>
    </TruckTimeContext.Provider>
  </CountrySettingsProvider>)
`

function serve(styles, js) {
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles}</style></head><body class="bg-slate-50"><div id="root"></div><script src="/bundle.js"></script></body></html>`
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/bundle.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js) }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(html)
  })
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(server)))
}
function geometry(sel) {
  const box = document.querySelector(sel)
  if (!box) return null
  const cr = box.getBoundingClientRect()
  const out = []
  for (const el of box.querySelectorAll('*')) {
    const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) continue
    if (el.closest('select') && el.tagName !== 'SELECT') continue
    if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(cr.left)}–${Math.round(cr.right)}`)
  }
  if (cr.right > innerWidth + 0.5 || cr.left < -0.5) out.push(`box ${Math.round(cr.left)}–${Math.round(cr.right)} vs viewport ${innerWidth}`)
  return { out, text: box.innerText.replace(/\s+/g, ' ') }
}

;(async () => {
  const [styles, js] = await Promise.all([css(), bundle(ENTRY)])
  const server = await serve(styles, js)
  const base = `http://127.0.0.1:${server.address().port}`
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  const browser = await pw.chromium.launch()
  const STRIPE = 'Using Stripe\'s own Xero or QuickBooks feed? Match your Stripe payouts to "Stripe clearing", not to Sales, or your sales are counted twice. Stripe\'s fees are the small difference.'
  try {
    for (const width of [390, 1280]) {
      const W = String(width)
      const open = async (query, sel) => {
        const ctx = await browser.newContext({ viewport: { width, height: width <= 430 ? 844 : 900 }, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: 'Europe/London', isMobile: width <= 430, hasTouch: width <= 430 })
        const page = await ctx.newPage()
        const errors = []; page.on('pageerror', e => errors.push(String(e)))
        await page.route('**/*', r => (new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort()))
        await page.goto(`${base}/?${query}`)
        await page.waitForSelector(sel, { timeout: 20000 })
        await page.waitForTimeout(300)
        return { ctx, page, errors }
      }
      const check = async (page, step, sel) => {
        const g = await page.evaluate(geometry, sel)
        t(`${W} ${step}: nothing sticks out of the section or the screen`, g && g.out.length === 0, g && g.out.slice(0, 5).join(' / '))
        t(`${W} ${step}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
        return g ? g.text : ''
      }
      const shot = (page, step, sel) => page.locator(sel).screenshot({ path: path.join(OUT, `screens-${step}-${W}.png`) })
      const SEL = '#accounting'

      head(`SETTINGS ${W}`)
      {
        const { ctx, page, errors } = await open('state=none', '[data-accounting-header]')
        const txt = await check(page, 'not connected', SEL)
        t(`${W} not connected: "Accounting" + "Pro and Unlimited" badge + the subtitle`, txt.includes('Accounting') && txt.includes('Pro and Unlimited') && txt.includes("Each morning, yesterday's sales go to your accounting software as one daily summary. Nothing to do at the truck."), txt.slice(0, 300))
        t(`${W} not connected: "Connect Xero" / "Connect QuickBooks" → the connect route`, (await page.locator('[data-accounting-connect-button="xero"]').innerText()).trim() === 'Connect Xero' && (await page.locator('[data-accounting-connect-button="quickbooks"]').innerText()).trim() === 'Connect QuickBooks'
          && (await page.locator('[data-accounting-connect-button="xero"]').getAttribute('href')) === '/api/accounting/connect/xero?token=tok')
        t(`${W} not connected: the Stripe note`, txt.includes(STRIPE))
        t(`${W} not connected: the section says it is available (the jump-bar entry appears)`, await page.evaluate(() => window.__available === true))
        await shot(page, '1-not-connected', SEL)
        t(`${W} not connected: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('state=connected', '[data-accounting-connected]')
        const txt = await check(page, 'connected', SEL)
        t(`${W} connected: "✓ Connected to Xero · Pizza Kitchen Ltd"`, txt.includes('✓ Connected to Xero · Pizza Kitchen Ltd'))
        t(`${W} connected: "Last sent: 2 Dec, 05:04 · sales for Tue 1 Dec · £604.50 · HG-20261201-SALES"`, txt.includes('Last sent: 2 Dec, 05:04 · sales for Tue 1 Dec · £604.50 · HG-20261201-SALES'))
        t(`${W} connected: "WHERE EACH PART GOES — picked for you; your accountant can change them"`, txt.includes('WHERE EACH PART GOES — picked for you; your accountant can change them'))
        // ⚠️ RE-PINNED (stamps-colour-1): "Registered for VAT?" → "VAT rates" with the help line "Match each rate you charge to the same rate in Xero."
        t(`${W} connected: the VAT row reads "VAT rates" with the help line "Match each rate you charge to the same rate in Xero."`, (await page.locator('[data-accounting-row="tax"]').innerText()).replace(/\s+/g, ' ').includes('VAT rates Match each rate you charge to the same rate in Xero.'))
        const labels = ['Food and drink sales', 'VAT rates', 'Delivery charges', 'Tips', 'Paid online by card', 'Paid at the truck — cash', 'Paid at the truck — card', 'Paid at the truck — not marked']
        const order = await page.evaluate(() => [...document.querySelectorAll('[data-accounting-row]')].map(r => r.getAttribute('data-accounting-row')))
        t(`${W} connected: the eight rows in the brief's order, each a dropdown`, labels.every(l => txt.includes(l)) && order.join() === 'sales,tax,delivery,tips,online,cash,card,unmarked' && (await page.locator('[data-accounting-row] select').count()) === 9, order)
        t(`${W} connected: the picks shown (200 · Sales, 610 · Stripe clearing, 20% (VAT on Income))`, (await page.locator('[data-accounting-row="sales"] select').inputValue()) === 'A200' && (await page.locator('[data-accounting-row="online"] select').inputValue()) === 'ASTR' && await page.evaluate(() => [...document.querySelectorAll('[data-accounting-row="tax"] select')].some(s => s.selectedOptions[0]?.textContent === '20% (VAT on Income)')))
        // loyalty-3 9b: "Send now" left Settings (it stays on Reports › Accounting); "See what's been sent ›" stays
        t(`${W} connected: "Create these for me", the drafts switch (on), "Disconnect" — and no "Send now" (loyalty-3 9b)`, txt.includes('Create these for me') && txt.includes("Send as drafts — check them in Xero first. Turn off when you're happy.") && (await page.locator('[data-accounting-drafts] [role=switch]').getAttribute('aria-checked')) === 'true' && !txt.includes('Send now') && (await page.locator('[data-accounting-send-now]').count()) === 0 && txt.includes('Disconnect'))
        await shot(page, '2-connected', SEL)
        await page.locator('[data-accounting-row="cash"] select').selectOption('A090'); await page.waitForTimeout(300)
        t(`${W} a new pick saves straight away ("Saved")`, await page.evaluate(() => window.__calls.some(c => c.action === 'update_accounting_settings' && c.body.accounts && c.body.accounts.cash === 'A090') && window.__toasts.some(x => x[0] === 'Saved')))
        await page.locator('[data-accounting-drafts] [role=switch]').click(); await page.waitForTimeout(300)
        t(`${W} the drafts switch saves (drafts: false)`, await page.evaluate(() => window.__calls.some(c => c.action === 'update_accounting_settings' && c.body.drafts === false)))
        t(`${W} connected: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('state=paused', '[data-accounting-paused]')
        const txt = await check(page, 'paused', SEL)
        t(`${W} paused: "Pick the account for Paid at the truck — cash again" and the note`, txt.includes('Pick the account for Paid at the truck — cash again') && txt.includes('Sending is paused until then. Nothing goes to a different account instead.'))
        t(`${W} paused: the cash row is marked (no "Send now" in Settings since loyalty-3 9b)`, (await page.locator('[data-accounting-row="cash"][data-marked="1"]').count()) === 1 && (await page.locator('[data-accounting-send-now]').count()) === 0)
        await shot(page, '3-paused', SEL)
        t(`${W} paused: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page } = await open('state=failure', '[data-accounting-failure]')
        const txt = await check(page, 'failure', SEL)
        t(`${W} a day of failures: "Couldn't send Tue 1 Dec. We'll keep trying."`, txt.includes("Couldn't send Tue 1 Dec. We'll keep trying."))
        await shot(page, '4-failure', SEL)
        await ctx.close()
      }
      {
        const { ctx, page } = await open('state=revoked', '[data-accounting-revoked]')
        const txt = await check(page, 'revoked', SEL)
        t(`${W} revoked: "Xero is no longer connected. Connect again to keep sending." with the connect buttons`, txt.includes('Xero is no longer connected. Connect again to keep sending.') && (await page.locator('[data-accounting-connect-button]').count()) === 2)
        await ctx.close()
      }
      {
        const { ctx, page } = await open('state=quickbooks', '[data-accounting-connected]')
        const txt = await check(page, 'quickbooks', SEL)
        t(`${W} QuickBooks: connected, no drafts switch (QuickBooks has no drafts), "Nothing sent yet…"`, txt.includes('✓ Connected to QuickBooks · Pizza Kitchen') && (await page.locator('[data-accounting-drafts]').count()) === 0 && txt.includes('Nothing sent yet. Each finished trading day goes the next morning.'))
        await shot(page, '5-quickbooks', SEL)
        await ctx.close()
      }
      {
        const { ctx, page } = await open('state=payg', '[data-accounting-locked]')
        const txt = await check(page, 'payg', SEL)
        t(`${W} Pay as you go: locked — "Available on Pro and Unlimited", the files line, no connect button`, txt.includes('Available on Pro and Unlimited') && txt.includes('You can still download import files for Xero, QuickBooks and Sage in Reports.') && (await page.locator('[data-accounting-connect-button]').count()) === 0)
        await shot(page, '6-payg-locked', SEL)
        await ctx.close()
      }

      head(`REPORTS ${W}`)
      {
        const { ctx, page, errors } = await open('view=reports', '[data-accounting-downloads]')
        await page.locator('[data-accounting-downloads]').scrollIntoViewIfNeeded()
        const txt = await check(page, 'reports', '[data-accounting-downloads]')
        t(`${W} RE-PINNED (reports-sales-1): one card "For your accountant", the two existing CSVs in it as "⬇ Orders (spreadsheet)" / "⬇ Events (spreadsheet)"`, txt.startsWith('For your accountant') && (await page.locator('[data-accounting-downloads] [data-accounts-download="orders"]').innerText()) === '⬇ Orders (spreadsheet)' && (await page.locator('[data-accounting-downloads] [data-accounts-download="events"]').innerText()) === '⬇ Events (spreadsheet)', txt.slice(0, 200))
        const btns = await page.evaluate(() => [...document.querySelectorAll('[data-accounting-download]')].map(b => b.textContent.trim()))
        t(`${W} RE-PINNED (reports-sales-1): reports (GB): "⬇ Xero", "⬇ QuickBooks", "⬇ Sage", "⬇ Daily summary" (was "⬇ For your accountant")`, btns.join('|') === '⬇ Xero|⬇ QuickBooks|⬇ Sage|⬇ Daily summary', btns)
        t(`${W} RE-PINNED (reports-sales-1): the help line "Xero, QuickBooks and Sage files import straight into that program. …"`, txt.includes('Xero, QuickBooks and Sage files import straight into that program. The spreadsheets open in Excel or Numbers. FreeAgent: give your accountant the daily summary.'))
        t(`${W} reports (GB): Sage's help line (the "HatchGrab daily sales" customer first)`, txt.includes('In Sage, first create a customer called “HatchGrab daily sales” with the reference HATCHGRAB. Then import the file under Sales › Quick entries.'))
        await shot(page, '7-reports', '[data-accounting-downloads]')
        const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.locator('[data-accounting-download="xero"]').click()])
        await page.waitForTimeout(300)
        const note = await page.locator('[data-accounting-note]').innerText().catch(() => '')
        t(`${W} ⬇ Xero: the file downloads (hatchgrab-xero-…csv), "Downloaded 3 days" and Xero's import help`, dl && /^hatchgrab-xero-\d{4}-\d{2}-\d{2}-to-\d{4}-\d{2}-\d{2}\.csv$/.test(dl.suggestedFilename()) && note.includes('Downloaded 3 days') && note.includes('In Xero, go to Sales › Invoices › Import. Credit notes are in the same file.'), [dl && dl.suggestedFilename(), note])
        await check(page, 'reports after download', '[data-accounting-downloads]')
        await shot(page, '8-reports-downloaded', '[data-accounting-downloads]')
        t(`${W} reports: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page } = await open('view=reports&country=US', '[data-accounting-downloads]')
        await page.locator('[data-accounting-downloads]').scrollIntoViewIfNeeded()
        const txt = await check(page, 'reports US', '[data-accounting-downloads]')
        const btns = await page.evaluate(() => [...document.querySelectorAll('[data-accounting-download]')].map(b => b.textContent.trim()))
        t(`${W} RE-PINNED (reports-sales-1; "⬇ Daily summary"): reports (US with sales tax): no QuickBooks, no Sage; the line "QuickBooks can't import invoices when sales tax is set up…"`, btns.join('|') === '⬇ Xero|⬇ Daily summary' && txt.includes("QuickBooks can't import invoices when sales tax is set up. Use the daily summary, or connect QuickBooks in Settings.")   /* RE-PINNED (reports-sales-1 Q1): "daily summary" */, btns)
        await shot(page, '9-reports-us', '[data-accounting-downloads]')
        await ctx.close()
      }
      {
        // accounting-1 review (6c): no orders in the period → the block in its own card; no sales in its dates → the sentence, no buttons
        const { ctx, page, errors } = await open('view=reports&empty=1', '[data-accounting-no-sales]')
        await page.locator('[data-accounting-downloads]').scrollIntoViewIfNeeded()
        const txt = await check(page, 'reports no sales', '[data-accounting-downloads]')
        t(`${W} RE-PINNED (reports-sales-1): reports, no orders: no Money card; the accountant card still shows (for the report's dates)`, (await page.locator('[data-accounts]').count()) === 0 && (await page.locator('[data-accounting-downloads]').count()) === 1)
        t(`${W} RE-PINNED (reports-sales-1): reports, no sales: "No sales in these dates." instead of the buttons; the report's own filter picks other dates (no dates in the card)`, txt.includes('No sales in these dates.') && (await page.locator('[data-accounting-download]').count()) === 0 && (await page.locator('[data-accounting-from]').count()) === 0)
        t(`${W} reports, no sales: no page error`, !errors.length, errors.join(' / '))
        await shot(page, '10-reports-no-sales', '[data-accounting-downloads]')
        await ctx.close()
      }
    }
  } finally { await browser.close(); server.close() }
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, results }, null, 1))
  console.log(`\naccounting-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
