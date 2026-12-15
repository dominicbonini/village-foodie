# next-upgrade-1 — Next.js 16.1.6 → 16.4.6

1 December 2026 · branch `batch-2` · nothing pushed or deployed, no database writes, no `.env` file opened, no live truck tested.

## 0 · Summary

- **Upgraded:** `next` and `eslint-config-next` from 16.1.6 to **16.4.6**, the latest stable 16.x. 16.5 exists only as preview / rc / canary, and 17 is not released. No other dependency in `package.json` changed. The lockfile changes are all Next's own sub-packages (§2).
- **`next.config.ts` — two changes, both your decisions of 1 Dec:**
  - `experimental.rootParams` and its two comment lines are removed. 16.4.6 dropped the key from its config type because `next/root-params` is on by default from 16.3, and the build failed type-checking on it.
  - `agentRules: false` is added, so `next dev` stops writing `AGENTS.md`.
  - Every other line is unchanged.
- **No app code changed.**
- **Behaviour against a 16.1.6 production build:**
  - the cache and proxy checks are 17/18 identical; the one difference is a `Vary: Accept-Encoding` header on an API route, from 16.4.6's self-hosted compression, which doesn't apply on Vercel;
  - the 404 pages are 10/10 identical in status, language and text, and 20/20 screenshots are pixel-identical. The country 404 still reads its country: German on `/de/features/nothing` and `/de/vergleich/nothing`, Arabic on `/ae/features/nothing`, French on `/fr/features/nothing`.
- **Checks:**
  - `tsc` 0;
  - `npm run build` passes, with the same 197 routes and paths and the same 180 dynamic routes;
  - full sweep (252): 233 passed, 19 failed — exactly the recorded baseline at its recorded counts.
- **Three harness files changed** (§6):
  - cwv-2: one check re-pinned for the removed `rootParams` key;
  - event-types-render: now measures with the Manage page's own stylesheets. It joined every stylesheet in the build, which made it flip between builds, and it failed on 16.4.6's CSS;
  - france-notes-1: footer-1c's later edits were tripping its scope check — my slip from yesterday, now fixed.
- **Memory:** this 46-page test does not show the hoped-for drop.
  - 16.4.6 idles lower (about 455 MB against about 640 MB).
  - While compiling, both versions climb to 2–4 GB, and the run-to-run spread is wider than any difference between versions (§5).
  - The 15 GB growth builds up over long editing sessions, which a scripted test like this can't reproduce.
  - Memory eviction is on by default in 16.4.6 and needs no config (§3).
- **No servers left running.** Every dev and production server I started was stopped, and each `AGENTS.md` my runs created was deleted before `agentRules: false` went in. None was created after it.
- **The four `scripts/fixtures/language-phase-*-us-changed.txt` files were restored** to their committed version (§7).

## 1 · Flags

- **Nothing in either prompt arrived garbled.**
- **I stopped once, for the `rootParams` conflict**, and you decided A on 1 Dec: the upgrade broke the build on a line the prompt said to keep.
- **The country 404 example addresses:**
  - `/de/does-not-exist` and `/ae/does-not-exist` match no route at all (one segment after the country). Both on 16.1.6 and on 16.4.6 they render the site-wide English 404 ("Page not found"), not the country's.
  - The country 404, which uses root params, renders for addresses inside a country route, such as `/de/features/nothing`.
  - I checked both kinds, 10 addresses in all (§4.3); all are identical to 16.1.6.
- **The new lint rule.** `eslint-config-next` 16.4.6 adds a rule, `@next/next/no-location-assign-relative-destination`. It warns (not errors) on 10 deliberate full-page navigations: the order page (3), `VerifyEmailSuccess`, `DemoGetStarted` (2), `TemplatesPanel`, the native `InAppNavigationGuard`, `OperatorDeviceConfig` and `signOut`. Lint isn't part of the build, so I changed nothing. The rest of the repo's lint state is as before (748 existing errors, mostly `no-explicit-any`).
- **`npm install` printed install-script warnings** for esbuild, @swc/core, puppeteer and unrs-resolver. None of those packages changed version, so nothing was reinstalled without its script.

## 2 · What changed

### `package.json`

- `"next": "16.1.6"` → `"16.4.6"`
- `"eslint-config-next": "16.1.6"` → `"16.4.6"`
- Both stay pinned exactly, as before.

### `package-lock.json` (45 entries)

All of these come with Next or eslint-config-next; nothing else was asked for:

- `@next/env`, `@next/eslint-plugin-next` and the eight `@next/swc-*` platform binaries: 16.1.6 → 16.4.6;
- Next's optional image library: `sharp` 0.34.5 → 0.35.6, with its `@img/sharp-*` platform packages (two new wasm entries) and `@emnapi/runtime` 1.11.1 → 1.11.3;
- Next's own nested `postcss` 8.4.31 → 8.5.23, and `@swc/helpers` 0.5.15 → 0.5.23;
- three hoisted patch bumps within their existing ranges: `fastq` 1.20.1 → 1.20.3, `nanoid` 3.3.12 → 3.3.20, `semver` 7.8.4 → 7.8.6.

React (19.2.3), next-intl (4.14.8; it accepts Next ^16), TypeScript and Node (22.22.3; Next needs ≥ 20.9) satisfy 16.4.6 as they are.

### `next.config.ts`

- `experimental.rootParams: true` and its comment are removed. `experimental.globalNotFound: true` stays.
- `agentRules: false` is added at the top level, with a one-line comment. I confirmed the name and placement in the 16.4.6 docs shipped with the package (`node_modules/next/dist/docs/.../agentRules.md`: "Set `agentRules` to `false` to disable this behavior", shown as a top-level key) and in its config schema (`agentRules: z.boolean().optional()`).
- Unchanged:
  - the next-intl plugin with its message precompile — that `experimental.messages` block is next-intl's option, which Next never sees;
  - `serverExternalPackages`;
  - `outputFileTracingIncludes`;
  - `rewrites`;
  - `images`.
- **No memory or cache options were added; none are needed** (§3).

## 3 · Release notes 16.1.7 → 16.4.6, and what I checked

**Sources:**
- the 16.2, 16.3 and 16.4 blog posts, plus the 16.2 / 16.3 Turbopack and AI posts on nextjs.org/blog;
- the GitHub release notes for all 30 stable tags from v16.1.7 to v16.4.6;
- the version-16 upgrade guide (nextjs.org/docs/app/guides/upgrading/version-16 — there's no separate 16.2/16.3/16.4 guide);
- Next's source at tag v16.4.6 (`config.ts`, `config-schema.ts`) for the config questions.

| Area | What changed (version, PR) | What I checked here |
|---|---|---|
| **Memory / disk cache in `next dev`** | Dev disk cache on by default since 16.1 (`experimental.turbopackFileSystemCacheForDev`). **Memory eviction** released in **16.3.0**: `experimental.turbopackMemoryEviction`, default `'auto'` (evicts after a disk snapshot once enough memory has built up, using the OS's memory-pressure signals). It needs the dev disk cache, which is on. 16.4 made server HMR lazy and the disk cache 20–25% smaller. `experimental.turbopackGc` (16.4) stays off by default. The dev server restarts itself above 80% of the V8 heap (`devMemoryThresholdRestart`, default on, 16.3). | Neither option is set here, so both defaults apply: **no config needed** for eviction. Measured in §5. |
| **`rootParams`** | `next/root-params` on by default (16.3.0, #93863). 16.4.6 prints "`experimental.rootParams` is no longer needed…" and the key is gone from the TypeScript type. | tsc / build failed on it → removed (your decision A). The country 404 is identical (§4.3). cwv-2's config check re-pinned (§6). |
| **`globalNotFound`** | Still experimental, still `experimental.globalNotFound: true`, no warning. | Kept. The site-wide 404 is identical (§4.3). |
| **`next build` type-check** | Since 16.3 the build runs the project's own `tsc` (`experimental.useTypeScriptCli`, on). | This is what turned `rootParams` into a build failure. Clean now. |
| **proxy.ts** | No breaking change. Proxy matchers match webpack's behaviour; `proxy.ts` no longer loads the page runtime (16.4.3); proxy files are traced for output tracing; security fixes for proxy bypasses (16.2.5 / 16.2.6 / 16.2.11). | §4.2: unknown country → 404, upper-case code → 404, `/de/contact` → 404, a non-HatchGrab host → 404, `/` and `/landing` → 302 `/uk` — all identical. |
| **ISR / `revalidateTag` / `unstable_cache`** | 16.2: `revalidateTag` with a profile no longer clears the client cache. 16.3.1: only entries older than a tag's revalidation are discarded, and `unstable_cache` encodes its key. 16.4.0: `revalidateTag` reaches custom cache handlers. Security fixes in 16.3.8 / 16.4.5 (cache leaks across root params, draft mode, ISR poisoning). Nested `"use cache"` rules apply only to `"use cache"`, which this app doesn't use. | The comparison pages' `unstable_cache` (tags `comparison:<code>`, 30-day `revalidate`) and `revalidateTag(tag, { expire: 0 })` calls are unchanged. §4.2: MISS then HIT, `s-maxage=2592000, stale-while-revalidate=28944000`, identical. The `compare-cache-1` harness passes in the sweep. |
| **Draft mode** | No API change for `draftMode()`. Fixes for streaming with Cache Components, which isn't used here. Draft Mode allowed on unlisted routes in adapter deployments (16.4). A security fix for draft content leaking through `"use cache"` (16.3.8), which isn't used here. | Used for the admin's preview of the cached comparison pages (`app/api/compare/preview` turns it on for a verified admin; the comparison page reads `draftMode()`). Checked on the 16.4.6 build: a non-admin gets 404 with `private, no-store` and no cookie; a forged draft-mode cookie still gets the cached page (HIT). The admin preview itself needs an admin session — **please try it once after the deploy** (§8). |
| **next-intl plugin** | Nothing in Next's notes. Its peer range accepts Next ^16. | The build compiles the messages as before (the precompile runs). Language harnesses in the sweep: the recorded baselines only. |
| **`next/image` / `images`** | New `images.maximumDiskCacheSize` (16.1.7, default 50% of free disk) and `images.maximumResponseBody` (16.2, 50 MB). Several image-optimizer security fixes. | Our `remotePatterns` is unchanged. Supabase storage images are far below 50 MB. |
| **Rewrites** | Vendored `http-proxy` replaced (16.3); a request-smuggling fix (16.1.7); exotic param encoding (16.3). | The comparison JSON twin (`afterFiles` rewrite) answers 200 with the same cache headers as before (§4.2). |
| **Output tracing / `serverExternalPackages`** | Turbopack traces from its module graph (16.3, said to give identical output); a symlink fix for `outputFileTracingIncludes` (16.4). Nothing for `serverExternalPackages`. | Config unchanged. Not testable locally beyond the build passing; worth a glance at the weekly-post and legal-page functions after the next deploy (§8). |
| **`next build` defaults** | Disk cache for builds on (16.3, `.next/cache/turbopack`). Turbopack shared runtime and shorter CSS-module class names (16.4). Strict route matching on (16.4.0). Parallel-route `children` change (16.4, not used here). | Build passes with the same routes (§4.1). The changed CSS splitting is what exposed event-types-render (§6). |
| **`next dev` defaults** | Writes `AGENTS.md` for detected AI agents (16.3; now off via `agentRules: false`). Browser errors forwarded to the terminal. HMR path `/_next/hmr`. Cross-origin dev requests need `allowedDevOrigins` (16.2) — this matters if you open the dev server from your phone by IP. | `AGENTS.md`: none created after the change. |
| **ESLint** | New `no-location-assign-relative-destination` rule (16.3). ESLint 9+ required (we have 9). | 10 warnings (§1); lint isn't part of the build. |
| **Node / React / TypeScript** | Node ≥ 20.9 unchanged; React peer range unchanged (16.4 warns only for React 18); TypeScript ≥ 5.1. | We have Node 22, React 19.2.3 and TypeScript 5 — fine. |
| **Self-hosted compression** | Route-handler responses are compressed when self-hosted (16.4.6, #101280). | The one header difference in §4.2 (`Vary: Accept-Encoding` on the JSON twin). Vercel compresses at its edge, so no change there. |

## 4 · Behaviour against 16.1.6 (production builds, `next start`, `hatchgrab.localhost:3300`)

Method:
1. Before changing `next.config.ts`, I built and served 16.1.6 and recorded the reference.
2. I then built 16.4.6 with the final config and ran the same checks.
3. To get the 16.1.6 builds I reinstalled 16.1.6 temporarily, twice, and restored 16.4.6 each time; the lockfile came back byte-identical.

### 4.1 Build

- Both builds pass.
- The route table lists the same 197 routes and paths in the same order, with the same 180 dynamic (ƒ) routes.
- 16.4 only prints the "prebuilt" ● marker on each prebuilt path (`/uk`, `/uk/features`, …) instead of on the route line.
- Files: `docs/next-upgrade-1/routes-16.1.6.txt`, `routes-16.4.6.txt`.

### 4.2 Caching, revalidate tags and the proxy

The 18 values, each identical before and after unless marked:

- `/uk/comparison/food-truck-ordering-system` and `/fr/comparatif/logiciel-de-commande-food-truck`: first request MISS, second HIT; `cache-control: s-maxage=2592000, stale-while-revalidate=28944000`; prerendered.
- `/uk` and `/uk/features`: HIT, `s-maxage=31536000`.
- The JSON twin `/uk/comparison/….json`: 200, MISS, `public, max-age=0, s-maxage=3600, stale-while-revalidate=86400`. **Only difference:** 16.4.6 adds `Accept-Encoding` to `Vary`.
- Proxy, unknown country (`/zz`, `/zz/features`): 404. Upper case (`/UK`): 404. `/de/contact`: 404. `/uk` on plain `localhost` (not a HatchGrab host): 404. A missing page (`/uk/nothing-here`): 404. `/` and `/landing`: 302 → `/uk`.

Files: `docs/next-upgrade-1/cache-proxy-16.1.6.json`, `cache-proxy-16.4.6.json`.

### 4.3 The 404 pages — the country 404 still reads its country

| Address | 404 shown (both versions) |
|---|---|
| `/de/does-not-exist`, `/ae/does-not-exist`, `/uk/does-not-exist`, `/zz/does-not-exist`, `/no-such-page` | the site-wide 404, English ("Page not found") — no route matches |
| `/de/features/nothing`, `/de/vergleich/nothing` | the country 404 in German ("Seite nicht gefunden … Zur Startseite") |
| `/ae/features/nothing` | the country 404 in Arabic ("الصفحة غير موجودة …") |
| `/fr/features/nothing` | the country 404 in French ("Page introuvable …") |
| `/uk/features/nothing` | the country 404 in English |

- **Results:** status, `<html lang/dir>`, title and visible text are identical for all 10 addresses. Screenshots at 1280 and 390 px are identical, 20/20 with 0 pixels different.
- **What this shows:** the country 404 still reads its country through `next/root-params` without the `rootParams` flag.
- Files: `docs/next-upgrade-1/notfound-16.1.6/` and `notfound-16.4.6/` (JSON and PNGs).

## 5 · Memory (one `next dev`, cold `.next/dev`, Chromium)

**Method:**
- Pages, in this order:
  - `/uk`, `/de`, `/ae`, `/uk/features`, `/uk/comparison/food-truck-ordering-system` and `/admin`. `/admin` opened in its signed-out state, as there is no admin session here.
  - Then 40 more landings in 40 languages: `/fr`, `/es`, … `/et`.
- All 46 answered 200 in every run.
- Memory is the RSS of the whole dev-server process tree (`next dev` and every child), read from `ps` every second.
- Script: `docs/next-upgrade-1/memrun.cjs`.

| Run | Idle | After the first 6 | After all 46 (+10 s) | +1 min | +2 min | +3 min | Peak |
|---|---|---|---|---|---|---|---|
| 16.1.6, run 1 | 640 MB | 1,115 MB | 1,828 MB | — | — | — | 3,150 MB |
| 16.1.6, run 2 | 642 MB | 2,030 MB | 1,662 MB | 1,785 MB | 669 MB | 614 MB | 3,515 MB |
| 16.4.6, run 1 | 452 MB | 2,609 MB | 2,233 MB | — | — | — | 3,228 MB |
| 16.4.6, run 2 | 459 MB | 2,600 MB | 1,829 MB | 597 MB | 600 MB | 452 MB | 3,331 MB |
| 16.4.6, run 3 (final config) | 459 MB | 3,133 MB | 2,849 MB | 2,766 MB | 1,457 MB | 1,278 MB | 4,100 MB |

What this shows:
- **Idle:** 16.4.6 starts about 180 MB lower.
- **While compiling:** both versions climb to 2–3 GB, with peaks of 3.2–4.1 GB. The spread between runs of the same version is as large as any difference between versions, so this test doesn't show a gain. Run 3's config changes (`rootParams`, `agentRules`) don't affect compilation memory.
- **Afterwards:** both release memory once idle; 16.4.6 did so faster in run 2 but not in run 3.
- **Why this test can't settle it:**
  - Eviction is pressure-based: `'auto'` uses the OS's memory-pressure signals, and this Mac has 16 GB.
  - The 15 GB growth you described builds up over long editing sessions, with many recompiles across many routes. 46 page loads of 6 route types in 5 minutes don't recreate that.
- **The real test is a normal working day on 16.4.6.** If it still grows, `experimental.turbopackMemoryEviction: 'full'` (evict after every disk save) is the documented next step. That would be a config change for you to decide; I didn't add it.

Files: `docs/next-upgrade-1/memory-*.json`.

## 6 · Harnesses

- **Full sweep (252), final: 233 passed, 19 failed** — exactly the recorded baseline at the recorded counts: billing-1 130/1, costs-accounts-1 77/1, loyalty-1 80/1, cwv-2 42/2, legal-languages-1 407/1, language-phase-2 1770/404, contact-1, country-settings-parity, faq-1, france-1, language-phase-1b / -1c / -1d / -1d2 / -1e, screenshot-truck-details, site-chrome-1, tidy-1 and till-pack-2. event-types-render, the flaky 20th, passes.
- **The sweep before it** (after the fixes below) had two extra failures: add-order-refresh-inputs and add-order-refresh. Both are timing harnesses that measure real 5-second throttle windows. They ran slow under load (310 s and 110 s; usually about 60 s), passed alone straight after (rc 0), and passed in the final sweep. They passed in the first 16.4.6 sweep too, so this was timing, not the upgrade.
- **The first full sweep on 16.4.6** (before the two fixes below): 231 passed, 21 failed — the 19 baseline plus:
  - **event-types-render (6 measurements; a dropdown's text size and line height against a row label, at 1440 and 820 px).**
    - **Cause:** the harness built its stylesheet by joining every `.css` file in `.next/static` in file-name order. That also mixed in the public pages' sheets, which no app page loads, in an order that changes with every build. This is why it already flipped between builds on 16.1.6 (manual, Open item 69), and 16.4's different CSS splitting tipped it.
    - **Proof:**
      - with exactly the stylesheets a real Manage page loads — read from the build's own manifest for `app/(app)/manage/[token]/page`: the app layout's four sheets, then the page's own — every measurement passes;
      - the same four app sheets in the harness's old file-name order also pass, so it is the public sheets that tip it.
    - **Fix (re-pinned in the harness, no app change):** it now reads that page's stylesheets from the build, falling back to the old way for a build without the manifest. 0 failures.
  - **france-notes-1 (1).**
    - **Cause:** my footer-1 re-pin set aside only footer-1's first commit, so footer-1c's later edit to `LandingFooter.tsx` tripped "no screen code changed since START". That's my slip from footer-1c (the footer set I ran then didn't include this harness), not the upgrade.
    - **Fix:** every commit whose subject starts `footer-1` is now set aside; everything else is still checked. 44/0.
  - **cwv-2:** one check re-pinned. It required `rootParams: true` in the config; it now requires root params to be on, either set or by default from Next 16.3, with the key absent. cwv-2 stays at its recorded 42/2.
- **Other checks:**
  - `tsc --noEmit`: 0;
  - ESLint on the three harness files: no new errors (the same counts as at HEAD).

## 7 · The fixture files

`scripts/fixtures/language-phase-1d-us-changed.txt`, `-1d2-`, `-1e-` and `language-phase-2-us-changed.txt`:

- **Where they come from:** they're outputs that `language-phase-1d`, `-1d2`, `-1e` and `-2` rewrite on every run (`_lp1d-checks.cjs`, `_lp1e-checks.cjs`, …). They were already modified when the footer-1 session started, and every sweep since, mine included, rewrote them.
- **Why they're restored, not committed:** their diff only records those harnesses' known baseline failures (for example the sitemap lines marked "US behaviour (unclassified)"), not an expected change.
- **When:** I restored all four to the committed version after the final sweep.

## 8 · After the deploy (for Dominic)

- **Vercel builds** use the same `npm run build`, which now type-checks with the project's own `tsc` (passes).
- **On the live site, worth a quick look:**
  - the admin preview of a comparison page (`/api/compare/preview?to=…`, signed in as admin): you should see the admin banner, and `&off=1` should give the public cached view;
  - a comparison page (cached, 30-day `s-maxage`);
  - an unknown country address (404);
  - a country 404 such as `/de/features/nothing`;
  - the weekly post (font tracing);
  - a translated legal page (legal-document tracing) — output tracing moved to Turbopack's module graph in 16.3.
- **If you open the dev server from your phone by IP:** 16.2+ blocks cross-origin dev requests unless the origin is in `allowedDevOrigins`. That's a config change if you need it.

## 9 · Commit (batch-2, not pushed)

| Commit | What |
|---|---|
| `de650ec7` | `package.json`, `package-lock.json` (Next 16.4.6), `next.config.ts` (`rootParams` removed, `agentRules: false`), `scripts/cwv-2.cjs`, `scripts/event-types-render.cjs`, `scripts/france-notes-1.cjs` |

Not committed: this report and `docs/next-upgrade-1/` (evidence and the three by-hand scripts).

## 10 · Undo (only if Dominic asks)

- `git revert de650ec7`, then `npm install` to put 16.1.6 back in `node_modules`.
- After the revert, delete `.next` before the next `next dev`: 16.4's disk cache format isn't 16.1's.
