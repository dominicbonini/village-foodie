// lib/geocode-cache.ts — REPEAT ADDRESS LOOKUPS ARE ANSWERED FROM A CACHE (security-tidy-1, 29 December 2026;
// docs/security-tidy-1-report.md). /api/manage/geocode asks Gemini for a place's latitude and longitude; a schedule import
// asks again for every event at the same venue. A found pin is kept in Upstash Redis for 30 days, keyed by a hash of the
// exact query the route would send (lib/address-formats.ts geocode template), so the same address is one Gemini call, not
// one per event — and a cache answer does not count against the truck's daily limit (lib/ratelimit.ts geocodeRatelimit).
// Only a FOUND pin is kept (a miss may be a typo fixed tomorrow). Server only.
//
// 🔴 FAILS OPEN BOTH WAYS. No Redis, or Redis down: a read is a miss and a write is skipped — never an error for the save.
import { createHash } from 'crypto'
import { Redis } from '@upstash/redis'

export interface GeocodeHit { lat: number; lng: number; confidence?: string | null }

export const GEOCODE_CACHE_TTL_SECONDS = 30 * 24 * 60 * 60
const PREFIX = 'hg_geo:'

let redis: Redis | null | undefined
function client(): Redis | null {
  if (redis !== undefined) return redis
  try { redis = Redis.fromEnv() } catch { redis = null }
  return redis
}

/** The cache key for one query: the query trimmed and lower-cased, hashed (no address is stored as a key). */
export function geocodeCacheKey(query: string): string {
  return PREFIX + createHash('sha256').update(query.trim().toLowerCase()).digest('hex').slice(0, 40)
}

export async function cachedGeocode(query: string): Promise<GeocodeHit | null> {
  const r = client(); if (!r) return null
  try {
    const v = await r.get<GeocodeHit | string>(geocodeCacheKey(query))
    const hit = typeof v === 'string' ? (JSON.parse(v) as GeocodeHit) : v
    return hit && typeof hit.lat === 'number' && typeof hit.lng === 'number' ? hit : null
  } catch { return null }
}

export async function rememberGeocode(query: string, hit: GeocodeHit): Promise<void> {
  if (typeof hit.lat !== 'number' || typeof hit.lng !== 'number' || !Number.isFinite(hit.lat) || !Number.isFinite(hit.lng)) return
  const r = client(); if (!r) return
  try { await r.set(geocodeCacheKey(query), { lat: hit.lat, lng: hit.lng, confidence: hit.confidence ?? null }, { ex: GEOCODE_CACHE_TTL_SECONDS }) } catch { /* fail open */ }
}
