# privacy-country — report

23 December 2026 · branch `batch-2` · **committed, not pushed, not deployed** · no migration, no data change

## 1. Summary

The Privacy Policy now covers four things:
- how we pick the country to show (the IP country, the device time zone and the `hg_ipc` session cookie);
- the country records kept when someone builds a demo or signs up, and how long they are kept;
- the one reminder email before a demo is deleted;
- "14 days if you give us your email address".

This is done in English and in the 54 language bases an enabled country uses. Last updated and `PRIVACY_UPDATED` are now 23 December 2026. Manual V17.14. Commits: `16d354d7` (policy and harnesses) and `e778ae40` (manual).

**Flag:** the brief began with a stray "\" before "Workstream". It is harmless, and I read past it. Nothing else in the brief was garbled or contradictory.

## 2. The stop and your decisions

I stopped before editing anything because three sentences in item 3 would have been untrue or misleading:
1. **The cookie.** The approved sentence said a cookie is kept when "they" (the connection *or* the time zone) point elsewhere. In fact `hg_ipc` is set only when the IP country differs from the page's country, and the time zone is never stored.
2. **The records.** "we record which country your visit seems to come from" understated what is kept. `country_signals` stores the raw time zone name, the raw browser language tag, the page's country, any chosen country and the country used.
3. **The IP.** "We don't store your IP address" read as a blanket promise, but section 5 collects IP addresses and the contact form keeps a scrambled one.

**Your answers:** Q1 A, Q2 A, Q3 A, and section 11 is "not material — no notice". The approved wordings are applied exactly as offered.

## 3. The English changes (`content/legal/privacy-policy.md`)

| Where | Before | After |
|---|---|---|
| Date line | `**Last updated:** 16 December 2026` | `**Last updated:** 23 December 2026` |
| Section 5, a new paragraph after Cookies | — | **Showing the right country.** To show you the right prices and currency, we use the country your connection appears to come from and your device's time zone. If your connection points to a different country from the page you're on, we keep that country code in a cookie until you close your browser. When you build a demo or sign up, we record the countries involved (the page you were on, where your connection seems to come from, any country you chose and the one we used), your device's time zone and your browser's language setting. We don't keep your IP address in these records. |
| Section 5, after "You can try the demo without giving us your email address…" | — | If you give us your email address, we also send you one reminder before your demo is deleted. |
| Section 5, demo deletion | …7 days after you build it, or 14 days if you ask us to keep it. | …7 days after you build it, or 14 days if you give us your email address. |
| Section 7, Demo data | 7 days, or 14 days if you ask us to keep your demo; … | 7 days, or 14 days if you give us your email address; … |
| Section 7, a new bullet after Demo data | — | **Country records from demos and sign-ups:** deleted with the demo; for sign-ups, after 12 months. |

Code: `lib/legal.ts` `PRIVACY_UPDATED = '23 December 2026'` (was '16 December 2026').

**`TERMS_VERSION` left at '2026-12-16'.** The brief named only the two dates. Earlier rounds usually moved it along with a privacy change, but not every round did. It is write-only (recorded at signup; nobody is asked to accept again). If you want it moved to '2026-12-23', it is a one-line change.

Nothing outside `content/legal` used the old "ask us to keep" wording (I searched the code and messages).

## 4. Fact check against the code

Every sentence was checked against the code. All are true as applied:
- **IP country and time zone:** `proxy.ts` gives the IP country, and the strip and the signup guess use the device zone (`lib/timezone-country.ts`).
- **Cookie:** `hg_ipc` is a session cookie, set by `proxy.ts` only when the IP country ≠ the page's country, and cleared when they match. The time zone is never stored. The 90-day dismissal cookie `hg_locbar` was already covered by "remembering your preferences".
- **Records:** `country_signals` stores page_country, ip_country, chosen_country, device_timezone, timezone_country, accept_language (first entry), guessed_country, changed_country, country_used and demo_id. **There is no IP column.**
- **Retention:** demo rows cascade with the truck; signup rows are purged after 12 months by the hourly demo-cleanup cron.
- **Reminder:** `lib/demo-expiry-reminder.ts` sends one email, 72 h before `expires_at`, to landing demos that have `visitor_email` and are not claimed.
- **14 days:** both email boxes (the pop-up `/api/demo/save-email` and "Email me the link" `/api/demo/walkthrough`) call `saveDemoEmail`, which gives 14 days.

Notes. None of these makes a sentence untrue, so I changed nothing for them:
- A demo whose menu has no active dish gets no reminder.
- The 14 days count from when the email is given. Return visits also extend a demo (`touchDemoSession`), so "after you build it" was already approximate before this round.
- The Questions form (`/api/demo/question`) neither extends the demo nor sets `visitor_email`. This matches the existing sentence: a question is kept like a contact-form message.
- `guessed_country` and `changed_country` are not named in the Q2 A wording. Both are worked out from data the sentence already lists, so the sentence stays true. If you want them named, add something like "and whether you changed the country we suggested".
- "We don't keep your IP address in these records" is limited to these records, so it does not contradict section 5.

## 5. Translations

- **54 language bases translated:** the same edits, in each policy's own terms.
- **Each translation was checked** with `scripts/_legal-translations.cjs`: headings, section numbers, bullet counts, tables, links, numbers and names.
- **Each source stamp was moved**, and the page shows the English date.
- **Two fixes made before stamping:** a wrong Mongolian word ("заавал" → "заасан бол") and an Estonian typo.
- **The 5 unused bases were left untouched:** fil-PH, hi-IN, ur-PK, ta-LK and vi-VN. That is the standing rule since france-privacy-1: no enabled country uses them, no page serves them, and they were already stale before this round.
- **The "59" count:** your go-ahead said "all 59 translations", but that was my miscount in the question. There are 59 bases, and 54 of them are served.
- **SQL check:** I re-checked that no enabled country uses one of the 5 unused bases (the query is in §6; it returned no rows).
- **If you want the 5 done:** they first need every earlier round too, because they still follow the English from before 24 November. I'll do them if you ask.

## 6. Checks (run one at a time; no dev server, no browser)

Before changing anything I ran legal-languages-1 for a baseline. I ran each other harness on a temporary HEAD checkout in the scratchpad (since removed) and then on the working tree.

| Harness | HEAD | Now | Notes |
|---|---|---|---|
| `legal-languages-1` | 211 / 197 | 211 / 197 | The same lines; only the rendered date in the labels changed. The 197 are page renders that need a server, as before |
| `_legal-translations.cjs` (each base) | — | 54 ✓ | The 5 unused bases are stale, as they were on HEAD |
| `legal-follow-ups` | 31 / 3 | 31 / 3 | The same 3 (card fee wording, email "Privacy" footer) |
| `delivery-2` | 75 / 75 | 74 → **75 / 75** | Its dates check pinned the Privacy date at 16 December; re-pinned (see below) |
| `anz-terms` | 31 / 0 | 31 / 0 | |
| `canada-2` | 29 / 4 | 29 / 4 | The same lines |
| `france-privacy-1` | 47 / 0 | 47 / 0 | |
| `france-privacy-2` | 36 / 0 | 36 / 0 | |
| `ireland-3` | 23 / 0 | 23 / 0 | |
| `privacy-processors-1` | 9 / 0 | 9 / 0 | |
| `seo-fixes` | 82 / 5 | 82 / 5 | Only labels changed: the sitemap lastmod now reads 23 December, and the page is longer |
| `tidy-1` | 89 / 1 | 89 / 1 | The same lines |
| `us-legal-draft` | 35 / 1 | 35 / 1 | Only labels changed: 49 paragraphs, 23 December |
| `world-countries-2` | 43 / 4 | 43 / 4 | The same lines |
| `world-countries-3` | 12 / 0 | 12 / 0 | |
| `delivery-1` | 104 / 104 | 104 / 104 | |
| `order-charges` | 273 / 15 | 273 / 15 | The same lines |
| `costs-accounts-1`, `cwv-2` | crash | crash | The same crash on HEAD and now, in the till-pack-2 chain at `app/api/dashboard/action/route.ts`. Not related to this change |

**Not run:**
- The harnesses that read env or databases: contact-1, demo-2, france-notes-1, paperwork-1, till-pack-5-6 and money-sweep-parity.
- The screenshot harnesses, which need a browser.

**Harness changes, following the chain convention:**
- **New:** `scripts/_named-privacy-country.cjs` and `scripts/fixtures/privacy-country-legal-edits.json`. The fixture covers 56 files in 276 pairs, and undoing them gives back 28df456d's bytes exactly (checked for every file).
- **Chained:** `_named-delivery-2.cjs` now takes privacy-country's edits back first. Once privacy-country has landed, its Privacy "after" dates are forwarded.
- **Re-pinned:** `delivery-2.cjs`'s dates check expects the Privacy Policy at 23 December and the Terms at 16 December.

**Cleanup:** the delivery-1 run rewrote `docs/delivery-1/card-dashboard.html` (its own output), and I restored it.

**SQL run** (one read-only query, Supabase MCP):

```sql
select country_code, locale from public.country_settings where enabled and (locale ilike 'hi%' or locale ilike 'ur%' or locale ilike 'fil%' or locale ilike 'ta%' or locale ilike 'vi%') order by 1;
```

It returned no rows.

## 7. Section 11 (item 8)

Section 11 says: "We will update this page when our practices change, and we will change the date at the top. If a change materially affects you, we will tell you directly."

So it promises direct notice only for **material** changes. You ruled this change not material, so no notice is sent. The date at the top has moved, as section 11 requires.

## 8. Manual and commits

- **Reference manual V17.14:**
  - open item 136 marked done;
  - the Country detection section notes the policy paragraph, with "if a field is added to `country_signals`, check that paragraph first";
  - a changelog entry.
- **Commits on `batch-2`, not pushed:**
  - `16d354d7`: policy, 54 translations, `lib/legal.ts` and harnesses;
  - `e778ae40`: manual;
  - this report is committed next.
- **Left out of the commits:** `docs/demo-origin-report.md` and `docs/gemini-claims-check-report.md` are unrelated and still untracked.
- **Nothing left running.** No server or browser was started, and the temporary worktree is removed.

## 9. Open points for you

1. `TERMS_VERSION`: leave it at '2026-12-16' (as now), or move it to '2026-12-23'?
2. The 5 unused bases: leave them as they are (standing rule), or bring them up to date?
3. Optional: name "whether you changed the country we suggested" in the records sentence.

## Undo (only if Dominic asks)

`git revert e778ae40 16d354d7` (the manual, then the policy). There is no migration and no data to undo.
