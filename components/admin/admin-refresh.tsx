'use client'
// components/admin/admin-refresh.tsx — admin-access-refresh (23 December 2026, docs/admin-access-refresh-report.md): Admin's lists
// reload themselves. Each tab that loads a list REGISTERS its loader (useAdminRefresh); the admin page hosts the schedule
// (useAdminRefreshHost) and runs the CURRENT tab's loaders:
//   • when the page becomes visible again (visibilitychange; the native app's resume; a page restored from the back-forward cache);
//   • when that tab is selected (a tab mounted by the switch has just loaded itself, so it is not asked again);
//   • every 60 s while the page is visible (the timer stops while hidden and restarts, after a reload, when it is visible again);
//   • at once from the header's Refresh button (AdminRefreshButton), which shows a brief loading state.
// 🔴 A REGISTERED LOADER MUST BE QUIET: it keeps what is on screen while it asks, keeps the list if the request fails (no error
//    replacing it, no alert), and touches no filter, selection, open item or draft — every tab's `silent` path does exactly that.
//    Requests go out exactly as each tab's own first load sends them (no-store / the native Bearer where it already did).
// One run per tab at a time: a trigger while that tab's loaders are still running waits for the same run.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react'
import { onAppResume } from '@/lib/native/app'

export type AdminRefreshReason = 'interval' | 'visible' | 'tab' | 'button'
type Loader = (reason: AdminRefreshReason) => unknown
type Entry = { fn: MutableRefObject<Loader>; since: number }
export type AdminRefreshRegistry = { register: (tab: string, fn: MutableRefObject<Loader>) => () => void }

export const ADMIN_REFRESH_MS = 60_000
/** A tab that registered this recently was mounted by the switch itself and has just loaded — the switch does not ask it again. */
const FRESH_MS = 1_500
/** The button's loading state lasts at least this long, so a fast answer still reads as "it refreshed". */
const MIN_BUSY_MS = 400

const Ctx = createContext<AdminRefreshRegistry | null>(null)
export const AdminRefreshProvider = Ctx.Provider

/** A tab component: run `fn` whenever Admin refreshes `tab`. The latest `fn` is always the one called. */
export function useAdminRefresh(tab: string, fn: Loader) {
  const reg = useContext(Ctx)
  useRegisterAdminRefresh(reg, tab, fn)
}

/** The same, for loaders that live in the admin page itself (it hosts the registry, so it cannot read the context). */
export function useRegisterAdminRefresh(reg: AdminRefreshRegistry | null, tab: string, fn: Loader) {
  const ref = useRef<Loader>(fn)
  useEffect(() => { ref.current = fn })
  useEffect(() => (reg ? reg.register(tab, ref) : undefined), [reg, tab])
}

export function useAdminRefreshHost(activeTab: string) {
  const entries = useRef(new Map<string, Set<Entry>>())
  const running = useRef(new Map<string, Promise<void>>())
  const activeRef = useRef(activeTab)
  useEffect(() => { activeRef.current = activeTab }, [activeTab])
  const [busy, setBusy] = useState(false)

  const registry = useMemo<AdminRefreshRegistry>(() => ({
    register(tab, fn) {
      const e: Entry = { fn, since: Date.now() }
      let set = entries.current.get(tab)
      if (!set) { set = new Set(); entries.current.set(tab, set) }
      set.add(e)
      return () => { set.delete(e) }
    },
  }), [])

  const run = useCallback((tab: string, reason: AdminRefreshReason): Promise<void> => {
    const current = running.current.get(tab)
    if (current) return current
    const now = Date.now()
    const due = [...(entries.current.get(tab) ?? [])].filter(e => reason !== 'tab' || now - e.since > FRESH_MS)
    if (!due.length) return Promise.resolve()
    const p = Promise.allSettled(due.map(e => Promise.resolve().then(() => e.fn.current(reason))))
      .then(() => undefined)
      .finally(() => { running.current.delete(tab) })
    running.current.set(tab, p)
    return p
  }, [])

  // Selecting a tab refreshes it (not on the page's first render — every tab loads itself when it mounts).
  const firstTab = useRef(true)
  useEffect(() => {
    if (firstTab.current) { firstTab.current = false; return }
    void run(activeTab, 'tab')
  }, [activeTab, run])

  // Visible again → refresh now and restart the 60 s timer; hidden → the timer stops.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null
    const stop = () => { if (timer !== null) { clearInterval(timer); timer = null } }
    const start = () => {
      stop()
      timer = setInterval(() => { if (document.visibilityState === 'visible') void run(activeRef.current, 'interval') }, ADMIN_REFRESH_MS)
    }
    const resumed = () => { if (document.visibilityState !== 'visible') return; void run(activeRef.current, 'visible'); start() }
    const onVisibility = () => { if (document.visibilityState === 'visible') resumed(); else stop() }
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) resumed() }
    if (document.visibilityState === 'visible') start()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onPageShow)
    const offResume = onAppResume(resumed)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onPageShow)
      offResume()
    }
  }, [run])

  const refreshNow = useCallback(async () => {
    setBusy(true)
    const t0 = Date.now()
    try { await run(activeRef.current, 'button') } finally {
      const left = MIN_BUSY_MS - (Date.now() - t0)
      if (left > 0) await new Promise(r => setTimeout(r, left))
      setBusy(false)
    }
  }, [run])

  return { registry, busy, refreshNow }
}

/** The header's one Refresh button (Admin only — it is rendered by the admin page alone). */
export function AdminRefreshButton({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy}
      title="Reload this tab now"
      data-admin-refresh
      className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-300 hover:text-white hover:bg-white/10 disabled:opacity-70 transition-colors shrink-0"
    >
      <svg aria-hidden className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5M5.6 15a7 7 0 0 0 12.3 2.1M18.4 9A7 7 0 0 0 6.1 6.9" />
      </svg>
      {busy ? 'Refreshing…' : 'Refresh'}
    </button>
  )
}
