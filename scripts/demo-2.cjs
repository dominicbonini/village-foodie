#!/usr/bin/env node
// scripts/demo-2.cjs — demo-2 (30 October 2026, docs/demo-2-report.md): the new demo, proved on fixtures.
//   node scripts/demo-2.cjs      (≈ 20 s: a few bundles, an in-memory Supabase AND an in-memory Storage)
//
// WHAT IT PROVES, each against the REAL code (routes and libraries bundled from the repo):
//   1 · EMAIL FIRST — /api/demo refuses a build with no (or a bad) email BEFORE the rate limit and before anything is
//       built; with one it stores it (and the tips choice) on the session, emails the walkthrough link, and answers
//       with /try/<slug>. Outreach builds ask for no email.
//   2 · NO SEEDED ORDERS — the real provisionDemo, restartDemoService, and the walkthrough's T1 and T2 restarts all
//       leave the board EMPTY.
//   3 · THE VISITOR'S ORDER REACHES THE KITCHEN VIEW — and only theirs; Start cooking and Ready move it forward.
//   4 · THE TOKEN NEVER APPEARS in a URL, an email or an event.
//   5 · STORED MENU FILES ARE DELETED WITH THE DEMO — by the real cleanup route — while demo_events survive it.
//   6 · DEMO_EVENTS FOR EACH STEP.
//   7 · "START FREE" prefills the email and claims the demo; 8 · it falls back to Save my menu when signup is off.
// Only the AI menu reader, the logo copier and (for §1) the provisioner are stubbed. Nothing touches the database,
// storage or the network: `fetch` is a recorder.
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs'); const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-2' })
const { makeFakePg } = require('./_fake-pg.cjs')
const SEEDS = require('./_country-settings-gb.cjs')
const snake = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), v]))
const read = f => fs.readFileSync(path.join(kit.REPO, f), 'utf8')

let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) pass++; else { fail++; console.log(`  ✗ ${name}${detail ? `\n      ${String(detail).slice(0, 500)}` : ''}`) } }
const head = s => console.log(`\n── ${s}`)

const NOW = new Date('2026-10-30T12:00:00Z')
kit.setNow(NOW.toISOString())
const TOKEN = 'demo-TOKEN-secret-0000000000000000'

/** An in-memory Supabase Storage: upload / list / remove / createSignedUrl — what lib/demo-menu-files uses. */
function makeStorage() {
  const files = new Map()
  const from = bucket => ({
    async upload(p, body, o) { const k = `${bucket}/${p}`; if (files.has(k)) return { data: null, error: { message: 'exists' } }; files.set(k, { size: body.byteLength ?? body.length ?? 0, contentType: o?.contentType }); return { data: { path: p }, error: null } },
    async list(folder) { const pre = `${bucket}/${folder}/`; return { data: [...files.keys()].filter(k => k.startsWith(pre)).map(k => ({ name: k.slice(pre.length), metadata: { size: files.get(k).size }, created_at: NOW.toISOString() })), error: null } },
    async remove(paths) { const out = []; for (const p of paths) if (files.delete(`${bucket}/${p}`)) out.push({ name: p }); return { data: out, error: null } },
    async createSignedUrl(p, secs) { return files.has(`${bucket}/${p}`) ? { data: { signedUrl: `https://storage.test/${bucket}/${p}?expires=${secs}` }, error: null } : { data: null, error: { message: 'not found' } } },
  })
  return { files, from }
}
// demo-kitchen-2: `opts` passes the fake's unique keys (demo_sessions is unique on truck_id, which save-email's upsert needs).
const db = (seed, opts) => { const pg = makeFakePg(seed, opts); pg.storage = makeStorage(); globalThis.__harnessDb = pg; return pg }
const rows = (pg, tb) => pg.tables[tb] || []

// fetch is a recorder: Brevo answers 201, anything else is a failure (nothing may leave the harness).
const sent = []
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : null })
  return new Response('{}', { status: String(url).includes('api.brevo.com') ? 201 : 599 })
}
process.env.BREVO_API_KEY = 'harness-not-a-key'
process.env.CRON_SECRET = 'harness-cron'

const gb = () => [snake(SEEDS.gbFromSeed())]

;(async () => {
  // ── §1 · EMAIL FIRST ───────────────────────────────────────────────────────────────────────────────────────────
  const D = await kit.bundle('d2-demo', "export { POST } from '@/app/api/demo/route'\nexport { NextRequest } from 'next/server'\nexport { clearCountrySettingsCache } from '@/lib/country-settings'", {
    stubs: {
      '@/lib/provision-demo': `export class ProvisionDemoError extends Error { constructor(m, id) { super(m); this.truckId = id } }
        export async function provisionDemo(supabase, input) { return globalThis.__provision(supabase, input) }`,
      '@/lib/ratelimit': `export const demoRatelimit = { limit: async () => { globalThis.__rateCalls = (globalThis.__rateCalls || 0) + 1; return { success: true } } }`,
      '@/lib/visitor-country': `export async function visitorCountryCodeOf() { return 'GB' }`,
    },
  })
  let provisionCalls = 0
  globalThis.__provision = async (supabase, input) => {
    provisionCalls++
    const id = `demo-truck${provisionCalls}`, slug = `demo-slug${provisionCalls}`
    await supabase.from('trucks').insert({ id, slug, name: 'Demo Kitchen (abc123)', dashboard_token: TOKEN, country: 'GB', timezone: null })
    await supabase.from('demo_sessions').insert({ truck_id: id, expires_at: '2026-10-31T12:00:00.000Z', discovery_truck_id: null })
    return { truckId: id, slug, dashboardToken: TOKEN, vanId: null, event: null, seededOrders: 0, warnings: [], publicRef: null, logoStoragePath: null, logoNote: null,
      menu: input.template ? { kind: 'template', inserted: 4, template: 'Pizza' } : { kind: 'imported', inserted: 7, partial: false, shortfall: 0 } }
  }
  const demoReq = fields => {
    const fd = new FormData()
    for (const [k, v] of Object.entries(fields)) fd.append(k, v)
    return new D.NextRequest('http://hatchgrab.localhost:3000/api/demo', { method: 'POST', body: fd })
  }
  head('1 · email first — required on the landing demo, checked before the rate limit, stored, and the link emailed')
  {
    const pg = db({ country_settings: gb() }); D.clearCountrySettingsCache?.()
    globalThis.__rateCalls = 0; provisionCalls = 0
    const none = await kit.quietAsync(() => D.POST(demoReq({ template: 'pizza' })))
    const bad = await kit.quietAsync(() => D.POST(demoReq({ template: 'pizza', email: 'not-an-email' })))
    const noneBody = await none.json()
    t('no email → 400 email_not_valid, nothing built', none.status === 400 && noneBody.code === 'email_not_valid' && provisionCalls === 0, JSON.stringify(noneBody))
    t('a malformed email → 400, nothing built', bad.status === 400 && provisionCalls === 0)
    const src = read('app/api/demo/route.ts')
    t('…and it is checked BEFORE the rate limit, so a typo never spends one of the five hourly builds',
      src.indexOf('if (!isDemoEmail(email))') > 0 && src.indexOf('if (!isDemoEmail(email))') < src.indexOf('demoRatelimit.limit(ip)'))
    sent.length = 0
    const ok = await kit.quietAsync(() => D.POST(demoReq({ template: 'pizza', email: 'Sam@Example.com', marketing: 'true' })))
    const body = await ok.json()
    const s = rows(pg, 'demo_sessions').find(r => r.truck_id === 'demo-truck1')
    t('with an email: built, and the answer sends the visitor to /try/<slug>', ok.status === 200 && body.ok && body.redirectTo === '/try/demo-slug1' && body.slug === 'demo-slug1', JSON.stringify(body))
    t('the email and the tips choice (with its time) are stored on the session; `email` and the 24-hour expiry are untouched',
      s && s.visitor_email === 'sam@example.com' && s.marketing_opt_in === true && !!s.marketing_opt_in_at && !!s.email_given_at && s.email === undefined && s.expires_at === '2026-10-31T12:00:00.000Z', JSON.stringify(s))
    const mail = sent.find(x => x.url.includes('api.brevo.com'))
    t('the demo link is emailed to them once the build is done, pointing at /try/<slug>',
      !!mail && mail.body.to[0].email === 'Sam@Example.com' && mail.body.htmlContent.includes('http://hatchgrab.localhost:3000/try/demo-slug1') && body.emailSent === true, JSON.stringify(mail?.body?.to))
    const unticked = await kit.quietAsync(() => D.POST(demoReq({ template: 'pizza', email: 'kim@example.com' })))
    const s2 = rows(pg, 'demo_sessions').find(r => r.truck_id === 'demo-truck2')
    t('the tips box unticked → stored as false, with no time', unticked.status === 200 && s2.marketing_opt_in === false && s2.marketing_opt_in_at === null, JSON.stringify(s2))
    const txt = await kit.quietAsync(() => D.POST(demoReq({ text: 'Margherita 9.50\nCola 2', email: 'lee@example.com' })))
    t('pasted text → filed in the private bucket under the demo', txt.status === 200 && [...pg.storage.files.keys()].some(k => /^demo-menus\/demo-truck3\/\d+-menu\.txt$/.test(k)), JSON.stringify([...pg.storage.files.keys()]))
    const photo = await kit.quietAsync(() => D.POST(demoReq({ file: new File([new Uint8Array(1200)], 'My Menu (board).jpg', { type: 'image/jpeg' }), email: 'jo@example.com' })))
    t('an uploaded photo → filed as uploaded, with a safe name', photo.status === 200 && [...pg.storage.files.keys()].some(k => /^demo-menus\/demo-truck4\/\d+-My-Menu-board-\.jpg$/.test(k)), JSON.stringify([...pg.storage.files.keys()]))
    const evs = rows(pg, 'demo_events')
    t('counts: build_started (unnamed — no truck yet), sample_used and build_ok, filed as landing',
      evs.filter(e => e.event === 'build_started' && e.demo_id === null).length >= 4 && evs.some(e => e.event === 'sample_used' && e.demo_id === 'demo-truck1' && e.source === 'landing')
      && evs.some(e => e.event === 'build_ok' && e.demo_id === 'demo-truck1'), JSON.stringify(evs.map(e => [e.demo_id, e.event, e.source])))
    globalThis.__provision = async () => { throw Object.assign(new Error('boom'), { truckId: 'demo-truck9' }) }
    await kit.quietAsync(() => D.POST(demoReq({ template: 'pizza', email: 'x@example.com' })))
    t('a failed build is counted (build_failed)', rows(pg, 'demo_events').some(e => e.event === 'build_failed'))
    // Outreach: the admin route asks for no email (the prospect is known).
    const admin = read('app/api/admin/provision-demo/route.ts')
    t('outreach builds (/api/admin/provision-demo) ask for no email, file the menu and count the build as outreach',
      !/isDemoEmail|visitor_email/.test(admin) && /saveDemoMenuFiles\(supabase, result\.truckId, \{ file, text \}\)/.test(admin) && /source: 'outreach'/.test(admin))
    // The modal: email field before Build and before the sample, required; the privacy link; the unticked box.
    const up = read('components/landing/DemoModalBody.tsx')
    t('the modal: email field after the menu, BEFORE "See sample menu" and the footer\'s "Build my demo"; both need a valid email',
      up.indexOf('data-demo-email') > up.indexOf('<MenuUploadFields') && up.indexOf('data-demo-email') < up.indexOf("{t('noPhoto')}")
      && /const canSubmit = \(!!file \|\| !!text\.trim\(\)\) && emailOk/.test(up) && /onClick=\{\(\) => submit\(\{ templateId: SAMPLE_TEMPLATE\.id \}\)\} disabled=\{!emailOk\}/.test(up))
    const en = JSON.parse(read('messages/en-GB.json'))
    t('…its words: "Your email", the line with the privacy-policy link, and the optional tips box (unticked by default)',
      en.demoUpload.emailLabel === 'Your email' && en.demoUpload.emailNote.startsWith('We’ll email you a link to your demo and may contact you about setting up HatchGrab.')
      // ⚠️ RE-PINNED (legal-languages-1, 1 November 2026): the link is useLegalPath('privacy') — /privacy on every English page, as
      // before (scripts/legal-languages-1.cjs §3), the country's translation on a non-English one.
      && /<link>/.test(en.demoUpload.emailNote) && /const privacyHref = useLegalPath\('privacy'\)/.test(up) && /<a href=\{privacyHref\} target="_blank"/.test(up) && en.demoUpload.marketing === 'Send me occasional tips and news from HatchGrab' && /useState\(false\)/.test(up.slice(up.indexOf('const [marketing'))))
  }

  // ── §2 · NO SEEDED ORDERS ──────────────────────────────────────────────────────────────────────────────────────
  head('2 · no seeded orders — on a build, on a restart, and on the walkthrough\'s T1 and T2')
  const P = await kit.bundle('d2-prov', [
    "export { provisionDemo } from '@/lib/provision-demo'",
    "export { restartDemoService } from '@/lib/demo-restart'",
    "export { clearCountrySettingsCache } from '@/lib/country-settings'",
  ].join('\n'), {
    stubs: { '@/lib/demo-logo': `export async function copyDemoLogo() { return { logoStoragePath: null, source: { kind: 'none' }, error: null, cleared: false } }\nexport function demoLogoUpToDate() { return true }` },
  })
  const TRUCK = 'demo-tacoman'
  const demoSeed = (over = {}) => ({
    country_settings: gb(),
    trucks: [{ id: TRUCK, name: 'Tacoman', slug: 'demo-tacoman-slug', dashboard_token: TOKEN, country: 'GB', currency: 'GBP', plan: 'demo', timezone: null, logo_storage_path: null, auto_accept: true }],
    truck_vans: [{ id: 'van-1', truck_id: TRUCK, name: 'Van 1', active: true, collection_interval_mins: 5 }],
    demo_sessions: [{ truck_id: TRUCK, public_ref: 'tacoman', discovery_truck_id: 'dt-1', first_opened_at: null, expires_at: '2026-11-29T12:00:00Z' }],
    menu_categories: [{ id: 'cat-1', truck_id: TRUCK, name: 'Tacos', is_active: true, prep_secs: 300, batch_size: 4, counts_toward_capacity: true, sort_order: 1 }],
    menu_items_db: [{ id: 'item-1', truck_id: TRUCK, name: 'Birria Taco', price: 5, category_id: 'cat-1', is_active: true, is_available: true }],
    truck_events: [], orders: [], slot_capacity: [], production_slot_usage: [],
    ...over,
  })
  {
    const pg = db(demoSeed()); P.clearCountrySettingsCache?.()
    const r = await kit.quietAsync(() => P.provisionDemo(pg, { now: NOW, existingTruckId: TRUCK, discoveryTruckId: 'dt-1', name: 'Tacoman', replaceBoard: true,
      template: { name: 'Sample pizza', categories: ['Pizza'], items: [{ name: 'Margherita', price: 9.5, category: 'Pizza' }] } }))
    t('a build: an event and its slot grid, and NO orders', r.event && rows(pg, 'truck_events').length === 1 && rows(pg, 'orders').length === 0 && r.seededOrders === 0, JSON.stringify({ orders: rows(pg, 'orders').length, seeded: r.seededOrders }))
    const pg2 = db(demoSeed({ orders: [{ id: 'o1', order_key: 'k-old', truck_id: TRUCK, customer_name: 'Old', total: 5 }] }))
    const rr = await kit.quietAsync(() => P.restartDemoService(pg2, TRUCK, { now: NOW }))
    t('"Start a new service" (and T1/T2, which call it): the old orders go and none are seeded', rows(pg2, 'orders').length === 0 && rr.seededOrders === 0)
    t('the seeder is no longer called anywhere', !/seedDemoOrders\(/.test(read('lib/provision-demo.ts')) && !/seedDemoOrders\(/.test(read('lib/demo-restart.ts'))
      && !fs.readdirSync(path.join(kit.REPO, 'app'), { recursive: true }).some(f => /\.tsx?$/.test(f) && /seedDemoOrders\(/.test(read(path.join('app', f)))))
  }

  // ── §3 · THE WALKTHROUGH API: open (T1/T2), the visitor's orders only, the two buttons ──────────────────────────────
  const W = await kit.bundle('d2-walk', [
    "export { GET, POST } from '@/app/api/demo/walkthrough/route'",
    "export { NextRequest } from 'next/server'",
    "export { clearCountrySettingsCache } from '@/lib/country-settings'",
    "export { clearPlanCatalogCache } from '@/lib/plans-server'",
  ].join('\n'), {
    stubs: { '@/lib/auth/admin': `export async function verifyAdmin() { return !!globalThis.__isAdmin }\nexport async function adminUser() { return null }` },
  })
  const SLUG = 'demo-tacoman-slug'
  const wpost = body => W.POST(new W.NextRequest('http://hatchgrab.localhost:3000/api/demo/walkthrough', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }))
  const wget = qs => W.GET(new W.NextRequest(`http://hatchgrab.localhost:3000/api/demo/walkthrough?${qs}`))
  const plans = [{ key: 'trial', name: 'Trial', sort_order: 1, is_public: false, is_internal: false, is_trial: true, is_signup_default: true, is_expiry_fallback: false, is_demo: false, pay_at_hatch_allowed: true, active: true, included_vans: 1, trial_months: 3 },
    { key: 'payg', name: 'Pay as you go', sort_order: 2, is_public: true, is_internal: false, is_trial: false, is_signup_default: false, is_expiry_fallback: true, is_demo: false, pay_at_hatch_allowed: true, active: true, included_vans: 1, trial_months: null },
    { key: 'demo', name: 'Demo', sort_order: 9, is_public: false, is_internal: true, is_trial: false, is_signup_default: false, is_expiry_fallback: false, is_demo: true, pay_at_hatch_allowed: true, active: true, included_vans: 1, trial_months: null }]
  head('3 · the walkthrough: a live, EMPTY service on open; the visitor\'s order on the kitchen view; Start cooking → Ready')
  {
    const ended = { id: 'ev-old', truck_id: TRUCK, event_date: '2026-10-29', start_time: '10:00:00', end_time: '13:00:00', status: 'open' }
    const pg = db({ ...demoSeed({ truck_events: [ended], orders: [{ id: '7', order_key: 'aaaaaaaa-0000-0000-0000-000000000001', truck_id: TRUCK, event_id: 'ev-old', customer_name: 'Yesterday', status: 'confirmed', items: [] }] }), plans, plan_prices: [], plan_features: [] })
    W.clearCountrySettingsCache?.(); W.clearPlanCatalogCache?.()
    globalThis.__isAdmin = true
    const adminOpen = await kit.quietAsync(() => wpost({ slug: SLUG, action: 'open' }))
    const aBody = await adminOpen.json()
    t('an ADMIN opening an outreach link does not use up the prospect\'s first open (T1 still makes it live)', adminOpen.status === 200 && rows(pg, 'demo_sessions')[0].first_opened_at === null && aBody.restarted === true, JSON.stringify(aBody))
    globalThis.__isAdmin = false
    const open = await kit.quietAsync(() => wpost({ slug: SLUG, action: 'open' }))
    const ob = await open.json()
    t('the prospect\'s first open (T2): claimed, and the service starts fresh from their moment — EMPTY', open.status === 200 && ob.restarted === true && !!rows(pg, 'demo_sessions')[0].first_opened_at && rows(pg, 'orders').length === 0, JSON.stringify(ob))
    t('open answers with what the page needs: source, trial months (from the plans) and the truck\'s time settings — and no token', ob.source === 'outreach' && ob.trialMonths === 3 && !!ob.time && !JSON.stringify(ob).includes(TOKEN), JSON.stringify(ob))
    const again = await kit.quietAsync(() => wpost({ slug: SLUG, action: 'open' }))
    t('opening again on a live service restarts nothing', (await again.json()).restarted === false)
    t('a slug that is not a demo is refused', (await kit.quietAsync(() => wpost({ slug: 'pizzeria-gusto', action: 'open' }))).status === 404)
    t('menu_viewed counted, as an outreach demo\'s', rows(pg, 'demo_events').some(e => e.event === 'menu_viewed' && e.demo_id === TRUCK && e.source === 'outreach'))
    // The visitor's order (as /api/orders/submit writes it on a demo: no email), plus orders that are NOT theirs.
    const evId = rows(pg, 'truck_events')[0].id
    const MINE = 'bbbbbbbb-0000-0000-0000-000000000002', OTHER = 'cccccccc-0000-0000-0000-000000000003', ELSEWHERE = 'dddddddd-0000-0000-0000-000000000004'
    pg.tables.orders.push(
      { id: '1', order_key: MINE, truck_id: TRUCK, event_id: evId, customer_name: 'Alex', customer_email: null, slot: '12:15:00', status: 'confirmed', items: [{ name: 'Birria Taco', quantity: 2 }], created_at: NOW.toISOString() },
      { id: '2', order_key: OTHER, truck_id: TRUCK, event_id: evId, customer_name: 'Someone else', customer_email: null, slot: '12:20:00', status: 'confirmed', items: [], created_at: NOW.toISOString() },
      { id: '9', order_key: ELSEWHERE, truck_id: 'pizzeria-gusto', customer_name: 'A real customer', status: 'confirmed', items: [], created_at: NOW.toISOString() })
    const g = await (await kit.quietAsync(() => wget(`slug=${SLUG}&orders=${MINE},${ELSEWHERE}`))).json()
    t('the kitchen view shows the visitor\'s order — with its collection time and items', g.ok && g.orders.length === 1 && g.orders[0].orderKey === MINE && g.orders[0].slot === '12:15:00' && g.orders[0].items[0].quantity === 2, JSON.stringify(g))
    t('…and ONLY theirs: not the demo\'s other orders, and never another truck\'s order even when its key is sent', !JSON.stringify(g).includes(OTHER) && !JSON.stringify(g).includes('A real customer'))
    const c = await (await kit.quietAsync(() => wpost({ slug: SLUG, action: 'start_cooking', orderKey: MINE }))).json()
    t('Start cooking → cooking', c.status === 'cooking' && rows(pg, 'orders').find(o => o.order_key === MINE).status === 'cooking')
    const rd = await (await kit.quietAsync(() => wpost({ slug: SLUG, action: 'ready', orderKey: MINE }))).json()
    t('Ready → ready; nothing is sent (no email request left the route)', rd.status === 'ready' && rows(pg, 'orders').find(o => o.order_key === MINE).status === 'ready' && !sent.some(x => x.url.includes('brevo') && JSON.stringify(x.body).includes('Alex')))
    t('the buttons cannot move another truck\'s order', (await kit.quietAsync(() => wpost({ slug: SLUG, action: 'ready', orderKey: ELSEWHERE }))).status === 404 && rows(pg, 'orders').find(o => o.order_key === ELSEWHERE).status === 'confirmed')
    await kit.quietAsync(() => wpost({ slug: SLUG, action: 'event', event: 'signup_started' }))
    t('counts: cooking_started, ready_pressed and signup_started', ['cooking_started', 'ready_pressed', 'signup_started'].every(e => rows(pg, 'demo_events').some(r => r.event === e && r.demo_id === TRUCK)))
    t('an event the page may not send is refused', (await kit.quietAsync(() => wpost({ slug: SLUG, action: 'event', event: 'signup_done' }))).status === 400)
    const landing = db({ ...demoSeed({ demo_sessions: [{ truck_id: TRUCK, discovery_truck_id: null, first_opened_at: null }], truck_events: [ended] }), plans })
    W.clearCountrySettingsCache?.(); W.clearPlanCatalogCache?.()
    const lo = await (await kit.quietAsync(() => wpost({ slug: SLUG, action: 'open' }))).json()
    t('a landing demo whose service has ended (T1) is made live again — empty — and needs no email', lo.restarted === true && lo.source === 'landing' && rows(landing, 'orders').length === 0)
    const gone = db({ ...demoSeed({ demo_sessions: [] }), plans })
    t('a demo whose session is gone answers 410 (the page says the demo has ended)', (await kit.quietAsync(() => wpost({ slug: SLUG, action: 'open' }))).status === 410)
    void gone
  }

  // ── §3b · the submit route and the order page: a demo order needs no email; its key reaches the kitchen ─────────────
  head('3b · the order page: no email on a demo, "Alex" by default, the payment panel, and the key handed to the kitchen')
  {
    const sub = read('app/api/orders/submit/route.ts')
    t('submit: a demo order needs no email — keyed on the demo- identifier, CONFIRMED on the truck\'s own id, stored as null, counted',
      /const demoRequest = isDemoIdentifier\(String\(truckId \?\? ''\)\)/.test(sub) && /\(!customerEmail && !demoRequest\)/.test(sub)
      && /if \(!customerEmail && !isDemoTruck\) \{/.test(sub) && /customer_email: customerEmail \|\| null/.test(sub) && /event: 'order_placed'/.test(sub))
    const op = read('app/(app)/trucks/[slug]/order/page.tsx')
    t('order page: no email field on a demo; name optional with "Alex" standing in', /\{!isDemo && <Fld label=\{tOrder\('emailLabel'\)\}/.test(op) && /customerName: isDemo \? \(name\.trim\(\) \|\| tWalk\('defaultName'\)\)/.test(op)
      && /customerEmail: isDemo \? '' : email/.test(op) && (op.match(/\(!isDemo && \(!name \|\| !emailValid\)\)/g) || []).length === 3)
    // demo-kitchen-4: the step label is "Place an order" and the strip says "Demo" (the full banner and its sentence are gone).
    t('…the payment panel in place of the card step, the step label, and the strip', /data-demo-payment/.test(op) && /tWalk\('paymentPanel'\)/.test(op) && /tWalk\('barOrder'\)/.test(op) && /data-demo-slim-text>\{tDemo\('marker'\)\}/.test(op))
    t('…after a demo order: the key is kept for the kitchen, the laptop frame is told, a phone goes to /try/<slug>?view=kitchen',
      /addDemoWalkOrder\(slug, data\.orderKey\)/.test(op) && /postMessage\(\{ type: 'hg-demo-order', orderKey: data\.orderKey \}, window\.location\.origin\)/.test(op)
      && /window\.location\.assign\(`\/try\/\$\{encodeURIComponent\(slug\)\}\?view=kitchen`\)/.test(op))
    const en = JSON.parse(read('messages/en-GB.json'))
    // demo-kitchen-4 (7 December 2026): Dominic's scaled-back wording replaced demo-2's sentences (§17 checks every word).
    t('the words, as the brief gives them (demo-kitchen-4)', en.demoWalk.barOrder === 'Place an order' && en.demoWalk.paymentPanel === 'Customers pay here'
      && en.demoWalk.defaultName === 'Alex' && en.demoWalk.tryAnother === 'Try another order' && en.demoWalk.orderAgain === 'Order again'
      && !('walkBanner' in en.demo) && !('step1' in en.demoWalk) && !('told' in en.demoWalk) && !('formNote' in en.demoWalk))
  }

  // ── §4 · THE TOKEN NEVER APPEARS IN A URL OR AN EVENT ─────────────────────────────────────────────────────────
  head('4 · the dashboard token never appears in a URL, an email or an event')
  {
    const R = await kit.bundle('d2-ref', "export { GET } from '@/app/demo/[ref]/route'\nexport { NextRequest } from 'next/server'", {
      stubs: { '@/lib/visitor-country': `export async function routedAddress() { return '/uk?demo=expired' }` },
    })
    db({ demo_sessions: [{ truck_id: TRUCK, public_ref: 'tacoman' }], trucks: [{ id: TRUCK, slug: SLUG, dashboard_token: TOKEN }] })
    const res = await kit.quietAsync(() => R.GET(new R.NextRequest('http://hatchgrab.localhost:3000/demo/tacoman'), { params: Promise.resolve({ ref: 'tacoman' }) }))
    const loc = res.headers.get('location') || ''
    t('the outreach link /demo/<ref> redirects to /try/<slug> — no longer to /dashboard/<token>', /\/try\/demo-tacoman-slug$/.test(loc) && !loc.includes(TOKEN), loc)
    const all = JSON.stringify(sent)
    t('no email the harness saw carries the token', !all.includes(TOKEN))
    const evSrc = read('lib/demo-events.ts')
    t('demo_events rows carry the demo id, step, source and time — no email, no token (and the migration agrees)', /demo_id: row\.demoId, event: row\.event, source/.test(evSrc)
      && !/email|token/.test((read('supabase/migrations/20261052_demo_2.sql').match(/create table if not exists public\.demo_events \(([\s\S]*?)\);/) || [])[1] || 'email'))
    // ⚠️ RE-PINNED (demo-kitchen-2, 7 December 2026): the kitchen step is the REAL kitchen screen, which runs on the demo's token —
    // resolved on the SERVER from the slug (lib/demo-kitchen-token) and handed down as a prop, as /kds/<kds_token> does. What stays
    // true: the walkthrough's component and API never look a token up themselves, and no address or link they build carries one.
    const walk = read('components/demo/DemoWalkthrough.tsx') + read('app/api/demo/walkthrough/route.ts')
    t('the walkthrough\'s component and API never look up a dashboard token, and build no /dashboard/ address (the kitchen screen gets one as a prop, server-resolved)',
      !/dashboard_token|dashboardToken|\/dashboard\//.test(walk.replace(/\/\/.*$/gm, '')) && /kitchenToken = null/.test(read('components/demo/DemoWalkthrough.tsx')))
    t('the landing modal goes to the redirect the route gives (/try/<slug>), which no longer names the dashboard', /redirectTo: `\/try\/\$\{encodeURIComponent\(result\.slug\)\}`/.test(read('app/api/demo/route.ts')) && !/redirectTo: `\/dashboard/.test(read('app/api/demo/route.ts')))
  }

  // ── §5 · STORED MENU FILES ARE DELETED WITH THE DEMO; THE COUNTS SURVIVE ───────────────────────────────────────
  head('5 · the cleanup sweep deletes a demo\'s stored menu files with it — and the counts survive')
  {
    const C = await kit.bundle('d2-cron', "export { GET } from '@/app/api/cron/demo-cleanup/route'\nexport { NextRequest } from 'next/server'\nexport { saveDemoMenuFiles } from '@/lib/demo-menu-files'", {
      stubs: { '@/lib/auth/admin': `export async function verifyAdmin() { return false }` },
    })
    const pg = db({
      demo_sessions: [
        { truck_id: 'demo-expired', expires_at: '2026-10-29T00:00:00Z', claimed_by_operator_id: null, created_at: '2026-10-28T00:00:00Z' },
        { truck_id: 'demo-claimed', expires_at: '2026-10-29T00:00:00Z', claimed_by_operator_id: 'op-1', created_at: '2026-10-28T00:00:00Z' },
        { truck_id: 'demo-live', expires_at: '2026-11-30T00:00:00Z', claimed_by_operator_id: null, created_at: '2026-10-30T00:00:00Z' },
      ],
      trucks: [{ id: 'demo-expired' }, { id: 'demo-claimed' }, { id: 'demo-live' }],
      menu_items_db: [{ id: 'i1', truck_id: 'demo-live', is_active: true }], truck_events: [{ id: 'e1', truck_id: 'demo-live' }],
      demo_events: [{ id: 1, demo_id: 'demo-expired', event: 'build_ok', source: 'landing', at: '2026-10-28T00:00:00Z' }, { id: 2, demo_id: 'demo-expired', event: 'order_placed', source: 'landing', at: '2026-10-28T00:01:00Z' }],
      demo_cleanup_log: [],
    })
    for (const id of ['demo-expired', 'demo-claimed', 'demo-live']) await C.saveDemoMenuFiles(pg, id, { text: `menu of ${id}` }, NOW)
    const res = await kit.quietAsync(() => C.GET(new C.NextRequest('http://hatchgrab.localhost:3000/api/cron/demo-cleanup', { headers: { authorization: 'Bearer harness-cron' } })))
    const body = await res.json()
    const keys = [...pg.storage.files.keys()]
    t('the expired demo and its stored file are gone', !rows(pg, 'trucks').some(r => r.id === 'demo-expired') && !keys.some(k => k.includes('demo-expired')), JSON.stringify({ keys, body }))
    t('a claimed demo keeps its file as long as its session is kept; a live demo keeps its file', keys.some(k => k.includes('demo-claimed')) && keys.some(k => k.includes('demo-live')))
    t('the deletion is recorded in demo_cleanup_log (files_deleted)', body.filesDeleted === 1 && rows(pg, 'demo_cleanup_log').some(r => r.files_deleted === 1), JSON.stringify(rows(pg, 'demo_cleanup_log')))
    t('demo_events SURVIVE the sweep — the expired demo is still counted', rows(pg, 'demo_events').filter(e => e.demo_id === 'demo-expired').length === 2)
    t('the admin delete route deletes a demo\'s files too', /if \(isDemoIdentifier\(truckId\)\) await deleteDemoMenuFiles\(supabase, truckId\)\s*\n\s*await deleteTruckCascade/.test(read('app/api/admin/delete-truck/route.ts')))
    t('the bucket is private, service role only, and Admin hands out a 60-second signed link', /\('demo-menus', 'demo-menus', false/.test(read('supabase/migrations/20261052_demo_2.sql'))
      && /SIGNED_URL_SECONDS = 60/.test(read('lib/demo-menu-files.ts')) && !/getPublicUrl/.test(read('lib/demo-menu-files.ts')))
  }

  // ── §6 · the funnel ──
  head('6 · demo_events for each step, and the funnel Admin shows')
  {
    const F = await kit.bundle('d2-funnel', "export { demoFunnel, DEMO_EVENTS, recordDemoEvent } from '@/lib/demo-events'")
    const pg = db({ demo_events: [] })
    await F.recordDemoEvent(pg, { demoId: 'pizzeria-gusto', event: 'order_placed', source: 'landing' })
    t('an operator truck\'s id is never recorded', rows(pg, 'demo_events').length === 0)
    // ⚠️ RE-PINNED (demo-kitchen-2, 7 December 2026): an eleventh step, 'followup_sent' — the founder's one follow-up email.
    t('the twelve steps: demo-2\'s ten, as its brief named them, plus followup_sent (demo-kitchen-2) and question_sent (demo-kitchen-4)', JSON.stringify(F.DEMO_EVENTS) === JSON.stringify(['build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed', 'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done', 'followup_sent', 'question_sent']))
    const f = F.demoFunnel([
      { demo_id: null, event: 'build_started', source: 'landing' }, { demo_id: null, event: 'build_started', source: 'landing' },
      { demo_id: 'demo-a', event: 'menu_viewed', source: 'landing' }, { demo_id: 'demo-a', event: 'menu_viewed', source: 'landing' },
      { demo_id: 'demo-b', event: 'menu_viewed', source: 'outreach' }, { demo_id: 'demo-a', event: 'order_placed', source: 'landing' },
    ])
    t('each demo counts once per step; unnamed builds count per row', f.build_started === 2 && f.menu_viewed === 2 && f.order_placed === 1, JSON.stringify(f))
    t('…and by source', F.demoFunnel([{ demo_id: 'demo-b', event: 'menu_viewed', source: 'outreach' }, { demo_id: 'demo-a', event: 'menu_viewed', source: 'landing' }], 'outreach').menu_viewed === 1)
    const sig = read('app/api/signup/route.ts')
    t('signup_done is written server-side when the account claims a demo', /event: 'signup_done'/.test(sig))
    const writers = { build_started: 'app/api/demo/route.ts', build_ok: 'app/api/demo/route.ts', build_failed: 'app/api/demo/route.ts', sample_used: 'app/api/demo/route.ts',
      menu_viewed: 'app/api/demo/walkthrough/route.ts', order_placed: 'app/api/orders/submit/route.ts', cooking_started: 'app/api/demo/walkthrough/route.ts',
      ready_pressed: 'app/api/demo/walkthrough/route.ts', signup_started: 'app/api/demo/walkthrough/route.ts', signup_done: 'app/api/signup/route.ts',
      // demo-kitchen-2: the follow-up email's writer (the real kitchen screen's buttons also write cooking_started / ready_pressed: §13).
      followup_sent: 'lib/demo-followup.ts' }
    t('every step has a server-side writer', Object.entries(writers).every(([e, f]) => read(f).includes(`'${e}'`)), JSON.stringify(Object.entries(writers).filter(([e, f]) => !read(f).includes(`'${e}'`))))
  }

  // ── §7–8 · START FREE ──
  head('7 · "Start free" prefills the email and claims the demo; 8 · it falls back to Save my menu while signup is off')
  {
    const walk = read('components/demo/DemoWalkthrough.tsx')
    t('the walkthrough opens the existing signup wizard with the email from THIS browser\'s memory, never from the server',
      /<DemoGetStarted\s+slug=\{slug\}\s+prefillEmail=\{demoEmailFor\(slug\)\}/.test(walk) && /rememberDemoEmail\(data\.slug, email\)/.test(read('components/landing/DemoModalBody.tsx')))
    const g = read('components/DemoGetStarted.tsx')
    t('the wizard starts with that email, and signs up claiming the demo by its slug (so the menu carries over via ?import=demo)',
      /useState\(prefillEmail \?\? ''\)/.test(g) && /demo: token \|\| slug/.test(g) && /\?import=demo/.test(g))
    const sig = read('app/api/signup/route.ts')
    // ⚠️ RE-PINNED (demo-kitchen-2, 7 December 2026): a TOKEN claim now takes only an unclaimed demo too (§13 (c)).
    t('/api/signup claims by token OR slug, and either takes only an unclaimed demo', /\.eq\('slug', demoToken\)/.test(sig) && /\.eq\('truck_id', demoTruck\.id\)\.is\('claimed_by_operator_id', null\)/.test(sig))
    // 8 — render the trigger with signup OFF (the production state) and ON.
    const off = await kit.bundle('d2-gs-off', "export { DemoGetStarted } from '@/components/DemoGetStarted'", { define: { 'process.env.NEXT_PUBLIC_SIGNUP_PUBLIC': '"false"' } })
    const on = await kit.bundle('d2-gs-on', "export { DemoGetStarted } from '@/components/DemoGetStarted'", { define: { 'process.env.NEXT_PUBLIC_SIGNUP_PUBLIC': '"true"' } })
    const props = { slug: SLUG, setupLabel: 'Start free for 3 months, keep my menu', prefillEmail: 'sam@example.com' }
    const offHtml = kit.renderStatic(kit.React().createElement(off.DemoGetStarted, props))
    const onHtml = kit.renderStatic(kit.React().createElement(on.DemoGetStarted, props))
    const en = JSON.parse(read('messages/en-GB.json'))
    t('signup OFF: the button is the Save-my-menu path, with its own honest label — not "Start free"', offHtml.includes(en.demoGetStarted.saveOnly.bannerButton) && !offHtml.includes('Start free'), offHtml.slice(0, 300))
    t('signup ON: the same button reads "Start free for 3 months, keep my menu" and opens the wizard', onHtml.includes('Start free for 3 months, keep my menu'), onHtml.slice(0, 300))
  }

  // ── §9 · G11 (demo-2b, 31 October 2026, docs/demo-2b-report.md) ──
  head('9 · G11 — the demo\'s signup button gets the same inputs on every surface (KDS, dashboard, order page, walkthrough)')
  {
    const kds = read('app/(app)/dashboard/[token]/kds/page.tsx'), dash = read('app/(app)/dashboard/[token]/page.tsx')
    const order = read('app/(app)/trucks/[slug]/order/page.tsx'), walk = read('components/demo/DemoWalkthrough.tsx')
    t('the KDS mounts DemoGetStarted with isAdmin and the demo\'s extraction source, as the dashboard does',
      /<DemoGetStarted token=\{token\} isAdmin=\{isAdmin\} extractionSource=\{demoExtractionSource\}/.test(kds) && /<DemoGetStarted token=\{token\} isAdmin=\{isAdmin\} extractionSource=\{demoSession\?\.extraction_source\?\?null\}/.test(dash))
    t('…the KDS reads the extraction source from the /api/dashboard demo block it already fetches, and asks /api/auth/me ONLY on a demo',
      /if \(data\.demo !== undefined\) setDemoExtractionSource\(data\.demo\?\.extraction_source \?\? null\)/.test(kds) && /if \(!isDemo\) return\s+let cancelled = false\s+nativeAuthHeader\(\)\.then\(h => fetch\('\/api\/auth\/me'/.test(kds))
    t('the demo order page and the walkthrough pass the extraction source too',
      /<DemoGetStarted slug=\{slug\} extractionSource=\{demoExtractionSource\}/.test(order) && /info=1/.test(order) && /extractionSource=\{info\?\.extractionSource \?\? null\}/.test(walk))
    // The route: ?info=1 answers the extraction source (and nothing else); open carries it.
    db({ ...demoSeed({ demo_sessions: [{ truck_id: TRUCK, public_ref: 'tacoman', discovery_truck_id: null, first_opened_at: null, extraction_source: 'template', expires_at: '2026-11-29T12:00:00Z' }] }), plans, plan_prices: [], plan_features: [] })
    W.clearCountrySettingsCache?.(); W.clearPlanCatalogCache?.()
    const info = await (await kit.quietAsync(() => wget(`slug=${SLUG}&info=1`))).json()
    t('/api/demo/walkthrough?info=1 answers the extraction source, and no token', info.ok === true && info.extractionSource === 'template' && Object.keys(info).sort().join() === 'extractionSource,ok', JSON.stringify(info))
    const ob = await (await kit.quietAsync(() => wpost({ slug: SLUG, action: 'open' }))).json()
    t('…and open carries it for the walkthrough', ob.extractionSource === 'template', JSON.stringify(ob))
    // Rendered with signup ON: a SAMPLE demo reads the sample button on every surface; an uploaded one the upload button.
    const on = await kit.bundle('d2-gs-on-g11', "export { DemoGetStarted } from '@/components/DemoGetStarted'", { define: { 'process.env.NEXT_PUBLIC_SIGNUP_PUBLIC': '"true"' } })
    const en = JSON.parse(read('messages/en-GB.json')).demoGetStarted
    const html = props => kit.renderStatic(kit.React().createElement(on.DemoGetStarted, props))
    t('signup ON, a sample demo: the KDS (token) and the order page (slug) both show the sample button',
      html({ token: TOKEN, extractionSource: 'template' }).includes(en.sample.bannerButton) && html({ slug: SLUG, extractionSource: 'template' }).includes(en.sample.bannerButton))
    t('signup ON, an uploaded menu: both show the upload button', html({ token: TOKEN, extractionSource: 'upload' }).includes(en.upload.bannerButton) && html({ slug: SLUG, extractionSource: 'upload' }).includes(en.upload.bannerButton))
  }

  // ── §10 · demo-2c (31 October 2026, docs/demo-2c-report.md): the privacy text's demo claims are what the code does ──
  head('10 · the privacy policy\'s demo sentences match the code (retention, the claimed-demo grace, PostHog on the demo)')
  {
    const pol = read('content/legal/privacy-policy.md'), ses = read('lib/demo-session.ts'), sweep = read('app/api/cron/demo-cleanup/route.ts'), prov = read('app/(app)/providers.tsx')
    const num = (src, name) => Number((new RegExp(`const ${name} = (\\d+)`).exec(src) || [])[1])
    t('24 hours / 14 days / 30 days for a contacted truck — the policy\'s periods are the retention constants',
      num(ses, 'RETENTION_NO_EMAIL_HOURS') === 24 && num(ses, 'RETENTION_WITH_EMAIL_DAYS') === 14 && num(ses, 'RETENTION_OUTREACH_DAYS') === 30
      && pol.includes('24 hours after you build it, or 14 days if you ask us to keep it') && pol.includes('kept for up to 30 days and do not ask for an email'))
    // ⚠️ RE-PINNED (tidy-1, 3 November 2026): the two "If you sign up" sentences were merged (the demo-2d tidy) — same claim, same 30 days.
    t('"…we keep the demo record for up to 30 days" (after a signup) — CLAIM_GRACE_DAYS is 30, and the claimed sweep needs BOTH past expiry and older than it',
      num(sweep, 'CLAIM_GRACE_DAYS') === 30 && /\.not\('claimed_by_operator_id', 'is', null\)\s*\.lt\('expires_at', new Date\(\)\.toISOString\(\)\)\s*\.lt\('created_at', claimCutoff\)/.test(sweep)
      && pol.includes("If you sign up, your menu moves into your account and your account's privacy terms apply from then on; we keep the demo record for up to 30 days so the menu can move across, then delete it."))
    const credRe = new RegExp((/const CREDENTIAL_ROUTE_RE = \/(.+)\/\n/.exec(prov) || [])[1] || 'x^')
    t('PostHog runs on the demo (/try/<slug>, the demo order page): its credential guard excludes neither — and the policy says so',
      !credRe.test('/try/demo-abc') && !credRe.test('/trucks/demo-abc/order') && credRe.test('/dashboard/x') && !/startsWith\('\/try|\/try\b/.test(prov.split('posthog.init(')[0])
      && pol.includes('It does run on the HatchGrab demo, which shows a sample kitchen screen.'))
    // demo-kitchen-2 (7 December 2026): the founder's one follow-up email — the policy says it, and the code sends at most one, to
    // landing demos that gave an email (lib/demo-followup.ts: followup_sent_at claimed before the send, outreach demos excluded).
    const fu = read('lib/demo-followup.ts')
    t('"After your demo, our founder may send you one email to ask if you have any questions." — ONE email (followup_sent_at, claimed before the send), only to a landing demo that gave an email',
      pol.includes('After your demo, our founder may send you one email to ask if you have any questions.')
      && /\.is\('followup_sent_at', null\)\.is\('discovery_truck_id', null\)\.is\('claimed_by_operator_id', null\)\s*\.not\('visitor_email', 'is', null\)/.test(fu)
      && /update\(\{ followup_sent_at: stamp \}\)\s*\.eq\('truck_id', truckId\)\.is\('followup_sent_at', null\)/.test(fu))
    // demo-privacy-1 (8 December 2026, docs/demo-privacy-1-report.md): "If you send us a question from the demo, we keep it and your email
    // like any contact-form message." — directly after the demo-email deletion sentence. True of the code: the question is a
    // contact_messages row (the contact form's table, lib/demo-question.ts → app/api/demo/question), deleted by the same 24-month rule
    // (lib/order-retention.ts, no demo filter), and nothing that deletes a demo (the hourly sweep, deleteTruckCascade) deletes it.
    const qRoute = read('app/api/demo/question/route.ts'), ret = read('lib/order-retention.ts'), cascade = read('lib/delete-truck.ts')
    const qLine = 'If you send us a question from the demo, we keep it and your email like any contact-form message.'
    t('"If you send us a question from the demo, we keep it and your email like any contact-form message." — right after the deletion sentence; a question is a contact_messages row, kept and deleted by the contact form\'s 24-month rule, and no demo deletion touches it',
      pol.includes('or 14 days if you ask us to keep it. ' + qLine + ' If you sign up,') && /from\('contact_messages'\)\.insert\(row\)/.test(qRoute)
      && /deleteOld\(supabase, 'contact_messages', retentionCutoff\(now, CONTACT_RETENTION_MONTHS\)/.test(ret)
      && !/from\('contact_messages'\)\.delete/.test(sweep) && !/contact_messages/.test(cascade))
  }

  // ══ demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md) ═══════════════════════════════════════════════
  const DK2 = require('./_dk2-named.cjs')
  head('11 · demo-kitchen-2 (a) — Save my menu never emails the token; an old return link lands on /try/<slug>')
  {
    const S = await kit.bundle('dk2-save', "export { POST } from '@/app/api/demo/save-email/route'\nexport { NextRequest } from 'next/server'\nexport { clearCountrySettingsCache } from '@/lib/country-settings'")
    const saveReq = body => new S.NextRequest('http://hatchgrab.localhost:3000/api/demo/save-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    for (const [label, ident] of [['SLUG (anyone holding the order page\'s address)', { slug: 'demo-tacoman-slug' }], ['token', { token: TOKEN }]]) {
      db({ ...demoSeed() }, { keys: { demo_sessions: [['truck_id']] } }); S.clearCountrySettingsCache?.()
      sent.length = 0
      const res = await kit.quietAsync(() => S.POST(saveReq({ ...ident, email: 'stranger@example.com' })))
      const body = await res.json().catch(() => ({}))
      const mail = sent.find(x => x.url.includes('api.brevo.com'))
      t(`called by ${label}: the email links to /try/<slug> and nothing it sends or answers carries the dashboard token`,
        res.status === 200 && !!mail && mail.body.htmlContent.includes('/try/demo-tacoman-slug') && !mail.body.htmlContent.includes('/api/demo/return')
        && !JSON.stringify(mail.body).includes(TOKEN) && !JSON.stringify(body).includes(TOKEN), JSON.stringify({ status: res.status, body }))
    }
    const R2 = await kit.bundle('dk2-return', "export { GET } from '@/app/api/demo/return/route'\nexport { NextRequest } from 'next/server'", {
      stubs: { '@/lib/provision-demo': `export async function provisionDemo() { globalThis.__reprovisioned = (globalThis.__reprovisioned || 0) + 1; return {} }`,
        '@/lib/visitor-country': `export async function routedAddress() { return '/uk?demo=expired' }` },
    })
    const pgR = db({ trucks: [{ id: TRUCK, slug: 'demo-tacoman-slug', dashboard_token: TOKEN }], demo_sessions: [{ truck_id: TRUCK }] })
    globalThis.__reprovisioned = 0
    const back = await kit.quietAsync(() => R2.GET(new R2.NextRequest(`http://hatchgrab.localhost:3000/api/demo/return?t=${TOKEN}`)))
    const loc = back.headers.get('location') || ''
    t('a return link already sent (/api/demo/return?t=…) still works: the SAME demo, redirected to /try/<slug> — never /dashboard/<token>',
      /\/try\/demo-tacoman-slug$/.test(loc) && !loc.includes(TOKEN) && globalThis.__reprovisioned === 1 && rows(pgR, 'trucks').length === 1 && rows(pgR, 'demo_sessions').length === 1, loc)
  }

  head('12 · demo-kitchen-2 (b)(d) — a demo visitor reaches only the demo\'s kitchen, orders and menu; operator trucks are unchanged')
  {
    const G = await kit.bundle('dk2-guard', "export { isDemoVisitor, isAdminRequest } from '@/lib/demo-guard'", {
      stubs: { '@/lib/auth/admin': `export async function verifyAdmin() { if (globalThis.__adminThrows) throw new Error('no session'); return !!globalThis.__isAdmin }` },
    })
    globalThis.__isAdmin = false
    const v1 = await G.isDemoVisitor(undefined, 'demo-abc'), r1 = await G.isDemoVisitor(undefined, 'pizzeria-gusto')
    globalThis.__isAdmin = true
    const v2 = await G.isDemoVisitor(undefined, 'demo-abc'), r2 = await G.isDemoVisitor(undefined, 'pizzeria-gusto')
    globalThis.__isAdmin = false; globalThis.__adminThrows = true
    const v3 = await G.isDemoVisitor(undefined, 'demo-abc'); globalThis.__adminThrows = false
    t('isDemoVisitor: a demo reached by a non-admin → yes; by a signed-in admin → no; an operator truck → never (admin or not); an unreadable session → a visitor',
      v1 === true && v2 === false && r1 === false && r2 === false && v3 === true, JSON.stringify({ v1, v2, r1, r2, v3 }))

    const M = await kit.bundle('dk2-manage', "export { GET, POST } from '@/app/api/manage/route'\nexport { NextRequest } from 'next/server'\nexport { clearCountrySettingsCache } from '@/lib/country-settings'", {
      stubs: { '@/lib/auth/admin': `export async function verifyAdmin() { return !!globalThis.__isAdmin }\nexport async function adminUser() { return null }`,
        '@/lib/supabase/server': `export async function createSupabaseServerClient() { return { auth: { getUser: async () => ({ data: { user: null }, error: null }) } } }` },
    })
    const REAL = { id: 'real-truck-1', name: 'Real Truck', slug: 'real-truck-1', dashboard_token: 'real-token-0000000000000001', country: 'GB', operator_id: 'op-1', plan: 'trial', timezone: null }
    const mpg = db({ ...demoSeed(), trucks: [...demoSeed().trucks, REAL], truck_users: [], operators: [] }); M.clearCountrySettingsCache?.()
    const mpost = body => kit.quietAsync(() => M.POST(new M.NextRequest('http://hatchgrab.localhost:3000/api/manage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })))
    const mget = tok => kit.quietAsync(() => M.GET(new M.NextRequest(`http://hatchgrab.localhost:3000/api/manage?token=${tok}`)))
    globalThis.__isAdmin = false; sent.length = 0
    const inv = await mpost({ token: TOKEN, action: 'invite_team_member', email: 'victim@example.com', name: 'X', role: 'staff', vanIds: ['van-1'] })
    const invBody = await inv.json().catch(() => ({}))
    t('a demo token cannot invite a team member: 403 demo_not_available — no login made, no row, no email', inv.status === 403 && invBody.code === 'demo_not_available'
      && rows(mpg, 'truck_users').length === 0 && !sent.some(x => x.url.includes('brevo')), JSON.stringify(invBody))
    const blocked = []
    for (const action of ['update_settings', 'update_truck', 'upsert_item', 'delete_item', 'disconnect_whatsapp', 'get_team', 'update_business_details', 'upsert_event'])
      if ((await (await mpost({ token: TOKEN, action })).json().catch(() => ({}))).code !== 'demo_not_available') blocked.push(action)
    t('…nor any other Manage action outside the demo dashboard\'s five (settings, menu, events, WhatsApp, team, business details)', blocked.length === 0, JSON.stringify(blocked))
    const allowed = []
    for (const action of ['get_vans', 'menu_review_state']) allowed.push([action, (await (await mpost({ token: TOKEN, action })).json().catch(() => ({}))).code ?? 'ok'])
    t('the actions the demo dashboard sends still work for a demo visitor (get_vans, menu_review_state …)', allowed.every(([, c]) => c !== 'demo_not_available'), JSON.stringify(allowed))
    t('the demo allowlist is exactly what app/(app)/dashboard/[token]/page.tsx sends — and nothing the walkthrough or the demo kitchen sends',
      JSON.stringify(DK2.manageAllowlist(read('app/api/manage/route.ts'))) === JSON.stringify(['menu_review_state', 'get_vans', 'update_van_settings', 'upsert_van_category', 'private_link'])
      && DK2.manageAllowlist(read('app/api/manage/route.ts')).every(a => read('app/(app)/dashboard/[token]/page.tsx').includes(`action:'${a}'`))
      // ⚠️ RE-PINNED (demo-kitchen-3): the walkthrough's board is components/demo/DemoBoard.tsx (the dashboard); it sends no Manage action itself.
      && !/\/api\/manage/.test(read('components/demo/DemoBoard.tsx') + read('components/demo/DemoWalkthrough.tsx')))
    const g = await mget(TOKEN); const gb2 = await g.json().catch(() => ({}))
    t('a demo visitor gets no Manage data (GET → 403 demo_not_available)', g.status === 403 && gb2.code === 'demo_not_available', JSON.stringify({ s: g.status, c: gb2.code }))
    globalThis.__isAdmin = true
    const ad = await mpost({ token: TOKEN, action: 'get_team' }); const adB = await ad.json().catch(() => ({}))
    t('a signed-in ADMIN keeps every Manage action on a demo (outreach menus, previews)', adB.code !== 'demo_not_available', JSON.stringify({ s: ad.status, c: adB.code }))
    globalThis.__isAdmin = false
    const ri = await mpost({ token: REAL.dashboard_token, action: 'invite_team_member', email: 'x@example.com', role: 'staff', vanIds: [] })
    const rg = await mget(REAL.dashboard_token)
    t('an OPERATOR truck\'s token with no sign-in is refused exactly as before (401 sign-in required) — the demo rules never apply to it',
      ri.status === 401 && rg.status === 401 && (await ri.json().catch(() => ({}))).code !== 'demo_not_available', JSON.stringify({ ri: ri.status, rg: rg.status }))
    // The token-only routes: every one refuses a demo visitor right after finding the truck; till/archive already refused every demo caller.
    const routes = DK2.TOKEN_ROUTES
    const missing = routes.filter(f => (read(f).match(/if \(await isDemoVisitor\(req, String\(truck\.id\)\)\) return NextResponse\.json\(manageErrorBody\(await localeForTruck\(truck\), 'demo_not_available'\), \{ status: 403 \}\)/g) || []).length !== DK2.GUARD_COUNT[f])
    t(`the ${routes.length} token routes (AI menu/schedule/allergen reading, menu commit, WhatsApp ×2, weekly post, paperwork, native bind-device) refuse a demo visitor after the truck lookup`, missing.length === 0, JSON.stringify(missing))
    t('till/archive already refused every demo caller (owner_only for via === \'demo\') — unchanged', /access\.via === 'demo'\) return NextResponse\.json\(\{ error: 'Only the truck owner can ask for an archive', code: 'owner_only' \}/.test(read('app/api/till/archive/route.ts')))
    // (d) — the visitor's email is out of /api/dashboard's demo block.
    const dash = read('app/api/dashboard/route.ts')
    const block = dash.slice(dash.indexOf('let demo: {'), dash.indexOf('// ── ⚠️ TEMPORARY — CARD-PAYMENT READINESS'))
    t('(d) /api/dashboard\'s demo block no longer carries `email` (demo_sessions.email stays server-side); its other fields are unchanged',
      block.length > 100 && !/\bemail\b/.test(block.replace(/\/\/.*$/gm, '')) && /extraction_source: \(session\.extraction_source/.test(block) && /first_opened_at:\s+\(session\.first_opened_at/.test(block))
    // ── 🔴 UNCHANGED FOR OPERATOR TRUCKS: every demo-kitchen-2 edit to a file a real truck runs, undone, gives de650ec7 back byte for byte,
    //    and every one of those edits sits behind a demo gate (lib/demo-guard, isDemoIdentifier, the kitchen screen's `inWalk`).
    const undo = DK2.undoAll(read)
    t(`every demo-kitchen-2 edit to a shared file (${undo.files} files, ${undo.pairs} edits), undone, gives the file before demo-kitchen-2 back byte for byte`, undo.mismatch.length === 0, JSON.stringify(undo.mismatch))
    t('…and every one of those edits adds a demo gate (inWalk / demoWalk / isDemoVisitor / isDemoIdentifier / isDemoTruck / byAdmin) or only removes the demo block\'s email', undo.ungated.length === 0, JSON.stringify(undo.ungated).slice(0, 600))
  }

  // ⚠️ RE-PINNED (demo-kitchen-3, 7 December 2026, docs/demo-kitchen-3-report.md): the walkthrough's step 2 is the REAL OPERATOR
  // DASHBOARD now (demo-kitchen-2 mounted the kitchen screen, which is back to its pre-demo-kitchen-2 self); this section checks the
  // dashboard's walkthrough mode in its place. demo-kitchen-2's four gaps stay closed (§11–12).
  head('13 · demo-kitchen-2 (c) + demo-kitchen-3 (A) — a token claim takes only an unclaimed demo; the REAL dashboard in the walkthrough')
  {
    const sig = read('app/api/signup/route.ts')
    t('(c) /api/signup: ONE claim, by token or slug, and it always requires claimed_by_operator_id IS NULL — a token no longer overwrites a claim',
      /\.update\(\{ claimed_by_operator_id: operator\.id \}\)\.eq\('truck_id', demoTruck\.id\)\.is\('claimed_by_operator_id', null\)/.test(sig) && !/byToken\.data \? claim/.test(sig))
    const dash = read('app/(app)/dashboard/[token]/page.tsx')
    t('the dashboard honours `demoWalk` only for a demo token (walk = isDemo && demoWalk) — inert for every operator truck; as a page it still takes `params`',
      /const walk=isDemo&&demoWalk\?demoWalk:null/.test(dash) && /const inWalk=walk!==null/.test(dash) && /const isDemo=token\.startsWith\('demo-'\)/.test(dash)
      && /export default function DashboardPage\(\{params,demoWalk\}:\{params:Promise<\{token:string\}>;demoWalk\?:DemoWalk\}\) \{\s*\n\s*const\{token\}=use\(params\)/.test(dash))
    t('…in the walkthrough it shows ONLY this tab\'s orders (both places the board takes orders), shows the Ready step, and never restarts the demo or rewrites the address',
      (dash.match(/mergeOrders\(prev,keepWalkOrders\(/g) || []).length === 2 && (dash.match(/effectiveOrderReady=\{inWalk\|\|effectiveOrderReady\}/g) || []).length === 2
      && /if\(!isDemo\|\|inWalk\)return/.test(dash) && /if\(typeof window==='undefined'\|\|inWalk\)return/.test(dash) && /const demoFirstOpenPending=!!\(isDemo&&!inWalk&&/.test(dash) && /if\(!w\)return list/.test(dash))
    const hidden = ['{!inWalk&&<AppLockGate />}', '{isDemo&&!inWalk&&<DemoModeBanner', '{!inWalk&&<KeepAwakePrompt', "{!inWalk&&<AppLink href={`/manage/${token}`}", '{inWalk?null:isDemo?(',
      "{!inWalk&&<span className={isDemo ? 'sm:hidden' : undefined}>", '{!inWalk&&<button onClick={handleOpenKDS}', "filter(([tab])=>!(inWalk&&tab==='settings'))", '{!inWalk&&<button onClick={toggleKeepScreenOn}']
    t('…and hides what would end the demo or leave the dashboard: the app lock, its demo banner, the keep-awake prompt, the Manage link (token), the event controls (finish / cancel), the user menu (kitchen-screen link with the token), the kitchen-screen button, Settings, the screen and sound toggles',
      hidden.every(h => dash.includes(h)), JSON.stringify(hidden.filter(h => !dash.includes(h))))
    t('…with a small "Demo" marker in its own HatchGrab header in place of the banner', /\{inWalk&&<span className="[^"]*" data-demo-marker>\{walk\?\.marker\?\?'Demo'\}<\/span>\}/.test(dash))
    const aop = read('components/dashboard/AddOrderPanel.tsx')
    t('Add order works in the walkthrough: the new order\'s key joins this tab\'s keys (optional onOrderKey, passed only by the walkthrough)',
      (aop.match(/onOrderKey\?\.\(orderKey\)/g) || []).length === 2 && /onOrderKey=\{walk\?\.addOrderKey\}/.test(dash))
    const walk = read('components/demo/DemoWalkthrough.tsx'), board = read('components/demo/DemoBoard.tsx'), tryPage = read('app/(app)/try/[slug]/page.tsx'), dPage = read('app/(app)/try/[slug]/dashboard/page.tsx'), tok = read('lib/demo-kitchen-token.ts')
    t('the walkthrough mounts the REAL dashboard (phone: inline, full screen; laptop: /try/<slug>/dashboard framed on the right) — the kitchen-screen mount is gone',
      /<DemoBoard token=\{kitchenToken\} slug=\{slug\} mode="inline"/.test(walk) && /src=\{`\/try\/\$\{encodeURIComponent\(slug\)\}\/dashboard`\}/.test(walk) && !/DemoKitchen|\/kitchen`/.test(walk)
      && /import DashboardPage from '@\/app\/\(app\)\/dashboard\/\[token\]\/page'/.test(board) && /<DashboardPage params=\{params\} demoWalk=\{walk\} \/>/.test(board) && /const params = useMemo\(\(\) => Promise\.resolve\(\{ token \}\), \[token\]\)/.test(board)
      && !fs.existsSync(path.join(kit.REPO, 'components/demo/DemoKitchen.tsx')) && !fs.existsSync(path.join(kit.REPO, 'app/(app)/try/[slug]/kitchen/page.tsx')))
    t('the kitchen screen is back to its pre-demo-kitchen-2 self, byte for byte (no walkthrough mode left in it)', read('app/(app)/dashboard/[token]/kds/page.tsx') === DK2.atStart('app/(app)/dashboard/[token]/kds/page.tsx'))
    t('the token is resolved on the server from the slug, demo trucks only (slug, truck id and token all `demo-`), and only on the board views',
      /isDemoIdentifier\(s\)/.test(tok) && /isDemoIdentifier\(String\(data\.id\)\)/.test(tok) && /isDemoIdentifier\(String\(data\.dashboard_token/.test(tok) && /import 'server-only'/.test(tok)
      && /view === 'kitchen' \? await demoKitchenToken\(slug\) : null/.test(tryPage) && /await demoKitchenToken\(slug\)/.test(dPage))
    t('no page address, link or email of the demo carries a dashboard token (the walkthrough builds only /try/… and /trucks/…/order addresses)',
      !/href=\{`\/dashboard|\/dashboard\/\$\{/.test(walk + board + tryPage + dPage) && !/dashboard_token|\/api\/demo\/return\?t=/.test(read('app/api/demo/save-email/route.ts').replace(/\/\/.*$/gm, '').replace(/eq\('dashboard_token', token\)/, '')))
    // demo-kitchen-4: one line, "Your order is here. Tap Ready to finish." — no "Step 2 of 3", no title; Ready only (demos auto-accept).
    t('the guide: ONE line, "Your order is here. Tap {button} to finish.", beside the visitor\'s own card\'s Ready button (its translated label, found by the card id) — no step label, no title; it never takes a tap',
      /const label = target === 'ready' \? tCard\('ready'\) : null/.test(board) && /cardId=\{orderAnchorId\(newest\.orderKey, true\)\}/.test(board)
      && /pointer-events-none/.test(board) && /body=\{t\('boardGuide', \{ button: label \}\)\}/.test(board) && !/t\('step2'\)|t\('boardTitle'\)/.test(board))
    t('after Ready the order stays on the board as Ready (the dashboard keeps ready orders in its list) and "That\'s it" shows with the same buttons',
      /const confirmedOrders=eventOrders\.filter\(o=>\['confirmed','modified','cooking','ready'\]\.includes\(o\.status\)\)/.test(dash)
      && /setupLabel=\{variant === 'sheet' \? t\('startFree', \{ months \}\) : t\('bandStart'\)\}/.test(walk) && /\{t\('tryAnother'\)\}/.test(walk) && /\{t\('orderAgain'\)\}/.test(walk))
    const NS = read('lib/i18n/namespaces.ts')
    const list = name => (new RegExp(`\\n  ${name}: \\[([\\s\\S]*?)\\]`).exec(NS) || [])[1] || ''
    const words = l => (l.replace(/\/\/.*$/gm, '').match(/'[^']+'/g) || []).map(x => x.slice(1, -1))
    t('the walkthrough sends every namespace the dashboard reads', words(list('dashboard')).every(n => words(list('walkthrough')).includes(n)), JSON.stringify(words(list('dashboard')).filter(n => !words(list('walkthrough')).includes(n))))
    const act = read('app/api/dashboard/action/route.ts')
    t('the real buttons are counted for a demo (cooking_started, ready_pressed) — and a demo\'s Ready still emails nobody',
      /if \(isDemoIdentifier\(truck\.id\)\) await recordDemoEvent\(supabase, \{ demoId: truck\.id, event: 'ready_pressed'/.test(act)
      && /if \(isDemoIdentifier\(truck\?\.id\)\) \{\s*console\.log\(`\[dashboard\/action\] demo truck/.test(act))
    const en = JSON.parse(read('messages/en-GB.json'))
    const bad = DK2.bannerButtonMismatches(kit.REPO)
    t('(demo-kitchen-2 PART C) the order page\'s demo button for an uploaded menu reads "Start free, keep my menu →" in every message file',
      en.demoGetStarted.upload.bannerButton === 'Start free, keep my menu →' && en.demoGetStarted.saveOnly.bannerButton === 'Save my menu →' && bad.length === 0, JSON.stringify(bad))
  }

  head('14 · demo-kitchen-2 (D) — the founder\'s one follow-up email, from the hourly sweep')
  {
    const FU = await kit.bundle('dk2-followup', "export * from '@/lib/demo-followup'\nexport { clearCountrySettingsCache } from '@/lib/country-settings'", {
      stubs: { '@/lib/auth/admin': `export async function verifyAdmin() { return false }` },
    })
    const at = (iso) => new Date(iso)
    const NOWF = at('2026-12-07T12:00:00Z')   // 12:00 in London
    const ago = mins => new Date(NOWF.getTime() - mins * 60_000).toISOString()
    const mk = (id, over = {}) => ({ truck_id: id, visitor_email: `${id}@example.com`, discovery_truck_id: null, claimed_by_operator_id: null, followup_sent_at: null, created_at: ago(70), expires_at: '2026-12-08T12:00:00Z', ...over })
    const trucks = ids => ids.map(([id, country, tz]) => ({ id, country, timezone: tz }))
    const NL = { ...snake(SEEDS.gbFromSeed()), country_code: 'NL', locale: 'nl-NL', default_timezone: 'Europe/Amsterdam', enabled: true }
    const seed = () => db({
      country_settings: [...gb(), NL],
      demo_sessions: [mk('demo-due'), mk('demo-young', { created_at: ago(30) }), mk('demo-old', { created_at: ago(25 * 60) }), mk('demo-claimed', { claimed_by_operator_id: 'op-1' }),
        mk('demo-outreach', { discovery_truck_id: 'dt-1' }), mk('demo-noemail', { visitor_email: null }), mk('demo-sent', { followup_sent_at: ago(10) }), mk('demo-nomenu'),
        mk('demo-night', {}), mk('demo-nl')],
      trucks: trucks([['demo-due', 'GB', null], ['demo-young', 'GB', null], ['demo-old', 'GB', null], ['demo-claimed', 'GB', null], ['demo-outreach', 'GB', null], ['demo-noemail', 'GB', null],
        ['demo-sent', 'GB', null], ['demo-nomenu', 'GB', null], ['demo-night', 'GB', 'Pacific/Auckland'], ['demo-nl', 'NL', null]]),
      menu_items_db: ['demo-due', 'demo-young', 'demo-old', 'demo-claimed', 'demo-outreach', 'demo-noemail', 'demo-sent', 'demo-night', 'demo-nl'].map((id, i) => ({ id: `i${i}`, truck_id: id, is_active: true })),
      demo_events: [],
    })
    const out = []
    const rec = async msg => { out.push(msg); return 'sent' }
    let pg = seed(); FU.clearCountrySettingsCache?.()
    const run1 = await kit.quietAsync(() => FU.sendDueFollowups(pg, NOWF, rec))
    const to = out.map(m => m.to).sort()
    t('sends to a LANDING demo with an email, built an hour ago, unclaimed, with a menu — once each (here: the GB and NL demos)',
      JSON.stringify(to) === JSON.stringify(['demo-due@example.com', 'demo-nl@example.com']) && run1.sent === 2, JSON.stringify({ to, run1 }))
    t('…never: under an hour old, over 24 hours old, claimed by a sign-up, an outreach demo, no email, already sent, or no menu built',
      !to.some(x => /young|old|claimed|outreach|noemail|sent|nomenu/.test(x)))
    t('never between 21:00 and 08:00 on the demo truck\'s clock — Auckland at 01:00 is HELD, not sent (and not marked)', run1.held === 1 && !to.includes('demo-night@example.com')
      && rows(pg, 'demo_sessions').find(r => r.truck_id === 'demo-night').followup_sent_at === null, JSON.stringify(run1))
    t('marked as sent (followup_sent_at) and counted (followup_sent, landing)', rows(pg, 'demo_sessions').filter(r => ['demo-due', 'demo-nl'].includes(r.truck_id)).every(r => r.followup_sent_at === NOWF.toISOString())
      && rows(pg, 'demo_events').filter(e => e.event === 'followup_sent' && e.source === 'landing').length === 2)
    out.length = 0
    const run2 = await kit.quietAsync(() => FU.sendDueFollowups(pg, at('2026-12-07T13:00:00Z'), rec))
    t('the next hour\'s run sends nothing twice (only the demo that has now turned an hour old goes)', !out.some(m => /demo-(due|nl)@/.test(m.to)) && out.every(m => m.to === 'demo-young@example.com'), JSON.stringify({ run2, to: out.map(m => m.to) }))
    const w = FU.inSendWindow
    t('the window on the truck\'s own clock: 08:29 no, 08:30 yes, 20:59 yes, 21:00 no (London, in winter and in summer)',
      !w(at('2026-12-07T08:29:00Z'), 'Europe/London') && w(at('2026-12-07T08:30:00Z'), 'Europe/London') && w(at('2026-12-07T20:59:00Z'), 'Europe/London') && !w(at('2026-12-07T21:00:00Z'), 'Europe/London')
      && w(at('2026-07-07T07:30:00Z'), 'Europe/London') && !w(at('2026-07-07T07:29:00Z'), 'Europe/London'))
    // A refused send is un-marked (the next hour retries); an unknown outcome stays marked (never a second copy).
    pg = seed(); FU.clearCountrySettingsCache?.()
    await kit.quietAsync(() => FU.sendDueFollowups(pg, NOWF, async m => (m.to.startsWith('demo-due') ? 'refused' : 'unknown')))
    t('Brevo refusing a send → un-marked, retried next hour; an unknown outcome → left marked, never sent twice',
      rows(pg, 'demo_sessions').find(r => r.truck_id === 'demo-due').followup_sent_at === null && rows(pg, 'demo_sessions').find(r => r.truck_id === 'demo-nl').followup_sent_at === NOWF.toISOString()
      && !rows(pg, 'demo_events').some(e => e.event === 'followup_sent'))
    t('with no sender (no Brevo key) nothing is claimed or sent', (await FU.sendDueFollowups(seed(), NOWF, null)).due === 0)
    // The words and the sender.
    const enW = FU.followupWords('en-GB'), nlW = FU.followupWords('nl-NL')
    t('the approved English, word for word', enW.subject === 'Thanks for trying HatchGrab' && enW.greeting === 'Hi,'
      && enW.intro === "I'm Dominic, the founder of HatchGrab. Thanks so much for trying the demo with your menu."
      && enW.help === "If you have any questions, or would like a hand setting up your truck, just reply to this email. I'll get back to you personally and I'm always happy to help."
      && enW.signoff === 'Best wishes,' && enW.role === 'Founder, HatchGrab' && enW.stop === `Reply "stop" and I won't email you again.`, JSON.stringify(enW))
    t('in the demo\'s language (Dutch for a Dutch demo), in every language base', nlW.subject !== enW.subject && nlW.intro.includes('Dominic') && DK2.followupMissing(kit.REPO).length === 0, JSON.stringify(DK2.followupMissing(kit.REPO)))
    const r = FU.renderFollowup(enW)
    t('plain and personal: no banner, no image, no button, no link — the greeting, two paragraphs, the signature (Dominic, Founder, HatchGrab) and the stop line',
      !/<img|<a |href=|<h\d|background:/.test(r.html) && r.html.includes('Best wishes,<br>Dominic<br>Founder, HatchGrab') && r.text.includes(`Reply "stop"`) && r.html.includes('Reply &quot;stop&quot;'))
    sent.length = 0
    await FU.brevoFollowupSender('k')({ to: 'hello@hatchgrab.com', ...r })
    const m = sent.find(x => x.url.includes('api.brevo.com'))?.body
    t('sent as "Dominic from HatchGrab" from the existing verified address, reply-to hello@hatchgrab.com', m && m.sender.name === 'Dominic from HatchGrab' && m.sender.email === 'hello@hatchgrab.com' && m.replyTo.email === 'hello@hatchgrab.com' && m.textContent && m.htmlContent, JSON.stringify(m && { sender: m.sender, replyTo: m.replyTo }))
    const cron = read('app/api/cron/demo-cleanup/route.ts')
    t('sent by the EXISTING hourly demo sweep (no new cron), after the deletions, in its own try/catch, and logged (followups_sent)',
      /sendDueFollowups\(supabase, new Date\(\), apiKey \? brevoFollowupSender\(apiKey\) : null\)/.test(cron) && cron.indexOf('sendDueFollowups(') > cron.indexOf('ORPHAN SWEEP') && /followups_sent: followups\?\.sent \?\? 0/.test(cron)
      && JSON.stringify(JSON.parse(read('vercel.json')).crons.filter(c => /demo/.test(c.path))) === JSON.stringify([{ path: '/api/cron/demo-cleanup', schedule: '0 * * * *' }]))
    t('the migration: followup_sent_at, the funnel step and the log column — additive only', /add column if not exists followup_sent_at timestamptz/.test(read('supabase/migrations/20261153_demo_kitchen_2.sql'))
      && /'followup_sent'/.test(read('supabase/migrations/20261153_demo_kitchen_2.sql')) && !/\b(update|delete from|truncate)\b/i.test(read('supabase/migrations/20261153_demo_kitchen_2.sql').replace(/--.*$/gm, '')))
  }

  head('15 · demo-kitchen-2 (E) — an admin\'s own steps are not counted; Admin › Demos shows the country and the UK date and time')
  {
    const F2 = await kit.bundle('dk2-events', "export { recordDemoEvent, DEMO_EVENTS } from '@/lib/demo-events'")
    const pg = db({ demo_events: [] })
    await F2.recordDemoEvent(pg, { demoId: 'demo-a', event: 'menu_viewed', source: 'landing', byAdmin: true })
    await F2.recordDemoEvent(pg, { demoId: 'demo-a', event: 'menu_viewed', source: 'landing', byAdmin: false })
    t('a step taken by a signed-in admin is not recorded; a visitor\'s is', rows(pg, 'demo_events').length === 1)
    const callers = { 'app/api/demo/walkthrough/route.ts': 4, 'app/api/demo/route.ts': 4, 'app/api/orders/submit/route.ts': 1, 'app/api/signup/route.ts': 1, 'app/api/dashboard/action/route.ts': 2 }
    const short = Object.entries(callers).filter(([f, n]) => (read(f).match(/recordDemoEvent\([^\n]*byAdmin/g) || []).length !== n)
    t('every open and action passes byAdmin (walkthrough open / Start free, landing builds, orders, sign-up, the real kitchen screen\'s buttons) — outreach BUILD counts are kept (building a prospect\'s demo is the admin\'s act)',
      short.length === 0 && !/byAdmin/.test(read('app/api/admin/provision-demo/route.ts')), JSON.stringify(short))
    const tab = read('components/admin/DemosTab.tsx')
    t('Admin › Demos: Created (UK) and Country are the first two columns — the date AND time on Europe/London, the country by name with its code',
      // ⚠️ RE-PINNED (demo-kitchen-3): the two formats moved into lib/admin-format.ts, shared with Admin › Trucks (same output).
      /<th className="px-2 py-2">Created \(UK\)<\/th><th className="px-2 py-2">Country<\/th>/.test(tab) && /const when = \(iso: string \| null\) => whenUK\(iso\)/.test(tab)
      && /timeZone: 'Europe\/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'/.test(read('lib/admin-format.ts'))
      && /new Intl\.DisplayNames\(\['en-GB'\], \{ type: 'region' \}\)/.test(read('lib/admin-format.ts')) && /\['followup_sent', 'Follow-up sent'\]/.test(tab))
    t('every way back into a demo reuses it — no reopen path inserts a demo_sessions row or a truck (all session writes upsert on truck_id; return and Admin rebuild pass existingTruckId)',
      (read('lib/demo-session.ts').match(/\.upsert\(/g) || []).length === (read('lib/demo-session.ts').match(/onConflict: 'truck_id'/g) || []).length
      && /existingTruckId: truck\.id as string/.test(read('app/api/demo/return/route.ts')) && /fd\.append\('existingTruckId', prospect\.demoTruckId\)/.test(read('components/admin/CreateDemoModal.tsx'))
      && !/from\('demo_sessions'\)\.insert|from\('trucks'\)\.insert/.test(read('lib/demo-restart.ts') + read('app/api/demo/walkthrough/route.ts') + read('app/demo/[ref]/route.ts') + read('app/api/demo/restart/route.ts')))
  }

  head('16 · demo-kitchen-3 (B–F) — the slim strip, Admin › Demos and Trucks, the link email, no token in admin\'s links')
  {
    const ord = read('app/(app)/trucks/[slug]/order/page.tsx')
    // demo-kitchen-4 re-pinned (B): the strip says only "Demo" (demo.marker) and is the strip at every width; the step bar is "Place an order".
    t('(B) the order page shows ONE slim line at every width — "Demo" (truncates) and "Start free →" (never truncates; opens sign-up); the full banner is gone',
      !/<DemoModeBanner/.test(ord) && /<div className="flex items-center gap-2 h-7 px-3[^"]*" data-demo-slim>/.test(ord)
      && /<p className="min-w-0 flex-1 truncate[^"]*" data-demo-slim-text>\{tDemo\('marker'\)\}<\/p>/.test(ord) && /setupLabel=\{tDemo\('slimStart'\)\}\s*\n\s*className="shrink-0 whitespace-nowrap/.test(ord))
    t('(B) the step bar: "Place an order", no "Step 1 of 3"', /data-demo-step className="[^"]*">\{tWalk\('barOrder'\)\}<\/div>/.test(ord) && !/step1Short|tWalk\('step1'\)/.test(ord))
    const en = JSON.parse(read('messages/en-GB.json'))
    t('(B) the English words', en.demo.slimStart === 'Start free →' && en.demo.marker === 'Demo' && en.demoWalk.barOrder === 'Place an order')
    const miss = DK2.dk3Missing(kit.REPO)
    t('(A, B, E) every language base carries the new words (the strip, the marker, the step label, the guide) and the link email\'s new instruction with that language\'s own button words', miss.length === 0, JSON.stringify(miss).slice(0, 600))
    t('(E) the link email: "To keep your menu, tap “Start free, keep my menu” in the demo before it’s deleted." — the deletion date kept; no "Save my menu", no 14 days',
      /on \{date\}\. To keep your menu, tap “Start free, keep my menu” in the demo before it’s deleted\.$/.test(en.demoLinkEmail.deletion) && /after 24 hours\. To keep your menu, tap “Start free, keep my menu” in the demo before it’s deleted\.$/.test(en.demoLinkEmail.deletionSoon)
      && !/Save my menu|14 days/.test(en.demoLinkEmail.deletion + en.demoLinkEmail.deletionSoon) && en.demoGetStarted.saveOnly.bannerButton === 'Save my menu →')
    const tab = read('components/admin/DemosTab.tsx')
    t('(C) Admin › Demos sends the native app\'s sign-in (it was refused in the app, and every tile drew 0) and shows "—", never 0, until real counts arrive',
      (tab.match(/headers: await nativeAuthHeader\(\)/g) || []).length === 2 && /!data \|\| data\.funnelAvailable === false \|\| typeof data\.funnel\?\.\[key\] !== 'number' \? '—' : data\.funnel\[key\]/.test(tab))
    const adm = read('app/(app)/admin/page.tsx'), pay = read('lib/admin-payload.ts'), fmt = read('lib/admin-format.ts')
    // demo-kitchen-4 re-pinned (D): two columns now (§17 checks them); the reads and the format are demo-kitchen-3's.
    t('(D) Admin › Trucks: Created (UK date and time) and Country (name and code) beside Name, for every row; the reads carry created_at (trucks) and created_at + country (discovery)',
      /data-th-created>Created \(UK\)<\/th>/.test(adm) && /data-truck-created>\{whenUK\(isOp \? r\.op\.created_at : r\.dt\.created_at\)\}/.test(adm)
      && /TRUCK_COLUMNS = 'id,name,slug,country,timezone,created_at,/.test(pay) && /excluded, created_at, country'\)/.test(pay) && /timeZone: 'Europe\/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'/.test(fmt))
    const widths = [...(adm.slice(adm.indexOf('<colgroup>'), adm.indexOf('</colgroup>')).matchAll(/width: '([\d.]+)rem'/g))].map(m => Number(m[1]))
    // demo-kitchen-4: "fits a 1024px laptop" was wrong (the admin body's 32px padding leaves 958px there); the rule now is the sum Admin
    // › Trucks was given — 62.75rem, the whole table from a ~1090px window, one line per date on the 1512 laptop (demo-2-screens measures it).
    t('(D) …and the table\'s columns sum to 62.75rem at most (the whole table from a ~1090px window; Created 6.5rem and Country 6rem, one line each on the laptop)', widths.length === 13 && widths.reduce((a, b) => a + b, 0) <= 62.75 && widths[1] === 6.5 && widths[2] === 6, JSON.stringify(widths))
    const modal = read('components/admin/CreateDemoModal.tsx'), prov = read('app/api/admin/provision-demo/route.ts')
    t('(F) Create Demo and the admin demo panel offer /try/<slug>; no dashboard or kitchen-screen link and no dashboard token in the response; a demo row in Admin › Trucks opens /try/<slug>',
      /walkthrough: `\/try\/\$\{result\.slug\}`/.test(prov) && !/dashboard: `\/dashboard\/|kds: `\/dashboard\/|dashboard_token: result\.dashboardToken/.test(prov)
      && /dashboard: data\.urls\?\.walkthrough \?\? ''/.test(modal) && /\['Demo', demoResult\.urls\.walkthrough\]/.test(adm) && !/demoResult\.urls\.(dashboard|kds)/.test(adm)
      && /r\.op\.id\.startsWith\('demo-'\) && r\.op\.slug \? linkBtn\(`\/try\/\$\{r\.op\.slug\}`, '🖥'\)/.test(adm))
  }

  head('17 · demo-kitchen-4 — the scaled-back wording, "Questions?" (the contact form\'s backend), Admin › Trucks\' two columns, the clean-up label')
  {
    const en = JSON.parse(read('messages/en-GB.json'))
    const W4 = en.demoWalk
    // (A) Dominic's exact English.
    const want = { barOrder: 'Place an order', barArrives: 'See it on your dashboard', barReady: 'Mark it ready', phoneLabel: 'Customer’s phone', kitchenLabel: 'Your dashboard',
      paymentPanel: 'Customers pay here', noOrders: 'No orders yet', boardGuide: 'Your order is here. Tap {button} to finish.', thatsIt: 'That’s it',
      startFree: '{months, plural, =0 {Start free, keep my menu} one {Start free for # month, keep my menu} other {Start free for # months, keep my menu}}',
      bandStart: 'Start free, keep my menu', tryAnother: 'Try another order', orderAgain: 'Order again', questions: 'Questions?', phoneReadyTitle: 'Order ready',
      loading: 'Setting up your demo…', failed: 'Something went wrong. Try again.', goneTitle: 'This demo has ended', goneButton: 'Build a new demo',
      endedTitle: 'This service has ended', startNew: 'Start a new service', backToMenu: 'Back to the menu', defaultName: 'Alex',
      askTitle: 'Ask a question', askPlaceholder: 'Your question', askSend: 'Send', askReply: 'I’ll reply by email.', askSent: 'Sent. I’ll reply by email.' }
    const off = Object.entries(want).filter(([k, v]) => W4[k] !== v).map(([k]) => k)
    t('(A) every English string is Dominic\'s, word for word (the strip\'s "Demo" is demo.marker; "Start free →" is demo.slimStart)', off.length === 0 && en.demo.marker === 'Demo' && en.demo.slimStart === 'Start free →', JSON.stringify(off))
    t('(A) the link email: "watch the order arrive on your dashboard"', /then watch the order arrive on your dashboard\./.test(en.demoLinkEmail.intro) && !/kitchen/i.test(en.demoLinkEmail.intro))
    const retiredLeft = []
    for (const f of fs.readdirSync(path.join(kit.REPO, 'messages')).filter(f => f.endsWith('.json'))) {
      const m = JSON.parse(read(`messages/${f}`))
      for (const k of DK2.DK4_RETIRED) if (k.split('.').reduce((o, x) => (o == null ? o : o[x]), m) !== undefined) retiredLeft.push(`${f}:${k}`)
    }
    t('(A) the keys nothing uses any more are gone from all message files (Step N of 3, "Alex has just been told…", "That\'s HatchGrab…", "Collect it at the truck", nothing is charged, the long ended / expired explanations, the email note)', retiredLeft.length === 0, retiredLeft.slice(0, 12).join(' '))
    const usedKeys = new Set()
    for (const f of ['components/demo/DemoWalkthrough.tsx', 'components/demo/DemoBoard.tsx', 'components/demo/DemoQuestion.tsx']) for (const m of read(f).matchAll(/\bt\('([A-Za-z]+)'/g)) usedKeys.add(m[1])
    for (const m of read('app/(app)/trucks/[slug]/order/page.tsx').matchAll(/tWalk\('([A-Za-z]+)'/g)) usedKeys.add(m[1])
    const unused = Object.keys(W4).filter(k => !usedKeys.has(k))
    t('(A) every demoWalk key left is used by the demo', unused.length === 0, JSON.stringify(unused))
    const walk = read('components/demo/DemoWalkthrough.tsx'), board = read('components/demo/DemoBoard.tsx'), ord = read('app/(app)/trucks/[slug]/order/page.tsx'), dash = read('app/(app)/dashboard/[token]/page.tsx')
    t('(A) laptop: no top banner; the step bar "Place an order · See it on your dashboard · Mark it ready"; "Customer\'s phone" and "Your dashboard"; the phone shows only "Order ready"',
      !/<DemoModeBanner/.test(walk) && /labels=\{\[t\('barOrder'\), t\('barArrives'\), t\('barReady'\)\]\}/.test(walk) && /\{t\('phoneLabel'\)\}/.test(walk) && /\{t\('kitchenLabel'\)\}/.test(walk)
      && /<p className="text-xl font-black text-slate-900">\{t\('phoneReadyTitle'\)\}<\/p>\s*\n\s*<\/div>/.test(walk))
    t('(A) after Ready: the band "That\'s it" · "Start free, keep my menu" · "Order again" · "Questions?"; the phone sheet "That\'s it" · "Start free for 3 months, keep my menu" · "Try another order" · "Questions?"',
      /\{t\('thatsIt'\)\}<\/p>\s*\n\s*<div className="flex items-center gap-5 shrink-0">\s*\n\s*\{startFree\('band'\)\}[\s\S]{0,300}\{t\('orderAgain'\)\}<\/button>\s*\n\s*\{questionsLink\(\)\}/.test(walk)
      && /data-walk-sheet[\s\S]{0,200}\{t\('thatsIt'\)\}<\/p>\s*\n\s*<div className="mt-4">\{startFree\('sheet'\)\}<\/div>[\s\S]{0,300}\{t\('tryAnother'\)\}<\/a>\s*\n\s*\{questionsLink\(\)\}/.test(walk))
    t('(A) only if something goes wrong: "This demo has ended" · "Build a new demo" · "Questions?"; "Something went wrong. Try again." with "Back to the menu"',
      /\{t\('goneTitle'\)\}<\/h1>\s*\n\s*<a href="\/"[^>]*>\{t\('goneButton'\)\}<\/a>\s*\n\s*<div className="mt-4">\{questionsLink\(\)\}<\/div>/.test(walk)
      && (walk.match(/<ErrorLine slug=\{slug\} text=\{t\('failed'\)\} back=\{t\('backToMenu'\)\} \/>/g) || []).length === 2)
    t('(A) order page: no email note; the payment panel only "Customers pay here"; a demo whose service ended says "This service has ended" with "Start a new service" (reopens /try/<slug> in the whole window)',
      !/tWalk\('formNote'\)|tWalk\('paymentTitle'\)/.test(ord) && /<p className="text-sm font-bold text-slate-700">\{tWalk\('paymentPanel'\)\}<\/p>/.test(ord)
      && /data-demo-ended>\{tWalk\('endedTitle'\)\}/.test(ord) && /\(window\.top \?\? window\)\.location\.href = `\/try\/\$\{encodeURIComponent\(slug\)\}`/.test(ord) && !/tOrder\('closedDemo'\)/.test(ord))
    t('(A) the dashboard, in the walkthrough only: "No orders yet" with no second line; the ended card without its explanation — a real dashboard unchanged (both gated on inWalk)',
      /orders\.length===0\?\(inWalk&&walk\?\.noOrders\?walk\.noOrders:tDash\('orders\.emptyNone'\)\)/.test(dash) && /\{!inWalk&&<p className="text-slate-300 text-xs mt-3">\{tDash\('orders\.updated'/.test(dash)
      && /\{!inWalk&&<p className="text-sm text-slate-600 mt-1">\s*\n\s*\{tDash\('demo\.endedBody'\)\}/.test(dash) && /noOrders: t\('noOrders'\)/.test(board))

    // (B) "Questions?" — the contact form's backend, driven with fakes.
    const Q = await kit.bundle('dk4-question', "export * from '@/lib/demo-question'\nexport { contactRenderToken, contactMail } from '@/lib/contact-server'\nexport { demoLabel } from '@/lib/inbox/read-model'", {})
    const SECRET = 'test-secret'
    const QNOW = new Date('2026-12-07T21:00:00Z')
    const okToken = Q.contactRenderToken(new Date(QNOW.getTime() - 10_000), SECRET)
    const DEMO = { id: 'demo-abc123', name: 'Frituur Bart', country: 'BE', createdAt: '2026-12-06T19:15:00Z', menuItems: 12 }
    const mk = (over = {}) => {
      const st = { rows: [], updates: [], mails: [], counts: [], limits: [] }
      const deps = {
        insert: async r => { st.rows.push(r); return { error: null } }, update: async (id, p) => { st.updates.push([id, p]); return { error: null } },
        limitIp: async k => { st.limits.push(['ip', k]); return true }, limitEmail: async k => { st.limits.push(['email', k]); return true }, limitDemo: async k => { st.limits.push(['demo', k]); return true },
        send: async m => { st.mails.push(m); return { ok: true, messageId: 'm1' } }, now: () => QNOW, newId: () => 'q-1', secret: SECRET, log: () => {},
        demoBySlug: async () => DEMO, count: async id => { st.counts.push(id) }, ...over,
      }
      return { st, deps }
    }
    const body = (o = {}) => ({ slug: 'demo-slug-1', email: 'Visitor@Example.be', message: 'Can I use my own card reader?', locale: 'nl-BE', rendered: okToken, website: '', ...o })
    {
      const { st, deps } = mk()
      const r = await Q.submitDemoQuestion(body(), '203.0.113.9', false, deps)
      const row = st.rows[0] || {}, mail = st.mails[0] || {}
      t('(B) a question is SAVED to contact_messages (topic question, page /try/<slug>) with the demo\'s context, then emailed to the support inbox Reply-To the visitor — and answers only ok',
        r.status === 200 && JSON.stringify(r.body) === '{"ok":true}' && row.topic === 'question' && row.page_path === '/try/demo-slug-1' && row.email === 'Visitor@Example.be'
        && row.demo && row.demo.demo_id === 'demo-abc123' && row.demo.truck_name === 'Frituur Bart' && row.demo.country === 'BE' && row.demo.language === 'nl-BE' && row.demo.menu_items === 12
        && row.demo.created_at === '2026-12-06T19:15:00Z' && row.demo.expired === false && mail.replyTo === 'Visitor@Example.be', JSON.stringify({ r, row, mail: { to: mail.to, replyTo: mail.replyTo } }))
      t('(B) …the email is clearly from a demo: subject "[HatchGrab contact] Demo question — Frituur Bart (Belgium, Dutch)", and the truck, country, language, menu items and when it was built',
        mail.subject === '[HatchGrab contact] Demo question — Frituur Bart (Belgium, Dutch)' && /^FROM A DEMO/.test(mail.text) && /Demo truck: Frituur Bart/.test(mail.text) && /Demo country: Belgium \(BE\)/.test(mail.text)
        && /Demo language: Dutch \(nl-BE\)/.test(mail.text) && /Menu items: 12/.test(mail.text) && /Demo built: Sunday,? 6 December 2026 at 19:15:00 GMT/.test(mail.text) && /Message:\nCan I use my own card reader\?/.test(mail.text), mail.text.split('\n').slice(4, 20).join(' | '))
      t('(B) …the send result is recorded on the row (the hourly retry handles a failure, as for the contact form), and question_sent is counted for the demo', st.updates[0]?.[1]?.email_status === 'sent' && JSON.stringify(st.counts) === '["demo-abc123"]')
      t('(B) …the contact form\'s two limits (per address, per email) AND the demo\'s own were asked, keyed on hashes — never the raw address or email', st.limits.map(l => l[0]).join(',') === 'ip,email,demo' && st.limits.every(l => /^[0-9a-f]{64}$/.test(l[1])))
      t('(B) the Admin inbox shows the context where the organisation goes', Q.demoLabel(row.demo) === 'Demo question · Frituur Bart · Belgium BE · Dutch · 12 menu items · built 6 Dec 2026, 19:15', Q.demoLabel(row.demo))
      t('(B) a contact-form message (no demo) is labelled as before', Q.demoLabel(null) === null && Q.demoLabel(undefined) === null)
    }
    {
      const { st, deps } = mk()
      const a = await Q.submitDemoQuestion(body({ website: 'http://spam' }), '203.0.113.9', false, deps)
      const b = await Q.submitDemoQuestion(body({ rendered: Q.contactRenderToken(new Date(QNOW.getTime() - 1000), SECRET) }), '203.0.113.9', false, deps)
      const c = await Q.submitDemoQuestion(body({ rendered: '123.abc' }), '203.0.113.9', false, deps)
      t('(B) bots — the trap field, too fast, a forged timestamp — are told "sent", and nothing is stored, sent, counted or limited', [a, b, c].every(r => r.body.ok) && !st.rows.length && !st.mails.length && !st.counts.length && !st.limits.length)
    }
    {
      const { st, deps } = mk()
      const a = await Q.submitDemoQuestion(body({ email: '' }), null, false, deps), b = await Q.submitDemoQuestion(body({ email: 'not-an-email' }), null, false, deps)
      const c = await Q.submitDemoQuestion(body({ message: 'Hi?' }), null, false, deps), d = await Q.submitDemoQuestion(body({ slug: 'pizzeria-gusto' }), null, false, deps)
      t('(B) the email is required and checked; the question needs the contact form\'s 10 characters; a slug that is not a demo is refused — nothing stored',
        a.body.fields?.email === 'emailRequired' && b.body.fields?.email === 'emailInvalid' && c.body.fields?.message === 'messageTooShort' && d.status === 400 && !st.rows.length)
    }
    for (const which of ['limitIp', 'limitEmail', 'limitDemo']) {
      const { st, deps } = mk({ [which]: async () => false })
      const r = await Q.submitDemoQuestion(body(), '203.0.113.9', false, deps)
      t(`(B) over the ${which === 'limitDemo' ? 'per-demo cap (5 an hour)' : which === 'limitIp' ? 'per-address limit' : 'per-email limit'} → 429, nothing stored`, r.status === 429 && r.body.code === 'rate_limited' && !st.rows.length)
    }
    {
      const { st, deps } = mk()
      await Q.submitDemoQuestion(body(), '203.0.113.9', true, deps)
      t('(B) a signed-in admin\'s question is delivered but NOT counted', st.rows.length === 1 && st.mails.length === 1 && st.counts.length === 0)
    }
    {
      const { st, deps } = mk({ demoBySlug: async () => null })
      await Q.submitDemoQuestion(body(), '203.0.113.9', false, deps)
      const row = st.rows[0] || {}
      t('(B) a question from a demo that has already ended is still delivered — marked "the demo had already ended", name "Demo visitor" — and not counted (there is no demo to count)',
        row.demo?.expired === true && row.demo?.demo_id === null && row.name === 'Demo visitor' && /\(the demo had already ended\)/.test(st.mails[0]?.text || '') && st.counts.length === 0)
    }
    {
      const { st, deps } = mk({ send: async () => ({ ok: false, error: 'Brevo 500' }) })
      const r = await Q.submitDemoQuestion(body(), '203.0.113.9', false, deps)
      t('(B) a failed send keeps the row as failed and still answers sent (the hourly job retries it)', r.body.ok && st.updates[0]?.[1]?.email_status === 'failed')
    }
    {
      const { st, deps } = mk({ insert: async () => ({ error: 'boom' }) })
      const r = await Q.submitDemoQuestion(body(), '203.0.113.9', false, deps)
      t('(B) a failed SAVE is the error answer — never a pretend success, and no email', r.status === 500 && !st.mails.length)
    }
    const plain = Q.contactMail({ id: 'x', created_at: QNOW.toISOString(), topic: 'question', name: 'Ana', email: 'ana@example.de', business_name: null, message: 'A question about plans.', country: 'GB', locale: 'en-GB', page_path: '/contact', ip_hash: null, email_status: null, provider_message_id: null, email_attempts: 0 })
    t('(B) a contact-form message\'s email is as before (no demo lines, the same subject)', plain.subject === '[HatchGrab contact] A question about HatchGrab — Ana (United Kingdom, English)' && /^Topic: /.test(plain.text) && !/DEMO/.test(plain.text))
    const route = read('app/api/demo/question/route.ts'), qc = read('components/demo/DemoQuestion.tsx'), lib = read('lib/demo-question.ts')
    t('(B) the route: HatchGrab host only, service role, the contact form\'s limiters plus demoQuestionRatelimit, the admin check, and a demo read that never touches an email',
      /if \(!isHatchGrabHost\(req\.headers\.get\('host'\) \|\| ''\)\)/.test(route) && /contactIpRatelimit, contactEmailRatelimit, demoQuestionRatelimit/.test(route) && /const byAdmin = await isAdminRequest\(req\)/.test(route)
      && /from\('trucks'\)\.select\('id, name, country, created_at'\)/.test(route) && !/demo_sessions|visitor_email/.test(route.replace(/\/\/.*$/gm, '')) && !/demo_sessions|visitor_email/.test(lib.replace(/\/\/.*$/gm, '')))
    t('(B) the email field is pre-filled ONLY from this browser (demoEmailFor — sessionStorage from the build), never fetched: the sheet makes one request, the POST',
      /useState\(\(\) => demoEmailFor\(slug\)\)/.test(qc) && (qc.match(/fetch\(/g) || []).length === 1 && /fetch\('\/api\/demo\/question'/.test(qc))
    t('(B) the sheet: "Ask a question", the question box ("Your question"), the email, "Send", "I\'ll reply by email."; then "Sent. I\'ll reply by email."; the contact form\'s trap field and render timestamp',
      /\{t\('askTitle'\)\}/.test(qc) && /placeholder=\{t\('askPlaceholder'\)\}/.test(qc) && /\{tForm\('form\.emailLabel'\)\}/.test(qc) && /t\('askSend'\)/.test(qc) && /\{t\('askReply'\)\}/.test(qc) && /\{t\('askSent'\)\}/.test(qc)
      && /name=\{CONTACT_TRAP_FIELD\}/.test(qc) && /rendered: renderToken/.test(qc) && /questionToken=\{contactRenderToken\(new Date\(\)\)\}/.test(read('app/(app)/try/[slug]/page.tsx')))
    const mig = read('supabase/migrations/20261154_demo_kitchen_4.sql')
    t('(B) migration 20261154: contact_messages.demo (nullable jsonb object) and question_sent in demo_events\' CHECK — additive only',
      /add column if not exists demo jsonb/.test(mig) && /'followup_sent', 'question_sent'\)\)/.test(mig) && !/\bupdate\b|\bdelete\b|truncate/i.test(mig.replace(/--.*$/gm, '')))
    const tab = read('components/admin/DemosTab.tsx'), dr = read('app/api/admin/demos/route.ts')
    t('(B) Admin › Demos: a "Questions sent" tile and a Questions column (per demo)', /\['question_sent', 'Questions sent'\]/.test(tab) && /data-demo-questions>\{d\.questions \?\? 0\}/.test(tab)
      && /if \(r\.event === 'question_sent'\) questions\.set/.test(dr) && /questions: questions\.get\(id\) \?\? 0/.test(dr))

    // (C) Admin › Trucks: two columns, each with its own heading.
    const adm = read('app/(app)/admin/page.tsx')
    t('(C) Admin › Trucks: "Created (UK)" and "Country" are TWO columns with their own headings and cells — the same formats ("6 Dec 2026, 19:15"; "Belgium BE")',
      /data-th-created>Created \(UK\)<\/th>/.test(adm) && /data-th-country>Country<\/th>/.test(adm) && !/data-truck-created-country/.test(adm)
      && /data-truck-created>\{whenUK\(/.test(adm) && /data-truck-country>[\s\S]{0,300}\{countryName\(code\) \?\? '—'\}\{code && <span className="ml-1 font-mono text-\[10px\] text-slate-400">\{code\.toUpperCase\(\)\}<\/span>\}/.test(adm))

    // (D) the clean-up label: "never run" only when the log answered with no run.
    const pay = read('lib/admin-payload.ts')
    t('(D) "cleanup: never run" only when the log has no run; a refused or failed read says "cleanup: status unavailable" (it used to fall through to "never run")',
      /setCleanupRun\(d && !d\.unreadable && 'lastRun' in d \? \(d\.lastRun \?\? null\) : 'unreadable'\)\)\.catch\(\(\) => setCleanupRun\('unreadable'\)\)/.test(adm)
      && /r\.ok \? r\.json\(\) : Promise\.reject/.test(adm) && /cleanup: status unavailable/.test(adm) && /if \(error\) return \{ lastRun: null, unreadable: true \}/.test(pay) && /\} catch \{\s*\n\s*return \{ lastRun: null, unreadable: true \}/.test(pay))
  }

  delete globalThis.__harnessDb
  console.log(`\n${fail ? '✗' : '✓'} demo-2: ${pass} passed, ${fail} failed`)
  if (fail) process.exit(1)
})().catch(e => { console.error(e); process.exit(1) })
