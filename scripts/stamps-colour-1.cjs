#!/usr/bin/env node
// scripts/stamps-colour-1.cjs — stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md). STAMPS IN COLOUR + THE ACCOUNTING
// PREVIEW'S DEFAULT + "{tax} RATES". Offline: nothing is fetched, nothing is written outside the scratch folder.
//   1 · the five choices: logo / emoji / star / heart / flame; old food icons read (and saved) as 'emoji'; migration 20261197's list
//   2 · "Your emoji": truck_emoji → the cuisine's → 🍕; every emoji a truck can pick is in the bundled Noto set; the star otherwise
//   3 · the logo stamp: full colour, a circle it fills; a wide logo fitted inside (never cut off); the card colour kept
//   4 · the Wallet strip: earned = the picture in colour on white; to go = greyscale, faint, in a dashed ring; the logo inside a thin ring
//   5 · the pages: one StampCard (44 px), five chips, no mask route, no food icons; 20 stamps fit a 375 px phone
//   6 · the accounting preview: not connected by default, "Pretend Xero is connected", `off`; production unchanged
//   7 · "{tax} rates" + the help line; the words in every used language base; removed words gone
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const REPO = path.resolve(__dirname, '..')
const kit = require('./_render-kit.cjs')({ cacheTag: 'stamps-colour-1' })
// ⚠️ RE-PINNED (reports-one-1, 29 December 2026): AccountingSettings.tsx, AccountingDownloads.tsx and ReportsSent.tsx were removed (Reports ›
// Sales is one report with an Accounting panel); this round's checks on them read them as they last stood (5d7a66c2) — what this round
// built. Today's screen is checked by scripts/reports-one-1.cjs and reports-one-1-screens.cjs.
const RO1_GONE = ['components/manage/AccountingSettings.tsx', 'components/manage/AccountingDownloads.tsx', 'components/manage/reports/ReportsSent.tsx']
const read = f => (RO1_GONE.includes(f) && !fs.existsSync(path.join(REPO, f)) ? require('child_process').execFileSync('git', ['show', `5d7a66c2:${f}`], { cwd: REPO, encoding: 'utf8' }) : fs.readFileSync(path.join(REPO, f), 'utf8'))
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  ✗ ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const req = cookie => ({ headers: { get: n => (n.toLowerCase() === 'cookie' ? cookie : null) } })
const KEYS = ['XERO_CLIENT_ID', 'XERO_CLIENT_SECRET', 'INTUIT_CLIENT_ID', 'INTUIT_CLIENT_SECRET', 'QUICKBOOKS_CLIENT_ID', 'QUICKBOOKS_CLIENT_SECRET', 'ACCOUNTING_TOKEN_KEY']
const USED = 'am-ET ar-AE az-AZ bg-BG bn-BD bs-BA ca-AD cs-CZ da-DK de-DE el-GR es-ES et-EE fi-FI fr-FR he-IL hr-HR hu-HU hy-AM id-ID is-IS it-IT ja-JP ka-GE kk-KZ km-KH ko-KR lo-LA lt-LT lv-LV mk-MK mn-MN ms-MY nb-NO ne-NP nl-NL pl-PL pt-BR pt-PT ro-RO ru-KZ si-LK sk-SK sl-SI sq-AL sr-RS sv-SE sw-TZ th-TH tr-TR uk-UA uz-UZ zh-HK zh-TW'.split(' ')

;(async () => {
  for (const k of KEYS) delete process.env[k]
  globalThis.__sharp = require(require.resolve('sharp', { paths: [REPO] }))
  const sharp = globalThis.__sharp
  const stubs = { sharp: 'module.exports = globalThis.__sharp' }
  const L = await kit.bundle('sc1', [
    "export * as E from '@/lib/loyalty/stamp-emoji'",
    "export { STAMP_EMOJI_KEYS } from '@/lib/loyalty/stamp-emoji-set'",
    "export * as M from '@/lib/loyalty/model'",
    "export { settingsOf } from '@/lib/loyalty/store'",
    "export * as Mark from '@/lib/loyalty/mark'",
    "export { stripPng, stripLayout, stampPicture } from '@/lib/loyalty/wallet/strip'",
    "export { pictureSvg } from '@/lib/loyalty/picture-server'",
    "export { FOOD_EMOJI_CATEGORIES } from '@/lib/food-emoji'",
    "export { CUISINE_EMOJI } from '@/lib/cuisines'",
    "export { stampRowSizes } from '@/lib/loyalty/rows'",
  ].join('\n'), { stubs })
  const { E, M } = L
  const PV_ENTRY = "export { accountingPreviewState, providersNeedingKeys, PREVIEW_CONNECTED } from '@/lib/accounting/preview'"
  const DEV = await kit.bundle('sc1-dev', PV_ENTRY, {})
  const PROD = await kit.bundle('sc1-prod', PV_ENTRY, { define: { 'process.env.NODE_ENV': '"production"' } })

  head('1 · THE FIVE CHOICES')
  {
    t('exactly five: logo · emoji · star · heart · flame', E.STAMP_STYLES.join() === 'logo,emoji,star,heart,flame')
    t('an old food icon reads as "emoji" (pizza … cake); a new value as itself; junk / null → automatic', ['pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake'].every(v => E.stampStyleOf(v) === 'emoji')
      && E.STAMP_STYLES.every(v => E.stampStyleOf(v) === v) && E.stampStyleOf('sushi') === null && E.stampStyleOf(null) === null)
    t('the store reads an old saved "taco" as "emoji"', L.settingsOf({ truck_id: 't', stamp_style: 'taco', reward_expiry: '12m' }).stampStyle === 'emoji')
    const mig = read('supabase/migrations/20261197_stamps_colour_1.sql')
    t('migration 20261197: the column also accepts "emoji" and keeps the old values allowed; no row changed', /'logo', 'emoji', 'star', 'heart', 'flame',\s*'pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake'/.test(mig) && !/\bupdate\b|\bdelete\b/i.test(mig.replace(/--.*$/gm, '')))
    const model = read('lib/loyalty/model.ts')
    t('a save with an old food icon is saved as "emoji" (only the five new values are written)', /const st = stampStyleOf\(v\.stampStyle\); if \(!st\) problems\.push\('stamp_style'\); else v\.stampStyle = st/.test(model))
    t('automatic: the logo when there is one, else the emoji; "logo" chosen without a logo → the emoji', E.chosenStyle(null, true) === 'logo' && E.chosenStyle(null, false) === 'emoji' && E.chosenStyle('logo', false) === 'emoji' && E.chosenStyle('heart', true) === 'heart')
    t('what the stamps show: logo / emoji / ⭐ ❤️ 🔥', E.resolveStampStyle(null, true, '🌮').kind === 'logo' && E.resolveStampStyle(null, false, '🌮').emoji === '🌮' && E.resolveStampStyle('emoji', true, '🌮').emoji === '🌮'
      && E.resolveStampStyle('star', true, '🌮').emoji === '⭐' && E.resolveStampStyle('heart', false, '🌮').emoji === '❤️' && E.resolveStampStyle('flame', false, '🌮').emoji === '🔥' && E.resolveStampStyle('logo', false, '☕').emoji === '☕')
  }

  head('2 · "YOUR EMOJI" AND THE BUNDLED SET')
  {
    t('the menu\'s rule: truck_emoji, then the first cuisine with an emoji, then 🍕', E.truckEmojiOf({ truck_emoji: '🍜', cuisine_type: 'Pizza' }) === '🍜' && E.truckEmojiOf({ truck_emoji: null, cuisine_type: 'Other, Coffee' }) === '☕'
      && E.truckEmojiOf({ cuisine_type: 'Fish & Chips' }) === '🍟' && E.truckEmojiOf({ cuisine_type: 'Martian food' }) === '🍕' && E.truckEmojiOf({}) === '🍕' && E.truckEmojiOf({ truck_emoji: '  ' }) === '🍕')
    const pickable = [...new Set([...L.FOOD_EMOJI_CATEGORIES.flatMap(c => c.emojis), ...Object.values(L.CUISINE_EMOJI), '🍕', '⭐', '❤️', '🔥'])]
    const missing = pickable.filter(e => !E.emojiBundled(e))
    t(`every emoji a truck can pick (${pickable.length}: the picker, the cuisines, 🍕 ⭐ ❤️ 🔥) is in the set`, missing.length === 0, missing)
    const files = fs.readdirSync(path.join(REPO, 'public/loyalty-emoji')).filter(f => f.endsWith('.svg'))
    t(`one SVG file per bundled key (${L.STAMP_EMOJI_KEYS.length}), each a real SVG`, files.length === L.STAMP_EMOJI_KEYS.length && L.STAMP_EMOJI_KEYS.every(k => /<svg/.test(read(`public/loyalty-emoji/${k}.svg`))))
    t('keys follow Noto\'s naming (U+FE0F dropped, ZWJ kept): ❤️ → 2764, 🍽️ → 1f37d, 👨‍🍳 → 1f468_200d_1f373', E.emojiKey('❤️') === '2764' && E.emojiKey('🍽️') === '1f37d' && E.emojiKey('👨‍🍳') === '1f468_200d_1f373')
    t('an emoji not in the set (🦄) shows the star', E.pictureUrl('🦄') === '/loyalty-emoji/2b50.svg' && E.pictureUrl('🍕') === '/loyalty-emoji/1f355.svg')
    t('the licence sits with the files, and THIRD_PARTY_NOTICES.md names Noto Color Emoji', /SIL Open Font License/.test(read('public/loyalty-emoji/LICENSE.txt')) && /Noto Color Emoji/.test(read('THIRD_PARTY_NOTICES.md')) && /Apache/.test(read('THIRD_PARTY_NOTICES.md')))
    t('the picker\'s list lives in lib/food-emoji.ts (Manage imports it — one list for the picker and the set)', /import \{ FOOD_EMOJI_CATEGORIES \} from '@\/lib\/food-emoji'/.test(read('app/(app)/manage/[token]/page.tsx')) && !/const FOOD_EMOJI_CATEGORIES = \[/.test(read('app/(app)/manage/[token]/page.tsx')))
    const svg = await L.pictureSvg('🌮')
    t('the server reads the same SVG for the Wallet (and the star for an unknown emoji)', svg.equals(fs.readFileSync(path.join(REPO, 'public/loyalty-emoji/1f32e.svg'))) && (await L.pictureSvg('🦄')).equals(fs.readFileSync(path.join(REPO, 'public/loyalty-emoji/2b50.svg'))))
    t('next.config.ts puts public/loyalty-emoji in the Apple Wallet routes\' bundles', /'\/api\/wallet\/apple': \['\.\/public\/loyalty-emoji\/\*\*'\]/.test(read('next.config.ts')) && /'\/api\/wallet\/apple\/v1\/\[\.\.\.path\]': \['\.\/public\/loyalty-emoji\/\*\*'\]/.test(read('next.config.ts')))
  }

  const px = async (png, x, y) => { const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); const i = (y * info.width + x) * 4; return [data[i], data[i + 1], data[i + 2], data[i + 3]] }
  head('3 · THE LOGO STAMP: FULL COLOUR, A CIRCLE IT FILLS; A WIDE LOGO FITTED INSIDE')
  {
    // a square badge: a red square plate with a white star — fills the circle
    const square = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#fff"/><rect x="30" y="30" width="240" height="240" fill="#C8102E"/><circle cx="150" cy="150" r="50" fill="#fff"/></svg>')).png().toBuffer()
    const s = await L.Mark.logoToStamp(square)
    const meta = s.png ? await sharp(s.png).metadata() : {}
    t('a square logo: ok, "fill", a 256 px PNG with transparency', s.ok && s.fit === 'fill' && meta.width === 256 && meta.height === 256 && meta.hasAlpha, { ok: s.ok, fit: s.fit, meta: [meta.width, meta.height, meta.hasAlpha] })
    const corner = await px(s.png, 2, 2), edge = await px(s.png, 128, 4), centre = await px(s.png, 128, 128), red = await px(s.png, 60, 128)
    t('cropped to a circle: transparent corners; the plate (trimmed of its white border) reaches the circle\'s edge, in its own red', corner[3] === 0 && edge[3] > 200 && edge[0] > 150 && edge[1] < 80 && red[0] > 150 && red[1] < 80, { corner, edge, red })
    t('full colour (not one black shape): the white centre stays white', centre[0] > 230 && centre[1] > 230 && centre[2] > 230, centre)
    t('the card colour still comes from the logo (darkened for white text)', /^#[0-9A-F]{6}$/.test(s.colour || '') && s.colour !== L.Mark.DEFAULT_CARD_COLOUR, s.colour)
    // a wordmark 4:1 — fitted inside the circle: its two ends are inside, not cut off
    const word = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="800" height="200"><rect width="800" height="200" fill="#fff"/><rect x="0" y="40" width="800" height="120" fill="#1D4ED8"/></svg>')).png().toBuffer()
    const w = await L.Mark.logoToStamp(word)
    t('a wide wordmark (4:1): "inside"', w.ok && w.fit === 'inside', { ok: w.ok, fit: w.fit, aspect: w.aspect })
    // the bar's left and right ends, at the vertical middle: blue inside the circle, then white between it and the circle's edge
    let left = -1, right = -1
    for (let x = 0; x < 256; x++) { const p = await px(w.png, x, 128); if (p[2] > 150 && p[0] < 100) { if (left < 0) left = x; right = x } }
    const rim = await px(w.png, 3, 128)
    t('…not cut off: the whole bar sits inside the circle with white round it (both ends ≥ 10 px from the edge)', left >= 10 && right <= 245 && right - left > 180, { left, right })
    t('…on the white circle (the rim is white, the corners transparent)', rim[0] > 230 && rim[3] > 200 && (await px(w.png, 1, 1))[3] === 0, rim)
    t('a 1.2:1 logo still fills; 1.3:1 is fitted inside', L.Mark.WIDE_ASPECT === 1.2)
    const bad = await L.Mark.logoToStamp(Buffer.from('not an image'))
    t('an unreadable logo → not ok (the pages draw the emoji instead)', bad.ok === false && bad.png === null)
    const mark = read('lib/loyalty/mark.ts')
    t('the "one black shape" is gone: no mask, no ink/photo checks, no "doesn\'t work small" fallback', !/otsu|INK_MIN|PHOTO_MID|logoToMark|markForLogo|resolveStampStyle/.test(mark))
  }

  head('4 · THE WALLET STRIP IN COLOUR')
  {
    const taco = await L.pictureSvg('🌮')
    const strip = await L.stripPng({ colour: '#0F2440', target: 8, filled: 3, mark: { kind: 'emoji', svg: taco }, scale: 2 })
    const lay = L.stripLayout(8, 2), r = lay.d / 2
    const c0 = lay.cells[0], c7 = lay.cells[7]
    const edge0 = await px(strip, c0.x + Math.round(r), c0.y + 3)
    // the earned taco: a coloured (saturated) pixel somewhere in the middle; the stamp to go: only greys (r ≈ g ≈ b) inside
    const sat = p => Math.max(p[0], p[1], p[2]) - Math.min(p[0], p[1], p[2])
    let earnedSat = 0, toGoSat = 0, toGoMax = 0
    for (let dy = -10; dy <= 10; dy += 2) for (let dx = -10; dx <= 10; dx += 2) {
      const e = await px(strip, c0.x + Math.round(r) + dx, c0.y + Math.round(r) + dy); earnedSat = Math.max(earnedSat, sat(e))
      const g = await px(strip, c7.x + Math.round(r) + dx, c7.y + Math.round(r) + dy)
      // the card's navy shows through a faint grey (28%: at most ~0.28 × 255 per channel, under 250 in all three): how far it moves from the navy
      toGoMax = Math.max(toGoMax, Math.abs(g[0] - 0x0F) + Math.abs(g[1] - 0x24) + Math.abs(g[2] - 0x40)); toGoSat = Math.max(toGoSat, sat(g) - sat([0x0F, 0x24, 0x40]))
    }
    t('earned: a white circle with the emoji in colour', edge0.every((v, i) => i === 3 || v > 240) && earnedSat > 80, { edge0, earnedSat })
    t('to go: the same picture faded — greyscale and faint over the card colour (no colour of its own)', toGoMax > 4 && toGoMax < 250 && toGoSat <= 12, { toGoMax, toGoSat })
    const logo = (await L.Mark.logoToStamp(await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#C8102E"/></svg>')).png().toBuffer())).png
    const s2 = await L.stripPng({ colour: '#334155', target: 8, filled: 2, mark: { kind: 'logo', png: logo }, scale: 2 })
    const ring = await px(s2, c0.x + Math.round(r), c0.y + 1), inside = await px(s2, c0.x + Math.round(r), c0.y + 8)
    t('the logo: fills the earned circle inside a thin white ring, in its own red', ring[0] > 230 && ring[1] > 230 && inside[0] > 150 && inside[1] < 80, { ring, inside })
    const s3 = await L.stripPng({ colour: '#334155', target: 20, filled: 5, mark: { kind: 'emoji', svg: taco }, scale: 3 })
    t('20 stamps still fit the strip (four rows of 5) at 3x', (await sharp(s3).metadata()).width === 1125 && L.stripLayout(20, 3).cells.every(c => c.x >= 0 && c.x + L.stripLayout(20, 3).d <= 1125 && c.y + L.stripLayout(20, 3).d <= 369))
    const srv = read('lib/loyalty/wallet/server.ts'), apple = read('lib/loyalty/wallet/apple.ts')
    t('the pass: the logo stamp, else the emoji\'s bundled SVG (stripMark); the icon uses the same picture', /\{ kind: 'emoji', svg: await pictureSvg\(/.test(srv) && /stampPicture\(mark, Math\.round\(size \* 0\.86\), 0, false\)/.test(apple))
    t('Wallet stays behind its environment variables (lib/loyalty/wallet/config.ts untouched)', require('child_process').execFileSync('git', ['diff', 'HEAD', '--', 'lib/loyalty/wallet/config.ts'], { cwd: REPO, encoding: 'utf8' }) === '')
  }

  head('5 · THE PAGES')
  {
    const card = read('components/loyalty/StampCard.tsx')
    t('one StampCard everywhere: 44 px circles; earned white with the picture (logo 100% inside a 2 px ring, emoji 70%); to go dashed, greyscale 28%', /export const STAMP_PX = 44/.test(card) && /const RING = 2/.test(card) && /const EMOJI_SHARE = 0\.7/.test(card)
      && /grayscale\(1\) opacity\(0\.28\)/.test(card) && /dashed rgba\(255,255,255,0\.55\)/.test(card) && !/mask/i.test(card.replace(/^\/\/.*$/gm, '')))
    for (const f of ['components/manage/LoyaltySettings.tsx', 'components/loyalty/OrderStampCard.tsx', 'components/dashboard/LoyaltyPanel.tsx'])
      t(`${f} draws the stamps with StampCard / StampCircles`, /from '@\/components\/loyalty\/StampCard'|from '\.\/StampCard'/.test(read(f)))
    const ls = read('components/manage/LoyaltySettings.tsx')
    t('"Stamps show": Your logo (only with a logo) · Your emoji · Star · Heart · Flame — no food icons, no "More ▾"', /\[\.\.\.\(hasLogo \? \['logo' as const\] : \[\]\), 'emoji' as const, \.\.\.PICTURES\]/.test(ls) && /const PICTURES = \['star', 'heart', 'flame'\] as const/.test(ls) && !/moreOpen|MORE_ICONS|FIRST_ICONS|logoFallback/.test(ls))
    t('the mask route is gone; /api/loyalty/stamp serves the logo stamp', !fs.existsSync(path.join(REPO, 'app/api/loyalty/mark')) && /stampForLogo/.test(read('app/api/loyalty/stamp/[truckId]/route.ts')) && !fs.existsSync(path.join(REPO, 'lib/loyalty/icons.ts')))
    const sizes = L.stampRowSizes(20)
    const rowW = Math.max(...sizes) * 44 + (Math.max(...sizes) - 1) * 8
    t(`20 stamps on a 375 px phone: rows of ${sizes.join('+')}, a row is ${rowW} px — inside 375 − 2×16 (page) − 2×16 (card) = 311`, rowW <= 311, { sizes, rowW })
  }

  head('6 · THE ACCOUNTING PREVIEW ON LOCALHOST')
  {
    t('dev, no cookie → NOT connected (the real not-connected state; Connect buttons needing keys)', DEV.accountingPreviewState(req(null)) === 'disconnected' && JSON.stringify(DEV.providersNeedingKeys(req(null))) === '["xero","quickbooks"]')
    t('dev, "Pretend Xero is connected" (hg-accounting-preview=connected) → the pretend connection', DEV.PREVIEW_CONNECTED === 'connected' && DEV.accountingPreviewState(req('hg-accounting-preview=connected')) === 'connected')
    t('dev, the old "on" and the preview\'s Disconnect ("disconnected") → not connected; "off" → the real behaviour', DEV.accountingPreviewState(req('hg-accounting-preview=on')) === 'disconnected' && DEV.accountingPreviewState(req('hg-accounting-preview=disconnected')) === 'disconnected' && DEV.accountingPreviewState(req('hg-accounting-preview=off')) === null && DEV.providersNeedingKeys(req('hg-accounting-preview=off')).length === 0)
    t('🔴 production: every cookie → none (unchanged)', [null, 'hg-accounting-preview=connected', 'hg-accounting-preview=on', 'hg-accounting-preview=off'].every(c => PROD.accountingPreviewState(req(c)) === null && PROD.providersNeedingKeys(req(c)).length === 0))
    const um = read('components/dashboard/UserMenu.tsx')
    t('the ? menu\'s Dev preview: "Pretend Xero is connected" (off by default) sets hg-accounting-preview=connected; off puts "on" back', /const xeroOn = accountingOn && readCookie\('hg-accounting-preview'\) === 'connected'/.test(um) && /\['hg-accounting-preview', xeroOn \? 'on' : 'connected'\]/.test(um) && /devXeroConnected/.test(um))
  }

  head('7 · "{tax} RATES" AND THE WORDS')
  {
    const M2 = f => JSON.parse(read(`messages/${f}.json`))
    const gb = M2('en-GB')
    t('en-GB: "{tax} rates" / "Match each rate you charge to the same rate in {program}." / "Your emoji" / "Pretend Xero is connected"', gb.manageSettings.accounting.row.tax === '{tax} rates' && gb.manageSettings.accounting.taxRatesHelp === 'Match each rate you charge to the same rate in {program}.'
      && gb.manageSettings.loyalty.yourEmoji === 'Your emoji' && gb.userMenu.devXeroConnected === 'Pretend Xero is connected')
    const missing = [], kept = []
    for (const f of ['en-GB', ...USED]) {
      const d = M2(f); const A = d.manageSettings.accounting, Lo = d.manageSettings.loyalty
      if (!(A.row.tax.includes('{tax}') && A.taxRatesHelp.includes('{program}') && Lo.yourEmoji && d.userMenu.devXeroConnected && d.userMenu.devXeroConnected.includes('Xero'))) missing.push(f)
      if (A.row.tax === gb.manageSettings.accounting.row.tax && f !== 'en-GB') kept.push(f)
    }
    t('all 54 used bases (and en-GB): "{tax} …" heading, the help line with {program}, "Your emoji", the Dev preview switch', missing.length === 0, missing)
    const gone = []
    for (const f of fs.readdirSync(path.join(REPO, 'messages')).filter(x => x.endsWith('.json'))) {
      const Lo = (JSON.parse(read(`messages/${f}`)).manageSettings || {}).loyalty || {}
      if ('moreIcons' in Lo || 'logoFallback' in Lo || ['pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake'].some(k => (Lo.icon || {})[k])) gone.push(f)
    }
    t('the food icons\' names, "More" and the logo fallback line are gone from every file (regional overrides too)', gone.length === 0, gone)
    t('regional words: es-AR "Alícuotas de {tax}", es-MX / es-UY / es-PY "Tasas de {tax}"', M2('es-AR').manageSettings.accounting.row.tax === 'Alícuotas de {tax}' && ['es-MX', 'es-UY', 'es-PY'].every(f => M2(f).manageSettings.accounting.row.tax === 'Tasas de {tax}'))
    const ac = read('components/manage/AccountingSettings.tsx')
    t('Settings › Accounting: the tax row shows the help line under "{tax} rates", the heading starts with a capital', /'tax', t\('accounting\.taxRatesHelp', \{ program \}\)\)/.test(ac) && /first-letter:uppercase/.test(ac))
  }

  console.log(`\n${fail ? '✗' : '✓'} stamps-colour-1: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
