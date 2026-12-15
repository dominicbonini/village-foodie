// 🔴 THE LOGO REGISTER: docs/brand-register.md lists every place the HatchGrab logo is shown (file and line, asset, variant, size,
// background). THIS FILE IS THE ONLY ONE THAT MAY NAME A LOGO OR ICON FILE: scripts/brand-register.cjs fails when any other source
// file names one, or when an asset below is missing from the register. Add a place → add its row there (brand-logo-2, 15 Dec 2026).
export const BRANDS = {
  VILLAGE_FOODIE: {
    name: 'Village Foodie',
    domain: 'www.villagefoodie.co.uk',
    logo: '/logos/village-foodie-logo-v2.png',
    focus: 'consumer' as const,
  },
  HATCHGRAB: {
    name: 'HatchGrab',
    domain: 'www.hatchgrab.com',
    logo: '/logos/village-foodie-logo-v2.png', // temporary — replace when HatchGrab logo exists
    focus: 'operator' as const,
  },
} as const

// ── HATCHGRAB LOGO ASSET PATHS — ONE DEFINITION EACH (V9.7; brand-logo-2) ───────────────────────────
// 🔴 THESE EXIST BECAUSE TWO CALL SITES HARDCODED TWO DIFFERENT PATHS FOR THE SAME LOGO, and only one of
// them resolved: app/manage/[token]/page.tsx used '/logos/hatchgrab.png' (which never existed, so the QR
// poster silently fell back to the text "Powered by HatchGrab") while lib/email-config.ts used
// '/logos/hatchgrab-logo.png'. Two spellings of one asset is the makeCartKey duplication class; import
// from here rather than typing a path.
// ⚠️ SVG for the WEB, PNG for EMAIL — this is not a preference. Email clients do not render SVG, so
// HATCHGRAB_LOGO_PNG is the only correct choice in an email template. Never swap it for the SVG.
// ⚠️ WHITE variants are for DARK backgrounds (e.g. bg-slate-900 headers/nav); the plain variants carry
// navy "HATCH" and are for light backgrounds. Picking the wrong one renders the wordmark invisible.
// Artwork is TIGHT-CROPPED (30 July 2026): viewBox "21 39 1287 283" / 640 × 141 (PNG) — ratio 4.548:1
// (was 3.97:1 before the crop; the artwork is unchanged, only surrounding whitespace was removed).
// ⚠️ EVERY hardcoded width/height PAIR must use 4.548:1 — a stale pair letterboxes or squashes. Set it or an
// aspect-ratio at every call site so there is no layout shift.
// 🟠 brand-logo-2 (15 December 2026): THE LANDING ORANGE EVERYWHERE. The artwork is public/logos/hatchgrab-wordmark-landing(-white).svg
// ("GRAB" #F26B1D; "HATCH" #16314F / #FFFFFF; same viewBox as before). The old #EF8B2C files hatchgrab-wordmark(-white).svg are gone;
// every PNG below was re-rendered from the new SVGs at its old pixel size, and the icons recoloured (docs/brand-logo-2-report.md).
export const HATCHGRAB_WORDMARK_SVG       = '/logos/hatchgrab-wordmark-landing.svg'         // navy HATCH — LIGHT backgrounds
export const HATCHGRAB_WORDMARK_WHITE_SVG = '/logos/hatchgrab-wordmark-landing-white.svg'   // white HATCH — DARK backgrounds
export const HATCHGRAB_LOGO_PNG           = '/logos/hatchgrab-logo.png'            // 640 × 141, navy HATCH — emails, structured data
export const HATCHGRAB_LOGO_PNG_1X        = '/logos/hatchgrab-logo@1x.png'         // 320 × 70 (nothing shows it today; kept in step)
export const HATCHGRAB_LOGO_WHITE_PNG     = '/logos/hatchgrab-logo-white.png'      // 640 × 141, white HATCH (nothing shows it today)
export const HATCHGRAB_LOGO_WHITE_PNG_1X  = '/logos/hatchgrab-logo-white@1x.png'   // 320 × 70 (nothing shows it today)
export const HATCHGRAB_SHARE_CARD_PNG     = '/logos/hatchgrab-share-card.png'      // 1200 × 630, og:image / twitter:image
export const HATCHGRAB_SHARE_CARD_SIZE    = { width: 1200, height: 630 } as const

// ── ICONS (the bolt) ────────────────────────────────────────────────────────────────────────────────
// favicon.ico (16/32/48), the PNG icons and the Apple touch icon are the HatchGrab bolt. public/manifest.json is a static file and
// cannot import this; scripts/brand-register.cjs checks that its icon URLs equal these (versioned) paths.
export const FAVICON_ICO       = '/favicon.ico'
export const ICON_192_PNG      = '/icons/icon-192.png'
export const ICON_512_PNG      = '/icons/icon-512.png'
export const ICON_512_MASKABLE = '/icons/icon-512-maskable.png'   // in no manifest today; kept in step
export const APPLE_TOUCH_ICON  = '/apple-touch-icon.png'
export const HATCHGRAB_ICON_SVG = '/icons/hatchgrab-icon.svg'     // the bolt as an SVG; referenced nowhere today

// ⚠️ THE VERSION IS NOT DECORATION. Favicons, e-mail images (Gmail's proxy) and share cards (Facebook, LinkedIn, WhatsApp) are cached
// by URL, often for weeks: the same URL keeps the old orange after a deploy. Bump this whenever any logo or icon file changes.
// v=3 was the bolt favicon (V9.x); v=4 is brand-logo-2's landing orange.
export const BRAND_ASSET_VERSION = '4'
/** A root-relative brand asset with its cache version: '/icons/icon-192.png' → '/icons/icon-192.png?v=4'. */
export const versioned = (asset: string): string => `${asset}?v=${BRAND_ASSET_VERSION}`
/** The deployed HatchGrab origin (NEXT_PUBLIC_HATCHGRAB_URL in previews). */
export const HATCHGRAB_PUBLIC_ORIGIN = process.env.NEXT_PUBLIC_HATCHGRAB_URL ?? 'https://www.hatchgrab.com'
/** An ABSOLUTE, versioned URL for a brand asset — e-mails and share cards have no origin to resolve a path against. */
export const brandAssetUrl = (asset: string, origin: string = HATCHGRAB_PUBLIC_ORIGIN): string => `${origin}${versioned(asset)}`
/** The share card for og:image / twitter:image: absolute and versioned, on `origin` (default: the production site, as the pages always named it). */
export const hatchgrabShareCard = (origin: string = 'https://www.hatchgrab.com') =>
  ({ url: `${origin}${versioned(HATCHGRAB_SHARE_CARD_PNG)}`, ...HATCHGRAB_SHARE_CARD_SIZE })

// ── HATCHGRAB BRAND ORANGE ──────────────────────────────────────────────────────────────────────────
// 🔴 brand-logo-2 (15 December 2026): THIS IS NO LONGER THE LOGO'S ORANGE. It was read off the old wordmark's "GRAB" fill (#EF8B2C);
// the logo is now the landing orange, HATCHGRAB_LOGO_ORANGE_HEX below. This value is a UI accent — the sign-up e-mail's button and
// the plans PDF's accents — and is left as it was: changing a button colour is not part of the logo change (an open question for
// Dominic in docs/brand-logo-2-report.md).
//
// ⚠️ THIS IS A HEX, AND EVERYTHING ELSE IN THIS FILE'S COLOUR SECTION IS A TAILWIND CLASS STRING. That
// is deliberate, not an oversight: the class strings exist as documentation for surfaces Tailwind
// purges dynamic values from, whereas this is consumed where Tailwind cannot reach — inline styles in
// EMAIL templates. The `_HEX` suffix marks the difference so nobody drops it into a className.
//
// ⚠️ CURRENT SCOPE: lib/plans-pdf.ts (accents) only. 🟠 emails-i18n-1b (15 Dec 2026): NO EMAIL USES THIS ANY MORE — every email's
// orange is HATCHGRAB_LOGO_ORANGE_HEX below (lib/email-layout.ts). The sign-up button's old note follows. White text on it measures 2.50:1, below the 4.5:1
// AA floor for normal text — accepted as a deliberate BRAND decision for email, where the button is
// large, short and unmissable. 🔴 THE APP-WIDE BUTTON COLOUR IS A SEPARATE DECISION AND MUST NOT
// INHERIT FROM HERE. The app's orange-600 (#ea580c, 3.56:1) is already a recorded accessibility
// backlog item; adopting a *lower*-contrast value across the product because an email uses it would
// make that backlog worse, not better.
export const HATCHGRAB_ORANGE_HEX = '#EF8B2C'
/** The logo's orange: the "GRAB" fill of the artwork above (and the bolt of every icon). Also THE ONE ORANGE OF EVERY EMAIL
 *  (buttons, links, accents; tints through lib/email-layout emailOrangeTint) — emails-i18n-1b. */
export const HATCHGRAB_LOGO_ORANGE_HEX = '#F26B1D'
export const HATCHGRAB_NAVY_HEX   = '#16314F'

export function getBrandFromHost(host: string) {
  if (host.includes('hatchgrab')) return BRANDS.HATCHGRAB
  return BRANDS.VILLAGE_FOODIE // default
}

export function isHatchGrabHost(host: string): boolean {
  return host.includes('hatchgrab')
}

// ── Operator surface colour tokens ────────────────────────────────
// NOT imported into components directly (Tailwind purges dynamic class strings).
// Use as documentation: when changing operator header colour, update here AND
// every bg-slate-900 in AppHeader.tsx, tabs bars, and any future operator pages.
export const HEADER_BG = 'bg-slate-900'   // AppHeader — all operator headers
export const TABS_BG   = 'bg-slate-900'   // tabs bar below header (must match HEADER_BG)
export const PAGE_BG   = 'bg-slate-50'    // operator page content area
