# demo-privacy-1 — the Privacy Policy says how a question from the demo is kept (8 December 2026)

Written for Dominic. **Committed on `batch-2` (`c301270d`) and the report; not pushed, not deployed.** No database change. Nothing
else changed.

**The brief:**
- Nothing arrived garbled, and no two instructions contradict each other.
- **One reading to confirm:** "every language the policy is published in" I took as English plus the **54 language bases an
  enabled country uses** — the same set every earlier privacy change has used. The 5 bases no enabled country uses (fil-PH, hi-IN,
  ur-PK, ta-LK, vi-VN) are untouched. They were already behind: they lack demo-kitchen-2's founder line and earlier changes. Say if
  you want them brought up to date; that would be a separate change.

## 1 · The change

**English** (`content/legal/privacy-policy.md`, the demo section), directly after the deletion sentence:

> We delete your demo email, the menu file and the demo itself when the demo expires: 24 hours after you build it, or 14 days if
> you ask us to keep it. **If you send us a question from the demo, we keep it and your email like any contact-form message.** If
> you sign up, …

**54 translations** (`content/legal/<base>/privacy-policy.md`):
- Each has the same sentence in the same place, written with that policy's own words for "contact form", "message" and "email",
  and its own form of address.
- Each paragraph was checked by script to be the old one plus only the new sentence (and its one separating space). Not one other
  character changed.
- Where a language splits the deletion and its "24 hours / 14 days" into two sentences (ja-JP, zh-HK, ko-KR), the new sentence goes
  after both. Chinese and Japanese have no space between sentences.
- Each file's source stamp moved to the new English text's sha256, so nothing reads as stale.
- de-CH and de-LI read de-DE's text written the Swiss way automatically.

**Dates, by the legal-date rule (manual §43):**
- the policy's **Last updated: 8 December 2026** (the translations show it through `{{LAST_UPDATED}}`);
- `lib/legal.ts` `PRIVACY_UPDATED` `'8 December 2026'`;
- `TERMS_VERSION` `'2026-12-08'`, with its history comment. It is only written at signup and nothing compares it, so **nobody
  re-accepts anything**.
- The sitemap's /privacy lastmod follows `PRIVACY_UPDATED`.

**Translator notes worth a glance:**
- **pt-BR** uses "guardamos" (the contact-form paragraph's word) while the paragraph around it says "mantemos".
- **nb-NO:** "oppbevarer" (keep).
- **fi-FI:** "esittelyn kautta" ("through the demo"), so it can't read as "a question about the demo".
- **zh-TW** keeps "Demo" untranslated, as its policy does. **sw-TZ** and **is-IS** use their policies' own words for the demo.
- **th-TH** and **km-KH** separate sentences with spaces, as their paragraphs already do.
- **fr-FR**'s no-break spaces before ":" and ";" are untouched.

## 2 · The drift check, and the harnesses that undo legal edits

- **`scripts/demo-2.cjs` §10** — a new check ties the sentence to the code:
  - the sentence is in the policy, right after the deletion sentence;
  - a demo question is a `contact_messages` row (`app/api/demo/question`);
  - it is deleted by the contact form's 24-month rule (`lib/order-retention.ts`, no demo filter);
  - nothing that deletes a demo touches it (the hourly sweep never deletes from `contact_messages`; `lib/delete-truck.ts` doesn't
    name it).
- **`scripts/_named-demo-privacy-1.cjs`** + `scripts/fixtures/demo-privacy-1-legal-edits.json`:
  - 56 files and 113 pairs (English, `lib/legal.ts`, the 54 translations), generated from the diff and checked to undo to the
    previous text byte for byte;
  - **chained first** by `_named-demo-kitchen-2.cjs` (newest change first). That module's dates now forward to this round's when
    it has landed, as privacy-processors-1's did for demo-kitchen-2;
  - listed under `shared_modules` in `scripts/harnesses.json`.
- **`scripts/tidy-1.cjs`:** the sentence sits inside the paragraph tidy-1 rewrote, so tidy-1 now counts that line with this round
  taken back. Its drift check still reads today's file.

## 3 · Tests

- **`scripts/demo-2.cjs` — 161 passed, 0 failed** (the new §10 check included).
- **The legal and privacy harnesses:**
  - pass: privacy-processors-1 9/0, legal-follow-ups 34/0, france-privacy-1 47/0, france-privacy-2 36/0, seo-fixes 86/0 (the
    sitemap lastmod), paperwork-1 115/0, anz-terms 31/0, ireland-3 23/0, canada-2 33/0, europe-settings 67/0, pricing-copy-2 663/0,
    us-legal-draft 36/0, world-countries-2 47/0, world-countries-3 12/0, france-notes-1 44/0, event-types 192/0;
  - **tidy-1** 89 passed, 1 failed: its baseline check (after the re-pin above; before it, 29 of its per-language checks failed);
  - **legal-languages-1**, **contact-1**, **france-1**: 1 failed each, the same check as their baseline;
  - **till-pack-5-6** 63 passed, 1 failed. Its privacy-line check (G4) passes. The failure is **H6**, which counts every untracked
    file: it lists only the chalkboard files another session left untracked on purpose (V16.45). Same as at the end of
    demo-kitchen-4; not this work.
- **The 19 baseline harnesses, check by check against the clean tree: no new failing check.** language-phase-2 has 14 fewer
  failing checks than that baseline (404); the others fail exactly their baseline checks.
- `language-phase-2` rewrites `scripts/fixtures/language-phase-2-us-changed.txt` when it runs; I restored it.

## 4 · Not done (outside the brief)

- No deploy. No landing-page change.
- The 5 unused language bases (above).
- The reference manual is not updated for this round. Say if you want a V16.47 entry.

## 5 · The sentence in every language

| Language | The new sentence |
|---|---|
| am-ET | ከዲሞው ጥያቄ ከላኩልን፣ ጥያቄዎንና ኢሜይልዎን እንደ ማንኛውም በመገኛ ቅጹ የተላከ መልዕክት እናስቀምጣለን። |
| ar-AE | وإذا أرسلت إلينا سؤالًا من النسخة التجريبية، فإننا نحتفظ به وببريدك الإلكتروني كأي رسالة مُرسلة عبر نموذج التواصل. |
| az-AZ | Demodan bizə sual göndərsəniz, onu və e-poçt ünvanınızı əlaqə forması ilə göndərilən istənilən mesaj kimi saxlayırıq. |
| bg-BG | Ако ни изпратите въпрос от демото, го съхраняваме заедно с имейла Ви както всяко съобщение от формата за контакт. |
| bn-BD | আপনি ডেমো থেকে আমাদের কোনো প্রশ্ন পাঠালে আমরা সেটি এবং আপনার ইমেইল যোগাযোগ ফর্মের যেকোনো মেসেজের মতোই রাখি। |
| bs-BA | Ako nam pošaljete pitanje iz demoa, čuvamo ga zajedno s vašom e-poštom kao i svaku poruku iz kontakt-obrasca. |
| ca-AD | Si ens envies una pregunta des de la demostració, la conservem juntament amb el teu correu electrònic com qualsevol missatge del formulari de contacte. |
| cs-CZ | Pokud nám z dema pošlete dotaz, uchováme ho spolu s vaším e-mailem stejně jako jakoukoli zprávu z kontaktního formuláře. |
| da-DK | Hvis du sender os et spørgsmål fra demoen, gemmer vi det og din e-mail på samme måde som enhver besked via kontaktformularen. |
| de-DE | Wenn Sie uns aus der Demo eine Frage senden, bewahren wir sie und Ihre E-Mail-Adresse wie jede Nachricht über das Kontaktformular auf. |
| el-GR | Αν μας στείλετε μια ερώτηση από την επίδειξη, τη διατηρούμε μαζί με το email σας όπως κάθε μήνυμα της φόρμας επικοινωνίας. |
| es-ES | Si nos envía una pregunta desde la demo, la conservamos junto con su correo electrónico como cualquier mensaje del formulario de contacto. |
| et-EE | Kui saadate meile demost küsimuse, säilitame selle ja teie e-posti aadressi nagu iga kontaktivormi kaudu saadetud sõnumi. |
| fi-FI | Jos lähetät meille kysymyksen esittelyn kautta, säilytämme sen ja sähköpostiosoitteesi samoin kuin minkä tahansa yhteydenottolomakkeella lähetetyn viestin. |
| fr-FR | Si vous nous envoyez une question depuis la démo, nous la conservons, ainsi que votre e-mail, comme tout message envoyé via le formulaire de contact. |
| he-IL | אם תשלחו לנו שאלה מתוך הדמו, אנו שומרים אותה ואת כתובת הדוא״ל שלכם כמו כל הודעה שנשלחת באמצעות טופס יצירת הקשר. |
| hr-HR | Ako nam iz dema pošaljete pitanje, čuvamo ga zajedno s vašom e-poštom kao i svaku poruku poslanu putem obrasca za kontakt. |
| hu-HU | Ha a demóból kérdést küld nekünk, azt és az e-mail-címét ugyanúgy megőrizzük, mint bármely, a kapcsolatfelvételi űrlapon küldött üzenetet. |
| hy-AM | Եթե դեմոյից մեզ հարց եք ուղարկում, մենք այն և ձեր էլ. փոստը պահում ենք այնպես, ինչպես կապի ձևով ուղարկված ցանկացած հաղորդագրություն։ |
| id-ID | Jika Anda mengirimkan pertanyaan kepada kami dari demo, kami menyimpannya beserta email Anda sama seperti pesan apa pun yang dikirim melalui formulir kontak. |
| is-IS | Ef þú sendir okkur spurningu úr sýnidæminu geymum við hana og netfangið þitt eins og hver önnur skilaboð sem berast í gegnum samskiptaformið. |
| it-IT | Se ci invia una domanda dalla demo, la conserviamo insieme alla Sua email come qualsiasi messaggio inviato tramite il modulo di contatto. |
| ja-JP | デモからご質問をお送りいただいた場合、当社はそのご質問とお客様のメールアドレスを、お問い合わせフォームからのメッセージと同様に保管します。 |
| ka-GE | თუ დემოდან შეკითხვას გვიგზავნით, მას და თქვენს ელფოსტას ისევე ვინახავთ, როგორც საკონტაქტო ფორმით გამოგზავნილ ნებისმიერ შეტყობინებას. |
| kk-KZ | Демодан бізге сұрақ жіберсеңіз, оны және электрондық пошта мекенжайыңызды байланыс формасы арқылы жіберілген кез келген хабарлама сияқты сақтаймыз. |
| km-KH | ប្រសិនបើអ្នកផ្ញើសំណួរមកយើងពីដេម៉ូ យើងរក្សាវា និងអ៊ីមែលរបស់អ្នក ដូចសារណាមួយដែលផ្ញើតាមរយៈទម្រង់ទំនាក់ទំនងដែរ។ |
| ko-KR | 데모에서 질문을 보내시면, 당사는 그 질문과 귀하의 이메일을 문의 양식을 통해 받은 다른 메시지와 동일하게 보관합니다. |
| lo-LA | ຖ້າທ່ານສົ່ງຄຳຖາມຫາພວກເຮົາຈາກເດໂມ ພວກເຮົາເກັບຄຳຖາມນັ້ນ ແລະ ອີເມວຂອງທ່ານໄວ້ຄືກັນກັບຂໍ້ຄວາມໃດໆທີ່ສົ່ງຜ່ານແບບຟອມຕິດຕໍ່. |
| lt-LT | Jei iš demonstracinės versijos atsiunčiate mums klausimą, jį ir jūsų el. pašto adresą saugome taip pat, kaip bet kurią per kontaktinę formą atsiųstą žinutę. |
| lv-LV | Ja jūs nosūtāt mums jautājumu no demo, mēs to un jūsu e-pasta adresi glabājam tāpat kā jebkuru ziņu, kas nosūtīta, izmantojot saziņas veidlapu. |
| mk-MK | Ако ни испратите прашање од демо верзијата, го чуваме заедно со вашата е-пошта како секоја порака од формуларот за контакт. |
| mn-MN | Хэрэв та демогоос бидэнд асуулт илгээвэл бид түүнийг болон таны имэйлийг холбоо барих маягтаар ирсэн бусад мессежийн адил хадгална. |
| ms-MY | Jika anda menghantar soalan kepada kami daripada demo, kami menyimpannya bersama e-mel anda sama seperti mana-mana mesej melalui borang hubungan. |
| nb-NO | Hvis du sender oss et spørsmål fra demoen, oppbevarer vi det og e-postadressen din på samme måte som alle andre meldinger via kontaktskjemaet. |
| ne-NP | तपाईंले डेमोबाट हामीलाई प्रश्न पठाउनुभयो भने, हामी त्यो प्रश्न र तपाईंको इमेल सम्पर्क फारममार्फत आएका जुनसुकै सन्देशजस्तै राख्छौँ। |
| nl-NL | Als u ons vanuit de demo een vraag stuurt, bewaren wij die en uw e-mailadres zoals elk bericht via het contactformulier. |
| pl-PL | Jeśli wyślą nam Państwo pytanie z demo, przechowujemy je wraz z Państwa adresem e-mail tak jak każdą wiadomość z formularza kontaktowego. |
| pt-BR | Se você nos enviar uma pergunta pela demonstração, guardamos a pergunta e o seu e-mail como qualquer mensagem do formulário de contato. |
| pt-PT | Se nos enviar uma pergunta a partir da demonstração, guardamo-la, juntamente com o seu email, como qualquer mensagem do formulário de contacto. |
| ro-RO | Dacă ne trimiteți o întrebare din demo, o păstrăm, împreună cu adresa dumneavoastră de e-mail, ca pe orice mesaj trimis prin formularul de contact. |
| ru-KZ | Если Вы отправляете нам вопрос из демо, мы храним его и Ваш адрес электронной почты так же, как любое сообщение, отправленное через контактную форму. |
| si-LK | ඔබ ඩෙමෝවෙන් අපට ප්‍රශ්නයක් එවන්නේ නම්, අපි එය සහ ඔබේ ඊමේල් ලිපිනය සම්බන්ධතා පෝරමය හරහා එවන ඕනෑම පණිවිඩයක් මෙන් තබා ගනිමු. |
| sk-SK | Ak nám z ukážky pošlete otázku, uchovávame ju spolu s vaším e-mailom ako každú správu z kontaktného formulára. |
| sl-SI | Če nam iz predstavitve pošljete vprašanje, ga skupaj z vašim e-poštnim naslovom hranimo enako kot vsako sporočilo iz kontaktnega obrazca. |
| sq-AL | Nëse na dërgoni një pyetje nga demoja, e mbajmë atë dhe email-in tuaj si çdo mesazh të formularit të kontaktit. |
| sr-RS | Ako nam iz demoa pošaljete pitanje, čuvamo ga zajedno sa vašom adresom e-pošte kao svaku poruku iz kontakt formulara. |
| sv-SE | Om du skickar en fråga till oss från demon sparar vi den och din e-postadress på samma sätt som alla meddelanden via kontaktformuläret. |
| sw-TZ | Ukitutumia swali kutoka kwenye majaribio, tunalihifadhi pamoja na barua pepe yako kama ujumbe wowote wa fomu ya mawasiliano. |
| th-TH | หากท่านส่งคำถามถึงเราจากเดโม เราจะเก็บคำถามนั้นและอีเมลของท่านไว้เช่นเดียวกับข้อความที่ส่งผ่านแบบฟอร์มติดต่อ |
| tr-TR | Demodan bize bir soru gönderirseniz, bu soruyu ve e-posta adresinizi iletişim formu aracılığıyla gönderilen her mesaj gibi saklarız. |
| uk-UA | Якщо ви надсилаєте нам запитання з демо, ми зберігаємо його та вашу адресу електронної пошти так само, як будь-яке повідомлення з контактної форми. |
| uz-UZ | Agar demodan bizga savol yuborsangiz, uni va e-pochtangizni aloqa shakli orqali yuborilgan har qanday xabar kabi saqlaymiz. |
| zh-HK | 如閣下透過示範向本公司傳送問題，本公司會如同處理任何經聯絡表格傳送的訊息一樣，保存該問題及閣下的電郵。 |
| zh-TW | 如你從 Demo 傳送問題給本公司，本公司會比照透過聯絡表單傳送的任何訊息，保存該問題及你的電子郵件地址。 |
