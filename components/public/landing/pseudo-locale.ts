// components/public/landing/pseudo-locale.ts — landing-sections-perf-1 (8 December 2026, docs/landing-sections-perf-1-report.md)
// 🔴 DEV ONLY — used by the /dev previews' ?pseudo=1, never by a public page. PSEUDO-LOCALISATION: every string of a copy object made about
// 35% longer and full of accents ("See your menu" → "[Šéé ýöûŕ ɱéñû ··· ·]"), so a layout can be checked for the longer words of other
// languages before any translation exists. Numbers are left alone (prices, the capacity counters) — and so, since
// landing-sections-design-2, are strings that are only a number or a time ("12:15", the collection slots): they are formatted values,
// not words to translate. Pure, no imports.

const ACCENTED: Record<string, string> = {
  a: 'å', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'î', j: 'ĵ', k: 'ķ', l: 'ļ', m: 'ɱ', n: 'ñ', o: 'ö', p: 'þ', q: 'ǫ', r: 'ŕ',
  s: 'š', t: 'ţ', u: 'û', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'Å', B: 'Ɓ', C: 'Ç', D: 'Ð', E: 'É', F: 'Ƒ', G: 'Ĝ', H: 'Ĥ', I: 'Î', J: 'Ĵ', K: 'Ķ', L: 'Ļ', M: 'Ṁ', N: 'Ñ', O: 'Ö', P: 'Þ', Q: 'Ǫ', R: 'Ŕ',
  S: 'Š', T: 'Ţ', U: 'Û', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž',
}

/** One string, ~35% longer: accented letters inside brackets, then padding in short words (so it can wrap, as real words do). */
export function pseudoString(text: string): string {
  if (!text.trim() || /^[\d\s:.,–-]+$/.test(text)) return text
  const accented = [...text].map(ch => ACCENTED[ch] ?? ch).join('')
  let pad = Math.max(2, Math.round(text.length * 0.35) - 2)
  const words: string[] = []
  while (pad > 0) { const n = Math.min(4, pad); words.push('·'.repeat(n)); pad -= n + 1 }
  return `[${accented} ${words.join(' ')}]`
}

/** Every string in a copy object, pseudo-localised; numbers, booleans and the object's shape unchanged. */
export function pseudoCopy<T>(value: T): T {
  if (typeof value === 'string') return pseudoString(value) as T
  if (Array.isArray(value)) return value.map(v => pseudoCopy(v)) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, pseudoCopy(v)])) as T
  return value
}
