# The HatchGrab logo register

Every place the HatchGrab logo (the wordmark, its PNG renders, the share card) or the HatchGrab bolt icon is shown. **lib/brand.ts is the only file that names a logo or icon file**; everything below takes it from there. `scripts/brand-register.cjs` (in the harness list) fails if:

- another file names a logo or icon file;
- an asset in lib/brand.ts is missing from this page or from disk;
- a stray logo file sits in `public/` that lib/brand.ts does not name;
- a `file:line` below no longer shows the logo;
- any of the artwork still carries the old orange.

It was started by brand-logo-2 on 15 December 2026 (docs/brand-logo-2-report.md). Add a row here in the same change that adds a place.

**The artwork.**

- "GRAB" and the bolt are **#F26B1D**, the landing orange. The old orange was #EF8B2C.
- "HATCH" is **#16314F** (navy) or **#FFFFFF** (white).
- The viewBox is "21 39 1287 283", a 4.548 : 1 ratio.
- The rule for variants: **a dark background takes the white wordmark; a light background takes the navy one.** In `HatchGrabWordmark`, `variant="dark"` means "on a dark background" and draws the white wordmark.

Sizes are the drawn box in CSS px, measured in Chromium and WebKit (identical in both) at 390 / 1512 px wide. They were unchanged by brand-logo-2; the before/after numbers are in the report.

## Assets (lib/brand.ts)

| Constant | File | What | Pixel size |
|---|---|---|---|
| `HATCHGRAB_WORDMARK_SVG` | public/logos/hatchgrab-wordmark-landing.svg | wordmark, navy HATCH: for **light** backgrounds | vector |
| `HATCHGRAB_WORDMARK_WHITE_SVG` | public/logos/hatchgrab-wordmark-landing-white.svg | wordmark, white HATCH: for **dark** backgrounds | vector |
| `HATCHGRAB_LOGO_PNG` | public/logos/hatchgrab-logo.png | the navy wordmark as a PNG (emails, structured data) | 640 × 141 |
| `HATCHGRAB_LOGO_PNG_1X` | public/logos/hatchgrab-logo@1x.png | the same, half size: shown nowhere today, kept in step | 320 × 70 |
| `HATCHGRAB_LOGO_WHITE_PNG` | public/logos/hatchgrab-logo-white.png | white wordmark PNG: shown nowhere today, kept in step | 640 × 141 |
| `HATCHGRAB_LOGO_WHITE_PNG_1X` | public/logos/hatchgrab-logo-white@1x.png | the same, half size: shown nowhere today | 320 × 70 |
| `HATCHGRAB_SHARE_CARD_PNG` | public/logos/hatchgrab-share-card.png | og:image / twitter:image: the navy wordmark on white, 2 px navy border | 1200 × 630 |
| `FAVICON_ICO` | public/favicon.ico | bolt favicon (three PNGs inside) | 16, 32, 48 |
| `ICON_192_PNG` | public/icons/icon-192.png | bolt on white | 192 × 192 |
| `ICON_512_PNG` | public/icons/icon-512.png | bolt on white | 512 × 512 |
| `ICON_512_MASKABLE` | public/icons/icon-512-maskable.png | bolt on navy, maskable: in no manifest today | 512 × 512 |
| `APPLE_TOUCH_ICON` | public/apple-touch-icon.png | bolt on white | 180 × 180 |
| `HATCHGRAB_ICON_SVG` | public/icons/hatchgrab-icon.svg | bolt on navy as SVG: referenced nowhere today | 1024 viewBox |

**Helpers in lib/brand.ts.**

- `BRAND_ASSET_VERSION` ('4') and `versioned(path)` give the `?v=4` cache key.
- `brandAssetUrl(path)` gives an absolute, versioned URL for emails.
- `hatchgrabShareCard(origin)` gives the og:image object.
- `HATCHGRAB_LOGO_ORANGE_HEX` is #F26B1D.
- `HATCHGRAB_ORANGE_HEX` is **#EF8B2C, kept as a UI accent, not the logo** (see the report).

## Web: the wordmark (all through `HatchGrabWordmark`, components/brand/HatchGrabWordmark.tsx)

| Place | File and line | Asset | Variant | Size (390 / 1512) | Background |
|---|---|---|---|---|---|
| Live site header: landing, Features, FAQ, Compare/Pricing, About | `components/landing/LandingNav.tsx:120` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 145.5 × 32 / 168 × 36.9 | slate-900 |
| Live site footer: the same pages | `components/landing/LandingFooter.tsx:101` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 127 × 27.9 / 181.9 × 40 | slate-900 |
| Legal pages header (privacy, terms, …) | `components/legal/LegalChrome.tsx:105` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 145.5 × 32 / 168 × 36.9 | slate-900 |
| New landing header (preview only) | `components/public/landing/LandingHeader.tsx:72` | `HATCHGRAB_WORDMARK_SVG` | navy | 128 × 28 / 168 × 37 | cream rgba(255,249,243,.9) |
| New landing hero: the tablet drawing's wordmark (preview only) | `components/public/landing/HeroOrderDemo.tsx:158` | `HATCHGRAB_WORDMARK_SVG` | navy | 49.8 × 10.8 / 74 × 16 | #F8F7F5 |
| New landing footer (preview only) | `components/public/landing/LandingFooter.tsx:69` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 145.5 × 32 / 181.9 × 40 | navy #0F2440 |
| Sign-up card | `app/(app)/signup/page.tsx:90` | `HATCHGRAB_WORDMARK_SVG` | navy | 127 × 27.9 | white card |
| Focused flows' card: log in, forgot / reset password, verify email | `components/shared/FlowLogo.tsx:27` | `HATCHGRAB_WORDMARK_SVG` | navy | 218.3 × 48 | white card |
| Focused flows' header bar: /setup, the demo walkthrough | `components/shared/FlowLogo.tsx:20` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 127 × 28 (default) | slate bar |
| App header: dashboard, Manage, Admin, /app | `components/shared/AppHeader.tsx:99` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 112 × 24.6 / 140 × 30.8 | slate-900 |
| Truck page header (hatchgrab.com only; Village Foodie shows its own logo) | `app/(app)/trucks/[slug]/TruckClient.tsx:184` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 110 × 24.2 / 140 × 30.8 | slate-900 |
| Order page header (hatchgrab.com only) | `app/(app)/trucks/[slug]/order/page.tsx:4759` | `HATCHGRAB_WORDMARK_WHITE_SVG` | white | 110 × 24.2 / 140 × 30.8 | slate-900 |

**Where FlowLogo is used.**

- The card: `app/(app)/login/page.tsx:99`, `app/(app)/forgot-password/page.tsx:39` and `:63`, `app/(app)/reset-password/page.tsx:20` and `:149`, `app/(app)/verify-email/page.tsx:39`, `:68`, `:86` and `:100`, and `app/(app)/verify-email/VerifyEmailSuccess.tsx:36`.
- The header: `app/(app)/setup/page.tsx:209` and `:225`, and `components/demo/DemoWalkthrough.tsx:249`.

The kitchen screen (`/dashboard/<token>/kds`) shows **no** HatchGrab logo: its bar has the event, clock and indicators only.

## Emails: the PNG at an absolute, versioned URL (`HATCHGRAB_LOGO_URL`, lib/email-config.ts:56 = `brandAssetUrl(HATCHGRAB_LOGO_PNG)`)

All emails sit on a white background and use the navy PNG.

| Email | File and line | Width attribute → drawn |
|---|---|---|
| The email logo helper (emails-i18n-1): every newer email takes the logo from here | `lib/email-layout.ts:64` | `emailLogo(width)`, default 180 → 180 × 39.7 |
| The shared HatchGrab email frame (`emailShell`, emails-i18n-1) | `lib/email-layout.ts:63` | 180 → 180 × 39.7 |
| Admin › create operator: the operator welcome email and its resends (emails-i18n-1; was inline in the route) | `lib/operator-welcome.ts:74` | 180 → 180 × 39.7 (through `emailShell`) |
| Sign-up verification and self-serve welcome (shared shell) | `lib/email-signup.ts:63` | 180 → 180 × 39.7 |
| Demo link ("your demo") | `lib/demo-link-email.ts:47` | 180 → 180 × 39.7 |
| Demo "save my email" (emails-i18n-1: moved out of the route) | `lib/account-emails.ts:144` | 180 → 180 × 39.7 |
| Manage › team invite (emails-i18n-1: moved out of the route) | `lib/account-emails.ts:112` | 180 → 180 × 39.7 |
| Password reset (emails-i18n-1: logo added) | `lib/account-emails.ts:25` | 180 → 180 × 39.7 (`emailLogo`) |
| Verify a new login email (emails-i18n-1: logo added) | `lib/account-emails.ts:54` | 180 → 180 × 39.7 (`emailLogo`) |
| Verification link resent (emails-i18n-1: logo added) | `lib/account-emails.ts:81` | 180 → 180 × 39.7 (`emailLogo`) |
| Account deletion scheduled, to the owners (emails-i18n-1: logo added) | `lib/account-emails.ts:170` | 180 → 180 × 39.7 (`emailLogo`) |
| Operator's new-order email (emails-i18n-1: logo added) | `lib/email.ts:637` | 140 → 140 × 30.8 (`emailLogo`) |
| Operator's "No upcoming events" email (emails-i18n-1c: moved from scripts/run-scraper.js into the app, translated; logo added) | `lib/empty-schedule-email.ts:44` | 140 → 140 × 30.8 (`emailLogo`) |
| Till sales archive (emails-i18n-1: logo added) | `lib/till/archive-email.ts:33` | 160 → 160 × 35.3 (`emailLogo`) |
| Review request | `lib/reviews/email.ts:27` | 160 → 160 × 35.3 |
| Paperwork share and reminder (shared shell) | `lib/paperwork/email.ts:32` | 160 → 160 × 35.3 |
| Billing emails (payment failed, trial ending, …) | `lib/billing/emails.ts:99` | 140 → 140 × 30.8 |

**What carries no logo.**

- Outreach emails (`outreach_templates` rows, rendered by lib/outreach-template-render.ts) carry no logo. None of the 68 rows names a logo file, as read on 15 December 2026.
- Order and receipt emails carry no logo: they say "Powered by HatchGrab" in text.
- The custom-domain emails (setup instructions and "your address is live", lib/custom-domain/copy.ts) carry no logo: they are the truck's own notes to its web helper, signed with the truck's name.
- The founder's demo follow-up (lib/demo-followup.ts) carries no logo: it is a personal letter from Dominic.
- Emails only Dominic reads (support inbox, admin alerts, crons) carry no logo. scripts/emails-i18n-1.cjs checks each user email: the logo where listed above, none where listed here.
- "Powered by HatchGrab" lines (emails, embed, posters, dashboard QR) are **text** in Tailwind orange-600, not the logo.

## PDFs, share images and search

| Place | File and line | Asset | Variant | Size | Background |
|---|---|---|---|---|---|
| Plans PDF header (inlined from disk) | `lib/plans-pdf.ts:96` | `HATCHGRAB_WORDMARK_SVG` | navy | 136.4 × 30 | white |
| og:image / twitter:image: the root layout on every HatchGrab page | `lib/site-metadata.ts:33` | `HATCHGRAB_SHARE_CARD_PNG` | navy on white | 1200 × 630 | white |
| og:image: the landing page | `app/(public)/(site)/landing/page.tsx:159` | `HATCHGRAB_SHARE_CARD_PNG` | | 1200 × 630 | |
| og:image: Features | `app/(public)/(site)/features/page.tsx:113` | `HATCHGRAB_SHARE_CARD_PNG` | | 1200 × 630 | |
| og:image: FAQ | `app/(public)/(site)/faq/page.tsx:65` | `HATCHGRAB_SHARE_CARD_PNG` | | 1200 × 630 | |
| og:image: comparison articles | `app/(public)/[country]/[section]/[slug]/page.tsx:80` | `HATCHGRAB_SHARE_CARD_PNG` | | 1200 × 630 | |
| og:image: a truck with no photo of its own | `lib/truck-share-meta.ts:27` | `HATCHGRAB_SHARE_CARD_PNG` | | 1200 × 630 | |
| Organization logo in JSON-LD (unversioned URL) | `lib/structured-data.ts:50` | `HATCHGRAB_LOGO_PNG` | navy | 640 × 141 | transparent |

## Icons

| Place | File and line | Asset |
|---|---|---|
| Browser tab icons and Apple touch icon (app routes) | `app/(app)/layout.tsx:72` (to :80) | `FAVICON_ICO`, `ICON_192_PNG`, `ICON_512_PNG`, `APPLE_TOUCH_ICON`, all `versioned()` |
| The same for the public routes' root layout | `lib/root-metadata.ts:22` (to :30) | the same four |
| PWA manifest (static JSON; the check proves its URLs equal lib/brand's + `?v=4`) | public/manifest.json | `ICON_192_PNG`, `ICON_512_PNG`, `APPLE_TOUCH_ICON` |
| Android notification accent colour | `capacitor.config.ts:120` | `HATCHGRAB_LOGO_ORANGE_HEX` |

**Exempt from the check by exact line, because they route files rather than show them:**

- the proxy.ts matcher;
- `PUBLIC_TOP_FILES` in lib/top-level-routes.ts.

## Native apps: source files only (they reach users at the next app release)

| Platform | Files | What |
|---|---|---|
| iOS | ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png | app icon: bolt on white, 1024² |
| iOS | ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png, -1.png, -2.png | splash: the white wordmark, 900 px wide and centred, on #0F172A, 2732² |
| Android | android/app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher.png, ic_launcher_round.png, ic_launcher_foreground.png | launcher icons (48 to 192; foreground 108 to 432) |
| Android | android/app/src/main/res/drawable/splash.png and drawable-{land,port}-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/splash.png | splash: bolt on white |
| Both | capacitor.config.ts (`iconColor`) → ios/App/App/capacitor.config.json, android/app/src/main/assets/capacitor.config.json | generated copies, refreshed by `npx cap sync` |

The Android notification icon `drawable-*/ic_stat_hatchgrab.png` is a white silhouette; it has no orange and is unchanged.
