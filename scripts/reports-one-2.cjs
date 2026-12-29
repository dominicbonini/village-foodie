#!/usr/bin/env node
// scripts/reports-one-2.cjs — reports-one-2 (29 December 2026, docs/reports-one-2-report.md). NO dev server, NO build, NO database:
//   node scripts/reports-one-2.cjs
//   1 · THE DATE CHIPS — Today · Yesterday · This week · Last week · This month · Last month (lib/reports/sales-view.ts): Today and
//       Yesterday are TRADING days (lib/accounting/model.ts tradingDayOf, the 04:00 cut-off), typed dates pick the preset they match,
//       the day chips have no "on the … before" line; Reports › Sales shows ONE pressed chip, Today by default, the two empty titles.
//   2 · "YOUR ACCOUNTANT USES" — the first row of Download › For your accountant (ReportsSales), gone from the Accounting panel.
//   3 · THE APPS' SALES SUMMARY PDF — lib/reports/pdf-from-jpegs.ts writes a valid PDF (xref offsets, pages, title); the server half
//       (lib/reports/summary-pdf-store.ts) takes only a PDF, keeps it in the private bucket, answers a 15-minute link and sweeps old files;
//       the Manage action and the daily cron are wired; staff and demos are refused. (The drawing itself: scripts/reports-one-2-pdf.cjs.)
//   4 · THE MIGRATIONS — 20261198's additions and self-check, 20261200's private bucket.
//   5 · THE WORDS — the new keys in en-GB and every used base, the removed panel keys gone, the en-US and es-MX overrides.
//   6 · THE CHECKS — the retired screens checks are archived and out of the sweep; the runner's exemptions are single lines.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'reports-one-2' })
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const J = JSON.stringify

;(async () => {
  const M = await kit.bundle('ro2', [
    "export * from '@/lib/reports/sales-view'",
    "export { tradingDayOf } from '@/lib/accounting/model'",
    "export { pdfFromJpegs, pdfText, A4_PT } from '@/lib/reports/pdf-from-jpegs'",
    "export * from '@/lib/reports/summary-pdf-store'",
  ].join('\n'))

  head('1 · THE DATE CHIPS')
  {
    t('the chips, in order: Today · Yesterday · This week · Last week · This month · Last month (+ Choose dates)', J(M.CHIP_KEYS) === J(['today', 'yesterday', 'thisWeek', 'lastWeek', 'thisMonth', 'lastMonth']))
    t('Today is today alone; Yesterday the day before', J(M.chipRange('today', '2026-12-29', 1)) === J({ from: '2026-12-29', to: '2026-12-29' }) && J(M.chipRange('yesterday', '2026-12-29', 1)) === J({ from: '2026-12-28', to: '2026-12-28' }))
    t('Yesterday on the 1st is the last day of the month before', J(M.chipRange('yesterday', '2027-01-01', 1)) === J({ from: '2026-12-31', to: '2026-12-31' }))
    t('isDayChip: Today and Yesterday only', M.isDayChip('today') && M.isDayChip('yesterday') && !M.isDayChip('thisWeek') && !M.isDayChip('custom'))
    t('typed dates that are exactly a preset select it (last week\'s dates → Last week; today → Today; yesterday → Yesterday)',
      M.chipOf({ from: '2026-12-21', to: '2026-12-27' }, '2026-12-29', 1) === 'lastWeek' && M.chipOf({ from: '2026-12-29', to: '2026-12-29' }, '2026-12-29', 1) === 'today' && M.chipOf({ from: '2026-12-28', to: '2026-12-28' }, '2026-12-29', 1) === 'yesterday')
    t('typed dates that match no preset → Choose dates', M.chipOf({ from: '2026-12-22', to: '2026-12-27' }, '2026-12-29', 1) === 'custom')
    t('on a Monday, Today\'s dates are also This week\'s — Today wins (the first match in the chips\' order)', M.chipOf({ from: '2026-12-28', to: '2026-12-28' }, '2026-12-28', 1) === 'today')
    const d = M.comparisonRange('today', { from: '2026-12-29', to: '2026-12-29' })
    t('the day chips\' "period before" is the day before (basis "day" — read, never shown)', d.from === '2026-12-28' && d.to === '2026-12-28' && d.basis === 'day')
    t('THE TRADING DAY: at 01:30 London on the 29th it is still the 28th\'s market; from 04:00 it is the 29th',
      M.tradingDayOf('2026-12-29T01:30:00Z', 'Europe/London') === '2026-12-28' && M.tradingDayOf('2026-12-29T03:59:00Z', 'Europe/London') === '2026-12-28' && M.tradingDayOf('2026-12-29T04:00:00Z', 'Europe/London') === '2026-12-29')
    t('…in the truck\'s own zone (01:30 in Chicago is 07:30 UTC)', M.tradingDayOf('2026-12-29T07:30:00Z', 'America/Chicago') === '2026-12-28' && M.tradingDayOf('2026-12-29T10:30:00Z', 'America/Chicago') === '2026-12-29')

    const RS = read('components/manage/reports/ReportsSales.tsx')
    t('ReportsSales: "today" is the trading day (tradingDayOf with the truck\'s zone)', /const today = tradingDayOf\(new Date\(\)\.toISOString\(\), ts\.timeZone\)/.test(RS))
    t('a truck\'s first visit: Today; afterwards the remembered choice', /return \{ chip: 'today', range: chipRange\('today', today, firstDay\) \}/.test(RS) && /localStorage\.getItem\(storeKey\(truck\.id\)\)/.test(RS))
    t('typed dates go through pickTyped (the matching preset, else Choose dates) — both date boxes', (RS.match(/pickTyped\(\{/g) || []).length === 2)
    t('"Choose dates" is pressed only when it is the chip (no second pressed chip)', /aria-pressed=\{chip === 'custom'\}/.test(RS) && !/aria-pressed=\{choosing/.test(RS))
    t('no "▲ x% on the … before" for Today and Yesterday', /isDayChip\(chip\)\) return null|if \(isDayChip\(chip\)\)/.test(RS))
    t('the empty titles: "No sales yet today" / "No sales yesterday" (one.none.today / one.none.yesterday), the last-sale line kept',
      /chip === 'today' \? t\('one\.none\.today'\) : chip === 'yesterday' \? t\('one\.none\.yesterday'\)/.test(RS) && /one\.none\.last/.test(RS))
    t('on a phone the chips scroll sideways in one row (overflow-x-auto, chips shrink-0 whitespace-nowrap)', /overflow-x-auto[^"]*" role="group"[^>]*data-reports-chips/.test(RS) && /shrink-0 px-3 py-1\.5 rounded-full[^`]*whitespace-nowrap/.test(RS))
  }

  head('2 · "YOUR ACCOUNTANT USES" — IN THE DOWNLOAD MENU')
  {
    const RS = read('components/manage/reports/ReportsSales.tsx'), AP = read('components/manage/reports/AccountingPanel.tsx')
    const iFor = RS.indexOf("t('one.dl.forAccountant')"), iUses = RS.indexOf('data-download-uses=')
    const after = RS.slice(iUses, iUses + 2500)
    t('the first row under "For your accountant" (straight after its heading), the files after it', iFor > 0 && iUses > iFor && iUses - iFor < 300 && /ordered\.map\(\(i, n\) => menuRow\(/.test(after))
    t('Xero · QuickBooks · Sage (where its file is offered) · FreeAgent (GB) · Other / not sure', /usesChoices[^\n]*'xero', 'quickbooks', \.\.\.\(offer\?\.sage \? \['sage'( as const)?\] : \[\]\), \.\.\.\(truck\.country === 'GB' \? \['freeagent'( as const)?\] : \[\]\), 'other'/.test(RS))
    t('saved by set_accountant_software at once (the files reorder), put back if the save fails', /setAccountantUses\(v\)[\s\S]{0,200}api\('set_accountant_software', \{ software: v \}\)/.test(RS) && /saveFailed/.test(RS))
    t('works without the Xero/Intuit keys: nothing about the row depends on a connection', !/data-download-uses[\s\S]{0,400}(connected|xeroReady|keys)/.test(RS))
    t('the Accounting panel no longer has it (no select, no set_accountant_software, no uses props)', !/set_accountant_software/.test(AP) && !/onAccountantUses|sageOffered/.test(AP) && !/panel\.uses['"]\)/.test(AP))
  }

  head('3 · THE APPS\' SALES SUMMARY PDF')
  {
    // a stand-in JPEG body: the writer embeds the bytes as they are (/DCTDecode); it never decodes them
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 60 }, (_, i) => i), 0xff, 0xd9])
    const pdf = M.pdfFromJpegs([{ jpeg, width: 1240, height: 1754 }, { jpeg, width: 1240, height: 1754 }], { title: 'Sales summary — Café' })
    const s = Buffer.from(pdf).toString('latin1')
    t('starts %PDF-1.4, ends %%EOF', s.startsWith('%PDF-1.4') && /%%EOF\s*$/.test(s))
    t('two pages (/Count 2), each an A4 MediaBox, each image /DCTDecode at 1240 × 1754', /\/Count 2\b/.test(s) && (s.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g) || []).length === 2 && (s.match(/\/Filter \/DCTDecode/g) || []).length === 2 && (s.match(/\/Width 1240 \/Height 1754/g) || []).length === 2)
    const xrefAt = Number(/startxref\s+(\d+)/.exec(s)[1])
    t('startxref points at the xref table', s.slice(xrefAt, xrefAt + 4) === 'xref')
    const rows = s.slice(xrefAt).split('\n').filter(l => /^\d{10} \d{5} n/.test(l)).map(l => Number(l.slice(0, 10)))
    t('every xref offset points at its "n 0 obj"', rows.length > 0 && rows.every((off, i) => s.slice(off).startsWith(`${i + 1} 0 obj`)), rows)
    t('the title is UTF-16BE (any language): /Title <FEFF…>', s.includes(`/Title <${M.pdfText('Sales summary — Café').replace(/^<|>$/g, '')}>`) || /\/Title <FEFF[0-9A-F]+>/.test(s))
    t('the image bytes are inside, unchanged', s.includes(Buffer.from(jpeg).toString('latin1')))

    const b64 = Buffer.from(pdf).toString('base64')
    t('summaryPdfBytes takes a PDF', !!M.summaryPdfBytes(b64) && M.summaryPdfBytes(b64).length === pdf.length)
    t('…and refuses: not base64, not a PDF, too small, too big, not a string', M.summaryPdfBytes('%%%') === null && M.summaryPdfBytes(Buffer.from('<html>' + 'x'.repeat(100)).toString('base64')) === null
      && M.summaryPdfBytes(Buffer.from('%PDF-1.4').toString('base64')) === null && M.summaryPdfBytes('A'.repeat(4 * 1024 * 1024 + 8)) === null && M.summaryPdfBytes(42) === null)
    t('summaryPdfName: letters, digits and dashes; a default', M.summaryPdfName('Sales-Summary 2026-12-21 to 27.pdf') === 'sales-summary-2026-12-21-to-27' && M.summaryPdfName('') === 'sales-summary' && M.summaryPdfName('../../x') === 'x')
    t('the bucket is report-pdfs; links last 15 minutes; files an hour; 3 MB', M.SUMMARY_PDF_BUCKET === 'report-pdfs' && M.SUMMARY_PDF_LINK_SECONDS === 900 && M.SUMMARY_PDF_KEEP_MS === 3600000 && M.SUMMARY_PDF_MAX_BYTES === 3 * 1024 * 1024)

    // the store, on a fake storage client (nothing leaves the machine)
    const now = Date.parse('2026-12-29T12:00:00Z')
    const files = { 'test-truck': [{ id: 'a', name: 'old.pdf', created_at: '2026-12-29T10:30:00Z' }, { id: 'b', name: 'fresh.pdf', created_at: '2026-12-29T11:30:00Z' }], other: [{ id: 'c', name: 'older.pdf', created_at: '2026-12-28T09:00:00Z' }] }
    const calls = []
    const db = { storage: { from: bucket => ({
      list: async (folder) => { calls.push(['list', bucket, folder]); return folder ? { data: files[folder] || [], error: null } : { data: Object.keys(files).map(n => ({ id: null, name: n })), error: null } },
      remove: async (paths) => { calls.push(['remove', bucket, paths]); return { error: null } },
      upload: async (p, body, o) => { calls.push(['upload', bucket, p, body.length, o]); return { error: null } },
      createSignedUrl: async (p, secs) => { calls.push(['sign', bucket, p, secs]); return { data: { signedUrl: `https://storage.example.test/${p}?token=x` }, error: null } },
    }) } }
    const url = await M.storeSummaryPdf(db, 'test-truck', Buffer.from(pdf), 'sales-summary-2026-12-29', now)
    const up = calls.find(c => c[0] === 'upload'), sign = calls.find(c => c[0] === 'sign'), rm = calls.find(c => c[0] === 'remove')
    t('store: the truck\'s hour-old file is removed first, the fresh one kept', rm && J(rm[2]) === J(['test-truck/old.pdf']))
    t('store: uploaded to report-pdfs/<truck>/<name>-<stamp>.pdf as application/pdf, never overwriting', up && up[1] === 'report-pdfs' && /^test-truck\/sales-summary-2026-12-29-[a-z0-9]+\.pdf$/.test(up[2]) && up[4] && up[4].contentType === 'application/pdf' && up[4].upsert === false, up)
    t('store: answers a 15-minute signed link', sign && sign[3] === 900 && url.startsWith('https://storage.example.test/test-truck/'))
    calls.length = 0
    const sw = await M.sweepSummaryPdfs(db, now)
    t('sweep: every folder\'s hour-old files (the daily retention cron)', sw.failures.length === 0 && sw.removed === 2 && calls.filter(c => c[0] === 'remove').flatMap(c => c[2]).sort().join() === ['other/older.pdf', 'test-truck/old.pdf'].join(), { sw, calls })

    const R = read('app/api/manage/route.ts')
    const known = R.indexOf("'summary_pdf_link'"), staff = R.indexOf("'summary_pdf_link'", known + 1), demo = R.indexOf("'summary_pdf_link'", staff + 1)
    t('the Manage action summary_pdf_link: known, refused to staff, refused to demos', known > 0 && staff > known && demo > staff)
    const h = R.slice(R.indexOf("if (action === 'summary_pdf_link')"), R.indexOf("if (action === 'summary_pdf_link')") + 900)
    t('…takes the body through summaryPdfBytes (a bad file is refused 400) and answers { ok, url } from storeSummaryPdf', /summaryPdfBytes\(/.test(h) && /400/.test(h) && /storeSummaryPdf\(/.test(h) && /url/.test(h))
    t('the daily order-retention cron sweeps the bucket', /sweepSummaryPdfs\(supabase\)/.test(read('app/api/cron/order-retention/route.ts')))
    const RS = read('components/manage/reports/ReportsSales.tsx')
    t('in the apps (isNativeApp) "Sales summary (PDF)" makes the PDF and hands it on; in a browser the printable page as before', /if \(isNativeApp\(\)\)[\s\S]{0,600}salesSummaryPdf\(words\)[\s\S]{0,600}deliverPdf\(/.test(RS) && /summaryHtml\(words\)/.test(RS))
    const D = read('lib/reports/summary-pdf-deliver.ts')
    t('delivery: the share sheet when the phone can share a file; otherwise (or if sharing fails) the server link, opened in the phone\'s browser', /canShare\?\.\(\{ files: \[file\] \}\) === true/.test(D) && /AbortError/.test(D) && /summary_pdf_link/.test(D) && /window\.location\.href = url/.test(D))
  }

  head('4 · THE MIGRATIONS')
  {
    const m98 = read('supabase/migrations/20261198_tax_words_1.sql').replace(/, /g, ',')
    t('20261198: KE GH RW ET PH TH VN → VAT, MY → SST, only rows still saying exactly \'Tax\'', /\('KE','VAT'\),\('GH','VAT'\),\('RW','VAT'\),\('ET','VAT'\),\('PH','VAT'\),\('TH','VAT'\),\('VN','VAT'\),\('MY','SST'\)/.test(m98) && /c\.tax_label = 'Tax'/.test(m98))
    t('…and its self-check names the eight', /country_code in \('KE','GH','RW','ET','PH','TH','VN','MY'\) and tax_label = 'Tax'/.test(m98.replace(/\s+/g, ' ')))
    const m00 = read('supabase/migrations/20261200_reports_one_2.sql')
    t('20261200: report-pdfs, private, 3 MB, PDFs only; no policy', /'report-pdfs','report-pdfs',false,3145728,array\['application\/pdf'\]/.test(m00.replace(/\s+/g, '')) && !/create policy/i.test(m00))
  }

  head('5 · THE WORDS')
  {
    const bases = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f))
    const SKIP = new Set(['fil-PH.json', 'hi-IN.json', 'ta-LK.json', 'ur-PK.json', 'vi-VN.json'])
    const get = (o, k) => k.split('.').reduce((x, p) => (x && typeof x === 'object' ? x[p] : undefined), o)
    const KEYS = ['manageReports.one.chips.today', 'manageReports.one.chips.yesterday', 'manageReports.one.none.today', 'manageReports.one.none.yesterday', 'manageReports.one.dl.uses']
    const GB = JSON.parse(read('messages/en-GB.json'))
    t('en-GB: Today · Yesterday · "No sales yet today" · "No sales yesterday" · "Your accountant uses:"', J(KEYS.map(k => get(GB, k))) === J(['Today', 'Yesterday', 'No sales yet today', 'No sales yesterday', 'Your accountant uses:']))
    const missing = [], english = [], leftover = []
    let used = 0
    for (const f of bases) {
      const m = JSON.parse(read(`messages/${f}`))
      const isBase = KEYS.some(k => get(m, k) !== undefined) || f === 'en-GB.json'
      if (SKIP.has(f) || !get(m, 'manageReports.one')) continue
      if (!isBase && f !== 'en-GB.json') { /* a regional override file */ }
      if (get(m, 'manageReports.panel.uses') !== undefined || get(m, 'manageReports.panel.usesHelp') !== undefined) leftover.push(f)
      if (!get(m, 'manageReports.one.chips')) continue
      used++
      for (const k of KEYS) { const v = get(m, k); if (typeof v !== 'string' || !v.trim()) missing.push(`${f}:${k}`); else if (!/^en-/.test(f) && v === get(GB, k)) english.push(`${f}:${k}`) }
    }
    t(`every used language base has the five new keys (${used} bases)`, used >= 54 && missing.length === 0, missing.slice(0, 10))
    t('none of them left in English', english.length === 0, english.slice(0, 10))
    t('panel.uses and panel.usesHelp removed everywhere', leftover.length === 0, leftover)
    const US = JSON.parse(read('messages/en-US.json')), MX = JSON.parse(read('messages/es-MX.json'))
    t('en-US: "3 days open · 3 days closed" (one.byDay.trading)', get(US, 'manageReports.one.byDay.trading') === '{n, plural, one {# day open} other {# days open}}')
    t('es-MX: "Tu contador usa:"', get(MX, 'manageReports.one.dl.uses') === 'Tu contador usa:')
  }

  head('6 · THE CHECKS')
  {
    const H = JSON.parse(read('scripts/harnesses.json'))
    const listed = new Set([...H.harnesses, ...Object.values(H.excluded).flatMap(g => g.files || [])])
    const RETIRED = ['reports-sales-1-screens.cjs', 'reports-layout-1-screens.cjs', 'reports-layout-1-live.cjs', 'accounting-1-screens.cjs', 'costs-accounts-1-screens.cjs']
    t('the five superseded screens checks are in scripts/archive/ and nowhere in harnesses.json', RETIRED.every(f => fs.existsSync(path.join(REPO, 'scripts/archive', f)) && !fs.existsSync(path.join(REPO, 'scripts', f)) && !listed.has(f)))
    t('reports-one-2-pdf.cjs (needs a browser) and reports-one-2.cjs (the sweep) are listed', H.excluded.needs_a_browser.files.includes('reports-one-2-pdf.cjs') && H.harnesses.includes('reports-one-2.cjs'))
    const RH = read('scripts/run-harnesses.cjs')
    t('run-harnesses: demo-emails-dedupe-2 and app-token-gap exempt by exact LINE hash, nothing wider', /'demo-emails-dedupe-2\.cjs': \['[0-9a-f]{64}', '[0-9a-f]{64}', '[0-9a-f]{64}'\]/.test(RH) && /'app-token-gap\.cjs': \['[0-9a-f]{64}'\]/.test(RH))
    const S1 = read('scripts/reports-one-1-screens.cjs')
    t('reports-one-1-screens covers what the retired ones checked (Forecasts link, Settings tabs, Dev preview, Cost to make)', /section=forecasts/.test(S1) && /data-settings-tab/.test(S1) && /data-dev-preview/.test(S1) && /data-cost-to-make/.test(S1))
    const helpers = ['_lp1d-smoke.cjs', '_lp1d2-shell.cjs', '_lp1d2-reports.cjs', '_lp2-extra.cjs', 'money-sweep-parity.cjs']
    const named = helpers.filter(f => /export \{[^}]*\bReportsTab\b|h\(M\.ReportsTab|'ReportsTab'/.test(read(`scripts/${f}`)))
    t('no helper bundles or stubs ReportsTab any more', named.length === 0, named)
    const KIT = read('scripts/_render-kit.cjs')
    t('the render kit keeps i18n-dev-reload\'s disk reading OFF (messages with arguments format; the frozen catalogue applies)', /i18n-dev-files/.test(KIT) && /devFileReading = \(\) => false/.test(KIT))
  }

  console.log(`\n${fail ? '✗' : '✓'} reports-one-2: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
