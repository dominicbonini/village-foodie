# release-batch-2 — report (STOPPED at gate 2.3, before any push)

23 December 2026 · branch `batch-2` · Step 1 done and committed (`c003e79c`, `14d02a65`) · **Steps 3 and 4 not started: nothing
pushed, nothing deployed, no migration run, the reference manual not updated.**

## 1. Where it stopped, and the decision needed

Gate 2.3 says: *"Any failure that doesn't also fail at origin/main → STOP."* Six of the 28 gate harnesses fail checks that pass at
origin/main (`f9c711fa`):
- demo-2, footer-1, messages-split, site-chrome-1, messages-keys-used and messages-parity;
- demo-email does not exist at origin/main; it now passes.

**None of them comes from this workstream's translations.** I re-ran each one at `f4a627c3`, batch-2 just before the
translations. demo-2, footer-1, messages-split and site-chrome-1 fail there with exactly the same lines. messages-parity's new
failures are all en-GB wording, and en-GB was not touched. keys-used's 5 failures are the 5 unused language bases the brief said
not to touch.

As far as I can tell they are stale pins or bookkeeping left behind by batch-2's own earlier workstreams, not behaviour that broke
(§4.3). But the gate's rule is plain, so I stopped.

**Q1. How should I go on?**
- **A.** Deploy as it is. Accept the §4.3 failures as known: all were on batch-2 before this workstream, and none changes what a
  visitor sees. I'd carry on from Step 3 and list them in the deploy record.
- **B.** Fix them first, then re-run the gates and deploy. That means:
  - re-pin demo-2 (the Privacy Policy wording), footer-1 (the Resources column and footer CSS) and site-chrome-1 (the
    `offlineApps` name);
  - register batch-2's new English in messages-parity;
  - for messages-split, add the per-file catalog imports;
  - for messages-keys-used, add the 12 used keys to the 5 unused bases. That touches them: English copies or translations, your
    choice.
- **C.** A, except check the messages-split catalog-import finding in a production build first (§4.3 c). It is the only one that
  could in principle show raw keys in production; I think it doesn't, but I couldn't prove it without a full build, which the
  memory rules forbid.

My recommendation is **A**. Every item in §4.3 has a known cause on batch-2, and the one that could matter (c) has the namespace
registered by another file in the same bundle. B is the tidy option and costs about an hour; it can also follow the deploy.

## 2. The brief

- Nothing in it was garbled, and no two instructions contradict each other.
- Gate 2.1 "git status clean": the tracked tree is clean. Two untracked files that aren't mine are present
  (`docs/demo-origin-report.md`, `docs/gemini-claims-check-report.md`). As before, I didn't commit or touch them. Untracked files
  aren't pushed, so I treated the tree as clean.
- The dev server: none was running, so I started one for the French check (Step 1.4) and stopped it after. Nothing is left
  running: no dev server, browser, harness or worktree.

## 3. Step 1 — the translations

### 3.1 What still showed English (open item 131)

I compared en-GB at origin/main with batch-2. It has 332 new keys and 1 changed key (`landingNew.hero.subtitle`, already
translated).
- **310 were already translated** in the 54 used bases: seo, guides, solution pages, product information, regular pitches, the
  footer, comparison, FAQ and `errorsManage.pitch_*`. A few equal the English on purpose, as format strings or cognates
  (`{item} ({plans})`, "Guides", "Standard", "Van", "Deals").
- **22 were missing from every base.** This is exactly open item 131:

| Namespace | Keys |
|---|---|
| `demoWalk` | `pricesBlank` |
| `landingNew.upload` | `emailAsk`, `emailOptional`, `emailHint`, `building`, `emailFinePrint`, `readyTitle`, `readyItems`, `readySee`, `openDemo`, `noSignup` |
| `demoExpiryReminder` | `subject`, `heading`, `body`, `button`, `noCard`, `openDemo`, `signoffName`, `signoffTeam` |
| `locationBanner` | `question`, `link`, `close` |

### 3.2 How they were translated

I did the 54 bases by hand in 8 small batches. Each batch was written to a scratch file and merged by a script that:
- puts every key right after its en-GB neighbour;
- adds an English back-translation to `docs/i18n/back/<locale>.json`;
- refuses a value that loses a placeholder.

The **5 unused bases** (fil-PH, hi-IN, ur-PK, ta-LK, vi-VN) are untouched.

Each language follows its own existing voice: tú, vous, Sie, Ön, Вы and so on, as in its demo and email words; the
`{date}` phrasing of its `demoSaveEmail.deletion`; and the plural categories of its `manageMenuImport.review.leftOut`.
- **Reused, so they stay consistent:**
  - `readyTitle` = the language's `demoLinkEmail.heading`;
  - `openDemo` = its `demoLinkEmail.button` + the arrow (← in Arabic and Hebrew);
  - `emailOptional` = "(" + its `order.optional` + ")", with full-width brackets in ja/zh;
  - `noCard` = its `demo.noCard` without `{sub}`;
  - `locationBanner.close` = its `demoUpload.close`;
  - the sign-off stays "Dominic" / "HatchGrab", as in every base's `demoFollowup`.
- **`locationBanner.question` ("In {country}?").** The script puts the country's plain (nominative) name into `{country}`.
  - Where "in" would change the name's form or need an article, I used a form that keeps the name as it is: French "Votre
    pays : {country} ?", German "Ihr Land: {country}?", Polish "Twój kraj: {country}?", Turkish "Ülkeniz: {country}?", and the same
    in it, pt, nl, the Slavic and Baltic languages, fi, et, hu, ro, el, he, ca and the Caucasus and Central Asian languages.
  - Where the name never changes, it stays a question: sv/da/nb "I {country}?", es "¿Estás en {country}?", ms/id "Di {country}?",
    ja "{country}からご覧ですか？", ko, zh, th, ar, sw, km, lo.
  - Armenian is a label without a question mark ("Ձեր երկիրը՝ {country}").
- **Regional overrides, following each file's existing words:**
  - es-MX: menú;
  - es-CL and es-PE: back to carta, because they read es-MX;
  - es-AR, es-PY and es-UY: voseo ("Mirá", "Empezá", "abrí");
  - pt-AO: o seu menu;
  - de-CH: "Schliessen".
- messages/ns and lib/i18n/catalog were regenerated by `split-messages`, and `--check` passes (133 namespaces).
- **No live key changed;** only new keys were added. en-GB is unchanged.

### 3.3 Checks, one at a time

| Check | Result |
|---|---|
| `split-messages --check` | ✓ |
| `messages-parity` | 101 failed (origin/main: 43). The new ones are English-provenance lines only (§4.3 f), none from the translations |
| `messages-keys-used` | 56 passed, 5 failed: the 5 unused bases lack 12 used keys (origin/main: 61/0, §4.3 e) |
| `translation-check` (54 bases) | 31 exit 0. 23 exit 1, all on 67 regularPitches ICU lines from repeat-events: `{n, plural, …}` where English has a plain `{n}`, `=1` instead of `one`, and ro-RO without `few`. **None of the 22 new keys is flagged.** Every call passes a number, so they format correctly at runtime |
| `demo-email` | Re-pinned (`14d02a65`). Its "no other language hand-edited" check now reads "the 54 used bases carry the words, the 5 unused none, regional files only their overrides": 60/60 |

### 3.4 The French page on localhost (one country, one browser, closed after)

`/fr` at 1280 with the device time zone Pacific/Noumea. A one-off script in the scratchpad (not committed) checked it: **16/16**.
- The strip reads **"Votre pays : Nouvelle-Calédonie ?"** and **"Voir les prix locaux →"**, links to `/nc`, and its × is labelled
  "Fermer". I checked the screenshot.
- The upload pop-up, through "See sample menu" (the sample pizza menu: no AI, no email):
  - while building: "Où devons-nous envoyer le lien de votre démo ?", "(facultatif)", "Revenez à votre démo quand vous voulez.",
    "Création de votre démo…" and the small print;
  - ready: "Votre démo est prête", "10 articles ajoutés", "Découvrez votre page de commande et votre écran cuisine.", "Ouvrir ma
    démo →", "Sans inscription".
- No English is left.

That built one demo truck, `demo-q42d30jqp8j9c55pc1sp9g7cbf` (slug `demo-y8nzwgyy530n0vgw8x59f8118w`). It was deleted straight
after with the guarded delete in `scripts/_admin-access-refresh-live.cjs`: the id must start with `demo-` and be this run's
unclaimed landing demo created today. The delete uses `deleteDemoMenuFiles` + `deleteTruckCascade` (supabase-js) and removed 0
stored files. The SQL:

```sql
select t.id, t.slug, t.name, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = $1 and t.id like 'demo-%'
```

```sql
select t.id, t.slug, t.dashboard_token, t.name, s.created_at, s.claimed_by_operator_id is null as unclaimed, s.discovery_truck_id is null as landing from public.trucks t join public.demo_sessions s on s.truck_id = t.id where t.slug = $1 and t.id like 'demo-%'
```

```sql
delete from public.demo_events where demo_id = $1 and demo_id like 'demo-%'
```

That deleted 2 rows.

```sql
select (select count(*) from public.trucks where id = $1)::int as trucks, (select count(*) from public.demo_sessions where truck_id = $1)::int as sessions, (select count(*) from public.country_signals where truck_id = $1)::int as signals, (select count(*) from public.demo_events where demo_id = $1)::int as events
```

It returned 0 / 0 / 0 / 0. No other SQL was run. The Supabase MCP was not used.

## 4. Step 2 — the gates

### 4.1 Gate 1: status and commits

The tracked tree is clean (see §2). **47 commits on batch-2 are not on origin/main**, newest first:
- 2 release-batch-2;
- 3 admin-access-refresh;
- 2 terms-version;
- 3 privacy-country;
- 3 country-detection-fixes;
- 4 country-detection;
- 4 demo-email-fixes;
- 5 demo-email;
- 3 demo-currency;
- 3 website-content-v3;
- 6 repeat-events (including step 0);
- 3 seo-wording-2;
- 3 seo-wording;
- `73db03cb` site-accuracy-fixes;
- `63510a27` the manual V17.3 deploy record.

Local main is `63510a27`, 1 ahead of origin/main. batch-2 is `14d02a65`.

The migrations in this batch were all applied when they were built: 20261176, 20261177, 20261179, 20261180, 20261181 and
20261182. Only **20261178** waits for after the deploy (Step 4.1).

### 4.2 Gate 2: ancestry

- main is an ancestor of batch-2, and so is origin/main, so a fast-forward is possible.
- **origin/main has 0 commits that aren't on batch-2.** ✓

### 4.3 Gate 3: the key harnesses, one at a time

These 28 listed harnesses cover the demo, the location strip, signup, legal, the landing and its pages, regular pitches and i18n.
I ran each on batch-2, then each failing one alone at origin/main (a worktree) and at `f4a627c3` (batch-2 before the
translations). Failing lines were compared by check name; legal-languages-1 and seo-geo-2 differ only in the date or hash they
quote.

**Pass:**

| Harness | Result |
|---|---|
| demo-claim-2 | ✓ |
| demo-currency | 53/53 |
| country-detection | 75/75 |
| anz-terms | ✓ |
| privacy-processors-1 | ✓ |
| france-privacy-1 | ✓ |
| france-privacy-2 | ✓ |
| delivery-2 | 75/75 |
| repeat-events | 61/61 |
| website-content-v3 | 43/43 |
| seo-wording | 28/28 |
| seo-wording-2 | 43/43 |
| site-accuracy-fixes | 20/20 |
| emails-i18n-1 | 510/510 |
| demo-email | 60/60 after the re-pin |

**Fail, but the same checks also fail at origin/main (not new):**

| Harness | batch-2 | origin/main |
|---|---|---|
| signup-country | 61/63 | 61/63 |
| legal-follow-ups | 31/3 | 31/3 |
| legal-languages-1 | 211/197, the same checks pinned to "16 décembre" | the same |
| us-legal-draft | 35/1 | 35/1 |
| seo-geo-2 | 77/12, the same checks with landing hashes | the same |
| seo-fixes | 82/5 | 81/5 |
| brand-register | 40/1 | 40/1 |

**Fail with checks that pass at origin/main (the STOP).** None is caused by the translations; the first four are identical at
`f4a627c3`:

**a. demo-2** (184/6, origin/main 186/4). Two Privacy Policy pins:
- "7 days / 14 days / 30 days for a contacted truck";
- the demo-question sentence's position.

Cause: privacy-country's 23 December wording ("7 days … or 14 days if you give us your email address"); demo-2 was not
re-pinned for it.

**b. footer-1** (51/14, origin/main 57/8), with six new checks:
- en-GB "Product, Company, Legal": website-content-v3 added the Resources column;
- the desktop/tablet grid CSS pinned to footer-1's bytes.

**c. messages-split** (243/5, origin/main 233/4). Two new checks:
- "every file that reads a namespace imports its catalog module": the Manage page (`errorsOnboarding`, `regularPitches`), the KDS
  (`privateEvents`), AddOrderPanel (`manageExtras`, `kitchenModals`) and the contact page (`manageExtras`);
- "`lib/comparison-server.ts` reads only namespaces that exist" (it reports "GB").

Each named namespace is imported by another file in the same bundle; for example `components/manage/RegularPitches.tsx` imports
`catalog/regularPitches`. So I expect the words load, but I haven't proved it in a production build.

**d. site-chrome-1** (26/9, origin/main 27/8). The new check is "no language has … `offlineApps`". It matches any key with that
name: seo-wording-2's `productInfo.truck.offlineApps` and `solutionPages.kds.busy.offlineApps`. Those show only where the apps
exist (`apps ? 'offlineApps' : 'offlineWeb'`). It is a name clash, not the old claim coming back.

**e. messages-keys-used** (56/5, origin/main 61/0). The 5 unused bases lack the 12 used keys batch-2 added. Before the
translations all 59 bases failed; now only the 5 the brief said not to touch do. They are served by no enabled country and fall
back to English.

**f. messages-parity** (101 failed, origin/main 43). All the new lines say batch-2's new **English** isn't registered as new
wording:
- `guides.preOrders` (28);
- `errorsManage.pitch_*`;
- `solutionPages.*`, `seo.*` and `productInfo.*`;
- `landingNew.upload.emailFinePrint`.

The translations don't touch en-GB.

Every tracked file the harnesses rewrote was checked, and the tree was clean afterwards. Both worktrees are removed.

## 5. What was not done

Everything from Step 3 on waits for Q1:
- the fast-forward and push of main, and the deploy watch;
- migration 20261178;
- the regular-pitches cron call;
- the production checks of §4.3–4.7 of the brief;
- the manual update.

When Q1 is answered:
- the push is `git push origin main` after `git merge --ff-only batch-2` on main, with batch-2 not pushed separately;
- the deploy is watched through GitHub deployments, as in deploy-17 (there's no Vercel CLI on this Mac).

**For the cron call (brief 4.2):** the route accepts `Authorization: Bearer $CRON_SECRET`. I would call it from a script run with
`--env-file=.env.local` that prints only the status and body. If the local value isn't production's, it answers 401, and I'll
say so; I won't look for the secret anywhere else.

## 6. Files

- `messages/<locale>.json`: 54 bases + 8 regional files.
- `docs/i18n/back/<locale>.json`: the same locales.
- `messages/ns/**`, `lib/i18n/catalog/{demoExpiryReminder,locationBanner}.ts`: regenerated.
- `scripts/demo-email.cjs`: the re-pin, with a ⚠️ RE-PINNED comment.

## Undo (only if Dominic asks)

```
git revert 14d02a65 c003e79c
```

The revert includes the generated namespace files, so nothing needs regenerating. There's no database change to undo: the one test
demo is already deleted.
