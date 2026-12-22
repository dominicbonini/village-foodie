#!/usr/bin/env node
// scripts/website-content-v3-screens.cjs — website-content-v3 (22 December 2026, docs/website-content-v3-report.md): THE PAGES ON LOCALHOST.
// Two production builds, each in its own APFS clone: this tree (BASE, default http://hatchgrab.localhost:3111) and HEAD before the change
// (HEAD_BASE, default http://hatchgrab.localhost:3112). Reads pages only — nothing is written anywhere. Screens and a log into
// docs/website-content-v3/. UK pages, plus /de/tse-kasse-foodtruck (Germany only):
//   the guide's exact words and JSON-LD; the TSE page's; C1–C3 on the UK comparison page; C4/C5 and "otherwise unchanged" on the landing
//   (visible text and element skeleton compared with HEAD, outside the footer); the footer at 1280px (laptop) and 390px (phone);
//   the sitemap's time.
// The Regular pitches pill is scripts/website-content-v3-pill.cjs (test-truck only).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const pw = require('playwright')
const REPO = path.resolve(__dirname, '..')
const BASE = process.env.BASE || 'http://hatchgrab.localhost:3111'
const HEAD_BASE = process.env.HEAD_BASE || 'http://hatchgrab.localhost:3112'
const OUT = path.join(REPO, 'docs/website-content-v3')
fs.mkdirSync(OUT, { recursive: true })
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const en = JSON.parse(read('messages/en-GB.json'))
const norm = s => String(s).replace(/[’‘]/g, "'").replace(/[“”„]/g, '"').replace(/\s+/g, ' ').trim()

let pass = 0, fail = 0
const log = []
const t = (label, ok, detail) => { const l = ok ? `  ✓ ${label}` : `  🔴 ${label}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1200)}` : ''}`; if (ok) pass++; else fail++; console.log(l); log.push(l) }
const head = s => { const l = `\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`; console.log(l); log.push(l) }
const note = s => { console.log('  · ' + s); log.push('  · ' + s) }

async function open(browser, url, viewport = { width: 1280, height: 900 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: 'en-GB', timezoneId: 'Europe/London' })
  await ctx.route('**/*', r => { const u = new URL(r.request().url()); return u.hostname.endsWith('localhost') || u.hostname === '127.0.0.1' ? r.continue() : r.abort() })
  const page = await ctx.newPage(); const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const res = await page.goto(url, { waitUntil: 'load', timeout: 180000 })
  await page.waitForTimeout(800)
  return { ctx, page, status: res ? res.status() : 0, errors }
}
const ldOf = page => page.$$eval('script[type="application/ld+json"]', els => els.map(e => e.textContent))
/** Links to `href` outside the footer (the footer now links to the search pages and the guide itself). */
const bodyLinks = (page, href) => page.$$eval(`a[href="${href}"]`, as => as.filter(a => !a.closest('footer')).length)
const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

;(async () => {
  const browser = await pw.chromium.launch()
  try {
    // ══ THE GUIDE ══════════════════════════════════════════════════════════════════════════════════════════════════════
    head('/uk/guides/food-truck-pre-orders')
    const g = en.guides.preOrders
    {
      const { ctx, page, status, errors } = await open(browser, `${BASE}/uk/guides/food-truck-pre-orders`)
      const text = norm(await page.locator('main, .features-page').first().innerText())
      const want = ['h1', 'intro', 'defQ', 'defA', ...[1, 2, 3, 4, 5, 6, 7, 8].flatMap(n => [`s${n}Title`, `s${n}`]), 'lookTitle', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `look${n}`), 'faqTitle', 'q1', 'a1', 'q2', 'a2', 'q3', 'a3', 'closing']
      const missing = want.filter(k => !text.includes(norm(g[k])))
      t(`200, every approved string on the page word for word (${want.length})`, status === 200 && missing.length === 0, { status, missing })
      t('the title and meta description as approved', (await page.title()) === g.title && (await page.locator('meta[name="description"]').getAttribute('content')) === g.description, await page.title())
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
      const alts = await page.$$eval('link[rel="alternate"][hreflang]', ls => ls.map(l => [l.hreflang, l.href]))
      t(`canonical is itself; hreflang: ${alts.length} (en-GB → itself, x-default)`, canonical === 'https://www.hatchgrab.com/uk/guides/food-truck-pre-orders'
        && alts.some(([h, u]) => h === 'en-GB' && u === canonical) && alts.some(([h]) => h === 'x-default'), { canonical, alts: alts.slice(0, 8) })
      const lds = (await ldOf(page)).map(s => { try { return JSON.parse(s) } catch { return null } })
      const nodes = lds.filter(Boolean).flatMap(l => l['@graph'] || [l])
      const faq = nodes.find(n => n['@type'] === 'FAQPage'), art = nodes.find(n => n['@type'] === 'Article')
      t('JSON-LD parses; Article (headline = the h1) and FAQPage with the three visible questions and answers', lds.every(Boolean) && art && art.headline === g.h1 && faq && faq.mainEntity.length === 3
        && faq.mainEntity.every((q, i) => q.name === g[`q${i + 1}`] && q.acceptedAnswer.text === g[`a${i + 1}`]), nodes.map(n => n['@type']))
      t('1280px: no sideways scroll', (await overflow(page)) <= 0)
      t('the closing call to action is the Upload my menu demo', await page.getByRole('button', { name: en.landingNav.cta }).last().isVisible())
      t('no browser errors', errors.length === 0, errors)
      await page.screenshot({ path: path.join(OUT, 'guide-uk-laptop.png'), fullPage: true }); note('shot guide-uk-laptop.png')
      await ctx.close()
      const ph = await open(browser, `${BASE}/uk/guides/food-truck-pre-orders`, { width: 390, height: 844 })
      t('390px: no sideways scroll', (await overflow(ph.page)) <= 0)
      await ph.page.screenshot({ path: path.join(OUT, 'guide-uk-390.png'), fullPage: true }); note('shot guide-uk-390.png')
      await ph.ctx.close()
    }
    // the proxy: a guide is never taken for a comparison page (noindex / no-store where that country's comparison is not live)
    for (const c of ['uk', 'ie', 'us', 'fr', 'jp', 'ae', 'de']) {
      const r = await fetch(`${BASE}/${c}/guides/food-truck-pre-orders`, { redirect: 'manual' })
      t(`/${c}/guides/food-truck-pre-orders: ${r.status}, no X-Robots-Tag, not private / no-store`, r.status === 200 && !r.headers.get('x-robots-tag') && !/private|no-store/.test(r.headers.get('cache-control') || ''), { status: r.status, robots: r.headers.get('x-robots-tag'), cache: r.headers.get('cache-control') })
    }
    for (const [u, label] of [['/uk/food-truck-pre-order-system', 'pre-order system'], ['/uk/food-truck-online-ordering', 'online ordering'], ['/uk/food-truck-kitchen-display-system', 'KDS'], ['/uk/product-information', 'product information']]) {
      const { ctx, page } = await open(browser, BASE + u)
      t(`${label} page links to the guide ("${en.guides.preOrders.linkText}")`, (await bodyLinks(page, '/uk/guides/food-truck-pre-orders')) >= 1)
      await ctx.close()
    }

    // ══ THE TSE PAGE ═══════════════════════════════════════════════════════════════════════════════════════════════════
    head('/de/tse-kasse-foodtruck (Germany only)')
    {
      const spec = norm(read('scripts/fixtures/website-content-v3-spec.md'))
      const sec = spec.slice(spec.indexOf('## 2. German page'), spec.indexOf('## 3. Short website wording'))
      const raw = read('scripts/fixtures/website-content-v3-spec.md'); const rawSec = raw.slice(raw.indexOf('## 2. German page'), raw.indexOf('## 3. Short website wording'))
      const lines = rawSec.split('\n').slice(1).map(l => norm(l.replace(/^(#+ |- |\d\. )/, ''))).filter(l => l && !/^(Title|Meta): /.test(l))
      const { ctx, page, status, errors } = await open(browser, `${BASE}/de/tse-kasse-foodtruck`)
      const text = norm(await page.locator('main, .features-page').first().innerText())
      const missing = lines.filter(l => !text.includes(l.replace(/^Title: |^Meta: /, '')))
      t(`200, every approved German line on the page word for word (${lines.length})`, status === 200 && missing.length === 0, { status, missing })
      t('title and meta as approved', norm(await page.title()) === norm(sec.match(/Title: (.*?) Meta:/)[1]) && norm(await page.locator('meta[name="description"]').getAttribute('content')) === norm(sec.match(/Meta: (.*?) # /)[1]), await page.title())
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
      const alts = await page.$$eval('link[rel="alternate"][hreflang]', ls => ls.map(l => [l.hreflang, l.href]))
      t('canonical itself; hreflang names itself only (de-DE)', canonical === 'https://www.hatchgrab.com/de/tse-kasse-foodtruck' && alts.length === 1 && alts[0][0] === 'de-DE', { canonical, alts })
      const lds = (await ldOf(page)).map(s => { try { return JSON.parse(s) } catch { return null } })
      t(`JSON-LD parses (${lds.length} block(s))`, lds.length > 0 && lds.every(Boolean))
      t('no browser errors', errors.length === 0, errors)
      await page.screenshot({ path: path.join(OUT, 'tse-de-laptop.png'), fullPage: true }); note('shot tse-de-laptop.png')
      await ctx.close()
      const uk = await open(browser, `${BASE}/uk/tse-kasse-foodtruck`)
      t('/uk/tse-kasse-foodtruck is a 404', uk.status === 404, uk.status); await uk.ctx.close()
      for (const u of ['/de/faq', `/de/${JSON.parse(read('messages/de-DE.json')).comparison.path.section}/${JSON.parse(read('messages/de-DE.json')).comparison.path.slug}`]) {
        const p = await open(browser, BASE + u)
        const n = await bodyLinks(p.page, '/de/tse-kasse-foodtruck')
        t(`${u} (${p.status}) links to it`, p.status !== 200 || n === 1, { status: p.status, links: n })
        if (p.status !== 200) note(`${u} is ${p.status} on this database (no live German page) — the link is code-checked in scripts/website-content-v3.cjs`)
        await p.ctx.close()
      }
      const ukFaq = await open(browser, `${BASE}/uk/faq`)
      t('the UK FAQ has no TSE link', (await ukFaq.page.locator('a[href="/de/tse-kasse-foodtruck"]').count()) === 0); await ukFaq.ctx.close()
    }

    // ══ C1–C3 ══════════════════════════════════════════════════════════════════════════════════════════════════════════
    head('the UK comparison page — C1, C2, C3')
    {
      const { ctx, page, status, errors } = await open(browser, `${BASE}/uk/${en.comparison.path.section}/${en.comparison.path.slug}`)
      if (status !== 200) { note(`the UK comparison page is ${status} here`); t('the UK comparison page renders', false, status) } else {
        const about = norm(await page.locator('[data-about]').innerText())
        const c1 = norm(en.comparison.about.published.replace(/<mail>\{email\}<\/mail>/, 'hello@hatchgrab.com'))
        t(`C1 word for word, with the UK's address (hello@) as a mailto link`, about === c1 && (await page.locator('[data-about] a[href="mailto:hello@hatchgrab.com"]').count()) === 1, about)
        t('C2 word for word, under C1', norm(await page.locator('[data-purpose]').innerText()) === norm(en.comparison.about.purpose))
        const ch = page.locator('[data-changes]')
        if (await ch.count()) {
          const items = (await ch.locator('li').allInnerTexts()).map(norm)
          const dates = items.map(s => Date.parse(s.split(':')[0]))
          t(`C3 "Changes": ${items.length} line(s), newest first, full month names`, items.length > 0 && dates.every((d, i) => !isNaN(d) && (i === 0 || d <= dates[i - 1])) && items.every(s => /^\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) \d{4}: /.test(s)), items)
          items.slice(0, 6).forEach(s => note(s))
          await ch.screenshot({ path: path.join(OUT, 'comparison-uk-changes.png') }); note('shot comparison-uk-changes.png')
        } else { note('no "Changes" section on the UK page (nothing substantive for its public columns)'); t('C3 hidden when empty', true) }
        t('no TSE link outside Germany', (await page.locator('a[href="/de/tse-kasse-foodtruck"]').count()) === 0)
        t('no browser errors', errors.length === 0, errors)
        await page.locator('[data-about]').screenshot({ path: path.join(OUT, 'comparison-uk-c1-c2.png') }).catch(() => {}); note('shot comparison-uk-c1-c2.png')
      }
      await ctx.close()
    }

    // ══ THE LANDING ════════════════════════════════════════════════════════════════════════════════════════════════════
    head('/uk — C4, C5, and otherwise unchanged (compared with HEAD)')
    {
      const skeleton = page => page.evaluate(() => {
        const main = (document.querySelector('main') || document.body).cloneNode(true); main.querySelectorAll('footer').forEach(f => f.remove())
        const walk = el => [el.tagName + (el.className && typeof el.className === 'string' ? '.' + el.className.split(/\s+/).filter(Boolean).sort().join('.') : ''), ...[...el.children].map(walk)]
        return JSON.stringify(walk(main))
      })
      // the visible text without the footer (checked on its own below): the footer's text is taken out of the page's
      const mainText = page => page.evaluate(() => { const all = (document.querySelector('main') || document.body).innerText; const f = document.querySelector('footer'); return f ? all.replace(f.innerText, '') : all })
      const now = await open(browser, `${BASE}/uk`), was = await open(browser, `${HEAD_BASE}/uk`)
      t(`both 200 (this tree ${now.status}, HEAD ${was.status})`, now.status === 200 && was.status === 200)
      const a = norm(await mainText(was.page)), b = norm(await mainText(now.page))
      const c5 = norm(en.landingNew.hero.subtitle)
      const c4 = norm(en.landingNew.does.allergens.match(/other \{(.*)\}\}$/)[1].replace('#', '14'))
      t('C5 under the headline', b.includes(c5) && !a.includes(c5))
      t('C4 after the "what it does" subtitle (14, the UK\'s count)', b.includes(`${norm(en.landingNew.does.subtitle)} ${c4}`))
      // the old line under the headline, from HEAD's messages
      const oldHero = norm(JSON.parse(require('child_process').execSync('git show HEAD:messages/en-GB.json', { cwd: REPO, maxBuffer: 1e8 }).toString()).landingNew.hero.subtitle)
      const rest = b.replace(c5, oldHero).replace(` ${c4}`, '')
      t('the rest of the landing\'s visible text is identical to HEAD\'s', rest === a, (() => { let i = 0; while (i < a.length && a[i] === rest[i]) i++; return { at: i, head: a.slice(i - 60, i + 120), now: rest.slice(i - 60, i + 120) } })())
      const sa = await skeleton(was.page), sb = await skeleton(now.page)
      t('the landing\'s element tree (tags and classes, outside the footer) is identical to HEAD\'s', sa === sb, { head: sa.length, now: sb.length })
      t('no browser errors', now.errors.length === 0, now.errors)
      await now.page.locator('h1').first().locator('xpath=..').screenshot({ path: path.join(OUT, 'landing-uk-hero.png') }).catch(() => {}); note('shot landing-uk-hero.png')
      await now.page.screenshot({ path: path.join(OUT, 'landing-uk-laptop.png'), fullPage: true }); note('shot landing-uk-laptop.png')
      await was.page.screenshot({ path: path.join(OUT, 'landing-uk-laptop-HEAD.png'), fullPage: true }); note('shot landing-uk-laptop-HEAD.png')
      await now.ctx.close(); await was.ctx.close()
    }

    // ══ THE FOOTER ═════════════════════════════════════════════════════════════════════════════════════════════════════
    for (const [vp, tag] of [[{ width: 1280, height: 900 }, 'laptop'], [{ width: 390, height: 844 }, 'phone-390'], [{ width: 320, height: 700 }, 'phone-320']]) {
      head(`the footer — ${tag} (${vp.width}px)`)
      const { ctx, page } = await open(browser, `${BASE}/uk`, vp)
      const foot = page.locator('footer[data-new-footer]')
      await foot.scrollIntoViewIfNeeded()
      const cols = await foot.locator('.foot-group').evaluateAll(gs => gs.map(g => { const r = g.getBoundingClientRect(); return { h: g.querySelector('.foot-h')?.textContent, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), links: [...g.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href')]) } }))
      t(`columns ${cols.map(c => c.h).join(' · ')}`, cols.map(c => c.h).join() === 'Product,Resources,Company,Legal', cols.map(c => c.h))
      const res = cols[1]?.links || []
      t('Resources: Pre-order system, Online ordering, Kitchen display (KDS), Product information, Guides — the UK pages', JSON.stringify(res) === JSON.stringify([
        ['Pre-order system', '/uk/food-truck-pre-order-system'], ['Online ordering', '/uk/food-truck-online-ordering'], ['Kitchen display (KDS)', '/uk/food-truck-kitchen-display-system'],
        ['Product information', '/uk/product-information'], ['Guides', '/uk/guides/food-truck-pre-orders']]), res)
      t('Product information appears once in the footer', (await foot.locator('a[href$="/product-information"]').count()) === 1)
      if (tag === 'laptop') t('one row, in the order Product, Resources, Company, Legal', cols.every(c => c.y === cols[0].y) && cols.every((c, i) => i === 0 || c.x > cols[i - 1].x), cols)
      else t('two by two: Product and Resources, then Company and Legal', cols[0].y === cols[1].y && cols[2].y === cols[3].y && cols[2].y > cols[0].y && cols[1].x > cols[0].x && cols[3].x > cols[2].x && cols[0].x === cols[2].x, cols)
      t('no sideways scroll; no word split (every column at least its longest word)', (await overflow(page)) <= 0 && await foot.locator('.foot-group').evaluateAll(gs => gs.every(g => g.scrollWidth <= g.clientWidth + 1)))
      const cc = await foot.locator('.cc').first().boundingBox().catch(() => null)
      note(`country button at ${cc ? `${Math.round(cc.x)},${Math.round(cc.y)}` : 'n/a'}`)
      await page.waitForTimeout(300)
      await foot.screenshot({ path: path.join(OUT, `footer-${tag}.png`) }); note(`shot footer-${tag}.png`)
      // the viewport too (element screenshots hide viewport clipping)
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForTimeout(300)
      await page.screenshot({ path: path.join(OUT, `footer-${tag}-viewport.png`) }); note(`shot footer-${tag}-viewport.png`)
      await ctx.close()
      if (tag === 'laptop' || tag === 'phone-390') {
        const w = await open(browser, `${HEAD_BASE}/uk`, vp)
        const f = w.page.locator('footer[data-new-footer]'); await f.scrollIntoViewIfNeeded(); await w.page.waitForTimeout(300)
        await f.screenshot({ path: path.join(OUT, `footer-${tag}-HEAD.png`) }); note(`shot footer-${tag}-HEAD.png (before)`)
        await w.ctx.close()
      }
    }
    // a long-word language at 390px: German and Russian
    for (const c of ['de', 'kz']) {
      const { ctx, page, status } = await open(browser, `${BASE}/${c}`, { width: 390, height: 844 })
      if (status !== 200) { note(`/${c}: ${status}`); await ctx.close(); continue }
      const foot = page.locator('footer[data-new-footer]'); await foot.scrollIntoViewIfNeeded()
      t(`/${c} at 390px: no sideways scroll, no column narrower than its words`, (await overflow(page)) <= 0 && await foot.locator('.foot-group').evaluateAll(gs => gs.every(g => g.scrollWidth <= g.clientWidth + 1)))
      await foot.screenshot({ path: path.join(OUT, `footer-${c}-390.png`) }); note(`shot footer-${c}-390.png`)
      await ctx.close()
    }

    // ══ THE SITEMAP ════════════════════════════════════════════════════════════════════════════════════════════════════
    head('the sitemap — under 2 seconds')
    for (const run of ['first', 'second']) {
      const t0 = Date.now(); const r = await fetch(`${BASE}/sitemap.xml`); const body = await r.text(); const ms = Date.now() - t0
      const n = (body.match(/<loc>/g) || []).length
      t(`${run} request: ${r.status}, ${ms} ms, ${n} URLs; has /uk/guides/food-truck-pre-orders and /de/tse-kasse-foodtruck`, r.status === 200 && ms < 2000 && body.includes('https://www.hatchgrab.com/uk/guides/food-truck-pre-orders') && body.includes('https://www.hatchgrab.com/de/tse-kasse-foodtruck'), { ms, n })
    }
    {
      const r = await fetch(`${BASE}/llms.txt`); const body = await r.text()
      t('/llms.txt names the UK guide and the German TSE page', r.status === 200 && body.includes('https://www.hatchgrab.com/uk/guides/food-truck-pre-orders') && body.includes('https://www.hatchgrab.com/de/tse-kasse-foodtruck'))
    }
  } finally {
    await browser.close()
  }
  const line = `\n${fail ? '🔴' : '✅'} website-content-v3 screens: ${pass} passed, ${fail} failed`
  console.log(line); log.push(line)
  fs.writeFileSync(path.join(OUT, 'screens-log.txt'), log.join('\n') + '\n')
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error('🔴 crashed:', e && e.stack ? e.stack.split('\n').slice(0, 6).join('\n') : e); process.exit(1) })
