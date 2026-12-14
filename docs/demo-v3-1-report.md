# demo-v3-1 — the demo rebuilt to the approved mockups of 14 December 2026

Written for Dominic. **Built on `batch-2`, uncommitted except the migration file (`94cb3b58`, committed alone as the migration rule
requires). Not pushed, not deployed, no dev-server restart.**
**Migration `20261155` was run on the live database** (additive only; the SQL is in §9 and in chat).

**The brief:**
- Nothing arrived garbled, and no two instructions contradict each other.
- **One check is still owed:** the read-only check of the migration through the Supabase connector. The connector would not connect in
  this session ("still connecting", several tries). The migration runner reported "applied — one transaction, no error".
- **B1 — the breakpoint stays at 1024 (§6).** I measured it and neither of your two conditions holds at 1024:
  - the phone frame is its fixed 390 px (your limit was 280 px);
  - the dashboard is 528 px wide, with two 242 px order cards per row. At 1200 the cards would be 216 px, three to a row, so 1024 is not the cramped one.
- **Choices I made where the brief left room:**
  - "No payment wording anywhere":
    - The laptop board's Ready card hides Cash / Card & collected (as on the phone).
    - The phone frame's order confirmation hides its "Payment: Pay at the truck" row.
    - + Add order keeps its real Cash / Card submit buttons. They are the operator's own buttons, not customer payment wording.
  - The device recorded is the layout the walkthrough was **first** opened in.
  - "Email me the link" does not lengthen the demo's life. It is not "keep my demo".
  - "Try another order" / "Order again" clear only Sam's order. The visitor's own earlier orders stay on their board, as before.
  - A build from an upload pop-up left open from before this change can still carry an email. A valid one is stored and the link is
    sent, as before. The old tips tick box is ignored: the Privacy Policy no longer offers it.
- **At 320 px, 35 languages did not fit on one line** with their own words. As the brief allows, I shortened them per language (§5).
  The button's own key is live, so the banner uses a new key, `demoWalk.bannerStart`.

**Tests in one line:**
- demo-2: 188 passed, 0 failed.
- demo-2-screens: 64 passed, 0 failed (WebKit and Chromium). This includes the banner at 320 px in all 60 language bases.
- landing-page-5-screens: 113 passed, 0 failed (re-pinned for the pop-ups without email).
- The undo proof:
  - demo-v3-1's 36 edits to operator files all carry a demo gate.
  - Undone, then event-once-1's 24 edits and demo-kitchen-2's 70: the shared files come back byte for byte as at `de650ec7`.
- tsc: clean. messages-keys-used: 61 passed, 0 failed.

---

## 1 · Part A — phone

**A1 · the customer order page** (demo only; every edit sits behind `isDemo` / `isDemoIdentifier(slug)`):
- **The banner:** 44 px (`h-11`), its content centred. It reads **Demo · Customer view**, then the same Start free button
  (`DemoGetStarted`) at a normal tappable size (`text-sm`, `px-3.5 py-2`, 30 px tall).
  - One line at 320 px in all 60 language bases (§5).
  - It is not shown inside the laptop's phone frame.
- **Removed:**
  - the "Place an order" step bar;
  - the "Order from {truck}" heading.
    - Its block (logo, heading, event card) then had nothing in it on a demo without a logo, and left an empty grey strip under the
      banner. I spotted it in the screenshots.
    - On a demo that block is now empty and takes back the page's top padding on phones, so the menu starts right under the banner.
    - It is the same gated line as the rest; a real truck keeps its block.
  - the dashed "Customers pay here" panel;
  - every payment line (payAtTruckLine / payByCardLine / payEitherLine);
  - the pay-by-card / pay-at-truck choice.
- **The name:** still a grey "Alex" placeholder. There is no email field.

**A2 · "Your screen":**
- **The banner:** "Demo · Your screen" with Start free.
- **Below it, only the order cards.** No header, tabs, event bar, counters, Prep, QR, settings or guide bubble.
  - Dashboard walkthrough mode `cardsOnly` → `walkCards`. It hides the header, the tabs row, the event bar, the counters / Prep, the
    day strip and the section headings.
- **The card:** the real `OrderCard` with one new optional prop, `walk`.
  - `'ready-only'` hides Edit / Cancel.
  - After Ready the card shows the real green Ready state with no Cash / Card & collected (and no empty button row).
  - For every operator truck `walk` is undefined, so the card renders as before.

**A3 · the second order:**
- It slides in under theirs about 4 s after theirs shows (measured 4.0 s).
- It has an orange outline (`.demo-walk-flash`) that fades after about 3 s.
- Reduced motion: no slide, no outline.

**A4 · after Ready — the bottom sheet:**
- "Your ordering system is ready".
- **[Start free – 3 months free]**:
  - the months come from the trial setting (`trialMonths`), with the same plural rules;
  - =0 gives "Start free";
  - it opens sign-up as now.
- "No card needed", small, under the button.
- "Email me the link" with a box and Send.
- "Try another order" · "Questions?".

## 2 · Part B — laptop / tablet (from 1024 px)

- **B2 · the top bar:**
  - the HatchGrab logo;
  - the "DEMO" pill;
  - **Start free – 3 months free →** (the same sign-up).
- **Also on the laptop page:**
  - The three-step bar is removed.
  - "Customer's phone" and "Your dashboard" stay.
  - The order page inside the phone frame has no banner of its own.
- **B3 · the dashboard in walkthrough mode:**
  - Only **Orders** and **+ Add order** show. Menu & Stock, Settings, the QR code, the Order link and the kitchen-screen link are hidden.
  - Orders keep their real Edit / Cancel / Ready.
  - No guide bubble.
  - Empty state: "Waiting for your first order".
- **B4 · the second order and after Ready:**
  - The second order arrives as in Part C, with the same outline.
  - After Ready, the phone frame shows "Order ready".
  - Then the band slides up:
    - "Your ordering system is ready";
    - [Start free – 3 months free] with "No card needed" under it;
    - "Order again";
    - "Email me the link" (opens the box in the band);
    - "Questions?".

## 3 · Part C — the second order ("Sam")

- **Where it is made:** `lib/demo-companion.ts`, asked for by `/api/demo/walkthrough` action `companion`.
- **Demo trucks only, checked twice:**
  - the route resolves only `demo-` slugs (as every walkthrough action does);
  - `makeCompanionOrder` refuses unless both the truck id and the slug are `demo-` identifiers (`lib/demo` `isDemoIdentifier`, the
    same test `lib/demo-guard` builds on).
  - This is proved for an operator truck, and for a demo id with a non-demo slug: nothing is read or submitted (demo-2 §19).
- **Once per run, about 4 s after the visitor's first order shows:**
  - The demo's session holds `companion_after_key` (the visitor's order it followed) and `companion_order_key`.
  - The claim is a conditional update made *before* the order is placed, so two overlapping asks cannot both place one.
  - Asking again for the same order returns the same Sam order.
  - A refused submit releases the claim.
- **It goes through the real order pipeline, in-process:**
  - the real menu, slots and submit route handlers;
  - auto-accepted like any demo order;
  - customer "Sam", no email.
- **The dish:** the first one on the visitor's own menu, in the menu's order, that is available, in stock and has no required options.
- **The collection time:** the next valid slot after theirs (too-soon and grace slots skipped). If there is none, there is no second order.
- **Added to this tab's walkthrough keys.** It is also remembered in this tab (`hg_demo_walk_companion_<slug>`), so after a reload Sam's
  order is still never taken for the visitor's own.
  - I found this gap while testing: the first version kept it only in memory.
- **Never emails anyone:** no email on it, and a demo's Ready emails nobody, as before.
- **Never counted:**
  - `order_placed` skips it — the submit route recognises the request this module built, an in-process marker nothing a browser sends
    can imitate;
  - `cooking_started` / `ready_pressed` skip it (`isCompanionOrder`);
  - so no Admin › Demos figure includes it.
  - Admin can tell it apart through `demo_sessions.companion_order_key`.
- **"Try another order" / "Order again" / "Start a new service"** clear it from this tab, and the next run makes a fresh one.

## 4 · Part D — the email moves to the end

**The upload pop-ups** (the only landing-page change, approved by you on 14 Dec):
- Both lose the email field and the "Send me occasional tips" tick box:
  - the live one (`components/landing/DemoModalBody.tsx`);
  - the new landing's (`components/public/landing/UploadPopup.tsx`).
- The line under the button is now just the **Privacy policy** link.
- "Build my demo" and "See sample menu" need only a menu.
- **Open item 75(j) is moot** (it was about the pop-up's email / privacy line, which no longer exists).

**The server** (`app/api/demo/route.ts`):
- A build no longer needs `visitor_email`.
- **Abuse protection is unchanged.** The 5-an-hour build limit was always per IP address (`demoRatelimit`, the first
  `x-forwarded-for` hop), never per email, so it works without one.
- **Two new limits on "Email me the link"**, because it can send email:
  - 3 a day per address (keyed on the address's sha256);
  - 5 an hour per demo.
  - Both fail open like the others, and are off on localhost.

**"Email me the link"** (`/api/demo/walkthrough` action `email`):
- validates with the existing rules (`isDemoEmail`, the same "Please enter a valid email address.");
- saves `visitor_email` / `email_given_at`;
- records an `email_given` event;
- sends the existing link email (`lib/demo-link-email`);
- stores the address in this tab for the Start free prefill and Questions?;
- shows "✓ Sent".

**The founder follow-up:**
- now about 1 hour after `email_given_at` (was: after the build);
- business hours, as now;
- only demos with an email, once per demo.

**Device:** `demo_sessions.device` is 'phone' or 'laptop'. It is written once, on the first open, never for a signed-in admin.

**Admin › Demos:**
- a new **"Emails given"** tile;
- the columns **Device** and **Email given** in the table, and on the phone cards.

## 5 · Wording

**New English strings (exactly as you gave them):**

| Key | English |
|---|---|
| demoWalk.customerView | Customer view |
| demoWalk.yourScreen | Your screen |
| demoWalk.systemReady | Your ordering system is ready |
| demoWalk.startFreeMonths | {months, plural, =0 {Start free} one {Start free – # month free} other {Start free – # months free}} |
| demoWalk.emailLink | Email me the link |
| demoWalk.waitingFirst | Waiting for your first order |
| demoWalk.linkSent | Sent (the box's confirmation — "then shows 'Sent'") |
| demoWalk.bannerStart | Start free → (the banners' button; see below) |
| demoLinkEmail.deletionOn | This is a demo, so we don’t keep it: we’ll delete it, and the menu you uploaded, on {date}. To keep your menu, tap “Start free” in the demo before it’s deleted. |
| demoLinkEmail.deletionWeek | This is a demo, so we don’t keep it: we’ll delete it, and the menu you uploaded, after 7 days. To keep your menu, tap “Start free” in the demo before it’s deleted. |

- **Reused:**
  - "No card needed" = `landing.trust.noCard`;
  - "Privacy policy" = `landingNew.upload.privacy`;
  - "Demo" = `demo.marker`;
  - "Order ready", "Try another order", "Order again", "Questions?" and "Send" are the existing keys.
- **Live keys are not changed.** The link email's two lines are new keys (`deletionOn` / `deletionWeek`) in place of
  `deletion` / `deletionSoon`, which named "Start free, keep my menu" and 24 hours.
- **Translated into every message file** (59 language bases). Regional overrides:
  - es-AR / es-PY / es-UY: voseo for "Email me the link" and the email lines;
  - es-CL / es-MX / es-PE and pt-AO: the email lines;
  - de-CH needed none (no ß in the new German).
- **Removed** from every message and back-translation file:
  - `demoWalk.paymentPanel`, `barOrder`, `barArrives`, `barReady`, `boardGuide`, `thatsIt`, `noOrders`, `startFree`, `bandStart`;
  - `demoLinkEmail.deletion` / `deletionSoon`;
  - `demoUpload.emailNote` / `marketing`;
  - `landingNew.upload.emailNote`.
  - demo-2 §17 now fails if any of them come back (`V31_RETIRED`).

**Languages shortened to fit one line at 320 px:**
- The room is 284 px for the label and the button together. English needs 269 px.
- Each language was measured in the real page in WebKit and Chromium:
  - first the label was shortened;
  - the button only where that was not enough.
- The table shows what the two banners and their button now read in those 35 languages. The other 25 kept their own words.

| Language | Customer banner | Your-screen banner | Button |
|---|---|---|---|
| de-DE | Demo · Kundensicht | Demo · Ihre Ansicht | Gratis starten → |
| es-ES | Demo · Cliente | Demo · Tu pantalla | Empezar gratis → |
| pt-PT | Demo · Cliente | Demo · O seu ecrã | Começar grátis → |
| nl-NL | Demo · Klantscherm | Demo · Je scherm | Begin gratis → |
| pl-PL | Demo · Klient | Demo · Twój ekran | Zacznij gratis → |
| cs-CZ | Ukázka · Zákazník | Ukázka · Váš pohled | Začít zdarma → |
| hu-HU | Demó · Vásárló | Demó · Saját nézet | Kezdje ingyen → |
| sk-SK | Ukážka · Zákazník | Ukážka · Váš pohľad | Zadarmo → (was Začať zadarmo →) |
| hr-HR | Demo · Kupac | Demo · Vaš zaslon | Počnite gratis → |
| sl-SI | Demo · Stranka | Demo · Vaš zaslon | Brezplačno → (was Začnite brezplačno →) |
| fi-FI | Demo · Asiakas | Demo · Oma näkymä | Ilmaiseksi → (was Aloita ilmaiseksi →) |
| lv-LV | Demo · Klients | Demo · Jūsu skats | Bez maksas → (was Sākt bez maksas →) |
| lt-LT | Demo · Klientas | Demo · Jūsų ekranas | Nemokamai → (was Pradėti nemokamai →) |
| el-GR | Επίδειξη · Πελάτης | Επίδειξη · Η οθόνη σας | Δωρεάν → (was Ξεκινήστε δωρεάν →) |
| bg-BG | Демо · Клиент | Демо · Екранът ви | Безплатно → (was Започнете безплатно →) |
| pt-BR | Demo · Cliente | Demo · Sua tela | Começar grátis → |
| ms-MY | Demo · Pelanggan | Demo · Skrin anda | Mula percuma → |
| id-ID | Demo · Pelanggan | Demo · Layar Anda | Mulai gratis → |
| vi-VN | Demo · Khách hàng | Demo · Màn hình bạn | Miễn phí → (was Bắt đầu miễn phí →) |
| sr-RS | Demo · Kupac | Demo · Vaš ekran | Besplatno → (was Počnite besplatno →) |
| tr-TR | Demo · Müşteri | Demo · Ekranınız | Ücretsiz başla → |
| ru-KZ | Демо · Клиент | Демо · Ваш экран | Бесплатно → (was Начать бесплатно →) |
| uk-UA | Демо · Клієнт | Демо · Ваш екран | Безкоштовно → (was Почати безкоштовно →) |
| kk-KZ | Демо · Клиент | Демо · Экраныңыз | Тегін бастау → |
| uz-UZ | Demo · Mijoz | Demo · Ekraningiz | Bepul boshlash → |
| az-AZ | Demo · Müştəri | Demo · Ekranınız | Pulsuz başla → |
| ka-GE | დემო · კლიენტი | დემო · თქვენი ეკრანი | უფასოდ → (was უფასოდ დაწყება →) |
| hy-AM | Դեմո · Հաճախորդ | Դեմո · Ձեր էկրանը | Անվճար → (was Սկսել անվճար →) |
| mn-MN | Демо · Хэрэглэгч | Демо · Таны дэлгэц | Үнэгүй эхлэх → |
| fil-PH | Demo · Customer | Demo · Screen mo | Libre → (was Simulan nang libre →) |
| bs-BA | Demo · Kupac | Demo · Vaš ekran | Počni besplatno → |
| mk-MK | Демо · Клиент | Демо · Вашиот екран | Бесплатно → (was Започни бесплатно →) |
| ca-AD | Demostració · Client | Demostració · La teva vista | Gratis → (was Comença gratis →) |
| sw-TZ | Majaribio · Mteja | Majaribio · Skrini yako | Bure → (was Anza bila malipo →) |
| ta-LK | டெமோ · வாடிக்கையாளர் | டெமோ · உங்கள் திரை | இலவசம் → (was இலவசமாகத் தொடங்கவும் →) |

Before the measurement, these labels had already been shortened in translation: es-ES / pt-PT "Vista cliente", is-IS
"Viðskiptavinur", mn-MN "Үйлчлүүлэгч", ro-RO "Ecranul dvs.", az-AZ "Müştəri ekranı", hu-HU "Saját képernyő".
- In French, "Start free" is "Essai gratuit"; pl-PL and ro-RO also use their existing slim-strip words.
- ur-PK's =0 form has no arrow.

## 6 · B1 — the breakpoint (kept at 1024)

Measured in both engines (the screenshots are in `docs/demo-v3-1/`):

| Width | Phone frame | Dashboard | Order cards |
|---|---|---|---|
| 1024 (iPad landscape) | 390 px | 528 px | 2 per row, 242 px |
| 1512 | 390 px | 944 px | 3 per row, 296 px |
| 1920 | 390 px | 944 px (the frames stop growing) | 3 per row, 296 px |

- **Neither of your conditions holds** (phone frame narrower than about 280 px, or cramped cards), so I did not move it to 1200.
- I had first set 1200 before measuring. The measurement reversed it.
  - `laptop-second-1024.png` shows the side-by-side at iPad width: both cards with Edit / Cancel / Ready, nothing cut.
- One pixel below (1023) gets the phone flow.
- **One thing to know:** the two frames are 760 px tall, as before this round. On an iPad in landscape (768 px, less the browser bar)
  the page scrolls a little to show the bottom of the frames. I left that alone.

## 7 · Part E — demo life 7 days, and the Privacy Policy

- **Retention:** `RETENTION_NO_EMAIL_HOURS` is 24 → **168 (7 days)**.
  - The others are not shorter than 7 days, so I left them: with email 14 days, outreach 30 days, claimed-demo grace 30 days.
- **The link email:** "after 7 days" / "on {date}", naming "Start free" (§5).
- **The Privacy Policy** (`content/legal/privacy-policy.md`), **Last updated 14 December 2026**.
  - Section 5, the demo paragraph, now reads:
    > You can try the demo without giving us your email address. If you give us your email address in the demo, we use it to send
    > you a link to your demo and may contact you about setting up HatchGrab; we do this because it is in our legitimate interest to
    > follow up on a demo you asked for.

    - The sentence about the "Send me occasional tips and news" tick box is gone with the box.
  - Section 5, deletion: "…when the demo expires: **7 days** after you build it, or 14 days if you ask us to keep it."
  - Section 7, retention list: "- **Demo data:** **7 days**, or 14 days if you ask us to keep your demo; …"
- **Every language base an enabled country uses** (the same 54 as demo-privacy-1):
  - the same three lines translated, in the same places;
  - each file's source stamp moved to the new English sha256 (`e17a209a…`).
  - The 5 unused bases are untouched, as every earlier round left them.
- **`lib/legal.ts`:** `PRIVACY_UPDATED` '14 December 2026', `TERMS_VERSION` '2026-12-14' (the legal-date rule: the latest of the
  three documents), with its comment.
- **Harness:**
  - `scripts/_named-demo-v3-1.cjs` with `scripts/fixtures/demo-v3-1-legal-edits.json` (56 files, 221 [now, before] pairs);
  - chained first by `_named-demo-privacy-1.cjs`, so every older legal harness still sees its own document;
  - listed in `harnesses.json`.
  - Checked: the whole chain gives `449a5ad0`'s 56 files back byte for byte.
- **demo-2 §10's drift check** passes against the new constants (168 h / 14 d / 30 d and the policy's sentences).

## 8 · Proofs

- **A real truck's order page and dashboard are unchanged:**
  - `scripts/_dk2-named.cjs` now takes the newer rounds back first (`scripts/fixtures/demo-v3-1-pairs.json`).
  - demo-v3-1's 36 edits to six operator files each add a demo gate. The six files are the order page, the dashboard, the order card,
    the stylesheet's `.demo-walk-*` classes, the submit route and the action route. The gates are `inWalk` / `walk` / `walkCards`,
    `isDemo` / `isDemoIdentifier(slug)`, `isDemoTruck` / `isDemoIdentifier(truck.id)`, a `.demo-walk-*` class, or import-only.
  - Undone, the card and the stylesheet are the committed files.
  - Then event-once-1's 24 edits are taken back. They are a deliberate change for every truck, from that round, reported not gated.
  - Then demo-kitchen-2's 70: all 16 shared files come back byte for byte as at `de650ec7`. The kitchen screen comes back to its
    pre-demo-kitchen-2 self.
- **The second order never appears on a non-demo truck** (demo-2 §19):
  - refused before any read, for an operator truck and for a demo id with a non-demo slug;
  - only the walkthrough route asks for it;
  - the order page, dashboard and card never call it.
- **demo-2** (`scripts/demo-2.cjs`): **188 passed, 0 failed.** What changed in it:
  - §1 — the build needs no email (no email → built; a bad one ignored; a valid one stored and the link sent; the tips field
    ignored); the pop-ups have no email or tick box.
  - §3b — no payment panel, step label or "Order from" on a demo.
  - §6 — 13 funnel steps (email_given).
  - §7 — the prefill comes from "Email me the link".
  - §10 — 7 days and the new sentences.
  - §12 — the layered undo, plus a test that every demo-v3-1 edit is gated.
  - §13 — the tab filter, no guide bubble, the card's walk prop, the band / sheet, Sam not counted.
  - §14 — the follow-up seeds keyed on `email_given_at`.
  - §15 — 5 walkthrough byAdmin callers.
  - §16 — the 44 px banner, no step bar, the link email's new lines.
  - §17 — the new English strings and the retired keys.
  - New §19:
    - Sam's dish and slot;
    - non-demo refusal;
    - once per run;
    - claim release;
    - never counted;
    - the email action (bad / good / not a demo / expiry unchanged);
    - the limits;
    - the device;
    - the follow-up;
    - Admin;
    - the migration;
    - 7 days.
- **demo-2-screens** (`scripts/demo-2-screens.cjs`, rewritten for this flow; WebKit and Chromium, fixture data only):
  **64 passed, 0 failed** (32 per engine). Screenshots and `evidence.json` (every measurement) are in `docs/demo-v3-1/`.
  - **320 px, all 60 language bases:** the banner is 44 px and one line. "Demo · Customer view" and "Demo · Your screen" are whole, and
    the button is never cut.
    - Every language on one sheet per engine: `webkit-banner-320-all-languages.png`, `chromium-banner-320-all-languages.png`.
    - Each row shows the customer banner and the Your-screen banner side by side.
  - **Phone 390:**
    - both upload pop-ups: no email, no tick box, only "Privacy policy" (`popup-live-390`, `popup-new-390`);
    - the menu (`order-menu-390`) and the checkout (`order-checkout-390`);
    - Your screen before Sam (`screen-before-390`), and Sam arriving 4.0 s later with the outline (`screen-second-390`). The outline
      is gone about 3 s after that.
    - after Ready, with the sheet (`after-ready-390`);
    - "Email me the link" (`email-sent-390`): a bad address is refused in the page, a good one is sent once and shows "✓ Sent".
      "Questions?" is then prefilled.
    - after a reload, Sam is still not taken for theirs; "Try another order" clears Sam;
    - the expired page is unchanged;
    - Admin › Demos on a phone (`admin-demos-390`).
  - **1023 px:** the phone flow, recorded as device "phone".
  - **Laptop 1024 / 1512 / 1920:**
    - `laptop-before`, `laptop-second`, `laptop-after-ready`, `laptop-email-sent` and `laptop-add-order` at each width;
    - the B1 measurement at 1024;
    - Admin › Demos (`admin-demos-1512`): the "Emails given" tile, and the Device and Email given columns.
  - **What changed in the script:**
    - It is rewritten for this flow; the old guide-bubble and step-bar shots are gone.
    - New options:
      - `HG_ENGINES` runs one engine and keeps the other's evidence;
      - `HG_SKIP_320`, `HG_ONLY_320` and `HG_SKIP_POPUPS` skip or limit sections;
      - a single reload in the 320 sweep if the dev server is mid-compile.
- **Other scripts brought up to date for the deliberate changes** (the V16.47 rule):
  - `scripts/landing-page-5-screens.cjs`: the pop-ups' email checks replaced by "no email, Privacy policy only"; DemoModalBody and
    the demo routes are set aside in its "unchanged" check; the retired keys may be gone. The live pop-up check now requires no tick box, no email field and no "occasional tips". Its run, into the scratchpad so the round's
    evidence is not overwritten: **113 passed, 0 failed**. That includes the live /uk landing: 0 differing pixels at 1440 and 390.
  - `scripts/till-pack-5-6.cjs` H7: this round's keys set aside, like demo-kitchen-2/3/4's.
- **Ran and not caused by this round**, so left alone:
  - messages-parity: 43 failures, all `landingNew.*` hero / does / more / chalkboard keys from the landing rounds;
  - canada-2 (Quebec / Manitoba);
  - tidy-1 (`is_test` in the outreach routes);
  - reviews-weather-1;
  - legal-follow-ups (the fee line, the privacy link);
  - event-types;
  - legal-languages-1 and france-privacy-1 (the landing's CSS modules don't bundle);
  - till-pack-5-6 E2 / E3 / H6 / H8;
  - landing-i18n-1 / -2 (superseded checks).
- **Ran and passed:** anz-terms, ireland-3, us-legal-draft, privacy-processors-1, france-privacy-2, outreach-legal-footer.
  - These read the Privacy Policy through the chain, so they show it works.

## 9 · SQL

**Migration `supabase/migrations/20261155_demo_v3_1.sql`:**
- committed alone (`94cb3b58`);
- run with `scripts/db-migrate.cjs`: "applied — one transaction, no error". The notice "constraint demo_sessions_device_check does
  not exist, skipping" is expected (`drop … if exists`).
- Additive only: two nullable columns, one checked column, one wider CHECK list.

```sql
begin;
alter table public.demo_sessions
  add column if not exists device text;
alter table public.demo_sessions drop constraint if exists demo_sessions_device_check;
alter table public.demo_sessions add constraint demo_sessions_device_check
  check (device is null or device in ('phone', 'laptop'));
alter table public.demo_sessions
  add column if not exists companion_order_key text,
  add column if not exists companion_after_key text;
alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent', 'question_sent', 'email_given'));
commit;
```

- **Not yet done:** the read-only check through the Supabase connector, which would not connect in this session.
  - The query to run, read-only:

```sql
select column_name, data_type from information_schema.columns
 where table_schema = 'public' and table_name = 'demo_sessions'
   and column_name in ('device', 'companion_order_key', 'companion_after_key');
select pg_get_constraintdef(oid) from pg_constraint
 where conname in ('demo_sessions_device_check', 'demo_events_event_check');
```

- No other SQL was run. No rows were written by me; tests used fixtures only.

## 10 · Hand tests

**iPhone** (Safari, the phone address `hatchgrab.<IP>.nip.io:3000`):
1. Open the landing page and tap the upload button. Check there is no email box and no tick box, and that under the button there is
   only "Privacy policy". Build a demo from the sample menu.
2. On the menu, check the top banner:
   - it is one line: "Demo · Customer view" and "Start free →", centred;
   - there is no "Place an order" bar and no "Order from …" heading.
3. Add a dish and open the checkout. Check:
   - the name box shows a grey "Alex";
   - there is no email box;
   - there is nothing about paying (no "Customers pay here", no pay-at-truck / card lines or choice).
   - Place the order.
4. On "Your screen", check:
   - the banner reads "Demo · Your screen";
   - only your order card shows, with only Ready (no tabs, no event bar, no counters, no bubble).
5. Wait about 4 seconds. Sam's order slides in under yours with an orange outline, which fades about 3 seconds later.
6. Tap Ready on your order. Check:
   - your card turns green "Ready" with no Cash / Card buttons;
   - the sheet rises: "Your ordering system is ready", "Start free – 3 months free", "No card needed", "Email me the link" + Send,
     "Try another order" · "Questions?".
7. Type a wrong address and Send: it is refused. Type yours and Send: "✓ Sent".
   - The email arrives with "deleted … on {date}" (7 days from the build).
   - Tap Questions?: your address is already filled in.
8. Tap "Try another order" and place a new order. Sam's earlier order is gone from your screen, and a new Sam order arrives about
   4 seconds after the new one.
9. Reload "Your screen" mid-way: Sam's order is never treated as yours (the sheet follows your own order).
10. Optional: on a narrow phone (320 px wide, or Settings › Display Zoom), check the banner still fits in your language.

**Laptop** (1024 px or wider; also try an iPad in landscape):
1. Build a demo. Check:
   - the top bar: logo, "DEMO", "Start free – 3 months free →";
   - no step bar;
   - "Customer's phone" and "Your dashboard";
   - no banner inside the phone frame.
2. In the dashboard: only "Orders" and "+ Add order" — no Menu & Stock, Settings, QR code or Order link. It says "Waiting for your
   first order".
3. Order on the phone frame. Your order appears with Edit / Cancel / Ready. About 4 s later Sam's arrives with the outline.
4. Press Ready on yours. Check:
   - the phone frame shows "Order ready";
   - the band slides up: "Your ordering system is ready" · Start free – 3 months free (with "No card needed") · "Order again" ·
     "Email me the link" · "Questions?".
5. "Email me the link" opens the box. Send your address and you see "✓ Sent".
6. Open "+ Add order": the real panel opens.
   - "Order again" clears Sam's order; the next order gets a new one.
7. In Admin › Demos:
   - the "Emails given" tile counts your demo;
   - Device and Email given show for it.
   - Your own steps as a signed-in admin are not counted, as before.

## 11 · Files

- **New:**
  - `lib/demo-companion.ts`;
  - `scripts/_named-demo-v3-1.cjs`;
  - `scripts/fixtures/demo-v3-1-legal-edits.json` and `scripts/fixtures/demo-v3-1-pairs.json`;
  - `supabase/migrations/20261155_demo_v3_1.sql` (committed);
  - `docs/demo-v3-1/` (screenshots and `evidence.json`).
- **Changed, code:**
  - the order page and the dashboard page;
  - `OrderCard`, `DemoBoard`, `DemoWalkthrough`, `DemoModalBody`, `UploadPopup` (+ its copy and CSS), `DemosTab`;
  - `globals.css`;
  - routes: `api/demo`, `api/demo/walkthrough`, `api/orders/submit`, `api/dashboard/action`, `api/admin/demos`, `api/cron/demo-cleanup`
    (comment);
  - `lib/`: `demo-session`, `demo-followup`, `demo-events`, `demo-link-email`, `demo-board-build`, `demo-walk`, `ratelimit`, `legal`.
- **Changed, content:**
  - the Privacy Policy, in English and the 54 bases;
  - every message file and back-translation file;
  - `messages/ns` (regenerated).
- **Changed, scripts:**
  - `demo-2`, `demo-2-screens`, `_dk2-named`, `_named-demo-privacy-1`, `harnesses.json`, `landing-page-5-screens`, `till-pack-5-6`.

## Open points for Dominic

1. The migration's read-only check through the Supabase connector (§9), when it connects.
2. The 35 shortened banner wordings (§5). Several languages' banner button now says just "Free →" in their language. Tell me if you
   would rather have a smaller type size instead.
3. The reference manual is not updated for this round.

## Undo (only if Dominic asks)

The migration is additive. To take it back:

```sql
begin;
alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent', 'question_sent'));
alter table public.demo_sessions drop constraint if exists demo_sessions_device_check;
alter table public.demo_sessions drop column if exists device,
  drop column if exists companion_order_key, drop column if exists companion_after_key;
commit;
```

- Only after deleting any `email_given` rows in `demo_events`, which the narrower CHECK would refuse.
- The code changes are uncommitted: `git checkout` of the listed files, or the snapshot `66429a9e` taken before this round.
