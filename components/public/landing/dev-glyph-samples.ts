// components/public/landing/dev-glyph-samples.ts — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md)
// 🔴 DEV ONLY — test fixtures for the /dev previews' ?lang=xx, never imported by a public page and NOT TRANSLATIONS (the translate-only-
// what's-used rule: the sections' words are translated later, in the message files). Only the HANDWRITTEN parts get a sample — the
// chalkboard's dishes and the social sketch's post — so the previews put real letters of each script where the handwriting font draws,
// which is what proves the font rules: Polish letters (ł, ś, ż) make the browser fetch Caveat's latin-ext file, Russian its cyrillic
// file; Greek, Japanese and Urdu are scripts Caveat does not draw, so the page's own font writes them and Caveat is never requested.
// Every other word stays English.
import type { ChalkboardDish } from './chalkboard-copy'

interface Sample { board: string; dishes: readonly string[]; post: { truck: string; when: string; rows: readonly { date: string; detail: string }[] } }

const SAMPLES: Readonly<Record<string, Sample>> = {
  pl: { board: 'MENU', dishes: ['Żurek', 'Pierogi ruskie', 'Gołąbki', 'Placki', 'Kiełbasa', 'Pączki', 'Śledź'],
    post: { truck: 'Pizza Łukasza', when: 'w tym tygodniu', rows: [{ date: 'Wt 8 gru', detail: '17–21 · Rynek Główny' }, { date: 'Czw 10 gru', detail: '12–15 · Dworcowa' }, { date: 'Sob 12 gru', detail: '10–14 · Targ Śląski' }] } },
  ru: { board: 'МЕНЮ', dishes: ['Борщ', 'Пельмени', 'Блины', 'Шашлык', 'Пирожки', 'Сырники', 'Квас'],
    post: { truck: 'Пицца Луки', when: 'на этой неделе', rows: [{ date: 'Вт 8 дек', detail: '17–21 · Рыночная пл.' }, { date: 'Чт 10 дек', detail: '12–15 · Вокзальная' }, { date: 'Сб 12 дек', detail: '10–14 · Ярмарка' }] } },
  el: { board: 'ΜΕΝΟΥ', dishes: ['Γύρος', 'Σουβλάκι', 'Μουσακάς', 'Σπανακόπιτα', 'Λουκουμάδες', 'Πατάτες', 'Τζατζίκι'],
    post: { truck: 'Πίτσα του Λούκα', when: 'αυτή την εβδομάδα', rows: [{ date: 'Τρ 8 Δεκ', detail: '17–21 · Πλατεία' }, { date: 'Πε 10 Δεκ', detail: '12–15 · Σταθμός' }, { date: 'Σα 12 Δεκ', detail: '10–14 · Λαϊκή' }] } },
  ja: { board: 'メニュー', dishes: ['たこ焼き', '焼きそば', 'からあげ', 'お好み焼き', 'ポテト', 'クレープ', 'ラムネ'],
    post: { truck: 'ルカのピザ', when: '今週', rows: [{ date: '12月8日(火)', detail: '17–21時 · 市場広場' }, { date: '12月10日(木)', detail: '12–15時 · 駅前通り' }, { date: '12月12日(土)', detail: '10–14時 · 朝市' }] } },
  ur: { board: 'مینو', dishes: ['بریانی', 'سموسے', 'چکن تکہ', 'پکوڑے', 'کباب', 'جلیبی', 'لسی'],
    post: { truck: 'لوکا پیزا', when: 'اس ہفتے', rows: [{ date: 'منگل 8 دسمبر', detail: '5–9 · مارکیٹ اسکوائر' }, { date: 'جمعرات 10 دسمبر', detail: '12–3 · اسٹیشن روڈ' }, { date: 'ہفتہ 12 دسمبر', detail: '10–2 · کسان منڈی' }] } },
}

const baseOf = (lang: string) => lang.toLowerCase().split(/[-_]/)[0]

/** The chalkboard's dishes and title with a language's sample names on the board (the card keeps its English names). */
export function sampleChalkboard<T extends { boardTitle: string; dishes: readonly ChalkboardDish[] }>(copy: T, lang: string): T {
  const s = SAMPLES[baseOf(lang)]
  if (!s) return copy
  return { ...copy, boardTitle: s.board, dishes: copy.dishes.map((d, i) => ({ ...d, board: s.dishes[i] ?? d.board })) }
}

/** The social sketch's post with a language's sample truck, week and rows. */
export function sampleWhatItDoes<T extends { social: { post: Sample['post'] } }>(copy: T, lang: string): T {
  const s = SAMPLES[baseOf(lang)]
  if (!s) return copy
  return { ...copy, social: { ...copy.social, post: s.post } }
}
