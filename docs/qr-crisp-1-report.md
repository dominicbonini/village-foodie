# qr-crisp-1 — sharp QR codes

**30 December 2026 · branch `batch-2` · code commit `9f5614d7` · not pushed, not deployed · read-only SQL only (§1), no database rows changed.**

Every QR code that carries a truck logo is now sharp at any size:
- **The dashboard's full-screen code** is now an SVG, with the original logo embedded inside it.
- **The poster download in Settings** is now 2000×2008 instead of 500×502.
- **The private link's code** is now 1200 px instead of 600.

The logo now **fits inside** its white plate in its own proportions instead of being squashed into a square. Every code was decoded with a QR decoder at sizes from 120 px to 2400 px and gave back the right address every time.

---

## 1. What was wrong (read-only check, as asked)

**The stored logos are the originals.** I read the two trucks' logo records and downloaded their logo files to measure them. Nothing was changed and nothing was screenshotted.

| Truck | `logo_storage_path` (bucket `truck-media`) | Stored file | Real pixel size | QR style |
|---|---|---|---|---|
| Pizza Pasta Mondo On Tour | `…/1797257726720-pizza-pasta-mondo-logo-square.png` (14 Dec) | PNG, 1,678,598 bytes | **1080 × 1080** | `branded` |
| Pizzeria Gusto | `…/1781784850351-pizzeriagusto.jpg` (18 Jun) | JPEG, 246,320 bytes | **1600 × 1280** (not square) | `standard` |

**Nothing in the upload pipeline shrinks or recompresses a logo:**
- Manage › Settings › `uploadLogo` gets a signed URL (`get_upload_url`) and PUTs the file exactly as chosen.
- The dashboard's `truck.logo` is the plain public object URL (`lib/truck-logo.ts`). It is not an image-transform URL.
- The bytes I downloaded match the sizes stored in storage, so the files are served unchanged.

Read-only queries run (Supabase MCP, which is read-only):

```sql
select column_name from information_schema.columns where table_schema='public' and table_name='trucks' and (column_name ilike '%logo%' or column_name ilike '%qr%' or column_name ilike '%image%' or column_name ilike '%photo%');

select t.id, t.name, t.slug, t.logo_storage_path, t.qr_code_style, o.metadata->>'size' as bytes, o.metadata->>'mimetype' as mime, o.created_at, o.updated_at
from public.trucks t left join storage.objects o on o.bucket_id='truck-media' and o.name=t.logo_storage_path
where t.name ilike '%mondo%' or t.name ilike '%gusto%' or t.id='test-truck';

select name, metadata->>'size' as bytes, metadata->>'mimetype' as mime, created_at from storage.objects where bucket_id='truck-media' and (name like 'pizza-pasta-mondo-on-tour/%' or name like 'pizzeria-gusto/%') order by name;
```

(A first attempt that selected a `logo` column failed: `trucks` has no such column.) The pixel sizes came from downloading the three public logo files into the scratchpad and reading them with `sips`.

**The originals are not gone.** Mondo also has an earlier, unused upload in its folder: `…/1797256443760-pizza_pasta_mondo_on_tour_logo.png`, 2480 × 3507, 6.7 MB.

**So the blur came entirely from the drawing, as you diagnosed:**
- **Full-screen code:** a 600 × 600 PNG with the logo drawn into 174 px, shown at 85vmin. Measured:
  - laptop 1440 × 900 at 2×: shown 765 CSS px = 1530 device px, a **2.55× enlargement**;
  - phone 390 × 844 at 3×: 995 device px, **1.66×**;
  - iPad at 2×: about 2.9×.
- **Poster:** 500 × 502 with the logo drawn into 116 px.
- **Every logo was drawn into a fixed square.** Gusto's 1600 × 1280 logo was squeezed to 80% of its width: a circle printed as an oval.
- The logo was also shrunk from the original in one step with the browser's default (low) smoothing, which softened it further.

⚠️ **Note on Gusto.** Its stored QR style is `standard`, so its dashboard full-screen code shows **no** logo today. Its logo appears in the Settings › QR code branded preview and the branded pop-up, where it was both soft and squashed.

## 2. The full-screen code (dashboard)

- **What it is now:** `handleShowQR` calls the new `generateQRWithLogoSVG(url, logo, placeholder)` in `lib/generateQRCode.ts`.
  - It starts from `qrcode`'s own SVG output: error correction `'H'`, margin 2, the same colours (#0f172a on white).
  - It adds the white rounded plate, the same size and place as before: a logo box of 29% of the code, plus 6/600 padding each side and 8/600 corners.
  - It embeds the logo as an `<image>` with a `data:` URL made from the fetched original. An SVG shown in an `<img>` may not fetch anything, and a `data:` URL is not a fetch, so nothing is tainted or blocked.
  - The page shows it in the same `<img>`, sized 85vmin, so it is drawn at the screen's own size and density.
- **Same look:**
  - Drawn at 600 px, the new SVG matches the old PNG on **every module outside the plate** (1,512 of 1,512, sampled at module centres).
  - The plate's place and size were checked to 0.05% of the code.
  - The demo's "Your logo here" is the same dashed outline and wrapped words, drawn as SVG text.
  - The truck name and "Powered by HatchGrab" lines are the dashboard's own HTML under the image, unchanged.
  - The rounded plate is drawn with `geometricPrecision`, so its corners stay smooth while the modules keep `crispEdges`.
- **Fit inside:** the logo is the largest rect with its own proportions that fits inside the 29% box, centred (`fitInside`).
  - Square logos fill the box exactly as before.
  - `preserveAspectRatio="xMidYMid meet"` is set as well.
- **Size of what is embedded:**
  - The original bytes are embedded as they are, unless they are over 2 MB or over 2048 px on the long side. Then the logo is redrawn once at 1024 px on its long side, as PNG so transparency survives. 1024 px is more than twice what the plate ever shows.
  - Mondo's 1.68 MB 1080 px PNG and Gusto's 246 KB JPEG would both be embedded as they are.
  - A logo stored without an image type is redrawn as PNG at its own size, so the SVG can show it.
- **A logo that won't load or isn't a picture:** you get the plain code, as before, never an empty plate.

## 3. The poster and the other logo codes — PNG at 4×, and why

**Manage › Settings › QR code (previews, enlarged view and download).** `generateQRCodePNG` keeps the poster's layout exactly: the `QR_POSTER` grid and the text strip, with `QR_POSTER` and `posterLogoRect()` unchanged.
- It now draws at `scale` pixels per poster unit with one canvas transform:
  - **4 for the enlarged view and the download: 2000 × 2008**, logo box 464 px (was 500 × 502 and 116 px);
  - **1 for the two previews**, which are shrunk to a small square anyway.
- The code is asked for at 1600 px and drawn 1:1 with smoothing off, so module edges are hard.
- The logo fits inside the 116-unit box and is drawn with high-quality smoothing from the original.
- Measured with a 1600 × 1280 logo: drawn **464 × 371** (was 116 × 116). A 600 × 1200 logo: 232 × 464.
- Shrunk back to 500 px, the new poster has every module where the old one had it (1,681 of 1,681), and the text strip spans the same width.

**Why PNG at 4× and not SVG for the download:**
- The download is an `<a download>` of a `.png`, and a PNG opens everywhere it will be used: Photos, WhatsApp, Word, Canva, print shops.
- An SVG poster would still carry the logo as a raster image.
- Its two text lines would depend on Arial being installed wherever it is opened or printed.
- Many of those apps won't open an SVG at all.
- 2000 px across an A5/A4 print is about 250–300 dpi.

**The on-screen preview (sharp on Retina):**
- The two previews are now drawn at **192 px** (was 128) and shown at 64 CSS px. That is 3×, sharp on a 3× phone, where 128 was enlarged 1.5×.
- They are shrunk with high-quality smoothing.
- The deliberate "not printable" rule still holds: a saved 192 px copy prints at 16 mm at 300 dpi.
- The enlarged pop-up shows the 2000 px image at 256 CSS px.

**Anything else that draws a logo QR:** the only other caller is the **private link** (`components/manage/PrivateLinkPanel.tsx`: shown, downloaded, and printed at 52 mm on the A6 table cards).
- It now asks `generateQRWithLogo` for **1200 px** (was 600). That is about 590 dpi on the card, with the logo at 348 px.
- Same plate (now scaled from the 600 px design, so it looks the same at every size), fitted inside the box, high-quality smoothing.
- Nothing else calls the logo generators.

## 4. Scanning

I decoded every generated code with **jsQR**. The page is drawn to a PNG and decoded; nothing was judged by eye. Every code gave back the URL:

| Code | Sizes decoded |
|---|---|
| Full-screen SVG, each of 5 logos (square 1080, 1600 × 1280, tall transparent 600 × 1200, 3000 × 3000, untyped 800 × 400) | 120, 160, 300, 600, 1200, 2400 px |
| Demo "Your logo here" SVG | 120, 160, 600, 2400 px |
| Plain SVG | 120, 600 px |
| Poster, 3 logos | 200, 250, 500, 1000, 2000 px wide |
| Private link, 2 logos | 150, 300, 1200 px |

The old codes decode too, at the two sizes tried. The whole check passes in **Chromium and in WebKit**, the engine of Safari and the iPhone app: 62 passed, 0 failed in each.

## 5. Checks

- **Typecheck:** `tsc --noEmit` exit 0. **eslint** clean on the changed files.
- **New `scripts/qr-crisp-1.cjs`** compares the old generator (`lib/generateQRCode.ts` at `d42fe079`) with the new one in a headless browser.
  - It covers resolution, the logo's drawn pixel size (every `drawImage` recorded), aspect ratio kept, the plate's size and place, colours, margin, the placeholder, the plain and failure cases, and decoding.
  - **62 / 0 in Chromium, 62 / 0 with `ENGINE=webkit`.** Needs no dev server.
  - Registered in `scripts/harnesses.json` under `needs_a_browser`, like `reports-one-2-pdf.cjs`.

**Before → after (measured)**

| | Before | After |
|---|---|---|
| Full-screen code | PNG 600 × 600, logo 174 × 174 whatever its shape, shown 2.55× enlarged on a Retina laptop | SVG (vector), logo from the original, e.g. 1600 × 1280 embedded at 1600 × 1280 and drawn 0.29 × 0.232 of the code (ratio 1.25 kept) |
| Poster download | 500 × 502, 24,841 bytes, logo 116 × 116 | 2000 × 2008, 181,716 bytes, logo 464 × 371 for a 1600 × 1280 logo |
| Settings previews | 128 px | 192 px |
| Private link code | 600 px, logo 174 × 174 | 1200 px, logo 348 × 278 for a 1600 × 1280 logo |

**Existing QR and branding checks.** Each was run before the change (baseline) and after, and the failure lists were compared.

| Check | Before | After | New failures |
|---|---|---|---|
| `plan-features-1` | 81 / 4 | 81 / 4 | **none**. Re-pinned: the dashboard's call is `generateQRWithLogoSVG(orderUrl, showBrandedQr?truck.logo:null, …)`, and the library exports both generators. The 4 failures were already there (§3 plan-table ordering). |
| `languages-1` | 91 / 0 | 91 / 0 | none |
| `brand-register` | 40 / 1 | 40 / 1 | none. The failure was already there (cited logo lines). |
| `language-phase-1d2 --areas=poster,smoke-dash` | 25 / 209 | 33 / 209 | **none**. The 12 QR views that record the drawing calls changed on purpose and are now claimed by named changes in `scripts/_named-qr-crisp-1.cjs`: `qr-crisp-1-poster` (PRECISE: code at 1600, scale 4, smoothing off and then high), `qr-crisp-1-placeholder` (STRUCTURAL, at 320 px), `qr-crisp-1-show-qr` (PRECISE: the call without 600). The checks' BYTES count now accepts a passing structural proof, as the main comparison already did. The 209 failures were all already there. |
| `language-phase-1b` | 208 ✗ | 208 ✗ | **none**. Named `qr-crisp-1-show-qr` in `_lp2-named.cjs` for the 1b views; the dashboard stub gained `generateQRWithLogoSVG`. Both runs stop at the same build error, which was already there (`UserMenu.tsx` imports `Toggle` from a stubbed OrderCard). |

**Screenshots** are saved to **`~/Downloads/hatchgrab-review-26dec/qr-crisp/`**, with **`index.html`** (before on the left, after on the right).
- **Where:** GB, a made-up copy of the test truck ("Pizza Kitchen", branded code) with made-up high-resolution logos: a square 1080 px and a 1600 × 1280 like Gusto's.
- **Screens:** laptop 1440 × 900 at 2× and phone 390 × 844 at 3×.
- **For each:** the full-screen QR with each logo plus a close-up of the centre at device pixels, the Settings QR card, the branded preview, the enlarged pop-up, and the poster file itself.
- **WebKit:** a phone section is added, after only.
- **How:** `scripts/qr-crisp-1-screens.cjs` answers every call itself. No database, no Supabase, no real token, no live truck. I used no test-truck token and changed no test-truck row.
- **The "before" Settings shots** were taken by briefly putting the old library and Manage page back in the working tree, then restoring them (checked with `git diff`).

## 6. Files

- `lib/generateQRCode.ts`:
  - new: `generateQRWithLogoSVG`, `fitInside`, `qrCentrePlate`, `QR_POSTER_PRINT_SCALE`;
  - `generateQRCodePNG({ …, scale })`;
  - `generateQRWithLogo` fits the logo inside the box, scales the plate from the 600 px design and smooths at high quality;
  - one logo loader that falls back from a `blob:` to a `data:` URL.
- `app/(app)/dashboard/[token]/page.tsx`: `handleShowQR` uses the SVG generator.
- `app/(app)/manage/[token]/page.tsx`: `buildQr(style, scale)` (previews at 1×, enlarged view and download at 4×), `PREVIEW_PX` 192, high-quality shrink.
- `components/manage/PrivateLinkPanel.tsx`: 1200 px.
- `package.json` / `package-lock.json`: **`jsqr` 1.4.0 as an exact dev dependency.** It is pure JavaScript with no dependencies, used by the check only, not part of the app.
- Checks:
  - new: `scripts/qr-crisp-1.cjs`, `scripts/qr-crisp-1-screens.cjs`, `scripts/_named-qr-crisp-1.cjs`;
  - re-pinned: `scripts/plan-features-1.cjs`, `scripts/_lp1b-dashboard.cjs`, `scripts/_lp1d2-named.cjs`, `scripts/_lp2-named.cjs`, `scripts/_lp1d2-checks.cjs`;
  - `scripts/harnesses.json`.

## 7. Worth knowing

- **WebKit and `blob:` URLs.** Playwright's WebKit would not decode the logo from a `blob:` URL on the dashboard page. It decodes the same bytes as a `data:` URL and as an ImageBitmap. The old code used `blob:` only, so in that harness the old code would have drawn no logo either.
  - The loader now tries a `data:` URL when the `blob:` decode fails. Neither taints a canvas.
  - Real devices decode `blob:` URLs, as the soft logos you saw show.
- **Size of the full-screen code:** about as large as the logo, since the original is embedded. Mondo's would be about 2.3 MB of `data:` URL inside the `<img>`. It is built once per dashboard visit, when the QR is first opened.
- **No visual check on a real Mondo or Gusto code.** I did not generate a code with their logos for screenshots, because the brief says not to test against or screenshot them. Their real files' sizes are in §1. The made-up logos have the same sizes and shapes.
- **Not done:** no SQL that writes, no database changes, no push, no deploy.

## Undo (only if Dominic asks)

`git revert 9f5614d7` (and this report's commit). There is no database change to undo.
