// app/api/accounting/callback/[provider]/route.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): where Xero / Intuit send
// the owner back. Register https://www.hatchgrab.com/api/accounting/callback/xero and …/quickbooks in each app.
// The signed state and the nonce cookie must match, and the person must still be allowed (mayConnect, from their own session). Then the
// code is exchanged, the tokens are stored encrypted, the defaults are picked (lib/accounting/service.ts saveNewConnection) and they are
// sent back to Manage › Settings › Accounting (#accounting) with ?accounting=connected | failed | cancelled.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { callbackUrl, clientOf } from '@/lib/accounting/config'
import { readState } from '@/lib/accounting/crypto'
import { isProvider, mayConnect, NONCE_COOKIE } from '@/lib/accounting/oauth'
import { providerOf, saveNewConnection } from '@/lib/accounting/service'
import { manageTabHref } from '@/lib/manage-links'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params
  if (!isProvider(provider)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const sp = req.nextUrl.searchParams
  const state = readState(sp.get('state'))
  const nonce = req.cookies.get(NONCE_COOKIE)?.value
  if (!state || state.provider !== provider || !nonce || nonce !== state.nonce) return NextResponse.json({ error: 'expired_state' }, { status: 400 })
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const may = await mayConnect(db, req, provider, { truckId: state.truckId })
  if (!may.ok) return NextResponse.json({ error: 'Not available', code: may.code }, { status: 403 })
  const back = (outcome: string) => {
    const res = NextResponse.redirect(new URL(`${manageTabHref('settings', { token: String(may.truck.dashboard_token) })}&accounting=${outcome}&program=${provider}#accounting`, req.nextUrl.origin))
    res.cookies.set(NONCE_COOKIE, '', { path: '/api/accounting/callback', maxAge: 0 })
    return res
  }
  const code = sp.get('code')
  if (!code) return back('cancelled')
  try {
    const c = await providerOf(provider).exchange(fetch, clientOf(provider), code, callbackUrl(provider, req.nextUrl.origin), sp.get('realmId'), new Date())
    await saveNewConnection(db, may.truck, provider, c, may.userId)
    return back('connected')
  } catch (e) {
    console.error(`[accounting] ${provider} connect failed:`, e instanceof Error ? e.message : e)
    return back('failed')
  }
}
