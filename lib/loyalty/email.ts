// lib/loyalty/email.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): the REWARD-READY email and its send through Brevo.
// Transactional: one per reward, to the address on the order that earned it, in that order's language (its country's locale, as
// every customer email). Dominic's wording: subject "Your reward from {truck} is ready"; "You've earned: {reward}. It's ready next time
// you order with this email." and "Use by {date}." (left out when the reward never expires).
// 🔴 NO LINKS in the body (Dominic) — the only link is the standard privacy footer every customer email carries (Q2 = A).
// Not marketing, so no unsubscribe; the night hold (21:00–08:00 on the truck's clock) is lib/loyalty/run.ts's job.
// ⚠️ NOT SENT TODAY: the job only runs while platform_switches.loyalty_enabled is on (false).
import { HATCHGRAB_SENDER, HATCHGRAB_NOREPLY, HATCHGRAB_LOGO_URL } from '@/lib/email-config'
import { translatorFor } from '@/lib/i18n/translator'
import { withEmailDirection } from '@/lib/email-layout'
import { privacyFooterHtml, privacyFooterText } from '@/lib/email-privacy'
import '@/lib/i18n/catalog/emailLoyalty'
import '@/lib/i18n/catalog/emailCustomer'
import { orderDateText, reviewFromName } from '@/lib/reviews/email'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function rewardReadyEmail(p: { locale: string; truckName: string; reward: string; expiresAt: string | null; timeZone: string }): { subject: string; html: string; text: string } {
  const t = translatorFor(p.locale, 'emailLoyalty')
  const tc = translatorFor(p.locale, 'emailCustomer')
  const truck = p.truckName
  const date = orderDateText(p.locale, p.expiresAt, p.timeZone)
  const body = t('body', { reward: p.reward })
  const useBy = date ? t('useBy', { date }) : ''
  const html = `<div style="font-family:Arial,sans-serif;color:#334155;max-width:600px">
  <img src="${HATCHGRAB_LOGO_URL}" alt="HatchGrab" width="160" style="margin-bottom:24px;display:block"/>
  <h2 style="color:#0f172a">${esc(t('subject', { truck }))}</h2>
  <p>${esc(body)}</p>${useBy ? `\n  <p>${esc(useBy)}</p>` : ''}
  <p>${esc(truck)}</p>
  <p style="color:#94a3b8;font-size:12px;margin-top:32px">HatchGrab · hatchgrab.com${privacyFooterHtml(tc as never)}</p></div>`
  const text = [t('subject', { truck }), body, useBy, truck, privacyFooterText(tc as never)].filter(Boolean).join('\n\n')
  return { subject: t('subject', { truck }), html: withEmailDirection(p.locale, html), text }
}

/** Brevo, From "{truck} via HatchGrab", Reply-To the truck where it has an address (else hello@). Never throws. */
export async function sendRewardReadyEmail(m: { to: string; truckName: string; replyTo: string | null; subject: string; html: string; text: string }, fetchImpl: typeof fetch = fetch): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey) return { sent: false, reason: 'BREVO_API_KEY unset' }
  try {
    const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { accept: 'application/json', 'api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: reviewFromName(m.truckName), email: HATCHGRAB_NOREPLY },
        to: [{ email: m.to }],
        replyTo: m.replyTo ? { email: m.replyTo, name: m.truckName } : { email: HATCHGRAB_SENDER.replyTo },
        subject: m.subject,
        htmlContent: m.html,
        textContent: m.text,
      }),
    })
    return res.ok ? { sent: true } : { sent: false, reason: `Brevo ${res.status}` }
  } catch (e) { return { sent: false, reason: e instanceof Error ? e.message : 'send failed' } }
}
