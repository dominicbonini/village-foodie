// lib/account-emails.ts — the account, team and demo emails that used to be written inline in their API routes, moved here unchanged
// (emails-i18n-1, 15 December 2026; docs/emails-i18n-1-report.md) so that every one of them:
//   • is built by ONE function per email (the route calls it; the checks render it in every language without running the route);
//   • reads its words from message keys in the reader's language (as it already did — Language Phases 1c / 1d part 2);
//   • goes out in the reader's direction (lib/email-layout.ts withEmailDirection: right to left for Arabic, Hebrew, Urdu).
// ⚠️ THE TEMPLATE LITERALS BELOW ARE COPIED BYTE FOR BYTE from the routes (whitespace included), so every English — and every other
// left-to-right — email is exactly what it was. Only a right-to-left email changes: it gains its direction.
// Pure: no request, no database, no send.
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/emailAccount'
import '@/lib/i18n/catalog/manageTeam'
import '@/lib/i18n/catalog/demoSaveEmail'
import { HATCHGRAB_LOGO_URL } from '@/lib/email-config'
import { emailLogo, withEmailDirection } from '@/lib/email-layout'
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'   // emails-i18n-1b: the one email orange (the logo's) — every button, link and accent

export interface AccountEmail { subject: string; html: string }

/** The password-reset email (emailAccount.passwordReset) — /api/auth/forgot-password. */
export function passwordResetEmail(p: { locale: string; resetUrl: string }): AccountEmail {
  const t = translatorFor(p.locale, 'emailAccount.passwordReset')
  const resetUrl = p.resetUrl
  const html = `
    <div style="font-family:Arial,sans-serif;color:#334155;max-width:600px;">
      ${emailLogo()}
      <h2 style="color:#0f172a;margin:0 0 16px;">${t('heading')}</h2>
      <p>${t('requested')}</p>
      <p>${t('click')}</p>
      <p style="margin:32px 0;">
        <a href="${resetUrl}"
           style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:white;padding:14px 28px;
                  text-decoration:none;border-radius:8px;font-weight:bold;
                  display:inline-block;">
          ${t('button')}
        </a>
      </p>
      <p style="color:#64748b;font-size:13px;">
        ${t('ignore')}
        ${t('unchanged')}
      </p>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;"/>
      <p style="color:#94a3b8;font-size:12px;">HatchGrab</p>
    </div>
  `
  return { subject: t('subject'), html: withEmailDirection(p.locale, html) }
}

/** The verify-your-new-login-email email (emailAccount.newEmail / changeEmail) — /api/auth/change-email. */
export function changeEmailVerifyEmail(p: { locale: string; verifyUrl: string }): AccountEmail {
  const t = translatorFor(p.locale, 'emailAccount')
  const verifyUrl = p.verifyUrl
  const html = `
        <div style="font-family:Arial,sans-serif;color:#334155;max-width:600px;">
          ${emailLogo()}
          <h2 style="color:#0f172a;">${t('newEmail.heading')}</h2>
          <p>${t('changeEmail.requested')}</p>
          <p>${t('changeEmail.click')}</p>
          <p style="margin:32px 0;">
            <a href="${verifyUrl}"
               style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:white;padding:14px 28px;
                      text-decoration:none;border-radius:8px;font-weight:bold;
                      display:inline-block;">
              ${t('newEmail.button')}
            </a>
          </p>
          <p style="color:#64748b;font-size:13px;">
            ${t('changeEmail.ignore')}
            ${t('changeEmail.stillActive')}
          </p>
        </div>
      `
  return { subject: t('newEmail.subject'), html: withEmailDirection(p.locale, html) }
}

/** The same link sent again — /api/auth/resend-verification. */
export function resendVerificationEmail(p: { locale: string; verifyUrl: string }): AccountEmail {
  const t = translatorFor(p.locale, 'emailAccount')
  const verifyUrl = p.verifyUrl
  const html = `
        <div style="font-family:Arial,sans-serif;color:#334155;max-width:600px;">
          ${emailLogo()}
          <h2 style="color:#0f172a;">${t('newEmail.heading')}</h2>
          <p>${t('resendVerification.requested')}</p>
          <p>${t('resendVerification.click')}</p>
          <p style="margin:32px 0;">
            <a href="${verifyUrl}"
               style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:white;padding:14px 28px;
                      text-decoration:none;border-radius:8px;font-weight:bold;
                      display:inline-block;">
              ${t('newEmail.button')}
            </a>
          </p>
          <p style="color:#64748b;font-size:13px;">
            ${t('resendVerification.ignore')}
            ${t('resendVerification.stillActive')}
          </p>
        </div>
      `
  return { subject: t('newEmail.subject'), html: withEmailDirection(p.locale, html) }
}

/** Manage › Team's invite — app/api/manage/route.ts invite_team_member. In the TRUCK's language (the invitee has no account yet). */
export function teamInviteEmail(p: { locale: string; truckName: string; name: string | null; role: string; inviteUrl: string }): AccountEmail {
  const te = translatorFor(p.locale, 'manageTeam')
  const truck = { name: p.truckName }
  const firstName = (p.name || '').split(' ')[0]
  const inviteRole = p.role === 'owner' ? 'owner' : p.role === 'manager' ? 'manager' : 'staff'
  const inviteSubject = te('inviteEmail.subject', { truck: truck.name })
  const inviteUrl = p.inviteUrl
  const html = `
      <div style="font-family:Arial,sans-serif;color:#334155;max-width:600px;">
        <img src="${HATCHGRAB_LOGO_URL}" alt="HatchGrab"
             width="180" style="margin-bottom:24px;display:block;"/>
        <h2 style="color:#0f172a;margin:0 0 16px;">
          ${inviteSubject}
        </h2>
        <p>${te('inviteEmail.greeting', { hasName: firstName ? 'yes' : 'no', name: firstName })}</p>
        <p>${te('inviteEmail.invited', { truck: truck.name, role: inviteRole })}</p>
        <p>${te('inviteEmail.click')}</p>
        <p style="margin:32px 0;">
          <a href="${inviteUrl}"
             style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:white;padding:14px 28px;
                    text-decoration:none;border-radius:8px;font-weight:bold;
                    display:inline-block;">
            ${te('inviteEmail.button')}
          </a>
        </p>
        <p style="color:#64748b;font-size:13px;">
          ${te('inviteEmail.ignore')}
        </p>
        <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;"/>
        <p style="color:#94a3b8;font-size:12px;">HatchGrab</p>
      </div>
    `
  return { subject: inviteSubject, html: withEmailDirection(p.locale, html) }
}

/** The demo's "your demo is saved" — /api/demo/save-email. In the language the demo was built in (its truck's). */
export function demoSaveEmail(p: { locale: string; returnUrl: string; deletionDate: string; daysLeft: number }): AccountEmail {
  const t = translatorFor(p.locale, 'demoSaveEmail')
  const { returnUrl, deletionDate, daysLeft } = p
  const html = `
            <div style="font-family:Arial,sans-serif;color:#334155;max-width:600px">
              <img src="${HATCHGRAB_LOGO_URL}" alt="HatchGrab" width="180" style="margin-bottom:24px;display:block"/>
              <h2 style="color:#0f172a">${t('heading')}</h2>
              <p>${t('intro')}</p>
              <p style="margin:24px 0">
                <a href="${returnUrl}" style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:#fff;padding:14px 28px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block">${t('button')}</a>
              </p>
              <p>${t('freshDay')}</p>
              <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0"/>
              <!-- Stating the deletion date is REQUIRED (spec Stage 4) — and it's the same date stored in
                   demo_sessions.expires_at, so the promise and the data can't drift apart. -->
              <p style="color:#64748b;font-size:13px">
                ${t.markup('deletion', { date: deletionDate, days: daysLeft, b: chunks => `<strong>${chunks}</strong>` })}
              </p>
              <p style="color:#94a3b8;font-size:12px">HatchGrab · hatchgrab.com</p>
            </div>`
  return { subject: t('subject'), html: withEmailDirection(p.locale, html) }
}

/** The deletion-scheduled email (emailAccount.deletionScheduled), to each owner — /api/account/request-deletion. */
export function deletionScheduledEmail(p: { locale: string; truckNames: string[]; dueLabel: string; days: number }): AccountEmail {
  const t = translatorFor(p.locale, 'emailAccount.deletionScheduled')
  const strong = (chunks: string) => `<strong>${chunks}</strong>`
  const truckList = p.truckNames.join(', ') || t('noTrucks')
  const ownerDueLabel = p.dueLabel
  const DELETION_WINDOW_DAYS = p.days
  const html = `
    ${emailLogo()}
    <p>${t('received')}</p>
    <p>${t.markup('orderingStopped', { trucks: truckList, b: strong })} ${t('readable', { days: DELETION_WINDOW_DAYS })}</p>
    <p>${t.markup('scheduled', { date: ownerDueLabel, b: strong })}</p>
    <p>${t.markup('cannotCancel', { b: strong })}</p>
    <p>${t('kept')}</p>`
  return { subject: t('subject'), html: withEmailDirection(p.locale, html) }
}
