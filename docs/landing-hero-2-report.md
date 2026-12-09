# landing-hero-2: the hero updated to the v2 mockup

8 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (0 differing pixels, §4) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

Landing-hero-1's Step 0 list (its points 1–10) still stands. Checked against the real product (read-only), the new tablet items are:

1. **"Orders today" (14 → 15): not in the product.** The real orders screen has three count boxes, **New / Confirmed / Done** (`messages/ns/en-GB/dashboard.json:164-166`); "today" appears only in "No orders yet today".
2. **"Next collection" (12:15): not in the product.** No such box or label exists.
3. **"Kitchen capacity" (4 pizzas / 10 min): named differently and in another place.** "Kitchen capacity" exists only as a **settings section** (Manage › Menu › Kitchen capacity; `dashboard.json:237`), measured as items per collection slot ("Total capacity", items). It is not a summary on the orders screen, and not written as "N pizzas / N min".
4. **"Taking orders" (green badge): named differently.** The kitchen screen shows the event as "● Live" / "⏸ Paused" (`kds.json:77`) and "⏸ Orders paused — customers cannot order" (`kds.json:66`). Customers see "Not accepting orders".
5. **Order totals in the list: exist.** The real order card shows each order's total (`components/dashboard/OrderCard.tsx:1303`, hidden only when amounts are hidden).

All five are built as the mockup shows, with their words and prices in `hero-copy.ts`.

## 0. Flags

- **Nothing in the prompt arrived garbled. No two instructions conflict, so I did not stop.** Two readings to note:
  - **"Five evenly spaced columns".** The v2 mockup's columns start at 14 / 100 / 232 / 372 / 470px, which is close to even but not exact. I built **five equal columns** (a CSS grid, `repeat(5, 1fr)`) as the prompt says. Each column lands within about 30px of the mockup's position, and every pill stays fully visible.
  - **The 600ms wait is gone with the old rule.** Point 6 replaces landing-hero-1's "600ms after the animator, ≥ 50% of the hero in view". The new rule's 400ms hold takes its place, matching the v2 mockup's own script (`IntersectionObserver` at 0.99, then 400ms). Everything else is kept: it waits for the load event plus an idle moment, plays once per visit, goes first in the play coordinator, and blocks nothing when scrolled away.
- **`scripts/landing-hero-1-screens.cjs` is superseded** by `landing-hero-2-screens.cjs`, which runs the same checks updated for v2. The hero-1 script still encodes hero-1's frames (2.5s / 4.2s), its 44px rows and the 600ms rule, so it would now fail on those. It is left as the record of that round; run hero-2 instead.
- **Still open from landing-hero-1:** `scripts/landing-sections-timing-1.cjs` fails 4 chalkboard checks because the preview now opens with the new hero by default. It needs a one-line address change.

## 1. What changed

**Tablet (`HeroOrderDemo.tsx`, `hero.module.css`, `hero-copy.ts`):**
1. **Three summary boxes** under "Today's orders":
   - "Orders today" **14** (becomes **15** at 5.05s, the moment "Upcoming 5" becomes "Upcoming 6");
   - "Next collection" **12:15**;
   - "Kitchen capacity" **4 pizzas / 10 min**.

   Each box is 46px tall, 8px apart, with an 8.5px label and a 13px bold value. The heading moved to 16px and the **tabs moved below the boxes** (to 102px).
2. **The list area is 575 wide** (the boxes, the tabs and the card): the part of the tablet the phone leaves clear. The screen's 14 + the sidebar's 122 + 18 + 575 = 729, which is under the phone's 735, so **every status pill is fully visible** (checked at 1440, 768 and 390).
3. **Five evenly spaced columns**: time (bold), name, dish, price (bold), status.
   - Totals: Sarah Mullins £17.00, James Carter £9.50, Ben Hughes £8.50, Emma Wilson £9.00, Tom Davis £17.00, Lisa Brown £10.50.
   - **Rows 40px apart** (were 44), at 11.5px (was 11); pills have 10px padding.
   - The card is drawn at six rows (241) and clipped to five (201), so the new order fits.
4. **"Taking orders"** at the bottom of the sidebar: a green badge with a dot.
5. **The ticket lands at 234** (was 224); its flight starts 130 / 118 down (was 140 / 128). **The rows slide 40px** (was 44), and the card's clip opens by 40px. Every other timing is unchanged.

**When it plays (`HeroIsland.tsx`, `section-motion.ts`):**
6. The hero is **ready** once the animator has loaded and the **whole device group** (tablet + phone, the `role="img"`) has been **fully in view, at least 99% visible, for 400ms**. If the group is taller than the visible viewport, the coordinator's rule applies instead (`inFullView`: it fills at least 85% of it).
   - The coordinator gained one option, `holdMs` (a unit's own hold time; the hero's is 400ms).
   - The hero is still the first, priority unit, plays once per visit, waits for load + idle (`nudgeTurns()` checks at once if the devices are already in view), and blocks nothing off screen (under 10% visible).

## 2. Check results

`node scripts/landing-hero-2-screens.cjs` → **46 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-hero-2/`.

| Check | Result |
|---|---|
| Pages | `/dev/hero-section` (also `?country=ae`, `?pseudo=1`) and `/dev/landing-preview` (default, `?s=hero:new`): all 200 |
| Server HTML | the START frame: no `data-phase`; the boxes, totals, "Taking orders", menu, dish screen and H1 are real markup; one `role="img"`; thumbnails eager, dish photo eager at low priority |
| 1440 / 768 / 390 | no sideways scroll; the drawing 952 × 480 / 720 × 363 / 350 × 176 (ratio 1.983); the header right for each width; **three summary boxes**; **all six status pills fully visible and clear of the phone** (the card ends at 974, the phone starts at 979 at 1440) |
| Frames at 0 / 4.6 / 8s (1440 and 390; the animations seeked) | **0s:** the menu, Orders today 14. **4.6s:** the dish screen, 12:30 selected, "Added ✓", the ticket in flight, rows not yet moved. **8s:** the new row, rows moved one row (40px at 1440), Upcoming 6, **Orders today 15**, "Add to basket" again. |
| Reduced motion; Save-Data | the END frame (dish screen, 12:30, the new row, Upcoming 6, Orders today 15); no animator fetched |
| **1440 × 700, devices partly below the fold** | on load only 6% of the devices show: the animator was fetched after the load event (308 / 707ms vs load 237 / 398ms), but the hero **has not started** |
| … a quick pass | 150ms in full view and away again: **still not started** |
| … scrolled fully into view | it **starts 407ms later** (the 400ms hold plus a frame), both engines |
| LCP and layout shift (Chromium) | the **H1 is the LCP element** at 1440 and 390; **CLS 0** loading and playing; the hero's height unchanged |
| RTL (`ae`) | mirrored (the phone left of the tablet), no sideways scroll, nothing outside the section (1440 and 390) |
| `?pseudo=1` | no sideways scroll, nothing outside the section, header height unchanged |
| Preview (the default "New header + hero", 1440 × 2700) | the live header hidden; the hero plays first; the chalkboard (on screen too) starts **7.60s** later |
| JS (dev) | the animator is its own chunk, 1.0 KB gz (unchanged); the island grew by a few lines (the device-group test) |
| **Live landing unchanged** | `http://hatchgrab.localhost:3000/uk` at 1440 and 390: the same size and **0 differing pixels** against landing-preview-1's screenshots of it |

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors; ESLint is clean on `components/public/landing/` and the new script.

**Files changed:**
- inside the untracked `components/public/landing/`: `hero-copy.ts`, `HeroOrderDemo.tsx`, `hero.module.css`, `HeroIsland.tsx`, `section-motion.ts`;
- `scripts/landing-hero-2-screens.cjs` (new), `docs/landing-hero-2/` and this report.

Notes:
- No file under `app/(public)`, `components/landing`, `lib` or `messages` changed.
- `next.config.ts` shows `M` from the earlier phone-address change.
- Nothing was committed.

## 3. Not done

- **No real-iPhone or Figma pass;** sizes stay tokens and design-px values in `hero.module.css`.
- **`landing-hero-1-screens.cjs`** is not updated (superseded, §0); **`landing-sections-timing-1.cjs`** is still waiting on the preview-default fix (§0).
- **No production build** (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/hero-section**: on a phone the whole device group fits on screen, so the hero plays after load. Scroll the page so the devices are cut off, reload, then scroll them back into full view.
- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 8 December 2026 — THE HERO TO THE V2 MOCKUP; IT PLAYS WHEN THE DEVICES ARE FULLY IN VIEW (background work).**
> - landing-hero-2. The tablet:
>   - three summary boxes ("Orders today" 14 → 15 with Upcoming 5 → 6, "Next collection" 12:15, "Kitchen capacity" 4 pizzas / 10 min), the tabs below them;
>   - the list area 575 wide, clear of the phone (every pill visible);
>   - five even columns (time, name, dish, total, status) with totals, 40px rows at 11.5px;
>   - a green "Taking orders" badge;
>   - the ticket lands at 234; rows slide 40px.
> - Play rule: ready when the animator has loaded and the whole device group has been ≥ 99% visible for 400ms (taller than the viewport: `inFullView`); the coordinator's `playInTurn` gained `holdMs`. This replaces "600ms after the animator, ≥ 50% of the hero". Still first / priority, once per visit, never blocking off screen.
> - Checks: `scripts/landing-hero-2-screens.cjs` 46/0 (supersedes landing-hero-1's script); the live landing unchanged.
> - Open items: "Decisions for Dominic" 1–5 above (Orders today, Next collection, the capacity format, "Taking orders" vs "● Live" / "⏸ Paused"); add `scripts/landing-hero-2-screens.cjs` to the by-hand list.
