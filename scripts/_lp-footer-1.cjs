/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
// scripts/_lp-footer-1.cjs — ⚠️ RE-PINNED (footer-1, 30 November 2026, docs/footer-1-report.md): THE NAMED CHANGE OF footer-1 to the
// public footer (components/landing/LandingFooter.tsx, components/landing/CountryMenu.tsx, landing.css), for the harnesses that compare
// a page or the stylesheet with an older snapshot. A MODULE; it asserts nothing. PRECISE: it rewrites TODAY's footer back into the footer
// before footer-1, and throws when an anchor is not there exactly — so every other byte is still compared.
//   asBefore(html) — the desktop footer in columns: the links are now in three groups, each with a heading
//     (<div class="foot-group"><h2 class="foot-h">…</h2>…</div>), .wrap gained `foot-wrap`, the brand block `foot-brand`, and the country
//     trigger a globe (<svg class="cc-globe">, shown from 721px only). Put back: the groups dissolved into the ONE row it was, in its old
//     order — Features · Pricing · [FAQ] · [Compare] · Privacy · Terms · About · Contact — and the two classes and the globe removed.
//     React's generated ids are NOT touched: the footer keeps its child slots (LandingFooter.tsx), so they are the same as before.
//   cssAsBefore(css) — landing.css with footer-1's change put back: each hunk of the commit FOOTER1's change to it, read from git,
//     replaced EXACTLY by the text it replaced — throws when a hunk is not there.
//   LANDED — footer-1 is in this tree (so a harness run on an older worktree leaves its input alone).
const fs = require('fs'), path = require('path')
const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const CSS_FILE = 'app/(public)/(site)/landing/landing.css'
const FOOTER1 = 'ceb01114'   // the footer-1 code commit (its landing.css hunks)
const LANDED = /className="foot-group"/.test(fs.readFileSync(path.join(REPO, 'components/landing/LandingFooter.tsx'), 'utf8'))

const A = '<a [^>]*>[^<]*</a>'
const G = '<div class="foot-group"><h2 class="foot-h">[^<]*</h2>'
const GROUPS = new RegExp(`${G}((?:${A})*)</div>${G}((?:${A})*)</div>${G}((?:${A})*)</div>`, 'g')
const GLOBE = /<svg class="cc-globe"[^>]*>[\s\S]*?<\/svg>/g

function asBefore(html) {
  html = String(html)
  if (!LANDED || !html.includes('class="foot-group"')) return html
  const footers = (html.match(/<div class="wrap foot-wrap">/g) || []).length
  const groups = (html.match(GROUPS) || []).length
  if (!footers || groups !== footers) { const i = html.indexOf('<div class="foot-group">'); throw new Error(`_lp-footer-1 asBefore: ${footers} footer(s) but ${groups} set(s) of three groups: ${html.slice(i, i + 900)}`) }
  const brands = (html.match(/<div class="foot-brand">/g) || []).length
  if (brands !== footers) throw new Error(`_lp-footer-1 asBefore: ${brands} .foot-brand for ${footers} footer(s)`)
  return html
    .replace(/<div class="wrap foot-wrap">/g, '<div class="wrap">')
    .replace(/<div class="foot-brand">/g, '<div>')
    .replace(GROUPS, (all, product, company, legal) => product + legal + company)   // the old row: Product's links, Privacy, Terms, About, Contact
    .replace(GLOBE, '')
}

let HUNKS = null
const hunks = () => HUNKS ?? (HUNKS = execFileSync('git', ['diff', '-U0', `${FOOTER1}~1`, FOOTER1, '--', CSS_FILE], { cwd: REPO, encoding: 'utf8' })
  .split(/\n(?=@@ )/).slice(1).map(h => { const L = h.split('\n').slice(1).filter(l => l !== '\\ No newline at end of file'); return { before: L.filter(l => l.startsWith('-')).map(l => l.slice(1) + '\n').join(''), after: L.filter(l => l.startsWith('+')).map(l => l.slice(1) + '\n').join('') } }))
function cssAsBefore(css) {
  let out = String(css)
  if (!LANDED) return out
  for (const h of hunks()) {
    if (!out.includes(h.after)) throw new Error('_lp-footer-1 cssAsBefore: a hunk of ' + FOOTER1 + ' is not in the file: ' + h.after.slice(0, 80))
    out = out.replace(h.after, () => h.before)
  }
  return out
}

module.exports = { asBefore, cssAsBefore, LANDED, FOOTER1 }
