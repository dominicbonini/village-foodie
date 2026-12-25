// app/api/accounting/connect/[provider]/route.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): "Connect Xero" /
// "Connect QuickBooks" (Manage › Settings › Accounting). GET ?token=<dashboard token>, a full-page visit: checks who is asking
// (lib/accounting/oauth.ts mayConnect), then sends them to the program's own sign-in with a signed, 15-minute `state` and a nonce in an
// httpOnly cookie (the callback must see both). Hidden (404) while the program's env vars are missing.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { callbackUrl, clientOf } from '@/lib/accounting/config'
import { newNonce, signState } from '@/lib/accounting/crypto'
import { isProvider, mayConnect, NONCE_COOKIE } from '@/lib/accounting/oauth'
import { providerOf } from '@/lib/accounting/service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params
  if (!isProvider(provider)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const token = req.nextUrl.searchParams.get('token') ?? ''
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const may = await mayConnect(db, req, provider, { token })
  if (!may.ok) return NextResponse.json({ error: 'Not available', code: may.code }, { status: may.code === 'not_set_up' || may.code === 'no_truck' ? 404 : 403 })
  const nonce = newNonce()
  const state = signState({ truckId: may.truck.id, provider, userId: may.userId, nonce, exp: Date.now() + 15 * 60 * 1000, back: '' })
  const res = NextResponse.redirect(providerOf(provider).authorizeUrl(clientOf(provider).id, callbackUrl(provider, req.nextUrl.origin), state))
  res.cookies.set(NONCE_COOKIE, nonce, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/api/accounting/callback', maxAge: 15 * 60 })
  return res
}
