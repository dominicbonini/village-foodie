# manual-v16-48: reference manual V16.47 → V16.48

8 December 2026 · branch batch-2 · commit **`88411304`** (local, not pushed) · no deploy · no database access.

## 0. Flags

- **Nothing in the prompt arrived garbled. No two instructions conflict, so I did not stop.** One wording difference, read as consistent:
  - HOW TO APPLY step 5 says "replace the V16.47 standing rule's text as given".
  - Section C, which gives that text, says "append these sentences".
  - I appended the sentences to the rule, which is the text as given, and marked it *(Appended V16.48.)*.
- **Three places where the code differs from the delta (step 7).** In each case I wrote down what the code actually does, in the OBSERVED line and wherever it matters:
  1. **`allowedDevOrigins` lists only `'hatchgrab.192.168.50.104.nip.io'`.** The delta's changelog and its §48 note say it also allows `'*.nip.io'`; it doesn't.
     - Section A stays word for word.
     - The OBSERVED line, item 76 and the §48 phone-testing note give the real value.
     - A phone on another address needs the entry updated, and saving `next.config.ts` restarts the dev server.
     - `next.config.ts` was not touched (step 6).
  2. **`grep "Monster\|Crunchy\|ONLINE MENU" components/public/landing` finds two lines.** They are a history comment in `chalkboard-copy.ts` (lines 47–48, "The Monster Burger" → "Classic Burger" …, was "YOUR ONLINE MENU"). No rendered text contains them. The code file was not touched (step 6).
  3. **The 16px padding below 360px belongs to the times card only.** Section A's "the card's padding 16 px below 360 px" is ambiguous; the other cards keep 24px. The §48 text says "the times card's".
- `docs/dev-phone-origin-report.md` doesn't exist. The delta lists it as "if present", so nothing is missing.

## 1. What was applied (`docs/reference-manual.md`)

| HOW TO APPLY step | Done |
|---|---|
| 1. Next free version | **V16.48 was free.** The last entry was V16.47 (`108175cf`), and the manual had no uncommitted changes. |
| 2. Version in both places | Line 1 reads `· V16.48` and line 9 `**Version 16.48**`; both agree. The cover already said December 2026. |
| 3. Changelog | Section A is at the top of `# Changelog`, **word for word** (copied by script from the delta), followed by one **OBSERVED when applying** line (§2). |
| 4. Open items | Changed in place (table below). No second list was started. |
| 5. Section C | Applied (table below). |
| 6. Commit | `88411304`: exactly 6 files. They are the manual and the five untracked source reports (timing-1, design-2, sequence-1, polish-1, polish-2). Committed by path only; the index was empty beforehand. The landing-section code, the `/dev` pages, the scripts and `next.config.ts` stay **uncommitted**. No other session's changes were touched. Nothing pushed. |
| 7. Reality vs delta | The three differences in §0. |

**Open items (step 4).** The heading is now `(V16.48, 8 December 2026)`.

| Item | Change |
|---|---|
| **70** | One bullet: the five new landing-section scripts added to the by-hand list, and "re-measure first-load JavaScript on a production build (the islands now carry the play rule and coordinator)". |
| **72** | None of its sizes or timings were superseded, so nothing was struck; it says so. Added: official logos as a Figma-stage decision under Meta's rules; 12-hour times at 320px, decided at translation. |
| **76** | Updated in place. The old advice ("add the Mac's address to `allowedDevOrigins` … needs Dominic's OK") is struck. In its place: the setting is in place (V16.48, the real value, your OK), and the 3D board turn and flip still need your real-iPhone check. |
| **77** (new) | The hero redesign (phone + tablet, from the Figma): static or a one-time animation after load, built from real screen markup, a finished first paint, static for reduced motion and Save-Data, the pizza photo compressed to about 30–50 KB. |

**Section C (step 5):**

| Where | Change |
|---|---|
| Standing rule "NEW LANDING SECTIONS LOAD IN TWO STEPS" (top of the manual) | The delta's three sentences appended: in view, one at a time on screen through `playInTurn`, once per visit; start styles hold until the animation that changes them begins. |
| §48, chalkboard subsection | **Rewritten to the current state; superseded figures replaced, not appended** (details below). |
| §48, "The animated feature cards" | **Rewritten** the same way (details below). |
| §48, landing-preview subsection | The phone-testing note, with the real `allowedDevOrigins` value (§0). |

**What the chalkboard subsection now records:**
- the files and props: a server component with `country`, `money`, `locale`, `dir`, `copy` and `id`;
- the copy, with "YOUR MENU" and the six dishes;
- the sizes at each width: 320 × 380, then 300 × 356, then a 280 × 370 flip card, with each camera position;
- the trigger through the coordinator, the 0.8s pause and every step's time (Place order at 4.27s and 4.57s);
- the CSS-module rule and the testing notes, with a note that timing checks force `scroll-behavior: auto`.

The V16.47 "Amended" bullets and the ⛔ pointers are gone, because their content is now in the body.

**What the feature-cards subsection now records:**
- the coordinator rule, replacing the queue and stagger text;
- the times sequence and the start-style rule (the polish-2 flash fix);
- the one slot size, its shrink order and what uses it;
- icons at each width, the WhatsApp order, no hyphenated titles, text-only share buttons;
- every card's length and `CARD_MS`.

**Diff:** 125 lines added and 45 removed. The removals are the two old subsections' superseded bullets, the versions, the Open items heading and item 76's struck advice.

**What remains of the old figures:** "YOUR ONLINE MENU" appears only in the dated V16.45 changelog (history) and in this round's OBSERVED line. "400 × 460", "35 % visible" and "a queue plays" no longer appear outside history.

## 2. Section E (read-only), for the OBSERVED line

| Check | Result |
|---|---|
| `playInTurn` in `section-motion.ts` | present (line 172) |
| `PLAY_STAGGER_MS` | gone |
| `whenInFullView` | only in one history comment (line 121); not code |
| `grep "Monster\|Crunchy\|ONLINE MENU" components/public/landing` | 2 matches, both the history comment in `chalkboard-copy.ts` (§0); no rendered text |
| `allowedDevOrigins` in `next.config.ts` | present: `['hatchgrab.192.168.50.104.nip.io']` |
| Landing-section code | untracked (`?? components/public/landing/` and the three `/dev` pages) |
| Imports from `app/(public)` or `components/landing` | none (grep exit 1) |

## 3. Not done

- **`next.config.ts` and the landing code were not changed**, as step 6 says. The `*.nip.io` entry the delta describes does not exist. If you want it, it's a one-line dev-config change (and a dev-server restart).
- **No push, no deploy.** `88411304` is local.
