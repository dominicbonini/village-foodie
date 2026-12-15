// components/public/landing/ChalkboardToMenu.tsx — chalkboard-section-1/-2 (7 December 2026); landing-sections-perf-1 (8 December 2026,
// docs/landing-sections-perf-1-report.md): a SERVER shell, languages and RTL; landing-capture-1 (9 December 2026,
// docs/landing-capture-1-report.md): THE PHONE-CAMERA VERSION (phone-capture-mockup-desktop / -mobile.html).
// THE "SEE YOUR MENU LIVE" LANDING SECTION: a phone photographs a food truck's chalkboard and shows it as a menu customers can order from.
// Built standalone and previewed on /dev/chalkboard-section; NOT on the landing page yet.
//
// ── 🔴 35.ap-1: A PUBLIC-PAGE COMPONENT ─────────────────────────────────────────────────────────────────────────────────────────────
// No Supabase client, no app-only import: React, the shared Caveat instance, the landing's own demo entry point
// (components/landing/DemoUpload.tsx, already on every public page), the pure money formatter, and this section's own files.
//
// ── LOAD THE IMPORTANT THINGS FIRST, THE ANIMATION LATER (the V16.47 two-step rule) ────────────────────────────────────────────────
// This file is a SERVER component: all the markup, words and drawings, in the FINAL state (the menu on the phone), styled by the section's
// CSS module — readable at once, with no JavaScript of its own. Small client islands ride in it:
//   • landing-page-5: the phones' "Choose Photo" is a <LandingCta> (the NEW pop-up); the desktop drop bar's pill opens it too
//     (ChalkboardDropZone; a dropped photo arrives in it). Before: <DemoCta> buttons (DemoUpload.tsx) — the drop zone's "click to browse" and the phones' "Choose Photo" open the existing "Upload my
//     menu" pop-up;
//   • ChalkboardDropZone — the desktop drop zone: a click or a dropped file anywhere on it presses its own button (the dropped file is not
//     handed to the pop-up; that would mean editing the demo files);
//   • ChalkboardIsland — when the section comes within 800px of the viewport it switches the board to Caveat (if the language is one
//     Caveat draws) and, unless the visitor asked for less (reduced motion, Save-Data, 2G), import()s the animator (chalkboard-animator.ts,
//     its own chunk), which plays the visual once, through the page's coordinator, when the whole board-and-phone visual has been ≥ 99%
//     in view for 400ms.
// The pop-up portals itself to document.body; no button sits inside a transformed ancestor.
//
// ── THE VISUAL ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The real chalkboard (its dishes are real text, readable) and, just overlapping its frame on the end side, a phone tilted −3° (RTL: the
// phone on the board's left, tilted the other way). The phone is ONE role="img" with the copy's label; its screen — a camera view with
// the same board in the viewfinder, then the "Your menu" page — is aria-hidden. Drawn at a design size per layout (600 × 560 desktop,
// 350 × 365 below 940px) scaled to the visual's width: every size is calc(<design px> * var(--k)), --k being the visual's unit times the
// board's or the phone's scale (tokens in the stylesheet). No 3D transforms.
//
// ── FONTS (§87.1) AND LANGUAGES ─────────────────────────────────────────────────────────────────────────────────────────────────────
// Headings and body use the landing's own fonts (--display / --body, from .hg-landing). The chalk writing is Caveat — an agreed exception
// to the font budget, loaded late: the server writes only its family into --hand-font and data-hand="caveat"; the island turns it on
// (data-chalk="1") near the viewport. A language Caveat cannot draw (./handwriting.ts) never gets it: data-hand="none".
// `locale` and `dir` go on the section (lang, dir). RTL mirrors through logical properties and --dir in the stylesheet.

import type { CSSProperties } from 'react'
import { caveat } from './caveat-font'
import { LandingCta } from './LandingCta'
import { formatMajor, type MoneyFormat } from '@/lib/money-format'
import { CHALKBOARD_COPY, type ChalkboardCopy } from './chalkboard-copy'
import { handwritesInCaveat } from './handwriting'
import { ChalkboardDropZone } from './ChalkboardDropZone'
import { ChalkboardIsland } from './ChalkboardIsland'
import s from './chalkboard-to-menu.module.css'
import './landing-brand.css'   // landing-page-2: the one orange and navy (`hg-brand` on the root)

/** The sample menu's money format per country. Only GB is known here: on the landing the page passes `money` from the country's
 *  settings row (lib/country-settings-types.ts moneyFormatOf), as every other price on it is formatted. */
const MONEY_BY_COUNTRY: Readonly<Record<string, MoneyFormat>> = { GB: { currency: 'GBP', locale: 'en-GB' } }

function CameraIcon({ className, stroke }: { className: string; stroke: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" focusable="false">
      <path d="M3 8.5A2 2 0 0 1 5 6.5h2.2l1.4-2h6.8l1.4 2H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="13" r="3.8" fill="none" stroke={stroke} strokeWidth="2" />
    </svg>
  )
}

/** The chalkboard, drawn in design px × var(--k) (the real one, the viewfinder's and the gallery thumbnail's are the same drawing). */
function Board({ copy, prices, flash }: { copy: ChalkboardCopy; prices: readonly string[]; flash?: boolean }) {
  return (
    <div className={s.frame}>
      <div className={s.board}>
        <p className={s.boardTitle}>{copy.boardTitle}</p>
        <span className={s.underline} aria-hidden="true" />
        <ul className={s.boardList}>
          {copy.dishes.map((d, i) => <li key={i}><span>{d.board}</span><b>{prices[i]}</b></li>)}
        </ul>
      </div>
      {flash && <span className={`${s.flash} ${s.boardFlash}`} aria-hidden="true" />}
    </div>
  )
}

export function ChalkboardToMenu({ country = 'GB', money, locale = 'en-GB', dir = 'ltr', copy = CHALKBOARD_COPY, id = 'chalkboard-to-menu' }: {
  /** The page's country (ISO code). Picks the sample menu's money format when `money` is not passed. */
  country?: string
  /** The page's money format (the country's settings row); overrides `country`. */
  money?: MoneyFormat
  /** The page's language (lang on the section; decides whether the chalk is Caveat — ./handwriting.ts). */
  locale?: string
  /** The page's direction. */
  dir?: 'ltr' | 'rtl'
  /** The words, in the page's language (English until the message files have them). */
  copy?: ChalkboardCopy
  /** The section's id base (the heading's id is `${id}-heading`); unique per page. */
  id?: string
} = {}) {
  const f = money ?? MONEY_BY_COUNTRY[country.toUpperCase()] ?? MONEY_BY_COUNTRY.GB
  const hand = handwritesInCaveat(locale)
  const headingId = `${id}-heading`
  // landing-local-1: the copy carries its prices already formatted (./sample-data.ts, the page country's); a copy without them is formatted here
  const boardPrices = copy.dishes.map(d => d.boardPrice ?? formatMajor(d.price, f, { decimals: 0 }))
  // Caveat's family goes on the section only where Caveat may be used; nothing uses it until the island sets data-chalk="1".
  const style = hand ? ({ '--hand-font': caveat.style.fontFamily } as CSSProperties) : undefined

  return (
    <section className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={headingId} data-hg-section="chalkboard"
      data-phase="final" data-chalk="0" data-hand={hand ? 'caveat' : 'none'} style={style}>
      <div className={s.inner}>
        <div className={s.text}>
          <p className={s.eyebrow}>{copy.eyebrow}</p>
          <h2 id={headingId} className={s.heading}>{copy.heading}</h2>
          <p className={s.subtitle}>{copy.subtitle}</p>

          {/* desktop: the drop bar (landing-page-5) — the camera, "Drag your menu photo here" and the orange Choose Photo pill, which
              opens the new pop-up; a photo dropped on the bar opens it on that photo */}
          <ChalkboardDropZone className={s.drop} draggingClassName={s.dragging} buttonClassName={s.dropBtn} buttonLabel={copy.uploadButton}>
            <CameraIcon className={s.dropIcon} stroke="var(--hg-orange)" />
            <b className={s.dropLead}>{copy.drop.lead}</b>
          </ChalkboardDropZone>
        </div>

        <div className={s.visual} data-stage="">
          <div className={s.draw}>
            {/* the real chalkboard — its dishes are real text */}
            <div className={s.boardAt}><Board copy={copy} prices={boardPrices} flash /></div>

            {/* the phone, tilted, just over the board's end-side frame */}
            <div className={s.phoneAt} role="img" aria-label={copy.cameraLabel}>
              <div className={s.phone} aria-hidden="true">
                <div className={s.screen}>
                  {/* the camera app */}
                  <div className={s.cam}>
                    <div className={s.viewfinder}>
                      <div className={s.floor} />
                      <div className={s.vfBoard}><div className={s.vfScale}><Board copy={copy} prices={boardPrices} /></div></div>
                    </div>
                    <div className={s.focus}><span /><span /><span /><span /></div>
                    <div className={s.scan} />
                    <div className={s.reading}><span className={s.readingDot} />{copy.reading}</div>
                    <div className={s.camStatus}><span>9:41</span><span>⚡︎</span></div>
                    <div className={s.photoLabel}>{copy.photoLabel}</div>
                    <div className={s.camBar}>
                      <div className={s.gallery}><div className={s.thumb}><div className={s.thumbScale}><Board copy={copy} prices={boardPrices} /></div></div></div>
                      <div className={s.shutter}><div className={s.shutterIn} /><div className={s.tap} /></div>
                      <div className={s.switchCam}>⟲</div>
                    </div>
                    <div className={`${s.flash} ${s.screenFlash}`} />
                  </div>
                  {/* the menu page that slides up */}
                  <div className={s.menu}>
                    <div className={s.menuTime}>9:41</div>
                    <div className={s.menuTitle}>{copy.cardTitle}</div>
                    <div className={s.menuLabel}>{copy.boardTitle}</div>
                    <div className={s.menuRows}>
                      {copy.dishes.map((d, i) => (
                        <div key={i} className={s.row} style={{ '--i': i } as CSSProperties}>
                          <span className={s.rowName}>{d.card}</span><span className={s.rowPrice}>{d.cardPrice ?? formatMajor(d.price, f)}</span><span className={s.rowAdd}>{copy.add}</span>
                        </div>
                      ))}
                    </div>
                    <div className={s.order}>{copy.orderButton}</div>
                  </div>
                  <div className={s.notch} />
                  <div className={s.homeBar} />
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* phones: the Choose Photo button, UNDER the animation (Dominic, 10 Dec 2026 — it sat above it, in the text column). Hidden from
            940px up, where the drop bar in the text column does its job; display: none keeps it out of the desktop grid. */}
        <div className={s.phoneBtnSlot}>
          <LandingCta className={s.btn}><CameraIcon className={s.btnIcon} stroke="#FFFFFF" />{copy.uploadButton}</LandingCta>
        </div>
      </div>
      <ChalkboardIsland />
    </section>
  )
}

export default ChalkboardToMenu
