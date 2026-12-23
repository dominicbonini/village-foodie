# country-detection — build report

23 December 2026 · branch `batch-2` (committed, not pushed, not deployed) · reference manual **V17.12** · migration **20261182** run

## 1. Summary

- **The goal:** a New Caledonian visitor on a French IP is now offered their own page. On `/fr`, a device in `Pacific/Noumea` sees "In Nouvelle-Calédonie? See local prices →". One click sets `hg_country=NC` and opens `/nc`, and the strip stays away after that. A visitor in Paris, or in the UK with a Paris clock (1 hour), sees nothing.
- **The time zone as a second opinion** (`lib/timezone-country.ts`):
  - The map comes from `country_settings.timezones` of the switched-on countries. There is no hand-kept list.
  - A zone counts only when exactly one switched-on country lists it.
  - It "points elsewhere" only when it is 3+ hours from every zone of the country it is compared with.
- **The strip's rule** is now a → e as the brief ordered:
  - a: an explicit choice (`hg_country`) → none;
  - b: closed in the last 90 days → none;
  - c: the IP country (as before);
  - d: the time zone;
  - e: nothing.
  Its wording is unchanged. "See local prices" sets `hg_country` as the country menu does, and × only records the dismissal (90 days).
- **The signup's pre-filled country** follows the same exception. When the IP country equals the page's or demo's country but the device zone points 3+ hours to one other switched-on country, that country is pre-filled. It is still editable and the wording is unchanged.
- **Privacy:** `hg_ipc` is now a **session cookie**. It is set only when the IP country differs from the page's, holds just the code, and is cleared when they match. The time zone is read in the browser and stored nowhere. The cached HTML is the same for everyone: three visitors in three countries got the same bytes, and each saw only their own strip.
- **What was seen** is recorded in a new table, `public.country_signals`, for each demo build and signup. It holds country codes, the zone and the first Accept-Language entry, and never an IP address. A demo's row goes with the demo; signup rows are kept 12 months. Admin › Demos shows them on hover over the country.
- Each time the strip is shown, one log line records the rule (c or d).
- **Checks:** every Step 5 check passes. No layout shift, nothing covered. The new harness passes 57/57. Of 49 related harnesses, **none fails where it passes at HEAD** (§10). The two test demos were deleted.

## 2. Flags (read first)

- **Garbled spans:** none.
- **Contradictions:** none inside the brief, so I did not stop. Two points touch it:
  - **Undo SQL in the manual.** The brief asks the manual to include undo SQL. My standing rule keeps undo SQL out of chat and in the report under "Undo (only if Dominic asks)". I followed both: the manual's V17.12 entry and §13 here carry it under that heading, and chat does not.
  - **"In New Caledonia?"** On `/fr` the strip names the country in the page's language: "In Nouvelle-Calédonie?". The question itself stays English until the translator run (open item 131).
- **Which privacy option I used: the session cookie, not "no cookie".** The strip must decide before first paint, and the cached HTML must be identical for everyone.
  - A cookie-free request for the IP country would either block every visitor's first paint until it answers, or show the strip after paint, which pushes the page down (a layout shift).
  - So `hg_ipc` stays, but as the brief's fallback: a session cookie (no Max-Age/Expires), set only on a mismatch, holding just the code, and cleared on a match.
  - Most visitors (on their own country's page) store nothing.
- **Rule c can point a visitor away from their own page (open item 134, a decision for you).** An NC visitor on a French IP who lands on `/nc` straight from a search sees "In France?". This is rule c, which comes before the time zone as ordered.
  - Arriving through the strip's own link is fine, because it sets `hg_country`.
  - **Recommended:** skip rule c when the device zone belongs to the page's country and is 3+ hours from the IP country. It is a one-line change. I did not make it, because it changes the order you gave.
- **The demo's own country does not use the time zone (open item 135).** Only the strip and the signup guess do, as briefed. An NC visitor on a French IP who builds from `/fr` gets a French demo, and then NC is pre-filled at signup.
- **/setup's "page/demo country"** (the brief names /setup as a caller). The /setup page knows no page. So it sends `ctx=setup`, and the countries route uses the signed-in operator's claimed demo's country, the same pick the menu carry uses. With no claimed demo, the guess is exactly as before (IP → GB).
- **Dev server.** None was running, so I started one on port 3000 in this tree (the brief's rule). The previous session ended mid-run and stopped it; I restarted the same one, and stopped it at the end. One headless browser at a time throughout.
  - The browser checks run on `http://hatchgrab.localhost:3000`. Next allows `*.localhost` without editing `next.config.ts`, and the proxy still sees a HatchGrab host.
  - The first runs on the `nip.io` name could not hydrate, because Next blocked its HMR socket. The pre-paint strip checks passed there too, but I re-ran every check on the hydrated host. The results below are from that host.
- **The signup wizard is not offered on localhost** (public signup off, not an admin). So the pre-fill was read through the exact request the wizard's hook makes, and the hook's request is pinned by the harness. Open item 141 asks for one admin check after the deploy.
- **Nothing was emailed.** No build was given an email. The signup check blocks every email-sending or account-creating request; one `/api/demo/walkthrough` count was blocked.

## 3. Step 1 — audit (read-only)

### 3.1 How a visitor reaches a page, and which country they get

| Way in | Country | Why |
|---|---|---|
| Router paths (`/`, `/landing`, `/features`, `/compare`, `/faq`, `/product-information`, the unlisted preview) | `?country` → `hg_country` → `x-vercel-ip-country` → GB, switched-on countries with a page | `proxy.ts` 302s to the country page (`marketingRedirect`). A `?country` that chose is kept in `hg_country`. **Unchanged.** |
| A country page (`/fr`, `/nc/features`, …) | the address's country, always | `resolveCountryAddress`: no cookie or IP is read, so the page is the same for everyone. Never redirected, except a switched-off country → its GB page. **Unchanged.** |
| `hg_country` | an explicit choice | Set by the country menu (`CountryMenu.tsx`: a year, lax), by a router `?country`, and now by the strip's "See local prices". Never cleared by code. The menu's choice does set it. |
| The location strip | suggests the IP country (c) or, new, the time zone's (d) | `LocationBanner.tsx` + `hg_ipc` (§4). |
| The demo build (`/api/demo`) | page country (sent by the pop-up) → `?country` → `hg_country` → IP → GB; then the menu's currency may move it | `visitorCountryCodeOf(req, { pageCountry })`, then `lib/menu-currency.ts`. **Unchanged** (see open item 135). |
| Signup's "Where's your truck based?" | was IP (switched on) → GB | `guessSignupCountry`, now with the time-zone exception (§6). Pre-filled, editable. |
| The account pages (`/signup`, `/login`, …) | their language: `?lang` → `?country` → `hg_country` → IP | `proxy.ts` AUTH_LANG_PATHS. Unchanged. |

**Gaps found:**
1. **Before:** nothing ever looked beyond the IP. A French-geolocated NC visitor got `/fr` from the router, a French demo and a French signup guess, and the strip could not help, because IP = page. **Now:** the strip (d) and the signup guess follow the zone.
2. **Before:** `hg_ipc` was kept 30 days on every visit to a country page, including a visitor's own country. **Now:** a session cookie, set only on a mismatch.
3. Rule c on a page the visitor really belongs to (open item 134).
4. The demo build does not use the zone (open item 135).
5. The admin's create-truck guess stays IP → GB (no page context). Intended.

### 3.2 The NC page for search engines
Read from the server-rendered HTML (`curl`, no JS):
- `<link rel="alternate" hrefLang="fr-NC" href="https://www.hatchgrab.com/nc"/>` ✓
- `<link rel="canonical" href="https://www.hatchgrab.com/nc"/>`: itself ✓ (the HTML `lang` is the locale, `fr-FR`)
- The sitemap lists `/nc`, `/nc/features`, `/nc/product-information`, the three solution pages, the guide, `/nc/faq` and the legal pages ✓
- In the crawlable HTML:
  - the pricing ("Sans abonnement 0 FCFP · Pro 3 490 FCFP · Illimité 7 990 FCFP par food truck / mois", 0,99 % and the 500 000 FCFP allowance);
  - the plan comparison;
  - the payment paragraph ("vos clients vous paient au moment du retrait…") ✓

### 3.3 NC's real offer vs what `/nc` and `/nc/features` show
```sql
select country_code, name, enabled, timezones, default_timezone, locale, currency from public.country_settings where enabled order by country_code;
select b.country_code, b.payment_model, (select json_agg(json_build_object('plan', p.plan_key, 'offered', p.offered, 'monthly_minor', p.monthly_minor, 'fee_bps', p.fee_bps) order by p.plan_key) from public.plan_prices p where p.country_code = 'NC') as nc_prices from public.country_billing b where b.country_code = 'NC';
```
- **Database:** NC `billed_at_truck`; payg 0 / 99 bps, pro 3 490 / 99 bps, unlimited 7 990 / 0 bps, all offered.
- **Pages:** exactly these three plans, in FCFP, and "customers pay you at pickup; once a month we charge your card". **No plan NC lacks and no online card payment is offered.** ✓
- **Open item 138 (copy, not fixed):** wording that loosely implies paying online:
  - the sample phone's button "Commander avec obligation de paiement" (the French legal order-button words);
  - "proposez des suppléments au moment du paiement";
  - "Ventes, taxes et remboursements".

## 4. Step 2 — the time zone as a second opinion

### 4.1 The map (`lib/timezone-country.ts`, pure, client-safe)
- `uniqueZoneMap(rows)`: zone → country, built from the switched-on countries' `country_settings.timezones`. A zone two countries list is dropped. Today every switched-on zone belongs to one country.
- `zoneOffsetMinutes(zone, at)`: the current UTC offset (`Intl.formatToParts`).
- `isFarFrom(zone, countryZones)`: 3+ hours (`FAR_MINUTES = 180`) from **every** zone of the country. An unknown zone is never far.

| Zone vs country | Winter | Summer | Far? |
|---|---|---|---|
| Europe/Paris vs GB | 1 h | 1 h | no |
| Pacific/Noumea vs FR | 10 h | 9 h | yes |
| Indian/Reunion vs FR | 3 h | 2 h | winter only |
| Pacific/Honolulu vs US | 1 h from Anchorage | | no |

- `timezoneCountryOf(zone, map)`: direct lookup, else by the runtime's canonical names, comparing within the same area only.
  - Node and Chrome report Asia/Kolkata as "Asia/Calcutta"; it still maps to IN.
  - No alias list is kept.
- The same rows reach the page through `VisitorCountry.countryPage.zones` (`resolveCountryAddress`, from the one settings read).

### 4.2 The strip (`components/public/landing/LocationBanner.tsx`)
The inline ES5 script runs before first paint; the first rule that decides wins:
- **a.** `hg_country` set → none.
- **b.** `hg_locbar` (the close time in ms) less than 90 days old → none. The old value "closed" also counts as closed.
- **c.** `hg_ipc` is a switched-on country with a page, ≠ the page's → suggest it.
- **d.** No `hg_ipc` (the IP country is the page's), and the device zone's one country is another switched-on country with a page, 3+ hours from every page zone → suggest it.
- **e.** None. A bot user agent never gets one.

Implementation notes:
- The page carries `data-z` (the one-country zones of countries with a page, ≈5 KB) and `data-hz` (the page's zones). It is the same for everyone.
- For speed, the script checks "3+ hours" first, so a local visitor never walks the map.
- Wording unchanged: "In {country}?" / "See local prices →" / ×.
- **Click:** `hg_country=<code>; path=/; max-age=31536000; samesite=lax`, the country menu's exact cookie (the harness compares the two), then the same page in that country.
- **×:** `hg_locbar=<now>; max-age=7776000` (90 days). It never sets `hg_country`.
- An ES5 copy of the rule lives in the script (it must run with no bundle). The harness checks it against `timezoneSuggestion` over 6 pages × 12 zones.

### 4.3 The IP cookie (`proxy.ts`), privacy and caching

| Request on a country page | Before | Now |
|---|---|---|
| IP = the page's country, no cookie | `hg_ipc` set, 30 days | nothing |
| IP = the page's country, cookie present | (kept / overwritten) | `hg_ipc=; Max-Age=0` (cleared) |
| IP ≠ the page's | set, 30 days | `hg_ipc=FR; Path=/; SameSite=lax`, **no Max-Age/Expires** (session) |
| no IP header | nothing | nothing (cookie left as is) |

- Seen on the dev server with `curl`:
  - FR IP on `/uk` → `set-cookie: hg_ipc=FR; Path=/; SameSite=lax`;
  - GB IP → none;
  - GB IP + an old `hg_ipc=FR` → `hg_ipc=; Path=/; Max-Age=0`.
- The browser lists `hg_ipc` as a session cookie (`session: true, expires: -1`).
- The time zone is read in the browser and stored nowhere except, on a build or a signup, in `country_signals` (§7).
- The dismissal is its own cookie (`hg_locbar`, 90 days).
- No other header is touched. The HTML is unchanged except the two data attributes, which are identical for every visitor.

### 4.4 The signup guess (§6).

## 5. The banner-shown log
`/api/location-banner` (POST, `{page, to, rule}`):
- It logs one line, e.g. `[location-banner] shown rule=d page=FR suggested=NC` (seen in the dev server's log).
- It reads no cookie, header or IP and stores nothing.
- Anything else in the body → 400, not logged.
- The script sends it with `sendBeacon`, once per showing.

## 6. Step 2.5 — the signup guess
`guessSignupCountry(list, ip, { pageCountry, timezone })` in `lib/signup-countries.ts`:
- IP switched on → the IP country. But if IP = page/demo country and the zone's one country is another switched-on country 3+ hours away, the guess is that country (`by: 'timezone'`).
- IP missing or not switched on → GB.

The callers:
- `useSignupCountries` sends `?tz=` and `?page=`.
- DemoGetStarted sends the demo truck's country (`phone.phoneCountry`, always the truck's own).
- `/setup` sends `ctx=setup`; the route then uses the claimed demo's country.
- Admin's create-truck sends neither (unchanged).
- The step, its select, its hint and its wording are untouched.

## 7. Step 3 — what was seen (`public.country_signals`)

Migration **20261182** (committed `908b9806`, then run):
```
npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261182_country_signals.sql
→ applied — one transaction, no error (revalidate: marketing-countries, marketing-plans, marketing-faq refreshed)
```

The file's SQL:
```sql
begin;
create table if not exists public.country_signals (
  id               bigserial primary key,
  kind             text not null check (kind in ('demo_build', 'signup')),
  truck_id         text not null references public.trucks(id) on delete cascade,
  demo_id          text,
  created_at       timestamptz not null default now(),
  page_country     text check (page_country ~ '^[A-Z]{2}$'),
  ip_country       text check (ip_country ~ '^[A-Z]{2}$'),
  chosen_country   text check (chosen_country ~ '^[A-Z]{2}$'),
  device_timezone  text check (char_length(device_timezone) between 1 and 64),
  timezone_country text check (timezone_country ~ '^[A-Z]{2}$'),
  accept_language  text check (char_length(accept_language) between 1 and 35),
  guessed_country  text check (guessed_country ~ '^[A-Z]{2}$'),
  country_used     text check (country_used ~ '^[A-Z]{2}$'),
  changed_country  boolean,
  check (kind = 'signup' or (guessed_country is null and changed_country is null))
);
create index if not exists country_signals_truck_id_idx on public.country_signals (truck_id);
create index if not exists country_signals_demo_id_idx on public.country_signals (demo_id) where demo_id is not null;
create index if not exists country_signals_signup_created_idx on public.country_signals (created_at) where kind = 'signup';
alter table public.country_signals enable row level security;
comment on table public.country_signals is 'country-detection (23 Dec 2026): country signals seen at each demo build and signup — country codes only, never IP addresses. Demo rows cascade with the truck; signup rows purged after 12 months by the demo sweep.';
commit;
```

The check after the run (MCP, read-only):
```sql
select c.relrowsecurity as rls, (select count(*) from pg_policies p where p.tablename='country_signals') as policies, (select string_agg(column_name||':'||data_type, ', ' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='country_signals') as columns, (select confdeltype from pg_constraint where conrelid='public.country_signals'::regclass and contype='f') as fk_on_delete, (select count(*) from public.country_signals) as rows from pg_class c where c.oid='public.country_signals'::regclass;
```
→ RLS on, 0 policies, the 14 columns, FK `on delete cascade`, 0 rows.

Earlier read-only lookups:
```sql
select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and (table_name in ('demo_events') or (table_name='trucks' and column_name in ('id','country')) or (table_name='demo_sessions' and column_name in ('truck_id','claimed_by_operator_id','created_at'))) order by table_name, ordinal_position;
select column_name, data_type from information_schema.columns where table_schema='public' and table_name='demo_sessions' and column_name ilike '%claim%';
select column_name from information_schema.columns where table_schema='public' and table_name='country_settings' and (column_name ilike '%pay%' or column_name ilike '%plan%' or column_name ilike '%card%' or column_name ilike '%stripe%' or column_name ilike '%deliver%' or column_name ilike '%tier%') order by 1;
```

The fields are kept separate:
- **detected:** `ip_country`, `device_timezone`, `timezone_country`, `accept_language` (the first entry);
- **selected:** `page_country`, `chosen_country` (`hg_country`), and for signups `guessed_country` + `changed_country`;
- **business:** `country_used`;
- plus `demo_id` (a signup's claimed demo).

Where the rows come from and how long they stay:
- **Demo build:** `/api/demo`, after the build. The pop-ups (`UploadPopup`, `DemoModalBody`) send `timezone`. `country_used` is the truck's country after any menu-currency move.
- **Signup:** `/api/setup` create_truck. The body's `signals` come from `signupSignalsBody`. `country_used` is the country chosen in the form.
- **Deletion:**
  - A demo row cascades with its truck, so the sweep's delete takes it. This was shown on the two test demos (§9.4).
  - Signup rows older than 12 months go in the hourly sweep's new step 5 (`purgeOldSignupSignals`).
- **Admin › Demos:** the country gets a dotted underline. Hover shows "Demo build — detected: IP … · time zone … · Accept-Language … / selected: page … · chosen … / built in …", plus a "Signup" block (pre-filled, kept/changed, signed up in) when the demo led to one.
- Writes never fail a build or a signup.

## 8. Step 4 — the country menu (report only)
- **Lists every switched-on country:** yes. 210 enabled rows, all with an address (217 segments; the sitemap has 210 country landings), including NC, PF, RE and GP.
- **Same page kept:** yes. Each entry is a real link through `switchCountryPath` (`/fr/features` → `/nc/features`), and the click also writes `hg_country`.
- **Ease of finding** the French territories: they sit in their geographic regions:
  - NC, PF, WF in Asia Pacific;
  - RE, YT in Africa;
  - GP, MQ, GF, BL, MF, PM in Americas.
  The menu opens on the current page's region (Europe on `/fr`), with names in their own language and no search. A visitor from Nouméa on `/fr` has to think to open "Asie-Pacifique".
- **Suggestions (open item 137, not built):**
  - a search box matching English and own-language names plus big cities ("Nouméa", "Papeete", "Saint-Denis");
  - an "Outre-mer" shortcut beside France;
  - open the menu on the IP's or time zone's region instead of the page's.

## 9. Step 5 — checks (localhost, one browser at a time, closed after each)
`scripts/_country-detection-live.cjs` (by hand, excluded from sweeps). Base `http://hatchgrab.localhost:3000`, IP via `x-vercel-ip-country`, zone via `page.emulateTimezone`.

### 9.1 The strip (`banner`)
| Visitor | Strip | Then |
|---|---|---|
| `/fr`, FR IP, Pacific/Noumea | **"In Nouvelle-Calédonie?" → `/nc`**, 44 px; log `rule=d page=FR suggested=NC` | click → landed on **`/nc`**, `hg_country=NC` (a year); no strip on `/nc`, none back on `/fr` |
| `/fr`, FR IP, Europe/Paris | none, no cookie | |
| `/uk`, GB IP, Europe/Paris (1 h) | none, no cookie | |
| `/uk`, GB IP, Europe/London | none, no cookie | |
| `/fr`, FR IP, Noumea, then × | gone | `hg_locbar=<ms>`, 90 days left, **`hg_country` not set**; reload → none; clock +89 days → none; **clock +91 days → back** |
| `/uk`, FR IP (rule c) | "In France?" → `/fr`; log `rule=c` | `hg_ipc=FR` is a **session** cookie |

Console: no errors or hydration warnings on `/uk` (FR IP), `/fr` (Noumea) or `/uk/features` (NC IP, which shows "In New Caledonia?").

### 9.2 Two visitors, one page, one browser (`cache`)
Three contexts in one browser, interleaved A, B, C, A, B on `/uk`:
- A: FR IP, Paris.
- B: NC IP, Noumea.
- C: GB IP, London.

| | A | B | C |
|---|---|---|---|
| Strip | "In France?" → /fr (both visits) | "In New Caledonia?" → /nc (both visits) | none |
| HTML md5 (dev's per-response `__next_r` id masked) | `29f1a535…` | `29f1a535…` | `29f1a535…` |

- Neither saw the other's strip.
- The HTML is the same bytes for all three. The only per-visitor part of the response is the proxy's `Set-Cookie` on a mismatch.
- The production build check from demo-email (V17.10) showed this Set-Cookie leaves Cache-Control, Vary and the cache HIT unchanged. Whether Vercel's CDN does the same is still open item 133.
- No full build was run (memory rule).

### 9.3 Signup guess
| Visitor | Request (as the wizard's hook makes it) | Pre-filled |
|---|---|---|
| FR IP + Pacific/Noumea, on the demo built from `/fr` (demo country FR) | `/api/setup/countries?tz=Pacific%2FNoumea&page=FR` | **NC** |
| GB IP + Europe/Paris, on the demo built from `/uk` | `?tz=Europe%2FParis&page=GB` | **GB** |
| GB IP + Europe/London, same demo | `?tz=Europe%2FLondon&page=GB` | **GB** |

### 9.4 A demo build records the signals; then deleted
Two sample-menu builds through the upload pop-up. Each sent its zone (`Pacific/Noumea`, `Europe/Paris`):
```sql
select t.id, t.slug, t.country, g.kind, g.page_country, g.ip_country, g.chosen_country, g.device_timezone, g.timezone_country, g.accept_language, g.guessed_country, g.country_used, g.changed_country, g.demo_id from public.trucks t left join public.country_signals g on g.truck_id = t.id where t.slug = any($1) and t.id like 'demo-%' order by g.created_at;
-- $1 = {demo-1e95xfz4cbegmw8g962a5hmzzw, demo-jfcg6ez6cv2nq6q0q1wesa8fqm}
```
| Demo | page | IP | chosen | zone | zone's country | Accept-Language | built in |
|---|---|---|---|---|---|---|---|
| demo-7kznxxkz0gkkm3qambjkztvv7b (from /fr) | FR | FR | — | Pacific/Noumea | NC | en-GB (headless Chrome's) | FR |
| demo-15p126aex7x73aqfpvfx7nqcec (from /uk) | GB | GB | — | Europe/Paris | FR | en-GB | GB |

Both were deleted with the sweep's own calls: `deleteDemoMenuFiles` and `deleteTruckCascade`, which cascades `country_signals`. The run was `scripts/_country-detection-live.cjs delete <ids>`, first as a dry run, then with `--apply`. Guard (both rows unclaimed, landing-built, created today; 1 signal, 2 events each):
```sql
select s.truck_id, t.name, t.country, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing,
  (select count(*) from public.country_signals g where g.truck_id = s.truck_id)::int as signals,
  (select count(*) from public.demo_events e where e.demo_id = s.truck_id)::int as events
from public.demo_sessions s join public.trucks t on t.id = s.truck_id where s.truck_id = any($1) and s.truck_id like 'demo-%' order by s.created_at;
-- $1 = {demo-7kznxxkz0gkkm3qambjkztvv7b, demo-15p126aex7x73aqfpvfx7nqcec}
```
Then the funnel rows of those two ids (`demo_events` has no FK). 4 rows were deleted:
```sql
delete from public.demo_events where demo_id = any($1) and demo_id like 'demo-%';
```
Verify: every count is 0.
```sql
select (select count(*) from public.trucks where id = any($1))::int as trucks, (select count(*) from public.demo_sessions where truck_id = any($1))::int as sessions,
  (select count(*) from public.country_signals where truck_id = any($1))::int as signals, (select count(*) from public.demo_events where demo_id = any($1))::int as events,
  (select count(*) from storage.objects where bucket_id = 'demo-menus' and split_part(name, '/', 1) = any($1))::int as files;
```
An independent MCP check afterwards found no rows: `select kind, count(*) from public.country_signals group by kind;`. Two unnamed `build_started` counts (demo_id null, logged before a truck exists) stay, as for every build.

### 9.5 Layout (UK page only)
| | Strip | Header top | Overlap | Link / × reachable | CLS | After 900 px scroll |
|---|---|---|---|---|---|---|
| 390, FR IP | shown, 72 px (stacked) | 72 | none | yes / yes | **0** | header sticky at 0, CLS 0 |
| 390, GB IP | hidden | 0 | — | — | **0** | sticky at 0 |
| 1280, FR IP | shown, 44 px | 44 | none | yes / yes | **0** | sticky at 0 |
| 1280, GB IP | hidden | 0 | — | — | **0** | sticky at 0 |

- There is no horizontal overflow (page width = viewport).
- The screenshots (scratch, not committed) show the strip above the header and nothing covered.

## 10. Step 5.6 — related harnesses, one at a time

Method:
- Each harness was run alone, one after another (never in parallel).
- Every harness that failed here was re-run, also one at a time, in an APFS clone of HEAD with my changes stashed. That clone was deleted afterwards.
- Failing lines were compared, not just counts.

**New / touched:**
| Harness | Now |
|---|---|
| `country-detection.cjs` (new) | **57 / 0** |
| `demo-email.cjs` (two re-pins: × is now 90 days; the proxy's session cookie) | **60 / 0** |

**Pass here:**
- compare-cache-1, legacy-pricing-imports, private-events, outreach-reply-attach
- email-sender-1 46/0, demo-claim-2 65/0, world-countries-5 31/0, app-fixes-1 49/0, inbox-2 46/0, till-pack-1 64/0
- emails-i18n-1 510/0, seo-wording 28/0, seo-wording-2 43/0, website-content-v3 43/0, demo-currency 53/0
- till-pack-4 56/0. Before the commit it was 55/1, because its "pack files only" check counted my uncommitted files; it was re-run after the commit.

**Fail here AND identically at HEAD (pre-existing; not new):**
| Harness | Result (passed/failed) |
|---|---|
| plan-features-config | 69/13 |
| seo-fixes | 82/5 |
| marketing-country-parity | 106/145 |
| signup-country | 61/63 |
| us-polish-batch | 39/7 |
| canada-1 | 49/36 |
| canada-2 | 29/4 |
| about-page | 52/6 |
| languages-1 | 88/3 |
| demo-2 | 186/4 |
| language-phase-1e | 1011/63 |
| compare-de-1 | 71/20 |
| paperwork-1 | 110/5 |
| reviews-weather-1 | 75/4 |
| perf-1 | 45/5 |
| cwv-1 | 26/1 |
| legal-languages-1 | 211/197 |
| seo-geo-2 | 77/12 |
| tidy-1 | 89/1 |
| enquiries-backend-1 | 95/10 |
| inbox-1 | 163/1 |
| france-records-1 | 58/2 |
| brand-register | 40/1 |
| plans-data-model, event-types, phone-parity, copy-truth-1 | same failures |
| loyalty-1, cwv-2, costs-accounts-1 | same `_lp-till-pack-2` load error |
| contact-1 | same `git show 7bc53b81` error |

- The failing-line diffs showed only noise:
  - phone-parity paths;
  - language-phase-1e timing;
  - the protected-path totals in passing lines of enquiries-backend-1 / inbox-1 (431→435 and 472→476, from the four new files).
- language-phase-1e-tidy improved: 110 → 106 mismatched views.
- No harness run modified a tracked file.

**Other checks:**
- `tsc --noEmit` is clean.
- `eslint` finds 8 problems (5 errors, 3 warnings), the same as HEAD. All are pre-existing; the only difference is that one line number in DemosTab moved.

## 11. Step 5.7 — manual, commits
- **Manual:** `docs/reference-manual.md` is now **V17.12**:
  - a new section "# Country detection (V17.12)";
  - the strip bullet in "Demo email and the location strip (V17.10)" now points to the new section;
  - Open item 133 updated and 134–141 added;
  - a V17.12 changelog entry with its own "Undo (only if Dominic asks)".
- **Commits on `batch-2` (not pushed, not deployed):**
  - `908b9806`: migration 20261182 (`public.country_signals`).
  - `1389719b`: the code, the new harness and the live script, and the demo-email re-pins.
  - `8cbf13ba`: reference manual V17.12.
  - A final commit holds this report and the live script's default host (`hatchgrab.localhost`).
- Not committed (unrelated): `docs/demo-origin-report.md`, `docs/gemini-claims-check-report.md`.
- **Processes:** the dev server this workstream started (`next dev -p 3000`, after the earlier session's server stopped) was stopped at the end. No browser or other process was left running.

## 12. Open items (manual V17.12)
- **133 (updated):** after the deploy, check the (now session, mismatch-only) `hg_ipc` cookie with Vercel's cache.
- **134:** rule c on the visitor's own page. **Decision:** skip c when the zone belongs to the page's country? Recommended yes.
- **135:** the demo's country ignores the time zone. **Decision:** apply the signup's exception there too?
- **136:** whether the privacy policy should mention `country_signals` (zone, Accept-Language, country codes; 12 months for signups).
- **137:** country menu: search by name or city, an "Outre-mer" shortcut, open on the visitor's region.
- **138:** NC copy: loose payment wording on a billed-at-truck page.
- **139:** the ≈5 KB zone map appears twice per country page (element + RSC payload).
- **140:** no IP header (localhost) is read as "IP = page".
- **141:** after the deploy, an admin opens the demo signup from `/fr` with a Noumea clock and sees NC pre-filled.

## 13. Undo (only if Dominic asks)
1. Revert the code commit (listed in §11) on `batch-2`.
2. Drop the table through a new committed migration file, run with `scripts/db-migrate.cjs`. It holds only diagnosis rows, and nothing else references it:
```sql
begin;
drop table if exists public.country_signals;
commit;
```
3. The cookie change needs no data undo: session `hg_ipc` cookies end with the browser session, and `hg_locbar` values are plain timestamps.
