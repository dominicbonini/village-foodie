// lib/empty-schedule-email.ts — 🔴 THE "NO UPCOMING EVENTS" EMAIL (emails-i18n-1c, 15 December 2026; docs/emails-i18n-1c-report.md).
//
// The scraper (scripts/run-scraper.js checkEmptySchedule) finds a truck with a schedule page but no future events and, at most once
// every 14 days, asks the app to tell its operator (app/api/scraper/empty-schedule-email). Until emails-i18n-1c the scraper wrote
// and sent this email itself, in English only — Dominic's rule: every email an operator gets is in their language.
//
// • The language: the operator's own, else the truck's country language. Nothing stores an operator's own language yet, so it is the
//   truck's country language (lib/i18n/server-locale localeForTruck), like the welcome email and the "new events found" email.
// • The words are message keys (emailOperator.emptySchedule.*, with the "new events" email's greeting and sign-off). The two ways to
//   add events quote the Manage › Schedule buttons' own labels (manageScheduleImport.title, manageScheduleEvent.addEvent), so the
//   email names the buttons exactly as the operator sees them, in every language.
// • The frame is the "new events found" email's (its sibling, sent from app/api/inbound-schedule), with the lib/brand logo (every
//   HatchGrab email to an operator carries it — docs/brand-register.md); right to left for Arabic, Hebrew
//   and Urdu — added by the SENDER (sendConfirmationEmail's locale → withEmailDirection), so the html here carries only its lang;
//   the button in the logo orange (emails-i18n-1b).
// Pure: no request, no database.
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/emailOperator'
import '@/lib/i18n/catalog/manageScheduleEvent'
import '@/lib/i18n/catalog/manageScheduleImport'
import { emailLogo, escHtml } from '@/lib/email-layout'
import { langAttrOf } from '@/lib/page-lang'
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'   // emails-i18n-1b: the one email orange (the logo's)

export interface EmptyScheduleFacts {
  locale: string
  truckName: string
  /** The operator's first name, or null → the plain greeting ("Hi there,"). */
  firstName: string | null
  /** Manage › Schedule for this truck, absolute. */
  manageUrl: string
}

export interface EmptyScheduleMessage { subject: string; html: string; text: string }

export function composeEmptyScheduleEmail(f: EmptyScheduleFacts): EmptyScheduleMessage {
  const t = translatorFor(f.locale, 'emailOperator')
  const importLabel = translatorFor(f.locale, 'manageScheduleImport')('title')
  const addLabel = translatorFor(f.locale, 'manageScheduleEvent')('addEvent')
  const name = (f.firstName ?? '').trim()
  const hi = name ? t('emptySchedule.hiName', { name }) : t('newEvents.hi')
  const bold = (c: string) => `<strong>${c}</strong>`
  const html = `<div${langAttrOf(f.locale)} style="font-family:-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#334155">
    ${emailLogo(140)}
    <p>${escHtml(hi)}</p>
    <p>${escHtml(t('emptySchedule.intro'))}</p>
    <p>${escHtml(t('emptySchedule.twoWays'))}</p>
    <ul style="color:#475569">
      <li>${t.markup('emptySchedule.importWay', { import: escHtml(importLabel), b: bold })}</li>
      <li>${t.markup('emptySchedule.manualWay', { add: escHtml(addLabel), b: bold })}</li>
    </ul>
    <p style="margin:24px 0">
      <a href="${escHtml(f.manageUrl)}" style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:white;padding:12px 24px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block">
        ${escHtml(t('emptySchedule.cta'))}
      </a>
    </p>
    <p>${escHtml(t('emptySchedule.breakLine'))}</p>
    <p style="color:#94a3b8;font-size:12px;margin-top:24px">${escHtml(t('newEvents.signoff'))}</p>
  </div>`
  const text = [hi, '', t('emptySchedule.intro'), '', t('emptySchedule.textLink', { url: f.manageUrl }), '', t('emptySchedule.breakLine'), '', t('newEvents.signoff')].join('\n')
  return { subject: t('emptySchedule.subject', { truck: f.truckName }), html, text }
}
