# manual-v16-47 — reference manual V16.46 → V16.47, and the phone address for the landing preview

8 December 2026 · branch batch-2 · commit `108175cf` (local, not pushed) · no deploy · no database access.

## 0. Flags

- **Nothing in the prompt arrived garbled. No instructions contradicted each other.**
- **One difference between the delta and reality (HOW TO APPLY step 7), recorded and flagged.**
  - Open item 76 says that if the phone loads the page but nothing moves, you should add the Mac's address to `allowedDevOrigins`.
  - In fact the Mac's bare address does not load the page at all. It answers **404**, because `proxy.ts` treats any host it doesn't recognise (an IP included) as an operator's custom domain.
  - So adding the bare IP to `allowedDevOrigins` would not help. Details are in §1. The manual's item 76 keeps the delta's words, with an **OBSERVED** bullet under it, and the changelog's OBSERVED line points to it.
- **Two placement choices where the delta did not say exactly how:**
  - The new standing rule is written with the manual's usual label, `**⚠️ STANDING RULE — 🔴 NEW LANDING SECTIONS LOAD IN TWO STEPS (V16.47).**`, so it greps like the others. The rule's text is the delta's.
  - "Amend the V16.45 chalkboard subsection": the delta's two bullets are added at the end of that subsection under **"Amended V16.47 (landing-sections-perf-1, 8 Dec)"**. The two superseded bullets (Files, Animation) each get a short ⛔ pointer to the amendment. Their old text is kept as it was.

## 1. Your phone: the address and why it failed

**Why `http://192.168.50.104:3000/...` fails on the phone:** the Mac is on 192.168.50.104, and the dev server listens on all interfaces (`*:3000`). The request reaches it, but it answers **404**:
- `proxy.ts` sends any host that `lib/custom-host.ts` `isOwnHost()` doesn't recognise to the custom-domain path.
- `isOwnHost()` recognises only hatchgrab / villagefoodie / localhost / `*.localhost` / 127.0.0.1 / ::1 / `*.vercel.app`.
- On the laptop you use `localhost`, which is why it works there.

**The address that gets past that, with no code change:**

- Preview: **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**
- Live landing for comparison: **http://hatchgrab.192.168.50.104.nip.io:3000/uk**

`nip.io` is a public DNS name that resolves to the IP written inside it (here 192.168.50.104). The name contains "hatchgrab", so the app treats it as a HatchGrab host. Both addresses answer **200**, checked from the Mac with real DNS.

**But on that address nothing moves yet.** I loaded it in emulated iPhone WebKit:
- The page draws: every section shows its finished frame from the server HTML.
- It never hydrates. Next 16 refuses the dev live-reload websocket (`/_next/hmr`) from any origin outside `localhost` / `*.localhost` (`Blocked cross-origin request to Next.js dev resource`).
- So no animator loads, the sections stay `final` rather than `armed`, and the toolbar doesn't respond.
- The same check on `hatchgrab.localhost` loads the chalkboard animator and arms the section.

**The fix (your OK needed; I did not make it):**
1. Add one dev-only line to `next.config.ts`: `allowedDevOrigins: ['hatchgrab.192.168.50.104.nip.io']`.
2. Restart your dev server. I am not allowed to restart it.

After that, the nip.io preview address above should animate on the phone, including the 3D board turn and flip that headless WebKit can't draw.

- The setting only affects `next dev`; production ignores it.
- If your Mac's Wi-Fi address changes, the hostname changes with it.

## 2. What was applied to `docs/reference-manual.md`

| HOW TO APPLY step | Done |
|---|---|
| 1. Next free version | **V16.47 was free.** The last entry was V16.46, and nothing else uses 16.47. |
| 2. Bump in both places + cover month | Line 1 `· V16.47` and `**Version 16.47**` (line 9) agree. The cover month changed from "November 2026" to **"December 2026"**. |
| 3. Changelog | Section A is at the top of `# Changelog` **word for word**, copied by script from the delta file. One **OBSERVED when applying** line follows it (§3 below). |
| 4. Open items | Heading → `(V16.47, 8 December 2026)`. Details in the next table. No second list was started. |
| 5. Section C | Details in the table after that. |
| 6. Commit | `108175cf`: exactly 4 files, namely `docs/reference-manual.md` and the three untracked source reports `what-it-does-1`, `landing-sections-perf-1` and `landing-preview-1`. Committed by path only (the index was empty beforehand). The landing-section code (`components/public/landing/`, the three `/dev` pages, the three scripts) stays **untracked**. No other session's changes were touched. Nothing pushed. |
| 7. Reality vs delta | Item 76 (§0, §1). |

**Open items (step 4):**

| Item | Change |
|---|---|
| **70** | One bullet added after its existing ones, as given. |
| **72** | Changed in place. "~~build when the Figma arrives;~~" is followed by "built standalone (V16.47, what-it-does-1); restyle to the Figma, move `WHAT_IT_DOES_COPY`…, decide the three contrast pairs…". The approval line now reads "Dominic to approve the ~~two WhatsApp replies (…, "Churros or brownies, from £4.")~~ WhatsApp reply ("Market Square, 5pm to 9pm. See you there!"; the dessert exchange was removed) first." |
| **75** (new) | Build the live landing from `landing-sections.ts` and delete the dev-only copies. |
| **76** (new) | Test the landing preview on a real iPhone. The delta's text is kept, plus an OBSERVED bullet with §1's findings. |

**Section C (step 5)**, all in §48 "The landing page and marketing surfaces" (the landing material has not moved) and §87.1:

| Where | Added |
|---|---|
| Top of the manual | The standing rule, after the V16.44 lock rule and directly before Open items. |
| §48, end of "The chalkboard → online menu section (V16.45…)" | The amendment bullets (server component and props; camera beside the board; timings), plus the ⛔ pointers on the Files and Animation bullets. |
| §48, new subsection | "The animated feature cards — What it does (V16.47, standalone, not on the landing)". |
| §48, new subsection | "The landing preview (dev only, V16.47)", placed directly before `# 49.`. |
| §87.1, end | Two bullets: Caveat as one shared next/font instance, and the first-screen cost of a section placed straight after the hero. |

`git diff` for the manual: 117 lines added, 8 replaced. The 8 replaced lines are the 2 version lines, the month, the Open items heading, item 72's two lines and the two chalkboard bullets that got pointers. Nothing else changed.

## 3. Section E (read-only) — the OBSERVED line's content

- **`git status`:** all landing-section code is untracked:
  - `components/public/landing/`
  - `app/(app)/dev/chalkboard-section/`, `landing-preview/` and `what-it-does/`
  - `scripts/landing-preview-1-screens.cjs`, `landing-sections-perf-1.cjs` and `what-it-does-1-screens.cjs`

  Matches.
- **`caveat-font.ts`:** `subsets: ['latin', 'latin-ext', 'cyrillic', 'cyrillic-ext']`, weights 500 + 700, `display: 'swap'`, `preload: false`. Matches.
- **`grep ChalkboardToMenu|WhatItDoes` under `app/(public)` and `components/landing`:** no matches (exit 1), so neither section is on the live landing. Matches.
- **`app/(app)/dev/landing-preview/`:** exists, with page.tsx, state.ts, LandingPreviewToolbar.tsx and DocumentLang.tsx. Matches.
- **Extra check — the chalkboard amendment's figures against `chalkboard-to-menu.module.css`:** they match.
  - camera 124 px out and 170 px down;
  - turn −18° (desktop) / −14° (phone), held 25–70 %;
  - burst 1.2 s, flash 1.25 s, arrow 2.1 s, card 2.4 s, rows from 2.65 s, Place order 3.59 s;
  - phone: camera out 1.75 s, flip 2.1 s, rows from 2.95 s, Place order 3.89 s.

  The delta lists the props as `locale`, `dir`, `copy`, `id`. The component also still takes `country` and `money`; this is noted in the OBSERVED line.
- **Not observed by me:** the delta's KB figures (≈ 0.4 KB animator, 2.8 → 1.0 KB, 6.4 → 0.7 KB) and the check counts. They are copied from the source reports, as section A is word for word.

## 4. Not done

- **`allowedDevOrigins` / dev-server restart:** your OK is needed (§1), and I may not restart the server.
- **No push, no deploy.** `108175cf` is local.
