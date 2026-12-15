# footer-1c — the footer logo links to the homepage

30 November 2026 · branch `batch-2` · nothing pushed or deployed, no database writes, no `.env` file opened.

## 0 · Summary

- **The link.** The footer's HatchGrab wordmark is now a link, built with the header logo's own rule:
  - **address:** `href = landingHref || '#'`. The page wrapper gives the header and the footer the same address, so they can't differ.
  - **accessible name:** the header's `landingNav.homeLabel` (e.g. "HatchGrab home", "HatchGrab Startseite"). It's an existing key, so there are no new message keys, and a screen reader hears the link once.
- **The footer looks identical at every width:**
  - phone: 10 pages × 360 / 390 / 430 / 720 px, Chromium and WebKit, 80/80 pixel- and box-identical to footer-1's baseline;
  - `/uk` and `/ae` at 1280 px and `/uk` at 820 px: byte-identical to footer-1b's screenshots;
  - hovering the logo changes 0 pixels;
  - keyboard focus shows the site's normal focus ring, the one the header logo already gets.
- **Commits:**
  - `9f7bb969`: the footer component and one stylesheet rule;
  - `356b1c5c`: moves a code comment off the new import line (no render change);
  - `ca728211`: the harnesses.
- **Checks:**
  - `footer-1` 52/0;
  - the footer set: 31 run, 28 passed, 3 failed — exactly the recorded baseline;
  - `tsc` 0.

## 1 · Flags

- **Nothing in the prompt arrived garbled.**
- **On the homepage itself, the logo's address is `#`, not `/uk` — and that is the header's rule.**
  - The prompt asks for "the same address the header wordmark uses … same helper / rule, so /uk on UK pages".
  - On every page other than a homepage, the header (and now the footer) links to the country's homepage: `/uk` on `/uk/features`, `/de` on `/de/features`, and `/landing` on `/about` and `/privacy`, which takes a UK visitor to `/uk`.
  - On a homepage itself (`/uk`, `/de`, `/ae`) and the unlisted preview, the header logo's address is `#`. Clicking it smooth-scrolls back to the top of the same homepage. The URL gains a `#` and you stay on `/uk`.
  - I matched the header exactly, as instructed, so the footer logo does the same. There's no contradiction in practice: on a UK page you end up on the UK homepage either way.
  - The header's own code explains why it isn't `/uk` there: the homepage is also served at the site root, and a link to its own path would reload the page instead of scrolling.
- **"No outline change … beyond the browser's normal keyboard focus ring":** the site's pages already replace the browser's default ring with their own (`.hg-landing :focus-visible`, 2 px orange). The footer link gets exactly that one, the same as the header logo. I added no focus style.
- **One harness caught a real slip in the code, fixed in `356b1c5c`.** `messages-split` requires a catalog import to be alone on its line, and I'd put a comment after `import '@/lib/i18n/catalog/landingNav'`. The comment now sits on the line above. It's a comment-only move; the rendered footer is byte-identical before and after (checked on the live `/uk` and `/ae`).
- **Next's dev overlay ("1 Issue")** showed on a few screenshot runs, over the footer's corner. Each time, the footer's boxes were identical; I retook only the affected shots.
  - It appeared in footer-1b too, before this link existed.
  - I couldn't reproduce it in 16 Chromium and 24 WebKit fresh loads: no console or page errors. It's dev-only.

## 2 · What changed

### `components/landing/LandingFooter.tsx` (`9f7bb969`)

- The wordmark is now inside `<a href={landingHref || '#'} className="foot-home" aria-label={tNav('homeLabel')}>`, with `tNav = translatorFor(locale, 'landingNav')` and its catalog imported.
- The image itself (its `alt`, size attributes and `block foot-logo` classes) is unchanged.
- The brand block still has one child, so React's generated ids are unchanged on every page (`asBefore` of the live footer equals the pre-footer-1 render, ids included).

### `app/(public)/(site)/landing/landing.css` (`9f7bb969`)

- One rule at every width: `.hg-landing .foot-home { display: block; width: fit-content; text-decoration: none; }`.
- The link is a block exactly as wide as the logo, so nothing moves:
  - on a phone, the brand block still shrinks to the logo and is centred;
  - from 721 px, it sits at the column's start (the right in Arabic).
- No colour, hover or focus style of its own.

## 3 · Checks on the dev server (`hatchgrab.localhost:3100`)

### Phone proof (footer-1b's run)

- 10 pages × 360 / 390 / 430 / 720 px against footer-1's "before" shots.
- Chromium 40/40 and WebKit 40/40 identical: 0 pixels differ, no box moved, nothing new visible.
- Files: `docs/footer-1/phone-proof-1c-chromium.json` and `phone-proof-1c-webkit.json`.

### Desktop and tablet

- `/uk` at 1280 px: 0 pixels differ from `uk-1280-1b.png` (saved as `uk-1280-1c.png`).
- `/ae` at 1280 px: 0 pixels differ from `ae-1280-1b.png`.
- `/uk` at 820 px: 0 pixels differ from `uk-820-1b.png`.

### Clicks, address, name, hover and focus (Chromium, 1280 px)

| Page | Header logo `href` | Footer logo `href` | Name | Click lands (header / footer) | Hover | Focus ring |
|---|---|---|---|---|---|---|
| `/uk` | `#` | `#` | HatchGrab home | `/uk#`, top of page / `/uk#`, smooth-scrolls to the top (y 3860 → 0) | 0 px | 2 px orange |
| `/de` | `#` | `#` | HatchGrab Startseite | `/de#` / `/de#`, to the top (y 3711 → 0) | 0 px | same |
| `/ae` | `#` | `#` | الصفحة الرئيسية لـ HatchGrab | `/ae#` / `/ae#` | 0 px | same |
| `/1ng7n4p5omux2gdk9kqvwz` (preview) | `#` | `#` | HatchGrab home | `/uk#` / `/uk#` (the preview answers at `/uk` locally) | 0 px | same |
| `/uk/features` | `/uk` | `/uk` | HatchGrab home | `/uk` / `/uk` | 0 px | same |
| `/de/features` | `/de` | `/de` | HatchGrab Startseite | `/de` / `/de` | 0 px | same |
| `/about` | `/landing` | `/landing` | HatchGrab home | `/uk` / `/uk` | 0 px | same |
| `/privacy` | `/landing` | `/landing` | HatchGrab home | `/uk` / `/uk` | 0 px | same |

The script is `docs/footer-1/click1c.cjs`.

## 4 · Harnesses

- **`scripts/_lp-footer-1.cjs`:**
  - `asBefore` now takes the link off first. It throws unless there's exactly one per footer, or none on an older render.
  - `cssAsBefore` puts back footer-1c's hunk (`9f7bb969`), then footer-1b's, then footer-1's.
  - New: `cssBefore1c`.
  - All three stages are proved byte-exact against git (`9f7bb969~1`, `9a7826f8~1`, `ceb01114~1`).
  - The live `/uk` and `/ae` footers map back to the pre-footer-1 render exactly.
  - **None of the 19 re-pinned harnesses was touched.**
- **`scripts/footer-1.cjs`: 52/0** (was 43). New section 4b:
  - the component uses the header's rule and name (checked against `LandingNav.tsx`'s own line);
  - the link's one CSS rule (no hover);
  - **on real server renders of `/uk`, `/de`, `/ae`, the unlisted preview and `/uk/features`, the footer link's `href` and name equal the header logo's;**
  - `cssBefore1c(today) === 9f7bb969~1`;
  - footer-1c changed only the footer and its stylesheet.
  - One older check was loosened to its meaning: the globe's default rule must come before the desktop block, rather than sit directly above it, since the link's rule now sits between them.
- **Footer set (31, from footer-1's report): 28 passed, 3 failed.** The three are the recorded baseline: site-chrome-1 (the `admin/inbox` route), legal-languages-1 (the enquiries file) and language-phase-1e (sitemap lastmods). messages-split, which failed once on the import line, passes (214/0).
- **Other checks:**
  - `tsc --noEmit`: 0;
  - ESLint on the footer and both harness files: clean.

## 5 · For Dominic to check

- http://hatchgrab.localhost:3100/uk — scroll to the footer and click the logo: back to the top of `/uk`.
- http://hatchgrab.localhost:3100/uk/features — the footer logo goes to `/uk`.
- http://hatchgrab.localhost:3100/de and http://hatchgrab.localhost:3100/de/features — the same for Germany.
- http://hatchgrab.localhost:3100/ae — right to left.

The dev server on port 3100 is still running from this session. Stop it with `lsof -ti :3100 | xargs kill`.

## 6 · Commits (batch-2, not pushed)

| Commit | What |
|---|---|
| `9f7bb969` | `LandingFooter.tsx`: the logo's link home; `landing.css`: `.foot-home` |
| `356b1c5c` | `LandingFooter.tsx`: the catalog import on a line of its own (`messages-split`); comment only |
| `ca728211` | `scripts/_lp-footer-1.cjs`, `scripts/footer-1.cjs` |

Not committed (as usual): this report and the new files in `docs/footer-1/` (`uk-1280-1c.png`, the 1c proof JSON and `click1c.cjs`). Other sessions' uncommitted files were not touched.

## 7 · Undo (only if Dominic asks)

`git revert ca728211 356b1c5c 9f7bb969` — no database or deploy step.
