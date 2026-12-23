// app/admin/page.tsx
// Village Foodie admin panel — manage truck plans, trials, and feature overrides
// Protected by Supabase session: operators.is_admin = true required

'use client'

// The one clipboard control. See components/dashboard/CopyButton.tsx — nothing on this page
// hand-rolls a copy button any more.
import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import type { Feature } from '@/lib/features'
import { activePlans, planByKey, planPriceFor, effectivePlan, expiryFallbackFor, plansInOrder, trialEndFor, extendTrialEnd, type PlanCatalog, type PlanKey, type PlanRow } from '@/lib/plans'
import { safeHref } from '@/lib/safe-href'
import { STOPPED_AFTER_MS, STOPPED_AFTER_LABEL, CHECK_CRON_EXPRESSION, CADENCE_DERIVED } from '@/lib/custom-domain/cadence'
import { formatAmount, pctLabel } from '@/lib/money-format'
import { moneyFormatOf, intlMoneyFormatOf, type CountrySettings } from '@/lib/country-settings-types'
// 🔴 The plan matrix shows the PUBLIC pages' country (named once — the visitor picker comes later); one
// truck's modal shows THAT truck's country. Both arrive in the authenticated /api/admin response.
import AppHeader from '@/components/shared/AppHeader'
import { CopyButton } from '@/components/dashboard/CopyButton'
import UserMenu from '@/components/dashboard/UserMenu'
import { operatorSignOut } from '@/lib/native/signOut'
import { nativeAuthHeader } from '@/lib/native/session'   // native app sends its Bearer; {} on web (cookie path unchanged)
import { createSlug } from '@/lib/utils'   // slug preview in the create-truck modal — SAME fn provision-truck derives with
import { formatTimeRange, DISCOVERY_TIME_SETTINGS } from '@/lib/time-utils'   // canonical event-time rendering (never raw — no seconds)
import { AppLink } from '@/components/native/AppLink'   // internal-route anchor: soft-nav in native, plain <a> on web
import OutreachPanel from '@/components/admin/OutreachPanel'   // the outreach console, rendered as a tab
import PartnersTab from '@/components/admin/PartnersTab'       // partners-1: associations, organisers, consultants, suppliers
import DiscoveryEventsPanel from '@/components/admin/DiscoveryEventsPanel' // discovery_events viewer/amender
import TemplatesPanel from '@/components/admin/TemplatesPanel' // outreach message templates (DB-backed)
import ScreenshotsPanel from '@/components/admin/ScreenshotsPanel' // the screenshot uploader, rendered as a tab
import CountriesTab from '@/components/admin/CountriesTab'           // per-country prices, fees and formats
import PricingCheckTab from '@/components/admin/PricingCheckTab'     // competitor prices vs ours, per country (admin only)
import { whenUK, countryName } from '@/lib/admin-format'                  // demo-kitchen-3: Admin › Trucks' Created / Country
import DemoMenuFiles from '@/components/admin/DemoMenuFiles'   // menu-import-pages-1: a demo row's menu pages
import DemosTab from '@/components/admin/DemosTab'                   // demo-2: the demos, their menus and the funnel
import WelcomeEmailStatus, { type WelcomeAttemptView } from '@/components/admin/WelcomeEmailStatus'   // emails-i18n-1: the welcome email's status + resend
import { TruckPartnerCode } from '@/components/admin/TruckPartnerCode'   // partner-code-admin-1: Edit › Partner code
import FaqTab from '@/components/admin/FaqTab'                       // faq-1: the FAQ's sections, questions, check and notes
import InboxTab from '@/components/admin/InboxTab'                   // inbox-1: every incoming email, read and answered side by side
import { AdminRefreshProvider, AdminRefreshButton, useAdminRefreshHost, useRegisterAdminRefresh } from '@/components/admin/admin-refresh'   // admin-access-refresh
import { OPEN_INBOX_EVENT, INBOX_COUNT_EVENT } from '@/lib/inbox/open'
import { useSignupCountries } from '@/components/setup/WhereBasedStep'  // switched-on countries (create-truck)

interface AdminTruck {
  /** demo-kitchen-3: trucks.created_at — Admin › Trucks' Created column (UK time). */
  created_at?: string | null
  id: string
  /** ISO country, from /api/admin's select — keys this truck's own country settings. */
  country?: string
  name: string
  slug: string | null
  dashboard_token: string | null
  plan: PlanKey
  trial_expires_at: string | null
  /** trucks.timezone — the zone a trial's end of day is counted in (null → the country's default). */
  timezone?: string | null
  plan_price_override_minor?: number | null
  /** partners-2: the partner code it signed up with (from /api/admin), or absent. */
  referred_code?: string | null
  plan_price_override_until?: string | null
  plan_price_override_note?: string | null
  feature_overrides: Record<string, boolean> | null
  active: boolean
  auto_accept: boolean
  contact_email: string | null
  onboarded_at: string | null
  operator_id: string | null
  lifetime_discount_pct: number | null
  lifetime_discount_note: string | null
  hide_pricing: boolean
  show_on_vf: boolean
  show_on_hg: boolean
  order_link_vf: boolean
  order_link_hg: boolean
  custom_domain?: string | null
  custom_domain_verified_at?: string | null
  custom_domain_confirmed_at?: string | null
  custom_domain_setup_state?: string | null
  custom_domain_setup_started_at?: string | null
  custom_domain_last_checked_at?: string | null
  custom_domain_last_ok_at?: string | null
  custom_domain_last_seen_value?: string | null
  is_customer: boolean
  excluded: boolean
  scraper_preference?: 'auto' | 'manual' | 'both' | null
  schedule_url?: string | null
  scraper_rule?: 'scroll_lazy' | 'scroll_next' | null
  scraper_learning_complete?: boolean
  scraper_first_run_at?: string | null
  scraper_update_day?: number | null
  scraper_last_changed_at?: string | null
  scraper_last_empty_notify_at?: string | null
  scraper_last_hash?: string | null
}

interface DiscoveryTruck {
  /** demo-kitchen-3: discovery_trucks.created_at — Admin › Trucks' Created column (UK time). */
  created_at?: string | null
  /** demo-kitchen-3: discovery_trucks.country — the Country column (now read by lib/admin-payload adminDiscovery). */
  country?: string | null
  id: string
  name: string
  visibility: 'public' | 'hg_only' | 'hidden'
  hatchgrab_truck_id: string | null
  exclude_reason: string | null
  show_on_vf: boolean
  show_on_hg: boolean
  excluded: boolean
}

// ── Create-truck form ────────────────────────────────────────────────────────────────────────────────
// Mirrors ProvisionTruckOptions in lib/provision-truck.ts. Kept as plain strings so the inputs stay
// controlled; coerced at submit (kitchen_capacity → number, blank optionals → omitted).
interface NewTruckForm {
  name: string
  slug: string
  kind: 'operator' | 'demo'
  visibility: 'hidden' | 'public'
  contactEmail: string
  cuisineType: string
  vanName: string
  /** Phase 2D-1 — '' until chosen; the select shows (and submit sends) the location guess until then. */
  country: string
}

const NEW_TRUCK_DEFAULTS: NewTruckForm = {
  name: '',
  slug: '',
  kind: 'operator',
  visibility: 'hidden',   // fail-safe — going public is an explicit act (see §4.3 of the onboarding spec)
  contactEmail: '',
  cuisineType: '',
  vanName: 'Van 1',
  country: '',
}

// The endpoint's error shape. `code` distinguishes 400 validation/reserved-prefix from 409
// unique-exhausted; `orphanTruckId` appears ONLY when a truck row was created and the compensating
// delete also failed — i.e. a real row is stranded and needs manual cleanup.
interface NewTruckError {
  message: string
  code?: string
  status: number
  orphanTruckId?: string
}

// ── Delete truck ─────────────────────────────────────────────────────────────────────────────────────
// The dry-run payload from GET /api/admin/delete-truck — real row counts, so the confirm screen shows what
// is actually about to be destroyed rather than a bland "are you sure?".
interface DeleteImpactRow { label: string; count: number | null }

interface DeleteTarget {
  truck: Pick<AdminTruck, 'id' | 'name' | 'slug' | 'operator_id' | 'plan' | 'active' | 'excluded'>
  impact: DeleteImpactRow[]
  requiresOperatorOverride: boolean
}

interface DeleteFailure {
  message: string
  code?: string
  failedStep?: string
  partial?: boolean
}

interface CreateTruckResponse {
  truck: {
    id: string
    slug: string
    name: string
    plan: PlanKey
    dashboard_token: string
    active: boolean
    excluded: boolean
    show_on_vf: boolean
    show_on_hg: boolean
  }
  van: { id: string; name: string; kds_token: string | null } | null
  urls: { manage: string; dashboard: string; order: string }
  /** ADDITIVE — the discovery row this truck was promoted from, or null for a blank create. */
  linkedDiscoveryTruckId?: string | null
  warnings: string[]
}

// ── Provision demo (TEMPORARY test scaffolding — see app/api/admin/provision-demo/route.ts) ──────────
interface ProvisionDemoResponse {
  mode: 'first-run' | 're-provision'
  truck: { id: string; slug: string; van_id: string | null }   // demo-kitchen-3: the response no longer carries the dashboard token
  event: {
    id: string; event_date: string; start_time: string; end_time: string
    status: string | null; opened_at: string | null; van_id: string | null; slotsGenerated: number
  }
  counts: { categories: number; items: number; slotCapacityRows: number; orders: number; seededOrders: number }
  menu:
    | { kind: 'imported'; inserted: number; partial: boolean; shortfall: number; commit: CommitSummary }
    | { kind: 'template'; inserted: number; template: string; commit: CommitSummary }
    | { kind: 'failed'; reason: string; commit?: CommitSummary }
  urls: { walkthrough: string; order: string; public?: string }   // demo-kitchen-3: no dashboard / kds token links
  warnings: string[]
}

interface CommitSummary {
  ok: boolean
  inserted: number
  skipped: number
  failed: { type: string; name: string; error: string }[]
  submitted: number
  unaccounted: number
  groupsCreated: number
  optionsCreated: number
}

/* ⛔ PLAN_ORDER AND FEE_COLUMN_FOR WERE HERE (plans-data-model Stage A, 19 October 2026). The plan list, its order, names
 * and prices are public.plans / public.plan_prices, delivered by /api/admin as `plans` and read through lib/plans.ts. */

const OVERRIDEABLE_FEATURES: Feature[] = [
  'cook_screen',
  'multi_device_kds',
  'online_payments',
  'advance_preordering',
  'ticket_printing',
]

/** A plan's badge colour, from its FLAGS — never its name (Stage A): trial, demo, other internal, the expiry fallback,
 *  any other public plan. Unknown → slate. */
const planBadgeClass = (p: PlanRow | null): string =>
  !p ? 'bg-slate-100 text-slate-500'
    : p.isTrial ? 'bg-teal-100 text-teal-700'
    : p.isDemo ? 'bg-pink-100 text-pink-700'
    : p.isInternal ? 'bg-purple-100 text-purple-700'
    : p.isExpiryFallback ? 'bg-slate-100 text-slate-600'
    : 'bg-blue-100 text-blue-700'
// Presentation-only pseudo-plan for scraped discovery rows (NOT in the Plan enum; derived from row type).
const DISCOVERY_BADGE = 'bg-slate-100 text-slate-500'

// ── THE TABS, DECLARED ONCE ─────────────────────────────────────────────────────────────────────
// 🔴 THIS REPLACES THE ICON/LABEL TERNARIES. The note left on those said "if a fifth tab arrives, make
// it a map" — 'screenshots' is the fifth, so this is that map. Two ternaries with five arms each is two
// places to forget, and the ORDER of the arms silently decides which tab is the fall-through `:` case.
// ⚠️ The `?tab=` validator below reads THIS OBJECT rather than repeating the names, so a tab cannot be
// reachable by URL but missing from the bar, or the reverse.
const ADMIN_TABS = {
  // inbox-1 (23 November 2026): every incoming email — enquiries, prospects, partners, customers — components/admin/InboxTab.tsx. FIRST.
  inbox:       { icon: '📥', label: 'Inbox' },
  trucks:      { icon: '🚚', label: 'Trucks' },
  features:    { icon: '📋', label: 'Features' },
  domains:     { icon: '🌐', label: 'Domains' },
  outreach:    { icon: '📣', label: 'Outreach' },
  // Associations, organisers, consultants, suppliers — components/admin/PartnersTab.tsx (partners-1).
  partners:    { icon: '🤝', label: 'Partners' },
  events:      { icon: '📅', label: 'Events' },
  screenshots: { icon: '🖼️', label: 'Screenshots' },
  templates:   { icon: '✉️', label: 'Templates' },
  // Prices, card fees and formats per country — public.country_settings (components/admin/CountriesTab.tsx).
  countries:   { icon: '🌍', label: 'Countries' },
  // Competitor prices, features and benchmarks vs our plan_prices — components/admin/PricingCheckTab.tsx (pricing-check-1).
  pricing:     { icon: '⚖️', label: 'Pricing check' },
  // Every demo still alive, what its visitor did, and the funnel counts — components/admin/DemosTab.tsx (demo-2).
  demos:       { icon: '🧪', label: 'Demos' },
  // The FAQ: English questions with live values, checked per country, private notes — components/admin/FaqTab.tsx (faq-1).
  faq:         { icon: '❓', label: 'FAQ' },
} as const
type AdminTab = keyof typeof ADMIN_TABS

export default function AdminPage() {
  const router = useRouter()
  const [checkingSession, setCheckingSession] = useState(true)
  const [denied, setDenied] = useState(false)
  const [operatorName, setOperatorName] = useState<string | null>(null)
  const [trucks, setTrucks] = useState<AdminTruck[]>([])
  // Country settings keyed by code — the marketing country plus every truck's own — from /api/admin.
  const [countrySettings, setCountrySettings] = useState<Record<string, CountrySettings>>({})
  // The plan catalogue (public.plans / public.plan_prices) — /api/admin delivers it; nothing here names a plan.
  const [plans, setPlans] = useState<PlanCatalog>({ plans: [], prices: [], features: [] })
  // J3: operator_id → the code they typed at signup. Its own map rather than a field on AdminTruck,
  // because the value lives on OPERATORS: one operator may run several trucks on one deal, and every
  // truck of theirs should show the same code without it being duplicated per row.
  // Empty until the migration is run — /api/admin returns [] rather than failing (see the note there).
  const [promoCodes, setPromoCodes] = useState<Record<string, string>>({})
  const [discoveryTrucks, setDiscoveryTrucks] = useState<DiscoveryTruck[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  // 🔴 'outreach' IS A REAL TAB, NOT A LINK. Its console lives in components/admin/OutreachPanel.tsx and
  // is mounted below when this is selected, so it fetches on first selection rather than on every /admin
  // visit. ⚠️ It is rendered OUTSIDE the main body wrapper — see the render site for why.
  const [adminTab, setAdminTab] = useState<AdminTab>('trucks')
  // Has the Countries tab been opened yet? Set on selection, never cleared — see its render site.
  const [countriesSeen, setCountriesSeen] = useState(false)
  if (adminTab === 'countries' && !countriesSeen) setCountriesSeen(true)
  // The same for Pricing check: mounted on the first visit, then hidden rather than unmounted (its filters and country stay).
  const [pricingSeen, setPricingSeen] = useState(false)
  if (adminTab === 'pricing' && !pricingSeen) setPricingSeen(true)
  // The same for FAQ (faq-1): mounted on the first visit, then hidden, so a half-typed answer survives a look at another tab.
  const [faqSeen, setFaqSeen] = useState(false)
  if (adminTab === 'faq' && !faqSeen) setFaqSeen(true)
  // partners-1: the same for Partners — mounted on the first visit, then hidden, so a half-written email survives.
  const [partnersSeen, setPartnersSeen] = useState(false)
  if (adminTab === 'partners' && !partnersSeen) setPartnersSeen(true)
  // inbox-1: the same for Inbox — mounted on the first visit, then hidden, so a half-typed reply survives a look at another tab.
  const [inboxSeen, setInboxSeen] = useState(false)
  if (adminTab === 'inbox' && !inboxSeen) setInboxSeen(true)
  /** inbox-1: the emails waiting, on the tab (null until the count arrives). */
  const [inboxCount, setInboxCount] = useState<number | null>(null)
  // "Open in Inbox" (Today, a partner's drawer) selects the tab in place; the Inbox's own Send lowers the count at once.
  useEffect(() => {
    const open = () => setAdminTab('inbox')
    const count = (e: Event) => { const n = (e as CustomEvent<{ waiting?: number }>).detail?.waiting; if (typeof n === 'number') setInboxCount(n) }
    window.addEventListener(OPEN_INBOX_EVENT, open); window.addEventListener(INBOX_COUNT_EVENT, count)
    return () => { window.removeEventListener(OPEN_INBOX_EVENT, open); window.removeEventListener(INBOX_COUNT_EVENT, count) }
  }, [])

  // ── ?tab= SEEDS THE OPENING TAB, so /admin/outreach's redirect lands on the outreach tab rather than
  // on Trucks. 🔴 READ FROM window.location IN AN EFFECT, NOT useSearchParams(): useSearchParams forces
  // this client page under a Suspense boundary at build time, and adding one around a 2,300-line page to
  // read a single optional string is the wrong trade. The effect runs once, after the first paint, so
  // Trucks may flash for a frame on the redirect — accepted.
  // ⚠️ The value is VALIDATED against the known tabs, not cast: ?tab=anything must not put the page in a
  // state where no tab block renders and the screen is simply blank.
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get('tab')
    if (t && Object.prototype.hasOwnProperty.call(ADMIN_TABS, t)) setAdminTab(t as AdminTab)
  }, [])

  // admin-access-refresh (23 December 2026): the current tab's list reloads on return to the page, on selecting the tab, every 60 s
  // while visible, and from the header's Refresh button — components/admin/admin-refresh.tsx. Each list tab registers its own quiet loader.
  const refresh = useAdminRefreshHost(adminTab)

  const [truckSearch, setTruckSearch] = useState('')
  const [planFilter, setPlanFilter] = useState<PlanKey | 'discovery' | ''>('')
  const [customersOnly, setCustomersOnly] = useState(false)   // Customers = non-Discovery (operator trucks)

  const [editingTruck, setEditingTruck] = useState<AdminTruck | null>(null)
  const [modalEdits, setModalEdits] = useState<Partial<AdminTruck>>({})
  const [modalSaving, setModalSaving] = useState(false)

  const [createModalTruck, setCreateModalTruck] = useState<AdminTruck | null>(null)
  const [createEmail, setCreateEmail] = useState('')
  const [createLoading, setCreateLoading] = useState(false)
  const [createdPassword, setCreatedPassword] = useState<string | null>(null)
  // emails-i18n-1: the welcome email's outcome for the account just created (sent / failed), shown under the password.
  const [createdWelcome, setCreatedWelcome] = useState<WelcomeAttemptView | null>(null)
  const [createError, setCreateError] = useState<string | null>(null)

  // ── CREATE TRUCK (POST /api/admin/create-truck → lib/provision-truck) ──────────────────────────────
  // This replaces hand-written SQL as the way trucks get created. Trucks are created HIDDEN by default
  // (excluded=true, show_on_hg=false) — a deliberate behaviour change from the SQL path, surfaced in the
  // form so it can't surprise anyone. The result panel echoes the visibility flags back as proof.
  const [showNewTruck, setShowNewTruck] = useState(false)
  const [newTruck, setNewTruck] = useState<NewTruckForm>({ ...NEW_TRUCK_DEFAULTS })
  const [newTruckLoading, setNewTruckLoading] = useState(false)
  const [newTruckError, setNewTruckError] = useState<NewTruckError | null>(null)
  const [newTruckResult, setNewTruckResult] = useState<CreateTruckResponse | null>(null)
  // Switched-on countries only (the same list signup offers), fetched when the modal first opens.
  const createCountries = useSignupCountries(showNewTruck)
  const newTruckCountry = newTruck.country || createCountries.data?.guess.code || ''
  // ── PROMOTE-FROM-DISCOVERY ──────────────────────────────────────────────────────────────────────
  // The discovery row this create is promoting, or null for a blank create. Held OUTSIDE NewTruckForm
  // deliberately: it is not a form field, nothing renders it as an input, and keeping it separate is
  // what lets `openNewTruck` clear it in one line so a blank create can never inherit it.
  const [promoteFrom, setPromoteFrom] = useState<{ id: string; name: string } | null>(null)
  const [promoteLoading, setPromoteLoading] = useState<string | null>(null)

  // ── DELETE TRUCK (POST /api/admin/delete-truck → lib/delete-truck) ────────────────────────────────
  // Deliberately NOT a per-row button: a one-click delete in a dense table that also lists a live trading
  // operator is an accident waiting to happen. Reached from the edit modal's Danger zone instead, so you
  // have already opened a specific truck, then gated behind a typed slug + (if an operator is attached) an
  // explicit override. Every guard is re-checked server-side.
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)   // dry-run fetch
  const [deleteTyped, setDeleteTyped] = useState('')
  const [deleteOverride, setDeleteOverride] = useState(false)
  const [deleteBusy, setDeleteBusy] = useState(false)         // the destructive call itself
  const [deleteFailure, setDeleteFailure] = useState<DeleteFailure | null>(null)

  // ── PROVISION DEMO (⚠️ TEMPORARY test scaffolding) ────────────────────────────────────────────────
  // Exists only to drive lib/provision-demo against the live DB with a human watching, ahead of the real
  // public upload entry point. Remove alongside the route when that lands.
  const [showDemo, setShowDemo] = useState(false)
  const [demoFiles, setDemoFiles] = useState<File[]>([])   // menu-import-pages-1: up to 3 pages (the route checks)
  const [demoText, setDemoText] = useState('')
  const [demoExistingId, setDemoExistingId] = useState('')
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoError, setDemoError] = useState<{ message: string; truckId?: string } | null>(null)
  const [demoResult, setDemoResult] = useState<ProvisionDemoResponse | null>(null)

  // Last demo-cleanup run — the human-visible detector for the job dying silently (see
  // app/api/cron/demo-cleanup/route.ts). Nothing inside a job that never fires can report that.
  const [cleanupRun, setCleanupRun] = useState<{
    run_at: string; ok: boolean; expired_deleted: number; orphans_deleted: number
    error: string | null; gap_mins: number | null; ageMins: number | null
  } | null | 'unknown' | 'unreadable'>('unknown')


  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(null), 3000) }

  // ── 🔴 THE PLANS-AND-FEATURES PDF DOWNLOAD ────────────────────────────────────────────────
  // It calls /landing/features-pdf. THAT ROUTE IS THE ONLY GENERATOR and this is deliberately not a
  // second one: the route builds the document from lib/plan-features.ts at request time, so whatever
  // this button produces is whatever the matrix currently says. A copy of the layout here would be the
  // exact drift the shared-source rule exists to prevent — see docs/features-pdf-report.md.
  //
  // 🔴 fetch(), NOT <a href download>. An anchor looks simpler and is wrong here for three reasons:
  //   1. The route answers 404 when verifyAdmin() fails. An anchor would hand the browser that 404 body
  //      and it would either navigate away from Admin or SAVE THE JSON AS A FILE — a download that
  //      appears to succeed and is not a PDF. fetch lets us check res.ok before writing anything.
  //   2. Generation takes seconds (headless Chromium). An anchor gives no way to show progress, so the
  //      button would look dead and get pressed again.
  //   3. `pdfBusy` + `disabled` make the second press impossible rather than merely wasteful.
  // ⚠️ credentials: 'same-origin' IS NOT DECORATION. The route's gate is verifyAdmin(), which reads the
  // Supabase session cookie; without this the request is anonymous and correctly 404s.
  const [pdfBusy, setPdfBusy] = useState(false)
  const downloadFeaturesPdf = async () => {
    if (pdfBusy) return                       // belt: the button is also disabled below
    setPdfBusy(true)
    try {
      const res = await fetch('/landing/features-pdf', { credentials: 'same-origin' })
      if (!res.ok) {
        // 🔴 AN EXPIRED SESSION MUST FAIL LOUDLY, NOT SILENTLY SAVE A BROKEN FILE. The route cannot
        // tell "not an admin" from "session expired" — both are verifyAdmin() returning false, and it
        // answers 404 for both so it does not confirm the URL to someone guessing. From here, on the
        // Admin page, the overwhelmingly likely cause is an expired session, so that is what we say.
        showToast(res.status === 404
          ? 'Could not generate the PDF — your admin session may have expired. Reload and log in again.'
          : `Could not generate the PDF (${res.status}). Try again in a moment.`)
        return
      }
      // ⚠️ THE FILENAME COMES FROM THE ROUTE, not from here — one definition, and it carries the date.
      // The fallback exists only for the case where the header is unreadable; it must never be the
      // usual path, so it is deliberately the same shape.
      const disp = res.headers.get('Content-Disposition') || ''
      const named = /filename="([^"]+)"/.exec(disp)?.[1]
      const blob = await res.blob()
      // A zero-byte body is not a PDF. Caught here rather than handed to the user as a broken file.
      if (blob.size === 0) { showToast('The PDF came back empty. Try again in a moment.'); return }
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = named || `hatchgrab-plans-and-features-${new Date().toISOString().slice(0, 10)}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      // Revoked on the next tick: revoking synchronously can cancel the download in some browsers.
      setTimeout(() => URL.revokeObjectURL(url), 0)
    } catch {
      showToast('Could not reach the server. Check your connection and try again.')
    } finally {
      setPdfBusy(false)
    }
  }

  // ── admin-speed-1 (16 November 2026): ONE ROUND OF REQUESTS, NOT A CHAIN. The page used to ask check_admin, wait, then ask
  // /api/admin + discovery, wait, then ask demo_cleanup. Now the main payload, discovery and demo_cleanup leave together: the
  // main request IS the admin check (401 → "access denied"; every section re-checks admin on the server, so nothing leaks to
  // a non-admin). `initial` = the first open of the page; a refresh after an edit passes nothing and behaves as before.
  // admin-access-refresh: `silent` = Admin's automatic or Refresh-button reload — no loading flag, and a failure keeps the table as it is
  // (no alert); the same three requests otherwise, so the table, the discovery rows and the cleanup line are all current.
  const load = async (opts: { initial?: boolean; headers?: Record<string, string>; silent?: boolean } = {}) => {
    if (!opts.silent) setLoading(true)
    try {
      const h = opts.headers ?? await nativeAuthHeader()
      // admin-access-refresh: no-store, so a refresh is never answered from a stored copy.
      const mainP = fetch('/api/admin', { headers: h, cache: 'no-store' })
      const discP = fetch('/api/admin?section=discovery', { headers: h, cache: 'no-store' })
      // Best-effort: never let a missing cleanup log break the admin page. Applied whenever it lands.
      // demo-kitchen-4 (7 December 2026): "never run" ONLY when the log answered and holds no run. A refused or failed request, or
      // an answer without `lastRun`, is 'unreadable' — it used to fall through to null and read "never run", which is not what it knew.
      fetch('/api/admin?section=demo_cleanup', { headers: h, cache: 'no-store' })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then(d => setCleanupRun(d && !d.unreadable && 'lastRun' in d ? (d.lastRun ?? null) : 'unreadable')).catch(() => setCleanupRun('unreadable'))
      let res: Response
      try { res = await mainP }
      catch (e) {
        // The first open used to treat an unreachable check_admin as "access denied"; it still does.
        if (opts.initial) { setCheckingSession(false); setDenied(true); return }
        throw e
      }
      if (opts.initial && res.status === 401) { setCheckingSession(false); setDenied(true); return }
      if (opts.initial) {
        // inbox-1: the Inbox's waiting count for its tab — best-effort, never in the way of the page.
        fetch('/api/admin/inbox?view=count', { headers: h }).then(r => r.json())
          .then(j => { if (typeof j?.waiting === 'number') setInboxCount(j.waiting) }).catch(() => null)
        // As before, the name in the header is asked for only once the visitor is known to be an admin.
        fetch('/api/auth/me', { headers: h }).then(r => r.json()).then(me => {
          setOperatorName(me.first_name || me.name || null)
        }).catch(() => null)
      }
      const [data, discRes] = await Promise.all([res.json(), discP])
      if (!res.ok) throw new Error(data.error)
      setTrucks(data.trucks)
      setCountrySettings(data.countrySettings ?? {})
      setPlans(data.plans ?? { plans: [], prices: [] })
      // J3: `operators` is absent on an older API build and [] before the migration — both fall through
      // to an empty map, so the column simply shows nothing rather than throwing.
      setPromoCodes(Object.fromEntries(
        ((data.operators ?? []) as { id: string; signup_promo_code: string | null }[])
          .filter(o => o.signup_promo_code)
          .map(o => [o.id, o.signup_promo_code as string])
      ))
      if (discRes.ok) {
        const discData = await discRes.json()
        setDiscoveryTrucks(discData.discoveryTrucks || [])
      }
      setCheckingSession(false)
    } catch (e: any) { if (!opts.silent) alert(e.message || 'Failed to load') }
    finally { if (!opts.silent) setLoading(false) }
  }
  // Trucks, Features and Domains all read the trucks this page loads.
  useRegisterAdminRefresh(refresh.registry, 'trucks', () => checkingSession || denied ? undefined : load({ silent: true }))
  useRegisterAdminRefresh(refresh.registry, 'features', () => checkingSession || denied ? undefined : load({ silent: true }))
  useRegisterAdminRefresh(refresh.registry, 'domains', () => checkingSession || denied ? undefined : load({ silent: true }))

  useEffect(() => {
    // Thread the native Bearer (if any) through every request so the app can reach the console; on web nativeAuthHeader()
    // is {} → the same requests as before. The first load doubles as the admin check (admin-speed-1).
    nativeAuthHeader()
      .then(h => load({ initial: true, headers: h }))
      .catch(() => { setCheckingSession(false); setDenied(true) })
  }, [])

  const update = async (truckId: string, updates: Record<string, any>) => {
    setSaving(truckId)
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({ truckId, ...updates }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setTrucks(prev => prev.map(t => t.id === truckId ? { ...t, ...updates } : t))
      showToast('Saved')
    } catch (e: any) { alert(e.message) }
    finally { setSaving(null) }
  }

  // Inline per-field update for an OPERATOR truck (writes trucks.*). Mirrors updateDiscovery so the unified
  // table's tickboxes dispatch to the correct table by row type.
  const updateTruck = async (truckId: string, patch: Partial<Pick<AdminTruck, 'show_on_vf' | 'show_on_hg' | 'order_link_vf' | 'order_link_hg' | 'excluded' | 'active'>>) => {
    setSaving(truckId)
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({ truckId, ...patch }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setTrucks(prev => prev.map(t => (t.id === truckId ? { ...t, ...patch } : t)))
      showToast('Saved')
    } catch (e: any) { alert(e.message) }
    finally { setSaving(null) }
  }

  const updateDiscovery = async (discoveryTruckId: string, patch: Partial<Pick<DiscoveryTruck, 'show_on_vf' | 'show_on_hg' | 'excluded'>>) => {
    setSaving(discoveryTruckId)
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({ discoveryTruckId, ...patch }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setDiscoveryTrucks(prev => prev.map(t =>
        t.id === discoveryTruckId ? { ...t, ...patch } : t
      ))
      showToast('Saved')
    } catch (e: any) { alert(e.message) }
    finally { setSaving(null) }
  }


  const openEditModal = (truck: AdminTruck) => {
    setEditingTruck(truck)
    setModalEdits({
      plan: truck.plan,
      active: truck.active,
      trial_expires_at: truck.trial_expires_at,
      feature_overrides: truck.feature_overrides ? { ...truck.feature_overrides } : {},
      lifetime_discount_pct: truck.lifetime_discount_pct,
      lifetime_discount_note: truck.lifetime_discount_note,
    })
  }

  const saveModal = async () => {
    if (!editingTruck) return
    setModalSaving(true)
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({ truckId: editingTruck.id, ...modalEdits }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setTrucks(prev => prev.map(t => t.id === editingTruck.id ? { ...t, ...modalEdits } : t))
      showToast('Saved')
      setEditingTruck(null)
    } catch (e: any) { alert(e.message) }
    finally { setModalSaving(false) }
  }

  const openCreateModal = (truck: AdminTruck) => {
    setCreateModalTruck(truck)
    // emails-i18n-1: pre-filled in lower case — the route saves it trimmed and lowercased anyway (mondo-account-1).
    setCreateEmail((truck.contact_email || '').trim().toLowerCase())
    setCreatedPassword(null)
    setCreatedWelcome(null)
    setCreateError(null)
  }

  const openNewTruck = () => {
    setNewTruck({ ...NEW_TRUCK_DEFAULTS })
    setNewTruckError(null)
    setNewTruckResult(null)
    // ⚠️ CLEARED HERE, AND THIS LINE IS THE WHOLE POINT OF HOLDING IT SEPARATELY. Without it a blank
    // create opened after a promote would still carry the last discovery id and link to the wrong row.
    setPromoteFrom(null)
    setShowNewTruck(true)
  }

  // ── PROMOTE AN UNLINKED DISCOVERY ROW ─────────────────────────────────────────────────────────────
  // Opens the SAME create modal, pre-filled from the scraped row, with the discovery id held so submit
  // can link the two. Every pre-filled field stays editable — this is a head start, not a commitment.
  // ⚠️ PHONE AND WEBSITE ARE DELIBERATELY NOT PRE-FILLED. The scraped phone is a landline and the
  // scraped website is usually a Facebook URL; both are wrong for the columns they would land in, and a
  // wrong value an admin has to notice and clear is worse than an empty field they have to fill.
  const openPromote = async (dt: DiscoveryTruck) => {
    setPromoteLoading(dt.id)
    // Name is on the row the console already holds. Cuisine and contact email are NOT — the admin GET
    // does not select them — so they are fetched from the create-truck route's own prefill endpoint.
    // A failure here is non-fatal: the modal still opens with the name, and the admin types the rest.
    let prefill: { cuisine?: string | null; contact_email?: string | null } = {}
    try {
      const res = await fetch(`/api/admin/create-truck?discoveryTruckId=${encodeURIComponent(dt.id)}`, {
        headers: { ...await nativeAuthHeader() },
      })
      if (res.ok) prefill = await res.json()
    } catch { /* name-only pre-fill */ }
    setNewTruck({
      ...NEW_TRUCK_DEFAULTS,
      name: dt.name ?? '',
      cuisineType: prefill.cuisine ?? '',
      contactEmail: prefill.contact_email ?? '',
      // slug left blank so lib/provision-truck derives it from the name, exactly as a blank create does.
    })
    setNewTruckError(null)
    setNewTruckResult(null)
    setPromoteFrom({ id: dt.id, name: dt.name })
    setPromoteLoading(null)
    setShowNewTruck(true)
  }

  // A demo truck's name is generated internally (and never shown to the visitor), so it's required only
  // for an operator truck — mirroring profile.nameRequired in lib/provision-truck.ts.
  const newTruckNameOk = (newTruck.kind === 'demo' || !!newTruck.name.trim()) && !!newTruckCountry

  const submitNewTruck = async () => {
    if (!newTruckNameOk) return
    setNewTruckLoading(true)
    setNewTruckError(null)
    try {
      const res = await fetch('/api/admin/create-truck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({
          kind: newTruck.kind,
          ...(newTruck.name.trim() ? { name: newTruck.name.trim() } : {}),
          // Blank optionals are OMITTED, not sent as '' — the module derives the slug from the name and
          // treats absent contact/cuisine as null.
          ...(newTruck.slug.trim() ? { slug: newTruck.slug.trim() } : {}),
          ...(newTruck.contactEmail.trim() ? { contactEmail: newTruck.contactEmail.trim() } : {}),
          ...(newTruck.cuisineType.trim() ? { cuisineType: newTruck.cuisineType.trim() } : {}),
          visibility: newTruck.visibility,
          country: newTruckCountry,
          // ⚠️ NO kitchen_capacity. The route now always passes an explicit null to the module, so
          // capacity is deliberately unset at creation and chosen in Manage -> Settings once the
          // operator knows their kitchen. Only the van's NAME is still ours to send.
          van: { name: newTruck.vanName.trim() || 'Van 1' },
          // Present only for a promote; absent for a blank create, which the route treats exactly as before.
          ...(promoteFrom ? { discoveryTruckId: promoteFrom.id } : {}),
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        setNewTruckError({
          message: data.error || 'Truck creation failed',
          code: data.code,
          status: res.status,
          orphanTruckId: data.orphanTruckId,
        })
        return
      }
      setNewTruckResult(data as CreateTruckResponse)
      await load()   // refresh the list so the new truck appears in the table behind the modal
    } catch (e) {
      setNewTruckError({ message: e instanceof Error ? e.message : 'Network error', status: 0 })
    } finally {
      setNewTruckLoading(false)
    }
  }

  // ── 🔴 `copyToken` IS GONE (5 September 2026), AND IT WAS REPORTING SUCCESS IT HAD NOT CHECKED. ──
  // It read:
  //     navigator.clipboard.writeText(token)   // ← promise DISCARDED
  //     setTokenCopied(true)                   // ← unconditional
  // The write's promise was never inspected, so "Copied" appeared whether or not anything reached the
  // clipboard. 🔴 THAT IS WORSE THAN A BUTTON THAT SAYS NOTHING: it sends whoever hits it away
  // debugging the wrong thing — a token they believe they hold and do not. The clipboard API refuses in
  // an insecure context, under a permissions policy and in some private modes, and `navigator.clipboard`
  // can be `undefined` outright; every one of those showed a green-lit success.
  // The behaviour now lives in components/dashboard/CopyButton.tsx, which derives its label from the
  // resolved promise and shows a red "Copy failed" when the write rejects.

  // Opens the delete confirmation by first running the DRY RUN, so the confirm screen can state the real
  // blast radius. Closes the edit modal (nested modals fight over z-index and read badly).
  const openDeleteTruck = async (truck: AdminTruck) => {
    setDeleteLoading(true)
    setDeleteTyped('')
    setDeleteOverride(false)
    setDeleteFailure(null)
    setEditingTruck(null)
    try {
      const res = await fetch(`/api/admin/delete-truck?truckId=${encodeURIComponent(truck.id)}`, {
        headers: await nativeAuthHeader(),
      })
      const data = await res.json()
      if (!res.ok) { showToast(data.error || 'Could not load delete details'); return }
      setDeleteTarget(data as DeleteTarget)
    } catch {
      showToast('Could not load delete details')
    } finally {
      setDeleteLoading(false)
    }
  }

  const closeDeleteTruck = () => {
    setDeleteTarget(null)
    setDeleteTyped('')
    setDeleteOverride(false)
    setDeleteFailure(null)
  }

  const submitDeleteTruck = async () => {
    if (!deleteTarget) return
    setDeleteBusy(true)
    setDeleteFailure(null)
    try {
      const res = await fetch('/api/admin/delete-truck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
        body: JSON.stringify({
          truckId: deleteTarget.truck.id,
          confirmSlug: deleteTyped.trim(),
          allowOperatorDelete: deleteOverride,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        setDeleteFailure({
          message: data.error || 'Delete failed',
          code: data.code,
          failedStep: data.failedStep,
          partial: data.partial === true,
        })
        return
      }
      showToast(`Deleted ${data.name || data.truckId}`)
      closeDeleteTruck()
      await load()
    } catch (e) {
      setDeleteFailure({ message: e instanceof Error ? e.message : 'Network error' })
    } finally {
      setDeleteBusy(false)
    }
  }

  const openDemo = () => {
    setDemoFiles([]); setDemoText(''); setDemoExistingId('')
    setDemoError(null); setDemoResult(null); setShowDemo(true)
  }

  const submitDemo = async () => {
    setDemoBusy(true)
    setDemoError(null)
    try {
      // multipart, matching how the real public upload will arrive (and how process-menu already works).
      const fd = new FormData()
      demoFiles.forEach(f => fd.append('file', f))
      if (demoText.trim()) fd.append('text', demoText.trim())
      if (demoExistingId.trim()) fd.append('existingTruckId', demoExistingId.trim())
      const res = await fetch('/api/admin/provision-demo', {
        method: 'POST', headers: { ...await nativeAuthHeader() }, body: fd,
      })
      const data = await res.json()
      if (!res.ok || !data.ok) {
        setDemoError({ message: data.error || 'Provisioning failed', truckId: data.truckId })
        return
      }
      setDemoResult(data as ProvisionDemoResponse)
      await load()   // the new demo truck should appear in the table behind the modal
    } catch (e) {
      setDemoError({ message: e instanceof Error ? e.message : 'Network error' })
    } finally {
      setDemoBusy(false)
    }
  }

  const demoCanSubmit = demoFiles.length > 0 || !!demoText.trim() || !!demoExistingId.trim()

  // The slug (or id, when slug is null) the admin must type — mirrors the server's own expectation.
  const deleteExpected = deleteTarget ? (deleteTarget.truck.slug || deleteTarget.truck.id) : ''
  const deleteConfirmOk = !!deleteTarget
    && deleteTyped.trim().toLowerCase() === deleteExpected.toLowerCase()
    && (!deleteTarget.requiresOperatorOverride || deleteOverride)

  const submitCreateOperator = async () => {
    if (!createModalTruck || !createEmail) return
    setCreateLoading(true)
    setCreateError(null)
    const res = await fetch('/api/admin/create-operator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...await nativeAuthHeader() },
      body: JSON.stringify({ truckId: createModalTruck.id, email: createEmail }),
    })
    const data = await res.json()
    setCreateLoading(false)
    if (data.ok) {
      setCreatedPassword(data.tempPassword)
      setCreatedWelcome(data.welcome ? { kind: 'created', status: data.welcome.status, attemptedAt: data.welcome.attemptedAt, error: data.welcome.error ?? null } : null)
      setTrucks(prev => prev.map(t =>
        t.id === createModalTruck.id ? { ...t, operator_id: data.operatorId } : t
      ))
    } else {
      setCreateError(data.error || 'Something went wrong')
    }
  }

  // 🔴 ONE PRESET, FROM DATA (Stage A2): "Start trial: N months", N = the trial plan's trial_months, ending at the end of
  // that day in the truck's zone (lib/plans.ts trialEndFor — the same rule as signup). It shows only while the modal's
  // plan is a trial plan, so it sets the END DATE only — the plan is already the one chosen. Replaced the hardcoded
  // "1 month" / "3 months" chips.
  const setModalTrialStart = (endIso: string) => {
    setModalEdits(prev => ({ ...prev, trial_expires_at: endIso }))
  }
  // Custom trial end date from the date picker. Sets it to end-of-day so the trial lasts
  // THROUGH the chosen date. Selecting a date here makes neither month preset "active" (the
  // preset highlight is computed from the stored expiry below), so the 1/3-month chips deselect.
  const setModalTrialDate = (dateStr: string) => {
    if (!dateStr) return
    const expires = new Date(`${dateStr}T23:59:59`)
    setModalEdits(prev => ({ ...prev, trial_expires_at: expires.toISOString() }))
  }

  if (checkingSession) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="text-slate-400 text-sm animate-pulse">Loading...</div>
    </div>
  )

  if (denied) return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center">
      <div className="bg-white rounded-2xl p-8 w-full max-w-sm shadow-2xl text-center">
        <div className="text-3xl mb-3">🔐</div>
        <h1 className="font-black text-slate-900 text-lg mb-2">Access denied</h1>
        <p className="text-sm text-slate-500 mb-6">Your account does not have admin access.</p>
        <button
          onClick={() => operatorSignOut(router)}
          className="w-full bg-slate-900 text-white font-bold py-2.5 rounded-xl hover:bg-slate-700"
        >
          Log out
        </button>
      </div>
    </div>
  )

  // Unified rows over BOTH sources, normalized to a common shape with a `kind` discriminant. Discovery rows
  // present plan="Discovery" (derived from kind — NOT stored). Each tickbox dispatches to updateTruck /
  // updateDiscovery by kind.
  type UnifiedRow =
    | { kind: 'operator'; id: string; name: string; op: AdminTruck }
    | { kind: 'discovery'; id: string; name: string; dt: DiscoveryTruck }
  const unifiedRows: UnifiedRow[] = [
    ...trucks.map((t): UnifiedRow => ({ kind: 'operator', id: t.id, name: t.name, op: t })),
    // A discovery_trucks row WITH hatchgrab_truck_id set is an operator truck's linking-shadow — the
    // structural row that carries scraped events into that operator's truck_events + suppresses the raw
    // scraped copies (see reference-manual §33). It is NOT a separate truck: it must NOT render as its own
    // admin row, or the operator shows twice. Fold it behind the operator row (display-only; the shadow row
    // STAYS in the DB — it is load-bearing, do not delete). Unlinked discovery rows (pure discovery) render
    // as normal.
    ...discoveryTrucks
      .filter(t => !t.hatchgrab_truck_id)
      .map((t): UnifiedRow => ({ kind: 'discovery', id: t.id, name: t.name, dt: t })),
  ]
  const filteredRows = unifiedRows.filter(r => {
    if (truckSearch && !r.name.toLowerCase().includes(truckSearch.toLowerCase())) return false
    if (customersOnly && r.kind !== 'operator') return false
    if (planFilter === 'discovery' && r.kind !== 'discovery') return false
    if (planFilter && planFilter !== 'discovery' && (r.kind !== 'operator' || r.op.plan !== planFilter)) return false
    return true
  })

  const currentModalPlan = (modalEdits.plan ?? editingTruck?.plan) as PlanKey | undefined
  const currentModalPlanRow = planByKey(plans, currentModalPlan)
  // The plan a trial preset puts the truck on: the active plan flagged is_trial (none → no presets).
  const trialPlanRow = activePlans(plans).find(p => p.isTrial) ?? null
  // world-countries-1: the truck's COUNTRY's trial-end plan (Unlimited where Pay as you go is not offered).
  const fallbackPlanRow = plans.plans.some(p => p.isExpiryFallback) ? expiryFallbackFor(plans, editingTruck?.country) : null
  const modalTrialExpiry = modalEdits.trial_expires_at ? new Date(modalEdits.trial_expires_at) : null
  const modalTrialExpired = modalTrialExpiry ? modalTrialExpiry < new Date() : false
  const modalTrialDays = modalTrialExpiry
    ? Math.max(0, Math.ceil((modalTrialExpiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
    : 0
  // The one preset's end date (null when the plan has no trial length or the truck has no zone) — and whether the
  // current expiry is it, which drives the chip's "selected" highlight. A custom picked date does not match.
  const modalExpiryYMD = modalTrialExpiry ? modalTrialExpiry.toISOString().slice(0, 10) : null

  // ── THE PLANS TABLE: the catalogue, priced per country (Stage A — it replaced the old Starter / Pro / Max matrix).
  // A country's amounts are formatted with its own settings. currency-registry (21 October 2026): /api/admin now sends the
  // settings of EVERY country the catalogue prices (Ireland has prices and no trucks, so it printed "2900 (minor units)").
  // A country whose row could not be read shows "—" — never a raw minor-unit figure.
  const priceCountries = [...new Set(plans.prices.map(p => p.countryCode))].sort()
  // native-prices (22 October 2026): the table sets every country's prices side by side, so each is written in the
  // INTERNATIONAL form (lib/country-settings-types intlMoneyFormatOf): "A$39" and "NZ$49" beside "$29". It was the country's
  // own format, which printed all three as a bare "$". GB, US and IE are exactly as before.
  const money = (minor: number, cc: string) => {
    const cs = countrySettings[cc] as CountrySettings | undefined
    return cs ? formatAmount(minor, intlMoneyFormatOf(cs)) : '—'
  }
  const bpsLabel = (bps: number, cc: string) => {
    const cs = countrySettings[cc] as CountrySettings | undefined
    return cs ? pctLabel(bps / 100, moneyFormatOf(cs)) : `${bps} bps`
  }
  // The truck being edited is quoted in ITS OWN country's prices.
  const editingSettings = editingTruck?.country ? countrySettings[editingTruck.country] as CountrySettings | undefined : undefined
  const modalTruckZone = editingTruck?.timezone ?? editingSettings?.defaultTimezone ?? null
  const trialStartEnd = currentModalPlanRow && modalTruckZone ? trialEndFor(currentModalPlanRow, new Date(), modalTruckZone) : null
  const isTrialStartPreset = !!trialStartEnd && modalEdits.trial_expires_at === trialStartEnd
  // Stage B: "Extend trial by 1 month" — one calendar month after the CURRENT end date (the modal's), end of that day in
  // the truck's zone (lib/plans.ts extendTrialEnd). Shown only when there is an end date to extend.
  const trialExtendedEnd = modalEdits.trial_expires_at && modalTruckZone ? extendTrialEnd(modalEdits.trial_expires_at, 1, modalTruckZone) : null

  return (
    <AdminRefreshProvider value={refresh.registry}>
    <div className="min-h-screen bg-slate-50">
      <AppHeader truckName="Admin" truckLogoUrl={null} subtitle="Platform admin" fullWidth>
        {/* ⚠️ THE OUTREACH HEADER BUTTON THAT SAT HERE IS GONE — outreach is a TAB in the row below now,
            not a route to link out to. The note it carried argued that a route could not be a tab without
            "faking a tab that navigates away"; that was resolved by moving the console itself into
            components/admin/OutreachPanel.tsx, so the tab renders it rather than navigating.
            /admin/outreach still exists and redirects here with ?tab=outreach. */}
        {/* admin-access-refresh: reloads the current tab now (the page itself is admin-only). */}
        <AdminRefreshButton busy={refresh.busy} onClick={() => { void refresh.refreshNow() }} />
        <UserMenu
          truckName={null}
          operatorName={operatorName}
          token=""
          isAdmin={false}
        />
      </AppHeader>

      {/* Tab bar */}
      <div className="sticky top-[51px] z-40 bg-slate-900 border-b border-slate-700 overflow-x-auto">
        {/* admin-countries-1 (23 October 2026): FULL WIDTH, like every admin body below — no centred max width, the same
            32px side padding (px-8) on a laptop and a desktop. */}
        <div className={"w-full px-8 flex gap-1 overflow-x-auto"}>
          {(Object.keys(ADMIN_TABS) as AdminTab[]).map(tab => (
            <button
              key={tab}
              onClick={() => setAdminTab(tab)}
              className={`flex items-center gap-1.5 px-3 py-2.5 text-sm font-bold whitespace-nowrap border-b-2 transition-colors ${
                adminTab === tab
                  ? 'border-orange-500 text-white'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              <span aria-hidden="true">{ADMIN_TABS[tab].icon}</span>{ADMIN_TABS[tab].label}
              {tab === 'inbox' && inboxCount !== null && (
                <span data-inbox-count className={`ml-1 min-w-[20px] px-1.5 rounded-full text-[11px] leading-5 text-center tabular-nums ${inboxCount > 0 ? 'bg-orange-500 text-white' : 'bg-slate-700 text-slate-300'}`}>{inboxCount}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* 🔴 OUTREACH, EVENTS AND PRICING ARE RENDERED OUTSIDE THIS WRAPPER — see below. This wrapper was
          max-w-6xl (1152px) until admin-countries-1 (23 October 2026); every admin body is now full width with
          32px side padding (px-8), and a text-heavy panel keeps its own readable width (the screenshot uploader's
          max-w-3xl). The wrapper is HIDDEN rather than unmounted so the tab blocks inside keep their state. */}
      <div className={(adminTab === 'inbox' || adminTab === 'outreach' || adminTab === 'partners' || adminTab === 'events' || adminTab === 'pricing' || adminTab === 'demos' || adminTab === 'faq') ? 'hidden' : "w-full px-8 py-6"}>

        {/* ── EVENT SCREENSHOTS ─────────────────────────────────────────────────────────────────
            🔎 INSIDE this wrapper, unlike Outreach. Outreach is out there because its table needs
            1510px and this wrapper caps at 1152px; the uploader is a max-w-3xl column, so it has the
            opposite problem and belongs in the narrow, centred body with the other three tabs.
            ⚠️ && rather than a hidden class: this one is UNMOUNTED when the tab is not selected, so
            leaving the tab discards a picked file and a finished run rather than holding a stale
            result over the next visit. The three tabs it sits with are hidden-not-unmounted because
            they hold fetched lists worth keeping; this holds a form. */}
        {adminTab === 'screenshots' && <ScreenshotsPanel />}

        {/* ── COUNTRIES ──────────────────────────────────────────────────────────────────────────
            Mounted on the FIRST visit and then HIDDEN rather than unmounted, so an unsaved edit survives a
            look at another tab — the opposite of the screenshot uploader above, because this holds typed
            prices worth keeping, not a one-off form. It fetches on mount, so an admin who never opens it
            costs nothing. */}
        {countriesSeen && <div className={adminTab === 'countries' ? '' : 'hidden'}><CountriesTab /></div>}

        {/* Features tab */}
        {/* ── CUSTOM DOMAINS ────────────────────────────────────────────────────────────────────
            🔴 PROBLEMS SORT TO THE TOP, and the diagnostic sits UNDER the row rather than in a column.
            "Not resolving" is one status covering three different conversations — a mistyped record, a
            record that conflicts with an existing one, and a domain that has moved host — and the only
            thing that separates them is WHAT IS ACTUALLY THERE. A status column alone would send
            whoever reads this to run a lookup by hand, which is the work this table exists to save.
            ⚠️ Outage duration is `now - last_ok_at`, computed here. There is no history table and none
            may be added: the subtraction is the whole answer. */}
        {adminTab === 'domains' && (() => {
          const now = Date.now()
          const rows = trucks.filter(t => !!t.custom_domain)
          // 0 = a problem, 1 = waiting, 2 = fine. Problems first, then the longest-broken first.
          // 🔴 THE THRESHOLD IS DERIVED FROM THE CRON SCHEDULE, NOT WRITTEN AS HOURS. It was the literal
          // `36 * 3600e3`, here and again below — an answer whose question lives in vercel.json. Change the
          // schedule and a literal keeps asserting the old number while meaning something else entirely.
          // STOPPED_AFTER_MS is (missed checks + margin) x the cadence READ FROM vercel.json, so the two
          // cannot drift apart. See lib/custom-domain/cadence.ts.
          const rank = (t: AdminTruck) => {
            if (t.custom_domain_verified_at && t.custom_domain_last_ok_at) {
              const downMs = now - new Date(t.custom_domain_last_ok_at).getTime()
              return downMs > STOPPED_AFTER_MS ? 0 : 2   // was live and has stopped → a problem
            }
            return t.custom_domain_verified_at ? 2 : 1   // never went live → waiting
          }
          const sorted = [...rows].sort((a, b) => rank(a) - rank(b) ||
            (new Date(a.custom_domain_last_ok_at || 0).getTime() - new Date(b.custom_domain_last_ok_at || 0).getTime()))
          const ago = (iso?: string | null) => {
            if (!iso) return 'never'
            const d = Math.floor((now - new Date(iso).getTime()) / 3600e3)
            return d < 1 ? 'under an hour' : d < 48 ? `${d}h` : `${Math.floor(d / 24)}d`
          }
          return (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {sorted.length === 0 ? (
                <p className="p-6 text-sm text-slate-500">No truck has a custom domain yet.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <tr><th className="p-3">Truck</th><th className="p-3">Address</th><th className="p-3">Status</th><th className="p-3">Set up</th><th className="p-3">Last checked</th></tr>
                  </thead>
                  <tbody>
                    {sorted.map(t => {
                      const r = rank(t)
                      const live = !!t.custom_domain_verified_at
                      const down = live && t.custom_domain_last_ok_at && (now - new Date(t.custom_domain_last_ok_at).getTime()) > STOPPED_AFTER_MS
                      return (
                        <tr key={t.id} className={`border-t border-slate-100 align-top ${r === 0 ? 'bg-red-50' : r === 1 ? 'bg-amber-50' : ''}`}>
                          <td className="p-3 font-semibold text-slate-800">{t.name}</td>
                          <td className="p-3 font-mono text-xs text-slate-700">{t.custom_domain}</td>
                          <td className="p-3">
                            <span className={`text-xs font-bold ${r === 0 ? 'text-red-700' : r === 1 ? 'text-amber-700' : 'text-green-700'}`}>
                              {down ? 'Stopped working' : live ? 'Live' : 'Waiting'}
                            </span>
                            {/* Under a PROBLEM row: what is actually resolving, and how long it has been down. */}
                            {r !== 2 && (
                              <p className="mt-1 text-[11px] text-slate-600 leading-tight">
                                Resolving to: <span className="font-mono">{t.custom_domain_last_seen_value ?? 'nothing'}</span>
                                {down && t.custom_domain_last_ok_at ? <> · down for {ago(t.custom_domain_last_ok_at)}</> : null}
                                {!live && t.custom_domain_setup_started_at ? <> · waiting {ago(t.custom_domain_setup_started_at)}</> : null}
                              </p>
                            )}
                            {/* Under a LIVE row: whether a person has actually looked. */}
                            {r === 2 && (
                              <p className="mt-1 text-[11px] text-slate-500 leading-tight">
                                {t.custom_domain_confirmed_at ? 'Operator confirmed' : 'Not confirmed by the operator'}
                              </p>
                            )}
                          </td>
                          <td className="p-3 text-xs text-slate-500">{t.custom_domain_setup_started_at ? new Date(t.custom_domain_setup_started_at).toLocaleDateString('en-GB') : '—'}</td>
                          <td className="p-3 text-xs text-slate-500">{ago(t.custom_domain_last_checked_at)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
              {/* 🔴 THE THRESHOLD IS STATED ON SCREEN. A derived number the reader cannot see is worse
                  than a literal — they would have no way to know what "stopped working" currently means. */}
              <p className="px-3 py-2 text-[11px] text-slate-400 border-t border-slate-100">
                {CADENCE_DERIVED
                  ? <>&ldquo;Stopped working&rdquo; = no successful check for {STOPPED_AFTER_LABEL} — derived from the <code>{CHECK_CRON_EXPRESSION}</code> schedule in vercel.json.</>
                  : <span className="text-red-600 font-semibold">⚠️ The check schedule could not be read from vercel.json. Falling back to a daily cadence, so &ldquo;stopped working&rdquo; = {STOPPED_AFTER_LABEL} and may not match the real schedule.</span>}
              </p>
            </div>
          )
        })()}

        {adminTab === 'features' && (
          <>
          {/* 🔴 ABOVE THE TABLE, OUTSIDE THE CARD, AND BOTH PARTS MATTER.
              ABOVE: this is the document form of the table directly beneath it, so it belongs where the
              reader is already looking at that table rather than in a global toolbar.
              OUTSIDE THE CARD: the card is `overflow-x-auto` because the matrix is wider than a phone.
              A control inside it would scroll sideways out of view with the table — reachable only by
              swiping a table back to its start. This sits in its own row and stays put.
              ⚠️ It is in the `features` tab only, deliberately. The other tabs are truck operations; a
              plans-and-features download has nothing to do with them. */}
          <div className="flex items-center justify-between gap-3 mb-3">
            <p className="text-xs text-slate-500">
              The plans-and-features PDF — the current public pricing (frozen until the new plans are signed off). The table below is the new plans, from the database.
            </p>
            <button
              type="button"
              onClick={downloadFeaturesPdf}
              disabled={pdfBusy}
              aria-busy={pdfBusy}
              className="whitespace-nowrap text-sm px-3.5 py-2 bg-orange-600 text-white rounded-xl font-semibold hover:bg-orange-700 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {/* 🔴 THE LABEL CHANGES, IT IS NOT A SPINNER ALONE. Generation launches headless
                  Chromium and takes seconds; a control that looks unchanged for that long reads as
                  broken and gets pressed again. `disabled` makes the second press impossible, and the
                  changed words say why. */}
              {pdfBusy ? 'Generating PDF…' : 'Download PDF'}
            </button>
          </div>
          {/* ── 🔴 THE PLANS, FROM THE TABLE (plans-data-model Stage A, 19 October 2026) ──────────────────────────────
              ⛔ THE OLD FEATURE MATRIX WAS HERE (its frozen display copy is deleted, Stage B). This lists public.plans in sort order with their flags, included vans and
              trial length, the features each plan switches OFF (public.plan_features — Stage A2; no row = on), and each
              country's public.plan_prices row. READ-ONLY: switches are edited by SQL for now. The PDF above is the new
              pricing (Stage B), built from the same data.
              ⚠️ STAGE B: a plan_features row naming a feature this code does not know is IGNORED (lib/plans.ts
              splitUnknownFeatures — it no longer breaks the catalogue) and listed here so it is not silently lost. */}
          {(plans.ignoredFeatures?.length ?? 0) > 0 && (
            <div className="mb-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-800">
              <p className="font-bold">Ignored plan_features rows — the code knows no such feature:</p>
              {plans.ignoredFeatures!.map(f => (
                <code key={`${f.planKey}:${f.feature}`} className="block">{f.planKey} · {f.feature} · {f.enabled ? 'on' : 'off'}</code>
              ))}
            </div>
          )}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="text-xs w-full">
              <thead>
                <tr className="text-left border-b border-slate-100">
                  <th className="px-4 py-3 text-slate-500 font-bold">Plan</th>
                  <th className="px-3 py-3 text-slate-500 font-bold">Flags</th>
                  <th className="px-3 py-3 text-slate-500 font-bold">Vans · trial</th>
                  <th className="px-3 py-3 text-slate-500 font-bold">Features off</th>
                  {priceCountries.map(cc => (
                    <th key={cc} className="px-3 py-3 text-slate-500 font-bold">{cc} · monthly · included · fee above · extra van</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {plansInOrder(plans).map(p => (
                  <tr key={p.key} className={`border-t border-slate-100 ${p.active ? '' : 'opacity-50'}`}>
                    <td className="px-4 py-2 text-slate-700">
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${planBadgeClass(p)}`}>{p.name}</span>
                      <span className="block text-[10px] text-slate-400 mt-0.5"><code>{p.key}</code>{p.description ? ` · ${p.description}` : ''}</span>
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {[p.active ? 'active' : 'inactive', p.isPublic && 'public', p.isInternal && 'internal', p.isTrial && 'trial',
                        p.isSignupDefault && 'signup default', p.isExpiryFallback && 'expiry fallback', p.isDemo && 'demo',
                        p.isHighlighted && 'highlighted',
                        p.payAtHatchAllowed ? 'Pay at Hatch' : 'no Pay at Hatch'].filter(Boolean).join(' · ')}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {p.includedVans} {p.includedVans === 1 ? 'van' : 'vans'} included{p.trialMonths ? ` · ${p.trialMonths}-month trial` : ''}
                    </td>
                    <td className="px-3 py-2 text-slate-500">
                      {(() => {
                        const off = plans.features.filter(f => f.planKey === p.key && !f.enabled).map(f => f.feature).sort()
                        return off.length ? off.map(f => <code key={f} className="block">{f}</code>) : <span className="text-slate-300">none — every feature on</span>
                      })()}
                    </td>
                    {priceCountries.map(cc => {
                      const pr = planPriceFor(plans, p.key, cc)
                      return (
                        <td key={cc} className="px-3 py-2 text-slate-600">
                          {pr
                            ? `${money(pr.monthlyMinor, cc)} · ${pr.includedOnlineMinor === null ? 'unlimited' : money(pr.includedOnlineMinor, cc)} · ${bpsLabel(pr.feeBps, cc)} · ${money(pr.extraVanMonthlyMinor, cc)}`
                            : <span className="text-slate-300">—</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}

        {/* Trucks tab — ONE unified table over operator (trucks) + discovery (discovery_trucks) sources. */}
        {adminTab === 'trucks' && (
          <div>
            <div className="flex gap-3 mb-4 flex-wrap items-center">
              <input
                type="text"
                placeholder="Search trucks…"
                value={truckSearch}
                onChange={e => setTruckSearch(e.target.value)}
                className="flex-1 min-w-[180px] border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
              <select
                value={planFilter}
                onChange={e => setPlanFilter(e.target.value as PlanKey | 'discovery' | '')}
                className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
              >
                <option value="">All plans</option>
                {activePlans(plans).map(p => (
                  <option key={p.key} value={p.key}>{p.name}</option>
                ))}
                <option value="discovery">Discovery</option>
              </select>
              <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer whitespace-nowrap">
                <input type="checkbox" checked={customersOnly} onChange={e => setCustomersOnly(e.target.checked)} className="w-4 h-4 accent-orange-500" />
                Customers only
              </label>
              <span className="text-xs text-slate-400">{filteredRows.length} trucks</span>
              {/* Demo-cleanup health. Deliberately sits in the Trucks tab, which is the page you already
                  open — a health signal on a page nobody visits detects nothing. Red once the last run is
                  older than 3h (hourly schedule ⇒ two consecutive misses). */}
              {cleanupRun !== 'unknown' && (() => {
                if (cleanupRun === 'unreadable') {
                  return <span className="text-[11px] text-amber-700" title="The page could not read the demo-cleanup log just now — this says nothing about whether the job ran. Reload to try again." data-cleanup-status="unreadable">🧹 cleanup: status unavailable</span>
                }
                if (!cleanupRun) {
                  return <span className="text-[11px] text-slate-400" title="No demo-cleanup run recorded yet (migration applied?)">🧹 cleanup: never run</span>
                }
                const ageMins = cleanupRun.ageMins ?? 0
                const stale = ageMins > 180
                const bad = stale || !cleanupRun.ok
                return (
                  <span
                    className={`text-[11px] font-medium ${bad ? 'text-red-600' : 'text-slate-400'}`}
                    title={`last run ${cleanupRun.run_at} · expired ${cleanupRun.expired_deleted} · orphans ${cleanupRun.orphans_deleted}${cleanupRun.error ? ` · ${cleanupRun.error}` : ''}`}
                  >
                    🧹 cleanup {bad ? '⚠ ' : ''}{ageMins < 60 ? `${ageMins}m` : `${Math.round(ageMins / 60)}h`} ago
                  </span>
                )
              })()}
              <button
                onClick={openNewTruck}
                className="ml-auto whitespace-nowrap text-sm px-3.5 py-2 bg-orange-600 text-white rounded-xl font-semibold hover:bg-orange-700"
              >
                ＋ Create truck
              </button>
              {/* ⚠️ TEMPORARY test scaffolding — dashed border marks it as not-production furniture. */}
              <button
                onClick={openDemo}
                className="whitespace-nowrap text-sm px-3.5 py-2 border-2 border-dashed border-purple-300 text-purple-700 rounded-xl font-semibold hover:bg-purple-50"
                title="Temporary: drive lib/provision-demo against the live DB"
              >
                🧪 Provision demo
              </button>
            </div>

            <div className="border border-slate-200 rounded-xl overflow-auto max-h-[70vh]">
              <table className="w-full text-sm border-collapse table-fixed">
                {/* ── WIDTHS RETUNED SO THE WHOLE TABLE FITS A NORMAL DESKTOP ─────────────────────
                    These summed to 64rem (1024px). The page's content box is `min(viewport - 32px,
                    1152px)` (the wrapper at the top of this tab is `w-full min-[1400px]:max-w-6xl px-4`),
                    so on a 1024px laptop the table was ~32px wider than its container and the three
                    rightmost columns — Dashboard, Manage, Actions — sat behind the wrapper's
                    `overflow-auto`. They were reachable only by scrolling sideways, which reads as
                    "the buttons are missing".
                    ⚠️ THE SUM IS NOW 58rem (928px), which clears a 1024px viewport with room to spare.
                    Nothing was removed, merged or reordered — every column is still here, in the same
                    order. The width came off the six tickbox columns, which held a 16px checkbox in 5rem,
                    and out of Plan; Actions GAINED width because it now carries "Create account".
                    ⚠️ `table-fixed` scales these proportionally when the container is wider, so a large
                    monitor still fills the width and nothing looks cramped. */}
                {/* ⚠️ demo-kitchen-3 (7 December 2026): a Created / Country column after Name (8.5rem). To keep the WHOLE table on a
                    1024px laptop (content box 992px) it came out of the narrowest columns, not out of Name's flex: Name 11 → 10, Plan
                    5.5 → 5, the five tickbox columns 4 → 3.5 (a 16px checkbox), Dashboard and Manage 5 → 4.5 (one icon each). The sum
                    is 61.5rem (984px); `table-fixed` still spreads it over a wider container, so a monitor has no empty band. */}
                {/* ⚠️ demo-kitchen-4 (7 December 2026): Created (UK) and Country are TWO columns with their own headings (Dominic):
                    6.5rem and 6rem, so on the 1512px laptop and a 1920px monitor every date ("6 Dec 2026, 19:15"; Safari "… at 19:15")
                    and country ("Belgium BE") is on ONE line — the same layout on both, `table-fixed` spreading the rest. Narrower
                    screens wrap them onto two lines rather than cutting them. Name 10 → 9, Plan 5 → 4.5, the five tickbox columns
                    3.5 → 3.25 (a 16px checkbox). Sum 62.75rem (1004px): the whole table shows from a ~1090px window (the admin body has
                    32px side padding and the box a scrollbar); below that the box scrolls sideways, as it did. ⚠️ demo-kitchen-3's
                    note above said 1024px — that was wrong (it measured 992px of content; the body padding leaves 958px). */}
                <colgroup>
                  <col style={{ width: '9rem' }} />{/* Name — fixed base so it never collapses to 0 on mobile (table-fixed); flexes wider on desktop */}
                  <col style={{ width: '6.5rem' }} />{/* demo-kitchen-4: Created (UK) */}
                  <col style={{ width: '6rem' }} />{/* demo-kitchen-4: Country */}
                  <col style={{ width: '4rem' }} />{/* Active */}
                  <col style={{ width: '4.5rem' }} />{/* Plan */}
                  <col style={{ width: '3.25rem' }} />{/* VF · Map */}
                  <col style={{ width: '3.25rem' }} />{/* VF · Ordering */}
                  <col style={{ width: '3.25rem' }} />{/* HG · Map */}
                  <col style={{ width: '3.25rem' }} />{/* HG · Ordering */}
                  <col style={{ width: '3.25rem' }} />{/* Exclude? */}
                  <col style={{ width: '4.5rem' }} />{/* Dashboard */}
                  <col style={{ width: '4.5rem' }} />{/* Manage */}
                  <col style={{ width: '7.5rem' }} />{/* Actions — widened for "Create account" (was 5rem, sized for "Edit") */}
                </colgroup>
                {/* z-20 + opaque bg on every sticky th → body tickboxes never bleed through the header. */}
                <thead className="text-slate-500 text-xs uppercase tracking-wide">
                  {/* Row 1 — groups (sticky top-0). Site names span the two Map|Ordering sub-columns. */}
                  <tr>
                    <th rowSpan={2} className="sticky top-0 left-0 z-30 h-9 bg-slate-100 text-left font-bold px-3 align-middle">Name</th>
                    {/* demo-kitchen-3: when the row was created (UK time) and its country — demos included, visible without scrolling.
                        demo-kitchen-4: two columns, each with its own heading. */}
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-left font-bold px-2 align-middle border-l border-slate-200 leading-tight normal-case" data-th-created>Created (UK)</th>
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-left font-bold px-2 align-middle border-l border-slate-200 leading-tight normal-case" data-th-country>Country</th>
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-center font-bold px-2 align-middle border-l border-slate-200">Active</th>
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-left font-bold px-3 align-middle border-l border-slate-200">Plan</th>
                    <th colSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-center font-bold px-2 border-l border-slate-200">Village Foodie</th>
                    <th colSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-center font-bold px-2 border-l border-slate-200">HatchGrab</th>
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-center font-bold px-2 align-middle border-l border-slate-200">Exclude?</th>
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-center font-bold px-2 align-middle border-l border-slate-200">Dashboard</th>
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-center font-bold px-2 align-middle border-l border-slate-200">Manage</th>
                    <th rowSpan={2} className="sticky top-0 z-20 h-9 bg-slate-100 text-center font-bold px-2 align-middle border-l border-slate-200">Actions</th>
                  </tr>
                  {/* Row 2 — sub-columns (sticky top-9 = below row 1). */}
                  <tr>
                    <th className="sticky top-9 z-20 h-8 bg-slate-100 text-center font-medium px-2 border-l border-slate-200">Map</th>
                    <th className="sticky top-9 z-20 h-8 bg-slate-100 text-center font-medium px-2">Ordering</th>
                    <th className="sticky top-9 z-20 h-8 bg-slate-100 text-center font-medium px-2 border-l border-slate-200">Map</th>
                    <th className="sticky top-9 z-20 h-8 bg-slate-100 text-center font-medium px-2">Ordering</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map(r => {
                    const isOp = r.kind === 'operator'
                    const excluded = isOp ? r.op.excluded : r.dt.excluded
                    const showVf = isOp ? r.op.show_on_vf : r.dt.show_on_vf
                    const showHg = isOp ? r.op.show_on_hg : r.dt.show_on_hg
                    const busy = saving === r.id
                    const na = <span className="text-slate-300">—</span>
                    // All toggles share ONE style — orange accent; `dim` (excluded) greys + disables.
                    const box = (checked: boolean, dim: boolean, onChange: (v: boolean) => void) => (
                      <input type="checkbox" checked={checked} disabled={busy || dim}
                        className={`w-4 h-4 accent-orange-500 ${dim ? 'opacity-40' : ''}`}
                        onChange={e => onChange(e.target.checked)} />
                    )
                    // ── 🔴 SAME TAB. `target="_blank"` WAS REMOVED 24 August 2026 AND MUST NOT COME BACK. ──
                    // A new-tab link is subject to the browser's popup suppression, which is PER SITE — so
                    // this worked on localhost and silently did nothing on www.hatchgrab.com: left-click
                    // opened no tab at all while right-click → "Open link in new tab" worked fine. Nothing
                    // in our code was preventing it (AppLink only calls preventDefault when
                    // Capacitor.isNativePlatform() is true, and the service worker's navigate branch is a
                    // pass-through) — it was the browser, and an admin console has no reason to spend a
                    // new tab on it. Back returns you to /admin.
                    // ⚠️ `rel="noopener noreferrer"` went with it: it only means anything alongside a
                    // target, and leaving it would imply one is still there.
                    // ⚠️ NATIVE IS UNAFFECTED, and is in fact better served: without a target this is a
                    // plain internal route, which is exactly what AppLink soft-navigates. `target="_blank"`
                    // was the case its own doc comment warns escapes the webview to Safari.
                    const linkBtn = (href: string, label: string) => (
                      <AppLink href={href}
                        className="inline-block text-xs px-2.5 py-1 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50">{label}</AppLink>
                    )
                    // ⚠️ THE TOKEN IS THE CREDENTIAL; AN OPERATOR IS NOT REQUIRED. This read
                    // `isOp && r.op.operator_id && r.op.dashboard_token`, which hid two working
                    // destinations: /manage/[token] and /dashboard/[token] both authenticate on the
                    // dashboard_token ALONE and never consult operators (see
                    // docs/tikka-tonic-account-report-2.md). The operator_id test therefore blanked the
                    // links on a truck that had a perfectly usable one — specifically a truck promoted
                    // from a discovery row, during the window BEFORE its operator is created, which is
                    // exactly when an admin needs to open Manage to finish setting it up.
                    // ⚠️ Demo trucks also carry a null operator_id, so they gain these links too. That is
                    // expected and accepted: their tokens work, and reaching a demo's console from here
                    // is useful rather than harmful.
                    const opNav = isOp && r.op.dashboard_token
                    return (
                      <tr key={`${r.kind}-${r.id}`} className="group border-t border-slate-100 hover:bg-slate-50/60">
                        {/* Name — sticky-left so it stays visible while the wide table scrolls horizontally on mobile */}
                        <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 px-3 py-2 truncate">
                          <span className="font-bold text-slate-900">{r.name}</span>
                          {/* menu-import-pages-1: a demo's stored menu pages, each to view or download. */}
                          {isOp && String(r.id).startsWith('demo-') && <DemoMenuFiles truckId={String(r.id)} />}
                          {isOp && !r.op.active && (
                            <span className="ml-2 text-[10px] bg-red-100 text-red-600 font-bold px-1.5 py-0.5 rounded-full">Inactive</span>
                          )}
                          {isOp && r.op.lifetime_discount_pct != null && (
                            <span className="ml-2 text-[10px] font-bold text-green-700 bg-green-50 px-1.5 py-0.5 rounded-full">💚 {r.op.lifetime_discount_pct}%</span>
                          )}
                          {/* J3: the code typed at signup. READ-ONLY — nothing here edits or applies it,
                              and it is a DIFFERENT thing from the 💚 lifetime discount beside it (that
                              one is a subscription percentage you set; this one is a marketing string
                              the operator typed, honoured by hand). Deliberately a distinct colour so
                              the two are not read as one badge. */}
                          {isOp && r.op.operator_id && promoCodes[r.op.operator_id] && (
                            <span title="Code entered at signup — recorded only, not applied"
                              className="ml-2 text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded-full">
                              🎟 {promoCodes[r.op.operator_id]}
                            </span>
                          )}
                          {/* partners-2: the partner code this truck is attributed to (trucks.referred_partner_code_id — set at signup,
                              or in Admin › Edit › Partner code since partner-code-admin-1, logged). The partner earns its commission. */}
                          {isOp && r.op.referred_code && (
                            <span title="Partner code (attribution for commission) — set at signup or in Edit › Partner code"
                              className="ml-2 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-1.5 py-0.5 rounded-full" data-referred-code>
                              🤝 {r.op.referred_code}
                            </span>
                          )}
                        </td>
                        {/* demo-kitchen-3: Created (UK time, as Admin › Demos writes it) and Country (name and code).
                            demo-kitchen-4: each in its own column; one line from the laptop up, wrapping (never cut) below. */}
                        <td className="px-2 py-2 border-l border-slate-100 text-xs leading-tight text-slate-700" data-truck-created>{whenUK(isOp ? r.op.created_at : r.dt.created_at)}</td>
                        <td className="px-2 py-2 border-l border-slate-100 text-xs leading-tight text-slate-700 break-words" data-truck-country>
                          {(() => {
                            const code = isOp ? r.op.country : r.dt.country
                            return (<>{countryName(code) ?? '—'}{code && <span className="ml-1 font-mono text-[10px] text-slate-400">{code.toUpperCase()}</span>}</>)
                          })()}
                        </td>
                        {/* Active — ON-AIR kill-switch (operator only). Confirm before taking a truck OFFLINE
                            (active=false blocks ordering + hides from the public map + removes from the app). */}
                        <td className="text-center px-2 py-2 border-l border-slate-100">
                          {isOp
                            ? <input type="checkbox" checked={r.op.active} disabled={busy}
                                className="w-4 h-4 accent-green-600"
                                onChange={e => {
                                  const next = e.target.checked
                                  if (!next && !window.confirm(`Take ${r.name} offline? This immediately stops customer ordering and hides it from the public map.`)) return
                                  updateTruck(r.id, { active: next })
                                }} />
                            : na}
                        </td>
                        {/* Plan (Discovery derived for scraped rows) */}
                        <td className="px-3 py-2">
                          {isOp
                            ? (() => {
                                // 🔴 "ended → <fallback>" when the plan's end date (trial_expires_at) has passed (Stage A).
                                const row = planByKey(plans, r.op.plan)
                                const eff = plans.plans.length ? effectivePlan(r.op, plans) : null
                                return (
                                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${planBadgeClass(row)}`}>
                                    {row?.name ?? r.op.plan}{eff?.ended ? ` ended → ${eff.plan.name}` : ''}
                                  </span>
                                )
                              })()
                            : <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${DISCOVERY_BADGE}`}>Discovery</span>}
                        </td>
                        {/* VF · Map */}
                        <td className="text-center px-2 py-2 border-l border-slate-100">
                          {box(showVf, excluded, v => isOp ? updateTruck(r.id, { show_on_vf: v }) : updateDiscovery(r.id, { show_on_vf: v }))}
                        </td>
                        {/* VF · Ordering — operator only */}
                        <td className="text-center px-2 py-2">
                          {isOp ? box(r.op.order_link_vf, excluded, v => updateTruck(r.id, { order_link_vf: v })) : na}
                        </td>
                        {/* HG · Map */}
                        <td className="text-center px-2 py-2 border-l border-slate-100">
                          {box(showHg, excluded, v => isOp ? updateTruck(r.id, { show_on_hg: v }) : updateDiscovery(r.id, { show_on_hg: v }))}
                        </td>
                        {/* HG · Ordering — operator only */}
                        <td className="text-center px-2 py-2">
                          {isOp ? box(r.op.order_link_hg, excluded, v => updateTruck(r.id, { order_link_hg: v })) : na}
                        </td>
                        {/* Exclude? — master hide (same orange toggle), moved before Dashboard */}
                        <td className="text-center px-2 py-2 border-l border-slate-100">
                          {box(excluded, false, v => isOp ? updateTruck(r.id, { excluded: v }) : updateDiscovery(r.id, { excluded: v }))}
                        </td>
                        {/* Dashboard — operator only */}
                        <td className="text-center px-2 py-2 border-l border-slate-100">
                          {/* demo-kitchen-3: a demo row opens the DEMO (/try/<slug>) — no dashboard token in a link admin can copy. */}
                          {opNav ? (r.op.id.startsWith('demo-') && r.op.slug ? linkBtn(`/try/${r.op.slug}`, '🖥') : linkBtn(`/dashboard/${r.op.dashboard_token}`, '🖥')) : na}
                        </td>
                        {/* Manage — operator only (/manage/[dashboard_token]) */}
                        <td className="text-center px-2 py-2 border-l border-slate-100">
                          {opNav ? linkBtn(`/manage/${r.op.dashboard_token}`, '⚙️') : na}
                        </td>
                        {/* Actions — Edit (operator) / Create account (unlinked discovery row).
                            ⚠️ THE ACTIONS CELL, not one of the other three empty ones. Active, Dashboard
                            and Manage each describe a property or destination of a truck that EXISTS;
                            this is a verb performed on the row, which is what this column already means
                            for an operator (Edit). Putting it here also keeps every row's rightmost
                            control in the same place, so the eye does not hunt. */}
                        <td className="text-center px-2 py-2 border-l border-slate-100">
                          {isOp
                            ? <button onClick={() => openEditModal(r.op)}
                                className="text-xs px-2.5 py-1 border border-slate-200 text-slate-600 rounded-lg hover:bg-slate-50">Edit</button>
                            : <button
                                onClick={() => openPromote(r.dt)}
                                disabled={promoteLoading === r.id}
                                title="Create a real operator truck from this scraped row and link the two"
                                /* ⚠️ whitespace-nowrap — the label is two words in a column that used to
                                   hold "Edit", and without this it wrapped onto two lines. The column is
                                   now 7.5rem, so this is belt-and-braces rather than the fix itself. */
                                className="text-xs whitespace-nowrap px-2.5 py-1 border border-orange-200 text-orange-700 rounded-lg hover:bg-orange-50 disabled:opacity-50">
                                {promoteLoading === r.id ? '…' : 'Create account'}
                              </button>}
                          {busy && <span className="ml-1 text-xs text-slate-400 animate-pulse">…</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

      </div>

      {/* ── OUTREACH TAB ──────────────────────────────────────────────────────────────────────────────
          Its own container, WIDER than the one above (1800px vs 1152px), because the console's table has
          a hard 1510px floor. ⚠️ Mounted only while selected: that is deliberate, so /admin does not pay
          for a 231-row fetch on every visit — the cost is that switching away and back refetches.
          The panel was app/admin/outreach/page.tsx until this change; that route now redirects here. */}
      {adminTab === 'templates' && (
        // ⚠️ `pt-3`, NOT `py-6`, FOR THIS TAB ALONE. Its first control is a view switcher that belongs
        // under the tab strip, and 24px of padding under 24px of the strip's own read as a gap. Every
        // other tab starts with a heading or a card, where the air is right — so this is one branch's
        // padding, not a change to the shell.
        <div className="w-full px-8 pt-3 pb-6">
          <TemplatesPanel />
        </div>
      )}

      {adminTab === 'outreach' && (
        <div className="w-full px-8 py-6">
          <OutreachPanel />
        </div>
      )}

      {/* inbox-1: Admin › Inbox — the full width, no side padding (three columns, each scrolling on its own); mounted on the first visit
          and hidden after, so a half-typed reply survives a look at another tab. */}
      {inboxSeen && (
        <div className={adminTab === 'inbox' ? 'w-full' : 'hidden'}>
          <InboxTab onCount={setInboxCount} />
        </div>
      )}

      {/* partners-1: Admin › Partners — full width, like Outreach; mounted on the first visit and hidden after. */}
      {partnersSeen && (
        <div className={adminTab === 'partners' ? 'w-full px-8 py-4' : 'hidden'}>
          <PartnersTab />
        </div>
      )}

      {/* ── DISCOVERY EVENTS ───────────────────────────────────────────────────────────────────────
          Rendered OUTSIDE the main body wrapper for the same reason Outreach is: the table carries
          minWidth 1060px and the wrapper caps at 1152px, which leaves no room for the page padding.
          ⚠️ Unmounted when the tab is not selected, so it fetches on first selection rather than on
          every /admin visit — and a stale event list is never held over from a previous visit. */}
      {adminTab === 'events' && (
        <div className="w-full px-8 py-6">
          <DiscoveryEventsPanel />
        </div>
      )}

      {/* ── PRICING CHECK ──────────────────────────────────────────────────────────────────────────
          OUTSIDE the main body wrapper, in the container Outreach uses: a country list beside a country's
          tables, which wants the width of a 27in monitor rather than 1152px. Mounted on the first visit and HIDDEN after
          (like Countries), so the chosen country, size and filters survive a look at another tab. */}
      {pricingSeen && (
        <div className={adminTab === 'pricing' ? 'w-full px-8 py-6' : 'hidden'}>
          <PricingCheckTab />
        </div>
      )}

      {/* demo-2: Admin › Demos — the full width, like Pricing check (a 13-column table); a card list on a phone. */}
      {adminTab === 'demos' && (
        <div className="w-full px-3 sm:px-6 lg:px-8 py-6">
          <DemosTab />
        </div>
      )}

      {/* faq-1: Admin › FAQ — full width with the page's 32px sides on a laptop and a desktop (px-8), narrower on a phone like
          Demos; mounted on the first visit and HIDDEN after (like Countries), so drafts and the Preview-as country survive. */}
      {faqSeen && (
        <div className={adminTab === 'faq' ? 'w-full px-3 sm:px-6 lg:px-8 py-6' : 'hidden'}>
          <FaqTab />
        </div>
      )}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-green-600 text-white px-4 py-2 rounded-xl text-sm font-bold shadow-lg z-50">
          ✓ {toast}
        </div>
      )}

      {/* Truck edit modal */}
      {editingTruck && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">{editingTruck.name}</h3>
              {editingTruck.slug && <p className="text-xs text-slate-400 mt-0.5">{editingTruck.slug}</p>}
            </div>

            {/* Plan selector */}
            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Plan</p>
              <div className="flex gap-1 flex-wrap">
                {/* 🔴 THE BUTTONS ARE THE TABLE'S ACTIVE PLANS, IN sort_order (Stage A) — no list in code. Choosing a plan
                    that is not a trial clears the end date, as before. */}
                {activePlans(plans).map(p => {
                  // world-countries-1: a public plan whose price row in the truck's country is switched off (offered = false —
                  // Unlimited-only countries) cannot be chosen; the API refuses it too.
                  const notOffered = p.isPublic && !!editingTruck?.country && planPriceFor(plans, p.key, editingTruck.country)?.offered === false
                  return (
                  <button
                    key={p.key}
                    disabled={notOffered}
                    title={notOffered ? `Not offered in ${editingTruck?.country}` : undefined}
                    onClick={() => setModalEdits(prev => ({
                      ...prev,
                      plan: p.key,
                      trial_expires_at: !p.isTrial ? null : prev.trial_expires_at,
                    }))}
                    className={`text-xs px-2.5 py-1 rounded-lg font-bold transition-colors ${
                      currentModalPlan === p.key ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }${notOffered ? ' opacity-40 line-through cursor-not-allowed' : ''}`}
                  >
                    {p.name}
                  </button>
                  )
                })}
              </div>
              {currentModalPlanRow?.isTrial && (
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  {trialStartEnd && currentModalPlanRow?.trialMonths && (
                    <button onClick={() => setModalTrialStart(trialStartEnd)}
                      className={`text-xs font-bold px-2 py-1 rounded-lg transition-colors ${
                        isTrialStartPreset ? 'bg-slate-900 text-white' : 'bg-teal-50 text-teal-700 hover:bg-teal-100'
                      }`}>
                      Start trial: {currentModalPlanRow.trialMonths} {currentModalPlanRow.trialMonths === 1 ? 'month' : 'months'}
                    </button>
                  )}
                  {trialExtendedEnd && (
                    <button onClick={() => setModalTrialStart(trialExtendedEnd)}
                      className="text-xs font-bold px-2 py-1 rounded-lg transition-colors bg-teal-50 text-teal-700 hover:bg-teal-100">
                      Extend trial by 1 month
                    </button>
                  )}
                  <input
                    type="date"
                    value={modalExpiryYMD ?? ''}
                    onChange={e => setModalTrialDate(e.target.value)}
                    className="text-xs border border-slate-200 rounded-lg px-2 py-1 text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-400"
                  />
                  {modalTrialExpiry && (
                    <span className={`text-xs font-bold ${
                      modalTrialExpired ? 'text-red-500' : modalTrialDays <= 7 ? 'text-orange-500' : 'text-teal-600'
                    }`}>
                      {modalTrialExpired ? `ended → ${fallbackPlanRow?.name ?? '?'}` : `${modalTrialDays}d remaining`}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Active + Test toggles */}
            <div className="flex gap-6">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={modalEdits.active ?? editingTruck.active}
                  onChange={e => setModalEdits(prev => ({ ...prev, active: e.target.checked }))}
                  className="w-4 h-4 accent-orange-500"
                />
                <span className="text-sm font-medium text-slate-700">Active</span>
              </label>
              {/* Per-truck pricing suppression (trucks.hide_pricing). ANDed with the global
                  NEXT_PUBLIC_PRICING_PUBLISHED flag, so ticking this keeps "TBC" in front of this operator
                  even after pricing goes public. Exists so it can be CLEARED without SQL. */}
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={modalEdits.hide_pricing ?? editingTruck.hide_pricing ?? false}
                  onChange={e => setModalEdits(prev => ({ ...prev, hide_pricing: e.target.checked }))}
                  className="w-4 h-4 accent-orange-500"
                />
                <span className="text-sm font-medium text-slate-700">Hide pricing (show TBC)</span>
              </label>
            </div>

            {/* NB: VF/HG · Orders VF/HG · Excluded are edited INLINE in the unified trucks table now, not here. */}

            {/* Lifetime discount */}
            <div className="border border-slate-200 rounded-xl p-3 space-y-2">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Lifetime discount</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Lifetime subscription discount</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={modalEdits.lifetime_discount_pct ?? editingTruck.lifetime_discount_pct ?? ''}
                    onChange={e => setModalEdits(prev => ({
                      ...prev,
                      lifetime_discount_pct: e.target.value === '' ? null : parseInt(e.target.value),
                    }))}
                    placeholder="e.g. 50"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Discount note</label>
                  <input
                    type="text"
                    value={modalEdits.lifetime_discount_note ?? editingTruck.lifetime_discount_note ?? ''}
                    onChange={e => setModalEdits(prev => ({
                      ...prev,
                      lifetime_discount_note: e.target.value || null,
                    }))}
                    placeholder="e.g. Pre-launch tester"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400">{(() => {
                // The plan's own fee in the truck's country (Stage A: plan_prices.fee_bps), not a retired column.
                const pr = currentModalPlan && editingTruck.country ? planPriceFor(plans, currentModalPlan, editingTruck.country) : null
                return pr && editingSettings ? pctLabel(pr.feeBps / 100, moneyFormatOf(editingSettings)) : '—'
              })()} transaction fee still applies at standard rate</p>
            </div>

            {/* ── 🔴 PROMOTIONAL MONTHLY PRICE (Stage A, 19 October 2026) ─────────────────────────────────────────
                trucks.plan_price_override_minor / _until / _note: e.g. 49 a month on Unlimited for 12 months. It applies
                while "until" is empty or not yet past (inclusive), then the standard price applies — at read time
                (lib/plans.ts truckPlanPrice). Entered in the truck's currency, stored in minor units. */}
            <div className="border border-slate-200 rounded-xl p-3 space-y-2">
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide">Promotional monthly price</p>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Price a month</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={(() => { const v = modalEdits.plan_price_override_minor !== undefined ? modalEdits.plan_price_override_minor : editingTruck.plan_price_override_minor; return v == null ? '' : (v / 100).toFixed(2) })()}
                    onChange={e => setModalEdits(prev => ({
                      ...prev,
                      plan_price_override_minor: e.target.value === '' ? null : Math.round(parseFloat(e.target.value) * 100),
                      ...(e.target.value === '' ? { plan_price_override_until: null } : {}),
                    }))}
                    placeholder="e.g. 49"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Until (inclusive)</label>
                  <input
                    type="date"
                    value={(modalEdits.plan_price_override_until !== undefined ? modalEdits.plan_price_override_until : editingTruck.plan_price_override_until) ?? ''}
                    onChange={e => setModalEdits(prev => ({ ...prev, plan_price_override_until: e.target.value || null }))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Note</label>
                  <input
                    type="text"
                    value={(modalEdits.plan_price_override_note !== undefined ? modalEdits.plan_price_override_note : editingTruck.plan_price_override_note) ?? ''}
                    onChange={e => setModalEdits(prev => ({ ...prev, plan_price_override_note: e.target.value || null }))}
                    placeholder="e.g. Launch offer"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
              </div>
              <p className="text-[10px] text-slate-400">{(() => {
                const pr = currentModalPlan && editingTruck.country ? planPriceFor(plans, currentModalPlan, editingTruck.country) : null
                return pr && editingSettings
                  ? `Standard price on ${currentModalPlanRow?.name ?? currentModalPlan}: ${formatAmount(pr.monthlyMinor, intlMoneyFormatOf(editingSettings))} a month. Leave empty for the standard price.`
                  : 'This plan has no price in this country, so a promotional price has nothing to replace.'
              })()}</p>
            </div>

            {/* partner-code-admin-1: the truck's partner code (attribution for commission only — the code's offer is not applied).
                Saved on its own through /api/admin/truck-partner-code (logged), not by this pop-up's Save. */}
            <TruckPartnerCode key={editingTruck.id} truckId={editingTruck.id}
              planName={k => plans.plans.find(p => p.key === k)?.name ?? k}
              onChanged={code => setTrucks(prev => prev.map(t => (t.id === editingTruck.id ? { ...t, referred_code: code } : t)))} />

            {/* Feature overrides */}
            <details className="text-xs">
              <summary className="text-slate-400 cursor-pointer select-none hover:text-slate-600 font-medium">
                Feature overrides
                {Object.keys(modalEdits.feature_overrides ?? editingTruck.feature_overrides ?? {}).length > 0 && (
                  <span className="ml-1 text-orange-500 font-bold">
                    ({Object.keys(modalEdits.feature_overrides ?? editingTruck.feature_overrides ?? {}).length} active)
                  </span>
                )}
              </summary>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 pl-2">
                {OVERRIDEABLE_FEATURES.map(f => (
                  <label key={f} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={(modalEdits.feature_overrides ?? editingTruck.feature_overrides ?? {})[f] === true}
                      onChange={e => {
                        const next = { ...(modalEdits.feature_overrides ?? editingTruck.feature_overrides ?? {}) }
                        if (e.target.checked) next[f] = true
                        else delete next[f]
                        setModalEdits(prev => ({ ...prev, feature_overrides: next }))
                      }}
                      className="w-3.5 h-3.5 accent-orange-500"
                    />
                    <span className="text-slate-600">{f}</span>
                  </label>
                ))}
              </div>
            </details>

            {/* Scraper settings */}
            <div className="space-y-3 pt-1 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Scraper</p>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Preference</label>
                  <p className="text-sm text-slate-800">{editingTruck.scraper_preference ?? 'manual'}</p>
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Schedule URL</label>
                  {/* 🔴 THREE STATES, NOT TWO, AND THE MIDDLE ONE IS THE POINT. `schedule_url` is
                      scraper-written: a value that `safeHref` refuses still has to be VISIBLE here,
                      because this is the screen on which an operator would fix it. So a refused value
                      renders as PLAIN TEXT — the stored string, unlinked and marked — rather than
                      disappearing (which would read as "no URL") or staying clickable. The public
                      surfaces drop the control instead; an admin needs to see the bad data. */}
                  {(() => {
                    const href = safeHref(editingTruck.schedule_url)
                    if (href) return <a href={href} target="_blank" rel="noreferrer" className="text-sm text-orange-600 hover:underline truncate block max-w-[160px]">{editingTruck.schedule_url}</a>
                    if (editingTruck.schedule_url) return <p className="text-sm text-slate-500 truncate max-w-[160px]" title="Not a usable http(s) URL — shown unlinked">⚠️ {editingTruck.schedule_url}</p>
                    return <p className="text-sm text-slate-400">—</p>
                  })()}
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-500 mb-1 block">Scraper rule override</label>
                <select
                  value={modalEdits.scraper_rule ?? editingTruck.scraper_rule ?? ''}
                  onChange={e => setModalEdits(prev => ({ ...prev, scraper_rule: (e.target.value || null) as 'scroll_lazy' | 'scroll_next' | null }))}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="">(auto-detect on next run)</option>
                  <option value="scroll_lazy">scroll_lazy</option>
                  <option value="scroll_next">scroll_next</option>
                </select>
              </div>
            </div>

            {/* Scraper intelligence — read-only */}
            {(editingTruck.scraper_preference === 'auto' || editingTruck.scraper_preference === 'both') && (() => {
              const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday']
              const relDate = (iso: string | null | undefined) => {
                if (!iso) return 'Never'
                const days = Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24))
                if (days === 0) return 'Today'
                if (days === 1) return 'Yesterday'
                return `${days} days ago`
              }
              const firstRun = editingTruck.scraper_first_run_at
              const daysRunning = firstRun
                ? Math.floor((Date.now() - new Date(firstRun).getTime()) / (1000 * 60 * 60 * 24))
                : null
              return (
                <div className="space-y-2 pt-1 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Scraper intelligence</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    <div>
                      <span className="text-slate-400">Learning phase</span>
                      <p className="text-slate-800 font-medium mt-0.5">
                        {editingTruck.scraper_learning_complete
                          ? 'Complete'
                          : daysRunning !== null ? `${Math.max(0, 30 - daysRunning)} days remaining` : 'Not started'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Learned update day</span>
                      <p className="text-slate-800 font-medium mt-0.5">
                        {editingTruck.scraper_update_day !== null && editingTruck.scraper_update_day !== undefined
                          ? DAY_NAMES[editingTruck.scraper_update_day]
                          : 'Not yet learned'}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Last schedule change</span>
                      <p className="text-slate-800 font-medium mt-0.5">{relDate(editingTruck.scraper_last_changed_at)}</p>
                    </div>
                    <div>
                      <span className="text-slate-400">Last empty-schedule email</span>
                      <p className="text-slate-800 font-medium mt-0.5">{relDate(editingTruck.scraper_last_empty_notify_at)}</p>
                    </div>
                    {editingTruck.scraper_last_hash && (
                      <div className="col-span-2">
                        <span className="text-slate-400">Last run hash</span>
                        <p className="text-slate-800 font-mono mt-0.5">{editingTruck.scraper_last_hash.slice(0, 8)}</p>
                      </div>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* Operator account */}
            <div>
              {!editingTruck.operator_id ? (
                <button
                  onClick={() => openCreateModal(editingTruck)}
                  className="text-xs px-3 py-1.5 border border-teal-200 text-teal-600 rounded-lg hover:bg-teal-50"
                >
                  + Create operator account
                </button>
              ) : (
                <div className="flex flex-col gap-2">
                  <span className="text-xs text-slate-400">Account linked</span>
                  {/* emails-i18n-1: whether the welcome email went, and its two resends. */}
                  <WelcomeEmailStatus key={editingTruck.id} truckId={editingTruck.id} />
                </div>
              )}
            </div>

            {/* Danger zone — delete lives HERE, not on the table row, so it can only be reached after
                deliberately opening one specific truck. */}
            <div className="border border-red-200 bg-red-50/50 rounded-xl px-3 py-3 mt-1">
              <p className="text-xs font-bold text-red-700 uppercase tracking-wide">Danger zone</p>
              <p className="text-[11px] text-red-600/90 mt-1 leading-relaxed">
                Permanently deletes this truck and everything belonging to it. Irreversible, with no backup.
              </p>
              <button
                onClick={() => openDeleteTruck(editingTruck)}
                disabled={deleteLoading}
                className="mt-2 text-xs px-3 py-1.5 border border-red-300 text-red-700 rounded-lg hover:bg-red-100 disabled:opacity-40"
              >
                {deleteLoading ? 'Loading…' : 'Delete truck…'}
              </button>
              {editingTruck.operator_id && (
                <p className="text-[11px] text-red-700 mt-2">
                  ⚠️ This truck has an <strong>operator account</strong> attached — it is somebody&apos;s live
                  business. Deleting it requires an extra override.
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setEditingTruck(null)}
                className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm"
              >
                Cancel
              </button>
              <button
                onClick={saveModal}
                disabled={modalSaving}
                className="flex-1 bg-slate-900 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-40"
              >
                {modalSaving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create operator modal */}
      {createModalTruck && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 flex flex-col gap-4">
            {!createdPassword ? (
              <>
                <h3 className="text-lg font-semibold text-slate-900">
                  Create account — {createModalTruck.name}
                </h3>
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Email address
                  </label>
                  <input
                    type="email"
                    value={createEmail}
                    onChange={e => setCreateEmail(e.target.value)}
                    placeholder="operator@example.com"
                    className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-teal-400"
                  />
                </div>
                {createError && <p className="text-sm text-red-600">{createError}</p>}
                <div className="flex gap-3">
                  <button
                    onClick={() => setCreateModalTruck(null)}
                    className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitCreateOperator}
                    disabled={createLoading || !createEmail}
                    className="flex-1 bg-teal-600 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-40"
                  >
                    {createLoading ? 'Creating...' : 'Create account'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-center">
                  <div className="text-3xl mb-2">✅</div>
                  <h3 className="text-lg font-semibold text-slate-900">Account created</h3>
                  <p className="text-sm text-slate-500 mt-1">{createEmail.trim().toLowerCase()}</p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Temporary password — copy this now
                  </label>
                  <div className="mt-1 flex gap-2">
                    <code className="flex-1 bg-slate-100 rounded-xl px-3 py-2.5 text-sm font-mono">
                      {createdPassword}
                    </code>
                    {/* ── 🔴 THIS BUTTON SIGNALLED NOTHING AT ALL UNTIL 5 SEPTEMBER 2026. ──────────
                        `onClick={() => navigator.clipboard.writeText(createdPassword!)}` — no state, no
                        label change, no toast, and the promise discarded. **A button that signals
                        nothing is indistinguishable from a button that does nothing**, which is how a
                        copy control comes to be reported as broken when it works, and believed to work
                        when it is broken.
                        🔴 IT MATTERS MORE HERE THAN ANYWHERE ELSE ON THIS SCREEN. The label above it
                        says "copy this now" — the password is shown once and is not recoverable from
                        this page afterwards. Someone who believes they copied it and did not has to
                        create the operator again. */}
                    <CopyButton
                      value={createdPassword ?? ''}
                      describedAs="temporary password"
                      className="shrink-0 px-3 py-2.5 text-sm"
                    />
                  </div>
                </div>
                {/* emails-i18n-1: the welcome email (with this password) was sent or failed — said here, and kept on the truck. */}
                {createdWelcome?.status === 'sent' && (
                  <p className="text-xs text-teal-700 text-center font-semibold" data-welcome-status="sent">✓ Welcome email sent, with this password.</p>
                )}
                {createdWelcome?.status === 'failed' && (
                  <div className="border border-red-200 bg-red-50 rounded-xl px-3 py-2" data-welcome-status="failed">
                    <p className="text-xs text-red-700 font-semibold">⚠️ Welcome email failed — send this password to the operator yourself, or open the truck and press &ldquo;Resend welcome email&rdquo;.</p>
                    {createdWelcome.error && <p className="text-[11px] text-red-600 mt-1 break-words">{createdWelcome.error}</p>}
                  </div>
                )}
                <p className="text-xs text-slate-400 text-center">
                  They&apos;ll be prompted to change it on first login.
                </p>
                <button
                  onClick={() => { setCreateModalTruck(null); setCreatedPassword(null); setCreatedWelcome(null) }}
                  className="w-full bg-slate-900 text-white font-semibold py-3 rounded-xl text-sm"
                >
                  Done
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Provision demo (⚠️ TEMPORARY test scaffolding) ─────────────────────────────────────────── */}
      {showDemo && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-xl p-6 flex flex-col gap-4 my-8 border-2 border-dashed border-purple-300">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">🧪 Provision demo</h3>
              <p className="text-xs text-purple-700 mt-1 bg-purple-50 border border-purple-200 rounded-lg px-2.5 py-1.5">
                <strong>Temporary test scaffolding.</strong> The real entry point is a public upload on the
                landing page with no auth. This exists so the same code path can be driven against the live
                DB with a human watching first. It writes real rows — clean up with Delete truck.
              </p>
            </div>

            {!demoResult ? (
              <>
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Menu photo / PDF</label>
                  <input
                    type="file" multiple
                    accept="image/*,application/pdf"
                    onChange={e => setDemoFiles(Array.from(e.target.files ?? []).slice(0, 3))}
                    className="mt-1 w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">…or paste menu text</label>
                  <textarea
                    value={demoText}
                    onChange={e => setDemoText(e.target.value)}
                    rows={5}
                    placeholder={'Margherita Pizza £9\nPepperoni Pizza £10.50\nGarlic Bread £4\nCoke £2'}
                    className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-400"
                  />
                </div>

                <div className="border-t border-slate-100 pt-3">
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    …or re-provision an existing demo truck
                  </label>
                  <input
                    type="text"
                    value={demoExistingId}
                    onChange={e => setDemoExistingId(e.target.value)}
                    placeholder="demo-xxxxxxxxxxxxxxxxxxxxxxxxxx"
                    className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-purple-400"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Exercises the RETURN-VISIT path: keeps the truck and its menu, deletes the old event and
                    its orders, and rebuilds the event + slot grid + seeded board for today. This is the path
                    that must not create a second same-day event — <code className="bg-slate-100 px-1 rounded">slot_capacity</code> is
                    keyed on (truck_id, event_date, slot), so a second one would overwrite the first&apos;s grid.
                  </p>
                </div>

                {demoError && (
                  <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                    <p className="text-sm text-red-700 font-semibold">Provisioning failed</p>
                    <p className="text-xs text-red-600 mt-1">{demoError.message}</p>
                    {demoError.truckId && (
                      <p className="text-xs text-red-800 mt-2 font-mono bg-red-100 rounded-lg px-2 py-1.5">
                        A truck row exists and may need sweeping: <strong>{demoError.truckId}</strong>
                      </p>
                    )}
                  </div>
                )}

                <div className="flex gap-3">
                  <button onClick={() => setShowDemo(false)}
                    className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm">Cancel</button>
                  <button
                    onClick={submitDemo}
                    disabled={demoBusy || !demoCanSubmit}
                    className="flex-1 bg-purple-600 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-40 hover:bg-purple-700"
                  >
                    {demoBusy ? 'Provisioning…' : 'Provision demo'}
                  </button>
                </div>
                {demoBusy && (
                  <p className="text-[11px] text-slate-400 text-center">
                    Extraction calls Gemini and can take 10–30s. Don&apos;t re-submit.
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="text-center">
                  <div className="text-3xl mb-1">✅</div>
                  <h4 className="text-base font-semibold text-slate-900">
                    Demo provisioned <span className="text-slate-400 font-normal">({demoResult.mode})</span>
                  </h4>
                </div>

                {/* Menu outcome — the three-way result, stated honestly */}
                {(() => {
                  const m = demoResult.menu
                  const tone = m.kind === 'failed' ? 'bg-red-50 border-red-200 text-red-800'
                    : (m.kind === 'imported' && m.partial) ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  return (
                    <div className={`rounded-xl border px-3 py-2.5 ${tone}`}>
                      <p className="text-sm font-bold">
                        {m.kind === 'failed' ? '✗ Menu failed'
                          : m.kind === 'template' ? `Template menu: ${m.template}`
                          : m.partial ? '⚠ Imported (partial)' : '✓ Imported'}
                      </p>
                      {m.kind === 'failed'
                        ? <p className="text-xs mt-1">{m.reason}</p>
                        : <p className="text-xs mt-1">{m.inserted} items committed{m.kind === 'imported' && m.shortfall > 0 ? ` · ${m.shortfall} missing` : ''}</p>}
                      {m.commit && (
                        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-mono opacity-80">
                          <span>ok={String(m.commit.ok)}</span>
                          <span>submitted={m.commit.submitted}</span>
                          <span>inserted={m.commit.inserted}</span>
                          <span>skipped={m.commit.skipped}</span>
                          <span>failed={m.commit.failed.length}</span>
                          <span className={m.commit.unaccounted > 0 ? 'font-bold' : ''}>unaccounted={m.commit.unaccounted}</span>
                          <span>groups={m.commit.groupsCreated}</span>
                          <span>options={m.commit.optionsCreated}</span>
                        </div>
                      )}
                      {m.commit && m.commit.failed.length > 0 && (
                        <ul className="mt-2 text-[11px] list-disc list-inside space-y-0.5 max-h-24 overflow-y-auto">
                          {m.commit.failed.map((f, i) => <li key={`${f.type}-${f.name}-${i}`}>{f.type}: {f.name} — {f.error}</li>)}
                        </ul>
                      )}
                    </div>
                  )
                })()}

                {/* Counts read back FROM THE DB, not from the provisioner's arithmetic */}
                <div className="bg-slate-50 rounded-xl px-3 py-2.5">
                  <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wide">Read back from the DB</p>
                  <div className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                    {([
                      ['categories', demoResult.counts.categories],
                      ['menu items', demoResult.counts.items],
                      ['slot_capacity rows', demoResult.counts.slotCapacityRows],
                      ['orders on event', demoResult.counts.orders],
                      ['seeded (reported)', demoResult.counts.seededOrders],
                      ['slots generated', demoResult.event.slotsGenerated],
                    ] as const).map(([label, n]) => (
                      <div key={label} className="flex justify-between gap-2">
                        <span className="text-slate-500 truncate">{label}</span>
                        <span className={`font-mono font-bold ${n === 0 ? 'text-red-500' : 'text-slate-800'}`}>{n}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Event — status + opened_at read back, the specific pair this build had to get right */}
                <div className="bg-slate-50 rounded-xl px-3 py-2.5 text-xs space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">event</span>
                    <span className="font-mono text-slate-800">
                      {demoResult.event.event_date} {formatTimeRange(demoResult.event.start_time, demoResult.event.end_time, DISCOVERY_TIME_SETTINGS)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">status</span>
                    <span className={`font-mono font-bold ${demoResult.event.status === 'open' ? 'text-emerald-700' : 'text-red-600'}`}>
                      {demoResult.event.status ?? 'null'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">opened_at</span>
                    <span className={`font-mono ${demoResult.event.opened_at ? 'text-emerald-700' : 'text-red-600 font-bold'}`}>
                      {demoResult.event.opened_at ? '✓ set' : 'NULL — inconsistent with status:open'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">van_id</span>
                    <span className={`font-mono ${demoResult.event.van_id ? 'text-slate-800' : 'text-red-600 font-bold'}`}>
                      {demoResult.event.van_id ? `${demoResult.event.van_id.slice(0, 8)}…` : 'NULL — no capacity model'}
                    </span>
                  </div>
                </div>

                {/* Jump straight in */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Test it</label>
                  <div className="mt-1 flex flex-col gap-1.5">
                    {([
                      // demo-kitchen-3: the demo (/try/<slug>) and its order page — no dashboard / kitchen-screen links carrying the token.
                      ['Demo', demoResult.urls.walkthrough],
                      ['Order page', demoResult.urls.order],
                    ] as const).map(([label, href]) => (
                      <div key={label} className="flex items-center gap-2">
                        <span className="text-xs text-slate-500 w-24 shrink-0">{label}</span>
                        <AppLink href={href} target="_blank" rel="noopener noreferrer"
                          className="flex-1 text-xs font-mono text-teal-700 hover:underline truncate">{href}</AppLink>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Truck id <code className="bg-slate-100 px-1 rounded">{demoResult.truck.id}</code> — paste into
                    the re-provision field to exercise the return-visit path, or use Delete truck to clean up.
                  </p>
                </div>

                {demoResult.warnings.length > 0 && (
                  <ul className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-[11px] text-amber-800 list-disc list-inside space-y-1 max-h-32 overflow-y-auto">
                    {demoResult.warnings.map((w, i) => <li key={i}>{w}</li>)}
                  </ul>
                )}

                <div className="flex gap-3">
                  <button onClick={() => { setDemoResult(null); setDemoError(null) }}
                    className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm">Provision another</button>
                  <button onClick={() => setShowDemo(false)}
                    className="flex-1 bg-slate-900 text-white font-semibold py-3 rounded-xl text-sm">Done</button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── Delete truck confirmation ──────────────────────────────────────────────────────────────── */}
      {deleteTarget && (
        <div className="fixed inset-0 bg-black/60 z-[70] flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 flex flex-col gap-4 my-8 border-2 border-red-200">
            <div>
              <h3 className="text-lg font-semibold text-red-700">Delete {deleteTarget.truck.name}</h3>
              <p className="text-xs text-slate-500 mt-1">
                <code className="bg-slate-100 px-1 rounded">{deleteTarget.truck.id}</code>
                {deleteTarget.truck.slug && deleteTarget.truck.slug !== deleteTarget.truck.id && (
                  <> · <code className="bg-slate-100 px-1 rounded">{deleteTarget.truck.slug}</code></>
                )}
              </p>
            </div>

            {/* What actually gets destroyed — real counts from the dry run */}
            <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-3">
              <p className="text-xs font-bold text-red-800">This permanently destroys:</p>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
                {deleteTarget.impact.map(row => (
                  <div key={row.label} className="flex justify-between gap-2 text-xs">
                    <span className="text-red-700/80 truncate">{row.label}</span>
                    <span className={`font-mono font-bold shrink-0 ${
                      row.count === null ? 'text-amber-600' : row.count > 0 ? 'text-red-800' : 'text-red-300'
                    }`}>
                      {row.count === null ? '?' : row.count}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-red-700/80 mt-2.5 leading-relaxed">
                …plus everything else keyed to this truck: stock, slots, capacity usage, discount codes,
                subcategories, upsell rules, KDS sessions, bound devices, WhatsApp logs and the allergen audit
                trail. Roughly 25 tables in total. <strong>There is no backup and no undo.</strong>
              </p>
            </div>

            {/* Operator override — the guard rail */}
            {deleteTarget.requiresOperatorOverride && (
              <label className="flex items-start gap-2.5 bg-amber-50 border border-amber-300 rounded-xl px-3 py-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteOverride}
                  onChange={e => setDeleteOverride(e.target.checked)}
                  className="w-4 h-4 accent-red-600 mt-0.5 shrink-0"
                />
                <span className="text-xs text-amber-900 leading-relaxed">
                  <strong>This truck has an operator account attached.</strong> That normally means a real,
                  possibly trading, business — demo and throwaway trucks have no operator. I understand I am
                  deleting a live account&apos;s truck and want to proceed.
                </span>
              </label>
            )}

            {/* Typed confirmation */}
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                Type <code className="bg-slate-100 px-1 rounded normal-case font-mono text-slate-800">{deleteExpected}</code> to confirm
              </label>
              <input
                type="text"
                value={deleteTyped}
                onChange={e => setDeleteTyped(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder={deleteExpected}
                className="mt-1 w-full border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-red-400"
              />
            </div>

            {deleteFailure && (
              <div className="bg-red-100 border border-red-300 rounded-xl px-3 py-2.5">
                <p className="text-sm text-red-800 font-semibold">
                  {deleteFailure.partial ? 'Partially deleted' : 'Delete failed'}
                </p>
                <p className="text-xs text-red-700 mt-1">{deleteFailure.message}</p>
                {deleteFailure.failedStep && (
                  <p className="text-xs text-red-800 mt-2 font-mono bg-red-50 rounded-lg px-2 py-1.5">
                    Failed at step: <strong>{deleteFailure.failedStep}</strong>
                  </p>
                )}
                {deleteFailure.partial && (
                  <p className="text-[11px] text-red-700 mt-2 leading-relaxed">
                    The cascade is a sequence, not a transaction — everything before this step was already
                    deleted, so <strong>this truck is now in a partial state</strong>. Re-running the delete is
                    safe (every step is an idempotent delete-by-truck_id) and is the right next move.
                  </p>
                )}
              </div>
            )}

            <div className="flex gap-3">
              <button
                onClick={closeDeleteTruck}
                disabled={deleteBusy}
                className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm disabled:opacity-40"
              >
                Cancel
              </button>
              <button
                onClick={submitDeleteTruck}
                disabled={deleteBusy || !deleteConfirmOk}
                className="flex-1 bg-red-600 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-40 hover:bg-red-700"
              >
                {deleteBusy ? 'Deleting…' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Create truck modal ─────────────────────────────────────────────────────────────────────── */}
      {showNewTruck && (
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-start justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-lg p-6 flex flex-col gap-4 my-8">
            {!newTruckResult ? (
              <>
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">{promoteFrom ? 'Create account' : 'Create truck'}</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Creates the truck row + a van. Replaces the old hand-written SQL path.
                  </p>
                </div>

                {/* Kind */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Kind</label>
                  <div className="mt-1 flex gap-2">
                    {(['operator', 'demo'] as const).map(k => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setNewTruck(p => ({ ...p, kind: k }))}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border ${
                          newTruck.kind === k
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {k === 'operator' ? 'Operator' : 'Demo'}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    {newTruck.kind === 'operator'
                      ? `Readable id/slug derived from the name. Plan starts as ${plans.plans.find(p => p.isSignupDefault)?.name ?? 'the signup-default plan'}, with no end date until one is set.`
                      : 'Random demo- prefixed id, slug and token (130-bit). Name is generated internally and never shown to the visitor.'}
                  </p>
                </div>

                {/* Name */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Name {newTruck.kind === 'operator' ? '(required)' : '(optional)'}
                  </label>
                  <input
                    type="text"
                    value={newTruck.name}
                    onChange={e => setNewTruck(p => ({ ...p, name: e.target.value }))}
                    placeholder={newTruck.kind === 'demo' ? 'Auto-generated if blank' : 'Real Thai Food'}
                    className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>

                {/* Country — switched-on countries only. Sets the truck's country, currency and default
                    time zone (provisionTruck reads them from that country's settings). */}
                <div>
                  <label htmlFor="new-truck-country" className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Country</label>
                  <select id="new-truck-country" value={newTruckCountry}
                    onChange={e => setNewTruck(p => ({ ...p, country: e.target.value }))}
                    className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                    {!createCountries.data && <option value="">{createCountries.error ?? 'Loading…'}</option>}
                    {createCountries.data?.countries.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
                  </select>
                </div>

                {/* Slug — operator only; a demo's slug is always random */}
                {newTruck.kind === 'operator' && (
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                      Slug (optional)
                    </label>
                    <input
                      type="text"
                      value={newTruck.slug}
                      onChange={e => setNewTruck(p => ({ ...p, slug: e.target.value }))}
                      placeholder={createSlug(newTruck.name) || 'derived-from-name'}
                      className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                    <p className="text-[11px] text-slate-400 mt-1.5">
                      Leave blank to derive from the name
                      {newTruck.name.trim() && (
                        <> — will be <code className="bg-slate-100 px-1 rounded">{createSlug(newTruck.slug || newTruck.name)}</code></>
                      )}
                      . Used for both the truck id and the public order URL. Collisions get a numeric suffix.
                    </p>
                  </div>
                )}

                {/* Visibility — the behaviour change, made loud */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Visibility</label>
                  <div className="mt-1 flex gap-2">
                    {(['hidden', 'public'] as const).map(v => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setNewTruck(p => ({ ...p, visibility: v }))}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-semibold border ${
                          newTruck.visibility === v
                            ? v === 'public'
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {v === 'hidden' ? '🔒 Hidden' : '🌍 Public'}
                      </button>
                    ))}
                  </div>
                  {newTruck.visibility === 'hidden' ? (
                    <div className="mt-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        <strong className="text-slate-800">New trucks are created HIDDEN.</strong> This is a change
                        from the old SQL path. Sets <code className="bg-white px-1 rounded">excluded=true</code>,{' '}
                        <code className="bg-white px-1 rounded">show_on_hg=false</code>,{' '}
                        <code className="bg-white px-1 rounded">order_link_hg=false</code> (both of which default to
                        TRUE in the DB). The truck will <strong>not</strong> appear on the map and{' '}
                        <strong>cannot take orders</strong> until you make it visible deliberately — flip the
                        tickboxes in the table, or at go-live.
                      </p>
                    </div>
                  ) : (
                    <div className="mt-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
                      <p className="text-[11px] text-amber-800 leading-relaxed">
                        <strong>⚠️ Public immediately.</strong> The truck will be discoverable on HatchGrab and able
                        to take real customer orders as soon as it has a confirmed event. Only choose this for a
                        truck that is genuinely going live now.
                      </p>
                    </div>
                  )}
                </div>

                {/* Optional details */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Contact email</label>
                    <input
                      type="email"
                      value={newTruck.contactEmail}
                      onChange={e => setNewTruck(p => ({ ...p, contactEmail: e.target.value }))}
                      placeholder="optional"
                      className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Cuisine</label>
                    <input
                      type="text"
                      value={newTruck.cuisineType}
                      onChange={e => setNewTruck(p => ({ ...p, cuisineType: e.target.value }))}
                      placeholder="optional"
                      className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                </div>

                {/* Van */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Van</label>
                  {/* ⚠️ THE CAPACITY INPUT IS GONE, DELIBERATELY. It defaulted to 5, so every truck
                      created here inherited a concurrency ceiling nobody had chosen. Capacity must be an
                      active decision made once the operator knows their kitchen, so the route now always
                      passes an explicit null and this is set in Manage -> Menu -> Kitchen capacity (it moved out of
                      Settings in October 2026).
                      The van itself is still created — a vanless truck has an inert capacity engine. */}
                  <input
                    type="text"
                    value={newTruck.vanName}
                    onChange={e => setNewTruck(p => ({ ...p, vanName: e.target.value }))}
                    placeholder="Van 1"
                    className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    Kitchen capacity is <strong>not set here</strong> — it is a concurrency ceiling the operator
                    chooses in Manage once they know their kitchen. Until they do, the capacity engine stays inert.
                  </p>
                </div>

                {/* Errors */}
                {newTruckError && (
                  <div className="bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                    <p className="text-sm text-red-700 font-semibold">
                      {newTruckError.code === 'link_failed' ? 'Could not link the discovery row'
                        : newTruckError.status === 409 ? 'Name/slug already taken'
                        : newTruckError.code === 'reserved_prefix' ? 'Reserved prefix'
                        : newTruckError.status === 400 ? 'Invalid'
                        : 'Creation failed'}
                    </p>
                    <p className="text-xs text-red-600 mt-1">{newTruckError.message}</p>
                    {newTruckError.status === 409 && newTruckError.code !== 'link_failed' && (
                      <p className="text-xs text-red-500 mt-1">
                        Tried several numeric suffixes without finding a free slug — pick a different name.
                      </p>
                    )}
                    {/* ⚠️ A LINK FAILURE MEANS NOTHING WAS CREATED. The route rolls the new truck back, so
                        the honest message is "nothing happened", not "partly happened". */}
                    {newTruckError.code === 'link_failed' && (
                      <p className="text-xs text-red-500 mt-1">
                        The new truck was rolled back — nothing was created. Refresh and check whether that
                        discovery row is already linked to a truck.
                      </p>
                    )}
                    {newTruckError.orphanTruckId && (
                      <p className="text-xs text-red-800 mt-2 font-mono bg-red-100 rounded-lg px-2 py-1.5">
                        ⚠️ ORPHAN — truck <strong>{newTruckError.orphanTruckId}</strong> was created but a
                        later step failed AND the rollback failed. It needs manual cleanup.
                      </p>
                    )}
                  </div>
                )}

                <div className="flex gap-3">
                  <button
                    onClick={() => setShowNewTruck(false)}
                    className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={submitNewTruck}
                    disabled={newTruckLoading || !newTruckNameOk}
                    className="flex-1 bg-orange-600 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-40"
                  >
                    {newTruckLoading ? 'Creating…' : 'Create truck'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="text-center">
                  <div className="text-3xl mb-2">✅</div>
                  <h3 className="text-lg font-semibold text-slate-900">Truck created</h3>
                  <p className="text-sm text-slate-500 mt-1">{newTruckResult.truck.name}</p>
                </div>

                {/* Identity */}
                <div className="bg-slate-50 rounded-xl px-3 py-2.5 text-xs space-y-1">
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">id</span>
                    <code className="font-mono text-slate-800 truncate">{newTruckResult.truck.id}</code>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">slug</span>
                    <code className="font-mono text-slate-800 truncate">{newTruckResult.truck.slug}</code>
                  </div>
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">plan</span>
                    <span className={`px-1.5 rounded font-bold ${planBadgeClass(planByKey(plans, newTruckResult.truck.plan))}`}>
                      {planByKey(plans, newTruckResult.truck.plan)?.name ?? newTruckResult.truck.plan}
                    </span>
                  </div>
                </div>

                {/* Visibility proof — echoed back from the server, not assumed */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Visibility</label>
                  <div className={`mt-1 rounded-xl px-3 py-2.5 border ${
                    newTruckResult.truck.excluded ? 'bg-slate-50 border-slate-200' : 'bg-amber-50 border-amber-200'
                  }`}>
                    <p className="text-sm font-semibold text-slate-800">
                      {newTruckResult.truck.excluded ? '🔒 Created hidden ✓' : '🌍 Created PUBLIC'}
                    </p>
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500 font-mono">
                      <span>active={String(newTruckResult.truck.active)}</span>
                      <span>excluded={String(newTruckResult.truck.excluded)}</span>
                      <span>show_on_vf={String(newTruckResult.truck.show_on_vf)}</span>
                      <span>show_on_hg={String(newTruckResult.truck.show_on_hg)}</span>
                    </div>
                  </div>
                </div>

                {/* Van */}
                {/* ⚠️ ADDITIVE — sits ABOVE the van line and below the visibility proof; nothing existing
                    is moved, removed or reordered, and the dashboard_token copy button below is untouched.
                    Rendered only for a promote, so a blank create's panel is byte-identical to before. */}
                {newTruckResult.linkedDiscoveryTruckId && (
                  <div className="mt-3 rounded-xl border border-green-200 bg-green-50 px-3 py-2">
                    <p className="text-xs font-semibold text-green-800">✓ Linked to discovery row</p>
                    <p className="text-[11px] text-green-700 mt-0.5">
                      The scraped row now points at this truck, so it stops showing as a separate entry here
                      and its profile fills this truck&apos;s gaps.
                    </p>
                    <code className="block text-[11px] font-mono text-green-800 mt-1 truncate">
                      {newTruckResult.linkedDiscoveryTruckId}
                    </code>
                  </div>
                )}
                {newTruckResult.van ? (
                  <div className="text-xs text-slate-600">
                    <span className="font-semibold">Van:</span> {newTruckResult.van.name}{' '}
                    <span className="text-slate-400 font-mono">({newTruckResult.van.id.slice(0, 8)}…)</span>
                  </div>
                ) : (
                  <div className="text-xs text-amber-700">No van created.</div>
                )}

                {/* Dashboard token — shown ONCE */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                    Dashboard token — copy this now
                  </label>
                  <div className="mt-1 flex gap-2">
                    <code className="flex-1 bg-slate-100 rounded-xl px-3 py-2.5 text-xs font-mono break-all">
                      {newTruckResult.truck.dashboard_token}
                    </code>
                    {/* 🔴 THE SHARED BUTTON. Its label follows the WRITE, not the click. */}
                    <CopyButton
                      value={newTruckResult.truck.dashboard_token}
                      describedAs="dashboard token"
                      className="shrink-0 px-3 py-2.5 text-sm"
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1.5">
                    This token is the truck&apos;s credential — anyone holding it can reach its dashboard. It is not
                    logged anywhere; it is also in the Manage/Dashboard links below.
                  </p>
                </div>

                {/* URLs */}
                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">Links</label>
                  <div className="mt-1 flex flex-col gap-1.5">
                    {([
                      ['Manage', newTruckResult.urls.manage],
                      ['Dashboard', newTruckResult.urls.dashboard],
                      ['Order page', newTruckResult.urls.order],
                    ] as const).map(([label, href]) => (
                      <div key={label} className="flex items-center gap-2">
                        <span className="text-xs text-slate-500 w-20 shrink-0">{label}</span>
                        <AppLink
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 text-xs font-mono text-teal-700 hover:underline truncate"
                        >
                          {href}
                        </AppLink>
                      </div>
                    ))}
                  </div>
                </div>

                {newTruckResult.warnings.length > 0 && (
                  <ul className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 text-[11px] text-amber-800 list-disc list-inside space-y-1">
                    {newTruckResult.warnings.map(w => <li key={w}>{w}</li>)}
                  </ul>
                )}

                <p className="text-[11px] text-slate-400 text-center">
                  Next: create the operator account from this truck&apos;s row in the table.
                </p>
                <button
                  onClick={() => { setShowNewTruck(false); setNewTruckResult(null) }}
                  className="w-full bg-slate-900 text-white font-semibold py-3 rounded-xl text-sm"
                >
                  Done
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
    </AdminRefreshProvider>
  )
}
