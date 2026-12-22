// lib/regular-pitches/label.ts — repeat-events (22 December 2026, docs/repeat-events-build-report.md). A regular pitch's days in words.
// Pure. The day names come from Intl in the truck's locale ("Tue", "Dienstag"); the sentence around them from messages
// (regularPitches.tag.* / summary.*), so every language words "every 2 weeks" and "1st Saturday" its own way.
// ⛔ Never the word "series" (the spec): an operator has "a regular pitch".
import { intlDateLocale } from '@/lib/time-utils'
import type { PitchRule } from '@/lib/regular-pitches/dates'

export type LabelT = (key: string, params?: Record<string, string | number>) => string
type LabelRule = Pick<PitchRule, 'repeat_kind' | 'interval_weeks' | 'days' | 'monthly_nth' | 'monthly_weekday'>

/** ISO weekday (1 = Monday … 7 = Sunday) as the locale names it. 4 January 2027 is a Monday. */
export function weekdayName(iso: number, locale: string, width: 'short' | 'long'): string {
  const d = new Date(Date.UTC(2027, 0, 3 + iso))
  return d.toLocaleDateString(intlDateLocale(locale), { weekday: width, timeZone: 'UTC' })
}

/** "Tue and Thu", "Mon, Wed and Fri" — the locale's own list. */
export function dayList(days: number[], locale: string, width: 'short' | 'long'): string {
  const names = [...days].sort((a, b) => a - b).map(d => weekdayName(d, locale, width))
  try { return new Intl.ListFormat(intlDateLocale(locale), { style: 'long', type: 'conjunction' }).format(names) }
  catch { return names.join(', ') }
}

/** The ICU select value for the monthly week: first … fourth, or last. */
export const nthWord = (n: number | null): string => ({ 1: 'first', 2: 'second', 3: 'third', 4: 'fourth' } as Record<number, string>)[n ?? -1] ?? 'last'

/** The Events list tag: "Regular pitch · Tue and Thu", "Regular pitch · every 2 weeks · Sat", "Regular pitch · 1st Sat". */
export function pitchLabel(rule: LabelRule, locale: string, t: LabelT): string {
  if (rule.repeat_kind === 'monthly') return t('tag.monthly', { nth: nthWord(rule.monthly_nth), day: weekdayName(rule.monthly_weekday ?? 1, locale, 'short') })
  const days = dayList(rule.days ?? [], locale, 'short')
  return (rule.interval_weeks ?? 1) > 1 ? t('tag.everyN', { n: rule.interval_weeks, days }) : t('tag.weekly', { days })
}

/** The longer form, for the preview and the pitch card: "Every Tuesday and Thursday", "The last Friday of every month". */
export function pitchSummary(rule: LabelRule, locale: string, t: LabelT): string {
  if (rule.repeat_kind === 'monthly') return t('summary.monthly', { nth: nthWord(rule.monthly_nth), day: weekdayName(rule.monthly_weekday ?? 1, locale, 'long') })
  const days = dayList(rule.days ?? [], locale, 'long')
  return (rule.interval_weeks ?? 1) > 1 ? t('summary.everyN', { n: rule.interval_weeks, days }) : t('summary.weekly', { days })
}
