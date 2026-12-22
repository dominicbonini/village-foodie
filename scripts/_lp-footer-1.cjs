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
//     footer-1c (30 November 2026, docs/footer-1c-report.md): the wordmark is wrapped in the link home (<a href="…" class="foot-home"
//     aria-label="…">, the header logo's address and name) — taken off first, so the bare <img> is back where it was.
//   cssAsBefore(css) — landing.css with footer-1's change put back: each hunk of the commit FOOTER1's change to it, read from git,
//     replaced EXACTLY by the text it replaced — throws when a hunk is not there.
//     footer-1b (30 November 2026, docs/footer-1b-report.md; CSS only) is part of footer-1's change: its hunks (FOOTER1B — the 40px
//     wordmark, the balanced columns from 900px, the tablet block's exact bounds) are put back FIRST, the newer, then footer-1's. So every
//     harness that calls cssAsBefore (compare-ux-1, cwv-1, site-chrome-1) gets the stylesheet before both, with no re-pin of its own.
//   cssBefore1b(css) — footer-1c's hunks (FOOTER1C, the link's one rule) then footer-1b's put back: the stylesheet as footer-1 left it.
//   cssBefore1c(css) — only footer-1c's hunks put back: the stylesheet as footer-1b left it.
//   cssBeforeM1(css) — footer-mobile-1 (7 December 2026, docs/footer-mobile-1-report.md; CSS only): the phone footer to Dominic's phone
//     design, its landing.css hunks (FOOTERM1 — the max-width:720px footer block rewritten) put back: the stylesheet as footer-1c left it.
//     It is put back FIRST of all, the newest, by every function above — so cssAsBefore, cssBefore1b and cssBefore1c still return the
//     stylesheet before footer-1 / footer-1b / footer-1c, and every harness that calls them needs no re-pin of its own. footer-mobile-1
//     changed no markup (LandingFooter.tsx: comments only), so asBefore is unchanged.
//   website-content-v3 (22 December 2026, docs/website-content-v3-report.md): Dominic's fourth column, "Resources", between Product and
//     Company. Put back FIRST of all, the newest, by every function here: asBefore drops the Resources group (it took one of the empty id
//     slots, so React's ids did not move), and every css* function first puts back its four landing.css edits (WC3_HUNKS — written out here,
//     exactly: the four column areas, c4, the tablet row and the wide block's five tracks). So no harness that calls this module needs a
//     re-pin of its own.
//   LANDED — footer-1 is in this tree (so a harness run on an older worktree leaves its input alone).
const fs = require('fs'), path = require('path')
const { execFileSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const CSS_FILE = 'app/(public)/(site)/landing/landing.css'
const FOOTER1 = 'ceb01114'   // the footer-1 code commit (its landing.css hunks)
const FOOTER1B = '9a7826f8'  // footer-1b (CSS only): its landing.css hunks, put back before FOOTER1's
const FOOTER1C = '9f7bb969'  // footer-1c (the logo's link home): its landing.css hunk, put back after footer-mobile-1's
const FOOTERM1 = 'c90edf5a'  // footer-mobile-1 (the phone footer, CSS only): its landing.css hunks, put back first of all
const LANDED = /className="foot-group"/.test(fs.readFileSync(path.join(REPO, 'components/landing/LandingFooter.tsx'), 'utf8'))

const A = '<a [^>]*>[^<]*</a>'
const G = '<div class="foot-group"><h2 class="foot-h">[^<]*</h2>'
const GROUPS = new RegExp(`${G}((?:${A})*)</div>${G}((?:${A})*)</div>${G}((?:${A})*)</div>`, 'g')
// website-content-v3: the Resources group (components/public/landing/LandingFooter.tsx — the shared footer; the old-look one has none)
const RESOURCES = new RegExp(`<div class="foot-group" data-footer-resources=""><h2 class="foot-h">[^<]*</h2>(?:${A})*</div>`, 'g')
const GLOBE = /<svg class="cc-globe"[^>]*>[\s\S]*?<\/svg>/g
const HOME = /<div class="foot-brand"><a href="[^"]*" class="foot-home" aria-label="[^"]*">(<img [^>]*\/?>)<\/a>/g

function asBefore(html) {
  html = String(html).replace(RESOURCES, '')
  if (!LANDED || !html.includes('class="foot-group"')) return html
  const footers = (html.match(/<div class="wrap foot-wrap">/g) || []).length
  const groups = (html.match(GROUPS) || []).length
  if (!footers || groups !== footers) { const i = html.indexOf('<div class="foot-group">'); throw new Error(`_lp-footer-1 asBefore: ${footers} footer(s) but ${groups} set(s) of three groups: ${html.slice(i, i + 900)}`) }
  const brands = (html.match(/<div class="foot-brand">/g) || []).length
  if (brands !== footers) throw new Error(`_lp-footer-1 asBefore: ${brands} .foot-brand for ${footers} footer(s)`)
  // footer-1c's link: present on every footer of a tree that has it (exactly one per footer), or on none (an older render)
  const homes = (html.match(HOME) || []).length
  if (homes && homes !== footers) throw new Error(`_lp-footer-1 asBefore: ${homes} logo link(s) for ${footers} footer(s)`)
  return html
    .replace(HOME, '<div class="foot-brand">$1')
    .replace(/<div class="wrap foot-wrap">/g, '<div class="wrap">')
    .replace(/<div class="foot-brand">/g, '<div>')
    .replace(GROUPS, (all, product, company, legal) => product + legal + company)   // the old row: Product's links, Privacy, Terms, About, Contact
    .replace(GLOBE, '')
}

const HUNKS = {}
const hunks = commit => HUNKS[commit] ?? (HUNKS[commit] = execFileSync('git', ['diff', '-U0', `${commit}~1`, commit, '--', CSS_FILE], { cwd: REPO, encoding: 'utf8' })
  .split(/\n(?=@@ )/).slice(1).map(h => { const L = h.split('\n').slice(1).filter(l => l !== '\\ No newline at end of file'); return { before: L.filter(l => l.startsWith('-')).map(l => l.slice(1) + '\n').join(''), after: L.filter(l => l.startsWith('+')).map(l => l.slice(1) + '\n').join('') } }))
function undo(css, commit) {
  let out = String(css)
  for (const h of hunks(commit)) {
    if (!out.includes(h.after)) throw new Error('_lp-footer-1 cssAsBefore: a hunk of ' + commit + ' is not in the file: ' + h.after.slice(0, 80))
    out = out.replace(h.after, () => h.before)
  }
  return out
}
// footer-1b is in this tree when its 900px block is (a tree between the two commits has only footer-1's hunks to put back).
const LANDED_1B = () => /\n@media not all and \(max-width:899\.5px\)\{\n/.test(fs.readFileSync(path.join(REPO, CSS_FILE), 'utf8'))
const LANDED_1C = () => /\n\.hg-landing \.foot-home \{ display: block; width: fit-content; text-decoration: none; \}\n/.test(fs.readFileSync(path.join(REPO, CSS_FILE), 'utf8'))
// footer-mobile-1 is in this tree when its phone block is.
const LANDED_M1 = () => /\n\/\* ── 🔴 footer-mobile-1 \(7 December 2026, Dominic's phone design\)/.test(fs.readFileSync(path.join(REPO, CSS_FILE), 'utf8'))
// website-content-v3's landing.css edits, exactly (the after text replaced by the before text; throws when one is not there)
const WC3_HUNKS = [
  { before: "  .hg-landing .foot-wrap { display: grid; grid-template-columns: minmax(0, 1.5fr) repeat(3, minmax(0, 1fr)); grid-template-rows: auto 1fr auto;\n    grid-template-areas: \"brand c1 c2 c3\" \"apps c1 c2 c3\" \"base base base base\"; column-gap: 2rem; }\n", after: "  /* website-content-v3 (22 December 2026): FOUR columns — Product, Resources, Company, Legal (c1–c4). The live-look-off footer\n     (components/landing/LandingFooter.tsx, dev only) still has three: its c4 stays empty. */\n  .hg-landing .foot-wrap { display: grid; grid-template-columns: minmax(0, 1.5fr) repeat(4, minmax(0, 1fr)); grid-template-rows: auto 1fr auto;\n    grid-template-areas: \"brand c1 c2 c3 c4\" \"apps c1 c2 c3 c4\" \"base base base base base\"; column-gap: 2rem; }\n" },
  { before: "", after: "  .hg-landing .foot-group:nth-child(4) { grid-area: c4; }\n" },
  { before: "  .hg-landing .foot-wrap { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-template-rows: none;\n    grid-template-areas: \"brand brand brand\" \"apps apps apps\" \"c1 c2 c3\" \"base base base\"; }\n", after: "  .hg-landing .foot-wrap { grid-template-columns: repeat(4, minmax(0, 1fr)); grid-template-rows: none;\n    grid-template-areas: \"brand brand brand brand\" \"apps apps apps apps\" \"c1 c2 c3 c4\" \"base base base base\"; }\n" },
  { before: "  .hg-landing .foot-wrap { grid-template-columns: repeat(4, auto); justify-content: space-between; }\n", after: "  .hg-landing .foot-wrap { grid-template-columns: repeat(5, auto); justify-content: space-between; }   /* website-content-v3: badges + four columns */\n" },
]
const LANDED_WC3 = () => /"brand c1 c2 c3 c4" "apps c1 c2 c3 c4"/.test(fs.readFileSync(path.join(REPO, CSS_FILE), 'utf8'))
function cssBeforeWC3(css) {
  let out = String(css)
  if (!LANDED_WC3()) return out
  for (const h of WC3_HUNKS) {
    if (!out.includes(h.after)) throw new Error('_lp-footer-1 cssBeforeWC3: a website-content-v3 edit is not in the file: ' + h.after.slice(0, 80))
    out = out.replace(h.after, () => h.before)
  }
  return out
}
function cssBeforeM1(css) { const c = cssBeforeWC3(css); return LANDED_M1() ? undo(c, FOOTERM1) : c }
function cssBefore1c(css) { const c = cssBeforeM1(css); return LANDED_1C() ? undo(c, FOOTER1C) : c }
function cssBefore1b(css) { const c = cssBefore1c(css); return LANDED_1B() ? undo(c, FOOTER1B) : c }
function cssAsBefore(css) {
  if (!LANDED) return String(css)
  return undo(cssBefore1b(css), FOOTER1)
}

module.exports = { asBefore, cssAsBefore, cssBefore1b, cssBefore1c, cssBeforeM1, cssBeforeWC3, LANDED, FOOTER1, FOOTER1B, FOOTER1C, FOOTERM1 }
