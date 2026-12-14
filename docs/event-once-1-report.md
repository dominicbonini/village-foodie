# event-once-1: the event is shown once per screen (14 December 2026)

Branch `batch-2`. Nothing is committed or deployed, and no database row was touched.

The dev server does not need a restart. Server-rendered words are read per request. The client catalogs were rebuilt with `scripts/split-messages.cjs`, so a page refresh is enough.

**The rule (Dominic, 14 December):** when the event bar shows the event, its venue, date and times appear nowhere else on that screen.

**Result:**
- Every place that broke the rule is fixed on the real dashboard and the real kitchen screen, for every truck.
- The Add order panel now always shows the same event as the bar.
- The kitchen screen's bar now shows a private event's name, not its venue, as the dashboard bar already did.
- The new check script passes 814 of 814 checks after the fix, in Chromium and WebKit.
- The same script, run on the old code, catches every duplicate: 76 failures (70 in the main run and 6 in the A5 run).

## Screenshots

All screenshots are in `docs/event-once-1/` and named `<before|after>-<engine>-<scenario>-<view>-<width>.png`:
- engine: `chromium` or `webkit`;
- view: `orders`, `add` or `kds`;
- width: 390 (phone), 820 (iPad) or 1512 (laptop);
- there are 156 BEFORE and 158 AFTER files; the two extra AFTER files are `after-<engine>-live-phone-change-event-picker-390.png`.

Scenarios:
- `live`: started;
- `notstarted`: confirmed today;
- `future`: confirmed, 5 days ahead;
- `finished`: closed 3 minutes ago;
- `noevent`;
- `private`: a 🔒 named event;
- `custom`: a custom event type;
- `mismatch`: the kitchen screen gets a different event back from the server;
- `a5`: today has only an unapproved event, and an approved one is later;
- `demo`: the demo dashboard.

**How the screenshots were taken.** The real pages ran on the dev server, with every `/api` call answered by fixtures for a made-up truck, "Test Kitchen (event-once-1)". Nothing reached the database, and no real truck was opened.

The supabase connection needed signing in again, so I could not look up `test-truck`'s token. The fixture route avoids that, and also avoids any database writes to create the statuses.

## 1. Each scenario

| # | Confirmed? | Where (original lines, HEAD) | When it showed | Before → after shots |
|---|---|---|---|---|
| A1 | **Confirmed** | [AddOrderPanel.tsx:2643](components/dashboard/AddOrderPanel.tsx) `phoneEventLine`, rendered at 2796 and 2813 | Below 640px, whenever an event was selected, in every status. **Also:** for a private event it printed the venue, which the bar deliberately hides. | `*-live-add-390`, `*-notstarted-add-390`, `*-private-add-390`, `*-custom-add-390`, `*-demo-add-390` |
| A2 | **Confirmed, with one addition** | [AddOrderPanel.tsx:2654-2689](components/dashboard/AddOrderPanel.tsx) `eventBanner` card | 640px and up, when the event is not open (confirmed, closed, or no fresh status). **Addition:** the future-event note at 2701 also repeated the date: "Sat 19 Dec event selected. …" | `*-notstarted-add-820/1512`, `*-future-add-820/1512`, `*-finished-add-820/1512` |
| A3 | **Confirmed** | [page.tsx:4642-4646](app/(app)/dashboard/[token]/page.tsx); condition at 3982 | Status `closed`, `closed_at` under 10 minutes ago, **and the closed event still selected**. The automatic choice never picks a closed event, so this happens right after Finish, or on a reload with `?event=`. | `*-finished-orders-*` |
| A4 | **Confirmed, with two corrections** | [kds/page.tsx:2765-2779](app/(app)/dashboard/[token]/kds/page.tsx) Start event box; 2864-2868 finished banner | Start box: `confirmed && !auto_open`. Finished banner: same condition as A3. **Corrections:** the Start box sat **above** the kitchen event bar (between "To make" and the bar), not under it. The kitchen bar is a white row, not the dark strip. | `*-notstarted-kds-*`, `*-future-kds-*`, `*-finished-kds-*` |

**What changed:**
- **B1.** The phone line is gone.
  - With no event selected, the phone still shows the "No event selected / Select event" box (`*-noevent-add-390`).
  - On a phone, changing event is Manage event ▾ → Change event, which opens the picker. Tested at 390 in both engines (`after-*-live-phone-change-event-picker-390.png`).
- **B2.** The Add order card (640px and up) is now a row of buttons with no orange box:
  - **Start / Restart event** (full width) beside **Change event**; or **Change event** alone when there is nothing to start;
  - the three notes stay underneath: future event, today not open, event ended.
- **B3.** The Orders tab and kitchen finished banners now read just "Event finished".
- **B4.** The kitchen screen's Start event is now just the button, moved **directly under the event bar** it acts on. A bordered box with only a button inside looked empty.
- **B5.** See §3.
- **B6.**
  - The private and custom-type scenarios pass in both engines. The dashboard bar shows "🔒 Sarah & Tom's wedding — Private event · times" or "📍 venue · times" with the "Wedding catering" type label.
  - The kitchen bar was wrong for private events (see §3) and is now fixed.
  - The kitchen bar has never shown a custom type label, and still does not.

## 2. What A5 found

**It can happen.** The two sides chose events differently:
- The panel used its own start-up default, `pickDefaultApprovedEvent`, at original line 1160.
- The dashboard uses `pickDashboardDefaultEvent`.
- The panel also ignored "no event" from the dashboard: `if (!controlledEvent) return` at 1029.

| State | Did the panel and the bar disagree? |
|---|---|
| Today has only unapproved events, and an approved one is later | **Yes, proven.** The dashboard selects nothing and its bar says "Approve an event to take orders". The panel picked the later event and showed "Market Square — Royston · Sat 19 Dec · 17:00–21:00" with a Start event button (`before-*-a5-add-*`). |
| The selected event is cancelled and no other event remains | **Yes, from the code.** The dashboard clears its selection (original page.tsx:3200). The panel kept the cancelled event, because it ignored "no event". Not screenshotted: it needs a live cancel. |
| Offline, picking an event never loaded on this device | **Yes, but only past a safeguard.** The panel switched first. Then the dashboard refused the switch (5183), so the bar stayed on the old event. The picker normally greys those events out. |
| No event today, only future events, demo | No: both pick the same event, or nothing. |
| Offline at start-up | No: the panel's own read fails and it picks nothing. |
| Only unapproved events and nothing approved later | No: both show nothing. |

**The fix:** the dashboard's selection is now the source of truth, including "no event".
- When the dashboard has no event, the panel has none either.
- The basket is kept, because nothing was switched and an order cannot be sent without an event anyway.
- The panel's own start-up default now runs only when no parent controls the panel, which never happens on the dashboard.
- A pick the dashboard refuses now springs back to the bar's event.
- Automatic selection was **not** changed otherwise.
- After the fix: `after-*-a5-*`. The bar shows no event and Add order shows "No event selected / Select event".

## 3. Anything else found

- **Fixed: the kitchen screen's "Orders not loaded" banner** (kds/page.tsx:2703) named the venue that the bar shows. It now always uses the existing sentence without the venue (`*-mismatch-kds-*`).
- **Fixed: the kitchen bar showed a private event's venue** ("📍 Oak Barn — Little Hadham").
  - The dashboard bar has hidden the venue since your 5 October rule. The kitchen bar never did.
  - It now shows "🔒 {name} — Private event · times", with the same formatter and the same words as the dashboard (`*-private-kds-*`).
  - Not a duplicate, but B6 asked for private events to show correctly in the bar.
  - Easy to take back if you would rather decide it separately.
- **Not changed: the Manage event menu.** Its heading repeats the venue, date and times on both screens. It is a pop-up over the screen, and that heading tells you which event Finish or Cancel will act on.
  - **It also shows a private event's venue.** Tell me if you want either changed.
- **Not changed: the event picker's list.** It lists events to choose from, so it does not repeat the bar.
- **Not changed: the ASAP ready line for a future-day order** in Add order ("Ready Sat 19 Dec …", AddOrderPanel ~2032). That is the order's ready time, not the event.
- **Phones lose the date line.**
  - Both bars hide their date line below 640px and in the demo.
  - The kitchen Start box used to show "Sun 25 Oct · 17:00–21:00" on phones. A not-started future event's date is now on no phone screen.
  - If you want it, the bar could show the date on phones.
- **Dev only, not fixed:** in development, a fresh browser with no truck saved on it shows "Can't take orders on this device right now".
  - React's development double-mount aborts the dashboard's first read, and the in-flight guard then drops the second.
  - Production is not affected. The harness ignores aborts for the first 1.5 seconds to load as production does.
- **Already there before this task:** `fil-PH`, `hi-IN`, `ta-LK`, `ur-PK` and `vi-VN` each lack 88 keys (`charges.receipt.*` and others), so `translation-check` reports "Structural: 88". Every other language base reports 0.
- **Message keys no longer used** (kept, as live keys always are):
  - `dashboard.orders.eventFinishedAt`;
  - `kds.banner.recentlyClosed`, `kds.banner.mismatchBodyAt`, `kds.banner.today`, `kds.banner.onDate`;
  - `addOrder.futureEventSelected`, `addOrder.change`, `addOrder.today`, `addOrder.tomorrow`.

## 4. Every wording change (English)

| Where | Before | After | Key |
|---|---|---|---|
| Orders tab and kitchen screen, finished banner | "Event finished · Market Square ended at 17:30" | "Event finished" | existing: `dashboard.toast.eventFinished`, `kds.event.finished` |
| Add order, future-event note | "Sat 19 Dec event selected. Orders will appear on the order screen when the event opens." | "Future event selected. Orders will appear on the order screen when the event opens." | **new** `addOrder.futureEventNote` (see below) |
| Add order, change button | "Change" | "Change event" | existing: `kitchenModals.actions.changeEvent` (the Manage event menu's own words) |
| Kitchen screen, "Orders not loaded" | "…rather than the wrong orders for Market Square. Pick the event again, or reload." | "…rather than the wrong orders. Pick the event again, or reload." | existing: `kds.banner.mismatchBody` |
| Kitchen bar, private event | "📍 Oak Barn — Little Hadham · 11:00–14:00" | "🔒 Sarah & Tom's wedding — Private event · 11:00–14:00" | existing: `privateEvents.publicName` |
| Removed text | the phone "📍 venue · times" line; the card's venue and "Today · 13:24–16:24"; the kitchen Start box's "📍 venue" and "Today · …" / "Sun 25 Oct · …" | (none) | |

**About the new key.** It is added to en-GB and all 59 language bases, with back-translations in `docs/i18n/back/<locale>.json`. `pt-AO` also gets its own pre-reform spelling ("seleccionado"); the other regional locales inherit.
- `translation-check` reports Structural 0 from this key, with no flags on it.
- `messages-keys-used` passes 61 of 61.

## 5. Check by hand on your phone

1. **Phone, + Add order, with an event selected.** Nothing under the bar repeats the event. Then Manage event ▾ → Change event opens the picker.
2. **Phone, no event selected.** The "No event selected / Select event" box still shows.
3. **Phone, a long venue name.** The phone bar truncates the venue and the times run off the end. It did this before too (the old phone line truncated the same way), but now the bar is the only place they appear. Tell me if you want the times kept visible.
4. **iPad, a not-started event, + Add order.** Start event and Change event sit side by side, with the blue "not yet open" note under them.
5. **Kitchen screen on a phone, a not-started event.** The Start event button sits right under the bar. If it is a future date, notice that the date is not on the phone screen (§3).
6. **A private event.** The kitchen bar now shows the name with "Private event". The Manage event menu still shows the venue (§3).
7. **The demo.** + Add order on a phone no longer shows the 📍 line under the bar. The rest of the demo is unchanged, since its event is always live.

## Files

**Changed:**
- `components/dashboard/AddOrderPanel.tsx`
- `app/(app)/dashboard/[token]/page.tsx`: the finished banner only.
- `app/(app)/dashboard/[token]/kds/page.tsx`:
  - the Start event button;
  - the finished and mismatch banners;
  - the private title;
  - `id="kds-event-bar"`, so the check can find the bar.
- 61 `messages/*.json` files, `messages/ns/*`, `lib/i18n/catalog/*`, and 60 `docs/i18n/back/*.json` files.

**New:**
- `scripts/event-once-1-screens.cjs`, the check. It fails whenever an event's venue, town, time range, date or private name appears outside the bar. Run it with `node scripts/event-once-1-screens.cjs` while the dev server is running.
- `docs/event-once-1/`: screenshots plus `before-results.json` and `after-results.json`. The first AFTER run scored 808 of 814; its 6 failures were my own wrong expectation for the A5 Orders tab, corrected and re-run: 62 of 62.

Customer screens, the landing page and the demo walkthrough's own code were not touched. ESLint shows no new problems in the edited files (same counts as before), and TypeScript is clean on them.
