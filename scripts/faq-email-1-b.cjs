// scripts/faq-email-1-b.cjs — faq-email-1 PART B: {email} (run through scripts/faq-email-1-screens.cjs, or alone:
//   node scripts/faq-email-1-b.cjs).  READ ONLY: selects from the database (service role, env loaded the Next way; no value printed),
//   nothing is written.
//   B1 · the address table: every country in country_settings (switched on or off) → countryEmail(locale, mail_aliases), written to
//        docs/faq-email-1/address-table.md.
//   B2 · the FAQ check over the REAL world (lib/admin/faq-store.ts serviceFaqStore.world(): catalogue, 210 switched-on countries,
//        app flags, aliases): every question with a literal @hatchgrab.com address listed; each one with the address replaced by
//        {email} (every other character kept) passes checkItem in every country where it shows, and reads the right address in
//        GB, ES, FR, DE, BR, TR (MX is switched off — its address from the table); every other question's check is unchanged.
//   B3 · the admin's list of live values names {email}; /llms.txt's FAQ is the UK one (hello@).
//   B4 · (FAQ_EMAIL_PAGES=1, once the answer is changed in the database) the public FAQ pages on the dev server: /uk /es /mx /fr /de /br
//        /tr, each page's visible answer, its FAQPage JSON-LD, and /llms.txt — screenshots in docs/faq-email-1/b-*.png.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs')
const os = require('os')
const path = require('path')
const REPO = path.join(__dirname, '..')
const OUT = path.join(REPO, 'docs/faq-email-1')
const DEV = process.env.FAQ_EMAIL_DEV || 'http://localhost:3000'
const ADDRESS = /[a-z0-9._%+-]+@hatchgrab\.com/gi
const SHOW = ['GB', 'ES', 'MX', 'FR', 'DE', 'BR', 'TR']

async function load() {
  require(path.join(REPO, 'node_modules/@next/env')).loadEnvConfig(REPO, false, { info() {}, error() {} })
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const res = await esbuild.build({
    stdin: { contents: [
      "export { serviceFaqStore } from '@/lib/admin/faq-store'",
      "export { checkItem } from '@/lib/faq/check'",
      "export { resolveItem, resolveText, TOKEN_HELP, previewLocaleOf } from '@/lib/faq/live-values'",
      "export { countryEmail, languageOf } from '@/lib/contact-address'",
      "export { readMailAliases } from '@/lib/contact-address-server'",
      "export { ALIAS_LANGUAGE } from '@/lib/inbox/aliases'",
      "export { supabase } from '@/lib/supabase'",
    ].join('\n'), resolveDir: REPO, loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'cjs', target: 'node20', logLevel: 'silent', alias: { '@': REPO },
    loader: { '.json': 'json' }, external: ['react', 'react-dom', 'next', 'next/*', '@supabase/supabase-js'],
    plugins: [{ name: 'so', setup(b) { b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 's' })); b.onLoad({ filter: /.*/, namespace: 's' }, () => ({ contents: '', loader: 'js' })) } }],
  })
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'faq-email-1-b-')), 'b.cjs')
  fs.writeFileSync(file, res.outputFiles[0].text)
  const Module = require('module')
  const m = new Module(file); m.filename = file; m.paths = Module._nodeModulePaths(REPO); m._compile(res.outputFiles[0].text, file)
  return m.exports
}

async function partB(browsers, { t, head }) {
  head('B · {email}')
  const L = await load()
  const { data: all, error } = await L.supabase.from('country_settings').select('country_code, name, locale, enabled').order('name')
  if (error) throw new Error(error.message)
  const aliases = await L.readMailAliases()
  t(`the mail aliases list reads (${aliases.length} addresses)`, aliases.length > 0 && aliases.includes('hola@hatchgrab.com'))

  // ── B1 · the table ──
  const rows = all.map(c => ({ code: c.country_code, name: c.name, locale: c.locale, on: c.enabled, lang: L.languageOf(c.locale), email: L.countryEmail(c.locale, aliases) }))
  const byEmail = new Map(); for (const r of rows) byEmail.set(r.email, [...(byEmail.get(r.email) ?? []), r])
  const md = ['| Address | Countries (code · locale) |', '|---|---|',
    ...[...byEmail.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([e, rs]) => `| ${e} (${rs.length}) | ${rs.map(r => `${r.name} (${r.code} · ${r.locale}${r.on ? '' : ' · switched off'})`).join(', ')} |`)]
  const languagesWithAlias = new Set(Object.values(L.ALIAS_LANGUAGE))
  const unusedAliases = Object.entries(L.ALIAS_LANGUAGE).filter(([, lang]) => !rows.some(r => r.lang === lang)).map(([a, lang]) => `${a}@ (${lang})`)
  const noAliasLangs = [...new Set(rows.filter(r => !languagesWithAlias.has(r.lang) && r.lang !== 'en').map(r => r.lang))].sort()
  fs.mkdirSync(OUT, { recursive: true })
  fs.writeFileSync(path.join(OUT, 'address-table.md'), [`# faq-email-1 — the address each country's FAQ gives (${rows.length} countries, ${rows.filter(r => r.on).length} switched on)`, '',
    "Rule: the country's language (first part of country_settings.locale) → that language's alias (lib/inbox/aliases.ts ALIAS_LANGUAGE), only if it is in outreach_settings 'mail_aliases'; else hello@hatchgrab.com.", '',
    ...md, '', `Aliases no country reads: ${unusedAliases.join(', ') || 'none'}.`, `Non-English languages with no alias (→ hello@): ${noAliasLangs.join(', ')}.`, ''].join('\n'))
  const want = { GB: 'hello@hatchgrab.com', ES: 'hola@hatchgrab.com', MX: 'hola@hatchgrab.com', FR: 'bonjour@hatchgrab.com', DE: 'hallo@hatchgrab.com', BR: 'ola@hatchgrab.com', TR: 'merhaba@hatchgrab.com' }
  for (const cc of SHOW) t(`table: ${cc} → ${want[cc]}`, rows.find(r => r.code === cc)?.email === want[cc], rows.find(r => r.code === cc))
  t('table: every English-language country → hello@', rows.filter(r => r.lang === 'en').every(r => r.email === 'hello@hatchgrab.com'))
  t('table: every address given is hello@ or in the aliases list', rows.every(r => r.email === 'hello@hatchgrab.com' || aliases.includes(r.email)))
  t('rule: an alias missing from the list falls back to hello@ (hola@ taken out → ES hello@)', L.countryEmail('es-ES', aliases.filter(a => a !== 'hola@hatchgrab.com')) === 'hello@hatchgrab.com' && L.countryEmail('es-ES', []) === 'hello@hatchgrab.com')
  t('rule: no admin@/billing@/privacy@/support@/tester@ is ever chosen', !rows.some(r => /^(admin|billing|privacy|support|tester)@/.test(r.email)))

  // ── B2 · the check over the real world ──
  const world = await L.serviceFaqStore.world()
  const items = await L.serviceFaqStore.items()
  t(`the real world: ${world.countries.length} switched-on countries, aliases loaded`, world.countries.length === rows.filter(r => r.on).length && world.aliases.length === aliases.length)
  const withAddr = items.filter(i => /@hatchgrab\.com/i.test(`${i.answerEn}\n${i.answerSinglePlanEn ?? ''}`))
  const changed = withAddr.map(i => ({ ...i, answerEn: i.answerEn.replace(ADDRESS, '{email}'), answerSinglePlanEn: i.answerSinglePlanEn?.replace(ADDRESS, '{email}') ?? null }))
  console.log(`    questions with a literal address: ${withAddr.length} — ${withAddr.map(i => `${i.id} (${i.status}) "${i.questionEn}"`).join('; ')}`)
  const already = items.filter(i => /\{email\}/.test(`${i.answerEn}\n${i.answerSinglePlanEn ?? ''}`))
  for (const [i, c] of (changed.length ? withAddr.map((w, k) => [w, changed[k]]) : already.map(a => [a, a]))) {
    const r = L.checkItem(c, world)
    t(`"${i.questionEn}" with {email}: the check passes in every country where it shows (${r.shownCount})`, r.ok && r.shownCount > 0, r.sentences)
    t(`"${i.questionEn}": only the address changed, every other character kept`, c.answerEn.replace('{email}', 'X') === i.answerEn.replace(ADDRESS, 'X') || c === i)
    for (const cc of SHOW) {
      const country = world.countries.find(x => x.settings.countryCode === cc)
      if (!country) { t(`${cc} is switched off — not in the FAQ world (its address in the table: ${rows.find(r => r.code === cc)?.email})`, cc === 'MX'); continue }
      const res = L.resolveItem(c, world, country, country.settings.locale)
      t(`"${i.questionEn}" in ${cc} (English words) reads ${want[cc]}`, res.shown && res.text.includes(want[cc]) && !res.problems.length, res)
    }
  }
  const before = items.map(i => [i.id, L.checkItem(i, world).ok])
  const after = items.map(i => { const c = changed.find(x => x.id === i.id) ?? i; return [i.id, L.checkItem(c, world).ok] })
  t('no other question\'s check changes', JSON.stringify(before.filter(([id]) => !withAddr.some(w => w.id === id))) === JSON.stringify(after.filter(([id]) => !withAddr.some(w => w.id === id))))

  // ── B3 ──
  t('the admin\'s list of live values names {email}', L.TOKEN_HELP.some(([tok]) => tok === '{email}'))
  const gb = world.countries.find(x => x.settings.countryCode === 'GB')
  t('/llms.txt resolves the FAQ for GB (app/llms.txt/route.ts landingFaq(gb)) → hello@', L.resolveText('Email us at {email}.', world, gb, 'en-GB').text === 'Email us at hello@hatchgrab.com.')

  // ── B4 · the public pages (after the database change) ──
  if (process.env.FAQ_EMAIL_PAGES !== '1') { console.log('    (B4 public pages skipped — FAQ_EMAIL_PAGES=1 once the answer holds {email})'); return }
  const seg = { GB: 'uk', ES: 'es', MX: 'mx', FR: 'fr', DE: 'de', BR: 'br', TR: 'tr' }
  const Q = withAddr[0] ?? already[0]
  const [, wk] = browsers.find(([n]) => n === 'webkit')
  for (const cc of SHOW) {
    const res = await fetch(`${DEV}/${seg[cc]}/faq`, { headers: { host: 'hatchgrab.localhost:3000' }, redirect: 'manual' })
    const html = res.status === 200 ? await res.text() : ''
    const lds = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map(m => { try { return JSON.parse(m[1]) } catch { return null } })
    const faqLd = JSON.stringify(lds).match(/"FAQPage"/) ? JSON.stringify(lds) : ''
    if (cc === 'MX') { t(`/mx/faq: Mexico is switched off — no FAQ page (status ${res.status})`, res.status !== 200 || !html.includes('@hatchgrab.com')); continue }
    const others = Object.values(want).filter(e => e !== want[cc])
    t(`/${seg[cc]}/faq (${res.status}): the page shows ${want[cc]} and no other country's address`, html.includes(want[cc]) && !others.some(e => html.includes(e)), { status: res.status })
    t(`/${seg[cc]}/faq: the FAQPage structured data carries ${want[cc]}`, faqLd.includes(want[cc]))
    t(`/${seg[cc]}/faq: no {email} left unfilled`, !html.includes('{email}'))
    const ctx = await wk.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    await page.goto(`http://hatchgrab.localhost:3000/${seg[cc]}/faq`, { waitUntil: 'networkidle' }).catch(() => {})
    const det = page.locator('details', { hasText: want[cc] }).first()
    if (await det.count()) {
      await det.evaluate(d => { d.open = true; d.scrollIntoView({ block: 'center' }) })
      await page.waitForTimeout(250)
      await det.screenshot({ path: path.join(OUT, `b-faq-${seg[cc]}.png`) })
      t(`/${seg[cc]}/faq: the open question shows ${want[cc]} (screenshot b-faq-${seg[cc]}.png)`, (await det.textContent()).includes(want[cc]))
    } else t(`/${seg[cc]}/faq: the question with the address is on the page`, false, Q?.questionEn)
    await ctx.close()
  }
  const llms = await (await fetch(`${DEV}/llms.txt`, { headers: { host: 'hatchgrab.localhost:3000' } })).text()
  const faqPart = llms.slice(llms.indexOf('FAQ'))
  t('/llms.txt: the FAQ section gives hello@hatchgrab.com and no alias', faqPart.includes('hello@hatchgrab.com') && !Object.values(want).filter(e => e !== 'hello@hatchgrab.com').some(e => llms.includes(e)) && !llms.includes('{email}'))
  fs.writeFileSync(path.join(OUT, 'b-llms-faq.txt'), faqPart.split('\n').filter(l => /hatchgrab\.com|^#|^\*\*|^- /.test(l)).slice(0, 60).join('\n'))
}

module.exports = { partB }

if (require.main === module) {
  let pass = 0, fail = 0
  const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 1200)}` : '')) } }
  ;(async () => {
    const pw = process.env.FAQ_EMAIL_PAGES === '1' ? require(path.join(REPO, 'node_modules/playwright')) : null
    const browsers = pw ? [['webkit', await pw.webkit.launch()]] : []
    try { await partB(browsers, { t, head: s => console.log(`\n── ${s}`) }) } finally { for (const [, b] of browsers) await b.close() }
    console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0)
  })().catch(e => { console.error(e); process.exit(2) })
}
