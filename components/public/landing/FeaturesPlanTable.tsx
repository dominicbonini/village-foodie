// components/public/landing/FeaturesPlanTable.tsx — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// /features' PLAN TABLE WITH THE "NEW LOOK" SWITCH ON (site-look.ts — dev only; app/(public)/(site)/features/page.tsx picks it through
// features-look.tsx, never in production). The live table (components/pricing/PlanTable.tsx) is shared with Manage › Billing and is NOT
// edited: this file builds the same columns, cells and rows from the same data helpers (lib/plan-offer.ts, lib/feature-table.ts) and
// the same messages, with three differences:
//   • NO FREE-TRIAL COLUMN at any width (the trial column of tableColumns is left out), and a small cream note above the table instead —
//     "Your {months}-month free trial includes everything." (offerTrialMonths; landingNew.features.trialLine — no live key says it alone);
//   • ≥ 760px: the live "features" table (the same markup and classes — plan-table.css / landing.css), descriptions visible;
//   • < 760px: COMPACT ROWS (FeaturesCompactRows.tsx) — a sticky plan header ("per month", three 58px columns (Dominic, 1B) with the country's price,
//     a navy rule), one row per feature (the name with a ▾, then ✓ / — / a "Soon" pill under each plan), the description hidden until
//     the row (a real button, aria-expanded) is tapped; the section labels as now; "Tap a feature to see what it does." at the end.
// The footnotes, the monthly note and the currency line stay the page's own (unchanged). Colours: landing.css's tokens.
import { SAGE_COUNTRIES } from '@/lib/accounting/offer'   // website-features-1: the accounting-files row names Sage only where it is offered
import { Fragment, type CSSProperties, type ReactNode } from 'react'
import type { CountrySettings } from '@/lib/country-settings-types'
import { planMoneyFormatOf, offersOnlineCardPayments, monthlyFeeBilling } from '@/lib/country-settings-types'
import { formatAmount, formatWholeAmount, pctLabel } from '@/lib/money-format'
import type { PlanCatalog } from '@/lib/plans'
import { tableColumns, tableGroups, tableCell, walkUpFree, type TableColumn } from '@/lib/plan-offer'
import { noteMarker } from '@/lib/feature-table'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/planTable'
import '@/lib/i18n/catalog/planFeatures'
import '@/components/pricing/plan-table.css'   // the live table's sheet (read, not edited)
import { PlanTableHeadHeight } from '@/components/pricing/PlanTableHeadHeight'
import { FeaturesCompactRows, type CompactGroup, type CompactPlan } from './FeaturesCompactRows'
import { FEATURES_TABLE_COPY, featuresTableCopyFor, type FeaturesTableCopy } from './features-table-copy'
import s from './features-table.module.css'

// The live table's line-break chances for narrow columns (PlanTable.tsx slashBreaks / amountBreaks — module-private there, so copied
// verbatim here rather than exporting from the shared file).
const ZWSP = '​'
const slashBreaks = (x: string): string => x.replace(/\/(?=\S)/g, '/' + ZWSP)
function amountBreaks(x: string): string {
  const num = (c: string) => /[\d.,'’]/.test(c)
  const gap = (c: string) => /[   ]/.test(c)
  const currencyRun = (from: number, step: 1 | -1) => { let n = 0; for (let j = from; j >= 0 && j < x.length && !num(x[j]) && !/\s/.test(x[j]); j += step) n++; return n }
  const boundary = (a: string, b: string) => num(a) !== num(b) && /\d/.test(a + b)
  let out = x[0] ?? ''
  for (let i = 1; i < x.length; i++) {
    const a = x[i - 1], c = x[i], n = x[i + 1] ?? ''
    if (gap(c) && n && !gap(a) && !gap(n) && boundary(a, n)) out += ZWSP + (c === ' ' ? ' ' : ' ')
    else out += (!gap(a) && !gap(c) && boundary(a, c) && (num(c) ? currencyRun(i - 1, -1) : currencyRun(i, 1)) >= 2 ? ZWSP : '') + c
  }
  return out
}

// site-look-2 (Dominic, 9 Dec 2026): the trial note has no 🎁 — landing-i18n-2 (10 Dec 2026): it is the key landingNew.features.trialLine
// (the note's words without the emoji, every language), so the emoji is no longer stripped here.

/** review-fixes-1 (26 December 2026): a feature name never breaks at its hyphen ("pre-ordering", "auto-replies", "Online-Vorbestellung"):
 *  a WORD JOINER (U+2060, invisible, zero-width) after each hyphen between two letters forbids the break there, in every language, while
 *  the hyphen stays the font's own glyph (a U+2011 non-breaking hyphen is missing from many fonts). A word too long for its column can
 *  still break as a last resort (`overflow-wrap: break-word` on the name), so nothing overflows. The visible text is unchanged. */
export const keepHyphens = (text: string): string => text.replace(/(\p{L}\p{M}*)-(?=\p{L})/gu, '$1-\u2060')

export function FeaturesPlanTable({ catalog, settings, highlight, details, months, copy = FEATURES_TABLE_COPY, connection = false }: {
  catalog: PlanCatalog
  settings: CountrySettings
  highlight: string | null
  /** A description per feature row, by row id (the page's `featuresPage.detail` messages). */
  details: Record<string, string>
  /** The free trial's length in months (offerTrialMonths); no note without one. */
  months: number | null
  copy?: FeaturesTableCopy
  /** website-features-1: the Xero / QuickBooks connection is switched on (lib/accounting/connection-shown.ts) — its row shows only then. */
  connection?: boolean
}) {
  const t = translatorFor(settings.locale, 'planTable')
  const tRow = translatorFor(settings.locale, 'planFeatures')
  // landing-i18n-1 (9 Dec 2026): the note, "per month", "Soon" and the hint are landingNew.features.* in every language. The /features
  // page passes the English constant (or its pseudo-localised copy, dev ?pseudo=1): the English constant means "the page's language".
  const words: FeaturesTableCopy = JSON.stringify(copy) === JSON.stringify(FEATURES_TABLE_COPY) ? featuresTableCopyFor(settings.locale, months ?? 1) : copy
  const translated = words !== copy
  const money = planMoneyFormatOf(settings)
  // 🔴 THE ONE DIFFERENCE IN THE DATA: no free-trial column (Dominic, site-look-1 B)
  const plans = tableColumns(catalog, settings.countryCode).filter(p => !p.trial)
  const fee = (p: TableColumn) => pctLabel(p.feeBps / 100, settings)
  const whole = (minor: number) => formatWholeAmount(minor, money)
  const b = (c: ReactNode) => <b className="pt-b">{c}</b>
  const hl = (p: TableColumn) => (p.plan.key === highlight ? ' pt-hl' : '')
  const groups = tableGroups({ cards: offersOnlineCardPayments(settings), delivery: settings.deliveryOffered === true, catalog, plans, connection, sage: SAGE_COUNTRIES.includes(settings.countryCode) })
  const feeLabel = monthlyFeeBilling(settings) && plans.some(p => p.shape !== 'noFee')
    ? t('pay.feeMonthly', { mark: offersOnlineCardPayments(settings) ? '*' : '' })
    : t(offersOnlineCardPayments(settings) ? 'pay.fee' : 'pay.feeNoMark')
  const rowName = (id: string, note?: Parameters<typeof noteMarker>[0]) => (note
    ? <span>{keepHyphens(tRow(`row.${id}.name` as never))}<sup className="pt-sup">{noteMarker(note)}</sup></span>
    : keepHyphens(tRow(`row.${id}.name` as never)))
  const phoneName = (text: string, note?: Parameters<typeof noteMarker>[0]) => (note ? <span>{keepHyphens(text)}<sup className="pt-sup">{noteMarker(note)}</sup></span> : keepHyphens(text))
  // the money cells, as the live table writes them
  const included = (p: TableColumn): ReactNode => (p.shape === 'feeOnly' ? null : p.includedMinor === null ? b(t('cell.unlimited')) : <b className="pt-b pt-amt">{amountBreaks(whole(p.includedMinor))}</b>)
  const feeCell = (p: TableColumn): ReactNode => (p.shape === 'noFee' ? b(pctLabel(0, settings))
    : p.shape === 'included' ? <span className="pt-sentence">{t.rich('cell.feeAbove', { fee: fee(p), included: amountBreaks(whole(p.includedMinor as number)), b })}</span>
      : b(fee(p)))
  const walkUp = (p: TableColumn): ReactNode => (walkUpFree(catalog, p) ? b(t('cell.free')) : null)

  // ── ≥ 760px: the live "features" table, minus the trial column ──
  const soon = <span className="pt-soon">{t('cell.comingSoon')}</span>
  const none = <span className="pt-no" aria-label={t('cell.none')}>—</span>
  const yes = <span className="pt-yes" aria-label={t('cell.yes')}>✓</span>
  const val = (c: ReactNode) => <span className="pt-val">{c}</span>
  const name = (label: ReactNode, detail?: string) => <><span className="pt-name">{label}</span>{detail && <span className="pt-desc">{detail}</span>}</>
  const Row = ({ label, cells }: { label: ReactNode; cells: ReactNode[] }) => (
    <div className="pt-row" role="row">
      <div className="pt-label" role="rowheader">{label}</div>
      {cells.map((c, i) => <div key={plans[i].plan.key} className={`pt-cell${hl(plans[i])}`} role="cell">{c}</div>)}
    </div>
  )
  const Group = ({ label }: { label: string }) => (
    <div className="pt-row pt-group" role="row">
      <div className="pt-label" role="rowheader">{label}</div>
      {plans.map(p => <div key={p.plan.key} className={hl(p).trim()} role="cell" />)}
    </div>
  )
  const desk = (
    <div className="pt pt-features" role="table" style={{ '--pt-cols': `minmax(6.5rem,1fr) repeat(${plans.length}, minmax(0, var(--cmp-col)))` } as CSSProperties}>
      <PlanTableHeadHeight />
      <div className="pt-row pt-head" role="row">
        <div className="pt-col-spacer" />
        {plans.map(p => (
          <div key={p.plan.key} className={`pt-col${hl(p)}`} role="columnheader">
            <span className="pt-col-name">{p.plan.name}</span>
            <span className="pt-col-price">{slashBreaks(t('perMonth', { price: formatAmount(p.monthlyMinor, money) }))}</span>
          </div>
        ))}
      </div>
      <div className="pt-rowgroup" role="rowgroup">
        <Group label={t('group.pay')} />
        <Row label={name(keepHyphens(t('pay.included')))} cells={plans.map(p => (included(p) === null ? none : val(included(p))))} />
        <Row label={name(keepHyphens(feeLabel))} cells={plans.map(p => val(feeCell(p)))} />
        <Row label={name(keepHyphens(t('pay.walkUp')))} cells={plans.map(p => (walkUp(p) === null ? none : val(walkUp(p))))} />
      </div>
      {groups.map(g => (
        <div key={g.group} className="pt-rowgroup" role="rowgroup">
          <Group label={t(`group.${g.group}` as never)} />
          {g.rows.map(r => (
            <Row key={r.id} label={name(rowName(r.id, r.note), details[r.id])} cells={plans.map(p => {
              const c = tableCell(catalog, r, p)
              return c === 'off' ? none : c === 'soon' ? soon : yes
            })} />
          ))}
        </div>
      ))}
    </div>
  )

  // ── < 760px: compact rows (client island for the open / closed rows) ──
  const sr = (planName: string, word: string) => <span className={s.sr}>{`${planName}: ${word}`}</span>
  const cYes = (p: TableColumn) => <><span className={s.yes} aria-hidden="true">✓</span>{sr(p.plan.name, t('cell.yes'))}</>
  const cNone = (p: TableColumn) => <><span className={s.no} aria-hidden="true">—</span>{sr(p.plan.name, t('cell.none'))}</>
  // site-look-2 (Dominic, 9 Dec 2026): "Coming soon" — the live translated key the desktop table shows — not the short "Soon". A pill is at
  // most its column less 6px (~52px on a 390px phone) and a word never breaks, so where a language's "Coming soon" has a word longer than
  // 7 letters ("Próximamente", "Bientôt disponible", "Demnächst") the language's own short "Soon" is used if it is shorter, and a pill whose
  // word is still long ("Demnächst", "Binnenkort", "Hamarosan", "Незабаром") is drawn smaller (s.soonLong). English: "Coming soon".
  const longest = (text: string) => Math.max(...text.split(/\s+/).map(w => [...w].length))
  const fullSoon = t('cell.comingSoon'), shortSoon = featuresTableCopyFor(settings.locale).soon
  const soonWord = longest(fullSoon) <= 7 || longest(shortSoon) >= longest(fullSoon) ? fullSoon : shortSoon
  const soonClass = longest(soonWord) > 7 ? `${s.soon} ${s.soonLong}` : s.soon
  const cSoon = (p: TableColumn) => <><span className={soonClass} aria-hidden="true">{soonWord}</span>{sr(p.plan.name, fullSoon)}</>
  const cVal = (p: TableColumn, c: ReactNode) => (c === null ? cNone(p) : <><span className={s.sr}>{`${p.plan.name}: `}</span><span className={s.val}>{c}</span></>)
  // each cell keyed by its plan (the arrays cross to the client island as props)
  const k = (p: TableColumn, node: ReactNode) => <Fragment key={p.plan.key}>{node}</Fragment>
  const compactPlans: CompactPlan[] = plans.map(p => ({ key: p.plan.key, name: p.plan.name, price: formatAmount(p.monthlyMinor, money) }))
  const compactGroups: CompactGroup[] = [
    { key: 'pay', label: t('group.pay'), rows: [
      { id: 'pay-included', name: keepHyphens(t('pay.included')), cells: plans.map(p => k(p, cVal(p, included(p)))) },
      { id: 'pay-fee', name: keepHyphens(feeLabel), cells: plans.map(p => k(p, cVal(p, feeCell(p)))) },
      { id: 'pay-walkup', name: keepHyphens(t('pay.walkUp')), cells: plans.map(p => k(p, cVal(p, walkUp(p)))) },
    ] },
    ...groups.map(g => ({ key: g.group, label: t(`group.${g.group}` as never), rows: g.rows.map(r => ({
      // site-look-2 Decision 1B: a shorter phone name where one is set — landing-i18n-2: landingNew.features.phoneRow.<id>, every language
      id: r.id, name: words.phoneRows[r.id] ? phoneName(words.phoneRows[r.id], r.note) : rowName(r.id, r.note), detail: details[r.id] || undefined,
      cells: plans.map(p => { const c = tableCell(catalog, r, p); return k(p, c === 'off' ? cNone(p) : c === 'soon' ? cSoon(p) : cYes(p)) }),
    })) })),
  ]
  // "per month": the brief's words on an English page; elsewhere the live "{price} / month" without its price or slash ("Monat")
  const perMonth = words.perMonth

  return (
    <div className={s.root} data-features-table="new">
      {months ? <p className={s.note} dir="auto" data-features-trial-note="">{translated ? words.trialNote : words.trialNote.replace(/\{[^}]*\}/, String(months))}</p> : null}
      <div className={s.desk} data-features-desk="">{desk}</div>
      <FeaturesCompactRows plans={compactPlans} groups={compactGroups} perMonth={perMonth} hint={words.hint} className={s.compactBox} />
    </div>
  )
}
