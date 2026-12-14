# landing-local-1b — "Forno Lupo" and the four price overrides

14 December 2026 · branch `batch-2` · follows docs/landing-local-1-report.md (§8). New landing only. The live landing is untouched: landing-hero-4's part 7 still matches /uk pixel for pixel. Nothing committed or deployed. No dev-server restart.

## 1. Your decisions, as applied

- **Q1 B:** the sample truck is now **"Forno Lupo"** everywhere it appeared:
  - the hero phone ("Order from Forno Lupo"), in components/public/landing/hero-copy.ts;
  - the What it does social post, in what-it-does-copy.ts.

  "Bella" no longer appears in any landing component or check script. That includes the comments in HeroOrderDemo.tsx, HeroIsland.tsx and hero.module.css.
- **Q2 B:** the price levels for **JP 0.6, BR 0.5, AE 0.75, IN 0.2** are set by hand.
  - They live in an `OVERRIDES` map in scripts/landing-local-1-levels.cjs, which then regenerated components/public/landing/sample-price-levels.ts. The generated file is still never edited by hand.
  - Each overridden row's comment keeps what the data gave (e.g. "the data gave 0.295").
  - The generated file's header says four levels are set by hand.
  - Rerunning the generator after a data refresh keeps the overrides.

## 2. The new prices

Only these four countries changed. The other 213 rows of the landing-local-1 table were compared line by line and are identical.

| Country | Level (data gave) | Hero: garlic bread · pepperoni · veggie · special · four cheese · margherita | 2 × margherita | Chalkboard: burger · fries · tacos · corn dog · wrap · onion rings · churros · milkshake |
|---|---|---|---|---|
| JP | 0.6 (0.295) | ¥550 · ¥1,200 · ¥1,100 · ¥1,300 · ¥1,200 · ¥1,100 | ¥2,200 | ¥1,500 · ¥1,000 · ¥1,300 · ¥750 · ¥1,100 · ¥650 · ¥750 · ¥650 |
| BR | 0.5 (0.294) | R$ 17 · R$ 35 · R$ 35 · R$ 40 · R$ 35 · R$ 30 | R$ 60 | R$ 45 · R$ 30 · R$ 35 · R$ 22 · R$ 35 · R$ 19 · R$ 22 · R$ 19 |
| AE | 0.75 (0.447) | 16 · 35 · 35 · 40 · 35 · 30 د.إ. | 60 د.إ. | 45 · 30 · 35 · 22 · 35 · 18 · 22 · 18 د.إ. |
| IN | 0.2 (0.0999) | ₹110 · ₹240 · ₹220 · ₹250 · ₹240 · ₹210 | ₹420 | ₹300 · ₹200 · ₹250 · ₹150 · ₹220 · ₹120 · ₹150 · ₹120 |

The Japanese margherita is now ¥1,100 and the burger ¥1,500, in line with your ¥1,200 example.

The wider prices still fit:

| Country | Smallest fit factor (landing-local-1 §5.4) | Short button or two-line name |
|---|---|---|
| JP | hero menu 74 %, board 76 % | none |
| BR | board 84 %, chalkboard phone rows 76 % | none |
| AE | none | none |
| IN | none | none |

## 3. Check scripts (V16.47: updated in the same round)

- **scripts/landing-local-1-screens.cjs:** a new check on every page. The truck must read "Forno Lupo" in both the hero and What it does, and "Bella" must appear nowhere in the hero, the chalkboard or What it does.
- **scripts/landing-i18n-2-check.cjs:**
  - its English snapshot now expects "Forno Lupo";
  - the hero fit's button selector in HeroIsland.tsx is listed as not words. It had shown up as hard-coded English.
- **scripts/landing-hero-3-screens.cjs and landing-i18n-1-check.cjs:** their "Bella Pizza" expectations were renamed too. Both scripts are superseded and stale in other ways (old names, £ figures); they were not run.

## 4. Results

| Check | Result |
|---|---|
| landing-local-1-screens.cjs, all 217 countries, Chromium 390 + 1512; the nine screenshot countries also in WebKit | **4,781 passed, 0 failed**; not served (switched off, redirected to /uk): mx, ke, gh, ph, bb, ci, vn |
| landing-hero-4-screens.cjs | 63 / 0 (no layout shift, reduced motion, RTL, pseudo-locale, live /uk pixel-identical) |
| landing-page-14-screens.cjs (run into a scratch folder) | 422 / 0 |
| landing-i18n-2-check.cjs --static | 10 / 14 |
| TypeScript | clean |

The four landing-i18n-2 failures are the same ones landing-local-1 reported (§6 there). None comes from this round.

**Screenshots:** the 72 in docs/landing-local-1/ were re-taken with the new name and prices. Same names as before (`<country>-<width>-<engine>-<hero|chalkboard>.png`), e.g. `jp-390-chromium-chalkboard.png` and `br-1512-chromium-chalkboard.png`. docs/landing-local-1/checks.json holds every result.

## 5. Open

- The seven switched-off countries (Mexico among them) can only be previewed once they are switched on.
- The reference manual has not been updated for landing-local-1 / -1b.
