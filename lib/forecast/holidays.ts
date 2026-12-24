// lib/forecast/holidays.ts — forecast-ui-1 (24 December 2026). IS A MARKET ON A PUBLIC HOLIDAY IN THE TRUCK'S COUNTRY? Offline: the national
// public holidays of every switched-on country for 2025–2028, generated once from the python `holidays` package (MIT licence) by
// scripts/forecast-holidays-gen.py into holidays-data.json. No external API. RECORDED AND SHOWN ONLY — the forecast's arithmetic does not use
// it yet (Dominic). Regional holidays (e.g. England's Easter Monday, which the UK as a whole doesn't share) are not included.
// Server-only (the data file is ~400 KB): imported by lib/forecast/outlook.ts and lib/forecast/snapshots.ts, never by a client component.
import data from './holidays-data.json'

type HolidayData = { years: [number, number]; countries: Record<string, Record<string, string>> }
const D = data as unknown as HolidayData

/** The holiday's name (English where the source has it), or null. Null too when the country or year isn't covered — see holidayCovered. */
export function publicHoliday(countryCode: string | null | undefined, date: string): string | null {
  if (!countryCode) return null
  return D.countries[countryCode.toUpperCase()]?.[date] ?? null
}
/** Whether the data covers this country and year (so "no holiday" is a real answer, not "unknown"). */
export function holidayCovered(countryCode: string | null | undefined, date: string): boolean {
  const y = Number(date.slice(0, 4))
  return !!countryCode && !!D.countries[countryCode.toUpperCase()] && y >= D.years[0] && y <= D.years[1]
}
