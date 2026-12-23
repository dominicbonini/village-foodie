# demo-email — build report

23 December 2026 · branch `batch-2` (committed, not pushed, not deployed) · reference manual **V17.10**

## 1. Summary

- **Pop-up:** the upload pop-up asks for an optional email while the demo builds. If an email was typed, it is saved and the demo opens by itself; if not, a "Your demo is ready" screen offers the same field and "Open my demo →".
- **Saving and counting:** emails go through save-email, which records where they came from (`email_building` / `email_ready_screen`). The sign-up step pre-fills the email remembered in this browser.
- **Reminder:** a one-time day-11 "will be deleted" reminder runs in the existing hourly sweep, with quiet hours.
- **Location strip:** an "In {country}? See local prices →" strip sits above the nav on country pages. It is decided before first paint: **CLS 0 with and 0 without**, at 390 px and 1280 px.
- **Currency follow-ups:** open items 118, 120, 121 and 124 are done. The rescan of active pre-fix demos found nothing to change.
- **Database:** migration `20261181_demo_email.sql` **is applied** (re-checked read-only on resume). Test writes touched demo rows only. **Nothing was emailed:** the test server ran with the Brevo key blanked, and the reminder ran against a recorder.
- **Harnesses:** the new offline harness passes **55/55**. 104 related harnesses were run against a clean HEAD clone: **no new failure** (§9.4).
- **Production build:** it passes. Cache-Control, Vary and the static cache hit are unchanged on country pages; the only addition is the strip's cookie (§8.2).

**Resume after the force-quit (out of memory during the checks).** The build was not redone. On resume I:
1. confirmed the uncommitted work covered Parts 0–5;
2. re-checked the migration and Part 0.5 (read-only);
3. finished the harness comparison one tree at a time;
4. re-ran pop-up run B and the strip layout check on the current code, with one browser, closed after each;
5. ran the production build check;
6. committed.

One fix came out of the comparison. The pop-up's small print had reused `landingNew.upload.emailNote`, a key demo-v3-1 retired (demo-2 pins that it stays gone), so it is now **`landingNew.upload.emailFinePrint`**, with the same approved wording. Two props were also moved so demo-2's existing pins still match.

No processes of mine are left running, and the build output was deleted.

## 2. Flags (read first)

**Garbled spans:** none, in either the original or the resume brief. **Contradictions:** none, so I did not stop. Four places where the brief's premise didn't match the code, and what I did:

1. **Part 2.1: save-email did NOT start the founder email.**
   - `saveDemoEmail` writes `demo_sessions.email` / `expires_at` and sends the link email. The one-hour founder email keys on `visitor_email` + `email_given_at`, which only `recordDemoVisitorEmail` sets.
   - Fix: when the pop-up calls save-email with `source` (`building` / `ready_screen`), save-email also calls `recordDemoVisitorEmail` and records the event. Callers without `source` (DemoGetStarted's own save) are unchanged. Neither email nor its wording changed.
2. **Part 2.2: "token".** The build route returns the demo's **slug**, not a token. save-email accepts the slug, so the pop-up uses it.
3. **Part 4.2: "the demo link that opens the signup directly".** No such link existed, so I added **`/try/<slug>?start=1`**. It opens "Start free, keep my menu" straight away: in the laptop top bar, and on a phone on the order page (the walkthrough carries `?start=1` there).
4. **Part 0.2, followed literally, still lets printed numbers through for a MOVED demo.** A demo moved to New Caledonia (XPF, 2,200–3,400) carried into a EUR truck brings its *current* prices, and those ARE the printed ones, so the wizard would show €2,200. The carry check (§9.2) confirms it. I built it as written. Suggestion (open item 125): use 0 whenever the demo's currency differs from the new truck's.

Also noted (not contradictions):
- The reminder also reaches 7-day demos whose visitor gave an email at the end of the demo (item 127).
- The pre-fill can only come from the same browser, because the slug is public (item 128).
- The ready screen keeps its × (item 129).
- The reader's prompt still lists "FCFA" as a bare franc; harmless (item 130).

## 3. Part 0 — currency follow-ups

### 0.1 Open item 118 — the page's country goes with the build
- `UploadPopup.tsx` and `components/landing/DemoModalBody.tsx` both append `pageCountry` (`countryPageOf(window.location.pathname)?.code`).
- `app/api/demo/route.ts` accepts two letters and calls `visitorCountryCodeOf(req, { pageCountry })`.
- `lib/visitor-country.ts`: the page country goes first **only if switched on**, else the order stays `?country` → `hg_country` → IP → GB.
- The menu-currency rule still runs afterwards and moves or unprices when the menu's currency differs.
- **Checked:** run D (§9.1).

### 0.2 Open item 121 — signup carry
`lib/demo-menu-carry.ts` `carryPricesOf(extraction, truckCurrency)` is used by the server-side carry and by `/api/setup` GET (`?import=demo`). It never converts:

| Case | Rule | Prices carried |
|---|---|---|
| detected menu currency = new truck's currency | `printed_same_currency` | as printed |
| demo was unpriced (any reason) and currencies differ | `demo_unpriced` | 0, flagged price missing |
| otherwise (kept, moved, or built before demo-currency) | `demo_prices` | the demo's own prices |

### 0.3 Open item 124 — CFA francs
- `lib/menu-currency.ts`: "FCFA", "F CFA", "CFA", "CFAF", "francs CFA" → **XOF or XAF only**. "FCFP" / "CFP" → XPF. A bare "F" / "Fr" / "francs" is still the three-way franc family.
- `scripts/demo-currency.cjs` **53/53**: "FCFA" from an NC IP → uncertain XOF/XAF; "F CFA" with an NC hint → none; Senegal → XOF; Gabon → XAF; "FCFP" from Senegal → XPF.

### 0.4 Open item 120 — the blank-prices line
- `/api/demo/walkthrough?info=1` returns `pricesBlank` when the stored plan is `unprice` (any reason).
- The order page (the walkthrough's first step on phone and laptop) then shows one line under the demo strip, not sticky: **"We couldn’t tell your menu’s currency, so prices are blank in this demo."**
- No other layout change.

### 0.5 Existing demos — rescan
The scan ran **read-only** (`scripts/_demo-email-rescan.cjs`). I re-ran its query on resume, read-only, because production still runs the pre-fix code and could have made new candidates. It found the same two demos:

```sql
select s.truck_id, t.country, t.currency, s.created_at, s.expires_at,
       jsonb_array_length(coalesce(s.extraction->'items', '[]'::jsonb)) as items,
       (select min((i->>'price')::numeric) from jsonb_array_elements(s.extraction->'items') i) as min_price,
       (select max((i->>'price')::numeric) from jsonb_array_elements(s.extraction->'items') i) as max_price
  from public.demo_sessions s join public.trucks t on t.id = s.truck_id
 where s.expires_at > now() and s.claimed_by_operator_id is null and s.discovery_truck_id is null
   and s.extraction_source = 'upload' and s.extraction is not null and not (s.extraction ? 'menu_currency')
   and s.truck_id like 'demo-%'
 order by s.created_at;
```

The script also read:

```sql
select country_code, coalesce(menu_currency, currency) as cur, enabled from public.country_settings;
select monthly_minor from public.plan_prices where country_code = $1 and plan_key = 'pro';
select coalesce(metadata->>'mimetype', '') mime from storage.objects where bucket_id = 'demo-menus' and name like $1;
```

| Demo id | Built | Country before → after | Currency before → after | Action | Reason | Price range |
|---|---|---|---|---|---|---|
| demo-ha8k4arac5sxtf0sktb3ayv6gm | 18 Dec | DE → DE | EUR → EUR | keep | photo menu (image/jpeg), no symbol kept → no currency detected; median 11 ≤ 100 × typical 9.67 → not suspect | 10–14 (7 items) |
| demo-aapb28xae0www9vffn9g3qddek | 20 Dec | DE → DE | EUR → EUR | keep | same | 10–14 (7 items) |

- **Out of scope:** `demo-pnksj3…` (already corrected in demo-currency); the sample template `demo-barzjgbszmr077a4cg99s0f8ef`; my own post-fix test demos, which carry `menu_currency`.
- A stored photo is not re-read: that would be a new paid extraction, not a re-check.
- **Both plans are "keep", so there was nothing to move or unprice.** No demo was changed, so there is no undo for Part 0.5.

## 4. Part 1 — the upload pop-up (`components/public/landing/UploadPopup.tsx`)

**While building:**
- Below the existing progress (and below the slow message when it shows), there is a divider and:
  - "Where should we send your demo link?" with a lighter "(optional)";
  - the existing placeholder;
  - "Come back to your demo anytime."
- Footer: a disabled "Building your demo…", then "We’ll email your demo link and remind you before it’s deleted." with the privacy link.
- The field never gates or delays the build (`canSubmit = hasMenu`).

**When the build returns:**
- **Valid email typed:** remembered in this browser, `POST /api/demo/save-email {slug, email, source:'building'}`, then the demo opens as today.
- **No valid email:** the ready screen shows:
  - "Your demo is ready";
  - "{count} items added" (`itemsImported`, ICU plural);
  - "See your ordering page and kitchen screen.";
  - the field and hint;
  - "Open my demo →", always enabled;
  - "No signup needed" and the small print.
- **On "Open my demo →":**
  - empty → opens;
  - valid → saves (`ready_screen`), then opens;
  - invalid, non-empty → the existing error style, and the demo stays closed until it's fixed or cleared.
- **A failed save still opens the demo** (logged).

**Unchanged:** the slow message, the sample offer and the "couldn't read that menu" screen.

## 5. Part 2 — saving
- **Same save path:** `saveDemoEmail`: 14 days plus the link email, unchanged.
- **Founder email and count:** with `source`, save-email also records the visitor email (which starts the founder email) and the event `email_building` / `email_ready_screen`.
- **Admin › Demos:** counts "Email while building", "Email on ready screen" and "Expiry reminder sent".

## 6. Part 3 — sign-up pre-fill
- `components/DemoGetStarted.tsx`: when the sign-up step opens with an empty email, it fills in the demo's email (editable).
- The address comes from this browser's memory (`demoEmailFor`: sessionStorage, then localStorage), which the pop-up and the end-of-demo save both write.
- It is never fetched from the server, because the slug is public. No other sign-up change.

## 7. Part 4 — the day-11 reminder (`lib/demo-expiry-reminder.ts`, step 4 of the hourly `/api/cron/demo-cleanup`)

**Who it goes to:** once per landing demo that has:
- a `visitor_email`;
- no sign-up claim;
- at least one active menu item;
- `expires_at` in (now, now + 72 h], using the current value.

**When and how:**
- **Quiet hours:** the same window as `lib/demo-followup.ts` (08:30–21:00 on the demo's clock).
- **Not with the founder email:** never in the sweep that sent that demo's founder email (`sentIds` → `skipIds`).
- **Once only:** marked first by a conditional update on `expiry_reminder_sent_at`; un-marked only if Brevo refuses outright.
- **Sender:** "Dominic from HatchGrab", reply-to hello@hatchgrab.com.
- **Language:** the demo's own, with right-to-left handled.
- **Count:** the event `expiry_reminder_sent`.

**Words** (approved):
- Subject: "Your HatchGrab demo will be deleted on {date}"
- Heading: "Your demo will be deleted on {date}"
- Body: "Your menu is already set up in your demo. Start free to keep it and start taking orders."
- Button: "Start free, keep my menu" → `/try/<slug>?start=1`
- "No card needed."
- Small link: "Or open your demo" → `/try/<slug>`
- Sign-off: "Dominic" / "HatchGrab"

`{date}` = the country's long date on the demo's clock. No offer.

## 8. Part 5 — the location strip

### 8.1 How it works
- **Files:** `components/public/landing/LocationBanner.tsx` + `location-banner.module.css`, placed before the header in both chromes (`landing-sections.ts`, `site-look-chrome.tsx`).
- **Same HTML for everyone:** the strip is in every country page's HTML, `display:none`. Crawlers and no-JS visitors never see it.
- **The proxy's cookie:** `proxy.ts` sets **`hg_ipc`** = `x-vercel-ip-country` (30 days, Lax), only on HatchGrab country pages and only when the cookie is missing or different. No other header is touched.
- **The inline script:** a tiny ES5 script right after the strip runs before first paint and shows it only when all of these hold:
  - `hg_ipc` is a switched-on country with a page;
  - it differs from the page's country;
  - there is no `hg_country` (an explicit choice);
  - there is no `hg_locbar=closed`.
- **The link:** the same page in that country.
- **Closing:** × (aria-label "Close", 44 px) remembers it for a year.
- **Look:** navy `#0F2440`, orange `#F26B1D`, close `#C3CAD8`. On a phone the text and link stack, with × on the right.
- **Not sticky:** it scrolls away; the header stays sticky at 0.
- **Dev pill:** the dev-only look pill is hidden while the strip shows.

**Measured on localhost** (UK page, simulated IP via `x-vercel-ip-country`). The check ran before the force-quit and again on resume against the current code, with identical results:

| Check | 390 px | 1280 px |
|---|---|---|
| Strip ("In France?" → `/fr`) | shown, 72 px (stacked) | shown, 44 px |
| Header before scrolling | top 72, directly under the strip | top 44 |
| After scrolling 900 px | strip off-screen, header sticky at 0 | same |
| Overlaps | none | none |
| **CLS with the strip** | **0** | **0** |
| **CLS without (no IP)** | **0** | **0** |
| No-strip layout vs the strip removed (today's page) | identical, 1,500 boxes | identical |

More checks:
- **Pop-up:** a fixed overlay at 0,0, full viewport, z-index 100, over the strip as before.
- **Anchors:** `#pricing` lands below the sticky header (`scroll-margin-top` unchanged).
- **Features table:** on `/uk/features` the sticky plan header sits at 72 under the nav after scrolling; CLS 0.
- **Show/hide rules:**
  - GB IP on `/uk` → hidden; `hg_country=GB` → hidden; `XX` → hidden.
  - `hg_ipc=NC` on `/uk/features` → "In New Caledonia?" → `/nc/features`.
  - × hides it and stays hidden after a reload.
  - DE IP on `/fr/features` → "In Allemagne?" → `/de/features`. The question stays English until the translator run (item 131).
- **Console:** no errors or hydration warnings.

### 8.2 Production build: cache headers
A production build in an APFS clone (`next build`, exit 0), served by `next start`:

| Page | No IP header | IP header FR / GB / NC |
|---|---|---|
| `/uk` | `Cache-Control: s-maxage=31536000`, `x-nextjs-cache: HIT` | the same Cache-Control, Vary and HIT, **plus** `set-cookie: hg_ipc=…; Path=/; Max-Age=2592000; SameSite=lax` |
| `/uk/features` | same | same |
| `/nc/features` | same | same |

- **Cookie only when needed:** with the cookie already matching (`hg_ipc=FR` + FR header) no Set-Cookie is sent.
- **Same HTML for everyone:** the `/uk` HTML is byte-identical with no header, FR and NC (one md5), so there is no per-visitor rendering.
- **Still owed (item 133):** whether Vercel's CDN keeps serving the static page from cache on a response that also carries the proxy's Set-Cookie can only be seen there, after the deploy.

## 9. Part 6 — checks

### 9.1 Pop-up runs on localhost (demo trucks only)
My own dev server, in an APFS clone, with `BREVO_API_KEY` blank. Driven by `scripts/_demo-email-live.cjs ui`. Test addresses were `demo-email-test-…@example.com`.

| Run | Page / menu | What happened | Demo (truck id) | Result |
|---|---|---|---|---|
| A | `/uk`, email typed while building | opened by itself after 17 s; save-email `source:'building'` | demo-yj1z45cb873yrtq5jxtnpqnsgs | GB/GBP; `email` + `visitor_email` set; 14.0 days; events `build_ok`, `email_building`. The link-email path ran; Brevo not called (no key) |
| B | `/uk`, plain numbers ("Classic Burger 9.50"…), no email | ready screen "Your demo is ready", "7 items added", "Open my demo →" (enabled); opened with no save | demo-fgeq6h1abksw5k11x55fyxvntv | GB/GBP, 7 days, **prices as printed** (9.50, 10.50, 9.95, 9.00, 3.50, 4.00, 2.20), plan keep |
| B again (resume, current code) | same | same; small print "We’ll email your demo link and remind you before it’s deleted. Privacy policy"; pageCountry GB | demo-mycqaqpzypnbmd01tgnr34dg11 | GB/GBP, 7.0 days, same printed prices, event `build_ok` only |
| C | `/uk`, email on the ready screen | "not-an-email" → stayed, error "Please enter a valid email address."; valid address → saved (`ready_screen`) → opened | demo-nvgsbbq2xwghvg6mj65fah9hr9 | 14 days; events `build_ok`, `email_ready_screen`, `menu_viewed`; "10 items added" |
| D | `/nc` with a **GB IP** | pageCountry NC sent | demo-3xqrgc48ctkfhtee5djjsh643p | **NC/XPF**; prices 250–1300 as printed; "6 items added" |
| Slow, 375×667 | build held 77 s | slow message and sample offer shown; header 12–70; **body 70–522 scrolls**; footer 522–655 in view; the email field reachable by scrolling the body | (none built) | ✅ |

The results were read with:

```sql
select t.id, t.slug, t.country, t.currency, s.email is not null as saved_email, s.visitor_email is not null as visitor_email,
    round(extract(epoch from (s.expires_at - s.created_at)) / 86400.0, 1) as days_kept, s.email_given_at is not null as email_given,
    (select array_agg(e.event order by e.at) from public.demo_events e where e.demo_id = t.id) as events,
    (select array_agg(i.name || ' ' || i.price::text order by i.price) from public.menu_items_db i where i.truck_id = t.id and i.is_active) as items,
    s.extraction->'menu_currency'->'plan'->>'action' as currency_plan
  from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = any($1) order by s.created_at;
```

So the hourly sweep never emails the two `@example.com` test addresses, their demos were marked as already sent:

```sql
update public.demo_sessions set followup_sent_at = coalesce(followup_sent_at, now()), expiry_reminder_sent_at = coalesce(expiry_reminder_sent_at, now())
 where truck_id = any($1) and truck_id like 'demo-%' and discovery_truck_id is null and visitor_email like 'demo-email-test-%@example.com';
-- $1 = {demo-yj1z45cb873yrtq5jxtnpqnsgs, demo-nvgsbbq2xwghvg6mj65fah9hr9} → 2 rows
```

### 9.2 Carry (Part 0.2), on real demo data (no account created)

```sql
select t.id, t.country, t.currency, s.extraction from public.demo_sessions s join public.trucks t on t.id = s.truck_id where s.truck_id = any($1);
```

| Demo | State | Into | Rule | Carried |
|---|---|---|---|---|
| n9dk… (NC/XPF, moved, detected XPF) | moved | XPF truck | printed_same_currency | 2200–3400 ✅ |
| same | moved | EUR / GBP truck | demo_prices | 2200–3400 ⚠️ (flag 4 / item 125) |
| qnhr… (GB/GBP, unprice, nothing detected) | unpriced | GBP / EUR truck | demo_unpriced | 0–0, 21/21 price missing ✅ (no printed number) |

### 9.3 Day-11 reminder on one demo truck
Demo `demo-gpdm210da2jfkre6nn6avd6c0k` only. It was given a test address on example.com, not yours: the run used a recorder in place of Brevo, so no address of any kind was emailed. Its founder email was marked as already sent:

```sql
update public.demo_sessions set visitor_email = 'demo-email-test-reminder@example.com', email_given_at = now() - interval '3 days',
    followup_sent_at = coalesce(followup_sent_at, now()), expires_at = now() + interval '48 hours', expiry_reminder_sent_at = null
  where truck_id = $1 and truck_id like 'demo-%' and discovery_truck_id is null and claimed_by_operator_id is null;
-- → 1 row
```

| Simulated time (London) | Outcome |
|---|---|
| 23:00 | held (quiet hours), not marked |
| 10:00, founder email sent in the same sweep | held |
| 10:00 | **sent 1** (to the recorder): button `…/try/demo-g225erc6cknf4w5bc1m8vw0f5k?start=1`, small link `…/try/demo-g225erc6cknf4w5bc1m8vw0f5k` |
| 11:00 | due 0 (once only) |

```sql
select s.truck_id, s.expires_at, s.expiry_reminder_sent_at, (select count(*) from public.demo_events e where e.demo_id = s.truck_id and e.event = 'expiry_reminder_sent')::int as counted
  from public.demo_sessions s where s.truck_id = $1;
```
→ `expiry_reminder_sent_at` 2026-12-24T10:00:00.326Z, counted 1, expires 2026-12-25T11:58:19Z.

The recorded subject showed the raw key, because harness bundles can't format ICU arguments (item 132). In Next they format: the ready screen's "7 items added" comes from the new plural key.

### 9.4 Harnesses
- **New:** `scripts/demo-email.cjs` **55/55**. It covers the approved English, the carry rule, CFA, page country, the blank-prices line, the pop-up wiring, save-email, the pre-fill, the reminder on an in-memory database (due / held / once / skip / claimed / outreach / no email / no menu / refused / unknown / RTL), and the strip's script in a fake page plus the proxy cookie. It is listed in `harnesses.json`; the live and rescan scripts are excluded.
- **Comparison:** every listed harness that touches the changed modules (104) ran in this tree and in a clean HEAD clone. On resume they ran sequentially.

| Outcome | Count |
|---|---|
| pass in both | 38 |
| fail in both, **identical failing checks** | 54 |
| fail in both, same checks failing but a number/hash in them moved (explained below) | 11 |
| status changed | 0, after committing (till-pack-4 and -5-6 count uncommitted files as their own; after the commit they are 56/0 and 61/3, the same as HEAD) |

The 11 "moved" ones, all expected:
- **Untranslated new keys** (they wait for the translator run): france-1, world-countries-1, languages-1.
- **Two new namespaces** in checks that already fail: messages-split, perf-1.
- **The landing HTML now contains the hidden strip**, in hash pins that already fail: seo-geo-2, faq-4.
- **language-phase-1e-tidy:** 12 more router views mismatch. All 12 are a country page captured with an IP country set, now carrying the approved `hg_ipc` Set-Cookie.
- **Protected-path counts +1** on passing lines: enquiries-backend-1, inbox-1.
- **till-pack-5-6:** see the table.

Other notes:
- **language-phase-1d2** crashed in the HEAD clone under memory pressure the first time. Re-run alone, it matches exactly.
- **demo-2:** six checks first failed against the approved changes. Two were fixed in code (prop order); four were re-pinned with dated notes (the pop-up's optional email, sixteen events, `pricesBlank` in `?info=1`, and the restored "emailNote stays gone" check after the key rename). It now shows HEAD's 4 failures, 186 passed.
- **demo-currency:** 53/53. **email-sender-1, emails-i18n-1, demo-claim-2, website-content-v3:** pass.

### 9.5 Type check and lint
- `tsc --noEmit`: clean.
- ESLint per changed file: the same counts as HEAD (DemoGetStarted 6, DemoWalkthrough 5, proxy 1, order page 42; all other changed and new files 0).

## 10. Database

**Migration `supabase/migrations/20261181_demo_email.sql` — applied.** It was run with `scripts/db-migrate.cjs` before the force-quit and re-checked on resume:

```sql
select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'demo_sessions' and column_name = 'expiry_reminder_sent_at';
-- → expiry_reminder_sent_at, timestamp with time zone
select pg_get_constraintdef(oid) as def from pg_constraint where conname = 'demo_events_event_check';
-- → CHECK (event = ANY (… 'email_given', 'email_building', 'email_ready_screen', 'expiry_reminder_sent'))
```

The migration:

```sql
begin;

alter table public.demo_sessions
  add column if not exists expiry_reminder_sent_at timestamptz;

alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent', 'question_sent', 'email_given',
                   'email_building', 'email_ready_screen', 'expiry_reminder_sent'));

commit;
```

**Other writes:** only those in §9.1 and §9.3, all on `demo-%` trucks. The pop-up runs built five demo trucks through the normal demo route. No live or trading truck was touched.

## 11. Commits (batch-2, not pushed)
- `1c2b02de`: migration 20261181
- `7275bb9f`: live check scripts and the read-only rescan; plain-number fixtures
- `6a345f11`: the code (Parts 0–5), messages, the offline harness, demo-2 re-pins, harnesses.json
- `158765d8`: reference manual V17.10
- this report (the next commit)

Not committed: the unrelated untracked `docs/demo-origin-report.md` and `docs/gemini-claims-check-report.md`.

## 12. Open items (manual V17.10, items 125–133) — decisions for Dominic
- **125:** a moved demo carried into another currency brings its printed numbers. Use 0 when the currencies differ?
- **126:** save-email starts the founder email only from the pop-up (`source`); DemoGetStarted's save path still doesn't.
- **127:** the reminder also reaches 7-day demos with an end-of-demo email (around day 4). Narrow it to 14-day demos?
- **128:** the sign-up pre-fill is same-browser only (by design: the slug is public).
- **129:** the ready screen keeps its ×; closing it without an email loses the link. Hide it?
- **130:** the reader's prompt still lists "FCFA" as a bare franc (harmless).
- **131:** the new English waits for the translator run ("In Allemagne?" on `/fr` until then).
- **132:** harness bundles can't format ICU arguments; no effect in the app.
- **133:** after the deploy, check on Vercel that country pages still come from the CDN cache when the proxy adds `hg_ipc`.

## Undo (only if Dominic asks)

**Migration 20261181:**
```sql
begin;
delete from public.demo_events where event in ('email_building', 'email_ready_screen', 'expiry_reminder_sent');
alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent', 'question_sent', 'email_given'));
alter table public.demo_sessions drop column if exists expiry_reminder_sent_at;
commit;
```
(Also remove `20261181_demo_email.sql` from the migrations log table, if it should be re-runnable.)

**Part 0.5:** nothing to undo (no demo changed).

**Test writes (demo rows only).** These aren't needed for anything; the demos expire on their own.
```sql
-- §9.1 quieten: back to "not yet sent"
update public.demo_sessions set followup_sent_at = null, expiry_reminder_sent_at = null
 where truck_id in ('demo-yj1z45cb873yrtq5jxtnpqnsgs', 'demo-nvgsbbq2xwghvg6mj65fah9hr9');
-- §9.3 reminder demo: remove the test address and the mark (its old expires_at was not kept; it now expires 25 Dec)
update public.demo_sessions set visitor_email = null, email_given_at = null, expiry_reminder_sent_at = null
 where truck_id = 'demo-gpdm210da2jfkre6nn6avd6c0k';
delete from public.demo_events where demo_id = 'demo-gpdm210da2jfkre6nn6avd6c0k' and event = 'expiry_reminder_sent';
```
Careful: un-quietening the two `@example.com` demos lets the hourly sweep send to those addresses. example.com doesn't receive mail, but Brevo would count the sends.
