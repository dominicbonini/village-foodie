# landing-page-6: where the testimonial shows, the new landing's languages, and a smaller "See your menu live" visual

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing is unchanged (0 differing pixels, §3.5) · no deploy · no database access · your dev server was not restarted · nothing translated.

## Summary

- **A. The testimonial shows only for the UK.** This holds on the live landing and on /dev/landing-preview, both on your dev server and on hatchgrab.com today. Landing-page-3 was right. The two pages use the same rule: the page's country code is `GB`. §1 lists what can make it look as if it shows everywhere.
- **B. Every message key resolves in all 113 locale files.** That is 163 keys, used 169 times:
  - none is missing or empty;
  - none is still on an old wording;
  - the English left in other languages is brand names, placeholders or words those languages use as they are. The one exception is a Filipino point to check (§2.3).
- **B. About 107 strings on the new landing have no key.** They are hard-coded English in eight `*-copy.ts` files, so they show in English in all 96 non-English locales. This is the work to do: add them as keys and translate them. No key needs re-translating.
- **C. The board-and-phone visual is now exactly 85% of its old size** at 1440, 768 and 390, in Chromium and WebKit:
  - the board, the phone, their overlap and the −3° tilt scaled together;
  - it is centred in its column, and the text column has not moved;
  - the section is 84 / 69 / 55px shorter (desktop / tablet / phone);
  - the animation, its timing and the "fully in view" rule are unchanged;
  - CLS is 0, and RTL and pseudo pass;
  - `scripts/landing-page-6-screens.cjs` ran 67/0, and landing-capture-1 ran 52/0.

## 0. Flags

- **Nothing arrived garbled, and the brief had no contradictions.**
- **landing-capture-1: I changed more than its size expectations.** The brief said to update only those, but the script's size checks are ratios (600/560, 350/365), and the scaling does not change them. It failed for two other reasons, both left over from landing-page-5's new drop bar:
  - it looked for the drop zone's old "click to browse" text and its old `dropText` part;
  - it expected the old bar's 60px height and 14px corners.

  I changed those expectations to the bar as it is now: "Drag your menu photo here" in `dropLead`, 76px tall, 16px corners. Each change has a comment, and I changed nothing else. If you'd rather keep that script as it was, it will fail on the drop bar until it is updated.
- **The "before" sizes were re-entered by hand.** `docs/landing-page-6/baseline-before.json` holds the sizes measured before the CSS change. My measuring helper rewrote that file once after the change, so I typed it back in from the before-run's printed output. The values are in §3.2. They are also consistent with the result: every "after" figure is 85.00% of them, ±0.02.
- **The language audit scripts are outside the repo,** because the brief allowed only one new script. They are `/private/tmp/claude-501/s/461505140592/scratchpad/lang-audit.cjs` and its output `/private/tmp/claude-501/s/461505140592/scratchpad/lang-audit.json`. The part A script is `/private/tmp/claude-501/s/461505140592/scratchpad/testi.cjs`. That folder can be cleared by a restart, so keep a copy if you want to re-run them.
- **For part A, I also loaded hatchgrab.com** for the same eight countries. These were plain read-only page loads, and the result is the same as on the dev server (§1).

## 1. Part A: where the testimonial shows (read-only)

### 1.1 The rule

**The testimonial shows only when the page's country code is `GB`.** The same line decides it in both places:

| Page | What decides it | File |
|---|---|---|
| The live landing | `const showTestimonial = s.countryCode === 'GB'`. Its comment says it is shown "to GB visitors only (Language Phase 1e). Decided by the page's country code, never by a word." | `app/(public)/(site)/landing/page.tsx:221` |
| /dev/landing-preview | The same rule, in `loadLandingContext`: `const showTestimonial = s.countryCode === 'GB'`. The preview adds one dev-only switch: `showTestimonial: base.showTestimonial \|\| ?testimonial=1`. | `components/public/landing/landing-current-sections.tsx:56` and `app/(app)/dev/landing-preview/page.tsx:41` |

- **Both testimonials follow the same rule.** The preview has a "current" testimonial and a "new" one (the white band, `TestimonialNewSection` in `landing-sections.ts:99`). Both read `ctx.showTestimonial`.
- **`s.countryCode` comes from the address** (/uk → GB, /fr → FR, …). It does not come from the language. That is why /ie (English) has no testimonial.

### 1.2 What I saw (1440 wide, Chromium)

| Country | Language | Live landing (dev) | Preview, `?country=` | hatchgrab.com today |
|---|---|---|---|---|
| uk | en-GB | **shown** | **shown** | **shown** |
| us | en-US | not shown | not shown | not shown |
| ie | en-IE | not shown | not shown | not shown |
| fr | fr-FR | not shown | not shown | not shown |
| de | de-DE | not shown | not shown | not shown |
| es | es-ES | not shown | not shown | not shown |
| au | en-AU | not shown | not shown | not shown |
| ca | en-CA | not shown | not shown | not shown |

- **The live landing (dev):** `localhost:3000/<cc>` and `hatchgrab.localhost:3000/<cc>`, both with the same result.
- **hatchgrab.com:** the server HTML of `https://www.hatchgrab.com/<cc>`, searched for "Pizzeria Gusto" and the award line.
- **The two pages do not differ.**

### 1.3 Why it can look as if it shows everywhere

Each of these sends you to the UK page, or puts the testimonial on screen, without the address changing to a non-UK country:

- **The preview's country is UK unless the address says otherwise.** `/dev/landing-preview` with no `?country=` is the UK. Changing the country in the preview's toolbar reloads it with `?country=…`, and then the testimonial disappears.
- **The toolbar always lists "Testimonial (GB only)"** with its current/new switch, in every country. Outside the UK that row renders nothing.
- **`?testimonial=1` (landing-page-3's dev switch) shows it in any country.** The toolbar drops that switch when you change country or a section (`previewHref` keeps only `country` and `s`).
- **On the dev server, `/` has no location to go on**, so it opens /uk unless an `hg_country` cookie or `?country=` says otherwise (`proxy.ts`). The same cookie also decides `/` on hatchgrab.com.
- **The preview's footer country links open the live landing**, not the preview. The same goes for the header's logo.

If you still see it on a non-UK address, send me that exact address (with its `?…`) and I'll trace it.

## 2. Part B: does every word on the new landing exist in every language? (read-only)

### 2.1 How it was checked

- **Scope:** every visible string in the new header, the hero (including the tablet and phone drawing), the feature strip, "Order ahead", What it does, Getting going, "See your menu live", the testimonial, pricing, the closing panel, the new footer and the new upload pop-up.
- **Where each string comes from:** a message key (`t('…')`), or English typed into a `*-copy.ts` file or the component.
- **What a locale actually shows:** I merged the files the way the site does (`lib/i18n/registry.ts` over `overrideChain`).
  - Regional files only hold their differences and fill the rest from their parent (es-AR → es-MX → es-ES, ar-SA → ar-AE, fr-MA → fr-FR, de-AT → de-DE, en-CA → en-US, …).
  - Anything still missing falls back to the en-GB English. That fallback counts as **missing**.
- **Locales:** all 113 `messages/*.json` the site ships. The 17 English locales are en-GB plus their own spelling changes, so they cannot be "missing". They are listed but not scored. The other 96 are scored.
- **"English left in":** the locale's value is the same as the English.
- **"Old wording":** for every key whose English changed in git history, I found the commit that changed it. I then checked whether the value a locale shows is still the one its source file had before that commit.
  - Limit: a translation that was edited, but still means the old English, would pass this test. For the six changed keys I read fr, de and ja by eye; all carry the new meaning.

### 2.2 Keys: all present, none on an old wording

- **163 keys (169 uses) in 13 namespaces:** `landing`, `landingNav`, `landingFooter`, `pricing`, `planPrompt`, `comparison`, `dashboard`, `orderCard`, `order`, `demoUpload` and `errorsOnboarding`, among others.
- **Missing: 0. Empty: 0. On old wording: 0.** This holds in all 96 non-English locales. The full per-key table is in the Appendix.
- **The recent rounds did not change any key's English.** Their new or changed wording went into the `*-copy.ts` files as English (§2.4). Where they reused live words, they reused the keys unchanged (landing-page-2 report, "Reused translated strings"; landing-page-3, "the live keys exactly"). So there is nothing for other languages to have missed.
- **Six keys did have their English changed earlier.** Every locale was updated to the new meaning:

| Key | English changed | Before → now | Locales still on the old wording |
|---|---|---|---|
| `landing.trust.freeMonth` (hero + closing) | 20 Oct 2026 | "First month 100% free, everything unlocked" → "First {n} months completely free, everything unlocked" | 0 |
| `landing.hero.ctaNote` | 21 Oct 2026 | "No signup, no card. See it working in under 60 seconds." → "Upload a photo of your menu and see it working in under 60 seconds. / No signup. No card." | 0 |
| `pricing.bar.first` | 21 Oct 2026 | "Under {to} of online orders a month → {plan}" → "Under {to} → {plan}" | 0 |
| `pricing.fee.feeOnly` | 11 Nov 2026 | "{fee}* on online card orders only…" → "{fee} on online orders only…" | 0 |
| `landingFooter.copyright` | 16 Oct 2026 | "© 2026 HatchGrab" → "© {year} HatchGrab" | 0 |
| `demoUpload.noPhoto` | 15 Oct 2026 | "Haven't got a menu photo to hand?" (straight → curly apostrophe) | 0 |

### 2.3 English left in other languages: all deliberate, one to check

| Key | English | Where it stays English | Judgement |
|---|---|---|---|
| `landing.testimonial.business`, `landingFooter.copyright` | "Pizzeria Gusto", "© {year} HatchGrab" | all 96 | names: right |
| `landingFooter.columns.legal` | "Legal" | 25 (Spanish, Catalan, Portuguese, …) | the same word in those languages |
| `landingFooter.contact` | "Contact" | 10 (French) | the same word in French |
| `landingFooter.columns.product` / `privacy` / `faq` | "Product" / "Privacy" / "FAQ" | nl / it, nl / id, fil | the same word in those languages |
| `pricing.bar.first` / `bar.last`, `demoUpload.send` | "Under …" / "Over …", "Send" | da, nb, sv | the same words in Danish, Norwegian and Swedish |
| `demoUpload.emailPlaceholder` | "you@yourtruck.co.uk" | ar-AE, ja-JP, ms-MY, pt-BR, th-TH, zh-HK | a sample address; a local domain would be nicer (not a gap) |
| **fil-PH: 9 product words** | "Features", "Settings", "Online ordering", "Private events", "WhatsApp auto-replies", "Upsells", "Stock countdown", "Online payments", "Auto-accept" | fil-PH only | **check:** Filipino product pages often keep these in English, and the rest of the file is translated ("Presyo"), so this looks deliberate. A Filipino speaker should confirm. |

### 2.4 Hard-coded English: the real gap

These strings have no key and show in English in **all 96 non-English locales**:

| Section | Text (hard-coded, in `components/public/landing/`) | Key | Locales missing | Locales on old wording |
|---|---|---|---|---|
| Header | "Help"; the phone menu button's name "Menu" | hard-coded (`landing-header-copy.ts`) | all 96 | — |
| Hero | the three pills "Online ordering", "Collection slots", "Kitchen control"; the subtitle "Let customers order ahead, choose collection times and help you stay in control — wherever you are." | hard-coded (`hero-copy.ts`) | all 96 | — |
| Hero (drawing) | the drawing's label for screen readers; "Today", "Market Square"; menu groups "Sides", "Pizzas"; dish names and descriptions (Margherita, Pepperoni, Veggie, Special, Four cheese, Garlic bread + 6 descriptions); order lines "2 × Margherita" …; the photo alt "Margherita pizza"; "Order placed ✓". The six customer names and "Bella Pizza" are names. | hard-coded (`hero-copy.ts`) | all 96 | — |
| Feature strip | "What HatchGrab does" (screen readers); "Paid straight to you", "Set up in minutes"; the four lines "Phone, tablet, laptop or card machine", "Card payments go to your own account", "Snap your menu and start taking orders", "Ordering pauses automatically". The two other headings are keys. | hard-coded (`feature-strip-copy.ts`) | all 96 | — |
| Order ahead | "ORDER AHEAD, COLLECT WITH EASE"; "Built for food trucks, not restaurants."; "Most ordering systems assume a fixed address, reliable wifi and the same hours every week."; the photo alt | hard-coded (`ordering-copy.ts`) | all 96 | — |
| What it does | everything: the eyebrow, heading, subtitle and link; the six cards' titles and texts; the device labels (Laptop, Tablet, Phone, Card machine); the social post ("this week", three dates and places, "Share to"); the WhatsApp question and reply; "Ordering paused", "Signal lost" | hard-coded (`what-it-does-copy.ts`) | all 96 | — |
| See your menu live | "INSTANT 60-SECOND CONVERSION"; "See your menu live before signing up for anything."; "Don't type dishes one by one. Drop a photo of your menu right here."; "Drag your menu photo here"; "Choose Photo"; the board's "MENU"; the phone's "Your menu", "Place order", "PHOTO", "Reading your menu…", "Add"; the camera label; the 8 dish names | hard-coded (`chalkboard-copy.ts`) | all 96 | — |
| Closing panel | "Try it with your own menu"; "See your menu working in under 60 seconds. No signup. No card."; "Got a question?"; "Send us a message". The button and trust items are keys. | hard-coded (`closing-copy.ts`) | all 96 | — |
| Upload pop-up | the lead line; "Photo or PDF", "Paste text" and the switch's label; "Choose Photo"; "or drag it here"; the paste placeholder; the email note; the privacy line. Everything else in the pop-up is a live, translated key. | hard-coded (`upload-popup-copy.ts`) | all 96 | — |
| Getting going, testimonial, pricing, footer | — | all keys | 0 | 0 |

Notes:
- **English-speaking countries:** these strings are British English and British data in every English locale. "£12" on the chalkboard dishes and "Fewer queues" in What it does show the same in en-US, en-CA and en-AU. That is a localisation choice, not a missing key.
- **What it does' dates** ("Tue 8 Dec") are English-formatted in every locale.

### 2.5 Totals

- **Strings to add and translate:** about **107**, in all **96 non-English locales** (≈ 10,300 translations). By section:
  - Header 2
  - Hero 28 (35 strings minus 7 names)
  - Feature strip 7
  - Order ahead 4
  - What it does 33 (minus "Bella Pizza", Facebook and Instagram)
  - See your menu live 20
  - Closing 4
  - Upload pop-up 9
  - Headings split into pieces for the orange accent are counted once.
- **Strings to re-translate: 0.** No key is missing, empty or on an old wording in any locale.
- **To check: 1 locale.** fil-PH's 9 English product words (§2.3).

## 3. Part C: the "See your menu live" visual at 85%

### 3.1 What changed

Only `components/public/landing/chalkboard-to-menu.module.css` changed:

- **A new token**, `--cap-visual-scale: 0.85`.
- **`.visual` is `calc(100% * scale)` wide**, at most `600px × scale`, with `justify-self: center`. The drawing is laid out at its design size and scaled by `--u = 100cqw / --cap-w`, so the board, the phone, their overlap and the tilt all shrink by the same factor. Nothing inside the phone re-lays out.
  - On phones, the stacked column already centres it.
- **The section's reserved height** (`contain-intrinsic-size`, used before it is drawn) went from 768 to 684 on desktop and to 730 on phones. This keeps CLS at 0.

Unchanged:
- the text column's CSS;
- the animator and every timing;
- the 400ms "fully in view" hold.

The live landing does not use this section. `/dev/chalkboard-section` shows the same component, so it is 85% there too.

### 3.2 Sizes before → after (Chromium; WebKit is the same to within 0.1px)

| Width | Visual | Board | Phone | Section height | Text column |
|---|---|---|---|---|---|
| 1440 | 600 × 560 → **510 × 476** (85.00%) | 351 → 298.34 wide | 290.17 → 246.64 wide | 768 → **684** (−84) | 520 wide at 805 → same |
| 768 | 440 × 458.84 → **374 × 390.02** (85.00%) | 248.91 → 211.56 | 243.19 → 206.71 | 810.81 → **741.98** (−68.83) | 600 wide at 84 → same |
| 390 | 350 × 365 → **297.5 × 310.25** (85.00%) | 198 → 168.30 | 193.44 → 164.43 | 776.16 → **721.41** (−54.75) | 350 wide at 20 → same |

- **Heights:** the board and phone heights are also 85.00% ±0.02.
- **Tilt:** the phone is still at −3° (+3° in RTL).
- **Section height:** the section shrank by exactly the height the visual lost.

### 3.3 Checks: `scripts/landing-page-6-screens.cjs`, 67 passed, 0 failed

Run on /dev/landing-preview (localhost:3000), in Chromium and WebKit:

- **1440 / 768 / 390, sizes:** the visual is 85.00% of its old width and height. The board and phone are 84.98–85.02%. The overlap is 24.65 / 23.5 / 18.71px, a constant share of the visual, so it scaled with it.
- **Layout:** the visual is centred in its column, 0px off. The text column has not moved. The section is shorter by the visual's lost height. Nothing scrolls sideways or sticks out of the section.
- **Animation:** it waits while half the visual is in view, then plays 407–421ms after the visual is fully in view (the 400ms hold). It plays end to end: the timeline is 5,550ms at every width, and ends with the menu page up, 8 rows, "Place order" and the phone at rest.
- **CLS 0.0000** at 1440, 768 and 390 (Chromium), scrolling down the whole preview to the section and playing it.
- **RTL (`?country=ae`) and `?pseudo=1`, 1440 and 390:** 85%, centred, mirrored in RTL (phone on the board's left, visual on the right), no overflow.
- **The live landing (`hatchgrab.localhost:3000/uk`, 1440 and 390):** same size as docs/landing-preview-1's screenshots and **0 differing pixels**.
- **Evidence:** `docs/landing-page-6/`:
  - `checks.json`;
  - the screenshots `end-*`, `played-*`, `rtl-*`, `pseudo-*` and `live-*`;
  - `baseline-before.json`.

### 3.4 landing-capture-1: 52 passed, 0 failed

This is after the drop-bar expectation changes flagged in §0. Its frames check (0.5 / 2.35 / 3.2 / 6s) also passes, which confirms the timeline is unchanged. So does its 1440 × 700 "fully in view" check, and its own live-landing pixel check (0 differing pixels).

### 3.5 The live landing

It is unchanged: 0 differing pixels at 1440 and 390, in both scripts. No file the live landing uses was edited.

## 4. Not done

- **Nothing was translated**, as the brief said. Turning the ~107 hard-coded strings into keys is a separate task, and so are their 96 translations.
- **No real-iPhone check.** To check on your phone: **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**, at "See your menu live".
- **No reference-manual update** (not in this brief's file list).

## Appendix: every key, every locale

There are 169 key uses in 96 non-English locales. "English left in" lists the locales whose value is the English, or the count if there are more than six; §2.3 judges each.

| Section | Text (en-GB) | Key | Locales missing | Locales on old wording | English left in |
|---|---|---|---|---|---|
| Header | HatchGrab home | `landingNav.homeLabel` | 0 | 0 | — |
| Header | Features | `landingNav.features` | 0 | 0 | fil-PH |
| Header | Pricing | `landingNav.pricing` | 0 | 0 | — |
| Header | Log in | `landingNav.logIn` | 0 | 0 | — |
| Header | Try free | `pricing.card.tryFree` | 0 | 0 | — |
| Hero | The ordering system built for <lean>food trucks.</lean> | `landing.hero.title` | 0 | 0 | — |
| Hero | Upload my menu → | `landing.hero.cta` | 0 | 0 | — |
| Hero | <lead>Upload a photo of your menu and see it working in under 60 secon | `landing.hero.ctaNote` | 0 | 0 (English changed 2026-10-21) | — |
| Hero | {months, plural, one {First month completely free, everything unlocked | `landing.trust.freeMonth` | 0 | 0 (English changed 2026-10-20) | — |
| Hero | No card needed | `landing.trust.noCard` | 0 | 0 | — |
| Hero | Cancel anytime, no contract | `landing.trust.cancel` | 0 | 0 | — |
| Hero (tablet & phone drawing) | {n, plural, =0 {Orders} other {Orders ({count})}} | `dashboard.tabs.orders` | 0 | 0 | — |
| Hero (tablet & phone drawing) | + Add order | `dashboard.tabs.add` | 0 | 0 | — |
| Hero (tablet & phone drawing) | Menu & Stock | `dashboard.tabs.stock` | 0 | 0 | — |
| Hero (tablet & phone drawing) | Settings | `dashboard.tabs.settings` | 0 | 0 | fil-PH |
| Hero (tablet & phone drawing) | New | `dashboard.orders.statNew` | 0 | 0 | — |
| Hero (tablet & phone drawing) | Confirmed | `dashboard.orders.statConfirmed` | 0 | 0 | — |
| Hero (tablet & phone drawing) | Done | `dashboard.orders.statDone` | 0 | 0 | — |
| Hero (tablet & phone drawing) | {tone, select, paused {⏸ Paused} live {● Live} finished {● Finished} c | `dashboard.eventBar.status` | 0 | 0 | — |
| Hero (tablet & phone drawing) | {status, select, pending {New} confirmed {Confirmed} rejected {Rejecte | `orderCard.status` | 0 | 0 | — |
| Hero (tablet & phone drawing) | Order from {truck} | `order.orderFrom` | 0 | 0 | — |
| Hero (tablet & phone drawing) | Collection time | `order.collectionTimeTitle` | 0 | 0 | — |
| Hero (tablet & phone drawing) | Place order | `order.placeOrder` | 0 | 0 | — |
| Feature strip | Works on any device | `landing.does.devicesTitle` | 0 | 0 | — |
| Feature strip | No signal? Keep serving. | `landing.does.offlineTitle` | 0 | 0 | — |
| Getting going | Getting going | `landing.steps.eyebrow` | 0 | 0 | — |
| Getting going | Get set up and start taking orders in about 15 minutes. | `landing.steps.title` | 0 | 0 | — |
| Getting going | Three things to sort — and two of them just need a photo. | `landing.steps.lede` | 0 | 0 | — |
| Getting going | Build your menu | `landing.steps.menuTitle` | 0 | 0 | — |
| Getting going | Photograph your board or paste it in. Items, prices and extras all com | `landing.steps.menuBody` | 0 | 0 | — |
| Getting going | Add your schedule | `landing.steps.scheduleTitle` | 0 | 0 | — |
| Getting going | Got it on your website? We’ll read it from there and keep it up to dat | `landing.steps.scheduleBody` | 0 | 0 | — |
| Getting going | Share your link | `landing.steps.shareTitle` | 0 | 0 | — |
| Getting going | Post it on Facebook, stick the QR on the van. Orders land on your scre | `landing.steps.shareBody` | 0 | 0 | — |
| Testimonial (GB only) | HatchGrab has made ordering so much easier. Everything's organised, we | `landing.testimonial.quote` | 0 | 0 | — |
| Testimonial (GB only) | Mobile Pizzeria of the Year | `landing.testimonial.award` | 0 | 0 | — |
| Testimonial (GB only) | Regional winner | `landing.testimonial.awardScope` | 0 | 0 | — |
| Testimonial (GB only) | Pizzeria Gusto | `landing.testimonial.business` | 0 | 0 | 96 locales |
| Testimonial (GB only) | Nadia & Bogdan — owners | `landing.testimonial.byline` | 0 | 0 | — |
| Pricing | Pricing | `landing.pricing.eyebrow` | 0 | 0 | — |
| Pricing | Start free. Upgrade when you need to. | `landing.pricing.title` | 0 | 0 | — |
| Pricing | Switching from another platform? | `landing.pricing.switchHead` | 0 | 0 | — |
| Pricing | See what you’d be paying on HatchGrab for the same orders. Takes about | `landing.pricing.switchBody` | 0 | 0 | — |
| Pricing | Compare what you’re paying | `landing.pricing.switchCta` | 0 | 0 | — |
| Pricing | Coming soon | `pricing.comingSoon` | 0 | 0 | — |
| Pricing | {months, plural, one {Your first month is completely free — every feat | `pricing.banner.title` | 0 | 0 | — |
| Pricing | Prices in {currency} ({code}) | `pricing.currencyLine` | 0 | 0 | — |
| Pricing | Most trucks | `pricing.card.mostTrucks` | 0 | 0 | — |
| Pricing | per truck / month | `pricing.card.perTruckMonth` | 0 | 0 | — |
| Pricing | Everything to run a service | `pricing.card.everything` | 0 | 0 | — |
| Pricing | Everything in {plan}, plus | `pricing.card.everythingIn` | 0 | 0 | — |
| Pricing | Try free | `pricing.card.tryFree` | 0 | 0 | — |
| Pricing | See every feature → | `pricing.card.seeEvery` | 0 | 0 | — |
| Pricing | Which plan is cheapest for me? | `pricing.bar.title` | 0 | 0 | — |
| Pricing | Your online orders each month | `pricing.bar.subtitle` | 0 | 0 | — |
| Pricing | * Plus Stripe’s card processing on online card orders (currently {card | `pricing.footnote` | 0 | 0 | — |
| Pricing | <b>{fee}</b> on online orders only. Walk-up orders are always free. | `pricing.fee.feeOnly` | 0 | 0 (English changed 2026-11-11) | — |
| Pricing | <b>{fee}*</b> on online orders only. Walk-up orders are always free. | `pricing.fee.feeOnlyCard` | 0 | 0 | — |
| Pricing | First <b>{included}</b> of online orders included each month, then <b> | `pricing.fee.included` | 0 | 0 | — |
| Pricing | First <b>{included}</b> of online orders included each month, then <b> | `pricing.fee.includedNoMark` | 0 | 0 | — |
| Pricing | <b>No HatchGrab fees</b> on online orders, however busy you get. One p | `pricing.fee.noFee` | 0 | 0 | — |
| Pricing | <b>{fee}</b> on pre-orders, billed monthly | `pricing.fee.feeOnlyMonthly` | 0 | 0 | — |
| Pricing | First <b>{included}</b> of pre-orders included each month. Then <b>{fe | `pricing.fee.includedMonthly` | 0 | 0 | — |
| Pricing | Under {to} → <b>{plan}</b> | `pricing.bar.first` | 0 | 0 (English changed 2026-10-21) | da-DK, nb-NO, sv-SE |
| Pricing | {from} – {to} → <b>{plan}</b> | `pricing.bar.middle` | 0 | 0 | — |
| Pricing | Over {from} → <b>{plan}</b> | `pricing.bar.last` | 0 | 0 | da-DK, nb-NO |
| Pricing | Any volume → <b>{plan}</b> | `pricing.bar.only` | 0 | 0 | — |
| Pricing | Walk-up orders & kitchen screen | `pricing.base.walkUp` | 0 | 0 | — |
| Pricing | Online ordering | `pricing.base.online` | 0 | 0 | fil-PH |
| Pricing | Pre-orders & collection times | `pricing.base.preorders` | 0 | 0 | — |
| Pricing | Kitchen capacity management | `pricing.base.capacity` | 0 | 0 | — |
| Pricing | Private events | `pricing.base.privateEvents` | 0 | 0 | fil-PH |
| Pricing | Kitchen ticket printing | `pricing.base.printing` | 0 | 0 | — |
| Pricing | iPhone, iPad and Android kitchen app | `pricing.base.app` | 0 | 0 | — |
| Pricing | Unlimited online orders, 0% HatchGrab fee | `pricing.money.unlimitedOrders` | 0 | 0 | — |
| Pricing | Same price in your busiest month | `pricing.money.samePrice` | 0 | 0 | — |
| Pricing | WhatsApp auto-replies | `pricing.added.whatsapp_replies` | 0 | 0 | fil-PH |
| Pricing | Social media posts — your Facebook and Instagram schedule — ready to p | `pricing.added.schedule_graphics` | 0 | 0 | — |
| Pricing | Custom event types & pricing | `pricing.added.event_types` | 0 | 0 | — |
| Pricing | Discovery map listing | `planPrompt.features.discovery_map.name` | 0 | 0 | — |
| Pricing | The web dashboard | `planPrompt.features.web_dashboard.name` | 0 | 0 | — |
| Pricing | The kitchen app | `planPrompt.features.ipad_kds.name` | 0 | 0 | — |
| Pricing | The QR code menu | `planPrompt.features.qr_menu.name` | 0 | 0 | — |
| Pricing | Meal deals | `planPrompt.features.meal_deals.name` | 0 | 0 | — |
| Pricing | Upsells | `planPrompt.features.upsells.name` | 0 | 0 | fil-PH |
| Pricing | Walk-up orders | `planPrompt.features.walkup_orders.name` | 0 | 0 | — |
| Pricing | Pay at Hatch ordering | `planPrompt.features.online_ordering_pay_at_hatch.name` | 0 | 0 | — |
| Pricing | The sold-out toggle | `planPrompt.features.sold_out_toggle.name` | 0 | 0 | — |
| Pricing | Stock countdown | `planPrompt.features.stock_countdown.name` | 0 | 0 | fil-PH |
| Pricing | Offline order protection | `planPrompt.features.offline_protection.name` | 0 | 0 | — |
| Pricing | Online payments | `planPrompt.features.online_payments.name` | 0 | 0 | fil-PH |
| Pricing | Advance pre-ordering | `planPrompt.features.advance_preordering.name` | 0 | 0 | — |
| Pricing | Customer time slots | `planPrompt.features.time_slot_selection.name` | 0 | 0 | — |
| Pricing | Kitchen capacity management | `planPrompt.features.smart_batch_pacing.name` | 0 | 0 | — |
| Pricing | Auto-accept | `planPrompt.features.auto_accept.name` | 0 | 0 | fil-PH |
| Pricing | Messenger & Instagram auto-replies | `planPrompt.features.instagram_messenger_replies.name` | 0 | 0 | — |
| Pricing | Branded QR codes | `planPrompt.features.branded_qr_code.name` | 0 | 0 | — |
| Pricing | Advanced reporting | `planPrompt.features.advanced_reporting.name` | 0 | 0 | — |
| Pricing | Kitchen ticket printing | `planPrompt.features.ticket_printing.name` | 0 | 0 | — |
| Pricing | Multi-device kitchen sync | `planPrompt.features.multi_device_kds.name` | 0 | 0 | — |
| Pricing | The cook screen | `planPrompt.features.cook_screen.name` | 0 | 0 | — |
| Pricing | Your schedule on your own website | `planPrompt.features.embed_schedule.name` | 0 | 0 | — |
| Pricing | Private events | `planPrompt.features.private_events.name` | 0 | 0 | fil-PH |
| Pricing | Documents | `planPrompt.features.paperwork.name` | 0 | 0 | — |
| Closing panel | Upload my menu → | `landing.hero.cta` | 0 | 0 | — |
| Closing panel | {months, plural, one {First month completely free, everything unlocked | `landing.trust.freeMonth` | 0 | 0 (English changed 2026-10-20) | — |
| Closing panel | No card needed | `landing.trust.noCard` | 0 | 0 | — |
| Closing panel | Cancel anytime, no contract | `landing.trust.cancel` | 0 | 0 | — |
| Footer | Product | `landingFooter.columns.product` | 0 | 0 | nl-BE, nl-NL |
| Footer | Company | `landingFooter.columns.company` | 0 | 0 | — |
| Footer | Legal | `landingFooter.columns.legal` | 0 | 0 | 25 locales |
| Footer | Features | `landingFooter.features` | 0 | 0 | fil-PH |
| Footer | Pricing | `landingFooter.pricing` | 0 | 0 | — |
| Footer | FAQ | `landingFooter.faq` | 0 | 0 | fil-PH, id-ID |
| Footer | About | `landingFooter.about` | 0 | 0 | — |
| Footer | Contact | `landingFooter.contact` | 0 | 0 | 10 locales |
| Footer | Privacy | `landingFooter.privacy` | 0 | 0 | fil-PH, it-IT, nl-BE, nl-NL |
| Footer | Terms | `landingFooter.terms` | 0 | 0 | — |
| Footer | © {year} HatchGrab | `landingFooter.copyright` | 0 | 0 (English changed 2026-10-16) | 96 locales |
| Footer | Download HatchGrab on the App Store | `landingFooter.badges.appStoreLink` | 0 | 0 | — |
| Footer | Download on the App Store | `landingFooter.badges.appStoreAlt` | 0 | 0 | — |
| Footer | Get HatchGrab on Google Play | `landingFooter.badges.googlePlayLink` | 0 | 0 | — |
| Footer | Get it on Google Play | `landingFooter.badges.googlePlayAlt` | 0 | 0 | — |
| Footer | HatchGrab home | `landingNav.homeLabel` | 0 | 0 | — |
| Footer | Country: {name}. Change country | `landingNav.country.button` | 0 | 0 | — |
| Footer | Country | `landingNav.country.menu` | 0 | 0 | — |
| Footer | Prices, language and settings change to match. | `landingNav.country.subline` | 0 | 0 | — |
| Footer | Choose your country | `landingNav.country.title` | 0 | 0 | — |
| Footer | Compare | `comparison.footer.heading` | 0 | 0 | — |
| Footer | Ordering system comparison | `comparison.footer.link` | 0 | 0 | — |
| Upload pop-up | Upload your menu | `demoUpload.dialogLabel` | 0 | 0 | — |
| Upload pop-up | We couldn’t read that menu | `demoUpload.failedHeading` | 0 | 0 | — |
| Upload pop-up | Close | `demoUpload.close` | 0 | 0 | — |
| Upload pop-up | Sometimes a photo is too dark, too angled, or handwritten. That’s ours | `demoUpload.failedIntro` | 0 | 0 | — |
| Upload pop-up | This usually takes under 60 seconds. | `demoUpload.usually` | 0 | 0 | — |
| Upload pop-up | This is taking longer than usual — big menus sometimes do. | `demoUpload.slow` | 0 | 0 | — |
| Upload pop-up | Keep waiting | `demoUpload.keepWaiting` | 0 | 0 | — |
| Upload pop-up | Or look round with a sample menu while you wait | `demoUpload.sampleWhileYouWait` | 0 | 0 | — |
| Upload pop-up | This <b>won’t be your menu</b> — it’s a stand-in so you can see how it | `demoUpload.standIn` | 0 | 0 | — |
| Upload pop-up | See sample menu | `demoUpload.seeSample` | 0 | 0 | — |
| Upload pop-up | Try again | `demoUpload.tryAgain` | 0 | 0 | — |
| Upload pop-up | Try this photo again | `demoUpload.tryPhotoAgain` | 0 | 0 | — |
| Upload pop-up | Try a different photo | `demoUpload.tryDifferent` | 0 | 0 | — |
| Upload pop-up | ← Upload another photo | `demoUpload.uploadAnother` | 0 | 0 | — |
| Upload pop-up | Or look round with a sample menu | `demoUpload.orSample` | 0 | 0 | — |
| Upload pop-up | Or we’ll build it for you | `demoUpload.orBuild` | 0 | 0 | — |
| Upload pop-up | ✓ Thanks — we’ve got it. We’ll email you. | `demoUpload.buildSent` | 0 | 0 | — |
| Upload pop-up | Leave your email and a real person will put your menu in and send you  | `demoUpload.buildBody` | 0 | 0 | — |
| Upload pop-up | you@yourtruck.co.uk | `demoUpload.emailPlaceholder` | 0 | 0 | ar-AE, ja-JP, ms-MY, pt-BR, th-TH, zh-HK |
| Upload pop-up | … | `demoUpload.sending` | 0 | 0 | — |
| Upload pop-up | Send | `demoUpload.send` | 0 | 0 | da-DK, nb-NO |
| Upload pop-up | Haven’t got a menu photo to hand? | `demoUpload.noPhoto` | 0 | 0 (English changed 2026-10-15) | — |
| Upload pop-up | Build my demo → | `demoUpload.build` | 0 | 0 | — |
| Upload pop-up | Your email | `demoUpload.emailLabel` | 0 | 0 | — |
| Upload pop-up | Please enter a valid email address. | `demoUpload.emailInvalid` | 0 | 0 | — |
| Upload pop-up | Image or PDF | `demoUpload.fields.fileTypes` | 0 | 0 | — |
| Upload pop-up | Something went wrong. Please try again. | `demoUpload.error.somethingWrong` | 0 | 0 | — |
| Upload pop-up | We couldn’t reach the server. Check your connection and try again. | `demoUpload.error.serverUnreachable` | 0 | 0 | — |
| Upload pop-up | Couldn’t send that — try again. | `demoUpload.error.sendFailed` | 0 | 0 | — |
| Upload pop-up | Reading your menu… | `demoUpload.steps.reading` | 0 | 0 | — |
| Upload pop-up | Found your items… | `demoUpload.steps.found` | 0 | 0 | — |
| Upload pop-up | Setting up your kitchen… | `demoUpload.steps.kitchen` | 0 | 0 | — |
| Upload pop-up | Building your ordering page… | `demoUpload.steps.page` | 0 | 0 | — |
| Upload pop-up | Almost ready… | `demoUpload.steps.almost` | 0 | 0 | — |
| Upload pop-up | Building your sample truck… | `demoUpload.templateSteps.truck` | 0 | 0 | — |
| Upload pop-up | Setting up the menu… | `demoUpload.templateSteps.menu` | 0 | 0 | — |
| Upload pop-up | Setting up the kitchen… | `demoUpload.templateSteps.kitchen` | 0 | 0 | — |
| Upload pop-up | Building the ordering page… | `demoUpload.templateSteps.page` | 0 | 0 | — |
| Upload pop-up | Almost ready… | `demoUpload.templateSteps.almost` | 0 | 0 | — |
