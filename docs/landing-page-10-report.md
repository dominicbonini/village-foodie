# landing-page-10 — report

**Date:** 10 December 2026 · **Branch:** batch-2 · **State:** uncommitted, not deployed. The live landing and every live page are unchanged. The new-look switch stays OFF in production.

## 1. Summary

**Done:**
- All six brief items.
- The Georgian 320px heading.
- Your three mid-task additions: the pricing heading, wider spacing for the hero's four circles, and the tint moving with the first card.

**Re-run after your server restart: 233 of 233 checks pass.**
- German, French and Arabic now show this round's words at 1440, 768, 390 and 320: the eyebrow, the eight cards, the quote marks, and the pricing heading and line.
- The first run, before the restart, failed 60 word checks only because the server was still serving cached words.

**The desktop Features page (item 6): the cause, in one line.** The new-look cookie belongs to the address that set it. On a desktop the preview usually runs at `localhost:3000`, so the cookie went to `localhost`. The Features page lives at `hatchgrab.localhost:3000`, which never got the cookie. (`localhost:3000/uk/features` is a 404.) On your phone, the preview and Features share one address, which is why it worked there. Details in §3.

## 2. What changed, item by item

**1 · What it does: the first two cards swapped**
- "Set your kitchen capacity" is now the first card and "Customers choose collection times" the second, at every width (1440: left/right; 768: the two-column grid; 390/320: stacked).
- Each card keeps its content and animation.
- Each card also keeps its internal number (`data-card`), so its animation length and keyframes are unchanged. Only the order in the page changed.
- The play coordinator orders cards by their position on screen, so it now plays capacity first, then times. No coordinator code needed changing.
- **Your later note:** the soft tinted background now sits on the capacity card, the first one. The times card keeps its own narrow-screen padding rule.
- Files: [WhatItDoes.tsx](components/public/landing/WhatItDoes.tsx), [what-it-does-animator.ts](components/public/landing/what-it-does-animator.ts) (comments only).

**2 · More than just online ordering: the eyebrow**
- "EVERYTHING ELSE YOU NEED" appears above the heading.
- It is styled like What it does' eyebrow: orange #F26B1D, bold, capitals, 0.12em letter-spacing, 13px (12px on phones).
- It is stored in sentence case ("Everything else you need") and capitalised by CSS, like the other eyebrows.
- New key: `landingNew.more.eyebrow`.
- Files: [MoreBuiltIn.tsx](components/public/landing/MoreBuiltIn.tsx), [more-built-in-copy.ts](components/public/landing/more-built-in-copy.ts), [more-built-in.module.css](components/public/landing/more-built-in.module.css).

**3 · The cards' new wording**
- Changed in place. These `landingNew.more.*` keys are only read by the new landing; no live page uses them.
  - Stock control: "Set a count. Once a dish sells out, customers can’t order it."
  - Title "Festival prices & private events": "Set your own prices for festivals. Give private events their own order link and QR code."
  - Title "Schedule imported for you": "Dates on your website? We find and import them, so you don’t type them twice. You just approve."
  - Certificates & reminders: "Keep your certificates in one place. Get reminders before they expire, and send them to festival organisers in one tap."
- en-US (and en-CA / en-PH through it) says "organizers", as en-US already spells it elsewhere.
- I read "Schedule imported for you" as the new **title** of the card that was "Automatic schedule imports". It is the only reading that fits the list's pattern.
- **Fit checks:**
  - Every card fits at 320, 390 and 1440 (and 768). No word is split and no hyphenation is used.
  - No card's words overflow the card in en, de, fr or ar.
- **Titles that wrap to two lines (English):**
  - At 1440: none.
  - At 390 and 320: "Festival prices & private events" and "Schedule imported for you".
  - On phones the cards are the compact ~250px scrolling row, so those two titles take two lines.
- **Titles that wrap to two lines (German, French, Arabic):**

| | 1440 | 768 | 390 and 320 |
|---|---|---|---|
| de | none | none | "Festivalpreise & private Events", "Ihre Termine, für Sie importiert", "Zertifikate & Erinnerungen" |
| fr | "Tarifs festival et événements privés" | none | "Tarifs festival et événements privés", "Planning importé pour vous" |
| ar | none | none | "أسعار المهرجانات والفعاليات الخاصة" (festival prices and private events) |

- Every title wraps whole, with no split word. None goes past two lines, and no card's words overflow it.

**4 · The testimonial**
- The quote is wrapped in the language's own quotation marks through a **new key**, `landingNew.testimonial.quoted`. The live quote's wording is untouched.
- The marks are CLDR's primary marks for each language:

| Marks | Languages |
|---|---|
| “ ” | English, Spanish, Portuguese (Brazil), Danish, Latvian, Turkish, Korean, Thai, Vietnamese, Indonesian, Malay, Filipino, Hindi, Bengali, Nepali, Sinhala, Tamil, Swahili, Albanian, Azerbaijani, Uzbek, Mongolian, Khmer, Lao |
| „ “ | German, Czech, Slovak, Slovenian, Croatian, Bulgarian, Macedonian, Estonian, Lithuanian, Icelandic, Georgian |
| „ ” | Polish, Hungarian, Romanian, Serbian, Bosnian |
| « » | Italian, Catalan, Greek, Russian, Ukrainian, Kazakh, Armenian, Norwegian, Portuguese (Portugal and Africa), Amharic |
| « » with no-break spaces | French, using U+00A0 as the French message files already do (148 times) |
| ” “ | Arabic, Urdu. These are CLDR's characters; in right-to-left text they display as an opening mark on the right and a closing mark on the left, mirroring English. |
| ” ” | Finnish, Swedish, Hebrew |
| ‘ ’ | Dutch |
| 「 」 | Japanese, Chinese (Hong Kong, Taiwan) |

- Every regional locale inherits the right marks from its language base, so no regional file needed one.
- "Pizzeria Gusto" is now navy #0F2440 at regular weight (400), the same colour as the names. It was grey.
- Files: [TestimonialNew.tsx](components/public/landing/TestimonialNew.tsx), [testimonial.module.css](components/public/landing/testimonial.module.css).

**ALSO (your message) · Pricing heading**
- Heading: "Try everything free for 3 months. Then pick the plan that fits."
  - New key `landingNew.pricing.title`, a plural on `{months}`.
  - The number comes from `offerTrialMonths(catalog)`, the same setting the /features trial note uses. It is 3 today, checked against that note on the page.
  - If a catalogue ever has no trial, the heading falls back to the live "Start free. Upgrade when you need to."
- The line under it: "No card needed to start." (new key `landingNew.pricing.noCard`).
  - I did **not** reuse the live `landing.trust.noCard`. It reads "No card needed", without "to start" or the full stop, so as a sentence under a heading it doesn't read as you asked.
  - This line replaces the one that was there, the live banner title ("Your first 3 months are completely free — every feature unlocked."). The new heading now says that.
- The live landing keeps both its old strings.
- File: [LandingPricing.tsx](components/public/landing/LandingPricing.tsx).

**ALSO (your message) · The hero's four circles on desktop**
- These are the feature strip under the hero: Works on any device, Paid straight to you, and the other two.
- From 1024px up: the row is 1320px wide (was 1200) and the gap is `clamp(40px, 4.6vw, 72px)` (was `clamp(20px, 3vw, 48px)`).
- Circle centres at 1440 are now 334–335px apart (about 299 before); at 1280, about 325 (about 297 before).
- Tablet and phones are unchanged.
- File: [feature-strip.module.css](components/public/landing/feature-strip.module.css).

**ALSO (brief) · Georgian heading at 320**
- Below 360px only, and only for Georgian (`:lang(ka)`), the ordering heading drops from 32px to **29px**.
- Measured:
  - The last word "რესტორნებისთვის." is 304px at 32px and still 285px at 30px (my first try, which the check caught). At 29px it is 275px.
  - "ფუდტრაკებისთვის" is 270px at 29px.
  - Both fit the 280px column.
- Every other language and width keeps 32px.
- File: [ordering.module.css](components/public/landing/ordering.module.css).

## 3. Item 6 — the Features page on desktop

**What the page shows with the switch ON** (hatchgrab.localhost, 1440 and 1280, checked in the browser), all correct:
- the new header and footer, with no old header visible;
- the compact table with three plan columns (Pay as you go · Pro · Unlimited) and **no Free trial column**;
- the trial note ("Your 3-month free trial includes everything.");
- **no #EF8B2C** in any computed colour on the page;
- every strongly coloured value is #F26B1D or #0F2440 (greys aside).

**Why you saw the old page on desktop:**
- The switch is the dev cookie `hg-look=new`, and a cookie belongs to the address that set it.
- The preview sets the cookie automatically, but on a desktop the preview is usually opened at `localhost:3000`, so the cookie went to `localhost` only.
- The marketing pages live on `hatchgrab.localhost:3000`, which never received it. That host showed the live page: old header, Free trial column, old orange.
- Following the preview's own Features link on localhost led to `localhost:3000/uk/features`, which is a **404**: that host serves no marketing page.
- On your phone, the preview and Features share one address (`hatchgrab.<IP>.nip.io`), so the cookie reached both.
- So nothing in the desktop layout was wrong. The switch simply wasn't ON on that host.

**The fix (development only, behind the switch):**
- [SiteLookAutoOn.tsx](components/public/landing/SiteLookAutoOn.tsx) renders only in the preview's new header and footer.
- When the preview runs on an address that isn't a HatchGrab one, a normal click on any of the preview's own page links (Features, Help, Explore all features…) now goes to the same page on the HatchGrab dev address with `?look=new`.
- The existing dev toggle turns `?look=new` into that host's cookie.
  - `localhost:3000` → `hatchgrab.localhost:3000`
  - a bare IP → `hatchgrab.<IP>.nip.io`
- Checked: from `localhost:3000/dev/landing-preview`, the Features link now opens `hatchgrab.localhost:3000/uk/features?look=new` with the new header and table.
- In production nothing runs: the component returns before doing anything.
- Without the preview, adding `?look=new` once to any page on `hatchgrab.localhost:3000` (or clicking the "Dev · new look" pill) does the same.

## 4. Translations

**Route:** the same as landing-i18n-1/2.
- English base first.
- Then the 59 language bases. Six translation agents worked from one brief, read each language's existing words (`landingNew.more`, `pricing.banner.title`, `landing.trust.*`, the glossaries) and wrote back-translations.
- Then the sparse regional overrides, `docs/i18n/back/<locale>.json`, `scripts/split-messages.cjs`, and `scripts/translation-check.cjs` per locale.

**Keys:**
- New:
  - `landingNew.more.eyebrow`
  - `landingNew.pricing.title`
  - `landingNew.pricing.noCard`
  - `landingNew.testimonial.quoted` (generated from the CLDR table above, not translated)
- Reworded in place: `landingNew.more.stockText`, `eventsTitle`, `eventsText`, `importsTitle`, `importsText`, `certificatesText`.

**Regional Spanish:**
- es-MX: own wording for stock ("platillo") and certificates ("venzan").
- es-AR, es-UY, es-PY: voseo ("Fijá", "Poné", "necesitás", "Probalo… elegí").
- es-BO, es-CL, es-CO, es-EC, es-PA, es-PE: only the stock line ("plato").
- Each of these files' old overrides of the reworded keys was removed first, so none shows outdated wording.

**Results:**
- 114/114 locales resolve all 10 keys.
- Placeholders and plurals match en-GB everywhere.
- Each language uses its own plural forms: Arabic has six, Polish/Russian/Ukrainian/Lithuanian one/few/many/other, Japanese/Chinese/Korean/Thai/Vietnamese/Indonesian `other` only.
- No value was left in English.
- **0 live keys changed**: all 114 message files' non-landingNew content matches landing-i18n-1's fingerprints.
- `translation-check`: 64 of 71 touched locales exit 0. The other 7 fail on issues that are older than this round and unrelated to it:
  - 88 missing receipt and dashboard keys in fil-PH, hi-IN, ta-LK, ur-PK, vi-VN, from other work;
  - 3 dashboard plural notes that en-GB and en-US have always had.
- The only flag on this round's keys is in Amharic: the glossary expects "የግል ዝግጅት" (private event), and the text uses its plural "የግል ዝግጅቶች". It is a false positive from substring matching.

**Things the translators found hard:**
- Some eyebrows run slightly past 30 characters: fr "Tout ce qu’il vous faut en plus" (31), pl "Wszystko inne, czego potrzebujesz" (33).
- "Schedule imported for you" has no natural passive in many languages. Most say "We import your schedule"; German says "Ihre Termine, für Sie importiert".
- certificatesText is the longest card line in every language.
- Japanese shortens フェスティバル to フェス in the events title only.

## 5. Checks — `scripts/landing-page-10-screens.cjs`

**How it ran:**
- On the running dev server. It never starts one.
- Evidence went outside the repo, to `/private/tmp/claude-501/s/461505140592/scratchpad/lp10/run1/` (checks.json and screens/).
- It needs `I18N1_BASELINE=/private/tmp/claude-501/s/461505140592/scratchpad/landing-i18n-1/baseline` for the live-key fingerprints and reference captures.

**Run 2, after your restart: 233 of 233 passed** (evidence in `/private/tmp/claude-501/s/461505140592/scratchpad/lp10/run2/`).

**Run 1, before the restart: 172 of 233.** The 61 failures:

| | Result |
|---|---|
| 1–2 static: keys, placeholders, CLDR marks, no English left, live keys unchanged | ✅ 5/5 |
| 3 preview **en (uk)** at 1440 / 768 / 390 / 320: capacity first + tint, eyebrow, eight cards' words, no overflow, quote marks, Pizzeria Gusto navy 400, pricing heading and line, no sideways scroll, no split word, no `hyphens:auto` | ✅ all |
| 3 preview **de / fr / ar** at the same widths: order, tint, eyebrow style, Pizzeria Gusto colour, no overflow, layout | ✅ all |
| 3 preview **de / fr / ar**: this round's words (eyebrow, cards, quote marks, pricing heading and line) | ❌ 60. The server still serves English (new keys) or the old words (reworded keys), as expected before a restart. |
| 4 ka at 320 | ❌ 1 at 30px. Fixed to 29px and re-measured as fitting (275px in 280px). No sideways scroll and no text outside the viewport in either run. |
| 5 CLS, en/de/fr/ar at 1440 and 390, animations on, scrolling through after fonts load | ✅ 8/8 at 0. While the page loads, Arabic shifts 0.09 (1440) / 0.07 (390) from the hero as Noto Sans Arabic swaps in: the known font-load shift from landing-i18n-1, recorded and not failed. |
| 6 Features with the switch ON at 1440 and 1280 (header, footer, no trial column, note, no #EF8B2C, only orange/navy), plus the localhost → Features route | ✅ 11/11 |
| 7 switch OFF: 15 live pages × 1440 / 390 against captures made before landing-i18n-1 | ✅ 30/30, pixel-identical |

**Also re-run:** landing-i18n-2's static checks.
- The hard-coded-English scan still passes.
- Its two failures are this round's intended changes:
  - the English "More" copy it pinned;
  - the quote key, which equals the English in languages that use “ ” too.

**Run 2 (after the restart):**
- The 60 word checks now pass in de, fr and ar at all four widths.
- Georgian at 320 passes at 29px.
- Everything else passes as in run 1:
  - CLS 0 after fonts load, with Arabic's known load-time font swap of 0.09 / 0.07 recorded;
  - Features on desktop 11/11;
  - the 30 live-page captures pixel-identical.
- By eye in the screenshots:
  - French shows « … » with spaces;
  - Arabic shows its marks mirrored from English, opening on the right;
  - "Pizzeria Gusto" is navy in all four languages.

To run it again:
```
I18N1_BASELINE=/private/tmp/claude-501/s/461505140592/scratchpad/landing-i18n-1/baseline OUT=<folder> node scripts/landing-page-10-screens.cjs
```

## 6. Files

**Components** (all in `components/public/landing/`):
- WhatItDoes.tsx
- what-it-does-animator.ts (comments)
- MoreBuiltIn.tsx
- more-built-in-copy.ts
- more-built-in.module.css
- TestimonialNew.tsx
- testimonial.module.css
- LandingPricing.tsx
- feature-strip.module.css
- ordering.module.css
- SiteLookAutoOn.tsx

**Messages:** `messages/en-GB.json`, `en-US.json`, the 59 language bases and 10 Spanish regionals. `messages/ns/*` and `lib/i18n/catalog/*` were regenerated by split-messages (part of the route, as in earlier rounds).

**Back-translations:** 69 files in `docs/i18n/back/`.

**Script:** `scripts/landing-page-10-screens.cjs`.

Not touched: git, `.next`, the server, any `.env*` file, the database, deploys.

## 7. Open points

1. ~~Restart the dev server~~: done; run 2 passed 233/233.
2. The "Schedule imported for you" title reading (§2.3). Say if you meant something else.
3. `--tm-grey` in testimonial.module.css is now unused. I left it there as a token.
4. The live testimonial quote has a straight apostrophe ("Everything's"). It's a live key, so I left it alone.
