// lib/accounting/email.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): THE "COULDN'T SEND" EMAIL to the truck's owner,
// sent ONCE per document after a day of failed tries (lib/accounting/post.ts). In the truck's country language (nothing stores an operator's
// own language — as the empty-schedule and new-events emails), words in `emailAccounting` (greeting and sign-off from emailOperator.newEvents),
// the lib/brand logo, the button in the logo orange. Sent through lib/email.ts sendConfirmationEmail (no new sender).
// Pure compose; the send is in sendAccountingFailureEmail (server).
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/emailAccounting'
import '@/lib/i18n/catalog/emailOperator'
import { emailLogo, escHtml } from '@/lib/email-layout'
import { langAttrOf } from '@/lib/page-lang'
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'

export interface FailureFacts { locale: string; truckName: string; program: string; day: string; settingsUrl: string }

export function composeAccountingFailureEmail(f: FailureFacts): { subject: string; html: string; text: string } {
  const t = translatorFor(f.locale, 'emailAccounting')
  const o = translatorFor(f.locale, 'emailOperator')
  const v = { program: f.program, day: f.day, truck: f.truckName }
  const html = `<div${langAttrOf(f.locale)} style="font-family:-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#334155">
    ${emailLogo(140)}
    <p>${escHtml(o('newEvents.hi'))}</p>
    <p>${escHtml(t('body', v))}</p>
    <p>${escHtml(t('check', v))}</p>
    <p style="margin:24px 0">
      <a href="${escHtml(f.settingsUrl)}" style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:white;padding:12px 24px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block">${escHtml(t('cta'))}</a>
    </p>
    <p style="color:#94a3b8;font-size:12px;margin-top:24px">${escHtml(o('newEvents.signoff'))}</p>
  </div>`
  const text = [o('newEvents.hi'), '', t('body', v), '', t('check', v), '', t('textLink', { url: f.settingsUrl }), '', o('newEvents.signoff')].join('\n')
  return { subject: t('subject', v), html, text }
}
