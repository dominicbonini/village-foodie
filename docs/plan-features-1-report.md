# plan-features-1 — ticket printing and branded QR codes on Pro and Unlimited only; plan features ordered by availability

**Date:** 15 December 2026. **Branch:** batch-2 (single localhost). **Brief:** Dominic, 15 December 2026.
**State:** the code, messages and checks are built and uncommitted. Nothing is deployed. **The migration is written but NOT run and NOT committed.** That waits on Q1 below: running it changes the live site at once, before this code is deployed. The live tests with test trucks and the screenshots also wait on Q1 and Q3.

Garbled spans in the brief: none found. Contradictions: one sequencing conflict (Q1, §9). I stopped there rather than choose.

---

## 0. Step 0 — partner-code-admin-1 has finished

Its report is written (docs/partner-code-admin-1-report.md, §1b included) and its migration 20261159 has been run and committed (2ff66485). Its files are complete but uncommitted, and none were half-edited. I went ahead.

---

## 1. How plan features are stored and checked today (read first)

### 1.1 Storage

- **`public.plan_features (plan_key, feature, enabled, updated_at)`.** Plans are data. A missing row means **ON**.
- **Resolution** (lib/features.ts `canAccess` / `featureBlock`, lib/plans.ts `truckCan`): the truck's `feature_overrides[f]` first. Then the effective plan's switch. Otherwise allowed.
- **Effective plan** (lib/plans.ts `effectivePlan`): a plan whose `trucks.trial_expires_at` has passed falls back to the country's **trial-end plan** (`expiryFallbackFor` reads `plan_prices.is_trial_end`). That is Pay as you go in every country except Mexico, where it is Unlimited.
- **Labels and order:** lib/feature-table.ts `FEATURE_TABLE` gives the rows' groups and hand order. lib/plan-offer.ts `tableGroups`, `tableColumns`, `offerPlans`, `addedFeatureBullets`, `singlePlanExtras` and `upgradeSummary` build every public list.

### 1.2 Plans, and whether each had the two features before this round

The live `plan_features` held only four rows, all `payg` and all `false`: event_types, instagram_messenger_replies, schedule_graphics and whatsapp_replies. So **before this round, every plan in every country had both features.**

| Plan | Who sees it | ticket_printing before | branded_qr_code before |
|---|---|---|---|
| trial (internal, signup default) | every country | ✅ | ✅ |
| payg "Pay as you go" (trial-end plan) | 210 countries (not MX) | ✅ | ✅ |
| pro | 210 countries (not MX) | ✅ | ✅ |
| unlimited | all 211 | ✅ | ✅ |
| demo (internal) | demo trucks | ✅ | ✅ |
| tester (internal) | App Tester | ✅ | ✅ |

### 1.3 Every place the product checks them

| Where | Feature | How it checks | Before → now |
|---|---|---|---|
| Dashboard › print watcher (`usePrinting`) | ticket_printing | `canPrint: features.can('ticket_printing')`. The watcher only runs when `isNativeApp() && canPrint && enabled && ready && guardOk`. | already gated. When the plan doesn't have it, the watcher simply doesn't start, with no error. |
| Dashboard › Printing settings card (`PrintingSettings`, native app only) | ticket_printing | `features.block('ticket_printing')`: shows PlanPrompt when blocked by plan, nothing when blocked by an override | already gated. Its prompt now reads "… is included on Pro and Unlimited." |
| Dashboard › fullscreen QR (`showBrandedQr`) | branded_qr_code | `features.can('branded_qr_code')`: plain code if not | already gated |
| Manage › QR code tab: style cards, enlarged view, download | branded_qr_code | `features.can` / `features.block` | gated. **New:** a stored `branded` shows as Standard. **New:** the plan prompt and the "printed codes keep working" line. |
| Manage › private event's QR (`PrivateLinkPanel`) | branded_qr_code | **was not gated** (it always drew the logo) | **now gated:** logo only when `features.can('branded_qr_code')` |
| Admin › Edit › feature overrides | both | `OVERRIDEABLE_FEATURES` list (admin tool) | unchanged |
| KDS | neither | — | — |
| API routes | neither | /api/printing only stores a wired printer's address. No route prints or brands. | unchanged |

**The iPad and Android apps** are Capacitor shells that load `https://www.hatchgrab.com/app` (server.url). Every check above runs in the web code they load, and the dashboard gets `plan_blocks` from the server (lib/plans.ts `planBlocks`). **No app release is needed.** The change reaches the apps with the web deploy.

---

## 2. The change (data, not hard-coded)

**Migration `supabase/migrations/20261160_plan_features_1.sql`. Written; NOT committed; NOT run (Q1).**

- `plan_features`: `('payg','ticket_printing',false)` and `('payg','branded_qr_code',false)`, as an upsert.
- No row for pro, unlimited, trial, demo or tester, so they keep both (demo and tester are Q2).
- A trial that ends resolves to the country's trial-end plan: Pay as you go, which now loses both. In Mexico it is Unlimited, which keeps both.
- `comparison_features` 'tickets' changes from the typed `fixed:yes:note` to `plan:ticket_printing` (§5). The update is guarded on the old value.
- Self-checks raise if anything is off: exactly 2 payg rows off; no other plan has a row for these features; the tickets row reads the plan.
- No truck row changes: no plan, no trial end, no override, and no `qr_code_style`.
- Private events and offline protection are not touched.

```sql
insert into public.plan_features (plan_key, feature, enabled) values
  ('payg', 'ticket_printing', false),
  ('payg', 'branded_qr_code', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();

update public.comparison_features set hatchgrab_source = 'plan:ticket_printing'
 where key = 'tickets' and hatchgrab_source = 'fixed:yes:note';

do $$
declare n_payg int; n_other int;
begin
  select count(*) into n_payg from public.plan_features
   where plan_key = 'payg' and feature in ('ticket_printing', 'branded_qr_code') and enabled = false;
  select count(*) into n_other from public.plan_features
   where plan_key <> 'payg' and feature in ('ticket_printing', 'branded_qr_code');
  if n_payg <> 2 then raise exception 'plan-features-1: expected 2 payg rows switched off, found %', n_payg; end if;
  if n_other <> 0 then raise exception 'plan-features-1: another plan has a row for these features (%), refusing', n_other; end if;
  if (select count(*) from public.comparison_features where key = 'tickets' and hatchgrab_source = 'plan:ticket_printing') <> 1 then
    raise exception 'plan-features-1: comparison_features tickets is not plan:ticket_printing (was it changed by hand?), refusing';
  end if;
end $$;
```

---

## 3. When a truck loses them

### 3.1 Branded QR: a printed code never breaks

- Branded and standard codes encode **the same URL** (the truck's ordering page). In `lib/generateQRCode.ts` `generateQRWithLogo(url, logo, …)`, only the logo overlay differs. **A code printed while branded keeps opening the same page.** Only the logo in the middle goes.
- `trucks.qr_code_style` is left as stored (`branded`). Manage shows Standard selected, and downloads and enlarges the plain code. If the truck gets Pro later, its branded code comes back without anyone re-choosing it.
- The private-event QR follows the same rule (it was ungated before).
- The branded card is locked and its tooltip reads the new line. Under the cards: the existing **PlanPrompt** ("Branded QR codes is included on Pro and Unlimited. Upgrade →") and one short line, **manageSettings.qr.planLockedNote**: "Codes you’ve already printed keep working — they open the same ordering page."
- A truck switched off by an **override** (not by plan) keeps the old "switched off for your truck" words. No upgrade link is shown there, because none would help.

### 3.2 Ticket printing: printing stops quietly

- The watcher doesn't start (gate 2 in `usePrinting`), so no ticket prints and nothing errors during service.
- The Printing settings card shows the PlanPrompt in place of the settings: "Kitchen ticket printing is included on Pro and Unlimited." It uses the existing "Upgrade →" link to Billing, which is hidden on iOS by `purchaseCtaAllowed`, as everywhere.
- The pairing stays on the device (Capacitor Preferences). Printing resumes by itself on Pro or Unlimited.

### 3.3 The prompt names every plan with the feature (affects every feature's prompt — flag)

`PlanPrompt` now lists **every public plan offered in the truck's country that has the feature**. It uses `Intl.ListFormat` in the page's language, e.g. "Pro and Unlimited", "Pro und Unlimited". With one plan it names just that plan, as before. This needed no new key: `planPrompt.includedOn` "{feature} is included on {plan}." takes the list.

This applies to **every** locked feature, not only these two. WhatsApp replies, schedule graphics and so on now also say "on Pro and Unlimited" instead of "on Pro". I think that's more accurate. Tell me if you'd rather keep "on Pro" for the others.

The data comes from `lib/plans.ts` `plansWithFeature` (new). It feeds `promptPlan(…, feature)`, which adds `plansWith` to the server's `plan_blocks` and to the catalogue path in `useFeatures`.

### 3.4 Wording

One new key, `manageSettings.qr.planLockedNote`, insert-only in all 61 message files that have the QR words. It is translated, not English copies. No live key was changed. Example: en-GB "Codes you’ve already printed keep working — they open the same ordering page."

---

## 4. Existing trucks (read-only, live, 15 December 2026)

No real truck's plan, trial or overrides were changed. **No truck has an override for either feature.**

**Printing can't be seen in the database.** Printer pairing is device-local, every truck has the default `print_trigger_mode` (lead_time), and no wired printer is registered (`truck_vans.network_printer_address` is null everywhere). So "uses printing" can't be read for anyone. The table shows who would lose it and when.

| Truck | Real? | Plan now | Trial ends | QR style / logo | Effect of the change |
|---|---|---|---|---|---|
| **Real Thai Food** | real | **Pay as you go** | — | **branded**, has logo | **Loses both as soon as the migration runs.** Its codes keep working; the logo goes from new downloads and screens. |
| Pizzeria Gusto | real (customer) | trial | 31 Dec 2026 | standard, has logo | from 1 Jan 2027 (ends into Pay as you go): loses both |
| Tikka Tonic | real | trial | 31 Dec 2026 | **branded**, has logo | from 1 Jan 2027: loses both, logo goes |
| Pizza Pasta Mondo On Tour | real | trial | 14 Mar 2027 | **branded**, has logo | from 15 Mar 2027: loses both |
| LE ROI DU CHURRASCO | real | trial | 9 Feb 2027 | standard | from 10 Feb 2027: loses both |
| Mike | real | trial | 2 Feb 2027 | — | from 3 Feb 2027: loses both |
| Village Spice | real | trial, no end date | — | **branded** | no change while the trial has no end |
| Pizza Kitchen (test-truck) | test | trial | 31 Dec 2026 | branded, no logo | from 1 Jan 2027 |
| Pizza Kitchen US | test | trial | 31 Dec 2026 | branded | from 1 Jan 2027 |
| App Tester | test (read-only) | tester / trial | 31 Dec 2026 | — | never touched |
| test-truck-2 / -3 / tt3 | test | demo | — | — | keep both (Q2) |

Nothing changes for any truck still on trial until its trial ends. That is the plan data at work, not a per-truck change.

---

## 5. Website — every surface now follows the data

| Surface | Before | Now |
|---|---|---|
| Pricing cards (landing #pricing, /features, Billing) | Pay as you go card's base bullets included "Kitchen ticket printing" (base bullets are features every plan has) | Pay as you go: six base bullets, no printing. Pro adds "Branded QR codes" and "Kitchen ticket printing" after its other added features, by availability. Computed from `plan_features`. |
| Plan table, desktop + phone rows (/features, Billing), compact table (new look), plans PDF | ✅ on every column | "—" under Pay as you go; ✅ under Pro and Unlimited; rows moved by the standing order (§6) |
| /features lede | listed Pro's extras | adds the two, from `upgradeSummary` |
| FAQ | no answer mentions printing or branded QR. The `{plansWith.ticket_printing}` / `{plansWith.branded_qr_code}` tokens are live values (lib/faq/live-values.ts), so they follow automatically if an answer ever uses them. | unchanged, follows the data |
| /llms.txt | doesn't mention either feature | unchanged |
| Messages | no message ties either feature to a plan | — |
| **Comparison pages, "Printed kitchen tickets"** | **hard-coded**: `comparison_features.hatchgrab_source = 'fixed:yes:note'`, "Yes — in the iPad and Android app; printer not supplied" on every plan | **fixed:** `plan:ticket_printing` (migration + data/comparison-features/features.json), so it reads "Yes, from Pro" wherever Pay as you go is offered. **Flag:** the note "in the iPad and Android app; printer not supplied" is no longer shown on that row. The grammar can't carry both a plan and a note. The message key stays, unused. |
| Comparison pages, branded QR | no row ("qr" is "Table / QR ordering at seats", table numbers, unrelated) | — |
| Landing | — | changes only where they come from this data (the pricing cards) |

**Older issue noticed, not fixed:** `ourAnswer` (lib/comparison-features.ts) works out "from <plan>" from `publicPlans`, not the plans offered in the page's country. A Mexico comparison page would say "from Pro" for a switched plan feature, although Mexico only offers Unlimited. This is older than this round, but it now also applies to the tickets row. Say if you want it fixed.

---

## 6. 🔴 STANDING RULE — feature order (Dominic, 15 December 2026) — for the manual

> **In every plan feature list, within each section, rows are ordered by availability, worked out from the plan data at render time — never a hand-kept order:**
> **(1) on every plan · (2) on fewer plans (today: Pro and Unlimited) · (3) on fewer still (Unlimited only) · (4) "Coming soon" last.**
> **Within a tier the hand order (lib/feature-table.ts) is kept.** The plans counted are the ones the list shows (the country's offered public plans; the trial is never a column).
> **One helper:** `lib/plan-offer.ts` `byAvailability(items, of, catalog, plans)` / `availabilityTier(item, catalog, plans)`. No renderer sorts a feature list itself.
> **Check:** `scripts/plan-features-1.cjs` §3–§4 fail if any list breaks the rule or any surface bypasses the helper. `scripts/plan-feature-order.cjs` pins the rendered order.

### 6.1 The helper

- `availabilityTier` gives the number of shown plans that lack the item's feature(s). A "none" item (a comparison "No") gets the count of all shown plans. Coming soon gets that count + 1.
- `byAvailability` is a stable sort by tier, so the original index breaks ties.
- It works for any item shape through the `of` mapper.

### 6.2 Every list it now drives

| List | Where | How |
|---|---|---|
| The plan table, desktop | components/pricing/PlanTable.tsx (/features, Manage › Billing) | `tableGroups({ cards, catalog, plans })` |
| The plan table's phone rows | same component, same groups | same |
| The new look's compact table | components/public/landing/FeaturesPlanTable.tsx | same |
| The plans PDF | lib/plans-pdf.ts | `tableGroups({ cards: cardsOn, catalog, plans: tcols })` |
| Pricing cards' added bullets | lib/plan-offer.ts `addedFeatureBullets` | byAvailability over [previous, this] plan |
| One-plan card's extras (Mexico) | `singlePlanExtras` | byAvailability; also no longer repeats a base bullet (fixes "Kitchen ticket printing" twice) |
| /features lede's feature list | `upgradeSummary` | byAvailability |
| Enquiry answer pack | lib/enquiries/answer-pack-server.ts | byAvailability per group |
| Comparison pages | lib/comparison.ts `buildComparison` | byAvailability per group, from each row's `hatchgrab_source` (builtin / fixed yes, partial / price / app flag → every plan; `plan:` → by the switch; fixed:no → after; soon → last) |
| Features page | /features renders the PlanTable and the cards above | — |

### 6.3 What moves today (GB, from the data)

- **Run your service:** Kitchen ticket printing moves to the bottom of its section, after Accountant reports and before the Coming soon rows (Tap to Pay, Customer display).
- **Online orders:** … QR code, Discovery map listing, Schedule import, **Branded QR code, Custom event types & pricing**. The two Pro-and-Unlimited rows sit together at the bottom.
  - **Note:** within a tier the current order is kept. Branded QR comes before event types because that is the hand order, although your sentence named event types first. Say if you want event types first; that's a one-line move in lib/feature-table.ts.
- **Marketing:** unchanged (its Pro-and-Unlimited rows were already last).
- **Comparison pages:** each group goes by availability from the row's own source (`lib/comparison.ts` `comparisonAvailability`). Rows on every plan cover builtin, fixed Yes/Partly, prices, country values and app flags. A fixed "No" counts as "on no plan", after the Unlimited-only rows and before Coming soon. Visible changes today (GB):
  - **Kitchen:** kds, offline, vans, **tickets** (Printed kitchen tickets moves from 2nd to last). The full list, hidden rows included: kds, buzzers, offline, vans, staff, reports, tickets.
  - **Marketing:** domain, **discovery**, whatsapp, social, then the coming-soon rows. Discovery is on every plan, so it moves above WhatsApp and social posts where a country shows it. Instagram/Messenger replies (coming soon) now sits after them.
  - **Payments, ordering, apps & hardware, price:** no visible change. In payments, the "No" rows (local payment methods, PayPal) now come after the hidden every-plan rows; on the public page they still follow Cards. **Flag:** treating a "No" as its own tier, before Coming soon, is my extension of your four tiers (you didn't name "No" rows). Tell me if you want them elsewhere.

Without this round's two data rows, the rendered order is exactly the old hand order (proved in plan-features-1 §3). The rule moves only what the data moves.

---

## 7. Checks

All the checks run against the seeded catalogue. That catalogue includes 20261160's two rows (via scripts/_plans-catalog-fixture.cjs), so they test the state **after** the migration runs.

| Check | Result | Note |
|---|---|---|
| **scripts/plan-features-1.cjs (new)** | **✅ 75/75** | covers the data; access (payg, pro, unlimited, running trial, ended trial, one-plan Mexico shape, overrides, server plan_blocks); 🔴 the order rule on every list for GB, US and MX, including the comparison pages; the named placements; a synthetic Unlimited-only move (proves the order is computed); without the two rows the order is exactly the hand order; every surface reaches the helper and no renderer sorts by itself; PlanPrompt rendered in production mode (en-GB "Pro and Unlimited", de-DE "Pro und Unlimited", no upgrade link on iOS); the screens; the new key in 61 files |
| …mutations | all caught | sort removed → 7 fail; Manage fallback removed → 1; PlanPrompt list reverted → 4; migration row swapped → the check crashes loudly; comparison order flattened → 2. All files restored. |
| plan-feature-order | ✅ 41/41 | re-pinned: rendered order and new adjacencies, named |
| printing-gating | ✅ | re-pinned: "an ENDED trial → payg, and payg has NO ticket_printing" (was "keeps") |
| printing-copy | ✅ | |
| private-events | ✅ 204/204 | private events not moved |
| pricing-check-1 | ✅ 83/0 | re-pinned: printed tickets is a plan switch, "Yes from Pro" (one new check) |
| messages-keys-used | ✅ 61/0 | |
| tsc | clean | |
| eslint (changed lib/components/scripts) | 0 new | printing-gating's 11 `require()` errors and plans-pdf's 4 at lines 385–395 are older |
| plan-features-config | 69 / 13 failed | the 13 are older: the dev bundle renders raw keys (planPrompt.includedOn, planFeatures.perMonth.mo) |
| plans-data-model | 119 / 35 failed | the 35 are older (brand-logo-2 recorded 36); re-pinned PAYG_OFF to six |
| pricing-pages | 88 / 66 failed | the 66 are older ("off" baseline); re-pinned: Pay as you go six base bullets, rendered table order |
| marketing-country-parity | 119/145 | older 26; re-pinned "table order" = the rendered order (passes) |
| compare-de-1 | 71 / 20 failed | older 20 (dev-bundle raw keys). The tickets line is re-pinned to "Ja, ab Pro" and still fails only for the older raw-key reason (the dev bundle shows `comparison.cell.fromPlan`). |
| messages-split | 233 / 2 failed | the same 2 older items (landingNew / kds namespaces) recorded in emails-i18n-1e |
| messages-parity | 1,492,850 / 43 failed | the 43 older landingNew failures; none for the new key |

**Before/after comparison** (old code and data vs this round): every comparison check has the same results and the same failing lines both ways: compare-fix-1/-2, compare-autopublish-1, competitor-features-2, competitor-check-1, compare-suits-1, compare-suits-fix-2, compare-languages-1, compare-square-1, compare-ux-1, compare-no-system, compare-calc-fix-1, compare-cache-1, compare-de-1. The same holds for private-events, places-posts-gating, signup-country, us-unpriced, anz-1, ireland-1/-2, ai-search-1, countries-api and allergen-card-country. Only pricing-pages, plans-data-model, marketing-country-parity, printing-gating, pricing-check-1 and compare-de-1 pinned the old data or order; each is re-pinned above with its named difference.

---

## 8. Files (all uncommitted)

- **New:** supabase/migrations/20261160_plan_features_1.sql (not run); scripts/plan-features-1.cjs.
- **Code:** lib/plan-offer.ts (byAvailability, availabilityTier, tableGroups' new options, cards/lede ordering, Mexico duplicate); lib/plans.ts (plansWithFeature, promptPlan / planBlocks carry plansWith); lib/useFeatures.ts; components/PlanPrompt.tsx (list of plans); app/(app)/manage/[token]/page.tsx (stored branded → Standard, prompt + note, private-event QR gated); components/printing/PrintingSettings.tsx (comment only); components/pricing/PlanTable.tsx; components/public/landing/FeaturesPlanTable.tsx; lib/plans-pdf.ts; lib/enquiries/answer-pack-server.ts; lib/comparison.ts.
- **Data:** data/comparison-features/features.json (tickets → plan:ticket_printing).
- **Messages:** 61 files gain manageSettings.qr.planLockedNote; messages/ns and lib/i18n/catalog regenerated (split-messages).
- **Checks re-pinned (named differences):** scripts/plan-feature-order.cjs, printing-gating.cjs, plan-features-config.cjs, plans-data-model.cjs, pricing-pages.cjs, marketing-country-parity.cjs, pricing-check-1.cjs (tickets: a plan switch, Yes from Pro), compare-de-1.cjs (tickets "Ja, ab Pro"); scripts/_plans-catalog-fixture.cjs applies 20261160's rows (env `PLANS_FIXTURE_SKIP_PF1=1` gives the before state).

---

## 9. Questions for Dominic

**Q1 — when to run the migration (sequencing conflict).** The brief says both "Do NOT deploy" and "If a migration is needed, run it". The migration changes the **live** site the moment it runs, and the live code is the old code:
- Real Thai Food (real, Pay as you go, branded QR with logo) loses its branding at once.
- The old Manage page would tell it "Branded codes are switched off for your truck" (the old wording, no upgrade link, no "printed codes keep working" line).
- Pay as you go printer prompts would say "included on Pro" only.
- The live plan tables would show "—" in the old row order.

My recommendation: run it right after you deploy batch-2. Then the new screens, wording and order arrive together. Until then nothing in the live data has changed.

**Q2 — Demo and Tester plans.** As built they keep both features (they aren't Pay as you go). Keep that, or switch them off too?

**Q3 — live tests on test trucks.** To test printing and branded QR on a Pay as you go, a Pro, a trial and a just-ended-trial truck against the real data, I need to change test trucks' plans. db-migrate refuses `update public.trucks` without your approval. Proposed, as a migration and restored afterwards:
- test-truck-2 → payg;
- test-truck-3 → pro;
- tt3 → trial ended yesterday;
- Pizza Kitchen (test-truck) stays as the running trial.

Never App Tester or a real truck.

**Also flagged (no answer needed unless you disagree):**
- the prompt's "Pro and Unlimited" applies to every locked feature (§3.3);
- the comparison tickets note is no longer shown (§5);
- Branded QR sits before event types (hand order, §6.3);
- the private-event QR is now gated (§1.3);
- printing can only really be seen in the native app (I'd emulate it in Chrome by stubbing Capacitor);
- the screenshots (GB, US, DE, BR at 390 and 1512, English + one other language) and the printed-code scan test (Chrome BarcodeDetector against a downloaded code, before and after the downgrade) wait until the data is applied (Q1/Q3). docs/plan-features-1/ is not made yet.

---

## Undo (only if Dominic asks)

The migration has not been run. If it is run and must be undone:

```sql
delete from public.plan_features where plan_key = 'payg' and feature in ('ticket_printing', 'branded_qr_code');
update public.comparison_features set hatchgrab_source = 'fixed:yes:note' where key = 'tickets' and hatchgrab_source = 'plan:ticket_printing';
```

The code changes are all uncommitted. `git checkout --` the files in §8, delete the two new files, and re-run `node scripts/split-messages.cjs`.
