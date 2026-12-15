# demo-kitchen-3 — the demo lands on the real dashboard, the slim strip, Admin fixes, the link email (7 December 2026)

Written for Dominic. **Built on `batch-2` and committed (`954b92a2`, `9fb60475`, `447b2b84`); not pushed, not deployed.** No database change, no emails sent.

**The brief:**
- Nothing arrived garbled, and no two instructions contradict each other.
- **One premise does not hold, so there is one decision for you (§1):** the real dashboard has no Confirm step and no Ready
  button for a demo as demos are set up today.

**Tests in one line:**
- demo-2 128/0 and demo-2-screens 48/0.
- Full sweep: the 19 baseline failures and no new failing check.
- The 7 new failures the sweep found are all fixed and re-run (§8).

---

## 1 · Part A — the demo lands on the real operator dashboard

**🔴 The decision: what the dashboard shows a demo order.** Demo trucks are created **auto-accept** (`autoAccept: true`), and
their vans have the **Ready step off** (`order_ready_enabled = false`, event override false — A1, A2). So on the real dashboard:
- a visitor's order arrives already confirmed (no Confirm);
- its only button is the completion button ("Mark paid & collected"), with no Ready.

That contradicts "through to Ready" and "after Ready the order stays as Ready". So, as demo-kitchen-2 forced the kitchen screen's
cook mode:
- **in the walkthrough only, the dashboard shows its Ready step.** The order then arrives showing **🍕 Ready**;
- the guide points at it, and after Ready the order stays on the board as Ready while step 3 shows;
- that is the real dashboard's own sequence for a truck with auto-accept on and the Ready step on.

**The Confirm → Ready sequence your "e.g." describes needs demo orders to arrive unconfirmed.** That means changing how every demo
is provisioned (new demos created with auto-accept off), so it is your call:
- the guide already handles it: Confirm, then Ready;
- the screenshots show it as the "confirm" set: `board-guide-confirm`, `board-midway-confirm` (mid-way, after Confirm) and
  `board-ready-confirm`;
- **switching it on is one line in demo provisioning, for new demos.**

**How the dashboard is mounted** — as demo-kitchen-2 mounted the kitchen screen:
- `/try/<slug>` resolves the demo's dashboard token **on the server** (`lib/demo-kitchen-token`, demo trucks only);
- it hands it to the real `DashboardPage` as a prop;
- the address stays `/try/<slug>`, and the token is never in a page address, link or email;
- **phone** (`?view=kitchen`, the name kept so every link the order page builds still works): the dashboard full screen;
- **laptop:** the order page in the phone frame, with the dashboard framed on the right (`/try/<slug>/dashboard`, replacing `/kitchen`).

**What the walkthrough mode does** (only when the token is a demo's — `walk = isDemo && demoWalk`):
- **only this tab's orders**, in both places the board takes orders, and it refetches when another is placed;
- **Add order works:** the new order's key joins the tab's keys through `AddOrderPanel`'s new optional `onOrderKey`, which only the
  walkthrough passes;
- the Ready step is shown;
- no automatic demo restart, which would wipe the visitor's order;
- the tab and event are never written into the address.

**What the walkthrough mode hides** (it would end the demo or leave the dashboard):
- the app lock;
- the dashboard's own demo banner (replaced by a small **"Demo"** marker in its HatchGrab header);
- the keep-awake prompt;
- the "Edit categories" Manage link (it carries the token);
- the event controls (finish, cancel, pause);
- the user menu (its kitchen-screen link carries the token);
- the Kitchen screen button;
- **Settings**;
- the sound and screen toggles.

**Tabs kept:**
- **Orders.**
- **Add order:** `/api/dashboard/action` `manual`, and stock `decrement_stock`.
- **Menu & Stock:** `/api/dashboard/action` `set_stock` / `set_category_stock` / `set_modifier_option_stock`.

**None of these reaches emails, logins, the sign-up claim or another truck.** Customer emails are suppressed for demo trucks, and
every write is keyed to the demo truck, so **demo-kitchen-2's allowlist was not widened**. Settings is hidden.

**The guide** (`components/demo/DemoBoard.tsx`):
- "Step 2 of 3 · Your order just arrived" sits beside the visitor's own card's next button (Confirm when needed, then Ready);
- it finds the button by the card's id (`demo-order-<key>`) and the button's own translated label;
- it never takes a tap.

**The kitchen-screen mount is removed.** `kds/page.tsx` is back to `de650ec7` byte for byte, and `DemoKitchen.tsx` and
`/try/<slug>/kitchen` are deleted. demo-kitchen-2's four gaps stay closed.

**Real dashboards are unchanged:**
- the undo proof covers 16 shared files (the dashboard, the order page, Add order, Manage, the dashboard and action routes, the nine
  token routes, order submit) — undone, each comes back byte for byte as at `de650ec7`, and every edit adds a demo gate;
- plus the dashboard harnesses (§6).

**Noticed, not changed** (wording for you):
- the laptop panel's label still reads **"Your kitchen screen"**, and the step bar **"It arrives in your kitchen"**;
- the link email's intro still says "watch the order arrive on your kitchen screen".

## 2 · Part B — the slim demo strip on phones

**Below 1024 px** (phones, and the laptop's phone frame): the order page's banner is **one line, 28 px**:
- **"Demo · nothing is charged"**, which truncates if it must;
- **"Start free →"**, which never truncates and opens sign-up as before (with sign-up off it falls back to the existing save
  label).

**Other changes:**
- The step bar reads **"Step 1 of 3 · Order like a customer"**.
- From 1024 px the full banner and wording are unchanged. Only CSS chooses between them, so the first paint is right.
- The dashboard has no demo banner, only the **"Demo"** marker.

**Translations:**
- Every one of the 59 language bases is translated, short and natural, in each language's existing form of address.
- Arabic, Hebrew and Urdu use ←.
- The Spanish and Portuguese regional variants that override these strings are covered (es-MX, es-CL, es-PE, es-AR/PY/UY in voseo,
  pt-AO).
- **Proven one line at 320 px in all 60 language bases, in WebKit and Chromium:** strip ≤ 30 px, button never cut.

## 3 · Part C — Admin › Demos showed 0 everywhere

**Diagnosis** (read-only, against the real database):

| Suspect | Finding |
|---|---|
| The data | 63 rows, all landing, 9 Nov – 7 Dec (C1) |
| Date range / Source filter / query | the route itself, run on the real database with only the admin check stubbed, returns the right counts for the default range and for `source=all` and `landing` — 9 built, 9 menus viewed, 4 ordered, 4 cooking, 4 Ready, 3 started sign-up, 1 signed up — matching SQL (C2) |
| Permissions | the service role reads `demo_events` fine (it also writes them) |
| The /admin speed change (V16.30) | not involved: it changed `/api/admin`'s main payload, discovery and demo_cleanup; the Demos tab calls its own route, unchanged since demo-2 |
| **The cause** | **`DemosTab` used a bare `fetch` with no sign-in header.** Every other admin tab sends `nativeAuthHeader()`. In the **iPad / phone app** there is no cookie, so `/api/admin/demos` answered **404** (not an admin), and the tiles, which drew `data?.funnel?.[key] ?? 0` while there was no answer, showed **0** everywhere. |

**main (live) and batch-2 had the same code here**, so the same fault.

**Not proved:** I can't sign in to the live site to confirm you used the app. On the web the cookie signs in. If you saw zeros
in a browser, tell me and I'll look again. A web refusal would also show an error line above the tiles.

**Fixed on batch-2:**
- the tab sends the app's sign-in on both of its calls;
- the tiles show **"—"**, never 0, until real counts arrive.

**Proved on localhost:** the real `DemosTab`, fed the real route's answer (read-only export, visitor emails masked), shows exactly
the SQL counts. Screenshots: `docs/demo-kitchen-3/*-admin-demos-*.png`.

## 4 · Part D — Admin › Trucks

**Change:**
- A **Created (UK) / Country** column right after Name, for **every** row (operator and discovery rows): "6 Dec 2026, 19:15" over
  "Belgium BE".
- It uses the same format as Admin › Demos (both now come from `lib/admin-format.ts`). Safari writes "6 Dec 2026 at 19:15".
- `created_at` was added to the trucks read, and `created_at, country` to the discovery read.

**Layout:**
- To keep the whole table on a 1024 px laptop (content box 992 px), the width came from the narrowest columns: the tickboxes
  4 → 3.5 rem, Dashboard and Manage 5 → 4.5, Plan 5.5 → 5, Name 11 → 10.
- The sum is 61.5 rem. `table-fixed` spreads it over a wider screen, so laptop and monitor look the same, with no empty band.

**Proved** with the **real list** (14 trucks) at 1512 and 1920, in both engines: every row's Created and Country visible, and the
whole table in its box.

## 5 · Part E — the demo link email

`demoLinkEmail.deletion` and `deletionSoon` now end: **"To keep your menu, tap “Start free, keep my menu” in the demo before it’s
deleted."**
- **The words are yours.** The quotes and apostrophes are the email's own typographic ones, as in its first sentence.
- The deletion date (or "after 24 hours") is kept, and the 14-day promise is gone.
- **Every language** quotes its own `demoWalk.bandStart` in its own quotation marks.
- The email has **no separate sign-up-off variant**. The save-only words live in the sign-up button
  (`demoGetStarted.saveOnly`), unchanged.
- Previews (rendered by the real code, nothing sent): `docs/demo-kitchen-3/link-email-en.html` and `link-email-nl.html`, each with
  and without a date.

## 6 · Part F — admin's demo links

**Changed:**
- **Create Demo** offers **"The demo (what they will see)"** — `/try/<slug>` — to copy and open. It replaces "Dashboard (open to
  set auto-accept, capacity…)".
- The admin demo panel's "Test it" links are now **Demo** (`/try/<slug>`) and the order page. The Dashboard and Kitchen screen
  links are gone.
- `/api/admin/provision-demo` no longer returns `dashboard`, `kds` or `truck.dashboard_token`.
- A **demo row** in Admin › Trucks opens `/try/<slug>` from its Dashboard button.

**⚠️ One left, for you:** Admin › Trucks' **Manage** button on a demo row still opens `/manage/<token>`. It is the only way to
edit a demo's menu or settings by hand, and it sits behind your admin sign-in. It is not a link offered to send, but the URL does
carry the token. Keep it, or remove it for demos?

## 7 · Part G

Outreach build counts stay in the funnel, as now; the Source filter separates them. No change.

## 8 · Tests

**Harnesses written or updated for this work:**
- **`scripts/demo-2.cjs` — 128 passed, 0 failed.**
  - §13 is rewritten for the dashboard.
  - §16 is new, for Parts B–F.
  - §12's allowlist check reads `DemoBoard`.
  - §15 is re-pinned for `lib/admin-format`.
- **`scripts/demo-2-screens.cjs` — 48 passed, 0 failed** (WebKit and Chromium).
  - It includes the 320 px one-line check in 60 language bases × 2 engines.
  - On the final code it gave 46/0 with `HG_SKIP_320`. The strip did not change after the full run.
  - Its 30 screenshots are in `docs/demo-kitchen-3/`.
- **The undo proof** (`scripts/_dk2-named.cjs`, `scripts/fixtures/demo-kitchen-2-pairs.json` and `-all.json`, regenerated):
  - covers the 16 shared files;
  - undone, each comes back byte for byte;
  - every edit adds a demo gate (`isDemo`, `walk`, `inWalk`, `onOrderKey`, the route token).

**Full sweep** (`scripts/run-harnesses.cjs`, all 252, on `954b92a2`):
- 226 passed and 26 failed: the **19 baseline** plus **7 new**.
- **The 7 new, each fixed in `9fb60475` / `447b2b84` and re-run on its own:**

| Harness | Cause | After the fix |
|---|---|---|
| money-sweep-parity | it patches the dashboard's `const{token}=use(params)` line, which I had changed | GB identical ✅ |
| money-sweep-parity-usd | same | ✅ |
| time-dates-parity | same | ✅ |
| midnight-events | same | 372 / 0 |
| admin-speed-1 | Admin › Trucks reads two more discovery fields (`created_at`, `country`) | re-pinned, 27 / 0 |
| france-notes-1 | counts commits since its own. It now sets aside demo-kitchen-3's commits and **footer-mobile-1's** (`c90edf5a`, `4a4f8276`, from another session on `batch-2`, the phone footer) | 44 / 0 |
| add-order-refresh | timing under sweep load only | ✅ on its own, unchanged code |

- **The fix for the first four** keeps the dashboard's own line `const{token}=use(params)`. The walkthrough hands it a memoised
  resolved promise, so the page's signature changes only by the optional `demoWalk`.
- **Affected-harness run on `9fb60475`** (the 87 that touch these files):
  - 69 passed and 18 failed: 17 of the baseline plus france-notes-1;
  - france-notes-1 was then fixed in `447b2b84` (44 / 0).
- **The 19 baseline harnesses**, compared check by check against the clean tree:
  - no new failing check anywhere;
  - language-phase-2: 418 → 404 failing checks, fewer and none new;
  - language-phase-1c: 10 failed / 4,088 passed, the same 10.
- The 19: screenshot-truck-details, country-settings-parity, france-1, language-phase-1b, -1c, -2, -1d, -1d2, -1e, loyalty-1,
  site-chrome-1, cwv-2, costs-accounts-1, legal-languages-1, faq-1, contact-1, tidy-1, billing-1, till-pack-2.

**Also:**
- `tsc` reports 0 errors.
- ESLint counts are unchanged (the dashboard 79 / 30 as before).
- `language-phase-2` rewrites `scripts/fixtures/language-phase-2-us-changed.txt` when it runs. I restored it, as in earlier rounds.

**Things you should know about:**
- **Another session was working on `batch-2` today** (footer-mobile-1, two commits, CSS only). I did not touch its work. I only taught
  france-notes-1 to set its commits aside.
- **The dev server on port 3001 (PID 49058) was not mine.** I cleared `.next/dev` while it was running. It kept serving and later
  stopped. I then ran my own on 3000 for the screenshots and stopped it afterwards. If you were using 3001, restart it.
- The full sweep ran very slowly, probably because the machine slept. The numbers above are from the finished run.

## 9 · Every SQL statement run (all read-only)

```sql
-- C1 · demo_events as a whole: rows, sources, first and last → 63, all landing, 9 Nov – 7 Dec
select count(*) as rows_all,
       count(*) filter (where at >= now() - interval '30 days') as rows_30d,
       count(*) filter (where source = 'landing') as landing,
       count(*) filter (where source = 'outreach') as outreach,
       count(*) filter (where source is null) as no_source,
       min(at) as first_at, max(at) as last_at
from public.demo_events;
```
```sql
-- A1 · demo trucks' auto-accept setting → both true
select t.auto_accept, count(*) as demo_trucks
from public.trucks t
where t.id like 'demo-%'
group by t.auto_accept;
```
```sql
-- A2 · demo vans' Ready step and their events' override → all false
select v.truck_id, v.order_ready_enabled, v.show_cooking_step,
       (select string_agg(coalesce(e.order_ready_override::text,'null') || '/' || e.status, ',') from public.truck_events e where e.truck_id = v.truck_id) as events_override_status
from public.truck_vans v
where v.truck_id like 'demo-%';
```
```sql
-- C2 · what each Admin › Demos tile should show for the default 30 days → build_started 9, build_ok 9, menu_viewed 9, order_placed 4,
--      cooking_started 4, ready_pressed 4, signup_started 3, signup_done 1 (build_failed, sample_used, followup_sent 0)
select event,
       count(distinct demo_id) filter (where demo_id is not null) + count(*) filter (where demo_id is null) as tile_value,
       count(*) as rows
from public.demo_events
where at >= (current_date - 30)::timestamptz and at < (current_date + 1)::timestamptz
group by event
order by event;
```

**Read-only probes (no SQL text of mine; the app's own reads):**
- `app/api/admin/demos/route.ts` GET, bundled with only `verifyAdmin` stubbed, against the real database;
- `lib/admin-payload` `adminPayload` / `adminDiscovery`, for the Trucks screenshot.

Exports went to the session scratchpad, outside the repo, with visitor emails masked.

## Open points for Dominic

1. **The demo order's sequence (§1):**
   - today: Ready only (auto-accept, with the Ready step shown in the walkthrough);
   - or Confirm → Ready (new demos created with auto-accept off).
   Which?
2. **Admin › Trucks' Manage button on demo rows (§6):** keep, or remove?
3. **Wording that still says "kitchen":**
   - the laptop panel label "Your kitchen screen" and the step "It arrives in your kitchen";
   - the link email's "watch the order arrive on your kitchen screen".
   Change to the dashboard?
4. **Approve the screenshots and the two email previews** in `docs/demo-kitchen-3/`.
5. **Deploy:** demo-kitchen-2 and -3 go out together (`batch-2`). Nothing here needs a migration.
