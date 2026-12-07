'use client'
// components/demo/DemoKitchen.tsx — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): THE REAL KITCHEN SCREEN
// in the demo walkthrough, showing ONLY the orders the visitor placed in this tab.
//
// Dominic's decision (7 Dec, option 2 of docs/demo-kitchen-1-report.md): after ordering, the visitor sees the REAL kitchen
// screen (KDS) for their demo truck — not the cut-down card demo-2 drew. It is mounted exactly as /kds/<kds_token> mounts it:
// the dashboard token resolved SERVER-SIDE from the slug and handed down as a prop (app/(app)/try/[slug]/page.tsx and
// …/kitchen/page.tsx). 🔴 The token is never in a page address, a link or an email; for demo trucks only, it does travel in
// the kitchen screen's API request URLs (accepted, 7 Dec). What a demo token can reach is cut down to the demo's own kitchen,
// orders and menu (lib/demo-guard: the Manage allowlist and the token-route guards).
//
//   • ONLY THIS TAB'S ORDERS — the screen's `demoWalk` prop filters its board to the keys in lib/demo-board-build
//     (normally one), and refetches the moment another key appears (the visitor ordered again);
//   • THE GUIDE — "Step 2 of 3", a speech bubble pointing at the card's own Start cooking button, then at Ready. It finds the
//     button by the card's own translated label, so it follows the real screen in every language, and it never takes a tap
//     (pointer-events: none) — the visitor presses the real button;
//   • inline (phone, /try/<slug>?view=kitchen) it reports the order statuses to the walkthrough directly; framed (laptop,
//     /try/<slug>/kitchen inside the walkthrough's right-hand panel) it posts them to the parent page.
// In the walkthrough the screen itself hides what would end the demo or leave it (kds/page.tsx, `inWalk`).
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import KdsPage from '@/app/(app)/dashboard/[token]/kds/page'
import { demoWalkOrders } from '@/lib/demo-board-build'
import type { DemoWalkKitchen } from '@/lib/demo-walk-kitchen'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/demoWalk'
import '@/lib/i18n/catalog/orderCard'

export type WalkStatus = { orderKey: string; status: string }
const KEY_POLL_MS = 1500
const BUBBLE_W = 300

/** Which button the guide points at for the newest order: Start cooking, then Ready, then nothing. */
export function guideTarget(status: string | null): 'start' | 'ready' | null {
  if (status === 'confirmed' || status === 'modified') return 'start'
  if (status === 'cooking') return 'ready'
  return null
}

export function DemoKitchen({ token, slug, mode, refreshSignal = 0, onStatuses }: {
  token: string; slug: string; mode: 'inline' | 'frame'; refreshSignal?: number; onStatuses?: (s: WalkStatus[]) => void
}) {
  const t = useT('demoWalk')
  const tCard = useT('orderCard')
  const [bump, setBump] = useState(0)
  const [statuses, setStatuses] = useState<WalkStatus[]>([])
  const [keys, setKeys] = useState<string[]>([])
  const lastKeys = useRef('')
  const box = useRef<HTMLDivElement>(null)

  // Another order in this tab → refetch now (the screen's own poll is a minute). The order page writes the key to the
  // tab's sessionStorage, which a same-origin frame shares; the framed kitchen also hears the parent's nudge.
  useEffect(() => {
    const check = () => {
      const keys = demoWalkOrders(slug).join(',')
      if (keys !== lastKeys.current) { lastKeys.current = keys; setKeys(keys ? keys.split(',') : []); setBump(b => b + 1) }
    }
    check()
    const id = setInterval(check, KEY_POLL_MS)
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      if ((e.data as { type?: string } | null)?.type === 'hg-demo-refresh') setBump(b => b + 1)
    }
    window.addEventListener('message', onMsg)
    return () => { clearInterval(id); window.removeEventListener('message', onMsg) }
  }, [slug])

  const report = useCallback((orders: WalkStatus[]) => {
    setStatuses(orders)
    if (mode === 'frame') {
      try { window.parent.postMessage({ type: 'hg-demo-status', orders }, window.location.origin) } catch { /* the parent also polls */ }
    } else {
      onStatuses?.(orders)
    }
  }, [mode, onStatuses])

  const walk = useMemo<DemoWalkKitchen>(() => ({
    orderKeys: () => demoWalkOrders(slug),
    refreshSignal: bump + refreshSignal,
    onOrders: report,
  }), [slug, bump, refreshSignal, report])

  // The newest of this tab's orders that the screen holds.
  const newest = [...keys].reverse().map(k => statuses.find(s => s.orderKey === k)).find(Boolean) ?? null
  const target = guideTarget(newest?.status ?? null)
  const label = target === 'start' ? tCard('startCooking') : target === 'ready' ? tCard('ready') : null

  return (
    <div ref={box} className="relative w-full h-full" data-demo-kitchen={mode}>
      <Suspense fallback={null}>
        <KdsPage token={token} demoWalk={walk} />
      </Suspense>
      {label && <GuideBubble container={box} buttonLabel={label} step={t('step2')}
        title={target === 'start' ? t('bubbleTitle') : null} body={target === 'start' ? t('bubbleArrived') : t('bubbleReady')} />}
    </div>
  )
}

/** A speech bubble beside the real button whose text is `buttonLabel`, re-measured as the screen moves. Hidden until found. */
function GuideBubble({ container, buttonLabel, step, title, body }: {
  container: React.RefObject<HTMLDivElement | null>; buttonLabel: string; step: string; title: string | null; body: string
}) {
  const bubble = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; arrowX: number; below: boolean } | null>(null)

  // Measured in an effect (never during render): at once, then every 250 ms and on any scroll or resize — the real screen
  // moves its card as orders arrive, so the bubble follows it.
  useEffect(() => {
    const measure = () => {
      const root = container.current
      if (!root) return
      const btn = Array.from(root.querySelectorAll('button')).find(b => b.textContent?.trim() === buttonLabel && b.offsetParent !== null)
      if (!btn) { setPos(p => (p ? null : p)); return }
      const r = btn.getBoundingClientRect()
      const vw = window.innerWidth, vh = window.innerHeight
      const w = Math.min(BUBBLE_W, vw - 24)
      const h = bubble.current?.offsetHeight ?? 120
      const cx = r.left + r.width / 2
      const left = Math.max(12, Math.min(vw - w - 12, cx - w / 2))
      const below = r.bottom + 14 + h <= vh - 8 || r.top - 14 - h < 8
      const top = below ? r.bottom + 14 : r.top - 14 - h
      const next = { left, top, arrowX: Math.max(18, Math.min(w - 18, cx - left)), below }
      setPos(p => (p && p.left === next.left && p.top === next.top && p.arrowX === next.arrowX && p.below === next.below ? p : next))
    }
    const first = setTimeout(measure, 0)
    const id = setInterval(measure, 250)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => { clearTimeout(first); clearInterval(id); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true) }
  }, [container, buttonLabel])

  return (
    <div ref={bubble} data-speech-bubble aria-live="polite"
      className="fixed z-[60] pointer-events-none bg-white rounded-2xl px-4 py-3 shadow-[0_8px_30px_rgba(15,23,42,0.28)] ring-2 ring-orange-500"
      style={{ width: Math.min(BUBBLE_W, typeof window === 'undefined' ? BUBBLE_W : window.innerWidth - 24), left: pos?.left ?? -9999, top: pos?.top ?? -9999, visibility: pos ? 'visible' : 'hidden' }}>
      <p className="text-[11px] font-black uppercase tracking-wide text-orange-600">{step}</p>
      {title && <p className="text-base font-black text-slate-900 mt-0.5">{title}</p>}
      <p className="text-sm text-slate-700 mt-1">{body}</p>
      {pos && <span aria-hidden className={`absolute w-4 h-4 bg-white rotate-45 ${pos.below ? '-top-2 border-l-2 border-t-2' : '-bottom-2 border-r-2 border-b-2'} border-orange-500`} style={{ left: pos.arrowX - 8 }} />}
    </div>
  )
}
