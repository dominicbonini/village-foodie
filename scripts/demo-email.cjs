#!/usr/bin/env node
// scripts/demo-email.cjs — demo-email (23 December 2026, docs/demo-email-report.md). Offline checks of the workstream: the signup carry's
// price rule (open item 121), the CFA francs (124), the page country (118), the blank-prices line (120), the pop-up's optional email and
// ready screen, save-email's source and counts, the sign-up pre-fill, the day-11 reminder (on an in-memory database: due, held, once, not
// with the founder email, never claimed / outreach / no email / no menu), the location strip's inline script (in a fake page) and its proxy
// cookie, and the approved English. Nothing here reaches the network or the database; the real runs are scripts/_demo-email-live.cjs.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-email' })
const { makeFakePg } = require('./_fake-pg.cjs')
const SEEDS = require('./_country-settings-gb.cjs')
const REPO = kit.REPO
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const snake = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), v]))

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
globalThis.fetch = async () => { throw new Error('no network in this harness') }

;(async () => {
  const en = JSON.parse(read('messages/en-GB.json'))

  head('1 · the approved English (messages/en-GB.json)')
  const up = en.landingNew.upload
  t('pop-up: label, (optional), hint, building, small print', up.emailAsk === 'Where should we send your demo link?' && up.emailOptional === '(optional)' && up.emailHint === 'Come back to your demo anytime.'
    && up.building === 'Building your demo…' && up.emailFinePrint === 'We’ll email your demo link and remind you before it’s deleted.')
  t('ready screen: heading, plural count, line, button, no signup', up.readyTitle === 'Your demo is ready' && up.readyItems === '{count, plural, one {# item added} other {# items added}}'
    && up.readySee === 'See your ordering page and kitchen screen.' && up.openDemo === 'Open my demo →' && up.noSignup === 'No signup needed')
  t('blank prices line (open item 120)', en.demoWalk.pricesBlank === 'We couldn’t tell your menu’s currency, so prices are blank in this demo.')
  const r = en.demoExpiryReminder
  t('day-11 reminder: subject, heading, body, button, no card, small link, sign-off — and no offer', r.subject === 'Your HatchGrab demo will be deleted on {date}' && r.heading === 'Your demo will be deleted on {date}'
    && r.body === 'Your menu is already set up in your demo. Start free to keep it and start taking orders.' && r.button === 'Start free, keep my menu' && r.noCard === 'No card needed.'
    && r.openDemo === 'Or open your demo' && r.signoffName === 'Dominic' && r.signoffTeam === 'HatchGrab' && !/%|discount|off\b|free month/i.test(JSON.stringify(r).replace('Start free', '')))
  t('location strip: question, link, Close', en.locationBanner.question === 'In {country}?' && en.locationBanner.link === 'See local prices →' && en.locationBanner.close === 'Close')
  const other = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f) && f !== 'en-GB.json' && f !== 'en-US.json')
  // ⚠️ RE-PINNED (release-batch-2, 23 Dec 2026 — the translator's run, docs/release-batch-2-report.md). Was: "no other language
  // hand-edited (the translator's run adds them)" — every other messages file without these keys. Now: the 54 language bases an
  // enabled country uses carry all of them; the 5 unused bases (fil-PH, hi-IN, ur-PK, ta-LK, vi-VN) none (standing rule); a regional
  // or English file carries only release-batch-2's overrides (es-MX/CL/PE/AR/PY/UY, pt-AO, de-CH) or nothing.
  const UNUSED = ['fil-PH', 'hi-IN', 'ur-PK', 'ta-LK', 'vi-VN']
  const BASES = JSON.parse(read('lib/i18n/locales.ts').match(/export const LANGUAGE_BASES[^=]*=\s*(\[[^\]]*\])/)[1].replace(/'/g, '"'))
  const UP = ['emailAsk', 'emailOptional', 'emailHint', 'building', 'emailFinePrint', 'readyTitle', 'readyItems', 'readySee', 'openDemo', 'noSignup']
  const OVERRIDES = new Set(['es-MX', 'es-CL', 'es-PE', 'es-AR', 'es-PY', 'es-UY', 'pt-AO', 'de-CH'])
  const bad = other.filter(f => {
    const l = f.slice(0, -5), m = JSON.parse(read('messages/' + f)), has = !!(m.demoExpiryReminder || m.locationBanner || m.landingNew?.upload?.emailAsk || m.demoWalk?.pricesBlank)
    if (UNUSED.includes(l)) return has
    if (BASES.includes(l)) return !(UP.every(k => m.landingNew?.upload?.[k]) && m.demoWalk?.pricesBlank && Object.keys(r).every(k => m.demoExpiryReminder?.[k])
      && ['question', 'link', 'close'].every(k => m.locationBanner?.[k]) && m.locationBanner.question.includes('{country}') && m.locationBanner.question !== en.locationBanner.question)
    return has && !OVERRIDES.has(l)
  })
  t('the translator\'s run (release-batch-2): every used language base carries the words, the 5 unused bases none, regional files only their overrides', bad.length === 0, bad)

  head('2 · the signup carry\'s prices — demo-email-fixes (open item 125): the demo\'s prices only into a truck in the demo\'s currency, else 0')
  const C = await kit.bundle('demo-email-carry-125', "export { carryPricesOf } from '@/lib/demo-menu-carry'")
  const ex = (code, action) => ({ items: [{ name: 'A', price: 2200, modifierGroups: [{ options: [{ name: 'x', price: 300 }] }] }, { name: 'B', price: 3400 }], menu_currency: { check: { resolved: { code } }, plan: { action } } })
  const p = (o) => o.extraction.items.map(i => i.price).join(',') + '|' + (o.extraction.items[0].modifierGroups?.[0].options[0].price ?? '')
  const zero = o => p(o) === '0,0|0' && o.extraction.items.every(i => i.price_missing === true)
  t('a moved NC demo (XPF) into an XPF truck → the demo\'s prices, as printed (2200, 3400, +300)', (o => o.rule === 'demo_prices' && p(o) === '2200,3400|300')(C.carryPricesOf(ex('XPF', 'move'), 'XPF', 'XPF')))
  t('the same moved NC demo into a EUR truck → every price and up-charge 0 (was 2200 under item 121)', (o => o.rule === 'other_currency' && zero(o))(C.carryPricesOf(ex('XPF', 'move'), 'XPF', 'EUR')))
  t('a kept GB demo into a EUR truck → 0; into a GBP truck → its prices', (o => o.rule === 'other_currency' && zero(o))(C.carryPricesOf(ex('GBP', 'keep'), 'GBP', 'EUR'))
    && (o => o.rule === 'demo_prices' && p(o) === '2200,3400|300')(C.carryPricesOf(ex('GBP', 'keep'), 'gbp', 'GBP')))
  t('an unpriced demo into a truck in its own currency → 0 (what the demo showed), flagged unpriced', (o => o.rule === 'demo_unpriced' && zero(o))(C.carryPricesOf(ex(null, 'unprice'), 'GBP', 'GBP')))
  t('the menu\'s detected currency no longer decides: menu XOF on a XOF truck, demo truck in EUR → 0', zero(C.carryPricesOf(ex('XOF', 'keep'), 'EUR', 'XOF')))
  t('a demo built before demo-currency (no check) → its prices in the same currency, 0 in another; no currency known → 0',
    C.carryPricesOf({ items: [{ name: 'A', price: 9 }] }, 'GBP', 'GBP').extraction.items[0].price === 9 && C.carryPricesOf({ items: [{ name: 'A', price: 9 }] }, 'GBP', 'EUR').extraction.items[0].price === 0
    && C.carryPricesOf({ items: [{ name: 'A', price: 9 }] }, null, 'GBP').extraction.items[0].price === 0)
  t('the input is never changed', (() => { const e = ex('XPF', 'move'); C.carryPricesOf(e, 'XPF', 'EUR'); return e.items[0].price === 2200 })())
  const carry = read('lib/demo-menu-carry.ts'), setup = read('app/api/setup/route.ts')
  t('the server-side carry and /api/setup GET (?import=demo) both apply it with the DEMO truck\'s currency and the new truck\'s',
    /carryPricesOf\(session\.extraction, await demoTruckCurrency\(supabase, demoTruckId\), \(target as \{ currency\?: string \| null \}\)\.currency\)/.test(carry) && /select\('id, setup_step, currency'\)/.test(carry)
    && /carryPricesOf\(session\.extraction, await demoTruckCurrency\(supabase, String\(session\.truck_id\)\), \(targetRow/.test(setup)
    && /from\('trucks'\)\.select\('currency'\)\.eq\('id', demoTruckId\)/.test(carry))

  head('3 · "FCFA" / "F CFA" are XOF or XAF only (open item 124)')
  const L = await kit.bundle('demo-email-cur', "export * from '@/lib/menu-currency'")
  t('FCFA, F CFA, CFA, francs CFA → [XOF, XAF]; F → the three; FCFP → XPF', ['FCFA', 'F CFA', 'CFA', 'francs CFA'].every(x => JSON.stringify(L.classifyPrinted(x).family) === '["XOF","XAF"]')
    && L.classifyPrinted('F').family.length === 3 && L.classifyPrinted('FCFP').explicit === 'XPF')

  const mx = read('lib/menu-extract.ts')
  t('demo-email-fixes (130): the reader\'s prompt lists "FCFA" / "F CFA" / "CFA" as XOF or XAF only — never among the francs that can be the CFP',
    mx.includes('A bare franc — "F", "Fr", "francs" — can be the CFP, West African or Central') && mx.includes('"FCFA", "F CFA" and "CFA" are the West or Central\n    African franc only (XOF or XAF), never the CFP franc')
    && !/A bare franc — [^\n]*FCFA/.test(mx) && require('./_named-demo-currency.cjs').undoMenuPrompt(mx) !== null)

  head('4 · the page\'s country goes with the build (open item 118)')
  const popup = read('components/public/landing/UploadPopup.tsx'), oldPopup = read('components/landing/DemoModalBody.tsx'), route = read('app/api/demo/route.ts'), vc = read('lib/visitor-country.ts')
  t('both pop-ups send pageCountry from the address (countryPageOf)', [popup, oldPopup].every(s => /countryPageOf\(window\.location\.pathname\)\?\.code/.test(s) && /fd\.append\('pageCountry', pageCountry\)/.test(s)))
  t('/api/demo reads it (two letters) and passes it first; the menu currency still decides after', /pageCountry = typeof pc === 'string' && \/\^\[A-Za-z\]\{2\}\$\/\.test/.test(route) && /visitorCountryCodeOf\(req, \{ pageCountry, timezone: deviceZone \}\)/.test(route) /* country-detection-fixes (item 135): + the device zone */ && /followMenuCurrency: true/.test(route))
  t('visitorCountryCodeOf: the page country in the first slot only when switched on, else ?country → cookie → IP → GB', /query: page && enabled\.includes\(page\) \? page : req\.nextUrl\.searchParams\.get\('country'\)/.test(vc))

  head('5 · the blank-prices line (open item 120)')
  const wr = read('app/api/demo/walkthrough/route.ts'), order = read('app/(app)/trucks/[slug]/order/page.tsx')
  t('?info=1 says pricesBlank from the stored plan (unprice, any reason) — the menu itself is not read', /currency_action:extraction->menu_currency->plan->>action/.test(wr) && /pricesBlank: row\?\.currency_action === 'unprice'/.test(wr))
  t('the order page shows the one line only then, not sticky', /\{isDemo && demoPricesBlank && \(\s*<p className="px-4 py-2[^"]*" data-demo-prices-blank>\{tWalkBanner\('pricesBlank'\)\}<\/p>/.test(order) && !/sticky[^\n]*data-demo-prices-blank/.test(order))

  head('6 · the pop-up: optional email while building, the ready screen')
  t('the field sits under the progress (after the slow message), the footer reads "Building your demo…" (disabled) over the small print', /\{emailField\}\s*<\/div>\s*\)\}\s*\{phase === 'ready'/.test(popup) && /data-upload-building="">\{tUp\('building'\)\}/.test(popup) && /disabled data-upload-building/.test(popup) && /tUp\('emailFinePrint'\)\} <a href=\{privacyHref\}/.test(popup))
  t('the email never gates the build (the build button is still only "has a menu")', /const canSubmit = hasMenu/.test(popup))
  t('a valid email typed by the time the build returns → saved (source building), then the demo opens as before', /if \(typed && isDemoEmail\(typed\) && typeof data\.slug === 'string'\) \{\s*await saveDemoEmailFor\(data\.slug, typed, 'building'\)\s*window\.location\.assign\(data\.redirectTo\)/.test(popup))
  t('none → the ready screen with the REAL count (itemsImported), plural rules', /items: Number\(data\.itemsImported \?\? 0\)/.test(popup) && /tUp\('readyItems', \{ count: built\.items \}\)/.test(popup))
  t('"Open my demo →": invalid shows the error and waits; valid saves first (ready_screen); empty just opens', /if \(typed && !isDemoEmail\(typed\)\) \{ setEmailBad\(true\); return \}/.test(popup) && /if \(typed\) await saveDemoEmailFor\(built\.slug, typed, 'ready_screen'\)/.test(popup))
  t('a failed save never stops the demo opening (logged)', /if \(!res\.ok\) console\.warn\('\[upload-popup\] demo email not saved:'/.test(popup) && /catch \(err\) \{\s*console\.warn\('\[upload-popup\] demo email not saved:'/.test(popup))
  t('demo-email-fixes (129): no × on the ready screen (as while building), and Escape / a click outside do nothing there either',
    /\{phase !== 'working' && phase !== 'ready' && \(\s*<button type="button" className=\{s\.close\}/.test(popup) && /if \(phase === 'working'\) return[^\n]*\n\s*if \(phase === 'ready'\) return/.test(popup)
    && (popup.match(/className=\{s\.close\}/g) || []).length === 1)
  t('the slow message, the sample offer and the "couldn\'t read that menu" screen are untouched', /\{slowPrompt && \(/.test(popup) && /sampleOffer && SAMPLE_TEMPLATE/.test(popup) && /phase === 'menu_failed' && \(/.test(popup))

  head('7 · saving: the existing path, counted by where it came from')
  const se = read('app/api/demo/save-email/route.ts'), ev = read('lib/demo-events.ts'), mig = read('supabase/migrations/20261181_demo_email.sql')
  t('save-email: EVERY save also records the visitor email and an event — building / ready_screen from the pop-up, email_given otherwise (demo-email-fixes, 126)',
    /source = body\.source === 'building' \|\| body\.source === 'ready_screen' \? body\.source : null/.test(se)
    && /\n  await recordDemoVisitorEmail\(supabase, truck\.id as string, email, false\)\n  await recordDemoEvent\(supabase, \{/.test(se)
    && /event: source === 'building' \? 'email_building' : source === 'ready_screen' \? 'email_ready_screen' : 'email_given'/.test(se) && !/if \(source\) \{/.test(se))
  {
    // The real route on an in-memory database; Brevo is a recorder (nothing leaves the harness).
    const S = await kit.bundle('demo-email-save', "export { POST } from '@/app/api/demo/save-email/route'\nexport { NextRequest } from 'next/server'\nexport { clearCountrySettingsCache } from '@/lib/country-settings'", {
      stubs: { '@/lib/auth/admin': 'export async function verifyAdmin() { return false }' },
    })
    const mails = []
    const realFetch = globalThis.fetch
    globalThis.fetch = async (url, init) => { if (String(url).includes('api.brevo.com')) { mails.push(JSON.parse(init.body)); return new Response('{}', { status: 201 }) } throw new Error('no network') }
    process.env.BREVO_API_KEY = 'harness-not-a-key'
    const run = async (body) => {
      const pg = makeFakePg({ country_settings: [snake(SEEDS.gbFromSeed())], trucks: [{ id: 'demo-t1', slug: 'demo-s1', country: 'GB', timezone: null }],
        demo_sessions: [{ truck_id: 'demo-t1', expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(), visitor_email: null, email_given_at: null }], demo_events: [] }, { keys: { demo_sessions: [['truck_id']] } })
      globalThis.__harnessDb = pg; S.clearCountrySettingsCache?.(); mails.length = 0
      const res = await kit.quietAsync(() => S.POST(new S.NextRequest('http://hatchgrab.localhost:3000/api/demo/save-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })))
      const row = pg.tables.demo_sessions.find(r => r.truck_id === 'demo-t1')
      return { status: res.status, row, days: Math.round((new Date(row.expires_at).getTime() - Date.now()) / 86_400_000), events: pg.tables.demo_events.map(e => e.event), mails: mails.length, rows: pg.tables.demo_sessions.length }
    }
    const g = await run({ slug: 'demo-s1', email: 'Kim@Example.com' })
    t('DemoGetStarted\'s "Just email me a link" / Save my menu (no source): 14 days kept, visitor email + email_given_at set (founder email due), email_given counted, one email',
      g.status === 200 && g.days === 14 && g.row.email === 'kim@example.com' && g.row.visitor_email === 'kim@example.com' && !!g.row.email_given_at && JSON.stringify(g.events) === '["email_given"]' && g.mails === 1 && g.rows === 1, JSON.stringify(g))
    const b = await run({ slug: 'demo-s1', email: 'kim@example.com', source: 'building' })
    const r2 = await run({ slug: 'demo-s1', email: 'kim@example.com', source: 'ready_screen' })
    t('the pop-up: the same, counted email_building / email_ready_screen', b.days === 14 && !!b.row.email_given_at && JSON.stringify(b.events) === '["email_building"]' && b.mails === 1
      && r2.days === 14 && JSON.stringify(r2.events) === '["email_ready_screen"]', JSON.stringify({ b, r2 }))
    globalThis.fetch = realFetch; delete process.env.BREVO_API_KEY
  }
  const wr2 = read('app/api/demo/walkthrough/route.ts')
  // ⚠️ RE-PINNED (demo-emails-dedupe-1, 27 Dec 2026 — docs/demo-emails-dedupe-1-report.md §3.1). Was: `if (!saved.ok) return refuse(500,
  // 'save_failed')` straight after saveDemoEmail. The once-per-(demo, address) claim now runs BEFORE the save, and a failed save gives it
  // back first; the save, the 14 days and the order are unchanged. The email counts themselves are scripts/demo-emails-dedupe-1.cjs's.
  t('"Email me the link" (end of the demo) also keeps it 14 days (saveDemoEmail), then the visitor email, email_given and its ONE link email, stating the new date',
    /const claim = process\.env\.BREVO_API_KEY \? await claimDemoLinkEmail\(supabase, truck\.id, email\) : null\s*const saved = await saveDemoEmail\(supabase, truck\.id, email\)\s*if \(!saved\.ok\) \{ if \(claim\) await releaseDemoLinkEmail\(supabase, truck\.id, claim\); return refuse\(500, 'save_failed'\) \}\s*const stored = await recordDemoVisitorEmail/.test(wr2)
    && /expiresAt: saved\.expiresAt \?\? /.test(wr2) && !/api\/demo\/save-email/.test(wr2))
  // ⚠️ RE-PINNED (demo-emails-dedupe-2, 28 Dec 2026 — docs/demo-emails-dedupe-2-report.md). Was: demoSaveEmail and demoFollowup equal to
  // `git show HEAD` (this task changed no email words). dedupe-2 changed them on purpose: the save email is gone (only its "saved, not
  // sent" sentence stays) and the founder email's "Reply stop" line became a "Stop these emails" link. The words themselves are
  // scripts/demo-emails-dedupe-2.cjs's.
  t('the save emails as dedupe-2 left them (demoSaveEmail = notSent only; demoFollowup with stopLink, no "Reply stop")', Object.keys(en.demoSaveEmail).join() === 'notSent'
    && en.demoFollowup.stopLink === 'Stop these emails' && !('stop' in en.demoFollowup))
  t('the three new events in DEMO_EVENTS and the migration\'s CHECK, with expiry_reminder_sent_at', ['email_building', 'email_ready_screen', 'expiry_reminder_sent'].every(e => ev.includes(`'${e}'`) && mig.includes(`'${e}'`)) && /add column if not exists expiry_reminder_sent_at timestamptz/.test(mig))
  t('Admin › Demos counts them', ['email_building', 'email_ready_screen', 'expiry_reminder_sent'].every(e => read('components/admin/DemosTab.tsx').includes(`['${e}'`)))

  head('8 · the sign-up email pre-fill')
  const dgs = read('components/DemoGetStarted.tsx'), bb = read('lib/demo-board-build.ts')
  t('opening the sign-up with an empty email fills it from the demo\'s remembered address (editable — just the state)', /if \(v && !open && !email\.trim\(\)\) \{\s*const known = prefillEmail \|\| \(slug \? demoEmailFor\(slug\) : ''\)\s*if \(known\) setEmail\(known\)/.test(dgs))
  t('remembered in the tab and the browser; never read back from the server (the slug is public)', /localStorage\.setItem\(emailKey\(slug\), email\.trim\(\)\)/.test(bb) && /sessionStorage\.getItem\(emailKey\(slug\)\) \|\| localStorage\.getItem\(emailKey\(slug\)\)/.test(bb) && /rememberDemoEmail\(slug, email\)/.test(popup))

  head('9 · the day-11 reminder (in-memory database)')
  const R = await kit.bundle('demo-email-reminder', "export * from '@/lib/demo-expiry-reminder'\nexport { clearCountrySettingsCache } from '@/lib/country-settings'", {
    stubs: { '@/lib/auth/admin': 'export async function verifyAdmin() { return false }' },
  })
  const NOW = new Date('2026-12-24T12:00:00Z')   // 12:00 in London
  const inH = h => new Date(NOW.getTime() + h * 3_600_000).toISOString()
  const mk = (id, over = {}) => ({ truck_id: id, visitor_email: `${id}@example.com`, discovery_truck_id: null, claimed_by_operator_id: null, expiry_reminder_sent_at: null, followup_sent_at: null, expires_at: inH(48), ...over })
  const ids = ['demo-due', 'demo-far', 'demo-gone', 'demo-claimed', 'demo-outreach', 'demo-noemail', 'demo-sent', 'demo-nomenu', 'demo-night', 'demo-founder', 'demo-edge']
  const seed = () => { const pg = makeFakePg({
    country_settings: [snake(SEEDS.gbFromSeed())],
    demo_sessions: [mk('demo-due'), mk('demo-far', { expires_at: inH(73) }), mk('demo-gone', { expires_at: inH(-1) }), mk('demo-claimed', { claimed_by_operator_id: 'op' }), mk('demo-outreach', { discovery_truck_id: 'dt' }),
      mk('demo-noemail', { visitor_email: null }), mk('demo-sent', { expiry_reminder_sent_at: inH(-5) }), mk('demo-nomenu'), mk('demo-night'), mk('demo-founder'), mk('demo-edge', { expires_at: inH(72) })],
    trucks: ids.map(id => ({ id, slug: id + '-slug', country: 'GB', timezone: id === 'demo-night' ? 'Pacific/Auckland' : null })),
    menu_items_db: ids.filter(id => id !== 'demo-nomenu').map((id, i) => ({ id: 'i' + i, truck_id: id, is_active: true })),
    demo_events: [],
  }); globalThis.__harnessDb = pg; R.clearCountrySettingsCache?.(); return pg }
  const out = []
  const rec = async m => { out.push(m); return 'sent' }
  let pg = seed()
  const run1 = await kit.quietAsync(() => R.sendDueExpiryReminders(pg, NOW, rec, { base: 'https://www.hatchgrab.com', skipIds: new Set(['demo-founder']) }))
  const to = out.map(m => m.to).sort()
  t('sends to an unclaimed landing demo with an email and a menu, expiring within 72 h (and at exactly 72 h)', JSON.stringify(to) === JSON.stringify(['demo-due@example.com', 'demo-edge@example.com']), JSON.stringify({ to, run1 }))
  t('…never: beyond 72 h, already expired, claimed, outreach, no email, already sent, no menu', !to.some(x => /far|gone|claimed|outreach|noemail|sent|nomenu/.test(x)))
  t('quiet hours on the demo\'s clock (Auckland at 01:00 → held, not marked) and not in the founder email\'s sweep (held)', run1.held === 2 && pg.tables.demo_sessions.find(x => x.truck_id === 'demo-night').expiry_reminder_sent_at === null
    && pg.tables.demo_sessions.find(x => x.truck_id === 'demo-founder').expiry_reminder_sent_at === null, JSON.stringify(run1))
  t('marked before sending (expiry_reminder_sent_at) and counted (expiry_reminder_sent, landing)', pg.tables.demo_sessions.filter(x => ['demo-due', 'demo-edge'].includes(x.truck_id)).every(x => x.expiry_reminder_sent_at === NOW.toISOString())
    && pg.tables.demo_events.filter(e => e.event === 'expiry_reminder_sent' && e.source === 'landing').length === 2)
  const m0 = out.find(m => m.to === 'demo-due@example.com')
  t('the button opens the sign-up (/try/<slug>?start=1); the small link is the plain demo; no dashboard token', m0.html.includes('https://www.hatchgrab.com/try/demo-due-slug?start=1') && m0.html.includes('href="https://www.hatchgrab.com/try/demo-due-slug"') && !/dashboard|token/i.test(m0.html))
  out.length = 0
  const run2 = await kit.quietAsync(() => R.sendDueExpiryReminders(pg, new Date(NOW.getTime() + 3_600_000), rec, { base: 'https://www.hatchgrab.com' }))
  t('the next hour: once only — the founder-email demo goes now, the 73 h one has come within 72 h; nothing twice', JSON.stringify(out.map(m => m.to).sort()) === JSON.stringify(['demo-far@example.com', 'demo-founder@example.com']), JSON.stringify({ run2, to: out.map(m => m.to) }))
  out.length = 0; pg = seed()
  const refused = await kit.quietAsync(() => R.sendDueExpiryReminders(pg, NOW, async () => 'refused', { base: 'x', only: ['demo-due'] }))
  t('`only` limits a check to the demos named; a send Brevo refuses is un-marked for the next hour', refused.due === 1 && refused.failed === 1 && pg.tables.demo_sessions.find(x => x.truck_id === 'demo-due').expiry_reminder_sent_at === null)
  pg = seed()
  await kit.quietAsync(() => R.sendDueExpiryReminders(pg, NOW, async () => 'unknown', { base: 'x', only: ['demo-due'] }))
  t('an unknown outcome stays marked (never a second copy)', pg.tables.demo_sessions.find(x => x.truck_id === 'demo-due').expiry_reminder_sent_at === NOW.toISOString())
  const w = { subject: 'S 25 December 2026', heading: 'H', body: 'B', button: 'Start free, keep my menu', noCard: 'No card needed.', openDemo: 'Or open your demo', signoffName: 'Dominic', signoffTeam: 'HatchGrab' }
  const html = R.renderReminder(w, { signup: 'https://x/try/s?start=1', demo: 'https://x/try/s' }, 'ar-AE').html
  t('Arabic, Hebrew, Urdu right to left (withEmailDirection); the sign-off is "Dominic" / "HatchGrab"', /dir="rtl"/.test(html) && /Dominic<br>HatchGrab/.test(html))
  const cron = read('app/api/cron/demo-cleanup/route.ts'), fu = read('lib/demo-followup.ts'), rem = read('lib/demo-expiry-reminder.ts')
  t('the existing hourly sweep runs it after the founder email, skipping that sweep\'s follow-ups; same sender', /sendDueExpiryReminders\(supabase, new Date\(\), apiKey \? brevoFollowupSender\(apiKey\) : null, \{/.test(cron) && /skipIds: new Set\(followups\?\.sentIds \?\? \[\]\)/.test(cron)
    && cron.indexOf('sendDueFollowups(') < cron.indexOf('sendDueExpiryReminders(') && /run\.sentIds\?\.push\(truckId\)/.test(fu) && /inSendWindow\(now, time\.timeZone\)/.test(rem))
  t('the date is the demo country\'s long date on the demo\'s clock (as save-email)', /formatLongDate\(localDateOfInstant\(row\.expires_at, time\.timeZone\), time\)/.test(rem))
  t('?start=1 opens the sign-up: the laptop top bar, and on a phone the order page (carried there)', /if \(q\.get\('start'\) === '1'\) setStartSignup\(true\)/.test(read('components/demo/DemoWalkthrough.tsx'))
    && /\/order\$\{startSignup \? '\?start=1' : ''\}/.test(read('components/demo/DemoWalkthrough.tsx')) && /autoOpen=\{demoStartSignup\}/.test(order) && /if \(!autoOpen \|\| autoOpened\.current\) return/.test(dgs))

  head('10 · the location strip')
  const LB = await kit.bundle('demo-email-locbar', "export { LOCATION_BANNER_SCRIPT } from '@/components/public/landing/LocationBanner'\nexport { switchCountryPath, COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'", {
    stubs: { '@/lib/i18n/catalog/locationBanner': 'export {}', './location-banner.module.css': 'export default {}' },
  })
  /** A fake page: the strip element, its three children, document.cookie and location — the script runs as the parser would run it. */
  const fakePage = ({ path: pth, cookie = '', here = 'GB' }) => {
    const attrs = { 'data-hg-locbar': '', 'data-here': here, 'data-c': 'GB:United Kingdom|FR:France|NC:New Caledonia|DE:Germany', 'data-s': '{"GB":"uk"}', 'data-q': 'In %%C%%?', 'data-l': 'See local prices →' }
    const el = () => ({ attrs: {}, textContent: '', listeners: {}, setAttribute(k, v) { this.attrs[k] = v }, getAttribute(k) { return this.attrs[k] ?? null }, addEventListener(e, f) { this.listeners[e] = f } })
    const text = el(), link = el(), close = el()
    const bar = { attrs, hasAttribute: k => k in attrs, getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v }, removeAttribute: k => { delete attrs[k] },
      querySelector: s => (s.includes('text') ? text : s.includes('link') ? link : close) }
    const doc = { cookie, currentScript: { previousElementSibling: bar } }
    // country-detection (23 December 2026): the script also reads navigator.userAgent (crawlers get no strip)
    const ctx = vm.createContext({ document: doc, location: { pathname: pth }, navigator: { userAgent: 'harness' } })
    vm.runInContext(LB.LOCATION_BANNER_SCRIPT, ctx)
    return { shown: 'data-show' in attrs, text: text.textContent, href: link.attrs.href, linkText: link.textContent, close, doc, attrs }
  }
  t('UK page, IP France → "In France?" → /fr', (r => r.shown && r.text === 'In France?' && r.href === '/fr' && r.linkText === 'See local prices →')(fakePage({ path: '/uk', cookie: 'hg_ipc=FR' })))
  t('/uk/features → /nc/features (the country menu\'s rule, switchCountryPath)', (r => r.href === '/nc/features' && r.href === LB.switchCountryPath('/uk/features', 'NC'))(fakePage({ path: '/uk/features', cookie: 'a=1; hg_ipc=NC' })))
  t('/fr/guides/food-truck-pre-orders from Germany → /de/guides/food-truck-pre-orders', fakePage({ path: '/fr/guides/food-truck-pre-orders', here: 'FR', cookie: 'hg_ipc=DE' }).href === '/de/guides/food-truck-pre-orders')
  t('hidden: own country, no IP cookie, a country not switched on, a chosen country (hg_country), closed before, not a country address',
    ['hg_ipc=GB', '', 'hg_ipc=XX', 'hg_ipc=FR; hg_country=GB', 'hg_ipc=FR; hg_locbar=closed'].every(c => !fakePage({ path: '/uk', cookie: c }).shown) && !fakePage({ path: '/landing', cookie: 'hg_ipc=FR' }).shown)
  // country-detection (23 December 2026, Dominic's brief): × now remembers it for 90 days (the time it was closed), not a year — re-pinned
  t('× hides it and remembers it for 90 days on this browser (country-detection; was a year)', (r => { r.close.listeners.click(); return !('data-show' in r.attrs) && /hg_locbar=\d{13}; path=\/; max-age=7776000/.test(r.doc.cookie) })(fakePage({ path: '/uk', cookie: 'hg_ipc=FR' })))
  const lbx = read('components/public/landing/LocationBanner.tsx'), css = read('components/public/landing/location-banner.module.css'), px = read('proxy.ts')
  t('hidden by default (display: none) — revealed only by [data-show]; not sticky; navy / orange / #C3CAD8; 44px ×', /\.bar \{ display: none;[^}]*background: #0F2440/.test(css) && /\.bar\[data-show\] \{ display: block; \}/.test(css) && !/sticky|fixed/.test(css.replace(/\/\*[\s\S]*?\*\//g, ''))
    && /#F26B1D/.test(css) && /#C3CAD8/.test(css) && /width: 44px; height: 44px/.test(css))
  t('the strip and its script are one slot before the header (fragment), on the landing and on every page of the new chrome', /nav: <><LocationBanner visitor=\{visitor\} locale=\{locale\} \/><LandingHeader/.test(read('components/public/landing/site-look-chrome.tsx'))
    && /createElement\(Fragment, null,\s*createElement\(LocationBanner, \{ visitor: ctx\.visitor, locale \}\),\s*createElement\(LandingHeader/.test(read('components/public/landing/landing-sections.ts')))
  t('country pages only (visitor.countryPage); React keeps what the script wrote (suppressHydrationWarning on the written elements)', /if \(!visitor\.countryPage\) return null/.test(lbx) && (lbx.replace(/^\s*\/\/.*$/gm, '').match(/suppressHydrationWarning/g) || []).length === 3)
  // country-detection (23 December 2026): hg_ipc is now a session cookie set only when the IP country differs from the page's — re-pinned
  t('proxy: hg_ipc from x-vercel-ip-country on country pages only, only when it differs from the page (session cookie; country-detection); no other header touched', /const page = countryPageOf\(pathname\)/.test(px) && /if \(ip !== page\.code\) \{ if \(had !== ip\) supabaseResponse\.cookies\.set\(IP_COUNTRY_COOKIE, ip, \{ path: '\/', sameSite: 'lax' \}\) \}/.test(px)
    && !/IP_COUNTRY[\s\S]{0,400}(Cache-Control|X-Robots)/.test(px.slice(px.indexOf('THE VISITOR\'S IP COUNTRY'))))
  t('the dev look pill is hidden while the strip shows', /html:has\(\[data-hg-locbar\]\[data-show\]\) \[data-site-look-toggle\] \{ display: none; \}/.test(read('components/public/landing/site-look.css')))

  console.log(`\n${fail ? '🔴' : '✅'} demo-email: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
