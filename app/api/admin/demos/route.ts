// app/api/admin/demos/route.ts — demo-2 (30 October 2026, docs/demo-2-report.md): Admin › Demos.
//
// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD&source=all|landing|outreach
//   → { demos: one row per demo that still exists (its session), funnel: the counts for those dates }
// GET ?file=<path>[&download=1] → { url }: a signed link to one stored menu file that lasts 60 seconds.
//
// POST { action: 'stop_emails', truckId } — demo-emails-dedupe-2 (28 December 2026): "No more demo emails" for that demo's address (the
//   same stop list the emails' "Stop these emails" link writes, lib/demo-email-stop.ts) → { ok, emailsStopped }.
//
// ADMIN ONLY (verifyAdmin — the session cookie on the web, the Bearer on the native app); anyone else gets a 404. GET is read
// only. The rows are the LIVING demos — a demo's session, menu files and orders are deleted when it expires — while the
// funnel reads public.demo_events, which the sweep never deletes, so it can count demos that no longer exist.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyAdmin } from '@/lib/auth/admin'
import { listDemoMenuFiles, signedDemoMenuUrl } from '@/lib/demo-menu-files'
import { demoFunnel, type DemoSource } from '@/lib/demo-events'
import { isDemoIdentifier } from '@/lib/demo'
import { demoEmailHash, stoppedHashes, stopDemoEmails } from '@/lib/demo-email-stop'   // demo-emails-dedupe-2

const supabase = createClient(
  (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)
const YMD = /^\d{4}-\d{2}-\d{2}$/
const DEFAULT_NAME = /^Demo Kitchen \([a-z0-9]+\)$/i

export interface AdminDemoRow {
  truckId: string; createdAt: string; expiresAt: string | null; source: DemoSource
  email: string | null; marketingOptIn: boolean | null; country: string | null; truckName: string | null
  itemsFound: number; extraction: string | null
  followupSentAt: string | null   // demo-kitchen-2: demo_sessions.followup_sent_at
  questions: number               // demo-kitchen-4: questions sent with "Questions?" (demo_events 'question_sent', admins not counted)
  device: 'phone' | 'laptop' | null   // demo-v3-1: how the walkthrough was first opened (demo_sessions.device)
  emailGivenAt: string | null         // demo-v3-1: when the visitor gave their email ("Email me the link"; before 14 Dec 2026, at the build)
  /** demo-currency (23 December 2026): the menu's currency check when it did something — the demo moved to a country that
   *  uses the menu's currency, or kept its country with the dishes unpriced (demo_sessions.extraction.menu_currency). */
  currency: { action: 'move' | 'unprice'; label: string; note: string } | null
  /** country-detection (23 December 2026): what was seen at this demo's build and, when it led to a signup, at the signup
   *  (public.country_signals) — country codes only. Shown on hover next to the country. */
  signals: { build: AdminCountrySignals | null; signup: AdminCountrySignals | null }
  files: { path: string; name: string; size: number | null }[]
  ordered: boolean; finishedWalkthrough: boolean; startedSignup: boolean; signedUp: boolean
  /** demo-emails-dedupe-2: this demo's address is on the stop list (no founder email, no day-11 reminder). False before 20261194. */
  emailsStopped: boolean
}

/** country-detection: one row of public.country_signals, as Admin › Demos shows it. */
export interface AdminCountrySignals {
  pageCountry: string | null; ipCountry: string | null; chosenCountry: string | null; deviceTimezone: string | null
  timezoneCountry: string | null; acceptLanguage: string | null; guessedCountry: string | null; countryUsed: string | null
  changedCountry: boolean | null
}
const SIGNAL_COLUMNS = 'kind, truck_id, demo_id, created_at, page_country, ip_country, chosen_country, device_timezone, timezone_country, accept_language, guessed_country, country_used, changed_country'
const signalsOf = (r: Record<string, unknown>): AdminCountrySignals => ({
  pageCountry: (r.page_country as string | null) ?? null, ipCountry: (r.ip_country as string | null) ?? null,
  chosenCountry: (r.chosen_country as string | null) ?? null, deviceTimezone: (r.device_timezone as string | null) ?? null,
  timezoneCountry: (r.timezone_country as string | null) ?? null, acceptLanguage: (r.accept_language as string | null) ?? null,
  guessedCountry: (r.guessed_country as string | null) ?? null, countryUsed: (r.country_used as string | null) ?? null,
  changedCountry: typeof r.changed_country === 'boolean' ? r.changed_country : null,
})

export async function GET(req: NextRequest) {
  if (!(await verifyAdmin(req).catch(() => false))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const url = new URL(req.url)

  const file = url.searchParams.get('file')
  if (file) {
    const signed = await signedDemoMenuUrl(supabase, file, url.searchParams.get('download') === '1')
    return signed ? NextResponse.json({ url: signed }) : NextResponse.json({ error: 'That file could not be opened' }, { status: 404 })
  }

  // menu-import-pages-1: GET ?files_of=<demo truck id> → { files }: one demo's stored menu pages (Admin › Trucks' "Menu files").
  const filesOf = url.searchParams.get('files_of')
  if (filesOf) {
    if (!isDemoIdentifier(filesOf)) return NextResponse.json({ error: 'Not a demo truck' }, { status: 400 })
    const files = await listDemoMenuFiles(supabase, filesOf)
    return NextResponse.json({ files: files.map(f => ({ path: f.path, name: f.name, size: f.size })) })
  }

  const today = new Date().toISOString().slice(0, 10)
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
  const from = YMD.test(url.searchParams.get('from') ?? '') ? url.searchParams.get('from')! : monthAgo
  const to = YMD.test(url.searchParams.get('to') ?? '') ? url.searchParams.get('to')! : today
  const sourceParam = url.searchParams.get('source')
  const source: DemoSource | 'all' = sourceParam === 'landing' || sourceParam === 'outreach' ? sourceParam : 'all'
  const fromIso = `${from}T00:00:00.000Z`
  const toIso = new Date(new Date(`${to}T00:00:00.000Z`).getTime() + 86_400_000).toISOString()   // inclusive of `to`

  // ── the living demos ──
  const { data: sessions, error } = await supabase.from('demo_sessions').select('*')
    .gte('created_at', fromIso).lt('created_at', toIso).order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: `Could not read the demos: ${error.message}` }, { status: 500 })
  const rows = ((sessions ?? []) as Record<string, unknown>[])
    .filter(s => isDemoIdentifier(String(s.truck_id)))
    .filter(s => source === 'all' || (source === 'outreach') === !!s.discovery_truck_id)
  const ids = rows.map(s => String(s.truck_id))

  const [trucksRes, itemsRes, eventsRes, funnelRes, buildSignalsRes, signupSignalsRes] = await Promise.all([
    ids.length ? supabase.from('trucks').select('id, name, country').in('id', ids) : Promise.resolve({ data: [] as unknown[] }),
    ids.length ? supabase.from('menu_items_db').select('truck_id').in('truck_id', ids).eq('is_active', true) : Promise.resolve({ data: [] as unknown[] }),
    ids.length ? supabase.from('demo_events').select('demo_id, event').in('demo_id', ids) : Promise.resolve({ data: [] as unknown[] }),
    supabase.from('demo_events').select('demo_id, event, source').gte('at', fromIso).lt('at', toIso).limit(50_000),
    // country-detection: before 20261182 the table does not exist — the read fails and every row simply shows no signals.
    ids.length ? supabase.from('country_signals').select(SIGNAL_COLUMNS).eq('kind', 'demo_build').in('truck_id', ids) : Promise.resolve({ data: [] as unknown[] }),
    ids.length ? supabase.from('country_signals').select(SIGNAL_COLUMNS).eq('kind', 'signup').in('demo_id', ids) : Promise.resolve({ data: [] as unknown[] }),
  ])
  const newestBy = (res: { data?: unknown[] | null }, key: 'truck_id' | 'demo_id') => {
    const m = new Map<string, Record<string, unknown>>()
    for (const r of (res.data ?? []) as Record<string, unknown>[]) {
      const id = String(r[key]); const had = m.get(id)
      if (!had || String(r.created_at) > String(had.created_at)) m.set(id, r)
    }
    return m
  }
  const buildSignals = newestBy(buildSignalsRes as { data?: unknown[] | null }, 'truck_id')
  const signupSignals = newestBy(signupSignalsRes as { data?: unknown[] | null }, 'demo_id')
  const trucks = new Map(((trucksRes.data ?? []) as { id: string; name: string | null; country: string | null }[]).map(t => [t.id, t]))
  const items = new Map<string, number>()
  for (const r of (itemsRes.data ?? []) as { truck_id: string }[]) items.set(r.truck_id, (items.get(r.truck_id) ?? 0) + 1)
  const steps = new Map<string, Set<string>>()
  const questions = new Map<string, number>()
  for (const r of (eventsRes.data ?? []) as { demo_id: string; event: string }[]) {
    if (!steps.has(r.demo_id)) steps.set(r.demo_id, new Set())
    steps.get(r.demo_id)!.add(r.event)
    if (r.event === 'question_sent') questions.set(r.demo_id, (questions.get(r.demo_id) ?? 0) + 1)
  }
  const files = await Promise.all(ids.map(id => listDemoMenuFiles(supabase, id)))
  // demo-emails-dedupe-2: which addresses are on the stop list (by hash — the list never holds an address).
  const addressOf = (s: Record<string, unknown>) => (s.visitor_email as string | null) ?? (s.email as string | null) ?? null
  const stopped = await stoppedHashes(supabase, rows.map(addressOf).filter((e): e is string => !!e).map(demoEmailHash))

  const demos: AdminDemoRow[] = rows.map((s, i) => {
    const id = String(s.truck_id)
    const t = trucks.get(id)
    const has = (e: string) => steps.get(id)?.has(e) ?? false
    const name = (t?.name ?? '').trim()
    return {
      truckId: id, createdAt: String(s.created_at), expiresAt: (s.expires_at as string | null) ?? null,
      source: s.discovery_truck_id ? 'outreach' : 'landing',
      // `visitor_email` is the email given before the build (demo-2); `email` the "keep my demo" one. Either may be null.
      email: addressOf(s),
      marketingOptIn: 'marketing_opt_in' in s ? !!s.marketing_opt_in : null,
      country: t?.country ?? null,
      truckName: name && !DEFAULT_NAME.test(name) ? name : null,
      itemsFound: items.get(id) ?? 0,
      extraction: (s.extraction_source as string | null) ?? null,
      followupSentAt: (s.followup_sent_at as string | null | undefined) ?? null,
      questions: questions.get(id) ?? 0,
      device: s.device === 'phone' || s.device === 'laptop' ? s.device : null,
      emailGivenAt: (s.email_given_at as string | null | undefined) ?? null,
      currency: currencyFlagOf(s.extraction),
      signals: { build: buildSignals.has(id) ? signalsOf(buildSignals.get(id)!) : null, signup: signupSignals.has(id) ? signalsOf(signupSignals.get(id)!) : null },
      files: files[i].map(f => ({ path: f.path, name: f.name, size: f.size })),
      ordered: has('order_placed'), finishedWalkthrough: has('ready_pressed'), startedSignup: has('signup_started'),
      signedUp: has('signup_done') || !!s.claimed_by_operator_id,
      emailsStopped: !!addressOf(s) && stopped.has(demoEmailHash(addressOf(s)!)),
    }
  })

  const funnelRows = (funnelRes as { data?: unknown[]; error?: { message: string } | null })
  return NextResponse.json({
    from, to, source, demos,
    funnel: demoFunnel((funnelRows.data ?? []) as { demo_id: string | null; event: string; source: string | null }[], source),
    // Before 20261052 the table does not exist; the tab says so rather than showing zeros as if they were counts.
    funnelAvailable: !funnelRows.error,
  })
}

/** demo-emails-dedupe-2: "No more demo emails" — puts the demo's address(es) on the stop list. Admin only; a 404 for anyone else. */
export async function POST(req: NextRequest) {
  if (!(await verifyAdmin(req).catch(() => false))) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  let body: { action?: unknown; truckId?: unknown } = {}
  try { body = await req.json() } catch { /* answered below */ }
  const truckId = typeof body.truckId === 'string' ? body.truckId : ''
  if (body.action !== 'stop_emails' || !isDemoIdentifier(truckId)) return NextResponse.json({ error: 'Unknown request' }, { status: 400 })
  const { data, error } = await supabase.from('demo_sessions').select('visitor_email, email').eq('truck_id', truckId).maybeSingle()
  if (error) return NextResponse.json({ error: `Could not read the demo: ${error.message}` }, { status: 500 })
  const row = (data ?? null) as { visitor_email?: string | null; email?: string | null } | null
  // Both addresses a demo can hold: the visitor email the emails go to and the "keep my demo" one (normally the same address).
  const addresses = [...new Set([row?.visitor_email, row?.email].filter((e): e is string => !!e && !!e.trim()).map(e => e.trim().toLowerCase()))]
  if (!addresses.length) return NextResponse.json({ error: 'This demo has no email address' }, { status: 404 })
  const results = await Promise.all(addresses.map(email => stopDemoEmails(supabase, { email }, 'admin')))
  if (results.some(ok => !ok)) return NextResponse.json({ error: 'Could not record the stop — try again' }, { status: 500 })
  return NextResponse.json({ ok: true, emailsStopped: true })
}

/** demo-currency: Admin's short label for a demo whose menu currency did something (none when it was kept as read). */
function currencyFlagOf(extraction: unknown): AdminDemoRow['currency'] {
  const mc = (extraction && typeof extraction === 'object' ? (extraction as { menu_currency?: unknown }).menu_currency : null) as
    { plan?: { action?: string; country?: string; currency?: string; flag?: string }; note?: string } | null | undefined
  const plan = mc?.plan
  if (!plan || (plan.action !== 'move' && plan.action !== 'unprice')) return null
  const note = String(mc?.note ?? '')
  if (plan.action === 'move') return { action: 'move', label: `Moved: menu in ${plan.currency ?? '?'}`, note }
  const why = plan.flag === 'price_suspect' ? 'price currency suspect' : plan.flag === 'currency_unusable' ? 'menu currency not usable' : 'menu in another currency'
  return { action: 'unprice', label: `Prices hidden: ${why}`, note }
}
