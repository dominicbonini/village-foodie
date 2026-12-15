# menu-import-pages-1 — up to 3 menu pages, duplicates left out, and the second import that would not load

Branch batch-2, 15 December 2026. Nothing deployed, no dev-server restart. The code is uncommitted. One migration was committed and run: **20261157** (commit f2e5878d), which removes the test demo's two event rows (§11).

**Round 2 (Dominic's answers, 15 Dec):**
- Q1: the line under the cards is now just "1 page" / "{n} pages".
- Q2: matching stays exact, and a close name gets the label "Similar to {name} on your menu", ticked, never merged.
- Q3: the test demo is deleted.

See §11.

## 1. Summary

- **Up to 3 pages** can now be added in three places: both landing upload pop-ups (the live one and the new landing's), Manage › Import menu, and Admin's demo build. Each page shows as a card ("Page 1", "Page 2"…) with a ×. A dashed "+ Add page" card sits after the pages and disappears at 3. A PDF counts as its number of pages.
- **All pages go to the AI in one extraction.** Categories are matched to the truck's existing ones. A dish that appears on two pages is added once.
- **In Manage, dishes already on the menu are left out**: unticked, greyed and labelled "Already on your menu". A summary line gives the count with Show/Hide. A changed price says "· new price £6.00" and has an unticked "Update price" box. The import never adds a second copy and never changes a price silently.
- **A close name is only labelled.** Examples: "Napoli" when the menu has "Napolitano", "Ham & Mushroom" when it has "Ham & Shroom". The row stays ticked as new and reads "Similar to Napolitano on your menu", so the operator can untick it. Nothing is merged on that basis.
- **The second-import bug.** The back-page photo (4.8 MB) was over Vercel's 4.5 MB request limit. Vercel answers that with a plain-text 413, and Manage silently dropped back to the upload step.
  - Photos are now shrunk in the browser before sending. The front photo (4.0 MB) went as 0.46 MB.
  - Every failure is now shown as a message.
- **Who can use it.** First setup (/setup) and the signup wizard both hand off to the same Manage Import menu window, so they take 3 pages too.
- **Tests:** see §9.

## 2. The second-import bug — cause and fix

**What happened.** Dominic imported page 1 (the front photo) on a truck, and it worked. He then imported page 2 (the back photo), and the window jumped back to the upload step with no message.

**Cause (diagnosed and reproduced; not yet confirmed against production logs).**

1. The two photos are 4,023,793 B (front) and 4,821,261 B (back).
2. Vercel refuses any function request body over **4.5 MB**. It answers with HTTP 413 `FUNCTION_PAYLOAD_TOO_LARGE` as plain text, before our code runs ([Vercel: FUNCTION_PAYLOAD_TOO_LARGE](https://vercel.com/docs/errors/FUNCTION_PAYLOAD_TOO_LARGE), [Vercel: function payload too large](https://vercel.com/docs/errors/function_payload_too_large)).
3. Manage's `handleProcessMenu` did `await res.json()`, which throws on that text. Its catch then did `setImportStep('upload')` with no message.
4. So page 1 (under 4.5 MB) worked and page 2 (over) "did not load".
5. On localhost it works: the Next proxy allows about 10 MB, so the bug only shows in production.

**Fix.**

- **Photos are shrunk in the browser** before they are sent (`shrinkMenuImage`, lib/menu-pages.ts):
  - photos over 1.5 MB are re-drawn as JPEG at most 2400 px on the long side, quality 0.85;
  - then 2000 / 0.8 and 1600 / 0.75 if still large, aiming for about 1.3 MB a page;
  - the EXIF orientation is kept.
  - Measured: front 4.0 MB → 0.46 MB; front + back → 1.03 MB in one request.
  - The AI still reads every dish: 71 items from the two photos.
- **The whole upload is held under 4.2 MB** (`MENU_UPLOAD_TOTAL_BYTES`), below Vercel's 4.5 MB.
  - The page cards refuse a file that would go over, with "That file is too big (max 4 MB). A normal photo of your menu is fine.".
  - The server checks the same total again (lib/menu-pages-server.ts).
- **Every failure is shown** on the upload step, and the pages stay in place:
  - a 413 (even Vercel's plain-text one) → the "too big" line;
  - no connection → "We couldn't reach the server. Check your connection and try again.";
  - more than 3 pages → "Up to 3 pages";
  - any other refusal → its own translated message, or "Failed to process menu".
  - The live landing pop-up reads a plain 413 the same way.

**To confirm in production:** Vercel › Logs, filter `/api/manage/process-menu`, status 413, around the time of the failed import. After the deploy the same back photo should import.

**Not done:** Vercel has a public-beta switch (`VERCEL_SUPPORT_LARGE_REQUEST_BODY=1`, up to 20 MiB, [changelog](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib)). It is not needed now that photos are shrunk, and it is an environment change for Dominic, so I did not touch it.

## 3. How duplicates and categories are matched

All matching code is in **lib/menu-match.ts**.

### Dish names — `dishKey`

Two names are the same dish when their keys are equal. The key is built like this:

- accents are folded (Crème → creme);
- emoji are removed;
- the name is lowercased;
- "&" is read as "and";
- spaces are squeezed;
- a bracket is dropped only when everything inside it is a dietary marker: `(V)`, `(V, GF)`, `[vegan]`;
- trailing markers v, vg, ve, gf, df, n, h, pb and nf are dropped, as long as a name is left. A name that is only "V" stays "v".

| Same dish | Not the same |
|---|---|
| "Margherita (V)" = "margherita" | "Pizza (12 inch)" ≠ "Pizza (9 inch)" |
| "MARGHERITA V" = "Margherita" | "Chicken Wings" ≠ "Chicken Wing" |
| "Margherita 🌱" = "Margherita" | "Chips" ≠ "Chips & Cheese" |
| "Crème Brûlée" = "Creme Brulee" | "Roma" ≠ "Romana" |
| "Ham & Mushroom" = "HAM AND MUSHROOM" | |
| "Coca-Cola" = "Coca Cola" | |
| "Chips (V, GF)" = "chips" | |
| "Garlic Bread [vegan]" = "Garlic Bread" | |

Plural dish names are not folded on purpose: "Wings" and "Wing" can be different products.

### Categories — `categoryKey`

Categories use the same key, plus plurals are folded:

- `-ses / -xes / -zes / -ches / -shes` lose "es";
- otherwise a final "s" is dropped (not "ss") when the word is longer than 3 letters.

So "PIZZAS" = "Pizza", "Dips & Sauces" = "dip and sauce", "Side Dishes" = "Side Dish", and "Glass" stays.

### On the server, after the AI reads all the pages (lib/menu-extract.ts)

- **`canonicaliseCategories`.** An extracted category that matches one of the truck's categories takes the truck's exact name. "pizzas" → the truck's "Pizza"; "Desserts " → "Desserts". Spellings of one new category fold into the first. A category is never created twice by case or spacing. Every item's category is in the list.
- **`mergeRepeatedDishes`.** The same dish (same category key and dish key) seen twice, for example on two pages, becomes one item, but only when the prices agree or one is missing. It keeps the price, the longer description, and all allergens and dietary tags.
  - "Tiramisu" twice at the same price → one.
  - "Chips" with no price + "chips (v)" £4 → one at £4.
  - "Cola" £2.00 and £2.50 → kept as two, for the operator to decide.
  - "Roma" under Pizza and under Panini → two.
- The response also carries `existing_items` (the truck's dishes with id, name, category and price) and `repeats_merged`.
- For a multi-page upload, the AI is told once that the files are pages of ONE menu: read them in order, keep a dish under the heading it sits under, and list a dish that appears twice only once. A single file's prompt is unchanged.

### In Manage's review (`markExistingDishes`)

- **What counts as already on the menu.** An extracted dish matches when its name matches a dish on the truck **and** the category is the same or matching. If the extracted dish has no category, a match anywhere counts.
  - "Margherita" under Pasta is **not** treated as the Pizza "Margherita".
- **What happens to a match.** It is unticked, greyed and labelled "Already on your menu", and the commit skips it.
- **A changed price.** When the extracted price differs from the menu price, the label adds "· new price £6.00" and an unticked "Update price" box appears. Ticking it sends `priceUpdates: [{id, price}]` to commit-menu.
  - commit-menu updates only that dish: same truck, still active, price 0–1,000,000.
  - Nothing else changes, and no second copy is made.
- **Split variant rows.** Rows such as "Coca Cola Regular / Zero" or "San Pellegrino Lemon" are matched through their base dish.
  - "Update price" is offered only for a plain option (Regular, Original, Classic, Standard, Normal, Plain).
  - For any other option the base price is not that option's price, so no "new price" is shown.

### Close names — labelled, never matched (Q2; `dishCloseness` / `findSimilarDish`)

Exact matching (above) is still the only thing that leaves a dish out. A dish that is **not** the same, but whose name is close to one on the menu **in the same category**, stays ticked as new. It is labelled in amber under its name: **"Similar to {name} on your menu"**. Nothing is merged, unticked or price-matched on this basis.

**When two names are "close".** Both names are compared as dish keys with spaces removed, and each must be at least 4 letters. They are close when any of these is true:
- one is the start of the other, and at least half its length: "Napoli" / "Napolitano" (0.60), "Roma" / "Romana";
- the same words in another order: "Pizza Nutella" / "Nutella Pizza";
- at most a quarter of the letters differ (edit distance): "Ham & Mushroom" / "Ham & Shroom" (0.86), "Pepperoni" / "Peperoni", "Chicken Wings" / "Chicken Wing".

**Not close:**
- "Chips" / "Chips & Cheese" (under half);
- "Napoli" / "Napoli Special";
- "Napoli" / "Cantanapoli";
- "Margherita" / "Marinara";
- "Pie" / "Pies" (too short).

**Which name is shown.** The closest dish on the menu wins: "Napoli" shows Napolitano, not Napoli Special or Cantanapoli. A split variant row also checks its base dish.

**Other category.** A dish in another category is not compared: "Napoli" under Mains (the pasta) has no label.

**On an exact match.** A row already labelled "Already on your menu" never also gets "Similar to…".

### Examples from the test menu (App Tester's real menu, read-only; the two Pizza Pasta Mondo A4 photos)

App Tester has 26 dishes, including:
- Pizza: Margherita £10, Pepperoni £12, Capricciosa £13, Napolitano £12, Ham & Shroom £12, Napoli Special, Cantanapoli;
- Desserts: Tiramisu £8, Nutella Pizza;
- Drinks: Coca-cola £1.50, Sprite, Fanta.

**Page 1 (front) alone.** 24 items, 3 left out:
- "Tiramisu · new price £6.00" with "Update price";
- "Coca Cola Regular · new price £2.00" with "Update price" (a plain option, matched through its base "Coca Cola" = "Coca-cola");
- "Coca Cola Zero", left out without a price offer (not a plain option).

Categories: Desserts and Drinks are existing; Wraps & Sandwiches and Specials are new.

**Page 2 (back) alone.** 47 items, 5 left out, each with a new price: Margherita £8.00, Pepperoni £9.00, Napolitano £9.00, Ham & Shroom £10.00, Capricciosa £12.00. Categories: Pizza is existing; Sides, Mains and Dips & Sauces are new.

**Both pages in one upload.** 71 items, 6 left out: Margherita, Pepperoni, Capricciosa and Tiramisu with new prices, and the two Coca Cola rows. Three rows stay ticked as new, each with the amber label (A2, `A2-two-pages-similar-chromium-390.png`):
- "Napoli" → "Similar to Napolitano on your menu";
- "Ham & Mushroom" → "Similar to Ham & Shroom on your menu";
- "Pizza Nutella" (Desserts) → "Similar to Nutella Pizza on your menu".

"Napoli" under Mains (the pasta) is in another category, so it has no label.

**The AI's own renaming is not reliable, and the label covers it.**
- On the back page alone, the AI copied the truck's names "Napolitano" and "Ham & Shroom" for the photo's "Napoli" and "Ham & Mushroom", so they were left out as exact matches.
- In the two-page, PDF and three-page uploads it kept the photo's names.
- Either way the operator now sees it: left out as "Already on your menu", or ticked with "Similar to … on your menu".

**Page 1, then page 2 later (A6, simulated truck).** A truck whose menu is exactly what page 1 added:
- the back page's categories (Sides, Pizza, Mains, Dips & Sauces) are all "new", correctly, because page 1 has none of them;
- nothing is left out, because the two photos share no dishes.

The "existing" chip itself is shown in the back-page case above (Pizza).

**Page 1 again with a changed price (A6, simulated).** The same truck, with Tiramisu's price set to £5.50. All 27 rows are left out, including the split variant rows. Only Tiramisu shows "new price £6.00" with "Update price".

**Three pages: the 2-page PDF plus the front photo again.** 71 items, no dish twice. The AI already listed the repeated page once (`repeats_merged` 0); the server-side merge is the safety net.

## 4. Limits

| What | Limit | Where |
|---|---|---|
| Pages | **3** (a PDF counts its pages; an unreadable PDF counts as 1) | MenuPageCards (client), `readMenuPages` (server) |
| Whole upload, after shrinking | **4.2 MB** (`MENU_UPLOAD_TOTAL_BYTES`) | client + server |
| Vercel request body | 4.5 MB (platform) | the reason for the 4.2 MB |
| Per file, landing demo | 10 MB, kept as it was (`MAX_UPLOAD_BYTES`, app/api/demo); in practice the 4.2 MB total binds first | app/api/demo/route.ts |
| Per file, Manage | none of its own; the 4.2 MB total applies | — |
| Photo shrink | over 1.5 MB → ≤ 2400 px JPEG q0.85 (then 2000/0.8, 1600/0.75), about 1.3 MB a page | lib/menu-pages.ts |
| Paste text | one box, unchanged | — |
| Model | gemini-2.5-flash, all pages as inline parts of ONE request | lib/menu-extract.ts |

**Model cap.** Gemini's inline request limit is far above 4.2 MB, so it never binds:
- Google raised it from 20 MB to 100 MB in January 2026, with 50 MB for PDFs ([Google: increased file size limits](https://blog.google/innovation-and-ai/technology/developers-tools/gemini-api-new-file-limits/), [Gemini API: file input methods](https://ai.google.dev/gemini-api/docs/file-input-methods));
- older and Firebase docs still say 20 MB ([Firebase: input file requirements](https://firebase.google.com/docs/ai-logic/input-file-requirements));
- each PDF page is read as one image, and large images are scaled to fit 3072 × 3072.

**Measured times:**

| Upload | Time | Items |
|---|---|---|
| 1 page | 10 s | 24 |
| 2 photos | 14 s | 71 |
| 2-page PDF | 14 s | 74 |
| 3 pages | 13 s | 71 |

**One behaviour change.** A PDF over 4.2 MB is now refused with the "too big" line. Before, it was allowed up to 10 MB on the demo. In production such a file already failed at Vercel's 4.5 MB, silently, so nothing that worked live is lost.

## 5. Every new English string

| Key | English |
|---|---|
| `demoUpload.fields.addPage` | + Add page |
| `demoUpload.fields.page` | Page {n} |
| `demoUpload.fields.onePage` | 1 page *(Q1: shortened from "1 page · add more if your menu has more pages"; the key was never live; every language took its own text before the "·")* |
| `demoUpload.fields.pages` | {n} pages |
| `demoUpload.fields.maxPages` | Up to 3 pages |
| `demoUpload.fields.removePage` | Remove page {n} *(the × button's screen-reader label; not in the brief, added for accessibility)* |
| `manageMenuImport.review.alreadyOnMenu` | Already on your menu |
| `manageMenuImport.review.leftOut` | {count, plural, one {# item left out} other {# items left out}} *(a plural, so "1 item left out")* |
| `manageMenuImport.review.show` | Show |
| `manageMenuImport.review.hide` | Hide |
| `manageMenuImport.review.newPrice` | new price {price} |
| `manageMenuImport.review.updatePrice` | Update price |
| `manageMenuImport.review.newCategory` | new |
| `manageMenuImport.review.similarTo` | Similar to {name} on your menu *(Q2)* |

**Reused, not added:**

| Key | English |
|---|---|
| `manageMenuImport.review.existing` | existing |
| `errorsOnboarding.file_too_big` | That file is too big (max {mb} MB). A normal photo of your menu is fine. *(with mb = 4)* |
| `demoUpload.error.serverUnreachable` | We couldn't reach the server. Check your connection and try again. |
| `errorsManage.menu_failed` | Failed to process menu |

**Not added:** the brief's progress lines ("Reading page…", "Found … so far"). All pages go in one extraction call, so there is no per-page progress to report. The existing spinner text stays.

**Show/Hide default.** The left-out rows are shown, greyed, so the operator sees what was skipped. The line offers "Hide".

**Translations.**
- The 14 keys are translated into all 59 base files, with back-translations in docs/i18n/back.
- **`similarTo` in languages with cases.** The dish name is put after a noun, so `{name}` never needs a case ending. Back-translations say "Similar to the dish {name} on your menu" (bs, hr, sr, sl, et, fi, is, lt, lv, ru, uk, hy, kk, mn, uz) or "… the item {name} …" (hu, pl, tr). ka-GE uses "Similar to the dish on your menu: {name}". Japanese, zh-HK and zh-TW put the name in 「」.
- `node scripts/split-messages.cjs` was run after each round.
- `scripts/translation-check.cjs` (every locale) found 0 structural problems from these keys and no flags on `similarTo`. The numbers flags on onePage / maxPages in ar, bn, he and ne are expected: they write "one page" in words or native digits.
- Five locales (vi-VN, hi-IN, ur-PK, fil-PH, ta-LK) each show 88 missing keys from earlier work (charges.receipt etc.), not from this round.
- Live keys were not changed.
- 320 px in every language: see §9 C.

## 6. What changed (code uncommitted; the one migration committed)

**New files:**
- **lib/menu-match.ts** — dish and category keys, `canonicaliseCategories`, `mergeRepeatedDishes`, `findExistingDish`, and (Q2) `dishCloseness` / `findSimilarDish`.
- **lib/menu-pages.ts** — `MAX_MENU_PAGES` = 3, the 4.2 MB total, PDF page counting (including compressed object streams), photo shrinking.
- **lib/menu-pages-server.ts** — `readMenuPages(form)`: every `file` field in order; refuses `too_many_pages` / `too_big`.
- **components/menu/MenuPageCards.tsx** + menu-page-cards.module.css — the cards, × button, "+ Add page", the line and the notice; the `useMenuPages` hook. The row is a 3-column grid of up to 76 px per card (§9 C).
- **components/admin/DemoMenuFiles.tsx** — Admin's "Menu files" list (view / download, one row per page).
- **scripts/menu-import-pages-1.cjs** (pure checks) and **scripts/menu-import-pages-1-live.cjs** (browser harness).

**Changed files:**
- **lib/menu-extract.ts** — several files as inline parts; the multi-page paragraph; category canonicalising, repeat merging; `existing_items`.
- **app/api/manage/process-menu** — reads all pages; refuses over the limits with 400 / 413.
- **app/api/manage/commit-menu** — optional `priceUpdates`, guarded (own truck, active dish, at most 500).
- **app/api/demo** and **lib/provision-demo.ts** — all pages are extracted together. Each page is saved as `<stamp>-page-<n>-<name>` in the demo-menus bucket; one page keeps the old name. The demo's extraction drops `existing_items`. The build is still one request, so it is counted once.
- **lib/demo-menu-files.ts** — list sorted by name; "Page N · " in the display name.
- **app/api/admin/demos** — `GET ?files_of=<demo id>` lists a demo's files.
- **app/(app)/admin/page.tsx** — "Menu files" on demo rows in Admin › Trucks; Admin's provision modal takes up to 3 files.
- **components/admin/CreateDemoModal.tsx** — Admin › Demos' build takes up to 3 files.
- **components/menu/MenuUploadFields.tsx** — `files` / `onFiles`; the drop zone accepts several files and shows only while empty, then the cards.
- **components/landing/DemoModalBody.tsx** (live pop-up) and **components/public/landing/UploadPopup.tsx** + upload-popup.module.css (new landing pop-up) — several pages; a plain 413 is read as "too big". Nothing else on the landing changed.
- **app/(app)/manage/[token]/page.tsx** — pages in the Import window; failures shown; existing dishes marked; the summary line, the "new" chip, "Update price"; `priceUpdates` sent. Q2: a close name is marked `_similar` and shows the amber "Similar to … on your menu" (`data-import-similar-label`).
- **messages** (59 base files + split ns files) and **docs/i18n/back**.
- **supabase/migrations/20261157_menu_import_pages_1_test_demo.sql** — committed (f2e5878d) and run (§11).

**Deletion of demo files.** Demo files are removed by prefix (the demo's folder), so every page goes when a demo is deleted. Unchanged code, and checked.

**Carry-over at signup.** The carry-over takes the demo's stored extraction, which is the merged menu from all pages.

## 7. Known limits and things left as they are

0. **A dish under a different name is new**, as Dominic chose (Q2). "Napoli" vs the truck's "Napolitano" comes through ticked, labelled "Similar to Napolitano on your menu" (§3). The operator unticks it if it is the same dish. A name that is further off (for example "Marg." for Margherita, under 4 letters) gets no label.
1. **A new option of an existing dish cannot be added by an import.** Example: the truck has "Coca Cola" and the menu adds "Coca Cola Zero". commit-menu skips any row whose base name is already on the menu. Add it by hand in Manage.
2. **Ticking a left-out dish does not add a copy.** commit-menu's own duplicate guard still skips an exact name match. That is intended (never a second copy); the operator would use "Update price" or edit the dish.
3. **Doubled variant names ("Chips Chips & Cheese").** When the AI writes option names that already contain the base ("Chips & Cheese" under "Chips"), the review's variant split shows the base twice. This happened before this work and was not changed.
4. **An unreadable PDF counts as 1 page.** The server still sends it whole. A very long PDF that we cannot count could therefore go past 3 pages to the AI.
5. **Pre-existing lint errors only.** Lint is clean on the new files. The errors left are older: 6 `any` in lib/menu-extract.ts, a set-state-in-effect in CreateDemoModal, and the older ones in the Manage and Admin pages. `tsc` passes.

## 8. Screenshots — docs/menu-import-pages-1/

Each engine/width set covers Chromium and WebKit, at 390 and 1512.

| Files | What |
|---|---|
| `A1-1-open-*` … `A1-6-pdf-two-pages-*` | Manage: drop zone; 1 page; 2 pages; 4th refused "Up to 3 pages"; 3 pages; a 2-page PDF as two cards — 4 sets |
| `A2-*-review-chromium-390` | the review after each real extraction (front, back, two pages, 2-page PDF, 3 pages) |
| `A2-two-pages-similar-chromium-390` | Q2: "Napoli" and "Ham & Mushroom" ticked, with "Similar to … on your menu" |
| `A3-review-left-out-*`, `A3-review-new-price-*`, `A3-review-hidden-*` | summary line, "new price" with "Update price", Hide — 4 sets |
| `A6-page2-later-*`, `A6-page1-again-changed-price-*` (+ `-price-row-*`) | page 2 later; page 1 again with Tiramisu's new price — 4 sets |
| `A7-error-413-chromium-390` | the failed upload shown with the "too big" line |
| `B1-live-*`, `B1-new-*` | both landing pop-ups with 1 / 2 / 3 pages |
| `B2-demo-walkthrough-chromium-1512`, `B2-admin-trucks-menu-files-chromium` | the real 2-page demo and Admin's per-page files |
| `C-live-popup-320-chromium`, `C-new-popup-320-chromium`, `C-live-popup-320-two-pages-<engine>` | both pop-ups at 320 px (2 pages on one row after the grid fix) |
| `C-cards-320-<lang>-<engine>` | 2 pages / 1 page (live width) / 1 page (new width) at 320 px: en-GB, de-DE, ka-GE, ta-LK, ar-AE, ja-JP |
| `summary-B2.json` | the real demo build's result (bucket files, extraction, events) |
| `extractions/*.json` | the five real extractions (cached for replays) |
| `summary-A.json`, `summary-B.json`, `summary-C.json` | per-section results |

## 9. Tests

**Pure checks:** `node scripts/menu-import-pages-1.cjs` → **72 / 72**. Covered:
- dish and category keys;
- close names (6 close pairs, 7 not-close pairs, closest-wins, other category, exact matching unchanged, Manage only labels);
- category canonicalising and repeat merging;
- PDF page counts (1–4 pages, plain and in compressed object streams);
- the server's page and size refusals;
- source checks on every route and the Manage window.

**Live harness:** `node --env-file=.env.local scripts/menu-import-pages-1-live.cjs [--only=A|B|C] [--cached] [--no-demo]`. Section A mounts Manage's real Menu tab against App Tester's menu (read-only). Real extractions go to the dev server; `--cached` replays them.

**A — Manage: 94 / 94** (final run, after Q1 and Q2), Chromium and WebKit at 390 and 1512:
- **A1** cards: 1, 2, 3 pages; the 4th refused; ×; a 2-page PDF. The line now reads "1 page".
- **A2** five real extractions with sizes and times (§3, §4). On the two-page upload, "Napoli" and "Ham & Mushroom" stay ticked with their "Similar to …" labels, and no left-out row is labelled.
- **A3** labels, Show/Hide, and commit sends left-out dishes as skipped plus `priceUpdates`.
- **A6** page 2 later; page 1 again with a changed price.
- **A7** a plain-text 413 and a lost connection are both shown, with the pages kept.

**B — landing pop-ups.**

- **B1 — 24 / 24** (16 checks + 8 "no page error"; re-run after Q1), Chromium and WebKit at 390 and 1512:
  - the live pop-up: 1 page, then 2 pages, then a 2-page PDF refused with "Up to 3 pages";
  - the new landing's pop-up: 1 page with Build enabled, then two more at once → 3 pages, "+ Add page" gone;
  - no page errors.
  - B1 was re-run with `--no-demo` after hiding the dev-only preview panel, which had covered the new pop-up in the first pictures.
- **B2 — one real 2-page demo build** from the live pop-up on the dev server (Chromium 1512):
  - reached the walkthrough in 34 s;
  - both pages stored as `demo-menus/demo-vvx0fm5ydtern2bsbc3epvd03q/1797319228220-page-1-A4-Front-Pizza-Menu.jpg` and `…-page-2-A4-Back-Pizza-Menu.jpg`;
  - the stored extraction is the merged menu: 70 items in 8 categories (Specials, Wraps & Sandwiches, Desserts, Sides, Drinks, Pizza, Mains, Dips & Sauces), source "upload", with no `existing_items`;
  - events: one `build_ok`, then `menu_viewed`, so it counted once;
  - Admin › Trucks' "Menu files" listed "Page 1 · A4-Front-Pizza-Menu…" and "Page 2 · A4-Back-Pizza-Menu…", each with view and download.
- **4 / 5 checks passed.** The failed check was the harness's own: Chromium does not expose a multipart body built from Files, so it read 0 files in the request. Pages are counted in the bucket instead. The check now counts requests (exactly one POST to /api/demo). It was not re-run, to avoid building a second demo.
- **That build was a real demo:** demo-vvx0fm5ydtern2bsbc3epvd03q (slug demo-m920bky3k0etze7ft61nfg5ear).
  - It is now deleted (Q3, §11).
  - Its results are kept in `docs/menu-import-pages-1/summary-B2.json`.

**C — 320 px in 60 languages: 4 / 4** (en-GB + the 59 bases), Chromium and WebKit, re-run after Q1:

- **Pop-up widths at 320 px.** The live pop-up's cards area is 240 px; the new landing pop-up's is 222 px. Neither scrolls sideways.
- **Per language**, three boxes were checked at those widths: 2 pages, and 1 page in each pop-up. Every language passes:
  - the right cards;
  - the cards all on one row;
  - "+ Add page" inside its card;
  - **the page line on one row** (now part of the check);
  - nothing wider than the pop-up.
- **"1 page" and "{n} pages"** fit on one row in all 60 languages, in both pop-ups and both engines.
- **Before Q1.** The long "1 page · add more if your menu has more pages" took two rows in 48–53 of 60 languages.
- **Fixed in this run.** In the real live pop-up at 320 px with 2 pages, "+ Add page" dropped to its own row: three 76 px cards plus gaps need 244 px, and there are 240. The card row is now a 3-column grid of up to 76 px each, so the cards narrow together (75 px at 320). There are never more than three items. Measured in both engines: `C-live-popup-320-two-pages-<engine>.png`. Every width above 248 px looks exactly as before.

**Harness notes:**
- Files are handed in from memory (a DataTransfer), because Chromium's DevTools sends file-backed upload bodies empty when intercepted.
- Page loads retry once. The machine had about 65 MB free during the runs, and a first load sometimes stalled.

## 10. What to test by hand (after the deploy)

1. **The original bug.** On a test truck (not Pizzeria Gusto, not Pizza Pasta Mondo On Tour), import the front photo, then the back photo later. The back should load. In Vercel logs, `/api/manage/process-menu` should show 200, not 413.
2. **Two pages at once** in Manage › Import menu: the cards, then the review.
   - The dishes already on the menu are greyed with "Already on your menu".
   - The count line works, and Show/Hide works.
3. **A changed price.** Change one dish's price on the truck, import the page again, tick "Update price" and save. Only that dish's price changes; no copy is added.
4. **Close names.** On a truck that already has "Napolitano" and "Ham & Shroom", import both photos together. "Napoli" and "Ham & Mushroom" should come through ticked, each with the amber "Similar to … on your menu". Untick one and save: only the ticked rows are added. Also check a language with cases (for example Polish or Russian) reads naturally.
5. **A real 2- or 3-page PDF** from a truck.
6. **The landing demo with 2 pages, then signup.** The carry-over menu should have both pages' dishes. Admin › Trucks › the demo row › "Menu files" should show Page 1 and Page 2. Delete the demo, and both files should go.
7. **A phone (iPhone Safari).** Take two photos with the camera through "+ Add page". The shrink should keep them readable and the right way up.
8. **The page line.** With one page it reads "1 page"; with two, "2 pages", on one line on a small phone.

## 11. Dominic's decisions (15 Dec) and what was done

**Q1: "drop the long line. Show just "1 page" / "2 pages"".**
- `demoUpload.fields.onePage` is now "1 page" in English. Every language took its own text before the "·" (for example "1 Seite", "صفحة واحدة", "1ページ"). The back-translations are "1 page".
- The key was added in this task and never deployed, so no live key changed.
- "{n} pages" is unchanged. It only ever shows 2 or 3, which reads correctly in every language, including the Slavic 2–4 forms.
- Re-checked at 320 px: one row in all 60 languages, both pop-ups (§9 C).

**Q2: "keep exact matching; label a close name "Similar to Napolitano on your menu"; never merge".**
- Done as described in §3. Exact matching is unchanged. Close names stay ticked as new and get the amber label (new key `manageMenuImport.review.similarTo`, translated everywhere).
- Nothing merges, unticks or offers a price on that basis.
- In the real two-page upload: Napoli → Napolitano, Ham & Mushroom → Ham & Shroom, Pizza Nutella → Nutella Pizza.

**Q3: "delete the test demo".** Done in two steps.

1. **The demo through the app's own delete path.**
   - Used `deleteDemoMenuFiles` + `deleteTruckCascade`, the pair Admin's delete button and the hourly demo sweep run. It was called from a one-off script and was not committed.
   - The script refused unless the truck was exactly this unclaimed demo: slug demo-m920bky3k0etze7ft61nfg5ear, no operator.
   - Before: the truck, 1 session, 70 menu items, 8 categories, 0 orders, 2 stored pages, 2 events.
   - After: 0 of each, except the 2 events. That path keeps `demo_events` on purpose, so a deleted demo still counts in Admin › Demos' funnel.
   - *Correction to round 1:* I wrote that deleting it in Admin would take it out of the counts. It would not have.
2. **The two events through a migration.**
   - Migration **20261157_menu_import_pages_1_test_demo.sql**, committed (f2e5878d) and run with `scripts/db-migrate.cjs`: "applied — one transaction, no error".
   - Guarded: it deletes only that demo id's rows, only once the truck and session are gone, and only if exactly the two rows build_ok and menu_viewed are there.
   - `trucks` is not touched, so no `--approved-by-dominic` was needed.

**Read-only check afterwards** (service client): truck 0, session 0, events 0, menu items 0, categories 0, orders 0, stored files 0. The Supabase MCP was still connecting, so that check was not repeated through it.

```sql
begin;

do $$
declare matched integer; removed integer;
begin
  select count(*) into matched from public.trucks where id = 'demo-vvx0fm5ydtern2bsbc3epvd03q';
  if matched <> 0 then
    raise exception 'menu-import-pages-1: the demo truck demo-vvx0fm5ydtern2bsbc3epvd03q still exists — delete the demo first';
  end if;

  select count(*) into matched from public.demo_sessions where truck_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q';
  if matched <> 0 then
    raise exception 'menu-import-pages-1: the demo session of demo-vvx0fm5ydtern2bsbc3epvd03q still exists — stop';
  end if;

  select count(*) into matched from public.demo_events
   where demo_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q' and event in ('build_ok', 'menu_viewed');
  if matched <> 2 or (select count(*) from public.demo_events where demo_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q') <> 2 then
    raise exception 'menu-import-pages-1: demo-vvx0fm5ydtern2bsbc3epvd03q does not have exactly its two events (build_ok, menu_viewed) — stop';
  end if;

  delete from public.demo_events where demo_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q';
  get diagnostics removed = row_count;
  if removed <> 2 then
    raise exception 'menu-import-pages-1: expected to delete exactly 2 demo_events rows, deleted %', removed;
  end if;
end $$;

commit;
```

## 12. Undo (only if Dominic asks)

**Database.** The test demo's deletion (§11) cannot be meaningfully undone. It was a throwaway test build: its truck, session, menu and stored pages are gone, and so are its two analytics rows. There is no undo SQL to run. If you want the funnel to show that build again, say so and I will write a migration that re-inserts the two `demo_events` rows.

**Code.** The code is uncommitted. To drop this work, revert the files listed in §6 and delete the new ones. Some of those files also carry other uncommitted work on batch-2 (Manage page, admin page, messages), so revert them by hand, not with `git checkout`.
