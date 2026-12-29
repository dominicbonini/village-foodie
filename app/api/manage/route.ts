// app/api/manage/route.ts
// Truck management API — handles all CRUD for menu, modifiers, deals, events, settings
// Authenticated via dashboard token + PIN (same as orders dashboard)

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import crypto from 'crypto'
import { resolveTruckAccessWith, type TruckAccess } from '@/lib/truck-access'
import { resolveTruckLogo } from '@/lib/truck-logo'
// 🔴 THE SERVER-SIDE REDUCTION. This is the ONLY thing that reads whatsapp_connections for the client,
// and it returns no token, no ciphertext and no ids — see lib/whatsapp/connection-read.ts.
import { readWhatsAppConnection, type WhatsAppConnectionView } from '@/lib/whatsapp/connection-read'
import { isMonthlyReplyLimit, MONTHLY_REPLY_LIMIT_CHOICES, DEFAULT_MONTHLY_REPLY_LIMIT } from '@/lib/whatsapp/reply-cap'
import { readMonthlyUsage } from '@/lib/whatsapp/usage'
import { planDisconnect } from '@/lib/whatsapp/disconnect-plan'
import { decryptToken } from '@/lib/whatsapp/token-crypto'
import { GRAPH_VERSION } from '@/lib/whatsapp/graph-version'
import { WHATSAPP_LIVE } from '@/lib/whatsapp-live'
import { hasWhatsAppSetupPreview } from '@/lib/whatsapp/setup-preview'
import { HATCHGRAB_SENDER } from '@/lib/email-config'
import { teamInviteEmail } from '@/lib/account-emails'   // emails-i18n-1: the team invite email itself
import { rebuildProductionSlotUsage } from '@/lib/slot-bookings'
// events-create-2: the add-event insert, deals seeding and capacity refresh, shared with the dashboard's "Create event now"
import { insertTruckEvent, seedEventDeals, refreshEventCapacity, resolveEventPlaceId } from '@/lib/events/create-event'
// repeat-events (22 December 2026): the same-van clash check (Q1 = B: blocked in Manage, no "anyway") and regular pitches.
import { findVanClashes, clashRefusal, clashDates, type ClashCheck } from '@/lib/event-clash-server'
import {
  pitchInputOf, createPitch, applyFutureChange, stopFutureDates, addDateBack, listPitches, readPitch,
  type PitchRefusal, type PitchPatch,
} from '@/lib/regular-pitches/server'
import { isYmd } from '@/lib/regular-pitches/dates'
import { generateSlots } from '@/lib/slots'   // EXTRACTED from this file — now shared with the demo provisioner
import { hasValidEventTimes, getLocalDateInTz, getNowMinsInTz, addDaysYmd, instantOfLocal } from '@/lib/time-utils'
import { truckTimeZone, truckTimeSettings } from '@/lib/truck-time'
import { upcomingQueryFloor, isUpcomingOrRunning, crossesMidnight as crossesMidnightOf } from '@/lib/event-window'
import { type Feature } from '@/lib/features'
import { featureRefusal } from '@/lib/plan-refusal'
import { cardReadyFor, openDeliveryCount, type DeliveryTruck } from '@/lib/delivery/server'   // delivery-1
import { lookupReady } from '@/lib/delivery/geo'   // delivery-2
import '@/lib/i18n/catalog/delivery'
import { truckCan } from '@/lib/plans'
import { countrySettingsForTruck, addressFormatForTruck } from '@/lib/country-settings'
// costs-accounts-1: the private cost history (the ONE module that names it), the accounting rows and the money digits.
import { readTruckCosts, currentItemCost, setItemCost } from '@/lib/accounts/costs-server'
import { accountRows, type LedgerOrder, type LedgerPayment } from '@/lib/accounts/ledger'
import { taxYearStartOf } from '@/lib/accounts/tax-year'
import { minorDigits } from '@/lib/money-format'
import { ACCOUNTANT_SOFTWARE, readAccountantSoftware, saveAccountantSoftware, type AccountantSoftware } from '@/lib/accounting/prefs'   // reports-one-1
import { comparisonFlagsOf } from '@/lib/comparison-flags'
import { getPlanCatalog } from '@/lib/plans-server'
import { localizePlans } from '@/lib/plan-names'   // languages-1: plan names in the locale's language
import { checkTradeArea, splitRegionCodeWrite } from '@/lib/trade-area'
/* ── 🔴 LANGUAGE PHASE 1d: THE MENU, SCHEDULE AND SETTINGS TABS' REFUSALS CARRY A CODE ─────────────────────────────
 * `{ error: <today's English>, …every field it already carried…, code, params }` from `manageErrorBody`
 * (lib/i18n/manage-errors.ts), in the truck's language (`localeForTruck`; en-GB before the truck is known). Only the
 * actions in MANAGE_TAB_ACTIONS (below) — Payments, Billing, Reports, Team, Social media, WhatsApp, the custom domain and
 * the embed keep their bodies exactly as they were until their own phase. A database's or exception's message is
 * passed on as it comes, without a code: it is not our sentence. */
import { manageErrorBody, tradeAreaErrorBody, type ManageErrorCode, type ManageErrorParams } from '@/lib/i18n/manage-errors'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { DEFAULT_LOCALE, isEnglish, type AppLocale } from '@/lib/i18n/locales'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/errorsManage'
import '@/lib/i18n/catalog/manageApi'
// Language Phase 1d Part 2: the team invite email's words.
import '@/lib/i18n/catalog/manageTeam'
/* ⚠️ NO PLAN SENTENCES (plans-data-model, Stage A, 19 October 2026): every plan has every feature, so a gate here refuses
 * only when a per-truck override switches the feature off — with the neutral `errorsManage.feature_switched_off`. */
/* ── 🔴 PRIVATE EVENTS (20261014) ─────────────────────────────────────────────────────────────────
 * `applyPrivacy` is the ONLY writer of is_private / private_name / private_token / the private type
 * on an event — see its header. Nothing in this file writes those columns directly, and
 * scripts/private-events.cjs proves it. */
import { applyPrivacy, replacePrivateLink, privateLinkUrl } from '@/lib/private-events/write'
import { readPrivateType } from '@/lib/private-events/type'
import { resolveLinkOrdering } from '@/lib/private-events/resolve'
import { logAllergenChanges, diffItemAllergens, tagJson, arrEq, type Actor } from '@/lib/allergen-audit'
import { onlyListed } from '@/lib/allergen-kitchen'
import type { AllergenSet } from '@/lib/allergens'   // allergen-kitchen-1: the kitchen list keeps only the country list's labels
import { isDemoIdentifier, DEMO_PREFIX } from '@/lib/demo'
import { isDemoVisitor } from '@/lib/demo-guard'   // demo-kitchen-2: the demo allowlist (POST) and no Manage data (GET)
import { parseChoices, clampQty, SLOT_NUMBERS } from '@/lib/deal-slots'   // deals-1
import { resolveDealSlots, unavailableSlot as dealUnavailableSlot, warningName } from '@/lib/deal-slots-resolve'   // deals-1
/** demo-kitchen-2 (7 December 2026): the only Manage actions a demo VISITOR may send — what the demo dashboard uses. */
const DEMO_VISITOR_ACTIONS: ReadonlySet<string> = new Set(['menu_review_state', 'get_vans', 'update_van_settings', 'upsert_van_category', 'private_link'])
import { normaliseUrl } from '@/lib/url-normalise'
import { checkSubdomain, suggestFromWebsite } from '@/lib/custom-domain/apex'
import { checkCaa, detectDnsProvider, checkApexViaSoa } from '@/lib/custom-domain/dns'
import { addDomain, getDomainConfig, releaseDomain } from '@/lib/custom-domain/vercel'
import { recordRows, instructionsEmail as domainInstructionsEmail, liveEmail } from '@/lib/custom-domain/copy'
import { domainPreflightRatelimit, domainInstructionsRatelimit, domainCheckRatelimit } from '@/lib/ratelimit'
// 🔴 THE SHARED CHECK — the SAME function the cron runs. See lib/custom-domain/check.ts.
import { runDomainCheck } from '@/lib/custom-domain/check'
import { sendAdminDomainAlert } from '@/lib/custom-domain/alert'
import { logAction } from '@/lib/audit/actionAudit'
import { pseudonymiseEmail } from '@/lib/audit/pseudonymise'
import { resolveActorSource } from '@/lib/audit/actor'

// ── DETECTION BUDGETS (Stage 2b) ────────────────────────────────────────────────────────────────
// 🔴 SIX SECONDS, AND THE NUMBER IS CHOSEN FROM THE OPERATOR'S SIDE, NOT THE SERVER'S. This runs
// while a person watches a spinner having just typed their own web address. Past about six seconds
// they conclude it is broken — and because detection is ADVISORY, waiting longer buys a pre-selected
// radio button and nothing more. A slow site simply lands on the picker with nothing selected, which
// is the same screen, one click further from done. Vercel would allow far longer; the operator will not.
const DETECT_TIMEOUT_MS = 6_000
// Fingerprints are in the served shell, so 256KB is generous. The cap exists so a server that never
// stops sending cannot make us hold what it sends.
const DETECT_BODY_CAP_BYTES = 256 * 1024

// ── 🔴 WHAT AN OPERATOR IS TOLD WHEN THE ADDRESS COULD NOT BE ADDED. ─────────────────────────────
// One entry per `reason` from lib/custom-domain/vercel.ts, and NOTHING ELSE is ever sent. See the
// comment at the `addDomain` call site for why this is a map and not a passed-through message.
// ⚠️ "Nothing has changed at your end" is on the two that are OUR fault, and it is the whole point of
// them: an operator who has just watched a setup fail will otherwise go looking at their own web
// address for damage that is not there.
// Language Phase 1d Part 2: the words are `errorsManage.domain_provision_*`, in the truck's language.
const PROVISION_FAILED: Record<'taken' | 'not_configured' | 'refused' | 'error', ManageErrorCode> = {
  not_configured: 'domain_provision_not_configured',
  taken: 'domain_provision_taken',
  refused: 'domain_provision_refused',
  error: 'domain_provision_error',
}
import { sendConfirmationEmail } from '@/lib/email'
import { INTERVAL_CHOICES, isIntervalChoice, readVanIntervalsForTruck, DEFAULT_INTERVAL } from '@/lib/slot-interval'
import {
  readVanCategorySettings, readVanCategorySettingsForTruck, readVanSameAsFirst,
  firstVanId, vanCopyPayload, vanCategoryCopyRows, VAN_COPY_FIELDS,
  CAPACITY_COPY_FIELDS, capacityCopyPayload, capacityAllSame,
} from '@/lib/van-category-settings'
/* 🔴 "Do you take cash?" PER VAN (5 October 2026). Its own PROBED reader, for the reason that file's
 * header gives: naming `takes_cash` on `get_vans`' select would empty the van list on a 42703. */
import { readVanTakesCashForTruck } from '@/lib/payments/van-cash'
// Phase 3 screens: the truck's tax, tip and fee rules (Reports, Payments).
import { loadChargeRules } from '@/lib/order-charge-rules'
// 🔴 ONE DEFINITION OF "WHICH PLACE IS THIS EVENT AT", IMPORTED NOT RE-WRITTEN. Stages 2 and 3 import
// the same module; a second normaliser here would make events stop finding their place with no error.
import {
  normalisePlaceName, planPlaceSeed, nextEventAt, lastEventAt, tradedCountInLastYear,
  groupEventsByPlace, seedWindowStart, mergeRefusal, mergePatch,
  /* 🔴 `countsAsTraded` FOR THE PLACES TAB'S "used N times" (20261015) — the SAME predicate the
   * last-year count uses, so one place cannot be "used 9 times" by one rule and 7 by another. */
  /* ⛔ `countsAsUpcoming` WENT WITH `sg_place_events` (5 October 2026). It split that action's rows
   * into upcoming and past; `sg_places` uses `nextEventAt`/`lastEventAt`, which do their own. */
  countsAsTraded,
  /* 🔴 `placeForEvent` FOR THE HISTORY RULE'S PER-PLACE ANSWER — it resolves a place to its MERGE
   * TARGET, so a merged pitch takes the history its events now belong to. (It fed the old
   * "Automatic (…)" label; the label is gone, the answer is what the Places tab's pill row selects.) */
  placeForEvent,
  type PlaceEvent, type Place as SgPlace,
} from '@/lib/schedule-graphics/places'
/* 🔴 capacity-one-source-1: the ONE writer of prep / items per batch / counts, and the read Manage shows. */
import {
  writeVanCategoryCapacity, writeCategoryCapacityForTruck, mirrorFirstVanToMenuCategories, readCategoriesForFirstVan,
  hasCapacityFields, capacityPatchOf,
} from '@/lib/category-capacity-write'
/* 🔴 THE AUTOMATIC RULE AND THE WORD "Standard", both from the event-types module, so the Places
 * control's label and the Add event pre-selection are the same rule and the same word. */
import { readPlaceTypeHistory, STANDARD_TYPE_NAME } from '@/lib/event-types/read'
import { normaliseRegion } from '@/lib/event-address'
import { readMenuReview, closeMenuReview } from '@/lib/demo-menu-carry'   // demo-claim-2: the carried-over menu's review state
import { withLineNotes } from '@/lib/line-notes'   // france-notes-1
import { NETTING_COLUMNS, netted } from '@/lib/payments/reversals'   // till-pack-2
import { loadDailyInputs } from '@/lib/accounts/daily-inputs'   // till-pack-4
/* ⛔ `readImageInfo` WAS IMPORTED HERE (5 October 2026). It measured an uploaded `place_pictures` row
 * server-side rather than trusting the browser's numbers. That pane and its four routes are deleted;
 * the POST picture is measured by the same function on /api/weekly-post, which is where it always was. */

// ── PER-ROUTE CEILING ─────────────────────────────────────────────────────────────────────────────
// THE MANAGE PAYLOAD. One GET assembling the whole console: truck, categories, items, subcategories,
// modifier groups/options, category+item group links, bundles with stock, codes, events, upsell rules,
// operator identity and any pending email change. No Stripe API call.
// SLOWEST LEGITIMATE CASE: a truck with a large menu and many events — the widest fan-out of sequential
// reads in the app, wider than /api/dashboard. Given the same ~50ms round trip, a healthy run is low
// hundreds of milliseconds; 30s is the same ceiling /api/dashboard carries and ample for the fan-out.
// IF EXCEEDED: 504. The page's load() catch shows the standing staleness bar and keeps what it has.
export const maxDuration = 30


const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// ══ 🔴 DENY BY DEFAULT. THE TOKEN SAYS WHICH TRUCK; THE SESSION SAYS WHO. ═════════════════════════
// This route used to initialise the caller's role to 'owner' and only NARROW it when a session
// resolved — so NO SESSION MEANT OWNER, and possession of a dashboard_token was full authority over
// somebody's business. The three-role system below (24 staff-blocked actions) was fully built and
// simply never ran for the unauthenticated case, because `'staff'` was unreachable without a session.
//
// The inversion is the whole fix: no resolved caller ⇒ no access. Nothing new is built — the operators
// and truck_users lookups below are the ones that were already here, moved from "narrow the default" to
// "grant the access".
//
// ⚠️ TWO CREDENTIALS, ONE ANSWER. Web sends a cookie session (@supabase/ssr). The NATIVE app has no
// cookie — its session lives in @capacitor/preferences — and sends a Bearer JWT instead. Reading only
// the cookie is what made the native app depend on the 'owner' default, so both are read here or the
// inversion would sign every native operator out of Manage.

/** 🔴 THE ONE PLACE ACCESS IS DECIDED, for both GET and POST — lib/truck-access.ts (moved there unchanged by paperwork-1, so
 *  app/api/manage/paperwork asks the same function). */
async function resolveTruckAccess(req: NextRequest, truck: { id: string; operator_id: string | null }): Promise<TruckAccess> {
  return resolveTruckAccessWith(supabase, req, truck)
}

// events-create-2 (17 November 2026): `resolveEventPlaceId` moved, unchanged, to lib/events/create-event.ts — the dashboard's
// "Create event now" links its events to places the same way.

// ── Auth helper ───────────────────────────────────────────────
async function getTruck(token: string) {
  const { data } = await supabase
    .from('trucks')
    .select('*')
    .eq('dashboard_token', token)
    .single()
  return data
}

/* ══ 🔴 THE ACTIONS THE MENU, SCHEDULE AND SETTINGS TABS CALL (Language Phase 1d) ═════════════════════════════════
 * Their refusals — including the shared token, sign-in and staff checks below, when one of THESE actions is asked
 * for — are `{ error, …, code, params }` (`manageErrorBody`). Every other action (Payments' `update_charges`, Team,
 * Reports' `get_recent_events` / `get_report`, WhatsApp, the custom domain, the embed, Social media's
 * `sg_place_usual_type` / `sg_merge_place`) answers exactly as before until its own phase. */
/* ── delivery-1: THE TRUCK'S DELIVERY COLUMNS update_truck accepts, and each one's rule. Money is minor units, distance metres. */
// delivery-7: + delivery_phone_fee_minor (NULL = phone orders charged as online; 0 = free).
const DELIVERY_TRUCK_KEYS = ['delivery_on', 'delivery_radius_m', 'delivery_fee_minor', 'delivery_free_from_minor', 'delivery_min_order_minor', 'delivery_mins', 'delivery_max_per_30', 'delivery_phone_fee_minor'] as const
const INVALID = Symbol('invalid')
const toMins = (hm: string): number => { const [h, m] = hm.split(':').map(Number); return (h || 0) * 60 + (m || 0) }
function deliveryValue(key: string, v: unknown): boolean | number | null | typeof INVALID {
  if (key === 'delivery_on') return typeof v === 'boolean' ? v : INVALID
  const optional = key === 'delivery_free_from_minor' || key === 'delivery_min_order_minor' || key === 'delivery_max_per_30' || key === 'delivery_radius_m' || key === 'delivery_phone_fee_minor'
  if (v === null || v === '' || v === undefined) return optional ? null : INVALID
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  if (!Number.isFinite(n) || !Number.isInteger(n)) return INVALID
  const range: Record<string, [number, number]> = {
    delivery_radius_m: [1, 200000], delivery_fee_minor: [0, 100000000], delivery_free_from_minor: [0, 100000000],
    delivery_min_order_minor: [0, 100000000], delivery_mins: [0, 240], delivery_max_per_30: [1, 1000],
    delivery_phone_fee_minor: [0, 100000000],
  }
  const [lo, hi] = range[key] ?? [0, 0]
  return n >= lo && n <= hi ? n : INVALID
}

const MANAGE_TAB_ACTIONS: ReadonlySet<string> = new Set([
  // Menu
  'upsert_category', 'delete_category', 'upsert_subcategory', 'delete_subcategory', 'update_subcategory_order',
  'bulk_delete_items', 'save_slot_capacity', 'upsert_item', 'delete_item', 'toggle_item', 'upsert_modifier_group',
  'upsert_upsell_rule', 'delete_upsell_rule', 'get_upsell_rules', 'delete_modifier_group', 'upsert_modifier_option',
  'delete_modifier_option', 'assign_modifier_to_category', 'unassign_modifier_from_category', 'set_item_modifier_group',
  'set_item_modifier_groups_bulk', 'set_item_group_excluded_options', 'set_item_preorder_bulk', 'update_category_order', 'update_item_order',
  'upsert_bundle', 'delete_bundle', 'update_bundle_default', 'update_bundle_order',
  // Schedule
  'private_link', 'private_new_link', 'upsert_event', 'update_event_deal', 'delete_event',
  // repeat-events: regular pitches and the scraper's "different time" flag — refusals are `errorsManage` codes.
  'list_pitches', 'create_pitch', 'update_pitch', 'stop_pitch', 'add_pitch_date_back', 'dismiss_website_time',
  'get_exclusion_terms', 'add_exclusion_term', 'remove_exclusion_term', 'sg_places', 'sg_upsert_place',
  // Settings
  'update_trade_area', 'update_settings', 'get_upload_url', 'update_truck', 'get_vans', 'update_van_settings', 'delivery_status',
  'upsert_van_category', 'set_van_same_as_first', 'set_van_capacity_same_as_first', 'add_van', 'delete_van', 'rename_van',
  // Language Phase 1d Part 2 — WhatsApp, the custom domain and the embed (Settings › Auto-replies, Schedule).
  'disconnect_whatsapp', 'save_embed_setup', 'get_embed_status',
  'domain_preflight', 'domain_status', 'domain_check', 'domain_provision', 'domain_confirm', 'domain_turn_off', 'domain_send_instructions',
  // Reports (Language Phase 1d Part 2): neither has a refusal of its own — only the shared token and access checks,
  // which now carry a code. Their answers carry no words (the screen supplies every label from `manageReports`).
  'get_report', 'get_recent_events',
  // costs-accounts-1: the dish's cost (Menu's item editor) and the report presets' tax year — refusals are `errorsManage` codes.
  'get_item_cost', 'set_item_cost', 'get_accounts_settings',
  // Payments › Tax, tips and fees (Language Phase 1d Part 2): its own refusals are `errorsManage.charges_*` codes.
  'update_charges',
  // france-vat-1: Payments › Item rates — the same `errorsManage.charges_*` codes.
  'get_item_rates', 'set_item_rates',
  // france-records-1: Settings › Business details, and Reports' daily totals by VAT rate.
  'update_business_details', 'get_daily_totals',
  // Team (Language Phase 1d Part 2): their own refusals are `errorsManage` codes too, and the invite email is worded in
  // the truck's language (`manageTeam.inviteEmail`).
  'get_team', 'invite_member', 'update_member', 'remove_member', 'invite_team_member', 'remove_team_member',
  // Social media › Places (Language Phase 1d Part 2): the usual-type pill and "A is really B" — their own refusals are
  // `errorsManage.sg_*` codes, and the shared token, access, staff and plan checks now carry codes for them too.
  'sg_place_usual_type', 'sg_merge_place',
  // forecast-2: market notes (no screen yet) — their refusals are existing `errorsManage` codes (lib/forecast/event-notes.ts).
  'add_event_note', 'update_event_note', 'delete_event_note', 'list_event_notes',
  // forecast-3: the market outlook (prep, forecast, weather, notes; no screen yet) — refusals are existing `errorsManage` codes.
  'get_market_outlook',
  // reviews-1: Settings › Ask for Google reviews — refusals are existing `errorsManage` codes (invalid_url, settings_save_failed,
  // domain_too_many_checks for too many Find my business searches).
  'get_review_settings', 'update_review_settings', 'find_google_business',
  // loyalty-2: Settings › Loyalty (the stamp card) — refusals are existing `errorsManage` codes (settings_save_failed,
  // feature_not_on_plan / feature_switched_off). (loyalty-rewards-1 removed the menu's delete block; loyalty-rewards-2 removed its words.)
  'get_loyalty_settings', 'update_loyalty_settings',
  // accounting-1: Settings › Accounting (the Xero / QuickBooks connection) and Reports' "Download for your accounting software" —
  // refusals are existing `errorsManage` codes (settings_save_failed, feature_not_on_plan, insufficient_permissions, business_owner_only).
  'get_accounting_settings', 'update_accounting_settings', 'accounting_create_accounts', 'accounting_send_now', 'accounting_disconnect', 'get_accounting_file',
  // reports-layout-1: Reports › Forecasts (how close the forecasts were) and Reports › Accounting (what's been sent) — read-only; refusals are
  // existing `errorsManage` codes (insufficient_permissions, feature_not_on_plan, settings_save_failed).
  'get_forecast_review', 'get_accounting_history',
  // reports-one-1: the Accounting panel's "Your accountant uses" — refusals are existing `errorsManage` codes (settings_save_failed).
  'set_accountant_software',
  // reports-one-2: the apps' Sales summary PDF, sent for a 15-minute link — refusals are existing `errorsManage` codes (settings_save_failed).
  'summary_pdf_link',
])

// ── GET — fetch all management data ──────────────────────────
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token')
  // Language Phase 1d Part 2: the GET's refusals carry a code too (en-GB until the truck is known, then its language).
  if (!token) return NextResponse.json(manageErrorBody(DEFAULT_LOCALE, 'token_required'), { status: 401 })

  const truck = await getTruck(token)
  if (!truck) return NextResponse.json(manageErrorBody(DEFAULT_LOCALE, 'invalid_token'), { status: 401 })

  // 🔴 DENY BY DEFAULT. Was: `let userRole = 'owner'` narrowed only on a resolved session, so no
  // session meant owner. Now the role is GRANTED by resolveTruckAccess or the request is refused.
  const access = await resolveTruckAccess(req, truck)
  if (!access.ok) return NextResponse.json(manageErrorBody(await localeForTruck(truck), access.code), { status: access.status })
  // 🔴 demo-kitchen-2 (7 December 2026): A DEMO VISITOR GETS NO MANAGE DATA. A demo's token reaches the visitor's browser
  // now that the walkthrough mounts the real kitchen screen, and nothing a visitor sees reads this (the demo dashboard and
  // kitchen screen use /api/dashboard). A signed-in admin keeps it (lib/demo-guard). Operator trucks never reach this.
  if (access.via === 'demo' && await isDemoVisitor(req, truck.id)) {
    return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'demo_not_available'), { status: 403 })
  }
  const userRole = access.role
  const currentUserId = access.userId
  // The AUTHED session operator (account scope) — used to scope account-level data (pending email
  // change) to the logged-in user, NOT the truck's operator_id (which can pool multiple trucks).
  const currentOperatorId = access.operatorId
  // The truck's zone, for the upcoming-events window below (lib/event-window.ts).
  const evTz = await truckTimeZone(truck)

  const [
    { data: categories },
    { data: items },
    { data: subcategories },
    { data: modifierGroups },
    { data: modifierOptions },
    { data: categoryModGroups },
    { data: itemModGroups },
    { data: bundles },
    { data: codes },
    { data: events },
    { data: upsellRules },
  ] = await Promise.all([
    supabase.from('menu_categories').select('*').eq('truck_id', truck.id).eq('is_active', true).order('sort_order'),
    supabase.from('menu_items_db').select('*').eq('truck_id', truck.id).eq('is_active', true).order('sort_order').order('name'),   // menu-order-1: name breaks a tie
    supabase.from('menu_subcategories').select('id, category_id, name, sort_order').eq('truck_id', truck.id).eq('is_active', true).order('sort_order'),
    supabase.from('modifier_groups').select('*').eq('truck_id', truck.id),
    supabase.from('modifier_options').select('*').in('group_id',
      (await supabase.from('modifier_groups').select('id').eq('truck_id', truck.id)).data?.map(g => g.id) || []
    ).order('sort_order'),
    supabase.from('category_modifier_groups').select('*'),
    // Stage B: per-item links so the dish-picker (Part 2) + item editor reverse-view (Part 4) can
    // render current state. Scoped to THIS truck's groups (cross-truck links can't exist anyway).
    supabase.from('item_modifier_groups').select('menu_item_id, group_id, excluded_option_ids').in('group_id',
      (await supabase.from('modifier_groups').select('id').eq('truck_id', truck.id)).data?.map(g => g.id) || []
    ),
    // deals-order-1: the truck's own order (sort_order, set by dragging in Menu › Deals); created_at only breaks a tie.
    supabase.from('bundles_db').select('*').eq('truck_id', truck.id).order('sort_order').order('created_at'),
    supabase.from('discount_codes_db').select('*').eq('truck_id', truck.id),
    // From the truck's YESTERDAY (lib/event-window.ts): an overnight event that started yesterday is still upcoming
    // until it ends — `isUpcomingOrRunning` below drops every other row dated yesterday, so the list is as before.
    supabase.from('truck_events').select('*').eq('truck_id', truck.id)
      .gte('event_date', upcomingQueryFloor(evTz))   // the truck's zone (Phase 2B)
      .order('event_date'),
    // Upsell rules — folded into the initial parallel load (was a SEPARATE deferred get_upsell_rules POST
    // that fired on tab-open, so the Upsells section lagged ~2s behind the instant Custom-Extras/Deals).
    supabase.from('upsell_rules').select('*').eq('truck_id', truck.id).order('created_at', { ascending: true }),
  ])

  // Stock check: mark bundles where any slot has no available items.
  // deals-1 / deals-1b: EVERY deal is checked slot by slot against its choices (a NULL-choices slot reads its slot_N_category's
  // category), with every category and sub-category (active or not) so a deleted one is NAMED in the same warning. Read only when
  // the truck has a deal.
  const anyDeal = (bundles || []).length > 0
  // delivery-6: every dish too (deleted ones included), so a deal holding a single dish that was deleted is NAMED, like a category.
  const [{ data: allCats }, { data: allSubs }, { data: allItems }] = anyDeal
    ? await Promise.all([
        supabase.from('menu_categories').select('id, name, slug, is_active').eq('truck_id', truck.id),
        supabase.from('menu_subcategories').select('id, category_id, name, is_active').eq('truck_id', truck.id),
        supabase.from('menu_items_db').select('id, name, category_id, subcategory_id, is_active').eq('truck_id', truck.id),
      ])
    : [{ data: [] as any[] }, { data: [] as any[] }, { data: [] as any[] }]
  const stockSlots = (bundles || []).map(b => {
    const bad = dealUnavailableSlot(resolveDealSlots(b, allCats || [], allSubs || [], (allItems || []) as any[]), (items || []) as any[])
    return bad ? warningName(bad.slot) : null
  })
  // Language Phase 1d: the warning's words are `manageApi.stockWarning`, in the truck's language — read only when a
  // deal has one, so a truck with none makes no extra read.
  const stockT = stockSlots.some(Boolean) ? translatorFor(await localeForTruck(truck), 'manageApi') : null
  // deals-1b: the names of deleted categories / sub-categories a deal's choices still point at, so the editor can name them.
  const goneNamesOf = (b: any): Record<string, string> | undefined => {
    const out: Record<string, string> = {}
    for (const n of SLOT_NUMBERS) for (const c of parseChoices(b[`slot_${n}_choices`]) ?? []) {
      const cat = (allCats || []).find((x: any) => x.id === c.category_id)
      if (cat && cat.is_active === false) out[cat.id] = cat.name
      const sub = c.subcategory_id ? (allSubs || []).find((x: any) => x.id === c.subcategory_id) : null
      if (sub && sub.is_active === false) out[sub.id] = sub.name
      const it = c.item_id ? (allItems || []).find((x: any) => x.id === c.item_id) : null
      if (it && it.is_active === false) out[it.id] = it.name
    }
    return Object.keys(out).length ? out : undefined
  }
  const stockCheckedBundles = (bundles || []).map((b, i) => {
    const slot = stockSlots[i]
    const gone = goneNamesOf(b)
    return { ...b, stock_warning: slot && stockT ? stockT('stockWarning', { category: slot }) : null, ...(gone ? { deal_gone_names: gone } : {}) }
  })

  // SECURITY: never return another truck's dashboard_token (an auth credential) to the client.
  // Only id + name (non-sensitive) — and even those are unused by the operator console now that the
  // multi-truck Schedule picker is removed (single-truck console). Kept minimal for back-compat.
  const { data: operatorTrucks } = truck.operator_id
    ? await supabase
        .from('trucks')
        .select('id, name')
        .eq('operator_id', truck.operator_id)
        .eq('active', true)
        .order('name')
    : { data: [] }

  // Owner identity for the Team page owner row — the truck's ACTUAL operator (trucks.operator_id),
  // resolved to email + auth_user_id so the client renders the REAL owner and only badges "(you)"
  // when the viewer IS the owner (not just any admin viewing). Null when the truck is unclaimed.
  const { data: ownerOperator } = truck.operator_id
    ? await supabase
        .from('operators')
        .select('email, auth_user_id')
        .eq('id', truck.operator_id)
        .maybeSingle()
    : { data: null }

  // SECURITY: scope to the AUTHED operator (account-level), NOT truck.operator_id — a shared/pooled
  // operator_id must not surface another context's pending email change in this truck's console.
  // Logged-out (token-only) access ⇒ no session operator ⇒ no banner (email-change requires login).
  const { data: pendingEmailChange } = currentOperatorId
    ? await supabase
        .from('operator_email_changes')
        .select('id, new_email, requested_at, expires_at')
        .eq('operator_id', currentOperatorId)
        .is('verified_at', null)
        .gte('expires_at', new Date().toISOString())
        .order('requested_at', { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null }

  // Header logo: operator upload → Village Foodie discovery fallback (shared resolver, Section 14/27).
  // `logo_storage_path` stays raw on the truck for the Settings upload card (the operator's OWN logo);
  // `logo` is the resolved DISPLAY url the header uses, so it matches the dashboard + customer surfaces.
  const logo = await resolveTruckLogo(supabase, truck.id, truck.logo_storage_path)

  // ── 🔴 THE WHATSAPP CONNECTION VIEW (S2). REDUCED SERVER-SIDE; NO TOKEN TRAVELS. ──────────────────
  // `readWhatsAppConnection` collapses the stored ciphertext to `tokenPresent: boolean` before anything
  // leaves the server, and returns only { state, offerSignup, offerReauthorise, expiringSoon }.
  // ⚠️ IT IS DELIBERATELY NOT SPREAD INTO `truck`. `truck` is the row read with `select('*')`, and mixing
  // a derived security-relevant view into it is how a future column ends up somewhere nobody looked.
  // 🔴 FAILS TO 'not_connected' IF THE TABLE IS ABSENT — supabase/migrations/20260904_whatsapp_connections.sql
  // is applied BY HAND and may not have been run. That must not take out the Settings tab.
  const whatsappConnection = await readWhatsAppConnection(supabase, truck.id)

  // ── 🔴 THIS MONTH'S USAGE, THROUGH THE SAME FUNCTION THE WEBHOOK ENFORCES WITH ──────────────────
  // `readMonthlyUsage` owns the month boundary and the "what counts" rule. If this line computed its own
  // window, the operator could read "120 of 250" while the webhook had already gone silent — the single
  // worst thing a usage display can do.
  // ⚠️ NON-FATAL. A failed count must not take Settings down; `used: 0` with the real limit is an honest
  // "we could not read it" that still renders the row.
  let whatsappUsage: { used: number; limit: number; resetsOn: string; atLimit: boolean } | null = null
  try {
    const limit = (truck.whatsapp_monthly_reply_limit as number | null) ?? DEFAULT_MONTHLY_REPLY_LIMIT
    const u = await readMonthlyUsage({
      truckId: truck.id,
      timeZone: await truckTimeZone(truck),
      limit,
      count: async (truckId, sinceIso) => {
        const { count } = await supabase
          .from('whatsapp_logs')
          .select('*', { count: 'exact', head: true })
          .eq('truck_id', truckId)
          .not('response_sent', 'is', null)
          .gte('created_at', sinceIso)
        return count ?? 0
      },
    })
    whatsappUsage = { used: u.used, limit: u.limit, resetsOn: u.resetsOn, atLimit: u.atLimit }
  } catch (e) {
    console.warn('[manage] whatsapp usage read failed — row still renders', e instanceof Error ? e.message : e)
  }

  // ── 🔴 THE TRUCK'S OWN COUNTRY SETTINGS — every price and fee Billing, Payments, the van add-on and
  // FeatureGate quote. public.country_settings is service-role only (V12.1), so the browser never reads it:
  // it rides in this authenticated response instead. ⚠️ FATAL, UNLIKE THE USAGE READ ABOVE. A truck whose
  // settings cannot be read has no currency to show a price in, and guessing GB is the silent fallback
  // lib/country-settings.ts refuses. trucks.country has a foreign key to the table, so a missing row is
  // not a state the data can reach; a failed read fails the console loudly rather than render wrong prices.
  let countrySettings
  try {
    countrySettings = await countrySettingsForTruck(truck as { country?: string | null })
  } catch (e) {
    console.error('[manage] country settings read failed', e instanceof Error ? e.message : e)
    // ⚠️ localeForTruck reads the same settings and falls back to en-GB when they cannot be read — it never throws.
    return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'country_settings_failed'), { status: 500 })
  }

  // ── 🔴 THE PLAN CATALOGUE (plans-data-model Stage A, 19 October 2026) — public.plans / public.plan_prices, service-role
  // only, so it rides here like the country settings. Billing, the van add-on and the trial reminder read the truck's
  // plan through it (lib/plans.ts). ⚠️ FATAL like the settings: a page that guessed a plan would show the wrong one.
  let plans
  try {
    plans = localizePlans(await getPlanCatalog(), countrySettings.locale)   // languages-1: plan names in the truck's language
  } catch (e) {
    console.error('[manage] plan catalogue read failed', e instanceof Error ? e.message : e)
    return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'plans_failed'), { status: 500 })
  }

  // 🔴 THE TRUCK'S CLOCK AND HOW ITS TIMES AND DATES LOOK (Phase 2B) — one rule, lib/truck-time.ts. Same
  // fatality as the settings above: they come from the same row.
  const time = await truckTimeSettings(truck as { timezone?: string | null; country?: string | null })

  // store-badges-1 (2 November 2026): whether the truck's country has the iPad / Android app in its stores
  // (country_settings.ios_app_available / android_app_available — the cached reader the FAQ and comparison pages use). Settings'
  // "Get the app" card shows only where at least one is, each badge only where its own is. Never fatal: unread → none shown.
  const flags = await comparisonFlagsOf((truck as { country?: string | null }).country ?? countrySettings.countryCode)
  const appsAvailable = { ios: flags.iosApp, android: flags.androidApp }

  const firstVanCats = await readCategoriesForFirstVan(supabase, truck.id, (categories || []) as Array<{ id: string; prep_secs?: number | null; batch_size?: number | null; counts_toward_capacity?: boolean | null }>)

  return NextResponse.json({
    truck: { ...truck, logo, time },
    countrySettings,
    appsAvailable,
    plans,
    whatsappConnection,
    whatsappUsage,
    /* 🔴 capacity-one-source-1: AS THE FIRST VAN RESOLVES THEM, so the Items card, the Settings warning and
     * Kitchen capacity show the same numbers the van's orders use. `capacityView` says which van that is
     * and which categories another van runs differently (the Items card's one-line pointer). */
    categories: firstVanCats.categories,
    capacityView: { firstVanId: firstVanCats.firstVanId, vanCount: firstVanCats.vanCount, vansDiffer: firstVanCats.vansDiffer },
    items: items || [],
    subcategories: subcategories || [],
    modifierGroups: modifierGroups || [],
    modifierOptions: modifierOptions || [],
    categoryModGroups: categoryModGroups || [],
    itemModGroups: itemModGroups || [],
    bundles: stockCheckedBundles,
    codes: codes || [],
    // Upcoming, or an overnight event from yesterday still running (lib/event-window.ts) — the query read from yesterday.
    events: (events || []).filter(e => isUpcomingOrRunning(e, getLocalDateInTz(evTz), getNowMinsInTz(evTz))),
    upsellRules: upsellRules || [],
    userRole,
    currentUserId,
    ownerEmail: ownerOperator?.email ?? null,
    ownerAuthUserId: ownerOperator?.auth_user_id ?? null,
    operatorTrucks: operatorTrucks || [],
    pendingEmailChange: pendingEmailChange || null,
  })
}

// ── POST — all mutations ──────────────────────────────────────
/**
 * The event type id from a request body, checked against this truck's own types.
 *
 * ⚠️ RETURNS NULL FOR ANYTHING IT CANNOT CONFIRM — absent, blank, malformed, another truck's, or a
 * read failure. The event is then created as Standard, which is exactly what it would have been
 * before this feature existed, so a bad id costs the type and never the event.
 */
async function resolveRequestedTypeId(truckId: string, raw: unknown): Promise<string | null> {
  const id = typeof raw === 'string' && raw.trim() ? raw.trim() : null
  if (!id) return null
  try {
    const { data, error } = await supabase
      .from('event_types').select('id').eq('id', id).eq('truck_id', truckId).maybeSingle()
    if (error || !data) return null
    return String((data as { id: string }).id)
  } catch { return null }
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { token, action } = body
  // Language Phase 1d: a Menu, Schedule or Settings action's refusals carry a code (see MANAGE_TAB_ACTIONS).
  const tabAction = MANAGE_TAB_ACTIONS.has(action)
  if (!token) return tabAction
    ? NextResponse.json(manageErrorBody(DEFAULT_LOCALE, 'token_required'), { status: 401 })
    : NextResponse.json({ error: 'Token required' }, { status: 401 })

  const truck = await getTruck(token)
  if (!truck) return tabAction
    ? NextResponse.json(manageErrorBody(DEFAULT_LOCALE, 'invalid_token'), { status: 401 })
    : NextResponse.json({ error: 'Invalid token' }, { status: 401 })

  /** The truck's language — read once, and only when a refusal needs it, so a success makes no extra read. */
  let localeRead: Promise<AppLocale> | null = null
  const truckLocale = () => (localeRead ??= localeForTruck(truck))
  /** languages-1: a lib/private-events/write.ts refusal in the truck's language when it is one of ours (its code), else the
   *  database's own message as it came — the body's shape unchanged, en-GB exactly as before. */
  const privateWords = async (r: { error?: string; errorCode?: 'event_not_found' | 'private_unavailable' | 'private_not_private' | 'private_link_off' }) =>
    r.errorCode ? translatorFor(await truckLocale(), 'errorsManage')(r.errorCode) : r.error
  /** A refusal of ours: `{ error, …extra, code, params }` in the truck's language (lib/i18n/manage-errors.ts). */
  const refuse = async (code: ManageErrorCode, status: number, params: ManageErrorParams = {}, extra?: Record<string, unknown>) =>
    NextResponse.json(manageErrorBody(await truckLocale(), code, params, extra), { status })
  /** 🔴 THE FEATURE GATE (plan-features-config, Stage A2): override → the truck's EFFECTIVE plan's switch → allowed.
   *  Off by its plan → `feature_not_on_plan` naming the plan that has it; off by its override → `feature_switched_off`.
   *  The catalogue is read only when an action reaches a gate (lib/plan-refusal.ts). */
  const gateFeature = async (feature: Feature) => {
    const r = await featureRefusal(truck, feature, await truckLocale())
    return r ? refuse(r.code, 403, r.params) : null
  }
  /** repeat-events: a same-van clash, refused in the truck's words ("Van 1 already has an event on Tue 12 Jan from 17:00 to 20:30."),
   *  with the clashing dates for a screen that can skip them. 409, as the dashboard's overlap refusal. */
  const refuseClash = async (check: ClashCheck) => {
    const r = clashRefusal(check, await truckTimeSettings(truck as { timezone?: string | null; country?: string | null }))
    return refuse(r.code, 409, r.params, { clash_dates: clashDates(check) })
  }
  const refusePitch = async (r: PitchRefusal) => r.code === 'van_clash' && r.clash ? refuseClash(r.clash) : refuse(r.code, 400, r.params ?? {})
  /** The truck's today in its own zone (Phase 2B) — regular pitches never touch a date before it. */
  const truckToday = async () => getLocalDateInTz(await truckTimeZone(truck))
  /** An event type for a regular pitch: this truck's, not Private; null for Standard. Gated by the plan's event types. */
  const pitchTypeOf = async (raw: unknown): Promise<{ ok: true; id: string | null } | { ok: false; res: NextResponse }> => {
    const id = typeof raw === 'string' && raw.trim() ? raw.trim() : null
    if (!id) return { ok: true, id: null }
    const refused = await gateFeature('event_types' as Feature)
    if (refused) return { ok: false, res: refused }
    const { data } = await supabase.from('event_types').select('id, kind').eq('id', id).eq('truck_id', truck.id).maybeSingle()
    const row = data as { id: string; kind: string | null } | null
    if (!row || row.kind === 'private') return { ok: false, res: await refuse('pitch_invalid', 400) }
    return { ok: true, id: row.id }
  }

  // ── 🔴 DENY BY DEFAULT. Was: `let requestingUserRole = 'owner'` narrowed only on a resolved
  // session. Every write below — including the 24 staff-blocked actions — now runs behind a caller
  // this route has actually established.
  const access = await resolveTruckAccess(req, truck)
  if (!access.ok) return tabAction
    ? refuse(access.code, access.status)
    : NextResponse.json({ error: access.error }, { status: access.status })
  const requestingUserRole = access.role
  const requestingUserId = access.userId

  // ── Allergen-write gate (B) + audit identity (A) ─────────────────────────────────────
  // Allergen/dietary/card writes are owner/admin-only. Resolve operators.is_admin for the session user.
  // ⛔ THE "KNOWN-WEAK" NOTE THAT STOOD HERE IS STRUCK — token-only access no longer resolves to
  // 'owner'; resolveTruckAccess refuses it outright, so this gate is now reachable only by a caller
  // this route established. ⚠️ `auth_method` IS KEPT AND IS STILL HONEST: it now reads 'token' only for
  // the demo carve-out, which is the one path with no user id — so the audit trail continues to name
  // exactly which rows were written without an authenticated person behind them.
  let requestingIsAdmin = false
  if (requestingUserId) {
    const { data: op } = await supabase.from('operators').select('is_admin').eq('auth_user_id', requestingUserId).maybeSingle()
    requestingIsAdmin = op?.is_admin === true
  }
  const authMethod: 'token' | 'authenticated' = requestingUserId ? 'authenticated' : 'token'
  const canEditAllergens = requestingUserRole === 'owner' || requestingIsAdmin
  const actor: Actor = { actor_user_id: requestingUserId, actor_role: requestingUserRole, auth_method: authMethod }
  // Only the Menu and Settings actions reach this, so it is always coded (Language Phase 1d).
  const allergenForbidden = () => refuse('allergen_owner_only', 403)

  // Staff gate for all write actions except update_member (staff can edit themselves)
  const staffBlockedActions = [
    'upsert_event', 'upsert_item', 'upsert_category', 'delete_item', 'delete_category', 'bulk_delete_items',
    'upsert_subcategory', 'delete_subcategory',
    'update_truck', 'update_settings', 'update_trade_area', 'add_van', 'rename_van', 'delete_van',
    'invite_team_member', 'remove_team_member', 'upsert_bundle', 'delete_bundle',
    'upsert_modifier_group', 'delete_modifier_group', 'upsert_modifier_option', 'delete_modifier_option',
    'set_item_modifier_group', 'set_item_modifier_groups_bulk', 'set_item_group_excluded_options', 'set_item_preorder_bulk',
    'upsert_upsell_rule', 'delete_upsell_rule',
    // Website-embed Stage 2. Both put a truck's schedule on a public page or send mail on the
    // truck's behalf; neither is a service-time action, so they sit with the other owner/manager
    // writes. `get_embed_status` is a READ and is deliberately absent — see the wizard's own note.
    'save_embed_setup',
    // Custom domain (Stage 5). `domain_provision` attaches a domain to the hosting project — a side
    // effect OUTSIDE this database — and `domain_send_instructions` sends mail on the truck's behalf.
    // `domain_preflight` and `domain_status` are reads and are deliberately absent.
    'domain_provision', 'domain_send_instructions', 'domain_confirm', 'domain_turn_off',
    // Schedule › Places. ⚠️ `sg_places` IS A WRITE DESPITE READING LIKE A READ — opening the pane
    // seeds a place row per pitch in the schedule, so it belongs on this list with the rest. The
    // Schedule tab is owner/manager, so staff never reach it; this is the half a request cannot skip.
    // ⚠️ UNCHANGED BY THE PLAN-GATE REMOVAL: dropping the plan gate widens WHICH PLANS may use this,
    // never WHICH ROLES. Staff are still refused.
    'sg_places', 'sg_upsert_place', 'sg_merge_place',
    // demo-claim-2: closing the carried-over menu's review is an owner/manager decision.
    'set_menu_review',
    // reviews-1: switching review emails on (mail to customers on the truck's behalf) and the paid Google search behind it.
    'update_review_settings', 'find_google_business',
    // loyalty-2: the stamp card's terms are an owner/manager decision.
    'update_loyalty_settings',
    // accounting-1: the accounting connection, and the import files (downloading one closes the days in it).
    'update_accounting_settings', 'accounting_create_accounts', 'accounting_send_now', 'accounting_disconnect', 'get_accounting_file', 'get_accounting_settings',
    // reports-layout-1: Reports is an owner / manager tab — its Forecasts and Accounting reads are too.
    'get_forecast_review', 'get_accounting_history',
    // reports-one-1: the Accounting panel's "Your accountant uses".
    'set_accountant_software',
    // reports-one-2: the apps' Sales summary PDF (Reports is an owner / manager tab).
    'summary_pdf_link',
  ]
  if (staffBlockedActions.includes(action) && requestingUserRole === 'staff') {
    // languages-1: the plain body's sentence in the truck's language too (en-GB exactly as before; the body's shape unchanged).
    return tabAction
      ? refuse('insufficient_permissions', 403)
      : NextResponse.json({ error: translatorFor(await truckLocale(), 'errorsManage')('insufficient_permissions') }, { status: 403 })
  }

  // ── 🔴 THE FOUR CUSTOM-DOMAIN ACTIONS REFUSE A DEMO IDENTITY. ───────────────────────────────────
  // resolveTruckAccess short-circuits to `role: 'owner', userId: null` for any truck whose id starts
  // `demo-`, and a demo truck's dashboard_token is minted by a PUBLIC endpoint and handed to an
  // ANONYMOUS visitor (app/api/demo, 5/hour/IP). That carve-out is load-bearing — the whole demo
  // depends on it — so it is NOT touched. Instead the four actions that must never run without a real
  // person behind them opt OUT of it, HERE, keyed on the action name.
  //
  // 🔴 THE REFUSAL IS AT THE ACTION, NOT AT THE IDENTITY LAYER, AND THE DIFFERENCE IS THE WHOLE POINT.
  // Narrowing resolveTruckAccess would change access for every one of the ~60 actions on this route and
  // for GET as well — a live-surface decision. This list changes access for exactly four.
  //
  // ⚠️ WHY EACH ONE IS ON THE LIST, since "all four for symmetry" would be the wrong reason:
  //   domain_preflight          — drives 3-5 outbound lookups on a caller-named host.
  //   domain_provision          — attaches a domain to the hosting PROJECT: a side effect outside this
  //                               database, and a demo plan passes the feature check.
  //   domain_send_instructions  — sends mail to a caller-supplied address on a shared allowance.
  //   domain_status / _confirm  — read and write only this truck's own row and are harmless on their
  //                               own, but a demo identity has no business in this flow at all, and a
  //                               partial list invites "why is that one different" later.
  //
  // ⚠️ DEFENCE IN DEPTH, NOT THE ONLY GUARD. app/dashboard/[token]/page.tsx:4485 already gates the
  // setup card on `!isDemo`, so no demo dashboard renders it. This closes the API, which is what the
  // audit found reachable.
  // ⚠️ `via` is the ONLY correct test. `!requestingUserId` is true for the same callers today, but it
  // describes a symptom; `via === 'demo'` names the branch that granted access.
  const demoBlockedActions = [
    'domain_preflight', 'domain_status', 'domain_check', 'domain_provision', 'domain_confirm', 'domain_send_instructions', 'domain_turn_off',
    // reviews-1: a paid Google Places search, and settings that send mail to customers — never from a demo identity.
    'update_review_settings', 'find_google_business',
    // loyalty-2: never set up a stamp card from a demo identity.
    'update_loyalty_settings',
    // accounting-1: never connect, send or close days from a demo identity.
    'update_accounting_settings', 'accounting_create_accounts', 'accounting_send_now', 'accounting_disconnect', 'get_accounting_file',
    'set_accountant_software',   // reports-one-1
    'summary_pdf_link',          // reports-one-2: no file is stored for a demo identity
  ]
  if (demoBlockedActions.includes(action) && access.via === 'demo') {
    return refuse('demo_not_available', 403)   // Language Phase 1d Part 2: a code, in the truck's language
  }
  // ── 🔴 demo-kitchen-2 (7 December 2026): THE DEMO ALLOWLIST ─────────────────────────────────────────────────────────────
  // A demo's dashboard token now reaches the visitor's browser (the walkthrough mounts the real kitchen screen), so on a
  // `demo-` truck reached by anyone but a signed-in admin, ONLY the actions the demo dashboard itself sends are allowed —
  // everything else (team invites, settings, menu and schedule edits, WhatsApp, private events…) is refused. Checked
  // against app/(app)/dashboard/[token]/page.tsx on 7 Dec: menu_review_state (the setup review check), get_vans,
  // update_van_settings and upsert_van_category (the van's service settings), private_link (the private-event panel).
  // The walkthrough and the demo kitchen screen send none. An admin keeps every action (outreach menus, previews); the
  // domain block above still applies to everyone. Operator trucks never reach this (`via` is 'demo' only for `demo-` ids).
  if (access.via === 'demo' && !DEMO_VISITOR_ACTIONS.has(action) && await isDemoVisitor(req, truck.id)) {
    return refuse('demo_not_available', 403)
  }

  // ── demo-claim-2: THE CARRIED-OVER MENU'S REVIEW, FROM SAVED STATE ───────────────────────────────────────────
  // The review of a menu carried over from a demo (lib/demo-menu-carry.ts) is driven by demo_sessions.menu_review_status,
  // NOT by ?import=demo or a browser tab — so it is read HERE, through the one route both the web (cookie) and the native
  // app (Bearer) already authenticate, by the truck the caller is in. Staff are never handed a setup review.
  if (action === 'menu_review_state') {
    if (requestingUserRole === 'staff' || access.via === 'demo') return NextResponse.json({ state: 'none' })
    return NextResponse.json(await readMenuReview(supabase, truck.id))
  }
  if (action === 'set_menu_review') {
    const status = body.state === 'reviewed' ? 'reviewed' : body.state === 'dismissed' ? 'dismissed' : null
    if (!status || access.via === 'demo') return NextResponse.json({ ok: false, error: 'bad_request' }, { status: 400 })
    return NextResponse.json({ ok: true, changed: await closeMenuReview(supabase, truck.id, status) })
  }

  // ── CATEGORY CRUD ─────────────────────────────────────────
  if (action === 'upsert_category') {
    const { id, name, prep_secs, batch_size, allow_notes, default_stock, sort_order, counts_toward_capacity } = body
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    if (id) {
      /* 🔴 capacity-one-source-1: PREP / ITEMS PER BATCH / COUNTS ARE NOT WRITTEN HERE ANY MORE. They go
       * through the one writer (lib/category-capacity-write.ts): the first van's row, its followers, and
       * the mirror into menu_categories. Only the menu fields (name, notes, stock, order) are written by
       * this update. A truck with no van has its values written to menu_categories by the same writer. */
      const { data, error } = await supabase.from('menu_categories')
        .update({ name, slug, allow_notes: !!allow_notes, default_stock: default_stock ?? null, ...(sort_order !== undefined ? { sort_order } : {}) })
        .eq('id', id).eq('truck_id', truck.id).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      if (hasCapacityFields(body)) {
        const w = await writeCategoryCapacityForTruck(supabase, truck.id, id, capacityPatchOf({ prep_secs, batch_size, counts_toward_capacity }))
        if (!w.ok) return await refuse(w.code, w.status)
        return NextResponse.json({ category: { ...data, ...w.row }, fannedTo: w.fannedTo })
      }
      return NextResponse.json({ category: data })
    } else {
      const maxOrder = await supabase.from('menu_categories').select('sort_order').eq('truck_id', truck.id).order('sort_order', { ascending: false }).limit(1)
      const nextOrder = ((maxOrder.data?.[0]?.sort_order || 0) + 1)
      const { data, error } = await supabase.from('menu_categories')
        .insert({ truck_id: truck.id, name, slug, prep_secs: prep_secs ?? 0, batch_size: batch_size ?? 999, allow_notes: !!allow_notes, default_stock: default_stock ?? null, sort_order: sort_order ?? nextOrder, counts_toward_capacity: !!counts_toward_capacity })
        .select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ category: data })
    }
  }

  if (action === 'delete_category') {
    const { id } = body
    await supabase.from('menu_categories').update({ is_active: false }).eq('id', id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  // ── SUB-CATEGORY CRUD (display-only labels; NO capacity/stock/prep) ──────────
  if (action === 'upsert_subcategory') {
    const { id, category_id, name } = body
    const trimmed = (typeof name === 'string' ? name.trim() : '')
    if (!trimmed) return await refuse('name_required', 400)

    // Edit existing by id
    if (id) {
      const { data, error } = await supabase.from('menu_subcategories')
        .update({ name: trimmed }).eq('id', id).eq('truck_id', truck.id).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ subcategory: data })
    }

    if (!category_id) return await refuse('category_required', 400)

    // Dedupe IN-APP (no DB unique): case-insensitive name match within this category+truck.
    // ACTIVE same-name → return it (no dup). SOFT-DELETED same-name → reactivate-and-reuse (mirrors
    // the commit-menu fix — avoids a swallowed collision / orphaned re-add).
    const { data: sameName, error: lookupErr } = await supabase.from('menu_subcategories')
      .select('id, category_id, name, sort_order, is_active')
      .eq('truck_id', truck.id).eq('category_id', category_id).ilike('name', trimmed)
    if (lookupErr) return NextResponse.json({ error: lookupErr.message }, { status: 400 })

    const existing = (sameName || []).find(s => (s.name || '').trim().toLowerCase() === trimmed.toLowerCase())
    if (existing && existing.is_active) {
      return NextResponse.json({ subcategory: existing })
    }
    if (existing && !existing.is_active) {
      const { data, error } = await supabase.from('menu_subcategories')
        .update({ is_active: true, name: trimmed }).eq('id', existing.id).eq('truck_id', truck.id).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ subcategory: data })
    }

    // No same-name row → insert with next sort_order for this category
    const maxOrder = await supabase.from('menu_subcategories')
      .select('sort_order').eq('truck_id', truck.id).eq('category_id', category_id).eq('is_active', true)
      .order('sort_order', { ascending: false }).limit(1)
    const nextOrder = ((maxOrder.data?.[0]?.sort_order || 0) + 1)
    const { data, error } = await supabase.from('menu_subcategories')
      .insert({ truck_id: truck.id, category_id, name: trimmed, sort_order: nextOrder, is_active: true })
      .select().single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ subcategory: data })
  }

  if (action === 'delete_subcategory') {
    const { id } = body
    // EMPTY-GUARD: refuse to delete a sub-category that still has active items.
    const { count } = await supabase.from('menu_items_db')
      .select('id', { count: 'exact', head: true })
      .eq('truck_id', truck.id).eq('subcategory_id', id).eq('is_active', true)
    if ((count ?? 0) > 0) {
      // Soft guard — 200 so the client reads { error:'not_empty', count } directly (api() throws on non-2xx).
      return NextResponse.json({ ok: false, error: 'not_empty', count: count ?? 0 })
    }
    await supabase.from('menu_subcategories').update({ is_active: false }).eq('id', id).eq('truck_id', truck.id)
    return NextResponse.json({ ok: true })
  }

  if (action === 'update_subcategory_order') {
    const { id, sort_order } = body
    await supabase.from('menu_subcategories').update({ sort_order }).eq('id', id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  if (action === 'bulk_delete_items') {
    const { category_id } = body
    // loyalty-rewards-1: no loyalty block any more — an earned reward never stops working (nothing it covers left → money off, up to the
    // highest price copied when it was earned), so a dish can always be deleted.
    await supabase
      .from('menu_items_db')
      .update({ is_active: false })
      .eq('category_id', category_id)
      .eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  if (action === 'save_slot_capacity') {
    const { eventDate, startTime, endTime, maxOrdersPerSlot } = body
    if (!maxOrdersPerSlot) {
      await supabase.from('slot_capacity').delete().eq('truck_id', truck.id).eq('event_date', eventDate)
      return NextResponse.json({ ok: true })
    }
    const slots = generateSlots(startTime, endTime, 5)
    const rows = slots.map((slot: string) => ({
      truck_id: truck.id,
      event_date: eventDate,
      slot,
      max_orders: maxOrdersPerSlot,
    }))
    await supabase.from('slot_capacity').upsert(rows, { onConflict: 'truck_id,event_date,slot' })
    return NextResponse.json({ ok: true })
  }

  // ── ITEM CRUD ─────────────────────────────────────────────
  if (action === 'upsert_item') {
    const { id, name, description, price, category_id, subcategory_id, is_available, stock_count, default_stock, sort_order, image_path, allergens, dietary_info, spiciness, auto_accept, preorder_enabled, allergens_verified, _allergenSource } = body
    // Card→dish matcher writes tag the audit as 'card_match' (vs a manual 'edit'). Optional; manual edits omit.
    const allergenChangeType = _allergenSource === 'card' ? ('card_match' as const) : undefined
    // Managed sub-category reference (nullable; null = ungrouped). The legacy text `subcategory`
    // column is the rollback source — no longer WRITTEN here (we write only subcategory_id now).
    const subcatId = (typeof subcategory_id === 'string' && subcategory_id) ? subcategory_id : null
    // PRE-ORDER (V7.8 global-config): per-item stores ONLY `preorder_enabled` (inclusion). The
    // deadline type/value/action live ONCE on the truck row (trucks.preorder_*), read by both effects
    // — never written per-item (single-source). The per-item type/value/action columns remain in the
    // DB but inert (never written/read). enabled `?? null` only when present (partial saves untouched).
    const preorderCols = preorder_enabled === undefined ? {} : { preorder_enabled: preorder_enabled ?? null }
    // §69: only write allergens_verified when present (partial saves untouched). Editing allergens in
    // the modal passes true → clears the "allergens not set" flag.
    const verifiedCol = allergens_verified === undefined ? {} : { allergens_verified: allergens_verified === true }
    if (id) {
      // (A)+(B): diff allergen fields against the stored row → gate non-owner/admin when they CHANGE
      // (a manager editing only price/stock sends unchanged allergens → no diff → allowed), then log.
      const { data: prevItem } = await supabase.from('menu_items_db').select('allergens, dietary_info, allergens_verified').eq('id', id).eq('truck_id', truck.id).single()
      const auditRows = diffItemAllergens({ truckId: truck.id, itemId: id, actor, prev: prevItem, next: { allergens, dietary_info, allergens_verified }, changeTypeOverride: allergenChangeType })
      if (auditRows.length && !canEditAllergens) return allergenForbidden()
      const { data, error } = await supabase.from('menu_items_db')
        .update({ name, description, price, category_id, subcategory_id: subcatId, is_available, stock_count, default_stock: default_stock ?? null, sort_order, image_path, allergens, dietary_info, spiciness: spiciness ?? null, auto_accept: auto_accept ?? true, ...preorderCols, ...verifiedCol, updated_at: new Date().toISOString() })
        .eq('id', id).eq('truck_id', truck.id).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      await logAllergenChanges(supabase, auditRows)
      return NextResponse.json({ item: data })
    } else {
      // New item: gate only when it's created WITH allergen data (empty = a plain item managers can add).
      const auditRows = diffItemAllergens({ truckId: truck.id, itemId: null, actor, prev: null, next: { allergens, dietary_info, allergens_verified } })
      if (auditRows.length && !canEditAllergens) return allergenForbidden()
      const maxOrder = await supabase.from('menu_items_db').select('sort_order').eq('truck_id', truck.id).eq('category_id', category_id).order('sort_order', { ascending: false }).limit(1)
      const nextOrder = ((maxOrder.data?.[0]?.sort_order || 0) + 1)
      const { data, error } = await supabase.from('menu_items_db')
        .insert({ truck_id: truck.id, name, description, price, category_id, subcategory_id: subcatId, is_available: is_available ?? true, stock_count: stock_count ?? null, default_stock: default_stock ?? null, sort_order: sort_order ?? nextOrder, image_path, allergens: allergens ?? [], allergens_verified: allergens_verified ?? true, dietary_info: dietary_info ?? [], spiciness: spiciness ?? null, auto_accept: auto_accept ?? true, ...preorderCols })
        .select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      await logAllergenChanges(supabase, auditRows.map(r => ({ ...r, item_id: data.id })))
      return NextResponse.json({ item: data })
    }
  }

  if (action === 'delete_item') {
    const { id } = body
    // loyalty-rewards-1: the loyalty-2 "customers have this as a reward" block is gone — the reward gives money off instead (see above).
    await supabase.from('menu_items_db').update({ is_active: false }).eq('id', id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  if (action === 'toggle_item') {
    const { id, is_available } = body
    await supabase.from('menu_items_db').update({ is_available, updated_at: new Date().toISOString() }).eq('id', id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  // ── MODIFIER GROUP CRUD ───────────────────────────────────
  if (action === 'upsert_modifier_group') {
    const { id, name, is_required, min_choices, max_choices } = body
    if (id) {
      const { data } = await supabase.from('modifier_groups').update({ name, is_required, min_choices, max_choices }).eq('id', id).eq('truck_id', truck.id).select().single()
      return NextResponse.json({ group: data })
    } else {
      const { data, error } = await supabase.from('modifier_groups').insert({ truck_id: truck.id, name, is_required: is_required || false, min_choices: min_choices || 0, max_choices: max_choices || 99 }).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ group: data })
    }
  }

  // ── UPSELL RULES ──────────────────────────────────────────────────────────
  if (action === 'upsert_upsell_rule') {
    const { id, trigger_category, suggest_category, max_suggestions, show_at_checkout } = body
    if (!trigger_category || !suggest_category) {
      return await refuse('upsell_categories_required', 400)
    }
    if (id) {
      const { data, error } = await supabase
        .from('upsell_rules')
        .update({ trigger_category, suggest_category, max_suggestions: max_suggestions ?? 3, show_at_checkout: show_at_checkout ?? false })
        .eq('id', id).eq('truck_id', truck.id).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ rule: data })
    } else {
      const { data, error } = await supabase
        .from('upsell_rules')
        .insert({ truck_id: truck.id, trigger_category, suggest_category, max_suggestions: max_suggestions ?? 3, show_at_checkout: show_at_checkout ?? false })
        .select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ rule: data })
    }
  }

  if (action === 'delete_upsell_rule') {
    await supabase.from('upsell_rules').delete().eq('id', body.id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  if (action === 'get_upsell_rules') {
    const { data } = await supabase.from('upsell_rules').select('*').eq('truck_id', truck.id).order('created_at', { ascending: true })
    return NextResponse.json({ rules: data || [] })
  }

  if (action === 'delete_modifier_group') {
    await supabase.from('modifier_groups').delete().eq('id', body.id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  if (action === 'upsert_modifier_option') {
    const { id, group_id, name, price_adjustment, type, sort_order, allergens, dietary_info, available, stock_count } = body
    // (A)+(B): option allergens/dietary (modifier_options has NO allergens_verified column). Gate
    // non-owner/admin on a CHANGE; log per changed field (item_id null — these aren't menu items).
    const optAllergenRows = (prevA: string[], prevD: string[]): any[] => {
      const rows: any[] = []
      if (!arrEq(allergens ?? [], prevA)) rows.push({ ...actor, truck_id: truck.id, item_id: null, change_type: 'edit', field: 'allergens', old_value: tagJson(prevA), new_value: tagJson(allergens ?? []) })
      if (!arrEq(dietary_info ?? [], prevD)) rows.push({ ...actor, truck_id: truck.id, item_id: null, change_type: 'edit', field: 'dietary', old_value: tagJson(prevD), new_value: tagJson(dietary_info ?? []) })
      return rows
    }
    if (id) {
      // TRUCK-OWNERSHIP GATE (mirrors set_item_group_excluded_options :525): modifier_options has no
      // truck_id — ownership is via group_id → modifier_groups.truck_id. Fetch the EXISTING option's
      // group and verify it belongs to THIS truck before writing. A foreign option id → not found for
      // this truck → 403, no write. (Closes the cross-truck allergen-write gap from the scoping audit.)
      const { data: prevOpt } = await supabase.from('modifier_options').select('group_id, allergens, dietary_info').eq('id', id).single()
      const { data: ownGrp } = prevOpt?.group_id
        ? await supabase.from('modifier_groups').select('id').eq('id', prevOpt.group_id).eq('truck_id', truck.id).maybeSingle()
        : { data: null }
      if (!ownGrp) return await refuse('option_not_for_truck', 403)
      const rows = optAllergenRows(prevOpt?.allergens ?? [], prevOpt?.dietary_info ?? [])
      if (rows.length && !canEditAllergens) return allergenForbidden()
      const { data } = await supabase.from('modifier_options').update({ name, price_adjustment, type, sort_order, allergens: allergens ?? [], dietary_info: dietary_info ?? [], available: available ?? true, stock_count: stock_count ?? null }).eq('id', id).select().single()
      await logAllergenChanges(supabase, rows)
      return NextResponse.json({ option: data })
    } else {
      // Verify the SUPPLIED group_id belongs to this truck before inserting (same gate as above).
      const { data: ownGrp } = await supabase.from('modifier_groups').select('id').eq('id', group_id).eq('truck_id', truck.id).maybeSingle()
      if (!ownGrp) return await refuse('group_not_for_truck', 403)
      const rows = optAllergenRows([], [])
      if (rows.length && !canEditAllergens) return allergenForbidden()
      const { data, error } = await supabase.from('modifier_options').insert({ group_id, name, price_adjustment: price_adjustment || 0, type: type || 'add', sort_order: sort_order || 0, allergens: allergens ?? [], dietary_info: dietary_info ?? [], available: available ?? true, stock_count: stock_count ?? null }).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      await logAllergenChanges(supabase, rows)
      return NextResponse.json({ option: data })
    }
  }

  if (action === 'delete_modifier_option') {
    // TRUCK-OWNERSHIP GATE (mirrors upsert_modifier_option + set_item_group_excluded_options :537):
    // modifier_options has no truck_id — resolve the option's group → verify it's THIS truck's before
    // deleting. A foreign option id → not found for this truck → 403, no delete.
    const { data: opt } = await supabase.from('modifier_options').select('group_id').eq('id', body.id).single()
    const { data: ownGrp } = opt?.group_id
      ? await supabase.from('modifier_groups').select('id').eq('id', opt.group_id).eq('truck_id', truck.id).maybeSingle()
      : { data: null }
    if (!ownGrp) return await refuse('option_not_for_truck', 403)
    await supabase.from('modifier_options').delete().eq('id', body.id)
    return NextResponse.json({ success: true })
  }

  if (action === 'assign_modifier_to_category') {
    const { category_id, group_id } = body
    await supabase.from('category_modifier_groups').upsert({ category_id, group_id })
    return NextResponse.json({ success: true })
  }

  if (action === 'unassign_modifier_from_category') {
    const { category_id, group_id } = body
    await supabase.from('category_modifier_groups').delete().eq('category_id', category_id).eq('group_id', group_id)
    return NextResponse.json({ success: true })
  }

  // ── PER-ITEM modifier-group links (Stage B) ───────────────────────────────
  // item_modifier_groups(menu_item_id, group_id) is the SOLE resolution source. Both writes are
  // token-scoped: the group AND every item must belong to THIS truck or the write is rejected
  // (no cross-truck link writes).
  if (action === 'set_item_modifier_group') {
    const { group_id, menu_item_id, attached } = body
    // Verify the group belongs to this truck.
    const { data: grp } = await supabase.from('modifier_groups').select('id').eq('id', group_id).eq('truck_id', truck.id).maybeSingle()
    if (!grp) return await refuse('group_not_for_truck', 403)
    // Verify the item belongs to this truck.
    const { data: itm } = await supabase.from('menu_items_db').select('id').eq('id', menu_item_id).eq('truck_id', truck.id).maybeSingle()
    if (!itm) return await refuse('item_not_for_truck', 403)
    if (attached) {
      await supabase.from('item_modifier_groups').upsert({ menu_item_id, group_id }, { onConflict: 'menu_item_id,group_id', ignoreDuplicates: true })
    } else {
      await supabase.from('item_modifier_groups').delete().eq('menu_item_id', menu_item_id).eq('group_id', group_id)
    }
    return NextResponse.json({ success: true })
  }

  if (action === 'set_item_modifier_groups_bulk') {
    const { group_id, menu_item_ids, attached } = body as { group_id: string; menu_item_ids: string[]; attached: boolean }
    const { data: grp } = await supabase.from('modifier_groups').select('id').eq('id', group_id).eq('truck_id', truck.id).maybeSingle()
    if (!grp) return await refuse('group_not_for_truck', 403)
    // Restrict to items that genuinely belong to this truck (filters out any spoofed ids).
    const { data: ownItems } = await supabase.from('menu_items_db').select('id').eq('truck_id', truck.id).in('id', menu_item_ids || [])
    const validIds = (ownItems || []).map(i => i.id)
    if (validIds.length === 0) return NextResponse.json({ success: true })
    if (attached) {
      await supabase.from('item_modifier_groups').upsert(validIds.map(menu_item_id => ({ menu_item_id, group_id })), { onConflict: 'menu_item_id,group_id', ignoreDuplicates: true })
    } else {
      await supabase.from('item_modifier_groups').delete().eq('group_id', group_id).in('menu_item_id', validIds)
    }
    return NextResponse.json({ success: true })
  }

  // ── Per-DISH option exclusions (model C, phase 1 persistence) ──────────────
  // Sets item_modifier_groups.excluded_option_ids for ONE (menu_item_id, group_id) link — the options
  // this dish does NOT offer from the shared group. Default '{}' = all offered. Token-scoped like the
  // link writes above: group AND item must belong to THIS truck, and the ids are filtered to options
  // that actually belong to the group (drops spoofed/stale ids → clean data). The phase-2 matrix UI
  // calls this. Upsert so it also creates the link if missing (excluding implies the dish has the group).
  if (action === 'set_item_group_excluded_options') {
    const { group_id, menu_item_id, excluded_option_ids } = body as { group_id: string; menu_item_id: string; excluded_option_ids: string[] }
    const { data: grp } = await supabase.from('modifier_groups').select('id').eq('id', group_id).eq('truck_id', truck.id).maybeSingle()
    if (!grp) return await refuse('group_not_for_truck', 403)
    const { data: itm } = await supabase.from('menu_items_db').select('id').eq('id', menu_item_id).eq('truck_id', truck.id).maybeSingle()
    if (!itm) return await refuse('item_not_for_truck', 403)
    const { data: groupOpts } = await supabase.from('modifier_options').select('id').eq('group_id', group_id)
    const validOptIds = new Set((groupOpts || []).map(o => o.id))
    const cleaned = Array.from(new Set((excluded_option_ids || []).filter(id => validOptIds.has(id))))
    const { error } = await supabase.from('item_modifier_groups').upsert({ menu_item_id, group_id, excluded_option_ids: cleaned }, { onConflict: 'menu_item_id,group_id' })
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ success: true })
  }

  // PRE-ORDER (Stage 5): bulk-apply ONE pre-order config to several items (or clear, when clear=true
  // sets all 4 to null). Mirrors set_item_modifier_groups_bulk: truck-ownership filter on the ids,
  // then a single bulk UPDATE of the 4 menu_items_db columns. Writes only those 4 columns.
  if (action === 'set_item_preorder_bulk') {
    // Server-side plan gate (defense-in-depth): pre-orders is Pro (advance_preordering). The READ
    // effects (menu sold-out / submit force-pending) already gate, so off-plan config is inert — but
    // reject the dedicated bulk WRITE at the source too. (Per-row edits use a 1-element bulk → same gate.)
    const featureOff = await gateFeature('advance_preordering')
    if (featureOff) return featureOff
    // SINGLE-SOURCE (V7.8 global-config): this action sets ONLY the per-item inclusion flag
    // (preorder_enabled). The deadline type/value/action live ONCE on the truck row (update_truck) and
    // are read by both effects — never written per-item. clear:true (or enabled false) = excluded.
    const { menu_item_ids, clear, preorder_enabled } =
      body as { menu_item_ids: string[]; clear?: boolean; preorder_enabled?: boolean | null }
    const { data: ownItems } = await supabase.from('menu_items_db').select('id').eq('truck_id', truck.id).in('id', menu_item_ids || [])
    const validIds = (ownItems || []).map(i => i.id)
    if (validIds.length === 0) return NextResponse.json({ success: true })
    const patch = clear ? { preorder_enabled: null } : { preorder_enabled: preorder_enabled ?? null }
    const { error } = await supabase.from('menu_items_db').update(patch).eq('truck_id', truck.id).in('id', validIds)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ success: true, count: validIds.length })
  }

  if (action === 'update_category_order') {
    const { id, sort_order } = body
    await supabase.from('menu_categories').update({ sort_order }).eq('id', id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  // menu-order-1 (16 December 2026): a dish's place inside its group (its category, or its sub-category where the category has
  // them) — Manage › Menu › Items sends one per dish of that group (1, 2, 3, …) after a drag, exactly as the category list does.
  // Only sort_order is written (upsert_item would rewrite every field); the truck_id filter keeps it to this truck's own dishes.
  if (action === 'update_item_order') {
    const { id, sort_order } = body
    if (typeof id !== 'string' || !Number.isInteger(sort_order) || sort_order < 0 || sort_order > 100000) {
      return NextResponse.json({ error: 'invalid' }, { status: 400 })
    }
    const { data, error } = await supabase.from('menu_items_db').update({ sort_order }).eq('id', id).eq('truck_id', truck.id).select('id')
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    if (!data?.length) return NextResponse.json({ error: 'not_found' }, { status: 404 })
    return NextResponse.json({ success: true })
  }

  // deals-order-1 (13 November 2026): a formule's place in the truck's list — the category list's update_category_order, for
  // bundles_db. Manage › Menu › Deals sends one per formule (1, 2, 3, …) after a drag, exactly as the category list does.
  if (action === 'update_bundle_order') {
    const { id, sort_order } = body
    const { error } = await supabase.from('bundles_db').update({ sort_order }).eq('id', id).eq('truck_id', truck.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ success: true })
  }

  // ── BUNDLE CRUD ───────────────────────────────────────────
  if (action === 'upsert_bundle') {
    const { id, stock_warning, ...fields } = body
    delete fields.token; delete fields.action
    /* deals-1 / deals-1b: SLOT QUANTITIES AND CHOICES. This editor always sends them (one code path for every deal), and all six
     * slots are rebuilt here: choices kept only if they name THIS truck's live category (and, for a sub-category, one of that
     * category's) — or a deleted one THIS deal already holds (Dominic, 16 Dec 2026: a deleted choice hides the deal until the slot
     * is changed; saving the deal's name or price must not quietly change its slots) — the quantity clamped to 1–20, and
     * slot_N_category set to the first choice's category slug, what the deployed code reads. An empty slot is "Not used" (all three
     * cleared). A client that sends no choices (a page loaded before this code) writes slot_N_category only; the stored choices
     * stay and lib/deal-slots-resolve.ts reads a re-pointed slot from slot_N_category. */
    delete fields.deal_slots
    delete fields.deal_gone_names
    if (SLOT_NUMBERS.some(n => Array.isArray(fields[`slot_${n}_choices`]))) {
      const [{ data: allCatRows }, { data: allSubRows }, { data: current }, { data: allItemRows }] = await Promise.all([
        supabase.from('menu_categories').select('id, name, slug, is_active').eq('truck_id', truck.id),
        supabase.from('menu_subcategories').select('id, category_id, is_active').eq('truck_id', truck.id),
        id ? supabase.from('bundles_db').select('*').eq('id', id).eq('truck_id', truck.id).maybeSingle() : Promise.resolve({ data: null }),
        // delivery-6: a single-dish choice must name one of THIS truck's dishes (a deleted one only if this deal already holds it).
        supabase.from('menu_items_db').select('id, category_id, subcategory_id, is_active').eq('truck_id', truck.id),
      ])
      const choiceKey = (c: { category_id: string; subcategory_id?: string | null; item_id?: string | null }) =>
        c.item_id ? `item:${c.item_id}` : `${c.category_id}/${c.subcategory_id ?? ''}`
      const held = new Set<string>()
      for (const n of SLOT_NUMBERS) for (const c of parseChoices((current as any)?.[`slot_${n}_choices`]) ?? []) held.add(choiceKey(c))
      for (const n of SLOT_NUMBERS) {
        const seen = new Set<string>()
        const choices = (parseChoices(fields[`slot_${n}_choices`]) ?? []).map(c => {
          // A dish's category and sub-category are taken from the dish itself, never from the request.
          if (!c.item_id) return c
          const it = (allItemRows || []).find(x => x.id === c.item_id)
          if (!it || !it.category_id) return null
          return it.subcategory_id ? { category_id: it.category_id, subcategory_id: it.subcategory_id, item_id: it.id } : { category_id: it.category_id, item_id: it.id }
        }).filter((c): c is NonNullable<typeof c> => !!c).filter(c => {
          const key = choiceKey(c)
          const cat = (allCatRows || []).find(x => x.id === c.category_id)
          if (!cat) return false
          const sub = c.subcategory_id ? (allSubRows || []).find(x => x.id === c.subcategory_id && x.category_id === c.category_id) : null
          if (c.subcategory_id && !sub) return false
          const dish = c.item_id ? (allItemRows || []).find(x => x.id === c.item_id) : null
          // A dish choice is live while the dish and its category are (as lib/deal-slots-resolve.ts reads it); its sub-category is only where it sat.
          const live = cat.is_active !== false && (c.item_id ? !!dish && dish.is_active !== false : (!sub || sub.is_active !== false))
          if (!live && !held.has(key)) return false
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })
        // A whole category already covers its sub-categories and dishes, and a sub-category its dishes: ticked beside it they add nothing.
        const whole = new Set(choices.filter(c => !c.subcategory_id && !c.item_id).map(c => c.category_id))
        const wholeSub = new Set(choices.filter(c => c.subcategory_id && !c.item_id).map(c => c.subcategory_id))
        const kept = choices.filter(c => c.item_id
          ? !whole.has(c.category_id) && !(c.subcategory_id && wholeSub.has(c.subcategory_id))
          : !c.subcategory_id || !whole.has(c.category_id))
        if (kept.length === 0) {
          fields[`slot_${n}_choices`] = null; fields[`slot_${n}_qty`] = 1; fields[`slot_${n}_category`] = null
        } else {
          fields[`slot_${n}_choices`] = kept
          fields[`slot_${n}_qty`] = clampQty(fields[`slot_${n}_qty`])
          { const c0 = (allCatRows || []).find(x => x.id === kept[0].category_id); fields[`slot_${n}_category`] = c0?.slug || c0?.name || null }
        }
      }
    } else {
      for (const n of SLOT_NUMBERS) { delete fields[`slot_${n}_choices`]; delete fields[`slot_${n}_qty`] }
    }
    // deals-order-1: a NEW formule goes to the BOTTOM of the truck's list (its highest sort_order + 1). An edit keeps its place:
    // the place is never taken from the editor's body, only from a drag (update_bundle_order).
    delete fields.sort_order
    if (!id) {
      const { data: last } = await supabase.from('bundles_db').select('sort_order').eq('truck_id', truck.id)
        .order('sort_order', { ascending: false, nullsFirst: false }).limit(1).maybeSingle()
      fields.sort_order = ((last?.sort_order as number | null) ?? 0) + 1
    }
    if (id) {
      const { data, error } = await supabase.from('bundles_db').update(fields).eq('id', id).eq('truck_id', truck.id).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ bundle: data })
    } else {
      const { data, error } = await supabase.from('bundles_db').insert({ ...fields, truck_id: truck.id }).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ bundle: data })
    }
  }

  if (action === 'delete_bundle') {
    await supabase.from('bundles_db').delete().eq('id', body.id).eq('truck_id', truck.id)
    return NextResponse.json({ success: true })
  }

  /* ══ 🔴 THE LINK & QR PANEL: READ (20261014) ══════════════════════════════════════════════════════
   * Returns the event's live link, its name, and whether link ordering is on for it. The TOKEN itself
   * is returned, because the panel has to show the link, offer Copy, and draw a QR code of it — there
   * is no way to do that without the secret, and the caller is the operator's own dashboard token.
   * ⛔ IT IS SCOPED TO THE TOKEN'S TRUCK. `.eq('truck_id', truck.id)` on the read means an operator
   * cannot ask for another truck's event, which matters more here than almost anywhere else in this
   * file: the answer is a working credential.
   * ⚠️ THE URL IS BUILT BY `privateLinkUrl`, the one definition the QR, the Copy button and the
   * printed cards all use — three places that would otherwise drift. */
  if (action === 'private_link') {
    const featureOff = await gateFeature('private_events')
    if (featureOff) return featureOff
    const eventId = String(body.id ?? '')
    const { data: ev, error } = await supabase
      .from('truck_events')
      .select('id, is_private, private_name, private_token, private_link_ordering_override, event_date, start_time, end_time')
      .eq('id', eventId).eq('truck_id', truck.id).maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    if (!ev) return await refuse('event_not_found', 404)
    if (!ev.is_private) return await refuse('event_not_private', 400)

    const type = await readPrivateType(supabase, truck.id)
    const linkOrdering = resolveLinkOrdering(ev, type)
    return NextResponse.json({
      ok: true,
      eventId: ev.id,
      name: ev.private_name ?? null,
      date: ev.event_date,
      startTime: ev.start_time ?? '',
      endTime: ev.end_time ?? '',
      linkOrdering,
      /* ⚠️ null WHEN ORDERING BY LINK IS OFF — there genuinely is no link then, and returning a stale
       * token would let the panel draw a QR code for something that refuses orders. */
      token: linkOrdering ? (ev.private_token ?? null) : null,
      url: linkOrdering && ev.private_token ? privateLinkUrl(ev.private_token) : null,
      truckName: truck.name,
    })
  }

  /* ══ 🔴 "MAKE A NEW LINK" (20261014, decision 7) ═══════════════════════════════════════════════════
   * The old token stops working immediately and is RETIRED, so a printed card says "replaced" rather
   * than 404ing. The whole of that is in `replacePrivateLink`; this is the gate and the plumbing.
   * ⛔ THE OPERATOR HAS ALREADY CONFIRMED IN THE UI, and the confirm names the consequence that cannot
   * be undone — the cards already on the tables. The route does not re-ask, but it also cannot be
   * reached by accident: it is its own action with its own name. */
  if (action === 'private_new_link') {
    const featureOff = await gateFeature('private_events')
    if (featureOff) return featureOff
    const r = await replacePrivateLink(supabase, truck.id, String(body.id ?? ''))
    // `r.error` is lib/private-events/write.ts's (or the database's) — passed on as it comes; ours only when it has none.
    if (!r.ok) return r.error ? NextResponse.json({ error: await privateWords(r) }, { status: 400 }) : refuse('new_link_failed', 400)
    return NextResponse.json({
      ok: true, token: r.token,
      url: r.token ? privateLinkUrl(r.token) : null,
      name: r.name, truckName: truck.name,
    })
  }

  // ── EVENT CRUD ────────────────────────────────────────────
  if (action === 'upsert_event') {
    const { id, venue_name, town, postcode, address, event_date, start_time, end_time, notes, latitude, longitude, van_id } = body
    /* ── 🔴 `truck_place_id` IS READ HERE AND USED ONLY IN THE INSERT BRANCH ───────────────────────
     * The destructure above is a FIXED list and nothing in this handler spreads `body`, so an edit
     * cannot carry a stray column into the update — that is why the client is free to send the whole
     * `editingEvent` object, as it always has.
     * 🔴 AND IT IS DELIBERATELY NOT IN THE UPDATE OBJECT BELOW. Editing an event must never clear or
     * change its place: the operator is changing a date or a time, and re-deriving the link from an
     * edited venue name is exactly how a correction for one evening would silently move a pitch's
     * whole history. Asserted from source by scripts/schedule-graphics-places.cjs. */
    const pickedPlaceId = typeof body.truck_place_id === 'string' && body.truck_place_id ? body.truck_place_id : null
    let savedEvent: Record<string, unknown> | null = null

    // SECURITY (tenant isolation): events are ALWAYS written to the TOKEN's truck. A token-scoped
    // operator console must never write another truck's events — body.truck_id is ignored (the prior
    // operator_id-gated sibling-write branch is removed).
    const targetTruckId = truck.id

    if (id) {
      // LIVE-TIME GATE (edit): a DRAFT (unconfirmed) may keep null times — the operator is editing to add
      // them. But a LIVE event (confirmed/open) must never be left timeless, so block clearing times on one.
      const { data: cur } = await supabase.from('truck_events').select('status, regular_pitch_id, event_date, start_time, end_time, van_id, venue_name, town, postcode, address, website_time').eq('id', id).eq('truck_id', targetTruckId).single()
      const isLive = cur?.status === 'confirmed' || cur?.status === 'open'
      if (isLive && !hasValidEventTimes(start_time, end_time)) {
        return await refuse('live_event_needs_times', 400)
      }
      /* ══ repeat-events: THE SAME-VAN CLASH (Q1 = B) — a live event's new times or van, against the van's other events. Blocked, no
       * "anyway". A suggestion being edited (unconfirmed) is checked when it is approved instead. */
      if (isLive) {
        const check = await findVanClashes(supabase, targetTruckId, [{ id: String(id), event_date: String(event_date), start_time: start_time ?? null, end_time: end_time ?? null, van_id: van_id ?? null, status: 'confirmed' }])
        if (check.hits.length) return await refuseClash(check)
      }
      /* ══ repeat-events: A REGULAR PITCH'S DATE — "Only this date" / "This date and future dates" (spec screen 4; Q3 = B: times, place
       * and van only). The screen asks only when one of those changed and sends `pitch_scope`; anything else saves for this date only.
       *   • 'date'   → this date is "Changed for this date" (future-date changes leave it alone);
       *   • 'future' → the pitch and its future dates (lib/regular-pitches/server.ts applyFutureChange: never dates with orders, today's,
       *                open or changed ones), then this date as usual. */
      const curRow = (cur ?? {}) as { regular_pitch_id?: string | null; event_date?: string; start_time?: string | null; end_time?: string | null; van_id?: string | null; venue_name?: string | null; town?: string | null; postcode?: string | null; address?: string | null; website_time?: string | null }
      const hm = (t: unknown) => String(t ?? '').slice(0, 5)
      const timesMoved = hm(start_time) !== hm(curRow.start_time) || hm(end_time) !== hm(curRow.end_time)
      const placeMoved = String(venue_name ?? '') !== String(curRow.venue_name ?? '') || String(town ?? '') !== String(curRow.town ?? '')
        || String(postcode ?? '') !== String(curRow.postcode ?? '') || String(address ?? '') !== String(curRow.address ?? '')
      const vanMoved = (van_id ?? null) !== (curRow.van_id ?? null)
      const pitchTouched = !!curRow.regular_pitch_id && (timesMoved || placeMoved || vanMoved || String(event_date) !== String(curRow.event_date))
      const pitchScope = body.pitch_scope === 'future' ? 'future' : 'date'
      let pitchNotice: unknown = undefined
      let futurePlaceId: string | null | undefined = undefined
      if (pitchTouched && pitchScope === 'future') {
        const pitch = await readPitch(supabase, targetTruckId, curRow.regular_pitch_id)
        if (!pitch) return await refuse('pitch_not_found', 404)
        const patch: PitchPatch = {}
        if (timesMoved) { patch.start_time = hm(start_time); patch.end_time = hm(end_time) }
        if (vanMoved) patch.van_id = van_id ?? null
        if (placeMoved) {
          futurePlaceId = await resolveEventPlaceId(supabase, targetTruckId, pickedPlaceId, venue_name, town)
          patch.place = { truck_place_id: futurePlaceId, venue_name: String(venue_name ?? ''), town: town ?? null, postcode: postcode ?? null, address: address ?? null, region: pitch.region, suburb: pitch.suburb, latitude: latitude ?? null, longitude: longitude ?? null }
        }
        const after = [await truckToday(), String(event_date)].sort().pop()!
        const r = await applyFutureChange(supabase, truck, pitch, patch, after, String(id))
        if (!r.ok) return await refusePitch(r.refusal)
        pitchNotice = r.result
      }
      const pitchCols: Record<string, unknown> = {}
      if (pitchTouched && pitchScope === 'date') pitchCols.changed_for_date = true
      if (futurePlaceId !== undefined) pitchCols.truck_place_id = futurePlaceId
      if (curRow.website_time && timesMoved) pitchCols.website_time = null
      const { data, error } = await supabase.from('truck_events').update({ venue_name, town: town ?? null, postcode: postcode ?? null, address, event_date, start_time, end_time, notes, latitude: latitude ?? null, longitude: longitude ?? null, van_id: van_id ?? null, updated_at: new Date().toISOString(), ...pitchCols }).eq('id', id).eq('truck_id', targetTruckId).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      savedEvent = pitchNotice ? { ...data, pitch_notice: pitchNotice } : data

      /* ══ 🔴 THE PRIVATE TICK ON AN EDIT — BOTH DIRECTIONS (20261014) ════════════════════════════
       * ⛔ ONLY WHEN THE CLIENT ACTUALLY SENT THE KEY. `body.is_private === undefined` means "this
       * form did not ask about privacy", and treating that as `false` would make every OTHER editor
       * of an event silently publish a private one. The Edit event panel always sends it; nothing
       * else does.
       * 🔴 UNTICKING IS THE DESTRUCTIVE DIRECTION AND IT IS THE ONE THE HELPER HANDLES CAREFULLY: it
       * retires the token (so printed cards say "replaced" rather than 404), clears the name and
       * clears the Private type. Decision 8: "Unticking makes the event normal/public and clears its
       * link."
       * ⚠️ THE GATE IS CHECKED ONLY WHEN TURNING PRIVACY **ON**. A downgraded truck must still be able
       * to make a private event public — refusing that would strand them, and it is the safe
       * direction anyway. */
      if (body.is_private !== undefined) {
        const wantPrivate = body.is_private === true
        if (wantPrivate) {
          const refused = await gateFeature('private_events')
          if (refused) return refused
        }
        const pr = await applyPrivacy(supabase, targetTruckId, String(id), {
          isPrivate: wantPrivate,
          name: body.private_name,
        })
        if (!pr.ok) return pr.error ? NextResponse.json({ error: await privateWords(pr) }, { status: 400 }) : refuse('privacy_save_failed', 400)
        savedEvent = {
          ...(savedEvent as Record<string, unknown>),
          is_private: pr.isPrivate, private_name: pr.name, private_token: pr.token,
        }
      }
    } else {
      // LIVE-TIME GATE (create): manual events auto-confirm (go live immediately) → both times required.
      if (!hasValidEventTimes(start_time, end_time)) {
        return await refuse('event_needs_times', 400)
      }
      // repeat-events: a private event off the truck's plan is refused BEFORE anything else is checked or written (the plan's
      // answer, as before; the same gate below stays for the tick's own path).
      if (body.is_private === true) {
        const refused = await gateFeature('private_events')
        if (refused) return refused
      }
      // repeat-events: THE SAME-VAN CLASH (Q1 = B) — Add event, Copy and the importer all arrive here. Blocked, no "anyway".
      {
        const check = await findVanClashes(supabase, targetTruckId, [{ event_date: String(event_date), start_time: start_time ?? null, end_time: end_time ?? null, van_id: van_id ?? null, status: 'confirmed' }])
        if (check.hits.length) return await refuseClash(check)
      }
      /* ══ events-create-2 (17 November 2026): THE INSERT LIVES IN lib/events/create-event.ts NOW ═══════════════════════
       * The same statement, the same van auto-assign, order-ready seed and place link, moved so the dashboard's "Create
       * event now" makes events exactly this way. Manage passes what it always wrote: status 'confirmed', source 'manual',
       * auto open/close from the truck's settings, no opened_at. The event type is validated here, as before. */
      const typedEventTypeId = await resolveRequestedTypeId(targetTruckId, body.event_type_id)
      const { data, error } = await insertTruckEvent(supabase, targetTruckId, {
        venue_name, town, postcode, address, event_date, start_time, end_time, notes, latitude, longitude,
        van_id: van_id ?? null, picked_place_id: pickedPlaceId, event_type_id: typedEventTypeId,
        status: 'confirmed', source: 'manual', auto_open: truck.default_auto_open ?? true, auto_close: truck.default_auto_close ?? true,
      })
      if (error || !data) return NextResponse.json({ error: error?.message ?? 'insert failed' }, { status: 400 })
      savedEvent = data

      /* ══ 🔴 THE PRIVATE TICK, APPLIED AFTER THE INSERT (20261014) ═══════════════════════════════
       * ⛔ NOT A COLUMN IN THE INSERT ABOVE, AND THAT IS DELIBERATE. Making an event private is FOUR
       * coupled writes (is_private, the Private type, the name, a freshly generated token) plus a
       * lazily created type row — so it goes through the one helper that owns all of them together.
       * Spreading them into this insert would make this the second writer of a state whose
       * inconsistent combinations are all defects, and would need the type to exist first.
       * ⚠️ A FAILURE DOES NOT UNDO THE EVENT. The event is created either way and the operator is told
       * the privacy part failed — losing an event they just typed in, because a type row could not be
       * made, would be the worse trade. The event is simply public until they save again.
       * ⚠️ AND IT IS SKIPPED ENTIRELY WHEN THE TICK IS OFF, which is every event today: `applyPrivacy`
       * returns without writing for a public event that stays public, so this adds no write to any
       * existing flow. */
      if (body.is_private === true) {
        const refused = await gateFeature('private_events')
        if (refused) return refused
        const pr = await applyPrivacy(supabase, targetTruckId, String(data.id), {
          isPrivate: true,
          name: body.private_name,
        })
        if (!pr.ok) return pr.error ? NextResponse.json({ error: await privateWords(pr) }, { status: 400 }) : refuse('make_private_failed', 400)
        savedEvent = { ...(savedEvent as Record<string, unknown>), is_private: true, private_name: pr.name, private_token: pr.token }
      }

      // Auto-create event_deals from current bundle defaults (lib/events/create-event.ts, unchanged)
      await seedEventDeals(supabase, targetTruckId, data.id)
    }

    /* ── THE EVENT'S STATE (19 October 2026, US dress rehearsal Finding 6; lib/event-address.ts) ──────────
     * ⛔ ONLY WHEN THE CLIENT SENT THE KEY — the US (zip_state) Add/Edit form and the importer do; a GB form never
     * does, so every GB save is the same writes as before. A SEPARATE, BEST-EFFORT WRITE, never a column in the
     * insert/update above: until 20261019_truck_events_region.sql is applied the column does not exist, and a
     * named column there would fail the whole save (PGRST204). Here a failure is logged and the event stands. */
    // address-formats-2 (21 October 2026): the region is checked against THE TRUCK'S FORMAT's list ("nsw" → "NSW",
    // "Kerry" → "KY"; a US state as before). Unreadable settings → the old two-letter rule.
    const eventFormat = (body.region !== undefined || body.suburb !== undefined) ? await addressFormatForTruck(truck) : undefined
    if (body.region !== undefined && savedEvent?.id) {
      const region = normaliseRegion(body.region, eventFormat)
      const { error: regionErr } = await supabase.from('truck_events').update({ region }).eq('id', savedEvent.id as string).eq('truck_id', targetTruckId)
      if (regionErr) console.warn('[upsert_event] region not saved (migration 20261019_truck_events_region not applied?):', regionErr.message)
      else savedEvent = { ...savedEvent, region }
    }
    /* ── THE EVENT'S SUBURB (address-formats-2; NZ "Ponsonby") — the region's pattern exactly: ONLY WHEN THE CLIENT SENT
     * THE KEY (a form whose format has a suburb field; GB and US never do), and a SEPARATE, BEST-EFFORT WRITE, so until
     * 20261030_address_suburb_region.sql is applied the event still saves and only the suburb is lost (logged). */
    if (body.suburb !== undefined && savedEvent?.id) {
      const suburb = typeof body.suburb === 'string' && body.suburb.trim() ? body.suburb.trim().slice(0, 120) : null
      const { error: suburbErr } = await supabase.from('truck_events').update({ suburb }).eq('id', savedEvent.id as string).eq('truck_id', targetTruckId)
      if (suburbErr) console.warn('[upsert_event] suburb not saved (migration 20261030_address_suburb_region not applied?):', suburbErr.message)
      else savedEvent = { ...savedEvent, suburb }
    }

    /* ── delivery-1 (15 December 2026): THE EVENT'S DELIVERY SWITCH (truck_events.delivery_off) — the same column the dashboard's
     * Settings switch writes. ⛔ ONLY WHEN THE CLIENT SENT THE KEY (the Edit event panel sends it only when the truck's delivery is
     * on), and a SEPARATE, BEST-EFFORT WRITE like the region's: until 20261163_delivery_1.sql is applied the column does not exist,
     * and a named column in the update above would fail the whole save. */
    if (body.delivery_off !== undefined && savedEvent?.id) {
      const deliveryOff = body.delivery_off === true
      const { error: dErr } = await supabase.from('truck_events').update({ delivery_off: deliveryOff }).eq('id', savedEvent.id as string).eq('truck_id', targetTruckId)
      if (dErr) console.warn('[upsert_event] delivery_off not saved (migration 20261163_delivery_1 not applied?):', dErr.message)
      else savedEvent = { ...savedEvent, delivery_off: deliveryOff }
    }

    // slot_capacity from the van, then the date's production_slot_usage — create AND edit, as before (lib/events/create-event.ts)
    await refreshEventCapacity(supabase, targetTruckId, savedEvent as { van_id?: unknown } | null, event_date, start_time, end_time)

    return NextResponse.json({ event: savedEvent })
  }

  /* ══ repeat-events (22 December 2026): REGULAR PITCHES — lib/regular-pitches/server.ts does the work; these are its doors. Every plan
   * (spec principle 5): no gate, except a pitch's default event type, which needs the plan's event types as Add event's type does. */
  if (action === 'list_pitches') {
    return NextResponse.json({ pitches: await listPitches(supabase, truck.id, await truckToday()) })
  }

  if (action === 'create_pitch') {
    const input = pitchInputOf(body)
    if (!input) return await refuse('pitch_invalid', 400)
    const type = await pitchTypeOf(body.event_type_id)
    if (!type.ok) return type.res
    input.event_type_id = type.id
    const r = await createPitch(supabase, truck, input, await truckToday())
    if (!r.ok) return await refusePitch(r.refusal)
    return NextResponse.json({ pitch: r.pitch, made: r.made })
  }

  if (action === 'update_pitch') {
    const pitch = await readPitch(supabase, truck.id, body.pitch_id)
    if (!pitch) return await refuse('pitch_not_found', 404)
    const patch: PitchPatch = {}
    const hm = (t: unknown) => (typeof t === 'string' && /^\d{1,2}:\d{2}/.test(t) ? t.slice(0, 5).padStart(5, '0') : null)
    if (body.start_time !== undefined || body.end_time !== undefined) {
      const st = hm(body.start_time), en = hm(body.end_time)
      if (!st || !en || st === en) return await refuse('pitch_invalid', 400)
      patch.start_time = st; patch.end_time = en
    }
    if (body.van_id !== undefined) patch.van_id = typeof body.van_id === 'string' && body.van_id ? body.van_id : null
    if (body.venue_name !== undefined) {
      const name = typeof body.venue_name === 'string' ? body.venue_name.trim() : ''
      if (!name) return await refuse('pitch_invalid', 400)
      const s = (v: unknown, n: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null)
      const picked = typeof body.truck_place_id === 'string' && body.truck_place_id ? body.truck_place_id : null
      const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
      patch.place = {
        truck_place_id: await resolveEventPlaceId(supabase, truck.id, picked, name, body.town),
        venue_name: name.slice(0, 200), town: s(body.town, 120), postcode: s(body.postcode, 20), address: s(body.address, 300),
        region: s(body.region, 60) ?? pitch.region, suburb: s(body.suburb, 120) ?? pitch.suburb, latitude: n(body.latitude), longitude: n(body.longitude),
      }
    }
    if (body.event_type_id !== undefined) {
      const type = await pitchTypeOf(body.event_type_id)
      if (!type.ok) return type.res
      patch.event_type_id = type.id
    }
    if (body.deal_bundle_ids !== undefined) patch.deal_bundle_ids = Array.isArray(body.deal_bundle_ids) ? body.deal_bundle_ids.filter((x: unknown) => typeof x === 'string') : null
    if (body.collection_interval_mins !== undefined) {
      const ci = body.collection_interval_mins == null || body.collection_interval_mins === '' ? null : Number(body.collection_interval_mins)
      if (ci != null && ![5, 10, 15, 20, 30, 45, 60].includes(ci)) return await refuse('pitch_invalid', 400)
      patch.collection_interval_mins = ci
    }
    if (body.delivery_off !== undefined) patch.delivery_off = body.delivery_off === true
    if (body.notes !== undefined) patch.notes = typeof body.notes === 'string' && body.notes.trim() ? body.notes.trim().slice(0, 2000) : null
    const r = await applyFutureChange(supabase, truck, pitch, patch, await truckToday())
    if (!r.ok) return await refusePitch(r.refusal)
    return NextResponse.json({ pitch: r.pitch, notice: r.result })
  }

  if (action === 'stop_pitch') {
    const pitch = await readPitch(supabase, truck.id, body.pitch_id)
    if (!pitch) return await refuse('pitch_not_found', 404)
    if (!isYmd(body.last_date)) return await refuse('pitch_invalid', 400)
    return NextResponse.json(await stopFutureDates(supabase, truck, pitch, body.last_date, await truckToday()))
  }

  if (action === 'add_pitch_date_back') {
    const pitch = await readPitch(supabase, truck.id, body.pitch_id)
    if (!pitch) return await refuse('pitch_not_found', 404)
    const r = await addDateBack(supabase, truck, pitch, String(body.date ?? ''), await truckToday())
    if (!r.ok) return await refusePitch(r.refusal)
    return NextResponse.json({ ok: true, event_id: r.eventId })
  }

  // The scraper's flag (repeat-events): "Your website shows 17:00 – 20:00 for this date" — dismissed by the operator.
  if (action === 'dismiss_website_time') {
    const { error } = await supabase.from('truck_events').update({ website_time: null }).eq('id', String(body.id ?? '')).eq('truck_id', truck.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'update_event_deal') {
    const { eventId, bundleId, active } = body
    // 🔴 THE EVENT MUST BE THIS TRUCK'S (audit D32). This wrote to any event id it was given; it now reads the
    // event scoped to the token's truck first, the way private_link does, and refuses with the same answer.
    const { data: ownEvent, error: evErr } = await supabase
      .from('truck_events').select('id').eq('id', String(eventId ?? '')).eq('truck_id', truck.id).maybeSingle()
    if (evErr) return NextResponse.json({ error: evErr.message }, { status: 400 })
    if (!ownEvent) return await refuse('event_not_found', 404)
    // 🔴 …AND SO MUST THE BUNDLE (Phase 3, closing the audit-fixes follow-up). Another truck's bundle id on
    // this truck's own event is refused with the SAME answer and nothing written — the reply does not say
    // which of the two was not this truck's.
    const { data: ownBundle, error: bErr } = await supabase
      .from('bundles_db').select('id').eq('id', String(bundleId ?? '')).eq('truck_id', truck.id).maybeSingle()
    if (bErr) return NextResponse.json({ error: bErr.message }, { status: 400 })
    if (!ownBundle) return await refuse('event_not_found', 404)
    const { error } = await supabase
      .from('event_deals')
      .upsert({ event_id: eventId, bundle_id: bundleId, active, overridden: true }, { onConflict: 'event_id,bundle_id' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'update_bundle_default') {
    const { bundleId, applyToNewEvents } = body
    const { error } = await supabase
      .from('bundles_db')
      .update({ apply_to_new_events: applyToNewEvents })
      .eq('id', bundleId)
      .eq('truck_id', truck.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  if (action === 'delete_event') {
    const { data: ev } = await supabase
      .from('truck_events')
      .select('event_date')
      .eq('id', body.id)
      .eq('truck_id', truck.id)
      .single()
    await supabase.from('truck_events').update({ status: 'cancelled' }).eq('id', body.id).eq('truck_id', truck.id)
    // Recompute the date's production_slot_usage from LIVE orders so a removed event
    // no longer leaves stale load for other same-date events (best-effort).
    if (ev?.event_date) {
      try {
        await rebuildProductionSlotUsage(supabase, truck.id, ev.event_date)
      } catch (err) {
        console.warn('[delete_event] production_slot_usage rebuild failed (drift risk):', err)
      }
    }
    return NextResponse.json({ success: true })
  }

  // ── WEBSITE EMBED (Stage 2) ───────────────────────────────
  //
  // 🔴 THREE COLUMNS, NAMED LITERALLY, AND THE ONES DELIBERATELY ABSENT ARE THE POINT.
  // This handler writes `website`, `embed_enabled` and NOTHING ELSE. It does NOT write
  // `schedule_url`, `scraper_preference` or `scraper_rule`, does not read them as defaults, and
  // does not accept them from the body — the update object is built from named locals, never
  // spread from `body`, so a caller cannot smuggle a column in.
  // ⚠️ WHY THAT MATTERS ENOUGH TO SAY TWICE: `trucks.schedule_url` DRIVES THE SCRAPER. Writing an
  // operator's homepage there would silently re-point scraping on a live trading truck at a page
  // that is not their schedule, and the first sign would be wrong events on a customer's map.
  // The two fields even look interchangeable in the UI — both are "your website address" — which is
  // exactly why the separation is enforced here rather than left to whoever edits the wizard next.
  // ── 🔴 KEPT WITH NO UI (V11.49). THE WIZARD THAT CALLED THIS IS DELETED. ─────────────────────────
  // It survives because `trucks.embed_enabled` is the gate on /api/embed/events, which is what feeds the
  // CUSTOM-DOMAIN page — so this is the only supported way to turn that column OFF for a truck without
  // hand-written SQL. Nothing in the product calls it today; it is an operational lever, not a feature.
  // ⚠️ IF YOU DELETE IT, the only remaining writer is `domain_provision` (one-way, true), and switching a
  // truck off means editing the database by hand on a table a live truck trades on.
  if (action === 'save_embed_setup') {
    // 🔴 THE PLAN GATE, SERVER-SIDE. The wizard also checks, but a UI check is a courtesy; this is
    // the one a request cannot skip. Note that /embed itself checks AGAIN at render (Stage 1), so
    // even a row that somehow held `embed_enabled = true` off-plan would still show the fallback.
    const featureOff = await gateFeature('embed_schedule')
    if (featureOff) return featureOff

    const enabled = body.enabled === true
    const patch: { embed_enabled: boolean; website?: string } = { embed_enabled: enabled }

    // ⛔ THE `plan_answer` BRANCH IS GONE (V11.49). Its only source was the plan-requirement screen in
    // the removed wizard, so nothing could send it. 🔴 `trucks.embed_plan_answer` IS NOT DROPPED — the
    // column keeps whatever it already held. This stops writing it; it does not erase it.

    // The operator's website address. Only written when they actually typed something that reads as
    // an address — `normaliseUrl` returns null rather than guessing, and a null here means "leave
    // whatever is already on the row alone", never "clear it".
    if (typeof body.website === 'string' && body.website.trim()) {
      const url = normaliseUrl(body.website)
      if (!url) {
        return refuse('embed_website_invalid', 400)
      }
      patch.website = url
    }

    const { error } = await supabase.from('trucks').update(patch).eq('id', truck.id)
    if (error) {
      console.error('[save_embed_setup] update failed:', error.message)
      return refuse('domain_save_failed', 500)
    }
    return NextResponse.json({
      success: true,
      embed_enabled: enabled,
      website: patch.website ?? truck.website ?? null,
    })
  }

  // Read-only. Polled by the wizard's verification step, so it is deliberately cheap and returns
  // only what that step renders. NOT in staffBlockedActions: it writes nothing, and a staff member
  // who somehow reached it learns whether a public page they can already visit has been loaded.
  // ── 🔴 KEPT WITH NO UI (V11.49), and it is the diagnostic for the silent failure above. ──────────
  // `embed_enabled` decides whether a custom domain shows any events at all, and NOTHING ON THE
  // CUSTOM-DOMAIN PAGE READS OR REPORTS IT — app/domain/page.tsx neither selects nor checks the column.
  // This is the one endpoint that will answer "is that truck's schedule actually going to appear".
  if (action === 'get_embed_status') {
    return NextResponse.json({
      embed_enabled: truck.embed_enabled === true,
      website: truck.website ?? null,
      // ⛔ `last_seen_at`, `last_referer` and `plan_answer` REMOVED FROM THIS RESPONSE (V11.49).
      // The load stamp was written by the public iframe route, which is deleted, so those two columns
      // can only ever go staler — returning them would be a claim nothing keeps true. `plan_answer`'s
      // writer is gone for the same reason. 🔴 ALL THREE COLUMNS REMAIN ON THE TABLE, UNDROPPED.
      can_embed: truckCan(truck, await getPlanCatalog(), 'embed_schedule'),
    })
  }

  if (action === 'domain_preflight') {
    // ── 🔴 THE ONLY ACTION HERE WHOSE OUTBOUND FAN-OUT IS DRIVEN BY CALLER INPUT. ──────────────────
    // Below, one request becomes a CAA lookup and an NS lookup (each falling through Cloudflare to
    // Google on failure) plus one authenticated GET to api.vercel.com — three to five outbound
    // requests, on a host the caller names. Ten per ten minutes per truck; sizing in lib/ratelimit.ts.
    // ⚠️ SCOPED TO THIS BRANCH. It is checked here rather than in proxy.ts precisely so that no other
    // action on /api/manage — and no other route — shares this bucket. See the bucket's own note.
    // ⚠️ LIMITER UNREACHABLE → FAIL OPEN, following the convention this repo already sets in FOUR
    // places: app/api/demo/route.ts, app/api/demo/build-request/route.ts, app/api/signup/route.ts and
    // app/api/manage/whatsapp-preview/route.ts. Every one of them justifies the direction by naming a
    // control that STILL APPLIES when Redis is down, and that test is what decides it here too:
    // this branch reaches NO third party and spends NO shared allowance — it makes outbound lookups on
    // our own infrastructure — and a caller must still be an authenticated operator with a role on this
    // truck, with demo identities refused outright above. The blast radius is bounded to real operators.
    // 🔴 THE SEND BRANCH BELOW TAKES THE OPPOSITE DIRECTION, DELIBERATELY. The same test gives the
    // opposite answer there, because that one does reach a third party's inbox on a shared cap.
    try {
      const pre = await domainPreflightRatelimit.limit(`preflight:${truck.id}`)
      if (!pre.success) {
        console.warn(`[ratelimit] REFUSED limiter=domain-preflight key=preflight:${truck.id} — returning 429`)
        return refuse('domain_too_many_checks', 429)
      }
    } catch (err) {
      console.error('[domain_preflight] rate-limit check failed, allowing through:', err)
    }
    // Language Phase 1d Part 2: the guard's sentence in the truck's language (`customDomain.apex.<reason>`).
    const verdict = checkSubdomain(typeof body.address === 'string' ? body.address : '', await truckLocale())
    if (!verdict.ok) {
      // 🔴 THE APEX GUARD, SERVER-SIDE. The screen checks too, but a UI check is a courtesy.
      return NextResponse.json({ ok: false, reason: verdict.reason, message: verdict.message, code: verdict.reason, params: verdict.params })   // Language Phase 1d Part 2: code = the reason (customDomain.apex.<reason>), params last
    }

    // 🔴 BOTH LOOKUPS TARGET THE PARENT, NEVER THE NEW SUBDOMAIN — see lib/custom-domain/dns.ts for
    // why asking about a name that does not exist yet poisons every later answer.
    // ⚠️ CONCURRENT, so the screen waits for the slower of the two rather than their sum.
    const [caa, dns] = await Promise.all([checkCaa(verdict.host), detectDnsProvider(verdict.host)])

    // (c) Already on another hosting project. ⚠️ THIS IS A SIGNAL, NOT A PROOF, AND IT IS LABELLED AS
    // ONE. A read-only config lookup can say the name already resolves to the host; only the add call
    // returns the definitive 409, and that has a side effect so it is not run here.
    let alreadyElsewhere: boolean | null = null
    try {
      const cfg = await getDomainConfig(verdict.host)
      alreadyElsewhere = cfg.ok ? cfg.configuredBy !== null : null
    } catch { alreadyElsewhere = null }

    return NextResponse.json({
      ok: true,
      address: verdict.host,
      caa: { state: caa.state, issuers: caa.issuers, queried: caa.queried },
      provider: dns.provider,
      nameservers: dns.nameservers,
      queried: dns.queried,
      already_elsewhere: alreadyElsewhere,
    })
  }

  /** Resume. An operator who closed the tab returns to where they were, not to the start. */
  if (action === 'domain_status') {
    const address = truck.custom_domain ?? null
    let target: string | null = null
    if (address) {
      const cfg = await getDomainConfig(address)
      target = cfg.ok ? cfg.recommendedCNAME : null
    }
    return NextResponse.json({
      address,
      state: truck.custom_domain_setup_state ?? null,
      started_at: truck.custom_domain_setup_started_at ?? null,
      verified_at: truck.custom_domain_verified_at ?? null,
      // 🔴 RE-READ FROM THE API ON RESUME, never stored. The value is a property of the project and
      // the domain, not a fact about this truck, and a copy in our database would be a hardcoded
      // target with extra steps.
      cname_target: target,
      // Stage 6 — what the daily check last saw. Derived state for the banner and the confirm step;
      // nothing here is stored a second time.
      last_checked_at: truck.custom_domain_last_checked_at ?? null,
      last_ok_at: truck.custom_domain_last_ok_at ?? null,
      last_seen_value: truck.custom_domain_last_seen_value ?? null,
      confirmed_at: truck.custom_domain_confirmed_at ?? null,
      suggestion: suggestFromWebsite(truck.website ?? null),
    })
  }

  /**
   * ── 🔴 THE ON-DEMAND CHECK. THE FIX FOR THE ELEVEN-HOUR DEAD PAGE. ────────────────────────────
   *
   * `custom_domain_verified_at` was writable ONLY by the 07:00 UTC cron. The first operator through
   * this feature had DNS resolving and a certificate issued and a dead page until the next morning,
   * because the row was one timestamp short and nothing but a daily job could write it.
   *
   * ⚠️ FIRED WHEN THE SETUP BOX OPENS, NOT WHEN THE WIZARD FINISHES. An operator who has just added a
   * record will come back and look; a single check at completion nearly always fails on propagation
   * and reads as broken. Opening the box IS the gesture that means "has it worked yet".
   *
   * 🔴 IT RUNS THE SAME CHECK AS THE CRON — literally the same function, `runDomainCheck`. Two
   * implementations of "is this domain working" would disagree, and the disagreement would present as
   * a dashboard that says live and a cron that says not.
   *
   * 🔴 IT CANNOT HARM A LIVE ROW. `runDomainCheck`'s patch is additive: `custom_domain_verified_at` is
   * written only on the going-live transition and is NEVER cleared, and `custom_domain`,
   * `custom_domain_setup_state` and `custom_domain_confirmed_at` are never touched. A failing check on
   * a trading truck records what it saw and leaves the page serving. See that module.
   */
  if (action === 'domain_check') {
    if (!truck.custom_domain) {
      return NextResponse.json({ ok: false, reason: 'no_domain' }, { status: 200 })
    }

    // ── THE LIMIT, KEYED ON THE TRUCK ────────────────────────────────────────────────────────────
    // 🔴 ENFORCED HERE, NOT IN proxy.ts. That file limits a POSITIVE ALLOWLIST of public,
    // bulk-scrapeable paths and operator surfaces are structurally excluded from it — its own comment
    // makes that point. An authenticated operator route's limit belongs with the operator route.
    // ⚠️ A REFUSAL IS NOT AN ERROR HERE. The operator gets the state we already hold rather than a
    // failure: they opened a box, they did not ask for a network call.
    let checkedNow = false
    if (process.env.NODE_ENV === 'production') {
      try {
        const { success } = await domainCheckRatelimit.limit(`domain_check:${truck.id}`)
        checkedNow = success
        if (!success) console.warn(`[domain_check] rate limited truck=${truck.id}`)
      } catch (e) {
        // ⚠️ FAILS OPEN, and the cache is the only thing that can fail here. Refusing the check
        // because Redis is unwell would recreate the dead-page bug for the sake of a rate limit.
        console.warn('[domain_check] limiter unavailable, proceeding:', e instanceof Error ? e.message : String(e))
        checkedNow = true
      }
    } else {
      checkedNow = true   // dev bypass, mirroring the whatsapp-preview route
    }

    if (!checkedNow) {
      return NextResponse.json({
        ok: true, rate_limited: true,
        live: !!truck.custom_domain_verified_at,
        state: truck.custom_domain_verified_at ? 'ok' : 'waiting',
      })
    }

    const result = await runDomainCheck({
      host: truck.custom_domain,
      verifiedAt: truck.custom_domain_verified_at ?? null,
      lastOkAt: truck.custom_domain_last_ok_at ?? null,
      lastCheckedAt: truck.custom_domain_last_checked_at ?? null,
      setupStartedAt: truck.custom_domain_setup_started_at ?? null,
    })

    // 🔴 THE WRITE HAPPENS BEFORE THE EMAILS. A failed send must not cost us a correct row.
    const { error: writeErr } = await supabase.from('trucks').update(result.patch).eq('id', truck.id)
    if (writeErr) console.error('[domain_check] write failed:', writeErr.message)

    // ⚠️ THE OPERATOR'S "IT'S LIVE" EMAIL FIRES HERE TOO, and it still fires ONCE — the transition is
    // `verified_at` going from null to set, which can only happen on one check whichever caller sees
    // it first. Without this an operator who is told by the screen would never get the email.
    if (result.goingLive && truck.contact_email) {
      try {
        const mail = liveEmail({ truckName: truck.name, address: truck.custom_domain, locale: await truckLocale() })
        await sendConfirmationEmail({ to: truck.contact_email, subject: mail.subject, html: mail.html, text: mail.text, senderName: 'HatchGrab' })
      } catch (e) {
        console.warn('[domain_check] live email failed:', e instanceof Error ? e.message : String(e))
      }
    }

    // 🔴 THE ADMIN ALERT IS EVALUATED HERE TOO, AND THAT IS NOT OPTIONAL. This route writes
    // `custom_domain_last_checked_at`, and the once-per-transition rule compares the threshold against
    // that column — so if only the cron sent, an operator opening the box could step the timestamp
    // past the line and the cron would never see the transition. The alert would be swallowed by the
    // very feature meant to help. See lib/custom-domain/check.ts.
    if (result.alert) {
      await sendAdminDomainAlert({
        alert: result.alert,
        truckName: truck.name,
        truckId: truck.id,
        address: truck.custom_domain,
        startedAt: truck.custom_domain_setup_started_at ?? null,
        lastOkAt: truck.custom_domain_last_ok_at ?? null,
        lastSeenValue: result.seen,
        expected: result.expected,
      })
    }

    return NextResponse.json({
      ok: true,
      // 🔴 `live` IS WHAT THE PAGE ACTUALLY SERVES ON: verified_at, either already set or set by this
      // check. Never `result.state === 'ok'` alone — a passing check on a row that was already live is
      // still live, and a failing check on a live row does NOT make it not live.
      live: !!(truck.custom_domain_verified_at || result.patch.custom_domain_verified_at),
      went_live: result.goingLive,
      state: result.state,
    })
  }

  if (action === 'domain_provision') {
    const featureOff = await gateFeature('embed_schedule')
    if (featureOff) return featureOff
    /** A provisioning refusal: `{ ok:false, reason, message }` as before, the message in the truck's language, then
     *  `code` and `params` last (Language Phase 1d Part 2, named difference 1). */
    const provisionNo = async (reason: string, code: ManageErrorCode, status: number, params: ManageErrorParams = {}) => {
      const b = manageErrorBody(await truckLocale(), code, params)
      return NextResponse.json({ ok: false, reason, message: b.error, code: b.code, params: b.params }, { status })
    }
    // 🔴 THE GUARD RUNS AGAIN HERE, BEFORE THE HOSTING CALL. Not because the screen is untrusted, but
    // because this is the last line before a side effect that takes over a website if it is wrong.
    const verdict = checkSubdomain(typeof body.address === 'string' ? body.address : '', await truckLocale())
    if (!verdict.ok) {
      return NextResponse.json({ ok: false, reason: verdict.reason, message: verdict.message, code: verdict.reason, params: verdict.params }, { status: 400 })   // Language Phase 1d Part 2: code = the reason (customDomain.apex.<reason>), params last
    }

    // ── 🔴 `www` IS REFUSED HERE, AND NEITHER APEX GUARD COVERS IT. ────────────────────────────────
    // `www.theirdomain.com` is a PERFECTLY VALID SUBDOMAIN. The suffix-list guard above parses it as
    // subdomain "www" of "theirdomain.com" and passes it; the SOA guard below finds no SOA at that name
    // and passes it too. Both are working correctly — www simply is not the thing either one looks for.
    //
    // 🔴 BUT FOR MOST OPERATORS IT IS THE ADDRESS THEIR EXISTING WEBSITE ANSWERS ON, so pointing it at
    // us replaces their homepage with this schedule page. That is the SAME HARM as an apex, arriving
    // through a door neither guard watches — which is exactly why it needs its own line rather than a
    // widening of one of theirs.
    //
    // ⚠️ THE CLIENT ALREADY REFUSES IT AND THAT IS NOT ENOUGH. A UI check is a courtesy; this is the
    // last line before a side effect that takes over a website. The client can be bypassed by anything
    // that can POST — which, on this route, is any authenticated operator with a role on this truck.
    //
    // ⚠️ THE FIRST LABEL, NOT THE WHOLE SUBDOMAIN. `checkSubdomain` has already lower-cased the host, so
    // case is handled. Testing the leading label catches `www.theirdomain.com` and also
    // `www.shop.theirdomain.com`; it deliberately does NOT refuse `shop.www-cafe.com`, where "www" is
    // part of a name rather than the conventional web prefix.
    // ── 🔴 A SECOND `www` CASE, ADDED 28 AUGUST 2026, AND IT IS NOT THE TAKEOVER ONE. ─────────────
    // The test below catches the DANGEROUS case — the submitted host IS `www.theirdomain.com`, so
    // pointing it at us replaces their homepage. That case is unchanged and still refused.
    // ⚠️ WHAT THIS ADDS IS NOT DANGEROUS, IT IS NONSENSE. With the word in front fixed to `events`, a
    // caller can submit `events.www.theirdomain.com`, whose FIRST label is `events` — so the test below
    // never fires, and we would register a doubled-up name. It does not replace anything: their homepage
    // is `www.theirdomain.com` and this is a different name entirely. It is refused because it is a name
    // nobody meant to ask for, not because it is a hazard.
    // ⚠️ THE INTERFACE CAN NO LONGER PRODUCE IT — the field normalises `www.theirdomain.com` down to the
    // registrable domain before it builds the address. This is the same class as the apex guards: the
    // last line before a side effect, defending a path a screen no longer reaches.
    // 🔴 `shop.www-cafe.com` IS STILL ALLOWED. The test is on whole LABELS, so "www" as part of a name
    // is untouched — the same distinction the first-label test was written to preserve.
    if ((verdict.subdomain ?? '').split('.').includes('www') && (verdict.subdomain ?? '').split('.')[0] !== 'www') {
      return provisionNo('www_inner', 'domain_www_inner', 400)
    }

    if ((verdict.subdomain ?? '').split('.')[0] === 'www') {
      return provisionNo('www', 'domain_www', 400, { host: verdict.host })
    }

    // 🔴 THE SECOND GUARD, AND IT SHARES NO DATA WITH THE FIRST. The list guard above is permissive by
    // construction — a suffix registered after the bundled snapshot means an apex under it parses as a
    // subdomain and passes. This one asks the zone: an apex has an SOA at its own name. BOTH must pass.
    // ⚠️ FAILS OPEN on a resolver error ('unknown'), because the list guard is primary and has cleared it.
    const soa = await checkApexViaSoa(verdict.host)
    if (soa.state === 'apex') {
      return provisionNo('apex', 'domain_apex', 400, { host: verdict.host })
    }

    const added = await addDomain(verdict.host)
    if (!added.ok) {
      // ⚠️ NOTHING IS WRITTEN ON FAILURE. A truck that could not register keeps whatever state it had,
      // so a retry is a retry and not a resume into a state that never happened.
      //
      // ── 🔴 THE HOSTING LAYER'S OWN MESSAGE NEVER REACHES THE OPERATOR. ──────────────────────────
      // It used to be forwarded verbatim, and two of its values are the names of environment variables:
      // `VERCEL_PROJECT_ID is not set` (reason 'not_configured') and `VERCEL_API_TOKEN is not set`
      // (thrown inside call(), caught, and returned as reason 'error'). Both rendered straight onto an
      // operator's screen, in red, under "Setting up…".
      // 🔴 SO THE BRANCH IS ON `reason`, AND THE MESSAGE IS OURS. Branching on the reason is what makes
      // this safe by construction rather than by spotting each bad string: every value comes from the
      // map below, so nothing internal can leak through this return no matter what the hosting API or a
      // thrown error puts in `message`. Do not go back to forwarding `added.message`.
      // ⚠️ THE RAW STRING IS KEPT — in the SERVER LOG, with the reason and the status beside it, which is
      // where whoever has to fix it will look. Nothing diagnostic is lost; it just stops being copy.
      console.error('[domain_provision] addDomain failed:', added.reason, added.status, added.message)
      return provisionNo(added.reason, PROVISION_FAILED[added.reason], 200)
    }

    // The record VALUE, from the response — never a constant. See lib/custom-domain/vercel.ts.
    const cfg = await getDomainConfig(verdict.host)
    const target = cfg.ok ? cfg.recommendedCNAME : null

    const patch = {
      custom_domain: verdict.host,
      // ── 🔴 THIS LINE IS WHY THE CUSTOM DOMAIN HAS ANY CONTENT AT ALL. DO NOT REMOVE IT. ──────────
      // The custom-domain page renders <EmbedSchedule>, which fetches /api/embed/events, which returns
      // an EMPTY LIST unless `trucks.embed_enabled` is true (that route's own guard). `embed_enabled` is
      // NOT NULL DEFAULT false, and after the iframe wizard was removed (V11.49) THIS IS THE ONLY PLACE
      // IN THE CODEBASE THAT SETS IT TRUE.
      // 🔴 WITHOUT IT THE FAILURE IS SILENT AND LOOKS FINE: the page returns 200 and renders the truck's
      // name, logo and "Powered by" — with no events, for ever. Nothing errors, nothing logs, and a test
      // asserting "the page renders" passes while the feature is dead. Assert the EVENTS, never the render.
      // ⚠️ Set at PROVISION rather than at verification, deliberately: provisioning is the one step that
      // always happens and happens once, so the column cannot be left false by an operator who completes
      // setup and never returns. It grants no iframe surface — that route no longer exists.
      embed_enabled: true,
      // 🔴 'registered' RECORDS A SIDE EFFECT OUTSIDE THIS DATABASE. If the operator walks away now,
      // this row is the only trace that a domain is attached to the hosting project with no DNS
      // pointing at it. Without it that orphan is invisible until someone reads the dashboard by hand.
      custom_domain_setup_state: target ? 'awaiting_dns' : 'registered',
      custom_domain_setup_started_at: truck.custom_domain_setup_started_at ?? new Date().toISOString(),
    }
    const { error } = await supabase.from('trucks').update(patch).eq('id', truck.id)
    if (error) {
      console.error('[domain_provision] update failed:', error.message)
      return provisionNo('error', 'domain_save_failed', 500)
    }

    return NextResponse.json({
      ok: true,
      address: verdict.host,
      subdomain_label: verdict.subdomain,
      cname_target: target,
      verification: added.verification,
      state: patch.custom_domain_setup_state,
    })
  }

  /**
   * The operator's acknowledgement. ONE column, and it gates nothing — a truck that never confirms
   * keeps a fully working page. It exists so the admin table can tell "live, and a person looked" from
   * "live as far as a machine can tell", which are different claims.
   */
  if (action === 'domain_confirm') {
    if (!truck.custom_domain || !truck.custom_domain_verified_at) {
      return refuse('domain_nothing_to_confirm', 400)
    }
    const { error } = await supabase.from('trucks')
      .update({ custom_domain_confirmed_at: new Date().toISOString() }).eq('id', truck.id)
    if (error) {
      console.error('[domain_confirm] update failed:', error.message)
      return refuse('domain_save_failed', 500)
    }
    return NextResponse.json({ success: true })
  }

  /**
   * ── 🔴 TURNING IT OFF. RELEASE FIRST, CLEAR ONLY ON SUCCESS. ────────────────────────────────────
   *
   * 🔴 THE ORDER IS THE WHOLE DESIGN, AND IT IS THE ORPHAN SWEEP'S LESSON APPLIED A SECOND TIME.
   * `app/api/cron/custom-domain-check/route.ts` records why, and the same three outcomes hold here:
   *   release → clear, release FAILS  → the row survives, the operator retries. RECOVERABLE.
   *   release → clear, the CLEAR fails → detached at the hosting side but our row still names it; the
   *                                      operator retries, gets `gone`, and it converges. RECOVERABLE.
   *   clear → release, release FAILS  → attached at the hosting side with NO row anywhere. The
   *                                      operator's web person hits "already assigned to another
   *                                      project" weeks later and nothing explains why. UNRECOVERABLE.
   * ⚠️ `releaseDomain` treats a 404 as released, which is what makes the retry converge, and treats
   * missing credentials as a FAILURE — so a misconfigured environment cannot clear the row while the
   * domain stays attached.
   *
   * ⚠️ NO PLAN GATE, DELIBERATELY. Every other domain action is gated on `embed_schedule`; this one is
   * not, because an operator whose plan has lapsed must still be able to switch off a page that is
   * still serving. Gating removal behind the plan that pays for it is how a truck ends up unable to
   * stop something they no longer want.
   *
   * ⚠️ `embed_enabled` IS DELIBERATELY LEFT TRUE. It is what makes /api/embed/events return anything,
   * and its only reader is the custom-domain page — which now 404s, because the host resolves to no
   * truck. Clearing it would buy nothing and would have to be un-cleared on the next setup.
   */
  if (action === 'domain_turn_off') {
    const host = truck.custom_domain
    // Idempotent: nothing attached is the state this action exists to reach.
    if (!host) return NextResponse.json({ ok: true, alreadyOff: true })

    const release = await releaseDomain(host)
    if (!release.ok) {
      // 🔴 NOTHING IS WRITTEN. The row still names the domain, so a retry is a retry.
      console.error(`[domain_turn_off] release failed for ${host}: ${release.reason} — row kept`)
      const b = manageErrorBody(await truckLocale(), 'domain_turn_off_failed')
      return NextResponse.json({ ok: false, reason: release.reason, message: b.error, code: b.code, params: b.params }, { status: 200 })
    }

    const { error } = await supabase.from('trucks').update({
      custom_domain: null,
      custom_domain_verified_at: null,
      custom_domain_confirmed_at: null,
      custom_domain_setup_state: null,
      custom_domain_setup_started_at: null,
      custom_domain_last_checked_at: null,
      custom_domain_last_ok_at: null,
      custom_domain_last_seen_value: null,
    }).eq('id', truck.id)
    if (error) {
      console.error('[domain_turn_off] update failed after a successful release:', error.message)
      const b = manageErrorBody(await truckLocale(), 'domain_turn_off_failed')
      return NextResponse.json({ ok: false, reason: 'clear_failed', message: b.error, code: b.code, params: b.params }, { status: 500 })
    }
    return NextResponse.json({ ok: true, released: release.reason })
  }

  if (action === 'domain_send_instructions') {
    const to = typeof body.to === 'string' ? body.to.trim() : ''
    if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
      return refuse('domain_email_invalid', 400)
    }
    const address = truck.custom_domain
    if (!address) return refuse('domain_no_address', 400)

    // ── 🔴 THREE PER TRUCK PER ROLLING 24 HOURS. ───────────────────────────────────────────────────
    // The recipient stays CALLER-SUPPLIED because that is the requirement — the operator is emailing
    // their web person, an address we do not hold and could not look up. So the constraint is on the
    // VOLUME, not on the value. Sizing and the comparison with signupEmailRatelimit: lib/ratelimit.ts.
    // ⚠️ CHECKED BEFORE THE TWO OUTBOUND LOOKUPS BELOW, not just before the send, so a refused caller
    // costs us nothing at all rather than costing us the DNS and Vercel calls.
    // 🔴 LIMITER UNREACHABLE → FAIL CLOSED. A DELIBERATE EXCEPTION TO THIS REPO'S CONVENTION, and the
    // exception is argued rather than assumed. The four existing fail-open sites each justify their
    // direction by naming a control that survives the outage; apply that same test here and it gives the
    // opposite answer. This branch reaches A THIRD PARTY'S INBOX, from our domain, on a SHARED Brevo
    // allowance whose first casualty when exhausted is order confirmations for live trucks. An unmetered
    // path to someone else's inbox is the exact thing this bucket was added for, so losing the meter
    // must close the path, not open it.
    // ⚠️ 503, not 429: nothing was counted, so "too many requests" would be a lie about why.
    // 🔴 AND THE REFUSAL CARRIES A WAY THROUGH, which is what stops it being a dead end. The record
    // details are on screen with per-row Copy buttons (CustomDomainSetup.tsx:278), so an operator in a
    // hurry sends the same information themselves from their own address and loses nothing but our
    // formatting.
    let sendLimit: { success: boolean }
    try {
      sendLimit = await domainInstructionsRatelimit.limit(`instructions:${truck.id}`)
    } catch (err) {
      console.error(`[ratelimit] UNAVAILABLE limiter=domain-instructions key=instructions:${truck.id} — refusing (fail closed):`, err)
      // 🔴 RECORDED WHERE ABUSE IS READ, NOT ONLY IN A LOG LINE. A limiter outage and a limiter refusal
      // are the two reasons a send does not happen, and inferring the first from an ABSENCE of rows is
      // exactly the reading nobody does. Distinct action name so flapping Redis is countable next to the
      // sends themselves rather than mistaken for quiet.
      await logAction(supabase, {
        action: 'domain_send_instructions_limiter_unavailable',
        truckId: truck.id,
        afterState: { address, recipient_hash: pseudonymiseEmail(to), outcome: 'refused_fail_closed' },
        actor: { actorKind: requestingUserRole === 'owner' ? 'owner' : 'staff', actorId: requestingUserId, actorLabel: null },
        source: resolveActorSource(req, body),
      })
      return refuse('domain_send_unavailable', 503)
    }
    if (!sendLimit.success) {
      console.warn(`[ratelimit] REFUSED limiter=domain-instructions key=instructions:${truck.id} — returning 429`)
      return refuse('domain_send_limit', 429)
    }

    const cfg = await getDomainConfig(address)
    const target = cfg.ok ? cfg.recommendedCNAME : null
    if (!target) return refuse('domain_record_unreadable', 502)

    const dns = await detectDnsProvider(address)
    // Language Phase 1d Part 2: the email is in the truck's language (en-GB byte for byte for a UK truck).
    const mailLocale = await truckLocale()
    const verdict = checkSubdomain(address, mailLocale)
    const mail = domainInstructionsEmail({
      locale: mailLocale,
      truckName: truck.name,
      address,
      providerLabel: dns.provider?.label ?? null,
      rows: recordRows({
        locale: mailLocale,
        provider: dns.provider,
        subdomainLabel: verdict.ok ? verdict.subdomain : address,
        cnameTarget: target,
      }),
      // 🔴 THE SAME RECORD THE SCREEN RENDERS, AND THE ONLY PLACE THIS EMAIL LEARNS ANY STEPS.
      // `undefined` for a provider with no verified steps, which sends the email exactly as before.
      steps: dns.provider?.steps ?? null,
      operatorEmail: truck.contact_email ?? null,
    })
    try {
      // The existing Brevo path, and the sender is the TRUCK — see the embed wizard's note.
      await sendConfirmationEmail({ to, subject: mail.subject, html: mail.html, text: mail.text, senderName: truck.name })
    } catch (e) {
      console.error('[domain_send_instructions] send failed:', e instanceof Error ? e.message : String(e))
      return refuse('domain_send_failed', 502)
    }

    // ── 🔴 THE ADDRESS IS RECORDED, SO ABUSE IS VISIBLE AFTER THE FACT. ───────────────────────────
    // A rate limit caps the volume; it does not say WHERE the mail went. Without this, "why did this
    // inbox get our mail" has no answer and a limiter tuned wrong leaves no trace of what it allowed.
    // The existing append-only action_audit_log is the right home: free-text `action` by design, no
    // foreign keys, and it already carries the actor. NO MIGRATION IS NEEDED — the table is applied.
    //
    // 🔴 THE RECIPIENT IS PSEUDONYMISED, NOT STORED. An earlier pass wrote the raw address here and that
    // was wrong: it extended this module's stated no-identifiers rule and broke its verified-clean claim,
    // for a person who is not a user of this platform — the operator's web person — in a table that
    // NOTHING SWEEPS and that the anonymisation pass cannot reach inside.
    // ⚠️ CLUSTERING IS THE REQUIREMENT, READABILITY IS NOT. A keyed, normalised pseudonym still shows
    // forty sends to ONE inbox as forty rows sharing one value, which is the whole signal. Brevo holds
    // the address itself, and at three sends per truck per day that trail is short.
    // See lib/audit/pseudonymise.ts for why it is HMAC rather than a bare digest.
    //
    // ⚠️ BEST-EFFORT, AFTER the send. The mail has already left; failing the response now would tell
    // the operator it did not send when it did. `logAction` swallows and logs, which is the right
    // direction here (contrast logActionOrThrow, for actions that DESTROY evidence).
    await logAction(supabase, {
      action: 'domain_send_instructions',
      truckId: truck.id,
      afterState: { address, recipient_hash: pseudonymiseEmail(to), provider: dns.provider?.id ?? null },
      actor: {
        actorKind: requestingUserRole === 'owner' ? 'owner' : 'staff',
        actorId: requestingUserId,
        actorLabel: null,
      },
      source: resolveActorSource(req, body),
    })
    return NextResponse.json({ success: true })
  }

  // ── Settings › Where you trade (Phase 2D-1) ─────────────────────────────────────────────────────────
  // 🔴 ITS OWN ACTION, NOT update_settings: the town and the zone are checked TOGETHER against the truck's own
  // country (zone in its list, a town given) by lib/trade-area.ts — the check signup runs — and written
  // together; only the columns that check returns are written (a stray travel_radius_km is ignored). The COUNTRY is never written here: it is tied to the truck's
  // card payments and cannot change. A zone the country does not offer is refused in words.
  /* ── 🔴 MANAGE › PAYMENTS › "Tax, tips and fees" (Phase 3 screens) ──────────────────────────────────────
   * The truck's ONE sales tax rate, its tips switch and its own online service fee. Every value is checked
   * by lib/charge-settings.ts — the same function the card runs — against the truck's country: the rate
   * 0–20 % with up to 3 decimals, and the fee only where the country allows one, the truck keeps it, and
   * each part is within the country's maximum. Nothing is written for a refused save.
   * ⚠️ OWNER ONLY, like the Payments tab that shows it (and admins). Money settings are not a manager's. */
  if (action === 'update_charges') {
    if (requestingUserRole !== 'owner' && !requestingIsAdmin) {
      return await refuse('charges_owner_only', 403)
    }
    const cs = await countrySettingsForTruck(truck)
    const { checkChargeSettings } = await import('@/lib/charge-settings')
    const { formatMinor } = await import('@/lib/money-format')
    const fmt = { currency: cs.menuCurrency ?? cs.currency, locale: cs.locale }   // world-countries-5: the truck's own (menu) money
    const input: Record<string, unknown> = {}
    for (const k of ['taxRate', 'tippingEnabled', 'serviceFeeEnabled', 'serviceFeePct', 'serviceFeeFixed']) if (k in body) input[k] = body[k]
    const r = checkChargeSettings(input, cs, m => formatMinor(m, fmt))
    // Language Phase 1d Part 2: the refusal's code and values (lib/charge-settings.ts), worded in the truck's language.
    if (!r.ok) return await refuse(r.code, 400, r.params)
    const { data, error } = await supabase.from('trucks').update(r.values).eq('id', truck.id)
      .select('tax_rate_milli, tipping_enabled, service_fee_enabled, service_fee_bps, service_fee_fixed_minor').single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, truck: data })
  }

  /* ── france-vat-1: PAYMENTS › ITEM RATES ──────────────────────────────────────────────────────────────────────────────────
   * get_item_rates: the truck's dishes, grouped by category in menu order, each with its own rate (NULL = the default).
   * set_item_rates: { rates: [{ id, rate }] } — only the CHANGED dishes, `rate` in thousandths of a percent (0–30 %) or null for
   * "Default". Every id must be one of this truck's dishes; anything else refuses the whole save and writes nothing.
   * The owner only (an admin too), exactly as update_charges. */
  if (action === 'get_item_rates' || action === 'set_item_rates') {
    if (requestingUserRole !== 'owner' && !requestingIsAdmin) {
      return await refuse('charges_owner_only', 403)
    }
    const readRates = async () => {
      const [{ data: cats, error: cErr }, { data: rows, error: iErr }] = await Promise.all([
        supabase.from('menu_categories').select('id, name, sort_order').eq('truck_id', truck.id),
        supabase.from('menu_items_db').select('id, name, category_id, sort_order, is_active, tax_rate_milli').eq('truck_id', truck.id),
      ])
      if (cErr || iErr) throw new Error((cErr || iErr)!.message)
      return {
        categories: ((cats ?? []) as { id: string; name: string; sort_order: number | null }[])
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))
          .map(c => ({ id: c.id, name: c.name })),
        items: ((rows ?? []) as { id: string; name: string; category_id: string | null; sort_order: number | null; is_active: boolean | null; tax_rate_milli: number | null }[])
          .filter(r => r.is_active !== false)
          .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name))
          .map(r => ({ id: r.id, name: r.name, category_id: r.category_id, tax_rate_milli: r.tax_rate_milli ?? null })),
      }
    }
    if (action === 'set_item_rates') {
      const { MAX_RATE_MILLI } = await import('@/lib/charge-settings')
      const list = Array.isArray(body.rates) ? body.rates as { id?: unknown; rate?: unknown }[] : null
      if (!list || list.length === 0) return await refuse('charges_nothing_to_save', 400)
      const changes = new Map<string, number | null>()
      for (const c of list) {
        const id = typeof c?.id === 'string' ? c.id : ''
        const rate = c?.rate === null ? null : (typeof c?.rate === 'number' && Number.isSafeInteger(c.rate) && c.rate >= 0 && c.rate <= MAX_RATE_MILLI ? c.rate : undefined)
        if (!id) return await refuse('charges_items_invalid', 400)
        if (rate === undefined) return await refuse('charges_rate_range', 400)
        changes.set(id, rate)
      }
      const { data: own, error: oErr } = await supabase.from('menu_items_db').select('id').eq('truck_id', truck.id).in('id', [...changes.keys()])
      if (oErr) return NextResponse.json({ error: oErr.message }, { status: 500 })
      if ((own ?? []).length !== changes.size) return await refuse('charges_items_invalid', 400)
      // One write per distinct rate — the changed dishes only, always scoped to this truck.
      const byRate = new Map<string, { rate: number | null; ids: string[] }>()
      for (const [id, rate] of changes) {
        const k = rate === null ? 'none' : String(rate)
        const g = byRate.get(k); if (g) g.ids.push(id); else byRate.set(k, { rate, ids: [id] })
      }
      for (const g of byRate.values()) {
        const { error } = await supabase.from('menu_items_db').update({ tax_rate_milli: g.rate }).eq('truck_id', truck.id).in('id', g.ids)
        if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      }
    }
    try { return NextResponse.json({ ok: true, ...(await readRates()) }) }
    catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 }) }
  }

  /* ── france-records-1: SETTINGS › BUSINESS DETAILS ─────────────────────────────────────────────────────────────────────────────────
   * The owner (or an admin) only — the rule update_settings applies to its sensitive fields. lib/business-details.ts checks each field
   * against the truck's country (SIREN/SIRET with Luhn in France, the 8-character company number in GB, an EU VAT number's format) and
   * returns only the columns the request named; a blank box clears its column. The change goes to action_audit_log (no customer data). */
  if (action === 'update_business_details') {
    if (requestingUserRole !== 'owner' && !requestingIsAdmin) return await refuse('business_owner_only', 403)
    const { checkBusinessDetails } = await import('@/lib/business-details')
    const input: Record<string, unknown> = {}
    for (const k of ['legalName', 'registeredAddress', 'registrationNumber', 'vatNumber', 'vatRegime']) if (k in body) input[k] = body[k]
    const r = checkBusinessDetails(input, (truck as { country?: string | null }).country)
    if (!r.ok) return await refuse(r.code, 400, r.params)
    const { data, error } = await supabase.from('trucks').update(r.values).eq('id', truck.id)
      .select('legal_name, registered_address, registration_number, vat_number, vat_regime').single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const { logAction } = await import('@/lib/audit/actionAudit')
    await logAction(supabase, { action: 'business_details_saved', truckId: truck.id, afterState: { fields: Object.keys(r.values) },
      actor: { actorKind: requestingUserRole === 'owner' ? 'owner' : 'unknown', actorId: null, actorLabel: requestingIsAdmin ? 'admin' : null }, source: 'web' })
    return NextResponse.json({ ok: true, truck: data })
  }

  /* ── france-records-1: REPORTS › DAILY TOTALS BY VAT RATE ────────────────────────────────────────────────────────────────────────────
   * { from, to } (YYYY-MM-DD, the truck's calendar). The orders PLACED in the period, the refunds MADE in it, and the cancellations in it
   * (an order taken and then cancelled with no refund row — lib/accounts/daily-totals.ts has the rules); the screen builds the file.
   * Never for staff, like the accountant's card. Read in pages (the API's 1,000-row cap). */
  if (action === 'get_daily_totals') {
    if (requestingUserRole === 'staff') return await refuse('business_owner_only', 403)
    const from = String(body.from ?? ''), to = String(body.to ?? '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) return NextResponse.json({ error: 'bad period' }, { status: 400 })
    const tz = await truckTimeZone(truck)
    const startIso = new Date(instantOfLocal(from, '00:00', tz)).toISOString()
    const endIso = new Date(instantOfLocal(addDaysYmd(to, 1), '00:00', tz)).toISOString()
    try {
      // till-pack-4: the rows come from the ONE loader the till's day close uses too (lib/accounts/daily-inputs.ts), so the file and the Z
      // read the same rows; it adds the orders SERVED in the period (event_date — Q3: a pre-order counts on its trading day).
      const { orders, payments, cancelledAt } = await loadDailyInputs(supabase, { truckId: truck.id, startIso, endIso, from, to })
      const rules = await loadChargeRules(truck)
      return NextResponse.json({ ok: true, orders, payments, cancelledAt, tax: { inclusive: rules.taxInclusive, rateMilli: rules.taxRateMilli ?? null }, timeZone: tz, from, to })
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
    }
  }


  if (action === 'update_trade_area') {
    const cs = await countrySettingsForTruck(truck)
    const r = checkTradeArea(body, cs)
    if (!r.ok) return NextResponse.json(tradeAreaErrorBody(await truckLocale(), r), { status: 400 })
    // address-formats-2: a region code the pre-migration two-letter CHECK would refuse ("NSW") goes in its own update.
    const split = splitRegionCodeWrite(r.values)
    const written = await supabase.from('trucks').update(split.main).eq('id', truck.id).select().single()
    let data = written.data
    if (written.error) {
      console.error('[update_trade_area] write failed:', written.error.message)
      return await refuse('settings_save_failed', 400)
    }
    if (split.after) {
      const rc = await supabase.from('trucks').update({ base_region_code: split.after }).eq('id', truck.id).select().single()
      if (rc.error) console.warn('[update_trade_area] base_region_code not saved (migration 20261030_address_suburb_region not applied?):', rc.error.message)
      else data = rc.data
    }
    // The zone may have moved, so the truck's clock settings go back with it (as the GET builds them).
    return NextResponse.json({ truck: { ...data, time: await truckTimeSettings(data as { timezone?: string | null; country?: string | null }) } })
  }

  if (action === 'update_settings') {
    // ALLOWLIST the writable columns (mirrors update_truck below) so ONE unknown / schema-drifted
    // field can never poison the whole multi-field UPDATE. (The trucks.website incident: `website`
    // wasn't a column, so PostgREST 400'd the entire statement, silently reverting cuisine/contact/
    // social together. saveFormField also spreads the full truck form — id, dashboard_token, plan,
    // etc. — which the allowlist now drops instead of attempting to write.) Only keys PRESENT in the
    // body are written, so a partial save never nulls omitted fields.
    const ALLOWED = [
      'name', 'description', 'cuisine_type', 'contact_email', 'contact_phone',
      'social_instagram', 'social_facebook', 'auto_accept', 'logo_storage_path',
      'website', 'allergen_info_url', 'allergen_info_text', 'allergen_display_mode', 'truck_emoji',
      // Customer-facing WhatsApp (the phone number, when the operator ticks "this number is on
      // WhatsApp") + the tick flag. SEPARATE from whatsapp_sender (Auto-replies/Connect) — not written here.
      'whatsapp', 'phone_is_whatsapp',
      // Per-truck sound policy (jsonb: which sounds fire). REQUIRED here or the write is silently dropped.
      'sound_config',
      // allergen-kitchen-1 (13 November 2026): the allergens the truck ADDS to its kitchen list, and the time the owner confirmed
      // "the allergens for each dish are correct". Owner/admin only (the same gate as every allergen field, below).
      'allergen_kitchen_extra', 'allergens_confirmed_at',
    ]
    const safeData: Record<string, unknown> = Object.fromEntries(
      Object.entries(body).filter(([key, val]) => ALLOWED.includes(key) && val !== undefined)
    )
    // allergen-kitchen-1: the kitchen list keeps only labels in the truck's country list (lib/allergen-kitchen.ts onlyListed — a
    // dietary tag or a generic never gets in), and the confirmation is stamped with the SERVER's clock: the body only says "yes".
    if ('allergen_kitchen_extra' in safeData) {
      let set: AllergenSet = 'uk14'
      try { set = (await countrySettingsForTruck(truck)).allergenSet } catch { /* the UK list, as every allergen reader falls back */ }
      safeData.allergen_kitchen_extra = onlyListed(Array.isArray(safeData.allergen_kitchen_extra) ? safeData.allergen_kitchen_extra : [], set)
    }
    if ('allergens_confirmed_at' in safeData) {
      if (safeData.allergens_confirmed_at) safeData.allergens_confirmed_at = new Date().toISOString()
      else delete safeData.allergens_confirmed_at
    }
    if (Object.keys(safeData).length === 0) {
      return NextResponse.json({ truck: null })
    }
    // (A)+(B): the allergen card + display-mode are allergen writes. Gate non-owner/admin when one
    // CHANGES (a manager saving contact/social via the same action is unaffected); log each as card_save.
    const ALLERGEN_SETTING_KEYS = ['allergen_info_url', 'allergen_info_text', 'allergen_display_mode']
    const touchedAllergenKeys = ALLERGEN_SETTING_KEYS.filter(k => k in safeData && (safeData as any)[k] !== (truck as any)[k])
    // allergen-kitchen-1: the kitchen list (when it CHANGES) and the confirmation (always a new time) are allergen writes too.
    const kTruck = truck as { allergen_kitchen_extra?: unknown; allergens_confirmed_at?: string | null }
    const prevKitchen = Array.isArray(kTruck.allergen_kitchen_extra) ? kTruck.allergen_kitchen_extra as string[] : []
    const kitchenChanged = 'allergen_kitchen_extra' in safeData && !arrEq(safeData.allergen_kitchen_extra as string[], prevKitchen)
    const kitchenConfirmed = 'allergens_confirmed_at' in safeData
    if ((touchedAllergenKeys.length || kitchenChanged || kitchenConfirmed) && !canEditAllergens) return allergenForbidden()
    // allergen-card-country (21 October 2026): an allergen card ON ITS OWN is refused where the truck's country does not
    // allow it (country_settings.allergen_card_only_allowed — off for Ireland, whose law needs allergens per dish). Only a
    // CHANGE to 'card' is refused: Manage's settings save sends the whole form, and a truck already on 'card' must still
    // save its other settings (it is shown per dish on its order page — /api/menu). A country that cannot be read refuses
    // nothing new (the save behaves as it always did).
    if (touchedAllergenKeys.includes('allergen_display_mode') && (safeData as Record<string, unknown>).allergen_display_mode === 'card') {
      let cardAllowed = true
      try { cardAllowed = (await countrySettingsForTruck(truck)).allergenCardOnlyAllowed !== false } catch { cardAllowed = true }
      if (!cardAllowed) return await refuse('allergen_card_not_allowed', 400)
    }
    const { data, error } = await supabase.from('trucks').update(safeData).eq('id', truck.id).select().single()
    if (error) {
      // Log the real cause server-side (schema drift, constraint, etc.); show the operator a clear,
      // non-cryptic message instead of the raw "column ... does not exist".
      console.error('[update_settings] write failed:', error.message, '| fields:', Object.keys(safeData).join(', '))
      return await refuse('settings_save_failed', 400)
    }
    await logAllergenChanges(supabase, [
      ...touchedAllergenKeys.map(k => ({
        ...actor, truck_id: truck.id, item_id: null, change_type: 'card_save' as const, field: 'card' as const,
        old_value: (truck as any)[k] ?? null, new_value: (safeData as any)[k] ?? null,
      })),
      ...(kitchenChanged ? [{ ...actor, truck_id: truck.id, item_id: null, change_type: 'kitchen_edit' as const, field: 'kitchen' as const,
        old_value: tagJson(prevKitchen), new_value: tagJson(safeData.allergen_kitchen_extra as string[]) }] : []),
      ...(kitchenConfirmed ? [{ ...actor, truck_id: truck.id, item_id: null, change_type: 'kitchen_confirm' as const, field: 'kitchen' as const,
        old_value: kTruck.allergens_confirmed_at ?? null, new_value: String(safeData.allergens_confirmed_at) }] : []),
    ])
    return NextResponse.json({ truck: data })
  }

  // ── IMAGE UPLOAD URL ──────────────────────────────────────
  if (action === 'get_upload_url') {
    const { filename, content_type } = body
    const path = `${truck.id}/${Date.now()}-${filename}`
    const { data, error } = await supabase.storage.from('truck-media').createSignedUploadUrl(path)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ upload_url: data.signedUrl, path })
  }

  // ── UPDATE TRUCK (KDS / operational fields) ──────────────────
  // ⚠️ GATING STATE IS DELIBERATELY ABSENT — DO NOT RE-ADD `plan`, `trial_expires_at` OR `feature_overrides`.
  // This route authenticates on `dashboard_token` ALONE (no session required — see getTruck above), so
  // EVERY key on this allowlist is writable by any holder of the token. Those three fields ARE the paid-
  // feature gate — they are the exact inputs to canAccess(feature, featureOverrides)
  // — so putting them here let a token holder grant themselves the product:
  //   • `plan` / `trial_expires_at` — set your own tier and your own trial expiry.
  //   • `feature_overrides` — worse, because canAccess checks it FIRST and it wins over BOTH the plan and
  //     the expiry (lib/features.ts: `if (feature in featureOverrides) return featureOverrides[feature] === true`),
  //     so an EXPIRED trial could re-grant itself every paid feature one key at a time.
  // All three are admin-owned. Their home is `/api/admin` (POST, `verifyAdmin` = Supabase session →
  // `operators.is_admin`), which is what the admin console already posts to — the console's plan/trial
  // chips and per-feature override tickboxes all write there. Nothing ever wrote them through this path.
  // The rule: gating state is never writable by a credential the gated party holds.
  if (action === 'update_truck') {
    // ⚠️ 'add_order_layout' WAS ON THIS LIST AND WAS REMOVED, 14 August 2026 — NOT AN OVERSIGHT.
    // Its only writer moved to DASHBOARD → Settings, which writes trucks columns through bespoke
    // one-column actions (`set_add_order_layout`, app/api/dashboard/action/route.ts) rather than
    // through here, so after the move nothing posted the key to update_truck and the entry was
    // unreachable. Grep-verified before removal.
    // 🔴 RE-ADD IT BEFORE PUTTING ANY MANAGE CONTROL FOR IT BACK: the filter below drops unlisted keys
    // SILENTLY, so a control without the entry appears to save, returns {ok:true}, and writes nothing.
    const allowed = ['crew_mode', 'kds_mode', 'display_mode', 'extra_wait_mins', 'paused_until', 'whatsapp_sender', 'preferred_contact_method', 'allow_customer_cancellation', 'cancellation_cutoff_mins', 'default_auto_open', 'default_auto_close', 'qr_code_style', 'scraper_preference', 'schedule_url', 'scraper_rule', 'preorders_enabled', 'preorder_deadline_type', 'preorder_deadline_value', 'preorder_past_action', 'preorder_open_rule', 'truck_order_email_enabled', 'setup_step', 'show_paid_step', 'takes_cash', 'completion_presses', 'whatsapp_monthly_reply_limit',
      // delivery-1: Settings › Delivery (validated below; the table's CHECK trucks_delivery_chk is the backstop).
      ...DELIVERY_TRUCK_KEYS]
    const safeData = Object.fromEntries(
      Object.entries(body.data || {}).filter(([key]) => allowed.includes(key))
    )

    // ── 🔴 THE FIRST VALUE VALIDATION ON THIS ROUTE, AND IT NEEDED TO BE ────────────────────────────
    // Every other key here is a free-text or boolean field where any value is a legitimate (if odd)
    // choice. This one has a DATABASE CHECK behind it, so an unlisted number would come back as a raw
    // Postgres 23514 rendered straight into a toast — a constraint name where a sentence should be.
    // ⚠️ THE CHECK STAYS AS THE BACKSTOP. This is not a replacement for it: this is the layer that can
    // say something useful, and the constraint is the one that cannot be bypassed.
    // 🔴 THE TWO COLLECTION INTERVALS — validated here for the same reason the reply limit is: both
    // columns carry a DATABASE CHECK (20260916_collection_intervals), so an unlisted value would come
    // back as a raw 23514. This layer says the sentence; the CHECK is the backstop. Both must be one of
    // INTERVAL_CHOICES; a null is refused (the UI never sends one — "Every 5 minutes" sends 5).
    if ('whatsapp_monthly_reply_limit' in safeData && !isMonthlyReplyLimit(safeData.whatsapp_monthly_reply_limit)) {
      return refuse('wa_monthly_limit_choices', 400, { choices: MONTHLY_REPLY_LIMIT_CHOICES.join(', ') })
    }
    // ── delivery-1: THE DELIVERY SETTINGS. Whole numbers in range or null where the setting is optional; anything else is refused
    // with one sentence ("Check this value.") naming the field, never a raw 23514. Turning delivery ON needs the plan's 'delivery'
    // (plan_features via truckCan — the same refusal every other gated control gets); turning it OFF is always allowed.
    for (const key of DELIVERY_TRUCK_KEYS) {
      if (!(key in safeData)) continue
      const v = deliveryValue(key, safeData[key])
      if (v === INVALID) return NextResponse.json({ error: translatorFor(await truckLocale(), 'delivery')('settings.invalid'), field: key }, { status: 400 })
      safeData[key] = v
    }
    if (safeData.delivery_on === true) {
      const refused = await gateFeature('delivery')
      if (refused) return refused
    }
    const { error } = await supabase.from('trucks').update(safeData).eq('id', truck.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ ok: true })
  }

  /* ── delivery-1 (15 December 2026): WHAT SETTINGS › DELIVERY NEEDS TO SAY, READ ONLY. Card payments ready (the menu API's own
   * rule, lib/delivery/server cardReadyFor), the delivery orders still open (for the turn-off question), and where the next event
   * is ("Next: venue, town"). Never fatal: an unread part comes back as its safe value. */
  if (action === 'delivery_status') {
    let cardReady = false, open = 0
    let next: { venue: string | null; town: string | null; date: string | null } | null = null
    try { cardReady = await cardReadyFor(supabase, truck as DeliveryTruck) } catch { cardReady = false }
    try { open = await openDeliveryCount(supabase, truck.id) } catch { open = 0 }
    try {
      const tz = await truckTimeZone(truck)
      const today = getLocalDateInTz(tz)
      const nowMins = getNowMinsInTz(tz)
      const { data: evs } = await supabase.from('truck_events')
        .select('venue_name, town, event_date, start_time, end_time, status')
        .eq('truck_id', truck.id).gte('event_date', addDaysYmd(today, -1)).in('status', ['confirmed', 'open'])
        .order('event_date', { ascending: true }).order('start_time', { ascending: true }).limit(10)
      // Upcoming or running, and not one that already finished earlier today.
      const ev = (evs || []).find(e => isUpcomingOrRunning(e as { event_date: string | null; start_time?: string | null; end_time?: string | null }, today, nowMins)
        && !(e.event_date === today && !crossesMidnightOf(e.start_time as string | null, e.end_time as string | null) && typeof e.end_time === 'string' && toMins(e.end_time) <= nowMins))
      if (ev) next = { venue: (ev.venue_name as string | null) ?? null, town: (ev.town as string | null) ?? null, date: (ev.event_date as string | null) ?? null }
    } catch { next = null }
    // delivery-2: is the country's address lookup ready (GB: postcodes.io; elsewhere: the Google key)? When not, the card says
    // "Delivery isn't available in your country yet." and shows nothing else.
    return NextResponse.json({ cardReady, open, next, lookupReady: lookupReady((truck as { country?: string | null }).country) })
  }


  // ── 🔴 DISCONNECT WHATSAPP ───────────────────────────────────────────────────────────────────────
  // Same token scoping as every other write here: `getTruck(token)` resolved the truck above and every
  // statement below is `.eq('truck_id', truck.id)`. A token holder cannot name another truck.
  //
  // 🔴 IT NEVER CALLS `/{phone_number_id}/deregister`, AND THERE IS NO BRANCH THAT COULD. For a
  // coexistence truck the number is their own, working in the WhatsApp Business app; deregistering it
  // would break the phone they answer customers on in order to tidy up our side. Disconnect removes OUR
  // access. The operation list comes from `planDisconnect`, whose type has no deregister member.
  //
  // ⚠️ IT NEVER TOUCHES `trucks.phone_number_id` OR `trucks.whatsapp_sender`. test-truck holds Meta's
  // test number in the former and it must survive; the latter is the webhook's sender fallback and
  // customer-email contact value.
  if (action === 'disconnect_whatsapp') {
    // Gated exactly like the signup route — the UI hides the link, but the UI is not the enforcement.
    if (!WHATSAPP_LIVE && !hasWhatsAppSetupPreview(truck.feature_overrides)) {
      return refuse('wa_not_available', 403)
    }

    const { data: row } = await supabase
      .from('whatsapp_connections')
      .select('truck_id, waba_id, access_token_ciphertext, token_expires_at, token_revoked_at')
      .eq('truck_id', truck.id)
      .maybeSingle()

    // 🔴 "USABLE" IS DECIDED BY THE SAME RULES THE SEND PATH USES — present, not revoked, not expired,
    // and it must actually decrypt. Deciding it here rather than inside the plan keeps the plan pure.
    let token: string | null = null
    if (row?.access_token_ciphertext && !row.token_revoked_at) {
      const exp = row.token_expires_at ? Date.parse(row.token_expires_at as string) : NaN
      if (!Number.isNaN(exp) && exp > Date.now()) {
        try { token = decryptToken(row.access_token_ciphertext as string) } catch { token = null }
      }
    }

    const plan = planDisconnect({
      connection: row ? { wabaId: (row.waba_id as string | null) ?? null } : null,
      tokenUsable: !!token,
    })

    if (plan.alreadyDisconnected) {
      // Idempotent: the operator's intent is already satisfied.
      console.info('[manage] disconnect_whatsapp', { truck_id: truck.id, outcome: 'already_disconnected' })
      return NextResponse.json({ ok: true, unsubscribed: true, alreadyDisconnected: true })
    }

    let unsubscribed = false
    for (const op of plan.ops) {
      if (op.kind === 'unsubscribe_app') {
        try {
          const res = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(op.wabaId)}/subscribed_apps`,
            { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
          )
          unsubscribed = res.ok
        } catch {
          unsubscribed = false
        }
      } else {
        // 🔴 ALWAYS, EVEN WHEN META REFUSED. The operator asked us to stop; keeping the row would keep
        // replies going out on a connection they have disowned. Removing it deletes the stored key too —
        // the ciphertext lives on this row and nowhere else.
        const del = await supabase.from('whatsapp_connections').delete().eq('truck_id', truck.id)
        if (del.error) {
          console.error('[manage] disconnect_whatsapp', { truck_id: truck.id, outcome: 'row_delete_failed' })
          return refuse('wa_disconnect_failed', 500)
        }
      }
    }

    // ⚠️ TRUCK ID AND OUTCOME ONLY. No WABA id, no token, no number.
    console.info('[manage] disconnect_whatsapp', { truck_id: truck.id, outcome: unsubscribed ? 'unsubscribed' : 'row_deleted_meta_not_reached' })
    return NextResponse.json({ ok: true, unsubscribed, alreadyDisconnected: false })
  }

  // ── TEAM CRUD ─────────────────────────────────────────────────
  if (action === 'get_team') {
    const { data, error } = await supabase
      .from('truck_users')
      .select(`
        id, email, name, role, accepted_at, auth_user_id,
        truck_user_vans (
          van_id,
          truck_vans ( name )
        )
      `)
      .eq('truck_id', truck.id)
      .order('created_at', { ascending: true })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const members = (data || []).map((m: any) => ({
      id: m.id,
      email: m.email,
      name: m.name,
      role: m.role,
      accepted_at: m.accepted_at,
      auth_user_id: m.auth_user_id,
      van_names: (m.truck_user_vans || []).map((tuv: any) => tuv.truck_vans?.name).filter(Boolean),
    }))
    return NextResponse.json({ members })
  }

  if (action === 'invite_member') {
    const { name, email, role, van_ids } = body
    if (!email?.trim()) return refuse('email_required', 400)
    const { data: member, error } = await supabase
      .from('truck_users')
      .insert({ truck_id: truck.id, email: email.trim().toLowerCase(), name: name?.trim() || null, role })
      .select('id, email, name, role, accepted_at')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (van_ids?.length > 0) {
      await supabase.from('truck_user_vans').insert(
        van_ids.map((van_id: string) => ({ truck_user_id: member.id, van_id }))
      )
    }
    return NextResponse.json({ ok: true, member: { ...member, van_names: [] } })
  }

  if (action === 'update_member') {
    if (requestingUserRole === 'staff') {
      const { data: selfRow } = await supabase
        .from('truck_users')
        .select('id')
        .eq('auth_user_id', requestingUserId!)
        .eq('truck_id', truck.id)
        .single()
      if (!selfRow || selfRow.id !== body.memberId) {
        return refuse('insufficient_permissions', 403)
      }
    }
    if (requestingUserRole === 'manager') {
      const { data: target } = await supabase
        .from('truck_users')
        .select('role')
        .eq('id', body.memberId)
        .single()
      if (target?.role !== 'staff') {
        return refuse('managers_edit_staff_only', 403)
      }
    }

    const { memberId, name, role, van_ids } = body
    const { error } = await supabase
      .from('truck_users')
      .update({ name: name?.trim() || null, role })
      .eq('id', memberId)
      .eq('truck_id', truck.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    await supabase.from('truck_user_vans').delete().eq('truck_user_id', memberId)
    if (van_ids?.length > 0) {
      await supabase.from('truck_user_vans').insert(
        van_ids.map((van_id: string) => ({ truck_user_id: memberId, van_id }))
      )
    }
    return NextResponse.json({ ok: true })
  }

  if (action === 'remove_member') {
    const { memberId } = body
    const { error } = await supabase
      .from('truck_users')
      .delete()
      .eq('id', memberId)
      .eq('truck_id', truck.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  // ── VAN CRUD ──────────────────────────────────────────────────
  if (action === 'get_vans') {
    const { data, error } = await supabase
      .from('truck_vans')
      // ⚠️ NAMED SELECT — `buzzer_count` is added by 20260803_buzzer_settings.sql. A named select over
      // a column PostgREST cannot see returns 42703 and fails the whole statement, which here means
      // Manage → Settings renders no vans at all. Apply the migration BEFORE deploying.
      // 🔴 THE INTERVAL COLUMNS ARE DELIBERATELY NOT NAMED HERE. This is the HEAD column list, and it
      // must stay that way. PostgREST fails the WHOLE statement with 42703 when one named column does
      // not exist, so adding a new column here does not degrade one field — it returns NO VANS, and
      // with them no Kitchen capacity box, no offline protection, no buzzers, no display settings.
      // OBSERVED on localhost, 17 September 2026, for exactly that reason. Deployed ahead of its
      // migration it would have hidden Pizzeria Gusto's only van from its own operator.
      // ⚠️ THE SAME TRAP STILL APPLIES TO buzzer_count (20260803) AND TO ANY FUTURE COLUMN: a setting
      // whose column may not exist yet belongs in a SEPARATE, probed read — see below — not here.
      .select('id, truck_id, name, kds_token, active, auto_pause_on_offline, offline_protection_mode, offline_auto_reject_mins, show_cooking_step, order_ready_enabled, display_layout, split_screen, kitchen_capacity, capacity_window_mins, buzzer_count')
      .eq('truck_id', truck.id)
      .eq('active', true)
      .order('created_at', { ascending: true })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    // The intervals, SEPARATELY and tolerantly. `ok: false` ⇒ the columns could not be read at all;
    // every van still comes back, at the values every van holds anyway (5 / null), and the client is
    // told so it can say the setting is unavailable rather than silently showing a wrong default.
    const intervals = await readVanIntervalsForTruck(supabase, truck.id)
    const vans = (data || []).map(v => {
      const iv = intervals.byVanId.get((v as { id: string }).id)
      return {
        ...v,
        collection_interval_mins: iv ? iv.customer : DEFAULT_INTERVAL,
        // 🔴 THE RAW STORED OVERRIDE, never the resolved `truck`. The tickbox is derived from this
        // being non-null, and an override deliberately set EQUAL to the customer value is still an
        // override — deriving it from `truck !== customer` would untick the box on the next load.
        operator_collection_interval_mins: iv ? iv.rawOverride : null,
      }
    })
    /* ══ 🔴 THE PER-VAN CATEGORY SETTINGS AND THE "SAME AS VAN 1" SWITCH ════════════════════
     * ⚠️ TWO SEPARATE, PROBED READS — the rule stated on the named select above: a table or column
     * that may not exist yet must not be able to fail the statement that returns the vans, or an
     * operator would lose sight of their own vans the moment this shipped ahead of its migration.
     * Both degrade to "no per-van rows, every switch off", which is exactly the pre-migration truth.
     * 🔴 `firstVanId` IS COMPUTED FROM THE LIST THIS HANDLER JUST ORDERED, so the switch's label names
     * the van at the top of the operator's own list and cannot drift from it. */
    const vanCats = await readVanCategorySettingsForTruck(supabase, truck.id)
    const sameAs = await readVanSameAsFirst(supabase, truck.id)
    /* 🔴 A THIRD PROBED READ, FOR THE SAME REASON (5 October 2026). `truck_vans.takes_cash` is added
     * by 20261012; naming it on the select above would empty the van list on a 42703, and Settings
     * draws every van from that list. Its failure is an empty map, which every caller reads as "every
     * van follows the truck" — today's truth for every van in the table. See lib/payments/van-cash.ts. */
    const vanCash = await readVanTakesCashForTruck(supabase, truck.id)
    const vansOut = vans.map(v => ({
      ...v,
      categorySettings: vanCats.byVanId.get((v as { id: string }).id) ?? [],
      same_as_first_van: sameAs.byVanId.get((v as { id: string }).id) ?? false,
      /* 🔴 THE RAW NULLABLE VALUE, NOT A RESOLVED BOOLEAN. `null` means "follow `trucks.takes_cash`",
       * and Settings has to be able to show that state rather than a flattened true/false — otherwise
       * a van that follows the truck would look like a van that had chosen the truck's value, and
       * changing the truck would appear not to work. `resolveVanTakesCash` does the flattening where
       * it is drawn. */
      takes_cash: vanCash.byVanId.get((v as { id: string }).id) ?? null,
      /* 🔴 THE CAPACITY SWITCH, SENT ALONGSIDE (October 2026). Menu › Kitchen capacity owns it and
       * Settings › Truck settings owns the other; they are two columns because a truck must be able
       * to give Van 2 the same service settings and a different kitchen. `readVanSameAsFirst` falls
       * the capacity flag back to the OLD one when the column is absent, so a deploy ahead of
       * 20261010 shows every van exactly the switch it has today. */
      capacity_same_as_first_van: sameAs.capacityByVanId.get((v as { id: string }).id) ?? false,
    }))
    return NextResponse.json({
      vans: vansOut,
      intervalsAvailable: intervals.ok,
      // The first van, by the ONE rule (oldest active). The client renders the switch on every van but
      // this one, and labels it with this van's name.
      firstVanId: firstVanId(vans as Array<{ id: string; active?: boolean | null; created_at?: string | null }>)
        ?? (vans[0] as { id?: string } | undefined)?.id ?? null,
      perVanCategoriesAvailable: vanCats.ok && sameAs.ok,
      /* 🔴 FALSE ⇒ 20261012 IS NOT APPLIED, and the per-van cash control is NOT drawn — the truck-level
       * one stays. A switch that cannot store anything is worse than no switch: the operator would set
       * it, see it save, and the hatch would go on using the truck value. */
      vanCashAvailable: vanCash.ok,
    })
  }

  // ── 🔴 THIS DESTRUCTURE IS AN ALLOWLIST, AND IT DROPS SILENTLY. ────────────────────────────────
  // A key that is not named on the line below never reaches `updates`, the UPDATE still succeeds with
  // whatever remains, and the handler returns { ok: true }. The toggle animates, the toast says saved,
  // and nothing was written — with no error anywhere. This is the same failure class as update_truck's
  // array allowlist (:854), which carries the same warning. ADD NEW SETTINGS IN BOTH PLACES:
  // here AND in get_vans' named select above, or the value writes but never reads back.
  if (action === 'update_van_settings') {
    const { vanId, autoPauseOnOffline, offlineProtectionMode, offlineAutoRejectMins, show_cooking_step, order_ready_enabled, kitchen_capacity, capacity_window_mins, buzzer_count, collection_interval_mins, operator_collection_interval_mins, takes_cash } = body
    const updates: Record<string, unknown> = {}
    // Written in their OWN statement — see the two-statement note at the write below.
    const intervalUpdates: Record<string, unknown> = {}
    if (autoPauseOnOffline !== undefined) updates.auto_pause_on_offline = autoPauseOnOffline
    // The MODE beside the switch. Validated to the same vocabulary as the DB CHECK so a bad value is a
    // dropped field rather than a 23514 — and an absent field is untouched, per this handler's rule.
    if (offlineProtectionMode === 'pause' || offlineProtectionMode === 'no_auto_accept') updates.offline_protection_mode = offlineProtectionMode
    // The auto-reject delay beside the mode. 🔴 NULL IS A REAL VALUE HERE AND MEANS OFF, so this is
    // `!== undefined` like buzzer_count and NOT a truthiness test — a truthy read would make "Off"
    // unwritable and an operator could never turn it back off. Range-checked to the same 5-30 the DB
    // CHECK enforces, so a bad number is a dropped field rather than a 23514.
    if (offlineAutoRejectMins !== undefined) {
      if (offlineAutoRejectMins === null) updates.offline_auto_reject_mins = null
      else if (typeof offlineAutoRejectMins === 'number' && Number.isInteger(offlineAutoRejectMins)
               && offlineAutoRejectMins >= 5 && offlineAutoRejectMins <= 30) {
        updates.offline_auto_reject_mins = offlineAutoRejectMins
      }
    }
    if (show_cooking_step !== undefined)  updates.show_cooking_step = show_cooking_step
    if (order_ready_enabled !== undefined) updates.order_ready_enabled = order_ready_enabled
    if (kitchen_capacity !== undefined)   updates.kitchen_capacity = kitchen_capacity
    if (capacity_window_mins !== undefined) updates.capacity_window_mins = capacity_window_mins
    // Buzzers: null = this van has no buzzers (the toggle off), 1..BUZZER_MAX_COUNT = rack size. The
    // range is a UI affordance only — there is deliberately no clamp here and no DB CHECK, so the sole
    // definition lives at lib/buzzer.ts. `!== undefined` and
    // not a truthiness test, so an explicit null CLEARS rather than being skipped.
    if (buzzer_count !== undefined)       updates.buzzer_count = buzzer_count
    /* ── 🔴 "Do you take cash?" PER VAN (5 October 2026, 20261012) ─────────────────────────────────
     * `truck_vans.takes_cash` is NULLABLE and the three states are all real:
     *   true  — this van takes cash
     *   false — this van does not
     *   NULL  — this van follows `trucks.takes_cash`, which is EVERY van before the migration is run
     * So this is `!== undefined` with an explicit null branch, NEVER a truthiness test: a truthy read
     * would make "no" unwritable and would make "follow the truck" unreachable once set. Same shape as
     * `buzzer_count` and the interval override above, for the same reason.
     *
     * ⚠️ IT IS A SEPARATE FIELD FROM `trucks.takes_cash`, WHICH `update_truck` STILL OWNS. The truck
     * value is the fallback, not a duplicate — and nothing here writes it.
     * 🔴 ANYTHING OTHER THAN true/false/null IS DROPPED, not coerced. `Boolean('false')` is true, and a
     * stringly-typed body is exactly how a van would come to take cash because somebody sent "false". */
    if (takes_cash !== undefined) {
      if (takes_cash === null || takes_cash === true || takes_cash === false) updates.takes_cash = takes_cash
    }
    // ── COLLECTION INTERVALS — VALIDATED, NOT SILENTLY DROPPED ──────────────────────────────────────
    // 🔴 THESE TWO RETURN A 400 RATHER THAN BEING SKIPPED. Every other field in this handler drops a bad
    // value, which is right for a toggle nobody can mistype. These come from a <select> whose options
    // ARE the vocabulary, so a value outside it means something is wrong an operator should be told
    // about rather than left wondering why "Every 15 minutes" keeps reverting.
    // ⚠️ NULL IS A REAL VALUE FOR THE OVERRIDE AND MEANS "follow the customer setting" — it is what
    // UNTICKING the box writes. So this is `!== undefined` with an explicit null branch, never a
    // truthiness test, or the box could be ticked and never unticked.
    if (collection_interval_mins !== undefined) {
      if (!isIntervalChoice(collection_interval_mins)) {
        return refuse('collection_interval_choices', 400, { choices: INTERVAL_CHOICES.join(', ') })
      }
      intervalUpdates.collection_interval_mins = collection_interval_mins
    }
    if (operator_collection_interval_mins !== undefined) {
      if (operator_collection_interval_mins !== null && !isIntervalChoice(operator_collection_interval_mins)) {
        return refuse('collection_interval_choices', 400, { choices: INTERVAL_CHOICES.join(', ') })
      }
      intervalUpdates.operator_collection_interval_mins = operator_collection_interval_mins
    }
    // 🔴 TWO STATEMENTS, ON PURPOSE. An UPDATE naming a column PostgREST cannot see fails ENTIRELY, so
    // one missing interval column in a combined statement would silently discard the buzzer count, the
    // capacity and everything else the operator changed in the same save. Keeping the interval write
    // separate means a missing column can only ever cost the interval.
    // ⚠️ THIS FIRST WRITE IS UNCHECKED, EXACTLY AS IT HAS ALWAYS BEEN. Not an oversight to fix in
    // passing: changing it would alter how every existing van setting reports failure, which is not
    // this change's business.
    if (Object.keys(updates).length) {
      await supabase
        .from('truck_vans')
        .update(updates)
        .eq('id', vanId)
        .eq('truck_id', truck.id)
    }
    // 🔴 THE INTERVAL WRITE IS CHECKED, AND A FAILURE IS VISIBLE. Without this an operator changing
    // "Every 15 minutes" on a database that has not been migrated would get a green toast and no
    // write — the silent-success shape this file's own allowlist comment warns about. A 42703 here
    // says the migration has not been applied, and the operator is told rather than misled.
    if (Object.keys(intervalUpdates).length) {
      const { error: ivErr } = await supabase
        .from('truck_vans')
        .update(intervalUpdates)
        .eq('id', vanId)
        .eq('truck_id', truck.id)
      if (ivErr) {
        const code = (ivErr as { code?: string }).code
        if (code === 'PGRST204') console.warn(`[slot-interval] van ${vanId}: interval save rejected — columns not in PostgREST's schema cache (PGRST204); reload the schema`)
        else if (code === '42703') console.warn(`[slot-interval] van ${vanId}: interval save rejected — columns absent (42703); migration not applied`)
        else console.warn(`[slot-interval] van ${vanId}: interval save failed (${code ?? 'no code'}): ${ivErr.message}`)
        return await refuse('collection_intervals_save_failed', 500)
      }
    }
    // ── MASTER SWITCH (collection times): a Manage change RESETS this van's events ─────────────────
    // 🔴 DOMINIC'S DECISION, 17 September 2026, taken against the alternative. The codebase carries TWO
    // rules for this and says so out loud: order_ready_override is bulk-written when the default flips
    // ("they reset to the new value, by design"), while the paid-step family is deliberately the
    // opposite — lib/payments/paid-step.ts calls the bulk write "WRONG here" for a setting an operator
    // sets per event. Collection times follow the ORDER-READY rule: Manage is the master switch, and a
    // change here puts every one of this van's events back in step.
    //
    // 🔴 IT CLEARS TO NULL RATHER THAN WRITING THE NEW NUMBER, AND THAT IS NOT A SHORTCUT. Writing the
    // van's value into every event would leave each event permanently HOLDING an override — and the
    // customer column being non-null is the definition of "this event has its own pair". Every event
    // would stop following the van forever, the revert control would have nothing to revert, and the
    // NEXT Manage change would be the only thing that could move them. Clearing gives the same
    // effective grid today AND keeps them following the van tomorrow, which is what "reset" means.
    //
    // ⚠️ SCOPE IS THIS VAN'S EVENTS, NOT THE TRUCK'S. order_ready's bulk write is `.eq('truck_id', …)`
    // because order_ready_enabled is one value per van applied truck-wide by that switch; collection
    // times are per-van, so resetting another van's events for a change that cannot affect them would
    // be a bug wearing consistency's clothes. Same rule, correct scope.
    // ⚠️ NO DATE FILTER, matching order_ready. A past event's grid is inert, and filtering would make
    // the two master switches differ in a way nobody could remember.
    // ⚠️ BEST-EFFORT AND UNCHECKED, LIKE order_ready's. A failure here leaves an event on its own pair,
    // which is visible on the dashboard and fixable there — it must never fail the van save itself.
    if (Object.keys(intervalUpdates).length) {
      const { error: resetErr } = await supabase
        .from('truck_events')
        .update({ collection_interval_mins_override: null, operator_collection_interval_mins_override: null })
        .eq('truck_id', truck.id)
        .eq('van_id', vanId)
      if (resetErr) console.warn(`[slot-interval] van ${vanId}: could not reset event overrides (${(resetErr as { code?: string }).code ?? 'no code'}): ${resetErr.message}`)
    }
    // MASTER SWITCH (order-ready): flipping the Settings default bulk-writes order_ready_override onto
    // EVERY event for this truck — including events previously toggled on the dashboard (they reset to the
    // new value, by design). Scope = all of the truck's events (simplest; single-van trucks are the norm).
    // van.order_ready_enabled above stays the seed for NEW events.
    if (order_ready_enabled !== undefined) {
      await supabase
        .from('truck_events')
        /* ⚠️ `order_ready_source: 'seed'` IS THE TRUTH ABOUT THIS WRITE, NOT A NEW BEHAVIOUR. This
         * statement already overwrites every event "including events previously toggled on the
         * dashboard (they reset to the new value, by design)" — so after it runs, no event's value is
         * a per-event choice any more, and saying so is what lets an event type win for this setting
         * afterwards. The VALUE written is unchanged, and so is the set of rows. */
        .update({ order_ready_override: order_ready_enabled, order_ready_source: 'seed' })
        .eq('truck_id', truck.id)
    }
    /* ══ 🔴 "SAME AS VAN 1" — THE WRITE FAN-OUT ═════════════════════════════════════
     * When the van just edited IS the first van, every van following it is written in THIS request —
     * "while on, every change to the first van is also written to every van with the switch on".
     *
     * 🔴 A COPY, NOT A LOOKUP. Each following van's own row ends up holding the values, so every
     * reader on the order path keeps reading one van's own settings with no second query and no
     * indirection. Turning the switch off is then a no-op for ordering.
     * ⚠️ ONLY THE FIELDS THAT WERE JUST WRITTEN are fanned out, not the whole van: a save that
     * changed only the buzzer count must not also overwrite a following van's printer address with the
     * first van's — and `VAN_COPY_FIELDS` exists to say which fields may travel at all.
     * ⚠️ BEST-EFFORT AND PROBED. A failure here leaves the first van saved and a follower briefly
     * behind, which is recoverable by re-saving; failing the whole request would lose the edit the
     * operator actually made. Logged, never thrown.
     * ⚠️ IT CANNOT RUN BEFORE THE MIGRATION: with no `same_as_first_van` column the probed read
     * returns ok:false and an empty map, so there are no followers and this is a no-op.
     * 🔴 AND IT NO LONGER CARRIES CAPACITY (October 2026). `kitchen_capacity` and
     * `capacity_window_mins` moved out of `VAN_COPY_FIELDS` into `CAPACITY_COPY_FIELDS`, which the
     * CAPACITY switch owns — so a change to the first van's capacity fans out to the vans following
     * its CAPACITY, not to the vans following its service settings. The block below this one does
     * that, keyed on the other flag. */
    {
      const fanFields: Record<string, unknown> = {}
      for (const f of VAN_COPY_FIELDS) {
        if (f in updates) fanFields[f] = updates[f]
        else if (f in intervalUpdates) fanFields[f] = intervalUpdates[f]
      }
      if (Object.keys(fanFields).length) {
        const same = await readVanSameAsFirst(supabase, truck.id)
        if (same.ok) {
          const vanRows = [...same.createdAt.entries()].map(([id, created_at]) => ({ id, created_at, active: same.activeById.get(id) !== false }))
          const first = firstVanId(vanRows)
          if (first && first === vanId) {
            const followers = [...same.byVanId.entries()].filter(([id, on]) => on && id !== first).map(([id]) => id)
            for (const fid of followers) {
              const { error: fanErr } = await supabase
                .from('truck_vans')
                .update(fanFields)
                .eq('id', fid)
                .eq('truck_id', truck.id)
              if (fanErr) console.warn(`[van-same-as-first] van ${fid}: follow-the-first-van write failed (${(fanErr as { code?: string }).code ?? 'no code'}): ${fanErr.message}`)
            }
          }
        }
      }

    /* ── 🔴 THE CAPACITY FAN-OUT — THE SAME SHAPE, THE OTHER FLAG ─────────────────────────────────
     * A change to the FIRST van's capacity reaches every van following its CAPACITY, in this request.
     * Two blocks rather than one because the two switches are independent: a van may follow Van 1's
     * service settings and keep its own kitchen, or the reverse, and a single loop over one flag would
     * get one of those two wrong.
     * ⚠️ BEST-EFFORT AND PROBED, exactly as the block above: a failure leaves the first van saved and
     * one follower briefly behind, which re-saving fixes; failing the request would lose the edit. */
    {
      const capFields: Record<string, unknown> = {}
      for (const f of CAPACITY_COPY_FIELDS) {
        if (f in updates) capFields[f] = updates[f]
        else if (f in intervalUpdates) capFields[f] = intervalUpdates[f]
      }
      if (Object.keys(capFields).length) {
        const same = await readVanSameAsFirst(supabase, truck.id)
        if (same.ok) {
          const vanRows = [...same.createdAt.entries()].map(([id, created_at]) => ({ id, created_at, active: same.activeById.get(id) !== false }))
          const first = firstVanId(vanRows)
          if (first && first === vanId) {
            const followers = [...same.capacityByVanId.entries()].filter(([id, on]) => on && id !== first).map(([id]) => id)
            for (const fid of followers) {
              const { error: fanErr } = await supabase
                .from('truck_vans')
                .update(capFields)
                .eq('id', fid)
                .eq('truck_id', truck.id)
              if (fanErr) console.warn(`[van-capacity-same-as-first] van ${fid}: follow-the-first-van capacity write failed (${(fanErr as { code?: string }).code ?? 'no code'}): ${fanErr.message}`)
            }
          }
        }
      }
    }
    }
    return NextResponse.json({ ok: true })
  }

  /* ══ 🔴 PER-VAN CATEGORY CAPACITY SETTINGS ═════════════════════════════════════════
   * Prep / Items / "Counts to total capacity" on a VAN's card. These used to write `menu_categories`
   * through `upsert_category`, which is truck-level — so editing Van 2 edited Van 1. See
   * docs/settings-and-preview-report.md §4.
   *
   * 🔴 `upsert_category` IS UNTOUCHED AND STILL WRITES `menu_categories`. The Menu tab's category
   * editor is a MENU setting — the truck's default for any van that has not been given its own — and
   * its wording is unchanged. This action is only for the per-van cards.
   */
  if (action === 'upsert_van_category') {
    const { vanId, categoryId } = body
    if (!vanId || !categoryId) return await refuse('van_category_ids_required', 400)
    /* 🔴 capacity-one-source-1: THE BODY MOVED, UNCHANGED IN BEHAVIOUR, to lib/category-capacity-write.ts
     * (ownership on both ids, seed from what the van resolves, upsert, fan-out to the vans following the
     * first van's capacity) so Menu › Items and the dashboard write through the same function. It adds
     * one step: an edit to the FIRST van is mirrored into menu_categories, so an event with no van uses
     * the same numbers. */
    const w = await writeVanCategoryCapacity(supabase, truck.id, vanId as string, categoryId as string, capacityPatchOf(body))
    if (!w.ok) return await refuse(w.code, w.status)
    return NextResponse.json({ ok: true, fannedTo: w.fannedTo, mirrored: w.mirrored })
  }

  /* ══ 🔴 THE "SAME AS VAN 1" SWITCH ══════════════════════════════════════════════════
   * Switching ON copies EVERYTHING the first van owns into this van, in one request, and records the
   * switch. Switching OFF records the switch and writes nothing else — the copied values stay, which
   * is what an operator means by "stop following Van 1".
   */
  if (action === 'set_van_same_as_first') {
    const { vanId, on } = body
    if (!vanId) return await refuse('van_id_required', 400)
    const { data: van } = await supabase
      .from('truck_vans').select('id').eq('id', vanId).eq('truck_id', truck.id).maybeSingle()
    if (!van) return await refuse('van_not_found', 404)

    const same = await readVanSameAsFirst(supabase, truck.id)
    if (!same.ok) return await refuse('switch_unavailable', 503)
    const first = firstVanId([...same.createdAt.entries()].map(([id, created_at]) => ({ id, created_at, active: same.activeById.get(id) !== false })))
    /* ⛔ THE FIRST VAN CANNOT FOLLOW ITSELF. The UI only renders the switch on vans 2+, but the
     * handler refuses it too — a van following itself would make its own edits fan out to itself. */
    if (first && first === vanId) return await refuse('first_van_self', 400)

    if (on) {
      if (!first) return await refuse('no_first_van', 400)
      /* 🔴 COPY THE VAN'S OWN FIELDS. Read with `select('*')` so a column this deploy does not know
       * about is still carried by `vanCopyPayload`'s allowlist rather than being silently left behind —
       * and so a named select cannot 42703 the whole copy. */
      const { data: src } = await supabase.from('truck_vans').select('*').eq('id', first).maybeSingle()
      const payload = vanCopyPayload(src as Record<string, unknown> | null)
      if (Object.keys(payload).length) {
        const { error: cpErr } = await supabase.from('truck_vans').update(payload).eq('id', vanId).eq('truck_id', truck.id)
        if (cpErr) {
          console.warn(`[van-same-as-first] van ${vanId}: copying the first van's settings failed (${(cpErr as { code?: string }).code ?? 'no code'}): ${cpErr.message}`)
          return await refuse('first_van_copy_failed', 500)
        }
      }
      /* 🔴 AND REPLACE THE CATEGORY ROWS — DELETE THEN INSERT, never a merge. If this van had its own
       * row for a category the first van does not override, merging would leave that category still
       * different while the switch claimed "same". An empty source row set is correct and means "both
       * vans inherit the truck defaults". */
      /* ⛔ THE CATEGORY ROWS ARE NO LONGER COPIED HERE (October 2026). They are the capacity table's
       * rows, and capacity has its own switch — `set_van_capacity_same_as_first` below does the
       * delete-then-insert, with the same reasoning about why it is a replacement and not a merge.
       * Copying them here too would make Settings' switch silently set a van's kitchen. */
    }

    const { error: swErr } = await supabase
      .from('truck_vans').update({ same_as_first_van: !!on }).eq('id', vanId).eq('truck_id', truck.id)
    if (swErr) {
      console.warn(`[van-same-as-first] van ${vanId}: switch write failed (${(swErr as { code?: string }).code ?? 'no code'}): ${swErr.message}`)
      return await refuse('switch_save_failed', 500)
    }
    return NextResponse.json({ ok: true, copiedFrom: on ? first : null })
  }

  /* ── 🔴 THE CAPACITY SWITCH — "Same capacity as Van 1" (Menu › Kitchen capacity) ───────────────
   * The same model as `set_van_same_as_first` above, over capacity's own fields and rows:
   *   • turning it ON copies the first van's `kitchen_capacity` + `capacity_window_mins` AND replaces
   *     its `van_category_settings` rows — delete-then-insert, never a merge;
   *   • while it is on, every change to the first van's capacity is also written to this van, in the
   *     same request (the two fan-outs in `update_van_settings` and `upsert_van_category`);
   *   • turning it OFF writes only the switch. The copied values stay — "stop following", not
   *     "revert to something".
   *
   * 🔴 A COPY, NEVER A LOOKUP, and the reason is the same one the report gives for the other switch:
   * a read-time `if (capacity_same_as_first_van) use van 1` would put a second van lookup on order
   * ACCEPTANCE, where capacity is enforced. Because it is a copy, every van's own row is complete and
   * the engine never resolves through a switch.
   *
   * ⚠️ DELETE-THEN-INSERT, NOT A MERGE. If this van kept a row for a category the first van does not
   * override, the switch would claim "same capacity" while one category still differed. An empty
   * source set is correct and means "both vans inherit the truck defaults".
   */
  /**
   * ── 🔴 COPY THE FIRST VAN'S CAPACITY ONTO ANOTHER VAN ─────────────────────────────────────────
   * Extracted from the switch below (October 2026) because `add_van` now has to do exactly the same
   * thing for a new van. Two copies of a delete-then-insert is how one of them comes to merge instead
   * of replace — the failure the switch's own comment warns about.
   *
   * 🔴 DELETE-THEN-INSERT, NEVER A MERGE. If the target kept a row for a category the source does not
   * override, it would differ while claiming to be the same. An empty source set is correct and means
   * "both vans inherit the truck defaults".
   * ⚠️ `select('*')` SO A COLUMN THIS DEPLOY DOES NOT KNOW ABOUT CANNOT 42703 THE WHOLE COPY —
   * `capacityCopyPayload`'s allowlist decides what travels, not the select.
   *
   * @returns null on success, or the refusal's code for the caller to return (Language Phase 1d: a code, not words).
   */
  async function copyCapacityFromFirst(firstId: string, targetVanId: string, truckId: string): Promise<ManageErrorCode | null> {
    const { data: src } = await supabase.from('truck_vans').select('*').eq('id', firstId).maybeSingle()
    const payload = capacityCopyPayload(src as Record<string, unknown> | null)
    if (Object.keys(payload).length) {
      const { error: cpErr } = await supabase.from('truck_vans').update(payload).eq('id', targetVanId).eq('truck_id', truckId)
      if (cpErr) {
        console.warn(`[van-capacity-copy] van ${targetVanId}: copying the first van's capacity failed (${(cpErr as { code?: string }).code ?? 'no code'}): ${cpErr.message}`)
        return 'capacity_copy_failed'
      }
    }
    const srcRows = await readVanCategorySettings(supabase, firstId)
    const { error: delErr } = await supabase.from('van_category_settings').delete().eq('van_id', targetVanId)
    if (delErr) console.warn(`[van-capacity-copy] van ${targetVanId}: clearing old category rows failed (${(delErr as { code?: string }).code ?? 'no code'}): ${delErr.message}`)
    const rows = vanCategoryCopyRows(srcRows.byCategoryId, truckId, targetVanId)
    if (rows.length) {
      const { error: insErr } = await supabase.from('van_category_settings').insert(rows)
      if (insErr) {
        console.warn(`[van-capacity-copy] van ${targetVanId}: copying category rows failed (${(insErr as { code?: string }).code ?? 'no code'}): ${insErr.message}`)
        return 'category_copy_failed'
      }
    }
    return null
  }

  if (action === 'set_van_capacity_same_as_first') {
    const { vanId, on } = body
    if (!vanId) return await refuse('van_id_required', 400)
    const { data: van } = await supabase
      .from('truck_vans').select('id').eq('id', vanId).eq('truck_id', truck.id).maybeSingle()
    if (!van) return await refuse('van_not_found', 404)

    const same = await readVanSameAsFirst(supabase, truck.id)
    if (!same.ok) return await refuse('switch_unavailable', 503)
    const first = firstVanId([...same.createdAt.entries()].map(([id, created_at]) => ({ id, created_at, active: same.activeById.get(id) !== false })))
    /* ⛔ THE FIRST VAN CANNOT FOLLOW ITSELF — its own edits would fan out to itself. */
    if (first && first === vanId) return await refuse('first_van_self', 400)

    if (on) {
      if (!first) return await refuse('no_first_van', 400)
      /* 🔴 `select('*')` SO A COLUMN THIS DEPLOY DOES NOT KNOW ABOUT CANNOT 42703 THE WHOLE COPY —
       * `capacityCopyPayload`'s allowlist decides what travels, not the select. */
      const failure = await copyCapacityFromFirst(first, vanId as string, truck.id)
      if (failure) return refuse(failure, 500)
    }

    const { error: swErr } = await supabase
      .from('truck_vans').update({ capacity_same_as_first_van: !!on }).eq('id', vanId).eq('truck_id', truck.id)
    if (swErr) {
      console.warn(`[van-capacity-same-as-first] van ${vanId}: switch write failed (${(swErr as { code?: string }).code ?? 'no code'}): ${swErr.message}`)
      return await refuse('switch_save_failed', 500)
    }
    return NextResponse.json({ ok: true, copiedFrom: on ? first : null })
  }

  if (action === 'add_van') {
    const { name } = body
    if (!name?.trim()) {
      return await refuse('name_required', 400)
    }

    /* ── 🔴 THE NEW VAN'S KITCHEN CAPACITY IS DECIDED BEFORE IT EXISTS ──────────────────────────
     * Menu › Kitchen capacity asks one question of a multi-van truck: "Same kitchen capacity for all
     * vans?". A van added to a truck whose answer is YES must arrive already following — otherwise
     * the answer silently becomes NO the moment a van is added, and the operator is shown a screen
     * full of per-van boxes they never asked for.
     *
     * 🔴 "YES" IS READ, NOT STORED. There is no column for the answer: it IS "does every non-first
     * active van follow the first van". A one-van truck satisfies that vacuously, which is why a
     * truck's SECOND van follows by default — the common case, and the one the brief calls out.
     * ⚠️ READ BEFORE THE INSERT. Afterwards the new van is itself a non-first van with the column
     * default (false), so the answer would read NO for every truck and no van would ever follow.
     * ⛔ AND THE COLUMN DEFAULT IS NOT CHANGED — this writes the flag explicitly. A `default true`
     * would make every van on every truck follow, including trucks that answered No.
     */
    const same = await readVanSameAsFirst(supabase, truck.id)
    const existing = [...same.createdAt.entries()]
      .map(([id, created_at]) => ({ id, created_at, active: same.activeById.get(id) !== false }))
    const first = firstVanId(existing)
    /* 🔴 THE SAME `capacityAllSame` THE SCREEN READS. An inline `.every(...)` here would be a second
     * rule, and the one that drifted would be this one — where nobody would see it until a truck's new
     * van quietly stopped matching its siblings. */
    const answerIsYes = same.ok && capacityAllSame(
      existing.map(v => ({ ...v, capacity_same_as_first_van: same.capacityByVanId.get(v.id) === true })),
      first,
    )

    const { data, error } = await supabase
      .from('truck_vans')
      .insert({ truck_id: truck.id, name: name.trim(), active: true })
      .select('id, truck_id, name, kds_token, active')
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    const newId = (data as { id?: string } | null)?.id
    /* 🔴 THE VALUES ARE COPIED EITHER WAY; ONLY THE FLAG DIFFERS. Under "No" the new van still starts
     * from the first van's numbers — a van that arrived at the truck's defaults while its siblings
     * were configured would be a van quietly running a different kitchen. What "No" means is that it
     * then diverges on its own, not that it starts from nothing. */
    let followed = false
    if (newId && first && first !== newId) {
      const failure = await copyCapacityFromFirst(first, newId, truck.id)
      /* ⚠️ A COPY FAILURE DOES NOT FAIL THE VAN. The van exists and is usable; its capacity can be set
       * on the screen. Returning an error here would leave a created van behind an error message. */
      if (failure) console.warn(`[add-van] van ${newId}: ${manageErrorBody(DEFAULT_LOCALE, failure).error}`)
      if (same.ok && answerIsYes) {
        const { error: flagErr } = await supabase
          .from('truck_vans').update({ capacity_same_as_first_van: true }).eq('id', newId).eq('truck_id', truck.id)
        if (flagErr) console.warn(`[add-van] van ${newId}: could not set the capacity flag (${(flagErr as { code?: string }).code ?? 'no code'}): ${flagErr.message}`)
        else followed = true
      }
    }
    /* `followed` is reported so the screen can say what happened rather than guess. */
    return NextResponse.json({ ok: true, van: data, capacityFollowsFirstVan: followed })
  }

  if (action === 'delete_van') {
    const { vanId } = body
    // Count active vans that would REMAIN after this deletion
    const { count } = await supabase
      .from('truck_vans')
      .select('*', { count: 'exact', head: true })
      .eq('truck_id', truck.id)
      .eq('active', true)
      .neq('id', vanId)
    if ((count ?? 0) === 0) {
      return await refuse('last_van', 400)
    }
    // Soft delete — preserves all historical orders, events, and reports
    await supabase
      .from('truck_vans')
      .update({ active: false })
      .eq('id', vanId)
      .eq('truck_id', truck.id)
    /* 🔴 capacity-one-source-1: if that was the first van, the next-oldest is first now, and an event with
     * no van must follow ITS numbers. Copying its own rows into menu_categories does that; a no-op otherwise. */
    await mirrorFirstVanToMenuCategories(supabase, truck.id)
    return NextResponse.json({ ok: true })
  }

  if (action === 'rename_van') {
    const { vanId, name } = body
    if (!name?.trim()) {
      return await refuse('name_required', 400)
    }
    const { error } = await supabase
      .from('truck_vans')
      .update({ name: name.trim() })
      .eq('id', vanId)
      .eq('truck_id', truck.id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  // ── STAFF INVITE (full: auth user + email) ───────────────────
  if (action === 'invite_team_member') {
    if (!['owner', 'manager'].includes(requestingUserRole)) {
      return refuse('insufficient_permissions', 403)
    }
    if (requestingUserRole === 'manager' && ['owner', 'manager'].includes(body.role || 'staff')) {
      return refuse('managers_invite_staff_only', 403)
    }

    const { email, name, role, vanIds } = body

    if (!email) {
      return refuse('email_required', 400)
    }

    // Validate van selection when truck has multiple vans
    const { data: allVans } = await supabase.from('truck_vans').select('id').eq('truck_id', truck.id).eq('active', true)
    if ((allVans?.length ?? 0) > 1 && (!vanIds || vanIds.length === 0)) {
      return refuse('select_one_van', 400)
    }

    // Check not already a member
    const { data: existing } = await supabase
      .from('truck_users')
      .select('id')
      .eq('truck_id', truck.id)
      .eq('email', email.toLowerCase().trim())
      .single()

    if (existing) {
      return refuse('already_member', 400)
    }

    // Create truck_user record
    const { data: newMember, error: memberError } = await supabase
      .from('truck_users')
      .insert({
        truck_id: truck.id,
        email: email.toLowerCase().trim(),
        name: name || null,
        role: role || 'staff',
      })
      .select('id')
      .single()

    if (memberError || !newMember) {
      return refuse('member_create_failed', 500)
    }

    // Assign van access if specified
    if (vanIds && vanIds.length > 0) {
      await supabase
        .from('truck_user_vans')
        .insert(vanIds.map((vanId: string) => ({
          truck_user_id: newMember.id,
          van_id: vanId,
        })))
    }

    // Create Supabase Auth user
    const tempPassword = crypto.randomBytes(16).toString('hex')
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email: email.toLowerCase().trim(),
      password: tempPassword,
      email_confirm: true,
      user_metadata: {
        must_change_password: true,
        truck_user_id: newMember.id,
      },
    })

    let authUserId: string | null = authData?.user?.id ?? null

    // Auth user already exists (e.g. invited twice, or person has an operator account)
    // Fall back to finding the existing auth_user_id via the operators table
    if (!authUserId && authError) {
      const { data: existingOp } = await supabase
        .from('operators')
        .select('auth_user_id')
        .eq('email', email.toLowerCase().trim())
        .not('auth_user_id', 'is', null)
        .maybeSingle()
      authUserId = existingOp?.auth_user_id ?? null
    }

    if (authUserId) {
      await supabase
        .from('truck_users')
        .update({ auth_user_id: authUserId })
        .eq('id', newMember.id)

      await supabase
        .from('operators')
        .upsert({
          auth_user_id: authUserId,
          email: email.toLowerCase().trim(),
          name: name || null,
        }, { onConflict: 'auth_user_id' })
    }

    // Generate password reset / invite token
    const inviteToken = crypto.randomBytes(32).toString('hex')
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)

    const { data: operatorData } = await supabase
      .from('operators')
      .select('id')
      .eq('email', email.toLowerCase().trim())
      .single()

    if (operatorData) {
      await supabase
        .from('password_reset_tokens')
        .insert({
          operator_id: operatorData.id,
          token: inviteToken,
          expires_at: expiresAt.toISOString(),
        })
    }

    // Send invite email via Brevo
    // emails-i18n-1: a non-English invite opens the set-password page in the same language (?lang=, proxy.ts — the account pages'
    // rule, as the password-reset email does). An English invite's link is unchanged.
    const inviteLocale = await truckLocale()
    const inviteUrl = `${process.env.NEXT_PUBLIC_HATCHGRAB_URL}/reset-password?token=${inviteToken}&invite=true${isEnglish(inviteLocale) ? '' : `&lang=${inviteLocale}`}`
    // Language Phase 1d Part 2: the invite's words are `manageTeam.inviteEmail`, in the truck's language. The HTML
    // around them, and the truck name inserted as it always was, are unchanged — so a GB invite is byte-identical.
    // emails-i18n-1: the email is built by lib/account-emails.ts teamInviteEmail (the same HTML, in the truck's language and direction).
    const invite = teamInviteEmail({ locale: inviteLocale, truckName: truck.name, name: name ?? null, role, inviteUrl })

    const inviteBrevoRes = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'accept': 'application/json',
        'api-key': process.env.BREVO_API_KEY!,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: HATCHGRAB_SENDER.name, email: HATCHGRAB_SENDER.email },
        to: [{ email }],
        replyTo: { email: HATCHGRAB_SENDER.replyTo },
        subject: invite.subject,
        htmlContent: invite.html,
      }),
    })

    if (!inviteBrevoRes.ok) {
      const brevoError = await inviteBrevoRes.text()
      console.error('[team-invite] Brevo send failed:', inviteBrevoRes.status, brevoError)
      // Member row is created — don't roll back. Operator can resend manually.
    }

    return NextResponse.json({ ok: true, memberId: newMember.id })
  }

  if (action === 'remove_team_member') {
    if (requestingUserRole === 'staff') {
      return refuse('insufficient_permissions', 403)
    }
    if (requestingUserRole === 'manager') {
      const { data: target } = await supabase
        .from('truck_users')
        .select('role')
        .eq('id', body.memberId)
        .single()
      if (target?.role !== 'staff') {
        return refuse('managers_remove_staff_only', 403)
      }
    }

    const { memberId } = body
    await supabase
      .from('truck_users')
      .delete()
      .eq('id', memberId)
      .eq('truck_id', truck.id)
    return NextResponse.json({ ok: true })
  }

  /* ── costs-accounts-1: A DISH'S COST TO MAKE (Manage › Menu's item editor) ─────────────────────────────────────────────
   * 🔴 OWNER OR MANAGER ONLY — staff never see what a dish costs. The cost lives in its own private table (with
   * history), read and written only through lib/accounts/costs-server.ts; it is never in menu_items_db, so nothing that reads
   * the menu (the public menu API, the order page, the KDS, tickets) can carry it. Amounts in the truck's currency's minor
   * units (35.an-19: JPY has none). */
  if (action === 'get_item_cost' || action === 'set_item_cost') {
    if (requestingUserRole === 'staff') return refuse('insufficient_permissions', 403)
    const itemId = typeof body.itemId === 'string' ? body.itemId : ''
    if (!itemId) return refuse('item_not_found', 404)
    const cs = await countrySettingsForTruck(truck)
    const digits = minorDigits(cs.menuCurrency ?? cs.currency)   // world-countries-5: the menu money's digits
    if (action === 'get_item_cost') {
      const c = await currentItemCost(supabase, truck.id, itemId)
      const minor = c && c.currency === (cs.menuCurrency ?? cs.currency) ? c.costMinor : null
      return NextResponse.json({ ok: true, cost: minor === null ? null : minor / 10 ** digits, currency: cs.menuCurrency ?? cs.currency })
    }
    // The box's value in MAJOR units ("2.35", or null / '' to clear) → minor units, rounded to the currency's own digits.
    const raw = body.cost
    let costMinor: number | null = null
    if (raw !== null && raw !== undefined && String(raw).trim() !== '') {
      const n = Number(raw)
      if (!Number.isFinite(n) || n < 0) return refuse('cost_invalid', 400)
      costMinor = Math.round(n * 10 ** digits)
    }
    const r = await setItemCost(supabase, { truckId: truck.id, itemId, costMinor, currency: cs.menuCurrency ?? cs.currency, today: getLocalDateInTz(await truckTimeZone(truck)), actor: requestingUserId ?? null })
    if (!r.ok) return refuse(r.code, r.code === 'item_not_found' ? 404 : 400)
    return NextResponse.json({ ok: true, written: r.written, cost: costMinor === null ? null : costMinor / 10 ** digits })
  }

  /* costs-accounts-1: where the truck's country's tax year starts, for Reports' "Last tax year" preset. DATA
   * (country_settings.tax_year_start_month / _day); NULL, or a database without the columns yet, = the calendar year. */
  if (action === 'get_accounts_settings') {
    const { data, error } = await supabase.from('country_settings').select('tax_year_start_month, tax_year_start_day').eq('country_code', (await countrySettingsForTruck(truck)).countryCode).maybeSingle()
    if (error) console.error('[get_accounts_settings] country_settings read failed — the calendar year is used:', error.message)
    return NextResponse.json({ ok: true, taxYearStart: error ? null : taxYearStartOf(data?.tax_year_start_month, data?.tax_year_start_day) })
  }

  if (action === 'get_report') {
    const { dateFrom, dateTo, eventId } = body

    // costs-accounts-1: the orders are read in PAGES (a tax year passes the API's 1,000-row cap — Gusto alone has ~750 orders,
    // test-truck-3-2 ~1,800), in a fixed order (placed, then order_key) so no page can repeat or skip a row. The filters below are
    // recorded in `scopeOrders` and applied to every page, and to the cancelled read the accounts need.
    // `currency` and `tax_inclusive` ride along for the accounts only and are removed from the rows before the response.
    const ORDER_COLS = 'order_key, id, customer_name, customer_email, status, slot, total, discount_amt, created_at, items, deals, event_date, event_id, food_minor, tax_minor, tax_rate_milli, tax_label, tip_minor, tip_pct_bps, service_fee_minor, card_surcharge_minor, currency, tax_inclusive, tax_breakdown, receipt_no, line_notes'   // france-notes-1: + line_notes, merged back in readOrders
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a PostgREST builder, as everywhere in this route
    let scopeOrders = (q: any) => q
    const readOrders = async (cancelled: boolean): Promise<{ data: any[] | null }> => {   // eslint-disable-line @typescript-eslint/no-explicit-any
      const out: any[] = []   // eslint-disable-line @typescript-eslint/no-explicit-any
      for (let from = 0; ; from += 1000) {
        const base = supabase.from('orders').select(ORDER_COLS).eq('truck_id', truck.id)
        const { data, error } = await scopeOrders(cancelled ? base.in('status', ['cancelled', 'rejected']) : base.not('status', 'in', '(cancelled,rejected)'))
          .order('created_at', { ascending: true }).order('order_key', { ascending: true }).range(from, from + 999)
        if (error) { console.error('[get_report] orders read failed:', error.message); return { data: from === 0 ? null : out } }
        // france-notes-1: each order's line notes merged back into its lines and the key dropped (lib/line-notes.ts) — Reports, its
        // CSVs and the accounts read the rows exactly as before.
        out.push(...(data ?? []).map(withLineNotes))
        if (!data || data.length < 1000) return { data: out }
      }
    }
    // The columns (ORDER_COLS), as the single read before costs-accounts-1 had them:
    // customer_email used client-side to infer order type: null = operator-placed, set = customer online
    // No source/is_manual column exists yet — customer_email IS NULL is the best available signal.
    // order_key (uuid) is the STABLE React key for the report list — `id` is the per-event DISPLAY
    // number and is NOT unique across events (a multi-event date would collide keys).
    // event_id (V9.6): the VAN FILTER selects EVENTS, and an order is in scope iff its event is.
    // 🔴 orders.van_id is deliberately NOT selected and plays NO part in reporting — it is a KDS
    // ROUTING field with no accounting meaning (NULL on ~78% of live orders, because the walk-up path
    // never sets it while the customer path does). Filtering money by it would silently drop revenue.
    // Phase 3 screens: the snapshot's amounts ride on the same read (named: needs 20261010_17/_18). They are
    // REMOVED from the rows below unless this range has tax, a tip or a fee to report, so a UK response is
    // unchanged.
    // Reports exclude cancelled/rejected orders (confirmed/collected/etc. only). Revenue already excludes
    // them client-side (:7008) — this server filter keeps the list + the revenue calc consistent.

    // Resolve event date filter and build eventsMap for venue name lookup
    let eventsQuery = supabase
      .from('truck_events')
      .select('id, event_date, venue_name, town, van_id')
      .eq('truck_id', truck.id)

    if (eventId) {
      const { data: ev } = await supabase
        .from('truck_events')
        .select('id, event_date, venue_name, town, van_id')
        .eq('id', eventId)
        .eq('truck_id', truck.id)
        .single()
      if (ev?.event_date) {
        // Scope ORDERS by event_id (set by place_order_atomic), NOT event_date — so a single-event report
        // shows ONLY that event's orders. event_date would pull every same-date event's orders → duplicate
        // display numbers (the key=1-7 crash) + wrong report totals on multi-event dates. The eventsQuery
        // (venue lookup) stays by date — it's only used to label rows by event_date.
        scopeOrders = q => q.eq('event_id', eventId)
        eventsQuery = eventsQuery.eq('event_date', ev.event_date)
      }
    } else if (dateFrom && dateTo) {
      scopeOrders = q => q.gte('event_date', dateFrom).lte('event_date', dateTo)
      eventsQuery = eventsQuery.gte('event_date', dateFrom).lte('event_date', dateTo)
    } else if (dateFrom) {
      scopeOrders = q => q.eq('event_date', dateFrom)
      eventsQuery = eventsQuery.eq('event_date', dateFrom)
    }

    const waTz   = await truckTimeZone(truck)
    const waFrom = dateFrom ?? getLocalDateInTz(waTz)
    const waTo   = dateTo   ?? waFrom
    // 🔴 THE TRUCK'S DAYS (Phase 2B, 10 October 2026): from waFrom's midnight to the midnight after waTo, on
    // the truck's clock. It was `${day}T00:00:00`..`${day}T23:59:59` with no zone, which Postgres reads as UTC
    // days — an hour off all through BST — and it also lost a reply logged in a day's final second.
    const waStart = new Date(instantOfLocal(waFrom, '00:00', waTz)).toISOString()
    const waEnd   = new Date(instantOfLocal(addDaysYmd(waTo, 1), '00:00', waTz)).toISOString()
    const [{ data: orders }, { data: waLogs }, { data: eventRows }] = await Promise.all([
      readOrders(false),
      supabase
        .from('whatsapp_logs')
        .select('classification, possible_miss')
        .eq('truck_id', truck.id)
        .gte('created_at', waStart)
        .lt('created_at', waEnd),
      eventsQuery,
    ])

    // ── EVENT LOOKUP MAPS (V9.6) ───────────────────────────────────────────────────────────────────
    // eventsMap is now keyed by event ID, not event_date. Every consumer is a DISPLAY LABEL (the order
    // history row's venue, the Orders CSV "Event" column, the Items CSV "Event" column) — none feeds a
    // total — so the re-key cannot change a number.
    // 🔴 KEYING BY DATE WAS A LATENT BUG, NOT A FEATURE: `if (!eventsMap[ev.event_date])` meant the FIRST
    // event on a date won, so on a two-event date every order was labelled with the wrong venue half the
    // time. Same class as `id` (the per-event display number) vs `order_key`. This is a FIX.
    // van_id rides along so the client can filter by the EVENT's van.
    const eventsMap: Record<string, { venue_name: string | null; town: string | null; van_id: string | null }> = {}
    for (const ev of (eventRows || [])) {
      eventsMap[ev.id] = { venue_name: ev.venue_name, town: ev.town, van_id: ev.van_id ?? null }
    }
    // ⚠️ DATE FALLBACK, RETAINED DELIBERATELY. An order with a NULL event_id (pre-event_id history, or any
    // path that never stamped it) would otherwise drop from "Unknown event" labelling that today resolves
    // via its date. Same first-wins rule as the old map, so those rows label EXACTLY as they do now — the
    // re-key is a strict improvement with no regression for anyone.
    const eventsByDate: Record<string, { venue_name: string | null; town: string | null }> = {}
    for (const ev of (eventRows || [])) {
      if (!eventsByDate[ev.event_date]) eventsByDate[ev.event_date] = { venue_name: ev.venue_name, town: ev.town }
    }

    const whatsappStats = waLogs && waLogs.length > 0 ? {
      total:   waLogs.length,
      handled: waLogs.filter((w: any) => w.classification !== 'IGNORE').length,
      misses:  waLogs.filter((w: any) => w.possible_miss).length,
    } : null

    /* reports-one-1 (29 December 2026, docs/reports-one-1-report.md): Reports › Sales' two small extras, read only with a date range.
     *   • `compare` — the period before (`compareFrom`…`compareTo`, chosen by the screen: the week before, the month before, the previous
     *     n days): its orders and sales (each order's `total`, cancelled and rejected left out — the same figures the screen adds up for the
     *     chosen dates), in all and by market (the event's venue), for "▲ 12% on the week before". Nothing else is read for it.
     *   • `lastSaleDate` — when the dates have no sales: the latest event date before them with an order ("Your last sales were on …"),
     *     null if the truck has never sold. */
    const ymdOk = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
    let compare: { orders: number; salesMinor: number; byMarket: Record<string, { orders: number; salesMinor: number }> } | null = null
    if (!eventId && ymdOk(body.compareFrom) && ymdOk(body.compareTo) && body.compareFrom <= body.compareTo) {
      try {
        const prevOrders: { total: number | string | null; event_id: string | null; currency: string | null }[] = []
        for (let from = 0; ; from += 1000) {
          const { data, error } = await supabase.from('orders').select('total, event_id, currency').eq('truck_id', truck.id).not('status', 'in', '(cancelled,rejected)')
            .gte('event_date', body.compareFrom).lte('event_date', body.compareTo).order('created_at', { ascending: true }).order('order_key', { ascending: true }).range(from, from + 999)
          if (error) throw new Error(error.message)
          prevOrders.push(...((data ?? []) as typeof prevOrders))
          if (!data || data.length < 1000) break
        }
        const { data: prevEvents } = await supabase.from('truck_events').select('id, venue_name').eq('truck_id', truck.id).gte('event_date', body.compareFrom).lte('event_date', body.compareTo)
        const venueOf = new Map(((prevEvents ?? []) as { id: string; venue_name: string | null }[]).map(e => [e.id, (e.venue_name ?? '').trim()]))
        const cs = await countrySettingsForTruck(truck)
        const digits = minorDigits(cs.menuCurrency ?? cs.currency)
        compare = { orders: 0, salesMinor: 0, byMarket: {} }
        for (const o of prevOrders) {
          const minor = Math.round((Number(o.total) || 0) * 10 ** digits)
          compare.orders++; compare.salesMinor += minor
          const m = (o.event_id ? venueOf.get(o.event_id) : '') || ''
          const b = compare.byMarket[m] ?? (compare.byMarket[m] = { orders: 0, salesMinor: 0 })
          b.orders++; b.salesMinor += minor
        }
      } catch (e) { console.error('[get_report] comparison read failed — the change line is left out:', e instanceof Error ? e.message : e); compare = null }
    }

    if (!orders || orders.length === 0) {
      let lastSaleDate: string | null = null
      if (!eventId && ymdOk(dateFrom)) {
        const { data: last } = await supabase.from('orders').select('event_date').eq('truck_id', truck.id).not('status', 'in', '(cancelled,rejected)')
          .lt('event_date', dateFrom).not('event_date', 'is', null).order('event_date', { ascending: false }).limit(1).maybeSingle()
        lastSaleDate = (last as { event_date: string | null } | null)?.event_date ?? null
      }
      return NextResponse.json({ ok: true, report: whatsappStats ? { whatsappStats } : null, lastSaleDate, ...(compare ? { compare } : {}) })
    }

    // Revenue-by-category: order items jsonb carries NO category, so join the truck's menu here by item
    // NAME → category NAME (itemCategories), plus the menu's category order (categoryOrder) for display.
    const [{ data: catRows }, { data: menuRows }] = await Promise.all([
      supabase.from('menu_categories').select('id, name, sort_order').eq('truck_id', truck.id).eq('is_active', true).order('sort_order'),
      // costs-accounts-1: id and is_active too, for the accounts' name → dish match (itemCategories reads name and category_id only).
      supabase.from('menu_items_db').select('id, name, category_id, is_active').eq('truck_id', truck.id),
    ])
    const catById: Record<string, string> = {}
    for (const c of (catRows || [])) catById[c.id] = c.name
    const itemCategories: Record<string, string> = {}
    for (const mi of (menuRows || [])) {
      if (mi.name && mi.category_id && catById[mi.category_id]) itemCategories[mi.name] = catById[mi.category_id]
    }
    const categoryOrder = (catRows || []).map((c: any) => c.name)

    /* ── 🔴 FOOD, DISCOUNT, TAX, TIPS AND FEES, SEPARATELY (Phase 3 screens) ─────────────────────────────
     * `total` is the GRAND total — food plus tax, tip and fees — so summing it as "sales" would count
     * a customer's tip as food. `charges` reports each part on its own, and only when there is something
     * other than food to report, or the truck's country adds tax at checkout (the Orders CSV's columns
     * follow that). A UK range has neither, so `charges` is absent, the snapshot columns are stripped from
     * the rows, and this response is byte-identical. */
    const reportRules = await loadChargeRules(truck)
    const taxAtCheckout = !reportRules.taxInclusive
    const rows = orders as unknown as Record<string, unknown>[]
    const sumMinor = (k: string) => rows.reduce((s: number, o) => s + (Number(o[k]) || 0), 0)
    const extrasMinor = { tax: sumMinor('tax_minor'), tips: sumMinor('tip_minor'), serviceFees: sumMinor('service_fee_minor'), cardSurcharges: sumMinor('card_surcharge_minor') }
    const anyExtras = Object.values(extrasMinor).some(v => v > 0)
    const reportCharges = taxAtCheckout || anyExtras ? {
      taxAtCheckout,
      taxLabel: reportRules.taxLabel,
      // Food is the snapshot's food_minor; an order from before Phase 3 has none, and its total IS its food.
      foodMinor: rows.reduce((s: number, o) => s + (o.food_minor != null ? Number(o.food_minor) : Math.round((Number(o.total) || 0) * 100)), 0),
      discount: rows.reduce((s: number, o) => s + (Number(o.discount_amt) || 0), 0),
      taxMinor: extrasMinor.tax, tipsMinor: extrasMinor.tips,
      serviceFeesMinor: extrasMinor.serviceFees, cardSurchargesMinor: extrasMinor.cardSurcharges,
    } : null
    if (!reportCharges) {
      for (const o of rows) {
        for (const k of ['food_minor', 'tax_minor', 'tax_rate_milli', 'tax_label', 'tip_minor', 'tip_pct_bps', 'service_fee_minor', 'card_surcharge_minor']) delete o[k]
      }
    }

    const totalRevenue = orders.reduce((s: number, o: any) => s + (o.total || 0), 0)
    const dealsRedeemed = orders.filter((o: any) => (o.discount_amt || 0) > 0).length
    const dealSavings = orders.reduce((s: number, o: any) => s + (o.discount_amt || 0), 0)

    const itemMap: Record<string, { qty: number; revenue: number }> = {}
    orders.forEach((order: any) => {
      const items = Array.isArray(order.items) ? order.items : []
      items.forEach((item: any) => {
        const key = item.name
        if (!itemMap[key]) itemMap[key] = { qty: 0, revenue: 0 }
        itemMap[key].qty += item.quantity || 1
        itemMap[key].revenue += (item.unit_price || 0) * (item.quantity || 1)
      })
    })

    const topItems = Object.entries(itemMap)
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10)

    /* ── costs-accounts-1: THE ACCOUNTS — gross, tax, net, refunds, channel, payment, cost and profit, ORDER BY ORDER ────────────
     * lib/accounts/ledger.ts holds every rule. The screen adds the rows up (after its van filter) and builds both accountant CSVs
     * from them. Read here because only the server can read the payment ledger and the private cost history. Never for staff
     * (what a dish costs is the owner's and manager's). A failure leaves `accounts` out and the rest of the report as it was. */
    let accounts: { rows: ReturnType<typeof accountRows>; currency: string; taxLabel: string; taxInclusive: boolean } | null = null
    if (requestingUserRole !== 'staff') {
      try {
        const cs = await countrySettingsForTruck(truck)
        const { data: cancelledRows } = await readOrders(true)
        const all = [...(orders as unknown as LedgerOrder[]), ...((cancelledRows ?? []) as LedgerOrder[])]
        const keys = all.map(o => o.order_key)
        const payments: LedgerPayment[] = []
        for (let i = 0; i < keys.length; i += 150) {
          const { data: pays, error: payErr } = await supabase.from('order_payments').select(`order_key, kind, channel, method, amount_minor, state, ${NETTING_COLUMNS}`).eq('truck_id', truck.id).in('order_key', keys.slice(i, i + 150))
          if (payErr) throw new Error(`order_payments read: ${payErr.message}`)
          payments.push(...(netted(pays ?? []) as unknown as LedgerPayment[]))   // till-pack-2: reversal pairs removed, today's columns kept
        }
        const itemIdByName: Record<string, string> = {}
        for (const mi of ([...(menuRows || [])] as { id: string; name: string | null; is_active: boolean | null }[]).sort((a, b) => Number(a.is_active === true) - Number(b.is_active === true))) {
          if (mi.name) itemIdByName[mi.name] = mi.id   // active dishes last, so an active dish wins a shared name
        }
        accounts = {
          rows: accountRows({
            orders: all, payments, costs: await readTruckCosts(supabase, truck.id), itemIdByName,
            tax: { inclusive: reportRules.taxInclusive, rateMilli: reportRules.taxRateMilli ?? null },
            timeZone: waTz, currency: cs.menuCurrency ?? cs.currency,
          }),
          currency: cs.menuCurrency ?? cs.currency, taxLabel: reportRules.taxLabel, taxInclusive: reportRules.taxInclusive,
        }
      } catch (e) {
        console.error('[get_report] accounts could not be built — the report goes without them:', e instanceof Error ? e.message : e)
      }
    }
    // The two columns read for the accounts only leave the rows, so `orders` is what it was before costs-accounts-1.
    for (const o of rows) { delete o.currency; delete o.tax_inclusive; delete o.tax_breakdown; delete o.receipt_no }   // france-vat-1 / france-records-1: for the accounts only

    return NextResponse.json({
      ok: true,
      report: {
        totalOrders: orders.length,
        totalRevenue,
        avgOrder: totalRevenue / orders.length,
        topItems,
        dealsRedeemed,
        dealSavings,
        upsellRevenue: 0,
        whatsappStats,
        orders,
        eventsMap,
        eventsByDate,
        itemCategories,
        categoryOrder,
        ...(reportCharges ? { charges: reportCharges } : {}),
        ...(accounts ? { accounts } : {}),
        ...(compare ? { compare } : {}),   // reports-one-1
      },
    })
  }

  if (action === 'get_exclusion_terms') {
    const { data } = await supabase
      .from('excluded_terms')
      .select('id, term, created_at')
      .eq('truck_id', truck.id)
      .order('created_at', { ascending: false })
    return NextResponse.json({ terms: data ?? [] })
  }

  if (action === 'add_exclusion_term') {
    const { normaliseExclusionTerm } = await import('@/lib/schedule-extract')
    const normalised = normaliseExclusionTerm(body.term ?? '')
    if (!normalised) return await refuse('empty_term', 400)
    const { data: upserted } = await supabase.from('excluded_terms').upsert(
      { truck_id: truck.id, term: normalised },
      { onConflict: 'truck_id,term' }
    ).select('id').single()
    return NextResponse.json({ ok: true, id: upserted?.id ?? null })
  }

  if (action === 'remove_exclusion_term') {
    const { id } = body
    await supabase.from('excluded_terms').delete().eq('id', id).eq('truck_id', truck.id)
    return NextResponse.json({ ok: true })
  }

  if (action === 'get_recent_events') {
    const thirtyDaysAgo = addDaysYmd(getLocalDateInTz(await truckTimeZone(truck)), -30)
    // Reports are about past/present activity — NO future events. Upper-bound at truck-local today (server
    // filter so the limit(20) budget is spent on real past events, not crowded out by future ones).
    const todayLocal = getLocalDateInTz(await truckTimeZone(truck))
    const { data: events } = await supabase
      .from('truck_events')
      .select('id, venue_name, event_date, status')
      .eq('truck_id', truck.id)
      .gte('event_date', thirtyDaysAgo)
      .lte('event_date', todayLocal)   // ≤ today only — never a future event in the Reports picker
      // Report on events that actually happened — confirmed/open/closed only. Excludes 'cancelled'
      // (rejected events, per the reject flow) and 'unconfirmed' (scraped-but-unapproved) from the picker.
      .in('status', ['confirmed', 'open', 'closed'])
      .order('event_date', { ascending: false })
      .limit(20)
    return NextResponse.json({ ok: true, events: events || [] })
  }

  // ════════════════════════════════════════════════════════════════════════════════════════════
  // SCHEDULE › PLACES — the operator's own list of pitches
  // ════════════════════════════════════════════════════════════════════════════════════════════
  // 🔴 `truck_events` AND `venues` ARE READ-ONLY TO EVERY ACTION BELOW, and for `truck_events` that is
  // now the load-bearing rule of the whole feature: it is the table live ordering reads. There is no
  // update, upsert or delete against it anywhere in this block — the ONE write is `truck_place_id` on
  // the INSERT in `upsert_event`, and nothing here or there touches an existing row. `venues` is
  // shared across every truck (scraper reference data), so a truck's own name for a pitch must never
  // be written there.
  //
  // 🔴 NO PLAN GATE ON PLACES (3 October 2026). It was behind `schedule_graphics` in stage 1. That
  // Feature now gates ONLY the Weekly post sub-tab: Places and the Add event picker are how an
  // operator keeps their own schedule tidy, which every plan pays for. `resolveTruckAccess` and the
  // staff gate are unchanged — access is still deny-by-default and still owner/manager for the writes.
  //
  /* ══ 🔴 THE TAB-ONLY ACTIONS FOLLOW THE PLAN (10 October 2026 · launch) ══════════════════════════
   * ⛔ IT WAS `places_posts_preview`, A Feature IN NO PLAN, held only through `trucks.feature_overrides`
   * and granted to one truck. **Social media is launched, so the gate is the plan key** —
   * `schedule_graphics`, Pro / Max / trial — which is the same key the Social media tab, the weekly and
   * event post routes and every other surface of this feature now use. ⚠️ ONE KEY, EVERYWHERE.
   *
   * 🔴 AND THE SPLIT IS THE WHOLE POINT, so read it before adding an action to either side:
   *   UNGATED — `sg_places` and `sg_upsert_place`. They are NOT the Places tab's private API. The Add
   *     event modal's place picker and "Tidy up places" both call them (app/manage/[token]/page.tsx
   *     mounts `usePlaces` when the modal opens), and every truck on this branch already has those.
   *     Gating either one would switch off a shipped control to hide a preview tab — the exact mistake
   *     the "no plan gate on Places" note above was written to prevent. `sg_merge_place` stays with
   *     them: it is the tidy-up write, and it is listed as currently unreachable in SchedulePlaces.
   *   GATED — everything that exists ONLY inside the tab. ⛔ THAT IS NOW ONE ACTION: the usual-type
   *     WRITE. The pictures pane and "Events here" were deleted on 5 October 2026 and their five
   *     actions went with them — see the tombstone where they used to be. ⚠️ THE USUAL-TYPE *READ* IS
   *     NOT GATED: it arrives with the `sg_places` rows and is what pre-selects a type in the Add event
   *     modal, which every truck keeps.
   *   ⚠️ A ONE-ENTRY LIST IS STILL A LIST, AND STILL AN ARRAY. Collapsing it to `action === '…'` would
   *     lose the name that says what the rule is, and the next tab-only action would have to re-derive
   *     it.
   * ⚠️ THE MESSAGE NAMES THE PLAN NOW. It said "not switched on for this truck", which was true while
   * no plan sold it and is a lie the moment one does — a Starter truck is being asked to upgrade, not
   * told to wait. ⛔ IT IS THE **SHARED** SENTENCE, from `lib/copy/weeklyPost.ts`, so the screen and the
   * route cannot disagree about which plan this is on. */
  const PLACES_TAB_ONLY = ['sg_place_usual_type']
  if (PLACES_TAB_ONLY.includes(action)) {
    // Stage A2: off by the truck's plan → feature_not_on_plan (naming the plan that has it); off by an override →
    // feature_switched_off.
    const refused = await gateFeature('schedule_graphics')
    if (refused) return refused
  }

  if (action === 'sg_places') {
    /* ── THE READ, THEN THE SEED, THEN THE READ THAT ANSWERS ──────────────────────────────────────
     * ⚠️ A NAMED SELECT, AND EVERY COLUMN IN IT IS ONE THE BRIEF VERIFIED IN PRODUCTION. A column
     * PostgREST cannot see returns 42703 for the WHOLE statement, which here would read as "this
     * truck has no schedule" and seed nothing — silently.
     * ⚠️ `truck_place_id` IS SELECTED, not written: it is the first and strongest step of matching. */
    const windowStart = seedWindowStart(new Date())
    const { data: evRows, error: evErr } = await supabase
      .from('truck_events')
      .select('id, truck_place_id, venue_id, venue_name, event_date, start_time, end_time, status, venue_address, address, postcode, town')
      .eq('truck_id', truck.id)
      .gte('event_date', windowStart)
      .order('event_date', { ascending: true })
      .limit(2000)
    if (evErr) {
      console.error('[sg_places] schedule read failed:', evErr.code, evErr.message)
      return await refuse('schedule_read_failed', 400)
    }
    const events = (evRows ?? []) as PlaceEvent[]

    /* ⚠️ THE THREE POST-PICTURE COLUMNS JOINED THIS LIST (20261015), and they are safe to name here:
     * `event_bg_path/width/height` are added by 20261007, which is long applied — the same migration
     * the single-event post has depended on since it shipped. ⛔ THE PIN IS **NOT** HERE: it comes
     * from its own probed read, because 20261015 may not be applied and one 42703 in this select
     * would empty the whole Places screen rather than show every place with nothing stored. */
    const PLACE_COLS = 'id, venue_id, name_key, name, short_name, address, postcode, area, is_favourite, is_hidden, merged_into_id, event_bg_path, event_bg_width, event_bg_height'
    const readPlaces = async () => {
      const { data, error } = await supabase
        .from('truck_places').select(PLACE_COLS).eq('truck_id', truck.id).order('name', { ascending: true })
      return { rows: (data ?? []) as SgPlace[], error }
    }

    const before = await readPlaces()
    if (before.error) {
      // 🔴 THE MIGRATION NOT BEING APPLIED LANDS HERE (PGRST205/42703). Named, not swallowed: a pane
      // that showed "no places yet" on a missing table would look like a truck with no schedule.
      console.error('[sg_places] places read failed:', before.error.code, before.error.message)
      return await refuse('places_load_failed_migration', 400)
    }

    /* ── 🔴 THE IDEMPOTENT SEED ───────────────────────────────────────────────────────────────────
     * The DATABASE decides there is one row: `on conflict (truck_id, name_key) do nothing` resolves
     * against truck_places_truck_name_key_uidx. Two tabs opening at the same moment both insert, one
     * wins, and both then re-read the same rows.
     * ⚠️ `ignoreDuplicates` IS WHAT MAKES IT `do nothing` RATHER THAN `do update`. An update on
     * conflict would overwrite `name` — the operator's edit — on every refresh.
     * 🔴 AND THE PLAN NEVER TOUCHES A HIDDEN OR MERGED ROW. See `planPlaceSeed`. */
    const plan = planPlaceSeed({ events, places: before.rows, now: new Date() })
    if (plan.inserts.length > 0) {
      const { error } = await supabase.from('truck_places').upsert(
        plan.inserts.map(i => ({ ...i, truck_id: truck.id })),
        { onConflict: 'truck_id,name_key', ignoreDuplicates: true },
      )
      if (error) console.error('[sg_places] seed insert failed:', error.code, error.message)
    }
    for (const a of plan.adopts) {
      // ⚠️ `.is('venue_id', null)` IS THE CONCURRENCY GUARD, not a tidy-up: if another tab adopted this
      // place a millisecond ago, this matches no row instead of overwriting its anchor.
      const { error } = await supabase.from('truck_places')
        .update({ venue_id: a.venue_id, updated_at: new Date().toISOString() })
        .eq('id', a.placeId).eq('truck_id', truck.id).is('venue_id', null)
      if (error) console.error('[sg_places] adopt failed:', error.code, error.message)
    }
    for (const f of plan.fills) {
      /* ⚠️ ONE STATEMENT PER BLANK COLUMN, each with its own `.is(<literal>, null)`. A combined update
       * could not express "fill the address only if it is blank" and would overwrite an operator's
       * address whenever the postcode happened to be empty.
       * 🔴 WRITTEN OUT RATHER THAN LOOPED, and the schema census is why: a `.is(col, null)` over a loop
       * variable is a column name it cannot read, and it failed loudly on exactly that — correctly.
       * A column named by a literal is one the census can check against the migrations. */
      const stamp = new Date().toISOString()
      if (f.address !== undefined) {
        await supabase.from('truck_places').update({ address: f.address, updated_at: stamp })
          .eq('id', f.placeId).eq('truck_id', truck.id).is('address', null)
      }
      if (f.postcode !== undefined) {
        await supabase.from('truck_places').update({ postcode: f.postcode, updated_at: stamp })
          .eq('id', f.placeId).eq('truck_id', truck.id).is('postcode', null)
      }
      if (f.area !== undefined) {
        await supabase.from('truck_places').update({ area: f.area, updated_at: stamp })
          .eq('id', f.placeId).eq('truck_id', truck.id).is('area', null)
      }
    }
    if (plan.collisions.length > 0) {
      // 🔴 LOGGED, NOT RESOLVED. Either two venue anchors want one name_key, or the key belongs to a
      // place the operator hid or merged. Inventing a suffix would name a place they never chose.
      console.warn('[sg_places] name_key collisions (one place kept per key):',
        plan.collisions.map(c => `${c.name_key} <- venue ${c.venue_id}`).join(', '))
    }

    const after = plan.inserts.length || plan.adopts.length || plan.fills.length ? await readPlaces() : before
    if (after.error) {
      console.error('[sg_places] re-read failed:', after.error.code, after.error.message)
      return await refuse('places_load_failed', 400)
    }
    const places = after.rows

    // ⚠️ THE TRUCK'S OWN TODAY, not the server's. The same helper every other date-sensitive read in
    // this route uses; a UTC "today" shows tomorrow's pitch as next from 00:00 UK time in winter.
    const todayLocal = getLocalDateInTz(await truckTimeZone(truck))
    // 🔴 GROUPED THROUGH `placeForEvent`, SO A MERGED PLACE'S EVENTS LAND ON ITS TARGET. That is what
    // makes "B gains A's events" true for Next, Last and the count without rewriting a single event row.
    const { byPlace } = groupEventsByPlace(events, places)

    /* ══ 🔴 THE PIN, FROM ITS OWN PROBED READ (20261015) ═══════════════════════════════════════
     * `truck_places.usual_event_type_id` is added by 20261015. Naming it in `PLACE_COLS` would mean
     * one 42703 fails the WHOLE select and the Places screen shows nothing — a pin migration taking
     * down the place list. Two reads; one blast radius each, the rule this build follows throughout.
     * ⚠️ IT FAILS **OPEN** TO "NOTHING STORED", which is what every place is today and is a true
     * answer: no choice is stored, so the existing newest-event rule decides and the pill row shows
     * that rule's answer. Nothing is published either way. */
    const usualTypeByPlace = new Map<string, string>()
    /** Place ids pinned to STANDARD (20261016). ⚠️ A SET, because the value is the membership. */
    const standardPinned = new Set<string>()
    {
      /* ⚠️ 20261016'S COLUMN IS NAMED HERE, AND A 42703 COSTS THE PINS TOO — so the read is retried
       * with only 20261015's column. A truck on 20261015 must not lose the pins it has already set
       * because a newer column it does not have yet failed the statement. */
      let pins: { id: string; usual_event_type_id: string | null; usual_type_is_standard?: boolean | null }[] = []
      const first = await supabase
        .from('truck_places').select('id, usual_event_type_id, usual_type_is_standard').eq('truck_id', truck.id)
      if (!first.error) {
        pins = (first.data as typeof pins | null) ?? []
      } else if (['42703', 'PGRST204'].includes(first.error.code || '')) {
        const again = await supabase
          .from('truck_places').select('id, usual_event_type_id').eq('truck_id', truck.id)
        if (!again.error) pins = (again.data as typeof pins | null) ?? []
      } else if (!['42P01', 'PGRST205'].includes(first.error.code || '')) {
        console.error('[sg_places] pin read failed:', first.error.code, first.error.message)
      }
      for (const r of pins) {
        if (r.usual_type_is_standard === true) { standardPinned.add(r.id); continue }
        if (r.usual_event_type_id) usualTypeByPlace.set(r.id, r.usual_event_type_id)
      }
    }

    /* ══ 🔴 WHAT THE HISTORY RULE GIVES EACH PLACE, RESOLVED HERE (5 October 2026) ════════════════
     * ⛔ THIS BEGAN AS A LABEL AND IS NOW THE ANSWER ITSELF. The dropdown's first option used to read
     * "Automatic (Standard)" for every place, always — a hardcoded word. For a wedding venue whose last
     * three bookings were Private that was simply false, and it was false on the screen whose job is to
     * tell the operator what will happen. The dropdown is gone; the pill row SELECTS this type for a
     * place nobody has set, with no special label, so it is no longer describing a mechanism — it is the
     * truck's answer to "what comes up when I pick this place?".
     *
     * 🔴 IT IS THE SAME FUNCTION THE PRE-SELECTION USES. `readPlaceTypeHistory` is the automatic rule
     * (§70.3, "the newest event at this place supplies the type") lifted out of
     * `usualTypeForPlace` so there is ONE definition: the label and the behaviour cannot drift.
     * ⚠️ `placeForEvent` RESOLVES EACH PLACE TO ITS MERGE TARGET before the lookup, because a pitch
     * the operator merged away has no history of its own — its events belong to the target now, which
     * is the same thing `groupEventsByPlace` above does for Next and Last.
     * ⚠️ THE NAMES COME FROM ONE MORE CHEAP READ, and an id with no name resolves to Standard. The
     * client could have mapped ids to names from the list it already holds, but that list excludes
     * the Private type on a truck without the key — and the label would then silently say Standard.
     * ⚠️ A FAILED READ MEANS NO ANSWER, NOT A WRONG ONE: both fields are null, and the pill row falls
     * back to Standard — which is what the rule itself returns with no history, so the fallback is the
     * rule's own answer rather than a guess. */
    const autoByPlace = new Map<string, string | null>()
    let autoNames = new Map<string, string>()
    let autoOk = false
    {
      const hist = await readPlaceTypeHistory(supabase, truck.id, placeForEvent)
      autoOk = hist.ok
      if (hist.ok) {
        for (const p of places) {
          const target = placeForEvent({ truck_place_id: p.id }, places)
          const key = target?.id ?? p.id
          autoByPlace.set(p.id, hist.newestTypeByPlace.has(key) ? (hist.newestTypeByPlace.get(key) ?? null) : null)
        }
        const wanted = [...new Set([...autoByPlace.values()].filter((v): v is string => !!v))]
        if (wanted.length) {
          const { data: tn } = await supabase
            .from('event_types').select('id, name').eq('truck_id', truck.id).in('id', wanted)
          autoNames = new Map(((tn as { id: string; name: string }[] | null) ?? []).map(t => [t.id, t.name]))
        }
      }
    }

    /* ── THE PLACE'S SUBURB AND REGION (address-formats-2) — A SEPARATE, PROBED READ, like the usual type above: until
     * 20261030_address_suburb_region.sql is applied the columns do not exist and naming them in PLACE_COLS would fail
     * the whole list. Here a failure is "none". A key is added to a place only when it holds a value, so a GB or US
     * place (whose forms never write them) answers exactly as before. */
    const placeExtras = new Map<string, { suburb?: string; region?: string }>()
    try {
      const { data: ex, error: exErr } = await supabase.from('truck_places').select('id, suburb, region').eq('truck_id', truck.id)
      if (!exErr) for (const r of (ex ?? []) as { id: string; suburb?: string | null; region?: string | null }[]) {
        const o: { suburb?: string; region?: string } = {}
        if (r.suburb) o.suburb = r.suburb
        if (r.region) o.region = r.region
        if (o.suburb || o.region) placeExtras.set(r.id, o)
      }
    } catch { /* no suburbs or regions — the list reads as before */ }

    return NextResponse.json({
      ok: true,
      places: places.map(p => {
        const mine = byPlace.get(p.id) ?? []
        const next = nextEventAt(mine, todayLocal)
        const last = lastEventAt(mine, todayLocal)
        return {
          id: p.id,
          venue_id: p.venue_id ?? null,
          /* 🔴 `name_key` IS RETURNED SO THE CLIENT CAN USE THE SHARED MATCHING RULE. The Add event
           * modal needs "which events happened at this place" to default the van, and
           * `placeForEvent` needs all three identities — the link, the anchor and the key. Sending
           * only two would have meant a weaker rule on the client than on the server. */
          name_key: p.name_key,
          name: p.name ?? '',
          short_name: p.short_name ?? null,
          address: p.address ?? null,
          area: p.area ?? null,
          postcode: p.postcode ?? null,
          is_favourite: p.is_favourite === true,
          is_hidden: p.is_hidden === true,
          merged_into_id: p.merged_into_id ?? null,
          next_event_date: next?.event_date ?? null,
          next_start_time: next?.start_time ?? null,
          next_end_time: next?.end_time ?? null,
          last_event_date: last?.event_date ?? null,
          last_start_time: last?.start_time ?? null,
          last_end_time: last?.end_time ?? null,
          traded_last_year: tradedCountInLastYear(mine, todayLocal),
          /* ── 🔴 THE PLACES TAB'S OWN FOUR FIELDS (20261015) ───────────────────────────────────
           * ⚠️ READ FROM `p`, WHICH IS A `select(PLACE_COLS)` — so the three post-picture columns and
           * the pin had to join that list. They are all on `truck_places` already except the pin,
           * which 20261015 adds; `usualTypeByPlace` is a SEPARATE probed read for the reason every
           * other new column in this build is read separately (see its own note). */
          event_bg_path: (p as { event_bg_path?: string | null }).event_bg_path ?? null,
          event_bg_width: (p as { event_bg_width?: number | null }).event_bg_width ?? null,
          event_bg_height: (p as { event_bg_height?: number | null }).event_bg_height ?? null,
          usual_event_type_id: usualTypeByPlace.get(p.id) ?? null,
          /* 🔴 "Stored as Standard" AS A REAL STATE (20261016) — distinct from an unset row, which is
           * NULL in both columns. See the migration for why it cannot be a sentinel in the id column. */
          usual_type_is_standard: standardPinned.has(p.id),
          /* 🔴 WHAT THE RULE GIVES THIS PLACE **TODAY** — the pill the row shows when nothing is
           * stored. ⚠️ null/null WHEN THE HISTORY READ FAILED, which the pill row draws as Standard,
           * because that is the rule's own answer with no history. */
          usual_automatic_type_id: autoOk ? (autoByPlace.get(p.id) ?? null) : null,
          usual_automatic_type_name: autoOk
            ? (autoNames.get(autoByPlace.get(p.id) ?? '') ?? STANDARD_TYPE_NAME)
            : null,
          /* 🔴 "used N times" — EVERY traded event at this place, not the last year's. The list line
           * already shows "N times in the last year"; the detail pane's heading is the lifetime
           * figure, which is the one that answers "is this a regular pitch?". */
          used_count: mine.filter(e => countsAsTraded(e.status)).length,
          ...placeExtras.get(p.id),
        }
      }),
    })
  }

  if (action === 'sg_upsert_place') {
    const id = typeof body.id === 'string' && body.id ? body.id : null
    const name = String(body.name ?? '').trim()

    if (!id) {
      // ── "+ New place" — a manual place, no venue anchor ─────────────────────────────────────────
      if (!name) return await refuse('place_name_required', 400)
      const name_key = normalisePlaceName(name)
      if (!name_key) return await refuse('place_name_no_letters', 400)
      /* 🔴 CONFLICT-TOLERANT, AND IT ANSWERS WITH THE EXISTING ROW. Typing the name of a place the
       * seeder already created is not an error to show an operator — it is the place they were looking
       * for. `ignoreDuplicates` then a read-back returns it, selected, rather than a red message.
       * ⚠️ THAT INCLUDES A HIDDEN OR MERGED ROW: the insert is dropped and the existing row comes back,
       * so typing the name of something they hid does not create a duplicate and does not un-hide it.
       * The pane then shows it under "Show hidden places", which is where it is. */
      const { error } = await supabase.from('truck_places').upsert(
        { truck_id: truck.id, venue_id: null, name_key, name, address: null, postcode: null, area: null },
        { onConflict: 'truck_id,name_key', ignoreDuplicates: true },
      )
      if (error) {
        console.error('[sg_upsert_place] insert failed:', error.code, error.message)
        return await refuse('place_add_failed', 400)
      }
      const { data: row } = await supabase.from('truck_places')
        .select('id').eq('truck_id', truck.id).eq('name_key', name_key).maybeSingle()
      return NextResponse.json({ ok: true, id: row?.id ?? null })
    }

    // ── An edit to the detail cards, or a Favourite / Hide toggle ──────────────────────────────────
    /* ⚠️ ONLY KEYS PRESENT IN THE BODY ARE WRITTEN, the rule `update_settings` follows: a partial save
     * must never null the fields it did not mention. `''` becomes NULL for the optional fields, because
     * a cleared box means "not set". */
    const patch: Record<string, unknown> = {}
    if ('name' in body) {
      if (!name) return await refuse('place_name_required', 400)
      /* 🔴 `name_key` IS NOT RE-DERIVED FROM AN EDITED NAME, and this is the one that would be easy to
       * get wrong. The key is what the truck's EVENTS say; "Name on posts" is what the operator wants
       * the public to read. Re-keying on a rename would silently orphan every event at that place —
       * the row would survive with no dates under it and no error anywhere. */
      patch.name = name
    }
    for (const k of ['short_name', 'address', 'postcode', 'area'] as const) {
      if (k in body) {
        const v = String(body[k] ?? '').trim()
        patch[k] = v === '' ? null : v
      }
    }
    // The two booleans. ⚠️ STRICT `=== true/false`, so a missing key is "leave it" and never "false".
    if (typeof body.is_favourite === 'boolean') patch.is_favourite = body.is_favourite
    if (typeof body.is_hidden === 'boolean') {
      patch.is_hidden = body.is_hidden
      /* 🔴 UN-HIDING A MERGED PLACE ALSO UN-MERGES IT, and that is the only way back. "Show hidden
       * places" exists so a hide can be undone; a place that came back into the list while still
       * pointing at another one would show with none of its own events, because they all resolve to
       * the target. One control, one coherent outcome. */
      if (body.is_hidden === false) patch.merged_into_id = null
    }
    /* ── SUBURB AND REGION (address-formats-2) — ONLY WHEN THE BODY NAMES THEM (a Places editor whose format has the
     * field; GB and US never send them), and IN THEIR OWN UPDATE, so until 20261030_address_suburb_region.sql is
     * applied the other fields still save and only these are lost (logged). The region is stored as its code in the
     * truck's format's list — an Australian place stores its STATE ("NSW"). */
    const extra: Record<string, unknown> = {}
    if ('suburb' in body) { const v = String(body.suburb ?? '').trim(); extra.suburb = v === '' ? null : v.slice(0, 120) }
    if ('region' in body) extra.region = normaliseRegion(body.region, await addressFormatForTruck(truck))
    if (Object.keys(patch).length === 0 && Object.keys(extra).length === 0) return NextResponse.json({ ok: true })
    if (Object.keys(patch).length > 0) {
      patch.updated_at = new Date().toISOString()
      const { error } = await supabase.from('truck_places')
        .update(patch).eq('id', id).eq('truck_id', truck.id)
      if (error) {
        console.error('[sg_upsert_place] update failed:', error.code, error.message)
        return await refuse('place_save_failed', 400)
      }
    }
    if (Object.keys(extra).length > 0) {
      const { error: exErr } = await supabase.from('truck_places')
        .update({ ...extra, updated_at: new Date().toISOString() }).eq('id', id).eq('truck_id', truck.id)
      if (exErr) console.warn('[sg_upsert_place] suburb/region not saved (migration 20261030_address_suburb_region not applied?):', exErr.message)
    }
    return NextResponse.json({ ok: true, id })
  }

  /* ══ 🔴 THE PLACES TAB: THE PIN (20261015) ═══════════════════════════════════════════════════════
   * Writes `truck_places.usual_event_type_id`. NULL is "nothing stored" — the existing rule that the
   * newest event at this place supplies the type (§70.3) — and that is the whole vocabulary.
   * ⚠️ THE **SCREEN** NO LONGER OFFERS THAT THIRD CHOICE (5 October 2026). The Places tab is a pill row
   * and `savePin` sends `'standard'` or a uuid, never null. This route still accepts null, because the
   * storage is unchanged and `clearOwn` and any older caller send it — removing it would be a breaking
   * change to a wire format for no gain.
   *
   * ⛔ THE TYPE ID IS VALIDATED AGAINST THE TOKEN'S TRUCK, AND A FOREIGN ONE BECOMES NULL rather than
   * an error. The database cannot enforce it (a composite FK would need `event_types (id, truck_id)`
   * unique, which it is not declared as — see 20261015's note), so this is the only guard. Silently
   * resolving to "nothing stored" is the same posture `resolveRequestedTypeId` takes for an event's
   * type: the FK would refuse a non-existent id anyway, and a failed save of a real edit is worse for
   * the operator than quietly getting the honest answer.
   * ⚠️ IT ALSO ACCEPTS THE PRIVATE TYPE, deliberately. A wedding venue that only ever has private
   * bookings should come up as Private — and it is not silent: Add event opens the purple panel with
   * the explanation, so the operator sees it before saving. Confirmed by Dominic, 5 October 2026. */
  if (action === 'sg_place_usual_type') {
    const placeId = String(body.placeId ?? '')
    if (!placeId) return refuse('sg_place_id_required', 400)
    /* ══ 🔴 THREE CHOICES, AND EACH WRITES **BOTH** COLUMNS (20261016) ═════════════════════════════
     * The vocabulary on the wire is: absent/null/'' ⇒ nothing stored · `'standard'` ⇒ Standard · a
     * uuid ⇒ that type. And the three writes are:
     *     nothing stored → usual_event_type_id = NULL,  usual_type_is_standard = false
     *     Standard       → usual_event_type_id = NULL,  usual_type_is_standard = TRUE
     *     a type         → usual_event_type_id = <id>,  usual_type_is_standard = false
     * ⚠️ ONLY THE SECOND AND THIRD ARE REACHABLE FROM THE SCREEN NOW — the pill row cannot say
     * "neither". The first stays because it is the state every unset row is already in.
     * 🔴 BOTH COLUMNS, IN ONE STATEMENT, EVERY TIME. Writing only the one that changed is how
     * (true, <uuid>) gets created — switch a place from Standard to Private and the boolean would
     * still say Standard, which the resolution order then obeys. One statement cannot be half done.
     * ⛔ `'standard'` IS A LITERAL ON THE WIRE, NOT A RESERVED UUID. Standard has no `event_types`
     * row — it IS the truck's own settings (§70.2) — so there is no id to send. 20261016's note
     * records why a magic uuid was refused.
     *
     * ⛔ A TYPE ID IS VALIDATED AGAINST THE TOKEN'S TRUCK, AND A FOREIGN ONE STORES NOTHING rather
     * than erroring. The database cannot enforce it (a composite FK would need `event_types
     * (id, truck_id)` unique, which it is not declared as — see 20261015's note), so this is the only
     * guard. Silently storing nothing is the posture `resolveRequestedTypeId` takes for an
     * event's type: the FK would refuse a non-existent id anyway, and a failed save of a real edit is
     * worse for the operator than quietly getting the honest answer. */
    const raw = body.typeId === null || body.typeId === undefined || body.typeId === ''
      ? null : String(body.typeId)
    const wantStandard = raw === 'standard'
    const wanted = wantStandard ? null : raw
    let typeId: string | null = null
    if (wanted) {
      const { data: t } = await supabase
        .from('event_types').select('id').eq('id', wanted).eq('truck_id', truck.id).maybeSingle()
      typeId = (t as { id: string } | null)?.id ?? null
    }
    const { error } = await supabase
      .from('truck_places')
      .update({
        usual_event_type_id: typeId,
        // ⚠️ NEVER BOTH. A type id and the Standard flag are mutually exclusive by construction here.
        usual_type_is_standard: wantStandard && !typeId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', placeId).eq('truck_id', truck.id)
    if (error) {
      /* ⚠️ THE MISSING MIGRATION IS NAMED, not swallowed: an operator pressing a control that cannot
       * store anything deserves to be told why rather than watching it snap back. */
      const missing = ['42703', '42P01', 'PGRST204', 'PGRST205'].includes(error.code || '')
      /* ⚠️ BOTH MIGRATIONS ARE NAMED. The statement writes both columns, so either one missing
       * fails it — and telling the operator to run 20261015 when it is 20261016 that is absent
       * sends them to check something that is already applied.
       * Language Phase 1d Part 2: our sentence is `errorsManage.sg_usual_type_migration`; the database's own
       * message is passed on unchanged and without a code. */
      return missing
        ? refuse('sg_usual_type_migration', 400)
        : NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ ok: true, usual_event_type_id: typeId, usual_type_is_standard: wantStandard && !typeId })
  }

  /* ══ ⛔ FIVE ACTIONS WERE DELETED HERE (5 October 2026, Dominic) ═══════════════════════════════
   *
   *   `sg_place_pictures` · `sg_place_picture_url` · `sg_place_picture_save` · `sg_place_picture_remove`
   *   `sg_place_events`
   *
   * ── 🔴 THE FOUR PICTURE ACTIONS: THE ONLY SCREEN THAT CALLED THEM IS GONE ────────────────────────
   * They served "Your own pictures" on the Places tab — a per-place reference library in
   * `place_pictures`. Nothing read it: no post, no feed, no export, no other screen. The pane's own
   * copy had to say so in capitals every time it was drawn, and a feature whose description is mostly a
   * warning about what it is NOT is a feature nobody asked for. "Picture for posts" — the one picture
   * that does reach a poster — was always `truck_places.event_bg_path` and goes through
   * /api/weekly-post, which is untouched.
   * ⚠️ `public.place_pictures` IS STILL THERE, WITH ITS ROWS AND ITS OBJECTS. Dropping the table is a
   * migration this change does not need, and the files an operator uploaded are theirs. Nothing reads
   * it from this route any more, and `scripts/places-tab.cjs` asserts that nothing reads it at all.
   * ⛔ SO DO NOT "TIDY UP" THE TABLE WITHOUT ASKING. Deleting it would delete somebody's photographs.
   *
   * ── 🔴 `sg_place_events`: THE SCHEDULE IS THE ANSWER TO "WHAT HAPPENS HERE" ──────────────────────
   * It fed the two "Events here" boxes — one under the place's fields, one at the bottom of the page —
   * which printed the next event, the last few events and a lifetime count on the screen whose job is a
   * place's SETTINGS. The Events section, one pill away, is the real schedule, and it is the one that
   * can be filtered, edited and posted from. Two renderings of the same events, one of them read-only,
   * is how a reader comes to doubt both.
   * ⚠️ NEXT AND LAST ARE STILL COMPUTED, in `sg_places`, because the LIST rows show them. That is the
   * same `groupEventsByPlace` + `placeForEvent` grouping this action used — nothing about merged places
   * was lost with it.
   *
   * ⛔ NOTHING ELSE CALLED EITHER SET. They were Places-tab-only, which is exactly why they were on the
   * gated side of `PLACES_TAB_ONLY` — and that list is now one entry long. */

  if (action === 'sg_merge_place') {
    /* ── 🔴 "A IS REALLY B" ───────────────────────────────────────────────────────────────────────
     * One write to ONE row: A gets `merged_into_id` and `is_hidden`. B gains A's events through
     * MATCHING, not through a rewrite — no `truck_events` row is touched, which is the whole reason
     * this is safe to offer on a table live ordering reads.
     * ⚠️ THE DECISION IS MADE IN THE SHARED MODULE (`mergeRefusal` / `mergePatch`), over the truck's
     * own rows, so the refusals are the same ones the harness tests and the pane can predict. */
    const fromId = String(body.id ?? '')
    const intoId = String(body.into_id ?? '')
    const { data: rows, error: readErr } = await supabase
      .from('truck_places').select('id, name, name_key, is_hidden, merged_into_id')
      .eq('truck_id', truck.id)
    if (readErr) {
      console.error('[sg_merge_place] read failed:', readErr.code, readErr.message)
      return refuse('sg_merge_read_failed', 400)
    }
    const all = (rows ?? []) as SgPlace[]
    /* 🔴 `mergeRefusal` STILL DECIDES (one rule, shared with the pane and the harness). Language Phase 1d Part 2: when it
     * refuses, the CODE is told apart by the same ids it checked, in its order — never by comparing its words (rule 6).
     * ⚠️ lib/schedule-graphics/places.ts still returns its en-GB sentence; returning a code there is its owner's step. */
    if (mergeRefusal({ fromId, intoId, places: all })) {
      const ids = new Set(all.map(p => p.id))
      return refuse(
        !fromId || !intoId ? 'sg_merge_pick'
          : !ids.has(fromId) ? 'sg_merge_from_gone'
          : !ids.has(intoId) ? 'sg_merge_into_gone'
          : fromId === intoId ? 'sg_merge_self'
          : 'sg_merge_cycle',
        400)
    }
    const patch = mergePatch({ fromId, intoId, places: all })
    if (!patch) return refuse('sg_merge_impossible', 400)
    const { error } = await supabase.from('truck_places')
      .update({ merged_into_id: patch.merged_into_id, is_hidden: true, updated_at: new Date().toISOString() })
      .eq('id', patch.placeId).eq('truck_id', truck.id)
    if (error) {
      console.error('[sg_merge_place] write failed:', error.code, error.message)
      return refuse('sg_merge_write_failed', 400)
    }
    return NextResponse.json({ ok: true, into_id: patch.merged_into_id })
  }


  /* ── forecast-2: MARKET NOTES (public.event_notes; no screen yet) ─────────────────────────────────────────────────────────────────────
   * add_event_note { eventId, body, tag?, language? } · update_event_note { noteId, body?, tag?, language? } · delete_event_note { noteId }
   * (soft) · list_event_notes { eventId?, from?, to? }. The owner and managers (and an admin) everything; staff add and list, and edit only
   * their own notes (forecast-3: and delete only their own). The rules and the refusals are lib/forecast/event-notes.ts's. */
  if (action === 'add_event_note' || action === 'update_event_note' || action === 'delete_event_note' || action === 'list_event_notes') {
    const notes = await import('@/lib/forecast/event-notes')
    const actor = { truckId: truck.id as string, role: requestingUserRole, userId: requestingUserId, isAdmin: requestingIsAdmin, defaultLanguage: await truckLocale() }
    const r = action === 'add_event_note' ? await notes.addEventNote(supabase, actor, body)
      : action === 'update_event_note' ? await notes.updateEventNote(supabase, actor, body)
      : action === 'delete_event_note' ? await notes.deleteEventNote(supabase, actor, body)
      : await notes.listEventNotes(supabase, actor, body)
    if (!r.ok) return 'code' in r ? await refuse(r.code, r.status) : NextResponse.json({ error: r.message }, { status: 500 })
    return NextResponse.json(r)   // { ok: true, note } · { ok: true, id } · { ok: true, notes }
  }

  /* ── forecast-3: THE MARKET OUTLOOK (lib/forecast/outlook.ts; no screen yet) ─────────────────────────────────────────────────────────────
   * get_market_outlook { eventIds?, days? } → { markets: [{ event, prep, forecast, weather, notes }], withheld, forecastOff }. Everyone with
   * access gets the prep (with the orders' notes), the weather and the market notes, on every plan; staff never get the forecast
   * (`withheld: ['forecast']` — forecast-4, Dominic 30 Nov). Only the forecast follows the 'forecasting' key (no plan_features row = on). Read-only. */
  if (action === 'get_market_outlook') {
    const { marketOutlook } = await import('@/lib/forecast/outlook')
    const forecastOff = !truckCan(truck, await getPlanCatalog(), 'forecasting')   // allowed or not; no words needed (the forecast is left out)
    try {
      const r = await marketOutlook(supabase, { truck, tz: await truckTimeZone(truck), role: requestingUserRole, forecastAllowed: !forecastOff, now: new Date() }, body)
      if (!r.ok) return await refuse(r.code, r.status)
      return NextResponse.json(r)
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
    }
  }

  /* ── reviews-1 (25 December 2026): SETTINGS › ASK FOR GOOGLE REVIEWS (lib/reviews/settings.ts; docs/reviews-1-report.md) ───────────────────
   * Every plan (no feature gate). get_review_settings → { settings, findAvailable }. update_review_settings { enabled?, link?, place?, timing? }
   * → { settings } — can't be switched on without a valid Google review link ('invalid_url'). find_google_business { query } → { state,
   * results: [{ placeId, name, address }] } — one Google Places Text Search in the truck's country, 20 per 10 minutes per truck. */
  if (action === 'get_review_settings') {
    const { readReviewSettings, findAvailable } = await import('@/lib/reviews/settings')
    try {
      return NextResponse.json({ settings: await readReviewSettings(supabase, truck.id), findAvailable: findAvailable() })
    } catch { return refuse('settings_save_failed', 500) }
  }
  if (action === 'update_review_settings') {
    const { saveReviewSettings } = await import('@/lib/reviews/settings')
    const r = await saveReviewSettings(supabase, truck.id, { enabled: body.enabled, link: body.link, place: body.place, timing: body.timing }, requestingUserId)
    if (!r.ok) return refuse(r.code, r.code === 'invalid_url' ? 400 : 500)
    return NextResponse.json({ ok: true, settings: r.settings })
  }
  if (action === 'find_google_business') {
    const { findBusiness } = await import('@/lib/reviews/settings')
    try {
      const { reviewPlaceSearchRatelimit } = await import('@/lib/ratelimit')
      const lim = await reviewPlaceSearchRatelimit.limit(`review-place:${truck.id}`)
      if (!lim.success) {
        console.warn(`[ratelimit] REFUSED limiter=review-place-search key=review-place:${truck.id} — returning 429`)
        return refuse('domain_too_many_checks', 429)
      }
    } catch (err) {
      console.error('[find_google_business] rate-limit check failed, allowing through:', err)
    }
    const r = await findBusiness(typeof body.query === 'string' ? body.query : '', (truck as { country?: string | null }).country ?? null)
    return NextResponse.json(r.state === 'ok' ? r : { state: 'none', reason: r.reason, results: [] })
  }

  /* ── loyalty-2 (25 December 2026): SETTINGS › LOYALTY — THE STAMP CARD (lib/loyalty/settings.ts; docs/loyalty-2-report.md) ──────────────
   * get_loyalty_settings → { available: false } while the global switch is off (the local override in development aside), else
   * { available, planAllows, settings, items, look, logoStamp, emoji } (stamps-colour-1). update_loyalty_settings { enabled?, stampsRequired?,
   * rewardType?, rewardMenuItemId?, rewardAmountMinor?, rewardLabel?, rewardExpiry?, stampStyle? } → { ok, settings, look } — Pro and
   * Unlimited only (the 'loyalty' key; Pay as you go sees it locked); a bad field → settings_save_failed with `problems`. */
  if (action === 'get_loyalty_settings') {
    const { loyaltyPage } = await import('@/lib/loyalty/settings')
    try {
      return NextResponse.json(await loyaltyPage(supabase, truck as never, truckCan(truck, await getPlanCatalog(), 'loyalty' as Feature), req))
    } catch (e) {
      console.error('[loyalty] settings read failed:', e instanceof Error ? e.message : e)
      return refuse('settings_save_failed', 500)
    }
  }
  if (action === 'update_loyalty_settings') {
    const refused = await gateFeature('loyalty' as Feature)
    if (refused) return refused
    const { loyaltySwitchOn } = await import('@/lib/loyalty/gate')
    if (!(await loyaltySwitchOn(supabase, req))) return refuse('unknown_action', 400)
    const { saveLoyalty } = await import('@/lib/loyalty/settings')
    const r = await saveLoyalty(supabase, truck as never, body, requestingUserId)
    if (!r.ok) return refuse('settings_save_failed', 400, {}, { problems: r.problems })
    return NextResponse.json(r)
  }

  // ── accounting-1 (25 December 2026, docs/accounting-1-report.md) ──────────────────────────────────────────────────────────────
  // Reports › "Download for your accounting software": every plan. The answer is the CSV's text and its file name (the screen saves it).
  if (action === 'get_accounting_file') {
    const format = String(body.format ?? '')
    const { accountingFile, accountingOffer } = await import('@/lib/accounting/export')
    if (format === 'offer') {
      // accounting-1 review: with a range, also whether it has sales ("No sales in these dates." instead of the buttons)
      const from = typeof body.from === 'string' ? body.from : undefined, to = typeof body.to === 'string' ? body.to : undefined
      // reports-one-1: + the truck's "Your accountant uses" (null = not chosen) — the Download menu puts their file first
      try { return NextResponse.json({ ...(await accountingOffer(supabase, truck as never, from, to)), accountantUses: await readAccountantSoftware(supabase, truck.id) }) } catch (e) {
        console.error('[accounting] offer failed:', e instanceof Error ? e.message : e)
        return NextResponse.json({ ok: false, reason: 'failed' }, { status: 500 })
      }
    }
    if (!['xero', 'quickbooks', 'sage', 'accountant'].includes(format)) return refuse('unknown_action', 400)
    try {
      return NextResponse.json(await accountingFile(supabase, truck as never, format as 'xero', String(body.from ?? ''), String(body.to ?? '')))
    } catch (e) {
      console.error('[accounting] file failed:', e instanceof Error ? e.message : e)
      return NextResponse.json({ ok: false, reason: 'failed' }, { status: 500 })
    }
  }
  // Settings › Accounting: shown only when a program's app is set up (env vars); locked on Pay as you go (Pro and Unlimited).
  if (action === 'get_accounting_settings') {
    const { accountingPage } = await import('@/lib/accounting/service')
    try {
      const planAllows = truckCan(truck, await getPlanCatalog(), 'accounting_connection' as Feature)
      // reports-sales-1: the dev server's preview (lib/accounting/preview.ts) — accounting-1's fixture connection while no keys are set.
      const pv = await import('@/lib/accounting/preview')
      const pstate = pv.accountingPreviewState(req)
      if (pstate) {
        const { loadChargeRules } = await import('@/lib/order-charge-rules')
        const taxWord = (await loadChargeRules(truck as never)).taxLabel || 'VAT'
        return NextResponse.json({ ...pv.previewAccountingPage(pstate, planAllows, taxWord, pv.providersNeedingKeys(req), pv.accountingPreviewTrouble(req)),
          accountantUses: await readAccountantSoftware(supabase, truck.id) })
      }
      const page = await accountingPage(supabase, truck as never, planAllows)
      // reports-layout-1: "{day} is waiting for {event} to be closed." — the oldest day an event left open holds back (connected trucks).
      if (page.available && page.connection) {
        const { waitingDay } = await import('@/lib/accounting/history')
        const { truckBooks } = await import('@/lib/accounting/export')
        const b = await truckBooks(truck as never)
        return NextResponse.json({ ...page, waiting: await waitingDay(supabase, truck as never, b.locale, b.timeZone), needsKeys: pv.providersNeedingKeys(req), accountantUses: await readAccountantSoftware(supabase, truck.id) })
      }
      return NextResponse.json(page.available ? { ...page, needsKeys: pv.providersNeedingKeys(req), accountantUses: await readAccountantSoftware(supabase, truck.id) } : page)
    } catch (e) {
      console.error('[accounting] settings read failed:', e instanceof Error ? e.message : e)
      return refuse('settings_save_failed', 500)
    }
  }
  // reports-one-1: "Your accountant uses" (Reports › Sales › Accounting panel) — xero | quickbooks | sage | freeagent | other, or null to clear.
  // Every plan (it only orders the Download menu); owner and manager. Saved for real even in the dev preview (it is only this truck's choice).
  if (action === 'set_accountant_software') {
    const v = body.software === null ? null : String(body.software ?? '')
    if (v !== null && !(ACCOUNTANT_SOFTWARE as readonly string[]).includes(v)) return refuse('settings_save_failed', 400)
    try { await saveAccountantSoftware(supabase, truck.id, v as AccountantSoftware | null); return NextResponse.json({ ok: true, accountantUses: v }) } catch (e) {
      console.error('[accounting] accountant software save failed:', e instanceof Error ? e.message : e)
      return refuse('settings_save_failed', 500)
    }
  }
  // reports-one-2: Download › "Sales summary (PDF)" in the iOS / Android apps, where the share sheet can't take the file (Android): the phone's
  // PDF is kept in the private bucket report-pdfs for an hour at most and the answer is its 15-minute link, which the app opens in the
  // phone's browser (lib/reports/summary-pdf-store.ts). Only a PDF of 3 MB or less; every plan (it is the screen's own summary).
  if (action === 'summary_pdf_link') {
    const { summaryPdfBytes, storeSummaryPdf } = await import('@/lib/reports/summary-pdf-store')
    const bytes = summaryPdfBytes(body.pdf)
    if (!bytes) return refuse('settings_save_failed', 400)
    try { return NextResponse.json({ ok: true, url: await storeSummaryPdf(supabase, truck.id, bytes, String(body.name ?? '')) }) } catch (e) {
      console.error('[summary-pdf] store failed:', e instanceof Error ? e.message : e)
      return refuse('settings_save_failed', 500)
    }
  }
  if (action === 'update_accounting_settings' || action === 'accounting_create_accounts' || action === 'accounting_send_now' || action === 'accounting_disconnect') {
    const { configuredProviders } = await import('@/lib/accounting/config')
    // reports-sales-1: the dev server's preview answers "done" and writes nothing (no row, no program reached). Its Disconnect switches the
    // preview to its not-connected state for this browser (the ? menu's Dev preview switch puts it back).
    const pv = await import('@/lib/accounting/preview')
    if (pv.accountingPreviewOn(req)) {
      if (action === 'accounting_disconnect') {
        const res = NextResponse.json({ ok: true })
        res.cookies.set(pv.ACCOUNTING_PREVIEW_COOKIE, 'disconnected', { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
        return res
      }
      return NextResponse.json(action === 'accounting_send_now' ? { ok: true, result: { sent: [], drafted: [] } }
        : action === 'accounting_create_accounts' ? { ok: true, created: [] } : { ok: true })
    }
    if (!configuredProviders().length) return refuse('unknown_action', 400)
    // Disconnect is always allowed (a truck that left Pro can still remove its tokens); the rest need the plan.
    if (action !== 'accounting_disconnect') { const refused = await gateFeature('accounting_connection' as Feature); if (refused) return refused }
    const svc = await import('@/lib/accounting/service')
    try {
      const r = action === 'update_accounting_settings' ? await svc.saveAccounting(supabase, truck as never, body)
        : action === 'accounting_create_accounts' ? await svc.createAccounts(supabase, truck as never)
        : action === 'accounting_send_now' ? await svc.sendNow(supabase, truck as never)
        : await svc.disconnect(supabase, truck as never)
      return NextResponse.json(r, { status: r.ok ? 200 : 400 })
    } catch (e) {
      console.error(`[accounting] ${action} failed:`, e instanceof Error ? e.message : e)
      return refuse('settings_save_failed', 500)
    }
  }

  /* ── reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md) ─────────────────────────────────────────────────────────────
   * get_forecast_review → { markets: [{ eventId, date, venue, expected, low, high, actual, tag }] } — Reports › Forecasts' "How close were
   * we?": the latest recorded forecasts against what happened (forecast_snapshots), early-closed and stopped markets left out. Pro and
   * Unlimited ('forecasting'). Read-only. */
  if (action === 'get_forecast_review') {
    const refused = await gateFeature('forecasting' as Feature); if (refused) return refused
    const { forecastReview } = await import('@/lib/forecast/review')
    try {
      return NextResponse.json({ ok: true, markets: await forecastReview(supabase, truck as never, await truckTimeZone(truck), new Date()) })
    } catch (e) {
      console.error('[forecast] review failed:', e instanceof Error ? e.message : e)
      return refuse('settings_save_failed', 500)
    }
  }
  /* get_accounting_history { from?, to? } → the status card's connection and "DAILY SUMMARIES" (lib/accounting/history.ts): one row per
   * trading day, newest first (default the last 14), read-only — nothing is closed by looking. Every plan (the files are); the
   * connection part says whether the plan allows it. */
  if (action === 'get_accounting_history') {
    const { accountingHistory } = await import('@/lib/accounting/history')
    try {
      const { accountingPreviewState, accountingPreviewTrouble, previewHistoryConn } = await import('@/lib/accounting/preview')   // reports-sales-1: dev preview
      const trouble = accountingPreviewTrouble(req)   // reports-one-1: "Pretend a day didn't send" / "Pretend Xero is disconnected"
      const r = await accountingHistory(supabase, truck as never, truckCan(truck, await getPlanCatalog(), 'accounting_connection' as Feature), body.from, body.to,
        undefined, (s => s ? { conn: s === 'connected' ? previewHistoryConn(trouble) : null, trouble } : undefined)(accountingPreviewState(req)))
      return NextResponse.json(r, { status: r.ok ? 200 : 400 })
    } catch (e) {
      console.error('[accounting] history failed:', e instanceof Error ? e.message : e)
      return refuse('settings_save_failed', 500)
    }
  }

  return refuse('unknown_action', 400)
}

