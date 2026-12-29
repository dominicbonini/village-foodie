#!/usr/bin/env node
// scripts/reports-sales-1.cjs — reports-sales-1 (27 December 2026, docs/reports-sales-1-report.md). NO dev server, NO build, NO database:
//   node scripts/reports-sales-1.cjs
//   1 · DEV PREVIEW, DEVELOPMENT — the real lib/loyalty/gate.ts, lib/accounting/preview.ts and lib/accounting/connection-shown.ts, bundled with
//       NODE_ENV 'development': loyalty ON with no cookie (a request only; jobs still read the global switch), OFF with hg-loyalty-local=off;
//       the accounting preview "connected" with no cookie, "disconnected" after the preview's Disconnect, nothing with hg-accounting-preview=off
//       or once real keys are set; the website's connection wording shown unless hg-accounting-connection=off.
//   2 · 🔴 A PRODUCTION BUILD IGNORES ALL THREE COOKIES — the same three modules bundled with NODE_ENV 'production' (what `next build` defines):
//       every cookie value and no cookie give exactly the production answer; and components/dashboard/UserMenu.tsx compiled for production
//       (esbuild, minified — the define and dead-code removal Next's own compiler does) holds no Dev preview section, no cookie name, nothing.
//   3 · THE ROUTES — app/api/manage/route.ts: the preview answers get_accounting_settings / get_accounting_history and the four writes without
//       writing; accountingHistory takes the preview's connection; the get_accounting_file requests are unchanged.
//   4 · THE PAGE — Settings: Reviews between Loyalty and Accounting, the Google reviews card moved there unchanged; Reports: two pills
//       (Sales, Forecasts), ?section=accounting → Sales at "Sent to …", "See what's been sent ›" → Sales at "Sent to …", Sales' sections in
//       the brief's order; the ? menu's Dev preview from the dashboard and Manage only.
//   5 · THE WORDS — every new key in en-GB, the 54 language bases (and nothing English copied into a regional file), placeholders kept.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'reports-sales-1' })
// ⚠️ RE-PINNED (reports-one-1, 29 December 2026): AccountingSettings.tsx, AccountingDownloads.tsx and ReportsSent.tsx were removed (Reports ›
// Sales is one report with an Accounting panel); this round's checks on them read them as they last stood (5d7a66c2) — what this round
// built. Today's screen is checked by scripts/reports-one-1.cjs and reports-one-1-screens.cjs.
const RO1_GONE = ['components/manage/AccountingSettings.tsx', 'components/manage/AccountingDownloads.tsx', 'components/manage/reports/ReportsSent.tsx']
const read = f => (RO1_GONE.includes(f) && !fs.existsSync(path.join(REPO, f)) ? require('child_process').execFileSync('git', ['show', `5d7a66c2:${f}`], { cwd: REPO, encoding: 'utf8' }) : fs.readFileSync(path.join(REPO, f), 'utf8'))
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
// ⚠️ RE-PINNED (reports-one-1, 29 December 2026, docs/reports-one-1-report.md): Reports › Sales became one report with an Accounting panel
// and Settings › Accounting went. Sections 3–5 now check reports-sales-1 AS IT LEFT THE TREE — the files at 5d7a66c2, the commit before
// reports-one-1 (its own record); sections 1–2 (the dev preview, and a production build ignoring it) still check today's code.
const AT = '5d7a66c2'
const atRead = f => execFileSync('git', ['show', `${AT}:${f}`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })
const atHas = f => { try { execFileSync('git', ['cat-file', '-e', `${AT}:${f}`], { cwd: REPO, stdio: 'ignore' }); return true } catch { return false } }
const req = cookie => ({ headers: { get: k => (k === 'cookie' ? cookie : null) } })
// a database whose global loyalty switch is OFF (the live value), counting reads
const dbOff = () => { const d = { reads: 0, from: () => ({ select: () => ({ limit: () => ({ maybeSingle: async () => { d.reads++; return { data: { loyalty_enabled: false }, error: null } } }) }) }) }; return d }
const KEYS = ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'QUICKBOOKS_CLIENT_ID', 'QUICKBOOKS_CLIENT_SECRET', 'ACCOUNTING_TOKEN_KEY']
const withKeys = fn => { const saved = KEYS.map(k => [k, process.env[k]]); process.env.XERO_CLIENT_ID = 'x'; process.env.XERO_CLIENT_SECRET = 'y'; process.env.ACCOUNTING_TOKEN_KEY = 'a'.repeat(64)
  try { return fn() } finally { for (const [k, v] of saved) if (v === undefined) delete process.env[k]; else process.env[k] = v } }
const ENTRY = [
  "export { loyaltySwitchOn, resetLoyaltySwitchCache, localOverrideOn, devPreviewOn } from '@/lib/loyalty/gate'",
  "export { accountingPreviewState, accountingPreviewOn, providersNeedingKeys, previewAccountingPage, PREVIEW_CONNECTION, PREVIEW_HISTORY_CONN } from '@/lib/accounting/preview'",
  "export { accountingConnectionShown } from '@/lib/accounting/connection-shown'",
].join('\n')
const STUBS = { 'next/headers': 'export async function cookies() { return { get: n => (globalThis.__cookies && n in globalThis.__cookies ? { value: globalThis.__cookies[n] } : undefined) } }' }

;(async () => {
  // the harness's own environment holds no app keys (nothing is read from any .env file)
  for (const k of KEYS) delete process.env[k]
  const DEV = await kit.bundle('rs1-dev', ENTRY, { stubs: STUBS })
  const PROD = await kit.bundle('rs1-prod', ENTRY, { stubs: STUBS, define: { 'process.env.NODE_ENV': '"production"' } })

  head('1 · DEV PREVIEW ON THE DEV SERVER (NODE_ENV development)')
  {
    DEV.resetLoyaltySwitchCache(); let db = dbOff()
    t('loyalty: no cookie + a request → ON (as if hg-loyalty-local=on), the global switch not even read', (await DEV.loyaltySwitchOn(db, req(null))) === true && db.reads === 0)
    DEV.resetLoyaltySwitchCache(); db = dbOff()
    t('loyalty: hg-loyalty-local=on → ON', (await DEV.loyaltySwitchOn(db, req('hg-loyalty-local=on'))) === true)
    DEV.resetLoyaltySwitchCache(); db = dbOff()
    t('loyalty: hg-loyalty-local=off → the global switch (off)', (await DEV.loyaltySwitchOn(db, req('a=1; hg-loyalty-local=off'))) === false && db.reads === 1)
    DEV.resetLoyaltySwitchCache(); db = dbOff()
    t('loyalty: no request (a job, a cron) → the global switch (off), never the preview', (await DEV.loyaltySwitchOn(db)) === false && db.reads === 1)
    t('loyalty-2\'s override kept: localOverrideOn("on") in development', DEV.localOverrideOn('on') === true && DEV.localOverrideOn(null) === false)
    // ⚠️ RE-PINNED (stamps-colour-1, 29 December 2026): the DEFAULT is the real NOT-CONNECTED state; the pretend connection only with the
    // Dev preview switch "Pretend Xero is connected" (hg-accounting-preview=connected). The old `on` now reads as not connected too.
    t('accounting preview: no cookie → "disconnected" (the real not-connected state, Connect buttons needing keys)', DEV.accountingPreviewState(req(null)) === 'disconnected')
    t('accounting preview: hg-accounting-preview=on (reports-sales-1\'s old value) → "disconnected"', DEV.accountingPreviewState(req('hg-accounting-preview=on')) === 'disconnected')
    t('accounting preview: hg-accounting-preview=connected ("Pretend Xero is connected") → "connected" (accounting-1\'s fixture connection)', DEV.accountingPreviewState(req('hg-accounting-preview=connected')) === 'connected')
    t('accounting preview: hg-accounting-preview=disconnected → "disconnected" (what the preview\'s Disconnect sets)', DEV.accountingPreviewState(req('hg-accounting-preview=disconnected')) === 'disconnected')
    t('accounting preview: hg-accounting-preview=off → none (the real behaviour)', DEV.accountingPreviewState(req('hg-accounting-preview=off')) === null)
    t('accounting preview: no request → none', DEV.accountingPreviewState(undefined) === null)
    t('accounting preview: with real app keys set → none (the real connection is read)', withKeys(() => DEV.accountingPreviewState(req(null))) === null)
    t('Connect buttons: with no keys, both programs "need keys"; with the Xero keys only, Intuit still does; cookie off → none', JSON.stringify(DEV.providersNeedingKeys(req(null))) === '["xero","quickbooks"]'
      && JSON.stringify(withKeys(() => DEV.providersNeedingKeys(req(null)))) === '["quickbooks"]' && DEV.providersNeedingKeys(req('hg-accounting-preview=off')).length === 0)
    const page = DEV.previewAccountingPage('connected', true, 'VAT', ['xero', 'quickbooks'])
    t('the preview page: Xero · "Pizza Kitchen Ltd" · drafts on · both programs · needsKeys', page.available === true && page.connection.program === 'Xero' && page.connection.orgName === 'Pizza Kitchen Ltd'
      && page.connection.drafts === true && page.providers.join() === 'xero,quickbooks' && page.needsKeys.length === 2)
    t('the preview page keeps the truck\'s plan (Pay as you go: locked)', DEV.previewAccountingPage('connected', false, 'VAT', []).planAllows === false)
    t('the preview\'s fixture is accounting-1-screens\' "connected" connection (same rows, picks and tax rows)', (() => {
      const src = read('scripts/archive/accounting-1-screens.cjs'); const c = DEV.PREVIEW_CONNECTION
      return /orgName: 'Pizza Kitchen Ltd'/.test(src) && /reference: 'HG-20261201-SALES'/.test(src) && c.rows.map(r => `${r.row}:${r.picked}`).join() === 'sales:A200,delivery:A200,tips:ATIP,online:ASTR,cash:ACSH,card:ACRD,unmarked:AWLK'
        && c.taxRows.map(r => r.picked).join() === 'NONE,OUTPUT2' && c.lastSent.amount === '£604.50'
    })())
    globalThis.__cookies = {}
    t('website: no cookie → the connection is mentioned', (await DEV.accountingConnectionShown()) === true)
    globalThis.__cookies = { 'hg-accounting-connection': 'off' }
    t('website: hg-accounting-connection=off → not mentioned', (await DEV.accountingConnectionShown()) === false)
    globalThis.__cookies = { 'hg-accounting-connection': 'on' }
    t('website: hg-accounting-connection=on → mentioned', (await DEV.accountingConnectionShown()) === true)
  }

  head('2 · 🔴 A PRODUCTION BUILD IGNORES ALL THREE COOKIES AND SHOWS NOTHING EXTRA (NODE_ENV production)')
  {
    for (const c of [null, 'hg-loyalty-local=on', 'hg-loyalty-local=off', 'hg-loyalty-local=anything']) {
      PROD.resetLoyaltySwitchCache(); const db = dbOff()
      t(`loyalty: ${c ?? 'no cookie'} → the global switch (off), read from the database`, (await PROD.loyaltySwitchOn(db, req(c))) === false && db.reads === 1)
    }
    t('loyalty: devPreviewOn and localOverrideOn are false in production', PROD.devPreviewOn(true, null) === false && PROD.localOverrideOn('on') === false)
    for (const c of [null, 'hg-accounting-preview=on', 'hg-accounting-preview=connected', 'hg-accounting-preview=disconnected', 'hg-accounting-preview=off']) {
      t(`accounting preview: ${c ?? 'no cookie'} → none, no "needs keys"`, PROD.accountingPreviewState(req(c)) === null && PROD.accountingPreviewOn(req(c)) === false && PROD.providersNeedingKeys(req(c)).length === 0)
    }
    for (const v of [undefined, 'on', 'off']) {
      globalThis.__cookies = v ? { 'hg-accounting-connection': v } : {}
      t(`website: hg-accounting-connection=${v ?? '(none)'} → not mentioned (no keys in production)`, (await PROD.accountingConnectionShown()) === false)
    }
    globalThis.__cookies = { 'hg-accounting-connection': 'off' }
    t('website: with real keys, production mentions it whatever the cookie says', (await withKeys(() => PROD.accountingConnectionShown())) === true)
    // UserMenu, compiled as a production build compiles it
    const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
    const entry = path.join(REPO, 'components/dashboard/UserMenu.tsx')
    const compile = async env => (await esbuild.build({ entryPoints: [entry], bundle: true, write: false, format: 'esm', platform: 'browser', minify: true, jsx: 'automatic',
      define: { 'process.env.NODE_ENV': JSON.stringify(env) }, logLevel: 'silent',
      plugins: [{ name: 'only-this-file', setup(b) { b.onResolve({ filter: /.*/ }, a => (a.kind === 'entry-point' ? undefined : { path: a.path, external: true })) } }] })).outputFiles[0].text
    const prodJs = await compile('production'), devJs = await compile('development')
    // (the prop name `devPreview` itself stays — it is the dashboard's and Manage's argument; what goes is everything it would draw)
    const marks = ['data-dev-preview', 'hg-loyalty-local', 'hg-accounting-preview', 'hg-accounting-connection', 'devAccounting', 'DevPreviewSection', 'devXeroConnected', 'data-dev-preview-xero']   // stamps-colour-1: + "Pretend Xero is connected"
    t('UserMenu, development: the Dev preview section is in the code', marks.filter(m => m !== 'DevPreviewSection').every(m => devJs.includes(m)), marks.filter(m => !devJs.includes(m)))
    t('UserMenu, production: no Dev preview section, no cookie name, no words — removed at compile time', marks.every(m => !prodJs.includes(m)), marks.filter(m => prodJs.includes(m)))
    t('UserMenu: the section is drawn only when NODE_ENV is development (and only for the dashboard and Manage)', /\{devPreview && process\.env\.NODE_ENV === 'development' && <DevPreviewSection/.test(read('components/dashboard/UserMenu.tsx')))
  }

  head('3 · THE ROUTES')
  {
    const route = atRead('app/api/manage/route.ts')
    const set = route.slice(route.indexOf("if (action === 'get_accounting_settings')"), route.indexOf("if (action === 'update_accounting_settings'"))
    t('get_accounting_settings: the preview page first (accountingPreviewState(req)), the real accountingPage otherwise, needsKeys added in development', /accountingPreviewState\(req\)/.test(set) && /previewAccountingPage\(pstate, planAllows, taxWord, pv\.providersNeedingKeys\(req\)\)/.test(set) && /accountingPage\(supabase, truck as never, planAllows\)/.test(set))
    const writes = route.slice(route.indexOf("if (action === 'update_accounting_settings' || action === 'accounting_create_accounts'"), route.indexOf('reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md) ─'))
    t('the four writes: the preview answers before any program or row is touched; Disconnect only sets the preview cookie', writes.indexOf('pv.accountingPreviewOn(req)') > 0 && writes.indexOf('pv.accountingPreviewOn(req)') < writes.indexOf("await import('@/lib/accounting/service')")
      && /res\.cookies\.set\(pv\.ACCOUNTING_PREVIEW_COOKIE, 'disconnected'/.test(writes))
    t('get_accounting_history: the preview connection when "connected", none (still available) when "disconnected"', /\{ conn: s === 'connected' \? PREVIEW_HISTORY_CONN : null \}/.test(route))
    const hist = atRead('lib/accounting/history.ts')
    t('accountingHistory: `preview` stands in for the connection read; available with the preview', /const available = configuredProviders\(\)\.length > 0 \|\| !!preview/.test(hist) && /let conn: ConnRead \| null = preview\?\.conn \?\? null/.test(hist) && /if \(available && !preview\)/.test(hist))
    const diff = execFileSync('git', ['diff', '1641a646', AT, '--', 'lib/accounting/files.ts', 'lib/accounting/export.ts', 'lib/accounting/close.ts', 'lib/accounting/model.ts', 'lib/accounts/ledger.ts', 'lib/accounts/csv.ts'], { cwd: REPO, encoding: 'utf8' })
    t('the file builders are untouched since loyalty-polish-1 (files, export, close, model, ledger, csv)', diff === '', diff.slice(0, 300))
    const dl = atRead('components/manage/AccountingDownloads.tsx')
    t('the import buttons send accounting-1\'s requests unchanged: get_accounting_file { format, from, to } and the offer { format: "offer", from, to }', /api\('get_accounting_file', \{ format, from, to \}\)/.test(dl) && /api\('get_accounting_file', \{ format: 'offer', from, to \}\)/.test(dl))
    t('and save its csv as it came (no change to the text, its own filename)', /new Blob\(\[r\.csv\], \{ type: 'text\/csv;charset=utf-8' \}\)/.test(dl) && /a\.download = String\(r\.filename\)/.test(dl))
    const fdiff = execFileSync('git', ['diff', '1641a646', AT, '--', 'components/manage/reports/ReportsForecasts.tsx'], { cwd: REPO, encoding: 'utf8' })
    t('Forecasts is unchanged (ReportsForecasts.tsx untouched)', fdiff === '', fdiff.slice(0, 200))
    const fnOf = src => { const a = src.indexOf('  const downloadAccounts = '); return src.slice(a, src.indexOf('\n  }\n', a)) }
    const base = execFileSync('git', ['show', '1641a646:app/(app)/manage/[token]/page.tsx'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })
    t('⬇ Orders / ⬇ Events (spreadsheet) are today\'s two accountant CSVs: downloadAccounts unchanged, character for character', fnOf(atRead('app/(app)/manage/[token]/page.tsx')) === fnOf(base) && fnOf(base).length > 200)
    t('the old Reports › Accounting page is gone (ReportsSent in its place)', !atHas('components/manage/reports/ReportsAccounting.tsx') && atHas('components/manage/reports/ReportsSent.tsx'))
  }

  head('4 · THE PAGE')
  {
    const page = atRead('app/(app)/manage/[token]/page.tsx')
    const s0 = page.indexOf('= [', page.indexOf('const SETTINGS_SECTIONS')); const secs = page.slice(s0, page.indexOf('\n]', s0))
    t('Settings: Reviews between Loyalty and Accounting', secs.indexOf("'loyalty'") < secs.indexOf("{ id: 'reviews', label: 'Reviews' }") && secs.indexOf("{ id: 'reviews'") < secs.indexOf("'accounting'"))
    const cards = [...page.matchAll(/<GoogleReviewsCard truckName=\{truck\.name \?\? ''\} api=\{api\} showToast=\{showToast\} \/>/g)]
    const r0 = page.lastIndexOf('<section', page.indexOf('id="reviews"')); const reviews = page.slice(r0, page.indexOf('</section>', r0))
    t('the Google reviews card: drawn once, inside the Reviews section, with the same props as before', cards.length === 1 && reviews.includes(cards[0][0]) && /data-settings-reviews=""/.test(reviews))
    const before = execFileSync('git', ['show', '1641a646:app/(app)/manage/[token]/page.tsx'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })
    t('…and it left Order settings (it was the last card there before)', /<GoogleReviewsCard truckName=\{truck\.name \?\? ''\} api=\{api\} showToast=\{showToast\} \/>/.test(before) && before.indexOf('<GoogleReviewsCard') < before.indexOf('id="accounting"'))
    t('Reports: two pills, Sales then Forecasts', /const REPORTS_SECTIONS: ReportsSection\[\] = \['sales', 'forecasts'\]/.test(page))
    t('?section=accounting (old links) → Sales, at "Sent to …"', /sectionParam === 'accounting'\) \{[\s\S]{0,160}setReportsSection\('sales'\); setSentFocus\(n => n \+ 1\)/.test(page))
    t('"See what\'s been sent ›" → Reports › Sales, at "Sent to …"', /setReportsSection\('sales'\); setSentFocus\(n => n \+ 1\); setActiveTab\('reports'\)/.test(page))
    const tab = page.slice(page.indexOf('function ReportsTab('), page.indexOf('function ReportsArea('))
    const ret = tab.slice(tab.indexOf('  return (\n    <div className="flex flex-col gap-5">'))
    const order = ['data-reports-follows', 'data-reports-totals', 'data-reports-what-sold', 'data-reports-money', '{accountantAndSent}', 'data-reports-orders-head'].map(k => ret.indexOf(k))
    t('Sales: the one filter, "Everything below follows these dates", then Totals → What sold → Money → For your accountant + Sent → Orders', order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])), order)
    const acc = tab.slice(tab.indexOf('const accountantAndSent'), tab.indexOf('  return (\n    <div className="flex flex-col gap-5">'))
    t('For your accountant and Sent use the APPLIED dates (the event\'s trading day with the Event filter)', /from=\{applied\.from\} to=\{applied\.to\}/.test(acc) && /ReportsSent api=\{api\} fmt=\{truckFmt\} from=\{applied\.from\} to=\{applied\.to\}/.test(acc)
      && /setApplied\(ev\?\.event_date \? \{ from: ev\.event_date, to: ev\.event_date \} : null\)/.test(tab))
    t('For your accountant holds the two spreadsheets (renamed) and the daily totals by VAT rate', /spreadsheetBtn\('orders'\)\}\{spreadsheetBtn\('events'\)/.test(acc) && /<DailyTotalsCsv /.test(acc) && /'sales\.dlOrders' : 'sales\.dlEvents'/.test(tab))
    t('Totals: Profit "—" while no dish sold has a cost', /tt && tt\.dishesWithCost > 0 \? accMoney\(tt\.profitMinor\) : '—'/.test(tab))
    t('the ? menu\'s Dev preview: passed by the dashboard (not a demo) and Manage only', /devPreview=\{!isDemo\}/.test(atRead('app/(app)/dashboard/[token]/page.tsx')) && /<UserMenu\n\s+devPreview\s/.test(page)
      && !/devPreview/.test(atRead('components/admin/DemoAdminMenu.tsx')) && !/devPreview/.test(atRead('app/(app)/admin/page.tsx').replace(/\/\/.*$/gm, '')))
  }

  head('5 · THE WORDS (en-GB, 54 bases, regional files)')
  {
    const src = atRead('lib/i18n/locales.ts')
    const PARENT = Function('return ' + /LOCALE_PARENT[^=]*=\s*(\{[^}]*\})/.exec(src)[1])()
    const LOCALES = Function('return ' + /export const LOCALES = (\[[^\]]*\])/.exec(src)[1])()
    const chain = l => l === 'en-GB' ? [] : PARENT[l] ? [...chain(PARENT[l]), l] : [l]
    const SKIP = ['fil-PH', 'hi-IN', 'ta-LK', 'ur-PK', 'vi-VN']
    const msgs = {}; for (const l of LOCALES) if (fs.existsSync(path.join(REPO, `messages/${l}.json`)) && !SKIP.includes(l)) msgs[l] = JSON.parse(atRead(`messages/${l}.json`))
    const get = (o, k) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o)
    const bases = Object.keys(msgs).filter(l => chain(l).length === 1 && !l.startsWith('en-'))
    const KEYS = ['manageSettings.sections.reviews', 'manageSettings.accounting.needsXeroKeys', 'manageSettings.accounting.needsIntuitKeys', 'userMenu.devPreview', 'userMenu.devAccounting',
      'manageReports.sections.sales', 'manageReports.sales.followsDates', 'manageReports.sales.average', 'manageReports.sales.whatSold', 'manageReports.sales.allItems', 'manageReports.sales.money',
      'manageReports.sales.dlOrders', 'manageReports.sales.dlEvents', 'manageReports.sales.dlDaily', 'manageReports.sales.downloadHelp', 'manageReports.sales.sentTo', 'manageReports.sales.draftsOn', 'manageReports.sales.clamped']
    const en = msgs['en-GB']
    t('en-GB: the brief\'s words', get(en, 'manageSettings.sections.reviews') === 'Reviews' && get(en, 'manageReports.sections.sales') === 'Sales' && get(en, 'manageReports.sales.followsDates') === 'Everything below follows these dates'
      && get(en, 'manageReports.sales.downloadHelp') === 'Xero, QuickBooks and Sage files import straight into that program. The spreadsheets open in Excel or Numbers. FreeAgent: give your accountant the daily summary.'
      && get(en, 'manageSettings.accounting.needsXeroKeys') === 'Needs the Xero app keys' && get(en, 'manageSettings.accounting.needsIntuitKeys') === 'Needs the Intuit app keys'
      && get(en, 'manageReports.sales.dlOrders') === '⬇ Orders (spreadsheet)' && get(en, 'manageReports.sales.dlEvents') === '⬇ Events (spreadsheet)' && get(en, 'manageReports.sales.dlDaily') === '⬇ Daily summary')
    t(`${bases.length} language bases`, bases.length === 54, bases.length)
    const missing = [], same = [], ph = []
    for (const l of bases) for (const k of KEYS) {
      const v = get(msgs[l], k)
      if (typeof v !== 'string' || !v) missing.push(`${l} ${k}`)
      else {
        if (v === get(en, k) && !/^⬇ |^Reviews$/.test(v)) same.push(`${l} ${k}`)
        const p = s => (s.match(/\{\w+\}/g) || []).sort().join()
        if (p(v) !== p(get(en, k))) ph.push(`${l} ${k}`)
      }
    }
    t('every base has every new key', !missing.length, missing.slice(0, 10))
    t('none is left in English', !same.length, same.slice(0, 10))
    t('placeholders kept ({program}, {n})', !ph.length, ph.slice(0, 10))
    const engCopies = Object.keys(msgs).filter(l => l.startsWith('en-') && l !== 'en-GB').filter(l => KEYS.some(k => get(msgs[l], k) !== undefined))
    t('no English regional file copies the new words (they inherit en-GB)', !engCopies.length, engCopies)
    t('es-MX: its old "Ventas y ganancia" override is gone (inherits "Ventas"); its accountant word kept ("contador")', get(msgs['es-MX'], 'manageReports.sections.sales') === undefined && /contador/.test(get(msgs['es-MX'], 'manageReports.sales.downloadHelp')))
    // ── reports-sales-1 Q1 / Q2 (27 December 2026, Dominic: "Q1 A … Q2 A") ──
    const RS1 = require('./_reports-sales-1-keys.cjs')
    const old = JSON.parse(execFileSync('git', ['show', '32a043fb:messages/en-GB.json'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 }))
    t('Q1: en-GB — qbHidden, help.quickbooks and err.sageRate say "daily summary" (was "the file for your accountant")', Object.entries(RS1.CHANGED).every(([k, v]) => get(en, k) === v && /the file for your accountant/.test(get(old, k))))
    const q1 = []
    for (const l of bases) {
      const oldL = JSON.parse(execFileSync('git', ['show', `32a043fb:messages/${l}.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 }))
      for (const k of Object.keys(RS1.CHANGED)) {
        const v = get(msgs[l], k), p = s => (String(s).match(/\{\w+\}/g) || []).sort().join()
        if (typeof v !== 'string' || !v || v === get(en, k) || v === get(oldL, k) || p(v) !== p(get(en, k))) q1.push(`${l} ${k}`)
      }
    }
    t('Q1: all 54 bases reworded (translated, changed since 32a043fb, placeholders kept)', !q1.length, q1.slice(0, 10))
    t('Q1: es-AR / es-PY / es-UY keep voseo ("Usá el resumen diario"); es-MX keeps only "captura … resumen diario" (its other two now equal es-ES)', ['es-AR', 'es-PY', 'es-UY'].every(l => /^Usá el resumen diario/.test(get(JSON.parse(atRead(`messages/${l}.json`)), 'manageReports.accounting.err.sageRate').split('. ')[1]))
      && get(msgs['es-MX'], 'manageReports.accounting.qbHidden') === undefined && get(msgs['es-MX'], 'manageReports.accounting.err.sageRate') === undefined && /captura .* resumen diario/.test(get(msgs['es-MX'], 'manageReports.accounting.help.quickbooks')))
    const all = execFileSync('git', ['ls-tree', '--name-only', `${AT}:messages`], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(f => f.endsWith('.json'))
    const left = all.flatMap(f => { const m = JSON.parse(atRead(`messages/${f}`)); return RS1.REMOVED.filter(k => get(m, k) !== undefined).map(k => `${f} ${k}`) })
    t(`Q2: the ${RS1.REMOVED.length} unused manageReports keys are gone from all ${all.length} language files`, !left.length && RS1.REMOVED.length === 16, left.slice(0, 10))
    const code = execFileSync('git', ['ls-tree', '-r', '--name-only', AT, 'app', 'components', 'lib'], { cwd: REPO, encoding: 'utf8' }).split('\n').filter(f => /\.(ts|tsx)$/.test(f)).map(f => atRead(f)).join('\n')
    const used = RS1.REMOVED.map(k => k.replace('manageReports.', '')).filter(k => new RegExp(`['"\`]${k.replace(/\./g, '\\.')}['"\`]`).test(code) && !['accounting.title', 'sections.accounting'].includes(k))
    t('Q2: no code asks for them (accounting.title / sections.accounting still exist in manageSettings, a different namespace)', !used.length, used)
    t('the per-namespace catalogue is in step (split-messages --check)', (() => { try { execFileSync('node', ['scripts/split-messages.cjs', '--check'], { cwd: REPO, stdio: 'pipe' }); return true } catch { return false } })())
  }

  console.log(`\n${fail ? '✗' : '✓'} reports-sales-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
