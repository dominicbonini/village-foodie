// lib/accounting/oauth.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): WHO MAY CONNECT a truck to Xero / QuickBooks,
// shared by app/api/accounting/connect and …/callback. The truck's owner or a manager (never staff), signed in (a cookie session — the
// connect link is a full-page visit), never a demo truck, the program's app set up (env vars) and the plan allowing
// `accounting_connection` (Pro and Unlimited).
import 'server-only'
import type { NextRequest } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { resolveTruckAccessWith } from '@/lib/truck-access'
import { isDemoIdentifier } from '@/lib/demo'
import { truckCan } from '@/lib/plans'
import { getPlanCatalog } from '@/lib/plans-server'
import { providerConfigured, type ProviderId } from '@/lib/accounting/config'
import type { Feature } from '@/lib/features'

export const NONCE_COOKIE = 'hg-acc-nonce'
export const isProvider = (p: unknown): p is ProviderId => p === 'xero' || p === 'quickbooks'
type TruckRow = Record<string, unknown> & { id: string; operator_id: string | null; dashboard_token: string | null }

export async function mayConnect(db: SupabaseClient, req: NextRequest, provider: ProviderId, where: { token?: string; truckId?: string }):
  Promise<{ ok: true; truck: TruckRow; userId: string | null } | { ok: false; code: 'not_set_up' | 'no_truck' | 'no_access' | 'plan' | 'demo' }> {
  if (!providerConfigured(provider)) return { ok: false, code: 'not_set_up' }
  const q = db.from('trucks').select('*')
  const { data: truck } = where.token ? await q.eq('dashboard_token', where.token).maybeSingle() : where.truckId ? await q.eq('id', where.truckId).maybeSingle() : { data: null }
  if (!truck) return { ok: false, code: 'no_truck' }
  const t = truck as TruckRow
  if (isDemoIdentifier(t.id)) return { ok: false, code: 'demo' }
  const access = await resolveTruckAccessWith(db, req, t)
  if (!access.ok || access.role === 'staff') return { ok: false, code: 'no_access' }
  if (!truckCan(t as never, await getPlanCatalog(), 'accounting_connection' as Feature)) return { ok: false, code: 'plan' }
  return { ok: true, truck: t, userId: access.userId }
}
