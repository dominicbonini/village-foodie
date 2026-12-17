// components/public/landing/FeatureStrip.tsx — landing-ordering-1 (9 December 2026, docs/landing-ordering-1-report.md)
// THE FOUR-ICON FEATURE STRIP, directly below the hero's devices in the designer's final design: an orange circle with a white icon, a
// heading and a short line — since landing-page-13 the designer's four, the same in every country: "Works on any device" (a screen and a phone, landing-page-14),
// "Automate your social media" (share), "WhatsApp auto-replies" (chat bubble) and "No signal? Keep serving" (wi-fi off). Desktop: one row of four. Phones (below 760px, the hero's breakpoint): a 2 × 2 grid, icon and heading only, on a white band.
// BACKGROUND WORK — shown only on /dev/landing-preview and /dev/hero-section; nothing on the live landing.
//
// 🔴 35.ap-1: a public-page SERVER component with no script at all (it does not animate); every word is real text in the HTML. The icons
// are aria-hidden SVG. `locale` and `dir` go on the section; logical properties throughout.
// 🔴 a11y-1 (17 December 2026, docs/a11y-1-report.md): the item headings are h2, NOT h3 — the strip sits straight after the hero's h1,
// and an h3 there skipped a level (Lighthouse `heading-order`, accessibility 96 → 95). Same class, same pixels (the module's two-class
// rules beat `.hg-landing h2`). Keep them h2 while the strip comes before the first section h2.
// WORDS: three headings are the live landing's translated tile titles (landing.does.devicesTitle / whatsappTitle / offlineTitle,
// featureStripCopyFor); the rest are landingNew.strip.* keys (feature-strip-copy.ts).
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import { featureStripOwnCopyFor, type FeatureStripCopy } from './feature-strip-copy'
import s from './feature-strip.module.css'
import './landing-brand.css'   // landing-page-2: the one orange and navy (`hg-brand` on the root)

/** The strip's words in `locale`: three headings are the live landing's translated tile titles, laid over the strip's own keys.
 *  landing-page-13 (Dominic, 10 Dec 2026): the designer's four, the SAME in every country — no payments variant any more. */
export function featureStripCopyFor(locale: string): FeatureStripCopy {
  const t = translatorFor(locale, 'landing')
  const own = featureStripOwnCopyFor(locale)
  const [devices, social, whatsapp, offline] = own.items
  // Dominic, 9 Dec 2026: the strip's "No signal? Keep serving" without its full stop (the key's own words, its last full stop dropped)
  const offlineHeading = t('does.offlineTitle').replace(/[.。．]\s*$/, '')
  return { ...own, items: [{ ...devices, heading: t('does.devicesTitle') }, social, { ...whatsapp, heading: t('does.whatsappTitle') }, { ...offline, heading: offlineHeading }] }
}

const ICON = { width: 30, height: 30, viewBox: '0 0 24 24', fill: 'none', stroke: '#FFFFFF', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

/** landing-page-14 (Dominic, 11 Dec 2026: the Figma's handset-with-arrow read as "phone signal"): a screen with a phone in front of it —
 *  "any device" (phone, tablet, laptop or card machine), drawn in the strip's own 2px white line style. */
function IconDevices() {
  return <svg {...ICON}><path d="M18 8V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h8" /><path d="M10 15v4M7 19h5" /><rect x="16" y="11" width="6" height="10" rx="1.5" /><path d="M19 18h.01" /></svg>
}
/** Share: three joined dots. */
function IconShare() {
  return <svg {...ICON}><circle cx="18" cy="5" r="2.6" /><circle cx="6" cy="12" r="2.6" /><circle cx="18" cy="19" r="2.6" /><path d="M8.3 13.3l7.4 4.4M15.7 6.3l-7.4 4.4" /></svg>
}
/** A WhatsApp-style chat bubble: a round bubble with a tail at the bottom left and a handset inside. */
function IconChat() {
  return <svg {...ICON}><path d="M3.5 20.5l1.3-4.1A8.6 8.6 0 1 1 8 19.4z" /><path d="M9.2 8.6c.2 2.5 3.3 5.6 5.8 5.9l1.1-1.2-1.7-1-1 .8c-1-.4-2.3-1.7-2.7-2.7l.8-1-1-1.7z" strokeWidth="1.6" /></svg>
}
/** Wi-fi with a slash. */
function IconNoSignal() {
  return <svg {...ICON}><path d="M3 3l18 18" /><path d="M8.5 16.4a5 5 0 0 1 7 0M5.2 13a10 10 0 0 1 5-2.7M14.9 10.4A10 10 0 0 1 18.8 13M2 9.5a15 15 0 0 1 4.2-2.6M10.7 5.1A15 15 0 0 1 22 9.5" /><path d="M12 20h.01" /></svg>
}
const ICONS = [IconDevices, IconShare, IconChat, IconNoSignal] as const
const ICON_NAMES = ['devices', 'share', 'chat', 'wifi-off'] as const

export function FeatureStrip({ locale = 'en-GB', dir = 'ltr', copy, id = 'feature-strip' }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  /** Defaults to featureStripCopyFor(locale). */
  copy?: FeatureStripCopy
  id?: string
}) {
  const c = copy ?? featureStripCopyFor(locale)
  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-label={c.label} data-hg-section="feature-strip">
      {/* landing-page-14 (Dominic, 11 Dec 2026: "on mobile … can they all be on one row?"): the four items in TWO PAIRS, so on phones the
          pairs sit side by side (one row of four) when every word fits a quarter, and wrap into the 2 × 2 only where a language has a word
          too long for it (German, Kazakh, Greek … — the CSS decides from the words, no per-language list). Still ONE list of four for
          screen readers: role="list" / "listitem", the pairs are plain divs. Desktop: the pairs are `display: contents` (four columns). */}
      <div className={s.list} role="list">
        {[0, 2].map(start => (
          <div key={start} className={s.pair}>
            {c.items.slice(start, start + 2).map((it, k) => {
              const i = start + k, Icon = ICONS[i]
              return (
                <div key={i} className={s.item} role="listitem" data-strip-icon={ICON_NAMES[i]}>
                  <span className={s.circle}><Icon /></span>
                  {/* landing-page-14: the inner span wraps the heading onto two balanced lines (feature-strip.module.css) */}
                  <h2 className={s.heading}><span className={s.headingText}>{it.heading}</span></h2>
                  <p className={s.line}>{it.line}</p>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}
