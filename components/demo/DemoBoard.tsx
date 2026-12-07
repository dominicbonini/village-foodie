'use client'
// components/demo/DemoBoard.tsx — demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): THE REAL OPERATOR DASHBOARD in the
// demo walkthrough, showing ONLY the orders the visitor placed in this tab. (It replaces demo-kitchen-2's kitchen-screen mount.)
//
// Dominic's decision (7 Dec, mockup approved): after ordering, the visitor lands on the real dashboard (/dashboard/<token>) for their
// demo truck. It is mounted as /kds/<kds_token> mounts the kitchen screen: the dashboard token resolved SERVER-SIDE from the slug
// (lib/demo-kitchen-token) and handed down as a prop — never in a page address, a link or an email. What a demo token can reach is
// still cut down by lib/demo-guard (demo-kitchen-2's allowlist and route guards, unchanged).
//
//   • ONLY THIS TAB'S ORDERS — the dashboard's `demoWalk` prop filters its board to the keys in lib/demo-board-build (normally one),
//     adds an order placed from its own Add order tab, and refetches the moment another key appears;
//   • THE GUIDE — demo-kitchen-4 (7 December 2026, Dominic's wording): ONE line, "Your order is here. Tap Ready to finish.", beside the
//     visitor's own card's Ready button (demo orders are auto-accepted, so Ready is the only step — Dominic kept it so, 7 Dec). "Ready"
//     is the button's own translated label, found by the card's id, so it follows the real dashboard in every language; no "Step 2 of
//     3", no title. It never takes a tap (pointer-events: none) — the visitor presses the real button. After Ready the order stays on
//     the board as Ready, and the walkthrough shows "That's it";
//   • inline (phone, /try/<slug>?view=kitchen) it reports the statuses to the walkthrough directly; framed (laptop, /try/<slug>/dashboard
//     inside the walkthrough's right-hand panel) it posts them to the parent page.
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import DashboardPage from '@/app/(app)/dashboard/[token]/page'
import { demoWalkOrders, addDemoWalkOrder } from '@/lib/demo-board-build'
import type { DemoWalk } from '@/lib/demo-walk'
import { orderAnchorId } from '@/components/dashboard/helpers'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/demoWalk'
import '@/lib/i18n/catalog/demo'
import '@/lib/i18n/catalog/orderCard'

export type WalkStatus = { orderKey: string; status: string }
const KEY_POLL_MS = 1500
const BUBBLE_W = 300

/** The order's status → does the guide point at its Ready button? (demo-kitchen-4: Ready only — an unconfirmed order, which a demo
 *  never has as demos are set up, gets no bubble rather than words that would not fit it.) */
export function guideTarget(status: string | null): 'ready' | null {
  if (status === 'confirmed' || status === 'modified' || status === 'cooking') return 'ready'
  return null
}

export function DemoBoard({ token, slug, mode, refreshSignal = 0, onStatuses }: {
  token: string; slug: string; mode: 'inline' | 'frame'; refreshSignal?: number; onStatuses?: (s: WalkStatus[]) => void
}) {
  const t = useT('demoWalk')
  const tDemo = useT('demo')
  const tCard = useT('orderCard')
  const [bump, setBump] = useState(0)
  const [statuses, setStatuses] = useState<WalkStatus[]>([])
  const [keys, setKeys] = useState<string[]>([])
  const lastKeys = useRef('')
  const box = useRef<HTMLDivElement>(null)

  // Another order in this tab → refetch now. The order page writes the key to the tab's sessionStorage (shared with a same-origin
  // frame); the framed board also hears the parent's nudge.
  useEffect(() => {
    const check = () => {
      const k = demoWalkOrders(slug).join(',')
      if (k !== lastKeys.current) { lastKeys.current = k; setKeys(k ? k.split(',') : []); setBump(b => b + 1) }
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

  const walk = useMemo<DemoWalk>(() => ({
    orderKeys: () => demoWalkOrders(slug),
    addOrderKey: (k: string) => { addDemoWalkOrder(slug, k); lastKeys.current = demoWalkOrders(slug).join(','); setKeys(demoWalkOrders(slug)); setBump(b => b + 1) },
    refreshSignal: bump + refreshSignal,
    onOrders: report,
    marker: tDemo('marker'),
    noOrders: t('noOrders'),
  }), [slug, bump, refreshSignal, report, tDemo, t])

  // The newest of this tab's orders that the board holds.
  const newest = [...keys].reverse().map(k => statuses.find(s => s.orderKey === k)).find(Boolean) ?? null
  const target = guideTarget(newest?.status ?? null)
  const label = target === 'ready' ? tCard('ready') : null

  // The page reads its token from `params`, as Next hands it to every page: a resolved promise, made once per token (a new one each
  // render would suspend for ever).
  const params = useMemo(() => Promise.resolve({ token }), [token])

  return (
    <div ref={box} className="relative w-full h-full" data-demo-board={mode}>
      <Suspense fallback={null}>
        <DashboardPage params={params} demoWalk={walk} />
      </Suspense>
      {label && newest && <GuideBubble container={box} cardId={orderAnchorId(newest.orderKey, true)} buttonLabel={label} body={t('boardGuide', { button: label })} />}
    </div>
  )
}

/** A speech bubble beside the button whose text carries `buttonLabel`, inside the card `cardId`; re-measured as the board moves. */
function GuideBubble({ container, cardId, buttonLabel, body }: {
  container: React.RefObject<HTMLDivElement | null>; cardId: string; buttonLabel: string; body: string
}) {
  const bubble = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top: number; arrowX: number; below: boolean } | null>(null)

  // Measured in an effect (never during render): at once, then every 250 ms and on any scroll or resize.
  useEffect(() => {
    const measure = () => {
      const root = container.current
      const card = root ? root.ownerDocument.getElementById(cardId) : null
      const btn = card ? Array.from(card.querySelectorAll('button')).find(b => (b.textContent ?? '').includes(buttonLabel) && b.offsetParent !== null) : null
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
    const firstRun = setTimeout(measure, 0)
    const id = setInterval(measure, 250)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => { clearTimeout(firstRun); clearInterval(id); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true) }
  }, [container, cardId, buttonLabel])

  return (
    <div ref={bubble} data-speech-bubble aria-live="polite"
      className="fixed z-[60] pointer-events-none bg-white rounded-2xl px-4 py-3 shadow-[0_8px_30px_rgba(15,23,42,0.28)] ring-2 ring-orange-500"
      style={{ width: Math.min(BUBBLE_W, typeof window === 'undefined' ? BUBBLE_W : window.innerWidth - 24), left: pos?.left ?? -9999, top: pos?.top ?? -9999, visibility: pos ? 'visible' : 'hidden' }}>
      <p className="text-sm font-bold text-slate-900">{body}</p>
      {pos && <span aria-hidden className={`absolute w-4 h-4 bg-white rotate-45 ${pos.below ? '-top-2 border-l-2 border-t-2' : '-bottom-2 border-r-2 border-b-2'} border-orange-500`} style={{ left: pos.arrowX - 8 }} />}
    </div>
  )
}
