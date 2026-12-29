'use client'

import { useState } from 'react'
import { useLegalPath } from '@/lib/i18n/use-legal-path'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Toggle } from '@/components/dashboard/OrderCard'
import { isNativeApp } from '@/lib/native/device'
import { operatorSignOut } from '@/lib/native/signOut'
import { ThisDeviceSettings } from '@/components/native/OperatorDeviceConfig'
import { VanMenuChooser } from '@/components/native/VanMenuChooser'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/userMenu'

interface UserMenuProps {
  // Account/session control — the identity block shows the LOGGED-IN USER (name + email), NOT the
  // viewed truck (the truck is identified by the central AppHeader). truckName is no longer used by
  // the identity block; kept optional for back-compat with callers that still pass it.
  truckName?: string | null
  operatorName: string | null
  userEmail?: string | null
  token: string
  // Context flags — control which items appear
  showScreenToggle?: boolean    // dashboard only
  showOrderUtilities?: boolean  // dashboard only (Order link, QR, Kitchen)
  showManageLink?: boolean      // dashboard only
  showDashboardLink?: boolean   // manage page only
  isAdmin?: boolean
  // Sign out — defaults TRUE (every existing caller keeps today's behaviour). Passed false by the DEMO
  // dashboard: an anonymous demo visitor has no session to sign out of, so the item would be a dead end.
  showSignOut?: boolean
  /** Identity block (name + email). Passed false by the DEMO dashboard: an anonymous visitor has no
   *  account, so it rendered a bare "—" placeholder — a profile row for a profile that doesn't exist. */
  showIdentity?: boolean
  /** admin-access-refresh: the native-only device items (van chooser, "This device"). Defaults TRUE — every existing caller unchanged;
   *  components/admin/DemoAdminMenu.tsx passes false (an admin's way back to Admin from a demo screen configures no device). */
  deviceItems?: boolean
  /** admin-access-refresh: which edge of the button the dropdown lines up with. Defaults 'right' (every existing caller unchanged); the
   *  demo kitchen screen's admin menu sits near the LEFT edge of a phone, so it opens to the right ('left'). */
  align?: 'left' | 'right'
  // Screen toggle — BINARY: `keepScreenOn` carries the ACTUAL held-state (green on / grey off). Failure copy
  // is a toast raised by the parent's onToggleScreenOn, not a label here.
  keepScreenOn?: boolean
  onToggleScreenOn?: () => void
  // Sound toggle — SAME per-device pref/state as the header (hidden sm:flex there), so a phone operator
  // can still turn sound on/off. Enabling primes the audio (the parent's handler does primeAudio()).
  soundEnabled?: boolean
  onToggleSound?: () => void
  // Order utilities
  copiedOrderLink?: boolean
  onCopyOrderLink?: () => void
  onShowQR?: () => void
  onOpenKDS?: () => void
  /** loyalty-3: opens the Loyalty panel. loyalty-polish-1 (27 Dec 2026): shown at every width — the link row no longer has a "Loyalty". */
  onOpenLoyalty?: () => void
  /** reports-sales-1 (27 Dec 2026): the "Dev preview" switches — passed by the dashboard and Manage only; drawn ONLY on the dev server
   *  (NODE_ENV 'development'; a production build drops the block entirely). */
  devPreview?: boolean
}

/* reports-sales-1: DEV PREVIEW (dev server only). Switches that write this browser's cookies and reload:
 *   Loyalty                    → hg-loyalty-local=on|off            (lib/loyalty/gate.ts) — on by default
 *   Accounting connection      → hg-accounting-preview=on|off       (lib/accounting/preview.ts — Reports › Sales and its Accounting panel)
 *                                hg-accounting-connection=on|off    (lib/accounting/connection-shown.ts — the website's wording) — on by default
 *   Pretend Xero is connected  → hg-accounting-preview=connected    stamps-colour-1 (29 Dec 2026): OFF by default — without it the preview
 *                                                                   shows the real not-connected state (Connect buttons needing keys)
 *   Pretend a day didn't send  → hg-accounting-preview-trouble=failed   reports-one-1 (29 Dec 2026): only while "Pretend Xero is connected"
 *   Pretend Xero is disconnected → hg-accounting-preview-trouble=revoked  is on — Reports › Sales' amber / red banner, statuses and panel
 * A production build never reads any of them (scripts/reports-sales-1.cjs proves it). */
const DEV_COOKIE_AGE = 60 * 60 * 24 * 365
function readCookie(name: string): string | null {
  for (const part of document.cookie.split(';')) { const [k, ...v] = part.trim().split('='); if (k === name) return decodeURIComponent(v.join('=')) }
  return null
}
function writeCookie(name: string, value: string) { document.cookie = `${name}=${value}; path=/; max-age=${DEV_COOKIE_AGE}; samesite=lax` }
type DevLabel = 'devPreview' | 'loyalty' | 'devAccounting' | 'devXeroConnected' | 'devDayFailed' | 'devXeroRevoked'
function DevPreviewSection({ label }: { label: (k: DevLabel) => string }) {
  const loyaltyOn = readCookie('hg-loyalty-local') !== 'off'
  const accountingOn = readCookie('hg-accounting-preview') !== 'off'
  const xeroOn = accountingOn && readCookie('hg-accounting-preview') === 'connected'
  const trouble = xeroOn ? readCookie('hg-accounting-preview-trouble') : null
  const set = (pairs: [string, string][]) => { pairs.forEach(([n, v]) => writeCookie(n, v)); window.location.reload() }
  const row = (k: DevLabel, on: boolean, flip: () => void, attr: Record<string, string>, disabled = false) => (
    <div className="flex items-center justify-between py-1" {...attr}>
      <span className={`text-sm ${disabled ? 'text-slate-400' : 'text-slate-700'}`}>{label(k)}</span>
      <Toggle on={on} disabled={disabled} ariaLabel={label(k)} onToggle={flip} />
    </div>
  )
  return (
    <div className="border-t border-slate-100 bg-amber-50/60 px-4 py-2" data-dev-preview="">
      <p className="text-[11px] font-bold uppercase tracking-wide text-amber-700 mb-1">{label('devPreview')}</p>
      {row('loyalty', loyaltyOn, () => set([['hg-loyalty-local', loyaltyOn ? 'off' : 'on']]), { 'data-dev-preview-loyalty': loyaltyOn ? 'on' : 'off' })}
      {row('devAccounting', accountingOn, () => set([['hg-accounting-preview', accountingOn ? 'off' : 'on'], ['hg-accounting-connection', accountingOn ? 'off' : 'on']]),
        { 'data-dev-preview-accounting': accountingOn ? 'on' : 'off' })}
      {row('devXeroConnected', xeroOn, () => set([['hg-accounting-preview', xeroOn ? 'on' : 'connected'], ['hg-accounting-connection', 'on']]),
        { 'data-dev-preview-xero': xeroOn ? 'on' : 'off' }, !accountingOn)}
      {row('devDayFailed', trouble === 'failed', () => set([['hg-accounting-preview-trouble', trouble === 'failed' ? 'none' : 'failed']]),
        { 'data-dev-preview-day-failed': trouble === 'failed' ? 'on' : 'off' }, !xeroOn)}
      {row('devXeroRevoked', trouble === 'revoked', () => set([['hg-accounting-preview-trouble', trouble === 'revoked' ? 'none' : 'revoked']]),
        { 'data-dev-preview-xero-revoked': trouble === 'revoked' ? 'on' : 'off' }, !xeroOn)}
    </div>
  )
}

export default function UserMenu({
  truckName,
  operatorName,
  userEmail,
  token,
  showScreenToggle,
  showOrderUtilities,
  showManageLink,
  showDashboardLink,
  isAdmin,
  showSignOut = true,
  showIdentity = true,
  deviceItems = true,
  align = 'right',
  keepScreenOn = false,
  onToggleScreenOn,
  soundEnabled = true,
  onToggleSound,
  copiedOrderLink,
  onCopyOrderLink,
  onShowQR,
  onOpenKDS,
  onOpenLoyalty,
  devPreview,
}: UserMenuProps) {
  const t = useT('userMenu')
  // legal-languages-1: the documents in the truck's language (English with no provider — the admin page — as before).
  const privacyHref = useLegalPath('privacy'), termsHref = useLegalPath('terms')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [deviceOpen, setDeviceOpen] = useState(false)   // "This device" sheet (native-only)
  // Identity = the LOGGED-IN USER: prefer their name, fall back to their email. Avatar initial
  // follows whichever we show.
  const displayName = (operatorName && operatorName.trim()) || null
  const identityLabel = displayName || userEmail || null
  const initial = (identityLabel || '?').charAt(0).toUpperCase()

  const handleSignOut = async () => {
    // Clears the SESSION only — never touches van_devices, so the device stays pinned to its truck/van/
    // screen and the next person lands on the same device config (person-switch, not device reconfigure).
    // Native-aware: app clears the native session + soft-routes in-app; web unchanged (cookie + hard nav).
    await operatorSignOut(router)
  }

  const hasMiddleSection = showScreenToggle || showOrderUtilities

  return (
    <div className="relative">
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-1.5 rounded-xl px-2 py-1 hover:bg-white/10 transition-colors"
        aria-label={t('menuLabel')}
      >
        <div className="w-8 h-8 rounded-full bg-orange-100 flex items-center justify-center text-sm font-semibold text-orange-700">
          {initial}
        </div>
        <svg
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <>
          {/* Backdrop */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />

          {/* Dropdown */}
          <div className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-2 w-60 bg-white rounded-xl shadow-lg border border-slate-100 z-50 overflow-hidden`}>

            {/* Identity block — the LOGGED-IN USER (not the viewed truck). Line 1 = their name
                (or email if no name), line 2 = their email (omitted when it would duplicate line 1). */}
            {showIdentity && (
              <div className="px-4 py-3 border-b border-slate-100">
                <p className="text-sm font-semibold text-slate-800 truncate">{identityLabel || '—'}</p>
                {displayName && userEmail && (
                  <p className="text-xs text-slate-400 truncate mt-0.5">{userEmail}</p>
                )}
              </div>
            )}

            {/* Screen on — dashboard only, mobile only */}
            {/* Screen on — dashboard only, mobile only. BINARY: green "Screen on" when held, grey "Screen off"
                otherwise. `keepScreenOn` here IS the held-state (parent passes screenHeld). Failure → toast. */}
            {showScreenToggle && (
              <div className="sm:hidden px-4 py-2 border-b border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-700">{keepScreenOn ? t('screenOn') : t('screenOff')}</span>
                  <Toggle on={keepScreenOn} onToggle={() => onToggleScreenOn?.()} />
                </div>
              </div>
            )}

            {/* Sound — dashboard only, mobile only (the header toggle is hidden sm:flex). SAME per-device
                pref as the header; parent's onToggleSound primes audio on enable. Placed right after Screen,
                per the canonical dropdown order (identity → Screen → Sound → utilities → …). */}
            {showScreenToggle && onToggleSound && (
              <div className="sm:hidden px-4 py-2 border-b border-slate-100">
                <div className="flex items-center justify-between">
                  {/* 🔴 "New-order sound" ON BOTH SURFACES. It read "Sound on"/"Sound off", which named
                      the STATE and not the thing; the KDS's wording is more precise about what dings and
                      the dashboard moves to it. ⚠️ ONLY THE WORDS ALIGN — this keeps its `<Toggle>` and
                      the KDS keeps its chip, because a lone Toggle would be the odd one out in the KDS's
                      chip family. The state is now carried by the Toggle alone, which is what a switch is
                      for. */}
                  <span className="text-sm text-slate-700">{`${soundEnabled ? '🔔' : '🔕'} ${t('newOrderSound')}`}</span>
                  <Toggle on={soundEnabled} onToggle={() => onToggleSound()} />
                </div>
              </div>
            )}

            {/* Utility actions — dashboard only, mobile only */}
            {showOrderUtilities && (
              <div className="sm:hidden border-b border-slate-100">
                <button
                  onClick={() => { onCopyOrderLink?.(); setOpen(false) }}
                  className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 w-full hover:bg-slate-50 text-left"
                >
                  <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/>
                  </svg>
                  {copiedOrderLink ? `✓ ${t('copied')}` : t('orderLink')}
                </button>
                <button
                  onClick={() => { onShowQR?.(); setOpen(false) }}
                  className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 w-full hover:bg-slate-50 text-left"
                >
                  <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"/>
                  </svg>
                  {t('qrCode')}
                </button>
                <button
                  onClick={() => { onOpenKDS?.(); setOpen(false) }}
                  className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 w-full hover:bg-slate-50 text-left"
                >
                  <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/>
                  </svg>
                  {t('kitchenScreen')}
                </button>
              </div>
            )}

            {/* loyalty-3: Loyalty, straight after Order link / QR code / Kitchen screen. Pro / Unlimited with loyalty on only.
                loyalty-polish-1 (27 Dec 2026): at every width — it left the dashboard's link row, which reads as it did before loyalty-3. */}
            {showOrderUtilities && onOpenLoyalty && (
              <div className="border-b border-slate-100">
                <button
                  onClick={() => { onOpenLoyalty(); setOpen(false) }}
                  className="flex items-center gap-2 px-4 py-2 text-sm text-slate-700 w-full hover:bg-slate-50 text-left"
                  data-menu-loyalty=""
                >
                  <svg className="w-4 h-4 text-slate-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/>
                  </svg>
                  {t('loyalty')}
                </button>
              </div>
            )}

            {/* Divider after middle section — only if it rendered anything */}
            {hasMiddleSection && <div className="sm:hidden" />}

            {/* Van chooser (native only) — always shows the CURRENT van; switchable when the truck has >1
                van (any truck member may switch — permission note lives in VanMenuChooser). Self-guards on
                isNativeApp + renders null until the van state loads. */}
            {deviceItems && <VanMenuChooser token={token} />}

            {/* This device (native app only) — per-device/user config, NOT role-gated and NOT sm:hidden so
                a staff member who can't reach Manage can still configure their own device on the iPad. */}
            {deviceItems && isNativeApp() && (
              <button
                onClick={() => { setDeviceOpen(true); setOpen(false) }}
                className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 w-full text-left"
              >
                📱 {t('thisDevice')}
              </button>
            )}

            {/* Manage link */}
            {showManageLink && (
              <Link
                href={`/manage/${token}`}
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                ⚙️ {t('manage')}
              </Link>
            )}

            {/* Orders dashboard link — mobile only (desktop header already has it) */}
            {showDashboardLink && (
              <a
                href={`/dashboard/${token}`}
                className="sm:hidden flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50 w-full"
              >
                ← {t('ordersDashboard')}
              </a>
            )}

            {isAdmin && (
              <Link
                href="/admin"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                🔐 {t('admin')}
              </Link>
            )}

            {/* ── 🔴 LEGAL LINKS — AN APP STORE REQUIREMENT, NOT A COURTESY ────────────────────────────
                Guideline 5.1.1(i) requires the privacy policy to be reachable INSIDE the app, not only in
                App Store Connect metadata.
                🔴 THIS IS THE ONLY SURFACE EVERY ROLE REACHES, WHICH IS WHY THE LINKS LIVE HERE.
                Established by audit, 10 August 2026: `owner` and `manager` reach Manage; `staff` do NOT —
                app/manage/[token]/page.tsx REDIRECTS them out (`if (userRole === 'staff') router.replace`)
                and `staff` appears in no tab's `roles` array. The two surfaces all three roles reach are
                the DASHBOARD and the KDS, and this menu renders on the dashboard for every role (its only
                wrapper is a demo/breakpoint one, never a role gate). So one placement here serves owner,
                manager and staff by the SAME route.
                ⚠️ THEY WERE BRIEFLY MOVED TO Manage → Settings (10 August) AND MOVED BACK THE SAME DAY.
                That placement left staff with NO in-app route at all, which is a compliance failure, not
                a UX preference. Do not move them there again.
                ⚠️ CORRECTION — THIS COMMENT USED TO CLAIM UserMenu IS ON "dashboard, KDS, manage, admin".
                IT IS NOT ON THE KDS AND NEVER HAS BEEN. Three render sites only: the dashboard, manage and
                admin (`grep -rn "<UserMenu"`). The KDS has a "This device" sheet and no account menu.
                🔴 A STAFF MEMBER ON THE KDS REACHES THESE IN ONE EXTRA TAP, via the KDS header's
                unconditional "← Dashboard" link — which exists precisely because staff are auto-routed to
                that screen. That is the honest cost, and it is the reason no link is put in the order
                screen's own chrome.
                ⚠️ UNCONDITIONAL — no `showSignOut`/`isAdmin`-style gate, and no native check. The same
                reasoning this component already records for "This device": ungated so a staff member who
                cannot reach Manage is still served. A demo visitor and a logged-out viewer are also
                exactly the people most likely to want the privacy policy before committing.
                🔴 NOT PEERS OF Manage AND Sign out, AND THEY MUST NOT BECOME THEM. Below an `<hr>`, at
                `text-xs text-slate-500` against the actions' `text-sm text-slate-700` — a quiet block, not
                two more action items. That styling is the whole reason this placement is unobjectionable;
                promoting it to the action list is what would make the menu feel cluttered.
                Routes come from lib/legal.ts; never type them here. */}
            {devPreview && process.env.NODE_ENV === 'development' && <DevPreviewSection label={k => t(k)} />}

            <hr className="border-slate-100" />
            <Link
              href={privacyHref}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-4 py-2.5 text-xs text-slate-500 hover:bg-slate-50"
            >
              {t('privacy')}
            </Link>
            <Link
              href={termsHref}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 px-4 py-2.5 text-xs text-slate-500 hover:bg-slate-50"
            >
              {t('terms')}
            </Link>

            {/* Sign out — every caller EXCEPT the demo dashboard (no session exists to end). The <hr> is
                tied to the button so a hidden sign-out doesn't leave a dangling divider. */}
            {showSignOut && (
              <>
                <hr className="border-slate-100" />
                <button
                  onClick={handleSignOut}
                  className="w-full text-left px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"
                >
                  {t('signOut')}
                </button>
              </>
            )}
          </div>
        </>
      )}

      {/* "This device" sheet — ThisDeviceSettings (default screen · van · notifications). Native-only
          (ThisDeviceSettings self-guards on isNativeApp and renders its own card + "this device only" note).
          Rendered only on tap → no SSR/hydration concern. */}
      {deviceOpen && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 p-4"
          onClick={() => setDeviceOpen(false)}>
          <div className="w-full max-w-sm" onClick={e => e.stopPropagation()}>
            <div className="flex justify-end mb-1">
              <button onClick={() => setDeviceOpen(false)} aria-label={t('close')}
                className="text-white/80 hover:text-white text-3xl leading-none">×</button>
            </div>
            <div className="bg-white rounded-2xl shadow-2xl max-h-[85vh] overflow-y-auto">
              <ThisDeviceSettings token={token} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
