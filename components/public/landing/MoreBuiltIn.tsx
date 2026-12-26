// components/public/landing/MoreBuiltIn.tsx — landing-page-7 (9 December 2026, docs/landing-page-7-report.md)
// "AND THERE'S MORE BUILT IN" — directly after the "Built for food trucks" feature cards (What it does) and before Getting going: a heading
// ("more" in the orange), one line, eight small cards (an orange icon in a soft orange tile, a title, one line) and "Explore all features →"
// (the country's /features page — the header's Features link); no "Coming soon" line (Dominic, 9 Dec 2026). WHITE band, the cards a soft
// cream (Dominic, 9 Dec 2026: 7B with cream cards — cream What it does above, navy Getting going below, so the bands still alternate).
// Layout: ≥ 1024px a 4 × 2 grid; 760–1023px 2 columns; phones ONE row that scrolls sideways — compact cards (landing-page-8: ~250px, the
// icon at the start and the words beside it), snapping to each, no scrollbar, a soft white fade on the trailing edge — and under it the
// decorative position dots (MoreBuiltInDots, the one island) and the link, as landing-page-7 (Dominic, 9 Dec 2026: no "Swipe for more",
// the dots as before). The link sits top-right from 760px.
// Arrows (landing-page-8): a "→" in this section's English is drawn "←" on right-to-left pages, as the translated keys already do.
// 🔴 35.ap-1: a public-page SERVER component; every word is real text in the HTML; icons aria-hidden (lucide-react, the project's set).
// The cards are a list in reading order; on phones the scroller is a focusable region named by the heading, so the keyboard can scroll it.
// Logical properties throughout; RTL scrolls the other way by itself (the row follows `dir`).
import { CalendarCheck, Gift, Lock, Package, Printer, ShieldCheck, Star, Tag, TrendingUp, Users, type LucideIcon } from 'lucide-react'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/comparison'
import { AccentText } from './accent-text'
import { MORE_BUILT_IN_COPY, type MoreBuiltInCopy, type MoreIcon } from './more-built-in-copy'
import { MoreBuiltInDots } from './MoreBuiltInDots'
import s from './more-built-in.module.css'
import { CardArcs } from './decor-arcs'   // landing-page-13: the thin orange arcs behind the cards (760px and up)
import './landing-brand.css'

/** A trailing "→" points the reading direction: "←" on a right-to-left page (the translated keys write it that way already). */
export const arrowFor = (text: string, dir: 'ltr' | 'rtl') => (dir === 'rtl' ? text.replace(/→/g, '←') : text)

const ICONS: Record<MoreIcon, LucideIcon> = {
  package: Package, tag: Tag, lock: Lock, printer: Printer, users: Users, trendingUp: TrendingUp, calendarCheck: CalendarCheck, shieldCheck: ShieldCheck,
  gift: Gift, star: Star,   // website-features-1: Loyalty cards, Google reviews
}

export interface MoreBuiltInWords {
  /** The Staff logins card's title — comparison.features.staff.label ("Staff logins"), translated everywhere. */
  staffTitle: string
}

/** The live keys the section reuses, in `locale`. */
export function moreBuiltInWordsFor(locale: string): MoreBuiltInWords {
  return { staffTitle: translatorFor(locale, 'comparison')('features.staff.label') }
}

export function MoreBuiltIn({ locale = 'en-GB', dir = 'ltr', href, copy = MORE_BUILT_IN_COPY, words, id = 'more' }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  /** The country's /features page (the header's Features link). */
  href: string
  copy?: MoreBuiltInCopy
  words?: MoreBuiltInWords
  /** The section's id base (the heading's id is `${id}-heading`); unique per page. */
  id?: string
}) {
  const w = words ?? moreBuiltInWordsFor(locale)
  const headingId = `${id}-heading`, scrollerId = `${id}-cards`
  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={headingId} data-hg-section="more-built-in">
      <CardArcs where="more" />
      <div className={s.inner}>
        <div className={s.text}>
          {/* landing-page-10 (Dominic, 10 Dec 2026): the eyebrow, styled as the other sections' */}
          <p className={s.eyebrow}>{copy.eyebrow}</p>
          <h2 id={headingId} className={s.heading}><AccentText parts={copy.heading} accentClassName={s.accent} /></h2>
          <p className={s.line}>{copy.line}</p>
        </div>
        {/* the scroller is focusable (phones: arrow keys scroll it); a list, so screen readers count the eight cards in order */}
        {/* the rail holds the phones' trailing fade (a decorative ::after over the cards, pointer-events: none) */}
        <div className={s.rail}>
        <ul id={scrollerId} className={s.cards} tabIndex={0} aria-labelledby={headingId} data-more-cards="">
          {copy.cards.map((c, i) => {
            const Icon = ICONS[c.icon]
            return (
              <li key={i} className={i === 0 ? `${s.card} ${s.tinted}` : i === 7 ? `${s.card} ${s.tintedEnd}` : s.card}>{/* landing-page-11 (Dominic, 10 Dec 2026): the first card (Stock control) carries What it does' soft top-left tint; the last (Certificates & reminders) the same tint from the bottom-right */}
                <span className={s.tile}><Icon size={20} strokeWidth={2} aria-hidden="true" focusable="false" /></span>
                <h3 className={s.title}>{c.title ?? w.staffTitle}</h3>
                <p className={s.cardText}>{c.text}</p>
              </li>
            )
          })}
        </ul>
        </div>
        <MoreBuiltInDots count={copy.cards.length} scrollerId={scrollerId} className={s.dots} dotClassName={s.dot} activeClassName={s.dotOn} />
        <a className={s.link} href={href}>{arrowFor(copy.link, dir)}</a>
      </div>
    </section>
  )
}
