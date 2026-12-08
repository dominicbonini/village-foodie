# landing-preview-1 — the full landing preview at /dev/landing-preview

8 December 2026 · branch batch-2 · **uncommitted** (as the prompt asked) · not deployed · no database access · no live landing file touched.

## 0. Flags first

1. **"The first screen's requests must be the same as /uk" cannot hold literally, for two reasons outside the preview's control.** The numbers are in §5.3.
   - (a) The preview lives under `app/(app)/dev/`, so it runs under the app's root layout, not the public pages' lean PublicDocument layout. "All current" therefore loads +1 script, about +190 KB of dev JS, a larger globals stylesheet and the app's Geist font.
   - (b) With the chalkboard directly after the hero (the default you asked for), the chalkboard is on the first screen. At 1440×1000 its top 355 px are visible; at 390×900 its top is 67 px inside the viewport. Its island therefore fires right after hydration, by design (within 800 px). It loads the ~1.3 KB animator and Caveat latin (one woff2, ~73 KB) on load.
   - Nothing else is added: "What it does" is 805 px below the fold and loads nothing at load. The new sections' server HTML adds ~64 KB (uncompressed) to the document.
2. **The "Hero" entry includes the trust strip.** In the live page the strip is part of the same JSX block, directly under the hero, so they move and hide together. Splitting them is a one-line change if you want it.
3. **The prompt's `ru` example is not a country address.** `/ru` is 404 live, and the preview gives 404 too. Russian is the language of `/kg` (ru-KZ), so use `?country=kg`. The RTL check country is `?country=ae`.
4. **The dev page sets `<html lang>` and `dir` after hydration, not before the first paint.** Setting them before hydration made React report a hydration mismatch on the app layout's `<html>`.
   - The very first paint therefore uses the app's language. The `:root:lang()` script-font rules apply a frame later.
   - The public page is unaffected, because PublicDocument writes `lang` on the server.
5. **The preview reads the country with `resolveCountryAddress(segment, 'landing')`.** The live route uses the built-ahead variant (`resolveBuiltAheadCountry`) because it is prerendered on the CDN. The preview is a dynamic dev page, so it uses the request-time reader. The data are the same (proved by the 0-pixel fidelity diff).
6. **Safari and `hatchgrab.localhost`.** Public pages answer only on `hatchgrab.localhost`. Safari does not always resolve `*.localhost` subdomains. The preview itself works on plain `localhost:3000`; only the live comparison needs the subdomain (§9).

Nothing in the prompt arrived garbled, and no instructions contradicted each other.

## 1. What was built

| File | What |
|---|---|
| `app/(app)/dev/landing-preview/page.tsx` | The preview page. Server component, gated by the `/dev` layout (notFound in production), `robots: noindex, nofollow`. |
| `app/(app)/dev/landing-preview/state.ts` | Pure URL state (parse, default, serialise), shared by the page and the toolbar. |
| `app/(app)/dev/landing-preview/LandingPreviewToolbar.tsx` | The floating dev toolbar (client). |
| `app/(app)/dev/landing-preview/DocumentLang.tsx` | Writes the country's `lang`/`dir` on `<html>` after hydration (flag 4). |
| `components/public/landing/landing-sections.ts` | **The ordered section list**: the one list the redesign is assembled from. |
| `components/public/landing/landing-current-sections.tsx` | Dev-only copies of the live sections, plus `loadLandingContext` (the live page's reads). |
| `components/public/landing/landing-new-sections.tsx` | Adapters for the redesign's sections: ChalkboardToMenu, WhatItDoes. |
| `components/public/landing/section-motion.ts`, `ChalkboardIsland.tsx`, `WhatItDoesIsland.tsx` | The Save-Data change (§4). |
| `scripts/landing-preview-1-screens.cjs` | The checks. Evidence and screenshots are in `docs/landing-preview-1/`. |

## 2. How the preview reuses the live page

The live landing (`app/(public)/(site)/landing/page.tsx`) builds every section as inline JSX inside one function. No section can be imported on its own, and the prompt forbids editing live files. So:

**Imported (the live code itself, no copy):**
- `MarketingFrame` (header, footer, fonts, language boundary, demo pop-up), with the same `visitor` and variant `"landing"`
- `PricingSection`, `DemoCta`, `HeroCtaWatcher`, `next/image`
- every data loader: `getPlanCatalog`, `localizePlans`, `offerTrialMonths`, `comparisonFlagsOf`, `marketingCountry`, `resolveCountryAddress`, `landingScreenshot`, `aboutPhotoUrl`, `landingGraph`
- `translatorFor`, the `landing`/`pricing`/`planPrompt` message catalogs, `priceText`, `PRICE_WORD`, `WHATSAPP_LIVE`, `BRANDS`
- `landing.css`, `ScriptFont`, `scriptClassOf`, `isRtlLang`
- the new sections (`ChalkboardToMenu`, `WhatItDoes`) with their own islands, animators and Caveat loading

**Copied (dev-only, `landing-current-sections.tsx`, header "COPIED FROM …@b4ff9145 — MAY DRIFT"):**

| Component | Live lines @b4ff9145 | Contents |
|---|---|---|
| `HeroSection` | 233–371 | JSON-LD, title, CTA row, HeroCtaWatcher, screenshot fan, and the trust strip |
| `DoesSection` | 375–473 | "What it does", six tiles, both WHATSAPP_LIVE branches |
| `StepsSection` | 500–511 | "How it works" band |
| `TestimonialSection` | 526–574 | Pizzeria Gusto (renders only for GB, as live) |
| `PricingBlock` | 595–628 | PricingSection and the switching block |
| `FinalSection` | 634–672 | Final call to action |
| `Check`, `TileIcon` | 170–195 | Two small helpers |
| `loadLandingContext` | the page's top | The same reads the page makes before its JSX |

Only the wiring changed: values come in as `ctx`. Markup, classes, attributes and words are byte for byte the same. The live file's long design comments stay in the live file.

**Drift list:** anything changed in those live line ranges after b4ff9145 must be copied into `landing-current-sections.tsx` by hand. Today there is no drift: `git diff b4ff9145 -- app/(public)/(site)/landing/page.tsx` is empty. **The drift alarm** is the fidelity check, `node scripts/landing-preview-1-screens.cjs` (check 2). If the copy and the live page ever differ, a section's height or pixels differ and the check fails.

When the redesign goes live, the right end state is the reverse: the live page renders from `landing-sections.ts`, and the copies are deleted. That is a live-file change, so it was not done here.

## 3. The section list (`components/public/landing/landing-sections.ts`)

| # | id | Label | current | new | Default |
|---|---|---|---|---|---|
| 1 | `hero` | Hero (with the trust strip) | ✓ | — | current |
| 2 | `chalkboard` | Chalkboard → online menu | — | ✓ ChalkboardToMenu | **new** |
| 3 | `does` | What it does | ✓ the six tiles | ✓ WhatItDoes | **new** |
| 4 | `steps` | How it works | ✓ | — | current |
| 5 | `testimonial` | Testimonial (GB only) | ✓ | — | current |
| 6 | `pricing` | Pricing | ✓ | — | current |
| 7 | `final` | Final call to action | ✓ | — | current |

- The default order is the live order, with the chalkboard inserted directly after the hero and the new "What it does" in place of the live one. Each entry's default is `new` where one exists.
- A future Figma section is added by giving its entry a `new` variant, or adding an entry with only `new`.
- New sections get the page's locale and `dir`, with English copy as asked. The chalkboard also gets the country code and money format for its prices.

## 4. Save-Data / 2G (your 8 Dec decision)

`section-motion.ts` now has:
- `savingData()`: `saveData === true` or effectiveType `slow-2g`/`2g`;
- `animationsWanted()`: reduced motion or savingData → no animation;
- `handwritingWanted()`: `!savingData()`.

Both islands set `data-chalk="1"` (which switches to Caveat) only when the section asks for Caveat **and** `handwritingWanted()`. So:

| Visitor | Animator | Caveat |
|---|---|---|
| Normal | on approach | on approach |
| Reduced motion | no | **yes** (kept, as decided) |
| Save-Data | no | **no** |
| 2G / slow-2g | no | **no** |

Place order still lands 0.22 s after the last row; the animator timing is unchanged.

## 5. Check results

`node scripts/landing-preview-1-screens.cjs` → **44 passed, 0 failed**: 10 server checks, plus 17 in Chromium and 17 in WebKit. Evidence is in `docs/landing-preview-1/checks.json`.

Also passing:
- `tsc --noEmit`: 0 errors.
- ESLint on every new or edited file: clean.
- `chalkboard-section-1-screens.cjs` 132/0, `what-it-does-1-screens.cjs` 61/0 and `landing-sections-perf-1.cjs` 100/0, all still passing after the Save-Data change.

### 5.1 Statuses (curl)
- `/dev/landing-preview?country=` uk, us, fr, de, pl, kg, gr, jp and ae → **200**.
- `?country=ru` → **404** (flag 3).

### 5.2 Fidelity: preview "All current" vs the live `/uk`

The live `/uk` page and `?s=hero:current,chalkboard:hidden,does:current,…` were each screenshotted in full. Each section was compared at the same position, pixel by pixel. "Different" means any channel differs; "visibly" means a difference over 24.

| Block | Chromium 1440 | Chromium 390 | WebKit 1440 | WebKit 390 |
|---|---|---|---|---|
| nav | 72 px · 0 / 0 | 72 · 0 / 0 | 72 · 0 / 0 | 72 · 0 / 0 |
| hero | 512 · 0 / 0 | 601 · 0 / 0 | 512 · 0 / 0 | 601 · 0 / 0 |
| trust strip | 62 · 0 / 0 | 160 · 0 / 0 | 61 · 0 / 0 | 160 · 0 / 0 |
| what it does | 756 · 0 / 0 | 1284 · 0 / 0 | 780 · 0 / 0 | 1283 · 0 / 0 |
| how it works | 454 · 0 / 0 | 706 · 0 / 0 | 454 · 0 / 0 | 705 · 0 / 0 |
| testimonial | 479 · 0 / 0 | 480 · 0 / 0 | 479 · 0 / 0 | 480 · 0 / 0 |
| pricing | 1395 · 0 / 0 | 2404 · 0 / 0 | 1395 · 0 / 0 | 2404 · 0 / 0 |
| final CTA | 706 · 0 / 0 | 687 · 0 / 0 | 706 · 0 / 0 | 687 · 0 / 0 |
| footer | 325 · 0 / 0 | 493 · 0 / 0 | 325 · 0 / 0 | 493 · 0 / 0 |
| **page height** | 4760 = 4760 | 6886 = 6886 | 4783 = 4783 | 6885 = 6885 |

Every section matches the live page with **0 different pixels**, at the same top, the same height and the same page height, with `lang` en-GB on both. The screenshots are `fidelity-{live,preview}-{1440,390}-{chromium,webkit}.png`.

### 5.3 First-screen requests (load to idle, no scrolling, 1440×1000)

| | Document | Scripts | Stylesheets | Fonts | Images | Animators |
|---|---|---|---|---|---|---|
| Live `/uk` (Chromium) | 568 KB | 32 · 1,142 KB | 2 · 231 KB | 3 · 98 KB | 5 · 54 KB | 0 |
| Preview, all current | 580 KB | 33 · 1,332 KB | 2 · 552 KB | 4 · 127 KB | 5 · 54 KB | 0 |
| Preview, defaults | 644 KB | 34 · 1,333 KB | 2 · 552 KB | 5 · 200 KB | 4 · 51 KB | **1** |
| Live `/uk` (WebKit) | 568 KB | 32 · 1,142 KB | 2 · 231 KB | 4 · 126 KB | 4 · 51 KB | 0 |
| Preview, all current (WebKit) | 580 KB | 33 · 1,332 KB | 2 · 552 KB | 5 · 155 KB | 4 · 51 KB | 0 |
| Preview, defaults (WebKit) | 644 KB | 34 · 1,333 KB | 2 · 552 KB | 6 · 228 KB | 4 · 51 KB | **1** |

(Dev-server sizes, uncompressed Turbopack chunks; they are not production numbers.)

- **All current vs live:** the whole difference is the root layout (flag 1a). The app layout's chunks are the extra script (supabase-js, posthog-js and the app's message namespace), its globals CSS and the Geist font. The live page's `app_(public)_public….css` and its lean chunks are replaced by those. The sections themselves add nothing.
- **Defaults vs all current:** exactly two extra requests:
  1. `chalkboard-animator` (the chalkboard is on the first screen, flag 1b);
  2. Caveat latin, `3679aa72…woff2`.
- The ~64 KB larger document is the two new sections' server HTML. "What it does" (805 px below the fold) loads nothing at load.

### 5.4 Defaults: CLS and loading on approach
- **CLS 0.0000** scrolling top to bottom at 1440 and 390, in both engines.
- **Every animator and Caveat request came with a new section within 800 px**, in both engines and at both widths. Distances below are from the fold, where negative means already on screen:

| Width | Chalkboard animator | Caveat | What-it-does animator |
|---|---|---|---|
| 1440 | −355 (on screen, at load) | −355 (at load) | what-it-does at 787 (Chromium) / 724 (WebKit) |
| 390 | −67 (on screen, at load) | −67 (at load) | what-it-does at 800 / 792 |

- No animator or Caveat request happened while no new section was within reach.
- Screenshots: `defaults-{1440,390}-{chromium,webkit}.png`.

### 5.5 Toolbar (both engines)
- **Hide "What it does":** the section leaves the page, and the address gets `does:hidden`.
- **Move the chalkboard down twice:** it ends up after "How it works" in both the page and the address (`…,steps:current,chalkboard:new,…`).
- **Switch "What it does" to current:** the live tiles show, and the address gets `does:current`.
- **Bookmarked address:** reopening it restores the same page and the same toolbar state.
- **All current:** every section is current, and the chalkboard (which only has a new variant) is hidden.
- **All new:** the new sections show; the rest stay current.
- **Reset:** goes back to `/dev/landing-preview` with the defaults.
- Screenshots: `toolbar-{chromium,webkit}.png`.

### 5.6 Save-Data, 2G and reduced motion (both engines)

| Simulated | Caveat requests | Animator requests | `data-chalk` (chalkboard, what-it-does) |
|---|---|---|---|
| Save-Data | **0** | 0 | 0, 0 |
| 2G | **0** | 0 | 0, 0 |
| Reduced motion | **1** | 0 | 1, 1 |

The Caveat requests were detected from the page's own `@font-face` rules.

### 5.7 git status
The only new paths are:
- `app/(app)/dev/landing-preview/`
- `components/public/landing/` (the new files, plus the Save-Data edit to `section-motion.ts` and the two islands)
- `scripts/landing-preview-1-screens.cjs`
- `docs/landing-preview-1/`
- this report

No file under `app/(public)`, `components/landing` or `lib` changed. The other paths in `git status` belong to other sessions' work and were not touched.

## 6. Toolbar and URL format

The toolbar sits bottom right, fixed, above everything (`z-index` max); it is always LTR and English and can be collapsed (▾ / "Landing preview ▴"). It has:
- **Country / language**: every country in the live header's country menu, labelled "own name — language". Changing it does a full page load.
- **All current · All new · Reset**: Reset does a full load of the bare address.
- **One row per section, in page order:** number and label, ↑ ↓, then `current` / `new` / `hidden` (only the variants the section has).

Section changes are a client navigation without scrolling, and the server renders the new composition. Every change writes a new address, so any version can be bookmarked or sent.

```
/dev/landing-preview?country=<segment>&s=<id>:<variant>,<id>:<variant>,…
```

- `country`: the country address segment (uk, us, fr, de, ae, kg, …). It defaults to `uk` and is left out when uk. The page's language is that country's. An unknown country gives 404.
- `s`: the sections in order, each `current` | `new` | `hidden`.
  - Sections left out are appended in their default order with their default variant.
  - Unknown ids, repeats and variants a section does not have are ignored.
  - When the state equals the default, the address has no `s` at all.
- `:` and `,` are written unescaped, so the address stays readable.

## 7. Not done

- **The live landing is not built from the section list.** That needs a live-file edit, which the prompt forbids. Until then the "current" sections are copies, and the fidelity check is the drift alarm (§2).
- **The new sections' copy is English in every language,** as the prompt said. The new sections have no translations yet.
- **No production-build measurement.** I was not allowed to run `next build`, so the §5.3 sizes are dev-server sizes.
- **The preview cannot match the public layout's first paint `lang`** (flag 4), and cannot run under PublicDocument without moving out of the gated `/dev` tree.
- **No Safari check by me.** I ran Playwright WebKit, not Safari.app. The addresses are in §9.

## 8. Manual delta (for the reference manual's next version; not applied: the manual is not in this prompt's file list)

> **§55 (landing): new subsection "The landing preview (dev only)".**
> `/dev/landing-preview` renders the whole landing as the live page does (MarketingFrame, the country's data, prices and language) with the sections taken from one ordered list, `components/public/landing/landing-sections.ts` (id, label, `current` and/or `new` variants). Default: the live order, with the chalkboard (ChalkboardToMenu) directly after the hero and the new WhatItDoes in place of the live "What it does". A floating dev toolbar switches each section between current / new / hidden, moves sections, and picks the country. All state is in the address (`?country=xx&s=id:variant,…`). The "current" sections are dev-only copies of the live page's JSX (`landing-current-sections.tsx`, from `page.tsx@b4ff9145`). ⛔ Any edit to the live landing's sections must be mirrored there until the live page is built from the list; `scripts/landing-preview-1-screens.cjs` (fidelity: "All current" = `/uk` pixel for pixel) fails when they drift. Gated (`/dev`, notFound in production) and noindex. OBSERVED 8 Dec 2026: 0 different pixels in every section at 1440 and 390, Chromium and WebKit.
>
> **§55 (landing redesign sections): Save-Data rule.** With `navigator.connection.saveData` or effectiveType `2g`/`slow-2g`, the new sections neither animate nor load Caveat (`handwritingWanted()` in `section-motion.ts`). They show the finished frame in the system font. Reduced motion still loads Caveat (no animation). Decided by Dominic, 8 Dec 2026.
>
> **Open item:** build the live landing from `landing-sections.ts` and delete the copies (ends the drift risk).

## 9. Addresses to open in Safari (your dev server on port 3000)

**Preview (works on plain localhost):**
- Defaults (UK): http://localhost:3000/dev/landing-preview
- All current (should look exactly like the live /uk): http://localhost:3000/dev/landing-preview?s=hero:current,chalkboard:hidden,does:current,steps:current,testimonial:current,pricing:current,final:current
- All new: http://localhost:3000/dev/landing-preview?s=hero:current,chalkboard:new,does:new,steps:current,testimonial:current,pricing:current,final:current
- Chalkboard after "How it works": http://localhost:3000/dev/landing-preview?s=hero:current,does:new,steps:current,chalkboard:new,testimonial:current,pricing:current,final:current
- France: http://localhost:3000/dev/landing-preview?country=fr
- Germany: http://localhost:3000/dev/landing-preview?country=de
- Poland: http://localhost:3000/dev/landing-preview?country=pl
- Russian (Kazakhstan address): http://localhost:3000/dev/landing-preview?country=kg
- Greek: http://localhost:3000/dev/landing-preview?country=gr
- Japanese: http://localhost:3000/dev/landing-preview?country=jp
- Arabic, RTL: http://localhost:3000/dev/landing-preview?country=ae
- USA: http://localhost:3000/dev/landing-preview?country=us

**The live landing to compare against (needs the hatchgrab subdomain; `localhost:3000/uk` gives 404):**
- http://hatchgrab.localhost:3000/uk

If Safari will not open `hatchgrab.localhost`, the preview addresses above still work. For the live page, add `127.0.0.1 hatchgrab.localhost` to `/etc/hosts`, or compare in Chrome, which resolves `*.localhost` by itself.

To test Save-Data in Safari: Safari has no `navigator.connection`, so it always behaves as a normal visitor. The Save-Data and 2G paths were checked with Playwright (§5.6).
