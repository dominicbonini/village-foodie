// lib/operator-welcome.ts — 🔴 THE OPERATOR WELCOME EMAIL (emails-i18n-1, 15 December 2026; docs/emails-i18n-1-report.md Part C).
//
// Sent when an admin creates an operator account (app/api/admin/create-operator/route.ts) and when Admin resends it
// (app/api/admin/welcome-email/route.ts). Dominic's approved wording (English source, messages/en-GB.json `emailOperatorWelcome`):
//
//   Subject: Your HatchGrab account is ready
//   Hi, / Your HatchGrab account for {truck name} is ready. / [Log in] / Email: {email} / Temporary password: {password} /
//   You'll choose your own password when you first log in. / Next: 1. Check your menu and allergens. 2. Add when and where you're
//   trading. 3. Get the HatchGrab app for your tablet or phone: App Store · Google Play / Any questions, just reply to this email. /
//   Dominic / Founder, HatchGrab
//
// • Line 3 names only the stores the truck's country has the app in (country_settings ios_app_available / android_app_available);
//   with neither it is left out and the list has two steps.
// • A RESEND WITHOUT A NEW PASSWORD never shows one (the password is never stored): the two password lines give way to one line
//   pointing at "Forgot password?" (emailOperatorWelcome.noPassword — new wording, see the report).
// • In the truck's country's language (the operator has no stored language of their own), laid out by lib/email-layout.ts
//   (right to left for Arabic, Hebrew, Urdu), with a plain-text part. Reply-To is the country's address (lib/contact-address.ts).
// Pure, apart from sendWelcomeEmail's one fetch (injectable for tests).
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/emailOperatorWelcome'
// the login page's own "Forgot your password?" label, quoted by the resend's line
import '@/lib/i18n/catalog/auth'
import { isEnglish } from '@/lib/i18n/locales'
import { HATCHGRAB_SENDER } from '@/lib/email-config'
import { emailButton, emailShell, escHtml } from '@/lib/email-layout'
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'   // emails-i18n-1b: the one email orange (the logo's) — every button, link and accent

export interface WelcomeStores { ios: boolean; android: boolean }

export interface WelcomeFacts {
  locale: string
  truckName: string
  email: string
  /** The temporary password — null on a plain resend, which must never show or reset one. */
  password: string | null
  /** The site the Log in button opens (NEXT_PUBLIC_HATCHGRAB_URL). */
  base: string
  stores: WelcomeStores
  /** The truck's country's App Store page (lib/app-badges appStoreUrlFor) and Google Play page. */
  appStoreUrl: string
  googlePlayUrl: string
}

export interface WelcomeMessage { subject: string; html: string; text: string }

/** The login page, in the email's language for a non-English one (proxy.ts reads ?lang= on the account pages). */
export const welcomeLoginUrl = (base: string, locale: string): string =>
  `${base.replace(/\/$/, '')}/login${isEnglish(locale) ? '' : `?lang=${encodeURIComponent(locale)}`}`

export function composeOperatorWelcome(f: WelcomeFacts): WelcomeMessage {
  const t = translatorFor(f.locale, 'emailOperatorWelcome')
  const forgot = translatorFor(f.locale, 'auth')('login.forgot')
  const login = welcomeLoginUrl(f.base, f.locale)
  const stores = [
    ...(f.stores.ios ? [{ name: 'App Store', url: f.appStoreUrl }] : []),
    ...(f.stores.android ? [{ name: 'Google Play', url: f.googlePlayUrl }] : []),
  ]
  const steps: { html: string; text: string }[] = [
    { html: escHtml(t('step1')), text: t('step1') },
    { html: escHtml(t('step2')), text: t('step2') },
  ]
  if (stores.length) {
    const storesHtml = stores.map(s => `<a href="${escHtml(s.url)}" style="color:${HATCHGRAB_LOGO_ORANGE_HEX};">${escHtml(s.name)}</a>`).join(' · ')
    const storesText = stores.map(s => `${s.name} (${s.url})`).join(' · ')
    // The store names are links, so the sentence is translated whole and the names go in as one already-escaped value.
    steps.push({ html: escHtml(t('step3', { stores: '\u0000' })).replace('\u0000', storesHtml), text: t('step3', { stores: storesText }) })
  }
  const credentialsHtml = f.password != null
    ? `<p style="margin:0 0 4px;">${escHtml(t('emailLine', { email: f.email }))}</p>
<p style="margin:0 0 16px;">${escHtml(t('passwordLine', { password: '\u0000' })).replace('\u0000', `<code style="background:#f1f5f9;padding:2px 6px;border-radius:4px;font-size:15px;">${escHtml(f.password)}</code>`)}</p>
<p>${escHtml(t('choosePassword'))}</p>`
    : `<p style="margin:0 0 16px;">${escHtml(t('emailLine', { email: f.email }))}</p>
<p>${escHtml(t('noPassword', { forgot }))}</p>`
  const html = emailShell(f.locale, `<p>${escHtml(t('greeting'))}</p>
<p>${escHtml(t('ready', { truck: '\u0000' })).replace('\u0000', `<strong>${escHtml(f.truckName)}</strong>`)}</p>
${emailButton(login, t('button'))}
${credentialsHtml}
<p style="margin:24px 0 4px;"><strong>${escHtml(t('next'))}</strong></p>
<ol style="margin:0 0 16px;padding-inline-start:24px;">
${steps.map(s => `<li style="margin:0 0 6px;">${s.html}</li>`).join('\n')}
</ol>
<p>${escHtml(t('questions'))}</p>
<p style="margin-top:28px;">Dominic<br/>${escHtml(t('role'))}</p>`)
  const text = [
    t('greeting'), '',
    t('ready', { truck: f.truckName }), '',
    `${t('button')}: ${login}`, '',
    t('emailLine', { email: f.email }),
    ...(f.password != null ? [t('passwordLine', { password: f.password }), '', t('choosePassword')] : ['', t('noPassword', { forgot })]),
    '',
    t('next'),
    ...steps.map((s, i) => `${i + 1}. ${s.text}`),
    '',
    t('questions'), '',
    'Dominic',
    t('role'),
  ].join('\n')
  return { subject: t('subject'), html, text }
}

export type WelcomeSendResult = { ok: true; messageId: string | null } | { ok: false; error: string }

/** Strip anything address-shaped from a provider's error before it is stored or shown. */
export const scrubError = (s: string): string => String(s ?? '').replace(/[^\s@<>"']+@[^\s@<>"']+/g, '[address]').slice(0, 500)

/** Post the welcome email to Brevo. NEVER THROWS: the account exists either way; the outcome is returned to be recorded. */
export async function sendWelcomeEmail(
  m: WelcomeMessage & { to: string; replyTo: string },
  fetchImpl: typeof fetch,
  apiKey: string | undefined,   // passed explicitly (no default): an explicit undefined means "no key", never "read the env"
): Promise<WelcomeSendResult> {
  if (!apiKey) return { ok: false, error: 'The email provider is not set up on this server (no Brevo key).' }
  try {
    const res = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { accept: 'application/json', 'api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        sender: { name: HATCHGRAB_SENDER.name, email: HATCHGRAB_SENDER.email },
        to: [{ email: m.to }],
        replyTo: { email: m.replyTo },
        subject: m.subject,
        htmlContent: m.html,
        textContent: m.text,
        tags: ['operator-welcome'],
      }),
      signal: AbortSignal.timeout(10_000),
    })
    const body = await res.text().catch(() => '')
    if (!res.ok) return { ok: false, error: scrubError(`Brevo ${res.status}${body ? `: ${body}` : ''}`) }
    let messageId: string | null = null
    try { messageId = (JSON.parse(body) as { messageId?: string }).messageId ?? null } catch { /* accepted without a body */ }
    return { ok: true, messageId }
  } catch (err) {
    return { ok: false, error: scrubError(err instanceof Error ? err.message : 'send failed') }
  }
}
