# landing-page-12 — report

**Date:** 10 December 2026 · **Branch:** batch-2 · **State:** uncommitted, not deployed. Background work only: the live landing is pixel-identical (§5), no live message key changed, and the operator dashboard header stays #0F172A.

## 1. Summary

**Done, in the feature strip below the hero:**
- **Phones:** the 2 × 2 grid now uses the full content width. Each icon and heading is centred in its own half, so the two columns sit towards the sides. Headings are Public Sans 500 at 17px, line-height 1.3, with no hyphenation.
- **"Set up in minutes" → "15-minute setup"**, with a lightning-bolt icon in place of the camera.
- **"Paid straight to you" → "Paid upfront"** (wallet icon, as before).
- **Country-dependent second item:** in a country without online card payments, the same position shows **"Orders before you open"** with a clock. The rule is the one the Features page and pricing use, `offersOnlineCardPayments()` (§4).
  - Of the 210 countries switched on, 50 get "Paid upfront" and 160 get "Orders before you open".
- **Translations:** every new string is translated into every locale by the landing-i18n-1/2 route.

**Checks:** `scripts/landing-page-12-screens.cjs` run 1: **172 of 176** passed. The 4 failures are the check's own mistake, not the page's (§5): in Arabic the first item sits in the right-hand half, and the check assumed the left. Scored against the mirrored centres, the icons it recorded are within 0.5px. The check is fixed.
- **The German, French and Arabic words need a dev-server restart.** The server still serves the words it cached before this round, so 40 word checks in de, fr, ae, ma and eg were held as "restart", not failed. English (uk, us, ng) shows every new heading and line.
- The live landing is pixel-identical (0 differing pixels), and there's no layout shift after the fonts load.

## 0. Flags

- **Nothing arrived garbled.**
- **Your decision on item 2 (B):** "15-minute setup" goes ahead. The 60-second lines stay as they are (they describe the menu preview):
  - the closing panel's "See your menu working in under 60 seconds";
  - the menu-photo section's eyebrow "INSTANT 60-SECOND CONVERSION";
  - the upload pop-up's "See it as an ordering page in under 60 seconds".
- **The FAQ is not touched.** Its "How long does it take to set up?" answer ("Upload a photo of your menu and see it working in under 60 seconds. When you're ready, sign up … We then switch your ordering page on.") should also mention about 15 minutes. That is your separate change (open point 1).
- **Getting going already agrees:** "Get set up and start taking orders in about 15 minutes." (live key `landing.steps.title`). The hero states no setup time.
- **Full stops on the desktop short lines.** Your three new lines end with a full stop, as you wrote them:
  - "Snap your menu and start taking orders."
  - "Card payments go straight to your account."
  - "Customers order ahead, so you're busy from the first minute."
  - The two unchanged lines don't: "Phone, tablet, laptop or card machine" and "Ordering pauses automatically".
  - So on desktop two of the four lines end with a full stop and two don't. I kept your wording; open point 2.
- **"No signal? Keep serving" wraps to two lines again on phones.** landing-page-11 had made it fit on one line by letting the columns follow their words. Equal halves at 17px leave about 167px per heading at 390, and it needs about 195px. Your brief only asks that "15-minute setup" fit on one line, and it does.
- **One edit outside the strip's own files:** the strip's entry in `components/public/landing/landing-sections.ts`. It now passes the country's `offersOnlineCardPayments(ctx.s)` to the strip (one import, two lines). Without it the strip can't know the country.
- **New keys only:** the old `strip.paidTitle`, `paidLine`, `setupTitle` and `setupLine` stay in the message files, read by nothing now.

## 2. What changed

### 2.1 Phones (below 760px) — `feature-strip.module.css`
- **Grid:** `repeat(2, minmax(0, 1fr))`, two equal halves, 16px apart, inside the page's 20px side padding. landing-page-11's content-sized columns are gone.
- **Each item** is centred in its half (icon and heading). At 390 the icon centres are at 104 and 287px, the middle of each 167px half.
- **Headings:** Public Sans **500**, **17px**, line-height **1.3**, `hyphens: manual`. The new landing never hyphenates (landing-brand.css).
- **Unchanged on phones:** the circle (54px), the icon size (24px), the short line hidden, and the 2 × 2 order: devices, payments / ordering ahead; setup, no signal.

### 2.2 The items — `feature-strip-copy.ts`, `FeatureStrip.tsx`

| Position | Payments country | Country without online card payments |
|---|---|---|
| 1 | Works on any device (phone icon) | same |
| 2 | **Paid upfront** (wallet) — "Card payments go straight to your account." | **Orders before you open** (clock) — "Customers order ahead, so you're busy from the first minute." |
| 3 | **15-minute setup** (lightning bolt) — "Snap your menu and start taking orders." | same |
| 4 | No signal? Keep serving (no-signal icon) | same |

- The lightning bolt and the clock are drawn in the strip's own icon style: 24 × 24 grid, white 2px stroke, round ends. The camera icon is removed.
- Each changed item carries `data-strip-icon` (wallet / clock / zap) for the checks.
- `featureStripCopyFor(locale, payments = true)` and `<FeatureStrip payments>`. The default `true` is what every live card country shows, so `/dev/hero-section` (which passes no country) shows "Paid upfront".

### 2.3 Desktop
- Unchanged apart from the words and icons: 22px / 600 headings, the short line under each, four columns.

## 3. Translations

- **Route:** the same as landing-i18n-1/2.
  1. en-GB.
  2. The 59 language bases, with back-translations in `docs/i18n/back/<locale>.json`.
  3. Regional overrides where a region already overrides the matching strip words (7 files, below).
  4. `scripts/split-messages.cjs`.
  5. `scripts/translation-check.cjs --locale` on all 59 bases.
- **New keys (6), all in `landingNew.strip`:** `setupFastTitle`, `setupFastLine`, `paidUpfrontTitle`, `paidUpfrontLine`, `orderAheadTitle`, `orderAheadLine`. `landingNew` now has 116 keys.
- **The number:** every language's Getting going title already writes "15" in Western digits ("about 15 minutes"), including Arabic, Bengali, Nepali, Hindi, Urdu, Khmer, Lao and Thai. So every "15-minute setup" writes 15 the same way. Spacing follows the locale: zh-HK / zh-TW "15 分鐘", ja "15分", ko "15분", Sinhala "විනාඩි 15ක්", Swahili "dakika 15".
- **Punctuation:** each line ends as that language ends a sentence: "。" in Japanese and Chinese, "।" in Hindi and Bengali, "።" in Amharic, "։" in Armenian, "۔" in Urdu, "។" in Khmer. Thai lines have none, as Thai doesn't use a full stop.
- **Regional overrides** (the region already had its own words for these strip lines):
  - es-AR, es-PY, es-UY (voseo): "Sacale una foto a tu menú y empezá a recibir pedidos.", "Cobrás por adelantado", "…así que tenés trabajo desde el primer minuto."
  - es-CL, es-PE: "Tómale una foto a tu carta y empieza a recibir pedidos."; es-MX: "…a tu menú…".
  - pt-AO: "Fotografe o menu…" and "…vão directamente para a sua conta." (Angola's spelling, as its existing line).
- **translation-check:** 54 of 59 exit 0. The other five (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN) fail only on the same 88 receipt / dashboard keys that were already missing before this round.
- **Flags on the new keys** (full list with `--max`):
  - **"Drift"**: the back-translation's words differ from the English (e.g. de "In 15 Minuten startklar" → "Ready to go in 15 minutes"). These are paraphrases, not errors.
  - **Length:** Greek "Πληρωμή εκ των προτέρων", Malay "Dibayar terlebih dahulu", Tamil "முன்கூட்டியே கொடுப்பனவு" and Filipino "Setup sa loob ng 15 minuto" were flagged as much longer than the English. They were shortened to "Προπληρωμή", "Dibayar dahulu", "முன்பணம்" and "Handa sa 15 minuto".
  - **"English left":** Filipino "order", "card payments", "account", "customer", "busy", as the language's existing strip lines already use. Bosnian "minute" is the Bosnian word "minute" (genitive), a false positive.
- **Live keys changed: 0.** All 114 files' content outside `landingNew` matches landing-i18n-1's fingerprints.

**The new headings, per language** (setup · paid upfront · orders before you open):

| Locale | 15-minute setup | Paid upfront | Orders before you open |
|---|---|---|---|
| en-GB | 15-minute setup | Paid upfront | Orders before you open |
| am-ET | በ15 ደቂቃ ዝግጁ | ክፍያ አስቀድሞ | ከመክፈትዎ በፊት ትዕዛዞች |
| ar-AE | إعداد في 15 دقيقة | الدفع مُقدَّمًا | طلبات قبل أن تفتح |
| az-AZ | 15 dəqiqəyə hazır | Ödəniş əvvəlcədən | Açılışdan əvvəl sifarişlər |
| bg-BG | Настройка за 15 минути | Плащане предварително | Поръчки още преди да отворите |
| bn-BD | 15 মিনিটে সেটআপ | অগ্রিম পেমেন্ট | খোলার আগেই অর্ডার |
| bs-BA | Postavljanje za 15 minuta | Plaćeno unaprijed | Narudžbe prije otvaranja |
| ca-AD | Configuració en 15 minuts | Cobrament per avançat | Comandes abans d’obrir |
| cs-CZ | Nastavení za 15 minut | Placeno předem | Objednávky ještě před otevřením |
| da-DK | Klar på 15 minutter | Betalt på forhånd | Bestillinger før du åbner |
| de-DE | In 15 Minuten startklar | Im Voraus bezahlt | Bestellungen schon vor dem Öffnen |
| el-GR | Έτοιμο σε 15 λεπτά | Προπληρωμή | Παραγγελίες πριν ανοίξετε |
| es-ES | Listo en 15 minutos | Cobras por adelantado | Pedidos antes de abrir |
| et-EE | Valmis 15 minutiga | Makstud ette | Tellimused enne avamist |
| fi-FI | Käyttöön 15 minuutissa | Maksettu etukäteen | Tilauksia jo ennen avaamista |
| fil-PH | Handa sa 15 minuto | Bayad nang maaga | May order na bago ka magbukas |
| fr-FR | Prêt en 15 minutes | Payé d’avance | Des commandes avant l’ouverture |
| he-IL | הקמה תוך 15 דקות | תשלום מראש | הזמנות עוד לפני שפתחתם |
| hi-IN | 15 मिनट में सेटअप | एडवांस पेमेंट | खुलने से पहले ही ऑर्डर |
| hr-HR | Postavljanje za 15 minuta | Plaćeno unaprijed | Narudžbe prije otvaranja |
| hu-HU | Beállítás 15 perc alatt | Előre fizetve | Rendelések már nyitás előtt |
| hy-AM | Կարգավորում 15 րոպեում | Վճարված նախապես | Պատվերներ բացվելուց առաջ |
| id-ID | Siap dalam 15 menit | Dibayar di muka | Pesanan sebelum buka |
| is-IS | Uppsetning á 15 mínútum | Greitt fyrir fram | Pantanir áður en þú opnar |
| it-IT | Pronto in 15 minuti | Pagato in anticipo | Ordini prima di aprire |
| ja-JP | 15分で設定完了 | 代金は前払い | 開店前から注文が入る |
| ka-GE | მზადაა 15 წუთში | წინასწარ გადახდილი | შეკვეთები გახსნამდე |
| kk-KZ | 15 минутта баптау | Алдын ала төленеді | Ашылғанға дейін тапсырыстар |
| km-KH | រៀបចំក្នុង 15 នាទី | បង់ប្រាក់ជាមុន | ការកុម្ម៉ង់មុនពេលបើកហាង |
| ko-KR | 15분 만에 설정 완료 | 대금은 선결제로 | 오픈 전부터 들어오는 주문 |
| lo-LA | ຕັ້ງຄ່າໃນ 15 ນາທີ | ຈ່າຍລ່ວງໜ້າ | ອໍເດີ້ກ່ອນເປີດຮ້ານ |
| lt-LT | Paruošta per 15 minučių | Apmokėta iš anksto | Užsakymai dar prieš atidarant |
| lv-LV | Gatavs 15 minūtēs | Apmaksāts iepriekš | Pasūtījumi vēl pirms atvēršanas |
| mk-MK | Подготвено за 15 минути | Платено однапред | Нарачки пред да отворите |
| mn-MN | 15 минутад бэлэн | Урьдчилан төлөгдсөн | Нээхээс өмнө захиалга |
| ms-MY | Sedia dalam 15 minit | Dibayar dahulu | Pesanan sebelum anda buka |
| nb-NO | Klar på 15 minutter | Betalt på forhånd | Bestillinger før du åpner |
| ne-NP | 15 मिनेटमा सेटअप | अग्रिम भुक्तानी | खोल्नुअघि नै अर्डर |
| nl-NL | In 15 minuten klaar | Vooraf betaald | Bestellingen al vóór je opent |
| pl-PL | Gotowe w 15 minut | Płatność z góry | Zamówienia jeszcze przed otwarciem |
| pt-BR | Pronto em 15 minutos | Pagamento antecipado | Pedidos antes de abrir |
| pt-PT | Pronto em 15 minutos | Pago antecipadamente | Encomendas antes de abrir |
| ro-RO | Gata în 15 minute | Plătit în avans | Comenzi înainte să deschideți |
| ru-KZ | Запуск за 15 минут | Оплата заранее | Заказы ещё до открытия |
| si-LK | විනාඩි 15කින් සූදානම් | කලින්ම ගෙවීම | විවෘත කිරීමට පෙර ඇණවුම් |
| sk-SK | Nastavenie za 15 minút | Zaplatené vopred | Objednávky ešte pred otvorením |
| sl-SI | Nastavljeno v 15 minutah | Plačano vnaprej | Naročila še pred odprtjem |
| sq-AL | Gati për 15 minuta | Paguar paraprakisht | Porosi para se të hapni |
| sr-RS | Spremno za 15 minuta | Plaćeno unapred | Porudžbine pre otvaranja |
| sv-SE | Klart på 15 minuter | Betalt i förväg | Beställningar innan du öppnar |
| sw-TZ | Tayari kwa dakika 15 | Malipo ya mapema | Oda kabla hujafungua |
| ta-LK | 15 நிமிடங்களில் தயார் | முன்பணம் | திறப்பதற்கு முன்பே ஆர்டர்கள் |
| th-TH | ตั้งค่าเสร็จใน 15 นาที | รับเงินล่วงหน้า | มีออเดอร์ก่อนเปิดร้าน |
| tr-TR | 15 dakikada kurulum | Ödeme peşin | Açılıştan önce siparişler |
| uk-UA | Запуск за 15 хвилин | Оплата наперед | Замовлення ще до відкриття |
| ur-PK | 15 منٹ میں سیٹ اپ | پیشگی ادائیگی | کھولنے سے پہلے ہی آرڈرز |
| uz-UZ | 15 daqiqada sozlanadi | Toʻlov oldindan | Ochilishdan oldin buyurtmalar |
| vi-VN | Thiết lập trong 15 phút | Thanh toán trước | Có đơn trước giờ mở bán |
| zh-HK | 15 分鐘完成設定 | 預先收款 | 未開檔已有訂單 |
| zh-TW | 15 分鐘完成設定 | 預先收款 | 還沒開店就有訂單 |

## 4. The payments rule and which countries get each version

- **The rule:** `offersOnlineCardPayments(settings)` in `lib/country-settings-types.ts`. It is the one function behind "is this a card country?" for the landing's banner, the plan cards' fee line, the plan table's fee row, `/features`' card-fee footnote (`app/(public)/(site)/features/page.tsx`), Manage › Billing, the plans PDF and `/llms.txt`.
  - It is **true** when the country's `country_billing.payment_model` is `fee_from_payment` or `billed_online`.
  - It is **false** for `billed_at_truck`, or when the country has no `country_billing` row.
- **How the strip uses it:** the strip's entry in `landing-sections.ts` calls it with the country's settings (`ctx.s`, the same object pricing receives) and passes the answer to the strip.
- **How the lists below were made:** no database access. I loaded `/dev/landing-preview?country=<segment>` on your dev server for every country the preview offers (the 210 switched on) and read which icon the strip rendered. The page reads the same country rows the live pages do.

**"Paid upfront" (50):** Australia (AU), Austria (AT), Belgium (BE), Brazil (BR), Bulgaria (BG), Canada (CA), Croatia (HR), Cyprus (CY), Czechia (CZ), Denmark (DK), Estonia (EE), Finland (FI), France (FR), French Guiana (GF), Germany (DE), Gibraltar (GI), Greece (GR), Guadeloupe (GP), Hong Kong SAR China (HK), Hungary (HU), Ireland (IE), Italy (IT), Japan (JP), Latvia (LV), Liechtenstein (LI), Lithuania (LT), Luxembourg (LU), Malaysia (MY), Malta (MT), Martinique (MQ), Mayotte (YT), Netherlands (NL), New Zealand (NZ), Norway (NO), Poland (PL), Portugal (PT), Puerto Rico (PR), Réunion (RE), Romania (RO), Singapore (SG), Slovakia (SK), Slovenia (SI), Spain (ES), St Martin (MF), Sweden (SE), Switzerland (CH), Thailand (TH), United Arab Emirates (AE), United Kingdom (GB), United States (US).

**"Orders before you open" (160):** Åland Islands (AX), Albania (AL), Algeria (DZ), American Samoa (AS), Andorra (AD), Angola (AO), Anguilla (AI), Antigua & Barbuda (AG), Argentina (AR), Armenia (AM), Aruba (AW), Azerbaijan (AZ), Bahamas (BS), Bahrain (BH), Bangladesh (BD), Belize (BZ), Benin (BJ), Bermuda (BM), Bhutan (BT), Bolivia (BO), Bosnia & Herzegovina (BA), Botswana (BW), British Virgin Islands (VG), Brunei (BN), Burkina Faso (BF), Burundi (BI), Cambodia (KH), Cape Verde (CV), Caribbean Netherlands (BQ), Cayman Islands (KY), Central African Republic (CF), Chad (TD), Chile (CL), Christmas Island (CX), Cocos (Keeling) Islands (CC), Colombia (CO), Comoros (KM), Cook Islands (CK), Costa Rica (CR), Curaçao (CW), Djibouti (DJ), Dominica (DM), Dominican Republic (DO), Ecuador (EC), Egypt (EG), El Salvador (SV), Equatorial Guinea (GQ), Eritrea (ER), Eswatini (SZ), Ethiopia (ET), Falkland Islands (FK), Faroe Islands (FO), Fiji (FJ), French Polynesia (PF), Gabon (GA), Gambia (GM), Georgia (GE), Greenland (GL), Grenada (GD), Guam (GU), Guatemala (GT), Guernsey (GG), Guinea (GN), Guinea-Bissau (GW), Guyana (GY), Honduras (HN), Iceland (IS), India (IN), Indonesia (ID), Isle of Man (IM), Israel (IL), Jamaica (JM), Jersey (JE), Jordan (JO), Kazakhstan (KZ), Kiribati (KI), Kuwait (KW), Kyrgyzstan (KG), Laos (LA), Lesotho (LS), Liberia (LR), Macao SAR China (MO), Madagascar (MG), Malawi (MW), Maldives (MV), Marshall Islands (MH), Mauritania (MR), Mauritius (MU), Micronesia (FM), Moldova (MD), Monaco (MC), Mongolia (MN), Montenegro (ME), Montserrat (MS), Morocco (MA), Mozambique (MZ), Namibia (NA), Nauru (NR), Nepal (NP), New Caledonia (NC), Nicaragua (NI), Niger (NE), Nigeria (NG), Niue (NU), Norfolk Island (NF), North Macedonia (MK), Northern Mariana Islands (MP), Oman (OM), Pakistan (PK), Palau (PW), Panama (PA), Papua New Guinea (PG), Paraguay (PY), Peru (PE), Pitcairn Islands (PN), Qatar (QA), Samoa (WS), San Marino (SM), São Tomé & Príncipe (ST), Saudi Arabia (SA), Senegal (SN), Serbia (RS), Seychelles (SC), Sierra Leone (SL), Sint Maarten (SX), Solomon Islands (SB), South Africa (ZA), South Korea (KR), Sri Lanka (LK), St Barthélemy (BL), St Helena (SH), St Kitts & Nevis (KN), St Lucia (LC), St Pierre & Miquelon (PM), St Vincent & the Grenadines (VC), Suriname (SR), Svalbard & Jan Mayen (SJ), Taiwan (TW), Tajikistan (TJ), Tanzania (TZ), Timor-Leste (TL), Togo (TG), Tokelau (TK), Tonga (TO), Trinidad & Tobago (TT), Tunisia (TN), Türkiye (TR), Turkmenistan (TM), Turks & Caicos Islands (TC), Tuvalu (TV), Uganda (UG), Ukraine (UA), Uruguay (UY), US Virgin Islands (VI), Uzbekistan (UZ), Vanuatu (VU), Vatican City (VA), Wallis & Futuna (WF), Zambia (ZM), Zimbabwe (ZW).

**Not switched on (7, not in the preview):** Barbados, Côte d'Ivoire, Ghana, Kenya, Mexico, Philippines, Vietnam. Each will follow the same rule from its own row when it is switched on.

**Worth a look** (the rule's answer, not mine): Jersey, Guernsey, the Isle of Man, Monaco, San Marino, Vatican City, the Åland Islands, the Faroe Islands, Greenland, Iceland and Israel get "Orders before you open", so their rows say no online card payments today. If any should take card payments, it's the country's billing row that changes, and the strip, pricing and `/features` all follow.

## 5. Checks: `scripts/landing-page-12-screens.cjs`

The script runs on your running dev server. Evidence (`checks.json` and screenshots) is in `/private/tmp/claude-501/s/461505140592/scratchpad/lp12/run1/`.

**Run 1: 172 of 176 passed, 4 failed, 40 word checks held as "restart".**

| Part | Result |
|---|---|
| 1 static | ✅ 6/6: the six English values; all six keys in 114/114 locales; nothing left in English outside English locales; every "15-minute setup" writes 15 as its Getting going title does; the old strip keys untouched; live keys unchanged in 114 files |
| 2 strip: uk, us, de, fr, ae (payments) and ng, ma, eg (no online card payments) at 1440 / 390 / 320 | 152/156 — see below |
| 3 CLS: uk, de, ae, ng at 1440 / 390 | ✅ 8/8: 0 after the fonts load |
| 4 live landing: /uk, /de, /ae at 1440 / 390 | ✅ 6/6: **0 differing pixels** against the captures made before landing-i18n-1 |

**Part 2 in detail:**
- ✅ **Icons:** the wallet in uk, us, de, fr and ae; the clock in ng, ma and eg; the lightning bolt third everywhere; no camera.
- ✅ **Phones, two equal halves across the content width:** 167 + 16 + 167px at 390, and 132 + 16 + 132px at 320, inside 20px side padding, on every page.
- **Each icon centred in its half:** ✅ in uk, us, de, fr, ng and ma (0–0.5px off). ❌ ×4 in ae and eg at 390 / 320: the check put the first item in the left half, but right-to-left pages correctly put it in the right half (off by exactly 183 / 148px, the distance between the two half-centres). Re-scored with mirrored centres, every icon is 0–0.5px off. The script now mirrors for RTL; the next run counts these as passes.
- ✅ **Headings:** Public Sans 500, 17px, line-height 1.3, no `hyphens: auto`, on every phone page.
- ✅ **"15-minute setup"** on one line at 390 (and at 320).
- ✅ **"Orders before you open"** at 320: 2 lines (at 390 also 2: "Orders before / you open").
- ✅ **Desktop:** 22px / 600 headings with the short line under each, on every page.
- ✅ **The words in English:** uk / us "Paid upfront", ng "Orders before you open", "15-minute setup" and the three lines, everywhere.
- ⏸ **The words in de, fr and ar** (and in the French and Arabic non-payments pages, ma and eg): still the English, because the server caches each language's whole landingNew namespace (as in landing-page-10 and -11). **Restart the dev server and re-run** to see and check them.
- ✅ **No sideways scroll, no word split, no `hyphens: auto`** anywhere on the 24 pages.

**Heading lines on phones** (English): at 390, "Works on any device" 1, "Paid upfront" 1 / "Orders before you open" 2, "15-minute setup" 1, "No signal? Keep serving" 2. At 320, "Works on any device" also takes 2.

By eye: on phones the two columns sit in their halves (icon centres at 104 and 287px at 390), the bolt and clock match the other icons, and Arabic mirrors.

**To re-run:**
```
I18N1_BASELINE=/private/tmp/claude-501/s/461505140592/scratchpad/landing-i18n-1/baseline OUT=<folder> node scripts/landing-page-12-screens.cjs
```
`npx tsc --noEmit` reports 0 errors, and ESLint is clean on the edited files and the script.

## 6. Files (nothing committed)

**Components** (in `components/public/landing/`):
- `feature-strip.module.css` (the phone block)
- `FeatureStrip.tsx` (the lightning bolt and clock icons, the `payments` prop, `data-strip-icon`; the camera removed)
- `feature-strip-copy.ts` (the new keys, the payments switch)
- `landing-sections.ts` (the strip's entry: `offersOnlineCardPayments(ctx.s)`)

**Messages:**
- `messages/en-GB.json`, the 59 language bases, and 7 regional files (es-AR, es-PY, es-UY, es-CL, es-PE, es-MX, pt-AO);
- `messages/ns/*/landingNew.json` and the generated catalogue, regenerated by split-messages.

**Back-translations:** 59 base files and the same 7 regional files in `docs/i18n/back/`.

**Script:** `scripts/landing-page-12-screens.cjs`.

**Not touched:** the FAQ, the live landing, the operator header, git, `.next`, the server, any `.env*` file, the database, deploys.

## 7. Open points

1. **The FAQ's setup answer** (your change): "How long does it take to set up?" should also mention about 15 minutes, to match "15-minute setup" and Getting going.
2. **Full stops on the desktop short lines** (§0): two lines end with one and two don't. Either drop the full stops from the three new lines, or add them to "Phone, tablet, laptop or card machine" and "Ordering pauses automatically". Each is one key per language.
3. **"No signal? Keep serving" is two lines again on phones** (§0). If you want it on one line, the columns would have to follow their words again (landing-page-11's approach), which works against the equal halves.
4. **The countries in §4 "Worth a look"**, if any should offer online card payments.
5. **The four old strip keys** (`paidTitle`, `paidLine`, `setupTitle`, `setupLine`) are unused now; they can go in a later clean-up.
6. **Restart the dev server**, then re-run the script to confirm the de / fr / ar words (40 checks held in run 1) and the four RTL icon checks.
## 8. Follow-ups (your notes after the report)

Phones only (below 760px, or below 940px for the photo section); desktop is unchanged in all three. Checked in screenshots with measurements, outside the script; no sideways scroll at any width checked.

1. **"Choose Photo" now sits under the chalkboard animation on phones.**
   - The button moved in `ChalkboardToMenu.tsx` from the text column to after the animation. It is 28px below the animation, full width up to 480px (`chalkboard-to-menu.module.css`).
   - Checked at 390 and 320 and in Arabic. At 390: animation 5593–5904px, button 5932–5986px.
   - Desktop: still hidden there, with the drop bar beside the text as before; the screenshot at 1440 is unchanged.
2. **"Which plan is cheapest for me?" is tighter on phones** (`landing-pricing.module.css`):
   - padding 24 → 18px at the top, 20px at the sides, 14px at the bottom;
   - the rows start 12px under the subtitle (was 18);
   - each row has 10px above and below (was 14);
   - nothing extra under the last row.
   - Height at 390: **273 → 221px** (de 296 → 244, 320px 317 → 265). Desktop is still 298px with 32px padding. The "Switching from another platform?" card is unchanged.
3. **"Everything else you need" on phones: a white band with cream cards** (`more-built-in.module.css`).
   - Desktop and tablet keep landing-page-11's cream band with white cards; checked at 768 and 1440.
   - The swipe row's edge fade is now white on phones. The Stock control and Certificates & reminders glows stay, mirrored in Arabic.
   - **Its top padding on phones is back to 64px** (landing-page-11 had cut it to 24 while it shared What it does' cream). With a band edge between them now, 24px would put the eyebrow tight against the edge.
   - One side effect: `scripts/landing-page-11-screens.cjs` still expects the cream band and 24px on phones, so its More background and gap checks at 390 will now fail; the change is intended. The orange eyebrow and "Explore all features →" read 3.05:1 on the white (2.91:1 on cream).
4. **"Try it with your own menu" (the closing panel) is white on phones and desktop** (`closing.module.css`, #FFFFFF; landing-page-11 had made it cream).
   - **Spacing:** landing-page-11 had halved the gap with pricing only because both were cream. With a band edge between them again, both sides are back to their 9 Dec values (`closing.module.css`, `landing-pricing.module.css`):
     - pricing's bottom padding 56 → **104px** (phones 32 → **64**);
     - the panel's top padding 56 → **120px** (phones 32 → **64**).
   - Checked at 1440 and 390 and in Arabic: pricing cream, panel white, no sideways scroll.
   - **Contrast improves:** the orange "own menu" and "Send us a message" go from 2.91:1 on cream back to 3.05:1 on white. The 46 / 32px heading passes the large-text 3:1 again; the 15px link still needs the darker orange (open item 78).
   - `scripts/landing-page-11-screens.cjs` also expects the cream closing panel and the halved pricing gap, so those checks will fail there too (intended).
