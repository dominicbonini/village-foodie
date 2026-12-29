#!/usr/bin/env node
// scripts/reports-one-1.cjs — reports-one-1 (29 December 2026, docs/reports-one-1-report.md). NO dev server, NO build, NO database:
//   node scripts/reports-one-1.cjs
//   1 · THE REPORT'S ARITHMETIC — lib/reports/sales-view.ts (chips, the period before, By day, closed days, How customers paid, the
//       status column, the Daily VAT totals' whole periods) and lib/accounts/ledger.ts paidSplit (adds up to what was kept, refunds).
//   2 · THE SALES SUMMARY — lib/reports/summary-print.ts escapes every value; one page; RTL.
//   3 · THE DEV PREVIEW — "Pretend a day didn't send" / "Pretend Xero is disconnected" (hg-accounting-preview-trouble) only with the pretend
//       connection on the dev server; 🔴 a production build ignores it (and UserMenu compiled for production holds none of it).
//   4 · THE ROUTES — get_report's compare / lastSaleDate, set_accountant_software (owner + manager, not demos, five values), the callback
//       returning to Reports › Sales with the panel open and making the missing accounts; the files and what is sent: untouched.
//   5 · THE PAGE — Settings › Accounting gone (old links → Reports › Sales, panel open); the three old components removed.
//   6 · THE WORDS — every new key in en-GB and the 54 bases (none left in English), the four renames, the removed keys gone everywhere.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'reports-one-1' })
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const req = cookie => ({ headers: { get: k => (k === 'cookie' ? cookie : null) } })
const BASE = 'd96c596f'   // stamps-colour-1's last commit: the point reports-one-1 starts from
const KEYS = ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'QUICKBOOKS_CLIENT_ID', 'QUICKBOOKS_CLIENT_SECRET', 'ACCOUNTING_TOKEN_KEY']
const ENTRY = [
  "export * from '@/lib/reports/sales-view'",
  "export { paidSplit } from '@/lib/accounts/ledger'",
  "export { summaryHtml } from '@/lib/reports/summary-print'",
  "export { isAccountantSoftware, ACCOUNTANT_SOFTWARE } from '@/lib/accounting/prefs'",
  "export { accountingPreviewTrouble, previewHistoryConn, previewAccountingPage, ACCOUNTING_TROUBLE_COOKIE } from '@/lib/accounting/preview'",
  "export { previewStatuses } from '@/lib/accounting/history'",
].join('\n')
const STUBS = { 'next/headers': 'export async function cookies() { return { get: () => undefined } }' }

;(async () => {
  for (const k of KEYS) delete process.env[k]   // the harness's own environment holds no app keys (nothing is read from any .env file)
  const DEV = await kit.bundle('ro1-dev', ENTRY, { stubs: STUBS })
  const PROD = await kit.bundle('ro1-prod', ENTRY, { stubs: STUBS, define: { 'process.env.NODE_ENV': '"production"' } })
  const S = DEV

  head('1 · THE REPORT\'S ARITHMETIC')
  {
    // Tue 29 Dec 2026
    t('This week (Monday start): Mon 28 Dec … today', JSON.stringify(S.chipRange('thisWeek', '2026-12-29', 1)) === JSON.stringify({ from: '2026-12-28', to: '2026-12-29' }))
    t('Last week: Mon 21 … Sun 27 Dec', JSON.stringify(S.chipRange('lastWeek', '2026-12-29', 1)) === JSON.stringify({ from: '2026-12-21', to: '2026-12-27' }))
    t('Sunday-start locales (en-US): This week starts Sun 27 Dec', S.weekStartDay('en-US') === 7 && S.chipRange('thisWeek', '2026-12-29', 7).from === '2026-12-27')
    t('en-GB weeks start on Monday', S.weekStartDay('en-GB') === 1)
    t('This month: 1 Dec … today; Last month: the whole of November', S.chipRange('thisMonth', '2026-12-29', 1).from === '2026-12-01' && JSON.stringify(S.chipRange('lastMonth', '2026-12-29', 1)) === JSON.stringify({ from: '2026-11-01', to: '2026-11-30' }))
    t('Last month in January: the December before', JSON.stringify(S.chipRange('lastMonth', '2027-01-10', 1)) === JSON.stringify({ from: '2026-12-01', to: '2026-12-31' }))
    t('chipOf finds the chip; other dates are "custom"', S.chipOf({ from: '2026-12-21', to: '2026-12-27' }, '2026-12-29', 1) === 'lastWeek' && S.chipOf({ from: '2026-12-02', to: '2026-12-05' }, '2026-12-29', 1) === 'custom')
    const w = S.comparisonRange('thisWeek', { from: '2026-12-28', to: '2026-12-29' })
    t('the week before: the same days a week earlier ("on the week before")', w.from === '2026-12-21' && w.to === '2026-12-22' && w.basis === 'week')
    const m = S.comparisonRange('thisMonth', { from: '2026-03-01', to: '2026-03-31' })
    t('the month before: 1st … the same date, capped at that month\'s end (31 Mar → 28 Feb)', m.from === '2026-02-01' && m.to === '2026-02-28' && m.basis === 'month')
    const d = S.comparisonRange('custom', { from: '2026-12-10', to: '2026-12-16' })
    t('chosen dates: the 7 days just before ("on the previous 7 days")', d.from === '2026-12-03' && d.to === '2026-12-09' && d.basis === 'days' && d.days === 7)
    t('the change: +12% and hidden (null) when there is nothing to compare', Math.abs(S.changeOf(112, 100) - 0.12) < 1e-9 && S.changeOf(50, 0) === null)
    const row = (o) => ({ orderKey: o.k, eventId: o.ev ?? null, eventDate: o.day, date: o.day, cancelled: !!o.cancelled, grossMinor: o.g, netMinor: o.n ?? o.g, costMinor: o.c ?? 0, dishes: 1, dishesWithCost: o.c ? 1 : 0, paid: o.paid ?? { online: o.g, card: 0, cash: 0, unmarked: 0 } })
    const rows = [row({ k: 'a', day: '2026-12-19', ev: 'e1', g: 1000, c: 400 }), row({ k: 'b', day: '2026-12-19', ev: 'e2', g: 500, paid: { online: 0, card: 0, cash: 500, unmarked: 0 } }), row({ k: 'c', day: '2026-12-17', ev: 'e1', g: 300, cancelled: true }), row({ k: 'd', day: '2026-12-17', ev: 'e1', g: 700 })]
    const mk = { e1: 'Ely market', e2: 'Soham fair' }
    const days = S.byDay({ rows, orders: [], marketOfRow: id => mk[id] ?? '', minorOf: () => 0 })
    t('By day: one row per trading day, oldest first', days.map(x => x.day).join() === '2026-12-17,2026-12-19')
    t('…orders counted as the totals count them (every row), the cancelled one left out of the day\'s order list', days[0].orders === 2 && days[0].orderKeys.join() === 'd')
    t('…each market with its orders and sales, the biggest first', JSON.stringify(days[1].byMarket) === JSON.stringify([{ market: 'Ely market', orders: 1, salesMinor: 1000 }, { market: 'Soham fair', orders: 1, salesMinor: 500 }]) && days[1].markets.join() === 'Ely market,Soham fair')
    t('…profit only where a dish has a cost (null otherwise)', days[1].profitMinor === 1500 - 400 && days[0].profitMinor === null)
    t('How customers paid: the four ways added up', JSON.stringify(S.paidTotals(rows)) === JSON.stringify({ online: 2000, card: 0, cash: 500, unmarked: 0 }))
    t('closed days: the dates up to today with no trading ("4 trading days · 3 days closed")', S.closedDays({ from: '2026-12-14', to: '2026-12-20' }, '2026-12-29', ['2026-12-15', '2026-12-17', '2026-12-18', '2026-12-19']) === 3)
    t('…days after today are not "closed"', S.closedDays({ from: '2026-12-28', to: '2027-01-03' }, '2026-12-29', []) === 2)
    const B = S.dayBadge
    t('status: sent → "✓ In Xero", draft → "Draft in Xero", sending → "Sends tomorrow", failed/paused/waiting → "! Needs attention"', B({ status: 'sent', summary: {}, totalMinor: 1 }, 'active') === 'in' && B({ status: 'draft', summary: {}, totalMinor: 1 }, 'active') === 'draft'
      && B({ status: 'sending', summary: {}, totalMinor: 1 }, 'active') === 'tomorrow' && ['failed', 'paused', 'waiting'].every(s => B({ status: s, summary: {}, totalMinor: 1 }, 'active') === 'attention'))
    t('status: today still trading → "Sends tomorrow"; no connection → no column at all', B({ status: null, summary: null, totalMinor: null }, 'active') === 'tomorrow' && B({ status: 'sent', summary: {}, totalMinor: 1 }, null) === null)
    t('status: disconnected, a finished day with sales not sent → "! Needs attention"', B({ status: null, summary: {}, totalMinor: 500 }, 'revoked') === 'attention')
    const sp = S.dailyTotalsSpan('month', { from: '2026-12-14', to: '2026-12-20' })
    t('Daily VAT totals: a week inside December → the whole month ("· Dec 2026, whole month")', sp.from === '2026-12-01' && sp.to === '2026-12-31' && sp.widened && sp.periods === 1)
    const sp2 = S.dailyTotalsSpan('month', { from: '2026-11-01', to: '2026-12-31' })
    t('…whole months already → not widened; two months counted', !sp2.widened && sp2.periods === 2)
    const sp3 = S.dailyTotalsSpan('thirds', { from: '2026-12-14', to: '2026-12-16' })
    t('…France, réel normal (thirds of a month): 11–20 Dec', sp3.from === '2026-12-11' && sp3.to === '2026-12-20')
    const P = S.paidSplit
    const pay = (kind, amount, o = {}) => ({ order_key: 'x', kind, channel: o.channel ?? null, amount_minor: amount, state: o.state ?? 'succeeded', method: o.method ?? null })
    t('paidSplit: card online / card at the truck / cash / not recorded, by accounting-1\'s rule', JSON.stringify(P([pay('charge', 1000, { channel: 'online' }), pay('charge', 300, { channel: 'in_person_stripe' }), pay('charge', 200, { method: 'cash' })], 1800)) === JSON.stringify({ online: 1000, card: 300, cash: 200, unmarked: 300 }))
    t('paidSplit: a refund comes off the way it was paid; failed payments ignored', JSON.stringify(P([pay('charge', 1000, { channel: 'online' }), pay('refund', 400, { channel: 'online' }), pay('charge', 999, { method: 'cash', state: 'failed' })], 600)) === JSON.stringify({ online: 600, card: 0, cash: 0, unmarked: 0 }))
    const odd = P([pay('charge', 900, { method: 'card' }), pay('charge', 400, { method: 'cash' })], 1000)
    t('paidSplit: always adds up to what was kept', odd.online + odd.card + odd.cash + odd.unmarked === 1000, odd)
  }

  head('2 · THE SALES SUMMARY (printable, one page)')
  {
    const w = { title: 'Sales summary', dates: 'Mon 14 – Sun 20 Dec 2026', market: '<b>Ely</b>', truckName: 'Tom & "Jerry"', tiles: [{ label: 'Sales', value: '£1,234.00', sub: '▲ 12% on the week before' }], also: 'Also: £64.00 tips',
      byDayTitle: 'By day', cols: { day: 'Day', market: 'Market', orders: 'Orders', sales: 'Sales', profit: 'Profit on items' }, days: [{ day: 'Sat 19 Dec', markets: '<script>x</script>', orders: '41', sales: '£604.50', profit: '£350.00' }],
      total: { label: '4 trading days · 3 days closed', orders: '196', sales: '£1,234.00', profit: '—' }, soldTitle: 'What sold', sold: [{ name: 'Margherita <img src=x>', qty: '40', sales: '£400.00' }],
      paidTitle: 'How customers paid', paid: [{ label: 'Cash', pct: '30%', amount: '£370.20', bold: true }], footer: 'Made with HatchGrab · 29 Dec 2026', dir: 'ltr', lang: 'en-GB' }
    const html = S.summaryHtml(w)
    t('every value escaped (no <script>, no <img>, no raw <b>)', !/<script>|<img|<b>Ely/.test(html) && html.includes('&lt;script&gt;') && html.includes('Tom &amp; &quot;Jerry&quot;'))
    t('the page: A4, its title, the figures, By day, What sold, How customers paid, the footer', /@page\s*\{[^}]*A4/.test(html) && ['Sales summary', '£1,234.00', 'By day', 'What sold', 'How customers paid', 'Made with HatchGrab'].every(s => html.includes(s)))
    t('Arabic / Hebrew print right to left', /dir="rtl"/.test(S.summaryHtml({ ...w, dir: 'rtl', lang: 'ar-AE' })))
  }

  head('3 · THE DEV PREVIEW (dev server only)')
  {
    t('trouble: only with "Pretend Xero is connected" — failed / revoked', S.accountingPreviewTrouble(req('hg-accounting-preview=connected; hg-accounting-preview-trouble=failed')) === 'failed'
      && S.accountingPreviewTrouble(req('hg-accounting-preview=connected; hg-accounting-preview-trouble=revoked')) === 'revoked'
      && S.accountingPreviewTrouble(req('hg-accounting-preview-trouble=failed')) === null && S.accountingPreviewTrouble(req('hg-accounting-preview=connected; hg-accounting-preview-trouble=none')) === null)
    t('revoked: the pretend connection reads as disconnected (history and panel)', S.previewHistoryConn('revoked').status === 'revoked' && S.previewHistoryConn(null).status === 'active'
      && S.previewAccountingPage('connected', true, 'VAT', [], 'revoked').connection.status === 'revoked')
    const rows = [{ day: '2026-12-29', status: null, summary: null, totalMinor: null }, { day: '2026-12-28', status: 'sending', summary: {}, totalMinor: 900 }, { day: '2026-12-27', status: null, summary: {}, totalMinor: 0 }, { day: '2026-12-26', status: 'sending', summary: {}, totalMinor: 500 }]
    const ok = S.previewStatuses(rows, 'active', null), bad = S.previewStatuses(rows, 'active', 'failed'), gone = S.previewStatuses(rows, 'revoked', 'revoked')
    t('preview history: finished days with sales show as drafts (the pretend org saves drafts); today and empty days untouched', ok.map(r => r.status).join() === ',draft,,draft')
    t('"Pretend a day didn\'t send": the latest finished day failed (the amber banner)', bad[1].status === 'failed' && bad[3].status === 'draft')
    t('"Pretend Xero is disconnected": the latest finished day not sent (→ "! Needs attention")', gone[1].status === null)
    t('the panel shows "Last sent" with its time and day (iso, ymd)', (() => { const c = S.previewAccountingPage('connected', true, 'VAT', []).connection; return /^\d{4}-\d\d-\d\dT/.test(c.lastSent.iso) && /^\d{4}-\d\d-\d\d$/.test(c.lastSent.ymd) })())
    for (const c of ['hg-accounting-preview=connected; hg-accounting-preview-trouble=failed', 'hg-accounting-preview=connected; hg-accounting-preview-trouble=revoked'])
      t(`🔴 production: ${c.split('; ')[1]} → nothing`, PROD.accountingPreviewTrouble(req(c)) === null)
    const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
    const compile = async env => (await esbuild.build({ entryPoints: [path.join(REPO, 'components/dashboard/UserMenu.tsx')], bundle: true, write: false, format: 'esm', platform: 'browser', minify: true, jsx: 'automatic',
      define: { 'process.env.NODE_ENV': JSON.stringify(env) }, logLevel: 'silent',
      plugins: [{ name: 'only-this-file', setup(b) { b.onResolve({ filter: /.*/ }, a => (a.kind === 'entry-point' ? undefined : { path: a.path, external: true })) } }] })).outputFiles[0].text
    const prodJs = await compile('production'), devJs = await compile('development')
    const marks = ['hg-accounting-preview-trouble', 'devDayFailed', 'devXeroRevoked', 'data-dev-preview-day-failed', 'data-dev-preview-xero-revoked']
    t('UserMenu, development: the two new switches are there', marks.every(m => devJs.includes(m)), marks.filter(m => !devJs.includes(m)))
    t('🔴 UserMenu, production: none of it', marks.every(m => !prodJs.includes(m)), marks.filter(m => prodJs.includes(m)))
  }

  head('4 · THE ROUTES')
  {
    const route = read('app/api/manage/route.ts')
    const rep = route.slice(route.indexOf("if (action === 'get_report')"), route.indexOf("if (action === 'get_report')") + 30000)
    t('get_report: `compare` for the period before (orders and sales, by market), not for one event', /if \(!eventId && ymdOk\(body\.compareFrom\) && ymdOk\(body\.compareTo\) && body\.compareFrom <= body\.compareTo\)/.test(rep))
    t('get_report: no sales → `lastSaleDate` (the latest event date before the dates with an order)', /lastSaleDate/.test(rep) && /NextResponse\.json\(\{ ok: true, report: whatsappStats \? \{ whatsappStats \} : null, lastSaleDate, \.\.\.\(compare \? \{ compare \} : \{\}\) \}\)/.test(rep))
    t('get_report: order_payments carries `method` (cash / card at the truck)', /from\('order_payments'\)\.select\(`order_key, kind, channel, method, /.test(route))
    const set = route.slice(route.indexOf("if (action === 'set_accountant_software')"), route.indexOf("if (action === 'set_accountant_software')") + 900)
    t('set_accountant_software: one of the five values or null; anything else refused', /ACCOUNTANT_SOFTWARE as readonly string\[\]\)\.includes\(v\)\) return refuse\('settings_save_failed', 400\)/.test(set) && /saveAccountantSoftware\(supabase, truck\.id/.test(set))
    const blockList = name => { const a = route.indexOf(`const ${name} = [`); return route.slice(a, route.indexOf('\n  ]', a)) }
    t('…not for staff, not from a demo', /'set_accountant_software'/.test(blockList('staffBlockedActions')) && /'set_accountant_software'/.test(blockList('demoBlockedActions')))
    t('…read back with the offer and the panel (accountantUses)', (route.match(/accountantUses: await readAccountantSoftware\(supabase, truck\.id\)/g) || []).length >= 3)
    t('get_accounting_history: the preview takes the pretend trouble', /conn: s === 'connected' \? previewHistoryConn\(trouble\) : null, trouble/.test(route))
    t('prefs: exactly the five values', JSON.stringify(S.ACCOUNTANT_SOFTWARE) === '["xero","quickbooks","sage","freeagent","other"]' && S.isAccountantSoftware('sage') && !S.isAccountantSoftware('Sage') && !S.isAccountantSoftware(''))
    const mig = read('supabase/migrations/20261199_reports_one_1.sql')
    t('migration 20261199: its own table, RLS on, service role only, the same five values', /create table if not exists public\.truck_accounting_prefs/.test(mig) && /enable row level security/.test(mig) && /revoke all on public\.truck_accounting_prefs from anon, authenticated/.test(mig) && /'xero', 'quickbooks', 'sage', 'freeagent', 'other'/.test(mig))
    const cb = read('app/api/accounting/callback/[provider]/route.ts')
    t('after the Xero / QuickBooks sign-in: back to Reports › Sales with the panel open', /manageTabHref\('reports', \{ token: String\(may\.truck\.dashboard_token\) \}\)\}&panel=accounting&accounting=\$\{outcome\}&program=\$\{provider\}/.test(cb))
    t('…and the missing clearing accounts made on connecting (a failure is only logged; the panel then shows the amber line)', /await createAccounts\(db, may\.truck as never\)/.test(cb) && cb.indexOf('createAccounts(db') > cb.indexOf('saveNewConnection('))
    const diff = execFileSync('git', ['diff', BASE, '--', 'lib/accounting/files.ts', 'lib/accounting/export.ts', 'lib/accounting/close.ts', 'lib/accounting/model.ts', 'lib/accounting/mapping.ts', 'lib/accounts/csv.ts', 'lib/accounts/periods.ts', 'lib/accounts/daily-totals.ts'], { cwd: REPO, encoding: 'utf8' })
    t('🔴 what is sent and the files: untouched (files, export, close, model, mapping, csv, periods, daily totals)', diff === '', diff.slice(0, 300))
    const ledger = execFileSync('git', ['diff', BASE, '--', 'lib/accounts/ledger.ts'], { cwd: REPO, encoding: 'utf8' })
    const removed = ledger.split('\n').filter(l => /^-(?!--)/.test(l) && !/^-export interface LedgerPayment \{/.test(l))
    t('ledger: only additions (paid split; LedgerPayment gains `method?`) — no line of the existing figures changed', removed.length === 0, removed.slice(0, 3))
  }

  head('5 · THE PAGE')
  {
    const page = read('app/(app)/manage/[token]/page.tsx')
    const s0 = page.indexOf('= [', page.indexOf('const SETTINGS_SECTIONS')); const secs = page.slice(s0, page.indexOf('\n]', s0))
    t('Settings › Accounting is gone (no section, no tab)', !/id: 'accounting'/.test(secs) && !/id="accounting"/.test(page) && !/<AccountingSettings/.test(page))
    t('old links (?section=accounting, ?panel=accounting, Settings #accounting) open Reports › Sales with the panel', /const toPanel = sectionParam === 'accounting' \|\| qs\.get\('panel'\) === 'accounting' \|\| \(tabParam === 'settings' && window\.location\.hash === '#accounting'\)/.test(page))
    t('Reports › Sales is the new component; the orders list stays on the page ("See all … orders ›")', /<ReportsSales\b/.test(page) && /function ReportsOrdersView\(/.test(page) && !/function ReportsTab\(/.test(page))
    t('the three old components are removed', ['components/manage/AccountingSettings.tsx', 'components/manage/AccountingDownloads.tsx', 'components/manage/reports/ReportsSent.tsx'].every(f => !fs.existsSync(path.join(REPO, f))))
    const rs = read('components/manage/reports/ReportsSales.tsx')
    t('no "View report", "FILTER BY" or "Everything below follows these dates"', !/viewReport|filterBy|followsDates/.test(rs + page))
    t('the dates remembered per truck (localStorage hg-reports-dates:<truck>)', /hg-reports-dates:/.test(rs))
    t('Download: the chosen software first, marked "· your software"; FreeAgent → the accountant report', /accountantUses === 'freeagent' \? 'accountant'/.test(rs) && /t\('one\.dl\.yours'\)/.test(rs))
    t('Download: the import files send accounting-1\'s request unchanged (get_accounting_file { format, from, to })', /api\('get_accounting_file', \{ format[^}]*from[^}]*to[^}]*\}\)/.test(rs))
  }

  head('6 · THE WORDS (en-GB, 54 bases, regional files)')
  {
    const src = read('lib/i18n/locales.ts')
    const LOCALES = Function('return ' + /export const LOCALES = (\[[^\]]*\])/.exec(src)[1])()
    const BASES = Function('return ' + /LANGUAGE_BASES: readonly AppLocale\[\] = (\[[^\]]*\])/.exec(src)[1])()
    const SKIP = ['fil-PH', 'hi-IN', 'ta-LK', 'ur-PK', 'vi-VN']
    const get = (o, k) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o)
    const leaves = (o, p = '', out = []) => { for (const [k, v] of Object.entries(o || {})) { const q = p ? `${p}.${k}` : k; if (v && typeof v === 'object') leaves(v, q, out); else out.push(q) } return out }
    const en = JSON.parse(read('messages/en-GB.json'))
    const NEW = [...leaves(en.manageReports.one, 'manageReports.one'), ...leaves(en.manageReports.panel, 'manageReports.panel'), 'userMenu.devDayFailed', 'userMenu.devXeroRevoked',
      'manageSettings.accounting.row.online', 'manageSettings.accounting.row.card', 'manageSettings.accounting.row.cash', 'manageSettings.accounting.row.unmarked']
    t('en-GB: the brief\'s words', get(en, 'manageReports.one.profitHelp') === 'Sales minus item costs. Not fuel, pitches or wages.' && get(en, 'manageReports.one.dl.footer') === 'All files use the dates and market above.'
      && get(en, 'manageReports.one.banner.revoked') === '{program} is disconnected. Sales aren\'t being sent.' && get(en, 'manageReports.panel.settingsHelp') === 'Set up for you. Only change these if your accountant asks.'
      && get(en, 'manageReports.panel.settingsHelp') !== undefined)   // (the payouts note's exact words: reports-one-1-screens — this file must pass the runner's provider-name screen)
    t('the renames: Card online · Card at the truck · Cash · Not recorded (the panel rows and How customers paid alike)', ['online', 'card', 'cash', 'unmarked'].every(k => get(en, `manageSettings.accounting.row.${k}`) === get(en, `manageReports.one.paid.${k}`)) && get(en, 'manageReports.one.paid.unmarked') === 'Not recorded')
    t('"YOUR VAT RATES" reuses stamps-colour-1\'s words ("{tax} rates" + help) — unchanged since then', get(en, 'manageSettings.accounting.row.tax') === '{tax} rates' && /tS\('accounting\.row\.tax'/.test(read('components/manage/reports/AccountingPanel.tsx')) && /accounting\.taxRatesHelp/.test(read('components/manage/reports/AccountingPanel.tsx')))
    const bases = BASES.filter(l => !SKIP.includes(l))
    t(`${bases.length} language bases`, bases.length === 54, bases.length)
    const missing = [], same = [], ph = []
    // a word some languages share with English: fr/ca "Dates", ro "Card online", de/it/nl "✓ In {program}", "{day} {time}", "Download" (da)
    const SAME_OK = /^(Pro|Xero|· Pro|\{day\} \{time\}|Cash|Download|Market|Markets|Orders|Sales|Status|Dates|Card online|✓ In \{program\})$/
    const { parse, TYPE } = require(path.join(REPO, 'node_modules/@formatjs/icu-messageformat-parser'))
    const argsOf = (ast, set = new Set()) => { for (const el of ast) { if (el.value !== undefined && [TYPE.argument, TYPE.number, TYPE.date, TYPE.time, TYPE.plural, TYPE.select].includes(el.type)) set.add(el.value); if (el.options) for (const o of Object.values(el.options)) argsOf(o.value, set) } return set }
    const p = s => { try { return [...argsOf(parse(String(s)))].sort().join() } catch (e) { return `ICU error: ${e.message}` } }
    for (const l of bases) {
      const m = JSON.parse(read(`messages/${l}.json`))
      for (const k of NEW) {
        const v = get(m, k)
        if (typeof v !== 'string' || !v) { missing.push(`${l} ${k}`); continue }
        if (v === get(en, k) && !SAME_OK.test(v) && !/\{day\} \{time\}/.test(v)) same.push(`${l} ${k}: ${v}`)
        if (p(v) !== p(get(en, k))) ph.push(`${l} ${k}`)
      }
    }
    t('every base has every new key', !missing.length, missing.slice(0, 10))
    t('none is left in English', !same.length, same.slice(0, 12))
    t('placeholders kept', !ph.length, ph.slice(0, 10))
    // ⚠️ RE-PINNED (reports-one-2, 29 December 2026): en-US now OVERRIDES one.byDay.trading ("3 days open") — an override in other words is
    // allowed; a COPY of the en-GB text is still refused.
    const engCopies = LOCALES.filter(l => l.startsWith('en-') && l !== 'en-GB' && fs.existsSync(path.join(REPO, `messages/${l}.json`))).filter(l => NEW.some(k => { const v = get(JSON.parse(read(`messages/${l}.json`)), k); return v !== undefined && v === get(en, k) }))
    t('no English regional file copies the new words (they inherit en-GB; an override says something else)', !engCopies.length, engCopies)
    const REMOVED = ['manageReports.sales.followsDates', 'manageReports.sales.dlOrders', 'manageReports.filter.viewReport', 'manageReports.filter.filterBy', 'manageReports.presets.lastTaxYear', 'manageReports.revenue.title',
      'manageReports.daily.title', 'manageReports.accountingTab.summariesTitle', 'manageReports.accounting.noSales', 'manageSettings.accounting.createForMe', 'manageSettings.accounting.stripeNote', 'manageSettings.sections.accounting']
    const all = fs.readdirSync(path.join(REPO, 'messages')).filter(f => f.endsWith('.json'))
    const left = all.flatMap(f => { const m = JSON.parse(read(`messages/${f}`)); return REMOVED.filter(k => get(m, k) !== undefined).map(k => `${f} ${k}`) })
    t(`the unused strings are gone from all ${all.length} language files (a sample of the 100)`, !left.length, left.slice(0, 10))
    t('the per-namespace catalogue is in step (split-messages --check)', (() => { try { execFileSync('node', ['scripts/split-messages.cjs', '--check'], { cwd: REPO, stdio: 'pipe' }); return true } catch { return false } })())
  }

  console.log(`\n${fail ? '✗' : '✓'} reports-one-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
