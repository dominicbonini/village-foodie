// lib/comparison-changes.ts — website-content-v3 (22 December 2026, docs/website-content-v3-report.md): THE "CHANGES" LIST at the bottom of
// a country's comparison page (C3), built from the comparison data itself. Pure.
//
// Every stored answer is versioned: a check that finds something new writes a NEW row and marks the old one superseded
// (competitor_plans, competitor_feature_values — superseded_at). A change is two consecutive rows of one chain whose values differ:
//   • a feature: both answers are real answers — yes / partial / no. "unknown" → anything is the first research, and "not_mentioned"
//     ("Doesn't say") is no answer either way, so neither is a change (the brief: substantive changes only).
//   • a price: both monthly prices shown (not hidden, not null), in the same currency, and different.
// Only what the public page shows: the newer row is verified (by Admin or automatically, not blocked), the competitor is a column on the
// public page and the feature is a row on it. Dated by the newer row's check date (else the day it was written), newest first.
// The words are `comparison.changes.*` in the page's language, the date with the full month name (Intl).
export type ChangeKind = 'price' | 'featureYes' | 'featurePartial' | 'featureNo'
export interface ChangeLine { date: string; kind: ChangeKind; competitorId: string; featureKey?: string; plan?: string; from?: number; to?: number; currency?: string }

export interface VersionedValue { competitorId: string; featureKey: string; countryCode: string | null; value: string; checkedOn: string | null; createdAt: string; visible: boolean }
export interface VersionedPlan { competitorId: string; planName: string; currency: string; monthlyMinor: number | null; priceHidden: boolean; checkedOn: string | null; createdAt: string; visible: boolean }

const ANSWERS = new Set(['yes', 'partial', 'no'])
const dayOf = (r: { checkedOn: string | null; createdAt: string }) => (r.checkedOn && /^\d{4}-\d{2}-\d{2}$/.test(r.checkedOn) ? r.checkedOn : r.createdAt.slice(0, 10))
const byCreated = <T extends { createdAt: string }>(a: T, b: T) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)

function chains<T>(rows: T[], keyOf: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>()
  for (const r of rows) { const k = keyOf(r); const list = m.get(k); if (list) list.push(r); else m.set(k, [r]) }
  return m
}

/** The page's changes, newest first. `countryCode` — the page's country: a feature's chain is the country's own rows when it has any
 *  (the page reads the country's row first), else the rows for every country. `competitors` / `features` — what the public page shows. */
export function comparisonChanges(opts: {
  countryCode: string; values: VersionedValue[]; plans: VersionedPlan[]; competitors: ReadonlySet<string>; features: ReadonlySet<string>; limit?: number
}): ChangeLine[] {
  const out: ChangeLine[] = []
  const vals = opts.values.filter(v => opts.competitors.has(v.competitorId) && opts.features.has(v.featureKey) && (v.countryCode === null || v.countryCode === opts.countryCode))
  const perFeature = chains(vals, v => `${v.competitorId}|${v.featureKey}`)
  for (const rows of perFeature.values()) {
    const own = rows.filter(r => r.countryCode === opts.countryCode)
    const chain = (own.length ? own : rows.filter(r => r.countryCode === null)).sort(byCreated)
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1], b = chain[i]
      if (!b.visible || !ANSWERS.has(a.value) || !ANSWERS.has(b.value) || a.value === b.value) continue
      out.push({ date: dayOf(b), kind: b.value === 'yes' ? 'featureYes' : b.value === 'partial' ? 'featurePartial' : 'featureNo', competitorId: b.competitorId, featureKey: b.featureKey })
    }
  }
  const perPlan = chains(opts.plans.filter(p => opts.competitors.has(p.competitorId)), p => `${p.competitorId}|${p.planName}`)
  for (const rows of perPlan.values()) {
    const chain = rows.sort(byCreated)
    for (let i = 1; i < chain.length; i++) {
      const a = chain[i - 1], b = chain[i]
      if (!b.visible || a.priceHidden || b.priceHidden || a.monthlyMinor === null || b.monthlyMinor === null) continue
      if (a.currency !== b.currency || a.monthlyMinor === b.monthlyMinor) continue
      out.push({ date: dayOf(b), kind: 'price', competitorId: b.competitorId, plan: b.planName, from: a.monthlyMinor, to: b.monthlyMinor, currency: b.currency })
    }
  }
  out.sort((x, y) => (x.date < y.date ? 1 : x.date > y.date ? -1 : 0))
  return out.slice(0, opts.limit ?? 20)
}

/** "22 December 2026" — the full month name, in the page's language (the date is a calendar day: UTC, never shifted). */
export function changeDate(ymd: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`))
}
