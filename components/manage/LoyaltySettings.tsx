'use client'
// components/manage/LoyaltySettings.tsx — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): Manage › Settings › Loyalty — THE
// STAMP CARD. Pro and Unlimited (Pay as you go sees it locked: "Available on Pro and Unlimited"). Laptop: the settings on the left and
// the live preview ("WHAT CUSTOMERS SEE") on the right; phone: the preview under the settings.
//   • the switch (can't be switched on until a reward is chosen);
//   • "Stamps for a reward" − 8 + (2–20) — customers part-way through keep their current target (the database does that);
//   • "Reward": a free item or money off (an amount); "What customers see" is filled in for you and can be edited;
//     loyalty-rewards-1 (29 December 2026, board 2j): a free item is any item from the categories and/or items ticked under "Which items
//     count?" (a ticked category includes items added later; "Choose items ›" ticks single items — a part-ticked category shows a dash and
//     "2 of 6"), worth up to an optional cap ("Worth up to (optional)"); "Customers see" is filled in from what's ticked ("A free pizza or
//     pasta"). Nothing ticked → the switch stays off;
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
import { useT, useAppLocale } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageSettings'

type Expiry = '3m' | '6m' | '12m' | 'none'
type Style = 'logo' | StampIcon
type Settings = {
  enabled: boolean; stampsRequired: number; rewardType: 'free_item' | 'amount_off' | null; rewardMenuItemId: string | null
  rewardCategoryIds: string[]; rewardItemIds: string[]; rewardCapMinor: number | null
  rewardAmountMinor: number | null; rewardLabel: string | null; rewardExpiry: Expiry; stampStyle: Style | null
}
type Item = { id: string; name: string; price: number; visible: boolean; categoryId: string | null }
type Category = { id: string; name: string }
type Look = { truckName: string; colour: string; stamp: StampLook; logoFallback: boolean }
type Page = { available: true; planAllows: boolean; settings: Settings; items: Item[]; categories: Category[]; look: Look; logoMark: string | null; cuisineIcon: StampIcon }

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
  const appLocale = useAppLocale()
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
      const st = { ...p.settings, rewardCategoryIds: p.settings.rewardCategoryIds ?? [], rewardItemIds: p.settings.rewardItemIds ?? [], rewardCapMinor: p.settings.rewardCapMinor ?? null }
      setPage({ ...p, categories: p.categories ?? [] }); setS(st)
      setLabelText(p.settings.rewardLabel ?? '')
      setAmountText(p.settings.rewardAmountMinor != null ? editableMinor(p.settings.rewardAmountMinor, fmt) : '')
    }).catch(() => { if (live) onAvailable?.(false) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per mount
  }, [api])

  const items = useMemo(() => page?.items ?? [], [page?.items])
  const categories = useMemo(() => page?.categories ?? [], [page?.categories])
  /** One ticked item and no category: the dish (the preview says "a free {dish}"). */
  const singleOf = (n: Settings | null): Item | null => n && !n.rewardCategoryIds.length && n.rewardItemIds.length === 1 ? items.find(i => i.id === n.rewardItemIds[0]) ?? null : null
  const dish = singleOf(s)
  /** The ticked names, in menu order: whole categories by their name, single items by theirs. */
  const tickedNames = (n: Settings): { name: string; category: boolean }[] => {
    const out: { name: string; category: boolean }[] = []
    for (const c of categories) {
      if (n.rewardCategoryIds.includes(c.id)) out.push({ name: c.name, category: true })
      else for (const i of items) if (i.categoryId === c.id && n.rewardItemIds.includes(i.id)) out.push({ name: i.name, category: false })
    }
    for (const i of items) if (!categories.some(c => c.id === i.categoryId) && n.rewardItemIds.includes(i.id)) out.push({ name: i.name, category: false })
    return out
  }
  const lang = appLocale   // the app's locale (en-GB: "A, B or C"), not the page's bare `lang`
  /** The words, filled in: ONE ticked item → loyalty-2's "Free {dish}"; otherwise "A free pizza or pasta" — the ticked names joined with
   *  "or" in the page's language (category names lower-cased, except where nouns are capitalised; dish names as written). */
  const autoFree = (n: Settings): string | null => {
    const one = singleOf(n)
    if (one) return t('loyalty.autoFree', { dish: one.name })
    const names = tickedNames(n)
    if (!names.length) return null
    const keepCase = /^(de|lb)\b/i.test(lang)
    const shown = names.map(x => (x.category && !keepCase ? x.name.toLocaleLowerCase(lang) : x.name))
    let list: string
    try { list = new Intl.ListFormat(lang, { type: 'disjunction' }).format(shown) } catch { list = shown.join(' / ') }
    const words = t('loyalty.autoFreeList', { items: list })
    return words.length <= 80 ? words : t('loyalty.freeItem')
  }
  const autoFor = (n: Settings): string | null =>
    n.rewardType === 'free_item' ? autoFree(n)
      : n.rewardType === 'amount_off' ? (n.rewardAmountMinor ? t('loyalty.autoMoney', { amount: formatMinor(n.rewardAmountMinor, fmt) }) : null) : null
  const complete = (n: Settings) => n.rewardType === 'free_item' ? (n.rewardCategoryIds.length > 0 || n.rewardItemIds.length > 0) && !!n.rewardLabel?.trim()
    : n.rewardType === 'amount_off' ? !!n.rewardAmountMinor && n.rewardAmountMinor > 0 && !!n.rewardLabel?.trim() : !n.enabled

  const save = async (next: Settings, toast = false) => {
    setS(next)
    if (!complete(next)) return
    setBusy(true)
    try {
      const r = await api('update_loyalty_settings', { ...next, rewardMenuItemId: null } as unknown as Record<string, unknown>)
      if (r?.settings) { setS(r.settings as Settings); if (r.look && page) setPage({ ...page, look: r.look as Look, settings: r.settings as Settings }) }
      if (toast) showToast(t('loyalty.saved'), 'success')
    } catch (e) {
      showToast((e instanceof Error && e.message) || t('loyalty.saveFailed'), 'error')
    } finally { setBusy(false) }
  }
  /** A reward change: the words follow it while they are still ours. */
  const saveReward = (n: Settings) => {
    const auto = autoFor(n)
    const ours = !labelText.trim() || labelText === autoLabel.current || labelText === autoFor(s as Settings)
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
  const label = labelText.trim() || autoFor(s) || ''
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
        {!s.enabled && !complete({ ...s, enabled: true }) && !(s.rewardType === 'free_item' && !s.rewardCategoryIds.length && !s.rewardItemIds.length) && <p className="text-xs text-amber-700" data-loyalty-need-reward="">{t('loyalty.needReward')}</p>}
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
                    onClick={() => { if (s.rewardType !== k) saveReward({ ...s, rewardType: k }) }} data-type={k}>
                    {t(k === 'free_item' ? 'loyalty.freeItem' : 'loyalty.moneyOff')}
                  </button>
                ))}
              </div>
              {s.rewardType === 'free_item' && (
                <FreeItemPicker s={s} items={items} categories={categories} busy={busy} fmt={fmt} symbol={symbol}
                  onTick={next => saveReward(next)} onCap={minor => { void save({ ...s, rewardCapMinor: minor }) }} />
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
                        if (minor !== s.rewardAmountMinor) saveReward({ ...s, rewardAmountMinor: minor })
                      }} />
                  </span>
                </label>
              )}
            </div>

            {/* What customers see */}
            {s.rewardType && (
              <label className="block space-y-1.5">
                <span className="text-sm font-semibold text-slate-800">{t(s.rewardType === 'free_item' ? 'loyalty.customersSee' : 'loyalty.customerText')}</span>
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

/** loyalty-rewards-1: "Which items count?" (the menu's categories, each with a tick; "Choose items ›" opens one to tick single items — a
 *  part-ticked category shows a dash and "2 of 6"), then "Worth up to (optional)". Every tick is saved by the card (onTick). */
function FreeItemPicker({ s, items, categories, busy, fmt, symbol, onTick, onCap }: {
  s: Settings; items: Item[]; categories: Category[]; busy: boolean; fmt: ReturnType<typeof moneyFormatOf>; symbol: string
  onTick: (next: Settings) => void; onCap: (minor: number | null) => void
}) {
  const t = useT('manageSettings')
  const [capText, setCapText] = useState(s.rewardCapMinor != null ? editableMinor(s.rewardCapMinor, fmt) : '')
  const [openCat, setOpenCat] = useState<string | null>(null)   // the category whose items are open ("Choose items ›")
  const catItems = (cid: string) => items.filter(i => i.categoryId === cid)
  const setCat = (cid: string, on: boolean) => {
    const ids = new Set(catItems(cid).map(i => i.id))
    onTick({ ...s, rewardCategoryIds: on ? [...s.rewardCategoryIds.filter(x => x !== cid), cid] : s.rewardCategoryIds.filter(x => x !== cid),
      rewardItemIds: s.rewardItemIds.filter(x => !ids.has(x)) })
  }
  const setItem = (it: Item, on: boolean) => {
    const cid = it.categoryId
    // unticking one item of a whole category: the category becomes its other items, ticked one by one
    if (cid && s.rewardCategoryIds.includes(cid)) {
      if (on) return
      onTick({ ...s, rewardCategoryIds: s.rewardCategoryIds.filter(x => x !== cid), rewardItemIds: [...s.rewardItemIds, ...catItems(cid).map(i => i.id).filter(x => x !== it.id && !s.rewardItemIds.includes(x))] })
      return
    }
    onTick({ ...s, rewardItemIds: on ? [...s.rewardItemIds.filter(x => x !== it.id), it.id] : s.rewardItemIds.filter(x => x !== it.id) })
  }
  const box = (state: 'on' | 'part' | 'off') => (
    <span aria-hidden="true" className={`inline-flex w-5 h-5 shrink-0 items-center justify-center rounded-md border text-xs font-black ${state === 'off' ? 'border-slate-300 bg-white text-transparent' : 'border-orange-500 bg-orange-500 text-white'}`}>
      {state === 'part' ? '–' : '✓'}
    </span>
  )
  const nothing = !s.rewardCategoryIds.length && !s.rewardItemIds.length
  return (
    <div className="space-y-3" data-loyalty-scope="">
      <div className="space-y-1.5">
        <p className="text-sm font-semibold text-slate-800" id="loyalty-scope-label">{t('loyalty.whichItems')}</p>
        {!categories.length && <p className="text-xs text-slate-500" data-loyalty-no-menu="">{t('loyalty.noMenu')}</p>}
        <div role="group" aria-labelledby="loyalty-scope-label" className="rounded-xl border border-slate-200 divide-y divide-slate-100 bg-white">
          {categories.map(c => {
            const its = catItems(c.id)
            const whole = s.rewardCategoryIds.includes(c.id)
            const some = its.filter(i => s.rewardItemIds.includes(i.id)).length
            const state: 'on' | 'part' | 'off' = whole ? 'on' : some ? 'part' : 'off'
            const open = openCat === c.id
            return (
              <div key={c.id} data-loyalty-cat={c.id} data-state={state}>
                <div className="flex items-center gap-2 px-3 py-2">
                  <button type="button" role="checkbox" aria-checked={state === 'on' ? true : state === 'part' ? 'mixed' : false} disabled={busy}
                    onClick={() => setCat(c.id, state !== 'on')} className="flex items-center gap-2.5 min-w-0 flex-1 text-left disabled:opacity-50" data-loyalty-cat-tick="">
                    {box(state)}
                    <span className="text-sm font-medium text-slate-900 truncate">{c.name}</span>
                    {state === 'part' && (
                      <span className="text-xs text-slate-500 shrink-0 tabular-nums" data-loyalty-cat-count="">
                        {t('loyalty.partCount', { n: some, total: its.length })}
                      </span>
                    )}
                  </button>
                  {its.length > 0 && (
                    <button type="button" aria-expanded={open} onClick={() => setOpenCat(open ? null : c.id)} className="shrink-0 text-xs font-semibold text-orange-700 px-1.5 py-1" data-loyalty-choose="">
                      {t('loyalty.chooseItems')}
                    </button>
                  )}
                </div>
                {open && (
                  <div className="pl-10 pr-3 pb-2 space-y-1" data-loyalty-items="">
                    {its.map(i => {
                      const on = whole || s.rewardItemIds.includes(i.id)
                      return (
                        <button key={i.id} type="button" role="checkbox" aria-checked={on} disabled={busy} onClick={() => setItem(i, !on)}
                          className="flex w-full items-center gap-2.5 py-1 text-left disabled:opacity-50" data-loyalty-item={i.id}>
                          {box(on ? 'on' : 'off')}
                          <span className={`text-sm truncate ${i.visible ? 'text-slate-800' : 'text-slate-400'}`}>{i.name}</span>
                          <span className="ml-auto text-xs text-slate-500 tabular-nums shrink-0">{formatMinor(toMinorUnits(i.price, fmt.currency), fmt)}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
        {nothing && categories.length > 0 && <p className="text-xs text-amber-700" data-loyalty-need-items="">{t('loyalty.needItems')}</p>}
      </div>
      <label className="block space-y-1" data-loyalty-cap="">
        <span className="text-sm font-semibold text-slate-800">{t('loyalty.capLabel')}</span>
        <span className="flex w-fit items-center border border-slate-200 rounded-xl bg-white px-3 py-2 focus-within:ring-2 focus-within:ring-orange-400">
          <span className="text-sm text-slate-500 mr-1">{symbol}</span>
          <input inputMode="decimal" value={capText} className="w-20 text-sm text-slate-900 outline-none bg-transparent" data-loyalty-cap-input=""
            onChange={e => setCapText(e.target.value)}
            onBlur={() => {
              const v = capText.trim()
              const n = Number(v.replace(',', '.'))
              const minor = v && Number.isFinite(n) && n > 0 ? toMinorUnits(n, fmt.currency) : null
              if (!minor) setCapText('')
              if (minor !== s.rewardCapMinor) onCap(minor)
            }} />
        </span>
        <span className="block text-xs text-slate-500">{t('loyalty.capHelp')}</span>
      </label>
    </div>
  )
}
