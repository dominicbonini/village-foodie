# deals-1: deal slots with a quantity and sub-categories

**Date:** 15 December 2026. **Branch:** batch-2, single localhost. **Status:** built and tested end to end. Nothing is deployed and nothing is pushed. One commit exists: the migration on its own (**7c99d349**), as db-migrate requires. All other changes are uncommitted in the working tree.

## Results

| Check | Result |
|---|---|
| `npx tsc --noEmit -p .` | clean (no output) |
| `node scripts/deals-1.cjs` (pure) | **66 passed, 0 failed** |
| `scripts/_deals-1-live.cjs` (test-truck, real routes) | **42 passed, 0 failed** (`docs/deals-1/live-log.txt`) |
| `scripts/deals-1-screens.cjs` (Playwright) | **40 passed, 0 failed, 25 screenshots** (`docs/deals-1/screens-log.txt`) |
| translation-check, every language base plus es-UY and es-PY | Structural 0 everywhere except 5 languages (see below) |
| messages-split, ui-literals, messages-parity | no failure from deals-1 (see "Checks") |

The brief arrived intact and nothing in it contradicted itself.

---

## 1. Data (migration 20261170, applied)

`bundles_db` gains 12 columns. Nothing else changes.

- **`slot_N_qty`** (`smallint NOT NULL DEFAULT 1`, 1–20) is how many dishes the customer picks in slot N.
- **`slot_N_choices`** (`jsonb NULL`) is what slot N can be filled from:
  - `[{category_id}]` is a whole category, including sub-categories added later.
  - `[{category_id, subcategory_id}]` is that sub-category only.
  - `NULL` means the slot works as today, from `slot_N_category`.
- **`slot_N_category`** is untouched. The app keeps it set to the slug of the slot's first chosen category, so the deployed code still works on every deal.
- Two checks:
  - `bundles_db_slot_qty_chk`: every qty is between 1 and 20.
  - `bundles_db_slot_choices_chk`: each choices value is null or an array.

**Existing deals are not rewritten.** Before the run, all 6 deals in the database had qty 1 and no choices (`unchanged 6 / all_deals 6`). Pizzeria Gusto has no deals, and no order has ever carried a deal.

**Old-style and new-style deals.** A deal is **new-style** if any used slot has choices or a qty above 1 (`isNewStyleDeal`, `lib/deal-slots.ts`). Every other deal is **old-style** and goes through exactly the old code paths. This covers every existing deal, and any deal saved by the deployed editor.

**How picks are stored.** Each pick is stored as its own key in the order's `deals[].slots`:
- Pick 1 of slot `i` keeps the old key `"i"`.
- Later picks are `"i.01"`, `"i.02"`, and so on.

So an old order (one key per slot) reads exactly as before. Everything that counts slot values (stock, option stock, capacity via `normaliseOrderLines`, forecast, tax split, `till_sealed_lines`) counts every pick with no change.

**How picks are displayed.** Every display goes through `groupDealPicks`. It merges repeats of the same dish, with the same options and note, within one slot ("Margherita, Pepperoni, Margherita" becomes "2× Margherita, Pepperoni"). It never merges across slots. An old deal therefore shows one line per slot, exactly as before.

**A deleted choice hides the deal.** If a chosen category or sub-category is deleted (soft-deleted), the deal is hidden from customers. Manage shows the existing stockWarning message, naming the slot ("Sides › Chips"). The deal is never silently changed.

## 2. Manage editor (`components/manage/DealSlotsEditor.tsx`)

- **Slot rows.** Each row has the dropdown-style button and a − 1 + stepper under **"How many"**:
  - The button shows "— Not used —" or the slot's label.
  - The stepper is greyed while the slot is not used.
- **Panel.** The button opens **"Slot {n} – what can they choose?"**, with the help line **"Tick a whole category, or just some of its sub-categories."**
  - Categories are bold, with their sub-categories indented below.
  - A ticked category shows **"all"**, and its sub-categories appear ticked in a lighter shade.
  - Under the list: **"Shows as: {label}"**, then **Done**.
- **Labels.**
  - Several choices are joined with Intl.ListFormat disjunction: "Pizza, Pasta or Panini" (French: "ou").
  - A sub-category reads "Sides › Chips".
- **Summary.** **"Customers choose 12 items: 4 Pizza, Pasta or Panini · 2 Chips · 2 Mozzarella fritta · 4 Drinks"**. The summary uses a sub-category's own name, as in the brief.
- **Original price** (blank = auto) counts quantities. The customer page showed "Save £10.01" for Family Deal: £59.00 of picks minus £48.99.
- **Rest of the modal.** Everything else is unchanged.
- **What gets saved.** The editor sends choices only when a slot was changed, or for a new deal. An old deal opened and saved without touching its slots is written exactly as before.
- **Server side.** In `/api/manage`, `upsert_bundle`:
  - keeps only this truck's live categories and sub-categories;
  - drops duplicates, and drops a sub-category already covered by its whole category;
  - clamps the quantity to 1–20;
  - writes `slot_N_category` from the first choice.

## 3. DealsModal (customer page and dashboard Add order)

- **Slot heading.** Each slot shows its label, with **"{x} of {n}"** on the right. It turns green with ✓ when the slot is complete.
- **Pickers.** Each slot has n pickers, **"Choose {i} of {n}…"**. Each pick has today's options, modifiers and note.
- **Auto-fill.** A slot that can only be one dish is filled automatically and shows **"Chips × 2 ✓"**. Required modifiers are still choosable, one block per pick.
- **Basket prefill.** Basket units fill picks across the whole deal; one-dish slots are filled after that.
- **Max deals from the basket.** `maxDealsFromBasket` counts quantities.
- **Apply.** **"Apply deal · {price}"** stays disabled until every pick is made.
- **Old deals.** An old deal's modal markup is unchanged (✓ circle, uppercase category, "Choose {category}…").

## 4. Server and display

- **Validation.** `/api/orders/submit`, and the dashboard's `manual` (Add order) and `edit` actions, call `checkDealPicks` (`lib/deal-slots-resolve.ts`).
  - **What it checks.** A new-style deal must carry exactly its pick keys. Each pick must be a live dish of this truck, from that slot's choices. Option and note keys must belong to those picks.
  - **Refusal.** Anything else gets **400 `deal_pick_invalid`**:
    - customer: "Some {deal} choices aren’t available. Please choose again."
    - kitchen: "… Choose again."
  - **Fails closed.** A catalogue read error refuses the order.
  - **Pricing** is unchanged (repriceOrder).
  - **Edits.** An edit only checks deals that changed.
- **Stock, option stock and capacity** count every pick, measured live (section 7).
- **Display.** Picks are grouped in:
  - the dashboard card (Full and Cook) and KDS
  - the printed ticket ("  - 4x Buscaiola", using the item line's own words)
  - emails, HTML and text ("Family Deal: 2× Buscaiola, Carbonara, …")
  - the order page's basket, Formules list and confirmation/receipt view
  - Add order's basket
  - the dashboard's edit modal

  Refunds are amount-based, and till records copy the slots object whole, so neither needed a change.
- **Old orders display exactly as today.** The printed ticket and the email order rows of a legacy deal are **byte-identical** to HEAD's code. The pure check renders both. The legacy dashboard card still prints "1× {dish}", as HEAD did.

## 5. New wording (16 keys, every language)

**English (en-GB)**
- `deals`: slotProgress "{x} of {n}", choosePick "Choose {i} of {n}…", autoFilled "{dish} × {n}", qtyLabel "{qty} {label}", subLabel "{category} › {sub}"
- `manageDeals`: howMany "How many", slotPanelTitle "Slot {n} – what can they choose?", slotPanelHelp "Tick a whole category, or just some of its sub-categories.", all "all", showsAs "Shows as: {label}", done "Done", summary (plural) "Customers choose {count} item(s): {parts}", fewer "Fewer", more "More"
- `errorsCustomer.deal_pick_invalid`, `errorsKitchen.deal_pick_invalid`

**en-US:** slotPanelHelp reads "Check a whole category…".

**Translation, by the project's usual method.** Four translator agents each took a batch of language bases.
- Each reused the file's own words for "slot", "sub-category" and "Done", and the plural categories from that file's `manageDeals.count`.
- All 59 bases got the 16 keys. es-AR, es-UY and es-PY got voseo overrides (Elegí / Marcá / Volvé a elegir).
- es-MX, pt-AO and de-CH needed nothing: no combo/menu wording or ß in the new keys.
- Back-translations were added to `docs/i18n/back/<locale>.json` for all 62 files (format round-trips).

**Points a native speaker might check**
- Several languages start the error with "{deal}: …" so the deal name never needs a case ending.
- fi, et, tr, hu, az, mn, ja, zh, ko, vi, km, lo and am show progress as "{x}/{n}".
- ja, ko, th, lo, km, sw and zh reorder qtyLabel, for example `{label} {qty}点`.
- Sinhala, Tamil, Mongolian and Armenian are the least certain.

**Dev server.** The new non-English words may need a dev-server restart to show (the memory note on dev-server stale messages). I did **not** restart it.

## 6. Files

**New**
- `lib/deal-slots.ts`: shared and pure. Pick keys and their order, `groupDealPicks`, labels, `isNewStyleDeal`, `uiSlotsOf`, `maxDealsFromBasket`.
- `lib/deal-slots-resolve.ts`: server side. `resolveDealSlots`, `unavailableSlot`, `checkDealPicks`, `loadDealCatalog`.
- `components/manage/DealSlotsEditor.tsx`
- `supabase/migrations/20261170_deals_1.sql` (committed, 7c99d349)
- `scripts/deals-1.cjs` (pure; listed in `scripts/harnesses.json`)
- `scripts/_deals-1-live.cjs` and `scripts/deals-1-screens.cjs` (both listed under operational/screens exclusions)
- `docs/deals-1/`: logs, ticket text, the captured customer email HTML, live-event and live-orders JSON, and 25 PNGs (git-ignored)

**Changed (small targeted edits in shared files)**
- `app/api/menu/[truckId]/route.ts`
- `app/api/manage/route.ts`
- `app/api/orders/submit/route.ts`
- `app/api/dashboard/action/route.ts`
- `components/dashboard/types.ts`
- `components/dashboard/DealsModal.tsx`
- `app/(app)/manage/[token]/page.tsx`
- `components/dashboard/OrderCard.tsx`
- `lib/printing/ticket.ts` (deal lines only)
- `lib/email.ts`
- `app/(app)/trucks/[slug]/order/page.tsx`
- `components/dashboard/AddOrderPanel.tsx`
- `app/(app)/dashboard/[token]/page.tsx`
- `lib/i18n/namespaces.ts` (Manage gets `deals`)
- `messages/*.json`: en-GB, en-US, 59 bases, es-AR/UY/PY
- `docs/i18n/back/*.json`
- `messages/ns/**` and `lib/i18n/catalog/*` (generated by split-messages)
- `scripts/_messages-parity-1e.cjs`: a NEW_WORDING block
- `scripts/harnesses.json`

**Untracked files created by split-messages.** Running `split-messages` also generated `messages/ns/en-GB/delivery.json`, `messages/ns/en-US/delivery.json` and `lib/i18n/catalog/delivery.ts`. They are untracked. They come from the delivery agent's `delivery` namespace in en-GB.json; it would generate them the same way. I did not edit them.

## 7. Tests on test-truck (Pizza Kitchen)

**Set-up.** Everything was created through `/api/manage` run in-process. Its access check is replaced, for test-truck only, because Manage now needs a signed-in owner.
- **Menu:**
  - categories Pasta, Panini and Sides
  - sub-categories Sides › Chips, Sides › Mozzarella fritta and Desserts › Cannoli
  - dishes Carbonara, Lasagne, Caprese Panini, Garlic bread, Chips, Mozzarella fritta (default stock 40) and Cannoli (default stock 60)
- **The four deals of the brief:**
  - Italian Job £20.99
  - Share for Two £25.99
  - Family Deal £48.99
  - Party Job £99
- **"Old Style Duo"** (pizza + drinks, £11), saved exactly as the deployed editor saves a deal.
- **One confirmed event today, "deals-1 test"** (21:00–23:59), created through `upsert_event`. The delivery agent's three events were left alone.

**No email left the machine.** `fetch` was wrapped so only Supabase was reached. The Brevo email was captured, never sent.

**What was checked**
- **Editor** (1440 px): the card labels; the rows 4 · 2 · 2 · 4; the greyed "Not used" steppers; the panel title, help line, "all" with lighter sub-categories, and "Shows as"; "Pizza or Sides"; the stepper updating the summary; the old deal opening as "Pizza ▾ 1 / Drinks ▾ 1".
- **Customer page at 390 px**:
  - Family Deal: auto-fills "Chips × 2 ✓" and "Mozzarella fritta × 2 ✓"; "0 of 4"; four "Choose i of 4…" pickers; partial picks keep Apply disabled; complete shows "Apply deal · £48.99".
  - Applied: shows "Margherita × 2 + … + Chips × 2 …".
  - Share for Two prefilled from the basket.
  - Italian Job labels "Pizza, Pasta or Panini / Sides / Drinks / Desserts".
  - Party Job "Cannoli × 10 ✓" with 10 + 5 pickers.
- **Add order at 1440 px:**
  - the deal list chips
  - prefill of two basket Margherita
  - Apply disabled until complete
  - the basket grouped
- **Tampered picks refused** with 400 `deal_pick_invalid`, and nothing stored:
  - Garlic bread in the Chips slot
  - three drinks where the deal has four
  - a fifth main
  - Tiramisu as a main
  - Carbonara as a drink (Add order)
  - Chips as a main (edit)
- **Stock and capacity:**
  - Mozzarella fritta 37 → 35 for the Family Deal (two picks).
  - Cannoli 50 → 40 for the Party Job (ten picks), Mozzarella fritta 35 → 34 (one).
  - Capacity via `normaliseOrderLines`: Party Job is 25 units, 10 of them pizza.
  - `till_sealed_lines` copies the slots whole.
- **Dashboard card, and KDS Full and Cook:** "2× Buscaiola", "2× Chips", the note on Carbonara, "10× Cannoli", the ten mains grouped "4× / 3× / 3×". The old-style card shows "1× Cantanapoli / 1× Sprite / no ice", as before.
- **Ticket text** (`docs/deals-1/ticket-*.txt`): "  - 2x Buscaiola … 2x Coca-cola", the note under Carbonara, "  - 10x Cannoli". The old-style ticket is unchanged.
- **Emails:** the customer confirmation reads "Family Deal: 2× Buscaiola, Carbonara, Caprese Panini, 2× Chips, 2× Mozzarella fritta, 2× Coca-cola, Fanta, Sprite". The operator's new-order email uses the same row code, which the pure check covers. test-truck sent no operator copy.
- **An edit:** the second drink changed from Fanta to Coca-cola, and the other five picks were kept.
- **A refund:** marked paid in cash, then a £5 counter refund.
- **Old-style deal:** its API payload has no `deal_slots` key. App Tester's deals were read only, and also had none. Its order (positional keys "0", "1") was accepted as before.

**Orders left on test-truck's "deals-1 test" event.** These are test orders: Family Fiona, Party Pat, Share Sam and Old Olive. Earlier re-runs' orders were cancelled through the app.

## 8. Checks run, and failures that are not deals-1's

- **tsc:** clean.
- **messages-split:** 5 failures, none from deals-1:
  - `delivery` namespace catalog imports and NAMESPACES entries (the delivery agent's work in progress);
  - `privateEvents` on the KDS page;
  - `errorsOnboarding` on Manage;
  - `kitchenModals` in AddOrderPanel;
  - three landing/demo files.

  I fixed the two that were mine: `deals` in NAMESPACES.manage, and catalog imports written without a trailing comment.
- **ui-literals:** 2 failures, in `components/menu/MenuPageCards.tsx` and `components/public/landing/TestimonialNew.tsx` (not mine). The deals-1 files carry no inline text.
- **translation-check:** Structural 0 for every base and es-UY/PY, except vi-VN, hi-IN, ur-PK, fil-PH and ta-LK. Those five have 88 missing each, all in the delivery agent's new namespaces (delivery 132 keys, charges, errors, manageSettings, …). All 16 deals-1 keys are present in every language.
- **Related harnesses** (order-charges, france-vat-1, france-receipts-1, france-notes-1, printing-escpos-identity, money-sweep-parity, audit-fixes, costs-accounts-1): failures, none deal-related.
  - **Translator in harness bundles.** `INVALID_MESSAGE` from the translator inside the harness bundles makes emails and tickets print message keys ("ticket.orderNumber"). printing-escpos-identity's own HEAD-vs-tree control fails the same way, and order-charges' key-subject failures also occur on an exported HEAD copy. So this is environmental, not from this work.
  - **Delivery fields.** The extra order-charges failures are the delivery agent's `delivery_fee_minor`.
  - **costs-accounts-1:** its till-pack-2 reverse patch no longer applies to the dashboard action route.
- **Fixed in my file.** printing-escpos-identity compiles `lib/deal-slots.ts` with an older TypeScript lib. `Intl.ListFormat` is now reached through a local type.
- **Re-pinning.** The pinned harnesses that compare email.ts, ticket.ts, OrderCard or the dashboard action route against a frozen "before" will need re-pinning together with delivery-1's changes. I did not re-pin them.

## 9. Open items

1. **Old-style deals are not checked by the server** (kept byte-for-byte as before). A tampered old-style deal is accepted exactly as today. Turning the check on for them would change today's behaviour, so I left that to you.
2. **Existing bug with old deals:** the old customer modal matches `slot_N_category` (a slug, e.g. `dough-balls`) against the lowercased category *name* ("dough balls"). A multi-word category in an old deal never matches. New-style deals use ids, so they don't have this bug. Not fixed.
3. **Existing:** renaming a category changes its slug, which leaves an old deal's `slot_N_category` stale. New-style deals hold category ids and keep working. Their `slot_N_category` (for the deployed code) is refreshed the next time the deal is saved.
4. **Where the line moved since the brief.** The summary uses a sub-category's own name ("2 Chips"), as quoted in the brief. The slot button and the customer heading use "Sides › Chips".
5. **Unused code.** `maxDealsApplicable` on the order page was already unused before this work. Its new-style branch is there but nothing calls it. `maxDealsFromBasket` (lib) is the tested version.
6. **New deals apply to new events.** The four test deals and Old Style Duo have `apply_to_new_events: true`, the editor's default. An event the delivery agent creates on test-truck from now on will carry them.
7. **Dev server.** It may need a restart for the new non-English words (not done).
8. **Supabase MCP.** The MCP check was not done: it needs sign-in in this session. Verification used read-only SQL through pg.

## 10. Manual-ready notes (for the next reference manual round; docs/reference-manual.md not edited)

- **Deals: How many and sub-categories.** Each of a deal's six slots has a quantity (1–20, "How many"). A slot can be filled from one or more whole categories, or from chosen sub-categories:
  - A whole category includes sub-categories added later.
  - Labels read "Pizza, Pasta or Panini" and "Sides › Chips".
  - The editor summary reads "Customers choose 12 items: 4 Pizza, Pasta or Panini · 2 Chips · …".
- **Customer and Add order.** One picker per pick, "Choose i of n…", with "x of n" progress (green ✓ when complete). A one-dish slot fills itself ("Chips × 2 ✓"). Basket items fill picks first. "Apply deal" stays disabled until every pick is made.
- **Display and storage.** Picks are stored separately and shown grouped everywhere ("4× Margherita") on the dashboard, KDS, tickets, emails, receipts and edits.
- **Server refusal.** The server refuses a pick that is not allowed, with "Some {deal} choices aren’t available. Please choose again."
- **Deleted choice.** A deal whose chosen category or sub-category is deleted is hidden, with the usual warning naming it.
- **Deals from before** behave exactly as before: no quantities, whole categories, no new server check.

## 11. SQL run

**The migration:** `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261170_deals_1.sql`. Its output: "applied — one transaction, no error". The file is quoted in full in the chat reply and lives at `supabase/migrations/20261170_deals_1.sql`.

**Read-only checks** (BEGIN READ ONLY):
- the information_schema column check and the unchanged/all_deals count (both in the file's VERIFY block)
- bundles_db columns and rows
- trucks
- menu_categories and menu_subcategories for test-truck
- orders carrying deals
- `pg_get_functiondef` for `till_sealed_lines`, `till_order_delta`, `till_vat` and `place_order_atomic_v2`
- test-truck's items and events
- the table list (stock/ledger/till)
- the live script's reads of bundles, events, event_deals, orders and stock

**No ad-hoc write SQL was run.** Every row change on test-truck went through the app's own route handlers.

## Undo (only if Dominic asks)

**Migration.** Remove the columns only after every deploy of this code is rolled back, because new-style deals depend on them:

```sql
set lock_timeout = '3s';
begin;
alter table public.bundles_db drop constraint if exists bundles_db_slot_qty_chk;
alter table public.bundles_db drop constraint if exists bundles_db_slot_choices_chk;
alter table public.bundles_db
  drop column if exists slot_1_qty, drop column if exists slot_2_qty, drop column if exists slot_3_qty,
  drop column if exists slot_4_qty, drop column if exists slot_5_qty, drop column if exists slot_6_qty,
  drop column if exists slot_1_choices, drop column if exists slot_2_choices, drop column if exists slot_3_choices,
  drop column if exists slot_4_choices, drop column if exists slot_5_choices, drop column if exists slot_6_choices;
commit;
```

**Test data on test-truck.** Remove it through Manage: the five deals, the "deals-1 test" event, and the Pasta / Panini / Sides categories with their dishes and the Cannoli sub-category. Cancel the four test orders from the dashboard.

**Code.** Revert the files listed in section 6.
