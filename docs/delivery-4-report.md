# delivery-4 report

16 December 2026, branch `batch-2`.

Nothing is committed, deployed or migrated, and the dev server was not restarted. caffeinate (PID 38314) is still running.

## 1 · Summary

- **Part 0: the dashboard wouldn't open. Fixed at the root.**
  - Cause: in development, React StrictMode mounts each page twice. The first unmount cancelled the first `/api/dashboard` read without marking it as replaced. The "one read at a time" guard then dropped the second mount's read as a duplicate. The cancelled read was treated as "no response". On a device with no saved snapshot, the page showed "Can’t take orders on this device right now".
  - Production mounts once, so it never had this.
  - The kitchen screen had the same bug.
  - After the fix, fresh WebKit and Chromium load both pages. The first read takes 1.2–1.5 s.
- **Part A: test-only "pay at the truck" for delivery.**
  - One helper decides it: `lib/delivery/test-pay-at-truck.ts`.
  - It applies only to `test-truck`, and only when NODE_ENV isn't production and VERCEL_ENV is unset.
  - The delivery gate and submit both read it.
  - Proven by a 20-case unit matrix and the real gate against real truck rows (6/6).
  - Live on localhost: two online pay-at-truck deliveries and one phone delivery.
  - Outside-area and below-minimum orders are still refused.
  - Village Spice, Pizzeria Gusto and Pizza Pasta Mondo On Tour still get the `card` block, and the two live trucks are still `delivery_on = false`.
- **Part B: Manage › Settings › Delivery tidied.**
  - The inner box is white.
  - The "Delivered from" and "Payment" rows are gone.
  - Delivery charge and Free delivery from sit together in one grey panel.
  - The two new help texts are in all 59 languages and 8 regional variants.
  - The six unused keys are removed everywhere.
- **Part C: delivery emails.** The box is neutral slate and the DELIVERY badge is the logo orange #F26B1D. emails-i18n-1 is back to **510/0**.
- **Part D: harness runner.**
  - `delivery-2.cjs` is exempted by line hash.
  - `emails-i18n-1.cjs` is still refused (`createClient`), as it is at HEAD.
  - So a full run needs a list without it. The run in §8 used one.
- **No instruction contradicted another, and nothing in the brief arrived garbled.**

## 2 · Part 0: "Can’t take orders on this device right now"

### Reproduced

- Script: `/private/tmp/claude-501/s/642758041570/scratchpad/d3/repro.cjs`.
- Playwright, fresh profile, WebKit and Chromium, at http://hatchgrab.localhost:3000/dashboard/test-abc123def456.
- With no Supabase cookie at all, the proxy redirects /dashboard to /login. That is the session gate, working as designed.
- Your Safari has a stale `sb-…-auth-token` cookie, so the page renders. The repro sets one (`STALE=1`) to match.
- Before the fix:
  - both browsers showed "Can’t take orders on this device right now" after about 0.4–0.6 s;
  - Chromium, paused on exceptions, showed an `AbortError` thrown at `staffFetch`, from `DashboardPage`'s effect;
  - **no `/api/dashboard` request was ever sent**.

### Timings: `/api/dashboard` with curl (all 200)

| | 1st | 2nd | 3rd | Size |
|---|---|---|---|---|
| without `event_id` | 3.58 s (cold compile) | 1.26 s | 1.39 s | 36 KB |
| with `event_id` | 1.11 s | 1.57 s | 1.14 s | 90 KB |

The API was never the problem: the read never left the browser. Test-data volume is not the cause, so no cleanup is proposed.

### Cause

- `app/(app)/dashboard/[token]/page.tsx` keeps the in-flight read in `inFlightRef`, and `decideRead` drops a new read while one is in flight.
- In development, StrictMode runs mount → cleanup → mount.
- The unmount cleanup called `abort()` on the first read but neither released the slot nor marked it `superseded`. So:
  1. the second mount's read was dropped, because a read was still "in flight";
  2. the aborted first read reached `classifyReadFailure`, which, unmarked, reads as `'timeout'`;
  3. that led to `enterBoardUnavailable('no response')`, the message you saw.
- A device with a saved snapshot recovered at the 60 s poll. A fresh device didn't.
- The kitchen screen (`kds/page.tsx`) had the same pattern and showed `error.couldNotLoad`.
- The code dates from 98445b9b (6 November). Production React doesn't double-mount, so live trucks were never affected.

### Fix (no timeout changed)

- **Dashboard:** the unmount cleanup now marks the slot `superseded`, releases it (`inFlightRef.current = null`), and only then aborts. fetchAll's `finally` releases only its own slot and doesn't clear `loading` for a superseded read.
- **Kitchen screen:** the same, with a `released` flag. The cleanup and a scope change set it. `catch` returns early on a released read, and `finally` leaves `loading` alone.
- Both changes carry a delivery-4 comment explaining StrictMode.
- The harness init script `deadAbort` (in delivery-1b-screens / delivery-2-screens: "ignore aborts in the first 1.5 s") was working around this bug. It is harmless and left as it is.

### Proven after the fix (fresh profile, stale cookie)

| | Chromium | WebKit |
|---|---|---|
| Dashboard, first read | 200 in **1162 ms** | 200 in **1489 ms** |
| Dashboard, second (event) read | ≈1.1 s | ≈1.2 s |
| Page shows | "Pizza Kitchen … Orders (1) …" | the same |
| Kitchen screen, first read | 200 in **1342 ms** | 200 in **1386 ms**, tickets shown |

A console 401 comes from Supabase trying to refresh the stale cookie. It's harmless.

## 3 · Part A: test-only pay at the truck for delivery

### The helper: `lib/delivery/test-pay-at-truck.ts` (new)

```ts
export const DELIVERY_PAY_AT_TRUCK_TEST_TRUCKS: readonly string[] = ['test-truck']
export function deliveryPayAtTruckForTesting(truckId, env = process.env): boolean {
  if (env.NODE_ENV === 'production') return false
  if (env.VERCEL_ENV) return false
  return !!truckId && DELIVERY_PAY_AT_TRUCK_TEST_TRUCKS.includes(truckId)
}
```

The header comment says why it exists: test-truck has no card payments, and localhost uses the live Stripe keys, so a real card test isn't possible.

### Who reads it

- **`lib/delivery/server.ts` › `deliveryGate`:**
  - `payAtTruck = !cardReady && deliveryPayAtTruckForTesting(truck.id)`;
  - `onlineBlock` adds `'card'` only when `!cardReady && !payAtTruck`;
  - the gate returns `payAtTruck`;
  - `cardReady` is unchanged, so **Manage still shows the card banner** (screenshot §5).
- **`app/api/orders/submit/route.ts`:**
  - It reads `gate.payAtTruck` at the delivery gate. A delivery is accepted with `payByCard !== true` only when the gate says pay-at-truck.
  - If a card attempt fell through, a delivery for any other truck is still refused (`delivery_unavailable`, 409) before the event lock.
  - On the pay-at-truck path it places the order under the event lock:
    - with the same half-hour window rule as `promote-draft` (ASAP walks forward; a chosen full window gets `delivery_window_full`, 409);
    - writing `order_type 'delivery'`, the delivery columns and `delivery_due_at`;
    - sending the operator email (address, note, time) and the customer confirmation (time, address) as `promote-draft` does.
  - The charge channel for this case is `online_pay_at_truck` even if the browser sent `payByCard: true`, so it is stored exactly like a collection pay-at-truck order.
- **Through the gate's result:**
  - `app/api/delivery/check/route.ts` adds `payAtTruck: true` to the terms and lets the event-off status show when `payAtTruck`.
  - `app/api/menu/[truckId]/route.ts` sends the delivery hint when card payments are ready **or** the helper says yes.

### Customer page (`app/(app)/trucks/[slug]/order/page.tsx`), existing words only

- The checkout's payment line reads **"Pay at the truck"** (`order.payAtTruck`) in place of "Pay now by card".
- The delivery sheet's "Card payment" line reads "Pay at the truck".
- The button reads **"Place order"** (`order.placeOrder`) in place of "Pay £22.00". The customer isn't paying online, so the money label was wrong.
- The page already sends `payByCard: false` when `card_payments_ready` is false.

### Proof, unit level (scratch: `/private/tmp/claude-501/s/642758041570/scratchpad/d4/unit-helper.cjs`): **20/20**

- The allowlist is exactly `["test-truck"]`.
- test-truck gets the bypass with NODE_ENV development, unset, or `test`, and VERCEL_ENV unset.
- test-truck gets **no** bypass with:
  - NODE_ENV=production;
  - VERCEL_ENV=production, preview or development, even with NODE_ENV development;
  - both set.
- **No** bypass in development for:
  - `pizzeria-gusto`, `pizza-pasta-mondo-on-tour`, `village-spice`, `test-kitchen` (the slug, not the id);
  - `Test-Truck`, `test-truck ` and ` test-truck` (spacing and case variants), `test-truck-2`;
  - `''`, `null`, `undefined`.

### Proof, the real gate against real rows (scratch: `/private/tmp/claude-501/s/642758041570/scratchpad/d4/gate-live.cjs`): **6/6**

Read only. For trucks with delivery off, the switch and an area were turned on in memory so the card question decides. Nothing was written.

| Truck | Stored `delivery_on` | cardReady | payAtTruck | onlineBlock |
|---|---|---|---|---|
| test-truck | true | false | **true** | none (online open) |
| village-spice | false | false | false | **`card`** |
| pizzeria-gusto | **false** | false | false | `card` |
| pizza-pasta-mondo-on-tour | **false** | false | false | `card` |
| test-truck with NODE_ENV=production | | | false | **`card`** |
| test-truck with VERCEL_ENV=preview | | | false | **`card`** |

### Proof, live on localhost against Pizza Kitchen

**The event "delivery test (Dominic)"**
- Event `a30fe5b2-74c4-486d-a1d6-295a289f1bec`.
- test-truck, 16 Dec 2026, 10:00–22:00, open, at Ridgewell **CO9 4PT** (Pizza Kitchen's usual postcode), `delivery_off = false`.
- Created by me (SQL in §9): Manage's and the dashboard's create-event routes need a signed-in user.
- Pizza Kitchen's delivery settings: 3 mi (4828 m), £2 fee, free from £25, £15 minimum, 20 min, at most 2 per half-hour. `delivery_on = true`, unchanged.

**Postcodes, from the real `/api/delivery/check`**
- Inside: **CO9 4RU** (Ridgewell, 1.9 mi), also CO9 4PT and CO9 4QJ.
- Outside: **CO9 2AA** (Halstead), also CO10 2AA, CO10 1AA, CM7 1AA and CB9 7AA.
- The check's terms carry `"payAtTruck": true`.

**Order #1, online, auto-accepted**
- Real customer page, iPhone 13 size, nothing mocked.
- The delivery sheet refused CO9 2AA ("Sorry, we don’t deliver to CO9 2AA") and accepted CO9 4RU ("✓ Delivery available … £15 minimum order · Pay at the truck").
- With £13 in the basket: "Add £2.00 more for delivery", and Review & order disabled.
- With £20: the checkout showed **"Pay at the truck"** and **"Place order"**.
- Stored as `order_type delivery`, `payment_status unpaid`, `source web`, £22.00 (£2 delivery fee), 3122 m, slot 12:05, due 12:25. Because auto-accept is on, it arrived `confirmed`.
- Dashboard: **DELIVERY · ~12:25 · 1.9 mi** strip → Ready → **Mark paid** → **Out for delivery** (`collected`; on-its-way email sent).

**Order #2, the full Confirm → Cooking → Ready → Out for delivery chain**
- Auto-accept turned off for this one order, then back on (both through the dashboard's own `set_auto_accept`). It is `true` again, checked in the DB.
- The customer page said "Order received! … Payment: Pay at the truck".
- Dashboard **Confirm** → `confirmed`.
- **Cooking:** the dashboard card has no Start cooking button for test-truck, because `kds_mode` is false. So `cooking` was sent to `/api/dashboard/action` exactly as the kitchen screen's button sends it. The kitchen screen then showed "🔥 Cooking… Ready".
- Kitchen **Ready** → dashboard **Mark paid** → **Out for delivery** (`collected`).

**Order #3, phone delivery through Add order**
- Dashboard › Add order › Delivery, CO9 4RU checked ("✓ In your area · 1.9 mi"), 13:30 chosen, Place order.
- `manual` 200, auto-confirmed, `order_type delivery`, `source manual`, £22.00.
- 12:35 was tried first and got the existing "Can’t be ready by 12:15" capacity warning (open item 4). Nothing was forced through.

**Refusals, through `/api/orders/submit`**

| Case | Response |
|---|---|
| Outside the area, CO9 2AA, £20 basket | 409 `delivery_outside`, "Sorry, we don’t deliver to CO9 2AA." |
| Below the minimum, CO9 4RU, £13 basket | 409 `delivery_minimum`, "Add £2.00 more for delivery" |

No order was written: still 3 on the event.

**Live screens:** `/private/tmp/claude-501/s/642758041570/scratchpad/d4/live/` (l01–l06, dash-*, kds-cooking, add-*, confirm-order-2).

## 4 · Part B: Manage › Settings › Delivery

`components/manage/DeliverySettingsCard.tsx`:
1. The inner box is `bg-white` in every state, including "isn’t available in your country yet".
2. The "Delivered from" row is removed. The distance help is now "In a straight line from where you’re trading. Driving is usually a bit further."
3. "Delivery charge" and "Free delivery from" sit together in one `bg-slate-50 border rounded-xl` panel (`data-delivery-charge-group`). The free-delivery help is now "Food orders of this amount or more. Leave empty to always charge."
4. The "Payment" row is removed. The yellow card banner is untouched.
5. Saving, validation, km/miles and the settings themselves are unchanged. `status.next` is still fetched, now unused, and harmless.

**Messages**
- Removed from every `messages/*.json` and every `docs/i18n/back/*.json`: `delivery.settings.from`, `fromHelp`, `fromNext`, `fromValue`, `payment`, `paymentInfo`. That is 371 entries from messages and 365 from back files.
- `split-messages` was regenerated.
- `distanceHelp` and `freeFromHelp` are set in en-GB, translated into all **59 bases**, and into the variants that override them: es-AR, es-PY, es-UY, es-BO, es-CL, es-PE (freeFromHelp) and es-MX, pt-AO (distanceHelp). Back-translations are in the back files.
- No English variant overrides either key.
- Translator choices worth a look:
  - ca-AD, it-IT and sq-AL now name "the delivery" in the second sentence, because its pronoun lost its antecedent.
  - ja-JP and ko-KR read "Applies to food orders of this amount or more", since a bare fragment reads badly there.
  - de-DE uses "ab Ihrem Standort".
  - bn-BD, ne-NP and ur-PK say "from where your truck is set up" (their own fromHelp wording).

**Screens** (`docs/delivery-4/`, checked by `/private/tmp/claude-501/s/642758041570/scratchpad/d4/screens.cjs`, **18/18**)
- `m-EN-delivery.png`: English, card banner shown, miles.
- `m-DE-delivery.png`: German, km.
- `m-EN-not-available-delivery.png`: "isn’t available in your country yet", white box.
- Checked against the layout, by pixel colour:
  - the inner box is white (255, 255, 255);
  - the charge group is slate-50 (248, 250, 252);
  - no Delivered from / Payment text;
  - the banner is present;
  - the new English help texts are shown;
  - DE shows km;
  - no page errors.
- Manage's data is test-truck's real Manage GET, read in-process. The `delivery_status` reply is answered in the browser with `cardReady: false`, which is test-truck's real value (the gate check above).
- The DE screen keeps test-truck's £, as delivery-2's DE screen did; only the country settings are German.

## 5 · Part C: the delivery emails

`lib/email.ts`:
- **Customer confirmation:** the DELIVERY box is `background:#F8FAFC; border:1px solid #E2E8F0` (slate-50 / slate-200), with slate text. The badge is solid `${HATCHGRAB_LOGO_ORANGE_HEX}` (#F26B1D) with white text. Before: #FFF7ED / #FED7AA / #C2410C.
- **On its way:** the 🛵 circle is `#F1F5F9` with a slate border (was #FFF7ED).
- **Operator new order:** the DELIVERY block now sits in the same slate box, with the badge in #F26B1D (was indigo #4338CA) and the address in slate.
- The orange is interpolated from `lib/brand`, as the emails-i18n-1b "one orange" rule requires.
- **emails-i18n-1: 510 passed, 0 failed.** That matches HEAD; it was 509/1 with the old colours.
- Screen: `docs/delivery-4/e-01-confirmation-email.png`, rendered in-process and never sent (`email-confirmation.html` beside it).

## 6 · Part D: the harness runner

- `scripts/run-harnesses.cjs`: one more entry in forecast-3's `SCREEN_EXEMPT_LINES`, keyed by the line's sha256, with a comment.
  - `delivery-2.cjs:111` is the check that the address lookup asks Google's geocode URL. A stubbed fetch records the URL and the harness compares it as text, so nothing leaves the machine.
  - Hash `4e3681ad…7f725cd`. Any edit to that line re-screens it.
- **`emails-i18n-1.cjs` is still refused** (`createClient`), as at HEAD, and left as it is. While it is listed, `run-harnesses` refuses the whole run.
- `run-harnesses --dry-run` now refuses only emails-i18n-1.cjs.

## 7 · Open items

1. **emails-i18n-1.cjs blocks a full `run-harnesses` run** (refused at HEAD too). It needs its own line exemption, or the runner's list without it. Your call.
2. **The in-page confirmation right after a waiting (not auto-accepted) pay-at-truck delivery** showed the collection box ("Preferred collection: 12:15 … will confirm your collection time") until the order is read again. Re-reading it shows DELIVERY / DELIVERING TO correctly. Test-only path; not changed.
3. **"Paid by card" on the confirmation for any paid order.** Order #2, marked paid at the truck, reads "Paid by card". This is how every collection pay-at-truck order marked paid already reads, so it isn't new; not changed.
4. **Add order's capacity warning for 12:35** said "would need to start cooking before your event opens", although the event opened at 10:00. Possibly because I inserted the event row directly (no `refreshEventCapacity`). Not investigated further. 13:30 placed cleanly.
5. **The card banner still says "delivery is for phone orders only"** for test-truck, although localhost now takes online pay-at-truck deliveries for it. That is what the brief asked for (banner unchanged).
6. **The existing pay-at-truck hint under the button says "Pay at the truck on collection · No card details needed"**, and the email's payment box says "Pay at the truck on collection". These are existing words, kept as the brief asked ("no new wording"), but "on collection" reads oddly on a delivery. Test-only.
7. **Test data left in place** (not deleted, as asked):
   - event `a30fe5b2` with orders #1–#3;
   - harness re-runs added event `c31ae428` "delivery-1 test" (10:15–15:00) with 22 orders, and 4 orders on `7f1b25c0` "deals-1 test".
   - All test-truck.
8. **`lib/delivery/geo.ts` TS2556** breaks three harnesses' own compile (delivery-2 code; §8.4).
9. **brand-register's line cites are stale** after delivery-1/2's edits (§8.2): order page 4759 → 5178, email 637 → 702. `docs/brand-register.md` needs the two numbers updated once the work is committed.

## 8 · Harnesses vs HEAD

### 8.1 The ones the brief names

| Check | Before delivery-4 (delivery-3 §8) | Now |
|---|---|---|
| `delivery-1.cjs` | 102/102 | **104/104**: two new colour checks (operator badge, on-its-way circle); the confirmation colour check and the gate check re-pinned |
| `delivery-2.cjs` | 75/75 | **75/75**: the gate check re-pinned to the bypass line |
| `delivery-3.cjs` | 25/25 | **25/25** |
| `deals-1.cjs` | 85/85 | **85/85** |
| `_delivery-1-live` | 56/56 | **56/56**: §2 re-pinned (54/56 before that: test-truck is now offered delivery on localhost, by design) |
| `_delivery-2-live` · `_deals-1-live` | 26/26 · 47/47 | **26/26 · 47/47** |
| `delivery-2-screens` · `deals-1-screens` · `delivery-1b-screens` | 32/32 · 41/41 · 39/39 | **32/32 · 41/41 · 39/39** |
| `emails-i18n-1` | 509/1 (HEAD 510/0) | **510/0** |
| `messages-parity` | — | **43 failed, the same 43 as HEAD** (diffed line by line; landing / old keys, none delivery) |
| `split-messages --check` | OK | **OK** (126 namespaces) |
| translation-check, 59 bases | 5 non-zero (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN: old keys) | **the same 5, exit codes identical to HEAD**; no flag on `distanceHelp` or `freeFromHelp` anywhere |
| tsc | clean | **clean** |
| delivery-4 screens (scratch) | — | **18/18** |
| helper unit matrix · real gate | — | **20/20 · 6/6** |

### 8.2 Full `run-harnesses`

- Because `emails-i18n-1.cjs` is still refused, the run used the list without it: `/private/tmp/claude-501/s/642758041570/scratchpad/d4/harnesses-no-emails.json`, 258 harnesses.
- The same list was run at HEAD d0d2fc2c in a temporary worktree (since removed), with the 4 files absent at HEAD dropped: 254 harnesses.
- **Now: 127 failed of 258. HEAD: 112 failed of 254.**
- **234 are identical.** The new four (delivery-1/-2/-3, deals-1) all pass.
- **None of the 20 that differ is caused by delivery-4.** Each was run again on its own and its failing check read:

| Harness | HEAD | Now | Cause (uncommitted earlier work) |
|---|---|---|---|
| admin-countries-1 | 47/0 | 46/1 | "the countries save path changed only by world-countries-1's items": delivery-1/2's country-settings fields |
| countries-api | 85 pass | 1 failed | "never name distance_unit": delivery-1/2 brought `distanceUnit` back |
| app-fixes-2 | 55/0 | 54/1 | `lib/i18n/namespaces.ts` dashboard list no longer ends in `'auth'`: delivery-1's namespace |
| batch-reservation-edit-lock · batch-reservation-writers · slot-interval-grid-routing | pass | 1 failed each | the dashboard action route's edit / manual branches: delivery-1c and deals-1 |
| event-pricing | 139 pass | 1 failed | "exactly one line removed from the menu API": deals-1's bundle-slot lines |
| brand-register | 41/0 | 40/1 | its line cites (order page 4759, email 637) went stale: now 5178 and 702, about 415 and 60 lines of it from delivery-1/2. delivery-4 adds a few lines too, but they were stale before. |
| demo-seed-parameters · seed-demo-grid · whatsapp-background-jobs-harness | pass | compile failed | `lib/delivery/geo.ts(57–58)` TS2556 under those harnesses' own tsconfig (the app's tsc is clean): delivery-2 code. **Open item 8.** |
| ireland-1 | 46/9 | 45/10 | en-IE has delivery-2's four Eircode keys (7 → 11). The other 9 are the same as HEAD. |
| longer-intervals-1 | pass | 1 failed | the order page's backup-time filter gained delivery-1's `delivSlotOk` |
| features-list-1 | pass | 1 failed | 35 feature rows, not 34: delivery-3's delivery row (as pricing-pages) |
| tidy-2 · plans-data-model · us-legal-draft · schedule-graphics-places | as delivery-3 §8.2 | the same | named there (delivery-1, delivery-2's legal dates, deals-1b) |
| till-pack-4 | pass | 1 failed | the dirty-tree check "no screen changed": every uncommitted screen. Passes once committed. |
| event-types-render | failed (no `.next` in the worktree) | passes | environment only |

### 8.3 Harness files changed by delivery-4

- `scripts/delivery-1.cjs`: confirmation colours, and new operator and on-its-way colour checks; gate check re-pinned.
- `scripts/delivery-2.cjs`: gate check re-pinned. Line 111 is untouched, so its runner exemption still matches.
- `scripts/_delivery-1-live.cjs`: §2 now expects test-truck to be offered delivery with `payAtTruck` on localhost. The comment points to §3 for the production proof.
- `scripts/run-harnesses.cjs`: the delivery-2 exemption (§6).
- No harness expected the removed Manage rows. delivery-1b-screens' "seven settings" check is `>= 5` and still passes.

### 8.4 Open item 8

`lib/delivery/geo.ts` lines 57–58 (delivery-2) spread an array into a call. Three harnesses compile with their own tsconfig and refuse it (TS2556). The app's tsc is clean. A one-line typing fix in delivery-2's code would bring them back. It isn't changed here because it's outside this brief.

## 9 · SQL run

Read-only (BEGIN READ ONLY, rolled back):

```sql
select id, event_date, start_time, end_time, status, name, postcode, delivery_off from truck_events where truck_id='test-truck' and event_date = (now() at time zone 'Europe/London')::date order by start_time;   -- errored: no column "name"
select id, event_date, start_time, end_time, status, venue_name, postcode, delivery_off from truck_events where truck_id='test-truck' and event_date = (now() at time zone 'Europe/London')::date order by start_time;
select column_name from information_schema.columns where table_name='trucks' and column_name like 'delivery%' or (table_name='trucks' and column_name in ('slug','name','card_payments_enabled','stripe_account_id','dashboard_token','manage_token'));
select id, slug, name, delivery_on, delivery_radius_m, delivery_min_order_minor, delivery_fee_minor, delivery_free_from_minor, delivery_mins, delivery_max_per_30, dashboard_token from trucks where id in ('test-truck','pizzeria-gusto','pizza-pasta-mondo-on-tour') or name ilike '%village spice%';
select id, venue_name, town, postcode, address, latitude, longitude, status, start_time, end_time, delivery_off, auto_open, auto_close, van_id from truck_events where truck_id='test-truck' and event_date='2026-12-16' order by start_time;
select column_name, data_type, is_nullable, column_default from information_schema.columns where table_name='truck_events' and table_schema='public' and (is_nullable='NO' or column_name in ('source','opened_at','capacity','event_type_id')) order by ordinal_position;
select source, opened_at, event_type_id from truck_events where id='ac16bbe3-1101-400f-8a7c-04f2672c6c53';
select order_key, id, status, order_type, payment_method, payment_status, total, delivery_postcode, delivery_fee_minor, slot, created_at from orders where event_id='a30fe5b2-74c4-486d-a1d6-295a289f1bec' order by created_at;   -- errored: no column "payment_method"
select column_name from information_schema.columns where table_name='orders' and table_schema='public' and (column_name like '%pay%' or column_name like 'delivery%' or column_name in ('order_type','status','slot','total','id','order_key','source'));
select order_key, id, status, order_type, payment_status, source, total, delivery_address, delivery_fee_minor, delivery_distance_m, delivery_due_at, slot, created_at from orders where event_id='a30fe5b2-74c4-486d-a1d6-295a289f1bec' order by created_at;
select kds_mode, auto_accept, show_cooking_step from trucks where id='test-truck';   -- errored: no column "show_cooking_step"
select kds_mode, auto_accept from trucks where id='test-truck';
select auto_accept from trucks where id='test-truck';
select id, customer_name, status, order_type, payment_status, source, total, delivery_address->>'postcode' as pc, delivery_fee_minor, delivery_distance_m, delivery_due_at, slot from orders where event_id='a30fe5b2-74c4-486d-a1d6-295a289f1bec' order by created_at;
select count(*) from orders where event_id='a30fe5b2-74c4-486d-a1d6-295a289f1bec';
select id, venue_name, start_time, end_time, status, created_at from truck_events where truck_id='test-truck' and created_at > '2026-12-16 11:40:00+00' order by created_at;
select event_id, count(*) n, min(created_at) first, max(created_at) last from orders where truck_id='test-truck' and created_at > '2026-12-16 11:40:00+00' group by event_id;
```

One write (committed only if exactly one row; it was):

```sql
insert into truck_events (truck_id, venue_name, town, postcode, event_date, start_time, end_time, status, source, auto_open, auto_close, opened_at, van_id, delivery_off)
values ('test-truck', 'delivery test (Dominic)', 'Ridgewell', 'CO9 4PT', '2026-12-16', '10:00', '22:00', 'open', 'manual', false, false, now(), '8e38901e-113f-42fc-ac60-11cf1360212b', false)
returning id, venue_name, status, start_time, end_time, postcode, delivery_off;
```

Writes through the app's own routes (not SQL), all test-truck:
- the three orders and their status changes;
- `set_auto_accept` false, then true;
- the harness re-runs' own test orders and event.

The read-only gate check also read `trucks` and `country_settings` through `lib/supabase` (the app's client).

## 10 · Undo (only if Dominic asks)

```sql
-- the test event and its three orders (test-truck only)
delete from orders where truck_id = 'test-truck' and event_id = 'a30fe5b2-74c4-486d-a1d6-295a289f1bec';
delete from truck_events where id = 'a30fe5b2-74c4-486d-a1d6-295a289f1bec' and truck_id = 'test-truck';
```

Code:
- delete `lib/delivery/test-pay-at-truck.ts` and take back the delivery-4 hunks (each is marked `delivery-4`) in:
  - `lib/delivery/server.ts`
  - `app/api/orders/submit/route.ts`
  - `app/api/delivery/check/route.ts`
  - `app/api/menu/[truckId]/route.ts`
  - `app/(app)/trucks/[slug]/order/page.tsx`
  - `components/manage/DeliverySettingsCard.tsx`
  - `lib/email.ts`
  - `app/(app)/dashboard/[token]/page.tsx`
  - `app/(app)/dashboard/[token]/kds/page.tsx`
  - `scripts/run-harnesses.cjs`
  - `scripts/delivery-1.cjs`, `scripts/delivery-2.cjs`, `scripts/_delivery-1-live.cjs`
- Messages: put back the six keys and the two old help texts from HEAD's files (`git show HEAD:messages/<locale>.json`), then run `node scripts/split-messages.cjs`.
