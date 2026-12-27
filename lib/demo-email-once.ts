// lib/demo-email-once.ts — demo-emails-dedupe-1 (27 December 2026, docs/demo-emails-dedupe-1-report.md): THE SENDING RULES THAT STOP
// ONE PERSON GETTING TWO EMAILS FOR THE SAME MOMENT. Logic only: no email's words are decided here.
//
//   a · ONE DEMO-LINK EMAIL PER (DEMO, ADDRESS). Whichever capture comes first — the pop-up's building screen or ready screen
//       (/api/demo/save-email), "Just email me a link" (DemoGetStarted → save-email), "Email me the link" at the end of the demo
//       (/api/demo/walkthrough), or an email given with the build (/api/demo) — claims the send BEFORE it goes; every later capture of the
//       same address for the same demo finds the claim and sends nothing. A different address is its own claim (one email).
//       🔴 THE CLAIM IS THE DATABASE'S, NOT A READ-THEN-SEND:
//         • primary — an INSERT into demo_link_emails, whose primary key is (truck_id, email): of two requests at once, exactly one
//           insert succeeds and the other gets 23505 (migration 20261193 — committed, run only with Dominic's go-ahead);
//         • until that table exists — a compare-and-set on the demo's own session row (email_sent_at + email, the address the link
//           went to). Two requests for the same row serialise on its row lock and the second re-evaluates its WHERE against the
//           first's committed row (READ COMMITTED), so the same address can never be claimed twice at once. Its one gap: A, then B,
//           then A again would send A a second link (the row remembers only the last address) — the table closes it.
//       A send that certainly did not go (Brevo refused it, or no key is set) gives the claim back so a later capture can try again; an
//       unknown outcome keeps it — never risk a second copy.
//   b · AFTER SIGN-UP, NO MORE DEMO NUDGES. The founder follow-up and the day-11 reminder skip a demo whose address belongs to an account
//       (operators.email, any case) as well as a demo a sign-up claimed (claimed_by_operator_id, as before).
//   c · THE FOUNDER FOLLOW-UP ONCE PER PERSON, EVER — across all their demos (see lib/demo-followup.ts: checked before the claim and again
//       after it, so two overlapping sweeps cannot both send to one address).
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemoIdentifier } from '@/lib/demo'

/** The form every demo address is stored and compared in (recordDemoVisitorEmail stores it so too). */
export const normaliseDemoEmail = (email: string) => email.trim().toLowerCase()

export const DEMO_LINK_EMAILS_TABLE = 'demo_link_emails'

export type LinkEmailClaim =
  | { claimed: true; via: 'table' | 'session'; stamp: string; email: string }
  | { claimed: false; reason: 'already-sent' | 'unavailable'; detail?: string }

/** PostgREST / Postgres "that table is not there" (before migration 20261193 is run). */
const tableMissing = (e: { code?: string; message?: string } | null | undefined) =>
  !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|schema cache/i.test(e.message ?? ''))

/** Rule a: claim the ONE demo-link email for this demo and address. Call BEFORE sending; send only when `claimed`. */
export async function claimDemoLinkEmail(supabase: SupabaseClient, truckId: string, email: string, now = new Date()): Promise<LinkEmailClaim> {
  if (!isDemoIdentifier(truckId)) return { claimed: false, reason: 'unavailable', detail: 'not a demo truck' }
  const addr = normaliseDemoEmail(email)
  const stamp = now.toISOString()
  const { error } = await supabase.from(DEMO_LINK_EMAILS_TABLE).insert({ truck_id: truckId, email: addr, sent_at: stamp })
  if (!error) {
    // Kept in step for Admin and the retention tier: the session row says a link went, and to which address.
    await supabase.from('demo_sessions').update({ email_sent_at: stamp }).eq('truck_id', truckId)
    return { claimed: true, via: 'table', stamp, email: addr }
  }
  if (error.code === '23505') return { claimed: false, reason: 'already-sent' }
  if (!tableMissing(error)) console.warn(`[demo-email-once] link-email table refused for ${truckId} (${error.code ?? ''} ${error.message}) — using the session claim`)
  return claimOnSession(supabase, truckId, addr, stamp)
}

/** The session-row compare-and-set (see the header). Three conditional UPDATEs, each atomic on its own row:
 *  nothing sent yet · sent to a different address · sent with no address recorded (rows from before this rule). */
async function claimOnSession(supabase: SupabaseClient, truckId: string, addr: string, stamp: string): Promise<LinkEmailClaim> {
  const patch = { email_sent_at: stamp, email: addr }
  const attempts = [
    (q: ReturnType<typeof base>) => q.is('email_sent_at', null),
    (q: ReturnType<typeof base>) => q.not('email_sent_at', 'is', null).not('email', 'is', null).neq('email', addr),
    (q: ReturnType<typeof base>) => q.not('email_sent_at', 'is', null).is('email', null),
  ]
  function base() { return supabase.from('demo_sessions').update(patch).eq('truck_id', truckId) }
  for (const narrow of attempts) {
    const { data, error } = await narrow(base()).select('truck_id')
    if (error) return { claimed: false, reason: 'unavailable', detail: error.message }
    if (data && (data as unknown[]).length > 0) return { claimed: true, via: 'session', stamp, email: addr }
  }
  return { claimed: false, reason: 'already-sent' }
}

/** Give a claim back after a send that certainly did not go (only our own claim: matched on its stamp). */
export async function releaseDemoLinkEmail(supabase: SupabaseClient, truckId: string, claim: LinkEmailClaim): Promise<void> {
  if (!claim.claimed) return
  try {
    if (claim.via === 'table') {
      await supabase.from(DEMO_LINK_EMAILS_TABLE).delete().eq('truck_id', truckId).eq('email', claim.email).eq('sent_at', claim.stamp)
    }
    await supabase.from('demo_sessions').update({ email_sent_at: null }).eq('truck_id', truckId).eq('email_sent_at', claim.stamp)
  } catch (err) {
    console.warn(`[demo-email-once] could not give back the link-email claim for ${truckId}:`, err)
  }
}

/** Did the send certainly NOT go? (No key set, or Brevo answered 4xx.) Then the claim may be given back. A 5xx or a network error is
 *  unknown — the email may have gone — so the claim stays. */
export const linkSendCertainlyFailed = (r: { sent: boolean; reason?: string }) =>
  !r.sent && (/BREVO_API_KEY unset/.test(r.reason ?? '') || /^Brevo 4\d\d$/.test(r.reason ?? ''))

/** Rule b: does this address belong to an account? `null` = could not tell (the caller holds the email for the next run). */
export async function hasAccountFor(supabase: SupabaseClient, email: string): Promise<boolean | null> {
  const addr = normaliseDemoEmail(email)
  if (!addr) return false
  // ilike for the case of older rows (sign-up stores lowercase); %, _ and \ are escaped so the address matches only itself.
  const pattern = addr.replace(/[\\%_]/g, c => `\\${c}`)
  const { data, error } = await supabase.from('operators').select('id').ilike('email', pattern).limit(1)
  if (error) { console.warn(`[demo-email-once] account check failed: ${error.message}`); return null }
  return Array.isArray(data) && data.length > 0
}
