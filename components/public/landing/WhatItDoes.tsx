// components/public/landing/WhatItDoes.tsx — what-it-does-1 (8 December 2026, docs/what-it-does-1-report.md); landing-sections-perf-1
// (8 December 2026, docs/landing-sections-perf-1-report.md): a SERVER shell, languages and RTL.
// THE "BUILT FOR FOOD TRUCKS, NOT RESTAURANTS" FEATURE CARDS — the approved mockup (~/Downloads/what-it-does-mockup.html, Dominic,
// 7 Dec 2026), built standalone and previewed on /dev/what-it-does. BACKGROUND WORK: not on the landing page; it will be fitted into the
// designer's Figma later (the look lives in the module's variables).
//
// ── 🔴 35.ap-1: A PUBLIC-PAGE COMPONENT ─────────────────────────────────────────────────────────────────────────────────────────────
// No Supabase client, no app-only import: React, the shared Caveat instance, this section's own files. No buttons.
//
// ── LOAD THE IMPORTANT THINGS FIRST, THE ANIMATION LATER (landing-sections-perf-1) ─────────────────────────────────────────────────
// This file is a SERVER component: every card's markup, words and drawings, in the FINAL state (data-state="final"), styled by the
// section's CSS module — readable at once, with no JavaScript of its own. One small client island rides in it: WhatItDoesIsland, which
// switches the social sketch to Caveat when that card comes within 800px of the viewport, and — when the section comes within 800px and
// the visitor has not asked for less (reduced motion, Save-Data, 2G) — import()s the animator (what-it-does-animator.ts, its own
// chunk). The animator arms every card and plays each once when IT is properly in view (≥ 90% visible
// for 150ms) and no other animation on screen is playing — one at a time, in reading order (section-motion.ts playInTurn,
// landing-sections-sequence-1). landing-page-10 (10 Dec 2026): capacity is the FIRST card, times the second (DOM order, so the
// reading and play order follow at every width); each keeps its data-card number, words, drawing and animation; the soft tinted background stays with the FIRST card, so it
// moved to capacity (Dominic, 10 Dec 2026).
//
// ── FONTS AND LANGUAGES ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Headings and body use the landing's fonts. The social sketch writes in Caveat — an agreed exception to §87.1, loaded late: the server
// puts only its family in --hand-font; data-chalk="1" (the island) turns it on; a language Caveat cannot draw (./handwriting.ts) never
// gets it (data-hand="none"). Line heights in the sketch are fixed inside a fixed-ratio box, so nothing shifts either way.
// `locale` and `dir` go on the section; RTL mirrors through logical properties and --dir in the stylesheet.
//
// ── ACCESSIBILITY ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// All words are real text. The drawings are aria-hidden, except the four devices (each role="img" with its name) and the signal icon
// ("Signal lost"). The time pills are text, not buttons; their selected / full state is also in visually hidden words. The rolling digits
// are aria-hidden, with the final number in visually hidden text.
// `data-part` / `data-slot` attributes name the moving parts for the screenshot scripts (module class names are hashed).

import type { CSSProperties } from 'react'
import { caveat } from './caveat-font'
import { WHAT_IT_DOES_COPY, type WhatItDoesCopy } from './what-it-does-copy'
import { handwritesInCaveat } from './handwriting'
import { WhatItDoesIsland } from './WhatItDoesIsland'
import { AccentText } from './accent-text'
import s from './what-it-does.module.css'
import { CardArcs } from './decor-arcs'   // landing-page-13: the thin orange arcs behind the cards (phones only here; More from 760px)
import './landing-brand.css'   // landing-page-2: the one orange and navy (`hg-brand` on the root)


const vars = (o: Record<string, string | number>) => o as CSSProperties

function IconCalendar() {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--hg-orange)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
}
function IconCapacity() {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--hg-orange)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M7 14a4 4 0 0 1-1-7.9A5 5 0 0 1 15.5 5 4 4 0 0 1 17 14z" /><path d="M8 14v5h8v-5M8 17h8" /></svg>
}
function IconDevices() {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--hg-orange)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></svg>
}
function IconShare() {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--hg-orange)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
}
function IconWhatsApp() {
  return <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--hg-orange)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19z" /><path d="M9.5 9.5c.3 1.8 2.2 3.7 4 4l1-1.2 1.8.8-.4 1.6c-3 .4-7.2-3.8-6.8-6.8l1.6-.4.8 1.8z" /></svg>
}
function Tick() {
  return <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--hg-orange)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 13c2 1.5 3.5 3 5 5 3-5 6.5-9 11-12" /></svg>
}

// The four sketched devices, exactly as drawn in the mockup. (Three paths there carry stroke-width twice; a browser keeps the first,
// so that is the value here.)
function Laptop() {
  return <svg width="200" height="126" viewBox="-2 -2 204 128" aria-hidden="true"><rect x="16" y="0" width="168" height="113" rx="8" fill="#FFFFFF" /><path d="M24.1 -0.3 L176.5 0.5 Q184.0 0.2 183.7 7.7 L183.8 105.2 Q183.7 113.5 175.5 112.7 L23.5 113.3 Q15.9 113.0 15.8 105.2 L15.9 7.7 Q15.9 -0.2 25.6 0.4" fill="none" stroke="#2B2B2B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M24.6 7.1 L174.6 7.2 Q177.1 6.9 177.1 9.1 L176.5 104.0 Q177.1 106.0 175.4 106.3 L24.9 105.7 Q22.6 106.3 23.2 104.1 L22.9 9.0 Q22.7 7.0 26.6 7.1" fill="none" stroke="#2B2B2B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="100" cy="3.6" r="1.2" fill="#2B2B2B" /><path d="M0 112h200v4c0 4-3 7-7 7H7c-4 0-7-3-7-7z" fill="#FFFFFF" /><path d="M1.5 112.5 Q100 112.0 199.2 112.1 Q197.6 122.1 191.6 122.5 Q100 124.0 8.4 122.1 Q1.1 121.2 1.3 112.0" fill="none" stroke="#2B2B2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><path d="M86 112.9 Q100 115.6 114 112.8" fill="none" stroke="#2B2B2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}
function Tablet() {
  return <svg width="80" height="108" viewBox="-2 -2 84 112" aria-hidden="true"><rect x="0" y="0" width="80" height="108" rx="9" fill="#FFFFFF" /><path d="M9.4 -0.3 L71.5 -0.0 Q79.9 0.1 79.6 8.7 L79.9 98.7 Q80.2 107.9 70.9 107.8 L8.7 108.2 Q0.4 107.8 0.3 98.8 L0.3 8.7 Q0.1 -0.1 11.4 0.3" fill="none" stroke="#2B2B2B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M8.5 9.2 L71.6 9.2 Q73.9 9.3 73.1 10.7 L73.5 96.9 Q74.0 99.3 71.5 98.8 L8.2 99.1 Q7.0 98.6 6.4 96.8 L6.6 10.7 Q6.0 9.2 10.3 9.2" fill="none" stroke="#2B2B2B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /><circle cx="40" cy="4.6" r="1.2" fill="#2B2B2B" /></svg>
}
function Phone() {
  return <svg width="46" height="90" viewBox="-2 -2 50 94" aria-hidden="true"><rect x="0" y="0" width="46" height="90" rx="8" fill="#FFFFFF" /><path d="M7.5 0.1 L37.9 0.5 Q46.1 0.0 46.5 7.8 L46.4 81.9 Q46.2 90.5 38.3 90.1 L8.3 89.5 Q-0.1 90.4 0.3 81.9 L-0.3 7.8 Q-0.1 -0.4 10.5 0.2" fill="none" stroke="#2B2B2B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M6.5 10.1 L39.3 10.5 Q41.8 10.3 41.5 12.4 L41.8 76.1 Q41.1 77.9 40.0 78.1 L6.4 78.1 Q4.1 77.8 4.8 76.0 L4.4 12.5 Q4.5 9.9 8.0 10.1" fill="none" stroke="#2B2B2B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /><path d="M18 5.4 Q23 5 28 5.3" fill="none" stroke="#2B2B2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><circle cx="23" cy="84" r="2.6" fill="none" stroke="#2B2B2B" strokeWidth="1.4" /></svg>
}
function CardMachine() {
  return <svg width="52" height="94" viewBox="-2 -2 56 98" aria-hidden="true"><rect x="12" y="0" width="28" height="18" rx="2" fill="#FFFFFF" /><path d="M14.0 -0.5 L38.3 -0.4 Q40.2 -0.5 39.7 2.1 L40.2 16.4 Q39.9 17.7 37.8 18.3 L14.3 17.7 Q12.3 17.8 11.7 16.3 L11.7 2.0 Q11.7 -0.3 15.6 0.4" fill="none" stroke="#2B2B2B" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><path d="M16 5.2 Q22 4.8 28 5.3" fill="none" stroke="#2B2B2B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /><rect x="2" y="12" width="48" height="81" rx="9" fill="#FFFFFF" /><path d="M11.1 12.2 L41.0 12.0 Q49.8 12.4 49.7 20.6 L49.6 84.1 Q50.4 93.0 40.5 92.7 L10.6 92.8 Q1.8 93.4 2.0 84.4 L2.3 20.6 Q1.6 12.5 12.5 11.9" fill="none" stroke="#2B2B2B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /><path d="M10.9 19.4 L41.0 18.7 Q43.2 19.3 43.5 21.1 L43.8 44.1 Q43.9 45.6 41.6 46.5 L10.7 45.6 Q8.9 46.5 8.3 44.0 L8.4 20.6 Q8.6 18.8 12.2 19.2" fill="none" stroke="#2B2B2B" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /><path d="M10.6 51.8 L17.7 52.3 Q19.2 51.5 18.7 53.4 L19.5 56.6 Q19.0 58.2 17.0 58.2 L10.8 57.7 Q8.8 57.9 9.5 56.3 L8.5 53.9 Q9.4 51.8 12.8 52.5" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M22.4 52.3 L28.9 51.8 Q30.9 52.4 30.8 53.7 L30.6 56.0 Q31.2 58.1 29.6 57.9 L22.6 57.7 Q20.7 57.5 20.6 56.3 L21.1 53.9 Q21.2 52.3 24.9 51.5" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M34.5 51.9 L41.8 52.4 Q42.8 52.4 43.5 54.0 L42.5 56.9 Q42.7 58.3 41.0 58.1 L34.5 58.2 Q33.3 58.4 33.4 56.8 L33.1 53.6 Q33.3 52.1 36.9 51.9" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M10.6 61.0 L17.7 61.3 Q18.8 61.0 19.1 62.8 L19.5 65.7 Q19.4 67.2 17.1 66.8 L10.1 67.0 Q8.6 66.8 8.6 64.9 L9.3 62.4 Q9.2 61.4 12.4 61.1" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M22.6 60.7 L29.9 61.5 Q31.3 61.4 30.5 62.9 L30.6 65.3 Q31.0 66.7 29.5 67.0 L22.1 66.8 Q21.0 67.3 21.2 65.2 L21.4 62.9 Q21.2 60.7 25.0 61.5" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M34.8 61.1 L41.5 61.0 Q43.4 60.6 42.8 62.7 L42.6 65.5 Q42.8 67.4 41.1 67.4 L35.1 66.8 Q32.7 66.5 32.8 65.1 L33.0 63.1 Q32.8 61.2 36.4 60.8" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M10.7 70.0 L17.3 70.3 Q18.9 69.6 19.2 71.1 L19.5 74.6 Q18.5 75.7 17.9 76.3 L10.7 75.9 Q9.3 76.3 8.5 74.7 L8.7 71.9 Q8.5 70.3 12.2 70.4" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M22.1 69.9 L29.9 69.7 Q30.8 70.4 31.4 71.6 L31.5 74.8 Q31.0 75.6 29.3 76.0 L22.1 75.5 Q21.5 75.6 21.4 74.0 L21.3 72.0 Q21.5 70.3 24.4 69.5" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M34.3 69.9 L41.6 69.7 Q43.4 69.7 42.6 71.5 L42.8 74.6 Q43.5 76.5 41.6 76.0 L35.0 76.0 Q32.6 75.7 33.4 73.9 L33.2 71.5 Q32.7 69.6 36.3 69.9" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /><path d="M10.5 79.9 L41.9 80.2 Q43.3 79.5 42.9 81.7 L43.0 84.0 Q42.9 86.0 41.9 86.4 L10.3 86.3 Q8.7 85.9 8.5 84.2 L9.1 81.8 Q9.1 80.3 12.5 80.3" fill="none" stroke="#2B2B2B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

/** The sketched A4 post. `animate`: the big one, whose rows write themselves in; the copy on the phone is static. */
function Post({ animate, p }: { animate: boolean; p: WhatItDoesCopy['social']['post'] }) {
  return (
    <div className={s.post}>
      <svg className={s.postPaper} width="192" height="272" viewBox="0 0 192 272" aria-hidden="true">
        <path d="M5 4 C60 2 130 5 187 3 C189 80 186 180 189 268 C130 270 60 267 4 269 C2 190 6 90 5 4 Z" fill="#FFFFFF" stroke="#2B2B2B" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M8 6 C70 5 120 8 184 6 M186 9 C187 100 184 190 186 264" fill="none" stroke="#2B2B2B" strokeWidth="1" opacity=".35" />
      </svg>
      <div className={s.postIcon}><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="#2B2B2B" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 21.5L3.3 6.8c5-4.2 12.4-4.4 17.6-.2z" /><path d="M5.2 9.6c4-3 9.6-3.1 13.6-.1" /><circle cx="10" cy="12.3" r="1.2" /><circle cx="14.2" cy="13.6" r="1.2" /><circle cx="12" cy="17.2" r="1" /></svg></div>
      <div className={s.postBody}>
        <div className={s.postTitle}>{p.truck}</div>
        <div className={s.postWhen}>{p.when}</div>
        <svg className={s.postLine} width="70" height="8" viewBox="0 0 70 8" aria-hidden="true"><path d="M2 5c10-4 18 3 28-1s20 3 38-2" fill="none" stroke="var(--hg-orange)" strokeWidth="2.5" strokeLinecap="round" /></svg>
        {p.rows.map((r, i) => (
          <div key={i} className={s.postRow}>
            <div className={s.dashA} />
            <div className={s.dashB} />
            <div data-part={animate ? 'fill' : undefined} className={animate ? `${s.fill} ${s.fillAnim}` : s.fill} style={animate ? vars({ '--i': i }) : undefined}>
              <div className={s.fillDate}>{r.date}</div>
              <div className={s.fillDetail}>{r.detail}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function WhatItDoes({ locale = 'en-GB', dir = 'ltr', copy = WHAT_IT_DOES_COPY, id = 'what-it-does' }: {
  /** No longer used: the section's link was removed (landing-page-8, Dominic, 9 Dec 2026). Kept so callers need not change. */
  href?: string
  /** The page's language (lang on the section; decides whether the sketch is Caveat — ./handwriting.ts). */
  locale?: string
  /** The page's direction. */
  dir?: 'ltr' | 'rtl'
  /** The words, in the page's language (English until the message files have them). */
  copy?: WhatItDoesCopy
  /** The section's id base (the heading's id is `${id}-heading`); unique per page. */
  id?: string
} = {}) {
  const headingId = `${id}-heading`
  const hand = handwritesInCaveat(locale)
  // Caveat's family goes on the section only where Caveat may be used; nothing uses it until the island sets data-chalk="1".
  const style = hand ? vars({ '--hand-font': caveat.style.fontFamily }) : undefined
  // Every card's server state is "final"; the animator (loaded later, maybe never) changes data-state in the browser.
  const card = (i: number, extra: string) => ({ 'data-card': i, 'data-state': 'final', className: extra ? `${s.card} ${extra}` : s.card })
  const strip = (to: number, from: number) => ['–', ...Array.from({ length: to - from + 1 }, (_, k) => String(from + k))]
  const countStrip = strip(copy.capacity.count, 1), minuteStrip = strip(copy.capacity.minutes, 0)

  return (
    <section className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={headingId} data-what-it-does="" data-hg-section="what-it-does"
      data-chalk="0" data-hand={hand ? 'caveat' : 'none'} style={style}>
      <CardArcs where="what-it-does" />
      <div className={s.inner}>
        <p className={s.eyebrow}>{copy.eyebrow}</p>
        <h2 id={headingId} className={s.heading}><AccentText parts={copy.heading} accentClassName={s.accent} /></h2>
        <p className={s.subtitle}>{copy.subtitle}</p>
        {/* landing-page-8 (Dominic, 9 Dec 2026): the "Explore how online ordering works →" link removed (And there's more links to the features) */}

        <div className={s.grid}>
          <div className={s.row1}>
            {/* 1 · kitchen capacity — first since landing-page-10 (Dominic, 10 Dec 2026); data-card stays 1 (its length and keyframes) */}
            <article {...card(1, s.tinted)}>
              <div className={s.head}>
                <div className={s.iconBox}><IconCapacity /></div>
                <h3 className={s.h3}>{copy.capacity.title}</h3>
              </div>
              <p className={s.text}>{copy.capacity.text}</p>
              <p className={s.capLine}>
                {/* landing-i18n-1: the line's parts in the language's own order — words, and the two rolling boxes */}
                {copy.capacity.line.map((part, k) => 'count' in part ? (
                  <span key={k} className={s.box}>
                    <span className={s.boxSizer} aria-hidden="true">{copy.times.slots[0]}</span>
                    <span data-part="rollA" className={`${s.roll} ${s.rollA}`} style={vars({ '--roll-steps': countStrip.length - 1 })} aria-hidden="true">{countStrip.map((d, j) => <span key={j}>{d}</span>)}</span>
                    <span className={s.sr}>{copy.capacity.count}</span>
                  </span>
                ) : 'minutes' in part ? (
                  <span key={k} className={s.box}>
                    <span className={s.boxSizer} aria-hidden="true">{copy.times.slots[0]}</span>
                    <span data-part="rollB" className={`${s.roll} ${s.rollB}`} style={vars({ '--roll-steps': minuteStrip.length - 1 })} aria-hidden="true">{minuteStrip.map((d, j) => <span key={j}>{d}</span>)}</span>
                    <span className={s.sr}>{copy.capacity.minutes}</span>
                  </span>
                ) : <span key={k}>{part.text}</span>)}
              </p>
            </article>
            {/* 2 · collection times — second since landing-page-10; data-card stays 0 */}
            <article {...card(0, s.timesCard)}>
              <div className={s.head}>
                <div className={s.iconBox}><IconCalendar /></div>
                <h3 className={s.h3}>{copy.times.title}</h3>
              </div>
              <p className={s.text}>{copy.times.text}</p>
              <ul className={s.pills}>
                {copy.times.slots.map((t, i) => (
                  <li key={t} data-slot={i} className={[s.pill, [s.t0, s.t1, s.t2][i]].filter(Boolean).join(' ')} style={vars({ '--i': i })}>
                    {t}
                    {i === 1 && <span className={s.sr}> ({copy.sr.selected})</span>}
                    {i === 2 && <><span className={s.sr}> ({copy.sr.full})</span><span className={s.strike} data-part="strike" aria-hidden="true" /></>}
                  </li>
                ))}
              </ul>
            </article>
          </div>

          <div className={s.row2}>
            {/* 3 · works on any device */}
            <article {...card(2, s.devicesCard)}>
              <div className={s.head}>
                <div className={s.iconBox}><IconDevices /></div>
                <h3 className={s.h3}>{copy.devices.title}</h3>
              </div>
              <p className={s.text}>{copy.devices.text}</p>
              <div className={s.devWrap}>
                <div className={s.devStage}>
                  <div data-part="dev" className={`${s.dev} ${s.laptop}`} style={vars({ '--i': 0 })} role="img" aria-label={copy.devices.labels.laptop}><Laptop /></div>
                  <div data-part="dev" className={`${s.dev} ${s.tablet}`} style={vars({ '--i': 1 })} role="img" aria-label={copy.devices.labels.tablet}><Tablet /></div>
                  <div data-part="dev" className={`${s.dev} ${s.phone}`} style={vars({ '--i': 2 })} role="img" aria-label={copy.devices.labels.phone}><Phone /></div>
                  <div data-part="dev" className={`${s.dev} ${s.cardMachine}`} style={vars({ '--i': 3 })} role="img" aria-label={copy.devices.labels.cardMachine}><CardMachine /></div>
                </div>
              </div>
            </article>
            {/* 4 · social posts */}
            <article {...card(3, s.socialCard)}>
              <div className={s.head}>
                <div className={s.iconBox}><IconShare /></div>
                <h3 className={s.h3}>{copy.social.title}</h3>
              </div>
              <p className={s.text}>{copy.social.text}</p>
              <div className={s.scene} aria-hidden="true" data-part="scene">
                <div className={s.postSpot}><Post animate p={copy.social.post} /></div>
                <svg data-part="arrow" className={s.sArrow} width="62" height="40" viewBox="0 0 62 40" fill="none" stroke="var(--hg-orange)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 26c14-16 30-18 50-10" /><path d="M44 8l11 8-12 6" /></svg>
                <div className={s.handset}>
                  <div className={s.screen}>
                    <div className={s.screenHead}><span className={s.avatar} /><span className={s.screenName}>{copy.social.post.truck}</span></div>
                    <div data-part="shot" className={s.shot}>
                      <div className={s.mini}><div className={s.miniScale}><Post animate={false} p={copy.social.post} /></div></div>
                    </div>
                    <div data-part="sheet" className={s.sheet}>
                      <div className={s.shareTo}>{copy.social.shareTo}</div>
                      <div className={`${s.net} ${s.netFb}`}>{copy.social.networks[0]}<span data-part="tick" className={`${s.tick} ${s.tickFb}`}><Tick /></span></div>
                      <div className={`${s.net} ${s.netIg}`}>{copy.social.networks[1]}<span data-part="tick" className={`${s.tick} ${s.tickIg}`}><Tick /></span></div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            {/* 5 · WhatsApp auto-replies */}
            <article {...card(4, '')}>
              <div className={s.head}>
                <div className={s.iconBox}><IconWhatsApp /></div>
                <h3 className={s.h3}>{copy.whatsapp.title}</h3>
              </div>
              {/* landing-sections-design-2: the paragraph first, then the exchange */}
              <p className={s.text}>{copy.whatsapp.text}</p>
              <div className={s.chat}>
                <p data-part="question" className={s.q}>{copy.whatsapp.question}</p>
                <div className={s.replyWrap}>
                  <div data-part="dots" className={s.dots} aria-hidden="true"><span /><span /><span /></div>
                  <p data-part="reply" className={s.a}>{copy.whatsapp.reply}</p>
                </div>
              </div>
            </article>
          </div>

          {/* 6 · no signal */}
          <article {...card(5, `${s.noSignal}`)}>
            <div className={s.sigBox}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="var(--hg-orange)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label={copy.noSignal.iconLabel}>
                <g data-part="wifi" className={s.wifi}>
                  <path data-part="arc" className={s.arc} style={vars({ '--i': 2 })} d="M2 8.5a15 15 0 0 1 20 0" />
                  <path data-part="arc" className={s.arc} style={vars({ '--i': 1 })} d="M5 12a10.5 10.5 0 0 1 14 0" />
                  <path data-part="arc" className={s.arc} style={vars({ '--i': 0 })} d="M8.5 15.5a5.5 5.5 0 0 1 7 0" />
                  <circle cx="12" cy="19.5" r="1" fill="var(--hg-orange)" />
                </g>
                <path data-part="slash" className={s.slash} d="M3 3l18 18" strokeDasharray="30" strokeWidth="2.4" />
              </svg>
            </div>
            <div className={s.sigText}>
              <h3 className={s.h3}>{copy.noSignal.title}</h3>
              <p className={s.text}>{copy.noSignal.text}</p>
            </div>
            <div data-part="paused" className={s.paused}><span data-part="pdot" className={s.pdot} aria-hidden="true" />{copy.noSignal.paused}</div>
          </article>
        </div>
      </div>
      <WhatItDoesIsland />
    </section>
  )
}

export default WhatItDoes
