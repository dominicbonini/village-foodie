#!/usr/bin/env node
// scripts/repeat-events.cjs — repeat-events (Dominic, 22 December 2026; docs/repeat-events-build-report.md). Proves, against the real
// modules, messages and migration (no network, no database):
//   1 · the dates: weekly, every 2/3/4 weeks, several days, monthly 1st–4th and last weekday, end dates, skipped dates, never before
//       today, 12 weeks ahead with no end date;
//   2 · clock changes: a pitch crossing midnight on the nights the UK clocks change keeps its date and wall-clock times, and the clash
//       check places it on one timeline;
//   3 · the same-van clash: blocked for the same van, never for two vans, never against cancelled or closed events, back-to-back fine,
//       across midnight; the dashboard's warnings are van-aware (lib/event-conflicts.ts);
//   4 · the scraper: a skipped date is never queued again; a different time is flagged, never written over;
//   5 · the top-up's gate (inactive, hidden, demo, no plan, billing paused);
//   6 · the migration and the wiring: unique key per pitch and date, RLS, every Manage door and the cron;
//   7 · the words: every new key in every language with the English placeholders, and never the word "series".
require('./_harness-tmp.cjs') // tmp-cleanup-1
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'repeat-events' })
const REPO = kit.REPO

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flat(v, p ? `${p}.${k}` : k) : [[p ? `${p}.${k}` : k, v]]))
// The ICU arguments (names only — a select's option texts are words, not arguments), and each select's options.
const { parse: icuParse, TYPE: ICU } = require(path.join(REPO, 'node_modules/@formatjs/icu-messageformat-parser'))
const args = msg => { const out = new Set(); const walk = els => { for (const e of els) { if (typeof e.value === 'string' && e.type !== ICU.literal) out.add(e.type === ICU.select ? `${e.value}:${Object.keys(e.options).sort().join('/')}` : e.value); if (e.options) for (const o of Object.values(e.options)) walk(o.value) } }; walk(icuParse(String(msg))); return [...out].sort().join(',') }

;(async () => {
  const L = await kit.bundle('repeat-events-lib', [
    "export { pitchDates, isPitchDate, addDays, isoWeekday, nthOfMonth, TOP_UP_DAYS } from '@/lib/regular-pitches/dates'",
    "export { vanClashes, sameVan } from '@/lib/event-clash'",
    "export { detectEventConflicts } from '@/lib/event-conflicts'",
    "export { pitchSkipsDate, websiteTimeFlag } from '@/lib/regular-pitches/scraper'",
    "export { truckCanTrade } from '@/lib/regular-pitches/can-trade'",
    "export { pitchInputOf, horizonOf } from '@/lib/regular-pitches/server'",
    "export { normalizeVenue, venuesFuzzyMatch } from '@/lib/venue-signature'",
    "export { pitchLabel } from '@/lib/regular-pitches/label'",
  ].join('\n'))
  const rule = o => ({ first_date: '2027-01-05', repeat_kind: 'weekly', interval_weeks: 1, days: [2], monthly_nth: null, monthly_weekday: null, end_date: null, skip_dates: [], ...o })

  head('1 · the dates')
  const weekly = L.pitchDates(rule({ days: [2, 4], end_date: '2027-01-21' }), '2027-01-01', '2027-12-31')
  t('every week, Tue and Thu, until Thu 21 Jan: 6 dates', weekly.join() === '2027-01-05,2027-01-07,2027-01-12,2027-01-14,2027-01-19,2027-01-21', weekly)
  const two = L.pitchDates(rule({ interval_weeks: 2, end_date: '2027-02-28' }), '2027-01-01', '2027-12-31')
  t('every 2 weeks on Tuesday from 5 Jan', two.join() === '2027-01-05,2027-01-19,2027-02-02,2027-02-16', two)
  const four = L.pitchDates(rule({ interval_weeks: 4, end_date: '2027-03-31' }), '2027-01-01', '2027-12-31')
  t('every 4 weeks', four.join() === '2027-01-05,2027-02-02,2027-03-02,2027-03-30', four)
  // Every 2 weeks with Mon + Sat: weeks counted from the first date's week (Monday-based), both days in the same weeks.
  const twoDays = L.pitchDates(rule({ first_date: '2027-01-09', interval_weeks: 2, days: [1, 6], end_date: '2027-01-31' }), '2027-01-01', '2027-12-31')
  t('every 2 weeks, Mon and Sat, from Sat 9 Jan: the week of 4 Jan, then of 18 Jan (Mon 4 Jan is before the first date)', twoDays.join() === '2027-01-09,2027-01-18,2027-01-23', twoDays)
  const first = L.pitchDates(rule({ first_date: '2027-01-02', repeat_kind: 'monthly', days: [], monthly_nth: 1, monthly_weekday: 6, end_date: '2027-06-30' }), '2027-01-01', '2027-12-31')
  t('monthly, 1st Saturday: 2 Jan, 6 Feb, 6 Mar, 3 Apr, 1 May, 5 Jun', first.join() === '2027-01-02,2027-02-06,2027-03-06,2027-04-03,2027-05-01,2027-06-05', first)
  const last = L.pitchDates(rule({ first_date: '2027-01-29', repeat_kind: 'monthly', days: [], monthly_nth: -1, monthly_weekday: 5, end_date: '2027-05-31' }), '2027-01-01', '2027-12-31')
  t('monthly, last Friday: 29 Jan, 26 Feb, 26 Mar, 30 Apr, 28 May', last.join() === '2027-01-29,2027-02-26,2027-03-26,2027-04-30,2027-05-28', last)
  const fourth = L.pitchDates(rule({ first_date: '2027-01-28', repeat_kind: 'monthly', days: [], monthly_nth: 4, monthly_weekday: 4, end_date: '2027-04-30' }), '2027-01-01', '2027-12-31')
  t('monthly, 4th Thursday', fourth.join() === '2027-01-28,2027-02-25,2027-03-25,2027-04-22', fourth)
  const skipped = L.pitchDates(rule({ days: [2, 4], end_date: '2027-01-21', skip_dates: ['2027-01-12', '2027-01-14'] }), '2027-01-01', '2027-12-31')
  t('skipped dates are left out', skipped.join() === '2027-01-05,2027-01-07,2027-01-19,2027-01-21', skipped)
  t('never before today (the `from` the server passes)', L.pitchDates(rule({ end_date: '2027-01-31' }), '2027-01-13', '2027-12-31').join() === '2027-01-19,2027-01-26')
  const open = L.pitchDates(rule({}), '2027-01-05', L.horizonOf({ end_date: null }, '2027-01-05'))
  t('no end date: 12 weeks ahead from today (13 Tuesdays, today included)', open.length === 13 && open[12] === L.addDays('2027-01-05', 84), open)
  t('isPitchDate: a Tuesday yes, a Wednesday no, a 2-weekly off-week no', L.isPitchDate(rule({}), '2027-02-09') && !L.isPitchDate(rule({}), '2027-02-10') && !L.isPitchDate(rule({ interval_weeks: 2 }), '2027-01-12'))
  t('pitchInputOf refuses a pitch with no days, equal times, or an end before the first date', L.pitchInputOf({ venue_name: 'X', start_time: '17:00', end_time: '20:00', first_date: '2027-01-05', repeat_kind: 'weekly', days: [] }) === null
    && L.pitchInputOf({ venue_name: 'X', start_time: '17:00', end_time: '17:00', first_date: '2027-01-05', repeat_kind: 'weekly', days: [2] }) === null
    && L.pitchInputOf({ venue_name: 'X', start_time: '17:00', end_time: '20:00', first_date: '2027-01-05', end_date: '2027-01-01', repeat_kind: 'weekly', days: [2] }) === null
    && L.pitchInputOf({ venue_name: 'X', start_time: '17:00', end_time: '20:00', first_date: '2027-01-05', repeat_kind: 'weekly', days: [2] }) !== null)

  const fakeT = (k, p = {}) => `${k}|${Object.entries(p).map(([a, b]) => `${a}=${b}`).join(',')}`
  t('the list tag: "Tue and Thu" (the locale\'s own day names and list), every 2 weeks, 1st Sat, last Fri',
    L.pitchLabel(rule({ days: [4, 2] }), 'en-GB', fakeT) === 'tag.weekly|days=Tue and Thu'
    && L.pitchLabel(rule({ interval_weeks: 2, days: [6] }), 'en-GB', fakeT) === 'tag.everyN|n=2,days=Sat'
    && L.pitchLabel(rule({ repeat_kind: 'monthly', days: [], monthly_nth: 1, monthly_weekday: 6 }), 'en-GB', fakeT) === 'tag.monthly|nth=first,day=Sat'
    && /^tag\.monthly\|nth=last,day=Fr\.?$/.test(L.pitchLabel(rule({ repeat_kind: 'monthly', days: [], monthly_nth: -1, monthly_weekday: 5 }), 'de-DE', fakeT)),
    [L.pitchLabel(rule({ days: [4, 2] }), 'en-GB', fakeT), L.pitchLabel(rule({ repeat_kind: 'monthly', days: [], monthly_nth: -1, monthly_weekday: 5 }), 'de-DE', fakeT)])

  head('2 · clock changes (UK: forward Sun 28 Mar 2027 01:00, back Sun 31 Oct 2027 02:00)')
  const sat = L.pitchDates(rule({ first_date: '2027-03-20', days: [6], end_date: '2027-04-03' }), '2027-03-01', '2027-12-31')
  t('a Saturday 22:00–01:00 pitch: 20 Mar, 27 Mar (the clocks go forward that night), 3 Apr — no date moves', sat.join() === '2027-03-20,2027-03-27,2027-04-03', sat)
  const oct = L.pitchDates(rule({ first_date: '2027-10-23', days: [6], end_date: '2027-11-06' }), '2027-10-01', '2027-12-31')
  t('and in October (the clocks go back on the night of Sat 30 Oct): 23 Oct, 30 Oct, 6 Nov', oct.join() === '2027-10-23,2027-10-30,2027-11-06', oct)
  const late = { event_date: '2027-03-27', start_time: '22:00', end_time: '01:00', van_id: 'A', status: 'confirmed' }
  t('the 22:00–01:00 date on the clock-change night clashes with the same van at 00:30–02:00 on the Sunday', L.vanClashes({ ...late, id: 'new' }, [{ id: 'x', event_date: '2027-03-28', start_time: '00:30', end_time: '02:00', van_id: 'A', status: 'confirmed' }], null).length === 1)
  t('…and not with 01:00–03:00 (back-to-back)', L.vanClashes({ ...late, id: 'new' }, [{ id: 'x', event_date: '2027-03-28', start_time: '01:00', end_time: '03:00', van_id: 'A', status: 'confirmed' }], null).length === 0)
  t('dates are calendar days, never instants: the module never asks for a time zone', !/timeZone|getTimezoneOffset|toLocale/.test(read('lib/regular-pitches/dates.ts').replace(/\/\/.*$/gm, '')))

  head('3 · the same-van clash (Q1 = B)')
  const ev = o => ({ id: 'e1', event_date: '2027-01-12', start_time: '17:00', end_time: '20:30', van_id: 'A', status: 'confirmed', ...o })
  const cand = o => ({ event_date: '2027-01-12', start_time: '19:00', end_time: '21:00', van_id: 'A', status: 'confirmed', ...o })
  t('same van, overlapping: clash', L.vanClashes(cand({}), [ev({})], null).length === 1)
  t('two different vans at one place and time: no clash', L.vanClashes(cand({ van_id: 'B' }), [ev({})], null).length === 0)
  t('cancelled and closed events never clash; an unapproved suggestion does not block', L.vanClashes(cand({}), [ev({ status: 'cancelled' }), ev({ id: 'e2', status: 'closed' }), ev({ id: 'e3', status: 'unconfirmed' })], null).length === 0)
  t('back-to-back (20:30–22:00 after 17:00–20:30): no clash', L.vanClashes(cand({ start_time: '20:30', end_time: '22:00' }), [ev({})], null).length === 0)
  t('an event with no van on a one-van truck is that van; on a two-van truck it may be any van', L.vanClashes(cand({ van_id: null }), [ev({})], 'A').length === 1 && L.vanClashes(cand({ van_id: null }), [ev({ van_id: 'B' })], null).length === 1 && L.vanClashes(cand({ van_id: null }), [ev({ van_id: 'B' })], 'A').length === 0)
  t('an event never clashes with itself (editing it)', L.vanClashes(cand({ id: 'e1' }), [ev({})], null).length === 0)
  const warn = (c, e) => L.detectEventConflicts(c, e, 'gb').length
  t("Manage's warnings and the dashboard's check: two vans at one postcode are no longer a duplicate; one van still is",
    warn({ id: 'n', status: 'unconfirmed', event_date: '2027-01-12', start_time: '17:00', end_time: '20:30', venue_name: 'Green', postcode: 'CB1 1AA', van_id: 'B' }, [{ id: 'e1', status: 'confirmed', event_date: '2027-01-12', start_time: '17:00', end_time: '20:30', venue_name: 'Green', postcode: 'CB1 1AA', van_id: 'A' }]) === 0
    && warn({ id: 'n', status: 'unconfirmed', event_date: '2027-01-12', start_time: '17:00', end_time: '20:30', venue_name: 'Green', postcode: 'CB1 1AA', van_id: null }, [{ id: 'e1', status: 'confirmed', event_date: '2027-01-12', start_time: '17:00', end_time: '20:30', venue_name: 'Green', postcode: 'CB1 1AA', van_id: 'A' }]) === 1)
  const dash = read('app/api/dashboard/action/route.ts')
  t('dashboard "Create event now": keeps "Create anyway" (confirm_overlap), closed events never clash, van-aware', /body\.confirm_overlap !== true/.test(dash) && /not\('status', 'in', '\(cancelled,closed\)'\)/.test(dash) && /r\.van_id === vanId/.test(dash))
  const page = read('app/(app)/manage/[token]/page.tsx')
  t("Manage: approving a clashing suggestion has no second-click \"anyway\" (conflictAckId gone); the server refuses (409)", !/setConflictAckId\(event\.id\)/.test(page) && /findVanClashes/.test(read('app/api/events/action/route.ts')))

  head('4 · the scraper')
  const norm = L.normalizeVenue
  t('a pitch\'s skipped date at its place is not queued again', L.pitchSkipsDate([{ venue_name: 'The Linton Green', skip_dates: ['2027-01-12'] }], '2027-01-12', norm('Linton Green.'), (a, b) => L.venuesFuzzyMatch(a, b) || a.includes(b) || b.includes(a)) === true)
  t('…but another place that day still is', L.pitchSkipsDate([{ venue_name: 'The Green, Linton', skip_dates: ['2027-01-12'] }], '2027-01-12', norm('Haverhill Market'), (a, b) => L.venuesFuzzyMatch(a, b)) === false)
  const flag = (e, s, en) => L.websiteTimeFlag({ status: 'confirmed', website_time: null, ...e }, s, en)
  t('a different time on the website is flagged ("17:00–20:00"); the same time is not; a cancelled date is left alone', flag({ start_time: '16:00:00', end_time: '20:00:00' }, '17:00', '20:00') === '17:00–20:00' && flag({ start_time: '17:00:00', end_time: '20:00:00' }, '17:00', '20:00') === undefined && L.websiteTimeFlag({ status: 'cancelled', start_time: '16:00', end_time: '20:00', website_time: null }, '17:00', '20:00') === undefined)
  t('a flag clears when the times match again', L.websiteTimeFlag({ status: 'confirmed', start_time: '17:00', end_time: '20:00', website_time: '18:00–20:00' }, '17:00', '20:00') === null)
  const bridge = read('app/api/inbound-schedule/route.ts')
  t('the bridge never updates an event except its website_time flag', [...bridge.matchAll(/from\('truck_events'\)\.update\(([^)]*)\)/g)].every(m => /^\{ website_time: flag \}$/.test(m[1].trim())), [...bridge.matchAll(/from\('truck_events'\)\.update\(([^)]*)\)/g)].map(m => m[1]))

  head('5 · the top-up only for a truck that can trade')
  const T = o => ({ id: 'test-truck', active: true, excluded: false, plan: 'pro', ...o })
  t('trades: active, shown, on a plan, not paused', L.truckCanTrade(T({}), false))
  t('not: inactive / hidden or in setup / a demo / no plan / billing paused', !L.truckCanTrade(T({ active: false }), false) && !L.truckCanTrade(T({ excluded: true }), false) && !L.truckCanTrade(T({ id: 'demo-abc' }), false) && !L.truckCanTrade(T({ plan: null }), false) && !L.truckCanTrade(T({}), true))
  const cron = read('app/api/cron/regular-pitches/route.ts')
  t('the cron is daily, authorised like the others, and never backfills (topUpPitch starts at the later of today and the last date made)', JSON.parse(read('vercel.json')).crons.some(c => c.path === '/api/cron/regular-pitches' && /^\d+ \d+ \* \* \*$/.test(c.schedule)) && /CRON_SECRET/.test(cron) && /\[today, pitch\.generated_until \? addDays\(pitch\.generated_until, 1\) : pitch\.first_date, pitch\.first_date\]\.sort\(\)\.pop\(\)/.test(read('lib/regular-pitches/server.ts')))

  head('6 · the migration and the doors')
  const mig = read('supabase/migrations/20261180_regular_pitches.sql')
  t('a date can never be made twice for one pitch (unique where not cancelled); RLS on; cascades with the truck', /create unique index if not exists truck_events_pitch_date_key on public\.truck_events \(regular_pitch_id, event_date\)\s+where regular_pitch_id is not null and status <> 'cancelled'/.test(mig) && /enable row level security/.test(mig) && /truck_id\s+text not null references public\.trucks\(id\) on delete cascade/.test(mig))
  t('the migration proves no existing event changed (hash of every column but the new ones)', /existing events changed/.test(mig))
  const route = read('app/api/manage/route.ts')
  t('Manage: Add event, Copy and import (upsert_event create) and edits of a live event run the clash check', (route.match(/findVanClashes\(supabase, targetTruckId/g) || []).length === 2)
  t('Manage doors: list / create / update / stop / add back / dismiss the website flag', ['list_pitches', 'create_pitch', 'update_pitch', 'stop_pitch', 'add_pitch_date_back', 'dismiss_website_time'].every(a => route.includes(`action === '${a}'`)))
  t('"Only this date" marks the date; "This date and future dates" goes through applyFutureChange', /pitchCols\.changed_for_date = true/.test(route) && /applyFutureChange\(supabase, truck, pitch, patch, after, String\(id\)\)/.test(route))
  t('the dashboard\'s one-date type change marks a pitch date (Q3 = B)', /patch\.changed_for_date = true/.test(read('app/api/event-types/route.ts')))
  t('cancel works as before and records the date as skipped', /markDateSkipped\(supabase, truck\.id/.test(read('app/api/events/action/route.ts')))
  t('every plan: no feature gate on the pitch actions (only a default event type needs event types)', !/gateFeature\('regular/.test(route) && /gateFeature\('event_types' as Feature\)/.test(route))

  head('7 · the words')
  const en = JSON.parse(read('messages/en-GB.json'))
  const enKeys = Object.fromEntries(flat({ regularPitches: en.regularPitches }).concat(['van_clash', 'van_clash_more', 'van_clash_unnamed', 'van_clash_unnamed_more', 'pitch_invalid', 'pitch_no_dates', 'pitch_past_date', 'pitch_not_found', 'pitch_date_not_skipped', 'pitch_date_past', 'pitch_date_after_end'].map(k => [`errorsManage.${k}`, en.errorsManage[k]])))
  t(`en-GB has the regularPitches words (${Object.keys(enKeys).length} keys)`, Object.keys(enKeys).length > 60 && Object.values(enKeys).every(v => typeof v === 'string' && v.trim()))
  const spec = { switch: 'Repeat this event', helper: 'Make this a regular pitch: same place and times on the days you choose', hours: 'Different hours on different days? Add a second regular pitch.', noEndHelper: 'With no end date, new dates keep being added automatically.', anyDate: 'You can change or cancel any date on its own later.', box: 'Each date starts with these settings', add: 'Add regular pitch', onlyThis: 'Only this date', thisAndFuture: 'This date and future dates', changed: 'Changed for this date', editFuture: 'Edit future dates', stopFuture: 'Stop future dates', addBack: 'Add this date back', showLater: 'Show later dates' }
  const allEn = Object.values(enKeys).join('\n')
  for (const [k, w] of Object.entries(spec)) t(`the spec's words: "${w}"`, allEn.includes(w), k)
  t('never the word "series" in English', !/\bseries\b/i.test(allEn))
  const bases = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.replace('.json', ''))
  const missing = [], badArgs = []
  for (const loc of bases) {
    if (loc === 'en-GB') continue
    const m = JSON.parse(read(`messages/${loc}.json`))
    const own = Object.fromEntries(flat(m))
    const isOverride = !own['errorsManage.token_required']   // a sparse override (en-US, en-SG, es-MX…) inherits its base
    for (const [k, v] of Object.entries(enKeys)) {
      if (!(k in own)) { if (!isOverride) missing.push(`${loc}:${k}`); continue }
      if (args(own[k]) !== args(v)) badArgs.push(`${loc}:${k}`)
    }
  }
  t(`every language base has every key (${bases.length} files)`, missing.length === 0, missing.slice(0, 20))
  t('…with the English placeholders', badArgs.length === 0, badArgs.slice(0, 20))

  console.log(`\n${fail ? '🔴' : '✅'} repeat-events: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴 harness crashed:', e); process.exit(1) })
