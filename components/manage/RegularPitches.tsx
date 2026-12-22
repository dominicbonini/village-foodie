'use client'
// components/manage/RegularPitches.tsx — repeat-events (22 December 2026, docs/repeat-events-build-report.md). EVERY SCREEN A REGULAR PITCH HAS.
// The spec: ~/Downloads/repeat-events-spec.md (screens 1–5); the approved defaults: docs/repeat-events-report.md §3.
//   • `RepeatSection`        — screen 1, the "Repeat this event" part of Add event (new events only, never a private one);
//   • `PitchTag`             — screen 2, the Events list's "Regular pitch · Tue and Thu" and "Changed for this date" tags;
//   • `RegularPitchesPanel`  — screen 3, the Regular pitches pill: one card per pitch, Edit future dates, Stop future dates (screen 5),
//                              skipped dates with "Add this date back";
//   • `PitchScopeQuestion`   — screen 4, "Only this date" / "This date and future dates" when a pitch date's times, place or van change;
//   • `PitchNotice`          — screen 4, what happened after a future-dates change.
// 🔴 THE SAME CONTROLS AS THE REST OF MANAGE (Btn, Toggle, Select from ./primitives), and every word from messages `regularPitches`.
// ⛔ Never the word "series": an operator has "a regular pitch" and its "dates".
// ⚠️ NO FETCH IN HERE. Every call goes through the page's `api` (the one Manage function, with the native app's auth header on it).
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Btn, Toggle, Select } from './primitives'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/regularPitches'
import { formatYmd, formatTime, type TimeSettings } from '@/lib/time-utils'
import { pitchDates, isoWeekday, addDays, TOP_UP_DAYS, type PitchRule } from '@/lib/regular-pitches/dates'
import { pitchLabel, pitchSummary, weekdayName, type LabelT } from '@/lib/regular-pitches/label'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the page's `api` returns each action's own JSON
type ApiFn = (action: string, extra?: Record<string, unknown>) => Promise<any>
type ToastFn = (msg: string, kind?: 'success' | 'error') => void
const INPUT = 'w-full border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white'
const LABEL = 'block text-xs font-bold text-slate-600 mb-1'
const SPACINGS = [5, 10, 15, 20, 30, 45, 60]
export const SHOW_WEEKS_DAYS = 28   // screen 2: the Events list shows the next 4 weeks, then "Show later dates"

/** The repeat choice: every 1–4 weeks, or monthly on the 1st–4th / last weekday of the first date. */
export type RepeatMode = 'w1' | 'w2' | 'w3' | 'w4' | 'm1' | 'm2' | 'm3' | 'm4' | 'mlast'
export interface RepeatState {
  on: boolean
  mode: RepeatMode
  days: number[]
  until: 'none' | 'date'
  endDate: string
  skips: string[]
  /** null = the deals that are on for new events (the truck's own default), else exactly these. */
  dealIds: string[] | null
  spacing: number | null
}
export const blankRepeat = (): RepeatState => ({ on: false, mode: 'w1', days: [], until: 'none', endDate: '', skips: [], dealIds: null, spacing: null })

/** The rule the server is sent, from the screen's state and the form's first date. */
export function repeatRuleOf(r: RepeatState, firstDate: string): PitchRule {
  const monthly = r.mode.startsWith('m')
  return {
    first_date: firstDate,
    repeat_kind: monthly ? 'monthly' : 'weekly',
    interval_weeks: monthly ? 1 : Number(r.mode.slice(1)),
    days: monthly ? [] : (r.days.length ? r.days : (firstDate ? [isoWeekday(firstDate)] : [])),
    monthly_nth: monthly ? (r.mode === 'mlast' ? -1 : Number(r.mode.slice(1))) : null,
    monthly_weekday: monthly && firstDate ? isoWeekday(firstDate) : null,
    end_date: r.until === 'date' && r.endDate ? r.endDate : null,
    skip_dates: r.skips,
  }
}

/** The body `create_pitch` needs beyond the event form's own fields. */
export function repeatPayload(r: RepeatState, firstDate: string): Record<string, unknown> {
  const rule = repeatRuleOf(r, firstDate)
  return {
    first_date: firstDate, repeat_kind: rule.repeat_kind, interval_weeks: rule.interval_weeks, days: rule.days,
    monthly_nth: rule.monthly_nth, monthly_weekday: rule.monthly_weekday, end_date: rule.end_date, skip_dates: rule.skip_dates,
    deal_bundle_ids: r.dealIds, collection_interval_mins: r.spacing,
  }
}

const dayDate = (ymd: string, ts: TimeSettings) => formatYmd(ymd, ts, { weekday: 'short', day: 'numeric', month: 'short' })

function Chip({ label, onRemove, removeLabel }: { label: string; onRemove: () => void; removeLabel: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
      {label}
      <button type="button" onClick={onRemove} aria-label={removeLabel} className="text-slate-400 hover:text-red-500 leading-none">×</button>
    </span>
  )
}

/** The deals and spacing choices — the part of "Each date starts with these settings" the event form does not already have. */
function DefaultsFields({ bundles, dealIds, onDeals, spacing, onSpacing }: {
  bundles: { id: string; name: string; apply_to_new_events?: boolean | null }[]
  dealIds: string[] | null; onDeals: (ids: string[]) => void
  spacing: number | null; onSpacing: (n: number | null) => void
}) {
  const t = useT('regularPitches') as unknown as LabelT
  const chosen = dealIds ?? bundles.filter(b => b.apply_to_new_events).map(b => b.id)
  return (
    <>
      <div>
        <p className={LABEL}>{t('repeat.deals')}</p>
        {bundles.length === 0
          ? <p className="text-xs text-slate-400">{t('repeat.noDeals')}</p>
          : (
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {bundles.map(b => (
                <label key={b.id} className="inline-flex items-center gap-1.5 text-sm text-slate-700">
                  <input type="checkbox" className="accent-orange-500" checked={chosen.includes(b.id)}
                    onChange={e => onDeals(e.target.checked ? [...chosen, b.id] : chosen.filter(x => x !== b.id))} />
                  {b.name}
                </label>
              ))}
            </div>
          )}
      </div>
      <div>
        <p className={LABEL}>{t('repeat.spacing')}</p>
        <Select ariaLabel={t('repeat.spacing')} className="w-full" value={spacing == null ? '' : String(spacing)}
          onChange={v => onSpacing(v ? Number(v) : null)}
          options={[{ value: '', label: t('repeat.spacingUsual') }, ...SPACINGS.map(n => ({ value: String(n), label: t('repeat.spacingMins', { n }) }))]} />
      </div>
    </>
  )
}

/** Screen 1 — the Repeat part of Add event. The page owns the state and the save; this draws it. */
export function RepeatSection({ value, onChange, firstDate, today, ts, bundles, clash, onSkipClashes }: {
  value: RepeatState
  onChange: (next: RepeatState) => void
  firstDate: string
  today: string
  ts: TimeSettings
  bundles: { id: string; name: string; apply_to_new_events?: boolean | null }[]
  /** The server's refusal when a date clashes with the same van, and the dates that do. */
  clash: { message: string; dates: string[] } | null
  onSkipClashes: () => void
}) {
  const t = useT('regularPitches') as unknown as LabelT
  const [pickSkip, setPickSkip] = useState(false)
  const set = (p: Partial<RepeatState>) => onChange({ ...value, ...p })
  const weekly = value.mode.startsWith('w')
  const firstWd = firstDate ? isoWeekday(firstDate) : null
  const rule = repeatRuleOf(value, firstDate)
  const horizon = rule.end_date ?? addDays([today, firstDate].sort().pop() || today, TOP_UP_DAYS)
  const from = [today, firstDate].sort().pop() || today
  const dates = firstDate ? pitchDates({ ...rule, skip_dates: [] }, from, horizon) : []   // a year at most: cheap on every render
  const kept = dates.filter(d => !value.skips.includes(d))
  const dayName = firstWd ? weekdayName(firstWd, ts.locale, 'long') : ''

  const modeOptions = [
    { value: 'w1', label: t('repeat.every1') },
    ...[2, 3, 4].map(n => ({ value: `w${n}`, label: t('repeat.everyN', { n }) })),
    ...(firstWd ? (['m1', 'm2', 'm3', 'm4', 'mlast'] as const).map(m => ({ value: m, label: t('repeat.monthly', { nth: m === 'mlast' ? 'last' : ['first', 'second', 'third', 'fourth'][Number(m.slice(1)) - 1], day: dayName }) })) : []),
  ]
  /* The first date's weekday is chosen when the switch goes on, and follows the date while it is the only day chosen. */
  useEffect(() => {
    if (!value.on || !firstWd || value.days.length > 1 || value.days[0] === firstWd) return
    set({ days: [firstWd] })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value.on, firstWd])
  const chooseMode = (m: RepeatMode) => set({ mode: m, skips: [] })
  const summary = firstDate ? pitchSummary(rule, ts.locale, t) : ''

  return (
    <div className="sm:col-span-2 max-md:order-4 rounded-xl border border-slate-200 px-3 py-2.5" data-repeat-section>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-800">{t('repeat.switch')}</p>
          <p className="text-xs text-slate-500 mt-0.5">{t('repeat.helper')}</p>
        </div>
        <Toggle on={value.on} ariaLabel={t('repeat.switch')} onToggle={() => {
          const on = !value.on
          set({ on, days: on && firstWd ? [firstWd] : value.days })
        }} />
      </div>
      {value.on && (
        <div className="mt-3 space-y-3" data-repeat-body>
          <div>
            <p className={LABEL}>{t('repeat.repeatLabel')}</p>
            <Select ariaLabel={t('repeat.repeatLabel')} className="w-full" value={value.mode} onChange={v => chooseMode(v as RepeatMode)} options={modeOptions} />
            {!firstWd && <p className="text-xs text-slate-400 mt-1">{t('repeat.pickDateFirst')}</p>}
          </div>
          {weekly && (
            <div>
              <p className={LABEL}>{t('repeat.daysLabel')}</p>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('repeat.daysLabel')}>
                {[1, 2, 3, 4, 5, 6, 7].map(d => {
                  const on = rule.days.includes(d)
                  return (
                    <button key={d} type="button" aria-pressed={on}
                      onClick={() => { const next = on ? rule.days.filter(x => x !== d) : [...rule.days, d].sort(); if (next.length) set({ days: next, skips: [] }) }}
                      className={`min-w-[3rem] rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-colors ${on ? 'border-orange-500 bg-orange-500 text-white' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                      {weekdayName(d, ts.locale, 'short')}
                    </button>
                  )
                })}
              </div>
              <p className="text-xs text-slate-400 mt-1">{t('repeat.hoursHelper')}</p>
            </div>
          )}
          <div>
            <p className={LABEL}>{t('repeat.untilLabel')}</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="inline-flex items-center gap-1.5 text-sm text-slate-700">
                <input type="radio" className="accent-orange-500" checked={value.until === 'date'} onChange={() => set({ until: 'date' })} />{t('repeat.untilDate')}
              </label>
              {value.until === 'date' && (
                <input type="date" aria-label={t('repeat.untilDate')} value={value.endDate} min={firstDate || today}
                  onChange={e => set({ endDate: e.target.value, skips: value.skips.filter(s => s <= e.target.value) })} className={`${INPUT} w-auto`} />
              )}
              <label className="inline-flex items-center gap-1.5 text-sm text-slate-700">
                <input type="radio" className="accent-orange-500" checked={value.until === 'none'} onChange={() => set({ until: 'none' })} />{t('repeat.noEnd')}
              </label>
            </div>
            {value.until === 'none' && <p className="text-xs text-slate-400 mt-1">{t('repeat.noEndHelper')}</p>}
          </div>
          <div>
            {value.skips.length > 0 && (
              <div className="mb-2">
                <p className={LABEL}>{t('repeat.skippedLabel')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {value.skips.map(s => <Chip key={s} label={dayDate(s, ts)} removeLabel={t('repeat.removeSkip', { date: dayDate(s, ts) })} onRemove={() => set({ skips: value.skips.filter(x => x !== s) })} />)}
                </div>
              </div>
            )}
            {pickSkip && kept.length > 0 ? (
              <Select ariaLabel={t('repeat.skipPick')} className="w-full" value=""
                onChange={v => { if (v) set({ skips: [...value.skips, v].sort() }); setPickSkip(false) }}
                options={[{ value: '', label: t('repeat.skipPick') }, ...kept.map(d => ({ value: d, label: dayDate(d, ts) }))]} />
            ) : (
              <button type="button" disabled={kept.length === 0} onClick={() => setPickSkip(true)} className="text-sm font-semibold text-orange-600 hover:underline disabled:opacity-40">{t('repeat.addSkip')}</button>
            )}
          </div>
          {firstDate && (
            <div className="rounded-lg bg-slate-50 px-3 py-2" data-repeat-preview>
              <p className="text-sm font-semibold text-slate-800">
                {rule.end_date ? t('repeat.previewCount', { summary, count: kept.length }) : summary}
              </p>
              {kept.length === 0
                ? <p className="text-xs text-red-600 mt-0.5">{t('repeat.noDates')}</p>
                : (
                  <p className="text-xs text-slate-600 mt-0.5">
                    {(rule.end_date && kept.length > 4 ? [...kept.slice(0, 3).map(d => dayDate(d, ts)), '…', dayDate(kept[kept.length - 1], ts)]
                      : rule.end_date ? kept.map(d => dayDate(d, ts))
                      : [...kept.slice(0, 3).map(d => dayDate(d, ts)), '…']).join(' · ')}
                  </p>
                )}
              <p className="text-xs text-slate-400 mt-1">{t('repeat.anyDate')}</p>
            </div>
          )}
          {clash && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2" data-repeat-clash>
              <p className="text-sm text-red-700">{clash.message}</p>
              {clash.dates.length > 0 && (
                <button type="button" onClick={onSkipClashes} className="mt-1.5 text-xs font-semibold px-3 py-1.5 bg-white border border-red-300 text-red-700 rounded-lg hover:bg-red-100">
                  {t('repeat.skipClashes', { count: clash.dates.length })}
                </button>
              )}
            </div>
          )}
          <div className="rounded-lg border border-slate-200 px-3 py-2.5 space-y-3" data-repeat-defaults>
            <div>
              <p className="text-sm font-semibold text-slate-800">{t('repeat.box')}</p>
              <p className="text-xs text-slate-500 mt-0.5">{t('repeat.boxAbove')}</p>
            </div>
            <DefaultsFields bundles={bundles} dealIds={value.dealIds} onDeals={ids => set({ dealIds: ids })} spacing={value.spacing} onSpacing={n => set({ spacing: n })} />
          </div>
        </div>
      )}
    </div>
  )
}

/** The rule fields of a pitch as `list_pitches` returns them. */
export interface PitchListRow extends PitchRule {
  id: string; venue_name: string; town: string | null; postcode: string | null; address: string | null; region: string | null; suburb: string | null
  van_id: string | null; start_time: string; end_time: string; event_type_id: string | null; deal_bundle_ids: string[] | null
  collection_interval_mins: number | null; delivery_off: boolean; notes: string | null; truck_place_id: string | null
  next: { id: string; date: string; start_time: string | null; end_time: string | null } | null
  upcoming: number; skipped: string[]; stopped: boolean; ended_on: string | null
  /** website-content-v3: stopped, with a later date that has orders still to come (lib/regular-pitches/server.ts listPitches). */
  halted?: boolean
}

/** Screen 2 — the tags on an Events list card. */
export function PitchTag({ pitch, changed, ts }: { pitch: Pick<PitchRule, 'repeat_kind' | 'interval_weeks' | 'days' | 'monthly_nth' | 'monthly_weekday'> | null; changed: boolean; ts: TimeSettings }) {
  const t = useT('regularPitches') as unknown as LabelT
  return (
    <>
      {pitch && (
        <span className="inline-flex shrink-0 items-center rounded-full border border-orange-200 bg-orange-50 px-1.5 py-px text-[10px] font-bold text-orange-700" data-pitch-tag>
          {pitchLabel(pitch, ts.locale, t)}
        </span>
      )}
      {changed && (
        <span className="inline-flex shrink-0 items-center rounded-full border border-slate-300 bg-slate-50 px-1.5 py-px text-[10px] font-bold text-slate-600" data-changed-tag>
          {t('list.changed')}
        </span>
      )}
    </>
  )
}

/** The scraper's flag on a pitch date: the website shows another time. Shown, never written over. */
export function WebsiteTimeLine({ time, onDismiss }: { time: string; onDismiss: () => void }) {
  const t = useT('regularPitches') as unknown as LabelT
  return (
    <p className="mt-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 flex items-center justify-between gap-2" data-website-time>
      <span>{t('list.websiteTime', { time })}</span>
      <button type="button" onClick={onDismiss} className="font-semibold underline hover:no-underline">{t('list.dismiss')}</button>
    </p>
  )
}

function Modal({ title, children, footer, onClose, wide = false }: { title: string; children: ReactNode; footer: ReactNode; onClose: () => void; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4" onClick={e => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`bg-white rounded-2xl w-full shadow-2xl max-h-[90vh] flex flex-col ${wide ? 'max-w-lg' : 'max-w-md'}`}>
        <div className="px-5 pt-5 pb-3 flex items-start justify-between gap-3">
          <h3 className="font-black text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} aria-label="×" className="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
        </div>
        <div className="px-5 pb-4 overflow-y-auto overscroll-contain space-y-3">{children}</div>
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end gap-2">{footer}</div>
      </div>
    </div>
  )
}

/** Screen 4 — the question when a pitch date's times, place or van change. */
export function PitchScopeQuestion({ label, onChoose, onBack, saving }: { label: string; onChoose: (scope: 'date' | 'future') => void; onBack: () => void; saving: boolean }) {
  const t = useT('regularPitches') as unknown as LabelT
  return (
    <Modal title={t('scope.title')} onClose={onBack} footer={<Btn label={t('scope.back')} colour="slate" onClick={onBack} />}>
      <p className="text-sm text-slate-600">{t('scope.body', { label })}</p>
      <div className="space-y-2" data-pitch-scope>
        <button type="button" disabled={saving} onClick={() => onChoose('date')} className="w-full text-left rounded-xl border border-slate-200 px-3 py-2.5 hover:border-orange-400 hover:bg-orange-50 disabled:opacity-50">
          <p className="text-sm font-bold text-slate-900">{t('scope.onlyThis')}</p>
          <p className="text-xs text-slate-500 mt-0.5">{t('scope.onlyThisHelp')}</p>
        </button>
        <button type="button" disabled={saving} onClick={() => onChoose('future')} className="w-full text-left rounded-xl border border-slate-200 px-3 py-2.5 hover:border-orange-400 hover:bg-orange-50 disabled:opacity-50">
          <p className="text-sm font-bold text-slate-900">{t('scope.thisAndFuture')}</p>
          <p className="text-xs text-slate-500 mt-0.5">{t('scope.thisAndFutureHelp')}</p>
        </button>
      </div>
    </Modal>
  )
}

export interface PitchNoticeData { updated: number; withOrders: { id: string; date: string; orders: number }[]; keptOwn: number }

/** Screen 4 — after a future-dates change: how many dates moved, which kept their settings because they have orders, how many kept their own. */
export function PitchNotice({ notice, ts, onOpen, onClose }: { notice: PitchNoticeData; ts: TimeSettings; onOpen: (eventId: string) => void; onClose: () => void }) {
  const t = useT('regularPitches') as unknown as LabelT
  return (
    <Modal title={t('notice.title')} onClose={onClose} footer={<Btn label={t('notice.close')} onClick={onClose} />}>
      <div data-pitch-notice className="space-y-2">
        <p className="text-sm font-semibold text-slate-800">{t('notice.updated', { count: notice.updated })}</p>
        {notice.withOrders.length > 0 && (
          <div>
            <p className="text-sm text-slate-600">{t('notice.withOrders', { count: notice.withOrders.length })}</p>
            <ul className="mt-1 space-y-1">
              {notice.withOrders.map(w => (
                <li key={w.id} className="flex items-center justify-between gap-2 text-sm text-slate-700">
                  <span>{t('notice.orders', { date: dayDate(w.date, ts), count: w.orders })}</span>
                  <button type="button" onClick={() => onOpen(w.id)} className="text-xs font-semibold text-orange-600 hover:underline">{t('notice.open')}</button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {notice.keptOwn > 0 && <p className="text-sm text-slate-600">{t('notice.keptOwn', { count: notice.keptOwn })}</p>}
      </div>
    </Modal>
  )
}

export interface PitchPanelProps {
  api: ApiFn
  ts: TimeSettings
  today: string
  vans: { id: string; name: string }[]
  bundles: { id: string; name: string; apply_to_new_events?: boolean | null }[]
  /** The truck's custom event types (empty when its plan has none — then the pitch's type is not offered). */
  typeChoices: { id: string; name: string }[]
  deliveryShown: boolean
  /** The pitch's upcoming dates as the Events list holds them (for "the last date to keep"). */
  datesOf: (pitchId: string) => { id: string; event_date: string }[]
  /** The page's time control (Add event's own hour + minute selects). */
  timeField: (value: string, onChange: (v: string) => void, label: string, notSameAs?: string) => ReactNode
  /** The truck's own words for the town and postal-code boxes (its address format: "Town"/"Postcode", "City"/"ZIP code"…). */
  placeLabels: { town: string; postcode: string }
  /** Geocode a changed place, as Add event does. */
  geocode: (place: { venue_name: string; town: string; postcode: string }) => Promise<{ lat: number | null; lng: number | null }>
  showToast: ToastFn
  onOpenEvent: (eventId: string) => void
  /** Reload the Events list (dates were made, moved or removed) and the pill's count. */
  onChanged: () => void
  pitches: PitchListRow[] | null
  reload: () => Promise<void>
}

/** Screen 3 — the Regular pitches pill. */
export function RegularPitchesPanel(props: PitchPanelProps) {
  const { api, ts, vans, typeChoices, showToast, pitches, reload } = props
  const t = useT('regularPitches') as unknown as LabelT
  const [editing, setEditing] = useState<PitchListRow | null>(null)
  const [stopping, setStopping] = useState<PitchListRow | null>(null)
  const [notice, setNotice] = useState<PitchNoticeData | null>(null)
  const [openSkips, setOpenSkips] = useState<Record<string, boolean>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const addBack = async (p: PitchListRow, date: string) => {
    setBusy(`${p.id}:${date}`)
    try {
      await api('add_pitch_date_back', { pitch_id: p.id, date })
      showToast(t('panel.addedBack', { date: dayDate(date, ts) }))
      await reload(); props.onChanged()
    } catch (e: unknown) { showToast(e instanceof Error ? e.message : String(e), 'error') }
    finally { setBusy(null) }
  }

  // website-content-v3: one pitch's card (the active list and the folded "Ended (n)" section draw the same card).
  const card = (p: PitchListRow) => {
    const vanName = vans.length > 1 && p.van_id ? vans.find(v => v.id === p.van_id)?.name ?? '' : ''
    const typeName = p.event_type_id ? typeChoices.find(x => x.id === p.event_type_id)?.name ?? '' : ''
    return (
      <div key={p.id} className={`bg-white border border-slate-200 rounded-2xl px-4 py-3 ${p.stopped ? 'opacity-60' : ''}`} data-pitch-card data-ended={p.stopped ? '' : undefined}>
        <div className="flex items-start justify-between gap-3 max-sm:flex-col">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">{p.venue_name}</p>
            {(p.town || p.postcode) && <p className="text-xs text-slate-500 mt-0.5">{[p.town, p.postcode].filter(Boolean).join(' ')}</p>}
            <p className="text-sm font-semibold text-slate-700 mt-1">
              {pitchSummary(p, ts.locale, t)} · {formatTime(p.start_time, ts)}–{formatTime(p.end_time, ts)}{vanName ? ` · ${vanName}` : ''}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {[typeName || (typeChoices.length ? t('panel.standard') : ''),
                p.stopped ? t('panel.ended', { date: dayDate(p.ended_on ?? p.end_date!, ts) }) : p.halted ? t('panel.stopped') : p.end_date ? t('panel.until', { date: dayDate(p.end_date, ts) }) : t('panel.noEnd')]
                .filter(Boolean).join(' · ')}
            </p>
            {!p.stopped && <p className="text-xs font-semibold text-slate-700 mt-0.5">
              {p.next ? t('panel.next', { date: dayDate(p.next.date, ts), time: p.next.start_time ? formatTime(p.next.start_time, ts) : '' }) : t('panel.noNext')}
            </p>}
          </div>
          {!p.stopped && !p.halted && (
            <div className="flex gap-2 flex-shrink-0">
              <button type="button" onClick={() => setEditing(p)} className="text-xs font-semibold text-slate-600 border border-slate-200 bg-white rounded-lg px-2.5 py-1.5 hover:bg-slate-50">{t('panel.editFuture')}</button>
              <button type="button" onClick={() => setStopping(p)} className="text-xs font-semibold text-red-600 border border-red-200 bg-white rounded-lg px-2.5 py-1.5 hover:bg-red-50">{t('panel.stopFuture')}</button>
            </div>
          )}
        </div>
        {p.skipped.length > 0 && (
          <div className="mt-2 border-t border-slate-100 pt-2">
            <button type="button" onClick={() => setOpenSkips(m => ({ ...m, [p.id]: !m[p.id] }))} className="flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-700">
              <span className={`inline-block transition-transform ${openSkips[p.id] ? 'rotate-90' : ''}`}>▶</span>{t('panel.skipped', { count: p.skipped.length })}
            </button>
            {openSkips[p.id] && (
              <ul className="mt-1.5 space-y-1" data-skipped-list>
                {p.skipped.map(d => (
                  <li key={d} className="flex items-center justify-between gap-2 text-sm text-slate-700">
                    <span>{dayDate(d, ts)}</span>
                    <button type="button" disabled={busy === `${p.id}:${d}`} onClick={() => void addBack(p, d)} className="text-xs font-semibold text-orange-600 hover:underline disabled:opacity-50">{t('panel.addBack')}</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    )
  }
  if (pitches === null) return <div className="py-12 text-center text-sm text-slate-400">…</div>
  return (
    <div className="space-y-4" data-pitches-panel>
      <div>
        <h2 className="font-black text-slate-900 text-lg">{t('panel.title')}</h2>
        <p className="text-slate-500 text-sm">{t('panel.intro')}</p>
      </div>
      {pitches.length === 0 && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center">
          <p className="text-sm text-slate-500">{t('panel.empty')}</p>
        </div>
      )}
      {/* website-content-v3 (22 December 2026; Open items 112): active pitches first; the ended ones folded into "Ended (n)" at the bottom. */}
      {pitches.filter(p => !p.stopped).map(card)}
      {pitches.some(p => p.stopped) && (
        <details className="group" data-ended-section>
          <summary className="flex items-center gap-1.5 cursor-pointer list-none text-sm font-bold text-slate-500 hover:text-slate-700 [&::-webkit-details-marker]:hidden">
            <span className="inline-block transition-transform group-open:rotate-90">▶</span>{t('panel.endedSection', { count: pitches.filter(p => p.stopped).length })}
          </summary>
          <div className="space-y-4 mt-3">{pitches.filter(p => p.stopped).map(card)}</div>
        </details>
      )}
      {editing && <EditFutureModal {...props} pitch={editing} onClose={() => setEditing(null)} onSaved={n => { setEditing(null); setNotice(n) }} />}
      {stopping && <StopModal {...props} pitch={stopping} onClose={() => setStopping(null)} />}
      {notice && <PitchNotice notice={notice} ts={ts} onOpen={id => { setNotice(null); props.onOpenEvent(id) }} onClose={() => setNotice(null)} />}
    </div>
  )
}

/** "Edit future dates" — the pitch's times, place, van and the settings each date starts with. Dates after today only. */
function EditFutureModal({ api, pitch, vans, bundles, typeChoices, deliveryShown, timeField, placeLabels, geocode, showToast, reload, onChanged, onClose, onSaved }: PitchPanelProps & { pitch: PitchListRow; onClose: () => void; onSaved: (n: PitchNoticeData) => void }) {
  const t = useT('regularPitches') as unknown as LabelT
  const [f, setF] = useState({
    start_time: pitch.start_time.slice(0, 5), end_time: pitch.end_time.slice(0, 5), van_id: pitch.van_id ?? '',
    venue_name: pitch.venue_name, town: pitch.town ?? '', postcode: pitch.postcode ?? '',
    event_type_id: pitch.event_type_id ?? '', dealIds: pitch.deal_bundle_ids, spacing: pitch.collection_interval_mins,
    delivery_off: pitch.delivery_off, notes: pitch.notes ?? '',
  })
  const [saving, setSaving] = useState(false)
  const set = (p: Partial<typeof f>) => setF(x => ({ ...x, ...p }))
  const save = async () => {
    setSaving(true)
    try {
      const body: Record<string, unknown> = { pitch_id: pitch.id }
      if (f.start_time !== pitch.start_time.slice(0, 5) || f.end_time !== pitch.end_time.slice(0, 5)) { body.start_time = f.start_time; body.end_time = f.end_time }
      if ((f.van_id || null) !== (pitch.van_id ?? null)) body.van_id = f.van_id || null
      if (f.venue_name !== pitch.venue_name || f.town !== (pitch.town ?? '') || f.postcode !== (pitch.postcode ?? '')) {
        const g = await geocode({ venue_name: f.venue_name, town: f.town, postcode: f.postcode })
        Object.assign(body, { venue_name: f.venue_name, town: f.town, postcode: f.postcode, address: pitch.address, truck_place_id: null, latitude: g.lat, longitude: g.lng })
      }
      if ((f.event_type_id || null) !== (pitch.event_type_id ?? null)) body.event_type_id = f.event_type_id || null
      if (JSON.stringify(f.dealIds) !== JSON.stringify(pitch.deal_bundle_ids)) body.deal_bundle_ids = f.dealIds
      if (f.spacing !== pitch.collection_interval_mins) body.collection_interval_mins = f.spacing
      if (f.delivery_off !== pitch.delivery_off) body.delivery_off = f.delivery_off
      if (f.notes !== (pitch.notes ?? '')) body.notes = f.notes
      const r = await api('update_pitch', body)
      await reload(); onChanged()
      onSaved(r.notice as PitchNoticeData)
    } catch (e: unknown) { showToast(e instanceof Error ? e.message : String(e), 'error') }
    finally { setSaving(false) }
  }
  return (
    <Modal wide title={t('edit.title')} onClose={onClose} footer={<>
      <Btn label={t('edit.cancel')} colour="slate" onClick={onClose} />
      <Btn label={saving ? t('edit.saving') : t('edit.save')} loading={saving} disabled={!f.venue_name.trim() || !f.start_time || !f.end_time || f.start_time === f.end_time} onClick={() => void save()} />
    </>}>
      <p className="text-sm text-slate-600" data-edit-future>{t('edit.intro')}</p>
      <div className="grid grid-cols-2 gap-2">
        <div><p className={LABEL}>{t('edit.start')}</p>{timeField(f.start_time, v => set({ start_time: v }), t('edit.start'))}</div>
        <div><p className={LABEL}>{t('edit.end')}</p>{timeField(f.end_time, v => set({ end_time: v }), t('edit.end'), f.start_time)}</div>
      </div>
      {vans.length > 1 && (
        <div><p className={LABEL}>{t('edit.van')}</p>
          <Select ariaLabel={t('edit.van')} className="w-full" value={f.van_id} onChange={v => set({ van_id: v })} options={vans.map(v => ({ value: v.id, label: v.name }))} /></div>
      )}
      <div><p className={LABEL}>{t('edit.venue')}</p><input className={INPUT} value={f.venue_name} maxLength={200} onChange={e => set({ venue_name: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><p className={LABEL}>{placeLabels.town}</p><input className={INPUT} value={f.town} onChange={e => set({ town: e.target.value })} /></div>
        <div><p className={LABEL}>{placeLabels.postcode}</p><input className={INPUT} value={f.postcode} onChange={e => set({ postcode: e.target.value })} /></div>
      </div>
      <div className="rounded-lg border border-slate-200 px-3 py-2.5 space-y-3">
        <p className="text-sm font-semibold text-slate-800">{t('repeat.box')}</p>
        {typeChoices.length > 0 && (
          <div><p className={LABEL}>{t('edit.type')}</p>
            <Select ariaLabel={t('edit.type')} className="w-full" value={f.event_type_id} onChange={v => set({ event_type_id: v })}
              options={[{ value: '', label: t('panel.standard') }, ...typeChoices.map(x => ({ value: x.id, label: x.name }))]} /></div>
        )}
        <DefaultsFields bundles={bundles} dealIds={f.dealIds} onDeals={ids => set({ dealIds: ids })} spacing={f.spacing} onSpacing={n => set({ spacing: n })} />
        {deliveryShown && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-700">{t('edit.delivery')}</p>
            <Toggle on={!f.delivery_off} ariaLabel={t('edit.delivery')} onToggle={() => set({ delivery_off: !f.delivery_off })} />
          </div>
        )}
        <div><p className={LABEL}>{t('edit.notes')}</p>
          <textarea rows={2} value={f.notes} onChange={e => set({ notes: e.target.value })} className={`${INPUT} resize-none`} /></div>
      </div>
    </Modal>
  )
}

/** Screen 5 — "Stop future dates": choose the last date to keep. Dates with orders stay, and say so. */
function StopModal({ api, pitch, ts, today, datesOf, showToast, reload, onChanged, onClose }: PitchPanelProps & { pitch: PitchListRow; onClose: () => void }) {
  const t = useT('regularPitches') as unknown as LabelT
  const dates = datesOf(pitch.id).map(d => d.event_date).filter(d => d >= today).sort()
  const [last, setLast] = useState(today)
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState<{ removed: number; kept: { id: string; date: string; orders: number }[] } | null>(null)
  const stop = async () => {
    setSaving(true)
    try {
      const r = await api('stop_pitch', { pitch_id: pitch.id, last_date: last })
      setResult(r)
      await reload(); onChanged()
    } catch (e: unknown) { showToast(e instanceof Error ? e.message : String(e), 'error') }
    finally { setSaving(false) }
  }
  return (
    <Modal title={t('stop.title')} onClose={onClose} footer={result
      ? <Btn label={t('notice.close')} onClick={onClose} />
      : <>
          <Btn label={t('edit.cancel')} colour="slate" onClick={onClose} />
          <Btn label={saving ? t('stop.stopping') : t('stop.confirm')} colour="red" loading={saving} onClick={() => void stop()} />
        </>}>
      {!result ? (
        <div className="space-y-3" data-stop-pitch>
          <p className="text-sm text-slate-600">{t('stop.body')}</p>
          <div><p className={LABEL}>{t('stop.lastKeep')}</p>
            <Select ariaLabel={t('stop.lastKeep')} className="w-full" value={last} onChange={setLast}
              options={[{ value: today, label: t('stop.none') }, ...dates.filter(d => d > today).map(d => ({ value: d, label: dayDate(d, ts) }))]} /></div>
          <p className="text-xs text-slate-500">{t('stop.ordersStay')}</p>
        </div>
      ) : (
        <div className="space-y-2" data-stop-result>
          <p className="text-sm font-semibold text-slate-800">{t('stop.done', { count: result.removed })}</p>
          {result.kept.map(k => <p key={k.id} className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">{t('stop.kept', { date: dayDate(k.date, ts), count: k.orders })}</p>)}
        </div>
      )}
    </Modal>
  )
}

/** The pill's data: the truck's pitches, read once when Schedule opens and after every change. */
export function usePitches(api: ApiFn, active: boolean) {
  const [pitches, setPitches] = useState<PitchListRow[] | null>(null)
  const reload = useCallback(async () => {
    try { const r = await api('list_pitches'); setPitches((r.pitches ?? []) as PitchListRow[]) }
    catch { setPitches(p => p ?? []) }
  }, [api])
  useEffect(() => {
    if (!active) return
    let gone = false
    api('list_pitches').then(r => { if (!gone) setPitches((r.pitches ?? []) as PitchListRow[]) }).catch(() => { if (!gone) setPitches(p => p ?? []) })
    return () => { gone = true }
  }, [active, api])
  return { pitches, reload }
}
