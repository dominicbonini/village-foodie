# landing-i18n-1 report — the new landing in every language

9 December 2026 · branch batch-2 · **uncommitted, not deployed** · background work only

## 1. What was done

**A. The testimonial on the new landing in every country.**
- The new landing (`/dev/landing-preview` and the `hg-look=new` preview) now shows the Pizzeria Gusto testimonial in every country.
- The live landing still shows it only in GB. Its gate in the live code is untouched.
- No new translation was needed. The quote, the award line and "owners" already had live keys in every language, and the new landing reads those same keys. "Pizzeria Gusto" and the names stay as they are.
- Pricing's cream/white alternation is still correct. The pricing band now always sits after the testimonial, so it is fixed as `cream: true`. This was checked in uk, us and a euro country (de); see §4.

**B. Every word of the new landing, header, footer and upload pop-up translated.**
- All hard-coded English moved into one new namespace, `landingNew` (102 keys). Each copy file now builds its words with `xxxCopyFor(locale)`. The old English constants still exist and equal `xxxCopyFor('en-GB')`, so English output is unchanged.
- Translated into every locale through the existing route:
  - English base, then the 59 full language bases, then sparse regional overrides;
  - back-translations in `docs/i18n/back/<locale>.json`;
  - `scripts/translation-check.cjs` per locale;
  - `scripts/split-messages.cjs` to regenerate the namespace files.
- **Your extra request:** the ordering photo's alt is now "Customers queuing at a food truck’s serving window" in every language. `landingNew.ordering.photoAlt` is not used by the live site, so I changed the value in place rather than adding a key. US-style English (en-US, en-JM, en-BS, en-TT) says "lining up". es-MX says "haciendo fila". es-CL, es-PE and pt-AO no longer need their own version and take it from their base.

## 2. Counts

| | |
|---|---|
| Keys added (namespace `landingNew`) | **102** |
| Locales that resolve all 102 keys | **114 of 114** |
| Message files carrying `landingNew` | 98 (en-GB + 59 bases full; 38 sparse overrides) |
| Live keys whose value changed | **0** (all 114 files fingerprint-identical to the baseline) |
| New keys created instead of changing a live one | **12 groups** (list below) |
| Live keys reused as-is | listed below (read only) |

**Sparse overrides (keys per file):**
- English:
  - en-US 8, en-AU 7, en-KE 7, en-NG 7;
  - en-BS 6, en-JM 6, en-TT 6;
  - en-BB 5, en-GH 5, en-NZ 4;
  - en-CA 2, en-ZA 2.
- Spanish:
  - es-MX 35;
  - es-AR, es-UY and es-PY 29 each (voseo);
  - es-CL 24, es-PE 22;
  - es-CO 9, es-EC 9, es-PA 8, es-BO 7;
  - es-CR, es-GT, es-HN, es-NI and es-SV 2 each.
- Portuguese: pt-AO 19.
- Arabic: ar-KW 6, ar-SA 6, ar-BH 4.
- French: fr-CI 3, fr-SN 3, fr-MA 1, fr-MC 1, fr-TN 1.
- Others: nl-BE 2, de-CH 1 (Bahnhofstrasse).

**What the English overrides cover:** "Pickup" or "Pick-up" for "Collection"; "card reader", "terminal", "EFTPOS", "PDQ" or "POS terminal"; "your spot" or "the site"; the US photo alt.

### New keys created instead of changing a live key (rule 4)

Each of these sits next to a live key that is close but not word-for-word. The live key is untouched.

| New key (`landingNew.…`) | Live key it sits beside | Why separate |
|---|---|---|
| `ordering.heading` | `landing.does.title` | "Built for food trucks, not restaurants." with an orange accent |
| `closing.line` | `landing.hero.ctaNote` | Different closing line |
| `upload.pastePlaceholder` | `demoUpload.fields.pastePlaceholder` | "— dishes and prices" wording |
| `upload.emailNote` | `demoUpload.emailNote` | Shorter pop-up wording |
| `upload.dragHere` | `demoUpload.fields.dragOrTap` | Desktop-only wording |
| `upload.privacy` | `contactPage.form.privacyLink` | Same words today, but a different place; kept apart so the two can't drift into each other |
| `more.*Title` (5) | `planFeatures.row.*` | Card titles are shorter than the plan-table rows |
| `does.whatsappText` | `landing.does.whatsappBody` | Shorter card text |
| `chalkboard.cardTitle` | `setup.steps.menu` | Same words, different place |
| `features.perMonth` | `planTable.perMonth` | Compact table wording |
| `features.soon` | `planTable.cell.comingSoon` | "Soon" instead of "Coming soon" |
| `header.menu` | none | The phone menu button had no key |

### Live keys reused (read only, never edited)

- `landing.does.eyebrow`.
- Slots, capacity, devices, posts and offline: each card's title and body.
- `landing.does.whatsappTitle`.
- `landing.does.lede`, the ordering paragraph.
- `order.orderingPaused`, `order.placeOrder`, `order.add`.
- `demoUpload.steps.reading`.
- `comparison.features.staff.label`.
- The feature-strip headings.
- The testimonial keys, the footer, the trial line and the pricing band.

## 3. Uncertain locales and translator notes

- **Dish names:**
  - es "Margarita" (the usual Spanish spelling for the pizza);
  - it "Diavola" for Pepperoni, because Italian "peperoni" means peppers;
  - de "Pepperoni-Salami".
- **Ham:**
  - ar uses turkey;
  - the South Asian languages use chicken;
  - ms uses chicken ham.
  - These are sample data. Tell me if you'd rather keep ham everywhere.
- **French:**
  - the chalkboard says "LA CARTE";
  - fr-MA, fr-TN, fr-MC, fr-SN and fr-CI say "food truckers", the common local word.
- **cs and sk:** the chalkboard title is "NABÍDKA" / "PONUKA" (offer or menu). "MENU" would also read fine.
- **pt-PT:** "A HatchGrab" (feminine) follows the existing pt-PT files.
- **he:** the orange words in "More than…" are "הרבה יותר". Hebrew word order moves the accent a little.
- **ru and uk:** the trial note uses "(# мес.)" to sidestep three plural forms inside a long sentence.
- **am:** `header.menu` is "ማውጫ" (index or menu). A native check would help.
- **Slightly long:**
  - the French slots pill;
  - devicesLine in nb, mn, el, et and lv;
  - choosePhoto in ta.
  - All of them render without overflow at 390; see §4.
- **Already inconsistent in the live files (not changed):** the bn, he and hr files use more than one word for "privacy". The new `upload.privacy` follows the contact form's word.
- **es and ca place names** in the sample post rows are invented local names, like the English "Market Square".

## 4. Checks — `scripts/landing-i18n-1-check.cjs`

Static checks ran with `node scripts/landing-i18n-1-check.cjs --static`. The full run adds the browser checks.

**Final full run: 216 of 228 checks pass.** The 12 that fail are 1 hard-coded string added by a parallel session and 11 small CLS readings. Both are explained below.

| # | Check | Result |
|---|---|---|
| 1 | Every key non-empty in every locale | ✅ 114/114 locales resolve all 102 keys; all 59 bases carry every key in their own file |
| 2 | No value equals the English unless it is a listed same-word | ✅ (list below) |
| 3 | Placeholders, plurals and `<o>` markup match | ✅ 6,443 values |
| 4 | No hard-coded English in the components | ❌ **1 new string, not mine:** `features-table-copy.ts:36` "Messenger & Instagram replies". It was added at 22:51 tonight by the parallel **site-look-2** session (its decision 1B, a shorter phone-row name), and its own comment defers translation to "the next translation round". I left the file alone because another session owns it. Translating it means one more `landingNew` key in every language. Everything else: 9 found, 9 excused (list below). |
| 5 | Live keys unchanged | ✅ All 114 message files fingerprint-identical to the baseline, outside `landingNew` |
| 6 | English copy unchanged | ✅ All 10 English copy objects read exactly as before. The one exception is the photo alt, changed at your request. |
| 7 | /dev/landing-preview at 1440 and 390 in 16 languages (32 renders) | ✅ **English words: 32/32.** ✅ **Sideways scroll / text off screen: 32/32.** ✅ **Upload pop-up opens and fits: 32/32.** ✅ **No word split across lines, no `hyphens:auto`: 32/32.** ❌ **CLS 0: 21/32** (see §5.5) |
| 8 | Live pages pixel-identical | ✅ **16/16 at 0 differing pixels:** /uk, /uk/features, /uk/faq, /contact, /de, /de/features, /ae and /ae/features, each at 1440 and 390 |
| 9 | Testimonial | ✅ New landing shows it in uk, us, de, fr and ar. The live landing shows it on /uk only, not on /us, /de, /fr or /ae. |
| 10 | Pricing band alternation | ✅ uk, us and de: hero white → strip cream → ordering white → cards cream → more white → getting going navy → chalkboard cream → testimonial white → pricing cream → closing white |

The 16 languages rendered:
- de, fr, es, it, pt-BR, pl, nl, ja;
- zh-HK and zh-TW, standing in for zh-Hans;
- ar, he;
- **ne-NP, standing in for hi**;
- th;
- **ru-KZ, standing in for ru**;
- tr.

**CLS readings that are not 0:**
- ar: 0.080 (1440), 0.123 (390);
- he: 0.0025 (1440), 0.0080 (390);
- pl: 0.0010 (1440);
- th: 0.0003 (1440), 0.0002 (390);
- tr: 0.0003 (390);
- zh-HK: 0.0002 (1440), 0.0002 (390);
- zh-TW: 0.0001 (1440).

All the others read 0.0000.

**Line breaks at a real hyphen** (allowed, recorded so you can see them):
- de: "Online-|Bestellung", "Foodtruck-|Betreibern", "Instagram-|Beiträge", "Speisekarten-|Foto";
- fr: "collez-|la", "voyez-|la";
- nl: "privé-|bestellink";
- zh: "Wi-|Fi";
- he: "ב-|Facebook", "ל-|iPad", "ה-|QR", "ב-|Bluetooth".
- The Hebrew ones leave the one-letter prefix and its hyphen at the end of a line. That is legal, but a native reader may find it slightly awkward. It could be fixed with a non-breaking hyphen in those values if you want.

**Two bugs fixed in the check script itself during the final runs:**
- The pop-up word collector also read the footer's closed country picker, which lists every country in its own name. It now skips the picker, as the page collector already did.
- The word-split detector treated a whole Chinese, Japanese or Thai phrase as one "word". It now finds words with `Intl.Segmenter` in the page's language: Thai is split into its dictionary words, the same ones Chrome breaks lines at. Chinese and Japanese may break between any two characters by design, with no hyphen drawn.

**Not re-run:** `scripts/site-look-1-screens.cjs`. It writes into `docs/site-look-1/`, which is outside this brief's file list. Check 8 compares /uk/features against site-look-1's own baseline image and finds 0 differing pixels.

**Same-words allowed** (exact key → locale map in the script; each one is the real word in that language):

| Key | Locales | Why |
|---|---|---|
| `hero.dish.pepperoni` | 53 | Same word |
| `does.tablet` | 44 | Same word |
| `hero.dish.margherita` | 37 | Same word |
| `hero.pizzas` | 29 | Same word |
| `chalkboard.dish.milkshake` | 27 | Same word |
| `does.laptop` | 27 | Same word |
| `header.menu` | 24 | Same word |
| `chalkboard.boardTitle` ("MENU") | 10 | Same word |
| `chalkboard.photoLabel` | fr family, 7 | Same word |
| `chalkboard.dish.cornDog` | 7 | Same word |
| hero sides, garlic bread, phone, onion rings | fil-PH | Filipino uses the English words |

**Hard-coded exceptions** (text that must stay in English, or never reaches a visitor):
- Whole files:
  - `landing-sections.ts` (section labels for the dev preview only);
  - `SiteLookToggle.tsx` (dev toggle);
  - `dev-glyph-samples.ts`, `dev-pseudo.ts`, `pseudo-locale.ts` (dev tools);
  - `hero-photo-credits.ts` and `ordering-photo.ts` (photo credits and URLs).
- Single strings:
  - `TestimonialNew.tsx` 'Pizzeria Gusto' (a name);
  - `what-it-does-copy.ts` 'Facebook' and 'Instagram' (brands).

## 5. Things to know

1. **Locale substitutions in the render check.**
   - The project has no zh-Hans and no plain ru, so I rendered zh-HK (/hk) and zh-TW (/tw) for Chinese, and ru-KZ (/kg) for Russian.
   - No country renders hi-IN (India's page is en-GB), so I rendered **ne-NP (/np, Devanagari)** in its place.
   - hi-IN itself is fully translated and passes the static checks.
2. **Files touched beyond the brief's literal list** (all generated or part of the translation route):
   - `lib/i18n/catalog/landingNew.ts` (new) and 98 `messages/ns/<locale>/landingNew.json` files, written by `split-messages.cjs`;
   - 85 `docs/i18n/back/<locale>.json` back-translation files.
3. **Two small CSS fixes for Russian at 390 px.** Without them the new header and footer scrolled sideways by 27 px. English renders exactly as before.
   - `footer.module.css`: the phone grid columns are now `minmax(min-content, 1fr)`, so "Конфиденциальность" fits.
   - `landing-header.module.css`: below the phone breakpoint, the "Try free" button can wrap onto two balanced lines, so the menu button stays on screen.
4. **Russian at 320 px still scrolls sideways.** The live pricing band's "→ Без абонентской платы" and the footer are too wide. 320 was not in the brief; noting it for later.
5. **CLS is not 0 in a few languages.** It comes from the web font swapping in. Diagnosis:
   - ar: 0.08 at 1440, 0.12 at 390. The hero H1, a live key, grows from 84 to 126 px when Noto Sans Arabic arrives. The **live /ae landing already has CLS 0.205** at 390 for the same reason, so this predates this round.
   - pl, tr, th, zh: 0.001 or less. Small sideways shifts of the hero H1 or subtitle and the live trust line when the font swaps in.
   - he: 0.0025 to 0.008, in the hero drawing's menu list. I could not pin down the cause (its size stays the same).
   - The fix would be font-metric overrides (`size-adjust` / `ascent-override`) or preloading the script font. That touches font loading for the live site too, so I left it for your decision.
6. **Things kept as sample data:**
   - English post rows keep "Tue 8 Dec" / "5–9pm" exactly, including en-US. Other languages get the date and hours from Intl in their own format.
   - The hero and card times keep 17:15.
   - Hero prices stay in £.
7. **One rendering change in English:** the "customers." heading accent is now one orange span instead of two. It looks the same.
8. **Another session (landing-page-9) edited the same area** while this ran: `ordering-copy.ts` and `ordering-photo.ts`, the new "Sammich" queue photo. I kept its work and replaced its "alt waits for the next translation round" comment, since the alt is now translated.
9. **site-look-1 decision 2A is superseded.** The features-table trial note and hint were going to stay English until translated. They are now translated (`features.trialNote`, `features.hint`). I didn't update the site-look-1 report: it is outside this brief's file list.
10. **Pre-existing, not from this round:** hi-IN, ur-PK, fil-PH, ta-LK and vi-VN are missing the `charges.receipt.*` keys from an earlier round. That is 88 structural problems in translation-check, and HEAD has the same gap. `landingNew` adds no structural problems in any locale.
11. **Evidence** (screenshots, JSON results, the baseline) is in the session scratchpad at /private/tmp/claude-501/s/461505140592/scratchpad/landing-i18n-1. It is outside the repo because of the brief's file list, and it is temporary.
12. Nothing was committed, pushed or deployed. The dev server was not restarted, and it picked up the new namespace by itself.
13. **A string from the parallel site-look-2 session is still English.** "Messenger & Instagram replies" (`features-table-copy.ts:36`) is the shorter phone-row name from its decision 1B, and it shows on English pages only; other languages keep the live name. Translating it is one more `landingNew` key. Tell me if you want that done now, or left for the next round as that session planned.

## 6. Samples

### de-DE
- Hero pill: Abholzeiten
- Subtitle: Lassen Sie Kunden vorbestellen und ihre Abholzeit wählen – und behalten Sie die Kontrolle, wo auch immer Sie stehen.
- Ordering heading: Für **Foodtrucks** gemacht, nicht für Restaurants.
- Photo alt: Kunden stehen am Ausgabefenster eines Foodtrucks Schlange
- Capacity: [4] Pizzen alle [10] Minuten
- WhatsApp reply: {place}, {from} bis {to} Uhr. Bis später!
- Closing: Testen Sie es mit Ihrer **eigenen Speisekarte**
- Paste box: Fügen Sie Ihre Speisekarte hier ein – Gerichte und Preise
- More: **Mehr als** nur Online-Bestellungen. · Automatischer Terminimport
- Table: Demnächst · Tippen Sie auf eine Funktion, um zu sehen, was sie kann.

### fr-FR
- Hero pill: Créneaux de retrait
- Subtitle: Vos clients commandent à l’avance et choisissent leur heure de retrait, et vous gardez le contrôle, où que vous soyez.
- Ordering heading: Conçu pour les **food trucks,** pas pour les restaurants.
- Photo alt: Des clients font la queue au guichet d’un food truck
- Capacity: [4] pizzas toutes les [10] minutes
- WhatsApp reply: {place}, de {from} à {to}. À tout à l’heure !
- Closing: Essayez avec votre **propre carte**
- Paste box: Collez votre carte ici — plats et prix
- More: **Bien plus** que la commande en ligne. · Import automatique du planning
- Table: Bientôt · Touchez une fonctionnalité pour voir ce qu’elle fait.

### es-ES
- Hero pill: Horas de recogida
- Subtitle: Tus clientes piden por adelantado y eligen la hora de recogida, y tú lo tienes todo bajo control, estés donde estés.
- Ordering heading: Pensado para **food trucks,** no para restaurantes.
- Photo alt: Clientes haciendo cola en la ventanilla de un food truck
- Capacity: [4] pizzas cada [10] minutos
- WhatsApp reply: {place}, de {from} a {to}. ¡Nos vemos allí!
- Closing: Pruébalo con tu **propia carta**
- Paste box: Pega aquí tu carta: platos y precios
- More: **Mucho más que** pedidos online. · Importación automática de la agenda
- Table: Pronto · Toca una función para ver qué hace. · 🎁 Tu prueba gratis de 9 meses lo incluye todo.

### ar-AE (right to left; back-translation in brackets)
- Hero pill: أوقات الاستلام [collection times]
- Subtitle: دع العملاء يطلبون مسبقًا ويختارون أوقات الاستلام، وابقَ متحكمًا في كل شيء — أينما كنت. [Let customers order ahead and choose collection times, and stay in control of everything — wherever you are.]
- Ordering heading: مصمَّم **لعربات الطعام،** لا للمطاعم. [Designed for food trucks, not for restaurants.]
- Photo alt: زبائن يصطفون أمام نافذة الخدمة في عربة طعام [Customers lining up at the serving window of a food truck]
- WhatsApp reply: {place}، من {from} إلى {to}. نراكم هناك! [{place}, from {from} to {to}. See you there!]
- Closing: جرّبه مع **قائمة طعامك الخاصة** [Try it with your own menu]
- More: **أكثر من** مجرد طلبات عبر الإنترنت. [More than just online orders.]
- Table: قريبًا [soon] · انقر على أي ميزة لترى ما تفعله. [Tap any feature to see what it does.]
- Trial note: all six Arabic plural forms (شهر واحد / شهرين / # أشهر / # شهرًا …).
