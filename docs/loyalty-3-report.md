# loyalty-3: loyalty card rename, phone numbers, the dashboard Loyalty panel, + Add order and checkout

26 December 2026 · branch `batch-2`, on top of loyalty-2, accounting-1 and reports-layout-1 · **not pushed, not deployed, nothing merged**.
The global loyalty switch (`platform_switches.loyalty_enabled`) is still **false**. All checks used the test truck in GB, or made-up fixtures.

## 0. Summary

- Everything in the brief is built and checked: items 1–7, the checks in 8 and the reports-layout-1 items in 9.
- **Migration:** 20261191 (`loyalty_card_keys`, `loyalty_card_events` and four functions) has run. It is additive and service-role only. The live loyalty tables were empty, so there was nothing to move.
- **Layout:** with the contact section closed, neither + Add order nor the Orders screen is any taller at any width (Step 0, §1).
- **Two things need your decision** (§12):
  - the time picker cuts off long slot labels at 170 px (you asked me to tell you);
  - at 1024 and 1512 the name and time stay stacked, because the Add order column there is 398 px, just under the 400 px threshold.
- **Translations:** all 80 new or changed strings are in all 54 bases and the Spanish regional files.
- **Harness re-run:** new failures none left: the run turned up 7 new failures, all of them checks that pinned the old wording or file layout, and each is re-pinned or fixed (§10).

**Formatting glitch in the brief (flagged as asked):** "…messages-parity checks and say which failures are new.9. FROM THE reports-layout-1
REVIEW" is missing a line break between item 8 and item 9. Nothing was lost or garbled; I read item 9 as its own section. No instructions
contradicted each other.

## 1. Step 0: layout before and after

Harness: `scripts/loyalty-3-layout.cjs` (`before` / `after`). Screenshots are in `docs/loyalty-3/before-*.png` and `after-*.png`; they are git-ignored, like every docs image.
Measures are in `docs/loyalty-3/before-measures.json` and `after-measures.json`.

What was shot: + Add order in pickup and delivery modes, empty and with 6 items, contact section closed and open; and the Orders screen. Each at 1024, 1280, 1512, iPad landscape, iPad portrait and 390.

- **Before:** 12 passed, 0 failed. **After:** 46 passed, 0 failed.
- **Nothing is taller with the contact section closed.** The Orders chrome and every Add order column are the same height or shorter, at every width.

Heights in px, before → after. `*` = name and time on one row.

| Width | Orders header / tab row / event bar / first card | Pickup empty | Pickup 6 | Pickup 6 + contact open | Delivery empty | Delivery 6 | Delivery 6 + contact open |
|---|---|---|---|---|---|---|---|
| 390 | 64 / 47 / 43 / 368 — unchanged | — | 260 → 260 | 441 → 441 | (sheet opens only with items) | 269 → 269 | 397 → 397 |
| 1024 | 64 / 47 / 55 / 383 — unchanged | 202 → 202 | 260 → 260 | 418 → 418 | 201 → 201 | 269 → 269 | 380 → 380 |
| 1280 | 64 / 47 / 55 / 383 — unchanged | 202 → 141* | 260 → 199* | 418 → 357* | 201 → 201 | 269 → 269 | 380 → 380 |
| 1512 | 64 / 47 / 55 / 383 — unchanged | 202 → 202 | 260 → 260 | 418 → 418 | 201 → 201 | 269 → 269 | 380 → 380 |
| iPad landscape | 64 / 47 / 55 / 383 — unchanged | 202 → 141* | 260 → 199* | 418 → 357* | 201 → 201 | 269 → 269 | 380 → 380 |
| iPad portrait | 64 / 47 / 55 / 383 — unchanged | 202 → 202 | 260 → 260 | 418 → 418 | 201 → 201 | 269 → 269 | 380 → 380 |

- **Orders tab row:** the Loyalty link does not overflow it at 1024, 1280, 1512 or iPad landscape (overflow 0). At 390 the overflow is 58 px, the same as before; it is not new.
- **Event bar (orders-screen harness):** `event-once-1-screens.cjs` passed 1108 of 1108. The bar's height matches the event-once-2 `before-heights.json` at all 88 width/scene points.

## 2. Migration 20261191 (run 26 December 2026, commit 838e5968)

`supabase/migrations/20261191_loyalty_3.sql`, run with `scripts/db-migrate.cjs` ("loyalty-3 self-check passed"; the self-check is rolled back).
The SQL was shown in chat while I worked. What it does:

- **`loyalty_card_keys`** (card_id, truck_id, kind `'email' | 'phone'`, key_hash):
  - unique on (truck_id, kind, key_hash);
  - each card's email key is backfilled from `loyalty_cards.email_hash`;
  - RLS on; no grants except to service_role.
- **`loyalty_card_events`** (card history: manual stamps, rewards used from the dashboard, and the "Phone number also used on another card" note):
  - RLS on, service role only.
- **New functions** (each `security invoker` with `search_path` pinned; execute revoked from public / anon / authenticated and granted to service_role only):
  - `loyalty_apply_stamp_3`: stamps by email and/or phone key: find by email, else by phone, else create; attach the missing key unless another card has it; if the two keys are on two cards, use the email's card and note it once.
  - `loyalty_manual_stamp`: + / − from the panel. It ignores one-per-visit, never goes below 0 and never takes back an earned reward.
  - `loyalty_use_reward_now`: "Use reward now" from the panel.
  - `loyalty_card_for_pass_2`: the Wallet pass looks up its card through the keys table.

**Checked afterwards (Supabase MCP, read-only):**
- the global switch is false;
- `loyalty_card_keys`, `loyalty_card_events` and `loyalty_cards` all have 0 rows, so there was nothing to move (as the brief expected);
- RLS is on for both new tables;
- the four functions can be run by service_role only.

## 3. Item 1: the rename

The product is now "Loyalty card" / "Loyalty cards" everywhere: screens, emails, Wallet labels, tickets and messages, in English and every translation. "Stamp" stays as the word for what customers collect.

**The 15 changed English strings** (from → to):

| Key | Before | Now |
|---|---|---|
| order.loyalty.cardTitle | {truck} stamp card | {truck} loyalty card |
| order.loyalty.linked | Your stamp card is linked to your email. No account needed. | Your loyalty card is linked to your email or phone number. No account needed. |
| order.loyalty.boxFrom | From your {truck} stamp card | From your {truck} loyalty card |
| order.loyalty.rewardLine | {reward} (stamp card reward) | {dish} (loyalty reward) |
| emailCustomer.loyaltyLine | {reward} (stamp card reward) | {dish} (loyalty reward) |
| manageSettings.loyalty.title | Stamp card | Loyalty card |
| manageSettings.loyalty.subtitle | One stamp per visit. Customers collect them with their email. | One stamp per visit. Customers collect them with their email or phone number. |
| manageSettings.loyalty.switchLabel | Stamp card on or off | Loyalty card on or off |
| manageSettings.loyalty.needReward | Choose a reward before switching the stamp card on. | Choose a reward before switching the loyalty card on. |
| manageSettings.loyalty.saved | Stamp card saved | Loyalty card saved |
| manageSettings.loyalty.previewCardTitle | {truck} stamp card | {truck} loyalty card |
| manageSettings.loyalty.saveFailed | Couldn’t save the stamp card. Please try again. | Couldn’t save the loyalty card. Please try again. |
| planFeatures.row.loyalty_stamp_cards.name | Digital loyalty stamp cards | Digital loyalty cards |
| planPrompt.features.loyalty.name | Stamp cards | Loyalty cards |
| featuresPage.detail.loyalty_stamp_cards | Reward repeat customers with digital stamp cards — collected and redeemed automatically. | Reward repeat customers with digital loyalty cards — loyalty stamps collected and rewards redeemed automatically. |

**Already in the brief's wording, so unchanged:**
- the Settings sub-tab "Loyalty" and the section title "Loyalty";
- the badge `orderCard.loyaltyBadge` "LOYALTY".

**Other renames (not text strings):**
- the Wallet pass download is now named `loyalty-card.pkpass` (was `stamp-card.pkpass`);
- the code comments that showed customer-facing wording now show the new words.

**New English strings:** 65 new keys. All 80 keys, with their exact English, are in `docs/loyalty-3/strings-en.json`. The main ones:
- **Dashboard panel** (`dashboard.loyalty.*`): "Loyalty", "✕", "Search name, email or phone", "Today" / "Reward ready" / "All", "Reward ready", "{n} of {target}", "Can't find someone? Type their full email or phone number.", "‹ All customers", "{contact} · {n} orders", "{n} of {target} on this card", "{reward} · ready · use by {date}", "Use reward now", "+ Add stamp", "− Remove stamp", the one-line confirms, "HISTORY" and the history lines (stamp with order and market, reward earned, reward used, stamp added / removed "by {name}", "Phone number also used on another card", a stamp taken back when its order was cancelled).
- **Add order line:** "✓ New loyalty card · first stamp when collected", "✓ Loyalty card found · {n} of {target} · stamp added when collected", "✓ Loyalty card found · 🎁 {reward} ready", "Use it", "✓ {reward} added", "Undo", "✓ Loyalty card found · already got a stamp for this visit".
- **Header and menu:** "Loyalty" in the link row and in the ? menu.
- **Checkout:** "for your confirmation and loyalty card", "🎁 {reward} is ready", "Use it", "✓ {reward} added", "Undo", "Free", "Your reward is ready: {reward}", "Next reward: {n} stamps to go".
- **Edit order:** "Remove the free {dish}? The customer gets their reward back.", with Remove / Keep.
- **Item 9c:** "Sending soon".

**Check:** no English customer- or truck-facing string says "stamp card" any more. `scripts/loyalty-3.cjs` §8 greps `messages/en-GB.json`, the order page, the dashboard, emails and the Wallet code; "loyalty stamps" is the only deliberate use. "stamp card" is left only in code comments and in internal key names such as `loyalty_stamp_cards`, which I did not rename because that would break stored plan rows.

## 4. Item 2: phone numbers as well as email

- **Normalising a phone number** (`lib/loyalty/contact.ts`): libphonenumber turns it into international format (E.164) using the truck's country, or the number's own country when it starts with `+`. Anything that isn't a possible number is not a key.
- **Hashing:** the E.164 number is hashed with the same keyed method as email, `emailHash(truckId, e164)`. The phone number is never stored for loyalty.
- **Stamping** (`loyalty_apply_stamp_3`):
  - find the card by email, else by phone, else create one;
  - attach whichever key is missing, unless another card already has it;
  - if the email and phone belong to two different cards, the email's card is used, the cards are not merged, and that card's history gets "Phone number also used on another card" (once per card).
- **Checkout and + Add order** find the card by whichever is typed, email or phone.
- **The checkout lookup** (`/api/orders/loyalty-reward`) still returns a ready reward only. It is still rate-limited by IP (~10 per 10 minutes); a phone lookup is one request and counts toward the same limit.
- **The reward-ready email** still goes only to an email address. A phone-only order gets no message, and no texts are sent. If a phone-only order completes a card that also has an email key, no email is sent either, because the email address isn't stored.
- **Wallet passes** stay email-only, as before.

### Privacy policy draft (loyalty-2 §7, updated). Still draft only.

The live policy and TERMS_VERSION are **not** changed. Suggested for section 4, after the review-request paragraph:

> **Loyalty cards.** If a food truck offers a loyalty card, you get one stamp per visit when an order with your email address or phone
> number is collected or delivered, and a reward after the number of stamps the truck sets. Your card can be linked to your email address
> and/or your phone number, but we don't store either for it: we keep a scrambled version of each, your stamp count, the rewards you have
> earned and used, and which orders earned a stamp. We email you once when a reward is ready, on the truck's behalf (only if the card has an
> email address; we never text you about it). We delete the record of which orders earned a stamp after 12 months, and your whole card —
> with any unused reward — after 24 months with no stamp or reward used. The truck can see your name, email or phone number, stamps and
> rewards. The truck decides whether to offer a loyalty card, and we run it on the truck's behalf.
>
> **Apple Wallet and Google Wallet.** If you add your loyalty card to Apple Wallet or Google Wallet, we create the pass only when you tap the
> button. The pass shows your stamps and rewards, never your email address or phone number; its QR code is a random code. To keep the pass
> up to date, Apple Wallet gives us a device identifier and a notification address for that pass, which we keep until you remove the pass or
> your card is deleted; with Google Wallet, Google stores the pass on our behalf. Apple and Google handle the pass under their own privacy
> policies.

Changes from the loyalty-2 draft:
- "Stamp cards" becomes "Loyalty cards";
- email and/or phone, both scrambled;
- the new last sentence, exactly as you wrote it (item 7e);
- the added sentence "The truck can see your name, email or phone number, stamps and rewards." (item 7e);
- the email-only note on the reward email.

When you approve it, the 54 translations, "Last updated", PRIVACY_UPDATED and TERMS_VERSION follow, as for reviews-1.

## 5. Item 3: the Orders screen and order cards

There is no change apart from the LOYALTY badge on a free dish. The badge was already in loyalty-2 and is checked again in `loyalty-3-screens` ("the order card shows the free dish with the LOYALTY badge (no other change)"). The Orders chrome is unchanged at every width (§1).

## 6. Item 4: the Loyalty panel

**When it shows:** only when the truck is on Pro or Unlimited, loyalty is switched on (global switch and the truck's own), and the truck is not a demo. The dashboard learns `truck.loyalty_panel` only then.

**Ways to open it:**
- **Laptop and iPad landscape:** a "Loyalty" link in the right-hand link row, before Kitchen screen. It shows from 1024 px.
- **Phone, and iPad portrait:** a "Loyalty" item in the ? user menu. **Decision:** in iPad portrait (768 px) the link row would overflow by 51 px, so portrait uses the menu, as a phone does.
- **From the loyalty line in + Add order:** opens straight to that customer.

**How it looks:**
- **Laptop and iPad:** a 460 px panel slides in from the right over a dimmed screen, with "✕". Escape also closes it.
- **Phone:** a full-height bottom sheet.
- Orders stay mounted and keep updating behind it.

**The list:**
- a search box ("Search name, email or phone") and the chips "Today" (the default) / "Reward ready" / "All";
- it covers this truck's customers from orders in the last 12 months, matched to cards by their keys;
- rows show the name, email or phone, "{n} of {target}" and the green "Reward ready" badge;
- typing a full email or phone number that isn't in the list still finds the card;
- footer: "Can't find someone? Type their full email or phone number.";
- the list is capped at 200 rows; the panel says "Showing the newest 200. Search to find others." past that. The 12-month order scan is cached for 60 s per truck.

**A customer's card:**
- "‹ All customers"; the name; "{email or phone} · {n} orders";
- the card itself (logo stamps, "{n} of {target} on this card");
- a ready reward as "{reward} · ready · use by {date}", with no date if it doesn't expire.

**Buttons:**
- orange "Use reward now", then "+ Add stamp" and "− Remove stamp", each with a one-line confirm (Yes / Cancel);
- manual stamps ignore one-per-visit;
- Remove is disabled at 0 on the current card and never removes an earned reward;
- a manual stamp that completes a card earns the reward but sends no email (it was given in person).

**HISTORY,** newest first:
- stamps, with order number and market;
- rewards earned and used;
- manual changes, with who made them: the staff or login name when known, else "Dashboard";
- the phone note;
- a stamp taken back when its order was cancelled.

**Actions:** new named dashboard actions `loyalty_lookup`, `loyalty_panel_list`, `loyalty_panel_customer` and `loyalty_panel_op`, in `app/api/dashboard/action/route.ts`. They have the same auth as the existing actions, and answer `{ enabled: false }` when loyalty is hidden.

## 7. Item 5: + Add order

**5a. Pickup: name and time on one row**
- The customer name (flexible) and the time picker (170 px) share a row once the Add order panel is at least 400 px wide (a container query); below 400 px they stay stacked.
- The buzzer field moves to its own row under them. **Decision:** three fields don't fit on one row.
- **Long slot labels do NOT read fully at 170 px.** You asked me to tell you. The picker has 122 px for text; only "⚡ ASAP" and plain "18:30 🟢" fit. These are cut (needed width in brackets):
  - "⚡ ASAP — 18:45" (130 px)
  - "18:30 🟡 Pizza 3/4" (153 px)
  - "⚠️ 21:05 · After closing" (173 px)
  - "× 18:30 🟢 Not enough time" (208 px)
  - "⚡ ASAP — over capacity (no slot fits)" (281 px)
  - "× 18:30 🟠❗ Pizza 3/4 · Not enough time" (309 px)
  
  When the picker is open, its list shows the full labels. Only the closed picker cuts them. (In the stacked iPad-portrait layout the two longest were already cut before loyalty-3.) Options are in §12.
- **Where the one-row layout actually applies:** only 1280 and iPad landscape. At 1024 and 1512 the Add order column is 398 px, 2 px under the threshold, so those stay stacked. See §12.

**5b. The loyalty line**
- The "Email / phone / notes" section stays collapsed by default.
- Once a valid email or phone number is typed in it, one full-width line appears directly under the email and phone fields. The lookup runs as you type (debounced, one lookup) and never creates anything. It reads one of:
  - "✓ New loyalty card · first stamp when collected" (not tappable: there is no card to open yet)
  - "✓ Loyalty card found · {n} of {target} · stamp added when collected"
  - "✓ Loyalty card found · 🎁 {reward} ready", with an orange "Use it": adds the dish at £0 with the LOYALTY badge, or makes it free if it's already in the basket
  - "✓ {reward} added", with "Undo"
  - "✓ Loyalty card found · already got a stamp for this visit"
- Tapping the line (not the button) opens the Loyalty panel for that customer.
- With the section closed nothing shows, so nothing changes height.
- Delivery mode shows the same line under its own email/phone fields.
- **Decision:** an amount-off reward, or a reward dish that is hidden or sold out, shows the "ready" line without "Use it". Staff use it from the panel instead.

**5c.** The order earns its stamp when collected, as normal. The reward is redeemed through the same server path as checkout.

## 8. Item 6: customer checkout

- When loyalty is on, the email hint reads "for your confirmation and loyalty card".
- Directly under the email field, **only when a ready reward exists** (found by email or phone), one row shows "🎁 {reward} is ready" with an orange "Use it".
- After tapping it:
  - a green row "✓ {reward} added" with "Undo";
  - in the order summary at the top ("{n} ITEMS"), the line "{dish} (loyalty reward)" priced "Free".
- **Decision:** "From your {truck} loyalty card" (your wording from item 1) is kept as a small second line inside the row.
- There was no separate "Stamp card: … · 1 per visit" line at checkout. The harness confirms none exists. There is no other layout change.

## 9. Item 7: fixes from the loyalty-2 review

- **a. Stamp circles:** up to 4 per row, or up to 5 for targets of 10, 15 or 20. Applied on the Settings preview, the confirmation card and the Wallet strip image (`lib/loyalty/rows.ts`, shared by all three).
  - **Decision:** rows are balanced, not filled left to right: 6 → 3+3, 7 → 4+3, 9 → 3+3+3, 11 → 4+4+3, 13 → 4+3+3+3, 17 → 4+4+3+3+3.
  - On the Wallet strip, 20 stamps (four rows of 5) make small circles.
- **b. Card colour:** taken from the logo as before, then darkened automatically until white text has at least 4.5:1 contrast. With no logo the card is navy #0F2440.
- **c. Confirmation with a ready reward:** "Your reward is ready: {reward}" first, then "Next reward: {n} stamps to go". It never shows "0 stamps · …".
- **d. Editing an order with a reward line:**
  - the reward line's price can't be changed (no price box, no +);
  - removing it asks "Remove the free {dish}? The customer gets their reward back." (Remove / Keep) and gives the reward back, as a full refund does.
- **e. Privacy draft:** done, see §4. Still draft only; the live policy and TERMS_VERSION are unchanged.

## 10. Item 9: from the reports-layout-1 review

- **a.** Pay as you go keeps the prep-only Next market card in Reports › Forecasts. No change.
- **b.** "Send now" is removed from Settings › Accounting. It stays on Reports › Accounting, and Settings keeps "See what's been sent ›".
- **c.** In Reports › Accounting › Daily summaries:
  - when the truck is connected, a day that is complete but not yet sent shows "Sending soon";
  - with no connection, the status stays blank;
  - with a paused connection, a day that isn't closed also stays blank.

## 11. Checks and re-runs

All checks used the test truck in GB or made-up fixtures. Nothing reached a live truck.

**New harnesses:**

| Harness | Result | What it covers |
|---|---|---|
| `scripts/loyalty-3.cjs` (logic) | **86 passed, 0 failed** | Migration shape; phone normalisation and hashing; stamping (walk-up phone only; phone then email linked later; email and phone on two cards: not merged, noted once); checkout by phone and the shared rate limit; the Add order lookup states; the panel (list, filters, search by name / email / phone / an old full email or phone, customer, history, buttons, disabled remove, reward never removed); review fixes a–d; the rename and every key in every base; hidden on Pay as you go, on a demo, with the global switch off and with the truck's switch off; item 9. |
| `scripts/loyalty-3-screens.cjs` (browser, dev server) | **161 passed, 0 failed** | At 1280, iPad portrait and 390: the panel from the link, the menu and the line; filters, search, confirms, history, the Orders screen behind it; every loyalty-line state incl. Use it / Undo and opening the panel; the Edit order reward line and its confirm; hidden when loyalty is off; checkout label, row (by email and by phone), Use it, Undo, the "(loyalty reward)" Free line; the ready-first confirmation; the navy card and two rows of 4. |
| `scripts/loyalty-3-layout.cjs` (Step 0) | before 12/0 · after **46/0** | §1 |

**Existing checks re-run:**

| Harness | Result | Re-pins |
|---|---|---|
| loyalty-1.cjs | **81 passed, 0 failed** | lookups by key (`keysOf`), the new tables in the fake database |
| loyalty-2.cjs | **121 passed, 0 failed** | key-based lookups; the new wording |
| loyalty-2-wallet.cjs | **87 passed, 0 failed** | 20 stamps = four rows of 5 |
| loyalty-2-screens.cjs | **130 passed, 0 failed** | Settings title "Loyalty card", subtitle with phone; the checkout row, Undo, "(loyalty reward)" Free, ready-first confirmation |
| add-order fit (add-order-render, add-order-fit-message, add-order-refresh, add-order-refresh-inputs) | add-order-fit-message passes. add-order-render, add-order-refresh and add-order-refresh-inputs fail to compile exactly as they do at a7307474 (a TypeScript `Intl.ListFormat` error in components/PlanPrompt.tsx inside their bundled variants). Old, not new. The Add order layout itself is covered by loyalty-3-layout (§1). | — |
| orders screen: event-once-1-screens.cjs | **1108 passed, 0 failed**; event bar height identical at 88 points | — |
| checkout: order-page-1-screens.cjs | **not run**: it needs a full production build, which the brief rules out; checkout is covered by loyalty-2-screens and loyalty-3-screens | — |
| messages-parity.cjs | 73 failed, the **same 73 as at a7307474** (0 new) | loyalty-3 strings named as new wording in `_messages-parity-1e.cjs`, as loyalty-2 and accounting-1 did |
| messages-keys-used.cjs | 5 failed, the **same 5 as before**: fil-PH, hi-IN, ta-LK, ur-PK and vi-VN, which the brief says to skip | — |
| messages-split.cjs | 4 failed, the **same 4 as before** | fixed one new failure: the dashboard page now imports the `orderCard` catalogue |
| accounting-1-screens.cjs | **106 passed, 0 failed** | no Send now in Settings |
| reports-layout-1.cjs | **74 passed, 0 failed** | "Sending soon" days |
| reports-layout-1-screens.cjs | **232 passed, 0 failed** | "Sending soon" row; blank when not connected |

**Wider re-run:** I re-ran the 188 listed harnesses that read a changed file, messages, i18n or loyalty code, one at a time, and compared them with the same list at `a7307474` (a clean worktree).

- **Base:** 108 failed. **Branch, first pass:** 112 failed. The differences:

| Harness | Why it failed | Now |
|---|---|---|
| loyalty-2.cjs | its translation check compared the 15 reworded keys with loyalty-2's old English ({reward} vs {dish}) and old regional words | re-pinned to docs/loyalty-3/strings-en.json → 121/0 |
| delivery-1.cjs | the Add order field-order check looked for the old pickup name / slot markup (5a moved them into one row) | re-pinned, same order on screen → 104/104 |
| plan-feature-order.cjs | expected the row "Digital loyalty stamp cards" | re-pinned to "Digital loyalty cards" → 41/41 |
| canada-1.cjs | en-CA reads en-US first, and my new en-US history line says "canceled" | **fixed**: en-CA override "cancelled" → back to its old 49/36 |
| reviews-weather-1.cjs | lib/loyalty/keys.ts and panel.ts import the shared emailHash from lib/reviews | allowed, as loyalty-2's files were → 79/0 |
| till-pack-4.cjs | its I7 check counts uncommitted screen files as till-pack-4's | passes once committed → 56/0 |
| messages-split.cjs (found in the direct check, before the wide run) | the dashboard page read `orderCard` without importing its catalogue | **fixed** → back to its old 4 failures |
| event-types-render.cjs | the base failed only because the clean worktree has no `.next/static`; it passes on the branch | not a change |

- The other 106 failures are the same harnesses failing the same way at a7307474, including messages-parity (the same 73), messages-keys-used (the 5 skipped locales) and messages-split (the same 4).
- `language-phase-1d2` crashes at the same line in both. It also rewrites a fixture as it goes; I restored that file.

**Other checks:**
- `npx tsc --noEmit` is clean.
- ESLint on the changed files: 270 problems, the same as the base, with no file worse. I fixed two new ones (StampCard reassigning a variable; an unused variable in panel.ts).
- `split-messages --check`: 136 namespaces match.

## 12. Decisions for you

Questions, answerable as plain text:

**Q1. Slot labels cut at 170 px.** Options:
- A: keep 170 px and the cut labels (the open list shows them in full);
- B: widen the picker to about 210 px, which fits everything except the two long "Not enough time" / "over capacity" labels;
- C: shorten the closed label to the time and one icon, with the full label in the open list only.

**Q2. The 400 px threshold.** At 1024 and 1512 the Add order column is 398 px, so name and time stay stacked there. Options:
- A: leave it at 400;
- B: lower it to 390 px, so all laptop widths get the one-row layout. With 120 px for text, B cuts labels a little more.

**Q3. Translations worth a native check** (notes below): ja-JP ロイヤルティカード; zh-HK 會員獎賞卡; nl-NL "spaarkaart"; th-TH and zh-TW kept their existing everyday terms.

**Built my way; say if you want them changed:**
1. In iPad portrait, the Loyalty link lives in the ? menu (the link row would overflow by 51 px).
2. The buzzer gets its own row under name and time.
3. Stamp rows are balanced (7 → 4+3, not 4+3 left-aligned from a full row), and the Wallet circles are small at 20 stamps.
4. Amount-off rewards, and a hidden or sold-out reward dish, have no "Use it" in + Add order; staff use the panel.
5. "From your {truck} loyalty card" is a small second line inside the checkout rows.
6. The "New loyalty card" line isn't tappable, because there is no card yet.
7. The phone note is written once per card, not once per order.
8. A stamp taken back after a cancellation shows in HISTORY.
9. The internal reason name `no_email` is kept for "no contact".
10. A phone-only order never triggers the reward email, even when the card also has an email key.
11. Manual stamps that complete a card send no email.
12. The Wallet download is named `loyalty-card.pkpass`.
13. The glossary (`lib/i18n/glossary/*.json`) still has its "Loyalty stamp card" concept entries. It isn't shown to anyone; it is left for the next glossary pass.

## 13. Translations

All 80 keys are translated into all 54 used bases, in six batches of nine, each checked for:
- placeholders the same as English;
- plural shapes valid for the locale;
- no English left.

**Regional overrides:**
- **es-AR, es-UY, es-PY (voseo):** 15 keys. Imperatives such as "Intentá de nuevo" / "Escribí", plus "Agregar", which these files already use.
- **es-MX:** 7 keys ("Agregar", "platillo").
- The old "tarjeta de sellos" overrides are gone from every Spanish file.
- **en-US:** "canceled" in the history line.
- **de-CH:** "Schliessen".
- **en-CA:** "cancelled", because en-CA reads en-US first.

Skipped as the brief says: fil-PH, hi-IN, ta-LK, ur-PK, vi-VN.

Where a locale's other strings still named the old product, the translators fixed those too. These are extra keys outside the 80: de-DE, fi-FI and he-IL `manageSettings.loyalty.previewNote`, and zh-HK the same key.

**Translator notes worth a native check:**
- ja-JP ロイヤルティカード (doubtful; ポイントカード is the everyday word);
- zh-HK 會員獎賞卡 (the most doubtful; 獎賞卡 is the alternative);
- nl-NL kept "spaarkaart" (the app's existing word);
- th-TH kept บัตรสะสมแต้ม and zh-TW kept 集點卡 (their everyday terms; the zh-TW stamp buttons read "+ 加一點" / "− 扣一點");
- ko-KR 단골 카드;
- si-LK: all 15 changed strings reworded;
- bg-BG "Keep" changed by me to "Остави";
- fr-FR, ro-RO: Undo and Cancel are the same word, as elsewhere in the app;
- sr-RS and bs-BA headers are long ("Program lojalnosti");
- sw-TZ "mihuri" now used everywhere;
- uz-UZ "muhr" everywhere;
- tr-TR writes the counter "{n}/{target}".

## 14. Files

**New:**
- `lib/loyalty/contact.ts`, `keys.ts`, `rows.ts`, `panel.ts`
- `components/dashboard/LoyaltyPanel.tsx`
- `supabase/migrations/20261191_loyalty_3.sql`
- `scripts/loyalty-3.cjs`, `loyalty-3-screens.cjs`, `loyalty-3-layout.cjs`, `_loyalty-3-rpc.cjs`, `_named-loyalty-3.cjs`, `fixtures/loyalty-3-edits.json`
- `docs/loyalty-3/strings-en.json`, the measures files, this report

**Changed (app):**
- **Loyalty library:** `lib/loyalty/` model, store, run, service, checkout, mark and view; `wallet/` apple, data, server and strip; `lib/email.ts`.
- **API routes:**
  - `app/api/dashboard/action/route.ts` and `app/api/dashboard/route.ts`;
  - `app/api/menu/[truckId]/route.ts`;
  - `app/api/orders/loyalty-reward/route.ts` and `app/api/orders/submit/route.ts`.
- **Pages:** `app/(app)/dashboard/[token]/page.tsx` and `app/(app)/trucks/[slug]/order/page.tsx`.
- **Components:**
  - `components/dashboard/` AddOrderPanel, UserMenu and types;
  - `components/loyalty/` StampCard and OrderStampCard;
  - `components/manage/AccountingSettings.tsx` and `components/manage/reports/ReportsAccounting.tsx`.
- **Other:** `lib/accounting/history.ts`; `messages/*.json` and `messages/ns/**`.

**Changed (harnesses):**
- loyalty-1, loyalty-2, loyalty-2-wallet and loyalty-2-screens;
- accounting-1-screens; reports-layout-1 and reports-layout-1-screens;
- `_named-reports-layout-1`, `_messages-parity-1e` and `harnesses.json`;
- `docs/reports-layout-1/history-example.json`: the harness now writes the 'sending' status. Kept, because it shows the new logic.

**Commits:** 
- `838e5968`: migration 20261191
- `83ced165`: app code and translations
- `4760c159`: item 9 (Settings › Accounting, "Sending soon") with its harness re-pins
- `cc64f7c1`: loyalty-3 harnesses and re-pins
- `4e9aa1ae`: loyalty-2-screens results
- the report commit that follows them

All are on `batch-2` and none are pushed.

## 15. Undo (only if Dominic asks)

The code is in the commits above (revert them). The database part, which is safe because the tables are empty while the switch is off:

```sql
drop function if exists public.loyalty_apply_stamp_3(text, text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, timestamptz, timestamptz);
drop function if exists public.loyalty_manual_stamp(uuid, text, integer, text, integer, text, text, uuid, text, integer, integer, text, timestamptz);
drop function if exists public.loyalty_use_reward_now(uuid, text, text, timestamptz);
drop function if exists public.loyalty_card_for_pass_2(text, text);
drop table if exists public.loyalty_card_events;
drop table if exists public.loyalty_card_keys;
```

The argument lists are copied from `supabase/migrations/20261191_loyalty_3.sql`.
