# landing-page-7: "And there's more built in"

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing is unchanged (0 differing pixels, and it does not have the section; §3) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

1. **The "→" in "Explore all features →" points the wrong way in Arabic and Hebrew.** The arrow is part of the English text, so on a right-to-left page it still points right, away from the reading direction. The link in What it does ("Explore how online ordering works →") has the same problem.
   - 1A: leave it; the arrows get fixed when these strings are translated (as built);
   - 1B: flip the arrow on right-to-left pages in both sections. This means editing WhatItDoes, which is outside this brief's files.
2. **On phones, every card is as tall as the tallest one** (about 200px; "Private events & custom pricing" takes the most lines). That is the brief's "cards in a row equal height" applied to the scrolling row. The shorter cards have some empty space at the bottom.
   - 2A: keep them equal (as built);
   - 2B: let each card on phones be its own height.

**Your messages during the work changed three things in the brief:**
- **7B, with cream cards.** The section band is white, so the bands still alternate: cream What it does, then this white band, then the navy Getting going. The eight cards have the landing's cream fill (#FFF9F3) and the very soft shadow.
- **Ticket printing** reads "Print orders to your own Bluetooth or wired printer."
- **The "Coming soon" line is gone**, at your request. I had built it first. Its three items matched the data, and you agreed to leave out the other two coming-soon items (§1.2).

## 0. Flags

- **Nothing arrived garbled.** The brief's contradiction (a cream section, but also one that takes part in the cream/white alternation) was resolved by your 7B answer.
- **"more" is orange**, as you asked.
- **There is no automatic alternation in the code.** Each section's background is set in its own CSS; only pricing switches (cream after the UK testimonial). This section is white because of where it sits.
  - In the UK the bands alternate all the way from the feature strip to the closing panel. The check confirms it.
  - Outside the UK (no testimonial), white pricing sits next to the white closing panel. That was already the case (landing-page-3 report) and is unchanged.
- **The /dev/landing-preview page needed no edit.** It builds itself from the section list (`landing-sections.ts`), so the new entry appears there with "new / hidden" in the toolbar. Only `landing-sections.ts` was edited.
- **One tiny client island.** The phone row's position dots light up as you scroll, and that needs a few lines of script (`MoreBuiltInDots.tsx`). The server HTML already has all eight dots with the first one lit, so nothing moves when the script starts.
  - The rest of the section is a server component with no script. Every word is real text in the HTML.
- **Keyboard:** the row of cards is one Tab stop, named by the heading. On phones the arrow keys move it one card at a time; 7 presses reach the last card in both engines and in right-to-left.
  - The cards themselves are not Tab stops, because they are not links or buttons.
  - On desktop the list is still a Tab stop, though it has nothing to scroll there. That is harmless.
  - Screen readers hear the cards as a list of eight, in order.
- **Icons:** from lucide-react (the set the live landing uses), hidden from screen readers: Package, Tag, Lock, Printer, Users, TrendingUp, CalendarCheck, ShieldCheck.
- **Text sizes:**
  - the section title 46 / 32px (desktop / phones) and the line 19 / 16px, both from the landing scale;
  - the card titles 16px bold navy and the card lines 14px, as the brief says;
  - the link 19 / 16px bold orange, like What it does' link.
- **`?pseudo=1`** lengthens the words, but not the icon names (they are keys, not words). The first build crashed on this; the fix is in the section's wrapper in `landing-sections.ts`.

## 1. The cards checked against the Features page (before building)

The data is the /features table: `lib/feature-table.ts`, plus each plan's ✓ / — / "Coming soon" on the UK page (`hatchgrab.localhost:3000/uk/features`, the running dev server).

### 1.1 The eight cards

| Card | /features row(s) | Live? | Plans (Free trial · Pay as you go · Pro · Unlimited) | Note |
|---|---|---|---|---|
| Stock control | Automated stock countdown (+ Instant sold-out toggle) | live | ✓ ✓ ✓ ✓ | matches |
| Meal deals & add-ons | Meal deals & upsells | live | ✓ ✓ ✓ ✓ | matches |
| Private events & custom pricing | Private events; Custom event types & pricing | live | Private events ✓ ✓ ✓ ✓; custom pricing ✓ **—** ✓ ✓ | not on Pay as you go, as you expected; no plan labels on the cards |
| Ticket printing | Kitchen ticket printing | live | ✓ ✓ ✓ ✓ | /features footnote: "needs a compatible Bluetooth or wired printer (not supplied)". The card now says "your own" printer (you). |
| Staff logins | Multi-user access + Multi-device kitchen sync | live | ✓ ✓ ✓ ✓ | one card for two rows ("own login" + "every screen in sync") |
| Profit & reports | Profit per event + Reports for your accountant | live | ✓ ✓ ✓ ✓ | the data says you add each dish's cost first; the card doesn't need to say it |
| Automatic schedule import | Automatic schedule import | live | ✓ ✓ ✓ ✓ | the data also imports from a Facebook photo; the card mentions the website only |
| Certificates & reminders | Documents and reminders | live | ✓ ✓ ✓ ✓ | matches |

Nothing else differs.

### 1.2 Coming soon (the line was then removed, at your request)

- **The brief's three are coming soon in the data:**
  - "Take payment on your phone" (`tap_to_pay`);
  - "Digital loyalty stamp cards";
  - "SMS order alerts".
- **Two more are coming soon in the data, and were left out as you agreed:**
  - **"Customer-facing display"**;
  - **"Messenger & Instagram auto-replies"** (`MESSENGER_INSTAGRAM_LIVE = false`; it is "—" on Pay as you go).
- **WhatsApp auto-replies is live** (`WHATSAPP_LIVE = true`).

## 2. What was built

### 2.1 Files

**New, under `components/public/landing/`:**
- `MoreBuiltIn.tsx`: the section, a server component;
- `MoreBuiltInDots.tsx`: the dots island;
- `more-built-in.module.css`;
- `more-built-in-copy.ts`.

**Edited:** `landing-sections.ts`. The new entry `more` ("And there's more built in", new / hidden) goes directly after `does` and before `steps`, with its wrapper.

**Scripts and evidence:**
- `scripts/landing-page-7-screens.cjs`;
- `docs/landing-page-7/`: `checks.json` and the screenshots.

### 2.2 Layout

- **Band:** white. **Cards:** #FFF9F3, 16px corners, 20px padding, no border, a very soft shadow (`0 1px 2px` + `0 6px 18px -6px`, navy at 4–8%).
- **Icon tile:** 40 × 40, 11px corners, a soft orange (orange 12% on white), with a 20px orange icon.
- **≥ 1024px:**
  - the heading and line on the left (start);
  - "Explore all features →" top right, level with the line;
  - the cards below in a 4 × 2 grid with 18px gaps, every row one height.
- **760–1023px:** the same, with 2 columns.
- **< 760px:**
  - the heading and line;
  - then ONE row that scrolls sideways:
    - cards 210px wide with 12px gaps, snapping to each card;
    - no scrollbar;
    - 20px side padding, so the first card lines up with the heading;
    - at 390px wide, the second card is cut off at the right;
  - then 8 small dots (decorative, hidden from screen readers; the lit one follows the scroll);
  - then the link.
- **Right-to-left:** everything is mirrored, and the row starts at the right and scrolls leftwards.

### 2.3 Words

- **New English strings (18), in `more-built-in-copy.ts`.** English in every language until the message files have them:
  - the heading "And there's **more** built in." (3 parts, "more" orange);
  - "Everything else a busy truck needs, built in.";
  - 7 card titles: Stock control · Meal deals & add-ons · Private events & custom pricing · Ticket printing · Profit & reports · Automatic schedule import · Certificates & reminders;
  - the 8 card lines, as the brief, with the printing line amended;
  - "Explore all features →".
- **Reused translated key (1):** the "Staff logins" title is `comparison.features.staff.label`. It is in all 96 non-English locales, none missing or on an old wording. It is "Staff logins" in fil-PH, like fil-PH's other product words (landing-page-6 §2.3).
- **The landing-page-6 language audit list** now has this section. That is its one key; the audit now covers 170 key uses (164 distinct). The script is outside the repo: `/private/tmp/claude-501/s/461505140592/scratchpad/lang-audit.cjs`.
- **New total of hard-coded strings to translate:** about **125** (landing-page-6's ~107 + these 18), in all 96 non-English locales.

## 3. Checks: `scripts/landing-page-7-screens.cjs`, 69 passed, 0 failed

All on /dev/landing-preview (localhost:3000), in Chromium and WebKit.

- **Server HTML:** every one of the section's 21 word strings is there, and none of the removed "Coming soon" words.
- **Order:** the section sits between What it does and Getting going (hero › feature strip › ordering › what-it-does › **more-built-in** › getting-going › chalkboard › testimonial › pricing › closing).
- **Bands:** white between cream and navy. From the feature strip to the closing panel, no two neighbours share a background (UK).
- **1440:** 4 columns of 302.5px; 18 / 18px gaps; 2 rows of 4, each row one height (162.8px).
  - Cards, tile, title and line exactly as specified; "more" is orange (#F26B1D).
  - The link's right edge equals the cards' right edge, above the cards, → `/uk/features`, the header's Features address.
  - No sideways scroll, nothing outside the section.
- **900 and 768:** 2 columns, 4 rows of 2, each row one height; the link top right; no overflow.
- **390, and 390 in right-to-left (`?country=ae`) and `?pseudo=1`:**
  - one sideways row, cards 210px, 12px gaps, `x mandatory` snapping, no scrollbar (0px);
  - the first card lined up with the heading;
  - the second card cut off at the right (242–452px of a 390px screen; on the left in right-to-left);
  - no sideways scroll on the page;
  - 8 dots, hidden from screen readers;
  - the link under the cards;
  - scrolled to the end, the last card is wholly in view and the last dot is lit;
  - the keyboard reaches the last card in 7 arrow presses.
- **1440 in right-to-left and `?pseudo=1`:** right-to-left is mirrored (link on the left, heading on the right, the first card at the right); 4 columns, rows one height, no overflow.
- **CLS 0.0000** at 1440, 900, 768 and 390 (Chromium), scrolling down to and past the section.
- **The live landing** (`hatchgrab.localhost:3000/uk`) does not have the section. At 1440 and 390 it is the same size as docs/landing-preview-1's screenshots, with **0 differing pixels**.
- **Screenshots:** `docs/landing-page-7/`:
  - `section-{1440,900,768}`;
  - `390-end`, `rtl-390-end`, `pseudo-390-end`;
  - `rtl-1440`, `pseudo-1440`;
  - `live-*`.

## 4. Not done

- **No translation.**
- **No real-iPhone swipe test.** To try it on your phone: **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**, below the "Built for food trucks" cards.
- **No reference-manual update** (not in this brief's file list).
- **Other countries' plan columns were not checked.** The plan cells in §1.1 are from the UK Features page; the rows' live / coming-soon states are the same everywhere (`lib/feature-table.ts`).
