# emails-i18n-1e — the "No upcoming events" email: active trucks only, and the new "Add event" line

15 December 2026 · branch batch-2 · **not deployed, not committed** · no migration, no SQL writes (read-only checks only).

Your answers to emails-i18n-1d's questions, and what I did with each:

| # | Your answer | Done |
|---|---|---|
| 1 | Limit it to active trucks only: on a trial or a paid plan, never a cancelled, inactive or expired one | ✅ Built (§1). It goes live with your next deploy. Two meanings to confirm (§1b) |
| 2 | "Add event — add your dates one at a time" | ✅ In all 64 language files (§2) |
| 3 | You'll switch it on yourself once you've seen one in your inbox | Nothing switched on. While it is off, no email can reach your inbox, so see the question in §5 |

"After the deploy" I read as your heading for the 1d questions, which said "for after the deploy". So I've made 1 and 2 now; they ship with the next deploy, like everything else on batch-2. Nothing in the message was garbled.

---

## 1. Active trucks only

### 1a. The rule

New file: `lib/empty-schedule-eligibility.ts` → `emptyScheduleRefusal(truck, plans, billingStatus)`. The route (`app/api/scraper/empty-schedule-email/route.ts`) asks it after the on/off switch and before sending. Any refusal means no email, the scraper stamps nothing, and the reason goes in the scraper's log.

A truck gets the email only if **all** of these hold, on top of the scraper's existing rules (§1 of the 1d report):

| Check | Refused when | Reason logged |
|---|---|---|
| Not inactive | `trucks.active` or `trucks.is_active` is false. Account deletion sets `active` false | `inactive` |
| On a trial or a paid plan | the plan is Demo or Tester, switched off in the plans table, or not a plan the table has | `not_on_a_plan` |
| Not cancelled | billing says **paused**: the trial ended with no valid card on file, or an invoice is unpaid past its pause day. This is the state that already stops online ordering | `billing_paused` |
| Not expired | the plan's end date (`trucks.trial_expires_at`) has passed, **unless** billing shows the truck paying on the plan it moved to (billing status "active", or "past due" while still inside its days to pay) | `plan_ended` |

- **Fails closed:** if the plan table or billing can't be read, the email is not sent (`plan or billing unreadable`).
- **Same sources as the app:** the rule uses the same functions billing and the order page use (`lib/plans.ts` effectivePlan, `lib/billing/rules.ts` billingStatusOf). It does not keep its own idea of what a plan or a trial is.

### 1b. Two meanings to confirm

1. **"Cancelled" doesn't exist as a state.** Nothing in plans or billing is called cancelled, and there is no cancel button that sets one. I've used the nearest real state: **paused by billing**. If you mean something else, for example an operator who has asked to leave, tell me where that is recorded.
2. **An ended trial counts as expired while billing is switched off.** Billing is **off** today (live: `billing_enabled = false`).
   - When a trial ends, the app quietly moves the truck to Pay as you go, but with billing off nobody is charged. I treat that as **expired**, so no email.
   - The truck only becomes eligible again when one of these happens:
     - billing is on and the truck is paying;
     - Admin puts the truck on a plan with no end date.
   - **Effect on the three trucks that can get this email today:**

| Truck | Plan | Plan ends | Under the new rule |
|---|---|---|---|
| Pizzeria Gusto (real customer) | Free trial | 31 Dec 2026 | Eligible until 31 Dec; **from 1 Jan not eligible** while billing is off |
| Test Kitchen | Free trial | 31 Dec 2026 | Same |
| Village Spice | Free trial | no end date | Eligible |

   None of the three would get the email today anyway, because all have future events. If you'd rather a truck that has moved on to Pay as you go after its trial **still counts as active** while billing is off, it's a one-line change.

---

## 2. "Add event — add your dates one at a time"

- **English:** "**Add event** — add your dates one at a time". The key has never been deployed, so it was edited in place.
- **Every language:** all 64 files that carry the line were changed, and only that line (each compared with a copy taken before the round). Each language uses the same word for "dates" as the sentence above it in the same email, and keeps the email's tone.

| Language | Line |
|---|---|
| en-GB | **Add event** — add your dates one at a time |
| fr-FR | **Ajouter l’événement** — ajoutez vos dates une par une |
| es-ES | **…**: añade tus fechas una a una |
| es-AR / UY / PY | **…**: agregá tus fechas una por una |
| de-DE | **…** – Ihre Termine einzeln hinzufügen |
| pt-BR | **…** — adicione suas datas uma de cada vez |
| ja-JP | **…**：日程を1件ずつ追加してください |
| ar-AE | **…** — أضف مواعيدك واحدًا تلو الآخر |

Screenshot (viewed): `docs/emails-i18n-1/chromium-empty-schedule--en-GB.png`. It shows the logo, "Add event — add your dates one at a time" and the orange button.

---

## 3. Checks

| Check | Result |
|---|---|
| `scripts/emails-i18n-1.cjs`, new §7: <br>• the new English line, and the rendering shows it; <br>• no language keeps the old line; <br>• the rule in 16 cases (running trial; inactive by either flag; ended trial with billing off / paying / past due / paused; Pro; Pro paused; Pay as you go past its end date; Demo; Tester; switched-off plan; unknown plan; inactive beats everything); <br>• the route asks the rule after the switch and before sending, with billing's own status; <br>• the route fails closed | **510 passed, 0 failed**. 4 deliberate breakages each caught: <br>• one active flag dropped; <br>• "past due" refused; <br>• the trial counted as internal; <br>• fail-open on a read error. <br>Files restored and compared byte for byte |
| `scripts/emails-i18n-1-screens.cjs` (emails, Chromium) | 116/116 |
| email-sender-1 · scraper-prompts-format · messages-keys-used · brand-register | 46/46 · 49/49 · 61/61 · 41/41 |
| messages-parity | 43 failed, all landingNew, the same as before. The new line is covered by 1c's naming of the email's keys |
| messages-split | 2 failed (the older landingNew / kds items) |
| `npx tsc --noEmit` | clean |
| eslint on the changed files | clean |

Re-pin: §6 of `scripts/emails-i18n-1.cjs` pinned the old English line. It now pins the new one, with a comment naming this change.

---

## 4. Files

New:
- `lib/empty-schedule-eligibility.ts`

Changed:
- `app/api/scraper/empty-schedule-email/route.ts` (reads the truck's active / plan columns; asks the rule; fails closed)
- `messages/*.json`, 64 files, `emailOperator.emptySchedule.manualWay` only
- `messages/ns/*` and `lib/i18n/catalog/*`, regenerated by `node scripts/split-messages.cjs`
- `scripts/emails-i18n-1.cjs` (§7, and the §6 re-pin)
- `docs/emails-i18n-1/html/*` and the screenshots, regenerated

Read-only checks run on the live database (no writes): the billing switch, and the three trucks' plan, end date, active flags, customer flag and cached billing status. The script is /private/tmp/claude-501/s/461505140592/scratchpad/es-elig.cjs.

## Undo (only if Dominic asks)

- Delete `lib/empty-schedule-eligibility.ts`.
- In the route, remove the imports, `billingStatusNow` and the refusal block, and restore the original truck select.
- Put back each language's previous `manualWay` from the copy at /private/tmp/claude-501/s/461505140592/scratchpad/messages-before-1e (the scratchpad may be cleared), then run `node scripts/split-messages.cjs`.
- No database change to undo.

---

## 5. Questions

(a) **How do you want to see one in your inbox?** While the switch is off, the app sends no copy to anyone, and today no truck qualifies anyway. I can send **one test copy of the English email to your own address** from hello@hatchgrab.com, using the app's own sender and email code on this machine. It would be for a test truck (Test Kitchen), with no stamp and no database change. Or you can set it up yourself after the deploy.

(b) **An ended trial while billing is off — expired (as built), or still active?** See §1b. It decides whether Pizzeria Gusto can get the email from 1 January.

(c) **"Cancelled" = paused by billing (as built)?** Or is there another place a cancellation is recorded? See §1b.
