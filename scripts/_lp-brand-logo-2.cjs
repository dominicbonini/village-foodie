/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
// scripts/_lp-brand-logo-2.cjs — ⚠️ RE-PINNED (brand-logo-2, 15 December 2026, docs/brand-logo-2-report.md): THE NAMED CHANGE OF
// brand-logo-2 to every rendered page, for the harnesses that compare a page (or its metadata) with an older snapshot. A MODULE; it
// asserts nothing. It rewrites TODAY's output back into the output before brand-logo-2, so every other byte is still compared:
//   • the wordmark files: brand-logo-2 deleted the old-orange public/logos/hatchgrab-wordmark(-white).svg and pointed lib/brand.ts at
//     the landing-orange hatchgrab-wordmark-landing(-white).svg — put back: "-landing" dropped from the two names. ⚠️ The new landing
//     (components/public/landing/, the preview) ALREADY used the -landing files before brand-logo-2, so a snapshot of THAT page must
//     not be passed through here; none of the harnesses that call this captures it;
//   • the cache version: favicon.ico, icon-192.png, icon-512.png and apple-touch-icon.png went from ?v=3 to ?v=4 — put back ?v=3;
//   • the share card (og:image / twitter:image) and the e-mail logo PNG gained ?v=4 — put back: no query.
// Nothing else changed in any page's HTML: the <img> the HatchGrabWordmark component draws has the same attributes, in the same order,
// as the <img> each page drew itself (measured: docs/brand-logo-2/before-boxes.json = after-boxes.json, every box).
//   asBefore(x) — x a string, or any JSON value (strings inside arrays / objects are rewritten, keys too); anything else returned as is.
//   LANDED — brand-logo-2 is in this tree (so a harness run on an older worktree leaves its input alone).
const fs = require('fs'), path = require('path')
const REPO = path.resolve(__dirname, '..')
const LANDED = /BRAND_ASSET_VERSION = '4'/.test(fs.readFileSync(path.join(REPO, 'lib/brand.ts'), 'utf8'))

const RULES = [
  [/hatchgrab-wordmark-landing-white\.svg/g, 'hatchgrab-wordmark-white.svg'],
  [/hatchgrab-wordmark-landing\.svg/g, 'hatchgrab-wordmark.svg'],
  [/(favicon\.ico|icon-192\.png|icon-512\.png|apple-touch-icon\.png)\?v=4/g, '$1?v=3'],
  [/(hatchgrab-share-card\.png|hatchgrab-logo\.png)\?v=4/g, '$1'],
]
function str(s) { let o = s; for (const [re, to] of RULES) o = o.replace(re, to); return o }
function asBefore(x) {
  if (!LANDED) return x
  if (typeof x === 'string') return str(x)
  if (Array.isArray(x)) return x.map(asBefore)
  if (x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype) return Object.fromEntries(Object.entries(x).map(([k, v]) => [str(k), asBefore(v)]))
  return x
}
module.exports = { asBefore, LANDED, RULES }
