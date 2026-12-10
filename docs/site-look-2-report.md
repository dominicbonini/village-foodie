# site-look-2: one orange and one navy on the marketing pages; the Features page's phone rows (a +, "Coming soon", the trial note)

9 December 2026 · branch batch-2 · **uncommitted** · background work only, **switch-only**:
- with the "new look" switch OFF (the default, and always in production) every marketing page is pixel-identical to its site-look-1 baseline (§4);
- no deploy, no database access, dev server not restarted, no message or locale file touched.

## Decisions (yours, 9 Dec 2026)

1. **1B: a shorter phone name.** On phones, "Messenger & Instagram auto-replies" reads **"Messenger & Instagram replies"**, so every English feature name fits in two lines at 390px.
   - The desktop table keeps the live name.
   - It is new English copy: `PHONE_ROW_NAMES_EN` in `features-table-copy.ts`, used on English pages only. Other languages keep their live name until the next translation round adds a key for it.
2. **2B: body text in the new landing's greys**, with the switch ON:
   - `--ink` #2C4766 → **#4B5563** (paragraphs, the tables' amounts);
   - `--ink-soft` #5F7A99 → **#6B7280** (ledes, secondary lines);
   - `--ink-faint` #9AAFC4 → **#9CA3AF** (faint marks such as "—", footnotes, hints);
   - the muted label grey `--hero-grey` #3E5472 → **#4B5563** (FAQ section labels, the currency line, /about's legal line, the comparison page's group labels).

   I moved all four, not only #2C4766, so no blue-grey is left next to the neutral greys. /compare's Tailwind slate greys are its own neutrals and stay.
3. **3B: no outline for long words below 360px.** On phones narrower than 360px, a long-word "Coming soon" pill (German "Demnächst", Dutch "Binnenkort", …) drops its outline and shows as plain small words, inside its column.

## 0. Flags

- **Nothing arrived garbled. No two instructions conflicted.** Your four mid-task messages changed part B, and the build follows them:
  - "show 'coming soon' not just 'soon'" (Decision 3);
  - the trial-note box: moved up on phones, and its 🎁 removed;
  - "try a + sign instead" of the chevron;
  - "the coming soon boxes are touching": now spaced, with rounded ends.
- **The brief's "rotates 180°" was dropped with the chevron** (a + looks the same turned 180°). The + becomes **−** when a row opens, as the FAQ's questions already do. Its upright bar shrinks away in 150ms, with no movement under reduced motion. The check script tests that.
- **The 🎁 is inside the translated message** (`landingNew.features.trialNote`, in every language), and message files were off-limits. So it is taken out in code (`FeaturesPlanTable.tsx`), in every language and in `?pseudo=1`. When the message files are next edited, the emoji can be dropped there and this line removed.
- **Nothing shared was edited.** Every colour change is an override in `components/public/landing/site-look.css`:
  - that file is only loaded outside production;
  - every rule in it is scoped by `hg-look-new`, the class the frame adds only with the switch ON.

  These files keep their bytes:
  - `landing.css` (also the live landing's);
  - `plan-table.css` (also Manage › Billing's);
  - `comparison.css`, `faq.css`, `contact-form.css`;
  - the /compare calculator (`CostComparison.tsx`).
- **/compare's calculator writes its orange and ink inline** (`style="color:#EF8B2C"`), so the override matches those inline styles in both forms:
  - as the server writes them (`color:#EF8B2C`);
  - as the browser rewrites them after a click (`color: rgb(239, 139, 44)`).

  The check clicks the calculator's buttons and scans again. If someone later changes those literals in the component, the override stops matching, but the colour scan would catch it.
- **What the colour scan cannot see:** the slider thumb's colour and focus ring are browser pseudo-elements. They are overridden in CSS but not read back. The slider only appears on one path through the calculator.
- **Hover states:** the orange button's hover is checked: it measures #D55E1A on /contact and the comparison page. The navy button's hover token is set (#0B1A2E) but there is no navy button on these pages to hover.
- **The demo pop-up** (it opens from /compare's "Upload your menu" button) carries the new tokens on marketing pages with the switch ON. It sits outside the chrome, so it is scoped with `body:has(.hg-look-new)`. I did not open it in the checks.

## 1. One orange, one navy (A)

**How it works:** `site-look.css` sets the landing's two colours on the marketing pages, with the switch ON only.
- **The tokens** on `.hg-landing` and the demo pop-up:
  - `--orange` → **#F26B1D** (was #EF8B2C);
  - `--head` → **#0F2440** (was #16314F);
  - the hover and tint tokens are re-made from the new colours with the old recipes: hover orange **#D55E1A** (new orange × 0.88; was #D9741A), hover navy **#0B1A2E** (new navy × 0.72; was #0F2238), orange wash **#FEF0E8** (10% tint; was #FEF1E7), orange line **#FACAAD** (36% tint; was #F6D2B4).

  Every var(--orange…) / var(--head…) user follows: ticks, section labels, prices, eyebrows, buttons, focus rings.
- **Plus a few rules** where a page writes a literal or uses the hover token as an accent (listed below).
- **Two scopes:**
  - `.hg-landing.hg-look-new`: the chrome, which also holds the bodies of /features, /faq, /about, /contact and the comparison pages;
  - `body:has(.hg-look-new)`: the "split" pages' bodies, which sit outside the chrome (/compare, the legal pages), and the demo pop-up.

**Swapped, page by page** (switch ON):

| Page | Orange (#EF8B2C and others → #F26B1D) | Navy (→ #0F2440) |
|---|---|---|
| **Every page in the chrome** | — | body text: #2C4766 → #4B5563, #5F7A99 → #6B7280, #9AAFC4 → #9CA3AF, #3E5472 → #4B5563 (Decision 2B; grey, not navy) |
| **/features** (and /ae, /de) | the "COMPARE" eyebrow; section labels ("WHAT YOU PAY", "RUN YOUR SERVICE", …); plan prices; every ✓; the highlighted plan column (#FFF7ED → #FEF0E8, #FFEDD5 → #FDE4D6, its rule #F97316 → orange, its name #EA580C → orange); phones: the "Coming soon" pill border (#F6D2B4 → #FACAAD) | the H1; feature names; plan names; the trial note's words; the phone plan header's rule (#16314F); the row focus outline |
| **/faq** | the + / − beside each question (`::after`); the focus outline | the H1; the 24 questions |
| **/compare** (calculator) | the title's orange words; selected choice buttons (fill and border); the filled truck-count box border; the underlined "change" links (text and underline); the "Upload your menu" button (`bg-[#EF8B2C]`) and its focus ring (orange-300 #FDBA74 → #F9B58E); the saving card's border, its big figure and its bold amounts; the slider thumb and its focus ring | the calculator's ink #1A2233 (page text, headings, the plan name, the selected toggle's words) |
| **/uk/comparison/…** | every link (#D9741A → orange, text and underline); the "HatchGrab" column heading (#D9741A) and its fills (#FDF1E4 / #FEF1E7 → #FEF0E8); "partial" values (#B45309 → orange); the closing call-to-action panel (wash and line tints); the orange button (hover #D9741A → #D55E1A); open questions' summary; badges, where shown (#FFEDD5 / #9A3412 → the landing's pill: orange with white words) | H1, H2, H3, table headings, group rows, definition terms, question summaries |
| **/about** | the eyebrow | the H1 |
| **/contact** | the eyebrow; the "Send" button (and hover); the inputs' focus outline and border; the thank-you focus outline | the H1, the H3s, the field labels, the two "does" items' top rules |
| **/terms, /privacy, /country-terms, /de/terms** | none in the documents (their prose uses greys) | none in the documents |

**Left on purpose:**
- **The new header and footer:** they are the new landing's own and already use its colours: "Try free" #F26B1D, the ink #111827, the cream line #F3E6DA. That includes the orange wordmark and the **App Store / Google Play badges** (artwork, untouched).
- **Creams and neutrals:**
  - the Features trial note's cream and its line (#FFF9F3 / #F3E6DA, the landing's own cream);
  - /compare's creams (#FAF8F5, #FFF7EE), its beige slider track (#E7E2DA), its slate greys, and a shadow tinted #0F172A at 8%.
- **Status colours:**
  - the contact form's error border **#C2410C** (an orange-red that marks a wrong field; making it the brand orange would make it look like the focus outline) and its success greens;
  - the comparison table's red "no" values (#B91C1C).
- **The comparison page's admin-only strip** (#FFF7ED / #FDBA74 / #7C2D12 / #9A3412). Only a signed-in admin sees it, and admin is out of scope.
- **Photos and images.**

## 2. The Features page on phones (B and your mid-task notes)

`FeaturesCompactRows.tsx`, `FeaturesPlanTable.tsx`, `features-table.module.css`; switch ON only (the new table never renders otherwise):
- **The expand mark:** a lucide **Plus**, 16px, grey **#6B7280**, centred in a **24 × 24** box at the row's start (the right in RTL; a + needs no mirroring), on the name's first line.
  - Open, it becomes **−**: its upright bar scales to 0 in 150ms, with no transition under reduced motion.
  - The whole row is still the `<button>` with `aria-expanded`; Enter and Space open and close it.
  - Money rows ("What you pay") have no description and no mark; their empty box keeps every name starting at the same place.
- **"Coming soon"** instead of "Soon".
  - Long words: where a word is longer than 7 letters, the language's own short "Soon" is used if it is shorter (Spanish "Pronto", French "Bientôt", Catalan, Icelandic, Bulgarian, Swahili, Khmer). A pill whose word is still long (German "Demnächst", Dutch "Binnenkort", Hungarian "Hamarosan", Ukrainian "Незабаром") is drawn at 8px. Below 360px those long-word pills have no outline (3B).
  - The pills are now at most their column less 6px, so **6px apart** at 390px. They are fully rounded, 9.5px.
  - They read "Coming / soon" on two lines.
- **The trial note:** no 🎁, and on phones it moved up 24px: **18px** below the words above it, was 42px. Desktop is unchanged at 42px.
- **The hint** "Tap a feature to see what it does." is kept.
- **Phone names (1B):** "Messenger & Instagram replies" on English pages, so every English name fits in two lines at 390px. At 360px, "Online orders included each month" and "iPhone, iPad and Android kitchen app" still take three lines.

## 3. Checks (`scripts/site-look-2-screens.cjs`)

Run on your running dev server at `hatchgrab.localhost:3000`, Chromium and WebKit.

**Final run: 266 passed, 0 failed.**

| Check | Result |
|---|---|
| **No #EF8B2C, switch ON**: all 12 marketing-page addresses (features ×3 countries, FAQ, compare, about, contact, terms, privacy, country terms, /de/terms, the comparison page), 1440 and 390, both engines. Computed text colour, background, all four borders, outline, text decoration, box shadow, gradients, SVG fill and stroke, and `::before` / `::after` | **0 found**. The scan also fails on the other replaced colours (#16314F, #D9741A, #B45309, #1A2233, #FDF1E4, #FEF1E7, #F6D2B4, #F97316, #EA580C, #FFEDD5, #9A3412, #FFF7ED, and since 2B the blue-greys #2C4766, #5F7A99, #9AAFC4, #3E5472): 0 found |
| Text-grey tokens (2B), every page | `--ink` / `--ink-soft` / `--ink-faint` / `--hero-grey` = #4B5563 / #6B7280 / #9CA3AF / #4B5563 |
| Decision 1B (Features 390) | The phone row reads "Messenger & Instagram replies", the desktop table keeps "Messenger & Instagram auto-replies", and every English name fits in two lines |
| Decision 3B (German, 320) | "Demnächst" has no outline (transparent) and stays inside its column |
| /compare after clicking 8 of its buttons (the browser rewrites the inline styles) | 0 replaced colours, both engines, both widths |
| The orange button hovered (/contact, the comparison page) | **#D55E1A** |
| **Switch OFF**: 11 pages × 1440 / 390 against site-look-1's baselines | **0 differing pixels** on all 22 |
| **Excluded with the switch ON**: truck ordering page, operator sign-in, kitchen screen, dashboard (the last two send a signed-out visitor to sign-in, as in site-look-1), and the live landing /uk | **0 differing pixels** against their baselines, 1440 and 390 |
| **Features at 390** (also RTL /ae, `?pseudo=1`, 320, German) | Every feature row is a button with `aria-expanded` and a 16px #6B7280 + (2 strokes) in a 24 × 24 box at the start (the right in RTL), before the name, visible. Tap: + → − with the description shown → +. Enter opens, Space closes. Transition 0.15s; 0s under reduced motion. English pills read "Coming soon", 6px apart, words inside, fully rounded (German "Demnächst" 6.6px apart at 390; Arabic 23px). Trial note: no emoji, 18px below the lede (42px at 1440). Hint present |
| Sideways scroll | None on any page or width with the switch ON |
| **CLS** (Chromium, switch ON, loading and scrolling to the end) | **0**: /features 390 and 1440, /compare 390, the comparison page 390, /faq 390, /contact 1440, /terms 390 |

Saved in `docs/site-look-2/`:
- switch-ON and switch-OFF full-page captures of every page (`on-*.png`, `off-*.png`);
- `features-390-open-chromium.png` (an open row's −);
- `checks.json`, including each page's remaining orange and navy colours (the "left on purpose" list above).

**tsc** (`npx tsc --noEmit`): 0 errors. **ESLint** on the edited components and the script: clean.

## 4. Files (nothing committed)

- **edited:**
  - `components/public/landing/site-look.css` (the colour overrides, switch-ON only);
  - `components/public/landing/FeaturesCompactRows.tsx` (the +);
  - `components/public/landing/FeaturesPlanTable.tsx` ("Coming soon" and its long-word rule; the note without its emoji; the phone names, 1B);
  - `components/public/landing/features-table-copy.ts` (`PHONE_ROW_NAMES_EN`, 1B);
  - `components/public/landing/features-table.module.css` (the + box, the pills and their no-outline rule below 360px, the note's place on phones).
- **new:** `scripts/site-look-2-screens.cjs`; `docs/site-look-2/`; this report.
- **Older scripts:** some of `scripts/site-look-1-screens.cjs`'s Features checks (switch ON) now fail by design. It is outside this brief's file list and was not edited. It expects:
  - the note's "🎁 Your 3-month…";
  - the old navy #16314F for feature names;
  - every name in two lines at 390 (Decision 1).

## 5. Not done

- **For your next translation round** (no language file was touched):
  - drop the 🎁 from `landingNew.features.trialNote`;
  - add the phone name "Messenger & Instagram replies" as a key, in every language.
- **No real-iPhone pass** and no production build (not allowed).
