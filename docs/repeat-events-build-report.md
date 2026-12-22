# repeat-events — build and test report (steps 2 and 3)

22 December 2026 · branch `batch-2` · tested on localhost only · **not deployed, not pushed** · reference manual **V17.7**

Spec: ~/Downloads/repeat-events-spec.md. Review and approved defaults: docs/repeat-events-report.md (§3 approved as written).
Decisions applied: **Q1 = B**, **Q2 = A**, **Q3 = B** (below).

No span of the brief arrived garbled and no two instructions contradicted each other.

---

## 1. Summary

Regular pitches are built and tested. An operator adds a place once from **Add event › Repeat this event**: weekly, every 2–4 weeks, or monthly on the 1st–4th or last weekday, until a date or with no end date. Each date is an ordinary event. The operator can then edit one date or all future dates, stop future dates, skip dates and add them back. Dates with orders are never changed or removed.

Same-van clashes are now blocked everywhere in Manage. The discovery feed filters in the query and caps dates per truck. Every word appears in every language.

Results:
- offline harness: 61/61
- live test on test-truck: 37/37
- UK screens: 18 + 13 checks pass

Pizzeria Gusto is byte-identical after every run.

## 2. Decisions as built

- **Q1 = B — same-van overlap blocked everywhere in Manage, with no "anyway".**
  - Covers Add event, Copy, import (`upsert_event` create, and a live update that moves times or van), Approve/Confirm (`/api/events/action` confirm → 409 with `clash_dates`) and regular pitches (create, edit future dates, add a date back).
  - The old Manage "approve anyway" (`conflictAckId`) is removed: Approve and Confirm call the server directly, and the server refuses with the sentence.
  - The sentence is "Van1 already has an event on Tue 12 Jan from 17:00 to 20:30." It gains "(and N more dates)" when there are several. An unnamed van gets its own wording.
  - The dashboard keeps **"Create anyway"** for today's event. Its check (`lib/event-conflicts.ts`) is van-aware now: two vans never clash, and closed and cancelled events never clash.
  - The check lives in `lib/event-clash.ts` (pure) and `lib/event-clash-server.ts`. It only counts confirmed/open events, handles events that cross midnight, and treats a null van as the truck's only van. Back to back (20:30 after 17:00–20:30) is fine.
- **Q2 = A — discovery feed.**
  - `app/api/discovery/events` now filters in the query: an inner join on `trucks`, active, not excluded (`or(excluded.is.null, excluded.eq.false)`), the site's show column, and the Village Foodie country.
  - It reads in pages and caps **100 dates per truck** instead of 200 across all trucks, so a truck with many dates can no longer push others out.
  - `lib/private-events/read.ts` and `lib/event-region-read.ts` read ids in chunks of 150, so a long id list stays under the URL limit.
  - Checked against the committed route on the day:
    - Village Foodie feed: 438 → 438 events, 30 trucks, the same keys, none lost;
    - HatchGrab feed: 0 → 0.
  - The map, listing, venue and truck pages read this one feed. The directions-link, private-discovery-rows and private-events harnesses pass on it.
- **Q3 = B — event type.**
  - A pitch's type for future dates changes in **Edit future dates**.
  - One date's type changes on the dashboard as before, and that date is marked "Changed for this date" (`app/api/event-types/route.ts` assign).
  - In Manage › Edit event, changing a pitch date's **times, place or van** asks "Only this date / This date and future dates". Every other field applies to that date only.

## 3. What was built

### Data — migration `20261180` (committed 4285cc57, **run**)
- **`public.regular_pitches`** stores:
  - the place (truck_place_id, venue, town, postcode, address, region, suburb, coordinates), van, times and first_date;
  - the rule (`repeat_kind` weekly|monthly, `interval_weeks` 1–4, `days`, `monthly_nth` 1–4|−1, `monthly_weekday`), `end_date` (null = no end date), `skip_dates` and `generated_until`;
  - the starting settings for each date (event type, deals, collection spacing, delivery off, notes).
  - Checks enforce the rule's shape. RLS is on, and anon/authenticated have no access. It cascades with the truck.
- **`truck_events`** gains `regular_pitch_id`, `changed_for_date` and `website_time`.
- A partial unique index `(regular_pitch_id, event_date) where … status <> 'cancelled'` means a date is never made twice, even if the cron runs twice.
- An in-transaction self-check confirmed that existing events were unchanged (hash of every column but the new three) and that RLS is on.

### Dates — `lib/regular-pitches/dates.ts` (pure)
- `pitchDates` uses calendar arithmetic on UTC midnights, so dates never drift. Times are stored as local wall-clock times.
- Weekly and every N weeks count from the first date's week. Monthly is the nth or last weekday. Skips are left out, and nothing is made before today or past the end date or horizon.
- "No end date" is made **12 weeks ahead** (`TOP_UP_DAYS` = 84) on save. After that, the daily cron tops it up.

### Server — `lib/regular-pitches/server.ts`
- **Create:** validates, checks clashes across every date, then makes the dates (source `'pitch'`) with the pitch's settings (deals, spacing, delivery, event type, notes).
- **Edit future dates (`applyFutureChange`):**
  - touches only dates after today;
  - never touches a date with orders, a date changed on its own, today's date or an open date;
  - each field is compared with the pitch's old value, so a date whose notes were changed by hand keeps them;
  - the pitch row is updated, so later dates follow;
  - returns a notice: the dates updated, the dates with orders (with counts and an Open link), and how many kept their own changes.
- **Stop future dates (`stopFutureDates`):** you choose the last date to keep. Later dates without orders are removed, along with their stock rows. Dates with orders stay and are named ("Tue 12 Jan has 1 order, so it stays. Cancel it on its own if you won't be there. Its customers are told.").
- **Cancelling a pitch date** (Manage or dashboard) records it in `skip_dates`, as default §3 says. **"Add this date back"** makes a fresh date with the pitch's current settings. A date that was never skipped is refused.
- **List:** each pitch gets its next date, skipped dates and status. Ended pitches (past `end_date`, or stopped before any live date) are listed last, faded, with "Ended …" and no buttons.

### Daily top-up — `app/api/cron/regular-pitches` (vercel.json `20 2 * * *`)
- Does one read of the pitches due, one read of their trucks, then inserts.
- Never backfills: it starts from the later of today and the day after the last date made.
- Skips trucks that can't trade (inactive, excluded, demo, no plan, billing-paused; `lib/regular-pitches/can-trade.ts`). Their dates stay, and they resume from the next valid date.
- Authorised like the other crons: `Bearer CRON_SECRET`, which production already has, or a signed-in admin.

### Scraper — `app/api/inbound-schedule` and `lib/regular-pitches/scraper.ts`
- A website listing a pitch's **skipped** date at the pitch's place is never queued again. A truck's pitches are read once per request.
- A website time that differs from an existing event's is stored in `website_time`. The event shows "Your website shows {time} for this date." with Dismiss. It is never written over the event.

### Screens (Manage look) — `components/manage/RegularPitches.tsx` and `app/(app)/manage/[token]/page.tsx`
1. **Add event › Repeat this event** (new non-private events):
   - the switch and helper;
   - Every week / every 2–4 weeks / once a month on the 1st–4th or last weekday;
   - day chips, with "Different hours on different days? Add a second regular pitch.";
   - Repeat until a date / "No end date" with its helper;
   - "+ Add dates to skip" (chips);
   - a preview ("Every Tuesday and Thursday · 17 dates", the first and last dates, and "You can change or cancel any date on its own later.");
   - the clash box with "Skip these dates";
   - "Each date starts with these settings" (deals, collection time spacing; the event type, notes and delivery chosen above apply to every date);
   - the button **"Add regular pitch"**.
2. **Events list:**
   - the next 4 weeks, then "Show later dates (n)" / "Hide later dates";
   - the tags "Regular pitch · Tue and Thu" / "1st Sat" and **"Changed for this date"**;
   - the website-time line.
3. **Regular pitches pill** (Events · Regular pitches (n) · Event types) — each card shows:
   - place, rule, times, van, type, "Until …" / "No end date" and "Next: …";
   - **Edit future dates** and **Stop future dates**;
   - **Skipped dates (n)** with **Add this date back**.
4. **The scope question:** "Only this date" / "This date and future dates", then the notice ("15 dates updated.", the dates with orders, and how many kept their own changes).
5. **Stop:** "Last date to keep" (None after today, or a future date), then the result and the date-with-orders sentence.

- Pitch changes reload the events quietly (`loadEvents(true)`). The spinner used to unmount the Stop result; the screens run found this and it is fixed.
- **Every plan:** no feature gate (the event-type choice in Edit future dates shows only where the plan has event types, as everywhere else).

### Words — every language
- New `regularPitches` namespace (94 keys) plus 11 `errorsManage` keys (`van_clash*`, `pitch_*`). en-GB is the master, using the spec's English. **"series" is never used.**
- en-US override: "regular spot(s)" and "Pickup time spacing".
- The other 59 bases were translated by agents from a glossary, then merged and checked by script:
  - only the new keys changed;
  - every ICU placeholder matches;
  - formatting round-trips.
  - `split-messages` was rerun.
- Weekday names and lists come from `Intl` (`lib/regular-pitches/label.ts`), so the tags are local.
- Terms chosen, for example:

  | Language | Term |
  |---|---|
  | de | fester Standort |
  | fr | emplacement régulier |
  | es | ubicación habitual |
  | it | postazione fissa |
  | ja | 定期出店 |
  | zh-TW | 固定出攤 |
  | zh-HK | 固定出車 |
  | ar | موقع ثابت |
  | he | מקום קבוע |
  | pl | stałe miejsce |

- **Native checks suggested** (Open items 110):
  - fi "vakiopaikka" sits close to "Vakio" (Standard);
  - hu: Intl's short weekday names are one letter ("K");
  - ka/hy: the word for "week" is also a weekday's name;
  - sr/mk use "sedmica"/"седмица";
  - it, pt-PT, pt-BR and el monthly rules were rewritten to "{day} of the Nth week" to avoid gendered ordinals;
  - the Slavic languages, uk/ru/kk/uz/az, mk/bg and vi use a week-of-month construction;
  - sv uses `{n, plural, =2 …}`;
  - the glossary had no entry for ca, sq, is, fi, et, lv or lt (terms chosen by the translator).

## 4. Tests (step 3)

### Offline — `scripts/repeat-events.cjs` (new, listed in scripts/harnesses.json): **61/61**
Covers:
- date generation (weekly, every N, monthly nth/last, skips, horizon, past);
- the clash rule across midnight;
- the scraper rules;
- the labels in several locales;
- every new key in every locale with matching ICU arguments;
- the namespace wiring.

### Live on test-truck — `scripts/_repeat-events-live.cjs`: **37/37**
How it runs:
- The real route handlers run in-process (`/api/manage` with a test-truck-only grant, `/api/events/action`, `/api/orders/submit`, `/api/cron/regular-pitches`, `/api/discovery/events`).
- Database reads are read-only. Outbound calls are captured (3 Brevo emails, none sent).
- A temporary second van, "Van 2 (repeat-events test)", is added through Manage and removed at the end.

Results:
- **Weekly Tue + Thu until a date, one Tuesday skipped:** 13 dates, each an ordinary confirmed event.
- **Every 2 weeks, no end date:** dates to today + 84.
- **Monthly 1st Saturday** (until a date) and **last Friday** (no end date): correct.
- **A past first date:** refused.
- **Clock change:** Saturdays 20 Mar, 27 Mar (the clocks go forward that night) and 3 Apr 2027 stay 22:00–01:00. Van 1 at 00:30 on Sunday 28 Mar clashes with the Saturday date.
- **Clash:**
  - a pitch over another's Tuesdays is refused: "Van1 already has an event on Tue 29 Dec from 17:00 to 20:30 (and 2 more dates).";
  - with those dates skipped it is made;
  - van 2 is allowed;
  - Add event / Copy / import is refused with 409;
  - back to back is fine;
  - Edit future dates onto a clash is refused.
- **Edit one date vs future dates:**
  - "Only this date" moves one date and marks it changed;
  - a pre-order is placed on 12 Jan through the customer route;
  - "This date and future dates" moves 9 dates. The changed date keeps 18:00, the order date keeps 17:00–20:30, and the earlier date is untouched;
  - the notice reads "9 dates updated · 2027-01-12 · 1 order · 1 kept its own changes", and the pitch row follows;
  - notes: only dates that still had the old notes change.
- **Cancel a date:** it is recorded as skipped and listed under Skipped dates.
- **Add this date back:** makes a fresh date with the current times and notes. A never-skipped date is refused.
- **Stop with a later date that has orders:**
  - later dates are removed;
  - 12 Jan (1 order) stays and is named;
  - no orphan stock rows are left.
- **Top-up:**
  - run "as if two weeks on", it adds one fortnight;
  - a second run adds nothing;
  - the cron route answers 200 with Vercel's bearer and 401 without.
- **Discovery:** same events and shape on both sites.
- **Pizzeria Gusto:** events 110 `df7b2f7f…`, orders 1029 `a3dbb985…`, pitches 0. Identical before and after, with no new column set. Checked in every run.
- **Clean-up:** every future "RP" date is cancelled through the app (test orders with them, emails captured), and the temporary van is removed. test-truck is back to one active van.

### Screens, UK only — `scripts/repeat-events-screens.cjs`
How it runs:
- Uses my own dev server on :3111, since stopped. Your dev server was not touched.
- `/api/manage` is answered by the in-process route for test-truck only.
- Laptop 1440×1000 and phone 390.

Results:
- Laptop screens 1, 2 and 4: 18 checks pass.
- Pill screens 3 and 5 (laptop and phone): 13 checks pass.
- No page errors.

Screenshots in `docs/repeat-events/` (docs images are git-ignored):

| Screen | Files |
|---|---|
| 1 | s1-laptop-01-switch-off, -02-repeat-on, -03-modal, -04-clash, and the phone 01–03 |
| 2 | s2-laptop-01-events-list, -02-show-later, -03-changed-tag |
| 3 | s3-laptop-01-cards, -02-card-skipped, -03-edit-future, and the phone 01–03 |
| 4 | s4-laptop-01-question, -02-notice |
| 5 | s5-laptop-01-stop, -02-stop-result |

Logs: `docs/repeat-events/live-log.txt` and `docs/repeat-events/screens-log.txt`.

### Harnesses
- **Re-pinned:**
  - `scripts/places-tab.cjs`: the pills are now Events · Regular pitches · Event types.
  - `scripts/schedule-graphics-places.cjs`: `LIVE_SCHEDULE_SECTIONS` now includes `'regular-pitches'`.
- **`scripts/_fake-pg.cjs` (the shared fake database):** added filters on embedded-table columns (`trucks.active`), `.match()`, `.contains()` and the `is/eq/neq` forms of `.or()` with `referencedTable`. These are additions only; plain columns behave as before.
  - The new discovery query needs them.
  - The inbound-schedule route no longer uses `.contains` (a truck's pitch skips are read once per request).
- **Compared with an APFS clone of the committed tree** (since deleted): 49 harnesses run on both trees, chosen as:
  - every harness that uses `_fake-pg`;
  - every harness that pins the Schedule sections, the approve-anyway code, the discovery route, `create_event_now`, the event-conflict check or the namespace lists;
  - the message checks.

  Result: **the same result on both for all 49** (exit code, totals and the set of failing lines). Many of them fail on the committed tree too; those failures are older and unrelated, and nothing new fails. directions-link (23/23) and private-discovery-rows (34/34) failed on the new discovery query until the fake was extended.
- The full runner (`run-harnesses.cjs`, ~1 h a tree) was not rerun; the comparison above covers every harness that touches the changed code.
- `scripts/harnesses.json`:
  - `repeat-events.cjs` is listed;
  - `_repeat-events-live.cjs` and `repeat-events-screens.cjs` are in the refused group (they write to test-truck).

## 5. Things to know

- **Not deployed.** Migration 20261180 is run. The deployed code ignores the new table and columns.
- **After the deploy** (Open items 109):
  - the cron appears in Vercel › Crons; run it once by hand as an admin and expect `{"pitches":0,"made":0}`;
  - check on test-truck only.
- **Ended test pitches stay on test-truck.** There are 24+ "RP …" pitches, all ended, with no live dates; there is no delete action. They are harmless and show as "Ended …" in its pill.
- **A small wording point:** a pitch stopped while a later date has orders shows "Until <end>" with "Next: <that date>" and both buttons (Stop then removes nothing and names the date). Open items 112, if you want it tidied.
- **`.env.local`:** the live and screen scripts follow the project's existing `node --env-file=.env.local scripts/_*-live.cjs` precedent (deals-1, delivery-7). Nothing reads, lists or prints the file's contents or names.
- **Migrations this task:** `20261180` (run earlier in this task; the SQL is in the chat reply). `20261179` (step 0) was run in the previous brief.
- **One more fix, found by a harness fixture** (`language-phase-1d-us-changed.txt`):
  - When creating an event, the plan check for private events used to run only after the insert, so a refused private event was saved as a public one.
  - With the new clash check in front, the answer changed to `van_clash`.
  - The plan is now checked first. A refused request writes nothing and gets the plan's answer, as before, and the fixture is unchanged.
- **Manual:** V17.7, with a new section "Regular pitches (V17.7)", Open items 109–112 and a changelog entry.

## 6. Commits (batch-2, not pushed)

Commits made this task:
- `4285cc57` — migration 20261180;
- `9225d43a` — the code, words and harnesses;
- `e9744d1e` — manual V17.7;
- the next commit — this report, the two logs and one manual line.

Earlier, from the review brief: `ec6a67e5`, `31e2ec3b`, `deed52db`.

## Undo (only if Dominic asks)

Code: revert the repeat-events commits listed above.

Database (only after reverting the code, and only if no operator has made a pitch):

```sql
begin;
drop index if exists public.truck_events_pitch_date_key;
alter table public.truck_events drop column if exists website_time;
alter table public.truck_events drop column if exists changed_for_date;
alter table public.truck_events drop column if exists regular_pitch_id;
drop table if exists public.regular_pitches;
commit;
```

Test data: the "RP …" events on test-truck are cancelled, and the ended pitches have no live dates. Dropping the table (above) removes the pitches.
