'use client'

// components/public/landing/UploadPopup.tsx — landing-page-5 (9 December 2026, docs/landing-page-5-report.md)
// THE NEW LANDING'S SIMPLER "Upload your menu" POP-UP. Opened by every "Try free" / "Upload my menu" button of the new sections (LandingCta)
// and by the chalkboard section's drop zone (with the photo it was given); mounted once by UploadPopupHost. 🔴 The live pop-up
// (components/landing/DemoUpload.tsx + DemoModalBody.tsx) is not edited: the live landing keeps it.
//
// WHAT IS NEW — only the first screen: the title, one line, a two-way switch (Photo or PDF | Paste text), Photo mode's bordered area
// (camera, "Choose Photo", "or drag it here · Image or PDF") or Paste mode's one text box, "Your email", "Build my demo →", and at the
// bottom "We'll email you your demo link." + the privacy link. Gone: the intro paragraph, the tips-and-news tick box (the request still
// sends marketing=false, its unticked value) and "Nothing is published…". KEPT (Dominic, 9 Dec 2026 — in place of the brief's removal):
// the sample-menu route for a visitor with no menu to hand — one small line under the email, "Haven't got a menu photo to hand? See sample
// menu" (the live keys), sending the live pop-up's sample request (email, marketing=false, template=pizza). Like the live one it needs the
// email: pressed without a valid one, it points at the email field instead of sending.
//
// WHAT IS THE LIVE POP-UP'S, UNCHANGED (copied from DemoModalBody.tsx): the request — POST /api/demo, FormData `email` (trimmed),
// `marketing` ('false'), then `file` and/or `text` (trimmed) — the email rule (isDemoEmail), the accept list (MENU_UPLOAD_ACCEPT), the
// timed progress steps and the fast-response flush, the 60s reassurance and the 75s sample offer, the "couldn't read that menu" screen
// (try again, another photo, the sample, "we'll build it for you" → /api/demo/build-request), the error messages (errorText) and the
// redirect (rememberDemoEmail, then the walkthrough). Size and type limits live on the server, as before. The words of all of that are the
// live keys (`demoUpload.*`). The one difference in what is sent: only the CHOSEN mode's input (a photo in Photo mode, the text in Paste
// mode) — the live pop-up has no switch and sends whichever it holds.
//
// ⛔ demo-email (23 December 2026, docs/demo-email-report.md — Dominic's approved mockups): THE OPTIONAL EMAIL IS BACK, BUT NEVER IN
// THE WAY. While the demo builds, under the progress: a divider and "Where should we send your demo link? (optional)" (the field never
// delays or blocks the build); the footer button reads "Building your demo…" (disabled) over "We'll email your demo link and remind you
// before it's deleted." + the privacy link. The build answers with the slug only when it is done, so the typed email is HELD here and saved
// right after it returns (POST /api/demo/save-email, source 'building' — the existing save path: 14 days, the link email, the founder's
// follow-up), then the demo opens exactly as before. A failed save is logged and the demo opens anyway. No (valid) email when the build
// returns → the "Your demo is ready" screen: the real item count, the same optional field, "Open my demo →" (always enabled; with a valid
// email it saves first, source 'ready_screen'; empty just opens; invalid shows the error and waits) and "No signup needed".
// open item 118: the page's own country goes with the build (countryPageOf — /fr/features → FR); /api/demo uses it first.
import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react'
import { createPortal } from 'react-dom'
import { DEMO_TEMPLATES } from '@/lib/demo-templates'
import { MENU_UPLOAD_ACCEPT } from '@/components/menu/MenuUploadFields'
// menu-import-pages-1 (Dominic approved, 14 Dec 2026): up to 3 pages — the same page cards as Manage and the live pop-up.
import { MenuPageCards, useMenuPages } from '@/components/menu/MenuPageCards'
import { MENU_UPLOAD_TOTAL_BYTES } from '@/lib/menu-pages'
import { useT } from '@/lib/i18n/use-t'
import { useLegalPath } from '@/lib/i18n/use-legal-path'
import '@/lib/i18n/catalog/demoUpload'
import '@/lib/i18n/catalog/errorsOnboarding'
import '@/lib/i18n/catalog/landingNew'
import { errorText } from '@/lib/i18n/customer-errors'
import { closeUploadPopup, isMenuFile } from './upload-popup-store'
import { isDemoEmail } from '@/lib/demo-session'
import { rememberDemoEmail } from '@/lib/demo-board-build'
import { countryPageOf } from '@/lib/marketing-country'
import { pseudoString } from './pseudo-locale'
import { uploadPopupCopyOf, type UploadPopupCopy } from './upload-popup-copy'
import s from './upload-popup.module.css'

type Phase = 'idle' | 'working' | 'ready' | 'menu_failed' | 'error'
type Mode = 'photo' | 'paste'
type UploadMessageCode = 'somethingWrong' | 'serverUnreachable' | 'sendFailed'
type UploadMessage = string | { code: UploadMessageCode } | { server: { error?: unknown; code?: unknown; params?: unknown }; code: UploadMessageCode }

// The live pop-up's schedule, word for word (DemoModalBody.tsx — see the notes there: TIMED, not real progress).
const STEPS = [
  { at: 0,      key: 'reading' },
  { at: 20_000, key: 'found' },
  { at: 25_000, key: 'kitchen' },
  { at: 30_000, key: 'page' },
  { at: 35_000, key: 'almost' },
] as const
const TEMPLATE_STEPS = [
  { at: 0,      key: 'truck' },
  { at: 20_000, key: 'menu' },
  { at: 25_000, key: 'kitchen' },
  { at: 30_000, key: 'page' },
  { at: 35_000, key: 'almost' },
] as const
const SAMPLE_TEMPLATE = DEMO_TEMPLATES.find(t => t.id === 'pizza') ?? null
const MAX_FLUSH_MS = 2_000
const SLOW_PROMPT_AT = 60_000
const SAMPLE_OFFER_AT = 75_000

/** The portal sits on <body>, outside `.hg-landing` (whose `*` reset would flatten it), so it copies the landing's two font variables. */
const FONT_VARS = ['--font-archivo', '--font-public-sans'] as const
function takeFonts(el: HTMLElement | null) {
  if (!el) return
  const src = document.querySelector('.hg-landing')
  if (!src) return
  const cs = getComputedStyle(src)
  for (const v of FONT_VARS) { const val = cs.getPropertyValue(v); if (val) el.style.setProperty(v, val) }
}

function CameraIcon({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 8h3l1.6-2.2A1.5 1.5 0 0 1 9.8 5h4.4a1.5 1.5 0 0 1 1.2.8L17 8h3a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-8A1.5 1.5 0 0 1 4 8Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

export default function UploadPopup({ open, handedFile, seq, copy: given, dir = 'ltr', locale, pseudo = false }: {
  open: boolean
  handedFile: File | null
  seq: number
  copy: UploadPopupCopy
  dir?: 'ltr' | 'rtl'
  locale?: string
  /** dev ?pseudo=1: the live keys' words pseudo-localised too (the copy arrives already pseudo-localised) */
  pseudo?: boolean
}) {
  const tKeys = useT('demoUpload')
  // landing-i18n-1 (9 Dec 2026): the pop-up's own words in the page's language (landingNew.upload.*, read here like demoUpload's — the
  // pop-up is mounted inside the page's language boundary). The `copy` prop is used only for dev ?pseudo=1, which hands it pseudo words.
  const tNew = useT('landingNew')
  const copy: UploadPopupCopy = pseudo ? given : uploadPopupCopyOf(tNew)
  const tErrKeys = useT('errorsOnboarding')
  const t = (k: Parameters<typeof tKeys>[0]) => (pseudo ? pseudoString(tKeys(k)) : tKeys(k))
  const privacyHref = useLegalPath('privacy')
  const [phase, setPhase] = useState<Phase>('idle')
  const [mode, setMode] = useState<Mode>('photo')
  const [files, setFiles] = useState<File[]>([])
  const pages = useMenuPages(files, setFiles)
  // A photo handed over by the drop zone goes through the page cards' own intake (shrunk, counted) — on the first open and on a later one.
  const handledSeq = useRef<number | null>(null)
  const [text, setText] = useState('')
  const [message, setMessage] = useState<UploadMessage | null>(null)
  const [stepIdx, setStepIdx] = useState(0)
  const [slowPrompt, setSlowPrompt] = useState(false)
  const [sampleOffer, setSampleOffer] = useState(false)
  const [templateRun, setTemplateRun] = useState(false)
  const [failedTruckId, setFailedTruckId] = useState<string | null>(null)
  const [buildEmail, setBuildEmail] = useState('')
  const [buildSent, setBuildSent] = useState(false)
  const [buildBusy, setBuildBusy] = useState(false)
  const [dragging, setDragging] = useState(false)
  // demo-v3-1 (14 December 2026, Dominic): no email field before the build — the visitor can give one at the end of the demo.
  // demo-email (23 December 2026): an OPTIONAL one while it builds and on the ready screen (see the header).
  const [demoEmail, setDemoEmail] = useState('')
  const demoEmailRef = useRef('')
  const [emailBad, setEmailBad] = useState(false)
  const [built, setBuilt] = useState<{ slug: string; redirectTo: string; items: number } | null>(null)
  const [opening, setOpening] = useState(false)

  // A photo handed over by the drop zone on a later open: take it (in Photo mode), unless a build is under way.
  const [seenSeq, setSeenSeq] = useState(seq)
  if (seq !== seenSeq) {
    setSeenSeq(seq)
    if (handedFile && phase !== 'working') { setFiles([]); setMode('photo'); setMessage(null); if (phase === 'error') setPhase('idle') }
  }
  useEffect(() => {
    if (!handedFile || handledSeq.current === seq || phase === 'working') return
    handledSeq.current = seq
    void pages.addFiles([handedFile])
  }, [seq, handedFile]) // eslint-disable-line react-hooks/exhaustive-deps -- pages.addFiles reads the latest pages through a ref

  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const stepIdxRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const requestSeq = useRef(0)
  const fileInput = useRef<HTMLInputElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const dragDepth = useRef(0)
  useEffect(() => () => { timers.current.forEach(clearTimeout); abortRef.current?.abort() }, [])

  const close = useCallback(() => {
    if (phase === 'working') return          // never yank the pop-up mid-build (as the live one)
    if (phase === 'ready') return            // demo-email-fixes (open item 129): nor once it's built — "Open my demo →" is the way on
    timers.current.forEach(clearTimeout)
    closeUploadPopup()
    abortRef.current?.abort()
    setPhase('idle'); setMode('photo'); setFiles([]); setText(''); setMessage(null); setSlowPrompt(false); setSampleOffer(false); setTemplateRun(false)
    setBuildEmail(''); setBuildSent(false); setFailedTruckId(null)
    setDemoEmail(''); demoEmailRef.current = ''; setEmailBad(false); setBuilt(null); setOpening(false)
  }, [phase])

  useEffect(() => {
    if (!open) return
    dialogRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  const advanceStep = (i: number) => { stepIdxRef.current = i; setStepIdx(i) }
  const startProgress = () => {
    advanceStep(0)
    setSlowPrompt(false)
    setSampleOffer(false)
    timers.current.forEach(clearTimeout)
    timers.current = [
      ...STEPS.slice(1).map((st, i) => setTimeout(() => advanceStep(i + 1), st.at)),
      setTimeout(() => setSlowPrompt(true), SLOW_PROMPT_AT),
      setTimeout(() => setSampleOffer(true), SAMPLE_OFFER_AT),
    ]
  }

  // The live pop-up's submit(), with only the chosen mode's input added.
  const submit = async (opts: { templateId?: string } = {}) => {
    setTemplateRun(!!opts.templateId)
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    const sq = ++requestSeq.current
    const stale = () => requestSeq.current !== sq

    setPhase('working'); setMessage(null); startProgress()
    try {
      const fd = new FormData()
      if (opts.templateId) fd.append('template', opts.templateId)
      else if (mode === 'photo') { for (const f of files) fd.append('file', f) }
      else if (text.trim()) fd.append('text', text.trim())
      // demo-email (open item 118): the country of the page the pop-up was opened on; /api/demo uses it first when it is switched on.
      const pageCountry = countryPageOf(window.location.pathname)?.code
      if (pageCountry) fd.append('pageCountry', pageCountry)
      // country-detection (23 December 2026): the device time zone, recorded with the build's country signals (never stored elsewhere).
      try { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; if (tz) fd.append('timezone', tz) } catch { /* no Intl zone */ }
      const res = await fetch('/api/demo', { method: 'POST', body: fd, signal: ac.signal })
      // menu-import-pages-1: Vercel's own 413 (a body over 4.5 MB) is plain text — read it as "too big", not "can't reach the server".
      const data = await res.json().catch(() => (res.status === 413 ? { code: 'file_too_big', params: { mb: Math.floor(MENU_UPLOAD_TOTAL_BYTES / 1_000_000) } } : {}))
      if (stale()) return
      timers.current.forEach(clearTimeout)

      if (data.ok && data.redirectTo) {
        const curIdx = stepIdxRef.current
        const remaining = STEPS.length - 1 - curIdx
        if (remaining > 0) {
          const perStage = Math.min(1000, MAX_FLUSH_MS / remaining)
          for (let i = curIdx + 1; i < STEPS.length; i++) {
            await new Promise(r => setTimeout(r, perStage))
            advanceStep(i)
          }
        }
        // demo-email: an email typed while it built (read now — the visitor may have typed it in the last second) → save, then open as
        // before; none (or not valid) → the ready screen, where the same field stays.
        const typed = demoEmailRef.current.trim()
        if (typed && isDemoEmail(typed) && typeof data.slug === 'string') {
          await saveDemoEmailFor(data.slug, typed, 'building')
          window.location.assign(data.redirectTo)
          return
        }
        setBuilt({ slug: String(data.slug ?? ''), redirectTo: data.redirectTo, items: Number(data.itemsImported ?? 0) })
        setEmailBad(!!typed && !isDemoEmail(typed))
        setPhase('ready')
        return
      }
      if (data.outcome === 'menu_failed') {
        setFailedTruckId(data.truckId ?? null); setPhase('menu_failed'); return
      }
      setMessage({ server: data, code: 'somethingWrong' })
      setPhase('error')
    } catch {
      if (stale()) return
      timers.current.forEach(clearTimeout)
      setMessage({ code: 'serverUnreachable' })
      setPhase('error')
    }
  }

  /** demo-email: the existing save path (14 days, the link email, the founder's follow-up), counted by where the email was typed. Never
   *  stops the demo opening: a failure is logged and the caller opens it anyway. The address is remembered in this browser for the
   *  sign-up pre-fill (components/DemoGetStarted.tsx). */
  const saveDemoEmailFor = async (slug: string, email: string, source: 'building' | 'ready_screen') => {
    rememberDemoEmail(slug, email)
    try {
      const res = await fetch('/api/demo/save-email', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug, email, source }),
      })
      if (!res.ok) console.warn('[upload-popup] demo email not saved:', res.status)
    } catch (err) {
      console.warn('[upload-popup] demo email not saved:', err)
    }
  }

  /** The ready screen's "Open my demo →": a valid email is saved first; an empty field just opens; an invalid one shows the error. */
  const openDemo = async () => {
    if (!built || opening) return
    const typed = demoEmail.trim()
    if (typed && !isDemoEmail(typed)) { setEmailBad(true); return }
    setOpening(true)
    if (typed) await saveDemoEmailFor(built.slug, typed, 'ready_screen')
    window.location.assign(built.redirectTo)
  }

  const sendBuildRequest = async () => {
    setBuildBusy(true)
    try {
      const res = await fetch('/api/demo/build-request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: buildEmail.trim(), truckId: failedTruckId }),
      })
      const data = await res.json()
      if (data.ok) setBuildSent(true)
      else setMessage({ server: data, code: 'sendFailed' })
    } catch {
      setMessage({ code: 'sendFailed' })
    } finally {
      setBuildBusy(false)
    }
  }

  // the drop: the live accept rule (an image or a .pdf); anything else is ignored, as the live drop zone does
  const dragProps = {
    onDragEnter: (e: DragEvent) => { e.preventDefault(); dragDepth.current++; if (e.dataTransfer.items?.length) setDragging(true) },
    onDragLeave: (e: DragEvent) => { e.preventDefault(); dragDepth.current--; if (dragDepth.current <= 0) { dragDepth.current = 0; setDragging(false) } },
    onDragOver: (e: DragEvent) => { e.preventDefault() },
    onDrop: (e: DragEvent) => {
      e.preventDefault(); dragDepth.current = 0; setDragging(false)
      void pages.addFiles(Array.from(e.dataTransfer.files ?? []).filter(isMenuFile))
    },
  }

  const hasMenu = mode === 'photo' ? files.length > 0 : !!text.trim()
  const canSubmit = hasMenu
  const shownSteps = templateRun ? TEMPLATE_STEPS : STEPS
  const stepLabel = (i: number) => (templateRun ? t(`templateSteps.${TEMPLATE_STEPS[i].key}`) : t(`steps.${STEPS[i].key}`))
  const messageText = message == null ? null : typeof message === 'string' ? message
    : 'server' in message ? errorText(tErrKeys, message.server, t(`error.${message.code}`)) : t(`error.${message.code}`)
  const standIn = tKeys.rich('standIn', { b: c => <strong>{c}</strong> })
  // demo-email: the pop-up's new words (landingNew.upload.*, en-GB until the translator's run) — pseudo-localised under dev ?pseudo=1
  const tUp = (k: string, v?: Record<string, string | number>) => {
    const w = tNew(`upload.${k}` as Parameters<typeof tNew>[0], v as never)
    return pseudo ? pseudoString(w) : w
  }
  const emailField = (
    <div className={s.emailBlock} data-upload-email="">
      <label htmlFor="upload-demo-email" className={s.fieldLabel}>
        {tUp('emailAsk')} <span className={s.optional}>{tUp('emailOptional')}</span>
      </label>
      <input id="upload-demo-email" type="email" inputMode="email" autoComplete="email" className={emailBad ? `${s.input} ${s.inputBad}` : s.input}
        value={demoEmail} placeholder={t('emailPlaceholder')} aria-invalid={emailBad || undefined}
        aria-describedby={emailBad ? 'upload-demo-email-hint upload-demo-email-error' : 'upload-demo-email-hint'}
        onChange={e => { setDemoEmail(e.target.value); demoEmailRef.current = e.target.value; if (emailBad) setEmailBad(false) }}
        onKeyDown={e => { if (e.key === 'Enter' && phase === 'ready') { e.preventDefault(); void openDemo() } }} />
      {emailBad && <p id="upload-demo-email-error" className={s.error} role="alert">{t('emailInvalid')}</p>}
      <p id="upload-demo-email-hint" className={s.emailHint}>{tUp('emailHint')}</p>
    </div>
  )
  const emailNote = (
    <p className={s.note}>{tUp('emailFinePrint')} <a href={privacyHref} target="_blank" rel="noopener noreferrer">{copy.privacy}</a></p>
  )
  if (!open || typeof document === 'undefined') return null
  const sample = () => {
    if (!SAMPLE_TEMPLATE) return
    void submit({ templateId: SAMPLE_TEMPLATE.id })
  }

  return createPortal(
    <div ref={takeFonts} className={`${s.overlay} hg-brand`} dir={dir} lang={locale} data-upload-popup="" onClick={close}>
      <div ref={dialogRef} className={s.card} role="dialog" aria-modal="true" aria-labelledby="upload-popup-title" tabIndex={-1} onClick={e => e.stopPropagation()}>
        {/* ── header ── */}
        <div className={s.head}>
          <h2 id="upload-popup-title" className={s.title}>{phase === 'menu_failed' ? t('failedHeading') : phase === 'ready' ? tUp('readyTitle') : t('dialogLabel')}</h2>
          {phase !== 'working' && phase !== 'ready' && (
            <button type="button" className={s.close} onClick={close} aria-label={t('close')}>×</button>
          )}
          {(phase === 'idle' || phase === 'error') && <p className={s.lead}>{copy.lead}</p>}
          {phase === 'menu_failed' && <p className={s.lead}>{t('failedIntro')}</p>}
        </div>

        {/* ── body (scrolls on a short screen; the header and footer stay) ── */}
        <div className={s.body}>
          {phase === 'working' && (
            <div className={s.working} aria-live="polite" aria-busy="true">
              <div className={s.spinner} />
              <p className={s.stepLabel}>{stepLabel(stepIdx)}</p>
              <div className={s.dots} aria-hidden="true">
                {shownSteps.map((st, i) => <span key={st.at} className={i <= stepIdx ? `${s.dot} ${s.dotOn}` : s.dot} />)}
              </div>
              <p className={s.small}>{t('usually')}</p>
              {slowPrompt && (
                <div className={s.slow}>
                  <p className={s.slowText}>{t('slow')}</p>
                  <button type="button" className={s.textBtn} onClick={() => { setSlowPrompt(false); setSampleOffer(false) }}>{t('keepWaiting')}</button>
                  {sampleOffer && SAMPLE_TEMPLATE && (
                    <div className={s.slowSample}>
                      <p className={s.fieldLabel}>{t('sampleWhileYouWait')}</p>
                      <p className={s.small}>{standIn}</p>
                      <button type="button" className={s.ghostBtn} onClick={() => submit({ templateId: SAMPLE_TEMPLATE.id })}>{t('seeSample')}</button>
                    </div>
                  )}
                </div>
              )}
              {emailField}
            </div>
          )}

          {phase === 'ready' && built && (
            <div className={s.ready} data-upload-ready="">
              <div className={s.readyTick} aria-hidden="true">✓</div>
              <p className={s.readyCount} data-upload-ready-count={built.items}>{tUp('readyItems', { count: built.items })}</p>
              <p className={s.readySee}>{tUp('readySee')}</p>
              {emailField}
            </div>
          )}

          {phase === 'menu_failed' && (
            <div className={s.failed}>
              {canSubmit && (
                <div>
                  <p className={s.fieldLabel}>{t('tryAgain')}</p>
                  <button type="button" className={s.primary} onClick={() => submit()}>{t('tryPhotoAgain')}</button>
                </div>
              )}
              <div>
                <p className={s.fieldLabel}>{t('tryDifferent')}</p>
                <button type="button" className={s.ghostBtn} onClick={() => { setFiles([]); setText(''); setMessage(null); setPhase('idle') }}>{t('uploadAnother')}</button>
              </div>
              {SAMPLE_TEMPLATE && (
                <div>
                  <p className={s.fieldLabel}>{t('orSample')}</p>
                  <p className={s.small}>{standIn}</p>
                  <button type="button" className={s.ghostBtn} onClick={() => submit({ templateId: SAMPLE_TEMPLATE.id })}>{t('seeSample')}</button>
                </div>
              )}
              <div>
                <p className={s.fieldLabel}>{t('orBuild')}</p>
                {buildSent ? <p className={s.sent}>{t('buildSent')}</p> : (
                  <>
                    <p className={s.small}>{t('buildBody')}</p>
                    <div className={s.buildRow}>
                      <input type="email" inputMode="email" autoComplete="email" className={s.input} value={buildEmail}
                        onChange={e => setBuildEmail(e.target.value)} placeholder={t('emailPlaceholder')} aria-label={t('emailLabel')} />
                      <button type="button" className={s.sendBtn} onClick={sendBuildRequest} disabled={buildBusy || !buildEmail.includes('@')}>
                        {buildBusy ? t('sending') : t('send')}
                      </button>
                    </div>
                  </>
                )}
              </div>
              {message && <p className={s.error} role="alert">{messageText}</p>}
            </div>
          )}

          {(phase === 'idle' || phase === 'error') && (
            <>
              {phase === 'error' && message && <p className={s.errorBox} role="alert">{messageText}</p>}

              {/* the two-way switch */}
              <div className={s.switch} role="radiogroup" aria-label={copy.modeLabel}>
                {(['photo', 'paste'] as const).map(m => (
                  <button key={m} type="button" role="radio" aria-checked={mode === m} className={mode === m ? `${s.switchBtn} ${s.switchOn}` : s.switchBtn}
                    data-mode={m} onClick={() => setMode(m)}>
                    {m === 'photo' ? copy.modePhoto : copy.modePaste}
                  </button>
                ))}
              </div>

              {mode === 'photo' && files.length > 0 ? (
                // menu-import-pages-1: the first page chosen turns the area into the page cards ("Page 1" ×, "+ Add page", the page line).
                <div className={s.pagesArea} data-upload-area="" data-upload-pages="">
                  <MenuPageCards api={pages} accent="new" translate={pseudo ? pseudoString : undefined} />
                </div>
              ) : mode === 'photo' ? (
                <div className={dragging ? `${s.area} ${s.areaDragging}` : s.area} data-upload-area="" {...dragProps}
                  onClick={e => { if (!(e.target as HTMLElement).closest('button, input')) fileInput.current?.click() }}>
                  <CameraIcon className={s.camera} />
                  <button type="button" className={s.choose} onClick={() => fileInput.current?.click()} disabled={pages.busy}>{copy.choose}</button>
                  <p className={s.hint}>
                    <span className={s.dragHint}>{copy.dragHere} · </span>{t('fields.fileTypes')}
                  </p>
                  {pages.notice && <MenuPageCards api={pages} accent="new" translate={pseudo ? pseudoString : undefined} />}
                  <input ref={fileInput} type="file" multiple accept={MENU_UPLOAD_ACCEPT.join(',')} className={s.fileInput} tabIndex={-1} aria-hidden="true"
                    onChange={e => { void pages.addFiles(e.target.files); e.target.value = '' }} />
                </div>
              ) : (
                <textarea className={s.paste} value={text} onChange={e => setText(e.target.value)} rows={6}
                  placeholder={copy.pastePlaceholder} aria-label={copy.modePaste} />
              )}

              {/* no menu to hand: the sample (Dominic, 9 Dec 2026 — kept), one small line */}
              {SAMPLE_TEMPLATE && (
                <p className={s.sample} data-upload-sample="">
                  {t('noPhoto')} <button type="button" className={s.sampleBtn} onClick={sample}>{t('seeSample')}</button>
                </p>
              )}
            </>
          )}
        </div>

        {/* ── footer ── */}
        {phase === 'working' && (
          <div className={s.foot}>
            <button type="button" className={s.primary} disabled data-upload-building="">{tUp('building')}</button>
            {emailNote}
          </div>
        )}
        {phase === 'ready' && (
          <div className={s.foot}>
            <button type="button" className={s.primary} onClick={() => void openDemo()} data-upload-open="">{tUp('openDemo')}</button>
            <p className={s.noSignup}>{tUp('noSignup')}</p>
            {emailNote}
          </div>
        )}
        {(phase === 'idle' || phase === 'error') && (
          <div className={s.foot}>
            <button type="button" className={s.primary} onClick={() => submit()} disabled={!canSubmit} data-upload-build="">{t('build')}</button>
            <p className={s.note}><a href={privacyHref} target="_blank" rel="noopener noreferrer">{copy.privacy}</a></p>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}
