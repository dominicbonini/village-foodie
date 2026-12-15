# emails-i18n-1b — your four answers to emails-i18n-1's questions

15 December 2026 · branch batch-2 · **not deployed, not committed** · no migration, no SQL run.

Your answers (to docs/emails-i18n-1-report.md §9) and what I did with each:

| Q | Your answer | Done |
|---|---|---|
| 1 | Shorter resend line, using the login page's real button wording | ✅ "Forgot your temporary password? Use “Forgot your password?” on the login page." — in all 61 languages |
| 2 | Keep customer emails and the demo follow-up logo-free | ✅ No change. The check still asserts it (7 emails carry no logo) |
| 3 | Every email button and accent in the logo orange #F26B1D, one shared value from lib/brand; no other orange in any email; emails only | ✅ Done in every email template, with one flag (§3a) and one exception for you to confirm (§3c) |
| 4 | No MCP re-check needed | ✅ Nothing to do |

Nothing in the message was garbled.

---

## 1. Q1 — the resend line

- **English:** "Forgot your temporary password? Use “Forgot your password?” on the login page."
- **The quoted words are the login page's own.** The sentence is `emailOperatorWelcome.noPassword` = "… Use “{forgot}” on the login page." `{forgot}` is filled from `auth.login.forgot`, the same key the login page's link shows (`app/(app)/login/page.tsx`, `t('forgot')`). So the email quotes the button exactly in every language, and it will follow if that wording ever changes. In English the login page says "Forgot your password?", not "Forgot password?" as in your note; the email uses the page's actual words, as you asked.
- **Translated** in all 61 files that carry the key (en-GB, 59 language bases and the es-MX override). Each keeps its own quotation marks and the same formality as the rest of that language's email. Regional files inherit as before.
- **Edited in place.** The key has never been committed or deployed, so the "live keys are never changed" rule doesn't apply.

Rendered (`docs/emails-i18n-1/html/operator-welcome-resend--*.html`):

| Language | Line |
|---|---|
| en-GB / en-US | Forgot your temporary password? Use “Forgot your password?” on the login page. |
| fr-FR | Mot de passe temporaire oublié ? Utilisez « Mot de passe oublié ? » sur la page de connexion. |
| es-ES | ¿Has olvidado la contraseña temporal? Usa «¿Has olvidado tu contraseña?» en la página de inicio de sesión. |
| de-DE | Vorläufiges Passwort vergessen? Nutzen Sie auf der Anmeldeseite „Passwort vergessen?“. |
| pt-BR | Esqueceu a senha temporária? Use “Esqueceu a senha?” na página de login. |
| ja-JP | 仮パスワードを忘れた場合は、ログインページの「パスワードをお忘れですか？」をご利用ください。 |
| ar-AE | نسيت كلمة المرور المؤقتة؟ استخدم «نسيت كلمة المرور؟» في صفحة تسجيل الدخول. |

---

## 2. Q2 — logo-free emails

No change. These seven emails still carry no HatchGrab logo, as the check asserts in every language:
- order confirmation, refund, cancellation and event cancellation;
- the two custom-domain notes;
- the demo follow-up.

---

## 3. Q3 — one orange in every email

### 3a. Flag: the name and the hex in my earlier report didn't match
My emails-i18n-1 report §9 said the welcome button "uses the brand orange #F26B1D (`HATCHGRAB_ORANGE_HEX`)". **That was wrong.** In lib/brand:
- `HATCHGRAB_ORANGE_HEX` is **#EF8B2C**. That is the old wordmark orange, still used by the plans PDF.
- The logo orange **#F26B1D** is **`HATCHGRAB_LOGO_ORANGE_HEX`**.

So the welcome and sign-up buttons were actually #EF8B2C. Your answer named "the logo orange (#F26B1D …)", so I used `HATCHGRAB_LOGO_ORANGE_HEX` everywhere. I left `HATCHGRAB_ORANGE_HEX` unchanged: changing its value would also change the plans PDF, which isn't an email. If you meant something else, say so; it's a one-line switch in each file.

### 3b. What changed (emails only)
Every template imports `HATCHGRAB_LOGO_ORANGE_HEX` from lib/brand. None types a colour.

| File | Emails | Before → after |
|---|---|---|
| lib/email-layout.ts | the shared button: welcome email and its resends | #EF8B2C → logo orange. New `emailOrangeTint(pct)` = the logo orange mixed with white |
| lib/email-signup.ts | sign-up verification, self-serve welcome | button #EF8B2C → logo orange |
| lib/account-emails.ts | password reset, change email, resend verification, team invite, demo saved | 5 buttons #ea580c → logo orange |
| lib/operator-welcome.ts | welcome email | App Store / Google Play links #c2410c → logo orange |
| lib/email.ts | order confirmation, ready / updated, new order (operator) | heading, "+£" modifier prices, contact link, "manage" link and "Powered by HatchGrab" #ea580c → logo orange. Meal-deal line and its price #d97706 (amber-600, an accent) → logo orange. The **waiting / time-changed panel** #fff7ed on #fed7aa (Tailwind orange tints) → `emailOrangeTint(8)` #FEF3ED on `emailOrangeTint(30)` #FBD3BB |
| lib/demo-link-email.ts, lib/billing/emails.ts, lib/paperwork/email.ts, lib/reviews/email.ts | demo link, billing, paperwork share / reminder, review request | buttons #ea580c → logo orange |
| lib/whatsapp/alert-copy.ts | the WhatsApp alert emails | button and settings link #ea580c → logo orange |
| app/api/inbound-schedule/route.ts | "new events imported" | button #ea580c → logo orange |
| scripts/run-scraper.js | "No upcoming events" (to the operator) | button #ea580c → logo orange. It is plain Node and can't import TypeScript, so it reads the value out of lib/brand.ts when it starts. The check asserts that read finds #F26B1D |

**Not changed:**
- Every website colour. No file under app/(public), components or app/(app) pages was touched.
- `HATCHGRAB_ORANGE_HEX` (#EF8B2C, the plans PDF). Only its comment changed, to say no email uses it now.
- The logo image itself, which was already #F26B1D.

### 3c. One exception for you to confirm: the amber warning panels
The order emails' **payment warnings** (part paid, held short, unknown) are an amber panel: #fffbeb background, #fde68a border, dark #92400e / #b45309 words. The waiting panel's words are #92400e too.

I kept them. They are Tailwind *amber* warning colours, not buttons or accents. The words need the dark shade to be readable: logo orange on the pale background would be about 2.9:1. The check lists them as the one allowed exception.

### 3d. Contrast (recorded, not changed)
- White on #F26B1D is **3.05:1**. Before, #ea580c was 3.56:1 and #EF8B2C was 2.50:1. Bold 15 px button text is below the 4.5:1 AA level for normal text. That is your brand decision for email, as already recorded for the sign-up button.
- Orange link text on white is also 3.05:1.

---

## 4. Found on the way (not changed)

**The scraper's "No upcoming events showing for …" email goes to the operator, in English only.** `scripts/run-scraper.js` sends it to `operators.email` when a truck has no future events (at most once every 14 days).
- emails-i18n-1 filed that file as "scraper alerts to Dominic". That was in its report §2b and in the check's ADMIN_ONLY list, so this email was never translated or checked.
- I only changed its button colour here.

---

## 5. Checks

| Check | Result |
|---|---|
| `node scripts/emails-i18n-1.cjs` — §4's resend assertion updated to the new line (V16.47) and **13 new §5 checks**: the en-GB line; all 61 languages quote `{forgot}` once; each rendered resend quotes its own language's login label; lib/brand values; no other orange typed in 27 email files (comments excepted); every orange template imports the lib/brand constant; the orange always interpolated; the scraper reads lib/brand; no other orange in any of 200 renderings; every rendered button is #F26B1D; the tint values; a waiting order's panel is the tint; the meal-deal line is the logo orange | **475 passed, 0 failed** |
| Mutation test: a review button put back to #ea580c, the panel back to #fff7ed, the old en-GB sentence | 5 checks failed as they should; all three files restored and compared byte for byte |
| Before/after diff of all 200 renderings (25 emails × 8 languages) | 16 emails differ **only** by the colour swap. The resend differs only by the one sentence. The other 8 are unchanged |
| `scripts/brand-register.cjs` — the logo register cited line numbers my import lines shifted; 13 citations moved in docs/brand-register.md | 41 passed, 0 failed |
| `PARTS=emails ONLY=chromium scripts/emails-i18n-1-screens.cjs` (the email PNGs in docs/emails-i18n-1/ re-shot) | 112 passed, 0 failed |
| messages-keys-used · email-sender-1 · whatsapp-background-jobs-harness | 61/61 · 46/46 · 48/48 |
| `npx tsc --noEmit` | clean |
| eslint on the changed files | 3 errors, all older `any`s in app/api/inbound-schedule/route.ts. I only moved those lines down by one |

**Older checks that already fail, not caused by this round:**
- order-charges (7), address-formats-1 (4), money-sweep-parity (a build error on a CSS module) and phone-parity (3).
  - Their email bundles show raw message keys ("emailOperator.newOrder.subject"). That is the dev-mode bundle formatting problem with precompiled messages.
  - When someone repairs them, they will also need this round's colour swap as a named difference.
- messages-parity (43) and messages-split (2) fail only on landingNew / kds items.

---

## 6. Files

**Changed this round:**
- the email templates listed in §3b;
- `lib/brand.ts` (comments only);
- `messages/*.json` (61 files, the one key) and their split output;
- `scripts/emails-i18n-1.cjs`;
- `docs/brand-register.md` (line numbers);
- the re-shot PNGs and re-written HTML renderings in `docs/emails-i18n-1/`.

No migration, no SQL, nothing deployed or committed.

## Undo (only if Dominic asks)
No SQL. Revert the files above. The old sentence was "Lost your temporary password? Choose “{forgot}” on the login page to set your own." The old colours are in the §3b table.

---

## 7. Questions

Q1. The amber payment-warning panels and the dark words on the waiting panel (#fffbeb / #fde68a / #92400e / #b45309) are kept as warning colours, not counted as orange. OK, or should they change too?

Q2. The scraper's "No upcoming events" email goes to operators in English only (§4). Translate it in the next round like the other operator emails, or leave it?
