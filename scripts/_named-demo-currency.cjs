// scripts/_named-demo-currency.cjs — DEMO-CURRENCY (23 December 2026, docs/demo-currency-report.md) as a NAMED change, for the harnesses
// that pin the AI menu reader's prompt to an older text (us-readiness). PRECISE: `undoMenuPrompt` takes exactly this work's two prompt
// edits out (each found exactly once) and returns null when they are not there exactly as written — so any OTHER change still fails.
//   • the block of rules after "If price is unclear or missing, use 0" (prices as printed, menu_currency, country_hint, glued names,
//     section headings);
//   • the two top-level keys in the response format ("menu_currency", "country_hint").
// Apply it BEFORE scripts/_named-allergen-kitchen-1.cjs undoMenuPrompt (this work came later).
// demo-email-fixes (23 December 2026, open item 130): the bare-franc sentence no longer lists "FCFA" / "F CFA" / "CFA" (they are
// XOF/XAF only). That one edit is taken back first (CFA_NOW → CFA_BEFORE, exactly once), then demo-currency's two as before.
'use strict'

const CFA_BEFORE = '    "XPF", "CHF"/"SFr."/"Fr." → "CHF"). A bare franc — "F", "FCFA", "F CFA", "CFA", "Fr", "francs" — can be the CFP,\n    West African or Central African franc: set "code" null and put the symbol in "printed". A shared symbol on its own\n'
const CFA_NOW = '    "XPF", "CHF"/"SFr."/"Fr." → "CHF"). A bare franc — "F", "Fr", "francs" — can be the CFP, West African or Central\n    African franc: set "code" null and put the symbol in "printed". "FCFA", "F CFA" and "CFA" are the West or Central\n    African franc only (XOF or XAF), never the CFP franc: set "code" null and put the symbol in "printed". A shared symbol on its own\n'

const RULES_ADDED = "- PRICES AS PRINTED — NEVER CONVERT: return each price exactly as the menu writes it. Thousands are often grouped with a\n  space, a narrow space, a dot or a comma: \"2 200\" = 2200, \"12 500\" = 12500; in a currency with no decimals (a franc,\n  yen, won, rupiah…) \"2.200\" or \"2,200\" = 2200. A decimal comma is a decimal: \"9,50\" = 9.50. Ignore stray dashes, dots\n  or leaders before or after a price (\"—2 200 F\", \"origan—-2 500 F\" → 2200 and 2500). NEVER convert a price from one\n  currency to another and never rescale it to suit the truck — the number printed on the menu is the number you return.\n- \"menu_currency\" (top level): the currency the MENU ITSELF prints, as { \"code\", \"printed\", \"evidence\" }:\n  • \"printed\": the currency symbol or word exactly as printed beside the prices (\"F\", \"€\", \"FCFP\", \"$\", \"kr\"), or null\n    when the menu shows none;\n  • \"code\": an ISO 4217 code ONLY when the menu shows it unambiguously (\"€\" → \"EUR\", \"£\" → \"GBP\", \"XPF\"/\"FCFP\"/\"CFP\" →\n    \"XPF\", \"CHF\"/\"SFr.\"/\"Fr.\" → \"CHF\"). A bare franc — \"F\", \"FCFA\", \"F CFA\", \"CFA\", \"Fr\", \"francs\" — can be the CFP,\n    West African or Central African franc: set \"code\" null and put the symbol in \"printed\". A shared symbol on its own\n    (\"$\", \"kr\") is also null. No currency shown: both null;\n  • \"evidence\": one short phrase saying what you saw, e.g. \"prices end in 'F', values 2 200–3 400\".\n- \"country_hint\" (top level): an ISO 3166 country code ONLY when the menu itself names a place, or a dish clearly tied to\n  one place (\"Calédonienne\" → \"NC\", \"Tahitienne\" → \"PF\"); otherwise null. The word may be part of a dish name, even glued\n  to another letter (\"PCALEDONIENNE\", \"La Tahitienne\") — it still counts. Never guess a country from the language alone.\n- NAMES GLUED TO DESCRIPTIONS: when a dish name runs straight into its description (\"MARGHARITACoulis de Tomate ;\n  mozzarella…\"), split it — name \"Margharita\", description \"Coulis de Tomate ; mozzarella…\".\n- SECTION HEADINGS: a line with a name but no price that introduces the dishes after it (\"PIZZA CREME\") is a SECTION\n  HEADING, not an item — never return it as an item and never add it to a dish's name.\n"
const FORMAT_NOW = "  \"may_contain\": [],\n  \"menu_currency\": { \"code\": null, \"printed\": \"F\", \"evidence\": \"prices end in 'F', values 2 200–3 400\" },\n  \"country_hint\": null,"
const FORMAT_BEFORE = '  "may_contain": [],'

const once = (s, part) => typeof s === 'string' && s.split(part).length === 2

/** The AI menu-reader PROMPT with this work's two edits taken out; null if either is not there exactly once. Also accepts the prompt
 *  as it travels inside a JSON request body (newlines and quotes escaped). */
function undoMenuPrompt(text) {
  const esc0 = s => JSON.stringify(s).slice(1, -1)
  if (once(text, CFA_NOW)) text = text.replace(CFA_NOW, CFA_BEFORE)
  else if (once(text, esc0(CFA_NOW))) text = text.replace(esc0(CFA_NOW), esc0(CFA_BEFORE))
  else return null
  if (once(text, RULES_ADDED) && once(text, FORMAT_NOW)) return text.replace(RULES_ADDED, '').replace(FORMAT_NOW, FORMAT_BEFORE)
  const esc = s => JSON.stringify(s).slice(1, -1)
  if (once(text, esc(RULES_ADDED)) && once(text, esc(FORMAT_NOW))) return text.replace(esc(RULES_ADDED), '').replace(esc(FORMAT_NOW), esc(FORMAT_BEFORE))
  return null
}

module.exports = { undoMenuPrompt, RULES_ADDED, FORMAT_NOW, FORMAT_BEFORE, CFA_NOW, CFA_BEFORE }
