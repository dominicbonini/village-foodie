'use client'

// app/signup/page.tsx
// Self-serve account creation. Email + password ONLY — everything else is the wizard's job.
//
// ── CONSENT BY CONDUCT, NOT A TICK-BOX ─────────────────────────────────────────────────────────────
// "By creating an account you agree to…" under the submit button, both documents linked and live. A
// tick-box adds friction at the single highest-intent moment in the funnel, and acceptance by conduct is
// the norm for contract terms. What makes it defensible is the RECORD: /api/signup stores
// terms_accepted_at + terms_version, so we can say when and to what.
//
// 🔴 MARKETING IS A SEPARATE, UNTICKED OPT-IN. Bundling it into terms acceptance is not consent under UK
// GDPR/PECR, and a pre-ticked box is not consent either. It is deliberately the only checkbox on the page,
// so it cannot be mistaken for a required step.

import { Suspense, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createSupabaseBrowserClient } from '@/lib/supabase/client'
import { HatchGrabWordmark } from '@/components/brand/HatchGrabWordmark'
// site-chrome-1: the logo links home (inert inside the app) — the focused flows' rule (components/shared/FlowLogo.tsx).
import { BrandHomeLink } from '@/components/shared/BrandHomeLink'
import { HOME_HREF } from '@/components/shared/FlowLogo'
import { useLegalPath } from '@/lib/i18n/use-legal-path'
import { useT, useAppLocale } from '@/lib/i18n/use-t'
import PartnerCodeField from '@/components/PartnerCodeField'   // partners-2
import { useTrialMonths } from '@/lib/trial-months'
import '@/lib/i18n/catalog/auth'
import { errorText } from '@/lib/i18n/customer-errors'
import '@/lib/i18n/catalog/errorsOnboarding'

function SignupForm() {
  const router = useRouter()
  const params = useSearchParams()
  // Language Phase 1c: the words are `auth.signup` / `auth.fields`. No truck exists yet; legal-languages-1 (1 November
  // 2026): the layout's <AuthLocale> provides the visitor's language (proxy.ts decides it), en-GB for an English visitor.
  const t = useT('auth.signup')
  const locale = useAppLocale()   // partners offer: a code's plan name and price come back in this language
  // copy-truth-1 (2 November 2026): the trial's length, read from the plan data by the server layout (lib/trial-months.tsx).
  const trialMonths = useTrialMonths()
  const tField = useT('auth.fields')
  // A refusal is worded from its code (errorsOnboarding), its English `error` the fallback (US polish batch, 19 Oct 2026).
  const tErr = useT('errorsOnboarding')
  // legal-languages-1: the terms the visitor accepts, in their language (the layout's <AuthLocale>); English as before.
  const termsHref = useLegalPath('terms'), privacyHref = useLegalPath('privacy')
  // Carried from the demo's "Save my menu" CTA so the account can be linked to the demo it came from.
  const demo = params.get('demo')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [marketing, setMarketing] = useState(false)   // UNTICKED — see the header
  // J2: optional, unvalidated, never blocks. See the field below.
  const [promoCode, setPromoCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [existing, setExisting] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null); setExisting(false)
    try {
      const res = await fetch('/api/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // emails-i18n-1: the page's language, so the verification email is written in the language the account was made in.
        body: JSON.stringify({ email: email.trim(), password, marketing_opt_in: marketing, demo, signup_code: promoCode.trim(), locale }),
      })
      const data = await res.json()
      if (!data.ok) {
        setError(errorText(tErr, data, t('errorFallback')))
        setExisting(!!data.existing)
        return
      }
      // Sign them straight in — an account created and then a login screen is a pointless wall at the
      // moment they have just committed.
      const supabase = createSupabaseBrowserClient()
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
      if (signInErr) { router.push('/login?message=signed_up'); return }
      router.push('/setup')
    } catch {
      setError(t('errorOffline'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-h-dvh bg-[#111827] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-100 shadow-xl w-full max-w-sm p-8 flex flex-col gap-6">
        <div className="text-center">
          <div className="flex justify-center mb-4"><BrandHomeLink href={HOME_HREF} kind="branding" className="inline-flex hover:opacity-80 transition-opacity" nativeClassName="inline-flex"><HatchGrabWordmark /></BrandHomeLink></div>
          <h1 className="text-xl font-black text-slate-900">{t('title')}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {/* copy-truth-1: the trial's length is data (plans.trial_months) and it starts at signup; 0 = not known, no number shown. */}
            {t('subtitle', { months: trialMonths ?? 0 })}
          </p>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div>
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{tField('email')}</label>
            <input type="email" value={email} onChange={e => setEmail(e.target.value)} required
              autoComplete="email" placeholder={t('emailPlaceholder')}
              className="w-full border border-slate-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{tField('password')}</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} required
              autoComplete="new-password" minLength={8} placeholder={tField('passwordHint')}
              className="w-full border border-slate-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400" />
          </div>

          {/* ── J2: PROMO CODE — OPTIONAL, UNVALIDATED, UNACKNOWLEDGED ──────────────────────────
              Three things it deliberately does NOT do, each of which would be a bug here:
                · it never blocks submit — no `required`, no validation, no error state;
                · it is never checked against anything — there is no list, and an unrecognised code is
                  recorded exactly like a recognised one, because a code is a marketing artifact and
                  nothing about it may stand between an operator and an account;
                · it never confirms a benefit. No "3 months free applied", no discount summary, no tick.
                  NOTHING in the product applies it — it is recorded for tracking and honoured by hand,
                  so any acknowledgement on this screen would be a claim we cannot keep.
              Placed last, below the password, so it reads as an afterthought — which is what it is for
              the great majority of people, who will not have one. */}
          {/* ⛔ UPDATED (partners-2, 16 November 2026): a code IS now checked when it is a partner code — Apply shows its deal
              ("✓ Code applied: 2 extra months free (NCASS)") and the deal is applied when the truck is created. Everything
              above still holds for every OTHER code: optional, never blocks, recorded as typed, honoured by hand. The field
              and its words are components/PartnerCodeField.tsx, shared with the demo's last step. */}
          <PartnerCodeField value={promoCode} onChange={setPromoCode} inputId="signup-code" words={{
            label: t.rich('partnerCodeLabel', { optional: c => <span className="normal-case font-normal text-slate-400">{c}</span> }),
            placeholder: t('codePlaceholder'), apply: t('codeApply'), invalid: t('codeInvalid'), expired: t('codeExpired'),
            applied: (deal, partner) => t('codeApplied', { deal, partner }),
            extraMonths: months => t('dealExtraMonths', { months }), percentOff: (pct, months) => t('dealPercentOff', { pct, months }),
            percentOffPlan: (pct, plan, months) => t('dealPercentOffPlan', { pct, plan, months }), fixedPrice: (plan, price, months) => t('dealFixedPrice', { plan, price, months }),
            planOffer: (plan, months) => t('dealPlanOffer', { plan, months }), locale,
          }} />

          {/* The ONLY checkbox on the page, and it is not required. */}
          <label className="flex items-start gap-2 cursor-pointer">
            <input type="checkbox" checked={marketing} onChange={e => setMarketing(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-orange-600" />
            <span className="text-xs text-slate-500">
              {t('marketing')}
            </span>
          </label>

          {error && (
            <p className="text-sm text-red-600 text-center">
              {error}{' '}
              {existing && <a href="/login" className="underline font-semibold">{t('signIn')}</a>}
            </p>
          )}

          <button type="submit" disabled={busy || !email.includes('@') || password.length < 8}
            className="w-full bg-orange-600 hover:bg-orange-700 text-white font-black py-3 rounded-xl transition-colors disabled:opacity-40">
            {busy ? t('submitting') : t('submit')}
          </button>

          {/* Consent by conduct — directly under the action it refers to, which is what makes it consent. */}
          <p className="text-[11px] text-slate-400 text-center leading-relaxed">
            {t.rich('consent', {
              terms: c => <a href={termsHref} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-600">{c}</a>,
              privacy: c => <a href={privacyHref} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-600">{c}</a>,
            })}
          </p>
        </form>

        <div className="text-center">
          <a href="/login" className="text-xs text-orange-500 hover:text-orange-600">{t('haveAccount')}</a>
        </div>
      </div>
    </div>
  )
}

export default function SignupPage() {
  return <Suspense><SignupForm /></Suspense>
}
