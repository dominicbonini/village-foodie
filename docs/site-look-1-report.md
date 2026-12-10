# site-look-1: a "new look" switch for the marketing pages, the Features page for phones, "More than just online ordering."

9 December 2026 · branch batch-2 · **uncommitted** · background work only: with the switch off (the default, and always in production) every page is pixel-identical to before (§3) · no deploy · no database access · your dev server was not restarted · no message files touched.

## Decisions for Dominic

1. **One feature name takes three lines on a 390px phone.** "Messenger & Instagram auto-replies" needs 156px for "Instagram auto-replies" on one line. With three 62px plan columns, the name column has 145px. Every other English name fits in two lines.
   - 1A: leave it (as built);
   - 1B: make the plan columns 58px instead of 62px. Every English name then fits in two lines;
   - 1C: shorten the name on phones only, e.g. "Messenger & Instagram replies" (that is a translated live key, so it means new copy).
2. **The new words are English in every language.** No live key exists for them:
   - the note: "🎁 Your {months}-month free trial includes everything.";
   - the hint: "Tap a feature to see what it does.".

   The nearest key is a sentence inside the page's search description, so I didn't reuse it. For "per month" and "Soon", non-English pages use the live keys:
   - "/ Monat" without the price and slash gives "Monat";
   - "Coming soon" gives "Demnächst", "قريبًا" and so on.

   This adds 2 strings to landing-page-6's untranslated list.
   - 2A: leave the note and hint in English until the copy is translated with the rest of the new landing (as built);
   - 2B: on non-English pages, hide the note and hint until they are translated.

## 0. Flags

- **Nothing arrived garbled, and nothing in the brief contradicted itself.**
- **Two files outside the brief's list, both read-only uses, no edits:**
  - the Features table reuses the live table's stylesheet `components/pricing/plan-table.css` and its sticky-header helper `PlanTableHeadHeight`;
  - the compact rows reuse `components/StickyTableHead.tsx`.
- **The shared PlanTable is not edited.** It is also Manage › Billing's table. The new table is a separate component built from the same data helpers.
- **Two small functions are copied** from `PlanTable.tsx`: `slashBreaks` and `amountBreaks`, the line-break chances for amounts. They are private there, and exporting them would have meant editing the shared file.
- **"/dev/landing-preview turns it on automatically" without editing the preview page** (not in the file list). The preview's new header and new footer, in `components/public/landing/landing-sections.ts`, each carry a tiny invisible helper, `SiteLookAutoOn`, that sets the switch's cookie.
- **The switch is a cookie, so it belongs to one address.** Turned on at `localhost:3000` it does not reach `hatchgrab.localhost:3000`, and the marketing pages only exist on the HatchGrab host. Open the preview at **http://hatchgrab.localhost:3000/dev/landing-preview**, or the phone address, and the marketing pages you open next carry the new look.
- **Older scripts these changes break, outside the file list, not edited or re-run:**
  - `scripts/landing-page-7-screens.cjs` and `scripts/landing-page-8-screens.cjs` expect the old heading "And there's more." and its line, so those checks now fail by design (item C).
  - `scripts/landing-ordering-1-screens.cjs` was already out of date after landing-page-8.
- **With the switch off, two things still differ in development only, and neither is visible in a screenshot:**
  - the dev toggle pill (marked `data-dev-toolbar`, hidden in every check);
  - React's internal ids, which the extra element renumbers.

  In production neither exists (§1).
- **The switch never acts on the landing**, including the live `/uk` landing and the preview, which has its own header and footer choices.

## 1. The switch (A)

**How it works.** A development-only cookie, `hg-look=new`. It is off unless set.
- **Turning it on and off:**
  - the dev pill "Dev · new look: ON / OFF" sits at the top-left of every marketing page, under the header; it flips the cookie and reloads;
  - `?look=new` or `?look=old` on any marketing page does the same;
  - `?pseudo=1` / `?pseudo=0` pseudo-localises the new header's and table's own words while the switch is on;
  - /dev/landing-preview turns it on by itself.
- **Production:** `components/landing/MarketingFrame.tsx` and the Features page load the switch only when `process.env.NODE_ENV !== 'production'`. That is a dynamic import, which a production build removes.
  - On the live site no cookie is read, and the new header, footer, table and their CSS are not in the build.
  - The built-ahead country pages and the 30-day cached comparison pages keep reading no request.
  - The check script verifies these lines in the code (§3, "code").
- **Switch on:** on the marketing pages, the new header (`LandingHeader`) and new footer (`components/public/landing/LandingFooter`) replace the live ones. They are fed exactly as the live ones:
  - the logo goes to the country's landing;
  - Features goes to its /features page;
  - Pricing goes to the landing's #pricing;
  - Help goes to the country's FAQ (else /contact);
  - Log in goes to /login.

  The new header's "Try free" opens the new upload pop-up, which is mounted with it.
  - Nothing in the page bodies changes and no colours swap.
  - One header-related setting follows the new header: on phones it is 60px tall, not 72px, so the sticky offsets under it (the Features table header, the comparison table header, anchors) use 60px. That is `site-look.css`, active only with the switch on.

**Every public marketing page** (all draw their header and footer through `MarketingFrame`, variants "page" and "split"):

| Page | Addresses checked |
|---|---|
| Features | `/uk/features`, `/ae/features` (RTL), `/de/features` (German, table checks); also `/features` → redirects to the country page |
| FAQ | `/uk/faq` |
| Compare (calculator) | `/uk/compare` |
| Comparison page | `/uk/comparison/food-truck-ordering-system` (each country's own section/slug) |
| About | `/about` |
| Contact (HatchGrab host) | `/contact` |
| Terms, Privacy, Country terms | `/terms`, `/privacy`, `/country-terms` |
| A country's legal pages | `/de/terms` (and `/<country>/privacy`, `/country-terms`) |

**There is no separate pricing page.** Pricing is the landing's #pricing section.

**Not touched, and none of them uses the switch:**
- the landing (live and preview);
- the kitchen screen, the operator dashboard, Manage and Admin;
- customer ordering, truck and schedule pages;
- the demo, the apps and e-mails;
- the legal pages inside the native app and on non-HatchGrab hosts (`LegalChrome`);
- Village Foodie.

The script checks this three ways (§3):
- the code: the switch is imported only by `MarketingFrame`, the Features page and `components/public/landing/`; `MarketingFrame` is used by no excluded area;
- the server HTML with the cookie set;
- pixel comparisons.

## 2. The Features page (B, switch on only)

Built as `components/public/landing/FeaturesPlanTable.tsx` (on the server) and `FeaturesCompactRows.tsx` (a small client part that opens and closes rows). It uses the same plan data, rules and messages as the live table.

**At every width:**
- **No Free trial column.**
- **A small cream note above the table:** "🎁 Your 3-month free trial includes everything." The months come from the plan data.

**Below 760px, compact rows:**
- **The plan header, sticky under the site header:**
  - "per month" on the left, small and grey;
  - three 62px columns, one per plan: Pay as you go £0, Pro £29, Unlimited £69, each with the country's price;
  - a 2px navy rule under it.
- **One row per feature:**
  - a ▾ at the start, then the name in 14.5px semi-bold navy, never hyphenated (one exception at 390px, Decision 1);
  - ✓, — or a small "Soon" pill centred under each plan name.
- **"What you pay"** (orders included, our fee, walk-up orders) stays as three plain rows with their amounts. They have no description to open.
- **Each feature row is a real `<button>`** with `aria-expanded` and `aria-controls`:
  - tapping it shows the description in a soft cream panel under the row; tapping again hides it;
  - several can be open at once;
  - Enter and Space work;
  - screen readers hear each plan's name with its tick ("Pro: Included").
- **Section labels** keep the live look (orange small capitals) and stay pinned under the plan header within their section.
- **At the end:** "Tap a feature to see what it does." in small grey.
- **Smallest phones:** below 390px the plan columns narrow to 52px at 320px, so the names keep room. Plan names and pills break only between words.
- **Footnotes, the monthly note and the currency line** are the page's own, unchanged.

**760px and up:** the live table with the descriptions visible, minus the trial column, with the same note above.

## 3. Checks (`scripts/site-look-1-screens.cjs`)

Run on your running dev server. Before any edit I captured every page at 1440 and 390 into `docs/site-look-1/baseline/`. Two captures were 0 pixels apart, so the capture is repeatable.

**Final run: 210 passed, 0 failed** (Chromium and WebKit). TypeScript clean; ESLint clean on every new or edited file.

- **Switch off, every page above at 1440 and 390: 0 differing pixels against the baseline.**
- **Switch on, between the header and the footer** (on /features: above and below the table): **0 differing pixels against switch off on every page and width.**
  - For this comparison only, the new header is held at the live header's 72px and its "Try free" shadow is turned off.
  - The Features tables are held at a whole-pixel height.
  - Without that, everything after the header (phones: 60px against 72px) or after the table moves by 12px or by a fraction of a pixel. Text drawn at a different sub-pixel position anti-aliases differently: the same words, up to 91/255 different on glyph edges.
  - On the comparison page at 390, 2 pixels differ by 1/255 (compositing noise). They are reported, not failed.
  - Plain switch-on screenshots are also saved (`on-*.png`).
- **Features at 390, switch on (Chromium and WebKit):**
  - no trial column; the note above the table;
  - the plan header pinned at the header's bottom while scrolling (60px, two scroll positions);
  - 34 feature rows plus 3 "What you pay" rows, every tick within 1.5px of its plan name's centre;
  - descriptions hidden until tapped; tap opens, a second stays open, tap again closes;
  - keyboard: Tab, Enter, Space. WebKit, like Safari by default, does not Tab to buttons, so there the row is focused directly and Enter / Space are checked.
- **Right-to-left (`/ae/features`), `?pseudo=1`, 320px and German:**
  - no sideways scroll, the ▾ at the start, no word split across lines;
  - names over two lines are listed, not failed: the Arabic kitchen-app name, several German names, everything at 320px.
- **Features at 1440 (and RTL):** 3 plan columns, 34 descriptions visible, the note above, the compact rows hidden.
- **Excluded areas with the switch on:** identical to their baselines (0 pixels), and the cookie changes nothing in their server HTML:
  - the truck ordering page `/trucks/test-kitchen/order`;
  - `/login`;
  - the kitchen screen `/kds/…`;
  - the dashboard `/dashboard`.

  ⚠️ Without a login or a database token, both of which this brief rules out, the kitchen screen and the dashboard send a signed-out visitor to /login. So what's compared is what they render signed out. The code check covers the signed-in screens: neither imports the frame or the switch.
- **CLS 0** with the switch on, while loading and scrolling: /features 390 and 1440, /uk/faq, the comparison page, /terms.
  - The dev pill first caused a 0.003 shift on the comparison page: its wide table briefly resizes the viewport while scrolling, and the pill was pinned to the bottom-right.
  - It is now pinned top-left, which never moves.
- **The live landing `/uk`:** 0 differing pixels against the baseline and against `docs/landing-preview-1/`'s screenshots, with the cookie set and without it.
- **The switch itself:**
  - /dev/landing-preview sets the cookie, and the next marketing page shows the new header and footer;
  - the pill turns it off and on;
  - `?look=new` / `?look=old` work.
- **Item C** is in the preview's server HTML.

## 4. "More than just online ordering." (C)

`components/public/landing/more-built-in-copy.ts`:
- the heading is now "**More than** just online ordering.", with "More than" in the orange;
- the line is now "Stock, events, staff and paperwork, all in one place.".

It is visible in /dev/landing-preview; the live landing has no such section.

## 5. Files

**Edited:**
- `components/landing/MarketingFrame.tsx` (the switch, dev only);
- `app/(public)/(site)/features/page.tsx` (picks the new table, dev only);
- `components/public/landing/landing-sections.ts` (the preview turns the switch on);
- `components/public/landing/more-built-in-copy.ts` (C).

**New in `components/public/landing/`:**
- `site-look.ts`, `site-look-names.ts`, `site-look-chrome.tsx`, `site-look.css`;
- `SiteLookToggle.tsx`, `SiteLookAutoOn.tsx`;
- `features-look.tsx`, `FeaturesPlanTable.tsx`, `FeaturesCompactRows.tsx`, `features-table.module.css`, `features-table-copy.ts`.

**Checks:**
- `scripts/site-look-1-screens.cjs`;
- `docs/site-look-1/`: `baseline/` plus screenshots and `checks.json`.

**To go live later:** remove the two `NODE_ENV` gates (or flip the default), translate the new strings, and then retire the live header and footer.
