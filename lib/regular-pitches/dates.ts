// lib/regular-pitches/dates.ts — repeat-events (22 December 2026, docs/repeat-events-build-report.md). THE DATES OF A REGULAR PITCH.
// Pure and browser-safe: the Add event preview and the server make dates with the SAME function.
//
// 🔴 CALENDAR DATES ONLY, NEVER INSTANTS. A date is 'YYYY-MM-DD' and the times are the truck's wall clock ('17:00'), exactly as
// truck_events stores them (event_date date, start_time time). Arithmetic runs on UTC midnights, where every day is 24 hours, so a clock
// change can never move a date or a time: a 22:00–01:00 pitch on the night the clocks change is the same Saturday at the same wall times
// (spec: "Times are local wall-clock time in the truck's country, also across clock changes"). "Today" is the caller's — always the
// truck's today in its own zone (getLocalDateInTz), never the server's.

export type RepeatKind = 'weekly' | 'monthly'
/** ISO weekday: 1 = Monday … 7 = Sunday. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7
/** 1st–4th, or -1 = the last of the month. */
export type MonthlyNth = 1 | 2 | 3 | 4 | -1

export interface PitchRule {
  first_date: string
  repeat_kind: RepeatKind
  /** weekly: every 1–4 weeks. */
  interval_weeks: number
  /** weekly: the ISO weekdays. */
  days: number[]
  monthly_nth: number | null
  monthly_weekday: number | null
  /** null = no end date. */
  end_date: string | null
  skip_dates: string[]
}

/** How far ahead a pitch with no end date is kept: 12 weeks (spec). */
export const TOP_UP_DAYS = 84

const DAY_MS = 86_400_000
const parse = (ymd: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd)
  if (!m) throw new Error(`not a date: ${ymd}`)
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}
const fmt = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

export const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fmt(parse(s)) === s
export const addDays = (ymd: string, n: number): string => fmt(parse(ymd) + n * DAY_MS)
export const daysBetween = (a: string, b: string): number => Math.round((parse(b) - parse(a)) / DAY_MS)
/** ISO weekday of a date (1 = Monday). */
export const isoWeekday = (ymd: string): IsoWeekday => (((new Date(parse(ymd)).getUTCDay() + 6) % 7) + 1) as IsoWeekday
/** Which of the month's weekdays this is: 1–4 (a 5th counts as "last" only), and whether it is the last one. */
export function nthOfMonth(ymd: string): { nth: number; last: boolean } {
  const d = new Date(parse(ymd))
  const day = d.getUTCDate()
  const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  return { nth: Math.ceil(day / 7), last: day + 7 > daysInMonth }
}

/** The `nth` (or last) ISO `weekday` of the month `y`-`m0` (0-based month), or null (a 5th never exists here — 1–4 always do). */
function nthWeekdayOf(y: number, m0: number, nth: number, weekday: number): string | null {
  if (nth === -1) {
    const last = Date.UTC(y, m0 + 1, 0)
    const wd = ((new Date(last).getUTCDay() + 6) % 7) + 1
    return fmt(last - ((wd - weekday + 7) % 7) * DAY_MS)
  }
  const first = Date.UTC(y, m0, 1)
  const wd = ((new Date(first).getUTCDay() + 6) % 7) + 1
  const ms = first + (((weekday - wd + 7) % 7) + (nth - 1) * 7) * DAY_MS
  return new Date(ms).getUTCMonth() === m0 ? fmt(ms) : null
}

/**
 * Every date of the rule in [from, to] (inclusive), oldest first: never before first_date, never after end_date, never a skipped date.
 * `from`/`to` are where the caller wants dates (e.g. the truck's today … today + 84 days); they never widen the rule.
 */
export function pitchDates(rule: PitchRule, from: string, to: string): string[] {
  const lo = Math.max(parse(rule.first_date), parse(from))
  let hi = parse(to)
  if (rule.end_date) hi = Math.min(hi, parse(rule.end_date))
  if (hi < lo) return []
  const skip = new Set(rule.skip_dates)
  const out: string[] = []
  if (rule.repeat_kind === 'weekly') {
    const n = Math.min(4, Math.max(1, Math.round(rule.interval_weeks || 1)))
    const days = new Set(rule.days.filter(d => d >= 1 && d <= 7))
    if (!days.size) return []
    // The weeks count from the Monday of first_date's week: every n-th week from there.
    const anchorMonday = parse(rule.first_date) - (isoWeekday(rule.first_date) - 1) * DAY_MS
    for (let ms = lo; ms <= hi; ms += DAY_MS) {
      const ymd = fmt(ms)
      if (!days.has(isoWeekday(ymd))) continue
      const week = Math.floor((ms - anchorMonday) / (7 * DAY_MS))
      if (week % n !== 0) continue
      if (!skip.has(ymd)) out.push(ymd)
    }
    return out
  }
  const nth = rule.monthly_nth, weekday = rule.monthly_weekday
  if (nth == null || weekday == null) return []
  const start = new Date(lo), end = new Date(hi)
  for (let y = start.getUTCFullYear(), m = start.getUTCMonth(); y < end.getUTCFullYear() || (y === end.getUTCFullYear() && m <= end.getUTCMonth()); m === 11 ? (y++, m = 0) : m++) {
    const ymd = nthWeekdayOf(y, m, nth, weekday)
    if (!ymd) continue
    const ms = parse(ymd)
    if (ms < lo || ms > hi || skip.has(ymd)) continue
    out.push(ymd)
  }
  return out
}

/** Does `ymd` belong to the rule (ignoring skipped dates and the end date)? — "Add this date back" checks this. */
export function isPitchDate(rule: PitchRule, ymd: string): boolean {
  return pitchDates({ ...rule, skip_dates: [], end_date: null }, ymd, ymd).length === 1
}
