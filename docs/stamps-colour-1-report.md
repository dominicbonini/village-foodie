# stamps-colour-1 — colour stamps, the accounting preview's default, "{tax} rates"

29 December 2026 · branch batch-2 · commits 2e619f68 (migration 20261197), d4930447 (the work), 047c1355 (migration 20261198, **not run**) · local main fast-forwarded to batch-2 · **not pushed, not deployed**

## 1. Summary

- **Stamps** now come in five choices: Your logo · Your emoji · Star · Heart · Flame. They are all in colour and all drawn from one open-licence emoji set (Noto Color Emoji). "Your logo" shows the real logo in colour, cropped to a circle.
- **Accounting preview:** with no cookie, localhost now shows the real **not connected** state. A new Dev preview switch in the ? menu, "Pretend Xero is connected", brings the connection back. Production is unchanged.
- **Settings › Accounting:** "Registered for VAT?" became "**{tax} rates**", with the help line "Match each rate you charge to the same rate in {program}." It is translated into the 54 bases and the regional overrides.
- **Database:** one migration was run (20261197, so `stamp_style` accepts `'emoji'`). One more migration is committed but **not run** (20261198, local tax words for 68 countries). It needs your answer (§6).

## 2. Part 1 — the stamps

### 2.1 The five choices

The choices under "Stamps show" are now Your logo · Your emoji · Star · Heart · Flame (`components/manage/LoyaltySettings.tsx`). Each choice has a 20 px picture.

- "Your logo" only shows when the truck has a logo that can be used.
- The old seven food icons, the "More ▾" menu and the line "Your logo doesn't work well this small…" are gone.

### 2.2 "Your emoji"

"Your emoji" follows the menu's own rule (`truckEmojiOf` in `lib/loyalty/stamp-emoji.ts`):

1. `trucks.truck_emoji`;
2. otherwise the first known cuisine in `cuisine_type` (`lib/cuisines.ts`);
3. otherwise 🍕, the menu's default.

The menu's emoji picker list moved to `lib/food-emoji.ts`, so the page and the stamps share one list.

### 2.3 One colour emoji set

Every picture comes from **Noto Color Emoji** (googlefonts/noto-emoji).

- **What's bundled:** the 109 SVGs that can be picked are in `public/loyalty-emoji/` (1.2 MB). They cover every emoji in the menu picker, every cuisine emoji, ⭐ ❤️ 🔥 and 🍕.
- **Licence:** the font is under the SIL Open Font License 1.1, and the image files under Apache 2.0. The notice is in `THIRD_PARTY_NOTICES.md` and `public/loyalty-emoji/LICENSE.txt`.
- **How to update them:** `scripts/fetch-stamp-emoji.cjs` downloads them and regenerates `lib/loyalty/stamp-emoji-set.ts`. It is a one-off tool, run by hand and excluded from sweeps.

**How often an emoji is missing (and the star is used instead):**
- 0 of the 109 that can be picked.
- 0 of the 15 live trucks. Their emoji are 🍕×9, 🥡, 🍲, 🍽️, 🍛, 🍟 and ☕, all in the set (checked read-only in the database).
- Only an emoji set some other way (through the API rather than the picker) could fall back to the star.

### 2.4 "Your logo"

The logo stamp is the real logo, in full colour, inside a circle (`logoToStamp` in `lib/loyalty/mark.ts`, using sharp):

1. The logo is laid on white and its blank edges are trimmed.
2. **Square-ish logos (up to 1.2 : 1)** are cropped to fill the circle. **Wider logos** are fitted inside it whole, so wordmarks aren't cut off.
3. The result is a 256 px circle, served at `/api/loyalty/stamp/<truckId>?v=<hash>` and cached for good once versioned.

The thin white ring is drawn around it on screen. Examples: `logo-stamp.png` and `logo-stamp-wide.png` in the screenshots folder.

The card colour still comes from the logo's main colour, as before.

**Mask route removed:** `app/api/loyalty/mark/` and `lib/loyalty/icons.ts` are deleted; nothing else used them.

### 2.5 The look (`components/loyalty/StampCard.tsx`)

- **Earned stamp:** a white circle with a 2 px ring. The logo fills it at 100% (40 px). An emoji, star, heart or flame sits at 70% (31 px).
- **Stamp to go:** a dashed circle with the same picture in greyscale at 28%.
- **Size:** 44 px. The rows rule is unchanged.
- **A 20-stamp card** fits a 375 px phone: two rows of 10 (screenshot `6-settings-twenty-375`).

### 2.6 The same look everywhere

The new look is used in:
- the Settings preview;
- the order confirmation;
- the Loyalty panel;
- the Wallet strip, drawn on the server (`stampPicture` in `lib/loyalty/wallet/strip.ts`: the faded stamps are made greyscale at 28%). The Apple Wallet icon uses the same picture. Wallet still stays behind its env vars, and `next.config.ts` includes the emoji files in the two Apple Wallet routes.

**Note on + Add order:** the loyalty line there is text only ("✓ Loyalty card found · 5 of 8 · stamp added when collected"). Tapping it opens the Loyalty panel, which shows the colour stamps. I did not add circles to the line itself.

### 2.7 Old values and the default

- The old food values (pizza, burger, coffee, taco, icecream, noodles, cake) are read as "Your emoji" (`stampStyleOf`). Only the new values are saved. A test saves "coffee" and checks that `'emoji'` is what gets stored.
- **With nothing chosen:** the logo if the truck has one, otherwise the emoji.
- **Migration 20261197:** the database check on `stamp_style` refused `'emoji'`, so this migration widens it. The old values stay allowed. `truck_loyalty_settings` had 0 rows, so nothing needed changing.

### 2.8 Strings

- **Added:** `manageSettings.loyalty.yourEmoji`, in en-GB and the 54 bases.
- **Removed everywhere** (60 files): `loyalty.moreIcons`, `loyalty.logoFallback` and the seven `loyalty.icon.<food>` keys.
- fil-PH, hi-IN, ta-LK, ur-PK and vi-VN were skipped, as briefed.
- `split-messages --check` passes.

## 3. Part 2 — the accounting preview on localhost

All of this is in `lib/accounting/preview.ts` and `components/dashboard/UserMenu.tsx`. Production still returns no preview at all, so nothing changes there.

| Cookie `hg-accounting-preview` | localhost shows |
|---|---|
| none (the default), `on`, or the old `disconnected` | the real **not connected** state: Connect buttons greyed out, "Needs the Xero app keys" / "Needs the Intuit app keys" |
| `connected` | the pretend connection ("✓ Connected to Xero · Pizza Kitchen Ltd") |
| `off` | the real behaviour, unchanged |

- The ? menu › Dev preview has a new third switch, "**Pretend Xero is connected**". It is off by default and greyed out while "Accounting connection" is off.
- Reports › Sales "Sent to …" follows the same state.
- `scripts/reports-sales-1.cjs` was re-run and updated: 70/0.

## 4. Part 3 — "Registered for VAT?" → "{tax} rates"

- The row is now `accounting.row.tax` = "**{tax} rates**", with a new help line `accounting.taxRatesHelp` = "**Match each rate you charge to the same rate in {program}.**"
- `{tax}` is the country's own tax word (`country_settings.tax_label`); `{program}` is Xero or QuickBooks.
- Where a language starts the row with the tax word in lower case, CSS capitalises the first letter.

### 4.1 Heading and help line in every base and override, and why

**Why the wording changed:** the old heading was a yes/no question, but the row is really a list of rates to match. So every language now uses its everyday word for a tax *rate*, the one used on its own tax forms, plus a short imperative help line ("match / link / assign each rate…"). Formal or informal address follows each base's existing Manage tone: formal in de, fr, hu, cs, pl, ru, uk, el and others; informal in nl, sv, da, nb, es-ES, ca and others.

| Base | Heading | Help line | Why this word |
|---|---|---|---|
| en-GB | {tax} rates | Match each rate you charge to the same rate in {program}. | the brief's English |
| de-DE / de-CH | {tax}-Sätze | Ordnen Sie jedem Satz, den Sie berechnen, den gleichen Satz in {program} zu. | "Steuersatz", so MwSt.-Sätze or USt.-Sätze |
| fr-FR | Taux de {tax} | Associez chaque taux que vous appliquez au même taux dans {program}. | "taux de TVA" |
| es-ES | Tipos de {tax} | Asigna a cada tipo que cobras el mismo tipo en {program}. | Spain says "tipo de IVA" |
| es-AR (override) | Alícuotas de {tax} | Asociá cada alícuota que cobrás con la misma alícuota en {program}. | Argentina says "alícuota de IVA"; voseo |
| es-UY / es-PY (overrides) | Tasas de {tax} | Asociá cada tasa que cobrás con la misma tasa en {program}. | "tasa de IVA"; voseo |
| es-MX (new override) | Tasas de {tax} | Asocia cada tasa que cobras con la misma tasa en {program}. | Mexico says "tasa de IVA", not "tipo" |
| it-IT | Aliquote {tax} | Abbina ogni aliquota che applichi alla stessa aliquota in {program}. | "aliquota IVA" |
| pt-BR | Alíquotas de {tax} | Associe cada alíquota que você cobra à mesma alíquota no {program}. | Brazil says "alíquota" |
| pt-PT | Taxas de {tax} | Associe cada taxa que cobra à mesma taxa no {program}. | Portugal says "taxa de IVA" |
| ca-AD | Tipus de {tax} | Fes coincidir cada tipus que cobres amb el mateix tipus a {program}. | "tipus d'IVA/IGI" |
| nl-NL | {tax}-tarieven | Koppel elk tarief dat je rekent aan hetzelfde tarief in {program}. | "btw-tarief" |
| sv-SE | {tax}satser | Koppla varje sats du tar ut till samma sats i {program}. | "momssats" (written as one word) |
| da-DK | {tax}satser | Knyt hver sats, du opkræver, til den samme sats i {program}. | "momssats" |
| nb-NO | {tax}-satser | Koble hver sats du tar, til samme sats i {program}. | "MVA-sats" (hyphenated because MVA is an abbreviation) |
| fi-FI | {tax}-kannat | Yhdistä jokainen perimäsi verokanta samaan verokantaan ohjelmassa {program}. | "ALV-kanta" |
| is-IS | {tax}-þrep | Paraðu hvert þrep sem þú innheimtir við sama þrep í {program}. | Iceland says "VSK-þrep" |
| et-EE | {tax}-määrad | Seo iga sinu kasutatav määr sama määraga programmis {program}. | "km-määr" |
| lv-LV | {tax} likmes | Piesaistiet katru piemēroto likmi tādai pašai likmei programmā {program}. | "PVN likme" |
| lt-LT | {tax} tarifai | Susiekite kiekvieną taikomą tarifą su tokiu pačiu tarifu programoje {program}. | "PVM tarifas" |
| pl-PL | Stawki {tax} | Dopasuj każdą stawkę, którą naliczasz, do tej samej stawki w {program}. | "stawka VAT" |
| cs-CZ | Sazby {tax} | Přiřaďte každou sazbu, kterou účtujete, ke stejné sazbě v {program}. | "sazba DPH" |
| sk-SK | Sadzby {tax} | Priraďte každú sadzbu, ktorú účtujete, k rovnakej sadzbe v {program}. | "sadzba DPH" |
| hu-HU | {tax}-kulcsok | Rendelje hozzá minden felszámított kulcsát a {program} azonos kulcsához. | "ÁFA-kulcs" |
| ro-RO | Cote de {tax} | Asociați fiecare cotă pe care o aplicați cu aceeași cotă din {program}. | "cota de TVA" |
| bg-BG | Ставки на {tax} | Свържете всяка ставка, която начислявате, със същата ставка в {program}. | "ставка на ДДС" |
| hr-HR / bs-BA / sr-RS | {tax} stope | Povežite svaku stopu koju naplaćujete s (sr: sa) istom stopom u programu {program}. | "stopa PDV-a" |
| sl-SI | Stopnje {tax} | Povežite vsako stopnjo, ki jo zaračunavate, z isto stopnjo v programu {program}. | "stopnja DDV" |
| mk-MK | Стапки на {tax} | Поврзете ја секоја стапка што ја наплаќате со истата стапка во {program}. | "стапка на ДДВ" |
| sq-AL | Normat e {tax} | Përputhni çdo normë që aplikoni me të njëjtën normë në {program}. | "norma e TVSH-së" |
| el-GR | Συντελεστές {tax} | Αντιστοιχίστε κάθε συντελεστή που χρεώνετε με τον ίδιο συντελεστή στο {program}. | "συντελεστής ΦΠΑ" |
| tr-TR | {tax} oranları | Uyguladığınız her oranı {program} içindeki aynı oranla eşleştirin. | "KDV oranı" |
| uk-UA | Ставки {tax} | Зіставте кожну ставку, яку ви застосовуєте, з такою самою ставкою в {program}. | "ставка ПДВ" |
| ru-KZ | Ставки {tax} | Сопоставьте каждую ставку, которую вы применяете, с такой же ставкой в {program}. | "ставка НДС" |
| kk-KZ | {tax} мөлшерлемелері | Өзіңіз алатын әр мөлшерлемені {program} ішіндегі сол мөлшерлемемен сәйкестендіріңіз. | "ҚҚС мөлшерлемесі" (the official term) |
| uz-UZ | {tax} stavkalari | Siz qoʻllaydigan har bir stavkani {program}dagi xuddi shu stavka bilan moslang. | "QQS stavkasi" |
| az-AZ | {tax} dərəcələri | Tətbiq etdiyiniz hər dərəcəni {program} sistemindəki eyni dərəcə ilə uyğunlaşdırın. | "ƏDV dərəcəsi" |
| ka-GE | {tax}-ის განაკვეთები | თითოეული განაკვეთი, რომელსაც იყენებთ, დაუკავშირეთ იმავე განაკვეთს {program}-ში. | "დღგ-ის განაკვეთი" |
| hy-AM | {tax} դրույքաչափեր | Ձեր կիրառած յուրաքանչյուր դրույքաչափ համապատասխանեցրեք {program}-ի նույն դրույքաչափին։ | "ԱԱՀ դրույքաչափ" |
| mn-MN | {tax}-ын хувь хэмжээ | Таны авдаг хувь бүрийг {program} доторх ижил хувьтай тааруулна уу. | "НӨАТ-ын хувь хэмжээ" |
| he-IL | שיעורי {tax} | התאימו כל שיעור שאתם גובים לאותו שיעור ב־{program}. | "שיעור מע״מ"; plural imperative |
| ar-AE | نسب {tax} | طابِق كل نسبة تفرضها مع النسبة نفسها في {program}. | "نسبة ضريبة القيمة المضافة" |
| am-ET | {tax} ተመኖች | የሚያስከፍሉትን እያንዳንዱን ተመን በ{program} ካለው ተመሳሳይ ተመን ጋር ያዛምዱ። | "ተመን" (rate) |
| sw-TZ | Viwango vya {tax} | Linganisha kila kiwango unachotoza na kiwango kilekile kwenye {program}. | "kiwango cha VAT" |
| ja-JP | {tax}の税率 | 適用している各税率を、{program}の同じ税率に合わせてください。 | "消費税の税率" |
| ko-KR | {tax} 세율 | 적용하는 각 세율을 {program}의 같은 세율과 연결하세요. | "부가세 세율" |
| zh-TW | {tax}稅率 | 將你收取的每個稅率，對應到 {program} 中相同的稅率。 | "營業稅稅率" |
| zh-HK | {tax} 稅率 | 將你收取的每個稅率，配對到 {program} 中相同的稅率。 | a space after a Latin-script tax word (HK's word is "Tax") |
| th-TH | อัตรา {tax} | จับคู่แต่ละอัตราที่คุณเรียกเก็บกับอัตราเดียวกันใน {program} | "อัตรา VAT" |
| id-ID | Tarif {tax} | Cocokkan setiap tarif yang Anda kenakan dengan tarif yang sama di {program}. | "tarif PPN" |
| ms-MY | Kadar {tax} | Padankan setiap kadar yang anda kenakan dengan kadar yang sama dalam {program}. | "kadar SST" |
| km-KH | អត្រា {tax} | ផ្គូផ្គងអត្រានីមួយៗដែលអ្នកគិត ជាមួយអត្រាដូចគ្នានៅក្នុង {program}។ | "អត្រា" (rate) |
| lo-LA | ອັດຕາ {tax} | ຈັບຄູ່ແຕ່ລະອັດຕາທີ່ທ່ານເກັບ ກັບອັດຕາດຽວກັນໃນ {program}. | "ອັດຕາ" (rate) |
| bn-BD | {tax} হার | আপনি যে প্রতিটি হার নেন, সেটিকে {program}-এর একই হারের সঙ্গে মিলিয়ে দিন। | "ভ্যাট হার" |
| ne-NP | {tax} दरहरू | तपाईंले लगाउने हरेक दरलाई {program} मा उही दरसँग मिलाउनुहोस्। | "भ्याट दर" |
| si-LK | {tax} අනුපාත | ඔබ අය කරන සෑම අනුපාතයක්ම {program} හි එම අනුපාතයටම ගළපන්න. | "වැට් අනුපාතය" |

The other regional overrides (de-CH, the en-* overrides, fr-*, and the other es-* overrides) inherit their base's wording, which reads naturally there; nothing else needed overriding.

## 5. Checks

### 5.1 Static checks
- `tsc --noEmit`: clean.
- eslint on the changed files: one old warning (`truckName` unused in UserMenu).
- The two very large files (manage page, `api/manage`) show 360 problems, the same 360 as on the untouched base.

### 5.2 Loyalty and accounting checks, before and after

**Unchanged:**

| Check | Before (HEAD) | After |
|---|---|---|
| loyalty-1 | 80/1 | 80/1 (same old failure, not new) |
| loyalty-3 | 86/0 | 86/0 |
| loyalty-rewards-1 | 61/0 | 61/0 |
| loyalty-rewards-2 | 54/0 | 54/0 |
| loyalty-3-screens | 162/0 | 162/0 (fixture re-pinned to the emoji look) |
| loyalty-3-layout (after) | 55/0 | 55/0 |
| loyalty-rewards-2-screens | 23/0 | 23/0 |
| language-phase-1d2 | 400 / 1505 known | same lines |
| messages-keys-used | 56/5 (the 5 unused bases) | same 5 |

**New failures, all from the intended changes, re-pinned:**

| Check | Before (HEAD) | First run after the change | After re-pinning |
|---|---|---|---|
| loyalty-2 | 123/0 | failed to build (icons import) | 117/0 (icons → stamp-emoji; old keys in the GONE list) |
| loyalty-2-wallet | 87/0 | failed on the "black mark" | 87/0 (earned stamp in colour) |
| accounting-1 | 153/0 | 2 failed ("Registered for VAT?") | 153/0 |
| reports-sales-1 | 68/0 | the new preview default | 70/0 |
| loyalty-2-screens | — | 36 passed, 6 failed (old fixture shape: page never drew) | **128/0** (five chips, colour look, no More ▾, no fallback line) |
| loyalty-rewards-1-screens | — | 41 passed, 4 failed (old fixture shape) | **69/0** |
| reports-sales-1-screens | — | stopped (waited for a connection by default) | **132/0** (connected screens use the `connected` cookie; the default is not connected; new check for "Pretend Xero is connected") |
| accounting-1-screens | — | 104 passed, 2 failed ("Registered for VAT?") | **108/0** (+ the help-line check) |

**New harnesses:** `stamps-colour-1.cjs` (49/0) is in the main list. `stamps-colour-1-screens.cjs` (112/0) is in the screens group. Both are registered in `scripts/harnesses.json`.

**Runner dry run:** `run-harnesses --dry-run` reports 0 missing. It still refuses the whole run over two files from before this brief: `demo-emails-dedupe-2.cjs` and `app-token-gap.cjs`.

## 5.3 Screenshots

GB, test truck, laptop 1280 and phone 375, 31 pictures in **~/Downloads/hatchgrab-review-26dec/stamps-colour/** (open `index.html`):

- Settings › Loyalty with each of the five choices, plus a wide logo, no logo, and a 20-stamp card on 375;
- the order confirmation (logo; emoji with 20 stamps);
- the Loyalty panel;
- + Add order (the line and the panel);
- Settings › Accounting not connected (the default) and connected (with "Pretend Xero is connected").

## 6. Tax words — what I found, and a question

**What I found:**
- 162 enabled countries still have the placeholder tax word "**Tax**". On localhost they see "Tax rates", and their receipts say "Tax".
- Among them are many with a well-known local name, for example South Africa (VAT), India (GST), Türkiye (KDV), Argentina, Chile and Colombia (IVA), Peru (IGV), Israel (מע״מ), Korea (부가세), Indonesia (PPN), Ukraine (ПДВ), Serbia (PDV) and Albania (TVSH).
- The words already set (TVA, VAT, IVA, GST, MwSt., ΦΠΑ, 消費税, km for Estonia and others) are right.
- Hong Kong has no VAT, so "Tax" is correct there.

**What I've prepared:** changing these rows is a core-table change, so I committed **migration 20261198_tax_words_1.sql** and **did not run it**.
- It sets the local word for 68 countries.
- It only changes rows that still say exactly "Tax", so anything set in Admin › Countries is kept.
- Receipts already issued keep their label.

**Q1:** Should I run migration 20261198 to replace the placeholder tax word "Tax" with the local word in 68 countries? This changes what their receipts and checkout show.
- A: Yes, run it as it is.
- B: Run it, but change some words first (tell me which).
- C: No, leave it.

## 7. Database

**Run:** migration 20261197_stamps_colour_1.sql, committed (2e619f68) and applied in one transaction; the revalidate ran.

```sql
begin;
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_stamp_style_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_stamp_style_chk
  check (stamp_style is null or stamp_style in ('logo', 'emoji', 'star', 'heart', 'flame',
                                                'pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake'));
comment on column public.truck_loyalty_settings.stamp_style is 'stamps-colour-1: …';
-- self-check: the constraint names 'emoji', 'flame' and 'pizza'
commit;
```

**Not run:** 20261198_tax_words_1.sql (Q1).

## 8. Undo (only if Dominic asks)

```sql
-- 20261197: put back loyalty-2's allowed list (only safe while no row says 'emoji')
begin;
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_stamp_style_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_stamp_style_chk
  check (stamp_style is null or stamp_style in ('logo', 'pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake', 'star', 'heart', 'flame'));
commit;
```
(This is 20261186's list.)

Code: `git revert d4930447` (and `047c1355` for the unrun migration file).
