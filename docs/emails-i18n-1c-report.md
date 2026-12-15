# emails-i18n-1c — your two answers to emails-i18n-1b's questions

15 December 2026 · branch batch-2 · **not deployed, not committed** · no migration, no SQL run.

| Q | Your answer | Done |
|---|---|---|
| 1 | Leave the amber warning panels as they are | ✅ No change |
| 2 | Translate the scraper's "No upcoming events" email now. Every email an operator gets must be in their language | ✅ Moved into the app and translated into all 61 languages, plus voseo. **It is switched off until you say so (§3, question in §8)** |

Nothing in the message was garbled, and nothing contradicted anything else.

---

## 1. Q1 — the amber warning panels

No change. They keep their own amber colours. emails-i18n-1's check still lists them as the one allowed non-logo colour, so nothing else needed re-pinning.

---

## 2. Q2 — the "No upcoming events showing for {truck}" email

### 2a. What it was

- `scripts/run-scraper.js` → `checkEmptySchedule()` built it in English inside the scraper and posted it straight to Brevo.
- It went to `operators.email` when all of these were true:
  - the truck has a schedule page;
  - no future events were found;
  - no such email had gone out in the last 14 days.
- The scraper is plain JavaScript run by GitHub Actions. It cannot read message keys or the app's TypeScript helpers, so it could not be translated where it was.

### 2b. What it is now

- **The words** live in a new message group, `emailOperator.emptySchedule`, with 9 keys:
  - subject, hiName, intro, twoWays, importWay, manualWay, cta, breakLine, textLink.
- **The email is built** by the new `lib/empty-schedule-email.ts` → `composeEmptyScheduleEmail({ locale, truckName, firstName, manageUrl })`. It reuses:
  - "Hi there," (`newEvents.hi`) when there is no first name;
  - the sign-off "— The HatchGrab team · hatchgrab.com" (`newEvents.signoff`), shared with the "new events found" email.
- **It is sent** by a new route, `app/api/scraper/empty-schedule-email/route.ts`, which takes POST `{ secret, truckId }`.
  - The secret is the scraper's existing `INBOUND_SCHEDULE_SECRET`, the same one `/api/inbound-schedule` takes, so there is no new secret to set.
  - The route looks up the truck and its operator, picks the language, builds the email and sends it with `sendConfirmationEmail` from HatchGrab <hello@hatchgrab.com>. That is the same sender as before, and right-to-left languages are handled as in every other email.
- **The scraper** still decides *whether* the email is due, using the same checks and the same 14-day rule. It now posts `{ secret, truckId }` to the route and stamps `scraper_last_empty_notify_at` only when the route answers `sent: true`. It no longer contains any email text or Brevo call.

### 2c. Which language

- **Rule:** you asked for the operator's language, or else the truck's country language. Nothing stores an operator's own language: there is no column on operators or trucks, and a login's browser language isn't kept.
- **Result:** the email uses the truck's country language through `localeForTruck`, which is the same rule as the "new events found" email and the other operator emails.
- If an operator language is ever stored, `localeForTruck` is the one place to change.

### 2d. Translations

- **61 files** have all 9 keys: en-GB, the 59 language bases and es-MX. Regional files inherit as usual.
- **Argentina, Uruguay and Paraguay** have voseo overrides: "subí … pegá", "agregalos", "podés agregar eventos acá".
- **Fixed on the way:** emails-i18n-1 had missed voseo in the **welcome email** for those three countries. They now get "Usá «…»", "Revisá…", "Agregá cuándo y dónde vendés.", "Descargá…" and "Si tenés…". This adds a new `emailOperatorWelcome` overlay in es-AR / es-UY / es-PY.
- **Insert only:** no existing key changed. All 64 message files were checked against a copy taken before the round.

| Language | Subject | First way |
|---|---|---|
| en-GB | No upcoming events showing for {truck} | **Import schedule** — upload a photo, PDF, or paste your schedule text |
| fr-FR | Aucun événement à venir pour {truck} | **Importer le planning** — envoyez une photo ou un PDF, ou collez le texte de votre planning |
| es-ES | No hay próximos eventos para {truck} | **…**: sube una foto o un PDF, o pega el texto de tu agenda |
| es-AR | (inherits es-ES) | **…**: subí una foto o un PDF, o pegá el texto de tu agenda |
| de-DE | Keine kommenden Termine für {truck} | **…** – ein Foto oder PDF hochladen oder den Text Ihres Terminplans einfügen |
| ja-JP | {truck}の今後の出店予定が見つかりません | **…**：写真やPDFをアップロードするか、スケジュールの文章を貼り付けてください |
| ar-AE | لا توجد فعاليات قادمة لـ {truck} | **…** — ارفع صورة أو ملف PDF، أو الصق نص جدولك |

(The bold label in each row is the schedule tab's own button in that language. The rendered emails are in `docs/emails-i18n-1/html/empty-schedule--*.html`.)

### 2e. Small differences from the old English email

- **The two bold labels** now quote the schedule tab's real buttons, in every language: "**Import schedule**" (`manageScheduleImport.title`) and "**Add event**" (`manageScheduleEvent.addEvent`). Before, they said "Import your schedule" and "Add events manually", which are not words the page shows.
- **The logo** is now at the top (140 px), following the rule for operator emails. It is registered in `docs/brand-register.md`.
- **The button** is the logo orange #F26B1D. Before, it was #ea580c.
- **The plain-text version** now uses the same "completely fine" sentence and the same sign-off as the HTML one. Before, it had slightly different wording.
- **The link** is built from `HATCHGRAB_PUBLIC_ORIGIN` (https://www.hatchgrab.com) and the shared Manage-link helper, instead of a hand-typed URL. It points to the same place: the Manage page's Schedule tab.

Screenshots (viewed): `docs/emails-i18n-1/chromium-empty-schedule--en-GB.png` and `--ar-AE.png`. Both show the logo and the orange button; the Arabic one is laid out right to left.

---

## 3. This email has never been sent — so it is switched off

- **No Brevo key for the scraper:** the scraper only sent it when `BREVO_API_KEY` was in *its* environment. Neither scrape workflow (`.github/workflows/hatchgrab_scrape.yml`, `daily_scrape.yml`) passes that key.
- **Live read-only check today:** no truck has ever been stamped `scraper_last_empty_notify_at`. 3 trucks have a schedule page, and none would qualify today.
- **Why it is off:** moving the sending into the app, which does have the key, would have switched on an email that no operator has ever received, without anyone deciding to. So the route is **off unless `EMPTY_SCHEDULE_EMAIL=on`** is set on Vercel.
  - While it is off, the route answers `{ sent: false, reason: 'switched off' }` and the scraper stamps nothing.
  - So the 14-day clock doesn't start, and the first real email will go out normally once it is on.
- **Deploy order doesn't matter:** if the scraper runs the new code before the app has the route, it gets an error back, logs it and stamps nothing.

---

## 4. Found on the way (not changed)

- **No logo on the "new events found" email:** the sibling operator email (`app/api/inbound-schedule/route.ts`) still has no logo. It is translated already; only the logo is missing. Optional — say if you want it added.

---

## 5. Checks

| Check | Result |
|---|---|
| `scripts/emails-i18n-1.cjs`: new §6 with 13 checks (keys, 61 languages, placeholders and bold tags, voseo in both emails, each language quotes its own button labels, greeting with and without a name, plain-text link, route 401 / switched off / language / sender, scraper posts to no provider and stamps only a sent email) | **505 passed, 0 failed**. 4 deliberate breakages each caught, then restored and compared byte for byte |
| `scripts/emails-i18n-1-screens.cjs` (emails, Chromium) | 116/116 |
| `scripts/email-sender-1.cjs` | 46/46 |
| `scripts/scraper-prompts-format.cjs` | 49/49 |
| messages-keys-used · brand-register · generic-venue-guess · scraper-invented-village | 61/61 · 41/41 · 33/33 · 27/27 |
| `scripts/messages-parity.cjs` | 43 failed, all landingNew (the same as before this round) |
| `npx tsc --noEmit` | clean |
| eslint on the changed files | 0 errors. 8 older warnings in run-scraper.js |

**Re-pins (each a named difference, written in the check itself):**
- **scraper-prompts-format** — "run-scraper.js untouched since 7fcd4fc9": `checkEmptySchedule` and the old Brevo key line are cut from both sides, and the rest must still match. 1b had already broken this check (1b's colour edit was in that function); it passes again now.
- **email-sender-1** — run-scraper.js leaves its list of files that send email, and a new check proves it posts to the route and no longer to Brevo.
- **emails-i18n-1** — run-scraper.js is no longer "admin only", the new files are among the email templates, and 1b's check of the scraper's orange is replaced by §6.
- **messages-parity** (`scripts/_messages-parity-1e.cjs`) — the 9 new keys are named as moved wording. Their English came from scripts/run-scraper.js, which is outside the app source that check reads. Before this re-pin, "twoWays" failed 2 checks.

**Older failures, not caused by this round:**
- **schedules-country-parity: 71/73.** The 2 failures are "the same one email" in the bridge and screenshot checks. Its test bundle is built in development mode, and there the emails show raw message keys ("emailOperator.newEvents.subject"). Built once in production mode, the same script passes **73/73**, so the email's saved subject and text are unchanged. This is the same development-mode bundle problem already listed for order-charges, address-formats-1, money-sweep-parity and phone-parity. It started when emails-i18n-1 moved that email into message keys.
- **messages-split (2) and messages-parity (43):** landingNew / kds only, as before.

---

## 6. Files

New:
- `lib/empty-schedule-email.ts`
- `app/api/scraper/empty-schedule-email/route.ts`

Changed:
- `scripts/run-scraper.js` (checkEmptySchedule only)
- `messages/*.json`, 64 files, insert only:
  - 61 got `emailOperator.emptySchedule`;
  - es-AR / es-UY / es-PY got voseo overrides for it and for `emailOperatorWelcome`.
- `messages/ns/*` and `lib/i18n/catalog/*`, regenerated by `node scripts/split-messages.cjs`
- `docs/brand-register.md` (one row: the new email's logo)
- `scripts/emails-i18n-1.cjs`, `scripts/email-sender-1.cjs`, `scripts/scraper-prompts-format.cjs`, `scripts/_messages-parity-1e.cjs`
- `docs/emails-i18n-1/html/*` and the two new screenshots, regenerated

No migration. No SQL run. Nothing committed or deployed.

## Undo (only if Dominic asks)

- Delete the two new files.
- Restore the changed files above from before this round:
  - `scripts/run-scraper.js` → `git checkout HEAD -- scripts/run-scraper.js`, then re-apply 1b's colour edit if wanted;
  - for the messages, remove `emailOperator.emptySchedule` from the 61 files and the es-AR / es-UY / es-PY overlays, then run `node scripts/split-messages.cjs`.
- No database change to undo.

---

## 7. Memory

`emails-i18n-1` memory updated: the scraper email is now in the app and switched off, and the voseo welcome fix is done.

## 8. Questions

(a) **Switch the "No upcoming events" email on?** It has never reached an operator. To switch it on, set `EMPTY_SCHEDULE_EMAIL=on` on Vercel after deploying. Today no truck would get it. As trucks with a schedule page run out of future events, each would get it at most once every 14 days, in its country's language.

(b) Optional: add the logo to the "new events found" email too (§4)?
