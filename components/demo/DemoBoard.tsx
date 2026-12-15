'use client'
// components/demo/DemoBoard.tsx — demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): the walkthrough's board is the REAL
// operator dashboard (app/(app)/dashboard/[token]/page.tsx) for the demo truck, in its walkthrough mode (`demoWalk`): only the orders
// THIS tab placed, no setup, no way out of the demo.
//
// ⛔ demo-v3-1 (14 December 2026, docs/demo-v3-1-report.md — Dominic's approved mockups "Demo – phone" and "Demo – laptop or tablet"):
//   • no guide bubble (demo-kitchen-4's "Your order is here. Tap Ready to finish." is gone) — the real product, nothing explaining it;
//   • `cards` (the phone's "Your screen"): only the order cards, each with only Ready (lib/demo-walk cardsOnly);
//   • the empty board says "Waiting for your first order";
//   • the walkthrough's extra order ("Sam", lib/demo-companion) slides in with an orange outline that fades: its key is read from this
//     tab's record (lib/demo-board-build demoCompanion) and flashed once, for about 3 s, the first time it shows.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DashboardPage from '@/app/(app)/dashboard/[token]/page'
import { demoWalkOrders, addDemoWalkOrder, demoCompanion } from '@/lib/demo-board-build'
import type { DemoWalk } from '@/lib/demo-walk'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/demoWalk'
import '@/lib/i18n/catalog/demo'
import '@/lib/i18n/catalog/orderCard'

export type WalkStatus = { orderKey: string; status: string }
const KEY_POLL_MS = 1500
const FLASH_MS = 3400

export function DemoBoard({ token, slug, mode, cards = false, refreshSignal = 0, onStatuses }: {
  token: string; slug: string; mode: 'inline' | 'frame'; cards?: boolean; refreshSignal?: number; onStatuses?: (s: WalkStatus[]) => void
}) {
  const t = useT('demoWalk')
  const tDemo = useT('demo')
  const [bump, setBump] = useState(0)
  const lastKeys = useRef('')
  const [flashKey, setFlashKey] = useState<string | null>(null)
  const flashed = useRef<Set<string>>(new Set())

  useEffect(() => {
    let flashTimer: ReturnType<typeof setTimeout> | null = null
    const check = () => {
      const keys = demoWalkOrders(slug)
      const k = keys.join(',')
      if (k !== lastKeys.current) { lastKeys.current = k; setBump(b => b + 1) }
      // The extra order: flash it once, the first time its key is on this tab's board.
      const extra = demoCompanion(slug)?.key ?? null
      if (extra && keys.includes(extra) && !flashed.current.has(extra)) {
        flashed.current.add(extra)
        setFlashKey(extra)
        if (flashTimer) clearTimeout(flashTimer)
        flashTimer = setTimeout(() => setFlashKey(null), FLASH_MS)
      }
    }
    check()
    const id = setInterval(check, KEY_POLL_MS)
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      if ((e.data as { type?: string } | null)?.type === 'hg-demo-refresh') { check(); setBump(b => b + 1) }
    }
    window.addEventListener('message', onMsg)
    return () => { clearInterval(id); if (flashTimer) clearTimeout(flashTimer); window.removeEventListener('message', onMsg) }
  }, [slug])

  const report = useCallback((orders: WalkStatus[]) => {
    if (mode === 'frame') {
      try { window.parent.postMessage({ type: 'hg-demo-status', orders }, window.location.origin) } catch { /* the parent also polls */ }
    } else {
      onStatuses?.(orders)
    }
  }, [mode, onStatuses])

  const walk = useMemo<DemoWalk>(() => ({
    orderKeys: () => demoWalkOrders(slug),
    addOrderKey: (k: string) => { addDemoWalkOrder(slug, k); lastKeys.current = demoWalkOrders(slug).join(','); setBump(b => b + 1) },
    refreshSignal: bump + refreshSignal,
    onOrders: report,
    marker: tDemo('marker'),
    noOrders: t('waitingFirst'),
    cardsOnly: cards,
    flashKey,
  }), [slug, bump, refreshSignal, report, tDemo, t, cards, flashKey])

  const params = useMemo(() => Promise.resolve({ token }), [token])

  return (
    <div className="relative w-full h-full" data-demo-board={mode} data-demo-cards={cards ? '' : undefined}>
      <Suspense fallback={null}>
        <DashboardPage params={params} demoWalk={walk} />
      </Suspense>
    </div>
  )
}
