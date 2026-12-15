# footer-mobile-1: the phone footer, to Dominic's phone design

7 December 2026 · branch `batch-2` · nothing pushed or deployed, no database writes, no `.env` file opened.

## 0 · Summary

- **The phone footer (up to 720 px) now follows your design**, top to bottom:
  1. the HatchGrab logo at the top left (the top right in Arabic), the same logo and size as before;
  2. the App Store and Google Play badges on one row, App Store first;
  3. three columns side by side: Product (Features, Pricing, FAQ, and Compare where that page is live), Company (About, Contact), Legal (Privacy, Terms), each with a bold heading;
  4. a thin divider;
  5. the copyright and the Village Foodie line, centred, as one line: "© 2026 HatchGrab · From the people behind Village Foodie";
  6. the country pill (globe + "GB"), centred below it.
- **It's a stylesheet change only.** I rewrote the phone footer block in `landing.css`. In `LandingFooter.tsx` only the code comments changed, so the page markup is byte-identical (checked). There are no new words and no `messages/*` edits, and the colours are the footer's existing ones.
- **The large-screen footer is unchanged.** At 1512 px the `/uk` footer is pixel-identical to before in Chromium and WebKit. The whole page is identical at 721, 820 and 1512 px on 9 pages.
- **Spot checks:** `/uk`, `/de`, `/ae`, `/jp` at 320 / 375 / 390 px in Chromium and WebKit. That's 24 screenshots, and every one passes all 13 layout checks:
  - no sideways scroll, and nothing past the screen edge;
  - badges on one row, App Store at the start;
  - logo at the start, and Arabic mirrored correctly;
  - the three columns side by side, in mirrored order in Arabic;
  - no link wider than its column;
  - the headings visible;
  - the order of the sections;
  - the bottom line and the pill centred;
  - the pill showing the globe.
- **Commits:**
  - `c90edf5a`: the stylesheet, plus comments in the footer component;
  - `4a4f8276`: the two footer harness files.
- **Checks:**
  - `footer-1`: 65 passed, 0 failed (13 new checks for this change);
  - the footer harness set (31): back to its baseline, 25 passed and 6 failed, with the same failing checks as before (§5);
  - ESLint on the component: clean.

## 1 · Flags

- **Your screenshot did not reach me.** Only the text arrived. I built the footer from your written description, which was complete. Please compare the screenshots in `docs/footer-mobile-1/` against your design. Nothing else in the prompt arrived garbled.
- **"Outlined pill buttons, each with its icon and label": I kept the official App Store and Google Play badges, laid out on one row.** These are the stores' own artwork: black, with a thin grey outline, rounded corners, and the logo and label.
  - Why: you said "layout only", and both stores forbid changing or redrawing their badges.
  - So they are slightly squarer than a full pill.
  - If your design really wants home-made outlined pills, that is a visual change rather than layout, and it needs your decision first. Apple's rules don't allow the Apple logo outside its official badge.
- **A decision for you: four languages can't fit both badges side by side at 320 px.** The badges must stay at least 40 px tall (Apple's minimum on screen). At that size, the Turkish, Hungarian, Finnish and Estonian pairs are wider than a 320 px phone's content area (280 px).
  - In those four languages, the Google Play badge drops under the App Store badge until the screen is about 330–340 px wide:

    | Language | Pair fits on one row from |
    |---|---|
    | Turkish | 339 px |
    | Hungarian | 338 px |
    | Finnish | 330 px |
    | Estonian | 329 px |

  - Nothing ever scrolls sideways. Screenshot: `extra-tr-320-chromium.png`.
  - Every other language fits at 320 px, including the four you asked me to check.
  - The alternative is to shrink the badges below 40 px in those four languages on very narrow phones, which breaks Apple's minimum. I haven't done that. Say if you want it.
- **The dot in the bottom line is drawn by the stylesheet, not a new word.** On a phone, the two existing texts now share one line, with a "·" between them, as in your design.
  - It is in the divider's existing grey, and screen readers skip it.
  - On a narrow screen the line wraps after the dot.
- **The country pill on phones now shows the globe + code, like the desktop.** Before, it showed the flag + code + a chevron. The pill is 32 px tall, but you can tap anywhere within 44 px of height.
- **Long words wrap inside their columns at 320 px, as asked.** Examples:
  - German: "Unterneh-men", "Daten-schutz";
  - Japanese: "プライバ|シー". I added Japanese line-breaking rules (`line-break: strict`) so a line never starts with "ー". It had broken as "プライバシ|ー".
  - Turkish (an extra check): "Karşılaştırm|a". The browser has no Turkish hyphenation, so the word breaks at its last letter. It's ugly but never overflows, and it only happens at the narrowest widths.
- **I edited two harness files as well as the footer's own files.** `scripts/_lp-footer-1.cjs` and `scripts/footer-1.cjs` are used only for the footer.
  - Without the edit, four harnesses (`footer-1`, `compare-ux-1`, `cwv-1`, `site-chrome-1`) crashed. They rebuild older versions of the stylesheet by undoing each footer commit, and the new phone block replaced the text they look for.
  - I touched no shared harness file: not `harnesses.json`, and no other harness.
- **My first commit swept in the other session's staged files.** I've repaired it.
  - I named only my two files in `git add`, but `git commit` also takes whatever is already staged. The demo-kitchen-3 session had four files staged:
    - `app/(app)/dashboard/[token]/kds/page.tsx`;
    - the deletion of `app/(app)/try/[slug]/kitchen/page.tsx`;
    - the deletion of `components/demo/DemoKitchen.tsx`;
    - the rename `lib/demo-walk-kitchen.ts` → `lib/demo-walk.ts`.
  - So commit `ddb32e54` held their changes too.
  - Within a minute, I undid my own commit with `git reset --soft HEAD~1`. That moves only the branch pointer: no file and no staging changed. Their four changes went back to staged exactly as they were (checked).
  - Then I recommitted with my two paths named on the commit itself (`c90edf5a`). Their four files are still staged and uncommitted, as they left them.
  - The orphaned `ddb32e54` is only in the reflog. Nothing was pushed.
- **A Next.js dev-overlay badge ("1 Issue") showed once**, on a quick extra Turkish screenshot. The dev log shows `.next/dev` was deleted underneath the server (by another process) around then. A fresh load of `/tr` and `/uk` showed no console or page errors. It's dev-only, and my screenshot script hides that badge.

## 2 · What changed

### `app/(public)/(site)/landing/landing.css` (`c90edf5a`)

The old phone footer block (the centred stack and the four-to-a-row link grid) is replaced by one new block inside `@media(max-width:720px)`:

- **A grid on `.foot-wrap`, as on the desktop:**
  - The wrappers `.foot-grid`, `.foot-right` and `.foot-links` are `display: contents`.
  - So the logo, the badges, the three columns, the bottom line and the country menu are placed by grid areas: `brand` / `apps` / `c1 c2 c3` / `base` / `cc`.
  - The country menu stays where it is in the page markup and is only placed lower. That's why React's generated ids don't change.
- **Columns:** three equal `minmax(0, 1fr)` tracks, 1 rem apart.
  - Headings: the desktop's style (bold, white).
  - Links: in the footer's link grey, each about 29 px tall and 32 px apart.
  - Every label may wrap (`overflow-wrap: break-word`, hyphens, `line-break: strict`).
  - The old `order` shuffle is gone, so links appear in page order, which is also the order the Tab key follows.
- **Badges:** their row keeps `flex-wrap`, so a pair that can't fit wraps instead of overflowing.
  - They are 0.75 rem (12 px) apart on phones. Before it was 1.25 rem; Apple asks for at least 10 px.
  - With 1.25 rem the Croatian pair wouldn't fit at 320 px; with 0.75 rem it does.
- **Spacing:**

  | Where | Space |
  |---|---|
  | Top of footer | 2.5 rem |
  | Logo → badges | 1.5 rem |
  | Badges → columns | 2.25 rem |
  | Columns → divider | 2.25 rem |
  | Divider → text | 1.5 rem |
  | Text → pill | 1.25 rem |
  | Bottom of footer | 2 rem |

- **Colours:** the phone block uses only `#fff` (headings), `#7C8698` (the bottom line's existing grey, for the dot) and the flags' existing outline `rgba(255,255,255,.18)` (the pill). It sets no background, and the footer bar is unchanged.
- **Arabic, Hebrew, Urdu:** grid areas and flex follow the page direction, so the footer mirrors with no extra rule:
  - logo and App Store on the right;
  - Product on the right, Legal on the left;
  - the globe at the pill's right.

### `components/landing/LandingFooter.tsx` (`c90edf5a`)

- Comments only:
  - the header note that said the phone footer was "unchanged, pixel for pixel";
  - two inline notes about where the badges and the pill sit on a phone.
- `footer-1` checks that the footer renders byte-identically to the previous commit's in all 108 prop combinations.

### Harnesses (`4a4f8276`)

- **`scripts/_lp-footer-1.cjs`:** `cssBeforeM1` puts this change's stylesheet hunks back first, before footer-1c, 1b and 1.
  - So every harness that asks for the stylesheet "before footer-1" still gets it byte for byte, with no re-pin of its own.
  - That covers `compare-ux-1`, `cwv-1` and `site-chrome-1`.
- **`scripts/footer-1.cjs`:**
  - Its four old phone checks now read the stylesheet as it was before this change.
  - A new section 5 (13 checks) covers:
    - the new phone block's grid, badges, columns, bottom line, pill and logo;
    - colours (only the three above);
    - the stylesheet, which differs from the previous commit's only by this change's hunks;
    - the desktop, tablet and wide blocks, byte-identical to before;
    - the files: only these two changed;
    - the markup: byte-identical.

## 3 · Screenshots (`docs/footer-mobile-1/`, for your approval)

- **After:** `uk-`, `de-`, `ae-`, `jp-` × `320` / `375` / `390` × `chromium` / `webkit` (24 files), plus `uk-1512-chromium.png` and `uk-1512-webkit.png`.
- **Before**, for comparison: the same 26 shots in `before/`.
- **Extra:** `extra-tr-320-chromium.png`, Turkish at 320 px with the badges wrapped (§1).
- **Measurements:** `footer-checks-chromium.json` and `footer-checks-webkit.json` hold every box, colour and check per shot.
- **Script:** `shots.cjs`, which needs a dev server.

Figures at 320 px (Chromium; WebKit gives the same figures):

| Page | Footer height (was) | Badges | Columns | Bottom line |
|---|---|---|---|---|
| `/uk` | 493 px (376) | 119.7 + 134.9 px, one row | 3 × 82.7 px | 2 lines, wraps after the dot |
| `/de` | 512 px (376) | 119.7 + 134.9 px, one row | 3 × 82.7 px | 2 lines |
| `/ae` | 463 px (332) | 119.7 + 134.9 px, one row, App Store on the right | 3 × 82.7 px, mirrored | 1 line |
| `/jp` | 512 px (376) | 108.8 + 135.0 px, one row | 3 × 82.7 px | 2 lines |

## 4 · "No other public-page layout changed"

- **Method:** before and after the change, full-page screenshots of 9 pages × 6 widths × 2 engines (108 captures).
  - Pages: `/uk`, `/de`, `/ae`, `/jp`, `/uk/features`, `/uk/faq`, `/about`, `/contact`, `/privacy`.
  - Widths: 320, 390, 720, 721, 820, 1512 px.
  - Engines: Chromium and WebKit.
  - Compared: at phone widths, every pixel above the footer; from 721 px, the whole page, footer included.
  - Results are in `docs/footer-mobile-1/page-compare.json`.
- **Chromium:** 54 of 54 identical.
- **WebKit, 721 / 820 / 1512 px:** 27 of 27 identical, including the footer.
- **WebKit at phone widths:** 19 of 27 identical. The other 8 differ by 1 to 5 isolated pixels each, every one by 1 shade in one colour channel. This is how WebKit renders a full-page screenshot when the page's height changes, not a layout change:
  - Two after-change runs give identical images (12 of 12).
  - Making only the footer 200 px taller, with nothing else changed, gives the same kind of single-pixel ±1 specks above the footer in 8 of 12 captures.
  - The footer start position is identical in every capture, so nothing above the footer moved.
- **The landing page:** nothing changed except this footer.
  - The only code change is the phone footer block, plus the footer component's comments.
  - `footer-1` checks that every byte of `landing.css` outside that block is unchanged.

## 5 · Harnesses (the footer set only, no full sweep)

- **The set:** the same 31 footer-related harnesses as footer-1 / 1c (every swept harness that reads the footer, its stylesheet or `_lp-footer-1`, plus `language-phase-1e` and `messages-split`).
- **Before this change:** 25 passed, 6 failed:
  - `cwv-2`, `faq-1` and `france-notes-1`: unrelated files that changed on this branch;
  - `legal-languages-1`: the fixed-English translators list;
  - `site-chrome-1`: the page-route list;
  - `language-phase-1e`.
- **After this change, without re-pins:** 3 more failed (`compare-ux-1`, `cwv-1`, `footer-1`), and `site-chrome-1` crashed earlier than before. All four failed because `cssAsBefore` could no longer find footer-1's phone-block text.
- **After the re-pin:** 25 passed, 6 failed. These are the same 6 harnesses with the same failing checks as before (failing-check lines compared).
  - Three failing harnesses print a longer file list than before:
    - `cwv-2` adds `app/(app)/trucks/[slug]/order/page.tsx`, the other session's file.
    - `language-phase-1e` adds a check about the `demoLinkEmail` keys, the other session's messages.
    - **`france-notes-1` now also lists `components/landing/LandingFooter.tsx`.** It already sets aside every commit whose subject starts `footer-1`. Mine starts `footer-mobile-1`, so the comment edit is counted.
  - The fix is one more `--grep=^footer-mobile-1` on line 347 of `scripts/france-notes-1.cjs`. I didn't make it: it is a shared harness the other session is editing right now (it names demo-kitchen-2 on the same line). It's for whoever runs the next sweep.
- **Other checks:** ESLint on `LandingFooter.tsx` is clean. No `tsc` run was needed: the TypeScript change is comments only.

## 6 · For Dominic to check

- **Screenshots:** `docs/footer-mobile-1/*.png`. The `before/` folder shows the old phone footer.
- **Live, on a phone-width window** (dev server on port 3001):
  - http://hatchgrab.localhost:3001/uk
  - http://hatchgrab.localhost:3001/de
  - http://hatchgrab.localhost:3001/ae
  - http://hatchgrab.localhost:3001/jp
- **The dev server:** I stopped it at the end of this run.
- **Decisions open:**
  1. The four languages whose badge pair wraps below about 340 px (§1): keep the wrap, or shrink the badges below Apple's 40 px?
  2. Do the official badges match your "outlined pill" buttons closely enough?

## 7 · Commits (batch-2, not pushed)

| Commit | What |
|---|---|
| `c90edf5a` | `landing.css`: the phone footer block; `LandingFooter.tsx`: comments |
| `4a4f8276` | `scripts/_lp-footer-1.cjs`, `scripts/footer-1.cjs` |

- **Not committed (as usual):** this report and `docs/footer-mobile-1/`.
- **Other sessions' files:** not touched. Their four staged files are still staged (§1).

## 8 · Undo (only if Dominic asks)

`git revert 4a4f8276 c90edf5a`. Nothing else depends on these two commits.
