'use client'
// components/manage/reports/ReportsForecasts.tsx — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md). MANAGE › REPORTS ›
// FORECASTS. The dashboard is for live service only, so the "Next market" panel that forecast-ui-1 put on the dashboard's Orders tab lives
// here now — its logic unchanged (the same get_market_outlook answer, the same three states, the same notes and Show details):
//   a. NEXT MARKET — the day and market, the weather, "{n} pre-orders so far", "Expect {low}–{high} orders", Prep (the busiest dishes with
//      their ranges) and "Full list ›" (every dish, printable); the forecast / new pitch (no forecast yet) / prep-only states; notes from
//      last time with "+ Add a note"; Show details (markets compared, recent forecasts against what happened, sell-outs, left out, weather);
//   b. NEXT 7 DAYS — FOR BUYING STOCK — one row per market (lib/forecast/week.ts), the week's total and "⬇ Prep list for the week" (a CSV);
//   c. HOW CLOSE WERE WE? — LAST MARKETS — get_forecast_review (forecast_snapshots), In range / Busier / Quieter;
//   d. a market with no forecast: "No forecast yet — we need a few markets here first."
// Pro and Unlimited ('forecasting'). Pay as you go sees "Available on Pro and Unlimited" in place of the forecast parts; the Next market card
// still shows what's been ordered, the weather and the notes (every plan, as on the dashboard before — its prep-only state).
// Weather and holidays are shown, never used in the arithmetic. The screen always says ORDERS.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/dashboard'
import '@/lib/i18n/catalog/manageReports'
import { formatShortDate, instantOfLocal, type TimeSettings } from '@/lib/time-utils'
import { weekRows, weekTotal, weekPrepCsv, type WeekMarket } from '@/lib/forecast/week'

type Weather = { kind: string | null; status: string; tempMinC: number | null; tempMaxC: number | null; precipMm: number | null; symbol: string | null; fetchedAt: string | null }
type Note = { id: string; body: string; createdAt: string }
type PrepCombo = { options: string[]; count: number }
type PrepDish = { dish: string; total: number; combos?: PrepCombo[] }
type F2Dish = { key: string; dish: string; expected: number; low: number; high: number; ranOutLastTime: boolean }
type Forecast2 = {
  model: 'v2'; status: 'ok' | 'not_enough_history' | 'no_start'; historyLabel: 'good' | 'some' | 'early' | null; level: string | null; atThisPlace: number
  orders: { aheadNow: number; expected: number | null; low: number | null; high: number | null }
  compared: { id: string; date: string; venue: string | null; orders: number }[]
  leftOut: { id: string; date: string; venue: string | null; reason: 'closed_early' | 'orders_stopped' | 'outlier' }[]
  soldOut: { id: string; date: string; dish: string; how: 'sold_out' | 'before_start' | 'guessed'; lostUnits: number }[]
  dishes: F2Dish[]
}
export type OutlookMarket = {
  event: { id: string; date: string; start: string | null; end: string | null; venue: string | null }
  prep: { orders: number; dishes: PrepDish[] }
  forecast: Forecast2 | { model?: undefined } | null
  weather: { credit: string; readings: Weather[] }
  notes: Note[]
  holiday: { name: string | null; known: boolean }
  lastTime: { date: string; venue: string | null; notes: Note[] } | null
  accuracy: { date: string; venue: string | null; low: number; high: number; actual: number }[] | null
}
type ReviewRow = { eventId: string; date: string; venue: string | null; expected: number; low: number; high: number; actual: number; tag: 'in_range' | 'busier' | 'quieter' }
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
type Api = (action: string, extra?: Record<string, unknown>) => Promise<any>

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
const asV2 = (f: OutlookMarket['forecast']): Forecast2 | null => (f && f.model === 'v2' ? f as Forecast2 : null)
const range = (low: number, high: number, expected?: number) => (low === high ? String(expected ?? low) : `${low}–${high}`)
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
const EYEBROW = 'text-xs font-bold uppercase tracking-wide text-slate-500'
const CARD = 'bg-white rounded-xl border border-slate-200 shadow-sm px-4 py-4'
const PREP_TOP = 5

export function ReportsForecasts({ api, time, country, allowed }: { api: Api; time: TimeSettings; country: string | null | undefined; allowed: boolean }) {
  const tR = useT('manageReports')
  const t = useT('dashboard')
  const [markets, setMarkets] = useState<OutlookMarket[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [review, setReview] = useState<ReviewRow[] | null>(null)
  const [readAt, setReadAt] = useState(0)
  const seq = useRef(0)

  const load = useCallback(async () => {
    const my = ++seq.current
    try {
      const r = await api('get_market_outlook', { days: 7 })
      if (my !== seq.current) return
      setMarkets(Array.isArray(r?.markets) ? r.markets as OutlookMarket[] : []); setFailed(false); setReadAt(Date.now())
    } catch { if (my === seq.current) setFailed(true) }
  }, [api])
  useEffect(() => { const id = setTimeout(() => { void load() }, 0); return () => clearTimeout(id) }, [load])
  useEffect(() => {
    if (!allowed) return
    let live = true
    api('get_forecast_review').then(r => { if (live) setReview(Array.isArray(r?.markets) ? r.markets as ReviewRow[] : []) }).catch(() => { if (live) setReview([]) })
    return () => { live = false }
  }, [api, allowed])

  const locked = <p className="text-sm font-semibold text-slate-700" data-forecasts-locked="">{tR('forecasts.locked')}</p>
  if (failed && !markets) return <div className={`${CARD} text-sm text-slate-500`} data-forecasts>{t('nextMarket.loadError')}</div>
  if (!markets) return <div className={`${CARD} h-24 animate-pulse`} data-forecasts aria-busy="true" />

  // The next market: the first that hasn't started yet (else the one running now).
  const next = markets.find(m => !m.event.start || instantOfLocal(m.event.date, m.event.start, time.timeZone) > readAt) ?? markets[0] ?? null
  const week = markets as unknown as WeekMarket[]
  const rows = weekRows(week)
  const total = weekTotal(week)
  const dayOf = (d: string) => formatShortDate(d, time)

  const tag = (k: ReviewRow['tag']) => (
    <span className={`inline-block shrink-0 text-[11px] font-bold border rounded-full px-2 py-0.5 whitespace-nowrap ${k === 'in_range' ? 'bg-green-50 text-green-700 border-green-200' : k === 'busier' ? 'bg-orange-50 text-orange-700 border-orange-200' : 'bg-sky-50 text-sky-700 border-sky-200'}`}>
      {tR(k === 'in_range' ? 'forecasts.inRange' : k === 'busier' ? 'forecasts.busier' : 'forecasts.quieter')}
    </span>
  )

  const downloadWeek = () => {
    const csv = weekPrepCsv(week, { dish: tR('forecasts.colDish'), low: tR('forecasts.csvLow'), high: tR('forecasts.csvHigh') })
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `hatchgrab-prep-list-${markets[0]?.event.date ?? 'week'}.csv`
    a.click(); URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4" data-forecasts="">
      {!allowed && <div className={CARD} data-forecasts-locked-card="">{locked}</div>}

      {/* a. NEXT MARKET */}
      {next ? <NextMarketCard key={next.event.id} api={api} market={next} time={time} country={country} onChanged={load} />
        : <section className={CARD} data-next-market-card=""><p className="text-xs font-bold uppercase tracking-wide text-orange-600">{t('nextMarket.title')}</p>
          <p className="text-sm text-slate-500 mt-2" data-forecasts-no-markets="">{tR('forecasts.noMarkets')}</p></section>}

      {/* b. NEXT 7 DAYS — FOR BUYING STOCK */}
      <section className={CARD} data-forecasts-week="">
        <p className={EYEBROW}>{tR('forecasts.weekTitle')}</p>
        {!allowed ? <div className="mt-2">{locked}</div> : !rows.length ? <p className="text-sm text-slate-500 mt-2">{tR('forecasts.noMarkets')}</p> : (
          <>
            <ul className="mt-2 divide-y divide-slate-100">
              {rows.map(r => (
                <li key={r.id} className="py-2.5 sm:grid sm:grid-cols-[9rem_minmax(0,1fr)_8rem_minmax(0,1.4fr)] sm:gap-3 sm:items-baseline" data-week-row={r.id}>
                  <p className="text-sm font-semibold text-slate-800 whitespace-nowrap">{dayOf(r.date)}{r.start ? <span className="text-slate-400 font-normal"> · {r.start}</span> : null}</p>
                  <p className="text-sm text-slate-700 min-w-0 break-words">{r.venue ?? ''}</p>
                  {r.noForecast
                    ? <p className="text-sm text-slate-500 sm:col-span-2" data-week-no-forecast="">{tR('forecasts.noForecastYet')}</p>
                    : <>
                      <p className="text-sm font-black text-slate-900 tabular-nums whitespace-nowrap" data-week-orders="">{r.low === r.high ? t('nextMarket.marketOrders', { n: r.expected ?? 0 }) : tR('forecasts.rangeOrders', { low: String(r.low), high: String(r.high) })}</p>
                      <p className="text-xs text-slate-500 min-w-0" data-week-top="">{r.top.map((d, i) => <span key={d.key}>{i > 0 && ' · '}{d.dish} <span className="whitespace-nowrap">{range(d.low, d.high, d.expected)}</span></span>)}</p>
                    </>}
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              {total && <p className="text-sm font-semibold text-slate-800" data-week-total="">{tR('forecasts.weekTotal', { low: String(total.low), high: String(total.high) })}</p>}
              {total && <button type="button" onClick={downloadWeek} className="text-sm font-semibold text-orange-600 hover:text-orange-700" data-week-csv="">{tR('forecasts.weekCsv')}</button>}
            </div>
          </>
        )}
      </section>

      {/* c. HOW CLOSE WERE WE? — LAST MARKETS */}
      <section className={CARD} data-forecasts-accuracy="">
        <p className={EYEBROW}>{tR('forecasts.accTitle')}</p>
        {!allowed ? <div className="mt-2">{locked}</div> : review === null ? <div className="h-10 mt-2 animate-pulse bg-slate-50 rounded-lg" /> : !review.length
          ? <p className="text-sm text-slate-500 mt-2" data-accuracy-none="">{t('nextMarket.none')}</p> : (
          <>
            {/* laptop: a table */}
            <table className="hidden sm:table w-full mt-2 text-sm table-fixed">
              <thead><tr className="text-left text-xs text-slate-400">
                <th className="font-medium pb-1 w-36">{tR('forecasts.colDay')}</th>
                <th className="font-medium pb-1">{tR('forecasts.colMarket')}</th>
                <th className="font-medium pb-1 text-right w-24">{tR('forecasts.colExpected')}</th>
                <th className="font-medium pb-1 text-right w-20">{tR('forecasts.colActual')}</th>
                <th className="pb-1 w-28"><span className="sr-only">{tR('forecasts.colResult')}</span></th>
              </tr></thead>
              <tbody>
                {review.map(r => (
                  <tr key={r.eventId} className="border-t border-slate-100" data-accuracy-row={r.tag}>
                    <td className="py-2 text-slate-700 whitespace-nowrap align-top">{dayOf(r.date)}</td>
                    <td className="py-2 text-slate-700 break-words align-top pr-2">{r.venue ?? ''}</td>
                    <td className="py-2 text-right tabular-nums text-slate-600 align-top whitespace-nowrap">{range(r.low, r.high, r.expected)}</td>
                    <td className="py-2 text-right tabular-nums font-bold text-slate-900 align-top">{r.actual}</td>
                    <td className="py-2 text-right align-top">{tag(r.tag)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* phone: day and market, then expected → actual and the tag */}
            <ul className="sm:hidden mt-1 divide-y divide-slate-100">
              {review.map(r => (
                <li key={r.eventId} className="py-2.5" data-accuracy-row-m={r.tag}>
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm text-slate-800 min-w-0"><span className="font-semibold whitespace-nowrap">{dayOf(r.date)}</span>{r.venue ? <span className="text-slate-600"> · {r.venue}</span> : null}</p>
                    {tag(r.tag)}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">{tR('forecasts.colExpected')} <span className="whitespace-nowrap">{range(r.low, r.high, r.expected)}</span> · {tR('forecasts.colActual')} <span className="font-bold text-slate-900">{r.actual}</span></p>
                </li>
              ))}
            </ul>
          </>
        )}
        {allowed && <p className="text-xs text-slate-500 mt-3" data-accuracy-note="">{tR('forecasts.accNote')}</p>}
      </section>
    </div>
  )
}

/** a. THE NEXT MARKET — the dashboard panel's content and states (forecast-ui-1), with the market named here (no event bar above it). */
function NextMarketCard({ api, market, time, country, onChanged }: { api: Api; market: OutlookMarket; time: TimeSettings; country: string | null | undefined; onChanged: () => void }) {
  const tR = useT('manageReports')
  const t = useT('dashboard')
  const [details, setDetails] = useState(false)
  const [full, setFull] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)

  const saveNote = async () => {
    const body = noteText.trim()
    if (!body || savingNote) return
    setSavingNote(true)
    try {
      await api('add_event_note', { eventId: market.event.id, body })
      setNoteText(''); setNoteOpen(false); onChanged()
    } catch { /* the note stays in the box */ } finally { setSavingNote(false) }
  }

  const f = asV2(market.forecast)
  const ok = f?.status === 'ok' && f.orders.expected != null && f.orders.low != null && f.orders.high != null
  const ev = market.event
  const w = latestReading(market.weather.readings)
  const fahrenheit = FAHRENHEIT.has((country ?? '').toUpperCase())
  const f2c = (c: number) => (fahrenheit ? Math.round(c * 9 / 5 + 32) : Math.round(c))
  const unit = fahrenheit ? '°F' : '°C'
  const weatherLine = w ? `${weatherIcon(w.symbol)} ${f2c(w.tempMinC as number)}–${f2c((w.tempMaxC ?? w.tempMinC) as number)}${unit}${w.precipMm != null && w.precipMm >= 0.1 ? ` · ${t('nextMarket.rain', { mm: String(Math.round(w.precipMm * 10) / 10) })}` : ''}` : null
  const prepByName = new Map(market.prep.dishes.map(d => [d.dish, d.total]))
  const label = ok && f?.historyLabel ? t(f.historyLabel === 'good' ? 'nextMarket.labelGood' : f.historyLabel === 'some' ? 'nextMarket.labelSome' : 'nextMarket.labelEarly') : null
  const labelTone = f?.historyLabel === 'good' ? 'bg-green-50 text-green-700 border-green-200' : f?.historyLabel === 'some' ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-amber-50 text-amber-700 border-amber-200'
  const placeLevel = f?.level === 'kind_place' || f?.level === 'place'
  const based = !ok ? null : f?.historyLabel === 'early' ? t('nextMarket.basedLimited') : placeLevel && ev.venue ? t('nextMarket.basedPlace', { place: ev.venue }) : t('nextMarket.basedAll')
  const allNotes = [...(market.lastTime?.notes ?? []), ...market.notes]
  const title = `${formatShortDate(ev.date, time)}${ev.venue ? ` · ${ev.venue}` : ''}`
  const when = ev.start ? `${ev.start}${ev.end ? `–${ev.end}` : ''}` : null

  // Full list: every forecast dish (its range and what's ordered), then dishes ordered that the forecast doesn't cover.
  const fullRows = [
    ...(ok && f ? f.dishes.map(d => ({ dish: d.dish, ordered: prepByName.get(d.dish) ?? 0, expected: range(d.low, d.high, d.expected) })) : []),
    ...market.prep.dishes.filter(d => !(ok && f && f.dishes.some(x => x.dish === d.dish))).map(d => ({ dish: d.dish, ordered: d.total, expected: ok ? '—' : '' })),
  ]
  const printFull = () => {
    const win = window.open('', '_blank', 'width=720,height=900')
    if (!win) return
    const head = `<tr><th>${esc(tR('forecasts.colDish'))}</th><th>${esc(tR('forecasts.colOrdered'))}</th>${ok ? `<th>${esc(tR('forecasts.colExpected'))}</th>` : ''}</tr>`
    const body = fullRows.map(r => `<tr><td>${esc(r.dish)}</td><td class="n">${r.ordered}</td>${ok ? `<td class="n">${esc(r.expected)}</td>` : ''}</tr>`).join('')
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(tR('forecasts.prep'))} · ${esc(title)}</title>
<style>body{font:14px/1.4 -apple-system,system-ui,sans-serif;margin:24px;color:#0f172a}h1{font-size:18px;margin:0 0 2px}p{margin:0 0 12px;color:#475569}
table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e2e8f0}th{font-size:12px;color:#64748b}.n{text-align:right;font-variant-numeric:tabular-nums}th:not(:first-child){text-align:right}</style>
</head><body><h1>${esc(tR('forecasts.prep'))} · ${esc(title)}</h1><p>${esc([when, ok && f ? (f.orders.low === f.orders.high ? t('nextMarket.expectAbout', { n: String(f.orders.expected) }) : t('nextMarket.expectRange', { low: String(f.orders.low), high: String(f.orders.high) })) : null, tR('forecasts.preorders', { n: market.prep.orders })].filter(Boolean).join(' · '))}</p>
<table><thead>${head}</thead><tbody>${body}</tbody></table><script>window.onload=function(){window.print()}</script></body></html>`)
    win.document.close()
  }

  // ── pieces ──
  const orderedList = (
    <div data-next-market-ordered>
      <p className={`${EYEBROW} mb-1.5`}>{t('nextMarket.orderedSoFar')}</p>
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
      <p className={`${EYEBROW} mb-1.5`}>{t('nextMarket.notesTitle')}</p>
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
  const fullLink = <button type="button" onClick={() => setFull(true)} className="mt-2 text-sm font-semibold text-orange-600 hover:text-orange-700" data-next-market-full="">{tR('forecasts.fullList')}</button>

  return (
    <section className={CARD} data-next-market-card="" data-state={ok ? 'forecast' : f ? 'new' : 'prep'} aria-label={t('nextMarket.title')}>
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-orange-600">{t('nextMarket.title')}</p>
          <p className="text-base font-bold text-slate-900 mt-0.5 break-words" data-next-market-title="">{title}{when && <span className="text-slate-500 font-normal whitespace-nowrap"> · {when}</span>}</p>
          {weatherLine && <p className="text-sm text-slate-600 mt-0.5 whitespace-nowrap" data-next-market-weather>{weatherLine}</p>}
          {market.holiday.name && <p className="text-xs text-slate-500 mt-0.5">{t('nextMarket.holiday', { name: market.holiday.name })}</p>}
        </div>
        {label && <span className={`text-xs font-bold border rounded-full px-2.5 py-1 whitespace-nowrap ${labelTone}`} data-next-market-label>{label}</span>}
        {f && !ok && f.atThisPlace === 0 && <span className="text-xs font-bold border rounded-full px-2.5 py-1 whitespace-nowrap bg-violet-50 text-violet-700 border-violet-200" data-next-market-first>{t('nextMarket.firstHere')}</span>}
      </div>
      <p className="text-sm text-slate-600 mt-2" data-next-market-preorders="">{tR('forecasts.preorders', { n: market.prep.orders })}</p>

      {ok && f ? (
        <>
          <div className="mt-2">
            <p className="text-2xl sm:text-3xl font-black text-slate-900" data-next-market-expect>
              {f.orders.low === f.orders.high ? t('nextMarket.expectAbout', { n: String(f.orders.expected) }) : t('nextMarket.expectRange', { low: String(f.orders.low), high: String(f.orders.high) })}
            </p>
            <p className="text-sm text-slate-600 mt-1">{based}</p>
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <div className="min-w-0">
              <p className={`${EYEBROW} mb-1.5`}>{tR('forecasts.prep')}</p>
              <ul className="divide-y divide-slate-100" data-next-market-dishes>
                {f.dishes.slice(0, PREP_TOP).map(d => (
                  <li key={d.key} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 break-words">{d.dish}</p>
                      <p className="text-xs text-slate-500">{t('nextMarket.dishOrdered', { n: String(prepByName.get(d.dish) ?? 0) })}{d.ranOutLastTime && <span className="ml-2 inline-block text-[11px] font-bold text-red-700 bg-red-50 border border-red-200 rounded-full px-2 py-0.5 align-middle" data-next-market-ran-out>{t('nextMarket.ranOut')}</span>}</p>
                    </div>
                    <span className="text-sm font-black text-slate-900 tabular-nums whitespace-nowrap shrink-0">{range(d.low, d.high, d.expected)}</span>
                  </li>
                ))}
              </ul>
              {fullLink}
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
              {/* reports-layout-1 §3d: the brief's own sentence (the panel's "No forecast yet" + "We need a few markets here first. …") */}
              <p className="text-lg font-black text-slate-900">{tR('forecasts.noForecastYet')}</p>
            </div>
          )}
          <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
            <div className="min-w-0">{orderedList}{market.prep.dishes.length > 0 && fullLink}</div>
            <div className="min-w-0 md:border-l md:border-slate-100 md:pl-4">{notesBlock}</div>
          </div>
          {weatherLine ? credit : <p className="text-xs text-slate-500 mt-3">{t('nextMarket.noWeather')}</p>}
        </>
      )}

      {full && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={tR('forecasts.prep')} onClick={() => setFull(false)} data-next-market-full-list="">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[85dvh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="px-4 pt-4 pb-2 border-b border-slate-100">
              <p className="text-xs font-bold uppercase tracking-wide text-orange-600">{tR('forecasts.prep')}</p>
              <p className="text-base font-bold text-slate-900 break-words">{title}</p>
            </div>
            <div className="overflow-y-auto px-4 py-2">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-xs text-slate-400">
                  <th className="font-medium py-1">{tR('forecasts.colDish')}</th>
                  <th className="font-medium py-1 text-right">{tR('forecasts.colOrdered')}</th>
                  {ok && <th className="font-medium py-1 text-right">{tR('forecasts.colExpected')}</th>}
                </tr></thead>
                <tbody>
                  {fullRows.map(r => (
                    <tr key={r.dish} className="border-t border-slate-100">
                      <td className="py-1.5 text-slate-800 break-words pr-2">{r.dish}</td>
                      <td className="py-1.5 text-right tabular-nums text-slate-600">{r.ordered}</td>
                      {ok && <td className="py-1.5 text-right tabular-nums font-bold text-slate-900 whitespace-nowrap">{r.expected}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-4 py-3 border-t border-slate-100 flex gap-2 justify-end">
              <button type="button" onClick={() => setFull(false)} className="text-sm font-semibold text-slate-600 rounded-lg px-3 py-2 hover:bg-slate-100">{tR('forecasts.close')}</button>
              <button type="button" onClick={printFull} className="text-sm font-semibold bg-slate-900 text-white rounded-lg px-4 py-2" data-next-market-print="">{tR('forecasts.print')}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
