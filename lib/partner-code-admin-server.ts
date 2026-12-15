// lib/partner-code-admin-server.ts — partner-code-admin-1 (15 December 2026, docs/partner-code-admin-1-report.md): a truck's partner
// code against the database, for Admin only (service role). The ONE write is public.admin_set_truck_partner_code (migration
// 20261159): it locks the truck, refuses a stale read, sets trucks.referred_partner_code_id and logs the change, in one transaction —
// the trigger trucks_referred_code_immutable refuses every other change to a set code.
import 'server-only'
import type { AdminCodeOption, AttachedInfo, PartnerCodeChange, TruckPartnerCodeView } from '@/lib/partner-code-admin'

type Res<T> = PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>
interface Q<T> {
  eq(c: string, v: unknown): Q<T>
  in(c: string, v: unknown[]): Q<T>
  order(c: string, o: { ascending: boolean }): Q<T>
  limit(n: number): Res<T[]>
  maybeSingle(): Res<T>
  then: Res<T[]>['then']
}
/** The few calls used here — a Supabase client, or a stand-in in scripts/partner-code-admin-1.cjs. */
export interface Db {
  from(table: string): { select(cols: string): Q<Record<string, unknown>> }
  rpc(fn: string, args: Record<string, unknown>): Res<unknown>
}

const CODE_COLS = 'id, code, partner_id, deal_type, deal_value, deal_months, deal_plan_key, deal_currency, valid_until, max_uses, active, partner_orgs(name)'

function mapCode(r: Record<string, unknown>, uses: number): AdminCodeOption {
  const p = (Array.isArray(r.partner_orgs) ? r.partner_orgs[0] : r.partner_orgs) as { name?: string } | null
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return {
    id: String(r.id), code: String(r.code), partnerId: String(r.partner_id), partnerName: p?.name ?? '',
    dealType: r.deal_type as AdminCodeOption['dealType'], dealValue: Number(r.deal_value), dealMonths: num(r.deal_months),
    dealPlanKey: (r.deal_plan_key as string | null) ?? null, dealCurrency: (r.deal_currency as string | null) ?? null,
    validUntil: (r.valid_until as string | null) ?? null, maxUses: num(r.max_uses), uses, active: r.active === true,
  }
}

/** Every partner code, with its partner and its signup uses, sorted by code. */
export async function codeOptions(db: Db): Promise<AdminCodeOption[]> {
  const [{ data: codes, error }, { data: reds, error: rErr }] = await Promise.all([
    db.from('partner_codes').select(CODE_COLS).order('code', { ascending: true }).limit(2000),
    db.from('partner_code_redemptions').select('code_id').limit(100000),
  ])
  if (error) throw new Error(`The partner codes could not be read (${error.message}).`)
  if (rErr) throw new Error(`The codes' uses could not be read (${rErr.message}).`)
  const uses: Record<string, number> = {}
  for (const r of (reds ?? []) as { code_id: string }[]) uses[r.code_id] = (uses[r.code_id] ?? 0) + 1
  return ((codes ?? []) as Record<string, unknown>[]).map(r => mapCode(r, uses[String(r.id)] ?? 0))
}

async function whoIs(db: Db, operatorId: string | null): Promise<string | null> {
  if (!operatorId) return null
  const { data } = await db.from('operators').select('email').eq('id', operatorId).maybeSingle()
  return ((data as { email?: string | null } | null)?.email ?? null) || null
}

/** The truck's partner code, how and when it was attached, its last admin change, and every code Admin can pick. */
export async function truckPartnerCodeView(db: Db, truckId: string, now = new Date()): Promise<TruckPartnerCodeView> {
  const today = now.toISOString().slice(0, 10)
  const [{ data: truck, error: tErr }, options, { data: logs, error: lErr }] = await Promise.all([
    db.from('trucks').select('id, referred_partner_code_id').eq('id', truckId).maybeSingle(),
    codeOptions(db),
    db.from('truck_partner_code_changes').select('changed_at, changed_by, old_code, new_code, old_partner, new_partner, new_code_id, note')
      .eq('truck_id', truckId).order('changed_at', { ascending: false }).limit(1),
  ])
  if (tErr) throw new Error(`The truck could not be read (${tErr.message}).`)
  if (!truck) throw new Error('No such truck.')
  if (lErr) throw new Error(`The partner code history could not be read (${lErr.message}).`)
  const last = ((logs ?? []) as Record<string, unknown>[])[0] ?? null
  const lastBy = last ? await whoIs(db, (last.changed_by as string | null) ?? null) : null
  const lastChange: PartnerCodeChange | null = last ? {
    at: String(last.changed_at), by: lastBy, oldCode: (last.old_code as string | null) ?? null, newCode: (last.new_code as string | null) ?? null,
    oldPartner: (last.old_partner as string | null) ?? null, newPartner: (last.new_partner as string | null) ?? null, note: (last.note as string | null) ?? null,
  } : null
  const currentId = ((truck as Record<string, unknown>).referred_partner_code_id as string | null) ?? null
  let current: TruckPartnerCodeView['current'] = null
  if (currentId) {
    const code = options.find(o => o.id === currentId)
    let attached: AttachedInfo = { at: null, how: 'unknown', by: null }
    if (last && last.new_code_id === currentId) attached = { at: String(last.changed_at), how: 'admin', by: lastBy }
    else {
      const { data: red } = await db.from('partner_code_redemptions').select('applied_at, created_at').eq('truck_id', truckId).eq('code_id', currentId).maybeSingle()
      const r = red as { applied_at?: string | null; created_at?: string | null } | null
      if (r) attached = { at: r.applied_at ?? r.created_at ?? null, how: 'signup', by: null }
    }
    if (code) current = { ...code, attached }
  }
  return { truckId, current, lastChange, options, today }
}

export type SetOutcome = { ok: true; changed: boolean } | { ok: false; error: string; stale?: boolean }

/** Attach (null → code), change (code → other) or remove (code → null). `expectedOldCodeId` is the code Admin showed. Never throws. */
export async function setTruckPartnerCode(db: Db, a: { truckId: string; newCodeId: string | null; expectedOldCodeId: string | null; changedBy: string | null; note?: string | null }): Promise<SetOutcome> {
  try {
    const { data, error } = await db.rpc('admin_set_truck_partner_code', {
      p_truck_id: a.truckId, p_new_code_id: a.newCodeId, p_expected_old_code_id: a.expectedOldCodeId, p_changed_by: a.changedBy, p_note: a.note ?? null,
    })
    if (error) {
      if (error.code === '40001') return { ok: false, stale: true, error: 'This truck\'s partner code was changed since you opened it. Close and reopen the truck to see it.' }
      if (error.code === 'P0002') return { ok: false, error: 'That truck or code no longer exists.' }
      return { ok: false, error: `The partner code could not be saved (${error.message}).` }
    }
    return { ok: true, changed: (data as { changed?: boolean } | null)?.changed === true }
  } catch (e) {
    return { ok: false, error: `The partner code could not be saved (${e instanceof Error ? e.message : String(e)}).` }
  }
}
