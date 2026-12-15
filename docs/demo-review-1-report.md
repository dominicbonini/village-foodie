# demo-review-1 — what the live "Upload my menu" demo does today (7 December 2026)

Written for Dominic, to decide the next demo change. **Read-only:** no code change, no migration, no commit, no deploy,
no demo built on production, no trading truck touched. Only read-only SQL (§7). No `.env*` file was opened.

*(This overwrites the earlier demo-review-1 report of 30 October, which is still in git history at 3240c536.)*

**The brief:** nothing in it arrived garbled. One possible conflict, flagged rather than chosen: "show every SQL query
inline in chat" against "in chat, give me only a two-line summary". I read the second as the final message, so the queries
went into a chat message during the work and the final reply is the two-line summary. Say if you meant something else.

**What was compared:** `main` = `origin/main` = `3b6f8644`. The checked-out branch `batch-2` is 16 commits ahead (forecast,
footer, Next 16.4.6), but **none of those commits touches a demo file**, so the working tree equals `main` for everything
read here. Which commit is live on Vercel was **not** checked (you deploy by hand). The live JavaScript was checked for the
sign-up flag (§4).

---

## Summary

| # | Question | Answer |
|---|---|---|
| 1 | Phone kitchen view | **A cut-down, demo-only view, not the real KDS.** One card (the newest order) with one button at a time: Start cooking → Ready. |
| 2 | Laptop kitchen panel | **The same cut-down card**, every order this tab placed, in a dark panel beside the framed order page. Not the real KDS. |
| 3 | Broken since V16.9? | **Nothing broken found.** The walkthrough code changed only cosmetically. Production ran it end to end on 22 Nov, and the fixture harness passes today (69/0). |
| 4 | "Start free, keep my menu"? | **Yes, sign-up is on in the live build.** The laptop band reads **"Start free, keep my menu"**; the phone sheet reads **"Start free for 3 months, keep my menu"**. ⚠️ The order page's own demo banner still reads **"Save my menu →"** but opens the sign-up form. |
| 5 | Full KDS on phones | Possible. Recommended: the **real order card inside a tablet-styled kitchen screen**, fed by the walkthrough API (medium effort). Running the **real KDS page** without the token is a large refactor. Plan in §5. |
| 6 | `demo_events` recording? | **Yes.** 63 rows since 9 Nov; 4 rows in the last 3 days. Counts in §6. |
| 7 | Last 3 days | **One demo**, built 6 Dec 19:15 UTC, landing page, **country BE (not NL)**, gmail.com, 19 items. It reached `build_ok` and `menu_viewed` (twice: 6 Dec 19:15 and 7 Dec 11:26) and **placed no order**. No other build in the window. |

---

## 1 · The phone flow (< 1024 px)

**Code:** `components/demo/DemoWalkthrough.tsx:228-263` (phone branch), `KitchenCard` at `:302-336`;
`app/(app)/trucks/[slug]/order/page.tsx:2444-2449` (the handoff after ordering).

**The path:**
1. `/try/<slug>` posts `open` to `/api/demo/walkthrough`, which counts `menu_viewed` and restarts an ended service (empty).
   On a phone the page then `location.replace`s to the real order page `/trucks/<slug>/order`.
2. **Order page (step 1):**
   - the banner "Demo · this is your menu…";
   - "Step 1 of 3 · Order like one of your customers";
   - the name defaults to "Alex", there is no email field, and a payment panel replaces the card step.
   On submit, the order key goes into this tab's `sessionStorage` and the page goes to `/try/<slug>?view=kitchen`.
3. **Kitchen view (`?view=kitchen`)** is the walkthrough's own screen, **not** `/dashboard/<token>/kds`.

**What the visitor sees on the kitchen view, top to bottom:**
- the HatchGrab logo header (site-chrome-1);
- a plain "DEMO MODE" strip, with no sentence and no button on this view;
- the label "YOUR KITCHEN SCREEN";
- a white speech bubble, while the order is not ready:
  - before cooking: "Step 2 of 3", "This is your kitchen screen" and "…Tap Start cooking.";
  - while cooking: "When the food is ready, tap Ready…";
- **one order card: only the newest order** this tab placed (`card(latest, 'phone')`), even if they ordered several times.
  The card shows:
  - "Order #<n>";
  - a status badge: New order / Cooking / Ready;
  - the customer name;
  - "Collect at HH:MM" or "Collect as soon as possible";
  - one line per item ("1× Margherita") and one per deal name;
- after Ready, a **bottom sheet**:
  - "Step 3 of 3 · done";
  - "Alex has just been told their food is ready.";
  - the "That's HatchGrab…" line;
  - **"Start free for 3 months, keep my menu"**;
  - a "Try another order" link.

**What the visitor can tap:** Start cooking, then **Ready** (one big button that changes). On the sheet: Start free and Try
another order. With no order, the empty state shows "Waiting for orders" and a "Back to the menu" link. Updates come from
polling every 3 s.

**Real KDS features the demo does not show** (from `app/(app)/dashboard/[token]/kds/page.tsx` and
`components/dashboard/OrderCard.tsx`):
- **Layout:**
  - more than one order (the queue panel of cards);
  - the List / Grid layout switch;
  - the Full / Cook card style;
  - the Done strip ("done today").
- **Timers and urgency:**
  - age in minutes ("ageMins");
  - minutes late;
  - the prep-aware green → amber → red urgency colour.
  The demo card's colour shows its status only, and its collection time is static text.
- **The To-make bar:** item counts across all live orders.
- **Event controls:**
  - the event bar (status dot, venue, time) and Manage event (extend, finish, cancel, pause, extra wait);
  - the Start-event, recently-closed, pause/extra-wait, offline and scope-mismatch banners.
- **Card actions besides cooking / ready:**
  - confirm and reject;
  - collected, and the handover step ("Payment & handover");
  - mark paid (cash or card) and paid-and-collected;
  - undo collected, undo paid;
  - edit, cancel;
  - give or remove a buzzer.
- **Card details:**
  - item options and modifiers;
  - order and line notes;
  - amounts and payment state (paid, part-paid, card held, refunded);
  - item grouping by category.
- **Buzzers:** the buzzer grid.
- **Screen settings:**
  - the new-order sound and sound settings;
  - Screen on / keep awake;
  - the Ready step and Payment & handover switches.
- **The rest:**
  - toasts with undo for the ready email;
  - the PIN lock and app lock;
  - the native offline outbox;
  - the existing one-time demo "intro" popup on the real KDS.

## 2 · The laptop flow (≥ 1024 px)

**Code:** `components/demo/DemoWalkthrough.tsx:174-226`.

**What the visitor sees:**
- the logo header;
- the demo banner with the full sentence;
- a three-step bar: Order like a customer / It arrives in your kitchen / Mark it ready. Each step shows ✓, current or next.
- **Left:** "YOUR CUSTOMER'S PHONE", the real order page in a 390 × 760 phone-frame `iframe`. Its own demo banner shows the
  "Save my menu →" button (§4).
- **Right:** "YOUR KITCHEN SCREEN", a dark panel:
  - "Waiting for orders" when empty;
  - otherwise **every order this tab placed**, newest first, one column (two at ≥ 1280 px). These are the same
    `KitchenCard`s as on the phone.
  - The button reads "Start cooking" → "Ready for collection".
- **After Ready:**
  - the phone frame is covered by "Your order is ready / Collect it at the truck.";
  - a sticky band at the bottom shows "That's HatchGrab. Your menu is already set up." with **"Start free, keep my menu"**
    and "Order again" (which reloads the framed order page).

**Hidden from the real KDS:** the same list as §1, except that the laptop does show several orders. There is still no
queue logic, no timers, no To-make bar, no event bar, no payment or handover, and no settings.

Reference screenshots (fixture data, from demo-2; they predate the logo header but are otherwise current):
- phone: `docs/demo-2/chromium-kitchen-390.png`, `docs/demo-2/chromium-final-390.png`;
- laptop: `docs/demo-2/chromium-kitchen-1512.png`, `docs/demo-2/chromium-final-1512.png`.

No new screenshots were taken. The code was enough to answer.

## 3 · Has anything since V16.9 changed or broken the walkthrough?

**Nothing broken found.**

**Evidence:**
- **Production ran it end to end after the riskiest changes.** Demo `demo-awermzyfr…` on 22 Nov went
  build → menu_viewed → order_placed → cooking_started → ready_pressed → signup_started (Q11). That is after cwv-2,
  demo-claim-2 and app-fixes-1, assuming they were live by then.
- **`node scripts/demo-2.cjs` today: 69 passed, 0 failed.** It covers:
  - email first;
  - no seeding;
  - the visitor's order on the kitchen view and only theirs;
  - Start cooking → Ready;
  - the token never in a URL;
  - the events;
  - the Start free prefill and claim;
  - the signup-off fallback;
  - G11;
  - the privacy drift check.
  It runs on fixtures only; nothing touched the database or the network.
- **The route still resolves.** `/try/<slug>` is two segments under `app/(app)/try/[slug]`, so cwv-2's one-segment 404 rule
  in `proxy.ts` / `lib/top-level-routes.ts` does not apply. The live `/try/<made-up-slug>` shell answered 200.

**Commits since V16.9 (3240c536 → main) that touch the walkthrough, its API, the sign-up button or the order page:**

| Commit | Date | What it did to the demo | Effect |
|---|---|---|---|
| `7e1effa7` copy-truth-1 | 2 Nov | trial-line wording in `DemoGetStarted`; `trialMonths` passed from the walkthrough | wording |
| `8269100a` site-chrome-1 | 5 Nov | logo header added to both walkthrough layouts | cosmetic |
| `98445b9b` cwv-2 (move) | 6 Nov | `app/try` → `app/(app)/try`, byte-identical; same root layout as `/trucks/…/order` | none |
| `b4ff9145` cwv-2 | 6 Nov | the landing's demo pop-up code moved to `DemoModalBody.tsx` (loaded on idle or intent); `demo-2.cjs` re-pinned (4 lines) | none found |
| `3af55f4f` demo-claim-2 | 9 Nov | `signup_started` counted from every sign-up surface; menu carried into the account | additive |
| `c6e806cb` app-fixes-1 | 15 Nov | `InAppNavigationGuard` in the app layout. **Native app only**; on the web it attaches nothing | none on web |
| `9cc5edea` free trial, `0f01ca0e` partners-2, `659ece57` partners offer | 16 Nov | `DemoGetStarted`: trial wording, the partner-code field's words | inside the sign-up modal |
| `5f4092d2`, `1ea69047`, `80328fa5`, `f9b83203`, `97e2b996` | 12–13 Nov | order page: collection anchor, longer intervals, event box, allergens | order page generally |
| `12e9a770` france-vat-1 | 23 Nov | order page: a VAT rate per item | **after** the last production walkthrough (22 Nov) |
| languages-world-1/2/3 (≈30 commits) | 10–22 Nov | `demoWalk` strings for new locales, all switched off | none for live languages |

**Not verified:**
- a production walkthrough after 22 Nov, because building a demo on production is outside this brief;
- which commit is live.

france-vat-1 is the only order-page change after the last good production run, and the fixture harness passes with it.

## 4 · Does the sign-up button say "Start free, keep my menu"?

**Yes. The live build has sign-up switched on.**

**The code path** (`components/DemoGetStarted.tsx:389-399`):
- `canSetup = (NEXT_PUBLIC_SIGNUP_PUBLIC === 'true' || isAdmin) && !!(token || slug)`;
- when `canSetup` is true, the walkthrough's `setupLabel` is used:
  - laptop band: `demoWalk.bandStart` = **"Start free, keep my menu"**;
  - phone sheet: `demoWalk.startFree` = **"Start free for 3 months, keep my menu"**. The 3 comes from the sign-up default
    plan `trial`, `trial_months = 3` (Q10). It would read "Start free, keep my menu" only if the month count were 0 or
    missing.
- when `canSetup` is false, the label falls back to "Save my menu →".

**Live check (read-only):**
- `GET https://www.hatchgrab.com/try/demo-review-probe-0000` (a made-up slug; curl runs no JavaScript, so nothing was
  opened or built) returned 200.
- Its chunk `750040c027b4dbd4.js` has the expression compiled to `let e2=!!(e||r)`, i.e. `!!(token||slug)`. The flag was
  `'true'` at build time and folded away.
- On 1 Nov the manual recorded it unresolved (`"true"===…env.NEXT_PUBLIC_SIGNUP_PUBLIC`). **That has changed:** Open
  item 17 / §27's "BOTH `SIGNUP_PUBLIC` VARIABLES" can now be marked as served.
- The server gate is consistent with this: a landing demo was signed up on 9 Nov (`signup_done`, Le Roi du Churrasco).

**⚠️ One leftover label.** The order page's own demo banner button (`order/page.tsx:4783`, also on the demo dashboard and
KDS) uses the variant's banner word:
- for an **uploaded** menu, `demoGetStarted.upload.bannerButton` is still **"Save my menu →"**, although with sign-up on it
  opens the **sign-up** form ("Set up your truck");
- a sample-menu demo reads "Set up my truck →".

So on step 1, and in the laptop's phone frame, the visitor sees "Save my menu →". demo-2 noted this and left it, because
its brief gave only that banner's sentence. It is a one-string change if you want it to say "Start free…" too.

## 5 · Showing the full kitchen screen on phones with only the visitor's order(s)

**Constraints that shape the options:**
- **The real KDS runs on the dashboard token.** It sends it 93 times to `/api/dashboard`, `/api/dashboard/action`,
  `/api/events/manage` and `/api/events/action`. It already accepts the token **as a prop** from a server component
  (`app/kds/[kds_token]`).
- **demo-2's rule:** the walkthrough works by **slug** and never holds the token.
- **The slug is public** (it is in the order page's address). Anything that turns slug → token makes the slug a full
  credential.
- **Each landing visitor has their own demo truck,** so "only the visitor's orders" nearly equals "all orders on the
  truck". The exceptions are a shared slug and outreach demos, where an admin's orders also land.
- **Scaling a 1024-wide tablet frame onto a 390-px phone gives about 38%:** 14 px text becomes about 5 px, which is
  unreadable. The real KDS already has its own phone-width layout.

**Options:**

| Option | What | Effort | Risk |
|---|---|---|---|
| **A · Real card, demo shell (recommended)** | Use the real `OrderCard` (KDS grid style, `kdsMode`) and a light copy of the KDS header, To-make bar and event bar look, in a tablet-styled frame. Feed it from `/api/demo/walkthrough`, extended to return what the card needs: options, notes, slot, status, a minimal payment state. Buttons map to the route's `start_cooking` / `ready` (optionally `collected`). Phones: the kitchen screen at phone width with a tablet bezel, plus a "see the full tablet view" button that opens a landscape, pannable preview. Laptop: the same thing in a tablet frame on the right. | Medium, about 1–2 days plus re-pins (`demo-2.cjs` §3, screens harness, any new strings in every locale) | Low: no token and no change to the operator's KDS. The card's prop surface needs a shim (`truck`, `slots`, `catConfigs`, `ledgerRows`). |
| B1 · Real KDS mounted with the token | Server-resolve slug → token and mount `<KdsPage token>` | Small | **Reject:** it turns the public slug into the demo's full credential (the token would be in the page data and in every request). Breaks demo-2's rule. |
| B2 · Real KDS, demo-scoped | Refactor `KdsPage` to take a data/actions adapter so it can run against the walkthrough API with no token, add an `onlyOrderKeys` filter, and hide token-only controls (many are already hidden on a demo) | High: several days; a 3,400-line file, 93 call sites, offline/outbox/native paths; harnesses that render the KDS (language-phase-1b etc.) | **High:** it touches the screen every operator uses in service |
| C · Per-visitor kitchen key | Mint a demo-only key at build time (kept in `sessionStorage`, like the order keys) for a scoped copy of `/api/dashboard` | B2's adapter work plus a new credential | Medium–high; no gain over B2 |
| D · Picture around the live card | A static image of the full KDS as the backdrop, with the live card inset | About half a day | Not interactive; goes stale whenever the KDS changes |

**Phone presentation (for A):**
- **Rejected: a scaled tablet frame** (too small to read).
- **Weak: a "turn your phone sideways" prompt.** About 844 × 390 leaves around 300 px under the browser bars, and many people
  won't rotate.
- **Recommended: the phone-width kitchen screen inside a bezel,** with an optional full-tablet preview.

Nothing was built.

## 6 · Is `demo_events` recording? (last 30 days, Q1–Q2)

**Yes.** 63 rows in total, first on 9 Nov 16:56 UTC, last on 7 Dec 11:26 UTC. Every row is `source = landing`; there were
no outreach events in 30 days.

| Event | Rows | Distinct demos | First (UTC) | Last (UTC) |
|---|---|---|---|---|
| build_started | 9 | — (no demo id is recorded at that point) | 9 Nov 16:56 | 6 Dec 19:15 |
| build_ok | 9 | 9 | 9 Nov 16:57 | 6 Dec 19:15 |
| build_failed | 0 | | | |
| sample_used | 0 | | | |
| menu_viewed | 20 | 9 | 9 Nov 16:57 | 7 Dec 11:26 |
| order_placed | 6 | 4 | 9 Nov 19:06 | 22 Nov 16:33 |
| cooking_started | 5 | 4 | 9 Nov 19:06 | 22 Nov 16:33 |
| ready_pressed | 5 | 4 | 9 Nov 19:06 | 22 Nov 16:33 |
| signup_started | 8 | 3 | 9 Nov 19:06 | 22 Nov 22:23 |
| signup_done | 1 | 1 | 9 Nov 20:13 | 9 Nov 20:13 |

**Per demo (Q11):**
- 9 builds: 9 Nov ×5, 10 Nov ×2, 22 Nov ×1, 6 Dec ×1.
- 4 placed an order and finished the walkthrough.
- 3 pressed Start free.
- 1 signed up: `demo-mk65…`, Le Roi du Churrasco, whose session is kept as claimed.
- Most of the 9–10 Nov builds look like launch testing. No event is recorded with an email, so this is not certain.

⚠️ **`build_started` carries no demo id** (Q5 shows `demo_id = null`), so builds that fail before a truck exists can be
counted but not traced. `build_failed` has never fired.

## 7 · Demo sessions created in the last 3 days (Q4, Q5, Q7, Q8)

**One session. No other build happened in the window:** Q5 shows a single `build_started`, and the 24-hour sweep deleted
nothing in those 3 days (Q7 is empty).

| Field | Value |
|---|---|
| Truck | `demo-8j98tz21js5hn8yeaq7wcqdhq4` |
| Created | **6 Dec 2026, 19:15 UTC** (20:15 Brussels / Amsterdam) |
| Source | landing |
| Country | **BE** (timezone Europe/Brussels) |
| Visitor email given | yes, **gmail.com** |
| Save-my-menu email | no |
| Tips tick | no |
| Menu | uploaded (`extraction_source = upload`), **19 items** found |
| Funnel | `build_started` 19:15:25 → `build_ok` 19:15:36 (11 s) → `menu_viewed` 19:15:39 → **`menu_viewed` again 7 Dec 11:26:55** |
| Reached | build, menu viewed. **Not** order_placed, cooking, ready or Start free |
| Orders on the truck | 0 |
| Claimed | no |
| Expires | **7 Dec 2026, 19:15 UTC**: the sweep deletes it, its email and its menu file within the hour after |

**Is this the Netherlands visitor?** It is the only demo on 6 Dec, so very probably yes, but it was **built as Belgium**:
- NL is switched on (Q8: `NL=true`, `BE=true`), so a request located in NL would have been built as NL;
- the demo's country comes from `visitorCountryCodeOf` (`lib/visitor-country.ts:143`): the `?country=` parameter first,
  then the `hg_country` cookie, then Vercel's IP country;
- so the visitor arrived with `?country=be` or a BE cookie (for example after visiting `/be`), or their connection
  located in Belgium.

PostHog or Vercel's request logs could tell which; neither was read here.

**What they did:** they opened the demo, came back the next morning at 11:26 UTC (probably from the emailed link), and never
placed an order. `menu_viewed` fires when `/try/<slug>` opens, on both phone and laptop, so the device is unknown. If you
want to look at their menu or email before it is deleted, it is in Admin › Demos until about 19:15 UTC today.

---

## Every read-only query run

All through the Supabase SQL tool; nothing was written.

```sql
-- Q1 · demo_events, last 30 days, per event and source
select event, coalesce(source,'(null)') as source, count(*) as n, count(distinct demo_id) as demos, min(at) as first_at, max(at) as last_at
from public.demo_events
where at >= now() - interval '30 days'
group by event, source
order by event, source;
```
```sql
-- Q2 · demo_events, all time
select count(*) as all_rows, min(at) as first_ever, max(at) as last_ever from public.demo_events;
```
```sql
-- Q3 · demo_sessions columns
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='demo_sessions' order by ordinal_position;
```
```sql
-- Q4 · demo_sessions created in the last 3 days, with country, email yes/no + domain, items and funnel
select s.truck_id,
       to_char(s.created_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as created_utc,
       case when s.discovery_truck_id is null then 'landing' else 'outreach' end as source,
       t.country,
       case when s.visitor_email is not null then 'yes' else 'no' end as visitor_email_given,
       split_part(s.visitor_email, '@', 2) as visitor_email_domain,
       case when s.email is not null then 'yes' else 'no' end as save_my_menu_email,
       s.marketing_opt_in,
       s.extraction_source,
       (select count(*) from public.menu_items_db m where m.truck_id = s.truck_id and m.is_active) as items_found,
       (select string_agg(distinct e.event, ', ') from public.demo_events e where e.demo_id = s.truck_id) as funnel_events,
       s.first_opened_at is not null as first_opened,
       s.claimed_by_operator_id is not null as claimed,
       to_char(s.expires_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as expires_utc
from public.demo_sessions s
left join public.trucks t on t.id = s.truck_id
where s.created_at >= now() - interval '3 days'
order by s.created_at;
```
```sql
-- Q5 · every demo_events row in the last 3 days (catches builds whose session was already swept)
select e.id, e.demo_id, e.source, e.event, to_char(e.at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS') as at_utc
from public.demo_events e
where e.at >= now() - interval '3 days'
order by e.at;
```
```sql
-- Q6 · demo_cleanup_log columns
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='demo_cleanup_log' order by ordinal_position;
```
```sql
-- Q7 · sweeps in the last 3 days that deleted anything or failed → none
select to_char(run_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as run_utc, ok, expired_deleted, orphans_deleted, files_deleted, error
from public.demo_cleanup_log
where run_at >= now() - interval '3 days' and (expired_deleted > 0 or orphans_deleted > 0 or files_deleted > 0 or not ok)
order by run_at;
```
```sql
-- Q8 · the 6 Dec demo truck: country, zone, orders, events; NL/BE switched on?
select t.id, t.country, t.timezone,
       (select count(*) from public.orders o where o.truck_id = t.id) as orders_on_truck,
       (select count(*) from public.truck_events ev where ev.truck_id = t.id) as events_on_truck,
       (select string_agg(cs.country_code || '=' || cs.enabled::text, ', ' order by cs.country_code)
          from public.country_settings cs where cs.country_code in ('NL','BE')) as nl_be_enabled
from public.trucks t
where t.id = 'demo-8j98tz21js5hn8yeaq7wcqdhq4';
```
```sql
-- Q9 · (failed: plans has no id column)
select id, is_signup_default, is_trial, trial_months from public.plans where is_signup_default;
```
```sql
-- Q10 · the sign-up default plan (its trial months feed "Start free for N months") → trial, 3 months
select * from public.plans where is_signup_default;
```
```sql
-- Q11 · per-demo funnel, last 30 days
select e.demo_id,
       to_char(min(e.at) at time zone 'UTC', 'YYYY-MM-DD HH24:MI') as first_event_utc,
       string_agg(e.event || case when c > 1 then ' x' || c else '' end, ', ' order by first_at) as events,
       exists (select 1 from public.demo_sessions s where s.truck_id = e.demo_id) as session_still_exists
from (
  select demo_id, event, count(*) as c, min(at) as first_at, min(at) as at
  from public.demo_events
  where at >= now() - interval '30 days' and demo_id is not null
  group by demo_id, event
) e
group by e.demo_id
order by min(e.at);
```
```sql
-- Q12 · what "Order #" shows (orders number columns) → id (text), buzzer_number
select column_name, data_type from information_schema.columns
where table_schema='public' and table_name='orders' and (column_name in ('id','order_number','display_number','ticket_number') or column_name like '%number%')
order by ordinal_position;
```

**Other read-only checks:**
- **Live site:** `curl https://www.hatchgrab.com/try/demo-review-probe-0000` (made-up slug, HTML only, no JavaScript run)
  and its 24 static chunks, saved in the session scratchpad. They show the sign-up flag folded to true in
  `750040c027b4dbd4.js` and the walkthrough strings in `6d3f150df0bbaaa1.js`.
- **Harness:** `node scripts/demo-2.cjs`: **69 passed, 0 failed**. Fixtures only, an in-memory database, `fetch`
  recorded. `git status` afterwards showed no file changed outside `docs/`, all of which were already modified before
  this run.

## Open points for Dominic

1. **The next demo change:** option A in §5 (the real card in a tablet-styled kitchen screen) is my recommendation. B2 only
   if you want the literal KDS and accept a refactor of the operators' screen.
2. **"Save my menu →" on the demo order page** opens sign-up for uploaded menus: change it to "Start free…"? (§4)
3. **The manual:** Open item 17 and §27's "BOTH `SIGNUP_PUBLIC` VARIABLES" can be updated, because the live build now
   carries the client flag (§4). §55 V16.9 is otherwise accurate.
4. **The 6 Dec visitor** was built as BE, not NL (§7). Their demo deletes itself at about 19:15 UTC today.
