#!/usr/bin/env node
/* eslint-disable */
// scripts/i18n-dev-reload-check.cjs — i18n-dev-reload (10 December 2026, docs/i18n-dev-reload-report.md).
//
//   node scripts/i18n-dev-reload-check.cjs          part (a): production unchanged + the dev mechanism, offline (no server needed)
//   node scripts/i18n-dev-reload-check.cjs --live   part (a), then part (b) against the RUNNING dev server (BASE, default
//                                                    http://localhost:3000) — run it only after the one restart that loads this change
//   … --diff                                         also print the full git diff of the two loader files and dev-files.ts
//
// (a) PRODUCTION UNCHANGED
//   a1  lib/i18n/registry.ts and lib/i18n/messages.ts with every /* i18n-dev-reload:dev-start */ … /* i18n-dev-reload:dev-end */ block
//       cut out are byte-identical to `git show HEAD:<file>` (read-only git).
//   a2  every dev block is a declaration (import / const / function) or opens with the literal `process.env.NODE_ENV !== 'production'`
//       test; every exported function of lib/i18n/dev-files.ts returns before touching the disk when NODE_ENV is 'production'.
//   a3  esbuild production bundles (NODE_ENV inlined to "production", tree-shaken) of each loader at HEAD and now are byte-identical:
//       the dev code, dev-files.ts and its disk reads are gone from the production build.
//   a4  runtime: the current registry and messages loaders, bundled for production and for development, run against a temporary
//       messages/ folder. Production: a file edited on disk is NOT seen and process.getBuiltinModule (the only way to fs) is never
//       called. Development: an edited value AND a newly added key show on the next call, with no reload of any module; an unchanged
//       file returns the very same object (no re-parse).
//   a5  the cause, reproduced on HEAD's registry in development (a hot reload: English updates, other languages keep their first copy).
//   a6  the dev reader's trees for real message files equal next-intl's own precompiled imports (icu-minify), leaf for leaf.
// (b) LIVE, NO RESTART — needs the dev server running this code
//   b1  en: /dev/landing-preview?country=uk — the feature strip's aria-label is landingNew.strip.label. The key is taken OUT of
//       messages/en-GB.json, the page reloaded (no longer the English words), then ADDED BACK with a probe value — the probe must show
//       on the next load. That is "a newly added en key appears with no restart". split-messages is NOT run: none is needed.
//   b2  de: a brand-new key landingNav.i18nDevReloadProbe added to messages/de-DE.json must be in the next ?country=de page (the
//       German landingNav words are seeded into the page), and a changed German value of landingNew.strip.label must show.
//   Every edit is a targeted JSON change (read → change one key → write, 2-space JSON like the files) and is undone in `finally`;
//   the script ends by checking messages/*.json and the generated files are byte-identical to how they started (split --check).
const fs = require('fs'); const os = require('os'); const path = require('path')
const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const LIVE = process.argv.includes('--live')
const SHOW_DIFF = process.argv.includes('--diff')
const BASE = process.env.BASE || 'http://localhost:3000'
const LOADERS = ['lib/i18n/registry.ts', 'lib/i18n/messages.ts']
const START = 'i18n-dev-reload:dev-start', END = 'i18n-dev-reload:dev-end'
const GUARD = "process.env.NODE_ENV !== 'production'"

let failures = 0
const ok = (cond, what, extra) => { console.log(`${cond ? '✓' : '✗'} ${what}${extra ? ` — ${extra}` : ''}`); if (!cond) failures++ }
const git = (...args) => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 })
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

/** The file with every dev block cut out, and the blocks themselves. */
function strip(text) {
  const out = [], blocks = []
  let cur = null
  for (const line of text.split('\n')) {
    if (line.includes(START)) { if (cur) throw new Error('nested dev block'); cur = []; continue }
    if (line.includes(END)) { if (!cur) throw new Error('dev-end without dev-start'); blocks.push(cur.join('\n')); cur = null; continue }
    ;(cur ?? out).push(line)
  }
  if (cur) throw new Error('dev-start without dev-end')
  return { stripped: out.join('\n'), blocks }
}

async function partA() {
  console.log('── (a) production unchanged ──')
  // a1
  for (const f of LOADERS) {
    const { stripped, blocks } = strip(read(f))
    const head = git('show', `HEAD:${f}`)
    ok(stripped === head, `a1 ${f}: with its ${blocks.length} dev blocks cut out, identical to HEAD`)
  }
  // a2
  for (const f of LOADERS) {
    strip(read(f)).blocks.forEach((b, i) => {
      const code = b.split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n').replace(/\/\*[\s\S]*?\*\//g, '').trim()
      const first = code.split('\n')[0].trim()
      const guarded = first.startsWith(`if (${GUARD}`)
      const declarations = !first.startsWith('if') && code.split('\n').filter(l => /^\S/.test(l)).every(l => /^(import |const |let |function |\}|type |interface )/.test(l))
      ok(guarded || declarations, `a2 ${f} block ${i + 1}: ${guarded ? `opens with if (${GUARD} …)` : 'declarations only (import / const / function)'}`)
    })
  }
  const df = read('lib/i18n/dev-files.ts')
  const exported = [...df.matchAll(/export function (\w+)\([^)]*\)[^{]*\{\n([^\n]*)/g)]
  ok(exported.length === 3 && exported.every(m => m[2].includes("process.env.NODE_ENV === 'production'") && /return (false|undefined)/.test(m[2])),
    `a2 lib/i18n/dev-files.ts: ${exported.map(m => m[1]).join(', ')} return first when NODE_ENV is 'production'`)
  ok(!/^\s*(?!\/\/)[^\n]*\b(readFileSync|statSync|getBuiltin)\b/m.test(df.split('\n').filter(l => /^\S/.test(l) && !/^(\/\/|export function|function|let reader|import|type|interface|\})/.test(l)).join('\n')),
    'a2 lib/i18n/dev-files.ts: nothing at module top level reads the disk (it only declares)')

  // a3 — esbuild production bundles, HEAD vs now
  const esbuild = require('esbuild')
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-dev-reload-'))
  const tree = (name, files) => {
    const root = path.join(tmp, name, 'lib/i18n'); fs.mkdirSync(root, { recursive: true })
    for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(root, f), text)
    return path.join(tmp, name)
  }
  const shared = { 'merge.ts': read('lib/i18n/merge.ts'), 'locales.ts': read('lib/i18n/locales.ts') }
  const headRoot = tree('head', { ...shared, 'registry.ts': git('show', 'HEAD:lib/i18n/registry.ts'), 'messages.ts': git('show', 'HEAD:lib/i18n/messages.ts') })
  const curRoot = tree('cur', { ...shared, 'registry.ts': read('lib/i18n/registry.ts'), 'messages.ts': read('lib/i18n/messages.ts'), 'dev-files.ts': read('lib/i18n/dev-files.ts') })
  const bundle = (root, entry, env, extra = {}) => esbuild.buildSync({
    absWorkingDir: root, entryPoints: [`lib/i18n/${entry}`], bundle: true, write: false, format: 'esm', platform: 'node',
    // minifySyntax: constant folding and dead-branch removal, as every production minifier does (names and whitespace kept readable)
    define: { 'process.env.NODE_ENV': JSON.stringify(env) }, treeShaking: true, minifySyntax: true, legalComments: 'none', logLevel: 'silent',
    external: ['next-intl', '@/messages/*', './locale-files'], ...extra,
  }).outputFiles[0].text
  for (const entry of ['registry.ts', 'messages.ts']) {
    const h = bundle(headRoot, entry, 'production'), c = bundle(curRoot, entry, 'production')
    ok(h === c, `a3 production bundle of lib/i18n/${entry}: byte-identical to HEAD's (${c.length} bytes)`)
    if (h !== c) { const a = h.split('\n'), b = c.split('\n'); console.log(b.filter(l => !a.includes(l)).slice(0, 30).map(l => `    + ${l}`).join('\n')); console.log(a.filter(l => !b.includes(l)).slice(0, 10).map(l => `    - ${l}`).join('\n')) }
    ok(!/getBuiltinModule|readFileSync|statSync|dev-files|devMessage|DEV_MERGED|DEV_CACHE/.test(c), `a3 production bundle of lib/i18n/${entry}: no dev code, no fs`)
    const d = bundle(curRoot, entry, 'development')
    ok(/getBuiltinModule/.test(d), `a3 development bundle of lib/i18n/${entry}: carries the disk reader (sanity — the check can see it)`)
  }

  // a4 — runtime, against a temporary messages/ folder
  const run = path.join(tmp, 'run'); fs.mkdirSync(run)
  fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(run, 'node_modules'), 'dir')   // the dev reader's icu-minify/compile, from cwd
  const put = (rel, obj, bumpSec = 0) => {
    const f = path.join(run, 'messages', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(obj, null, 2) + '\n')
    if (bumpSec) { const t = new Date(Date.now() + bumpSec * 1000); fs.utimesSync(f, t, t) }
  }
  put('en-GB.json', { probe: { hello: 'Hello' } }); put('de-DE.json', { probe: { hello: 'Hallo' } })
  put('ns/en-GB/probe.json', { hello: 'Hello' }); put('ns/de-DE/probe.json', { hello: 'Hallo' })
  // messages.ts: en-GB.json → the temp file; locale-files → de-DE as a loader of the temp file (as production's require)
  fs.writeFileSync(path.join(run, 'locale-files.ts'), `export const LOCALE_FILES = { 'de-DE': () => JSON.parse(require('fs').readFileSync(${JSON.stringify(path.join(run, 'messages/de-DE.json'))}, 'utf8')) }\n`)
  const plugin = { name: 'temp-messages', setup(b) {
    b.onResolve({ filter: /^@\/messages\/en-GB\.json$/ }, () => ({ path: path.join(run, 'messages/en-GB.json') }))
    b.onResolve({ filter: /^\.\/locale-files$/ }, () => ({ path: path.join(run, 'locale-files.ts') }))
  } }
  const runtime = async env => {
    for (const entry of ['registry', 'messages']) {
      const code = (await esbuild.build({ absWorkingDir: curRoot, entryPoints: [`lib/i18n/${entry}.ts`], bundle: true, write: false, format: 'cjs', platform: 'node',
        define: { 'process.env.NODE_ENV': JSON.stringify(env) }, external: ['next-intl', 'fs'], plugins: [plugin], logLevel: 'silent' })).outputFiles[0].text
      fs.writeFileSync(path.join(run, `${entry}-${env}.cjs`), code)
    }
    return { registry: require(path.join(run, `registry-${env}.cjs`)), messages: require(path.join(run, `messages-${env}.cjs`)) }
  }
  const cwd = process.cwd(); process.chdir(run)
  const realGet = process.getBuiltinModule; let builtinCalls = 0
  process.getBuiltinModule = id => { builtinCalls++; return realGet.call(process, id) }
  try {
    const reset = () => {
      put('en-GB.json', { probe: { hello: 'Hello' } }, -10); put('de-DE.json', { probe: { hello: 'Hallo' } }, -10)
      put('ns/en-GB/probe.json', { hello: 'Hello' }, -10); put('ns/de-DE/probe.json', { hello: 'Hallo' }, -10)
    }
    // the AUTHORED files only — no split: development must see the edit straight from messages/<locale>.json
    const edit = () => { put('en-GB.json', { probe: { hello: 'Hello', added: 'New' } }, 5); put('de-DE.json', { probe: { hello: 'Hallo neu', added: 'Neu' } }, 5) }
    // the generated namespace files (what a split writes), for a5
    const editNs = () => { put('ns/en-GB/probe.json', { hello: 'Hello', added: 'New' }, 5); put('ns/de-DE/probe.json', { hello: 'Hallo neu', added: 'Neu' }, 5) }
    const setUp = ({ registry }) => {
      registry.registerNamespace('probe', { hello: 'Hello' }, {})
      registry.registerLanguage('probe', 'de-DE', registry.serverWords(() => JSON.parse(fs.readFileSync(path.join(run, 'messages/ns/de-DE/probe.json'), 'utf8'))))
    }
    // production
    reset(); builtinCalls = 0
    const P = await runtime('production'); setUp(P)
    const p1 = P.registry.namespaceMessages('de-DE', 'probe'), m1 = P.messages.messagesFor('de-DE')
    edit()
    const p2 = P.registry.namespaceMessages('de-DE', 'probe'), m2 = P.messages.messagesFor('de-DE'), pe = P.registry.namespaceMessages('en-GB', 'probe')
    ok(p1.hello === 'Hallo' && p2 === p1 && !('added' in p2) && pe.added === undefined, 'a4 production registry: keeps its first copy (edited file not seen, same object, same cache)')
    ok(m1.probe.hello === 'Hallo' && m2 === m1 && !('added' in m2.probe), 'a4 production messagesFor: keeps its first copy (edited file not seen, same object)')
    ok(builtinCalls === 0, 'a4 production: process.getBuiltinModule never called (no fs, no extra file reads)', `${builtinCalls} calls`)
    // development
    reset(); builtinCalls = 0
    const D = await runtime('development'); setUp(D)
    const d1 = D.registry.namespaceMessages('de-DE', 'probe'), d1b = D.registry.namespaceMessages('de-DE', 'probe')
    const e1 = D.messages.messagesFor('de-DE'), e1b = D.messages.messagesFor('de-DE')
    ok(d1.hello === 'Hallo' && d1b === d1 && e1.probe.hello === 'Hallo' && e1b === e1, 'a4 development: unchanged files → the same object again (no re-parse, no re-merge)')
    edit()
    const d2 = D.registry.namespaceMessages('de-DE', 'probe'), en2 = D.registry.namespaceMessages('en-GB', 'probe'), e2 = D.messages.messagesFor('de-DE')
    ok(d2.hello === 'Hallo neu' && d2.added === 'Neu', 'a4 development registry: an edited German value and a newly added German key (authored file only, no split) show on the next call')
    ok(en2.added === 'New', 'a4 development registry: a newly added English key shows on the next call')
    ok(e2.probe.hello === 'Hallo neu' && e2.probe.added === 'Neu', 'a4 development messagesFor: the edited value and the new key show on the next call')
    ok(builtinCalls > 0, 'a4 development: the disk reader is used', `${builtinCalls} getBuiltinModule calls`)
    // a5 — THE CAUSE, reproduced on HEAD's registry in development: a hot reload re-runs the catalog module, which calls
    // registerNamespace (English base: replaced) and registerLanguage(serverWords(new loader)) — dropped, because wordsOf already
    // stored the first words over the old loader. So English changes showed, other languages kept their first copy until a restart.
    reset()
    const headCode = (await esbuild.build({ absWorkingDir: headRoot, entryPoints: ['lib/i18n/registry.ts'], bundle: true, write: false, format: 'cjs', platform: 'node',
      define: { 'process.env.NODE_ENV': '"development"' }, external: ['next-intl'], logLevel: 'silent' })).outputFiles[0].text
    fs.writeFileSync(path.join(run, 'registry-head-development.cjs'), headCode)
    const H = require(path.join(run, 'registry-head-development.cjs'))
    const catalog = () => {   // what the generated catalog module does each time it is (re-)evaluated
      H.registerNamespace('probe', JSON.parse(fs.readFileSync(path.join(run, 'messages/ns/en-GB/probe.json'), 'utf8')), {})
      H.registerLanguage('probe', 'de-DE', H.serverWords(() => JSON.parse(fs.readFileSync(path.join(run, 'messages/ns/de-DE/probe.json'), 'utf8'))))
    }
    catalog(); H.namespaceMessages('de-DE', 'probe')
    editNs(); catalog()   // split has written the namespace files, Turbopack re-runs the catalog module
    const hDe = H.namespaceMessages('de-DE', 'probe'), hEn = H.namespaceMessages('en-GB', 'probe')
    ok(hDe.hello === 'Hallo' && hDe.added === 'New' && hEn.added === 'New',
      'a5 cause reproduced on HEAD in development: after a hot reload the English key shows; German keeps its first copy (old value, new key only in English)',
      `de "${hDe.hello}", added=${hDe.added}; en added=${hEn.added}`)
  } finally {
    process.getBuiltinModule = realGet; process.chdir(cwd)
    fs.rmSync(tmp, { recursive: true, force: true })
  }

  // a6 — the dev reader hands over messages in the SAME form as the bundle: next.config.ts precompiles every messages/ JSON with
  // icu-minify (next-intl's catalog loader) and the formatter is format-only, so a raw "{count}" would not format. The dev reader's
  // tree for real files must equal next-intl's own loader's output, leaf for leaf — prototypes too (React refuses null-prototype objects
  // across the server → client boundary; a first version of the reader returned icu-minify's plural objects as they come).
  ok(/precompile:\s*true/.test(read('next.config.ts')), 'a6 next.config.ts still precompiles messages (the dev reader compiles to match)')
  const devCode = (await esbuild.build({ absWorkingDir: REPO, entryPoints: ['lib/i18n/dev-files.ts'], bundle: true, write: false, format: 'cjs', platform: 'node',
    define: { 'process.env.NODE_ENV': '"development"' }, logLevel: 'silent' })).outputFiles[0].text
  const devTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-dev-reload-df-')); fs.writeFileSync(path.join(devTmp, 'dev-files.cjs'), devCode)
  const here = process.cwd(); process.chdir(REPO)
  try {
    const DF = require(path.join(devTmp, 'dev-files.cjs'))
    const { pathToFileURL } = require('url')
    const loaderPath = path.join(REPO, 'node_modules/next-intl/dist/esm/development/extractor/catalogLoader.js')
    const catalogLoader = (await import(pathToFileURL(loaderPath).href)).default
    const viaNextIntl = file => new Promise((resolve, reject) => catalogLoader.call({
      getOptions: () => ({ messages: { path: './messages', format: 'json', locales: 'infer', precompile: true } }),
      async: () => (err, out) => err ? reject(err) : resolve(JSON.parse(JSON.parse(out.match(/JSON\.parse\((.*)\);\s*$/s)[1]))),
      resourcePath: path.join(REPO, 'messages', file), rootContext: REPO,
    }, fs.readFileSync(path.join(REPO, 'messages', file), 'utf8')))
    const same = (a, b) => {
      if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return a === b
      if (Array.isArray(a) !== Array.isArray(b) || Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false   // a null prototype breaks React
      const ka = Object.keys(a), kb = Object.keys(b)
      return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && same(a[k], b[k]))
    }
    const leaves = t => Object.values(t).reduce((n, v) => n + (typeof v === 'object' && v !== null && !Array.isArray(v) ? leaves(v) : 1), 0)
    for (const file of ['en-GB.json', 'en-US.json', 'de-DE.json', 'fr-FR.json', 'ar-SA.json', 'ja-JP.json']) {
      const mine = DF.devMessageFile([file]), theirs = await viaNextIntl(file)
      const arrays = JSON.stringify(theirs).split('[').length - 1
      ok(!!mine && same(mine, theirs), `a6 messages/${file}: the dev reader's tree equals next-intl's precompiled import`, `${leaves(theirs)} messages, ${arrays} compiled-array nodes`)
    }
    const ns = DF.devNamespaceFile('de-DE', 'landingNew'), split = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/ns/de-DE/landingNew.json'), 'utf8'))
    const splitCompiled = await viaNextIntl('ns/de-DE/landingNew.json').catch(() => null)
    ok(!!ns && !!splitCompiled && same(ns, splitCompiled) && leaves(ns) === leaves(split), 'a6 devNamespaceFile(de-DE, landingNew) equals the compiled messages/ns/de-DE/landingNew.json (what split writes, as imported)')
  } finally { process.chdir(here); fs.rmSync(devTmp, { recursive: true, force: true }) }

  if (SHOW_DIFF) {
    console.log('\n── git diff HEAD -- lib/i18n/registry.ts lib/i18n/messages.ts ──')
    process.stdout.write(git('diff', 'HEAD', '--', ...LOADERS))
    console.log('\n── lib/i18n/dev-files.ts (new file) ──')
    process.stdout.write(read('lib/i18n/dev-files.ts'))
  }
}

// ── (b) live ──
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function page(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(300_000), headers: { 'cache-control': 'no-cache' } })
  return { status: res.status, html: await res.text() }
}
const stripLabel = html => (html.match(/<section[^>]*data-hg-section="feature-strip"[^>]*>/)?.[0].match(/aria-label="([^"]*)"/) ?? [])[1]
const unescape = s => s?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const jsonFile = f => path.join(REPO, 'messages', f)
function editJson(file, fn) {
  const before = fs.readFileSync(jsonFile(file), 'utf8'), obj = JSON.parse(before)
  if (JSON.stringify(obj, null, 2) + '\n' !== before) throw new Error(`messages/${file} is not plain 2-space JSON — not touching it`)
  fn(obj)
  fs.writeFileSync(jsonFile(file), JSON.stringify(obj, null, 2) + '\n')
}
const fingerprint = () => {
  const files = ['messages/en-GB.json', 'messages/de-DE.json', 'messages/ns/en-GB/landingNew.json', 'messages/ns/de-DE/landingNew.json', 'messages/ns/de-DE/landingNav.json']
  return Object.fromEntries(files.map(f => [f, fs.existsSync(path.join(REPO, f)) ? fs.readFileSync(path.join(REPO, f), 'utf8') : null]))
}
/** Reload until `want(label)` or ~60 s (a JSON change also makes Turbopack recompile the page's modules once). */
async function until(url, read, want) {
  let last
  for (let i = 0; i < 12; i++) { const p = await page(url); last = { status: p.status, value: read(p.html) }; if (p.status === 200 && want(last.value)) return { ...last, tries: i + 1 }; await sleep(5000) }
  return { ...last, tries: 12 }
}

async function partB() {
  console.log(`\n── (b) live, no restart — ${BASE} ──`)
  const UK = `${BASE}/dev/landing-preview?country=uk`, DE = `${BASE}/dev/landing-preview?country=de`
  const startPrint = fingerprint()
  const enOriginal = JSON.parse(startPrint['messages/en-GB.json']).landingNew.strip.label
  const deOriginal = JSON.parse(startPrint['messages/de-DE.json']).landingNew?.strip?.label
  const stamp = Date.now().toString(36)
  const EN_PROBE = `i18n-dev-reload EN probe ${stamp}`, DE_PROBE = `i18n-dev-reload DE-Probe ${stamp}`, NAV_PROBE = `i18n-dev-reload neuer Schluessel ${stamp}`
  ok(stripLabel((await page(UK)).html) === enOriginal, `b0 /dev/landing-preview?country=uk: strip label is the en words "${enOriginal}"`)
  ok(unescape(stripLabel((await page(DE)).html)) === deOriginal, `b0 ?country=de: strip label is the German words "${deOriginal}"`)
  try {
    // b1 — en: take the key out, then add it back with a probe value
    editJson('en-GB.json', o => { delete o.landingNew.strip.label }); console.log('  en-GB.json: landingNew.strip.label removed (no split, no restart)')
    const gone = await until(UK, h => stripLabel(h), v => v !== enOriginal)
    ok(gone.value !== enOriginal, 'b1 en key removed → gone from the next page (no restart)', `label now "${gone.value}", ${gone.tries} load(s)`)
    editJson('en-GB.json', o => { o.landingNew.strip.label = EN_PROBE }); console.log(`  en-GB.json: landingNew.strip.label added back as "${EN_PROBE}"`)
    const added = await until(UK, h => stripLabel(h), v => v === EN_PROBE)
    ok(added.value === EN_PROBE, 'b1 en key added → shows on the next page (no restart)', `${added.tries} load(s)`)
    // b2 — de: a brand-new key in a seeded namespace, and a changed value
    editJson('de-DE.json', o => { o.landingNav = o.landingNav ?? {}; o.landingNav.i18nDevReloadProbe = NAV_PROBE; o.landingNew.strip.label = DE_PROBE })
    console.log('  de-DE.json: landingNav.i18nDevReloadProbe added, landingNew.strip.label changed (no split)')
    const deNew = await until(DE, h => h.includes(NAV_PROBE) ? NAV_PROBE : null, v => v === NAV_PROBE)
    ok(deNew.value === NAV_PROBE, 'b2 de: a brand-new key (landingNav.i18nDevReloadProbe) is in the next ?country=de page (no restart)', `${deNew.tries} load(s)`)
    const deEdit = await until(DE, h => unescape(stripLabel(h)), v => v === DE_PROBE)
    ok(deEdit.value === DE_PROBE, 'b2 de: a changed German value shows on the next page (no restart)', `${deEdit.tries} load(s)`)
  } finally {
    editJson('en-GB.json', o => { o.landingNew.strip.label = enOriginal })
    // put the key back where it was: rebuild the strip object in its original key order
    editJson('en-GB.json', o => { const orig = JSON.parse(startPrint['messages/en-GB.json']).landingNew.strip; const cur = o.landingNew.strip; o.landingNew.strip = Object.fromEntries(Object.keys(orig).map(k => [k, cur[k]]).concat(Object.entries(cur).filter(([k]) => !(k in orig)))) })
    editJson('de-DE.json', o => {
      delete o.landingNav?.i18nDevReloadProbe
      if (o.landingNav && Object.keys(o.landingNav).length === 0 && !('landingNav' in JSON.parse(startPrint['messages/de-DE.json']))) delete o.landingNav
      if (deOriginal !== undefined) o.landingNew.strip.label = deOriginal
    })
    console.log('  restored')
  }
  const endPrint = fingerprint()
  for (const f of Object.keys(startPrint)) ok(endPrint[f] === startPrint[f], `b3 ${f} byte-identical to how it started`)
  const check = (() => { try { return execFileSync('node', ['scripts/split-messages.cjs', '--check'], { cwd: REPO, encoding: 'utf8' }).trim() } catch (e) { return `FAILED ${e.stdout}` } })()
  ok(check.startsWith('✓'), 'b3 split-messages --check', check)
  const back = await until(UK, h => stripLabel(h), v => v === enOriginal)
  ok(back.value === enOriginal, 'b3 the page shows the original en words again (no restart)', `${back.tries} load(s)`)
}

;(async () => {
  await partA()
  if (LIVE) await partB()
  else console.log('\n(b) skipped — run with --live once the dev server has been restarted on this change')
  console.log(failures ? `\n✗ ${failures} check(s) failed` : '\n✓ all checks passed')
  process.exit(failures ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
