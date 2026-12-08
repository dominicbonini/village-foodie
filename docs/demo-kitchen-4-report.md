# demo-kitchen-4 — the scaled-back demo wording, "Questions?", Admin › Trucks' two columns, the clean-up diagnosis (7 December 2026)

Written for Dominic. **Built on `batch-2` and committed (`0b16db1d`, `50c07352`, `e2957dbb`, `7c1e2ed2`, `449a5ad0`, `5d8319aa`, and the report and manual); not pushed, not deployed.**
**Migration `20261154` was run on the live database and checked.** One test question was sent and its row deleted (§2).

**The brief:**
- Nothing arrived garbled, and no two instructions contradict each other.
- **One premise does not hold, so there is one decision for you (§2):** contact-form messages do not reach Admin › Inbox
  today, so demo questions won't either. The enquiry intake that feeds the Inbox is switched **off** in production
  (`enquiries_intake_enabled = false` since 23 Nov), and the AI drafts also need a Claude login on Vercel, which doesn't exist yet.
  - Questions reuse the contact form's backend exactly, so they reach the **support inbox by email** today (proved).
  - They will appear in Admin › Inbox, translated and with a draft, the moment the intake is switched on — at the same time
    as every contact-form message.
- **Part D was not a production fault.** The clean-up runs every hour and deleted the Belgian demo at 20:00 UTC. What you saw
  ("still listed at about 21:40", "cleanup: never run") was **my demo-kitchen-3 screenshot**, not the live site (§4). I've
  fixed the label so it can't say "never run" for a failed read again.
- **The reference manual is updated to V16.46**, as you asked: the changelog entry for demo-kitchen-2, -3 and -4, a new §55
  subsection, open items 73–74, and pointers from §48's contact form and §90 (§9).

**Tests in one line:**
- demo-2 160/0 and demo-2-screens 54/0 (WebKit and Chromium; the 320 px strip in all 60 languages).
- Full sweep: the 19 baseline failures, no new failing check in them, and the 5 others explained or fixed (§7).

---

## 1 · Part A — the scaled-back demo wording

Every English string is your text, word for word (`scripts/demo-2.cjs` §17 checks each one):

| Where | What it says now |
|---|---|
| Order page — strip (every width) | **Demo** · **Start free →** (opens sign-up, as before) |
| Order page — step bar | **Place an order** |
| Order page — payment panel | **Customers pay here** |
| Order page — checkout note | removed |
| Order page — name | **Alex** (unchanged) |
| Laptop — top banner | removed |
| Laptop — step bar | **Place an order** · **See it on your dashboard** · **Mark it ready** |
| Laptop — labels | **Customer’s phone** · **Your dashboard** |
| Laptop — before ordering | **No orders yet** (no second line) |
| Dashboard — guide bubble | **Your order is here. Tap Ready to finish.** ("Ready" is the button's own translated label) |
| Dashboard — header marker | **Demo** (unchanged) |
| After Ready — phone sheet | **That’s it** · **Start free for 3 months, keep my menu** · **Try another order** · **Questions?** |
| After Ready — laptop | phone: **Order ready** only · band: **That’s it** · **Start free, keep my menu** · **Order again** · **Questions?** |
| Loading | **Setting up your demo…** (unchanged) |
| Error | **Something went wrong. Try again.** with **Back to the menu** under it |
| Demo expired | **This demo has ended** · **Build a new demo** · **Questions?** |
| Service ended | **This service has ended** · **Start a new service** |
| Link email | "…then watch the order arrive on **your dashboard**." |

**Small choices I made:**
- **The strip is the strip at every width.** The full banner from 1024 px said "Nothing is charged and no emails are sent",
  which the demo no longer says anywhere. In the walkthrough the order page only shows inside the phone frame anyway.
- **"Back to the menu" wasn't shown anywhere** — it went with demo-kitchen-2's kitchen-screen mount. To keep it "unchanged"
  and in use, it now sits under the error line and opens the demo's order page.
- **"This service has ended"** appears in two places:
  - on the dashboard (its existing card, now without the explanation in the walkthrough);
  - on the order page, whose long "This demo service has ended — …" sentence it replaces. There, "Start a new service" reopens
    `/try/<slug>` in the whole window, which starts a fresh service on open.
- **The guide is Ready only**, as you kept it. An unconfirmed order (which demos never have) gets no bubble rather than
  words that wouldn't fit it.
- **The real dashboard is unchanged.** Every dashboard edit is gated on the walkthrough (`inWalk`): the empty line, the hidden
  "Updated" line, and the ended card's hidden explanation. The undo proof regenerates byte for byte (§7).

**Removed everywhere** (all 114 message files; demo-2 §17 fails if any comes back):
- 27 `demoWalk` keys: every "Step N of 3", "Alex has just been told…", "That’s HatchGrab: customers order…", "Your menu is
  already set up", "Collect it at the truck", the email note, the long expired explanation, and demo-2's unused kitchen-board words;
- `demo.walkBanner` and `demo.slimBanner` (both said "nothing is charged");
- `order.closedDemo` (the long ended explanation) and `order.demoFormNote` (unused, "nothing is sent").

**Translations:**
- Every live language base (59) is translated, short and natural, in each language's own form of address. Four agents
  translated in batches; I merged and checked them.
- The regional variants that override these strings are done by hand:
  - es-AR / es-PY / es-UY in voseo (Hacé un pedido, Tocá…);
  - Latin American Spanish (es-MX and the 14 that fall back to it): "Celular del cliente";
  - Gulf Arabic (ar-BH / KW / SA) keeps its "النقال";
  - es-CL / MX / PE and pt-AO email intros now say "panel" / "painel".
- **Proved one line at 320 px in all 60 language bases, in WebKit and Chromium:** the strip ("Demo" and "Start free →") is
  ≤ 30 px and its button is never cut.

**Translation points worth a glance:**
- **"I'll reply by email" is gendered in a few languages.** I didn't assume your gender:
  - Hindi, Urdu and Slovenian use neutral forms ("you'll get a reply by email" / "Odgovor pošljem po e-pošti");
  - Thai leaves out "I", as Thai often does.
  - Tell me if you'd rather have a first-person form there.
- **The button name is quoted** in a few languages that normally quote button names: Russian «», Ukrainian «», Japanese 「」,
  Chinese 「」, Georgian „“, Thai “”. Korean and Turkish add the word "button" so the grammar ending doesn't attach to the label.
- **Hebrew "Ask a question"** is a noun form (שליחת שאלה, "sending a question"), matching the app's other labels.
- **The Amharic "That's it"** (በቃ ይኸው ነው) — the translator wasn't sure it reads friendly.
- **Some email intros** needed the little word in front of "dashboard" changed too (cs, pl, sk, nb, sv, is, hr, hy, mk, ro,
  pt-BR). Nothing else in those sentences changed.

## 2 · Part B — "Questions?"

**What the visitor sees** (your mockup):
- a sheet on a phone, a modal on a laptop: **Ask a question**, the box (**Your question**), the email field, **Send** and
  **I’ll reply by email.**;
- then **Sent. I’ll reply by email.**
- It sits beside the next actions after Ready, and on the "This demo has ended" page.
- Field errors reuse the contact form's own translated words: "Please enter your email address.", "Please write at least 10
  characters.", and its rate-limit sentence.

**The email field — pre-filled only from this browser:**
- It reads `sessionStorage`, where the build form already keeps the email for the walkthrough's sign-up prefill (`demoEmailFor`).
- **Nothing asks the server for it.** The sheet makes exactly one request, the POST. The route reads the demo's name,
  country, age and menu count, and **never `demo_sessions` or any email**.
- Opened from the emailed link on another device, the field starts empty. Required, and checked with the contact form's rules.

**Delivery — the contact form's backend, reused** (`lib/demo-question.ts`, `POST /api/demo/question`):
1. **Bots:** the contact form's hidden trap field and its signed render timestamp (`/try/<slug>` renders it). A bot is told
   "sent", and nothing is stored, sent or counted.
2. **Fields:** the contact form's own validation.
3. **Limits:** the contact form's two (5 an hour per address, 20 a day per email), **plus 5 an hour per demo** (new
   `demoQuestionRatelimit`, keyed on the slug).
4. **Saved first** to `contact_messages` (topic "question", page `/try/<slug>`), with the demo's context in the new
   `demo` column.
5. **Emailed** to the support inbox through the same Brevo send, **Reply-To the visitor**. The hourly job retries it if the
   send fails, exactly as for the contact form.
   - Subject: `[HatchGrab contact] Demo question — <truck> (<country>, <language>)`. The prefix is kept so the enquiry intake
     still recognises the Brevo copy in hello@.
   - It starts **FROM A DEMO** and lists the demo truck, country, language, menu items, when it was built, and the demo's
     address and id.
6. **Admin › Inbox:** where the organisation goes, a demo question shows
   "Demo question · Frituur Bart · Belgium BE · Dutch · 12 menu items · built 6 Dec 2026, 19:15". A question from a demo
   that has already ended says "demo already ended".
7. **Counted:** `demo_events` **question_sent**, for a demo that still exists, and never for a signed-in admin.
   - Admin › Demos has a **"Questions sent"** tile and a **Questions** column (per demo).
   - Migration `20261154` widened the CHECK and added `contact_messages.demo`.
   - The route answers `{ ok }` or a code, nothing else.

**🔴 The decision (Admin › Inbox):**
- The Inbox shows contact-form messages only through the enquiry intake.
- The intake is **off** in production (`enquiries_intake_enabled = false`, unchanged since 23 Nov), and the drafts need a Claude
  login on Vercel (enquiries-backend-1, decision 1).
- So **today neither contact-form messages nor demo questions appear in Admin › Inbox**. Both reach the support inbox by email.
- Switching the intake on is your call; nothing in this work changes it.

**The test question:**
- **What I sent:** ONE question marked "[TEST]", through the real route on the local dev server, with:
  - a made-up demo address (`demo-test-question-dk4`), so it counted no demo;
  - the Reply-To `test-question@example.com` (example.com is reserved, so no visitor was emailed).
- **What happened:**
  - saved as topic "question", page `/try/demo-test-question-dk4`, context "already ended";
  - **emailed through Brevo to the support inbox** (`email_status = sent`, a provider message id);
  - no `question_sent` row was written (T1).
- **The clean-up:**
  - I then **deleted that one row** (by its id and its "[TEST]" text). `contact_messages` is back to its 3 rows, and none has a
    demo context (T2).
  - **The [TEST] email itself is still in the support inbox.** Delete it there if you like.
  - The test used one slot of the per-email and per-demo limits, which expire by themselves.

**Privacy:**
- **I think the contact-form paragraph covers the question:** "If you send us a message through the contact form on the
  HatchGrab website… we keep your message and the details you enter… only to reply to you… up to 24 months… a scrambled
  version of your IP address".
- **One sentence could be read against it:** the demo section says "We delete your demo email… when the demo expires". A
  question keeps its copy of the email for 24 months, as contact correspondence.
  - If you want that explicit, it's a one-line policy change for you to decide.
  - I didn't add or change any policy text.
- Pre-filling from `sessionStorage` is the "while you try the demo" browser storage the cookies paragraph already names.

## 3 · Part C — Admin › Trucks: two columns

**Change:**
- **Created (UK)** and **Country** are two columns, each with its own heading, on every row.
- The formats are unchanged ("6 Dec 2026, 19:15"; Safari writes "6 Dec 2026 at 19:15"; "Belgium BE").

**Widths:**
- Created is 6.5 rem and Country 6 rem, so every date and country is on **one line on the 1512 laptop and the 1920 monitor**:
  the same layout on both, measured.
- The width came from Name 10 → 9, Plan 5 → 4.5 and the tickbox columns 3.5 → 3.25.
- The columns sum to 62.75 rem, so the whole table shows from a window of about **1,090 px**. Narrower, the box scrolls sideways
  as before, and the dates wrap rather than being cut.

**⚠️ A correction to demo-kitchen-3:**
- Its report said the table fit a 1024 px laptop. That was wrong: the admin body's 32 px side padding leaves 958 px there, not
  992 px.
- Its screenshots were 1512 and 1920, so nothing showed it. The comment in the code is corrected too.

## 4 · Part D — the hourly demo clean-up (diagnosed read-only)

**It runs, every hour, in production:**
- `demo_cleanup_log` has **3,201 runs, every one ok**, from 27 Jul to the latest at 22:00 UTC tonight, each about :00:31
  (D1, D2).
- **The 6 Dec Belgian demo** (`demo-8j98tz…`) expired at 19:15 UTC. **The 20:00:32 run deleted it** (`expired_deleted 1`,
  `files_deleted 1`).
  - Only one demo truck exists now (`Demo Kitchen (mk65q6)`, FR, D3); the public pages asked for the Belgian demo until 19:51 and not from 20:02 (L3).
- **Main's `vercel.json`** has `/api/cron/demo-cleanup` on `0 * * * *`. vercel-cost-1 didn't touch `vercel.json` (its last
  change on main is till-pack-4).
- **The route's auth:** Vercel sends `Authorization: Bearer $CRON_SECRET` and the route accepts it. Hourly `ok` rows mean the
  secret matches. I opened no .env file.
- **Nothing to change in Vercel.**

**What you saw:**
- **It was my demo-kitchen-3 screenshot of Admin › Trucks**, taken at 21:14–21:15 from a data export I made at 16:30, when
  the Belgian demo still existed.
- That screenshot's fake page answered the clean-up request with "no run", so it drew **"cleanup: never run"**.
- The Supabase API log shows the live Admin page read the clean-up log successfully every time it was opened today (06:23,
  09:05, 11:09, 13:40, 15:32), and no live Admin open near 21:40 (L4, L5).
- I'm sorry for the confusion. This round's screenshots use a fresh export and the real last run ("cleanup 25m ago").

**What the label reads, and the fix:**
- The label reads the newest `demo_cleanup_log` row (`/api/admin?section=demo_cleanup`).
- It said "never run" whenever the page got no row, including when the request **failed or was refused**, which is not what it
  knew.
- **Fixed on batch-2:**
  - "never run" only when the log answered and holds no run;
  - a failed or refused read says **"cleanup: status unavailable"** (amber);
  - the server flags a failed read instead of answering "no run".
- Proved by demo-2 §17 and the screens harness (the real last run shows "cleanup 25m ago").

**Two related facts:**
- **Timing:** a demo is deleted by the first hourly run after it expires, so up to about an hour late (this one 45 minutes). The
  policy says "when the demo expires".
- **The founder follow-up email** comes from the same job, but only on batch-2 (demo-kitchen-2). Live doesn't send it until you
  deploy.

## 5 · Part E (link email) and the other work

- **Link email:** "watch the order arrive on your dashboard", in every language (the bases translated; the Spanish and pt-AO
  variants by hand). Previews rendered by the real code, nothing sent: `docs/demo-kitchen-4/link-email-en.html` and
  `link-email-nl.html`, each with and without a deletion date.
- **Kept as built:** demos stay Ready only (auto-accept), and the Manage button stays on demo rows.

## 6 · Screenshots (`docs/demo-kitchen-4/`, WebKit and Chromium)

- **390:** `order-strip`, `order-payment`, `board-guide`, `after-ready` (the sheet), `questions-open`, `questions-sent`, `expired`.
- **1512:** `laptop-before`, `board-guide`, `after-ready` (the band with Questions?), `questions-open` (the modal), `questions-sent`.
- **Admin:**
  - `admin-demos-390` and `-1512`: the real counts, with "Questions sent" 0;
  - `admin-trucks-1280`, `-1512` and `-1920`: the real list of 279 rows, with the two columns and the real clean-up label.

## 7 · Tests

**Written or updated for this work:**
- **`scripts/demo-2.cjs` — 160 passed, 0 failed.**
  - §17 is new: every English string, the retired keys gone from all 114 files, every `demoWalk` key used, the laptop / phone / error
    screens, the Questions backend driven with fakes (bots, validation, the three limits, save-first, the email's demo lines, a
    failed send, a failed save, admin not counted, an expired demo), the route reading no email, the prefill reading only
    `sessionStorage`, the migration, the Demos tile and column, the two Trucks columns, and the clean-up label.
  - Re-pins in §3b, §6, §13 and §16.
- **`scripts/demo-2-screens.cjs` — 54 passed, 0 failed** (WebKit and Chromium; real admin data from a read-only export).
  - The 320 px strip in **60 language bases × 2 engines**.
  - The flows, each through the real Ready button: the order page and payment panel, the guide, after Ready, Questions open and
    sent, the expired page with an empty email, the laptop before ordering, the band, the modal.
  - Admin › Demos, and Admin › Trucks at 1280 / 1512 / 1920.
- **The undo proof** (`scripts/_dk2-named.cjs`, `scripts/fixtures/demo-kitchen-2-*.json`, regenerated): 94 files and 271 edits;
  the 16 shared files (70 edits) come back byte for byte as at `de650ec7`, and every edit adds a demo gate. `_dk2-named` now also
  accepts `{isDemo ? (<>` (the order page's closed banner).

**Full sweep** (`scripts/run-harnesses.cjs`, all 252, on `e2957dbb`) — **228 passed, 24 failed: the 19 baseline + 5:**

| Harness | Cause | Now |
|---|---|---|
| europe-languages-1 | the German guide's "Abschließen" reached de-CH (Swiss "ss") | de-CH override "Abschliessen" (`7c1e2ed2`), 427 / 0 |
| france-notes-1 | counts commits since its own; demo-kitchen-4's weren't set aside | set aside like -2 / -3 (`7c1e2ed2`), 44 / 0 |
| outreach-legal-footer | took 582 s under sweep load (normally 5 s) | passes on its own (5 s), unchanged code |
| till-pack-4 (I7) | counts uncommitted and untracked files: my de-CH change (since committed) and **the chalkboard files another session left untracked on purpose** (V16.45) | only the chalkboard files left — not this work |
| till-pack-5-6 (H6; H7 at sweep time) | the same | H7 passes; H6 lists only the chalkboard files |

- Earlier in the round, a targeted run fixed four more: **inbox-1** (an example name in a comment), **admin-speed-1** (the Created
  cell, re-pinned), **till-pack-5-6** H7 (the demo keys set aside), **messages-parity** (the two removed keys).
- **The 19 baseline harnesses, check by check against the clean tree:** no new failing check.
  - language-phase-1e briefly gained one — the two removed order keys. They are now named as deleted in its fixture (`449a5ad0`),
    so it is back to its 3.
  - language-phase-2 went from 418 to 404 failing checks: fewer, none new.
  - cwv-2 and loyalty-1 fail exactly their baseline checks after the fixture was regenerated (`5d8319aa`).
- **The dashboard harnesses passed in the sweep:** money-sweep-parity, -usd, time-dates-parity, midnight-events, add-order-refresh,
  dashboard-auth-2 and -3.
- **Also run on their own:**
  - pass: enquiries-backend-1 105 / 0, email-sender-1 46 / 46, inbox-2 46 / 0, currency-registry 40 / 0, demo-claim-2 65 / 0;
  - contact-1 fails only its baseline check.
- **`tsc`:** 0 errors. **ESLint:** the changed files' counts are unchanged from HEAD.
- `language-phase-2` rewrites `scripts/fixtures/language-phase-2-us-changed.txt` when it runs; I restored it.

**Notes:**
- The dev server on port 3000 was already running (started at 22:20 from another terminal). I used it and didn't restart it.
- Another session committed `12531ba8` (manual V16.45) on `batch-2` during this work. Its chalkboard files are untracked, and I
  didn't touch them.
- The sweep ran very slowly overnight (one harness 32 minutes), probably the machine throttling.

## 8 · Every SQL statement and log query run

**Read-only SQL** (the Supabase MCP):

```sql
-- D1 · the clean-up log's columns, then its newest runs → hourly at ~:00:31, all ok; 20:00:32 deleted 1 expired demo and 1 file
select column_name, data_type from information_schema.columns where table_schema='public' and table_name='demo_cleanup_log' order by ordinal_position;
select run_at, ok, error, expired_deleted, orphans_deleted, files_deleted, followups_sent, duration_ms, gap_mins, failures
from public.demo_cleanup_log order by run_at desc limit 12;
```
```sql
-- D2 · the whole log → 3,201 runs, 27 Jul – 7 Dec 22:00 UTC, 3,201 ok
select count(*) as rows, min(run_at) as first_run, max(run_at) as last_run, count(*) filter (where ok) as ok_runs from public.demo_cleanup_log;
```
```sql
-- D3 · the demo trucks that exist now → one (Demo Kitchen (mk65q6), FR, 9 Nov); the Belgian demo is gone
-- (a first attempt also asked for an is_demo column, which does not exist, and errored; a column lookup found trial_expires_at)
select column_name from information_schema.columns where table_schema='public' and table_name='trucks' and column_name ilike '%demo%'
  or (table_schema='public' and table_name='trucks' and column_name ilike '%expir%');
select id, name, country, created_at, trial_expires_at from public.trucks where id like 'demo-%' order by created_at desc;
```
```sql
-- B1 · the enquiry intake switch → false (updated 23 Nov); contact_messages → 3 rows, the last 2 Dec
select key, value, updated_at from public.outreach_settings where key = 'enquiries_intake_enabled';
select count(*) as rows, max(created_at) as last_at from public.contact_messages;
```
```sql
-- B2 · the columns the question's context reads
select table_name, column_name from information_schema.columns where table_schema='public'
  and ((table_name='trucks' and column_name in ('locale','language','default_locale','country','created_at','name','slug'))
    or (table_name in ('menu_items','demo_sessions') and column_name in ('truck_id','id','created_at','expires_at','email','locale','language','discovery_truck_id','kept_until','keep_until')))
order by 1,2;
```
```sql
-- M1 · after migration 20261154: the column, both constraints, and no existing row touched → demo jsonb nullable; question_sent in the CHECK; 0 of 3 rows with a demo
select column_name, data_type, is_nullable from information_schema.columns where table_schema='public' and table_name='contact_messages' and column_name='demo';
select conname, pg_get_constraintdef(oid) as def from pg_constraint where conname in ('contact_messages_demo_check','demo_events_event_check');
select count(*) filter (where demo is not null) as rows_with_demo, count(*) as rows from public.contact_messages;
```
```sql
-- T1 · the test question → saved (topic question, /try/demo-test-question-dk4, context "expired"), email_status sent with a provider id; no question_sent row
select id, created_at, topic, name, email, business_name, page_path, country, locale, email_status, email_attempts,
       provider_message_id is not null as has_provider_id, demo
from public.contact_messages where message like '[TEST] demo-kitchen-4%';
select count(*) as question_sent_rows from public.demo_events where event = 'question_sent';
```
```sql
-- T2 · after deleting it → 0 test rows, 3 rows, 0 with a demo
select count(*) filter (where message like '[TEST]%') as test_rows, count(*) as rows, count(*) filter (where demo is not null) as rows_with_demo
from public.contact_messages;
```

**Writes (both asked for, both by committed file or by one id):**
- `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261154_demo_kitchen_4.sql`, committed first (`0b16db1d`):
  one transaction, no error.
- The test row's delete: a one-off script, `contact_messages.delete().eq('id', '736331f6-…').like('message', '[TEST] demo-kitchen-4%')`
  → 1 row.

**Supabase API log queries** (read-only; 7 Dec, UTC):

```sql
-- L1 · REST calls to demo_cleanup_log, 19:00–23:00 → only the cron's own GET + POST at :00:3x each hour (and my probe at 21:58)
select timestamp, log_attributes['request.method'] as m, log_attributes['request.path'] as path, log_attributes['response.status_code'] as status
from logs where source = 'edge_logs' and (log_attributes['request.path'] like '%demo_cleanup_log%') order by timestamp desc limit 40
```
```sql
-- L2 · truck / operator / demo_events reads, 21:25–21:55 → the map's and pages' pollers only (too noisy to tell; L4 settles it)
select timestamp, log_attributes['request.method'] as m, log_attributes['request.path'] as path, log_attributes['response.status_code'] as status
from logs where source = 'edge_logs' and (log_attributes['request.path'] like '/rest/v1/trucks%' or log_attributes['request.path'] like '/rest/v1/discovery_trucks%'
  or log_attributes['request.path'] like '/rest/v1/operators%' or log_attributes['request.path'] like '/rest/v1/demo_events%') order by timestamp asc limit 80
```
```sql
-- L3 · discovery_trucks reads, 19:00–23:00 → the public pages asked for demo-8j98tz… until 19:51, and not from 20:02
select timestamp, log_attributes['request.path'] as path, log_attributes['request.search'] as q, log_attributes['response.status_code'] as status
from logs where source = 'edge_logs' and log_attributes['request.path'] like '/rest/v1/discovery_trucks%' order by timestamp asc limit 50
```
```sql
-- L4 · Admin › Trucks' own discovery read, all of 7 Dec → live opens at 06:23, 09:05, 11:09, 13:40, 15:32 (16:30 was my export); none near 21:40
select timestamp, log_attributes['request.search'] as q, log_attributes['response.status_code'] as status
from logs where source = 'edge_logs' and log_attributes['request.path'] like '/rest/v1/discovery_trucks%'
  and log_attributes['request.search'] like '%hatchgrab_truck_id%2Cshow_on_vf%' order by timestamp asc limit 30
```
```sql
-- L5 · Admin's clean-up label read, all of 7 Dec → 200 at every live open (06:23 … 15:32), so the live label showed a time, not "never run"
select timestamp, log_attributes['request.search'] as q, log_attributes['response.status_code'] as status
from logs where source = 'edge_logs' and log_attributes['request.path'] = '/rest/v1/demo_cleanup_log' and log_attributes['request.method'] = 'GET'
  and log_attributes['request.search'] like '%expired_deleted%' order by timestamp asc limit 40
```

**Read-only probes (no SQL text of mine; the app's own reads, `verifyAdmin` stubbed):**
- `lib/admin-payload` `adminDemoCleanup` → the 21:00 run, ok (it reads fine with the service role);
- `adminPayload`, `adminDiscovery`, `adminDemoCleanup` and `GET /api/admin/demos` exported for the screenshots, visitor emails masked,
  to the session scratchpad.

## 9 · The reference manual (V16.46)

- **Version bumped in both places** (the header and the front matter).
- **Changelog entry:** "V16.46 — the demo rebuilt on the real operator dashboard…". It covers demo-review-1, demo-kitchen-1 (the stop),
  -2, -3 and -4, with the checks, the other workstreams on `batch-2`, and an OBSERVED line.
- **§55:** a new subsection at its end, "The demo, rebuilt on the real dashboard": the token boundary, walkthrough mode, every word,
  "Questions?", Admin › Demos and Trucks, the follow-up email, the migrations and the harnesses. A ⛔ pointer was added under the
  V16.9 subsection, which is kept as the record.
- **§48 (HatchGrab's own contact form) and §90 (Enquiries and the Inbox):** one bullet each — demo questions use this backend and
  reach the Inbox through the same intake.
- **Open items:**
  - **73**, the demo: deploy `batch-2`; the Inbox intake decision; the privacy line; the neutral forms; approvals and the [TEST]
    email; what's kept as built;
  - **74**, the fixture generator.

## Open points for Dominic

1. **Admin › Inbox (§2):** switch on the enquiry intake (and give the drafts a Claude login on Vercel) so contact-form messages
   and demo questions appear there? Until then both arrive only by email.
2. **Privacy (§2):** add a line saying a question's email is kept 24 months like a contact-form message, or leave it?
3. **"I'll reply by email" in Hindi, Urdu, Slovenian and Thai (§1):** neutral now. Do you want a first-person form?
4. **Approve the screenshots and the two email previews** in `docs/demo-kitchen-4/`, and delete the "[TEST]" email in the
   support inbox.
5. **Deploy:** demo-kitchen-2, -3 and -4 go out together (`batch-2`). Migration `20261154` is already run, and is additive.
