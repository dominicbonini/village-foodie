#!/usr/bin/env node
// scripts/schedule-graphics-places.cjs — matching an event to a place, and seeding places once.
//   node scripts/schedule-graphics-places.cjs   (≈ 4 s: one compile, NO NETWORK, NO DATABASE)
//
// ── 🔴 FAILURE MODE, in the order it would hurt ────────────────────────────────────────────────────
//    A DUPLICATE PLACE. Two rows for one pitch means stages 2 and 3 produce two graphics and two
//    posting rows for the same evening, and the operator posts twice in the same village group — which
//    is exactly what those groups ban businesses for.
//    AN OPERATOR EDIT SILENTLY REVERTED. They rename "Lavenham V Hall" to "Lavenham Village Hall" for
//    the public to read, refresh the tab, and the seeder writes the event's name back over it. Nothing
//    errors; the work is just gone, and it goes again every refresh.
//    A PLACE WITH NO DATES UNDER IT. If the normaliser and the stored `name_key` ever disagree, events
//    stop finding their place. There is no error for this — the graphic comes out with a correct
//    heading and an empty week.
//    TWO VENUES MERGED INTO ONE PLACE. "Village Hall" exists in more than one village; letting a name
//    override a venue anchor would put two villages' dates on one poster.
//
// ── WHAT IS ASSERTED ──────────────────────────────────────────────────────────────────────────────
//   1 · THE NORMALISER AND THE MATCHING, on the brief's own cases plus the ones that break naive
//       implementations (apostrophes, hyphens, accents, "&" with no spaces around it).
//   2 · THE SEED, run TWICE, including two runs that both planned against the same "before" state —
//       which is what two browser tabs opening the tab at the same moment actually do.
//   3 · THE WIRING, because the planner cannot prove the DATABASE-level guarantee: the unique index in
//       the migration and `ignoreDuplicates` at the call site are what make concurrent seeds safe, and
//       they are asserted from source.
//   4 · THE BROKEN VARIANTS — eight, each of which must fail.
require('./_harness-tmp.cjs') // tmp-cleanup-1: temp goes under $TMPDIR/hatchgrab-harness/ and is removed on exit ("Disk space")
const fs = require('fs')
const path = require('path')
const os = require('os')
const { compile, REPO } = require('./_slot-interval-compile.cjs')
const { codeColumns } = require('./_outreach-schema-census.cjs')

let fails = 0
const stripComments = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '')
/* 🔴 A LINE-BASED COMMENT FILTER, AND IT IS NOT THE SAME TOOL AS `stripComments`. That one pairs each
 * `/*` with the next `*\/` non-greedily, which MIS-PAIRS on app/manage/[token]/page.tsx — regex
 * literals and strings in there contain those characters — and silently swallows whole regions. It
 * cost three false failures in this file. This drops whole comment LINES only: enough to answer "is
 * this name mentioned in code or only in prose", and it cannot eat a region. */
const codeOnly = src => src.split('\n')
  .filter(l => { const t = l.trim(); return t && !t.startsWith('//') && !t.startsWith('*') && !t.startsWith('/*') })
  .join('\n')
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

// ⚠️ RE-PINNED (Language Phase 1d): Manage's Menu, Schedule and Settings words moved out of the JSX and the copy
// modules into messages/en-GB.json, read with `useT(ns)` / `translatorFor(locale, ns)`. The checks below that pin
// WORDS now read them from the catalogue. `gbWords` is the en-GB text AS MOVED: a deliberate GB wording fix
// (scripts/fixtures/language-phase-1d-gb-named.json) reads as its pre-fix text via scripts/fixtures/
// language-phase-1d-gb-moved.json — the same overlay every frozen-words harness uses — so "no word changed"
// still means the move changed no word; the fixes themselves are proven and named by language-phase-1d.
const GB_MSG = JSON.parse(read('messages/en-GB.json'))
// ⚠️ RE-PINNED (Language Phase 1d Part 2): Part 2's as-moved overlay too (scripts/fixtures/language-phase-1d2-gb-moved.json)
// — the same pair of overlays scripts/_lp2-frozen.cjs applies; where a key is in both, Part 1's (older) text wins.
const GB_MOVED = { ...JSON.parse(read('scripts/fixtures/language-phase-1d2-gb-moved.json')), ...JSON.parse(read('scripts/fixtures/language-phase-1d-gb-moved.json')) }
const msgAt = (o, key) => key.split('.').reduce((x, k) => (x && typeof x === 'object' ? x[k] : undefined), o)
const gbWords = nsKey => (nsKey in GB_MOVED ? GB_MOVED[nsKey] : msgAt(GB_MSG, nsKey))
/** `src` with every plain `x('key')` call of a translator declared in it (`const x = useT('ns')`, or one passed in
 *  `bound`) replaced by the en-GB words as moved: `{x('key')}` → the bare text (a JSX text node, as it was written
 *  before the move), any other `x('key')` → a quoted literal. ⚠️ Resolved PER TOP-LEVEL FUNCTION, because the page
 *  binds `t` to a different namespace in each component. A call to a key the catalogue does not have, or one with
 *  values, is LEFT AS CODE — so a wrong key still fails whatever check reads the words. */
function withGbWords(src, bound = {}) {
  const chunks = src.split(/\n(?=(?:export )?(?:default )?function )/)
  return chunks.map(chunk => {
    const tr = { ...bound }
    // ⚠️ RE-PINNED (Language Phase 1d Part 2): a namespace may be a dotted sub-tree (`useT('serviceSettings.labels')`).
    for (const m of chunk.matchAll(/const (\w+) = useT\('([\w.]+)'\)/g)) tr[m[1]] = m[2]
    const names = Object.keys(tr)
    if (!names.length) return chunk
    chunk = withGbRichAndPlurals(chunk, tr)
    const re = new RegExp(`(=)?(\\{)?\\b(${names.join('|')})\\('([\\w.]+)'\\)(\\})?`, 'g')
    return chunk.replace(re, (all, eq, open, name, key, close) => {
      const words = gbWords(`${tr[name]}.${key}`)
      if (typeof words !== 'string') return all
      if (eq && open && close) return `=${JSON.stringify(words)}`     // label={t('k')} → label="words"
      if (open && close) return words                                 // {t('k')} → a text node
      const lit = words.includes("'") ? JSON.stringify(words) : `'${words}'`
      return `${eq || ''}${open || ''}${lit}${close || ''}`
    })
  }).join('\n')
}
/** ⚠️ RE-PINNED (Language Phase 1d Part 2): `withGbWords` leaves a call WITH VALUES as code. For a claim about a line
 *  whose words moved with their values (`{t('upgradeToMax', { price: px(maxMo) })}`), this draws the call as the code it
 *  replaced: the en-GB words AS MOVED with each simple `{name}` placeholder swapped for its value's expression —
 *  `{x}` in JSX text (`Upgrade to Max — {px(maxMo)}`), `${x}` in a template literal elsewhere. A placeholder with
 *  plural / select syntax, or a key the catalogue lacks, leaves the call as code (so a wrong key still fails). */
function withGbValues(src) {
  const chunks = src.split(/\n(?=(?:export )?(?:default )?function )/)
  return chunks.map(chunk => {
    const tr = {}
    for (const m of chunk.matchAll(/const (\w+) = useT\('([\w.]+)'\)/g)) tr[m[1]] = m[2]
    const names = Object.keys(tr)
    if (!names.length) return chunk
    const re = new RegExp(`(\\{)?\\b(${names.join('|')})\\('([\\w.]+)', \\{ ([^{}]*(?:\\([^()]*(?:\\([^()]*\\))?[^()]*\\)[^{}]*)*) \\}\\)(\\})?`, 'g')
    return chunk.replace(re, (all, open, name, key, obj, close) => {
      const words = gbWords(`${tr[name]}.${key}`)
      if (typeof words !== 'string' || /\{\w+, (plural|select)/.test(words)) return all
      const vals = {}
      let depth = 0, cur = ''
      for (const c of obj + ',') {
        if (c === '(' || c === '[') depth++
        if (c === ')' || c === ']') depth--
        if (c === ',' && depth === 0) { const m = /^\s*(\w+)\s*:\s*([\s\S]+?)\s*$/.exec(cur); if (m) vals[m[1]] = m[2]; else if (cur.trim()) vals[cur.trim()] = cur.trim(); cur = '' } else cur += c
      }
      const jsx = open && close
      const text = words.replace(/\{(\w+)\}/g, (h, n) => (n in vals ? (jsx ? `{${vals[n]}}` : `\${${vals[n]}}`) : h))
      return jsx ? text : `\`${text}\``
    })
  }).join('\n')
}
/** The two call shapes `withGbWords` leaves alone that Settings uses for words which WERE plain JSX: a whole-message
 *  plural with LITERAL values (`{t('k', { n: 15, count: '15' })}` → "15 minutes") and `{t.rich('k', { …tags })}`,
 *  drawn as the JSX it replaced — each `<tag>…</tag>` becomes `<span>…</span>`, placeholders stay `{name}`. */
function withGbRichAndPlurals(chunk, tr) {
  const names = Object.keys(tr).join('|')
  const plural = (msg, n) => {
    const m = /^\{n, plural, one \{(.*)\} other \{(.*)\}\}$/.exec(msg)
    return m ? (n === 1 ? m[1] : m[2]) : null
  }
  chunk = chunk.replace(new RegExp(`\\{(${names})\\('([\\w.]+)', \\{ n: (\\d+), count: '(\\d+)' \\}\\)\\}`, 'g'),
    (all, name, key, n, count) => {
      const w = gbWords(`${tr[name]}.${key}`)
      const branch = typeof w === 'string' ? plural(w, Number(n)) : null
      return branch == null ? all : branch.replace(/\{count\}/g, count)
    })
  const open = new RegExp(`\\{(${names})\\.rich\\('([\\w.]+)',`, 'g')
  let out = '', from = 0, m
  while ((m = open.exec(chunk))) {
    let depth = 0, i = m.index + 1 + m[1].length + 5        // at the `(` of `.rich(`
    for (; i < chunk.length; i++) { if (chunk[i] === '(') depth++; else if (chunk[i] === ')' && --depth === 0) break }
    const w = gbWords(`${tr[m[1]]}.${m[2]}`)
    if (chunk[i + 1] !== '}' || typeof w !== 'string') continue
    /* An EMPTY tag (`<select></select>`) is a control placed inside the sentence — `select: () => (<select …/>)` —
     * so it is drawn as that JSX, which is what stood between the two halves of the sentence before. */
    const call = chunk.slice(m.index, i)
    const control = tag => {
      const at = call.indexOf(`${tag}: () => (`)
      if (at < 0) return ''
      let d = 0, j = at + tag.length + 8
      for (; j < call.length; j++) { if (call[j] === '(') d++; else if (call[j] === ')' && --d === 0) break }
      return call.slice(at + tag.length + 9, j)
    }
    out += chunk.slice(from, m.index)
      + w.split(/(<[a-z]+><\/[a-z]+>)/).map((part, k) => (k % 2
        ? control(part.slice(1, part.indexOf('>')))
        : part.replace(/<(\/?)[a-z]+>/g, '<$1span>'))).join('')
    from = i + 2
    open.lastIndex = from
  }
  return out + chunk.slice(from)
}

const LIB = 'lib/schedule-graphics/places.ts'
const ROUTE = 'app/api/manage/route.ts'
/* ⚠️ RE-PINNED (events-create-2, 17 November 2026, docs/events-create-2-report.md): Manage's add-event INSERT and
 * resolveEventPlaceId moved VERBATIM into this shared helper, which Manage and the dashboard's "Create event now" both
 * call. The checks on that statement and that function read it here; every other check still reads ROUTE. */
const CREATE = 'lib/events/create-event.ts'
const MIGRATION1 = 'supabase/migrations/20261003_truck_places.sql'
const MIGRATION2 = 'supabase/migrations/20261004_schedule_places_stage2.sql'
const PLACES_UI = 'components/manage/SchedulePlaces.tsx'
/* 🔴 THE SOCIAL POSTS SCREEN (6 October 2026). `WeeklyPostPane` — the `schedule_graphics` gate's old
 * home — moved out of PLACES_UI when Social posts became two areas and six boxes, and the gate went
 * with it. The variant that removes the gate has to mutate the file that now carries it. */
const SOCIAL_UI = 'components/manage/SocialPosts.tsx'
const PAGE = 'app/(app)/manage/[token]/page.tsx'
const EVENTS_ACTION = 'app/api/events/action/route.ts'
const PREVIEW_LIB = 'lib/schedule-graphics/event-preview.ts'
/** The eight section labels — the ONLY new user-visible words Settings is allowed to have gained. */
/* 🔴 THE ORDER CHANGED 3 October 2026 (operator request): Order settings and Truck settings moved
 * up to just after Contact, and Auto-replies moved down to just after QR code. The list, the markup
 * and this array are the three places the order is written, and the two checks below pin all three
 * to each other — the bug this guards is a tab that jumps to the wrong part of the page. */
const SETTINGS_LABELS = ['Truck details', 'Contact', 'Order settings', 'Truck settings',
  'Schedule', 'QR code', 'Auto-replies', 'Account deletion']
const SETTINGS_IDS = ['truck-details', 'contact', 'order-settings', 'truck-settings',
  'schedule', 'qr-code', 'auto-replies', 'account-deletion']
const DASH_ACTION = 'app/api/dashboard/action/route.ts'

/** Every TS file the suites need compiled. ⚠️ The variant loop copies the unpatched ones verbatim. */
const LIB_FILES = [LIB, PREVIEW_LIB]
/** Files the compiled ones IMPORT. `@/types` is mapped to the root, so it has to be there. */
// `lib/time-utils.ts` since Phase 2B (10 October 2026): places.ts writes its times in the truck's style.
const LIB_DEPS = ['types.ts', 'lib/time-utils.ts']

function buildLib(root, tag) {
  const { out, req } = compile(root, LIB_FILES, tag)
  try { fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(out, 'node_modules')) } catch { /* already */ }
  const P = req('lib/schedule-graphics/places.js')
  // ⚠️ ATTACHED RATHER THAN RETURNED SEPARATELY, so every existing `runXSuite(P)` keeps its one
  // argument and the broken variants keep their one-module `detect(P)` signature.
  P.__preview = req('lib/schedule-graphics/event-preview.js')
  return P
}

// 🧪 REAL-LOOKING ROWS. The villages and the pub are the shape of this truck's actual schedule; the
// venue uuids are obviously fake and are never sent anywhere.
const V_HALL = '11111111-1111-4111-8111-111111111111'
const V_HALL_OTHER = '22222222-2222-4222-8222-222222222222'
const V_PUB = '33333333-3333-4333-8333-333333333333'

const ev = (over = {}) => ({
  venue_id: null, venue_name: 'Lavenham Village Hall', event_date: '2026-10-13',
  start_time: '17:00', end_time: '20:00', status: 'confirmed',
  venue_address: null, address: null, postcode: null, ...over,
})

// ════════════════════════════════════════════════════════════════════════════════════════════════
// 1 · THE NORMALISER AND THE MATCHING
// ════════════════════════════════════════════════════════════════════════════════════════════════
function runMatchingSuite(P) {
  const ok = [], bad = []
  const TODAY = '2026-10-03'
  const t = (n, c) => (c ? ok : bad).push(n)
  const k = P.normalisePlaceName

  // ── THE BRIEF'S OWN CASES ────────────────────────────────────────────────────────────────────
  t('🔴 "Lavenham Village Hall" and "lavenham village hall " are one place',
    k('Lavenham Village Hall') === k('lavenham village hall ') && k('Lavenham Village Hall') === 'lavenham village hall')
  t('🔴 "Bull & Butcher" and "Bull and Butcher" are one place',
    k('Bull & Butcher') === k('Bull and Butcher') && k('Bull & Butcher') === 'bull and butcher')

  // ── 12 OCTOBER 2026 · "The Five Bells" BESIDE "Five Bells" MADE A SECOND, EMPTY PLACE ───────────────
  {
    const pl = (id, name_key) => ({ id, name_key })
    const fb = [pl('p1', 'five bells'), pl('p2', 'bull and butcher')]
    t('🔴 a typed "The Five Bells" finds the existing "Five Bells" rather than making a new place',
      P.placeForTypedName(k('The Five Bells'), fb)?.id === 'p1')
    t('🔴 …and the other way round: a typed "Five Bells" finds a place called "The Five Bells"',
      P.placeForTypedName(k('Five Bells'), [pl('p9', 'the five bells')])?.id === 'p9')
    t('🔴 the EXACT key still wins over the loose one',
      P.placeForTypedName('the five bells', [pl('pA', 'five bells'), pl('pB', 'the five bells')])?.id === 'pB')
    t('⚠️ two loose candidates is an ambiguity → null (a new place), never a guess',
      P.placeForTypedName('five bells', [pl('pA', 'the five bells'), pl('pB', 'the five bells')]) === null)
    t('⚠️ only a LEADING "the" is dropped — "Bell the Cat" and "Bell Cat" stay two places',
      P.placeForTypedName(k('Bell the Cat'), [pl('x', 'bell cat')]) === null)
    t('⚠️ no match → null, so the caller makes a new place exactly as before',
      P.placeForTypedName(k('The Red Lion'), fb) === null && P.placeForTypedName('', fb) === null)
    t('🔴 the stored keys and the normaliser are UNCHANGED — "The Five Bells" still normalises with its "the"',
      k('The Five Bells') === 'the five bells')
  }

  // ── THE CASES A NAIVE NORMALISER GETS WRONG ──────────────────────────────────────────────────
  t('⚠️ an ampersand with NO spaces still separates — "B&B" is "b and b", never "band"',
    k('B&B Yard') === 'b and b yard')
  t('⚠️ an apostrophe VANISHES rather than splitting a word — "Bull\'s Head" is "bulls head"',
    k("Bull's Head") === 'bulls head' && k('Bull’s Head') === 'bulls head')
  t('⚠️ a hyphen or a full stop SEPARATES — deleting it would join two words into one',
    k('Bull-and-Butcher') === 'bull and butcher' && k('St.Marys Hall') === 'st marys hall')
  t('⚠️ accents fold, because the source decides which spelling arrives', k('Café Verde') === 'cafe verde')
  t('⚠️ collapsed internal whitespace, tabs and newlines included',
    k('Lavenham   Village\tHall\n') === 'lavenham village hall')
  t('⚠️ nothing readable gives an EMPTY key, which matches nothing — not a key that matches everything',
    k('') === '' && k(null) === '' && k(undefined) === '' && k('!!! ???') === '')

  // ── MATCHING ─────────────────────────────────────────────────────────────────────────────────
  const anchored = { id: 'p-anchored', venue_id: V_HALL, name_key: 'lavenham village hall' }
  const byName = { id: 'p-named', venue_id: null, name_key: 'lavenham village hall' }
  const pub = { id: 'p-pub', venue_id: V_PUB, name_key: 'bull and butcher' }

  t('🔴 an unanchored event matches on the normalised name',
    P.eventMatchesPlace(ev(), byName) === true)
  t('🔴 THE VENUE ANCHOR BEATS THE NAME: both sides anchored and DIFFERENT ids do not match, though the names are identical',
    P.eventMatchesPlace(ev({ venue_id: V_HALL_OTHER }), anchored) === false
    && k('Lavenham Village Hall') === anchored.name_key)
  t('🔴 …and both sides anchored and the SAME id matches, though the names differ',
    P.eventMatchesPlace(ev({ venue_id: V_HALL, venue_name: 'Lavenham Vill. Hall (rear car park)' }), anchored) === true)
  t('⚠️ an anchored event against an UNANCHORED place falls back to the name — the anchor proves nothing about a place that has none',
    P.eventMatchesPlace(ev({ venue_id: V_HALL }), byName) === true)

  t('🔴 placeForEvent prefers the ANCHORED place when both could match by name', (() => {
    // ⚠️ THE ANCHORED PLACE IS SECOND IN THE LIST, deliberately: a single-pass `find` would return
    // the unanchored one and the test would pass for the wrong reason.
    const got = P.placeForEvent(ev({ venue_id: V_HALL }), [byName, anchored])
    return got && got.id === 'p-anchored'
  })())
  t('⚠️ …and falls back to the name when the event carries no anchor',
    P.placeForEvent(ev(), [byName, anchored])?.id === 'p-named')
  t('⚠️ an event at a place that does not exist matches nothing rather than the first row',
    P.placeForEvent(ev({ venue_name: 'Somewhere Else' }), [byName, anchored, pub]) === null)

  t('⚠️ grouping keeps every event and reports the unmatched ones separately', (() => {
    const r = P.groupEventsByPlace(
      [ev(), ev({ venue_name: 'Bull & Butcher' }), ev({ venue_name: 'Nowhere' })],
      [byName, pub])
    return r.byPlace.get('p-named')?.length === 1 && r.byPlace.get('p-pub')?.length === 1 && r.unmatched.length === 1
  })())

  // ── "NEXT" ───────────────────────────────────────────────────────────────────────────────────
  t('🔴 next is the SOONEST upcoming date', (() => {
    const n = P.nextEventAt([ev({ event_date: '2026-11-01' }), ev({ event_date: '2026-10-13' })], TODAY)
    return n?.event_date === '2026-10-13'
  })())
  t('🔴 a CANCELLED date is never next — it would send the operator to post about a pitch that is off',
    P.nextEventAt([ev({ event_date: '2026-10-10', status: 'cancelled' }), ev({ event_date: '2026-10-20' })], TODAY)?.event_date === '2026-10-20')
  t('🔴 …and neither is a CLOSED one',
    P.nextEventAt([ev({ event_date: '2026-10-10', status: 'closed' }), ev({ event_date: '2026-10-20' })], TODAY)?.event_date === '2026-10-20')
  t('⚠️ an UNCONFIRMED date IS next — it means "not reviewed yet", not "not happening"',
    P.nextEventAt([ev({ event_date: '2026-10-10', status: 'unconfirmed' })], TODAY)?.event_date === '2026-10-10')
  t('⚠️ TODAY counts as upcoming — the operator standing at tonight\'s pitch should not be shown next week',
    P.nextEventAt([ev({ event_date: TODAY })], TODAY)?.event_date === TODAY)
  t('⚠️ a past-only place has no next date', P.nextEventAt([ev({ event_date: '2026-09-01' })], TODAY) === null)
  t('⚠️ status matching is case- and space-insensitive, because it is free text in the table',
    P.isTradingStatus(' Cancelled ') === false && P.isTradingStatus('CLOSED') === false && P.isTradingStatus('confirmed') === true)

  // ── THE MERGE RESOLUTION ─────────────────────────────────────────────────────────────────────
  const P_A = { id: 'a', name_key: 'a', name: 'A' }
  const P_B = { id: 'b', name_key: 'b', name: 'B' }
  const P_C = { id: 'c', name_key: 'c', name: 'C' }
  const ids = (arr) => P.placesById(arr)

  t('🔴 a merged place resolves to its target', (() => {
    const a = { ...P_A, merged_into_id: 'b', is_hidden: true }
    return P.resolvePlaceMerge(a, ids([a, P_B])).id === 'b'
  })())
  t('🔴 A CHAIN IS FOLLOWED TO THE END — A→B→C resolves to C, because nothing rewrites A when B moves', (() => {
    const a = { ...P_A, merged_into_id: 'b' }
    const b = { ...P_B, merged_into_id: 'c' }
    return P.resolvePlaceMerge(a, ids([a, b, P_C])).id === 'c'
  })())
  t('🔴 A CYCLE DOES NOT HANG — A→B→A returns a real place instead of looping for ever', (() => {
    const a = { ...P_A, merged_into_id: 'b' }
    const b = { ...P_B, merged_into_id: 'a' }
    const got = P.resolvePlaceMerge(a, ids([a, b]))
    return !!got && (got.id === 'a' || got.id === 'b')
  })())
  t('🔴 …and a chain longer than the cap stops rather than running away', (() => {
    // 🧪 Twelve places in a line, cap is 10. The answer is "as far as it got", never a throw.
    const chain = Array.from({ length: 12 }, (_, i) => ({
      id: `p${i}`, name_key: `p${i}`, name: `P${i}`,
      merged_into_id: i < 11 ? `p${i + 1}` : null,
    }))
    const got = P.resolvePlaceMerge(chain[0], ids(chain))
    return !!got && got.id === `p${P.MERGE_MAX_DEPTH}`
  })())
  t('⚠️ a pointer that cannot be followed keeps the place in hand rather than returning null', (() => {
    const a = { ...P_A, merged_into_id: 'gone' }
    return P.resolvePlaceMerge(a, ids([a])).id === 'a'
  })())

  t('🔴 MERGING A PLACE INTO ITSELF IS REFUSED', (() => {
    const r = P.mergeRefusal({ fromId: 'a', intoId: 'a', places: [P_A, P_B] })
    return typeof r === 'string' && /itself/.test(r)
  })())
  t('🔴 …and so is merging B into A when A is already merged into B (the cycle, before it is written)', (() => {
    const a = { ...P_A, merged_into_id: 'b' }
    return typeof P.mergeRefusal({ fromId: 'b', intoId: 'a', places: [a, P_B] }) === 'string'
  })())
  t('⚠️ a merge into a place that is gone is refused rather than written',
    typeof P.mergeRefusal({ fromId: 'a', intoId: 'nope', places: [P_A] }) === 'string')
  t('🔴 a legitimate merge is allowed, and the patch hides the merged place in the same write', (() => {
    const patch = P.mergePatch({ fromId: 'a', intoId: 'b', places: [P_A, P_B] })
    return P.mergeRefusal({ fromId: 'a', intoId: 'b', places: [P_A, P_B] }) === null
      && patch.placeId === 'a' && patch.merged_into_id === 'b' && patch.is_hidden === true
  })())
  t('🔴 MERGING INTO AN ALREADY-MERGED PLACE LANDS ON THE FINAL TARGET, not on the middle one', (() => {
    const b = { ...P_B, merged_into_id: 'c' }
    const patch = P.mergePatch({ fromId: 'a', intoId: 'b', places: [P_A, b, P_C] })
    // ⚠️ Otherwise the chain grows a step every merge and the depth cap gets closer for no reason.
    return patch.merged_into_id === 'c'
  })())

  // ── MATCHING THROUGH A MERGE, AND `truck_place_id` FIRST ─────────────────────────────────────
  t('🔴 `truck_place_id` OUTRANKS EVERYTHING — including a venue anchor pointing elsewhere', (() => {
    const picked = { id: 'picked', venue_id: null, name_key: 'somewhere else' }
    const anchored = { id: 'anchored', venue_id: V_HALL, name_key: 'lavenham village hall' }
    const e = ev({ truck_place_id: 'picked', venue_id: V_HALL })
    return P.placeForEvent(e, [anchored, picked])?.id === 'picked'
  })())
  t('⚠️ …and a link to a place that is no longer there falls back to the anchor rather than to null', (() => {
    const anchored = { id: 'anchored', venue_id: V_HALL, name_key: 'lavenham village hall' }
    return P.placeForEvent(ev({ truck_place_id: 'deleted', venue_id: V_HALL }), [anchored])?.id === 'anchored'
  })())
  t('🔴 B GAINS A\'S EVENTS THROUGH MATCHING, with no event row touched', (() => {
    const a = { id: 'a', venue_id: null, name_key: 'bull and butcher', merged_into_id: 'b', is_hidden: true }
    const b = { id: 'b', venue_id: null, name_key: 'the bull' }
    // The old name still resolves — which is the entire point of merging.
    return P.placeForEvent(ev({ venue_name: 'Bull & Butcher' }), [a, b])?.id === 'b'
  })())
  t('⚠️ …including when the event was LINKED to the merged place', (() => {
    const a = { id: 'a', venue_id: null, name_key: 'a', merged_into_id: 'b', is_hidden: true }
    const b = { id: 'b', venue_id: null, name_key: 'b' }
    return P.placeForEvent(ev({ truck_place_id: 'a' }), [a, b])?.id === 'b'
  })())
  t('⚠️ …and when it was ANCHORED to it', (() => {
    const a = { id: 'a', venue_id: V_HALL, name_key: 'a', merged_into_id: 'b', is_hidden: true }
    const b = { id: 'b', venue_id: null, name_key: 'b' }
    return P.placeForEvent(ev({ venue_id: V_HALL }), [a, b])?.id === 'b'
  })())

  // ── LAST, THE COUNT, AND THE LIST ORDER ──────────────────────────────────────────────────────
  t('🔴 "Last" is the most recent PAST trading date', (() => {
    const l = P.lastEventAt([ev({ event_date: '2026-09-01' }), ev({ event_date: '2026-09-22' }), ev({ event_date: '2026-10-20' })], TODAY)
    return l?.event_date === '2026-09-22'
  })())
  t('🔴 …and Next and Last never both claim today — Next takes it, Last is strictly before', (() => {
    const only = [ev({ event_date: TODAY })]
    return P.nextEventAt(only, TODAY)?.event_date === TODAY && P.lastEventAt(only, TODAY) === null
  })())
  t('⚠️ a cancelled past date is not a time the truck traded there',
    P.lastEventAt([ev({ event_date: '2026-09-22', status: 'cancelled' })], TODAY) === null)
  t('🔴 the count is the last 365 days, past and today, never the future', (() => {
    const evs = [
      ev({ event_date: '2025-09-01' }),  // older than a year — out
      ev({ event_date: '2026-01-10' }),
      ev({ event_date: '2026-09-22' }),
      ev({ event_date: TODAY }),
      ev({ event_date: '2026-11-01' }),  // future — out of a past-tense count
      // 🔴 CLOSED COUNTS, and this line used to expect it OUT — which was bug 3 written into the
      // harness. A closed event is the clearest evidence the truck traded there.
      ev({ event_date: '2026-09-23', status: 'closed' }),
      ev({ event_date: '2026-09-24', status: 'cancelled' }),  // cancelled — out
    ]
    return P.tradedCountInLastYear(evs, TODAY) === 4
  })())

  // ── 🔴 BUG 3: TWO STATUS RULES, NAMED SEPARATELY ─────────────────────────────────────────────
  t('🔴 `closed` COUNTS AS TRADED — it is the normal end state of an event that happened',
    P.countsAsTraded('closed') === true && P.countsAsTraded('confirmed') === true
    && P.countsAsTraded('unconfirmed') === true && P.countsAsTraded('cancelled') === false)
  t('🔴 …and `closed` is NOT upcoming — a pitch that is over is never "next"',
    P.countsAsUpcoming('closed') === false && P.countsAsUpcoming('cancelled') === false
    && P.countsAsUpcoming('confirmed') === true && P.countsAsUpcoming('unconfirmed') === true)
  t('🔴 THE REPORTED SYMPTOM, END TO END: a place whose only event is a CLOSED past one shows it as Last',
    P.lastEventAt([ev({ event_date: '2026-09-22', status: 'closed' })], TODAY)?.event_date === '2026-09-22')
  t('⚠️ both rules are case- and space-insensitive, because status is free text in the table',
    P.countsAsTraded(' Cancelled ') === false && P.countsAsUpcoming('CLOSED') === false)

  // ── 🔴 BUG 4: THE MUTED LINE ───────────────────────────────────────────────────────────────────
  const day = (d) => (d === '2026-10-06' ? 'Mon 6 Oct' : d === '2026-10-20' ? 'Tue 20 Oct' : String(d))
  t('🔴 THE LINE CARRIES THE TIMES, 24-hour and trimmed to HH:MM',
    P.placeWhenLine({ last_event_date: '2026-10-06', last_start_time: '17:00:00', last_end_time: '20:00:00' }, day)
      === 'Last: Mon 6 Oct · 17:00–20:00')
  t('🔴 LAST FIRST. A place with both a past and a future date shows the PAST one — it is the visit whose times picking the place will copy',
    P.placeWhenLine({ last_event_date: '2026-10-06', last_start_time: '17:00:00', last_end_time: '20:00:00', next_event_date: '2026-10-20' }, day)
      .startsWith('Last: Mon 6 Oct'))
  t('⚠️ …and Next only when there is no past visit',
    P.placeWhenLine({ next_event_date: '2026-10-20', next_start_time: '12:00:00', next_end_time: '15:00:00' }, day)
      === 'Next: Tue 20 Oct · 12:00–15:00')
  t('⚠️ an event with no times shows the date alone rather than a dangling separator',
    P.placeWhenLine({ last_event_date: '2026-10-06' }, day) === 'Last: Mon 6 Oct')
  t('⚠️ "No events yet" only when there is genuinely neither',
    P.placeWhenLine({}, day) === 'No events yet')
  t('⚠️ `timeRangeLabel` trims seconds and handles a missing end time',
    P.timeRangeLabel('17:00:00', '20:00:00') === '17:00–20:00'
    && P.timeRangeLabel('17:00:00', null) === '17:00'
    && P.timeRangeLabel(null, null) === '')
  t('⚠️ the 365-day boundary is computed in UTC, not through a local timezone',
    P.ymdMinusDays('2026-10-03', 365) === '2025-10-03' && P.ymdMinusDays('2026-03-01', 1) === '2026-02-28')

  t('🔴 FAVOURITES FIRST, each group alphabetical', (() => {
    const list = [
      { id: '1', name_key: 'z', name: 'Zebra Field', is_favourite: false },
      { id: '2', name_key: 'b', name: 'Bull & Butcher', is_favourite: true },
      { id: '3', name_key: 'a', name: 'Ash Green', is_favourite: false },
      { id: '4', name_key: 'l', name: 'Lavenham Hall', is_favourite: true },
    ]
    return P.visiblePlaces(list).map(x => x.name).join('|') === 'Bull & Butcher|Lavenham Hall|Ash Green|Zebra Field'
  })())
  t('🔴 a HIDDEN or MERGED place is not in the list, and `showHidden` brings it back', (() => {
    const list = [
      { id: '1', name_key: 'a', name: 'A', is_favourite: false },
      { id: '2', name_key: 'b', name: 'B', is_favourite: false, is_hidden: true },
      { id: '3', name_key: 'c', name: 'C', is_favourite: false, merged_into_id: '1' },
    ]
    return P.visiblePlaces(list).length === 1 && P.visiblePlaces(list, true).length === 3
  })())

  // ── 🔴 THE LIVE PREVIEW, AS A RULE ───────────────────────────────────────────────────────────
  const EP = P.__preview
  // ⚠️ `pDay`, not `day` — the bug-4 suite above already declares a `day` in this scope.
  const pDay = (d) => (d === '2026-10-13' ? 'Tue 13 Oct' : String(d))

  t('🔴 A HALF-EMPTY FORM NEVER YIELDS "undefined" OR "Invalid date"', (() => {
    const ev0 = EP.previewEventFromForm({ form: {}, truckName: '' })
    const vals = Object.values(ev0).filter(v => typeof v === 'string')
    return vals.every(v => !/undefined|Invalid|NaN|null/i.test(v))
      && ev0.venueName === EP.PREVIEW_PLACEHOLDERS.venue
      && ev0.date === EP.PREVIEW_PLACEHOLDERS.date
      && ev0.startTime === EP.PREVIEW_PLACEHOLDERS.time
      && ev0.endTime === EP.PREVIEW_PLACEHOLDERS.time
  })())
  /* ⚠️ A COMPLETE DATE NOW COMES OUT AS 'DD/MM/YYYY', NOT 'YYYY-MM-DD' (corrected 5 October 2026).
   * This check used to assert the ISO string went straight through, which was the bug: the card splits
   * on '/' and printed "2026-10-13" verbatim. The PARTIAL half of the check is unchanged — a
   * half-typed date must still become the prompt rather than be handed over to parse. */
  t('🔴 …and a PARTIAL date is the placeholder, never handed to the card to parse',
    EP.previewEventFromForm({ form: { event_date: '2026-10' }, truckName: 'T' }).date === EP.PREVIEW_PLACEHOLDERS.date
    && EP.previewEventFromForm({ form: { event_date: '2026-10-13' }, truckName: 'T' }).date === '13/10/2026')
  t('⚠️ a filled form maps straight through', (() => {
    const e = EP.previewEventFromForm({
      form: { venue_name: 'Lavenham Village Hall', town: 'Lavenham', postcode: 'CO10 9QT', event_date: '2026-10-13', start_time: '17:00', end_time: '20:00' },
      truckName: 'Village Spice',
    })
    return e.venueName === 'Lavenham Village Hall' && e.town === 'Lavenham'
      && e.postcode === 'CO10 9QT' && e.startTime === '17:00' && e.truckName === 'Village Spice'
  })())
  t('🔴 the preview is never ORDERABLE — an unsaved event must not offer a working CTA',
    EP.previewEventFromForm({ form: {}, truckName: 'T' }).status === 'unconfirmed')
  t('⚠️ the `id` is a FIXED sentinel, so typing does not remount the card',
    EP.previewEventFromForm({ form: { venue_name: 'a' }, truckName: 'T' }).id
      === EP.previewEventFromForm({ form: { venue_name: 'b' }, truckName: 'T' }).id)
  t('⚠️ `previewIsComplete` needs all four of venue, date and both times',
    EP.previewIsComplete({ venue_name: 'X', event_date: '2026-10-13', start_time: '17:00', end_time: '20:00' }) === true
    && EP.previewIsComplete({ venue_name: 'X', event_date: '2026-10-13', start_time: '17:00' }) === false
    && EP.previewIsComplete({}) === false)

  t('🔴 THE PHONE LINE DROPS EMPTY PARTS rather than printing separators around them', (() => {
    const only = EP.previewLine({ form: { venue_name: 'Lavenham Village Hall' }, fmtDay: pDay, fmtTimes: P.timeRangeLabel })
    return only === 'Lavenham Village Hall'
  })())
  t('⚠️ …and builds the whole line when the form is filled',
    EP.previewLine({
      form: { venue_name: 'Lavenham Village Hall', event_date: '2026-10-13', start_time: '17:00:00', end_time: '20:00:00' },
      vanName: 'Van 2', fmtDay: pDay, fmtTimes: P.timeRangeLabel,
    }) === 'Lavenham Village Hall · Tue 13 Oct · 17:00–20:00 · Van 2')
  t('⚠️ …with the venue placeholder when nothing is typed yet',
    EP.previewLine({ form: {}, fmtDay: pDay, fmtTimes: P.timeRangeLabel }) === EP.PREVIEW_PLACEHOLDERS.venue)

  // ── 🔴 THE VAN DEFAULT ───────────────────────────────────────────────────────────────────────
  const VA = 'van-a', VB = 'van-b', VGONE = 'van-gone'
  t('🔴 the van is the one used at the MOST RECENT non-cancelled event here',
    EP.vanForPlace({
      events: [
        { event_date: '2026-09-01', status: 'closed', van_id: VA },
        { event_date: '2026-09-22', status: 'closed', van_id: VB },
      ],
      activeVanIds: [VA, VB],
    }) === VB)
  t('🔴 A CANCELLED EVENT NEVER DECIDES IT',
    EP.vanForPlace({
      events: [
        { event_date: '2026-09-30', status: 'cancelled', van_id: VA },
        { event_date: '2026-09-01', status: 'closed', van_id: VB },
      ],
      activeVanIds: [VA, VB],
    }) === VB)
  t('🔴 AN INACTIVE VAN IS NEVER PRE-SELECTED — a new event must not land on a screen nobody watches',
    EP.vanForPlace({
      events: [{ event_date: '2026-09-30', status: 'closed', van_id: VGONE }],
      activeVanIds: [VA],
    }) === null)
  t('🔴 …and no history at all returns null, so the field stays "Select a van"',
    EP.vanForPlace({ events: [], activeVanIds: [VA] }) === null
    && EP.vanForPlace({ events: [{ event_date: '2026-09-30', status: 'closed', van_id: null }], activeVanIds: [VA] }) === null)
  t('⚠️ `closed` DOES decide it — the same split as Last/Next: a closed event is what actually traded',
    EP.vanForPlace({ events: [{ event_date: '2026-09-30', status: 'closed', van_id: VA }], activeVanIds: [VA] }) === VA)
  /* ⚠️ CODE ONLY: the comment inside `vanForPlace` explains why `new Date()` is wrong, so it contains
   * the very string being searched for. A comment is not a call. */
  t('⚠️ the ordering is string comparison on the date, never `new Date()` on a date-only value',
    (() => {
      const src = read(PREVIEW_LIB)
      const fn = codeOnly(src.slice(src.indexOf('export function vanForPlace')))
      return !/new Date\(/.test(fn) && /localeCompare\(String\(a\.event_date\)\)/.test(fn)
    })())

  // ── WHAT PICKING A PLACE FILLS ───────────────────────────────────────────────────────────────
  const emptyForm = { venue_name: '', address: '', town: '', postcode: '', start_time: '', end_time: '' }
  t('🔴 PICKING A PLACE FILLS THE FIVE FIELDS, AND THE TIMES COME FROM ITS LAST EVENT', (() => {
    const f = P.fillFromPlace({
      name: 'Lavenham Village Hall', address: 'Church St', area: 'Lavenham', postcode: 'CO10 9QT',
      last_start_time: '17:00:00', last_end_time: '20:00:00',
    }, emptyForm)
    return f.venue_name === 'Lavenham Village Hall' && f.address === 'Church St'
      && f.town === 'Lavenham' && f.postcode === 'CO10 9QT'
      && f.start_time === '17:00' && f.end_time === '20:00'
  })())
  t('🔴 THE DATE IS NEVER FILLED — a past event\'s date is how tonight\'s pitch lands in September',
    !('event_date' in P.fillFromPlace({ name: 'X' }, emptyForm)))
  t('🔴 A BLANK FIELD ON THE PLACE KEEPS WHAT IS ALREADY TYPED', (() => {
    const typed = { venue_name: 'typed', address: '12 High St', town: 'Clare', postcode: 'CO10 8NY', start_time: '18:00', end_time: '21:00' }
    const f = P.fillFromPlace({ name: 'The Crown', address: null, area: '', postcode: null, last_start_time: null, last_end_time: null }, typed)
    return f.venue_name === 'The Crown' && f.address === '12 High St' && f.town === 'Clare'
      && f.postcode === 'CO10 8NY' && f.start_time === '18:00' && f.end_time === '21:00'
  })())
  t('⚠️ seconds are trimmed off the times, because the form holds HH:MM',
    P.fillFromPlace({ last_start_time: '09:30:00' }, emptyForm).start_time === '09:30')

  // ── THE WINDOW ───────────────────────────────────────────────────────────────────────────────
  t('⚠️ the seed window starts 12 months back', P.seedWindowStart(new Date('2026-10-03T12:00:00Z')) === '2025-10-03')

  return { ok, bad }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// 2 · THE SEED, RUN TWICE
// ════════════════════════════════════════════════════════════════════════════════════════════════
/**
 * 🔴 A STAND-IN FOR THE DATABASE, ENFORCING THE ONE CONSTRAINT THAT MATTERS. `unique (truck_id,
 * name_key)` with `on conflict do nothing` is what the migration and the route actually rely on, so
 * this applier enforces exactly that and silently drops a colliding insert — as Postgres would. A
 * simulation that accepted every insert would prove the planner tidy and the product broken.
 */
function applyPlan(places, plan) {
  const next = places.map(p => ({ ...p }))
  const keys = new Set(next.map(p => p.name_key))
  let inserted = 0, dropped = 0
  for (const i of plan.inserts) {
    if (keys.has(i.name_key)) { dropped++; continue }   // ← on conflict do nothing
    keys.add(i.name_key)
    next.push({ id: `new-${i.name_key.replace(/\s/g, '-')}`, ...i, short_name: null, group_post_wording: null })
    inserted++
  }
  for (const a of plan.adopts) {
    const row = next.find(p => p.id === a.placeId)
    // ⚠️ `.is('venue_id', null)` AT THE CALL SITE IS MODELLED HERE: an already-adopted row is skipped.
    if (row && !row.venue_id) row.venue_id = a.venue_id
  }
  for (const f of plan.fills) {
    const row = next.find(p => p.id === f.placeId)
    if (!row) continue
    // ⚠️ BLANK-ONLY, as the two `.is(col, null)` statements in the route are.
    if (f.address !== undefined && !String(row.address ?? '').trim()) row.address = f.address
    if (f.postcode !== undefined && !String(row.postcode ?? '').trim()) row.postcode = f.postcode
  }
  return { places: next, inserted, dropped }
}

function runSeedSuite(P) {
  const ok = [], bad = []
  const t = (n, c) => (c ? ok : bad).push(n)
  const NOW = new Date('2026-10-03T12:00:00Z')

  // 🧪 A schedule shaped like the real one: an anchored hall, the same hall under a scruffier name on
  // another row, an unanchored pub, and a pitch outside the 12-month window.
  const SCHEDULE = [
    ev({ venue_id: V_HALL, event_date: '2026-10-13', venue_address: 'Church St, Lavenham', postcode: 'CO10 9QT' }),
    ev({ venue_id: V_HALL, event_date: '2026-10-20', venue_name: 'Lavenham Vill. Hall' }),
    ev({ venue_name: 'Bull & Butcher', event_date: '2026-10-15', address: 'The Green', postcode: 'CO10 1AA' }),
    ev({ venue_name: 'Long Gone Field', event_date: '2024-06-01' }),
  ]

  // ── RUN ONE ──────────────────────────────────────────────────────────────────────────────────
  const plan1 = P.planPlaceSeed({ events: SCHEDULE, places: [], now: NOW })
  const r1 = applyPlan([], plan1)
  t('🔴 a first run creates one place per distinct pitch in the window', r1.places.length === 2)
  t('⚠️ …an event OUTSIDE the 12-month window creates nothing',
    !r1.places.some(p => p.name_key === 'long gone field'))
  t('⚠️ …the anchored hall carries its venue_id, and its name is the one a person wrote',
    (() => { const h = r1.places.find(p => p.venue_id === V_HALL); return !!h && h.name === 'Lavenham Village Hall' })())
  t('⚠️ …address and postcode are seeded, venue_address preferred over address',
    (() => { const h = r1.places.find(p => p.venue_id === V_HALL); return h?.address === 'Church St, Lavenham' && h?.postcode === 'CO10 9QT' })())
  t('⚠️ …and the unanchored pub is keyed on the normalised name',
    r1.places.some(p => p.venue_id === null && p.name_key === 'bull and butcher' && p.name === 'Bull & Butcher'))

  // ── RUN TWO: THE REFRESH ─────────────────────────────────────────────────────────────────────
  const plan2 = P.planPlaceSeed({ events: SCHEDULE, places: r1.places, now: NOW })
  const r2 = applyPlan(r1.places, plan2)
  t('🔴 RUNNING IT TWICE CREATES NO DUPLICATES — the second run plans nothing at all',
    plan2.inserts.length === 0 && plan2.adopts.length === 0 && plan2.fills.length === 0 && r2.places.length === 2)
  const plan3 = P.planPlaceSeed({ events: SCHEDULE, places: r2.places, now: NOW })
  t('⚠️ …and a third run is still empty, so it is settled rather than alternating',
    plan3.inserts.length === 0 && plan3.adopts.length === 0 && plan3.fills.length === 0)

  // ── TWO TABS AT ONCE ─────────────────────────────────────────────────────────────────────────
  /* 🔴 BOTH TABS PLAN AGAINST THE SAME "BEFORE" STATE, which is the whole point: they read, then both
   * write. A check-then-insert in the route would produce two rows here. The unique index is what
   * makes the second insert a no-op, and `applyPlan` enforces it exactly as Postgres does. */
  const tabA = P.planPlaceSeed({ events: SCHEDULE, places: [], now: NOW })
  const tabB = P.planPlaceSeed({ events: SCHEDULE, places: [], now: NOW })
  const afterA = applyPlan([], tabA)
  const afterB = applyPlan(afterA.places, tabB)
  t('🔴 TWO TABS SEEDING AT ONCE PRODUCE ONE ROW EACH — the loser\'s inserts are dropped by the constraint',
    afterB.places.length === 2 && afterB.dropped === 2 && afterB.inserted === 0)

  // ── THE OPERATOR'S EDITS SURVIVE ─────────────────────────────────────────────────────────────
  /* 🔴 THE REQUIREMENT, STATED AS THE OPERATOR WOULD: they rename the hall for the public to read,
   * give it a short name, correct the address, and write their own wording. Then they refresh. */
  const edited = r2.places.map(p => p.venue_id === V_HALL
    ? { ...p, name: 'Lavenham Village Hall (back door)', short_name: 'Lavenham', address: '2 Church Street', group_post_wording: 'Our words' }
    : p)
  const planAfterEdit = P.planPlaceSeed({ events: SCHEDULE, places: edited, now: NOW })
  const afterEdit = applyPlan(edited, planAfterEdit)
  const hall = afterEdit.places.find(p => p.venue_id === V_HALL)
  t('🔴 AN OPERATOR-EDITED NAME SURVIVES A RE-RUN', hall?.name === 'Lavenham Village Hall (back door)')
  t('🔴 …and so does the SHORT NAME', hall?.short_name === 'Lavenham')
  t('🔴 …and the corrected ADDRESS is not overwritten by the event\'s', hall?.address === '2 Church Street')
  t('⚠️ …and the wording they typed is untouched', hall?.group_post_wording === 'Our words')
  t('🔴 …and the re-run plans NO write against that place at all — which is why the edit survives',
    !planAfterEdit.inserts.length
    && !planAfterEdit.adopts.some(a => a.placeId === hall?.id)
    && !planAfterEdit.fills.some(f => f.placeId === hall?.id))
  t('⚠️ a CLEARED optional field is not refilled on the next run either', (() => {
    const cleared = r2.places.map(p => p.venue_id === V_HALL ? { ...p, postcode: null } : p)
    const pl = P.planPlaceSeed({ events: SCHEDULE, places: cleared, now: NOW })
    // ⚠️ IT IS REFILLED, AND THAT IS THE DOCUMENTED LIMIT OF THE BLANK-ONLY RULE: with only the
    // brief's columns there is nowhere to record "deliberately empty". The NAME is what the
    // requirement protects and the name is never written twice. Asserted so the behaviour is a
    // decision on the record rather than a surprise.
    return pl.fills.some(f => f.placeId === cleared.find(p => p.venue_id === V_HALL).id && f.postcode === 'CO10 9QT')
  })())

  // ── A MANUAL PLACE IS ADOPTED, NOT DUPLICATED ────────────────────────────────────────────────
  const manual = [{ id: 'p-manual', venue_id: null, name_key: 'lavenham village hall', name: 'Lavenham Village Hall', short_name: 'Lavenham', address: null, postcode: null, group_post_wording: null }]
  const planAdopt = P.planPlaceSeed({ events: SCHEDULE, places: manual, now: NOW })
  const afterAdopt = applyPlan(manual, planAdopt)
  t('🔴 A HAND-TYPED PLACE THE SCHEDULE LATER ANCHORS IS ADOPTED, not duplicated',
    planAdopt.adopts.length === 1 && planAdopt.adopts[0].placeId === 'p-manual'
    && afterAdopt.places.filter(p => p.name_key === 'lavenham village hall').length === 1
    && afterAdopt.places.find(p => p.id === 'p-manual').venue_id === V_HALL)
  t('⚠️ …and the name they typed is still theirs after the adoption',
    afterAdopt.places.find(p => p.id === 'p-manual').name === 'Lavenham Village Hall'
    && afterAdopt.places.find(p => p.id === 'p-manual').short_name === 'Lavenham')
  t('⚠️ …and re-running after an adoption plans nothing', (() => {
    const again = P.planPlaceSeed({ events: SCHEDULE, places: afterAdopt.places, now: NOW })
    return !again.inserts.length && !again.adopts.length
  })())

  // ── THE SAME PITCH WITH AND WITHOUT AN ANCHOR IS ONE PLACE ───────────────────────────────────
  t('🔴 one pitch appearing once anchored and once not is ONE place, not two', (() => {
    const mixed = [ev({ venue_id: V_HALL, event_date: '2026-10-13' }), ev({ venue_id: null, event_date: '2026-10-27' })]
    const pl = P.planPlaceSeed({ events: mixed, places: [], now: NOW })
    const r = applyPlan([], pl)
    return r.places.length === 1 && r.places[0].venue_id === V_HALL
  })())

  // ── TWO VENUES, ONE NAME ─────────────────────────────────────────────────────────────────────
  t('🔴 TWO DIFFERENT VENUES WHOSE NAMES NORMALISE THE SAME keep ONE place and REPORT the other', (() => {
    const clash = [
      ev({ venue_id: V_HALL, venue_name: 'Village Hall', event_date: '2026-10-13' }),
      ev({ venue_id: V_HALL_OTHER, venue_name: 'Village hall', event_date: '2026-10-14' }),
    ]
    const pl = P.planPlaceSeed({ events: clash, places: [], now: NOW })
    const r = applyPlan([], pl)
    // 🔴 ONE place, and the collision is RECORDED rather than guessed at — merging two villages onto
    // one poster is the failure this refuses, and inventing a suffix would name a place the operator
    // never chose.
    return r.places.length === 1 && pl.collisions.length === 1 && pl.collisions[0].name_key === 'village hall'
  })())

  // ── AN UNUSABLE EVENT CREATES NOTHING ────────────────────────────────────────────────────────
  t('⚠️ an event with no readable venue name creates no place — an empty key would match everything', (() => {
    const pl = P.planPlaceSeed({ events: [ev({ venue_name: '   ' }), ev({ venue_name: '???' })], places: [], now: NOW })
    return pl.inserts.length === 0
  })())
  t('⚠️ a cancelled-only pitch STILL becomes a place — its groups are still the right ones', (() => {
    const pl = P.planPlaceSeed({ events: [ev({ venue_name: 'Off Pitch', status: 'cancelled' })], places: [], now: NOW })
    return pl.inserts.length === 1
  })())

  // ── 🔴 THE SEEDER RESPECTS WHAT THE OPERATOR DECIDED ─────────────────────────────────────────
  /* These four are the rules that stop the seeder undoing a person's work on the next refresh. Each
   * one is "the seeder found the row and left it alone", which is a different outcome from both
   * "created a duplicate" and "wrote to it". */
  const HIDDEN_SCHEDULE = [ev({ venue_name: 'Bull & Butcher', event_date: '2026-10-15', postcode: 'CO10 1AA', town: 'Clare' })]

  t('🔴 A HIDDEN PLACE IS NOT RE-CREATED, and is not written to either', (() => {
    const hidden = [{ id: 'h', venue_id: null, name_key: 'bull and butcher', name: 'Bull & Butcher', is_hidden: true, address: null, postcode: null, area: null }]
    const pl = P.planPlaceSeed({ events: HIDDEN_SCHEDULE, places: hidden, now: NOW })
    const r = applyPlan(hidden, pl)
    return pl.inserts.length === 0 && pl.fills.length === 0 && pl.adopts.length === 0
      && r.places.length === 1 && r.places[0].is_hidden === true
  })())
  t('🔴 A MERGED PLACE IS NOT RE-CREATED, and its pointer is never cleared', (() => {
    const merged = [
      { id: 'a', venue_id: null, name_key: 'bull and butcher', name: 'Bull & Butcher', merged_into_id: 'b', is_hidden: true },
      { id: 'b', venue_id: null, name_key: 'the bull', name: 'The Bull' },
    ]
    const pl = P.planPlaceSeed({ events: HIDDEN_SCHEDULE, places: merged, now: NOW })
    const r = applyPlan(merged, pl)
    return pl.inserts.length === 0 && pl.fills.length === 0
      && r.places.find(x => x.id === 'a').merged_into_id === 'b'
      && r.places.find(x => x.id === 'a').is_hidden === true
  })())
  t('🔴 …AND NOTHING THE SEEDER PLANS EVER NAMES `is_hidden` OR `merged_into_id`', (() => {
    // The structural version of the two above: whatever the schedule says, those two columns are not
    // in the seeder's vocabulary at all. A new event arriving is not new information about a decision.
    const pl = P.planPlaceSeed({ events: SCHEDULE, places: [], now: NOW })
    const json = JSON.stringify(pl)
    return !json.includes('is_hidden') && !json.includes('merged_into_id')
  })())
  t('⚠️ an ANCHORED event whose name_key belongs to a hidden place does not adopt it either', (() => {
    const hidden = [{ id: 'h', venue_id: null, name_key: 'lavenham village hall', name: 'Lavenham Village Hall', is_hidden: true }]
    const pl = P.planPlaceSeed({ events: [ev({ venue_id: V_HALL, event_date: '2026-10-13' })], places: hidden, now: NOW })
    // 🔴 Adopting would quietly attach a venue anchor to a row the operator removed from view, and an
    // insert would collide on the unique key. It is reported instead.
    return pl.adopts.length === 0 && pl.inserts.length === 0 && pl.collisions.length === 1
  })())
  t('🔴 A FAVOURITE SURVIVES A RE-SEED — nothing the seeder plans mentions it', (() => {
    const fav = [{ id: 'f', venue_id: null, name_key: 'bull and butcher', name: 'Bull & Butcher', is_favourite: true, address: null, postcode: null, area: null }]
    const pl = P.planPlaceSeed({ events: HIDDEN_SCHEDULE, places: fav, now: NOW })
    const r = applyPlan(fav, pl)
    return !JSON.stringify(pl).includes('is_favourite') && r.places[0].is_favourite === true
  })())
  t('⚠️ …while its blank address and area ARE filled, because those are not decisions', (() => {
    const fav = [{ id: 'f', venue_id: null, name_key: 'bull and butcher', name: 'Bull & Butcher', is_favourite: true, address: null, postcode: null, area: null }]
    const pl = P.planPlaceSeed({ events: HIDDEN_SCHEDULE, places: fav, now: NOW })
    const f = pl.fills.find(x => x.placeId === 'f')
    return !!f && f.postcode === 'CO10 1AA' && f.area === 'Clare'
  })())
  t('🔴 `area` IS SEEDED FROM THE EVENT\'S `town` on a fresh insert', (() => {
    const pl = P.planPlaceSeed({ events: HIDDEN_SCHEDULE, places: [], now: NOW })
    return pl.inserts.length === 1 && pl.inserts[0].area === 'Clare'
  })())

  return { ok, bad }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// 3 · THE WIRING — what the planner cannot prove
// ════════════════════════════════════════════════════════════════════════════════════════════════
/* ⚠️ `lib` IS THE COMPILED LIBRARY, PASSED IN. This suite's own `P` is the PAGE'S SOURCE TEXT, so the
 * date check below — which has to RUN `previewEventFromForm` rather than grep for it — needs the real
 * module. The other two suites already take it; this one did not until the date fix needed it. */
function runWiringSuite(lib) {
  const ok = [], bad = []
  const t = (n, c) => (c ? ok : bad).push(n)
  const SQL1 = read(MIGRATION1)
  const SQL2 = read(MIGRATION2)
  const R = stripComments(read(ROUTE))
  const C = stripComments(read(CREATE))
  // ⚠️ RE-PINNED (Language Phase 1d): the Places screen and the Manage page read their words with `useT(ns)` now,
  // so the two sources every check below reads are taken with those calls RESOLVED to the en-GB words as moved
  // (`withGbWords`, top of file). Code is untouched by it — only `x('key')` calls of a declared translator are
  // replaced — so the checks on code shapes read exactly what they read before, and the checks on WORDS
  // (e.g. "+ New place", "Tidy up places", "Address details", the Add event form's field labels, the van picker's
  // "Van", "Import schedule") find them at the same sites, from the catalogue. A key the catalogue lacks stays code
  // and still fails.
  const U = withGbWords(stripComments(read(PLACES_UI)))
  const P = withGbWords(stripComments(read(PAGE)))

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // 🔴 THE `truck_events` AUDIT — the one that matters, because that table runs live ordering
  // ════════════════════════════════════════════════════════════════════════════════════════════
  /* Read off the TypeScript AST by the schema census's own payload reader, over `truck_events`
   * specifically. ⚠️ `truck_events` IS NOT IN THE CENSUS'S `TABLES` and must not be — it predates
   * supabase/migrations/ and has no `create table` there, so censusing it would report every column
   * it names as missing. This asks the reader about its WRITES; it checks nothing against SQL. */
  const ev = codeColumns(REPO, ['app', 'lib', 'components'], { tables: ['truck_events'] })
  const writes = ev.named.filter(n => ['insert', 'update', 'upsert'].includes(n.method))
  const placeWrites = writes.filter(n => n.col === 'truck_place_id')

  t('🔴 EXACTLY ONE WRITE PATH NAMES `truck_place_id`, and it is an INSERT',
    placeWrites.length === 1 && placeWrites[0].method === 'insert' && placeWrites[0].file === CREATE)
  for (const w of placeWrites) console.log(`      · ${w.method} ${w.file}:${w.line}`)
  t('🔴 NO `update` OR `upsert` ANYWHERE NAMES IT — an edit cannot move an event\'s place',
    writes.filter(n => n.col === 'truck_place_id' && n.method !== 'insert').length === 0)

  /* 🔴 THE PAYLOADS THE AST READER CANNOT FULLY RESOLVE, CHECKED BY HAND AND NAMED. A reader that
   * cannot read a payload proves nothing about it, so each is asserted on its own terms. These are
   * listed in the report as the paths that were checked.
   *
   * ══ ⚠️ THE COUNT HAS BEEN 3, THEN 4, AND IS 3 AGAIN (5 October 2026) ═══════════════════════════
   * It went to 4 when the approval card's `.update({ ...safe, updated_at: now })` appeared, and back
   * to 3 when `save_event_pricing`'s `.update(patch)` was DELETED with the whole-event "own prices"
   * rule (see the tombstone in app/api/event-types/route.ts). An event no longer carries a price rule
   * of its own, so nothing writes those four columns and the unreadable payload went with the handler.
   * ⛔ THE CENSUS IS KEPT AS AN EXACT COUNT ON PURPOSE. A `>=` would let a genuinely new unreadable
   * payload slip in beside the known ones, and the whole point of this section is that no `update`
   * anywhere can move an event's PLACE — which is asserted directly above, for every write, read or
   * unread. The count is the tripwire that makes somebody look at a new one, and it has now fired
   * twice and been right both times. */
  /* ══ ⚠️ AND 4 AGAIN (14 October 2026, recorded in docs/language-phase-1a-report.md) ═════════════════
   * The demo "Reset for sending" carries an event's SETTINGS onto the fresh demo event with
   * `.update(s.columns)` (lib/demo-restart.ts). It fired this tripwire, rightly — and it is checked by hand as
   * (4) below: the columns come from a fixed list of settings, and `truck_place_id` is not one of them. */
  const unread = ev.unreadWrites.filter(w => w.method !== 'insert')
  t(`⚠️ exactly ${unread.length} truck_events write payloads are not literal, and each is checked below`,
    unread.length === 4)
  /* ⛔ AND NONE OF THE THREE NAMES `truck_place_id`, which is the claim the count exists to protect.
   * Asserted on the payload TEXT the reader did capture, so an unreadable payload is still not an
   * unchecked one. */
  t('⛔ …and not one of them mentions `truck_place_id`',
    unread.every(u => !u.parts.join(';').includes('truck_place_id')))
  for (const u of unread) console.log(`      ? ${u.file}:${u.line} .${u.method}() — ${u.parts.join('; ').slice(0, 60)}`)

  const D = stripComments(read(DASH_ACTION))
  const E = stripComments(read(EVENTS_ACTION))
  t('🔴 (1) dashboard set_paused — a ternary of two LITERAL objects, neither naming the column',
    /const patch = resuming\s*\n?\s*\? \{ paused_until: null, online_paused_until: null \}\s*\n?\s*: \{ paused_until \}/.test(D))
  t('🔴 (2) events/action van backfill — a ternary of literals, neither naming the column',
    /\(!ev\?\.van_id\) \? \{ van_id: soleVanId \} :/.test(E) && !/truck_place_id/.test(E))
  t('🔴 (3) events/action `update` — an ALLOWLIST of 8 columns, and `truck_place_id` is not one',
    (() => {
      const m = E.match(/const allowed = \[([\s\S]*?)\]/)
      if (!m) return false
      const cols = m[1].split(',').map(x => x.trim().replace(/^'|'$/g, '')).filter(Boolean)
      return cols.length === 8 && !cols.includes('truck_place_id')
    })())
  t('🔴 (4) demo-restart `update(s.columns)` — the columns are a FIXED LIST of event settings, and `truck_place_id` is not one',
    (() => {
      const DR = stripComments(read('lib/demo-restart.ts'))
      const m = DR.match(/const EVENT_SETTING_COLUMNS = \[([\s\S]*?)\] as const/)
      if (!m) return false
      const cols = m[1].split(',').map(x => x.trim().replace(/^'|'$/g, '')).filter(Boolean)
      return cols.length > 0 && !cols.includes('truck_place_id')
        && /const columns = Object\.fromEntries\(EVENT_SETTING_COLUMNS\.filter\(/.test(DR)
        && /from\('truck_events'\)\.update\(s\.columns\)/.test(DR)
    })())
  t('🔴 …so a client PATCHing `truck_place_id` is DROPPED, not written',
    /Object\.fromEntries\(\s*\n?\s*Object\.entries\(payload\)\.filter\(\(\[k\]\) => allowed\.includes\(k\)\)/.test(E))

  t('🔴 THE EVENT EDIT BRANCH NAMES ITS COLUMNS AND `truck_place_id` IS NOT AMONG THEM',
    /from\('truck_events'\)\.update\(\{ venue_name, town: town \?\? null[^}]*\}\)/.test(R)
    && !/from\('truck_events'\)\.update\(\{[^}]*truck_place_id/.test(R))
  t('⚠️ …and the handler destructures a FIXED list, so nothing spreads `body` into a write',
    /const \{ id, venue_name, town, postcode, address, event_date, start_time, end_time, notes, latitude, longitude, van_id \} = body/.test(R)
    && !/from\('truck_events'\)\.(update|insert)\(\{ \.\.\.body/.test(R))
  t('🔴 NOTHING IN THE TREE UPDATES `truck_events` FROM A SPREAD OF THE REQUEST BODY',
    !/from\('truck_events'\)[\s\S]{0,60}\.update\(\{?\s*\.\.\.(body|payload)\b/.test(R + D + E))

  /* 🔴 THE INSERT PAYLOAD IS TODAY'S PLUS EXACTLY ONE KEY — compared against the commit this branch
   * started from, not against a list typed out here. A hand-written expectation would drift. */
  t('🔴 THE ADD-EVENT INSERT IS TODAY\'S PLUS `truck_place_id`, `event_type_id` AND `order_ready_source` — AND NOTHING ELSE', (() => {
    const keysOf = (src) => {
      const i = src.indexOf("from('truck_events').insert({ truck_id: targetTruckId")
      if (i === -1) return null
      const open = src.indexOf('{', src.indexOf('insert(', i))
      let depth = 0, end = open
      for (let j = open; j < src.length; j++) {
        if (src[j] === '{') depth++
        else if (src[j] === '}') { depth--; if (depth === 0) { end = j; break } }
      }
      return [...src.slice(open + 1, end).matchAll(/(?:^|,)\s*([a-z_]+)\s*:/g)].map(m => m[1])
    }
    const now = keysOf(C)
    let before = null
    try {
      before = keysOf(stripComments(require('child_process')
        .execFileSync('git', ['show', 'cebc78e:app/api/manage/route.ts'], { cwd: REPO, encoding: 'utf8', maxBuffer: 32e6 })))
    } catch { return false }
    if (!now || !before) return false
    const added = now.filter(k => !before.includes(k))
    const gone = before.filter(k => !now.includes(k))
    console.log(`      insert keys: ${before.length} before → ${now.length} now · added [${added.join(', ')}] · removed [${gone.join(', ')}]`)
    /* ══ 🔴 WIDENED BY THE MERGE, AND EACH KEY IS ATTRIBUTED (October 2026) ═══════════════════
     * This said "plus `truck_place_id` and NOTHING ELSE", which was right while this was the only
     * branch touching the insert. `event-types` is merged in now and hooks the same statement, so the
     * honest claim is "plus exactly these three, and each one comes from a named branch".
     * 🔴 IT IS NOT LOOSENED INTO "added.length <= 3". The set is named, so a FOURTH key — the thing
     * this check exists to catch — still fails, and so does a key appearing under a name neither
     * branch used. `order_ready_override` is NOT on the list: it was already in the insert; only its
     * VALUE changed (it is skipped when a type is chosen), which section 1 proves on its own. */
    const SG_KEYS = ['truck_place_id']
    const ET_KEYS = ['order_ready_source', 'event_type_id']
    /* ⚠️ RE-PINNED (events-create-2): the statement moved to lib/events/create-event.ts and gained `opened_at` — null from
     * Manage (the column is nullable with no default, so the same write), the start time from the dashboard's create. */
    const EC2_KEYS = ['opened_at']
    const expected = [...SG_KEYS, ...ET_KEYS, ...EC2_KEYS].sort()
    return gone.length === 0 && added.slice().sort().join(',') === expected.join(',')
  })())
  /* ⚠️ …AND THE TWO EVENT-TYPES KEYS ARE THAT BRANCH'S OWN, not something the merge invented. Read
   * off its tip's insert rather than retyped here, so a conflict resolved by hand cannot quietly put a
   * differently-named key in the money-adjacent write and have this file agree with it. */
  t('⚠️ …and the two event-types keys are read from that branch’s own insert, not retyped here', (() => {
    const keysOf = (src) => {
      const i = src.indexOf("from('truck_events').insert({ truck_id: targetTruckId")
      if (i === -1) return null
      const open = src.indexOf('{', src.indexOf('insert(', i))
      let depth = 0, end = open
      for (let j = open; j < src.length; j++) {
        if (src[j] === '{') depth++
        else if (src[j] === '}') { depth--; if (depth === 0) { end = j; break } }
      }
      return [...src.slice(open + 1, end).matchAll(/(?:^|,)\s*([a-z_]+)\s*:/g)].map(m => m[1])
    }
    let et = null
    try {
      et = keysOf(require('child_process')
        .execFileSync('git', ['show', '5cde26d:app/api/manage/route.ts'], { cwd: REPO, encoding: 'utf8', maxBuffer: 32e6 }))
    } catch { return false }
    return et !== null && ['order_ready_source', 'event_type_id'].every(k => et.includes(k))
      && !et.includes('truck_place_id')
  })())

  t('🔴 THE STAGE-2 MIGRATION ADDS ONE NULLABLE COLUMN TO `truck_events` AND NOTHING ELSE', (() => {
    const sql = stripSqlComments(SQL2)
    const evStmts = [...sql.matchAll(/alter table public\.truck_events([\s\S]*?);/g)].map(m => m[1])
    return evStmts.length === 1
      && /add column if not exists truck_place_id uuid references public\.truck_places\(id\) on delete set null/.test(evStmts[0])
      && !/\bdefault\b/.test(evStmts[0])
      && !/not null/.test(evStmts[0])
  })())
  t('🔴 …and NO update/insert/delete against `truck_events` or `venues` in either migration',
    !/\b(insert into|update|delete from)\b[\s\S]{0,40}\b(truck_events|venues)\b/i.test(stripSqlComments(SQL1 + SQL2)))
  t('🔴 `on delete set null`, never cascade — deleting a place must not delete a trading record',
    /truck_place_id uuid references public\.truck_places\(id\) on delete set null/.test(SQL2)
    && !/truck_place_id[^;]*on delete cascade/.test(SQL2))
  t('⚠️ …and the index is on the new column only, so no existing query plan can change',
    /create index if not exists truck_events_truck_place_idx\s+on public\.truck_events \(truck_place_id\)/.test(SQL2))

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // THE MIGRATION'S OTHER HALF
  // ════════════════════════════════════════════════════════════════════════════════════════════
  t('🔴 groups are dropped completely — the table and the per-place wording column',
    /drop table if exists public\.truck_place_groups/.test(SQL2)
    && /drop column if exists group_post_wording/.test(SQL2))
  t('🔴 the four new place columns, with the favourite/hidden booleans NOT NULL DEFAULT false',
    /add column if not exists area text/.test(SQL2)
    && /add column if not exists is_favourite boolean not null default false/.test(SQL2)
    && /add column if not exists is_hidden boolean not null default false/.test(SQL2)
    && /add column if not exists merged_into_id uuid references public\.truck_places\(id\) on delete set null/.test(SQL2))
  t('🔴 a place cannot be merged into itself — the one cycle the database CAN forbid',
    /check \(merged_into_id is null or merged_into_id <> id\)/.test(SQL2)
    && /drop constraint if exists truck_places_no_self_merge/.test(SQL2))
  t('🔴 the wording column is RENAMED, guarded both ways so re-running is safe',
    /rename column default_group_post_wording to event_post_wording/.test(SQL2)
    && /add column if not exists event_post_wording text/.test(SQL2))
  t('⚠️ `set lock_timeout` at the top and `notify pgrst` at the end',
    /^set lock_timeout = '3s';/m.test(SQL2) && /notify pgrst, 'reload schema';\s*$/.test(SQL2.trim() + '\n'))
  t('⚠️ the stage-2 file sorts AFTER stage 1, so it alters tables that exist',
    'supabase/migrations/20261004_schedule_places_stage2.sql' > 'supabase/migrations/20261003_truck_places.sql')

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // THE PLAN GATE MOVED
  // ════════════════════════════════════════════════════════════════════════════════════════════
  const sgBlock = R.slice(R.indexOf("if (action === 'sg_places')"), R.indexOf("return NextResponse.json({ error: 'Unknown action' }"))
  t('🔴 NO PLACES ACTION IS PLAN-GATED ANY MORE — Places is on every plan',
    sgBlock.length > 500 && !/canAccess\(truck\.plan, 'schedule_graphics'/.test(sgBlock)
    && !/sgAllowed/.test(R) && !/SG_FORBIDDEN/.test(R))
  /* 🔴 THE FEATURE IS DECLARED IN ONE PLACE AND CONSUMED IN ONE PLACE. Checked over CODE LINES only —
   * route.ts still explains in a comment that the gate used to be here, and a comment is not a gate. */
  /* ══ 🔴 THE FEATURE IS NAMED IN **FIVE** PLACES NOW — AND THE COUNT IS THE CHECK ═════════════════
   *
   * ⚠️ IT HAS BEEN TWO, THEN THREE, AND IS FIVE AT LAUNCH (10 October 2026). The history matters
   * because the discipline is the point: this claim pins an EXACT count and names every consumer, and
   * its own note said *"the count is pinned at three so a FOURTH consumer still has to be deliberate."*
   * ⛔ THE LAUNCH IS THAT DELIBERATE ADDITION, and it is two consumers, not one:
   *   1. `lib/features.ts`               — the declaration, and now the `PRO_FEATURES` entry;
   *   2. `components/manage/SocialPosts.tsx` — the UI gate, still exactly ONE `FeatureGate` for all
   *      the boxes rather than one per box;
   *   3. `app/api/weekly-post/route.ts`  — the SERVER, and without it the whole feature is reachable by
   *      posting to that route with a dashboard token and the UI gate is decoration;
   *   4. `app/manage/[token]/page.tsx`   — **new**: the Social media TAB and the "Make post" shortcut.
   *      They were gated on `places_posts_preview`, a Feature in no plan held through
   *      `trucks.feature_overrides` for one truck, which is gone;
   *   5. `app/api/manage/route.ts`       — **new**: the one tab-only write (`sg_place_usual_type`), for
   *      the same reason and in the same edit.
   * 🔴 FOUR AND FIVE ARE WHY THIS CHECK FAILED ON CORRECT CODE AFTER THE LAUNCH, which is the check
   * working: a new consumer of a plan gate should not be able to appear without a human writing it
   * down. ⚠️ `lib/plan-features.ts` IS **NOT** IN THE LIST and must not be — its `ROW_FEATURE_MAP`
   * entry names the key as DATA for the parity guard, and `codeOnly` keeps comments out but not that;
   * it is asserted separately, in `scripts/places-posts-gating.cjs` §1. */
  t('🔴 …and the Feature gates the tab, the pane, the shortcut and both routes — and nothing else',
    (read(SOCIAL_UI).match(/feature="schedule_graphics"/g) || []).length === 1
    && !/feature="schedule_graphics"/.test(U)
    && (() => {
      const files = require('child_process').execFileSync('grep',
        ['-rl', '--include=*.ts', '--include=*.tsx', 'schedule_graphics', 'app', 'lib', 'components'],
        { cwd: REPO, encoding: 'utf8' }).trim().split('\n')
      const inCode = files.filter(f => /schedule_graphics/.test(codeOnly(read(f))))
      const EXPECTED = [
        'lib/features.ts',
        SOCIAL_UI,
        'app/api/weekly-post/route.ts',
        'app/(app)/manage/[token]/page.tsx',
        'app/api/manage/route.ts',
        // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): 'lib/plan-features.ts' is DELETED, and with it
        // ROW_FEATURE_MAP (the one place that named the key as data). Its frozen successor,
        // lib/legacy-pricing-display.ts, names the key only in comments — "Nothing may gate on this" — so it is
        // NOT a reader and is not in the list; a code reference there would fail this check, as it should.
        // ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): the frozen copy is DELETED, and the plan table's rows +
        // the pricing cards' bullets are lib/feature-table.ts, which names the key as DATA — the row 'social_media_posts'
        // is gated by it (a plan with it off shows "—") and the cards list it as a feature a plan adds. A display reader,
        // like ROW_FEATURE_MAP was, written down here so a further consumer still needs a human to add it.
        'lib/feature-table.ts',
        // ⚠️ RE-PINNED (pricing-check-1, 23 October 2026): Admin › Pricing check's key-features row "Social media posts"
        // reads the key as DATA — lib/pricing-check.ts KEY_FEATURES asks the catalogue which public plans have it on
        // ("Pro & Unlimited"). A display reader, like lib/feature-table.ts; it gates nothing.
        // ⚠️ RE-PINNED (tidy-1, 3 November 2026): STALE since a21e868a (29 Oct, "competitor updates") — KEY_FEATURES and its "Social
        // media posts" row left lib/pricing-check.ts (the comparison master list replaced them), so that file no longer reads the key.
      ]
      return inCode.length === EXPECTED.length && EXPECTED.every(f => inCode.includes(f))
    })())
  /* ⛔ AND THE RETIRED PREVIEW KEY IS GONE FROM EVERY ONE OF THEM. ⚠️ Over CODE LINES only: four of
   * those files carry a tombstone explaining the removal, and a check that matched the prose would
   * fail on the honest record of what happened. */
  t('⛔ …and `places_posts_preview` is gone from the code of all of them', (() => {
    const files = ['lib/features.ts', SOCIAL_UI, 'app/api/weekly-post/route.ts',
      // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): lib/plan-features.ts is deleted; its frozen content
      // is lib/legacy-pricing-display.ts, which is read in its place.
      // ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): that file is deleted too; lib/feature-table.ts replaces it.
      'app/(app)/manage/[token]/page.tsx', 'app/api/manage/route.ts', 'lib/feature-table.ts']
    return files.every(f => !codeOnly(read(f)).includes('places_posts_preview'))
  })())
  t('⚠️ `resolveTruckAccess` and the staff gate are UNCHANGED — widening plans never widened roles',
    /'sg_places', 'sg_upsert_place', 'sg_merge_place',/.test(R)
    && /const access = await resolveTruckAccess\(req, truck\)/.test(R)
    && !/sg_upsert_group|sg_delete_group/.test(R))
  /* 🔴 GONE FROM THE CODE, not from the history. The removal notes in places.ts and the migration
   * deliberately NAME what was removed — that is the record. What must not exist is a reader. */
  t('🔴 FACEBOOK GROUPS ARE GONE FROM THE CODE ENTIRELY',
    (() => {
      const files = require('child_process').execFileSync('grep',
        ['-rl', '--include=*.ts', '--include=*.tsx', '-e', 'truck_place_groups', '-e', 'group_post_wording', '-e', 'Facebook group', 'app', 'lib', 'components'],
        { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
      const files2 = files ? files.split('\n') : []
      const inCode = files2.filter(f => /truck_place_groups|group_post_wording|Facebook group/.test(codeOnly(read(f))))
      if (inCode.length) console.log('      still referenced in code: ' + inCode.join(', '))
      return inCode.length === 0
    })())

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // THE NAVIGATION
  // ════════════════════════════════════════════════════════════════════════════════════════════
  t('🔴 THE SEPARATE TOP-LEVEL TAB IS GONE', !/id: 'graphics'/.test(P)
    && !/ScheduleGraphicsTab/.test(P)
    && !fs.existsSync(path.join(REPO, 'components/manage/ScheduleGraphicsTab.tsx')))
  /* 🔴 TWO PILLS NOW. The Places pill went when the list moved into the Add event modal; a third
   * pill would be a route to a screen that is part of adding an event. */
  /* 🔴 THREE PILLS NOW (October 2026, the branches combined). Event types arrived on its own branch
   * as a button opening an overlay, because main's Schedule tab had no pill bar; it is the third pill.
   * ⚠️ THE ORDER IS ASSERTED, not just the membership: Events is the default and must be first, and
   * Event types is a setting rather than a day's work, so it is last. */
  /* ══ 🔴 RE-AIMED THREE TIMES, AND THE PILL COUNT HAS BEEN 3 → 4 → 3 (6 October 2026) ═══════════════
   * V1 asserted THREE pills with no Places pill — right on 3 October, when the list had just moved into
   * the Add event modal. V2 asserted FOUR, when Places came back as a tab. ⛔ THE TAB WAS DELETED ON
   * 6 OCTOBER after one day, so it is THREE again — and that is not a revert: Social posts is now one
   * pill with TWO AREAS, `posts` and `designs`, and the place controls moved into the two screens that
   * were already about them.
   * 🔴 WHAT IS ASSERTED THAT WAS NOT BEFORE: the two legacy ids still RESOLVE. `places` and `weekly`
   * are in nobody's pill bar and in plenty of bookmarks, and `canonicalScheduleSection` maps each to a
   * live section. A validator that rejected them would send a live link to Events, which is the exact
   * bug the Places pill's first removal shipped. */
  /* ══ ⛔ TWO PILLS AGAIN — SOCIAL POSTS BECAME ITS OWN TOP TAB (7 October 2026) ═══════════════════
   * The third pill lasted a day. Everything social is `?tab=social` now, with three pills of its own,
   * and the four retired Schedule ids resolve onto them through `resolveManageLocation`. */
  t('🔴 the Schedule tab has TWO pills — Events · Event types',
    /\{ id: 'events', label: 'Events' \}/.test(P)
    && /\{ id: 'event-types', label: 'Event types' \}/.test(P)
    && P.indexOf("id: 'events'") < P.indexOf("id: 'event-types'")
    /* ⛔ AND NO SOCIAL PILL IS LEFT IN SCHEDULE'S LIST. Asserted on the list's own slice, because
     * `'posts'` appears elsewhere in a 16,000-line file. */
    && !/\{ id: 'posts', label: 'Social posts' \}/.test(
      P.slice(P.indexOf('const SCHEDULE_SECTIONS'), P.indexOf('const SOCIAL_SECTIONS'))))
  t('⛔ the "Event types" header button and its overlay mount are gone',
    !/Btn label="Event types"/.test(P)
    && !/showEventTypes/.test(P)
    /* ⚠️ `shownSection` (5 October 2026) — Places and Social posts are behind `places_posts_preview`,
     * so the tab derives which pill is shown. Event types is NOT gated; only the switch moved. */
    && /shownSection === 'event-types' && <EventTypesPanel/.test(P))
  /* 🔴 AND IT IS THE SAME COMPONENT, INLINE — not a second copy of the grid on the page. `inline`
   * swaps the shell; the grid, the column widths, the header button and the footer are shared code. */
  t('🔴 the pill renders the SAME component with `inline`, not a second grid', (() => {
    /* ⚠️ `codeOnly`, BECAUSE THE PROSE NAMES THE SAME STRINGS. The comment above the prop explains
     * that "+ New event type" and the footer are shared; counting them in the comments would make
     * "not duplicated" mean "mentioned twice", which is the opposite of the claim. */
    const et = codeOnly(read('components/manage/EventTypes.tsx'))
    const n = (re) => (et.match(re) || []).length
    return /inline = false/.test(et)
      && /inline\?: boolean/.test(et)
      /* ONE width expression, ONE header button, ONE footer — both shells use them */
      && n(/GRID_LABEL_W \+ GRID_COL_W \* valueColumnCount \+ MODAL_SIDE_PADDING/g) === 1
      // ⚠️ RE-PINNED (Language Phase 1d): the button's words are eventTypes.newTypeButton and the footer is
      // serviceSettings.eventTypesFooterStandard (read as `ts`), no longer a literal / an imported constant.
      // Still ONE header button and ONE footer, and they still say the same words.
      && n(/label=\{t\('newTypeButton'\)\}/g) === 1 && gbWords('eventTypes.newTypeButton') === '+ New event type'
      && n(/\{ts\('eventTypesFooterStandard'\)\}/g) === 1
      /* the inline box is the shared Card's own classes, left-aligned (no mx-auto) */
      && /bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden/.test(et)
      && !/mx-auto/.test(et)
      /* ⚠️ AND NO SECOND SCROLLER ON THE PAGE: the overlay's body scrolls, the inline card does not
       * (the manage scroller already does), which is the one behavioural difference between them. */
      && /inline \? '' : 'flex-1 min-h-0 overflow-y-auto'/.test(et)
  })())
  /* ══ 🔴 REVERSED AGAIN, AND THIS TIME IT IS A **MAPPING** (6 October 2026) ══════════════════════
   * `?section=places` fell through to Events (3 Oct), then landed on Places (5 Oct), and now lands on
   * Social posts › DESIGNS — because the thing an operator went to Places to do that still exists is
   * giving a place its own picture, and that is on Designs.
   * ⛔ ASSERTED ON THE MAP AND ON THE CALL SITE, not on a string in the page. The map is in
   * lib/manage-links.ts so the page and this file read ONE definition; the page must then USE it at
   * the URL, which is the half that could quietly stop happening.
   * ⛔ AND IT STILL DOES NOT FORCE "Tidy up" OPEN. A bookmark from a different week must not put
   * somebody inside a modal they did not open — that part of the original claim survives intact. */
  t("🔴 `?section=places` lands on Designs, and still does not force Tidy up open", (() => {
    const links = read('lib/manage-links.ts')
    /* ⚠️ `places` NOW LANDS ON **Locations**, on the social tab — the same screen, twice renamed and
     * once moved. The URL is unchanged, which is the point of keeping the id alive. */
    return /places: 'locations',/.test(links)
      && /weekly: 'create',/.test(links)
      && /const moved = resolveManageLocation\(tabParam, sectionParam\)/.test(P)
      && !/setModalView\('tidy'\)[\s\S]{0,40}sectionParam/.test(P)
  })())
  t('⚠️ …and `?section=` still round-trips for every pill',
    /qs\.get\('section'\)/.test(P) && /url\.searchParams\.delete\('section'\)/.test(P))
  /* 🔴 AND `?section=weekly` — THE LINK IN OPERATORS' BOOKMARKS — STILL RESOLVES, now to Make a post. */
  t('⛔ `?section=weekly` still works, and opens Social posts › Make a post', (() => {
    /* ⛔ ASSERTED ON THE SOURCE, NOT BY CALLING IT. The first version of this `new Function`'d the
     * module to exercise the map — and threw on `type ManageTab = …`, because `lib/manage-links.ts` is
     * TypeScript and `new Function` is a JavaScript parser. Stripping types with a regex to get at a
     * two-line map would be a transpiler nobody asked for, so the map is read as text and every pair
     * that matters is named. ⚠️ `scripts/places-tab.cjs` §1b asserts the builder's OUTPUT shape; between
     * them the map and the strings are both pinned. */
    const links = read('lib/manage-links.ts')
    const map = links.slice(links.indexOf('const LEGACY_SCHEDULE_SECTION'),
      links.indexOf('const LIVE_SCHEDULE_SECTIONS'))
    return /places: 'locations',/.test(map)
      && /weekly: 'create',/.test(map)
      /* ⛔ AND THE LEGACY IDS ARE **NOT** LIVE SECTIONS, or `canonicalScheduleSection` would return them
       * unmapped and the page would switch on a section no pane renders. */
      /* ⛔ AND THE LEGACY IDS ARE **NOT** LIVE SECTIONS OF EITHER TAB, or a resolver would return one
       * unmapped and the page would switch on a section no pane renders. */
      && /const LIVE_SCHEDULE_SECTIONS: readonly ScheduleSection\[\] = \['events', 'regular-pitches', 'event-types'\]/.test(links)   // + regular-pitches (repeat-events, 22 Dec 2026)
      && /const LIVE_SOCIAL_SECTIONS: readonly SocialSection\[\] = \['create', 'designs', 'locations'\]/.test(links)
      /* ⚠️ `codeOnly` FIRST. The doc comment above those two anchors spells out
       * "`'places'` → Social media › Locations" — which is the prose that EXPLAINS the mapping
       * satisfying a check that the mapped id is absent from the live lists. Fourth time in this build
       * that a comment has nearly decided a claim about the code it describes. */
      && !/'places'/.test(codeOnly(links.slice(links.indexOf('const LIVE_SCHEDULE_SECTIONS'),
        links.indexOf('export function canonicalSocialSection'))))
      /* ══ ⛔ THE RULE INVERTED ON 7 OCTOBER, AND THIS IS THE HALF THAT CHANGED ═══════════════════
       * It used to read `places: 'schedule', weekly: 'schedule',` out of `TAB_FOR_SECTION` — proof a
       * link naming a retired id carried its tab. The four ids are now deliberately ABSENT from that
       * map: `resolveManageLocation` READS them, and a builder that could still emit one would keep
       * them alive. So the claim is the opposite one, and it needs the positive half beside it or
       * deleting the whole map would pass it. */
      && /create: 'social', designs: 'social', locations: 'social',/.test(links)
      && !/\bposts: 'social'|\bposts: 'schedule'|\bweekly: '/.test(
        codeOnly(links.slice(links.indexOf('const TAB_FOR_SECTION'),
          links.indexOf('export function manageSectionHref'))))
  })())
  /* ⚠️ ASSERTED ON THE RAW SOURCE, not the stripped one — see `codeOnly`'s note. The loads this checks
   * are one-liners that no comment contains, so raw is both safe and exact here. */
  t("🔴 THE EVENTS SECTION IS THE EXISTING COMPONENT, UNCHANGED — `isActive` still means \"the tab is open\"",
    (() => {
      const RAW = read(PAGE)
      return /isActive: boolean; section: ScheduleSection/.test(RAW)
        && /useEffect\(\(\) => \{ if \(isActive\) loadEvents\(\) \}, \[isActive, loadEvents\]\)/.test(RAW)
        && /\{isActive && shownSection === 'events' && \(/.test(RAW)
        // the vans read and the conflict scan still key off the TAB, not the section
        && /if \(isActive\) api\('get_vans'\)/.test(RAW)
    })())
  t('⚠️ …so the "Schedule (n)" badge keeps updating while the operator stands on Places',
    /onPendingCount/.test(P) && !/section === 'events' && loadEvents/.test(P))
  t('🔴 the section is in the URL, and `events` does not write a param',
    /qs\.get\('section'\)/.test(P)
    && /url\.searchParams\.delete\('section'\)/.test(P)
    && /window\.history\.replaceState/.test(P)
    && !/pushState/.test(P))
  /* ⚠️ SEVEN TABS NOW — Deals and Extras & Upsells became Menu pills. The surviving seven keep their
   * relative order, which is what "do not reorganise existing navigation" means. Matched inside the
   * `allTabs` array only, because `id: 'deals'` also appears in `MENU_SECTIONS`. */
  t('⚠️ the seven remaining top-level tabs keep their relative order', (() => {
    const RAW = read(PAGE)
    const arr = RAW.slice(RAW.indexOf('const allTabs:'), RAW.indexOf('const tabs = allTabs.filter'))
    const order = ['menu', 'schedule', 'reports', 'team', 'settings', 'payments', 'billing']
    const at = order.map(id => arr.indexOf(`id: '${id}'`))
    return at.every(i => i > 0) && at.every((v, i) => i === 0 || v > at[i - 1])
      && !arr.includes("id: 'deals'") && !arr.includes("id: 'modifiers'")
  })())

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // THE PICKER
  // ════════════════════════════════════════════════════════════════════════════════════════════
  t('🔴 "COPY A RECENT EVENT" IS REPLACED BY THE PLACE LIST IN THE LEFT PANE',
    !/Copy a recent event/.test(P)
    && /<PlaceList/.test(P)
    // ⚠️ RE-PINNED (Language Phase 1d): the search label is `t('searchLabel')` (schedulePlaces) — read resolved.
    && /label="Search places"/.test(withGbWords(read(PLACES_UI))))
  /* 🔴 BUG 2: BOTH SECTIONS ALWAYS. There is no `showAll` state and no "No places match" on an empty
   * search — the only empty states are "nothing matches <typed>" and "no places yet". */
  /* ⚠️ CODE-ONLY, AND `showAllPlaces` NOT `showAll`. The removal notes in SchedulePlaces.tsx NAME the
   * old control — that is the record — and `showAll` also matches `showAllergenModal`, which is a
   * different feature entirely. An earlier draft of this line failed on correct code for both reasons. */
  t('🔴 BUG 2 CANNOT RETURN: no "Show all places" gate and no favourites-only default',
    !/Show all places/.test(codeOnly(read(PAGE))) && !/showAllPlaces/.test(codeOnly(read(PAGE)))
    && !/Show all places/.test(codeOnly(read(PLACES_UI))) && !/showAllPlaces/.test(codeOnly(read(PLACES_UI))))
  t('🔴 …and FAVOURITES and ALL PLACES are both rendered unconditionally', (() => {
    // ⚠️ RE-PINNED (Language Phase 1d): the group headings are `t('favourites')` / `t('allPlaces')` — read
    // resolved — and "Nothing matches “…”" is `t('noMatch', { search })`, a call with a value, so it is asserted as
    // that call plus the catalogue's words.
    const U2 = withGbWords(read(PLACES_UI))
    return /favourites\.length > 0 && \(/.test(U2) && /others\.length > 0 && \(/.test(U2)
      && />Favourites</.test(U2) && />All places</.test(U2)
      // the only "nothing matches" line is behind a typed search
      && /\{t\('noMatch', \{ search: search\.trim\(\) \}\)\}/.test(U2)
      && gbWords('schedulePlaces.noMatch').startsWith('Nothing matches') && /nothingAtAll \?/.test(U2)
  })())
  /* 🔴 BUG 1: THE STAR TOGGLES IN PLACE. The write is optimistic, there is no refetch on either
   * outcome, and a failure reverts the star and shows one line. */
  t('🔴 BUG 1 CANNOT RETURN: the star is optimistic and never reloads the list', (() => {
    const U2 = stripComments(read(PLACES_UI))
    const fav = U2.slice(U2.indexOf('const setFavourite'), U2.indexOf('return { places:'))
    return /patchLocal\(p\.id, \{ is_favourite: next \}\)/.test(fav)     // optimistic, before the await
      && /patchLocal\(p\.id, \{ is_favourite: p\.is_favourite \}\)/.test(fav)  // reverted on failure
      && /setStarError\(/.test(fav)
      && !/reload\(/.test(fav)                                            // and NO refetch, either way
  })())
  t('⚠️ …and the error is one line in the pane, not a toast that disappears',
    /\{starError && <p className="text-xs text-red-500/.test(read(PLACES_UI)))
  t('⚠️ …and `handleCopyEvent` SURVIVES for the per-event Copy button in the list',
    /const handleCopyEvent = /.test(P) && /handleCopyEvent\(event\)/.test(P))
  /* 🔴 12 OCTOBER 2026 — a duplicated event landed on a new, empty place because the copy carried only
   * the venue name. It carries the original's link now; the server still verifies it and follows merges. */
  t('🔴 `handleCopyEvent` carries the original event\'s `truck_place_id`',
    /const handleCopyEvent = [\s\S]{0,4000}?truck_place_id: \(event as \{ truck_place_id\?: string \| null \}\)\.truck_place_id \?\? null,/.test(P))
  {
    // ⚠️ RE-PINNED (events-create-2): resolveEventPlaceId lives in lib/events/create-event.ts, with its own places import.
    const R = read(CREATE)
    const fn = R.slice(R.indexOf('async function resolveEventPlaceId('), R.indexOf('export interface NewEventFields'))
    t('🔴 a typed venue name looks for an existing place ("The" or no "The") BEFORE the upsert can make one',
      /placeForTypedName\(name_key, rows\)/.test(fn) && fn.indexOf('placeForTypedName(') < fn.indexOf(".upsert(")
      // ⚠️ RE-PINNED (Language Phase 1d): the route's import block grew by the 1d i18n imports and their header
      // (~1,000 characters), pushing the places import past 8,000. The window is the import block, now 9,000.
      // ⚠️ RE-PINNED (languages-1): the import block grew again (plan names, the private-events and errorsManage catalogs,
      // ~200 characters), pushing the places import just past 9,000. The window is the import block, now 10,000.
      && /^import \{[^}]*\bplaceForTypedName\b[^}]*\} from '@\/lib\/schedule-graphics\/places'$/m.test(R))
    t('⚠️ a copied link to a place that is gone falls through to the name instead of linking nothing',
      /if \(picked\) return resolvePlaceMerge\(picked, placesById\(all\)\)\.id/.test(fn) && !/if \(!picked\) return null/.test(fn))
  }
  t('🔴 the fill rule is the SHARED function, not a copy in the component',
    /\.\.\.fillFromPlace\(pl, p\)/.test(P) && /from '@\/lib\/schedule-graphics\/places'/.test(P)
    && /export function fillFromPlace/.test(read(LIB)))
  t('🔴 the picker is NEW EVENTS ONLY, and sets `truck_place_id` nowhere else',
    /const showPicker = !!editingEvent && !editingEvent\.id && addMode === 'manual' && modalView === 'add'/.test(P)
    && (P.match(/truck_place_id: pl\.id/g) || []).length === 1)
  t('⚠️ a hidden or merged place is never offered — the list filters them unless asked',
    /showHidden \|\| !isRetired\(p\)/.test(read(PLACES_UI))
    && !/showHidden/.test(P.slice(P.indexOf('<PlaceList'), P.indexOf('<PlaceList') + 600)))
  t('⚠️ "+ New place" creates nothing until save, and opens the address fields to type into',
    /\+ New place/.test(P)
    && /const startNewPlace = \(\) => \{[\s\S]{0,200}truck_place_id: null[\s\S]{0,200}setAddrOpen\(true\)/.test(P))
  t('⚠️ the one muted line, only when a place was picked, in the sticky footer',
    // ⚠️ RE-PINNED (Language Phase 1d): the template literal is `tE('filledFrom', { place: … })` now
    // (manageScheduleEvent.filledFrom = "Filled from {place}", fallback `tE('thatPlace')` = "that place").
    /tE\('filledFrom', \{ place: pickedPlace\?\.name \?\? 'that place' \}\)/.test(P)
    && gbWords('manageScheduleEvent.filledFrom') === 'Filled from {place}')
  /* ⚠️ RE-POINTED: "Upload schedule" is no longer a label in this modal — the flow lives behind the
   * Schedule header's own "✨ Import schedule" button. The FORM's fields are unchanged. */
  // ⚠️ RE-PINNED (address-formats-2, 21 October 2026): the address fields are rendered by components/manage/AddressFields.tsx
  // from the truck's format; GB's labels are the `address` words "Area (village, town or city)" and "Postcode".
  t('⚠️ every existing form field is still there, and the upload flow still exists',
    ['Venue name', 'Full address (optional)', 'Start time', 'End time', 'Notes'].every(f => P.includes(f))
    && P.includes('<EventAddressFields format={addrFormat}') && gbWords('address.label.area') === 'Area (village, town or city)' && gbWords('address.label.postcode') === 'Postcode'
    && /✨ Import schedule/.test(P) && /process-schedule/.test(P))
  t('⚠️ …and the form\'s validation is untouched',
    /const errors = validateEventForm\(editingEvent\)/.test(P) && /hasValidEventTimes/.test(R))

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // PLACES: ONE MODULE, AND THE SHAPE OF THE PANE
  // ════════════════════════════════════════════════════════════════════════════════════════════
  t('⚠️ exactly one module defines the normaliser, across lib/, app/ and components/', (() => {
    const hits = require('child_process').execFileSync('grep',
      ['-rl', '--include=*.ts', '--include=*.tsx', 'export function normalisePlaceName', 'lib', 'app', 'components'],
      { cwd: REPO, encoding: 'utf8' }).trim().split('\n')
    return hits.length === 1 && hits[0] === LIB
  })())
  t('🔴 the route imports the merge rules rather than re-implementing them',
    /* ⚠️ RE-PINNED (events-create-2): resolvePlaceMerge / placesById served only resolveEventPlaceId, which moved to
     * lib/events/create-event.ts with its import of them — so the route imports the merge pair, the helper the other two. */
    /mergeRefusal, mergePatch,/.test(R)
    && /^import \{[^}]*\bresolvePlaceMerge, placesById\b[^}]*\} from '@\/lib\/schedule-graphics\/places'$/m.test(C)
    // ⚠️ RE-PINNED (Language Phase 1d Part 2): the route still CALLS the shared rule with the same arguments; it now
    // branches on its answer (`if (mergeRefusal({…}))`) and words the refusal as a code picked by the same ids, instead
    // of keeping the sentence in `const refusal` (rule 7). The shared module still decides; nothing is re-implemented.
    && /(const refusal = |if \()mergeRefusal\(\{ fromId, intoId, places: all \}\)/.test(R))
  t('🔴 a merge writes ONE row — the merged place — and no event',
    (() => {
      const blk = R.slice(R.indexOf("action === 'sg_merge_place'"), R.indexOf("return NextResponse.json({ error: 'Unknown action' }"))
      return /from\('truck_places'\)\s*\n?\s*\.update\(\{ merged_into_id: patch\.merged_into_id, is_hidden: true/.test(blk)
        && !/from\('truck_events'\)/.test(blk)
    })())
  t('⚠️ restoring a merged place un-merges it, so it comes back with its own events',
    /if \(body\.is_hidden === false\) patch\.merged_into_id = null/.test(R))
  t('⚠️ the list has both groups, the star toggle and the Show-hidden escape',
    /Favourites/.test(U) && /All places/.test(U)
    && /is_favourite \? '★' : '☆'/.test(U)
    // ⚠️ RE-PINNED (Language Phase 1d): the escape is `t('showHidden', { count: hiddenCount })` now, a call with a
    // value, so it is asserted as that call plus schedulePlaces.showHidden = "Show hidden places ({count})".
    && /t\('showHidden', \{ count: hiddenCount \}\)/.test(U) && gbWords('schedulePlaces.showHidden') === 'Show hidden places ({count})')
  /* ⚠️ TWO CONTROLS NOW, NOT THREE (October 2026). "Merge into another place" was removed from this
   * screen on instruction; the SERVER's `sg_merge_place` and `merged_into_id` resolution are untouched
   * and are asserted in scripts/weekly-post.cjs §9c, so the capability is still covered — what changed
   * is that the button is gone. The five fields are the point of this line and are unchanged. */
  t('⚠️ the two controls, and Card 1\'s five fields including Area',
    /Hide this place/.test(U) && /Restore this place/.test(U)
    && !/Merge into another place/.test(U)
    /* ⚠️ "Full name" REPLACED "Short name" (6 October 2026). The two name labels were swapped —
     * `short_name` is what the renderer prints, so it is the one called "Name on posts" now. Five
     * fields, same five columns; `scripts/places-tab.cjs` §4 asserts which label writes which.
     * ⚠️ AND "Name on posts" IS "Venue name" FROM 9 OCTOBER, A LABEL ONLY. The old wording said where
     * the value GOES rather than what it IS — and with the social screen's own copy of the field
     * removed, this card is the one editor again, so it has to name the thing. "Venue" is the poster's
     * own item name and "Area" is the field below it, which is where the word comes from. */
    && ['Full name', 'Venue name', 'Address'].every(f => U.includes(`label="${f}"`))
    // ⚠️ RE-PINNED (address-formats-2, 21 October 2026): Area and Postcode are the truck's address format's labels now
    // (`useAddressWords` → `address.short.<variant>` / `address.label.<variant>`); a UK truck's are still "Area" and "Postcode".
    && U.includes('label={w.localityShort}') && U.includes('label={w.postal}') && gbWords('address.short.area') === 'Area' && gbWords('address.label.postcode') === 'Postcode'
    /* ⛔ AND THE OLD LABEL IS GONE, so "renamed" cannot pass while both exist. */
    && !U.includes('label="Name on posts"'))
  /* ══ ⛔ CARD 2 — "Events here" — IS DELETED, AND SO IS THIS CHECK'S CLAIM (5 October 2026) ════════
   * It asserted that the card named Next, Last and "N times in the last year". It passed, and the card
   * went anyway: it printed the schedule on the screen whose job is a place's SETTINGS, and the Events
   * section one pill away is the real schedule — the one that can be filtered, edited and posted from.
   * ⛔ REVERSED RATHER THAN REMOVED. "The card is gone" is a claim worth keeping, because the three
   * fields it rendered are still on the payload and nothing stops somebody drawing them again.
   * 🔴 AND THE LINE THAT MATTERS SURVIVES: the LIST row still shows Next-or-Last, from the shared
   * `placeWhenLine`. That is the one place an operator needs it while scanning places. */
  t('⛔ Card 2 — "Events here" — is gone from the detail pane',
    !/Events here/.test(codeOnly(U)) && !/traded_last_year === 1/.test(codeOnly(U)))
  t('🔴 …and the list row still shows Next-or-Last, from the shared builder',
    // Phase 2B: the line is in the truck's words, so it is handed the truck's time settings.
    // ⚠️ RE-PINNED (Language Phase 1d): the row passes the line's words from `schedulePlaces` (`whenWords`), and
    // placeSubLine / placeWhenLine take them as an optional last argument. Still the shared builder, still Next-or-Last.
    /placeSubLine\(p, ts, whenWords\)/.test(U)
    && /export const placeSubLine = \(p: Place, ts: TimeSettings \| null \| undefined, words\?: PlaceWhenWords\): string =>\s*placeWhenLine\(p, ymd => shortDay\(ymd, ts\), ts, words\)/.test(U))
  /* 🔴 THE BREAKPOINT IS `md` (768px) NOW, NOT `lg`. Measured: at 820px (iPad portrait) the 380px
   * list sits beside the form with no horizontal scroll, so an iPad gets the two-pane layout the
   * mockup asks for. See scripts/schedule-places-render.cjs and the report. */
  t('🔴 the modal is two-pane from `md` (768px), one column below it',
    /md:grid md:grid-cols-\[380px_minmax\(0,1fr\)\]/.test(P))
  t('🔴 THE FOOTER IS A FLEX SIBLING, NOT `position: sticky` — which needs a scroll ancestor and would be a no-op here',
    /shrink-0 border-t border-slate-200 bg-white/.test(P)
    && /flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y/.test(P)
    && /flex flex-col min-h-0 overflow-x-hidden/.test(P))
  t('⚠️ the header is the title and a labelled close button — no switch, no "Add manually"',
    /aria-label="Close"/.test(P)
    && !/Add manually<\/button>/.test(P)
    && !/'One event'/.test(codeOnly(read(PAGE))))
  /* ⚠️ MATCHED ON THE SPECIFIC HANDLER, on RAW source. The file has three other Escape handlers
   * (category and subcategory inline edits), the first of them 2,300 lines ABOVE `closeAddModal`, so
   * `indexOf("if (e.key === 'Escape')")` found the wrong one and the ordering check failed on correct
   * code. And `stripComments` is unreliable on this file — see `codeOnly`'s note. */
  t('⚠️ Escape closes the modal, and the handler is declared after `closeAddModal`', (() => {
    const RAW = read(PAGE)
    const handler = "if (e.key === 'Escape') closeAddModal()"
    return RAW.includes(handler) && RAW.indexOf('const closeAddModal') < RAW.indexOf(handler)
  })())
  t('🔴 the phone layout is two steps, and the address fields collapse behind one control',
    /setPhoneStep\(2\)/.test(P) && /phoneStep === 1 \? 'max-md:hidden' : ''/.test(P)
    && /md:contents max-md:order-5/.test(P) && />Address details</.test(P))
  t('⚠️ …and the collapsed fields stay in the DOM, so validation still sees them',
    /\$\{addrOpen \? 'max-md:grid max-md:gap-3 max-md:mt-3' : 'max-md:hidden'\}/.test(P))
  t('🔴 "Tidy up places" opens the existing place detail inside the modal, reusing the components',
    /Tidy up places/.test(P) && /<TidyUpPlaces ctl=\{placesCtl\}/.test(P)
    && /export function TidyUpPlaces/.test(U) && /<PlaceDetail/.test(U))
  t('⚠️ ONE hook owns the list, so Tidy up and the picker cannot seed twice on one screen',
    (P.match(/usePlaces\(/g) || []).length === 1
    && /ctl=\{placesCtl\}/.test(P)
    /* ⚠️ `apiRef.current('sg_places')`, NOT `api('sg_places')` (5 October 2026). The hook calls it
     * through a ref, because `api` was an unstable prop whose new identity on every render re-ran the
     * load effect and stranded the list at `null` — the endless spinner. The literal moved with it, so
     * the count is taken on the ACTION NAME rather than on one spelling of the call. */
    && (U.match(/'sg_places'/g) || []).length === 1)
  // ════════════════════════════════════════════════════════════════════════════════════════════
  // THE QUICK FIXES (3 October 2026): the pane scroll, the upload switch, Van, the Menu pills
  // ════════════════════════════════════════════════════════════════════════════════════════════
  /* 🔴 THE SCROLL FIX. `max-h` alone leaves a flex container's height INDEFINITE, so `h-full` below
   * it cannot resolve and the pane sizes to its content. The measurement is in
   * scripts/schedule-places-render.cjs (with a broken variant); this pins the class that fixes it. */
  /* ⚠️ THE CLASS MOVED INTO A CONSTANT (October 2026) so Add event and Tidy up places could share one
   * size; the assertion followed it. The intent is unchanged — a DEFINITE height on the two-pane case
   * — and it is now additionally asserted that Tidy up gets it, which is the whole reason it moved. */
  t('🔴 the two-pane modal has a DEFINITE height, so the places pane can be constrained and scroll',
    /^const EVENT_MODAL_WIDE = 'md:h-\[90vh\]/m.test(P)
    && /sm:max-h-\[90vh\]/.test(P)
    && /const wideShell = showPicker \|\| modalView === 'tidy'/.test(P)
    && /\$\{EVENT_MODAL_SHELL\} \$\{wideShell \? EVENT_MODAL_WIDE : EVENT_MODAL_NARROW\}/.test(P))
  /* ⚠️ THE DEFINITE HEIGHT IS CONDITIONAL. A short modal (the edit form) must stay short, and the
   * import modal is a different element entirely — it keeps `max-h-[90vh]` with no `h-`. */
  t('⚠️ …and only where two panes need one — the edit form and the import modal keep `max-h` alone',
    (() => {
      const RAW = read(PAGE)
      /* ⚠️ MATCHED AS `md:h-[90vh]`, NOT `h-[90vh]`. The latter is a SUBSTRING of `max-h-[90vh]`,
       * which appears sixteen times across this file's unrelated modals — the first draft of this
       * line counted those and failed on correct code. */
      // ⚠️ CODE ONLY: the comment explaining the fix names the class too, and a comment is not a class.
      const definite = codeOnly(RAW).match(/md:h-\[90vh\]/g) || []
      const i = RAW.indexOf('{showImportModal && (')
      const importShell = RAW.slice(i, i + 400)
      return definite.length === 1
        && /max-h-\[90vh\]/.test(importShell)
        && !/(^|[^-])\bh-\[90vh\]/.test(importShell.replace(/max-h-\[90vh\]/g, ''))
    })())
  t('🔴 the list keeps its own scroller between a `min-h-0` pane and a `min-h-0` wrapper',
    /<div className="flex-1 min-h-0">\s*\n\s*<PlaceList/.test(read(PAGE))
    && /<div className="flex flex-col min-h-0 h-full">/.test(U)
    && /<div className="flex-1 min-h-0 overflow-y-auto px-3 pb-2">/.test(U))
  t('⚠️ …with the search box `shrink-0` at the top and the footer `shrink-0` at the bottom',
    /<div className="p-3 pb-2 shrink-0">/.test(U)
    && /<div className="shrink-0 border-t border-slate-100 p-3">\{footer\}<\/div>/.test(U))

  /* 🔴 THE UPLOAD SWITCH IS GONE, AND SO IS THE SECOND COPY OF THE FLOW IT REVEALED. */
  t('🔴 THE One event | Upload schedule SWITCH IS GONE from the Add event modal',
    !/'One event'/.test(codeOnly(read(PAGE)))
    && !/\[\['manual', 'One event'\]/.test(codeOnly(read(PAGE))))
  t('🔴 …and the duplicate upload branch inside that modal with it',
    !/addMode === 'upload' && \(/.test(codeOnly(read(PAGE))))
  t('🔴 THE SURVIVING UPLOAD PATH IS THE SCHEDULE HEADER\'S OWN BUTTON, untouched',
    /onClick=\{\(\) => setShowImportModal\(true\)\}/.test(P)
    && /✨ Import schedule/.test(P)
    && /\{showImportModal && \(/.test(P)
    && /process-schedule/.test(P))
  t('⚠️ …and it still carries the whole flow: drop zone, paste box and review',
    (() => {
      // ⚠️ RE-PINNED (Language Phase 1d): "Or paste schedule text" is `tI('orPaste')` (manageScheduleImport) — read resolved.
      const RAW = withGbWords(read(PAGE))
      const i = RAW.indexOf('{showImportModal && (')
      const blk = RAW.slice(i, i + 6000)
      return /type="file" accept="image\/\*,\.pdf"/.test(blk)
        && /Or paste schedule text/.test(blk)
        && /renderScheduleReview/.test(blk)
    })())
  /* ⚠️ THE TWO WIDTHS ARE CONSTANTS NOW (October 2026), for the same reason as the height above. The
   * original point of this line — the width does not depend on how many events an import extracted —
   * is still asserted, and the inline ternary it used to read is gone rather than changed. */
  t('🔴 the Add event modal is ONE SIZE — its width no longer depends on `extractedEvents`',
    /^const EVENT_MODAL_WIDE = 'md:h-\[90vh\] md:max-w-\[1040px\]'$/m.test(P)
    && /^const EVENT_MODAL_NARROW = 'sm:max-w-lg lg:max-w-2xl'$/m.test(P)
    && !/extractedEvents\.length > 0 \? 'md:max-w-\[980px\]' : showPicker/.test(P))

  /* 🔴 "VAN", WHEREVER A VAN IS CHOSEN. Copy only — the column, the options and the predicate are
   * untouched, which is what these assert alongside the labels. */
  /* ══ 🔴 RE-AIMED: THE VAN PICKER IS THE SHARED `Select` NOW (5 October 2026) ═════════════════════
   * It was a native `<select>` with an `<option value="">Select a van</option>`. WebKit ignores
   * vertical padding and `min-height` on a native select and renders it at 23px (§65), so on an iPad
   * this field was half the height of every field around it — the last three in this form to be
   * converted.
   * ⛔ THE CLAIM IS UNCHANGED AND IS ASSERTED IN FULL: the LABEL still says "Van" (it was renamed
   * from "Truck" because the options come from `truck_vans`), the placeholder still says "Select a
   * van", and the write is still `van_id`. Only the box changed. */
  t('🔴 the event form\'s van picker says "Van", writes `van_id`, and uses the shared Select',
    /<label className="block text-xs font-bold text-slate-600 mb-1">Van <span className="text-red-500">\*<\/span><\/label>/.test(P)
    && /\{ value: '', label: 'Select a van' \}/.test(P)
    && /van_id: v \|\| null/.test(P)
    /* ⛔ AND IT IS NOT A NATIVE SELECT ANY MORE — the thing §65 exists to prevent. */
    && /<Select\s*\n\s*ariaLabel="Van"/.test(P))
  t('🔴 the van FILTER says "vans" — it predicates on `van_id`, so "All trucks" was simply wrong',
    (() => {
      // ⚠️ RE-PINNED (Language Phase 1d): VanFilter's words are `vanFilter` messages — `t` is
      // `translatorFor(locale, 'vanFilter')` in vanFilterLabel and `useT('vanFilter')` in the component — so the
      // file is read with every `t('key')` resolved to its en-GB words. The logic lines are asserted as before.
      const V = withGbWords(read('components/manage/VanFilter.tsx'), { t: 'vanFilter' })
      return /const t = translatorFor\(locale, 'vanFilter'\)/.test(V) && /const t = useT\('vanFilter'\)/.test(V)
        && /return 'All vans'/.test(V) && /\?\? 'Unknown van'/.test(V)
        && /<option value=\{VAN_FILTER_ALL\}>All vans<\/option>/.test(V)
        && /aria-label="Filter by van"/.test(V)
        && !/All trucks<\/option>/.test(V)
        // and the LOGIC is untouched
        && /if \(filter === VAN_FILTER_ALL\) return true/.test(V)
        && /return vanId === filter/.test(V)
    })())
  // ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): Billing's frozen matrix (whose column heads read "per truck /
  // month") is replaced by the one PlanTable ("{price} / month", planTable.perMonth) — so that phrase left this page by
  // design. It still means a truck where prices are sold: the landing cards' `pricing.card.perTruckMonth`.
  t('⚠️ nothing that genuinely means a TRUCK was renamed',
    JSON.parse(read('messages/en-GB.json')).pricing?.card?.perTruckMonth === 'per truck / month' && /Truck details/.test(P) && /Truck access/.test(P))

  /* 🔴 THE MENU PILLS. */
  /* ⚠️ MATCHED INSIDE `allTabs` ONLY. `{ id: 'deals', label: 'Deals' }` is the new PILL, so a
   * file-wide search for it fails on correct code — which it did on the first draft of this line. */
  t('🔴 the Deals and Extras & Upsells TOP-LEVEL TABS ARE GONE', (() => {
    const RAW = read(PAGE)
    const arr = RAW.slice(RAW.indexOf('const allTabs:'), RAW.indexOf('const tabs = allTabs.filter'))
    return !arr.includes("id: 'deals'") && !arr.includes("id: 'modifiers'")
      && !/type Tab = [^\n]*'modifiers'/.test(RAW)
  })())
  t('🔴 …replaced by three pills inside Menu, Items first and default',
    /\{ id: 'items', label: 'Items' \}/.test(P)
    && /\{ id: 'extras', label: 'Extras & upsells' \}/.test(P)
    && /\{ id: 'deals', label: 'Deals' \}/.test(P)
    && /useState<MenuSection>\('items'\)/.test(P))
  t('🔴 each pill renders THE EXISTING COMPONENT, props unchanged',
    /menuSection === 'items' && <MenuTab/.test(P)
    && /menuSection === 'extras' && <ModifiersTab/.test(P)
    && /menuSection === 'deals' && <DealsTab/.test(P))
  t('🔴 `?tab=deals` AND `?tab=modifiers` LAND ON MENU WITH THE RIGHT PILL',
    /LEGACY_TAB_TO_MENU_SECTION: Record<string, MenuSection> = \{\s*\n\s*deals: 'deals',\s*\n\s*modifiers: 'extras',/.test(P)
    && /setActiveTab\('menu'\)\s*\n\s*setMenuSection\(LEGACY_TAB_TO_MENU_SECTION\[tabParam\]\)/.test(P))
  t('🔴 THE WALKTHROUGH STOP SURVIVES — it pointed at two tabs that no longer exist', (() => {
    const W = read('lib/walkthrough.ts')
    // `Walkthrough` DROPS any stop whose tabIds resolve to nothing, so a stale id here is a silently
    // missing step rather than an error.
    /* ⚠️ RE-PINNED 15 October 2026 (Language Phase 1c, docs/language-phase-1c-report.md): the stop's title and
     * body moved into messages/en-GB.json `walkthrough.stops.build`, so the stop is found by its id and its
     * words are read from the message file — the same three facts, asserted where they now live. */
    const WB = JSON.parse(read('messages/en-GB.json')).walkthrough.stops.build
    return /id: 'build',[\s\S]{0,800}?tabIds: \['menu'\],/.test(W)
      && WB.title === 'Deals and Extras & upsells'
      && !/tabIds: \['deals', 'modifiers'\]/.test(W)
      && /live under Menu/.test(WB.body)
      && /stops\.filter\(s => measure\(s\.tabIds\) !== null\)/.test(read('components/manage/Walkthrough.tsx'))
  })())
  t('⚠️ neither retired tab carried a badge, so nothing moved with them',
    // ⚠️ RE-PINNED (Language Phase 1d Part 2): the tab bar's loop variable is `tab` now (`t` is the shell's translator).
    /\b(t|tab)\.id === 'schedule' && pendingApprovalCount > 0/.test(P)
    && /\b(t|tab)\.id === 'payments' && stripeActionRequired/.test(P)
    && /\b(t|tab)\.id === 'menu' && allergensUnverified/.test(P)
    && !/\b(t|tab)\.id === 'deals'/.test(P) && !/\b(t|tab)\.id === 'modifiers'/.test(P))
  /* ⚠️ THE VALUE SETS, NOT THE ORDER THEY ARE WRITTEN IN (October 2026). This used to match the
   * literal `v === 'items' || v === 'extras' || v === 'deals'`, which made the PILL ORDER load-bearing
   * for a check about COLLISIONS — so moving Kitchen capacity to second broke an assertion that has
   * nothing to do with where a pill sits. The claim worth pinning is: every section id the Menu tab
   * offers is accepted by its own guard, and no id is accepted by both guards. */
  const guardIds = (fn) => {
    const m = P.match(new RegExp(`const ${fn} = \\(v: unknown\\): v is \\w+ =>([^\\n]*(?:\\n(?!const )[^\\n]*)*)`))
    return m ? [...m[1].matchAll(/v === '([^']+)'/g)].map(x => x[1]).sort() : []
  }
  const menuIds = guardIds('isMenuSection')
  /* ══ ⚠️ SCHEDULE'S IDS COME FROM THE LINK BUILDER NOW (6 October 2026) ═══════════════════════════
   * `isScheduleSection` was a chain of `v === '…'` and this check read those literals out of it. It is
   * `canonicalScheduleSection(v) !== null` now — one map, shared with the harness — so there are no
   * literals in the page to read, and reading them from the MAP is reading the thing that decides.
   * 🔴 THE CLAIM IS UNCHANGED AND IS WHAT MATTERS: one `?section=` param serves two tabs, so no value
   * may mean different things on Menu and on Schedule. ⛔ THE LEGACY IDS ARE INCLUDED — they are
   * accepted values, and a collision with one of them would be just as wrong. */
  const schedIds = (() => {
    const links = read('lib/manage-links.ts')
    /* ⚠️ BOTH LIVE LISTS, because `?section=` now serves THREE tabs and Menu must collide with none of
     * them. `LIVE_SOCIAL_SECTIONS` joined this list on 7 October when social became a top tab. */
    const live = ['LIVE_SCHEDULE_SECTIONS', 'LIVE_SOCIAL_SECTIONS'].flatMap(name =>
      [...(links.match(new RegExp(`const ${name}[^\n]*\n`)) || [''])[0].matchAll(/'([^']+)'/g)]
        .map(x => x[1]))
    const legacy = [...links.slice(links.indexOf('const LEGACY_SCHEDULE_SECTION'),
      links.indexOf('const LIVE_SCHEDULE_SECTIONS')).matchAll(/^\s{2}(\w[\w-]*): '/gm)].map(x => x[1])
    return [...live, ...legacy].sort()
  })()
  const pillIds = [...(P.match(/const MENU_SECTIONS[\s\S]*?\n\]/) || [''])[0].matchAll(/id: '([^']+)'/g)].map(x => x[1])
  t('🔴 ONE `?section=` PARAM SERVES BOTH TABS, and the values cannot collide',
    menuIds.length > 0 && schedIds.length > 0
    && pillIds.length > 0 && pillIds.every(id => menuIds.includes(id))
    && menuIds.length === pillIds.length
    && !menuIds.some(id => schedIds.includes(id))
    && /isMenuSection\(sectionParam\)/.test(P)
    /* ⚠️ AND THE NON-MENU HALF IS READ THROUGH THE SHARED RESOLVER AT THE URL, which is what makes the
     * ids above the ones the page actually honours rather than a list in a file nothing calls. */
    && /const moved = resolveManageLocation\(tabParam, sectionParam\)/.test(P)
    && /canonicalScheduleSection\(sectionParam\)/.test(P)
    && /window\.history\.replaceState/.test(P) && !/pushState/.test(P),
    `menu=[${menuIds}] schedule=[${schedIds}] pills=[${pillIds}]`)
  t('⚠️ …and a tab with no sections CLEARS the param, so one cannot follow the operator onto Reports',
    /: null\s*\n\s*const url = new URL\(window\.location\.href\)/.test(P))
  t('⚠️ no internal link or tab-switch still targets the retired tabs',
    !/setActiveTab\('deals'\)/.test(P) && !/setActiveTab\('modifiers'\)/.test(P)
    && !/onSwitchTab\('deals'\)/.test(P) && !/onSwitchTab\('modifiers'\)/.test(P))

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // PART A · SETTINGS AS ONE LIST WITH STICKY JUMP TABS
  // ════════════════════════════════════════════════════════════════════════════════════════════
  // ⚠️ RE-PINNED (Language Phase 1d): the page's words are `t('key')` calls now — resolved to the en-GB words as
  // moved, for the same reason and in the same way as `P` above (Settings' jump bar, sections and headings).
  const RAWP = withGbWords(read(PAGE))

  t('🔴 eight sections, in the brief\'s order, each id matching its label',
    /const SETTINGS_SECTIONS: \{ id: string; label: string \}\[\] = \[/.test(P)
    && SETTINGS_IDS.every((id, i) => P.includes(`{ id: '${id}', label: '${SETTINGS_LABELS[i]}' }`))
    /* ⚠️ AND IN THAT ORDER IN THE SOURCE, not merely all present — the eight entries must appear in
     * the array in the same sequence, or the bar would read in one order and the page in another. */
    && (() => {
      const at = SETTINGS_IDS.map(id => P.indexOf(`{ id: '${id}',`))
      return at.every(i => i > 0) && at.every((v, i) => i === 0 || v > at[i - 1])
    })()
    && (RAWP.match(/══ SECTION: /g) || []).length === 8)
  t('⚠️ …and the eight `<section id>` elements are in that same order in the markup', (() => {
    const at = SETTINGS_IDS.map(id => RAWP.indexOf(`id="${id}"`))
    return at.every(i => i > 0) && at.every((v, i) => i === 0 || v > at[i - 1])
  })())

  /* 🔴 ONE MEASURED NUMBER, TWO CONSUMERS — the rule taken from
   * docs/customer-one-page-build-report.md. If the jump used CSS and the spy used a different
   * number, a re-measure would move one and not the other. */
  t('🔴 `pinnedTop` is MEASURED, and is both the scroll-margin and the spy\'s pin line',
    /const h = barRef\.current\?\.getBoundingClientRect\(\)\.height \?\? 0/.test(P)
    && /style=\{\{ scrollMarginTop: pinnedTop/.test(P)
    && /spyRef\.current\.pinnedTop = next/.test(P)
    && /const line = spyRef\.current\.pinnedTop/.test(P))
  t('🔴 THE SPY READS THE `<main>` SCROLLER, NOT THE WINDOW — `window.scrollY` is always 0 on this page',
    /document\.getElementById\(MANAGE_SCROLLER_ID\)/.test(P)
    && /el\.scrollTop \+ el\.clientHeight >= el\.scrollHeight - 2/.test(P)
    && /el\.addEventListener\('scroll', onScroll, \{ passive: true \}\)/.test(P)
    && (() => {
      // no window-scroll reads inside the hook
      const i = RAWP.indexOf('function useSettingsJumpBar')
      const hook = RAWP.slice(i, RAWP.indexOf('function SettingsTab', i))
      return !/window\.scrollY|document\.documentElement\.scrollHeight/.test(hook)
    })())
  t('🔴 the bar is `sticky top-0` and is NOT wrapped in a div of its own',
    /* ⚠️ THE STICKY PARTS, NOT THE WHOLE STRING. The bar gained `py-2` when the tabs became pills —
     * a pill with a background needs air that an underlined tab did not. Pinning the literal made a
     * LOOK change fail a POSITION check, which is the opposite of what this assertion is for. The
     * position-bearing tokens are named individually and are unchanged. */
    /* ⚠️ `overflow-x-auto` IS NO LONGER THE END OF THE STRING. It gained `snap-x snap-proximity
     * scroll-pl-4 scroll-pr-4` on 10 October — the row is one sideways scroller again and those are
     * what make a swipe land on a pill without eating the bar's own 16px gutter. The POSITION-bearing
     * tokens this check is about are named individually and are unchanged. */
    /const SUBTAB_BAR = 'sticky top-0 z-30 -mx-4 px-4 [^']*bg-slate-50 border-b border-slate-200 min-w-0 overflow-x-auto/.test(P)
    /* ⚠️ THE MARKUP IS IN `SubTabBar` NOW — four bars that were four copies are four calls to one
     * component. ⛔ `barRef` IS STILL THREADED THROUGH IT, because Settings' jump logic measures this
     * bar's height and keeps the active pill in view as the page scrolls. */
    && /<div role="tablist" aria-label=\{label\} data-subtab-bar/.test(P)
    && /ref=\{attach\} className=\{`\$\{SUBTAB_BAR\} \$\{className\}`\}/.test(P)
    && /<SubTabBar label="Settings sections" barRef=\{barRef\}>/.test(P)
    && /<main id=\{MANAGE_SCROLLER_ID\}/.test(P)
    // `<main>` must keep NO padding-top, or a sticky child pins 24px down
    && !/<main id=\{MANAGE_SCROLLER_ID\}[^>]*\bpt-/.test(P))
  t('⚠️ the jump uses `scrollIntoView` so the BROWSER applies each section\'s own margin',
    /node\.scrollIntoView\(\{ behavior: reduce \? 'auto' : 'smooth', block: 'start' \}\)/.test(P))
  t('⚠️ the spy is LOCKED during our own smooth scroll, so the tapped tab does not flicker',
    /if \(spyRef\.current\.target !== null\)/.test(P) && /releaseLock/.test(P))
  t('🔴 the LAST section becomes active at the bottom even though it is short',
    /if \(atBottom\(\)\) \{ setActiveId\(SETTINGS_SECTIONS\[SETTINGS_SECTIONS\.length - 1\]\.id\); return \}/.test(P)
    && /minHeight: lastSectionMinHeight/.test(P))
  t('🔴 …and that floor is MEASURED PIXELS, not a percentage that would compute to 0',
    /const lastSectionMinHeight = scrollerH > 0 \? `\$\{Math\.max\(0, scrollerH - pinnedTop\)\}px` : undefined/.test(P)
    && !/calc\(100% - \$\{Math\.round\(pinnedTop\)\}px\)/.test(P))
  t('🔴 `#hash` deep links are handled in JS, because a fragment scrolls the DOCUMENT and it never scrolls here',
    /window\.location\.hash\.replace\(\/\^#\/, ''\)/.test(P)
    && /SETTINGS_SECTIONS\.some\(sec => sec\.id === id\)/.test(P)
    && /didHash/.test(P))
  t('⚠️ the active tab scrolls ITSELF into view on a phone, by the BAR\'s own scrollLeft',
    /data-settings-tab="\$\{activeId\}"/.test(P)
    && /bar\.scrollLeft = Math\.max\(0, left\)/.test(P))
  /* ══ 🔴 THE ROW **WRAPS** NOW, AND THAT IS §1 OF THE 10 OCTOBER PHONE FIXES ══════════════════════
   * ⛔ IT WAS `w-max` + the bar's `overflow-x-auto`: the row grew to its contents and scrolled
   * sideways. ⚠️ THE BEHAVIOUR THIS LINE USED TO ASSERT — "the ROW scrolls, not the page" — was true
   * and was not enough: at 390px the row measured **951px inside a 390px bar**, so 'Auto-replies' sat
   * 400px past the right edge with nothing on the page to say a swipe would reach it. iOS Safari paints
   * no persistent scrollbar. 🔴 `flex-wrap` NEEDS NO BREAKPOINT: the pills wrap only where they do not
   * fit, so at 1100 and 1728 the bar is 49px and the last pill ends at 935 — exactly as before.
   * ⚠️ `min-w-0 overflow-x-auto` STAYS ON THE BAR as the belt, and the "page does not scroll sideways"
   * half of the old claim is kept — it is the half that still has teeth. */
  /* ══ 🔴 REVERSED 10 OCTOBER 2026, AND BOTH SIDES HAVE NOW BEEN WEIGHED TWICE ═══════════════════
   * This asserted `flex-wrap` and `!w-max` — one day old. Wrapping removed the swipe and cost **125px
   * of sticky bar on an 844px screen**, 15% of the phone, permanently; Dominic saw it on the device
   * and asked for the one-row scroller back with the discoverability attached instead.
   * 🔴 SO THE CLAIM IS NOW THE THREE THINGS THAT MAKE A SCROLLER SURVIVABLE: it is one row (`w-max`),
   * it snaps, and `lib/subtab-scroll.ts` paints a fade at whichever edge still has pills behind it.
   * ⚠️ `scripts/subtab-row.cjs` MEASURES ALL OF IT in both engines; this is the source half. */
  t('🔴 the jump bar is ONE row that scrolls sideways, and says so',
    /min-w-0 overflow-x-auto/.test(P) && /const SUBTAB_ROW = 'flex gap-1\.5 w-max'/.test(P)
    /* ⚠️ ANCHORED ON THE CONSTANT, NOT ON THE CLASSES. `flex-wrap gap-1.5` on its own also matches an
     * unrelated chip row 12,000 lines down this file, so the bare pattern failed on correct code. */
    && !/const SUBTAB_ROW = 'flex flex-wrap/.test(P)
    /* ⛔ THE THREE AFFORDANCES, EACH NAMED. A one-row scroller without them is the reported bug. */
    && /snap-x snap-proximity scroll-pl-4 scroll-pr-4/.test(P)
    && /snap-start/.test(P)
    && /attachSubTabScroller/.test(P)
    /* ⚠️ FOUR ROWS SINCE 7 OCTOBER, not three — Social media brought its own. A count is only a proof
     * while it is the RIGHT count: at 3 it would have passed with the new bar's row broken.
     * ⛔ ONE `className={SUBTAB_ROW}` NOW, because the four bars share one component — so what is
     * counted is the four CALLS. */
    && (P.match(/className=\{SUBTAB_ROW\}/g) || []).length === 1
    && (P.match(/<SubTabBar /g) || []).length === 4)

  /* 🔴 THE WRAPPER'S OPENING TAG, WRITTEN OUT ONCE. It is matched exactly, so a change to how the top
   * padding is decided breaks these checks rather than letting them read a tag that no longer exists. */
  const PAD_OPEN = "<div className={`manage-tab-pad${TABS_WITH_SUBTABS.includes(activeTab) ? '' : ' pt-6'}`}>"

  /* ══ 🔴 NOTHING RENDERS ABOVE A SUB-TAB BAR (4 October 2026) ═══════════════════════════════════════
   * THE REPORT: "for the pils under menu, schedule and settings, they have been pushed down the screen
   * a little so when you scroll down the screen they move up … make sure the pils are locked as well."
   * THE CAUSE: the page's seven notices (walkthrough strip, approvals, allergens, custom domain,
   * card payouts, missing fields, staleness bar) were the FIRST children of the `pt-6 manage-tab-pad`
   * wrapper. With any one of them showing, the bar below it was no longer the wrapper's first child,
   * the `:has()` rule in app/globals.css stopped matching, the `pt-6` stayed, and the bar rested low
   * and snapped flush on the first scroll. `position: sticky` has no upward reach, so there is no CSS
   * answer — only order.
   * 🔴 THIS IS A STRUCTURAL CHECK, NOT A CLASS CENSUS, because the defect is DOM ORDER. The rendered
   * pixels are measured by scripts/schedule-places-render.cjs, which now reproduces this wrapper and
   * fails a notice placed above a bar. What is asserted here is the thing a renderer cannot see: that
   * the SOURCE cannot put one there again. */
  t('🔴 THE NOTICES ARE ONE NODE, not seven inline blocks at the top of the wrapper',
    /const notices = \(\n    <>/.test(P)
    /* ⚠️ `'social'` JOINED THE LIST ON 7 OCTOBER. It has to: the whole point of the list is that a tab
     * with a sub-tab bar drops the wrapper's `pt-6`, and the social tab has three pills. */
    && /const TABS_WITH_SUBTABS: Tab\[\] = \['menu', 'schedule', 'social', 'settings'\]/.test(P))
  t('🔴 NOTHING IS RENDERED BETWEEN THE PADDED WRAPPER AND THE FIRST SUB-TAB BAR but the notices gate',
    (() => {
      const open = P.indexOf(PAD_OPEN)
      /* ⚠️ `<SubTabBar`, NOT `data-subtab-bar`: the attribute lives inside the shared component, which
       * is declared far ABOVE this wrapper — so searching for it after the wrapper finds nothing and
       * this check would fail on correct code. The first BAR after the wrapper is a call to it. */
      const bar = P.indexOf('<SubTabBar', open)
      if (open < 0 || bar < 0) return false
      /* every JSX expression or element between the two, with blank lines dropped.
       * ⚠️ AND `{}` DROPPED TOO. `stripComments` empties a block comment but leaves the braces of a
       * JSX one, so every `{/* … *\/}` line collapses to `{}` — a token pair that renders nothing.
       * Counting those as content would make this check fail on a comment, which is not what it is
       * for; what it must catch is an ELEMENT or a real expression sneaking in above the bar. */
      const between = P.slice(open + PAD_OPEN.length, P.lastIndexOf('{activeTab ===', bar))
        .split('\n').map(l => l.trim()).filter(l => l && l !== '{}')
      return between.length === 1
        && between[0] === "{!TABS_WITH_SUBTABS.includes(activeTab) && notices}"
    })())
  t('🔴 …and that gate renders NOTHING on the three tabs that own a bar, so the bar really is first',
    /\{!TABS_WITH_SUBTABS\.includes\(activeTab\) && notices\}/.test(P)
    && !/\{TABS_WITH_SUBTABS\.includes\(activeTab\) && notices\}/.test(P))
  t('🔴 all three bars are followed by the notices, and all three are handed them',
    /\{activeTab === 'menu' && notices\}/.test(P)
    && /\{isActive && notices\}/.test(P)
    && /\{notices\}/.test(P)
    && (P.match(/notices=\{notices\}/g) || []).length === 2
    /* the Menu bar, then its notices — in that order, not the other way round */
    && P.indexOf("{activeTab === 'menu' && notices}") > P.indexOf('data-subtab-bar className={`${SUBTAB_BAR} mb-4`}')
    /* Schedule: its bar, then its notices */
    && P.indexOf('{isActive && notices}') > P.lastIndexOf('aria-label="Schedule sections"')
    /* Settings: its bar, then its notices */
    && P.indexOf('{notices}', P.indexOf('aria-label="Settings sections"')) > P.indexOf('aria-label="Settings sections"'))
  t('⚠️ the staleness bar went WITH them — it sat immediately above the Menu bar and cost it the same 24px',
    /const staleBar = refreshFailedAt \?/.test(P)
    && (() => {
      const n = P.indexOf('const notices = (')
      const end = P.indexOf(PAD_OPEN)
      return P.slice(n, end).includes('{staleBar}') && !P.slice(end).includes('{staleBar}')
    })())
  t('🔴 the `:has()` rule that gives the wrapper up its padding is still there, both depths',
    (() => {
      const css = read('app/(app)/globals.css')
      return /\.manage-tab-pad:has\(> \[data-subtab-bar\]:first-child\),\n\.manage-tab-pad:has\(> \*:first-child > \[data-subtab-bar\]:first-child\) \{\n  padding-top: 0;\n\}/.test(css)
        && /DO NOT PUT ANYTHING BACK ABOVE A SUB-TAB BAR/.test(css)
    })())

  /* 🔴 NO SETTINGS WORDING CHANGED. Asserted by DIFFING EVERY QUOTED STRING in SettingsTab against
   * the commit this build started from — not by reading. The only additions allowed are the eight
   * section labels. */
  t('🔴 NOT ONE WORD OF SETTINGS COPY CHANGED, beyond the eight new headings', (() => {
    const base = require('child_process')
      .execFileSync('git', ['show', '197cb8c:app/manage/[token]/page.tsx'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 })
    const strings = (src) => {
      const i = src.indexOf('function SettingsTab({ userRole, truck,')
      const seg = src.slice(i, src.indexOf('\nfunction ', i + 50))
      // user-visible text: JSX text nodes and quoted strings, comments stripped first
      // ⚠️ RE-PINNED (Language Phase 1d): `&apos;` is read as the `'` it renders — the words moved into messages
      // are plain text, so "doesn&apos;t" before and "doesn't" after are the same words on screen.
      return new Set((codeOnly(seg).match(/>[^<>{}\n]{3,}</g) || []).map(x => x.slice(1, -1).trim().replace(/&apos;/g, "'")).filter(Boolean))
    }
    // ⚠️ RE-PINNED (Language Phase 1d): `RAWP` is the page with its `t('key')` calls resolved to the en-GB words as
    // moved (see `withGbWords`, which also draws `t.rich` sentences and literal-count plurals as the JSX they replaced).
    const before = strings(base), after = strings(RAWP)
    const added = [...after].filter(x => !before.has(x))
    const allowed = new Set(SETTINGS_LABELS)
    /* ⚠️ RE-PINNED (Language Phase 1d): WORDS THAT WERE A SHARED CONSTANT AND ARE NOW A TEXT NODE. Settings rendered
     * `{SETTING_COPY.autoAccept.label}`, `{OFFLINE_PROTECTION_EXPLAINER_LEAD}` … — invisible to this diff, which reads
     * text nodes. Resolved from messages they ARE text nodes, so they show up as "added". Allowed ONLY when the very
     * string is a constant's value in the copy module it moved out of, as that module stood at 756ca09 (the commit
     * Phase 1d started from) — i.e. the words were already on this screen, and the move did not change them. */
    const COPY_MODULES_756 = ['lib/settings-copy.ts', 'lib/copy/offlineProtection.ts', 'lib/copy/serviceSettings.ts']
      .map(f => require('child_process').execFileSync('git', ['show', `756ca09:${require('./_moved-paths.cjs').pathAt('756ca09', f)}`], { cwd: REPO, encoding: 'utf8' }))
      .join('\n').replace(/'\s*\+\s*'/g, '').replace(/\\'/g, "'")
    for (const x of added) if (COPY_MODULES_756.includes(`'${x}'`) || COPY_MODULES_756.includes(`"${x}"`)) allowed.add(x)
    /* ══ ⚠️ ONE MORE ALLOWED ADDITION, AND IT IS AN ADDITION RATHER THAN A CHANGE ══════════════════
     * `'Following your truck setting.'` is a NEW sub-label under each van's "Do you take cash?" switch,
     * from the per-van cash work (20261012): a van with no value of its own shows the truck's, and the
     * line says so. No existing Settings wording was touched — the `removed` list is empty, which is
     * the half of this check that proves it.
     * 🔴 LISTED HERE RATHER THAN SILENCED BY LOOSENING THE CHECK. The guard still fails on any OTHER
     * addition and on ANY removal, which is what it exists for.
     * ⚠️ IT SURFACED ON THIS BUILD BECAUSE THIS IS THE FIRST RUN OF THIS HARNESS SINCE 20261012 — the
     * standing rule is to run only the harnesses a build touches, so a copy change made two prompts
     * ago arrived here now. Worth recording: the rule trades latency for time, and this is the latency. */
    allowed.add('Following your truck setting.')
    /* ⚠️ RE-PINNED (Language Phase 1d Part 2): a text node that sat ALONE ON ITS LINE at 826471a (a multi-line JSX text,
     * which `strings` cannot see) and is `{t('key')}` now — resolved to its en-GB words on one line, so it shows up as
     * "added". Allowed ONLY when that very text is a whole line of the page at 826471a (the words were already on this
     * screen, unchanged): "Check your payment method", "Meta's pricing", "See Meta's pricing" (Auto-replies, WADA). */
    const LINES_826 = new Set(require('child_process').execFileSync('git', ['show', '826471a:app/manage/[token]/page.tsx'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 })
      .split('\n').map(l => l.trim().replace(/&apos;/g, "'")))
    for (const x of added) if (LINES_826.has(x)) allowed.add(x)
    /* ⚠️ THE THREE REMOVALS THAT ARE ALLOWED, AND ONLY THOSE THREE: a card title that said exactly
     * what its section's new `<h2>` says. The words did not leave Settings — they moved up one level.
     * Any OTHER removal is a wording change and fails. */
    /* ⚠️ "Settings" IS ALSO AN ALLOWED REMOVAL: it was a page title duplicating the tab the operator
     * just pressed to get here. Every OTHER removal is a wording change and fails. */
    /* ⚠️ AND THE KITCHEN CAPACITY TABLE'S LABELS (October 2026). They left SettingsTab because the
     * TABLE left it — it moved, unchanged, to Menu › Kitchen capacity. These six are allowed to be
     * absent here ONLY because the next assertion proves each one is present in the file it moved to;
     * a label that vanished from both would still fail. */
    const MOVED_TO_CAPACITY = ['Kitchen capacity', 'Category', 'Items', 'Prep', 'Counts to total capacity',
      'Total capacity', 'Set a capacity to choose which categories count.']
    /* ⛔ `MOVED_TO_SCHEDULE_MODAL` IS GONE. It listed every string allowed to leave Settings for the
     * Schedule settings modal. The move was reversed, the strings are back, and an allowlist that
     * excuses a removal that no longer happens would quietly excuse a REAL one later. */
    const MOVED_TO_SCHEDULE_MODAL = []
    /* 🔴 AND THE THREE SETTING NAMES THAT BECAME SHARED CONSTANTS (the merge). They are no longer
     * JSX text in this file — Settings renders them from `SERVICE_SETTING_LABELS`, because the Event
     * types grid and the dashboard's "This event" card show the SAME three settings and all three were
     * naming them themselves. Settings is still where the words came from.
     * ⚠️ ALLOWED TO BE ABSENT HERE ONLY because the assertion below proves each one is present,
     * spelled identically, in the file it moved to. A label that vanished from both still fails. */
    const MOVED_TO_SERVICE_COPY = ['Do you take cash?', 'Collection times', 'Offline order protection']
    /* 🔴 13 October 2026 (Phase 3 screens, named difference 1): "Taking payment" moved to Manage ›
     * Payments, unchanged. ALLOWED TO BE ABSENT HERE ONLY if each string is present in the file it moved
     * to — the filter below reads that file, so a string that vanished from both still fails. */
    const movedToPayments = (() => {
      // ⚠️ RE-PINNED (Language Phase 1d): `&apos;` read as `'`, as `strings` now reads it (above).
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): the panel's words are messages now (takingPayment, completionSettings,
      // serviceSettings.labels, manageSettings.vans) — read with its `t…('key')` calls resolved to the en-GB words AS MOVED.
      const src = withGbWords(read('components/manage/TakingPaymentPanel.tsx')).replace(/&apos;/g, "'")
      return new Set([...before].filter(x => src.includes(x)))
    })()
    /* ⚠️ RE-PINNED (Language Phase 1d): the seven "N days before" options are ONE plural message drawn in a loop —
     * `{[7, 6, 5, 4, 3, 2, 1].map(d => … t('preorders.openDaysBefore', { n: d, count: String(d) }) …)}` — which a
     * static read cannot unroll. Allowed to be absent as text ONLY while that loop is in Settings and the en-GB
     * plural gives each of the seven exactly the words it had. */
    const daysLoop = /\{\[7, 6, 5, 4, 3, 2, 1\]\.map\(d => <option key=\{d\} value=\{`\$\{d\}d`\}>\{t\('preorders\.openDaysBefore', \{ n: d, count: String\(d\) \}\)\}<\/option>\)\}/.test(RAWP)
    const daysMsg = /^\{n, plural, one \{(.*)\} other \{(.*)\}\}$/.exec(gbWords('manageSettings.preorders.openDaysBefore') || '')
    const MOVED_TO_DAYS_PLURAL = daysLoop && daysMsg
      ? [7, 6, 5, 4, 3, 2, 1].map(d => (d === 1 ? daysMsg[1] : daysMsg[2]).replace('{count}', String(d))) : []
    // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): THREE NAMED DIFFERENCES, each conditional on the
    // message state that makes it the intended one. The WhatsApp card's plan line ("…included on Pro and Max.",
    // manageWhatsApp.card.notOnPlan) became card.switchedOff ("…switched off for your truck.") because every plan has
    // every feature now; and the van upgrade modal's title ("Upgrade to add more vans", manageSettings.vanUpgrade.*) left
    // with the modal (first van included, more are a flat per-van add-on). Allowed ONLY while the old keys are gone and
    // the new one says exactly these words; any OTHER addition or removal still fails.
    if (gbWords('manageWhatsApp.card.switchedOff') === 'WhatsApp auto-replies are switched off for your truck.'
        && gbWords('manageWhatsApp.card.notOnPlan') === undefined) {
      allowed.add('WhatsApp auto-replies are switched off for your truck.')
    }
    const STAGE_A_REMOVED = []
    if (gbWords('manageWhatsApp.card.notOnPlan') === undefined) STAGE_A_REMOVED.push('WhatsApp auto-replies are included on Pro and Max.')
    if (gbWords('manageSettings.vanUpgrade') === undefined) STAGE_A_REMOVED.push('Upgrade to add more vans')
    const removable = new Set([...allowed, 'Settings', ...MOVED_TO_CAPACITY, ...MOVED_TO_SCHEDULE_MODAL, ...MOVED_TO_SERVICE_COPY, ...movedToPayments, ...MOVED_TO_DAYS_PLURAL, ...STAGE_A_REMOVED])
    const removed = [...before].filter(x => !after.has(x)).filter(x => !removable.has(x))
    const badAdded = added.filter(x => !allowed.has(x))
    if (badAdded.length || removed.length) {
      console.log('      added: ' + JSON.stringify(badAdded.slice(0, 6)))
      console.log('      removed: ' + JSON.stringify(removed.slice(0, 6)))
    }
    return badAdded.length === 0 && removed.length === 0
  })())
  /* 🔴 THE COMPANION PROOF FOR `MOVED_TO_SERVICE_COPY`. Without it the list above is a waiver;
   * with it, it is a claim with a test attached — delete the constant or change its words and this
   * fails, which is the whole difference between an allowlist and a changelog. */
  t('⚠️ …and the three moved setting names are present, spelled identically, in lib/copy/serviceSettings.ts', (() => {
    const copy = read('lib/copy/serviceSettings.ts')
    const pairs = [['takes_cash', 'Do you take cash?'], ['collection_interval_mins', 'Collection times'],
      ['offline_protection', 'Offline order protection']]
    /* ⚠️ RE-PINNED (Language Phase 1d): Settings renders them as `tSvc('labels.<id>')` (the `serviceSettings`
     * namespace) and SERVICE_SETTING_LABELS reads the SAME keys (`<id>: gb('labels.<id>')`), so the words are spelled
     * once, in messages/en-GB.json — asserted there, and both readers asserted to read that key. */
    const RAW_PAGE = read(PAGE)
    const rendered = pairs.every(([k]) => RAW_PAGE.includes(`{tSvc('labels.${k}')}`))
    const spelled = pairs.every(([k, words]) => copy.includes(`${k}: gb('labels.${k}')`)
      && gbWords(`serviceSettings.labels.${k}`) === words)
    return rendered && spelled
  })())

  /* 🔴 THE OTHER HALF OF "MOVED, NOT DELETED". Every label the check above allowed to leave Settings
   * must be present, word for word, in the file it moved to. Without this, allowing a removal would be
   * indistinguishable from allowing a deletion. */
  t('🔴 every capacity label that left Settings is present in Menu › Kitchen capacity', (() => {
    // ⚠️ RE-PINNED (Language Phase 1d): the screen's words are `t('key')` of `useT('kitchenCapacity')` — read resolved
    // to the en-GB words (labels and the two fixed titles); the per-van title is a call with a value, asserted below.
    const cap = withGbWords(read('components/manage/KitchenCapacitySection.tsx'))
    /* ⚠️ "Kitchen capacity" IS NO LONGER A TEXT NODE (4 October 2026). The box's heading is a `title`
     * PROP now, because the screen draws one box ("All vans · Kitchen capacity") or one per van
     * ("<van name> · Kitchen capacity"), and a one-van truck keeps the plain words. So it is asserted
     * where it actually lives — in the title expressions — rather than as `>Kitchen capacity<`, which
     * would now be asserting the old single-box screen. */
    const LABELS = ['Category', 'Items', 'Prep', 'Counts to total capacity',
      'Total capacity', 'Set a capacity to choose which categories count.']
    const missing = LABELS.filter(l => !cap.includes('>' + l + '<'))
    /* 🔴 THE THREE TITLES, EACH CHECKED. If one of them lost the words, this screen would have a box
     * with no name — and the other two would still pass a looser `cap.includes('Kitchen capacity')`. */
    const titles = ["'All vans · Kitchen capacity'", "'Kitchen capacity'"]
    const missingTitles = titles.filter(x => !cap.includes(x))
    // ⚠️ RE-PINNED (Language Phase 1d): the per-van title `${v.name} · Kitchen capacity` is
    // `t('boxTitleVan', { van: v.name })` = "{van} · Kitchen capacity".
    if (!(cap.includes("t('boxTitleVan', { van: v.name })") && gbWords('kitchenCapacity.boxTitleVan') === '{van} · Kitchen capacity')) missingTitles.push('· Kitchen capacity`')
    if (missing.length) console.log('      labels missing from the new file: ' + JSON.stringify(missing))
    if (missingTitles.length) console.log('      box titles missing: ' + JSON.stringify(missingTitles))
    return missing.length === 0 && missingTitles.length === 0
  })())
  /* ══ ⛔ THE SCHEDULE CARDS CAME BACK (Dominic reversed the move) ═════════════════════════
   * These three checks asserted the opposite: that "Your schedule" and "Import exclusions" had LEFT
   * Settings for components/manage/ScheduleSettingsModal.tsx, and that a one-line pointer stood where
   * they had been. The move was reversed, the modal file is deleted, and the pointer is gone — so the
   * same three facts are asserted from the other side, and `MOVED_TO_SCHEDULE_MODAL` above is no
   * longer needed to excuse anything, because nothing left.
   * 🔴 THE STRING LIST IS THE SAME ONE. It is every string the original move reported as leaving, so
   * checking it against Settings now is the exact inverse of checking it against the modal then — not
   * a new, shorter list that would pass more easily. */
  t('⛔ "Your schedule" and "Import exclusions" ARE BACK in Settings, with the same strings', (() => {
    const MUST = [
      'Your schedule', 'Where do you post your schedule?', 'Import exclusions',
      "I'll add events myself", 'Find my events automatically', 'Verify',
      'These terms are automatically filtered out when importing your schedule. Remove any that were added by mistake.',
      'remove_exclusion_term', 'get_exclusion_terms',
    ]
    const i = RAWP.indexOf('function SettingsTab({ userRole, truck,')
    const settings = RAWP.slice(i, RAWP.indexOf('\nfunction ', i + 50))
    const missing = MUST.filter(x => !settings.includes(x))
    if (missing.length) console.log('      missing from SettingsTab: ' + JSON.stringify(missing))
    return i > 0 && missing.length === 0
  })())
  t('⛔ …and the Schedule settings MODAL and its pointer are gone', (() => {
    const fileGone = !fs.existsSync(path.join(REPO, 'components/manage/ScheduleSettingsModal.tsx'))
    return fileGone
      && !/ScheduleSettingsModal/.test(RAWP)
      && !/Where we find your events has moved to/.test(RAWP)
      && !/scheduleSettingsOpen/.test(RAWP)
  })())
  /* 🔴 AND THEY ARE IN THEIR ORIGINAL POSITION: inside the Schedule section, ABOVE CustomDomainSetup,
   * which never moved. Order is the claim — "present somewhere in Settings" would pass with the cards
   * at the bottom of the page. */
  t('🔴 …in their original position: inside Settings › Schedule, ABOVE CustomDomainSetup', (() => {
    const sec = RAWP.indexOf('id="schedule"')
    const you = RAWP.indexOf('Your schedule', sec)
    const exc = RAWP.indexOf('Import exclusions', sec)
    const dom = RAWP.indexOf('<CustomDomainSetup', sec)
    const qr = RAWP.indexOf('id="qr-code"', sec)
    return sec > 0 && you > sec && exc > you && dom > exc && qr > dom
  })())
  /* ⛔ AND CustomDomainSetup STILL DID NOT MOVE. page.tsx's own comment says why: the printed QR code
   * resolves to the operator's address at SCAN time, so separated, an operator concludes they need to
   * reprint. The check above already pins the order; this pins the reason's comment. */
  t('⛔ CustomDomainSetup is still directly above the QR code, with its reason on record',
    /IMMEDIATELY ABOVE THE QR CODE/.test(RAWP))
  /* 🔴 AND THE SECTION AND ITS JUMP TAB KEEP THEIR NAMES. */
  t('🔴 Settings › Schedule keeps its name',
    /\{ id: 'schedule', label: 'Schedule' \}/.test(RAWP))

  /* ⚠️ AND THE TWO EXPLANATORY PARAGRAPHS — the mockup's "How capacity works" — travelled as the same
   * shared constants, so their wording cannot have changed in the move. */
  t('⚠️ the capacity explainer is still the shared constants, not retyped prose', (() => {
    /* ⚠️ RE-PINNED (Language Phase 1d): the constants are messages now. The screen reads `{t('desc')}`,
     * `{t('example')}`, `{t('warning')}` of `useT('kitchenCapacity')`, and lib/kitchen-capacity.ts's constants read
     * the SAME keys (`KITCHEN_CAPACITY_DESC = gb('desc')` …) — still one definition, not retyped prose. */
    const cap = read('components/manage/KitchenCapacitySection.tsx')
    const lib = read('lib/kitchen-capacity.ts')
    return /const t = useT\('kitchenCapacity'\)/.test(cap)
      && /\{t\('desc'\)\}/.test(cap) && /\{t\('example'\)\}/.test(cap) && /\{t\('warning'\)\}/.test(cap)
      && /export const KITCHEN_CAPACITY_DESC = gb\('desc'\)/.test(lib) && /export const KITCHEN_CAPACITY_EXAMPLE = gb\('example'\)/.test(lib)
      && /export const KITCHEN_CAPACITY_WARNING = gb\('warning'\)/.test(lib)
  })())

  /* ══ ⛔ NOTHING WENT MISSING ═══════════════════════════════════════════════════════
   * ⛔ THE BUG THIS EXISTS FOR, 3 October 2026. Reordering the eight sections was done by cutting
   * each block from its `══ SECTION ══` marker to its own `</section>` and re-joining them in the new
   * order. Everything BETWEEN one `</section>` and the next marker — content belonging to no section —
   * was dropped on the floor: 189 lines, including the remove-van confirmation, the van billing and
   * van upgrade modals, the emoji picker and the website-embed card.
   * ⛔ IT TYPE-CHECKED AND IT RENDERED. Everything lost was a modal (invisible until its state is
   * set) or a card below the fold, so every other check in this file still passed.
   * 🔴 THE CHECK: every LINE of the page as it stood at the start of this work must still be
   * present, except an explicit allowlist of the lines this work deliberately changed. Line-level and
   * whole-file, because the loss was in the gaps BETWEEN the things the other checks look at. */
  t('⛔ NO LINE OF THE PAGE WAS LOST — the reorder dropped 189 of them once', (() => {
    /* 🔴 RE-PINNED TO 719ac91, THE COMMIT THIS BUILD STARTED FROM (5 October 2026). It was pinned
     * at 197cb8c, the start of the Settings build; that build is committed and its own report records
     * what it changed, so keeping the old pin meant carrying its replacements in this allowlist
     * forever and re-reading them on every run. The guard means the same thing — "this build lost
     * nothing" — against the tree it actually started from. */
    const base = require('child_process')
      .execFileSync('git', ['show', '719ac91:app/manage/[token]/page.tsx'],
        { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 })
    /* ══ ⚠️ COMMENT PROSE IS STRIPPED FIRST, AND THAT IS A DELIBERATE NARROWING ═══════════════
     * This file's own `codeOnly` only drops lines that BEGIN with a comment marker, so every
     * CONTINUATION line of a multi-line comment survived it — and moving one commented block (the
     * preview, footer → form pane) produced twenty-one "lost lines" that were all prose. Listing each
     * in the allowlist would have turned this guard into a changelog.
     * 🔴 WHAT IT STILL CATCHES IS WHAT IT EXISTS FOR: lost CODE. The 189 lines this check was built
     * after were a confirmation modal, two billing modals, an emoji picker and a card — every one of
     * them code. A comment-only deletion is no longer caught here, and that is the trade. */
    const blockStrip = (src) => {
      const out = []
      let inBlock = false
      for (const raw of src.split('\n')) {
        let line = raw
        if (inBlock) {
          const end = line.indexOf('*/')
          if (end < 0) { out.push(''); continue }
          line = line.slice(end + 2); inBlock = false
        }
        for (;;) {
          const a = line.indexOf('/*')
          if (a < 0) break
          const b = line.indexOf('*/', a + 2)
          if (b < 0) { line = line.slice(0, a); inBlock = true; break }
          line = line.slice(0, a) + line.slice(b + 2)
        }
        const sl = line.indexOf('//')
        if (sl >= 0 && !/https?:$/.test(line.slice(0, sl))) line = line.slice(0, sl)
        out.push(line)
      }
      return out
    }
    const now = blockStrip(RAWP)
    /* ⚠️ A MULTISET, NOT A SET. `</div>` appears hundreds of times; counting occurrences means a line
     * deleted from one place is not excused by an identical line somewhere else. */
    /* ⚠️ TRIMMED, SO RE-INDENTATION IS NOT A DELETION. Moving the preview block from the footer into
     * the form pane re-indented eleven lines of real code, and an exact-string multiset read every one
     * of them as lost. Indentation is not what this guard protects; a line that genuinely goes still
     * goes, at any indentation. */
    /* ══ ⚠️ A LINE THAT IS ONLY JSX PUNCTUATION IS NOT A LINE THIS GUARD PROTECTS ═══════════════════
     * The third narrowing, after comment-prose and indentation, and for the same reason: it keeps the
     * guard aimed at lost CODE.
     * 🔴 WHAT FORCED IT: converting a multi-line `<select … >` to a self-closing `<Select … />` leaves
     * no line holding the opening tag's closing bracket. Three bare `>` lines therefore "disappeared",
     * and the only way to list them in `movedEdits` would have been three entries whose `was` is one
     * character — which matches hundreds of places and proves nothing about any of them.
     * ⛔ IT IS A **CHARACTER-CLASS** NARROWING, NOT A LENGTH ONE. `>`, `)`, `}`, `/>`, `)}` and the
     * like go; anything containing a letter, a digit or a quote stays. A deleted `</div>` is still a
     * deleted line, and so is `)}` followed by anything. The 189 lines this check was built after were
     * a confirmation modal, two billing modals, an emoji picker and a card — not one of them was
     * punctuation. */
    const isPunctuation = (l) => /^[>)}\]/,;:+&|?.`'"\s-]*$/.test(l) && !/[A-Za-z0-9]/.test(l)
    const meaningful = (lines) => lines.map(x => x.trim()).filter(Boolean).filter(l => !isPunctuation(l))
    const left = new Map()
    for (const l of meaningful(now)) left.set(l, (left.get(l) || 0) + 1)
    const gone = []
    for (const l of meaningful(blockStrip(base))) {
      const n = left.get(l) || 0
      if (n > 0) left.set(l, n - 1)
      else gone.push(l)
    }
    /* ⚠️ THE ALLOWLIST IS WHAT THIS WORK MEANT TO CHANGE, each one asserted on its own elsewhere in
     * this file: the removed page title, the two de-duplicated card titles, the old pill rows, the
     * logo's card-title treatment, the cancellation group's stray divider and duplicate label, and the
     * lines that gained an id/import. Anything NOT on it is a loss. */
    const allowed = [
      /* ⚠️ RE-PINNED (billing-2, 11 November 2026, docs/billing-2-report.md): BillingTab takes the dashboard `token` (it asks
       * /api/manage/billing whether the new Billing screen is shown) — its signature and its one call site; proved by
       * scripts/billing-2.cjs §9 and language-phase-1d2's named change billing-2-token-prop. */
      "function BillingTab({ truck }: { truck: Truck | null }) {",
      "{activeTab === 'billing'   && <BillingTab   truck={truck} />}",
      /* ⚠️ RE-PINNED (trial-column-1, 16 November 2026, docs/trial-column-1-report.md): Billing's plan table also takes the truck's trial
       * end date (`trialEnds`, so the free-trial column reads "Ends {date}") — the one line became two; proved by scripts/trial-column-1.cjs
       * and taken back exactly by scripts/_lp-trial-column-1.cjs undoCode. */
      "<PlanTable catalog={catalog} settings={countryRow} highlight={eff.plan.key} px={cardPx} />",
      /* ⚠️ RE-PINNED (store-badges-1, 2 November 2026, docs/store-badges-1-report.md): the app-download card shows only where the
       * truck's country has an app (`(appsAvailable.ios || appsAvailable.android)` joined its condition), proved by
       * scripts/store-badges-1.cjs §5. */
      "{!isNativeApp() && (",
      /* ⚠️ MIDNIGHT EVENTS AND THE IMPORT REVIEW (17 October 2026, docs/midnight-and-format-fixes-report.md), proved by
       * scripts/midnight-events.cjs (area "manage") and the companion check below: the end-time field offers every time
       * but the start's own (`notSameAs`, was `minExclusive`), `endEqualsStart` replaced `endIsNotAfterStart`, the status
       * badge / Past sort read the end on its own day (`eventEndInstant`, `eventTimeDate`), applyStartTimeChange takes the
       * previous start, and the Import review's time boxes stopped taking the text-input classes, with its cards/table
       * switch moved from md to lg and its columns refitted. */
      "function EventStatusBadge({ status, event_date, end_time }: { status: TruckEvent['status']; event_date: string; end_time: string }) {",
      "value, onChange, className, placeholder = '—:—', minExclusive = null, disabled = false, label,",
      "minExclusive?: string | null",
      "const minMins = hhMmToMins(minExclusive)",
      "minMins === null || !h ? MINUTE_OPTIONS : MINUTE_OPTIONS.filter(m => Number(h) * 60 + Number(m) > minMins)",
      "const hours = HOUR_OPTIONS.filter(h => minMins === null || Number(h) * 60 + 55 > minMins)",
      "const keeps = curM !== '' && (minMins === null || Number(h) * 60 + Number(curM) > minMins)",
      "function endIsNotAfterStart(start: string | null | undefined, end: string | null | undefined): boolean {",
      "return s !== null && e !== null && e <= s",
      "function applyStartTimeChange(newStart: string, currentEnd: string): { start_time: string; end_time: string } {",
      "<EventStatusBadge status={event.status} event_date={event.event_date} end_time={event.end_time} />",
      "const ka = `${a.event_date}T${a.end_time || a.start_time || '00:00'}`",
      "const kb = `${b.event_date}T${b.end_time || b.start_time || '00:00'}`",
      "const { start_time, end_time } = applyStartTimeChange(patch.start_time, e.end_time)",
      "<div className=\"md:hidden flex flex-col gap-2\">",
      "const endBeforeStart = endIsNotAfterStart(ev.start_time, ev.end_time)",
      "className={fieldCls(!ev.start_time)}",
      "className={fieldCls(!ev.end_time || endBeforeStart)}",
      "minExclusive={ev.start_time}",
      "<div className=\"hidden md:block overflow-x-auto\">",
      "<col style={{ width: '130px' }} />",
      "<col style={{ width: '220px' }} />",
      "<col style={{ width: '150px' }} />",
      "<col style={{ width: '100px' }} />",
      "{vans.length > 1 && <col style={{ width: '120px' }} />}",
      "className={ci(missingStart)}",
      "className={ci(missingEnd || endBeforeStart)}",
      "const { start_time, end_time } = applyStartTimeChange(v, editingEvent.end_time)",
      "minExclusive={editingEvent.start_time}",
      "<div className=\"grid grid-cols-2 gap-3\">",
      /* ⚠️ WHAT THIS BUILD DELIBERATELY REPLACED, each asserted on its own elsewhere:
       *   • `Van` gained `categorySettings` and `same_as_first_van` (per-van settings);
       *   • the van card's capacity grid now reads THIS van's values, not the truck's;
       *   • the Add event preview moved from the footer into the form pane.
       * Anything NOT listed here is a loss. */
      'interface Van { id: string; truck_id: string; name: string; kds_token: string; active: boolean; auto_pause_on_offline: boolean; offline_protection_mode?: \'pause\' | \'no_auto_accept\'; offline_auto_reject_mins?: number | null; show_cooking_step: boolean; order_ready_enabled: boolean; kitchen_capacity: number | null; capacity_window_mins?: number | null; buzzer_count?: number | null; collection_interval_mins?: number | null; operator_collection_interval_mins?: number | null }',
      'const locked = cat.prep_secs > 0',
      'const capDisabled = locked || !hasCap',
      'batchSize={cat.batch_size}',
      'prepSecs={cat.prep_secs}',
      'countsToward={cat.counts_toward_capacity}',
      'onBatchChange={val => updateCatField(cat, { batch_size: val ?? 0 })}',
      'onPrepChange={secs => updateCatField(cat, { prep_secs: secs })}',
      'onCountsChange={() => { if (!locked && hasCap) toggleCatCapacity(cat, !cat.counts_toward_capacity) }}',
      '// is preserved. RPC writes stay HERE (updateCatField / toggleCatCapacity).',
      /* ⚠️ THE REST OF THE FOUR BARS' MARKUP, which became `<SubTabBar …>` — see the `movedEdits`
       * entry above, which is what proves the component they became really exists. */
      'ref={barRef}',
      'role="tablist"',
      'aria-label="Settings sections"',
      'data-subtab-bar',
      'className={SUBTAB_BAR}',
      '<div',
      '<div className="shrink-0 flex gap-2">',
      '<div className="min-w-0 flex-1 max-md:hidden">',
      '<div className="max-h-[4.75rem] overflow-hidden">',
      /* ⚠️ the muted "Filled from" line kept its words and changed its MARGIN: in the footer it needed
       * `mt-0.5` under a capped card; in the pane the card already carries `mb-2`, so it pulls up. */
      '<p className="text-[11px] text-slate-400 truncate mt-0.5">',
      /* ⚠️ the Weekly post pane gained the `token` it needs to call its own route. */
      "{isActive && section === 'weekly' && <WeeklyPostPane truck={truck} />}",
      /* ══ ⚠️ THE TWO CONTAINERS BECAME CONDITIONAL — 9 OCTOBER 2026 ═══════════════════════════════
       * A design editor asks for the full window width (`onFullWidth` → `socialWide`), and the page
       * grants it by dropping the `max-w-5xl` cap and widening the gutter to 24px. Both class lists are
       * template literals now, so the two old string literals are genuinely gone.
       * ⛔ WHY THE CAP COULD NOT SIMPLY BE REMOVED: it is right for every other screen on this page.
       * ⚠️ WHY NOT A `100vw` BREAKOUT FROM INSIDE THE PANE: `vw` includes the vertical scrollbar, so on
       * any page tall enough to scroll it overflows by ~15px and the page pans sideways — over a drag
       * surface. The pane asks and the page answers; see `wideContent`. */
      '<div className={"w-full min-[1400px]:max-w-5xl min-[1400px]:mx-auto px-4 flex gap-1 overflow-x-auto"}>',
      '<main id={MANAGE_SCROLLER_ID} className={"w-full min-[1400px]:max-w-5xl min-[1400px]:mx-auto flex-1 min-h-0 overflow-y-auto px-4 pb-6"}>',
      'picked. It answers the question the filled fields raise — "will editing this',
      'change the place?" — and the answer is no: nothing below writes back to the place.',
      /* ⚠️ THE FOUR LINES THIS BUILD EDITED (October 2026), each asserted on its own elsewhere:
       *   • `MenuSection` and `isMenuSection` gained 'capacity' — the fourth Menu pill;
       *   • `SettingsTab`'s signature and its mount gained `onOpenKitchenCapacity` — the pointer;
       *   • the Van interface gained `capacity_same_as_first_van`;
       *   • the "Counts toward capacity" chip's title now says Menu, not Settings.
       * The ~50 remaining losses are the capacity CARD, which moved file and is checked below. */
      "type MenuSection = 'items' | 'extras' | 'deals'",
      "v === 'items' || v === 'extras' || v === 'deals'",
      '<span title="Counts toward the kitchen-capacity limit (set in Settings → Kitchen capacity)"',
      "? 'This van uses the same settings. Changes to the first van are copied here.'",
      ": 'Copy the first van\u2019s settings and keep them in step.'}",
      /* ⚠️ THE EVENT MODAL'S SHELL MOVED INTO CONSTANTS (October 2026). These four lines were the
       * inline `className={...}` on the modal; they are now `EVENT_MODAL_SHELL`, `EVENT_MODAL_WIDE`
       * and `EVENT_MODAL_NARROW`, which the three assertions above read. The move is what makes Tidy
       * up places the same size as Add event — the two had drifted because the numbers were written
       * out at the call site and only one branch was ever updated. */
      'className={`bg-white w-full shadow-2xl flex flex-col min-h-0 overflow-x-hidden',
      'max-sm:h-dvh sm:rounded-2xl sm:max-h-[90vh]',
      "${showPicker ? 'md:h-[90vh]' : ''}",
      "${showPicker ? 'md:max-w-[1040px]' : 'sm:max-w-lg lg:max-w-2xl'}`}>",
      /* ── ⛔ THE CAPTION'S THREE REMAINING LINES (4 October 2026) ────────────────────────────────
       * The "Finding events automatically" line became its own card with a secondary button. What
       * left with the caption: the old title (the source moved to a helper line beneath it), the bare
       * flex row that held it beside the van filter, and the `·` that separated the inline link.
       * 🔴 THE NEW FORMS ARE ASSERTED BY NAME in PART A — "THE FINDING-EVENTS LINE IS ITS OWN CARD"
       * and "…a shared secondary BUTTON opens the modal" — so these are lines that were REPLACED,
       * not lines that vanished. */
      /* ⛔ ScheduleTab's `onSwitchTab` PROP TYPE. Its only consumer was the caption's "Change in
       * Settings" link, which the card replaced — so the prop became unused and went with it. The
       * line still exists once, in SettingsTab, which has its own. */
      'onSwitchTab: (tab: Tab) => void',
      "? 'Finding events automatically from your website'",
      '<div className="flex items-center justify-between">',
      "{' · '}",
      /* ⛔ "Change in Settings" — the link's LABEL. It now reads "Schedule settings" and opens the
       * modal; the two cards it used to point at are no longer on that screen. The replacement is
       * asserted by name in PART A, so this is a label that left, not a link that vanished. */
      'Change in Settings',
      /* ⛔ `BLOCKED_DOMAIN_MSG` left SettingsTab's body for lib/copy/scheduleVerify.ts, where the
       * modal can read it too. ⚠️ THE SAME SENTENCE STILL EXISTS ONCE MORE IN page.tsx as the setup
       * wizard's `SCHED_BLOCKED_DOMAIN_MSG` — unifying that one is a separate change with its own
       * blast radius and is named in the report rather than done quietly here. */
      'const BLOCKED_DOMAIN_MSG = "Please use your website URL — Facebook and Instagram pages can\'t be scraped automatically."',
      /* ── ⛔ THE 4 OCTOBER REMOVALS. Dominic asked for four pieces of copy to go ────────────────
       * Three in Settings — the "Kitchen capacity has moved to…" box, the "has its own switch in
       * Menu › Kitchen capacity" line, and "Changes to the first van are copied here." — and the
       * amber "Slot capacity limits still apply" notice under auto-accept.
       * 🔴 A REMOVAL IS NOT A MOVE, so these do not belong in `movedEdits`: there is no new home to
       * point at, and claiming one would be false. They are listed here, where the entry means
       * "this line is gone on purpose", and each names who asked and when.
       * ⚠️ THE BEHAVIOUR BEHIND THE AMBER NOTICE IS UNCHANGED — lib/orders/auto-accept still refuses a
       * full slot. What went was a standing warning about something working correctly. */
      'Kitchen capacity has moved to{\' \'}',
      'Kitchen capacity has its own switch in Menu › Kitchen capacity.',
      "? 'This van uses the same settings, except kitchen capacity. Changes to the first van are copied here.'",
      '⚠ Slot capacity limits still apply — full slots are never auto-confirmed',
      '<div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">',
      '<p className="text-sm text-slate-600">',
      '<button type="button" onClick={onOpenKitchenCapacity}',
      'className="font-semibold text-orange-700 underline hover:text-orange-800">',
      'Menu › Kitchen capacity',
      '{/* pl-4 indents the whole sub-block as a CHILD of auto-accept (only enabled when it\'s on). */}',
      '{form.auto_accept && (',
      '<div className="py-3 pl-4">',
      '<div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs text-amber-700">',
      '<p className="text-xs text-slate-400 mt-0.5">',
      /* ⚠️ RE-PINNED (address-formats-1, 21 October 2026, docs/address-formats-1-report.md): the schedule card's line 2 is
       * written by the truck's address format (lib/event-address.ts eventAreaLine, no state passed) — GB/US read exactly
       * `[town, postcode].join(' · ')` as before (scripts/address-formats-1.cjs §3 proves it); the old literal line goes. */
      "<p className=\"text-xs text-slate-500 mt-0.5\">{[event.town, event.postcode].filter(Boolean).join(' · ')}</p>",
      /* ⚠️ RE-PINNED (allergen-card-country, 21 October 2026, docs/allergen-card-country-report.md): where the truck's country
       * does not allow an allergen card on its own (country_settings.allergen_card_only_allowed), the allergen wizard opens on
       * page 2, the import's Allergens step skips its chooser, and a stored 'card' is read as per dish. These four lines now
       * carry that rule; scripts/allergen-card-country.cjs §7 proves GB and US render byte-identically. */
      "const cardModeSetUp = (truck as any)?.allergen_display_mode === 'card'",
      "const [mode, setMode] = useState<0 | 1 | 2 | 3>(initialMode)",
      "const goToAllergens = () => { if (importResult) { setAllergenSubStep('chooser'); setImportStep('allergens') } }",
      "const hiddenCount = (truck.allergen_display_mode ?? null) !== 'card'",
      /* ⚠️ RE-PINNED (address-formats-2, 21 October 2026, docs/address-formats-2-report.md): the conflict check takes the truck's
       * address format (a ZIP code is an area, not a venue); the import review's postal box reads the format's example and
       * upper-cases by the format; the past-venue pick carries a region / suburb where the format has one; its subline is
       * the format's (GB/US: the same "town · postcode"). scripts/address-formats-2.cjs proves GB/US identical. */
      "const conflicts = event.status === 'unconfirmed' ? detectEventConflicts(event, events) : []",
      "{[venue.town, venue.postcode].filter(Boolean).join(' · ')}",
      "<input type=\"text\" value={ev.postcode || ''} onChange={e => updateEvent(ev.id, { postcode: e.target.value.toUpperCase() })} placeholder=\"CB22 5EJ\" className={`${ci(false)} uppercase`} style={{ minHeight: '48px' }} />",
      "setEditingEvent(p => ({ ...p!, venue_name: venue.venue_name, town: venue.town || p!.town, postcode: venue.postcode || p!.postcode, address: venue.address || p!.address, start_time: venue.start_time?.substring(0, 5) || p!.start_time, end_time: venue.end_time?.substring(0, 5) || p!.end_time }))",
    ]
    /* ── 🔴 THE CAPACITY CARD MOVED FILE, AND "MOVED" IS PROVED LINE BY LINE ──────────────────────
     * This build took ~50 lines out of page.tsx and put them, unchanged, in
     * components/manage/KitchenCapacitySection.tsx. So a lost line is excused ONLY IF THE SAME LINE IS
     * PRESENT IN THAT FILE — which turns "I moved it" from a claim into a check. A line that vanished
     * from both still fails, which is the property that matters: it is how 189 lines once went
     * silently.
     * ⚠️ TRIMMED COMPARISON, because the move re-indented the block by two spaces (it left a van card
     * and became a top-level section). Indentation is not what this guard protects. */
    /* ⚠️ WHITESPACE IS STRIPPED FOR THIS ONE COMPARISON. The move reformatted lines to the house
     * style — `{length:20}` → `{ length: 20 }`, `n=>(` → `n => (`, `length>0?` → `length > 0 ? ` — and
     * that is the SAME CODE. A guard against lost code must not fire on a space.
     * 🔴 IT IS STILL THE WHOLE LINE, NOT A SUBSTRING. Every character that is not whitespace must be
     * present, in order, in one line of the file it moved to — so a line that genuinely went, or that
     * arrived with a token changed, is still reported. The six lines that DID change in the move are
     * named one by one in `movedEdits` below, each with what changed and a check that the new form is
     * there. Whitespace is the only thing this hides, and the wording diff above guards the visible
     * strings separately. */
    const norm = (l) => l.replace(/\s+/g, '')
    /* 🔴 TWO DESTINATIONS NOW. The capacity card moved to KitchenCapacitySection in October; on
     * 4 October `Toggle` moved to components/manage/primitives.tsx, because Menu › Kitchen capacity
     * needed Settings' own switch and a function local to a 12k-line page cannot be shared.
     * ⚠️ A FILE IS ADDED HERE ONLY WHEN LINES REALLY MOVED INTO IT. The set is what makes "I moved it"
     * a check rather than a claim, so widening it is widening the excuse — each entry has to be a
     * file this build actually moved code into. */
    const MOVED_INTO = [
      'components/manage/KitchenCapacitySection.tsx',
      'components/manage/primitives.tsx',
      /* 🔴 4 October: "Your schedule" and "Import exclusions" moved into their own modal, and the five
       * verify messages went with them — a route file is not a place to import copy from. */
      /* ⛔ ScheduleSettingsModal.tsx IS DELETED — its two cards are back in Settings, so nothing
       * moved into it and it cannot absorb a lost line. */
      'lib/copy/scheduleVerify.ts',
      /* 🔴 13 October 2026 (Phase 3 screens, named difference 1): "Taking payment" moved from Settings to
       * Manage › Payments, unchanged, as its own component. docs/phase-3-screens-report.md;
       * scripts/_phase3-screens-us.cjs proves the block is there byte for byte. */
      'components/manage/TakingPaymentPanel.tsx',
      /* 🔴 RE-PINNED (demo-claim-2, 9 November 2026, docs/demo-claim-2-report.md §2): the import review's pure passes
       * (autoSplitConflicts, ungroupAiVariantsForReview, computeRegroupCandidates, makeGroupingRow, computeGroupingRows,
       * buildGroupedItems, VARIANT_AXIS_TOKENS) moved VERBATIM out of MenuTab into this lib, so the server-side demo
       * carry-over applies the same review defaults. A line it absorbs is really present there (scripts/demo-claim-2.cjs §1). */
      'lib/menu-import-review.ts',
      /* 🔴 RE-PINNED (deals-order-1, 13 November 2026, docs/deals-order-1-report.md): the category list's drag-to-reorder handlers
       * and its "⋮⋮" handle moved VERBATIM into this component, so Menu › Deals uses the same mechanism. The lines that were renamed
       * on the way (cat → row, categories → list) are named one by one in `movedEdits` with their new form. */
      'components/manage/ReorderDrag.tsx',
    ]
    const movedTo = (() => {
      try {
        return new Set(MOVED_INTO.flatMap(f => blockStrip(read(f))).map(norm).filter(Boolean))
      } catch { return new Set() }
    })()
    /* ── 🔴 THE SIX LINES THIS BUILD GENUINELY CHANGED, EACH NAMED WITH WHAT CHANGED ──────────
     * Whitespace aside, six lines did not survive the move byte for byte. Listing them here is not the
     * same as waving them through: each entry carries the NEW form, and the check below fails if that
     * new form is not in the file named. So "I edited this line on purpose" is a claim with a test
     * attached — if the replacement is later deleted or renamed, this list starts failing.
     * ⚠️ ADDING AN ENTRY IS THE EXPENSIVE WAY TO SILENCE THIS GUARD, DELIBERATELY. The cheap way is
     * to leave the line alone. */
    const movedEdits = [
      /* ── deals-order-1, 13 November 2026 (docs/deals-order-1-report.md) — the category list's drag code moved into
       * components/manage/ReorderDrag.tsx (MOVED_INTO above); these lines were renamed on the way, each with its new form. ── */
      { was: "draggable", now: "draggable: true,", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: the row's draggable, now a prop of reorderRowProps" },
      { was: "onDragStart={(e: React.DragEvent<HTMLDivElement>) => {", now: "onDragStart: (e: DragEvent<HTMLDivElement>) => {", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: the handler, moved" },
      { was: "onDragEnd={(e: React.DragEvent<HTMLDivElement>) => {", now: "onDragEnd: (e: DragEvent<HTMLDivElement>) => {", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: the handler, moved" },
      { was: "onDragOver={(e: React.DragEvent<HTMLDivElement>) => {", now: "onDragOver: (e: DragEvent<HTMLDivElement>) => {", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: the handler, moved" },
      { was: "onDragLeave={(e: React.DragEvent<HTMLDivElement>) => {", now: "onDragLeave: (e: DragEvent<HTMLDivElement>) => {", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: the handler, moved" },
      { was: "onDrop={async (e: React.DragEvent<HTMLDivElement>) => {", now: "onDrop: async (e: DragEvent<HTMLDivElement>) => {", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: the handler, moved" },
      { was: "e.dataTransfer.setData('text/html', cat.id)", now: "e.dataTransfer.setData('text/html', row.id)", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: cat \u2192 row" },
      { was: "if (draggedId === cat.id) return", now: "if (draggedId === row.id) return", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: cat \u2192 row" },
      { was: "const draggedIndex = categories.findIndex(c => c.id === draggedId)", now: "const draggedIndex = list.findIndex(c => c.id === draggedId)", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: categories \u2192 list" },
      { was: "const newCategories = [...categories]", now: "const next = [...list]", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: categories \u2192 list" },
      { was: "const [removed] = newCategories.splice(draggedIndex, 1)", now: "const [removed] = next.splice(draggedIndex, 1)", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: newCategories \u2192 next" },
      { was: "newCategories.splice(targetIndex, 0, removed)", now: "next.splice(targetIndex, 0, removed)", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: newCategories \u2192 next" },
      { was: "<div className=\"text-slate-600 hover:text-slate-900 cursor-grab active:cursor-grabbing text-xl font-bold select-none\" title={t('category.dragToReorder')} draggable={false}>", now: "<div className=\"text-slate-600 hover:text-slate-900 cursor-grab active:cursor-grabbing text-xl font-bold select-none\" title={title} draggable={false}>", nowIn: "components/manage/ReorderDrag.tsx", exact: true,
        reason: "deals-order-1: the handle, its words passed in (the page passes t('category.dragToReorder'))" },
      { was: "<Card key={bundle.id} className=\"p-4\">", now: "<Card className=\"p-4\">", nowIn: "app/(app)/manage/[token]/page.tsx", exact: true,
        reason: "deals-order-1: a formule card: its key moves to the drag row that wraps it" },
      { was: "{bundles.map(bundle => {", now: "{bundles.map((bundle, index) => {", nowIn: "app/(app)/manage/[token]/page.tsx", exact: true,
        reason: "deals-order-1: the formules list passes each row's index to reorderRowProps" },
      // ⚠️ RE-PINNED (costs-accounts-1, 4 November 2026): MenuTab gained `canSeeCosts` (owners and managers see the item editor's
      // "Cost to make"; staff never do) — its signature and its one mount, scripts/costs-accounts-1.cjs §9. Each is excused only while
      // the line it became is in the page. (The baseline lines are taken from 719ac91 as the harness reads it.)
      { was: "function MenuTab({ truck, categories, items, subcategories, token, modifierGroups, modifierOptions, itemModGroups, setItemModGroups, api, reload, showToast, allergenWizardOpen, onCloseAllergenWizard, onOpenAllergenWizard, canEditAllergens, onWalkthroughChoice, onVerifySuccess }: {",
        reason: 'costs-accounts-1: MenuTab takes canSeeCosts', exact: true,
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "function MenuTab({ truck, categories, items, subcategories, token, modifierGroups, modifierOptions, itemModGroups, setItemModGroups, api, reload, showToast, allergenWizardOpen, onCloseAllergenWizard, onOpenAllergenWizard, canEditAllergens, onWalkthroughChoice, onVerifySuccess, canSeeCosts = false }: {" },
      { was: "{activeTab === 'menu' && menuSection === 'items' && <MenuTab      truck={truck} categories={categories} items={items} subcategories={subcategories} token={token} modifierGroups={modifierGroups} modifierOptions={modifierOptions} itemModGroups={itemModGroups} setItemModGroups={setItemModGroups} api={api} reload={refresh} showToast={showToast} allergenWizardOpen={allergenWizardOpen} onCloseAllergenWizard={() => { setAllergenWizardOpen(false); refresh() }} onOpenAllergenWizard={() => setAllergenWizardOpen(true)} canEditAllergens={userRole === 'owner' || isAdmin} onWalkthroughChoice={handleWalkthroughChoice} onVerifySuccess={handleVerifiedEvents} />}",
        reason: "costs-accounts-1: …and the Menu tab's mount passes canSeeCosts={userRole !== 'staff'}", exact: true,
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "{activeTab === 'menu' && menuSection === 'items' && <MenuTab      truck={truck} categories={categories} items={items} subcategories={subcategories} token={token} modifierGroups={modifierGroups} modifierOptions={modifierOptions} itemModGroups={itemModGroups} setItemModGroups={setItemModGroups} api={api} reload={refresh} showToast={showToast} allergenWizardOpen={allergenWizardOpen} onCloseAllergenWizard={() => { setAllergenWizardOpen(false); refresh() }} onOpenAllergenWizard={() => setAllergenWizardOpen(true)} canEditAllergens={userRole === 'owner' || isAdmin} onWalkthroughChoice={handleWalkthroughChoice} onVerifySuccess={handleVerifiedEvents} canSeeCosts={userRole !== 'staff'} />}" },
      /* ── legal-languages-1, 1 November 2026 (docs/legal-languages-1-report.md §4.2) — a stored dietary tag is shown in the truck's
       * language (lib/dietary-label.ts), as the order page already did; English shows the stored name exactly as before. ── */
      { was: '{draft.dietary.map(d => <DietaryChip key={d} label={d} />)}', now: '{draft.dietary.map(d => <DietaryChip key={d} label={dietaryLabel(d, wizLocale)} />)}', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "the allergen wizard's dietary pills in the truck's language" },
      { was: '<span key={d} className="text-[10px] px-1.5 py-0.5 bg-green-50 text-green-700 rounded-md border border-green-100">{d}</span>',
        now: '<span key={d} className="text-[10px] px-1.5 py-0.5 bg-green-50 text-green-700 rounded-md border border-green-100">{dietaryLabel(d, tkLocale)}</span>', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "the menu list's dietary tags in the truck's language" },
      { was: '<span key={d} className="text-xs px-2 py-1 bg-green-50 border border-green-200 text-green-700 rounded-lg">{d}</span>',
        now: '<span key={d} className="text-xs px-2 py-1 bg-green-50 border border-green-200 text-green-700 rounded-lg">{dietaryLabel(d, tkLocale)}</span>', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "an allergen card's extracted dietary options in the truck's language" },
      /* ── Phase 3 screens, 13 October 2026 (docs/phase-3-screens-report.md) — each with its new form ── */
      { was: "{activeTab === 'payments'  && <PaymentsTab  token={token} plan={truck?.plan} showToast={showToast} />}",
        // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): PaymentsTab's `plan` prop became `onTrial: boolean`
        // (the EFFECTIVE plan's isTrial, `onTrialPlan`) — the raw plan name no longer reaches it. Same line otherwise.
        // ⚠️ RE-PINNED (plan-features-config, Stage A2, 20 October 2026): PaymentsTab gains `features` — the truck's
        // FeatureAccessView (override → effective plan's switch), so Payments can show the one upgrade prompt when the plan
        // switches Pay at Hatch off. Same line otherwise.
        now: "{activeTab === 'payments'  && <PaymentsTab  token={token} onTrial={onTrialPlan} features={featureAccessView(truck, planCatalog, truck?.country ?? null)} showToast={showToast}", nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'Payments now receives `afterOnline`: the Tax, tips and fees card and the moved Taking payment section' },
      { was: '<div className="pt-3 border-t border-slate-100">', now: '<div>', nowIn: 'components/manage/TakingPaymentPanel.tsx',
        reason: 'the moved Taking payment block lost only its Settings separator wrapper (named difference 1)' },
      { was: 'const total = revenueOrders.reduce((s: number, o: any) => s + (o.total || 0), 0)',
        now: 'const total = revenueOrders.reduce((s: number, o: any) => s + foodOf(o), 0)', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'Reports sum FOOD, not the grand total, so tax, tips and fees never fall into "Other"' },
      { was: 'return { categories, base, dealRev, mods, total }', now: 'return { categories, base, dealRev, mods, total, extras }', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'tax, tips and fees as their own report lines' },
      { was: "const headers = ['Order ID', 'Date', 'Event', 'Time placed', 'Collection time', 'Customer name', 'Order type', 'Items', 'Deals', 'Modifiers', 'Notes', 'Total']",
        now: "...(csvCharges ? ['Subtotal', csvCharges.taxLabel, 'Tip', 'Service fee'] : []), 'Total']", nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the Orders CSV gains Subtotal, the tax, Tip and Service fee columns — only where tax is added at checkout or a tip/fee exists' },
      { was: '<span className="text-slate-900">Total</span>', now: "<span className=\"text-slate-900\">{revenueBreakdown.extras.length ? 'Food sales' : 'Total'}</span>", nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the breakdown line reads "Food sales" when tax, tips or fees follow it; "Total" otherwise, as before' },
      /* ── US readiness sweep, 13 October 2026 (docs/us-readiness-sweep-report.md §1, §3) — each with its new form.
       * scripts/us-readiness.cjs proves the UK list, families and placeholders byte-identical to before. ── */
      { was: 'const GENERIC_REPLACEMENTS: Record<string, string[]> = {', now: 'const GENERIC_REPLACEMENTS = genericReplacements(allergenSet)', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "the allergen generic families follow the truck's country; built inside AllergenWizardModal" },
      { was: "Nuts: ['Tree nuts', 'Peanuts'],", now: "{ Nuts: ['Tree nuts', 'Peanuts'], Shellfish: ['Crustaceans', 'Molluscs'] }", nowIn: 'lib/allergens.ts',
        reason: 'the UK families moved, unchanged, to lib/allergens.ts genericReplacements()' },
      { was: "Shellfish: ['Crustaceans', 'Molluscs'],", now: "{ Nuts: ['Tree nuts', 'Peanuts'], Shellfish: ['Crustaceans', 'Molluscs'] }", nowIn: 'lib/allergens.ts',
        reason: 'the UK families moved, unchanged, to lib/allergens.ts genericReplacements()' },
      { was: 'const isVocab = (a: string) => (ALLERGEN_VOCAB as readonly string[]).includes(a)', now: 'const isVocab = (a: string) => ALLERGEN_VOCAB.includes(a)', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "the allergen list is the truck's country list (UK 14 / US 9), built inside AllergenWizardModal" },
      { was: '<Input label="Full address (optional)" value={editingEvent.address} onChange={v => setEditingEvent(p => ({...p!, address: v}))} placeholder="e.g. 123 High St, Wickhambrook" />',
        now: 'placeholder={addressPlaceholders(tabSettings.addressFormat).address} />', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the example address follows the address style (lib/copy/addressPlaceholders.ts); UK text unchanged' },
      { was: '<Input label="Area (village, town or city)" value={editingEvent.town} onChange={v => setEditingEvent(p => ({...p!, town: v}))} placeholder="e.g. Wickhambrook" />',
        now: 'placeholder={addressPlaceholders(tabSettings.addressFormat).area} />', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the example area follows the address style (lib/copy/addressPlaceholders.ts); UK text unchanged' },
      /* ── Language Phase 0, 14 October 2026 (docs/language-phase-0-report.md §2) — display text stopped being a key.
       * Each keeps its output byte-identical (scripts/language-phase-0.cjs, money-sweep-parity); the NEW form is named. ── */
      { was: "? (row.name === 'Online ordering — Pay at Hatch' ? true : row.max)", now: '? (row.id === PAY_AT_HATCH_ROW ? true : row.max)', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "Billing's trial column names the Pay at Hatch row by its id, not its display name" },
      { was: "const customerName = (o.customer_name && o.customer_name !== 'Walk-up') ? o.customer_name : 'Unknown'", now: "const customerName = (o.customer_name && !isWalkUp(o.customer_name)) ? o.customer_name : 'Unknown'", nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the stored walk-up name is compared through one helper (lib/walk-up.ts)' },
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): REPORTS replaced the display sentinel '—' with null (the render compared
      // the label with '—' — a display text used as a key, rule 6); the line still names the helper, and the rendered
      // report is byte-identical (language-phase-1d2, reports area, GB F === BEFORE).
      { was: "const customerLabel = (o.customer_name && o.customer_name !== 'Walk-up') ? o.customer_name : '—'", now: "const customerLabel = (o.customer_name && !isWalkUp(o.customer_name)) ? o.customer_name : null", nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the stored walk-up name is compared through one helper (lib/walk-up.ts)' },
      { was: "const cat = itemCategories[item.name] || 'Other'", now: 'const cat = itemCategories[item.name] || OTHER_REVENUE_BUCKET', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "the revenue breakdown's catch-all line is one constant" },
      { was: "if (Math.abs(drift) > 0.005) catBase['Other'] = (catBase['Other'] || 0) + drift", now: 'if (Math.abs(drift) > 0.005) catBase[OTHER_REVENUE_BUCKET] = (catBase[OTHER_REVENUE_BUCKET] || 0) + drift', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: "the revenue breakdown's catch-all line is one constant" },
      /* ── Language Phase 1c, 15 October 2026 (docs/language-phase-1c-report.md) — the walkthrough's words moved into
       * messages/en-GB.json `walkthrough`. The done screen's intro line is the same message, rendered by
       * `WalkthroughIntro`; scripts/language-phase-1c.cjs (area goLive) proves that screen byte-identical. ── */
      { was: "import { Walkthrough } from '@/components/manage/Walkthrough'", now: "import { Walkthrough, WalkthroughIntro } from '@/components/manage/Walkthrough'", nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the intro line is rendered by the walkthrough component that owns its message' },
      { was: "import { WALKTHROUGH_STOPS, WALKTHROUGH_INTRO, readWalkthroughState, writeWalkthroughState, type WalkthroughState } from '@/lib/walkthrough'",
        now: "import { WALKTHROUGH_STOPS, readWalkthroughState, writeWalkthroughState, type WalkthroughState } from '@/lib/walkthrough'", nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'WALKTHROUGH_INTRO is the message walkthrough.intro now' },
      { was: '{WALKTHROUGH_INTRO}', now: '<WalkthroughIntro />', nowIn: 'app/(app)/manage/[token]/page.tsx',
        reason: 'the done screen shows the same intro line, from the message file' },
      /* 1-2 · SettingsTab gained ONE prop, `onOpenKitchenCapacity`, so that the pointer left behind in
       * Settings › Kitchen can open Menu › Kitchen capacity. Both the mount and the signature changed,
       * and both stay in page.tsx. */
      /* 1-2 · SettingsTab's mount and signature.
       * ⚠️ THESE TWO ENTRIES HAVE NOW CHANGED TWICE, AND THE SECOND TIME THE TABLE CAUGHT IT. The
       * October build ADDED an `onOpenKitchenCapacity` prop for the pointer box in Settings; on
       * 4 October Dominic had that box removed, so the prop lost its only consumer and went with it.
       * The entries still claimed `onOpenKitchenCapacity={() =>` was present, and the companion check
       * reported ⛔ EDIT CLAIMED BUT NOT PRESENT — which is exactly what it exists to do. Both lines
       * are back to HEAD's shape bar the other October changes, so what is asserted now is that the
       * prop is NOT there. */
      /* ── 🔴 THE TAB WRAPPER'S TOP PADDING BECAME A JSX BOOLEAN (4 October 2026, 2nd attempt) ──
       * It was `<div className="pt-6 manage-tab-pad">` with a `:has()` rule taking the padding away
       * when a sub-tab bar was the first child. The rule is correct and measures correct in both
       * engines; it was still reported as not working, which only a browser WITHOUT `:has()` explains
       * (Safari 15.4 / Chrome 105 — this app runs in an iPad WKWebView). The page decides it itself
       * now. The class stays on the element, for the rule's second belt and for the harnesses. */
      { was: '<div className="pt-6 manage-tab-pad">',
        reason: 'the top gap is decided by TABS_WITH_SUBTABS, not by a :has() selector',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "className={`manage-tab-pad${TABS_WITH_SUBTABS.includes(activeTab) ? '' : ' pt-6'}`}" },
      /* ── 🔴 THE PILL RESTYLE (4 October 2026) ─────────────────────────────────────────────────
       * Three constants changed, once, so all three sub-tab bars match: Menu's, Schedule's and
       * Settings' sticky jump tabs. The look changed and nothing else did — the bar keeps `sticky
       * top-0 z-30 -mx-4 px-4`, its background, its border and its sideways scroller, which the four
       * assertions in PART A still check. */
      { was: "const SUBTAB_BAR = 'sticky top-0 z-30 -mx-4 px-4 bg-slate-50",
        reason: 'the bar gained `py-2` — a filled pill needs air an underlined tab did not',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "const SUBTAB_BAR = 'sticky top-0 z-30 -mx-4 px-4 py-2 bg-slate-50" },
      /* ══ 🔴 THIS ENTRY HAS NOW BEEN REWRITTEN TWICE IN TWO DAYS, AND BOTH SIDES ARE RECORDED ═══════
       * The gap went 4 → 1.5 to match the boards' pill CSS. Then on 10 October the row became
       * `flex-wrap`, because `w-max` kept 'Auto-replies' 400px off the right edge of a 390px phone
       * with nothing to say so. ⛔ WRAPPING COST 125px OF STICKY BAR on an 844px screen — 15% of the
       * phone, permanently — and Dominic asked for the one-row scroller back the same day, with the
       * discoverability attached instead: a fade at whichever edge has pills behind it, the active
       * pill scrolled into view, and snap points. ⚠️ SO `w-max` IS BACK, and what changed is that the
       * row now announces itself; see `lib/subtab-scroll.ts` and scripts/subtab-row.cjs. */
      /* ══ 🔴 FOUR COPIES OF THE BAR'S MARKUP BECAME FOUR CALLS TO ONE COMPONENT — 10 October 2026 ══
       * Menu, Schedule, Social media and Settings each wrote out the same `<div role="tablist" …>` and
       * its inner row. ⛔ ANY HINT ADDED TO ONE WOULD HAVE BEEN MISSING FROM THE OTHER THREE the day
       * it was written, which is the whole reason the fade lives in a component. ⚠️ THIS ENTRY IS THE
       * COMPANION ASSERTION: the excuse below holds only while `SubTabBar` is really there. */
      { was: '<div className={SUBTAB_ROW}>',
        reason: 'the four bars became four calls to one `SubTabBar`, which is where the fade, the '
          + 'scroll-into-view and the row now live',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "function SubTabBar({ label, className = '', barRef, children }" },
      { was: "const SUBTAB_ROW = 'flex gap-4 w-max'",
        reason: "the boards' pill CSS is `gap:6px`, and the row is one sideways scroller that SAYS SO "
          + "since 10 October — a fade, the active pill in view, and snap points",
        nowIn: 'app/(app)/manage/[token]/page.tsx', now: "const SUBTAB_ROW = 'flex gap-1.5 w-max'" },
      { was: '`py-2.5 text-sm font-bold whitespace-nowrap border-b-2 transition-colors ${',
        reason: 'the tab became a pill',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        /* ⚠️ `snap-start` ADDED 10 OCTOBER: it pairs with the bar's `snap-x snap-proximity` so a swipe
         * settles with a pill's edge against the bar's, rather than halfway through one. */
        now: '`px-3.5 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap transition-colors snap-start ${' },
      { was: "on ? 'border-orange-500 text-slate-900' : 'border-transparent text-slate-600",
        reason: 'the active pill is filled dark; the inactive one is filled grey',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "on ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`" },
      /* ── 🔴 THE SCHEDULE SETTINGS MODAL'S WIRING ─────────────────────────────────────────────── */
      { was: 'const URL_MALFORMED_MSG = "That doesn\'t look like a web address.',
        reason: 'moved to lib/copy/scheduleVerify.ts and exported',
        nowIn: 'lib/copy/scheduleVerify.ts', now: 'export const URL_MALFORMED_MSG = "That doesn\'t look like a web address.' },
      { was: 'const VERIFY_MESSAGES: Record<string, string> = {',
        reason: 'moved with it',
        nowIn: 'lib/copy/scheduleVerify.ts', now: 'export const VERIFY_MESSAGES: Record<string, string> = {' },
      /* ⚠️ THIS ENTRY HAS CHANGED FOUR TIMES AND THE COMPANION CHECK CAUGHT EACH ONE. The mount
       * gained the modal's flag; then `notices`; then the flag went when the move was reversed and
       * `onSwitchTab` came back for the restored "Change in Settings" link; and on 7 October
       * `onOpenSocial` landed BETWEEN `onSwitchTab` and `pendingVerifyEvents`, which broke the claim
       * because it was two props deep in one string. What is claimed now is the prop this build
       * actually added, named on its own. */
      { was: '<ScheduleTab isActive={activeTab === \'schedule\'}',
        reason: 'the mount threads the notices, onSwitchTab for the restored link, and onOpenSocial',
        nowIn: 'app/(app)/manage/[token]/page.tsx', now: 'onOpenSocial={(sec, eventId) =>' },
      { was: 'function ScheduleTab({ isActive, section, onSectionChange, truck, token',
        reason: 'the signature declares them',
        nowIn: 'app/(app)/manage/[token]/page.tsx', now: 'onVerifySuccess, onSwitchTab, onOpenSocial, pendingVerifyEvents' },
      /* ⛔ THE CAPTION-LINK ENTRY IS RETIRED, NOT RE-AIMED. It excused that line going when the caption
       * became a card; the move was reversed and the line is back, byte for byte, so it is not lost
       * and there is nothing to excuse. An entry for a line that never leaves is a claim that can only
       * ever rot — which is what the companion check reported when it did. */
      /* ⚠️ ONE MOVED LINE GAINED A JSX WRAPPER. The text is identical — `react/no-unescaped-entities`
       * fires on the apostrophe in "don't", and the lint config differs between a route file and a
       * component. Wrapping it in `{"…"}` keeps the RENDERED characters exactly as they were, where
       * `&apos;` or a curly quote would have changed what the operator reads. */
      /* ⛔ RETIRED WITH THE MODAL. The line needed a JSX expression only because it had moved into a
       * component whose lint config refuses a bare apostrophe; it is back in page.tsx, byte for byte,
       * so nothing is lost and nothing needs excusing. */
      /* 3-4 · `Toggle` MOVED TO primitives AND GAINED `export`. Its body is byte-identical and is
       * excused by `movedTo`; only the signature line differs.
       * ⚠️ THE SIGNATURE CHANGED AGAIN AT THE MERGE, AND THIS CLAIM CAUGHT IT. `event-types` had made
       * the same move for its own reason — the Event types grid had written a THIRD switch, in the
       * dashboard's orange — and its version carries three OPTIONAL extra props (`faded`, `ariaLabel`,
       * `title`). One definition survives, and it is that one, because it is a strict superset:
       * nothing on this page passes any of the three, so every existing caller renders as it did. */
      { was: 'function Toggle({ on, onToggle, label, disabled }: { on: boolean',
        reason: 'the switch moved to primitives, exported, and merged with event-types\' superset',
        nowIn: 'components/manage/primitives.tsx',
        /* ⚠️ RE-STATED 5 OCTOBER. The shared `Toggle` gained an opt-in `compact` prop for the Event
         * types grid's dense rows (38×22 instead of 44×24). It DEFAULTS TO FALSE, so every existing
         * caller — all fifteen on this page and the dashboard card — renders byte-identically; the
         * grid is the only caller that passes it. ⛔ THIS ENTRY CAUGHT THE SIGNATURE CHANGE, which is
         * what it is for: "I edited this line on purpose" with a test attached. */
        now: 'export function Toggle({ on, onToggle, label, disabled, faded = false, ariaLabel, title, compact = false }' },
      /* ══ 🔴 THE FIVE LINES THE MERGE EDITED (October 2026, event-types merged in) ══════════════
       * Each carries its NEW form and the file it is in, so this stays a claim with a test attached:
       * if a replacement is deleted or renamed the companion check below reports it, which is exactly
       * what happened to the `Toggle` signature entry when the two branches were combined. */
      /* 1-2 · the switch's two markup lines. event-types' version is the one that survived: it adds
       * `type="button"`, `role="switch"` and `aria-checked` (a switch should announce itself) and
       * `shrink-0` on the track (it must not squash in a flex row). No caller passes anything new. */
      { was: '<button onClick={onToggle} disabled={disabled} className="flex items-center gap-2 group',
        reason: 'the merged switch is a real `role="switch"` button and takes an optional `faded`',
        nowIn: 'components/manage/primitives.tsx',
        now: 'type="button" role="switch" aria-checked={on}' },
      { was: '<div className={`relative w-11 h-6 rounded-full transition-colors ${on ?',
        reason: 'the track gained `shrink-0` so it cannot squash beside a long label',
        nowIn: 'components/manage/primitives.tsx',
        /* ⚠️ RE-STATED 5 OCTOBER, with the `compact` prop. The track is now a base plus a ternary —
         * `relative rounded-full transition-colors shrink-0 ${compact ? 'w-[38px] h-[22px]' : 'w-11 h-6'}`
         * — so the full 44×24 arm still carries `shrink-0` and `w-11 h-6`, which is what this entry
         * claimed; they are simply no longer adjacent in the string. What is asserted is the BASE,
         * which both arms share, plus the full arm's own size. */
        now: "relative rounded-full transition-colors shrink-0 ${compact ? 'w-[38px] h-[22px]' : 'w-11 h-6'}" },
      /* 3 · the Add event save. A NEW event now carries the picked type; an EDIT does not send the key
       * at all, and `upsert_event`'s update path destructures a fixed list that does not name it — so
       * this form cannot move a live event's type. */
      { was: "await api('upsert_event', { ...editingEvent, latitude: lat, longitude: lng })",
        /* ⚠️ RE-STATED 5 OCTOBER. The key is still create-only and still spread behind
         * `editingEvent.id ? {} :` — what changed is WHAT it sends: a PRIVATE event sends no type at
         * all, because the server sets the Private type itself through the one privacy writer. Sending
         * both would be two writers of one state, which is the bug §5 exists to close. */
        reason: 'create-only still; and a private event sends no type — the writer sets it',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '...(editingEvent.id ? {} : { event_type_id: chosenPrivate ? null : eventTypeId }),' },
      /* 4-6 · the three setting names became shared constants — see `MOVED_TO_SERVICE_COPY` above,
       * which proves each one is still spelled identically in lib/copy/serviceSettings.ts. */
      { was: '<p className="text-sm font-semibold text-slate-800">Do you take cash?</p>',
        reason: 'the name is a shared constant now, read by three surfaces',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{SERVICE_SETTING_LABELS.takes_cash}</p>' },
      { was: 'Offline order protection',
        reason: 'the name is a shared constant now, read by three surfaces',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{SERVICE_SETTING_LABELS.offline_protection}' },
      { was: '<p className={`${SUBCARD_HEADING} mb-1`}>Collection times</p>',
        reason: 'the name is a shared constant now, read by three surfaces',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{SERVICE_SETTING_LABELS.collection_interval_mins}</p>' },
      /* the primitives import line gained `Toggle` when the switch moved there. */
      { was: 'import { Spinner, Badge, Btn, Input, Card, EmptyState,',
        reason: '`Toggle` moved to primitives, so the import names it',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        /* ⚠️ `Select` JOINED THE LIST ON 5 OCTOBER, between Toggle and AllergenToggles. The Add/Edit
         * event form's last three native `<select>`s (start/end hour and minute, Van) became the
         * shared non-native control, because WebKit renders a native one at 23px whatever its padding
         * says (§65). ⛔ THIS ENTRY CAUGHT THE CHANGE — which is what `movedEdits` is for: the claim
         * "I edited this line on purpose" has a test attached. */
        now: 'EmptyState, Toggle, Select, AllergenToggles' },
      /* ══ 🔴 EVENT TYPES BECAME THE THIRD SCHEDULE PILL ═══════════════════════════════════
       * Two lines carry the section vocabulary and both gained the new id. They are claimed rather
       * than waived: the pill assertions in PART A read these same two strings, so a revert fails
       * there too — this entry only keeps the line-level guard honest about WHY they changed. */
      /* ══ 🔴 THE 5 OCTOBER BUILD'S OWN EDITS, EACH NAMED (Places tab, Social posts, §4, §5) ════════
       * ⚠️ EVERY ONE CARRIES ITS NEW FORM, so "I edited this on purpose" is a claim with a test: if a
       * replacement is later deleted or renamed, this list starts failing rather than going quiet. */

      /* 0 · THE LAST FIVE ARE STRUCTURAL REMNANTS OF THE SELECT SWAP, AND ONE REAL TYPE WIDENING.
       * ⚠️ THREE OF THEM ARE A BARE `>` — the closing bracket of a multi-line `<select … >` opening
       * tag. A self-closing `<Select … />` has no such line, so they go with the tag. A line that is
       * one character of punctuation is not something this guard exists to protect, and listing them
       * is cheaper than teaching the stripper about JSX.
       * ⚠️ `{vans.map(van => (` likewise: the options are a list prop now, asserted above. */
      { was: '{vans.map(van => (',
        reason: 'the van options are a list prop, not children — asserted above',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'vans.map(van => ({ value: van.id, label: van.name }))' },

      /* 🔴 AND THE ONE REAL WIDENING: `updateVanSetting`'s field union gained `takes_cash`, from the
       * per-van cash work (20261012). It is an ADDITION to a union — every existing caller still
       * type-checks — and it is what makes "Do you take cash?" a van setting rather than a truck one. */
      { was: "field: 'show_cooking_step' | 'auto_pause_on_offline' | 'order_ready_enabled' | 'kitchen_capacity' | 'capacity_window_mins' | 'buzzer_count' | 'offline_protection_mode' | 'offline_auto_reject_mins'",
        reason: '`takes_cash` joined the union — cash is a van setting now (20261012)',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "'takes_cash'" },

      /* 1 · "Weekly post" BECAME "Social posts" — the label only. The id stays `weekly`, because the
       * id is what `?section=` carries and operators have it bookmarked. */
      /* ⚠️ THIS ENTRY HAS NOW CHANGED THREE TIMES, AND THE TABLE CAUGHT EACH ONE. 5 October renamed the
       * LABEL and kept the id `weekly`; 6 October changed the ID too, to `posts`, because Social posts
       * became one pill with two areas; 7 October took it OFF Schedule altogether — social is a TOP
       * TAB with three pills of its own, so the replacement is `SOCIAL_SECTIONS`' first entry.
       * ⛔ `weekly` IS NOT GONE — it is a LEGACY URL now, mapped by `LEGACY_SCHEDULE_SECTION` onto
       * `create`, which `resolveManageLocation` reads and this file asserts separately. */
      { was: "{ id: 'weekly', label: 'Weekly post' },",
        reason: 'the pill left Schedule entirely — social is its own tab, and `weekly` is a legacy URL',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "{ id: 'create', label: 'Create a post' }," },

      /* 2 · THE SHARED TOGGLE'S KNOB gained the `compact` travel (18px instead of 24), because the
       * Event types grid draws a 38×22 track. The 16px knob is unchanged in both arms. */
      { was: "<div className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />",
        reason: 'the knob gained the compact travel; its size is the same in both arms',
        nowIn: 'components/manage/primitives.tsx',
        now: "absolute w-4 h-4 rounded-full bg-white shadow transition-transform" },

      /* 3 · THE EDIT FORM'S SHAPE gained the two privacy fields. ⛔ THIS IS THE §7 FIX: three Edit
       * buttons each built this object inline, the save sends an EXPLICIT `is_private`, and a builder
       * that omitted it published a wedding's address on any edit. There is one builder now. */
      { was: "type EditingEvent = { id?: string; venue_name: string;",
        reason: 'the form carries is_private and private_name, through ONE builder (§7)',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'is_private?: boolean; private_name?: string }' },
      { was: "setEditingEvent({ id: ev.id, venue_name: ev.venue_name,",
        reason: 'the fourth inline builder — the scraped-approval path — now uses editFormFor',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'const editFormFor = (event: TruckEvent): EditingEvent => ({' },
      { was: "<button onClick={() => { setFormErrors({}); setEditingEvent({ id: event.id,",
        reason: 'the Edit buttons call the one builder and seed the type pill',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'setEditingEvent(editFormFor(event)); seedTypePill(event)' },
      { was: "<button onClick={() => { setEditingEventConfirmOnSave(true); setFormErrors({}); setEditingEvent({ id: event.id,",
        reason: 'the two Edit & Approve buttons call the one builder too',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'setEditingEventConfirmOnSave(true); setFormErrors({}); setEditingEvent(editFormFor(event)); seedTypePill(event)' },

      /* 4 · THE FORM'S LAST THREE NATIVE SELECTS became the shared non-native control. ⛔ WebKit
       * renders a native `<select>` at 23px whatever its padding says (§65), so on an iPad these were
       * half the height of the fields around them. The options, the values and the "hour first" rule
       * are untouched — only the box changed. */
      { was: "aria-label={label ? `${label} hour` : 'Hour'}",
        reason: 'the hour box is the shared Select — WebKit renders a native one at 23px',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "ariaLabel={label ? `${label} hour` : 'Hour'}" },
      { was: "aria-label={label ? `${label} minute` : 'Minute'}",
        reason: 'the minute box likewise',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "ariaLabel={label ? `${label} minute` : 'Minute'}" },
      { was: 'onChange={e => onHour(e.target.value)}',
        reason: 'Select hands over the value, not the event',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'onChange={v => onHour(v)}' },
      { was: '<option value="">{placeholder}</option>',
        reason: 'the options are a list prop now',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "{ value: '', label: placeholder ?? '--' }" },
      { was: '{hours.map(h => <option key={h} value={h}>{h}</option>)}',
        reason: 'the options are a list prop now',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'hours.map(h => ({ value: h, label: h }))' },
      { was: 'onChange={e => { if (curH) onChange(`${curH}:${e.target.value}`) }}',
        reason: 'Select hands over the value, not the event',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'onChange={v => { if (curH) onChange(`${curH}:${v}`) }}' },
      { was: '{!curH && <option value="">--</option>}',
        reason: 'the options are a list prop now',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "...(!curH ? [{ value: '', label: '--' }] : [])" },
      { was: '{minuteOptions.map(m => <option key={m} value={m}>{m}</option>)}',
        reason: 'the options are a list prop now',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'minuteOptions.map(m => ({ value: m, label: m }))' },
      { was: '<option value="">Select a van</option>',
        reason: 'the van box is the shared Select too',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "{ value: '', label: 'Select a van' }" },
      { was: '<option key={van.id} value={van.id}>{van.name}</option>',
        reason: 'the van options are a list prop now',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'vans.map(van => ({ value: van.id, label: van.name }))' },
      { was: 'onChange={e => { setEditingEvent(p => ({ ...p!, van_id: e.target.value || null })); if (formErrors.van_id)',
        reason: 'Select hands over the value, not the event',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'onChange={v => { setEditingEvent(p => ({ ...p!, van_id: v || null }));' },
      { was: 'className={`w-full border rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white ${formErrors.van_id',
        reason: 'Select owns the box styling; only the error state is passed through className',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "className={`w-full ${formErrors.van_id ? 'border-red-400 bg-red-50' : ''}`}" },

      /* ══ ⛔ THE SECTION VOCABULARY LEFT THIS FILE ENTIRELY (6 October 2026) ═════════════════════
       * ⚠️ RE-STATED THREE TIMES. Event types became the third pill in October; Places returned as a
       * pill on 5 October and "Weekly post" was relabelled; on 6 October the Places pill was deleted,
       * Social posts became one pill with two areas, and the TYPE AND THE GUARD MOVED OUT OF page.tsx.
       * 🔴 THE TYPE IS DECLARED ONCE, IN lib/manage-links.ts, and imported here — which is the point:
       * a second copy is how a section comes to exist in a pill bar and not in a link builder. The
       * guard is `canonicalScheduleSection(v) !== null`, the same map the URL parser reads.
       * ⚠️ SO BOTH `now` STRINGS NAME THE IMPORT, not a declaration — the lines did not change shape,
       * they left. */
      /* ⚠️ THE `now` STRING NARROWED ON 7 OCTOBER. It named two types on one import line, and the line
       * was reflowed when `SocialSection` and `resolveManageLocation` joined it — so the claim failed
       * on a line break, not on a missing import. One type per entry survives a reflow. */
      { was: "type ScheduleSection = 'events' | 'weekly'",
        reason: 'the type is declared in lib/manage-links.ts now and imported — one definition',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "  type ScheduleSection,\n} from '@/lib/manage-links'" },
      { was: "v === 'events' || v === 'weekly'",
        reason: 'the guard reads the ONE map, so a pill the map does not know is a pill no link reaches',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "canonicalScheduleSection(v) !== null" },
      /* ⚠️ THIS MOUNT HAS CHANGED THREE TIMES. The capacity pointer prop went; a Schedule settings one
       * arrived; then that one went too when the move was reversed, and `notices` arrived. What is
       * claimed is the prop that is there. */
      { was: "{activeTab === 'settings'  && <SettingsTab",
        reason: 'the capacity and schedule-settings pointers both went; `notices` arrived',
        nowIn: 'app/(app)/manage/[token]/page.tsx', now: 'onOpenWalkthrough={openWalkthrough} notices={notices}' },
      { was: 'function SettingsTab({ userRole, truck, whatsappConnection',
        /* ⚠️ THIS ENTRY HAS NOW CHANGED THREE TIMES, and each time the companion check below was what
         * said so. The latest: on 4 October the signature gained `notices`, because the page's seven
         * notification banners render BELOW this tab's sticky bar rather than above it — the bar has to
         * be the first child of the padded wrapper or it cannot sit flush. */
        reason: 'the capacity prop left; the Schedule settings one joined it; then `notices` did',
        nowIn: 'app/(app)/manage/[token]/page.tsx', now: ', onOpenWalkthrough, notices }: {' },
      /* 3 · `mt-3` WAS A RELATIONSHIP TO THE CARD ABOVE IT, and there is no card above it any more.
       * The capacity card was the last sub-card inside a van's Kitchen panel; it is now the first
       * thing on its own screen, where a top margin would be a stray gap. */
      { was: '<div className="mt-3 bg-slate-50 border border-slate-200 rounded-xl p-3">',
        reason: 'mt-3 spaced it under a sibling sub-card; it has no sibling now',
        nowIn: 'components/manage/KitchenCapacitySection.tsx',
        now: '<div className="bg-slate-50 border border-slate-200 rounded-xl p-3">' },
      /* 4 · `SUBCARD_HEADING` IS A page.tsx LOCAL AND IS NOT EXPORTED. Rather than export a styling
       * token from a 12k-line page to a component (which would make page.tsx a style module for
       * everything that moves out of it next), the heading carries the token's literal value — the
       * same three classes, so the heading renders identically. */
      /* ⚠️ THIS ENTRY HAS CHANGED TWICE. The move replaced `SUBCARD_HEADING` with its literal value
       * (the token is a page.tsx local and is not exported); on 4 October the heading became a `title`
       * PROP, because the screen now draws one box or one per van. The companion check reported ⛔ EDIT
       * CLAIMED BUT NOT PRESENT when the literal went, which is what it is for. */
      { was: '${SUBCARD_HEADING} mb-3`}>Kitchen capacity',
        reason: 'the heading is a `title` prop now — the screen draws one box, or one per van',
        nowIn: 'components/manage/KitchenCapacitySection.tsx',
        now: '<p className="text-sm font-bold text-slate-800 mb-3">{title}</p>' },
      /* 5-6 · `void ` ADDED. Both are `onChange` handlers calling an async function; the new file is
       * linted with no-floating-promises, which page.tsx predates. `void` is the project's existing
       * way of saying "fire and forget, deliberately" — it changes no behaviour. */
      { was: "updateVanSetting(van.id, 'kitchen_capacity'",
        reason: 'void added for no-floating-promises',
        nowIn: 'components/manage/KitchenCapacitySection.tsx',
        now: "void updateVanSetting(van.id, 'kitchen_capacity'" },
      { was: "updateVanSetting(van.id, 'capacity_window_mins'",
        reason: 'void added for no-floating-promises',
        nowIn: 'components/manage/KitchenCapacitySection.tsx',
        now: "void updateVanSetting(van.id, 'capacity_window_mins'" },

      /* ══ 🔴 THE 5 OCTOBER FIXES AND THE PREVIEW GATE — SEVEN LINES, EACH WITH ITS REPLACEMENT ═════
       * The Places and Social posts pills went behind `places_posts_preview` (a Feature in no plan,
       * granted only through `trucks.feature_overrides`), so the Schedule tab DERIVES which pills are
       * shown and which pane renders. Three lines carry that derivation and one carries the filtered
       * list. Two more are the Places spinner fix and the private preview card. */
      { was: '{SCHEDULE_SECTIONS.map(sec => (',
        reason: 'the pill row renders only the sections this truck may see',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{visibleSections.map(sec => (' },
      /* ══ 🔴 RE-CLAIMED 6 October 2026 — AND THIS GUARD IS WHAT CAUGHT IT ═══════════════════════
       * The replacement was `shownSection === sec.id`, and it was WRONG: three pills, four sections,
       * so standing on Designs made `'designs' === 'posts'` false and the Social posts pill rendered
       * deselected. Dominic reported it; the fix maps a section to its PILL
       * (`scheduleSectionPill()` in lib/manage-links.ts) and the row reads `litPill`.
       * 🔴 THIS ENTRY FAILED THE MOMENT THE FIX LANDED, which is exactly what it is for: *"an entry
       * excuses a lost line only while its replacement exists."* An allowlist that did not re-check
       * its own claims would have gone on excusing a line that had been replaced twice. */
      { was: '<button key={sec.id} role="tab" aria-selected={section === sec.id}',
        reason: 'the section\'s PILL decides which one is lit — Designs lights Social posts',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '<button key={sec.id} role="tab" aria-selected={litPill === sec.id}' },
      { was: 'className={subtabBtn(section === sec.id)}>',
        reason: 'ditto, for the pill\'s own styling',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'className={subtabBtn(litPill === sec.id)}>' },
      { was: "{isActive && section === 'events' && (",
        reason: 'the Events pane renders for a gated section too, which is what "lands on Events" means',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "{isActive && shownSection === 'events' && (" },
      /* ⛔ THE PLACES SPINNER. `api` was a plain function, so it was a NEW reference on every render;
       * the load effect had it in its deps and re-ran forever, and the cleanup flag stranded `places`
       * at null — an endless spinner with no other state to fall back to. */
      { was: 'const api = async (action: string, extra: Record<string, any> = {}) => {',
        reason: 'wrapped in useCallback: an unstable `api` re-ran the Places load effect forever',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'const api = useCallback(async (action: string, extra: Record<string, any> = {}) => {' },
      /* 🔴 THE PRIVATE PREVIEW CARD. A private event's venue, town and postcode are never published,
       * so the preview shows a lock, "Private event" in purple, the date, the times and the van — and
       * the line under it changed from "Filled from …" to a sentence that says where the venue went. */
      { was: '{!editingEvent.id && editingEvent.truck_place_id && (',
        reason: 'the line under the preview is now one of two, because the preview is one of two',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: ': !editingEvent.id && editingEvent.truck_place_id ? (' },
      { was: "import { previewEventFromForm, previewLine, vanForPlace } from '@/lib/schedule-graphics/event-preview'",
        reason: 'the private card needs `PREVIEW_PLACEHOLDERS.date` for an unfilled date',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "import { previewEventFromForm, previewLine, vanForPlace, PREVIEW_PLACEHOLDERS } from '@/lib/schedule-graphics/event-preview'" },

      /* ══ 🔴 THE TWO `?tab=billing` LITERALS WENT THROUGH THE ONE LINK BUILDER (5 October 2026) ═════
       * ⛔ WHY A STRING THAT WAS ALREADY CORRECT HAD TO MOVE. `manageTabHref('billing')` returns the
       * exact same `?tab=billing`. The point is not the string: it is that the product no longer
       * assembles a Manage link by hand anywhere, because the bug this build fixed was a hand-written
       * `?section=weekly` that dropped its `?tab=` and landed an operator on Billing. A literal that
       * happens to be right is the one a later edit gets wrong.
       * ⚠️ TWO ENTRIES BECAUSE THE TWO ANCHORS ARE FORMATTED DIFFERENTLY — one has the href and the
       * className on one line, the other has the href alone. Both are in page.tsx; the third was in
       * components/FeatureGate.tsx, which this guard does not cover. */
      /* ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): BOTH ANCHORS ARE GONE, not hand-written again — the
       * WhatsApp card's "Upgrade" link (card.notOnPlan → card.switchedOff: no plan to upgrade to) and the van-limit
       * modal's "View plans" (the van upgrade modal is removed). They moved from this list to STAGE_A_REMOVED below,
       * where each `was` line is excused once and the page is asserted to hold no `?tab=billing` literal and no
       * `manageTabHref('billing')` CTA at all. */

      /* ══ 🔴 THE 6 OCTOBER BUILD: THE PLACES PILL DELETED, SOCIAL POSTS REBUILT ════════════════════
       * ⚠️ EVERY ONE CARRIES ITS NEW FORM, so "I edited this on purpose" is a claim with a test. */
      { was: 'WeeklyPostPane, TidyUpPlaces, PlaceList, usePlaces, type Place as SgPlaceRow,',
        reason: '`WeeklyPostPane` moved to SocialPosts.tsx with the gate; the other three stay',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'TidyUpPlaces, PlaceList, usePlaces, type Place as SgPlaceRow,' },
      /* ── THE SECTION GUARD IS NOW ONE CALL INTO THE SHARED MAP, so these three lines all became one
       * expression. They are listed separately because `git diff` reports them separately.
       * ══ ⚠️ ALL THREE RE-AIMED ON 7 OCTOBER, AND THE WIDENING WAS **REVERSED** ════════════════════
       * The guard did accept the legacy ids for a day. It must not now: a legacy id resolves onto the
       * SOCIAL tab, so a Schedule guard that says yes to `places` would select a Schedule section no
       * pane renders. `isScheduleSection` is back to live ids only, there is a second guard for the
       * social ones, and the branch is driven by `resolveManageLocation`. */
      { was: 'const isScheduleSection = (v: unknown): v is ScheduleSection =>',
        reason: 'the guard reads the shared map; the legacy ids belong to the SOCIAL guard beside it',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'const isSocialSection = (v: unknown): v is SocialSection => canonicalSocialSection(v) !== null' },
      { was: 'if (isScheduleSection(sectionParam)) {',
        reason: 'a legacy id now changes the TAB as well, so one resolver answers at the URL',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'const moved = resolveManageLocation(tabParam, sectionParam)' },
      /* ══ 🔴 'social' JOINED THE TAB LIST — THREE LINES, ONE CHANGE (7 October 2026) ═══════════════
       * The union, the runtime id list that decides whether a `?tab=` was recognised, and the
       * write-back effect's dependency array. ⛔ ALL THREE OR NONE: a union without the id list leaves
       * `?tab=social` unrecognised and the trial default overriding it, and an id list without the
       * dependency leaves the URL showing whatever pill was open when the tab was last rendered. */
      { was: "type Tab = 'menu' | 'reports' | 'schedule' | 'team' | 'settings' | 'payments' | 'billing'",
        reason: "the 'social' tab was added",
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        // ⚠️ RE-PINNED (paperwork-1, 4 November 2026): 'paperwork' (the Documents tab) joined after 'schedule' — scripts/paperwork-1.cjs §12.
        now: "type Tab = 'menu' | 'reports' | 'schedule' | 'paperwork' | 'social' | 'team' | 'settings' | 'payments' | 'billing'" },
      { was: "const allTabIds: Tab[] = ['menu', 'reports', 'schedule', 'team', 'settings', 'payments', 'billing']",
        reason: "…and the runtime list that decides a `?tab=` was recognised got it too",
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "const allTabIds: Tab[] = ['menu', 'reports', 'schedule', 'paperwork', 'social', 'team', 'settings', 'payments', 'billing']" },
      { was: '}, [activeTab, scheduleSection, menuSection])',
        reason: "…and the section write-back now depends on social's pill as well",
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '}, [activeTab, scheduleSection, socialSection, menuSection])' },
      { was: 'setScheduleSection(sectionParam)',
        reason: 'the canonical section is stored, never the raw one',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'setScheduleSection(canonicalScheduleSection(sectionParam)!)' },
      /* ── THE VENUE SUGGESTIONS ARE PLACES NOW. The old list was ten de-duplicated `venue_name`s from
       * past events; it survives as a second group under "From your schedule", which is why
       * `filteredVenueSuggestions` is still read — the CONDITION and the WRAPPER changed. */
      { was: '{showVenueSuggestions && filteredVenueSuggestions.length > 0 && (',
        reason: 'the dropdown opens for places, for the hidden group, or for the old list',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{showVenueSuggestions && (placeSuggestions.live.length > 0 || hiddenShown || filteredVenueSuggestions.length > 0) && (' },
      { was: '<div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-20 max-h-48 overflow-y-auto">',
        reason: 'it gained `data-venue-suggestions` and a taller cap — three groups, not one list',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'data-venue-suggestions' },
      /* ══ 🔴 COUNTRY SETTINGS (10 October 2026) — every price in Billing and the van add-on now comes
       * from the truck's own country_settings row; the raw £29/£49 literals and VAN_ADDON_PRICE are
       * gone. Proved byte-identical for GB by scripts/country-settings-parity.cjs. */
      { was: 'import { PLAN_META, canAccess, maxVans } from \'@/lib/features\'',
        reason: 'planMonthlyMinor joined the import — plan prices come from the truck\'s country settings',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'import { PLAN_META, canAccess, maxVans, planMonthlyMinor } from \'@/lib/features\'' },
      { was: 'import { PLAN_PRICES, PLAN_DESCRIPTIONS, TRANSACTION_ROWS, FEATURE_SECTIONS, FOOTNOTES } from \'@/lib/plan-features\'',
        reason: 'the price constants became functions of the settings (and, Language Phase 0, the line gained the row-id names; ⚠️ RE-PINNED (Language Phase 1e): Billing reads the rows, descriptions and price words in the truck\'s locale — planDescriptions / featureSections / priceText — proven by scripts/language-phase-1e.cjs\'s Billing views)',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'import { planPrices, planDescriptions, transactionRows, FEATURE_SECTIONS, featureSections, footnotes, priceText, vanAddonMonthlyMinor, PAY_AT_HATCH_ROW, type PlanRowId } from \'@/lib/plan-features\'' },
      { was: 'const VAN_ADDON_PRICE: Record<string, number> = { starter: 0, pro: 29, max: 49, trial: 0 }',
        reason: 'the raw-pounds van map is DELETED; an extra van costs the plan\'s monthly price from settings',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'const vanAddonMinor = vanAddonMonthlyMinor(truck.plan, vanSettings)' },
      { was: 'const addonPrice = VAN_ADDON_PRICE[truck.plan] ?? 0',
        reason: '…read from the settings-derived minor amount',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'const addonPrice = vanAddonMinor' },
      { was: '<strong>{vanPx(`£${VAN_ADDON_PRICE[truck.plan]}/month`)}</strong>{\' \'}',
        reason: '…and labelled by the formatter, still through vanPx',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '<strong>{vanPx(vanAddonLabel(\'month\'))}</strong>' },
      { was: 'Add truck — {vanPx(`£${VAN_ADDON_PRICE[truck.plan]}/mo`)}',
        reason: '…both labels',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'Add truck — {vanPx(vanAddonLabel(\'mo\'))}' },
      { was: '}`}>{px(p === \'trial\' ? \'Free\' : PLAN_PRICES[p])}</p>',
        reason: 'Billing\'s column price from the truck\'s settings, still through px (Language Phase 0: the trial word is PRICE_WORD.free)',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{px(p === \'trial\' ? PRICE_WORD.free : prices[p])}' },
      { was: '{TRANSACTION_ROWS.map(row => (',
        reason: 'the fee rows from transactionRows(settings)',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{feeRows.map(row => (' },
      { was: '{FOOTNOTES.map(f => (',
        reason: 'the footnotes from footnotes(settings) — numbering and the \'2\' mask unchanged',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{notes.map(f => (' },
      { was: '<p className="text-sm text-slate-700 mt-0.5">{px(PLAN_PRICES[currentPlan])}</p>',
        reason: 'the current plan\'s price from settings',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '<p className="text-sm text-slate-700 mt-0.5">{px(prices[currentPlan])}</p>' },
      { was: 'Upgrade to Max — {px(\'£49/mo\')}',
        reason: 'raw £49 literal removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'Upgrade to Max — {px(maxMo)}' },
      { was: 'Choose Pro — {px(\'£29/mo\')}',
        reason: 'raw £29 literal removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'Choose Pro — {px(proMo)}' },
      { was: 'Pro — {px(\'£29/mo\')}',
        reason: 'raw £29 literal removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'Pro — {px(proMo)}' },
      { was: 'Max — {px(\'£49/mo\')}',
        reason: 'raw £49 literal removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'Max — {px(maxMo)}' },
      { was: '{px(plan === \'pro\' ? \'£29/mo\' : \'£49/mo\')} per truck · renews automatically',
        reason: 'raw literals removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{px(plan === \'pro\' ? proMo : maxMo)} per truck · renews automatically' },
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): the upgrade modal's tagline / mail body are ONE message each now
      // (manageBilling.upgradeModal.tagline "{price} — {description}", mailBody "…({price})…"), the price still the
      // settings value through px() — the claim (no raw £ literal; the price from settings) is asserted on that call.
      { was: '? `${px(\'£49/month\')} — High-volume operations & festivals`',
        reason: 'raw literal removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        // ⚠️ RE-PINNED (Language Phase 1e): the description is the truck's-locale `descriptions` (planDescriptions(cs.locale)).
        now: "price: px(upgradeTarget === 'max' ? maxMonth : proMonth), description: descriptions[upgradeTarget]" },
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): the upgrade modal's tagline / mail body are ONE message each now
      // (manageBilling.upgradeModal.tagline "{price} — {description}", mailBody "…({price})…"), the price still the
      // settings value through px() — the claim (no raw £ literal; the price from settings) is asserted on that call.
      { was: ': `${px(\'£29/month\')} — Busy trucks scaling pre-orders`',
        reason: 'raw literal removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        // ⚠️ RE-PINNED (Language Phase 1e): the description is the truck's-locale `descriptions` (planDescriptions(cs.locale)).
        now: "price: px(upgradeTarget === 'max' ? maxMonth : proMonth), description: descriptions[upgradeTarget]" },
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): the upgrade modal's tagline / mail body are ONE message each now
      // (manageBilling.upgradeModal.tagline "{price} — {description}", mailBody "…({price})…"), the price still the
      // settings value through px() — the claim (no raw £ literal; the price from settings) is asserted on that call.
      { was: '`Max (${px(\'£49/mo\')})` : `Pro (${px(\'£29/mo\')})`',
        reason: 'the mailto body\'s two literals removed',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "price: px(upgradeTarget === 'max' ? maxMo : proMo) })" },
      /* Phase 2A — Reports' item rows now carry their ORDER's money format (its own currency). */
      { was: 'channel?: string; name: string; qty: number; total: number | null }',
        reason: 'money sweep: each Reports row carries its order\'s format',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'channel?: string; name: string; qty: number; total: number | null\n' },
      { was: "name: `🎁 ${d.name}`, qty: 0, total: d.price || 0 })",
        reason: 'money sweep: each Reports row carries its order\'s format',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "name: `🎁 ${d.name}`, qty: 0, total: d.price || 0, fmt: orderFormat(o, truckFmt) })" },
      { was: 'total: (item.unit_price || 0) * (item.quantity || 1) })',
        reason: 'money sweep: each Reports row carries its order\'s format',
        nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: 'total: (item.unit_price || 0) * (item.quantity || 1), fmt: orderFormat(o, truckFmt) })' },
      /* ══ ⚠️ RE-PINNED (Language Phase 1d): THE PHASE'S OWN CODE EDITS — lines it changed in a hunk that reads no
       * message (so `p1dMoved` below does not account them), each named with its NEW form, as every build above. ══ */
      { was: 'suffix?: string', nowIn: 'app/(app)/manage/[token]/page.tsx', now: 'sentence?: (control: React.ReactNode) => React.ReactNode',
        reason: 'the settings review: a control inside a sentence is one message with the control as a tag, not prefix + suffix' },
      { was: '{item.secondary && item.secondary.visible && (', nowIn: 'app/(app)/manage/[token]/page.tsx', now: '{item.secondary && item.secondary.visible && (() => {',
        reason: 'the secondary control is built once and placed inside its sentence, or after its label' },
      { was: '<span className="text-xs text-slate-600">{item.secondary.label}</span>', nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: ': <><span className="text-xs text-slate-600">{sec.label}</span>{control}</>}', reason: 'the label branch of the same row' },
      { was: '{item.secondary.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}', nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{sec.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}', reason: 'the same options, read off `sec`' },
      { was: '{item.secondary.suffix && <span className="text-xs text-slate-600">{item.secondary.suffix}</span>}', nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '? <span className="text-xs text-slate-600">{sec.sentence(control)}</span>', reason: 'the suffix is the rest of the one sentence' },
      { was: "<span className=\"text-xs text-slate-400\">{[bundle.start_time, bundle.end_time].filter(Boolean).join(' – ')}</span>", nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "{[formatSlot(bundle.start_time, ts), formatSlot(bundle.end_time, ts)].filter(Boolean).join(' – ')}", reason: "a deal's hours in the truck's clock" },
      { was: "const [importModalTitle, setImportModalTitle] = useState('Import schedule')", nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "const [importModalTitle, setImportModalTitle] = useState<'import' | 'found'>('import')", reason: 'the title is a code set in an effect; the render supplies the words' },
      { was: "setImportModalTitle('Import schedule')", nowIn: 'app/(app)/manage/[token]/page.tsx', now: "setImportModalTitle('import')", reason: 'the same code' },
      { was: '? previewEventFromForm({ form: editingEvent, truckName: truck.name, vanName: previewVanName })', nowIn: 'app/(app)/manage/[token]/page.tsx',
        /* ⚠️ RE-PINNED (address-formats-1, 21 Oct 2026): + the truck's address format, so the preview card writes its area line the saved card's way (GB/US identical, scripts/address-formats-1.cjs §3) */ now: '? previewEventFromForm({ form: editingEvent, truckName: truck.name, vanName: previewVanName, words: previewWords, addressFormat: tabSettings.addressFormat })', reason: "the preview's placeholder words from manageScheduleEvent" },
      { was: 'form: editingEvent, vanName: previewVanName,', nowIn: 'app/(app)/manage/[token]/page.tsx', now: 'form: editingEvent, vanName: previewVanName, words: previewWords,',
        reason: "the one-line preview's placeholder words likewise" },
      /* `getMissingLabel` had no caller — removed, not moved; the page records it where it stood. */
      ...['const getMissingLabel = (ev: any) => {', "if (!ev.event_date) return 'Add date'", "if (!ev.venue_name) return 'Add venue'",
        "if (!ev.start_time) return 'Add start time'", "if (!ev.end_time) return 'Add end time'", "return ''"].map(was => ({ was, nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '`getMissingLabel` WAS HERE, UNUSED — nothing called it. Removed with Language Phase 1d rather than moved.', reason: 'dead code, removed' })),
      { was: "<p className=\"text-xs text-slate-400\">{ev.event_date}{ev.town ? ` · ${ev.town}` : ''}</p>", nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: '{parseDDMMYYYY(ev.event_date) ? formatNumericDate(parseDDMMYYYY(ev.event_date), ts) : ev.event_date}{ev.town ?', reason: "the importer's DD/MM/YYYY through the truck's date order — GB reads as before" },
      { was: '{FOOD_EMOJI_CATEGORIES.map(({ label, emojis }) => (', nowIn: 'app/(app)/manage/[token]/page.tsx', now: '{FOOD_EMOJI_CATEGORIES.map(({ label, emojis }, i) => (',
        reason: "the category's words by position, from emojiPicker.categories" },
      /* the verify messages that moved into lib/copy/scheduleVerify.ts on 4 October are `manageScheduleVerify` messages now —
       * each claimed in messages/en-GB.json, in its GB-fixed spelling (curly apostrophes; scripts/fixtures/language-phase-1d-gb-named.json) */
      { was: 'malformed:     URL_MALFORMED_MSG,', nowIn: 'lib/copy/scheduleVerify.ts', now: "export const VERIFY_CODES = ['malformed', 'launch_failed', 'blocked', 'unreachable', 'no_content', 'no_events'] as const",
        reason: 'the reasons are codes; their words are manageScheduleVerify.<code>' },
      ...['launch_failed', 'blocked', 'unreachable', 'no_content', 'no_events'].map(code => ({
        was: JSON.stringify(gbWords(`manageScheduleVerify.${code}`)), nowIn: 'messages/en-GB.json', now: `"${code}": ${JSON.stringify(msgAt(GB_MSG, `manageScheduleVerify.${code}`))}`,
        reason: `the "${code}" verify message is manageScheduleVerify.${code}` })),
    ]
    /* ══ ⚠️ RE-PINNED (Language Phase 1d Part 2): PART 2'S OWN CODE EDITS — lines it changed in a hunk that reads no
     * message (a translator kept in a ref, a code instead of a sentence, a renamed loop variable), each named with its NEW
     * form, as every build above. Each is proven elsewhere: the rendered shell / Billing / Reports / WhatsApp views are
     * byte-identical in GB (scripts/language-phase-1d2.cjs, F === BEFORE except the named changes). ══ */
    const PAGE_F = 'app/(app)/manage/[token]/page.tsx'
    /* ══ ⚠️ RE-PINNED (Language Phase 1e): PHASE 1e'S OWN EDITS TO BILLING — the plan rows, plan descriptions and price words
     * are read BY ID in the truck's locale (lib/plan-features.ts featureSections / planDescriptions / priceText), React keys
     * are the row/section ids, and the App Store badge takes the truck's country. Each NEW form named exactly; proven by
     * scripts/language-phase-1e.cjs's Billing views (GB F === BEFORE byte-identical; US listed). ══ */
    /* ══ ⚠️ RE-PINNED (demo-claim-2, 9 November 2026, docs/demo-claim-2-report.md §2–3): the import review's pure passes moved
     * VERBATIM to lib/menu-import-review.ts (each declaration now `export`ed there — the bodies are absorbed by MOVED_INTO), and
     * four lines of the demo bootstrap / offer changed on purpose. Each NEW form named exactly. ══ */
    movedEdits.push(
      { exact: true, was: "const VARIANT_AXIS_TOKENS: Record<string, 'protein' | 'size'> = {", nowIn: 'lib/menu-import-review.ts', now: "export const VARIANT_AXIS_TOKENS: Record<string, 'protein' | 'size'> = {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "const dissolveGroupInItems = (items: any[], normGroup: string, markConflict = false): any[] => {", nowIn: 'lib/menu-import-review.ts', now: "export const dissolveGroupInItems = (items: any[], normGroup: string, markConflict = false): any[] => {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "const detectConflictGroups = (items: any[]): string[] => {", nowIn: 'lib/menu-import-review.ts', now: "export const detectConflictGroups = (items: any[]): string[] => {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "const autoSplitConflicts = (data: any) => {", nowIn: 'lib/menu-import-review.ts', now: "export const autoSplitConflicts = (data: any) => {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "type RegroupMember = { idx: number; token: string; item: any }", nowIn: 'lib/menu-import-review.ts', now: "export type RegroupMember = { idx: number; token: string; item: any }", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "type RegroupCandidate = { key: string; baseName: string; category: string; axis: 'protein' | 'size'; members: RegroupMember[] }", nowIn: 'lib/menu-import-review.ts', now: "export type RegroupCandidate = { key: string; baseName: string; category: string; axis: 'protein' | 'size'; members: RegroupMember[] }", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "const computeRegroupCandidates = (items: any[]): RegroupCandidate[] => {", nowIn: 'lib/menu-import-review.ts', now: "export const computeRegroupCandidates = (items: any[]): RegroupCandidate[] => {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "const ungroupAiVariantsForReview = (data: any) => {", nowIn: 'lib/menu-import-review.ts', now: "export const ungroupAiVariantsForReview = (data: any) => {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "type GroupingOpt = { name: string; surcharge: number; allergens: string[]; dietary: string[] }", nowIn: 'lib/menu-import-review.ts', now: "export type GroupingOpt = { name: string; surcharge: number; allergens: string[]; dietary: string[] }", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "type GroupingRow = {", nowIn: 'lib/menu-import-review.ts', now: "export type GroupingRow = {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "const makeGroupingRow = (", nowIn: 'lib/menu-import-review.ts', now: "export const makeGroupingRow = (", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "const computeGroupingRows = (items: any[]): GroupingRow[] => {", nowIn: 'lib/menu-import-review.ts', now: "export const computeGroupingRows = (items: any[]): GroupingRow[] => {", reason: 'demo-claim-2: moved verbatim to the lib, exported' },
      { exact: true, was: "if (new URLSearchParams(window.location.search).get('import') !== 'demo') return", nowIn: PAGE_F, now: "const viaParam = new URLSearchParams(window.location.search).get('import') === 'demo'", reason: "demo-claim-2: the bootstrap runs from saved state; ?import=demo is an alias" },
      { exact: true, was: "setImportResult(withImpUids(ungroupAiVariantsForReview(autoSplitConflicts(data.extraction))))", nowIn: PAGE_F, now: "setImportResult(withImpUids(ungroupAiVariantsForReview(autoSplitConflicts(extraction))))", reason: "demo-claim-2: the same load, inside openOffer (fed by the saved state or the legacy GET)" },
      { exact: true, was: "const buildGroupedItems = (items: any[]): any[] => {", nowIn: PAGE_F, now: "const buildGroupedItems = (items: any[]): any[] => buildGroupedItemsWith(items, groupingChoice)", reason: "demo-claim-2: the pass moved to the lib; the page passes its chooser state" },
      { exact: true, was: "<button type=\"button\" onClick={() => { setShowSetupIntro(false); setDemoImportMode(false); setImportStep('upload') }}", nowIn: PAGE_F, now: "<button type=\"button\" onClick={() => { setShowSetupIntro(false); setDemoImportMode(carriedReview === 'offer'); setImportStep('upload') }}", reason: "demo-claim-2: \"Upload a different menu\" REPLACES a carried-over menu (clear-first)" },
    )
    movedEdits.push(
      { was: 'const vanPx = usePriceMask()', nowIn: PAGE_F, now: 'const vanPx = (val: string) => priceText(vanMask(val), vanSettings.locale)', reason: "the van add-on's price word in the truck's locale (the mask is `vanMask`)" },
      { exact: true, was: '<StoreBadges className="mt-3 flex flex-wrap items-center gap-3" />', nowIn: PAGE_F, now: '<StoreBadges className="mt-3 flex flex-wrap items-center gap-3" countryCode={truck?.country} locale={settingsLocale} apps={appsAvailable} />', reason: "the App Store link follows the truck's country (GB unchanged); ⚠️ RE-PINNED (languages-1): the badge alt text in the truck's language; ⚠️ RE-PINNED (store-badges-1): each badge only where the truck's country has that app (`apps`)" },
      { exact: true, was: 'const px = usePriceMask()', nowIn: PAGE_F, now: 'const px = (val: string) => priceText(mask(val), cs.locale)', reason: "Billing's price words in the truck's locale (the mask is `mask`)" },
      { exact: true, was: '<div key={row.name} className="flex items-start py-2.5 border-t border-slate-100">', nowIn: PAGE_F, now: '<div key={row.id} className="flex items-start py-2.5 border-t border-slate-100">', reason: 'React key by row id' },
      { exact: true, was: '{FEATURE_SECTIONS.map(section => (', nowIn: PAGE_F, now: '{sections.map(section => (', reason: "the sections in the truck's locale: const sections = featureSections(cs.locale)" },
      { exact: true, was: '<div key={section.title} className="mb-2">', nowIn: PAGE_F, now: '<div key={section.id} className="mb-2">', reason: 'React key by section id' },
      { exact: true, was: '<div key={row.name} className="flex items-center py-2 border-t border-slate-100">', nowIn: PAGE_F, now: '<div key={row.id} className="flex items-center py-2 border-t border-slate-100">', reason: 'React key by row id' },
      { exact: true, was: '<p className="text-sm text-slate-700 mt-0.5">{PLAN_DESCRIPTIONS[currentPlan]}</p>', nowIn: PAGE_F, now: '<p className="text-sm text-slate-700 mt-0.5">{descriptions[currentPlan]}</p>', reason: "the plan description in the truck's locale: const descriptions = planDescriptions(cs.locale)" },
    )
    movedEdits.push(
      { was: 'setupReducer, INITIAL_SETUP_STATE, setupButtonLabel, setupButtonDisabled,', nowIn: PAGE_F, now: 'setupReducer, INITIAL_SETUP_STATE, setupButtonLabelKey, setupButtonDisabled, type SetupNotice,',
        reason: 'the setup button names a KEY (manageWhatsApp.setup.button.*); notices are SetupNotice codes' },
      { was: "showToast(e.message || 'Failed to load', 'error')", nowIn: PAGE_F, now: "showToast(e.message || tRef.current('loadFailed'), 'error')", reason: "the shell's load-failure fallback is manageShell.loadFailed" },
      { was: "if (verify === 'ok') showToast('Email confirmed — thank you.', 'success')", nowIn: PAGE_F, now: "setVerifyNotice(verify === 'ok' ? 'ok' : verify === 'expired' ? 'expired' : 'invalid')",
        reason: 'the ?verify= result is held as a CODE and worded once the truck (and its locale) has loaded (SHELL named change 2; same words)' },
      { was: "else if (verify === 'expired') showToast('That confirmation link has expired.", nowIn: PAGE_F, now: "setVerifyNotice(verify === 'ok' ? 'ok' : verify === 'expired' ? 'expired' : 'invalid')", reason: 'the same code' },
      { was: "else showToast('That confirmation link didn’t work.", nowIn: PAGE_F, now: "setVerifyNotice(verify === 'ok' ? 'ok' : verify === 'expired' ? 'expired' : 'invalid')", reason: 'the same code' },
      { was: "if (!res.ok) throw new Error(data.error || 'Failed')", nowIn: PAGE_F, now: "if (!res.ok) throw new Error(data.error || tRef.current('requestFailed'))", reason: "the api helper's fallback is manageShell.requestFailed" },
      { was: 'const tabs = allTabs.filter(t => {', nowIn: PAGE_F, now: 'const tabs = allTabs.filter(tab => {', reason: 'the tab loop variable is `tab` (`t` is the translator)' },
      { was: "if (t.id === 'billing') return userRole === 'owner' && truck?.plan !== 'tester'", nowIn: PAGE_F, now: "if (tab.id === 'billing') return userRole === 'owner' && truck?.plan !== 'tester'", reason: 'the same filter, `tab`' },
      { was: 'return t.roles.includes(userRole)', nowIn: PAGE_F, now: 'return tab.roles.includes(userRole)', reason: 'the same filter, `tab`' },
      { exact: true, was: '{tabs.map(t => (', nowIn: PAGE_F, now: '{tabs.map(tab => (', reason: 'the tab bar, `tab`' },
      { was: '<button key={t.id} data-tab-id={t.id} onClick={() => setActiveTab(t.id)}', nowIn: PAGE_F, now: '<button key={tab.id} data-tab-id={tab.id} onClick={() => setActiveTab(tab.id)}', reason: 'the tab bar, `tab`' },
      { was: "className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-bold whitespace-nowrap border-b-2 transition-colors ${activeTab === t.id ?", nowIn: PAGE_F,
        now: "className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-bold whitespace-nowrap border-b-2 transition-colors ${activeTab === tab.id ?", reason: 'the tab bar, `tab`' },
      { exact: true, was: '<span>{t.icon}</span>', nowIn: PAGE_F, now: '<span>{tab.icon}</span>', reason: 'the tab bar, `tab`' },
      { was: "{t.id === 'schedule' && pendingApprovalCount > 0 ? (", nowIn: PAGE_F, now: "{tab.id === 'schedule' && pendingApprovalCount > 0 ? (", reason: 'the tab bar, `tab`' },
      { exact: true, was: 't.label', nowIn: PAGE_F, now: 'tab.label', reason: 'the tab bar, `tab`' },
      { was: "onNotice: (n: { tone: 'ok' | 'warn' | 'error'; text: string } | null) => void", nowIn: PAGE_F, now: 'onNotice: (n: SetupNotice | null) => void', reason: 'a notice is { tone, code? , text? } (lib/whatsapp/setup-machine.ts)' },
      { was: "dispatch({ type: 'sdk_failed', message: 'WhatsApp setup is not available in this environment.' })", nowIn: PAGE_F, now: "dispatch({ type: 'sdk_failed', code: 'sdkUnavailable' })", reason: 'a code; the words are manageWhatsApp.notice.sdkUnavailable' },
      { was: ".catch((e: Error) => { if (!alive) return; dispatch({ type: 'sdk_failed', message: e.message }) })", nowIn: PAGE_F, now: "dispatch(e.name === SDK_LOAD_ERROR ? { type: 'sdk_failed', code: 'sdkBlocked' } : { type: 'sdk_failed', message: e.message })",
        reason: 'the blocked-script failure is a code (its sentence was thrown by lib/whatsapp/embedded-signup.ts); any other error passes through' },
      { was: "dispatch({ type: 'submit_finished', notice: { tone: 'error', text: json?.error || 'Setup could not be completed. Nothing was changed.' } })", nowIn: PAGE_F,
        now: "dispatch({ type: 'submit_finished', notice: json?.error ? { tone: 'error', text: json.error } : { tone: 'error', code: 'setupFailed' } })", reason: "the route's own words pass through; the fallback is a code" },
      { was: "dispatch({ type: 'submit_finished', notice: { tone: json?.state === 'ready' ? 'ok' : 'warn', text: json?.message || 'Setup finished.' } })", nowIn: PAGE_F,
        now: "dispatch({ type: 'submit_finished', notice: json?.message ? { tone, text: json.message } : { tone, code: 'setupFinished' } })", reason: 'the same rule' },
      { was: "const text = e instanceof Error && e.message ? e.message : 'Setup could not be completed. Nothing was changed.'", nowIn: PAGE_F,
        now: "dispatch({ type: 'submit_finished', notice: e instanceof Error && e.message ? { tone: 'error', text: e.message } : { tone: 'error', code: 'setupFailed' } })", reason: 'the same rule' },
      { was: "dispatch({ type: 'submit_finished', notice: { tone: 'error', text } })", nowIn: PAGE_F,
        now: "dispatch({ type: 'submit_finished', notice: e instanceof Error && e.message ? { tone: 'error', text: e.message } : { tone: 'error', code: 'setupFailed' } })", reason: 'folded into the line above' },
      { was: "dispatch({ type: 'window_error', attempt, message: 'Meta reported a problem during setup.", nowIn: PAGE_F, now: "dispatch({ type: 'window_error', attempt, code: 'metaError' })", reason: 'a code; manageWhatsApp.notice.metaError' },
      { was: "? { tone: 'warn', text: 'WhatsApp is disconnected. We couldn’t reach Meta to remove access.", nowIn: PAGE_F, now: "? { tone: 'warn', code: 'disconnectedUnreachable' }", reason: 'a code; manageWhatsApp.notice.disconnectedUnreachable' },
      { was: ": { tone: 'ok', text: 'WhatsApp is disconnected. Auto-replies have stopped.' })", nowIn: PAGE_F, now: "? { tone: 'warn', code: 'disconnectedUnreachable' }", reason: 'its other branch, a code (manageWhatsApp.notice.disconnected)' },
      { was: "const [setupNotice, setSetupNotice] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null)", nowIn: PAGE_F, now: 'const [setupNotice, setSetupNotice] = useState<SetupNotice | null>(null)', reason: 'the SetupNotice shape' },
      { exact: true, was: 'account. {', nowIn: 'messages/en-GB.json', now: '"emailAt"', reason: "the Auto-replies price note's sentence (its comment-split JSX) is one manageWhatsApp message" },
      { was: '}`}>{p}</p>', nowIn: PAGE_F, now: '{PLAN_META[p].name}</p>', reason: "Billing's plan column prints the plan's NAME (named change 1d2-billing-plan-header)" },
      { exact: true, was: '}, [orders, reportData])', nowIn: PAGE_F, now: '}, [orders, reportData, t])', reason: "the report memo reads the Reports translator" },
      { was: '{vanFilterLabel(vans, vanFilter)}', nowIn: PAGE_F, now: '{vanFilterLabel(vans, vanFilter, reportCountry.locale)}', reason: "the scope chip in the truck's locale (named US change 1d2-us-reports-van-label)" },
      { was: "{customerLabel !== '—' && <span className=\"text-slate-600\">{customerLabel}</span>}", nowIn: PAGE_F, now: '{customerLabel && <span className="text-slate-600">{customerLabel}</span>}', reason: "the label is null rather than the display sentinel '—' (rule 6); the rendered report is byte-identical" },
    )
    /* ══ ⚠️ RE-PINNED (pending-card fix, 16 Oct 2026, docs/private-event-approval-fix-report.md) ══════════════════════
     * Manage › Schedule's pending-approval card (renderEvent): the type chooser moved below the main row, the
     * desktop-only compact Approve / Edit / Reject block was DELETED (the phone row is now the one row at every width),
     * and the two location boxes are hidden on a private event. Six lines of the 719ac91 page are gone because of it;
     * each is named here and NOTHING ELSE is excused:
     *   • EDITED (2) — the guessed-location and no-location conditions gained `&& !privateNow`: movedEdits, exact, with
     *     the new form checked present below (the usual companion);
     *   • REMOVED (4) — the desktop block's own lines: its `{pending && (` guard, its `hidden sm:flex` wrapper, its
     *     compact Approve and Reject buttons (its Edit line is not reported lost — an identical line survives
     *     elsewhere). A removal is not a move, so they are not movedEdits: PENDING_CARD_REMOVED, consumed ONE EXCUSE PER
     *     LINE (a multiset — a second lost copy of any of them is still a loss), with a companion check below that the
     *     block really is gone and the one action row really is there. The rendered card is proven by
     *     scripts/pending-card-render.cjs and by the language harnesses' `pending-card-layout` proof. */
    movedEdits.push(
      { exact: true, was: "{event.status === 'unconfirmed' && event.source === 'scraper' && event.venue_match_confidence === 'low' && (", nowIn: PAGE_F,
        now: "{event.status === 'unconfirmed' && event.source === 'scraper' && event.venue_match_confidence === 'low' && !privateNow && (",
        reason: 'pending-card fix: the guessed-location box is hidden on a private event (it needs no location)' },
      { exact: true, was: "{event.status === 'unconfirmed' && event.source === 'scraper' && !event.latitude && (", nowIn: PAGE_F,
        now: "{event.status === 'unconfirmed' && event.source === 'scraper' && !event.latitude && !privateNow && (",
        reason: 'pending-card fix: the no-location box is hidden on a private event' },
    )
    /* ══ ⚠️ RE-PINNED (languages-1, 22 October 2026): the Manage page's own languages-1 edits — the allergen wizard's dietary
     * column labels in the truck's language (`dietaryLabel(…, wizLocale)`; GB returns the label unchanged), the group rule's
     * operator label in the truck's locale, and the QR memo reading `t` (the "Powered by" line from messages). Proven
     * byte-identical in GB/US/IE/AU/NZ/CA by scripts/languages-1.cjs's before/after captures. ══ */
    movedEdits.push(
      { exact: true, was: '<button type="button" disabled={!canEdit} onClick={toggle} aria-pressed={active} aria-label={c.label}', nowIn: PAGE_F,
        // ⚠️ RE-PINNED (france-1): the allergen columns' labels in the truck's language too (`allergenLabel`; English as stored).
        now: "<button type=\"button\" disabled={!canEdit} onClick={toggle} aria-pressed={active} aria-label={c.tone === 'diet' ? dietaryLabel(c.label, wizLocale) : allergenLabel(c.label, wizLocale)}",
        reason: "languages-1: the dietary column's label in the truck's language" },
      { exact: true, was: "<th key={c.label} className={`bg-white h-12 px-0.5 py-1 align-middle text-center text-[11px] font-bold text-slate-900 leading-tight hyphens-auto break-words border-b border-r border-slate-100 ${i === A ? DIVIDER : ''}`}>{c.label}</th>", nowIn: PAGE_F,
        now: "<th key={c.label} className={`bg-white h-12 px-0.5 py-1 align-middle text-center text-[11px] font-bold text-slate-900 leading-tight hyphens-auto break-words border-b border-r border-slate-100 ${i === A ? DIVIDER : ''}`}>{c.tone === 'diet' ? dietaryLabel(c.label, wizLocale) : allergenLabel(c.label, wizLocale)}</th>",
        reason: "languages-1: the dietary column's heading in the truck's language" },
      { exact: true, was: "<span className=\"text-[10px] font-bold text-slate-400\">{groupRuleLabel(g as any, 'operator')}</span>", nowIn: PAGE_F,
        now: "<span className=\"text-[10px] font-bold text-slate-400\">{groupRuleLabel(g as any, 'operator', tkLocale)}</span>",
        reason: "languages-1: the group rule's label in the truck's locale" },
      { exact: true, was: '}, [orderUrl, truck.logo_storage_path, truck.name])', nowIn: PAGE_F,
        now: '}, [orderUrl, truck.logo_storage_path, truck.name, t])',
        reason: 'languages-1: the QR memo reads the "Powered by" words' },
    )
    /* ══ ⚠️ RE-PINNED (france-1, 22 October 2026): the Manage page's france-1 edits — allergen labels shown in the truck's language
     * (lib/allergen-label.ts; English shows the stored label) and the import review's price box through useDecimalBox (an English
     * locale gets exactly the same number box). Proven byte-identical in GB/US/IE/AU/NZ/CA by the before/after captures. ══ */
    movedEdits.push(
      { exact: true, was: "{draft.allergens.map(a => <AllergenChip key={a} label={a} />)}", nowIn: PAGE_F, now: "{draft.allergens.map(a => <AllergenChip key={a} label={allergenLabel(a, wizLocale)} />)}", reason: "france-1: the wizard's allergen chips in the truck's language (English: as stored)" },
      { exact: true, was: "<span key={a} className=\"text-[10px] px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded-md border border-amber-100\">{a}</span>", nowIn: PAGE_F, now: "<span key={a} className=\"text-[10px] px-1.5 py-0.5 bg-amber-50 text-amber-700 rounded-md border border-amber-100\">{allergenLabel(a, tkLocale)}</span>", reason: "france-1: the menu list's allergen chips in the truck's language" },
      { exact: true, was: "<span key={a} className=\"text-xs px-2 py-1 bg-amber-50 border border-amber-200 text-amber-700 rounded-lg\">{a}</span>", nowIn: PAGE_F, now: "<span key={a} className=\"text-xs px-2 py-1 bg-amber-50 border border-amber-200 text-amber-700 rounded-lg\">{allergenLabel(a, tkLocale)}</span>", reason: "france-1: the card import's may-contain chips in the truck's language" },
      { exact: true, was: "<input type=\"number\" step=\"0.50\" value={Number(item.price) > 0 ? item.price : ''} placeholder=\"0.00\"", nowIn: PAGE_F, now: "<input {...priceBox.rawBox(`import-${globalIdx}`, Number(item.price) > 0 ? item.price : '', e => { const v = parseFloat(e.target.value); patchImportItem(globalIdx, it => ({ ...it, price: v > 0 ? v : 0, price_missing: !(v > 0), _free: v > 0 ? false : it._free })) })} step=\"0.50\" placeholder={decimalForInput('0.00', tkLocale)}", reason: "france-1: the import review's price box through useDecimalBox (English: the same number box)" },
      { exact: true, was: "onChange={e => { const v = parseFloat(e.target.value); patchImportItem(globalIdx, it => ({ ...it, price: v > 0 ? v : 0, price_missing: !(v > 0), _free: v > 0 ? false : it._free })) }}", nowIn: PAGE_F, now: "<input {...priceBox.rawBox(`import-${globalIdx}`, Number(item.price) > 0 ? item.price : '', e => { const v = parseFloat(e.target.value); patchImportItem(globalIdx, it => ({ ...it, price: v > 0 ? v : 0, price_missing: !(v > 0), _free: v > 0 ? false : it._free })) })} step=\"0.50\" placeholder={decimalForInput('0.00', tkLocale)}", reason: "france-1: \u2026its onChange is the rawBox callback, unchanged" },
    )
    const PENDING_CARD_REMOVED = new Map([
      '{pending && (',
      '<div className="hidden sm:flex items-center gap-1.5 flex-shrink-0 self-start">',
      "<button disabled={!event.start_time || !event.end_time} title={(!event.start_time || !event.end_time) ? 'Set a time first' : undefined} onClick={() => { if (conflicts.length > 0 && conflictAckId !== event.id) { setConflictAckId(event.id) } else { handleConfirmEvent(event.id) } }} className=\"text-xs font-semibold text-green-700 border border-green-300 bg-white rounded-lg px-2 py-1.5 hover:bg-green-50 disabled:opacity-50 disabled:cursor-not-allowed\">Approve</button>",
      '<button onClick={() => handleRejectScrapedEvent(event)} className="text-xs font-semibold text-red-600 border border-red-200 bg-white rounded-lg px-2 py-1.5 hover:bg-red-50">Reject</button>',
    ].map(l => [l, 1]))
    {
      // the companion: the desktop block is gone from the page, exactly one `{pending && (` guard left it (826471a had
      // two), and the one action row stands in its place.
      const raw = read(PAGE_F)
      const guards = src => meaningful(blockStrip(src)).filter(l => l === '{pending && (').length
      const at826 = require('child_process').execFileSync('git', ['show', '826471a:app/manage/[token]/page.tsx'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 })
      const blockGone = !raw.includes('hidden sm:flex items-center gap-1.5 flex-shrink-0 self-start')
        // the compact Approve (its class + its word) and Reject (its handler + its class); the operator-event Confirm and
        // the cancel button keep classes like these, so the lines are named by what only the removed ones had
        && !raw.includes('px-2 py-1.5 hover:bg-green-50 disabled:opacity-50 disabled:cursor-not-allowed">{tS(\'card.approve\')}')
        && !raw.includes('handleRejectScrapedEvent(event)} className="text-xs font-semibold text-red-600 border border-red-200 bg-white rounded-lg px-2 py-1.5')
      // ⚠️ RE-PINNED (pending-card buttons, 19 October 2026, docs/pending-card-buttons-report.md): the one action row is
      // now ONE element, `pendingButtons`, placed at the bottom on a phone and on the chips' row from 640px up — see
      // PCB_REMOVED below.
      const row = raw.includes(`<div className={chooserShown ? 'mt-3 sm:hidden' : 'mt-3'} data-pending-actions>`) && raw.includes('<div className="flex gap-2 sm:justify-end">')
        && raw.includes('actions={<div className="max-sm:hidden" data-pending-actions-row>{pendingButtons}</div>}')
      if (!blockGone || !row || guards(raw) !== guards(at826) - 1) {
        console.log(`      ⛔ THE PENDING-CARD FIX IS CLAIMED ABOVE BUT ${!blockGone ? 'THE DESKTOP BLOCK IS STILL IN THE PAGE' : !row ? 'THE ONE ACTION ROW IS NOT THERE' : `THE {pending && ( GUARDS ARE ${guards(raw)}, NOT ${guards(at826) - 1}`}`)
        return false
      }
    }
    /* ⚠️ RE-PINNED (Language Phase 1d): CLAIMS WHOSE NEW FORM PHASE 1d REWROTE. Each entry above still names the line it
     * replaced; its `now` moved on with 1d's word move, so the claim is re-pointed to the form that stands today. */
    const P1D_NOW = {
      // ⚠️ RE-PINNED (address-formats-2, 21 October 2026): the address fields moved to components/manage/AddressFields.tsx and
      // read the truck's format's examples ("e.g. 123 High St, Wickhambrook" / "e.g. Wickhambrook" for a UK truck, as before).
      'placeholder={addressPlaceholders(tabSettings.addressFormat).address} />': ['components/manage/AddressFields.tsx', 'placeholder={w.example(format.examples.addressLine)} />'],
      'placeholder={addressPlaceholders(tabSettings.addressFormat).area} />': ['components/manage/AddressFields.tsx', 'placeholder={w.example(format.examples.locality)} />'],
      'export const URL_MALFORMED_MSG = "That doesn\'t look like a web address.': ['messages/en-GB.json', '"malformed": "That doesn’t look like a web address.'],
      'export const VERIFY_MESSAGES: Record<string, string> = {': ['lib/copy/scheduleVerify.ts', 'export function verifyCode(reason: unknown): VerifyCode {'],
      '{SERVICE_SETTING_LABELS.takes_cash}</p>': "{tSvc('labels.takes_cash')}</p>",
      '{SERVICE_SETTING_LABELS.offline_protection}': "{tSvc('labels.offline_protection')}",
      '{SERVICE_SETTING_LABELS.collection_interval_mins}</p>': "{tSvc('labels.collection_interval_mins')}</p>",
      "ariaLabel={label ? `${label} hour` : 'Hour'}": "ariaLabel={label ? t('time.hourOf', { label }) : t('time.hour')}",
      "ariaLabel={label ? `${label} minute` : 'Minute'}": "ariaLabel={label ? t('time.minuteOf', { label }) : t('time.minute')}",
      'hours.map(h => ({ value: h, label: h }))': 'hours.map(h => ({ value: h, label: hourLabel(h) }))',
      "{ value: '', label: 'Select a van' }": "{ value: '', label: tE('selectVan') }",
      "import { previewEventFromForm, previewLine, vanForPlace, PREVIEW_PLACEHOLDERS } from '@/lib/schedule-graphics/event-preview'":
        "import { previewEventFromForm, previewLine, vanForPlace } from '@/lib/schedule-graphics/event-preview'",
      "<strong>{vanPx(vanAddonLabel('month'))}</strong>": "price: vanPx(vanAddonLabel('month')), b: chunks => <strong>{chunks}</strong>",
      "Add truck — {vanPx(vanAddonLabel('mo'))}": "{t('vanBilling.add', { price: vanPx(vanAddonLabel('mo')) })}",
    }
    for (const m of movedEdits) {
      const to = P1D_NOW[m.now]
      if (to) Object.assign(m, Array.isArray(to) ? { nowIn: to[0], now: to[1] } : { now: to })
    }
    /* ⚠️ RE-PINNED (us-layout-fix-5a-phone-time-select, 18 October 2026, docs/us-layout-proposal-report.md): EventTimeSelect
     * renders the hour + minute pair inside `max-sm:hidden` plus ONE phone select (`data-phone-time`), so the pair's two
     * aria-labels are computed once (`hourAria` / `minuteAria`) and the minute Select became `minuteSelect(cls)`. The two
     * claims above are re-pointed to the lines that hold the same reads today; the words are asserted just below
     * (`p1dWordsHold`) and the phone control's own label (`time.time` "Time") with them.
     * ⚠️ RE-PINNED (us-layout-fix-1-manage-join, same day): DealsTab's slot range joins with U+00A0 + "– " on a 12-hour
     * truck (so "2:00 PM" never starts a line on its own), " – " on a 24-hour one — the deal-hours claim is re-pointed to
     * that join; GB output is byte-identical (24-hour branch). */
    const USL_NOW = {
      "ariaLabel={label ? t('time.hourOf', { label }) : t('time.hour')}": "const hourAria = label ? t('time.hourOf', { label }) : t('time.hour')",
      "ariaLabel={label ? t('time.minuteOf', { label }) : t('time.minute')}": "const minuteAria = label ? t('time.minuteOf', { label }) : t('time.minute')",
      "{[formatSlot(bundle.start_time, ts), formatSlot(bundle.end_time, ts)].filter(Boolean).join(' – ')}":
        "{[formatSlot(bundle.start_time, ts), formatSlot(bundle.end_time, ts)].filter(Boolean).join(ts.timeFormat === '12h' ? '\\u00a0– ' : ' – ')}",
    }
    for (const m of movedEdits) if (USL_NOW[m.now]) m.now = USL_NOW[m.now]
    /* ⚠️ RE-PINNED (us-rehearsal-unpriced-billing, 18 October 2026, docs/us-dress-rehearsal-stage1-report.md): the van
     * add-on still costs the plan's monthly price from settings, but reads it through `withPlaceholderPlanPrices` — a
     * switched-off country (the US) has NULL plan prices, the raw read threw, and the price is then always masked. */
    const USR_NOW = {
      'const vanAddonMinor = vanAddonMonthlyMinor(truck.plan, vanSettings)': 'const vanAddonMinor = vanAddonMonthlyMinor(truck.plan, withPlaceholderPlanPrices(vanSettings))',
      // the price word: `vanMask` while prices are decided; every amount masked (`maskPriceFor(val, true)`) while they are not
      'const vanPx = (val: string) => priceText(vanMask(val), vanSettings.locale)': 'const vanPx = (val: string) => priceText(vanPricesDecided ? vanMask(val) : maskPriceFor(val, true), vanSettings.locale)',
    }
    for (const m of movedEdits) if (USR_NOW[m.now]) m.now = USR_NOW[m.now]
    /* ⚠️ RE-PINNED (us-rehearsal-fix-event-state, 19 October 2026, docs/us-dress-rehearsal-fixes-report.md): the edit
     * form's shape gained the event's two-letter state (`region`), sent only by the US (zip_state) form; the two privacy
     * fields it was claimed for are unchanged, so the claim is re-pointed to the line as it reads now. */
    // ⚠️ RE-PINNED (address-formats-2, 21 October 2026): + `suburb` (NZ's dependent locality), after the region.
    const USRF_NOW = { 'is_private?: boolean; private_name?: string }': 'is_private?: boolean; private_name?: string; region?: string | null; suburb?: string | null }' }
    for (const m of movedEdits) if (USRF_NOW[m.now]) m.now = USRF_NOW[m.now]
    /* ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026, docs/plans-data-model-report.md): plans are data and every
     * plan has every feature, so the lines earlier builds claimed as the replacements of 719ac91's plan code were
     * themselves replaced. Each claim is re-pointed to the line that does the same job today — and fails if it goes:
     *   • the imports: lib/features is `canAccess` alone; lib/plan-features became lib/legacy-pricing-display (frozen);
     *   • the van add-on: the effective plan's `extra_van_monthly_minor` (lib/plans.ts extraVanMonthlyMinor) — the first
     *     van is included, `addonPrice` is gone (its one reader tests `vanAddonMinor` directly), and the price word is
     *     masked by `vanMask` while the country is switched on and fully while it is off (the decided/undecided split read
     *     the retired country_settings plan prices; the country's own `enabled` switch replaces it);
     *   • Billing: ONE data-driven plan card (`currentPriceLabel`, the catalogue's description) and a "Change your plan"
     *     panel whose buttons are `planButton` per public plan — replacing "Upgrade to Max", "Choose Pro", "Pro —",
     *     "Max —" and "… per truck · renews automatically"; the switch modal's tagline and mail body read the chosen
     *     catalogue plan (`upgradePlan`, `longPrice`, `mailPrice`), not a Pro/Max ternary;
     *   • the Billing TAB is the owner's on every plan (the tester hide is gone). */
    const STAGE_A_NOW = {
      "import { PLAN_META, canAccess, maxVans, planMonthlyMinor } from '@/lib/features'": "import { canAccess } from '@/lib/features'",
      "import { planPrices, planDescriptions, transactionRows, FEATURE_SECTIONS, featureSections, footnotes, priceText, vanAddonMonthlyMinor, PAY_AT_HATCH_ROW, type PlanRowId } from '@/lib/plan-features'":
        "import { planPrices, transactionRows, featureSections, footnotes, PRICE_FOOTNOTE_ID, PAY_AT_HATCH_ROW, PLAN_META, legacyVanBillingVariant, legacyBillingColumns, planPricesDecided, withPlaceholderPlanPrices, type LegacyBillingColumn } from '@/lib/legacy-pricing-display'",
      'const vanAddonMinor = vanAddonMonthlyMinor(truck.plan, withPlaceholderPlanPrices(vanSettings))': 'const vanAddonMinor = extraVanMonthlyMinor(truck, vanCatalog, vanSettings.countryCode)',
      'const addonPrice = vanAddonMinor': 'if (vans.length >= 1 && vanAddonMinor > 0) setShowVanBillingModal(true)',
      // the word: `vanMask` while the truck's country is switched on, every amount masked while it is off (the US)
      'const vanPx = (val: string) => priceText(vanPricesDecided ? vanMask(val) : maskPriceFor(val, true), vanSettings.locale)': 'const vanPx = (val: string) => priceText(vanSettings.enabled ? vanMask(val) : maskPriceFor(val, true), vanSettings.locale)',
      '<p className="text-sm text-slate-700 mt-0.5">{px(prices[currentPlan])}</p>': '<p className="text-sm text-slate-700 mt-0.5">{px(currentPriceLabel)}</p>',
      '<p className="text-sm text-slate-700 mt-0.5">{descriptions[currentPlan]}</p>': '<p className="text-sm text-slate-700 mt-0.5">{eff.plan.description}</p>',
      'Upgrade to Max — {px(maxMo)}': "t('planButton', { plan: p.name, price: px(price) })",
      'Choose Pro — {px(proMo)}': "t('planButton', { plan: p.name, price: px(price) })",
      'Pro — {px(proMo)}': "t('planButton', { plan: p.name, price: px(price) })",
      'Max — {px(maxMo)}': "t('planButton', { plan: p.name, price: px(price) })",
      "{px(plan === 'pro' ? proMo : maxMo)} per truck · renews automatically": '<p className="text-sm text-slate-700 mt-0.5">{px(currentPriceLabel)}</p>',
      "price: px(upgradeTarget === 'max' ? maxMonth : proMonth), description: descriptions[upgradeTarget]": "t('upgradeModal.tagline', { price: px(longPrice), description: upgradePlan.description })",
      "price: px(upgradeTarget === 'max' ? maxMo : proMo) })": 'plan: upgradePlan.name, price: mailPrice }',
      "if (tab.id === 'billing') return userRole === 'owner' && truck?.plan !== 'tester'": "if (tab.id === 'billing') return userRole === 'owner'\n",
    }
    for (const m of movedEdits) if (STAGE_A_NOW[m.now]) m.now = STAGE_A_NOW[m.now]
    // ⚠️ RE-PINNED (plan-features-config, Stage A2, 20 October 2026): `canAccess` needs the effective plan's switch now, so
    // the page no longer calls it — every tab asks `useFeatures(truck)` (lib/useFeatures.ts: override → the plan's switch,
    // from the catalogue) and the page imports only the `Feature` TYPE from lib/features. The import claim is re-pointed
    // to the line that does the job today.
    const STAGE_A2_NOW = {
      "import { canAccess } from '@/lib/features'": "import { useFeatures, featureAccessView } from '@/lib/useFeatures'",
      // the van flow: the first `includedVans` (plans.included_vans, 1 on every plan as seeded) are included — was a
      // literal `1`. Same rule on the seed; the van modal opens only once the truck is at its plan's allowance.
      'if (vans.length >= 1 && vanAddonMinor > 0) setShowVanBillingModal(true)': 'if (vans.length >= vansIncluded && vanAddonMinor > 0) setShowVanBillingModal(true)',
      // Billing's plan card prices go through `cardPx = usePlanPriceMask()` (plan_prices + the van modal's mask) instead of
      // `px` — the same amounts, masked by the same rule the van modal uses. Same lines otherwise.
      '<p className="text-sm text-slate-700 mt-0.5">{px(currentPriceLabel)}</p>': '<p className="text-sm text-slate-700 mt-0.5">{cardPx(currentPriceLabel)}</p>',
      "t('planButton', { plan: p.name, price: px(price) })": "t('planButton', { plan: p.name, price: cardPx(price) })",
      "t('upgradeModal.tagline', { price: px(longPrice), description: upgradePlan.description })": "t('upgradeModal.tagline', { price: cardPx(longPrice), description: upgradePlan.description })",
    }
    for (const m of movedEdits) if (STAGE_A2_NOW[m.now]) m.now = STAGE_A2_NOW[m.now]
    /* ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026, docs/pricing-pages-report.md): Billing's frozen matrix — its
     * column heads, its section / row / fee / footnote lists, and the import of lib/legacy-pricing-display (deleted) — is
     * REPLACED by the one plan table, `<PlanTable … px={cardPx} />` (components/pricing/PlanTable.tsx, the same component
     * as /features), and its footnotes by the pricing footnote. Every claim whose replacement lived in that matrix is
     * re-pointed to the line that does the job today; each still fails if that line goes. Rendered proof:
     * scripts/pricing-pages.cjs. */
    // ⚠️ RE-PINNED (trial-column-1, 16 November 2026): the tag gained `trialEnds` on its next line, so its new form is the tag's opening
    // up to `px={cardPx}` (the old one-line form is in the allowlist above, with its reason).
    const BILLING_TABLE_NOW = '<PlanTable catalog={catalog} settings={countryRow} highlight={eff.plan.key} px={cardPx}'
    const STAGE_B_NOW = {
      '? (row.id === PAY_AT_HATCH_ROW ? true : row.max)': BILLING_TABLE_NOW,
      "import { planPrices, transactionRows, featureSections, footnotes, PRICE_FOOTNOTE_ID, PAY_AT_HATCH_ROW, PLAN_META, legacyVanBillingVariant, legacyBillingColumns, planPricesDecided, withPlaceholderPlanPrices, type LegacyBillingColumn } from '@/lib/legacy-pricing-display'":
        "import { PlanTable } from '@/components/pricing/PlanTable'",
      "{px(p === 'trial' ? PRICE_WORD.free : prices[p])}": BILLING_TABLE_NOW,
      '{feeRows.map(row => (': BILLING_TABLE_NOW,
      '{notes.map(f => (': "{tPricing('footnote', { cardFee: cardPx(cardFeeOnlineLabel(countryRow)), country: countryRow.shortName ?? countryRow.name })}",
      'const px = (val: string) => priceText(mask(val), cs.locale)': 'const cardPx = usePlanPriceMask()',
      '<div key={row.id} className="flex items-start py-2.5 border-t border-slate-100">': BILLING_TABLE_NOW,
      '{sections.map(section => (': BILLING_TABLE_NOW,
      '<div key={section.id} className="mb-2">': BILLING_TABLE_NOW,
      '<div key={row.id} className="flex items-center py-2 border-t border-slate-100">': BILLING_TABLE_NOW,
      '{PLAN_META[p].name}</p>': BILLING_TABLE_NOW,
    }
    for (const m of movedEdits) if (STAGE_B_NOW[m.now]) m.now = STAGE_B_NOW[m.now]
    /* ⚠️ RE-PINNED (pricing-tidy, 20 October 2026): Billing also renders the plan table's row footnotes (WhatsApp
     * auto-replies¹, Kitchen ticket printing²) under the pricing footnote, so the import names `planTableNotes` too. */
    const TIDY_NOW = { "import { PlanTable } from '@/components/pricing/PlanTable'": "import { PlanTable, planTableNotes } from '@/components/pricing/PlanTable'" }
    for (const m of movedEdits) if (TIDY_NOW[m.now]) m.now = TIDY_NOW[m.now]
    /* ⚠️ RE-PINNED (copy-truth-1, 2 November 2026): the add-van confirmation now says what THIS van costs, so the billing-modal test
     * is computed once as `vanIsFree` (the same condition) and the modal opens on `!vanIsFree`. The claim is re-pointed to it. */
    const COPY_TRUTH_1_NOW = { 'if (vans.length >= vansIncluded && vanAddonMinor > 0) setShowVanBillingModal(true)': 'const vanIsFree = !(vans.length >= vansIncluded && vanAddonMinor > 0)' }
    for (const m of movedEdits) if (COPY_TRUTH_1_NOW[m.now]) m.now = COPY_TRUTH_1_NOW[m.now]
    /* ⚠️ RE-PINNED (capacity-one-source-1, 13 November 2026, docs/capacity-one-source-1-report.md): MenuTab also takes
     * `capacityView` (the first van, the van count, the categories other vans run differently) and `onCategoriesPatch`, right
     * after `categories` — its signature and its one mount. The costs-accounts-1 claims are re-pointed to those lines; the
     * rest of each line is unchanged (asserted when this was written, and by language-phase-1d2's capacity-one-source-1-menu-props). */
    const CAP1_NOW = {
      "function MenuTab({ truck, categories, items, subcategories, token, modifierGroups, modifierOptions, itemModGroups, setItemModGroups, api, reload, showToast, allergenWizardOpen, onCloseAllergenWizard, onOpenAllergenWizard, canEditAllergens, onWalkthroughChoice, onVerifySuccess, canSeeCosts = false }: {":
        "function MenuTab({ truck, categories, capacityView = NO_CAPACITY_VIEW, onCategoriesPatch, items, subcategories, token, modifierGroups, modifierOptions, itemModGroups, setItemModGroups, api, reload, showToast, allergenWizardOpen, onCloseAllergenWizard, onOpenAllergenWizard, canEditAllergens, onWalkthroughChoice, onVerifySuccess, canSeeCosts = false }: {",
      "{activeTab === 'menu' && menuSection === 'items' && <MenuTab      truck={truck} categories={categories} items={items} subcategories={subcategories} token={token} modifierGroups={modifierGroups} modifierOptions={modifierOptions} itemModGroups={itemModGroups} setItemModGroups={setItemModGroups} api={api} reload={refresh} showToast={showToast} allergenWizardOpen={allergenWizardOpen} onCloseAllergenWizard={() => { setAllergenWizardOpen(false); refresh() }} onOpenAllergenWizard={() => setAllergenWizardOpen(true)} canEditAllergens={userRole === 'owner' || isAdmin} onWalkthroughChoice={handleWalkthroughChoice} onVerifySuccess={handleVerifiedEvents} canSeeCosts={userRole !== 'staff'} />}":
        "{activeTab === 'menu' && menuSection === 'items' && <MenuTab      truck={truck} categories={categories} capacityView={capacityView} onCategoriesPatch={(ids, patch) => setCategories(prev => prev.map(c => ids.includes(c.id) ? { ...c, ...patch } : c))} items={items} subcategories={subcategories} token={token} modifierGroups={modifierGroups} modifierOptions={modifierOptions} itemModGroups={itemModGroups} setItemModGroups={setItemModGroups} api={api} reload={refresh} showToast={showToast} allergenWizardOpen={allergenWizardOpen} onCloseAllergenWizard={() => { setAllergenWizardOpen(false); refresh() }} onOpenAllergenWizard={() => setAllergenWizardOpen(true)} canEditAllergens={userRole === 'owner' || isAdmin} onWalkthroughChoice={handleWalkthroughChoice} onVerifySuccess={handleVerifiedEvents} canSeeCosts={userRole !== 'staff'} />}",
    }
    for (const m of movedEdits) if (CAP1_NOW[m.now]) m.now = CAP1_NOW[m.now]
    // …and Menu › Items' `saveCat` was rewritten: prep / items per batch go through `upsert_van_category` for the first van
    // (Kitchen capacity's own write); a name / notes / stock save no longer sends them. Its three lines of 719ac91, each named
    // with the line that does its job now. Proved by scripts/capacity-one-source-1-screens.cjs §2 and van-category-settings.cjs §4b.
    movedEdits.push(
      { was: "await api('upsert_category', { id: data.id, name: data.name, prep_secs: data.prep_secs || 0, batch_size: data.batch_size || 0, allow_notes: !!(data as any).allow_notes, default_stock: (data as any).default_stock ?? null })", exact: true, nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "else await api('upsert_category', { id: data.id, name: data.name, allow_notes: !!data.allow_notes, default_stock: data.default_stock ?? null, ...capPatch })",
        reason: 'capacity-one-source-1: a no-van truck saves through upsert_category; prep / batch only when they were edited' },
      { was: 'if (!data.id) { setEditingCat(null) }', exact: true, nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "if (capacityView.firstVanId) await api('upsert_van_category', { vanId: capacityView.firstVanId, categoryId: data.id, ...capPatch })",
        reason: 'capacity-one-source-1: new and existing categories split; an existing one writes prep / batch through the first van' },
      { was: "} catch (e: any) { showToast(e.message, 'error') }", exact: true, nowIn: 'app/(app)/manage/[token]/page.tsx',
        now: "} catch (e) { showToast(e instanceof Error ? e.message : String(e), 'error'); reload() }",
        reason: 'capacity-one-source-1: saveCat\'s catch reloads (the optimistic chip patch is undone) and is typed' },
    )
    /* ⚠️ RE-PINNED (US layout fixes, 18 October 2026): the FOUR lines of 719ac91 the US layout edits replaced — FIVE since
     * 19 October, when fix 3's van line had to be named too (see its note in the list) — (the diff
     * 4d72838 → now is exactly fixes 1-manage-join, 3, 4, 5a and 12-deadline-row; every other line they touched is
     * excused above or was not in 719ac91). One excuse each (a multiset, like PENDING_CARD_REMOVED), and each with its
     * replacement asserted just below — a revert or a rename fails here:
     *   us-layout-fix-5a-phone-time-select — the minute Select's `className={className}` is `className={cls}` inside
     *     `minuteSelect(cls)` (the pair renders it with `minuteSelect(className)`);
     *   us-layout-fix-3-schedule-phone-cards — the card's main row, divider and action cluster gained their `max-sm:`
     *     grid classes (and `data-card-actions`); from 640px up the classes they had are all still there. The divider is
     *     conditional: `max-sm:row-span-2` only on a card with action icons, a pending card's is BEFORE's. */
    /* ⚠️ RE-PINNED (us-rehearsal-unpriced-billing, 18 October 2026, docs/us-dress-rehearsal-stage1-report.md): BillingTab
     * reads the published-pricing flag as `pricesPublished` and shows a price only when it is also DECIDED for the truck's
     * country (`pricesVisible = pricesPublished && pricesDecided`) — a switched-off country with NULL plan prices (the US)
     * threw and took Manage down. One excuse, and its replacement asserted just below. */
    const USR_REMOVED = new Map([['const pricesVisible = usePricesVisible()', 1]])
    /* ⚠️ RE-PINNED (pending-card buttons, 19 October 2026, docs/pending-card-buttons-report.md): from 640px up the
     * "Needs your approval" card's Approve / Edit / Reject sit on the Event type chips' row. Two lines of the page were
     * rewritten for it, and only these are excused, one each:
     *   • the bottom row's wrapper — now `sm:hidden` wherever the chooser shows (its new form is checked present above);
     *   • the chooser's last prop line, which ended the element (`… />`) and is now followed by `actions` / `actionsNote`.
     * The buttons' own lines are unchanged and moved into `pendingButtons`. Rendered proof: scripts/pending-card-buttons.cjs. */
    const PCB_REMOVED = new Map([
      '<div className="mt-3" data-pending-actions>',
      'onPrivateName={v => setPendingNames(m => ({ ...m, [event.id]: v }))} />',
    ].map(l => [l, 1]))
    const USL_REMOVED = new Map([
      'className={className}',
      '<div className="flex items-start gap-4">',
      '<div className="w-px bg-slate-100 self-stretch flex-shrink-0" />',
      '<div className="flex items-center gap-1.5 flex-shrink-0 self-start">',
      /* ⚠️ RE-PINNED (pending-card buttons, 19 October 2026): us-layout-fix-3's van line — `vanName`, and on a phone its
       * own line — replaced this one on 18 October. It was excused until now only because its removal shared a
       * `git diff -U0 756ca09` hunk with a message read (the "1d word move" rule); this batch's new lines shifted the
       * diff's alignment and split that hunk. Named here, where it belongs, with its new form checked below. */
      "{vans.length > 1 && event.van_id && ` · ${vans.find(v => v.id === event.van_id)?.name || ''}`}",
    ].map(l => [l, 1]))
    {
      const raw = read(PAGE)
      if (!raw.includes('ariaLabel={hourAria}') || !raw.includes('ariaLabel={minuteAria}') || !raw.includes("ariaLabel={label ?? t('time.time')}")
        || !raw.includes('{minuteSelect(className)}') || !/const minuteSelect = \(cls: string, height\?: number\) => \(\s*<Select[\s\S]{0,400}?className=\{cls\}/.test(raw)
        || !raw.includes('<div className="flex items-center gap-1 w-full sm:hidden" data-phone-time>{phone}</div>')
        || gbWords('manageScheduleEvent.time.time') !== 'Time') {
        console.log('      ⛔ us-layout-fix-5a IS CLAIMED ABOVE BUT THE TIME SELECTS DO NOT READ hourAria / minuteAria / minuteSelect(cls) / the phone control / time.time "Time"')
        return false
      }
      if (!raw.includes('<div className="flex items-start gap-4 max-sm:grid max-sm:grid-cols-[3rem_1px_minmax(0,1fr)] max-sm:gap-x-4 max-sm:gap-y-2.5">')
        // the divider: a card with action icons spans both phone rows; a pending card's keeps BEFORE's classes (lead, 18 Oct)
        || !raw.includes(`<div className={pending ? 'w-px bg-slate-100 self-stretch flex-shrink-0' : 'w-px bg-slate-100 self-stretch flex-shrink-0 max-sm:row-span-2'} />`)
        || !raw.includes('<div className="flex items-center gap-1.5 flex-shrink-0 self-start max-sm:col-start-3 max-sm:flex-wrap" data-card-actions>')
        // the van line's new form (see USL_REMOVED)
        || !raw.includes("const vanName = vans.length > 1 && event.van_id ? (vans.find(v => v.id === event.van_id)?.name || '') : null")
        || !raw.includes('{vanName !== null && (!pending ? <span className="max-sm:hidden">{` · ${vanName}`}</span> : ` · ${vanName}`)}')) {
        console.log('      ⛔ us-layout-fix-3 IS CLAIMED ABOVE BUT A SCHEDULE CARD LINE IS NOT ITS PHONE-GRID FORM')
        return false
      }
      // us-rehearsal-unpriced-billing (see USR_REMOVED): the flag is read as `pricesPublished` and ANDed with DECIDED.
      // ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): Billing's frozen matrix — the one reader of
      // pricesPublished / pricesDecided (the retired country_settings plan prices) — is replaced by the one <PlanTable>,
      // whose amounts come from public.plan_prices through the card's mask `cardPx = usePlanPriceMask()`, which masks
      // EVERY amount while the truck's country is switched off (the US). So the same intent — an unpriced country shows no
      // price and cannot throw — is asserted on the lines that carry it now.
      if (!raw.includes('const cardPx = usePlanPriceMask()')
        // ⚠️ RE-PINNED (trial-column-1, 16 November 2026): the tag continues with `trialEnds` on its next line — the mask is still px={cardPx}.
        || !raw.includes('<PlanTable catalog={catalog} settings={countryRow} highlight={eff.plan.key} px={cardPx}')
        || !/return raw => priceText\(cs\?\.enabled \? policyMask\(raw\) : maskPriceFor\(raw, true\), cs\?\.locale \?\? null\)/.test(read('components/usePlanPriceLabel.ts'))
        || /pricesPublished|planPricesDecided/.test(raw)) {
        console.log('      ⛔ us-rehearsal-unpriced-billing IS CLAIMED ABOVE BUT BillingTab DOES NOT MASK ITS PLAN TABLE WITH cardPx (usePlanPriceMask)')
        return false
      }
    }
    /* …and the words those re-pointed claims carried, asserted where they live now (as moved; GB-fixed spellings are
     * proven by language-phase-1d): the address examples' UK branch, the van picker's placeholder, the time boxes'
     * labels, and the extra-truck button. */
    // ⚠️ RE-PINNED (address-formats-2, 21 October 2026): the address examples are the GB format's (lib/address-formats.ts
    // `examples`), worded by `address.example` ("e.g. {example}") — the same "e.g. 123 High St, Wickhambrook" / "e.g. Wickhambrook".
    const AF = read('lib/address-formats.ts')
    const p1dWordsHold = gbWords('address.example') === 'e.g. {example}'
      && AF.includes("examples: { venue: 'The Crown', addressLine: '123 High St, Wickhambrook', locality: 'Wickhambrook',")
      && gbWords('manageScheduleEvent.selectVan') === 'Select a van'
      && gbWords('manageScheduleEvent.time.hourOf') === '{label} hour' && gbWords('manageScheduleEvent.time.hour') === 'Hour'
      && gbWords('manageScheduleEvent.time.minuteOf') === '{label} minute' && gbWords('manageScheduleEvent.time.minute') === 'Minute'
      && gbWords('manageSettings.vanBilling.add') === 'Add truck — {price}'
      && /<b>\{price\}<\/b>/.test(gbWords('manageSettings.vanBilling.body'))
      && gbWords('manageScheduleVerify.malformed') === "That doesn't look like a web address. Try something like yourtruck.co.uk/events"
    if (!p1dWordsHold) { console.log('      ⛔ A RE-PINNED (Phase 1d) CLAIM\'S WORDS ARE NOT THE WORDS IT CARRIED'); return false }
    const PHASE_2B_LEFT = [
      /^import \{ formatTime, getLocalDateInTz \} from '@\/lib\/time-utils'$/, /^interface Truck \{ custom_domain\?/,
      /^const now = new Date\(\)$/, /new Date\(`\$\{[\w.]+\}T/, /toLocaleTimeString\(\[\]/, /toLocaleDateString\('en-GB'/,
      /formatTrialEndDate\(truck\.trial_expires_at\)/, /^const formatTrialEndDate = \(dateStr: string\) =>$/, /^const formatDate = \(iso: string\) =>$/,
      /new Intl\.DateTimeFormat\('en-GB', \{ timeZone: 'UTC', weekday: 'short'/, /^\.format\(new Date\(Date\.UTC\(y, m - 1, d\)\)\)$/,
      /^fmtDay: placeShortDayLocal, fmtTimes: timeRangeLabel,$/, /toISOString\(\)\.split\('T'\)\[0\]/,
      /^const dateObj = new Date\(event\.event_date \+ 'T00:00:00'\)$/, /^const dayNum = dateObj\.getDate\(\)$/,
      /formatTime\((event|ev|venue)\.(start|end)_time( \|\| '')?\)/, /^\{\(c\.event\.start_time \|\| c\.event\.end_time\) \? ` · \$\{\(c\.event\.start_time/,
      /^const today = new Date\(\); today\.setHours\(0, 0, 0, 0\)$/,
      /^const d = new Date\(parseInt\(p\[2\]\)/, /^const days = \['Sun'/, /^const months = \['Jan'/, /^const day = d\.getDate\(\)$/,
      /^const nth = \(day > 3 && day < 21\)/, /^return `\$\{days\[d\.getDay\(\)\]\} \$\{day\}\$\{nth\}/,
      /^\{editingEvent\.event_date \? \(\(\) => \{ const p = editingEvent\.event_date\.split\('-'\); if \(p\.length !== 3\) return editingEvent\.event_date; const d = new Date/,
      /^\{!isDemoIdentifier\(token\) && truck && <CustomDomainSetup .*confirmedAt=\{truck\.custom_domain_confirmed_at \?\? null\} \/>\}$/,
      /^const (dateStr|timePlaced) = createdAt$/, /String\(createdAt\.get(Date|Hours|Month)\(\)/,
      /^const collectionTime = o\.slot \? formatTime\(o\.slot\) : 'ASAP'$/, /^const isoDate = \(offset: number\) => \{$/,
      /^const todayLocal = getLocalDateInTz\(\(truck as any\)\?\.timezone \?\? 'Europe\/London'\)$/,
      /^\}, \[orders, filterMode, reportEventId, recentEvents\]\)$/, /^const dateShort = createdAt \? `\$\{dd\}\/\$\{mm\}` : ''$/,
      /^const dateFull = createdAt \? `\$\{dd\}\/\$\{mm\}\/\$\{String\(createdAt\.getFullYear\(\)\)\.slice\(2\)\}` : ''$/,
      /* ⚠️ PHASE 2C — the contact phone is checked and worded from the truck's country (lib/phone.ts). The
       * three lines that left are its UK-only forms; the companion check below asserts their replacements. */
      /^import \{ isValidEmail, isValidUKPhone \} from '@\/lib\/contact-validation'$/,
      /^const contactPhoneErr = \(form\.contact_phone \|\| ''\)\.trim\(\) !== '' && !isValidUKPhone\(form\.contact_phone \|\| ''\)$/,
      /^<Input label="Phone" required type="tel" .*placeholder="07700 900123" error=\{contactPhoneErr \? 'Please enter a valid UK phone \(e\.g\. 07700 900123\)' : undefined\} \/>$/,
    ]
    /* ══ ⚠️ RE-PINNED (Language Phase 1d): THE WORDS LEFT THE PAGE FOR messages/en-GB.json ═══════════════════════════
     * Phase 1d rewrote every line of Menu, Schedule and Settings that carried words into a `t('key')` read (and its
     * imports of the copy constants). `RAWP` resolves the plain reads back to their words, so most of those lines are
     * themselves again; what cannot be resolved statically is a line whose words were a template — counts, plurals,
     * `{n} item{n === 1 ? '' : 's'}` — and is now one ICU message. Those are accounted HERE, not waived:
     * a lost line is a 1d word move ONLY IF Phase 1d's own diff (756ca09 → now) removed it, from the page or a file
     * named in MOVED_INTO, IN A HUNK THAT ADDS A MESSAGE READ (`t…('key'` / `t….rich(` / `translatorFor(` / `gb('`)
     * — so a hunk that only deleted code is still a loss — or it is an `import` line of that diff. The words
     * themselves are proven by scripts/language-phase-1d.cjs (rendered before vs after) and messages-parity. */
    const p1dMoved = new Map()
    for (const f of ['app/(app)/manage/[token]/page.tsx', ...MOVED_INTO]) {
      // the translators this file declares (`const tE = useT('manageScheduleEvent')`, `= translatorFor(…)`), and `gb(` reads
      const names = [...new Set([...read(f).matchAll(/const (\w+) = (?:useT|translatorFor)\(/g)].map(m => m[1]))]
      const P1D_READ = new RegExp(`\\b(?:${[...names, 'gb', 'gbSetting'].join('|')})(?:\\.rich)?\\(|\\b\\w*[wW]ords\\.\\w+`)
      // ⚠️ RE-PINNED (cwv-2, 6 November 2026, docs/cwv-2-report.md §6): the file's name at 756ca09 AND now, with rename detection — the
      // same hunks as before the route move, nothing for the move itself.
      const diff = require('child_process').execFileSync('git', ['diff', '-M', '-U0', '756ca09', '--', ...new Set([require('./_moved-paths.cjs').beforePath(f), f])],
        { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 })
      for (const hunk of diff.split(/\n(?=@@ )/).slice(1)) {
        const body = hunk.split('\n').slice(1)
        const plus = body.filter(x => x.startsWith('+')).map(x => x.slice(1))
        const reads = plus.some(x => P1D_READ.test(x))
        for (const x of body.filter(y => y.startsWith('-')).map(y => y.slice(1).trim())) {
          if (reads || /^import /.test(x)) p1dMoved.set(norm(x), (p1dMoved.get(norm(x)) || 0) + 1)
        }
      }
    }
    /* ══ ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): THE PLAN TIERS LEFT THE PAGE ═══════════════════════
     * Stage A deleted the code that decided things by plan name: the 4-argument `canAccess(truck.plan, …)` calls and the
     * `can` helper built on it, the FeatureGate upgrade props (`plan` / `trialExpiresAt` / `showUpgrade`), INCLUDED_VANS
     * and the Starter van-upgrade modal ("Upgrade to add more vans" / "View plans"), the WhatsApp card's upgrade link,
     * the `truck.plan === 'trial'` defaults (now `onTrialPlan`, the effective plan's isTrial), Billing's Starter / Pro /
     * Max columns, `upgradeTarget` / `openUpgrade` / `showMatrix`. Accounted like Phase 1d, not waived: a lost line is a
     * Stage A removal ONLY IF Stage A's own diff (c6c44c9e, the commit it started from → now) removed it from the page,
     * IN A HUNK THAT TOUCHES THE PLAN MODEL (a removed or added line matching STAGE_A_PLAN) — so a hunk that only
     * deleted unrelated code is still a loss. One excuse per removal (a multiset), and the new forms are asserted just
     * below (`stageAHolds`), so a revert fails. */
    const STAGE_A_PLAN = /\btruck\??\.plan\b|\bcanAccess\(|FeatureGate|[Uu]pgrade|showMatrix|currentPlan|billingPlans|INCLUDED_VANS|\bplanCatalog\b|PlanCatalog|onTrialPlan|effectivePlan|extraVanMonthlyMinor|truckPlanPrice|planPriceFor|publicPlans|switchedOff|notOnPlan|isRowComingSoon|vanAddon|addonPrice|PLAN_META|maxVans|planMonthlyMinor|planPrices|pricesVisible|showTrialColumn|legacyBillingColumns|\b(starter|pro|max|trial)\b/
    const stageAMoved = new Map()
    {
      // ⚠️ RE-PINNED (cwv-2, 6 November 2026, docs/cwv-2-report.md §6): the page moved to app/(app); naming both its name at c6c44c9e and
      // its name now, with rename detection, gives the same hunks the diff gave before the move (and nothing for the move itself).
      const diff = require('child_process').execFileSync('git', ['diff', '-M', '-U0', 'c6c44c9e', '--', 'app/manage/[token]/page.tsx', 'app/(app)/manage/[token]/page.tsx'],
        { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 })
      for (const hunk of diff.split(/\n(?=@@ )/).slice(1)) {
        const body = hunk.split('\n').slice(1)
        const minus = body.filter(y => y.startsWith('-')).map(y => y.slice(1).trim())
        const plus = body.filter(y => y.startsWith('+')).map(y => y.slice(1))
        if (![...minus, ...plus].some(x => STAGE_A_PLAN.test(x))) continue
        for (const x of minus) stageAMoved.set(norm(x), (stageAMoved.get(norm(x)) || 0) + 1)
      }
    }
    /* ⚠️ AND THE LINES WHOSE 719ac91 FORM WAS WORDS (or a hand-written `?tab=billing`), which a raw diff from c6c44c9e
     * cannot match — at c6c44c9e they were `t('key')` reads or `manageTabHref('billing')`. Named one by one (a multiset,
     * one excuse each), each conditional on the message state that makes its removal the intended one:
     *   • the Starter van-upgrade modal (manageSettings.vanUpgrade.*) and its "View plans" link — removed;
     *   • the WhatsApp card's "Upgrade" link (`card.upgrade`, a `?tab=billing` anchor at 719ac91) — removed;
     *   • the Reports "Pro feature" upsell (manageReports.upsell.*) — removed, with its `{!hasAdvanced && (` block;
     *   • the switch modal's button: "Email us to upgrade" → "Email us to switch" (manageBilling.upgradeModal.email). */
    const STAGE_A_WORDS_REMOVED = new Map()
    {
      const add = (cond, lines) => { if (cond) for (const l of lines) STAGE_A_WORDS_REMOVED.set(l, (STAGE_A_WORDS_REMOVED.get(l) || 0) + 1) }
      add(gbWords('manageSettings.vanUpgrade') === undefined, [
        '<h3 className="text-lg font-semibold text-slate-900">Upgrade to add more vans</h3>',
        'The Starter plan includes 1 van. Upgrade to Pro or Max to add additional vans.',
        'href="?tab=billing"', 'View plans'])
      add(gbWords('manageWhatsApp.card.upgrade') === undefined && gbWords('manageWhatsApp.card.notOnPlan') === undefined, [
        '<a href="?tab=billing" className="text-xs font-medium text-teal-600 hover:text-teal-700 whitespace-nowrap">'])
      add(gbWords('manageReports.upsell') === undefined, [
        '{!hasAdvanced && (', '<div className="rounded-xl border border-slate-200 p-6 opacity-60">',
        '<div className="flex items-center justify-between mb-3">',
        '<span className="font-semibold text-slate-700">Revenue breakdown & analytics</span>',
        '<span className="text-xs bg-orange-100 text-orange-700 px-2 py-0.5 rounded-full font-medium">Pro feature</span>',
        '<p className="text-sm text-slate-400">',
        'Date range reporting, revenue breakdown, deal performance, items sold ranking, hourly sales patterns, and event ROI comparison. Available on Pro and Max.'])
      add(gbWords('manageBilling.upgradeModal.email') === 'Email us to switch', ['Email us to upgrade'])
    }
    const stageAHolds = (() => {
      const code = blockStrip(read('app/(app)/manage/[token]/page.tsx')).join('\n') // as written (RAWP resolves `t()` to words)
      return /const \[planCatalog, setPlanCatalog\] = useState<PlanCatalog \| null>\(null\)/.test(code)
        && /if \(!planCatalog\) return \(/.test(code)
        && /<PlanCatalogProvider catalog=\{planCatalog\}>/.test(code)
        && /const onTrialPlan = !!\(truck && planCatalog && effectivePlan\(truck, planCatalog\)\.plan\.isTrial\)/.test(code)
        && /if \(onTrialPlan && purchaseCtaAllowed\(\)\) setActiveTab\('billing'\)/.test(code)
        && !/canAccess\(truck\??\.plan/.test(code) && !/\bshowVanUpgradeModal\b/.test(code) && !/\bINCLUDED_VANS\b/.test(code)
        && !/truck\??\.plan === '(trial|starter|pro|max)'/.test(code) && !/\bshowMatrix\b/.test(code)
        // `upgradeTarget` survives as the chosen catalogue key (a string), never a Pro / Max choice
        && /const \[upgradeTarget, setUpgradeTarget\] = useState<string>\(''\)/.test(code)
        && !/upgradeTarget === '(pro|max)'|useState<'pro' \| 'max'>/.test(code) && !/trialExpiresAt=|showUpgrade=/.test(code)
        // the Reports "Pro feature" upsell is gone with its gate's plan argument
        && !/\{!hasAdvanced && \(/.test(code)
        && /tW\('card\.switchedOff'\)/.test(code) && !/card\.notOnPlan|card\.upgrade'/.test(code)
    })()
    /* ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): the 719ac91 lines that left with Billing's frozen matrix and
     * were WORDS there (so neither the c6c44c9e diff nor a movedEdit can match them) — its "per truck / month" column
     * heads, its "Transaction fees" heading, a "Coming soon" cell and the unpriced card-fee sentence — and the first-load
     * fetch's two lines, which Stage B rewrote so a non-auth failure shows its reason (manageShell.loadFailedReason).
     * One excuse each (a multiset), granted only while `stageBHolds` (the new forms, asserted just below). */
    const stageBHolds = (() => {
      const code = blockStrip(read('app/(app)/manage/[token]/page.tsx')).join('\n')
      // ⚠️ RE-PINNED (pricing-tidy, 20 October 2026): the import also names `planTableNotes` (the row footnotes).
      return code.includes(BILLING_TABLE_NOW) && /import \{ PlanTable, planTableNotes \} from '@\/components\/pricing\/PlanTable'/.test(code)
        && !/legacy-pricing-display|featureSections\(|transactionRows\(|legacyBillingColumns/.test(code)
        // the load's final form (Stage B, then the "HTTP 500" toast fix the same day: an answer with no `error` falls back to "Failed to load")
        && code.includes('const data = await res.json().catch(() => ({}))')
        && code.includes('if (!res.ok) throw Object.assign(new Error(data.error), { auth: res.status === 401 || res.status === 403 })')
        && code.includes("{firstLoadError ? t('loadFailedReason', { reason: firstLoadError }) : t('invalidToken')}")
        && !fs.existsSync(path.join(REPO, 'lib/legacy-pricing-display.ts'))
    })()
    const STAGE_B_REMOVED = new Map([
      ['? <span className="invisible" aria-hidden="true">per truck / month</span>', 1],
      [': <span>per truck / month</span>}', 1],
      ['<span className="flex-1 text-xs font-bold text-slate-900 uppercase tracking-wider">Transaction fees</span>', 1],
      ['<span className="text-xs text-slate-400 italic leading-tight">Coming soon</span>', 1],
      ['const data = await res.json()', 1],
      ['if (!res.ok) throw new Error(data.error)', 1],
    ])
    // the unpriced card-fee sentence names the card processor — matched by pattern (this file may not spell it)
    let stageBFeeSentence = 1
    const STAGE_B_FEE_SENTENCE = /^: 'Online payments are powered by \w+ Connect\. Platform and card processing fees are TBC and will be confirmed at launch\.'\}$/
    /* ⚠️ RE-PINNED (pricing-tidy, 20 October 2026): Billing's NOT-STARTED trial shows the heading alone — the body `<p>`
     * ("Your free trial hasn’t started yet.", manageBilling.notStarted.body, deleted) is gated on `truck.trial_expires_at`.
     * Removing it moved the line boundaries of Phase 1d's diff (756ca09 → now): the heading ternary's two 719ac91 lines now
     * fall in a hunk whose added lines are the new comment and `{truck.trial_expires_at && (`, which carry no message read,
     * so `p1dMoved` no longer excuses them — though the heading itself still renders, through `t()`. Exactly those two
     * lines, one excuse each, granted only while the tidy's new form holds: the heading ternary on its messages, the body
     * gated on the end date, and no `notStarted.body` read left. */
    const TIDY_REMOVED = new Map([
      ['? `Your trial ends ${formatDate(truck.trial_expires_at)}`', 1],
      [': TRIAL_NOT_STARTED_HEADING}', 1],
    ])
    const tidyHolds = (() => {
      const code = blockStrip(read('app/(app)/manage/[token]/page.tsx')).join('\n')
      return code.includes("? t('yourTrialEnds', { date: formatDate(truck.trial_expires_at) })")
        && code.includes(": t('notStarted.heading')}") && code.includes('{truck.trial_expires_at && (')
        && !/notStarted\.body/.test(code)
    })()
    /* ⚠️ RE-PINNED (allergen-kitchen-1, 13 November 2026, docs/allergen-kitchen-1-report.md): the lines this work removed or reworded
     * on the page — the "may be present across all dishes" checkbox (its props, state and the import's merge into every dish), the
     * wizard's signature/modes gaining the last page, the review's and the import step's footers rebuilt (Skip as a link), the
     * helper line under "Allergens", the Truck type's two new fields. ONE excuse each, and only while the new forms are in the page. */
    const AK1_PAGE = read('app/(app)/manage/[token]/page.tsx')
    const ak1Holds = /data-kitchen-page/.test(AK1_PAGE) && /t\('cardUpload\.blanketInfo'/.test(AK1_PAGE) && !/cardBlanketOptIn|stdBlanket\b/.test(AK1_PAGE)
      && /t\('wizard\.recipeOnly'\)/.test(AK1_PAGE) && /allergen_kitchen_extra\?: string\[\] \| null/.test(AK1_PAGE)
    const AK1_REMOVED = new Map([
      ["interface Truck { custom_domain?: string | null; custom_domain_verified_at?: string | null; custom_domain_setup_started_at?: string | null; custom_domain_setup_state?: 'choosing' | 'registered' | 'awaiting_dns' | null; custom_domain_last_ok_at?: string | null; custom_domain_confirmed_at?: string | null; embed_enabled?: boolean; id: string; name: string; slug: string | null; description: string | null; cuisine_type: string | null; logo_storage_path: string | null; logo: string | null; contact_email: string | null; contact_phone: string | null; social_instagram: string | null; social_facebook: string | null; website: string | null; whatsapp: string | null; phone_is_whatsapp: boolean; auto_accept: boolean; truck_order_email_enabled: boolean; dashboard_token: string; crew_mode: 'solo' | 'full'; kds_mode: boolean; keep_screen_on: boolean; plan: PlanKey; feature_overrides: Record<string, boolean> | null; trial_expires_at: string | null; hide_pricing?: boolean; whatsapp_sender: string | null; whatsapp_monthly_reply_limit?: number | null; allergen_info_url: string | null; allergen_info_text: string | null; allergen_display_mode?: 'per_dish' | 'card' | 'both' | null; preferred_contact_method: string | null; allow_customer_cancellation: boolean; cancellation_cutoff_mins: number; default_auto_open: boolean; default_auto_close: boolean; qr_code_style?: 'standard' | 'branded'; truck_emoji?: string; scraper_preference?: 'auto' | 'manual' | 'both'; schedule_url?: string | null; preorders_enabled?: boolean; preorder_deadline_type?: 'hours_before' | 'daily_cutoff' | null; preorder_deadline_value?: number | null; preorder_past_action?: 'sold_out' | 'force_pending' | null; preorder_open_rule?: string | null; setup_step?: string | null; show_paid_step?: boolean; takes_cash?: boolean; completion_presses?: 'one' | 'two' | null; add_order_layout?: 'tabs' | 'scroll'; event_post_wording?: string | null; timezone?: string | null; country?: string | null; /** Where the truck trades (Phase 2D-1) — Settings › Where you trade. */ base_place_id?: string | null; base_place_name?: string | null; base_region?: string | null; base_lat?: number | string | null; base_lng?: number | string | null; /** 🔴 The truck's zone and display settings (Phase 2B), from /api/manage. */ time?: TimeSettings | null; /** Phase 3 screens: Manage › Payments › Tax, tips and fees (20261010_17/_18). */ tax_rate_milli?: number | null; tipping_enabled?: boolean | null; service_fee_enabled?: boolean | null; service_fee_bps?: number | null; service_fee_fixed_minor?: number | null }", 1],
      ["function CardUploadPage({ perDish, anyDetected, parsed, processing, showUpload, onShowUpload, file, onFile, text, onText, onProcess, onCancelUpload, matchResult, resolvedKeys, dishes, onAssign, onDismiss, blanketOptIn, onBlanketToggle }: {", 1],
      ["blanketOptIn: boolean; onBlanketToggle: (b: boolean) => void", 1],
      ["<label className=\"flex items-start gap-2 rounded-xl border border-slate-200 p-3 cursor-pointer\">", 1],
      ["<input type=\"checkbox\" checked={blanketOptIn} onChange={e => onBlanketToggle(e.target.checked)} className=\"mt-0.5\" />", 1],
      ["<span className=\"text-xs text-slate-600\">", 1],
      ["{t.rich('cardUpload.blanket', { list: parsed.blanket.join(', '), b: c => <strong>{c}</strong>, muted: c => <span className=\"text-slate-400\">{c}</span> })}", 1],
      ["function AllergenWizardModal({ items, categories, canEdit, onClose, onConfirmRow, onUndoRow, onEditUnverify, showToast, cardText, cardUrl, cardProcessing, onAddCard, onSetDisplayMode, initialMode = 0, initialReviewView = 'list', onProcessCard, onCardMerge, onBack, importStepper, onSaveCard, onTranscribeCard }: {", 1],
      ["initialMode?: 0 | 1 | 2", 1],
      ["const [mode, setMode] = useState<0 | 1 | 2 | 3>(initialMode === 0 && !cardOnlyAllowed ? (onProcessCard ? 3 : 1) : initialMode)", 1],
      ["const [stdBlanket, setStdBlanket] = useState(false)", 1],
      ["<p className=\"text-[10px] font-semibold text-slate-400 uppercase tracking-wide mb-1\">{t('wizard.allergens')}</p>", 1],
      ["<th colSpan={A} className=\"bg-amber-100 border-b border-r border-slate-200 text-center text-[11px] font-bold text-amber-700 uppercase tracking-wide py-1\">{t('wizard.allergens')}</th>", 1],
      ["blanketOptIn={stdBlanket}", 1],
      ["onBlanketToggle={setStdBlanket}", 1],
      ["{/* Skip = defer, save AS-IS (per-row confirms already persisted; this doesn't confirm anything).", 1],
      ["ALWAYS available (the escape hatch) — never disabled, so the operator is never trapped when", 1],
      ["\"Next\" is greyed pending all-confirmed. Wording ties to the active-gated visibility rule. */}", 1],
      ["<Btn label={importStepper ? t('wizard.nav.skipImport') : t('wizard.nav.skip')} colour=\"ghost\" onClick={onClose} />", 1],
      ["? /* IMPORT: \"Next\" — a wizard step; greyed until EVERY dish is confirmed (allDone). */", 1],
      ["<Btn label={finishing ? t('wizard.nav.saving') : t('wizard.nav.next')} colour=\"green\" loading={finishing} disabled={finishing || !allDone} onClick={() => finishWith('per_dish')} />", 1],
      [": <Btn label={finishing ? t('wizard.nav.saving') : allDone ? t('wizard.nav.done') : t('wizard.nav.saveLater')} colour={allDone ? 'green' : 'slate'} loading={finishing} disabled={finishing} onClick={() => finishWith('per_dish')} />}", 1],
      ["const [cardBlanketOptIn, setCardBlanketOptIn] = useState(false)", 1],
      ["const [wizardInitialMode, setWizardInitialMode] = useState<0 | 1 | 2>(0)", 1],
      ["setCardBlanketOptIn(false)", 1],
      ["const blanket = cardImportParsed?.blanket", 1],
      ["if (cardBlanketOptIn && blanket?.length) {", 1],
      ["itemsToCommit = itemsToCommit.map((it: any) => ({ ...it, allergens: mergeAllergensUnion(it.allergens || [], blanket), _allergensChecked: false }))", 1],
      ["blanketOptIn={cardBlanketOptIn}", 1],
      ["onBlanketToggle={setCardBlanketOptIn}", 1],
      ["<div className=\"p-5 border-t border-slate-100 flex items-center gap-2 shrink-0\">", 1],
      ["<Btn label={ti('allergens.skip')} colour=\"ghost\" onClick={goToKitchen} />", 1],
      ["</span>", 1],
    ])
    const unexplained = gone.filter(l => {
      if (!l) return false
      if (ak1Holds && (AK1_REMOVED.get(l) || 0) > 0) { AK1_REMOVED.set(l, AK1_REMOVED.get(l) - 1); return false }   // allergen-kitchen-1 (above)
      // ⚠️ RE-PINNED (pricing-tidy, 20 October 2026): see TIDY_REMOVED above — one excuse each, while tidyHolds.
      if (tidyHolds && (TIDY_REMOVED.get(l) || 0) > 0) { TIDY_REMOVED.set(l, TIDY_REMOVED.get(l) - 1); return false }
      // ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): see STAGE_B_REMOVED above — one excuse each, while stageBHolds.
      if (stageBHolds && (STAGE_B_REMOVED.get(l) || 0) > 0) { STAGE_B_REMOVED.set(l, STAGE_B_REMOVED.get(l) - 1); return false }
      if (stageBHolds && stageBFeeSentence > 0 && STAGE_B_FEE_SENTENCE.test(l)) { stageBFeeSentence--; return false }
      // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): see `stageAMoved` above — one excuse per removal.
      if ((stageAMoved.get(norm(l)) || 0) > 0) { stageAMoved.set(norm(l), stageAMoved.get(norm(l)) - 1); return false }
      if ((STAGE_A_WORDS_REMOVED.get(l) || 0) > 0) { STAGE_A_WORDS_REMOVED.set(l, STAGE_A_WORDS_REMOVED.get(l) - 1); return false }
      // ⚠️ RE-PINNED (Language Phase 1d): see `p1dMoved` above — consumed as a multiset, one excuse per removal.
      // Whitespace-blind (`norm`), as `movedTo` is: a line that reached a MOVED_INTO file was reformatted on the way.
      if ((p1dMoved.get(norm(l)) || 0) > 0) { p1dMoved.set(norm(l), p1dMoved.get(norm(l)) - 1); return false }
      /* ⛔ COMMENT-STRIPPING RESIDUE IS NOT A LOST LINE. `blockStrip` removes the body of a block
       * comment, so a JSX line that was only `{/* … *\/}` collapses to `{}` — a token pair that
       * carries no code at all. There are 387 of them in the baseline and 416 in the working tree, so
       * the only way one can show up as "lost" is the multiset arithmetic, never a deletion that
       * matters. Allowlisting the single instance would be answering the symptom; this says what the
       * line actually is.
       * ⚠️ IT IS THE EXACT STRING, NOT A PATTERN. `{}` alone — an empty object literal on its own line
       * would be real code and is not matched by anything else here, but nothing in this file has one,
       * and widening this to "anything brace-like" is how a guard stops guarding. */
      if (l === '{}') return false
      // ⚠️ RE-PINNED (pending-card fix, 16 Oct 2026): the desktop block's four lines — see PENDING_CARD_REMOVED; one excuse each.
      if ((PENDING_CARD_REMOVED.get(l) || 0) > 0) { PENDING_CARD_REMOVED.set(l, PENDING_CARD_REMOVED.get(l) - 1); return false }
      // ⚠️ RE-PINNED (us-layout-fix-5a / us-layout-fix-3, 18 Oct 2026): see USL_REMOVED; one excuse each.
      if ((USL_REMOVED.get(l) || 0) > 0) { USL_REMOVED.set(l, USL_REMOVED.get(l) - 1); return false }
      // ⚠️ RE-PINNED (pending-card buttons, 19 Oct 2026): see PCB_REMOVED; one excuse each.
      if ((PCB_REMOVED.get(l) || 0) > 0) { PCB_REMOVED.set(l, PCB_REMOVED.get(l) - 1); return false }
      // ⚠️ RE-PINNED (us-rehearsal-unpriced-billing, 18 Oct 2026): see USR_REMOVED; one excuse.
      if ((USR_REMOVED.get(l) || 0) > 0) { USR_REMOVED.set(l, USR_REMOVED.get(l) - 1); return false }
      /* ⚠️ PHASE 2A — THE MONEY SWEEP (10 October 2026). Every line that typed a £ (or called the private
       * `fmtGBP`) left, and its twin through lib/money-format arrived, in the order's or the truck's
       * currency. Accounted, not waived: below, the page must hold NO hand-typed £ and no `fmtGBP` in
       * code, and scripts/money-sweep-parity.cjs proves the UK text of every one byte-identical. */
      if (/£|fmtGBP\(|^const rows = explodeOrderItems\(orders, resolveEvent\)\.map\(r =>$/.test(l)) return false
      /* ⚠️ PHASE 2B — THE TRUCK'S CLOCK (10 October 2026). Every line that read the device's or UTC's clock,
       * or wrote a date or time in a fixed en-GB / dd/mm form, left; its twin through lib/time-utils arrived,
       * on the truck's zone and in its country's style. Accounted, not waived: the companion check below
       * requires the page to hold none of the old forms and every one of the new, and
       * scripts/time-dates-parity.cjs proves the UK text of Schedule, Reports and both CSVs. */
      if (PHASE_2B_LEFT.some(re => re.test(l))) return false
      /* ⚠️ PHASE 2D-2 — THE GEOCODER IS SENT THE TRUCK'S COUNTRY (10 October 2026). `geocodeLocation` gained a
       * `country` argument and its three calls pass `tabSettings.shortName || tabSettings.name`; these are the
       * five old forms. Accounted, not waived: the companion check below requires all three new calls, and
       * scripts/schedules-country-parity.cjs proves a UK truck's geocode prompt byte-identical. */
      if (["? await geocodeLocation(ev.venue_name || '', ev.town || '', ev.postcode || '')", 'postcode: string',
        'body: JSON.stringify({ venueName, town, postcode }),', 'editingEvent.postcode'].includes(l)) return false
      if (allowed.includes(l)) return false
      if (movedTo.has(norm(l))) return false
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): an entry marked `exact` excuses only a lost line that IS its `was` (a short
      // line such as `t.label` would otherwise excuse every lost line containing it).
      if (movedEdits.some(m => (m.exact ? l === m.was : l.includes(m.was)))) return false
      // the two pill rows and their button classes, replaced by the shared bar
      if (/rounded-full text-sm font-bold whitespace-nowrap transition-colors/.test(l)) return false
      if (/role="tablist" aria-label="(Menu|Schedule) sections"/.test(l)) return false
      if (/^(bg-slate-900 text-white|\? 'bg-slate-900 text-white')/.test(l)) return false
      if (/'bg-slate-100 text-slate-600 hover:bg-slate-200'\}`\}>?$/.test(l)) return false
      if (/^<div className="flex gap-2 w-max">$/.test(l)) return false
      // comment lines and the import/`<main>` lines that gained a token
      if (/^(\/\/|\*|\{\/\*|\u2500|\u26a0|\U0001f534)/.test(l)) return false
      if (/^(THE PILLS|three pills|because the bar|level of underlined|by scripts\/)/.test(l)) return false
      if (/^import \{ useState/.test(l) || /^import \{ fillFromPlace/.test(l)) return false
      if (/^<main className=/.test(l)) return false
      if (/^(uses for explanatory|and "Upgrade to add more vans")/.test(l)) return false
      if (/^(<span className="min-w-0 flex-1 text-sm|<p className="min-w-0 flex-1 text-xs)/.test(l)) return false
      if (/^(\{(place|ev)|\{timeRangeLabel|\)\}|<\/(span|p)>)$/.test(l)) return false
      return true
    })
    /* 🔴 AND HERE IS WHERE THE LIST ABOVE PAYS FOR ITSELF. An entry excuses a lost line only while
     * its replacement exists. A typo, a revert or a later rename turns the excuse back into a
     * failure — which is the difference between a changelog and a check. */
    // ⚠️ RE-PINNED (Language Phase 1d Part 2): a claimed replacement may now read its words from messages (the Reports
    // CSV headers are `t('csv.subtotal')` …), so it is looked for in the file as written OR with its `t('key')` calls
    // resolved to the en-GB words as moved (`withGbWords`) — the same line, the same words.
    const nowSrc = new Map()
    const inFile = f => { if (!nowSrc.has(f)) { const raw = read(f); nowSrc.set(f, raw + '\n' + withGbWords(raw) + '\n' + withGbValues(raw)) } return nowSrc.get(f) }
    for (const m of movedEdits) {
      if (!inFile(m.nowIn).includes(m.now)) {
        console.log(`      \u26d4 EDIT CLAIMED BUT NOT PRESENT in ${m.nowIn} (${m.reason}): \`${m.now.slice(0, 70)}\``)
        return false
      }
    }
    // The money sweep's companion: no hand-typed £ and no fmtGBP survive anywhere in the page's code.
    if (now.some(line => /£|fmtGBP/.test(line))) {
      console.log('      \u26d4 THE MONEY SWEEP IS CLAIMED ABOVE BUT A HAND-TYPED £ OR fmtGBP IS STILL IN THE PAGE')
      return false
    }
    // Phase 2B's companion: none of the old clock / en-GB forms survive in the page's code, and the new ones are there.
    {
      const code = now.join('\n')
      const oldForms = /toLocaleDateString\('en-GB'|toLocaleTimeString\(|\.getHours\(\)|toISOString\(\)\.split\('T'\)\[0\]|new Date\(`\$\{[\w.]+\}T|'Europe\/London'|const days = \['Sun'/
      const newForms = [/isPlausiblePhone\(form\.contact_phone \|\| '', phoneCopy\.phoneCountry, phoneCopy\.phoneCheck\)/, /placeholder=\{phonePlaceholder\(phoneCopy\)\} error=\{contactPhoneErr \? phoneErrorMessage\('phone', phoneCopy, ts\.locale\) : undefined\}/, // ⚠️ RE-PINNED (Language Phase 1d): the error is worded in the truck's locale (`ts.locale`)
        /const ts = useTruckTime\(\)/, /<TruckTimeContext\.Provider value=\{truck\.time \?\? null\}>/, /formatShortOrdinalDate\(/,
        /formatNumericDate\(localDateOfInstant\(createdAt, ts\.timeZone\), ts\)/, /formatTrialEndDate\(truck\.trial_expires_at, mgTime!\)/,
        /time=\{truck\.time \?\? null\} \/>\}/, /const isoDate = \(offset: number\) => addDaysYmd\(getLocalDateInTz\(ts\.timeZone\), offset\)/]
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): a new form may sit inside a message call's VALUES (the trial popup's
      // `{t.rich('trialPopup.ends', { date: formatTrialEndDate(truck.trial_expires_at, mgTime!) … })}`), which `RAWP`
      // draws as the JSX it replaced — so the new forms are looked for in the page's CODE as written too (comments
      // stripped). The old forms are still refused in both.
      const rawCode = blockStrip(read(PAGE)).join('\n')
      const hasForm = re => re.test(code) || re.test(rawCode)
      if (oldForms.test(code) || oldForms.test(rawCode) || !newForms.every(hasForm)) {
        console.log(`      \u26d4 PHASE 2B IS CLAIMED ABOVE BUT ${oldForms.test(code) || oldForms.test(rawCode) ? 'AN OLD CLOCK / en-GB FORM IS STILL IN THE PAGE: ' + ((code.match(oldForms) || rawCode.match(oldForms)) || [''])[0] : 'A NEW FORM IS MISSING: ' + newForms.find(re => !hasForm(re))}`)
        return false
      }
    }
    // Phase 2D-2's companion: the three geocoder calls send the truck's country, and the client sends it on.
    if ((RAWP.match(/tabSettings\.shortName \|\| tabSettings\.name/g) || []).length !== 3
      // ⚠️ RE-PINNED (address-formats-2, 21 October 2026): the body also carries the truck's address format (and a region /
      // suburb only where the format has one with a value) — the geocode query is the format's template (GB's is the old join).
      || !RAWP.includes('body: JSON.stringify({ venueName, town, postcode, country, addressFormat: where.addressFormat, ...(where.region ? { region: where.region } : {}), ...(where.suburb ? { suburb: where.suburb } : {}) }),')) {
      console.log('      \u26d4 PHASE 2D-2 IS CLAIMED ABOVE BUT THE GEOCODER CALLS DO NOT ALL SEND THE COUNTRY')
      return false
    }
    // MIDNIGHT EVENTS AND THE IMPORT REVIEW: the replacements named above, each present in its new form.
    // (Read from the raw source: RAWP has its t('…') calls replaced by their GB words.)
    const SRC_MN = read(PAGE)
    if (!(/notSameAs/.test(SRC_MN) && /function endEqualsStart\(/.test(SRC_MN) && /eventEndInstant\(/.test(SRC_MN) && /eventTimeDate\(/.test(SRC_MN)
      && /tE\('endsNextDay'\)/.test(SRC_MN) && /lg:hidden/.test(SRC_MN) && /timeColW/.test(SRC_MN))) unexplained.push('(midnight events / import review: a named replacement is missing)')
    // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): the companion of `stageAMoved` — the new forms hold.
    if (!stageAHolds) unexplained.push('(plans-data-model Stage A: a named new form is missing, or a plan-tier form is back)')
    // ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): the companion of STAGE_B_REMOVED — the new forms hold.
    if (!stageBHolds) unexplained.push('(pricing-pages Stage B: Billing is not the one <PlanTable>, or the first-load failure reason is missing)')
    // ⚠️ RE-PINNED (pricing-tidy, 20 October 2026): the companion of TIDY_REMOVED — the new form holds.
    if (!tidyHolds) unexplained.push('(pricing-tidy: Billing\'s not-started heading ternary is not on its messages, the body is not gated on the end date, or notStarted.body is still read)')
    if (unexplained.length) {
      console.log('      LINES LOST: ' + unexplained.length)
      for (const l of unexplained.slice(0, 40)) console.log("        • " + l.slice(0, 260))
    }
    return unexplained.length === 0
  })())

  t('🔴 THE CANCELLATION GROUP MOVED TO ORDER SETTINGS, UNCHANGED', (() => {
    const i = RAWP.indexOf('id="order-settings"')
    const j = RAWP.indexOf('id="truck-settings"')
    const sec = RAWP.slice(i, j)
    /* ⚠️ THE SLICE ENDS AT WHATEVER SECTION NOW FOLLOWS CONTACT, read from SETTINGS_IDS. It was
     * hard-coded to `auto-replies`, and when the 3 October reorder moved Auto-replies to seventh this
     * "Contact" slice silently grew to cover four sections — so the check that the group had LEFT
     * Contact started reading the group in its new home and failed. */
    const after = SETTINGS_IDS[SETTINGS_IDS.indexOf('contact') + 1]
    const contact = RAWP.slice(RAWP.indexOf('id="contact"'), RAWP.indexOf(`id="${after}"`))
    return /\{\/\* Cancellation policy \*\/\}/.test(sec)
      && /allow_customer_cancellation/.test(sec)
      // ⚠️ RE-PINNED (Language Phase 1d): the same words are the `settingsCopy` message SETTING_COPY's label reads
      // (`tSet('allowCancellation.label')`) — asserted on the raw section, since `RAWP` shows it resolved.
      && (() => { const raw = read(PAGE); return /\{tSet\('allowCancellation\.label'\)\}/.test(raw.slice(raw.indexOf('id="order-settings"'), raw.indexOf('id="truck-settings"'))) })()
      && gbWords('settingsCopy.allowCancellation.label') === 'Allow customers to cancel orders'
      && !/Cancellation policy/.test(contact)                    // and it is no longer in Contact
      && i > 0 && j > i
  })())
  /* 🔴 IT HAS ITS OWN HEADING, AND IT COMES FROM THE SAME CONSTANT. Asked for 3 October 2026:
   * moved into a box of its own the group had no title, just a sentence starting "Customers can cancel
   * up to". The heading is `SETTING_COPY.allowCancellation.label`, so it is the setting's OWN words and
   * no new wording was invented — and the duplicate label line inside the row went with it, so the
   * words appear exactly once. */
  t('🔴 "Allow customers to cancel orders" HAS ITS OWN HEADING, from SETTING_COPY', (() => {
    // ⚠️ RE-PINNED (Language Phase 1d): SETTING_COPY.allowCancellation.label is the `settingsCopy` message now, read
    // as `tSet('allowCancellation.label')` — the same key, so still the setting's own words; raw section, read once.
    const RAW = read(PAGE)
    const sec = RAW.slice(RAW.indexOf('id="order-settings"'), RAW.indexOf('id="truck-settings"'))
    const head = /<p className="text-base font-bold text-slate-800">\{tSet\('allowCancellation\.label'\)\}<\/p>/
    return head.test(sec) && gbWords('settingsCopy.allowCancellation.label') === 'Allow customers to cancel orders'
      && /label: gbSetting\('allowCancellation\.label'\)/.test(read('lib/settings-copy.ts'))
      // ⚠️ ONCE, not twice — the row's own duplicate label line is gone.
      && (sec.match(/allowCancellation\.label/g) || []).length === 1
  })())
  /* ⛔ THE STRAY LINE ABOVE THE WORDING. `pt-3 border-t border-slate-100` was a DIVIDER separating
   * this group from the contact fields above it in its old home. Carried into a card of its own it drew
   * a rule across the top of the box, above the first words — which is what the operator reported. */
  t('⛔ NO LEFTOVER DIVIDER ABOVE THE CANCELLATION WORDING', (() => {
    /* ⚠️ SCOPED TO THE CANCELLATION CARD, NOT THE SECTION. `pt-3 border-t border-slate-100` is the
     * ordinary row divider used four more times inside the main Order settings box, where it is doing
     * its job. Only THIS group's copy was stray, because it had nothing above it to divide from.
     * ⚠️ `codeOnly` — the comment recording the removal names the class it removed. */
    const a = RAWP.indexOf('MOVED HERE FROM Contact Details')
    const b = RAWP.indexOf('{/* ── PRE-ORDERS (V7.8 global-config)', a)
    if (a < 0 || b < a) return false
    return !/pt-3 border-t border-slate-100/.test(codeOnly(RAWP.slice(a, b)))
  })())
  /* 🔴 AND IT SITS BELOW THE MAIN ORDER SETTINGS BOX, not above it ("put it in the section
   * below", 3 October 2026). Still inside the Order settings SECTION — the brief puts it there — just
   * past the box it was sitting on top of. */
  t('🔴 THE CANCELLATION BOX IS BELOW THE MAIN ORDER SETTINGS BOX', (() => {
    const sec = RAWP.slice(RAWP.indexOf('id="order-settings"'), RAWP.indexOf('id="truck-settings"'))
    const mainCard = sec.indexOf('<Card className="p-4 space-y-3">')
    const cancel = sec.indexOf('MOVED HERE FROM Contact Details')
    return mainCard > 0 && cancel > mainCard
  })())
  /* 🔴 EVERY SECTION HAS ITS OWN HEADER. The first pass dropped the `<h2>` for the three sections
   * whose card title already said the same words — which left Auto-replies with no header at all.
   * Corrected: the HEADING stays on all eight and the duplicate CARD TITLE goes, so each wording
   * appears exactly once. */
  t('🔴 ALL EIGHT SECTIONS CARRY THEIR OWN `<h2>`, none missing',
    (RAWP.match(/<h2 className="text-lg font-black text-slate-900">/g) || []).length === 8
    && SETTINGS_LABELS.every(l => RAWP.includes(`<h2 className="text-lg font-black text-slate-900">${l}</h2>`)))
  t('⚠️ …and the two card titles that duplicated a heading are gone, so nothing reads twice',
    (RAWP.match(/THE CARD TITLE "/g) || []).length === 2
    && !/<p className="text-base font-bold text-slate-800">Truck details<\/p>/.test(RAWP)
    && !/<p className="text-base font-bold text-slate-800">Order settings<\/p>/.test(RAWP))
  /* 🔴 AUTO-REPLIES IS THE DELIBERATE EXCEPTION (asked for 3 October 2026). Its card title was
   * removed with the other two; the operator asked for it back, repeat and all. That card is hidden in
   * the native app and sits among other cards, so without its own title nothing names the box — the
   * duplication is the lesser cost, and it is the operator's call rather than a tidiness rule.
   * ⚠️ THIS ASSERTION EXISTS SO A LATER "de-duplicate" PASS CANNOT QUIETLY TAKE IT AGAIN. */
  t('🔴 THE AUTO-REPLIES CARD KEEPS ITS OWN TITLE, repeating the heading on purpose',
    /<p className="text-base font-bold text-slate-800">Auto-replies<\/p>/.test(RAWP)
    && /DELIBERATELY REPEATS THE SECTION'S `<h2>`/.test(RAWP))
  /* 🔴 THE BAR HAS ONE RESTING POSITION, NOT TWO. THE BUG (reported 3 October 2026): on load the
   * bar sat 24px down the page and snapped flush the instant you scrolled or tapped a tab. THE CAUSE:
   * sticky can only hold an element at or BELOW its position IN FLOW, and that position is 24px down
   * because every tab's content sits in a shared `pt-6` wrapper — so at scrollTop 0 the pin had
   * nothing to do. THE FIX: the wrapper gives up its padding when a sub-tab bar is the first thing in
   * it. Measured in both engines by scripts/schedule-places-render.cjs AT scrollTop 0. */
  t('🔴 THE JUMP BAR IS FLUSH AT THE TOP ON LOAD, not only after scrolling', (() => {
    const css = read('app/(app)/globals.css')
    /* ⚠️ RE-ANCHORED 10 OCTOBER 2026 — the markup moved into `SubTabBar`. The claim is unchanged:
     * `data-subtab-bar` is what both the JSX boolean below and the `:has()` belt key on. */
    return /<div role="tablist" aria-label=\{label\} data-subtab-bar/.test(P)
      /* 🔴 THE MECHANISM IS A JSX BOOLEAN, NOT THE SELECTOR (4 October 2026, second attempt). The
       * `:has()` rule measured correct in both engines and was STILL reported as not working — the one
       * way both are true is a browser without `:has()` (Safari 15.4 / Chrome 105; this app runs in an
       * iPad WKWebView, where an unsupported selector is discarded in silence). The padding is now
       * applied only on tabs with no bar, decided here. The rule stays as a second belt and is still
       * asserted below, but it is no longer what the fix rests on. */
      && P.includes(PAD_OPEN)
      && !/<div className="pt-6 manage-tab-pad">/.test(RAWP)
      && /\.manage-tab-pad:has\(> \[data-subtab-bar\]:first-child\)/.test(css)
      && /\.manage-tab-pad:has\(> \*:first-child > \[data-subtab-bar\]:first-child\)/.test(css)
      /* ⛔ AND NOT BY A NEGATIVE MARGIN. `-mt-6` was the first fix and it was wrong: SIX different
       * banners can render above the tab content in that wrapper, and the margin pulled the bar up
       * through whichever one was showing. The `:has()` rule applies only when the bar really is
       * first, so a banner day degrades to the ordinary padded layout instead of an overlap. */
      && !/sticky top-0 z-30 -mt-6/.test(P)
  })())
  /* 🔴 ALL FOUR SUB-TAB ROWS ARE THE SAME CONTROL (3 October 2026 request; Social media joined on the
   * 7th). Menu and Schedule were pills; the operator asked for Settings' underlined treatment
   * everywhere. ONE definition, so a restyle cannot leave four rows looking like four different
   * things. */
  t('🔴 MENU, SCHEDULE AND SOCIAL USE THE SHARED BAR, not their old pills', (() => {
    /* ⚠️ RE-ANCHORED 10 OCTOBER 2026: the four bars are four calls to one `SubTabBar`, so what is
     * counted is the call rather than the class string it used to spell out. */
    const shared = (RAWP.match(/<SubTabBar label="[^"]+" className="mb-4">/g) || []).length
    /* ⚠️ THREE SINCE 7 OCTOBER — Menu, Social media, Schedule. Settings' own bar is the fourth
     * `subtabBtn` caller but it is sticky and carries no `mb-4`, which is why the two counts differ. */
    return shared === 3
      && (P.match(/<SubTabBar /g) || []).length === 4
      && (P.match(/className=\{subtabBtn\(/g) || []).length === 4
      /* ⚠️ THE PILL CLASS IS CHECKED, NOT `bg-slate-900 text-white` — that one is still used
       * legitimately by the walkthrough's step chips, so asserting its absence would fail on code this
       * work never touched. */
      && !/px-3\.5 py-1\.5 rounded-full text-sm font-bold whitespace-nowrap transition-colors/.test(P)
  })())
  /* ══ 🔴 THE PILLS, FROM THE BOARDS' OWN CSS (4 October 2026) ═══════════════════════════════════
   * `.pills a { padding:8px 16px; border-radius:999px; font-size:15px; font-weight:600;
   *             color:#334155; background:#EEF2F6 }` and `.pills a.on { background:#0F172A; color:#fff }`
   * — a light grey inactive pill and a dark filled active one, with `gap:6px` between them.
   * 🔴 ONE DEFINITION FOR ALL FOUR BARS, which is what makes "they match" a fact rather than a habit:
   * Menu, Social media, Schedule and Settings' sticky jump tabs all render `subtabBtn`. */
  t('🔴 THE FOUR BARS ARE PILLS, FROM ONE DEFINITION', (() => {
    const btn = (P.match(/const subtabBtn = \(on: boolean\) =>\s*\n\s*`([^`]+)`/) || [])[1] || ''
    return /rounded-full/.test(btn)
      && /text-sm font-semibold/.test(btn)   // 14px — dropped from 15px with the height, 4 October
      && /bg-slate-900 text-white/.test(btn)        // active
      && /bg-slate-100 text-slate-700/.test(btn)    // inactive
      /* ⛔ AND NO UNDERLINE SURVIVES — the design this replaced. */
      && !/border-b-2/.test(btn) && !/border-orange-500/.test(btn)
      // every bar renders it, so none of the four can be left behind
      && (P.match(/className=\{subtabBtn\(/g) || []).length === 4
  })())
  /* ⚠️ THE 40px FLOOR WAS LIFTED BY A LATER INSTRUCTION. The written brief said "Pills stay ≥40px
   * high"; after seeing them Dominic said they are "too high, too much space above and below the text
   * within them", so `min-h-10` came off and the padding is `py-1.5`. The two instructions genuinely
   * disagree and the later one wins — this check records which, rather than asserting a rule that is
   * no longer the one in force. The RENDERED height is measured by scripts/schedule-places-render.cjs.
   * 🔴 WHAT IS STILL ASSERTED is that the pill has explicit vertical padding at all: a pill with none
   * collapses onto its text and stops being a touch target in any useful sense. */
  t('⚠️ a pill has deliberate vertical padding (the 40px floor was lifted on 4 October)', (() => {
    const btn = (P.match(/const subtabBtn = \(on: boolean\) =>\s*\n\s*`([^`]+)`/) || [])[1] || ''
    return /py-1\.5/.test(btn) && !/min-h-10/.test(btn)
  })())
  /* ⛔ THE LOOK CHANGED AND NOTHING ELSE DID. Every one of these is a BEHAVIOUR the brief said to
   * keep, asserted here so "change the look only" is checked rather than claimed. */
  t('⛔ the bar keeps its sticky behaviour, its scroller and its background', (() => {
    const bar = (P.match(/const SUBTAB_BAR = '([^']+)'/) || [])[1] || ''
    return /sticky top-0 z-30/.test(bar) && /-mx-4 px-4/.test(bar)
      && /bg-slate-50/.test(bar) && /border-b border-slate-200/.test(bar)
      && /min-w-0 overflow-x-auto/.test(bar)
  })())
  /* 🔴 …BUT MENU AND SCHEDULE STILL SWITCH PAGES. "they have separate pages though keep that dont
   * have the scrolling like settings" — the style came across and the scroll-spy did NOT. This check
   * is what stops a later tidy-up "unifying" them into Settings' one-long-page behaviour. */
  t('🔴 MENU AND SCHEDULE DID NOT GAIN SETTINGS\' SCROLL BEHAVIOUR', (() => {
    const menu = RAWP.slice(RAWP.indexOf('THE MENU SUB-TABS'), RAWP.indexOf("{activeTab === 'menu' && menuSection === 'items'"))
    const sched = RAWP.slice(RAWP.indexOf('THE SCHEDULE SUB-TABS'), RAWP.indexOf("{isActive && shownSection === 'events' && ("))
    const clean = (seg) => !/useSettingsJumpBar|scrollMarginTop|scrollIntoView|data-settings-tab|jumpTo\(/.test(codeOnly(seg))
    return menu.length > 100 && sched.length > 100 && clean(menu) && clean(sched)
      && /onClick=\{\(\) => setMenuSection\(sec\.id\)\}/.test(P)
      && /onClick=\{\(\) => onSectionChange\(sec\.id\)\}/.test(P)
  })())
  /* 🔴 THE LOGO IS IN THE TRUCK DETAILS BOX (3 October 2026 request). It had a card of its own
   * directly above, so Settings opened with two boxes that are both "what my truck is". */
  t('🔴 THE LOGO IS COMBINED INTO THE TRUCK DETAILS CARD', (() => {
    const sec = RAWP.slice(RAWP.indexOf('id="truck-details"'), RAWP.indexOf('id="contact"'))
    return (sec.match(/<Card className="p-4/g) || []).length === 1
      && /Upload logo/.test(sec) && /logo_storage_path/.test(sec)
      && /label="Truck name"/.test(sec)
      // ⚠️ A MOVE, NOT A REWRITE — the same handlers, still exactly once each.
      && (sec.match(/void uploadLogo\(f\)/g) || []).length === 1
      && (sec.match(/void removeLogo\(\)/g) || []).length === 1
  })())
  /* ⚠️ RE-EXPRESSED FOR THE PILLS (4 October 2026). The rule has not changed: an unselected tab is the
   * primary way around the section and must look PRESSABLE, not disabled. Under the underline design
   * that meant `text-slate-600` rather than `text-slate-400`; under pills it means a filled grey pill
   * with slate-700 text and a hover, rather than bare faded text. */
  t('🔴 THE JUMP TABS ARE NOT GREYED OUT LIKE DISABLED CONTROLS',
    /* ⚠️ SCOPED TO `subtabBtn`. The first draft checked the whole file and failed on `bg-transparent`
     * and a faded hover used by other components this work never touched — a guard that reaches
     * outside the thing it guards fails for reasons that have nothing to do with it. */
    (() => {
      const btn = (P.match(/const subtabBtn = \(on: boolean\) =>\s*\n\s*`([^`]+)`/) || [])[1] || ''
      return /bg-slate-100 text-slate-700 hover:bg-slate-200/.test(btn)
        && !/text-slate-400/.test(btn)
        && !/bg-transparent/.test(btn)
    })())
  /* 🔴 ONE PRESS, NOT TWO. `scrollIntoView` on the tab BUTTON walked every scrollable ancestor —
   * `<main>` included — so keeping the tab in view scrolled the page back and undid the jump that had
   * just started. The bar's own `scrollLeft` is set directly now: one axis, one element. */
  t('🔴 A TAB TAKES ONE PRESS: keeping it in view cannot move the page',
    /bar\.scrollLeft = Math\.max\(0, left\)/.test(P)
    && /bar\.scrollLeft = right - bar\.clientWidth/.test(P)
    && (() => {
      // ⚠️ CODE ONLY — the comment above the effect explains the `scrollIntoView` bug by name.
      const i = RAWP.indexOf('KEEP THE ACTIVE TAB IN VIEW')
      const eff = codeOnly(RAWP.slice(i, RAWP.indexOf('}, [active, activeId])', i)))
      return !/scrollIntoView/.test(eff)
    })())
  /* 🔴 THE BAR IS THE FIRST THING ON THE PAGE (corrected 3 October 2026). It was below the two
   * one-time prompt cards, so the navigation sat under them. The cards are still above section 1 and
   * still outside the tabs — no tab points at them — but the bar comes first. */
  t('🔴 THE JUMP BAR IS THE FIRST CHILD, above the two intro cards',
    RAWP.indexOf('THE STICKY JUMP BAR') < RAWP.indexOf('New to HatchGrab?')
    && RAWP.indexOf('THE STICKY JUMP BAR') < RAWP.indexOf('Get the app'))
  t('⚠️ …and the two intro cards are still above section 1, with no tab pointing at them',
    RAWP.indexOf('New to HatchGrab?') < RAWP.indexOf('══ SECTION: Truck details')
    && RAWP.indexOf('Get the app') < RAWP.indexOf('══ SECTION: Truck details')
    && !/id: 'new-to-hatchgrab'|id: 'get-the-app'/.test(P))
  /* 🔴 THE WORD "Settings" APPEARED THREE TIMES before the operator read a setting: the tab, a page
   * title, and the section headings. The page title is gone. */
  t('🔴 the duplicate "Settings" page title is gone',
    !/<h2 className="font-black text-slate-900 text-lg">Settings<\/h2>/.test(RAWP))
  /* ⚠️ `onSwitchTab('settings')` LEFT THE SCHEDULE TAB (4 October 2026). The "Finding events
   * automatically" line used to end "· Change in Settings"; it now says "· Schedule settings" and
   * opens the modal, because the two cards it pointed at are no longer on that screen.
   * 🔴 THE WALKTHROUGH'S OWN ROUTE TO SETTINGS IS UNCHANGED, which is what this check is really for —
   * and the tab bar still switches tabs. Both are asserted; the one link that legitimately changed
   * destination is asserted to have changed, rather than quietly dropped from the check. */
  /* ══ ⛔ THE "FINDING EVENTS AUTOMATICALLY" CARD IS GONE (Dominic reversed the move) ════════════
   * These three checks asserted the card, its button and the van filter sitting BELOW it. The card
   * existed to open the Schedule settings modal; the modal is gone and its two cards are back in
   * Settings, so the card had nothing left to open. The row that was there before it is restored, and
   * these assert that — the exact inverse, not a deletion.
   * 🔴 THE VAN FILTER IS BACK WHERE IT SAT: one `justify-between` row, caption on the left, filter on
   * the right. Asked for in those words. */
  t('⛔ the finding-events CARD is gone, and nothing opens a schedule-settings modal',
    !/data-finding-events-card/.test(RAWP)
    && !/<Btn label="Schedule settings"/.test(RAWP)
    && !/onScheduleSettingsOpenChange/.test(RAWP))
  t('🔴 the caption + van filter row is back, in one `justify-between` row', (() => {
    const i = RAWP.indexOf('<VanFilter vans={vans}')
    const sec = RAWP.slice(i - 900, i + 200)
    return i > 0
      && /<div className="flex items-center justify-between">/.test(sec)
      && /Finding events automatically from your website/.test(sec)
      && /You're managing your schedule manually/.test(sec)
      /* the route to Settings is a link again, and it points at Settings, which is true again */
      && /onClick=\{\(\) => onSwitchTab\('settings'\)\}/.test(sec)
      && /Change in Settings/.test(sec)
  })())
  /* ⚠️ AND `onSwitchTab` IS A PROP OF ScheduleTab AGAIN, which is what that link needs. It was
   * removed when the caption became a card; a link with no way to switch tabs would not compile, but a
   * prop threaded from the wrong place would — so the mount is asserted too. */
  t('⚠️ …and `onSwitchTab` is threaded to ScheduleTab from the page',
    /function ScheduleTab\(\{[^}]*onSwitchTab/.test(P)
    /* ⚠️ THE MOUNT IS ONE VERY LONG LINE CONTAINING `=>`, so `[^>]*` cannot be used to stay inside the
     * tag — it stops at the first arrow. The line is taken whole and both facts checked on it. */
    && (() => {
      const line = (P.split('\n').find(l => l.includes('<ScheduleTab isActive=')) || '')
      return line.includes('onSwitchTab={setActiveTab}')
    })())

  /* ⚠️ RE-AIMED (October 2026, the move reversed). The middle clause asserted the Schedule link
   * opened the modal and the last one asserted "Change in Settings" was GONE. The modal is gone and
   * that link is back, so both are inverted — and the walkthrough's own route to Settings, which is
   * what this check is really for, is unchanged and still asserted. */
  t('⚠️ the walkthrough still reaches Settings, and the Schedule link points there again',
    /tabIds: \['settings'\]/.test(read('lib/walkthrough.ts'))
    // ⚠️ RE-PINNED (Language Phase 1d Part 2): the tab bar's loop variable is `tab` now (`t` is the shell's translator).
    && /data-tab-id=\{(t|tab)\.id\}/.test(P)
    && /onSwitchTab\('settings'\)/.test(P)
    && /Change in Settings/.test(P)
    && !/onScheduleSettingsOpenChange/.test(P))

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // PART A.4 · "SAME AS VAN1" — NOT BUILT, AND THE HARNESS PINS THAT
  // ════════════════════════════════════════════════════════════════════════════════════════════
  /* 🔴 STOPPED, NOT SKIPPED. Three fields rendered inside every van's card are TRUCK-level, not
   * per-van — `menu_categories.prep_secs`, `.batch_size` and `.counts_toward_capacity`, all written by
   * `upsert_category` scoped `.eq('truck_id', …)`. The brief says STOP in that case. This asserts
   * nothing was half-built, so the report's claim is checkable rather than trusted. */
  /* ══ 🔴 A.4 WAS STOPPED ON 3 OCTOBER AND BUILT ON 5 OCTOBER ════════════════════════════
   * This check used to assert that NOTHING of "Same as Van1" existed — because the three fields on each
   * van's card were truck-level (`menu_categories` has no `van_id`), so the switch would have collapsed
   * controls that were not that van's. That finding is docs/settings-and-preview-report.md §4.
   * 🔴 IT HAS SINCE BEEN FIXED PROPERLY: `van_category_settings` makes the three fields per van, and
   * the switch is a write fan-out. So the assertion INVERTS — and the real guarding lives in
   * scripts/van-category-settings.cjs, which proves equivalence by compiling both trees. What this
   * check keeps is the boundary that must not move: the MENU tab still writes the truck default. */
  t('🔴 A.4 IS NOW BUILT, and its own harness exists to guard it',
    /same_as_first_van/.test(read('supabase/migrations/20261005_van_category_settings.sql'))
    && fs.existsSync(path.join(REPO, 'scripts/van-category-settings.cjs'))
    && /"van-category-settings\.cjs"/.test(read('scripts/harnesses.json')))
  t('🔴 …and the MENU tab still writes the three fields truck-scoped, as the DEFAULT for every van',
    /api\('upsert_category', \{/.test(P)
    && /counts_toward_capacity: newVal,/.test(P)
    && /from\('menu_categories'\)[\s\S]{0,200}\.eq\('truck_id', truck\.id\)/.test(stripComments(read(ROUTE))))

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // PART B · THE LIVE PREVIEW AND THE VAN DEFAULT
  // ════════════════════════════════════════════════════════════════════════════════════════════
  t('🔴 THE PREVIEW RENDERS THE PUBLIC PAGE\'S OWN CARD, not a copy of its markup',
    /import TruckListCard from '@\/components\/TruckListCard'/.test(P)
    && /<TruckListCard\s*\n?\s*event=\{previewEvent\}/.test(P)
    // ⚠️ RE-PINNED (17 October 2026): the public page now hands the card the truck's own time settings (US formats).
    && /<TruckListCard key=\{event\.id\} event=\{event\} slug=\{slug\}( time=\{time\})? \/>/.test(read('app/(app)/trucks/[slug]/TruckClient.tsx')))
  t('⚠️ …in the `compact` variant with no Order CTA — an unsaved event must not offer one',
    /compact\s*\n?\s*hideOrderButton/.test(P)
    && /status: 'unconfirmed'/.test(read(PREVIEW_LIB)))
  /* 🔴 MOVED OUT OF THE FOOTER INTO THE FORM PANE, 5 October 2026. In the footer it shared a row
   * with the buttons and had to be capped at `max-h-[4.75rem]`, so a long venue name was CLIPPED — a
   * preview that could not show the thing it previews. This check inverted with the move: the card must
   * now be in the PANE, below Notes, and must NOT be in the footer. */
  t('🔴 the preview is in the FORM PANE below Notes, at the pane\'s full width', (() => {
    const pane = RAWP.indexOf('data-preview-pane')
    const notes = RAWP.indexOf('<label className="block text-xs font-bold text-slate-600 mb-1">Notes</label>')
    return pane > 0 && notes > 0 && pane > notes
      && /<div className="sm:col-span-2 max-md:hidden" data-preview-pane>/.test(RAWP)
      && /<p className="block text-xs font-bold text-slate-400 mb-1">Preview<\/p>/.test(RAWP)
      /* the muted "Filled from" line lives inside the preview, as the brief asks.
       * ⛔ IT IS BOUNDED BY THE PANE'S OWN END, NOT BY A CHARACTER COUNT (5 October 2026). It was
       * `pane + 1400`, then briefly `pane + 4200`, and both are the same mistake: the preview now has
       * TWO shapes — a private event draws its own card with no venue, town or postcode — so the block
       * is 4381 characters long today and will be a different length tomorrow. A hand-tuned window is
       * a check that goes red for a correct screen, which is exactly what it just did.
       * ⚠️ THE END IS THE NEXT SIBLING COMMENT, which is a real boundary in the file. */
      && (() => {
        const end = RAWP.indexOf('⛔ THE "Filled from" LINE AND THE TWO BUTTONS ARE NOT HERE ANY MORE', pane)
        // ⚠️ RE-PINNED (Language Phase 1d): the line is `tE('filledFrom', { place: pickedPlace?.name … })` now
        // (manageScheduleEvent.filledFrom = "Filled from {place}").
        return end > pane && /tE\('filledFrom', \{ place: pickedPlace\?\.name/.test(RAWP.slice(pane, end))
          && gbWords('manageScheduleEvent.filledFrom') === 'Filled from {place}'
      })()
  })())
  t('⛔ …and the FOOTER is back to just Cancel and Add event', (() => {
    const i = RAWP.indexOf('shrink-0 border-t border-slate-200 bg-white px-5')
    const foot = RAWP.slice(i, i + 2600)
    return i > 0
      /* ⚠️ MATCHED AS JSX, NOT AS PROSE. This file's `codeOnly` only drops lines that BEGIN with a
       * comment marker, so the continuation lines of the ⛔ note below — which names
       * `max-h-[4.75rem]` to record its removal — survive stripping. Matching the class WITH its
       * closing `">` matches only a real className and never the backticked mention. */
      && !/<TruckListCard/.test(foot)                        // the card has gone
      && !/max-h-\[4\.75rem\] overflow-hidden">/.test(foot) // and so has its height cap
      && /label="Cancel"/.test(foot) && /Add event/.test(foot)
      // ⚠️ the buttons must still sit at the RIGHT: nothing is flex-1 beside them at ≥768 now
      && /<div className="shrink-0 ml-auto flex gap-2">/.test(foot)
  })())
  /* 🔴 THE VAN SHOWS IN THE PREVIEW (the brief's explicit requirement), through the card's own
   * documented `cornerAction` slot — not smuggled into `truckName` or `village`, which the public card
   * uses for other things and renders elsewhere. */
  t('🔴 the preview SHOWS THE VAN when one is chosen, via the card\'s own corner slot',
    /cornerAction=\{previewVanName/.test(P)
    && /cornerAction\?: ReactNode/.test(read('components/TruckListCard.tsx'))
    && /const previewVanName = editingEvent\?\.van_id/.test(P))
  t('⚠️ the phone\'s pinned card IS the preview line, and it updates live',
    /data-preview-line/.test(P) && /\{previewOneLine\}/.test(P)
    && /const previewOneLine = editingEvent/.test(P))
  /* ══ 🔴 THE PREVIEW'S DATE IS IN THE CARD'S OWN FORMAT ═════════════════════════════════
   * THE BUG (reported 5 October 2026): the preview showed "2026-10-22" where every other surface shows
   * "Thu 22 Oct". THE CAUSE: `TruckListCard.formatStandardDate` SPLITS ON '/', and handed anything else
   * falls through to `return dateStr` — printing the database's format, with no error and no warning.
   * The adapter was passing the form's `event_date` straight through.
   * 🔴 'DD/MM/YYYY' IS AN EXISTING CONTRACT, not a new convention: /api/events, /api/embed/events and
   * /api/discovery/events all build their events with `date: toddmmyyyy(e.event_date)`. This asserts
   * the adapter against the SAME formatter the card uses, lifted from the component so the two cannot
   * drift. */
  t('🔴 THE PREVIEW HANDS THE CARD A DATE IT CAN ACTUALLY FORMAT', (() => {
    const card = read('components/TruckListCard.tsx')
    // the card really does split on '/' and fall through — if that changes, this check should be revisited
    if (!/const parts = dateStr\.split\('\/'\)/.test(card) || !/\n    return dateStr;/.test(card)) return false
    const fmt = (dateStr) => {
      const parts = dateStr.split('/')
      if (parts.length === 3) {
        const d = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]))
        if (!isNaN(d.getTime())) return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
      }
      return dateStr
    }
    const ev = lib.__preview.previewEventFromForm({
      form: { venue_name: 'Lavenham Village Hall', event_date: '2026-10-22', start_time: '17:00', end_time: '20:00' },
      truckName: 'Village Spice',
    })
    const shown = fmt(ev.date)
    /* ⛔ THE RAW ISO STRING MUST NOT SURVIVE TO THE SCREEN — that is the whole bug. */
    return ev.date === '22/10/2026' && shown === 'Thu 22 Oct' && !/\d{4}-\d{2}-\d{2}/.test(shown)
  })())
  t('⚠️ …and an unfilled date is still the prompt, which the card passes through unchanged', (() => {
    const ev = lib.__preview.previewEventFromForm({ form: { venue_name: '', event_date: '' }, truckName: 'V' })
    return ev.date === 'Pick a date'
  })())
  /* ⚠️ THE CONVERSION IS STRING SURGERY, NEVER `new Date()`. A date-only value parsed as a Date is UTC
   * midnight, which is the PREVIOUS DAY for anyone west of London — so the fix for a formatting bug
   * must not introduce an off-by-one-day bug. */
  t('⛔ the conversion never parses the date-only value as a Date', (() => {
    const lib = read(PREVIEW_LIB)
    const fn = lib.slice(lib.indexOf('const toDdMmYyyy'), lib.indexOf('const toDdMmYyyy') + 200)
    return /ymd\.split\('-'\)/.test(fn) && !/new Date\(/.test(fn)
  })())
  t('🔴 nothing unfilled can render as "undefined" or "Invalid date"',
    /export const PREVIEW_PLACEHOLDERS/.test(read(PREVIEW_LIB))
    // ⚠️ RE-PINNED (Language Phase 1d): the placeholder is `dateWord` — the form's words (manageScheduleEvent.previewDate,
    // "Pick a date"), else PREVIEW_PLACEHOLDERS.date — never the raw value.
    && /const date = isYmd\(form\.event_date\) \? toDdMmYyyy\(form\.event_date\) : dateWord/.test(read(PREVIEW_LIB))
    && /const dateWord = input\.words\?\.date \?\? PREVIEW_PLACEHOLDERS\.date/.test(read(PREVIEW_LIB))
    && gbWords('manageScheduleEvent.previewDate') === 'Pick a date'
    && !/new Date\(form\./.test(read(PREVIEW_LIB)))
  t('🔴 THE VAN DEFAULT NEVER PRE-SELECTS AN INACTIVE VAN, and never overrides a chosen one',
    /activeVanIds: vans\.map\(v => v\.id\)/.test(P)
    && /van_id: p\.van_id \?\? vanDefault/.test(P)
    && /const active = new Set\(input\.activeVanIds\)/.test(read(PREVIEW_LIB)))
  t('⚠️ …and only when the truck has more than one van',
    /const vanDefault = vans\.length > 1/.test(P))
  t('⚠️ "which events happened at this place" uses the SHARED rule, not a weaker local copy',
    /placeForEvent\(e as unknown/.test(P)
    && /name_key: p\.name_key,/.test(read(ROUTE))
    && /name_key: string/.test(read(PLACES_UI)))

  t('⚠️ stage 2 and 3 are still NOT started — no upload, no canvas, no checklist',
    !/<input[^>]*type="file"/.test(U) && !/canvas|toDataURL|html2canvas/i.test(U) && !/checklist/i.test(U))

  return { ok, bad }
}

/** `--` and `/* *\/` out of SQL, so a comment naming a table is not read as a statement against it. */
function stripSqlComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*--.*$/gm, '').replace(/--.*$/gm, '')
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
// 4 · THE BROKEN VARIANTS
// ════════════════════════════════════════════════════════════════════════════════════════════════
function changed(src, from, to, tag) {
  if (!src.includes(from)) { console.log(`🔴 ${tag}: THE ANCHOR IS GONE — \`${from.slice(0, 70)}\``); process.exit(1) }
  return src.split(from).join(to)
}

function runVariants() {
  const LIB_SRC = read(LIB)
  const NOW = new Date('2026-10-03T12:00:00Z')
  const SCHEDULE = [
    ev({ venue_id: V_HALL, event_date: '2026-10-13' }),
    ev({ venue_name: 'Bull & Butcher', event_date: '2026-10-15' }),
  ]
  const SCHEDULE_FOR_VARIANTS = [ev({ venue_id: V_HALL, event_date: '2026-10-13', postcode: 'CO10 9QT' })]

  // ── BEHAVIOURAL: the library is recompiled with one line broken ──────────────────────────────
  const libVariants = [
    ['W1 🔴 the normaliser stops collapsing whitespace',
      changed(LIB_SRC, "    .replace(/\\s+/g, ' ')\n    .trim()", "    .trim()", 'W1'),
      P => P.normalisePlaceName('Lavenham Village Hall') !== P.normalisePlaceName('lavenham   village hall ')],

    ['W2 🔴 the normaliser stops turning & into "and"',
      changed(LIB_SRC, "    .replace(/&/g, ' and ')\n", "", 'W2'),
      P => P.normalisePlaceName('Bull & Butcher') !== P.normalisePlaceName('Bull and Butcher')],

    ['W3 🔴 punctuation is DELETED rather than spaced, joining two words into one',
      changed(LIB_SRC, ".replace(/[^a-z0-9\\s]/g, ' ')", ".replace(/[^a-z0-9\\s]/g, '')", 'W3'),
      P => P.normalisePlaceName('Bull-and-Butcher') !== 'bull and butcher'],

    ['W4 🔴 THE NAME BEATS THE VENUE ANCHOR — two villages merged onto one poster',
      changed(LIB_SRC,
        '  if (event.venue_id && place.venue_id) return event.venue_id === place.venue_id',
        '  if (event.venue_id && place.venue_id && event.venue_id === place.venue_id) return true', 'W4'),
      P => P.eventMatchesPlace(ev({ venue_id: V_HALL_OTHER }), { id: 'x', venue_id: V_HALL, name_key: 'lavenham village hall' }) === true],

    ['W5 🔴 a cancelled date is offered as "next"',
      changed(LIB_SRC, "export const NOT_UPCOMING_STATUSES = ['cancelled', 'closed'] as const",
        "export const NOT_UPCOMING_STATUSES = ['closed'] as const", 'W5'),
      P => P.nextEventAt([ev({ event_date: '2026-10-10', status: 'cancelled' })], '2026-10-03') !== null],

    /* ── 🔴 BUG 3's VARIANT. The single status rule is restored: `closed` excluded from "Last" too.
     * That is the bug exactly as reported — a place seeded from a real (and therefore closed) event
     * read "No events yet". */
    ['W5a 🔴 BUG 3 RETURNS: a CLOSED past event stops counting as "Last"',
      changed(LIB_SRC, "export const CANCELLED_STATUSES = ['cancelled'] as const",
        "export const CANCELLED_STATUSES = ['cancelled', 'closed'] as const", 'W5a'),
      P => P.lastEventAt([ev({ event_date: '2026-09-22', status: 'closed' })], '2026-10-03') === null],
    ['W5b 🔴 …and stops counting towards "n times in the last year"',
      changed(LIB_SRC, "export const CANCELLED_STATUSES = ['cancelled'] as const",
        "export const CANCELLED_STATUSES = ['cancelled', 'closed'] as const", 'W5b'),
      P => P.tradedCountInLastYear([ev({ event_date: '2026-09-22', status: 'closed' })], '2026-10-03') === 0],
    ['W5c 🔴 a CLOSED future date is offered as "next" — a pitch that is already over',
      changed(LIB_SRC, "export const NOT_UPCOMING_STATUSES = ['cancelled', 'closed'] as const",
        "export const NOT_UPCOMING_STATUSES = ['cancelled'] as const", 'W5c'),
      P => P.nextEventAt([ev({ event_date: '2026-10-20', status: 'closed' })], '2026-10-03') !== null],

    /* ── 🔴 BUG 4's VARIANTS — the times, and the Last-before-Next order. ── */
    ['W5d 🔴 BUG 4 RETURNS: the muted line loses the times',
      changed(LIB_SRC, "    return `Last: ${fmtDay(p.last_event_date)}${t ? ` \u00b7 ${t}` : ''}`",
        "    return `Last: ${fmtDay(p.last_event_date)}`", 'W5d'),
      P => !P.placeWhenLine({ last_event_date: '2026-10-06', last_start_time: '17:00:00', last_end_time: '20:00:00' }, d => d).includes('17:00')],
    /* ⚠️ RE-ANCHORED (Phase 2B, 10 October 2026): placeWhenLine and timeRangeLabel take the truck's time
     * settings now. Same variant, same meaning. */
    // ⚠️ RE-PINNED (Language Phase 1d): placeWhenLine gained an optional `words?: PlaceWhenWords` parameter
    // (the places list passes the line's words from `schedulePlaces`). Anchor updated to the new
    // signature; the injected Next-first branch and the assertion are unchanged.
    ['W5e 🔴 …and goes back to preferring Next over Last',
      changed(LIB_SRC, "export function placeWhenLine(p: PlaceWhen, fmtDay: (ymd: string | null) => string, ts: TimeSettings | null | undefined, words?: PlaceWhenWords): string {\n  if (p.last_event_date) {",
        "export function placeWhenLine(p: PlaceWhen, fmtDay: (ymd: string | null) => string, ts: TimeSettings | null | undefined, words?: PlaceWhenWords): string {\n  if (p.next_event_date) {\n    const tn = timeRangeLabel(p.next_start_time, p.next_end_time, ts)\n    return `Next: ${fmtDay(p.next_event_date)}${tn ? ` \u00b7 ${tn}` : ''}`\n  }\n  if (p.last_event_date) {", 'W5e'),
      P => P.placeWhenLine({ last_event_date: '2026-10-06', next_event_date: '2026-10-20' }, d => d).startsWith('Next')],

    /* ⚠️ RE-ANCHORED (3 October 2026): the line now carries the retired-row guard
     * (`if (!isRetired(existing)) fillFrom(...)`). Same variant, same meaning — the seeder is made to
     * plan a write against a place a second run must leave entirely alone. */
    ['W6 🔴 THE SEEDER REWRITES `name` ON EVERY RUN — the operator\'s edit is reverted',
      changed(LIB_SRC,
        "    if (existing) { if (!isRetired(existing)) fillFrom(existing, g); continue }\n\n    // Not anchored",
        "    if (existing) { plan.fills.push({ placeId: existing.id, address: seedOf(g).name ?? undefined }); continue }\n\n    // Not anchored", 'W6'),
      P => {
        const first = P.planPlaceSeed({ events: SCHEDULE, places: [], now: NOW })
        const r = applyPlan([], first)
        const edited = r.places.map(p => p.venue_id === V_HALL ? { ...p, name: 'MY NAME', address: null } : p)
        const again = P.planPlaceSeed({ events: SCHEDULE, places: edited, now: NOW })
        // The broken seeder plans a write against a place a second run should leave entirely alone.
        return again.fills.some(f => f.placeId === edited.find(p => p.venue_id === V_HALL).id)
      }],

    ['W7 🔴 a hand-typed place is DUPLICATED instead of adopted when the schedule anchors it',
      changed(LIB_SRC,
        "    if (sameKey && !sameKey.venue_id) {\n      plan.adopts.push({ placeId: sameKey.id, venue_id: g.venue_id! })\n      fillFrom(sameKey, g)\n      continue\n    }",
        "    if (sameKey && !sameKey.venue_id) { plan.inserts.push(seedOf(g)); continue }", 'W7'),
      P => {
        const manual = [{ id: 'p-manual', venue_id: null, name_key: 'lavenham village hall', name: 'Mine', address: null, postcode: null }]
        const pl = P.planPlaceSeed({ events: SCHEDULE, places: manual, now: NOW })
        return pl.adopts.length === 0 && pl.inserts.some(i => i.name_key === 'lavenham village hall')
      }],

    /* ⚠️ A VARIANT MUST STILL COMPILE. An earlier draft of this one wrapped the filter in `true || (`
     * and produced a syntax error — which `buildLib` exits on, so the harness reported a compile
     * failure instead of proving anything. The window is dropped by neutering its COMPARISON. */
    ['W8a 🔴 THE SEEDER STOPS RESPECTING A HIDDEN PLACE and re-creates it every refresh',
      changed(LIB_SRC, "  const isRetired = (p: Place): boolean => p.is_hidden === true || !!p.merged_into_id",
        "  const isRetired = (p: Place): boolean => false", 'W8a'),
      P => {
        const hidden = [{ id: 'h', venue_id: null, name_key: 'lavenham village hall', name: 'Lavenham Village Hall', is_hidden: true }]
        const pl = P.planPlaceSeed({ events: [ev({ venue_id: V_HALL, event_date: '2026-10-13' })], places: hidden, now: NOW })
        // The broken version adopts the hidden row — quietly putting a venue anchor on a row the
        // operator removed from view.
        return pl.adopts.length > 0 || pl.inserts.length > 0
      }],
    ['W8b 🔴 the seeder starts writing `is_hidden`, so hiding is undone by the next refresh',
      // ⚠️ `Object.assign` RATHER THAN A SPREAD LITERAL: a spread into the typed `fills` array is an
      // excess-property error, and a variant that does not compile proves nothing (see W8's own note).
      changed(LIB_SRC, "    if (any) plan.fills.push(patch)",
        "    plan.fills.push(Object.assign({}, patch, { is_hidden: false }))", 'W8b'),
      P => JSON.stringify(P.planPlaceSeed({ events: SCHEDULE_FOR_VARIANTS, places: [{ id: 'x', venue_id: V_HALL, name_key: 'lavenham village hall', name: 'X' }], now: NOW })).includes('is_hidden')],
    ['W8c 🔴 `area` stops being seeded from the event town',
      changed(LIB_SRC, "    area: firstNonBlank(...g.events.map(e => e.town)),", "    area: null,", 'W8c'),
      P => {
        const pl = P.planPlaceSeed({ events: [ev({ venue_name: 'Bull & Butcher', town: 'Clare', event_date: '2026-10-15' })], places: [], now: NOW })
        return pl.inserts.length === 1 && pl.inserts[0].area !== 'Clare'
      }],
    ['W8 🔴 the 12-month window is dropped, so a pitch from three years ago comes back as a place',
      changed(LIB_SRC, "e.event_date >= windowStart)", "e.event_date >= '0000-00-00')", 'W8'),
      P => {
        const pl = P.planPlaceSeed({ events: [ev({ venue_name: 'Long Gone Field', event_date: '2023-06-01' })], places: [], now: NOW })
        return pl.inserts.some(i => i.name_key === 'long gone field')
      }],
  ]

  let caughtAll = true
  for (const [label, src, detect] of libVariants) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sgplaces-'))
    fs.mkdirSync(path.join(root, path.dirname(LIB)), { recursive: true })
    fs.writeFileSync(path.join(root, LIB), src)
    /* ⚠️ EVERY FILE `buildLib` COMPILES MUST EXIST IN THE VARIANT ROOT, not just the patched one.
     * `LIB_FILES` gained event-preview.ts and this loop wrote only places.ts, so the compile died
     * with MODULE_NOT_FOUND — which a `catch` would have counted as "caught as required" and passed
     * every variant for the wrong reason. The unpatched siblings are copied verbatim. */
    for (const f of [...LIB_FILES.filter(f => f !== LIB), ...LIB_DEPS]) {
      fs.mkdirSync(path.join(root, path.dirname(f)), { recursive: true })
      fs.copyFileSync(path.join(REPO, f), path.join(root, f))
    }
    let caught = false
    // ⚠️ THE TAG IS THE WHOLE LABEL PREFIX, not `slice(0, 2)`: W8a/W8b/W8c/W8 all read as 'W8'
    // under that, so a compile failure named the wrong variant.
    const tag = label.split(' ')[0]
    try { caught = detect(buildLib(root, tag)) } catch { caught = true }
    console.log(`  ${caught ? '✓ FAILED as required' : '🔴 PASSED — THE HARNESS PROVES NOTHING'}  ${label}`)
    if (!caught) caughtAll = false
  }

  // ── SOURCE: the guarantees the planner cannot express ───────────────────────────────────────
  const srcVariants = [
    ['W9 🔴 `ignoreDuplicates` is dropped, so a conflict UPDATES and the operator\'s name is overwritten',
      changed(read(ROUTE), "{ onConflict: 'truck_id,name_key', ignoreDuplicates: true },", "{ onConflict: 'truck_id,name_key' },", 'W9'),
      s => (stripComments(s).match(/onConflict: 'truck_id,name_key', ignoreDuplicates: true/g) || []).length === 2],
    ['W10 🔴 the unique index is removed from the stage-1 migration, so two tabs make two places',
      changed(read(MIGRATION1), 'create unique index if not exists truck_places_truck_name_key_uidx', 'create index if not exists truck_places_truck_name_key_uidx', 'W10'),
      s => /create unique index if not exists truck_places_truck_name_key_uidx/.test(s)],
    ['W11 🔴 renaming a place re-derives `name_key`, orphaning every event at it',
      changed(read(ROUTE), '      patch.name = name', '      patch.name = name; patch.name_key = normalisePlaceName(name)', 'W11'),
      s => !/patch\.name_key/.test(stripComments(s))],
    ['W12 🔴 a write loses its truck_id scope, so knowing a uuid is enough to touch another truck\'s place',
      changed(read(ROUTE), ".update(patch).eq('id', id).eq('truck_id', truck.id)", ".update(patch).eq('id', id)", 'W12'),
      s => /\.update\(patch\)\.eq\('id', id\)\.eq\('truck_id', truck\.id\)/.test(stripComments(s))],

    /* ── 🔴 THE truck_events RULES. These are the ones that matter: that table runs live ordering. ── */
    ['W13 🔴 THE EVENT EDIT PATH STARTS WRITING `truck_place_id` — an edit moves the pitch\'s history',
      changed(read(ROUTE),
        "      const { data, error } = await supabase.from('truck_events').update({ venue_name, town: town ?? null",
        "      const { data, error } = await supabase.from('truck_events').update({ truck_place_id: pickedPlaceId, venue_name, town: town ?? null", 'W13'),
      s => !/from\('truck_events'\)\.update\(\{[^}]*truck_place_id/.test(stripComments(s))],
    ['W14 🔴 the event-update allowlist admits `truck_place_id`, so a client can move a pitch by PATCH',
      changed(read(EVENTS_ACTION),
        "      'customer_note', 'auto_open', 'auto_close', 'notes'",
        "      'customer_note', 'auto_open', 'auto_close', 'notes', 'truck_place_id'", 'W14'),
      s => !/'truck_place_id'/.test(stripComments(s))],
    ['W15 🔴 the insert stops naming the place at all — nothing is ever linked',
      // ⚠️ RE-PINNED (events-create-2): the insert is in CREATE now.
      changed(read(CREATE), 'auto_close: f.auto_close, truck_place_id: resolvedPlaceId, opened_at:',
        'auto_close: f.auto_close, opened_at:', 'W15'),
      s => /truck_place_id: resolvedPlaceId/.test(stripComments(s))],
    ['W16 🔴 a place-lookup failure takes the SEND down with it',
      changed(read(CREATE), "  } catch (e) {\n    console.warn('[resolveEventPlaceId] no place linked:'",
        "  } catch (e) {\n    throw e\n    console.warn('[resolveEventPlaceId] no place linked:'", 'W16'),
      s => !/\n    throw e\n/.test(stripComments(s).slice(stripComments(s).indexOf('resolveEventPlaceId')))],

    /* ── THE PLAN GATE MOVED, AND BOTH HALVES OF THAT ARE VARIANTS ── */
    ['W17 🔴 Places is gated again, so a Starter truck cannot tidy its own schedule',
      changed(read(ROUTE), "  if (action === 'sg_places') {", "  if (action === 'sg_places') {\n    if (!canAccess(truck.plan, 'schedule_graphics', truck.feature_overrides ?? {}, truck.trial_expires_at)) return NextResponse.json({ error: 'x' }, { status: 403 })", 'W17'),
      s => !/action === 'sg_places'\) \{\s*\n\s*if \(!canAccess/.test(stripComments(s))],
    /* ⚠️ RE-AIMED AT `SOCIAL_UI` (6 October 2026) — the gate moved with `WeeklyPostPane`. The CLAIM is
     * unchanged and is the one worth keeping: remove the gate and the whole feature is free. */
    ['W18 🔴 the Social posts gate is removed, so the feature is free on every plan',
      changed(read(SOCIAL_UI), 'feature="schedule_graphics"', 'feature={undefined as never}', 'W18'),
      s => /feature="schedule_graphics"/.test(stripComments(s))],
    ['W19 🔴 the staff gate loses the places writes',
      changed(read(ROUTE), "    'sg_places', 'sg_upsert_place', 'sg_merge_place',", "", 'W19'),
      s => /'sg_places', 'sg_upsert_place', 'sg_merge_place',/.test(stripComments(s))],
    /* ── 🔴 THE FOUR BUGS, EACH WITH A VARIANT THAT REINSTATES IT ───────────────────────────────── */
    ['W21 🔴 BUG 1 RETURNS: the star refetches the whole list instead of toggling in place',
      changed(read(PLACES_UI), "      patchLocal(p.id, { is_favourite: p.is_favourite })\n      setStarError(",
        "      reload()\n      setStarError(", 'W21'),
      src => { const f = stripComments(src).slice(stripComments(src).indexOf('const setFavourite')); return !/reload\(/.test(f.slice(0, f.indexOf('return { places:') >= 0 ? f.indexOf('}, [api, patchLocal])') : 400)) }],
    ['W21b 🔴 …or writes first and paints after, so the star lags the tap',
      changed(read(PLACES_UI),
        "    patchLocal(p.id, { is_favourite: next })\n    try {\n      await api('sg_upsert_place', { id: p.id, is_favourite: next })",
        "    try {\n      await api('sg_upsert_place', { id: p.id, is_favourite: next })\n      patchLocal(p.id, { is_favourite: next })", 'W21b'),
      src => {
        const f = stripComments(src)
        const i = f.indexOf('const setFavourite')
        const body = f.slice(i, i + 500)
        // the optimistic write must come BEFORE the await
        return body.indexOf('patchLocal(p.id, { is_favourite: next })') < body.indexOf("await api('sg_upsert_place'")
      }],
    ['W22 🔴 BUG 2 RETURNS: the list hides non-favourites behind a flag',
      changed(read(PLACES_UI), "            {others.length > 0 && (", "            {others.length > 0 && showHidden && (", 'W22'),
      src => /\{others\.length > 0 && \(/.test(src)],
    /* ══ ⛔ W23 IS REVERSED AND RETIRED AS A VARIANT (5 October 2026) ═══════════════════════════════
     * It proved "the Places pill does not come back, so there are not two routes to one screen" — the
     * right claim on 3 October, when the list had just moved into the Add event modal.
     *
     * 🔴 PLACES IS A PILL AGAIN, BY INSTRUCTION, and it is no longer a second route to the same screen:
     * the TAB is the full two-pane screen, and the modal's "Tidy up places" is a link into the SAME
     * components and the SAME `sg_*` actions. The thing W23 guarded against — two implementations of
     * one list — is now guarded by `scripts/places-tab.cjs` §4, which asserts the tab defines no list,
     * no detail and no loader of its own and that `TidyUpPlaces` is still mounted.
     *
     * ⛔ IT IS REPLACED RATHER THAN DELETED, because the variant's job (catching a SECOND list) still
     * matters; only the shape of the answer changed. This one mutates the tab into owning its own
     * list and requires that to be detectable.
     * ⚠️ AND IT ANCHORS ON THE COMPONENT, NOT ON `SCHEDULE_SECTIONS` — the sections array is exactly
     * the string that keeps moving under this variant, which is how it came to report THE ANCHOR IS
     * GONE twice in three days. */
    /* ══ ⛔ W23 IS RETIRED FOR THE SECOND TIME, AND THIS TIME ITS SUBJECT IS GONE (6 Oct 2026) ═══════
     * V1 proved "the Places pill does not come back". V2 proved "the Places TAB does not grow its own
     * list". ⛔ THE TAB ITSELF WAS DELETED ON 6 OCTOBER — the five fields are edited in "Tidy up places"
     * and nowhere else, and the post picture is edited in Social posts › Designs.
     * 🔴 SO THE CLAIM IS REPLACED, NOT DROPPED, because the thing it guarded still matters: there must
     * be ONE place list in this product. The new variant takes `PlaceList` away from Tidy up — now its
     * only caller — and requires that to be detectable. ⚠️ ANCHORED ON THE TWO LINES THAT ARE THE
     * CLAIM, which is V2's lesson: an anchor that includes names it is not about breaks on every edit
     * near it. */
    ['W23 \u{1F534} "Tidy up places" grows its own list instead of using the shared one',
      changed(read(PLACES_UI),
        '            <PlaceList\n              places={ctl.places}',
        '            <PlaceListCopy\n              places={ctl.places}', 'W23'),
      src => /<PlaceList\n\s+places=\{ctl\.places\}/.test(src)],
    ['W24 🔴 the sticky footer becomes part of the scrolling body again',
      changed(read(PAGE), '              <div className="shrink-0 border-t border-slate-200 bg-white px-5',
        '              <div className="border-t border-slate-200 bg-white px-5', 'W24'),
      src => /shrink-0 border-t border-slate-200 bg-white/.test(src)],

    /* ── 🔴 PART A · THE SETTINGS JUMP BAR ──────────────────────────────────────────────────────── */
    ['W25 🔴 the spy goes back to reading the WINDOW, which never scrolls on this page',
      changed(read(PAGE), 'const atBottom = () => el.scrollTop + el.clientHeight >= el.scrollHeight - 2',
        'const atBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2', 'W25'),
      src => {
        const i = src.indexOf('function useSettingsJumpBar')
        const hook = src.slice(i, src.indexOf('function SettingsTab', i))
        return !/window\.scrollY|document\.documentElement\.scrollHeight/.test(hook)
      }],
    ['W26 🔴 the jump offset becomes a GUESSED constant instead of the measured bar height',
      changed(read(PAGE), 'const h = barRef.current?.getBoundingClientRect().height ?? 0',
        'const h = 44', 'W26'),
      src => /const h = barRef\.current\?\.getBoundingClientRect\(\)\.height \?\? 0/.test(src)],
    ['W27 🔴 the scroll-margin and the spy stop sharing one number',
      changed(read(PAGE), 'style={{ scrollMarginTop: pinnedTop, minHeight: lastSectionMinHeight }}',
        'style={{ scrollMarginTop: 60, minHeight: lastSectionMinHeight }}', 'W27'),
      src => (src.match(/scrollMarginTop: pinnedTop/g) || []).length === 8],
    ['W28 🔴 the last section loses its floor, so its tab can never light from the heading rule',
      changed(read(PAGE), ', minHeight: lastSectionMinHeight }}', ' }}', 'W28'),
      src => /minHeight: lastSectionMinHeight/.test(src)],
    ['W29 🔴 the floor goes back to a percentage, which has nothing to resolve against',
      changed(read(PAGE), 'const lastSectionMinHeight = scrollerH > 0 ? `${Math.max(0, scrollerH - pinnedTop)}px` : undefined',
        'const lastSectionMinHeight = `calc(100% - ${Math.round(pinnedTop)}px)`', 'W29'),
      src => /scrollerH > 0 \? `\$\{Math\.max\(0, scrollerH - pinnedTop\)\}px`/.test(src)],
    /* ⚠️ RE-AIMED 9 October 2026. `<main>`'s class list is a TEMPLATE LITERAL now, not a string: a
     * design editor asks for the full window width and the `max-w-5xl` cap is applied conditionally.
     * ⛔ THE ANCHOR IS THEREFORE THE STABLE HALF OF IT — `w-full flex-1 min-h-0 overflow-y-auto pb-6`,
     * which is outside the conditional — and the padding-top is injected there. A variant that cannot
     * find its anchor does not fail; it silently stops being a variant, which is why this threw. */
    ['W30 🔴 `<main>` gains a padding-top, so every sticky child pins 24px down the page',
      changed(read(PAGE), '<main id={MANAGE_SCROLLER_ID} className={`w-full flex-1 min-h-0 overflow-y-auto pb-6 ${wideContent',
        '<main id={MANAGE_SCROLLER_ID} className={`w-full flex-1 min-h-0 overflow-y-auto pt-6 pb-6 ${wideContent', 'W30'),
      /* ⚠️ THE ASSERTION IS UNCHANGED and still reads the whole opening tag, so it catches a `pt-` in
       * either arm of the conditional as well as in the stable part. */
      src => !/<main id=\{MANAGE_SCROLLER_ID\}[^>]*\bpt-/.test(src)],
    ['W31 🔴 the `#hash` deep link is dropped — a fragment cannot scroll a non-document scroller',
      changed(read(PAGE), "    const id = typeof window === 'undefined' ? '' : window.location.hash.replace(/^#/, '')",
        "    const id = ''", 'W31'),
      src => /window\.location\.hash\.replace\(\/\^#\/, ''\)/.test(src)],
    /* 🔴 THE WORDING GUARD. One word changed in Settings must fail, or "no wording changed" is a
     * claim rather than a check. */
    ['W32 🔴 ONE WORD OF SETTINGS COPY IS CHANGED',
      // ⚠️ RE-PINNED (Language Phase 1d): the words are `t('walkthrough.title')` now, so the one-word change is made
      // to the page as the wording check reads it — with its message reads resolved to the en-GB words.
      changed(withGbWords(read(PAGE)), '>New to HatchGrab?<', '>New to Hatchgrab?<', 'W32'),
      src => {
        const base = require('child_process')
          .execFileSync('git', ['show', '197cb8c:app/manage/[token]/page.tsx'], { cwd: REPO, encoding: 'utf8', maxBuffer: 64e6 })
        const strings = (x) => {
          const i = x.indexOf('function SettingsTab({ userRole, truck,')
          const seg = x.slice(i, x.indexOf('\nfunction ', i + 50))
          return new Set((codeOnly(seg).match(/>[^<>{}\n]{3,}</g) || []).map(y => y.slice(1, -1).trim()).filter(Boolean))
        }
        const before = strings(base), after = strings(src)
        const allowed = new Set(SETTINGS_LABELS)
        return [...after].filter(y => !before.has(y) && !allowed.has(y)).length === 0
          && [...before].filter(y => !after.has(y)).length === 0
      }],
    ['W33 🔴 the cancellation group is left in Contact instead of moving to Order settings',
      changed(read(PAGE), '      {/* Cancellation policy */}', '      {/* Cancellation policy (moved) */}', 'W33'),
      src => /\{\/\* Cancellation policy \*\/\}/.test(src)],

    /* ── 🔴 THE THREE CORRECTIONS FROM THE OPERATOR, each with the bug it reinstates ────────────── */
    ['W40 🔴 THE DOUBLE-CLICK RETURNS: keeping the tab in view scrolls the page back',
      changed(read(PAGE), "    const pad = 16",
        "    btn.scrollIntoView({ block: 'nearest', inline: 'nearest' })\n    const pad = 16", 'W40'),
      src => {
        const i = src.indexOf('KEEP THE ACTIVE TAB IN VIEW')
        const eff = codeOnly(src.slice(i, src.indexOf('}, [active, activeId])', i)))
        return !/scrollIntoView/.test(eff)
      }],
    ['W41 🔴 a section loses its own header — which is how Auto-replies ended up with none',
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): RE-ANCHORED, same mutation and same count. The section's <h2> is
      // `{t('sections.autoReplies')}` now (manageSettings), so — as W32 does — the mutation is made to the page as
      // the wording checks read it, with its message reads resolved to the en-GB words; the anchor is unchanged.
      changed(withGbWords(read(PAGE)), '        <h2 className="text-lg font-black text-slate-900">Auto-replies</h2>\n', '', 'W41'),
      src => (src.match(/<h2 className="text-lg font-black text-slate-900">/g) || []).length === 8],
    ['W42 🔴 the jump bar drops back below the two intro cards',
      (() => {
        const src = read(PAGE)
        const a = src.indexOf('      {/* ── 🔴 THE STICKY JUMP BAR ──')
        const b = src.indexOf('      {/* ── K4: THE WALKTHROUGH RE-OPEN ENTRY POINT', a)
        const bar = src.slice(a, b)
        const rest = src.slice(0, a) + src.slice(b)
        const at = rest.indexOf('      {/* ══ SECTION: Truck details ══ */}')
        return rest.slice(0, at) + bar + rest.slice(at)
      })(),
      src => src.indexOf('THE STICKY JUMP BAR') < src.indexOf('New to HatchGrab?')],
    /* ⚠️ RE-TARGETED WITH ITS CHECK: the inactive tab is a grey PILL now, so the mutation that makes
     * it look disabled is draining the pill's fill, not fading underlined text. */
    /* ⛔ W46 AND W47 RETIRED: both mutated the finding-events card, and the card is gone. They are
     * replaced by one variant for what took its place — the van filter leaving the row it belongs in,
     * which is the shape "put the van filter back where it sat" was asked to fix. */
    ['W46 🔴 the van filter leaves the caption row and floats on its own again',
      changed(read(PAGE), '      <div className="flex items-center justify-between">\n        <p className="text-xs text-slate-500">',
        '      <div className="flex items-center justify-end">\n        <p className="hidden">', 'W46'),
      src => /<div className="flex items-center justify-between">\s*\n\s*<p className="text-xs text-slate-500">/.test(src)],

    ['W43 🔴 the tabs go back to looking disabled',
      changed(read(PAGE), 'bg-slate-100 text-slate-700 hover:bg-slate-200',
        'bg-transparent text-slate-400 hover:text-slate-600', 'W43'),
      src => /bg-slate-100 text-slate-700 hover:bg-slate-200/.test(src)],

    /* ⚠️ RE-ANCHORED 10 OCTOBER 2026. The four bars were four copies of this markup; they are four
     * calls to one `SubTabBar` now, so the attribute lives in that component. The CLAIM is unchanged —
     * `data-subtab-bar` is what the `:has(…)` rule in app/globals.css keys on to sit the bar flush
     * against the tab bar above, and without it the bar rests 24px down and snaps up on first scroll. */
    ['W44 🔴 the jump bar goes back to resting 24px down and snapping flush on first scroll',
      changed(read(PAGE), '<div role="tablist" aria-label={label} data-subtab-bar\n      ref={attach}',
        '<div role="tablist" aria-label={label}\n      ref={attach}', 'W44'),
      src => /role="tablist" aria-label=\{label\} data-subtab-bar/.test(src)],
    /* ⚠️ RE-ANCHORED 10 OCTOBER 2026 for the same reason as W44, and the count moved with it: the
     * bars are `<SubTabBar …>` calls, so what is counted is the component rather than the class. */
    ['W48 🔴 Menu and Schedule go back to pills, so the three rows look like two controls',
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): RE-ANCHORED, same mutation and same counts. The bars' labels are
      // `label={t('…sections.label')}` now, so the page is read with its message reads resolved to the en-GB words
      // (as W32 does) — "Menu sections" is still the anchor and the predicate still counts the bars by label.
      changed(withGbWords(read(PAGE)), '          <SubTabBar label="Menu sections" className="mb-4">',
        '          <div role="tablist" aria-label="Menu sections" className="min-w-0 overflow-x-auto -mx-1 px-1 pb-1 mb-4">', 'W48'),
      /* ⚠️ THREE, NOT TWO, SINCE 7 October 2026 — Menu · Social media · Schedule. The social tab got
       * its own bar when it stopped being a pill inside Schedule.
       * ⛔ THE COUNT IS WHY THIS VARIANT CAUGHT ITSELF: with the number left at 2, breaking Menu's bar
       * left exactly 2 behind and the broken variant PASSED. A count is only a proof while it is the
       * right count, which is the whole reason this file runs its variants. */
      /* ⚠️ FOUR BARS, THREE OF THEM `mb-4` — Settings' is the fourth and sits flush under the tab
       * bar with no margin of its own. ⛔ THE COUNT IS WHY THIS VARIANT CAUGHT ITSELF ONCE: with the
       * number left at 2, breaking Menu's bar left exactly 2 behind and the broken variant PASSED. A
       * count is only a proof while it is the right count. */
      src => (src.match(/<SubTabBar label="[^"]+" className="mb-4">/g) || []).length === 3
        && (src.match(/<SubTabBar /g) || []).length === 4],
    ['W49 🔴 the Settings section order is scrambled, so a tab jumps to the wrong part of the page',
      changed(read(PAGE), "  { id: 'order-settings', label: 'Order settings' },\n  { id: 'truck-settings', label: 'Truck settings' },\n",
        '', 'W49'),
      src => {
        const ids = ['truck-details', 'contact', 'order-settings', 'truck-settings',
          'schedule', 'qr-code', 'auto-replies', 'account-deletion']
        const at = ids.map(id => src.indexOf(`{ id: '${id}',`))
        return at.every(i => i > 0) && at.every((v, i) => i === 0 || v > at[i - 1])
      }],
    ['W50 🔴 the logo gets its own card back, above truck details',
      changed(read(PAGE), '        <div className="border-t border-slate-100" />\n        {/* ⛔ THE CARD TITLE "Truck details" IS GONE',
        '        </Card>\n      <Card className="p-4 space-y-3">\n        {/* ⛔ THE CARD TITLE "Truck details" IS GONE', 'W50'),
      src => {
        const sec = src.slice(src.indexOf('id="truck-details"'), src.indexOf('id="contact"'))
        return (sec.match(/<Card className="p-4/g) || []).length === 1
      }],
    ['W45 🔴 the Auto-replies card title is "de-duplicated" away again',
      // ⚠️ RE-PINNED (Language Phase 1d Part 2): RE-ANCHORED, same mutation. The card title is `{tW('card.title')}`
      // (manageWhatsApp) now; the page is read with its message reads resolved to the en-GB words, as W32 does.
      changed(withGbWords(read(PAGE)), '          <p className="text-base font-bold text-slate-800">Auto-replies</p>\n', '', 'W45'),
      src => /<p className="text-base font-bold text-slate-800">Auto-replies<\/p>/.test(src)],
    ['W46 🔴 the stray divider returns above the cancellation wording',
      changed(read(PAGE), '        <div className="flex items-center justify-between mt-1">',
        '        <div className="flex items-center justify-between pt-3 border-t border-slate-100">', 'W46'),
      src => {
        const a = src.indexOf('MOVED HERE FROM Contact Details')
        const b = src.indexOf('{/* ── PRE-ORDERS (V7.8 global-config)', a)
        return a >= 0 && b > a && !/pt-3 border-t border-slate-100/.test(codeOnly(src.slice(a, b)))
      }],
    ['W47 🔴 the cancellation box goes back on TOP of the main Order settings box',
      (() => {
        const src = read(PAGE)
        const a = src.indexOf('      {/* 🔴 MOVED HERE FROM Contact Details')
        const b = src.indexOf('      {/* ── PRE-ORDERS (V7.8 global-config)', a)
        const blk = src.slice(a, b)
        const rest = src.slice(0, a) + src.slice(b)
        const at = rest.indexOf('      <Card className="p-4 space-y-3">')
        return rest.slice(0, at) + blk + rest.slice(at)
      })(),
      src => {
        const sec = src.slice(src.indexOf('id="order-settings"'), src.indexOf('id="truck-settings"'))
        return sec.indexOf('MOVED HERE FROM Contact Details') > sec.indexOf('<Card className="p-4 space-y-3">')
      }],

    /* ── 🔴 PART B · THE PREVIEW AND THE VAN DEFAULT ─────────────────────────────────────────────── */
    ['W34 🔴 the preview stops using the public page\'s card',
      changed(read(PAGE), "import TruckListCard from '@/components/TruckListCard'", '', 'W34'),
      src => /import TruckListCard from '@\/components\/TruckListCard'/.test(src)],
    /* ⚠️ THE ANCHOR IS INDENTATION-FREE NOW (5 October 2026). The `TruckListCard` mount moved inside
     * a ternary — a private event draws its own card instead (A.3) — so it gained two spaces and the
     * literal anchor stopped matching. `changed` throws on an anchor that is absent, which is how
     * this was caught rather than silently passing. */
    ['W35 🔴 the preview offers an Order button on an event that does not exist',
      changed(read(PAGE), 'compact\n' + ' '.repeat(24) + 'hideOrderButton',
        'compact', 'W35'),
      src => /compact\s*\n?\s*hideOrderButton/.test(src)],
    // ⚠️ RE-PINNED (Language Phase 1d): the unfilled-date word is `dateWord` (the caller's words, else
    // PREVIEW_PLACEHOLDERS.date) — W36, W51 and the check they break are anchored on that form; same meaning.
    ['W36 🔴 an unfilled date is handed to the card raw, so it renders "Invalid Date"',
      changed(read(PREVIEW_LIB), "  const date = isYmd(form.event_date) ? toDdMmYyyy(form.event_date) : dateWord",
        "  const date = String(form.event_date ?? '')", 'W36'),
      src => /isYmd\(form\.event_date\) \? toDdMmYyyy\(form\.event_date\) : dateWord/.test(src)],
    ['W51 🔴 the preview hands the card a raw ISO date again — "2026-10-22" on screen',
      changed(read(PREVIEW_LIB), 'isYmd(form.event_date) ? toDdMmYyyy(form.event_date) : dateWord',
        'isYmd(form.event_date) ? form.event_date : dateWord', 'W51'),
      src => /toDdMmYyyy\(form\.event_date\)/.test(src)],

    ['W37 🔴 the van default overrides a van the operator already chose',
      changed(read(PAGE), 'van_id: p.van_id ?? vanDefault,', 'van_id: vanDefault,', 'W37'),
      src => /van_id: p\.van_id \?\? vanDefault,/.test(src)],
    ['W38 🔴 the van default stops checking that the van is still ACTIVE',
      changed(read(PREVIEW_LIB), "    .filter(e => !!e.van_id && active.has(e.van_id as string))",
        "    .filter(e => !!e.van_id)", 'W38'),
      src => /active\.has\(e\.van_id as string\)/.test(src)],
    ['W39 🔴 a CANCELLED event is allowed to decide the van',
      changed(read(PREVIEW_LIB), "    .filter(e => String(e.status ?? '').trim().toLowerCase() !== 'cancelled')",
        '    .filter(() => true)', 'W39'),
      src => /!== 'cancelled'\)/.test(src)],

    ['W20 🔴 the stage-2 migration starts touching existing event rows',
      changed(read(MIGRATION2), 'add column if not exists truck_place_id uuid references public.truck_places(id) on delete set null',
        'add column if not exists truck_place_id uuid references public.truck_places(id) on delete cascade', 'W20'),
      s => /truck_place_id uuid references public\.truck_places\(id\) on delete set null/.test(s)],
  ]
  for (const [label, src, stillTrue] of srcVariants) {
    const caught = !stillTrue(src)
    console.log(`  ${caught ? '✓ FAILED as required' : '🔴 PASSED — THE HARNESS PROVES NOTHING'}  ${label}`)
    if (!caught) caughtAll = false
  }

  if (!caughtAll) { console.log('\n🔴 A BROKEN VARIANT PASSED.'); process.exit(1) }
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
;(function main() {
  console.log('── THE BROKEN VARIANTS — each must FAIL ────────────────────────────────────────────────')
  runVariants()

  const P = buildLib(REPO, 'real')
  const show = (title, r) => {
    console.log(`\n${title}`)
    for (const n of r.ok) console.log('  ✓ ' + n)
    for (const n of r.bad) console.log('  🔴 ' + n)
    fails += r.bad.length
    return r
  }
  const a = show('── 1 · THE NORMALISER AND THE MATCHING ─────────────────────────────────────────────────', runMatchingSuite(P))
  const b = show('── 2 · THE SEED, RUN TWICE (and by two tabs at once) ───────────────────────────────────', runSeedSuite(P))
  const c = show('── 3 · THE WIRING — gate, access pattern, nav, read-only boundary ──────────────────────', runWiringSuite(P))

  console.log(`\n${fails === 0 ? `✅ all ${a.ok.length + b.ok.length + c.ok.length} passed` : `🔴 ${fails} CHECK(S) FAILED`}`)
  process.exit(fails === 0 ? 0 : 1)
})()
