# emails-i18n-1d — the "No upcoming events" email: who would get it, how often, and what it says

15 December 2026 · branch batch-2 · **nothing changed in this round**: no code, no messages, no SQL writes. Not deployed, not committed.

The email stays **off**, as you said. It stays off until `EMPTY_SCHEDULE_EMAIL=on` is set on Vercel. You'll decide after deploying.

The facts below come from the code (`scripts/run-scraper.js`, `app/api/scraper/empty-schedule-email/route.ts`) and from three read-only checks on the live database today.

---

## 1. Who would get it

**Only trucks that have a HatchGrab account. Never discovery trucks.**

- **Discovery trucks can't get it.** They live in their own table (`discovery_trucks`), and the daily discovery scrape (`daily_scrape.yml`, `SCRAPE_MODE: discovery`) never calls the email check. The email check only runs in the HatchGrab truck pass (`hatchgrab_scrape.yml`). That pass reads the `trucks` table, which holds only trucks with an account.
- **A truck can only get it if all of these hold:**
  1. It has a schedule page web address (`schedule_url`).
  2. Its schedule source is set to automatic (`scraper_preference` = `auto` or `both`). Trucks set to "manual" are never scraped, so they never get it.
  3. On a scrape, **both** ways of reading the page found **no events at all**.
  4. It has **no future events** in HatchGrab. Confirmed and unconfirmed events count; cancelled and closed ones don't.
  5. It hasn't had this email in the last 14 days (§2).
  6. Its operator has an email address. The email goes to the operator's account email (`operators.email`), not to the truck's contact email.
- **What isn't checked:** active / inactive, plan, trial, customer flag or test truck. A paused truck, or one whose trial ended, would still get it if rules 1–6 hold. Say if you want the email limited to, say, active trucks (question (b), §4).
- **Several trucks, several emails:** an operator with two trucks can get one email per truck.

**Today (live, read-only):**

| Truck | Country | Schedule source | Future events | Customer flag | Would get it today? |
|---|---|---|---|---|---|
| Pizzeria Gusto | GB | automatic | 3 | yes | No |
| Test Kitchen (test-truck) | GB | automatic | 4 | no | No |
| Village Spice | GB | automatic | 5 | no | No |

- These 3 are the only trucks that could ever get it right now, with 3 different operators.
- The other 10 trucks are on "manual" with no schedule page.
- No truck has ever been sent it (`scraper_last_empty_notify_at` is empty for all of them).
- **Pizzeria Gusto is a real customer.** If its page ever shows no events and its last HatchGrab event passes, it would be the first to get one.

---

## 2. How often it can go to the same truck

**At most once every 14 days per truck.**

- **How often the check runs:** the HatchGrab scrape fires every hour. Each truck is only scraped when it is due, about 3 times a day at the usual setting (`scrape_times_per_day` = 3). Every scrape that finds nothing runs the email check, but the check stops if the truck was emailed less than 14 days ago.
- **How the 14 days are counted:** they start from the moment an email is *actually sent*. The app tells the scraper "sent"; only then is `scraper_last_empty_notify_at` stamped. While the switch is off, nothing is stamped, so turning it on doesn't start with a backlog.
- **When it stops:** as soon as the truck has one future event again, whether added by hand, imported, or found on the page. If the page stays empty and no event is added, the operator gets a reminder every 14 days, indefinitely. That matches the email's own line, "we'll check again in a couple of weeks".
- **One edge case:** if the email is sent but the stamp then fails to save (a database error at that moment), the next scrape, a few hours later, could send it again. This is rare. The old version had the same gap.
- **A one-truck manual scrape** (`SCRAPE_TRUCK_ID`) follows the same 14-day rule.

---

## 3. The English email

**Subject:** No upcoming events showing for Forno Lupo

(The truck name and "Sam" are the check's sample values; the real email uses the truck's name and the operator's first name, or "Hi there," when none is stored.)

**Email (HTML), top to bottom:**

> *[HatchGrab logo]*
>
> Hi Sam,
>
> We checked your schedule but couldn't find any upcoming events listed.
>
> If you've got dates coming up, you can add them in two ways:
>
> - **Import schedule** — upload a photo, PDF, or paste your schedule text
> - **Add event** — add them one at a time
>
> **[ Go to your schedule → ]** *(orange button → the Manage page's Schedule tab)*
>
> If you're taking a break that's completely fine — we'll check again in a couple of weeks.
>
> <sub>— The HatchGrab team · hatchgrab.com</sub>

Screenshot: `docs/emails-i18n-1/chromium-empty-schedule--en-GB.png`. The full HTML is in `docs/emails-i18n-1/html/empty-schedule--en-GB.html`.

**Plain-text version** (for mail apps that don't show HTML):

```
Hi Sam,

We checked your schedule but couldn't find any upcoming events listed.

You can add events at: https://www.hatchgrab.com/manage/<truck's token>?tab=schedule

If you're taking a break that's completely fine — we'll check again in a couple of weeks.

— The HatchGrab team · hatchgrab.com
```

**Sender:** HatchGrab <hello@hatchgrab.com>.

**One wording point you may want to change before switching it on:** "**Add event** — add them one at a time". The bold words are the Schedule tab's real button, "Add event" (singular), so "them" reads slightly oddly after it. A possible fix is "**Add event** — add your dates one at a time". The key has never been deployed, so it can still be edited in all languages. It is not changed in this round.

---

## 4. Questions (for after the deploy)

(a) Switch the email on (`EMPTY_SCHEDULE_EMAIL=on` on Vercel)? It stays off until you say.

(b) Limit it to some trucks, for example only active trucks, or only trucks with a current plan or trial? Today nothing filters on that (§1).

(c) Change "**Add event** — add them one at a time" to "**Add event** — add your dates one at a time", in all languages?

---

## Checks run

Three read-only queries on the live database, each inside `begin transaction read only … rollback`:
- which trucks have a schedule page, their schedule source, operator and email, future events and last-email stamp;
- the customer / active / plan flags of those trucks, and the discovery table names;
- the event status counts, and how many operators own the trucks the check covers.

No writes. Scratch scripts are in /private/tmp/claude-501/s/461505140592/scratchpad (es-who.cjs, es-who2.cjs, es-who3.cjs).

## Undo (only if Dominic asks)

Nothing to undo: this round changed no files except this report and memory.
