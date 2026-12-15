// footer-1 screenshots: node shots.cjs <label> <outdir> [engine]
// For each page × width: the footer photographed at the full viewport width (clip), its outerHTML, and the box of every
// visible element inside it (tag, class, text, x, y, w, h), plus overflow figures.
const path = require('path'), fs = require('fs')
const REPO = '/Users/dominicbonini/dev/village-foodie'
const pw = require(path.join(REPO, 'node_modules/playwright'))
const [label, outdir, engine = 'chromium'] = process.argv.slice(2)
const BASE = process.env.BASE || 'http://localhost:3100'
const PAGES = (process.env.PAGES || '/uk,/de,/fr,/ae,/us,/uk/features,/about,/contact,/privacy').split(',')
const WIDTHS = (process.env.WIDTHS || '390,768,820,1024,1280').split(',').map(Number)
fs.mkdirSync(outdir, { recursive: true })
;(async () => {
  const browser = await pw[engine].launch()
  const out = {}
  for (const p of PAGES) {
    for (const w of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 })
      const page = await ctx.newPage()
      await page.goto(BASE + p, { waitUntil: 'networkidle', timeout: 180000 })
      await page.evaluate(() => document.fonts.ready)
      await page.locator('footer').last().scrollIntoViewIfNeeded()
      await page.waitForTimeout(400)
      const m = await page.evaluate(() => {
        const f = [...document.querySelectorAll('footer')].pop()
        const fb = f.getBoundingClientRect()
        const els = [...f.querySelectorAll('*')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden' })
          .map(e => { const b = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase(), cls: (e.getAttribute('class') || '').trim(), text: e.children.length ? '' : (e.textContent || '').trim().slice(0, 40), href: e.getAttribute('href') || undefined, x: +(b.left - fb.left).toFixed(2), y: +(b.top - fb.top).toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2) } })
        const overflow = [...f.querySelectorAll('*')].filter(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible').map(e => e.className)
        const outside = [...f.querySelectorAll('a,button,span,img,h2,p')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < -0.5 || b.right > innerWidth + 0.5) }).map(e => (e.textContent || e.className).trim().slice(0, 30))
        return { dir: document.documentElement.dir || 'ltr', lang: document.documentElement.lang, footerH: fb.height, footerW: fb.width, pageSW: document.documentElement.scrollWidth, vw: innerWidth,
          html: f.outerHTML, els, overflow, outside, compare: f.querySelector('[data-footer-comparison]')?.getAttribute('data-footer-comparison') ?? null }
      })
      const fb = await page.locator('footer').last().boundingBox()
      const sy = await page.evaluate(() => scrollY)
      const name = `${p.replace(/\//g, '_') || '_root'}-${w}`
      await page.screenshot({ path: path.join(outdir, `${name}.png`), fullPage: true, clip: { x: 0, y: fb.y + sy, width: w, height: fb.height } })
      out[name] = m
      console.log(`${label} ${p} ${w}: footer ${Math.round(m.footerH)}px, ${m.dir}, compare=${m.compare}, pageSW ${m.pageSW}/${m.vw}, outside=${m.outside.length}`)
      await ctx.close()
    }
  }
  fs.writeFileSync(path.join(outdir, 'measures.json'), JSON.stringify(out, null, 1))
  await browser.close()
})().catch(e => { console.error(e); process.exit(1) })
