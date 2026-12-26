'use client'
// components/dashboard/LoyaltyPanel.tsx — loyalty-3 (26 December 2026, docs/loyalty-3-report.md): THE DASHBOARD'S LOYALTY PANEL.
// Opened from the "Loyalty" link (laptop / iPad landscape), the ? menu (phone, iPad portrait) or + Add order's loyalty line (straight to
// that customer). Laptop / iPad: a 460px panel sliding in from the right over a dimmed screen, with ✕. Phone: a full-height bottom sheet.
// The dashboard keeps polling behind it, so orders keep updating. Everything comes from the named dashboard actions
// (loyalty_panel_list / loyalty_panel_customer / loyalty_panel_op, lib/loyalty/panel.ts) — nothing is cached in the browser.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/dashboard'
import '@/lib/i18n/catalog/order'
import { staffFetch } from '@/lib/native/staffFetch'
import { StampCircles, type StampLook } from '@/components/loyalty/StampCard'

export type LoyaltyTarget = { cardId?: string; email?: string; phone?: string } | null
type Filter = 'today' | 'ready' | 'all'
interface Row { cardId: string; name: string | null; contact: string | null; stamps: number; target: number; ready: boolean }
type History =
  | { kind: 'stamp'; at: string; order: string | null; market: string | null; reversed: 'cancelled' | 'refunded' | null }
  | { kind: 'reward_earned'; at: string; label: string }
  | { kind: 'reward_used'; at: string; label: string; order: string | null; by: string | null; manual: boolean }
  | { kind: 'stamp_added' | 'stamp_removed'; at: string; by: string | null }
  | { kind: 'phone_on_other_card'; at: string }
interface Customer {
  look: { colour: string; stamp: StampLook }
  cardId: string; name: string | null; contact: string | null; orders: number; stamps: number; target: number
  rewards: { id: string; label: string; expiresAt: string | null; type: 'free_item' | 'amount_off' }[]
  history: History[]
}

export function LoyaltyPanel({ token, pin, open, target, onClose, locale, timeZone }: {
  token: string; pin?: string | null; open: boolean; target: LoyaltyTarget; onClose: () => void; locale: string; timeZone: string
}) {
  const t = useT('dashboard')
  const tOrder = useT('order')
  const [filter, setFilter] = useState<Filter>('today')
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [more, setMore] = useState(false)
  const [listErr, setListErr] = useState(false)
  const [customer, setCustomer] = useState<Customer | null>(null)
  const [custLoading, setCustLoading] = useState(false)
  const [custErr, setCustErr] = useState(false)
  const [confirm, setConfirm] = useState<null | 'use' | 'add' | 'remove'>(null)
  const [busy, setBusy] = useState(false)
  const [opErr, setOpErr] = useState(false)
  const listSeq = useRef(0)

  const post = useCallback(async (body: Record<string, unknown>) => {
    const res = await staffFetch('/api/dashboard/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, pin, ...body }) })
    if (!res.ok) throw new Error(String(res.status))
    return res.json()
  }, [token, pin])

  // the list — on open, on a filter change, and (debounced) as the search is typed
  useEffect(() => {
    if (!open || customer || custLoading) return
    const seq = ++listSeq.current
    const timer = setTimeout(() => {
      post({ action: 'loyalty_panel_list', filter, q })
        .then(d => { if (seq === listSeq.current) { setRows(d?.enabled ? (d.rows ?? []) : []); setMore(!!d?.more); setListErr(false) } })
        .catch(() => { if (seq === listSeq.current) setListErr(true) })
    }, q ? 300 : 0)
    return () => clearTimeout(timer)
  }, [open, filter, q, customer, custLoading, post])

  const openCustomer = useCallback((tg: NonNullable<LoyaltyTarget>) => {
    setCustLoading(true); setCustErr(false); setConfirm(null); setOpErr(false)
    post({ action: 'loyalty_panel_customer', ...tg })
      .then(d => { setCustomer(d?.customer ?? null); if (!d?.customer) setCustErr(true) })
      .catch(() => setCustErr(true))
      .finally(() => setCustLoading(false))
  }, [post])

  // opened for one customer (from + Add order's line)
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => {
      if (target && (target.cardId || target.email || target.phone)) openCustomer(target)
      else { setCustomer(null); setCustErr(false) }
    }, 0)
    return () => clearTimeout(timer)
  }, [open, target, openCustomer])

  // Escape closes
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const runOp = async (op: 'use' | 'add' | 'remove') => {
    if (!customer) return
    setBusy(true); setOpErr(false)
    try {
      const d = await post({ action: 'loyalty_panel_op', op, cardId: customer.cardId, rewardId: op === 'use' ? customer.rewards[0]?.id : undefined })
      if (d?.customer) setCustomer(d.customer)
      if (!['added', 'removed', 'used'].includes(String(d?.result))) setOpErr(true)
    } catch { setOpErr(true) }
    setBusy(false); setConfirm(null)
  }

  const dateText = (iso: string) => { try { return new Intl.DateTimeFormat(locale, { timeZone, day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso)) } catch { return iso.slice(0, 10) } }
  const whenText = (iso: string) => { try { return new Intl.DateTimeFormat(locale, { timeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) } catch { return iso.slice(0, 16) } }
  const by = (name: string | null) => name || t('loyalty.dashboardActor')
  const historyText = (h: History): string => {
    switch (h.kind) {
      case 'stamp':
        if (h.reversed) return t(h.reversed === 'cancelled' ? 'loyalty.hStampCancelled' : 'loyalty.hStampRefunded', { order: h.order ?? '—' })
        return h.market ? t('loyalty.hStamp', { order: h.order ?? '—', market: h.market }) : t('loyalty.hStampNoMarket', { order: h.order ?? '—' })
      case 'reward_earned': return t('loyalty.hEarned', { reward: h.label })
      case 'reward_used': return h.order ? t('loyalty.hUsedOrder', { reward: h.label, order: h.order }) : t('loyalty.hUsedBy', { reward: h.label, name: by(h.by) })
      case 'stamp_added': return t('loyalty.hAdded', { name: by(h.by) })
      case 'stamp_removed': return t('loyalty.hRemoved', { name: by(h.by) })
      case 'phone_on_other_card': return t('loyalty.hPhoneOther')
    }
  }

  if (!open) return null
  const reward = customer?.rewards[0] ?? null
  const chip = (f: Filter, label: string) => (
    <button type="button" onClick={() => setFilter(f)} data-loyalty-chip={f} aria-pressed={filter === f}
      className={`px-3 py-1.5 rounded-full text-sm font-semibold border ${filter === f ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-200'}`}>{label}</button>
  )
  const confirmRow = (text: string, op: 'use' | 'add' | 'remove') => (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2" data-loyalty-confirm={op}>
      <p className="flex-1 text-sm text-slate-800">{text}</p>
      <button type="button" disabled={busy} onClick={() => runOp(op)} className="text-sm font-bold text-orange-700 px-2 py-1 disabled:opacity-50" data-loyalty-confirm-yes="">{t('loyalty.yes')}</button>
      <button type="button" disabled={busy} onClick={() => setConfirm(null)} className="text-sm font-semibold text-slate-600 px-2 py-1">{t('loyalty.cancel')}</button>
    </div>
  )

  return (
    <div className="fixed inset-0 z-[70]" data-loyalty-panel="" role="dialog" aria-modal="true" aria-label={t('loyalty.title')}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} data-loyalty-backdrop="" />
      <div className="absolute bg-white shadow-2xl flex flex-col inset-x-0 bottom-0 top-3 rounded-t-2xl sm:top-0 sm:bottom-0 sm:left-auto sm:right-0 sm:w-[460px] sm:max-w-full sm:rounded-none animate-[hgLoyaltyIn_.18s_ease-out]"
        data-loyalty-sheet="">
        <style>{`@keyframes hgLoyaltyIn{from{transform:translateY(24px);opacity:.6}to{transform:none;opacity:1}}@media (min-width:640px){@keyframes hgLoyaltyIn{from{transform:translateX(40px);opacity:.6}to{transform:none;opacity:1}}}`}</style>
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900">{t('loyalty.title')}</h2>
          <button type="button" onClick={onClose} aria-label={t('loyalty.close')} className="w-9 h-9 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 text-lg" data-loyalty-close="">✕</button>
        </div>

        {customer || custLoading || custErr ? (
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4" data-loyalty-customer="">
            <button type="button" onClick={() => { setCustomer(null); setCustErr(false); setConfirm(null) }} className="text-sm font-semibold text-slate-600 hover:text-slate-900" data-loyalty-back="">{t('loyalty.back')}</button>
            {custLoading && <p className="text-sm text-slate-500">{t('loyalty.loading')}</p>}
            {custErr && !custLoading && <p className="text-sm text-slate-600">{t('loyalty.failed')}</p>}
            {customer && !custLoading && (<>
              <div>
                <p className="text-xl font-bold text-slate-900 break-words" data-loyalty-name="">{customer.name ?? customer.contact ?? '—'}</p>
                <p className="text-sm text-slate-500 break-words" data-loyalty-meta="">{t('loyalty.meta', { contact: customer.contact ?? '—', n: customer.orders })}</p>
              </div>
              <div className="rounded-2xl p-4 text-white space-y-3" style={{ background: customer.look.colour }} data-loyalty-card="">
                <StampCircles look={customer.look.stamp} target={customer.target} filled={customer.stamps} earnedLabel={tOrder('loyalty.stampAlt')} emptyLabel={tOrder('loyalty.stampEmptyAlt')} />
                <p className="text-sm font-semibold" data-loyalty-oncard="">{t('loyalty.onCard', { n: customer.stamps, target: customer.target })}</p>
              </div>
              {customer.rewards.map(r => (
                <p key={r.id} className="text-sm font-semibold text-green-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2" data-loyalty-reward="">
                  🎁 {r.expiresAt ? t('loyalty.rewardReady', { reward: r.label, date: dateText(r.expiresAt) }) : t('loyalty.rewardReadyNoDate', { reward: r.label })}
                </p>
              ))}
              <div className="space-y-2">
                {reward && (confirm === 'use' ? confirmRow(t('loyalty.confirmUse', { reward: reward.label }), 'use') : (
                  <button type="button" onClick={() => setConfirm('use')} className="w-full bg-orange-600 hover:bg-orange-700 text-white font-bold py-3 rounded-xl" data-loyalty-use="">{t('loyalty.useNow')}</button>
                ))}
                {confirm === 'add' ? confirmRow(t('loyalty.confirmAdd'), 'add') : confirm === 'remove' ? confirmRow(t('loyalty.confirmRemove'), 'remove') : (
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => setConfirm('add')} className="py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-800 hover:bg-slate-50" data-loyalty-add="">{t('loyalty.addStamp')}</button>
                    <button type="button" onClick={() => setConfirm('remove')} disabled={customer.stamps <= 0} className="py-2.5 rounded-xl border border-slate-200 font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed" data-loyalty-remove="">{t('loyalty.removeStamp')}</button>
                  </div>
                )}
                {opErr && <p className="text-sm text-red-600" data-loyalty-op-error="">{t('loyalty.actionFailed')}</p>}
              </div>
              <div>
                <p className="text-xs font-black tracking-wide text-slate-500 uppercase mb-2">{t('loyalty.history')}</p>
                {customer.history.length === 0 ? <p className="text-sm text-slate-500">{t('loyalty.noHistory')}</p> : (
                  <ul className="divide-y divide-slate-100" data-loyalty-history="">
                    {customer.history.map((h, i) => (
                      <li key={i} className="py-2 flex items-start justify-between gap-3" data-history-kind={h.kind}>
                        <span className="text-sm text-slate-800 min-w-0 break-words">{historyText(h)}</span>
                        <span className="text-xs text-slate-400 shrink-0 whitespace-nowrap">{whenText(h.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>)}
          </div>
        ) : (
          <>
            <div className="px-4 pt-3 space-y-3">
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('loyalty.search')} autoComplete="off"
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-400" data-loyalty-search="" />
              {!q && <div className="flex gap-2">{chip('today', t('loyalty.today'))}{chip('ready', t('loyalty.ready'))}{chip('all', t('loyalty.all'))}</div>}
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-2" data-loyalty-list="">
              {listErr ? <p className="text-sm text-slate-600 py-4">{t('loyalty.failed')}</p>
                : rows === null ? <p className="text-sm text-slate-500 py-4">{t('loyalty.loading')}</p>
                : rows.length === 0 ? <p className="text-sm text-slate-500 py-4" data-loyalty-empty="">{q ? t('loyalty.noMatch') : filter === 'today' ? t('loyalty.noneToday') : filter === 'ready' ? t('loyalty.noneReady') : t('loyalty.noneAll')}</p>
                : (
                  <ul className="divide-y divide-slate-100">
                    {rows.map(r => (
                      <li key={r.cardId}>
                        <button type="button" onClick={() => openCustomer({ cardId: r.cardId })} className="w-full text-left py-3 flex items-center gap-3 hover:bg-slate-50" data-loyalty-row={r.cardId}>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate">{r.name ?? r.contact ?? '—'}</p>
                            {r.name && r.contact && <p className="text-xs text-slate-500 truncate">{r.contact}</p>}
                          </div>
                          {r.ready && <span className="shrink-0 text-[11px] font-bold text-green-800 bg-green-100 rounded-full px-2 py-0.5" data-loyalty-ready-badge="">{t('loyalty.readyBadge')}</span>}
                          <span className="shrink-0 text-sm font-semibold text-slate-700 whitespace-nowrap">{t('loyalty.progress', { n: r.stamps, target: r.target })}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              {more && <p className="text-xs text-slate-500 py-2">{t('loyalty.more')}</p>}
            </div>
            <p className="px-4 py-3 border-t border-slate-100 text-xs text-slate-500" data-loyalty-footer="">{t('loyalty.footer')}</p>
          </>
        )}
      </div>
    </div>
  )
}
