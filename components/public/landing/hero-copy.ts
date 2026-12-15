// components/public/landing/hero-copy.ts — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md); landing-hero-2; landing-hero-3
// (the v3 mockups — the real dashboard's top bar, count boxes and statuses, "Order from Forno Lupo", single collection times:
// docs/landing-hero-3-report.md).
// THE ANIMATED HERO'S NEW WORDS AND SAMPLE DATA — one typed object, English. Words that already exist in the product come from its own
// message keys instead (HeroOrderDemo.tsx heroWordsFor): the H1, the button, the 60-second note and the trust strip (landing.*), the
// dashboard's tabs and count boxes (dashboard.tabs.* / dashboard.orders.stat*), the order statuses (orderCard.status), "Order from
// {truck}", "Place order", "Collection time" (order.*) and "● Live" (dashboard.eventBar.status). TIMES here are 24-hour strings
// ("17:30"), formatted for the page's country by the real formatSlot (lib/time-utils.ts) — "5:30 PM" in a 12-hour country.
// ⚠️ TEMPORARY HOME, as the other new sections' copy: when the hero goes on the landing these move into the message files. Names and
// prices are sample data inside a drawing. Pure data, no imports: safe for a public page.
// landing-i18n-1 (9 Dec 2026): the words are keys now — landingNew.hero.* (heroCopyFor). The SAMPLE DATA stays as written in every
// language: the customers' names, the prices, the times (formatted by formatSlot), the clock, "Forno Lupo". The order lines ("2 × …")
// use the translated dish names, so the tablet and the phone name the same dishes.
import { landingNewT } from './landing-new-words'
// landing-local-1 (14 Dec 2026): the SAMPLE DATA is the page country's now — prices in its currency and price level, its customers'
// names (./sample-data.ts, the one source the chalkboard reads too); the times were already its clock (formatSlot). Totals are computed.
import { landingSampleFor, type LandingSample, type SampleDish } from './sample-data'

export interface HeroMenuItem {
  /** Name on the menu row. */
  name: string
  /** The grey line under it. */
  desc: string
  /** As shown, currency and all. */
  price: string
  /** The 160×160 thumbnail in /public/landing/hero/ (without extension). */
  image: 'thumb-garlic-bread' | 'thumb-pepperoni' | 'thumb-veggie' | 'thumb-special' | 'thumb-four-cheese' | 'thumb-margherita'
}

/** The real order statuses shown (orderCard.status: pending → "New", confirmed, cooking, ready). */
export type HeroOrderStatus = 'new' | 'confirmed' | 'cooking' | 'ready'

export interface HeroOrderRow {
  /** 24-hour; shown through formatSlot. */
  time: string
  name: string
  items: string
  /** The order's total, as shown. */
  price: string
  status: HeroOrderStatus
}

export interface HeroCopy {
  /** The three pills above the H1. */
  pills: readonly [string, string, string]
  subtitle: string
  /** The whole device drawing's accessible name (it is one role="img"; everything inside is aria-hidden). */
  devicesLabel: string
  tablet: {
    /** The "Orders (n)" tab's count (landing-hero-4: in the key's own brackets; it counts up by one when the order lands). */
    ordersTab: number
    /** The real three count boxes (New / Confirmed / Done); `new` counts up by one when the order lands. */
    counts: { new: number; confirmed: number; done: number }
    /** One list, sorted by time. */
    rows: readonly HeroOrderRow[]
    /** The order that arrives — slots in after the second row, status New. */
    newRow: HeroOrderRow
  }
  phone: {
    clock: string
    network: string
    /** "Order from {truck}" (order.orderFrom). */
    truck: string
    /** The event line: "Today · 17:00 – 21:00 · ● Live · Market Square" — the hours through formatSlot, "● Live" from its key. */
    today: string
    hours: { from: string; to: string }
    place: string
    sections: readonly { title: string; items: readonly HeroMenuItem[] }[]
    dish: {
      name: string
      desc: string
      price: string
      /** Accessible text of the photo (the drawing is aria-hidden as a whole). */
      photoAlt: string
      /** Three single collection times (24-hour, through formatSlot); the first is selected at the start, the second at the end; the
       *  third is shown FULL (greyed, struck through — landing-capture-1). */
      slots: readonly [string, string, string]
      /** After "Place order · £8.50" (order.placeOrder + the price) is pressed. */
      placed: string
    }
  }
  /** The little ticket that flies from the phone to the tablet: "<the new order's time> · <its items>". */
  ticketItems: string
}

type DishKey = 'garlicBread' | 'pepperoni' | 'veggie' | 'special' | 'fourCheese' | 'margherita'

/** `sample` — the page country's sample data (landingSampleFor); the UK's when absent (the dev pages' English drawing). */
export function heroCopyFor(locale: string, sample: LandingSample = landingSampleFor('GB', 'en-GB')): HeroCopy {
  const t = landingNewT(locale)
  const name = (k: DishKey) => t(`hero.dish.${k}`)
  const item = (k: DishKey): HeroMenuItem['image'] => `thumb-${k === 'garlicBread' ? 'garlic-bread' : k === 'fourCheese' ? 'four-cheese' : k}` as HeroMenuItem['image']
  const p = (k: DishKey & SampleDish, n = 1) => sample.fmt(n * sample.price[k])   // a line's total: quantity × the unit price
  const menu = (k: DishKey): HeroMenuItem => ({ name: name(k), desc: t(`hero.desc.${k}`), price: p(k), image: item(k) })
  const line = (n: number, k: DishKey) => `${n} × ${name(k)}`
  const [n1, n2, n3, n4, n5, n6] = sample.names
  return {
    pills: [t('hero.pillOrdering'), t('hero.pillSlots'), t('hero.pillKitchen')],
    subtitle: t('hero.subtitle'),
    devicesLabel: t('hero.devicesLabel'),
    tablet: {
      ordersTab: 5,
      counts: { new: 0, confirmed: 5, done: 8 },
      rows: [
        { time: '17:15', name: n1, items: line(2, 'margherita'), price: p('margherita', 2), status: 'ready' },
        { time: '17:30', name: n2, items: line(1, 'pepperoni'), price: p('pepperoni'), status: 'cooking' },
        { time: '17:45', name: n3, items: line(1, 'veggie'), price: p('veggie'), status: 'confirmed' },
        { time: '18:00', name: n4, items: line(2, 'margherita'), price: p('margherita', 2), status: 'confirmed' },
        { time: '18:15', name: n5, items: line(1, 'special'), price: p('special'), status: 'confirmed' },
      ],
      newRow: { time: '17:30', name: n6, items: line(1, 'margherita'), price: p('margherita'), status: 'new' },
    },
    phone: {
      clock: '9:41',
      network: '5G',
      truck: 'Forno Lupo',
      today: t('hero.today'),
      hours: { from: '17:00', to: '21:00' },
      place: t('hero.place'),
      sections: [
        { title: t('hero.sides'), items: [menu('garlicBread')] },
        {
          title: t('hero.pizzas'),
          items: [menu('pepperoni'), menu('veggie'), menu('special'), menu('fourCheese'), menu('margherita')],
        },
      ],
      dish: {
        name: name('margherita'),
        desc: t('hero.desc.margherita'),
        price: p('margherita'),
        photoAlt: t('hero.photoAlt'),
        slots: ['17:15', '17:30', '17:45'],
        placed: t('hero.placed'),
      },
    },
    ticketItems: line(1, 'margherita'),
  }
}

export const HERO_COPY: HeroCopy = heroCopyFor('en-GB')
