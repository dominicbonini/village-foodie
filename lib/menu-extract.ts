// lib/menu-extract.ts
// The AI menu importer's CORE — extracted (V9.x) from app/api/manage/process-menu/route.ts, which is now a
// thin auth-and-shape wrapper around it.
//
// WHY: the demo provisioner runs server-side and needs to import a menu. The alternative was a self-fetch
// from one Next route to another, which this codebase has NO precedent for (every NEXT_PUBLIC_HATCHGRAB_URL
// use builds a link for an email, never an API call) and which would add absolute-URL resolution in
// serverless plus a second cold start on the demo's latency-critical path. Extraction is cheaper and
// honest: nothing here was ever HTTP-specific except reading the token and the form body.
//
// The PROMPT below is lifted BYTE-FOR-BYTE from the route. It is heavily tuned (variant collapsing, the
// anti-over-merge guard, allergens-are-stated-data-only). Do not tidy it — behaviour changes silently and
// only surfaces as a worse import weeks later.
// demo-currency (23 December 2026, Dominic's brief): the ONE deliberate addition since — the "PRICES AS PRINTED",
// "menu_currency", "country_hint", glued-name and section-heading rules after "If price is unclear or missing, use 0",
// and the two top-level keys in the response format. Nothing else in the prompt changed.

// US readiness (D35): the truck's country's allergen list (absent ⇒ the UK 14, byte-identical).
import { menuExtractAllergenLines, menuExtractAllergenExample, localiseExampleAllergens, type AllergenSet } from '@/lib/allergens'
import type { SupabaseClient } from '@supabase/supabase-js'
import { currencySymbol, type MoneyFormat } from '@/lib/money-format'
// menu-import-pages-1: up to 3 pages in ONE extraction; the same dish twice becomes one item; categories go under the
// truck's existing ones (lib/menu-match.ts).
import { canonicaliseCategories, mergeRepeatedDishes } from '@/lib/menu-match'
// demo-currency (23 December 2026): the menu's own currency as printed, and a country hint (lib/menu-currency.ts).
import { placeHintOf, type MenuCurrencyRead, type MenuCurrencyCheck, type DemoCurrencyPlan } from '@/lib/menu-currency'

/** 🔴 The standard menu categories, each with a CODE ID (Language Phase 0, 14 October 2026). The value is the
 *  category NAME the importer writes into a truck's menu (stored data, in this order); code that needs to
 *  recognise one (lib/demo-assumptions.ts) names it by id, never by its English words. */
export const STANDARD_CATEGORY = {
  starters: 'Starters', mains: 'Mains', burgers: 'Burgers', pizza: 'Pizza', wrapsSandwiches: 'Wraps & Sandwiches',
  sides: 'Sides', dipsSauces: 'Dips & Sauces', desserts: 'Desserts', drinks: 'Drinks', kidsMenu: 'Kids Menu',
  specials: 'Specials', other: 'Other',
} as const
export type StandardCategoryId = keyof typeof STANDARD_CATEGORY

export const STANDARD_CATEGORIES: string[] = Object.values(STANDARD_CATEGORY)


export interface ExtractedOption { name: string; price: number; allergens: string[]; dietary: string[] }

export interface ExtractedGroup {
  name: string
  options: ExtractedOption[]
  isRequired: boolean
  singleSelect: boolean
  _inferredFromVariants: boolean
}

export interface ExtractedItem {
  name: string
  description?: string | null
  price: number
  price_missing: boolean
  category: string
  allergens: string[]
  dietary: string[]
  spiciness: number | null
  modifierGroups?: ExtractedGroup[]
  [k: string]: unknown
}

export interface MenuExtraction {
  categories: string[]
  items: ExtractedItem[]
  existing_categories: string[]
  /** allergen-kitchen-1 (13 November 2026): the menu's "may contain" / traces / "prepared in a kitchen that…" allergens, ONE
   *  menu-level list — never put into a dish's allergens. The import adds them to the truck's kitchen list at commit
   *  (trucks.allergen_kitchen_extra). The extractor always sets it (empty when the menu has no such note); a hand-built extraction
   *  (the demo's fallback) may leave it out. */
  may_contain?: string[]
  /** menu-import-pages-1: the dishes already on the truck's menu when the extraction ran (id, name, category name,
   *  price) — Manage's review leaves out an extracted dish that matches one (lib/menu-match.ts findExistingDish).
   *  [] for a truck with no menu (a demo). Absent on a hand-built or stored older extraction. */
  existing_items?: { id: string; name: string; category: string; price: number }[]
  /** menu-import-pages-1: how many repeated dishes (the same dish on two pages) were folded into one. */
  repeats_merged?: number
  /** demo-currency (23 December 2026): the currency the MENU prints and the country hint, as the model read them
   *  (lib/menu-currency.ts MenuCurrencyRead). The extractor always sets it (all null when the menu shows nothing); a
   *  hand-built or older stored extraction has none. 🔴 The prices are never converted: this only says what they are in. */
  menu_currency_read?: MenuCurrencyRead
  /** demo-currency: what the demo provisioner decided from it (lib/menu-currency-server.ts) — kept on the stored demo
   *  extraction for Admin › Demos. Absent on a Manage import (which only logs a mismatch). */
  menu_currency?: { check: MenuCurrencyCheck; plan: DemoCurrencyPlan; note: string; at: string }
}

/** Raised when the model could not be reached or returned something unparseable. Language Phase 1d: it carries the
 *  refusal's code (`errorsManage`) — app/api/manage/process-menu sends `{ error, code, params }` from it; `message` stays
 *  the en-GB sentence for the demo provisioner and the logs. */
export class MenuExtractionError extends Error {
  constructor(message: string, readonly code: 'ai_failed' | 'menu_failed' = 'menu_failed') { super(message); this.name = 'MenuExtractionError' }
}

/**
 * Run the AI menu importer against a truck. Reads the truck's EXISTING menu for prompt context — a fresh
 * demo truck has none, so that block drops out automatically, which is exactly why the demo needs no
 * importer changes. Writes NOTHING: extraction only; commit is a separate, explicit step.
 */
export async function extractMenu(
  supabase: SupabaseClient,
  /** 🔴 `money` is the TRUCK's format (lib/money-server moneyFormatForTruck): the prompt's worked examples
   *  are written in its symbol, so a US menu is described in dollars. GB text is unchanged. */
  truck: { id: string; name: string; money: MoneyFormat; allergenSet?: AllergenSet },
  /** menu-import-pages-1: `files` = the pages of one menu, in order (up to 3 pages, checked by the route —
   *  lib/menu-pages-server.ts). `file` = one page, as before. */
  input: { file?: File | null; files?: File[] | null; text?: string | null },
): Promise<MenuExtraction> {
  const S = currencySymbol(truck.money)
  const files: File[] = (input.files && input.files.length ? input.files : input.file ? [input.file] : []).filter(Boolean)
  const text = input.text ?? null

  const { data: existingCats } = await supabase
    .from('menu_categories')
    .select('id, name')
    .eq('truck_id', truck.id)
    .eq('is_active', true)

  const existingCatNames = (existingCats || []).map(c => c.name)
  const allCategoryOptions = [
    ...existingCatNames,
    ...STANDARD_CATEGORIES.filter(c => !existingCatNames.includes(c)),
  ]

  // EXISTING-MENU CONTEXT (Stage 1) — fetch the operator's current items + modifier groups so the
  // model groups variants the way THIS operator already structures their menu (reuse an existing
  // group name; respect dishes they already keep separate). Prompt context only — no ML/training.
  const catNameById: Record<string, string> = {}
  ;(existingCats || []).forEach(c => { catNameById[c.id] = c.name })

  const { data: existingItems } = await supabase
    .from('menu_items_db')
    .select('id, name, category_id, price')
    .eq('truck_id', truck.id)
    .eq('is_active', true)

  const { data: existingGroups } = await supabase
    .from('modifier_groups')
    .select('id, name, is_required, min_choices, max_choices')
    .eq('truck_id', truck.id)

  const { data: existingOptions } = await supabase
    .from('modifier_options')
    .select('name, group_id')
    .in('group_id', (existingGroups || []).map(g => g.id).length ? (existingGroups || []).map(g => g.id) : ['none'])

  // Compact, human-readable summaries for the prompt (kept small — names only).
  const existingItemsSummary = (existingItems || [])
    .map(i => `${i.name}${catNameById[i.category_id as string] ? ` (${catNameById[i.category_id as string]})` : ''}`)
    .join(', ')
  const existingGroupsSummary = (existingGroups || [])
    .map(g => {
      const opts = (existingOptions || []).filter(o => o.group_id === g.id).map(o => o.name)
      return `${g.name}: ${opts.join('/') || '(no options yet)'}`
    })
    .join('; ')

  const prompt = `You are a menu digitisation assistant for a food truck called "${truck.name}".

Extract all menu items from the content provided.

Available categories (use these exactly, pick the best fit):
${allCategoryOptions.map(c => `- ${c}`).join('\n')}

Rules:
- Use existing category names when they match
- Each item needs: name, price (number, no currency symbol), category
- description: the dish description ONLY — do NOT include allergen labels, dietary info, or "Contains/May contain" text in the description
- allergens: extract any STATED allergen labels as a separate array (e.g. ${menuExtractAllergenExample(truck.allergenSet)})
${menuExtractAllergenLines(truck.allergenSet)}
- ALLERGENS ARE STATED-DATA ONLY (same discipline as spiciness below — do NOT guess): a dish's allergens are ONLY
  the allergens the source menu states the dish CONTAINS — an explicit label ('GF', 'VG', 'contains nuts', 'N'), a
  listed ingredient that is itself an allergen, or an allergen / "contains" note. NEVER infer an allergen from the
  dish NAME alone or from what a dish "probably" contains. If there is NO stated allergen data for an item, leave
  its allergens array EMPTY — do not guess.
- "MAY CONTAIN" IS NEVER A DISH ALLERGEN: a "may contain" / "may contain traces of" / "prepared in a kitchen that
  handles…" / "made in an environment with…" note — whether it is printed on one dish or for the whole menu — must
  NOT go into ANY dish's allergens. Put the allergen names it mentions (same vocabulary) in the ONE top-level
  "may_contain" list instead (empty when the menu has no such note).
- dietary: extract dietary preference labels as a separate array (e.g. ["Vegetarian", "Vegan", "Halal", "Kosher"])
- spiciness: a BEST-EFFORT integer heat rating from 1 to 3, ONLY when there's a clear signal.
  Chili emoji: one chili (e.g. 🌶) = 1, two = 2, three = 3.
  Wording: "mild" = 1; "medium" = 2; "hot"/"very spicy"/"extra hot" = 3; "spice level N" = N (clamp to 1-3).
  If there is NO clear spice signal, OMIT the field (or set it null) — do NOT guess. Most items have no spiciness.
- If price is unclear or missing, use 0
- PRICES AS PRINTED — NEVER CONVERT: return each price exactly as the menu writes it. Thousands are often grouped with a
  space, a narrow space, a dot or a comma: "2 200" = 2200, "12 500" = 12500; in a currency with no decimals (a franc,
  yen, won, rupiah…) "2.200" or "2,200" = 2200. A decimal comma is a decimal: "9,50" = 9.50. Ignore stray dashes, dots
  or leaders before or after a price ("—2 200 F", "origan—-2 500 F" → 2200 and 2500). NEVER convert a price from one
  currency to another and never rescale it to suit the truck — the number printed on the menu is the number you return.
- "menu_currency" (top level): the currency the MENU ITSELF prints, as { "code", "printed", "evidence" }:
  • "printed": the currency symbol or word exactly as printed beside the prices ("F", "€", "FCFP", "$", "kr"), or null
    when the menu shows none;
  • "code": an ISO 4217 code ONLY when the menu shows it unambiguously ("€" → "EUR", "£" → "GBP", "XPF"/"FCFP"/"CFP" →
    "XPF", "CHF"/"SFr."/"Fr." → "CHF"). A bare franc — "F", "Fr", "francs" — can be the CFP, West African or Central
    African franc: set "code" null and put the symbol in "printed". "FCFA", "F CFA" and "CFA" are the West or Central
    African franc only (XOF or XAF), never the CFP franc: set "code" null and put the symbol in "printed". A shared symbol on its own
    ("$", "kr") is also null. No currency shown: both null;
  • "evidence": one short phrase saying what you saw, e.g. "prices end in 'F', values 2 200–3 400".
- "country_hint" (top level): an ISO 3166 country code ONLY when the menu itself names a place, or a dish clearly tied to
  one place ("Calédonienne" → "NC", "Tahitienne" → "PF"); otherwise null. The word may be part of a dish name, even glued
  to another letter ("PCALEDONIENNE", "La Tahitienne") — it still counts. Never guess a country from the language alone.
- NAMES GLUED TO DESCRIPTIONS: when a dish name runs straight into its description ("MARGHARITACoulis de Tomate ;
  mozzarella…"), split it — name "Margharita", description "Coulis de Tomate ; mozzarella…".
- SECTION HEADINGS: a line with a name but no price that introduces the dishes after it ("PIZZA CREME") is a SECTION
  HEADING, not an item — never return it as an item and never add it to a dish's name.
- Group items logically — don't create more than 8 categories
- Return ONLY valid JSON, no markdown

MODIFIER GROUPS (options/variants) — each item MAY carry an optional "modifierGroups" array:
- VARIANT COLLAPSING (be EAGER): when the SAME base dish is listed multiple times differing ONLY by
  one varying axis (protein/size/etc.), COLLAPSE them into ONE item using the base name, plus a
  modifierGroup of the varying options. Each option price is the DELTA above the base (cheapest)
  price. Mark these groups "_inferredFromVariants": true.
  - DETERMINISTIC RULE (always apply): if two or more items share an IDENTICAL base-name prefix and
    the ONLY difference is a single trailing/embedded PROTEIN or SIZE token, ALWAYS collapse them into
    ONE item with a choice group — REGARDLESS of whether the prices are equal or differ.
    • Protein tokens: Beef, Chicken, Prawn, Prawns, Duck, Veg, Vegetable, Vegetarian, Tofu, Lamb,
      Pork, Fish, Salmon, Paneer, Halloumi, Mushroom, King Prawn.
    • Size tokens: Small, Regular, Medium, Large, Sm, Reg, Lg.
  - ANTI-OVER-MERGE GUARD (sharpened): do NOT collapse items whose differing token is NOT a protein
    or size. If the difference is a dish-TYPE word — sauce/curry/flavour/topping — they are DIFFERENT
    dishes, keep them SEPARATE. E.g. "Green Curry" vs "Red Curry" differ by curry-TYPE (not protein)
    → TWO dishes. "Margherita Pizza" vs "Pepperoni Pizza" differ by topping → TWO dishes.
  - WORKED EXAMPLES:
    • "Tom Yum Prawn ${S}9.50 / Tom Yum Chicken ${S}9.50" → ONE item "Tom Yum" + protein group
      [Prawn ${S}0, Chicken ${S}0]. (Equal price still collapses — protein token differs.)
    • "Pad Thai Beef ${S}9 / Pad Thai Prawn ${S}10.50 / Pad Thai Chicken ${S}9" → ONE item "Pad Thai" + protein
      group [Beef ${S}0, Chicken ${S}0, Prawn ${S}1.50].
    • "Green Curry Chicken / Red Curry Chicken" → TWO dishes (the differing token Green/Red is a
      curry-TYPE, not a protein — keep separate).
  - "similar price" (when used as a soft signal elsewhere) means within ${S}1; but per the deterministic
    rule above, price equality is NOT required to collapse a protein/size variant. Over-grouping a
    protein/size axis is cheap (the operator can split later); under-grouping is worse — so lean in.
- EXPLICIT GROUPS: when the menu STATES a choice ("choice of protein: chicken/beef/prawn",
  "add extras (${S}1.50): cheese, bacon"), extract it as a modifierGroup directly. These are NOT
  inferred — set "_inferredFromVariants": false.
- Each option is { "name", "price", "allergens"?, "dietary"? }. The price is the up-charge above the
  item's base price (0 for no extra charge).
- "isRequired": whether the customer MUST choose. Set true ONLY on EXPLICIT signals ("choose one",
  "select your…", "required", "pick a…"). DEFAULT false. (A wrong "required" blocks ordering, so
  when in doubt, false.)
- "singleSelect": whether only ONE option may be picked. A variant-inferred group (pick one
  protein) MAY be true. An "add extras" list is false (multi). DEFAULT false when unclear.
- OPTION allergens/dietary: extract these for each option the SAME way you do for dishes — populate
  "allergens"/"dietary" when the option's name or the menu text indicates one (e.g. Prawn →
  ["Crustaceans"], Cheese → ["Dairy"], Halloumi → ["Dairy"]), using the SAME normalised allergen/
  dietary vocabulary as the dish rules above. Omit (or empty) when there is no signal. The operator
  reviews and is responsible for the final allergen info — your job is to surface what you detect.
${existingItemsSummary ? `\nTHIS OPERATOR'S EXISTING MENU (use to match their structure):\n- Existing dishes: ${existingItemsSummary}\n- Existing modifier groups: ${existingGroupsSummary || '(none)'}\n- If an existing group matches a pattern you detect, REUSE its exact name. If two dishes already exist as SEPARATE items (e.g. "Green Curry" and "Red Curry"), do NOT merge them on this import — respect the established structure.` : ''}

Response format:
{
  "categories": ["Mains", "Sides", "Drinks"],
  "may_contain": [],
  "menu_currency": { "code": null, "printed": "F", "evidence": "prices end in 'F', values 2 200–3 400" },
  "country_hint": null,
  "items": [
    {
      "name": "Tiramisu",
      "description": "Layers of delicate ladyfingers soaked in espresso and marsala wine, mascarpone, cream and a dusting of cocoa.",
      "price": 6.50,
      "category": "Desserts",
      "allergens": ["Dairy", "Lactose", "Gluten", "Eggs"],
      "dietary": ["Vegetarian"],
      "spiciness": null
    },
    {
      "name": "Pad Thai",
      "description": "Stir-fried rice noodles with egg, beansprouts, peanuts and tamarind.",
      "price": 9.00,
      "category": "Mains",
      "allergens": ["Peanuts", "Eggs"],
      "dietary": [],
      "spiciness": 1,
      "modifierGroups": [
        {
          "name": "Protein",
          "options": [ { "name": "Chicken", "price": 0 }, { "name": "Beef", "price": 0 }, { "name": "Prawn", "price": 1.50, "allergens": ["Crustaceans"] } ],
          "isRequired": false,
          "singleSelect": true,
          "_inferredFromVariants": true
        }
      ]
    }
  ]
}`

  let geminiBody: object

  if (files.length) {
    // ── menu-import-pages-1: EVERY PAGE IN ONE REQUEST ─────────────────────────────────────────────────────────────
    // One file sends exactly what it always did (the prompt, then the file). Several files are sent as several
    // inlineData parts in page order after ONE extra paragraph, so the model reads them as one menu: a category that
    // runs onto the next page stays one category, and a dish printed twice is one item (mergeRepeatedDishes below
    // folds any repeat the model still returns). Gemini's limit for inline data is 20 MB per request; the route's
    // 4.2 MB total (Vercel's 4.5 MB request limit) keeps every upload far below it.
    const pagesNote = files.length > 1
      ? `\n\nTHIS MENU IS SPLIT ACROSS ${files.length} FILES — the pages of ONE menu, in order. Read them together as one menu: a category that continues from one page onto the next is ONE category (list it once), and a dish that appears on more than one page is ONE item (list it once).`
      : ''
    const parts: object[] = [{ text: localiseExampleAllergens(prompt, truck.allergenSet) + pagesNote }]
    for (const f of files) parts.push({ inlineData: { mimeType: f.type, data: Buffer.from(await f.arrayBuffer()).toString('base64') } })
    geminiBody = {
      contents: [{ parts }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    }
  } else {
    geminiBody = {
      contents: [{ parts: [{ text: `${localiseExampleAllergens(prompt, truck.allergenSet)}\n\nMenu content:\n${text}` }] }],
      generationConfig: { temperature: 0, responseMimeType: 'application/json' },
    }
  }

  let lastError: Error | null = null
  let responseText: string | null = null

  // ── Per-attempt timeout — SIZED TO THE CLIENT'S ESCAPE LADDER, not to the route ceiling ────────────────
  // The timeout exists only to catch a GENUINE HANG — never to truncate a working-but-slow call. 25s did
  // the latter (Gemini flash normally runs ~18-30s) and killed a real prospect's upload on 24 July:
  // AbortError ×3, 80s burnt, demo dead. The route ceiling is 300s (app/api/demo/route.ts maxDuration), so
  // the ceiling is NOT the binding constraint — the visitor's patience is.
  //
  // 90s is chosen to sit just AFTER the client's last escape hatch, so the ladder always completes:
  //     60s  DemoUpload SLOW_PROMPT_AT   — "taking longer than usual" (reassurance)
  //     75s  DemoUpload SAMPLE_OFFER_AT  — offer the authored sample menus (the escape)
  //     90s  THIS abort                  — honest-failure path
  // The visitor is given the choice at 75s; the server only decides once they've declined it. Any earlier
  // and the abort would replace the sample offer with a failure screen a second after it appeared.
  //
  // HEADROOM against the 300s route ceiling (worst case, see the no-retry-on-abort note below):
  //     provisionTruck ~5s + extraction ≤ ~100s (90s stall + 2s+4s backoff + three short 429/503 replies)
  //     + reserve ~15s (commitMenu's ~85 round trips + event provisioner + seeding + slot rebuild)
  //     ≈ 120s used, ≈ 180s spare.
  const EXTRACT_TIMEOUT_MS = 90_000

  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), EXTRACT_TIMEOUT_MS)
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(geminiBody), signal: controller.signal }
      )

      const data = await res.json()

      // 🔴 THE ONLY RETRYABLE SET: 429 (rate limit) / 503 (overload) — transient, worth another attempt.
      if (data.error?.code === 429 || data.error?.code === 503) {
        const waitMs = attempt * 2000
        await new Promise(r => setTimeout(r, waitMs))
        lastError = new Error(data.error.message)
        continue
      }

      responseText = data.candidates?.[0]?.content?.parts?.[0]?.text
      if (responseText) break

      // Parsed, but no usable text (or a non-429/503 error payload) — NOT transient. Fail out, don't repeat.
      lastError = new Error(data.error?.message ?? 'Empty response from AI')
      break
    } catch (err) {
      // Thrown = network failure or an ABORT (our timeout fired at EXTRACT_TIMEOUT_MS). An abort now means a
      // GENUINE HANG, not a transient fault — DO NOT RETRY (retrying would multiply a 90s bound to 270s and
      // buy the same outcome three times; the 24 July failure was exactly that shape at the old 25s).
      // Break straight out; after the loop the SAME MenuExtractionError throws → the honest-failure path.
      lastError = err as Error
      break
    } finally {
      clearTimeout(timeout)
    }
  }

  if (!responseText) {
    console.error('[menu-extract] All retries failed:', lastError)
    throw new MenuExtractionError('AI processing failed — please try again', 'ai_failed')
  }

  try {
    const parsed = JSON.parse(responseText)

    const items = (parsed.items || []).map((item: any) => {
      // Per-item modifier groups (Stage 1, extraction-only). Options carry name + price + optional
      // allergens/dietary — POPULATED when the AI detects them (same treatment as dish allergens;
      // the operator reviews and owns the final allergen info). Arrays default to [] (consistent
      // with dishes). Flags default conservatively (a wrong "required" blocks ordering).
      const modifierGroups = Array.isArray(item.modifierGroups)
        ? item.modifierGroups
            .filter((g: any) => g && g.name && Array.isArray(g.options) && g.options.length > 0)
            .map((g: any) => ({
              name: String(g.name),
              options: g.options
                .filter((o: any) => o && o.name)
                .map((o: any) => ({
                  name: String(o.name),
                  price: typeof o.price === 'number' ? o.price : 0,
                  allergens: Array.isArray(o.allergens) ? o.allergens : [],
                  dietary: Array.isArray(o.dietary) ? o.dietary : [],
                })),
              isRequired: g.isRequired === true,        // default false
              singleSelect: g.singleSelect === true,    // default false
              _inferredFromVariants: g._inferredFromVariants === true,
            }))
            .filter((g: any) => g.options.length > 0)
        : undefined

      return {
        ...item,
        price: typeof item.price === 'number' ? item.price : 0,
        price_missing: !item.price || item.price === 0,
        allergens: item.allergens || [],
        dietary: item.dietary || [],
        // Best-effort heat rating: a clean integer 1/2/3 survives; anything else (null, 0,
        // out-of-range, non-numeric) → null. Never trust the fuzzy model output via spread alone.
        spiciness: [1, 2, 3].includes(Number(item.spiciness)) ? Number(item.spiciness) : null,
        // Only attach when the model proposed groups (most items have none — keep payload clean).
        ...(modifierGroups && modifierGroups.length ? { modifierGroups } : {}),
      }
    })

    // menu-import-pages-1: categories under the truck's existing ones (case, spacing, accents, plural), then the same
    // dish twice → one item. Both pure (lib/menu-match.ts).
    const canon = canonicaliseCategories({ categories: (parsed.categories || []).map(String), items }, existingCatNames)
    const { extraction: deduped, merged } = mergeRepeatedDishes(canon)
    return {
      categories: deduped.categories,
      items: deduped.items as ExtractedItem[],
      existing_categories: existingCatNames,
      may_contain: Array.isArray(parsed.may_contain) ? parsed.may_contain.filter((a: unknown): a is string => typeof a === 'string') : [],
      existing_items: (existingItems || []).map(i => ({ id: String(i.id), name: String(i.name), category: catNameById[i.category_id as string] ?? '', price: Number(i.price) || 0 })),
      repeats_merged: merged,
      menu_currency_read: readMenuCurrency(parsed, [text, ...(deduped.items as ExtractedItem[]).flatMap(i => [i.name, typeof i.description === 'string' ? i.description : null])]),
    }
  } catch (err) {
    if (err instanceof MenuExtractionError) throw err
    console.error('[menu-extract] JSON parse error:', err)
    throw new MenuExtractionError('Failed to process menu')
  }
}

/** demo-currency: the model's `menu_currency` and `country_hint`, shape-checked (strings or null, codes upper-cased). */
function readMenuCurrency(parsedIn: unknown, menuWords: (string | null | undefined)[]): MenuCurrencyRead {
  const parsed = (parsedIn && typeof parsedIn === 'object' ? parsedIn : {}) as { menu_currency?: unknown; country_hint?: unknown }
  const mc = (parsed.menu_currency && typeof parsed.menu_currency === 'object' ? parsed.menu_currency : {}) as { code?: unknown; printed?: unknown; evidence?: unknown }
  const str = (v: unknown, max: number): string | null => typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
  const code = str(mc.code, 8)?.toUpperCase() ?? null
  const hint = str(parsed.country_hint, 8)?.toUpperCase() ?? null
  return {
    code: code && /^[A-Z]{3}$/.test(code) ? code : null,
    printed: str(mc.printed, 16),
    evidence: str(mc.evidence, 160),
    // The model's hint; else the place-word backstop over the menu's own words (lib/menu-currency.ts PLACE_WORDS).
    countryHint: hint && /^[A-Z]{2}$/.test(hint) ? hint : placeHintOf(menuWords),
  }
}
