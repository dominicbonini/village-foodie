// lib/menu-currency-server.ts — demo-currency (23 December 2026): the SERVER half of lib/menu-currency.ts. It reads what
// the pure rules need — the countries and their truck currencies, the Pro plan price of the truck's country (the
// "typical dish" yardstick) and HatchGrab's demand counts — and runs the check on an extraction. SERVER-ONLY. Never throws:
// a check that cannot read its data answers "no currency detected, not suspect", which is exactly the behaviour before
// this existed.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { listCountrySettingsCached } from '@/lib/country-settings'
import { toMajor } from '@/lib/money-format'
import {
  checkMenuCurrency, planDemoCurrency, type CurrencyCountry, type DemoCurrencyPlan, type MenuCurrencyCheck,
} from '@/lib/menu-currency'
import type { MenuExtraction } from '@/lib/menu-extract'

/** The plan whose monthly price is the yardstick (lib/menu-currency.ts TYPICAL_ITEM_SHARE_OF_PRO). */
const YARDSTICK_PLAN = 'pro'

/** Every country's truck currency (menuCurrency ?? currency), and the switched-on ones (demand 0 — planDemoCurrencyFor
 *  reads the counts only when a move must choose among several countries). */
async function countries(): Promise<{ currencyOf: (c: string) => string | null; enabled: CurrencyCountry[] }> {
  const all = await listCountrySettingsCached().catch(() => [])
  const cur = new Map(all.map(c => [c.countryCode, c.menuCurrency ?? c.currency]))
  return {
    currencyOf: (c: string) => cur.get(c.toUpperCase()) ?? null,
    enabled: all.filter(c => c.enabled).map(c => ({ code: c.countryCode, currency: c.menuCurrency ?? c.currency, demand: 0 })),
  }
}

/** "HatchGrab demand data" for the given countries: the trucks HatchGrab knows there — discovery trucks found there plus
 *  real (non-demo) trucks. Best-effort: 0 when unreadable, and the alphabetical tie-break decides. */
async function demandOf(supabase: SupabaseClient, codes: string[]): Promise<Map<string, number>> {
  const out = new Map(codes.map(c => [c, 0]))
  if (!codes.length) return out
  try {
    const [disc, real] = await Promise.all([
      supabase.from('discovery_trucks').select('country').in('country', codes).limit(50_000),
      supabase.from('trucks').select('id, country').in('country', codes).not('id', 'like', 'demo-%').limit(50_000),
    ])
    for (const r of ((disc.data ?? []) as { country: string }[])) out.set(r.country, (out.get(r.country) ?? 0) + 1)
    for (const r of ((real.data ?? []) as { country: string }[])) out.set(r.country, (out.get(r.country) ?? 0) + 1)
  } catch { /* 0 for all: the alphabetical tie-break decides */ }
  return out
}

/** The Pro plan's monthly price in the country, in major units of its currency; null when there is none. */
async function proMonthlyMajor(supabase: SupabaseClient, country: string, currency: string): Promise<number | null> {
  try {
    const { data } = await supabase.from('plan_prices').select('monthly_minor')
      .eq('country_code', country).eq('plan_key', YARDSTICK_PLAN).maybeSingle()
    const minor = Number((data as { monthly_minor?: unknown } | null)?.monthly_minor)
    return Number.isFinite(minor) && minor > 0 ? toMajor(minor, currency) : null
  } catch { return null }
}

/** Run the currency check on an extraction for a truck. `ipCountry` = x-vercel-ip-country (null on localhost). */
export async function checkExtractionCurrency(supabase: SupabaseClient, extraction: Pick<MenuExtraction, 'items' | 'menu_currency_read'>, truck: {
  country: string; currency: string
}, ipCountry?: string | null): Promise<MenuCurrencyCheck> {
  const { currencyOf } = await countries()
  return checkMenuCurrency(extraction.menu_currency_read ?? null, {
    truckCountry: truck.country, truckCurrency: truck.currency, ipCountry, currencyOf,
    prices: extraction.items.map(i => Number(i.price) || 0),
    proMonthlyMajor: await proMonthlyMajor(supabase, truck.country, truck.currency),
  })
}

/** The demo's plan for a check (lib/menu-currency.ts planDemoCurrency), with the demand counts read only when a move
 *  has to choose among several countries. */
export async function planDemoCurrencyFor(supabase: SupabaseClient, check: MenuCurrencyCheck, opts: {
  allowMove: boolean; ipCountry?: string | null
}): Promise<DemoCurrencyPlan> {
  const { enabled } = await countries()
  const code = check.resolved.code
  const users = code ? enabled.filter(c => c.currency === code).map(c => c.code) : []
  const demand = users.length > 1 ? await demandOf(supabase, users) : new Map<string, number>()
  return planDemoCurrency(check, {
    allowMove: opts.allowMove, ipCountry: opts.ipCountry,
    enabled: enabled.map(c => ({ ...c, demand: demand.get(c.code) ?? 0 })),
  })
}

/** One line for the logs and Admin: what was found and what was done. */
export function describeCurrencyCheck(check: MenuCurrencyCheck, plan?: DemoCurrencyPlan): string {
  const r = check.resolved
  const found = r.code ? `menu in ${r.code} (${r.via})` : r.uncertain ? `franc, uncertain (${r.candidates.join('/')})` : 'no currency detected'
  const printed = check.read?.printed ? ` printed "${check.read.printed}"` : ''
  const hint = check.read?.countryHint ? ` hint ${check.read.countryHint}` : ''
  const ev = check.read?.evidence ? ` — ${check.read.evidence}` : ''
  const truck = ` · truck ${check.truckCountry}/${check.truckCurrency}`
  const med = check.median !== null ? ` · median ${check.median}${check.typical ? ` vs typical ${Math.round(check.typical * 100) / 100}` : ''}` : ''
  const sus = check.suspect ? ' · PRICE CURRENCY SUSPECT' : ''
  const act = !plan ? '' : plan.action === 'move' ? ` → moved to ${plan.country} (${plan.currency})` : plan.action === 'unprice' ? ` → kept, shown unpriced (${plan.flag})` : ' → kept'
  return `${found}${printed}${hint}${ev}${truck}${med}${sus}${act}`
}
