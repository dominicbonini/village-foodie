# brand-logo-2: the new HatchGrab logo everywhere, from one source

15 December 2026 · branch `batch-2` · **not deployed, not committed** · no dev-server restart · no database writes · no `outreach_templates` row touched.

## 1. Summary

The new logo (the landing orange **#F26B1D**, replacing **#EF8B2C**; navy #16314F and the shape are unchanged) is now used on the site, in emails, in the plans PDF, on the share card, in the favicon and web icons, and in the iOS/Android source files. Every place gets it from **`lib/brand.ts`**, the only file allowed to name a logo or icon path. Every place is listed in **`docs/brand-register.md`**. **`scripts/brand-register.cjs`** (in `scripts/harnesses.json`) fails if a new place names a path directly, if the register goes stale, or if the old orange comes back. Sizes are unchanged everywhere. Every logo already used the correct light or dark version for its background, so none was swapped.

**⚠️ The one thing that must not be missed:** `public/logos/hatchgrab-wordmark-landing.svg` and `hatchgrab-wordmark-landing-white.svg` are **untracked** (`??`), and the old `hatchgrab-wordmark(.svg|-white.svg)` are deleted. Commit and deploy these two files together with the code, or the site loses its logo.

## 2. Inventory: the register

Full inventory: [docs/brand-register.md](brand-register.md). Every entry gives a `file:line`, and the check script re-reads each one. Sections:

- **Assets** (lib/brand.ts): two wordmark SVGs, four PNG wordmarks (640×141 and 320×70, dark and white), the share card (1200×630), favicon.ico, icon-192/512/512-maskable, apple-touch-icon, hatchgrab-icon.svg.
- **Web**: AppHeader, FlowLogo (/setup, the demo walkthrough), the truck page and order page (HatchGrab host), the live landing header/footer, the new landing header, the hero phone and footer, Signup, the Login card, Dashboard, Manage, Admin.
- **Emails**: the 10 templates in lib, plus the 3 templates written inline in API routes, all through `HATCHGRAB_LOGO_URL`.
- **PDFs, share images, search**: the plans PDF wordmark, og:image/twitter:image on landing, features, FAQ, compare pages, the site metadata and truck share meta; the JSON-LD logo.
- **Icons**: the layout and root-metadata icons, manifest.json, and the service-worker/offline page where they apply.
- **Native**: the iOS AppIcon and splash images; the Android launcher mipmaps and splash drawables; `capacitor.config.ts` iconColor.
- **Exemptions** (by exact line): the `proxy.ts` matcher and `lib/top-level-routes.ts` PUBLIC_TOP_FILES. These name the files for routing, not for display.

## 3. One source

- **`lib/brand.ts`** (rewritten; its first three lines point to the register):
  - path constants: `HATCHGRAB_WORDMARK_SVG`, `HATCHGRAB_WORDMARK_WHITE_SVG`, `HATCHGRAB_LOGO_PNG`, `HATCHGRAB_LOGO_PNG_1X`, `HATCHGRAB_LOGO_WHITE_PNG`, `HATCHGRAB_LOGO_WHITE_PNG_1X`, `HATCHGRAB_SHARE_CARD_PNG`, `HATCHGRAB_SHARE_CARD_SIZE`, `FAVICON_ICO`, `ICON_192_PNG`, `ICON_512_PNG`, `ICON_512_MASKABLE`, `APPLE_TOUCH_ICON`, `HATCHGRAB_ICON_SVG`;
  - cache-busting helpers: `BRAND_ASSET_VERSION = '4'`, `versioned()`, `brandAssetUrl()`, `hatchgrabShareCard()`;
  - colour: `HATCHGRAB_LOGO_ORANGE_HEX = '#F26B1D'`.
- **`components/brand/HatchGrabWordmark.tsx`** gained `width` / `height` / `alt` props. Seven hard-coded `<img>` logos now use it, with the same size, classes and alt text as before:
  - components/shared/AppHeader.tsx and FlowLogo.tsx;
  - TruckClient.tsx and order/page.tsx;
  - LandingHeader.tsx, LandingFooter.tsx and HeroOrderDemo.tsx.
- **Share card**: the 4 marketing pages, lib/site-metadata.ts and lib/truck-share-meta.ts all use `hatchgrabShareCard()`.
- **Emails**: `HATCHGRAB_LOGO_URL = brandAssetUrl(HATCHGRAB_LOGO_PNG)` (lib/email-config.ts:56).
- **Icons**: app/(app)/layout.tsx and lib/root-metadata.ts use `versioned(...)`. In manifest.json, `?v=3` → `?v=4`.
- **`capacitor.config.ts`**: `iconColor: HATCHGRAB_LOGO_ORANGE_HEX`.
- **Duplicates removed**: the old `hatchgrab-wordmark.svg` and `-white.svg`. Comments that named file paths were reworded.

## 4. New artwork, same sizes

| File | Size | How it was regenerated | Check |
|---|---|---|---|
| logos/hatchgrab-logo.png, -white.png | 640×141 | sharp render of the new SVG | old orange 0 % |
| logos/hatchgrab-logo@1x.png, -white@1x.png | 320×70 | the 640 halved | old orange 0 % |
| logos/hatchgrab-share-card.png | 1200×630 | Chromium render of the card at the measured position (left 159.5, top 218, width 880) | the old SVG at that position reproduces the old card at mean difference 0.0814 |
| favicon.ico (16/32/48) | same | each PNG inside recoloured, ICO rebuilt | ✓ |
| icons/icon-192, icon-512, icon-512-maskable, apple-touch-icon | same | recoloured with blending preserved | ✓ |
| icons/hatchgrab-icon.svg | — | fill → #F26B1D | ✓ |

Side-by-side images: `docs/brand-logo-2/rasters-before-after.png` and `logos-before-after.png`.

Old-orange check after the change: 0 % in every file. Anti-aliased edges are ≤ 0.5 % within ±18 of the colour, which is expected.

## 5. Right version for the background

Every place already matched its background, so nothing was swapped:
- the white logo sits on slate-900 (the app header) and navy #0F2440 (the new footer);
- the dark logo sits on white or cream everywhere else.

The screenshot script records each logo's background colour (`docs/brand-logo-2/after-boxes.json`).

## 6. Sizes before and after (CSS px; identical in all 376 after-captures)

| Place | 390 | 1512 |
|---|---|---|
| Live landing header | 145.5×32 | 168×36.9 |
| Live landing footer | 127×27.9 | 181.9×40 |
| New landing header | 128×28 | 168×37 |
| New landing hero phone | 49.8×10.8 | 74×16 |
| New landing footer | 145.5×32 | 181.9×40 |
| Signup | 127×27.9 | 127×27.9 |
| Login card | 218.3×48 | 218.3×48 |
| Truck / order page (HatchGrab host) | 110×24.2 | 140×30.8 |
| Dashboard / Manage / Admin | 112×24.6 | 140×30.8 |
| Emails | 180×39.7 · 160×35.3 · 140×30.8 (by template) | — |
| Plans PDF | 136.4×30 | — |

## 7. Evidence (`docs/brand-logo-2/`, 344 files)

- **Screens** (`scripts/brand-logo-2-screens.cjs`): 14 pages × 390/1512 × Chromium/WebKit, English. Each capture has a full screenshot, a logo crop and a footer crop.
  - Before: 56/56 checks.
  - After: 376/376: same number of logos, same boxes, same backgrounds, new artwork in every place.
  - The kitchen screen is included and correctly has no logo.
- **Documents** (`scripts/brand-logo-2-docs.cjs`):
  - 10 email templates rendered through the real lib functions (sending stubbed), plus the 3 inline route templates;
  - the plans PDF (GB);
  - the share card.
  - Before: 24/24. After: 37/37: the email logo URL now ends `?v=4`, the PDF wordmark uses only the new orange, sizes are equal.
  - Files: before/after `-email-*.png`, `-plans-pdf.pdf` / `-p1.png` and `-share-card.png`, plus `before-docs.json` / `after-docs.json`.
- Both screenshot scripts are in the harness list's `needs_a_browser` group, so the normal run skips them.

## 8. Checks

- `scripts/brand-register.cjs`: **41 passed, 0 failed**. Negative tests (a planted path, a missing register line, a stray file in public/logos) each fail as they should.
- `tsc --noEmit`: clean.
- eslint: no new problems in any changed file. The three edited language-phase scripts have the same counts as at HEAD (13 / 11 / 28, all pre-existing); the four new scripts have 0. The app files have three fewer warnings than before.
- `run-harnesses --dry-run`: every listed harness passes the safety screen.
- **Existing checks updated in this same round (V16.47).** A new named-change module, `scripts/_lp-brand-logo-2.cjs`, does one thing: its `asBefore()` rewrites today's paths back to the previous ones (`-landing` filenames → old filenames, `?v=4` → `?v=3` / no query), so checks built on the old captures keep comparing everything else byte for byte. It is wired into the following checks, each now failing exactly the same set as a baseline copy of this tree with only brand-logo-2 reverted:

  | Check | Failures now = baseline |
  |---|---|
  | marketing-country-parity | 119/145 passed both |
  | faq-3 | 189/198 passed both |
  | us-rehearsal-fixes | 23 ✗ both |
  | tidy-1 | 1 ✗ both |
  | us-polish-batch (og:image expectation now `?v=4`) | 7 ✗ both |
  | plans-data-model | 36 ✗ both |
  | language-phase-1a | 430 ✗ both |
  | language-phase-1c | 233 ✗ both |
  | language-phase-1e (`_lp1e-named` / `_lp1e-checks`) | 52 ✗ both |
  | language-phase-1e-tidy | 90 ✗ both |

- **contact-1**: the moved-file lists are identical to the baseline. Only its bundle count is one higher (1106 vs 1105), in a check that was already failing. I did not change it.
- **Already failing before this change**: 51 of the 82 harnesses that touch these areas fail **identically on the baseline**. Examples: the MenuPageCards CSS bundling error left by menu-import-pages-1, and the lib/i18n dev-file checks. brand-logo-2 adds nothing to them.

## 9. Native apps: source files only, for the next app release

Nothing was built, no versions were bumped, nothing was submitted. Updated so the next release ships the new logo:

- **iOS**:
  - `ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png` (recoloured);
  - `Splash.imageset/splash-2732x2732.png`, `-1.png`, `-2.png`: re-rendered from the new white SVG on #0F172A at the measured position (width 900, left 915.5, top 1267.05; the old SVG at that position matches the old splash at mean difference 0.1254).
- **Android**:
  - `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png`, `ic_launcher_round.png`, `ic_launcher_foreground.png`;
  - `drawable/splash.png` and `drawable-{land,port}-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/splash.png`.
  - `ic_stat_hatchgrab` is unchanged: it has no orange.
- **capacitor.config.ts** `iconColor` now comes from lib/brand (#F26B1D). The generated `ios/…/capacitor.config.json` and `android/…/capacitor.config.json` still contain the old value. `npx cap sync` refreshes them at the next app build.

## 10. Flags and open points

1. **Untracked SVGs.** The two `-landing` SVGs must be committed with this change (see §1).
2. **The UI orange (decision for you).** `HATCHGRAB_ORANGE_HEX = '#EF8B2C'` is kept, now commented as a UI accent rather than the logo colour. #EF8B2C is still used as a UI accent in:
   - `landing.css` `--orange` and the landing illustration rectangles;
   - CostComparison and InboxTab;
   - the email sign-up button;
   - the plans PDF `--orange`.

   The brief covered the logo only, so these were left alone. The dev-only "new look" switch already maps them to #F26B1D.
3. **Caches.**
   - Emails, og:image/twitter:image and the icons now carry `?v=4`, so caches pick up the new files.
   - The JSON-LD `logo` stays unversioned. Its value is a fixed URL for search engines, and it now serves the new PNG.
   - Emails already sent keep loading the same unversioned PNG URL, so they will show the new logo once deployed.
4. **Not screenshotted:**
   - the FlowLogo header on /setup and in the demo walkthrough. Its size and alt text are unchanged and it is covered by the register check;
   - the new landing's footer in the "before" shots. The page hid it then, so the before logo crop covers it instead.
5. **Inline route emails** (3) are rendered with placeholder values, because they are template literals inside the routes.
6. **Harness noise:** the plans-PDF render logs INVALID_MESSAGE errors from the seeded catalogue fixture. They don't stop the render.
7. **Pre-existing harness failures:** the 51 in §8 are not from this change.

## 11. Files changed (all uncommitted)

- **Code:**
  - lib/brand.ts, lib/email-config.ts, lib/site-metadata.ts, lib/truck-share-meta.ts, lib/root-metadata.ts, lib/plans-pdf.ts (comment only);
  - components/brand/HatchGrabWordmark.tsx, components/shared/AppHeader.tsx, components/shared/FlowLogo.tsx;
  - components/public/landing/LandingHeader.tsx, LandingFooter.tsx, HeroOrderDemo.tsx;
  - app/(app)/layout.tsx, app/(app)/trucks/[slug]/TruckClient.tsx, app/(app)/trucks/[slug]/order/page.tsx;
  - app/(public)/(site)/landing/page.tsx, features/page.tsx, faq/page.tsx, [country]/[section]/[slug]/page.tsx;
  - capacitor.config.ts.
- **public/:**
  - the rasters in §4;
  - manifest.json;
  - the two SVGs deleted; the two `-landing` SVGs untracked.
- **Native:** §9.
- **Docs:**
  - docs/brand-register.md (new);
  - docs/brand-logo-2/ (new, 344 files);
  - this report.
- **Scripts:**
  - new: scripts/brand-register.cjs, brand-logo-2-screens.cjs, brand-logo-2-docs.cjs, _lp-brand-logo-2.cjs;
  - edited: harnesses.json, marketing-country-parity.cjs, faq-3.cjs, us-rehearsal-fixes.cjs, tidy-1.cjs, us-polish-batch.cjs, plans-data-model.cjs, _lp1e-named.cjs, _lp1e-checks.cjs, language-phase-1a.cjs, language-phase-1c.cjs, language-phase-1e-tidy.cjs.

Note: some of these files also have uncommitted changes from earlier rounds on batch-2 (the git status lists many). This report covers only the brand-logo-2 changes.

## Undo (only if Dominic asks)

No SQL. Every changed tracked file is in git HEAD; the untracked new files can be deleted.
- `git checkout HEAD -- <files in §11>` restores code, public/ rasters, manifest, native images and scripts, including the two deleted wordmark SVGs.
- Before running that, check that no other round's uncommitted work in those files is lost. Some app files carry earlier batch-2 edits.
- Copies of the original artwork are also in `/private/tmp/claude-501/s/461505140592/scratchpad/bl2-orig/`. The scratchpad is temporary and may be cleared.
- Delete the new files: docs/brand-register.md, docs/brand-logo-2/, scripts/brand-register.cjs, brand-logo-2-screens.cjs, brand-logo-2-docs.cjs, _lp-brand-logo-2.cjs. Remove `brand-register.cjs` and the two screenshot scripts from scripts/harnesses.json.
