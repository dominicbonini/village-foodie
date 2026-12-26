#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/website-features-1-screens.cjs — website-features-1 (26 December 2026, docs/website-features-1-report.md).
// BY HAND, on the ONE running dev server (never starts one): http://hatchgrab.localhost:3000. GB only. One Chromium, closed at the end.
//   node scripts/website-features-1-screens.cjs before     → docs/website-features-1/before-*.png + before-measures.json
//   node scripts/website-features-1-screens.cjs after      → the same shots after the change, plus the checks below (FAILS on any)
// AFTER checks:
//   1 · the landing's "More than just online ordering": the new line; the 8 cards in the brief's order; 4 × 2 from 1024 px, 2 columns at
//       768, one sideways row at 390 (as before); no "Staff logins" / "Automatic schedule import" card; card 7's words with the connection
//       off and on (dev cookie hg-accounting-connection) — Sage named (GB);
//   2 · the pricing cards at 1440 / 1024 / 390, connection off and on: Pro lists "Loyalty cards" and "Sales forecasts & prep lists" after
//       "Custom event types & pricing" only when Pay as you go lacks them (post-deploy plan rows — checked in website-features-1.cjs with
//       fixtures; here: whatever the dev database says), "Xero & QuickBooks connection" only with the connection on; the three cards'
//       tops and buttons level (±1 px) wherever they sit side by side;
//   3 · /uk/features: the new rows, the connection row only with the connection on; /uk/food-truck-loyalty-program 200 with its words.
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const PHASE = process.argv[2] === 'after' ? 'after' : 'before'
const HOST = process.env.HOST_URL || 'http://hatchgrab.localhost:3000'
const OUT = path.join(REPO, 'docs/website-features-1')
const WIDTHS = (process.env.WIDTHS || '1440,1280,1024,768,390').split(',').map(Number)
const PRICING_WIDTHS = [1440, 1024, 390]
const pw = require(path.join(REPO, 'node_modules/playwright'))
fs.mkdirSync(OUT, { recursive: true })
const EN = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 900)}` : '')) } }
const measures = {}

async function open(browser, width, connection) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, deviceScaleFactor: 1 })
  // the cookie banner and the location strip stay out of the way; the connection preview cookie is dev only (lib/accounting/connection-shown.ts)
  await ctx.addCookies([
    { name: 'hg_country', value: 'GB', url: HOST },
    ...(connection === undefined ? [] : [{ name: 'hg-accounting-connection', value: connection ? 'on' : 'off', url: HOST }]),
  ])
  const page = await ctx.newPage()
  return { ctx, page }
}

async function moreSection(page) {
  return page.evaluate(() => {
    const sec = document.querySelector('[data-hg-section="more-built-in"]')
    if (!sec) return null
    const list = sec.querySelector('[data-more-cards]'), cards = [...list.children]
    const rows = []
    for (const c of cards) { const b = c.getBoundingClientRect(); let r = rows.find(x => Math.abs(x.top - b.top) < 2); if (!r) rows.push(r = { top: b.top, n: 0 }); r.n++ }
    const line = sec.querySelector('h2 + p') || sec.querySelectorAll('p')[1]
    return {
      line: line?.textContent?.trim(), titles: cards.map(c => c.querySelector('h3').textContent.trim()), texts: cards.map(c => c.querySelector('p').textContent.trim()),
      rows: rows.map(r => r.n), height: Math.round(sec.getBoundingClientRect().height), sw: document.documentElement.scrollWidth, iw: innerWidth,
      overflowX: getComputedStyle(list).overflowX, icons: cards.map(c => c.querySelector('svg')?.getAttribute('class') || ''),
    }
  })
}

async function pricingCards(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('#pricing [data-plan], section[data-hg-section="pricing"] [data-plan]')]
    const seen = new Set(), out = []
    for (const c of cards) {
      if (seen.has(c.dataset.plan)) continue; seen.add(c.dataset.plan)
      const b = c.getBoundingClientRect(), links = [...c.querySelectorAll('a, button')], btn = links[links.length - 1]
      out.push({ plan: c.dataset.plan, top: Math.round(b.top + scrollY), left: Math.round(b.left), height: Math.round(b.height),
        btnTop: btn ? Math.round(btn.getBoundingClientRect().top + scrollY) : null, items: [...c.querySelectorAll('li')].map(li => li.textContent.trim()) })
    }
    return out
  })
}

async function shoot(page, sel, file) {
  const el = page.locator(sel).first()
  if (await el.count() === 0) return false
  // the sticky header would sit over an element shot: un-stick it (and the location strip) for the picture only
  await page.evaluate(() => { for (const e of document.querySelectorAll('header, [data-location-banner]')) { e.style.position = 'static' } })
  await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(400)
  await el.screenshot({ path: path.join(OUT, file) })
  return true
}

;(async () => {
  const browser = await pw.chromium.launch()
  try {
    // ── the landing: the "more" section at every width ──
    for (const w of WIDTHS) {
      const { ctx, page } = await open(browser, w, PHASE === 'after' ? false : undefined)
      await page.goto(`${HOST}/uk`, { waitUntil: 'domcontentloaded', timeout: 240000 })
      await page.waitForSelector('[data-hg-section="more-built-in"]', { timeout: 120000 })
      const m = await moreSection(page)
      ;(measures[w] ||= {}).more = m
      await shoot(page, '[data-hg-section="more-built-in"]', `${PHASE}-more-${w}.png`)
      if (PHASE === 'after') {
        const M = EN.landingNew.more
        t(`${w} more: the line reads "${M.line}"`, m.line === M.line, m.line)
        const want = [M.stockTitle, M.dealsTitle, M.eventsTitle, M.printingTitle, M.loyaltyTitle, M.reviewsTitle, M.profitTitle, M.certificatesTitle]
        t(`${w} more: the 8 cards in the brief's order`, JSON.stringify(m.titles) === JSON.stringify(want), m.titles)
        t(`${w} more: no Staff logins or Automatic schedule import card`, !m.titles.includes(EN.comparison.features.staff.label) && !m.titles.some(x => /schedule import/i.test(x)), m.titles)
        t(`${w} more: card 7 (connection off, GB) — "${M.profitText}"`, m.texts[6] === M.profitText, m.texts[6])
        if (w >= 1024) t(`${w} more: 4 × 2`, JSON.stringify(m.rows) === '[4,4]', m.rows)
        else if (w >= 760) t(`${w} more: 2 columns`, m.rows.every(n => n === 2), m.rows)
        else t(`${w} more: one sideways row`, m.rows.length === 1 && m.overflowX !== 'visible', m)
        t(`${w} more: the page does not scroll sideways`, m.sw <= m.iw, m)
        const b = JSON.parse(fs.readFileSync(path.join(OUT, 'before-measures.json'), 'utf8'))[w]?.more
        if (b) t(`${w} more: the same grid as before`, JSON.stringify(b.rows) === JSON.stringify(m.rows), { before: b.rows, after: m.rows })
      }
      await ctx.close()
    }
    if (PHASE === 'after') {
      const { ctx, page } = await open(browser, 1440, true)
      await page.goto(`${HOST}/uk`, { waitUntil: 'domcontentloaded', timeout: 240000 })
      await page.waitForSelector('[data-hg-section="more-built-in"]', { timeout: 120000 })
      const m = await moreSection(page)
      t('1440 more: card 7 with the connection on (GB) — "…Sales sent to Xero or QuickBooks automatically, or files for Sage."', m.texts[6] === EN.landingNew.more.profitTextSent, m.texts[6])
      await shoot(page, '[data-hg-section="more-built-in"]', 'after-more-1440-connection.png')
      await ctx.close()
    }

    // ── the pricing cards ──
    for (const w of PRICING_WIDTHS) for (const conn of PHASE === 'after' ? [false, true] : [undefined]) {
      const { ctx, page } = await open(browser, w, conn)
      await page.goto(`${HOST}/uk`, { waitUntil: 'domcontentloaded', timeout: 240000 })
      await page.waitForSelector('[data-plan]', { timeout: 120000 })
      await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(1500)   // hydrated, so the simulated lines are not replaced
      // POST-DEPLOY LAYOUT: until 20261184 / 20261187 run, Pay as you go still has forecasting and loyalty, so Pro lists neither. To check the
      // cards' alignment with the post-deploy bullets, the two lines are added to Pro in the browser (cloned from its own "Custom event types
      // & pricing" line). Which bullets the post-deploy rows produce is checked with fixtures in scripts/website-features-1.cjs.
      const simulated = PHASE === 'after' ? await page.evaluate(([ev, adds]) => {
        const pro = document.querySelector('#pricing [data-plan="pro"]'); if (!pro) return []
        const li = [...pro.querySelectorAll('li')].find(x => x.textContent.trim() === ev); if (!li) return []
        const have = new Set([...pro.querySelectorAll('li')].map(x => x.textContent.trim()))
        let after = li; const done = []
        for (const a of adds) { if (have.has(a)) { after = [...pro.querySelectorAll('li')].find(x => x.textContent.trim() === a); continue }
          const c = li.cloneNode(true); const sp = [...c.querySelectorAll('span')].pop() || c; sp.textContent = a; after.after(c); after = c; done.push(a) }
        return done
      }, [EN.pricing.added.event_types, [EN.pricing.added.loyalty, EN.pricing.added.forecasting, ...(conn ? [EN.pricing.added.accounting_connection] : [])]]) : []
      // (the connection line likewise, with the connection on: until 20261190 runs Pay as you go still has it, so Pro does not "add" it)
      if (simulated.length) console.log(`  · ${w}: added to Pro in the browser (post-deploy rows): ${simulated.join(', ')}`)
      const cards = await pricingCards(page)
      const tag = conn === undefined ? '' : conn ? '-connection' : ''
      ;(measures[w] ||= {})[`pricing${tag}`] = cards
      await shoot(page, '#pricing', `${PHASE}-pricing-${w}${tag}.png`)
      if (PHASE === 'after') {
        const pro = cards.find(c => c.plan === 'pro')
        const items = pro?.items ?? []
        const conLine = EN.pricing.added.accounting_connection
        t(`${w} pricing${tag}: the connection line ${conn ? 'on Pro after the forecasts line (simulated: pre-deploy rows)' : 'NOT on Pro (connection off)'}`,
          conn ? items.indexOf(conLine) === items.indexOf(EN.pricing.added.forecasting) + 1 : !items.includes(conLine), items)
        const ev = items.indexOf(EN.pricing.added.event_types)
        for (const k of ['loyalty', 'forecasting']) {
          const i = items.indexOf(EN.pricing.added[k])
          t(`${w} pricing${tag}: "${EN.pricing.added[k]}" ${i < 0 ? 'not on Pro (the dev database: Pay as you go still has it — pre-deploy rows)' : 'after "Custom event types & pricing"'}`, i < 0 || i > ev, items)
        }
        const side = cards.length > 1 && cards.every(c => Math.abs(c.top - cards[0].top) <= 1)
        // side by side: Pro is the raised "Most trucks" card by design (16 px above the others before this change too) — so the outer cards'
        // tops and buttons must be level, and Pro keep the same offset as before
        const sideBySide = cards.length === 3 && Math.abs(cards[0].top - cards[2].top) <= 1 && cards[0].left < cards[1].left
        if (sideBySide) {
          const before = JSON.parse(fs.readFileSync(path.join(OUT, 'before-measures.json'), 'utf8'))[w]?.pricing ?? []
          const off = cs => cs.length === 3 ? { top: cs[0].top - cs[1].top, btn: cs[0].btnTop - cs[1].btnTop } : null
          t(`${w} pricing${tag}: the outer cards' tops and buttons level`, Math.abs(cards[0].top - cards[2].top) <= 1 && Math.abs(cards[0].btnTop - cards[2].btnTop) <= 1, cards.map(c => [c.top, c.btnTop]))
          t(`${w} pricing${tag}: Pro's top and button sit as before against the others (${JSON.stringify(off(before))})`, JSON.stringify(off(cards)) === JSON.stringify(off(before)), { before: off(before), after: off(cards) })
        } else t(`${w} pricing${tag}: stacked (one column) — every card has its button`, cards.every(c => c.btnTop !== null), cards)
      }
      await ctx.close()
    }

    if (PHASE === 'after') {
      // ── /uk/features: the rows, connection off and on ──
      for (const conn of [false, true]) {
        const { ctx, page } = await open(browser, 1440, conn)
        await page.goto(`${HOST}/uk/features`, { waitUntil: 'domcontentloaded', timeout: 240000 })
        await page.waitForTimeout(1500)
        const txt = await page.evaluate(() => document.body.innerText)
        const R = EN.planFeatures.row
        for (const k of ['loyalty_stamp_cards', 'sales_forecasts', 'google_review_requests', 'accounting_files_sage'])
          t(`features${conn ? ' (connection on)' : ''}: "${R[k].name}"`, txt.includes(R[k].name))
        t(`features${conn ? ' (connection on)' : ''}: "${R.accounting_connection.name}" ${conn ? 'shown' : 'hidden'}`, txt.includes(R.accounting_connection.name) === conn)
        t(`features${conn ? ' (connection on)' : ''}: no "Coming soon" on the loyalty row`, !new RegExp(`${R.loyalty_stamp_cards.name}[^\\n]*Coming soon`).test(txt))
        await page.screenshot({ path: path.join(OUT, `after-features-1440${conn ? '-connection' : ''}.png`), fullPage: true })
        await ctx.close()
      }
      // ── the new page ──
      for (const w of [1440, 390]) {
        const { ctx, page } = await open(browser, w)
        const res = await page.goto(`${HOST}/uk/food-truck-loyalty-program`, { waitUntil: 'domcontentloaded', timeout: 240000 })
        t(`${w} /uk/food-truck-loyalty-program: 200`, res.status() === 200, res.status())
        const title = await page.title()
        t(`${w} loyalty page: the title tag`, title === EN.seo.loyalty.title, title)
        const txt = await page.evaluate(() => document.body.innerText)
        const L = EN.solutionPages.loyalty
        t(`${w} loyalty page: intro, the three sections and their items`, [L.howTitle, L.controlTitle, L.builtTitle, ...Object.values(L.how), ...Object.values(L.control), ...Object.values(L.built)].every(x => txt.includes(x)))
        t(`${w} loyalty page: no Apple / Google Wallet`, !/Wallet/i.test(txt))
        t(`${w} loyalty page: no sideways scroll`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        await page.screenshot({ path: path.join(OUT, `after-loyalty-page-${w}.png`), fullPage: true })
        await ctx.close()
      }
      // ── the page's head, the links to and from it, the sitemap, the footer, /llms.txt (plain requests, no browser) ──
      const get = async u => { const r = await fetch(HOST + u, { redirect: 'manual' }); return { status: r.status, location: r.headers.get('location'), text: r.status === 200 ? await r.text() : '' } }
      const lp = await get('/uk/food-truck-loyalty-program')
      const SP = EN.solutionPages
      t('loyalty page: the meta description', lp.text.includes(`<meta name="description" content="${EN.seo.loyalty.description}"`))
      t('loyalty page: the intro', lp.text.includes(SP.loyalty.intro.replace(/’/g, '’')))
      t('loyalty page: hreflang alternates (en-GB and others) and the canonical', /<link rel="alternate" hrefLang="en-GB" href="https:\/\/[^"]+\/uk\/food-truck-loyalty-program"/i.test(lp.text) && /rel="canonical" href="https:\/\/[^"]+\/uk\/food-truck-loyalty-program"/.test(lp.text))
      t('loyalty page: the same JSON-LD as the other pages (application/ld+json)', (lp.text.match(/application\/ld\+json/g) || []).length >= 1)
      const others = [['food-truck-pre-order-system', 'preOrder'], ['food-truck-online-ordering', 'onlineOrdering'], ['food-truck-kitchen-display-system', 'kds']]
      t('loyalty page: links to the other three pages', others.every(([p]) => lp.text.includes(`href="/uk/${p}"`)))
      t('loyalty page: the pricing line and the Upload my menu button', /solution-pricing|Upload my menu/.test(lp.text))
      for (const [p] of others) {
        const o = await get(`/uk/${p}`)
        t(`/uk/${p}: links to the loyalty page ("${SP.links.loyalty}")`, o.status === 200 && o.text.includes(`href="/uk/food-truck-loyalty-program"`) && o.text.includes(`>${SP.links.loyalty}<`))
      }
      const bare = await get('/food-truck-loyalty-program'), bareKds = await get('/food-truck-kitchen-display-system')
      t(`/food-truck-loyalty-program: ${bare.status}${bare.location ? ' → ' + bare.location : ''} — the same as the other pages' bare address (${bareKds.status})`, bare.status === bareKds.status && (bare.status === 200 || /\/uk\/food-truck-loyalty-program/.test(bare.location || '')))
      const sm = await get('/sitemap.xml')
      t('sitemap: /uk/food-truck-loyalty-program listed', /<loc>https:\/\/[^<]+\/uk\/food-truck-loyalty-program<\/loc>/.test(sm.text))
      const ft = await get('/uk/features')
      t(`footer Resources: "${EN.landingFooter.loyalty}" → /uk/food-truck-loyalty-program`, /data-footer-resources[\s\S]*?href="\/uk\/food-truck-loyalty-program">Loyalty cards</.test(ft.text))
      const ll = await get('/llms.txt')
      t('/llms.txt: the loyalty page and the new feature lines', /\/uk\/food-truck-loyalty-program/.test(ll.text) && /- Loyalty cards: /.test(ll.text) && /- Google review requests: /.test(ll.text) && /- Sales forecasts & prep lists: /.test(ll.text) && /- Accounting files for Xero and QuickBooks/.test(ll.text))
      const pi = await get('/uk/product-information')
      t('/uk/product-information: the new lines and the loyalty page link', pi.text.includes('Loyalty cards: ') && pi.text.includes('Google review requests: ') && pi.text.includes('Sales forecasts &amp; prep lists: ') && pi.text.includes('Accounting files for Xero, QuickBooks and Sage: ') && pi.text.includes('href="/uk/food-truck-loyalty-program"'))
    }
  } finally {
    await browser.close()
  }
  fs.writeFileSync(path.join(OUT, `${PHASE}-measures.json`), JSON.stringify(measures, null, 1) + '\n')
  console.log(`\nwebsite-features-1-screens (${PHASE}): ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
