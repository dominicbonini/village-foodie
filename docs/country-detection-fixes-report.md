# country-detection-fixes — report

23 December 2026 · branch `batch-2` · not pushed, not deployed · no migration

## 1. Summary
- **134 done.** Rule c (IP country ≠ page) no longer fires when three things hold:
  - the device time zone belongs to exactly one switched-on country;
  - that country is the page's;
  - the zone is 3+ hours from every zone of the IP country.

  So an NC device on `/nc` behind a French IP sees no strip. With a Paris clock it still sees "In France?". Everything else in the rule order is unchanged.
- **135 done.** The demo's country uses the signup guess's exception. When the page's country was chosen and the IP country equals it, a device zone in exactly one other switched-on country 3+ hours away builds the demo there. Example: from `/fr`, with a FR IP and a Pacific/Noumea clock, the visitor gets an NC demo. The menu-currency rule still decides after that. The zone is recorded in `country_signals` as before.
- **139 done.** The zone map is now sent once per country page, in the `<head>`, before first paint. It is no longer an attribute, which had also been copied into the RSC payload. `/nc`'s HTML went from 830,936 to 826,237 bytes in dev (−4,699).
- **One change beyond the list (flagged, §2):** the signup guess also applies 134's rule. Without it, item 135 would have flipped an NC visitor's signup pre-fill from NC to France.
- All browser checks passed. The two test demos were built, checked and deleted.
- The related harnesses show no new failures.
- The manual is now V17.13: 134, 135 and 139 are done, and open item 142 is new.
- The commits are on `batch-2`.

**Garbled or contradicting spans:** none found in the brief.

## 2. The decision I made (flag): the signup guess follows 134's rule
- **Before:** an NC visitor (French IP, Noumea clock) building from `/fr` got a **French** demo. At signup the demo country (FR) equalled the IP (FR), so the time-zone exception pre-filled **NC**.
- **After item 135 alone:** the demo becomes **NC**. At signup the demo country (NC) ≠ the IP (FR), and the guess's rule "IP ≠ page → IP" would pre-fill **France**. That is the opposite of the goal.
- **So** `guessSignupCountry` now also applies 134's rule. When the IP country differs from the page's or demo's country, but the device zone's one country is that country and 3+ hours from the IP country, the guess is the page's or demo's country (`by: 'timezone'`).
- **Result:** the strip, the demo and the signup now agree. With a Paris clock, or within 3 hours, the IP still wins as before.
- **Undo, if you'd rather not have it:** delete the `else if (… timezoneKeepsPage …)` branch in `lib/signup-countries.ts`.

## 3. What changed (code)
| File | Change |
|---|---|
| `lib/timezone-country.ts` | `timezoneKeepsPage({ zone, page, ip, rows })`, the 134 rule (pure; uses the same map and the 3-hour test) |
| `components/public/landing/LocationBanner.tsx` | Rule c's exception in the inline ES5 script; reads the map from `self.__hgz`, deriving the one-country zones and the page's and IP country's zones; `data-z` / `data-hz` removed; `locationBannerZoneText` (every switched-on country → all its zones) |
| `components/public/landing/LocationZones.tsx` (new) | A client component that renders nothing. During the server render it inserts `<script>self.__hgz="…"</script>` into the `<head>` **once**, through Next's `useServerInsertedHTML`. That route is HTML only and never in the RSC payload (CSS-in-JS uses it for style tags). |
| `lib/location-zones-handoff.ts` (new) | Passes the map text from the strip (server component) to LocationZones (HTML render) under a short hash key. Uses one process-wide slot on `globalThis` (the two renders load modules separately) and keeps the last 8 maps. The client component's props carry only the key (`"k":"55aa8738-41y"`). |
| `lib/visitor-country.ts` | `visitorCountryCodeOf(req, { pageCountry, timezone })`, the 135 exception after the normal pick |
| `app/api/demo/route.ts` | Passes the zone the pop-up sends (`deviceZone`) |
| `lib/signup-countries.ts` | 134's rule in the guess (§2) |

There are no wording, layout or schema changes. The pop-ups already sent the zone (country-detection).

**Why `<head>` and not an external file:** a cached `.js` file would also send the map once. But it would be a render-blocking request on every first visit, and Lighthouse flags those. The `<head>` script costs no request, and it is parsed before the strip, so the map is ready before first paint.

**If the map is ever missing,** there is no script and the strip has no time-zone opinion. Rule c works exactly as before; rule d and the 134 exception stay silent. It never throws.

## 4. Item 139 — the size, measured
`curl` of `/nc` (FR IP) on the dev server, before and after:

| | before | after |
|---|---|---|
| HTML bytes | 830,936 | 826,237 (**−4,699**) |
| `Pacific/Noumea` occurrences | 4 (`data-z` + `data-hz`, each in the HTML **and** the payload) | 1 (the `<head>` script) |
| `Europe/Paris` occurrences | 2 | 1 |
| strip `data-z` / `data-hz` | 5,263 + 24 bytes | gone |
| payload text chunk holding the map (`562:T1486,…`) | 5,254 bytes + header | gone |
| `<head>` map script | — | 5,284 bytes (at byte 22,296; `</head>` at 27,572; strip at 31,149) |

How the −4,699 adds up:
- **HTML side:** the 5,287-byte attributes were replaced by the 5,284-byte script, a difference of ≈0. The script lists every switched-on country with all its zones, because 134 needs the IP country's zones, so it is the same size as the old one-country map.
- **Payload side:** the 5.3 KB copy is gone. In its place is the new component's client reference, ≈0.6 KB in dev, where module paths are long. In production the reference is a short id, so the saving will be closer to the full 5.3 KB.
- **Check:** with the attributes and the script stripped from both files, the difference is 4,694 bytes, all of it in the payload.

**Cache:** `/uk`'s HTML is byte-identical for FR, NC and GB IPs: md5 `2b5fb0f8…` for all three, with dev's per-response `__next_r` masked. The only per-visitor part is the proxy's `Set-Cookie: hg_ipc` on a mismatch, as before.

## 5. Checks (localhost, `http://hatchgrab.localhost:3000`, one headless browser, closed after each run)
`node scripts/_country-detection-live.cjs fixes`:

| Visitor | Strip | Ping | Map |
|---|---|---|---|
| `/nc`, FR IP, Pacific/Noumea | **none** (hidden) | none | `self.__hgz` 5,254 chars, 1 script, in `<head>`, no `data-z` |
| `/nc`, FR IP, Europe/Paris (134 guard) | "In France?" → `/fr` | `{NC→FR, rule c}` | same |
| `/fr`, FR IP, Pacific/Noumea (unchanged) | "In Nouvelle-Calédonie?" → `/nc` | `{FR→NC, rule d}` | same |
| `/uk`, FR IP, Europe/London (unchanged) | "In France?" → `/fr` | `{GB→FR, rule c}` | same |

- In every case: no console errors and no hydration warnings. `hg_ipc=FR` is a session cookie on `/nc` and `/uk`, and absent on `/fr`.
- The strip's words are unchanged. On `/fr` it shows "In Nouvelle-Calédonie?", as in the country-detection report.

### 5.1 Demo builds, signals, then deleted
`npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_country-detection-live.cjs demo` built two sample-menu demos through the upload pop-up. Each sent its zone.

```sql
select t.id, t.slug, t.country, g.kind, g.page_country, g.ip_country, g.chosen_country, g.device_timezone, g.timezone_country, g.accept_language, g.guessed_country, g.country_used, g.changed_country, g.demo_id from public.trucks t left join public.country_signals g on g.truck_id = t.id where t.slug = any($1) and t.id like 'demo-%' order by g.created_at;
-- $1 = {demo-weaw233ej53ejpepkszya8g144, demo-6jtrrx0h34dyak03mk97scbqb1}
```
| Demo | Built in | page | IP | chosen | zone | zone's country | Accept-Language | country_used |
|---|---|---|---|---|---|---|---|---|
| demo-1tc1mpb3kq0mpdw5p07aefrf9b (from `/fr`, FR IP, Pacific/Noumea) | **NC** | FR | FR | — | Pacific/Noumea | NC | en-GB | NC |
| demo-gw5cfany0gq4gr6v56db9q8c6t (from `/uk`, GB IP, Europe/Paris) | **GB** | GB | GB | — | Europe/Paris | FR | en-GB | GB |

The signup pre-fill on each demo was checked through the route the wizard's hook calls, because the wizard isn't offered locally (open item 141). The run looked up each demo's country first:
```sql
select t.country from public.trucks t where t.slug = $1 and t.id like 'demo-%';
```
| | Request | Pre-filled |
|---|---|---|
| NC demo, FR IP, Pacific/Noumea | `/api/setup/countries?tz=Pacific%2FNoumea&page=NC` | **NC** (134's rule, §2) |
| GB demo, GB IP, Europe/Paris | `?tz=Europe%2FParis&page=GB` | GB |
| GB demo, GB IP, Europe/London | `?tz=Europe%2FLondon&page=GB` | GB |

`/api/demo/walkthrough` POSTs were blocked, so nothing was emailed.

**Deleted** with `… _country-detection-live.cjs delete <ids>`, first as a dry run, then with `--apply`. The deletion used the sweep's own calls: `deleteDemoMenuFiles` and `deleteTruckCascade`, which cascades `country_signals`. The guard showed both rows unclaimed, landing-built and created today, with 1 signal each and 2 / 3 events:
```sql
select s.truck_id, t.name, t.country, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing,
  (select count(*) from public.country_signals g where g.truck_id = s.truck_id)::int as signals,
  (select count(*) from public.demo_events e where e.demo_id = s.truck_id)::int as events
from public.demo_sessions s join public.trucks t on t.id = s.truck_id where s.truck_id = any($1) and s.truck_id like 'demo-%' order by s.created_at;
-- $1 = {demo-1tc1mpb3kq0mpdw5p07aefrf9b, demo-gw5cfany0gq4gr6v56db9q8c6t}
```
```sql
delete from public.demo_events where demo_id = any($1) and demo_id like 'demo-%';   -- 5 rows
```
```sql
select (select count(*) from public.trucks where id = any($1))::int as trucks, (select count(*) from public.demo_sessions where truck_id = any($1))::int as sessions,
  (select count(*) from public.country_signals where truck_id = any($1))::int as signals, (select count(*) from public.demo_events where demo_id = any($1))::int as events,
  (select count(*) from storage.objects where bucket_id = 'demo-menus' and split_part(name, '/', 1) = any($1))::int as files;
-- {"trucks":0,"sessions":0,"signals":0,"events":0,"files":0}
```
An independent MCP check found no rows left: `select kind, count(*) from public.country_signals group by kind;`.

One other read-only query ran this session (MCP), sizing the map:
```sql
select count(*) as countries, sum(cardinality(timezones)) as zones, sum((select sum(length(z)+1) from unnest(timezones) z)) as chars, max(cardinality(timezones)) as max_zones, (select string_agg(country_code||':'||cardinality(timezones), ' ' order by cardinality(timezones) desc) from (select * from public.country_settings where enabled order by cardinality(timezones) desc limit 8) t) as biggest from public.country_settings where enabled;
-- 210 countries, 286 zones, 4,625 chars; BR 14, AR 12, CA 10, KZ 7, AU 7, US 7, ID 4, CL 4
```

## 6. Harnesses (one at a time)
| Harness | Result | vs before |
|---|---|---|
| `country-detection.cjs` | **75 / 0** (new section 9: 18 checks for 134, 135 and 139, incl. the ES5 rule c exception against `timezoneKeepsPage` over 6 pages × 5 IP countries × 12 zones, and `visitorCountryCodeOf` with stubbed settings) | was 57/0 |
| `demo-email.cjs` | **60 / 0** (one re-pin: the demo call now passes the zone) | same |
| demo-claim-2 | 65 / 0 | same |
| demo-currency | 53 / 0 | same |
| menu-import-pages-1 | 72 / 0 | — |
| seo-wording / seo-wording-2 / website-content-v3 / world-countries-5 | 28/0 · 43/0 · 43/0 · 31/0 | same |
| demo-2 | 186 / 4 | identical failing lines to HEAD (pre-existing) |
| signup-country | 61 of 63 passed (2 failed) | identical failing lines (pre-existing) |
| us-polish-batch | 39 / 7 | identical (pre-existing) |
| legal-languages-1 | 211 / 197 | identical (pre-existing) |
| marketing-country-parity | 106 of 145 passed | identical (pre-existing) |
| event-types, copy-truth-1, phone-parity | fail as before | identical failing lines; event-types differs only by a temp-folder path |

- **New failures: none.** "Identical" means the failing lines matched the HEAD runs from the country-detection workstream, with time stamps and paths normalised.
- **Kit:** `scripts/_render-kit.cjs`'s `next/navigation` stand-in gained a no-op `useServerInsertedHTML`. Without it, every harness that bundles the strip failed to build; demo-email was the first to show it.
- **Other checks:**
  - `tsc --noEmit` is clean.
  - `eslint` on the changed files shows only the kit's existing `require()` errors (7, all pre-existing lines).
  - The screenshot harnesses (landing-page-2/5-screens, site-look-1-screens, signup-landing-screenshots) need a browser and were not run.

## 7. Manual, commits
- **`docs/reference-manual.md` is now V17.13:**
  - Open items 134, 135 and 139 are marked done.
  - New item 142: after the deploy, view the source of `/nc` and find exactly one `self.__hgz` script in `<head>`. A production build wasn't run here, and the `<head>` hand-over relies on the server render and the HTML render running in the same process.
  - The "Country detection" section is updated.
  - New changelog entry V17.13.
- **Commits on `batch-2` (not pushed):**
  - `685e41a4`: the code and harnesses.
  - `bb9ca1cf`: manual V17.13.
  - A final commit holds this report and open item 142.
- **Processes:** I started the dev server (`next dev -p 3000`, none was running) and stopped it at the end. One browser was used at a time, closed after each run. No Chromium, puppeteer or node process of mine is still running, and port 3000 is free.

## 8. Open items
- **142 (new):** after the deploy, confirm the `<head>` zone map on `/nc` and on one statically built page.
- **Still open from before:** 133 (Vercel cache and the `hg_ipc` cookie), 136 (privacy wording), 137 (country menu), 138 (NC copy), 140 (no IP header locally), 141 (the wizard after the deploy).

## 9. Undo (only if Dominic asks)
- Revert `685e41a4` (code) and `bb9ca1cf` plus the report commit (docs). There is no migration and no data to undo.
- To drop only the signup-guess extension (§2), remove its `else if` branch in `lib/signup-countries.ts`.
