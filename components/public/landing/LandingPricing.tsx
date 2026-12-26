// components/public/landing/LandingPricing.tsx — landing-page-2 (9 December 2026, docs/landing-page-2-report.md)
// THE NEW LANDING'S PRICING — the designer's look (pricing-design.png) over the LIVE pricing data: three cards (the highlighted plan
// navy and raised with its orange badge; the others white with outlined "Try free"), one centred "See every feature →" below the cards,
// the "Which plan is cheapest for me?" card and the "Switching from another platform?" card side by side (stacked on phones), then the
// footnote. BACKGROUND WORK — shown only on /dev/landing-preview; the live landing keeps components/pricing/PricingSection.tsx.
//
// ⛔ NO PLAN KEY, NAME, PRICE OR FEATURE IS WRITTEN HERE. Everything comes from the same places the live section reads, through the same
// helpers: lib/plan-offer.ts (offerPlans, offerTrialMonths, offerFallback, baseBullets, addedFeatureBullets, moneyBullets, cheapestBands,
// singlePlanExtras), lib/country-settings-types.ts (planMoneyFormatOf, currencyLineOf, offersOnlineCardPayments, monthlyFeeBilling),
// lib/card-fees.ts and the `pricing` / `planPrompt` / `landing` messages. The per-country rules are the live section's, kept as they are:
// the trial banner's title (its body left out — Dominic, 9 Dec 2026), the currency line where a symbol is shared, a single-plan country's centred card, monthly billing's wording and note,
// the card-fee footnote only where online card payments are offered.
// ⚠️ It REPEATS components/pricing/PricingSection.tsx's choices (which sentence, which bullets) rather than importing that component,
// because the markup is different — a change to the live section's rules must be made here too (the report, open items).
// Every "Try free" opens the new landing's pop-up (<LandingCta>, landing-page-5), as the header's.
import { Fragment, type ReactNode } from 'react'
import type { CountrySettings } from '@/lib/country-settings-types'
import { planMoneyFormatOf, currencyLineOf, offersOnlineCardPayments, monthlyFeeBilling } from '@/lib/country-settings-types'
import { formatAmount, formatWholeAmount, pctLabel } from '@/lib/money-format'
import { cardFeeOnlineLabel } from '@/lib/card-fees'
import type { PlanCatalog } from '@/lib/plans'
import {
  offerPlans, offerTrialMonths, baseBullets, addedFeatureBullets, moneyBullets, cheapestBands, singlePlanExtras,
  type OfferPlan,
} from '@/lib/plan-offer'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/pricing'
import '@/lib/i18n/catalog/planPrompt'
import '@/lib/i18n/catalog/landing'
import { LandingCta } from './LandingCta'
import { landingNewT } from './landing-new-words'
import s from './landing-pricing.module.css'
import './landing-brand.css'

// landing-i18n-2 (Dominic, 10 Dec 2026): the plan line keeps each space-separated word whole (a no-wrap span per word), but a script written
// WITHOUT spaces (Chinese, Japanese, Thai, Lao, Khmer, Burmese) has no words to keep: a whole phrase in one no-wrap span pushed the page
// sideways at 320px (Japanese, 29px). Such a run is left as plain text, to break where that language's line breaking allows.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u

function Tick() {
  return <svg className={s.tick} width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="11" /><path d="M7.5 12.5l3 3 6-6.5" /></svg>
}

export function LandingPricing({ locale, dir = 'ltr', catalog, settings, featuresHref, compareHref, id = 'pricing', connection = false }: {
  locale: string
  dir?: 'ltr' | 'rtl'
  catalog: PlanCatalog
  settings: CountrySettings
  /** The live "See every feature →" target (the country's /features page). */
  featuresHref: string
  /** The live "Compare what you're paying" target (the country's compare page). */
  compareHref: string
  id?: string
  /** website-features-1: the Xero / QuickBooks connection is switched on (lib/accounting/connection-shown.ts) — Pro's bullet shows only then. */
  connection?: boolean
}) {
  const t = translatorFor(locale, 'pricing')
  const tPrompt = translatorFor(locale, 'planPrompt')
  const tLanding = translatorFor(locale, 'landing')
  const tNew = landingNewT(locale)
  const money = planMoneyFormatOf(settings)
  const currencyLine = currencyLineOf(settings)
  const plans = offerPlans(catalog, settings.countryCode)
  const months = offerTrialMonths(catalog)
  const bands = cheapestBands(plans, settings.currency)
  const single = plans.length === 1 ? plans[0] : null
  const b = (c: ReactNode) => <b>{c}</b>
  const fee = (p: OfferPlan) => pctLabel(p.feeBps / 100, { locale: settings.locale })
  const whole = (minor: number) => formatWholeAmount(minor, money)
  const soonChip = <span className={s.soon}>{t('comingSoon')}</span>
  const cards = offersOnlineCardPayments(settings)
  const monthly = monthlyFeeBilling(settings)
  const monthlyNote = monthly && plans.some(p => p.shape !== 'noFee') ? monthly : null
  const markedFee = (p: OfferPlan) => fee(p) + (cards ? '*' : '')
  const feeSentence = (p: OfferPlan) => {
    if (monthly && p.shape === 'feeOnly') return t.rich('fee.feeOnlyMonthly', { fee: markedFee(p), b })
    if (monthly && p.shape === 'included') return t.rich('fee.includedMonthly', { included: whole(p.includedMinor as number), fee: markedFee(p), b })
    if (p.shape === 'feeOnly') return t.rich(cards ? 'fee.feeOnlyCard' : 'fee.feeOnly', { fee: fee(p), b })
    if (p.shape === 'included') return t.rich(cards ? 'fee.included' : 'fee.includedNoMark', { included: whole(p.includedMinor as number), fee: fee(p), b })
    return t.rich('fee.noFee', { b })
  }
  const featureWords = (f: string) => (t.has(`added.${f}` as never) ? t(`added.${f}` as never) : tPrompt(`features.${f}.name` as never))
  // a "which plan" line split at its arrow, so the amount sits at the start and "→ plan" at the end (as the design); a language whose line
  // has no arrow keeps its sentence whole
  const bandLine = (key: 'bar.first' | 'bar.middle' | 'bar.last' | 'bar.only', vals: Record<string, string>) => {
    const text = t.markup(key, { ...vals, b: (c: string) => `\u0001${c}\u0002` } as never)
    const plain = text.replace(/[\u0001\u0002]/g, '')
    const at = plain.indexOf('→')
    const planName = /\u0001([\s\S]*?)\u0002/.exec(text)?.[1] ?? ''
    if (at < 0) return <span className={s.bandWhole}>{plain}</span>
    return <><span className={s.bandAmount}>{plain.slice(0, at).trim()}</span><span className={s.bandPlan}>→ {planName || plain.slice(at + 1).trim()}</span></>
  }

  return (
    <section id={id} className={`${s.root} hg-brand`} lang={locale} dir={dir} aria-labelledby={`${id}-heading`} data-hg-section="pricing">
      <div className={s.inner}>
        <div className={s.head}>
          <p className={s.eyebrow}>{tLanding('pricing.eyebrow')}</p>
          {/* landing-page-10 (Dominic, 10 Dec 2026): "Try everything free for 3 months. Then pick the plan that fits." — a NEW key
              (landingNew.pricing.title; the live landing keeps "Start free. Upgrade when you need to."), its number the trial length
              (offerTrialMonths, the setting the /features trial note reads). A catalogue with no trial keeps the live title. */}
          <h2 id={`${id}-heading`} className={s.heading}>{months !== null ? tNew('pricing.title', { months }) : tLanding('pricing.title')}</h2>
        </div>

        {months !== null && (
          // landing-page-10 (Dominic, 10 Dec 2026): the line under the heading is "No card needed to start." (landingNew.pricing.noCard —
          // a new key: the live landing.trust.noCard reads "No card needed", without "to start" or the full stop). It replaces the live
          // banner title ("Your first 3 months are completely free — every feature unlocked."), which the new heading now says.
          <p className={s.lede}>{tNew('pricing.noCard')}</p>
        )}
        {currencyLine && <p className={s.currency}>{t('currencyLine', currencyLine)}</p>}

        <div className={single ? `${s.cards} ${s.cardsSingle}` : s.cards}>
          {plans.map((p, i) => {
            const prev = i > 0 ? plans[i - 1] : null
            const hero = p.highlighted || !!single
            return (
              <div key={p.plan.key} className={hero ? `${s.card} ${s.cardHero}` : s.card} data-plan={p.plan.key}>
                {p.highlighted && <span className={s.badge}>{t('card.mostTrucks')}</span>}
                <div className={s.name}>{p.plan.name}</div>
                {p.plan.subtitle && <div className={s.who}>{p.plan.subtitle.split(' ').map((w, j) => <Fragment key={j}>{j > 0 && ' '}{UNSPACED.test(w) ? w : <span className={s.word}>{w}</span>}</Fragment>)}</div>}
                <div className={s.price}><span className={s.amount}>{formatAmount(p.monthlyMinor, money)}</span><span className={s.per}>{t('card.perTruckMonth')}</span></div>
                <div className={s.fee}>{feeSentence(p)}</div>
                <ul className={s.list}>
                  {prev === null ? (
                    <>
                      <li className={s.lead}><Tick />{t('card.everything')}</li>
                      {baseBullets(catalog, p).map(k => <li key={k}><Tick />{t(`base.${k}` as never)}</li>)}
                      {single && singlePlanExtras(catalog, p, { connection }).map(f => (
                        <li key={f.feature}><Tick /><span>{featureWords(f.feature)}{f.comingSoon && soonChip}
                          {f.sub.map(sub => <span key={sub.feature} className={s.sub}>{featureWords(sub.feature)}{sub.comingSoon && soonChip}</span>)}</span></li>
                      ))}
                      {single && moneyBullets(p).map(m => <li key={m}><Tick />{t(`money.${m}`)}</li>)}
                    </>
                  ) : (
                    <>
                      <li className={s.lead}><Tick />{t('card.everythingIn', { plan: prev.plan.name })}</li>
                      {addedFeatureBullets(catalog, p, prev, undefined, { connection }).map(f => (
                        <li key={f.feature}><Tick /><span>{featureWords(f.feature)}{f.comingSoon && soonChip}
                          {f.sub.map(sub => <span key={sub.feature} className={s.sub}>{featureWords(sub.feature)}{sub.comingSoon && soonChip}</span>)}</span></li>
                      ))}
                      {moneyBullets(p).map(m => <li key={m}><Tick />{t(`money.${m}`)}</li>)}
                    </>
                  )}
                </ul>
                <LandingCta className={hero ? `${s.btn} ${s.btnPrimary}` : `${s.btn} ${s.btnGhost}`}>{t('card.tryFree')}</LandingCta>
              </div>
            )
          })}
        </div>
        {/* "See every feature →", moved out of the first card: one centred link under the row */}
        <p className={s.more}><a href={featuresHref}>{t('card.seeEvery')}</a></p>

        {monthlyNote && <div className={s.monthly}>{t.rich(monthlyNote === 'online' ? 'monthlyNote.online' : 'monthlyNote.atTruck', { b })}</div>}

        <div className={bands.length > 0 && !single ? s.pair : `${s.pair} ${s.pairOne}`}>
          {bands.length > 0 && !single && (
            <div className={s.cheap}>
              <p className={s.cheapTitle}>{t('bar.title')}</p>
              <p className={s.cheapSub}>{t('bar.subtitle')}</p>
              <ul className={s.bands}>
                {bands.length === 1
                  ? <li className={s.band}>{bandLine('bar.only', { plan: bands[0].plan.plan.name })}</li>
                  : bands.map((band, i) => (
                    <li key={band.plan.plan.key} className={s.band}>
                      {i === 0
                        ? bandLine('bar.first', { to: whole(band.toMinor as number), plan: band.plan.plan.name })
                        : band.toMinor === null
                          ? bandLine('bar.last', { from: whole(band.fromMinor as number), plan: band.plan.plan.name })
                          : bandLine('bar.middle', { from: whole(band.fromMinor as number), to: whole(band.toMinor), plan: band.plan.plan.name })}
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <div className={s.switch}>
            <p className={s.switchHead}>{tLanding('pricing.switchHead')}</p>
            <p className={s.switchBody}>{tLanding('pricing.switchBody')}</p>
            <a className={s.switchCta} href={compareHref}>{tLanding('pricing.switchCta')}</a>
          </div>
        </div>

        {cards && <p className={s.note}>{t('footnote', { cardFee: cardFeeOnlineLabel(settings), country: settings.shortName ?? settings.name })}</p>}
      </div>
    </section>
  )
}
