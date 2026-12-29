// app/api/accounting/callback/[provider]/route.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): where Xero / Intuit send
// the owner back. Register https://www.hatchgrab.com/api/accounting/callback/xero and …/quickbooks in each app.
// The signed state and the nonce cookie must match, and the person must still be allowed (mayConnect, from their own session). Then the
// code is exchanged, the tokens are stored encrypted, the defaults are picked (lib/accounting/service.ts saveNewConnection) and they are
// sent back to Manage › Settings › Accounting (#accounting) with ?accounting=connected | failed | cancelled.
// reports-one-1 (29 December 2026, docs/reports-one-1-report.md): Settings › Accounting is gone — they go back to Manage › Reports › Sales
// with the Accounting panel open (&panel=accounting). On connecting, the missing clearing accounts are made in the program at once
// (createAccounts — what "Create these for me" did) and the tax rates were already matched by the defaults; anything that can't be done is
// left for the panel, which opens Accountant settings at that row.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { callbackUrl, clientOf } from '@/lib/accounting/config'
import { readState } from '@/lib/accounting/crypto'
import { isProvider, mayConnect, NONCE_COOKIE } from '@/lib/accounting/oauth'
import { createAccounts, providerOf, saveNewConnection } from '@/lib/accounting/service'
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
    const res = NextResponse.redirect(new URL(`${manageTabHref('reports', { token: String(may.truck.dashboard_token) })}&panel=accounting&accounting=${outcome}&program=${provider}`, req.nextUrl.origin))
    res.cookies.set(NONCE_COOKIE, '', { path: '/api/accounting/callback', maxAge: 0 })
    return res
  }
  const code = sp.get('code')
  if (!code) return back('cancelled')
  try {
    const c = await providerOf(provider).exchange(fetch, clientOf(provider), code, callbackUrl(provider, req.nextUrl.origin), sp.get('realmId'), new Date())
    await saveNewConnection(db, may.truck, provider, c, may.userId)
    // reports-one-1: the missing clearing accounts at once; a failure is fine — the panel shows the row and "Set up the missing accounts"
    try { const made = await createAccounts(db, may.truck as never); if (!made.ok) console.error(`[accounting] ${provider} accounts not made on connect: ${made.reason}`) }
    catch (e) { console.error(`[accounting] ${provider} accounts not made on connect:`, e instanceof Error ? e.message : e) }
    return back('connected')
  } catch (e) {
    console.error(`[accounting] ${provider} connect failed:`, e instanceof Error ? e.message : e)
    return back('failed')
  }
}
