# menu-order-1 report

16 December 2026 · branch `batch-2` · **uncommitted, not deployed, no migration** · GB only.

Scope: drag to reorder dishes inside a category in Manage › Menu. The order is followed everywhere dishes are listed.

Nothing in the brief arrived garbled.

**Nothing is waiting on you.** menu-order-1 is finished. Two follow-ups, both on 16 Dec 2026:
- **Q1** was settled as A: the Pizza › Specials proof stands.
- **The dish toast** now has its own wording, "Item order updated", in every language. Categories keep "Category order updated". See §10.

**Earlier notes (kept for the record):**
1. **Settled 16 Dec 2026: Dominic chose A (Pizza › Specials accepted as the proof).** Originally: one proof was not done, because it needed your decision (§6 Q1). "Reorder three Sides items" cannot be done under rule 2 with test-truck's data. Sides has 4 dishes in three groups, and no group has more than two:
   - Garlic bread (no sub-category);
   - Chips (Chips);
   - Mozzarella fritta and Mozzarella balls (Mozzarella fritta).

   Rule 2 keeps a dish inside its own group, so no three Sides dishes can be reordered among themselves. I did the same proof on **Pizza › Specials** (4 dishes, which is also the "inside a sub-category" proof), and the two-dish reorder in Sides › Mozzarella fritta on iPad. Your options are in §6 Q1.
2. **The dev server was restarted during this run.** Port 3000 is now PID 81052, started 18:26:57. It serves the current code: its `/api/menu` for test-truck returns the new order and `truck.delivery` again. My proofs still read the current code in-process, as they were written while the old server was stale.

---

## 1. The short version

- **The handle.** Every dish row inside an open category has the same six-dot handle as the categories, on the left before the photo.
  - It uses `reorderRowProps` + `DragHandle` from `components/manage/ReorderDrag.tsx`: the same lifted row, orange drop line and long press on touch.
  - The component is reused, not copied: one import, used by categories, deals and dishes.
- **Groups.** A dish moves only within its own group: the category's dishes with no sub-category, or one sub-category's dishes. Dropped anywhere else, nothing happens: no line, nothing saved.
- **Save.** On a drop, every dish of that group gets `sort_order` 1, 2, 3 … through `/api/manage`, using a new `update_item_order` action that writes `sort_order` only. Then Manage reloads and shows "Item order updated". Categories keep "Category order updated" (§10).
- **Order everywhere.** `/api/menu` ordered dishes **by name**, and Add order re-sorted them **alphabetically**. Both now follow the truck's order, using `lib/menu-order.ts`:
  - category;
  - then the group (dishes with no sub-category first, then each sub-category in its own order);
  - then `sort_order`;
  - then the name.

  The customer page, Add order (tabs and scroll), Menu & Stock, the edit-order list and the deal pickers all read that order. Manage itself already ordered by `sort_order`, and now breaks a tie by name.
- **Proof.**
  - Screens: 32 checks, 12 shots (§4, re-run after §10).
  - New pure harness: 19/0 (16 at first; 3 checks added in §10).
  - tsc clean.
  - The full harness list (262 files) gives the same result with and without this change, apart from the new harness (§5).
- **Left as found.** Every dish of test-truck is back at its exact starting `sort_order`, read back from the database. **Sides is in its original order:** Garlic bread 1, Chips 2, Mozzarella fritta 3, Mozzarella balls 4. Pizza › Specials is also back (Margherita 3, Pepperoni 4, Ham & Shroom 5, Genovese 6).

---

## 2. Diagnosis (before any change)

- **`components/manage/ReorderDrag.tsx`.** `reorderRowProps(list, index, onReorder)` makes a row draggable (native HTML5 drag; long press on touch where the browser supports it).
  - It lifts the row (dashed orange) and shows an orange line on the row under the pointer.
  - On a drop it moves the dragged row to that row's place and calls `onReorder(next)`.
  - `DragHandle` is the "⋮⋮" grip.
- **The category list** (`app/(app)/manage/[token]/page.tsx`, from about line 4932) spreads `reorderRowProps(categories, …)` on each category's outer div. That div also holds the open category's dish rows. On a drop it saves `update_category_order` 1, 2, 3 …, calls `reload()`, and shows `toast.categoryOrderUpdated`. Only one category is open at a time.
- **Dish rows.**
  - They are rendered per group by `groupBySubcategory(catItems, subcatsFor(cat.id))`: dishes with no sub-category first, then each sub-category by its `sort_order`. Each group keeps the dishes in Manage's read order (`sort_order`).
  - Each row has the photo slot (`ImageDropSlot`, a file drop target that **stops every drag event**), the name and price, the Available switch, ✏️ and 🗑️.
- **What this meant for nesting.** The dish rows sit inside the draggable category row. Spreading the same props on them unchanged would have gone wrong three ways:
  - a dish's drag would bubble up and also lift its category;
  - a category dragged over an open category's dishes would be caught by the dish rows;
  - the photo slot would swallow a dish dropped on it.
- **Saving.** There was no dish-order action. `upsert_item` rewrites every field of the dish, and would clear the sub-category if it were not sent. So I added a small `update_item_order` beside `update_category_order` and `update_bundle_order`.
- **Where dishes are listed.** Everything outside Manage reads `/api/menu`, which ordered dishes **by name**:
  - the customer page: one layout, chips plus sections grouped by sub-category;
  - Add order: two layouts (tabs and scroll), flat per category, **re-sorted alphabetically** by `sortMenuItems`;
  - Menu & Stock: grouped by sub-category;
  - the edit-order "Add items" list;
  - the deal pickers (`DealsModal`, which filters the menu's dishes in order).

  The brief's "customer order page (list and tabs layouts)" therefore maps to the customer page's one layout plus Add order's tabs and scroll layouts. All three are proved.
- **Numbering.** `sort_order` today runs across a whole category: test-truck's Pizza dishes are 1, 2, 7 … 21 and its Specials 3–6. Rule 3 numbers 1, 2, 3 … *within a group*, so two groups of one category can both have a 1. Any list that shows a category flat (Add order, the deal pickers) must therefore order by group first, or the groups would interleave. `lib/menu-order.ts` does exactly that.

---

## 3. What changed

| File | Change |
|---|---|
| `components/manage/ReorderDrag.tsx` | Each list now answers **only for its own rows**. `draggingId` records the row being dragged. dragover, dragleave and drop act only when that row is in the list (`ours()`), and then stop there; any other drag passes up to the list around it. `dragstart` and `dragend` stop at the row. The drop line, lifted row and "drop on a row → that row's place" rule are unchanged, and the category and deal lists behave as before. New `isReorderDragging()`. |
| `components/manage/ImageDropSlot.tsx` | While a row is being reordered, the photo slot lets the drag through to its row (no ring, no swallowed drop). A file dragged onto a photo works exactly as before. |
| `app/(app)/manage/[token]/page.tsx` | Each dish row spreads `reorderRowProps(group.items, …)` (its own group) and shows `<DragHandle title={t('category.dragToReorder')} />` before the photo. On a drop: `update_item_order` 1, 2, 3 … for that group, then `reload()`, then `toast.itemOrderUpdated` ("Item order updated", §10). Adds `data-menu-item-row`. |
| `app/api/manage/route.ts` | New `update_item_order` in the Menu actions. It writes `sort_order` only, on `menu_items_db` where `id` **and** `truck_id` match. It refuses a value that isn't a whole number from 0 to 100,000 (400), and a dish that isn't this truck's (404). The GET now orders by `sort_order`, then `name`. |
| `lib/menu-order.ts` (new) | `sortMenuItemsLikeManage(items, categories, subcategories)`: category → group (no sub-category, or one not of this category, first; then each sub-category by its order) → `sort_order` (NULL last) → name. |
| `app/api/menu/[truckId]/route.ts` | Reads by `sort_order`, then name (it was name only), and returns its items through `sortMenuItemsLikeManage`. |
| `components/dashboard/AddOrderPanel.tsx` | `sortMenuItems` no longer sorts alphabetically. It keeps the menu's order: a stable sort on the future "featured" priority only, which is 0 for every dish today. |

**Untouched.** The event-pricing price book (`lib/event-pricing/read.ts`, by name) is not a menu list and is not in the brief's list. The handle reuses "Drag to reorder". At first the toast reused "Category order updated"; on your say-so it now has its own key, `manageMenu.toast.itemOrderUpdated` (§10).

---

## 4. Proof

### 4.1 Screens — `scripts/menu-order-1-screens.cjs`: **32 checks passed in total, 0 failed**

The final full run, after the toast change in §10, was **32/0 with 12 shots**. It ran at 20:10 on the dev server (PID 81052) and restored all 34 dishes (6 written back). The toast checks now look for "Item order updated" on a dish drop. A drop that is refused shows neither toast. A category drop shows "Category order updated" and not the dish toast.

How it ran:
- Laptop 1440 px and iPad landscape 1180 × 820, GB, test-truck.
- Pages come from the dev server. `/api/manage` (GET and POST, access granted for test-truck only), `/api/dashboard` and `/api/menu` come from the current code in-process.
- **Only `update_item_order` was written**, to test-truck's own dishes, through the route. Every other POST (toggle, edit, delete, category order) was answered locally and never sent.
- `docs/menu-order-1/start-sort-order.json` keeps the true starting order. Every run ends by writing any moved dish back to it through the same route, and reading the result back, even when a run stops halfway.

| Shot | Shows |
|---|---|
| `h01-sides-handles-laptop.png` | Sides open: ⋮⋮ on every dish row, left of the photo, in each group (none, Chips, Mozzarella fritta) |
| `h02-pizza-specials-handles-laptop.png` | Pizza › Specials rows with the handle |
| `i01-sides-handles-ipad.png` | the same at iPad landscape |
| `s01-manage-after-reload.png` | Specials after dragging Genovese to the top, **after a reload**: Genovese, Margherita, Pepperoni, Ham & Shroom |
| `s02-customer-390.png` | the customer order page at 390 px: SPECIALS reads Genovese first |
| `s04-customer-deal-picker-390.png` | the Italian Job deal's Pizza picker (option order in the log: Pizza's own dishes, then Genovese, Margherita, Pepperoni, Ham & Shroom) |
| `s03-addorder-tabs.png`, `s03-addorder-scroll.png` | Add order, both layouts: Pizza's own dishes, then Genovese → Margherita → Pepperoni → Ham & Shroom |
| `r01-after-refused-drops.png` | Sides unchanged after four drops outside each dish's group |
| `i02-sides-after-drag-ipad.png` | iPad: Mozzarella fritta dragged above Mozzarella balls, with the toast "Item order updated" |
| `r02-category-toast.png` | a category dropped onto an open category's dish: "Category order updated" (categories keep their own toast) |
| `c01-edit-opens.png` | ✏️ still opens the item editor |

**Handle**
- Every dish row is draggable and starts with "⋮⋮" ("Drag to reorder"), left of the photo, with a grab cursor.
- It uses the same component and classes as the category handle.

**Reorder inside a sub-category (Pizza › Specials)**
- Genovese dropped on Margherita moves to the top, and the toast shows.
- Exactly the 4 dishes of that group are saved, as 1, 2, 3, 4. No other dish changed in the database.
- The new order holds after a reload.
- The new order shows on the customer page (390 px), in the deal picker, and in Add order (tabs and scroll).

**Drops that do nothing**
- Four drops changed nothing: nothing was saved and there was no toast. Sides and the category order stayed exactly as before. The four were:
  - a Sides dish onto the **Drinks** category row;
  - a Sides dish onto the **Pizza** category row;
  - Garlic bread onto Chips (another group);
  - Mozzarella balls onto Garlic bread (another group).
- Mid-drag:
  - the dish lifts and its category doesn't;
  - the orange line and the drop are allowed only on its own group's row (Mozzarella balls);
  - they are not allowed on Chips (another group) or on the Drinks row.
- **Categories unchanged.** A category dropped onto an open category's dish still reorders the categories, as before.

**The row's other controls**
- A drag started on the Available switch is a move, not a toggle.
- Tapping Available still sends `toggle_item`.
- ✏️ opens the editor, and the editor closes again.
- 🗑️ opens the delete question, and "Keep" closes it.
- No delete or edit was sent.

**iPad landscape**
- The handle shows.
- A drag inside Sides › Mozzarella fritta saves, with the toast.

**Not proved: a real touch long-press.** Headless Chrome cannot do native touch drag, so the iPad check uses the mouse at iPad size. Long-press dragging is the browser's own behaviour (Safari on iPad, Chrome on Android) on the same `draggable` row the categories already use.

**One harness artefact, fixed in the harness.** When a drop target was off screen, Playwright scrolled the page mid-drag, and Chromium then started the drag on whatever row was under the pointer. A person can't do this. The "refused drops" section now uses a tall window, so both ends are on screen.

### 4.2 Pure — `scripts/menu-order-1.cjs`: **19 passed, 0 failed** (16 before §10)

It checks:
- the ordering rule (category, group, `sort_order`, name; orphan and foreign sub-categories; NULL last; no interleaving);
- that each list answers only for its own rows;
- the photo-slot pass-through;
- the dish row wiring (own group, handle before the photo, save, toast, one shared mechanism);
- `update_item_order` (`sort_order` only, this truck only, refusals);
- the GET tie-break;
- `/api/menu` returning the sorted list;
- Add order no longer sorting alphabetically.

---

## 5. Harnesses, compared with the tree before this change

I made a copy of the working tree with **only my menu-order-1 edits reversed** and ran the full default list on both copies (262 files; the copy has 261, without the new harness). This is a comparison against the tree just before this work, not a clean HEAD checkout: the branch already holds a lot of uncommitted work, so that is the fair baseline.

| | With menu-order-1 | Without | Difference |
|---|---|---|---|
| Harnesses failing | 123 | 125 | `menu-order-1.cjs` is new and passes. `badges-manual-1` and `event-types-render` failed only in the copy: I had left images and `.next` out of it. With those added, both pass there too (11/0; all engines). |
| Counts inside failing harnesses | — | — | Identical once the copy had its images: france-1 59/15, anz-1 62/14, canada-1 50/35, ireland-1 45/10, world-countries-1 165/13. brand-register fails the same cited-line check in both (`order/page.tsx:4759`, `lib/email.ts:637`). The copy also lacked `sharp`, which is environment only. |
| tsc | clean | — | — |

Screen and live harnesses that read item order (not in the default list):

| Harness | Now | Before |
|---|---|---|
| deals-1-screens (`MENU=inprocess`) | 47/0 | 47/0 (delivery-7) |
| delivery-6-screens (editor, customer, Add order) | 33/0 | the same sections passed in delivery-7; dashboard and sold-out need open fixture orders, not affected |
| delivery-7-screens (Add order) | 15/0 | 15/0 |

The 123 failures already in this working tree are older work, not this change. The list is in the run logs.

`scripts/harnesses.json`:
- `menu-order-1.cjs` is added to the default list;
- `menu-order-1-screens.cjs` is added to `operational_refused` (it writes test-truck's dish order through the route).

`--dry-run` screens all 262 files clean.

---

## 6. Questions and flags

1. **Q1: the "three Sides items" proof.** As explained at the top, Sides has no group of three. Which do you want?
   - **A.** Accept Pizza › Specials (4 dishes, done) as the three-or-more proof. Nothing more to do.
   - **B.** Use test-truck's **Drinks** (Coca-cola, Fanta, Sprite: three dishes, no sub-category). One command: `GROUP3="Drinks|-"`, then put back.
   - **C.** Add a third dish to Sides on test-truck (e.g. "Olives", no sub-category) so Sides has a group of three, run the proof, and leave or remove the dish. That writes a new menu item, so I'd want your OK.

   **Decided (16 Dec 2026): A.** Dominic accepted the Pizza › Specials proof. Nothing more needed for menu-order-1.
2. **Every truck's customer page and Add order will change order when this is deployed.** They were A–Z (`/api/menu` sorted by name; Add order re-sorted A–Z). They will now follow each truck's saved `sort_order`, as the brief asks. Checked read-only:
   - in all 11 trucks with dishes, at least one group's saved order isn't A–Z (38 of 60 groups);
   - that includes **Pizzeria Gusto (8 of 11 groups)** and **Pizza Pasta Mondo On Tour (7 of 7)**.

   For most, the saved order is the menu-import order. Owners can now drag to fix it, but their menus will look different the day this goes live.

   **Decided (16 Dec 2026, deploy note 4a):** Dominic chose to let it change. No A–Z fallback and no per-truck reset.
3. **Done (§10).** A dish move used to show "Category order updated". You asked for its own wording, so a dish drag now shows "Item order updated". Categories keep "Category order updated".
4. **Numbers are per group.** After a drag, a group reads 1, 2, 3 …, so two groups of one category can both start at 1 (rule 3). Everything that lists dishes orders by group first, so nothing interleaves.
5. **Touch long-press** is unproved headless (§4.1).

---

## 7. Files

- **New:**
  - `lib/menu-order.ts`;
  - `scripts/menu-order-1.cjs`, `scripts/menu-order-1-screens.cjs`;
  - `docs/menu-order-1/` (shots, `screens-log.txt`, `start-sort-order.json`).
- **Changed:**
  - `components/manage/ReorderDrag.tsx`, `components/manage/ImageDropSlot.tsx`;
  - `app/(app)/manage/[token]/page.tsx`;
  - `app/api/manage/route.ts`, `app/api/menu/[truckId]/route.ts`;
  - `components/dashboard/AddOrderPanel.tsx`;
  - `scripts/harnesses.json`;
  - §10: `messages/*.json` (61 files), `messages/ns/**` (regenerated by `split-messages`), `docs/i18n/back/*.json` (60 files).

---

## 8. SQL run (all read-only, in `begin read only` … `rollback`)

```sql
select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='menu_items_db' and column_name='sort_order';
select count(*) total, count(*) filter (where sort_order is null) nulls, count(*) filter (where sort_order = 0) zeros from public.menu_items_db where is_active;
select c.name cat, s.name sub, i.name, i.sort_order, i.is_available from public.menu_items_db i join public.menu_categories c on c.id=i.category_id left join public.menu_subcategories s on s.id=i.subcategory_id where i.truck_id='test-truck' and i.is_active and c.is_active order by c.sort_order, s.sort_order nulls first, i.sort_order, i.name;
select b.name, b.slot_1_category, b.slot_1_choices, b.slot_2_category, b.slot_2_choices from public.bundles_db b where b.truck_id='test-truck' order by b.sort_order;
select b.name from public.event_deals ed join public.bundles_db b on b.id=ed.bundle_id where ed.event_id='a30fe5b2-74c4-486d-a1d6-295a289f1bec';
select i.name, i.sort_order from public.menu_items_db i join public.menu_categories c on c.id=i.category_id where i.truck_id='test-truck' and i.is_active and c.name in ('Sides','Pizza') and (c.name='Sides' or i.subcategory_id is not null) order by c.name, i.sort_order;
select i.id, i.name from public.menu_items_db i where i.truck_id='test-truck' and i.is_active;
with g as (select i.truck_id, i.category_id, i.subcategory_id, array_agg(i.name order by i.sort_order, i.name) by_order, array_agg(i.name order by i.name) by_name, count(*) n, count(distinct i.sort_order) d from public.menu_items_db i join public.menu_categories c on c.id=i.category_id and c.is_active where i.is_active group by 1,2,3) select count(distinct truck_id) trucks, count(*) groups, count(*) filter (where by_order <> by_name) groups_differ, count(distinct truck_id) filter (where by_order <> by_name) trucks_differ, count(*) filter (where d < n) groups_with_ties from g;
select t.slug, count(*) groups, count(*) filter (where by_order <> by_name) differ from (select i.truck_id, i.category_id, i.subcategory_id, array_agg(i.name order by i.sort_order, i.name) by_order, array_agg(i.name order by i.name) by_name from public.menu_items_db i join public.menu_categories c on c.id=i.category_id and c.is_active where i.is_active group by 1,2,3) g join public.trucks t on t.id=g.truck_id where t.slug in ('pizzeria-gusto','pizza-pasta-mondo-on-tour') group by t.slug;
select c.name cat, s.name sub, i.name, i.sort_order from public.menu_items_db i join public.menu_categories c on c.id=i.category_id left join public.menu_subcategories s on s.id=i.subcategory_id where i.truck_id='test-truck' and i.is_active and c.is_active and (c.name='Sides' or s.name='Specials') order by c.name, s.sort_order nulls first, i.sort_order, i.name;
```

Read by `scripts/menu-order-1-screens.cjs` (read-only):

```sql
select id, dashboard_token from trucks where id = $1;
select i.id, i.name, i.sort_order, c.name as cat, s.name as sub
  from public.menu_items_db i join public.menu_categories c on c.id = i.category_id left join public.menu_subcategories s on s.id = i.subcategory_id and s.is_active
  where i.truck_id = $1 and i.is_active and c.is_active order by c.sort_order, c.name, s.sort_order nulls first, i.sort_order, i.name;
```

**Writes** were made only through the app's route, as a drag sends them, never as SQL: `update_item_order` on test-truck's dishes, i.e. `update menu_items_db set sort_order = … where id = … and truck_id = 'test-truck'`. Each was put back to its starting value the same way:
- Pizza › Specials: 4 dishes, per run;
- Sides › Mozzarella fritta: 2 dishes, per run.

One run stopped halfway, before its restore step. Its 6 dishes were put back by the next run, from the start snapshot. All 34 dishes were read back at their starting values.

The harness re-runs (deals-1-screens, delivery-6-screens) made and removed their own test-truck fixtures, as they always do.

---

## 9. Undo (only if Dominic asks)

- **Code:** revert the files in §7; nothing in the database needs undoing.
- **§10 wording only:** remove `manageMenu.toast.itemOrderUpdated` from the 61 `messages/*.json` files and `manageMenu.toast.itemOrderUpdated` from the 60 `docs/i18n/back/*.json` files, put `t('toast.categoryOrderUpdated')` back on the dish row, and run `node scripts/split-messages.cjs`.
- **Data:** test-truck's dish order is already back at its start (`docs/menu-order-1/start-sort-order.json`).

---

## 10. Follow-up: "Item order updated" (16 Dec 2026)

You asked for a dish drag to show its own confirmation, translated into every language, with categories keeping "Category order updated". GB checked on screen only.

**Change**
- New key `manageMenu.toast.itemOrderUpdated`:
  - en-GB: "Item order updated";
  - placed right after `categoryOrderUpdated`;
  - in all **61** base messages files that carry `categoryOrderUpdated` (en-GB plus 60 others). The regional files without their own copy (e.g. en-US, es-AR, de-AT) fall back to their base, exactly as `categoryOrderUpdated` does.
- English back-translations were added beside `categoryOrderUpdated` in all **60** `docs/i18n/back/*.json` files that have it.
- The dish row in `app/(app)/manage/[token]/page.tsx` now calls `showToast(t('toast.itemOrderUpdated'))`. The category list (line 4949) still calls `toast.categoryOrderUpdated`.
- I ran `node scripts/split-messages.cjs` (61 files written), so `messages/ns/**` carries the key.

**Translation notes**
- Each language reuses the word for "item" it already uses in "Item added" and "Item removed" on the same screen, e.g.:
  - de "Artikel"; fr "articles"; es "productos"; it "prodotti"; pt-PT "artigos";
  - pl "pozycji"; ja "商品"; ko "메뉴"; vi "món"; zh-HK "食品"; zh-TW "品項".
- So the wording of a few languages reads "products", "dishes" or "menu" rather than "items". ko reads "Changed the menu order", matching its "메뉴를 추가했습니다" (menu added).
- pt-AO keeps its pre-reform spelling ("actualizada"), like its category toast.

**Checks**

| Check | Before | After |
|---|---|---|
| `menu-order-1.cjs` (pure) | 16/0 | **19/0**. New checks: the dish row shows `itemOrderUpdated`; the category list keeps `categoryOrderUpdated` and the dish row never uses it; the key is in all 61 files (never the same words as the category toast) with 60 back-translations. |
| `menu-order-1-screens.cjs` (full, test-truck, laptop + iPad) | 32/0 | **32/0, 12 shots**, with the toast checks re-pinned as in §4.1. All 34 dishes were restored and read back. |
| tsc | clean | clean |
| messages-parity | 43 failed | **43 failed, the same ones** (the pass count rose by 237 for the new key) |
| messages-split (check) | 234/3 | **234/3, the same three** |
| messages-keys-used | exit 0 | exit 0, identical output |
| translation-check, 60 languages | fil-PH, hi-IN, ta-LK, ur-PK, vi-VN exit 1; the rest 0 | **identical exit codes** (diffed) |

The five translation-check failures and the parity/split failures were already there before this work (same as in delivery-7).

**Dev server.** PID 81052 (started 18:26:57) served the change without a restart. The screens show "Item order updated" after a dish drag and "Category order updated" after a category drag:
- `i02-sides-after-drag-ipad.png`;
- `r02-category-toast.png`.

**SQL.** None beyond the harness's two read-only reads in §8. Its only writes are test-truck dish orders through `update_item_order`, all written back.
