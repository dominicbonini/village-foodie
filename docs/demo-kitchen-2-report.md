# demo-kitchen-2 — the real kitchen screen in the demo, the four gaps closed, the founder's follow-up email (7 December 2026)

Written for Dominic. **Built on `batch-2`, committed, not pushed, not deployed.**

| What | Where |
|---|---|
| The migration (run, checked) | `bdb25636` — `supabase/migrations/20261153_demo_kitchen_2.sql` |
| The product change, harnesses, screenshots | `dfc8485e` |
| Fixes the sweep found (Swiss "Grüsse", the sender check, the new wording named) | `03a60fae` |
| Harness re-pins, each named | `98eecf06` |
| Screenshots and email previews, for your approval | `docs/demo-kitchen-2/` |

**The brief:** nothing in it arrived garbled, and no two instructions contradicted each other. Three readings are worth a look:
- **"never in a page address, a link or an email"** — read as the visitor's side of the demo. Admin's own Create Demo modal still shows
  the demo's `/dashboard/<token>` link to a signed-in admin (it reopens the same demo). Say if you want that changed too.
- **"opens and actions by a signed-in admin must not count"** — outreach *build* counts are kept. Building an outreach demo is
  always an admin's act, and it is the demo's creation, not a check of it. Dropping them would make every outreach build
  invisible in the funnel. One line to flip if you want them gone.
- **"every language" for the privacy line** — the 54 language bases an enabled country uses. The 5 unused, already-stale bases
  (vi-VN, hi-IN, ur-PK, fil-PH, ta-LK) are left as every earlier round left them; no switched-on country uses them (checked, Q1).

**Proof, in one place:**
- **Full sweep (252), on the committed tree: 233 passed, 19 failed.** Those are exactly the recorded baseline's 19, by name. Their
  failing checks were compared line by line with a clean worktree of `de650ec7`: the same checks fail.
- **The 45 KDS harnesses** (every registered harness that reads or renders the kitchen screen):
  - the same 7 fail before and after, at the same counts;
  - **language-phase-1b, which renders the real kitchen screen for operator trucks, is 3112 / 392 before and after;**
  - language-phase-1c passes fewer checks (4088 against 4391) because the 14 views demo-kitchen-2 changed on purpose are now named
    and skipped. Its 10 failing checks are the same 10.
- **`scripts/demo-2.cjs`: 116 passed, 0 failed** (69 before; §11–15 new).
- **`scripts/demo-2-screens.cjs`: 30 passed, 0 failed** (rewritten; Chromium and WebKit at 390 and 1512).
- **Other checks:** `tsc` 0; ESLint, no new problems (every changed file has its old count, and every new file has none).

---

## 1 · Part A — the four gaps, closed for demo trucks only

All new rules ask one question: `lib/demo-guard.ts` → **`isDemoVisitor(req, truckId)`** = a `demo-` truck reached by anyone who is
**not a signed-in admin**. An operator truck never matches: the `demo-` prefix is checked first, so it costs operators nothing. An
admin keeps every tool on a demo (outreach menus, previews).

| Gap | Now |
|---|---|
| **(a) Save my menu emailed the token** | `/api/demo/save-email` emails **`/try/<slug>`**, never the token, whether it is called by slug or by token. Links already sent (`/api/demo/return?t=…`) still work: the **same** demo, now redirected to **`/try/<slug>`** instead of `/dashboard/<token>`. |
| **(b) a demo token was owner in Manage** | `/api/manage` **allowlist** for a demo visitor: only the five actions the demo dashboard sends — `menu_review_state`, `get_vans`, `update_van_settings`, `upsert_van_category`, `private_link`. Checked against the dashboard's code; the walkthrough and the demo kitchen send none. **Team invites, settings, menu, events, WhatsApp, business details and the rest → 403 `demo_not_available`**. `GET /api/manage` (all the management data) is refused too. The token-only routes refuse a demo visitor right after the truck lookup: AI menu, schedule and allergen reading, menu commit, WhatsApp preview and sign-up, weekly post, paperwork, native bind-device. `till/archive` already refused every demo caller (unchanged). **None of these is used by the demo flow**, so nothing was kept open. |
| **(c) a token claim overwrote a claim** | `/api/signup`: one claim, by token or slug, always `claimed_by_operator_id IS NULL` — never over an existing claim. |
| **(d) `demo.email` in `/api/dashboard`** | Removed. Nothing read it; the visitor's addresses stay server-side. |

**What a demo token reaches now:** that demo's kitchen, orders and events (the dashboard, the kitchen screen, printing), and the five
dashboard actions above. Accepted by you for demo trucks: it travels in the kitchen screen's **API request URLs** (`/api/dashboard?token=…`).
It is **not** in any page address, link or email. Anyone holding a demo's slug can open its walkthrough and so reach exactly that, and no more.
PostHog runs on `/try` (as the privacy policy says); session recording is off, and in the walkthrough the kitchen screen renders no link that carries the token.

## 2 · Part B — the real kitchen screen

**How it is mounted** — exactly as `/kds/<kds_token>` does it:
- the demo truck's dashboard token is resolved **on the server** from the slug by `lib/demo-kitchen-token.ts`, which checks three
  ways that it is a demo (the slug, the truck's id and the token all `demo-`);
- it is handed to the real `KdsPage` as a prop;
- the address stays `/try/<slug>`.

**Phone (`/try/<slug>?view=kitchen`):**
- the real kitchen screen at phone width, under the HatchGrab logo and the DEMO MODE strip;
- `/try/<slug>` resolves the token **only** on this view.

**Laptop (`/try/<slug>`):**
- the order page in the phone frame on the left;
- on the right, the real kitchen screen framed as its own page (`/try/<slug>/kitchen`), so it lays itself out at the panel's width
  like a tablet, with its toasts inside the frame.

**Only this tab's orders:**
- the kitchen screen's new `demoWalk` prop filters its board to the order keys this tab placed (normally one), in both places the
  board takes orders;
- it refetches the moment another key appears (Order again / Try another order);
- 🔴 the prop is **inert unless the token is a demo's** (`walk = isDemo && demoWalk`).

**In the walkthrough the screen:**
- is the **making screen**: each new order shows **Start cooking** and **Ready**;
- hides what would end the demo or leave it:
  - the "← Dashboard" link (it carries the token);
  - Manage event (finish, cancel, pause, extra wait);
  - the Ready-step and Payment-&-handover switches;
  - Screen and sound settings, Screen on, the sound button;
  - the app lock and the keep-awake prompt;
  - its own demo banner;
  - the old one-time intro popup.
- The List/Grid and Full/Cook display toggles stay on a laptop: they change how the cards look, nothing else.

**The guide:**
- "Step 2 of 3 · This is your kitchen screen", in a bubble beside the card's **own** Start cooking button, then "tap Ready" beside its Ready button;
- it finds them by their translated labels, so it follows the screen in every language;
- it never takes a tap: the visitor presses the real button.

**Step 3 — unchanged:**
- phone: the bottom sheet, "Start free for 3 months, keep my menu" / "Try another order";
- laptop: the band, "Start free, keep my menu" / "Order again".

**The real buttons:**
- the kitchen screen's own Start cooking / Ready (`/api/dashboard/action`);
- they now count `cooking_started` / `ready_pressed` for demo trucks;
- a demo's Ready still emails nobody (`sendEmailUnlessDemo`, unchanged).

**🔴 The real kitchen screen for operator trucks is unchanged:**
- `scripts/_dk2-named.cjs` takes every demo-kitchen-2 edit to a file an operator truck also runs (15 files, 59 edits: the kitchen
  screen, Manage, the dashboard route and page, the action route, the nine token routes, order submit);
- undone, each file comes back **byte for byte** as it was at `de650ec7`;
- **every one** of those edits adds a demo gate, or only removes the demo block's `email`;
- the KDS harnesses: §5.

Screenshots (localhost, fixture data):

| Shot | Files |
|---|---|
| the kitchen screen with the guide | `docs/demo-kitchen-2/{chromium,webkit}-kitchen-{390,1512}.png` |
| while cooking (the guide on Ready) | `docs/demo-kitchen-2/{chromium,webkit}-cooking-{390,1512}.png` |
| step 3 | `docs/demo-kitchen-2/{chromium,webkit}-final-{390,1512}.png` |
| Admin › Demos | `docs/demo-kitchen-2/{chromium,webkit}-admin-demos-{390,1512}.png` |

**How they were taken:**
- The walkthrough's token lookup runs on the server against the database, and a browser fixture cannot answer that for a made-up
  demo.
- So `scripts/demo-2-screens.cjs` serves the **real** `DemoWalkthrough` / `DemoKitchen` / kitchen-screen components, bundled, at the
  dev server's own `/try/demo-shot` address. Admin › Demos has always been shot the same way.
- The customer order page is the dev server's real page.
- Every `/api` call is answered from fixtures; nothing reached a database or the network.
- **No test hook was added to the product.**

## 3 · Part C — the order page's demo button

`demoGetStarted.upload.bannerButton` is each language's own walkthrough words (`demoWalk.bandStart`) plus its arrow, in all 64 message
files: English **"Start free, keep my menu →"**, Dutch "Begin gratis, behoud mijn menukaart →", Arabic "… ←". The save-only variant
(signup off) still says "Save my menu →". Visible in the laptop shots' phone frame.

⚠️ **Noticed, not changed:** the demo link email (`demoLinkEmail.deletion`) still tells the visitor to tap **"Save my menu"** in the
demo to keep it for 14 days. With sign-up on, there is no button with that name any more. That wording needs your call.

## 4 · Part D — the founder's follow-up email

**Who gets it.** A **landing** demo (no outreach) with a `visitor_email`, only if the demo:
- was built at least **1 hour** and at most **24 hours** ago;
- is **not claimed** by a sign-up;
- still has a session and has not expired;
- **has a menu that was actually built** (at least one active dish).

The 24-hour bound also stops the deploy from emailing every older saved demo at once.

**When.**
- Sent by the **existing hourly demo sweep** (`/api/cron/demo-cleanup`, `0 * * * *`; no new cron), after its deletions, in its own
  try/catch (a follow-up problem never fails the cleanup).
- **Never between 21:00 and 08:00 on the demo truck's clock.** A held one goes at the first hourly run at or after **08:30** local,
  which is 09:00 in the UK, since the sweep runs on the hour. Weekends are fine.

**Once.** `demo_sessions.followup_sent_at` is claimed **before** the send, by a conditional update (`… is null`), so two overlapping
runs cannot both send.
- A send Brevo **refuses** is un-marked, and the next hour retries.
- A send whose outcome is **unknown** stays marked, so there is never a second copy.
- Each run's count is logged (`demo_cleanup_log.followups_sent`).

**Sender.**
- **"Dominic from HatchGrab"**, from the existing verified address (hello@hatchgrab.com), reply-to hello@hatchgrab.com.
- Plain: no logo, banner, button or link. HTML and text parts.

**Language.**
- The demo truck's language. The English is your approved wording, word for word.
- Translated into all 59 language bases (short, natural, each language's existing form of address in the demo emails).
- Previews: `docs/demo-kitchen-2/followup-email-en.html` and `followup-email-nl.html`.

**Test sends.** Two real sends went to **hello@hatchgrab.com only**, subjects prefixed `[TEST en-GB]` / `[TEST nl-NL]`; Brevo accepted
both. No visitor was emailed.

**Counted.** The funnel step `followup_sent` (Admin › Demos: a "Follow-up sent" tile and a Follow-up column).

**Privacy policy.** The demo section gains, after its first paragraph: *"After your demo, our founder may send you one email to ask if
you have any questions."*
- In English and the 54 used language bases (their source stamps moved).
- The dates move with it, by the legal-date rule: **Last updated 7 December 2026**, `PRIVACY_UPDATED`, and `TERMS_VERSION`
  `2026-12-07` (write-only; nobody re-accepts anything).
- The drift check in `scripts/demo-2.cjs` §10 ties the line to the code: one email, landing demos with an email only.

## 5 · Part E — Admin › Demos and duplicates

**Admin › Demos.**
- **Created (UK)** and **Country** are now the first two columns, both on screen without scrolling at 390 and 1512:
  - Created is the date and time on Europe/London whatever the viewer's clock, e.g. "6 Dec 2026, 19:15" (Safari writes "6 Dec 2026 at 19:15");
  - Country is the name with its code, e.g. "Belgium BE".
- The phone cards lead with both.
- Expires and Follow-up show the short form (no year).
- The table's padding was tightened so every column fits at 1512.

**Every way back into a demo — none duplicates:**

| Path | What it does |
|---|---|
| the emailed `/try/<slug>` link | opens the same truck; an ended service is restarted on it (T1) |
| `/demo/<ref>` | redirects to `/try/<slug>`; reads only |
| `/api/demo/return?t=…` (old Save-my-menu links) | re-provisions the **same** truck (`existingTruckId`), now redirects to `/try/<slug>` |
| T1 / T2 | `restartDemoService` on the same truck; T2's first-open claim is an update |
| "Start a new service" | `/api/demo/restart` → the same restart |
| Admin (Create Demo on a prospect with a demo) | rebuilds the **same** truck (`existingTruckId`) |

Every `demo_sessions` write is an upsert on `truck_id`. A visitor building again **from the landing page** gets a new demo, by design
(that is a new build, not a reopen).

**Admin's own steps not counted.**
- Every open and action passes `byAdmin`: the walkthrough's open and Start free, landing builds, orders, sign-up, and the kitchen
  screen's buttons.
- A signed-in admin's step is not recorded. Outreach build counts are kept (see the top).

## 6 · Tests and re-pins

**`scripts/demo-2.cjs` — new sections** (on fixtures, in memory, nothing reaches the network):
- **§11 (a):** save-email by slug and by token emails `/try/<slug>` and nothing carries the token; an old return link redirects to
  `/try/<slug>` on the same demo.
- **§12 (b)(d):**
  - `isDemoVisitor` — a demo visitor yes; an admin no; an operator truck never;
  - the **real** `/api/manage` route with a demo token:
    - `invite_team_member` → 403, with no login, no row and no email;
    - eight other actions → 403;
    - `get_vans` / `menu_review_state` still work;
    - GET → 403;
    - an admin keeps them;
  - **an operator truck's token is refused exactly as before** (401);
  - the nine token routes carry the guard;
  - `/api/dashboard`'s demo block has no `email`;
  - 🔴 the undo proof: every edit to a shared file, undone, gives `de650ec7` back byte for byte, and each adds a demo gate.
- **§13 (c) and Part B/C:**
  - the claim is unclaimed-only;
  - the kitchen screen's prop is inert for operators;
  - it filters to this tab's orders and is the making screen;
  - every hidden control;
  - the server-side token lookup (demo only);
  - no `/dashboard/` address or link;
  - the guide;
  - step 3 unchanged;
  - the walkthrough sends the kitchen screen's namespaces;
  - the two counts;
  - the button in all 64 message files.
- **§14 (D):**
  - who gets it: the GB and NL demos;
  - who never does: young, old, claimed, outreach, no email, already sent, no menu;
  - Auckland at 01:00 is held and not marked;
  - marked and counted;
  - the next hour sends nothing twice;
  - the 08:30 / 21:00 edges, winter and summer;
  - refused → retried, unknown → kept;
  - no sender → nothing;
  - the English word for word;
  - every base translated;
  - plain;
  - the sender and reply-to;
  - the existing cron;
  - the migration additive.
- **§15 (E):**
  - admin steps not recorded, and every caller passes `byAdmin`;
  - Admin › Demos' columns;
  - no reopen path inserts a session or a truck.
- **Re-pinned for the intended changes:**
  - §6, eleven steps;
  - §7, the token claim;
  - §4, the walkthrough's token is a server-resolved prop;
  - §10, the privacy line's drift check.

**Re-pins in other harnesses, each named in place with its reason:**
- `_named-demo-kitchen-2.cjs` (+ `fixtures/demo-kitchen-2-legal-edits.json`): the legal edits, chained FIRST by
  `_named-privacy-processors-1.cjs` — newest change first, the chain's rule. `privacy-processors-1.cjs` reads its own date with this
  round taken back.
- `_dk2-named.cjs` (+ `fixtures/demo-kitchen-2-pairs.json`, `-all.json`):
  - taken back first by `_moved-paths.cjs changedSince` (cwv-2's demo-funnel check) and `_lp-till-pack-2.cjs` (the action route; cwv-2, loyalty-1);
  - and by `event-types.cjs` (the dashboard page's one line).
- **Message and view naming:**
  - `till-pack-5-6.cjs` H7 sets the two message changes aside;
  - `france-notes-1.cjs` sets aside demo-kitchen-2's commits, as it does footer-1's;
  - `_demo2-named.cjs` names the Save-my-menu email and the return link as changed on purpose (language-phase-1c);
  - `_lp1e-words.cjs` and `_messages-parity-1e.cjs` / `fixtures/language-phase-1e-gb-named.json` name the new and reworded words.
- **Product fixes the sweep found:**
  - Swiss German writes "Herzliche Grüsse" (a one-key de-CH override);
  - the email's reply-to is written as the `HATCHGRAB_HELLO` constant so the sender check reads it;
  - Japanese writes "one email" as 一通, not "1通" (the legal checker compares numbers).

`scripts/fixtures/language-phase-2-us-changed.txt`, rewritten by that harness on every run, was restored after the sweep (it records the
baseline's failures). The dev server (one, on :3000) was started for the screenshots and stopped. Because the messages changed, clear
`.next/dev` before your next `npm run dev`.

## 7 · Every SQL statement run

Read-only (Supabase MCP):

```sql
-- Q1 · which languages are live: locales of the switched-on countries (every base but vi-VN, hi-IN, ur-PK, fil-PH, ta-LK)
select locale, count(*) as enabled_countries, string_agg(country_code, ',' order by country_code) as countries
from public.country_settings
where enabled
group by locale
order by locale;
```
```sql
-- Q2 · the demo_events CHECK constraint names, before the migration
select conname, pg_get_constraintdef(oid) as def
from pg_constraint
where conrelid = 'public.demo_events'::regclass and contype = 'c';
```
```sql
-- Q3 · after the migration: the two new columns and the widened CHECK → all three present
select 'demo_sessions.followup_sent_at' as what, data_type as detail from information_schema.columns
 where table_schema='public' and table_name='demo_sessions' and column_name='followup_sent_at'
union all
select 'demo_cleanup_log.followups_sent', data_type || ' default ' || coalesce(column_default,'') from information_schema.columns
 where table_schema='public' and table_name='demo_cleanup_log' and column_name='followups_sent'
union all
select 'demo_events_event_check', pg_get_constraintdef(oid) from pg_constraint
 where conrelid='public.demo_events'::regclass and conname='demo_events_event_check';
```

**The migration**, committed first (`bdb25636`), then run with `scripts/db-migrate.cjs` (one transaction, no error). As it always
does, the script also refreshed the live site's marketing caches afterwards.

```sql
-- supabase/migrations/20261153_demo_kitchen_2.sql
begin;

alter table public.demo_sessions
  add column if not exists followup_sent_at timestamptz;

alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent'));

alter table public.demo_cleanup_log
  add column if not exists followups_sent integer not null default 0;

commit;
```

## Open points for Dominic

1. **Approve the screenshots and the two email previews** in `docs/demo-kitchen-2/`.
2. **The demo link email's "Save my menu" sentence** (§3) — reword now that the button says "Start free"?
3. **Admin's Create Demo modal** still shows the `/dashboard/<token>` link to admins (top) — keep, or switch it to `/try/<slug>`?
4. **Outreach build counts** (top): keep them in the funnel, or drop them with the other admin steps?
5. **Deploy:** the migration is already run. The code (`dfc8485e`, `03a60fae`, `98eecf06` on `batch-2`) goes out in your next deploy.
   Until then nothing sends: the live sweep runs the old code. After deploying:
   - build a demo yourself, signed out, on a phone and a laptop;
   - check Admin › Demos;
   - after an hour (inside 08:30–21:00 UK), check that the follow-up arrives at the address you gave.
