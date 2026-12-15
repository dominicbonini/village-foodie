# emails-i18n-1f — "No upcoming events" email: your three answers applied

**Date:** 15 December 2026. **Branch:** batch-2. Uncommitted, not deployed. No migration and no database change.
The email is still **OFF** until you set `EMPTY_SCHEDULE_EMAIL=on` on the app yourself.

These are your answers to the open questions in docs/emails-i18n-1e-report.md (§1b and (a)–(c)).

---

## 1. "Cancelled" = paused by billing — confirmed, no change

That is how 1e built it: a truck that billing has paused is refused. A truck gets paused when its trial ended with no valid card on file, or when an invoice is unpaid past its pause day. Only the comment in lib/empty-schedule-eligibility.ts now records that you confirmed it.

## 2. An ended trial on Pay as you go counts as active — changed

1e refused a truck whose plan end date had passed while billing was off ("plan ended"). **That refusal is gone.**

**Who is refused now:**
- **inactive**: `trucks.active` or `trucks.is_active` is false;
- **paused by billing**: as in §1;
- **not on a plan**: Demo, Tester, an unknown plan key or a switched-off plan. This is unchanged from 1e. See the flag below.

**Who counts:** a running trial; a trial that has ended (now on Pay as you go, or Unlimited in Mexico), whether billing is on or off; Pro, Unlimited and Pay as you go, as long as billing hasn't paused them.

**Effect on the trucks from 1e:**

| Truck | Plan | Plan ends | Before (1e) | Now |
|---|---|---|---|---|
| Pizzeria Gusto (real customer) | Free trial | 31 Dec 2026 | not eligible from 1 Jan while billing is off | **stays eligible after 1 Jan** |
| Test Kitchen (slug test-kitchen, "Pizza Kitchen") | Free trial | 31 Dec 2026 | same as Gusto | stays eligible |
| Village Spice | Free trial | no end date | eligible | eligible |

None of them gets the email today: all have future events and the switch is off. The scraper's own rules also still apply: a schedule page, nothing found on it, no future events, and no such email in the last 14 days.

**Flag: Demo and Tester trucks are still excluded.** You wrote "Only paused-by-billing or inactive trucks are excluded." Taken literally, that would also let Demo and Tester trucks get the email. I kept them out because your first rule was "on trial or a paid plan", and they are neither (they are internal). Tell me if you want them included. It's a one-line change.

**Code:**
- lib/empty-schedule-eligibility.ts: the "plan ended" check and its refusal reason removed; the comments rewritten.
- app/api/scraper/empty-schedule-email/route.ts: comments only. The route still asks the rule after the switch and before sending, and still fails closed if plan or billing can't be read.

## 3. One English test copy sent to dominic@hatchgrab.com

- **Sent once**, through the app's own email code: `composeEmptyScheduleEmail` + `sendConfirmationEmail`, from hello@hatchgrab.com (sender "HatchGrab"). Brevo accepted it (`sent: true`).
- **Truck:** Test Kitchen (slug test-kitchen; its display name is "Pizza Kitchen", GB). **Greeting:** its operator's first name, Dominic. **Language:** English (en-GB).
- **Subject:** "No upcoming events showing for Pizza Kitchen".
- **The "Manage" link is real.** It opens Test Kitchen's Manage › Schedule page, because the email carries that truck's Manage link, as the real one would.
- **No stamp and no database write.** `trucks.scraper_last_empty_notify_at` is untouched (the truck was only read, inside a read-only transaction). No other address got it.
- The one-off send script ran from scripts/ and has been deleted. Before sending, it refused to send if the subject or body showed a raw message key.

If it isn't in your inbox, check spam. It comes from hello@hatchgrab.com.

---

## 4. Checks

| Check | Result |
|---|---|
| scripts/emails-i18n-1.cjs | ✅ 510/510. §7 now has 17 cases: an ended trial with billing off → sent; Pay as you go past its end date → sent; the new case, Pay as you go past its end date **and** paused → refused. The rule's label is re-pinned with the named difference (emails-i18n-1f). |
| Mutation: an "ended plan" refusal put back | caught (509/1); file restored byte for byte |
| tsc | clean |
| eslint (the two files) | clean |

## 5. Files (uncommitted)

- lib/empty-schedule-eligibility.ts
- app/api/scraper/empty-schedule-email/route.ts (comments)
- scripts/emails-i18n-1.cjs (§7 re-pinned)
- this report

## 6. Still yours

- Switching it on: `EMPTY_SCHEDULE_EMAIL=on` on the app, after the deploy (as you said).
- Demo and Tester: excluded (§2 flag); answer only if you want them in.

---

## Undo (only if Dominic asks)

No database change was made. To bring back 1e's rule, restore the "plan ended" check in lib/empty-schedule-eligibility.ts:

```ts
if (effectivePlan(truck, catalog, now).ended && billingStatus !== 'active' && billingStatus !== 'past_due') return 'plan_ended'
```

Also add `'plan_ended'` back to `EmptyScheduleRefusal`, bring back the `effectivePlan` import, and re-pin §7's three cases in scripts/emails-i18n-1.cjs. The test email can't be unsent.
