'use client'
// components/admin/WelcomeEmailStatus.tsx — emails-i18n-1 (15 December 2026, docs/emails-i18n-1-report.md Part C): on a truck with an
// owner account, Admin shows whether the operator welcome email went ("Welcome email sent" / "Welcome email failed", from
// public.operator_welcome_emails through /api/admin/welcome-email) and offers:
//   • "Resend welcome email" — the same email with NO password in it; the login is not touched.
//   • "Resend with a new temporary password" — asks first (it replaces the owner's password), then sets a new temporary one, sends it,
//     and shows it here once with a copy button, exactly as "+ Create operator account" does.
// Admin only, so its words are English (35.an-20).
import { useEffect, useState } from 'react'
import { nativeAuthHeader } from '@/lib/native/session'
import { CopyButton } from '@/components/dashboard/CopyButton'
import { whenUK } from '@/lib/admin-format'

export interface WelcomeAttemptView {
  kind: 'created' | 'resend' | 'resend_new_password'
  status: 'sent' | 'failed'
  attemptedAt: string
  providerMessageId?: string | null
  error: string | null
  locale?: string | null
}

const KIND_LABEL: Record<WelcomeAttemptView['kind'], string> = {
  created: 'when the account was created',
  resend: 'resent, without a password',
  resend_new_password: 'resent with a new temporary password',
}

/** GET /api/admin/welcome-email — the truck's latest attempt (null = none on record), or an error to show. */
async function fetchWelcomeStatus(truckId: string): Promise<{ welcome: WelcomeAttemptView | null; error: string | null }> {
  try {
    const res = await fetch(`/api/admin/welcome-email?truckId=${encodeURIComponent(truckId)}`, { headers: await nativeAuthHeader() })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { welcome: null, error: data.error || `Could not read the welcome email status (${res.status}).` }
    return { welcome: data.welcome ?? null, error: null }
  } catch (e) {
    return { welcome: null, error: e instanceof Error ? e.message : 'Network error' }
  }
}

export default function WelcomeEmailStatus({ truckId, initial }: { truckId: string; initial?: WelcomeAttemptView | null }) {
  const [welcome, setWelcome] = useState<WelcomeAttemptView | null | undefined>(initial)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [busy, setBusy] = useState<null | 'resend' | 'new'>(null)
  const [confirmNew, setConfirmNew] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState<string | null>(null)

  // Read the latest attempt once per truck. The state is set only after the request answers (never synchronously in the effect).
  useEffect(() => {
    if (initial !== undefined) return
    let live = true
    void fetchWelcomeStatus(truckId).then(r => {
      if (!live) return
      if (r.error) setLoadError(r.error)
      else setWelcome(r.welcome)
    })
    return () => { live = false }
  }, [initial, truckId])

  const resend = async (withNewPassword: boolean) => {
    setBusy(withNewPassword ? 'new' : 'resend')
    setActionError(null)
    setNewPassword(null)
    try {
      const res = await fetch('/api/admin/welcome-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({ truckId, newPassword: withNewPassword }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.ok) { setActionError(data.error || `Something went wrong (${res.status}).`); return }
      setWelcome(data.welcome)
      if (data.tempPassword) setNewPassword(data.tempPassword)
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Network error')
    } finally {
      setBusy(null)
      setConfirmNew(false)
    }
  }

  return (
    <div className="flex flex-col gap-2" data-welcome-email>
      {welcome === undefined && !loadError && <p className="text-xs text-slate-400">Checking the welcome email…</p>}
      {loadError && <p className="text-xs text-red-600">{loadError}</p>}
      {welcome === null && <p className="text-xs text-slate-500" data-welcome-status="none">No welcome email on record (accounts made before 15 December 2026 weren&apos;t recorded).</p>}
      {welcome && (
        <div data-welcome-status={welcome.status}>
          {welcome.status === 'sent'
            ? <p className="text-xs font-semibold text-teal-700">✓ Welcome email sent</p>
            : <p className="text-xs font-semibold text-red-700">⚠️ Welcome email failed</p>}
          <p className="text-[11px] text-slate-500 mt-0.5">
            {whenUK(welcome.attemptedAt)} · {KIND_LABEL[welcome.kind]}{welcome.locale ? ` · ${welcome.locale}` : ''}
          </p>
          {welcome.status === 'failed' && welcome.error && <p className="text-[11px] text-red-600 mt-0.5 break-words">{welcome.error}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => resend(false)}
          disabled={!!busy}
          className="text-xs px-3 py-1.5 border border-teal-200 text-teal-700 rounded-lg hover:bg-teal-50 disabled:opacity-40"
        >
          {busy === 'resend' ? 'Sending…' : 'Resend welcome email'}
        </button>
        {!confirmNew ? (
          <button
            onClick={() => setConfirmNew(true)}
            disabled={!!busy}
            className="text-xs px-3 py-1.5 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50 disabled:opacity-40"
          >
            Resend with a new temporary password
          </button>
        ) : (
          <div className="w-full border border-amber-200 bg-amber-50 rounded-lg p-2.5">
            <p className="text-[11px] text-amber-800">
              This replaces the owner&apos;s current password with a new temporary one. They&apos;ll choose their own again when they log in.
            </p>
            <div className="flex gap-2 mt-2">
              <button onClick={() => setConfirmNew(false)} disabled={!!busy} className="text-xs px-3 py-1.5 border border-slate-200 text-slate-600 rounded-lg bg-white">Cancel</button>
              <button onClick={() => resend(true)} disabled={!!busy} className="text-xs px-3 py-1.5 bg-amber-600 text-white rounded-lg disabled:opacity-40">
                {busy === 'new' ? 'Setting and sending…' : 'Set a new password and send'}
              </button>
            </div>
          </div>
        )}
      </div>
      {actionError && <p className="text-xs text-red-600">{actionError}</p>}
      {newPassword && (
        <div>
          <label className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">New temporary password — copy this now</label>
          <div className="mt-1 flex gap-2">
            <code className="flex-1 bg-slate-100 rounded-lg px-3 py-2 text-sm font-mono" data-welcome-new-password>{newPassword}</code>
            <CopyButton value={newPassword} describedAs="temporary password" className="shrink-0 px-3 py-2 text-xs" />
          </div>
        </div>
      )}
    </div>
  )
}
