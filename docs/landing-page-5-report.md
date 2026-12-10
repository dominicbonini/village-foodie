# landing-page-5: "Send us a message", the hero's trust card, the drop bar and a simpler "Upload your menu" pop-up (and your other changes)

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing, the live pop-up and every other page are unchanged (0 differing pixels, and git, §2) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

1. **The pop-up's privacy line.** The live pop-up says "We'll email you a link to your demo **and may contact you about setting up HatchGrab.** Privacy policy". The brief's new line is "We'll email you your demo link." + "Privacy policy", which drops the second half. If HatchGrab does follow up demo visitors about setting up, the shorter line no longer tells them so. Reply with one:
   - 1A: keep the brief's short line (as built);
   - 1B: add the second half back: "We'll email you your demo link and may contact you about setting up HatchGrab."

**Your messages during the work replaced five of the brief's details:**
- **The sample menu stays in the new pop-up**, for visitors with no menu to hand. The brief had it removed. It is now one small line under the email: "Haven't got a menu photo to hand? **See sample menu**" (§1.4).
- **On laptops, the trust card is one row:** "🎁 First 3 months completely free, everything unlocked", "✓ No card needed", "✓ Cancel anytime, no contract". The brief had two lines.
- **On phones, "🎁 First 3 months…" may take two lines, centred** (balanced, so "unlocked" is not left alone). The two ticks are centred below it.
- **On phones, the hero's "Upload a photo of your menu…" note is centred**, with the clock leading its first line.
- **The drop bar's "Choose Photo" opens the "Upload your menu" pop-up.** The brief had it open the file picker directly.

## 0. Flags

- **Nothing arrived garbled, and the brief had no contradictions.**
- **"Send us a message" now goes to `/contact?topic=General%20Enquiry`**, the exact address the HatchGrab footer's "Contact" uses. Before, it was a bare `/contact`.
  - **Why you saw a Village Foodie page:** `/contact` picks its brand by the site's address. On `localhost:3000` it shows the Village Foodie page; on a HatchGrab address (`hatchgrab.localhost:3000`, the phone address, hatchgrab.com) it shows "Support | HatchGrab". This is true of the live footer's Contact too, and of `/login`.
  - To see the HatchGrab version, preview on **http://hatchgrab.localhost:3000/dev/landing-preview**.
  - There is one contact form, not one per country: it opens in the page's language.
- **All the other links were already HatchGrab pages.** I checked every link in the new header, sections and footer on a HatchGrab address. None leads to a Village Foodie page (list in §1.1).
- **"Choose photo" or "Choose Photo":** the brief writes "Choose photo" and also says "the same words as the phone button", which reads "Choose Photo". Both the drop bar's pill and the pop-up's button use the phone button's "Choose Photo".
- **The pop-up sends only the chosen mode's input:** the photo in "Photo or PDF", the text in "Paste text". The live pop-up has no switch and sends whatever it holds. The field names, the email rule, `marketing=false`, the endpoint, the limits and the error messages are the live ones (§2: compared field for field).
- **"See sample menu" with no valid email** moves the cursor to the email field and shows "Please enter a valid email address." The live pop-up greys the button out until the email is valid. The demo needs the email either way.
- **Tablets (760–1023px)** are too narrow for the trust card's single row. There, "🎁 First 3 months…" sits on its own line with the two ticks together below it, all centred.
- **In other languages the pop-up is partly English.** Everything it shares with the live pop-up uses the live, translated keys: the title, "Your email", "Build my demo →", "Image or PDF", the sample line, the progress steps, the failure screen and the errors. Arabic was checked. The nine new strings (§3) are English for now, like every new section's copy. In right-to-left pages, their full stops show at the wrong end until they are translated.
- **`scripts/landing-capture-1-screens.cjs` will now fail if run again:** it measures the drop zone's old "or click to browse" text, which is gone. It was not in this brief's re-run list, and it was not edited.

## 1. What changed

1. **"Got a question? Send us a message"** (closing panel) → `/contact?topic=General%20Enquiry`. The header's "Help" falls back to the same address where a country has no FAQ page; before, it fell back to a bare `/contact`.
   - **Links checked:** 13 addresses plus 210 country-picker links. All are HatchGrab pages on a HatchGrab address:
     - header: Features `/uk/features`, Pricing `#pricing`, Help `/uk/faq`, Log in `/login`;
     - pricing: "Compare what you're paying" `/uk/compare`;
     - closing panel and footer: `/contact?topic=General%20Enquiry`;
     - footer: `#`, Features, Pricing, FAQ, Compare `/uk/comparison/food-truck-ordering-system`, About `/about`, Privacy `/privacy`, Terms `/terms`, the App Store and Google Play badges, and the country list.
2. **The hero's trust card on laptops** is the phones' white rounded card, centred and sized to its content, on one row: "🎁 **First 3 months completely free, everything unlocked**", "✓ No card needed", "✓ Cancel anytime, no contract". The ticks are orange, the text grey, and the words are the same live keys.
   - **On phones:** the free-months line is centred (two lines are fine) and the ticks are centred below it.
   - **Also on phones:** the "Upload a photo of your menu…" note is centred.
3. **The drop bar** (the 60-second section, laptops ≥ 940px):
   - **Look:** one white bar with a solid 1.5px border, 76px tall and up to 560px wide (520px in its column at 1440). It holds the camera, "Drag your menu photo here" (bold navy), and the orange "Choose Photo" pill at the end.
   - **Behaviour:** the pill, or a click anywhere else on the bar, opens the new pop-up. A photo or PDF dropped on the bar opens the pop-up with that file already chosen; any other file opens it empty.
   - **Removed:** "or click to browse".
   - **Phones:** the full-width "Choose Photo" button, as before, now opening the new pop-up.
4. **The new "Upload your menu" pop-up**, for the new landing only (`UploadPopup.tsx`):
   - **Layout, top to bottom:**
     - "Upload your menu", then "See it as an ordering page in under 60 seconds.";
     - the switch **Photo or PDF** (selected first) | **Paste text**;
     - **Photo mode:** a solid-bordered area with the camera, the orange "Choose Photo" button and "or drag it here · Image or PDF" (phones show only "Image or PDF"). The whole area accepts a dropped file, and the chosen file's name shows with a ✓;
     - **Paste mode:** one text box, "Paste your menu here — dishes and prices";
     - "Your email" (required);
     - "Haven't got a menu photo to hand? **See sample menu**" (kept at your request);
     - the orange "Build my demo →", disabled until there is a file or text and a valid email;
     - at the bottom, small: "We'll email you your demo link." + "Privacy policy".
   - **Removed:**
     - the intro paragraph;
     - the tips-and-news tick box (the request still sends `marketing=false`);
     - "Nothing is published — only you can see it."
   - **Unchanged from the live pop-up:** the progress steps, the 60-second reassurance and the 75-second sample offer, the "We couldn't read that menu" screen (try again, another photo, the sample, "we'll build it for you"), the error messages and the redirect to the demo. Only their look is new (the landing's orange and navy).
   - **What opens it:** every "Try free" and "Upload my menu" in the new header, hero, 60-second section, pricing and closing panel, in `/dev/landing-preview` and `/dev/hero-section`. The live landing and the "current" sections in the preview keep the live pop-up.

## 2. Check results

`node scripts/landing-page-5-screens.cjs` → **114 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-page-5/`.

| Check | Result |
|---|---|
| Live code | the live pop-up (`components/landing/DemoUpload.tsx`, `DemoModalBody.tsx`), `components/menu`, the frame, `app/(public)`, `app/api/demo` and the message files unchanged against HEAD |
| Pages | the preview (default, `?country=ae`, `?pseudo=1`, on `hatchgrab.localhost`), `/dev/hero-section`, the live `/uk`: all 200 |
| Links | "Send us a message" = the footer's Contact; on a HatchGrab address it is "Support \| HatchGrab"; 0 Village Foodie or broken links |
| Trust card | white, 16px corners, centred (0px off) at 1440 / 768 / 390. **1440:** one row, the card exactly its content's width. **768:** free line, then the ticks, centred. **390:** two centred lines, then the ticks, centred |
| Phone note | centred (0px off each line), the clock shown |
| Drop bar (1440) | 520 × 76px, white, solid border, camera + bold navy words + the orange "Choose Photo" pill 13px from the end. The pill and a click on the bar open the new pop-up (no file picker); a dropped PNG opens it on that file; a dropped .txt opens it empty |
| Buttons | every visible "Try free" / "Upload my menu" (header, hero, 60-second section, pricing, closing) opens the new pop-up, never the live one, at 1440, 768 and 390 |
| Pop-up | the brief's words and parts, the sample line kept, the removed parts absent, the card inside the screen with nothing outside it, at 1440, 768 and 390 |
| "Build my demo →" | off with no menu, email only, photo + bad email, Paste mode with no text, spaces only, text + bad email; on with photo + email and with text + email. A bad email says "Please enter a valid email address." |
| The request | intercepted (no demo was built): POST `/api/demo`, multipart. Text: `email, marketing=false, text`. Photo: `email, marketing=false, file`. Sample: `email, marketing=false, template=pizza`. **Identical to the live pop-up's three requests, field for field.** The answer the harness sends back reads "Something went wrong. Please try again." (the live message) |
| Sample with no email | sends nothing, moves to the email field, shows the email message |
| RTL (`ae`) | right to left; the × on the left, the pill at the bar's left end; the reused keys in Arabic; nothing outside; no sideways scroll (1440, 390) |
| `?pseudo=1` | nothing outside the card, the bar or the pop-up (both modes); no sideways scroll (1440, 390) |
| CLS (Chromium) | **0** loading and scrolling the preview (1440, 390) |
| Live pop-up | on `/uk` it is still the live one, every part kept (intro, tick box, sample block, "Nothing is published"), and the new one is absent |
| Live landing | `/uk` at 1440 and 390: **0 differing pixels** |

**Notes on the check:**
- **The border widths:** Chromium reports the 1.5px borders as 1px when measured; WebKit reports 1.5px. The check accepts Chromium's figure.
- **The photo's bytes:** the interception cannot see a file's contents in either engine, so the photo is compared by field name, file name and type. It matched the live pop-up's.

**Re-run:**
- `landing-page-2-screens` **77 / 0**. Its closing-panel link now expects `/contact?topic=General%20Enquiry`, and its pricing button the new pop-up.
- `landing-page-3-screens` **33 / 0**.
- `landing-page-4-screens` **42 / 0**.

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/`, the two dev pages and the scripts.

**Files** (all untracked):
- **new:** in `components/public/landing/`: `UploadPopup.tsx`, `upload-popup.module.css`, `upload-popup-copy.ts`, `upload-popup-store.ts`, `UploadPopupHost.tsx`, `LandingCta.tsx`. Also `scripts/landing-page-5-screens.cjs`, `docs/landing-page-5/` and this report.
- **edited:**
  - in `components/public/landing/`: `hero.module.css`, `ChalkboardDropZone.tsx`, `ChalkboardToMenu.tsx`, `chalkboard-copy.ts`, `chalkboard-to-menu.module.css`, `HeroOrderDemo.tsx`, `LandingHeader.tsx`, `LandingPricing.tsx`, `ClosingPanel.tsx`, `landing-sections.ts`;
  - `app/(app)/dev/landing-preview/page.tsx` and `app/(app)/dev/hero-section/page.tsx` (they mount the new pop-up);
  - `scripts/landing-page-2-screens.cjs` (the two expectations above).

Nothing was committed.

## 3. Every new English string

**In the pop-up** (`upload-popup-copy.ts`, English only for now):
1. "See it as an ordering page in under 60 seconds."
2. "Photo or PDF"
3. "Paste text"
4. "How to add your menu" (the switch's name for screen readers; not shown)
5. "or drag it here"
6. "Paste your menu here — dishes and prices"
7. "We'll email you your demo link."
8. "Privacy policy"
9. "Choose Photo" (the same words as the phone button, `chalkboard-copy.ts`)

**Reused from the live pop-up (already translated):** "Upload your menu", "Your email", the email placeholder, "Please enter a valid email address.", "Build my demo →", "Image or PDF", "Haven't got a menu photo to hand?", "See sample menu", "Close", the progress steps, the failure screen and the three error messages.

**Removed:** the drop zone's "or" and "click to browse".

## 4. Not done

- **No real demo was built** (every request was intercepted, as the brief asked). A real photo has not been sent through the new pop-up.
- **No real-iPhone or Figma pass.** No production build (not allowed).

## 5. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**: tap "Try free" for the pop-up; "Send us a message" is at the bottom. Add `?country=ae` for RTL.

## 6. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — THE NEW LANDING'S SIMPLER UPLOAD POP-UP; THE TRUST CARD, THE DROP BAR AND THE CONTACT LINK (background work).**
> - landing-page-5:
>   - "Send us a message" → `contactHref('general')`, the footer's Contact; the header's Help falls back to it too. `/contact`'s brand follows the site's address (Village Foodie on `localhost:3000`).
>   - The hero's trust card: white and centred at every width; one row on laptops (≥ 1024); on tablets the free line over the ticks; on phones the free line centred (two lines allowed), the ticks centred, the 60-second note centred.
>   - The drop bar: 76px, ≤ 560px, solid 1.5px border, camera + "Drag your menu photo here" + the orange "Choose Photo" pill. The pill or a click opens the new pop-up; a dropped file opens it on that file.
> - **The new pop-up** (`components/public/landing/UploadPopup.tsx`, opened by `<LandingCta>`, mounted by `UploadPopupHost` inside the frame's language boundary):
>   - title, one line, the Photo or PDF | Paste text switch, the email, the sample line (kept, Dominic), "Build my demo →", the privacy line;
>   - the live pop-up's request, limits, steps, failure screen and errors;
>   - the live landing keeps the live pop-up.
> - Checks: `scripts/landing-page-5-screens.cjs` 114/0; landing-page-2 77/0, landing-page-3 33/0, landing-page-4 42/0; the live landing and live pop-up unchanged.
