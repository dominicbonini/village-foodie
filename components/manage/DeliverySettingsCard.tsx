'use client'
// components/manage/DeliverySettingsCard.tsx — delivery-1 (15 December 2026, docs/delivery-1-report.md): Manage › Settings › Delivery.
// Shown only where the truck's country offers delivery (country_settings.delivery_available — the page decides). Every row is a
// trucks column, saved through `update_truck` when its box loses focus (the switch and the select save at once):
//   delivery_on · delivery_radius_m (typed in the country's unit, stored in metres) · delivery_fee_minor · delivery_free_from_minor
//   · delivery_min_order_minor · delivery_mins · delivery_max_per_30. Money is typed in major units and stored in minor units.
// delivery-7: + delivery_phone_fee_minor — "Different charge for phone orders?" (a switch; on starts at 0, off saves NULL = as online).
// States: the plan has no 'delivery' → the one upgrade prompt (PlanPrompt) in place of the rows (a switch left ON can still be
// turned off); card payments not ready → the warning and "Set up card payments" (the switch is still allowed — phone orders);
// turning OFF with delivery orders still open → "You have {n} delivery orders still open. Turn off anyway?".
// Nothing here names a plan, a country or a truck.
import { useEffect, useState } from 'react'
import { Card, Toggle } from './primitives'
import { PlanPrompt } from '@/components/PlanPrompt'
import { useCountrySettings } from '@/components/CountrySettingsProvider'
import { useFeatures, type TruckFeatureContext } from '@/lib/useFeatures'
import { moneyFormatOf } from '@/lib/country-settings-types'
import { currencySymbol, editableMinor, toMinorUnits } from '@/lib/money-format'
import { metresToUnit, radiusToMetres, type DistanceUnit } from '@/lib/delivery/rules'
import { SUBCARD_HEADING } from '@/lib/ui-tokens'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/delivery'

export interface DeliveryTruckCols extends TruckFeatureContext {
  delivery_on?: boolean | null
  delivery_radius_m?: number | null
  delivery_fee_minor?: number | null
  delivery_free_from_minor?: number | null
  delivery_min_order_minor?: number | null
  delivery_mins?: number | null
  delivery_max_per_30?: number | null
  delivery_phone_fee_minor?: number | null
}

type Key = 'delivery_radius_m' | 'delivery_fee_minor' | 'delivery_free_from_minor' | 'delivery_min_order_minor' | 'delivery_max_per_30' | 'delivery_phone_fee_minor'
interface Status { cardReady: boolean; open: number; next: { venue: string | null; town: string | null } | null; lookupReady: boolean }

/** "Delivery takes about" — the choices, plus the stored value if it is not one of them. */
const MINS_CHOICES = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90]

export function DeliverySettingsCard<T extends DeliveryTruckCols>({ truck, api, showToast, onTruckUpdate, onSetUpCard }: {
  truck: T
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
  api: (action: string, extra?: Record<string, unknown>) => Promise<any>
  showToast: (msg: string, kind?: 'success' | 'error') => void
  onTruckUpdate: (partial: Partial<T>) => void
  /** Opens Manage › Payments. */
  onSetUpCard: () => void
}) {
  const t = useT('delivery')
  const cs = useCountrySettings()
  const features = useFeatures(truck)
  const unit: DistanceUnit = cs.distanceUnit === 'km' ? 'km' : 'miles'
  const fmt = moneyFormatOf(cs)
  const symbol = currencySymbol(fmt)
  const allowed = features.can('delivery')

  const [on, setOn] = useState(truck.delivery_on === true)
  const [mins, setMins] = useState<number>(truck.delivery_mins ?? 20)
  const show = (k: Key): string => {
    const v = truck[k]
    if (v == null) return ''
    if (k === 'delivery_radius_m') return String(metresToUnit(v, unit))
    if (k === 'delivery_max_per_30') return String(v)
    return editableMinor(v, fmt)
  }
  const [vals, setVals] = useState<Record<Key, string>>(() => ({
    delivery_radius_m: show('delivery_radius_m'), delivery_fee_minor: truck.delivery_fee_minor == null ? editableMinor(0, fmt) : show('delivery_fee_minor'),
    delivery_free_from_minor: show('delivery_free_from_minor'), delivery_min_order_minor: show('delivery_min_order_minor'),
    delivery_max_per_30: show('delivery_max_per_30'),
    delivery_phone_fee_minor: show('delivery_phone_fee_minor'),
  }))
  // delivery-7: a different charge for phone orders — on when the truck has one (0 = free counts as on).
  const [phoneOn, setPhoneOn] = useState(truck.delivery_phone_fee_minor != null)
  const [bad, setBad] = useState<Partial<Record<Key, boolean>>>({})
  const [status, setStatus] = useState<Status | null>(null)
  const [confirmOff, setConfirmOff] = useState<number | null>(null)

  useEffect(() => {
    let live = true
    api('delivery_status').then(r => { if (live && r) setStatus({ cardReady: r.cardReady === true, open: Number(r.open) || 0, next: r.next ?? null, lookupReady: r.lookupReady !== false }) }).catch(() => {})
    return () => { live = false }
  }, [api])

  const save = async (data: Record<string, unknown>): Promise<boolean> => {
    try {
      await api('update_truck', { data })
      onTruckUpdate(data as Partial<T>)
      return true
    } catch (e) {
      showToast((e instanceof Error && e.message) || t('settings.saveFailed'), 'error')
      return false
    }
  }

  /** The typed text → the stored value: null (empty, optional rows), a number, or undefined (not valid). */
  const parse = (k: Key, raw: string): number | null | undefined => {
    const s = raw.trim().replace(',', '.')
    if (s === '') return k === 'delivery_fee_minor' || k === 'delivery_phone_fee_minor' ? undefined : null
    const n = Number(s)
    if (!Number.isFinite(n) || n < 0) return undefined
    if (k === 'delivery_radius_m') return n > 0 ? radiusToMetres(n, unit) : undefined
    if (k === 'delivery_max_per_30') return Number.isInteger(n) && n >= 1 ? n : undefined
    return toMinorUnits(n, fmt.currency)
  }
  const commit = async (k: Key) => {
    const v = parse(k, vals[k])
    if (v === undefined) { setBad(b => ({ ...b, [k]: true })); return }
    setBad(b => ({ ...b, [k]: false }))
    if ((truck[k] ?? null) === v) return
    await save({ [k]: v })
  }

  const setSwitch = async (next: boolean, force = false) => {
    if (!next && !force) {
      // Ask the server now (an order may have come in since the page opened).
      let open = status?.open ?? 0
      try { const r = await api('delivery_status'); open = Number(r?.open) || 0; if (r) setStatus({ cardReady: r.cardReady === true, open, next: r.next ?? null, lookupReady: r.lookupReady !== false }) } catch { /* the count we had */ }
      if (open > 0) { setConfirmOff(open); return }
    }
    setConfirmOff(null)
    setOn(next)
    if (!(await save({ delivery_on: next }))) setOn(!next)
  }

  /** delivery-7: on → the phone-order charge starts at 0 (free); off → NULL (phone orders charged as online). */
  const setPhoneSwitch = async (next: boolean) => {
    setPhoneOn(next)
    setBad(b => ({ ...b, delivery_phone_fee_minor: false }))
    if (next) setVals(v => ({ ...v, delivery_phone_fee_minor: editableMinor(0, fmt) }))
    if (!(await save({ delivery_phone_fee_minor: next ? 0 : null }))) setPhoneOn(!next)
  }

  const row = (label: string, help: string, control: React.ReactNode, k?: Key, extra?: string) => (
    <div className={`flex items-start justify-between gap-3 py-3 ${extra ?? ''}`}>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-800">{label}</p>
        <p className="text-xs text-slate-500 mt-0.5">{help}</p>
        {k && bad[k] && <p className="text-xs text-red-500 mt-1">{t('settings.invalid')}</p>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  )
  const box = (k: Key, opts: { prefix?: string; suffix?: string; placeholder?: string; decimal?: boolean }) => (
    <label className={`flex items-center gap-1.5 border rounded-xl px-3 py-2 bg-white w-36 focus-within:ring-2 focus-within:ring-orange-400 ${bad[k] ? 'border-red-400 bg-red-50' : 'border-slate-200'}`}>
      {opts.prefix && <span className="text-sm text-slate-500">{opts.prefix}</span>}
      <input
        value={vals[k]}
        inputMode={opts.decimal ? 'decimal' : 'numeric'}
        placeholder={opts.placeholder}
        onChange={e => setVals(v => ({ ...v, [k]: e.target.value }))}
        onBlur={() => { void commit(k) }}
        className="w-full min-w-0 text-sm text-slate-900 bg-transparent focus:outline-none"
        data-delivery-field={k}
      />
      {opts.suffix && <span className="text-sm text-slate-500 whitespace-nowrap">{opts.suffix}</span>}
    </label>
  )
  const minsChoices = MINS_CHOICES.includes(mins) ? MINS_CHOICES : [...MINS_CHOICES, mins].sort((a, b) => a - b)

  // delivery-2 (Dominic, 16 Dec 2026): the country offers delivery but its address lookup isn't ready (no Google key yet) — one
  // sentence and nothing to set. A switch left ON can still be turned off.
  if (status && !status.lookupReady) {
    return (
      <Card className="p-4 space-y-3">
        {/* delivery-4: one white box, as the main state (the approved layout). */}
        <div className="bg-white border border-slate-200 rounded-xl p-3" data-delivery-settings data-delivery-not-yet>
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className={SUBCARD_HEADING}>{t('settings.switch')}</p>
              <p className="text-sm text-slate-600 mt-0.5">{t('settings.notInCountryYet')}</p>
            </div>
            {on && <Toggle on={on} onToggle={() => { void setSwitch(false) }} ariaLabel={t('settings.switch')} />}
          </div>
        </div>
      </Card>
    )
  }

  return (
    <Card className="p-4 space-y-3">
      {/* delivery-4 (approved layout): ONE white box — the section reads as one box; charge + free-from grouped in a grey panel. */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 divide-y divide-slate-200/70" data-delivery-settings>
        <div className="flex items-center justify-between gap-3 pb-3">
          <div>
            <p className={SUBCARD_HEADING}>{t('settings.switch')}</p>
            <p className="text-xs text-slate-500 mt-0.5">{t('settings.switchHelp')}</p>
          </div>
          {(allowed || on) && <Toggle on={on} onToggle={() => { void setSwitch(!on) }} ariaLabel={t('settings.switch')} />}
        </div>

        {confirmOff != null && (
          <div className="py-3" data-delivery-confirm-off>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5">
              <p className="text-sm font-medium text-amber-900">{t('settings.turnOffConfirm', { n: confirmOff })}</p>
              <div className="flex gap-2 mt-2">
                <button type="button" onClick={() => { void setSwitch(false, true) }} className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-slate-800 text-white">{t('settings.turnOff')}</button>
                <button type="button" onClick={() => setConfirmOff(null)} className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700">{t('settings.cancel')}</button>
              </div>
            </div>
          </div>
        )}

        {!allowed ? (
          <div className="pt-3">
            <PlanPrompt feature="delivery" upgradeTo={features.upgradeTo('delivery')} />
          </div>
        ) : (
          <>
            {status && !status.cardReady && (
              <div className="py-3" data-delivery-card-warning>
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-sm text-amber-900">{t('settings.cardWarning')}</p>
                  <button type="button" onClick={onSetUpCard} className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-slate-800 text-white whitespace-nowrap">{t('settings.setUpCard')}</button>
                </div>
              </div>
            )}
            {row(t('settings.distance'), t('settings.distanceHelp'), box('delivery_radius_m', { suffix: t('settings.unit', { unit }), placeholder: '3', decimal: true }), 'delivery_radius_m')}
            {/* delivery-4: the charge and free delivery together, in one light grey panel, nothing between them. */}
            <div className="py-3">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 divide-y divide-slate-200/70" data-delivery-charge-group>
                {row(t('settings.charge'), t('settings.chargeHelp'), box('delivery_fee_minor', { prefix: symbol, placeholder: editableMinor(200, fmt), decimal: true }), 'delivery_fee_minor')}
                {/* delivery-7 (approved mockup): a different charge for phone orders — the switch, then (on) the charge, indented. */}
                <div data-delivery-phone-fee={phoneOn ? 'on' : 'off'}>
                  {row(t('settings.phoneChargeQ'), t('settings.phoneChargeQHelp'),
                    <Toggle on={phoneOn} onToggle={() => { void setPhoneSwitch(!phoneOn) }} ariaLabel={t('settings.phoneChargeQ')} />)}
                  {phoneOn && row(t('settings.phoneCharge'), t('settings.phoneChargeHelp'),
                    box('delivery_phone_fee_minor', { prefix: symbol, placeholder: editableMinor(0, fmt), decimal: true }), 'delivery_phone_fee_minor', 'pl-4 -mt-2')}
                </div>
                {row(t('settings.freeFrom'), t('settings.freeFromHelp'), box('delivery_free_from_minor', { prefix: symbol, placeholder: editableMinor(2500, fmt), decimal: true }), 'delivery_free_from_minor')}
              </div>
            </div>
            {row(t('settings.minimum'), t('settings.minimumHelp'), box('delivery_min_order_minor', { prefix: symbol, placeholder: editableMinor(1500, fmt), decimal: true }), 'delivery_min_order_minor')}
            {row(t('settings.takes'), t('settings.takesHelp'),
              <select
                value={mins}
                onChange={e => { const n = Number(e.target.value); const prev = mins; setMins(n); void save({ delivery_mins: n }).then(ok => { if (!ok) setMins(prev) }) }}
                className="border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                data-delivery-field="delivery_mins"
              >
                {minsChoices.map(n => <option key={n} value={n}>{t('settings.mins', { n })}</option>)}
              </select>)}
            {row(t('settings.maxPer30'), t('settings.maxPer30Help'), box('delivery_max_per_30', { placeholder: '2' }), 'delivery_max_per_30')}
          </>
        )}
      </div>
    </Card>
  )
}
