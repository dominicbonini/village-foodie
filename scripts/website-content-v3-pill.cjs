#!/usr/bin/env node
// scripts/website-content-v3-pill.cjs — website-content-v3 (22 December 2026, docs/website-content-v3-report.md; Open items 112): THE REGULAR
// PITCHES PILL on test-truck ONLY (refuses any other truck), against a production build of this tree (BASE, default
// http://hatchgrab.localhost:3111). Manage's API runs in-process with the current source (as scripts/repeat-events-screens.cjs), reading
// only. Needs a halted pitch: run `KEEP=1 scripts/_repeat-events-live.cjs` first (its "RP Weekly Green" is stopped today with a later
// date that has an order), and the live script again without KEEP afterwards to clean up. Screens into docs/website-content-v3/.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const { dbUrl, scrub, loadPg, withoutSslmode } = require('./db-migrate.cjs')
const pw = require('playwright')
process.env.NODE_ENV = 'production'   // the in-process route's messages as the compiled catalogue (a bundle outside Next cannot use the dev reload)
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3111'
const OUT = path.join(REPO, 'docs/website-content-v3')
fs.mkdirSync(OUT, { recursive: true })
const TRUCK = 'test-truck'
const NATIVE_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 HatchGrabNativeApp'

let pass = 0, fail = 0, shots = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 900)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { console.log('  · ' + s); log.push('  · ' + s) }
async function ro(sql, params = []) {
  const url = dbUrl(); const { Client } = loadPg()
  const c = new Client({ connectionString: withoutSslmode(url), ssl: { rejectUnauthorized: false }, statement_timeout: 60000 })
  await c.connect()
  try { await c.query('begin read only'); return (await c.query(sql, params)).rows } catch (e) { throw new Error(scrub(e.message, url)) } finally { await c.query('rollback').catch(() => {}); await c.end() }
}
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init = {}) => {
  const u = new URL(typeof input === 'string' ? input : input.url)
  if (u.host === new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host || u.hostname.endsWith('localhost')) return realFetch(input, init)
  return new Response('{}', { status: 503 })
}

async function app() {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const out = path.join(REPO, 'node_modules/.cache/website-content-v3/pill-app.cjs')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const GRANT = "(truck.id === 'test-truck' ? { ok: true, role: 'owner', userId: null, operatorId: null, via: 'admin' } : { ok: false, status: 403, code: 'no_truck_access', error: 'not test-truck' }) as any"
  await esbuild.build({
    stdin: { contents: "export { GET as manageGET, POST as managePOST } from '@/app/api/manage/route'", resolveDir: REPO, loader: 'ts' },
    bundle: true, platform: 'node', format: 'cjs', outfile: out, packages: 'external', alias: { '@': REPO }, logLevel: 'error', target: 'node20', jsx: 'automatic',
    loader: { '.json': 'json', '.css': 'empty' },
    plugins: [{ name: 'website-content-v3-pill', setup(b) {
      b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'so', namespace: 'stub' }))
      b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'nh', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: a.path === 'so' ? '' : 'export async function cookies(){return {get(){return undefined},getAll(){return []},set(){}}}\nexport async function headers(){return new Map()}', loader: 'js' }))
      b.onLoad({ filter: /app\/api\/manage\/route\.ts$/ }, () => {
        const src = fs.readFileSync(path.join(REPO, 'app/api/manage/route.ts'), 'utf8')
        if (src.split('await resolveTruckAccess(req, truck)').length - 1 !== 2) throw new Error('the manage access lines moved')
        return { contents: src.split('await resolveTruckAccess(req, truck)').join(GRANT), loader: 'ts' }
      })
    } }],
  })
  return require(out)
}
const hideDevBadge = async page => page.addStyleTag({ content: 'nextjs-portal{display:none!important}' }).catch(() => {})
async function shot(page, name, opts = {}) {
  await hideDevBadge(page); await page.waitForTimeout(300)
  const file = path.join(OUT, `${name}.png`)
  if (opts.el) await opts.el.screenshot({ path: file }); else await page.screenshot({ path: file, fullPage: !!opts.full })
  shots++; note(`shot ${name}.png`)
}

;(async () => {
  const [truck] = await ro('select id, dashboard_token from trucks where id = $1', [TRUCK])
  if (!truck || truck.id !== TRUCK) throw new Error('test-truck not found — refusing')
  const token = truck.dashboard_token
  const A = await app()
  const { NextRequest } = require(path.join(REPO, 'node_modules/next/server'))
  const quiet = console.log; const qw = console.warn
  const inproc = async (fn, url, init) => { console.log = () => {}; console.warn = () => {}; try { const r = await fn(new NextRequest(url, init)); return { status: r.status, text: await r.text() } } finally { console.log = quiet; console.warn = qw } }
  const manageGet = async () => { const m = await inproc(A.manageGET, `http://localhost:3000/api/manage?token=${encodeURIComponent(token)}`); const j = JSON.parse(m.text); j.ownerEmail = 'owner@example.test'; j.pendingEmailChange = null; return j }
  const managePost = async body => inproc(A.managePOST, 'http://localhost:3000/api/manage', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })
  const browser = await pw.chromium.launch()
  const posts = []
  async function managePage(viewport, label, q = '?tab=schedule') {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, userAgent: NATIVE_UA, locale: 'en-GB', timezoneId: 'Europe/London', serviceWorkers: 'block' })
    await ctx.addInitScript("try{localStorage.setItem('hg_trial_reminder_shown', new Date().toDateString())}catch(e){}")
    const page = await ctx.newPage(); const errors = []
    page.on('pageerror', e => errors.push(e.message))
    page.on('dialog', d => { d.dismiss().catch(() => {}) })
    await page.route('**/*', async route => {
      try {
        const req = route.request(); const u = new URL(req.url())
        if (!(u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1')) return route.abort()
        const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: typeof b === 'string' ? b : JSON.stringify(b) })
        if (u.pathname === '/api/manage') {
          if (req.method() === 'GET') return json(await manageGet())
          const b = JSON.parse(req.postData() || '{}'); posts.push(b.action)
          const r = await managePost({ ...b, token }); return json(r.text, r.status)
        }
        return route.continue()
      } catch { /* closed */ }
    })
    await page.goto(`${BASE}/manage/${token}${q}`, { waitUntil: 'domcontentloaded', timeout: 180000 })
    await page.getByRole('tab', { name: /^Events$/ }).first().waitFor({ timeout: 180000 }).catch(async e => { await page.screenshot({ path: path.join(OUT, `debug-${label}.png`), fullPage: true }); throw e })
    await page.waitForTimeout(1500); await hideDevBadge(page)
    return { ctx, page, errors }
  }
  const STOPPED = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8')).regularPitches.panel.stopped
  try {
    const list = JSON.parse((await managePost({ token, action: 'list_pitches' })).text).pitches || []
    const halted = list.filter(p => p.halted), ended = list.filter(p => p.stopped), active = list.filter(p => !p.stopped)
    note(`test-truck: ${active.length} active (${halted.length} stopped with a later order date), ${ended.length} ended`)
    t('a halted pitch to show (KEEP=1 live run)', halted.length >= 1, list.map(p => [p.venue_name, p.halted, p.stopped]))
    for (const [vp, tag] of [[{ width: 1280, height: 900 }, 'laptop'], [{ width: 390, height: 844 }, 'phone-390']]) {
      head(`the Regular pitches pill — ${tag}`)
      const { ctx, page, errors } = await managePage(vp, `pill-${tag}`)
      await page.getByRole('tab', { name: /^Regular pitches/ }).click()
      const panel = page.locator('[data-pitches-panel]'); await panel.waitFor({ timeout: 30000 }); await page.waitForTimeout(800)
      const h = halted[0]
      const card = panel.locator('[data-pitch-card]', { hasText: h.venue_name }).filter({ hasText: STOPPED }).first()
      const ct = await card.innerText()
      t(`the stopped card: "${ct.split('\n').filter(l => /Stopped|Next:/.test(l)).join(' / ')}" — "Stopped", "Next: <date>", no Edit / Stop buttons`, /Stopped/.test(ct) && /Next: /.test(ct) && (await card.getByRole('button').count()) === 0, ct)
      const firstEnded = await panel.evaluate(el => { const cards = [...el.querySelectorAll('[data-pitch-card]')]; const i = cards.findIndex(c => c.hasAttribute('data-ended')); return { i, n: cards.length, inDetails: i < 0 || !!cards[i].closest('details') } })
      t('active pitches first; every ended pitch inside the folded section', firstEnded.inDetails && (await panel.locator(':scope > [data-pitch-card][data-ended]').count()) === 0, firstEnded)
      const sum = panel.locator('[data-ended-section] > summary')
      const sumText = (await sum.innerText()).replace(/▶/g, '').replace(/\s+/g, ' ').trim()
      t(`"${sumText}" at the bottom, folded`, sumText === `Ended (${ended.length})` && !(await panel.locator('[data-ended-section]').evaluate(d => d.open))
        && await panel.evaluate(el => el.querySelector('[data-ended-section]') === [...el.children].filter(c => c.matches('[data-pitch-card], details')).pop()))
      await card.scrollIntoViewIfNeeded(); await shot(page, `pill-${tag}-stopped`, { el: card })
      await sum.scrollIntoViewIfNeeded(); await shot(page, `pill-${tag}-folded`)
      await sum.click(); await page.waitForTimeout(400)
      t('opening it lists the ended pitches ("Ended <date>", no buttons)', (await panel.locator('[data-ended-section] [data-pitch-card][data-ended]').count()) === ended.length && (await panel.locator('[data-ended-section] [data-pitch-card] button').count()) === 0)
      await shot(page, `pill-${tag}-ended-open`)
      t('no browser errors', errors.length === 0, errors)
      await ctx.close()
    }
  } finally { await browser.close() }
  const line = `\n${fail ? '🔴' : '✅'} website-content-v3 pill: ${pass} passed, ${fail} failed (${shots} screens)`
  console.log(line); log.push(line)
  fs.writeFileSync(path.join(OUT, 'pill-log.txt'), log.join('\n') + '\n')
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴 crashed:', e && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : e); process.exit(1) })
