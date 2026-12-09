# landing-hero-3: the hero moved to the v3 mockups

8–9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (0 differing pixels, §3) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

I re-checked landing-hero-1's Decisions 1–10 and landing-hero-2's five tablet items against v3. Most are now settled:
- **Settled by v3:**
  - hero-1 1 ("Upcoming"), 2 (filter tabs), 6 (the slot format), 7 ("Add to basket"), 8 (the sidebar), and 9's headings ("Order from {truck}" is the real key);
  - hero-2 1–4 ("Orders today", "Next collection", "Kitchen capacity", "Taking orders"): all gone with the sidebar and the summary boxes.
- **Matched the product already, and still do:** hero-1 3 (sorted by time), 4 (new orders without a refresh), and hero-2 5 (order totals).

**What still differs from the real product:**

1. **The dish screen is a simplification** (hero-1 5 and 10, as you expected).
   - In the product, a dish is added from its menu row. The collection time is chosen **at checkout** ("⚡ ASAP", or a "Choose time" dropdown), and "Place order" is the checkout's button.
   - The drawing puts the photo, three time buttons and "Place order · £8.50" on one dish screen.
   - "Order placed ✓" is a new English string. I found no such confirmation key.
2. **One list, not sections.**
   - The real orders screen groups orders into fixed sections: "New — action needed", "Confirmed", "Completed & cancelled (n)".
   - So a new order would sit at the top under "New — action needed", not third in a time-sorted list mixing Ready, Cooking, Confirmed and New. Built as v3 shows.
3. **The Orders tab's count.** The real tab reads "Orders (5)", with brackets. The drawing shows "Orders 5" as v3 does: the key's no-count form "Orders", plus the number. The real top bar also has Order link / QR code / Kitchen screen, which v3 leaves out.
4. **The event line.**
   - The real event card reads "Fri 9 Oct · 12:00 – 14:00 · ● Live", with the venue on a second line.
   - The drawing has "Today · 17:00 – 21:00 · ● Live · Market Square" on one line. "Today" is a new English string; "● Live" is the real key (`dashboard.eventBar.status`, tone live).
5. **Still deferred from hero-1 (11):** two contrast pairs. The header's "Try free" and the hero's "Upload my menu →" are white on #F26B1D (3.05:1), below the 19px-bold rule.

**Your answer on item 8 (9 Dec): A.** The phone trust card keeps the live key, "Cancel anytime, no contract", translated everywhere, instead of the mockup's shorter "Cancel anytime". It fits on one line beside "No card needed" at 390px.

## 0. Flags

- **Nothing arrived garbled.** One contradiction, in item 8 ("✓ Cancel anytime" vs "reuse the live trust keys"): I stopped and asked, and you chose A (above).
- **"As the Figma" (item 8).** There is no Figma file in this brief, so I read it as the v3 mobile mockup.
- **Readings where the prompt left room:**
  - **Compact columns.** Item 7 says only "the list without the price column". I used the mobile mockup's proportions (time 40 / name 90 / dish 110 / status 70). Four even columns would cut off names and dishes at 10.5px.
    - In both drawings, the time column is at least as wide as its text, so a 12-hour "5:15 PM" fits. On desktop the five columns are still exactly even (checked: 133 / 133 / 132 / 133px apart at 1440).
  - **The clock icon.** The mockup draws a plain orange ring. I added two small hands so it reads as a clock. Remove the `.noteIcon::before` / `::after` rules to get the plain ring back.
  - **The card growing.** The mockup animates the card's height (201 → 241). I kept the transform / opacity / clip-path-only rule: the card is drawn full height and clipped, and its rounded foot moves down. It looks the same.
- **One fix found by the checks.** The name and dish columns had no CSS rule, so the CSS module emitted no class names for them. Each now has a one-line rule (no visual change).
- **Sample prices stay in £ in every country** (the US page shows £8.50 beside "5:30 PM"), as in hero-1 and hero-2. They are sample data in `hero-copy.ts`.
- **The phone's status-bar clock "9:41"** is part of the phone drawing, not an order time, so it does not go through `formatSlot`.
- **Old times are left in comments in three files outside this brief's list:**
  - `what-it-does-animator.ts` and `what-it-does.module.css` mention "12:45";
  - `scripts/landing-sections-polish-2.cjs` mentions 12:15 / 12:30 / 12:45 / 13:00.

  The code reads the slots by position, and every script passes.
- **`scripts/landing-hero-2-screens.cjs` is superseded** by `landing-hero-3-screens.cjs`. It encodes the v2 tablet (summary boxes, "Upcoming", "Add to basket"), so it would now fail. It is left as the record of that round.

## 1. What changed

**Tablet, desktop drawing** (`HeroOrderDemo.tsx`, `hero.module.css`, `hero-copy.ts`):
1. The sidebar, "Taking orders", "Today's orders", the summary boxes and the filter tabs are gone. In their place is the real top bar:
   - a white 48px bar, with the logo (74 × 16) at the top left;
   - the tabs **"Orders 5"** (orange, active; becomes **6** when the order lands), **"+ Add order"**, **"Menu & Stock"**, **"Settings"**;
   - all four from the real keys (`dashboard.tabs.*`);
   - no status bar.
2. **Count boxes:** **New 0** (orange; becomes **1**), **Confirmed 5**, **Done 8**. The labels are the real keys (`dashboard.orders.statNew` / `statConfirmed` / `statDone`). Each box is 38px tall, label left, value right.
3. **One list sorted by time, 690 wide.** That is the part of the tablet the phone leaves clear: 14 + 16 + 690 = 720, under the phone's 735, so every status pill shows.
   - Five even columns: time (bold), name, dish, price (bold), status. Rows are 40 apart at 11.5px.
   - The statuses use the real names (`orderCard.status`) in the v3 colours: Ready green, Cooking orange, Confirmed indigo.
   - The rows: Sarah Mullins 17:15 Ready, James Carter 17:30 Cooking, Emma Wilson 17:45, Tom Davis 18:00, Lisa Brown 18:15 (the last three Confirmed).
4. **Ben Hughes 17:30, 1 × Margherita, £8.50 lands third**, as **"New"** (white on #C2410C), with the fading orange tint. The rows below slide down one row.
   - The ticket reads **"17:30 · 1 × Margherita"** and lands on that row (checked at the end of its flight in every layout).
   - Timings unchanged.

**Phone:**
5. The heading is **"Order from Bella Pizza"** (`order.orderFrom`). The line under it reads **"Today · 17:00 – 21:00 · ● Live · Market Square"**, with "● Live" in green. The menu is unchanged.
6. **The dish screen:**
   - single times **17:15** (selected at first), **17:30** (tapped) and **17:45**, under "Collection time" (`order.collectionTimeTitle`);
   - the button reads **"Place order · £8.50"** (`order.placeOrder` + the price), then **"Order placed ✓"**, then back, at the same times as before.
   - **Every time goes through the real `formatSlot`** with the page country's settings: the rows, the ticket, the slots and the event hours. A new `heroTimeOf(country row)` builds those settings from the row the page has already read.
   - A 12-hour country gets "5:30 PM" (checked on `?country=us`; the US key there reads "Pickup time"). A 12-hour event line wraps to a second line that still ends above the menu.

**Below 760px, a second drawing (7):**
- Design size **587 × 440**, scaled to the content width (350 × 262 at 390).
- The **tablet is 480 × 336** (14px bezel, radius 32), vertically centred at y 52. The **phone overlaps at x 370**.
- A smaller top bar (40px; the tabs Orders / + Add order / Menu & Stock, with no Settings), the three boxes, and the list without the price column. Rows are 32 apart at 10.5px; the pills are 9px.
- The ticket lands at 110 / 231. Its flight starts at 300 / 128 → 275 / 116, and the rows slide 32.
- It is the same DOM as the desktop drawing: every coordinate is a `--hd-*` token, switched in the one media query.

**Phone text block (8):**
- A clock icon, then the full live 60-second note as one paragraph: "Upload a photo of your menu and see it working in under 60 seconds. No signup. No card." (13.5px).
- Then a white rounded card: "🎁 First 3 months completely free, everything unlocked" (bold), over "✓ No card needed  ✓ Cancel anytime, no contract", with orange ticks. All three are the live trust keys.
- The short phone note (`noteShort`) is gone. The desktop text block is unchanged: the note beside the button and the dashed strip.

**End frame (9):** reduced motion, Save-Data and 2G show the v3 END frame: the dish screen with 17:30 selected, Ben Hughes's New row third, New 1 and Orders 6.

**Other files:**
10. **`scripts/landing-sections-timing-1.cjs`** now pins `?s=hero:current,chalkboard:new,does:new,steps:current,testimonial:current,pricing:current,final:current` → **36 / 36**. This closes the open item from landing-hero-1 and -2.
11. **`what-it-does-copy.ts`:**
    - "Luca's Pizza" → **"Bella Pizza"** (its only occurrence);
    - the slots → **17:15, 17:30, 17:45 (struck through, as 12:45 was), 18:00**;
    - the animation is exactly as before: 17:15 highlighted first, then 17:30.

**Also edited:**
- `landing-sections.ts` and `app/(app)/dev/hero-section/page.tsx` pass the country's time settings.
- The dev page's `?pseudo=1` keeps the times and status keys unchanged.
- `hero-animator.ts` has its timeline comment updated.

## 2. Check results

`node scripts/landing-hero-3-screens.cjs` → **86 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-hero-3/`.

| Check | Result |
|---|---|
| Pages | `/dev/hero-section` (also `?country=ae`, `?country=us`, `?pseudo=1`), `/dev/landing-preview` (default and `?s=hero:new`), `/dev/what-it-does`: all 200 |
| Server HTML | the v3 START frame: no `data-phase`; the tabs, boxes, rows, totals, statuses, "Order from Bella Pizza", "● Live", the slots and "Place order · £8.50" are real markup; none of v2's words; one `role="img"` |
| `?country=us` | rows "5:15 PM" …, the ticket "5:30 PM · 1 × Margherita", the event hours "5:00 PM – 9:00 PM", the slots |
| 1440 / 768 | the desktop drawing (952 × 480 / 720 × 363); 4 tabs; New / Confirmed / Done; 5 even columns; rows 40 apart; the phone at x 735; every pill clear of the phone (card ends 964, phone starts 979 at 1440); the note beside the button, the dashed strip |
| 390 | the compact drawing, 350 × 262 (ratio 1.334); 3 tabs; 4 columns (no price); rows 32 apart; the tablet vertically centred; the phone at x 370; every pill clear; the clock note and the white trust card with 🎁 and orange ticks |
| Frames at 0 / 4.6 / 8s (1440, 768 and 390) | **0s:** the menu, 17:15 selected, Orders 5, New 0. **4.6s:** the dish screen, 17:30 selected, "Order placed ✓", the ticket flying. **8s:** Sarah / James / **Ben Hughes "New"** / Emma / Tom / Lisa, rows down one row (40 or 32 design px), Orders 6, New 1, "Place order" again. **The ticket lands on Ben Hughes's row** (4.85s). |
| Reduced motion, Save-Data, 2G (1440 and 390) | the v3 END frame; no animator fetched |
| 1440 × 700 | on load 6% of the devices show: the animator was fetched after load, but the hero **has not started**. A 150ms pass through full view: still not started. Scrolled fully into view: it **starts 407ms later** (Chromium) / **408ms** (WebKit). |
| LCP / layout shift (Chromium) | the **H1 is the LCP element** at 1440 and 390; **CLS 0** loading and playing |
| RTL (`ae`), `?pseudo=1`, `us` | mirrored; no sideways scroll; nothing outside the section; pseudo leaves the times as they are |
| Preview (the default "New header + hero", 1440 / 768 / 390) | the live header hidden; the hero plays first; the chalkboard starts **7.60s** later |
| JS (dev) | the animator is its own chunk, 1.06 KB gz (unchanged). The new keys are read on the server only (the hero is a server component). |
| **Live landing unchanged** | `http://hatchgrab.localhost:3000/uk` at 1440 and 390: the same size and **0 differing pixels** against landing-preview-1's screenshots |

**The other landing scripts, re-run afterwards (all Chromium + WebKit, all passing):**
- `landing-sections-timing-1` **36 / 0**
- `what-it-does-1-screens` **61 / 0**
- `chalkboard-section-1-screens` **132 / 0**
- `landing-preview-1-screens` **44 / 0**
- `landing-sections-design-2` **104 / 0**
- `landing-sections-perf-1` **100 / 0**
- `landing-sections-polish-1` **46 / 0**
- `landing-sections-polish-2` **32 / 0**
- `landing-sections-sequence-1` **18 / 0**

Each re-run rewrote its own `docs/<script>/` screenshots.

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/`, the dev page and both scripts.

**Files changed** (all untracked, inside this brief's list):
- `components/public/landing/`: `hero-copy.ts`, `HeroOrderDemo.tsx`, `hero.module.css`, `hero-animator.ts` (comment), `landing-sections.ts`, `what-it-does-copy.ts`
- `app/(app)/dev/hero-section/page.tsx`
- `scripts/landing-sections-timing-1.cjs`
- `scripts/landing-hero-3-screens.cjs` (new)
- `docs/landing-hero-3/` and this report

Notes:
- No file under `app/(public)`, `components/landing`, `lib` or `messages` changed.
- `next.config.ts` still shows `M` from the earlier phone-address change.
- Nothing was committed.

## 3. Not done

- **No real-iPhone or Figma pass.** Sizes stay as tokens (`--hero-*` for the text, `--hd-*` per drawing) in `hero.module.css`.
- **`landing-hero-1-screens.cjs` and `landing-hero-2-screens.cjs`** are not updated (superseded, §0).
- **No production build** (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/hero-section**: the compact drawing, the clock note and the trust card. Add `?country=us` for 12-hour times.
- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — THE HERO TO THE V3 MOCKUPS: THE REAL DASHBOARD'S WORDS, A COMPACT DRAWING ON PHONES (background work).**
> - landing-hero-3. The tablet:
>   - the real top bar (logo; Orders 5 → 6, + Add order, Menu & Stock, Settings; `dashboard.tabs.*`);
>   - the count boxes New 0 → 1 / Confirmed 5 / Done 8 (`dashboard.orders.stat*`);
>   - one list sorted by time, 690 wide, in five even columns with the real statuses (`orderCard.status`);
>   - Ben Hughes's "New" order lands third; the ticket "17:30 · 1 × Margherita" lands on it.
> - The phone: "Order from Bella Pizza" (`order.orderFrom`), "Today · 17:00 – 21:00 · ● Live · Market Square", single slots 17:15 / 17:30 / 17:45, "Place order · £8.50" → "Order placed ✓". Every time goes through `formatSlot` with the country's settings (`heroTimeOf`).
> - Below 760px, a compact 587 × 440 drawing: tablet 480 × 336 centred, the phone at x 370, no Settings tab, no price column, 32px rows. Same DOM; the coordinates are `--hd-*` tokens.
> - The phone text block: a clock icon + the full 60-second note, and a white trust card ("🎁 First 3 months…", "✓ No card needed", "✓ Cancel anytime, no contract" — the live key; Dominic, 9 Dec: A).
> - The what-it-does copy: Bella Pizza; slots 17:15 / 17:30 / 17:45 (full) / 18:00.
> - `landing-sections-timing-1.cjs` pins the preview's variants (36/36).
> - Checks: `scripts/landing-hero-3-screens.cjs` 86/0 (supersedes hero-2's script); the live landing unchanged.
> - Open items:
>   - "Decisions for Dominic" 1–5 above: the dish-screen simplification, one list vs sections, "Orders 5" vs "Orders (5)", the event line, contrast;
>   - add `scripts/landing-hero-3-screens.cjs` to the by-hand list;
>   - close the timing-1 preview-default item.
