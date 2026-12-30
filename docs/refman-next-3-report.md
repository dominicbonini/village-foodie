# refman-next-3 — reference manual V17.28 → V17.29

*30 December 2026 · branch `batch-2` · commit `dd141975` (manual) · local main fast-forwarded · **docs only: not pushed, not deployed**
(a docs-only push rebuilds production, so it goes with the next deploy) · no code, no migration, no SQL.*

Nothing in the brief was garbled and nothing contradicted itself, so there was nothing to stop for. One judgement call is listed in §4.

## 1. Version

- The running header and the front matter now read **V17.29** ("Version 17.29").
- The Open items header now reads "(V17.29, 30 December 2026)".
- The changelog has a new entry, **"V17.29 — 30 December 2026"**, above V17.28.

## 2. What was recorded

**QR codes (qr-crisp-1, `9f5614d7`, on `batch-2`, not deployed).**
- **Where:** the existing section **# 4 › "Branded QR code"** gained a subsection, "How every logo QR code is drawn". It updates that
  section; nothing was added elsewhere, and the manual had no qr-crisp-1 text before.
- **What it records:**
  - the dashboard's full-screen code drawn as an SVG, with the original logo embedded (over 2 MB or 2048 px → redrawn once at 1024 px);
  - the Settings poster download as a **2000 × 2008 PNG**, and why not SVG: many of the apps it goes to won't open an SVG, an SVG
    poster still carries the logo as a raster image, its text lines depend on Arial being installed, and 2000 px is ~250–300 dpi
    on A5/A4;
  - the private-link code at **1200 px**;
  - the Settings previews at **192 px**, with the "not printable" rule kept;
  - logos fitted inside the plate in their own proportions (`fitInside`);
  - **stored logos are never shrunk on upload — keep it that way**;
  - **`jsqr` 1.4.0 as an exact, dev-only dependency** for `scripts/qr-crisp-1.cjs`;
  - the WebKit `blob:` fallback, and the full-screen SVG's size.
- **Checked against the code:** every name cited exists (`generateQRWithLogoSVG`, `fitInside`, `qrCentrePlate`,
  `QR_POSTER_PRINT_SCALE`, `posterLogoRect`, `PREVIEW_PX` 192, the private link's 1200 px, `jsqr` in package.json, the harness
  registration).
- **Stale sizes:** no other passage of the manual still gives the old QR sizes (500 × 502, 600 px, 128 px).

**No separate Vercel projects, no other hosting.** V17.28 did not say this, so it is now in # 49, "Vercel dashboard settings and
hosting":
- about **$0.50 a month** saved, against weeks of work and risk to routing on the one domain, sign-in and cookies, custom truck
  domains and SEO (vercel-usage-1 §8);
- revisit only if the bill changes a lot.

**🔴 STANDING RULE — VERCEL COST** (new, in # 49 after the standing rules for Claude's prompts). New features avoid, where a cheaper
option exists:
- needless cache writes;
- wide revalidation (the narrowest tag; a new tag rather than joining one every page carries);
- big inline assets in pages;
- per-request logging;
- polling.

**Every report states the feature's Vercel cost effect.** That line was also added to the standing rules for Claude's prompts.

**Your dashboard settings** (in the same new # 49 subsection):
- **Observability Plus off:** logs are kept 1 day instead of 30 and alerts stop. Switch it on for a few days when investigating.
- **Deployment retention:** previews 1 week, production 1 month.
- **A $30 spend alert, with no pausing.**
- **The cost fixes go out with the next real release, not on their own.** This is also written into Open item 202.

**The extra release step, now approved.** # 49's release rule step 3 (after the `--no-revalidate` migrations, refresh any printed tags
once, before the warm-up) was already there from V17.28. It is now marked "added by vercel-usage-2; **approved by Dominic, V17.29**".
The Open items' "next deploy's order" line already includes it.

**Also:**
- The V17.27 deploy posture in # 49 gained one line listing what has been built since on `batch-2` (qr-crisp-1, vercel-usage-1 and
  -2, the V17.28 and V17.29 manuals). The posture's statement that production is at `0528f49d` stays true.
- Nothing from V17.28 or the release rule was repeated.

## 3. Open items

**Added:**
- **204** — watch the next Vercel billing cycle (from **13 January 2027**) against the ~**$8–10 a month** estimate. If it is well
  above, look at Usage by charge before changing anything.
- **205** — the delivery driver role, being reviewed in a separate chat. Nothing built or decided here.
- **206** — `scripts/landing-i18n-2-check.cjs` timed out in vercel-usage-2 (cut off at 10 minutes after 82 passes, with
  `INVALID_MESSAGE` errors in copy those rounds didn't touch). It was not judged. Run it alone with a longer limit, compare with HEAD,
  then fix or retire it.

**Closed or partly closed:**
- **203** (Vercel dashboard settings): closed as decided. Your settings are recorded and nothing is left for Claude.
- **35** (old Vercel cost item), partly:
  - the spend-alert option is decided ($30, notifications only);
  - the V16.44 Observability decision is decided (Plus off);
  - "Vercel → Usage after a week" is replaced by item 204;
  - **left in 35:** only the Ignored Build Step for docs-only pushes.

**Updated, still open:**
- **202** (the vercel-usage-1/-2 fixes): goes out with the next real release, not on its own.

**Nothing else to close:** the open items had no entry for the QR blur, so qr-crisp-1 closes nothing. It is built and waits for the
next deploy with the rest of `batch-2`.

## 4. One judgement call

**Item 203 closed although the settings aren't confirmed.** Your brief says "Dashboard settings I'm making", so I closed 203 as
decided, with your exact settings recorded. I did not keep it open until they are confirmed. If you'd rather it stays open until
you've set them, say so and I'll reopen it.

## 5. Vercel cost effect (per the new rule)

None. This is a documentation change; it ships with the next real deploy and adds no build of its own.

## 6. Checks and housekeeping

- **How the manual was handled:** read and edited in sections only, never whole.
- **Edits:** each one was a unique-match replacement (it fails if the text isn't found exactly once).
- **The diff:** only `docs/reference-manual.md` changed, +104 / −11 lines.
- **Nothing else run:** no browser, dev server, build, migration or SQL. No `.env` file was opened.
- **caffeinate** was started for this brief and stopped at the end.

## Undo (only if Dominic asks)

`git revert dd141975` (and this report's commit) on batch-2. There is no database change.
