#!/usr/bin/env node
// scripts/faq-fixes-1.cjs — faq-fixes-1 (24 December 2026, docs/faq-fixes-1-report.md).
//   node scripts/faq-fixes-1.cjs                 (NO NETWORK, NO DATABASE — fixture rows and the three refused texts)
//   node scripts/faq-fixes-1.cjs today <file>    (Admin's summary line from a read-only snapshot — see the report §4)
//
//   1 · THE PLAN-NAME CHECK: the three refused Hatches Up answers (…5012 in th-TH, lo-LA, si-LK, 23 Dec 18:01 run — the stored
//       texts, verbatim) now pass; without the new ordinary words they fail exactly as the rows say; a translation that types a
//       plan name genuinely wrong (another plan's local name, an English plan name) still fails in those languages; the
//       exemption is per language (German, Czech unchanged).
//   2 · ADMIN'S COUNTER: a question counts only against the languages the translator translates (translatableLocales of the
//       switched-on countries — the translator's own function, not a copy); the five unused bases are neither "translating" nor
//       "failed"; a failure in a used language still counts; a stale used base still means "translating"; the public rule
//       (shownRow) is untouched and Admin passes the scope.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs') // temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'faq-fixes-1' })
const { REPO } = kit

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

// The switched-on countries' non-English locales on 24 December 2026 (country_settings, enabled — report §7 query 6) and their
// English ones; the five unused bases are absent from both.
const ENABLED = 'am-ET,ar-AE,ar-BH,ar-EG,ar-JO,ar-KW,ar-OM,ar-QA,ar-SA,az-AZ,bg-BG,bn-BD,bs-BA,ca-AD,cs-CZ,da-DK,de-AT,de-CH,de-DE,de-LI,el-CY,el-GR,es-AR,es-BO,es-CL,es-CO,es-CR,es-DO,es-EC,es-ES,es-GT,es-HN,es-MX,es-NI,es-PA,es-PE,es-PY,es-SV,es-UY,et-EE,fi-FI,fr-FR,fr-LU,fr-MA,fr-MC,fr-SN,fr-TN,he-IL,hr-HR,hu-HU,hy-AM,id-ID,is-IS,it-IT,ja-JP,ka-GE,kk-KZ,km-KH,ko-KR,lo-LA,lt-LT,lv-LV,mk-MK,mn-MN,ms-MY,nb-NO,ne-NP,nl-BE,nl-NL,pl-PL,pt-AO,pt-BR,pt-CV,pt-MZ,pt-PT,ro-RO,ru-KZ,si-LK,sk-SK,sl-SI,sq-AL,sr-RS,sv-SE,sw-TZ,th-TH,tr-TR,uk-UA,uz-UZ,zh-HK,zh-TW'.split(',').concat(['en-GB', 'en-US', 'en-IE', 'en-AU', 'en-NZ', 'en-CA'])
const UNUSED = ['fil-PH', 'hi-IN', 'ta-LK', 'ur-PK', 'vi-VN']
const worldOf = locales => ({ countries: locales.map((locale, i) => ({ settings: { countryCode: 'C' + i, locale }, apps: false })) })

;(async () => {
  const L = await kit.bundle('faqfix1', [
    "export { fieldProblem, itemProblem, ORDINARY_WORDS, ordinaryWordsOf, translationStatus, coveredBases, summarize, translatedBasesOf, translatorScopeOf, translatableLocales, shownRow, TRANSLATED_BASES, VISITOR_LOCALES_OF } from '@/lib/faq/translation'",
  ].join('\n'))
  const today = process.argv[2] === 'today'

  if (!today) {
    // ── 1 · the plan-name check ─────────────────────────────────────────────────────────────────────────────────────────
    head('1 · the plan-name check: the three refused Hatches Up answers pass; a wrong plan name still fails')
    const EN = {
      questionEn: 'How does HatchGrab compare with Hatches Up?',
      answerEn: 'HatchGrab has no monthly fee on {payg.name} ({payg.fee} on online orders), costs {pro.price} a month on {pro.name} (first {pro.included} of online orders included, then {pro.fee}) or {unlimited.price} a month on {unlimited.name} with no HatchGrab fee on online orders. Walk-up orders never carry a HatchGrab fee, and card processing fees apply to online orders. See [the UK comparison page]({comparison.url}) for Hatches Up’s current fees, sources and checked dates.',
      answerSinglePlanEn: null,
    }
    // The stored failed rows (faq_translations, …5012, status 'failed', 23 Dec 18:01:09 UTC), verbatim.
    const REFUSED = {
      'th-TH': { question: 'HatchGrab เปรียบเทียบกับ Hatches Up อย่างไร', answer: 'แพ็กเกจ {payg.name} ของ HatchGrab ไม่มีค่ารายเดือน ({payg.fee} สำหรับออเดอร์ออนไลน์) แพ็กเกจ {pro.name} ราคา {pro.price} ต่อเดือน (รวมออเดอร์ออนไลน์ {pro.included} แรก หลังจากนั้นคิด {pro.fee}) และแพ็กเกจ {unlimited.name} ราคา {unlimited.price} ต่อเดือน โดยไม่มีค่าธรรมเนียม HatchGrab สำหรับออเดอร์ออนไลน์ ออเดอร์หน้ารถไม่มีค่าธรรมเนียม HatchGrab เลย ส่วนออเดอร์ออนไลน์มีค่าธรรมเนียมการประมวลผลบัตร ดูค่าธรรมเนียมปัจจุบัน แหล่งที่มา และวันที่ตรวจสอบของ Hatches Up ได้ใน[หน้าเปรียบเทียบสำหรับสหราชอาณาจักร]({comparison.url})', reason: 'ไม่มีค่ารายเดือน' },
      'lo-LA': { question: 'HatchGrab ທຽບກັບ Hatches Up ເປັນແນວໃດ?', answer: 'ແພັກເກດ {payg.name} ຂອງ HatchGrab ບໍ່ມີຄ່າລາຍເດືອນ ({payg.fee} ສຳລັບອໍເດີ້ອອນລາຍ), ແພັກເກດ {pro.name} ລາຄາ {pro.price} ຕໍ່ເດືອນ (ລວມ {pro.included} ທຳອິດຂອງອໍເດີ້ອອນລາຍ ແລ້ວຈາກນັ້ນ {pro.fee}) ແລະ ແພັກເກດ {unlimited.name} ລາຄາ {unlimited.price} ຕໍ່ເດືອນ ໂດຍບໍ່ມີຄ່າທຳນຽມ HatchGrab ສຳລັບອໍເດີ້ອອນລາຍ. ອໍເດີ້ໜ້າຮ້ານບໍ່ມີຄ່າທຳນຽມ HatchGrab ຈັກເທື່ອ, ສ່ວນອໍເດີ້ອອນລາຍມີຄ່າທຳນຽມປະມວນຜົນບັດ. ເບິ່ງຄ່າທຳນຽມປັດຈຸບັນ, ແຫຼ່ງຂໍ້ມູນ ແລະ ວັນທີທີ່ກວດສອບຂອງ Hatches Up ໄດ້ທີ່ [ໜ້າປຽບທຽບຂອງສະຫະລາຊະອານາຈັກ]({comparison.url}).', reason: 'ບໍ່ມີຄ່າລາຍເດືອນ' },
      'si-LK': { question: 'HatchGrab, Hatches Up සමඟ සසඳන විට කෙසේද?', answer: 'HatchGrab හි {payg.name} සැලසුමට මාසික ගාස්තුවක් නැත (මාර්ගගත ඇණවුම් සඳහා {payg.fee}), {pro.name} සැලසුමට මසකට {pro.price} වේ (මාර්ගගත ඇණවුම් වලින් පළමු {pro.included} ඇතුළත්, ඉන්පසු {pro.fee}), {unlimited.name} සැලසුමට මසකට {unlimited.price} වන අතර මාර්ගගත ඇණවුම් සඳහා HatchGrab ගාස්තුවක් නැත. ස්ථානයේදී ලබා දෙන ඇණවුම් සඳහා HatchGrab ගාස්තුවක් කිසිවිටක නැත; මාර්ගගත ඇණවුම් සඳහා කාඩ් සැකසුම් ගාස්තු අදාළ වේ. Hatches Up හි වත්මන් ගාස්තු, ප්‍රභව සහ පරීක්ෂා කළ දිනයන් සඳහා [එක්සත් රාජධානි සසඳන පිටුව]({comparison.url}) බලන්න.', reason: 'මාසික ගාස්තුවක් නැත' },
    }
    // The plan names the translator refuses in a language (scripts/faq-translate/main.ts contextFactory): the public plans' English
    // names (plans table, 24 Dec) and the language's own, read from its messages file (planNames.<key>.name) — not typed here.
    const PUBLIC = ['payg', 'pro', 'unlimited'], ENGLISH = ['Pay as you go', 'Pro', 'Unlimited']
    const planNamesOf = locale => { const own = JSON.parse(read(`messages/${locale}.json`)).planNames ?? {}; return [...new Set([...ENGLISH, ...PUBLIC.map((k, i) => own[k]?.name ?? ENGLISH[i])])] }
    const rulesOf = (locale, ordinary = L.ordinaryWordsOf(locale)) => ({ planNames: planNamesOf(locale), ordinaryWords: ordinary, bannedLocal: [], minRatio: 0.25 })

    for (const [locale, tr] of Object.entries(REFUSED)) {
      const payg = JSON.parse(read(`messages/${locale}.json`)).planNames.payg.name
      t(`${locale}: the pay-as-you-go plan's own name is the very words "no monthly fee" (${payg})`, payg === tr.reason && tr.answer.includes(payg))
      t(`${locale}: the refused answer now passes the whole check (question and answer)`, L.itemProblem(EN, tr, rulesOf(locale)) === null, L.itemProblem(EN, tr, rulesOf(locale)))
      const before = L.itemProblem(EN, tr, rulesOf(locale, []))
      t(`${locale}: …without the new ordinary word it fails exactly as the stored row says`, before === `answer: the plan name "${tr.reason}" typed in (plan names come from live values)`, before)
      // Genuinely wrong: every token kept, but a plan name typed in as well.
      const unlimitedOwn = JSON.parse(read(`messages/${locale}.json`)).planNames.unlimited.name
      const wrongLocal = L.itemProblem(EN, { ...tr, answer: tr.answer + ` (${unlimitedOwn})` }, rulesOf(locale))
      t(`${locale}: typing the Unlimited plan's own name (${unlimitedOwn}) still fails`, wrongLocal === `answer: the plan name "${unlimitedOwn}" typed in (plan names come from live values)`, wrongLocal)
      const wrongEn = L.itemProblem(EN, { ...tr, answer: tr.answer.replace('{pro.name}', '{pro.name} Pro') }, rulesOf(locale))
      t(`${locale}: typing an English plan name ("Pro") still fails`, /the plan name "Pro" typed in/.test(wrongEn ?? ''), wrongEn)
      const wrongPayg = L.itemProblem(EN, { ...tr, answer: tr.answer.replace('{unlimited.name}', 'Pay as you go') }, rulesOf(locale))
      t(`${locale}: a plan name in place of its token still fails (the token check)`, /\{unlimited\.name\} must appear exactly once/.test(wrongPayg ?? ''), wrongPayg)
    }
    t('the ordinary words: Czech "Pro" as before, plus Thai, Lao and Sinhala "no monthly fee" — nothing else', JSON.stringify(L.ORDINARY_WORDS) === JSON.stringify({ cs: ['Pro'], th: ['ไม่มีค่ารายเดือน'], lo: ['ບໍ່ມີຄ່າລາຍເດືອນ'], si: ['මාසික ගාස්තුවක් නැත'] }), L.ORDINARY_WORDS)
    t('per language: German and Tamil (ta-LK, Sri Lanka\'s other language) have none; Czech keeps "Pro"', L.ordinaryWordsOf('de-DE').length === 0 && L.ordinaryWordsOf('ta-LK').length === 0 && JSON.stringify(L.ordinaryWordsOf('cs-CZ')) === '["Pro"]' && L.ordinaryWordsOf('th-TH')[0] === 'ไม่มีค่ารายเดือน')
    t('the hourly runner still passes each language\'s ordinary words', /ordinaryWords: ordinaryWordsOf\(locale\)/.test(read('scripts/faq-translate/main.ts')))

    // ── 2 · Admin's counter ─────────────────────────────────────────────────────────────────────────────────────────────
    head('2 · Admin\'s counter counts only the languages the translator translates')
    const scope = L.translatorScopeOf(worldOf(ENABLED))
    const bases = L.translatedBasesOf(scope)
    t(`the scope is the translator's own function: translatorScopeOf(world) = translatableLocales(the switched-on locales)`, JSON.stringify([...scope].sort()) === JSON.stringify([...L.translatableLocales(ENABLED)].sort()))
    t(`${bases.length} of ${L.TRANSLATED_BASES.length} bases counted today; the five unused (${UNUSED.join(', ')}) are not`, bases.length === L.TRANSLATED_BASES.length - 5 && UNUSED.every(u => L.TRANSLATED_BASES.includes(u) && !bases.includes(u)), { n: bases.length, missing: L.TRANSLATED_BASES.filter(b => !bases.includes(b)) })
    t('with no scope (a fixture, an old caller) every base counts, as before', L.translatedBasesOf().length === L.TRANSLATED_BASES.length)

    const H = 'h'.repeat(64), OLD = 'o'.repeat(64), ID = 'fa000002-0000-4000-8000-000000000025'
    const row = (locale, extra = {}) => ({ itemId: ID, sectionId: null, locale, question: 'q', answer: 'a', answerSinglePlan: null, title: null, sourceHash: H, model: 'x', translatedAt: '', status: 'ok', reason: null, ...extra })
    const usedFresh = bases.map(b => row(b))
    // …0025 as it stands: fresh in every used base, failed "not returned" in fil-PH, ta-LK, ur-PK, fresh in hi-IN and vi-VN.
    const like25 = [...usedFresh, ...['fil-PH', 'ta-LK', 'ur-PK'].map(l => row(l, { status: 'failed', reason: 'not returned by the model', question: null, answer: null })), row('hi-IN'), row('vi-VN')]
    const s25 = L.translationStatus(like25, H, scope), u25 = L.translationStatus(like25, H)
    t('old failed rows in unused bases no longer count: no failures, "Translations n/n up to date"', s25.failed.length === 0 && s25.fresh === s25.total && s25.total === bases.length, s25)
    t('…the same rows without the scope (the old count): 3 failed, out of all 59', u25.failed.length === 3 && u25.total === L.TRANSLATED_BASES.length, u25)
    const s23 = L.translationStatus(usedFresh, H, scope)
    t('a question missing only the unused bases is up to date, not "translating"', s23.fresh === s23.total && s23.failed.length === 0, s23)
    t('…without the scope it would read translating (54 of 59 — the old 23)', L.translationStatus(usedFresh, H).fresh === bases.length && L.translationStatus(usedFresh, H).total === 59)
    const withTh = usedFresh.map(r => (r.locale === 'th-TH' ? row('th-TH', { status: 'failed', reason: 'answer: the plan name "ไม่มีค่ารายเดือน" typed in (plan names come from live values)' }) : r))
    const sTh = L.translationStatus(withTh, H, scope)
    t('a failure in a used language (th-TH) still counts: "✕ 1 failed", th-TH not covered', sTh.failed.length === 1 && sTh.failed[0].locale === 'th-TH' && sTh.fresh === bases.length - 1, sTh)
    const stale = usedFresh.map(r => ({ ...r, sourceHash: OLD }))
    const sSt = L.translationStatus(stale, H, scope)
    t('a question whose English changed (every used row stale, like …5003) is "translating" (0/n), not failed', sSt.fresh === 0 && sSt.total === bases.length && sSt.failed.length === 0, sSt)
    const staleMx = [...usedFresh, row('es-MX', { sourceHash: OLD })]
    t('a stale row in a used regional variant (es-MX) still takes Spanish out of the count — the public page hides it', !L.coveredBases(staleMx, H, scope).includes('es-ES') && L.shownRow('es-MX', staleMx, H) === null)
    const staleUnusedVariant = [...usedFresh, row('en-PH', { sourceHash: OLD })]
    t('stale rows in locales no country uses change nothing', L.translationStatus(staleUnusedVariant, H, scope).fresh === bases.length)
    const sum = L.summarize(like25, H, scope)
    t('summarize carries the scoped count and still every fresh text for the preview (hi-IN included)', sum.total === bases.length && sum.failed.length === 0 && !!sum.text['hi-IN'] && sum.present.includes('fil-PH'))

    head('2b · wired where Admin reads it; the public pages untouched')
    const actions = read('lib/admin/faq-actions.ts'), tab = read('components/admin/FaqTab.tsx')
    t('listFaq passes the translator\'s scope from its world (switched-on countries only)', /translationSummaries\(sections, items, rows, translatorScopeOf\(world\)\)/.test(actions) && /countries: countries\.filter\(c => c\.enabled\)/.test(read('lib/admin/faq-store.ts')))
    t('Admin › FAQ no longer counts against TRANSLATED_BASES (the summary line, the languages chip, each badge)', !/TRANSLATED_BASES/.test(tab) && /languagesOf\(world\)/.test(tab) && /\(translations\[i\.id\]\?\.total \?\? languages\)/.test(tab) && /<TranslationChip status=\{item\.status\} summary=\{summary\} languages=\{languagesOf\(world\)\} \/>/.test(tab))
    t('the public FAQ code is unchanged (no scope in lib/faq/public.ts; shownRow has no scope)', !/translatorScopeOf|translatedBasesOf/.test(read('lib/faq/public.ts')) && /export function shownRow\(locale: string, rowsOfSource: FaqTranslationRow\[\], hash: string\)/.test(read('lib/faq/translation.ts')))
  } else {
    // ── today: the summary line from a read-only snapshot ───────────────────────────────────────────────────────────────
    // The file: { enabled: [locale…], items: [{ id, q, rows: "locale:f|x|s …" }] } — f fresh ok, x failed on the current hash,
    // s stale (another hash), from the report's query. Published items only.
    const snap = JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))
    const scope = L.translatorScopeOf(worldOf(snap.enabled))
    const H = 'h'.repeat(64)
    const rowsOf = it => it.rows.split(' ').filter(Boolean).map(p => { const [locale, st] = p.split(':'); return { itemId: it.id, sectionId: null, locale, question: 'q', answer: 'a', answerSinglePlan: null, title: null, sourceHash: st === 's' ? 'o'.repeat(64) : H, model: 'x', translatedAt: '', status: st === 'x' ? 'failed' : 'ok', reason: st === 'x' ? 'failed' : null } })
    const line = sc => {
      const st = snap.items.map(it => ({ it, s: L.translationStatus(rowsOf(it), H, sc) }))
      const failed = st.filter(x => x.s.failed.length), translating = st.filter(x => !x.s.failed.length && x.s.fresh < x.s.total)
      return { total: st[0]?.s.total, failed, translating, text: `✓ ${snap.items.length} published${translating.length ? ` · ● ${translating.length} translating` : ''}${failed.length ? ` · ✕ ${failed.length} with failed translations` : ''}` }
    }
    const before = line(undefined), after = line(scope)
    console.log(`before (all ${before.total} bases): ${before.text}`)
    console.log(`after  (${after.total} bases the translator translates): ${after.text}`)
    for (const x of after.translating) console.log(`  translating: …${x.it.id.slice(-4)} ${x.it.q} (${x.s.fresh}/${x.s.total})`)
    for (const x of after.failed) console.log(`  failed: …${x.it.id.slice(-4)} ${x.it.q} — ${x.s.failed.map(f => f.locale).join(', ')}`)
    return
  }

  console.log(`\n${pass} passed · ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
