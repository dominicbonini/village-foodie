#!/usr/bin/env node
// scripts/demo-emails-dedupe-1.cjs — demo-emails-dedupe-1 (27 December 2026, docs/demo-emails-dedupe-1-report.md). Counts the emails ONE
// person gets across the demo journeys, on the REAL routes and sweeps (save-email, the walkthrough's "Email me the link", the founder
// follow-up, the day-11 reminder) over an in-memory database with real unique keys. Brevo is a recorder: nothing leaves the harness, no
// real email is sent, the live database is never touched. Each journey runs twice: with migration 20261193's demo_link_emails table
// (the database's own uniqueness) and without it (the session-row compare-and-set the code falls back to until the migration is run).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'demo-emails-dedupe-1' })
const { makeFakePg } = require('./_fake-pg.cjs')
const SEEDS = require('./_country-settings-gb.cjs')
const REPO = kit.REPO
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const snake = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), v]))

let pass = 0, fail = 0
// The routes log freely; captures run CONCURRENTLY here, so the kit's quietAsync (which saves and restores console) cannot be nested.
// Instead the app's console is silenced for the whole run and this harness writes its own lines straight to stdout.
const out = s => process.stdout.write(s + '\n')
const t = (label, ok, detail) => { if (ok) { pass++; out('  ✓ ' + label) } else { fail++; out('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => out(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const quiet = fn => fn()
for (const k of ['log', 'info', 'warn', 'error', 'debug']) console[k] = () => {}

// Brevo is a recorder. `brevoStatus` sets its next answers (201 = sent; 400 = refused for certain; 503 = unknown outcome).
const mails = []
let brevoStatus = []
globalThis.fetch = async (url, init) => {
  if (!String(url).includes('api.brevo.com')) throw new Error('no network in this harness')
  const body = JSON.parse(init.body)
  const status = brevoStatus.length ? brevoStatus.shift() : 201
  mails.push({ to: body.to.map(x => x.email.toLowerCase()).join(','), subject: body.subject, from: body.sender?.name, status })
  return new Response('{}', { status })
}
process.env.BREVO_API_KEY = 'harness-not-a-key'
const delivered = to => mails.filter(m => m.status < 300 && (!to || m.to === to))

const TRUCK = 'demo-t1', SLUG = 'demo-s1', KIM = 'kim@example.com', ALEX = 'alex@example.com'

;(async () => {
  const B = await kit.bundle('demo-emails-dedupe-1', [
    "export { POST as saveEmail } from '@/app/api/demo/save-email/route'",
    "export { POST as walkthrough } from '@/app/api/demo/walkthrough/route'",
    "export { sendDueFollowups, brevoFollowupSender } from '@/lib/demo-followup'",
    "export { sendDueExpiryReminders } from '@/lib/demo-expiry-reminder'",
    "export { claimDemoLinkEmail, hasAccountFor } from '@/lib/demo-email-once'",
    "export { NextRequest } from 'next/server'",
    "export { clearCountrySettingsCache } from '@/lib/country-settings'",
  ].join('\n'), {
    stubs: { '@/lib/auth/admin': 'export async function verifyAdmin() { return false }\nexport async function adminUser() { return null }' },
  })

  // ── the database: one landing demo, with or without the demo_link_emails table ─────────────────────────────────────
  const NOW = new Date('2026-12-27T12:00:00Z')   // 12:00 in London — inside the send window
  const iso = (base, h) => new Date(base.getTime() + h * 3_600_000).toISOString()
  const demoRow = (id, over = {}) => ({ truck_id: id, email: null, email_sent_at: null, visitor_email: null, email_given_at: null, discovery_truck_id: null,
    claimed_by_operator_id: null, followup_sent_at: null, expiry_reminder_sent_at: null, expires_at: iso(new Date(), 7 * 24), ...over })
  const truckRow = (id, slug) => ({ id, slug, name: 'Forno Lupo', country: 'GB', timezone: null, plan: 'demo' })
  function db({ table = true, demos = [demoRow(TRUCK)], trucks = [truckRow(TRUCK, SLUG)], operators = [] } = {}) {
    const pg = makeFakePg({
      country_settings: [snake(SEEDS.gbFromSeed())], trucks, demo_sessions: demos, demo_events: [], operators,
      menu_items_db: trucks.map((tr, i) => ({ id: 'item-' + i, truck_id: tr.id, is_active: true })),
      ...(table ? { demo_link_emails: [] } : {}),
    }, { keys: { demo_sessions: [['truck_id']], demo_link_emails: [['truck_id', 'email']] } })
    if (!table) {
      // Before migration 20261193: PostgREST answers "no such table" for every query on it.
      const realFrom = pg.from
      const missing = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.demo_link_emails' in the schema cache" } }
      pg.from = name => {
        if (name !== 'demo_link_emails') return realFrom(name)
        const c = { insert: () => c, delete: () => c, select: () => c, eq: () => c, then: (res, rej) => Promise.resolve(missing).then(res, rej) }
        return c
      }
    }
    globalThis.__harnessDb = pg
    B.clearCountrySettingsCache?.()
    mails.length = 0; brevoStatus = []
    return pg
  }
  const session = (pg, id = TRUCK) => pg.tables.demo_sessions.find(r => r.truck_id === id)
  const req = (url, body) => new B.NextRequest(`http://hatchgrab.localhost:3000${url}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  const save = async (email, source, slug = SLUG) => {
    const res = await quiet(() => B.saveEmail(req('/api/demo/save-email', { slug, email, ...(source ? { source } : {}) })))
    return { status: res.status, body: await res.json() }
  }
  const endOfDemo = async (email, slug = SLUG) => {
    const res = await quiet(() => B.walkthrough(req('/api/demo/walkthrough', { slug, action: 'email', email })))
    return { status: res.status, body: await res.json() }
  }

  for (const table of [true, false]) {
    const mode = table ? 'WITH demo_link_emails (migration 20261193 run)' : 'WITHOUT the table (today: the session-row claim)'

    head(`1 · building screen, then the end of the demo — ${mode}`)
    {
      const pg = db({ table })
      const a = await save('Kim@Example.com', 'building')
      const b = await endOfDemo('kim@example.com')
      t('today\'s case: email on the building screen, then "Email me the link" → ONE demo email', delivered(KIM).length === 1 && mails.length === 1, JSON.stringify(mails))
      t('…the first answer says sent; the second is a success with nothing sent (alreadySent) — the screen shows its "sent" line', a.body.emailSent === true && a.status === 200
        && b.status === 200 && b.body.ok === true && b.body.sent === false && b.body.alreadySent === true, JSON.stringify({ a, b }))
      const s = session(pg)
      t('the second capture still saves: 14 days kept, visitor email and email_given_at set, counted', !!s.email_given_at && s.visitor_email === KIM
        && Math.round((new Date(s.expires_at).getTime() - Date.now()) / 86_400_000) === 14 && pg.tables.demo_events.map(e => e.event).join() === 'email_building,email_given', JSON.stringify({ s, ev: pg.tables.demo_events }))
      t('email_sent_at stamped by the claim', !!s.email_sent_at)
      if (table) t('demo_link_emails holds one row, lowercase', pg.tables.demo_link_emails.length === 1 && pg.tables.demo_link_emails[0].email === KIM)
      const c = await save('kim@example.com', 'ready_screen')
      const d = await save('KIM@example.com')
      t('the ready screen and "Just email me a link" after it → still ONE (both answer ok + alreadySent)', delivered(KIM).length === 1 && c.body.alreadySent === true && d.body.alreadySent === true && c.status === 200, JSON.stringify({ c, d }))
    }

    head(`2 · the end of the demo first, then a save — ${mode}`)
    {
      db({ table })
      await endOfDemo(KIM); await save(KIM); await endOfDemo(KIM)
      t('"Email me the link", then Save my menu, then "Email me the link" again → ONE', delivered(KIM).length === 1, JSON.stringify(mails))
    }

    head(`3 · two captures at once — ${mode}`)
    {
      db({ table })
      const [x, y] = await Promise.all([save(KIM, 'building'), endOfDemo(KIM)])
      t('building-screen save and "Email me the link" in the same instant → ONE', delivered(KIM).length === 1, JSON.stringify({ mails, x, y }))
      db({ table })
      await Promise.all([save(KIM, 'building'), save(KIM, 'ready_screen'), save(KIM), endOfDemo(KIM), endOfDemo(KIM)])
      t('five captures of one address at once → ONE', delivered(KIM).length === 1, JSON.stringify(mails))
      db({ table })
      await Promise.all([save(KIM), save(ALEX)])
      t('two DIFFERENT addresses at once → one each', delivered(KIM).length === 1 && delivered(ALEX).length === 1 && mails.length === 2, JSON.stringify(mails))
    }

    head(`4 · a different address, and back again — ${mode}`)
    {
      db({ table })
      await save(KIM, 'building'); await endOfDemo(ALEX); await endOfDemo(ALEX)
      t('Kim, then Alex (twice) → Kim 1, Alex 1', delivered(KIM).length === 1 && delivered(ALEX).length === 1, JSON.stringify(mails))
      await save(KIM)
      if (table) t('…then Kim again → nothing more (the table remembers every address)', delivered(KIM).length === 1 && mails.length === 2, JSON.stringify(mails))
      else t('…then Kim again → a second link to Kim: THE FALLBACK\'S ONE KNOWN GAP (the row remembers only the last address; the table closes it)', delivered(KIM).length === 2 && mails.length === 3, JSON.stringify(mails))
    }

    head(`5 · a send that did not go — ${mode}`)
    {
      const pg = db({ table })
      brevoStatus = [400]
      const r1 = await save(KIM, 'building')
      t('Brevo refuses (4xx): the visitor is told it was not sent, the claim is given back', r1.body.emailSent === false && !!r1.body.warning && session(pg).email_sent_at === null
        && (!table || pg.tables.demo_link_emails.length === 0), JSON.stringify({ r1, s: session(pg) }))
      await endOfDemo(KIM)
      t('…so the next capture sends it (one delivered)', delivered(KIM).length === 1 && mails.length === 2, JSON.stringify(mails))
      db({ table }); brevoStatus = [400]
      await endOfDemo(KIM); await endOfDemo(KIM)
      t('the same from "Email me the link": refused, given back, the retry delivers', delivered(KIM).length === 1 && mails.length === 2, JSON.stringify(mails))
      db({ table }); brevoStatus = [503]
      await endOfDemo(KIM); await save(KIM)
      t('an unknown outcome (5xx) keeps the claim: no second copy is risked', mails.length === 1, JSON.stringify(mails))
    }
  }

  head('6 · without a sender key nothing is claimed (dev / previews)')
  {
    const pg = db({ table: true })
    delete process.env.BREVO_API_KEY
    await save(KIM, 'building')
    t('no key: nothing sent, nothing claimed, the save still happens', mails.length === 0 && pg.tables.demo_link_emails.length === 0 && session(pg).email_sent_at === null && session(pg).visitor_email === KIM)
    process.env.BREVO_API_KEY = 'harness-not-a-key'
    await endOfDemo(KIM)
    t('…so once a key is set, the first real capture sends', delivered(KIM).length === 1)
  }

  // ── the sweeps: founder follow-up and day-11 reminder ──────────────────────────────────────────────────────────────
  const send = B.brevoFollowupSender('harness-not-a-key')
  const followups = (pg, at) => quiet(() => B.sendDueFollowups(pg, at, send))
  const reminders = (pg, at, opts = {}) => quiet(() => B.sendDueExpiryReminders(pg, at, send, { base: 'https://www.hatchgrab.com', ...opts }))
  const sweep = async (pg, at) => {   // as /api/cron/demo-cleanup runs them: follow-ups, then reminders skipping that sweep's people
    const f = await followups(pg, at)
    const r = await reminders(pg, at, { skipIds: new Set(f.sentIds ?? []), skipEmails: new Set(f.sentEmails ?? []) })
    return { f, r }
  }
  const isFollowup = m => m.from === 'Dominic from HatchGrab' && /Thanks for trying/.test(m.subject)
  // The reminder's subject takes {date}; the kit's bundle does not precompile ICU arguments (INVALID_MESSAGE → the bare key), so a
  // reminder is told apart by sender and "not the follow-up". The words themselves are scripts/demo-email.cjs's and emails-i18n-1's.
  const isReminder = m => m.from === 'Dominic from HatchGrab' && !/Thanks for trying/.test(m.subject)
  const EXPIRES = iso(NOW, 14 * 24)
  const given = demoRow(TRUCK, { email: KIM, email_sent_at: iso(NOW, -1.1), visitor_email: KIM, email_given_at: iso(NOW, -1.1), expires_at: EXPIRES })
  const DAY11 = new Date(new Date(EXPIRES).getTime() - 48 * 3_600_000)   // 12:00 London, two days before deletion

  head('7 · a demo with no sign-up: the follow-up once, the reminder once')
  {
    const pg = db({ demos: [{ ...given }] })
    await sweep(pg, NOW); await sweep(pg, new Date(NOW.getTime() + 3_600_000)); await sweep(pg, new Date(NOW.getTime() + 2 * 3_600_000))
    t('three hourly sweeps after the email → ONE founder follow-up', mails.filter(isFollowup).length === 1 && mails.length === 1, JSON.stringify(mails))
    await sweep(pg, DAY11); await sweep(pg, new Date(DAY11.getTime() + 3_600_000))
    t('day 12 (48 h before deletion), two sweeps → ONE reminder; two emails in all', mails.filter(isReminder).length === 1 && mails.length === 2, JSON.stringify(mails))
  }

  head('8 · demo, then sign-up within the hour: no follow-up, no reminder')
  {
    // A sign-up from the demo's own "Start free" (claimed) …
    let pg = db({ demos: [{ ...given, claimed_by_operator_id: 'op-1' }], operators: [{ id: 'op-1', email: KIM }] })
    await sweep(pg, NOW); await sweep(pg, DAY11)
    t('signed up from the demo (claimed): nothing from the sweeps', mails.length === 0, JSON.stringify(mails))
    // … and a sign-up that did NOT carry the demo (the home page, another tab — or an address that already had an account, as on 27 Dec).
    pg = db({ demos: [{ ...given }], operators: [{ id: 'op-2', email: 'Kim@Example.com' }] })
    const s1 = await sweep(pg, NOW); const s2 = await sweep(pg, DAY11)
    t('signed up WITHOUT the demo (any case of the address): no follow-up, no reminder — both skipped, neither marked', mails.length === 0 && s1.f.skipped === 1 && s2.r.skipped === 1
      && session(pg).followup_sent_at === null && session(pg).expiry_reminder_sent_at === null, JSON.stringify({ mails, s1, s2 }))
    pg = db({ demos: [{ ...given }] })
    await sweep(pg, NOW)
    pg.tables.operators.push({ id: 'op-3', email: KIM })   // signs up after the follow-up went
    await sweep(pg, DAY11)
    t('signed up after the follow-up: the reminder is cancelled', mails.filter(isFollowup).length === 1 && mails.filter(isReminder).length === 0, JSON.stringify(mails))
    pg = db({ demos: [{ ...given }], operators: [{ id: 'op-4', email: 'kim_example.com' }, { id: 'op-5', email: 'k%m@example.com' }] })
    await sweep(pg, NOW)
    t('a look-alike address (_ or % in it) is not an account for Kim — her follow-up goes', mails.filter(isFollowup).length === 1, JSON.stringify(mails))
  }

  head('9 · one person, two demos: the follow-up once ever, one reminder at a time')
  {
    const T2 = 'demo-t2'
    const two = () => db({ demos: [{ ...given }, { ...given, truck_id: T2, email_given_at: iso(NOW, -1.5) }], trucks: [truckRow(TRUCK, SLUG), truckRow(T2, 'demo-s2')] })
    let pg = two()
    await sweep(pg, NOW); await sweep(pg, new Date(NOW.getTime() + 3_600_000))
    t('two demos with Kim\'s address → ONE founder follow-up', mails.filter(isFollowup).length === 1, JSON.stringify(mails))
    await sweep(pg, DAY11); await sweep(pg, new Date(DAY11.getTime() + 3_600_000))
    t('…and ONE reminder (both demos due together: the second waits; within 72 h it is not sent)', mails.filter(isReminder).length === 1, JSON.stringify(mails))
    pg = two()
    const [a, b] = await Promise.all([followups(pg, NOW), followups(pg, NOW)])
    t('two overlapping sweeps at once over both demos → ONE follow-up (claim, then the earlier claim / lower id keeps it)', mails.filter(isFollowup).length === 1, JSON.stringify({ mails, a, b }))
    t('…the demo that stood down is un-marked (not left looking sent)', pg.tables.demo_sessions.filter(r => r.followup_sent_at).length === 1)
    pg = two()
    await Promise.all([reminders(pg, DAY11), reminders(pg, DAY11)])
    t('two overlapping reminder sweeps → ONE reminder', mails.filter(isReminder).length === 1, JSON.stringify(mails))
    // skipEmails: the follow-up for one demo and a due reminder for another, in one sweep → only the follow-up; the reminder next hour.
    pg = db({ demos: [{ ...given }, demoRow(T2, { visitor_email: KIM, email_given_at: iso(NOW, -13 * 24), expires_at: iso(NOW, 24) })], trucks: [truckRow(TRUCK, SLUG), truckRow(T2, 'demo-s2')] })
    const s = await sweep(pg, NOW)
    t('one sweep, Kim due a follow-up (demo 1) and a reminder (demo 2) → only the follow-up; the reminder is held', mails.length === 1 && isFollowup(mails[0]) && s.r.held === 1, JSON.stringify({ mails, s }))
    await sweep(pg, new Date(NOW.getTime() + 3_600_000))
    t('…the next hour the reminder goes (two emails, two hours apart)', mails.length === 2 && isReminder(mails[1]), JSON.stringify(mails))
  }

  head('10 · when the account check cannot answer')
  {
    const pg = db({ demos: [{ ...given }] })
    const realFrom = pg.from
    pg.from = name => name === 'operators' ? { select: () => ({ ilike: () => ({ limit: async () => ({ data: null, error: { message: 'timeout' } }) }) }) } : realFrom(name)
    const s = await sweep(pg, NOW)
    t('the follow-up is HELD (not sent, not marked) — retried next hour, never guessed', mails.length === 0 && s.f.held === 1 && session(pg).followup_sent_at === null, JSON.stringify(s))
    pg.from = realFrom
    await sweep(pg, new Date(NOW.getTime() + 3_600_000))
    t('…and goes once the check answers', mails.filter(isFollowup).length === 1)
  }

  head('11 · wiring (source)')
  {
    const se = read('app/api/demo/save-email/route.ts'), wr = read('app/api/demo/walkthrough/route.ts'), dr = read('app/api/demo/route.ts')
    const cron = read('app/api/cron/demo-cleanup/route.ts'), mig = read('supabase/migrations/20261193_demo_link_emails.sql')
    t('every demo-link sender claims first: save-email, the walkthrough, the build-time email', [se, wr, dr].every(s => /claimDemoLinkEmail\(supabase, truck(?:\.id as string|\.id|Id), (?:email|to)\)/.test(s)))
    t('save-email no longer stamps "sent" after a refused send (markReturnEmailSent gone)', !/markReturnEmailSent/.test(se))
    t('the cron passes this sweep\'s follow-up addresses to the reminders', /skipEmails: new Set\(followups\?\.sentEmails \?\? \[\]\)/.test(cron))
    t('migration 20261193: primary key (truck_id, email), lowercase check, cascade with the demo, RLS on, no anon access',
      /primary key \(truck_id, email\)/.test(mig) && /check \(email = lower\(email\)/.test(mig) && /references public\.trucks\(id\) on delete cascade/.test(mig)
      && /enable row level security/.test(mig) && /revoke all on public\.demo_link_emails from anon, authenticated, public/.test(mig))
    const en = JSON.parse(read('messages/en-GB.json'))
    const base = JSON.parse(require('child_process').execSync('git show 80d1978c:messages/en-GB.json', { cwd: REPO, maxBuffer: 1 << 26 }).toString())
    // ⚠️ RE-PINNED (demo-emails-dedupe-2, 28 Dec 2026 — docs/demo-emails-dedupe-2-report.md): dedupe-2 changed these on purpose (one
    // demo-link template, the save email gone, "Stop these emails"); its words are scripts/demo-emails-dedupe-2.cjs's. What stays checked
    // here: every key dedupe-2 did NOT touch is as at 80d1978c.
    const touched = { demoSaveEmail: ['subject', 'heading', 'intro', 'button', 'freshDay', 'deletion'], demoLinkEmail: ['subject', 'intro', 'deletionOn', 'deletionWeek', 'keepUntil'],
      demoFollowup: ['stop', 'stopLink', 'stopped', 'stopInvalid'], demoExpiryReminder: ['stopLink'] }
    const untouched = (o, ns) => Object.fromEntries(Object.entries(o[ns] || {}).filter(([k]) => !touched[ns].includes(k)))
    t('no other email wording changed (the keys dedupe-2 did not touch in demoSaveEmail, demoLinkEmail, demoFollowup, demoExpiryReminder are as at 80d1978c)',
      Object.keys(touched).every(ns => JSON.stringify(untouched(en, ns)) === JSON.stringify(untouched(base, ns))))
  }

  out(`\n${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(err => { process.stderr.write(String(err && err.stack || err) + '\n'); process.exit(1) })
