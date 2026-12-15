#!/usr/bin/env node
// scripts/brand-register.cjs — brand-logo-2 (15 December 2026, docs/brand-logo-2-report.md). Listed in scripts/harnesses.json.
//
// 🔴 ONE SOURCE FOR THE HATCHGRAB LOGO. lib/brand.ts names every logo and icon file; docs/brand-register.md lists every place one is
// shown. This check FAILS when:
//   1 · any product source file other than lib/brand.ts names a logo or icon file (a path or a bare file name — comments included:
//       a stale path in a comment is how a second copy starts);
//   2 · an asset lib/brand.ts names is missing from the register, or missing on disk;
//   3 · a logo / icon file on disk is named by nothing in lib/brand.ts (a stray copy);
//   4 · public/manifest.json (static, cannot import lib/brand) lists an icon URL that is not lib/brand's path + its version;
//   5 · any logo SVG / PNG on disk still carries the OLD orange #EF8B2C (the SVG fill, or ≥ 0.5 % of a raster's opaque pixels);
//   6 · a register row points at a file:line that no longer mentions the logo it describes (the register drifts with the code).
// Exempt, by exact content: the two ROUTING lists that name public files without showing them (proxy.ts's matcher, lib/top-level-routes.ts).
//   node scripts/brand-register.cjs
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
const fs = require('fs'); const path = require('path')
const REPO = path.resolve(__dirname, '..')
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 1200)}` : ''}`) } }

// ── what counts as naming a logo / icon file ─────────────────────────────────────────────────────────────────────────────
const LOGO_NAME = /hatchgrab-(?:wordmark|logo|share-card|icon)[A-Za-z0-9@_-]*\.(?:svg|png)|\bicon-(?:192|512)(?:-maskable)?\.png|apple-touch-icon\.png|favicon\.ico/g
const SOURCE_DIRS = ['app', 'components', 'lib', 'hooks', 'content']
const SOURCE_FILES = ['proxy.ts', 'next.config.ts', 'capacitor.config.ts', 'public/manifest.json', 'public/sw.js', 'public/offline.html']
const EXT = /\.(tsx?|jsx?|mjs|cjs|css|json|md|html)$/
const EXEMPT_LINES = [
  { file: 'proxy.ts', re: /^\s*'\/\(\(\?!_next\/static\|_next\/image\|favicon\.ico\|apple-touch-icon\.png\|logos\|/, why: 'the proxy matcher: routes public files, shows none' },
  { file: 'lib/top-level-routes.ts', re: /^export const PUBLIC_TOP_FILES: readonly string\[\] = \[/, why: 'the list of files at the site root (routing)' },
]
function walk(dir, out = []) {
  const abs = path.join(REPO, dir)
  if (!fs.existsSync(abs)) return out
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue
    const rel = path.join(dir, e.name)
    if (e.isDirectory()) walk(rel, out)
    else if (EXT.test(e.name)) out.push(rel)
  }
  return out
}

// ── lib/brand.ts: the assets ─────────────────────────────────────────────────────────────────────────────────────────────
const brand = read('lib/brand.ts')
const assets = {}   // CONSTANT → '/path'
for (const m of brand.matchAll(/^export const ([A-Z0-9_]+)\s*=\s*'(\/[^']+\.(?:svg|png|ico))'/gm)) assets[m[1]] = m[2]
const version = (brand.match(/^export const BRAND_ASSET_VERSION = '([^']+)'/m) || [])[1]
console.log(`lib/brand.ts: ${Object.keys(assets).length} assets, version ${version}`)
t('lib/brand.ts names the logo SVGs, PNGs, share card and icons', ['HATCHGRAB_WORDMARK_SVG', 'HATCHGRAB_WORDMARK_WHITE_SVG', 'HATCHGRAB_LOGO_PNG', 'HATCHGRAB_LOGO_PNG_1X',
  'HATCHGRAB_LOGO_WHITE_PNG', 'HATCHGRAB_LOGO_WHITE_PNG_1X', 'HATCHGRAB_SHARE_CARD_PNG', 'FAVICON_ICO', 'ICON_192_PNG', 'ICON_512_PNG', 'ICON_512_MASKABLE', 'APPLE_TOUCH_ICON',
  'HATCHGRAB_ICON_SVG'].every(k => assets[k]), Object.keys(assets))
t('lib/brand.ts points at the register (first lines)', /docs\/brand-register\.md/.test(brand.split('\n').slice(0, 4).join('\n')))
t('lib/brand.ts has a cache version', !!version)
for (const [k, p] of Object.entries(assets)) t(`${k} exists on disk (public${p})`, fs.existsSync(path.join(REPO, 'public', p)))

// ── 1 · nobody else names a logo file ───────────────────────────────────────────────────────────────────────────────────
const files = [...new Set([...SOURCE_DIRS.flatMap(d => walk(d)), ...SOURCE_FILES.filter(f => fs.existsSync(path.join(REPO, f)))])].filter(f => f !== 'lib/brand.ts')
const offenders = []
const manifestHits = []
for (const f of files) {
  const lines = read(f).split('\n')
  lines.forEach((line, i) => {
    const hits = line.match(LOGO_NAME); if (!hits) return
    if (EXEMPT_LINES.some(e => e.file === f && e.re.test(line))) return
    if (f === 'public/manifest.json') { manifestHits.push(...hits); return }
    offenders.push(`${f}:${i + 1}  ${hits.join(', ')}`)
  })
}
t(`no file outside lib/brand.ts names a logo or icon file (${files.length} files read)`, offenders.length === 0, '\n      ' + offenders.join('\n      '))
for (const e of EXEMPT_LINES) t(`exempt line still there exactly once: ${e.file} (${e.why})`, read(e.file).split('\n').filter(l => e.re.test(l)).length === 1)

// ── 4 · the manifest's icons are lib/brand's, versioned ─────────────────────────────────────────────────────────────────
{
  const man = JSON.parse(read('public/manifest.json'))
  const want = [assets.ICON_192_PNG, assets.ICON_512_PNG, assets.APPLE_TOUCH_ICON].map(p => `${p}?v=${version}`)
  t('public/manifest.json icons = lib/brand paths + ?v=' + version, JSON.stringify(man.icons.map(i => i.src)) === JSON.stringify(want), man.icons.map(i => i.src))
}

// ── 3 · no stray logo / icon file on disk ───────────────────────────────────────────────────────────────────────────────
{
  const onDisk = [...fs.readdirSync(path.join(REPO, 'public/logos')).filter(f => /^hatchgrab-/.test(f)).map(f => `/logos/${f}`),
    ...fs.readdirSync(path.join(REPO, 'public/icons')).filter(f => /\.(png|svg)$/.test(f)).map(f => `/icons/${f}`),
    ...['/favicon.ico', '/apple-touch-icon.png'].filter(f => fs.existsSync(path.join(REPO, 'public', f)))]
  const named = new Set(Object.values(assets))
  t('every HatchGrab logo / icon file on disk is named in lib/brand.ts (no stray copies)', onDisk.every(f => named.has(f)), onDisk.filter(f => !named.has(f)))
}

// ── 2 + 6 · the register ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  const reg = read('docs/brand-register.md')
  const missing = Object.keys(assets).filter(k => !reg.includes('`' + k + '`'))
  t('every lib/brand asset constant appears in docs/brand-register.md', missing.length === 0, missing)
  // rows that cite `file:line` — each must still mention a lib/brand constant, HatchGrabWordmark, a brand helper, or a logo file
  const cites = [...reg.matchAll(/`((?:app|components|lib)\/[^`:]+):(\d+)`/g)].map(m => ({ file: m[1], line: +m[2] }))
  // ⚠️ RE-PINNED (emails-i18n-1, 15 December 2026): lib/email-layout.ts's emailLogo() / emailShell() carry the logo for the newer emails
  const MENTION = /emailLogo\(|emailShell\(|HATCHGRAB_|HatchGrabWordmark|hatchgrabShareCard|brandAssetUrl|versioned\(|FAVICON_ICO|ICON_(?:192|512)|APPLE_TOUCH_ICON|FlowLogo|HATCHGRAB_LOGO_URL|HATCHGRAB_SHARE_CARD/
  const stale = cites.filter(c => { if (!fs.existsSync(path.join(REPO, c.file))) return true; const l = read(c.file).split('\n')[c.line - 1] || ''; return !MENTION.test(l) })
  t(`every file:line the register cites still shows the logo (${cites.length} cited)`, cites.length > 0 && stale.length === 0, stale)
}

// ── 5 · no old orange in the artwork ────────────────────────────────────────────────────────────────────────────────────
;(async () => {
  for (const k of ['HATCHGRAB_WORDMARK_SVG', 'HATCHGRAB_WORDMARK_WHITE_SVG', 'HATCHGRAB_ICON_SVG']) {
    const svg = read('public' + assets[k])
    t(`${k}: no #EF8B2C, has #F26B1D`, !/#EF8B2C/i.test(svg) && /#F26B1D/i.test(svg))
  }
  let sharp = null; try { sharp = require(require.resolve('sharp', { paths: [REPO] })) } catch { /* optional */ }
  const OLD = [0xEF, 0x8B, 0x2C]
  // ±10 per channel: a NEW-orange edge blended with white (244,122,53) sits within ±18 of the old orange, never within ±10
  const near = (p, c) => Math.abs(p[0] - c[0]) <= 10 && Math.abs(p[1] - c[1]) <= 10 && Math.abs(p[2] - c[2]) <= 10
  async function oldShare(buf) {
    const { data } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    let o = 0, tot = 0
    for (let i = 0; i < data.length; i += 4) { if (data[i + 3] < 128) continue; tot++; if (near([data[i], data[i + 1], data[i + 2]], OLD)) o++ }
    return tot ? o / tot : 0
  }
  function icoPngs(buf) { const n = buf.readUInt16LE(4); return Array.from({ length: n }, (_, i) => { const o = 6 + 16 * i; return buf.subarray(buf.readUInt32LE(o + 12), buf.readUInt32LE(o + 12) + buf.readUInt32LE(o + 8)) }) }
  if (!sharp) t('sharp available for the raster colour check', false)
  else {
    const rasters = Object.values(assets).filter(p => /\.(png|ico)$/.test(p)).map(p => 'public' + p)
    const nat = ['ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 'ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png',
      'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png', 'android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png', 'android/app/src/main/res/drawable/splash.png']
    for (const f of [...rasters, ...nat]) {
      const buf = fs.readFileSync(path.join(REPO, f))
      const shares = f.endsWith('.ico') ? await Promise.all(icoPngs(buf).map(oldShare)) : [await oldShare(buf)]
      const worst = Math.max(...shares)
      t(`${f}: old orange < 0.5 % (${(100 * worst).toFixed(2)} %)`, worst < 0.005)
    }
  }
  console.log(`\n${fail ? '🔴' : '✅'} brand-register: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})()
