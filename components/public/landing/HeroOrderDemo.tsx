// components/public/landing/HeroOrderDemo.tsx — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md); landing-hero-2 (the v2
// mockup's tablet; the play rule — docs/landing-hero-2-report.md); landing-hero-3 (the v3 mockups: the real dashboard's top bar, count
// boxes, statuses and words; "Order from Forno Lupo"; single collection times through formatSlot; a second, compact drawing below the
// desktop breakpoint; the phone text block's clock note and trust card — docs/landing-hero-3-report.md); landing-hero-4 (the v4 mockups:
// the boxes and the list run the tablet screen's full width, behind the phone; the narrow drawing 520 × 440 — docs/landing-hero-4-report.md)
// THE ANIMATED HERO: a customer orders a Margherita on a phone and it lands on the kitchen tablet (hero-mockup-v3-desktop / -mobile.html).
// BACKGROUND WORK — shown only on /dev/hero-section and in /dev/landing-preview's "New header + hero" choice; the live hero is untouched.
//
// 🔴 35.ap-1: A PUBLIC-PAGE COMPONENT, AND THE LANDING SECTIONS' LOAD RULES (manual, "new landing sections load in two steps"):
//   • a SERVER component: the text block and both device screens are real markup, server-rendered in the START frame (the menu list
//     showing). The H1 is the largest thing in the first screen (the LCP element); no new fonts; nothing moves when the script arrives.
//   • HeroIsland — the only always-loaded script — after the window's load event and an idle moment import()s hero-animator.ts and
//     registers the hero as the FIRST unit of the page's play coordinator (section-motion.ts playInTurn, priority): it plays once the
//     whole device group has been fully in view for 400ms (landing-hero-2), anything else in view waits for it, and a hero scrolled off
//     screen blocks nothing.
//   • reduced motion, Save-Data, 2G: no animation — the island shows the END frame (data-phase="end"). Without JavaScript the start
//     frame stays.
// The animation is CSS keyed on the section's data-phase (hero.module.css): transform / opacity / clip-path only.
//
// THE DEVICES are ONE drawing in the DOM with TWO layouts (hero.module.css): at and above 760px a design size of 952 × 480 (the tablet
// 810 × 407, the phone overlapping its end), below it 520 × 440 (a 520 × 364 tablet, the phone at x 245 with a strip of the tablet showing
// beyond it; 32px rows). In both, the tablet's boxes and list run the screen's full width, behind the phone (landing-hero-4). Every size inside is `calc(<design px> * var(--u))`, --u being the container's width / the design width.
// The drawing is ONE role="img" (its name from the copy); everything inside it is aria-hidden; the tap circles are decorative.
// WORDS: the H1, the button, the 60-second note and the trust items are the live landing's keys (landing.hero.*, landing.trust.*); the
// tablet's tabs, count boxes and statuses, the phone's "Order from …", "● Live", "Collection time" and "Place order" are the product's
// own keys (dashboard.*, orderCard.status, order.*) — heroWordsFor() reads them all as plain strings, so a page may pass its own
// (pseudo-localised). Sample names, dishes and prices are HERO_COPY (hero-copy.ts). TIMES go through the real formatSlot with the
// page country's settings (heroTimeOf): "17:30" in a 24-hour country, "5:30 PM" in the US.
// RTL: logical properties throughout, and --dir (1, or -1) mirrors every horizontal move — the phone sits on the other side, the dish
// screen slides in from the other side, the ticket flies the other way.
import type { CSSProperties } from 'react'
import Image from 'next/image'
import { LandingCta } from './LandingCta'
import { translatorFor } from '@/lib/i18n/translator'
import { formatSlot, LEGACY_UK_TIME_SETTINGS, type TimeSettings } from '@/lib/time-utils'
import type { CountrySettings } from '@/lib/country-settings-types'
import '@/lib/i18n/catalog/landing'
import '@/lib/i18n/catalog/dashboard'
import '@/lib/i18n/catalog/orderCard'
import '@/lib/i18n/catalog/order'
import { HERO_COPY, type HeroCopy, type HeroOrderRow, type HeroOrderStatus } from './hero-copy'
import { HeroIsland } from './HeroIsland'
import s from './hero.module.css'
import './landing-brand.css'   // landing-page-2: the one orange and navy (`hg-brand` on the root)
import { HatchGrabWordmark } from '@/components/brand/HatchGrabWordmark'

const vars = (o: Record<string, string | number>) => o as CSSProperties

export interface HeroWords {
  /** The H1 around its orange accent: landing.hero.title "The ordering system built for <lean>food trucks.</lean>". */
  titleBefore: string
  titleAccent: string
  titleAfter: string
  cta: string
  /** landing.hero.ctaNote's <lead> and <small>. */
  noteLead: string
  noteSmall: string
  /** landing.trust.* — `free` is null when the country offers no free months. */
  trust: { free: string | null; noCard: string; cancel: string }
  /** The dashboard's top-bar tabs (dashboard.tabs.*). "Orders ({count})" is split around its count (landing-hero-4, the v4 mockups:
   *  "Orders (5)" → "Orders (6)"), so the drawing can crossfade the number between the language's own brackets. */
  tabs: { ordersBefore: string; ordersAfter: string; add: string; stock: string; settings: string }
  /** The orders screen's count boxes (dashboard.orders.statNew / statConfirmed / statDone). */
  stats: { new: string; confirmed: string; done: string }
  /** The order statuses (orderCard.status: pending → "New"). */
  status: Record<HeroOrderStatus, string>
  /** "● Live" (dashboard.eventBar.status, tone live). */
  live: string
  /** order.orderFrom "Order from {truck}", split around the truck's name. */
  orderFromBefore: string
  orderFromAfter: string
  /** order.collectionTimeTitle, order.placeOrder. */
  collectionTime: string
  placeOrder: string
}

/** The hero's product words in `locale`, as plain strings (the live landing's and the product's own keys). */
export function heroWordsFor(locale: string, trialMonths: number | null): HeroWords {
  const t = translatorFor(locale, 'landing')
  const d = translatorFor(locale, 'dashboard')
  const oc = translatorFor(locale, 'orderCard')
  const o = translatorFor(locale, 'order')
  // the messages are precompiled (no t.raw): t.markup renders the tags as markers, which are split here
  const title = t.markup('hero.title', { lean: c => `\u0001${c}\u0002` })
  const tm = /^([\s\S]*?)\u0001([\s\S]*?)\u0002([\s\S]*)$/.exec(title)
  const note = t.markup('hero.ctaNote', { lead: c => `\u0001${c}\u0002`, small: c => `\u0003${c}\u0004` })
  const nm = /\u0001([\s\S]*?)\u0002[\s\S]*?\u0003([\s\S]*?)\u0004/.exec(note)
  const from = o('orderFrom', { truck: '\u0001' }).split('\u0001')
  // the tab's counted form (n = the drawing's 5; every language's plural forms carry {count} in its own brackets, e.g. ja 注文（5）)
  const orders = d('tabs.orders', { n: 5, count: '\u0001' })
  const oi = orders.indexOf('\u0001')
  return {
    titleBefore: tm ? tm[1] : title, titleAccent: tm ? tm[2] : '', titleAfter: tm ? tm[3] : '',
    cta: t('hero.cta'),
    noteLead: nm ? nm[1] : note.replace(/[\u0001-\u0004]/g, ''), noteSmall: nm ? nm[2] : '',
    trust: { free: trialMonths !== null ? t('trust.freeMonth', { months: trialMonths }) : null, noCard: t('trust.noCard'), cancel: t('trust.cancel') },
    tabs: {
      ordersBefore: oi >= 0 ? orders.slice(0, oi) : `${orders} `, ordersAfter: oi >= 0 ? orders.slice(oi + 1) : '',
      add: d('tabs.add'), stock: d('tabs.stock'), settings: d('tabs.settings'),
    },
    stats: { new: d('orders.statNew'), confirmed: d('orders.statConfirmed'), done: d('orders.statDone') },
    status: {
      new: oc('status', { status: 'pending' }), confirmed: oc('status', { status: 'confirmed' }),
      cooking: oc('status', { status: 'cooking' }), ready: oc('status', { status: 'ready' }),
    },
    live: d('eventBar.status', { tone: 'live' }),
    orderFromBefore: from[0] ?? '', orderFromAfter: from.slice(1).join(''),
    collectionTime: o('collectionTimeTitle'),
    placeOrder: o('placeOrder'),
  }
}

/** The page country's time settings for the drawing's times — the same fields as lib/truck-time.ts countryTimeSettings, from the
 *  country row the page has already read (no second read). */
export function heroTimeOf(c: Pick<CountrySettings, 'defaultTimezone' | 'locale' | 'timeFormat' | 'dateOrder' | 'weekStart'>): TimeSettings {
  return {
    timeZone: c.defaultTimezone, locale: c.locale,
    timeFormat: c.timeFormat === '12h' ? '12h' : '24h', dateOrder: c.dateOrder === 'mdy' ? 'mdy' : 'dmy', weekStart: c.weekStart === 'sunday' ? 'sunday' : 'monday',
  }
}

/** The trust strip's first item, its first clause bold (as the mockup: "First 3 months completely free," + "everything unlocked"). */
function FreeMonths({ text }: { text: string }) {
  const i = text.indexOf(',')
  return i > 0 ? <><b className={s.trustBold}>{text.slice(0, i + 1)}</b>{text.slice(i + 1)}</> : <b className={s.trustBold}>{text}</b>
}

/** The phone menu's rows at their design y positions: a section label, then rows 60px apart (the mockup: Sides label 6, its row 22;
 *  Pizzas label 88, rows 104 … 344). */
function menuLayout(copy: HeroCopy) {
  return copy.phone.sections.reduce<{ y: number; out: { title: string; label: number; items: (HeroCopy['phone']['sections'][number]['items'][number] & { top: number })[] }[] }>((acc, sec) => {
    const label = acc.y, first = label + 16
    const items = sec.items.map((it, i) => ({ ...it, top: first + i * 60 }))
    return { y: first + items.length * 60 + 6, out: [...acc.out, { title: sec.title, label, items }] }
  }, { y: 6, out: [] }).out
}

const STATUS_CLASS = { ready: s.stReady, cooking: s.stCooking, confirmed: s.stConfirmed, new: s.stNew } as const

function OrderRow({ row, index, words, time, extra }: { row: HeroOrderRow; index: number; words: HeroWords; time: TimeSettings; extra?: string }) {
  return (
    <div className={[s.row, extra].filter(Boolean).join(' ')} style={vars({ '--row': index })}>
      <span className={s.rowTime}>{formatSlot(row.time, time)}</span>
      <span className={s.rowName}>{row.name}</span>
      <span className={s.rowItems}>{row.items}</span>
      <span className={s.rowPrice}>{row.price}</span>
      <span className={s.rowStatus}><span className={`${s.status} ${STATUS_CLASS[row.status]}`}>{words.status[row.status]}</span></span>
    </div>
  )
}

/** A number that changes when the order lands: both values in one grid cell, crossfaded (hero.module.css .count). */
function Count({ from }: { from: number }) {
  return <span className={s.count}><span className={s.countFrom}>{from}</span><span className={s.countTo}>{from + 1}</span></span>
}

function Wordmark({ className }: { className: string }) {
  return <HatchGrabWordmark alt="" width={74} height={16} className={className} />   // brand-logo-2: the one wordmark component (lib/brand.ts)
}

export function HeroOrderDemo({ locale = 'en-GB', dir = 'ltr', copy = HERO_COPY, words, trialMonths = null, time = LEGACY_UK_TIME_SETTINGS, id = 'hero' }: {
  locale?: string
  dir?: 'ltr' | 'rtl'
  copy?: HeroCopy
  /** Defaults to heroWordsFor(locale, trialMonths). */
  words?: HeroWords
  /** The country's free months (offerTrialMonths) — the trust strip's first item; null hides it. */
  trialMonths?: number | null
  /** The page country's time settings (heroTimeOf) — every time in the drawing goes through formatSlot with them. */
  time?: TimeSettings
  id?: string
}) {
  const w = words ?? heroWordsFor(locale, trialMonths)
  const headingId = `${id}-heading`
  const tab = copy.tablet, ph = copy.phone, dish = ph.dish
  const menu = menuLayout(copy)
  const last = menu[menu.length - 1].items[menu[menu.length - 1].items.length - 1]   // the Margherita row — the one tapped
  const fmt = (t: string) => formatSlot(t, time)

  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={headingId} data-hero="" data-hg-section="hero">
      <div className={s.inner}>
        <ul className={s.pills}>{copy.pills.map(p => <li key={p} className={s.pill}>{p}</li>)}</ul>
        <h1 id={headingId} className={s.title}>{w.titleBefore}<span className={s.accent}>{w.titleAccent}</span>{w.titleAfter}</h1>
        <p className={s.subtitle}>{copy.subtitle}</p>
        <div className={s.ctaRow}>
          {/* ⚠️ CONTRAST: white on #F26B1D is 3.05:1 at 18px bold — below the 19px-bold rule; built as the mockup, deferred to the Figma. */}
          <LandingCta className={s.cta}>{w.cta}</LandingCta>
          {/* the 60-second note: beside the button on desktop (two lines), under it on phones with a clock icon (one paragraph) */}
          <p className={s.note}>
            <span className={s.noteIcon} aria-hidden="true" />
            <span className={s.noteText}><span className={s.noteLead}>{w.noteLead}</span>{' '}<span className={s.noteSmall}>{w.noteSmall}</span></span>
          </p>
        </div>
        {/* the trust items: a dashed strip on desktop, a white card on phones ("🎁 First 3 months…" over the two ticks) */}
        <ul className={s.trust}>
          {w.trust.free && <li className={s.trustFree}><span className={s.gift} aria-hidden="true">🎁 </span><FreeMonths text={w.trust.free} /></li>}
          <li><span className={s.tick} aria-hidden="true">✓ </span>{w.trust.noCard}</li>
          <li><span className={s.tick} aria-hidden="true">✓ </span>{w.trust.cancel}</li>
        </ul>

        <div className={s.stage}>
          <div className={s.group} role="img" aria-label={copy.devicesLabel}>
            <div className={s.draw} aria-hidden="true">
              {/* ── the kitchen tablet: the real dashboard's top bar, count boxes and list ── */}
              <div className={s.tablet}>
                <div className={s.tabletScreen}>
                  <div className={s.topBar} />
                  <Wordmark className={s.tabletLogo} />
                  <div className={s.tabs}>
                    <span className={`${s.tab} ${s.tabOn}`}>{w.tabs.ordersBefore}<Count from={tab.ordersTab} />{w.tabs.ordersAfter}</span>
                    <span className={s.tab}>{w.tabs.add}</span>
                    <span className={s.tab}>{w.tabs.stock}</span>
                    <span className={s.tab}>{w.tabs.settings}</span>
                  </div>
                  <div className={s.counts}>
                    <div className={s.box}><span className={s.boxLabel}>{w.stats.new}</span><span className={`${s.boxValue} ${s.boxNew}`}><Count from={tab.counts.new} /></span></div>
                    <div className={s.box}><span className={s.boxLabel}>{w.stats.confirmed}</span><span className={s.boxValue}>{tab.counts.confirmed}</span></div>
                    <div className={s.box}><span className={s.boxLabel}>{w.stats.done}</span><span className={s.boxValue}>{tab.counts.done}</span></div>
                  </div>
                  <div className={s.card}>
                    {tab.rows.map((r, i) => <OrderRow key={r.time + r.name} row={r} index={i} words={w} time={time} extra={i >= 2 ? s.shift : undefined} />)}
                    <OrderRow row={tab.newRow} index={2} words={w} time={time} extra={s.newRow} />
                    <div className={s.cardFoot} />
                  </div>
                </div>
              </div>

              {/* ── the ticket that flies from the phone to the tablet: "17:30 · 1 × Margherita" ── */}
              <div className={s.ticket}><span className={s.ticketDot} />{fmt(tab.newRow.time)} · {copy.ticketItems}</div>

              {/* ── the customer's phone ── */}
              <div className={s.phone}>
                <div className={s.phoneScreen}>
                  <div className={s.dish}>
                    <Image src="/landing/hero/detail-margherita.jpg" alt="" width={165} height={105} className={s.dishPhoto} loading="eager" fetchPriority="low" />
                    <div className={s.dishName}>{dish.name}</div>
                    <div className={s.dishDesc}>{dish.desc}</div>
                    <div className={s.dishPrice}>{dish.price}</div>
                    <div className={s.collect}>{w.collectionTime}</div>
                    {dish.slots.map((sl, i) => (
                      <div key={sl} className={`${s.slot} ${[s.slot1, s.slot2, s.slot3][i]}`} style={vars({ '--slot': i })}>
                        <span className={s.slotSel} />
                        <span className={s.slotText}><span className={s.slotPlain}>{fmt(sl)}</span><span className={s.slotBold}>{fmt(sl)}</span></span>
                      </div>
                    ))}
                    <div className={s.addBtn}><span className={s.addLabel}>{w.placeOrder}<span className={s.addPrice}> · {dish.price}</span></span><span className={s.addedLabel}>{dish.placed}</span></div>
                  </div>
                  <div className={s.menuScreen}>
                    <div className={s.menuTitle}>{w.orderFromBefore}{ph.truck}{w.orderFromAfter}</div>
                    <div className={s.menuPlace}>{ph.today} · {fmt(ph.hours.from)} – {fmt(ph.hours.to)} · <span className={s.live}>{w.live}</span> · {ph.place}</div>
                    <div className={s.menuView}>
                      <div className={s.menuList}>
                        {menu.map(sec => (
                          <div key={sec.title}>
                            <div className={s.menuLabel} style={vars({ '--y': sec.label })}>{sec.title}</div>
                            {sec.items.map(it => (
                              <div key={it.name} className={[s.menuItem, it === last ? s.tapped : ''].filter(Boolean).join(' ')} style={vars({ '--y': it.top })}>
                                <Image src={`/landing/hero/${it.image}.jpg`} alt="" width={46} height={46} className={s.thumb} loading="eager" />
                                <div className={s.itemText}><div className={s.itemName}>{it.name}</div><div className={s.itemDesc}>{it.desc}</div></div>
                                <div className={s.itemPrice}>{it.price}</div>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className={s.statusBar} />
                  <div className={s.clock}>{ph.clock}</div>
                  <div className={s.notch} />
                  <div className={s.network}>{ph.network}</div>
                  <div className={s.homeBar} />
                  <div className={`${s.tap} ${s.tap1}`} />
                  <div className={`${s.tap} ${s.tap2}`} />
                  <div className={`${s.tap} ${s.tap3}`} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
      <HeroIsland />
    </section>
  )
}
