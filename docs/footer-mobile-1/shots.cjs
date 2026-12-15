// footer-mobile-1 screenshots and checks (by hand; needs a dev server — BASE, default http://localhost:3001).
//   node shots.cjs page <outdir> <engine>     every PAGE × WIDTH as one full-page PNG + where its footer starts (page-measures.json),
//                                             for the "nothing else moved" comparison (run before and after the change)
//   node shots.cjs footer <outdir> <engine>   the phone footer of /uk /de /ae /jp at 320 / 375 / 390, and /uk at 1512, clipped to the
//                                             footer, with the layout checks (footer-checks-<engine>.json)
//   node shots.cjs compare <before> <after>   the page above the footer pixel-identical at every width; the whole page (footer
//                                             included) identical above 720px
const path = require('path'), fs = require('fs')
const REPO = '/Users/dominicbonini/dev/village-foodie'
const pw = require(path.join(REPO, 'node_modules/playwright'))
const { PNG } = require(path.join(REPO, 'node_modules/pngjs'))
const [mode, a1, a2] = process.argv.slice(2)
const BASE = process.env.BASE || 'http://localhost:3001'

async function open(browser, p, w) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto(BASE + p, { waitUntil: 'networkidle', timeout: 240000 })
  await page.evaluate(async () => {
    await document.fonts.ready
    // lazy images (the badges, anything below the fold) — load them all so the page is the same every run
    for (const img of document.querySelectorAll('img[loading="lazy"]')) img.loading = 'eager'
    await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r })))
  })
  await page.addStyleTag({ content: 'nextjs-portal{display:none!important}' })   // Next's dev overlay badge
  if (process.env.EXTRA_CSS) await page.addStyleTag({ content: process.env.EXTRA_CSS })   // control runs only (report §4)
  await page.waitForTimeout(500)
  return { ctx, page }
}

if (mode === 'page') {
  const outdir = a1, engine = a2 || 'chromium'
  const PAGES = (process.env.PAGES || '/uk,/de,/ae,/jp,/uk/features,/uk/faq,/about,/contact,/privacy').split(',')
  const WIDTHS = (process.env.WIDTHS || '320,390,720,721,820,1512').split(',').map(Number)
  fs.mkdirSync(outdir, { recursive: true })
  ;(async () => {
    const browser = await pw[engine].launch(), out = {}
    for (const p of PAGES) for (const w of WIDTHS) {
      const { ctx, page } = await open(browser, p, w)
      const m = await page.evaluate(() => { const f = [...document.querySelectorAll('footer')].pop(); const b = f.getBoundingClientRect(); return { footerTop: Math.round(b.top + scrollY), footerH: Math.round(b.height), docH: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, vw: innerWidth } })
      const name = `${engine}${p.replace(/\//g, '_')}-${w}`
      await page.screenshot({ path: path.join(outdir, name + '.png'), fullPage: true })
      out[name] = m
      console.log(name, JSON.stringify(m))
      await ctx.close()
    }
    await browser.close()
    const f = path.join(outdir, 'page-measures.json')
    const prev = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f)) : {}
    fs.writeFileSync(f, JSON.stringify({ ...prev, ...out }, null, 1))
  })().catch(e => { console.error(e); process.exit(1) })
}

if (mode === 'footer') {
  const outdir = a1, engine = a2 || 'chromium'
  const SHOTS = [...['/uk', '/de', '/ae', '/jp'].flatMap(p => [320, 375, 390].map(w => [p, w])), ['/uk', 1512]]
  fs.mkdirSync(outdir, { recursive: true })
  ;(async () => {
    const browser = await pw[engine].launch(), out = {}
    for (const [p, w] of SHOTS) {
      const { ctx, page } = await open(browser, p, w)
      await page.locator('footer').last().scrollIntoViewIfNeeded()
      const m = await page.evaluate(() => {
        const f = [...document.querySelectorAll('footer')].pop(), fb = f.getBoundingClientRect()
        const box = e => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: +(b.left - fb.left).toFixed(2), y: +(b.top - fb.top).toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2), r: +(b.right - fb.left).toFixed(2), b: +(b.bottom - fb.top).toFixed(2) } }
        const q = s => f.querySelector(s), qa = s => [...f.querySelectorAll(s)]
        const groups = qa('.foot-group').map(g => ({ box: box(g), heading: box(g.querySelector('.foot-h')), headingText: g.querySelector('.foot-h')?.textContent, links: [...g.querySelectorAll('a')].map(a => ({ text: a.textContent, ...box(a), sw: a.scrollWidth, cw: a.clientWidth })) }))
        const badges = qa('.foot-badge').map(a => ({ label: a.getAttribute('aria-label'), ...box(a) }))
        const visible = qa('a,button,span,img,h2,svg').filter(e => { const b = e.getBoundingClientRect(); return b.width > 1 && b.height > 1 && getComputedStyle(e).visibility !== 'hidden' })
        const outside = visible.filter(e => { const b = e.getBoundingClientRect(); return b.left < -0.5 || b.right > innerWidth + 0.5 }).map(e => (e.textContent || e.getAttribute('class') || e.tagName).trim().slice(0, 30))
        const wrapEl = q('.foot-wrap'), wb = wrapEl.getBoundingClientRect(), cs = getComputedStyle(wrapEl)
        const content = { left: +(wb.left + parseFloat(cs.paddingLeft) - fb.left).toFixed(2), right: +(wb.right - parseFloat(cs.paddingRight) - fb.left).toFixed(2) }
        const pill = q('.cc-btn')
        return { dir: document.documentElement.dir || 'ltr', lang: document.documentElement.lang, vw: innerWidth, pageScrollWidth: document.documentElement.scrollWidth, footerH: Math.round(fb.height), content,
          logo: box(q('.foot-logo')), badges, groups, base: box(q('.foot-base')), copyright: box(q('.foot-base > :first-child')), credit: box(q('.foot-base .vf')),
          baseText: q('.foot-base').innerText.replace(/\s+/g, ' ').trim(), divider: getComputedStyle(q('.foot-base')).borderTopWidth,
          pill: { ...box(pill), globe: !!pill && getComputedStyle(pill.querySelector('.cc-globe')).display !== 'none', flag: !!pill.querySelector('.cc-flag') && getComputedStyle(pill.querySelector('.cc-flag')).display !== 'none', text: pill.innerText.trim() },
          outside, colours: { link: getComputedStyle(q('.foot-group a')).color, heading: getComputedStyle(q('.foot-h')).color, base: getComputedStyle(q('.foot-base')).color, credit: getComputedStyle(q('.foot-base .vf')).color, bg: getComputedStyle(f).backgroundColor } }
      })
      // the checks: no sideways scroll; nothing past the screen edge; the badges on one row; the columns side by side; no link wider than its column
      const c = {}
      c.noSidewaysScroll = m.pageScrollWidth <= m.vw
      c.nothingOutside = m.outside.length === 0
      if (w <= 720) {
        c.badgesOneRow = m.badges.length === 2 && Math.abs(m.badges[0].y - m.badges[1].y) < 1
        c.appStoreAtStart = m.dir === 'rtl' ? m.badges[0].x > m.badges[1].x : m.badges[0].x < m.badges[1].x
        c.logoAtStart = m.dir === 'rtl' ? Math.abs(m.logo.r - m.content.right) < 1 : Math.abs(m.logo.x - m.content.left) < 1
        c.columnsSideBySide = m.groups.length === 3 && new Set(m.groups.map(g => Math.round(g.box.y))).size === 1
        c.columnsMirrored = m.dir === 'rtl' ? m.groups[0].box.x > m.groups[1].box.x && m.groups[1].box.x > m.groups[2].box.x : m.groups[0].box.x < m.groups[1].box.x && m.groups[1].box.x < m.groups[2].box.x
        c.noLinkOverflow = m.groups.every(g => g.links.every(l => l.x >= g.box.x - 0.5 && l.r <= g.box.r + 0.5 && l.sw <= l.cw + 1))
        c.headingsVisible = m.groups.every(g => g.heading.w > 1 && g.heading.h > 1)
        c.order = m.logo.b <= m.badges[0].y && m.badges[0].b <= Math.min(...m.groups.map(g => g.box.y)) && Math.max(...m.groups.map(g => g.box.b)) <= m.base.y && m.base.b <= m.pill.y + 0.5
        c.copyrightCentred = Math.abs((m.base.x + m.base.r) / 2 - (m.content.left + m.content.right) / 2) < 1
        c.pillCentred = Math.abs((m.pill.x + m.pill.r) / 2 - (m.content.left + m.content.right) / 2) < 1
        c.pillGlobe = m.pill.globe && !m.pill.flag
      }
      m.checks = c
      const name = `${p.slice(1)}-${w}-${engine}`
      const fb = await page.locator('footer').last().boundingBox(), sy = await page.evaluate(() => scrollY)
      await page.screenshot({ path: path.join(outdir, name + '.png'), fullPage: true, clip: { x: 0, y: fb.y + sy, width: w, height: fb.height } })
      out[name] = m
      const failed = Object.entries(c).filter(([, v]) => !v).map(([k]) => k)
      console.log(`${failed.length ? '🔴' : '✓'} ${name}: footer ${m.footerH}px, ${m.dir}, ${Object.keys(c).length} checks${failed.length ? ', FAILED ' + failed.join(' ') : ''}`)
      await ctx.close()
    }
    await browser.close()
    fs.writeFileSync(path.join(outdir, `footer-checks-${engine}.json`), JSON.stringify(out, null, 1))
  })().catch(e => { console.error(e); process.exit(1) })
}

if (mode === 'compare') {
  const B = JSON.parse(fs.readFileSync(path.join(a1, 'page-measures.json'))), A = JSON.parse(fs.readFileSync(path.join(a2, 'page-measures.json')))
  const rows = []
  for (const name of Object.keys(B)) {
    if (!A[name]) continue
    const w = +name.split('-').pop()
    const pb = PNG.sync.read(fs.readFileSync(path.join(a1, name + '.png'))), pa = PNG.sync.read(fs.readFileSync(path.join(a2, name + '.png')))
    const phone = w <= 720
    const rowsToCompare = phone ? B[name].footerTop : pb.height   // phone: the page above the footer; wider: the whole page
    let diff = 0
    const sameTop = B[name].footerTop === A[name].footerTop
    if (pb.width !== pa.width || (!phone && pb.height !== pa.height) || !sameTop) diff = -1
    else for (let y = 0; y < rowsToCompare; y++) for (let x = 0; x < pb.width; x++) { const i = (y * pb.width + x) * 4; if (pb.data[i] !== pa.data[i] || pb.data[i + 1] !== pa.data[i + 1] || pb.data[i + 2] !== pa.data[i + 2]) diff++ }
    const ok = diff === 0
    rows.push({ name, compared: phone ? `the page above the footer (${rowsToCompare}px)` : `the whole page (${pb.height}px)`, footerTop: [B[name].footerTop, A[name].footerTop], footerH: [B[name].footerH, A[name].footerH], pixelsDifferent: diff, ok })
    console.log(`${ok ? '✓' : '🔴'} ${name}: ${rows.at(-1).compared}, ${diff} px different; footer ${B[name].footerH} → ${A[name].footerH}px`)
  }
  fs.writeFileSync(path.join(a2, 'page-compare.json'), JSON.stringify(rows, null, 1))
  console.log(`${rows.filter(r => r.ok).length}/${rows.length} identical`)
}
