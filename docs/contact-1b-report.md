# contact-1b — a "Signing up or getting set up" topic on the HatchGrab contact page (17 December 2026)

**Decisions:**
- **Q1 A:** run migration 20261175 now, through db-migrate (approved by Dominic).
- **Q2 A:** keep "A correction to a comparison page" in the list.
- Dominic's note: "dont delete correction about comparison that should stay as well".

**Garbled spans:** none.

**Stops:**
1. The topic column has a check constraint, so a migration was needed. I stopped as the brief said.
2. The brief's new list left out the comparison topic, but today the page lists it and Dominic's note said keep it. Answered by Q2 A.

## 1. Summary

**The topic list.** The contact form now offers five topics, in this order:
1. Signing up or getting set up
2. A question about HatchGrab
3. Help with my account
4. A correction to a comparison page
5. Something else

- "Signing up or getting set up" (`signup`) is first, so it is also the topic selected by default.
- A business name is optional for it.

**The intro (lede)** now reads: "Questions about signing up, or help with your account? Two ways to reach us — either way we’ll reply by email."

**Translations.** The new label and the new intro are translated into all 60 base languages. Regional variants inherit them, except:
- **en-US:** its own copy of the old intro is removed, so it uses the GB wording;
- **es-AR, es-PY, es-UY:** keep their own intro, in voseo.

**The email to hello@** shows the new label, like the others.

**Database.** Migration **20261175** was committed and run: the topic check now accepts 'signup', and no rows changed.

**Results:**
- GB check: desktop and 390 px, 4 of 4.
- A test message on the new topic went through the contact harness's test path. Nothing was sent to hello@; the rendered email is in §4.
- Harnesses: the same before and after, once the two harnesses that pin the old first topic were re-pinned (§5).
- tsc: clean.

**Commit:** one commit on `batch-2`, not pushed and not deployed (§8).

## 2. Diagnosis (what reads the topic)

| Place | What it does with the topic | Change needed |
|---|---|---|
| `lib/contact.ts` `CONTACT_TOPICS` | The list and its order. The first is the default for no `?topic=` and for every old Tally value (`topicFromParam`). The browser and the server both check against it. | Add `signup` first. |
| `lib/contact.ts` `businessRequired` | Only `account` needs a business name. | None: `signup` is optional, like `question`. |
| `lib/contact-server.ts` `TOPIC_EN` | The English label in the email's subject and body (`Topic: …`). It is typed `Record<ContactTopic, string>`, so tsc forces an entry. | Add `signup: 'Signing up or getting set up'`. |
| `app/(app)/contact/HatchGrabContact.tsx` / `HatchGrabContactForm.tsx` | Lists every id in `CONTACT_TOPICS` with `contactPage.form.topics.<id>`. The lede is `contactPage.lede`. | None in code, words only. |
| `app/api/contact/route.ts` | Passes the body to `submitContact`. | None. |
| `contact_messages.topic` (database) | `contact_messages_topic_check` allowed question/account/comparison/other (20261061, widened by 20261080). | **Migration 20261175.** |
| `lib/demo-question.ts` | Always saves `'question'`. | None. |
| Admin › Inbox (`lib/inbox/read-model.ts`), enquiry intake (`lib/enquiries/*`) | Read `contact_messages` rows, but **never display or use the topic**. Intake carries it in a type only. | None. No admin view shows topic labels. |
| Harnesses | contact-1 pins the topic list, order, default, English labels and key count. compare-autopublish-1 pins "an old Tally value → `question`" (the first topic). | Re-pinned (§5). |

**The default.** The code's rule is that the first topic is the default. Making `signup` first means that `/contact` with no topic, and the old Tally-style links, now open on "Signing up or getting set up" instead of "A question about HatchGrab". The links affected are the footer's "Contact" and the cost comparison's link.
- The comparison pages' "Report an error" link (`?topic=comparison`) still opens on the comparison topic.
- `?topic=question` / `account` / `other` still pick their own topic.

## 3. The change

- **`lib/contact.ts`:** `CONTACT_TOPICS = ['signup', 'question', 'account', 'comparison', 'other']`, and the comments say why.
- **`lib/contact-server.ts`:** `TOPIC_EN.signup = 'Signing up or getting set up'`. The email stays English, as for the other topics.
- **Words:**
  - `messages/<locale>.json` gets `contactPage.form.topics.signup` (first in `topics`) and the new `contactPage.lede`, for en-GB and the 59 other base languages.
  - In each language the intro's second sentence ("Two ways to reach us — …") is the existing translation, unchanged. Only the new first question is translated. Japanese and Thai are rewritten whole, because their sentence shape differs.
  - en-GB uses the curly apostrophe ("we’ll"), as every other en-GB contact string does (contact-1 checks for this). French keeps its no-break space before "?".
  - **en-US:** the `contactPage.lede` override is removed, so it inherits en-GB. Its old wording differed only by "get back to you".
  - **es-AR/PY/UY:** "¿Preguntas sobre cómo registrarte o necesitás ayuda con tu cuenta? Tenés dos formas de contactarnos — …" (voseo, as before).
  - Every other regional file inherits the label and intro from its parent. pt-AO's own comparison label is deep-merged over pt-PT, so it gets the new label from pt-PT.
  - `node scripts/split-messages.cjs` regenerated `messages/ns/*/contactPage.json`; `--check` passes.
  - The labels are listed in §9.
- **Migration** `supabase/migrations/20261175_contact_1b_signup_topic.sql`, schema only:
  - drops and re-adds `contact_messages_topic_check` with `('signup', 'question', 'account', 'comparison', 'other')`;
  - a self-check inside the transaction confirms the new check names all five values, that the row count and the per-topic counts are unchanged, and that the account / business-name check is still there.
- **Harnesses** (§5): `scripts/contact-1.cjs`, `scripts/compare-autopublish-1.cjs`.
- **Reference manual:**
  - V17.2: the header and the Open items heading;
  - a V17.2 changelog entry;
  - a V17.2 line in §48 "HatchGrab's own contact form", under "The form".

## 4. Proof

### 4.1 The page, GB, desktop (1440) and 390 px

Dev server, hatchgrab host (no restart). The text record is `docs/contact-1b/gb-check.txt`. Screenshots are `docs/contact-1b/contact-{1440,390}-{top,form}.png`; docs images are git-ignored, so they exist locally only.

| Width | Address | Status | Selected | Options in order | Lede | Page errors |
|---|---|---|---|---|---|---|
| 1440 | `/contact` | 200 | signup | Signing up or getting set up · A question about HatchGrab · Help with my account · A correction to a comparison page · Something else | new wording, exact | 0 |
| 1440 | `/contact?topic=comparison` | 200 | comparison | same five | exact | 0 |
| 390 | `/contact` | 200 | signup | same five | exact | 0 |
| 390 | `/contact?topic=comparison` | 200 | comparison | same five | exact | 0 |

- "Truck or business name (optional)" shows with the new default topic.
- For the "form" screenshots only, the select was turned into a 5-row box in the browser, so all five options show at once. Nothing was typed, saved or sent.

### 4.2 One test message on the new topic (the contact harness's path)

`scripts/contact-1.cjs` section 2 sends messages through the real `submitContact`, with a fake database and the send mocked: it records what would be sent, and nothing reaches hello@ or Brevo. The new check sends one `signup` message with no business name, and checks:
- it is answered "sent";
- the row is saved as `topic: 'signup'` with `business_name: null`;
- exactly one email;
- the subject starts `[HatchGrab contact] Signing up or getting set up — Sam Lee (`;
- the body has `Topic: Signing up or getting set up`, and so does the HTML part.

**Both checks pass.** Run with `SHOW_SIGNUP_MAIL=1`, the harness printed the rendered email:

```
To: hello@hatchgrab.com
Reply-To: sam@example.co.uk
Subject: [HatchGrab contact] Signing up or getting set up — Sam Lee (United Kingdom, English)

Topic: Signing up or getting set up
Name: Sam Lee
Email: sam@example.co.uk
Truck or business name: —
Country: United Kingdom (GB)
Language: English (en-GB)
Sent from: https://www.hatchgrab.com/contact
Time: Monday, 2 November 2026 at 18:30:05 GMT

Message:
How do I get my menu on before Saturday?

Reply to this email to answer Sam Lee at sam@example.co.uk. (Message 00000000-0000-4000-8000-000000000002)
(HTML part: 504 characters)
```

The time is the harness's fixed clock.

### 4.3 tsc

`./node_modules/.bin/tsc --noEmit -p .` exits 0 with no output.

## 5. Harnesses: before and after

**Method:**
- "Before" ran on the unchanged tree, before any edit (contact set), or on an APFS clone reset to HEAD 869bc558 (language set).
- "After" ran on the changed tree.
- I compared every result line and every failing line. The language-set clone, and the `.env.local` copy inside it, are deleted.

| Harness | Before | After | Same failures? |
|---|---|---|---|
| contact-1 | stops in §6 at `git show 7bc53b81:lib/delivery/rules.ts`; 1 ✗ before it (de-DE number format in the error sentences) | same stop, same single ✗ | yes. The 2 new contact-1b checks pass. |
| compare-autopublish-1 | 73 passed, 2 failed | 73 passed, 2 failed (after the re-pin) | yes |
| enquiries-backend-1 | 96 / 9 | 96 / 9 | yes |
| demo-2 | 186 / 4 | 186 / 4 | yes |
| faq-1 | 173 / 35 | 173 / 35 | yes |
| inbox-1 | 164 / 0 | 164 / 0 | yes |
| inbox-2 | 46 / 0 | 46 / 0 | yes |
| cwv-2 | stops at `_lp-till-pack-2` (2 of 17 hunks) | same | yes |
| messages-split | 233 / 4 | 233 / 4 | yes |
| language-phase-0 | 145 / 19 | 145 / 19 | yes |
| language-phase-1b | 1472 / 2032 | 1472 / 2032 | yes |
| language-phase-1c, language-phase-2 | build error | same | yes |
| language-phase-1d | 195 / 431 | 195 / 431 | yes (only the run time differs) |
| language-phase-1d2 | 427 / 1470 | 427 / 1470 | yes (run time) |
| language-phase-1e | 1012 / 58 | 1012 / 58 | yes (run time) |
| language-phase-1e-tidy | 55 / 96 | 55 / 96 | yes (run time) |
| languages-1-e2e | build error at capture 1c | same | yes (only the temp path differs) |
| europe-languages-1 | 352 / 75 | 352 / 75 | yes |
| compare-languages-1 | 22 / 2 | 22 / 2 | yes |

**Differences, named:**
1. **compare-autopublish-1, before its re-pin:** "the contact form has the 'comparison' topic, chosen by ?topic=comparison" failed. It pinned `topicFromParam('Cost Comparison') === 'question'`, meaning the first topic. Re-pinned to `=== CONTACT_TOPICS[0]`. It is back to 73/2, with the same two failures as before.
2. **contact-1 re-pins**, each marked ⚠️ RE-PINNED (contact-1b):
   - five topics in order, with `signup` the default;
   - Tally values → `signup`;
   - the five options in the page's words, with `signup` selected;
   - the footer's "General Enquiry" link selects `signup`;
   - the agreed en-GB words gain the lede and `form.topics.signup`;
   - 31 → 32 form keys;
   - `TOPIC_EN` gains `signup`.

   New checks:
   - `?topic=comparison` and `?topic=question` still pick their own topic;
   - the business name is optional for `signup`;
   - the end-to-end `signup` message (§4.2).

   ⚠️ The word, key-count and `TOPIC_EN` checks sit after contact-1's existing §6 crash, so they don't run. I checked those three directly: the en-GB lede and label are exact, there are 32 form keys, and `TOPIC_EN` has the five labels.
3. **A harness overwrote a tracked file.** The languages-1-e2e run rewrote `docs/languages-1/findings.json` (it fails partway through). I restored it from HEAD; it is not in the commit.

## 6. The migration: 20261175 (run)

- **Probe:** `db-migrate --probe` → current_user=postgres, `transaction_read_only=on`, server 17.6, 08:15:54 UTC.
- **Run:** `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261175_contact_1b_signup_topic.sql`.
  - The runner confirmed the file was committed at e41f74b2 (sha256 76532264437b5be1).
  - "applied — one transaction, no error".
  - It then refreshed the live site's cached marketing data (marketing-countries, -plans, -faq), as it does after every migration.
- **Verification:** the file's self-check ran inside the transaction, and any mismatch would have rolled the whole file back. It confirmed:
  - the topic check names all five values;
  - `contact_messages` row count and per-topic counts unchanged;
  - the account / business-name check present.
- **Not separately verified.** The Supabase connector did not connect (it needs authorizing). I did not use any route that reads `.env.local` myself. The two read-only VERIFY queries are at the foot of the migration file, if you want to run them in the dashboard.
- **Safe before the deploy:** today's live code never sends 'signup'; every existing value is still allowed.

## 7. For you

- **Deploy:** this goes out with batch-2. The migration is already run, so there is no "run after deploy" step for it.
- **Default topic:** the contact page now opens on "Signing up or getting set up", including from the footer's "Contact" link, because it is first. If you want it first but not preselected, that is a small change.
- **The rendered email** is in §4.2. The label in the email is English for every visitor, as for the other topics.

## 8. Housekeeping

- **Commit:** one commit on `batch-2`, not pushed. It holds the code, 128 message files, the migration, 2 harnesses, the manual, `docs/contact-1b/gb-check.txt` and this report.
  - The runner only accepts a migration that is committed exactly, so the commit was made first (e41f74b2) and the migration run from it.
  - This report was then added to the same commit with `git commit --amend`, which gives it a new hash. The migration file is byte-identical in both.
- **Secret scan** of the staged diff: 0 hits. No `.env` file was opened, listed or read. The one clone, and the `.env.local` copy it carried, are deleted.
- **Servers:** dev server PID 81052 was not restarted. No other server was started.
- **No deploy, no push.**

## 9. The new label, per language

Every base language's file holds its label and lede (`messages/<locale>.json` → `contactPage.form.topics.signup`, `contactPage.lede`). The label in each:

| Locale | Label |
|---|---|
| en-GB | Signing up or getting set up |
| am-ET | መመዝገብ ወይም ማዋቀር |
| ar-AE | التسجيل أو بدء الإعداد |
| az-AZ | Qeydiyyat və ya quraşdırma |
| bg-BG | Регистрация или първоначална настройка |
| bn-BD | সাইন আপ বা সেটআপ |
| bs-BA | Registracija ili početno podešavanje |
| ca-AD | Registre o primers passos |
| cs-CZ | Registrace nebo první nastavení |
| da-DK | Tilmelding eller opsætning |
| de-DE | Registrierung oder Einrichtung |
| el-GR | Εγγραφή ή αρχική ρύθμιση |
| es-ES | Registro o puesta en marcha |
| et-EE | Registreerumine või seadistamine |
| fi-FI | Rekisteröityminen tai käyttöönotto |
| fil-PH | Pag-sign up o pag-set up |
| fr-FR | Inscription ou mise en route |
| he-IL | הרשמה או הגדרה ראשונית |
| hi-IN | साइन अप या सेटअप |
| hr-HR | Registracija ili početno postavljanje |
| hu-HU | Regisztráció vagy beállítás |
| hy-AM | Գրանցում կամ կարգավորում |
| id-ID | Mendaftar atau mulai menyiapkan |
| is-IS | Nýskráning eða uppsetning |
| it-IT | Registrazione o configurazione iniziale |
| ja-JP | 登録・初期設定について |
| ka-GE | რეგისტრაცია ან დაყენება |
| kk-KZ | Тіркелу немесе баптау |
| km-KH | ការចុះឈ្មោះ ឬការរៀបចំ |
| ko-KR | 가입 또는 초기 설정 |
| lo-LA | ການລົງທະບຽນ ຫຼື ການຕັ້ງຄ່າ |
| lt-LT | Registracija ar pradinis nustatymas |
| lv-LV | Reģistrācija vai sākotnējā iestatīšana |
| mk-MK | Регистрација или почетно поставување |
| mn-MN | Бүртгүүлэх эсвэл тохируулах |
| ms-MY | Mendaftar atau mula menyediakan |
| nb-NO | Registrering eller oppsett |
| ne-NP | साइन अप वा सेटअप |
| nl-NL | Aanmelden of aan de slag gaan |
| pl-PL | Rejestracja lub pierwsza konfiguracja |
| pt-BR | Cadastro ou configuração inicial |
| pt-PT | Registo ou configuração inicial |
| ro-RO | Înregistrare sau configurare inițială |
| ru-KZ | Регистрация или начальная настройка |
| si-LK | ලියාපදිංචි වීම හෝ සැකසීම |
| sk-SK | Registrácia alebo prvé nastavenie |
| sl-SI | Registracija ali začetna nastavitev |
| sq-AL | Regjistrimi ose konfigurimi fillestar |
| sr-RS | Registracija ili početno podešavanje |
| sv-SE | Registrering eller komma igång |
| sw-TZ | Kujisajili au kuanza kuweka mipangilio |
| ta-LK | பதிவுசெய்தல் அல்லது அமைத்தல் |
| th-TH | การสมัครหรือการตั้งค่าเริ่มต้น |
| tr-TR | Kayıt veya kurulum |
| uk-UA | Реєстрація або початкове налаштування |
| ur-PK | سائن اپ یا سیٹ اپ |
| uz-UZ | Roʻyxatdan oʻtish yoki sozlash |
| vi-VN | Đăng ký hoặc thiết lập ban đầu |
| zh-HK | 註冊或開始設定 |
| zh-TW | 註冊或開始設定 |

**Only GB was checked on screen,** as the brief said. Every other language's words were written and checked in the files, but not shown on a page.

## SQL run

- **The probe:** `select current_user, now()` in a READ ONLY transaction, rolled back.
- **The migration file.** Its statements:

```sql
set lock_timeout = '3s';
begin;
create temp table contact_1b_before on commit drop as
select (select count(*) from public.contact_messages) as messages,
       (select coalesce(jsonb_object_agg(topic, n), '{}'::jsonb) from (select topic, count(*) n from public.contact_messages group by topic) t) as by_topic;
alter table public.contact_messages drop constraint if exists contact_messages_topic_check;
alter table public.contact_messages add constraint contact_messages_topic_check
  check (topic in ('signup', 'question', 'account', 'comparison', 'other'));
-- do $$ … $$ self-check: (a) the check names all five values; (b) row count and per-topic counts unchanged;
--                         (c) the account / business-name check still present — any failure raises and rolls back
commit;
```

## Undo (only if Dominic asks)

1. `git revert` the contact-1b commit.
2. Then, only after no 'signup' rows exist (check with `select count(*) from public.contact_messages where topic = 'signup';`), a new migration that restores the four-value check:

```sql
alter table public.contact_messages drop constraint if exists contact_messages_topic_check;
alter table public.contact_messages add constraint contact_messages_topic_check check (topic in ('question', 'account', 'comparison', 'other'));
```
