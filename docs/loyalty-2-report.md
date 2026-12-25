# loyalty-2 — Stamp cards, and Apple Wallet / Google Wallet

**25 December 2026 · branch `batch-2` · NOT deployed, NOT pushed, NOT merged · local `main` moved to `batch-2` (no push).**

| Commit | What |
|---|---|
| `834934a3` | migrations 20261186 (stamp-card rules) and 20261187 (Pay as you go = off) |
| `7a1d4e30` | migration 20261188 (Wallet passes) |
| `82dded04` | all the code, screens, translations and checks |
| (next commit) | this report and `docs/reviews-1-report.md` |

**Migrations:** 20261186 **RUN** (self-check passed) · 20261188 **RUN** (self-check passed) · 20261187 **NOT run — run it straight after the deploy.**

**The global switch `platform_switches.loyalty_enabled` is still `false`** (re-read after the last migration). Nothing changes for any truck
until you switch it on. The live loyalty tables are empty: no check wrote to the shared database. Every check ran on a fake database or on
fixtures. The screens used the test truck's real menu read-only, plus a local-only cookie (`hg-loyalty-local=on`), which works on the dev
server only and is ignored by a production build.

---

## 1. Summary

### Stage 1 — stamp card, checkout, kitchen (built and checked)

**Who gets it**
- **Plans:** Pro and Unlimited only. On Pay as you go, Manage › Settings › Loyalty shows the section locked with "Available on Pro and
  Unlimited". It uses the same helper as forecasting: `truckCan(truck, catalog, 'loyalty')`.
- **Downgrade:** no new stamps; rewards already earned still work.

**Earning stamps**
- A stamp is added when an order with an email is **collected or delivered** (the reviews rule). The total must be above zero and the
  order not refunded.
- **One stamp per customer per scheduled event**, keyed on the event ID.
- Orders with no event: one stamp per customer per truck per day, on the truck's clock. Only **1 of the last 724 orders** had no event ID.
- A walk-up earns a stamp only if staff typed an email. There is no new step at the hatch.

**Identity:** email only. The card key is still the keyed hash of (truck + normalised email). The email is not stored for loyalty.

**Rewards**
- Earned at the threshold; extra stamps carry over.
- Each reward keeps the terms it was earned under (type, dish, price then, words).
- **Target lowered:** a customer who already has enough gets the reward with their next stamp.
- **Target raised:** the current card keeps its old target; the next card uses the new one.
- **Expiry setting:** 3 / 6 / 12 months / no expiry (default 12). The use-by date is stored on each reward (empty = no expiry).

**Refunds and limits**
- A full refund or a cancellation takes that order's stamp back. If the order used a reward, the reward comes back. Partial refunds change
  nothing.
- **One offer per order:** a reward and a promo code never combine (refused on the server too).

**The reward dish**
- Deleting it is blocked while an unexpired reward points at it: "{n} customers have this as a reward. Hide it from the menu instead."
- If it is hidden from the menu, the customer can choose any dish up to its old price.

**Switching off and old cards**
- Switching off pauses it: no new stamps, and earned rewards still work.
- A card with no stamp **and** no redemption for 24 months is deleted, with its unused rewards (your Q1 = A). Stamp history still goes at
  12 months.

**Checkout lookup:** about 10 lookups per IP per 10 minutes, then it silently shows nothing. It only ever returns a READY reward. There is no
public lookup endpoint.

**Stamp style**
- Your logo, converted on the server into one black mark on white and cached.
- A logo that doesn't work small switches to an icon automatically, with your message in Settings.
- No logo: an icon from the cuisine, else a star.
- Ten original icons: pizza, burger, coffee, taco, ice cream, noodles, cake, star, heart and flame.

**Screens, as you specified:** Manage › Settings › Loyalty (laptop and phone, live preview), the confirmation card, the checkout box, the
kitchen "LOYALTY" badge, "(LOYALTY)" on printed tickets, and "{reward} (stamp card reward)" at £0 for the customer.

**Reward-ready email:** no links except the standard privacy footer (your Q2 = A). It is in the order's language and held from 21:00 to 08:00.

**Translations:** every new string is in all 54 used language bases, plus regional overrides (es-MX, es-AR/UY/PY voseo, de-CH, en-US). The
five unused bases are untouched.

### Stage 2 — Apple Wallet and Google Wallet (built behind environment variables, tested with mocked signing)

**Today, with no variables set:** the buttons are hidden, the routes answer 404 and the loyalty job pushes nothing. Nothing breaks (checked).

**The buttons**
- They sit under the stamp card on the confirmation.
- An iPhone sees Apple only, an Android phone Google only, a laptop both.
- Google is hidden in countries where Google Wallet isn't offered. The list is in config, copied from Google's page today (§9).
- A pass is created only when the button is tapped.
- A customer who deleted their pass can add it again from their next confirmation. They get the same pass, with the same serial.

**Apple**
- A store-card .pkpass with a PKCS#7 signature (verified with openssl against test certificates).
- A strip image of the stamps, drawn on the server.
- The fields you listed: STAMPS "4 of 8", REWARD, TO GO "4 more", and "use by {date}" when a reward is ready.
- A random, revocable QR token. It is never the email or the card key.
- The full web service: register, unregister, serials, latest pass and log.
- APNs pushes on a stamp, a redemption, an expiry, and a logo, colour or name change.
- Labels are in the order's language. The pass never expires.

**Google**
- One LoyaltyClass per truck (logo, colour, name).
- One LoyaltyObject per card, created on tap.
- A signed JWT save link.
- PATCH updates on the same events.
- The same fields, QR and language rules as Apple.

**Source of truth:** HatchGrab stays the only source of truth. A pass is rebuilt from the card every time.

---

## 2. Flags — read these first

**Your attention needed**
- **A. There is no colour column for trucks.** The card colour is taken from the truck's logo; with no logo it is a burnt orange
  (`#C2410C`). Please confirm this is acceptable, or say where the truck's colour should come from (Open item 1).
- **B. The Apple badge is a placeholder.** Apple's badge download needs an Apple Developer Program login, and its licence only covers
  members. `public/wallet/add-to-apple-wallet.svg` is a plain black "Add to Apple Wallet" box, marked PLACEHOLDER inside the file. Replace it
  with Apple's official US/UK-English SVG **before you set the Apple variables** (§8, step 10). Until then the Apple button never shows, so
  the placeholder is never seen.
- **C. Google's badge is Google's official en-GB "Add to Google Wallet" button**, unaltered (a check pins its bytes). It is the English
  artwork in every language; only the alt text is translated. Google's localised buttons are in the same zip if you want them later.
- **D. Wallet updates come from the existing 10-minute loyalty job,** so a pass can lag up to 10 minutes behind a stamp.
- **E. No separate APNs key is needed.** Apple Wallet pass updates are pushed with the Pass Type ID certificate itself (topic = the Pass Type
  ID). Your brief mentioned an APNs key; §8 explains.

**How rules were applied where the brief left a choice**
- **F. Cancellations restore rewards too,** not only full refunds, to match how stamps are taken back.
- **G. The reward email goes to the email on the order that earned the reward.** Loyalty doesn't store email, so this is the only address there is.
- **H. Promo codes:** there is no promo-code box at checkout today (`appliedCode` is always empty). The clash message and the server refusal
  are both built, so this rule works if a code box comes back.
- **I. The checkout lookup is a POST tied to a checkout** (`/api/orders/loyalty-reward`: truck, email, checkout ref). There is no GET or
  public lookup.
- **J. Hidden vs sold out.** If the dish is hidden from the menu or deleted, the customer chooses any dish up to its old price. If it is on
  the menu but sold out: "{dish} is sold out. Your reward is saved for next time."
- **K. The free dish is added plain.** It has no modifiers, and extras can't be added to it.
- **L. An order made wholly free by a reward can't be paid by card** (a card can't be charged nothing). It goes as a £0 pay-at-the-truck
  order, which earns no stamp (total not above zero).
- **M. A money-off reward appears as a discount line** ("Reward: …") in the basket and on the confirmation, not as an item line. That is
  the only way to show money off.
- **N. "You'll earn 1 stamp when you collect this order."** is your exact English, so delivery orders say "collect" too.
- **O. The confirmation card shows the stamp count to anyone who has the order link.** The link contains an unguessable order key, and the
  Wallet buttons have the same exposure. The checkout itself never reveals stamps.
- **P. Stamps count from the day the truck switches it on.** loyalty-1's backfill function exists but is never called.

**Other notes**
- **Q. New dependency: `sharp` 0.35.6** (logo mark and Wallet strip). Next keeps it outside the server bundle by default, and Vercel supports
  it. Harnesses now keep it outside their bundles too (§6).
- **R. The migration runner refreshed three marketing caches on www.hatchgrab.com after 20261188,** as it always does (stale-while-
  revalidate, no stampede). Mentioned only because of the 23 December outage.
- **S. Problems found that loyalty-2 didn't cause (not fixed):**
  - The till-pack-2 undo patch no longer applies to `app/api/dashboard/action/route.ts` (2 of 17 hunks fail). It breaks byte-compare checks
    in loyalty-1 §13 (re-pinned around it) and costs-accounts-1.
  - messages-parity has 63 failures, exactly as at the previous commit (reviews-1, forecast-ui-1 and landing words).
  - 76 other harnesses fail exactly as they did before loyalty-2 (§6).
- **T. The reference manual was not updated** (the brief didn't ask). The open items are in §10 for the next manual round.

---

## 3. Your decisions, and where each lives

| Decision | Where |
|---|---|
| Q1 = A: a card goes after 24 months with no stamp AND no redemption; stamps at 12 months | `lib/loyalty/retention.ts` (uses `last_redeemed_at`, new in 20261186) |
| Q2 = A: the reward email keeps the privacy footer link, no other links | `lib/loyalty/email.ts`; checked in `scripts/loyalty-2.cjs` §17 |
| Q3 = B: privacy wording drafted here only; live policy and TERMS_VERSION untouched | §7 below |
| Pro and Unlimited only, same gate as forecasting | `truckCan(…, 'loyalty')`; 20261187 sets Pay as you go = off after the deploy |
| One stamp per event, else per truck-local day | `visit_key` + unique index (20261186); `lib/loyalty/run.ts` |
| Global switch stays off | `platform_switches` untouched by both migrations; checked |

---

## 4. Migrations (SQL)

### 4.1 20261186 — RUN (`supabase/migrations/20261186_loyalty_2.sql`, committed in `834934a3`)

Additive only:
- new columns on `truck_loyalty_settings`, `loyalty_cards`, `loyalty_stamps` and `loyalty_rewards`, with their checks and indexes;
- five new service-role functions: `loyalty_apply_stamp_2`, `loyalty_claim_reward`, `loyalty_release_claim`, `loyalty_redeem_reward_2`
  and `loyalty_restore_reward`;
- a self-check that always rolls back.

loyalty-1's three functions are unchanged, so today's live code keeps working. The full SQL is in the file and in the chat reply.

### 4.2 20261187 — run straight AFTER the deploy (`supabase/migrations/20261187_loyalty_2_plans.sql`)

```sql
begin;
insert into public.plan_features (plan_key, feature, enabled) values ('payg', 'loyalty', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();
-- + a check that only the payg row exists
commit;
```

Today's live code doesn't know the `loyalty` feature key, so this row waits for the deploy (as forecasting's 20261184 did).

### 4.3 20261188 — RUN (`supabase/migrations/20261188_loyalty_2_wallet.sql`, committed in `7a1d4e30`)

Two new tables and one function. Nothing existing changed.
- `loyalty_passes`: one per card and platform. Random serial, auth token and QR token; the pass's language; the last pushed state.
  Cascades from the card and the truck.
- `loyalty_pass_devices`: Apple device registrations. Cascades from the pass.
- `loyalty_card_for_pass(truck, customer_key)`: returns the existing card, or a new empty one, for a customer with no stamp yet.
- RLS is on, with nothing granted to anon or authenticated users; service role only.
- A self-check that always rolls back.

Verified afterwards (read-only):
- both tables have RLS on;
- anon and logged-in users can't select;
- anon can't run the function;
- the service role can;
- 0 passes and 0 devices;
- the global switch is `false`.

---

## 5. Checks — results

| Check | Result |
|---|---|
| `scripts/loyalty-2.cjs` (stage 1 rules §1–17, translations §18) | **121 passed, 0 failed** |
| `scripts/loyalty-2-wallet.cjs` (stage 2: no-env, PKCS#7, .pkpass, language, tap, web service, pushes, Google, buttons) | **87 passed, 0 failed** |
| `scripts/loyalty-2-screens.cjs` (GB, 390 and 1280 px: settings with logo / icons / Pay as you go locked / money off / logo fallback, checkout box and used reward, confirmation and reward-ready) | **130 passed, 0 failed** (screens in `docs/loyalty-2/screens-*.png`, git-ignored) |
| `scripts/loyalty-1.cjs` (re-pinned) | **81 passed, 0 failed** |
| `scripts/reviews-1.cjs` · `reviews-weather-1.cjs` · `emails-i18n-1.cjs` · `till-pack-4.cjs` · `delivery-2.cjs` | 88/88 · 79/79 · 511/511 · 56/56 · 75/75 |
| `npx tsc --noEmit` | clean |
| eslint on every line loyalty-2 added | clean (older lines in those files have older warnings) |
| `messages-parity` | 63 failed — **the same 63 as the previous commit**; loyalty-2 adds none |
| `split-messages --check` | ✓ (135 namespaces; new `walletPass`) |
| openssl `cms -verify` on the pass signature (test CA) | Verification successful; refused for a changed manifest |

**What the checks cover, by your list:**
- earning, the one-per-event rule, and walk-ups with and without an email;
- the threshold lowered and raised;
- expiry, including no expiry;
- full and partial refunds, reward restore, the promo clash, sold out, a hidden dish and the delete block;
- downgrade, switch off and the rate limit;
- logo conversion plus fallback;
- the kitchen badge, the printed ticket and the email;
- the Pay as you go locked view.

All in loyalty-2.cjs §2–17 and the screens.

**Service screen and ordering flow unchanged:** the 122 listed harnesses that read any file loyalty-2 changed were re-run (§6).

---

## 6. The wider re-run, and re-pins

I re-ran the 122 listed harnesses that read a file loyalty-2 changed, one at a time through `scripts/run-harnesses.cjs` (its safety screen
passed). I compared every failure with the same harness at the previous commit (`7a1d4e30`, a clean worktree):

**Failures loyalty-2 caused, all fixed:**
- **`sharp` in harness bundles:** esbuild picked sharp's ESM build, which a CommonJS bundle can't load. This crashed loyalty-1,
  france-notes-1, france-receipts-1, language-phase-1a and phase3-screens. Fixed by keeping `sharp` external in `scripts/_render-kit.cjs`,
  `france-notes-1.cjs` and `france-receipts-1.cjs` (as Next does). All five now give exactly their previous results.
- **`components/loyalty/OrderStampCard.tsx`** didn't import its message catalogue (messages-split). Fixed in the component.

**Re-pins, marked ⚠️ RE-PINNED (loyalty-2):**
- `loyalty-1.cjs`:
  - expiry now 3/6/12 months;
  - the 24-month rule counts redemptions (cards c-red and c-mid kept);
  - importers list;
  - store-write check (one notify-column update);
  - the Wallet routes and `lib/loyalty/wallet/`;
  - the §13 byte compare now checks only loyalty-1's own commits, because of the till-pack-2 break (flag S).
- `reviews-1.cjs`: the review actions' slice now ends where the loyalty block starts (the stamp card is plan-gated; reviews aren't).
- `reviews-weather-1.cjs`: lib/loyalty's email, run and Wallet files may import lib/reviews (the shared key and the 21:00–08:00 hold, as
  your brief asked).
- `emails-i18n-1.cjs`: `lib/loyalty/email.ts` listed as a customer email sender, and its template scanned.
- `_messages-parity-1e.cjs`: loyalty-2's 88 new English strings named as new wording (list: `docs/loyalty-2/strings-en.json`).
- `till-pack-4.cjs` I7 counted uncommitted files; it passes since the commit.

**Still failing exactly as before loyalty-2 (76, not caused by it, not touched):** address-formats-1, allergen-card-country, anz-1, audit-fixes,
batch-reservation-edit-lock, batch-reservation-writers, billing-1, billing-2, brand-register, canada-1, canada-2, competitor-features-2,
contact-1, copy-truth-1, costs-accounts-1, country-settings-parity, currency-registry, cwv-2, demo-2, dot-overlap-labels, enquiries-backend-1,
europe-settings, event-pricing, event-types, features-list-1, france-1, france-notes-1, france-receipts-1, france-records-1, france-vat-1,
ireland-2, language-phase-0, language-phase-1a, legal-follow-ups, legal-languages-1, longer-intervals-1, messages-split (3 old), money-sweep-
parity, native-prices, order-charges, paperwork-1, pending-card-buttons, pending-card-render, perf-1, phase3-screens, phone-parity,
place-pictures, places-tab, plan-features-config, plans-data-model, pricing-copy-4, pricing-pages, printing-escpos-identity,
ready-press-one-press, schedule-graphics-places, schedules-country-parity, screenshot-truck-details, seo-geo-2, signup-country, site-chrome-1,
slot-interval-grid-routing, social-posts, store-badges-1, tidy-1, tidy-2, till-pack-2, till-pack-5-6, time-dates-parity, trial-column-1,
us-polish-batch, us-readiness, us-rehearsal-fixes, us-unpriced-country, weekly-post, world-countries-1, world-countries-2.

Common causes seen:
- the till-pack-2 undo break;
- `MenuPageCards.tsx`'s CSS module in esbuild builds;
- `Intl.ListFormat` typing;
- development-precompiled messages (INVALID_MESSAGE);
- stale `.next` CSS for the pending-card screens. I checked these against the previous commit using the same `.next`, and the results are
  byte-for-byte the same.

These deserve their own clean-up pass (Open item 9).

**Undo chain:** `scripts/_named-loyalty-2.cjs` is the newest link (fixture `scripts/fixtures/loyalty-2-edits.json`, 74 edits in 15 files,
round-trip checked). delivery-2, which walks the chain, passes 75/75.

---

## 7. Privacy policy — draft only (your Q3 = B; the live policy and TERMS_VERSION are NOT changed)

Suggested for section 4, after the review-request paragraph:

> **Stamp cards.** If a food truck has switched on a stamp card, you get one stamp per visit when an order with your email address is
> collected or delivered, and a reward after the number of stamps the truck sets. Your card is linked to your email, but we don't store the
> address for it: we keep a scrambled version of your email address, your stamp count, the rewards you have earned and used, and which orders
> earned a stamp. We email you once when a reward is ready, on the truck's behalf. We delete the record of which orders earned a stamp after
> 12 months, and your whole card — with any unused reward — after 24 months with no stamp or reward used. The truck decides to run a stamp
> card; we run it for it.
>
> **Apple Wallet and Google Wallet.** If you add your stamp card to Apple Wallet or Google Wallet, we create the pass only when you tap the
> button. The pass shows your stamps and rewards, never your email address; its QR code is a random code, not your email. To keep the pass
> up to date, Apple Wallet gives us a device identifier and a notification address for that pass, which we keep until you remove the pass or
> your card is deleted; with Google Wallet, Google stores the pass on our behalf. Apple and Google handle the pass under their own privacy
> policies.

When you approve it, the 54 translations, "Last updated", PRIVACY_UPDATED and TERMS_VERSION follow, as for reviews-1.

---

## 8. What you need to do for Wallet (plain steps)

### 8.1 Environment variables to provide (Vercel › Project › Settings › Environment Variables, Production; then deploy)

| Variable | What it is |
|---|---|
| `APPLE_WALLET_PASS_TYPE_ID` | your Pass Type ID, e.g. `pass.com.hatchgrab.stampcard` |
| `APPLE_WALLET_TEAM_ID` | your 10-character Apple Team ID |
| `APPLE_WALLET_CERT_PEM` | the Pass Type ID certificate, as PEM text (or the PEM base64-encoded) |
| `APPLE_WALLET_KEY_PEM` | that certificate's private key, PEM (or base64) |
| `APPLE_WALLET_WWDR_PEM` | Apple's WWDR intermediate certificate (G4), PEM (or base64) |
| `APPLE_WALLET_KEY_PASSPHRASE` | optional, only if the private key has a password |
| `GOOGLE_WALLET_ISSUER_ID` | the numeric Issuer ID from the Google Pay & Wallet Console |
| `GOOGLE_WALLET_SA_EMAIL` | the service account's email (`client_email` in its JSON key) |
| `GOOGLE_WALLET_SA_KEY_PEM` | the service account's private key (`private_key` in its JSON key), PEM (or base64) |

- Apple needs all five of its required variables; Google needs all three. With any one missing, that platform stays off and its button is
  hidden.
- The pass web service address is fixed in code as `https://www.hatchgrab.com/api/wallet/apple`, so there is nothing to set for it.

### 8.2 Apple Developer

1. Join the **Apple Developer Program** (paid, yearly) if you aren't a member yet.
2. Go to **Certificates, Identifiers & Profiles › Identifiers › +**, choose **Pass Type IDs**, and enter a description ("HatchGrab stamp card")
   and an identifier such as `pass.com.hatchgrab.stampcard`. This value is `APPLE_WALLET_PASS_TYPE_ID`.
3. On your Mac, open **Keychain Access › Certificate Assistant › Request a Certificate From a Certificate Authority** and save the request
   file to disk.
4. In the portal, open the Pass Type ID, choose **Create Certificate**, upload that request, and download the certificate (`pass.cer`).
5. Double-click `pass.cer` to add it to Keychain. In Keychain, right-click it and choose **Export**, saving a `.p12` file with a password.
6. Turn the .p12 into the two PEM files (Terminal):
   - `openssl pkcs12 -legacy -in pass.p12 -clcerts -nokeys -out cert.pem`, which gives `APPLE_WALLET_CERT_PEM`;
   - `openssl pkcs12 -legacy -in pass.p12 -nocerts -nodes -out key.pem`, which gives `APPLE_WALLET_KEY_PEM`.
     Leave out `-nodes` to keep a password on the key, and then set `APPLE_WALLET_KEY_PASSPHRASE`.
7. Download **Apple Worldwide Developer Relations – G4** from apple.com/certificateauthority, then run
   `openssl x509 -inform der -in AppleWWDRCAG4.cer -out wwdr.pem`. This gives `APPLE_WALLET_WWDR_PEM`.
8. Your **Team ID** is on the Membership details page. This gives `APPLE_WALLET_TEAM_ID`.
9. **APNs:** nothing extra. Wallet pass updates are pushed with the same Pass Type ID certificate. No APNs key and no app are needed.
10. **The badge:** on the "Add to Apple Wallet" guidelines page (developer.apple.com/wallet/add-to-apple-wallet-guidelines), accept the
    artwork licence. Download the badge files, take the US- or UK-English black SVG, and save it over
    `public/wallet/add-to-apple-wallet.svg`. Do this before setting the variables.
11. The certificate has an expiry date (shown in the portal). Renew it and update the two PEM variables before then, or passes stop updating.

### 8.3 Google Pay & Wallet Console

1. Open the **Google Pay & Wallet Console** (pay.google.com/business/console) and create the business profile.
2. Open **Google Wallet API** and note the **Issuer ID**. This gives `GOOGLE_WALLET_ISSUER_ID`.
3. In **Google Cloud Console**, pick or create a project and enable the **Google Wallet API**.
4. Go to **IAM & Admin › Service accounts › Create** (e.g. "hatchgrab-wallet"), then **Keys › Add key › JSON** and download it.
   - Its `client_email` is `GOOGLE_WALLET_SA_EMAIL`.
   - Its `private_key` is `GOOGLE_WALLET_SA_KEY_PEM`.
   - Keep the file private.
5. Back in the Wallet Console, go to **Users**, add the service account's email, and give it **Developer** access.
6. While the issuer is in **demo mode**, only test accounts can save passes. Add your own Google account as a test user.
7. Use **Request publishing access** (Google Wallet API page): fill in the business details and the pass type (loyalty). Once Google approves,
   any customer can save the pass.
8. Google fetches each truck's logo from HatchGrab's public URL. Trucks with no logo get HatchGrab's icon.

---

## 9. Translations

- **Coverage:** all 88 new strings are in each of the 54 used bases.
  - 78 strings for stage 1.
  - 10 for Wallet: two badge alt texts and eight pass labels (`walletPass`).
- **Checks:** every translation parses as ICU and uses exactly the English placeholders (checked for bases and regional files). The five
  unused bases (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN) are untouched.
- **Reward-name sentences** ("{left} more for a free {dish}") were made grammatical per language. Where the dish name can't sit inside the
  sentence, the fallback "{left} more · Reward: {reward}" is used.
- **Regional overrides** (`docs/loyalty-2/regional-overrides.json`):
  - es-AR/UY/PY voseo ("tenés", "elegí", "revisá");
  - es-MX;
  - de-CH ("ss" for "ß");
  - en-US ("Canceled").
- Back-translations for review are in `docs/i18n/back/<locale>.json`.

**Translator notes worth a native check:**
- **Brand names:** "Apple Wallet" and "Google Wallet" were kept in English everywhere. Google's own local names differ (Portfel Google,
  Google ウォレット, Carteira do Google, Google Кошелёк), and so does Apple's in pt-BR ("Carteira").
- **"Stamp card" and "reward" word choices:**
  - de "Stempelkarte", PRÄMIE;
  - fr "carte de fidélité", "Offert : {dish}";
  - it "Carta timbri" (alternative: carta fedeltà);
  - ja スタンプカード / 特典;
  - ko 리워드 (alternatives 혜택/보상);
  - zh-HK 印花卡;
  - zh-TW 集點卡;
  - tr "damga kartı" (alternative: sadakat);
  - is "verðlaun" (plural-only noun);
  - pt-PT "Massa" for noodles (imperfect);
  - sw "BADO" for TO GO.
- **Number words:** ar and he write "1 stamp" with the number as a word. Several languages use "{n}/{target}" for "{n} of {target}".
- **Needs the most review:** si-LK. In km and ne the use-by label is long for a pass field.
- **Old problems found, not touched:** the existing `regularPitches` plural messages in 23 locales (ar, bg, bs, cs, he, hr, ja, km,
  ko, lo, ms, mk, pl, ro, ru-KZ, sk, sl, sr, sv, th, uk, zh-HK, zh-TW).

---

## 10. Open items

1. **Card colour:** confirm "from the logo, else `#C2410C`" (flag A).
2. **Deploy, then run 20261187** (Pay as you go = off).
3. **Switch on** `platform_switches.loyalty_enabled` only when you're ready. It is off now.
4. **Privacy wording** (§7): approve or amend. After that come the translations and the TERMS_VERSION bump.
5. **Apple:** the §8.2 steps, and replace the badge placeholder before setting the variables.
6. **Google:** the §8.3 steps, including the publishing-access request.
7. **Google Wallet countries** (`lib/loyalty/wallet/google-countries.ts`): copied from support.google.com/wallet/answer/12060037 on
   25 Dec 2026 (230 entries; the page shows no date). Re-check it from time to time. Not on the list: South Korea, China, Russia, Belarus,
   Turkey.
8. **Native-speaker review** of the translations in §9 (si-LK first).
9. **Old harness failures** (§6) and the till-pack-2 undo break: a clean-up pass of their own.
10. **Edge case:** if an operator edits an order that has a reward line, the reward line isn't specially protected in the edit screen.
    Worth deciding: lock it, or let a removal restore the reward.
11. **Manual:** add loyalty-2 to the reference manual in the next manual round.

---

## Undo (only if Dominic asks)

20261188 (Wallet). Removes every pass and device registration:

```sql
begin;
drop function if exists public.loyalty_card_for_pass(text, text);
drop table if exists public.loyalty_pass_devices;
drop table if exists public.loyalty_passes;
commit;
notify pgrst, 'reload schema';
```

20261187 (only if it has been run):

```sql
delete from public.plan_features where plan_key = 'payg' and feature = 'loyalty';
```

20261186 (only after the code is rolled back too; loyalty-1's functions and data are untouched by this):

```sql
begin;
drop function if exists public.loyalty_apply_stamp_2(text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, timestamptz, timestamptz);
drop function if exists public.loyalty_claim_reward(uuid, text, timestamptz);
drop function if exists public.loyalty_release_claim(uuid, text);
drop function if exists public.loyalty_redeem_reward_2(uuid, uuid, text, timestamptz);
drop function if exists public.loyalty_restore_reward(uuid, timestamptz);
drop index if exists public.loyalty_stamps_one_per_visit_uq;
drop index if exists public.loyalty_rewards_open_item_idx;
drop index if exists public.loyalty_rewards_notify_idx;
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_reward_expiry_chk,
  drop constraint if exists truck_loyalty_settings_stamp_style_chk, drop column if exists reward_expiry, drop column if exists stamp_style;
alter table public.loyalty_cards drop constraint if exists loyalty_cards_target_chk, drop column if exists target, drop column if exists last_redeemed_at;
alter table public.loyalty_stamps drop constraint if exists loyalty_stamps_visit_key_chk, drop column if exists visit_key;
alter table public.loyalty_rewards drop constraint if exists loyalty_rewards_terms_chk,
  drop column if exists reward_type, drop column if exists reward_menu_item_id, drop column if exists reward_item_name,
  drop column if exists reward_amount_minor, drop column if exists reward_value_minor, drop column if exists reward_label,
  drop column if exists claimed_at, drop column if exists claim_ref, drop column if exists restored_at,
  drop column if exists notify_due_at, drop column if exists notified_at, drop column if exists notify_attempts, drop column if exists notify_status;
commit;
notify pgrst, 'reload schema';
```

Code: revert `82dded04` (and `7a1d4e30` / `834934a3` for the migration files).
