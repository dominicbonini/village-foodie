// lib/email-layout.ts — 🔴 THE SHARED EMAIL LAYOUT (emails-i18n-1, 15 December 2026; docs/emails-i18n-1-report.md).
//
// Every email a customer, operator, team member or demo visitor reads is written in their language (message keys, read with
// translatorFor) and laid out with the helpers here:
//   • emailDirAttr / emailLangDirAttrs — ` dir="rtl"` for a right-to-left language (Arabic, Hebrew, Urdu), and ` lang="…"` for any
//     non-English one. ⚠️ For an ENGLISH or other left-to-right email these add exactly what the email had before (nothing, or the
//     lang its <html> already carried), so every GB / US email stays byte-identical; only an RTL email changes, gaining its direction.
//   • emailShell — the HatchGrab account emails' frame: the logo (lib/brand through HATCHGRAB_LOGO_URL — never a typed path) above the
//     body, in the reader's direction. New HatchGrab emails use it; older ones keep their own frame and take only the direction.
//   • emailButton — the orange button those emails use.
//   🟠 emails-i18n-1b (15 December 2026): ONE ORANGE IN EVERY EMAIL — the logo's, HATCHGRAB_LOGO_ORANGE_HEX (#F26B1D) from lib/brand,
//     imported by every template, never typed. Buttons, links, headings and price/deal accents use it; a pale panel uses
//     emailOrangeTint (the same orange mixed with white). No other orange is allowed in an email (scripts/emails-i18n-1.cjs checks).
//     Emails only: the website's colours and HATCHGRAB_ORANGE_HEX (#EF8B2C, the plans PDF) are untouched.
// Pure: no request, no React, no database. Client-safe (nothing here imports server-only code).
import { HATCHGRAB_LOGO_URL } from '@/lib/email-config'
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'
import { langAttrOf } from '@/lib/page-lang'

/** Right to left: Arabic, Hebrew, Urdu — the same rule as lib/script-fonts.ts isRtl and lib/public-script.ts isRtlLang. */
export const isRtlEmailLocale = (locale: string | null | undefined): boolean => /^(ar|he|ur)(-|$)/i.test(String(locale ?? ''))

/** ` dir="rtl"` for a right-to-left language, else nothing — so a left-to-right email's markup is unchanged. */
export const emailDirAttr = (locale: string | null | undefined): string => (isRtlEmailLocale(locale) ? ' dir="rtl"' : '')

/** ` lang="fr-FR"` for a non-English language (lib/page-lang langAttrOf) plus ` dir="rtl"` when it reads right to left. */
export const emailLangDirAttrs = (locale: string | null | undefined): string => `${langAttrOf(locale)}${emailDirAttr(locale)}`

/** An email's HTML in its reader's direction. LEFT-TO-RIGHT (every English, French, Japanese … email): returned UNCHANGED, byte for
 *  byte. RIGHT-TO-LEFT: a whole document gets dir="rtl" on its <html> and <body> (whichever it has); a fragment (most of our emails are one <div> or a
 *  few <p>) is wrapped in one <div dir="rtl"> that also aligns it right — some mail apps drop <html> attributes, none drops a div's. */
export function withEmailDirection(locale: string | null | undefined, html: string): string {
  if (!isRtlEmailLocale(locale)) return html
  if (/<(html|body)[\s>]/i.test(html)) {
    return html
      .replace(/<html(?![^>]*\bdir=)/i, '<html dir="rtl"')
      .replace(/<body(?![^>]*\bdir=)([^>]*)>/i, '<body dir="rtl"$1>')
  }
  if (html.startsWith('<div dir="rtl"')) return html   // already in its direction (applied twice is applied once)
  return `<div dir="rtl" style="direction:rtl;text-align:right;">${html}</div>`
}

/** The side text starts on: 'right' for an RTL email, else 'left' — for the few inline `text-align` styles. */
export const emailStartSide = (locale: string | null | undefined): 'left' | 'right' => (isRtlEmailLocale(locale) ? 'right' : 'left')

/** Escape text for HTML: names, emails and anything a person typed are never put in raw. */
export const escHtml = (s: string): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The orange button. `href` and `label` are escaped here. */
export function emailButton(href: string, label: string): string {
  return `<p style="margin:28px 0;"><a href="${escHtml(href)}" style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:#ffffff;padding:14px 28px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block;">${escHtml(label)}</a></p>`
}

/** The logo orange mixed with white: `pct` % orange (8 → a pale panel, 30 → its border). Derived, so there is still one orange. */
export function emailOrangeTint(pct: number): string {
  const p = Math.min(100, Math.max(0, pct)) / 100
  const hex = HATCHGRAB_LOGO_ORANGE_HEX.replace('#', '')
  const mix = (i: number) => Math.round(parseInt(hex.slice(i, i + 2), 16) * p + 255 * (1 - p)).toString(16).padStart(2, '0')
  return `#${mix(0)}${mix(2)}${mix(4)}`.toUpperCase()
}

/** The HatchGrab logo for an email: the versioned PNG from lib/brand (HATCHGRAB_LOGO_URL), never a typed path. */
export function emailLogo(width = 180): string {
  return `<img src="${HATCHGRAB_LOGO_URL}" alt="HatchGrab" width="${width}" style="margin-bottom:24px;display:block;"/>`
}

/** A whole HatchGrab email: <html lang dir>, the logo, then `inner` (already-escaped HTML), in the reader's direction. */
export function emailShell(locale: string | null | undefined, inner: string): string {
  const attrs = emailLangDirAttrs(locale)
  return `<!DOCTYPE html>
<html${attrs}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:24px 16px;background:#ffffff;">
<div${attrs} style="font-family:Arial,Helvetica,sans-serif;color:#334155;max-width:600px;line-height:1.6;font-size:15px;text-align:${emailStartSide(locale)};">
${emailLogo()}
${inner}
</div>
</body></html>`
}
