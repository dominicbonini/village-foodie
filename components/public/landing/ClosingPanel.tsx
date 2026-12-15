// components/public/landing/ClosingPanel.tsx — landing-page-2 (9 December 2026, docs/landing-page-2-report.md)
// THE CLOSING PANEL — in place of the live "Want to see how easy setup is?" (closing-panel-design.png): the soft cream-to-peach panel, a
// large centred heading with its orange highlight ("Try it with your own menu"), one line, the big orange "Upload my menu →" button (the
// demo pop-up), the three trust items with small icons, and "Got a question? Send us a message" (the contact form — the backend the demo's
// "Questions?" posts to). Phones use the desktop colours; the trust items wrap.
// BACKGROUND WORK — shown only on /dev/landing-preview; the live landing keeps its own closing section.
// 🔴 35.ap-1: a public-page SERVER component; the button is the new pop-up's <LandingCta> island (landing-page-5; was <DemoCta>). Logical properties throughout.
import { LandingCta } from './LandingCta'
import { contactHref as contactHrefOf } from '@/lib/contact-topics'

/** landing-page-5: HatchGrab's contact form — the address the HatchGrab footer's "Contact" uses (General Enquiry). /contact shows
 *  HatchGrab's own page on a HatchGrab address (the site's host decides, app/contact); there is one form, not one per country. */
const CONTACT_HREF = contactHrefOf('general')
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import { AccentText } from './accent-text'
import { CLOSING_COPY, type ClosingCopy } from './closing-copy'
import s from './closing.module.css'
import './landing-brand.css'

const ICON = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
const IconCheck = () => <svg {...ICON}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
const IconCard = () => <svg {...ICON}><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3 10h18M7 15h4" /></svg>
const IconCalendar = () => <svg {...ICON}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>

export interface ClosingWords {
  cta: string
  trust: { free: string | null; noCard: string; cancel: string }
}

/** The live keys the panel reuses, in `locale`. */
export function closingWordsFor(locale: string, trialMonths: number | null): ClosingWords {
  const t = translatorFor(locale, 'landing')
  return { cta: t('hero.cta'), trust: { free: trialMonths !== null ? t('trust.freeMonth', { months: trialMonths }) : null, noCard: t('trust.noCard'), cancel: t('trust.cancel') } }
}

export function ClosingPanel({ locale = 'en-GB', dir = 'ltr', trialMonths = null, copy = CLOSING_COPY, words, contactHref = CONTACT_HREF, id = 'try' }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  /** The country's free months (the first trust item); null leaves it out, as the live page does. */
  trialMonths?: number | null
  copy?: ClosingCopy
  words?: ClosingWords
  /** The contact form (the demo's "Questions?" goes to the same backend). */
  contactHref?: string
  id?: string
}) {
  const w = words ?? closingWordsFor(locale, trialMonths)
  const items = [
    w.trust.free && { icon: <IconCheck />, text: w.trust.free },
    { icon: <IconCard />, text: w.trust.noCard },
    { icon: <IconCalendar />, text: w.trust.cancel },
  ].filter(Boolean) as { icon: React.ReactNode; text: string }[]
  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={`${id}-heading`} data-hg-section="closing">
      <div className={s.inner}>
        <h2 id={`${id}-heading`} className={s.heading}><AccentText parts={copy.heading} accentClassName={s.accent} /></h2>
        <p className={s.line}>{copy.line}</p>
        <LandingCta className={s.cta}>{w.cta}</LandingCta>
        <ul className={s.trust}>
          {items.map((it, i) => <li key={i} className={s.item}><span className={s.icon}>{it.icon}</span><span>{it.text}</span></li>)}
        </ul>
        <p className={s.question}>{copy.question} <a href={contactHref}>{copy.questionLink}</a></p>
      </div>
    </section>
  )
}
