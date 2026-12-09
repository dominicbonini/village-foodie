# landing-hero-1: the new landing header and the animated hero (phone order → kitchen tablet)

8 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (checked pixel for pixel, §6) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

STEP 0: the mockup checked against the real product (read-only; nothing in the product changed). I built to the mockup anyway. These are the words and features the mockup shows that the real product doesn't have, or names differently:

1. **"Upcoming" doesn't exist as a status.**
   - The real statuses are New / Confirmed / Modified / Cooking / Ready / Collected / Cancelled / Rejected (`components/dashboard/types.ts:17-26, 343-352`).
   - "Ready" and "Cooking" match. The nearest to "Upcoming" is "New" or "Confirmed".
2. **There are no filter tabs with counts ("All / Ready 3 / Cooking 2 / Upcoming 5").**
   - The orders screen has three plain count boxes, New / Confirmed / Done, and fixed sections: "New — action needed", "Confirmed", "Completed & cancelled (n)" (`dashboard.json:164-169`).
   - Its top tabs are "Orders (n) · + Add order · Menu & Stock · Settings".
3. **Sorted by collection time: matches** (`sortByTimeThenId`; the kitchen screen too).
4. **New orders appearing without a refresh: matches.** A live Supabase subscription, plus a 60-second fallback poll.
5. **The "Collection time" label: matches** (`order.json` collectionTimeTitle). But it is chosen **at checkout**, not on the dish screen. The options are "⚡ ASAP" (with "Around {time}" beneath it) and a "Choose time" dropdown.
6. **The slot format differs.** Customers see a single time ("12:15", or "12:15 PM" in 12-hour countries; `lib/time-utils.ts` formatSlot), not a range with "Today" ("Today 12:15 – 12:30").
7. **"Add to basket" differs.**
   - The real pop-up button is "Add to basket · £9.50" (with the price), and menu rows have an "Add" button.
   - There is no "Added ✓". After adding, the row shows "1 · Add" or a stepper, and a basket bar appears.
8. **There is no sidebar "Dashboard / Orders / Menu / Schedule / Kitchen / Settings".** The real navigation is two separate bars:
   - the orders dashboard: Orders · + Add order · Menu & Stock · Settings, plus Order link / QR code / Kitchen screen;
   - Manage: Menu · Schedule · Social media · Reports · Team · Documents · Settings · Payments · Billing.
9. **"Today's orders" and "Today's menu" are not real headings.**
   - The customer page reads "Order from {truck}", then an event card ("Fri 9 Oct · 12:00 – 14:00 · ● Live" / "Venue · postcode"), not "Market Square · from 12:15".
   - Category sections in capitals ("SIDES", "PIZZAS") **match**.
10. **There is no separate dish screen with a photo.**
    - Dishes are added from the menu row (with an 80px photo if the dish has one).
    - The pop-up exists only for dishes with options or notes. It has no photo, no separate price line and no collection time.

Also for you:

11. **Two contrast pairs added to the deferred list:**
    - the header's "Try free" (white on #F26B1D, 3.05:1, 15px bold);
    - the hero's "Upload my menu →" (3.05:1, 18px bold).

    Both are below the 19px-bold rule. Built as the mockup, for the Figma stage.
12. **The phone menu button has no live behaviour to reuse.** The live header (LandingNav) has no mobile menu. I built a native `<details>` disclosure (no JavaScript) holding Features, Pricing, Help and Log in.
13. **No existing key or target for three things:**
    - **"Help":** a new English string; it links to the country's FAQ page (faqHrefFor), or `/contact` where the country has none.
    - **The menu button's name "Menu":** a new English string.
    - **The hero's new words:** the pills, subtitle, short phone note and both device screens, in `hero-copy.ts`.

    "Try free" reuses `pricing.card.tryFree` (the live pricing cards' key) and opens the live landing's own demo pop-up (`<DemoCta>`), as the live "Try free" buttons do. Everything else reuses the live keys.

## 0. Flags

- **Nothing in the prompt arrived garbled. No instructions contradicted each other.**
- **Your two mid-work requests (8 Dec):**
  1. **The logo is larger** in the new header: 168px wide on desktop (the live header's and the dashboard's width) and 128px on phones. The mockup had 128 and 110px.
  2. **"New header + hero" is now the default** in `/dev/landing-preview`. "Current" brings back the live header and hero.
- **One older check now fails, only because of that new default:** `scripts/landing-sections-timing-1.cjs`, 4 checks (32/36). Its chalkboard check:
  - opens `/dev/landing-preview` with its default state;
  - counts any `data-phase` change as the chalkboard's, so it now catches the hero's;
  - expects the chalkboard to start while the hero (now on the page, and correctly first) holds it back.

  The behaviour is what this brief asks for. The test needs `?s=hero:current,…` added to its preview address, which is a one-line change in a file outside this brief's list, so I didn't make it. It passed 36/36 with the old default, after the coordinator change. Say if you want it updated.
- **The two mockups differ, and I followed each at its width.** The phone mockup has **no trust strip** and a **shorter 60-second note** ("See your menu working in under 60 seconds. No signup. No card."). Desktop shows the strip and the full note.

## 1. What was built (files, all new unless marked)

| File | What |
|---|---|
| `components/public/landing/LandingHeader.tsx`, `landing-header.module.css`, `landing-header-copy.ts` | The header (server component, no script) |
| `components/public/landing/HeroOrderDemo.tsx`, `hero.module.css`, `hero-copy.ts` | The hero (server component): text block and device drawing, the START frame in the HTML; animation and end frame in CSS |
| `components/public/landing/HeroIsland.tsx` | The tiny client island: the load and play rules |
| `components/public/landing/hero-animator.ts` | The animator chunk: switches the section to "go" |
| `components/public/landing/hero-photo-credits.ts` | The six source photos (not shown on the page) |
| `components/public/landing/section-motion.ts` (edited) | `playInTurn` takes options: `ready` (a unit's own readiness test) and `priority`; plus `nudgeTurns()` |
| `components/public/landing/landing-sections.ts` (edited) | The hero entry's `new` variant (header + hero together), `newLabel`, `defaultVariant` |
| `app/(app)/dev/hero-section/page.tsx` | `/dev/hero-section`: header + hero alone, with Replay (the chalkboard preview's ReplayFrame, imported) |
| `app/(app)/dev/landing-preview/` page, state and toolbar (edited) | The "New header + hero" choice, now the default; it hides the live header while chosen |
| `public/landing/hero/` | Seven images (below) |
| `scripts/landing-hero-1-screens.cjs` | The checks |

**Header**
- **Desktop (≥ 760px):**
  - the wordmark (`public/logos/hatchgrab-wordmark.svg`) links to the landing, as the live header does (`#` on the landing);
  - Features → the country's `/features`, Pricing → `#pricing`, Help → FAQ;
  - "Log in" (white, outlined) → `/login`; "Try free" (orange) → the demo pop-up.
- **Phones:** the wordmark, "Try free" and the menu button.
- It is sticky, like the live header. Every size is a `--hh-*` token.

**Hero text block:**
- three pills;
- the H1 (live key `landing.hero.title`, "food trucks." in orange);
- the subtitle;
- "Upload my menu →" (live key, the demo pop-up);
- the 60-second note (live `landing.hero.ctaNote` on desktop, the short phone note from `hero-copy.ts` on phones);
- the dashed trust strip (live `landing.trust.*`, its first clause bold as the mockup).

`t.raw` isn't available with precompiled messages, so `heroWordsFor()` reads the tagged strings with `t.markup` and markers. Every `--hero-*` size is a token.

**Devices:** one drawing at a design size of **952 × 480**, scaled uniformly to fit:
- `.stage` is a size container with `aspect-ratio: 952/480`, max 952px wide and centred, so its space is reserved;
- every size inside is `calc(<design px> * var(--u))`, where `--u` is the container's width / 952;
- it is 952 × 480 at 1440, 720 × 363 at 768 and 350 × 176 at 390.

**What the drawing shows:**
- **Tablet:** no status bar; the logo at top left; the sidebar (Orders bold); "Today's orders"; the tabs; the five rows.
- **Phone, start screen:** "Today's menu", "Market Square · from 12:15", then SIDES and PIZZAS with the six dishes, rows 60px apart with 46px photos.
- **Phone, dish screen:** photo, name, description, £8.50, "Collection time", three slots, "Add to basket".
- All words, names, prices and times are in `HERO_COPY` (typed).
- **Accessibility:** the drawing is one `role="img"` labelled "A customer orders a Margherita on their phone and it appears on the kitchen tablet."; everything inside is `aria-hidden` and nothing in it is focusable.

**RTL:** logical properties throughout, and `--dir` mirrors every horizontal move:
- the phone moves to the left of the tablet;
- the dish screen slides in from the other side;
- the ticket flies the other way.

**Pseudo-localisation (`?pseudo=1`):**
- The copy and the live-key words are pseudo-localised; the image names and row statuses stay as they are.
- Long text inside the drawing ends in an ellipsis.

**Images**
- Copied from `~/Downloads/hero-photos/processed/`:
  - `thumb-garlic-bread`, `thumb-pepperoni`, `thumb-veggie`, `thumb-special`, `thumb-four-cheese` and `thumb-margherita` (160 × 160, shown at 46 × 46);
  - `detail-margherita` (330 × 210, shown at 165 × 105).
- They are served through `next/image`, the project's image setup, which already sends WebP, so **no separate WebP files** were made.
- Thumbnails load eagerly; the hidden dish photo loads eagerly at low fetch priority.
- `hero-photo-credits.ts` records the six source photos: margherita-1 (Inna Gurina), pepperoni-2 (David Foodphototasty), special-1 (David Foodphototasty), four-cheese-1 (Artem Mihailov), veggie-2 (Zayed Ahmed Zadu) and garlic-bread-2 (Rodrigo Rodrigues | WOLF Λ R T). Each has its photo page and "Unsplash License".

## 2. The animation (once per visit; transform, opacity and clip-path only)

| Time (s) | What happens |
|---|---|
| 0.40–1.70 | the menu scrolls up 78px |
| 1.80 | a tap on Margherita; the row tints (an overlay's opacity) |
| 2.15–2.60 | the dish screen slides in; the menu shifts 30% behind it |
| 3.00 | a tap on 12:30 – 12:45 |
| 3.15 | the selection moves (crossfaded "selected" layers and bold/plain text, so nothing changes size) |
| 3.85 | a tap on "Add to basket" |
| 3.95 | the button presses |
| 4.05 | "Added ✓" |
| 6.15 | back to "Add to basket" |
| 4.25–5.00 | the ticket flies into the list and fades |
| 4.75–5.15 | rows from 12:45 slide down a row (transform) and the card grows a row |
| 4.95 | the new row appears, its orange tint fading 5.40–7.60 |
| 5.05 | Upcoming 5 → 6 |
| 7.6 | it stops and stays still |

How the card grows without moving anything: it is drawn at its full six-row height and clipped to five rows with `clip-path`, which opens; its rounded foot moves down with a transform. The space is reserved.

The **end frame** (reduced motion, Save-Data, 2G) is static CSS: the dish screen, 12:30 selected, the new row present, Upcoming 6.

## 3. Loading and play rules

- **Server-rendered start frame.** Header, text and both screens are server-rendered real markup in the START frame (no `data-phase`). The H1 is the LCP element, there are no new fonts, and there is no layout shift.
- **When the animator loads.** HeroIsland waits for the window's load event plus an idle moment (`requestIdleCallback`, or 200ms where it's missing), then `import()`s the animator (its own chunk).
- **When the hero is ready.** 600ms after the animator arrives, and only once **≥ 50% of the hero is in view**, held for 150ms.
- **First in line.** The hero is registered as the **first, priority unit** of the existing play coordinator: while it hasn't played and is on screen (≥ 10%), nothing else starts. Scrolled off screen, it blocks nothing.
- **Reduced motion, Save-Data, 2G:** the END frame, and the animator is never fetched.
- **Without JavaScript:** the start frame stays.

## 4. Dev pages

- **`/dev/hero-section`:** header + hero alone, with Replay (dev only). `?country=xx` (`ae` for right to left) and `?pseudo=1`. A spacer below, so the hero can be scrolled away.
- **`/dev/landing-preview`:** the hero row's toolbar buttons read "current / **New header + hero** / hidden".
  - New header + hero is the **default** (your request).
  - While it's chosen, the live header (MarketingFrame's nav) is hidden and the new header shows in its place.
  - "All current" still equals the live `/uk` page pixel for pixel (landing-preview-1, 44/0).

## 5. Check results

`node scripts/landing-hero-1-screens.cjs` → **46 passed, 0 failed** (Chromium and WebKit, re-run after the logo and default changes). Screenshots are in `docs/landing-hero-1/`.

| Check | Result |
|---|---|
| Pages | `/dev/hero-section` (also `?country=ae`, `?pseudo=1`) and `/dev/landing-preview` (default, and `?s=hero:new`): all 200 |
| Server HTML | the START frame; menu, orders, dish screen and H1 are real markup; one `role="img"`; thumbnails eager, dish photo eager at low priority |
| 1440 / 768 / 390 (start frames) | no sideways scroll; the drawing 952 × 480 / 720 × 363 / 350 × 176 (ratio 1.983 everywhere); header nav and Log in on desktop, menu button on phones; the phone menu opens with Features, Pricing, Help, Log in; nothing focusable in the drawing |
| Frames at 0, 2.5, 4.2 and 8s (1440 and 390, the animations seeked) | **0s** the menu; **2.5s** the menu scrolled and the dish screen sliding in; **4.2s** 12:30 selected and "Added ✓" fading in (the ticket leaves at 4.25s); **8s** the new row, Upcoming 6, rows shifted, "Add to basket" again |
| Reduced motion; Save-Data | the END frame; no animator fetched |
| Load rules | the animator fetched 70ms (Chromium) / 305ms (WebKit) after the load event; the hero started 775 / 776ms after it arrived (≥ 600) |
| Not in view | scrolled away (0% in view), it does not start; back in view, it plays |
| LCP and layout shift (Chromium) | **the LCP element is the H1** at 1440 and 390; **CLS 0** loading and playing; the hero's height unchanged |
| RTL (`ae`) | mirrored (the phone left of the tablet); no sideways scroll; nothing outside the section |
| `?pseudo=1` | no sideways scroll; nothing outside the section; header height unchanged |
| Preview "New header + hero" | the live header hidden, the new one shown; the hero plays first and the chalkboard (on screen too) starts **7.60s** later |
| JS size | dev server: the **animator is its own chunk, 1.0 KB gz** (Turbopack's dev wrapper included); the island is bundled in a 15.8 KB gz dev chunk with the page's other client code, so that figure says nothing about the island. Minified estimate (esbuild): **HeroIsland ≈ 2.0 KB gz** including the shared `section-motion.ts` (already loaded by the other two islands on the landing); **hero-animator ≈ 0.1 KB gz**. Re-measure on a production build. |
| **Live landing unchanged** | `http://hatchgrab.localhost:3000/uk` at 1440 and 390: the same size and **0 visibly different pixels** against landing-preview-1's screenshots of it (taken before this work). No file under `app/(public)`, `components/landing`, `lib` or `messages` changed. |

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors; ESLint is clean on `components/public/landing/`, the three `/dev` folders and the new script.

**Older section scripts:**
- **With the old default** (and the coordinator change), all nine passed: polish-2 32/0, polish-1 46/0, sequence-1 18/0, design-2 104/0, timing-1 36/0, what-it-does-1 61/0, chalkboard-section-1 132/0, landing-sections-perf-1 100/0, landing-preview-1 44/0.
- **After the default change**, the four that load the preview were re-run: sequence-1 18/0, polish-1 46/0, landing-preview-1 44/0, and **timing-1 32/4**. The cause is the default, not a regression (§0).

## 6. git status

- **New paths:** `components/public/landing/` (the new hero and header files), `app/(app)/dev/hero-section/`, `public/landing/hero/`, `scripts/landing-hero-1-screens.cjs`, `docs/landing-hero-1/` and this report.
- **Edited:** `section-motion.ts`, `landing-sections.ts`, and the landing preview's page, state and toolbar.
- All untracked or uncommitted.
- `next.config.ts` shows `M` from the earlier phone-address change, not from this work.

## 7. Not done

- **No real-iPhone or Figma pass.** Every size is a token for the Figma.
- **The new hero carries no JSON-LD.** The live hero section holds the landing's structured data; when the live page is built from the list, it must keep it.
- **One cosmetic point in right to left:** the English sample sentences show their full stop at the start, which is normal for untranslated English in an RTL page. It goes away with translation.
- **`landing-sections-timing-1.cjs`** is not updated for the new default (§0).
- **No production build** (not allowed).

## 8. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/hero-section**
- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview** (now opens with the new header + hero)

## 9. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 8 December 2026 — THE NEW LANDING HEADER AND THE ANIMATED HERO (phone order → kitchen tablet), background work.**
> - `LandingHeader` (wordmark 168 / 128px; Features · Pricing · Help; Log in; Try free → the demo pop-up; a phone `<details>` menu) and `HeroOrderDemo`:
>   - a server-rendered START frame; the devices drawn at 952 × 480 and scaled by `--u`;
>   - all words in `hero-copy.ts` except the live keys (`landing.hero.*`, `landing.trust.*`, `landingNav.*`, `pricing.card.tryFree`);
>   - a 7.6s CSS animation, transform / opacity / clip-path only;
>   - the END frame for reduced motion / Save-Data / 2G.
> - `HeroIsland`: the animator is imported after load + idle; the hero is ready 600ms later at ≥ 50% in view; it is the coordinator's FIRST, priority unit (`playInTurn(…, { priority, ready })`). The H1 is the LCP element; CLS 0.
> - `/dev/hero-section`. `/dev/landing-preview`'s "New header + hero" is the default (Dominic, 8 Dec).
> - Images in `public/landing/hero/` via `next/image`; credits in `hero-photo-credits.ts`.
> - Checks: `scripts/landing-hero-1-screens.cjs` 46/0; the live landing unchanged pixel for pixel.
> - Contrast pairs deferred to the Figma: the header's "Try free" (15px bold) and the hero's "Upload my menu →" (18px bold), white on #F26B1D, 3.05:1.
> - Open items:
>   - the mockup vs the real product, "Decisions for Dominic" 1–10 in docs/landing-hero-1-report.md;
>   - "Help" and "Menu" need message keys; the hero copy needs to move into the message files;
>   - JSON-LD for the new hero;
>   - update `landing-sections-timing-1.cjs` for the new preview default;
>   - add `scripts/landing-hero-1-screens.cjs` to the by-hand list.
