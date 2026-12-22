// lib/comparison-changes-server.ts — website-content-v3 (22 December 2026): the version chains lib/comparison-changes.ts reads, for one
// country's competitors — every row, superseded ones included (the page's own read keeps only the current rows). Never throws: a failed
// read is an empty list, and the page shows no "Changes" section.
import 'server-only'
import type { VersionedPlan, VersionedValue } from '@/lib/comparison-changes'

const visibleOf = (r: Record<string, unknown>) => (r.verified_at != null || r.auto_verified_at != null) && r.auto_blocked !== true

export async function comparisonVersions(countryCode: string, competitorIds: string[]): Promise<{ values: VersionedValue[]; plans: VersionedPlan[] }> {
  if (!competitorIds.length) return { values: [], plans: [] }
  try {
    const db = (await import('@/lib/supabase')).supabase
    const [v, p] = await Promise.all([
      db.from('competitor_feature_values').select('competitor_id, feature_key, country_code, value, checked_on, created_at, verified_at, auto_verified_at, auto_blocked')
        .in('competitor_id', competitorIds).or(`country_code.is.null,country_code.eq.${countryCode}`).limit(20000),
      db.from('competitor_plans').select('competitor_id, plan_name, currency, monthly_minor, price_hidden, checked_on, created_at, verified_at, auto_verified_at, auto_blocked')
        .in('competitor_id', competitorIds).eq('country_code', countryCode).limit(5000),
    ])
    if (v.error || p.error) { console.error('[comparison] changes could not be read:', (v.error ?? p.error)?.message); return { values: [], plans: [] } }
    return {
      values: (v.data ?? []).map(r => ({ competitorId: String(r.competitor_id), featureKey: String(r.feature_key), countryCode: r.country_code ?? null, value: String(r.value),
        checkedOn: r.checked_on ?? null, createdAt: String(r.created_at), visible: visibleOf(r) })),
      plans: (p.data ?? []).map(r => ({ competitorId: String(r.competitor_id), planName: String(r.plan_name), currency: String(r.currency).trim(),
        monthlyMinor: typeof r.monthly_minor === 'number' ? r.monthly_minor : null, priceHidden: r.price_hidden === true, checkedOn: r.checked_on ?? null,
        createdAt: String(r.created_at), visible: visibleOf(r) })),
    }
  } catch (e) {
    console.error('[comparison] changes could not be read:', e instanceof Error ? e.message : e)
    return { values: [], plans: [] }
  }
}
