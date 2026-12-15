# footer-1 — the desktop footer in columns

30 November 2026 · branch `batch-2` · nothing pushed or deployed, no database writes, no `.env` file opened.

## 0 · Summary

- From 721 px up, the public footer has the approved layout:
  - **left:** the wordmark, with the App Store and Google Play badges under it;
  - **three headed columns:**
    - Product: Features, Pricing, FAQ, Compare;
    - Company: About, Contact;
    - Legal: Privacy, Terms;
  - **a divider, then the bottom line:** "© 2026 HatchGrab" on the left, "From the people behind Village Foodie" in the centre, and the country picker on the right as a rounded pill (globe + country code). The pill opens the same country box as before.
- **Tablets (721–899 px):** the brand row (wordmark and badges) sits above the three columns.
- **Right-to-left pages** mirror the whole layout.
- **Colours are today's.**
- **The phone footer (≤ 720 px) is unchanged, pixel for pixel.** I compared 10 pages at 360, 390, 430 and 720 px, in Chromium and WebKit, against the commit before this work: 80 of 80 footers are identical, and every element's box is identical too.
- **React's generated ids are unchanged on every page.** This is the country menu's `aria-controls`, the box's id and the region tabs' ids.
- **New words:** `landingFooter.columns.{product, company, legal}` in en-GB and all 59 language bases. I wrote them in this session, and they need a native-speaker check (Open item 6; §6).
- **Commits:**
  - `ceb01114`: the footer and the words;
  - `54367080`: the new `scripts/footer-1.cjs` harness, the `scripts/_lp-footer-1.cjs` undo helper and 19 harness re-pins.
- **Checks:**
  - `footer-1` 35/0;
  - every harness covering the footer, the landing, the comparison link and the country picker passes, apart from the failures that were already there before;
  - full sweep: 252 run, 233 passed, 19 failed — exactly the recorded baseline at its recorded counts;
  - `tsc` 0;
  - `npm run build` passes.

## 1 · Flags

- **Nothing in the prompt arrived garbled.**
- **Nothing contradicts, but one point needs saying.** "Prove the phone footer at 390 px is unchanged (same markup / screenshot comparison)":
  - One server HTML serves every width, so a new desktop layout can't leave the HTML byte-identical at 390 px. The column wrappers, the three headings and the pill's globe are in the phone's HTML too, but they render nothing there.
  - I took the "/ screenshot comparison" route the prompt offers, and made it stricter: pixel-for-pixel screenshots plus every element's box, in two engines.
  - For the markup, I proved that today's footer HTML maps back to yesterday's **exactly**, by one precise rewrite (`scripts/_lp-footer-1.cjs asBefore`). That covers 108 prop combinations in the harness, plus the real `/uk` and `/ae` pages from the dev server (243,274 and 242,342 bytes, identical). So the links, hrefs, badges, bottom line and ids are all the same.
- **"From the people behind Village Foodie … (today's link, if any)":** there is no link today, so there is none now. The words and the bold "Village Foodie" are unchanged.
- **Five language bases are written but render nowhere today.** No switched-on country uses hi-IN, ur-PK, ta-LK, vi-VN or fil-PH. Vietnam and the Philippines are served in English. Their words are in place for when a country uses them.
- **Phone tab order changed slightly; the painting did not.** On a phone, the keyboard Tab order now meets About and Contact before Privacy and Terms (the DOM follows the desktop columns). The visible order is unchanged, through CSS `order`, as site-chrome-1 already did for About.
- **`:has()` in the phone footer.** The nine-item phone row now uses `:has()` to give the country menu a row of its own when FAQ and Compare are both present (it was `:nth-child(9)`). Safari 15.4+, Chrome 105+ and Firefox 121+ support it. On an older Firefox, the menu would sit in the first cell of row 3 instead of centred across it. Nothing overflows.
- **The reference manual is not updated.** The prompt limited changes to the footer component and its words. These manual sections describe the old desktop row and need a line in the next delta:
  - §88.5 (the footer's Compare link "in the main row");
  - the site-chrome-1 section (35.ao-13, "markup and order unchanged");
  - the store-badges section ("right-aligned under the links").
- **I left my dev server running on port 3100** for your check. It's why your `npm run dev` on 3000 refused: both use `.next/dev/lock`. When you're done, stop it with `lsof -ti :3100 | xargs kill`. Then `npm run dev` works again.

## 2 · The footer, its pages and the breakpoint

- **The component:**
  - `components/landing/LandingFooter.tsx` (`LandingFooter`);
  - with `components/landing/CountryMenu.tsx`, used only by this footer;
  - its styles in `app/(public)/(site)/landing/landing.css` (the footer and country-picker blocks);
  - its words in `messages/*.json` → `landingFooter`.
- **Every page renders it through one wrapper,** `components/landing/MarketingFrame.tsx` (35.ao-13):
  - the landing: `app/(public)/(site)/landing/page.tsx`, including every country address (`/uk`, `/de`, …) and the unlisted preview;
  - `/features`: `app/(public)/(site)/features/page.tsx`;
  - `/faq`: `app/(public)/(site)/faq/page.tsx`;
  - `/about`: `app/(public)/(site)/about/page.tsx`;
  - `/compare`: `app/(public)/(site)/compare/page.tsx`;
  - the comparison pages: `app/(public)/[country]/[section]/[slug]/page.tsx`;
  - `/contact` on HatchGrab: `app/(app)/contact/page.tsx` and `HatchGrabContact.tsx`;
  - the legal pages on the web: `app/(app)/(legal)/layout.tsx` and `app/(app)/[country]/(legal)/layout.tsx`. Inside the native app and on Village Foodie's host they keep `LegalChrome`, with no footer change.
- **The desktop breakpoint is the footer's own: 721 px.**
  - `landing.css` has always split the footer at `@media(max-width:720px)` (the phone footer) and "Desktop (> 720px)".
  - The new block uses `@media not all and (max-width:720px)`, the exact complement, so no fractional width gets neither footer or both.
  - The landing has other breakpoints for other parts (620, 760, 820, 900, 1100 px). None of them touches the footer.

## 3 · What changed

### Markup (`LandingFooter.tsx`)

- **Today's skeleton is kept:** `.foot-grid` → brand | `.foot-right` → `.foot-links` + badges, then `.foot-base`.
- **What changed:**
  - `.foot-links` now holds three `div.foot-group`. Each has an `h2.foot-h` heading and its links.
  - The country menu is still the row's last item.
  - `.wrap` gains `foot-wrap`, and the brand `div` gains `foot-brand`.
- **Unchanged:** every link's markup, href and words; Compare's rule (live → in the server HTML; admin → `AdminOnly`; off → nothing); FAQ's rule (only where the country's `/faq` has content); the badges (`StoreBadges`, same props, each only where that app is in the country's store; vendor artwork untouched, 35.aq-11); the bottom line's words and year logic (`copyrightYear()`); and the bar colour `HEADER_BG`.
- **Empty slots keep React's ids as before.** compare-ux-1's `{null}` stays in `.foot-grid`, and three `{null}` before the country menu keep it the 7th child of `.foot-links`, as when the row held seven items. They render nothing. Checked:
  - in the dev server: `/uk` and `/ae` give the same `aria-controls` values as before;
  - in the harness: `asBefore(today) === before` includes every id.

### Country trigger (`CountryMenu.tsx`)

- A small globe SVG is added inside the existing button.
- Below 721 px it is hidden, and the trigger is flag + code + chevron as before.
- From 721 px it shows, and the flag and chevron hide.
- The box, its links, its behaviour and its words are unchanged.

### Stylesheet (`landing.css`)

- **Phone block, same look:**
  - `.foot-group { display: contents }`, so every link is again a cell of the four-column grid.
  - `.foot-h` is visually hidden. A screen reader still reads it.
  - `order` paints "Features · Pricing · FAQ · About / Privacy · Terms · Contact · GB": Legal 1, Contact 2, the menu 3. The links are picked by position, so their markup carries no new class.
  - The nine-item row uses `:has()` (§1).
- **Desktop block (from 721 px):**
  - One CSS grid on `.foot-wrap` with areas `"brand c1 c2 c3" / "apps c1 c2 c3" / "base base base base"`, columns `1.5fr 1fr 1fr 1fr` (all `minmax(0, …)`).
  - `.foot-grid`, `.foot-right` and `.foot-links` become `display: contents`, so their children are the grid's items.
  - Columns are flex columns with 0.75 rem gaps, and every label may wrap (`overflow-wrap: break-word`).
  - The badges sit under the wordmark with 1.25 rem (20 px) of space. Apple's clear space is 10 px.
  - The bottom line is a three-column grid: © at the start, the Village Foodie line centred, and a 5.5 rem slot at the end for the pill.
  - The pill is placed into that slot by `grid-area: base` with `position: relative` and no z-index. A z-index made a stacking context that put the open box under the sticky header. I caught that on the first try, fixed it, and checked it in both engines (§5).
- **Tablet block (721–899 px):** areas `"brand brand brand" / "apps apps apps" / "c1 c2 c3" / "base base base"`.
- **Colours:** only today's — the bar (`HEADER_BG`), headings `#fff` (the colour of the footer's text and "Village Foodie"), links `#C3CAD8`, base text `#7C8698`, and the divider `rgba(255,255,255,.12)`. The pill's outline is the flags' existing `rgba(255,255,255,.18)`. No background anywhere.

## 4 · The phone footer is unchanged (proof)

- **Method:**
  1. Before any edit, the dev server on the commit before (`1c5ffe10`) served `hatchgrab.localhost:3100`. I photographed the footer at the full viewport width (a clip, so viewport clipping would show), and recorded every visible element's box and text.
  2. I did the same after.
  3. WebKit's "before" was taken by briefly putting the three original files back, then restoring mine (`git diff` confirmed).
  4. I compared pixel for pixel (pngjs) and box for box.
- **Pages:** `/uk`, `/de`, `/fr`, `/ae` (RTL, no Compare), `/kr` (no Compare), `/il` (RTL), `/uk/features`, `/about`, `/contact` and `/privacy`.
- **Widths:** 360, 390, 430 and 720 px.
- **Result:**
  - Chromium 40/40 identical: 0 pixels differ, 15–16 boxes each, none moved, nothing new visible.
  - WebKit 40/40 identical.
  - Files: `docs/footer-1/phone-proof-chromium.json`, `phone-proof-webkit.json`, and `phone-390-<country>-before.png` / `-after.png` for uk, de, fr, ae, kr, il.
- **Sanity check:** the same comparison of GB against DE before the change finds 29,400 differing bytes, so it does detect differences.

## 5 · Desktop, tablet, RTL and long words

- **Every served language base (55) × 8 widths** (721, 768, 820, 899, 900, 1024, 1280, 1440), in Chromium and WebKit: **440/440 each.** Checked for each:
  - the three headings are in the page's language;
  - the columns sit side by side;
  - no heading or link sticks out of its column;
  - nothing sticks out of the screen;
  - the pill doesn't touch the Village Foodie line and sits in the bottom line;
  - no sideways scroll.
  - Files: `docs/footer-1/languages-chromium.json`, `languages-webkit.json`.
- **The pill and the box,** on `/uk`, `/ae`, `/kr` and `/privacy` at 390, 820 and 1280 px, in both engines: **24/24.** Checked for each:
  - the trigger is the topmost element at its centre;
  - the box opens;
  - the dim covers the sticky header;
  - Escape closes it;
  - focus returns to the trigger.
- **Screenshots in `docs/footer-1/`:**
  - desktop at 1280 px: `desktop-1280-{uk,de,fr,ae,il,kr}.png`, plus `-uk-before`;
  - desktop at 1024 px: `desktop-1024-uk.png` and `desktop-1024-ge.png` (the long Georgian "Legal" wraps to two lines inside its column);
  - tablets at 820 px: `tablet-820-*.png`;
  - tablets at 721 px: `tablet-721-{ge,am,il}.png`;
  - the pill at 2×: `pill-zoom-2x.png`;
  - the open box: `pill-open-1280.png`.
- **Arabic and Hebrew mirror the layout:** the wordmark and badges on the right, Product · Company · Legal running right to left, © on the right, and the pill on the left. This comes from grid areas and logical alignment, with no RTL rule of its own.
- **Korean (`/kr`, no comparison page):** Product shows Features, Pricing and FAQ, and no Compare.

## 6 · The words — native-speaker check needed (Open item 6)

New keys in the `landingFooter` namespace: `columns.product`, `columns.company` and `columns.legal`.

- **Where they are:** en-GB and every language base. Regional variants (de-AT, es-MX, fr-LU, …) and the other English locales inherit them; none overrides them.
- **How I wrote them:**
  - in this session, in each language's existing footer register: plain nouns, as the link words are;
  - "Legal" as a short footer heading where that's usual (Rechtliches, Juridisch, Légal, Note legali, Lakiasiat), and "legal information" where a bare adjective would read oddly (Informacje prawne, Právní informace, Правовая информация);
  - Hindi, Bengali, Urdu and Nepali follow their footers' loanword style (प्रोडक्ट, প্রোডাক্ট, پروڈکٹ).
- **All of them need a native-speaker check.**

| Locale | Product | Company | Legal | Rendered here? |
|---|---|---|---|---|
| en-GB | Product | Company | Legal | yes |
| fr-FR | Produit | Entreprise | Légal | yes |
| de-DE | Produkt | Unternehmen | Rechtliches | yes |
| es-ES | Producto | Empresa | Legal | yes |
| it-IT | Prodotto | Azienda | Note legali | yes |
| pt-PT | Produto | Empresa | Legal | yes |
| nl-NL | Product | Bedrijf | Juridisch | yes |
| sv-SE | Produkt | Företag | Juridiskt | yes |
| da-DK | Produkt | Virksomhed | Juridisk | yes |
| nb-NO | Produkt | Selskap | Juridisk | yes |
| pl-PL | Produkt | Firma | Informacje prawne | yes |
| cs-CZ | Produkt | Společnost | Právní informace | yes |
| hu-HU | Termék | Cég | Jogi információk | yes |
| sk-SK | Produkt | Spoločnosť | Právne informácie | yes |
| ro-RO | Produs | Companie | Informații legale | yes |
| hr-HR | Proizvod | Tvrtka | Pravne informacije | yes |
| sl-SI | Izdelek | Podjetje | Pravno | yes |
| fi-FI | Tuote | Yritys | Lakiasiat | yes |
| et-EE | Toode | Ettevõte | Õiguslik teave | yes |
| lv-LV | Produkts | Uzņēmums | Juridiskā informācija | yes |
| lt-LT | Produktas | Įmonė | Teisinė informacija | yes |
| el-GR | Προϊόν | Εταιρεία | Νομικά | yes |
| bg-BG | Продукт | Компания | Правна информация | yes |
| pt-BR | Produto | Empresa | Legal | yes |
| ms-MY | Produk | Syarikat | Perundangan | yes |
| ja-JP | 製品 | 会社情報 | 法的情報 | yes |
| zh-HK | 產品 | 公司 | 法律資訊 | yes |
| th-TH | ผลิตภัณฑ์ | บริษัท | ข้อกฎหมาย | yes |
| ar-AE | المنتج | الشركة | قانوني | yes |
| id-ID | Produk | Perusahaan | Legal | yes |
| vi-VN | Sản phẩm | Công ty | Pháp lý | no — no switched-on country uses it |
| is-IS | Varan | Fyrirtækið | Lagalegt | yes |
| sr-RS | Proizvod | Kompanija | Pravne informacije | yes |
| tr-TR | Ürün | Şirket | Yasal | yes |
| ko-KR | 제품 | 회사 | 법적 고지 | yes |
| zh-TW | 產品 | 公司 | 法律資訊 | yes |
| he-IL | מוצר | חברה | משפטי | yes |
| ru-KZ | Продукт | Компания | Правовая информация | yes |
| uk-UA | Продукт | Компанія | Правова інформація | yes |
| kk-KZ | Өнім | Компания | Құқықтық ақпарат | yes |
| uz-UZ | Mahsulot | Kompaniya | Huquqiy maʼlumot | yes |
| az-AZ | Məhsul | Şirkət | Hüquqi məlumat | yes |
| ka-GE | პროდუქტი | კომპანია | სამართლებრივი ინფორმაცია | yes |
| hy-AM | Արտադրանք | Ընկերություն | Իրավական տեղեկատվություն | yes |
| mn-MN | Бүтээгдэхүүн | Компани | Хууль эрх зүй | yes |
| hi-IN | प्रोडक्ट | कंपनी | क़ानूनी | no — no switched-on country uses it |
| bn-BD | প্রোডাক্ট | কোম্পানি | আইনি | yes |
| ur-PK | پروڈکٹ | کمپنی | قانونی | no — no switched-on country uses it |
| ne-NP | प्रोडक्ट | कम्पनी | कानुनी | yes |
| fil-PH | Produkto | Kompanya | Legal | no — no switched-on country uses it |
| sq-AL | Produkti | Kompania | Ligjore | yes |
| bs-BA | Proizvod | Kompanija | Pravne informacije | yes |
| mk-MK | Производ | Компанија | Правни информации | yes |
| ca-AD | Producte | Empresa | Legal | yes |
| sw-TZ | Bidhaa | Kampuni | Kisheria | yes |
| si-LK | නිෂ්පාදනය | සමාගම | නීතිමය | yes |
| ta-LK | தயாரிப்பு | நிறுவனம் | சட்டம் | no — no switched-on country uses it |
| km-KH | ផលិតផល | ក្រុមហ៊ុន | ផ្លូវច្បាប់ | yes |
| lo-LA | ຜະລິດຕະພັນ | ບໍລິສັດ | ກົດໝາຍ | yes |
| am-ET | ምርት | ድርጅት | ሕጋዊ | yes |

## 7 · Harnesses

- **New: `scripts/footer-1.cjs` (35/0, registered).** It runs offline: render kit, files and git.
  - It renders today's footer and the pre-footer-1 component (read from git), and requires `asBefore(today)` to equal the old footer byte for byte across 108 combinations: 3 languages × FAQ × Compare live / admin / none × badges × country menu.
  - It checks:
    - the three groups' contents and headings per language;
    - the words in every base;
    - the phone, desktop and tablet CSS;
    - only today's colours;
    - that `cssAsBefore(today)` equals the old stylesheet byte for byte;
    - the id slots;
    - Compare's and the badges' rules.
- **New module: `scripts/_lp-footer-1.cjs`.** It follows the repo's `_lp-*` convention:
  - `asBefore(html)` puts the old footer row back exactly and throws if its anchors aren't there exactly;
  - `cssAsBefore(css)` puts back exactly the hunks of `ceb01114`.
- **Re-pinned (19 files: 17 harnesses and 2 shared modules):** each now puts footer-1 back first, the newest change, so it still compares every other byte. Each re-pin is marked `⚠️ RE-PINNED (footer-1, 30 November 2026)` in the file.
  - compare-ux-1, cwv-1, country-picker-1, faq-4, store-badges-1, site-chrome-1, language-phase-0, language-phase-1e-tidy, plans-data-model, marketing-country-parity, copy-truth-1, faq-1, faq-2, faq-3, seo-geo-2;
  - the shared modules `_lp1e-named.cjs` and `_lp-site-chrome-1.cjs` (its shared-footer test);
  - two scope checks that saw footer-1's files: france-notes-1 (footer-1's own commit set aside from "no screen changed since START") and till-pack-5-6 (`landingFooter.columns` set aside, like compare-suits-fix-2's keys).
- **Avoided by design rather than re-pinned:**
  - I didn't add classes to any link, so `<a href="/about">About</a>` etc. stay byte-identical (about-page passes untouched);
  - I named the groups `foot-group`, not `foot-col`, because compare-ux-1 asserts the old Compare column's `.foot-col` is gone (compare-de-1 passes untouched).
- **Footer-related set (31 harnesses):** all pass, apart from the baseline failures that failed identically before this work:
  - site-chrome-1 (an unclassified `admin/inbox` route);
  - legal-languages-1 (`lib/enquiries/answer-pack-server.ts`);
  - language-phase-1e (sitemap lastmods);
  - faq-1 (the same enquiries file).
- **Full sweep (final, after both commits' content was in place):** 252 run, 233 passed, 19 failed.
  - The 19 are exactly the baseline recorded in docs/forecast-3-report.md §7, at the recorded counts: billing-1 130/1, costs-accounts-1 77/1, loyalty-1 80/1, cwv-2 42/2, legal-languages-1 407/1, language-phase-2 1770/404, contact-1, country-settings-parity, faq-1, france-1, language-phase-1b / -1c / -1d / -1d2 / -1e, screenshot-truck-details, site-chrome-1, tidy-1 and till-pack-2.
  - event-types-render, the flaky 20th, passes.
  - The first sweep, before the last re-pins, had 6 more: faq-2, faq-3, seo-geo-2, copy-truth-1, france-notes-1 and till-pack-5-6. All six were snapshot or scope checks that needed footer-1 put back or set aside, and all pass now.
- **Other checks:**
  - `tsc --noEmit`: 0;
  - `npm run build`: passes, with no errors or warnings in its output;
  - `node scripts/split-messages.cjs --check`: in step;
  - `run-harnesses --dry-run`: all 252 listed files pass the screen;
  - ESLint on every changed file: no new errors (each file's count equals its count at `1c5ffe10`; the two new files have 0).

## 8 · Commits (batch-2, not pushed)

| Commit | What |
|---|---|
| `ceb01114` | The footer (`LandingFooter.tsx`, `CountryMenu.tsx`, `landing.css`), the 60 authored message files and their 60 generated `messages/ns/*/landingFooter.json` |
| `54367080` | `scripts/footer-1.cjs`, `scripts/_lp-footer-1.cjs`, `scripts/harnesses.json` and the 19 re-pinned harnesses and modules |

- **Not committed (left as usual for the report):**
  - this report;
  - `docs/footer-1/`: screenshots, proof JSON, and the four by-hand browser scripts used (`shots.cjs`, `compare.cjs`, `langs.cjs`, `pill2.cjs`; they need a running dev server at `hatchgrab.localhost:3100`).
- **Other sessions' uncommitted files were not touched:** `docs/inbox-1/*`, `docs/till-pack-*`, `scripts/fixtures/*`, `docs/plans-everywhere-5-report.md` and the untracked reports.

## 9 · For Dominic to check (dev server already running)

Use these on `hatchgrab.localhost`. On plain `localhost` the country pages answer 404, because that host is Village Foodie.

- GB: http://hatchgrab.localhost:3100/uk
- DE: http://hatchgrab.localhost:3100/de
- FR: http://hatchgrab.localhost:3100/fr
- Arabic, right to left, no comparison page: http://hatchgrab.localhost:3100/ae
- Hebrew, right to left: http://hatchgrab.localhost:3100/il
- Korean, no comparison page: http://hatchgrab.localhost:3100/kr
- Other pages through the same footer: http://hatchgrab.localhost:3100/uk/features, http://hatchgrab.localhost:3100/about, http://hatchgrab.localhost:3100/privacy

Resize the window across 720 px to see the phone footer switch to the desktop one, and across 900 px for the tablet arrangement. The round "N" badge bottom-left is Next's dev indicator, not the site.

## 10 · Undo (only if Dominic asks)

- `git revert 54367080 ceb01114`.
- Revert the harness commit first, or both together. The re-pins read `ceb01114` and leave a page alone when footer-1 isn't in the tree, but `scripts/footer-1.cjs` would then fail by design.
- No database or deploy step is involved.
