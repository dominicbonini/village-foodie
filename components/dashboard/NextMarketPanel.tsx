'use client'
// components/dashboard/NextMarketPanel.tsx — forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md). THE "NEXT MARKET" PANEL on the
// dashboard's Orders tab, shown BEFORE a market starts (that day or the days before: the selected market is approved, not started, and its
// start is still ahead). During a live market it is not rendered, so the service screen stays exactly as it was. Not on demo trucks.
// It reads the Manage action get_market_outlook (lib/forecast/outlook.ts) for that one market and shows:
//   • owners and managers on a plan with 'forecasting': the market, its date, time and weather; "Expect {low}–{high} orders"; the line it is
//     based on; the history label; orders so far; expected sales by dish ("{n} ordered", the range, "ran out last time"); Show details
//     (markets compared, recent forecasts against what happened, sell-out adjustments, markets left out and why, weather); the MET credit;
//     notes from last time with "+ Add a note" (the existing market notes);
//   • the same people when there is no forecast yet (fewer than 3 comparable markets): "First market here" (no earlier market at this place),
//     "No forecast yet", the sentence, and what has been ordered so far per dish;
//   • staff, and trucks on a plan without forecasting: what has been ordered so far per dish, the weather and the notes — no number, no
//     history label, and no upsell (Dominic).
// The screen always says ORDERS. Weather and holidays are shown, never used in the arithmetic.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/dashboard'
import { staffFetch } from '@/lib/native/staffFetch'
import { nativeAuthHeader } from '@/lib/native/session'
import { formatShortDate, formatTime, type TimeSettings } from '@/lib/time-utils'

type Weather = { kind: string | null; status: string; tempMinC: number | null; tempMaxC: number | null; precipMm: number | null; symbol: string | null; fetchedAt: string | null }
type Note = { id: string; body: string; createdAt: string }
type PrepDish = { dish: string; total: number }
type F2Dish = { key: string; dish: string; expected: number; low: number; high: number; ranOutLastTime: boolean }
type Forecast2 = {
  model: 'v2'; status: 'ok' | 'not_enough_history' | 'no_start'; historyLabel: 'good' | 'some' | 'early' | null; level: string | null; atThisPlace: number
  orders: { aheadNow: number; expected: number | null; low: number | null; high: number | null }
  compared: { id: string; date: string; venue: string | null; orders: number }[]
  leftOut: { id: string; date: string; venue: string | null; reason: 'closed_early' | 'orders_stopped' | 'outlier' }[]
  soldOut: { id: string; date: string; dish: string; how: 'sold_out' | 'before_start' | 'guessed'; lostUnits: number }[]
  dishes: F2Dish[]
}
type OutlookMarket = {
  event: { id: string; date: string; start: string | null; end: string | null; venue: string | null }
  prep: { orders: number; dishes: PrepDish[] }
  forecast: Forecast2 | { model?: undefined } | null
  weather: { credit: string; readings: Weather[] }
  notes: Note[]
  holiday: { name: string | null; known: boolean }
  lastTime: { date: string; venue: string | null; notes: Note[] } | null
  accuracy: { date: string; venue: string | null; low: number; high: number; actual: number }[] | null
}

/** Countries that read temperatures in Fahrenheit. */
const FAHRENHEIT = new Set(['US', 'LR', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH', 'PR', 'GU', 'VI', 'AS', 'MP'])
/** MET Norway's symbol → an icon (the symbol's base name; _day / _night / _polartwilight dropped). */
function weatherIcon(symbol: string | null): string {
  const s = (symbol ?? '').replace(/_(day|night|polartwilight)$/, '')
  if (!s) return '🌡️'
  if (s.includes('thunder')) return '⛈️'
  if (s.includes('snow')) return '❄️'
  if (s.includes('sleet')) return '🌨️'
  if (s.includes('rain') || s.includes('showers')) return '🌧️'
  if (s === 'fog') return '🌫️'
  if (s === 'cloudy') return '☁️'
  if (s === 'partlycloudy') return '⛅'
  if (s === 'fair') return '🌤️'
  if (s === 'clearsky') return '☀️'
  return '🌡️'
}
/** The reading to show: the newest usable one (a market-day reading beats the evening before's). */
function latestReading(readings: Weather[]): Weather | null {
  const ok = readings.filter(r => r.status === 'ok' && r.tempMinC != null)
  if (!ok.length) return null
  return [...ok].sort((a, b) => (a.kind === b.kind ? String(b.fetchedAt).localeCompare(String(a.fetchedAt)) : a.kind === 'market_day' ? -1 : 1))[0]
}

export function NextMarketPanel({ token, eventId, startAt, time, country, refreshKey }: {
  token: string
  eventId: string
  /** The market's start (epoch ms, the truck's time zone). From then on the panel renders nothing: the live service screen is unchanged. */
  startAt: number
  time: TimeSettings
  country: string | null | undefined
  /** Changes when the market's orders change, so the panel reads them again. */
  refreshKey: number
}) {
  const t = useT('dashboard')
  const [market, setMarket] = useState<OutlookMarket | null>(null)
  const [failed, setFailed] = useState(false)
  const [details, setDetails] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const seq = useRef(0)
  // Started (or its start has passed): nothing renders. A timer flips it at the start, so an open dashboard drops the panel on time.
  const [started, setStarted] = useState(() => Date.now() >= startAt)
  useEffect(() => {
    if (started) return
    const ms = startAt - Date.now()
    if (ms > 2_000_000_000) return   // beyond setTimeout's range (~23 days): the dashboard will have re-mounted long before
    const id = setTimeout(() => setStarted(true), Math.max(0, ms))
    return () => clearTimeout(id)
  }, [started, startAt])

  const load = useCallback(async () => {
    const my = ++seq.current
    try {
      const res = await staffFetch('/api/manage', { method: 'POST', headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({ token, action: 'get_market_outlook', eventIds: [eventId] }) })
      if (my !== seq.current) return
      if (!res.ok) { setFailed(true); return }
      const data = await res.json() as { markets?: OutlookMarket[] }
      setMarket(data.markets?.[0] ?? null); setFailed(false)
    } catch { if (my === seq.current) setFailed(true) }
  }, [token, eventId])
  // A different market starts afresh: the dashboard mounts the panel with key={eventId}.
  useEffect(() => { if (started) return; const id = setTimeout(() => { void load() }, 250); return () => clearTimeout(id) }, [load, refreshKey, started])

  const saveNote = async () => {
    const body = noteText.trim()
    if (!body || savingNote) return
    setSavingNote(true)
    try {
      const res = await staffFetch('/api/manage', { method: 'POST', headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({ token, action: 'add_event_note', eventId, body }) })
      if (res.ok) { setNoteText(''); setNoteOpen(false); void load() }
    } finally { setSavingNote(false) }
  }

  if (started) return null
  if (failed && !market) return <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 mb-3 text-sm text-slate-500" data-next-market>{t('nextMarket.loadError')}</div>
  if (!market) return <div className="bg-white rounded-xl border border-slate-200 px-4 py-3 mb-3 h-24 animate-pulse" data-next-market aria-busy="true" />

  const f = market.forecast && market.forecast.model === 'v2' ? market.forecast as Forecast2 : null
  const ok = f?.status === 'ok' && f.orders.expected != null && f.orders.low != null && f.orders.high != null
  const ev = market.event
  const when = `${formatShortDate(ev.date, time)}${ev.start ? ` · ${formatTime(ev.start, time)}${ev.end ? `–${formatTime(ev.end, time)}` : ''}` : ''}`
  const w = latestReading(market.weather.readings)
  const f2c = (c: number) => (FAHRENHEIT.has((country ?? '').toUpperCase()) ? Math.round(c * 9 / 5 + 32) : Math.round(c))
  const unit = FAHRENHEIT.has((country ?? '').toUpperCase()) ? '°F' : '°C'
  const weatherLine = w ? `${weatherIcon(w.symbol)} ${f2c(w.tempMinC as number)}–${f2c((w.tempMaxC ?? w.tempMinC) as number)}${unit}${w.precipMm != null && w.precipMm >= 0.1 ? ` · ${t('nextMarket.rain', { mm: String(Math.round(w.precipMm * 10) / 10) })}` : ''}` : null
  const prepByName = new Map(market.prep.dishes.map(d => [d.dish, d.total]))
  const label = ok && f?.historyLabel ? t(f.historyLabel === 'good' ? 'nextMarket.labelGood' : f.historyLabel === 'some' ? 'nextMarket.labelSome' : 'nextMarket.labelEarly') : null
  const labelTone = f?.historyLabel === 'good' ? 'bg-green-50 text-green-700 border-green-200' : f?.historyLabel === 'some' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-amber-50 text-amber-700 border-amber-200'
  const placeLevel = f?.level === 'kind_place' || f?.level === 'place'
  const based = !ok ? null : f?.historyLabel === 'early' ? t('nextMarket.basedLimited') : placeLevel && ev.venue ? t('nextMarket.basedPlace', { place: ev.venue }) : t('nextMarket.basedAll')
  const allNotes = [...(market.lastTime?.notes ?? []), ...market.notes]

  // ── pieces ──
  const orderedList = (
    <div data-next-market-ordered>
      <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">{t('nextMarket.orderedSoFar')}</p>
      {market.prep.dishes.length ? (
        <ul className="divide-y divide-slate-100">
          {market.prep.dishes.map(d => (
            <li key={d.dish} className="flex items-baseline justify-between gap-3 py-1.5 text-sm"><span className="text-slate-800 min-w-0 break-words">{d.dish}</span><span className="font-bold text-slate-900 tabular-nums shrink-0">{d.total}</span></li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">{t('nextMarket.noOrdersYet')}</p>}
    </div>
  )
  const notesBlock = (
    <div data-next-market-notes>
      <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">{t('nextMarket.notesTitle')}</p>
      {allNotes.length ? (
        <ul className="space-y-1.5 mb-2">{allNotes.map(n => <li key={n.id} className="text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-2 break-words whitespace-pre-line">{n.body}</li>)}</ul>
      ) : <p className="text-sm text-slate-500 mb-2">{t('nextMarket.noNotes')}</p>}
      {noteOpen ? (
        <div className="space-y-2">
          <textarea value={noteText} onChange={e => setNoteText(e.target.value)} maxLength={1000} rows={2} autoFocus placeholder={t('nextMarket.notePlaceholder')}
            className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-orange-300" />
          <div className="flex gap-2">
            <button onClick={() => { void saveNote() }} disabled={savingNote || !noteText.trim()} className="text-sm font-semibold bg-orange-500 text-white rounded-lg px-3 py-1.5 disabled:opacity-50">{savingNote ? t('common.saving') : t('common.save')}</button>
            <button onClick={() => { setNoteOpen(false); setNoteText('') }} className="text-sm font-semibold text-slate-600 rounded-lg px-3 py-1.5 hover:bg-slate-100">{t('common.cancel')}</button>
          </div>
        </div>
      ) : <button onClick={() => setNoteOpen(true)} className="text-sm font-semibold text-orange-600 hover:text-orange-700" data-next-market-add-note>{t('nextMarket.addNote')}</button>}
    </div>
  )
  // MET Norway's terms: any screen showing its weather credits it (forecast-2 §8).
  const credit = <p className="text-[11px] text-slate-400 mt-3">{t('nextMarket.weatherCredit')}</p>

  return (
    <section className="bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4 mb-3" data-next-market aria-label={t('nextMarket.title')}>
      {/* Header: the market, its date and time, the weather; the history label (or "First market here"). */}
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-orange-600">{t('nextMarket.title')}</p>
          <h2 className="text-lg font-black text-slate-900 break-words">{ev.venue ?? '—'}</h2>
          <p className="text-sm text-slate-600"><span className="whitespace-nowrap">{when}</span>{weatherLine ? <span className="whitespace-nowrap"> · {weatherLine}</span> : null}</p>
          {market.holiday.name && <p className="text-xs text-slate-500 mt-0.5">{t('nextMarket.holiday', { name: market.holiday.name })}</p>}
        </div>
        {label && <span className={`text-xs font-bold border rounded-full px-2.5 py-1 whitespace-nowrap ${labelTone}`} data-next-market-label>{label}</span>}
        {f && !ok && f.atThisPlace === 0 && <span className="text-xs font-bold border rounded-full px-2.5 py-1 whitespace-nowrap bg-violet-50 text-violet-700 border-violet-200" data-next-market-first>{t('nextMarket.firstHere')}</span>}
      </div>

      {ok && f ? (
        <>
          <div className="mt-3">
            <p className="text-2xl sm:text-3xl font-black text-slate-900" data-next-market-expect>
              {f.orders.low === f.orders.high ? t('nextMarket.expectAbout', { n: String(f.orders.expected) }) : t('nextMarket.expectRange', { low: String(f.orders.low), high: String(f.orders.high) })}
            </p>
            <p className="text-sm text-slate-600 mt-1">{based}</p>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <div className="min-w-0">
              <div className="flex items-baseline gap-2 mb-3"><span className="text-sm text-slate-600">{t('nextMarket.ordersSoFar')}</span><span className="text-xl font-black text-slate-900 tabular-nums" data-next-market-so-far>{market.prep.orders}</span></div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500 mb-1.5">{t('nextMarket.byDish')}</p>
              <ul className="divide-y divide-slate-100" data-next-market-dishes>
                {f.dishes.map(d => (
                  <li key={d.key} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 break-words">{d.dish}</p>
                      <p className="text-xs text-slate-500">{t('nextMarket.dishOrdered', { n: String(prepByName.get(d.dish) ?? 0) })}{d.ranOutLastTime && <span className="ml-2 inline-block text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 rounded-full px-2 py-0.5 align-middle" data-next-market-ran-out>{t('nextMarket.ranOut')}</span>}</p>
                    </div>
                    <span className="text-sm font-black text-slate-900 tabular-nums whitespace-nowrap shrink-0">{d.low === d.high ? d.expected : `${d.low}–${d.high}`}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="min-w-0 md:border-l md:border-slate-100 md:pl-4">{notesBlock}</div>
          </div>
          <button onClick={() => setDetails(x => !x)} aria-expanded={details} className="mt-3 text-sm font-semibold text-slate-700 underline underline-offset-2" data-next-market-details-toggle>
            {details ? t('nextMarket.hideDetails') : t('nextMarket.showDetails')}
          </button>
          {details && (
            <div className="mt-3 grid gap-4 sm:grid-cols-2 text-sm" data-next-market-details>
              <div className="min-w-0">
                <p className="font-bold text-slate-800 mb-1">{t('nextMarket.comparedTitle', { n: String(f.compared.length) })}</p>
                <ul className="space-y-0.5 text-slate-600">{f.compared.map(c => <li key={c.id} className="break-words">{formatShortDate(c.date, time)}{c.venue ? ` · ${c.venue}` : ''} · {t('nextMarket.marketOrders', { n: c.orders })}</li>)}</ul>
              </div>
              <div className="min-w-0">
                <p className="font-bold text-slate-800 mb-1">{t('nextMarket.recentTitle')}</p>
                {market.accuracy?.length ? <ul className="space-y-0.5 text-slate-600">{market.accuracy.map((a, i) => <li key={i} className="break-words">{formatShortDate(a.date, time)}{a.venue ? ` · ${a.venue}` : ''} · {t('nextMarket.recentRow', { low: String(a.low), high: String(a.high), actual: String(a.actual) })}</li>)}</ul>
                  : <p className="text-slate-500">{t('nextMarket.none')}</p>}
              </div>
              <div className="min-w-0">
                <p className="font-bold text-slate-800 mb-1">{t('nextMarket.soldOutTitle')}</p>
                {f.soldOut.length ? <ul className="space-y-0.5 text-slate-600">{f.soldOut.map((s, i) => <li key={i} className="break-words">{t('nextMarket.soldOutRow', { dish: s.dish, date: formatShortDate(s.date, time), n: String(Math.round(s.lostUnits)) })}{s.how === 'guessed' ? ` (${t('nextMarket.soldOutGuess')})` : ''}</li>)}</ul>
                  : <p className="text-slate-500">{t('nextMarket.none')}</p>}
              </div>
              <div className="min-w-0">
                <p className="font-bold text-slate-800 mb-1">{t('nextMarket.leftOutTitle')}</p>
                {f.leftOut.length ? <ul className="space-y-0.5 text-slate-600">{f.leftOut.map(l => <li key={l.id} className="break-words">{formatShortDate(l.date, time)}{l.venue ? ` · ${l.venue}` : ''} · {t(l.reason === 'closed_early' ? 'nextMarket.reasonClosedEarly' : l.reason === 'orders_stopped' ? 'nextMarket.reasonOrdersStopped' : 'nextMarket.reasonOutlier')}</li>)}</ul>
                  : <p className="text-slate-500">{t('nextMarket.none')}</p>}
              </div>
              <div className="min-w-0 sm:col-span-2">
                <p className="font-bold text-slate-800 mb-1">{t('nextMarket.weatherTitle')}</p>
                <p className="text-slate-600">{weatherLine ?? t('nextMarket.noWeather')}</p>
              </div>
            </div>
          )}
          {weatherLine && credit}
        </>
      ) : (
        <>
          {f && (
            <div className="mt-3" data-next-market-no-forecast>
              <p className="text-lg font-black text-slate-900">{t('nextMarket.noForecast')}</p>
              <p className="text-sm text-slate-600 mt-1">{t('nextMarket.needMarkets')}</p>
            </div>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <div className="min-w-0">{orderedList}</div>
            <div className="min-w-0 md:border-l md:border-slate-100 md:pl-4">{notesBlock}</div>
          </div>
          {weatherLine ? credit : <p className="text-xs text-slate-500 mt-3">{t('nextMarket.noWeather')}</p>}
        </>
      )}
    </section>
  )
}
