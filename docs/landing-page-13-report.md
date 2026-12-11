# landing-page-13 — match the Figma: strip, wording, step numbers, navy, curves

Date: 10 December 2026 (finished 11 December). Branch `batch-2`. Background work only: the live landing and every live page are unchanged (`/uk`, `/de` and `/ae` are pixel-identical at 1440 and 390). Nothing is committed or deployed.

## 1. Summary

- **Feature strip.**
  - Restyled to figma-feature-strip.png, using our existing fonts:
    - headings regular weight (400) in near-black #14171F;
    - 70px circles;
    - short lines regular weight in grey #5D6472, at 16px.
  - The wording is now the designer's four items, the same in every country. The payments-country variant is gone from the strip.
- **Getting going.**
  - Each step number is a large thin orange outline with no fill.
  - Above each step: a 1px grey rule with a short orange segment at its start (at the right in Arabic).
  - A thin white arc sits at the bottom-left.
- **Navy.** I tried #16314F as asked. You then said "change back to the other blue", so `--hg-navy` is #0F2440 again everywhere.
- **Orange arcs.**
  - The task placed them behind the "What it does" cards.
  - You then moved them to "Everything else you need" (More) on desktop, so they end at the navy edge of Getting going instead of stopping mid-cream.
  - On phones they stay behind the "What it does" cards (§4).
- **"Make ordering simple for your customers."** It sits on two lines on desktop (1440 and 1024).
- **Translations.**
  - 3 new keys, written by hand in all 59 base languages, plus voseo versions for es-AR/PY/UY.
  - Back-translations are written.
  - They resolve in all 114 locales and show on refresh with no restart.
- **Checks.**
  - `scripts/landing-page-13-screens.cjs`: **411 / 411 passed**.
  - Older scripts lp3–lp12: all pass.
  - lp2: one known intermittent hero CLS of 0.00003 at chromium 390. It is the same pre-existing flake as in the landing-checks-refresh report and has nothing to do with this change.

Garbled spans: none. Contradictions: none that needed stopping. Three of my choices you may want to know about are in §7.

## 2. Feature strip (item 1 and your follow-up)

How I measured: the Figma screenshot is a 1440-wide frame at 2×. Where I could, I measured it directly. Where I couldn't, I matched text widths in Public Sans.

| What | Before | Now | Figma (measured / by eye) |
|---|---|---|---|
| Circle | 64px | **70px** | ≈ 69.5px |
| Icon | 28px | **30px** | ≈ 24–32px |
| Heading | 22px / 600, navy | **24px / 400, #14171F**, line-height 1.2 | "Works on any device" ≈ 240px wide ≈ 25px in Public Sans |
| Circle → heading | 16px margin | **22px** margin (≈ 29px to the cap top) | ≈ 29px |
| Short line | 17px, #6B7280 | **16px / 1.45, 400, #5D6472**, centred, no full stops | 1.5× smaller than the heading |
| Heading → line | 8px | **12px** (≈ 25px from heading baseline to line cap) | ≈ 25px |
| Line width | column | **max 236px**; the second item 264px (see below) | — |
| Column gap ≥ 1024px | clamp(40px, 4.6vw, 72px) | **clamp(32px, 3.05vw, 44px)**: circle centres ≈ 329px apart at 1440 | ≈ 330px |
| Phones | 17px / 500 navy | **17px / 400 #14171F**; 2 × 2 layout and headings only, as in landing-page-12 | — |

Contrast on the cream:
- headings 17.2:1;
- lines 5.95:1.

**Line breaks at 1440 (en), as in the Figma:**
- "Phone, tablet, laptop or card / machine": 2 lines;
- "Answers while you're on the / road": 2 lines;
- "Ordering pauses automatically": 1 line;
- "Ready to post, every week or day": 1 line;
- "Automate your social / media": 2 lines;
- "No signal? Keep serving": 1 line.

One shared width can't give exactly the Figma's breaks: "Ready to post…" (243.7px) is 0.8px shorter than "Answers while…" (244.5px), which must break. The second item's line is therefore allowed 264px, the way the Figma's second text box is wider. Otherwise "day" would sit alone on a second line.

At 1024 the columns are about 220px wide, so all four English lines take 2 lines there. Measured line counts:

| Locale | 1440 | 1024 |
|---|---|---|
| de | 2 / 2 / 2 / 2 | the same |
| fr | 2 / 2 / 2 / 2 | the same |
| ar | 2 / 1 / 1 / 1 | the same |

Side by side with figma-feature-strip.png, in `docs/landing-page-13-shots/`:
- `strip-1440-vs-figma.png`
- `strip-1024-vs-figma.png`
- `strip-de-1440-vs-figma.png`
- `strip-fr-1440-vs-figma.png`
- `strip-ar-1440-vs-figma.png`

## 3. Strip wording (item 2)

| # | Heading | Icon | Line |
|---|---|---|---|
| 1 | "Works on any device" (live key `landing.does.devicesTitle`) | phone handset with an arrow (Figma) | `landingNew.strip.devicesLine` (unchanged) |
| 2 | "Automate your social media" (**new** `strip.socialTitle`) | share | "Ready to post, every week or day" (**new** `strip.socialLine`) |
| 3 | "WhatsApp auto-replies" (live key `landing.does.whatsappTitle`, already translated everywhere) | WhatsApp-style chat bubble | "Answers while you're on the road" (**new** `strip.whatsappLine`) |
| 4 | "No signal? Keep serving" (live `landing.does.offlineTitle`, its full stop dropped as before) | wi-fi off | `strip.offlineLine` (unchanged) |

Code changes:
- `FeatureStrip.tsx` and `feature-strip-copy.ts` lose the `payments` parameter, the wallet / clock / zap icons and their variant.
- `landing-sections.ts` no longer imports or calls `offersOnlineCardPayments()`. The function itself is untouched.
- `/dev/hero-section` still calls `featureStripCopyFor(locale)` unchanged.

The now-unused strip keys stay in the message files, read by nothing (as landing-page-12 left its old ones):
- `paidTitle/Line`
- `setupTitle/Line`
- `setupFast*`
- `paidUpfront*`
- `orderAhead*`

The strip shows the same four items in every country:
- Arabic UAE (payments) and Arabic Egypt (former non-payments) are word for word identical at all four widths.
- uk and ng have the same four items and keys. Nigeria's devices line reads "…or POS terminal", which is en-NG's own regional wording from landing-i18n-2, not a payments variant.

## 4. Getting going, navy and arcs (items 3–5)

**Step numbers** (`getting-going.module.css`):
- 144px Archivo 700. Colour and fill are transparent, with a 1.5px orange (#F26B1D) `-webkit-text-stroke`. Archivo is our existing font: the Figma's heavier geometric digits are drawn in our display face.
- Visible digit ≈ 104px tall (Figma ≈ 117px).
- ≈ 34px under the rule (padding-top 24 → 14px).
- ≈ 29px above the step title (title margin 24 → 0).
- Rule: 1px rgba(255,255,255,.2) across the column, plus a 64 × 3px orange segment at its inline start (72px before; Figma ≈ 65px).
- Phones: the number stays beside the text, scaled down to 56px with a 1.25px outline, a 52px column and a 40px segment.
- Arabic:
  - Western digits, as before;
  - the segment sits at the right.

**Accessibility:**
- The step text doesn't say its number, so the outlined number is now readable by screen readers (the `aria-hidden` was removed).
- The `<ol>` gets `role="list"`, because WebKit drops list semantics when markers are hidden.

**Navy (item 4):**
- #16314F was applied to:
  - `landing-brand.css`;
  - the footer (bottom-line grey raised to #939EAF to keep 4.5:1);
  - `site-look.css`;
  - More's shadow.
- After your "change back to the other blue", all of it is reverted:
  - `--hg-navy` #0F2440;
  - footer #0F2440 / #8792A4 (4.96:1);
  - the site-look navy values;
  - More's shadow.
- Only comments in `landing-brand.css`, `footer.module.css` and `getting-going.module.css` record the try.
- The check scripts expect #0F2440 again.

**Arcs** (new `decor-arcs.tsx` + `decor-arcs.module.css`):
- Each arc layer:
  - is `aria-hidden` and `pointer-events: none`;
  - covers its section (`position: absolute; inset: 0; overflow: hidden`) and sits under the content (z-index 0; content z-index 1; section `position: relative; isolation: isolate`);
  - is out of the flow, so it causes no layout shift;
  - is anchored to the inline start/end and mirrored with `scaleX(-1)` in RTL.
- **Getting going:**
  - one white arc at 12% opacity, 1.5px, at the bottom-left;
  - desktop: a circle r 370px, at most 110px tall, so it stays inside the band's 120px bottom padding wherever step text can be;
  - phones: r 225px, at most 55px tall inside the 64px padding.
  - The Figma's arc is larger and crosses step 1's text. "Never over text" wins, so ours is lower and flatter.
- **Card arcs:**
  - a double arc bottom-left and one bottom-right;
  - orange at 14% opacity, 1.5px;
  - r 520/510 and 580/570, about 256–277px tall at the edges.
  - Where they go:
    - desktop and tablets (≥ 760px): **More**, as you asked (cream to cream with "What it does", so they had stopped abruptly);
    - phones: behind the **What it does** cards. There More is a white band with its link at the bottom.
  - They pass behind the opaque white cards and never over visible text.
- Check: every visible arc path was sampled at 121 points per path. No point lies inside any text box that isn't on an opaque card, in en/ng/de/fr/ar/eg at 1440/1024/390/320.
- Side by side:
  - `getting-going-1440-vs-figma.png`
  - `getting-going-ar-1440-vs-figma.png`
  - `arcs-more-1440-vs-figma.png`

**"Make ordering simple for your customers."** That heading now lives in "What it does" (the headings were swapped in an earlier round).
- From 760px up it is at most 14em wide (644px at 46px), with balanced wrapping. It reads "Make ordering simple / for your customers." at 1440 and 1024.
- de and fr also take 2 lines.
- Arabic (543px) fits on 1 line.
- Phones are unchanged.

## 5. Translations (item 6)

- **New keys:** `landingNew.strip.socialTitle`, `socialLine` and `whatsappLine`.
  - English, plus 59 base languages, written by hand.
  - Register matched to each language's existing strip lines (formal / informal).
  - "WhatsApp" kept as the brand.
  - No full stops on the lines.
- **Voseo overrides:** `socialTitle` "Automatizá tus redes sociales" for es-AR, es-PY and es-UY.
- **Back-translations:** in `docs/i18n/back/<locale>.json`.
- **Route:** the same as landing-i18n-1/2:
  - `apply.py` round-trips each file byte for byte before writing;
  - `scripts/split-messages.cjs` re-run (63 namespace files).
- **Static checks:**
  - all 114 locales resolve the three keys;
  - no non-English locale keeps the English;
  - no strip line ends in a full stop anywhere;
  - live keys outside `landingNew` are unchanged in every message file (landing-i18n-1 fingerprints).
- **On refresh:** de, fr and ar showed the new words with no restart (0 "skipped — waiting for restart").

## 6. Checks

**`scripts/landing-page-13-screens.cjs`** runs on the already-running dev server: `I18N1_BASELINE=… OUT=… node scripts/landing-page-13-screens.cjs`. Result: **411 / 411**.

- static (6);
- strip at 1440 / 1024 / 390 / 320 in uk, ng, de, fr, ae, eg:
  - wording, icons, weight and colour;
  - line size / colour / gap / centring / full stops;
  - Figma line breaks;
  - phone halves;
- Getting going in en / de / fr / ar at 1440 / 390 / 320:
  - band and footer navy;
  - outline numbers;
  - rule and segment (RTL: right);
  - footer contrast;
- arcs:
  - properties and clipping;
  - under the content;
  - no text overlap;
  - RTL mirroring;
  - which copy shows where;
- the What it does heading;
- no sideways scroll / no split word on every page;
- CLS 0 after the font load (uk / de / ae / ng × 1440 / 390). The known font-swap shift while loading is recorded, not failed.
- live `/uk`, `/de`, `/ae` at 1440 / 390: pixel-identical to the landing-i18n-1 captures;
- 8 side-by-side PNGs saved.

**Older scripts updated:**
- lp2: strip wording and lines (16px), strip heading size (24px). The "nothing outside the section" check now leaves out the arcs' drawings, which their layer clips.
- lp9: strip weight 400, sizes 24 / 17, line-heights 1.2 / 1.3, lines 16px #5D6472.
- lp11:
  - strip 400 at 24 / 17;
  - the padding helper skips the arcs' layer.
- lp12: the browser part now expects the four fixed items and weight 400. Its static part still checks its six keys.
- lp3 / 4 / 5 / 7 / 8 / 10 / 11: navy edits made and then reverted with the colour, so they are back to #0F2440.

**Re-run results:**

| Script | Result |
|---|---|
| lp3 | 33 / 33 |
| lp4 | 48 / 48 |
| lp5 | 115 / 115 |
| lp6 | 67 / 67 |
| lp7 | 77 / 77 |
| lp8 | 74 / 74 |
| lp9 | 138 / 138 |
| lp10 | 233 / 233 |
| lp11 | 182 / 182 |
| lp12 | 212 / 212 |
| lp2 | everything except "[chromium 390] … CLS 0.0000" (measured 0.0000285): the intermittent hero shift already open in docs/landing-checks-refresh-report.md |

**Type check:** `npx tsc --noEmit` finished with no errors in `components/public/landing/`, `landing-sections.ts` or `/dev/hero-section` (the files this task touches or that call them). The dev server compiled and rendered every changed section with no page errors in chromium and webkit.

## 7. Choices to confirm

1. **Strip heading size 24px.** This is outside the 22 / 18 item-title scale: the Figma's headings are about 25px, and 24 keeps the 1.5× ratio to the 16px lines. Phones keep 17px.
2. **Second strip line 264px.** It lets "Ready to post, every week or day" stay on one line as in the Figma (§2). The alternative is one shared width, which leaves "day" alone on a second line.
3. **Getting going's arc is smaller and lower than the Figma's,** so it never crosses step text.

Other notes:
- The old strip keys are still in the message files. They can be deleted in the next translation round if you like.

## 8. Files

- **`components/public/landing/`:**
  - `FeatureStrip.tsx`
  - `feature-strip-copy.ts`
  - `feature-strip.module.css`
  - `landing-sections.ts`
  - `GettingGoing.tsx`
  - `getting-going.module.css`
  - `WhatItDoes.tsx`
  - `what-it-does.module.css` (position / layer, heading 14em)
  - `MoreBuiltIn.tsx`
  - `more-built-in.module.css` (position / layer)
  - `decor-arcs.tsx` (new)
  - `decor-arcs.module.css` (new)
  - `landing-brand.css` and `footer.module.css` (comments only; values back to #0F2440 / #8792A4)
  - `site-look.css` (back to its previous values)
- **Message files:**
  - `messages/<locale>.json`: en-GB, the 59 bases and es-AR/PY/UY;
  - `messages/ns/*/landingNew.json`: regenerated;
  - `docs/i18n/back/*.json`.
- **Scripts:**
  - `scripts/landing-page-13-screens.cjs` (new);
  - `scripts/landing-page-2/9/11/12-screens.cjs` (strip / helpers);
  - lp3/4/5/7/8/10 (navy, net unchanged).
- **Screenshots:** `docs/landing-page-13-shots/` (8 side-by-side PNGs).

## 9. Follow-up: strip descriptions (your message during the task)

- **Style:**
  - regular weight 400, colour #5D6472, 16px, line-height 1.45, centred;
  - 1.5× smaller than the 24px headings;
  - 12px under the heading, the Figma's gap (≈ 25px from heading baseline to line cap);
  - no full stops;
  - desktop only: on phones the lines are hidden and only headings show.
- **Line breaks:** at 1440 "Phone, tablet, laptop or card machine" and "Answers while you're on the road" take 2 lines; "Ordering pauses automatically" stays on 1, as in the Figma. "Ready to post, every week or day" is also on 1 line, as in the Figma.
- **Headings:** confirmed #14171F (computed rgb(20, 23, 31)) at every width.
- **Checked:** at 1440 and 1024 in en, de, fr and ar, all passing. Line counts are in §2. At 1024 the narrower columns put every English line on 2 lines.
- **Side by side with the Figma:**
  - `docs/landing-page-13-shots/strip-1440-vs-figma.png`
  - `docs/landing-page-13-shots/strip-1024-vs-figma.png`
  - `docs/landing-page-13-shots/strip-de-1440-vs-figma.png`
  - `docs/landing-page-13-shots/strip-fr-1440-vs-figma.png`
  - `docs/landing-page-13-shots/strip-ar-1440-vs-figma.png`
