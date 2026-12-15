# landing-page-14: feature strip and Getting going (Dominic's notes, 11 Dec 2026)

11 December 2026 · branch `batch-2` · **uncommitted, not deployed** · background work only, on `/dev/landing-preview`. The live landing is unchanged: lp10's and lp13's live captures are pixel-identical. No message keys changed, no database, the dev server not restarted.

## 1. Summary

Your five notes, all done:

| Your note | What changed |
|---|---|
| "the orange line above the numbers should be the same width as the numbers … desktop they need to be a little longer" | Getting going's segment is **64 → 86px** on desktop and tablet. 86px is the digit's own box: Archivo 700 digits are 85.8px wide at 144px. Phones keep 40px, which already matched. |
| "on dekstop 'Works on any device', 'Automate your social media' etc they should all be 2 rows" | Every strip heading that would fit on one line now breaks into **two balanced lines**, in every language, with no per-language widths (§2). |
| "the works on any device has a phone signal use something more appropriate" | New icon: **a screen with a phone in front of it**, in the strip's 2px white line style. |
| "make the circles a[nd] titles a tad smaller" | Desktop circles **70 → 64px** (icons 30 → 28), titles **24 → 22px**. |
| "on mobile … can they all be on one row?" + "make the text for those a tad more prominent" | Phones show **one row of four**: circles 46px, icons 22px, titles **14px / medium (500)**, 13px below 360px. The strip is about **151px tall at 390 instead of about 282px**. Where a language has a word too long for a quarter, it falls back to the 2 × 2 by itself (§3). |

Checks:
- New `scripts/landing-page-14-screens.cjs`: **422 / 422 in Chromium and 422 / 422 in WebKit**.
- Every older landing script re-run and passing:

  | Script | Result |
  |---|---|
  | lp13 | 411 |
  | lp12 | 215 |
  | lp11 | 182 |
  | lp10 | 233 |
  | lp9 | 138 |
  | lp8 | 74 |
  | lp7 | 77 |
  | lp6 | 67 |
  | lp5 | 115 |
  | lp4 | 48 |
  | lp3 | 33 |
  | lp2 | 77 |

  This run, lp2's intermittent CLS check passed too.

Screenshots: `docs/landing-page-14-shots/` (16 PNGs).

## 2. Two-line headings on desktop

- **The rule** (`feature-strip.module.css`):
  - the h3 sizes to its one-line width W, capped by the column; its −1px margins let it reach the column + 2px;
  - the text inside it (a new `<span>`) is 2px narrower than that;
  - so a heading with W ≤ the column can't stay on one line, and `text-wrap: balance` splits it evenly: "Works on / any device", "Automate your / social media", "WhatsApp / auto-replies", "No signal? / Keep serving".
- **Headings already wider than their column** get the full column and wrap exactly as before. Against the old rule, in 37 countries × 5 widths, in both engines: 156 headings went from one line to two, the other 584 were unchanged, and none gained a third line.
- **Two approaches were tried and dropped:**
  - A fixed width at 60% of W put Spanish, Italian, Polish and Portuguese headings on three lines.
  - A plain column cap tipped pt-BR at 320 and Armenian at 1440 from two lines to three.
- **Single long words:** the text keeps a floor of its longest word, so a single long word is never split.
- **Lines under the headings** are unchanged (16px #5D6472, same breaks).

## 3. One row of four on phones

- **Markup** (`FeatureStrip.tsx`):
  - the four items now sit in **two pairs**: `div[role=list]` > `div.pair` × 2 > `div[role=listitem][data-strip-icon]`;
  - screen readers still hear one list of four;
  - on desktop the pairs are `display: contents`, so the four-column grid is unchanged.
- **How the row decides** (CSS only, no per-language list):
  - the two pairs sit side by side when every item's minimum fits; each item's minimum is its longest heading word, but never less than 90% of a quarter;
  - otherwise the second pair wraps and you get the 2 × 2, never 3 + 1;
  - the 90% floor keeps the four columns nearly equal. Without it, German at 320 squeezed "Läuft auf jedem Gerät" into a 47px column on four lines.
- **Sizes:**

  | Element | Size |
  |---|---|
  | Circle | 46px |
  | Icon | 22px |
  | Heading | 14px / 500, line-height 1.25 (13px below 360px) |
  | Side padding | 20 → 12px |
  | Gaps | 6px |
  | Bottom padding | 40px, so landing-page-11's 64px gap to the ordering section is kept |

  13px / 400 came first; after "a tad more prominent", 14px / 500 wraps the same way in English with the tighter padding.
- **English (uk, us, ng): one row at 430, 390, 375, 360 and 320.**

  | Width | Lines per heading |
  |---|---|
  | 430 | 2 / 2 / 2 / 2 |
  | 390 | 2 / 3 / 2 / 2 ("Automate / your / social media") |
  | 320 | 2 / 3 / 3 / 3 |

- **Other languages (33 checked):**
  - One row at every width: Arabic, Hebrew, Japanese, Korean, Chinese, Thai, Bengali, Sinhala, Indonesian, Spanish, Italian, Portuguese.
  - 2 × 2 on smaller phones only:
    - German, Ukrainian below 390;
    - Polish, Greek below 430;
    - Dutch below 375;
    - French, Finnish, Swedish, Czech, Hungarian, Romanian, Turkish, Amharic at 320.
  - Always 2 × 2: Georgian, Armenian, Kazakh.
- **No split word and no sideways scroll** anywhere, in either engine.

## 4. Checks and script updates

- **New `scripts/landing-page-14-screens.cjs`.** Run it on the running dev server with `OUT=<folder> node scripts/landing-page-14-screens.cjs`; add `E=webkit` for WebKit. It checks:
  - the segment equals the digit box (desktop) or is 40px (phones), at the inline start (right in Arabic);
  - the sizes and the new icon;
  - two lines in English from 760px up;
  - phones: one row in English, row-or-2 × 2 elsewhere, no split words;
  - against the old rule, only 1 → 2 changes (desktop);
  - no sideways scroll from the strip.

  Lines are counted by height ÷ line-height, because WebKit's text rectangles over-count.
- **Updated for the deliberate changes** (the standing rule):

  | Script | What changed |
  |---|---|
  | lp13 | sizes 22 / 64; every heading two lines; phones 14px / 500, row-or-2 × 2; the new markup |
  | lp12 | phones: row of four equal quarters or 2 × 2, icons centred in their columns, 14px / 500; the new markup |
  | lp11 | phones 14px / 500, desktop 22px |
  | lp9 | 22 / 14px, weight 500 on phones, line-height 1.25 |
  | lp2 | 22 / 14px; the new markup |
  | lp10 | the new markup (a note only) |

## 5. Points for you

1. **"Automate your social media" on phones** takes three lines from 390 down ("Automate / your / social media"): "Automate your" is about 95px at 14px and a quarter is 87px. It is two lines at 430. Shorter phone wording would fix it if you want.
2. **Some languages are long in the row:** at 390, German "Kein Empfang? Einfach weiter verkaufen" and Amharic take five lines at 14px; Spanish, Portuguese, French and Italian take four on one item. It still never splits a word or scrolls.
3. **The lp2 run inside the long batch** showed 49,580 differing pixels on live `/uk` at 390. The live page's images (the hero device shots and the Pizzeria Gusto logo) had failed to load in that run; everything else matched. lp2 re-run alone: 77 / 77, live identical.
4. **Seen, not fixed (pre-existing):** Kazakh at 320 scrolls 10px sideways because of the hero's phone drawing, not the strip.

## 6. Files (nothing committed)

- `components/public/landing/FeatureStrip.tsx`: the two-pair markup, the heading span, the new devices icon.
- `components/public/landing/feature-strip.module.css`: the two-line rule, the sizes, the phone row.
- `components/public/landing/getting-going.module.css`: `--gg-seg` 86px.
- `scripts/landing-page-14-screens.cjs` (new); `scripts/landing-page-2`, `-9`, `-10`, `-11`, `-12`, `-13-screens.cjs` (expectations).
- `docs/landing-page-14-shots/` (16 PNGs) and this report.
