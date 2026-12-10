# landing-page-9: the feature strip's headings in the card-title face; the new ordering photo

9 December 2026 · branch batch-2 · **uncommitted** · background work only. The live landing is unchanged: 0 differing pixels at 1440 and 390 (§4). No deploy, no database access, dev server not restarted, no message files touched.

## Decisions (yours, 9 Dec 2026, after I stopped on a conflict)

- **Why I stopped.** The brief named two examples for the strip's typeface, the "What it does" and "More than just online ordering" card titles. Measured in the browser, they differ: "What it does" uses **Archivo** (the display face, which the strip already used) at 800; "More than…" uses **Public Sans** (the body face) at 700.
- **1A, Public Sans.** The four strip headings ("Works on any device", "Paid straight to you", "Set up in minutes", "No signal? Keep serving") are now **Public Sans 600**, letter-spacing normal (was −0.01em), line-height 1.3 (was 1.2).
- **2B, the type scale kept.** **22px on desktop, 18px on phones**, the standing item-title sizes, not this brief's 16–17px. The short lines under the headings are unchanged.
- **3B, a new alt, in the next translation round.** No language files were changed. The kept key `landingNew.ordering.photoAlt` still reads "A yellow food truck with its menu on display", which describes the old photo. Suggested new English for that round: **"Customers queuing at a food truck's serving window"**. A comment in `ordering-copy.ts` marks the key as stale.

## 0. Flags

- **The one conflict** (the two example typefaces) was stopped on and decided by you (above). **Nothing arrived garbled.** One stale name, which doesn't change what I did: B calls the photo section "Make ordering simple for your customers". Since your swap on 9 Dec, the section with the photo reads "Built for food trucks, not restaurants." "Make ordering simple…" is now the "What it does" heading, and that section has no photo. The preview's row for the photo section is still labelled "Make ordering simple", so there is only one photo to replace, and I replaced it.
- **The photo is the one landing-ordering-1 was looking for.** The pale green "Sammich" bus with the umbrella and the queue had not been found then, so the yellow "Sambal" truck went in instead.
- **Deleting the old file was allowed, so I deleted it.** `public/landing/ordering/ordering-food-truck.jpg` (1600 × 1320) was used only by `ordering-photo.ts`. Two old docs still mention its name as history: `docs/landing-ordering-1-report.md` and `docs/competition-check-1/serps.csv`. It is untracked, so git cannot bring it back. Re-fetching it from Unsplash (p3TGpk3rblg, cropped from y 780) would.
- **"Natural width ≥ 1200":**
  - the stored file is **1600 × 1320**;
  - on a 2× screen at 1440 the browser loads next/image's **1200 × 990** version (decoded from the fetched file);
  - on a 1× screen, next/image correctly serves the 640px version for the 540px box;
  - a srcset image's `naturalWidth` reports CSS pixels (560 at 2×), so the script decodes the file instead of trusting that number.
- **"Lazy" works as in landing-ordering-1:** `loading="lazy"`, not preloaded, no high priority. The section sits within the browser's own lazy-load distance, so it is fetched early. That is normal for `loading="lazy"`.

## 1. What changed

**A: the feature strip's headings** (`feature-strip.module.css`):
- the font is now `var(--body)` (Public Sans, with the same per-script fallbacks as all body text; Noto Sans Arabic in RTL), was `var(--display)` (Archivo);
- weight 600 at every width (was 400);
- letter-spacing normal at every width (was −0.01em on desktop, 0 on phones);
- line-height 1.3 (was 1.2);
- sizes unchanged at 22px desktop and 18px phones (2B).

On phones, "Works on any device" and "No signal? Keep serving" each take two lines, as before.

**B: the ordering photo**

- **The photo:** "A group of people standing outside of a food truck" by **Kyle Nieber (@kylenieber)**, Richmond, VA, USA, published 8 May 2023 (Fujifilm X-T4).
  - The page says **"Free to use under the Unsplash License"**. It is not marked Unsplash+ (the only "Unsplash+" text on the page is the site header's "Get Unsplash+").
  - I checked the page with the web-fetch agent; a plain curl met Unsplash's browser check.
- **Fetched** from `images.unsplash.com/photo-1683508700255-f9b09a11f687` at 1600px wide: 1600 × 2240, portrait.
- **Cropped** to the section's 4 : 3.3 box: **1600 × 1320 from y 572** (JPEG quality 82, 786 KB). The crop keeps:
  - the "Sammich" sign;
  - the serving window with "ORDER HERE!";
  - all six people, down to their shoes.

  Only the top of the umbrella is cut. The box uses `object-fit: cover`, and since the file already has the box's shape, nothing more is cropped at any width.
- **Saved as** `public/landing/ordering/ordering-sammich-queue.jpg`.
- **Served** as before: next/image with width 1600 and height 1320, `loading="lazy"`, the same `sizes`, the 16px radius and the 4 : 3.3 box, and the existing translated alt (Decision 3B: new wording in the next translation round). `OrderingSection.tsx` and `ordering.module.css` are unchanged.
- **Credits:** `ordering-photo.ts` now gives Kyle Nieber, the photo page and the licence (checked 9 Dec 2026; not Unsplash+; place and date), and its header comment describes the new crop.
- **`ordering-copy.ts`:** a comment only. The old one said the photo shows no customers; the new one says the kept alt describes the old photo.

## 2. Readable names and logos in the new photo (B4)

- **"Sammich", the business's name**, in large letters on the sign above the window. This is the clearest one.
- **The handwritten chalkboard menus** are readable: "BREAKFAST SAMMICHES", "BREAKFAST SPECIAL … PROSCIUTTO … BASIL PESTO", "ORDER HERE!", and parts of a drinks board ("…ROOM TEA", "COLD BREW").
- **A New Balance "N" logo** on the right-hand man's trainers (bottom right), small but recognisable.
- **Small marks that can't be read at the shown size:** a logo on the blue cool box, and a patch on the grey jacket's sleeve.
- **People:** six, mostly seen from behind. Two faces are visible in profile at the left (the woman in the cap, the man in grey). The Unsplash License allows this use. Unsplash has no model releases, which matters only if the photo were used to endorse something.

## 3. Other headings in the new landing (A2: listed, not changed)

Every heading and card title, measured at 1440 (phones in brackets where different). "Display" is Archivo; "body" is Public Sans.

| Section | Element | Face, weight, size | Matches its level? |
|---|---|---|---|
| Hero | H1 | display 800, 80 (40) | ✓ the one display size |
| Ordering, What it does, More than…, Getting going, See your menu live, Pricing, Closing | H2 section titles | display 800, 46 (32) | ✓ all the same |
| Feature strip | the four headings | **body 600**, 22 (18) | ✓ fixed in this round (1A) |
| What it does | card titles ("Customers choose collection times", …) | **display 800**, 22 (18) | **display face where a card title was meant** |
| Getting going | step titles ("Build your menu", …) | **display 700**, 22 (18), on the navy cards | display face where a card title was meant |
| Pricing | plan names ("Pay as you go", …) | display 800, 22 (22) | display face; plan names may be meant to read as headings, your call |
| Pricing | "Which plan is cheapest for me?" / "Switching from another platform?" | **display 800**, 22 (18) | display face where a card title was meant |
| More than just online ordering | card titles ("Stock control", …) | body 700, **16 (14.5)** | ✓ face (1A). Below the 22 / 18 item-title size (landing-page-8's compact cards) |

Not headings, so not judged: the hero tablet's "Order from Bella Pizza", the chalkboard's "MENU" and "Your menu", and What it does' "Bella Pizza" sketch (Caveat). All are text drawn inside illustrations.

## 4. Checks (`scripts/landing-page-9-screens.cjs`)

Run on your running dev server: `/dev/landing-preview` at 1440, 768 and 390; also `?country=ae` (RTL) and `?pseudo=1` at 1440 and 390; Chromium and WebKit.

**Final run: 138 passed, 0 failed** (`REF=more`, the default, is 1A's reference). Before A was applied, the same script gave 88 / 50, every failure an A check.

| Check | Result |
|---|---|
| Server HTML | The ordering `<img>` is next/image of the new file, `width="1600" height="1320" loading="lazy"`, no high priority, the existing alt; the old file's name appears nowhere |
| Files | The new file serves, 1600 × 1320; the old file is 404 |
| The photo, every width / RTL / pseudo, both engines | It is the new file, lazy, not preloaded; the box is 4 : 3.3 (ratio 1.2121) with a 16px radius and `object-fit: cover`; **the box's height is the same before and after the image arrives**; the alt is translated in RTL (Arabic) and pseudo-localised |
| 2× screen at 1440 | It loads the `w=1200` version, decoded as **1200 × 990** |
| Sideways scroll | None at any width, in RTL or pseudo |
| CLS (Chromium, loading and scrolling past both sections) | **0** at 1440, 768 and 390 |
| Live landing `/uk` | **0 differing pixels** at 1440 and 390, against `docs/landing-preview-1`'s screenshots |
| A, every width / RTL / pseudo, both engines | The strip headings' font-family equals the "More than…" card titles' (Public Sans); weight 600; spacing normal; 22px desktop / 18px phones; line-height 1.30; the short lines unchanged (17px grey, hidden on phones) |

Screenshots of the strip and the ordering section for each engine and width, plus `checks.json` with the full heading list, are in `docs/landing-page-9/`. For the shots only, after every measurement, the sticky header is made static so the full-page capture doesn't paint it over the sections.

**tsc** (`npx tsc --noEmit`): 0 errors. **ESLint** on the edited files and the script: clean.

## 5. Files (all untracked; nothing committed)

- **new:** `public/landing/ordering/ordering-sammich-queue.jpg`; `scripts/landing-page-9-screens.cjs`; `docs/landing-page-9/` (screenshots, `checks.json`); this report.
- **edited:** `components/public/landing/feature-strip.module.css` (A); `components/public/landing/ordering-photo.ts` (credits, file, comment); `components/public/landing/ordering-copy.ts` (one comment).
- **deleted:** `public/landing/ordering/ordering-food-truck.jpg`.

## 6. Not done

- **The alt text** (3B): for your next translation round; no language file touched.
- **The other display-face card titles in §3**: listed, not changed.
- **No real-iPhone pass** and no production build (not allowed).
