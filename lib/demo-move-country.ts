// lib/demo-move-country.ts — demo-currency (23 December 2026, docs/demo-currency-report.md): MOVE A NEW DEMO TRUCK TO
// ANOTHER COUNTRY before its menu is committed, because the menu is priced in that country's currency (lib/menu-currency.ts
// planDemoCurrency). It rewrites exactly what lib/provision-truck.ts derived from the country — trucks.country, .currency
// (the country's menu currency) and .timezone (its default zone) — and the first van's name when that is still the old
// language's default ("Van 1" → "Camion 1"). 🔴 NOTHING IS CONVERTED: menu prices are committed afterwards, as printed.
//
// DEMO ONLY: refused for anything that is not a `demo-` truck with a demo session (the same proof lib/provision-demo.ts
// asks before clearing a demo). Called between extraction and commit, so the truck has no menu, event or order yet.
import type { SupabaseClient } from '@supabase/supabase-js'
import { getCountrySettings } from '@/lib/country-settings'
import { isDemoIdentifier } from '@/lib/demo'
import '@/lib/i18n/catalog/provisionContent'
import { translatorFor } from '@/lib/i18n/translator'
import { localeOfCountry } from '@/lib/i18n/locales'
import type { AllergenSet } from '@/lib/allergens'

export interface DemoMove { from: string; to: string; currency: string; timezone: string; allergenSet: AllergenSet; vanRenamed: boolean }

export async function moveDemoTruckCountry(supabase: SupabaseClient, truckId: string, country: string): Promise<DemoMove> {
  if (!isDemoIdentifier(truckId)) throw new Error(`Refusing to move ${truckId}: not a demo truck`)
  const { data: session } = await supabase.from('demo_sessions').select('truck_id').eq('truck_id', truckId).maybeSingle()
  if (!session) throw new Error(`Refusing to move ${truckId}: it has no demo session`)
  const { data: truck, error: readErr } = await supabase.from('trucks').select('country').eq('id', truckId).single()
  if (readErr || !truck) throw new Error(`Could not read demo ${truckId}: ${readErr?.message ?? 'missing'}`)
  const from = String(truck.country ?? '')
  const [oldC, newC] = await Promise.all([getCountrySettings(from).catch(() => null), getCountrySettings(country)])
  if (!newC.enabled) throw new Error(`Refusing to move ${truckId} to ${country}: the country is switched off`)
  const currency = newC.menuCurrency ?? newC.currency
  const { error } = await supabase.from('trucks')
    .update({ country: newC.countryCode, currency, timezone: newC.defaultTimezone }).eq('id', truckId)
  if (error) throw new Error(`Could not move demo ${truckId} to ${country}: ${error.message}`)

  // The first van's default name follows the language; a name anyone typed is left alone.
  let vanRenamed = false
  const oldName = oldC ? translatorFor(localeOfCountry(oldC), 'provisionContent')('firstVanName') : null
  const newName = translatorFor(localeOfCountry(newC), 'provisionContent')('firstVanName')
  if (oldName && newName && oldName !== newName) {
    const { data: vans } = await supabase.from('truck_vans').select('id, name').eq('truck_id', truckId)
    for (const v of (vans ?? []) as { id: string; name: string }[]) {
      if (v.name !== oldName) continue
      const { error: vErr } = await supabase.from('truck_vans').update({ name: newName }).eq('id', v.id).eq('truck_id', truckId)
      if (!vErr) vanRenamed = true
    }
  }
  return { from, to: newC.countryCode, currency, timezone: newC.defaultTimezone, allergenSet: newC.allergenSet, vanRenamed }
}
