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
//
// ⛔ demo-v3-1 (14 December 2026, docs/demo-v3-1-report.md): REBUILT TO DOMINIC'S APPROVED MOCKUPS ("Demo – phone", "Demo – laptop or
// tablet"). The demo shows the real product; the only extras are the demo banner / top bar, the closing sheet / band and the one extra
// order. No step bars, guide bubbles, "Order from…" titles, payment wording or explanations anywhere.
//   PHONE (below WIDE_QUERY): the real order page with a 44px "Demo · Customer view" banner → "Your screen": the same banner reading
//     "Demo · Your screen" and ONLY the order cards (the real OrderCard, only Ready) → about 4 s after their order shows, the extra order
//     ("Sam", lib/demo-companion) slides in under it with an orange outline that fades → after Ready, the bottom sheet: "Your ordering
//     system is ready", "Start free – N months free", "No card needed", "Email me the link" + Send, "Try another order" · "Questions?".
//   LAPTOP / TABLET: a top bar (logo, "DEMO", "Start free – N months free →"), "Customer's phone" (the order page framed, no banner of
//     its own) and "Your dashboard" (the real dashboard: Orders and + Add order only, real Edit / Cancel / Ready); after Ready the phone
//     shows "Order ready" and the band slides up: "Your ordering system is ready" · Start free (with "No card needed") · "Order again" ·
//     "Email me the link" (opens the box) · "Questions?".
//   The email moved here from before the upload: "Email me the link" (EmailLinkBox) → /api/demo/walkthrough 'email' — stored on the
//   demo, the existing link email sent, remembered in this tab for the Start free prefill and Questions?, then "Sent".
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import DemoAdminMenu from '@/components/admin/DemoAdminMenu'   // admin-access-refresh
import { DemoBoard, type WalkStatus } from '@/components/demo/DemoBoard'   // demo-kitchen-3: the real dashboard (was the kitchen screen)
import { DemoGetStarted } from '@/components/DemoGetStarted'
import { DemoQuestion } from '@/components/demo/DemoQuestion'   // demo-kitchen-4: "Questions?"
import { useT, useTruckLocale, useAppLocale } from '@/lib/i18n/use-t'
import { demoBannerLabel } from '@/lib/demo-banner'
import type { TimeSettings } from '@/lib/time-utils'
import { demoWalkOrders, addDemoWalkOrder, clearDemoWalkOrders, demoEmailFor, rememberDemoEmail, demoCompanion, setDemoCompanion, clearDemoCompanion } from '@/lib/demo-board-build'
import { isDemoEmail } from '@/lib/demo-session'
import '@/lib/i18n/catalog/demoWalk'
import '@/lib/i18n/catalog/demo'
import '@/lib/i18n/catalog/demoUpload'   // demo-v3-1: the email box's placeholder and "Please enter a valid email address."
import '@/lib/i18n/catalog/landing'      // demo-v3-1: "No card needed" (landing.trust.noCard, reused)
import { FlowLogo } from '@/components/shared/FlowLogo'   // site-chrome-1: the focused flows' logo, linking home (inert in the app)

/** The side-by-side layout from this width. demo-v3-1 B1 (measured, docs/demo-v3-1-report.md): kept at 1024 — at 1024 (iPad landscape)
 *  the phone frame is its fixed 390px and the dashboard 528px with two 242px order cards, wider than the three 216px cards at 1200. */
export const WIDE_QUERY = '(min-width: 1024px)'
const POLL_MS = 3000
/** demo-v3-1: the extra order arrives about this long after the visitor's own order shows on their screen. */
export const COMPANION_DELAY_MS = 4000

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

/** Has the visitor's order reached Ready (the closing sheet / band)? */
export function isFinished(order: { status: string } | null): boolean {
  return !!order && (order.status === 'ready' || order.status === 'collected')
}

export function DemoWalkthrough({ slug, kitchenToken = null, questionToken = null }: { slug: string; kitchenToken?: string | null; questionToken?: string | null }) {
  const t = useT('demoWalk')
  const tDemo = useT('demo')
  const tLanding = useT('landing')
  const [asking, setAsking] = useState(false)   // demo-kitchen-4: the "Questions?" sheet / modal is open
  const wide = useSyncExternalStore(subscribeWide, readWide, () => false)
  const [view, setView] = useState<'order' | 'kitchen'>('order')
  const [phase, setPhase] = useState<Phase>('loading')
  const [info, setInfo] = useState<OpenInfo | null>(null)
  const [orders, setOrders] = useState<WalkOrder[]>([])
  // demo-kitchen-2: the statuses the REAL board reports (inline on the phone, posted by the framed one on a laptop).
  const [live, setLive] = useState<WalkStatus[]>([])
  const [frameKey, setFrameKey] = useState(0)
  const [seenReady, setSeenReady] = useState<string | null>(null)   // laptop: the ready order whose phone overlay was dismissed
  const [extraKey, setExtraKey] = useState<string | null>(null)     // demo-v3-1: this run's extra order, kept out of "theirs"
  const [, setEmailed] = useState(0)                                 // bumped when "Email me the link" stores an address: re-renders, so Start free reads the new prefill
  const [bandEmail, setBandEmail] = useState(false)                  // laptop: the band's email box is open
  const opened = useRef(false)
  const companionAsked = useRef<string | null>(null)
  const kitchenFrame = useRef<HTMLIFrameElement>(null)
  useTruckLocale(info?.time?.locale ?? null)
  const bannerLocale = useAppLocale()   // demo-v3-2: the 18 languages whose banner reads only "Demo" (lib/demo-banner.ts)

  // `?view=kitchen` — read after mount (no Suspense boundary for one optional string, as app/admin does).
  // demo-email (23 December 2026): `?start=1` — the day-11 reminder's "Start free, keep my menu": the sign-up opens straight away (the
  // laptop's top-bar button; on a phone the order page's banner button, the flag carried there).
  const [startSignup, setStartSignup] = useState(false)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const v = q.get('view')
    if (q.get('start') === '1') setStartSignup(true)
    if (v === 'kitchen') setView('kitchen')
    setExtraKey(demoCompanion(slug)?.key ?? null)
  }, [slug])

  const post = useCallback((body: Record<string, unknown>) => fetch('/api/demo/walkthrough', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, ...body }),
  }), [slug])

  // ── open: a live service, the visit counted, the page's facts. A POST after load — never a GET side effect. ──
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    void (async () => {
      try {
        // demo-v3-1: the device the walkthrough opened on (stored once per demo) — read from the window, not the first render.
        const res = await post({ action: 'open', device: readWide() ? 'laptop' : 'phone' })
        if (res.status === 410 || res.status === 404) { setPhase('gone'); return }
        const data = await res.json()
        if (!res.ok || !data?.ok) { setPhase('error'); return }
        if (data.restarted) { clearDemoWalkOrders(slug); setExtraKey(null) }   // the restart wiped the old orders on the server
        setInfo({ source: data.source, trialMonths: data.trialMonths ?? null, time: data.time ?? null, truckName: data.truckName ?? '', extractionSource: data.extractionSource ?? null })
        setPhase('ready')
      } catch { setPhase('error') }
    })()
  }, [post, slug])

  // A phone that is not on the kitchen step goes to the real order page (step 1).
  useEffect(() => {
    if (phase === 'ready' && !wide && view === 'order') window.location.replace(`/trucks/${encodeURIComponent(slug)}/order${startSignup ? '?start=1' : ''}`)
  }, [phase, wide, view, slug, startSignup])

  const tellBoard = useCallback(() => {
    try { kitchenFrame.current?.contentWindow?.postMessage({ type: 'hg-demo-refresh' }, window.location.origin) } catch { /* it polls */ }
  }, [])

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
      if (d?.type === 'hg-demo-order' && typeof d.orderKey === 'string') { addDemoWalkOrder(slug, d.orderKey); void refresh(); tellBoard() }
      if (d?.type === 'hg-demo-status' && Array.isArray(d.orders)) setLive(d.orders)
    }
    window.addEventListener('message', onMsg)
    return () => { clearInterval(id); window.removeEventListener('message', onMsg) }
  }, [phase, refresh, slug, tellBoard])

  // The visitor's OWN newest order (the extra order is never "theirs"), with the board's live status when it has one.
  // After a reload the state is empty: this tab's record (sessionStorage) still names the extra order, so it is never taken for theirs.
  const extra = extraKey ?? demoCompanion(slug)?.key ?? null
  const own = orders.filter(o => o.orderKey !== extra)
  const latestRead = own.length ? own[own.length - 1] : null
  const liveStatus = latestRead ? live.find(o => o.orderKey === latestRead.orderKey)?.status : undefined
  const latest = latestRead && liveStatus ? { ...latestRead, status: liveStatus } : latestRead
  const finished = isFinished(latest)
  const onScreen = !!latest && live.some(o => o.orderKey === latest.orderKey)

  // ── demo-v3-1 PART C: the extra order, about 4 s after the visitor's order shows on their screen — once per run. ──
  useEffect(() => {
    if (phase !== 'ready' || !latest || !onScreen) return
    const rec = demoCompanion(slug)
    if (rec && rec.after === latest.orderKey) return          // this order already had its extra order (or was skipped)
    if (companionAsked.current === latest.orderKey) return
    const after = latest.orderKey
    const timer = setTimeout(() => {
      companionAsked.current = after
      void (async () => {
        try {
          const res = await post({ action: 'companion', afterOrderKey: after })
          const data = await res.json().catch(() => ({}))
          const key = res.ok && typeof data?.orderKey === 'string' ? data.orderKey : null
          setDemoCompanion(slug, { after, key })
          if (key) { addDemoWalkOrder(slug, key); setExtraKey(key); void refresh(); tellBoard() }
        } catch { companionAsked.current = null }
      })()
    }, COMPANION_DELAY_MS)
    return () => clearTimeout(timer)
  }, [phase, latest?.orderKey, onScreen, slug, post, refresh, tellBoard])   // eslint-disable-line react-hooks/exhaustive-deps

  /** "Try another order" / "Order again": the extra order leaves this tab's board; the next order gets a fresh one. */
  const endRun = () => { clearDemoCompanion(slug); setExtraKey(null); companionAsked.current = null }

  const months = info?.trialMonths ?? 0
  const startFree = (className: string, label = t('startFreeMonths', { months }), autoOpen = false) => (
    <DemoGetStarted
      slug={slug}
      prefillEmail={demoEmailFor(slug)}
      autoOpen={autoOpen}
      extractionSource={info?.extractionSource ?? null}
      setupLabel={label}
      trialMonths={months}
      onOpen={() => { void post({ action: 'event', event: 'signup_started' }).catch(() => undefined) }}
      className={className}
    />
  )
  const noCard = <p className="text-xs text-slate-500 mt-1.5" data-no-card>{tLanding('trust.noCard')}</p>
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

  // ── LAPTOP / TABLET: one page, phone on the left, the REAL dashboard on the right ───────────────────────────
  if (wide) {
    const showPhoneReady = !!latest && finished && seenReady !== latest.orderKey
    return (
      <div className="min-h-dvh bg-slate-100 flex flex-col" data-walkthrough="wide">
        {/* demo-v3-1 B2: the top bar — the logo, "DEMO", and "Start free – N months free →" (the same sign-up). No step bar. */}
        <header className="bg-slate-900 px-6 py-3 shrink-0 flex items-center gap-3" data-flow-header data-demo-topbar>
          <FlowLogo variant="header" />
          <span className="bg-orange-100 text-orange-700 text-[11px] font-black uppercase tracking-wide px-2 py-0.5 rounded-full" data-demo-pill>{tDemo('marker')}</span>
          <div className="ml-auto">
            {startFree('whitespace-nowrap bg-orange-600 hover:bg-orange-700 text-white text-sm font-black px-4 py-2 rounded-full', `${t('startFreeMonths', { months })} →`, startSignup)}
          </div>
          {/* admin-access-refresh (23 December 2026): an admin's way back to Admin (nothing for anyone else). */}
          <DemoAdminMenu token={slug} />
        </header>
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
        {finished && (
          <div className="sticky bottom-0 z-10 bg-white border-t border-slate-200 shadow-[0_-8px_24px_rgba(15,23,42,0.08)] demo-walk-band" data-walk-band>
            <div className="max-w-[1440px] mx-auto px-6 py-5 flex items-center justify-between gap-6">
              <p className="text-xl font-black text-slate-900">{t('systemReady')}</p>
              <div className="flex items-center gap-5 shrink-0">
                <div className="text-center">
                  {startFree('whitespace-nowrap bg-orange-600 hover:bg-orange-700 text-white font-black px-6 py-3 rounded-xl text-base shadow-sm')}
                  {noCard}
                </div>
                <button type="button" onClick={() => { if (latest) setSeenReady(latest.orderKey); endRun(); setFrameKey(k => k + 1); tellBoard() }}
                  className="text-slate-700 font-bold underline underline-offset-2" data-order-again>{t('orderAgain')}</button>
                {bandEmail
                  ? <EmailLinkBox slug={slug} post={post} variant="band" onSent={() => setEmailed(n => n + 1)} />
                  : <button type="button" onClick={() => setBandEmail(true)} className="text-slate-700 font-bold underline underline-offset-2" data-email-link>{t('emailLink')}</button>}
                {questionsLink()}
              </div>
            </div>
          </div>
        )}
        {questionBox}
      </div>
    )
  }

  // ── PHONE: "Your screen" — the banner, then ONLY the order cards; after Ready, the bottom sheet ────────────────
  return (
    <div className="h-dvh bg-slate-50 flex flex-col overflow-hidden" data-walkthrough="phone">
      {/* demo-v3-1 A2: the same 44px banner as the order page, reading "Demo · Your screen" — just "Demo" in lib/demo-banner.ts's 18
          languages (demo-v3-2), whose button is the normal "Start free →". */}
      <div className="shrink-0 flex items-center justify-center gap-3 h-11 px-3 bg-orange-50 border-b border-orange-200 shadow-sm" data-demo-slim data-demo-screen-banner>
        <p className="min-w-0 truncate text-sm font-bold text-orange-700" data-demo-slim-text>{demoBannerLabel(bannerLocale, tDemo('marker'), t('yourScreen'))}</p>
        {startFree('shrink-0 whitespace-nowrap bg-orange-600 hover:bg-orange-700 text-white text-sm font-black leading-none px-3.5 py-2 rounded-full', t('bannerStart'))}
        {/* admin-access-refresh: an admin's way back to Admin (nothing for anyone else). */}
        <DemoAdminMenu token={slug} />
      </div>
      <div className="flex-1 min-h-0 relative bg-slate-50" data-kitchen>
        {kitchenToken
          ? <DemoBoard token={kitchenToken} slug={slug} mode="inline" cards onStatuses={setLive} />
          : <Centered><ErrorLine slug={slug} text={t('failed')} back={t('backToMenu')} /></Centered>}
      </div>
      {finished && latest && (
        <div className="fixed inset-x-0 bottom-0 z-[70] bg-white rounded-t-3xl shadow-[0_-8px_30px_rgba(0,0,0,0.25)] px-5 pt-5 demo-walk-sheet"
          style={{ paddingBottom: 'max(20px, env(safe-area-inset-bottom))' }} data-walk-sheet role="dialog" aria-label={t('systemReady')}>
          <p className="text-xl font-black text-slate-900">{t('systemReady')}</p>
          <div className="mt-4 text-center">
            {startFree('w-full bg-orange-600 hover:bg-orange-700 text-white font-black px-6 py-3 rounded-xl text-base shadow-sm')}
            {noCard}
          </div>
          <div className="mt-4"><EmailLinkBox slug={slug} post={post} variant="sheet" onSent={() => setEmailed(n => n + 1)} /></div>
          <div className="mt-4 flex items-center justify-center gap-6">
            <a href={`/trucks/${encodeURIComponent(slug)}/order`} onClick={endRun} className="text-slate-700 font-bold underline underline-offset-2" data-try-another>{t('tryAnother')}</a>
            {questionsLink()}
          </div>
        </div>
      )}
      {questionBox}
    </div>
  )
}

/** demo-v3-1 PART D: "Email me the link" — the existing email rule, then /api/demo/walkthrough 'email' (stored on the demo, the existing
 *  link email sent), remembered in this tab (the Start free prefill, Questions?), then "Sent". */
function EmailLinkBox({ slug, post, variant, onSent }: {
  slug: string; post: (body: Record<string, unknown>) => Promise<Response>; variant: 'sheet' | 'band'; onSent: () => void
}) {
  const t = useT('demoWalk')
  const tUp = useT('demoUpload')
  const [email, setEmail] = useState(() => demoEmailFor(slug))
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'invalid' | 'failed'>('idle')
  const send = async () => {
    if (!isDemoEmail(email)) { setState('invalid'); return }
    setState('sending')
    try {
      const res = await post({ action: 'email', email: email.trim() })
      if (res.status === 400) { setState('invalid'); return }
      if (!res.ok) { setState('failed'); return }
      rememberDemoEmail(slug, email)
      onSent()
      setState('sent')
    } catch { setState('failed') }
  }
  if (state === 'sent') return <p className={`font-bold text-green-700 ${variant === 'sheet' ? 'text-center' : ''}`} data-email-sent>✓ {t('linkSent')}</p>
  return (
    <form onSubmit={e => { e.preventDefault(); void send() }} data-email-box={variant} className={variant === 'band' ? 'w-72' : ''}>
      {variant === 'sheet' && <label htmlFor={`demo-link-email-${variant}`} className="block text-sm font-bold text-slate-700 mb-1.5">{t('emailLink')}</label>}
      <div className="flex gap-2">
        <input id={`demo-link-email-${variant}`} type="email" inputMode="email" autoComplete="email" value={email} autoFocus={variant === 'band'}
          onChange={e => { setEmail(e.target.value); if (state !== 'sending') setState('idle') }} placeholder={tUp('emailPlaceholder')} aria-label={t('emailLink')}
          aria-invalid={state === 'invalid'}
          className={`min-w-0 flex-1 border rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-400 ${state === 'invalid' ? 'border-red-400' : 'border-slate-200'}`} />
        <button type="submit" disabled={state === 'sending'} className="shrink-0 bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 rounded-xl text-sm disabled:opacity-50">{state === 'sending' ? '…' : t('askSend')}</button>
      </div>
      {state === 'invalid' && <p className="text-xs text-red-600 mt-1">{tUp('emailInvalid')}</p>}
      {state === 'failed' && <p className="text-xs text-red-600 mt-1">{t('failed')}</p>}
    </form>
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
