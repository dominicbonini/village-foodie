# landing-local-1 — the new landing's sample data, per country

14 December 2026 · branch `batch-2` · new landing only (components/public/landing/, /dev/landing-preview, the hg-look=new switch). The live landing was not touched: landing-hero-4's part 7 compares /uk pixel for pixel with the pre-work captures, and it matches. Nothing committed or deployed. No dev-server restart by me; the dev server's worker restarted itself once at 19:16 (see §6).

## 1. Summary

- **One per-country source** now feeds the hero and the "See your menu live" chalkboard: components/public/landing/sample-data.ts. It covers prices, currency format, customer names and times.
  - A Turkish page shows ₺250 margherita, ₺350 burger and "Ayşe K.".
  - A US page shows $11.00, "Jessica R." and 5:15 PM.
  - No £ and no English name anywhere outside the UK-language pages.
- **Prices:** the UK sample menu × each country's price level × the exchange rate, rounded to local price points. The levels come from data already in the repo. The full table is in §4.
- **Dish names (unchanged) now always fit.** A new fit step shrinks a name that would have been cut with "…" (more in §5.4).
- **Checks:**
  - **New check, all 217 countries:** 4,343 passed, 0 failed. 7 countries are switched off and redirect to /uk, so they could not be loaded.
  - **landing-hero-4:** 63 / 0.
  - **landing-page-14:** 422 / 0.
  - **landing-i18n-2 static:** 10 / 14. The 4 failures predate this round; that script was never refreshed (§6).
  - **Type-check:** clean.
- **Two decisions for you (§8):**
  - "Bella Pizza": I recommend changing it everywhere to "Forno Lupo".
  - Whether to lift the Japanese, Brazilian and UAE price levels. The data gives ¥550 for a margherita; your own example was ¥1,200.

## 2. Inventory — every piece of sample data on the new landing

| Section | Item | Where it came from before | Now |
|---|---|---|---|
| Hero tablet | 6 customer names (Sarah Mullins, James Carter, Emma Wilson, Tom Davis, Lisa Brown, Ben Hughes) | hard-coded English in hero-copy.ts | per-language list, first name + initial (§3) |
| Hero tablet | 6 order prices (£17.00, £9.50, £9.00, £17.00, £10.50, £8.50) | hard-coded £ strings | sample price × quantity, page's money format |
| Hero tablet | 6 times 17:15–18:15 | already formatSlot (12/24 h) | unchanged |
| Hero tablet | dish names in "2 × Margherita" | translated keys hero.dish.* | unchanged |
| Hero ticket | "17:30 · 1 × Margherita" | formatSlot + translated dish | unchanged |
| Hero phone | truck "Bella Pizza" | hard-coded, not translated | unchanged (review in §7) |
| Hero phone | opening hours 17:00–21:00, "Today", "Market Square" | formatSlot + translated keys | unchanged |
| Hero phone | 6 menu prices (£4.50 … £10.50) | hard-coded £ | sample prices |
| Hero phone | dish screen price, "Place order · £8.50", 3 collection times | hard-coded £; times formatSlot | sample price; times unchanged |
| Hero phone | status bar 9:41 and 5G | hard-coded | kept: the iPhone status-bar convention, not a collection time |
| Chalkboard | 8 board prices (12, 8, 10, 6, 9, 5, 6, 5) | GB figures formatted in the page's currency, so ₺12 / ¥12 | sample prices in whole units |
| Chalkboard phone | 8 menu prices | same GB figures in the page's currency | sample prices |
| Chalkboard phone | status bar 9:41 | hard-coded | kept (status bar) |
| Chalkboard | dish names | translated keys chalkboard.dish.* | unchanged |
| What it does | time pills 17:15 / 17:30 / 17:45 / 18:00 | **not formatted: 24-hour even in the US** | now through formatSlot (5:15 PM in the US) |
| What it does | social post: truck "Bella Pizza", Tue 8 / Thu 10 / Sat 12 Dec | English used fixed "Tue 8 Dec", even in the US | US (month-first) now uses Intl; others unchanged |
| What it does | WhatsApp reply hours, places, networks, "4 pizzas every 10 minutes" | translated keys / formatSlot | unchanged |
| More built in, Ordering, Getting going, Pricing, Closing | no sample data (Pricing shows the real plan prices) | n/a | unchanged |
| Testimonial | a real customer quote (Pizzeria Gusto) | not sample data | untouched |
| Anywhere | phone numbers | none found | n/a |

What it does has no prices or customer names. Its truck name is the same "Bella Pizza".

## 3. Names, times and currency format

**Names:**
- Each list is a common first name plus a surname initial, three women and three men alternating, chosen to read as nobody in particular.
- Looked up by the page's locale, else its language, else English. The same list feeds every section.
- Japanese, Chinese and Korean follow what an order screen there shows:
  - Japanese: surname + 様, so gender is not visible;
  - Chinese: surname + 小姐 / 先生;
  - Korean: the masked 김*연 form used by order apps.
- Some neighbouring countries share a list:
  - the Caribbean English list;
  - the Central American, Andean and River Plate Spanish lists;
  - Lusophone Africa;
  - Maghreb French.
- I read every list for garbling and found none.

**Times:** every slot goes through the country's clock (formatSlot). Results:
- US: 5:15 PM; UAE: 5:15 م; Japan: 17:15.
- The What it does time pills were the one place that ignored this; fixed.

**Currency format:** the page's own money format (moneyFormatOf):
- symbol before or after, as the locale writes it;
- decimal comma (8,50 €, € 11,00, R$ 19);
- the currency's own decimals.

Where every sample price is a whole number (TRY, JPY, INR, KRW, VND, HUF…), the ".00" is dropped: "₺350", not "₺350,00". The chalkboard is chalked in whole units everywhere.

**The name lists** (locale or language → the six names, in tablet order):

| Locale / language | Names |
|---|---|
| en | Sarah M., James C., Emma W., Tom D., Lisa B., Ben H. |
| en-US | Jessica R., Michael T., Ashley M., Chris P., Megan L., Tyler J. |
| en-IE | Aoife M., Conor B., Niamh K., Seán O., Ciara D., Darragh F. |
| en-AU | Chloe W., Jack T., Olivia S., Liam H., Mia R., Noah B. |
| en-NZ | Grace T., Nikau W., Ruby H., Liam P., Isla M., Oliver K. |
| en-CA | Emily T., Ethan L., Sophie M., Noah G., Chloe B., Logan R. |
| en-MT | Maria C., Luke B., Martina V., Matthew G., Nicole Z., Jake A. |
| en-GI | Laura G., Daniel P., Sarah B., James O., Natalie R., Liam S. |
| en-SG | Rachel T., Wei Ming L., Priya S., Jun Hao C., Nur A., Daniel K. |
| en-ZA | Thandi M., Sipho N., Lerato K., Johan V., Ayesha P., Pieter D. |
| en-KE | Wanjiru K., Brian O., Akinyi O., Kevin M., Faith W., Kamau N. |
| en-NG | Chiamaka O., Tunde A., Ngozi E., Emeka N., Aisha B., Seun O. |
| en-GH | Akosua M., Kwame A., Abena O., Kofi B., Ama D., Yaw K. |
| en-JM | Shanice B., Andre W., Kayla F., Jason C., Tamika R., Marlon G. |
| en-TT | Shanice B., Andre W., Kayla F., Jason C., Tamika R., Marlon G. |
| en-BS | Shanice B., Andre W., Kayla F., Jason C., Tamika R., Marlon G. |
| en-BB | Shanice B., Andre W., Kayla F., Jason C., Tamika R., Marlon G. |
| en-PH | Maria S., Jose R., Andrea C., Mark D., Kristine L., Paolo G. |
| fil | Maria S., Jose R., Andrea C., Mark D., Kristine L., Paolo G. |
| fr | Camille L., Thomas M., Léa D., Hugo B., Chloé R., Lucas P. |
| fr-LU | Laura S., Luca W., Emma K., Noah M., Léa H., Tom F. |
| fr-MA | Yasmine B., Mehdi A., Salma E., Youssef K., Imane L., Karim M. |
| fr-TN | Yasmine B., Mehdi A., Salma E., Youssef K., Imane L., Karim M. |
| fr-SN | Aminata D., Moussa S., Fatou N., Ibrahima B., Awa K., Mamadou T. |
| fr-CI | Aya K., Koffi A., Mariam T., Yao N., Awa D., Ibrahim K. |
| de | Anna S., Lukas M., Lena W., Jonas B., Laura K., Felix H. |
| es | Lucía G., Pablo M., Marta R., Javier L., Carmen S., Álvaro F. |
| es-MX | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| es-AR | Sofía G., Martín L., Camila R., Facundo P., Lucía M., Matías F. |
| es-UY | Sofía G., Martín L., Camila R., Facundo P., Lucía M., Matías F. |
| es-PY | María G., Juan B., Camila R., Diego A., Lucía F., Matías O. |
| es-CL | Catalina M., Benjamín R., Javiera S., Matías G., Constanza P., Vicente L. |
| es-CO | Valentina G., Santiago R., Daniela M., Andrés L., Laura C., Camilo P. |
| es-PE | Valeria Q., Luis M., Camila R., Diego T., Andrea F., Jorge C. |
| es-BO | Valeria Q., Luis M., Camila R., Diego T., Andrea F., Jorge C. |
| es-EC | Valeria Q., Luis M., Camila R., Diego T., Andrea F., Jorge C. |
| es-CR | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| es-PA | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| es-DO | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| es-GT | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| es-SV | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| es-HN | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| es-NI | María F., José L., Valeria G., Diego H., Fernanda R., Luis M. |
| it | Giulia R., Marco B., Francesca C., Luca F., Chiara M., Matteo G. |
| pt | Inês S., João F., Beatriz C., Tiago M., Mariana R., Rui P. |
| pt-BR | Ana C., Lucas S., Juliana O., Rafael L., Camila P., Gabriel M. |
| pt-AO | Esperança M., Nelson D., Joana B., Edson C., Luzia T., Paulo N. |
| pt-MZ | Esperança M., Nelson D., Joana B., Edson C., Luzia T., Paulo N. |
| pt-CV | Esperança M., Nelson D., Joana B., Edson C., Luzia T., Paulo N. |
| nl | Sanne J., Daan V., Lotte B., Thijs D., Fleur M., Bram K. |
| sv | Emma L., Erik J., Sara N., Oskar A., Elin K., Johan B. |
| da | Ida H., Mads N., Freja J., Rasmus P., Sofie L., Mikkel S. |
| nb | Ingrid H., Ola B., Nora L., Henrik J., Emma S., Sindre K. |
| pl | Anna K., Piotr N., Zuzanna W., Kacper M., Julia Z., Tomasz L. |
| cs | Tereza N., Jakub S., Eliška D., Tomáš K., Lucie P., Martin H. |
| hu | Anna N., Bence K., Réka T., Máté S., Eszter H., Dávid V. |
| sk | Zuzana K., Martin H., Lucia P., Peter S., Simona B., Tomáš V. |
| ro | Andreea P., Andrei I., Ioana M., Mihai C., Elena D., Bogdan R. |
| hr | Ana K., Luka H., Petra B., Ivan M., Marija P., Marko J. |
| sl | Nina K., Luka N., Eva H., Jan K., Maja Z., Žan P. |
| fi | Aino V., Mikko K., Emma L., Juho H., Sofia N., Ville M. |
| et | Liis T., Martin K., Kertu S., Rasmus M., Grete P., Karl R. |
| lv | Laura B., Jānis O., Anna K., Mārtiņš L., Elīna Z., Roberts P. |
| lt | Gabija K., Lukas P., Austėja J., Matas V., Emilija S., Jonas B. |
| el | Μαρία Π., Γιώργος Κ., Ελένη Δ., Νίκος Α., Κατερίνα Μ., Δημήτρης Σ. |
| bg | Мария И., Георги П., Елена Д., Иван С., Десислава К., Николай Т. |
| ms | Nurul A., Ahmad F., Siti N., Hafiz H., Farah Z., Amir R. |
| id | Putri S., Budi H., Dewi L., Agus P., Ayu W., Rizky S. |
| vi | Linh N., Minh T., Trang P., Huy L., Mai H., Tuấn V. |
| ja | 佐藤様, 鈴木様, 高橋様, 田中様, 伊藤様, 渡辺様 |
| zh-HK | 陳小姐, 黃先生, 李小姐, 張先生, 林小姐, 王先生 |
| zh-TW | 林小姐, 陳先生, 王小姐, 張先生, 李小姐, 吳先生 |
| ko | 김*연, 이*준, 박*은, 최*호, 정*아, 강*민 |
| th | สมศรี ก., สมชาย ร., นภา ส., ธนากร ป., ปิยะนุช ว., วีระพงษ์ ท. |
| ar | فاطمة ع., محمد س., مريم ح., أحمد ك., نورة م., خالد ر. |
| ar-EG | منة ع., محمد ح., ياسمين س., أحمد م., سارة ف., عمر ك. |
| ar-JO | رنا ع., محمد س., لينا ح., أحمد ك., سارة م., خالد ر. |
| he | נועה כ., יוסי ל., מאיה א., איתי ש., תמר ב., דניאל מ. |
| tr | Ayşe K., Mehmet Y., Zeynep D., Emre Ç., Elif A., Burak Ş. |
| is | Guðrún J., Jón S., Anna K., Sigurður B., Katrín Þ., Ólafur G. |
| sr | Jelena P., Marko J., Milica N., Nikola S., Ana M., Stefan Đ. |
| ru | Анна С., Дмитрий К., Алина Б., Артём Н., Дарья М., Тимур А. |
| uk | Олена К., Андрій М., Марія Ш., Тарас Б., Ірина Л., Олег П. |
| kk | Айгерім С., Нұрлан Б., Әсел Қ., Ерлан Т., Дана М., Арман Ж. |
| uz | Dilnoza K., Jasur T., Madina R., Bekzod S., Nilufar A., Sardor M. |
| az | Aysel M., Elvin H., Leyla Ə., Rauf Q., Nərmin S., Tural İ. |
| ka | ნინო ბ., გიორგი ქ., მარიამ ლ., ლუკა ჩ., ანა მ., დავით გ. |
| hy | Անի Հ., Արամ Պ., Մարիամ Ս., Դավիթ Կ., Լիլիթ Մ., Տիգրան Ա. |
| mn | Сараа Б., Батбаяр Д., Номин Г., Тэмүүлэн О., Ану Э., Ганзориг Ц. |
| hi | प्रिया श., राहुल व., अंजलि म., अमित क., नेहा ग., रोहन स. |
| bn | তানিয়া র., রাকিব হ., নুসরাত জ., সাকিব আ., ফারহানা ক., আরিফ ম. |
| ur | عائشہ خ., علی ر., فاطمہ ن., حمزہ ا., زینب م., بلال ش. |
| ne | सीता श., राम थ., अनिता ग., सुमन क., प्रिया र., बिकास ब. |
| sq | Arta H., Ardit K., Elira M., Erion B., Jonida D., Klevis P. |
| bs | Amra H., Emir K., Lejla S., Adnan M., Selma B., Haris D. |
| mk | Ана С., Марко Т., Елена Ј., Стефан П., Марија Н., Филип К. |
| ca | Laia P., Jordi M., Núria G., Pau F., Marta S., Arnau C. |
| sw | Neema M., Juma A., Amani K., Baraka O., Rehema S., Hamisi J. |
| si | නිමාලි ප., කසුන් ද., ඉෂාරා ස., චමින්ද ර., හංසි ග., නුවන් ක. |
| ta | பிரியா க., கார்த்திக் ர., அனிதா ச., அருண் ம., கவிதா வ., விஜய் த. |
| km | សុភា ក., វិចិត្រ ស., ស្រីនាង ម., ដារ៉ា ព., ចាន់ធី ហ., សុខា រ. |
| lo | ນ້ອຍ ສ., ສົມພອນ ກ., ແກ້ວ ພ., ບຸນມີ ວ., ດາວ ຄ., ສົມສັກ ດ. |
| am | ሔለን ተ., ዮናስ ገ., ማርታ አ., ዳዊት በ., ሰላም ኃ., ሚካኤል ደ. |

## 4. Prices — method and the full table

**Data used (already in the repo, no new web reads):**
- docs/world-countries-4/countries.csv `meal_usd`: a meal at an inexpensive restaurant, in US dollars (Numbeo, read 11 Nov 2026). Where Numbeo was blocked, world-countries-4 stored an estimate from the World Bank price level (±57 %).
- docs/world-countries-5/fx-gbp.json: units of each currency per £1 (open.er-api.com, 12 Nov 2026).

**Method:**
- level(country) = meal_usd(country) ÷ meal_usd(GB) (GB $21.33).
- A sample price = the UK sample price × level × the rate per £1, rounded to a local price point:
  - the first two figures, the second rounded to 0 or 5 where the price starts with 2 or more;
  - e.g. 9.27 → 9.50, 14.2 → 14, 352 → 350, 1,234 → 1,200, 27,800 → 30,000.
- The UK keeps its own figures exactly.
- Totals are computed from the rounded unit price (2 × margherita = 2 × the shown price), so they always add up. The check confirms it on every page (§6).

**Where the levels come from:** 84 countries Numbeo, 99 World Bank estimates, and 34 with no meal figure. Those 34 take the median level of the countries sharing their currency, else of their region:
- GI, LI, MC, GG, VA, IM, JE, SJ, FK, GF, GP, MQ, MS, BL, MF, PM, AS, CX, CC, CK, PF, GU, NC, NU, NF, MP, PN, TK, TM, WF, LR, YT, RE, SH.
- The generated file says which source each country used.

**Files:**
- **The generator:** scripts/landing-local-1-levels.cjs. Re-run it when the research or the rates are refreshed.
- **Its output:** components/public/landing/sample-price-levels.ts, marked do-not-edit.
- **The UK base menu:** BASE_GBP in sample-data.ts:
  - hero: garlic bread 4.50, pepperoni 9.50, veggie 9.00, special 10.50, four cheese 9.50, margherita 8.50;
  - board: burger 12, fries 8, tacos 10, corn dog 6, wrap 9, onion rings 5, churros 6, milkshake 5.

**Things to look at in the table:**
- **Japan is low:** ¥550 margherita, ¥750 burger, against your ¥1,200 example. Numbeo's cheap meal in Japan is cheap (a $6.29 gyudon-level meal), and food trucks there charge more. Brazil (R$ 19 margherita, R$ 25 burger), the UAE (19 AED, 25 AED) and India (₹110, ₹150) look low for food trucks for the same reason. Overrides are a decision for you (§8).
- **Germany, France and Spain share one figure.** The CSV gives all three exactly $16.73, so their prices are identical (margherita 8,00 €, burger 11 €). That looks like a quirk of the research data; harmless here, but worth knowing.
- **The "Page locale" column** is the language the preview actually rendered in. Seven switched-off countries could not be loaded; their row uses the country's own locale and is marked.

| Country | Currency | Level (GB = 1) | Level source | Page locale | Hero: garlic bread · pepperoni · veggie · special · four cheese · margherita | 2 × margherita | Chalkboard: burger · fries · tacos · corn dog · wrap · onion rings · churros · milkshake |
|---|---|---|---|---|---|---|---|
| AD ad | EUR | 0.784 | Numbeo ($16.73 a meal) | ca-AD | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| AE ae | AED | 0.447 | Numbeo ($9.53 a meal) | ar-AE | 10 د.إ. · 21 د.إ. · 20 د.إ. · 23 د.إ. · 21 د.إ. · 19 د.إ. | 38 د.إ. | 25 د.إ. · 17 د.إ. · 22 د.إ. · 13 د.إ. · 20 د.إ. · 11 د.إ. · 13 د.إ. · 11 د.إ. |
| AG ag | XCD | 0.52 | Numbeo ($11.1 a meal) | en-JM | EC$8.50 · EC$18.00 · EC$17.00 · EC$20.00 · EC$18.00 · EC$16.00 | EC$32.00 | EC$22 · EC$15 · EC$19 · EC$11 · EC$17 · EC$9 · EC$11 · EC$9 |
| AI ai | XCD | 1.05 | Numbeo ($22.5 a meal) | en-JM | EC$17 · EC$35 · EC$35 · EC$40 · EC$35 · EC$30 | EC$60 | EC$45 · EC$30 · EC$40 · EC$23 · EC$35 · EC$19 · EC$23 · EC$19 |
| AL al | ALL | 0.461 | Numbeo ($9.84 a meal) | sq-AL | 230 Lekë · 500 Lekë · 450 Lekë · 550 Lekë · 500 Lekë · 450 Lekë | 900 Lekë | 600 Lekë · 400 Lekë · 500 Lekë · 300 Lekë · 450 Lekë · 250 Lekë · 300 Lekë · 250 Lekë |
| AM am | AMD | 0.517 | Numbeo ($11.03 a meal) | hy-AM | 1 100 ֏ · 2 400 ֏ · 2 200 ֏ · 2 500 ֏ · 2 400 ֏ · 2 100 ֏ | 4 200 ֏ | 3 000 ֏ · 2 000 ֏ · 2 500 ֏ · 1 500 ֏ · 2 200 ֏ · 1 200 ֏ · 1 500 ֏ · 1 200 ֏ |
| AO ao | AOA | 0.257 | Numbeo ($5.48 a meal) | pt-AO | 1 500 Kz · 3 000 Kz · 3 000 Kz · 3 500 Kz · 3 000 Kz · 3 000 Kz | 6 000 Kz | 4 000 Kz · 2 500 Kz · 3 500 Kz · 2 000 Kz · 3 000 Kz · 1 600 Kz · 2 000 Kz · 1 600 Kz |
| AR ar | ARS | 0.661 | Numbeo ($14.1 a meal) | es-AR | $ 6.000 · $ 13.000 · $ 12.000 · $ 14.000 · $ 13.000 · $ 12.000 | $ 24.000 | $ 16.000 · $ 11.000 · $ 14.000 · $ 8.000 · $ 12.000 · $ 7.000 · $ 8.000 · $ 7.000 |
| AS as | USD | 0.926 | median of USD countries | en-US | $5.50 · $12.00 · $11.00 · $13.00 · $12.00 · $10.00 | $20.00 | $15 · $10 · $12 · $7 · $11 · $6 · $7 · $6 |
| AT at | EUR | 0.837 | Numbeo ($17.85 a meal) | de-AT | € 4,50 · € 9,50 · € 9,00 · € 11,00 · € 9,50 · € 8,50 | € 17,00 | € 12 · € 8 · € 10 · € 6 · € 9 · € 5 · € 6 · € 5 |
| AU au | AUD | 0.805 | Numbeo ($17.18 a meal) | en-AU | $7 · $15 · $14 · $16 · $15 · $13 | $26 | $19 · $12 · $16 · $9 · $14 · $8 · $9 · $8 |
| AW aw | AWG | 0.867 | Numbeo ($18.5 a meal) | nl-NL | AWG 9,50 · AWG 20,00 · AWG 19,00 · AWG 22,00 · AWG 20,00 · AWG 18,00 | AWG 36,00 | AWG 25 · AWG 17 · AWG 21 · AWG 12 · AWG 19 · AWG 10 · AWG 12 · AWG 10 |
| AX ax | EUR | 0.732 | Numbeo ($15.62 a meal) | sv-SE | 4,00 € · 8,50 € · 8,00 € · 9,00 € · 8,50 € · 7,50 € | 15,00 € | 11 € · 7 € · 9 € · 5 € · 8 € · 4 € · 5 € · 4 € |
| AZ az | AZN | 0.414 | Numbeo ($8.82 a meal) | az-AZ | 4,00 ₼ · 9,00 ₼ · 8,50 ₼ · 10,00 ₼ · 9,00 ₼ · 8,00 ₼ | 16,00 ₼ | 11 ₼ · 8 ₼ · 9 ₼ · 6 ₼ · 8 ₼ · 5 ₼ · 6 ₼ · 5 ₼ |
| BA ba | BAM | 0.335 | Numbeo ($7.14 a meal) | bs-BA | 3,50 KM · 7,50 KM · 7,00 KM · 8,00 KM · 7,50 KM · 6,50 KM | 13,00 KM | 9 KM · 6 KM · 8 KM · 5 KM · 7 KM · 4 KM · 5 KM · 4 KM |
| BB bb | BBD | 0.938 | Numbeo ($20 a meal) | en-BB (page not served: switched off) | $11 · $24 · $22 · $25 · $24 · $21 | $42 | $30 · $20 · $25 · $15 · $22 · $12 · $15 · $12 |
| BD bd | BDT | 0.075 | Numbeo ($1.6 a meal) | bn-BD | ৫৫৳ · ১২০৳ · ১১০৳ · ১৩০৳ · ১২০৳ · ১১০৳ | ২২০৳ | ১৫০৳ · ১০০৳ · ১২০৳ · ৭৫৳ · ১১০৳ · ৬০৳ · ৭৫৳ · ৬০৳ |
| BE be | EUR | 1.05 | Numbeo ($22.31 a meal) | nl-BE | € 5,50 · € 12,00 · € 11,00 · € 13,00 · € 12,00 · € 11,00 | € 22,00 | € 15 · € 10 · € 13 · € 8 · € 11 · € 6 · € 8 · € 6 |
| BF bf | XOF | 0.339 | Numbeo ($7.23 a meal) | fr-SN | 1 200 F CFA · 2 500 F CFA · 2 400 F CFA · 3 000 F CFA · 2 500 F CFA · 2 300 F CFA | 4 600 F CFA | 3 000 F CFA · 2 100 F CFA · 2 500 F CFA · 1 600 F CFA · 2 400 F CFA · 1 300 F CFA · 1 600 F CFA · 1 300 F CFA |
| BG bg | EUR | 0.535 | Numbeo ($11.41 a meal) | bg-BG | 3,00 € · 6,00 € · 6,00 € · 6,50 € · 6,00 € · 5,50 € | 11,00 € | 8 € · 5 € · 6 € · 4 € · 6 € · 3 € · 4 € · 3 € |
| BH bh | BHD | 0.334 | Numbeo ($7.13 a meal) | ar-BH | ٠٫٧٥٠ د.ب. · ١٫٦٠٠ د.ب. · ١٫٥٠٠ د.ب. · ١٫٨٠٠ د.ب. · ١٫٦٠٠ د.ب. · ١٫٤٠٠ د.ب. | ٢٫٨٠٠ د.ب. | ٢ د.ب. · ١ د.ب. · ٢ د.ب. · ١ د.ب. · ٢ د.ب. · ١ د.ب. · ١ د.ب. · ١ د.ب. |
| BI bi | BIF | 0.18 | Numbeo ($3.85 a meal) | fr-SN | 3 000 BIF · 7 000 BIF · 6 500 BIF · 7 500 BIF · 7 000 BIF · 6 000 BIF | 12 000 BIF | 8 500 BIF · 6 000 BIF · 7 000 BIF · 4 500 BIF · 6 500 BIF · 3 500 BIF · 4 500 BIF · 3 500 BIF |
| BJ bj | XOF | 0.239 | Numbeo ($5.1 a meal) | fr-SN | 850 F CFA · 1 800 F CFA · 1 700 F CFA · 2 000 F CFA · 1 800 F CFA · 1 600 F CFA | 3 200 F CFA | 2 300 F CFA · 1 500 F CFA · 1 900 F CFA · 1 100 F CFA · 1 700 F CFA · 950 F CFA · 1 100 F CFA · 950 F CFA |
| BL bl | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| BM bm | BMD | 2.34 | Numbeo ($50 a meal) | en-JM | BMD 14 · BMD 30 · BMD 30 · BMD 35 · BMD 30 · BMD 25 | BMD 50 | BMD 35 · BMD 25 · BMD 30 · BMD 19 · BMD 30 · BMD 16 · BMD 19 · BMD 16 |
| BN bn | BND | 0.245 | Numbeo ($5.22 a meal) | ms-MY | BND 1.90 · BND 4.00 · BND 4.00 · BND 4.50 · BND 4.00 · BND 3.50 | BND 7.00 | BND 5 · BND 3 · BND 4 · BND 3 · BND 4 · BND 2 · BND 3 · BND 2 |
| BO bo | BOB | 0.0792 | Numbeo ($1.69 a meal) | es-BO | Bs 5,50 · Bs 12,00 · Bs 11,00 · Bs 13,00 · Bs 12,00 · Bs 11,00 | Bs 22,00 | Bs 15 · Bs 10 · Bs 12 · Bs 7 · Bs 11 · Bs 6 · Bs 7 · Bs 6 |
| BQ bq | USD | 1.08 | Numbeo ($23 a meal) | nl-NL | US$ 6,50 · US$ 14,00 · US$ 13,00 · US$ 15,00 · US$ 14,00 · US$ 12,00 | US$ 24,00 | US$ 17 · US$ 11 · US$ 14 · US$ 9 · US$ 13 · US$ 7 · US$ 9 · US$ 7 |
| BR br | BRL | 0.294 | Numbeo ($6.27 a meal) | pt-BR | R$ 10 · R$ 21 · R$ 20 · R$ 23 · R$ 21 · R$ 19 | R$ 38 | R$ 25 · R$ 17 · R$ 22 · R$ 13 · R$ 20 · R$ 11 · R$ 13 · R$ 11 |
| BS bs | BSD | 2.29 | Numbeo ($48.75 a meal) | en-BS | $14 · $30 · $25 · $30 · $30 · $25 | $50 | $35 · $24 · $30 · $18 · $25 · $15 · $18 · $15 |
| BT bt | BTN | 0.124 | Numbeo ($2.65 a meal) | en-GB | BTN 70 · BTN 150 · BTN 140 · BTN 160 · BTN 150 · BTN 130 | BTN 260 | BTN 190 · BTN 120 · BTN 150 · BTN 95 · BTN 140 · BTN 75 · BTN 95 · BTN 75 |
| BW bw | BWP | 0.468 | Numbeo ($9.98 a meal) | en-ZA | BWP 40 · BWP 85 · BWP 80 · BWP 95 · BWP 85 · BWP 75 | BWP 150 | BWP 110 · BWP 70 · BWP 90 · BWP 55 · BWP 80 · BWP 45 · BWP 55 · BWP 45 |
| BZ bz | BZD | 0.419 | Numbeo ($8.94 a meal) | en-JM | BZD 5.00 · BZD 11.00 · BZD 10.00 · BZD 12.00 · BZD 11.00 · BZD 9.50 | BZD 19.00 | BZD 13 · BZD 9 · BZD 11 · BZD 7 · BZD 10 · BZD 6 · BZD 7 · BZD 6 |
| CA ca | CAD | 0.825 | Numbeo ($17.59 a meal) | en-CA | $7 · $15 · $14 · $16 · $15 · $13 | $26 | $19 · $12 · $16 · $9 · $14 · $8 · $9 · $8 |
| CC cc | AUD | 0.885 | median of AUD countries | en-AU | $7.50 · $16.00 · $15.00 · $18.00 · $16.00 · $15.00 | $30.00 | $21 · $14 · $17 · $10 · $15 · $9 · $10 · $9 |
| CF cf | XAF | 0.328 | World Bank estimate ($7 a meal) | fr-SN | 1 200 FCFA · 2 400 FCFA · 2 300 FCFA · 2 500 FCFA · 2 400 FCFA · 2 200 FCFA | 4 400 FCFA | 3 000 FCFA · 2 100 FCFA · 2 500 FCFA · 1 500 FCFA · 2 300 FCFA · 1 300 FCFA · 1 500 FCFA · 1 300 FCFA |
| CH ch | CHF | 1.42 | Numbeo ($30.21 a meal) | de-CH | CHF 7 · CHF 15 · CHF 14 · CHF 16 · CHF 15 · CHF 13 | CHF 26 | CHF 19 · CHF 13 · CHF 16 · CHF 9 · CHF 14 · CHF 8 · CHF 9 · CHF 8 |
| CI ci | XOF | 0.272 | World Bank estimate ($5.8 a meal) | fr-CI (page not served: switched off) | 950 F CFA · 2 000 F CFA · 1 900 F CFA · 2 200 F CFA · 2 000 F CFA · 1 800 F CFA | 3 600 F CFA | 2 500 F CFA · 1 700 F CFA · 2 100 F CFA · 1 300 F CFA · 1 900 F CFA · 1 100 F CFA · 1 300 F CFA · 1 100 F CFA |
| CK ck | NZD | 0.656 | median of NZD countries | en-NZ | $7 · $15 · $14 · $16 · $15 · $13 | $26 | $19 · $13 · $16 · $9 · $14 · $8 · $9 · $8 |
| CL cl | CLP | 0.381 | Numbeo ($8.13 a meal) | es-CL | $2.200 · $4.500 · $4.500 · $5.000 · $4.500 · $4.000 | $8.000 | $6.000 · $4.000 · $5.000 · $3.000 · $4.500 · $2.500 · $3.000 · $2.500 |
| CO co | COP | 0.321 | Numbeo ($6.84 a meal) | es-CO | $ 6.500 · $ 13.000 · $ 13.000 · $ 15.000 · $ 13.000 · $ 12.000 | $ 24.000 | $ 17.000 · $ 11.000 · $ 14.000 · $ 8.500 · $ 13.000 · $ 7.000 · $ 8.500 · $ 7.000 |
| CR cr | CRC | 0.53 | World Bank estimate ($11.31 a meal) | es-CR | ₡1 400 · ₡3 000 · ₡3 000 · ₡3 500 · ₡3 000 · ₡2 500 | ₡5 000 | ₡4 000 · ₡2 500 · ₡3 000 · ₡1 900 · ₡3 000 · ₡1 600 · ₡1 900 · ₡1 600 |
| CV cv | CVE | 0.261 | Numbeo ($5.57 a meal) | pt-CV | 150 ​ · 350 ​ · 300 ​ · 350 ​ · 350 ​ · 300 ​ | 600 ​ | 400 ​ · 300 ​ · 350 ​ · 210 ​ · 300 ​ · 170 ​ · 210 ​ · 170 ​ |
| CW cw | XCG | 0.674 | World Bank estimate ($14.38 a meal) | nl-NL | Cg. 7 · Cg. 15 · Cg. 14 · Cg. 17 · Cg. 15 · Cg. 14 | Cg. 28 | Cg. 19 · Cg. 13 · Cg. 16 · Cg. 10 · Cg. 14 · Cg. 8 · Cg. 10 · Cg. 8 |
| CX cx | AUD | 0.885 | median of AUD countries | en-AU | $7.50 · $16.00 · $15.00 · $18.00 · $16.00 · $15.00 | $30.00 | $21 · $14 · $17 · $10 · $15 · $9 · $10 · $9 |
| CY cy | EUR | 0.605 | World Bank estimate ($12.91 a meal) | el-CY | 3,50 € · 7,00 € · 6,50 € · 7,50 € · 7,00 € · 6,00 € | 12,00 € | 9 € · 6 € · 7 € · 4 € · 7 € · 4 € · 4 € · 4 € |
| CZ cz | CZK | 0.429 | Numbeo ($9.16 a meal) | cs-CZ | 55 Kč · 120 Kč · 110 Kč · 130 Kč · 120 Kč · 110 Kč | 220 Kč | 150 Kč · 100 Kč · 130 Kč · 75 Kč · 110 Kč · 65 Kč · 75 Kč · 65 Kč |
| DE de | EUR | 0.784 | Numbeo ($16.73 a meal) | de-DE | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| DJ dj | DJF | 0.372 | World Bank estimate ($7.94 a meal) | fr-SN | 400 DJF · 850 DJF · 800 DJF · 900 DJF · 850 DJF · 750 DJF | 1 500 DJF | 1 100 DJF · 700 DJF · 900 DJF · 550 DJF · 800 DJF · 450 DJF · 550 DJF · 450 DJF |
| DK dk | DKK | 1.05 | Numbeo ($22.38 a meal) | da-DK | 40 kr. · 90 kr. · 85 kr. · 100 kr. · 90 kr. · 80 kr. | 160 kr. | 110 kr. · 75 kr. · 95 kr. · 55 kr. · 85 kr. · 45 kr. · 55 kr. · 45 kr. |
| DM dm | XCD | 0.398 | World Bank estimate ($8.48 a meal) | en-JM | EC$6.50 · EC$14.00 · EC$13.00 · EC$15.00 · EC$14.00 · EC$12.00 | EC$24.00 | EC$17 · EC$11 · EC$14 · EC$9 · EC$13 · EC$7 · EC$9 · EC$7 |
| DO do | DOP | 0.286 | World Bank estimate ($6.1 a meal) | es-DO | RD$100 · RD$220 · RD$210 · RD$240 · RD$220 · RD$200 | RD$400 | RD$300 · RD$190 · RD$230 · RD$140 · RD$210 · RD$120 · RD$140 · RD$120 |
| DZ dz | DZD | 0.116 | Numbeo ($2.47 a meal) | fr-MA | 95 DZD · 200 DZD · 190 DZD · 220 DZD · 200 DZD · 180 DZD | 360 DZD | 250 DZD · 170 DZD · 210 DZD · 130 DZD · 190 DZD · 110 DZD · 130 DZD · 110 DZD |
| EC ec | USD | 0.164 | Numbeo ($3.5 a meal) | es-EC | $1,00 · $2,10 · $2,00 · $2,30 · $2,10 · $1,90 | $3,80 | $3 · $2 · $2 · $1 · $2 · $1 · $1 · $1 |
| EE ee | EUR | 0.784 | Numbeo ($16.73 a meal) | et-EE | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| EG eg | EGP | 0.0764 | World Bank estimate ($1.63 a meal) | ar-EG | ٢٤ ج.م. · ٥٠ ج.م. · ٥٠ ج.م. · ٥٥ ج.م. · ٥٠ ج.م. · ٤٥ ج.م. | ٩٠ ج.م. | ٦٥ ج.م. · ٤٥ ج.م. · ٥٥ ج.م. · ٣٥ ج.م. · ٥٠ ج.م. · ٢٥ ج.م. · ٣٥ ج.م. · ٢٥ ج.م. |
| ER er | ERN | 0.226 | World Bank estimate ($4.83 a meal) | en-KE | ERN 20 · ERN 45 · ERN 40 · ERN 45 · ERN 45 · ERN 40 | ERN 80 | ERN 55 · ERN 35 · ERN 45 · ERN 25 · ERN 40 · ERN 23 · ERN 25 · ERN 23 |
| ES es | EUR | 0.784 | Numbeo ($16.73 a meal) | es-ES | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| ET et | ETB | 0.227 | World Bank estimate ($4.85 a meal) | am-ET | ብር 220 · ብር 450 · ብር 450 · ብር 500 · ብር 450 · ብር 400 | ብር 800 | ብር 600 · ብር 400 · ብር 500 · ብር 300 · ብር 450 · ብር 250 · ብር 300 · ብር 250 |
| FI fi | EUR | 0.784 | Numbeo ($16.73 a meal) | fi-FI | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| FJ fj | FJD | 0.309 | World Bank estimate ($6.6 a meal) | en-AU | FJD 4.00 · FJD 9.00 · FJD 8.50 · FJD 10.00 · FJD 9.00 · FJD 8.00 | FJD 16.00 | FJD 11 · FJD 7 · FJD 9 · FJD 6 · FJD 8 · FJD 5 · FJD 6 · FJD 5 |
| FK fk | FKP | 0.512 | median of Americas | en-GB | FKP 2.30 · FKP 5.00 · FKP 4.50 · FKP 5.50 · FKP 5.00 · FKP 4.50 | FKP 9.00 | FKP 6 · FKP 4 · FKP 5 · FKP 3 · FKP 5 · FKP 3 · FKP 3 · FKP 3 |
| FM fm | USD | 1.07 | World Bank estimate ($22.76 a meal) | en-US | $6.50 · $14.00 · $13.00 · $15.00 · $14.00 · $12.00 | $24.00 | $17 · $11 · $14 · $9 · $13 · $7 · $9 · $7 |
| FO fo | DKK | 0.98 | World Bank estimate ($20.9 a meal) | da-DK | 40 kr. · 85 kr. · 80 kr. · 90 kr. · 85 kr. · 75 kr. | 150 kr. | 110 kr. · 70 kr. · 90 kr. · 55 kr. · 80 kr. · 45 kr. · 55 kr. · 45 kr. |
| FR fr | EUR | 0.784 | Numbeo ($16.73 a meal) | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| GA ga | XAF | 0.272 | World Bank estimate ($5.8 a meal) | fr-SN | 950 FCFA · 2 000 FCFA · 1 900 FCFA · 2 200 FCFA · 2 000 FCFA · 1 800 FCFA | 3 600 FCFA | 2 500 FCFA · 1 700 FCFA · 2 100 FCFA · 1 300 FCFA · 1 900 FCFA · 1 100 FCFA · 1 300 FCFA · 1 100 FCFA |
| GB uk | GBP | 1 | Numbeo ($21.33 a meal) | en-GB | £4.50 · £9.50 · £9.00 · £10.50 · £9.50 · £8.50 | £17.00 | £12 · £8 · £10 · £6 · £9 · £5 · £6 · £5 |
| GD gd | XCD | 0.5 | World Bank estimate ($10.67 a meal) | en-JM | EC$8 · EC$17 · EC$16 · EC$19 · EC$17 · EC$15 | EC$30 | EC$22 · EC$14 · EC$18 · EC$11 · EC$16 · EC$9 · EC$11 · EC$9 |
| GE ge | GEL | 0.228 | World Bank estimate ($4.87 a meal) | ka-GE | 3,50 ₾ · 7,50 ₾ · 7,00 ₾ · 8,50 ₾ · 7,50 ₾ · 6,50 ₾ | 13,00 ₾ | 9 ₾ · 6 ₾ · 8 ₾ · 5 ₾ · 7 ₾ · 4 ₾ · 5 ₾ · 4 ₾ |
| GF gf | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| GG gg | GBP | 1 | median of GBP countries | en-GB | £4.50 · £9.50 · £9.00 · £10.50 · £9.50 · £8.50 | £17.00 | £12 · £8 · £10 · £6 · £9 · £5 · £6 · £5 |
| GH gh | GHS | 0.279 | World Bank estimate ($5.95 a meal) | en-GH (page not served: switched off) | GH₵20 · GH₵40 · GH₵40 · GH₵45 · GH₵40 · GH₵35 | GH₵70 | GH₵50 · GH₵35 · GH₵45 · GH₵25 · GH₵40 · GH₵22 · GH₵25 · GH₵22 |
| GI gi | GIP | 0.628 | median of Europe | en-GI | £3.00 · £6.00 · £5.50 · £6.50 · £6.00 · £5.50 | £11.00 | £8 · £5 · £6 · £4 · £6 · £3 · £4 · £3 |
| GL gl | DKK | 0.737 | World Bank estimate ($15.71 a meal) | da-DK | 30 kr. · 65 kr. · 60 kr. · 70 kr. · 65 kr. · 55 kr. | 110 kr. | 80 kr. · 55 kr. · 65 kr. · 40 kr. · 60 kr. · 35 kr. · 40 kr. · 35 kr. |
| GM gm | GMD | 0.153 | World Bank estimate ($3.27 a meal) | en-GH | GMD 70 · GMD 140 · GMD 140 · GMD 160 · GMD 140 · GMD 130 | GMD 260 | GMD 180 · GMD 120 · GMD 150 · GMD 90 · GMD 140 · GMD 75 · GMD 90 · GMD 75 |
| GN gn | GNF | 0.215 | World Bank estimate ($4.59 a meal) | fr-SN | 11 000 GNF · 24 000 GNF · 23 000 GNF · 25 000 GNF · 24 000 GNF · 22 000 GNF | 44 000 GNF | 30 000 GNF · 20 000 GNF · 25 000 GNF · 15 000 GNF · 23 000 GNF · 13 000 GNF · 15 000 GNF · 13 000 GNF |
| GP gp | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| GQ gq | XAF | 0.313 | World Bank estimate ($6.68 a meal) | es-ES | 1.100 XAF · 2.300 XAF · 2.200 XAF · 2.500 XAF · 2.300 XAF · 2.100 XAF | 4.200 XAF | 3.000 XAF · 2.000 XAF · 2.500 XAF · 1.500 XAF · 2.200 XAF · 1.200 XAF · 1.500 XAF · 1.200 XAF |
| GR gr | EUR | 0.784 | Numbeo ($16.73 a meal) | el-GR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| GT gt | GTQ | 0.34 | World Bank estimate ($7.26 a meal) | es-GT | Q 16 · Q 35 · Q 30 · Q 35 · Q 35 · Q 30 | Q 60 | Q 40 · Q 30 · Q 35 · Q 21 · Q 30 · Q 17 · Q 21 · Q 17 |
| GU gu | USD | 0.926 | median of USD countries | en-US | $5.50 · $12.00 · $11.00 · $13.00 · $12.00 · $10.00 | $20.00 | $15 · $10 · $12 · $7 · $11 · $6 · $7 · $6 |
| GW gw | XOF | 0.241 | World Bank estimate ($5.13 a meal) | pt-AO | 850 F CFA · 1 800 F CFA · 1 700 F CFA · 2 000 F CFA · 1 800 F CFA · 1 600 F CFA | 3 200 F CFA | 2 300 F CFA · 1 500 F CFA · 1 900 F CFA · 1 100 F CFA · 1 700 F CFA · 950 F CFA · 1 100 F CFA · 950 F CFA |
| GY gy | GYD | 0.23 | World Bank estimate ($4.91 a meal) | en-JM | GYD 300 · GYD 600 · GYD 600 · GYD 700 · GYD 600 · GYD 550 | GYD 1,100 | GYD 750 · GYD 500 · GYD 650 · GYD 400 · GYD 600 · GYD 300 · GYD 400 · GYD 300 |
| HK hk | HKD | 0.359 | Numbeo ($7.65 a meal) | zh-HK | HK$17 · HK$35 · HK$35 · HK$40 · HK$35 · HK$30 | HK$60 | HK$45 · HK$30 · HK$35 · HK$22 · HK$35 · HK$19 · HK$22 · HK$19 |
| HN hn | HNL | 0.367 | World Bank estimate ($7.82 a meal) | es-HN | L 60 · L 130 · L 120 · L 140 · L 130 · L 110 | L 220 | L 160 · L 110 · L 130 · L 80 · L 120 · L 65 · L 80 · L 65 |
| HR hr | EUR | 0.628 | Numbeo ($13.39 a meal) | hr-HR | 3,50 € · 7,00 € · 7,00 € · 8,00 € · 7,00 € · 6,50 € | 13,00 € | 9 € · 6 € · 8 € · 5 € · 7 € · 4 € · 5 € · 4 € |
| HU hu | HUF | 0.574 | Numbeo ($12.24 a meal) | hu-HU | 1 100 Ft · 2 400 Ft · 2 300 Ft · 2 500 Ft · 2 400 Ft · 2 100 Ft | 4 200 Ft | 3 000 Ft · 2 000 Ft · 2 500 Ft · 1 500 Ft · 2 300 Ft · 1 300 Ft · 1 500 Ft · 1 300 Ft |
| ID id | IDR | 0.0774 | Numbeo ($1.65 a meal) | id-ID | Rp 8.500 · Rp 18.000 · Rp 17.000 · Rp 20.000 · Rp 18.000 · Rp 16.000 | Rp 32.000 | Rp 22.000 · Rp 15.000 · Rp 19.000 · Rp 11.000 · Rp 17.000 · Rp 9.500 · Rp 11.000 · Rp 9.500 |
| IE ie | EUR | 1.03 | Numbeo ($22.03 a meal) | en-IE | €5.50 · €12.00 · €11.00 · €13.00 · €12.00 · €10.00 | €20.00 | €15 · €10 · €12 · €7 · €11 · €6 · €7 · €6 |
| IL il | ILS | 1.18 | Numbeo ($25.19 a meal) | he-IL | 22 ₪ · 45 ₪ · 45 ₪ · 50 ₪ · 45 ₪ · 40 ₪ | 80 ₪ | 60 ₪ · 40 ₪ · 50 ₪ · 30 ₪ · 45 ₪ · 25 ₪ · 30 ₪ · 25 ₪ |
| IM im | GBP | 1 | median of GBP countries | en-GB | £4.50 · £9.50 · £9.00 · £10.50 · £9.50 · £8.50 | £17.00 | £12 · £8 · £10 · £6 · £9 · £5 · £6 · £5 |
| IN in | INR | 0.0999 | Numbeo ($2.13 a meal) | en-GB | ₹55 · ₹120 · ₹110 · ₹130 · ₹120 · ₹110 | ₹220 | ₹150 · ₹100 · ₹120 · ₹75 · ₹110 · ₹60 · ₹75 · ₹60 |
| IS is | ISK | 1.44 | World Bank estimate ($30.66 a meal) | is-IS | 1.100 kr. · 2.200 kr. · 2.100 kr. · 2.500 kr. · 2.200 kr. · 2.000 kr. | 4.000 kr. | 3.000 kr. · 1.900 kr. · 2.400 kr. · 1.400 kr. · 2.100 kr. · 1.200 kr. · 1.400 kr. · 1.200 kr. |
| IT it | EUR | 0.941 | Numbeo ($20.08 a meal) | it-IT | 5,00 € · 11,00 € · 10,00 € · 12,00 € · 11,00 € · 9,50 € | 19,00 € | 14 € · 9 € · 11 € · 7 € · 10 € · 6 € · 7 € · 6 € |
| JE je | GBP | 1 | median of GBP countries | en-GB | £4.50 · £9.50 · £9.00 · £10.50 · £9.50 · £8.50 | £17.00 | £12 · £8 · £10 · £6 · £9 · £5 · £6 · £5 |
| JM jm | JMD | 0.545 | World Bank estimate ($11.63 a meal) | en-JM | $500 · $1,100 · $1,000 · $1,200 · $1,100 · $1,000 | $2,000 | $1,400 · $900 · $1,200 · $700 · $1,000 · $600 · $700 · $600 |
| JO jo | JOD | 0.328 | World Bank estimate ($7 a meal) | ar-JO | ١٫٤٠٠ د.أ. · ٣٫٠٠٠ د.أ. · ٣٫٠٠٠ د.أ. · ٣٫٠٠٠ د.أ. · ٣٫٠٠٠ د.أ. · ٢٫٥٠٠ د.أ. | ٥٫٠٠٠ د.أ. | ٤ د.أ. · ٢ د.أ. · ٣ د.أ. · ٢ د.أ. · ٣ د.أ. · ٢ د.أ. · ٢ د.أ. · ٢ د.أ. |
| JP jp | JPY | 0.295 | Numbeo ($6.29 a meal) | ja-JP | ¥300 · ¥600 · ¥550 · ¥650 · ¥600 · ¥550 | ¥1,100 | ¥750 · ¥500 · ¥650 · ¥400 · ¥550 · ¥300 · ¥400 · ¥300 |
| KE ke | KES | 0.236 | World Bank estimate ($5.03 a meal) | en-KE (page not served: switched off) | Ksh 180 · Ksh 400 · Ksh 350 · Ksh 450 · Ksh 400 · Ksh 350 | Ksh 700 | Ksh 500 · Ksh 350 · Ksh 400 · Ksh 250 · Ksh 350 · Ksh 200 · Ksh 250 · Ksh 200 |
| KG kg | KGS | 0.233 | World Bank estimate ($4.97 a meal) | ru-KZ | 120 KGS · 250 KGS · 240 KGS · 300 KGS · 250 KGS · 230 KGS | 460 KGS | 350 KGS · 220 KGS · 250 KGS · 160 KGS · 240 KGS · 140 KGS · 160 KGS · 140 KGS |
| KH kh | KHR | 0.141 | Numbeo ($3 a meal) | km-KH | 3,500៛ · 7,500៛ · 7,000៛ · 8,000៛ · 7,500៛ · 6,500៛ | 13,000៛ | 9,000៛ · 6,000៛ · 7,500៛ · 4,500៛ · 7,000៛ · 4,000៛ · 4,500៛ · 4,000៛ |
| KI ki | AUD | 0.609 | World Bank estimate ($12.99 a meal) | en-AU | $5.50 · $11.00 · $11.00 · $12.00 · $11.00 · $10.00 | $20.00 | $14 · $9 · $12 · $7 · $11 · $6 · $7 · $6 |
| KM km | KMF | 0.4 | World Bank estimate ($8.54 a meal) | fr-SN | 1 100 KMF · 2 200 KMF · 2 100 KMF · 2 500 KMF · 2 200 KMF · 2 000 KMF | 4 000 KMF | 3 000 KMF · 1 900 KMF · 2 400 KMF · 1 400 KMF · 2 100 KMF · 1 200 KMF · 1 400 KMF · 1 200 KMF |
| KN kn | XCD | 0.658 | World Bank estimate ($14.04 a meal) | en-JM | EC$11 · EC$22 · EC$21 · EC$25 · EC$22 · EC$20 | EC$40 | EC$30 · EC$19 · EC$24 · EC$14 · EC$21 · EC$12 · EC$14 · EC$12 |
| KR kr | KRW | 0.351 | Numbeo ($7.49 a meal) | ko-KR | ₩3,000 · ₩6,000 · ₩5,500 · ₩6,500 · ₩6,000 · ₩5,500 | ₩11,000 | ₩7,500 · ₩5,000 · ₩6,000 · ₩3,500 · ₩5,500 · ₩3,000 · ₩3,500 · ₩3,000 |
| KW kw | KWD | 0.507 | World Bank estimate ($10.81 a meal) | ar-KW | ٠٫٩٥٠ د.ك. · ٢٫٠٠٠ د.ك. · ١٫٩٠٠ د.ك. · ٢٫٢٠٠ د.ك. · ٢٫٠٠٠ د.ك. · ١٫٨٠٠ د.ك. | ٣٫٦٠٠ د.ك. | ٣ د.ك. · ٢ د.ك. · ٢ د.ك. · ١ د.ك. · ٢ د.ك. · ١ د.ك. · ١ د.ك. · ١ د.ك. |
| KY ky | KYD | 1.4 | Numbeo ($29.87 a meal) | en-JM | KYD 7 · KYD 15 · KYD 14 · KYD 16 · KYD 15 · KYD 13 | KYD 26 | KYD 19 · KYD 12 · KYD 16 · KYD 9 · KYD 14 · KYD 8 · KYD 9 · KYD 8 |
| KZ kz | KZT | 0.231 | World Bank estimate ($4.92 a meal) | kk-KZ | 600 ₸ · 1 300 ₸ · 1 200 ₸ · 1 400 ₸ · 1 300 ₸ · 1 200 ₸ | 2 400 ₸ | 1 600 ₸ · 1 100 ₸ · 1 400 ₸ · 800 ₸ · 1 200 ₸ · 700 ₸ · 800 ₸ · 700 ₸ |
| LA la | LAK | 0.131 | World Bank estimate ($2.79 a meal) | lo-LA | ₭18.000 · ₭35.000 · ₭35.000 · ₭40.000 · ₭35.000 · ₭35.000 | ₭70.000 | ₭45.000 · ₭30.000 · ₭40.000 · ₭23.000 · ₭35.000 · ₭20.000 · ₭23.000 · ₭20.000 |
| LC lc | XCD | 0.435 | World Bank estimate ($9.27 a meal) | en-JM | EC$7 · EC$15 · EC$14 · EC$16 · EC$15 · EC$13 | EC$26 | EC$19 · EC$12 · EC$16 · EC$9 · EC$14 · EC$8 · EC$9 · EC$8 |
| LI li | CHF | 1.42 | median of CHF countries | de-LI | CHF 7 · CHF 15 · CHF 14 · CHF 16 · CHF 15 · CHF 13 | CHF 26 | CHF 19 · CHF 13 · CHF 16 · CHF 9 · CHF 14 · CHF 8 · CHF 9 · CHF 8 |
| LK lk | LKR | 0.193 | World Bank estimate ($4.12 a meal) | si-LK | රු. 400 · රු. 800 · රු. 750 · රු. 900 · රු. 800 · රු. 750 | රු. 1,500 | රු. 1,000 · රු. 700 · රු. 850 · රු. 500 · රු. 750 · රු. 450 · රු. 500 · රු. 450 |
| LR lr | LRD | 0.249 | median of Africa | en-GH | LRD 250 · LRD 550 · LRD 500 · LRD 600 · LRD 550 · LRD 500 | LRD 1,000 | LRD 700 · LRD 450 · LRD 550 · LRD 350 · LRD 500 · LRD 300 · LRD 350 · LRD 300 |
| LS ls | LSL | 0.241 | World Bank estimate ($5.14 a meal) | en-ZA | LSL 24 · LSL 50 · LSL 50 · LSL 55 · LSL 50 · LSL 45 | LSL 90 | LSL 65 · LSL 40 · LSL 55 · LSL 30 · LSL 50 · LSL 25 · LSL 30 · LSL 25 |
| LT lt | EUR | 0.628 | Numbeo ($13.39 a meal) | lt-LT | 3,50 € · 7,00 € · 7,00 € · 8,00 € · 7,00 € · 6,50 € | 13,00 € | 9 € · 6 € · 8 € · 5 € · 7 € · 4 € · 5 € · 4 € |
| LU lu | EUR | 1.18 | Numbeo ($25.1 a meal) | fr-LU | 6,50 € · 13,00 € · 13,00 € · 15,00 € · 13,00 € · 12,00 € | 24,00 € | 17 € · 11 € · 14 € · 8 € · 13 € · 7 € · 8 € · 7 € |
| LV lv | EUR | 0.628 | Numbeo ($13.39 a meal) | lv-LV | 3,50 € · 7,00 € · 7,00 € · 8,00 € · 7,00 € · 6,50 € | 13,00 € | 9 € · 6 € · 8 € · 5 € · 7 € · 4 € · 5 € · 4 € |
| MA ma | MAD | 0.325 | World Bank estimate ($6.93 a meal) | fr-MA | 19 MAD · 40 MAD · 40 MAD · 45 MAD · 40 MAD · 35 MAD | 70 MAD | 50 MAD · 35 MAD · 40 MAD · 25 MAD · 40 MAD · 21 MAD · 25 MAD · 21 MAD |
| MC mc | EUR | 0.784 | median of EUR countries | fr-MC | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| MD md | MDL | 0.337 | World Bank estimate ($7.18 a meal) | ro-RO | 35 MDL · 75 MDL · 75 MDL · 85 MDL · 75 MDL · 70 MDL | 140 MDL | 95 MDL · 65 MDL · 80 MDL · 50 MDL · 75 MDL · 40 MDL · 50 MDL · 40 MDL |
| ME me | EUR | 0.321 | World Bank estimate ($6.85 a meal) | sr-RS | 1,70 € · 3,50 € · 3,50 € · 4,00 € · 3,50 € · 3,50 € | 7,00 € | 5 € · 3 € · 4 € · 2 € · 3 € · 2 € · 2 € · 2 € |
| MF mf | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| MG mg | MGA | 0.206 | World Bank estimate ($4.4 a meal) | fr-SN | 5 500 MGA · 12 000 MGA · 11 000 MGA · 13 000 MGA · 12 000 MGA · 11 000 MGA | 22 000 MGA | 15 000 MGA · 10 000 MGA · 13 000 MGA · 7 500 MGA · 11 000 MGA · 6 500 MGA · 7 500 MGA · 6 500 MGA |
| MH mh | USD | 1.05 | World Bank estimate ($22.36 a meal) | en-US | $6.50 · $13.00 · $13.00 · $15.00 · $13.00 · $12.00 | $24.00 | $17 · $11 · $14 · $8 · $13 · $7 · $8 · $7 |
| MK mk | MKD | 0.275 | World Bank estimate ($5.86 a meal) | mk-MK | 90 ден. · 190 ден. · 180 ден. · 210 ден. · 190 ден. · 170 ден. | 340 ден. | 240 ден. · 160 ден. · 200 ден. · 120 ден. · 180 ден. · 100 ден. · 120 ден. · 100 ден. |
| MN mn | MNT | 0.241 | World Bank estimate ($5.14 a meal) | mn-MN | ₮ 5,000 · ₮ 11,000 · ₮ 10,000 · ₮ 12,000 · ₮ 11,000 · ₮ 10,000 | ₮ 20,000 | ₮ 14,000 · ₮ 9,000 · ₮ 12,000 · ₮ 7,000 · ₮ 10,000 · ₮ 6,000 · ₮ 7,000 · ₮ 6,000 |
| MO mo | MOP | 0.483 | World Bank estimate ($10.31 a meal) | zh-HK | MOP 23 · MOP 50 · MOP 45 · MOP 55 · MOP 50 · MOP 45 | MOP 90 | MOP 60 · MOP 40 · MOP 50 · MOP 30 · MOP 45 · MOP 25 · MOP 30 · MOP 25 |
| MP mp | USD | 0.926 | median of USD countries | en-US | $5.50 · $12.00 · $11.00 · $13.00 · $12.00 · $10.00 | $20.00 | $15 · $10 · $12 · $7 · $11 · $6 · $7 · $6 |
| MQ mq | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| MR mr | MRU | 0.206 | World Bank estimate ($4.39 a meal) | ar-AE | 50 أ.م. · 110 أ.م. · 100 أ.م. · 120 أ.م. · 110 أ.م. · 95 أ.م. | 190 أ.م. | 130 أ.م. · 90 أ.م. · 110 أ.م. · 65 أ.م. · 100 أ.م. · 55 أ.م. · 65 أ.م. · 55 أ.م. |
| MS ms | XCD | 0.5 | median of XCD countries | en-JM | EC$8 · EC$17 · EC$16 · EC$19 · EC$17 · EC$15 | EC$30 | EC$22 · EC$14 · EC$18 · EC$11 · EC$16 · EC$9 · EC$11 · EC$9 |
| MT mt | EUR | 0.627 | World Bank estimate ($13.38 a meal) | en-MT | €3.50 · €7.00 · €7.00 · €8.00 · €7.00 · €6.50 | €13.00 | €9 · €6 · €8 · €5 · €7 · €4 · €5 · €4 |
| MU mu | MUR | 0.287 | World Bank estimate ($6.12 a meal) | en-KE | MUR 80 · MUR 170 · MUR 160 · MUR 190 · MUR 170 · MUR 150 | MUR 300 | MUR 220 · MUR 140 · MUR 180 · MUR 110 · MUR 160 · MUR 90 · MUR 110 · MUR 90 |
| MV mv | MVR | 0.431 | World Bank estimate ($9.2 a meal) | en-GB | MVR 40 · MVR 85 · MVR 80 · MVR 95 · MVR 85 · MVR 75 | MVR 150 | MVR 110 · MVR 70 · MVR 90 · MVR 55 · MVR 80 · MVR 45 · MVR 55 · MVR 45 |
| MW mw | MWK | 0.245 | World Bank estimate ($5.22 a meal) | en-KE | MWK 2,500 · MWK 5,500 · MWK 5,000 · MWK 6,000 · MWK 5,500 · MWK 5,000 | MWK 10,000 | MWK 7,000 · MWK 4,500 · MWK 5,500 · MWK 3,500 · MWK 5,000 · MWK 3,000 · MWK 3,500 · MWK 3,000 |
| MX mx | MXN | 0.504 | Numbeo ($10.76 a meal) | es-MX (page not served: switched off) | $55 · $120 · $110 · $130 · $120 · $110 | $220 | $150 · $100 · $120 · $75 · $110 · $60 · $75 · $60 |
| MY my | MYR | 0.173 | Numbeo ($3.68 a meal) | ms-MY | RM4.00 · RM9.00 · RM8.50 · RM10.00 · RM9.00 · RM8.00 | RM16.00 | RM11 · RM7 · RM9 · RM6 · RM8 · RM5 · RM6 · RM5 |
| MZ mz | MZN | 0.286 | World Bank estimate ($6.09 a meal) | pt-MZ | 110 MTn · 230 MTn · 220 MTn · 250 MTn · 230 MTn · 210 MTn | 420 MTn | 300 MTn · 190 MTn · 240 MTn · 150 MTn · 220 MTn · 120 MTn · 150 MTn · 120 MTn |
| NA na | NAD | 0.31 | World Bank estimate ($6.61 a meal) | en-ZA | NAD 30 · NAD 65 · NAD 60 · NAD 70 · NAD 65 · NAD 60 | NAD 120 | NAD 80 · NAD 55 · NAD 70 · NAD 40 · NAD 60 · NAD 35 · NAD 40 · NAD 35 |
| NC nc | XPF | 0.237 | median of Asia Pacific | fr-FR | 150 FCFP · 300 FCFP · 300 FCFP · 350 FCFP · 300 FCFP · 300 FCFP | 600 FCFP | 400 FCFP · 250 FCFP · 350 FCFP · 200 FCFP · 300 FCFP · 170 FCFP · 200 FCFP · 170 FCFP |
| NE ne | XOF | 0.256 | World Bank estimate ($5.45 a meal) | fr-SN | 900 F CFA · 1 900 F CFA · 1 800 F CFA · 2 100 F CFA · 1 900 F CFA · 1 700 F CFA | 3 400 F CFA | 2 400 F CFA · 1 600 F CFA · 2 000 F CFA · 1 200 F CFA · 1 800 F CFA · 1 000 F CFA · 1 200 F CFA · 1 000 F CFA |
| NF nf | AUD | 0.885 | median of AUD countries | en-AU | $7.50 · $16.00 · $15.00 · $18.00 · $16.00 · $15.00 | $30.00 | $21 · $14 · $17 · $10 · $15 · $9 · $10 · $9 |
| NG ng | NGN | 0.0586 | World Bank estimate ($1.25 a meal) | en-NG | ₦450 · ₦1,000 · ₦950 · ₦1,100 · ₦1,000 · ₦900 | ₦1,800 | ₦1,300 · ₦850 · ₦1,000 · ₦650 · ₦950 · ₦500 · ₦650 · ₦500 |
| NI ni | NIO | 0.241 | World Bank estimate ($5.14 a meal) | es-NI | C$55 · C$110 · C$110 · C$120 · C$110 · C$100 | C$200 | C$140 · C$95 · C$120 · C$70 · C$110 · C$60 · C$70 · C$60 |
| NL nl | EUR | 1.05 | Numbeo ($22.31 a meal) | nl-NL | € 5,50 · € 12,00 · € 11,00 · € 13,00 · € 12,00 · € 11,00 | € 22,00 | € 15 · € 10 · € 13 · € 8 · € 11 · € 6 · € 8 · € 6 |
| NO no | NOK | 1.07 | Numbeo ($22.89 a meal) | nb-NO | 60 kr · 130 kr · 120 kr · 140 kr · 130 kr · 120 kr | 240 kr | 160 kr · 110 kr · 140 kr · 80 kr · 120 kr · 70 kr · 80 kr · 70 kr |
| NP np | NPR | 0.148 | World Bank estimate ($3.15 a meal) | ne-NP | नेरू १३० · नेरू ३०० · नेरू २५० · नेरू ३०० · नेरू ३०० · नेरू २५० | नेरू ५०० | नेरू ३५० · नेरू २४० · नेरू ३०० · नेरू १८० · नेरू २५० · नेरू १५० · नेरू १८० · नेरू १५० |
| NR nr | AUD | 1.18 | World Bank estimate ($25.11 a meal) | en-AU | $10 · $22 · $21 · $24 · $22 · $19 | $38 | $25 · $18 · $23 · $14 · $21 · $11 · $14 · $11 |
| NU nu | NZD | 0.656 | median of NZD countries | en-NZ | $7 · $15 · $14 · $16 · $15 · $13 | $26 | $19 · $13 · $16 · $9 · $14 · $8 · $9 · $8 |
| NZ nz | NZD | 0.656 | Numbeo ($14 a meal) | en-NZ | $7 · $15 · $14 · $16 · $15 · $13 | $26 | $19 · $13 · $16 · $9 · $14 · $8 · $9 · $8 |
| OM om | OMR | 0.383 | World Bank estimate ($8.18 a meal) | ar-OM | ٠٫٩٠٠ ر.ع. · ١٫٩٠٠ ر.ع. · ١٫٨٠٠ ر.ع. · ٢٫١٠٠ ر.ع. · ١٫٩٠٠ ر.ع. · ١٫٧٠٠ ر.ع. | ٣٫٤٠٠ ر.ع. | ٢ ر.ع. · ٢ ر.ع. · ٢ ر.ع. · ١ ر.ع. · ٢ ر.ع. · ١ ر.ع. · ١ ر.ع. · ١ ر.ع. |
| PA pa | PAB | 0.359 | World Bank estimate ($7.66 a meal) | es-PA | B/. 2.10 · B/. 4.50 · B/. 4.50 · B/. 5.00 · B/. 4.50 · B/. 4.00 | B/. 8.00 | B/. 6 · B/. 4 · B/. 5 · B/. 3 · B/. 4 · B/. 2 · B/. 3 · B/. 2 |
| PE pe | PEN | 0.165 | Numbeo ($3.51 a meal) | es-PE | S/ 3.50 · S/ 7.00 · S/ 7.00 · S/ 8.00 · S/ 7.00 · S/ 6.50 | S/ 13.00 | S/ 9 · S/ 6 · S/ 8 · S/ 5 · S/ 7 · S/ 4 · S/ 5 · S/ 4 |
| PF pf | XPF | 0.237 | median of Asia Pacific | fr-FR | 150 FCFP · 300 FCFP · 300 FCFP · 350 FCFP · 300 FCFP · 300 FCFP | 600 FCFP | 400 FCFP · 250 FCFP · 350 FCFP · 200 FCFP · 300 FCFP · 170 FCFP · 200 FCFP · 170 FCFP |
| PG pg | PGK | 0.516 | World Bank estimate ($11 a meal) | en-AU | PGK 14 · PGK 30 · PGK 30 · PGK 35 · PGK 30 · PGK 25 | PGK 50 | PGK 35 · PGK 25 · PGK 30 · PGK 19 · PGK 30 · PGK 15 · PGK 19 · PGK 15 |
| PH ph | PHP | 0.231 | World Bank estimate ($4.92 a meal) | en-PH (page not served: switched off) | ₱85 · ₱180 · ₱170 · ₱200 · ₱180 · ₱170 | ₱340 | ₱230 · ₱160 · ₱190 · ₱120 · ₱170 · ₱95 · ₱120 · ₱95 |
| PK pk | PKR | 0.146 | World Bank estimate ($3.11 a meal) | en-GB | PKR 240 · PKR 500 · PKR 500 · PKR 550 · PKR 500 · PKR 450 | PKR 900 | PKR 650 · PKR 450 · PKR 550 · PKR 300 · PKR 500 · PKR 250 · PKR 300 · PKR 250 |
| PL pl | PLN | 0.475 | Numbeo ($10.14 a meal) | pl-PL | 11 zł · 24 zł · 23 zł · 25 zł · 24 zł · 21 zł | 42 zł | 30 zł · 20 zł · 25 zł · 15 zł · 23 zł · 13 zł · 15 zł · 13 zł |
| PM pm | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| PN pn | NZD | 0.656 | median of NZD countries | en-NZ | $7 · $15 · $14 · $16 · $15 · $13 | $26 | $19 · $13 · $16 · $9 · $14 · $8 · $9 · $8 |
| PR pr | USD | 0.79 | World Bank estimate ($16.85 a meal) | es-MX | USD 4.50 · USD 10.00 · USD 9.50 · USD 11.00 · USD 10.00 · USD 9.00 | USD 18.00 | USD 13 · USD 8 · USD 10 · USD 6 · USD 9 · USD 5 · USD 6 · USD 5 |
| PT pt | EUR | 0.628 | Numbeo ($13.39 a meal) | pt-PT | 3,50 € · 7,00 € · 7,00 € · 8,00 € · 7,00 € · 6,50 € | 13,00 € | 9 € · 6 € · 8 € · 5 € · 7 € · 4 € · 5 € · 4 € |
| PW pw | USD | 0.893 | World Bank estimate ($19.05 a meal) | en-US | $5.50 · $11.00 · $11.00 · $12.00 · $11.00 · $10.00 | $20.00 | $14 · $9 · $12 · $7 · $11 · $6 · $7 · $6 |
| PY py | PYG | 0.248 | World Bank estimate ($5.28 a meal) | es-PY | Gs. 9.000 · Gs. 19.000 · Gs. 18.000 · Gs. 21.000 · Gs. 19.000 · Gs. 17.000 | Gs. 34.000 | Gs. 25.000 · Gs. 16.000 · Gs. 20.000 · Gs. 12.000 · Gs. 18.000 · Gs. 10.000 · Gs. 12.000 · Gs. 10.000 |
| QA qa | QAR | 0.495 | World Bank estimate ($10.55 a meal) | ar-QA | ١١ ر.ق. · ٢٣ ر.ق. · ٢٢ ر.ق. · ٢٥ ر.ق. · ٢٣ ر.ق. · ٢٠ ر.ق. | ٤٠ ر.ق. | ٣٠ ر.ق. · ١٩ ر.ق. · ٢٤ ر.ق. · ١٤ ر.ق. · ٢٢ ر.ق. · ١٢ ر.ق. · ١٤ ر.ق. · ١٢ ر.ق. |
| RE re | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| RO ro | RON | 0.489 | Numbeo ($10.44 a meal) | ro-RO | 14 lei · 30 lei · 30 lei · 35 lei · 30 lei · 25 lei | 50 lei | 35 lei · 25 lei · 30 lei · 19 lei · 30 lei · 16 lei · 19 lei · 16 lei |
| RS rs | RSD | 0.444 | Numbeo ($9.48 a meal) | sr-RS | 300 RSD · 600 RSD · 550 RSD · 650 RSD · 600 RSD · 550 RSD | 1.100 RSD | 750 RSD · 500 RSD · 600 RSD · 350 RSD · 550 RSD · 300 RSD · 350 RSD · 300 RSD |
| SA sa | SAR | 0.379 | World Bank estimate ($8.09 a meal) | ar-SA | ٨٫٥٠ ر.س. · ١٨٫٠٠ ر.س. · ١٧٫٠٠ ر.س. · ٢٠٫٠٠ ر.س. · ١٨٫٠٠ ر.س. · ١٦٫٠٠ ر.س. | ٣٢٫٠٠ ر.س. | ٢٣ ر.س. · ١٥ ر.س. · ١٩ ر.س. · ١١ ر.س. · ١٧ ر.س. · ٩ ر.س. · ١١ ر.س. · ٩ ر.س. |
| SB sb | SBD | 0.746 | World Bank estimate ($15.92 a meal) | en-AU | SBD 35 · SBD 75 · SBD 70 · SBD 85 · SBD 75 · SBD 65 | SBD 130 | SBD 95 · SBD 65 · SBD 80 · SBD 45 · SBD 70 · SBD 40 · SBD 45 · SBD 40 |
| SC sc | SCR | 0.469 | World Bank estimate ($10.01 a meal) | en-KE | SCR 40 · SCR 85 · SCR 80 · SCR 95 · SCR 85 · SCR 75 | SCR 150 | SCR 110 · SCR 70 · SCR 90 · SCR 55 · SCR 80 · SCR 45 · SCR 55 · SCR 45 |
| SE se | SEK | 0.697 | Numbeo ($14.87 a meal) | sv-SE | 40 kr · 90 kr · 85 kr · 95 kr · 90 kr · 80 kr | 160 kr | 110 kr · 75 kr · 90 kr · 55 kr · 85 kr · 45 kr · 55 kr · 45 kr |
| SG sg | SGD | 0.549 | Numbeo ($11.7 a meal) | en-SG | $4.00 · $9.00 · $8.50 · $10.00 · $9.00 · $8.00 | $16.00 | $11 · $7 · $9 · $6 · $8 · $5 · $6 · $5 |
| SH sh | SHP | 0.249 | median of Africa | en-GB | SHP 1.10 · SHP 2.40 · SHP 2.20 · SHP 2.50 · SHP 2.40 · SHP 2.10 | SHP 4.20 | SHP 3 · SHP 2 · SHP 2 · SHP 1 · SHP 2 · SHP 1 · SHP 1 · SHP 1 |
| SI si | EUR | 0.628 | Numbeo ($13.39 a meal) | sl-SI | 3,50 € · 7,00 € · 7,00 € · 8,00 € · 7,00 € · 6,50 € | 13,00 € | 9 € · 6 € · 8 € · 5 € · 7 € · 4 € · 5 € · 4 € |
| SJ sj | NOK | 1.07 | median of NOK countries | nb-NO | 60 kr · 130 kr · 120 kr · 140 kr · 130 kr · 120 kr | 240 kr | 160 kr · 110 kr · 140 kr · 80 kr · 120 kr · 70 kr · 80 kr · 70 kr |
| SK sk | EUR | 0.418 | Numbeo ($8.92 a meal) | sk-SK | 2,30 € · 5,00 € · 4,50 € · 5,50 € · 5,00 € · 4,50 € | 9,00 € | 6 € · 4 € · 5 € · 3 € · 5 € · 3 € · 3 € · 3 € |
| SL sl | SLE | 0.132 | World Bank estimate ($2.81 a meal) | en-GH | SLE 18 · SLE 40 · SLE 35 · SLE 40 · SLE 40 · SLE 35 | SLE 70 | SLE 50 · SLE 30 · SLE 40 · SLE 24 · SLE 35 · SLE 20 · SLE 24 · SLE 20 |
| SM sm | EUR | 0.763 | World Bank estimate ($16.27 a meal) | it-IT | 4,00 € · 8,50 € · 8,00 € · 9,50 € · 8,50 € · 8,00 € | 16,00 € | 11 € · 7 € · 9 € · 5 € · 8 € · 5 € · 5 € · 5 € |
| SN sn | XOF | 0.257 | World Bank estimate ($5.49 a meal) | fr-SN | 900 F CFA · 1 900 F CFA · 1 800 F CFA · 2 100 F CFA · 1 900 F CFA · 1 700 F CFA | 3 400 F CFA | 2 400 F CFA · 1 600 F CFA · 2 000 F CFA · 1 200 F CFA · 1 800 F CFA · 1 000 F CFA · 1 200 F CFA · 1 000 F CFA |
| SR sr | SRD | 0.211 | World Bank estimate ($4.51 a meal) | nl-NL | SRD 50 · SRD 100 · SRD 95 · SRD 110 · SRD 100 · SRD 90 | SRD 180 | SRD 130 · SRD 85 · SRD 110 · SRD 65 · SRD 95 · SRD 55 · SRD 65 · SRD 55 |
| ST st | STN | 0.593 | World Bank estimate ($12.64 a meal) | pt-AO | 80 STN · 170 STN · 160 STN · 180 STN · 170 STN · 150 STN | 300 STN | 210 STN · 140 STN · 170 STN · 100 STN · 160 STN · 85 STN · 100 STN · 85 STN |
| SV sv | USD | 0.312 | World Bank estimate ($6.66 a meal) | es-SV | $1.90 · $4.00 · $3.50 · $4.50 · $4.00 · $3.50 | $7.00 | $5 · $3 · $4 · $2 · $4 · $2 · $2 · $2 |
| SX sx | XCG | 0.764 | World Bank estimate ($16.3 a meal) | en-JM | Cg. 8 · Cg. 17 · Cg. 16 · Cg. 19 · Cg. 17 · Cg. 15 | Cg. 30 | Cg. 22 · Cg. 15 · Cg. 18 · Cg. 11 · Cg. 16 · Cg. 9 · Cg. 11 · Cg. 9 |
| SZ sz | SZL | 0.227 | World Bank estimate ($4.84 a meal) | en-ZA | SZL 23 · SZL 50 · SZL 45 · SZL 55 · SZL 50 · SZL 45 | SZL 90 | SZL 60 · SZL 40 · SZL 50 · SZL 30 · SZL 45 · SZL 25 · SZL 30 · SZL 25 |
| TC tc | USD | 1.11 | World Bank estimate ($23.73 a meal) | en-JM | US$6.50 · US$14.00 · US$13.00 · US$15.00 · US$14.00 · US$13.00 | US$26.00 | US$18 · US$12 · US$15 · US$9 · US$13 · US$7 · US$9 · US$7 |
| TD td | XAF | 0.398 | Numbeo ($8.5 a meal) | fr-SN | 1 400 FCFA · 3 000 FCFA · 3 000 FCFA · 3 500 FCFA · 3 000 FCFA · 2 500 FCFA | 5 000 FCFA | 3 500 FCFA · 2 500 FCFA · 3 000 FCFA · 1 900 FCFA · 3 000 FCFA · 1 600 FCFA · 1 900 FCFA · 1 600 FCFA |
| TG tg | XOF | 0.238 | World Bank estimate ($5.08 a meal) | fr-SN | 850 F CFA · 1 800 F CFA · 1 700 F CFA · 2 000 F CFA · 1 800 F CFA · 1 600 F CFA | 3 200 F CFA | 2 200 F CFA · 1 500 F CFA · 1 900 F CFA · 1 100 F CFA · 1 700 F CFA · 950 F CFA · 1 100 F CFA · 950 F CFA |
| TH th | THB | 0.206 | World Bank estimate ($4.4 a meal) | th-TH | ฿40 · ฿90 · ฿85 · ฿95 · ฿90 · ฿80 | ฿160 | ฿110 · ฿75 · ฿90 · ฿55 · ฿85 · ฿45 · ฿55 · ฿45 |
| TJ tj | TJS | 0.177 | World Bank estimate ($3.78 a meal) | en-GB | TJS 10 · TJS 21 · TJS 20 · TJS 23 · TJS 21 · TJS 18 | TJS 36 | TJS 25 · TJS 17 · TJS 22 · TJS 13 · TJS 20 · TJS 11 · TJS 13 · TJS 11 |
| TK tk | NZD | 0.656 | median of NZD countries | en-NZ | $7 · $15 · $14 · $16 · $15 · $13 | $26 | $19 · $13 · $16 · $9 · $14 · $8 · $9 · $8 |
| TL tl | USD | 0.18 | World Bank estimate ($3.83 a meal) | pt-PT | 1,10 US$ · 2,30 US$ · 2,20 US$ · 2,50 US$ · 2,30 US$ · 2,00 US$ | 4,00 US$ | 3 US$ · 2 US$ · 2 US$ · 1 US$ · 2 US$ · 1 US$ · 1 US$ · 1 US$ |
| TM tm | TMT | 0.237 | median of Asia Pacific | en-GB | TMT 5.00 · TMT 10.00 · TMT 10.00 · TMT 12.00 · TMT 10.00 · TMT 9.50 | TMT 19.00 | TMT 13 · TMT 9 · TMT 11 · TMT 7 · TMT 10 · TMT 6 · TMT 7 · TMT 6 |
| TN tn | TND | 0.205 | World Bank estimate ($4.37 a meal) | fr-TN | 3,500 DT · 8,000 DT · 7,500 DT · 8,500 DT · 8,000 DT · 7,000 DT | 14,000 DT | 10 DT · 7 DT · 8 DT · 5 DT · 7 DT · 4 DT · 5 DT · 4 DT |
| TO to | TOP | 0.749 | World Bank estimate ($15.97 a meal) | en-AU | TOP 11 · TOP 23 · TOP 21 · TOP 25 · TOP 23 · TOP 20 | TOP 40 | TOP 30 · TOP 19 · TOP 24 · TOP 14 · TOP 21 · TOP 12 · TOP 14 · TOP 12 |
| TR tr | TRY | 0.466 | Numbeo ($9.95 a meal) | tr-TR | ₺140 · ₺300 · ₺300 · ₺350 · ₺300 · ₺250 | ₺500 | ₺350 · ₺250 · ₺300 · ₺190 · ₺300 · ₺160 · ₺190 · ₺160 |
| TT tt | TTD | 0.43 | World Bank estimate ($9.18 a meal) | en-TT | $18 · $40 · $35 · $40 · $40 · $35 | $70 | $50 · $30 · $40 · $24 · $35 · $20 · $24 · $20 |
| TV tv | AUD | 0.964 | World Bank estimate ($20.57 a meal) | en-AU | $8.50 · $18.00 · $17.00 · $20.00 · $18.00 · $16.00 | $32.00 | $22 · $15 · $19 · $11 · $17 · $9 · $11 · $9 |
| TW tw | TWD | 0.214 | Numbeo ($4.57 a meal) | zh-TW | $40 · $90 · $85 · $100 · $90 · $80 | $160 | $110 · $75 · $95 · $55 · $85 · $45 · $55 · $45 |
| TZ tz | TZS | 0.183 | World Bank estimate ($3.9 a meal) | sw-TZ | TSh 3,000 · TSh 6,000 · TSh 6,000 · TSh 6,500 · TSh 6,000 · TSh 5,500 | TSh 11,000 | TSh 7,500 · TSh 5,000 · TSh 6,500 · TSh 4,000 · TSh 6,000 · TSh 3,000 · TSh 4,000 · TSh 3,000 |
| UA ua | UAH | 0.371 | Numbeo ($7.91 a meal) | uk-UA | 100 ₴ · 210 ₴ · 200 ₴ · 240 ₴ · 210 ₴ · 190 ₴ | 380 ₴ | 250 ₴ · 180 ₴ · 220 ₴ · 130 ₴ · 200 ₴ · 110 ₴ · 130 ₴ · 110 ₴ |
| UG ug | UGX | 0.252 | World Bank estimate ($5.38 a meal) | en-KE | UGX 6,000 · UGX 13,000 · UGX 12,000 · UGX 14,000 · UGX 13,000 · UGX 11,000 | UGX 22,000 | UGX 16,000 · UGX 11,000 · UGX 13,000 · UGX 8,000 · UGX 12,000 · UGX 6,500 · UGX 8,000 · UGX 6,500 |
| US us | USD | 0.938 | Numbeo ($20 a meal) | en-US | $5.50 · $12.00 · $11.00 · $13.00 · $12.00 · $11.00 | $22.00 | $15 · $10 · $12 · $7 · $11 · $6 · $7 · $6 |
| UY uy | UYU | 0.62 | World Bank estimate ($13.23 a meal) | es-UY | $ 150 · $ 300 · $ 300 · $ 350 · $ 300 · $ 300 | $ 600 | $ 400 · $ 250 · $ 350 · $ 200 · $ 300 · $ 170 · $ 200 · $ 170 |
| UZ uz | UZS | 0.192 | World Bank estimate ($4.09 a meal) | uz-UZ | 14 000 soʻm · 30 000 soʻm · 25 000 soʻm · 30 000 soʻm · 30 000 soʻm · 25 000 soʻm | 50 000 soʻm | 35 000 soʻm · 24 000 soʻm · 30 000 soʻm · 18 000 soʻm · 25 000 soʻm · 15 000 soʻm · 18 000 soʻm · 15 000 soʻm |
| VA va | EUR | 0.784 | median of EUR countries | it-IT | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| VC vc | XCD | 0.48 | World Bank estimate ($10.24 a meal) | en-JM | EC$8 · EC$16 · EC$16 · EC$18 · EC$16 · EC$15 | EC$30 | EC$21 · EC$14 · EC$17 · EC$10 · EC$16 · EC$9 · EC$10 · EC$9 |
| VG vg | USD | 0.914 | Numbeo ($19.5 a meal) | en-JM | US$5.50 · US$12.00 · US$11.00 · US$13.00 · US$12.00 · US$10.00 | US$20.00 | US$15 · US$10 · US$12 · US$7 · US$11 · US$6 · US$7 · US$6 |
| VI vi | USD | 0.959 | World Bank estimate ($20.45 a meal) | en-US | $5.50 · $12.00 · $11.00 · $13.00 · $12.00 · $11.00 | $22.00 | $15 · $10 · $13 · $8 · $11 · $6 · $8 · $6 |
| VN vn | VND | 0.0914 | Numbeo ($1.95 a meal) | vi-VN (page not served: switched off) | 14.000 ₫ · 30.000 ₫ · 30.000 ₫ · 35.000 ₫ · 30.000 ₫ · 25.000 ₫ | 50.000 ₫ | 35.000 ₫ · 25.000 ₫ · 30.000 ₫ · 19.000 ₫ · 30.000 ₫ · 16.000 ₫ · 19.000 ₫ · 16.000 ₫ |
| VU vu | VUV | 0.962 | World Bank estimate ($20.53 a meal) | en-AU | VUV 700 · VUV 1,500 · VUV 1,400 · VUV 1,600 · VUV 1,500 · VUV 1,300 | VUV 2,600 | VUV 1,800 · VUV 1,200 · VUV 1,500 · VUV 900 · VUV 1,400 · VUV 750 · VUV 900 · VUV 750 |
| WF wf | XPF | 0.237 | median of Asia Pacific | fr-FR | 150 FCFP · 300 FCFP · 300 FCFP · 350 FCFP · 300 FCFP · 300 FCFP | 600 FCFP | 400 FCFP · 250 FCFP · 350 FCFP · 200 FCFP · 300 FCFP · 170 FCFP · 200 FCFP · 170 FCFP |
| WS ws | WST | 0.58 | World Bank estimate ($12.37 a meal) | en-AU | WST 9.50 · WST 20.00 · WST 19.00 · WST 22.00 · WST 20.00 · WST 18.00 | WST 36.00 | WST 25 · WST 17 · WST 21 · WST 13 · WST 19 · WST 11 · WST 13 · WST 11 |
| YT yt | EUR | 0.784 | median of EUR countries | fr-FR | 4,00 € · 9,00 € · 8,50 € · 10,00 € · 9,00 € · 8,00 € | 16,00 € | 11 € · 8 € · 9 € · 6 € · 8 € · 5 € · 6 € · 5 € |
| ZA za | ZAR | 0.511 | Numbeo ($10.89 a meal) | en-ZA | R 50 · R 110 · R 100 · R 120 · R 110 · R 95 | R 190 | R 140 · R 90 · R 110 · R 70 · R 100 · R 55 · R 70 · R 55 |
| ZM zm | ZMW | 0.199 | World Bank estimate ($4.24 a meal) | en-KE | ZMW 24 · ZMW 50 · ZMW 50 · ZMW 55 · ZMW 50 · ZMW 45 | ZMW 90 | ZMW 65 · ZMW 45 · ZMW 55 · ZMW 30 · ZMW 50 · ZMW 25 · ZMW 30 · ZMW 25 |
| ZW zw | ZWG | 0.489 | World Bank estimate ($10.43 a meal) | en-ZA | ZWG 80 · ZWG 160 · ZWG 160 · ZWG 180 · ZWG 160 · ZWG 150 | ZWG 300 | ZWG 210 · ZWG 140 · ZWG 170 · ZWG 100 · ZWG 160 · ZWG 85 · ZWG 100 · ZWG 85 |

## 5. What changed

### 5.1 New files
- components/public/landing/**sample-data.ts**: the one source. Holds BASE_GBP, niceRound, `landingSampleFor(country, locale, money)` (prices, formatter, board formatter, names) and the name lists.
- components/public/landing/**sample-price-levels.ts**: generated levels, currencies and rates for all 217 landing countries.
- components/public/landing/**text-fit.ts**: the fit step (§5.4).
- scripts/**landing-local-1-levels.cjs**: the generator. It exits 1 if any landing country lacks a level or a rate.
- scripts/**landing-local-1-screens.cjs**: the new check and the screenshots (§6).

### 5.2 Changed files
- **hero-copy.ts:** `heroCopyFor(locale, sample)`:
  - names, menu prices, order prices, the dish screen and the button all come from the sample;
  - totals are quantity × unit;
  - the default sample is GB, so English output is unchanged apart from the names.
- **chalkboard-copy.ts:** `chalkboardCopyFor(locale, sample)`. Each dish carries its board price and card price.
- **ChalkboardToMenu.tsx:** uses those strings. Before, it formatted the GB figures in the page's currency, which gave ₺12.
- **landing-sections.ts and landing-new-sections.tsx:** build the sample from the page's country, locale and money format.
- **what-it-does-copy.ts:**
  - the time pills go through formatSlot;
  - English month-first countries (US) get Intl dates in the social post.
- **HeroOrderDemo.tsx:** the button's " · price" is its own span, so it can be dropped when it cannot fit (§5.4).
- **HeroIsland.tsx and ChalkboardIsland.tsx:** run the fit, whatever the motion setting.
- **hero.module.css and chalkboard-to-menu.module.css:**
  - the font sizes the fit uses (`--menu-fit`, `--title-fit`, `--add-fit`, `--board-fit`, `--order-fit`, default 1);
  - fixed line heights, so shrinking moves nothing;
  - the two-line rule for a hero menu name.
- **scripts/landing-hero-4-screens.cjs:** the old full names became the new initials.
- **scripts/landing-i18n-2-check.cjs:**
  - the names in its English snapshot;
  - the chalkboard dishes' new boardPrice / cardPrice;
  - exceptions for sample-data.ts (names), sample-price-levels.ts (generated) and the fit's CSS selectors in ChalkboardIsland.tsx.

### 5.3 Not changed
- Dish names (as you asked).
- The phones' 9:41 status-bar clock.
- "5G".
- "Bella Pizza".
- Every message file.
- The live landing.

### 5.4 The fit, needed to keep everything inside its box
The 217-country sweep found text cut with "…" or clipped, in many languages. Most of it predates this round: long dish names, full-width Japanese names, and the long legal "order with obligation to pay" button wordings. Wider local prices (₺350, ¥750, CHF 13, 2 500 F CFA) made it worse.

Renaming dishes was not allowed, so the islands now shrink each piece to fit, in 0.02 steps, down to a floor. Every line height involved is fixed, so nothing moves. Without JavaScript the design size and "…" remain.

| Piece | Smallest size used | Shrunk in |
|---|---|---|
| Hero phone menu: dish name + price | 70 % (Serbian, Bosnian, Swahili) | 115 countries |
| Hero phone title "Order from Bella Pizza" | 64 % (Greek, Cyprus) | 40 |
| Hero "Place order · price" | 72 % (Hungarian) | 81 |
| Chalkboard board rows | 66 % (Mongolian) | 109 |
| Chalkboard phone rows (name, price, Add) | 66 % (Guinea-Bissau, Portuguese) | 127 |
| Chalkboard phone "Confirm order" button | 66 % (Hungarian) | 68 |

Two fallbacks where shrinking alone was not enough:
- **"Place order · price" drops its " · price"** in 65 countries. It is mostly the long legal wording: FR, NL, BE, IT, PL, PT, SE, DK, GR, HU, the francophone African countries and others. The price is shown on the same screen just above.
- **One menu name takes two lines in place of its description:** Swahili "Mkate wa kitunguu saumu" (garlic bread, Tanzania). The two lines take the same height, so nothing moves.

landing-hero-4's layout-shift check (Chromium, uk) still reads 0.

## 6. Checks

**scripts/landing-local-1-screens.cjs** runs on the running dev server.

1. **Static checks:**
   - every landing country has a level, a currency and a rate;
   - every sample price is positive;
   - every name list has 6 distinct names, initials only.
2. **Sweep: every country at 390 and 1512 in Chromium** (reduced motion = the animations' end frames). It fails on:
   - **a £** in the hero, the chalkboard or What it does, unless the country's money is a pound (GBP, GIP, FKP, SHP);
   - **an English sample name** (the English list or the six old full names) on a page whose language does not use the English list;
   - **names or prices that differ from the sample:** hero names not the page language's list, or hero menu prices, order-row prices, board prices or card prices not exactly the sample's;
   - **a wrong total:** a "2 × Margherita" row not exactly twice the Margherita price (digits read in any script, e.g. Bengali and Devanagari);
   - **any overflow, or a wrap where one line is meant,** in the hero's tablet or phone, or the chalkboard's board or phone;
   - **sideways scroll.**
3. **The nine screenshot pages** (GB, US, TR, DE, FR, BR, JP, AE, NL) run again in WebKit.

**Result: 4,343 passed, 0 failed** (docs/landing-local-1/checks.json). It holds every result, every page's prices, names and fit factors, and the not-served list.
- **Not served:** mx, ke, gh, ph, bb, ci, vn. The preview uses the live site's country routing, so a switched-off country is redirected to /uk. Their prices are in §4 and covered by the static checks.
- **Merged runs:** during the full run the dev server's worker restarted itself at 19:16; I did not restart it. 18 pages (as, vi, bd, bt, bn, kh, cx, cc, fj, ck, gu, pf, in, kz, kg, ki, la, mo) were refused and re-run once it was back, all passing; checks.json records the merge. The same restart reloaded the screenshot pages and dropped the hidden dev toolbar, so the nine screenshot pages were re-shot afterwards (also passing).
- **A partial run** (ONLY=…) now merges into checks.json instead of replacing it.

**Other checks:**

| Check | Result |
|---|---|
| landing-hero-4-screens.cjs | 63 / 0 (incl. no layout shift, reduced motion, RTL, pseudo-locale, live /uk pixel-identical) |
| landing-page-14-screens.cjs (newest new-landing check; run into a scratch folder, its docs folder untouched) | 422 / 0 |
| landing-i18n-2-check.cjs --static | 10 / 14 |
| TypeScript (tsc --noEmit) | clean |

**The 4 landing-i18n-2 failures are not from this round.** landing-checks-refresh brought only the landing-page-* scripts up to date. The four failures:
- two key-resolution checks, which hit an INVALID_MESSAGE error in its probe;
- a missing landing-i18n-1 baseline folder in the temp directory;
- the What it does / Ordering English snapshot, changed by landing-page-10.

None mentions the hero or the chalkboard. The one failure this round caused (the fit's CSS selectors read as English) is fixed with an exception.

**Screenshots, docs/landing-local-1/ (72 files):** `<country>-<width>-<engine>-<section>.png`.
- country: uk, us, tr, de, fr, br, jp, ae, nl;
- width: 390, 1512;
- engine: chromium, webkit;
- section: hero, chalkboard.

The decimal-comma countries are de, fr, br and nl (nl has € before the amount). The hero shots show the end frame: the dish screen, the new order on the tablet. Examples: `tr-390-webkit-hero.png`, `jp-1512-chromium-chalkboard.png`, `ae-390-webkit-hero.png`.

## 7. "Bella Pizza" — review

**Where it appears:** twice, both hard-coded and not translated, in Latin script on every page (RTL included, where it sits correctly as a left-to-right island):
- the hero phone ("Order from Bella Pizza", hero-copy.ts);
- the What it does social post (what-it-does-copy.ts).

It is not in any message file. The chalkboard has no truck name: it is the visitor's own menu.

**Reads naturally?** "Bella" is Italian for "beautiful". It reads naturally in the Romance languages and as a plain Italian-style name elsewhere. Meanings I checked:
- **Turkish "bela" = trouble, nuisance** ("başına bela", a pain). The double l and the Italian look make "Bella" read as the Italian word, and Turkish venues use it, so it's a mild risk, not a blocker.
- Albanian "belá" = trouble (from Turkish), same mild note.
- Serbian and Slovene "bela" = white; Indonesian and Malay "bela" = defend; Bengali "bela" = time of day. All harmless.
- No rude or embarrassing reading found in the 114 locales' languages.

**Is it a real chain?** Web research by a sub-agent (18 searches; trade-mark registers not searched) found no chain or national brand named "Bella Pizza" in UK, US, IE, DE, FR, ES, IT, NL, BR, MX, TR, AE, AU or JP. But:
- **France:** a regional "Bella Pizza" pizzeria network in Haute-Savoie and Savoie (bella-pizza.fr), franchising since 2010.
- **Australia:** a real "Bella Pizza" **food truck** in Braddon, Canberra. That is the closest clash: our page shows a food truck of that exact name taking orders.
- **Japan:** a "BELLA PIZZA Napoletana" in Niigata, whose owner started with a kitchen car.
- **Everywhere:** dozens of independent takeaways called Bella Pizza or Pizza Bella (UK: Doncaster, Knottingley, Hessle; DE: Cologne, Mannheim; TR: Kuşadası; and others).
- **UK:** Bella Italia (90–100+ restaurants) is a different name but close in feel.

**One pizza truck everywhere?** Yes, consistent:
- the hero's dishes are all pizzas plus garlic bread;
- What it does says "4 pizzas every 10 minutes";
- the chalkboard's burgers, tacos and dürüm are the visitor's own menu, not Bella Pizza's, and carry no truck name.

Pizza is understood in every market, so the name and the dishes agree.

**Recommendation: change everywhere, to "Forno Lupo".** The page shows a truck taking real-looking orders. The exact name belongs to a real food truck in Canberra and a regional franchise in France, so a visitor could take it as a real customer. Changing costs two strings plus the check scripts' expectations. Localising per country would add translation and checking work for no gain, since an Italian-style name is normal for a pizza truck everywhere.

The three candidates (all Latin script, all readable in every served language):

| Option | Meaning | Real-business findings | Caveat |
|---|---|---|---|
| **Forno Lupo** (recommended) | "Wolf's Oven" | none under this exact name; single US venues use "Lupo" | none found |
| Pizzeria Sole | "Sun" | none as a chain; "Sole" is very common in Italian restaurant names, so many look-alikes | "sole" is also a fish (EN, FR) |
| Piazza Rossa | "Red Square" | one well-reviewed restaurant in Berlin; Rossopomodoro (140 sites) is a near-name | it is the Italian name for Moscow's Red Square |

## 8. Decisions for you (copyable)

Q1. "Bella Pizza" (hero phone + What it does post):
A — keep "Bella Pizza"
B — change everywhere to "Forno Lupo" (recommended)
C — change everywhere to "Pizzeria Sole"
D — change everywhere to "Piazza Rossa"
E — localise per country (not recommended)

Q2. Sample price levels where food trucks cost more than the "inexpensive meal" data suggests:
A — keep the derived levels as they are (JP margherita ¥550, burger ¥750; BR R$ 19 / R$ 25; AE 19 / 25 AED; IN ₹110 / ₹150)
B — override JP 0.6, BR 0.5, AE 0.75, IN 0.2 (recommended). That gives:
  - JP: margherita ¥1,100, burger ¥1,500;
  - BR: R$ 30 / R$ 45;
  - AE: 30 / 45 AED;
  - IN: ₹210 / ₹300.
C — override only Japan (0.6)

Nothing changes for either until you answer. A rename also needs the hero-4, i18n-2 and landing-local-1 expectations updated in the same round (V16.47).

## 9. Notes

- **No contradictions in the brief.** Two points needed a choice:
  - "dish names stay as translated" with "no overflow in any language": solved by fitting (§5.4), not renaming;
  - the brief's example ¥1,200 is above what the data gives: raised as Q2, not forced.
- **Garbled text:** none in the name lists, and none in the 8 screenshots I opened across the runs (of the 72). The sweep confirms the expected names and prices on every page.
- **The seven switched-off countries** (mx, ke, gh, ph, bb, ci, vn) cannot be previewed until they are switched on. Mexico is in your main-markets list.
