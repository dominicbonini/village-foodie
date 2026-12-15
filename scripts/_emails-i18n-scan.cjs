// scripts/_emails-i18n-scan.cjs — emails-i18n-1 (15 December 2026): the static half of scripts/emails-i18n-1.cjs, shared so the audit and
// the check read the same rules. Finds user-facing English typed straight into an email template instead of a message key.
//
// What counts as a template: every template literal (`…`) in a listed file that contains an HTML tag, and every quoted `subject:`.
// In a template, ${…} spans (where keys are read), tags, attributes, comments and entities are removed; what is left is the text a
// reader sees. Any word of two or more Latin letters left there that is not on ALLOWED (brand names, a person's name, the store
// names) is English nobody translated.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')

/** Words a translated email may still show: brand and product names, the founder's first name, the stores' own names. */
const ALLOWED = new Set(['HatchGrab', 'hatchgrab', 'com', 'Dominic', 'App', 'Store', 'Google', 'Play', 'WhatsApp', 'Instagram', 'Facebook', 'Messenger'])

/** A `/` that opens a regular expression rather than dividing: the code before it ends in an operator, a bracket or `return`. */
function regexStarter(src, i) {
  let k = i - 1
  while (k >= 0 && /\s/.test(src[k])) k--
  if (k < 0) return true
  if ('(,=:[!&|?{};+-*%<>~^'.includes(src[k])) return true
  return /\b(return|typeof|in|of|case|do|else)$/.test(src.slice(Math.max(0, k - 8), k + 1))
}
/** The index just past a regular expression literal that starts at `i` (character classes and escapes respected; flags skipped). */
function regexEnd(src, i) {
  let j = i + 1, cls = false
  while (j < src.length && src[j] !== '\n') {
    const ch = src[j]
    if (ch === '\\') { j += 2; continue }
    if (ch === '[') cls = true
    else if (ch === ']') cls = false
    else if (ch === '/' && !cls) { j++; while (/[a-z]/i.test(src[j] || '')) j++; return j }
    j++
  }
  return i + 1   // not a regex after all (no closing slash on the line): treat the slash as a character
}

/** Every template literal in `src`, with its line, its raw text and the text a reader sees. Nested literals inside ${…} are found too. */
function templates(src) {
  const out = []
  const isRegexStart = i => regexStarter(src, i)
  const skipRegex = i => regexEnd(src, i)
  const walk = (from, depthStart) => {
    // find literals by a small scanner that skips strings and comments
    let i = from
    while (i < src.length) {
      const c = src[i]
      if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i + 2); if (i < 0) break; i += 2; continue }
      if (c === "'" || c === '"') { const q = c; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') i++; i++ } i++; continue }
      if (c === '`') { i = literal(i + 1); continue }
      if (c === '/' && isRegexStart(i)) { i = skipRegex(i); continue }
      i++
    }
    return depthStart
  }
  function literal(start) {
    let j = start, raw = '', visible = ''
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') { raw += src[j] + src[j + 1]; visible += src[j + 1]; j += 2; continue }
      if (src[j] === '$' && src[j + 1] === '{') {
        let k = j + 2, d = 1
        while (k < src.length && d > 0) {
          const ch = src[k]
          if (ch === '`') { k = literal(k + 1); continue }
          if (ch === "'" || ch === '"') { const q = ch; k++; while (k < src.length && src[k] !== q) { if (src[k] === '\\') k++; k++ } k++; continue }
          if (ch === '/' && src[k + 1] !== '/' && src[k + 1] !== '*' && regexStarter(src, k)) { k = regexEnd(src, k); continue }
          if (ch === '{') d++; else if (ch === '}') d--
          k++
        }
        raw += src.slice(j, k); visible += ' \u0000 '; j = k; continue
      }
      raw += src[j]; visible += src[j]; j++
    }
    const line = src.slice(0, start).split('\n').length
    out.push({ line, raw, visible })
    return j + 1
  }
  walk(0, 0)
  return out
}

/** The words a reader would see in a template's literal text (tags, comments, entities, CSS removed). */
function visibleWords(visible) {
  const text = visible
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
  return (text.match(/[A-Za-z][A-Za-z'’]+/g) || []).filter(w => !ALLOWED.has(w))
}

/**
 * Scan one file. `skip` lists text found in a literal (or subject) that marks it as admin-only (English by design); those are
 * reported as skipped, never as English.
 */
function scanFile(file, skip = []) {
  const src = fs.readFileSync(path.join(REPO, file), 'utf8')
  const found = [], skipped = []
  for (const tpl of templates(src)) {
    if (!/<[a-z][a-z0-9]*[\s>/]/i.test(tpl.visible)) continue        // not HTML: a URL, a class list, a log line
    const words = visibleWords(tpl.visible)
    if (!words.length) continue
    const why = skip.find(s => tpl.raw.includes(s))
    if (why) { skipped.push({ line: tpl.line, why, words: words.slice(0, 6) }); continue }
    found.push({ line: tpl.line, words: words.slice(0, 12), sample: tpl.visible.replace(/\s+/g, ' ').trim().slice(0, 140) })
  }
  // subject: '…' / subject: "…" / subject: `…` with words and no ${ at all — a typed subject line
  for (const m of src.matchAll(/\bsubject\s*:\s*(['"`])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
    const v = m[2]
    if (v.includes('${')) continue
    const words = (v.match(/[A-Za-z][A-Za-z'’]+/g) || []).filter(w => !ALLOWED.has(w))
    if (!words.length) continue
    const line = src.slice(0, m.index).split('\n').length
    const why = skip.find(s => v.includes(s) || src.split('\n')[line - 1].includes(s))
    if (why) { skipped.push({ line, why, words }); continue }
    found.push({ line, words, sample: `subject: ${v}` })
  }
  return { found, skipped }
}

module.exports = { scanFile, templates, visibleWords, ALLOWED }
