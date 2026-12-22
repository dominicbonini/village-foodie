// lib/card-terminals.ts — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): THE CARD TERMINAL BRANDS EACH COUNTRY CAN
// BUY, for the FAQ's "Can I keep my card machine?" ({terminal.keep} — lib/faq/live-values.ts). Pure (browser-safe).
//
// The brands and their countries are DATA (public.card_terminal_brands, migration 20261177): a brand is named only in the countries its
// row lists — "Name terminal brands only in countries where they are sold" (Dominic, the v2 wording). Each row says where its list came
// from and when it was checked. A country no row lists reads the sentence without "such as …".
// repeat-events step 0 (migration 20261179): `brand` is the row's KEY ('Zettle'); `name` is what customers read — the row's display_name
// ('PayPal Point of Sale (Zettle)'), else the brand itself.
export interface TerminalBrand { brand: string; name: string; position: number; countries: string[] }

/** The brands sold in a country, in the rows' order (position), by their display names. */
export function terminalBrandsIn(brands: readonly TerminalBrand[] | undefined, countryCode: string): string[] {
  const code = String(countryCode).toUpperCase()
  return [...(brands ?? [])].filter(b => b.countries.includes(code)).sort((a, b) => a.position - b.position).map(b => b.name || b.brand)
}

/** The rows as the database returns them, kept only when well formed. */
export function terminalBrandsOf(rows: unknown[] | null | undefined): TerminalBrand[] {
  return ((rows ?? []) as { brand?: unknown; display_name?: unknown; position?: unknown; countries?: unknown }[])
    .filter(r => typeof r.brand === 'string' && r.brand.trim() && Array.isArray(r.countries))
    .map(r => ({ brand: String(r.brand).trim(), name: (typeof r.display_name === 'string' && r.display_name.trim()) ? r.display_name.trim() : String(r.brand).trim(), position: Number(r.position) || 0, countries: (r.countries as unknown[]).map(c => String(c).toUpperCase()) }))
}
