// lib/location-banner-log.ts — country-detection (23 December 2026): the one line app/api/location-banner logs when the location strip is shown.
// Pure, client-safe; country codes and the rule letter only — never anything about the visitor.
import { cleanCountry } from '@/lib/timezone-country'

/** Pure, for the harness: the body as the strip sends it → what is logged, or null. */
export function locationBannerLogLine(raw: string): string | null {
  if (typeof raw !== 'string' || raw.length > 200) return null
  let v: unknown
  try { v = JSON.parse(raw) } catch { return null }
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const page = cleanCountry(o.page), to = cleanCountry(o.to)
  const rule = o.rule === 'c' || o.rule === 'd' ? o.rule : null
  if (!page || !to || !rule || page === to) return null
  return `[location-banner] shown rule=${rule} page=${page} suggested=${to}`
}

