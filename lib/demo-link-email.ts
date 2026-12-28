// lib/demo-link-email.ts — demo-2 (30 October 2026, docs/demo-2-report.md): "here is the link to your demo", sent to the
// email a landing-page visitor gives before the build, once the build has finished.
//
// THE SAME TRANSACTIONAL PATH as /api/demo/save-email: Brevo, from HATCHGRAB_SENDER, written in the demo truck's
// language (the `demoLinkEmail` words). It is not an order email, so the demo's "never email" rule (which suppresses
// ORDER mail on a demo truck) does not apply to it.
// 🔴 THE LINK CARRIES NO TOKEN: `/try/<slug>`, the walkthrough page, which reads the demo by its slug — the same
// identifier the customer order page already shows in its URL. The dashboard token never leaves the server here.
// BEST-EFFORT: a failed send is logged and reported to the caller, never thrown — the visitor already has their demo.
// 🔴 demo-emails-dedupe-2 (28 December 2026): THE ONE DEMO-LINK EMAIL. The build ("email me when it's ready"), the walkthrough's
// "Email me the link" and /api/demo/save-email (the pop-up, DemoGetStarted) all send THIS template — the save email
// (lib/account-emails.ts demoSaveEmail, "Your demo is saved") is gone, and with it the second wording. Its deletion sentence names the
// stored expiry date in bold; with no date (never expected: every caller has saved the email first) the sentence is left out, not guessed.
import { HATCHGRAB_SENDER, HATCHGRAB_LOGO_URL } from '@/lib/email-config'
import { translatorFor } from '@/lib/i18n/translator'
import { formatLongDate, localDateOfInstant, timeSettingsOr, type TimeSettings } from '@/lib/time-utils'
import type { AppLocale } from '@/lib/i18n/locales'
import '@/lib/i18n/catalog/demoLinkEmail'
import { withEmailDirection } from '@/lib/email-layout'   // emails-i18n-1: right to left for Arabic, Hebrew, Urdu; LTR unchanged
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'   // emails-i18n-1b: the one email orange (the logo's) — every button, link and accent

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The walkthrough link for a demo — `/try/<slug>` on the given base. Never a dashboard token. */
export const demoWalkthroughUrl = (base: string, slug: string) => `${base.replace(/\/$/, '')}/try/${encodeURIComponent(slug)}`

export async function sendDemoLinkEmail(p: {
  to: string; slug: string; expiresAt: string | null; locale: AppLocale; time: TimeSettings | null
  /** The site base the link points at (NEXT_PUBLIC_HATCHGRAB_URL, else the request's own origin). */
  base: string
}): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = process.env.BREVO_API_KEY
  if (!apiKey) return { sent: false, reason: 'BREVO_API_KEY unset' }
  const t = translatorFor(p.locale, 'demoLinkEmail')
  const url = demoWalkthroughUrl(p.base, p.slug)
  const ts = timeSettingsOr(p.time, 'demo link email')
  // demo-emails-dedupe-2: one `keepUntil` sentence with the stored date (the old deletionOn / deletionWeek pair is gone; `deletion` itself was retired in demo-v3-1 and is not reused). The date goes in
  // bold through a marker: the words are escaped first, then the marker's place takes the bold date.
  const date = p.expiresAt ? formatLongDate(localDateOfInstant(p.expiresAt, ts.timeZone), ts) : null
  if (!date) console.warn(`[demo-link-email] ${p.slug}: no expiry date — the deletion sentence is left out`)
  const DATE_MARK = '[[HG-DATE]]'
  const deletionText = date ? t('keepUntil', { date }) : ''
  const deletionHtml = date ? esc(t('keepUntil', { date: DATE_MARK })).replace(DATE_MARK, `<b>${esc(date)}</b>`) : ''
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { accept: 'application/json', 'api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: HATCHGRAB_SENDER.name, email: HATCHGRAB_SENDER.email },
        to: [{ email: p.to }],
        replyTo: { email: HATCHGRAB_SENDER.replyTo },
        subject: t('subject'),
        htmlContent: withEmailDirection(p.locale, `
          <div style="font-family:Arial,sans-serif;color:#334155;max-width:600px">
            <img src="${HATCHGRAB_LOGO_URL}" alt="HatchGrab" width="180" style="margin-bottom:24px;display:block"/>
            <h2 style="color:#0f172a">${esc(t('heading'))}</h2>
            <p>${esc(t('intro'))}</p>
            <p style="margin:24px 0">
              <a href="${esc(url)}" style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:#fff;padding:14px 28px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block">${esc(t('button'))}</a>
            </p>
            <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0"/>
            ${deletionHtml ? `<p style="color:#64748b;font-size:13px">${deletionHtml}</p>` : ''}
            <p style="color:#94a3b8;font-size:12px">HatchGrab · hatchgrab.com</p>
          </div>`),
        textContent: `${t('heading')}\n\n${t('intro')}\n\n${url}${deletionText ? `\n\n${deletionText}` : ''}`,
      }),
    })
    if (!res.ok) return { sent: false, reason: `Brevo ${res.status}` }
    return { sent: true }
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : 'send failed' }
  }
}
