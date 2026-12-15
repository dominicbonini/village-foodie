# manual-v16-42 — the manual delta applied as V16.42 (26 Nov 2026)

## 1 · What was applied

The delta is ~/Downloads/reference-manual-delta-v16-41.md (V16.40 → V16.41, 26 Nov 13:34). It covers:

- plan-names-1;
- checker-cadence-1;
- the Chuzmonster JP fix;
- foodtruck-audit-1;
- compare-square-1.

**It was applied as V16.42.** V16.41 was already taken by the till-module entry (commit 2a68c2fd). The delta's HOW TO APPLY step 1 says to use the next free number in that case, and Dominic said "just update the manual to 16.42". Every "V16.41" in sections A–C became "V16.42".

**This report's filename follows the same correction.** The prompt named docs/manual-v16-41-report.md, but that file is the till-module run's report, so it was left untouched.

| Step | Done |
|---|---|
| 2 · Version in both places | Header line 1 "· V16.42" and `**Version 16.42**`. Checked: they agree. |
| 3 · Changelog | Section A placed at the top of `# Changelog` word for word (version renamed), followed by one **OBSERVED when applying** line. |
| 4 · Open items | Heading → `(V16.42, 26 November 2026)`. **55:** the V16.42 paragraph added after V16.40's. **57, 58:** the V16.40 text struck `~~…~~`, the new text after it. **59:** the V16.42 line added at the end. No second list. |
| 5 · §91 | The "Live: at least 2 eligible priced competitors" wording replaced with section C's text. The two new rules (the stop before a take-down; bundled card fees) added at the end of the list, before `---`. |
| 6 · Commit | `docs/reference-manual.md` only: **bbc8c4b3**. The three source reports were already tracked and unchanged, so there was nothing to add. Other sessions' uncommitted files were left alone. This report isn't committed (the delta doesn't name it). |

## 2 · Section E (read-only), as run

| Query | Result | Delta expected |
|---|---|---|
| live / live_list | **96**, the exact list in section A (checked string for string) | same ✓ |
| AE | auto_publish false, auto_live false | same ✓ |
| newest data_imports row | **`data/hatches-up-1/competitors.json`**, ok, 13:13 UTC | `data/compare-square-1/competitors.json` ⚠️ |
| competitor_check_settings | commercial 90 · core 180 · secondary 365; daily 3.00; monthly 50.00 | same ✓ |
| food_truck_class | A 16 · B 34 · null 234 | A 16, B 34, rest null ✓ |
| `DATA_FILES` | **15** files | 14 ⚠️ |

## 3 · Where reality differs from the delta (recorded, flagged)

**hatches-up-1 ran after the delta was written.** Dominic sent the URL, and the work is in docs/hatches-up-1-report.md:

- `data/hatches-up-1` is registered fifteenth (`9a4e4380`);
- migration `20261146` (`7013ff6a`);
- **GB now shows Ordea · What The Truck · Hatches Up · Square**, so Eventifood is out;
- still 96 live.

How this was recorded, without changing the delta's own words:

- **The OBSERVED line** in the changelog records it.
- **Open item 57:** the Hatches Up bullet is struck and marked "⛔ done V16.42", with GB's new line-up.
- **Section A's words were kept.** Its GB line-up "Ordea · What The Truck · Eventifood · Square" and "Never checkable (no website): Hatches Up" stay as the delta wrote them. They were true at compare-square-1, and the OBSERVED line right below gives today's state.

## 4 · Flags

- **The prompt contradicted your follow-up:** it said v16-41 everywhere, and you said "16.42 not 41". I stopped and asked. Your answer was that the delta is the file named 16.41 and the manual should go to 16.42. That matches the delta's own step 1.
- Nothing arrived garbled.
- No push, no deploy, no database writes (section E only), and no .env file opened.

## 5 · Counting the manual's versions (Dominic's question)

The changelog has **288 version headings** across **186 distinct version numbers**, from V1.0 to V16.42. Some versions have several entries, for example two V11.39 entries and "V13.5 round" entries.

| Series | Versions |
|---|---|
| V1–V5 | one each |
| V6–V9 | 10 each (.0–.9) |
| V10 | no entry |
| V11 | 58 (.1–.58) |
| V12–V15 | 10 each |
| V16 | 43 (.0–.42) |
