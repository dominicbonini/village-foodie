#!/usr/bin/env node
// scripts/brand-logo-2-docs.cjs — brand-logo-2 (15 December 2026, docs/brand-logo-2-report.md): every EMAIL template that shows the
// HatchGrab logo, the plans PDF and the share card, rendered and photographed. English (en-GB) only.
//   LABEL=before node scripts/brand-logo-2-docs.cjs     (before the change)
//   node scripts/brand-logo-2-docs.cjs                  (LABEL=after)
// Writes docs/brand-logo-2/<label>-email-<name>.png, <label>-plans-pdf.pdf + <label>-plans-pdf-p1.png, <label>-share-card.png and
// <label>-docs.json (each email's logo URL, width and the size the image was drawn at).
//
// THE EMAILS. The templates in lib/ are the REAL functions, bundled: reviewEmail and composeBillingEmail are pure; the senders
// (demo link, sign-up verification, operator welcome, paperwork share and reminder) are called with the network replaced by a
// stand-in that keeps the message and answers 201 — no request leaves this process (the stand-in is the only fetch there is, and
// BREVO_API_KEY is set to a dummy so the senders do not stop before writing). Three templates are written inline in route handlers
// (Manage's team invite, the demo's save-email, Admin's create-operator): their HTML template literal is read from the source and
// every ${…} other than the logo URL is shown as [its expression] — the layout and the logo are the real ones, the words are not.
// The logo is requested from https://www.hatchgrab.com/… as in a real inbox; the browser is answered with the file in public/ (the
// file that deploy will serve), and nothing else outside the page is fetched.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'brand-logo-2-docs' })
const { REPO } = kit
const pw = require(path.join(REPO, 'node_modules/playwright'))
const LABEL = process.env.LABEL || 'after'
const OUT = path.join(REPO, 'docs/brand-logo-2')
fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 600)}` : ''}`) } }
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')
const TIME = { timeZone: 'Europe/London', locale: 'en-GB', timeFormat: '24h', dateOrder: 'dmy', weekStart: 'monday' }

// ── the inline templates: the template literal that holds the logo, with its expressions shown as text ───────────────────────
function inlineTemplate(file) {
  const src = read(file)
  const at = src.indexOf('${HATCHGRAB_LOGO_URL}')
  if (at < 0) return null
  // walk back to the backtick that opens the literal holding the logo (skipping ${…} spans: count braces back to a balanced start)
  let i = at, depth = 0
  for (; i > 0; i--) {
    const c = src[i]
    if (c === '}') depth++
    else if (c === '{' && src[i - 1] === '$') { if (depth > 0) depth--; }
    else if (c === '`' && depth === 0) break
  }
  const start = i + 1
  // forward: copy text, replacing ${expr} (balanced braces, nested literals included) until the closing backtick at depth 0
  let out = '', j = start
  while (j < src.length && src[j] !== '`') {
    if (src[j] === '$' && src[j + 1] === '{') {
      let k = j + 2, d = 1, inTpl = 0
      while (k < src.length && d > 0) { const c = src[k]; if (c === '`') inTpl ^= 1; else if (!inTpl && c === '{') d++; else if (!inTpl && c === '}') d--; k++ }
      const expr = src.slice(j + 2, k - 1).trim()
      out += expr === 'HATCHGRAB_LOGO_URL' ? '__LOGO__' : `[${expr.replace(/[<>&]/g, '').replace(/\s+/g, ' ').slice(0, 48)}]`
      j = k
    } else { out += src[j]; j++ }
  }
  return out
}

;(async () => {
  // ── 1 · the emails ────────────────────────────────────────────────────────────────────────────────────────────────────
  const sent = []
  const keep = async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 201, json: async () => ({ messageId: 'harness' }) } }
  globalThis.fetch = keep
  process.env.BREVO_API_KEY = 'harness-dummy-not-a-key'
  const E = await kit.bundle('bl2-emails', [
    "export { HATCHGRAB_LOGO_URL } from '@/lib/email-config'",
    "export { reviewEmail } from '@/lib/reviews/email'",
    "export { composeBillingEmail } from '@/lib/billing/emails'",
    "export { sendDemoLinkEmail } from '@/lib/demo-link-email'",
    "export { sendSignupVerificationEmail, sendOperatorWelcomeEmail } from '@/lib/email-signup'",
    "export { sendShareEmail, sendReminderEmail } from '@/lib/paperwork/email'",
  ].join('\n'))
  const LOGO_URL = E.HATCHGRAB_LOGO_URL
  console.log('logo URL in e-mails:', LOGO_URL)
  const emails = {}
  const last = () => sent[sent.length - 1].htmlContent
  emails['review-request'] = E.reviewEmail({ locale: 'en-GB', truckName: 'Test Kitchen', reviewUrl: 'https://www.hatchgrab.com/review/example', unsubscribeUrl: 'https://www.hatchgrab.com/unsubscribe/example' }).html
  emails['billing-payment-failed'] = E.composeBillingEmail({ kind: 'payment_failed', ref: 'in_example', params: { amountMinor: 2900, method: 'card', hasPaymentMethod: true, payUrl: null } },
    { locale: 'en-GB', timeZone: 'Europe/London', money: { currency: 'GBP', locale: 'en-GB' }, truckName: 'Test Kitchen', firstName: 'Sam', billingUrl: 'https://www.hatchgrab.com/manage?tab=billing', planName: () => 'Pro' }, 'test@example.com').html
  await E.sendDemoLinkEmail({ to: 'test@example.com', slug: 'example', expiresAt: null, locale: 'en-GB', time: TIME, base: 'https://www.hatchgrab.com' }); emails['demo-link'] = last()
  await E.sendSignupVerificationEmail({ to: 'test@example.com', firstName: 'Sam', truckName: 'Test Kitchen', verifyUrl: 'https://www.hatchgrab.com/verify-email?token=example' }); emails['signup-verify'] = last()
  await E.sendOperatorWelcomeEmail({ to: 'test@example.com', firstName: 'Sam', truckName: 'Test Kitchen', manageUrl: 'https://www.hatchgrab.com/manage', trialMonths: 3 }); emails['operator-welcome'] = last()
  await E.sendShareEmail({ to: 'test@example.com', truckName: 'Test Kitchen', replyTo: null, locale: 'en-GB', time: TIME, docs: [{ name: 'Public liability insurance', expiresOn: '2027-03-12', dateLabel: 'expires' }],
    message: null, eventName: null, url: 'https://www.hatchgrab.com/docs/example', until: '2027-01-15' }, keep); emails['paperwork-share'] = last()
  await E.sendReminderEmail({ to: 'test@example.com', truckName: 'Test Kitchen', locale: 'en-GB', time: TIME, today: '2026-12-15',
    docs: [{ name: 'Public liability insurance', expiresOn: '2027-01-10', dateLabel: 'expires', stage: 'month' }], url: 'https://www.hatchgrab.com/manage?tab=paperwork' }, keep); emails['paperwork-reminder'] = last()
  // ⚠️ emails-i18n-1 (15 December 2026): these three templates are no longer inline — team invite and save-email moved to
  // lib/account-emails.ts, the operator welcome to lib/operator-welcome.ts — so a rerun of this brand-logo-2 record finds none of them
  // here. Their renderings in every language are scripts/emails-i18n-1.cjs --write (docs/emails-i18n-1/).
  for (const [name, file] of [['team-invite (inline)', 'app/api/manage/route.ts'], ['demo-save-email (inline)', 'app/api/demo/save-email/route.ts'], ['admin-create-operator (inline)', 'app/api/admin/create-operator/route.ts']]) {
    const tpl = inlineTemplate(file); t(`${file}: the logo's template literal found`, !!tpl)
    if (tpl) emails[name.replace(' (inline)', '')] = tpl.replace(/__LOGO__/g, LOGO_URL)
  }
  const docs = { logoUrl: LOGO_URL, emails: {} }
  const browser = await pw.chromium.launch()
  const page = await browser.newPage({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 2 })
  await page.route('**/*', route => {
    const u = new URL(route.request().url())
    if (u.hostname === 'www.hatchgrab.com' && u.pathname.startsWith('/logos/')) return route.fulfill({ status: 200, contentType: 'image/png', body: fs.readFileSync(path.join(REPO, 'public', u.pathname)) })
    return route.request().url().startsWith('data:') ? route.continue() : route.abort()
  })
  for (const [name, html] of Object.entries(emails)) {
    const imgs = [...html.matchAll(/<img\s[^>]*src="([^"]+)"[^>]*>/g)].filter(m => /hatchgrab-logo/.test(m[1]))
    t(`${name}: shows the HatchGrab logo PNG once`, imgs.length === 1, imgs.map(m => m[0]).join(' | '))
    await page.setContent(`<!doctype html><html><body style="margin:16px;background:#fff">${html}</body></html>`, { waitUntil: 'load' })
    await page.waitForFunction(() => [...document.images].every(i => i.complete), null, { timeout: 15000 }).catch(() => {})
    const box = await page.evaluate(() => { const i = [...document.images].find(x => /hatchgrab-logo/.test(x.src)); if (!i) return null; const r = i.getBoundingClientRect(); return { w: r.width, h: +r.height.toFixed(1), natural: `${i.naturalWidth}×${i.naturalHeight}`, src: i.getAttribute('src'), widthAttr: i.getAttribute('width') } })
    docs.emails[name] = box
    t(`${name}: the logo loaded (${box && box.natural})`, !!box && box.natural === '640×141')
    await page.screenshot({ path: path.join(OUT, `${LABEL}-email-${name}.png`), fullPage: true })
  }
  // ── 2 · the plans PDF (GB) ─────────────────────────────────────────────────────────────────────────────────────────────
  const P = await kit.bundle('bl2-pdf', "export { buildPlansPdfHtml, pdfPaperOf } from '@/lib/plans-pdf'")
  const GB = require('./_europe-settings-fixtures.cjs').LIVE().find(r => r.countryCode === 'GB')
  const html = P.buildPlansPdfHtml(GB, require('./_plans-catalog-fixture.cjs').seedCatalog())
  const svgUri = (html.match(/src="(data:image\/svg\+xml;base64,[^"]+)"/) || [])[1]
  const svg = svgUri ? Buffer.from(svgUri.split(',')[1], 'base64').toString('utf8') : ''
  docs.pdf = { wordmarkInlined: !!svgUri, orange: (svg.match(/#(?:EF8B2C|F26B1D)/gi) || []).map(s => s.toUpperCase()).filter((v, i, a) => a.indexOf(v) === i) }
  t('plans PDF: the wordmark is inlined', !!svgUri)
  const pp = await browser.newPage({ viewport: { width: 900, height: 1200 }, deviceScaleFactor: 2 })
  await pp.route('**/*', route => route.request().url().startsWith('data:') || route.request().url() === 'about:blank' ? route.continue() : route.abort())
  await pp.setContent(html, { waitUntil: 'load' })
  docs.pdf.logoBox = await pp.evaluate(() => { const i = [...document.images].find(x => x.src.startsWith('data:image/svg')); if (!i) return null; const r = i.getBoundingClientRect(); return { w: +r.width.toFixed(1), h: +r.height.toFixed(1) } })
  const { format } = P.pdfPaperOf(GB)
  fs.writeFileSync(path.join(OUT, `${LABEL}-plans-pdf.pdf`), await pp.pdf({ format, printBackground: true }))
  await pp.screenshot({ path: path.join(OUT, `${LABEL}-plans-pdf-p1.png`), clip: { x: 0, y: 0, width: 900, height: 420 } })
  // ── 3 · the share card ────────────────────────────────────────────────────────────────────────────────────────────────
  fs.copyFileSync(path.join(REPO, 'public/logos/hatchgrab-share-card.png'), path.join(OUT, `${LABEL}-share-card.png`))
  await browser.close()
  fs.writeFileSync(path.join(OUT, `${LABEL}-docs.json`), JSON.stringify(docs, null, 1))
  console.log(JSON.stringify(docs.pdf))
  if (LABEL !== 'before') {
    t('e-mail logo URL is versioned (?v=…) so inbox image caches fetch the new file', /hatchgrab-logo\.png\?v=\d+$/.test(LOGO_URL), LOGO_URL)
    t('plans PDF wordmark: new orange only', JSON.stringify(docs.pdf.orange) === '["#F26B1D"]', docs.pdf.orange)
    const before = fs.existsSync(path.join(OUT, 'before-docs.json')) ? JSON.parse(fs.readFileSync(path.join(OUT, 'before-docs.json'), 'utf8')) : null
    if (before) {
      for (const [n, b] of Object.entries(before.emails)) t(`${n}: same logo size ${b && b.w}×${b && b.h}`, !!b && !!docs.emails[n] && docs.emails[n].w === b.w && docs.emails[n].h === b.h, JSON.stringify(docs.emails[n]))
      t(`plans PDF: same logo box ${JSON.stringify(before.pdf.logoBox)}`, JSON.stringify(before.pdf.logoBox) === JSON.stringify(docs.pdf.logoBox), JSON.stringify(docs.pdf.logoBox))
    }
  }
  console.log(`\n${fail ? '🔴' : '✅'} brand-logo-2-docs (${LABEL}): ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
