// components/public/landing/chalkboard-copy.ts — chalkboard-section-1 (7 December 2026, docs/chalkboard-section-1-report.md);
// landing-capture-1 (9 December 2026, docs/landing-capture-1-report.md): the phone-camera version — eight dishes, the phone's words, the
// one-line drop zone.
// THE "SEE YOUR MENU LIVE" SECTION'S WORDS AND SAMPLE DISHES, IN ENGLISH — one object, approved wording, used as written.
//
// ⚠️ TEMPORARY HOME. When the section goes on the landing page, these words move into the message files (a landing namespace, in
// every language a switched-on country uses — the "translate only what's used" rule) and the component reads them through the
// page's translator. Until then the section is English-only and lives on /dev/chalkboard-section, which production never serves.
// The dish names are sample data, not wording to translate word for word; the prices are MAJOR units in the page's currency and
// are formatted by lib/money-format.ts (never a hard-coded currency sign).
//
// Pure data, no imports: safe for a public page (35.ap-1).

// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.chalkboard.* and landingNew.choosePhoto — plus the live keys with the
// same words in the same place: order.placeOrder ("Place order"), order.add ("Add"), demoUpload.steps.reading ("Reading your menu…").
// The dish names are translated too (the board and the phone's menu say the same); the prices stay sample numbers.
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/order'
import '@/lib/i18n/catalog/demoUpload'
import { landingNewT } from './landing-new-words'
// landing-local-1 (14 Dec 2026): the prices are the page country's (./sample-data.ts — its price level, in its currency, whole units on
// the board), the one source the hero reads too.
import { landingSampleFor, type LandingSample } from './sample-data'

export interface ChalkboardDish {
  /** As chalked on the board (and in the phone's viewfinder). */
  board: string
  /** As it reads on the phone's menu page. */
  card: string
  /** Major units (12 = £12 in GB). */
  price: number
  /** landing-local-1: as chalked (whole units) and as the phone's menu writes it — formatted once, by ./sample-data.ts. */
  boardPrice?: string
  cardPrice?: string
}

/** The section's words (the component's `copy` prop): this English object today; a language's own from the message files later. */
export interface ChalkboardCopy {
  eyebrow: string
  heading: string
  subtitle: string
  /** The desktop drop bar's words, before its button (landing-page-5: "or click to browse" gave way to the Choose Photo pill). */
  drop: { lead: string }
  /** The phones' button, and the desktop drop bar's pill (both open the upload pop-up). */
  uploadButton: string
  /** The chalkboard's title, chalked (also the small section label on the phone's menu page). */
  boardTitle: string
  /** The phone's menu page heading. */
  cardTitle: string
  orderButton: string
  /** The camera's mode label under the viewfinder. */
  photoLabel: string
  /** The pill shown while the photo is read. */
  reading: string
  /** Each row's button on the phone's menu page. */
  add: string
  /** The board-and-phone drawing's accessible name (it is one role="img"; the phone inside is aria-hidden; the board's dishes are real text). */
  cameraLabel: string
  dishes: readonly ChalkboardDish[]
}

const DISHES = ['burger', 'fries', 'tacos', 'cornDog', 'wrap', 'onionRings', 'churros', 'milkshake'] as const

/** `sample` — the page country's sample data (landingSampleFor); the UK's when absent. */
export function chalkboardCopyFor(locale: string, sample: LandingSample = landingSampleFor('GB', 'en-GB')): ChalkboardCopy {
  const t = landingNewT(locale), order = translatorFor(locale, 'order'), demo = translatorFor(locale, 'demoUpload')
  return {
    eyebrow: t('chalkboard.eyebrow'),
    heading: t('chalkboard.heading'),
    subtitle: t('chalkboard.subtitle'),
    /** Desktop only: phones can't drag a file. landing-capture-1: one line, no mention of chalkboards. */
    drop: { lead: t('chalkboard.dropLead') },
    uploadButton: t('choosePhoto'),
    boardTitle: t('chalkboard.boardTitle'),
    cardTitle: t('chalkboard.cardTitle'),
    orderButton: order('placeOrder'),
    photoLabel: t('chalkboard.photoLabel'),
    reading: demo('steps.reading'),
    add: order('add'),
    cameraLabel: t('chalkboard.cameraLabel'),
    dishes: DISHES.map(k => {
      const name = t(`chalkboard.dish.${k}`)
      return { board: name, card: name, price: sample.price[k], boardPrice: sample.board(sample.price[k]), cardPrice: sample.fmt(sample.price[k]) }
    }),
  }
}

export const CHALKBOARD_COPY: ChalkboardCopy = chalkboardCopyFor('en-GB')
