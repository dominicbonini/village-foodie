#!/usr/bin/env node
// scripts/faq-email-1-screens.cjs — faq-email-1 (14 December 2026, docs/faq-email-1-report.md).
//
// PART A · THE ANSWER BOX WHILE EDITING (Admin › FAQ, components/admin/FaqTab.tsx TokenField). The REAL FaqTab, bundled for the
// browser with esbuild, over a mocked /api/admin/faq (one section, the new draft "How do I get started?" with an empty answer), styled
// by the RUNNING dev server's own stylesheet (fetched from http://localhost:3000/admin — the CSS Safari got; nothing is restarted).
// In WebKit AND Chromium: type, insert multi-line text, and a real paste (system clipboard → Meta+V) of a multi-line answer with
// CRLF line breaks, no-break spaces and curly quotes. Checks: the textarea is transparent and its text invisible, the mirror behind it
// paints the text in slate-900 at the same place (line boxes compared), the box grows with the text (no inner scroll), the pasted
// text is plain and normalised, {tokens} are highlighted, and the box at rest shows the same text.
//   node scripts/faq-email-1-screens.cjs            → docs/faq-email-1/a-*.png
//   FAQ_EMAIL_BEFORE=1 node scripts/faq-email-1-screens.cjs   (the "before" pictures, against the code at HEAD via git show)
//
// PART B · {email} — appended below (pure checks of lib/faq + the public pages on the dev server).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { execFileSync } = require('child_process')
const REPO = path.join(__dirname, '..')
const OUT = path.join(REPO, 'docs/faq-email-1')
const DEV = process.env.FAQ_EMAIL_DEV || 'http://localhost:3000'
const BEFORE = process.env.FAQ_EMAIL_BEFORE === '1'
const ONLY = process.env.FAQ_EMAIL_PART || 'AB'
let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${JSON.stringify(detail).slice(0, 1200)}` : '')) } }
const head = s => console.log(`\n── ${s}`)

async function devCss() {
  const html = await (await fetch(`${DEV}/admin`)).text()
  const hrefs = [...html.matchAll(/href="([^"]+\.css[^"]*)"/g)].map(m => m[1])
  if (!hrefs.length) throw new Error('no stylesheet on /admin — is the dev server up?')
  return (await Promise.all(hrefs.map(async h => (await fetch(new URL(h, DEV))).text()))).join('\n')
}

async function bundleTab(tmp) {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  // BEFORE: FaqTab as committed at HEAD, so the "before" pictures are the bug as Dominic saw it.
  let tabPath = path.join(REPO, 'components/admin/FaqTab.tsx')
  if (BEFORE) { tabPath = path.join(tmp, 'FaqTab.before.tsx'); fs.writeFileSync(tabPath, execFileSync('git', ['show', 'HEAD:components/admin/FaqTab.tsx'], { cwd: REPO })) }
  const entry = `
    import { createRoot } from 'react-dom/client'
    import FaqTab from ${JSON.stringify(tabPath)}
    createRoot(document.getElementById('root')).render(<FaqTab />)`
  const stubs = {
    '@/lib/native/session': 'export async function nativeAuthHeader() { return {} }',
    '@/components/admin/CountriesTab': "export function InfoTip({ children }) { return null }",
  }
  {
    const res = await esbuild.build({
      stdin: { contents: entry, resolveDir: REPO, loader: 'tsx' }, bundle: true, write: false, platform: 'browser', format: 'iife',
      jsx: 'automatic', target: 'es2022', logLevel: 'silent', nodePaths: [path.join(REPO, 'node_modules')], alias: { '@': REPO }, loader: { '.css': 'empty', '.json': 'json' },
      define: { 'process.env.NODE_ENV': '"development"', 'process.env': '{}' },
      plugins: [{ name: 'stubs', setup(b) {
        for (const name of Object.keys(stubs)) b.onResolve({ filter: new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '$') }, () => ({ path: name, namespace: 'stub' }))
        b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'server-only', namespace: 'stub' }))
        b.onLoad({ filter: /.*/, namespace: 'stub' }, a => ({ contents: stubs[a.path] ?? '', loader: 'js' }))
      } }],
    })
    const file = path.join(tmp, 'tab.js')
    fs.writeFileSync(file, res.outputFiles[0].text)
    return file
  }
}

async function partA(browsers) {
  head(`A · the answer box while editing (${BEFORE ? 'BEFORE — HEAD' : 'after'})`)
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'faq-email-1-'))
  const [css] = await Promise.all([devCss(), bundleTab(tmp)])
  const WF = require('./_world-countries-1-fixtures.cjs')
  const world = { catalog: WF.CATALOG(), countries: [] }
  const now = '2026-12-14T10:00:00Z'
  const item = { id: 'i1', sectionId: 's1', position: 0, questionEn: 'How do I get started?', answerEn: '', answerSinglePlanEn: null, showIn: 'all', status: 'draft',
    note: null, noteDone: false, publishedAt: null, createdAt: now, updatedAt: now, updatedBy: null }
  const state = { sections: [{ id: 's1', titleEn: 'Getting started', position: 0 }], items: [item], world, translations: {} }
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${css}</style></head>
    <body class="bg-slate-50"><main class="mx-auto max-w-6xl p-6"><div id="root"></div></main>
    <script>
      window.__state = ${JSON.stringify(state)};
      window.__saved = [];
      window.fetch = async (url, init) => {
        const s = window.__state
        if (!init || init.method === 'GET') return new Response(JSON.stringify(s), { status: 200 })
        const body = JSON.parse(init.body); window.__saved.push(body)
        if (body.action === 'item.update') { const it = s.items.find(i => i.id === body.id); Object.assign(it, body.patch, { updatedAt: new Date().toISOString() }); return new Response(JSON.stringify({ item: it }), { status: 200 }) }
        return new Response(JSON.stringify(s), { status: 200 })
      }
    </script><script src="tab.js"></script></body></html>`
  fs.writeFileSync(path.join(tmp, 'index.html'), html)
  const url = 'file://' + path.join(tmp, 'index.html')
  // The pasted answer: CRLF line breaks, a blank line, a no-break space, curly quotes and a live value — what a paste from Notes,
  // Mail or a web page brings.
  const PASTE = 'Sign up on our website — it takes about 15 minutes.\r\n\r\nThen add your menu, set your times and you’re ready to take orders. Questions? Email us at {email} and we’ll help.\r\nLine four is here to make the answer long enough to wrap across the box on a laptop and keep going for a while longer.'
  const PLAIN = PASTE.replace(/\r\n?/g, '\n').replace(/[  ]/g, ' ')
  const LONG = Array.from({ length: 14 }, (_, i) => `Line ${i + 1}: ${'words that wrap '.repeat(i % 3 + 2)}{trial.months}`).join('\n')

  for (const [name, bt] of browsers) {
    const ctxOpts = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }
    if (name === 'chromium') ctxOpts.permissions = ['clipboard-read', 'clipboard-write']
    const ctx = await bt.newContext(ctxOpts)
    const page = await ctx.newPage()
    const errors = []; page.on('pageerror', e => errors.push(String(e)))
    await page.goto(url)
    await page.waitForSelector('[aria-label="Edit Answer"]', { timeout: 20000 })
    t(`${name}: the tab renders with no page error`, errors.length === 0, errors)

    const probe = () => page.evaluate(() => {
      const ta = document.querySelector('textarea[aria-label="Answer"]')
      if (!ta) return null
      const mirror = ta.previousElementSibling
      const cs = getComputedStyle(ta), ms = getComputedStyle(mirror)
      const tr = ta.getBoundingClientRect(), mr = mirror.getBoundingClientRect()
      // the mirror's line boxes vs the textarea's: the same font metrics and box, so the same wrap (compared through a hidden clone
      // of the textarea's text in a div with the textarea's own computed styles)
      const twin = document.createElement('div'); for (const p of ['font', 'letterSpacing', 'wordSpacing', 'whiteSpace', 'overflowWrap', 'wordBreak', 'padding', 'border', 'boxSizing', 'width', 'lineHeight', 'tabSize']) twin.style[p] = cs[p]
      twin.style.position = 'absolute'; twin.style.visibility = 'hidden'; twin.textContent = ta.value + '\n'; document.body.appendChild(twin)
      const twinH = twin.getBoundingClientRect().height; twin.remove()
      const ref = document.createElement('span'); ref.className = 'text-slate-900 bg-white'; document.body.appendChild(ref)
      const slate = getComputedStyle(ref).color, white = getComputedStyle(ref).backgroundColor; ref.remove()
      return { slate, white, value: ta.value, taBg: cs.backgroundColor, taColor: cs.color, caret: cs.caretColor, mBg: ms.backgroundColor, mColor: ms.color,
        mText: mirror.textContent, taH: tr.height, mH: mr.height, top: [tr.top, mr.top], left: [tr.left, mr.left], w: [tr.width, mr.width],
        scrollTop: ta.scrollTop, scrollH: ta.scrollHeight, clientH: ta.clientHeight, twinH,
        font: [cs.fontFamily, cs.fontSize, cs.lineHeight, ms.fontFamily, ms.fontSize, ms.lineHeight], pad: [cs.padding, ms.padding], border: [cs.borderWidth, ms.borderWidth],
        tokens: [...mirror.querySelectorAll('span')].filter(s => /^\{[^{}]*\}$/.test(s.textContent) && getComputedStyle(s).backgroundColor !== 'rgba(0, 0, 0, 0)').map(s => s.textContent),
        focused: document.activeElement === ta }
    })
    const visible = (p, label) => {
      t(`${name} ${label}: the textarea is see-through (background transparent) and its own text transparent`, !!p && p.taBg === 'rgba(0, 0, 0, 0)' && /rgba\(0, 0, 0, 0\)|transparent/.test(p.taColor), p && { taBg: p.taBg, taColor: p.taColor })
      t(`${name} ${label}: the mirror behind it paints the text in slate-900 on white`, !!p && p.mColor === p.slate && p.mBg === p.white && p.white === 'rgb(255, 255, 255)' && p.mText === p.value + '\n', p && { mColor: p.mColor, mBg: p.mBg })
      t(`${name} ${label}: the same box, font, padding and border, so every line sits where the caret is`, !!p && Math.abs(p.top[0] - p.top[1]) < 0.5 && Math.abs(p.left[0] - p.left[1]) < 0.5 && Math.abs(p.w[0] - p.w[1]) < 0.5 && Math.abs(p.taH - p.mH) < 0.5 && p.font[0] === p.font[3] && p.font[1] === p.font[4] && p.font[2] === p.font[5] && p.pad[0] === p.pad[1] && p.border[0] === p.border[1], p)
      t(`${name} ${label}: the box grows with the text — nothing scrolled out of sight inside it`, !!p && p.scrollTop === 0 && p.scrollH <= p.clientH + 1 && Math.abs(p.twinH - p.mH) < 1.5, p && { scrollTop: p.scrollTop, scrollH: p.scrollH, clientH: p.clientH, twinH: p.twinH, mH: p.mH })
    }
    const shot = async file => {
      const card = page.locator('textarea[aria-label="Answer"]').locator('xpath=ancestor::div[contains(@class,"grid")][1]')
      await card.screenshot({ path: path.join(OUT, file) })
    }

    // 1 · open the empty answer and type
    await page.click('[aria-label="Edit Answer"]')
    await page.waitForSelector('textarea[aria-label="Answer"]')
    await page.keyboard.type('Sign up on our website.')
    let p = await probe()
    if (!BEFORE) visible(p, 'typed')
    await shot(`a-${BEFORE ? 'before' : 'after'}-${name}-typed.png`)

    // 2 · a real paste: the system clipboard, then Meta+V (Chromium: navigator.clipboard with permission; WebKit: the same call,
    //     which Playwright's WebKit allows from a user gesture — falls back to a synthetic paste event if the clipboard is refused)
    await page.evaluate(() => { const ta = document.querySelector('textarea[aria-label="Answer"]'); ta.select() })
    let how = 'clipboard + Meta+V'
    const wrote = await page.evaluate(async text => { try { await navigator.clipboard.writeText(text); return true } catch (e) { return String(e) } }, PASTE)
    if (wrote === true) await page.keyboard.press('Meta+V')
    let after = (await probe())?.value
    if (wrote !== true || after === 'Sign up on our website.') {
      how = `synthetic paste event (clipboard: ${wrote === true ? 'Meta+V inserted nothing' : wrote})`
      await page.evaluate(text => {
        const ta = document.querySelector('textarea[aria-label="Answer"]'); ta.select()
        const dt = new DataTransfer(); dt.setData('text/plain', text); dt.setData('text/html', '<b>Sign up</b> <i>styled</i>')
        const ev = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
        const handled = !ta.dispatchEvent(ev)
        if (!handled) { /* no paste handler (BEFORE): insert as the browser would, plain text as-is */ document.execCommand('insertText', false, text) }
      }, PASTE)
    }
    await page.waitForTimeout(150)
    p = await probe()
    console.log(`    (${name}: pasted by ${how})`)
    if (!BEFORE) {
      visible(p, 'pasted')
      t(`${name}: the paste is plain text — line breaks as \\n, no-break spaces as spaces, curly quotes kept, {email} kept`, p.value === PLAIN, { got: p.value, want: PLAIN })
      t(`${name}: the live value is highlighted in the mirror while editing`, p.tokens.includes('{email}'), p.tokens)
      t(`${name}: still focused, caret at the end of the paste`, p.focused && await page.evaluate(() => { const ta = document.querySelector('textarea[aria-label="Answer"]'); return ta.selectionStart === ta.value.length }))
    }
    await shot(`a-${BEFORE ? 'before' : 'after'}-${name}-pasted.png`)

    // 3 · a long multi-line answer (inserted as typing does), then more typed at the end
    await page.evaluate(() => document.querySelector('textarea[aria-label="Answer"]').select())
    await page.keyboard.insertText(LONG)
    await page.keyboard.type(' The end.')
    p = await probe()
    if (!BEFORE) {
      visible(p, 'long')
      t(`${name} long: every line is in the mirror`, p.value === LONG + ' The end.' && p.mText === p.value + '\n')
    }
    await shot(`a-${BEFORE ? 'before' : 'after'}-${name}-long.png`)

    // 4 · click away: saved, and the box at rest shows the same text
    await page.click('h2')
    await page.waitForTimeout(150)
    const rest = await page.evaluate(() => document.querySelector('[aria-label="Edit Answer"]')?.textContent)
    const saved = await page.evaluate(() => window.__saved.filter(b => b.action === 'item.update').map(b => b.patch.answerEn))
    if (!BEFORE) t(`${name}: on blur it is saved once, and the box at rest shows the same text`, saved.length === 1 && saved[0] === LONG + ' The end.' && rest === LONG + ' The end.', { saved: saved.length, rest: rest?.slice(0, 80) })

    // 5 · the other boxes on the card: the question (an input) and My notes (a textarea) paint their own text
    if (!BEFORE) {
      const other = await page.evaluate(() => [...document.querySelectorAll('input[aria-label="Question"], textarea[aria-label="My notes"]')].map(el => { const cs = getComputedStyle(el); return { l: el.getAttribute('aria-label'), color: cs.color, bg: cs.backgroundColor } }))
      t(`${name}: the question box and My notes paint their own text (no mirror there)`, other.length === 2 && other.every(o => !/rgba\(0, 0, 0, 0\)/.test(o.color)), other)
    }
    await ctx.close()
  }
  fs.rmSync(tmp, { recursive: true, force: true })
}

module.exports = { t, head, DEV, OUT, REPO }

if (require.main === module) {
  ;(async () => {
    fs.mkdirSync(OUT, { recursive: true })
    const pw = require(path.join(REPO, 'node_modules/playwright'))
    const browsers = [['webkit', await pw.webkit.launch()], ['chromium', await pw.chromium.launch()]]
    try {
      if (ONLY.includes('A')) await partA(browsers)
      if (ONLY.includes('B') && !BEFORE) await require('./faq-email-1-b.cjs').partB(browsers, { t, head })
    } finally { for (const [, b] of browsers) await b.close() }
    console.log(`\n${pass} passed, ${fail} failed`)
    process.exit(fail ? 1 : 0)
  })().catch(e => { console.error(e); process.exit(2) })
}
