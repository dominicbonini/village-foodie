import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

// 🔴 LANGUAGE PHASE 0 (docs/language-phase-0-report.md): next-intl's request configuration, for server components
// (`getTranslations`). NO URL ROUTING and NO MIDDLEWARE — nothing in a URL names a language; the locale is
// resolved from the truck's country, or the visitor's for marketing (lib/i18n/locales.ts).
// LANGUAGE PHASE 1a (docs/language-phase-1a-report.md): messages are PRECOMPILED at build time — every ICU
// message in messages/*.json is compiled once by the build and the browser carries next-intl's format-only
// formatter instead of the ICU parser. Proven byte-identical to the uncompiled formatter for every message
// and every plural/select branch, in en-GB and en-US (the report's precompile proof).
const withNextIntl = createNextIntlPlugin({
  requestConfig: "./lib/i18n/request.ts",
  experimental: { messages: { path: "./messages", format: "json", locales: "infer", precompile: true } },
});

const nextConfig: NextConfig = {
  // @sparticuz/chromium ships the Chromium binary as files that must NOT be bundled/tree-shaken by
  // the server build — keep it (and puppeteer-core, which spawns that binary) external so the binary
  // is present in the verify-schedule-url function at runtime. Without this, launch fails on Vercel.
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  /* ══ 🔴 THE WEEKLY POST'S FONTS MUST BE IN THE SERVERLESS BUNDLE ════════════════════════
   * `lib/weekly-post/fonts.ts` reads the committed TTFs with `fs` at a path built from `process.cwd()`
   * and a filename chosen at runtime. The tracer cannot see through that, so without this the fonts
   * are present locally and ABSENT in production — the render would throw on a font file that exists
   * in the repository, which is the hardest shape of bug to diagnose from a deploy.
   * ⚠️ KEYED ON THE ROUTE THAT RENDERS. Only /api/weekly-post loads fonts; including them everywhere
   * would add 6.3MB to every function in the deployment. */
  outputFileTracingIncludes: {
    '/api/weekly-post': ['./assets/fonts/weekly-post/**'],
    /* legal-languages-1 (1 November 2026): a translated legal page reads its language's document (content/legal/<language>/…)
     * with `fs` at a path chosen at request time (lib/legal-documents.ts) — the tracer cannot see through that either. */
    '/[country]/privacy': ['./content/legal/**'],
    '/[country]/terms': ['./content/legal/**'],
    '/[country]/country-terms': ['./content/legal/**'],
    /* stamps-colour-1 (29 December 2026): the Wallet strip draws the stamps' bundled emoji pictures (public/loyalty-emoji/<key>.svg), read
     * with `fs` at a path chosen at request time (lib/loyalty/picture-server.ts). */
    '/api/wallet/apple': ['./public/loyalty-emoji/**'],
    '/api/wallet/apple/v1/[...path]': ['./public/loyalty-emoji/**'],
  },
  /* vercel-usage-1 (30 December 2026, docs/vercel-usage-1-report.md): THE TYPESCRIPT COMPILER IS NEVER NEEDED AT RUN TIME. puppeteer's
   * cosmiconfig names it for a .ts config file (node_modules/cosmiconfig/dist/loaders.js, a lazy require inside loadTs — there is no
   * such file here), so the tracer put 19.8 MB of `typescript` into each PDF/Chromium function (features PDF, Admin inbox and
   * attachments, verify-schedule-url). Function Storage is billed per deployment kept. */
  outputFileTracingExcludes: {
    '/**': ['node_modules/typescript/**'],
  },
  /* compare-de-1 (24 October 2026): a comparison page's Markdown and JSON twins — /de/vergleich/foodtruck-bestellsystem.md
   * and .json — are served by app/api/compare/[country]/[section]/[slug]/[format]/route.ts. afterFiles is checked before
   * the dynamic routes, so the twin never reaches app/[country]/[section]/[slug] as a slug with a dot in it. The route
   * applies the page's own visibility (off → 404; admin → admins only), and proxy.ts adds noindex/no-store on both. */
  async rewrites() {
    return {
      beforeFiles: [],
      afterFiles: [
        { source: '/:country([a-z]{2})/:section([a-z0-9-]+)/:slug([a-z0-9-]+).:format(md|json)', destination: '/api/compare/:country/:section/:slug/:format' },
      ],
      fallback: [],
    }
  },
  /* cwv-2 (6 November 2026): two root layouts (app/(app) and app/(public)) and no app/layout.tsx — an address that matches no route
   * renders app/global-not-found.tsx (today's 404 page exactly) instead of Next's bare default (docs/cwv-2-report.md §4). */
  experimental: {
    globalNotFound: true,
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
    ],
  },
  /* next-upgrade-1 (1 December 2026, Dominic): `next dev` (16.3+) writes an AGENTS.md instruction block when it detects an AI coding agent —
   * off: no extra instruction file in the repository. */
  agentRules: false,
  /* landing-preview-1 (8 December 2026, Dominic): `next dev` only — lets a phone on the local network open the dev server through
   * hatchgrab.<Mac's IP>.nip.io (an own HatchGrab host for proxy.ts; a bare IP is 404 there as a custom domain). Without it Next 16
   * refuses the HMR websocket from that origin and the page never hydrates. Production ignores this. Update it if the Mac's IP changes. */
  allowedDevOrigins: ['hatchgrab.192.168.50.104.nip.io'],
};

export default withNextIntl(nextConfig);
