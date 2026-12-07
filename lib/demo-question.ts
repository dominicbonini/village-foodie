// lib/demo-question.ts — 🔴 "QUESTIONS?" IN THE DEMO (demo-kitchen-4, 7 December 2026, docs/demo-kitchen-4-report.md). POST
// /api/demo/question's work, with its database, limits and sender passed in (app/api/demo/question/route.ts wires the real ones;
// scripts/demo-2.cjs passes fakes, so no test reaches the database, Upstash or Brevo).
//
// IT IS THE CONTACT FORM'S BACKEND (lib/contact-server.ts), REUSED — not a copy of it:
//   1 · the same bot checks: the hidden trap field, then the signed render timestamp (checkRenderToken; the page renders it with
//       contactRenderToken). A bot is answered "sent", and nothing is stored, sent, counted or limited;
//   2 · the same field rules (validateContact): the question is the message (10–5,000 characters) and the email is required and
//       checked exactly as the form checks it. There is no name field — the row's name is the demo's truck name (or "Demo visitor");
//   3 · the same two rate limits the contact form spends (5 an hour per address, 20 a day per email address) PLUS at most 5 an
//       hour from one demo (lib/ratelimit.ts demoQuestionRatelimit, keyed on the slug);
//   4 · SAVE FIRST, into contact_messages, as topic 'question' with the demo's context in `demo` (20261154). A failed save is the
//       error answer, never a pretend success;
//   5 · then the same email to the support inbox, Reply-To the visitor (contact-server deliver → contactMail, which marks it
//       "FROM A DEMO" with the context), and the same retry by the hourly job if it fails. From contact_messages it reaches the
//       Admin inbox exactly as a contact-form message does (lib/enquiries intake, then lib/inbox/read-model shows the context);
//   6 · count it: demo_events 'question_sent' for a demo that still exists — not for a signed-in admin (recordDemoEvent byAdmin).
//
// 🔴 THE VISITOR'S EMAIL COMES ONLY FROM THE VISITOR. The page pre-fills it from what this browser kept when it built the demo
// (lib/demo-board-build demoEmailFor, sessionStorage) — never from the server. Nothing here reads demo_sessions' email, and the
// answer carries nothing back but ok / a code.
import { checkRenderToken, deliver, ipHashOf, type ContactDeps, type ContactRow, type DemoQuestionContext } from '@/lib/contact-server'
import { CONTACT_TRAP_FIELD, validateContact, type ContactResult } from '@/lib/contact'
import { isDemoIdentifier } from '@/lib/demo'
import { createHash } from 'node:crypto'

/** The demo, as the question needs it: read by slug, demo trucks only. null when it no longer exists (it expired). */
export interface DemoForQuestion { id: string; name: string | null; country: string | null; createdAt: string | null; menuItems: number | null }

export interface DemoQuestionDeps extends Pick<ContactDeps, 'insert' | 'update' | 'limitIp' | 'limitEmail' | 'send' | 'now' | 'newId' | 'secret' | 'log'> {
  /** At most 5 an hour from one demo. true = under the limit. */
  limitDemo(key: string): Promise<boolean>
  demoBySlug(slug: string): Promise<DemoForQuestion | null>
  /** demo_events 'question_sent' (best effort, never throws). */
  count(demoId: string): Promise<void>
}

const LOCALE_RE = /^[a-z]{2}-[A-Z]{2}$/
const DEFAULT_NAME = /^Demo Kitchen \([a-z0-9]+\)$/i
const keyOf = (s: string) => createHash('sha256').update(s).digest('hex')
const cap = (s: string, n: number) => [...s].slice(0, n).join('')

/** The demo's own name, unless it is the placeholder a sample demo gets ("Demo Kitchen (ab12cd)"). */
export function demoTruckName(name: string | null | undefined): string | null {
  const n = (name ?? '').trim()
  return n && !DEFAULT_NAME.test(n) ? n : null
}

export async function submitDemoQuestion(raw: unknown, ip: string | null, byAdmin: boolean, deps: DemoQuestionDeps): Promise<{ status: number; body: ContactResult }> {
  const log = deps.log ?? ((l, m) => console[l](m))
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { status: 400, body: { ok: false, code: 'failed' } }
  const body = raw as Record<string, unknown>
  const now = deps.now()

  // 1 · bots — the contact form's two checks, in its order
  if (typeof body[CONTACT_TRAP_FIELD] === 'string' && (body[CONTACT_TRAP_FIELD] as string).trim()) {
    log('info', '[demo-question] trap field filled — treated as a bot, nothing stored')
    return { status: 200, body: { ok: true } }
  }
  const clock = checkRenderToken(body.rendered, now, deps.secret)
  if (clock === 'fast' || clock === 'forged') {
    log('info', `[demo-question] render timestamp ${clock} — treated as a bot, nothing stored`)
    return { status: 200, body: { ok: true } }
  }

  // 2 · the slug must name a demo (by its form — a demo that has since expired is still asked about), then the form's rules
  const slug = typeof body.slug === 'string' ? body.slug.trim() : ''
  if (!isDemoIdentifier(slug)) return { status: 400, body: { ok: false, code: 'failed' } }
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const message = typeof body.message === 'string' ? body.message.trim() : ''
  const fields = validateContact({ topic: 'question', name: 'Demo visitor', email, business: '', message })
  if (Object.keys(fields).length) return { status: 400, body: { ok: false, code: 'invalid', fields } }

  // 3 · the contact form's limits, then the demo's own
  const ipHash = ipHashOf(ip, deps.secret)
  if (ip && !(await deps.limitIp(ipHash ?? keyOf(`ip:${ip}`)))) return { status: 429, body: { ok: false, code: 'rate_limited' } }
  if (!(await deps.limitEmail(keyOf(`email:${email.toLowerCase()}`)))) return { status: 429, body: { ok: false, code: 'rate_limited' } }
  if (!(await deps.limitDemo(keyOf(`demo:${slug}`)))) return { status: 429, body: { ok: false, code: 'rate_limited' } }

  // 4 · the context, then save first
  let demo: DemoForQuestion | null = null
  try { demo = await deps.demoBySlug(slug) } catch (e) { log('warn', `[demo-question] could not read the demo for its context: ${e instanceof Error ? e.message : String(e)}`) }
  const locale = typeof body.locale === 'string' && LOCALE_RE.test(body.locale) ? body.locale : null
  const truckName = demoTruckName(demo?.name)
  const context: DemoQuestionContext = {
    demo_id: demo?.id ?? null, slug, truck_name: demo?.name ? cap(demo.name.trim(), 120) || null : null, country: demo?.country ?? null,
    language: locale, menu_items: demo?.menuItems ?? null, created_at: demo?.createdAt ?? null, expired: !demo,
  }
  const row: ContactRow = {
    id: deps.newId(), created_at: now.toISOString(), topic: 'question', name: truckName ? cap(truckName, 100) : 'Demo visitor', email,
    business_name: truckName ? cap(truckName, 120) : null, message, country: demo?.country && /^[A-Z]{2}$/.test(demo.country) ? demo.country : null,
    locale, page_path: cap(`/try/${slug}`, 500), ip_hash: ipHash, email_status: null, provider_message_id: null, email_attempts: 0, demo: context,
  }
  if (clock === 'unchecked') log('warn', '[demo-question] CONTACT_IP_SALT is not set: no timing check and no IP hash for this message')
  const saved = await deps.insert(row)
  if (saved.error) {
    log('error', `[demo-question] could not save a question (${row.id}): ${saved.error}`)
    return { status: 500, body: { ok: false, code: 'failed' } }
  }

  // 5 · the contact form's email (and its retry, if this send fails); 6 · the count
  await deliver(row, deps, log as NonNullable<ContactDeps['log']>)
  if (demo && !byAdmin) await deps.count(demo.id)
  return { status: 200, body: { ok: true } }
}
