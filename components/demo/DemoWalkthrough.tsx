'use client'
// components/demo/DemoWalkthrough.tsx — demo-2 (30 October 2026, docs/demo-2-report.md): the guided demo.
//
// ⛔ demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): STEP 2 IS THE REAL OPERATOR DASHBOARD (Dominic, 7 Dec, mockup
// approved) for the demo truck, showing only this tab's orders (components/demo/DemoBoard.tsx) — demo-kitchen-2 mounted the kitchen
// screen here. Phone: the dashboard full screen (?view=kitchen), its own header carrying a small "Demo" marker. Laptop: the order page
// in the phone frame on the left, the dashboard framed on the right (/try/<slug>/dashboard). The guide follows the dashboard's own
// buttons to Ready; the order then stays on the board as Ready and step 3 shows, unchanged.
//
// ⛔ demo-kitchen-4 (7 December 2026, docs/demo-kitchen-4-report.md): SCALED-BACK WORDING (Dominic approved it exactly) — only where
// things are and what to tap. No "Step N of 3", no banner on the laptop, "That's it" after Ready, and "Questions?" (components/demo/
// DemoQuestion.tsx) beside the next actions and on the "This demo has ended" page. The description of the steps below is demo-2's.
//
// THE THREE STEPS (as the approved "Demo walkthrough mockup" describes them — the mockup is a Claude artifact, not a repo
// file, so this follows the brief's words):
//   1 · order like one of your customers — the REAL demo order page (/trucks/<slug>/order), unchanged but for its demo
//       touches (banner sentence, step label, no email, the payment panel);
//   2 · it arrives in your kitchen — the visitor's own order on a kitchen screen, with "Start cooking";
//   3 · mark it ready — "Ready", then "Alex has just been told", and "Start free, keep my menu".
// ON A PHONE (< 1024px) the steps are pages: /try/<slug> sends the visitor to the order page; ordering brings them back
// to /try/<slug>?view=kitchen, the kitchen screen with a speech bubble above their order, then a bottom sheet.
// ON A LAPTOP (≥ 1024px) it is one page: the order page in a phone frame on the left, the kitchen screen on the right,
// a three-step bar across the top, and a closing band.
//
// 🔴 KEYED ON THE SLUG. This page talks to /api/demo/walkthrough by slug (the visitor's name for step 3, and the open/restart);
// the kitchen screen runs on the demo's dashboard token, resolved on the server and handed down as a prop — never in an
// address, a link or an email. Its buttons are the real screen's (/api/dashboard/action), counted server-side there.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { DemoBoard, type WalkStatus } from '@/components/demo/DemoBoard'   // demo-kitchen-3: the real dashboard (was the kitchen screen)
import { DemoGetStarted } from '@/components/DemoGetStarted'
import { DemoQuestion } from '@/components/demo/DemoQuestion'   // demo-kitchen-4: "Questions?"
import { useT, useTruckLocale } from '@/lib/i18n/use-t'
import type { TimeSettings } from '@/lib/time-utils'
import { demoWalkOrders, addDemoWalkOrder, clearDemoWalkOrders, demoEmailFor } from '@/lib/demo-board-build'
import '@/lib/i18n/catalog/demoWalk'
import '@/lib/i18n/catalog/demo'
import { FlowLogo } from '@/components/shared/FlowLogo'   // site-chrome-1: the focused flows' logo, linking home (inert in the app)

export const WIDE_QUERY = '(min-width: 1024px)'
const POLL_MS = 3000

export interface WalkOrder {
  orderKey: string; number: string; name: string; slot: string | null; status: string
  items: { name: string; quantity: number }[]; deals: { name: string }[]; createdAt: string | null
}
interface OpenInfo { source: 'landing' | 'outreach'; trialMonths: number | null; time: TimeSettings | null; truckName: string; extractionSource: string | null }
type Phase = 'loading' | 'ready' | 'gone' | 'error'

const subscribeWide = (fn: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const mq = window.matchMedia(WIDE_QUERY)
  mq.addEventListener('change', fn)
  return () => mq.removeEventListener('change', fn)
}
const readWide = () => (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(WIDE_QUERY).matches)

/** What the kitchen is waiting for next, for the newest order (or none). */
export function walkStep(order: WalkOrder | null): 1 | 2 | 3 | 4 {
  if (!order) return 1
  if (order.status === 'ready' || order.status === 'collected') return 4
  if (order.status === 'cooking') return 3
  return 2
}

export function DemoWalkthrough({ slug, kitchenToken = null, questionToken = null }: { slug: string; kitchenToken?: string | null; questionToken?: string | null }) {
  const t = useT('demoWalk')
  const [asking, setAsking] = useState(false)   // demo-kitchen-4: the "Questions?" sheet / modal is open
  const wide = useSyncExternalStore(subscribeWide, readWide, () => false)
  const [view, setView] = useState<'order' | 'kitchen'>('order')
  const [phase, setPhase] = useState<Phase>('loading')
  const [info, setInfo] = useState<OpenInfo | null>(null)
  const [orders, setOrders] = useState<WalkOrder[]>([])
  // demo-kitchen-2: the statuses the REAL kitchen screen reports (inline on the phone, posted by the framed one on a laptop) —
  // they move the step on the moment a button is pressed; the 3-second read below is the fallback and carries the name.
  const [live, setLive] = useState<WalkStatus[]>([])
  const [frameKey, setFrameKey] = useState(0)
  const [seenReady, setSeenReady] = useState<string | null>(null)   // laptop: the ready order whose phone overlay was dismissed
  const opened = useRef(false)
  const kitchenFrame = useRef<HTMLIFrameElement>(null)
  useTruckLocale(info?.time?.locale ?? null)

  // `?view=kitchen` — read after mount (no Suspense boundary for one optional string, as app/admin does).
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('view')
    if (v === 'kitchen') setView('kitchen')
  }, [])

  const post = useCallback((body: Record<string, unknown>) => fetch('/api/demo/walkthrough', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, ...body }),
  }), [slug])

  // ── open: a live service, the visit counted, the page's facts. A POST after load — never a GET side effect. ──
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    void (async () => {
      try {
        const res = await post({ action: 'open' })
        if (res.status === 410 || res.status === 404) { setPhase('gone'); return }
        const data = await res.json()
        if (!res.ok || !data?.ok) { setPhase('error'); return }
        if (data.restarted) clearDemoWalkOrders(slug)   // the restart wiped the old orders on the server
        setInfo({ source: data.source, trialMonths: data.trialMonths ?? null, time: data.time ?? null, truckName: data.truckName ?? '', extractionSource: data.extractionSource ?? null })
        setPhase('ready')
      } catch { setPhase('error') }
    })()
  }, [post, slug])

  // A phone that is not on the kitchen step goes to the real order page (step 1).
  useEffect(() => {
    if (phase === 'ready' && !wide && view === 'order') window.location.replace(`/trucks/${encodeURIComponent(slug)}/order`)
  }, [phase, wide, view, slug])

  // ── the visitor's orders: on load, on the order page's message (laptop), and every few seconds ──
  const refresh = useCallback(async () => {
    const keys = demoWalkOrders(slug)
    if (!keys.length) { setOrders([]); return }
    try {
      const res = await fetch(`/api/demo/walkthrough?slug=${encodeURIComponent(slug)}&orders=${keys.map(encodeURIComponent).join(',')}`, { cache: 'no-store' })
      const data = await res.json()
      if (res.ok && data?.ok && Array.isArray(data.orders)) setOrders(data.orders)
    } catch { /* the next tick tries again */ }
  }, [slug])
  useEffect(() => {
    if (phase !== 'ready') return
    void refresh()
    const id = setInterval(() => { void refresh() }, POLL_MS)
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return
      const d = e.data as { type?: string; orderKey?: string; orders?: WalkStatus[] } | null
      if (d?.type === 'hg-demo-order' && typeof d.orderKey === 'string') {
        addDemoWalkOrder(slug, d.orderKey); void refresh()
        // demo-kitchen-2: tell the framed kitchen screen straight away (it also notices the key itself).
        try { kitchenFrame.current?.contentWindow?.postMessage({ type: 'hg-demo-refresh' }, window.location.origin) } catch { /* it polls */ }
      }
      if (d?.type === 'hg-demo-status' && Array.isArray(d.orders)) setLive(d.orders)
    }
    window.addEventListener('message', onMsg)
    return () => { clearInterval(id); window.removeEventListener('message', onMsg) }
  }, [phase, refresh, slug])

  const latestRead = orders.length ? orders[orders.length - 1] : null
  const liveStatus = latestRead ? live.find(o => o.orderKey === latestRead.orderKey)?.status : undefined
  const latest = latestRead && liveStatus ? { ...latestRead, status: liveStatus } : latestRead
  const step = walkStep(latest)

  const months = info?.trialMonths ?? 0
  const startFree = (variant: 'sheet' | 'band') => (
    <DemoGetStarted
      slug={slug}
      prefillEmail={demoEmailFor(slug)}
      extractionSource={info?.extractionSource ?? null}
      setupLabel={variant === 'sheet' ? t('startFree', { months }) : t('bandStart')}
      trialMonths={months}
      onOpen={() => { void post({ action: 'event', event: 'signup_started' }).catch(() => undefined) }}
      className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-white font-black px-6 py-3 rounded-xl text-base shadow-sm"
    />
  )
  // demo-kitchen-4: "Questions?" — a link that opens the question sheet (phone) or modal (laptop).
  const questionsLink = (className = 'text-slate-700 font-bold underline underline-offset-2') => (
    <button type="button" onClick={() => setAsking(true)} className={className} data-questions-link>{t('questions')}</button>
  )
  const questionBox = asking ? <DemoQuestion slug={slug} renderToken={questionToken} variant={wide ? 'modal' : 'sheet'} onClose={() => setAsking(false)} /> : null

  if (phase === 'loading' || (phase === 'ready' && !wide && view === 'order')) {
    return <Centered><p className="text-slate-500 font-bold animate-pulse">{t('loading')}</p></Centered>
  }
  if (phase === 'gone') {
    return (
      <Centered>
        <div className="max-w-sm text-center" data-demo-gone>
          <h1 className="text-xl font-black text-slate-900">{t('goneTitle')}</h1>
          <a href="/" className="inline-block mt-5 bg-orange-600 hover:bg-orange-700 text-white font-black px-6 py-3 rounded-xl">{t('goneButton')}</a>
          <div className="mt-4">{questionsLink()}</div>
        </div>
        {questionBox}
      </Centered>
    )
  }
  if (phase === 'error' || !info) {
    return <Centered><ErrorLine slug={slug} text={t('failed')} back={t('backToMenu')} /></Centered>
  }

  // ── LAPTOP: one page, phone on the left, the REAL kitchen screen on the right ─────────────────────────────
  if (wide) {
    const showPhoneReady = !!latest && step === 4 && seenReady !== latest.orderKey
    return (
      <div className="min-h-dvh bg-slate-100 flex flex-col" data-walkthrough="wide">
        {/* site-chrome-1 (5 November 2026): the focused flows' logo-only header — the wordmark links home (inert in the app). */}
        <header className="bg-slate-900 px-4 py-3 shrink-0" data-flow-header><FlowLogo variant="header" /></header>
        {/* demo-kitchen-4: no demo banner here — the order page's strip says "Demo", the dashboard's header carries its marker. */}
        <StepBar step={step} labels={[t('barOrder'), t('barArrives'), t('barReady')]} />
        <div className="flex-1 w-full max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-[400px_1fr] gap-8 items-start">
          <div>
            <p className="text-xs font-black uppercase tracking-wide text-slate-500 mb-2">{t('phoneLabel')}</p>
            <div className="relative w-[390px] h-[760px] rounded-[2.5rem] border-[10px] border-slate-900 bg-white shadow-2xl overflow-hidden" data-phone-frame>
              <iframe key={frameKey} title={t('phoneLabel')} src={`/trucks/${encodeURIComponent(slug)}/order`} className="w-full h-full border-0" />
              {showPhoneReady && (
                <div className="absolute inset-0 bg-white flex flex-col items-center justify-center text-center px-6" data-phone-ready>
                  <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center text-3xl mb-4" aria-hidden>✓</div>
                  <p className="text-xl font-black text-slate-900">{t('phoneReadyTitle')}</p>
                </div>
              )}
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-wide text-slate-500 mb-2">{t('kitchenLabel')}</p>
            {/* demo-kitchen-3: the REAL dashboard, framed so it lays itself out at this panel's width. */}
            <div className="rounded-2xl border-[8px] border-slate-900 bg-slate-900 shadow-2xl overflow-hidden h-[760px]" data-kitchen>
              <iframe ref={kitchenFrame} title={t('kitchenLabel')} src={`/try/${encodeURIComponent(slug)}/dashboard`} className="w-full h-full border-0 bg-white rounded-lg" />
            </div>
          </div>
        </div>
        {step === 4 && (
          <div className="sticky bottom-0 z-10 bg-white border-t border-slate-200 shadow-[0_-8px_24px_rgba(15,23,42,0.08)]" data-walk-band>
            <div className="max-w-[1440px] mx-auto px-6 py-6 flex items-center justify-between gap-6">
              <p className="text-xl font-black text-slate-900">{t('thatsIt')}</p>
              <div className="flex items-center gap-5 shrink-0">
                {startFree('band')}
                <button type="button" onClick={() => { if (latest) setSeenReady(latest.orderKey); setFrameKey(k => k + 1) }}
                  className="text-slate-700 font-bold underline underline-offset-2">{t('orderAgain')}</button>
                {questionsLink()}
              </div>
            </div>
          </div>
        )}
        {questionBox}
      </div>
    )
  }

  // ── PHONE: the REAL dashboard full screen, the guide bubble on it, then the bottom sheet ───────────────────────
  // demo-kitchen-3: no separate header or demo banner — the dashboard's own header carries the HatchGrab mark and a small "Demo" marker.
  return (
    <div className="h-dvh bg-slate-900 flex flex-col overflow-hidden" data-walkthrough="phone">
      <div className="flex-1 min-h-0 relative bg-slate-50" data-kitchen>
        {kitchenToken
          ? <DemoBoard token={kitchenToken} slug={slug} mode="inline" onStatuses={setLive} />
          : <Centered><ErrorLine slug={slug} text={t('failed')} back={t('backToMenu')} /></Centered>}
      </div>
      {step === 4 && latest && (
        <div className="fixed inset-x-0 bottom-0 z-[70] bg-white rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.25)] px-5 pt-5"
          style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }} data-walk-sheet role="dialog" aria-label={t('thatsIt')}>
          <p className="text-xl font-black text-slate-900">{t('thatsIt')}</p>
          <div className="mt-4">{startFree('sheet')}</div>
          <div className="mt-3 flex items-center justify-center gap-6">
            <a href={`/trucks/${encodeURIComponent(slug)}/order`} className="text-slate-700 font-bold underline underline-offset-2">{t('tryAnother')}</a>
            {questionsLink()}
          </div>
        </div>
      )}
      {questionBox}
    </div>
  )
}

/** demo-kitchen-4: "Something went wrong. Try again." and "Back to the menu" (the demo's order page). */
function ErrorLine({ slug, text, back }: { slug: string; text: string; back: string }) {
  return (
    <div className="text-center" data-demo-error>
      <p className="text-slate-700 font-bold">{text}</p>
      <a href={`/trucks/${encodeURIComponent(slug)}/order`} target="_top" className="inline-block mt-3 text-slate-700 font-bold underline underline-offset-2">{back}</a>
    </div>
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-slate-50 flex items-center justify-center px-4">{children}</div>
}

function StepBar({ step, labels }: { step: 1 | 2 | 3 | 4; labels: [string, string, string] }) {
  return (
    <ol className="w-full bg-white border-b border-slate-200" data-step-bar>
      <div className="max-w-6xl mx-auto px-6 py-3 grid grid-cols-3 gap-3">
        {labels.map((label, i) => {
          const n = i + 1
          const state = step > n ? 'done' : step === n ? 'current' : 'next'
          return (
            <li key={label} data-state={state} className={`flex items-center gap-2 text-sm font-bold ${state === 'next' ? 'text-slate-400' : 'text-slate-900'}`}>
              <span className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-black ${state === 'done' ? 'bg-green-600 text-white' : state === 'current' ? 'bg-orange-600 text-white' : 'bg-slate-200 text-slate-500'}`}>
                {state === 'done' ? '✓' : n}
              </span>
              <span className="truncate">{label}</span>
            </li>
          )
        })}
      </div>
    </ol>
  )
}
