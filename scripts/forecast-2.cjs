#!/usr/bin/env node
// scripts/forecast-2.cjs — forecast-2 (30 November 2026, docs/forecast-2-report.md): MET Norway weather per market (database only) and
// market notes. NO NETWORK, NO DATABASE: the migration is read as text; the notes rules and the REAL manage route run over an
// in-memory Supabase that applies its writes; every truck, market and person is made up.
//   1 · the migration: weather (event_weather extended, the MET functions, the schedule)   2 · the migration: event_notes
//   3 · the notes rules (lib/forecast/event-notes.ts)   4 · the four actions through app/api/manage/route.ts, by role
//   5 · nothing else changed
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'forecast-2' })

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

// ── an in-memory Supabase that APPLIES inserts and updates (the shape lib/forecast/event-notes.ts and the route use) ───────────
let seq = 0
const uuid = () => { const h = (++seq).toString(16).padStart(12, '0'); return `00000000-0000-4000-8000-${h}` }
function applyingDb(seed) {
  const T = {}; for (const [k, v] of Object.entries(seed)) T[k] = v.map(r => ({ ...r }))
  const writes = []
  const DEFAULTS = { event_notes: r => { const at = new Date(Date.UTC(2026, 10, 30, 9, 0, 0) + seq * 1000).toISOString(); return { id: uuid(), author_user_id: null, author_role: null, tag: null, language: null, created_at: at, updated_at: at, deleted_at: null, ...r } } }
  const cmp = (a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0)
  function from(table) {
    const filters = []; let op = 'select', payload = null, single = null, orders = [], rangeAB = null, limitN = null
    const c = {
      select() { return c }, insert(p) { op = 'insert'; payload = [].concat(p); return c }, update(p) { op = 'update'; payload = p; return c },
      upsert(p) { op = 'upsert'; payload = [].concat(p); return c }, delete() { op = 'delete'; return c },
      eq(k, v) { filters.push(r => String(r[k]) === String(v)); return c }, neq(k, v) { filters.push(r => String(r[k]) !== String(v)); return c },
      in(k, vs) { filters.push(r => vs.map(String).includes(String(r[k]))); return c }, is(k, v) { filters.push(r => (r[k] ?? null) === v); return c },
      gte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) >= 0); return c }, lte(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) <= 0); return c },
      gt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) > 0); return c }, lt(k, v) { filters.push(r => r[k] != null && cmp(r[k], v) < 0); return c },
      not() { return c }, or() { return c },
      order(k, o) { orders.push({ k, asc: !o || o.ascending !== false }); return c }, range(a, b) { rangeAB = [a, b]; return c }, limit(n) { limitN = n; return c },
      maybeSingle() { single = 'maybe'; return c }, single() { single = 'one'; return c },
      then(res, rej) { return Promise.resolve(run()).then(res, rej) },
    }
    const out = list => {
      const rows = list.map(r => ({ ...r }))
      if (single === 'maybe') return { data: rows[0] ?? null, error: rows.length > 1 ? { message: 'more than one row' } : null }
      if (single === 'one') return rows.length === 1 ? { data: rows[0], error: null } : { data: null, error: { message: 'no rows', code: 'PGRST116' } }
      return { data: rows, error: null, count: rows.length }
    }
    function run() {
      const rows = (T[table] ??= [])
      if (op === 'insert') {
        const made = payload.map(r => (DEFAULTS[table] ? DEFAULTS[table](r) : { ...r }))
        if (table === 'event_notes' && made.some(m => typeof m.body !== 'string' || m.body.trim().length < 1 || [...m.body.trim()].length > 1000)) return { data: null, error: { message: 'violates check constraint "event_notes_body_check"' } }
        rows.push(...made); writes.push({ table, op, rows: made }); return out(made)
      }
      let hit = rows.filter(r => filters.every(f => f(r)))
      if (op === 'update') { hit.forEach(r => Object.assign(r, payload)); writes.push({ table, op, patch: payload, n: hit.length }); return out(hit) }
      if (op === 'delete') { T[table] = rows.filter(r => !hit.includes(r)); writes.push({ table, op, n: hit.length }); return out(hit) }
      if (op === 'upsert') { writes.push({ table, op }); return out(payload) }
      for (const o of [...orders].reverse()) hit = [...hit].sort((a, b) => (o.asc ? 1 : -1) * cmp(a[o.k], b[o.k]))
      if (rangeAB) hit = hit.slice(rangeAB[0], rangeAB[1] + 1)
      if (limitN != null) hit = hit.slice(0, limitN)
      return out(hit)
    }
    return c
  }
  return { from, T, writes, rpc: async () => ({ data: null, error: null }), channel: () => ({ on() { return this }, subscribe() { return this } }), removeChannel() {} }
}

const TRUCK = 'harness-truck', OTHER = 'other-truck'
const EV = { a: uuid(), b: uuid(), c: uuid(), other: uuid() }
const USERS = { owner: 'aaaaaaaa-0000-4000-8000-000000000001', manager: 'aaaaaaaa-0000-4000-8000-000000000002', staff: 'aaaaaaaa-0000-4000-8000-000000000003', staff2: 'aaaaaaaa-0000-4000-8000-000000000004', admin: 'aaaaaaaa-0000-4000-8000-000000000005' }
const world = () => applyingDb({
  trucks: [{ id: TRUCK, name: 'Harness Kitchen', dashboard_token: 'tok', operator_id: 'op-1', country: 'GB' }, { id: OTHER, name: 'Elsewhere', dashboard_token: 'tok2', operator_id: 'op-2', country: 'GB' }],
  operators: [{ id: 'op-1', auth_user_id: USERS.owner, is_admin: false }, { id: 'op-9', auth_user_id: USERS.admin, is_admin: true }],
  truck_events: [{ id: EV.a, truck_id: TRUCK, event_date: '2026-12-02' }, { id: EV.b, truck_id: TRUCK, event_date: '2026-12-09' }, { id: EV.c, truck_id: TRUCK, event_date: '2026-11-25' }, { id: EV.other, truck_id: OTHER, event_date: '2026-12-02' }],
  event_notes: [],
})

;(async () => {
  // ══ 1 ══
  head('1 · the migration (20261152): event_weather extended, the MET functions, the schedule')
  const SQL = read('supabase/migrations/20261152_forecast_2.sql'), code = SQL.replace(/--[^\n]*/g, '')
  t('event_weather is EXTENDED (no second weather table): a row per reading — id primary key, kind, run_slot, the new measures, the request and the HTTP answer',
    !/create table public\.(weather|event_weather|met)/i.test(code) && /alter table public\.event_weather drop constraint event_weather_pkey/.test(code)
    && ['id             bigint generated always as identity', 'kind           text', 'run_slot       text', 'temp_mean_c    numeric(5,1)', 'precip_mm      numeric(6,1)', 'wind_ms_max    numeric(5,1)', 'cloud_pct_mean numeric(5,1)', 'symbol_code    text', 'request_id     bigint', 'expires_at     timestamptz', 'last_modified  text', 'error          text'].every(s => code.includes(`add column ${s}`))
    && /add constraint event_weather_pkey primary key \(id\)/.test(code))
  t('kind day_before / market_day; run_slot evening / morning / midpoint / manual; ONE reading per market, kind and slot (unique); statuses + pending, failed',
    code.includes("kind in ('day_before', 'market_day')") && code.includes("run_slot in ('evening', 'morning', 'midpoint', 'manual')") && /create unique index event_weather_event_kind_slot on public\.event_weather \(event_id, kind, run_slot\)/.test(code)
    && code.includes("status in ('ok', 'stale', 'unavailable', 'no_location', 'too_far', 'pending', 'failed')") && /on conflict \(event_id, kind, run_slot\) do nothing/.test(code))
  t('MET\'s rules: the locationforecast/2.0 compact endpoint only; an identifying User-Agent; coordinates rounded to 4 decimals; one GET per place per run; Expires and If-Modified-Since; 200 a day, 50 a run',
    (code.match(/https:\/\/api\.met\.no\/[^']*/g) || []).every(u => u === 'https://api.met.no/weatherapi/locationforecast/2.0/compact') && (code.match(/net\.http_get/g) || []).length === 1
    && code.includes("v_ua       constant text := 'HatchGrab/1.0 https://hatchgrab.com hello@hatchgrab.com'") && code.includes("jsonb_build_object('User-Agent', v_ua)")
    && /round\(m\.lat::numeric, 4\)/.test(code) && /round\(m\.lng::numeric, 4\)/.test(code) && /group by w\.lat, w\.lng/.test(code)
    && code.includes('s.expires_at > v_now') && code.includes("jsonb_build_object('If-Modified-Since', v_ims)") && code.includes('v_day_cap  constant integer := 200') && code.includes('coalesce(p_max_requests, 50)'))
  t('the markets: confirmed / open, active non-demo trucks, the truck\'s own zone (else its country\'s); coordinates from the market, else its venue, else its truck place\'s venue; none → no_location, never fetched',
    code.includes("e.status in ('confirmed', 'open')") && code.includes("tr.id not like 'demo-%'") && code.includes('tr.is_active is not false and tr.active is not false')
    && /when public\.forecast_valid_tz\(tr\.timezone\) then tr\.timezone\s+when public\.forecast_valid_tz\(cs\.default_timezone\) then cs\.default_timezone/.test(code)
    && /left join public\.venues v on v\.id = e\.venue_id\s+left join public\.truck_places tp on tp\.id = e\.truck_place_id\s+left join public\.venues pv on pv\.id = tp\.venue_id/.test(code)
    && code.includes("case when p.lat4 is null then 'no_location' else 'pending' end"))
  t('the hours: the market\'s start to end in its zone (10:00–16:00 when unset; an end at or before the start is the next day); the middle hour\'s symbol; MET\'s raw hours kept',
    code.includes("coalesce(e.start_time, time '10:00')") && code.includes("coalesce(e.end_time, time '16:00')") && code.includes("case when m.we0 <= m.ws then m.we0 + interval '1 day' else m.we0 end")
    && code.includes("date_trunc('hour', r.window_start + (r.window_end - r.window_start) / 2, 'UTC')") && code.includes('hours = coalesce(a.slice')
    && ['air_temperature', 'precipitation_amount', 'probability_of_precipitation', 'wind_speed', 'cloud_area_fraction', 'symbol_code'].every(k => code.includes(k)))
  t('pg_net is asynchronous: collect reads net._http_response (bounded by created — no index on id) and settles through apply; failures are stored with their reason and only WARN',
    /from net\._http_response x\s+where x\.created >= r\.at - interval '1 minute' and x\.id = r\.request_id/.test(code) && code.includes("'no response within 30 minutes'") && code.includes("'HTTP ' || p_status")
    && (code.match(/exception when others then/g) || []).length >= 8 && !/\braise exception\b/.test(code)
    && (code.match(/raise warning 'forecast_weather_(request|apply|collect)/g) || []).length >= 4)
  t('every function: search_path empty; the weather ones SECURITY DEFINER; none executable by public, anon or authenticated',
    (code.match(/set search_path = ''/g) || []).length === 6 && (code.match(/security definer/g) || []).length === 5
    && ['forecast_valid_tz(text)', 'forecast_weather_copy(bigint, bigint, text)', 'forecast_weather_earlier(bigint)', 'forecast_weather_request(text, text, uuid, text, integer)', 'forecast_weather_apply(bigint, integer, jsonb, text, text, timestamptz)', 'forecast_weather_collect()']
      .every(f => code.includes(`revoke all on function public.${f} from public, anon, authenticated`)))
  const jobs = [...code.matchAll(/select cron\.schedule\('([^']+)', '([^']+)', \$\$([^$]+)\$\$\)/g)].map(m => [m[1], m[2], m[3]])
  t('the schedule (pg_cron, cron.timezone GMT): day-before 0 18, morning 0 6, midpoint */15, collect */5 — and nothing else scheduled', JSON.stringify(jobs) === JSON.stringify([
    ['forecast-weather-day-before', '0 18 * * *', "select public.forecast_weather_request('day_before', 'evening')"],
    ['forecast-weather-morning', '0 6 * * *', "select public.forecast_weather_request('market_day', 'morning')"],
    ['forecast-weather-midpoint', '*/15 * * * *', "select public.forecast_weather_request('market_day', 'midpoint')"],
    ['forecast-weather-collect', '*/5 * * * *', 'select public.forecast_weather_collect()']]), jobs)
  t('one transaction with a lock timeout; nothing written to an existing table\'s rows; no truck named', /^set lock_timeout = '3s';\s*begin;/m.test(code) && /commit;\s*notify pgrst, 'reload schema';\s*$/.test(code)
    && !/\b(update|delete\s+from|truncate)\s+(only\s+)?(public\.)?"?(trucks|orders|plans|plan_prices|plan_features|country_settings|truck_events)\b/i.test(code) && !/pizzeria-gusto/i.test(SQL) && !/insert into public\.(?!event_weather)/.test(code))

  // ══ 2 ══
  head('2 · the migration: public.event_notes')
  const notesSql = code.slice(code.indexOf('create table public.event_notes'))
  t('the columns: id, truck_id, event_id (not null), author_user_id, author_role, tag, body, language, created_at, updated_at, deleted_at',
    JSON.stringify([...notesSql.slice(0, notesSql.indexOf(');')).matchAll(/^\s{2}([a-z_]+)\s/gm)].map(m => m[1])) === JSON.stringify(['id', 'truck_id', 'event_id', 'author_user_id', 'author_role', 'tag', 'body', 'language', 'created_at', 'updated_at', 'deleted_at'])
    && /event_id\s+uuid not null references public\.truck_events\(id\)/.test(notesSql) && /deleted_at\s+timestamptz\s*$/m.test(notesSql))
  t('tag: null or weather / nearby_event / holiday / staffing / stock / equipment / other; body 1 … 1,000 characters', notesSql.includes("tag in ('weather', 'nearby_event', 'holiday', 'staffing', 'stock', 'equipment', 'other')") && notesSql.includes('check (char_length(btrim(body)) between 1 and 1000)'))
  t('RLS on, no policy, nothing granted to public / anon / authenticated (service role only); index on (truck_id, event_id)', notesSql.includes('alter table public.event_notes enable row level security') && notesSql.includes('revoke all on public.event_notes from public, anon, authenticated')
    && !/create policy/i.test(code) && notesSql.includes('create index event_notes_truck_event on public.event_notes (truck_id, event_id)'))

  // ══ 3 ══
  head('3 · the notes rules (lib/forecast/event-notes.ts)')
  const N = await kit.bundle('forecast2-notes', "export * from '@/lib/forecast/event-notes'")
  const actor = (role, user, extra = {}) => ({ truckId: TRUCK, role, userId: user, isAdmin: false, defaultLanguage: 'en-GB', ...extra })
  const owner = actor('owner', USERS.owner), manager = actor('manager', USERS.manager), staff = actor('staff', USERS.staff), staff2 = actor('staff', USERS.staff2), admin = actor('owner', USERS.admin, { isAdmin: true })
  let db = world()
  const add = (a, x) => N.addEventNote(db, a, x), upd = (a, x) => N.updateEventNote(db, a, x), del = (a, x) => N.deleteEventNote(db, a, x), list = (a, x = {}) => N.listEventNotes(db, a, x)
  const o1 = await add(owner, { eventId: EV.a, body: '  Rain all afternoon — sold half the usual.  ', tag: 'weather' })
  t('the owner adds a note: trimmed, tagged, the truck\'s language by default, author = the owner (role owner)', o1.ok && o1.note.body === 'Rain all afternoon — sold half the usual.' && o1.note.tag === 'weather' && o1.note.language === 'en-GB' && o1.note.author_user_id === USERS.owner && o1.note.author_role === 'owner' && o1.note.event_date === '2026-12-02' && o1.note.mine && o1.note.can_edit, o1)
  const m1 = await add(manager, { eventId: EV.a, body: 'School fête next door.', tag: 'nearby_event', language: 'fr' })
  const s1 = await add(staff, { eventId: EV.b, body: 'Only two of us on the hatch.', tag: 'staffing' })
  const s2 = await add(staff2, { eventId: EV.b, body: 'Ran out of dough at 8.' })
  const ad = await add(admin, { eventId: EV.c, body: 'Bank holiday.', tag: 'holiday' })
  t('a manager, staff and an admin add notes too (staff may add); the admin\'s role is recorded as admin; a language given is kept', m1.ok && s1.ok && s2.ok && ad.ok && m1.note.author_role === 'manager' && s1.note.author_role === 'staff' && ad.note.author_role === 'admin' && m1.note.language === 'fr' && s2.note.tag === null, { m1, s1, s2, ad })
  const refusedAs = (r, status, code) => !r.ok && r.status === status && r.code === code
  t('refused, nothing written: no market id, a market of another truck (event_not_found), an empty body, a body over 1,000 characters (business_too_long), a tag not in the list, a language that isn\'t a code',
    refusedAs(await add(owner, { body: 'x' }), 400, 'event_id_required') && refusedAs(await add(owner, { eventId: EV.other, body: 'x' }), 404, 'event_not_found') && refusedAs(await add(owner, { eventId: EV.a, body: '   ' }), 400, 'event_id_required')
    && refusedAs(await add(owner, { eventId: EV.a, body: 'x'.repeat(1001) }), 400, 'business_too_long') && refusedAs(await add(owner, { eventId: EV.a, body: 'x', tag: 'rain' }), 400, 'event_id_required')
    && refusedAs(await add(owner, { eventId: EV.a, body: 'x', language: 'English' }), 400, 'event_id_required') && db.T.event_notes.length === 5)
  const k1000 = await add(owner, { eventId: EV.a, body: '🍕'.repeat(1000) })
  t('exactly 1,000 characters is taken (counted as characters, so 1,000 emoji too)', k1000.ok, k1000)
  t('staff edit their OWN note', (await upd(staff, { noteId: s1.note.id, body: 'Only two of us — Sam off sick.' })).ok && db.T.event_notes.find(n => n.id === s1.note.id).body === 'Only two of us — Sam off sick.')
  t('staff may NOT edit someone else\'s note (insufficient_permissions, unchanged)', refusedAs(await upd(staff, { noteId: s2.note.id, body: 'changed' }), 403, 'insufficient_permissions') && refusedAs(await upd(staff, { noteId: o1.note.id, tag: 'other' }), 403, 'insufficient_permissions') && db.T.event_notes.find(n => n.id === s2.note.id).body === 'Ran out of dough at 8.')
  const mu = await upd(manager, { noteId: s2.note.id, tag: 'stock' }), ou = await upd(owner, { noteId: m1.note.id, body: 'School fête next door (big crowd).', language: 'en-GB' })
  t('the owner and a manager edit anyone\'s note (tag, body, language); updated_at moves; the author stays', mu.ok && mu.note.tag === 'stock' && mu.note.author_user_id === USERS.staff2 && ou.ok && ou.note.language === 'en-GB' && ou.note.updated_at > m1.note.updated_at, { mu, ou })
  t('an edit with nothing in it, or a bad value, is refused', refusedAs(await upd(owner, { noteId: o1.note.id }), 400, 'event_id_required') && refusedAs(await upd(owner, { noteId: o1.note.id, body: '' }), 400, 'event_id_required') && refusedAs(await upd(owner, { noteId: o1.note.id, body: 'x'.repeat(1001) }), 400, 'business_too_long'))
  // ⚠️ RE-PINNED (forecast-3, 30 November 2026; Dominic's decision): staff may now soft-delete their OWN notes (canDeleteNote = canEditNote);
  //    someone else's is still refused. forecast-3.cjs §7 proves the own-note delete; here the refusal, and the note left alive for the rest.
  t('staff may not delete someone else\'s note (forecast-3: their own, yes — scripts/forecast-3.cjs §7)', refusedAs(await del(staff, { noteId: s2.note.id }), 403, 'insufficient_permissions') && db.T.event_notes.find(n => n.id === s2.note.id).deleted_at === null)
  const md = await del(manager, { noteId: s1.note.id })
  const row = db.T.event_notes.find(n => n.id === s1.note.id)
  t('a manager deletes: SOFT — the row stays, deleted_at set', md.ok && md.id === s1.note.id && row && row.deleted_at && db.T.event_notes.length === 6)
  t('a deleted note: not listed, not edited, not deleted again (event_id_required, 404)', !(await list(owner)).notes.some(n => n.id === s1.note.id) && refusedAs(await upd(owner, { noteId: s1.note.id, body: 'x' }), 404, 'event_id_required') && refusedAs(await del(owner, { noteId: s1.note.id }), 404, 'event_id_required'))
  db.T.event_notes.push({ id: uuid(), truck_id: OTHER, event_id: EV.other, author_user_id: USERS.owner, author_role: 'owner', tag: null, body: 'Elsewhere', language: 'en-GB', created_at: '2026-11-30T08:00:00Z', updated_at: '2026-11-30T08:00:00Z', deleted_at: null })
  const otherId = db.T.event_notes[db.T.event_notes.length - 1].id
  t('another truck\'s note is never seen, edited or deleted from this truck', !(await list(owner)).notes.some(n => n.id === otherId) && refusedAs(await upd(owner, { noteId: otherId, body: 'x' }), 404, 'event_id_required') && refusedAs(await del(owner, { noteId: otherId }), 404, 'event_id_required'))
  const all = await list(staff)
  t('list (staff may): every live note of the truck — markets newest first, each market\'s notes oldest first; mine / can_edit for the caller',
    all.ok && JSON.stringify(all.notes.map(n => n.event_date)) === JSON.stringify(['2026-12-09', '2026-12-02', '2026-12-02', '2026-12-02', '2026-11-25'])
    && all.notes.filter(n => n.event_id === EV.a).map(n => n.created_at).every((x, i, arr) => i === 0 || arr[i - 1] <= x)
    && all.notes.every(n => n.can_edit === (n.author_user_id === USERS.staff)) && all.notes.every(n => n.mine === (n.author_user_id === USERS.staff)), all.notes?.map(n => [n.event_date, n.author_role, n.can_edit]))
  const one = await list(owner, { eventId: EV.a }), range = await list(owner, { from: '2026-12-01', to: '2026-12-05' }), from = await list(owner, { from: '2026-12-03' }), to = await list(owner, { to: '2026-11-30' })
  t('list one market; or the markets dated from … to (either end optional)', one.ok && one.notes.length === 3 && one.notes.every(n => n.event_id === EV.a) && range.notes.length === 3 && from.notes.length === 1 && from.notes[0].event_date === '2026-12-09' && to.notes.length === 1 && to.notes[0].event_date === '2026-11-25')
  t('list refusals: a market of another truck, a bad date, from after to', refusedAs(await list(owner, { eventId: EV.other }), 404, 'event_not_found') && refusedAs(await list(owner, { from: '2026-13-01' }), 400, 'event_id_required') && refusedAs(await list(owner, { from: '2026-12-05', to: '2026-12-01' }), 400, 'event_id_required') && refusedAs(await list(owner, { eventId: 'nope' }), 400, 'event_id_required'))
  db = world()
  for (let i = 0; i < 2403; i++) db.T.event_notes.push({ id: uuid(), truck_id: TRUCK, event_id: EV.a, author_user_id: USERS.owner, author_role: 'owner', tag: null, body: `n${i}`, language: 'en-GB', created_at: new Date(Date.UTC(2026, 10, 1) + i * 1000).toISOString(), updated_at: '2026-11-30T00:00:00Z', deleted_at: null })
  const big = await list(owner, { eventId: EV.a })
  t('2,403 notes on one market are all listed (read in pages of 1,000 — the API\'s cap)', big.ok && big.notes.length === 2403 && new Set(big.notes.map(n => n.id)).size === 2403)

  // ══ 4 ══
  head('4 · the four actions through the REAL app/api/manage/route.ts, by role')
  const ACCESS = { file: 'app/api/manage/route.ts', from: /const access = await resolveTruckAccess\(req, truck\)/g, to: 'const access = globalThis.__access as any' }
  const R = await kit.bundle('forecast2-manage', "export { POST } from '@/app/api/manage/route'", { patches: [ACCESS], stubs: {
    '@/lib/supabase/server': 'export async function createSupabaseServerClient() { return { auth: { getUser: async () => ({ data: { user: null }, error: null }) } } }',
    '@/lib/i18n/server-locale': "export async function localeForTruck() { return 'en-GB' }\nexport async function localeForOperator() { return 'en-GB' }",
  } })
  db = world(); globalThis.__harnessDb = db
  const as = (role, user) => { globalThis.__access = { ok: true, role, userId: user, operatorId: null, via: 'harness' } }
  const post = async (payload) => {
    const res = await kit.quietAsync(() => R.POST(new Request('http://127.0.0.1/api/manage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: 'tok', ...payload }) })))
    return { status: res.status, body: await res.json().catch(() => null) }
  }
  as('staff', USERS.staff)
  const ra = await post({ action: 'add_event_note', eventId: EV.a, body: 'Queue all evening.', tag: 'other' })
  t('add_event_note as staff: 200 { ok, note } — the truck from the token, the author from the sign-in', ra.status === 200 && ra.body?.ok === true && ra.body.note?.author_user_id === USERS.staff && ra.body.note.author_role === 'staff' && db.T.event_notes[0]?.truck_id === TRUCK, ra)
  as('manager', USERS.manager)
  const rb = await post({ action: 'add_event_note', eventId: EV.b, body: 'Generator played up.', tag: 'equipment' })
  as('staff', USERS.staff)
  const ru1 = await post({ action: 'update_event_note', noteId: ra.body.note.id, body: 'Queue all evening — 40 minutes at 7.' })
  const ru2 = await post({ action: 'update_event_note', noteId: rb.body.note.id, body: 'changed' })
  const rd = await post({ action: 'delete_event_note', noteId: rb.body.note.id })   // ⚠️ RE-PINNED (forecast-3): the manager's note, not their own
  t('as staff: edit own → 200; edit the manager\'s → 403 { code insufficient_permissions, error "Insufficient permissions" }; delete the manager\'s → 403', ru1.status === 200 && ru1.body.note.body.startsWith('Queue all evening — 40') && ru2.status === 403 && ru2.body?.code === 'insufficient_permissions' && ru2.body.error === 'Insufficient permissions' && rd.status === 403 && rd.body?.code === 'insufficient_permissions', { ru1, ru2, rd })
  const rl = await post({ action: 'list_event_notes' })
  t('list_event_notes as staff: 200, both notes, can_edit only on their own', rl.status === 200 && rl.body.notes.length === 2 && rl.body.notes.find(n => n.id === ra.body.note.id).can_edit === true && rl.body.notes.find(n => n.id === rb.body.note.id).can_edit === false, rl)
  as('manager', USERS.manager)
  const rd2 = await post({ action: 'delete_event_note', noteId: ra.body.note.id })
  t('delete_event_note as a manager: 200 { ok, id }; the row kept with deleted_at', rd2.status === 200 && rd2.body.id === ra.body.note.id && db.T.event_notes.find(n => n.id === ra.body.note.id).deleted_at)
  as('owner', USERS.owner)
  const rx = await post({ action: 'add_event_note', eventId: EV.other, body: 'x' }), ry = await post({ action: 'add_event_note', eventId: EV.a, body: 'x'.repeat(1001) }), rz = await post({ action: 'list_event_notes', eventId: EV.a, from: 'soon' })
  t('refusals are errorsManage codes with their words: event_not_found "Event not found"; business_too_long; event_id_required', rx.status === 404 && rx.body.code === 'event_not_found' && rx.body.error === 'Event not found' && ry.status === 400 && ry.body.code === 'business_too_long' && rz.status === 400 && rz.body.code === 'event_id_required', { rx, ry, rz })
  const ro = await post({ action: 'update_event_note', noteId: rb.body.note.id, tag: 'other' })
  t('as the owner: edit the manager\'s note → 200', ro.status === 200 && ro.body.note.tag === 'other')
  globalThis.__access = { ok: false, status: 401, code: 'login_required', error: 'Log in' }
  const rn = await post({ action: 'list_event_notes' })
  t('no access → refused before any note is read (the route\'s shared check)', rn.status === 401 && !db.writes.some(w => w.table === 'event_notes' && w.op !== 'update' && w.op !== 'insert'))
  t('the route writes only event_notes for these actions', db.writes.every(w => w.table === 'event_notes'), db.writes.map(w => w.table))
  delete globalThis.__harnessDb; delete globalThis.__access

  // ══ 5 ══
  head('5 · nothing else changed')
  const route = read('app/api/manage/route.ts')
  t('the route: the four actions in MANAGE_TAB_ACTIONS (coded refusals) and one block that hands them to lib/forecast/event-notes.ts; not in the staff-blocked list',
    /'add_event_note', 'update_event_note', 'delete_event_note', 'list_event_notes',\n/.test(route)   // ⚠️ RE-PINNED (forecast-3): get_market_outlook now follows it in the list && (route.match(/@\/lib\/forecast\/event-notes/g) || []).length === 1
    && !/staffBlockedActions = \[[\s\S]*?event_note[\s\S]*?\]/.test(route.slice(route.indexOf('const staffBlockedActions'), route.indexOf('if (staffBlockedActions.includes'))))
  // ⚠️ components/admin's discovery panels have an unrelated `event_notes` FIELD (a scraped event's notes, 7a9b8232): the check is
  //    for the new TABLE (from('event_notes')), the four actions and MET.
  const NOTES_OR_MET = /from\(['"]event_notes['"]\)|(add|update|delete|list)_event_notes?\b|met_norway/
  // ⚠️ RE-PINNED (reports-layout-1, 26 Dec 2026): the panel left the dashboard — its logic moved to Manage › Reports › Forecasts
  //    (components/manage/reports/ReportsForecasts.tsx, the agreed screen now); the old dashboard path is kept for an older tree.
  const AGREED_SCREENS = [path.join('dashboard', 'NextMarketPanel.tsx'), path.join('manage', 'reports', 'ReportsForecasts.tsx')]
  // ⚠️ RE-PINNED (forecast-ui-1, 24 Dec 2026): the dashboard's Next market panel (components/dashboard/NextMarketPanel.tsx) is the agreed
  //    screen for the notes ("+ Add a note" → add_event_note); every other component still may not mention them.
  t('no screen, no message file, no ordering or stock code mentions the notes or MET', !fs.readdirSync(path.join(REPO, 'components'), { recursive: true }).some(f => /\.(tsx?|jsx?)$/.test(String(f)) && !AGREED_SCREENS.includes(String(f)) && NOTES_OR_MET.test(read(path.join('components', String(f)))))
    && !NOTES_OR_MET.test(read('messages/en-GB.json')) && !NOTES_OR_MET.test(read('lib/stock-availability.ts')) && !NOTES_OR_MET.test(read('lib/stock-availability.ts')))

  console.log(`\n${fail ? '🔴' : '✅'} forecast-2: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
