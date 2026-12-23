# demo-email-fixes — build report

23 December 2026 · branch `batch-2` (committed, not pushed, not deployed) · reference manual **V17.11** · no migration

## 1. Summary

- **125, carry:** a demo's prices come across at signup only when the demo truck's currency equals the new truck's currency. Otherwise every price and option up-charge comes across as 0. Never converted.
- **126 + 127, email saves:** every path that saves a demo email now keeps the demo 14 days, records the visitor email (so the founder's one-hour email starts) and counts an event. The paths are the pop-up, DemoGetStarted's "Just email me a link" / Save my menu, and the end-of-demo "Email me the link". The day-11 reminder therefore always lands about 3 days before a 14-day expiry. No email's wording changed.
- **129, ready screen:** the pop-up's "Your demo is ready" screen has no ×, and Escape or a click outside do nothing there (as while building). "Open my demo →" is the way on.
- **130, reader's prompt:** it lists "FCFA" / "F CFA" / "CFA" as XOF or XAF only, never as a possible CFP franc.
- **Your mid-run request:** I deleted every demo I created: the **16 test demo trucks** my localhost runs built (demo-currency, demo-email and this workstream), with their stored menu files and their 23 funnel-count rows. Visitors' demos were untouched.
- **Checks:** all pass. Of 20 related harnesses, **none fails where it passes at HEAD**. Nothing was emailed.

## 2. Flags

- **Garbled spans:** none. **Contradictions:** none, so I did not stop.
- **Item 2 covers a third path.** "Every path that saves a demo email" also includes the end-of-demo "Email me the link" (`/api/demo/walkthrough`). It is the path behind item 127's 7-day reminders, so it now keeps 14 days too. Without it, the reminder would not "always" land 3 days before a 14-day expiry. It still sends only its own link email, which now states the 14-day date.
- **"The right demo event" for DemoGetStarted.** I used the existing `email_given`, the same "email me a link" ask as the end of the demo. That avoided a new event value and a migration. Admin › Demos shows these under "Emails given". A separate event is possible if you want them counted apart.
- **Item 129 includes Escape and outside clicks.** On the building screen there is no ×, and Escape and outside clicks are ignored too. For "as on the building screen" I made the ready screen behave the same way; otherwise Escape would still lose the demo.
- **Dev server.** None was running, so I started one in a clone of this tree, used it with one browser at a time, and stopped it afterwards.
- **The visitor demos are now on 14 days on purpose.** A visitor who only asked for the link at the end of the demo is now kept 14 days, not 7. The sign-up modal's own copy already says "We’ll keep it for 14 days"; the end-of-demo box says nothing about retention, and the link email states the date.

## 3. What changed

**Item 125, carry** (`lib/demo-menu-carry.ts`). It is used by the server-side carry at `create_truck` and by `/api/setup` GET (`?import=demo`).
- `carryPricesOf(extraction, demoCurrency, truckCurrency)`, plus a new `demoTruckCurrency(supabase, demoTruckId)` that reads the demo truck's `trucks.currency` (NOT NULL in the database, default GBP).

| Case | Rule | Prices carried |
|---|---|---|
| demo truck's currency = new truck's | `demo_prices` | the demo's prices (as printed) |
| same currency, but the demo left them unpriced | `demo_unpriced` | 0 (what the demo showed) |
| different currency, or unknown | `other_currency` | every price and up-charge 0, committed hidden for the operator to price |

- The carry note ends `; prices: <rule>`. The menu's detected currency no longer decides; open item 121's rule is replaced.

**Items 126 + 127, email saves:**
- `app/api/demo/save-email/route.ts`: **every** save calls `saveDemoEmail` (14 days, as before), then `recordDemoVisitorEmail` and an event:
  - `email_building` / `email_ready_screen` from the pop-up;
  - `email_given` with no source, i.e. DemoGetStarted.
  - It still sends its one existing email.
- `app/api/demo/walkthrough/route.ts`, action `email`: it now calls `saveDemoEmail` first (14 days, extend only), then `recordDemoVisitorEmail`, `email_given` and its one existing link email, which states the new date.

**Item 129:** `components/public/landing/UploadPopup.tsx`: the × renders only outside `working` and `ready`, and `close()` returns early on `ready`. No other pop-up change.

**Item 130:** `lib/menu-extract.ts`. The prompt sentence now reads:
> A bare franc — "F", "Fr", "francs" — can be the CFP, West African or Central African franc: set "code" null and put the symbol in "printed". "FCFA", "F CFA" and "CFA" are the West or Central African franc only (XOF or XAF), never the CFP franc: set "code" null and put the symbol in "printed".

- `scripts/_named-demo-currency.cjs` takes this one edit back exactly (it must be found exactly once) before demo-currency's two edits. us-readiness's prompt pins therefore still compare the older text.
- Proof: the new file with the CFA edit undone equals HEAD's byte for byte, and the full undo equals what the layer gave at HEAD.

## 4. Checks (one at a time; demo trucks only)

**Server and data:** my one test dev server, on `http://hatchgrab.127.0.0.1.nip.io:3121` in an APFS clone of this tree, with `BREVO_API_KEY` blank, so nothing could be emailed. One headless browser per check, closed after each. Database reads are below.

### 4.1 Carry (real demo data; no account created)
`scripts/_demo-email-live.cjs carry`:

```sql
select t.id, t.country, t.currency, s.extraction from public.demo_sessions s join public.trucks t on t.id = s.truck_id where s.truck_id = any($1);
-- $1 = {demo-n9dke6defmwsmwxv2mjxzemrzd, demo-3xqrgc48ctkfhtee5djjsh643p, demo-qnhr0eamz6k15x69nrcpgprvzb}
```

| Demo | Demo truck | Into | Rule | Carried |
|---|---|---|---|---|
| n9dk… (**moved** to NC) | NC/XPF | **EUR** | other_currency | **0–0**, 21/21 hidden ✅ |
| n9dk… | NC/XPF | GBP | other_currency | 0–0 ✅ |
| n9dk… | NC/XPF | **XPF (NC signup)** | demo_prices | **2200–3400, as printed** ✅ |
| 3xqr… (NC demo built from /nc) | NC/XPF | **XPF** | demo_prices | **250–1300, as printed** ✅ |
| 3xqr… | NC/XPF | EUR / GBP | other_currency | 0–0 ✅ |
| qnhr… (unpriced GB demo) | GB/GBP | GBP | demo_unpriced | 0–0 ✅ |
| qnhr… | GB/GBP | EUR / XPF | other_currency | 0–0 ✅ |

None of these demos had option up-charges. Up-charges going to 0 is covered by the offline harness.

### 4.2 "Just email me a link"
`scripts/_demo-email-live.cjs justemail` opened the demo's order page and pressed "Start free →". It typed `demo-email-test-justemail@example.com`, then pressed **"Just email me a link to come back to this demo"**.
- **Request:** save-email `{ slug }`, with no source.
- **Answer:** `ok: true, emailSent: false` (Brevo blank: nothing sent); deletion date 6 January 2027.

```sql
select t.id, s.email is not null as saved_email, s.visitor_email = $2 as visitor_email_set, s.email_given_at is not null as founder_email_queued,
    s.followup_sent_at is not null as followup_sent, round(extract(epoch from (s.expires_at - now())) / 86400.0, 1) as days_left,
    (select array_agg(e.event order by e.at) from public.demo_events e where e.demo_id = t.id) as events
  from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = $1 and t.id like 'demo-%';
```

→ **14.0 days left**, `email` saved, visitor email set, **founder email queued** (`email_given_at` set, not yet sent), events `build_ok`, `signup_started` (opening the modal), **`email_given`** ✅.

Until the demo was deleted, it was quietened so the live hourly sweep couldn't mail the test address:

```sql
update public.demo_sessions set followup_sent_at = coalesce(followup_sent_at, now()), expiry_reminder_sent_at = coalesce(expiry_reminder_sent_at, now())
 where truck_id = any($1) and truck_id like 'demo-%' and discovery_truck_id is null and visitor_email like 'demo-email-test-%@example.com';
-- $1 = {demo-y73dnv9b44c5g1fd7g2ccbfz2r} → 1 row
```

The end-of-demo "Email me the link" path was checked on the in-memory database (demo-2 §19 (D)): kept 14 days, one session row, one email.

### 4.3 Ready screen has no ×
Run B (plain-number UK menu, no email): the ready screen showed "Your demo is ready", "7 items added" and "Open my demo →" (enabled). **No × button.** After pressing Escape and clicking outside, the ready screen was still there ✅. The read-back query was the demo-email report's §9.1 select (by slug).

### 4.4 Harnesses
- **New/updated:** `scripts/demo-email.cjs` **60/60**. It adds the new carry rule (including up-charges, and the "no currency known → 0" case) and save-email called for real on an in-memory database: the no-source save gives 14 days, the visitor email, `email_given` and one email; the pop-up saves give `email_building` / `email_ready_screen`. It also checks the walkthrough's 14-day save, the ready screen with no × / Escape, and the prompt plus its named layer.
- **Compared:** 20 listed harnesses touching the carry, `/api/setup`, save-email, the walkthrough route, the pop-up or the reader's prompt were run sequentially in this tree and in a clean clone of HEAD (76db4b93).

| Harness | HEAD | Now | Note |
|---|---|---|---|
| demo-email | 55/0 | 60/0 | updated |
| demo-claim-2 | 65/0 | **65/0** | went to 59/6 first: its fake demo trucks had no `currency`, which real trucks always have (NOT NULL, default GBP), and its `provisionTruck` stub left out the currency the real one writes. Both seeds fixed; the rule unchanged |
| demo-currency | 53/0 | **53/0** | went to 52/1 first: its prompt check pinned the old CFA sentence; re-pinned with a dated note |
| demo-2 | 186 passed / 4 failed | 186 passed / 4 failed | the same 4 known failures; "(D) …the expiry is NOT moved" re-pinned to "kept 14 days, one row, one email" |
| demo-rebuild-replace, email-sender-1, allergen-kitchen-1, emails-i18n-1 | pass | pass | |
| us-readiness, plan-features-config, anz-1, money-sweep-parity, phone-parity, signup-country, us-polish-batch, canada-1, canada-2, paperwork-1, france-vat-1, france-records-1 | fail | fail | **identical failing lines** (they already fail at HEAD; us-readiness's prompt pins still hold through the named layer) |

- **Type check:** `tsc --noEmit` clean.
- **ESLint:** the changed files have the same counts as HEAD (menu-extract 6 = 6; the rest 0).

## 5. Your request: delete the demos I created

**Which ones:** exactly the 16 demo trucks my localhost runs built.
- demo-currency (10): `demo-xn5h17x983dgh080d88qrya2yf`, `demo-fy42b678nnvbqcvm09qyqr87zr`, `demo-qnhr0eamz6k15x69nrcpgprvzb`, `demo-gpdm210da2jfkre6nn6avd6c0k`, `demo-5aa8q9g8twwtdtfwgrha5r3d7t`, `demo-n9dke6defmwsmwxv2mjxzemrzd`, `demo-8zkehyzmec2ksw5dg6qk0wecqf`, `demo-9wqbfcs69g8wpa3jt6fdmthj5y`, `demo-92paxjfvsww7xzatfw8hk7q99n`, `demo-ww9gwbwz74hcqt98afc7vggs3v`
- demo-email (5): `demo-yj1z45cb873yrtq5jxtnpqnsgs`, `demo-fgeq6h1abksw5k11x55fyxvntv`, `demo-nvgsbbq2xwghvg6mj65fah9hr9`, `demo-3xqrgc48ctkfhtee5djjsh643p`, `demo-mycqaqpzypnbmd01tgnr34dg11`
- this workstream (1): `demo-y73dnv9b44c5g1fd7g2ccbfz2r`

A read-only listing of every demo created since 22 December found exactly these 16, plus the visitor demo `demo-pnksj3…`, which I kept:

```sql
select s.truck_id, t.name, t.country, t.currency, s.created_at, s.extraction_source, s.discovery_truck_id is not null as outreach,
       s.claimed_by_operator_id is not null as claimed, s.visitor_email,
       (select string_agg(i.name, ', ' order by i.name) from (select name from public.menu_items_db where truck_id = t.id order by name limit 3) i) as first_items
  from public.demo_sessions s join public.trucks t on t.id = s.truck_id
 where s.created_at >= '2026-12-22' and t.id like 'demo-%'
 order by s.created_at;
```

**How:** `scripts/_demo-email-fixes-delete-test-demos.cjs`, committed (266b999b) before it ran.
- It has a fixed list and refuses visitors' demos and the template by name.
- Each row must still be an unclaimed, non-outreach landing demo created on 23 December, or nothing is deleted.
- It runs dry by default; I ran the dry run (16 of 16 passed), then `--apply`.
- Each demo is deleted the way the hourly sweep does it: the `demo-` prefix asserted, its stored menu files first (`deleteDemoMenuFiles`), then `deleteTruckCascade`.

The guard read:

```sql
select s.truck_id, t.name, t.country, t.currency, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing,
    (select count(*) from public.demo_events e where e.demo_id = s.truck_id)::int as events,
    (select count(*) from storage.objects o where o.bucket_id = 'demo-menus' and o.name like s.truck_id || '/%')::int as files
  from public.demo_sessions s join public.trucks t on t.id = s.truck_id
 where s.truck_id = any($1) and s.truck_id like 'demo-%' order by s.created_at;
```

`deleteTruckCascade`, per demo (through supabase-js; the equivalent statements):

```sql
delete from public.orders where truck_id = $1;
delete from public.category_stock where truck_id = $1;
delete from public.collection_times where truck_id = $1;
delete from public.item_overrides where truck_id = $1;
delete from public.order_counters where truck_id = $1;
delete from public.slot_capacity where truck_id = $1;
delete from public.referrals where referring_truck = $1 or referred_truck = $1;
-- (the truck's paperwork, lib/paperwork/store deleteTruckPaperwork)
delete from public.trucks where id = $1;   -- demo_sessions, menu, vans, events… go by ON DELETE CASCADE
```

The stored menu files were removed from the private `demo-menus` bucket (`<truck_id>/…`) through the Storage API: 16 files.

The funnel counts those test demos made (kept by design after a sweep, but they were never visitors), so Admin › Demos stops counting them:

```sql
delete from public.demo_events where demo_id = any($1) and demo_id like 'demo-%';
-- → 23 rows
```

Verified afterwards:

```sql
select (select count(*) from public.trucks where id = any($1))::int as trucks, (select count(*) from public.demo_sessions where truck_id = any($1))::int as sessions,
    (select count(*) from public.menu_items_db where truck_id = any($1))::int as menu_items, (select count(*) from public.demo_events where demo_id = any($1))::int as events,
    (select count(*) from storage.objects where bucket_id = 'demo-menus' and split_part(name, '/', 1) = any($1))::int as files;
-- → trucks 0, sessions 0, menu_items 0, events 0, files 0
```

The visitors' demos and the template are still there:

```sql
select t.id, t.country, t.currency, s.expires_at from public.trucks t join public.demo_sessions s on s.truck_id = t.id
 where t.id in ('demo-pnksj3gkv1t4ppgvwn7x9zfdwb', 'demo-ha8k4arac5sxtf0sktb3ayv6gm', 'demo-aapb28xae0www9vffn9g3qddek', 'demo-barzjgbszmr077a4cg99s0f8ef') order by t.id;
-- → all four present (NC/XPF pnksj3, DE/EUR ×2, FR/EUR template)
```

This makes the demo-email report's "test writes" undo SQL moot: those rows no longer exist.

## 6. Other SQL run
None beyond §4 and §5. There is no migration.

## 7. Commits (batch-2, not pushed)
- `266b999b`: the test-demo deletion script (+ harnesses.json exclusion)
- `7248f8bd`: items 125, 126, 127, 129, 130 and the harness updates
- `f37741e5`: reference manual V17.11 (items done, section updated, changelog)
- this report (next commit)

Not committed: the unrelated untracked `docs/demo-origin-report.md` and `docs/gemini-claims-check-report.md`.

**Left running:** nothing. My dev server was stopped, the browsers closed and the clones deleted.

## Undo (only if Dominic asks)

**Code:** revert `7248f8bd` (and `f37741e5` for the manual). No database change to undo for items 125–130.

**Data:** the 16 test demos and their 23 count rows **cannot be restored**: there is no backup, and they were test data only. Demos saved under the new 14-day rule simply expire later, so nothing needs undoing there.
