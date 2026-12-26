// components/pricing/PricingSection.tsx — 🔴 THE LANDING PAGE'S PRICING SECTION, BUILT FROM THE PLAN DATA (Stage B of the
// new pricing, docs/pricing-pages-report.md; the approved mockup "pricing section").
//
// The trial banner, one card per PUBLIC ACTIVE plan in sort_order, the "Which plan is cheapest for me?" bar and the
// card-fee footnote. Every amount, name, subtitle, switch and the highlighted plan come from public.plans / plan_prices /
// plan_features (lib/plans.ts, read here through lib/plan-offer.ts); every word from the `pricing` messages.
// ⛔ NO PLAN KEY, NAME OR NUMBER IS WRITTEN HERE. A card's fee sentence is chosen by its price row's SHAPE, its extra
// bullets by what its plan switches on over the plan before it, and the bar's thresholds are solved from the prices.
// Server-rendered (no hooks): the landing page passes the translators. `cta` is the page's own "Try free" control.
import { Fragment, type ReactNode } from 'react'
import type { CountrySettings } from '@/lib/country-settings-types'
import { planMoneyFormatOf, currencyLineOf, offersOnlineCardPayments, monthlyFeeBilling } from '@/lib/country-settings-types'
import { formatAmount, formatWholeAmount, pctLabel } from '@/lib/money-format'
import { cardFeeOnlineLabel } from '@/lib/card-fees'
import type { PlanCatalog } from '@/lib/plans'
import {
  offerPlans, offerTrialMonths, offerFallback, baseBullets, addedFeatureBullets, moneyBullets, cheapestBands, singlePlanExtras,
  type OfferPlan,
} from '@/lib/plan-offer'

import { translatorFor } from '@/lib/i18n/translator'

type PricingT = ReturnType<typeof translatorFor<'pricing'>>
type PromptT = ReturnType<typeof translatorFor<'planPrompt'>>

export function feeLabel(bps: number, locale: string): string {
  return pctLabel(bps / 100, { locale })
}

export function PricingSection({ catalog, settings, t, tPrompt, brand, featuresHref, cta, connection = false }: {
  catalog: PlanCatalog
  settings: CountrySettings
  /** `pricing` messages, in the page's locale. */
  t: PricingT
  /** `planPrompt` messages — a feature's generic name when a plan adds one the cards have no bullet wording for. */
  tPrompt: PromptT
  /** The "Pay at Hatch" brand word, in the page's locale. */
  brand: string
  featuresHref: string
  /** The page's "Try free" control (the demo/signup entry point), given the button's class. */
  cta: (className: string, label: string) => ReactNode
  /** website-features-1: the Xero / QuickBooks connection is switched on (lib/accounting/connection-shown.ts) — Pro's bullet shows only then. */
  connection?: boolean
}) {
  // native-prices (22 October 2026): our prices in the country's own form ("$49" in New Zealand); where that symbol is shared,
  // one line above the cards names the currency (lib/currencies.ts symbolShared). GB, US and IE: no line, as before.
  const money = planMoneyFormatOf(settings)
  const currencyLine = currencyLineOf(settings)
  const plans = offerPlans(catalog, settings.countryCode)
  const months = offerTrialMonths(catalog)
  const fallback = offerFallback(catalog, settings.countryCode)
  const bands = cheapestBands(plans, settings.currency)
  // world-countries-1 (31 October 2026): a country that offers ONE plan (Unlimited only, where HatchGrab may not take a platform
  // fee — plan_prices.offered). Its card is the same card, centred (landing.css .plans-single); it lists the base, what the
  // plan adds and its money bullets; the banner names the plan's price instead of "unless you choose a plan"; there is no
  // "Which plan is cheapest?" bar, since there is nothing to choose. Every country with more than one plan renders as before.
  const single = plans.length === 1 ? plans[0] : null
  const b = (c: ReactNode) => <b>{c}</b>
  const fee = (p: OfferPlan) => feeLabel(p.feeBps, settings.locale)
  const whole = (minor: number) => formatWholeAmount(minor, money)
  const soonChip = <span className="soon-inline">{t('comingSoon')}</span>
  // pricing-copy-4 (12 November 2026, Dominic; docs/pricing-copy-4-report.md): A CARD COUNTRY (its payment model offers online card
  // payments — lib/country-settings-types.ts offersOnlineCardPayments) gets the banner's "Prefer to take payment up front?" sentence,
  // Pay as you go's fee with its asterisk, Pro's asterisk and the card-fee footnote. A MONTHLY-BILLING-ONLY country gets the banner
  // without that sentence, no asterisk anywhere and no footnote. A language with no card sentence of its own carries its current
  // banner in the card keys too (languages-world-2's bases), so a card country in that language shows the current text.
  const cards = offersOnlineCardPayments(settings)
  // plans-everywhere-1 (19 November 2026, Dominic): WHERE OUR FEE IS BILLED MONTHLY (country_billing.payment_model billed_at_truck or
  // billed_online — lib/country-settings-types.ts monthlyFeeBilling), Pay as you go reads "{fee} on pre-orders, billed monthly", Pro
  // "…Then {fee}, billed monthly", and a "How you pay us here" note sits under the cards. The fee keeps its asterisk only where the
  // card-fee footnote shows (a card country: billed_online). Every other country renders exactly as before.
  // ⚠️ The note names "our fee on last month's pre-orders", so it shows only while an offered plan HAS a fee — a country that offers
  // Unlimited alone (0%) keeps the page it has today until its other plans go on sale (plan_prices.offered).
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
  // A feature's card wording (`pricing.added.<key>`), else its generic name — so a newly switched feature still shows.
  const featureWords = (f: string) => (t.has(`added.${f}` as never) ? t(`added.${f}` as never) : tPrompt(`features.${f}.name` as never))

  return (
    <>
      {months !== null && (
        <div className="trial-banner">
          <strong>{t('banner.title', { months })}</strong>
          <span>{single
            ? t.rich(cards ? 'banner.bodyOnlyCard' : 'banner.bodyOnly', { brand, fallback: single.plan.name, price: formatAmount(single.monthlyMinor, money), plan: (c: ReactNode) => <u>{c}</u> })
            : t.rich(cards ? 'banner.bodyCard' : 'banner.body', { brand, fallback: fallback.plan.name, fallbackFree: fallback.free ? 'yes' : 'no', plan: (c: ReactNode) => <u>{c}</u> })}</span>
        </div>
      )}

      {currencyLine && <p className="price-currency">{t('currencyLine', currencyLine)}</p>}
      <div className={single ? 'plans plans-single' : 'plans'}>
        {plans.map((p, i) => {
          const prev = i > 0 ? plans[i - 1] : null
          return (
            <div key={p.plan.key} className={`plan${p.highlighted ? ' hero-plan' : ''}`}>
              {p.highlighted && <span className="plan-tag">{t('card.mostTrucks')}</span>}
              <div className="plan-name">{p.plan.name}</div>
              {/* landing-mobile-tidy (Dominic, 21 October 2026): the subtitle wraps only at a SPACE — each word is held whole, so
                  "pre-orders" never breaks after its hyphen when the price sits beside it on a phone. */}
              {p.plan.subtitle && <div className="plan-who">{p.plan.subtitle.split(' ').map((w, j) => (
                <Fragment key={j}>{j > 0 && ' '}<span className="plan-word">{w}</span></Fragment>
              ))}</div>}
              {/* landing-mobile-tidy (21 October 2026): everything from the price down is ONE cell, so on a laptop the cards
                  can share their name and subtitle rows (landing.css, subgrid) and every price starts on the same line —
                  the reserved two-line subtitle height that did that job (and left the gap above the price) is gone. */}
              <div className="plan-body">
                <div className="plan-price"><span className="plan-amount">{formatAmount(p.monthlyMinor, money)}</span><span className="plan-per">{t('card.perTruckMonth')}</span></div>
                <div className="plan-fee">{feeSentence(p)}</div>
                <ul>
                  {prev === null ? (
                    <>
                      <li className="lead">{t('card.everything')}</li>
                      {baseBullets(catalog, p).map(k => <li key={k}>{t(`base.${k}` as never)}</li>)}
                      {single && singlePlanExtras(catalog, p, { connection }).map(f => (
                        <li key={f.feature}>
                          {featureWords(f.feature)}{f.comingSoon && soonChip}
                          {f.sub.map(sub => (
                            <span key={sub.feature} className="li-sub">{featureWords(sub.feature)}{sub.comingSoon && soonChip}</span>
                          ))}
                        </li>
                      ))}
                      {single && moneyBullets(p).map(m => <li key={m}>{t(`money.${m}`)}</li>)}
                    </>
                  ) : (
                    <>
                      <li className="lead">{t('card.everythingIn', { plan: prev.plan.name })}</li>
                      {addedFeatureBullets(catalog, p, prev, undefined, { connection }).map(f => (
                        <li key={f.feature}>
                          {featureWords(f.feature)}{f.comingSoon && soonChip}
                          {f.sub.map(sub => (
                            <span key={sub.feature} className="li-sub">{featureWords(sub.feature)}{sub.comingSoon && soonChip}</span>
                          ))}
                        </li>
                      ))}
                      {moneyBullets(p).map(m => <li key={m}>{t(`money.${m}`)}</li>)}
                    </>
                  )}
                </ul>
                {prev === null && <p className="plan-more"><a href={featuresHref}>{t('card.seeEvery')}</a></p>}
                {cta(p.highlighted || single ? 'btn btn-primary' : 'btn btn-ghost', t('card.tryFree'))}
              </div>
            </div>
          )
        })}
      </div>
      {/* plans-everywhere-2: a box like the trial banner (landing.css .monthly-note), not small print. */}
      {monthlyNote && <div className="monthly-note">{t.rich(monthlyNote === 'online' ? 'monthlyNote.online' : 'monthlyNote.atTruck', { b })}</div>}

      {bands.length > 0 && !single && (
        <div className="cheap-bar">
          <span className="cheap-head">
            <span className="cheap-title">{t('bar.title')}</span>
            <span className="cheap-sub">{t('bar.subtitle')}</span>
          </span>
          <span className="cheap-bands">
            {bands.length === 1
              ? <span className="cheap-band">{t.rich('bar.only', { plan: bands[0].plan.plan.name, b })}</span>
              : bands.map((band, i) => (
                <span key={band.plan.plan.key} className="cheap-band">
                  {i === 0
                    ? t.rich('bar.first', { to: whole(band.toMinor as number), plan: band.plan.plan.name, b })
                    : band.toMinor === null
                      ? t.rich('bar.last', { from: whole(band.fromMinor as number), plan: band.plan.plan.name, b })
                      : t.rich('bar.middle', { from: whole(band.fromMinor as number), to: whole(band.toMinor), plan: band.plan.plan.name, b })}
                </span>
              ))}
          </span>
        </div>
      )}

      {cards && <p className="price-note">{t('footnote', { cardFee: cardFeeOnlineLabel(settings), country: settings.shortName ?? settings.name })}</p>}
    </>
  )
}
