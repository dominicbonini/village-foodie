#!/usr/bin/env node
// scripts/demo-emails-dedupe-2.cjs — demo-emails-dedupe-2 (28 December 2026, docs/demo-emails-dedupe-2-report.md).
//   A · ONE demo-link email: save-email, the walkthrough's "Email me the link" and the build all send lib/demo-link-email.ts — one
//       subject, one wording, the stored date in bold; the old "Your demo is saved" email (account-emails demoSaveEmail) is gone.
//   B · "STOP THESE EMAILS": the founder follow-up and the day-11 reminder carry a signed one-click link + RFC 8058 headers; the route
//       (GET page / POST one-click) puts the address's hash on demo_email_stops; both sweeps then skip that address (an unreadable list
//       holds); Admin › Demos "No more demo emails" writes the same list. The "Reply stop" line is gone.
//   C · the words: the approved en-GB, en-US's override, 54 language bases + the regional variants, old keys gone from every file.
// On the REAL routes and sweeps over an in-memory database (scripts/_fake-pg.cjs). Brevo is a recorder: no email leaves the harness and
// the live database is never touched.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-emails-dedupe-2' })
const { makeFakePg } = require('./_fake-pg.cjs')
const SEEDS = require('./_country-settings-gb.cjs')
const REPO = kit.REPO
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const snake = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), v]))
const crypto = require('crypto')

let pass = 0, fail = 0
const out = s => process.stdout.write(s + '\n')
const t = (label, ok, detail) => { if (ok) { pass++; out('  ✓ ' + label) } else { fail++; out('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => out(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = () => {}

const mails = []
let brevoStatus = []
globalThis.fetch = async (url, init) => {
  if (!String(url).includes('api.brevo.com')) throw new Error('no network in this harness')
  const body = JSON.parse(init.body)
  const status = brevoStatus.length ? brevoStatus.shift() : 201
  mails.push({ to: body.to.map(x => x.email.toLowerCase()).join(','), subject: body.subject, from: body.sender?.name, html: body.htmlContent, text: body.textContent, headers: body.headers, status })
  return new Response('{}', { status })
}
process.env.BREVO_API_KEY = 'harness-not-a-key'
process.env.DEMO_EMAIL_STOP_SECRET = 'harness-stop-secret'
const delivered = to => mails.filter(m => m.status < 300 && (!to || m.to === to))

const TRUCK = 'demo-t1', SLUG = 'demo-s1', T2 = 'demo-t2', KIM = 'kim@example.com', ALEX = 'alex@example.com'
const sha = e => crypto.createHash('sha256').update(e.trim().toLowerCase(), 'utf8').digest('hex')

;(async () => {
  const B = await kit.bundle('demo-emails-dedupe-2', [
    "export { POST as saveEmail } from '@/app/api/demo/save-email/route'",
    "export { POST as walkthrough } from '@/app/api/demo/walkthrough/route'",
    "export { GET as stopGet, POST as stopPost } from '@/app/api/demo/email-stop/route'",
    "export { GET as adminGet, POST as adminPost } from '@/app/api/admin/demos/route'",
    "export { sendDueFollowups, brevoFollowupSender, renderFollowup, followupWords } from '@/lib/demo-followup'",
    "export { sendDueExpiryReminders, renderReminder, reminderWords } from '@/lib/demo-expiry-reminder'",
    "export { demoEmailStopUrl, demoEmailHash, stopSignature, validStopLink } from '@/lib/demo-email-stop'",
    "export { NextRequest } from 'next/server'",
    "export { clearCountrySettingsCache } from '@/lib/country-settings'",
  ].join('\n'), {
    stubs: {
      '@/lib/auth/admin': 'export async function verifyAdmin() { return !!globalThis.__isAdmin }\nexport async function adminUser() { return null }',
      '@/lib/demo-menu-files': 'export async function listDemoMenuFiles() { return [] }\nexport async function signedDemoMenuUrl() { return null }',
    },
  })

  const NOW = new Date('2026-12-28T12:00:00Z')
  const iso = (base, h) => new Date(base.getTime() + h * 3_600_000).toISOString()
  const demoRow = (id, over = {}) => ({ truck_id: id, email: null, email_sent_at: null, visitor_email: null, email_given_at: null, discovery_truck_id: null,
    claimed_by_operator_id: null, followup_sent_at: null, expiry_reminder_sent_at: null, expires_at: iso(new Date(), 7 * 24), created_at: iso(new Date(), -2), ...over })
  const truckRow = (id, slug, country = 'GB') => ({ id, slug, name: 'Forno Lupo', country, timezone: null, plan: 'demo' })
  function db({ demos = [demoRow(TRUCK)], trucks = [truckRow(TRUCK, SLUG)], stops = true } = {}) {
    const pg = makeFakePg({
      country_settings: [snake(SEEDS.gbFromSeed())], trucks, demo_sessions: demos, demo_events: [], operators: [], demo_link_emails: [],
      menu_items_db: trucks.map((tr, i) => ({ id: 'item-' + i, truck_id: tr.id, is_active: true })),
      ...(stops ? { demo_email_stops: [] } : {}),
    }, { keys: { demo_sessions: [['truck_id']], demo_link_emails: [['truck_id', 'email']], demo_email_stops: [['email_hash']] } })
    if (!stops) {
      // Before migration 20261194 (or the list unreadable): PostgREST answers "no such table".
      const realFrom = pg.from
      const missing = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.demo_email_stops' in the schema cache" } }
      pg.from = name => {
        if (name !== 'demo_email_stops') return realFrom(name)
        const c = { insert: () => c, upsert: () => c, delete: () => c, select: () => c, eq: () => c, in: () => c, limit: () => c, then: (res, rej) => Promise.resolve(missing).then(res, rej) }
        return c
      }
    }
    globalThis.__harnessDb = pg
    B.clearCountrySettingsCache?.()
    mails.length = 0; brevoStatus = []
    return pg
  }
  const req = (url, body, method = 'POST') => new B.NextRequest(`http://hatchgrab.localhost:3000${url}`, method === 'GET' ? { method } : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })
  const save = async (email, slug = SLUG) => { const r = await B.saveEmail(req('/api/demo/save-email', { slug, email })); return { status: r.status, body: await r.json() } }
  const endOfDemo = async (email, slug = SLUG) => { const r = await B.walkthrough(req('/api/demo/walkthrough', { slug, action: 'email', email })); return { status: r.status, body: await r.json() } }

  // ── A · one template ───────────────────────────────────────────────────────────────────────────────────────────────
  head('A · save-email and "Email me the link" send the SAME demo-link email')
  {
    db()
    const a = await save(KIM)
    const m1 = mails[0]
    t('save-email answers sent and sends one email', a.status === 200 && a.body.emailSent === true && mails.length === 1, JSON.stringify({ a, mails: mails.map(m => m.subject) }))
    t('…subject "Your HatchGrab demo link" (the old "here’s your link back" is gone)', m1?.subject === 'Your HatchGrab demo link', m1?.subject)
    t('…heading, intro and button are the one template\'s', /Your demo is ready/.test(m1?.html ?? '') && m1.html.includes('No login needed: just tap it. Each time you open it, there’s a fresh day’s trading to try.')
      && /Open my demo/.test(m1.html), m1?.html)
    t('…the button is the walkthrough /try/<slug> (never a token)', m1?.html.includes(`/try/${SLUG}"`) && !/dashboard_token|\/api\/demo\/return/.test(m1.html))
    t('…none of the old save email\'s words ("Your demo is saved", "set up a fresh day", "comes with you")', !/Your demo is saved|set up a fresh day|comes with you/.test(m1?.html ?? ''))
    // The kit's bundle cannot format a message with an argument (it hands back the bare key — INVALID_MESSAGE, a harness artifact, see
    // demo-emails-dedupe-1 §7), so the deletion sentence is shown as its key here and checked with the real formatter in section C.
    t('…the deletion paragraph is there (as its key in this bundle; the words and the bold date are checked in C)', (m1?.html ?? '').includes('demoLinkEmail.keepUntil') || (m1?.html ?? '').includes('<b>'), (m1?.html ?? '').slice(-400))
    t('…a plain-text part too (the save email had none)', typeof m1?.text === 'string' && m1.text.includes(`/try/${SLUG}`))
    // The other capture, on a fresh demo (one email per demo and address — dedupe-1 — would stop a second one here).
    db()
    const b = await endOfDemo(KIM)
    const m2 = mails[0]
    t('"Email me the link" sends the same subject and the same intro', b.status === 200 && m2?.subject === m1?.subject && m2?.html.includes('Each time you open it, there’s a fresh day’s trading to try.'), JSON.stringify({ b, s: m2?.subject }))
    db(); await save(KIM); await endOfDemo(KIM); await save(KIM)
    t('dedupe-1 still holds: three captures of one address → ONE email', delivered(KIM).length === 1, JSON.stringify(mails.map(m => m.subject)))
    db(); brevoStatus = [400]
    const c = await save(KIM)
    t('a Brevo refusal (4xx): the visitor is told "not sent", the claim is given back, the next capture sends', c.body.emailSent === false && !!c.body.warning && (await save(KIM)).body.emailSent === true && delivered(KIM).length === 1, JSON.stringify(c))
    db(); brevoStatus = [503]
    const d = await save(KIM)
    t('a 5xx (may have gone): "not sent" to the visitor, but the claim stays — no second copy', d.body.emailSent === false && (await save(KIM)).body.alreadySent === true && mails.length === 1, JSON.stringify(d))
  }
  head('A · the template\'s source: the date in bold, one deletion sentence, the save template gone')
  {
    const le = read('lib/demo-link-email.ts'), se = read('app/api/demo/save-email/route.ts'), ae = read('lib/account-emails.ts')
    t('lib/demo-link-email.ts: one `keepUntil` key (`deletion` stays retired), the date through a marker into <b>…</b>, no deletionOn / deletionWeek', /t\('keepUntil', \{ date: DATE_MARK \}\)/.test(le) && /<b>\$\{esc\(date\)\}<\/b>/.test(le) && !/deletionOn|deletionWeek/.test(le.replace(/\/\/.*$/gm, '')))
    t('save-email sends through sendDemoLinkEmail with the stored expiry (saved.expiresAt); its own Brevo fetch is gone', /sendDemoLinkEmail\(\{ to: email, slug: truck\.slug as string, expiresAt: saved\.expiresAt/.test(se) && !/api\.brevo\.com/.test(se) && /linkSendCertainlyFailed\(r\)/.test(se))
    t('lib/account-emails.ts no longer has demoSaveEmail', !/export function demoSaveEmail/.test(ae))
  }

  // ── B · stop these emails ──────────────────────────────────────────────────────────────────────────────────────────
  head('B · the stop link: signed, per address, unforgeable')
  const base = 'https://www.hatchgrab.com'
  const url = B.demoEmailStopUrl(base, 'Kim@Example.com ', 'fr-FR')
  const u = new URL(url)
  t('the link is /api/demo/email-stop?h=<sha256 of the lowercase address>&s=<32 hex>&l=<locale>', u.pathname === '/api/demo/email-stop' && u.searchParams.get('h') === sha(KIM) && /^[0-9a-f]{32}$/.test(u.searchParams.get('s')) && u.searchParams.get('l') === 'fr-FR', url)
  t('the link never carries the address', !/kim|example/i.test(url))
  t('a valid link checks; another address\'s hash with this signature does not; a changed signature does not',
    B.validStopLink(sha(KIM), u.searchParams.get('s')) && !B.validStopLink(sha(ALEX), u.searchParams.get('s')) && !B.validStopLink(sha(KIM), u.searchParams.get('s').replace(/^./, c => c === 'a' ? 'b' : 'a')))
  {
    const keep = process.env.DEMO_EMAIL_STOP_SECRET, svc = process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.DEMO_EMAIL_STOP_SECRET; delete process.env.SUPABASE_SERVICE_ROLE_KEY
    t('with no secret at all, no link is made (null) and none is valid', B.demoEmailStopUrl(base, KIM, 'en-GB') === null && !B.validStopLink(sha(KIM), u.searchParams.get('s')))
    process.env.DEMO_EMAIL_STOP_SECRET = keep; if (svc !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = svc
  }

  head('B · the route: GET shows the page, POST is one-click; both write the hash, never the address')
  {
    const pg = db()
    const path0 = `/api/demo/email-stop?h=${sha(KIM)}&s=${B.stopSignature(sha(KIM))}&l=en-GB`
    const r = await B.stopGet(req(path0, null, 'GET')); const html = await r.text()
    t('GET → 200, "You won’t get any more demo emails.", no-store, noindex', r.status === 200 && html.includes('You won’t get any more demo emails.') && /no-store/.test(r.headers.get('cache-control') ?? '') && /noindex/.test(r.headers.get('x-robots-tag') ?? ''), html)
    t('…one row: the hash, source "link" — no address anywhere in the table', pg.tables.demo_email_stops.length === 1 && pg.tables.demo_email_stops[0].email_hash === sha(KIM) && pg.tables.demo_email_stops[0].source === 'link' && !JSON.stringify(pg.tables.demo_email_stops).includes('kim'), pg.tables.demo_email_stops)
    const r2 = await B.stopGet(req(path0, null, 'GET'))
    t('pressing it again → still 200, still one row (the first stop kept)', r2.status === 200 && pg.tables.demo_email_stops.length === 1 && pg.tables.demo_email_stops[0].source === 'link')
    const p = await B.stopPost(req(`/api/demo/email-stop?h=${sha(ALEX)}&s=${B.stopSignature(sha(ALEX))}&l=en-GB`, {}))
    t('POST (the mail client\'s one-click) → 200, empty body, source "one_click"', p.status === 200 && (await p.text()) === '' && pg.tables.demo_email_stops.find(x => x.email_hash === sha(ALEX))?.source === 'one_click')
    const bad = await B.stopGet(req(`/api/demo/email-stop?h=${sha('someone@else.com')}&s=${B.stopSignature(sha(KIM))}&l=en-GB`, null, 'GET'))
    const badHtml = await bad.text()
    t('a forged link (another address, this signature) → 404 "This link isn’t valid.", nothing written', bad.status === 404 && badHtml.includes('This link isn’t valid.') && pg.tables.demo_email_stops.length === 2, badHtml)
    const none = await B.stopGet(req('/api/demo/email-stop', null, 'GET'))
    const noneP = await B.stopPost(req('/api/demo/email-stop?h=zz&s=zz', {}))
    t('no parameters → 404 page; a bad one-click → 404', none.status === 404 && noneP.status === 404)
    const fr = await (await B.stopGet(req(`/api/demo/email-stop?h=${sha(KIM)}&s=${B.stopSignature(sha(KIM))}&l=fr-FR`, null, 'GET'))).text()
    const ar = await (await B.stopGet(req(`/api/demo/email-stop?h=${sha(KIM)}&s=${B.stopSignature(sha(KIM))}&l=ar-AE`, null, 'GET'))).text()
    const junk = await (await B.stopGet(req(`/api/demo/email-stop?h=${sha(KIM)}&s=${B.stopSignature(sha(KIM))}&l=<script>`, null, 'GET'))).text()
    t('the page is in the email\'s language: French; Arabic right to left; an unknown l= falls back to English', /lang="fr/.test(fr) && fr.includes('Vous ne recevrez plus d’e-mails concernant la démo.') && /dir="rtl"/.test(ar) && /lang="ar/.test(ar)
      && junk.includes('You won’t get any more demo emails.') && !junk.includes('<script>'), { fr: fr.slice(0, 300), ar: ar.slice(0, 200) })
    db({ stops: false })
    const down = await B.stopGet(req(path0, null, 'GET')); const downHtml = await down.text()
    const downP = await B.stopPost(req(path0, {}))
    t('a stop that cannot be written is never confirmed: GET 503 "Something went wrong", POST 503 (the client retries)', down.status === 503 && /Something went wrong/.test(downHtml) && !downHtml.includes('You won’t get') && downP.status === 503, downHtml)
  }

  head('B · the two emails carry the link and the one-click headers; "Reply stop" is gone')
  {
    const fw = B.renderFollowup(B.followupWords('en-GB'), { stopUrl: url })
    t('founder email: a "Stop these emails" link to the signed URL, in html and text', fw.html.includes(`href="${url.replace(/&/g, '&amp;')}"`) && fw.html.includes('>Stop these emails</a>') && fw.text.includes(`Stop these emails: ${url}`), fw.html)
    t('founder email: no "Reply stop" anywhere', !/Reply (&quot;|")stop|won't email you again/i.test(fw.html + fw.text), fw.text)
    const fw0 = B.renderFollowup(B.followupWords('en-GB'), {})
    t('…with no link (no secret), the footer is simply left out', !/Stop these emails|<a /.test(fw0.html) && !/Stop these/.test(fw0.text))
    const rw = B.renderReminder(B.reminderWords('en-GB', '9 January 2027'), { signup: 'https://x/try/s?start=1', demo: 'https://x/try/s', stop: url }, 'en-GB')
    t('day-11 reminder: a "Stop these emails" link in its footer, html and text', rw.html.includes('>Stop these emails</a>') && rw.text.includes(`Stop these emails: ${url}`), rw.html)
    const fwFr = B.renderFollowup(B.followupWords('fr-FR'), { stopUrl: url }), fwAr = B.renderFollowup(B.followupWords('ar-AE'), { stopUrl: url, rtl: true })
    t('…in the demo\'s language (French, Arabic)', fwFr.html.includes('Ne plus recevoir ces e-mails') && fwAr.html.includes('إيقاف هذه الرسائل') && /dir="rtl"/.test(fwAr.html))
  }

  head('B · the sweeps: a stopped address gets neither email, for any of its demos')
  {
    const send = B.brevoFollowupSender('harness-not-a-key')
    const EXPIRES = iso(NOW, 14 * 24)
    const DAY11 = new Date(new Date(EXPIRES).getTime() - 48 * 3_600_000)
    const given = (id, over = {}) => demoRow(id, { email: KIM, email_sent_at: iso(NOW, -1.1), visitor_email: KIM, email_given_at: iso(NOW, -1.1), expires_at: EXPIRES, ...over })
    const isFollowup = m => m.from === 'Dominic from HatchGrab' && /Thanks for trying/.test(m.subject)
    const isReminder = m => m.from === 'Dominic from HatchGrab' && !/Thanks for trying/.test(m.subject)

    let pg = db({ demos: [given(TRUCK)] })
    const f = await B.sendDueFollowups(pg, NOW, send, base)
    const m = mails.find(isFollowup)
    const stopFromMail = m && (m.html.match(/href="([^"]+email-stop[^"]+)"/) ?? [])[1]?.replace(/&amp;/g, '&')
    t('not stopped: the founder email goes, with the stop link and List-Unsubscribe + List-Unsubscribe-Post headers', f.sent === 1 && !!stopFromMail
      && m.headers?.['List-Unsubscribe'] === `<${stopFromMail}>` && m.headers?.['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click', JSON.stringify({ f, h: m?.headers }))
    t('…its link is the address\'s own and checks (en-GB for a GB demo)', !!stopFromMail && new URL(stopFromMail).searchParams.get('h') === sha(KIM) && new URL(stopFromMail).searchParams.get('l') === 'en-GB' && stopFromMail.startsWith(base))
    // Press the link from the email itself, then the day-11 reminder is due.
    const pr = await B.stopGet(req(new URL(stopFromMail).pathname + new URL(stopFromMail).search, null, 'GET'))
    t('pressing the email\'s own link → 200 and the address is on the list', pr.status === 200 && pg.tables.demo_email_stops.length === 1)
    const r = await B.sendDueExpiryReminders(pg, DAY11, send, { base })
    t('…then the day-11 reminder is NOT sent (skipped)', r.sent === 0 && r.skipped === 1 && mails.filter(isReminder).length === 0, JSON.stringify(r))

    pg = db({ demos: [given(TRUCK), given(T2, { email_given_at: iso(NOW, -1.5) })], trucks: [truckRow(TRUCK, SLUG), truckRow(T2, 'demo-s2')] })
    pg.tables.demo_email_stops.push({ email_hash: sha(KIM), source: 'admin', stopped_at: NOW.toISOString() })
    const f2 = await B.sendDueFollowups(pg, NOW, send, base); const r2 = await B.sendDueExpiryReminders(pg, DAY11, send, { base })
    t('a stopped address with TWO demos: no founder email, no reminder, for either', f2.sent === 0 && f2.skipped === 2 && r2.sent === 0 && mails.length === 0, JSON.stringify({ f2, r2 }))
    t('…and nothing claimed (followup_sent_at / expiry_reminder_sent_at stay empty)', pg.tables.demo_sessions.every(s => !s.followup_sent_at && !s.expiry_reminder_sent_at))

    pg = db({ demos: [given(TRUCK, { visitor_email: 'ALEX@example.com', email: 'ALEX@example.com' })] })
    pg.tables.demo_email_stops.push({ email_hash: sha(KIM), source: 'link', stopped_at: NOW.toISOString() })
    const f3 = await B.sendDueFollowups(pg, NOW, send, base)
    t('another address is not affected (and the case of the stored address does not matter)', f3.sent === 1 && delivered(ALEX).length === 1, JSON.stringify(f3))
    pg = db({ demos: [given(TRUCK, { visitor_email: 'KIM@Example.com' })] })
    pg.tables.demo_email_stops.push({ email_hash: sha(KIM), source: 'link', stopped_at: NOW.toISOString() })
    t('…a stop for kim@example.com also covers "KIM@Example.com"', (await B.sendDueFollowups(pg, NOW, send, base)).skipped === 1 && mails.length === 0)

    pg = db({ demos: [given(TRUCK)], stops: false })
    const f4 = await B.sendDueFollowups(pg, NOW, send, base); const r4 = await B.sendDueExpiryReminders(pg, DAY11, send, { base })
    t('stop list unreadable → both emails HELD for the next hour, nothing claimed, nothing sent', f4.held === 1 && f4.sent === 0 && r4.held === 1 && mails.length === 0 && !pg.tables.demo_sessions[0].followup_sent_at, JSON.stringify({ f4, r4 }))

    pg = db({ demos: [given(TRUCK)] })
    await B.sendDueExpiryReminders(pg, DAY11, send, { base })
    const rm = mails.find(isReminder)
    t('the reminder (not stopped) carries the stop link and the one-click headers', !!rm && /email-stop\?h=/.test(rm.html) && /^<https:\/\/www\.hatchgrab\.com\/api\/demo\/email-stop\?h=[0-9a-f]{64}&s=[0-9a-f]{32}&l=en-GB>$/.test(rm.headers?.['List-Unsubscribe'] ?? ''), rm?.headers)
    t('the cron passes the stop link\'s base to the follow-up', /sendDueFollowups\(supabase, new Date\(\), apiKey \? brevoFollowupSender\(apiKey\) : null, process\.env\.NEXT_PUBLIC_HATCHGRAB_URL \|\| HATCHGRAB_ORIGIN\)/.test(read('app/api/cron/demo-cleanup/route.ts')))
    t('the demo-link email is NOT on the stop list\'s rules (it is sent only when asked for on screen)', !/demo-email-stop/.test(read('lib/demo-link-email.ts')) && !/demo-email-stop/.test(read('app/api/demo/save-email/route.ts')))
  }

  head('B · Admin › Demos: "No more demo emails"')
  {
    const pg = db({ demos: [demoRow(TRUCK, { visitor_email: KIM, email: KIM })] })
    globalThis.__isAdmin = false
    const no = await B.adminPost(req('/api/admin/demos', { action: 'stop_emails', truckId: TRUCK }))
    t('not an admin → 404, nothing written', no.status === 404 && pg.tables.demo_email_stops.length === 0)
    globalThis.__isAdmin = true
    const g0 = await (await B.adminGet(req('/api/admin/demos', null, 'GET'))).json()
    t('the list shows emailsStopped: false before', g0.demos?.[0]?.emailsStopped === false, JSON.stringify(g0).slice(0, 400))
    const ok = await B.adminPost(req('/api/admin/demos', { action: 'stop_emails', truckId: TRUCK }))
    const okBody = await ok.json()
    t('admin → { ok, emailsStopped }, one row: the hash, source "admin"', ok.status === 200 && okBody.ok === true && pg.tables.demo_email_stops.length === 1 && pg.tables.demo_email_stops[0].email_hash === sha(KIM) && pg.tables.demo_email_stops[0].source === 'admin', JSON.stringify({ okBody, rows: pg.tables.demo_email_stops }))
    const g1 = await (await B.adminGet(req('/api/admin/demos', null, 'GET'))).json()
    t('…then the list shows emailsStopped: true', g1.demos?.[0]?.emailsStopped === true)
    const bad = await B.adminPost(req('/api/admin/demos', { action: 'stop_emails', truckId: 'real-truck' }))
    const bad2 = await B.adminPost(req('/api/admin/demos', { action: 'delete', truckId: TRUCK }))
    t('only a demo truck, only this action (400 otherwise)', bad.status === 400 && bad2.status === 400)
    db({ demos: [demoRow(TRUCK)] })
    t('a demo with no address → 404 "no email address"', (await B.adminPost(req('/api/admin/demos', { action: 'stop_emails', truckId: TRUCK }))).status === 404)
    globalThis.__isAdmin = false
    const tab = read('components/admin/DemosTab.tsx')
    t('the tab: a "No more demo emails" button (confirm, then POST with the native Bearer, then a quiet reload) or "Demo emails stopped"',
      /No more demo emails/.test(tab) && /Demo emails stopped/.test(tab) && /window\.confirm\(/.test(tab) && /action: 'stop_emails'/.test(tab) && /\.\.\.\(await nativeAuthHeader\(\)\)/.test(tab) && /await load\(true\)/.test(tab))
    t('…on both layouts (the desktop table\'s Email cell and the phone card)', (tab.match(/\{stopControl\(d\)\}/g) ?? []).length === 2)
  }

  head('B · migration 20261194')
  {
    const sql = read('supabase/migrations/20261194_demo_email_stops.sql')
    t('demo_email_stops: email_hash primary key (64 hex), stopped_at, source in (link, one_click, admin); RLS on; no anon/authenticated access',
      /email_hash\s+text\s+primary key check \(email_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/.test(sql) && /source in \('link', 'one_click', 'admin'\)/.test(sql)
      && /enable row level security/.test(sql) && /revoke all on public\.demo_email_stops from anon, authenticated, public/.test(sql) && !/visitor_email|\bemail\s+text/.test(sql))
  }

  // ── C · the words ──────────────────────────────────────────────────────────────────────────────────────────────────
  head('C · the words in every file')
  {
    const DIR = path.join(REPO, 'messages')
    const files = fs.readdirSync(DIR).filter(f => f.endsWith('.json'))
    const M = Object.fromEntries(files.map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'))]))
    const en = M['en-GB']
    t('en-GB demoLinkEmail is the approved wording', en.demoLinkEmail.subject === 'Your HatchGrab demo link' && en.demoLinkEmail.heading === 'Your demo is ready' && en.demoLinkEmail.button === 'Open my demo'
      && en.demoLinkEmail.intro === 'Here’s the link to the demo with your menu in it. No login needed: just tap it. Each time you open it, there’s a fresh day’s trading to try.'
      && en.demoLinkEmail.keepUntil === 'We’ll keep your demo until {date}, then delete it and your menu. To keep your menu, tap “Start free” in the demo: it moves into your own account. No card needed.'
      && Object.keys(en.demoLinkEmail).join() === 'subject,heading,intro,button,keepUntil', en.demoLinkEmail)
    t('en-GB: stopLink (both emails), stopped, stopInvalid; no `stop`', en.demoFollowup.stopLink === 'Stop these emails' && en.demoExpiryReminder.stopLink === 'Stop these emails'
      && en.demoFollowup.stopped === 'You won’t get any more demo emails.' && en.demoFollowup.stopInvalid === 'This link isn’t valid.' && !('stop' in en.demoFollowup))
    t('en-GB demoSaveEmail keeps only notSent', Object.keys(en.demoSaveEmail).join() === 'notSent')
    t('en-US: only the intro override ("a fresh day of service"); its old freshDay override gone', M['en-US'].demoLinkEmail?.intro?.endsWith('there’s a fresh day of service to try.') && !M['en-US'].demoSaveEmail)
    const OLD = [['demoLinkEmail', 'deletion'], ['demoLinkEmail', 'deletionOn'], ['demoLinkEmail', 'deletionWeek'], ['demoFollowup', 'stop'], ...['subject', 'heading', 'intro', 'button', 'freshDay', 'deletion'].map(k => ['demoSaveEmail', k])]
    const leftovers = Object.entries(M).flatMap(([loc, m]) => OLD.filter(([ns, k]) => m[ns] && k in m[ns]).map(([ns, k]) => `${loc}:${ns}.${k}`))
    t(`the removed keys are gone from all ${files.length} files`, leftovers.length === 0, leftovers)
    const BASES = ['am-ET', 'ar-AE', 'az-AZ', 'bg-BG', 'bn-BD', 'bs-BA', 'ca-AD', 'cs-CZ', 'da-DK', 'de-DE', 'el-GR', 'es-ES', 'et-EE', 'fi-FI', 'fr-FR', 'he-IL', 'hr-HR', 'hu-HU', 'hy-AM', 'id-ID', 'is-IS', 'it-IT', 'ja-JP', 'ka-GE', 'kk-KZ', 'km-KH', 'ko-KR', 'lo-LA', 'lt-LT', 'lv-LV', 'mk-MK', 'mn-MN', 'ms-MY', 'nb-NO', 'ne-NP', 'nl-NL', 'pl-PL', 'pt-BR', 'pt-PT', 'ro-RO', 'ru-KZ', 'si-LK', 'sk-SK', 'sl-SI', 'sq-AL', 'sr-RS', 'sv-SE', 'sw-TZ', 'th-TH', 'tr-TR', 'uk-UA', 'uz-UZ', 'zh-HK', 'zh-TW']
    const bad = []
    for (const b of BASES) {
      const m = M[b]; if (!m) { bad.push(b + ': no file'); continue }
      const l = m.demoLinkEmail ?? {}, f = m.demoFollowup ?? {}, r = m.demoExpiryReminder ?? {}
      for (const [k, v, e] of [['subject', l.subject, en.demoLinkEmail.subject], ['intro', l.intro, en.demoLinkEmail.intro], ['keepUntil', l.keepUntil, en.demoLinkEmail.keepUntil],
        ['stopLink', f.stopLink, 'Stop these emails'], ['stopped', f.stopped, en.demoFollowup.stopped], ['stopInvalid', f.stopInvalid, en.demoFollowup.stopInvalid], ['reminder stopLink', r.stopLink, 'Stop these emails']]) {
        if (typeof v !== 'string' || !v.trim() || v === e) bad.push(`${b}:${k}`)
      }
      if (!/\{date\}/.test(l.keepUntil ?? '') || (l.keepUntil.match(/\{/g) ?? []).length !== 1) bad.push(`${b}: keepUntil {date}`)
      if (f.stopLink !== r.stopLink) bad.push(`${b}: two stopLink words`)
      if (/\{/.test(l.intro ?? '') || /\{/.test(l.subject ?? '')) bad.push(`${b}: stray placeholder`)
    }
    t(`all ${BASES.length} language bases: subject, intro, keepUntil ({date} once), stopLink ×2, stopped, stopInvalid — translated`, bad.length === 0, bad)
    // Each base's "Start free" label in its deletion sentence is the one its own reminder button / earlier deletion used: spot checks.
    t('spot checks: de "„Gratis starten“", fr "« Essai gratuit »" (no-break spaces), ja 「無料で始める」, ar «ابدأ مجانًا»', M['de-DE'].demoLinkEmail.keepUntil.includes('„Gratis starten“')
      && M['fr-FR'].demoLinkEmail.keepUntil.includes('«\u00a0Essai gratuit\u00a0»') && M['ja-JP'].demoLinkEmail.keepUntil.includes('「無料で始める」') && M['ar-AE'].demoLinkEmail.keepUntil.includes('«ابدأ مجانًا»'))
    const vos = ['es-AR', 'es-PY', 'es-UY'].map(l => M[l].demoLinkEmail)
    t('voseo (es-AR/PY/UY): "tenés", "tocá"; their old subject override removed (the neutral es subject)', vos.every(v => /tenés/.test(v.intro) && /tocá/.test(v.keepUntil) && !('subject' in v) && Object.keys(v).join() === 'intro,keepUntil'))
    t('es-MX menú/toca, es-CL/PE carta/toca, pt-AO menu/link — intro + deletion only', /menú/.test(M['es-MX'].demoLinkEmail.intro) && /toca /.test(M['es-MX'].demoLinkEmail.keepUntil)
      && ['es-CL', 'es-PE'].every(l => /carta/.test(M[l].demoLinkEmail.intro) && /toca /.test(M[l].demoLinkEmail.keepUntil)) && /link/.test(M['pt-AO'].demoLinkEmail.intro)
      && ['es-MX', 'es-CL', 'es-PE', 'pt-AO'].every(l => Object.keys(M[l].demoLinkEmail).join() === 'intro,keepUntil' && !M[l].demoSaveEmail))
    t('es-ES itself: carta and "pulsa"', /carta/.test(M['es-ES'].demoLinkEmail.intro) && /pulsa/.test(M['es-ES'].demoLinkEmail.keepUntil))
    const unused = ['vi-VN', 'hi-IN', 'ur-PK', 'fil-PH', 'ta-LK']
    t('the five unused bases: the changed keys removed (they fall back to en-GB), not left with the old words', unused.every(l => !M[l].demoLinkEmail || (!('subject' in M[l].demoLinkEmail) && !('intro' in M[l].demoLinkEmail) && !('keepUntil' in M[l].demoLinkEmail))))
    // The bold date: the marker survives every language's deletion sentence exactly once.
    const missingMark = [...BASES, 'en-GB', 'en-US', 'es-AR', 'es-MX', 'es-CL', 'pt-AO'].filter(b => {
      const s = (M[b].demoLinkEmail?.keepUntil ?? en.demoLinkEmail.keepUntil).replace('{date}', '[[HG-DATE]]')
      return s.split('[[HG-DATE]]').length !== 2
    })
    t('every deletion sentence takes the bold-date marker exactly once', missingMark.length === 0, missingMark)
    // …and through the real formatter (use-intl, as next-intl's createTranslator), the code's own escape-then-replace gives <b>date</b>.
    const { createTranslator } = require('use-intl/core')
    const escH = x => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const boldBad = []
    for (const loc of [...BASES, 'en-GB', 'en-US', 'es-AR', 'es-MX', 'es-CL', 'pt-AO']) {
      const msgs = { demoLinkEmail: { ...en.demoLinkEmail, ...(M[loc].demoLinkEmail ?? {}) } }
      const tr = createTranslator({ locale: loc, messages: msgs, namespace: 'demoLinkEmail' })
      const html = escH(tr('keepUntil', { date: '[[HG-DATE]]' })).replace('[[HG-DATE]]', `<b>${escH('11 January 2027')}</b>`)
      const plain = tr('keepUntil', { date: '11 January 2027' })
      if ((html.match(/<b>11 January 2027<\/b>/g) ?? []).length !== 1 || !plain.includes('11 January 2027') || /\{|\}|HG-DATE/.test(html + plain)) boldBad.push(loc)
    }
    t('the real formatter: every language\'s deletion sentence carries the date once, in bold in the HTML, plain in the text', boldBad.length === 0, boldBad)
    const enHtml = escH(createTranslator({ locale: 'en-GB', messages: { demoLinkEmail: en.demoLinkEmail }, namespace: 'demoLinkEmail' })('keepUntil', { date: '[[HG-DATE]]' })).replace('[[HG-DATE]]', '<b>11 January 2027</b>')
    t('…en-GB reads "We’ll keep your demo until <b>11 January 2027</b>, then delete it and your menu. …"', enHtml.startsWith('We’ll keep your demo until <b>11 January 2027</b>, then delete it and your menu.'), enHtml)
    const replyStop = Object.entries(M).filter(([, m]) => Object.values(m.demoFollowup ?? {}).some(v => /Reply "stop"|email you again/.test(v))).map(([l]) => l)
    t('no "Reply stop" sentence left in any file', replyStop.length === 0, replyStop)
  }

  out(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { process.stdout.write('HARNESS CRASH ' + (e?.stack ?? e) + '\n'); process.exit(2) })
