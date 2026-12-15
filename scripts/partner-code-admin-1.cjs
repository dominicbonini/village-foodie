#!/usr/bin/env node
// scripts/partner-code-admin-1.cjs — partner-code-admin-1 (15 December 2026, docs/partner-code-admin-1-report.md): Admin › Trucks ›
// Edit › "Partner code". No network, no database: the server module and the commission ledger run against an in-memory stand-in; the
// SQL (migration 20261159) is checked as written — its own self-test ran it on the database, rolled back.
//   §1 the pure rules: expired / used up / switched off (the last day counts), search by code or partner, the last-change line.
//   §2 the view: "None"; attached at signup (from the redemption); attached in Admin (from the log, with who); the last change.
//   §3 the write goes ONLY through admin_set_truck_partner_code, with the code Admin saw; stale and missing are said plainly.
//   §4 attribution only: an admin attach writes no redemption, so a code's uses (max uses) are unchanged; the offer is not applied.
//   §5 the Partners ledger reads the truck's code live: after a change the truck is under the new code and gone from the old one.
//   §6 the migration: the log table, the trigger's one exception, the function (lock, stale check, flag on/off, log), grants, self-test.
//   §7 Admin: the row in the Edit pop-up, the one-line hint, the 🤝 badge follows, the route is admin-only.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'partner-code-admin-1' })
const { REPO } = kit
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; if (process.env.VERBOSE) console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s}`)

/** An in-memory stand-in for the few Supabase calls used (select with eq / in / order / limit / maybeSingle, partner_orgs(name)). */
function fakeDb(rows, rpcImpl) {
  const calls = []
  const db = {
    calls,
    from(table) {
      return {
        select(cols) {
          const filters = []; let ord = null; let lim = Infinity
          const run = () => {
            let out = (rows[table] || []).filter(r => filters.every(f => f(r)))
            if (ord) out = [...out].sort((a, b) => (a[ord.c] < b[ord.c] ? -1 : a[ord.c] > b[ord.c] ? 1 : 0) * (ord.asc ? 1 : -1))
            out = out.slice(0, lim)
            if (/partner_orgs\(name\)/.test(cols)) out = out.map(r => ({ ...r, partner_orgs: { name: (rows.partner_orgs.find(o => o.id === r.partner_id) || {}).name } }))
            return out
          }
          const q = {
            eq(c, v) { filters.push(r => r[c] === v); return q },
            in(c, v) { filters.push(r => v.includes(r[c])); return q },
            order(c, o) { ord = { c, asc: !o || o.ascending !== false }; return q },
            limit(n) { lim = n; return Promise.resolve({ data: run(), error: null }) },
            maybeSingle() { return Promise.resolve({ data: run()[0] ?? null, error: null }) },
            then(res, rej) { return Promise.resolve({ data: run(), error: null }).then(res, rej) },
          }
          calls.push({ table, cols })
          return q
        },
        insert() { calls.push({ table, insert: true }); return Promise.resolve({ error: null }) },
        update() { calls.push({ table, update: true }); return { eq: () => Promise.resolve({ error: null }) } },
      }
    },
    rpc(fn, args) { calls.push({ rpc: fn, args }); return Promise.resolve(rpcImpl(fn, args)) },
  }
  return db
}

;(async () => {
  const PROD = { define: { 'process.env.NODE_ENV': '"production"' } }
  const P = await kit.bundle('pca1-pure', "export * from '@/lib/partner-code-admin'\nexport { dealTextEn } from '@/lib/partner-codes'", PROD)
  const S = await kit.bundle('pca1-server', "export { truckPartnerCodeView, setTruckPartnerCode, codeOptions } from '@/lib/partner-code-admin-server'\nexport { partnerLedger } from '@/lib/partner-commission'", PROD)

  // ══ §1 ══
  head('§1 the pure rules')
  const base = { active: true, validUntil: null, maxUses: null, uses: 0 }
  t('§1 a live code has no flags', P.adminCodeFlags(base, '2026-12-15').length === 0)
  t('§1 past its last day → Expired; ON its last day → not expired', P.adminCodeFlags({ ...base, validUntil: '2026-12-14' }, '2026-12-15').join() === 'expired' && P.adminCodeFlags({ ...base, validUntil: '2026-12-15' }, '2026-12-15').length === 0)
  t('§1 uses reached max → Used up (2 of 2), not before (1 of 2)', P.adminCodeFlags({ ...base, maxUses: 2, uses: 2 }, '2026-12-15').join() === 'used_up' && !P.adminCodeFlags({ ...base, maxUses: 2, uses: 1 }, '2026-12-15').length)
  t('§1 all three at once, in order', P.adminCodeFlags({ active: false, validUntil: '2020-01-01', maxUses: 1, uses: 5 }, '2026-12-15').join() === 'expired,used_up,off')
  t('§1 the labels', P.FLAG_LABEL.expired === 'Expired' && P.FLAG_LABEL.used_up === 'Used up' && P.FLAG_LABEL.off === 'Switched off')
  const c = { code: 'NCASS26', partnerName: 'Nationwide Caterers Association' }
  t('§1 search by code (any case, spaces ignored) or partner name; empty matches all', P.codeMatches(c, 'ncass') && P.codeMatches(c, 'NC ASS') && P.codeMatches(c, 'caterers') && P.codeMatches(c, '  ') && !P.codeMatches(c, 'kerb'))
  const line = P.changeLine({ at: '2026-12-15T14:02:00Z', by: 'admin@example.test', oldCode: 'NCASS26', newCode: null, oldPartner: 'NCASS', newPartner: null, note: null }, () => '15 Dec 2026, 14:02')
  t('§1 the last-change line: when · who · old (partner) → new', line === '15 Dec 2026, 14:02 · admin@example.test · NCASS26 (NCASS) → none', line)

  // ══ fixtures: two test partners, three test codes, two test trucks ══
  const orgA = '00000000-0000-4000-8000-00000000000a', orgB = '00000000-0000-4000-8000-00000000000b'
  const cA = '00000000-0000-4000-8000-0000000000a1', cB = '00000000-0000-4000-8000-0000000000b1', cX = '00000000-0000-4000-8000-0000000000b2'
  const rows = () => ({
    partner_orgs: [{ id: orgA, name: 'Test Partner A' }, { id: orgB, name: 'Test Partner B' }],
    partner_codes: [
      { id: cA, code: 'TESTA', partner_id: orgA, deal_type: 'extra_trial_months', deal_value: 2, deal_months: null, deal_plan_key: null, deal_currency: null, valid_until: null, max_uses: null, active: true, pct_year1: 20, pct_year2: 10 },
      { id: cB, code: 'TESTB', partner_id: orgB, deal_type: 'percent_off', deal_value: 20, deal_months: 6, deal_plan_key: 'pro', deal_currency: null, valid_until: '2026-01-31', max_uses: 1, active: true, pct_year1: 15, pct_year2: 0 },
      { id: cX, code: 'TESTB-OLD', partner_id: orgB, deal_type: 'extra_trial_months', deal_value: 1, deal_months: null, deal_plan_key: null, deal_currency: null, valid_until: null, max_uses: null, active: false, pct_year1: 0, pct_year2: 0 },
    ],
    partner_code_redemptions: [{ id: 'r1', code_id: cB, operator_id: 'op-x', truck_id: 'pca1-signup-truck', applied_at: '2026-01-10T10:00:00Z', created_at: '2026-01-10T09:00:00Z' }],
    trucks: [{ id: 'pca1-test-truck', name: 'Test Truck (partner-code-admin-1)', created_at: '2026-11-01T10:00:00Z', referred_partner_code_id: null },
      { id: 'pca1-signup-truck', name: 'Signup Test Truck', created_at: '2026-01-10T09:00:00Z', referred_partner_code_id: cB }],
    truck_partner_code_changes: [],
    operators: [{ id: 'admin-op', email: 'admin@example.test' }],
    partner_commission_payments: [], billing_charges: [], billing_invoices: [],
  })
  // The SQL function's behaviour, as the migration writes it (the migration's self-test proved the real one): lock, stale check,
  // same = no change, set + log; never a redemption.
  const sqlLike = db => (fn, a) => {
    if (fn !== 'admin_set_truck_partner_code') return { data: null, error: { message: 'unknown fn' } }
    const tr = db.rows.trucks.find(x => x.id === a.p_truck_id)
    if (!tr) return { data: null, error: { code: 'P0002', message: 'no truck' } }
    if ((tr.referred_partner_code_id ?? null) !== (a.p_expected_old_code_id ?? null)) return { data: null, error: { code: '40001', message: 'stale' } }
    if ((tr.referred_partner_code_id ?? null) === (a.p_new_code_id ?? null)) return { data: { changed: false }, error: null }
    const codeOf = id => db.rows.partner_codes.find(x => x.id === id)
    const orgOf = id => db.rows.partner_orgs.find(o => o.id === codeOf(id)?.partner_id)?.name ?? null
    if (a.p_new_code_id && !codeOf(a.p_new_code_id)) return { data: null, error: { code: 'P0002', message: 'no code' } }
    const at = new Date(Date.parse('2026-12-15T10:00:00Z') + db.rows.truck_partner_code_changes.length * 60000).toISOString()
    db.rows.truck_partner_code_changes.push({ truck_id: tr.id, old_code_id: tr.referred_partner_code_id ?? null, new_code_id: a.p_new_code_id,
      old_code: tr.referred_partner_code_id ? codeOf(tr.referred_partner_code_id).code : null, new_code: a.p_new_code_id ? codeOf(a.p_new_code_id).code : null,
      old_partner: tr.referred_partner_code_id ? orgOf(tr.referred_partner_code_id) : null, new_partner: a.p_new_code_id ? orgOf(a.p_new_code_id) : null,
      changed_by: a.p_changed_by, changed_at: at, note: a.p_note })
    tr.referred_partner_code_id = a.p_new_code_id
    return { data: { changed: true }, error: null }
  }
  const makeDb = () => { const holder = { rows: rows() }; const db = fakeDb(holder.rows, (fn, a) => sqlLike(holder)(fn, a)); db.rows = holder.rows; return db }

  // ══ §2 ══
  head('§2 the view')
  const db = makeDb()
  const now = new Date('2026-12-15T12:00:00Z')
  let v = await S.truckPartnerCodeView(db, 'pca1-test-truck', now)
  t('§2 a truck with no code: current is None, no change yet, every code offered', v.current === null && v.lastChange === null && v.options.length === 3 && v.today === '2026-12-15')
  const optB = v.options.find(o => o.code === 'TESTB')
  t('§2 each option carries its partner, deal and signup uses (TESTB: Test Partner B, 20% off Pro for 6 months, 1 of 1)', optB.partnerName === 'Test Partner B' && optB.uses === 1 && optB.maxUses === 1
    && P.dealTextEn(optB, k => (k === 'pro' ? 'Pro' : k)) === '20% off Pro for 6 months')
  t('§2 TESTB shows Expired and Used up; TESTB-OLD shows Switched off; TESTA none', P.adminCodeFlags(optB, v.today).join() === 'expired,used_up'
    && P.adminCodeFlags(v.options.find(o => o.code === 'TESTB-OLD'), v.today).join() === 'off' && !P.adminCodeFlags(v.options.find(o => o.code === 'TESTA'), v.today).length)
  const vs = await S.truckPartnerCodeView(db, 'pca1-signup-truck', now)
  t('§2 a truck attributed at signup: its code, "signup", the redemption\'s date', vs.current?.code === 'TESTB' && vs.current.attached.how === 'signup' && vs.current.attached.at === '2026-01-10T10:00:00Z', JSON.stringify(vs.current?.attached))

  // ══ §3 + §4 + §5 ══
  head('§3–§5 attach, change, remove — through the one function; no use counted; the ledger follows')
  const usesBefore = (await S.codeOptions(db)).map(o => `${o.code}:${o.uses}`).join()
  const ledgerTrucks = async org => (await S.partnerLedger(db, org)).codes.map(cc => `${cc.code}=[${cc.trucks.map(x => `${x.name}${x.adminAttachedAt ? '@admin' : ''}`).sort().join('|')}]`).join(' ')
  t('§5 before: Partner A\'s TESTA has no truck; Partner B\'s TESTB has the signup truck', (await ledgerTrucks(orgA)) === 'TESTA=[]' && (await ledgerTrucks(orgB)) === 'TESTB=[Signup Test Truck] TESTB-OLD=[]', `${await ledgerTrucks(orgA)} · ${await ledgerTrucks(orgB)}`)

  let r = await S.setTruckPartnerCode(db, { truckId: 'pca1-test-truck', newCodeId: cA, expectedOldCodeId: null, changedBy: 'admin-op', note: 'Set up by hand' })
  const rpc1 = db.calls.filter(x => x.rpc).pop()
  t('§3 attach: one call to admin_set_truck_partner_code with the truck, new code, the code Admin saw (none), who and the note', r.ok && r.changed
    && JSON.stringify(rpc1.args) === JSON.stringify({ p_truck_id: 'pca1-test-truck', p_new_code_id: cA, p_expected_old_code_id: null, p_changed_by: 'admin-op', p_note: 'Set up by hand' }), JSON.stringify(rpc1))
  v = await S.truckPartnerCodeView(db, 'pca1-test-truck', now)
  t('§2 after an admin attach: TESTA, attached in Admin by admin@example.test, and the last change says none → TESTA', v.current?.code === 'TESTA' && v.current.attached.how === 'admin' && v.current.attached.by === 'admin@example.test'
    && P.changeLine(v.lastChange, () => 'W') === 'W · admin@example.test · none → TESTA (Test Partner A)' && v.lastChange.note === 'Set up by hand', JSON.stringify(v.lastChange))
  t('§5 attach → the truck is under TESTA in Partner A\'s ledger, marked as attached in Admin', (await ledgerTrucks(orgA)) === 'TESTA=[Test Truck (partner-code-admin-1)@admin]', await ledgerTrucks(orgA))

  r = await S.setTruckPartnerCode(db, { truckId: 'pca1-test-truck', newCodeId: cB, expectedOldCodeId: cA, changedBy: 'admin-op' })
  t('§3 change to an expired, used-up code is allowed (a correction)', r.ok && r.changed && db.rows.trucks[0].referred_partner_code_id === cB)
  t('§5 change → gone from Partner A\'s TESTA, now under Partner B\'s TESTB beside the signup truck', (await ledgerTrucks(orgA)) === 'TESTA=[]'
    && (await ledgerTrucks(orgB)) === 'TESTB=[Signup Test Truck|Test Truck (partner-code-admin-1)@admin] TESTB-OLD=[]', `${await ledgerTrucks(orgA)} · ${await ledgerTrucks(orgB)}`)

  r = await S.setTruckPartnerCode(db, { truckId: 'pca1-test-truck', newCodeId: null, expectedOldCodeId: cA, changedBy: 'admin-op' })
  t('§3 a stale read (Admin saw TESTA, it is TESTB) is refused and says so; nothing changes', !r.ok && r.stale === true && /changed since you opened it/.test(r.error) && db.rows.trucks[0].referred_partner_code_id === cB, JSON.stringify(r))
  r = await S.setTruckPartnerCode(db, { truckId: 'pca1-test-truck', newCodeId: cB, expectedOldCodeId: cB, changedBy: 'admin-op' })
  t('§3 saving the same code: no change, no log row', r.ok && r.changed === false && db.rows.truck_partner_code_changes.length === 2)
  r = await S.setTruckPartnerCode(db, { truckId: 'no-such-truck', newCodeId: null, expectedOldCodeId: null, changedBy: 'admin-op' })
  t('§3 an unknown truck is said plainly', !r.ok && r.error === 'That truck or code no longer exists.')
  r = await S.setTruckPartnerCode(db, { truckId: 'pca1-test-truck', newCodeId: null, expectedOldCodeId: cB, changedBy: 'admin-op', note: 'wrong partner' })
  v = await S.truckPartnerCodeView(db, 'pca1-test-truck', now)
  t('§3 remove: None, and the last change says TESTB (Test Partner B) → none', r.ok && v.current === null && P.changeLine(v.lastChange, () => 'W') === 'W · admin@example.test · TESTB (Test Partner B) → none')
  t('§5 remove → gone from Partner B\'s ledger; the signup truck stays', (await ledgerTrucks(orgB)) === 'TESTB=[Signup Test Truck] TESTB-OLD=[]', await ledgerTrucks(orgB))
  t('§3 every change is kept: 3 log rows (none→TESTA, TESTA→TESTB, TESTB→none), each with who', db.rows.truck_partner_code_changes.map(l => `${l.old_code ?? '-'}>${l.new_code ?? '-'}:${l.changed_by}`).join() === '->TESTA:admin-op,TESTA>TESTB:admin-op,TESTB>-:admin-op')

  const usesAfter = (await S.codeOptions(db)).map(o => `${o.code}:${o.uses}`).join()
  t('§4 no redemption written, so every code\'s uses (what max uses counts) are unchanged', usesBefore === usesAfter && !db.calls.some(x => x.insert || x.update), `${usesBefore} → ${usesAfter}`)
  t('§4 nothing touched the truck\'s trial, plan or promotional price (the only write is the function)', !db.calls.some(x => x.update) && db.calls.filter(x => x.rpc).every(x => x.rpc === 'admin_set_truck_partner_code'))
  const srv = read('lib/partner-code-admin-server.ts')
  t('§4 the server module never inserts or updates (no redemption, no deal): its one write is the rpc', !/\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(srv) && (srv.match(/\.rpc\(/g) || []).length === 1)

  // ══ §6 ══
  head('§6 the migration')
  const m = read('supabase/migrations/20261159_partner_code_admin_1.sql')
  const fnBody = m.slice(m.indexOf('create or replace function public.admin_set_truck_partner_code'), m.indexOf('revoke all on function public.admin_set_truck_partner_code'))
  t('§6 the change log table: truck, old/new code ids AND text and partner, who, when, note; RLS on; no access for anon / authenticated',
    /create table if not exists public\.truck_partner_code_changes/.test(m) && ['old_code_id', 'new_code_id', 'old_code ', 'new_code ', 'old_partner', 'new_partner', 'changed_by', 'changed_at', 'note'].every(c => m.includes(c))
    && /alter table public\.truck_partner_code_changes enable row level security/.test(m) && /revoke all on public\.truck_partner_code_changes from anon, authenticated/.test(m))
  t('§6 the trigger still refuses a change to a set code, except while the admin flag is on', /old\.referred_partner_code_id is not null and new\.referred_partner_code_id is distinct from old\.referred_partner_code_id\s+and coalesce\(current_setting\('hatchgrab\.partner_code_admin_change', true\), ''\) <> 'on'/.test(m))
  t('§6 the function locks the truck, refuses a stale read, does nothing for the same code', /from public\.trucks where id = p_truck_id for update/.test(fnBody) && /is distinct from p_expected_old_code_id[\s\S]*serialization_failure/.test(fnBody) && /is not distinct from p_new_code_id then\s+return jsonb_build_object\('changed', false\)/.test(fnBody))
  t('§6 the flag is set (transaction-local) right before the one UPDATE and cleared right after', /set_config\('hatchgrab\.partner_code_admin_change', 'on', true\);\s+update public\.trucks set referred_partner_code_id = p_new_code_id where id = p_truck_id;\s+perform set_config\('hatchgrab\.partner_code_admin_change', 'off', true\)/.test(fnBody))
  t('§6 the function logs every change and never writes a redemption or touches trial / plan / price', /insert into public\.truck_partner_code_changes/.test(fnBody) && !/partner_code_redemptions|trial_expires_at|plan_price_override|\bplan\s*=/.test(fnBody))
  t('§6 both functions revoked from public, anon, authenticated; the admin one granted to service_role only',
    /revoke all on function public\.trucks_referred_code_immutable\(\) from public, anon, authenticated/.test(m) && /revoke all on function public\.admin_set_truck_partner_code\(text, uuid, uuid, uuid, text\) from public, anon, authenticated/.test(m)
    && /grant execute on function public\.admin_set_truck_partner_code\(text, uuid, uuid, uuid, text\) to service_role/.test(m))
  t('§6 the self-test covers attach, plain-UPDATE refusal, change to an expired used-up code, stale refusal, flag not leaking, remove, 3 log rows, no redemption — and rolls back',
    ['self-test attach', 'a plain UPDATE changed a set code', 'self-test change (expired, used-up code)', 'a stale expected code was not refused', 'the admin flag outlived the function', 'self-test remove', 'expected 3 log rows', 'recorded a redemption', "raise exception 'pca1-selftest-passed'", "if sqlerrm <> 'pca1-selftest-passed' then raise; end if;"].every(s => m.includes(s)))
  t('§6 the self-test uses only the test truck test-truck-2, and only when it has no code', /where id = 'test-truck-2' and referred_partner_code_id is null/.test(m) && !/pizzeria-gusto|pizza-pasta-mondo/i.test(m))

  // ══ §7 ══
  head('§7 Admin')
  const page = read('app/(app)/admin/page.tsx'), comp = read('components/admin/TruckPartnerCode.tsx'), route = read('app/api/admin/truck-partner-code/route.ts')
  t('§7 the Partner code row is in the truck\'s Edit pop-up, after the promotional price, keyed by the truck', /<TruckPartnerCode key=\{editingTruck\.id\} truckId=\{editingTruck\.id\}/.test(page)
    && page.indexOf('<TruckPartnerCode') > page.indexOf('Promotional monthly price') && page.indexOf('<TruckPartnerCode') < page.indexOf('{/* Feature overrides */}'))
  t('§7 the one-line hint, word for word', comp.includes("Links this truck to the partner for commission. Doesn&apos;t apply the code&apos;s offer."))
  t('§7 "None", Change / Attach a code, Remove (with a confirm), search by code or partner, each option\'s partner and deal, the last change', ['>None<', "'Change' : 'Attach a code'", '>Remove</button>', 'Remove partner code', 'Search by code or partner', 'partnerName', 'dealTextEn', 'Last change: {changeLine('].every(s => comp.includes(s)))
  t('§7 Expired / Used up / Switched off shown on the current code and in the list', (comp.match(/<Flags c=\{/g) || []).length === 2)
  t('§7 the trucks table\'s 🤝 badge follows a save at once', /onChanged=\{code => setTrucks\(prev => prev\.map\(t => \(t\.id === editingTruck\.id \? \{ \.\.\.t, referred_code: code \} : t\)\)\)\}/.test(page))
  t('§7 the route is admin-only (401), validates the ids, maps a stale read to 409', /if \(!adminId\) return NextResponse\.json\(\{ error: 'Unauthorised' \}, \{ status: 401 \}\)/.test(route) && /if \(!\(await adminOperatorId\(req\)\)\) return NextResponse\.json\(\{ error: 'Unauthorised' \}, \{ status: 401 \}\)/.test(route)
    && /status: r\.stale \? 409 : 500/.test(route) && /uuidOrNull/.test(route))
  t('§7 the code card marks a truck attached in Admin', /\(Admin, \$\{new Intl\.DateTimeFormat/.test(read('components/admin/PartnerProgramme.tsx')))

  console.log(`\n${fail ? '✗' : '✅'} partner-code-admin-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
