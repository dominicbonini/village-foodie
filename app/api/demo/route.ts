// app/api/demo/route.ts
// THE public demo entry point (spec Stage 1-2). Anonymous by design: no name, no email, no account —
// every extra field is friction on the highest-value action a prospect ever takes.
//
// ⚠️ This is the ONLY unauthenticated route in the app that spends money (Gemini) and writes persistent
// rows (truck + van + event + menu + ~10 orders). Abuse protection is therefore in the route itself, not
// deferred to proxy.ts: the proxy's rate-limit scope is a positive allowlist of SCRAPING-prone endpoints
// with tiers (60/min, 3/min) tuned for cheap reads, and neither fits a 10–30s paid operation. Doing it here
// also lets the response say something useful instead of a bare 429.
//
// Three protections, in order of how cheaply they reject:
//   1. size + type cap   — rejected before anything is read into memory or sent to Gemini
//   2. per-IP rate limit — demoRatelimit, 5/hour (see lib/ratelimit.ts for the sizing rationale)
//   3. the work itself   — provisionDemo, which is the expensive part

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { provisionDemo, ProvisionDemoError } from '@/lib/provision-demo'
import { getDemoTemplate } from '@/lib/demo-templates'
import { demoRatelimit } from '@/lib/ratelimit'
// Language Phase 1c: a refusal of ours is `{ error, …, code, params }` (lib/i18n/onboarding-errors.ts). The demo has no
// truck yet when this route refuses, so its words are en-GB (docs/language-phase-1c-report.md). ⚠️ provisionDemo's
// `reason` (an honest-failure outcome, not a refusal) is passed on as lib/provision-demo.ts words it.
import { onboardingErrorBody } from '@/lib/i18n/onboarding-errors'
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'
import { visitorCountryCodeOf } from '@/lib/visitor-country'
import { recordCountrySignals } from '@/lib/country-signals'   // country-detection
import { cleanZone } from '@/lib/timezone-country'
// demo-2 (30 Oct 2026, docs/demo-2-report.md): the email asked before the build, the menu kept for Admin, the counts,
// and the link sent once the build is done. The visitor is sent to the walkthrough (/try/<slug>), never to a URL that
// carries the dashboard token.
// demo-v3-1 (14 December 2026, Dominic): THE BUILD NO LONGER NEEDS AN EMAIL. The upload pop-ups ask for none; the visitor can give
// one at the END of the demo ("Email me the link", /api/demo/walkthrough action 'email'). An email still sent here (a pop-up left open
// from before this change) is optional: valid → stored and the link sent as before; missing or malformed → the build goes ahead.
// The 5-an-hour build limit is unchanged — it was always per IP address (demoRatelimit, the first x-forwarded-for hop), never per email.
import { isDemoEmail, recordDemoVisitorEmail } from '@/lib/demo-session'
import { saveDemoMenuFiles } from '@/lib/demo-menu-files'
import { recordDemoEvent } from '@/lib/demo-events'
import { isAdminRequest } from '@/lib/demo-guard'   // demo-kitchen-2: an admin's own steps are not counted
import { sendDemoLinkEmail } from '@/lib/demo-link-email'
import { claimDemoLinkEmail, releaseDemoLinkEmail, linkSendCertainlyFailed } from '@/lib/demo-email-once'   // demo-emails-dedupe-1
import { localeForTruck } from '@/lib/i18n/server-locale'
import { truckTimeSettings } from '@/lib/truck-time'
import { readMenuPages, menuPagesRefusal } from '@/lib/menu-pages-server'   // menu-import-pages-1: up to 3 pages
import { MENU_UPLOAD_TOTAL_BYTES } from '@/lib/menu-pages'

// 🔴 THIS ROUTE BLOCKS FOR THE WHOLE PROVISION (Gemini extract + ~85-round-trip commit + event + seed +
// rebuild) — ~40-80s. It had NO maxDuration, so it inherited the PLATFORM DEFAULT (10s on Hobby / 15s on
// Pro), which is far below the real duration: every demo would 504 before provisionDemo finished. Set
// EXPLICITLY to the highest a Vercel Pro Node function permits (300s). ⚠️ REQUIRES THE PRO PLAN — on Hobby
// the cap is 60s, which cannot host an 80s provision; there the route needs an async shape, not a bigger
// number. lib/menu-extract's per-attempt timeout is derived FROM this ceiling (see EXTRACT_TIMEOUT_MS).
export const maxDuration = 300

const supabase = createClient(
  (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

// 10 MB. A phone photo of a menu board is ~2-5 MB; a PDF menu is usually under 2 MB. Well clear of any
// legitimate upload, while stopping someone base64-ing a video into a Gemini request.
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const ACCEPTED_PREFIXES = ['image/']
const ACCEPTED_EXACT = ['application/pdf']
// Guards the paste-text path, which has no file size to check.
const MAX_TEXT_CHARS = 20_000

function clientIp(req: NextRequest): string {
  const fwd = req.headers.get('x-forwarded-for')
  return fwd ? fwd.split(',')[0].trim() : '127.0.0.1'
}

export async function POST(req: NextRequest) {
  // ── 1. Parse ───────────────────────────────────────────────────────────────────────────────────────
  // menu-import-pages-1: the menu's pages, in order (up to 3 pages — a PDF counts by its pages). ONE build, ONE extraction, ONE
  // count against the build limit, however many pages; every page is kept in the demo-menus bucket.
  let files: File[] = []
  let pagesOver: Awaited<ReturnType<typeof readMenuPages>> | null = null
  let text: string | null = null
  let templateId: string | null = null
  let email = ''
  let pageCountry: string | null = null
  let deviceZone: string | null = null   // country-detection: the device time zone the pop-up sends (stored only in country_signals)

  try {
    const form = await req.formData()
    const read = await readMenuPages(form)
    if (read.ok) files = read.files
    else pagesOver = read
    const t = form.get('text')
    text = typeof t === 'string' && t.trim() ? t.trim() : null
    const tpl = form.get('template')
    templateId = typeof tpl === 'string' && tpl.trim() ? tpl.trim() : null
    const em = form.get('email')
    email = typeof em === 'string' ? em.trim() : ''
    // demo-email (open item 118): the country of the page the pop-up was opened on — two letters, or nothing.
    const pc = form.get('pageCountry')
    pageCountry = typeof pc === 'string' && /^[A-Za-z]{2}$/.test(pc.trim()) ? pc.trim().toUpperCase() : null
    deviceZone = cleanZone(form.get('timezone'))
    // demo-v3-1: the tips tick box is gone and the Privacy Policy no longer offers it — a 'marketing' field from an old pop-up is ignored.
  } catch {
    return NextResponse.json(onboardingErrorBody(DEFAULT_LOCALE, 'upload_unreadable'), { status: 400 })
  }

  // ── 2. Cheap rejections BEFORE the rate limit ─────────────────────────────────────────────────────
  // Deliberately ordered this way: a 12 MB video shouldn't consume one of the visitor's five hourly
  // attempts. Malformed input is the user's mistake, not their quota.
  if (pagesOver && !pagesOver.ok) {
    return NextResponse.json(pagesOver.reason === 'too_big'
      ? onboardingErrorBody(DEFAULT_LOCALE, 'file_too_big', { mb: Math.floor(MENU_UPLOAD_TOTAL_BYTES / 1_000_000) })
      : menuPagesRefusal(pagesOver), { status: pagesOver.reason === 'too_big' ? 413 : 400 })
  }
  for (const file of files) {
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        onboardingErrorBody(DEFAULT_LOCALE, 'file_too_big', { mb: Math.round(MAX_UPLOAD_BYTES / 1024 / 1024) }),
        { status: 413 },
      )
    }
    const type = file.type || ''
    const accepted = ACCEPTED_PREFIXES.some(p => type.startsWith(p)) || ACCEPTED_EXACT.includes(type)
    if (!accepted) {
      return NextResponse.json(
        onboardingErrorBody(DEFAULT_LOCALE, 'file_type_unsupported'),
        { status: 415 },
      )
    }
  }
  if (text && text.length > MAX_TEXT_CHARS) {
    return NextResponse.json(onboardingErrorBody(DEFAULT_LOCALE, 'text_too_long'), { status: 413 })
  }

  const template = getDemoTemplate(templateId)
  if (!files.length && !text && !template) {
    return NextResponse.json(onboardingErrorBody(DEFAULT_LOCALE, 'menu_missing'), { status: 400 })
  }
  // demo-v3-1: no email check — the build needs none (demo-2 required one here, before the rate limit).
  const givenEmail = isDemoEmail(email) ? email : null

  // ── 3. Rate limit ─────────────────────────────────────────────────────────────────────────────────
  // Mirrors proxy.ts's bypasses so local development and loopback aren't throttled (dev has no
  // x-forwarded-for, so every request would otherwise share one 127.0.0.1 bucket).
  const ip = clientIp(req)
  const isDev = process.env.NODE_ENV !== 'production'
  const isLoopback = !req.headers.get('x-forwarded-for') || ip === '127.0.0.1' || ip === '::1'
  if (!isDev && !isLoopback) {
    try {
      const { success } = await demoRatelimit.limit(ip)
      if (!success) {
        return NextResponse.json(
          onboardingErrorBody(DEFAULT_LOCALE, 'demo_rate_limited', {}, { rateLimited: true }),
          { status: 429, headers: { 'Retry-After': '3600' } },
        )
      }
    } catch (err) {
      // Redis unreachable → FAIL OPEN. A prospect being turned away by our own infrastructure is worse
      // than a brief loss of throttling, and the size/type caps still apply.
      console.error('[demo] rate-limit check failed, allowing through:', err)
    }
  }

  // ── 4. Provision ──────────────────────────────────────────────────────────────────────────────────
  // The count of a started build has no demo yet — its truck is created inside provisionDemo — so it is filed unnamed.
  // demo-kitchen-2 (7 December 2026): a signed-in admin's own landing builds are not counted (asked once, here).
  const byAdmin = await isAdminRequest(req)
  await recordDemoEvent(supabase, { demoId: null, event: 'build_started', source: 'landing', byAdmin })
  try {
    // 🔴 THE DEMO IS BUILT IN THE VISITOR'S COUNTRY (Language Phase 2) — the marketing pages' rule (?country → the
    // hg_country cookie → where the request comes from), switched-on countries only, else GB. While the US is
    // switched off this is always GB. provisionDemo falls back to GB again for anything it cannot use.
    // demo-email (23 December 2026, open item 118): the PAGE's country first (the pop-up sends it), when it is switched on; then the
    // same ?country → cookie → IP → GB order. The menu's own currency below still overrides it when the two differ.
    // country-detection-fixes (open item 135): then the device time zone, as the signup guess does — page chosen, IP = page, zone in exactly
    // one OTHER switched-on country 3+ hours away → that country (an NC device building from /fr behind a French IP gets an NC demo).
    const country = await visitorCountryCodeOf(req, { pageCountry, timezone: deviceZone })
    // 🔴 demo-currency (23 December 2026): the menu's own currency may move the demo to a country that uses it (prices
    // kept as printed), or keep this country and show the dishes unpriced — lib/menu-currency.ts. The IP country is
    // passed on its own: the franc rule and the move both look at where the visitor actually is, not at a cookie.
    const result = await provisionDemo(supabase, {
      files, text, template, country, followMenuCurrency: true, ipCountry: req.headers.get('x-vercel-ip-country'),
    })
    if (result.menuCurrency && result.menuCurrency.plan.action !== 'keep') {
      console.warn(`[demo] ${result.truckId} built in ${country}: ${result.menuCurrency.note}`)
    }

    // demo-2: whatever the outcome, the demo's session exists now — file the email, the menu and the counts on it.
    if (givenEmail) await recordDemoVisitorEmail(supabase, result.truckId, givenEmail, false)
    if (files.length || text) await saveDemoMenuFiles(supabase, result.truckId, { files, text })
    // country-detection (23 December 2026, docs/country-detection-report.md §7): the country signals this build saw — page, IP, the hg_country
    // choice, the device zone and its country, Accept-Language's first entry — and the country it was built in (after the menu-currency move).
    // Country codes only; deleted with the demo (trucks ON DELETE CASCADE); never fails the build.
    {
      const { data: built } = await supabase.from('trucks').select('country').eq('id', result.truckId).maybeSingle()
      await recordCountrySignals(supabase, req, { kind: 'demo_build', truckId: result.truckId, pageCountry, timezone: deviceZone, countryUsed: (built as { country?: string } | null)?.country ?? country })
    }
    if (template) await recordDemoEvent(supabase, { demoId: result.truckId, event: 'sample_used', source: 'landing', byAdmin })
    await recordDemoEvent(supabase, { demoId: result.truckId, event: result.menu.kind === 'failed' ? 'build_failed' : 'build_ok', source: 'landing', byAdmin })

    // The honest-failure path (§11) is NOT an error — it is the product working correctly. 200 with a
    // machine-readable outcome so the client can offer templates / retry / build-for-me.
    if (result.menu.kind === 'failed') {
      // Log warnings[] server-side: the client-facing `reason` collapses extraction-aborted / zero-items /
      // commit-inserted-nothing into one string, but warnings[] carries the distinguishing detail (e.g.
      // "Extraction failed: …" vs "Commit inserted 0 items …"). This is the only place that detail is
      // surfaced — the client response is UNCHANGED (still just `reason`).
      console.warn(`[demo] extraction produced nothing for ${result.truckId}: ${result.menu.reason} | warnings: ${JSON.stringify(result.warnings)}`)
      return NextResponse.json({
        ok: false,
        outcome: 'menu_failed',
        reason: result.menu.reason,
        // The truck exists but is menu-less and unusable. Returned so the cleanup job can sweep it and so
        // a retry can be correlated in logs. NOT surfaced to the visitor.
        truckId: result.truckId,
      })
    }

    // demo-2: the visitor's link, emailed once the build is done. Awaited so the answer can say whether it went, but a
    // failure never fails the demo.
    const emailed = givenEmail ? await emailDemoLink(req, result.truckId, result.slug, givenEmail) : false

    return NextResponse.json({
      ok: true,
      outcome: result.menu.kind,          // 'imported' | 'template'
      // demo-2: the slug is the walkthrough's identifier (it is already public on the order page's URL); the dashboard
      // token is NOT sent back any more — the walkthrough never needs it.
      slug: result.slug,
      emailSent: emailed,
      itemsImported: result.menu.inserted,
      partial: result.menu.kind === 'imported' ? result.menu.partial : false,
      // No `?welcome=sample` here any more. It used to carry the outcome to the welcome popup because a
      // fresh dashboard load couldn't see it — but a query param survives exactly one navigation, so a
      // reloaded sample demo lost the signal and started calling itself "your menu" (§11 says a template
      // truck must be NAMED as a sample). A fresh load CAN see the outcome now: /api/dashboard serves
      // demo_sessions.extraction_source in its `demo` block, which survives reloads, tabs and devices.
      // The param had zero readers repo-wide once that landed, and a param nothing consumes is a trap for
      // whoever reads this next.
      redirectTo: `/try/${encodeURIComponent(result.slug)}`,
    })
  } catch (err) {
    await recordDemoEvent(supabase, { demoId: err instanceof ProvisionDemoError && err.truckId ? err.truckId : null, event: 'build_failed', source: 'landing', byAdmin })
    if (err instanceof ProvisionDemoError) {
      console.error(`[demo] provisioning failed${err.truckId ? ` (truck ${err.truckId})` : ''}:`, err.message)
    } else {
      console.error('[demo] unexpected failure:', err)
    }
    // Deliberately vague to the visitor — internal failure detail helps them not at all.
    return NextResponse.json(
      { ok: false, outcome: 'error', ...onboardingErrorBody(DEFAULT_LOCALE, 'demo_build_failed') },
      { status: 500 },
    )
  }
}

/** demo-2: emails the walkthrough link to the visitor. The link's base is the public site (NEXT_PUBLIC_HATCHGRAB_URL),
 *  else this request's own origin (local testing). Returns whether it went. */
async function emailDemoLink(req: NextRequest, truckId: string, slug: string, to: string): Promise<boolean> {
  try {
    const [{ data: truck }, { data: session }] = await Promise.all([
      supabase.from('trucks').select('id, country, timezone').eq('id', truckId).maybeSingle(),
      supabase.from('demo_sessions').select('expires_at').eq('truck_id', truckId).maybeSingle(),
    ])
    const locale = truck ? await localeForTruck(truck) : DEFAULT_LOCALE
    const time = truck ? await truckTimeSettings(truck).catch(() => null) : null
    const base = process.env.NEXT_PUBLIC_HATCHGRAB_URL || new URL(req.url).origin
    // demo-emails-dedupe-1: the same once-per-(demo, address) claim as every other capture (lib/demo-email-once.ts).
    const claim = process.env.BREVO_API_KEY ? await claimDemoLinkEmail(supabase, truckId, to) : null
    if (claim && !claim.claimed) { console.warn(`[demo] link email for ${truckId} not sent: ${claim.reason}`); return false }
    const r = await sendDemoLinkEmail({ to, slug, expiresAt: (session?.expires_at as string | null) ?? null, locale, time, base })
    if (!r.sent) {
      console.warn(`[demo] link email not sent for ${truckId}: ${r.reason}`)
      if (claim && linkSendCertainlyFailed(r)) await releaseDemoLinkEmail(supabase, truckId, claim)
    }
    return r.sent
  } catch (err) {
    console.warn(`[demo] link email failed for ${truckId}:`, err)
    return false
  }
}
