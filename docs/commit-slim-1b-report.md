# commit-slim-1b — report

15 December 2026 · branch `batch-2` · nothing pushed, merged or deployed · no SQL · dev server not restarted

**In short:**
- All 59 unpushed `batch-2` commits were rewritten in one pass. That is the 46 older ones plus the 13 of this round.
- 1,363 docs/ images were left out:
  - 828 from the older commits;
  - 535 from brand-logo-2, emails-i18n-1, partner-code-admin-1 and menu-import-pages-1.
- The 34 images that test scripts compare against were kept.
- What a push of `batch-2` would send fell from **243.2 MiB to 116.2 MiB**.
- The final tree is **identical** to `2ed50c70`, and every other file in every commit is byte-identical.
- New HEAD: **`5aa17213`**.

---

## 1. Checks before rewriting

- **None of the 59 commits is on origin.**
  - I read every ref with `git ls-remote origin`: 8 branches, HEAD and `refs/pull/1/head`.
  - All 10 refs are present locally, and none has the oldest unpushed commit (`2e634e0a`) as an ancestor.
  - The history is linear (no merges), so a ref holding any later commit would also hold this one. **No stop.**
- **No other local branch or tag holds these commits.** `git branch -a --contains` lists only `batch-2`. The one tag, `till-module-1.0.0`, is outside the range and unchanged.
- **The working tree was clean before and after.** Nothing on disk changed, because the final tree is the same.

---

## 2. What was stripped

- **Rule:** every image under docs/ (png, jpg, jpeg, webp, gif, any letter case) was removed from each commit, with two exceptions:
  1. the 34 harness reference images: `docs/landing-preview-1/fidelity-live-{1440,390}-chromium.png` and `docs/site-look-1/baseline/*.png`;
  2. images identical to `origin/main`'s (same path, same content).
- **Why exception 2:** those images are on main, so they cost the push nothing. Keeping them means each commit loses only what it added.
  - A first pass without exception 2 made commit 1 delete main's 2,223 docs images, which used to go only in the last commit. I redid it, so they now go in the last commit exactly as before.
  - 18 main images still disappear before the last commit. The original batch-2 commits themselves deleted those 18; the filter did not.
- **How:** `git filter-branch --index-filter` over `origin/main..batch-2`. Only the index was edited; no checkout happened.
  - Messages, authors, committers and dates are unchanged.
  - Nothing on `main` was touched.

---

## 3. Proof

1. **Final tree vs `2ed50c70`: identical.** `5aa17213^{tree}` = `2ed50c70^{tree}`, and `git diff 2ed50c70 5aa17213` lists 0 files.
2. **Every commit pair (old vs new, all 59):**
   - `git diff --name-status` lists only `D docs/…<image>` lines;
   - not one kept image appears;
   - not one other file differs.
3. **Messages and metadata:** 0 message differences and 0 author/committer differences.
4. **Empty commits:** none became empty.
5. **Identical trees:** 18 pairs have identical trees (commits 1–17, which had no images, and commit 59).

---

## 4. Sizes

| What a push of `batch-2` sends (`origin/main..batch-2`) | Objects | On disk (compressed) | Raw |
|---|---|---|---|
| Before commit-slim-1 (`fc274be9`) | 6,098 | 440.9 MiB | 643.0 MiB |
| After commit-slim-1 (`2ed50c70`) | 5,248 | 243.2 MiB | 435.6 MiB |
| **Now (`5aa17213`)** | **4,041** | **116.2 MiB** | **293.0 MiB** |

- **Images still in the unpushed history:**
  - docs/: only the 34 kept references (28 different images);
  - outside docs/: app images such as the Android and iOS icons and splash screens, `public/landing`, `public/logos` and `public/icons`. Those were not in scope.
- **Largest 5 files the push carries:**

| Size | File |
|---|---|
| 4.57 MB | `docs/site-look-1/baseline/country-terms-1440.png` (kept reference) |
| 4.32 MB | `docs/reference-manual.md` (also older versions at 4.28, 4.22 and 4.18 MB, stored as compressed deltas) |
| 4.00 MB | `docs/site-look-1/baseline/country-terms-390.png` (kept) |
| 2.27 MB | `docs/site-look-1/baseline/de-terms-1440.png` (kept) |
| 2.01 MB | `docs/site-look-1/baseline/de-terms-390.png` (kept) |

- **The local `.git` folder has not shrunk.** The old commits are still reachable through `refs/original/refs/heads/batch-2` (→ `2ed50c70`) and the reflog, which is what makes Undo possible. I did not run `git gc`.

---

## 5. Flags

1. **Some commit messages now describe more than the commit holds.** Messages were left byte-identical; for example, manual-v16-52 says "with … their screenshot folders". The screenshots are on disk, not in git.
2. **Reports already committed name old hashes:**
   - `docs/manual-v16-53-report.md` and `docs/commit-slim-1-report.md` use the hashes from before this rewrite. The table below maps them.
   - The manual's changelog also quotes older hashes, such as `2ff66485` for migration 20261159 (now `49dde3a0`), and memory notes from earlier rounds do the same.
3. **This report is not committed.** Committing it would make the final tree differ from `2ed50c70`, which your proof rule forbids. `git status` therefore shows one untracked file, `docs/commit-slim-1b-report.md`. Tell me if you want it committed on its own.
4. **Garbled spans:** none. **Contradictions:** none.

---

## 6. Old → new commits (oldest first)

"Images out" = docs/ images this commit added or changed that are now left out.

| # | Old | New | Images out | Subject |
|---|---|---|---|---|
| 1 | `2e634e0a` | `2e634e0a` | 0 | forecast-1: record sold-outs, stock limits, renames and… |
| 2 | `c3897edf` | `c3897edf` | 0 | forecast-2: weather for every market from MET Norway in… |
| 3 | `7df60d62` | `7df60d62` | 0 | forecast-2: market notes — Manage actions add_event_not… |
| 4 | `0b79ad23` | `0b79ad23` | 0 | forecast-3: the prep summary and forecast backend (code… |
| 5 | `1634ffbe` | `1634ffbe` | 0 | forecast-3: the sweep runner no longer refuses compare-… |
| 6 | `cb1481f2` | `cb1481f2` | 0 | forecast-4: staff see the order notes and the market no… |
| 7 | `b24dc2cf` | `b24dc2cf` | 0 | forecast-5: the few-market range factor is 1.80 — Gusto… |
| 8 | `1c5ffe10` | `1c5ffe10` | 0 | manual-v16-44: reference manual V16.43 → V16.44 — forec… |
| 9 | `ceb01114` | `ceb01114` | 0 | footer-1: the desktop footer in columns (Dominic's appr… |
| 10 | `54367080` | `54367080` | 0 | footer-1: the harnesses — scripts/footer-1.cjs (35/0, r… |
| 11 | `9a7826f8` | `9a7826f8` | 0 | footer-1b: two desktop footer fixes after Dominic's rev… |
| 12 | `95fe8e62` | `95fe8e62` | 0 | footer-1b: the harnesses — scripts/_lp-footer-1.cjs: cs… |
| 13 | `9f7bb969` | `9f7bb969` | 0 | footer-1c: the footer wordmark links home (Dominic, 30 … |
| 14 | `356b1c5c` | `356b1c5c` | 0 | footer-1c: the landingNav catalog import on a line of i… |
| 15 | `ca728211` | `ca728211` | 0 | footer-1c: the harnesses — scripts/_lp-footer-1.cjs: as… |
| 16 | `de650ec7` | `de650ec7` | 0 | next-upgrade-1: Next.js 16.1.6 → 16.4.6 (and eslint-con… |
| 17 | `bdb25636` | `bdb25636` | 0 | demo-kitchen-2: migration 20261153 — demo_sessions.foll… |
| 18 | `dfc8485e` | `358a1759` | 16 | demo-kitchen-2: the demo walkthrough shows the REAL kit… |
| 19 | `03a60fae` | `f8e735b5` | 0 | demo-kitchen-2: sweep fixes — de-CH writes 'Herzliche G… |
| 20 | `98eecf06` | `cdbe976f` | 0 | demo-kitchen-2: harness re-pins found by the sweep, eac… |
| 21 | `c90edf5a` | `f45aae69` | 0 | footer-mobile-1: the phone footer to Dominic's phone de… |
| 22 | `4a4f8276` | `5c4feb5a` | 0 | footer-mobile-1: the harnesses — scripts/_lp-footer-1.c… |
| 23 | `954b92a2` | `47d4fb2c` | 30 | demo-kitchen-3: the demo lands on the REAL operator das… |
| 24 | `9fb60475` | `275dbbbe` | 0 | demo-kitchen-3: the dashboard keeps its own token line … |
| 25 | `447b2b84` | `60c39da7` | 0 | demo-kitchen-3: france-notes-1 also sets aside footer-m… |
| 26 | `0b16db1d` | `20ee00bd` | 0 | demo-kitchen-4: migration 20261154 — contact_messages.d… |
| 27 | `50c07352` | `ca60b6cb` | 0 | demo-kitchen-4: the scaled-back demo wording (Dominic, … |
| 28 | `12531ba8` | `bec26891` | 0 | manual-v16-45: reference manual V16.44 → V16.45 — the "… |
| 29 | `e2957dbb` | `d4f89785` | 36 | demo-kitchen-4: Admin › Trucks' Created 6.5rem and Coun… |
| 30 | `7c1e2ed2` | `3a5f4799` | 0 | demo-kitchen-4: sweep fixes — de-CH writes the guide wi… |
| 31 | `449a5ad0` | `4e9c5e08` | 0 | demo-kitchen-4: the two order keys it removed (order.cl… |
| 32 | `5d8319aa` | `975389cf` | 0 | demo-kitchen-4: the undo fixture regenerated for the de… |
| 33 | `d541c434` | `2086dc63` | 0 | manual-v16-46: reference manual V16.45 → V16.46 — the d… |
| 34 | `c301270d` | `e86630eb` | 0 | demo-privacy-1: the Privacy Policy's demo section says … |
| 35 | `f55733c0` | `91b8a3f4` | 0 | demo-privacy-1: report (docs/demo-privacy-1-report.md)… |
| 36 | `108175cf` | `a9af29a9` | 0 | manual-v16-47: reference manual V16.46 → V16.47 — the a… |
| 37 | `88411304` | `9ca6105a` | 0 | manual-v16-48: reference manual V16.47 → V16.48 — the l… |
| 38 | `2ddace85` | `4c18a02f` | 0 | manual-v16-49: reference manual V16.48 → V16.49 — the n… |
| 39 | `e4fb3a68` | `a60546b4` | 0 | manual-v16-50: reference manual V16.49 → V16.50 — the n… |
| 40 | `fd0cc313` | `c0597c4e` | 0 | manual-v16-51: reference manual V16.50 → V16.51 — the n… |
| 41 | `94cb3b58` | `74f95f7c` | 0 | demo-v3-1: migration 20261155 — demo_sessions.device ('… |
| 42 | `002c55a9` | `8168f6e9` | 0 | mondo-account-2: migration 20261156 — Pizza Pasta Mondo… |
| 43 | `e05c7cee` | `19b12532` | 746 | manual-v16-52: reference manual V16.51 → V16.52 — the w… |
| 44 | `f2e5878d` | `e5223af8` | 0 | menu-import-pages-1: migration 20261157 — the test demo… |
| 45 | `1decb509` | `3b543600` | 0 | emails-i18n-1: migration 20261158 — public.operator_wel… |
| 46 | `2ff66485` | `ed67c2b3` | 0 | partner-code-admin-1: migration 20261159 — Admin can at… |
| 47 | `9a503dce` | `2a29e132` | 0 | manual-v16-53: ignore .claude/ (Claude Code local setti… |
| 48 | `ef3e9552` | `dd20faf9` | 0 | plan-features-1: migrations 20261160, 20261161 and 2026… |
| 49 | `ce948820` | `ff956c91` | 338 | brand-logo-2: the HatchGrab logo in #F26B1D everywhere,… |
| 50 | `6d370b95` | `63b604f4` | 79 | emails-i18n-1 (1, 1b–1f): every user email in the reade… |
| 51 | `426fa29d` | `0b09c804` | 22 | partner-code-admin-1: Admin › Trucks › Edit › Partner c… |
| 52 | `e2528691` | `8f194475` | 96 | menu-import-pages-1: menu import takes up to three page… |
| 53 | `1f56a2c6` | `eadf3317` | 0 | plan-features-1 (1, 1b): ticket printing and branded QR… |
| 54 | `208be3c8` | `692dc8b0` | 0 | batch-2 product work: the new landing page (hero, captu… |
| 55 | `ce0c0a2e` | `91362413` | 0 | batch-2 translations: messages/<locale>.json and their … |
| 56 | `2c37e2fa` | `149b46d3` | 0 | batch-2 check scripts and screenshot harnesses, re-pinn… |
| 57 | `d4945ed6` | `487c4e5b` | 0 | batch-2 reports (screenshots left out — commit-slim-1):… |
| 58 | `f34dc584` | `834d2dfd` | 0 | manual-v16-53: reference manual V16.52 → V16.53 — the w… |
| 59 | `2ed50c70` | `5aa17213` | 0 | commit-slim-1: screenshots out of git. .gitignore now i… |

---

## Undo (only if Dominic asks)

**To put `batch-2` back exactly as it was before this round** (`2ed50c70`; the working tree is unaffected because the trees are identical):

```
git update-ref refs/heads/batch-2 2ed50c70
git reset
```

**To go back to before commit-slim-1 altogether:** see the Undo section of `docs/commit-slim-1-report.md` (`fc274be9`, and the screenshots in `~/.Trash/docs-screenshots-commit-slim-1`).

**Once you're happy, to drop the backup ref** (not needed; it just keeps the old objects alive):

```
git update-ref -d refs/original/refs/heads/batch-2
```
