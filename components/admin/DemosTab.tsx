'use client'
// components/admin/DemosTab.tsx — demo-2 (30 October 2026, docs/demo-2-report.md): Admin › Demos.
//
// One row per demo that still exists — created, landing or outreach, email, the tips-and-news tick, country, truck name
// (when it is not the default), items found, the uploaded menu (a 60-second signed link), and how far the visitor got:
// ordered, finished the walkthrough, started signup, signed up — plus when it expires. Above it, the funnel for the
// chosen dates, counted from public.demo_events (which outlives the demos it counts). Filter by dates and source.
// Same layout rules as the other admin tabs: one width on a laptop and a monitor, tight, and a card list on a phone.
// demo-kitchen-2 (7 December 2026): CREATED and COUNTRY come first, so both are visible without scrolling — the date AND time
// on UK time (Europe/London, whatever the viewer's own clock), the country by NAME with its code beside it; and the
// founder's follow-up email (sent time) with its funnel tile.
import { useCallback, useEffect, useRef, useState } from 'react'
// demo-kitchen-3 (7 December 2026): the native app's sign-in, as every other admin tab sends it (lib/native/session).
import { nativeAuthHeader } from '@/lib/native/session'
import { useAdminRefresh } from '@/components/admin/admin-refresh'   // admin-access-refresh
import { whenUK, whenUKShort, countryName } from '@/lib/admin-format'   // demo-kitchen-3: shared with Admin › Trucks

type Source = 'all' | 'landing' | 'outreach'
interface DemoRow {
  truckId: string; createdAt: string; expiresAt: string | null; source: 'landing' | 'outreach'
  email: string | null; marketingOptIn: boolean | null; country: string | null; truckName: string | null
  itemsFound: number; extraction: string | null
  files: { path: string; name: string; size: number | null }[]
  ordered: boolean; finishedWalkthrough: boolean; startedSignup: boolean; signedUp: boolean
  followupSentAt?: string | null   // demo-kitchen-2: the founder's follow-up email (null until sent; landing demos with an email only)
  questions?: number               // demo-kitchen-4: questions sent with "Questions?" in the demo
  device?: 'phone' | 'laptop' | null   // demo-v3-1: how the walkthrough was first opened
  emailGivenAt?: string | null         // demo-v3-1: "Email me the link" (at the end of the demo)
  currency?: { action: 'move' | 'unprice'; label: string; note: string } | null   // demo-currency: the menu currency check
  signals?: { build: Signals | null; signup: Signals | null }   // country-detection: what was seen at the build / the signup
  emailsStopped?: boolean   // demo-emails-dedupe-2: the address is on the stop list (no founder email, no day-11 reminder)
}
/** country-detection (23 December 2026): one row of public.country_signals (app/api/admin/demos AdminCountrySignals). */
interface Signals {
  pageCountry: string | null; ipCountry: string | null; chosenCountry: string | null; deviceTimezone: string | null
  timezoneCountry: string | null; acceptLanguage: string | null; guessedCountry: string | null; countryUsed: string | null
  changedCountry: boolean | null
}
interface Payload { from: string; to: string; source: Source; demos: DemoRow[]; funnel: Record<string, number>; funnelAvailable: boolean }

const FUNNEL: [string, string][] = [
  ['build_started', 'Build started'], ['build_ok', 'Built'], ['build_failed', 'Build failed'], ['sample_used', 'Sample used'],
  ['menu_viewed', 'Menu viewed'], ['order_placed', 'Ordered'], ['cooking_started', 'Started cooking'], ['ready_pressed', 'Pressed Ready'],
  ['signup_started', 'Started signup'], ['signup_done', 'Signed up'], ['followup_sent', 'Follow-up sent'],
  ['question_sent', 'Questions sent'],   // demo-kitchen-4: demos with at least one question from "Questions?" (admins not counted)
  ['email_given', 'Emails given'],      // demo-v3-1: demos where the visitor gave their email ("Email me the link", admins not counted)
  // demo-email (23 December 2026): where else an email came from — the upload pop-up while building, or its ready screen — and the
  // day-11 "will be deleted on …" reminder (lib/demo-expiry-reminder.ts)
  ['email_building', 'Email while building'], ['email_ready_screen', 'Email on ready screen'], ['expiry_reminder_sent', 'Expiry reminder sent'],
]
const ymd = (d: Date) => d.toISOString().slice(0, 10)
// demo-currency (23 December 2026): what the menu currency check did — moved (blue) or prices hidden (amber); the full line on hover.
const currencyFlag = (d: DemoRow) => d.currency
  ? <span className={`block text-[11px] font-normal ${d.currency.action === 'move' ? 'text-sky-700' : 'text-amber-700'}`} title={d.currency.note} data-demo-currency={d.currency.action}>{d.currency.label}</span>
  : null
// country-detection (23 December 2026): the country signals on hover — detected (IP, time zone, Accept-Language) vs selected (page, the
// hg_country choice, the signup's pre-fill) vs the business country (built in / signed up in). Country codes only.
const dash = (v: string | null) => v ?? '—'
const signalLines = (label: string, g: Signals, signup: boolean) => [
  `${label}`,
  `  detected: IP ${dash(g.ipCountry)} · time zone ${g.deviceTimezone ? `${g.deviceTimezone}${g.timezoneCountry ? ` (${g.timezoneCountry})` : ''}` : '—'} · Accept-Language ${dash(g.acceptLanguage)}`,
  `  selected: page ${dash(g.pageCountry)} · chosen (hg_country) ${dash(g.chosenCountry)}${signup ? ` · pre-filled ${dash(g.guessedCountry)}${g.changedCountry === true ? ' (changed)' : g.changedCountry === false ? ' (kept)' : ''}` : ''}`,
  `  ${signup ? 'signed up in' : 'built in'}: ${dash(g.countryUsed)}`,
].join('\n')
const signalsTitle = (d: DemoRow): string | undefined => {
  const parts = [d.signals?.build ? signalLines('Demo build', d.signals.build, false) : null, d.signals?.signup ? signalLines('Signup', d.signals.signup, true) : null].filter(Boolean)
  return parts.length ? parts.join('\n') : undefined
}
const countryLabel = (d: DemoRow) => {
  const title = signalsTitle(d)
  return <span title={title} data-demo-signals={title ? '' : undefined} className={title ? 'cursor-help underline decoration-dotted decoration-slate-300 underline-offset-2' : undefined}>{countryName(d.country) ?? '—'}</span>
}
// demo-kitchen-2: UK time, always, and the country by name — demo-kitchen-3 moved both into lib/admin-format, shared with Admin › Trucks.
const when = (iso: string | null) => whenUK(iso)
const whenShort = (iso: string) => whenUKShort(iso)
const yes = (v: boolean) => (v ? <span className="text-green-700 font-bold">Yes</span> : <span className="text-slate-400">No</span>)

export default function DemosTab() {
  const [from, setFrom] = useState(() => ymd(new Date(Date.now() - 30 * 86_400_000)))
  const [to, setTo] = useState(() => ymd(new Date()))
  const [source, setSource] = useState<Source>('all')
  const [data, setData] = useState<Payload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // admin-access-refresh (23 December 2026): `silent` = Admin's automatic / Refresh reload — the table stays while it asks, and a failure
  // leaves it as it was (no error line). The first load and a filter change behave as before.
  const load = useCallback(async (silent = false) => {
    if (!silent) { setLoading(true); setError(null) }
    try {
      // 🔴 demo-kitchen-3: WITH the native app's Bearer. Without it the app (no cookie) was refused (404) by verifyAdmin, and the
      // tiles, which drew `?? 0` while there was no answer, showed 0 everywhere. {} on the web, where the cookie signs in.
      const res = await fetch(`/api/admin/demos?from=${from}&to=${to}&source=${source}`, { cache: 'no-store', headers: await nativeAuthHeader() })
      const body = await res.json().catch(() => null)
      if (!res.ok || !body?.demos) { if (!silent) setError(body?.error ?? 'Could not load the demos.'); return }
      setData(body as Payload); if (silent) setError(null)
    } catch { if (!silent) setError('Could not reach the server.') } finally { if (!silent) setLoading(false) }
  }, [from, to, source])
  useEffect(() => { void load() }, [load])
  // "To" opens on today; left untouched, it follows today on a refresh, so a page left open past midnight still shows the new demos.
  // (A changed "To" date reloads through the effect above; one the admin picked is never moved.)
  const toTouched = useRef(false)
  useAdminRefresh('demos', () => {
    const today = ymd(new Date())
    if (!toTouched.current && to !== today) { setTo(today); return }
    return load(true)
  })

  const openFile = async (path: string, download: boolean) => {
    const res = await fetch(`/api/admin/demos?file=${encodeURIComponent(path)}${download ? '&download=1' : ''}`, { cache: 'no-store', headers: await nativeAuthHeader() })
    const body = await res.json().catch(() => null)
    if (body?.url) window.open(body.url, '_blank', 'noopener,noreferrer')
    else setError(body?.error ?? 'That file could not be opened.')
  }

  // demo-emails-dedupe-2 (28 December 2026): "No more demo emails" — the address goes on the stop list the emails' own "Stop these emails"
  // link writes; neither the founder email nor the day-11 reminder goes to it again (for any of its demos). Asked once, then a quiet reload.
  const [stopping, setStopping] = useState<string | null>(null)
  const stopEmails = async (d: DemoRow) => {
    if (!d.email || !window.confirm(`No more demo emails to ${d.email}? (No founder email, no "will be deleted" reminder, for any of its demos.)`)) return
    setStopping(d.truckId)
    try {
      const res = await fetch('/api/admin/demos', {
        method: 'POST', cache: 'no-store',
        headers: { 'content-type': 'application/json', ...(await nativeAuthHeader()) },
        body: JSON.stringify({ action: 'stop_emails', truckId: d.truckId }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok || !body?.ok) setError(body?.error ?? 'Could not stop the emails.')
      else await load(true)
    } catch { setError('Could not reach the server.') } finally { setStopping(null) }
  }
  const stopControl = (d: DemoRow) => !d.email ? null : d.emailsStopped
    ? <span className="block text-[11px] text-slate-500 whitespace-nowrap" data-demo-emails-stopped>Demo emails stopped</span>
    : <button type="button" onClick={() => stopEmails(d)} disabled={stopping === d.truckId} data-demo-stop-emails
        className="block text-[11px] text-slate-500 underline underline-offset-2 whitespace-nowrap disabled:opacity-50">No more demo emails</button>

  const files = (d: DemoRow) => d.files.length === 0 ? <span className="text-slate-400">—</span> : (
    <span className="flex flex-col gap-0.5">
      {d.files.map(f => (
        <span key={f.path} className="whitespace-nowrap">
          <button type="button" onClick={() => openFile(f.path, false)} className="text-orange-700 underline underline-offset-2">{f.name.length > 22 ? `${f.name.slice(0, 20)}…` : f.name}</button>
          <button type="button" onClick={() => openFile(f.path, true)} className="ml-1.5 text-slate-500 underline underline-offset-2 text-[11px]">download</button>
        </span>
      ))}
    </span>
  )

  return (
    <div className="max-w-[1400px] mx-auto" data-demos-tab>
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <h2 className="text-xl font-black text-slate-900 mr-auto">Demos</h2>
        <label className="text-xs font-bold text-slate-600">From<input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} className="block mt-0.5 border border-slate-200 rounded-lg px-2 py-1.5 text-sm" /></label>
        <label className="text-xs font-bold text-slate-600">To<input type="date" value={to} min={from} onChange={e => { toTouched.current = true; setTo(e.target.value) }} className="block mt-0.5 border border-slate-200 rounded-lg px-2 py-1.5 text-sm" /></label>
        <label className="text-xs font-bold text-slate-600">Source
          <select value={source} onChange={e => setSource(e.target.value as Source)} className="block mt-0.5 border border-slate-200 rounded-lg px-2 py-1.5 text-sm bg-white">
            <option value="all">All</option><option value="landing">Landing page</option><option value="outreach">Outreach</option>
          </select>
        </label>
      </div>

      {error && <p className="mb-3 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

      {/* THE FUNNEL — demos reaching each step in the dates (each demo counted once per step). */}
      <div className="mb-5" data-demos-funnel>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
          {FUNNEL.map(([key, label]) => (
            <div key={key} className="bg-white border border-slate-200 rounded-xl px-3 py-2">
              <p className="text-[11px] font-bold text-slate-500 leading-tight">{label}</p>
              {/* demo-kitchen-3: '—' until real counts arrive (loading, refused or failed) — a 0 is only ever a counted 0. */}
              <p className="text-2xl font-black text-slate-900 tabular-nums" data-funnel-tile={key}>{!data || data.funnelAvailable === false || typeof data.funnel?.[key] !== 'number' ? '—' : data.funnel[key]}</p>
            </div>
          ))}
        </div>
        {data?.funnelAvailable === false && <p className="text-xs text-amber-700 mt-2">The counts start once migration 20261052 is run.</p>}
        <p className="text-xs text-slate-500 mt-2">Counts survive the demos they count; the rows below are the demos that still exist (a demo is deleted when it expires).</p>
      </div>

      {loading && !data && <p className="text-sm text-slate-500">Loading…</p>}
      {data && data.demos.length === 0 && <p className="text-sm text-slate-500">No demos in these dates.</p>}

      {/* LAPTOP AND MONITOR: one table. */}
      {data && data.demos.length > 0 && (
        <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-2 py-2">Created (UK)</th><th className="px-2 py-2">Country</th><th className="px-2 py-2">Source</th><th className="px-2 py-2">Device</th><th className="px-2 py-2 min-w-[10rem]">Email</th><th className="px-2 py-2">Email given</th><th className="px-2 py-2">Tips</th>
                <th className="px-2 py-2">Truck</th><th className="px-2 py-2 text-right">Items</th><th className="px-2 py-2">Menu file</th>
                <th className="px-2 py-2">Ordered</th><th className="px-2 py-2">Walkthrough</th><th className="px-2 py-2">Signup started</th><th className="px-2 py-2">Signed up</th><th className="px-2 py-2">Follow-up</th><th className="px-2 py-2 text-right">Questions</th><th className="px-2 py-2">Expires</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.demos.map(d => (
                <tr key={d.truckId} className="align-top" data-demo-row={d.source}>
                  <td className="px-2 py-2 whitespace-nowrap" data-demo-created>{when(d.createdAt)}</td>
                  <td className="px-2 py-2 whitespace-nowrap" data-demo-country>{countryLabel(d)}{d.country && <span className="ml-1 font-mono text-[11px] text-slate-400">{d.country}</span>}{currencyFlag(d)}</td>
                  <td className="px-2 py-2">{d.source === 'outreach' ? 'Outreach' : 'Landing'}{d.extraction === 'template' && <span className="block text-[11px] text-slate-500">sample</span>}</td>
                  <td className="px-2 py-2 whitespace-nowrap" data-demo-device>{d.device === 'laptop' ? 'Laptop' : d.device === 'phone' ? 'Phone' : <span className="text-slate-400">—</span>}</td>
                  <td className="px-2 py-2 break-all">{d.email ?? <span className="text-slate-400">—</span>}{stopControl(d)}</td>
                  <td className="px-2 py-2 whitespace-nowrap" data-demo-email-given>{d.emailGivenAt ? whenShort(d.emailGivenAt) : <span className="text-slate-400">—</span>}</td>
                  <td className="px-2 py-2">{d.marketingOptIn === null ? '—' : yes(d.marketingOptIn)}</td>
                  <td className="px-2 py-2">{d.truckName ?? <span className="text-slate-400">—</span>}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{d.itemsFound}</td>
                  <td className="px-2 py-2">{files(d)}</td>
                  <td className="px-2 py-2">{yes(d.ordered)}</td>
                  <td className="px-2 py-2">{yes(d.finishedWalkthrough)}</td>
                  <td className="px-2 py-2">{yes(d.startedSignup)}</td>
                  <td className="px-2 py-2">{yes(d.signedUp)}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{d.followupSentAt ? whenShort(d.followupSentAt) : <span className="text-slate-400">—</span>}</td>
                  <td className="px-2 py-2 text-right tabular-nums" data-demo-questions>{d.questions ?? 0}</td>
                  <td className="px-2 py-2 whitespace-nowrap">{d.expiresAt ? whenShort(d.expiresAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* PHONE: one card per demo. */}
      {data && data.demos.length > 0 && (
        <div className="md:hidden space-y-2">
          {data.demos.map(d => (
            <div key={d.truckId} className="bg-white border border-slate-200 rounded-xl px-3 py-2.5 text-sm" data-demo-card={d.source}>
              <div className="flex justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 whitespace-nowrap" data-demo-created>{when(d.createdAt)} <span className="font-normal text-slate-500">UK</span></span>
                <span className="text-xs font-bold text-slate-700 text-right" data-demo-country>{countryLabel(d)}{currencyFlag(d)}</span>
              </div>
              <p className="font-bold text-slate-900 mt-0.5">{d.truckName ?? (d.source === 'outreach' ? 'Outreach demo' : 'Landing demo')}</p>
              <p className="text-xs text-slate-600 break-all mt-0.5">{d.email ?? 'no email'}{d.emailGivenAt && <span data-demo-email-given> (given {whenShort(d.emailGivenAt)})</span>} · tips {d.marketingOptIn ? 'yes' : 'no'} · {d.itemsFound} items · <span data-demo-device>{d.device === 'laptop' ? 'laptop' : d.device === 'phone' ? 'phone' : 'device —'}</span></p>
              <div className="mt-1">{stopControl(d)}</div>
              <div className="mt-1.5 text-xs">{files(d)}</div>
              <p className="text-xs mt-1.5">Ordered {yes(d.ordered)} · Walkthrough {yes(d.finishedWalkthrough)} · Signup {yes(d.startedSignup)} · Signed up {yes(d.signedUp)} · Follow-up {yes(!!d.followupSentAt)} · Questions <span data-demo-questions>{d.questions ?? 0}</span></p>
              <p className="text-[11px] text-slate-500 mt-1">Expires {when(d.expiresAt)}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
