'use client'
// components/admin/TruckPartnerCode.tsx — partner-code-admin-1 (15 December 2026, docs/partner-code-admin-1-report.md): Admin ›
// Trucks › Edit › "Partner code". Shows the truck's partner code (its partner, its deal, how and when it was attached, or "None"),
// lets Admin attach / change it (search the codes by code or partner name; each shows its partner, deal and whether it is expired,
// used up or switched off) or remove it, and shows the last change. Saved on its own — not by the pop-up's Save button.
// 🔴 Attribution only (lib/partner-code-admin.ts): the code's offer is not applied, no redemption is recorded, no use is counted.
// Admin only, so its words are English (35.an-20).
import { useEffect, useMemo, useState } from 'react'
import { nativeAuthHeader } from '@/lib/native/session'
import { whenUK } from '@/lib/admin-format'
import { dealTextEn } from '@/lib/partner-codes'
import { adminCodeFlags, codeMatches, changeLine, FLAG_LABEL, type AdminCodeOption, type TruckPartnerCodeView } from '@/lib/partner-code-admin'

async function fetchView(truckId: string): Promise<{ view: TruckPartnerCodeView | null; error: string | null }> {
  const r = await fetch(`/api/admin/truck-partner-code?truckId=${encodeURIComponent(truckId)}`, { headers: { ...await nativeAuthHeader() } }).catch(() => null)
  const j = await r?.json().catch(() => null) as { view?: TruckPartnerCodeView; error?: string } | null
  if (!r?.ok || !j?.view) return { view: null, error: j?.error ?? 'The partner code could not be read.' }
  return { view: j.view, error: null }
}

const dayUK = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))

function Flags({ c, today }: { c: AdminCodeOption; today: string }) {
  const flags = adminCodeFlags(c, today)
  return <>{flags.map(f => (
    <span key={f} data-partner-code-flag={f} className="ml-1.5 text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-300">{FLAG_LABEL[f]}</span>
  ))}</>
}

export function TruckPartnerCode({ truckId, planName, onChanged }: {
  truckId: string
  /** A plan key → its name (the page's plan catalogue), for the deal's wording. */
  planName: (key: string) => string
  /** Called after a save with the truck's code text (or null), so the trucks table's 🤝 badge follows at once. */
  onChanged?: (code: string | null) => void
}) {
  const [view, setView] = useState<TruckPartnerCodeView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [mode, setMode] = useState<'view' | 'pick' | 'remove'>('view')
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    void fetchView(truckId).then(r => { if (live) { setView(r.view); setError(r.error) } })
    return () => { live = false }
  }, [truckId])

  const deal = (c: AdminCodeOption) => dealTextEn(c, planName)
  const shown = useMemo(() => (view?.options ?? []).filter(c => codeMatches(c, query)), [view, query])
  const current = view?.current ?? null
  const today = view?.today ?? new Date().toISOString().slice(0, 10)

  const save = async (codeId: string | null) => {
    if (!view) return
    setBusy(true); setError(null)
    const r = await fetch('/api/admin/truck-partner-code', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
      body: JSON.stringify({ truckId, codeId, expectedCodeId: current?.id ?? null, note: note.trim() || null }),
    }).catch(() => null)
    const j = await r?.json().catch(() => null) as { ok?: boolean; view?: TruckPartnerCodeView | null; error?: string } | null
    setBusy(false)
    if (!r?.ok || !j?.ok) { setError(j?.error ?? 'The partner code could not be saved.'); return }
    const next = j.view ?? (await fetchView(truckId)).view
    setView(next); setMode('view'); setPicked(null); setQuery(''); setNote('')
    onChanged?.(next?.current?.code ?? null)
  }

  const BTN = 'text-xs px-3 py-1.5 border rounded-lg disabled:opacity-50'
  return (
    <div className="border border-slate-200 rounded-xl p-3 space-y-2" data-partner-code>
      <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Partner code</p>
      {!view && !error && <p className="text-xs text-slate-400">Loading…</p>}
      {view && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="text-sm min-w-0" data-partner-code-current={current?.code ?? 'none'}>
            {current ? (
              <>
                <p>
                  <span className="font-mono font-bold text-slate-900">{current.code}</span>
                  <span className="text-slate-600"> · {current.partnerName}</span>
                  <Flags c={current} today={today} />
                </p>
                <p className="text-xs text-slate-500">{deal(current)}</p>
                <p className="text-xs text-slate-500" data-partner-code-attached={current.attached.how}>
                  {current.attached.how === 'admin' && current.attached.at ? `Attached ${dayUK(current.attached.at)} in Admin${current.attached.by ? ` by ${current.attached.by}` : ''}`
                    : current.attached.how === 'signup' && current.attached.at ? `Attached at signup, ${dayUK(current.attached.at)}`
                    : 'Attached (date not recorded)'}
                </p>
              </>
            ) : <p className="text-slate-500">None</p>}
          </div>
          {mode === 'view' && (
            <div className="flex gap-2 shrink-0">
              <button type="button" className={`${BTN} border-teal-200 text-teal-700 hover:bg-teal-50`} onClick={() => { setMode('pick'); setPicked(current?.id ?? null) }}>{current ? 'Change' : 'Attach a code'}</button>
              {current && <button type="button" className={`${BTN} border-red-200 text-red-700 hover:bg-red-50`} onClick={() => setMode('remove')}>Remove</button>}
            </div>
          )}
        </div>
      )}

      {view && mode === 'pick' && (
        <div className="space-y-2" data-partner-code-picker>
          <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by code or partner" autoFocus
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
          <div className="max-h-56 overflow-y-auto border border-slate-100 rounded-lg divide-y divide-slate-100">
            {shown.map(c => (
              <button key={c.id} type="button" onClick={() => setPicked(c.id)} data-partner-code-option={c.code}
                className={`w-full text-left px-3 py-2 text-xs hover:bg-slate-50 ${picked === c.id ? 'bg-teal-50 ring-1 ring-inset ring-teal-300' : ''}`}>
                <span className="font-mono font-bold text-slate-900">{c.code}</span>
                <span className="text-slate-600"> · {c.partnerName}</span>
                <Flags c={c} today={today} />
                {current?.id === c.id && <span className="ml-1.5 text-[10px] text-slate-400">(current)</span>}
                <span className="block text-slate-500">{deal(c)}{c.maxUses !== null ? ` · ${c.uses} of ${c.maxUses} uses` : ` · ${c.uses} use${c.uses === 1 ? '' : 's'}`}{c.validUntil ? ` · until ${c.validUntil}` : ''}</span>
              </button>
            ))}
            {!shown.length && <p className="px-3 py-2 text-xs text-slate-500">{view.options.length ? 'No code matches.' : 'No partner codes yet. Create one in Admin › Partners.'}</p>}
          </div>
          <input type="text" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Note (optional), e.g. why"
            className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-orange-400" />
          <div className="flex gap-2">
            <button type="button" disabled={busy || !picked || picked === current?.id} onClick={() => save(picked)}
              className={`${BTN} border-teal-600 bg-teal-600 text-white hover:bg-teal-700`}>{busy ? 'Saving…' : 'Save partner code'}</button>
            <button type="button" disabled={busy} onClick={() => { setMode('view'); setPicked(null); setQuery(''); setNote('') }} className={`${BTN} border-slate-200 text-slate-600`}>Cancel</button>
          </div>
        </div>
      )}

      {view && mode === 'remove' && current && (
        <div className="border border-red-200 bg-red-50 rounded-lg p-2 space-y-2" data-partner-code-remove>
          <p className="text-xs text-red-800">Remove <b className="font-mono">{current.code}</b>? This truck stops counting toward {current.partnerName}&apos;s commission.</p>
          <input type="text" value={note} onChange={e => setNote(e.target.value)} maxLength={500} placeholder="Note (optional), e.g. why"
            className="w-full border border-red-200 bg-white rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-orange-400" />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => save(null)} className={`${BTN} border-red-600 bg-red-600 text-white hover:bg-red-700`}>{busy ? 'Removing…' : 'Remove partner code'}</button>
            <button type="button" disabled={busy} onClick={() => { setMode('view'); setNote('') }} className={`${BTN} border-slate-200 text-slate-600`}>Cancel</button>
          </div>
        </div>
      )}

      <p className="text-[10px] text-slate-400">Links this truck to the partner for commission. Doesn&apos;t apply the code&apos;s offer.</p>
      {view?.lastChange && (
        <p className="text-[10px] text-slate-500" data-partner-code-last>
          Last change: {changeLine(view.lastChange, whenUK)}{view.lastChange.note ? ` — “${view.lastChange.note}”` : ''}
        </p>
      )}
      {error && <p className="text-xs text-red-600" data-partner-code-error>{error}</p>}
    </div>
  )
}
