'use client'
// components/manage/LoyaltySettings.tsx — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): Manage › Settings › Loyalty — THE
// STAMP CARD. Pro and Unlimited (Pay as you go sees it locked: "Available on Pro and Unlimited"). Laptop: the settings on the left and
// the live preview ("WHAT CUSTOMERS SEE") on the right; phone: the preview under the settings.
//   • the switch (can't be switched on until a reward is chosen);
//   • "Stamps for a reward" − 8 + (2–20) — customers part-way through keep their current target (the database does that);
//   • "Reward": a free item (a dish picker) or money off (an amount); "What customers see" is filled in for you and can be edited;
//   • "Reward lasts": 3 / 6 / 12 months / no expiry;
//   • "Stamps show": your logo (turned into one black mark on the server) / Pizza / Coffee / Star / More ▾.
// Every change saves straight away (like the other Settings cards), once the reward is complete. Saved through /api/manage:
// get_loyalty_settings, update_loyalty_settings (app/api/manage/route.ts). The whole section is hidden while loyalty is off
// platform-wide (the page asks `onAvailable`).
import { useEffect, useMemo, useRef, useState } from 'react'
import { Card, Toggle } from './primitives'
import { StampCard, StampMark, type StampLook } from '@/components/loyalty/StampCard'
import { STAMP_ICONS, type StampIcon } from '@/lib/loyalty/icons'
import { progressKind } from '@/lib/loyalty/words'
import { useCountrySettings } from '@/components/CountrySettingsProvider'
import { moneyFormatOf } from '@/lib/country-settings-types'
import { currencySymbol, editableMinor, formatMinor, toMinorUnits } from '@/lib/money-format'
import { SUBCARD_HEADING } from '@/lib/ui-tokens'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageSettings'

type Expiry = '3m' | '6m' | '12m' | 'none'
type Style = 'logo' | StampIcon
type Settings = {
  enabled: boolean; stampsRequired: number; rewardType: 'free_item' | 'amount_off' | null; rewardMenuItemId: string | null
  rewardAmountMinor: number | null; rewardLabel: string | null; rewardExpiry: Expiry; stampStyle: Style | null
}
type Item = { id: string; name: string; price: number; visible: boolean }
type Look = { truckName: string; colour: string; stamp: StampLook; logoFallback: boolean }
type Page = { available: true; planAllows: boolean; settings: Settings; items: Item[]; look: Look; logoMark: string | null; cuisineIcon: StampIcon }

const EXPIRIES: Expiry[] = ['3m', '6m', '12m', 'none']
const FIRST_ICONS: StampIcon[] = ['pizza', 'coffee', 'star']
const MORE_ICONS = STAMP_ICONS.filter(i => !FIRST_ICONS.includes(i))
const MIN = 2, MAX = 20

const chip = (on: boolean) => `inline-flex items-center gap-1.5 text-sm font-semibold px-3 py-2 rounded-xl border ${on ? 'bg-orange-50 border-orange-400 text-orange-700' : 'bg-white border-slate-200 text-slate-700'} disabled:opacity-50`

export function LoyaltySettings({ api, showToast, onAvailable }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
  api: (action: string, extra?: Record<string, unknown>) => Promise<any>
  showToast: (msg: string, kind?: 'success' | 'error') => void
  /** Told once whether the section exists at all (the platform switch): the page hides the section and its jump-bar entry when not. */
  onAvailable?: (available: boolean) => void
}) {
  const t = useT('manageSettings')
  const cs = useCountrySettings()
  const fmt = moneyFormatOf(cs)
  const symbol = currencySymbol(fmt)
  const [page, setPage] = useState<Page | null>(null)
  const [s, setS] = useState<Settings | null>(null)
  const [amountText, setAmountText] = useState('')
  const [labelText, setLabelText] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const autoLabel = useRef<string | null>(null)   // the words we filled in last; replaced as the reward changes until the truck edits them

  useEffect(() => {
    let live = true
    api('get_loyalty_settings').then(r => {
      if (!live) return
      onAvailable?.(r?.available === true)
      if (r?.available !== true) return
      const p = r as Page
      setPage(p); setS(p.settings)
      setLabelText(p.settings.rewardLabel ?? '')
      setAmountText(p.settings.rewardAmountMinor != null ? editableMinor(p.settings.rewardAmountMinor, fmt) : '')
    }).catch(() => { if (live) onAvailable?.(false) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per mount
  }, [api])

  const items = useMemo(() => page?.items ?? [], [page?.items])
  const dish = useMemo(() => items.find(i => i.id === s?.rewardMenuItemId) ?? null, [items, s?.rewardMenuItemId])
  const autoFor = (n: Settings, d: Item | null): string | null =>
    n.rewardType === 'free_item' ? (d ? t('loyalty.autoFree', { dish: d.name }) : null)
      : n.rewardType === 'amount_off' ? (n.rewardAmountMinor ? t('loyalty.autoMoney', { amount: formatMinor(n.rewardAmountMinor, fmt) }) : null) : null
  const complete = (n: Settings) => n.rewardType === 'free_item' ? !!n.rewardMenuItemId && !!n.rewardLabel?.trim()
    : n.rewardType === 'amount_off' ? !!n.rewardAmountMinor && n.rewardAmountMinor > 0 && !!n.rewardLabel?.trim() : !n.enabled

  const save = async (next: Settings, toast = false) => {
    setS(next)
    if (!complete(next)) return
    setBusy(true)
    try {
      const r = await api('update_loyalty_settings', next as unknown as Record<string, unknown>)
      if (r?.settings) { setS(r.settings as Settings); if (r.look && page) setPage({ ...page, look: r.look as Look, settings: r.settings as Settings }) }
      if (toast) showToast(t('loyalty.saved'), 'success')
    } catch (e) {
      showToast((e instanceof Error && e.message) || t('loyalty.saveFailed'), 'error')
    } finally { setBusy(false) }
  }
  /** A reward change: the words follow it while they are still ours. */
  const saveReward = (n: Settings, d: Item | null) => {
    const auto = autoFor(n, d)
    const ours = !labelText.trim() || labelText === autoLabel.current || labelText === autoFor(s as Settings, dish)
    if (auto && ours) { autoLabel.current = auto; setLabelText(auto); n = { ...n, rewardLabel: auto } }
    // Our words for the old reward don't fit the new one yet (e.g. Money off before an amount): cleared, so they're filled in once it is.
    else if (!auto && ours) { autoLabel.current = null; setLabelText(''); n = { ...n, rewardLabel: null } }
    void save(n)
  }

  if (!page || !s) return null
  const locked = !page.planAllows
  const look: Look = page.look
  const previewStamp: StampLook = s.stampStyle === 'logo' || s.stampStyle == null
    ? (page.logoMark ? { kind: 'logo', url: page.logoMark } : { kind: 'icon', icon: page.cuisineIcon })
    : { kind: 'icon', icon: s.stampStyle }
  const fallback = (s.stampStyle === 'logo' || s.stampStyle == null) && !page.logoMark && look.logoFallback
  const target = s.stampsRequired
  const left = Math.min(3, target - 1)
  const amountWords = s.rewardAmountMinor ? formatMinor(s.rewardAmountMinor, fmt) : null
  const label = labelText.trim() || autoFor(s, dish) || ''
  const kind = progressKind({ type: s.rewardType, label, dish: dish?.name ?? null, amountText: amountWords })
  const toGo = kind === 'free' ? t('loyalty.previewFree', { left, dish: dish?.name ?? '' })
    : kind === 'money' ? t('loyalty.previewMoney', { left, amount: amountWords ?? '' })
    : t('loyalty.previewOther', { left, reward: label || '…' })
  const moreChosen = s.stampStyle && s.stampStyle !== 'logo' && MORE_ICONS.includes(s.stampStyle as StampIcon) ? s.stampStyle as StampIcon : null
  const hasLogo = !!page.logoMark || look.logoFallback

  const header = (
    <div className="flex items-start justify-between gap-3" data-loyalty-header="">
      <div className="min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <p className={SUBCARD_HEADING}>{t('loyalty.title')}</p>
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600" data-loyalty-badge="">{t('loyalty.badge')}</span>
        </div>
        <p className="text-xs text-slate-500 mt-0.5">{t('loyalty.subtitle')}</p>
      </div>
      <div className="shrink-0" data-loyalty-switch="">
        <Toggle on={s.enabled && !locked} disabled={locked || busy || (!s.enabled && !complete({ ...s, enabled: true }))} ariaLabel={t('loyalty.switchLabel')}
          onToggle={() => { void save({ ...s, enabled: !s.enabled }, true) }} />
      </div>
    </div>
  )

  if (locked) {
    return (
      <Card className="p-4 space-y-2" >
        <div data-loyalty-locked="">{header}</div>
        <p className="text-sm font-semibold text-slate-700" data-loyalty-locked-line="">{t('loyalty.locked')}</p>
      </Card>
    )
  }

  return (
    <Card className="p-4">
      <div className="space-y-4">
        {header}
        {!s.enabled && !complete({ ...s, enabled: true }) && <p className="text-xs text-amber-700" data-loyalty-need-reward="">{t('loyalty.needReward')}</p>}
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4 min-w-0" data-loyalty-form="">
            {/* Stamps for a reward */}
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-slate-800">{t('loyalty.stampsLabel')}</p>
              <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap">
                <div className="flex items-center gap-2 shrink-0" data-loyalty-stamps="">
                  <button type="button" aria-label={t('loyalty.fewer')} disabled={busy || target <= MIN} onClick={() => { void save({ ...s, stampsRequired: target - 1 }) }}
                    className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-lg font-bold text-slate-700 disabled:opacity-40">−</button>
                  <span className="w-8 text-center text-lg font-bold text-slate-900 tabular-nums" data-loyalty-stamps-value="">{target}</span>
                  <button type="button" aria-label={t('loyalty.more')} disabled={busy || target >= MAX} onClick={() => { void save({ ...s, stampsRequired: target + 1 }) }}
                    className="w-9 h-9 rounded-xl border border-slate-200 bg-white text-lg font-bold text-slate-700 disabled:opacity-40">+</button>
                </div>
                <p className="text-xs text-slate-500">{t('loyalty.stampsHelp')}</p>
              </div>
            </div>

            {/* Reward */}
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-800" id="loyalty-reward-label">{t('loyalty.rewardLabel')}</p>
              <div role="radiogroup" aria-labelledby="loyalty-reward-label" className="flex flex-wrap gap-2" data-loyalty-reward-type="">
                {(['free_item', 'amount_off'] as const).map(k => (
                  <button key={k} type="button" role="radio" aria-checked={s.rewardType === k} disabled={busy} className={chip(s.rewardType === k)}
                    onClick={() => { if (s.rewardType !== k) saveReward({ ...s, rewardType: k }, k === 'free_item' ? dish : null) }} data-type={k}>
                    {t(k === 'free_item' ? 'loyalty.freeItem' : 'loyalty.moneyOff')}
                  </button>
                ))}
              </div>
              {s.rewardType === 'free_item' && (
                <select value={s.rewardMenuItemId ?? ''} disabled={busy} aria-label={t('loyalty.pickDish')} data-loyalty-dish=""
                  onChange={e => { const d = items.find(i => i.id === e.target.value) ?? null; saveReward({ ...s, rewardMenuItemId: d?.id ?? null }, d) }}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                  <option value="">{t('loyalty.pickDish')}</option>
                  {items.map(i => <option key={i.id} value={i.id}>{i.name} · {formatMinor(toMinorUnits(i.price, fmt.currency), fmt)}</option>)}
                </select>
              )}
              {s.rewardType === 'amount_off' && (
                <label className="flex items-center gap-2" data-loyalty-amount="">
                  <span className="text-xs text-slate-500">{t('loyalty.amountLabel')}</span>
                  <span className="flex items-center border border-slate-200 rounded-xl bg-white px-3 py-2 focus-within:ring-2 focus-within:ring-orange-400">
                    <span className="text-sm text-slate-500 mr-1">{symbol}</span>
                    <input inputMode="decimal" value={amountText} placeholder={editableMinor(300, fmt)} className="w-20 text-sm text-slate-900 outline-none bg-transparent"
                      onChange={e => setAmountText(e.target.value)}
                      onBlur={() => {
                        const n = Number(amountText.replace(',', '.'))
                        const minor = Number.isFinite(n) && n > 0 ? toMinorUnits(n, fmt.currency) : null
                        if (minor !== s.rewardAmountMinor) saveReward({ ...s, rewardAmountMinor: minor }, null)
                      }} />
                  </span>
                </label>
              )}
            </div>

            {/* What customers see */}
            {s.rewardType && (
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-800">{t('loyalty.customerText')}</span>
                <input value={labelText} maxLength={80} data-loyalty-label=""
                  onChange={e => setLabelText(e.target.value)}
                  onBlur={() => { const v = labelText.trim(); if (v && v !== s.rewardLabel) void save({ ...s, rewardLabel: v }); if (!v) setLabelText(s.rewardLabel ?? '') }}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
              </label>
            )}

            {/* Reward lasts */}
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-800" id="loyalty-lasts-label">{t('loyalty.lastsLabel')}</p>
              <div role="radiogroup" aria-labelledby="loyalty-lasts-label" className="flex flex-wrap gap-2" data-loyalty-expiry="">
                {EXPIRIES.map(k => (
                  <button key={k} type="button" role="radio" aria-checked={s.rewardExpiry === k} disabled={busy} className={chip(s.rewardExpiry === k)}
                    onClick={() => { if (s.rewardExpiry !== k) void save({ ...s, rewardExpiry: k }) }} data-expiry={k}>
                    {t(k === '3m' ? 'loyalty.months3' : k === '6m' ? 'loyalty.months6' : k === '12m' ? 'loyalty.months12' : 'loyalty.noExpiry')}
                  </button>
                ))}
              </div>
            </div>

            {/* Stamps show */}
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-800" id="loyalty-style-label">{t('loyalty.stampsShow')}</p>
              <div role="radiogroup" aria-labelledby="loyalty-style-label" className="flex flex-wrap gap-2" data-loyalty-style="">
                {hasLogo && (
                  <button type="button" role="radio" aria-checked={s.stampStyle === 'logo' || s.stampStyle == null} disabled={busy} data-style="logo"
                    className={chip(s.stampStyle === 'logo' || s.stampStyle == null)} onClick={() => { if (s.stampStyle !== 'logo') void save({ ...s, stampStyle: 'logo' }) }}>
                    {page.logoMark && <StampMark look={{ kind: 'logo', url: page.logoMark }} colour="#0f172a" size={18} />}
                    {t('loyalty.yourLogo')}
                  </button>
                )}
                {FIRST_ICONS.map(i => {
                  const on = s.stampStyle === i || (!hasLogo && s.stampStyle == null && page.cuisineIcon === i)
                  return (
                    <button key={i} type="button" role="radio" aria-checked={on} disabled={busy} data-style={i} className={chip(on)}
                      onClick={() => { if (s.stampStyle !== i) void save({ ...s, stampStyle: i }) }}>
                      <StampMark look={{ kind: 'icon', icon: i }} colour="#0f172a" size={18} />{t(`loyalty.icon.${i}`)}
                    </button>
                  )
                })}
                <button type="button" aria-expanded={moreOpen} className={chip(!!moreChosen)} onClick={() => setMoreOpen(o => !o)} data-style="more">
                  {moreChosen && <StampMark look={{ kind: 'icon', icon: moreChosen }} colour="#0f172a" size={18} />}
                  {moreChosen ? t(`loyalty.icon.${moreChosen}`) : t('loyalty.moreIcons')} <span aria-hidden="true">▾</span>
                </button>
              </div>
              {moreOpen && (
                <div className="flex flex-wrap gap-2" data-loyalty-more="">
                  {MORE_ICONS.map(i => (
                    <button key={i} type="button" role="radio" aria-checked={s.stampStyle === i} disabled={busy} data-style={i} className={chip(s.stampStyle === i)}
                      onClick={() => { setMoreOpen(false); if (s.stampStyle !== i) void save({ ...s, stampStyle: i }) }}>
                      <StampMark look={{ kind: 'icon', icon: i }} colour="#0f172a" size={18} />{t(`loyalty.icon.${i}`)}
                    </button>
                  ))}
                </div>
              )}
              {fallback && <p className="text-xs text-amber-700" data-loyalty-logo-fallback="">{t('loyalty.logoFallback')}</p>}
            </div>
          </div>

          {/* The live preview */}
          <div className="space-y-2" data-loyalty-preview="">
            <p className="text-[11px] font-black tracking-widest uppercase text-slate-500">{t('loyalty.previewTitle')}</p>
            <StampCard colour={look.colour} title={t('loyalty.previewCardTitle', { truck: look.truckName })} look={previewStamp} target={target} filled={target - left}
              earnedLabel={t('loyalty.stampAlt')} emptyLabel={t('loyalty.stampEmptyAlt')}>
              <p className="text-sm font-semibold" data-loyalty-preview-line="">{toGo}</p>
            </StampCard>
            <p className="text-xs text-slate-500 leading-relaxed" data-loyalty-preview-note="">{t('loyalty.previewNote')}</p>
          </div>
        </div>
      </div>
    </Card>
  )
}
