# commit-slim-1 — report

15 December 2026 · branch `batch-2` · nothing pushed, merged or deployed · no SQL run (not even read-only) · dev server not restarted

**In short:**
- 3,102 screenshots older than 7 days went to the Trash (490.1 MB). The rest stay on disk.
- Commit 11 was rewritten without its 1,133 images, and commit 12 was replayed on top.
- One final commit ignores and untracks every docs/ image except 34 harness reference images.
- This round's new git objects dropped from **301.1 MiB to 103.4 MiB**.
- ⚠️ The earlier "about 700 MiB" was wrong: it counted every loose object in `.git`, not this round. The real "before" was 301.1 MiB.
- `git status` is clean.

---

## 0. Step 0 — checks

- `batch-2` has **no upstream** (`git rev-parse batch-2@{u}` → "no upstream configured").
- `git ls-remote --heads origin batch-2` returned nothing: the branch has never been pushed.
- `git status` was clean at `fc274be9`. **No stop.**

---

## 1. Images under docs/ that code reads as inputs — kept where they are

I searched every tracked code file outside docs/ (2,241 files: app, components, lib, scripts, workflows, configs) for docs/ paths. Then I followed every image read: `readFileSync`, `PNG.sync.read`, `sharp`, `setInputFiles`, `sips`, `readdirSync` and data-URI builders.

- **App and build: nothing reads an image from docs/.**
  - `components/admin/FaqTab.tsx` and `components/manage/PaperworkTab.tsx` only mention a docs/ mockup in a comment.
  - The same is true of `app/(app)/contact/contact-form.css` and `app/(public)/(site)/faq/faq.css`.
  - `tsconfig.json` excludes docs/.
  - The `/docs/(.*)` rule in vercel.json is a URL route, not this folder.
  - `scripts/till-source-archive.cjs` reads `docs/till/`, but that folder holds only .md files.
- **Test harnesses that read docs/ images as inputs** (pixel comparisons against a reference). **34 files, 26.7 MB, all kept and still tracked:**

| Kept image(s) | Read by |
|---|---|
| `docs/landing-preview-1/fidelity-live-1440-chromium.png`, `…-390-chromium.png` (2) | landing-hero-1/2/3/4, landing-capture-1, landing-page-2/3/4/5/6/7/8/9, landing-ordering-1, site-look-1 `-screens.cjs` |
| `docs/site-look-1/baseline/*.png` (32) | site-look-1-screens, site-look-2-screens, landing-page-10-screens, landing-i18n-2-check (`BASE_SL1`) |

Not inputs:
- Every other image read by a harness is one it wrote in the same run: badges-manual-1, landing-preview-1, landing-page-4's `pLive`, us-polish-batch and the like.
- Some harnesses read their inputs from outside docs/: `~/Downloads` (menu-import-pages-1-live, landing-page-13 refs), `public/` or the temp folder (landing-page-10 and landing-i18n-2 `BASE1`).

---

## 2. Screenshots moved to the Trash

**Cut-off:** last modified before **8 Dec 2026, 17:46** (7 days before the run). The date used is the file's modified time.

| | Files | Size |
|---|---|---|
| **Moved to Trash** | **3,102** | **490.1 MB** |
| Kept: last 7 days | 2,138 | 441.9 MB |
| Kept: harness inputs (§1) | 34 | 26.7 MB |
| **Kept in total** | **2,172** | **468.6 MB** |

- **Where they are:** `~/.Trash/docs-screenshots-commit-slim-1/docs/<folder>/…`. Every file keeps its original folder path.
- **How:** moved with a rename, not `rm`. All 3,102 were checked at their new place and gone from the old one.
- **"Put Back" will not work.** Finder's "Put Back" only works for items Finder itself trashed. To restore, drag the folder back, or see Undo.
- **72 docs/ folders were left empty** by the move and were removed with `rmdir`, which only removes empty folders.
- **Report links:** reports that link to trashed screenshots now show a broken image until the files are put back.

---

## 3. .gitignore and untracking

Added to `.gitignore`:

```
docs/**/*.[pP][nN][gG]
docs/**/*.[jJ][pP][gG]
docs/**/*.[jJ][pP][eE][gG]
docs/**/*.[wW][eE][bB][pP]
docs/**/*.[gG][iI][fF]
!docs/landing-preview-1/fidelity-live-1440-chromium.png
!docs/landing-preview-1/fidelity-live-390-chromium.png
!docs/site-look-1/baseline/*.png
```

- **Untracked:** 3,548 docs/ images, with `git rm --cached` only. Recent ones stay on disk; old ones are in the Trash.
- **Not rewritten:** older history and `main`.
- **Checked:** `git check-ignore` confirms that a new `docs/…/x.PNG` is ignored and that the baseline images are not.

---

## 4. The rewrite and the new commits

- Commit 11 (`7ecc53ad`) was rebuilt without its 1,133 images. Its message now says the screenshots were left out.
- Commit 12 (`fc274be9`, manual V16.53) was replayed on top with its own message, author and date. Its files are identical apart from those images.
- This was done with git plumbing (read-tree / commit-tree / update-ref). The working tree was never checked out or touched.
- Commits 1–10 are unchanged.

| # | Commit | What |
|---|---|---|
| 1–10 | `9a503dce` `ef3e9552` `ce948820` `6d370b95` `426fa29d` `e2528691` `1f56a2c6` `208be3c8` `ce0c0a2e` `2c37e2fa` | unchanged |
| 11 | **`d4945ed6`** (was `7ecc53ad`) | reports without screenshots |
| 12 | **`f34dc584`** (was `fc274be9`) | manual V16.53 and its report, replayed |
| 13 | *this commit* | .gitignore, the 3,548 untracked images, the 34 kept images re-added, and this report |

- **The 34 kept images were in commit 11.** "Commit 11 carries no images" removed them there, so commit 13 adds them back; they are the .gitignore exceptions and harnesses need them.
- **This report is in commit 13**, so `git status` can be clean. That is the same approach as manual-v16-53. Commit 13's hash is given in chat.
- **A committed report now has stale hashes:** `docs/manual-v16-53-report.md` (in commit 12) still names `7ecc53ad` and "about 700 MiB". The table above is the correction.

---

## 5. Sizes

Git objects that are new compared with the starting point (disk = compressed size in `.git`):

| | Before | After |
|---|---|---|
| **This round** (`2ff66485..`) | 3,324 objects, **301.1 MiB** | 2,474 objects, **103.4 MiB** |
| **Everything a push of `batch-2` would send** (`origin/main..`) | 6,098 objects, 440.9 MiB | 5,248 objects, **243.2 MiB** |

Largest 5 files added in this round, all still in it:

| Size | File |
|---|---|
| 4.57 MB | `docs/site-look-1/baseline/country-terms-1440.png` (kept harness input) |
| 4.32 MB | `docs/reference-manual.md` |
| 4.00 MB | `docs/site-look-1/baseline/country-terms-390.png` (kept) |
| 2.27 MB | `docs/site-look-1/baseline/de-terms-1440.png` (kept) |
| 2.01 MB | `docs/site-look-1/baseline/de-terms-390.png` (kept) |

**What still carries images in the unpushed history:**
- **Commits 3–6 of this round** (my mistake in the manual-v16-53 report, which said only commit 11 would need to change):
  - brand-logo-2 `ce948820`: 338 images, 27.2 MiB;
  - emails-i18n-1 `6d370b95`: 79 images, 9.0 MiB;
  - partner-code-admin-1 `426fa29d`: 22 images, 2.7 MiB;
  - menu-import-pages-1 `e2528691`: 96 images, 16.2 MiB.
  - In total: **535 images, about 55 MiB**.
  - Your brief named only commit 11, so I left them in. They are no longer tracked from commit 13 on.
  - They are unpushed, so they can still be stripped the same way if you want: see Q1.
- **The 46 older unpushed `batch-2` commits** (before this round): 828 images, about 79 MiB. Left alone as "older history".
- **The local `.git` folder has not shrunk yet.** The old commits `7ecc53ad` and `fc274be9` stay reachable through the reflog (that is what makes Undo possible). I did not run `git gc` or prune. A push sends only the new history.

---

## 6. Flags and questions

1. **Garbled spans:** none.
2. **Contradictions:** none that needed a stop.
   - "Commit 11 carries no images" and "keep the step-1 images tracked" were reconciled by re-adding the 34 in the final commit (§4).
   - The report-in-final-commit choice is the same as last time.
3. **Small slip:** one throw-away command named a temporary file in `/tmp`. Nothing was written to it and it was removed at once. No project or Trash file was involved.

**Q1.** Do you want commits 3–6 rewritten the same way, so the images in brand-logo-2, emails-i18n-1, partner-code-admin-1 and menu-import-pages-1 (535 images, about 55 MiB) are left out of the push too?

---

## Undo (only if Dominic asks)

**To put the old commits back exactly as they were** (`fc274be9`, with the images in commit 11):

```
git update-ref refs/heads/batch-2 fc274be9
git reset
```

With the screenshots still in the Trash, `git status` would then show those files as deleted until they are moved back.

**To move all 3,102 screenshots back into docs/** (the Trash folder mirrors the paths):

```
cd ~/dev/village-foodie
rsync -a --remove-source-files ~/.Trash/docs-screenshots-commit-slim-1/docs/ docs/
```
