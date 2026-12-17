# contact-1c — the contact form starts on "Choose a topic…" (17 December 2026)

**Garbled spans or contradictions:** none.

**"Required (reuse the existing key)":** the existing key is `manageExtras.required` ("Required"). Delivery-7 already reuses it under a missing box in Add order, and it is translated in all 60 base languages.

## 1. Summary

**What changed:**
- The topic dropdown opens on **"Choose a topic…"**, which is disabled and not a value. The five topics follow in the same order.
- **Sending without a topic is blocked on the page:**
  - "Required" appears under the dropdown in the existing red error style;
  - focus moves to the dropdown;
  - nothing is sent.
- **The server refuses a missing or unknown topic:**
  - it already did, both as `topicInvalid`;
  - now a missing topic is `topicRequired` and an unknown one is still `topicInvalid`;
  - either way it answers 400, with no limit spent, nothing saved and nothing sent.
- **"Report an error"** on a comparison page still opens the form with "A correction to a comparison page" chosen.
- **Translation:** "Choose a topic…" is in all 60 base languages, plus voseo for es-AR/PY/UY.

**Results:**
- GB check on desktop and 390 px: 14 of 14.
- The test message went through the contact harness's test path (§4.3).
- Harnesses are the same before and after, once three pins of the old pre-selection were updated (§5).
- tsc is clean.

**Commit:** one commit on `batch-2`. Not pushed, not deployed. No migration (the topic column is unchanged).

**⚠️ The machine restarted at 08:54 and the dev server went down with it.** I did not restart it. I did the page proof on a production build of the changed tree instead, served with `next start` on its own port, which is the manual's rule for checks (§4).

## 2. Diagnosis

- **`HatchGrabContactForm.tsx`:**
  - the select's value was `initialTopic`, always a real topic;
  - its options were exactly the five topics, so one was always selected;
  - the topic error showed `words.errors[errors.topic]`.
- **`lib/contact.ts`:**
  - `topicFromParam` turned a missing ?topic=, every Tally-style value and anything unknown into the first topic ('signup', since contact-1b);
  - `contactFieldsFrom` turned any non-topic, including a missing one, into '';
  - `validateContact` refused '' with `topicInvalid` ("Please choose what your message is about.").
- **`app/api/contact/route.ts` → `lib/contact-server.ts` `submitContact`:**
  - after the bot checks, it runs `contactFieldsFrom` + `validateContact`;
  - any field error is a 400 `invalid`, before the rate limits, the save and the send.
  - **So the server already refused a missing or unknown topic.** Confirmed in code, and now by harness checks for each case (§5).
- **The red error style** already exists:
  - `.hg-landing .cf [aria-invalid="true"]` gives the border #C2410C;
  - `.cf-error` gives the text #B42318.
  - The form sets `aria-invalid` and `aria-describedby` on any field with an error, so the select gets the same style as the other fields.

## 3. The change

- **`lib/contact.ts`:**
  - `topicFromParam` returns `ContactTopic | null`. Only the form's own ids choose a topic (`?topic=comparison`, `?topic=account`, …). Tally-style values, anything unknown, or nothing → `null`.
  - New error `topicRequired`: no topic at all. `topicInvalid` stays for a value that isn't a topic.
  - `contactFieldsFrom` keeps the topic as sent, so the server can tell "none" from "not a topic". Nothing invalid is ever saved, because `validateContact` runs first.
- **`HatchGrabContactForm.tsx`:**
  - `initialTopic: ContactTopic | null`;
  - the state starts at `''`;
  - a first `<option value="" disabled>{words.topicPlaceholder}</option>`.
  - `disabled` means it can't be picked again once a topic is chosen. While the value is '', the browser shows it.
- **`HatchGrabContact.tsx`:**
  - `topicPlaceholder` = `contactPage.form.topicPlaceholder`;
  - `errors.topicRequired` = `manageExtras.required` (it registers the `manageExtras` catalogue);
  - the `topic` default is `null`.
- **`page.tsx`:** comment only. It still passes `topicFromParam(?topic)`.
- **Words:** `contactPage.form.topicPlaceholder` sits after `topicLabel` in every base language (60), and es-AR/PY/UY have "Elegí un tema…" in their own contactPage overrides. Every other regional file inherits from its parent. `split-messages.cjs` regenerated the catalogue; `--check` passes.
- **Harness re-pins** (§5): `scripts/contact-1.cjs`, `scripts/compare-autopublish-1.cjs`, `scripts/site-chrome-1.cjs`.
- **Reference manual:** one bullet under the V17.2 line in §48 "HatchGrab's own contact form". No version bump.

**"Choose a topic…" in each language:**

| | | | |
|---|---|---|---|
| en-GB Choose a topic… | am-ET ርዕስ ይምረጡ… | ar-AE اختر موضوعًا… | az-AZ Mövzu seçin… |
| bg-BG Изберете тема… | bn-BD একটি বিষয় বেছে নিন… | bs-BA Odaberite temu… | ca-AD Tria un tema… |
| cs-CZ Vyberte téma… | da-DK Vælg et emne… | de-DE Thema auswählen… | el-GR Επιλέξτε θέμα… |
| es-ES Elige un tema… | es-AR/PY/UY Elegí un tema… | et-EE Vali teema… | fi-FI Valitse aihe… |
| fil-PH Pumili ng paksa… | fr-FR Choisissez un sujet… | he-IL בחרו נושא… | hi-IN विषय चुनें… |
| hr-HR Odaberite temu… | hu-HU Válasszon témát… | hy-AM Ընտրեք թեմա… | id-ID Pilih topik… |
| is-IS Veldu efni… | it-IT Scegli un argomento… | ja-JP トピックを選択… | ka-GE აირჩიეთ თემა… |
| kk-KZ Тақырыпты таңдаңыз… | km-KH ជ្រើសរើសប្រធានបទ… | ko-KR 주제를 선택하세요… | lo-LA ເລືອກຫົວຂໍ້… |
| lt-LT Pasirinkite temą… | lv-LV Izvēlieties tēmu… | mk-MK Изберете тема… | mn-MN Сэдвээ сонгоно уу… |
| ms-MY Pilih topik… | nb-NO Velg et emne… | ne-NP विषय छान्नुहोस्… | nl-NL Kies een onderwerp… |
| pl-PL Wybierz temat… | pt-BR Escolha um assunto… | pt-PT Escolha um assunto… | ro-RO Alegeți un subiect… |
| ru-KZ Выберите тему… | si-LK මාතෘකාවක් තෝරන්න… | sk-SK Vyberte tému… | sl-SI Izberite temo… |
| sq-AL Zgjidhni një temë… | sr-RS Izaberite temu… | sv-SE Välj ett ämne… | sw-TZ Chagua mada… |
| ta-LK தலைப்பைத் தேர்ந்தெடுக்கவும்… | th-TH เลือกหัวข้อ… | tr-TR Bir konu seçin… | uk-UA Оберіть тему… |
| ur-PK موضوع منتخب کریں… | uz-UZ Mavzuni tanlang… | vi-VN Chọn chủ đề… | zh-HK / zh-TW 選擇主題… |

Only GB was checked on screen.

## 4. Proof (GB, desktop 1440 and 390 px)

**Where:** a production build of the changed tree, served by `next start` on port 3202 at the hatchgrab host.
- The dev server was down after the machine restarted at 08:54, and the brief says no dev-server restart.
- The build was made in its own clone under the disk-space guard (exit 0), never in the dev server's `.next`.
- In the browser, every request to `/api/contact` was blocked, so nothing could be sent. Each count below is 0.

**Records:**
- the text record: `docs/contact-1c/gb-check.txt`;
- screenshots (git-ignored, local only): `docs/contact-1c/contact-{1440,390}-{placeholder,required,required-blurred,comparison}.png`.

### 4.1 The form opens on the placeholder

At both widths, `/contact` opens with value "" and shows **"Choose a topic…"**. The option is disabled. After it come:
1. Signing up or getting set up
2. A question about HatchGrab
3. Help with my account
4. A correction to a comparison page
5. Something else

The server-rendered HTML has `<option value="" disabled="" selected="">Choose a topic…</option>`. The HEAD build, for comparison, rendered `<option value="signup" selected="">`.

### 4.2 "Required" when sending without a topic

At both widths, with name, email and message filled in and no topic chosen, pressing Send gives:
- **"Required"** under the dropdown, in #B42318 (`.cf-error`);
- `aria-invalid="true"` and `aria-describedby="cf-topic-error"` on the dropdown;
- focus on the dropdown;
- no other error;
- no request.

**The border.** While the dropdown has focus, it shows the orange focus ring. That is the existing rule for every field on this form: focus outranks the red border. Once focus moves away, the border is #C2410C, the same red as an empty name field (checked with everything empty).

**Choosing** "Signing up or getting set up" clears the error.

### 4.3 The "Report an error" link

At both widths:
- the GB comparison page `/uk/comparison/food-truck-ordering-system` has "Report an error" → `/contact?topic=comparison`;
- that address opens with **"A correction to a comparison page"** chosen.

No page errors at either width.

### 4.4 One test message through the contact harness's test path

`scripts/contact-1.cjs` section 2 sends through the real `submitContact`, with a fake database and the send mocked; nothing reaches hello@. The contact-1b message on "Signing up or getting set up" (topic chosen) still passes. The rendered email (`SHOW_SIGNUP_MAIL=1`):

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

**New in the same section: the server refusals.** No topic (''), no topic field at all, and `topic: 'pricing'` each give:
- 400 `invalid`, with `topicRequired`, `topicRequired` and `topicInvalid` respectively;
- nothing stored, nothing sent, no limit spent.

All pass.

### 4.5 tsc

`./node_modules/.bin/tsc --noEmit -p .` exits 0 with no output.

## 5. Harnesses: before and after

**Method:**
- **Before:** an APFS clone reset to HEAD 0298edc5. contact-1-screens ran on the unchanged tree.
- **After:** the changed tree.
- The before logs from contact-1b had been wiped when the machine restarted, so the clone gives a fresh before.
- I compared every result line and every failing line, ignoring run time and paths.

| Harness | Before | After |
|---|---|---|
| contact-1 | stops in §6 at `git show 7bc53b81:lib/delivery/rules.ts`; one ✗ before it (de-DE number format) | **same stop, same single ✗.** Every new and re-pinned check before the stop passes. |
| compare-autopublish-1 | 73 / 2 | 73 / 2, same failures (after its re-pin) |
| site-chrome-1 | 27 / 8 | 27 / 8, same failures (after its re-pin) |
| contact-1-screens | 19 / 0 | 19 / 0 (it passes `initialTopic: 'question'` itself; 28 pre-existing INVALID_MESSAGE log lines both times) |
| enquiries-backend-1 | 96 / 9 | 96 / 9 |
| demo-2 | 186 / 4 | 186 / 4 |
| faq-1 | 173 / 35 | 173 / 35 |
| inbox-1 / inbox-2 | 164 / 0, 46 / 0 | 164 / 0, 46 / 0 |
| cwv-2 | stops at `_lp-till-pack-2` | same |
| messages-split | 233 / 4 | 233 / 4 |
| language-phase-0 / -1e / -1e-tidy | 145/19, 1012/58, 55/96 | same |
| europe-languages-1 / compare-languages-1 | 352/75, 22/2 | same |

**Differences, named:**
1. **site-chrome-1** failed one more check: "/contact's own nav and three-link footer are gone (its form and words are untouched)". It pins `HatchGrabContactForm.tsx` byte for byte to site-chrome-1's starting commit. Re-pinned: it reverses contact-1c's four exact edits and still requires a byte match, so any other change to the form still fails it. Back to 27/8, same failures.
2. **compare-autopublish-1** pinned `topicFromParam('Cost Comparison') === CONTACT_TOPICS[0]`. It is now `=== null` (no topic chosen). Its check that `?topic=comparison` chooses the comparison topic is unchanged and passes.
3. **contact-1 re-pins**, marked ⚠️ RE-PINNED (contact-1c):
   - no ?topic= and Tally values → `null`;
   - the page renders the placeholder first (disabled, selected), with no topic selected;
   - the footer's "General Enquiry" link and an unknown topic show the placeholder;
   - en-GB `form.topicPlaceholder` is "Choose a topic…";
   - 32 → 33 form keys.

   New checks:
   - `topicRequired` vs `topicInvalid`;
   - the three server refusals;
   - `?topic=comparison` renders with the comparison topic chosen.

   ⚠️ The word and key-count checks sit after contact-1's existing §6 crash, so they don't run. The page-render checks (§4 and §5 of the harness) do run, and pass.

## 6. For you

- **Deploy:** this goes out with batch-2. No migration.
- **The dev server is not running** since the machine restarted at 08:54. I did not start it. Start it when you want it (`npm run dev`).
- **Old Tally-style links now show the placeholder,** not a pre-chosen topic. That covers the footer's "Contact", the cost comparison's link, "General Enquiry" and the rest. Only a link naming a topic chooses one.

## 7. Housekeeping

- **Commit:** one commit on `batch-2`, not pushed. It holds:
  - code (4 files);
  - 126 message files;
  - 3 harnesses;
  - the manual;
  - `docs/contact-1c/gb-check.txt`;
  - this report.
- **Secret scan** of the staged diff: 0 hits.
- **`.env`:** no `.env` file was opened, listed or read; builds and harnesses load what they need themselves. Both clones are deleted, with the `.env.local` copies they carried.
- **Servers:** the two `next start` servers I started (ports 3201 and 3202) are stopped.
- **No SQL run, no deploy, no push.**

## Undo (only if Dominic asks)

`git revert` the contact-1c commit. There is no database step.
