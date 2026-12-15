// components/public/landing/OrderingSection.tsx — landing-ordering-1 (9 December 2026, docs/landing-ordering-1-report.md)
// THE ORDERING SECTION — below the feature strip in the designer's final design: an eyebrow, the H2 with orange words and a paragraph; a photo
// of a food truck. (Dominic, 9 Dec 2026: its words SWAPPED with the "What it does" heading — it now reads "Built for food trucks, not
// restaurants." with the "Most ordering systems…" paragraph; the capitals sub-line and the link are gone.) Desktop: text at the
// start, the photo at the end (rounded, 4 : 3.3). Phones (below 760px): the text, then the photo full width.
// BACKGROUND WORK — shown only on /dev/landing-preview and /dev/hero-section; nothing on the live landing.
//
// 🔴 35.ap-1: a public-page SERVER component with no script (it does not animate); every word is real text. The photo is next/image,
// lazy (below the fold), with its width and height, in a box whose aspect ratio reserves its space — nothing moves when it arrives.
// `locale` and `dir` go on the section; logical properties throughout, so RTL puts the photo at the start (left).
// WORDS: ORDERING_COPY (English); the heading's orange words are `accent` parts (./accent-text.tsx).
import Image from 'next/image'
import { ORDERING_COPY, type OrderingCopy } from './ordering-copy'
import { ORDERING_PHOTO, type OrderingPhoto } from './ordering-photo'
import { AccentText } from './accent-text'
import s from './ordering.module.css'
import './landing-brand.css'   // landing-page-2: the one orange and navy (`hg-brand` on the root)

export function OrderingSection({ locale = 'en-GB', dir = 'ltr', copy = ORDERING_COPY, photo = ORDERING_PHOTO, id = 'ordering' }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  copy?: OrderingCopy
  /** The photo (null: its space is reserved, empty). */
  photo?: OrderingPhoto | null
  id?: string
}) {
  const headingId = `${id}-heading`
  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={headingId} data-hg-section="ordering">
      <div className={s.inner}>
        <div className={s.text}>
          {/* landing-page-8 removed "ORDER AHEAD, COLLECT WITH EASE"; landing-page-11 (Dominic, 10 Dec 2026): the eyebrow "MADE FOR LIFE ON THE ROAD" */}
          <p className={s.eyebrow}>{copy.eyebrow}</p>
          <h2 id={headingId} className={s.heading}><AccentText parts={copy.heading} accentClassName={s.accent} /></h2>
          <p className={s.paragraph}>{copy.paragraph}</p>
        </div>
        <div className={s.photoBox} data-photo={photo ? 'set' : 'pending'}>
          {photo && (
            <Image src={photo.src} alt={copy.photoAlt} width={photo.width} height={photo.height} className={s.photo} loading="lazy"
              sizes="(max-width: 759.98px) calc(100vw - 40px), (max-width: 1199.98px) 46vw, 560px" />
          )}
        </div>
      </div>
    </section>
  )
}
