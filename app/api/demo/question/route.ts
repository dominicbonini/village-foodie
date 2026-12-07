// app/api/demo/question/route.ts — "QUESTIONS?" IN THE DEMO SENDS HERE (demo-kitchen-4, 7 December 2026,
// docs/demo-kitchen-4-report.md). The work is lib/demo-question.ts submitDemoQuestion — the contact form's own backend
// (lib/contact-server.ts) with the demo's context and one more limit. This file only wires the real database (service role —
// contact_messages has RLS on and no policies), the Upstash limits, Brevo and the funnel count. HatchGrab host only, as
// /api/contact is.
// 🔴 It answers ok / a code and nothing else: no email, no token, nothing about the demo goes back to the browser.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { randomUUID } from 'node:crypto'
import { isHatchGrabHost } from '@/lib/brand'
import { contactIpRatelimit, contactEmailRatelimit, demoQuestionRatelimit } from '@/lib/ratelimit'
import { brevoSend, contactSecret, type ContactRow } from '@/lib/contact-server'
import { submitDemoQuestion, type DemoForQuestion } from '@/lib/demo-question'
import { recordDemoEvent } from '@/lib/demo-events'
import { isAdminRequest } from '@/lib/demo-guard'
import { isDemoIdentifier } from '@/lib/demo'

export const runtime = 'nodejs'

const supabase = createClient(
  (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

/** A limiter that fails OPEN, as /api/contact's do: an Upstash outage must not refuse a person's question. */
async function under(limiter: typeof contactIpRatelimit, key: string): Promise<boolean> {
  try { return (await limiter.limit(key)).success } catch (err) {
    console.error('[demo-question] rate-limit check failed, allowing through:', err)
    return true
  }
}

/** The demo truck for a slug (demo trucks only) and its active menu items — its name, country and age, never its email. */
async function demoBySlug(slug: string): Promise<DemoForQuestion | null> {
  const { data } = await supabase.from('trucks').select('id, name, country, created_at').eq('slug', slug).maybeSingle()
  if (!data || !isDemoIdentifier(String(data.id))) return null
  const { count } = await supabase.from('menu_items_db').select('id', { count: 'exact', head: true }).eq('truck_id', data.id).eq('is_active', true)
  return { id: String(data.id), name: (data.name as string | null) ?? null, country: (data.country as string | null) ?? null, createdAt: (data.created_at as string | null) ?? null, menuItems: count ?? null }
}

export async function POST(req: NextRequest) {
  if (!isHatchGrabHost(req.headers.get('host') || '')) return NextResponse.json({ ok: false, code: 'failed' }, { status: 404 })
  let raw: unknown
  try { raw = await req.json() } catch { return NextResponse.json({ ok: false, code: 'failed' }, { status: 400 }) }
  const fwd = req.headers.get('x-forwarded-for')
  const ip = fwd ? fwd.split(',')[0].trim() || null : null
  const byAdmin = await isAdminRequest(req)
  const { status, body } = await submitDemoQuestion(raw, ip, byAdmin, {
    insert: async (row: ContactRow) => ({ error: (await supabase.from('contact_messages').insert(row)).error?.message ?? null }),
    update: async (id, patch) => ({ error: (await supabase.from('contact_messages').update(patch).eq('id', id)).error?.message ?? null }),
    limitIp: key => under(contactIpRatelimit, key),
    limitEmail: key => under(contactEmailRatelimit, key),
    limitDemo: key => under(demoQuestionRatelimit, key),
    send: mail => brevoSend(mail),
    now: () => new Date(),
    newId: () => randomUUID(),
    secret: contactSecret(),
    demoBySlug,
    count: demoId => recordDemoEvent(supabase, { demoId, event: 'question_sent', byAdmin }),
  })
  return NextResponse.json(body, { status })
}
