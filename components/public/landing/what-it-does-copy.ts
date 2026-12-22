// components/public/landing/what-it-does-copy.ts — what-it-does-1 (8 December 2026, docs/what-it-does-1-report.md)
// THE "BUILT FOR FOOD TRUCKS, NOT RESTAURANTS" SECTION'S WORDS AND SAMPLE DATA, IN ENGLISH — one object, the approved mockup's wording
// (~/Downloads/what-it-does-mockup.html, Dominic, 7 Dec 2026) used as written.
//
// ⚠️ TEMPORARY HOME. When the section goes on the landing page these words move into the message files (a landing namespace, translated
// only for the locales enabled countries use), and the component reads them through the page's translator. Until then it is English only
// and lives on /dev/what-it-does, which production never serves. The truck, dates and places are sample data.
// The few words not visible in the mockup are screen-reader words (`sr`) and the drawings' labels; they need translating too.
//
// Pure data, no imports: safe for a public page (35.ap-1).

// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.does.* — plus the live tile words with the same wording in the same
// place (landing.does.eyebrow, slotsTitle/Body, capacityTitle/Body, devicesTitle/Body, postsTitle/Body, whatsappTitle, offlineTitle/Body;
// order.orderingPaused). The capacity line is ordered PARTS, so a language puts the two number boxes where its grammar wants them. Sample
// data stays: "Forno Lupo", the time pills (17:15…), the networks. English keeps its sample dates and times word for word; another
// language gets its own short date and hour range (Intl) and the page country's 12/24-hour clock (the reply through formatSlot, as the hero).
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/landing'
import '@/lib/i18n/catalog/order'
import { formatSlot, type TimeSettings } from '@/lib/time-utils'
import { landingNewT, accentPartsOf, ACCENT_TAG, isEnglishLocale, noHyphenBreak } from './landing-new-words'
import { allergenVocab, type AllergenSet } from '@/lib/allergens'

/** One piece of the capacity line: words, or one of the two rolling number boxes. */
export type CapacityPart = { text: string } | { count: true } | { minutes: true }

/** The section's words (the component's `copy` prop): this English object today; a language's own from the message files later. */
export interface WhatItDoesCopy {
  eyebrow: string
  /** The heading as parts; `accent` parts are drawn in the brand orange (./accent-text.tsx). */
  heading: readonly { text: string; accent?: boolean }[]
  subtitle: string
  times: { title: string; text: string; slots: readonly string[] }
  capacity: { title: string; text: string; count: number; minutes: number; line: readonly CapacityPart[] }
  devices: { title: string; text: string; labels: { laptop: string; tablet: string; phone: string; cardMachine: string } }
  social: {
    title: string; text: string
    post: { truck: string; when: string; rows: readonly { date: string; detail: string }[] }
    shareTo: string
    networks: readonly [string, string]
  }
  whatsapp: { title: string; question: string; reply: string; text: string }
  noSignal: { title: string; text: string; paused: string; iconLabel: string }
  sr: { selected: string; full: string }
}

const CAP_N = '\u0003', CAP_M = '\u0004'
/** "[4] pizzas every [10] minutes" as parts (the boxes are the message's {nBox} and {mBox}). */
export function capacityPartsOf(marked: string): CapacityPart[] {
  return marked.split(new RegExp(`(${CAP_N}|${CAP_M})`)).flatMap((piece): CapacityPart[] => {
    if (piece === CAP_N) return [{ count: true }]
    if (piece === CAP_M) return [{ minutes: true }]
    const text = piece.trim()
    return text ? [{ text }] : []
  })
}

// The three posts' sample days (Tue 8, Thu 10, Sat 12 December 2026) and hours, and their places
const POST_DAYS = [[8, '17:00', '21:00'], [10, '12:00', '15:00'], [12, '10:00', '14:00']] as const
const ENGLISH_POST_ROWS = [
  { date: 'Tue 8 Dec', detail: '5–9pm' }, { date: 'Thu 10 Dec', detail: '12–3pm' }, { date: 'Sat 12 Dec', detail: '10am–2pm' },
] as const

// website-content-v3 (22 December 2026, docs/website-content-v3-report.md) C4: the subtitle ends with the allergen sentence — the page
// country's own count (its allergen set, lib/allergens.ts: 14 in the UK, 9 in the US, 23 in Australia…). No set given (the dev preview) →
// no sentence. Chinese and Japanese join sentences without a space.
const joinSentences = (locale: string, a: string, b: string) => (/^(zh|ja)\b/.test(locale) ? `${a}${b}` : `${a} ${b}`)

export function whatItDoesCopyFor(locale: string, time?: TimeSettings | null, allergenSet?: AllergenSet | null): WhatItDoesCopy {
  const t = landingNewT(locale), live = translatorFor(locale, 'landing'), order = translatorFor(locale, 'order')
  const english = isEnglishLocale(locale)
  const count = 4, minutes = 10
  const places = [t('hero.place'), t('does.placeStation'), t('does.placeFarmers')]
  const day = (d: number) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(Date.UTC(2026, 11, d))
  // the post card is small: the hours as the language writes a short range of whole hours ("17–21 Uhr", "17 – 21", "17時～21時"), in the
  // page country's 12- or 24-hour clock — as compact as the English "5–9pm"
  const hours = (d: number, from: string, to: string) => new Intl.DateTimeFormat(locale, { hour: 'numeric', timeZone: 'UTC', ...(time?.timeFormat === '12h' ? { hour12: true } : { hourCycle: 'h23' as const }) })
    .formatRange(Date.UTC(2026, 11, d, parseInt(from, 10)), Date.UTC(2026, 11, d, parseInt(to, 10)))
  // landing-local-1: an English page in a month-first country (US) writes its dates month first ("Tue, Dec 8"), through Intl
  const rows = POST_DAYS.map(([d, from, to], i) => english
    ? { date: time?.dateOrder === 'mdy' ? day(d) : ENGLISH_POST_ROWS[i].date, detail: `${ENGLISH_POST_ROWS[i].detail} · ${places[i]}` }
    : { date: day(d), detail: `${hours(d, from, to)} · ${places[i]}` })
  return {
    eyebrow: live('does.eyebrow'),
    heading: accentPartsOf(t.markup('does.heading', ACCENT_TAG)),
    subtitle: allergenSet ? joinSentences(locale, t('does.subtitle'), t('does.allergens', { count: allergenVocab(allergenSet).length })) : t('does.subtitle'),
    times: {
      title: live('does.slotsTitle'),
      text: live('does.slotsBody'),
      /** Index 1 ends selected, index 2 ends full (struck out). landing-hero-3 (8 Dec 2026): the hero's times — 17:15 / 17:30 / 17:45 / 18:00. */
      // landing-local-1: in the page country's clock ("5:15 PM" where it is 12-hour), as the hero's — they were shown as written
      slots: ['17:15', '17:30', '17:45', '18:00'].map(x => (time ? formatSlot(x, time) : x)),
    },
    capacity: {
      title: live('does.capacityTitle'),
      text: live('does.capacityBody'),
      count, minutes,
      line: capacityPartsOf(t('does.capacityLine', { count, minutes, nBox: CAP_N, mBox: CAP_M })),
    },
    devices: {
      title: live('does.devicesTitle'),
      text: live('does.devicesBody'),
      labels: { laptop: t('does.laptop'), tablet: t('does.tablet'), phone: t('does.phone'), cardMachine: t('does.cardMachine') },
    },
    social: {
      title: live('does.postsTitle'),
      text: live('does.postsBody'),
      post: { truck: 'Forno Lupo', when: t('does.thisWeek'), rows },   // landing-hero-3: the hero's truck
      shareTo: t('does.shareTo'),
      /** Plain labelled buttons for now — the logos are a Figma-stage decision. */
      networks: ['Facebook', 'Instagram'],
    },
    whatsapp: {
      // the live title; a hyphen in it ("auto-replies") never ends a line (landing-page-8)
      title: noHyphenBreak(live('does.whatsappTitle')),
      question: t('does.question'),
      reply: english
        ? t('does.reply', { place: places[0], from: '5pm', to: '9pm' })
        : t('does.reply', { place: places[0], from: formatSlot('17:00', time), to: formatSlot('21:00', time) }),
      text: t('does.whatsappText'),
    },
    noSignal: {
      title: live('does.offlineTitle'),
      text: live('does.offlineBody'),
      paused: order('orderingPaused'),
      iconLabel: t('does.signalLost'),
    },
    /** Screen-reader words: the time pills' states (the pills are text, not buttons). */
    sr: { selected: t('does.selected'), full: t('does.full') },
  }
}

export const WHAT_IT_DOES_COPY: WhatItDoesCopy = whatItDoesCopyFor('en-GB')
