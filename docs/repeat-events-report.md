# repeat-events — report (22 December 2026): step 0 done, review done, STOPPED for three decisions

Brief: build "regular pitches" (repeating events) in Manage › Schedule from `~/Downloads/repeat-events-spec.md`. Work is on `batch-2`,
on localhost only, with nothing deployed and nothing on the landing page.

Nothing in the brief arrived garbled, and no two instructions contradict each other.

**Where this stands**
- **Step 0 is done** (§0).
- **Step 1, the review, is done** (§1).
- **I stopped there, as step 1 says.** The review found three places where today's code and the spec disagree or need your choice
  (§2). Nothing of step 2 has been built: no regular pitch table, no screens.
- Pizzeria Gusto is untouched. Fingerprints of its 110 events and 1,029 orders were taken before any work, for the final check.

---

## 0. Step 0: Zettle shows as "PayPal Point of Sale (Zettle)" (done)

- **Migration `20261179_terminal_display_name.sql`** (commit ec6a67e5) has been run with `scripts/db-migrate.cjs`, in one transaction
  with no error. It refreshed the marketing caches. It adds a nullable `display_name` column to `card_terminal_brands` and sets it for
  Zettle only.
- **The brand key stays 'Zettle'.** The table, row and key are unchanged, so nothing that names the row breaks.
- **Code** (commit 31e2ec3b; the code and harness live only on batch-2, not deployed):
  - `lib/card-terminals.ts` gives each brand a `name`: its `display_name`, else the brand.
  - `{terminal.keep}` (lib/faq/live-values.ts) lists the names.
  - `lib/card-terminals-server.ts` reads the new column.
- **The FAQ text is unchanged.** The card machine answer (…5003, migration `20261178`, still to run right after the deploy) is
  "… {terminal.keep} …". The token fills the names in, so the UK reads: "Keep using your existing card terminal, such as SumUp, PayPal
  Point of Sale (Zettle) or Square, for walk-up payments." Translations keep the token, as before.
- **Checked:**
  - The database now reads SumUp —, Zettle "PayPal Point of Sale (Zettle)", Square —.
  - `scripts/seo-wording-2.cjs` passes 43/43. It was re-pinned to the new UK sentence and checks the migration.
  - `tsc` is clean.
- **Manual:** Open item 107 is updated (uncommitted with this report).

SQL that was run (the whole migration):

```sql
begin;
alter table public.card_terminal_brands
  add column if not exists display_name text
  check (display_name is null or length(btrim(display_name)) between 1 and 60);
update public.card_terminal_brands set display_name = 'PayPal Point of Sale (Zettle)', updated_at = now()
 where brand = 'Zettle';
-- self-check: 3 brands; Zettle reads 'PayPal Point of Sale (Zettle)'; no other brand has a display name
commit;
```

Read-only check afterwards:

```sql
select brand, display_name, position, array_length(countries,1) n from public.card_terminal_brands order by position;
```

---

## 1. The review (no changes made)

It is based on three read-only code searches plus my own reading and read-only database queries. Every key line below was re-read
before being cited here.

### 1.1 How events are created

| Path | Status / source | Clash or duplicate check |
|---|---|---|
| Manage › Schedule › Add event: `upsert_event` create branch, `app/api/manage/route.ts:1310-1353`, through `insertTruckEvent` (`lib/events/create-event.ts:122-140`) | `confirmed` / `manual` (route.ts:1323) | **None** |
| Schedule importer (photo or text): `saveExtractedEvents` → `upsert_event`, one call per row (`app/(app)/manage/[token]/page.tsx:8753`); setup wizard `schedSaveExtracted` (page.tsx:4284) | `confirmed` / `manual` | **None.** The review screen checks only missing fields (page.tsx:9489-9523). |
| Dashboard "Create event now": `create_event_now`, `app/api/dashboard/action/route.ts:1617-1687` | `open` / `dashboard`, today only | **Yes.** Overlap with any non-cancelled event, **ignoring the van** (route.ts:1647-1670). The screen then offers **"Create anyway"**, which re-sends with `confirm_overlap` (`components/shared/CreateEventSheet.tsx:17,124`). |
| Scraper bridge: `app/api/inbound-schedule/route.ts:242-283`, called by `scripts/run-scraper.js:2146` (hourly GitHub Action) and the admin screenshot import | `unconfirmed` / `scraper` | Its own duplicate check (§1.5) |
| Demo only: `lib/provision-demo-event.ts:151`; migration 20261083 | — | — |

The insert path:
- `insertTruckEvent` picks the van (the chosen one, else the truck's only active van, :133).
- It seeds order-ready, but not when a type is chosen (:135-138).
- It links the place (`resolveEventPlaceId`) and inserts.
- Manage then:
  - applies privacy (route.ts:1340);
  - seeds deals (`seedEventDeals`, create-event.ts:143-162, from each bundle's "apply to new events");
  - writes region, suburb and `delivery_off` as separate best-effort writes (route.ts:1363-1388);
  - runs `refreshEventCapacity` (create-event.ts:166-205).
- Nothing sends an email or starts anything when an event is created.

**No database function inserts events.** The only unique key on `truck_events` is `private_token`; nothing is unique by date, place or
van (live catalog).

### 1.2 Copy, approve, edit, cancel

- **Copy:** `handleCopyEvent` (page.tsx:8256-8296) only fills the Add event form.
  - It copies the times, venue, address, van and place.
  - It clears the date, notes and privacy, and sets the type back to Standard.
  - It does not copy the delivery switch, spacing, prices or stock. Deals are seeded afresh.
- **Approve** (scraped events):
  - Manage `handleConfirmEvent` (page.tsx:8784-8864) and the dashboard both call `/api/events/action` `confirm`
    (route.ts:70-194). It refuses an event with no times, and a truck with 2+ vans and no van chosen.
  - **There is no clash check on the server.**
  - Manage shows clashes as a warning (`detectEventConflicts`, page.tsx:8965). Approve needs a second click to go ahead anyway
    (`conflictAckId`, page.tsx:8997, 9090).
- **Edits:**
  - `upsert_event` update (route.ts:1278) writes venue, address, date, times, notes and van. It **deliberately never changes the place
    link or the event type** (route.ts:1254-1261; page.tsx:8614-8617).
  - The event type is changed only on the dashboard, through `/api/event-types` `assign` (route.ts:948-1000). That has its own confirm,
    and can clear that date's own prices and settings.
  - `/api/events/action` `update` (route.ts:267-304) and dashboard `update_event` (route.ts:1547-1568) change times and notes.
  - **No edit path checks for clashes.**
- **Cancel** (the Manage Cancel button: page.tsx:8921-8933 → `/api/events/action` `cancel`, route.ts:307-446):
  - sets `cancelled`;
  - cancels the event's confirmed and pending orders;
  - emails each customer (`sendEventCancellationEmail`, :404);
  - refunds counter money and rebuilds capacity usage.
  - Reject is the same call with `suppress`, which records a rejected signature (:365).
  - Manage's `delete_event` (route.ts:1429-1447) only sets `cancelled`. Nothing calls it.

### 1.3 Every per-event setting

| Setting | Stored | At creation | Changed later by |
|---|---|---|---|
| Event type (and its prices and service settings) | `truck_events.event_type_id`; prices in `event_item_prices` (type rows or the event's own rows); settings resolved at read time: event ?? type ?? van (`lib/event-types/resolve.ts`) | Add event only | Dashboard `assign` only. Existing orders keep their stored prices. |
| Deals | `event_deals` (event, bundle, active, overridden) | Seeded from bundle defaults | `update_event_deal` (route.ts:1396-1416), on the event card. `overridden` is written but never read. |
| Delivery | `truck_events.delivery_off` (default false) | Only if sent | Edit panel (only where the truck's delivery is on) and dashboard `set_delivery_off` |
| Collection time spacing | `collection_interval_mins_override` + `operator_collection_interval_mins_override` (5–60) | Not set (follows type, then van) | Dashboard `set_collection_intervals_override` (route.ts:3439-3458). **Changing a van's spacing in Manage clears both on every event of that van** (`app/api/manage/route.ts:2721-2727`). |
| Private link | `is_private`, `private_name`, `private_token`, `private_event_links` | `applyPrivacy` only | `applyPrivacy` only |
| Stock | `event_item_stock`, `event_category_stock`, `event_option_stock` | None (menu default) | Dashboard only |
| Tax | One rate per truck. `truck_events.tax_rate_bps` is retired (`lib/order-charge-rules.ts:13-14`). | — | — |
| Notes for customers | `truck_events.notes` (shown on the schedule, order page, map and embed) | From the form | Edit panel. `customer_note` is not shown to customers, and `event_notes` are staff-only. |
| Others | van, place, auto open/close (truck defaults), order-ready, pause and offline settings | — | Mostly dashboard; the order-ready master switch rewrites every event |

**Pre-orders are not set per event.** The truck rule `preorder_open_rule` (default "on confirm") applies, with per-item deadlines
(`lib/preorder.ts:164-184`).

**Tables pointing at an event** (live): orders and document_shares are **set null** on delete. collection_times,
production_slot_usage, event_deals, event_option_stock, event_post_backgrounds, event_item_prices, private_event_links, event_weather and
event_notes **cascade**. event_item_stock and event_category_stock have no foreign key. `slot_capacity` is keyed by date, not by event.

### 1.4 Everything that reads events, and what 12 weeks of dates would do

- **Dashboard:**
  - today's events: `app/api/dashboard/route.ts:232-244`;
  - the event list: `/api/events/manage`, which has no limit and is fine;
  - the default event is the open one, else the next (`lib/event-default.ts`).
  - Unchanged by pitches.
- **Kitchen capacity:** per date (`slot_capacity`, `production_slot_usage`). Unchanged.
  - Already true today: two vans on one date share one capacity grid (`lib/provision-demo-event.ts:112`).
  - Already true today: a `.maybeSingle()` per date (`app/api/dashboard/action/route.ts:2909`) errors with two vans on one date.
- **Customer order page:**
  - `/api/events` keeps the first 50 (`app/api/events/route.ts:104`);
  - the page shows the next 14 days (`trucks/[slug]/order/page.tsx:1186-1195`);
  - a date can be ordered by link as soon as it is confirmed (`/api/menu` :212-224, `/api/orders/submit` :410-430).
- **Schedule page and custom domain:** `/api/embed/events` has no limit, and the truck page uses the discovery feed with no date limit.
  Every pitch date shows, as the spec intends.
- **Village Foodie map, listing, venue and truck pages:** see **Q2**. This one breaks.
- **Social posts and weekly post:** operator-triggered only (`app/api/weekly-post/route.ts:659,1128,1918`). Pitch dates are ordinary
  events there.
- **Trial:** set at signup only (`lib/provision-truck.ts:448,522`). No event can start it, which meets the spec with no change.
- **Emails:** none on create or confirm. Cancelling emails the customers (above).
- **Scraper emails:**
  - The empty-schedule email counts future events, so pitch dates rightly stop it (`scripts/run-scraper.js:1784-1794`).
  - The new-events email is scraper-only (`inbound-schedule/route.ts:319-326`).
- **Reports:**
  - the Reports picker reads the last 30 days, limit 20 (`app/api/manage/route.ts:3569-3578`);
  - Paperwork lists upcoming events with **limit 60** (`app/api/manage/paperwork/route.ts:91-92`).
- **Forecast:** past `confirmed`/`open`/`closed` events count as markets (`lib/forecast/markets.ts:37`). A pitch date the truck missed
  without cancelling counts as a day with no sales, exactly as a one-off event does today.
- **Auto open and close:** `supabase/functions/auto-event-scheduler/index.ts:104-170` only looks at ±1 day. Pitch dates take the truck's
  auto open and close defaults, as Manage does.
- **Admin:** no event lists. Billing is not per event. `lib/delete-truck.ts` relies on cascades from `trucks`, so the new table must
  cascade with the truck.
- **Plan limits:** there are none on events. Event types, private events, delivery and advance pre-ordering stay gated as today.
- **Scheduled jobs:**
  - Vercel crons are in `vercel.json` (14), authorised with `Bearer CRON_SECRET` or an admin (`app/api/cron/till-close/route.ts:20-29`).
  - pg_cron (live) runs auto-event-scheduler, heartbeat and forecast weather.
  - The top-up job will be one more Vercel cron, run daily.

### 1.5 The duplicate check and the scraper

- **The scraper bridge's duplicate check** (`app/api/inbound-schedule/route.ts:210-219`): it compares every event of the truck on that
  date **of any status, cancelled included**, by venue id or a fuzzy name match. Time and van are ignored.
  - **A cancelled date is never re-queued while its row exists.** That is what the spec wants.
  - **A skipped pitch date has no row, so the scraper *would* queue it.** That needs adding.
  - **A different time at the same place and date is silently skipped**, never flagged. That needs adding.
  - **The bridge never updates an existing event**, so it cannot overwrite a pitch date.
- **Manage's clash and duplicate warning** (`lib/event-conflicts.ts:85-139`): it ignores cancelled events, as the spec wants.
  - **It flags two different vans** at one place or time, on the "one-van assumption" (:108-111).
  - The spec says two vans at one place must be allowed, so this changes.
- **Manage requires a van when the truck has 2+ vans** (page.tsx:8560). So the only van-less events on such a truck are unapproved
  scraped ones, and approving them needs a van (`events/action` confirm).

### 1.6 What could touch Pizzeria Gusto's existing events or orders

- **Nothing in the build changes an existing event by itself.**
  - New columns are nullable with defaults.
  - Pitch dates only ever exist where a pitch was created.
  - The top-up job only reads pitches.
- **Gusto (110 events, none in the future today, one van) is affected only through shared code paths:**
  - the clash check, which becomes van-aware and blocking (Q1);
  - the map feed (Q2);
  - the scraper's new rules, which only add skips and flags and never write to an existing event.
- Testing uses the test trucks only. Pizza Kitchen (`test-truck`) has two vans, which is right for the two-vans case.

---

## 2. Decisions needed (why I stopped)

**Q1 — "Blocked everywhere" versus the two "go ahead anyway" buttons that exist today.**

The spec says a same-van overlap is *blocked* everywhere events are created or changed, including scraper approval. Today two screens
deliberately let the operator go ahead:
- Dashboard "Create event now" offers "Create anyway" (CreateEventSheet, events-overlap-2), and blocks any overlap even with a different
  van.
- Manage's Approve goes ahead on a second click.

Choices:
- **A:** block same-van overlaps everywhere, with no "anyway". Different vans are always allowed. Closed and cancelled events never
  clash, so on the dashboard "End the other event, then create" still works.
- **B:** block everywhere in Manage (Add event, Copy, import, approval and regular pitches), but keep the dashboard's "Create anyway" for
  today's event, made van-aware.
- **C:** keep both as warnings and block only regular pitches.

*Recommended: A* (it is what the spec says).

**Q2 — The Village Foodie map and truck pages would lose events once pitches exist.**

`app/api/discovery/events/route.ts:289-334` reads every truck's confirmed future events, ordered by date. It is cut at the database's
1,000 rows, then at **200 rows across all trucks**, *before* the active, hidden and country filters. There are only 2 future events
platform-wide today. Twelve weeks of pitches for a handful of trucks passes 200, and later dates, then whole trucks, drop off:
- the map;
- the listing;
- the venue pages;
- the truck pages (`TruckClient` uses the same feed).

Spec principle 1 says the map works unchanged, so the feed has to change. That means changing a live public page outside the five
screens. Choices:
- **A:** move the visibility filters (active, not excluded, shown on the site) into the query, and cap per truck rather than across all
  trucks. Every truck keeps its next dates; the feed keeps its shape.
- **B:** show at most N weeks of each truck's dates in the public feeds (say 4), and leave the rest of the feed as it is.

*Recommended: A.* Test trucks and hidden trucks stop using up the places, too.

**Q3 — Changing the event type of one date.**

The spec's screen 4 asks "Only this date / This date and future dates" when the event type changes. But Manage's Edit event cannot change
a type today. The type is set at Add event only; after that, the dashboard changes it with its own confirm, which can clear that date's
own prices. Choices:
- **A:** add the type pills to Edit event, for regular pitch dates that are not today's or open, with the two-choice question.
- **B:** keep today's rule. A pitch's type for future dates changes in "Edit future dates". One date's type changes on the dashboard as
  now, and marks the date "Changed for this date". Edit event asks the question for times, place and van only.

*Recommended: B* (it keeps the existing rule and its confirm).

---

## 3. What I will do by default (no decision needed; say if not)

- **The pitch table:** pitch, van and place link, rule, days, every N weeks / monthly nth or last weekday, end date or none, skip dates,
  times, default settings (type, deals, spacing, delivery, notes), and `generated_until`.
  - It cascades with the truck.
  - RLS is on, with service-role access only. `truck_events` is publicly readable, so the new columns on it hold only ids, a flag and
    the website time.
- **On `truck_events`:**
  - `regular_pitch_id` (set null if the pitch row is ever removed);
  - `changed_for_date boolean`;
  - a partial unique key on (pitch, date) **where not cancelled**, so a cancelled date can be added again;
  - `scraped_time_differs` (the website's time, for the flag).
- **Cancelling a pitch date** works exactly as today. The date is then also treated as skipped, so the top-up never recreates it.
  "Add this date back" creates a fresh date, after the clash check.
- **"This date and future dates" and "Edit future dates"** never touch:
  - past dates;
  - today's or open dates;
  - dates with orders;
  - dates marked "Changed for this date".

  A default setting (deals, spacing, delivery, notes) is updated only on dates that still have the old default. So a dashboard change to
  one date's delivery or spacing survives, without a flag for every field.
- **Stop future dates:** later dates with no orders are deleted, with their empty stock rows. Dates with orders stay and are listed. No
  new dates are added.
- **The scraper:**
  - skips a place and date that matches a pitch's skipped or cancelled date;
  - never writes to a pitch date;
  - when the website shows a pitch date's place at another time, stores that time on the date and shows "Your website shows 17:00–20:00
    for this date" on the event card.
- **The top-up job:** a Vercel cron, once a day.
  - One read of pitches with no end date that are behind the 12-week mark, then inserts.
  - It skips trucks that are inactive, excluded (setup or hidden), demo, with no plan, or paused by billing (`billingGateForTruck`).
  - It never backfills.
- **Clash check (as in Q1):** one shared helper, van-aware, ignoring cancelled and closed events, handling midnight. The message: "Van 1
  already has an event on Tue 12 Jan from 17:00 to 20:30."
- **Left as today (worth knowing, not changed):**
  - the van spacing save and the order-ready master switch still reset every event of the van or truck, including pitch dates;
  - a missed, uncancelled date counts in the forecast;
  - Paperwork's upcoming list stays at 60;
  - dates can be pre-ordered by link as soon as they exist, while the order page shows 14 days.

---

## Undo (only if Dominic asks)

Step 0:

```sql
begin;
alter table public.card_terminal_brands drop column if exists display_name;
commit;
```

Revert the code (commit 31e2ec3b) first: its select names `display_name`, so dropping the column under it would make the FAQ name no
brands. Then run the SQL above, and revert ec6a67e5 (the migration file).
