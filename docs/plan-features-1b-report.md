# plan-features-1b — your answers applied; tests ready to run after your deploy

**Date:** 15 December 2026. **Branch:** batch-2. Uncommitted, not deployed.
**No SQL was run in this round.** Three migration files are written and wait for your deploy (§4).

Your answers (to docs/plan-features-1-report.md §9):

| | Your answer | Done |
|---|---|---|
| Q1 | Run 20261160 right after you deploy, not before | Not run, not committed. I run it when you tell me batch-2 is deployed (§4). |
| Q2 | Demo and Tester keep both features | That's how it's built (the migration has no row for them). Nothing to change. |
| Q3 | Test trucks approved, then put back exactly | Two migrations written, not run (§3). They run after 20261160. |
| Flag | The upgrade line must name the plans that actually include each locked feature, from the data | It already did, per feature. One gap fixed (§1). Now proved with an Unlimited-only feature. |
| Flag | Keep the "printer not supplied" note on the printed-tickets comparison row | Done (§2). The row reads the plan **and** keeps its note. |
| Flag | Branded QR above event types; "No" rows before Coming soon | Kept as built |

---

## 1. The upgrade line names the plans that have *that* feature

**How it works.** Each prompt gets its list from `lib/plans.ts` `plansWithFeature(catalog, feature, country)`: the public plans offered in the truck's country whose switch for *that* feature is on, in plan order. Both paths pass the feature:
- the server's `plan_blocks` (dashboard, KDS, iPad and Android app), through `planBlocks` → `promptPlan(…, f)`;
- Manage's catalogue, through `featureAccessView.upgradeTo(f)` → `promptPlan(…, f)`.

Nothing types "Pro and Unlimited".

**Why every prompt reads "Pro and Unlimited" today.** It's the data. Six features are off for Pay as you go: event types, Instagram/Messenger replies, schedule graphics, WhatsApp replies, and now printing and branded QR. Pro and Unlimited each have all six. If a feature moves to Unlimited only, its prompt says "… is included on Unlimited." and the others don't change.

**The gap I fixed** (components/PlanPrompt.tsx). When only **one** plan had the feature, the prompt named the *upgrade* plan instead of that plan. It now names the plan from the data. With no list at all (an older server reply during a deploy), it still names the upgrade plan.

**Proved** (scripts/plan-features-1.cjs §5), with a catalogue where WhatsApp replies is on Unlimited only and social posts on every plan:
- WhatsApp → "… is included on Unlimited." (its upgrade plan is Unlimited too);
- printing in the same catalogue still says "Pro and Unlimited";
- social posts has no prompt (not blocked);
- for every feature Pay as you go lacks today, the prompt's list is exactly the GB plans whose switch is on.

---

## 2. The printed-tickets comparison row keeps its note

**Grammar.** A new `note` part in the comparison source (lib/comparison-features.ts), used with a plan switch: `plan:ticket_printing;note`.
- Where some plans lack the feature: **"Yes, from Pro; in the iPad and Android app; printer not supplied"**.
- Where every plan shown has it (e.g. a one-plan country): **"Yes, in the iPad and Android app; printer not supplied"**.
- Without `note`, a plan row is unchanged ("Yes, from Pro" / "Yes").
- The grammar checker (`sourceProblem`, used by the importer and Admin's Add feature form) accepts it.
- Admin › Pricing check shows the same text in English.

**Wording.** One new message key, `comparison.cell.fromPlanNote`, in all 60 files that carry the comparison cell words. The other 8 fall back to their base language.
- Each language's value is its own existing "from {plan}" words, then the separator its tickets note already uses, then `{note}`. Nothing new was translated: the words come from strings already in each file.
- Examples: en-GB "from {plan}; {note}"; de-DE "ab {plan}; {note}"; fr-FR "à partir de {plan} ; {note}"; ar-AE "بدءًا من باقة {plan}؛ {note}"; el-GR "από το πακέτο {plan}· {note}"; ja-JP "{plan}以上。{note}"; zh-TW "{plan} 起；{note}"; th-TH "ตั้งแต่แพ็กเกจ {plan} {note}".
- **Insert-only.** Each file differs from its backup by exactly that one line.
- The 59 back-translation files in docs/i18n/back gain the matching English ("from the {plan} plan; {note}").

**Data.** data/comparison-features/features.json and migration 20261160: tickets becomes `plan:ticket_printing;note` (was `plan:ticket_printing` in round 1). The update is still guarded on the live value `fixed:yes:note`, and the self-check is updated.

**Rendered** (production bundle, scripts/plan-features-1.cjs §7):
- en-GB "Yes, from Pro; in the iPad and Android app; printer not supplied";
- de-DE "Ja, ab Pro; in der iPad- und Android-App; Drucker nicht enthalten".

---

## 3. Test trucks (Q3) — written, NOT run

Read live, read-only, 15 December 2026. All three are the same: plan `demo`, no trial end, QR style standard, no logo, active, not a customer, `feature_overrides` `{"batch_reservations": true}`.

**supabase/migrations/20261161_plan_features_1_test_trucks.sql** (run with `--approved-by-dominic`):
- test-truck-2 → `payg`;
- test-truck-3 → `pro`;
- tt3 → `trial` with `trial_expires_at` = yesterday (a trial that just ended, so Pay as you go).

Each update is guarded on the row's current state. A self-check refuses unless all three moved and tt3's trial has ended. The overrides are untouched.

**supabase/migrations/20261162_plan_features_1_test_trucks_restore.sql** (run with `--approved-by-dominic`) puts all three back:
- plan `demo`, `trial_expires_at` null;
- QR style `standard` and logo null, in case a test chose Branded in Manage.

A self-check refuses unless all three rows match their 15 December state exactly, overrides included.

Pizza Kitchen (test-kitchen) is the running-trial truck and isn't changed. App Tester and real trucks aren't named anywhere.

```sql
-- 20261161 (not run)
update public.trucks set plan = 'payg'
 where id = 'test-truck-2' and slug = 'test-truck-2' and plan = 'demo' and trial_expires_at is null;
update public.trucks set plan = 'pro'
 where id = 'test-truck-3' and slug = 'test-truck-3' and plan = 'demo' and trial_expires_at is null;
update public.trucks set plan = 'trial', trial_expires_at = now() - interval '1 day'
 where id = 'tt3' and slug = 'tt3' and plan = 'demo' and trial_expires_at is null;
-- + self-check

-- 20261162 (not run)
update public.trucks set plan = 'demo', trial_expires_at = null, qr_code_style = 'standard', logo_storage_path = null
 where id in ('test-truck-2', 'test-truck-3', 'tt3');
-- + self-check
```

---

## 4. What happens when you tell me batch-2 is deployed

1. **Commit 20261160 alone and run it** (`scripts/db-migrate.cjs`). Then a read-only check: 6 payg rows in `plan_features`, all off, and the tickets source is `plan:ticket_printing;note`. Real Thai Food loses branded QR from that moment, by design, with the new screens already live.
2. **Printed-code test, step one.** tt3 is still Demo, which has both features. On tt3's Manage › QR code I choose **Branded** and download the code. This is the "printed" code. It goes in docs/plan-features-1/.
3. **Commit 20261161 alone and run it** with `--approved-by-dominic`.
4. **Tests**, on my own temporary dev server (port 3100, stopped afterwards) against the live data:
   - **Pay as you go** (test-truck-2), **Pro** (test-truck-3), **trial** (test-kitchen, read-only), **ended trial** (tt3).
   - **Printing:** the Printing settings card in a Chrome page that stubs the native app (Capacitor). Pay as you go and the ended trial show the one-line prompt with "Upgrade →". Pro and the trial show the settings. Printing itself can only be seen on a device, so I check that the watcher's gate is off.
   - **Branded QR:** Manage › QR code on each.
   - **Scan after downgrade:** the tt3 code downloaded in step 2 is decoded with Chrome's BarcodeDetector. It must give the same ordering-page link, which must open, and it must match the plain code Manage now shows.
   - **Screenshots:** pricing and features pages and the plan table (desktop + phone rows) for GB, US, DE and BR at 390 and 1512 wide, in English and one other language. Plus a comparison page with the tickets row. All in docs/plan-features-1/.
5. **Commit 20261162 alone and run it** with `--approved-by-dominic`. Then a read-only check that the three rows match their 15 December state.
6. Report: docs/plan-features-1c-report.md.

---

## 5. Checks

| Check | Result | Note |
|---|---|---|
| **scripts/plan-features-1.cjs** | **✅ 85/85** | new in 1b: one plan → that plan; no list → upgrade plan; WhatsApp on Unlimited only → "included on Unlimited"; every blocked feature's list = the plans with its switch on; tickets = plan:…;note in the migration and seed; fromPlanNote in all 60 files; rendered en-GB / de-DE cell; a one-plan country gets the note alone; lib/comparison.ts renders through fromPlanNote |
| …mutations | caught | the note dropped from the plan answer → 3 fail; one-plan naming reverted → 1 fail. Files restored byte for byte. |
| pricing-check-1 | ✅ 84/0 | re-pinned: tickets = plan + note; the `note` part on an every-plan switch → note alone; the grammar accepts it |
| compare-languages-1 | 22 / 2 | back to its older 2 once the 59 back-translations were added (the check requires one for every key) |
| compare-de-1 | 71 / 20 | older 20. The tickets line is re-pinned to "Ja, ab Pro; in der iPad- und Android-App; Drucker nicht enthalten" and still fails only for the older dev-bundle reason: it shows the raw key, though now the right one, `comparison.cell.fromPlanNote`. |
| plan-feature-order ✅ 41 · printing-gating ✅ · emails-i18n-1 ✅ 510 · messages-keys-used ✅ 61 · tsc clean · eslint clean | | |
| plan-features-config 69/13 · plans-data-model 119/35 · pricing-pages 88/66 · marketing-country-parity 119/145 · messages-split 233/2 · messages-parity 43 failed | | the same counts and the same failing lines as round 1 (all older; parity's 43 are landingNew) |
| compare-fix-1/-2, compare-autopublish-1, competitor-features-2, competitor-check-1, compare-suits-1, compare-suits-fix-2, compare-square-1, compare-ux-1, compare-no-system, compare-calc-fix-1, compare-cache-1 | same counts and the same failing lines as before this workstream | |

---

## 6. Files (uncommitted)

- **Code:** lib/comparison-features.ts (`note` part); lib/comparison.ts (renders plan + note); components/admin/PricingCheckTab.tsx (Admin text); components/PlanPrompt.tsx (one plan → that plan).
- **Data:** data/comparison-features/features.json (tickets `plan:ticket_printing;note`).
- **Migrations (written, not run, not committed):** 20261160_plan_features_1.sql (tickets value updated), 20261161_plan_features_1_test_trucks.sql, 20261162_plan_features_1_test_trucks_restore.sql.
- **Messages:** 60 files + `comparison.cell.fromPlanNote`. messages/ns and lib/i18n/catalog regenerated. docs/i18n/back: 59 files + the matching key.
- **Checks:** scripts/plan-features-1.cjs, pricing-check-1.cjs, compare-de-1.cjs (named re-pins).

---

## 7. Standing rule — unchanged, for the manual

Plan feature lists are ordered by availability within each section: every plan · fewer plans · Unlimited only · a "No" (on no plan) · Coming soon last. The hand order is kept within a tier, worked out from the plan data at render time via `lib/plan-offer.ts` `byAvailability`; the comparison pages use `lib/comparison.ts` `comparisonAvailability`. Checked by scripts/plan-features-1.cjs §3–§4. You confirmed the two placements: Branded QR above event types, and "No" rows before Coming soon.

**New, for the manual:** the upgrade line names every plan offered in the country that has *that* feature, from the plan data. It names one plan when only one has it.

---

## Undo (only if Dominic asks)

Nothing was run, so there's nothing to undo in the database. After the runs:
- 20261162 is itself the undo for 20261161.
- For 20261160, see docs/plan-features-1-report.md "Undo". The tickets value to restore is still `fixed:yes:note`:
  `update public.comparison_features set hatchgrab_source = 'fixed:yes:note' where key = 'tickets' and hatchgrab_source = 'plan:ticket_printing;note';`

Code and messages: restore from git. Backups are in /private/tmp/claude-501/s/461505140592/scratchpad/messages-before-pf1b and /private/tmp/claude-501/s/461505140592/scratchpad/back-before-pf1b. Then re-run `node scripts/split-messages.cjs`.
