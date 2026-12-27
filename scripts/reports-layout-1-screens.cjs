#!/usr/bin/env node
// scripts/reports-layout-1-screens.cjs — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md): Manage › Reports' three
// pills ON SCREEN (GB, en-GB), at 390 px (phone) and 1280 px (laptop), in ONE headless Chromium.
//   node scripts/reports-layout-1-screens.cjs   (NO dev server, NO build: the real components are bundled for the browser with esbuild and
//                                                the stylesheet compiled from app/(app)/globals.css with Tailwind's own PostCSS plugin — the
//                                                accounting-1-screens pattern; every api() call is answered from fixtures, nothing leaves the
//                                                machine; never a live truck)
//   • THE PILLS — Sales & profit (default) / Forecasts / Accounting, the Settings pill style.
//   • SALES & PROFIT — the page as accounting-1 left it (scripts/_named-reports-layout-1.cjs asBefore) against now: the same words, less
//     the accounting download block only; screenshots of both.
//   • FORECASTS — the Next market card in its three states (forecast / new pitch / prep only), Show details, Full list › and Print, the
//     next 7 days (rows, the week's total, the prep list CSV — its totals checked against the fixture), How close were we? (In range /
//     Busier / Quieter, the note), a market with no forecast, no markets, and Pay as you go (locked).
//   • ACCOUNTING — the status card connected (drafts on and off), not connected, Pay as you go, connections off; Daily summaries with every
//     status (Sent, Sent as draft, Couldn't send — retrying, Paused — pick an account again, Nothing to send, Waiting — close {event} to
//     finish this day, Not trading) and a refund; Details and its download (the accountant file, that one day); Send now; Settings ›; the
//     range picker; the download block — the same requests and the same bytes as from Sales & profit before.
//   • SETTINGS › ACCOUNTING — "See what's been sent ›" and "{day} is waiting for {event} to be closed."
// The Daily summaries fixture is the REAL server answer scripts/reports-layout-1.cjs writes (docs/reports-layout-1/history-example.json,
// lib/accounting/history.ts over its in-memory database), with days re-labelled as the server would in en-GB and the statuses it cannot
// reach in that fixture (draft, failed, paused, a refund) set on copies of its sent day.
// RE-PINNED (reports-sales-1, 27 December 2026): two pills (Sales / Forecasts). The ACCOUNTING checks now run on "Sent to …" inside
// Reports › Sales (the applied dates; no own range picker; not connected = one line; Pay as you go / switched off = nothing) and the one
// accountant card; the import buttons are still compared byte for byte with accounting-1's page (1641a646 undone, its AccountingDownloads).
// Checks: the exact English, nothing sticks out of its box or the screen, no sideways scroll, no page error. Writes
// docs/reports-layout-1/screens-<step>-<width>.png and screens-results.json (images stay out of git).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const os = require('os'); const path = require('path'); const http = require('http')
const REPO = path.resolve(__dirname, '..')
const OUT = path.join(REPO, 'docs/reports-layout-1')
fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const results = []
const t = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)

// ── fixtures (built here, handed to the page as window.__FX) ─────────────────────────────────────────────────────────────────────────
const TZ = 'Europe/London'
const ymd = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
const TODAY = ymd(new Date())
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const dayLabel = day => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`))
const prepDish = (dish, total) => ({ dish, total, ahead: total, atMarket: 0, combos: [{ options: [], count: total }], options: {} })
const prepOf = (orders, list) => { const dishes = list.map(([d, n]) => prepDish(d, n)); return { orders, units: list.reduce((s, x) => s + x[1], 0), slots: [], dishes, options: {}, counts: { counted: orders, pending: 0 }, pending: { orders: 0, units: 0, slots: [], dishes: [], options: {} }, notes: null } }
const WEATHER = { credit: 'Weather data from MET Norway (CC BY 4.0)', readings: [{ kind: 'evening_before', status: 'ok', tempMinC: 9.2, tempMaxC: 13.6, precipMm: 1.4, symbol: 'lightrain_day', fetchedAt: new Date(Date.now() - 3600e3).toISOString() }] }
const NO_WEATHER = { credit: 'Weather data from MET Norway (CC BY 4.0)', readings: [] }
const note = (id, body) => ({ id, body, createdAt: new Date(Date.now() - 7 * 864e5).toISOString() })
const dish = (i, name, expected, low, high, extra = {}) => ({ key: `item-${i}`, dish: name, aheadNow: 0, expected, low, high, soldOutRaised: false, ranOutLastTime: false, ...extra })
function okForecast(orders, dishes, over = {}) {
  return { model: 'v2', status: 'ok', kind: 'regular', level: 'kind_place', historyLabel: 'good', hoursBefore: 26, orders: { aheadNow: 14, ...orders }, units: null, usuallyAheadShare: 0.18,
    compared: [7, 14, 21, 28, 35, 42].map((d, i) => ({ id: `past-${i}`, date: addDays(TODAY, -d), venue: 'Market Square', kind: 'regular', orders: [84, 77, 92, 71, 88, 80][i], weight: 1 })),
    leftOut: [{ id: 'past-x', date: addDays(TODAY, -49), venue: 'Market Square', reason: 'closed_early' }],
    soldOut: [{ id: 'past-0', date: addDays(TODAY, -7), dish: 'Nduja & Honey', how: 'sold_out', lostUnits: 6 }], notRaised: { temporary: 0, notOffered: 0, paused: 0 }, atThisPlace: 6, dishes, ...over }
}
const NEW_F = { model: 'v2', status: 'not_enough_history', kind: 'one_off', level: null, historyLabel: null, hoursBefore: 50, orders: { aheadNow: 3, expected: null, low: null, high: null, spread: null },
  units: null, usuallyAheadShare: null, compared: [], leftOut: [], soldOut: [], notRaised: { temporary: 0, notOffered: 0, paused: 0 }, atThisPlace: 0, dishes: [] }
const D1 = [dish(0, 'Margherita', 48, 41, 56), dish(1, 'Pepperoni', 36, 30, 43), dish(2, 'Nduja & Honey', 27, 22, 33, { soldOutRaised: true, ranOutLastTime: true }), dish(3, 'Garlic Bread', 29, 24, 35), dish(4, 'San Pellegrino', 20, 15, 26), dish(5, 'Tiramisu', 8, 5, 12)]
const D2 = [dish(0, 'Margherita', 30, 25, 36), dish(1, 'Pepperoni', 22, 18, 27), dish(3, 'Garlic Bread', 18, 14, 23), dish(4, 'San Pellegrino', 12, 9, 16)]
const D4 = [dish(0, 'Margherita', 40, 34, 47), dish(1, 'Pepperoni', 31, 26, 37), dish(2, 'Nduja & Honey', 21, 17, 26), dish(3, 'Garlic Bread', 24, 19, 30)]
const ev = (id, n, start, end, venue) => ({ id, date: addDays(TODAY, n), start, end, status: 'confirmed', venue, isPrivate: false, place: venue.toLowerCase() })
const market = (e, prep, forecast, extra = {}) => ({ event: e, prep, forecast, weather: WEATHER, notes: [], holiday: { name: null, known: true },
  lastTime: { eventId: 'past-0', date: addDays(TODAY, -7), venue: e.venue, notes: [note('n-1', 'Busy from 18:00 — two people on the oven. Nduja ran out at 19:40.')] },
  accuracy: [{ eventId: 'past-0', date: addDays(TODAY, -7), venue: e.venue, kind: 'regular', low: 68, high: 92, actual: 84 }, { eventId: 'past-1', date: addDays(TODAY, -14), venue: e.venue, kind: 'regular', low: 70, high: 96, actual: 77 }], ...extra })
const P1 = prepOf(14, [['Margherita', 9], ['Pepperoni', 6], ['Nduja & Honey', 4], ['Garlic Bread', 5]])
const M_FAIR = market(ev('ev-3', 4, '10:00', '15:00', 'Fair Field'), prepOf(3, [['Margherita', 2], ['Garlic Bread', 1]]), NEW_F, { lastTime: null, accuracy: null, weather: NO_WEATHER })
const WEEK = [
  market(ev('ev-1', 1, '17:00', '21:00', 'Market Square'), P1, okForecast({ expected: 82, low: 70, high: 95 }, D1)),
  market(ev('ev-2', 2, '11:00', '14:00', 'Station Car Park'), prepOf(2, [['Margherita', 2]]), okForecast({ expected: 54, low: 45, high: 64 }, D2, { level: 'place', historyLabel: 'some' })),
  M_FAIR,
  market(ev('ev-4', 6, '17:00', '21:00', 'Market Square'), prepOf(0, []), okForecast({ expected: 71, low: 60, high: 83 }, D4)),
]
const strip = m => ({ ...m, forecast: null, accuracy: null })
const OUTLOOK = {
  full: { ok: true, withheld: [], forecastOff: false, markets: WEEK },
  // a new pitch next: the card's new state; the 7 days still forecast the others
  new: { ok: true, withheld: [], forecastOff: false, markets: [M_FAIR, ...WEEK.filter(m => m !== M_FAIR)].map((m, i) => i === 0 ? { ...m, event: { ...m.event, date: addDays(TODAY, 1) } } : m) },
  // prep only: the forecast withheld (a market seen without the forecast) — Pro, allowed
  prep: { ok: true, withheld: ['forecast'], forecastOff: false, markets: WEEK.map(strip) },
  payg: { ok: true, withheld: [], forecastOff: true, markets: WEEK.map(strip) },
  // a truck with too little history anywhere: every market "No forecast yet"
  sparse: { ok: true, withheld: [], forecastOff: false, markets: WEEK.map(m => ({ ...m, forecast: { ...NEW_F, atThisPlace: 1 }, accuracy: null })) },
  none: { ok: true, withheld: [], forecastOff: false, markets: [] },
}
const REVIEW = { ok: true, markets: [
  { eventId: 'r1', date: addDays(TODAY, -2), venue: 'Market Square', expected: 80, low: 68, high: 92, actual: 84, tag: 'in_range' },
  { eventId: 'r2', date: addDays(TODAY, -4), venue: 'Station Car Park', expected: 50, low: 42, high: 58, actual: 66, tag: 'busier' },
  { eventId: 'r3', date: addDays(TODAY, -6), venue: 'Fair Field', expected: 35, low: 28, high: 41, actual: 22, tag: 'quieter' },
  { eventId: 'r4', date: addDays(TODAY, -9), venue: 'Market Square', expected: 77, low: 66, high: 88, actual: 88, tag: 'in_range' },
] }
// the prep list's expected totals, worked out here from the fixture (not from lib/forecast/week.ts)
const EXPECTED_CSV = (() => {
  const by = {}
  for (const m of WEEK) { if (!m.forecast || m.forecast.status !== 'ok') continue; for (const d of m.forecast.dishes) { const a = by[d.dish] ||= { low: 0, high: 0, expected: 0 }; a.low += d.low; a.high += d.high; a.expected += d.expected } }
  return by
})()

// Daily summaries: the real answer, re-labelled; then copies of its sent day for the statuses the fixture can't reach
const REAL = JSON.parse(fs.readFileSync(path.join(OUT, 'history-example.json'), 'utf8'))
function historyAll() {
  const h = JSON.parse(JSON.stringify(REAL))
  for (const d of h.days) d.label = dayLabel(d.day)
  const sent = h.days.find(d => d.status === 'sent')
  const copy = (day, status, extra = {}) => {
    const d = JSON.parse(JSON.stringify(sent)); const ref = `HG-${day.replace(/-/g, '')}-SALES`
    Object.assign(d, { day, label: dayLabel(day), status, references: [ref], closed: true, ...extra })
    d.summary.day = day; d.summary.sales.reference = ref
    return d
  }
  const i = d => h.days.findIndex(x => x.day === d)
  h.days[i('2026-12-08')] = copy('2026-12-08', 'draft', { totalMinor: 2000, total: '£20.00', adjustment: { credit: true, totalMinor: 450 }, adjustmentText: '£4.50', references: ['HG-20261208-SALES', 'HG-20261208-ADJ'] })
  h.days[i('2026-12-04')] = copy('2026-12-04', 'failed', { totalMinor: 1250, total: '£12.50' })
  h.days[i('2026-12-03')] = copy('2026-12-03', 'paused', { totalMinor: 3100, total: '£31.00' })
  // loyalty-3 9c: complete, not sent yet, connected → "Sending soon" (the server gives null with no connection — see HISTORY.notconnected)
  h.days[i('2026-12-01')] = copy('2026-12-01', 'sending', { totalMinor: 1800, total: '£18.00', closed: false })
  h.days[i('2026-12-02')] = copy('2026-12-02', 'sent', { totalMinor: 700, total: '£7.00', adjustment: { credit: false, totalMinor: 250 }, adjustmentText: '£2.50' })
  if (h.waiting) h.waiting.label = dayLabel(h.waiting.day)
  return h
}
const HALL = historyAll()
const conn = over => ({ provider: 'xero', program: 'Xero', orgName: 'Pizza Kitchen Ltd', status: 'active', drafts: true, ...over })
const HISTORY = {
  connected: { ...HALL, connection: conn() },
  draftsoff: { ...HALL, connection: conn({ drafts: false }) },
  paused: { ...HALL, connection: conn({ status: 'paused' }) },
  notconnected: { ...HALL, connection: null, days: HALL.days.map(d => d.status === 'sending' ? { ...d, status: null } : d) },
  payg: { ...HALL, planAllows: false, connection: null },
  off: { ...HALL, available: false, connection: null },
}
// the download block's file: the same answer for the page before and now — the bytes must come out the same
const FILE_CSV = '\uFEFFDate,Reference,Description,Amount\r\n09/12/2026,HG-20261209-SALES,"Sales — Market Square, £",15.00\r\n'
// Settings › Accounting (accounting-1's page shape) with the waiting line
const setRows = [{ row: 'sales', picked: 'A200', choices: [{ id: 'A200', label: '200 · Sales' }] }]
const SETTINGS_PAGE = { available: true, providers: ['xero', 'quickbooks'], planAllows: true, taxWord: 'VAT',
  waiting: { day: '2026-12-09', label: dayLabel('2026-12-09'), event: 'Night Market' },
  connection: { provider: 'xero', program: 'Xero', orgName: 'Pizza Kitchen Ltd', status: 'active', pauseReason: null, pausePart: null, pausePartLabel: null, drafts: true, draftsAvailable: true,
    lastSent: { at: '8 Dec, 05:04', day: 'Mon 7 Dec', amount: '£9.50', reference: 'HG-20261207-SALES' }, failure: null, rows: setRows, taxRows: [], creatable: [], chartAt: '2026-12-08T05:04:00Z', stale: false } }
const FX = { OUTLOOK, REVIEW, HISTORY, FILE_CSV, SETTINGS_PAGE }

// ── the page ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
async function css() {
  const postcss = require(require.resolve('postcss', { paths: [REPO] }))
  const tw = require(require.resolve('@tailwindcss/postcss', { paths: [REPO] }))
  const src = fs.readFileSync(path.join(REPO, 'app/(app)/globals.css'), 'utf8').replace(/@import "leaflet[^"]*";\n?/, '')
  return (await postcss([tw({ base: REPO })]).process(src, { from: path.join(REPO, 'app/(app)/globals.css') })).css
}
const STUBS = {
  'next/navigation': "export const useRouter = () => ({ push(){}, replace(){}, refresh(){}, back(){}, prefetch(){} }); export const usePathname = () => '/manage'; export const useSearchParams = () => new URLSearchParams(location.search); export const useParams = () => ({}); export const redirect = () => {}; export const notFound = () => {}",
  'next/link': "import React from 'react'; export default function Link(p) { const { href, children, prefetch, replace, scroll, ...rest } = p; return React.createElement('a', { href: typeof href === 'string' ? href : '#', ...rest }, children) }",
  'next/image': "import React from 'react'; export default function Image(p) { const { src, alt, fill, priority, quality, placeholder, blurDataURL, unoptimized, loader, ...rest } = p; return React.createElement('img', { src: typeof src === 'string' ? src : '', alt, ...rest }) }",
}
const gitShow = spec => require('child_process').execFileSync('git', ['show', spec], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })
async function bundle(entrySrc, before) {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-rl1-'))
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
      // RE-PINNED (reports-sales-1): the before page mounts accounting-1's AccountingDownloads (its own dates, standalone) — 1641a646's file
      b.onLoad({ filter: /components\/manage\/AccountingDownloads\.tsx$/ }, a => (before && a.path === path.join(REPO, 'components/manage/AccountingDownloads.tsx')
        ? { contents: gitShow('1641a646:components/manage/AccountingDownloads.tsx'), loader: 'tsx', resolveDir: path.dirname(a.path) } : undefined))
      b.onLoad({ filter: /app\/\(app\)\/manage\/\[token\]\/page\.tsx$/ }, a => {
        if (a.path !== MANAGE) return undefined
        const src = fs.readFileSync(MANAGE, 'utf8')
        // before: the page exactly as accounting-1 left it (commit 6774c813's text, scripts/_named-reports-layout-1.cjs)
        // RE-PINNED (reports-sales-1): undone over the page as reports-layout-1 left it (1641a646), since reports-sales-1 rebuilt Sales
        return before
          ? { contents: require('./_named-reports-layout-1.cjs').asBefore('app/(app)/manage/[token]/page.tsx', gitShow('1641a646:app/(app)/manage/[token]/page.tsx')) + '\nexport { ReportsTab }\n', loader: 'tsx', resolveDir: path.dirname(MANAGE) }
          : { contents: src + '\nexport { ReportsArea }\n', loader: 'tsx', resolveDir: path.dirname(MANAGE) }
      })
    } }],
  })
  return fs.readFileSync(path.join(dir, 'bundle.js'), 'utf8')
}

const COMMON = `import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { CountrySettingsProvider } from '@/components/CountrySettingsProvider'
import { TruckTimeContext } from '@/components/TruckTimeContext'
import { LEGACY_UK_TIME_SETTINGS } from '@/lib/time-utils'
import { accountRows } from '@/lib/accounts/ledger'
const FX = window.__FX
const q = new URLSearchParams(location.search)
window.__calls = []; window.__toasts = []; window.__settingsOpened = 0; window.__seeSent = 0
const reportEv = { id: 'ev-a', venue_name: 'Market Square', town: 'Ely', van_id: null, event_date: '2026-12-01' }
const orders = [1, 2, 3].map(n => ({ order_key: 'k' + n, id: String(n), customer_name: 'Ann', customer_email: null, status: 'collected', slot: '12:30', total: 12, discount_amt: 0,
  created_at: '2026-12-01T12:1' + n + ':00.000Z', items: [{ name: 'Margherita', quantity: 1, unit_price: 12 }], deals: [], event_date: reportEv.event_date, event_id: reportEv.id, currency: 'GBP' }))
const arows = accountRows({ orders, payments: [{ order_key: 'k1', kind: 'charge', channel: 'online', amount_minor: 1200, state: 'succeeded' }], costs: [], itemIdByName: {}, tax: { inclusive: true, rateMilli: 20000 }, timeZone: 'Europe/London', currency: 'GBP' })
const report = { totalOrders: 3, orders, eventsMap: { 'ev-a': reportEv }, eventsByDate: {}, itemCategories: { Margherita: 'Pizzas' }, categoryOrder: ['Pizzas'], topItems: [{ name: 'Margherita', qty: 3, revenue: 36 }], accounts: { rows: arows, currency: 'GBP', taxLabel: 'VAT', taxInclusive: true } }
const api = async (action, body = {}) => {
  window.__calls.push({ action, body })
  if (action === 'get_market_outlook') return FX.OUTLOOK[q.get('fc') || 'full']
  if (action === 'get_forecast_review') return q.get('fc') === 'sparse' ? { ok: true, markets: [] } : FX.REVIEW
  if (action === 'add_event_note') return { ok: true }
  if (action === 'get_accounting_history') { const h = FX.HISTORY[q.get('acc') || 'connected']; return body.from ? { ...h, from: body.from, to: body.to } : h }
  if (action === 'accounting_send_now') return { ok: true, result: { sent: ['HG-20261209-SALES'], drafted: [] } }
  if (action === 'get_accounting_settings') return FX.SETTINGS_PAGE
  if (action === 'get_accounting_file') {
    if (body.format === 'offer') return { quickbooks: true, sage: true, ...(q.get('empty') ? { hasSales: false } : body.from ? { hasSales: true } : {}) }
    return { ok: true, filename: 'hatchgrab-' + body.format + '-' + body.from + '-to-' + body.to + '.csv', csv: FX.FILE_CSV, days: 1, note: null }
  }
  if (action === 'get_vans') return { vans: [] }
  if (action === 'get_recent_events') return { events: [] }
  if (action === 'get_accounts_settings') return { ok: true, taxYearStart: { month: 4, day: 6 } }
  if (action === 'get_report') return { ok: true, report }
  return {}
}
const truck = { id: 'test-truck', name: 'Pizza Kitchen', plan: 'pro', country: 'GB', currency: 'GBP', feature_overrides: q.get('fc') === 'payg' ? { forecasting: false } : {} }
const settings = { countryCode: 'GB', currency: 'GBP', locale: 'en-GB', pricesIncludeTax: true, taxLabel: 'VAT', dateOrder: 'dmy', timeFormat: '24h', weekStart: 'monday' }
const shell = (child) => createRoot(document.getElementById('root')).render(
  <CountrySettingsProvider settings={settings}>
    <TruckTimeContext.Provider value={LEGACY_UK_TIME_SETTINGS}>
      <div className="min-h-screen bg-slate-50 px-4 py-6 max-w-5xl mx-auto" data-harness-root="">{child}</div>
    </TruckTimeContext.Provider>
  </CountrySettingsProvider>)
`
const ENTRY_NOW = COMMON + `import { ReportsArea } from '@/app/(app)/manage/[token]/page'
import { AccountingSettings } from '@/components/manage/AccountingSettings'
function Area() {
  const [section, setSection] = useState(q.get('section') || 'sales')
  return <ReportsArea truck={truck} api={api} notices={null} section={section} onSection={setSection} showToast={(m, k) => window.__toasts.push([m, k])} onOpenSettings={() => { window.__settingsOpened++ }} />
}
shell(q.get('view') === 'settings'
  ? <section id="accounting" className="space-y-6" data-settings-accounting=""><h2 className="text-lg font-black text-slate-900">Accounting</h2>
      <AccountingSettings api={api} showToast={(m, k) => window.__toasts.push([m, k])} onAvailable={() => {}} connectHref={p => '/x/' + p} onSeeSent={() => { window.__seeSent++ }} /></section>
  : <Area />)
`
const ENTRY_BEFORE = COMMON + `import { ReportsTab } from '@/app/(app)/manage/[token]/page'
shell(<ReportsTab truck={truck} api={api} />)
`

function serve(styles, js, jsBefore) {
  const page = src => `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles}</style></head><body class="bg-slate-50"><div id="root"></div><script>window.__FX = ${JSON.stringify(FX).replace(/</g, '\\u003c')}</script><script src="${src}"></script></body></html>`
  const server = http.createServer((req, res) => {
    if (req.url.startsWith('/bundle.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(js) }
    if (req.url.startsWith('/before.js')) { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(jsBefore) }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(page(req.url.startsWith('/before') ? '/before.js' : '/bundle.js'))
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
    if (el.closest('[data-subtab-bar]')) continue          // the pill bar scrolls sideways by design
    if (el.closest('[role=dialog]') && !box.matches('[role=dialog]')) continue
    if (r.left < cr.left - 0.5 || r.right > cr.right + 0.5) out.push(`${el.tagName.toLowerCase()} "${(el.textContent || '').trim().slice(0, 40)}" ${Math.round(r.left)}–${Math.round(r.right)} vs ${Math.round(cr.left)}–${Math.round(cr.right)}`)
  }
  if (cr.right > innerWidth + 0.5 || cr.left < -0.5) out.push(`box ${Math.round(cr.left)}–${Math.round(cr.right)} vs viewport ${innerWidth}`)
  // a word (or a range like 24–35) split over two lines
  const broken = []
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.parentElement && n.parentElement.closest('[data-subtab-bar], select, option, input')) continue
    for (const m of n.data.matchAll(/\S+/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length)
      const tops = new Set([...r.getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top)))
      if (tops.size > 1) broken.push(m[0])
    }
  }
  return { out, broken, text: box.innerText.replace(/\s+/g, ' ') }
}
/** Sales & profit's words: the root's text without the pill bar and without the accounting download block. */
function salesText(dropDownloads) {
  const c = document.querySelector('[data-harness-root]').cloneNode(true)
  c.querySelectorAll('[data-subtab-bar]').forEach(e => e.remove())
  if (dropDownloads) c.querySelectorAll('[data-accounting-downloads], [data-accounting-standalone]').forEach(e => e.remove())
  return c.textContent.replace(/\s+/g, ' ').trim()
}

;(async () => {
  const [styles, js, jsBefore] = await Promise.all([css(), bundle(ENTRY_NOW, false), bundle(ENTRY_BEFORE, true)])
  const server = await serve(styles, js, jsBefore)
  const base = `http://127.0.0.1:${server.address().port}`
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  const browser = await pw.chromium.launch()
  try {
    for (const width of [390, 1280]) {
      const W = String(width)
      const open = async (pathq, sel) => {
        const ctx = await browser.newContext({ viewport: { width, height: width <= 430 ? 844 : 900 }, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: TZ, isMobile: width <= 430, hasTouch: width <= 430, acceptDownloads: true })
        const page = await ctx.newPage()
        const errors = []; page.on('pageerror', e => errors.push(String(e)))
        await page.route('**/*', r => (new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort()))
        await page.goto(`${base}${pathq}`)
        await page.waitForSelector(sel, { timeout: 20000 })
        await page.waitForTimeout(400)
        return { ctx, page, errors }
      }
      const check = async (page, step, sel) => {
        const g = await page.evaluate(geometry, sel)
        t(`${W} ${step}: nothing sticks out of the section or the screen`, g && g.out.length === 0, g && g.out.slice(0, 5).join(' / '))
        t(`${W} ${step}: no word broken over two lines`, g && g.broken.length === 0, g && g.broken.slice(0, 8).join(' / '))
        t(`${W} ${step}: no sideways scroll`, !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)))
        return g ? g.text : ''
      }
      const shot = (page, step, sel) => (sel ? page.locator(sel).screenshot({ path: path.join(OUT, `screens-${step}-${W}.png`) }) : page.evaluate(() => scrollTo(0, 0)).then(() => page.screenshot({ path: path.join(OUT, `screens-${step}-${W}.png`), fullPage: true })))
      const calls = (page, action) => page.evaluate(a => window.__calls.filter(c => c.action === a), action)
      const ROOT = '[data-harness-root]'

      // RE-PINNED (reports-sales-1, 27 December 2026, docs/reports-sales-1-report.md): two pills, Sales (default) / Forecasts; Sales now holds
      // the one accountant card and "Sent to …". "Before" is accounting-1's page (asBefore over the page at 1641a646, with that commit's
      // AccountingDownloads) — kept so the import buttons can be compared byte for byte below.
      head(`THE PILLS AND SALES ${W}`)
      let beforeText = '', beforeDownloads = 0
      {
        const { ctx, page, errors } = await open('/before?x=1', '[data-accounting-downloads]')
        await page.waitForTimeout(300)
        beforeText = await page.evaluate(salesText, true)
        beforeDownloads = await page.locator('[data-accounting-downloads]').count()
        await shot(page, '1-sales-before', null)
        t(`${W} before (accounting-1's page): the download block is on Sales & profit`, beforeDownloads === 1)
        t(`${W} before: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?x=1', '[data-reports-section="sales"]')
        await page.waitForSelector('[data-accounts]', { timeout: 20000 }); await page.waitForSelector('[data-accounting-downloads]', { timeout: 20000 }); await page.waitForTimeout(300)
        const pills = await page.evaluate(() => [...document.querySelectorAll('[data-reports-section]')].map(b => [b.getAttribute('data-reports-section'), b.textContent.trim(), b.getAttribute('aria-selected'), b.className]))
        t(`${W} RE-PINNED (reports-sales-1): two pills: "Sales" (selected, the default) / "Forecasts"`, pills.map(p => p[1]).join('|') === 'Sales|Forecasts' && pills[0][2] === 'true' && pills[1][2] === 'false', pills)
        t(`${W} the pills are Settings' pill style (subtabBtn: rounded-full, slate-900 when on)`, /rounded-full/.test(pills[0][3]) && /bg-slate-900 text-white/.test(pills[0][3]) && /bg-slate-100/.test(pills[1][3]))
        t(`${W} the pill bar is labelled "Report pages"`, (await page.locator('[data-subtab-bar]').getAttribute('aria-label')) === 'Report pages')
        const after = await page.evaluate(salesText, false)
        t(`${W} RE-PINNED (reports-sales-1): Sales holds ONE accountant card ("For your accountant") and "Sent to Xero"`, (await page.locator('[data-accounting-downloads]').count()) === 1 && (await page.locator('[data-reports-sent="connected"]').count()) === 1 && /For your accountant/.test(after) && /Sent to Xero/.test(after), after.slice(0, 300))
        t(`${W} RE-PINNED (reports-sales-1): the before page still had the two accountant CSVs (they are "Orders / Events (spreadsheet)" now)`, /accountant/i.test(beforeText) && (await page.locator('[data-accounts-download]').count()) === 2)
        await check(page, 'sales', ROOT)
        await shot(page, '2-sales-after', null)
        t(`${W} sales: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }

      head(`FORECASTS ${W}`)
      {
        const { ctx, page, errors } = await open('/?section=forecasts&fc=full', '[data-next-market-card][data-state]')
        const accSel = width < 640 ? '[data-accuracy-row-m]' : '[data-accuracy-row]'
        await page.waitForSelector(accSel)
        t(`${W} the Forecasts pill is selected`, (await page.locator('[data-reports-section="forecasts"]').getAttribute('aria-selected')) === 'true')
        const txt = await check(page, 'forecasts', ROOT)
        const card = await page.locator('[data-next-market-card]').innerText()
        t(`${W} NEXT MARKET: forecast state; day and market, the time, the weather`, (await page.locator('[data-next-market-card]').getAttribute('data-state')) === 'forecast'
          && new RegExp(`\\b${+WEEK[0].event.date.slice(8)} \\w{3}\\b.*Market Square`).test(await page.locator('[data-next-market-title]').innerText()) && card.includes('Market Square') && card.includes('17:00–21:00')
          && (await page.locator('[data-next-market-weather]').innerText()).includes('9–14°C'), card.slice(0, 200))
        t(`${W} NEXT MARKET: "14 pre-orders so far", "Expect 70–95 orders"`, card.includes('14 pre-orders so far') && card.includes('Expect 70–95 orders'))
        const dishes = await page.evaluate(() => [...document.querySelectorAll('[data-next-market-dishes] li')].map(li => li.innerText.replace(/\s+/g, ' ')))
        t(`${W} NEXT MARKET: "Prep" lists the top 5 dishes with ranges (Tiramisu, 6th, only in the full list), ran-out tag`, /\bPREP\b/i.test(card)
          && dishes.length === 5 && dishes[0].includes('Margherita') && dishes[0].includes('41–56') && dishes[0].includes('9 ordered') && dishes.some(d => d.includes('Nduja') && /Ran out/i.test(d)) && !dishes.some(d => d.includes('Tiramisu')), dishes)
        t(`${W} NEXT MARKET: notes from last time, "+ Add a note", the MET credit`, card.includes('Busy from 18:00') && (await page.locator('[data-next-market-add-note]').count()) === 1 && card.includes('MET Norway'))
        await page.locator('[data-next-market-add-note]').click(); await page.locator('[data-next-market-notes] textarea').fill('Bring the second oven')
        await page.locator('[data-next-market-notes] button', { hasText: 'Save' }).click(); await page.waitForTimeout(400)
        t(`${W} + Add a note saves to the market (add_event_note) and reads again`, (await calls(page, 'add_event_note')).some(c => c.body.eventId === 'ev-1' && c.body.body === 'Bring the second oven') && (await calls(page, 'get_market_outlook')).length >= 2)
        await page.locator('[data-next-market-details-toggle]').click(); await page.waitForTimeout(200)
        const det = await page.locator('[data-next-market-details]').innerText()
        t(`${W} Show details: markets compared, forecast vs actual (68–92 → 84), sold out, left out, weather`, det.includes('84') && det.includes('68–92') && det.includes('Nduja') && /closed early/i.test(det) && det.includes('°C'), det.slice(0, 300))
        await shot(page, '3-forecasts-details', '[data-next-market-card]')
        await page.locator('[data-next-market-details-toggle]').click()
        // the full list and print
        await page.locator('[data-next-market-full]').click(); await page.waitForSelector('[data-next-market-full-list]')
        const full = await page.evaluate(() => [...document.querySelectorAll('[data-next-market-full-list] tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()))
        t(`${W} Full list ›: every dish, ordered and expected (6 rows, Tiramisu 0 · 5–12)`, full.length === 6 && full.some(r => r.startsWith('Tiramisu') && r.includes('5–12')) && full[0].startsWith('Margherita'), full)
        await check(page, 'full list', '[data-next-market-full-list] > div')
        await shot(page, '4-full-list', null)
        await page.evaluate(() => { const o = window.open; window.open = (...a) => { const w = o.apply(window, a); if (w) { w.print = () => { window.__printed = (window.__printed || 0) + 1 }; window.__popup = w } return w } })
        await page.locator('[data-next-market-print]').click(); await page.waitForTimeout(600)
        const printed = await page.evaluate(() => ({ text: window.__popup ? window.__popup.document.body.innerText : '', n: window.__printed || 0 }))
        t(`${W} Print: a printable page with the market, the range, every dish, then print()`, printed.n === 1 && printed.text.includes('Market Square') && printed.text.includes('Expect 70–95 orders') && printed.text.includes('Tiramisu'), printed)
        await page.evaluate(() => { try { window.__popup.close() } catch { /* closed */ } })
        await page.keyboard.press('Escape'); await page.locator('[data-next-market-full-list] button', { hasText: 'Close' }).click().catch(() => {})
        // next 7 days
        const rows = await page.evaluate(() => [...document.querySelectorAll('[data-week-row]')].map(r => r.innerText.replace(/\s+/g, ' ').trim()))
        t(`${W} NEXT 7 DAYS — FOR BUYING STOCK: one row per market (4), day, market, range, the three busiest dishes`, txt.includes('NEXT 7 DAYS — FOR BUYING STOCK') && rows.length === 4
          && rows[0].includes('Market Square') && rows[0].includes('70–95 orders') && rows[0].includes('Margherita 41–56 · Pepperoni 30–43 · Garlic Bread 24–35') && rows[1].includes('Station Car Park') && rows[1].includes('45–64 orders'), rows)
        t(`${W} a new pitch in the week: "No forecast yet — we need a few markets here first."`, rows[2].includes('Fair Field') && rows[2].includes('No forecast yet — we need a few markets here first.'))
        t(`${W} "This week: about 175–242 orders" (70+45+60 … 95+64+83)`, (await page.locator('[data-week-total]').innerText()) === 'This week: about 175–242 orders')
        const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-week-csv]').click()])
        const csv = fs.readFileSync(await dl.path(), 'utf8')
        const lines = csv.replace(/^\uFEFF/, '').trim().split(/\r\n/)
        const got = Object.fromEntries(lines.slice(1).map(l => { const p = l.split(','); return [p[0].replace(/^"|"$/g, ''), { low: +p[1], high: +p[2] }] }))
        const exp = Object.entries(EXPECTED_CSV).sort((a, b) => b[1].expected - a[1].expected)
        t(`${W} "⬇ Prep list for the week": a CSV (BOM, CRLF), Dish / Low / High`, (await page.locator('[data-week-csv]').innerText()) === '⬇ Prep list for the week' && csv.startsWith('\uFEFF') && csv.includes('\r\n') && lines[0] === 'Dish,Low,High' && dl.suggestedFilename() === `hatchgrab-prep-list-${WEEK[0].event.date}.csv`, { name: dl.suggestedFilename(), head: lines[0] })
        t(`${W} the prep list's totals: each dish summed across the week's forecast markets (Margherita 100–139, Pepperoni 74–107, Nduja 39–59, Garlic Bread 57–88, San Pellegrino 24–42, Tiramisu 5–12), busiest first`,
          exp.every(([d, v]) => got[d] && got[d].low === v.low && got[d].high === v.high) && lines.length - 1 === exp.length && lines[1].startsWith('Margherita,100,139'), { got, exp })
        // accuracy
        const acc = await page.evaluate(sel => [...document.querySelectorAll(sel)].map(r => [r.getAttribute(sel.slice(1, -1)), r.innerText.replace(/\s+/g, ' ').trim()]), accSel)
        t(`${W} HOW CLOSE WERE WE? — LAST MARKETS: day, market, expected range, actual, In range / Busier / Quieter`, txt.includes('HOW CLOSE WERE WE? — LAST MARKETS') && acc.length === 4
          && acc[0][0] === 'in_range' && acc[0][1].includes('68–92') && acc[0][1].includes('84') && acc[0][1].includes('In range') && acc[1][1].includes('Busier') && acc[2][1].includes('Quieter') && acc[1][1].includes('Station Car Park'), acc)
        t(`${W} the note: "Markets that closed early or stopped orders are left out automatically. Based only on orders taken in HatchGrab."`, (await page.locator('[data-accuracy-note]').innerText()) === 'Markets that closed early or stopped orders are left out automatically. Based only on orders taken in HatchGrab.')
        await shot(page, '5-forecasts', null)
        t(`${W} forecasts: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?section=forecasts&fc=new', '[data-next-market-card][data-state]')
        const card = await page.locator('[data-next-market-card]').innerText()
        t(`${W} NEXT MARKET, a new pitch: state "new", "First market here", "No forecast yet — we need a few markets here first.", what's ordered, notes`, (await page.locator('[data-next-market-card]').getAttribute('data-state')) === 'new'
          && card.includes('Fair Field') && card.includes('No forecast yet — we need a few markets here first.') && (await page.locator('[data-next-market-first]').count()) === 1 && card.includes('3 pre-orders so far') && (await page.locator('[data-next-market-ordered]').count()) === 1, card.slice(0, 300))
        t(`${W} new pitch: no weather yet → "no weather" line, no MET credit`, !card.includes('MET Norway'))
        await check(page, 'new pitch', ROOT)
        await shot(page, '6-forecasts-new', '[data-next-market-card]')
        t(`${W} new pitch: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?section=forecasts&fc=prep', '[data-next-market-card][data-state]')
        const card = await page.locator('[data-next-market-card]').innerText()
        t(`${W} NEXT MARKET, prep only (no forecast): state "prep", what's ordered so far, notes, Full list ›, no Expect line`, (await page.locator('[data-next-market-card]').getAttribute('data-state')) === 'prep'
          && card.includes('14 pre-orders so far') && !card.includes('Expect') && (await page.locator('[data-next-market-ordered] li').count()) === 4 && (await page.locator('[data-next-market-full]').count()) === 1)
        await page.locator('[data-next-market-full]').click(); await page.waitForSelector('[data-next-market-full-list]')
        t(`${W} prep only: the full list has Dish / Ordered (no Expected column)`, (await page.evaluate(() => [...document.querySelectorAll('[data-next-market-full-list] thead th')].map(th => th.textContent.trim()).join('|'))) === 'Dish|Ordered')
        await page.locator('[data-next-market-full-list] button', { hasText: 'Close' }).click()
        await check(page, 'prep only', ROOT)
        await shot(page, '7-forecasts-prep', '[data-next-market-card]')
        t(`${W} prep only: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?section=forecasts&fc=payg', '[data-next-market-card][data-state]')
        const locks = await page.locator('[data-forecasts-locked]').allInnerTexts()
        t(`${W} Pay as you go: "Available on Pro and Unlimited" (top, the 7 days, the accuracy); no week rows, no accuracy rows, no review asked`, locks.length === 3 && locks.every(x => x === 'Available on Pro and Unlimited')
          && (await page.locator('[data-week-row]').count()) === 0 && (await page.locator('[data-accuracy-row], [data-accuracy-row-m]').count()) === 0 && (await calls(page, 'get_forecast_review')).length === 0, locks)
        t(`${W} Pay as you go: the Next market card still shows what's ordered (prep-only, as the dashboard did on every plan)`, (await page.locator('[data-next-market-card]').getAttribute('data-state')) === 'prep')
        await check(page, 'payg', ROOT)
        await shot(page, '8-forecasts-payg', null)
        t(`${W} payg: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?section=forecasts&fc=sparse', '[data-week-row]')
        t(`${W} too little history anywhere: every week row "No forecast yet — …", no week total, no CSV link`, (await page.locator('[data-week-no-forecast]').count()) === 4 && (await page.locator('[data-week-total]').count()) === 0 && (await page.locator('[data-week-csv]').count()) === 0)
        t(`${W} sparse: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?section=forecasts&fc=none', '[data-forecasts-no-markets]')
        t(`${W} no markets in the next 7 days: "No markets in the next 7 days."`, (await page.locator('[data-forecasts-no-markets]').innerText()) === 'No markets in the next 7 days.')
        t(`${W} none: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }

      // RE-PINNED (reports-sales-1): the Accounting pill is gone — its status card and daily summaries are "Sent to …" in Reports › Sales, for
      // the dates the report applied (no own range picker); its download block is the one accountant card above it.
      head(`SENT TO … (REPORTS › SALES) ${W}`)
      const rowSel = width < 640 ? '[data-accounting-tab-day-m]' : '[data-accounting-tab-day]'
      const SENT = '[data-reports-sent="connected"]'
      {
        const { ctx, page, errors } = await open('/?acc=connected', SENT)
        await page.waitForSelector(rowSel)
        await check(page, 'accounting connected', ROOT)
        const txt = (await page.locator(SENT).innerText()).replace(/\s+/g, ' ')
        t(`${W} RE-PINNED: "Sent to Xero · Pizza Kitchen Ltd · drafts on", Send now, Settings ›`, (await page.locator('[data-accounting-tab-sending]').innerText()).replace(/\s+/g, ' ') === 'Sent to Xero · Pizza Kitchen Ltd · drafts on'
          && (await page.locator(`${SENT} [data-accounting-tab-send]`).innerText()) === 'Send now' && (await page.locator(`${SENT} [data-accounting-tab-settings]`).innerText()) === 'Settings ›', txt.slice(0, 200))
        const hist = await calls(page, 'get_accounting_history')
        const offer = (await calls(page, 'get_accounting_file')).find(c => c.body.format === 'offer')
        t(`${W} RE-PINNED: the daily summaries are read for the report's applied dates (the same from / to as the accountant card); the server's days shown`, hist.length >= 1 && !!hist[0].body.from && offer && hist[0].body.from === offer.body.from && hist[0].body.to === offer.body.to
          && (await page.locator(rowSel).count()) === 14, { hist: hist.map(c => c.body), offer: offer && offer.body })
        const statusOf = async day => (await page.locator(`${rowSel.slice(0, -1)}="${day}"]`).innerText()).replace(/\s+/g, ' ')
        const want = [
          ['2026-12-09', 'Waiting — close Night Market to finish this day'], ['2026-12-08', 'Sent as draft'], ['2026-12-07', 'Sent'], ['2026-12-06', 'Not trading'],
          ['2026-12-05', 'Nothing to send'], ['2026-12-04', "Couldn't send — retrying"], ['2026-12-03', 'Paused — pick an account again'],
          ['2026-12-01', 'Sending soon'],
        ]
        for (const [day, s] of want) { const r = await statusOf(day); t(`${W} ${dayLabel(day)}: "${s}"`, r.includes(s) && r.includes(dayLabel(day)), r) }
        const r8 = await statusOf('2026-12-08'), r7 = await statusOf('2026-12-07'), r2 = await statusOf('2026-12-02'), r9 = await statusOf('2026-12-09'), r6 = await statusOf('2026-12-06')
        t(`${W} a credit note that day: total "£20.00" with "+ refund −£4.50"${width < 1024 ? '' : ', both references'}`, r8.includes('£20.00') && r8.includes('+ refund −£4.50') && (width < 1024 || (r8.includes('HG-20261208-SALES') && r8.includes('HG-20261208-ADJ'))), r8)
        t(`${W} an extra invoice that day: "+ £2.50"`, r2.includes('+ £2.50'), r2)
        t(`${W} Sent: its market, total${width < 1024 ? '' : ' and reference'}`, r7.includes('Market Square') && r7.includes('£9.50') && (width < 1024 || r7.includes('HG-20261207-SALES')), r7)
        t(`${W} Waiting: no total, no Details; Not trading: no total, no Details`, !r9.includes('£') && !r9.includes('Details') && !r6.includes('£') && !r6.includes('Details'), [r9, r6])
        await shot(page, '9-accounting-connected', SENT)
        // Details and its download
        await page.locator(`[data-accounting-tab-details="2026-12-07"]:visible`).click(); await page.waitForSelector('[data-accounting-tab-details-dialog]')
        const det = await page.locator('[data-accounting-tab-details-dialog]').innerText()
        t(`${W} Details: that day's audit report (the accountant row: reference, orders, gross sales, payments, events)`, det.includes(dayLabel('2026-12-07')) && det.includes('HG-20261207-SALES') && det.includes('£9.50') && det.includes('Market Square'), det.slice(0, 400))
        await check(page, 'details', '[data-accounting-tab-details-dialog] > div')
        await shot(page, '10-accounting-details', null)
        const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-accounting-tab-details-download]').click()])
        const askD = (await calls(page, 'get_accounting_file')).filter(c => c.body.format === 'accountant')
        t(`${W} Details › "⬇ Download": the accountant file for that one day, saved as the server names it, bytes unchanged`, askD.length === 1 && askD[0].body.from === '2026-12-07' && askD[0].body.to === '2026-12-07'
          && dl.suggestedFilename() === 'hatchgrab-accountant-2026-12-07-to-2026-12-07.csv' && fs.readFileSync(await dl.path(), 'utf8') === FILE_CSV, askD)
        await page.locator('[data-accounting-tab-details-dialog] button', { hasText: 'Close' }).click()
        // Send now, Settings ›
        const h0 = (await calls(page, 'get_accounting_history')).length
        await page.locator(`${SENT} [data-accounting-tab-send]`).click(); await page.waitForTimeout(400)
        t(`${W} Send now: accounting_send_now, "1 document sent", the days read again`, (await calls(page, 'accounting_send_now')).length === 1 && await page.evaluate(() => window.__toasts.some(x => x[0] === '1 document sent')) && (await calls(page, 'get_accounting_history')).length === h0 + 1)
        await page.locator(`${SENT} [data-accounting-tab-settings]`).click()
        t(`${W} Settings › opens Settings › Accounting (onOpenSettings)`, await page.evaluate(() => window.__settingsOpened === 1))
        // the accountant card: the same import requests and bytes as from Sales & profit before (accounting-1's page)
        await page.locator('[data-accounting-downloads]').scrollIntoViewIfNeeded()
        const btns = await page.evaluate(() => [...document.querySelectorAll('[data-accounting-download]')].map(b => b.textContent.trim()))
        t(`${W} RE-PINNED: the import buttons in the accountant card: ⬇ Xero / ⬇ QuickBooks / ⬇ Sage / ⬇ Daily summary (was "⬇ For your accountant")`, btns.join('|') === '⬇ Xero|⬇ QuickBooks|⬇ Sage|⬇ Daily summary', btns)
        const nowFiles = []
        for (let i = 0; i < btns.length; i++) {
          const [d] = await Promise.all([page.waitForEvent('download'), page.locator('[data-accounting-download]').nth(i).click()])
          nowFiles.push([d.suggestedFilename(), fs.readFileSync(await d.path(), 'utf8')])
          await page.waitForTimeout(200)
        }
        const nowAsk = (await calls(page, 'get_accounting_file')).filter(c => c.body.format !== 'offer' && !(c.body.format === 'accountant' && c.body.from === c.body.to && c.body.from === '2026-12-07')).map(c => c.body)
        await shot(page, '11-accounting-downloads', '[data-accounting-downloads]')
        t(`${W} accounting connected: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
        const b = await open('/before?x=1', '[data-accounting-downloads]')
        await b.page.locator('[data-accounting-downloads]').scrollIntoViewIfNeeded()
        const beforeFiles = []
        for (let i = 0; i < btns.length; i++) {
          const [d] = await Promise.all([b.page.waitForEvent('download'), b.page.locator('[data-accounting-download]').nth(i).click()])
          beforeFiles.push([d.suggestedFilename(), fs.readFileSync(await d.path(), 'utf8')])
          await b.page.waitForTimeout(200)
        }
        const beforeAsk = (await calls(b.page, 'get_accounting_file')).filter(c => c.body.format !== 'offer').map(c => c.body)
        t(`${W} the import buttons: the same four requests (format, from, to) and the same file names and bytes as from Sales & profit before`, JSON.stringify(nowAsk) === JSON.stringify(beforeAsk) && JSON.stringify(nowFiles) === JSON.stringify(beforeFiles) && nowFiles.length === 4, { nowAsk, beforeAsk })
        await b.ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?acc=draftsoff', SENT)
        t(`${W} connected, drafts off: no "drafts on"`, (await page.locator('[data-accounting-tab-drafts]').count()) === 0 && (await page.locator('[data-accounting-tab-sending]').innerText()).replace(/\s+/g, ' ') === 'Sent to Xero · Pizza Kitchen Ltd')
        await check(page, 'drafts off', ROOT)
        await shot(page, '12-accounting-drafts-off', SENT)
        t(`${W} drafts off: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page } = await open('/?acc=paused', SENT)
        t(`${W} connected but paused: Send now is off`, await page.locator(`${SENT} [data-accounting-tab-send]`).isDisabled())
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?acc=notconnected', '[data-reports-sent="not-connected"]')
        const s = (await page.locator('[data-reports-sent="not-connected"]').innerText()).replace(/\s+/g, ' ').trim()
        t(`${W} RE-PINNED: not connected: the single line "Connect Xero or QuickBooks to send your sales automatically. Settings ›" — no days, no Send now`, s === 'Connect Xero or QuickBooks to send your sales automatically. Settings ›' && (await page.locator(rowSel).count()) === 0 && (await page.locator('[data-accounting-tab-send]').count()) === 0, s)
        await page.locator('[data-reports-sent="not-connected"] [data-accounting-tab-settings]').click()
        t(`${W} not connected: Settings › opens Settings › Accounting`, await page.evaluate(() => window.__settingsOpened === 1))
        await check(page, 'not connected', ROOT)
        await shot(page, '13-accounting-not-connected', '[data-reports-sent="not-connected"]')
        t(`${W} not connected: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?acc=payg', '[data-accounting-downloads]')
        await page.waitForTimeout(500)
        t(`${W} RE-PINNED: Pay as you go: no "Sent to …" and no line at all; the accountant card stays`, (await page.locator('[data-reports-sent]').count()) === 0 && (await page.locator('[data-accounting-downloads]').count()) === 1)
        await check(page, 'payg', ROOT)
        await shot(page, '14-accounting-payg', null)
        t(`${W} payg: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?acc=off', '[data-accounting-downloads]')
        await page.waitForTimeout(500)
        t(`${W} RE-PINNED: connections switched off: no "Sent to …" and no line; the accountant card still shows`, (await page.locator('[data-reports-sent]').count()) === 0 && (await page.locator(rowSel).count()) === 0 && (await page.locator('[data-accounting-downloads]').count()) === 1)
        await check(page, 'off', ROOT)
        await shot(page, '15-accounting-off', null)
        t(`${W} off: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
      {
        const { ctx, page, errors } = await open('/?acc=connected&empty=1', '[data-accounting-no-sales]')
        t(`${W} the accountant card, no sales in its dates: "No sales in these dates." instead of the buttons`, (await page.locator('[data-accounting-no-sales]').innerText()).includes('No sales in these dates.') && (await page.locator('[data-accounting-download]').count()) === 0)
        t(`${W} no sales: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }

      head(`SETTINGS › ACCOUNTING ${W}`)
      {
        const { ctx, page, errors } = await open('/?view=settings', '[data-accounting-connected]')
        const txt = await check(page, 'settings', '#accounting')
        t(`${W} Settings keeps the connection, the mapping, the drafts switch and "Last sent"`, txt.includes('✓ Connected to Xero · Pizza Kitchen Ltd') && txt.includes('Last sent:') && (await page.locator('[data-accounting-row]').count()) >= 1 && (await page.locator('[data-accounting-drafts]').count()) === 1)
        t(`${W} "See what's been sent ›" → Reports › Sales at "Sent to …" (RE-PINNED reports-sales-1; the page's jump is in reports-sales-1-screens)`, (await page.locator('[data-accounting-see-sent]').innerText()) === "See what's been sent ›")
        await page.locator('[data-accounting-see-sent]').click()
        t(`${W} See what's been sent › calls onSeeSent`, await page.evaluate(() => window.__seeSent === 1))
        t(`${W} "Wed 9 Dec is waiting for Night Market to be closed."`, (await page.locator('[data-accounting-waiting]').innerText()) === `${dayLabel('2026-12-09')} is waiting for Night Market to be closed.`, await page.locator('[data-accounting-waiting]').innerText().catch(() => ''))
        await shot(page, '16-settings', '#accounting')
        t(`${W} settings: no page error`, !errors.length, errors.join(' / '))
        await ctx.close()
      }
    }
  } finally { await browser.close(); server.close() }
  fs.writeFileSync(path.join(OUT, 'screens-results.json'), JSON.stringify({ pass, fail, results }, null, 1))
  console.log(`\nreports-layout-1-screens: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
