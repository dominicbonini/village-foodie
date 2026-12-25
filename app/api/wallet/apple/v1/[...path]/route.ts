// app/api/wallet/apple/v1/[...path]/route.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): APPLE WALLET'S WEB
// SERVICE. The pass's webServiceURL is <origin>/api/wallet/apple; Wallet appends Apple's paths:
//   POST   v1/devices/{device}/registrations/{passTypeId}/{serial}   register for updates (body { pushToken })  → 201 new, 200 again
//   DELETE v1/devices/{device}/registrations/{passTypeId}/{serial}   unregister                                   → 200
//   GET    v1/devices/{device}/registrations/{passTypeId}?passesUpdatedSince=tag   serials changed since tag → 200 { serialNumbers, lastUpdated } / 204
//   GET    v1/passes/{passTypeId}/{serial}                            the latest pass (If-Modified-Since → 304)
//   POST   v1/log                                                     Wallet's error log (logged, 200)
// The pass's own calls carry "Authorization: ApplePass <authenticationToken>" — compared in constant time with the pass's token; wrong or
// missing → 401. Everything 404s when Apple isn't configured. The tag is the newest `updated_at` in epoch milliseconds.
import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { appleConfig } from '@/lib/loyalty/wallet/config'
import { passBySerial, type PassRow } from '@/lib/loyalty/wallet/data'
import { applePassBytes, pkpassHeaders } from '@/lib/loyalty/wallet/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const DEVICE = /^[A-Za-z0-9_-]{1,128}$/
const status = (n: number) => new NextResponse(null, { status: n, headers: { 'cache-control': 'no-store' } })
const db = (): SupabaseClient => createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })

function authorised(req: NextRequest, p: PassRow): boolean {
  const m = /^ApplePass\s+(\S+)$/.exec(req.headers.get('authorization') ?? '')
  if (!m) return false
  const a = Buffer.from(m[1]), b = Buffer.from(p.authToken)
  return a.length === b.length && timingSafeEqual(a, b)
}

type Ctx = { params: Promise<{ path?: string[] }> }

async function handle(req: NextRequest, ctx: Ctx, method: 'GET' | 'POST' | 'DELETE'): Promise<NextResponse> {
  const cfg = appleConfig()
  if (!cfg) return status(404)
  const parts = (await ctx.params).path ?? []
  try {
    // v1/log
    if (method === 'POST' && parts.length === 1 && parts[0] === 'log') {
      try { const j = await req.json() as { logs?: unknown[] }; console.warn('[wallet] apple log:', JSON.stringify(j?.logs ?? []).slice(0, 2000)) } catch { /* nothing to log */ }
      return status(200)
    }
    // v1/passes/{passTypeId}/{serial}
    if (method === 'GET' && parts.length === 3 && parts[0] === 'passes') {
      if (parts[1] !== cfg.passTypeId) return status(404)
      const d = db()
      const p = await passBySerial(d, parts[2])
      if (!p || p.platform !== 'apple') return status(404)
      if (!authorised(req, p)) return status(401)
      const since = req.headers.get('if-modified-since')
      if (since && Date.parse(since) >= Math.floor(Date.parse(p.updatedAt) / 1000) * 1000) return status(304)
      const built = await applePassBytes(d, p, cfg)
      if (!built) return status(404)
      return new NextResponse(new Uint8Array(built.bytes), { status: 200, headers: pkpassHeaders(p, p.updatedAt) })
    }
    // v1/devices/{device}/registrations/{passTypeId}[/{serial}]
    if (parts[0] === 'devices' && parts[2] === 'registrations' && DEVICE.test(parts[1] ?? '') && parts[3] === cfg.passTypeId) {
      const device = parts[1]
      const d = db()
      if (parts.length === 4 && method === 'GET') {
        const sinceTag = Number(req.nextUrl.searchParams.get('passesUpdatedSince') ?? '')
        const { data: regs } = await d.from('loyalty_pass_devices').select('pass_id').eq('device_id', device)
        const ids = ((regs as { pass_id: string }[] | null) ?? []).map(r => r.pass_id)
        if (!ids.length) return status(204)
        let q = d.from('loyalty_passes').select('serial, updated_at').in('id', ids).eq('platform', 'apple').is('revoked_at', null)
        if (Number.isFinite(sinceTag) && sinceTag > 0) q = q.gt('updated_at', new Date(sinceTag).toISOString())
        const { data: rows } = await q
        const list = (rows as { serial: string; updated_at: string }[] | null) ?? []
        if (!list.length) return status(204)
        const last = Math.max(...list.map(r => Date.parse(r.updated_at)))
        return NextResponse.json({ serialNumbers: list.map(r => r.serial), lastUpdated: String(last) }, { headers: { 'cache-control': 'no-store' } })
      }
      if (parts.length === 5 && (method === 'POST' || method === 'DELETE')) {
        const p = await passBySerial(d, parts[4])
        if (!p || p.platform !== 'apple') return status(404)
        if (!authorised(req, p)) return status(401)
        if (method === 'DELETE') {
          await d.from('loyalty_pass_devices').delete().eq('pass_id', p.id).eq('device_id', device)
          return status(200)
        }
        let pushToken = ''
        try { const j = await req.json() as { pushToken?: unknown }; pushToken = typeof j.pushToken === 'string' ? j.pushToken.trim() : '' } catch { /* bad body */ }
        if (!pushToken || pushToken.length > 256) return status(400)
        const { data: had } = await d.from('loyalty_pass_devices').select('push_token').eq('pass_id', p.id).eq('device_id', device).maybeSingle()
        const { error } = await d.from('loyalty_pass_devices').upsert({ pass_id: p.id, device_id: device, push_token: pushToken }, { onConflict: 'pass_id,device_id' })
        if (error) return status(500)
        return status(had ? 200 : 201)
      }
    }
    return status(404)
  } catch (e) {
    console.error('[wallet] apple web service failed:', e instanceof Error ? e.message : e)
    return status(500)
  }
}

export const GET = (req: NextRequest, ctx: Ctx) => handle(req, ctx, 'GET')
export const POST = (req: NextRequest, ctx: Ctx) => handle(req, ctx, 'POST')
export const DELETE = (req: NextRequest, ctx: Ctx) => handle(req, ctx, 'DELETE')
