# followups-28dec — report

28 December 2026 · branch `batch-2` · nothing deployed, nothing pushed.

## 1. Summary

| # | Item | Result |
|---|------|--------|
| 1 | Screenshots | 7 shots in `~/Downloads/hatchgrab-review-26dec/demo-emails/`, plus a "Demo emails" section at the top of `index.html`. 5 things look wrong (§2.4); none were fixed. |
| 2 | Privacy draft | Your demo stop-list line is added to the pending draft in this report only. The full draft is in §3. The live policy, `PRIVACY_UPDATED` (25 December 2026) and `TERMS_VERSION` (2026-12-25) are unchanged. One wording point for you to decide (§3.3). |
| 3 | Google test | `scripts/google-key-check.cjs` didn't exist yet, so I saved it, byte-identical to the script in `docs/google-key-check-1-report.md`. I did not run it. It's registered in `scripts/harnesses.json` as a by-hand tool. |
| 4 | Git | Committed on `batch-2`, and local `main` fast-forwarded to it. Not pushed (§6). |

No garbled text found. No two instructions contradict each other, but two points needed care:
- **Pressing the button vs "no live data writes".** I pressed the Admin button against fixtures only (§2.2). Nothing was written to the live database and no email was sent.
- **The privacy line says "we keep your email address".** The stop list actually keeps only a scrambled (SHA-256) version of the address. Your line is kept exactly as given. An alternative is in §3.3.

## 2. Screenshots (item 1)

### 2.1 Files

All seven are in `~/Downloads/hatchgrab-review-26dec/demo-emails/`, and I looked at each one.

| File | What |
|------|------|
| `01-stop-confirmation-phone.png` | "Stop these emails" confirmation page, 390 |
| `01-stop-confirmation-desktop.png` | same, 1280 |
| `02-admin-demos-before-phone.png` | Admin › Demos, "No more demo emails" link, 390 |
| `02-admin-demos-before-desktop.png` | same, 1280 |
| `03-admin-demos-after-phone.png` | after pressing it: grey "Demo emails stopped", 390 |
| `03-admin-demos-after-desktop.png` | same, 1280 |
| `04-demo-link-email-phone.png` | the new demo link email at phone width (390) |

Changes to `index.html`:
- A new section, "Demo emails — demo-emails-dedupe-2 (28 December 2026)", sits at the top. It has its own orange-brown frame and is the first link in the nav.
- The subtitle now ends "+ demo-emails-dedupe-2 (28 Dec)", and the image count went from 98 to 105.
- The section has three blocks (stop page, Admin before/after, email), each with a "Check:" line, plus a "Looks wrong (not fixed)" list.
- I checked the page in a browser: 0 broken images.
- The original page is backed up at /private/tmp/claude-501/s/642758041570/scratchpad/fu28/index.before.html.

### 2.2 How the shots were made (no live writes)

The fixture address throughout is `sam.fixture@example.test`, which is made up.

**Stop page and email** — script: /private/tmp/claude-501/s/642758041570/scratchpad/fu28/render.cjs
- The real code is bundled and run in-process: the `GET /api/demo/email-stop` route, `demoEmailHash`, `stopSignature` and `sendDemoLinkEmail`.
- It runs over an in-memory fake database that has a `demo_email_stops` table, with a fixture signing secret.
- `fetch` is replaced by a recorder, so no email left the machine.
- A correctly signed link returned 200 and added one row to the **fake** table. A badly signed link returned 404.
- The email's HTML is exactly what `sendDemoLinkEmail` hands to the mail provider. For the screenshot only, the logo points at the local file and a From/Subject strip is added on top.
- Subject: "Your HatchGrab demo link". The date shows in bold: "We'll keep your demo until **11 January 2027**, then delete it…".

**Admin › Demos** — script: /private/tmp/claude-501/s/642758041570/scratchpad/fu28/shots.cjs
- This is the real `/admin?tab=demos` page on the local dev server.
- Every `/api` call was answered from fixtures by the browser script. Two demo rows: one with the fixture address, one with no address.
- Pressing the link opened the real confirm dialog: `No more demo emails to sam.fixture@example.test? (No founder email, no "will be deleted" reminder, for any of its demos.)`
- The page then sent `{"action":"stop_emails","truckId":"demo-fixture1"}`. The fixture answered it, and the row flipped to "Demo emails stopped".
- Any other non-GET request was blocked, so nothing reached the database.

One headless Chromium handled all seven shots and was closed at the end. No sideways scrolling showed up at either width.

### 2.3 A note for future harnesses

Messages are precompiled (`experimental.messages.precompile`). Because of that, a render-kit bundle built in **development** mode can't format messages that take arguments, such as `{date}`. It throws INVALID_MESSAGE and the key comes back instead of the text.

Building with `define: { 'process.env.NODE_ENV': '"production"' }` fixes it (emails-i18n-1 does this with `PROD`).

The demo-emails-dedupe-2 harness builds in development mode, so its bold-date check falls back to use-intl. It still passes, but it would be a truer check with `PROD`. I didn't change it.

### 2.4 Looks wrong (not fixed)

1. **Admin phone card (02/03):** "18 items" breaks as "1" / "8 items" across two lines, because that line uses `break-all`. This was already the case before; the new link sits right under it. The address does the same in the desktop Email cell (it breaks as "example." / "test").
2. **Admin header on phone (02/03):** "Refresh" overlaps "Platform admin". Already the case before.
3. **Admin desktop 1280 (02/03):** the table is wider than the window. Follow-up, Questions, files and Expires sit off to the right inside the table's own sideways scroll. Already the case before.
4. **Stop page (01):** very bare. It has no logo, no link to hatchgrab.com, doesn't say which address was stopped, and has no undo. It works, but it may feel abrupt.
5. **"Demo emails stopped" (03):** it's 11px light grey and easy to miss, and Admin has no way to undo a stop.

The demo link email itself (04) looks fine.

## 3. Pending privacy draft (item 2) — for approval in one go

This is a draft only. `content/legal/privacy-policy.md`, its 54 translations, `PRIVACY_UPDATED` and `TERMS_VERSION` are unchanged.

The pending draft has two parts:
- the loyalty paragraphs, as amended in loyalty-3 (from `docs/loyalty-3-report.md`);
- the new demo line.

### 3.1 Section 4 ("If you ordered from a food truck"): after the review-request paragraph, add

> **Loyalty cards.** If a food truck offers a loyalty card, you get one stamp per visit when an order with your email address or phone number is collected or delivered, and a reward after the number of stamps the truck sets. Your card can be linked to your email address and/or your phone number, but we don't store either for it: we keep a scrambled version of each, your stamp count, the rewards you have earned and used, and which orders earned a stamp. We email you once when a reward is ready, on the truck's behalf (only if the card has an email address; we never text you about it). We delete the record of which orders earned a stamp after 12 months, and your whole card — with any unused reward — after 24 months with no stamp or reward used. The truck can see your name, email or phone number, stamps and rewards. The truck decides whether to offer a loyalty card, and we run it on the truck's behalf.
>
> **Apple Wallet and Google Wallet.** If you add your loyalty card to Apple Wallet or Google Wallet, we create the pass only when you tap the button. The pass shows your stamps and rewards, never your email address or phone number; its QR code is a random code. To keep the pass up to date, Apple Wallet gives us a device identifier and a notification address for that pass, which we keep until you remove the pass or your card is deleted; with Google Wallet, Google stores the pass on our behalf. Apple and Google handle the pass under their own privacy policies.

### 3.2 Section 5, "If you try the HatchGrab demo": after "After your demo, our founder may send you one email to ask if you have any questions.", add

> If you ask us to stop demo emails, we keep your email address on a stop list so we don't email you again.

So that paragraph would read:

> After your demo, our founder may send you one email to ask if you have any questions. If you ask us to stop demo emails, we keep your email address on a stop list so we don't email you again.

### 3.3 Decision for you: the stop list keeps a scrambled address, not the address

What's actually stored:
- `demo_email_stops` (migration 20261194) holds only a SHA-256 hash of the address, the date and how the stop was made (link or Admin).
- The same goes for an Admin "No more demo emails".

So "we keep your email address" says more than we do. It's not wrong in a way that harms anyone, but it doesn't match what we store.

To match the loyalty wording, which already says "a scrambled version", you could use:

> If you ask us to stop demo emails, we keep a scrambled version of your email address on a stop list so we don't email you again.

Two optional extras, only if you want them:
- **Section 7 retention list:** add a bullet: "**Demo email stop list:** a scrambled version of your email address, kept for as long as the stop applies (with no end date), so we don't email you again." Today section 7 says nothing about how long the stop list is kept.
- **Section 5, line 119:** this line ("We delete your demo email, the menu file and the demo itself when the demo expires…") stays true either way. The address itself is still deleted; only the scrambled version stays. No change needed.

The decision is yours. I've kept your line exactly as given in §3.2.

### 3.4 After you approve

As for reviews-1, these follow your approval:
- the 54 translations;
- "Last updated";
- `PRIVACY_UPDATED`;
- `TERMS_VERSION`.

## 4. Google test script (item 3)

- `scripts/google-key-check.cjs` didn't exist, so I saved it. It's the script from `docs/google-key-check-1-report.md`, 55 lines; `diff` against the report's copy shows they're identical. **I did not run it.**
- It calls the app's own functions:
  - Geocoding (`lib/delivery/geo.ts`);
  - Places API (New) autocomplete (`lib/places.ts`);
  - Places API (New) Text Search (`lib/reviews/settings.ts`).
- It prints only:
  - whether `GOOGLE_MAPS_API_KEY` is set or not set, with its last 4 characters;
  - then OK, or Google's error status, for each call.
- It never prints the key, a URL or a header.
- Its header comment is unchanged from the report and gives the run command you were given in google-key-check-1. You run it by hand.
- **Registry:** I added it to the `operational_read_only` group in `scripts/harnesses.json`, with a reason: it makes real calls to Google, by hand only, and a sweep never runs it. Otherwise the runner would have listed it as unregistered.
- Separately, 88 older scripts are already unregistered. That check only reports them and never fails. I left them alone.

## 5. Process

- **caffeinate:** started as PID 38428 and killed at the end.
- **Dev server:** none was running, so I started one for the Admin shots and stopped it afterwards. Port 3000 is free.
- **Browser:** one headless Chromium at a time, closed after each check.
- **Rules followed:**
  - nothing ran in parallel and there was no production build;
  - no `.env*` file was opened or read;
  - GB only, and only fixture data. No live truck was touched; Admin used made-up demo rows.
- **Database:** no live writes, no migrations. The Supabase MCP was not used this time.
- **Left running:** nothing.

## 6. Git

On `batch-2`, one commit holds:
- `scripts/google-key-check.cjs`;
- `scripts/harnesses.json`;
- this report.

Local `main` was fast-forwarded to it (`git fetch . batch-2:main`). **Not pushed.**

Not committed, on purpose:
- `docs/google-key-check-1-report.md`, `docs/demo-origin-report.md`, `docs/gemini-claims-check-report.md` and `docs/review-shots-26dec-report.md` stay untracked;
- the screenshots and the review page are in `~/Downloads`, outside the repo;
- the two scratch scripts stay in the scratchpad.
