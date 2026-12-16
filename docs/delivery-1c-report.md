# delivery-1c — fixes from Dominic's review of the delivery-1b screenshots, and the two follow-ups

15 December 2026 · branch `batch-2` · HEAD `7c99d349` (deals-1's migration commit) · nothing committed, deployed or restarted.

The previous report is `docs/delivery-1b-report.md`.

deals-1 was running in the same working tree:
- I did not touch any deals code.
- In shared files (OrderCard, AddOrderPanel, the order page and the dashboard action route) I made small, targeted edits, re-reading each file just before editing it.

## 1 · Summary

- **All six fixes are built.** They are checked by `scripts/delivery-1.cjs` (102/102), the live run (56/56) and the screens (39/39).
- **The legal translation round is done.** All 54 used language bases now carry the delivery text and the new stamp, and every one passes the checker.
- **The named-undo chain for delivery-1 exists.** `scripts/_named-delivery-1.cjs` is chained newest-first. With it:
  - france-privacy-1/2, france-notes-1, demo-2, legal-follow-ups and privacy-processors-1 return to their HEAD results;
  - till-pack-5-6 differs from HEAD only because of deals-1's uncommitted files (§6).
- **tsc is clean.**
- **Only test-truck has delivery switched on** (read-only check).

## 2 · The fixes

### Fix 1 · the kitchen screen strip (Full and Cook)

- **The text is now exactly** `DELIVERY · ~{time} ›`. It never shows a distance and never the word "arrives".
  - With an override it reads `DELIVERY · ~{time} · outside area ›` or `DELIVERY · ~{time} · not checked ›`.
  - With no time it reads just `DELIVERY ›`.
- **Why Full mode was wrong before.** Full mode showed the dashboard text because the card decided "kitchen" from `kdsMode`. `kdsMode` is the truck's lifecycle switch, not "this is the kitchen screen".
  - The card now decides from its presentation: `cardStyle` is `'window'` (Full) or `'cook'` on the kitchen screen, and `'solo'` on the dashboard.
  - So the dashboard of a truck that uses the kitchen screen keeps the dashboard text. A test covers this.
- **In a narrow column the override wraps to a second line instead of being cut** (k01 and k02 at 240 px columns).
- Code: `components/dashboard/OrderCard.tsx`, `onKitchenScreen` and `deliveryStripParts`.

### Fix 2 · the dashboard strip

- **Without an override:** `DELIVERY · ~{time} · {distance} ›`.
  - The distance is its own span on a one-line-high row. When it does not fit, it drops away whole, so it goes before the time does. There is no ellipsis.
- **With an override:** `DELIVERY · arrives ~{time} · outside area ›` or `· not checked ›`.
  - The override is never dropped. When it does not fit, it wraps to a visible second line.
- **Measured in the browser** (`docs/delivery-1b/strip-fit.json`):

  | Width | Column | Time cut | Distances shown | Overrides shown |
  | --- | --- | --- | --- | --- |
  | 1440 px | — | never | all | all |
  | 1024 px (iPad landscape) | 216 px | never | all | all |
  | 820 px (iPad portrait) | 219 px | never | all | all, wrapped |

### Fix 3 · Add order in Delivery mode

- **The fields now follow the mockup order:** Pickup|Delivery → Delivery line → Total → Customer name → Phone number → Postcode + Check → result line → House number and street → Flat + Town → Note for the driver → time dropdown → `⚡ ~n mins · delivery around hh:mm` → `+ Add email / notes` → buttons.
- **The edit is a single swap.** The address group now renders before the time selector. The group is `null` in Pickup, so Pickup is byte-for-byte the same order as before (name → time → contact).
- **Checked two ways:**
  - in the source (`delivery-1.cjs` §K);
  - in the browser, by the on-screen top of every field in a02.

### Fix 4 · a phone delivery with no slot

- **Where:** the `manual` action (`app/api/dashboard/action/route.ts`), under the event lock, before the existing half-hour check.
- **What it does when a delivery arrives with no slot:**
  - It runs the same resolve-only kitchen engine the card promotion uses (`placeOrderInSlotLocked`, which writes nothing), with the same customer-interval grid and kitchen capacity as `promote-draft.ts`.
  - It then walks forward to the first half-hour with room, stopping at the event's last delivery time, as the promotion does.
  - With the operator's `deliveryWindowAck`, the half-hour limit is waived and the kitchen's time stands. The event end is never waived.
  - It stores `slot` and recomputes `delivery_due_at` from that slot.
- **If no time is possible, the order is refused:**
  - `409 delivery_window_full` with `needsWindowConfirm` when only the half-hour limit stands in the way. The panel already shows "Place it anyway" for this.
  - Otherwise `409 delivery_no_time`, a new kitchen error: "No delivery time is left at this event. Choose a time."
  - A delivery order is never stored without a promised time.
- **The offline replay path:** a queued `manual` op is replayed with the same body to the same action, so it goes through the same resolution.
  - A replay that cannot get a time gets the same 409. The outbox already marks that as a conflict for the operator to review (`lib/native/outbox.ts`).
  - Nothing new was needed there.
- **Live result:** the four ASAP phone deliveries were sent with `slot: null` and all got a slot and a promised time:
  - Small Order 21:35 → 21:55
  - Exactly TwentyFive 21:30 → 21:50
  - Just Under 22:10 → 22:30 (moved past the 22:00 half-hour, which already held 3)
  - Not Found 22:10 → 22:30

  No delivery order from the run has a missing slot or `delivery_due_at`.

### Fix 5 · the customer confirmation line

- **What changed:** for a delivery order that is out for delivery, the line under "Order confirmed!" now reads **"Your order is on its way."** It uses the new key `delivery.onItsWayLine`. Pickup is unchanged.
- **Before it is out**, the line is unchanged ("Thanks! We've received your order and it'll be ready soon." or "will confirm").
- **Flag:** the approved email heading is "Your order is on its way!" (exclamation mark). I used the brief's exact text, with a full stop. The words are the same; only the punctuation differs. Say if you want the "!".
- Checked in c13 and by `delivery-1.cjs`.

### Fix 6 · staff toasts

- **Out for delivery:** a delivery order now shows **"Order #16 out for delivery"**, or "Order #16 paid and out for delivery" when the press booked the payment (the same rule as pickup's "paid and collected"). It used to read "#16 out for delivery".
- **Undo:** a delivery order's undo toast is now **"Undone — not out for delivery"** (new key `delivery.card.undoneNotOut`).
- Pickup is unchanged, and so is `demo.cashAndCollected`.
- Code: `lib/native/useGatedActionResult.tsx`.
- Shots: d07 and d08.

### New English keys

All new keys are in the `delivery-1` english-only group:
- `delivery.onItsWayLine`
- `delivery.card.undoneNotOut`
- `errorsKitchen.delivery_no_time`

`delivery.card.outToast`'s text changed to an ICU select. It was already in the group. `split-messages --check` passes.

## 3 · Follow-up 7 · the privacy policy translation round

- **Scope:** the privacy policy only, in the 54 language bases an enabled country uses. The 5 unused bases are untouched, as in every earlier round.
- **What changed in each file:**
  - the seven delivery edits: the phone sentence, the new bullet for the delivery address and driver's note, "collection or delivery time", the "Delivery postcodes" paragraph, the postcodes.io (Ideal Postcodes) row, the retention line and the deletion line;
  - line 1's source stamp, now `sha256:0369c5b6…`.

  Nothing else changed; `{{LAST_UPDATED}}` is untouched.
- **Checks:**
  - `node scripts/_legal-translations.cjs <locale> privacy-policy.md` passes for **54/54**.
  - `git status` shows only the 55 privacy files changed under `content/legal`.
- **Back-translations:** `docs/delivery-1c/privacy-back-translations/<locale>.json`, with 7 spans each (the translation and a literal English back-translation).
- **How it was run:** six translation agents with 9 languages each, about 4 minutes wall-clock (21:29 → 21:33). The run reports no money cost; agent token use was about 0.58 M tokens in total.
- **Choices the translators flagged.** None changes the meaning; the back-translations show them.
  - **"Office for National Statistics"** is kept in English in every language, in the same style each file uses for the Information Commissioner's Office. Where readers could take it for their own country's office (Nepal, Laos, Mongolia, Sri Lanka and others), a "UK" / "British" qualifier was added.
  - **"Driver"** is rendered as "courier" or "delivery person" in some languages, where that is the natural word: pt-PT estafeta, ro-RO curier, ru-KZ курьер, uk-UA кур'єр, it-IT fattorino, th-TH, zh-HK and zh-TW. Elsewhere it is the literal "driver".
  - **Long sentences:** the postcode paragraph was split into two sentences in bn-BD, fi-FI, hy-AM, mn-MN, ne-NP and uz-UZ. In ja-JP and ko-KR the second mention of postcodes.io became "this service", because the checker counts web addresses.
  - **Other:**
    - es-ES has no dashes in the file, so "and nothing else about you" is in brackets;
    - de-DE uses en dashes, as the rest of its file does;
    - sk-SK uses "PSČ" for postcode, as its file already does.
  - The translators also noted: the app's delivery strings are English-only for now. When they are translated, these words ("delivery", "driver") should be reused.
- **Named for older harnesses:** the 54 files were added to `scripts/fixtures/delivery-1b-legal-edits.json`, one [now, before] pair per file (the changed region).
  - `scripts/_named-delivery-1b.cjs` now gives all 56 of its files (English, `lib/legal.ts` and the 54) back as HEAD's, byte for byte (checked).

## 4 · Follow-up 8 · the delivery-1 named-undo chain

**New: `scripts/_named-delivery-1.cjs`, with `scripts/fixtures/delivery-1-edits.json`.**

- **The fixture** holds delivery-1's edits to five files, as [now, before] pairs:
  - `lib/account-deletion.ts` (3)
  - `lib/order-retention.ts` (4)
  - the kitchen screen page (2)
  - `components/dashboard/OrderCard.tsx` (11)
  - `lib/email.ts` (11)

  delivery-1b's labels and 1c's strip text sit in the same spans of OrderCard, so they are in the same pairs.
- **How the pairs were made:** from `git diff HEAD`, with deals-1's hunks left out. deals-1 edits OrderCard and `lib/email.ts` in this same tree; its lines carry `deals-1` or `groupDealPicks`, including one mixed import block, which is split line by line.
  - Checked: each file, once undone, is HEAD's file plus deals-1's own edits and nothing else.
- **The order rows' new columns:**
  - `rowAsBefore` / `rowsAsBefore` / `deepRowsAsBefore` drop the delivery columns only when they hold their no-delivery value: null, or 0 for `delivery_fee_minor`.
  - A real delivery value is left in, so it still shows as a difference.
- **Chain order, newest first:** delivery-1b → delivery-1 → demo-v3-1 → …
  - `_named-delivery-1.undoCode` takes delivery-1b's edits back first.
  - It is called first by:
    - `scripts/_named-demo-v3-1.cjs`, in place of delivery-1b directly, so every older `_named-*` chain now includes it;
    - `scripts/_dk2-named.cjs` `undoLater`, which demo-2 uses for the kitchen screen and the order card;
    - `scripts/_lp-till-pack-5-6.cjs` `asBefore`, which france-privacy-2 uses for account deletion and retention.
- **Registered** in `scripts/harnesses.json` `shared_modules`.

### Re-pins, each with a named difference

These are needed where a harness reads a raw file or compares rows, so no chain call reaches it:

| Harness | What was re-pinned | Named difference |
| --- | --- | --- |
| france-privacy-1 | `strip` passes rows through `rowAsBefore` | delivery-1's deletion step writes the delivery columns' null |
| france-privacy-2 | `noIdent` and the orders comparison use `rowAsBefore` / `rowsAsBefore`; the account-deletion source is read through `D1.asBefore` | the same null columns; delivery-1 added the delivery columns to the orders step's update |
| france-notes-1 | the fixture row and the seven view comparisons go through `deepRowsAsBefore`; COLS is read through `D1.asBefore` | `delivery_fee_minor 0` on every order (the charge snapshot); COLS gained the delivery columns |
| till-pack-5-6 H6/H8 | delivery-1/1b/1c's uncommitted files are set aside by name (`WORKING_FILES`) | H6/H8 count every uncommitted file as till-pack-5-6's; no effect once committed |
| privacy-processors-1 | the "each new row says United States" check reads translations through `_named-delivery-1b.asBefore` | the postcodes.io row now sits before the Anthropic row in every translation, as the English check already allowed (1b) |

### Re-pins removed

delivery-1b's two re-pins in `scripts/legal-follow-ups.cjs` (the retention query regex and the footer counts) are no longer needed. That harness reads through the `_lp-world-countries-2` chain, which now takes delivery-1 back. The file is back to its HEAD text.

## 5 · Tests

### `scripts/delivery-1.cjs` — 102/102 (was 86)

- **Updated §I strip checks:**
  - dashboard `DELIVERY · ~18:30 · 1.2 mi ›`, with the distance in its own span;
  - dashboard override `arrives ~18:30 · outside area` / `not checked`;
  - kitchen override `~18:30 · outside area` (Full) and `· not checked` (Cook);
  - the kitchen never shows "arrives" or a distance;
  - the kitchen with no time shows `DELIVERY ›`;
  - kitchen format follows the card style, not `kds_mode`;
  - the override wraps and is never clipped.
- **New §K:** the fix 3 field order (panel and address group); fix 4's server placement under the lock, the acknowledgement, `delivery_no_time` and the slot / due time stored; fix 5's line and key; fix 6's two toasts; and the english-only keys.

### `scripts/_delivery-1-live.cjs` — 56/56

Three checks are new:
- the four ASAP phone deliveries got a slot and `delivery_due_at` = slot + 20 min;
- no half-hour holds more than 2 deliveries, except the acknowledged one (3);
- no delivery order of the run is stored without a slot or a promised time.

Writes went through the app only (test-truck, event `7a3d0972…`). The earlier run's 9 open orders were cancelled through the app, as before.

### `scripts/delivery-1b-screens.cjs` — 39/39, 36 shots in `docs/delivery-1b/`

Re-taken and looked at:
- **k01, k02:** Full and Cook read `DELIVERY · ~21:55` and `DELIVERY · ~22:05 · outside area` / `· not checked` (wrapped), with no distance or "arrives".
- **d01** (plus new d01-1024 and d01-820): strip text as in fix 2. d03 shows the strip panel.
- **a02:** the mockup order. a03 shows outside the area with "Deliver anyway", and a04 the full half-hour warning.
- **c13:** "Order confirmed! / Your order is on its way." with the DELIVERY "On its way" box.
- **New toast shots:** d07 "Order #16 out for delivery" and d08 "Undone — not out for delivery".

For the toast shots, the harness shows one open delivery order as ready with its card held, in the dashboard reply only; nothing is written. A first version of that patch also revived a cancelled pre-fix order from an earlier run on screen. It now patches open orders only.

### Other checks

- **tsc:** clean, no errors. The deals-1 errors seen mid-run (app/api/manage `unavailableSlot`, AddOrderPanel `tDeals`) were deals-1's and are gone.
- **Lint:** the five shared files match HEAD's error counts, except OrderCard (3 against HEAD's 2). The extra one is delivery-1's known `Date.now` in render, unchanged from the 1b report.
- **Messages:**
  - messages-parity: 43 failed, the same as HEAD;
  - `split-messages --check`: OK;
  - translation-check fr-FR: Structural 0.

### The legal checks compared with HEAD

HEAD was measured in a clean worktree at `7c99d349`, which has since been removed.

| Check | HEAD (pass / fail) | now (pass / fail) | |
| --- | --- | --- | --- |
| canada-2 | 29 / 4 | 29 / 4 | = |
| seo-fixes | 84 / 2 | 84 / 2 | = |
| world-countries-2 | 43 / 4 | 43 / 4 | = |
| legal-follow-ups | 32 / 2 | 32 / 2 | = (after removing 1b's re-pins) |
| privacy-processors-1 | 9 / 0 | 9 / 0 | = (after the translation re-pin) |
| france-privacy-2 | 36 / 0 | 36 / 0 | = |
| france-privacy-1 | 47 / 0 | 47 / 0 | = |
| france-notes-1 | 38 / 6 | 38 / 6 | = (the same six) |
| till-pack-5-6 | 61 / 3 | 60 / 4 | H6 only: deals-1's two files (§6) |
| demo-2 | 186 / 4 | 186 / 4 | = (the same four) |
| paperwork-1 | 111 / 4 | 111 / 4 | = |
| legal-languages-1 | 211 / 197 | 211 / 197 | = |
| tidy-1 | 89 / 1 | 89 / 1 | = |

Before this round, in delivery-1b's table, france-privacy-1 had 3 failures and france-privacy-2 had 5. france-notes-1 had 10, till-pack-5-6 had 6, demo-2 was one more than HEAD, and legal-languages-1 and tidy-1 were 251 and 55.

## 6 · Flags and open points

1. **till-pack-5-6 is the only check not at its HEAD result.**
   - H6 ("no screen changed") fails only on deals-1's uncommitted `components/dashboard/DealsModal.tsx` and `components/manage/DealSlotsEditor.tsx`.
   - H7 fails at HEAD too, but now also lists deals-1's edits to the 64 base message files.
   - Both are deals-1's, not delivery's. They clear when deals-1 is committed or names its files the way `WORKING_FILES` does.
2. **Fix 5's punctuation** is "on its way." against the email's "on its way!" (§2).
3. **Instructions:** nothing in the brief arrived garbled, and no two instructions contradicted each other.
4. **The reference manual is not updated.** Notes for it:
   - the kitchen strip format;
   - the dashboard strip and its narrow-column behaviour;
   - server-side ASAP for phone deliveries and the new `delivery_no_time` refusal;
   - the out-for-delivery confirmation line;
   - the two delivery toasts;
   - the privacy translation round;
   - the delivery-1 named-undo chain and its re-pins.
5. **Old test-truck data:** today's earlier events (`e1a5a61b…`, `db147121…`) hold cancelled delivery orders from before fix 4 with no slot. They are cancelled and are only test data.

## 7 · Files changed in this round

- **Code:**
  - `components/dashboard/OrderCard.tsx` (fixes 1 and 2)
  - `components/dashboard/AddOrderPanel.tsx` (fix 3)
  - `app/api/dashboard/action/route.ts` (fix 4)
  - `app/(app)/trucks/[slug]/order/page.tsx` (fix 5)
  - `lib/native/useGatedActionResult.tsx` (fix 6)
- **Messages:**
  - `messages/en-GB.json`, plus split `messages/ns/en-GB/delivery.json` and `errorsKitchen.json` (and the en-US namespace copies the split writes)
  - `docs/i18n/english-only-keys.json`
- **Legal:** `content/legal/<54 locales>/privacy-policy.md`
- **Back-translations:** `docs/delivery-1c/privacy-back-translations/*.json` (54)
- **Harness modules and fixtures:**
  - new: `scripts/_named-delivery-1.cjs`, `scripts/fixtures/delivery-1-edits.json`
  - changed: `scripts/fixtures/delivery-1b-legal-edits.json` (plus 54 files), `scripts/_named-delivery-1b.cjs` (header), `scripts/_named-demo-v3-1.cjs`, `scripts/_dk2-named.cjs`, `scripts/_lp-till-pack-5-6.cjs`, `scripts/harnesses.json`
- **Harnesses:**
  - updated: `scripts/delivery-1.cjs`, `scripts/_delivery-1-live.cjs`, `scripts/delivery-1b-screens.cjs`
  - re-pinned: france-privacy-1, france-privacy-2, france-notes-1, till-pack-5-6, privacy-processors-1
  - restored to HEAD: `scripts/legal-follow-ups.cjs`

## 8 · SQL run

Every statement below was read-only (`BEGIN READ ONLY`, rolled back). No SQL wrote anything; the live run's writes went through the app's own routes on test-truck.

My own checks:

```sql
select id, name from trucks where delivery_on = true order by id;
-- → [{"id":"test-truck","name":"Pizza Kitchen"}]
select id, customer_name, status, payment_status from orders where event_id='7a3d0972-7879-4a24-9a42-2b3344fa568c' and status not in ('cancelled') order by created_at;
select o.id, o.order_key, o.status, o.slot, o.requested_slot, o.delivery_mins, o.delivery_due_at, o.event_id, o.created_at, e.event_name from orders o left join truck_events e on e.id=o.event_id where o.truck_id='test-truck' and o.order_type='delivery' and o.status not in ('cancelled','collected','rejected') and o.event_date='2026-12-15' order by o.created_at;
-- → ERR column e.event_name does not exist (nothing read; re-run below without it)
select o.id, o.customer_name, o.status, o.slot, o.delivery_mins, o.delivery_due_at, o.event_id, o.created_at from orders o where o.truck_id='test-truck' and o.order_type='delivery' and o.status not in ('cancelled','collected','rejected') and o.event_date='2026-12-15' order by o.created_at;
```

Run by `scripts/_delivery-1-live.cjs` ($1 = 'test-truck'):

```sql
select id, dashboard_token, country, plan, default_auto_open, default_auto_close from trucks where id = $1;
select delivery_on, delivery_radius_m, delivery_fee_minor, delivery_free_from_minor, delivery_min_order_minor, delivery_mins, delivery_max_per_30 from trucks where id = $1;
select id from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'delivery-1 test' and status in ('confirmed', 'open') order by created_at desc limit 1;
select order_key from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select count(*)::int n from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select o.stripe_charges_enabled from trucks t join operators o on o.id = t.operator_id where t.id = $1;
select customer_name, order_key, order_type, status, slot, total_minor, food_minor, delivery_fee_minor, delivery_mins, delivery_due_at, delivery_override, delivery_distance_m, delivery_address, delivery_note from orders where truck_id = $1 and event_id = $2 and created_at >= $3 order by created_at;
select count(*)::int as n from orders where truck_id = $1 and event_id = $2 and order_type = 'delivery' and (slot is null or delivery_due_at is null) and created_at >= $3;
select food_minor, delivery_fee_minor, total_minor, order_type from orders where order_key = $1;
select food_minor, delivery_fee_minor, total_minor from orders where order_key = $1;
select delivery_override, delivery_address, delivery_distance_m from orders where order_key = $1;
select slot, delivery_due_at from orders where order_key = $1;
select count(*)::int n, coalesce(sum(case when reverses_payment_id is not null then -abs(amount_minor) else amount_minor end),0)::int s from order_payments where order_key = $1;
select show_paid_step, completion_presses from trucks where id = $1;
select status, status_before_collected from orders where order_key = $1;
select status from orders where order_key = $1;
select id, delivery_on from trucks where id in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or name ilike 'Pizzeria Gusto%' or name ilike 'Pizza Pasta Mondo%';
select id from trucks where delivery_on = true;
```

Run by `scripts/delivery-1b-screens.cjs`:

```sql
select id, dashboard_token from trucks where id = $1;
select order_key from orders where truck_id = $1 and event_id = $2 and customer_name = 'Delivery Three' and status not in ('cancelled','rejected') order by created_at desc limit 1;
```

The legal harnesses ran their own read-only checks, as written in their files; none writes.

## Undo (only if Dominic asks)

**Code and harnesses.** Nothing is committed, so the round is undone by restoring these files:
- the code and message files listed in §7;
- `scripts/legal-follow-ups.cjs` needs nothing: it is already HEAD's text.

delivery-1/1b's own uncommitted work sits in the same files, so restore by hand (the edits are listed in §2) rather than with `git checkout`, which would also drop delivery-1, 1b and deals-1's edits.

**The 54 translations.** `scripts/_named-delivery-1b.cjs` gives HEAD's text back, file by file:

```js
const D = require('./scripts/_named-delivery-1b.cjs'), fs = require('fs')
for (const f of D.EDITED_FILES.filter(f => /content\/legal\/[a-z]{2,3}-[A-Z]{2}\//.test(f))) fs.writeFileSync(f, D.asBefore(f, fs.readFileSync(f, 'utf8')))
```

**Database.** No SQL wrote anything. The live run's test-truck orders on event `7a3d0972…` were placed and cancelled through the app, as in every earlier run. The next live run cancels any it left open.
