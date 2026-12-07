'use client'
// components/demo/DemoQuestion.tsx — "QUESTIONS?" IN THE DEMO (demo-kitchen-4, 7 December 2026, docs/demo-kitchen-4-report.md;
// Dominic's approved mockup). A small sheet on a phone, a modal on a laptop: "Ask a question", the question, the visitor's email,
// "Send" and "I'll reply by email." — then "Sent. I'll reply by email."
//
// 🔴 THE EMAIL IS PRE-FILLED ONLY FROM THIS BROWSER: what it kept when it built the demo (lib/demo-board-build demoEmailFor —
// sessionStorage, written by the build form). It is NEVER asked of the server, by slug or by anything else. Opened from the emailed
// link on another device, the field starts empty. Required, and checked with the contact form's own rules (lib/contact.ts).
// It posts to /api/demo/question — the contact form's backend (lib/demo-question.ts), with the same bot checks (the hidden trap
// field and the render timestamp this page was given by /try/<slug>), the same limits plus a per-demo one.
import { useEffect, useId, useRef, useState } from 'react'
import { useT, useAppLocale } from '@/lib/i18n/use-t'
import { demoEmailFor } from '@/lib/demo-board-build'
import { CONTACT_LIMITS, CONTACT_TRAP_FIELD, validateContact, type ContactFieldError, type ContactResult } from '@/lib/contact'
import '@/lib/i18n/catalog/demoWalk'
import '@/lib/i18n/catalog/contactPage'
import '@/lib/i18n/catalog/demoGetStarted'

export function DemoQuestion({ slug, renderToken, variant, onClose }: {
  slug: string; renderToken: string | null; variant: 'sheet' | 'modal'; onClose: () => void
}) {
  const t = useT('demoWalk')
  const tForm = useT('contactPage')
  const tGs = useT('demoGetStarted')
  const locale = useAppLocale()
  const id = useId()
  // Read once, on open, from this tab's own storage — never from the server.
  const [email, setEmail] = useState(() => demoEmailFor(slug))
  const [message, setMessage] = useState('')
  const [trap, setTrap] = useState('')
  const [errors, setErrors] = useState<{ email?: ContactFieldError; message?: ContactFieldError }>({})
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed' | 'limited'>('idle')
  const box = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { box.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const errText = (k: ContactFieldError | undefined) => {
    if (!k) return null
    if (k === 'messageTooShort') return tForm('form.errors.messageTooShort', { min: CONTACT_LIMITS.messageMin })
    if (k === 'messageTooLong') return tForm('form.errors.messageTooLong', { max: CONTACT_LIMITS.messageMax })
    if (k === 'emailTooLong') return tForm('form.errors.emailTooLong', { max: CONTACT_LIMITS.email })
    if (k === 'emailRequired' || k === 'emailInvalid') return tForm(`form.errors.${k}`)
    return null
  }

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    if (state === 'sending') return
    const f = validateContact({ topic: 'question', name: 'Demo visitor', email: email.trim(), business: '', message: message.trim() })
    const mine = { email: f.email, message: f.message }
    setErrors(mine)
    if (mine.email || mine.message) return
    setState('sending')
    try {
      const res = await fetch('/api/demo/question', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, email: email.trim(), message: message.trim(), locale, rendered: renderToken, [CONTACT_TRAP_FIELD]: trap }),
      })
      const body = (await res.json().catch(() => null)) as ContactResult | null
      if (body?.ok) { setState('sent'); return }
      if (body && !body.ok && body.code === 'invalid') { setErrors({ email: body.fields.email, message: body.fields.message }); setState('idle'); return }
      setState(body && !body.ok && body.code === 'rate_limited' ? 'limited' : 'failed')
    } catch { setState('failed') }
  }

  const sheet = variant === 'sheet'
  return (
    <div className={`fixed inset-0 z-[90] flex ${sheet ? 'items-end' : 'items-center justify-center p-6'} bg-slate-900/50`} onClick={onClose} data-question={variant}>
      <div role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} onClick={e => e.stopPropagation()}
        className={`bg-white w-full shadow-2xl px-5 pt-5 ${sheet ? 'rounded-t-3xl' : 'max-w-md rounded-2xl pb-5'}`}
        style={sheet ? { paddingBottom: 'max(20px, env(safe-area-inset-bottom))' } : undefined}>
        <div className="flex items-start justify-between gap-3">
          <h2 id={`${id}-title`} className="text-lg font-black text-slate-900">{t('askTitle')}</h2>
          <button type="button" onClick={onClose} aria-label={tGs('close')} className="-mt-1 -mr-1 w-9 h-9 rounded-full text-slate-500 hover:bg-slate-100 text-xl leading-none">×</button>
        </div>
        {state === 'sent' ? (
          <p className="mt-3 mb-2 text-base font-bold text-green-700" role="status" data-question-sent>{t('askSent')}</p>
        ) : (
          <form onSubmit={send} noValidate className="mt-3 space-y-3">
            {/* The contact form's trap field: off-screen, no tab stop, never seen or filled by a person. */}
            <input type="text" name={CONTACT_TRAP_FIELD} value={trap} onChange={e => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" aria-hidden="true"
              className="absolute -left-[9999px] w-px h-px opacity-0" />
            <div>
              <textarea ref={box} rows={4} maxLength={CONTACT_LIMITS.messageMax} value={message} onChange={e => setMessage(e.target.value)}
                placeholder={t('askPlaceholder')} aria-label={t('askPlaceholder')} aria-invalid={!!errors.message} aria-describedby={errors.message ? `${id}-m` : undefined}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-orange-400" data-question-message />
              {errors.message && <p id={`${id}-m`} className="text-xs text-red-600 mt-1">{errText(errors.message)}</p>}
            </div>
            <div>
              <label htmlFor={`${id}-e`} className="block text-xs font-bold text-slate-600 mb-1">{tForm('form.emailLabel')}</label>
              <input id={`${id}-e`} type="email" inputMode="email" autoComplete="email" required maxLength={CONTACT_LIMITS.email} value={email} onChange={e => setEmail(e.target.value)}
                aria-invalid={!!errors.email} aria-describedby={errors.email ? `${id}-x` : undefined}
                className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-orange-400" data-question-email />
              {errors.email && <p id={`${id}-x`} className="text-xs text-red-600 mt-1">{errText(errors.email)}</p>}
            </div>
            {state === 'failed' && <p className="text-sm text-red-600" role="alert">{t('failed')}</p>}
            {state === 'limited' && <p className="text-sm text-red-600" role="alert">{tForm('form.errors.rateLimited', { email: 'hello@hatchgrab.com' })}</p>}
            <div className="flex items-center gap-3 flex-wrap">
              <button type="submit" disabled={state === 'sending'}
                className="bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-black px-6 py-2.5 rounded-xl" data-question-send>
                {state === 'sending' ? tForm('form.sending') : t('askSend')}
              </button>
              <p className="text-sm text-slate-600">{t('askReply')}</p>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
