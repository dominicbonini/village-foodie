// app/api/admin/truck-partner-code/route.ts — partner-code-admin-1 (15 December 2026, docs/partner-code-admin-1-report.md): Admin ›
// Trucks › Edit › "Partner code". ADMIN ONLY (signed-in operator with is_admin, cookie or the native app's Bearer).
//
//   GET  ?truckId=…                                      → TruckPartnerCodeView (current code, how / when attached, last change, codes)
//   POST { truckId, codeId | null, expectedCodeId | null, note? } → attach / change / remove, then the fresh view
//
// Attribution only: lib/partner-code-admin.ts. The write is public.admin_set_truck_partner_code (logged, one transaction).
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { truckPartnerCodeView, setTruckPartnerCode, type Db } from '@/lib/partner-code-admin-server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const db = supabase as unknown as Db

/** The signed-in admin's operator id (who made the change), or null. */
async function adminOperatorId(req: NextRequest): Promise<string | null> {
  const supabaseAuth = await createSupabaseServerClient()
  let { data: { user } } = await supabaseAuth.auth.getUser()
  if (!user) {
    const authz = req.headers.get('authorization')
    const jwt = authz?.startsWith('Bearer ') ? authz.slice(7) : null
    if (jwt) {
      const { data: { user: bearerUser } } = await supabase.auth.getUser(jwt)
      if (bearerUser) user = bearerUser
    }
  }
  if (!user) return null
  const { data: caller } = await supabase.from('operators').select('id, is_admin').eq('auth_user_id', user.id).single()
  return caller?.is_admin ? String(caller.id) : null
}

const uuidOrNull = (v: unknown): string | null | undefined =>
  v === null ? null : typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : undefined

export async function GET(req: NextRequest) {
  if (!(await adminOperatorId(req))) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const truckId = req.nextUrl.searchParams.get('truckId') ?? ''
  if (!truckId) return NextResponse.json({ error: 'No truck given.' }, { status: 400 })
  try {
    return NextResponse.json({ ok: true, view: await truckPartnerCodeView(db, truckId) })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not read the partner code.' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  const adminId = await adminOperatorId(req)
  if (!adminId) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const body = await req.json().catch(() => null) as { truckId?: unknown; codeId?: unknown; expectedCodeId?: unknown; note?: unknown } | null
  const truckId = typeof body?.truckId === 'string' ? body.truckId : ''
  const codeId = uuidOrNull(body?.codeId ?? null)
  const expected = uuidOrNull(body?.expectedCodeId ?? null)
  if (!truckId || codeId === undefined || expected === undefined) return NextResponse.json({ error: 'Give the truck, the new code (or null) and the code you saw (or null).' }, { status: 400 })
  const note = typeof body?.note === 'string' ? body.note.slice(0, 500) : null
  const r = await setTruckPartnerCode(db, { truckId, newCodeId: codeId, expectedOldCodeId: expected, changedBy: adminId, note })
  if (!r.ok) return NextResponse.json({ error: r.error, stale: r.stale === true }, { status: r.stale ? 409 : 500 })
  try {
    return NextResponse.json({ ok: true, changed: r.changed, view: await truckPartnerCodeView(db, truckId) })
  } catch {
    return NextResponse.json({ ok: true, changed: r.changed, view: null })
  }
}
