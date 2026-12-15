// components/public/landing/GettingGoing.tsx — landing-page-2 (9 December 2026, docs/landing-page-2-report.md)
// "GETTING GOING" — the live landing's "How it works" steps redrawn as the designer's navy band (getting-going-design.png): an orange
// eyebrow, the heading, a line, and three steps, each under a short orange rule with a large outlined orange number. Desktop: three
// columns. Phones (below 760px): stacked, the number beside the text. landing-page-13: matched to figma-getting-going.png — a thin grey
// rule across each column with a short orange segment at its start, a large number drawn as a thin orange outline (no fill), and the thin
// white arc at the bottom-left (decor-arcs.tsx).
// BACKGROUND WORK — shown only on /dev/landing-preview; the live landing keeps its own section.
//
// 🔴 35.ap-1: a public-page SERVER component with no script (it does not animate); every word is real text.
// WORDS: every string is the live section's own translated key (landing.steps.*) — nothing new. `locale` and `dir` go on the section;
// logical properties throughout.
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import s from './getting-going.module.css'
import { GettingGoingArcs } from './decor-arcs'
import './landing-brand.css'

export function GettingGoing({ locale = 'en-GB', dir = 'ltr', id = 'getting-going', words }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  id?: string
  /** The section's words (defaults to the live keys in `locale`; a dev page may pass pseudo-localised ones). */
  words?: GettingGoingWords
}) {
  const w = words ?? gettingGoingWordsFor(locale)
  const headingId = `${id}-heading`
  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={headingId} data-hg-section="getting-going">
      <GettingGoingArcs />
      <div className={s.inner}>
        <p className={s.eyebrow}>{w.eyebrow}</p>
        <h2 id={headingId} className={s.heading}>{w.title}</h2>
        <p className={s.lede}>{w.lede}</p>
        {/* role="list": WebKit drops a list's semantics when its markers are hidden (list-style: none) */}
        <ol className={s.steps} role="list">
          {w.steps.map((step, i) => (
            <li key={i} className={s.step}>
              {/* landing-page-13: the outlined number stays READABLE (no aria-hidden) — the step's own words don't say its number. Western
                  digits in every language, as before (Arabic included). */}
              <span className={s.number}>{i + 1}</span>
              <div className={s.stepText}>
                <h3 className={s.stepTitle}>{step.title}</h3>
                <p className={s.stepBody}>{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export interface GettingGoingWords {
  eyebrow: string
  title: string
  lede: string
  steps: readonly { title: string; body: string }[]
}

/** The live "How it works" section's own keys, in `locale`. */
export function gettingGoingWordsFor(locale: string): GettingGoingWords {
  const t = translatorFor(locale, 'landing')
  return {
    eyebrow: t('steps.eyebrow'), title: t('steps.title'), lede: t('steps.lede'),
    steps: [
      { title: t('steps.menuTitle'), body: t('steps.menuBody') },
      { title: t('steps.scheduleTitle'), body: t('steps.scheduleBody') },
      { title: t('steps.shareTitle'), body: t('steps.shareBody') },
    ],
  }
}
