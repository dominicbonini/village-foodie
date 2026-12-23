// lib/menu-currency.ts — demo-currency (23 December 2026, docs/demo-currency-report.md): WHICH CURRENCY A MENU IS PRICED IN,
// and what a demo does about it. PURE AND CLIENT-SAFE — no imports but the currency registry and the allergen lists;
// the server half (country list, plan prices, demand counts) is lib/menu-currency-server.ts. scripts/demo-currency.cjs
// tests every rule here.
//
// WHY: the menu reader (lib/menu-extract.ts) used to return bare numbers that were taken as the TRUCK's currency. A New
// Caledonian pizza menu ("2 200 F" = 2,200 CFP francs ≈ €18) uploaded from a French address became a euro demo showing
// €2,200 a pizza. The reader now also reports the currency the menu PRINTS (`menu_currency`) and, only when the menu
// itself names a place, a country hint; this module turns that into one decision. 🔴 PRICES ARE NEVER CONVERTED: a demo
// either moves to a country that uses the menu's currency (the numbers are then right as printed), or keeps its country
// and shows the dishes with no price (0, the reader's own "price unclear") — never a converted or 100× number.
//
// THE FRANC FAMILY. "F", "Fr", "francs" can each be the CFP franc (XPF: New Caledonia, French
// Polynesia, Wallis & Futuna), the West African CFA franc (XOF) or the Central African one (XAF); "FCFA" / "F CFA" / "CFA" only the two
// CFA francs (demo-email, open item 124). Resolved in this order
// (Dominic, 23 Dec): an explicit code on the menu → the visitor's IP country, if its currency is one of them → the menu's
// country hint, if its currency is one of them → none (uncertain; no guess). "CHF", "SFr" and "Fr." are the Swiss franc.
import { currencyInfo } from '@/lib/currencies'
import { allergenVocab, genericReplacements, type AllergenSet } from '@/lib/allergens'

/** What the menu reader returns about the menu's currency, as the model read it (lib/menu-extract.ts `menu_currency`). */
export interface MenuCurrencyRead {
  /** An ISO 4217 code ONLY when the model says the menu shows it unambiguously; else null. Checked again here. */
  code: string | null
  /** The symbol or word exactly as printed ("F", "€", "FCFP", "$"), or null when the menu shows none. */
  printed: string | null
  /** A short reason, e.g. "prices end in 'F', values 2 200–3 400". */
  evidence: string | null
  /** An ISO 3166 code only when the menu itself names a place or a dish tied to one ("Calédonienne" → NC); else null. */
  countryHint: string | null
}

export const FRANC_FAMILY = ['XPF', 'XOF', 'XAF'] as const
/** demo-email (open item 124): what "FCFA" / "F CFA" / "CFA" can mean — the two CFA francs, never XPF. */
export const CFA_FAMILY = ['XOF', 'XAF'] as const

/** How the printed symbol narrows the currency: one code for sure, a family of candidates, or nothing. */
export function classifyPrinted(printed: string | null | undefined): { explicit?: string; family?: readonly string[] } {
  const raw = String(printed ?? '').trim()
  if (!raw) return {}
  const p = raw.toUpperCase().replace(/\s+/g, ' ')
  const bare = p.replace(/[\s.]/g, '')
  // An ISO code printed on the menu is explicit, whatever it is.
  if (/^[A-Z]{3}$/.test(bare) && currencyInfo(bare)) return { explicit: bare }
  // "FCFP" / "F CFP" / "CFP" are the CFP franc's own abbreviation — only XPF writes it.
  if (bare === 'FCFP' || bare === 'CFP' || bare === 'CFPF') return { explicit: 'XPF' }
  // The Swiss franc: "CHF" (caught above), "SFr", "Fr." (with its dot, as the Swiss write it).
  if (bare === 'SFR' || /^FR\.$/.test(p)) return { explicit: 'CHF' }
  // 🔴 demo-email (23 December 2026, open item 124): "FCFA", "F CFA", "CFA", "francs CFA" are the CFA francs ONLY — West African
  // (XOF) or Central African (XAF), never the CFP franc (XPF writes "FCFP" / "CFP", above). The IP / hint order then picks between the two.
  if (/^(FCFA|CFA|CFAF|FRCFA|FRSCFA|FRANCSCFA|FRANCCFA)$/.test(bare)) return { family: CFA_FAMILY }
  // A bare franc: F, FR, FRS, FRANC(S) — any of the three.
  if (/^(F|FR|FRS|FRANCS?)$/.test(bare)) return { family: FRANC_FAMILY }
  return {}
}

export type CurrencyVia = 'explicit' | 'visitor_ip' | 'country_hint' | 'model'

export interface ResolvedMenuCurrency {
  /** The menu's currency, or null when the menu shows none or it is uncertain. */
  code: string | null
  /** How it was decided. */
  via: CurrencyVia | null
  /** A franc the order above could not narrow to one currency (the candidates are in `candidates`). */
  uncertain: boolean
  candidates: string[]
}

/**
 * The menu's currency from what the reader saw, in the order above. `currencyOf` maps a country to its truck currency
 * (menuCurrency ?? currency) — switched-on or not; null when unknown.
 */
export function resolveMenuCurrency(read: MenuCurrencyRead | null | undefined, ctx: {
  ipCountry?: string | null
  currencyOf: (country: string) => string | null
}): ResolvedMenuCurrency {
  const none: ResolvedMenuCurrency = { code: null, via: null, uncertain: false, candidates: [] }
  if (!read) return none
  const cls = classifyPrinted(read.printed)
  if (cls.explicit) return { code: cls.explicit, via: 'explicit', uncertain: false, candidates: [cls.explicit] }
  if (cls.family) {
    const fam = cls.family as readonly string[]
    const ip = upper(ctx.ipCountry)
    const ipCur = ip ? ctx.currencyOf(ip) : null
    if (ipCur && fam.includes(ipCur)) return { code: ipCur, via: 'visitor_ip', uncertain: false, candidates: [...fam] }
    const hint = upper(read.countryHint)
    const hintCur = hint ? ctx.currencyOf(hint) : null
    if (hintCur && fam.includes(hintCur)) return { code: hintCur, via: 'country_hint', uncertain: false, candidates: [...fam] }
    return { code: null, via: null, uncertain: true, candidates: [...fam] }
  }
  // No symbol we classify ourselves: the model's code, if it is a real code and not one of the ambiguous francs (a model
  // that "knows" a bare F is XPF has guessed — the family rule above is the only way to a franc).
  const code = upper(read.code)
  if (code && currencyInfo(code) && !(FRANC_FAMILY as readonly string[]).includes(code)) {
    return { code, via: 'model', uncertain: false, candidates: [code] }
  }
  return none
}

/** The middle price of the priced dishes (0-priced ones left out); null when none has a price. */
export function medianPrice(prices: number[]): number | null {
  const p = prices.filter(n => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
  if (!p.length) return null
  const m = Math.floor(p.length / 2)
  return p.length % 2 ? p[m] : (p[m - 1] + p[m]) / 2
}

/**
 * 🔴 THE "PRICE CURRENCY SUSPECT" THRESHOLD (documented in the report and the manual). A typical street-food dish in a
 * currency = a third of HatchGrab's Pro plan monthly price in the truck's country (major units) — the one price every
 * switched-on country has, already set to the local price level (FR €29 → €9.67; NC 3,490 F → 1,163 F; JP ¥1,980 → ¥660).
 * Suspect = no currency detected AND the menu's median price is above 100 × that (FR: €967; GB: £967; NC: 116,333 F).
 */
export const TYPICAL_ITEM_SHARE_OF_PRO = 1 / 3
export const SUSPECT_MULTIPLE = 100

export function typicalItemPrice(proMonthlyMajor: number | null | undefined): number | null {
  return proMonthlyMajor && proMonthlyMajor > 0 ? proMonthlyMajor * TYPICAL_ITEM_SHARE_OF_PRO : null
}

export function isPriceSuspect(median: number | null, typical: number | null): boolean {
  return median !== null && typical !== null && median > SUSPECT_MULTIPLE * typical
}

/** One switched-on country as the demo rule sees it. `demand` = HatchGrab's own data there (discovery trucks + real
 *  trucks — lib/menu-currency-server.ts). */
export interface CurrencyCountry { code: string; currency: string; demand: number }

/**
 * 🔴 WHICH COUNTRY A DEMO MOVES TO for a menu priced in `currency` (Step 3 of the brief): the visitor's IP country if it
 * uses it → the menu's country hint if it uses it → the switched-on country using it with the most demand data → the
 * first of them alphabetically. null when no switched-on country uses it.
 */
export function demoCountryForCurrency(currency: string, enabled: CurrencyCountry[], ipCountry?: string | null, countryHint?: string | null): string | null {
  const users = enabled.filter(c => c.currency === currency)
  if (!users.length) return null
  const ip = upper(ipCountry)
  if (ip && users.some(c => c.code === ip)) return ip
  const hint = upper(countryHint)
  if (hint && users.some(c => c.code === hint)) return hint
  return [...users].sort((a, b) => (b.demand - a.demand) || a.code.localeCompare(b.code))[0].code
}

export type MenuCurrencyFlag = 'currency_unusable' | 'currency_not_moved' | 'price_suspect'

/** What a check found, kept on the extraction (`menu_currency`) — Admin › Demos shows it; the import logs it. */
export interface MenuCurrencyCheck {
  read: MenuCurrencyRead | null
  resolved: ResolvedMenuCurrency
  truckCountry: string
  truckCurrency: string
  median: number | null
  typical: number | null
  suspect: boolean
  /** The menu's currency is known and is not the truck's. */
  mismatch: boolean
}

export function checkMenuCurrency(read: MenuCurrencyRead | null | undefined, ctx: {
  truckCountry: string; truckCurrency: string; ipCountry?: string | null
  currencyOf: (country: string) => string | null
  prices: number[]; proMonthlyMajor: number | null
}): MenuCurrencyCheck {
  const resolved = resolveMenuCurrency(read, ctx)
  const median = medianPrice(ctx.prices)
  const typical = typicalItemPrice(ctx.proMonthlyMajor)
  // Suspect only when NO currency was detected (the brief): a detected one is handled by the mismatch rule.
  const suspect = resolved.code === null && isPriceSuspect(median, typical)
  return {
    read: read ?? null, resolved, truckCountry: ctx.truckCountry, truckCurrency: ctx.truckCurrency,
    median, typical, suspect, mismatch: !!resolved.code && resolved.code !== ctx.truckCurrency,
  }
}

/** What the demo does: keep everything, move to `country`, or keep its country and show the dishes unpriced. */
export type DemoCurrencyPlan =
  | { action: 'keep' }
  | { action: 'move'; country: string; currency: string }
  | { action: 'unprice'; flag: MenuCurrencyFlag }

/**
 * `allowMove` is true for a NEW landing-page demo only. An outreach demo (the admin chose the prospect's country) and a
 * rebuild of an existing demo keep their country; a mismatch there is flagged and the dishes shown unpriced.
 */
export function planDemoCurrency(check: MenuCurrencyCheck, ctx: {
  allowMove: boolean; enabled: CurrencyCountry[]; ipCountry?: string | null
}): DemoCurrencyPlan {
  if (check.mismatch && check.resolved.code) {
    const target = demoCountryForCurrency(check.resolved.code, ctx.enabled, ctx.ipCountry, check.read?.countryHint)
    if (!target || !currencyInfo(check.resolved.code)) return { action: 'unprice', flag: 'currency_unusable' }
    if (!ctx.allowMove) return { action: 'unprice', flag: 'currency_not_moved' }
    return { action: 'move', country: target, currency: check.resolved.code }
  }
  if (check.suspect) return { action: 'unprice', flag: 'price_suspect' }
  return { action: 'keep' }
}

/** A dish's allergens in another country's list: a label the new list has is kept; one it names differently ("Dairy" →
 *  "Milk") becomes every label it maps to (lib/allergens.ts genericReplacements — over-warning, never under-warning); a
 *  label with no counterpart (molluscs in the Codex list) is KEPT as it was, so nothing stated on the menu is dropped. */
export function allergensIn(labels: readonly string[], to: AllergenSet | null | undefined): string[] {
  const vocab = new Set(allergenVocab(to))
  const repl = genericReplacements(to)
  const out: string[] = []
  for (const a of labels) {
    const next = vocab.has(a) ? [a] : repl[a]?.length ? repl[a] : [a]
    for (const n of next) if (!out.includes(n)) out.push(n)
  }
  return out
}

/**
 * 🔴 THE PLACE-WORD BACKSTOP for the country hint (23 Dec 2026): the menu reader may miss a place name glued into a dish
 * ("PCALEDONIENNE" — it did, on the menu that started this). Used ONLY when the reader gave no hint, and only for the
 * countries a franc could belong to (the one case where a hint decides anything). A word must name the PLACE (or its
 * people/adjective) — never a dish style that travelled ("pizza hawaïenne" says nothing about Hawaii). Accents and case
 * are ignored; the word may sit inside another word.
 */
export const PLACE_WORDS: readonly { country: string; words: readonly string[] }[] = [
  { country: 'NC', words: ['caledoni', 'noumea', 'nouvelle-caledonie'] },
  { country: 'PF', words: ['tahiti', 'polynesi', 'papeete', 'bora bora', 'moorea'] },
  { country: 'WF', words: ['wallis', 'futuna'] },
  { country: 'SN', words: ['senegal', 'dakar'] },
  { country: 'BF', words: ['burkina', 'ouagadougou'] },
  { country: 'BJ', words: ['benin', 'cotonou'] },
  { country: 'TG', words: ['togo', 'lome'] },
  { country: 'NE', words: ['niamey'] },
  { country: 'GW', words: ['bissau'] },
  { country: 'GA', words: ['gabon', 'libreville'] },
  { country: 'CF', words: ['centrafri', 'bangui'] },
  { country: 'TD', words: ['tchad', "n'djamena", 'ndjamena'] },
  { country: 'GQ', words: ['malabo'] },
]

/** The one country the menu's own words name (PLACE_WORDS), or null when none or more than one is named. */
export function placeHintOf(texts: readonly (string | null | undefined)[]): string | null {
  const hay = texts.filter(Boolean).join(' \n ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (!hay) return null
  const found = PLACE_WORDS.filter(p => p.words.some(w => {
    // short words (lome, togo, benin) only as whole words; the longer stems may sit inside a glued word
    return w.length <= 5 ? new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(hay) : hay.includes(w)
  })).map(p => p.country)
  return found.length === 1 ? found[0] : null
}

function upper(v: string | null | undefined): string | null {
  const s = String(v ?? '').trim().toUpperCase()
  return /^[A-Z]{2,3}$/.test(s) ? s : null
}
