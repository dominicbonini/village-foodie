// app/api/demo/email-stop/route.ts — demo-emails-dedupe-2 (28 December 2026, docs/demo-emails-dedupe-2-report.md): "STOP THESE EMAILS".
// The link at the foot of the founder follow-up (lib/demo-followup.ts) and the day-11 reminder (lib/demo-expiry-reminder.ts): GET (the
// link — no login) and POST (one-click, RFC 8058 List-Unsubscribe-Post, from the mail client's own button). Either puts the address's
// hash on public.demo_email_stops (lib/demo-email-stop.ts); both emails check that list before every send, for every demo of the address.
// GET shows a short page in the email's language ("You won't get any more demo emails."). The same pattern as /api/reviews/unsubscribe.
// ⚠️ A link scanner that opens every link in an email would also stop it (as for any GET unsubscribe link): a rare stop that was not
// asked for costs one email; a stop link that needs a second click is one most people never finish.
// Under /api/ so the marketing country router never redirects it.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { validStopLink, stopDemoEmails } from '@/lib/demo-email-stop'
import { translatorFor } from '@/lib/i18n/translator'
import { resolveLocale } from '@/lib/i18n/locales'
import { langAttrOf } from '@/lib/page-lang'
import { emailDirAttr } from '@/lib/email-layout'
import '@/lib/i18n/catalog/demoFollowup'
import '@/lib/i18n/catalog/errorsCustomer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const db = () => createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const HEADERS = { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex, nofollow' }

function page(locale: string, title: string, status: number) {
  return new NextResponse(`<!doctype html><html${langAttrOf(locale)}${emailDirAttr(locale)}><head><meta charset="utf-8"><meta name="robots" content="noindex, nofollow"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title></head>
<body style="font-family:Arial,sans-serif;color:#334155;max-width:560px;margin:48px auto;padding:0 20px"><h1 style="font-size:22px;color:#0f172a">${esc(title)}</h1><p style="color:#94a3b8;font-size:13px">HatchGrab</p></body></html>`, { status, headers: HEADERS })
}

async function handle(req: NextRequest, source: 'link' | 'one_click') {
  const q = new URL(req.url).searchParams
  const hash = q.get('h')
  const locale = resolveLocale(q.get('l'))
  const t = translatorFor(locale, 'demoFollowup')
  if (!validStopLink(hash, q.get('s'))) {
    return source === 'one_click' ? new NextResponse(null, { status: 404 }) : page(locale, t('stopInvalid'), 404)
  }
  const ok = await stopDemoEmails(db(), { hash }, source)
  // A stop we could not write is not confirmed: 503, so a one-click client retries, and the reader sees the shared "Something went wrong.
  // Please try again." (errorsCustomer.try_again), never a confirmation that is not true.
  if (!ok) return source === 'one_click' ? new NextResponse(null, { status: 503 }) : page(locale, translatorFor(locale, 'errorsCustomer')('try_again'), 503)
  return source === 'one_click' ? new NextResponse(null, { status: 200 }) : page(locale, t('stopped'), 200)
}

export async function GET(req: NextRequest) { return handle(req, 'link') }
export async function POST(req: NextRequest) { return handle(req, 'one_click') }
