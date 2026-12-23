# terms-version: report

23 December 2026 · branch `batch-2` · **committed (`4456cde7`), not pushed, not deployed** · no migration, no data change, no SQL run

## 1. Summary

`TERMS_VERSION` in `lib/legal.ts` moved from '2026-12-16' to **'2026-12-23'**, which matches the Privacy Policy's 23 December update (privacy-country). The value is only written: it is recorded as `operators.terms_version` at signup (`app/api/signup/route.ts`) and is never read or compared. **No existing truck is asked to accept anything again.** No legal document, date or other value changed. The manual moves to V17.15.

The brief arrived intact (nothing garbled), and no instruction in it contradicted another.

## 2. The change

```diff
- export const TERMS_VERSION = '2026-12-16'
+ export const TERMS_VERSION = '2026-12-23'
```

**One judgement call to flag:** the constant's doc comment begins "the latest of them; 16 December 2026 since … (delivery-2)". Left alone, it would describe the old value. So I added one clause at its head, the way every earlier move did:

> the latest of them; 23 December 2026 since the Privacy Policy names country detection, the demo reminder and 14 days with an email (privacy-country; moved by terms-version), 16 December 2026 before that, since …

This is a comment only, with no effect at runtime. If "nothing else changes" was meant to cover comments too, revert just that clause.

## 3. Checks

**The harness that pins the value directly:**
- `scripts/delivery-2.cjs` expected `TERMS_VERSION 2026-12-16`.
- It now reads the expected value from the new named module ('2026-12-23' once it has landed). Result: **75/75**.

**The harnesses that pin older values through the chain:** these take `lib/legal.ts` back to older bytes through the `_named-*` chain, so the chain needed a new link:
- **New module:** `scripts/_named-terms-version.cjs`, with its pairs in `scripts/fixtures/terms-version-edits.json` (2 pairs).
  - Undoing it gives back `lib/legal.ts` as at 74e7284e, byte for byte.
  - Through the full privacy-country chain, it gives back `lib/legal.ts` as at 28df456d, byte for byte.
- **Chained first** by `scripts/_named-privacy-country.cjs`.
- **Forwarded** by `scripts/_named-delivery-2.cjs`, whose `TERMS_VERSION` export is now `['2026-12-15', '2026-12-23']` once landed. The older links that forward it inherit this.

I ran these one at a time, with no dev server or browser, and compared each with its result from before this change:

| Harness | Before | After |
|---|---|---|
| `delivery-2` | 75/75 | 75/75 (re-pinned; only the label changed) |
| `anz-terms` | 31/0 | 31/0 |
| `canada-2` | 29/4 | 29/4 (same lines) |
| `delivery-1` | 104/104 | 104/104 |
| `france-privacy-1` | 47/0 | 47/0 |
| `ireland-3` | 23/0 | 23/0 |
| `privacy-processors-1` | 9/0 | 9/0 |
| `tidy-1` | 89/1 | 89/1 (same lines) |
| `us-legal-draft` | 35/1 | 35/1 (same lines) |
| `world-countries-2` | 43/4 | 43/4 (same lines) |
| `world-countries-3` | 12/0 | 12/0 |
| `europe-settings` | 63/4 | 63/4 (same lines) |
| `france-1` | 59/15 | 59/15 (same lines) |
| `legal-languages-1` | 211/197 | 211/197 (same lines; the 197 are page renders that need a server) |
| `legal-follow-ups` | 31/3 | 31/3 (same lines) |

**Not run:** contact-1, paperwork-1 and till-pack-5-6, which read env files or a database.

**Cleanup:** the delivery-1 run rewrites its own `docs/delivery-1/card-dashboard.html`, and I restored that file. Nothing was left running.

## 4. Manual and commit

- **Reference manual V17.15:** a new changelog entry, plus the header and the Open items heading.
- **Commit `4456cde7`**, which contains:
  - `lib/legal.ts`;
  - `scripts/_named-terms-version.cjs` and `scripts/fixtures/terms-version-edits.json`;
  - `scripts/_named-privacy-country.cjs`, `scripts/_named-delivery-2.cjs` and `scripts/delivery-2.cjs`;
  - `docs/reference-manual.md`.
- **This report** is committed next.
- **Not pushed.** The unrelated `docs/demo-origin-report.md` and `docs/gemini-claims-check-report.md` are still untracked.

## Undo (only if Dominic asks)

`git revert 4456cde7`. There is no migration or data to undo. Trucks that sign up before the revert keep '2026-12-23' in `operators.terms_version`.
