# event-once-2: a private event's name in Manage event, and the event's day in the bar (14 December 2026)

Branch `batch-2`. Nothing is committed or deployed, no database row was touched, and the dev server was not restarted.

**Step 0.** demo-v3-1 had finished:
- its report was written today (17:02);
- its edits are complete and uncommitted, as that round intended.

**The brief:**
- Nothing arrived garbled.
- One clash: on phones the brief asked for the day after the venue, letting the venue truncate as it already does. Measured, that
  placement would cut the day off on every phone, so I stopped and asked.
  - You chose **B, day first**. The mock-ups are in `docs/event-once-2/phone-options/` (§3).

**Result:**
- **Bar heights:** identical before and after in all 88 measurements (§4).
- **Checks:**
  - the extended check: **668 passed, 0 failed** (WebKit and Chromium);
  - the full event-once-1 suite: **all passing**. 9 failures in the long run were the harness's own timing, and passed when re-run;
    one cause is fixed (§5).
- **Kept from event-once-1:** the kitchen bar shows a private event's name instead of its venue.

## 1. What changed

**1 · The Manage event pop-up** (dashboard and kitchen screen share one pop-up, `components/shared/EventActionsModal.tsx`):
- **A private event:** the heading is now "🔒 Sarah & Tom's wedding — Private event", or "🔒 Private event" when no name is set.
  - It uses the bars' formatter (`privateDisplayName`), the same fallback test and the same words (`privateEvents.publicName`).
  - The venue is not rendered anywhere in the pop-up.
- **A public event:** the heading is unchanged ("Market Square — Royston").
- **The line under the heading** (date and times, for example "Today 14th December, 16:49 – 20:19") is unchanged. It was not in the
  brief.
- **Both screens pass the two new fields** (`is_private`, `private_name`) to the pop-up:
  - `app/(app)/dashboard/[token]/page.tsx:7052`;
  - `app/(app)/dashboard/[token]/kds/page.tsx:3126`.

**2 · The day label** (`lib/event-display.ts:61`):
- `eventDateLabel` has a new style, `'bar'`:

  | Day | English | US order |
  |---|---|---|
  | Today | "Today · 14 Dec" | "Today · Dec 14" |
  | Tomorrow | "Tomorrow · 15 Dec" | "Tomorrow · Dec 15" |
  | Any other day | "Sat 19 Dec" | "Sat, Dec 19" |

- Short month, no ordinals, and the product's "Sep" rather than "Sept".
- "Today" is the truck's clock, the same boundary every date label already uses. An event has no time zone of its own; it uses its
  truck's.
- **Other languages come from the existing date formatting:**
  - fr "Aujourd'hui · 14 déc." / "sam. 19 déc.";
  - de "Heute · 14. Dez" / "Sa., 19. Dez";
  - ar "اليوم · 14 ديسمبر".
- `eventIsToday` (line 81) is the same today test, for the bars.
- **No new message keys and no new English strings in message files.** "Today" and "Tomorrow" already come from each language's
  own date words (`relativeDayWords`, since france-1). The " · " is punctuation.

**2a · Wider screens (640 px and up):**
- The existing date line now uses this label, for example "📅 Tomorrow · 15 Dec". It used to say "📅 Tomorrow 15th December".
- Nothing else changed: dashboard line 4440, kitchen line 2827.

**2b · Phones (below 640 px), "B — day first":**
- For an event that is not today, the day starts the existing single line:
  - "Sat 19 Dec · 📍 Market Square — Royston · 17:00–21:00";
  - "Sat 19 Dec · 🔒 Sarah & Tom's wedding — Private event · …".
- The line truncates exactly as before, so the venue gives way.
- It is one extra span inside the line (`sm:hidden`, `data-bar-phone-day`): dashboard line 4425, kitchen line 2807.
- The bar does not get taller (§4), gains no line, keeps its text size, and Live / Not started and Manage event do not move.
- **Today's events on phones:** no span at all, so the line is exactly as before.
- **The demo:** unchanged. It has neither the phone day nor the date line.
- **The day still appears only in the bar.** event-once-1's rule now checks the date for every day, not only +5.

## 2. New and changed English strings

- **New message keys:** none.
- **Wording that changed on screen:**

| Where | Before | After |
|---|---|---|
| Bar date line, 640 px and up (both screens) | "📅 Today 14th December" / "📅 Tomorrow 15th December" / "📅 Saturday 19th December" | "📅 Today · 14 Dec" / "📅 Tomorrow · 15 Dec" / "📅 Sat 19 Dec" |
| Bar on phones, not today (both screens) | "📍 Market Square — Royston · 17:00–21:00" | "Sat 19 Dec · 📍 Market Square — Royston · 17:00–21:00" |
| Manage event heading, private event (both screens) | "Oak Barn — Little Hadham" | "🔒 Sarah & Tom's wedding — Private event" |

## 3. The phone placement question (answered: B)

The room for the title on a phone, measured in the real bars:

| Screen | 320 px | 390 px |
|---|---|---|
| Dashboard | 93 px | 163 px |
| Kitchen screen | 190 px | 260 px |

- After the venue, the day was cut off on every phone, even with a short venue.
- The mock-ups, in WebKit with the real bars and only their text replaced, are in `docs/event-once-2/phone-options/`:
  - `<orders|kds>-<320|390>-<normal|long>-<now|A-venue-day-times|B-day-first|C-venue-shrinks>.png`.

## 4. Bar heights, before and after

- **How they were measured:** before = the pre-change code, put back temporarily for the BEFORE run, then restored. The pre-change
  copies are in the scratchpad.
- Measured with `getBoundingClientRect` on `#dashboard-event-bar` and `#kds-event-bar`, for:
  - today (live), tomorrow, a later date, private, a long venue and the demo;
  - in both engines.
- The full numbers are in `before-heights.json` and `after-heights.json`.

| Width | Dashboard bar | Kitchen bar | Demo dashboard bar |
|---|---|---|---|
| 320 | 43 → 43 | 37 → 37 | 43 → 43 |
| 390 | 43 → 43 | 37 → 37 | 43 → 43 |
| 820 | 55 → 55 | 55 → 55 | 43 → 43 |
| 1512 | 55 → 55 | 55 → 55 | 43 → 43 |

- 88 of 88 measurements are identical (same value in WebKit and Chromium, every scenario). The check fails on any difference.
- 55 px from 640 px up is the two-line bar (title + date line). The demo has no date line, so it is 43 px there too.

## 5. Checks

- **`scripts/event-once-1-screens.cjs`, extended for the new rules:**
  - new scenarios `tomorrow` and `longvenue` ("The Old Rectory Gardens — Great Chishill");
  - 320 px is now a default width;
  - the day label from 640 px;
  - on phones: the day first when not today, none today, none on the demo;
  - the Manage event heading, private and public;
  - the bar heights, compared with `before-heights.json`;
  - new options `OUT=` and `VIEWS=`.
- **This round's run:**

  ```
  LABEL=after OUT=docs/event-once-2 VIEWS=orders,kds ONLY_SCEN=live,tomorrow,future,private,longvenue,demo
  ```

  - result: **668 passed, 0 failed**;
  - the BEFORE run: 440 passed and 16 failed. All 16 were my first check expecting "Market Square" on the long-venue scenario;
    corrected before the AFTER run.
- **event-once-1's full suite** (every scenario and view, 4 widths, both engines, no screenshots): 1573 passed and 9 failed.
  - **8 failures:** WebKit "finished" lost its "Event finished" banner. The scenario's close time was fixed when the script started,
    and WebKit reached it more than 10 minutes later, after the banner's 10-minute window. Re-run alone: 84 passed, 0 failed.
    - The script now takes the close time when the scenario runs (re-checked: 42 passed, 0 failed).
  - **1 failure:** a page-load timeout (Chromium private, Add order, 1512). Re-run: 94 passed, 0 failed.
- **Other checks:**
  - TypeScript: clean.
  - ESLint, compared with the pre-change files: unchanged. EventActionsModal 0 → 0, event-display 0 → 0, kitchen page 22 → 22,
    dashboard page 109 → 109. All are older problems.
- **No real truck was opened.** Every page ran on the dev server with every `/api` call answered by fixtures for the made-up "Test
  Kitchen (event-once-1)" (and a `demo-` token for the demo), as in event-once-1.

## 6. Screenshots (`docs/event-once-2/`)

- `before-<engine>-<scenario>-<view>-<width>.png` and `after-…` (88 each):
  - engine: `webkit`, `chromium`;
  - scenario: `live` (today), `tomorrow`, `future` (+5 days, a Saturday), `private`, `longvenue`, `demo`;
  - view: `orders` (dashboard), `kds` (kitchen screen; not for the demo);
  - width: 320, 390, 820, 1512.
- `after-<engine>-<live|private>-<orders|kds>-manage-event-<width>.png` (32): the Manage event pop-up, public and private.
- `after-<engine>-live-phone-change-event-picker-<320|390>.png` (4): event-once-1's phone check, still passing.
- `phone-options/` (32): the A / B / C mock-ups from §3.
- `before-results.json`, `after-results.json`, `before-heights.json`, `after-heights.json`.

## 7. Check on your phone

1. **Dashboard, an event tomorrow or later.** The bar's one line starts with the day ("Tomorrow · 15 Dec · 📍 …" or
   "Sat 19 Dec · 📍 …"). Live / Not started and Manage event are where they were.
   - **On a 320 px phone (iPhone SE, first generation)** the dashboard line has only 93 px, so tomorrow reads "Tomorrow · …" and the
     date itself is cut. The later-day label ("Sat 19 Dec") fits.
   - If you would rather phones show just "Tomorrow", that is a one-word change.
2. **Today's event on a phone:** the bar looks exactly as before.
3. **Kitchen screen on a phone, an event on another day:** the same, with more room (190 px at 320).
4. **iPad or laptop:** the second line reads "📅 Today · 14 Dec" (or Tomorrow / "Sat 19 Dec").
5. **A private event → Manage event:** the heading is "🔒 {name} — Private event", with no venue anywhere in the pop-up.
   - At 390 px a long name truncates in the heading ("Sarah & Tom's wedding — Pr…"), as a long venue always has.
6. **The demo:** the bar is unchanged.

## Files

- **Changed:**
  - `components/shared/EventActionsModal.tsx`;
  - `lib/event-display.ts`;
  - `app/(app)/dashboard/[token]/page.tsx` (the phone day, the date line's style, the pop-up's two fields);
  - `app/(app)/dashboard/[token]/kds/page.tsx` (the same three);
  - `scripts/event-once-1-screens.cjs`.
- **New:** `docs/event-once-2/` (screenshots and results).
- No message files changed.
