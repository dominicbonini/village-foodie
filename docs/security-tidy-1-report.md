# security-tidy-1 — geocode lock + link messages

**Date:** 29 December 2026 · **Branch:** batch-2. Local main was fast-forwarded to it. **Not pushed, not deployed.**
**Commits:** 2dee4805 (code and words) · d94593bf (checks) · this report.
**Database:** no migration and no row changes.
**Live trucks:** not touched. Every check runs on in-memory copies, with Gemini stubbed; Gemini was never called.
**Garbled or contradictory instructions:** none found.

---

## 1. Who calls /api/manage/geocode (step 1a)

There is only **one caller**: Manage, `app/(app)/manage/[token]/page.tsx`. Its `geocodeLocation()` is used in four places:

| Where in Manage | When it asks |
|---|---|
| Setup wizard's schedule step (`schedSaveExtracted`) | once per imported event with a town or postcode |
| Schedule › edit / add an event | once per save |
| Schedule › save imported events | once per event with a town or postcode |
| Regular pitches (the `geocode` prop handed to `components/manage/RegularPitches.tsx`) | once per pitch saved |

No other caller has to lose access:
- Nothing in the demo, sign-up, dashboard, kitchen screen or scripts calls this route.
- `lib/delivery/geo.ts` uses Google's own geocoding, not this route.
- Every caller already holds a Manage link, so there was nothing to stop for.

---

## 2. The geocode lock (steps 1b, 1c)

**The route:** `app/api/manage/geocode/route.ts`. It runs these steps in order:

1. **Hard link check, whatever `AUTH_MODE` says.** The request must carry `token` and it must be a truck's current `dashboard_token`. Otherwise the answer is **401** with the code `link_invalid` (see §3). This covers:
   - no link;
   - a link that is not a string;
   - an empty body;
   - an unknown link.

   Before this change, any of these got a free `{lat:null,lng:null}`, and any request with a town or postcode called Gemini.
2. **`requireMember(…, 'geocode', { route: '/api/manage/geocode', group: 'group1' })`**, as process-schedule and verify-schedule-url do. It runs in log mode today.
3. **No town and no postcode:** `{lat:null,lng:null}`, as before. No Gemini call.
4. **Cache:** a repeat address is answered from Upstash. It costs no Gemini call and does not count against the limit.
5. **Daily limit:** if the truck has used its 300 lookups today, the answer is a polite **429**:
   - `{ error, lat: null, lng: null, code: 'geocode_limit', params: { limit: 300 } }`
   - The words are in the truck's language: "You've reached today's limit of 300 address lookups. Events still save without a map pin — try again tomorrow."
   - Manage already treats `lat: null` as "no pin" and saves the event anyway, so nothing breaks.
6. **Gemini call**, unchanged: the same prompt and the same 10-second cap. A found pin is then stored in the cache.

**Manage now sends the link and the app's sign-in.** `geocodeLocation(token, …)` takes the link as its first argument and sends it through `staffFetch`. All four calls pass `token`.

### Why 300 a day

- Manage asks **once per event saved or imported, and once per pitch saved**.
- A whole season's schedule import is rarely more than about 100 events.
- Repeat venues (the same pub every Friday) come from the cache and are not counted.
- So 300 covers several full imports and edits in one day, which is far above what a real truck does.
- It is still low enough that a leaked link cannot run up a real bill: at most 300 Gemini Flash calls per truck per day.

How it is built:
- A new tier in `lib/ratelimit.ts`: `geocodeRatelimit = Ratelimit.fixedWindow(300, '1 d')`, with the prefix `hg_rl_geocode`. The key is `geocode:<truck id>`, so one truck can never use up another's lookups. The window follows UTC days.
- `GEOCODE_DAILY_LIMIT = 300` is exported for the message.

### The cache

- `lib/geocode-cache.ts` stores pins in Upstash Redis (the same `Redis.fromEnv()` the limiter uses).
- The key is `hg_geo:` plus a 40-character SHA-256 hash of the exact query, trimmed and lower-cased. So no address is kept as a key.
- Pins are kept for 30 days. Only a **found** pin is stored; a miss may be a typo the truck fixes later.

### Fails open

If Redis or the limiter is down, a lookup is a cache miss and the limit allows the call. An Upstash outage never stops an event saving. The places tier works the same way.

### Not added

There is no refusal for demo visitors. It was not asked for, demos only reach this route through Manage, and the daily limit bounds the cost anyway (requireMember already exempts demo trucks).

---

## 3. "This link is no longer valid. Open Manage from your latest link." (step 2)

**New key `link_invalid`.** It is in `errorsManage` and `errorsKitchen`, because the routes use both namespaces.
- No existing string was the whole sentence. `dashboard.pin.linkInvalid` is the first half only.
- So each language's sentence is its existing `dashboard.pin.linkInvalid`, word for word, followed by a newly translated "Open Manage from your latest link." that uses the language's own name for Manage (`userMenu.manage`).
- It was added to en-GB and all 54 used language bases. fil-PH, hi-IN, ta-LK, ur-PK and vi-VN were skipped as asked; they show English.
- The same was done for `errorsManage.geocode_limit`.
- One regional override: es-MX gets "marcador" instead of Spain's "chincheta" in the limit message. No other regional file needed one: none has its own `linkInvalid` or Manage word.
- `node scripts/split-messages.cjs --check` passes (136 namespaces).

### "In the truck's language" — how it works (my interpretation; please check)

A refusal for a bad link happens **before any truck is found**, so the server has no truck to read a language from. The page does know it. So:

- **`lib/i18n/caller-locale.ts` (new):**
  - `setCallerLocale` / `getCallerLocale` hold the page's language.
  - `callerLocale(req)` reads the `X-HG-Locale` header back. Only an exact known locale counts; anything else, including no headers at all, is en-GB.
- **`useTruckLocale`** (Manage, dashboard, kitchen screen) records the truck's locale when it learns it.
- **`staffFetch`** sends it as `X-HG-Locale`. It never overrides a header the caller set, and sends nothing before a truck page has set one.
- **It is a label, never a credential.** It only chooses the words of a refusal.
- In practice the case that matters is a link rotated while Manage is open. The page already knows the truck's language then, so the refusal reads in it.
- Screens that translate `code` through `errorText` (the kitchen screen) show it in their own language anyway.

### Routes changed

The code is now `link_invalid`. HTTP statuses are unchanged and no one gains or loses access.

| Route | Cases |
|---|---|
| manage/commit-menu | bad link (401) |
| manage/process-allergens | no link, bad link (401) |
| manage/process-menu | no link, bad link (401) |
| manage/process-schedule | no link (**400, kept**; was "Token required"), bad link (401) |
| events/affected-orders | bad link (401) |
| native/bind-device | GET and POST bad link (401); POST keeps `reason: 'unauthorised'` |
| manage/whatsapp-preview | no link, bad link (401); `ok:false` and `kind:'unauthorised'` kept (were token_required / invalid_token) |
| manage/whatsapp-signup | the same |
| printing | GET and POST no link; GET unknown link (`requiresPin:false` kept). **A wrong PIN is unchanged** ("Unauthorised", `requiresPin:true`): it is not a link problem |
| dashboard/action | unknown link (401). The 503 retry and wrong-PIN branches are unchanged |
| till/archive *(found)* | unknown link: it was the literal `{error:'Unauthorised', code:'invalid_token'}` |

**Deliberately left alone** (they are not link failures): dashboard/route 403 for another operator; native/my-trucks and switch-truck (no user signed in); the auth/* routes (no user signed in).

---

## 4. /api/auth/update-profile (step 3)

- The refusal is now `onboardingErrorBody(DEFAULT_LOCALE, 'not_signed_in')`: "Not logged in", 401, as before.
- language-phase-1c's pinned `update-profile|noUser` case did not need re-pinning: 1c already stops before its API section with an error in a different component (`components/landing/DemoModalBody.tsx: no useState found for 'file'`), both before and after this change.
- app-token-gap section A checks the refusal is a sentence, not a bare word. It passes.

---

## 5. Checks (step 4)

### New checks in scripts/app-token-gap.cjs

It goes from 22 to **91 passed, 0 failed**. Gemini, Upstash and the limiter are in-memory stubs, and the stubbed fetch never prints the Gemini URL.

**Section D — geocode:**
- Refused (401, `link_invalid`, **no Gemini call**) with:
  - no link: nobody signed in, the owner's cookie, or the owner's app Bearer;
  - a bad link: the same three;
  - a link that is not a string;
  - an empty body.
- A bad link from a German page reads in German. An unknown `X-HG-Locale` falls back to en-GB.
- Allowed with a valid link:
  - **cookie** → 200 with the pin, one Gemini call, counted once, stored in the cache under a hash for 30 days;
  - **app Bearer** → the same address comes from the cache (no Gemini call, not counted) and the caller is recognised as a member;
  - a new address by Bearer → Gemini is called and the lookup is counted;
  - link only, nobody signed in → answered (log mode) and logged as `token_only`.
- Past the limit:
  - 300 used → a polite 429 `geocode_limit` with no pin and no Gemini call. The English and French words are checked through next-intl (see the note below).
  - An address already cached is still answered past the limit.
  - The count is per truck.
  - 302 different addresses → 300 × 200, then 2 × 429, with exactly 300 Gemini calls.
- Redis and the limiter both down → 200 with the pin (fails open).

**Section E — the link sentence:**
- All 19 route cases in §3, each with no page language (English) and from a French page (French), with statuses, `kind`, `reason` and `requiresPin` kept.
- Printing's wrong-PIN case is unchanged.
- `staffFetch` sends `X-HG-Locale` only once a page set one, and never overrides a caller's header.
- `useTruckLocale` records the language.
- `geocodeLocation` takes the link first and uses staffFetch, and all 4 calls pass `token`.
- No other screen calls the route.
- The audit in section C no longer exempts geocode; its calls are now checked like every other.

⚠️ **Test-bundle limit, not a product bug:** inside a test bundle (`_render-kit`), a message that takes values renders as its key ("INVALID_MESSAGE"). This happens to existing messages too; scripts/delivery-6.cjs documents it. So section D checks the limit message's `code` and `params` on the route, and its words through next-intl directly.

### Typecheck and lint

- `npx tsc --noEmit`: clean.
- ESLint on every changed file has the same error and warning counts as HEAD. The new files are clean. I removed the `DEFAULT_LOCALE` imports my change left unused.

### Before and after

The "before" side was 67 checks run in a clean `git worktree` of HEAD (b182dcc2). The other 7 were run on this tree before any edit. The "after" side was all 74 run on the committed tree (d94593bf), one at a time.

**Result: across all 74, no failure is new and none went away.**

| Check | Before | After |
|---|---|---|
| app-token-gap | 22 / 0 | **91 / 0** |
| payments-owner-message | 49 / 0 | 49 / 0 |
| language-phase-0 | 145 / 19 | 145 / 19 |
| language-phase-1a | 619 / 429 | 619 / 429 |
| language-phase-1b | 282 failure lines | the same 282 |
| language-phase-1c | stops with the DemoModalBody error; 233 failure lines | the same |
| language-phase-1d | 195 / 431 | 199 / 431 (the 4 extra passes are the new named entries) |
| language-phase-1d2 | 400 / 1505 | 400 / 1505 |
| language-phase-1e | 1010 / 65 | 1010 / 65 |
| language-phase-1e-tidy | 52 / 99 | 52 / 99 |
| language-phase-2 | crashes (pipe error) | the same |
| languages-1 | 89 / 2 | 89 / 2 |
| messages-parity | 65 failed | 65 failed (the same ones; more strings, so more passes) |
| messages-split | 258 / 4 | 258 / 4 |
| messages-keys-used | 56 / 5 | 56 / 5 |
| schedules-country-parity | 70 of 73 | 70 of 73 |
| address-formats-2 | 86 / 3 | 86 / 3 |
| us-polish-batch | 39 / 7 | 39 / 7 |
| till-pack-4 | 56 / 0 | 56 / 0 |
| till-pack-5-6 | 61 / 3 | 61 / 3 |
| dashboard-auth-2 | 94 / 1 | 94 / 1 |
| 53 more (deals, delivery, loyalty ×5, france ×5, demo ×3, billing, printing ×2, reviews ×2, repeat-events, us-readiness, world-countries-1, and others) | | each the same as before |

Old failures I did not touch include: language-phase-1c's DemoModalBody error; language-phase-2's crash; schedules-country-parity's "three calls" check, which now finds four because of RegularPitches.

### Re-pins (all marked "⚠️ RE-PINNED (security-tidy-1 …)")

- **scripts/_named-security-tidy-1.cjs (new).** Exact expected results for language-phase-1d (bad-link views and the two no-link geocode views) and language-phase-1d2 (WhatsApp no-link and bad-link views, and Part 1's views re-rendered as smoke). They are wired into `_lp1d-named.cjs` and `_lp1d2-named.cjs`.
- **schedules-country-parity, address-formats-2, _address-formats-2-after.** Their geocode calls now send an in-memory test truck's link; the limit and cache are stubbed open. The prompts and queries they compare are byte-identical to before.
- **us-polish-batch.** The only US wording change it pinned was dashboard/action's bad-link "Unauthorised" → "Unauthorized". That refusal is now `link_invalid`, which has no en-US override, so the check now expects no US wording change.
- **scripts/fixtures/language-phase-1d-us-changed.txt** is the check's own generated list, now naming link_invalid. In the 1d2 list I committed only my four lines; it also has three older drift lines that are not mine.
- Files the check runs rewrite (docs/delivery-1/card-dashboard.html, the 1d2 list) were restored before committing.

---

## 6. Open items for you

1. **Other bad-link refusals still say "Invalid token", "Token required" or "Truck not found".** I left these alone because the brief named the bare "Unauthorised" ones, and some of these files have many checks pinned to them. They are a natural next tidy:
   - manage (GET and POST);
   - weekly-post;
   - event-types;
   - dashboard GET (its page shows `pin.linkInvalid` from the 401 anyway);
   - manage/weather, billing, paperwork, verify-schedule-url;
   - events/manage (404 `truck_not_found`).
2. **Messages that are now unused:** `errorsManage.unauthorised` (no Manage route sends it any more) and `errorsOnboarding.unauthenticated`. `errorsKitchen.unauthorised` is still used: printing's wrong PIN, dashboard GET's 403, and native/my-trucks and switch-truck.
3. **Upstash in production.** The limit and cache use the same Upstash connection as every other limit. If it is missing anywhere, geocode still works (it fails open), but with no limit and no cache.
4. **After deploy, a quick live look:** open Manage on the test truck and save one event with a postcode. The pin should be found, and a second save of the same place should come from the cache.
5. **The translations are mine.** The 54 "Open Manage from your latest link." and limit sentences are new and follow each language's existing tone (formal or informal, and its own Manage word). A native read is worth it for languages you care about.
6. **The kitchen screen's sentence also says "Open Manage".** The kitchen namespace uses the same sentence the brief gave. If a kitchen-only device should say something else, it is a one-key change in `errorsKitchen.link_invalid`.

---

## Undo (only if Dominic asks)

There is no SQL: nothing was migrated. To undo, revert d94593bf and 2dee4805 on batch-2.
