# landing-i18n-2: the strings added since landing-i18n-1, in every language; Russian (and every language) without sideways scroll at 320px

10 December 2026 · branch batch-2 · **uncommitted, not deployed** · background work only.
- No deploy, no database access, no git commands. You restarted the dev server (10 Dec) after the first report; I did not.
- **Final full run after your restart: 223 of 223 checks pass** (§4).
- Live keys untouched: every message file's live keys are fingerprint-identical to the baseline made before landing-i18n-1.
- Live pages unchanged: 15 pages in uk, de and ar match captures made before either round, pixel for pixel (§4, check 9).

## Your answers (10 Dec 2026), and what they changed

1. **You restarted the dev server, and the render checks now pass.**
   - Why a restart was needed: the server keeps each language's `landingNew` words in memory from the first time a page asks for them (`lib/i18n/registry.ts`: "a loader never replaces words already there"). Until the restart, every non-English page showed the three new keys in English.
   - After the restart, the full run (`node scripts/landing-i18n-2-check.cjs`) passes **223 of 223**. Every language shows its own alt, trial note and phone Messenger name (§4).
   - The same staleness probably hid landing-i18n-1's mid-round alt change from that round's checks. They only looked for English, and the old German alt isn't English. This round's check compares the alt with the language's own key, so it would catch it.
2. **Spanish phone name: B, "Messenger e Instagram".**
   - The value of `landingNew.features.phoneRow.messenger_instagram_replies` in es-ES is now "Messenger e Instagram". Its back-translation is updated and `split-messages.cjs` re-run.
   - It takes **2 lines** at 390px on /es/features (check 8).
   - es-MX and every Latin American Spanish variant inherit it. The desktop table keeps the live "Respuestas automáticas de Messenger e Instagram", and the row's description explains what it does.
   - The other options were: A, keep "Respuestas de Messenger e Instagram" on 3 lines; C, "…: réplicas"; D, a wider name column.

Your mid-task answers:
- **Decision 1** (leave the Messenger string to this round): done, item 3.
- **Decision 2** (leave the font loading): left as it is.
- **"Russian at 320px"**: fixed, with a check; see §1.6.

## 0. Flags

- **Nothing arrived garbled. No two instructions contradict each other.** One premise is out of date, which doesn't change what you asked for:
  - Item 1 says the old alt key "describes the previous photo". Since your mid-round request in landing-i18n-1, `landingNew.ordering.photoAlt` already held "Customers queuing at a food truck's serving window" in every language.
  - As asked, the alt is now a **new** key, `landingNew.ordering.queuePhotoAlt`, with those same translations, and it is wired in. The old key is kept, unread, because keys are only ever added.
- **Item 4 found nothing new to translate.** Every example the brief names was already moved into keys and translated by landing-i18n-1:

  | String | Key |
  |---|---|
  | "Tap a feature to see what it does." | `features.hint` |
  | The strip's four lines | `strip.devicesLine`, `paidLine`, `setupLine`, `offlineLine` (headings: `paidTitle`, `setupTitle` and the live keys) |
  | "More than just online ordering." and its line | `more.heading`, `more.line` |
  | "Coming soon" | live `planTable.cell.comingSoon` |

  A new scan of the new landing and the new-look marketing components found only the listed exceptions (check 4). That covers 57 files: every file in `components/public/landing/`, `components/landing/MarketingFrame.tsx` and `app/(public)/(site)/features/page.tsx`. The only remaining English was site-look-2's `PHONE_ROW_NAMES_EN`, which is now the new key.
- **The 320px fix went beyond Russian.** A sweep of the new landing in **all 217 country addresses** at 320px found 33 pages scrolling sideways before this round, from four causes:
  - the footer: Russian, French (all fr-* countries, 4px), Georgian and Armenian (119px);
  - the pricing band: Russian;
  - the plan line: Japanese (29px);
  - the ordering heading: Georgian.

  I fixed the first three causes the way you asked: in the new landing's own files, and so that a line that already fits is unchanged. After the fix, **1 of 217** still scrolls: Georgian's ordering heading (§6).
- **A correction to the landing-i18n-1 report.** It called Russian's overflowing "→ Без абонентской платы" "the live pricing band". It is `LandingPricing.tsx`, the **new** landing's own component (only `landing-sections.ts` uses it), so I fixed it here. That report is outside this brief's file list and was not edited.
- **Files touched beyond the literal list.** All are generated or part of the translation route, as in landing-i18n-1:
  - `messages/ns/<locale>/landingNew.json` (65 rewritten by `scripts/split-messages.cjs`);
  - `docs/i18n/back/<locale>.json` (60 back-translation files).

## 1. What was done

**1. The ordering photo's alt.** New key `landingNew.ordering.queuePhotoAlt`, "Customers queuing at a food truck's serving window":
- in all 59 language bases, with the regional wordings kept: US-style English (en-US, JM, BS, TT) "Customers lining up at…", and es-MX "Clientes haciendo fila…";
- `ordering-copy.ts` reads it.

**2. The Features trial note without the 🎁.** New key `landingNew.features.trialLine`: "{months, plural, one {Your #-month free trial includes everything.} other {…}}".
- Each language's value is its `trialNote` with "🎁 " removed and nothing else changed. The emoji always opened the sentence, and the check confirms this file by file.
- `features-table-copy.ts` reads it.
- `FeaturesPlanTable.tsx` no longer strips the emoji in code. That was site-look-2's stopgap, which its report asked this round to remove.

**3. The phone-only Messenger name.** New key `landingNew.features.phoneRow.messenger_instagram_replies`, "Messenger & Instagram replies".
- Translated in all 59 bases as each language's live long name without "automatic". German: "Messenger- & Instagram-Antwort" (a compound, singular, as in "Auto-Antwort").
- `featuresTableCopyFor(…).phoneRows` carries it. `FeaturesPlanTable.tsx` uses it in **every** language (site-look-2 used it on English pages only), and the desktop table keeps the live name.
- Each candidate was measured in the real row at 390px before it was chosen:
  - **2 lines** in de, fr, pt-BR, ja, ar, he, th and English;
  - es, after your answer B: "Messenger e Instagram", **2 lines** (the natural "Respuestas de Messenger e Instagram" took 3).
- In 12 languages that I didn't have to check, a two-line wording was found by putting the brands after a colon, e.g. hr "Odgovori: Messenger i Instagram", uk "Відповіді: Messenger та Instagram". Twelve others still take 3 lines with their natural wording, as their live long names already do: bg, ca, cs, el, fi, hy, kk, mk, nl, pl, ro and sk.

**4. Other hard-coded English.** None left (see §0 and check 4).

**5. Translation route, as in landing-i18n-1:**
- en-GB, then the 59 bases, then the sparse regional overrides;
- back-translations;
- `scripts/translation-check.cjs`: **Structural 0** in de, es, ar, ja, pt-BR, he, th and ru, with no flag on any of the three new keys;
- `split-messages.cjs`.

**6. Russian at 320px, and the other languages it shared a cause with** (new landing's files only):
- **The footer** (`footer.module.css`, phones). The three columns are now a wrapping flex row, no longer a fixed 3-column grid.
  - Where they fit, nothing moves: three equal columns with the same 1rem gap. English, German and Arabic footers at 390px compare 0 differing pixels, and English at 320 only sub-pixel text smoothing in the bottom line, invisible.
  - Where a language's longest words don't fit, a column moves to the next line instead of pushing the page sideways. This happens for "Конфиденциальность" (Russian) and "Confidentialité" (French), and in Armenian and Georgian.
  - Below 360px the minimum gap is .5rem. The columns sit at the start, the centre and the end, so no word moves. German keeps three columns at 320 (it had been 2px into the side padding), and Arabic's "الأسئلة الشائعة" now fits on one line.
  - The wordmark, the badges, the bottom line and the country pill keep their places, through `order`.
- **The pricing band** (`landing-pricing.module.css`, phones). The plan name may shrink and wrap onto balanced lines. A line that fits is unchanged.
- **The plan line under each plan's name** (`LandingPricing.tsx`). Each space-separated word stays a no-wrap span, but text in a script written without spaces (Chinese, Japanese, Thai, Lao, Khmer, Burmese) is left as plain text. Japanese's whole phrase had been one unbreakable span.

## 2. Counts

| | |
|---|---|
| Keys added | **3** (`landingNew` now has 105) |
| Locales that resolve all 3 (and all 105) | **114 of 114** |
| Message files with a new value | 65: en-GB, the 59 bases, en-US, en-JM, en-BS, en-TT, es-MX (alt wording); the other 49 regional locales inherit |
| Values added | 185 (65 + 60 + 60) |
| Keys created instead of changing an existing one | 3. `queuePhotoAlt` beside `ordering.photoAlt`, and `trialLine` beside `features.trialNote` (both landingNew, not live, kept unread). `phoneRow.*` beside the live `planFeatures.row.messenger_instagram_replies.name`, untouched |
| Live keys changed | **0** (114 files fingerprint-identical to the pre-landing-i18n-1 baseline) |
| Back-translation files updated | 60 |

## 3. Samples

**de-DE:**
- Alt: "Kunden stehen am Ausgabefenster eines Foodtrucks Schlange"
- Trial note: "Ihre 3-monatige kostenlose Testphase umfasst alles."
- Phone name: "Messenger- & Instagram-Antwort"

**fr-FR:**
- Alt: "Des clients font la queue au guichet d'un food truck"
- Trial note: "Votre essai gratuit de 3 mois inclut tout."
- Phone name: "Réponses Messenger et Instagram"

**es-ES:**
- Alt: "Clientes haciendo cola en la ventanilla de un food truck"
- Trial note: "Tu prueba gratis de 3 meses lo incluye todo."
- Phone name: "Messenger e Instagram" (your answer B; 2 lines at 390)

**ar-AE (right to left; back-translation in brackets):**
- Alt: "زبائن يصطفون أمام نافذة الخدمة في عربة طعام" [Customers lining up in front of the service window of a food truck]
- Trial note: "تجربتك المجانية لمدة 3 أشهر تشمل كل شيء." [Your free trial for 3 months includes everything], with all six Arabic plural forms
- Phone name: "ردود Messenger وInstagram" [Messenger and Instagram replies]

## 4. Checks: `scripts/landing-i18n-2-check.cjs`

Options: `--static` (1–6), `--live` (1–6 and 9), or no option for everything.

**Static (1–6): 14 of 14 pass**
- 1: the 3 new keys, and all 105, resolve and are non-empty in 114/114 locales. All 59 bases carry them in their own file.
- 2: no new key equals the English in any non-English locale. Other same-words are as listed in landing-i18n-1.
- 3: placeholders, plurals and `<o>` tags match en-GB in 6,628 values (185 of them new). `trialLine` = `trialNote` minus "🎁 " in every file, with no emoji left.
- 4: no hard-coded English in 57 files. 9 literals were found and all 9 excused:
  - dev toolbar and preview labels; pseudo-locale and glyph dev tools;
  - photo credits;
  - "Pizzeria Gusto", "Facebook", "Instagram".

  The English-only post dates ("Tue 8 Dec") and the sample names ("Bella Pizza", the customers) are sample data, by design since landing-i18n-1.
- 5: live keys fingerprint-identical in all 114 files.
- 6: in every locale the copy reads `queuePhotoAlt`, `trialLine` and the phone name. The English copy objects are exactly as landing-i18n-1 left them, plus the two intended changes (the note without 🎁; the phone name).

**Live pages, switch OFF (9): 30 of 30 pass, at 1440 and 390**
- uk: /uk, /uk/features, /uk/faq, /contact, /uk/compare, /about, /terms, /privacy, /country-terms, /uk/comparison/…
- de: /de, /de/features, /de/terms
- ar: /ae, /ae/features
- References: landing-i18n-1's baseline and site-look-1's baseline, both made before either round.
- 0 differing pixels everywhere except the comparison page. That page prints **today's date** ("Checked 10 December 2026", "checked on 2026-12-10"), so 1,601 pixels differ inside those two lines, and 0 elsewhere. The check allows differences only inside a visible date's line.

**Rendered pages (7–8), after your restart: all pass.**
- **The new landing** (`/dev/landing-preview`) in de, fr, es, pt-BR, ja, ar, he, th, at 1440 and 390, with the upload pop-up open:
  - each page is in its language, with no English words (brands and sample data aside);
  - the ordering photo's alt is the language's own `queuePhotoAlt`;
  - no sideways scroll, no text outside the viewport, no word split across lines, no `hyphens: auto`.
- **Russian at 320** (`/kg`): no sideways scroll, nothing outside the viewport, no split word. Its only line breaks are at real hyphens ("онлайн-заказы").
- **Features with the switch ON** (`hatchgrab.localhost:3000/<country>/features`), the same eight languages, at 1440 and 390:
  - the new table renders, with no English words;
  - the trial note is the language's `trialLine`, with no emoji. For example, de "Ihre 3-monatige kostenlose Testphase umfasst alles.", ar "تجربتك المجانية لمدة 3 أشهر تشمل كل شيء.";
  - the phone Messenger row reads the language's own name **within two lines at 390 in all eight**: de "Messenger- & Instagram-Antwort", fr "Réponses Messenger et Instagram", es "Messenger e Instagram", pt-BR "Messenger e Instagram: respostas", ja "Messenger・Instagram返信", ar "ردود Messenger وInstagram", he "מענה ב-Messenger וב-Instagram", th "ตอบกลับ Messenger และ Instagram";
  - no sideways scroll, no split words.
- Line breaks at real hyphens (allowed) are listed in `checks.json`: German compounds, French "collez-la", Hebrew prefixes such as "ב-Facebook".
- Before the restart, the same run gave 149 / 223. The 72 failures from stale words are gone; the 2 date failures were fixed in the check (check 9 above).

Other checks:
- **`npx tsc --noEmit`**: 0 errors.
- **ESLint**: clean on the edited files and the check script.
- **Sweep at 320**: all 217 countries; 1 page still overflows (Georgian).

## 5. Files (nothing committed)

**Edited:**
- `components/public/landing/ordering-copy.ts`: the alt reads `queuePhotoAlt`.
- `components/public/landing/features-table-copy.ts`: `trialLine`, `phoneRows`; `PHONE_ROW_NAMES_EN` removed.
- `components/public/landing/FeaturesPlanTable.tsx`: the phone names in every language; no emoji stripping.
- `components/public/landing/footer.module.css`: the wrapping row; .5rem gap below 360px.
- `components/public/landing/landing-pricing.module.css`: the band's plan name may wrap on phones.
- `components/public/landing/LandingPricing.tsx`: unspaced scripts not in no-wrap spans.

**Message files** (keys added only):
- `messages/<locale>.json` (65; es-ES's phone name changed again to your answer B, a value added this round, not a live one);
- `messages/ns/<locale>/landingNew.json` (65, generated);
- `docs/i18n/back/<locale>.json` (60).

**New:** `scripts/landing-i18n-2-check.cjs`; this report.

**Not touched:**
- `components/landing/MarketingFrame.tsx` and `app/(public)/(site)/features/page.tsx` (scanned; no English fallback in their new-look parts);
- the registry, `.next`, the server.

**Evidence:** screenshots, `checks.json` and the sweeps are in the session scratchpad (outside the repo, temporary), at /private/tmp/claude-501/s/461505140592/scratchpad/i18n2.

## 6. Open items

- **Georgian at 320px:** the ordering heading's last word, "რესტორნებისთვის." ("for restaurants"), is 4px wider than the screen at the heading's 32px. One word can't wrap without splitting it, which the no-hyphenation rule forbids. The fix would be a smaller section-title size below 360px, which would change every language. Your call; not done.
- **`landingNew.ordering.photoAlt` and `landingNew.features.trialNote` are now unread.** They can be removed in a later tidy-up; this round only added keys.
- **`scripts/site-look-2-screens.cjs` was not re-run.** It tested the phone name on English pages, which are unchanged; any test of its English-only rule on other languages would now see the translated name. It is outside this brief's file list.
