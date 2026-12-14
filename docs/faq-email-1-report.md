# faq-email-1 — the FAQ answer box bug, and a country-aware {email}

14 December 2026 · branch batch-2 · nothing committed, nothing deployed, no dev-server restart, no database write.
Untouched: the dashboard, the kitchen screen, the demo, messages/*.json, and the Inbox and enquiry logic.

**Status: A is done. B is done in code. B3 (changing the one answer that holds an address) is waiting on your decision in §5.**

---

## 1. Part A: the answer box showed nothing while editing

### Reproduced
I rendered the real `FaqTab` in WebKit and Chromium. It was bundled for the browser with esbuild, ran against a mocked `/api/admin/faq` (holding one new draft, "How do I get started?", with an empty answer), and was styled by the running dev server's own stylesheet.

Both browsers showed an empty white box while editing, both for typed text and for a real clipboard paste (Meta+V). The caret was the only thing visible.

- Screenshots: `docs/faq-email-1/a-before-webkit-{typed,pasted,long}.png` and `a-before-chromium-*.png`.
- These were rendered from the code at HEAD (`FAQ_EMAIL_BEFORE=1`).

### Cause
The answer box (`TokenField`) is a transparent textarea on top of a mirror `div`. The mirror paints the text and colours the `{tokens}`.

Both elements were given the whole `box` class string, which includes `bg-white` and `text-slate-900`. The textarea then also got `bg-transparent text-transparent`, meant to override those.

Tailwind doesn't order utilities by their order in `className`. In the generated stylesheet:
- `.bg-white` comes after `.bg-transparent` (lines 6682 / 6698 of the dev CSS);
- `.text-transparent` comes after `.text-slate-900` (lines 7829 / 7845).

So the textarea came out as an **opaque white sheet with invisible text**, lying over the mirror.

This had nothing to do with pasting, line breaks, no-break spaces, scrolling or Safari:
- every edit was invisible, in every browser;
- a paste just makes it obvious because a lot of text vanishes at once;
- the text "appeared after clicking away" because the box at rest is a different element (a button that draws the text itself).

### Fix (`components/admin/FaqTab.tsx`, `TokenField`)
- **Shape and colour are now separate.**
  - `frame` holds the shape both elements share: width, border width, radius, padding, font size, line height and wrapping.
  - The mirror adds `bg-white text-slate-900`.
  - The textarea adds only `border-slate-200 bg-transparent text-transparent caret-slate-900 …`.
  - No class pair conflicts any more, so the textarea stays see-through.
  - A comment at the component says why it must stay that way.
- **Paste inserts plain text** (`onPaste`, using the new exported `plainPaste`):
  - CRLF and lone CR become `\n`;
  - no-break and narrow no-break spaces become ordinary spaces;
  - zero-width characters are removed;
  - curly quotes, dashes and accents are kept.

  The text goes in through `insertText`, so ⌘Z still works. If nothing needs tidying, the browser's own paste runs (a textarea only ever pastes plain text anyway).
- Token highlighting while editing (orange on the mirror) and the chips at rest are unchanged.

### The other boxes in the FAQ admin
The question box is a plain `<input>`, and My notes is a plain `<textarea>`. Neither uses the mirror pattern, and both paint their own text. This is checked in both browsers.

The single-plan answer uses the same `TokenField`, so the fix covers it.

### Proof: `node scripts/faq-email-1-screens.cjs`, part A, 38 checks, all pass
Run in WebKit and Chromium, for typed text, a real clipboard paste (Meta+V, worked in both) and a long 14-line answer. Each check below holds in every case:
- the textarea's background and text are transparent;
- the mirror paints slate-900 text on white;
- the mirror's top, left, width, height, font, padding and border equal the textarea's;
- the box grows with the text (`scrollTop` 0, nothing hidden inside it);
- the pasted value equals the normalised text;
- `{email}` is highlighted while editing;
- the caret ends up at the end of the paste;
- on blur the answer is saved once, and the box at rest shows the same text.

After screenshots: `docs/faq-email-1/a-after-{webkit,chromium}-{typed,pasted,long}.png`.

---

## 2. Part B1: does the site already show a per-country address?

**No.** Every public surface gives `hello@hatchgrab.com`, or `privacy@` in the legal pages and the privacy policy. Nothing picks an address by country:
- the contact page (`app/(app)/contact/HatchGrabContact.tsx`, `SUPPORT_EMAIL = 'hello@hatchgrab.com'`);
- the email senders and Reply-To (`lib/email-config.ts`);
- the demo question;
- the terms and the privacy policy in every locale.

The aliases (`hola@`, `bonjour@` …) appear only in the Inbox code, as addresses that people write to.

So I defined one source, as the brief says.

**Rule (`lib/contact-address.ts`, `countryEmail`):**
1. Take the country's language: the first part of `country_settings.locale` (es-MX → es; fil-PH → fil).
2. Find that language's alias in `lib/inbox/aliases.ts` `ALIAS_LANGUAGE` (es → hola@).
3. Use the alias **only if it is in `outreach_settings` `'mail_aliases'`**.
4. Otherwise use `hello@hatchgrab.com`.

Notes:
- "Main language" means the language the country's pages are in (its locale). That's why Kyrgyzstan (ru-KZ) gets privet@, Algeria and Morocco (fr-MA) get bonjour@, and Belgium (nl-BE) gets hello@.
- Every alias is delivered into hello@ (inbox-1), so whichever address shows, the mail arrives.
- The list is read only (`lib/contact-address-server.ts`, `readMailAliases`). Nothing in the Inbox or enquiries changed.
- admin@, billing@, privacy@, support@ and tester@ have no language, so they are never chosen.

## 3. The address table, for your review

There are 211 countries in country_settings, 210 of them switched on. This table is computed from the live rows and the live alias list, which has 36 addresses. The same table is in `docs/faq-email-1/address-table.md`.

| Address | Countries |
|---|---|
| **hello@** (110) | every English-language country (en-* locale: GB, US, IE, AU, NZ, CA, IN, the Caribbean …), plus every language with no alias (listed under the table) |
| **bonjour@** (30) | France, Algeria, Benin, Burkina Faso, Burundi, Central African Republic, Chad, Comoros, Djibouti, French Guiana, French Polynesia, Gabon, Guadeloupe, Guinea, Luxembourg, Madagascar, Martinique, Mayotte, Monaco, Morocco, New Caledonia, Niger, Réunion, St. Barthélemy, St. Martin, St. Pierre & Miquelon, Senegal, Togo, Tunisia, Wallis & Futuna |
| **hola@** (19) | Spain, Argentina, Bolivia, Chile, Colombia, Costa Rica, Dominican Republic, Ecuador, El Salvador, Equatorial Guinea, Guatemala, Honduras, **Mexico (switched off)**, Nicaragua, Panama, Paraguay, Peru, Puerto Rico, Uruguay |
| **marhaba@** (9) | UAE, Bahrain, Egypt, Jordan, Kuwait, Mauritania, Oman, Qatar, Saudi Arabia |
| **ola@** (8) | Brazil, Portugal, Angola, Cape Verde, Guinea-Bissau, Mozambique, São Tomé & Príncipe, Timor-Leste |
| **hallo@** (4) | Germany, Austria, Switzerland, Liechtenstein |
| **ciao@** (3) | Italy, San Marino, Vatican City |
| **nihao@** (3) | Hong Kong, Macao, Taiwan |
| **buna@** (2) | Romania, Moldova |
| **hej@** (2) | Sweden, Åland Islands |
| **yassou@** (2) | Greece, Cyprus |
| **zdravo@** (2) | Serbia, Montenegro |
| **one country each** | ahoj@ Czech Republic · annyeong@ South Korea · bok@ Croatia · czesc@ Poland · halo@ Indonesia · hei@ Finland · jambo@ Tanzania · konnichiwa@ Japan · labas@ Lithuania · merhaba@ Türkiye · privet@ Kyrgyzstan · sawasdee@ Thailand · shalom@ Israel · sveiki@ Latvia · szia@ Hungary · tere@ Estonia · zdravei@ Bulgaria |

- **Languages with no alias, so their countries get hello@:** am, az, bn, bs, ca, da, hy, is, ka, kk, km, lo, mk, mn, ms, nb, ne, nl, si, sk, sl, sq, uk, uz.
  - Examples: Netherlands, Belgium, Denmark, Norway, Slovakia, Slovenia, Ukraine, Kazakhstan, Malaysia, Andorra (Catalan).
- **Aliases no country reads now:** kumusta@ (fil), namaste@ (hi; India's pages are en-GB) and xinchao@ (vi).
- **To change a country's address, change data only:** add an alias to the list (and to `ALIAS_LANGUAGE` for a new language), or change the country's locale.

## 4. Part B2: the `{email}` live value

**Wired in:**

- **`lib/faq/live-values.ts`**
  - New token `{email}`, giving `countryEmail(country.settings.locale, world.aliases)`. It goes by the **country**, not the page's words, so the UK page and /llms.txt say hello@ and Spain's page says hola@.
  - `FaqWorld` gains `aliases`.
  - `{email}` is added to `TOKEN_HELP`, which is the admin's list of live values (the "i" by the FAQ heading).
- **`lib/admin/faq-store.ts` (Admin's world):** reads the aliases. A failed read fails the load, so Admin never previews or checks with the wrong address.
- **`lib/faq/public.ts`:**
  - The public world reads the aliases. A failed read is logged and gives hello@ everywhere; the page never goes down for it.
  - The shared-cache path (`computeFaqPage`) reads them strictly: a failure throws, so a wrong address is never cached.
- **The FAQ page, its FAQPage structured data and /llms.txt** all render the resolved answer text, so they carry the address with no further change. /llms.txt uses the UK FAQ, so it gives hello@.
- **The FAQ check:** `{email}` always has a value, so it passes in every switched-on country.
- **The translator:** it only requires each translation to keep the same tokens as the English, so `{email}` translates like the other tokens. It has no digits, so the typed-number rule doesn't apply.

**Proof:** `node scripts/faq-email-1-b.cjs`, read only, 25 checks, all pass. The checks run over the **real** world: the catalogue, 210 countries, app flags and the alias list.
- The table gives the brief's examples: GB → hello@, ES and MX → hola@, FR → bonjour@, DE → hallo@, BR → ola@, TR → merhaba@.
- Every English-language country gets hello@, and every address is either hello@ or one in the list.
- Taking hola@ out of the list falls back to hello@.
- The answer below, with `{email}`, passes the check in all 210 countries where it shows.
- That answer reads the right address in GB, ES, FR, DE, BR and TR. MX is switched off, so it has no FAQ page; its address is in the table.
- No other question's check result changes.
- `{email}` is in the admin's list of live values.
- /llms.txt's GB resolution gives hello@.

## 5. Part B3: answers with a literal address, and the decision needed

**Every FAQ question was searched, drafts and published, in the answer and the single-plan answer.** Exactly **one** holds a hatchgrab.com address:

| id | status | question |
|---|---|---|
| fa000002-0000-4000-8000-000000000027 | published | What help can I get if something goes wrong? |

- **English before:** Email us at hello@hatchgrab.com, or send us a message from our support page, and we’ll reply by email.
- **English after:** Email us at {email}, or send us a message from our support page, and we’ll reply by email.

Its 57 translation rows also contain the address. They would be replaced by the normal retranslation, because changing the English makes them out of date.

**Not done yet. Why I stopped:** the live site runs the deployed code, and that code doesn't know `{email}`.

If the English changes before you deploy:
- the live check fails for this question (it would say `{email}` "isn't a live value we know");
- the live FAQ leaves the question out in **every** country until the deploy;
- the next hourly translation run refreshes the live pages, so this happens within the hour;
- live Admin › FAQ shows the question in red.

There's a second constraint. Since 2 November the rule for database writes is a committed migration run with `scripts/db-migrate.cjs`; pricing-copy-2's 20261091 is the precedent for changing an FAQ answer's English. This brief says not to commit unless told.

So the brief's "republishing is fine" and "do not deploy" pull against each other for this one row. **Your choice (§7).**

## 6. Testing summary

- **`node scripts/faq-email-1-screens.cjs`** (A and B): **63 passed, 0 failed.**
  - The B4 part (the public pages /uk /es /mx /fr /de /br /tr, their FAQPage JSON-LD, /llms.txt, and the `b-faq-*.png` screenshots) runs with `FAQ_EMAIL_PAGES=1` **once the answer holds `{email}`**.
  - It will also need the translation run, which happens hourly at :25, for the non-English pages.
- **Today the dev server serves /uk/faq, /es/faq and /fr/faq with the new code** (200, still the literal hello@ from the database).
- **`tsc --noEmit` clean; ESLint clean** on every touched file.
- **Older FAQ harnesses:**
  - Before they could run at all, `scripts/_render-kit.cjs` needed one loader line: `.module.css` → empty, because the new landing's CSS modules stopped every kit bundle.
  - Results:

    | Harness | Passed | Failed |
    |---|---|---|
    | faq-1 | 181 | 27 |
    | faq-2 | 162 | 11 |
    | faq-3 | 189 | 9 |
    | faq-4 | 105 | 6 |

  - **None of the failures involve this change.** Every one is a stale pin from the landing and pricing work:
    - landing / features pages "byte-identical to" old commits;
    - "every amount in the cost answer is one the pricing cards print" — the new cards don't print the £4,000 allowance;
    - faq-1's landing card fee sentences;
    - faq-1's list of files importing lib/faq, which now includes landing and enquiries files.
  - Their FAQ sections pass: translation rules, the check, freshness, the Admin counts.

## 7. Decision needed

```
Q1 — The one answer with an address (fa…0027 "What help can I get if something goes wrong?", published):
  A (recommended) After you deploy this code, I write a guarded migration changing only that answer's English
    (hello@hatchgrab.com → {email}, every other character kept), commit that one file alone, run it, then run the
    page checks and screenshots once the hourly translation has run. Nothing changes on the live site before then.
  B Now, before the deploy — the same migration today. The live FAQ hides this question in every country
    (within the hour) until you deploy; live Admin › FAQ shows it red meanwhile.
  C You change it yourself in Admin › FAQ after deploying (the new text is in §5); I then run the page checks.
```

Choosing A or B also gives the go-ahead to commit that one migration file.

## 8. Files

- **Changed:**
  - `components/admin/FaqTab.tsx` (TokenField: frame vs colours, plain-text paste, `plainPaste`);
  - `lib/faq/live-values.ts` (`{email}`, `FaqWorld.aliases`, TOKEN_HELP);
  - `lib/faq/public.ts` (aliases in both world builds);
  - `lib/admin/faq-store.ts` (aliases in Admin's world);
  - `scripts/_render-kit.cjs` (the `.module.css` loader line).
- **New:**
  - `lib/contact-address.ts` (the rule);
  - `lib/contact-address-server.ts` (the read-only alias read);
  - `scripts/faq-email-1-screens.cjs` and `scripts/faq-email-1-b.cjs`;
  - `docs/faq-email-1/` (12 part-A screenshots and `address-table.md`).
- **Not touched:** lib/inbox, lib/enquiries, messages/*.json, the dashboard, KDS, the demo, the database.

## 9. Open points

1. **An alias change shows only after the next FAQ, country or plan write** (or a cache refresh) on pages served from the marketing shared cache. That cache has no time limit (`MARKETING_REVALIDATE = false`), and I didn't add a refresh to the Inbox settings, because the Inbox logic wasn't to be touched.
2. **The address is plain text, not a link.** FAQ answers are plain text everywhere: the page, the JSON-LD and llms.txt. Making it a `mailto:` link would be a separate change.
3. **Mexico is switched off,** so it has no FAQ page to test. Its address (hola@) is in the table, and Puerto Rico (es-MX locale) shows the same address.
4. **Other public surfaces still say hello@:** the contact page, the emails' Reply-To and the terms. Only the FAQ uses the new rule. If they should follow it, it's one function to call (`countryEmail`).

---

## 10. Your answer to Q1 (A, plus the new question), and a read-only look at the rows

You chose **A**. Nothing is written until you say the code is deployed. Then one guarded migration, committed alone, will make the three changes. After it runs: the FAQ check, the public page checks, /llms.txt and the screenshots, once the hourly translation has run.

**What the rows hold today** (read-only select, 14 December):

| # | id | question | now | the change |
|---|---|---|---|---|
| 1 | fa…0027 | What help can I get if something goes wrong? | published, show in all, has "hello@hatchgrab.com" | hello@hatchgrab.com → {email}, nothing else |
| 2 | d9d5ce32-0acd-48f9-9474-9cf40653fbb5 | How do I get started? | draft, show in all, section fa…0005 (the help section) at position 5. **Its English already matches your text character for character**: your line breaks as \n, the straight quotes around "Upload your menu", and "you'd" / "We'll" with straight apostrophes. You saved it at 17:53. | publish only: status 'published', published_at now. The migration still guards on the exact text and on show_in 'all'. |
| 3a | fa…0006 | How long does it take to set up? | published, **show in: card_payments** | answer → "Most trucks are ready to take orders in about 15 minutes." |
| 3b | fa…1006 | How long does it take to set up? | published, **show in: pay_at_truck** (plans-everywhere-2's copy without the Stripe step) | the same? See Q2 |

**Why I'm asking about 3b:**
- There are **two** "How long does it take to set up?" rows.
- Each country sees exactly one of them: countries where trucks take online card payments see …0006, and the others see …1006.
- If only …0006 changes, the pay-at-truck countries keep the old answer.

The new text passes the check everywhere: "15" is a figure typed in the English, which translations may repeat, and it uses no live value.

```
Q2 — "How long does it take to set up?" has two published rows (…0006 for card-payment countries, …1006 for pay-at-truck countries):
  A (recommended) Give both the new answer, so every country reads "Most trucks are ready to take orders in about 15 minutes."
  B Only …0006 (card-payment countries); …1006 keeps its current answer.
```

**Q2 → A (Dominic, 14 December):** both "How long does it take to set up?" rows (…0006 and …1006) get "Most trucks are ready to take orders in about 15 minutes."

So the migration, written and run only after Dominic says the code is deployed, makes these changes:
1. fa…0027: hello@hatchgrab.com → {email}.
2. d9d5ce32: publish it.
3. fa…0006 and fa…1006: the new answer.

Each statement is guarded by the row's current text and must change exactly one row, all in one transaction.
