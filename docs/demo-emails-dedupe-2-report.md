# demo-emails-dedupe-2 — report (28 December 2026)

Follow-up to docs/demo-emails-dedupe-1-report.md, from Dominic's answers: **Q1 A** (run 20261193 now), **Q2 A** (one demo-link template,
in all 54 languages), **Q3 A** (founder email stays "once per person while a demo exists"; no change), **Q4 B** (a one-click "Stop these
emails" link on the founder email and the day-11 reminder, a confirmation page, the "Reply stop" line removed, and an Admin button).

Code commit **e176bb83** on batch-2 (this report is committed after it). Local main fast-forwarded to batch-2. **Not pushed, not deployed.**

## 1 · Q1: migration 20261193 (demo_link_emails), run and checked

Run as a committed file: `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261193_demo_link_emails.sql --no-revalidate`
→ one transaction, no error. Checked read-only through the Supabase MCP:

```sql
select c.relrowsecurity as rls,
  has_table_privilege('anon', 'public.demo_link_emails', 'select') as anon_select,
  has_table_privilege('authenticated', 'public.demo_link_emails', 'select') as auth_select,
  has_table_privilege('service_role', 'public.demo_link_emails', 'insert') as service_insert,
  (select count(*) from public.demo_link_emails) as row_count,
  (select string_agg(conname || ': ' || pg_get_constraintdef(oid), ' | ') from pg_constraint where conrelid = 'public.demo_link_emails'::regclass) as constraints
from pg_class c where c.oid = 'public.demo_link_emails'::regclass;
```

Result: table exists · RLS on · anon / authenticated cannot select · service role can insert · primary key (truck_id, email) · lowercase
check · foreign key to trucks with cascade · 0 rows. From now on the demo-link "once per demo and address" rule uses the table (the
session-row fallback is no longer needed in production).

## 2 · Q2: one demo-link email

`/api/demo/save-email` (the upload pop-up, DemoGetStarted's "Just email me a link" / Save my menu) now sends **the same email** as the
build and the walkthrough's "Email me the link": `lib/demo-link-email.ts sendDemoLinkEmail`. The old "Your demo is saved" email
(`lib/account-emails.ts demoSaveEmail`) is deleted, with its own Brevo call in the route. The once-per-(demo, address) claim and its
release on a certain failure (4xx) work as before; a 5xx keeps the claim (never a second copy) and the visitor is told "not sent".
The save email had no plain-text part; the one template has one.

Wording as applied (en-GB, approved):

| Key | Text |
|---|---|
| demoLinkEmail.subject | Your HatchGrab demo link |
| demoLinkEmail.heading | Your demo is ready (unchanged) |
| demoLinkEmail.intro | Here’s the link to the demo with your menu in it. No login needed: just tap it. Each time you open it, there’s a fresh day’s trading to try. |
| demoLinkEmail.button | Open my demo (unchanged) |
| demoLinkEmail.keepUntil | We’ll keep your demo until **{date}**, then delete it and your menu. To keep your menu, tap “Start free” in the demo: it moves into your own account. No card needed. |

- en-US override: intro ends "…there’s a fresh day of service to try."
- **Key name:** the sentence is a new key `keepUntil`, not `deletion` — `demoLinkEmail.deletion` was retired in demo-v3-1 and a standing
  check (scripts/_dk2-named.cjs V31_RETIRED) forbids bringing a retired key back.
- {date} is the stored expiry (demo_sessions.expires_at) in the demo country's long date, on the demo's clock, **in bold** in the HTML
  (the words are escaped, then a marker is replaced by `<b>date</b>`); plain in the text part. With no expiry (never expected — every
  sender has just saved the email) the sentence is left out and a warning logged, rather than guessing "7 days".
- Removed from **all 114 message files**: demoLinkEmail.deletionOn / deletionWeek; demoSaveEmail.subject / heading / intro / button /
  freshDay / deletion (demoSaveEmail keeps only `notSent`, "Saved, but we couldn't send the email just now."); demoFollowup.stop.

Translations (54 bases; each uses that language's existing "Start free" label, quote style, "no card" phrase and register):

| Base | Subject | Stop link | Confirmation |
|---|---|---|---|
| am-ET | የHatchGrab ዲሞዎ ሊንክ | እነዚህን ኢሜይሎች ያቁሙ | ከእንግዲህ የዲሞ ኢሜይሎች አይደርስዎትም። |
| ar-AE | رابط النسخة التجريبية من HatchGrab | إيقاف هذه الرسائل | لن تصلك أي رسائل أخرى عن النسخة التجريبية. |
| az-AZ | HatchGrab demonuzun linki | Bu e-poçtları dayandır | Artıq demo e-poçtları almayacaqsınız. |
| bg-BG | Линкът към Вашето демо в HatchGrab | Спрете тези имейли | Повече няма да получавате имейли за демото. |
| bn-BD | আপনার HatchGrab ডেমোর লিংক | এই ইমেইলগুলো বন্ধ করুন | আপনি আর কোনো ডেমো ইমেইল পাবেন না। |
| bs-BA | Link za vašu HatchGrab demo verziju | Zaustavi ove e-mailove | Više nećete primati e-mailove o demo verziji. |
| ca-AD | L’enllaç a la teva demostració d’HatchGrab | Atura aquests correus | Ja no rebràs més correus de la demostració. |
| cs-CZ | Odkaz na vaše demo HatchGrab | Zrušit tyto e-maily | Další e-maily k demu už nedostanete. |
| da-DK | Linket til din HatchGrab-demo | Stop disse e-mails | Du får ikke flere e-mails om demoen. |
| de-DE | Der Link zu Ihrer HatchGrab-Demo | Diese E-Mails abbestellen | Sie erhalten keine weiteren E-Mails zur Demo. |
| el-GR | Ο σύνδεσμος για την επίδειξή σας στο HatchGrab | Διακοπή αυτών των email | Δεν θα λαμβάνετε άλλα email για την επίδειξη. |
| es-ES | El enlace a tu demo de HatchGrab | Dejar de recibir estos correos | Ya no recibirás más correos de la demo. |
| et-EE | Sinu HatchGrabi demo link | Lõpeta need e-kirjad | Sa ei saa enam demo kohta e-kirju. |
| fi-FI | Linkki HatchGrab-demoosi | Lopeta nämä sähköpostit | Et saa enää demoon liittyviä sähköposteja. |
| fr-FR | Le lien vers votre démo HatchGrab | Ne plus recevoir ces e-mails | Vous ne recevrez plus d’e-mails concernant la démo. |
| he-IL | הקישור לדמו שלכם ב-HatchGrab | הפסקת המיילים האלה | לא תקבלו יותר מיילים על הדמו. |
| hr-HR | Poveznica na vaš HatchGrab demo | Zaustavite ove e-poruke | Više nećete primati e-poruke o demo verziji. |
| hu-HU | A HatchGrab-demója linkje | Leiratkozás ezekről az e-mailekről | Több e-mailt nem kap a demóval kapcsolatban. |
| hy-AM | Ձեր HatchGrab դեմոյի հղումը | Դադարեցնել այս նամակները | Դուք այլևս դեմոյի մասին նամակներ չեք ստանա։ |
| id-ID | Link demo HatchGrab Anda | Berhenti menerima email ini | Anda tidak akan menerima email demo lagi. |
| is-IS | Tengillinn á HatchGrab-kynninguna þína | Hætta að fá þessa pósta | Þú færð ekki fleiri pósta um kynninguna. |
| it-IT | Il link alla tua demo HatchGrab | Non ricevere più queste email | Non riceverai più email sulla demo. |
| ja-JP | HatchGrabデモのリンク | これらのメールを停止する | 今後、デモに関するメールは届きません。 |
| ka-GE | თქვენი HatchGrab დემოს ბმული | ამ წერილების შეწყვეტა | დემოს შესახებ წერილებს აღარ მიიღებთ. |
| kk-KZ | HatchGrab демонұсқаңыздың сілтемесі | Бұл хаттарды тоқтату | Демонұсқа туралы хаттар енді келмейді. |
| km-KH | តំណដេម៉ូ HatchGrab របស់លោកអ្នក | បញ្ឈប់អ៊ីមែលទាំងនេះ | លោកអ្នកនឹងមិនទទួលបានអ៊ីមែលអំពីដេម៉ូទៀតទេ។ |
| ko-KR | HatchGrab 데모 링크 | 이 이메일 수신 중지 | 더 이상 데모 관련 이메일을 받지 않습니다. |
| lo-LA | ລິ້ງເດໂມ HatchGrab ຂອງທ່ານ | ຢຸດອີເມວເຫຼົ່ານີ້ | ທ່ານຈະບໍ່ໄດ້ຮັບອີເມວກ່ຽວກັບເດໂມອີກ. |
| lt-LT | Jūsų HatchGrab demonstracijos nuoroda | Nebegauti šių laiškų | Daugiau laiškų apie demonstraciją nebegausite. |
| lv-LV | Saite uz jūsu HatchGrab demo | Pārtraukt šos e-pastus | Jūs vairs nesaņemsiet e-pastus par demo versiju. |
| mk-MK | Линк до вашата HatchGrab демо верзија | Запри ги овие е-пораки | Повеќе нема да добивате е-пораки за демо верзијата. |
| mn-MN | Таны HatchGrab демоны холбоос | Эдгээр имэйлийг зогсоох | Та цаашид демоны имэйл авахгүй. |
| ms-MY | Pautan demo HatchGrab anda | Henti e-mel ini | Anda tidak akan menerima e-mel demo lagi. |
| nb-NO | Lenken til HatchGrab-demoen din | Stopp disse e-postene | Du får ikke flere e-poster om demoen. |
| ne-NP | तपाईंको HatchGrab डेमोको लिङ्क | यी इमेलहरू रोक्नुहोस् | अब तपाईंलाई डेमोसम्बन्धी इमेल आउने छैन। |
| nl-NL | De link naar je HatchGrab-demo | Stop deze e-mails | Je krijgt geen e-mails meer over de demo. |
| pl-PL | Link do twojego demo HatchGrab | Wypisz się z tych e-maili | Nie dostaniesz już więcej e-maili o demo. |
| pt-BR | O link da sua demo da HatchGrab | Parar de receber estes e-mails | Você não vai mais receber e-mails da demo. |
| pt-PT | A ligação para a sua demonstração HatchGrab | Deixar de receber estes e-mails | Não vai receber mais e-mails sobre a demonstração. |
| ro-RO | Linkul către demo-ul dumneavoastră HatchGrab | Opriți aceste e-mailuri | Nu veți mai primi e-mailuri despre demo. |
| ru-KZ | Ссылка на Ваше демо HatchGrab | Отписаться от этих писем | Вы больше не будете получать письма о демо. |
| si-LK | ඔබේ HatchGrab ඩෙමෝ සබැඳිය | මෙම ඊමේල් නවත්වන්න | ඔබට තවදුරටත් ඩෙමෝ ඊමේල් නොලැබේ. |
| sk-SK | Odkaz na vašu ukážku HatchGrab | Zrušiť tieto e-maily | Ďalšie e-maily k ukážke už nedostanete. |
| sl-SI | Povezava do vaše predstavitve HatchGrab | Ustavi ta e-poštna sporočila | Ne boste več prejemali e-poštnih sporočil o predstavitvi. |
| sq-AL | Lidhja për demon tuaj HatchGrab | Ndalo këto email-e | Nuk do të merrni më email-e për demon. |
| sr-RS | Link do vašeg HatchGrab demoa | Zaustavi ove imejlove | Više nećete dobijati imejlove o demou. |
| sv-SE | Länken till din HatchGrab-demo | Stoppa de här mejlen | Du får inga fler mejl om demon. |
| sw-TZ | Kiungo cha majaribio yako ya HatchGrab | Sitisha barua pepe hizi | Hutapokea tena barua pepe za majaribio. |
| th-TH | ลิงก์เดโม HatchGrab ของคุณ | หยุดรับอีเมลเหล่านี้ | คุณจะไม่ได้รับอีเมลเกี่ยวกับเดโมอีก |
| tr-TR | HatchGrab demonuzun bağlantısı | Bu e-postaları durdur | Artık demo e-postaları almayacaksınız. |
| uk-UA | Посилання на ваше демо HatchGrab | Відписатися від цих листів | Ви більше не отримуватимете листів про демо. |
| uz-UZ | HatchGrab demongiz havolasi | Bu xatlarni toʻxtatish | Endi demo haqidagi xatlar kelmaydi. |
| zh-HK | 你的 HatchGrab 示範連結 | 停止接收這些電郵 | 你不會再收到有關示範的電郵。 |
| zh-TW | 你的 HatchGrab 示範版連結 | 停止接收這些電子郵件 | 你不會再收到示範版相關的電子郵件。 |

The full intro and keep-until sentences per language are in messages/<base>.json (demoLinkEmail). Regional variants (intro + keepUntil
only; everything else inherits): **es-MX** (menú, toca), **es-CL / es-PE** (carta, toca), **es-AR / es-PY / es-UY** (voseo: tenés, tocá,
vas a tener; their old subject override removed, so they take the neutral Spanish subject), **pt-AO** (menu, link). es-ES itself: carta,
"pulsa". French uses no-break spaces before ":" and inside « ».

**The five unused bases** (vi-VN, hi-IN, ur-PK, fil-PH, ta-LK — no enabled country uses them; left untranslated in every round since
france-privacy-1): the changed keys were removed there too, so they fall back to the new English rather than keep words that now
contradict the email. Not translated.

## 3 · Q4: "Stop these emails"

**What the visitor sees.** A small grey "Stop these emails" link at the foot of the founder follow-up and of the day-11 reminder (in the
demo's language). One tap, no login → a plain page in that language: "You won’t get any more demo emails." The "Reply "stop"…" line is
gone. Mail clients that show their own Unsubscribe button (Gmail, Apple Mail) use the same link through the one-click headers.

**How it works** (`lib/demo-email-stop.ts`, route `app/api/demo/email-stop/route.ts`):
- The link is `/api/demo/email-stop?h=<SHA-256 of the lowercase address>&s=<signature>&l=<locale>`. The signature is an HMAC of the hash,
  keyed with `DEMO_EMAIL_STOP_SECRET` if set, else the service-role key (the precedent of lib/audit/pseudonymise.ts). A link cannot be
  made for another address; a forged or edited one gets 404 "This link isn’t valid." The address itself never appears in the link.
- GET (the link) shows the page; POST (RFC 8058 one-click, `List-Unsubscribe` + `List-Unsubscribe-Post: List-Unsubscribe=One-Click`
  headers on both emails) answers 200 with no body. Both write one row to **public.demo_email_stops** (migration 20261194): the hash,
  when, and how (link / one_click / admin) — **never the address**. A second press keeps the first row.
- If the stop cannot be written the page says "Something went wrong. Please try again." (the shared, already-translated
  errorsCustomer.try_again) with 503 — never a confirmation that is not true; a one-click client retries on 503.
- Both sweeps check the list before every send, for every demo of that address (any letter case): on the list → skipped; list unreadable
  → held for the next hour (same rule as the account check). Nothing is claimed for a skipped or held email.
- The demo-link email does **not** carry the link and ignores the list: it is only ever sent when the visitor asks for it on screen.
- With no secret at all (never in production — the service-role key is always set) no link is made and the emails go without one.

**Admin › Demos.** Under each demo's email (desktop table and phone card): "No more demo emails" → a confirm box → the same list
(source "admin") → the row then shows "Demo emails stopped". API: `POST /api/admin/demos { action: 'stop_emails', truckId }`, admin
only (404 otherwise), demo trucks only; it stops both addresses a demo can hold (visitor_email and the "keep my demo" email, normally the
same). Admin is English-only, as before.

**Things to know.**
- A link scanner (some company mail filters open every link) would trigger a GET stop, as with any one-click unsubscribe link and the
  existing review-request unsubscribe. Accepted trade-off: a rare unwanted stop costs one founder email; a two-step stop page is one most
  people never finish.
- Privacy policy: it does not mention the hashed stop list. A suggested line (not added — legal text is yours): *"If you ask us to stop
  demo emails, we keep a one-way scrambled (hashed) form of your email address so we don't email you again. We cannot read your address
  from it."*
- Optional: set `DEMO_EMAIL_STOP_SECRET` in Vercel if you ever want the stop links independent of the service-role key (rotating that key
  would otherwise make links already sent invalid). Not required.

### Migration 20261194 (run, checked)

Committed in e176bb83, then run: `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261194_demo_email_stops.sql --no-revalidate`
→ applied in one transaction, no error. Checked read-only through the MCP:

```sql
select c.relname, c.relrowsecurity as rls,
  has_table_privilege('anon', 'public.demo_email_stops', 'select') as anon_select,
  has_table_privilege('authenticated', 'public.demo_email_stops', 'select') as auth_select,
  has_table_privilege('service_role', 'public.demo_email_stops', 'insert') as service_insert,
  (select count(*) from public.demo_email_stops) as row_count,
  (select string_agg(conname || ': ' || pg_get_constraintdef(oid), ' | ' order by conname) from pg_constraint where conrelid = 'public.demo_email_stops'::regclass) as constraints
from pg_class c where c.oid = 'public.demo_email_stops'::regclass;
```

Result: RLS on · anon / authenticated cannot select · service role can insert · 0 rows · primary key (email_hash) · check
`email_hash ~ '^[0-9a-f]{64}$'` · check source in (link, one_click, admin) · columns email_hash, stopped_at (default now()), source.
The code before this deploy never touches the table, so running it ahead of the deploy is harmless.

## 4 · Checks

New: **scripts/demo-emails-dedupe-2.cjs — 67 passed, 0 failed** (registered in scripts/harnesses.json). Covers: save-email and "Email me
the link" send the same subject and words; dedupe-1's once-per-address still holds; 4xx / 5xx handling; the stop link (format, no
address in it, forged / edited / missing → 404, no secret → no link); GET page in English / French / Arabic (right to left), unknown
locale → English; POST one-click; write failure → 503, never confirmed; both emails carry the link and the headers, no "Reply stop";
a stopped address with two demos gets neither email and nothing is claimed; another address unaffected; letter case ignored; unreadable
list → both held; Admin 404 for non-admins, stop + "emails stopped" after; migration shape; every word in every file (approved en-GB,
en-US, 54 bases translated, variants, removed keys gone from 114 files, unused bases); and the real formatter (use-intl) puts the date in
bold exactly once in every language. The kit bundle cannot format messages with arguments (it returns the key — a known harness
artifact), so the bold date is checked with the real formatter instead.

Compared against a worktree at 512823db (same harnesses, same machine):

| Harness | Before | Now |
|---|---|---|
| demo-email | 60/0 | 60/0 (1 re-pin) |
| demo-2 | 186/4 | 186/4 (same 4 old failures; 6 re-pins) |
| emails-i18n-1 | 528/0 | 512/0 ("demo-saved" renders gone; re-pinned) |
| email-sender-1 | 47/47 | 46/46 (save-email left the inventory) |
| demo-emails-dedupe-1 | 53/0 | 53/0 (1 re-pin) |
| messages-parity | 65 failed | 65 failed (same; removed save keys named in _messages-parity-1e) |
| messages-split | 4 failed | 4 failed (same) |
| demo-claim-2, demo-currency, country-detection, reviews-weather-1 | pass | pass |
| signup-country, legal-languages-1, copy-truth-1, phone-parity | old failures | identical |
| till-pack-5-6 / till-pack-4 | 3 / 0 failed | H6, H8, I7 failed before the commit only (they count uncommitted files); clear once committed |

`node scripts/split-messages.cjs --check` ✓ (136 namespaces). `tsc --noEmit` clean. eslint: no new problems (DemosTab's
set-state-in-effect error and the harnesses' require() errors were there before).

Re-pins, each marked "RE-PINNED (demo-emails-dedupe-2)": scripts/demo-email.cjs, scripts/demo-2.cjs, scripts/_dk2-named.cjs
(followup keys, keepUntil, the unused bases exempt), scripts/emails-i18n-1.cjs, scripts/email-sender-1.cjs,
scripts/demo-emails-dedupe-1.cjs, scripts/_messages-parity-1e.cjs.

## 5 · Not done / for you

- Not deployed, not pushed. Both migrations are already in the live database; the code reaches users with your next deploy.
- No browser check of the confirmation page or the Admin button (no dev server this round); covered by the harness on the real routes.
- Privacy line (§3) and the optional `DEMO_EMAIL_STOP_SECRET` — your call.
- The reference manual is not updated for this change.

## Undo (only if Dominic asks)

```sql
drop table if exists public.demo_email_stops;
drop table if exists public.demo_link_emails;
```

(Drop demo_link_emails only together with reverting a32cec91's table use — the code falls back to the session row without it.)
Code: `git revert e176bb83`.
