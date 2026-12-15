// components/public/landing/TestimonialNew.tsx — landing-page-3 (9 December 2026, docs/landing-page-3-report.md)
// THE NEW TESTIMONIAL — Pizzeria Gusto, on a white band between the cream sections. Everything centred, the logo (directly on the white,
// no card) above the text on every width (Dominic, 9 Dec 2026, in place of the brief's logo-beside-the-text desktop layout). The text: an orange pill "MOBILE PIZZERIA OF
// THE YEAR" with "Regional winner" beside it, the quote (large, semi-bold, navy), then the owners (bold) and the business (navy, regular — landing-page-10; it was grey). No stat
// box, no brown. GB only, as the live testimonial (LandingContext.showTestimonial).
// BACKGROUND WORK — shown only on /dev/landing-preview; the live landing keeps its own testimonial.
// 🔴 35.ap-1: a public-page SERVER component with no script. The logo is next/image, lazy, at a fixed size (the live landing's 76.8 × 56,
// up to 15% bigger: 88 × 64) — nothing moves when it arrives. WORDS: the live testimonial's own keys (landing.testimonial.*), exactly.
import Image from 'next/image'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import { landingNewT } from './landing-new-words'
import s from './testimonial.module.css'
import './landing-brand.css'

export interface TestimonialWords { quote: string; award: string; awardScope: string; business: string; byline: string }

/** The live testimonial's keys, in `locale`. landing-page-10 (Dominic, 10 Dec 2026): the quote is wrapped in the language's own quotation
 *  marks by a NEW key, landingNew.testimonial.quoted ("“{quote}”" in English, „…“ in German, « … » in French, ”…“ in Arabic, 「…」 in
 *  Japanese — CLDR's primary marks per language), so the live quote's words are unchanged. */
export function testimonialWordsFor(locale: string): TestimonialWords {
  const t = translatorFor(locale, 'landing')
  return { quote: landingNewT(locale)('testimonial.quoted', { quote: t('testimonial.quote') }), award: t('testimonial.award'), awardScope: t('testimonial.awardScope'), business: t('testimonial.business'), byline: t('testimonial.byline') }
}

export function TestimonialNew({ locale = 'en-GB', dir = 'ltr', words, id = 'testimonial' }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  words?: TestimonialWords
  id?: string
}) {
  const w = words ?? testimonialWordsFor(locale)
  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-label={w.business} data-hg-section="testimonial">
      <figure className={s.inner}>
        <Image className={s.logo} src="/gusto-logo.png" alt="Pizzeria Gusto" width={320} height={233} sizes="88px" loading="lazy" />
        <div className={s.text}>
          <p className={s.award}><span className={s.pill}>{w.award}</span><span className={s.scope}>{w.awardScope}</span></p>
          <blockquote className={s.quote}>{w.quote}</blockquote>
          <figcaption className={s.by}><span className={s.byline}>{w.byline}</span><span className={s.business}>{w.business}</span></figcaption>
        </div>
      </figure>
    </section>
  )
}
