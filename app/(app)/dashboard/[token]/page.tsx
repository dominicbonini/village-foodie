'use client'
// app/dashboard/[token]/page.tsx

import { useState, useEffect, useLayoutEffect, useCallback, useRef, useMemo, use, Fragment } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useFeatures } from '@/lib/useFeatures'
import { scanUrl } from '@/lib/custom-domain/copy'   // the one builder for the address a QR encodes
/* ✅ RESTORED IN FULL (5 October 2026). It had been trimmed to two strings when the offline-protection
 * control moved into the deleted "This event" card; the card is gone and the card's copy came back
 * with it, so this file imports the same set `origin/main` does. */
// Language Phase 1d: the offline-protection card's WORDS are `offlineProtection` messages read with useT (tOff) in the
// truck's language; only the mode values and the delay numbers come from the module now.
import { OFFLINE_PROTECTION_MODES, type OfflineProtectionMode, OFFLINE_AUTO_REJECT_DEFAULT_MINS, OFFLINE_AUTO_REJECT_OPTIONS } from '@/lib/copy/offlineProtection'
import AppHeader from '@/components/shared/AppHeader'
import { playNewOrder, playOrderDue, installAudioUnlock, primeAudio } from '@/lib/audio'

import type {
  Order, Slot, TruckData, TruckMenu, Bundle, MenuItem,
  BasketItem, AppliedDeal, ItemStock, CategoryStock, CatConfig,
  ModifierOption, ModifierGroup, TruckEvent, SoundConfig,
} from '@/components/dashboard/types'
import { STATUS, DEFAULT_CAT_CONFIG, DEFAULT_SOUND_CONFIG } from '@/components/dashboard/types'
import {
  getAsapSlot, getCatConfig, catCookSecs,
  calcMinsFromNow, getAllDayCounts, resolveCollectionTime,
  getOrderCookSecs, getCombinedUrgency, cookAmberLeadMins, orderAnchorId
} from '@/components/dashboard/helpers'
import { OrderCard, Toggle, InlinePriceEditor } from '@/components/dashboard/OrderCard'
import { PaymentActionsModal } from '@/components/dashboard/PaymentActionsModal'
import { useToasts } from '@/lib/useToasts'
import { useReadyEmailUndo } from '@/lib/useReadyEmailUndo'
import { ToastStack } from '@/components/ToastStack'

/** "Village Hall — Wickhambrook", skip town if already in venue name */
import { DealsModal } from '@/components/dashboard/DealsModal'
import { groupDealPicks } from '@/lib/deal-slots'   // deals-1
import '@/lib/i18n/catalog/deals'
import { AddOrderPanel } from '@/components/dashboard/AddOrderPanel'
import type { DemoWalk } from '@/lib/demo-walk'   // demo-kitchen-3: the walkthrough's board (inert unless a demo token)
import { resolvePaidStep } from '@/lib/payments/paid-step'
/* ⛔ `ThisEventCard` AND `EventPricesSheet` ARE DELETED (5 October 2026) — see the tombstone where the
 * card was mounted, on the Settings tab. `DemoLockChip` is imported again because the two cards that
 * used it (offline protection, order-ready step) are back. */
import { DemoLockChip } from '@/components/dashboard/DemoLockChip'
/* 🔴 THE MENU & STOCK PRICE COLUMN'S WORDS AND ITS VALIDATOR (5 October 2026). `cleanTypedPrice` is
 * the SERVER's own validator, imported rather than re-implemented, so the box refuses exactly what
 * `set_event_item_price` refuses. ⛔ NO PRICE ARITHMETIC IS IMPORTED OR WRITTEN ON THIS SCREEN — the
 * figures come from the route, computed by `priceAtEvent`. */
import { cleanTypedPrice } from '@/lib/event-pricing/price'
/* 🔴 THE HEADER'S TYPE LABEL AND THE PICKER'S WORDS. `colourFor`/`STANDARD_COLOUR` are the SAME
 * derivation the Event types grid and the Add event pill row use, so one type is one colour on every
 * screen; the two privacy confirms are the one copy module that owns those sentences (§73). */
import { colourFor, STANDARD_COLOUR } from '@/lib/event-types/types'
import {
  PRIVATE_PUBLIC_NAME,
} from '@/lib/private-events/copy'
/* 🔴 THE ONE FORMATTER FOR "what is this private event called" — shared with the Events list, so a
 * blank name degrades to the generic label in one place rather than in three. */
import { privateDisplayName } from '@/lib/private-events/resolve'
/* Language Phase 1d: the "Prices for this event" card's words are `serviceSettings` messages (tSvc), read in the
 * truck's language — the keys mirror lib/copy/serviceSettings.ts's EVENT_PRICE_* / EVENT_ITEMS_* constants. */
// 🔴 EVERY AMOUNT ON THIS SCREEN, IN ITS OWN CURRENCY (Phase 2A). An order's figures are in ITS currency
// (orders.currency, orderMoney); the menu, the Add Order panel and the event-price note in the TRUCK's —
// both from /api/dashboard's truck.money, which the offline snapshot keeps. ⚠️ A truck object with no
// `money` (a snapshot saved before this build) shows figures with NO symbol and warns — never a guessed £.
import { formatMajorOrBare, formatMinorOrBare, editableAmount, orderMoney, toMinorUnits, toMajor } from '@/lib/money-format'
import { MoneyProvider } from '@/components/MoneyContext'
import { resolveOfflineWithType, offlineIsHandChange } from '@/lib/event-types/resolve'
import { readSoundConfig, writeSoundConfig, seedSoundConfig, effectiveSoundConfig } from '@/lib/sound-prefs'

// 🔴 HOW OLD AN OFFLINE-PAUSE MARKER MAY BE AND STILL RAISE THE NOTICE. MODULE SCOPE, NOT COMPONENT
// SCOPE: a const declared inside the component is a new binding every render, which the exhaustive-deps
// rule then wants in the dependency array — and a value that never changes has no business being a
// dependency. See the effect that reads it for why 24 hours.
const OFFLINE_NOTICE_MAX_AGE_MS=24*60*60*1000
import { DayLoadStrip } from '@/components/dashboard/DayLoadStrip'
import UserMenu from '@/components/dashboard/UserMenu'
import { useInFrame } from '@/components/admin/admin-presence'   // admin-access-refresh
import { AppLink } from '@/components/native/AppLink'   // internal-route anchor: soft-nav in native, plain <a> on web
// The ONE event-cancel gate, shared with manage and the KDS. Replaces a window.confirm whose safe
// button was labelled "Cancel" on the operation that cancels every live order. See the component.
import { EventCancelModal } from '@/components/shared/EventCancelModal'
import { RejectOrderModal } from '@/components/shared/RejectOrderModal'
import { EventFinishTimeModal } from '@/components/shared/EventFinishTimeModal'
import { EventActionsModal } from '@/components/shared/EventActionsModal'
// events-overlap-2: approved-only default, the overlap rule, and the one-time approve / start questions.
import { ApproveEventDialog, StartEventDialog } from '@/components/shared/EventGateDialogs'
import { CreateEventSheet, type CreatePlace, type CreateVan } from '@/components/shared/CreateEventSheet'   // events-create-2
import { NoEventBox } from '@/components/dashboard/NoEventBox'   // events-create-2
import '@/lib/i18n/catalog/kitchenModals'
import { pickDashboardDefaultEvent, onlyUnapprovedToday, approvedOverlaps, overlapTarget } from '@/lib/event-default'
import { ExtraWaitModal } from '@/components/shared/ExtraWaitModal'
import { DeviceSetupGate } from '@/components/native/OperatorDeviceConfig'
import { AppLockGate } from '@/components/native/AppLockGate'
import { calculateOrderTotal } from '@/lib/order-calculations'
// Phase 3 screens: an order with tax, a tip or a fee is re-priced by the engine, never by adding to its total.
import { chargesForEdit, rulesFromCheckout, rulesForStoredOrder } from '@/lib/order-charges'
import { deliverySettingsOf, deliveryTimeFor } from '@/lib/delivery/rules'   // delivery-1: the edit preview re-applies free-from as the server does
import { lineTax, taxBookFrom, bookHasOwnRates } from '@/lib/order-tax'   // france-vat-1: the same split the server's edit makes
import { chargeLinesFor, chargeSourceOf } from '@/lib/order-charge-lines'
import { adjustQuantity, cleanupDealsForItem, groupByCategory, groupBySubcategory, isOrderNonEmpty, consumeBasketItemsForDeal, dealConsumedCartKeys } from '@/lib/basket-utils'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { keepAwake, prepareKeepAwake, allowSleep, subscribeWakeState, type WakeState } from '@/lib/native/keepAwake'
import { addNetworkListener } from '@/lib/native/network'
import { useHeartbeat } from '@/lib/native/useHeartbeat'
import { isNativeApp, setLastScreen } from '@/lib/native/device'
import { listOps } from '@/lib/native/outbox'
import { configureStatusBar } from '@/lib/native/statusBar'
// 🔴 `collected_cash` / `collected_card` ARE COLLECTIONS. Every branch below that asked "was this a
// collection?" by string equality now asks the shared predicate, so the two new names get the struck-prep
// clear, the undo affordance, the payment-warning wording and the post-action refresh that `collected`
// has always had — rather than silently taking the else branch.
import { gatedAction, STATUS_REPLAY_EXPECTED_FROM, PLAIN_PAID_ACTIONS } from '@/lib/native/orderGate'
import { isOnline, startReachability, onReachabilityChange } from '@/lib/native/reachability'
import { useOfflineAlert } from '@/lib/native/useOfflineAlert'
import { NotificationSettings } from '@/components/native/NotificationSettings'
import { OfflineBanner } from '@/components/native/OfflineBanner'
import { WebOfflineBanner } from '@/components/WebOfflineBanner'
import { KeepAwakePrompt } from '@/components/dashboard/KeepAwakePrompt'
import { DemoModeBanner } from '@/components/DemoModeBanner'
import { DemoGetStarted } from '@/components/DemoGetStarted'
import { CapacityBreachBanner } from '@/components/dashboard/CapacityBreachBanner'
import { BuzzerGrid } from '@/components/dashboard/BuzzerGrid'
import { BuzzerLostBanner, type BuzzerLoss } from '@/components/dashboard/BuzzerLostBanner'
import { applyPendingBuzzers, echoedBuzzerKeys, resolveCurrentBuzzer, planOptimisticBuzzer } from '@/lib/buzzer'
import type { CapacityBreach } from '@/lib/capacity-breach'
import { mergeOrders } from '@/lib/orders/mergeOrders'
import { useOfflineStatusOverlay } from '@/lib/native/useOfflineStatusOverlay'
import { useOfflinePaymentOverlay } from '@/lib/native/useOfflinePaymentOverlay'
import { useGatedActionResult } from '@/lib/native/useGatedActionResult'
import { useOutboxConflicts } from '@/lib/native/useOutboxConflicts'
import { saveMenuSnapshot, loadMenuSnapshot } from '@/lib/native/menuSnapshot'
import { saveTruckSnapshot, loadTruckSnapshot } from '@/lib/native/truckSnapshot'
import { onAppResume } from '@/lib/native/app'
import { getOrderBalance, hasUnrecordedPayment } from '@/lib/payments/ledger'
import { DevOfflineToggle } from '@/components/native/DevOfflineToggle'
import { DevOutboxInspector } from '@/components/native/DevOutboxInspector'
import { PrintingSettings } from '@/components/printing/PrintingSettings'
import { usePrinting } from '@/lib/printing/usePrinting'   // the ONE mount of the print watcher — dashboard only, never the KDS
import { INTERVAL_CHOICES, normaliseInterval, misalignedCookingCategory, collectionTimesHint } from '@/lib/slot-interval'
import { intervalExample } from '@/lib/slot-generation'
import { registerServiceWorker } from '@/lib/native/serviceWorker'
import { IsolatedSections, Section } from '@/components/shared/IsolatedSections'
import { nativeAuthHeader } from '@/lib/native/session'
import { formatTime, getLocalDateInTz, getNowMinsInTz, instantOfLocal, clockOfInstantInTz, formatInstantClock, formatSlot, timeSettingsOr, LEGACY_UK_TIME_SETTINGS, formatLongDate, formatShortDate, localDateOfInstant } from '@/lib/time-utils'
import { fmtVenue, eventDateLabel, eventIsToday, eventStatusDisplay, EVENT_STATUS_TEXT_ON_DARK } from '@/lib/event-display'
// 17 October 2026: an event that runs past midnight — the one rule (docs/midnight-and-format-fixes-report.md).
import { crossesMidnight, eventTimeMins, eventTimeDate, eventEndMins, eventEndInstant, eventDates, nowOnEvent, toEngineClock, upcomingQueryFloor, isUpcomingOrRunning } from '@/lib/event-window'
import { useAndroidBack } from '@/lib/native/backHandler'
import { KITCHEN_CAPACITY_GRID, kitchenCapacityNeedsPrepWarning, formatPrepSecs, capacityWindowOptionsFor } from '@/lib/kitchen-capacity'
import { PrepTimeSelect } from '@/components/PrepTimeSelect'
import { BatchSizeSelect } from '@/components/manage/KitchenCapacityEdit'
import { buildSlotIndicators, type SlotIndicator } from '@/lib/slot-display'
import type { EngineReservation } from '@/lib/slot-availability'
import { normaliseOrderLines } from '@/lib/slot-bookings'
import { orderItemsToQtyByCat, mergeQtyByCat, buildOfflineOccupancy } from '@/lib/slot-capacity'
import { decideRead, classifyReadFailure, nextDegraded, degradedBanner, type ReadSlot, type Degraded } from '@/lib/dashboard-read'
/* 🔴 PRIVATE EVENTS (20261014) — the SAME panel the Manage Events list opens. */
import { PrivateLinkPanel, type PrivateLinkData } from '@/components/manage/PrivateLinkPanel'
import { WALK_UP_NAME, isWalkUp } from '@/lib/walk-up'
import { DEFAULT_CATEGORY_KEY } from '@/lib/category-key'
import { useT, useTruckLocale } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/dashboard'
// app-fixes-2: auth.forgot.back on the Access denied screen
import '@/lib/i18n/catalog/auth'
import '@/lib/i18n/catalog/privateEvents'
import { errorText } from '@/lib/i18n/customer-errors'
import '@/lib/i18n/catalog/errorsKitchen'
import '@/lib/i18n/catalog/errorsManage'
import '@/lib/i18n/catalog/errorsOnboarding'
// Language Phase 1d Part 2: the settings card's completion rows are `completionSettings`, shared with Manage › Payments.
import '@/lib/i18n/catalog/completionSettings'
import '@/lib/i18n/catalog/kitchenCapacity'
import '@/lib/i18n/catalog/offlineProtection'
import '@/lib/i18n/catalog/serviceSettings'
// delivery-1: the Settings tab's per-event Delivery card
import '@/lib/i18n/catalog/delivery'
// loyalty-3: the LOYALTY badge on a reward line in Edit
import '@/lib/i18n/catalog/orderCard'
import { forgetRetiredDemoFlags } from '@/lib/demo-board-build'   // demo-2: clears the retired welcome / baseline names
import { staffFetch } from '@/lib/native/staffFetch'   // dashboard-auth-2: staff calls carry the sign-in, read at send time
import { LoyaltyPanel, type LoyaltyTarget } from '@/components/dashboard/LoyaltyPanel'   // loyalty-3
import { loginHrefBackHere } from '@/lib/auth/login-href'   // dashboard-auth-2: "Access denied" → sign in, then back here

/** The ONLY list of valid ?tab= values, shared by the tab bar and the URL validator — so a tab cannot be
 *  added to the UI without becoming linkable, or removed without ceasing to be. */
const TAB_VALUES = ['orders','add','stock','settings'] as const

// ── THE PER-EVENT OVERRIDE INDICATOR — REMOVED 10 AUGUST 2026. READ BEFORE REBUILDING IT. ──────────
// A "Changed for this event" pill briefly rendered on each of the three payment rows. It is gone, and
// the reason is the ruling already recorded at the payment card: DASHBOARD → SETTINGS IS ENTIRELY
// EVENT-SCOPED. Every control on that tab applies to the current event only, so a per-row badge saying
// "changed for this event" states on every row what the screen already says once — the exact
// repeat-a-screen-level-fact-per-row failure that made the card read as a box of unrelated exceptions
// when scope wording was removed on 30 July. Do not reinstate it.
//
// 🔴 THE RESET AFFORDANCE WENT WITH IT, ON EXPLICIT INSTRUCTION, AND THAT HAS A COST — SEE BELOW.
// "Use my usual setting" was the only route from an overridden event back to inheriting the truck
// default. With it gone, the three set_*_override handlers still ACCEPT null (that capability is intact
// and tested), but nothing in the product sends it. So an operator who changes a payment setting for
// one event can no longer return that event to following the truck default: they can only match the
// default by hand, and a hand-matched event SILENTLY STOPS TRACKING the default when it later changes —
// coinciding and inheriting are different states. That is the one-way door the 10 August work removed,
// re-opened deliberately at the operator's request and recorded here so it is not rediscovered as a bug.
// 🔴 TO RESTORE IT: render a single "Use my usual setting" control per row calling the row's existing
// save function with `null`. No migration, no new action, no outbox op — the server side is unchanged.
// docs/payments-report.md carries the full reasoning and the recommendation.
//
// USUAL_SETTING_TOAST — now the message `dashboard.toast.usualSetting` (Language Phase 1b) — is KEPT because the
// save functions still handle `null` and still toast for it; it is the sentence that fires if a clear is ever
// dispatched again.

// A cheap fingerprint of the edit basket, used ONLY to invalidate a stale unpriceable-line banner:
// the server's verdict was computed for one particular basket, and must not stay on screen naming a
// line the operator has since removed. Names + modifier sets + quantities + deal names, order-
// independent. Not a price and not an identity — see lineIdentity in lib/order-repricing.ts for that.
function editBasketSignature(items: { name: string; quantity: number; modifiers?: { name: string }[] }[], deals: { name: string }[]): string {
  const i = items.map(x => `${x.name}|${(x.modifiers || []).map(m => m.name).sort().join(',')}|${x.quantity}`).sort().join(';')
  return `${i}#${deals.map(x => x.name).sort().join(',')}`
}

function makeCartKey(itemName: string, mods: { name: string }[], notes?: string): string {
  const parts: string[] = []
  const modStr = [...mods].map(m => m.name).sort().join('|')
  if (modStr) parts.push(modStr)
  const noteStr = (notes || '').trim()
  if (noteStr) parts.push(`note:${noteStr}`)
  return parts.length > 0 ? `${itemName}::${parts.join('::')}` : itemName
}

// CLEANUP: on cold launch, purge the SW read-cache (DATA_CACHE = 'vf-data-v1', see public/sw.js) entries for
// events that have ENDED (the request's `date` query param < today). These are re-fetchable read snapshots,
// so removing a past event's snapshot is safe. GATED ON ONLINE — never touch the cache offline (it may be the
// only copy of the CURRENT event's data). Touches the CACHE ONLY — NEVER Preferences / the outbox (un-synced
// ops for a past event must still drain). Past-date only ⇒ today's/future events' cache is preserved.
async function pruneStaleEventCache(tz: string): Promise<void> {
  try {
    if (typeof caches === 'undefined') return
    if (typeof navigator !== 'undefined' && !navigator.onLine) return   // offline → don't evict the offline snapshot
    const cache = await caches.open('vf-data-v1')
    // The TRUCK's today (Phase 2B; was the UTC date — which, in a US evening, is already tomorrow and
    // would have purged today's live event).
    // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT (lib/event-window.ts): the floor is YESTERDAY, not today — a 20:00–00:30
    // event dated yesterday is still running at 00:15, and this is the only copy of its board offline. Yesterday's
    // snapshot is therefore kept until the next day's launch (cache only, re-fetchable); older ones go as before.
    const floorIso = upcomingQueryFloor(tz)
    for (const req of await cache.keys()) {
      try {
        const d = new URL(req.url).searchParams.get('date')   // /api/dashboard?…&date=YYYY-MM-DD (per-event)
        if (d && d < floorIso) await cache.delete(req)
      } catch { /* skip an unparseable key, never throw */ }
    }
  } catch { /* cache API unavailable / any error → no-op, never crash the dashboard */ }
}

/** DEMO auto-restart cooldown. Survives a reload (localStorage), so it is what stops a restart→reload→
 *  restart loop in the one window where a fresh service can come back already ended: demoEventWindow
 *  clamps the end to 23:59, so a restart at 23:58 yields a board with ~1 minute left. Two minutes is
 *  longer than a restart + reload takes and far shorter than any real service. */
const AUTO_RESTART_COOLDOWN_MS = 120_000

// demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): the demo walkthrough (/try/<slug>) mounts THIS page for a demo
// truck — `params` a resolved promise of the token the server looked up from the slug (as /kds/<kds_token> hands the kitchen screen
// its token), and `demoWalk`: only the orders the visitor placed in their tab. 🔴 `demoWalk` takes effect ONLY for a demo token
// (`demo-`), so an operator's dashboard is unchanged; as a page it receives `params` exactly as before.
export default function DashboardPage({params,demoWalk}:{params:Promise<{token:string}>;demoWalk?:DemoWalk}) {
  const{token}=use(params)
  // ── DEMO MODE ────────────────────────────────────────────────────────────────────────────────────────
  // The prospect demo runs on THIS page (one dashboard, one codebase — every future improvement lands in
  // the demo for free), so demo differences are conditional rendering, never a fork.
  //
  // DETECTION = the token prefix, the SAME signal proxy.ts keys on to waive the session gate, upheld by
  // assertReservedPrefix() in lib/provision-truck.ts (no operator truck can ever carry a `demo-` token).
  // Deliberately NOT keyed on truck.plan, and that holds under EITHER plan model. It used to read
  // "NOT truck.plan==='demo', because a SIGNED-UP pre-trial truck also sits on plan 'demo'" — as of
  // 4 August signup provisions 'trial' instead, so the collision that argument named is gone. The
  // conclusion is unchanged and stronger for it: the PLAN is a billing tier and says nothing about
  // whether a truck is a throwaway sandbox, so it could never be the detector. The token prefix is.
  // A trucks.is_test-style column is forbidden (reference-manual §824).
  // Client-side from the route param → no fetch, no API change, correct on first paint.
  const isDemo=token.startsWith('demo-')
  // demo-kitchen-3: the walkthrough's board — a demo token AND the walkthrough's prop. False for every operator truck.
  const walk=isDemo&&demoWalk?demoWalk:null
  const inWalk=walk!==null
  // demo-v3-1 (14 December 2026): the phone's "Your screen" — only the order cards (no header, tabs, event bar, counters or headings).
  const walkCards=inWalk&&!!walk?.cardsOnly
  const walkRef=useRef<DemoWalk|null>(walk)
  useEffect(()=>{walkRef.current=walk},[walk])
  /** demo-kitchen-3: only the orders THIS tab placed (normally one); the list unchanged when not in the walkthrough. */
  const keepWalkOrders=useCallback((list:Order[]):Order[]=>{
    const w=walkRef.current
    if(!w)return list
    const keys=new Set(w.orderKeys())
    return list.filter(o=>keys.has(o.order_key))
  },[])
  // ── CUSTOMER-URL BASE ────────────────────────────────────────────────────────────────────────────
  // DEMO uses the CURRENT ORIGIN so local testing stays local. Hardcoding NEXT_PUBLIC_HATCHGRAB_URL sent
  // a localhost tester to PRODUCTION, where the truck doesn't exist (and, pre-deploy, where /api/orders/
  // submit has no demo exception in the excluded gate) — so ordering died with "Truck not found".
  //
  // REAL TRUCKS KEEP THE ENV VAR, deliberately: their order link and QR get printed and shared, so they
  // must always be the canonical production domain regardless of which host the operator happens to be
  // on (a preview deploy, the native shell). Origin would be actively wrong there.
  const customerUrlBase = isDemo && typeof window !== 'undefined'
    ? window.location.origin
    : (process.env.NEXT_PUBLIC_HATCHGRAB_URL ?? '')
  const searchParams=useSearchParams()
  const router=useRouter()
  const vanName=searchParams.get('van_name')??''
  const vanId=searchParams.get('van_id')??''
  // Native: remember this device is on the DASHBOARD so a cold-launch reopens here (restart-to-last-screen, §33).
  useEffect(()=>{if(isNativeApp()){setLastScreen('dashboard');void configureStatusBar()}},[]) // configureStatusBar here too (not only cold-launch /app) so the WebView overlays the status bar wherever AppHeader renders
  // Register the read-cache service worker (offline snapshot of this event's orders + menu). Its mutation
  // replay is neutered — the app-level outbox owns all writes (Phase-1 offline).
  useEffect(()=>{registerServiceWorker()},[])
  const[pin,setPin]=useState('')
  const[pinInput,setPinInput]=useState('')
  const[pinError,setPinError]=useState('')
  const[requiresPin,setRequiresPin]=useState(false)
  const[authenticated,setAuthenticated]=useState(false)
  const[truck,setTruck]=useState<TruckData|null>(null)
  // ── demo-claim-2: A MENU REVIEW IS OWED → MANAGE ───────────────────────────────────────────────────────────
  // A new operator's demo menu is carried to the truck at sign-up, and its review is owed until they do it or dismiss
  // it (lib/demo-menu-carry.ts). The review lives in Manage — and the native app (and a sign-in on the web) lands HERE,
  // on the board. So while the truck is still in setup, ask once whether a review is pending (through /api/manage, with
  // the app's Bearer like every other call here) and, if it is, go to Manage, which asks for it. Never for a demo board;
  // once reviewed or dismissed the answer is 'closed' and the board simply stays. A failed check stays on the board.
  const menuReviewChecked=useRef(false)
  useEffect(()=>{
    if(isDemo||!truck||menuReviewChecked.current)return
    const step=(truck as {setup_step?:string|null}).setup_step
    if(step==null||step==='done')return
    menuReviewChecked.current=true
    ;(async()=>{
      try{
        const res=await staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({token,action:'menu_review_state'})})
        const d=await res.json().catch(()=>null)
        if(res.ok&&(d?.state==='offer'||d?.state==='check'))router.replace(`/manage/${encodeURIComponent(token)}`)
      }catch{/* best-effort: stay on the board */}
    })()
  },[truck,isDemo,token,router])
  // Stage A2: override → the truck's EFFECTIVE plan's switch (server-sent `plan_blocks`) → allowed.
  const features=useFeatures(truck)
  // 🔴 THE TRUCK'S TIME (Phase 2B): its zone decides "now" and "today" everywhere on this screen (was the
  // device's clock, or a fixed London), and its style writes every time and date. Before the truck has
  // loaded nothing time-dependent renders; GB's settings stand in silently until then.
  const dashTime=useMemo(()=>truck?timeSettingsOr(truck.time,'dashboard'):LEGACY_UK_TIME_SETTINGS,[truck])
  const dashTz=dashTime.timeZone
  useTruckLocale(dashTime.locale)   // Language Phase 0: the truck's country's locale for this screen's words
  // Language Phase 1b: every word on this screen is a message in `dashboard` (messages/en-GB.json).
  const tDash=useT('dashboard')
  const tDeals=useT('deals')   // deals-1
  const tCard=useT('orderCard')   // loyalty-3: the LOYALTY badge on a reward line in Edit
  const tKm=useT('kitchenModals')   // events-create-2: the create sheet's words live with the other event questions
  const tForgotGate=useT('auth.forgot')   // app-fixes-2: the Access denied screen's "Back to log in"
  // languages-1: the private-event words in the truck's language (they were lib/private-events/copy.ts's en-GB exports).
  const tPrivEv=useT('privateEvents')
  // A refusal is worded from its code + params, its English `error` the fallback (US polish batch, 19 October 2026):
  // /api/dashboard/action → errorsKitchen, /api/events/action → errorsManage, /api/demo/restart → errorsOnboarding.
  const tErrK=useT('errorsKitchen'), tErrM=useT('errorsManage'), tErrO=useT('errorsOnboarding')
  const tCompletion=useT('completionSettings')
  const tCap=useT('kitchenCapacity')   // Language Phase 1d: the capacity explainer, one message shared with Manage
  const tOff=useT('offlineProtection')   // Language Phase 1d: the offline-protection card, in the truck's language
  const tSvc=useT('serviceSettings')     // Language Phase 1d: the per-event prices card
  const tDelSet=useT('delivery')         // delivery-1: the Settings tab's per-event Delivery card
  // 🔴 A useCallback READS THE WORDS THROUGH THIS REF, NEVER THE TRANSLATOR ITSELF. The translator would otherwise
  // be one of its dependencies, and the callback (openOrderFromPush → the push listener's setup) would be rebuilt
  // when the truck's language arrives. Kept current after every render; read only when the callback runs.
  const tDashRef=useRef(tDash)
  useLayoutEffect(()=>{tDashRef.current=tDash})
  const[orders,setOrders]=useState<Order[]>([])
  // 🔴 THE ORDERS, READABLE FROM A CALLBACK THAT OUTLIVES ITS RENDER. `openOrderFromPush` awaits a
  // refetch and then has to read the RESULT — the `orders` it closed over is by then a render old. Written
  // during render (the same pattern this file already uses for fetchAllRef), so it is current by the time
  // any awaited continuation resumes.
  const ordersRef=useRef<Order[]>([])
  // Offline walk-ups optimistically added here (isolated from `orders`/fetchAll). Merged into the display
  // list below; cleared on the reconnect drain (OfflineBanner onSynced), when the real orders arrive.
  const[deviceQueuedOrders,setDeviceQueuedOrders]=useState<Order[]>([])
  // FIX 2 — durable offline pending-status overlay. Optimistic advances live in the outbox (not a one-shot
  // setOrders patch a stale poll would wipe); applied at render over the merged orders. HOLDS each entry until
  // the server reflects the status (no reconnect flash — ISSUE 2). Web/non-native → empty → no-op. dropEntry =
  // the offline UNDO (drop the optimistic entry as-if-never-happened). refreshPendingStatus() re-reads the
  // outbox immediately after queueing / on drain.
  const{overlay:statusOverlay,refresh:refreshPendingStatus,dropEntry:dropOverlayEntry}=useOfflineStatusOverlay(orders)
  // The active event's van "Show cooking step" preference — REUSED (no new toggle) to also expose the
  // order-READY step on the operator orders (solo) screen, alongside pub mode. Defaults off.
  const[showCookingStep,setShowCookingStep]=useState(false)
  // Order-ready redesign (stage 3): the resolved order-ready value (event override ?? van default ?? false,
  // computed in /api/dashboard) — gates the orders-screen Ready button. Defaults off.
  const[effectiveOrderReady,setEffectiveOrderReady]=useState(false)
  // 🔴 ORDER KEYS WITH A LIVE, UNCAPTURED CARD AUTHORISATION. Resolved server-side once per load
  // (lib/payments/held-authorisation.ts) and passed straight to the card — never derived here, and never
  // mixed into `payments`, which is the ledger and must keep meaning money that has MOVED.
  const[heldAuthorisations,setHeldAuthorisations]=useState<Set<string>>(new Set())
  const[slots,setSlots]=useState<Slot[]>([])
  const[truckMenu,setTruckMenu]=useState<TruckMenu|null>(null)
  // Mirrors truckMenu for hydrateMenuFromSnapshot, whose useCallback must not close over a stale value —
  // it is the guard that stops a cached menu replacing a live one that is already on screen.
  const truckRef=useRef<TruckData|null>(null)
  const truckMenuRef=useRef<TruckMenu|null>(null)
  useEffect(()=>{truckRef.current=truck},[truck])
  useEffect(()=>{truckMenuRef.current=truckMenu},[truckMenu])
  // Per-EVENT stock slices (keyed by event_id; '__none__' for the no-event case). Keeps each event's
  // stock isolated so switching events never renders the previous event's rows during the re-fetch
  // round-trip (stale-while-revalidate: a cached slice shows instantly, an unseen one shows a skeleton
  // until its fetch lands). The flat `itemStocks`/`categoryStocks` below are the CURRENT slice derived
  // from these maps, so all existing reads + draft inputs keep working unchanged.
  const[itemStocksByEvent,setItemStocksByEvent]=useState<Record<string,ItemStock[]>>({})
  const[categoryStocksByEvent,setCategoryStocksByEvent]=useState<Record<string,CategoryStock[]>>({})
  // Event keys whose stock has resolved at least once → drives the skeleton (unseen key = skeleton,
  // not empty rows).
  const[fetchedStockKeys,setFetchedStockKeys]=useState<Set<string>>(new Set())
  // 🔴 THE LAST get_stock FAILED. fetchStock ends `.catch(()=>null)`, so a failure was previously
  // indistinguishable from a success that returned the same numbers — the badge kept showing the last
  // figure with nothing saying it was frozen. Cleared on the next good fetch.
  const[stockFetchFailed,setStockFetchFailed]=useState(false)
  // Local DRAFTS for the Menu & Stock number inputs (keyed by item name / category). While a field
  // is focused/being edited it has a draft entry, so the input reads the draft — NOT the resolved
  // prop — which stops fetchAll/fetchStock (orders realtime + 60s poll) clobbering it mid-edit during
  // live service. Drafts are seeded on focus, updated on keystroke (no network), committed on
  // blur/Enter, reverted on Escape, then cleared (input falls back to the optimistically-updated state).
  const[stockDrafts,setStockDrafts]=useState<Record<string,string>>({})
  const[catStockDrafts,setCatStockDrafts]=useState<Record<string,string>>({})
  // Standing option-stock number-input drafts (keyed by option id) — same live-edit guard pattern.
  const[optStockDrafts,setOptStockDrafts]=useState<Record<string,string>>({})
  // Set by Escape so the blur it triggers reverts the draft instead of committing it.
  const skipStockBlurRef=useRef(false)
  /* ── 🔴 THE PRICE COLUMN'S DRAFTS (5 October 2026), KEYED BY `menu_items_db.id` ────────────────
   * ⚠️ BY ID, NOT BY NAME, unlike `stockDrafts` beside it. `event_item_prices` is keyed on the id
   * (two dishes may share a name, and a price written against the wrong one is money), so the draft
   * has to be too or two same-named dishes would share one draft box.
   * ⚠️ ITS OWN ESCAPE REF. Sharing `skipStockBlurRef` would let Escape in a price box swallow the
   * commit of a stock box blurring in the same tick. */
  const[priceDrafts,setPriceDrafts]=useState<Record<string,string>>({})
  const skipPriceBlurRef=useRef(false)
  // ── SHARED optimistic-write guard (ONE mechanism for every dual-source field) ─────────────────────────
  // A field the operator edits optimistically registers its key here; any background refetch (poll /
  // realtime / reseed) applies the DESIRED value over server state until the server ECHOES it (then the
  // key is released). Stops the write-round-trip clobber (the flip-back bug) without a per-toggle ref that
  // a future edit has to remember. Used by: pause + extra-wait (dual-source live), and category-available
  // (keyed `catavail:${eventKey}:${cat}`, meta = original-case name so an omitting refetch can re-add it).
  const pendingWritesRef=useRef<Record<string,{v:any;meta?:any}>>({})
  // Guard a SCALAR field: return the value to use, releasing the key once the server value matches.
  const applyPending=useCallback((key:string,serverVal:any)=>{
    const p=pendingWritesRef.current, g=p[key]
    if(!g) return serverVal
    if(serverVal===g.v){ delete p[key]; return serverVal }
    return g.v
  },[])
  // Register an optimistic write BEFORE its setState, so a background refetch mid-write can't clobber it.
  const markPending=useCallback((key:string,value:any)=>{ pendingWritesRef.current[key]={v:value} },[])
  // Buzzer guards live in the SAME shared ref under `buzzer:${order_key}` — the composite-key form
  // catavail already uses. This adapter is what lib/buzzer.ts's two helpers read: absent ⇒ undefined
  // (no guard), present-with-null ⇒ a pending DESELECT. Those two must stay distinguishable.
  const peekPendingBuzzer=useCallback((orderKey:string)=>pendingWritesRef.current[`buzzer:${orderKey}`]?.v as number|null|undefined,[])
  const[loading,setLoading]=useState(true)
  const[error,setError]=useState<string|null>(null)
  const[lastRefresh,setLastRefresh]=useState(new Date())
  // ── R3 — DEGRADED = "the server answered badly, or not at all, and we are showing what we had". ───
  // 🔴 DERIVED FROM THIS ROUTE'S OWN OUTCOMES, NOT FROM `isOnline()`. The reachability probe pings
  // /api/ping, which does no auth and touches no database, so on 1 September it stayed green at ~106ms
  // while this route took a median of 148 SECONDS. A probe measures only what it exercises.
  // ⚠️ Deliberately NOT wired to lib/native/reachability.ts — that module is batch 2 and separately
  // gated. This is a local fact about a local fetch.
  // 🔴 NOW CARRIES *WHY*, NOT JUST *SINCE* (19 September 2026). A read can fail because the device
  // cannot reach the server, or because the server answered with an error — two different things for the
  // operator to do about it, so two different sentences. See lib/dashboard-read.ts.
  const[degraded,setDegraded]=useState<Degraded>(null)
  const degradedSince=degraded?.since??null
  // 🔴 NON-NULL ⇒ THE MENU ON SCREEN CAME FROM THE DEVICE, NOT THE SERVER, and the operator is
  // composing against prices that were correct at `menuSnapshotAt`. Drives the banner below. Cleared the
  // moment a live menu lands, so it can never outlive the condition it describes.
  const[menuSnapshotAt,setMenuSnapshotAt]=useState<Date|null>(null)
  // 🔴 TRUE ⇒ THE BOARD COULD NOT BE LOADED — which is NOT the same as "there are no orders".
  // Set only when a FIRST load fails (never on a poll failure, which keeps the board it already has and
  // uses degradedSince instead). Drives both the banner and the empty-board copy, so the operator is
  // never shown "No orders yet today" for a board that simply did not arrive.
  const[boardUnavailable,setBoardUnavailable]=useState(false)
  // The cached truck's age, when the shell is running on one. Null ⇒ the truck came from the server.
  const[truckSnapshotAt,setTruckSnapshotAt]=useState<Date|null>(null)
  // ── ?tab= RESTORES THE ACTIVE TAB (V9.6) ─────────────────────────────────────────────────────────
  // A reload used to land on Orders whatever the operator was doing. Straight into the useState
  // INITIALISER — no ref and no effect needed, unlike ?event=, because this validates against a
  // hardcoded list rather than against fetched data, so the answer is available at mount.
  // ⚠️ A MEMBERSHIP TEST, NOT A TYPE ASSERTION. `as typeof activeTab` on a URL string compiles happily
  // and would put an impossible value into state; `.includes()` cannot.
  // Unknown or absent falls through to 'orders' — same rule as ?event=, silently, no error.
  const[activeTab,setActiveTab]=useState<'orders'|'add'|'stock'|'settings'>(()=>{
    const t=searchParams.get('tab')
    return (TAB_VALUES as readonly string[]).includes(t??'') ? (t as 'orders'|'add'|'stock'|'settings') : 'orders'
  })
  const[actionLoading,setActionLoading]=useState<string|null>(null)
  // Shared stacked-toast system (lib/useToasts) + the ready-email-undo machinery (lib/useReadyEmailUndo,
  // wired below after fetchAll). Extracted so KDS + manage can reuse the SAME implementation.
  const{toasts,showToast,dismissToast}=useToasts()
  const[extraWaitMins,setExtraWaitMins]=useState(0)
  const[extraWaitStartedAt,setExtraWaitStartedAt]=useState<string|null>(null)
  const[waitTick,setWaitTick]=useState(0)
  const[todayEvents,setTodayEvents]=useState<TruckEvent[]>([])
  const[upcomingEvents,setUpcomingEvents]=useState<TruckEvent[]>([])
  const[selectedEventId,setSelectedEventId]=useState<string|null>(null)
  // ── events-overlap-2 ──────────────────────────────────────────────────────────────────────────────────────────────
  // orderCounts: { event id: orders, not cancelled } from /api/events/manage?counts=1, read with the event list.
  // approveFor: the unapproved event whose approve question is open. startFor: the never-started event whose Start
  // question is open. gateBusy: one of their writes is in flight.
  const[orderCounts,setOrderCounts]=useState<Record<string,number>|null>(null)
  const[approveFor,setApproveFor]=useState<string|null>(null)
  const[startFor,setStartFor]=useState<string|null>(null)
  const[gateBusy,setGateBusy]=useState(false)
  // events-create-2: "Create event now" — the sheet, and its places / vans / today from create_event_places.
  const[createOpen,setCreateOpen]=useState(false)
  const[createData,setCreateData]=useState<{places:CreatePlace[];vans:CreateVan[];today:string|null}|null>(null)
  const[createLoading,setCreateLoading]=useState(false)
  const[showEventMenu,setShowEventMenu]=useState(false)
  // Change-event-finish-time target. Non-null mounts the SHARED modal, which owns the picker/confirm
  // split internally — so there is no draft state on this screen to leak between opens.
  const[finishTimeTarget,setFinishTimeTarget]=useState<{id:string;end_time:string|null;event_date:string|null;start_time?:string|null}|null>(null)
  const[finishTimeBusy,setFinishTimeBusy]=useState(false)
  // DEMO: event actions are shown-but-locked; clicking any of them (event bar OR AddOrderPanel) opens this
  // one explainer instead of mutating anything. Centralised here so both surfaces share it.
  const[showDemoEventLock,setShowDemoEventLock]=useState(false)
  // Styled "finish event" confirm (replaces window.confirm). early → harder warning naming the end.
  const[finishConfirm,setFinishConfirm]=useState<{eventId:string;early:boolean;endTime:string}|null>(null)
  const[eventNoteInput,setEventNoteInput]=useState('')
  // ── 🔴 TAPPING A PUSH NOTIFICATION OPENS THAT ORDER. THIS IS THE HANDLER THAT WAS NEVER PASSED. ────
  // lib/native/push.ts has accepted an onOpenOrder callback since it was written and all three call sites
  // in DeviceSetupGate passed only the token, so the tap listener resolved `onOpenOrder` to undefined and
  // did nothing. BOTH PLATFORMS. It was invisible because iOS has never obtained a push token.
  // ── WHAT "OPEN THE ORDER" MEANS ON THIS SURFACE ───────────────────────────────────────────────────
  // The dashboard IS the screen the order lives on, so opening it is two moves: show the orders tab (the
  // operator may have been on Add/Stock/Settings) and bring the card into view. It deliberately does NOT
  // open the edit modal or take any action — a notification tap is navigation, never a decision.
  // ⚠️ THE ORDER MAY NOT BE ON THIS BOARD. It can belong to a different event, or have been confirmed and
  // cleared from another device, or the board may not have polled yet. `document.getElementById` then
  // returns null and this MUST NOT leave the operator on a blank screen — so the tab switch stands on its
  // own and a toast names the order rather than an error appearing. See docs/native-fixes-report.md A5.
  // ⚠️ TWO ANIMATION FRAMES, NOT ONE. The tab switch is a state change; the card does not exist in the DOM
  // until React has committed that render. One frame is the commit, the second is after paint.
  // ── 🔴 THE TAP FETCHES. IT DOES NOT WAIT AND HOPE. ────────────────────────────────────────────────
  // WHAT WAS WRONG, AND WHY A LONGER TIMEOUT WOULD NOT HAVE FIXED IT: this push exists to announce an
  // order created WHILE THE WEBVIEW WAS SUSPENDED. The board's `orders` state predates that order by
  // definition — Realtime's socket was down and `postgres_changes` does not replay — so the card cannot
  // be in the DOM. The old lookup ran two animation frames (~32ms) after the tap and then declared the
  // order missing; the 60s poll brought it in some time later, which is why the operator saw the card
  // and a stack of "not on this board" toasts at the same time. Waiting 200ms, or 2s, would have been
  // the same bug with a different constant.
  // 🔴 SO THE TAP CAUSES THE DATA TO EXIST: await a refetch, then resolve against the FETCHED ORDERS
  // rather than against the DOM, and only scroll once we know the order is there.
  // ⚠️ THAT IS ALSO WHAT MAKES THE TOAST HONEST. After an awaited refetch, "not in `orders`" is no longer
  // ambiguous between "not loaded yet" and "not on this board" — the fetch is the discriminator, and only
  // the second survives it. The toast now fires exactly when its own copy is true.
  const openOrderFromPush=useCallback(async(orderKey:string)=>{
    setActiveTab('orders')
    // The SAME fetch the 60s poll and the Realtime handler call. ⚠️ It can coincide with either — both
    // are plain GET-then-setState with no accumulation, so a double fetch costs one request and lands the
    // same rows twice. It is not guarded, deliberately: a guard would make the tap wait on someone else's
    // in-flight request and inherit its age.
    try{ await fetchAllRef.current() }catch{ /* offline / 429 — fall through and resolve on what we have */ }
    // 🔴 THE CHECK IS INSIDE THE FRAMES, AND THAT ORDERING IS LOAD-BEARING. `await fetchAll()` resolves
    // when the REQUEST is done, not when React has committed the rows — `setOrders` is asynchronous, so
    // reading the ref immediately after the await would see the PRE-FETCH list and reproduce the very bug
    // this replaces, one layer down. `ordersRef` is written in a LAYOUT effect (below the state), which
    // runs synchronously after commit and therefore before any requestAnimationFrame callback. So by the
    // time this runs, the ref holds what the fetch produced and the card is in the DOM.
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      // 🔴 RESOLVED AGAINST THE FETCHED DATA, NOT THE DOM. The DOM is then only used to SCROLL to
      // something we already know exists — which is what makes the toast's copy true when it fires.
      const found=ordersRef.current.some(o=>o.order_key===orderKey)
      if(!found){showToast(tDashRef.current('toast.notOnBoard'),'error');return}
      const el=document.getElementById(orderAnchorId(orderKey,isDemo))
      if(el)el.scrollIntoView({behavior:'smooth',block:'center'})
    }))
  },[showToast,isDemo])
  // ── EVENT-CANCEL GATE (was window.confirm) ──────────────────────────────────────────────────────
  // The TruckEvent itself, not an id: the shared modal names the venue, the date and the time window,
  // none of which an id carries. `null` is closed — the modal is mounted conditionally, so every open is
  // a fresh mount with empty reason/note fields and nothing can leak between events.
  const[eventCancelTarget,setEventCancelTarget]=useState<TruckEvent|null>(null)
  // Orders that will be cancelled with it. Seeded 0 and filled by /api/events/affected-orders, exactly as
  // manage does it; 0 renders no line, so an in-flight count never claims "0 orders".
  const[eventCancelCount,setEventCancelCount]=useState(0)
  const[eventCancelBusy,setEventCancelBusy]=useState(false)
  const[pendingOpenEventPicker,setPendingOpenEventPicker]=useState(false)
  const[autoAccept,setAutoAccept]=useState(false)
  const[savingAutoAccept,setSavingAutoAccept]=useState(false)
  const[savingAddOrderLayout,setSavingAddOrderLayout]=useState(false)
  // ── PAID STEP (V9.4) ──────────────────────────────────────────────────────────────────────────
  // showPaidStep=false (the DB default) means every paid-step affordance below is inert and the
  // operator surface is byte-identical to before. payments = order_key → order_payments rows, shipped
  // by /api/dashboard so the card can call getOrderBalance without a second fetch.
  // The dashboard no longer OWNS these — the truck defaults live in Manage → Settings. What it owns is
  // the per-EVENT override, written to truck_events.show_paid_step_override for the current event only.
  const[savingPaidStepOverride,setSavingPaidStepOverride]=useState(false)
  const[savingTakesCashOverride,setSavingTakesCashOverride]=useState(false)
  const[savingCompletionOverride,setSavingCompletionOverride]=useState(false)
  // 🔴 TEMPORARY — delete with the online-payments switch. NOT a per-event override: this one is
  // TRUCK-WIDE and lives on trucks.online_payments_paused_at, which is why it is not in the card with
  // the three that are. State is held on `truck`, not here; only the in-flight flag is local.
  const[savingOnlinePaymentsPause,setSavingOnlinePaymentsPause]=useState(false)
  const[payments,setPayments]=useState<Record<string,any[]>>({})
  // Order keys whose ledger write is on record as having FAILED (audit after_state.ledger_failed).
  // Server-derived, so it survives a poll, a reload, a different device and an offline replay whose
  // response nobody read. Paired with the live balance by hasUnrecordedPayment — never used alone.
  const[paymentFailures,setPaymentFailures]=useState<Set<string>>(new Set())
  // ── OFFLINE PAYMENT OVERLAY ──────────────────────────────────────────────────────────────────────
  // 🔴 `confirmedPaid` is computed HERE from getOrderBalance — the same resolver the card uses — so the
  // overlay knows when the server has caught up WITHOUT re-deriving a balance anywhere. It is the ledger,
  // not the status, that clears a pending payment chip.
  const paymentOrders=useMemo(()=>orders.map(o=>({
    order_key:o.order_key,
    /* 'part_refunded' counts as settled here for the same reason as 'refunded': nothing is outstanding. */
    confirmedPaid:(()=>{const b=getOrderBalance(o as never,payments[o.order_key]??[]);return b.status==='paid'||b.status==='refunded'||b.status==='part_refunded'})(),
  })),[orders,payments])
  const{overlay:paymentOverlay,refresh:refreshPendingPayment}=useOfflinePaymentOverlay(paymentOrders)
  // ── THE CONFLICT SIGNAL ──────────────────────────────────────────────────────────────────────────
  // 🔴 ONE source for BOTH the banner and the per-order card marker, so they can never disagree about
  // what is conflicted or what has been acknowledged. See lib/native/useOutboxConflicts.ts.
  const{conflicts:outboxConflicts,byOrderKey:conflictByOrder,acknowledge:acknowledgeConflicts}=useOutboxConflicts()
  // 🔴 THE BANNER CANNOT NAME AN ORDER ON ITS OWN — the op carries only order_key. THIS surface holds the
  // orders, so it resolves the display id. Falls back to the provisional id an offline create was given
  // (the number the operator was actually shown), then to null — which the banner degrades honestly on
  // rather than inventing an order number somebody would go hunting for.
  const resolveConflictLabel=useCallback((c:{order_key:string;provisional_id:string})=>{
    const o=orders.find(x=>x.order_key===c.order_key)
    return o?`#${o.id}`:(c.provisional_id?`#${c.provisional_id}`:null)
  },[orders])
  // ── THE SERVER-SIDE MONEY FAILURE, FOLDED INTO THE SAME MARKER ───────────────────────────────────
  // 🔴 TWO SOURCES, ONE VOCABULARY. A failed offline replay (outbox conflict) and a failed server-side
  // ledger write are the same fact to an operator — "money went wrong on this order" — so they must not
  // produce two different red bars. They meet HERE, and everything downstream sees one `conflict` prop
  // and the one marker OrderCard already renders. Inventing a second alerting mechanism is the failure
  // this fold exists to prevent.
  // ⚠️ PAYMENT WINS, matching useOutboxConflicts' own rule: an order with a failed status op AND missing
  // money is a money problem first.
  // ⚠️ The server signal is NOT acknowledgeable and must not become so. An outbox conflict is hidden by
  // the operator because the op is dead and only they can judge it; this one clears by ITSELF the moment
  // the payment is recorded, because hasUnrecordedPayment re-reads the live balance every render. A
  // dismiss button here would let an operator hide missing money.
  const cardConflict=useCallback((o:Order):'payment'|'status'|undefined=>{
    if(hasUnrecordedPayment(o as never,payments[o.order_key]??[],paymentFailures.has(o.order_key)))return 'payment'
    return conflictByOrder.get(o.order_key)
  },[payments,paymentFailures,conflictByOrder])
  // ── 🔴 AN OFFLINE WALK-UP PAID AT CREATION MUST NOT BE OFFERED "Mark paid" (14 August 2026) ────────
  // OBSERVED on a live iPad: two walk-ups created offline and paid at creation rendered a live "Mark
  // paid" button. The operator's rational response is to ask the customer to pay again; the second tap
  // books nothing (recordCollectionPayment short-circuits on balanceMinor <= 0) but returns success
  // silently, so cash goes in the till with no row against it.
  // 🔴 WHY THE CARD COULD NOT KNOW. OrderCard derives paid-ness from getOrderBalance(order, ledgerRows),
  // and the ledger is SERVER-SIDE — offline there are no rows, so balanceMinor is the full total and the
  // order reads unpaid. `payment_status` cannot help: getOrderBalance takes BalanceableOrder
  // ({ total_minor?, total? }) and never sees that field. See docs/paid-button-options-report.md.
  // ⚠️ NO NEW PROP. `pendingPayment` already exists for exactly this shape of problem (a payment the
  // operator has made that the server has not confirmed) and short-circuits effectivePaid BEFORE isPaid
  // is consulted. This only supplies it for a case it never covered: money that rode inside a
  // kind:'create' op rather than arriving as a `mark_paid` action.
  // 🔴 IT LAYERS ON THE RESOLVER'S OUTPUT AND CHANGES NO ARITHMETIC. getOrderBalance still runs, `balance`
  // is still the confirmed state, and every other consumer — the printed ticket, confirmedPaid, the
  // ledger — is untouched. A fabricated ledger row was the rejected alternative, precisely because it
  // would have corrupted the resolver's INPUT and reached all of them.
  // 🔴 THE UNPAID CASE IS EXPLICIT, NOT A FALL-THROUGH. Both live trucks run show_paid_step = true, so a
  // deliberately-unpaid walk-up is a real case and MUST still be offered the button. It resolves to
  // 'pending_unpaid', which effectivePaid reads as false — the same answer as today, said out loud.
  // ⚠️ READ FROM THE QUEUED RECORD, not from `o`: `o` may be a statusOverlay-merged copy, and the queued
  // entry is the authoritative copy of what was actually sent (AddOrderPanel derives payment_status there
  // from the same `paymentTaken` the outbox body carries, so the two cannot diverge).
  const queuedPayment=useCallback((o:Order):'pending_paid'|'pending_unpaid'|undefined=>{
    const q=deviceQueuedOrders.find(x=>x.order_key===o.order_key)
    if(!q)return undefined              // not queued → online path, byte-identical to before
    return q.payment_status==='paid'?'pending_paid':'pending_unpaid'
  },[deviceQueuedOrders])
  const[vanAutoPause,setVanAutoPause]=useState<boolean>(false)
  const[eventOfflineOverride,setEventOfflineOverride]=useState<boolean|null>(null)
  // ── THE MODE, BESIDE THE SWITCH — SAME null-MEANS-INHERIT CHAIN ────────────────────────────────
  // `eventOfflineModeOverride` is truck_events.offline_protection_mode_override (null = inherit the
  // van); `vanOfflineMode` is the van's own default from /api/dashboard. Resolved once, below.
  const[eventOfflineModeOverride,setEventOfflineModeOverride]=useState<OfflineProtectionMode|null>(null)
  const[vanOfflineMode,setVanOfflineMode]=useState<OfflineProtectionMode>('pause')
  // The auto-reject delay, resolved through the SAME chain as the mode above: event override, else the
  // van's default, else OFF. 🔴 There is no third fallback — null IS the answer and it means off.
  const[eventAutoRejectOverride,setEventAutoRejectOverride]=useState<number|null>(null)
  const[vanAutoRejectMins,setVanAutoRejectMins]=useState<number|null>(null)
  // ── 🔴 EFFECTIVE OFFLINE PROTECTION — ONE RESOLUTION, IN heartbeat-monitor's ORDER ──────────────
  // 🔴 THE MONITOR'S OWN EXPRESSION, QUOTED BEFORE REUSING IT (supabase/functions/heartbeat-monitor):
  //     const effective = ev.offline_protection_override !== null && ev.offline_protection_override !== undefined
  //       ? ev.offline_protection_override
  //       : (van.auto_pause_on_offline ?? false)
  // Event override wins; `null` inherits the van; absent falls to false. `vanAutoPause` is already
  // initialised `false`, so the third link is carried by its useState rather than repeated here.
  // 🔴 THIS FILE HAD THE EXPRESSION TWICE — the offline-alert hook and the settings card. Both now read
  // this, so there is ONE resolution on this surface and it matches the function that does the pausing.
  // Two places resolving one setting is how they come to disagree.
  /* ── EVENT TYPE (October 2026) ───────────────────────────────────────────────────────────────────
   * 🔴 THE SERVER'S ANSWER, HELD AS-IS. The effective values above are already resolved server-side;
   * these two are for NAMING the type and showing which rows are this event's own. The client does not
   * re-run the chain — a second copy of it would disagree the first time either was touched. */
  const[eventType,setEventType]=useState<{id:string;name:string;buzzer_prompt:boolean|null;takes_cash:boolean|null;order_ready:boolean|null;collection_interval_mins:number|null;offline_protection:boolean|null;offline_protection_mode:'pause'|'no_auto_accept'|null;offline_auto_reject_mins:number|null}|null>(null)
  const[eventOwnSettings,setEventOwnSettings]=useState<{buzzer_prompt:boolean;takes_cash:boolean;order_ready:boolean;collection_interval_mins:boolean}|null>(null)
  /* 🔴 ALL THREE OFFLINE VALUES FROM ONE FUNCTION (October 2026). They were three separate inline
   * expressions here — the switch, the mode and the delay — each duplicating a chain that also lives
   * in heartbeat-monitor. `resolveOfflineWithType` is now the owner of the order, and with `eventType`
   * null every one of the three is character-for-character what these lines computed before, which
   * scripts/event-types.cjs asserts against the pre-build tree. */
  const resolvedOffline=resolveOfflineWithType(
    {offline_protection_override:eventOfflineOverride,offline_protection_mode_override:eventOfflineModeOverride,offline_auto_reject_mins_override:eventAutoRejectOverride},
    eventType,
    {auto_pause_on_offline:vanAutoPause,offline_protection_mode:vanOfflineMode,offline_auto_reject_mins:vanAutoRejectMins},
  )
  const effectiveOfflineProtection=resolvedOffline.enabled
  // 🔴 THE SAME ORDER AS heartbeat-monitor's — event override ?? van default ?? 'pause'. Two places
  // resolving one setting is how they come to disagree, and this one mirrors the function that acts.
  const effectiveOfflineMode:OfflineProtectionMode=resolvedOffline.mode
  const effectiveAutoRejectMins:number|null=resolvedOffline.autoRejectMins
  // Order-ready (master-switch model): the van DEFAULT (order_ready_enabled — the Settings master switch +
  // seed for new events) + the per-event value (order_ready_override, concrete true/false). effectiveOrderReady
  // resolves override ?? default ?? false server-side and gates the Ready button; the dashboard toggle reads it.
  const[vanOrderReadyDefault,setVanOrderReadyDefault]=useState<boolean>(false)
  const[eventOrderReadyOverride,setEventOrderReadyOverride]=useState<boolean|null>(null)
  // delivery-1: the Settings tab's per-event Delivery switch — the answer of the last write (truck.delivery is the server's copy;
  // this holds the switch and the open count between a tap and the next dashboard read). Cleared when the server's copy changes.
  const[deliveryEventLocal,setDeliveryEventLocal]=useState<{eventId:string;off:boolean;open:number}|null>(null)
  // Buzzers. vanBuzzerCount is the VAN's rack (null ⇒ this van has no buzzers and every buzzer
  // affordance stays hidden — no chip, no Add Order button, no Settings row). Both are RESOLVED
  // server-side by lib/buzzer.ts and delivered by /api/dashboard, so the dashboard, the KDS and Add
  // Order can never disagree about them — the same arrangement the paid step uses.
  const[vanBuzzerCount,setVanBuzzerCount]=useState<number|null>(null)
  /* 🔴 THIS EVENT'S VAN'S OWN "Do you take cash?" (5 October 2026). null ⇒ the van follows
   * `trucks.takes_cash`, which is every van before 20261012 is applied. It is an INPUT to
   * `resolvePaidStep`, never a second answer — the chain still lives in one place. */
  const[vanTakesCash,setVanTakesCash]=useState<boolean|null>(null)
  const[effectiveBuzzerPrompt,setEffectiveBuzzerPrompt]=useState<boolean>(false)
  const[savingBuzzerPrompt,setSavingBuzzerPrompt]=useState(false)
  // The order whose buzzer grid is open (card path). Null ⇒ closed.
  const[buzzerTarget,setBuzzerTarget]=useState<Order|null>(null)
  const[savingBuzzer,setSavingBuzzer]=useState(false)
  // Conflict-resolution losses (phase 2). Server-computed like capacityBreaches.
  // 🔴 dismissal is a SET of order_keys, not a single signature: dismissing #12 must never suppress
  // #15 later in the same service. See the note in BuzzerLostBanner.
  const[buzzerLosses,setBuzzerLosses]=useState<BuzzerLoss[]>([])
  const[dismissedBuzzerLosses,setDismissedBuzzerLosses]=useState<Set<string>>(new Set())
  const[kitchenCapacity,setKitchenCapacity]=useState<number|null>(null)
  const[capacityWindowMins,setCapacityWindowMins]=useState<number>(5)
  // The TRUCK collection interval the server built the strip on. 5 until /api/dashboard says otherwise.
  const[truckIntervalMins,setTruckIntervalMins]=useState<number>(5)
  // ── THE EVENT LAYER, FOR THE COLLECTION TIMES BOX ONLY. Nothing about ordering reads these.
  // `eventIntervalsAvailable` defaults TRUE so a response that omits it behaves exactly as before.
  const[eventIntervals,setEventIntervals]=useState<Record<string,{collection_interval_mins_override?:number|null;operator_collection_interval_mins_override?:number|null}>>({})
  const[eventIntervalsAvailable,setEventIntervalsAvailable]=useState(true)
  const[vanIntervalPair,setVanIntervalPair]=useState<{customer:number;truck:number}>({customer:5,truck:5})
  const[savingIntervals,setSavingIntervals]=useState(false)
  // Frozen server occupancy + server catConfigs (with countsToCapacity) — inputs the OFFLINE capacity re-run
  // folds deviceQueuedOrders into (Piece 1). Only refresh on a successful (online) fetch → they hold the
  // last-synced state while offline. Unused online.
  const[productionSlotUnits,setProductionSlotUnits]=useState<Record<string,Record<string,number>>>({})
  // P1/P3 (18 September 2026): the counting orders' cooking reservations and the per-truck batch-reservation
  // switch, exactly as /api/dashboard projected with them. They ride beside productionSlotUnits so the
  // offline re-run (day strip + Add Order picker) draws the same picture as the server. [] / false ⇒ today.
  const[serverReservations,setServerReservations]=useState<EngineReservation[]>([])
  const[batchReservationsOn,setBatchReservationsOn]=useState<boolean>(false)
  const[serverCatConfigs,setServerCatConfigs]=useState<Record<string,CatConfig>>({})
  // Piece 2 — server-detected over-capacity slots (reconnect flag). Dismiss keyed to the breach set
  // signature so a NEW/worse breach re-shows but an already-reviewed one stays hidden.
  const[capacityBreaches,setCapacityBreaches]=useState<CapacityBreach[]>([])
  // ── THE CAPACITY-BREACH DISMISSAL — PER DEVICE, PER EVENT, AND IT NOW SURVIVES A RELOAD ─────────
  // IT WAS COMPONENT STATE AND NOTHING ELSE, so every refresh, every navigation back to this tab and
  // every cold launch resurrected a banner the operator had already dealt with. That alone explains
  // "dismissed several times and it keeps coming back" -- the SIGNATURE was never the problem.
  // THE PATTERN IS THE OFFLINE-PAUSE NOTICE'S, COPIED RATHER THAN INVENTED: `hg_offline_pause_ack_<id>`
  // is per-device localStorage keyed on the event, and this is `hg_breach_ack_<id>` beside it. Per
  // device is right for both: it records that THIS operator, on THIS screen, has seen it.
  // THE VALUE STORED IS THE SIGNATURE, NOT A BOOLEAN, which is what makes a WORSE breach re-fire: the
  // signature carries the overage, so 15-over hashes differently from 10-over and no longer matches.
  const[breachDismissedSig,setBreachDismissedSig]=useState<string|null>(null)
  // Restore this event's dismissal on mount and on every event switch. `selectedEventId` in the deps
  // so switching event cannot carry the previous event's dismissal across.
  // NO EFFECT AND NO setState-IN-EFFECT: the stored value is DERIVED, read during render from the key
  // the current event owns. `breachDismissedSig` holds only a dismissal made in THIS session, and the
  // effective one is whichever of the two is present -- so a reload finds the stored value with no
  // write, no extra render pass and no cascade warning.
  const storedBreachAck=typeof window==='undefined'||!selectedEventId?null:(()=>{try{return localStorage.getItem(`hg_breach_ack_${selectedEventId}`)}catch{return null}})()
  const effectiveBreachDismissedSig=breachDismissedSig??storedBreachAck
  const dismissBreaches=useCallback((sig:string)=>{
    setBreachDismissedSig(sig)
    if(typeof window!=='undefined'&&selectedEventId){
      try{localStorage.setItem(`hg_breach_ack_${selectedEventId}`,sig)}catch{/* private mode / quota: the
        dismissal still holds for this session, which is what it did before persistence existed */}
    }
  },[selectedEventId])
  const[activeVanName,setActiveVanName]=useState<string|null>(null)
  // 🔴 THE TRUCK'S ACTIVE VAN COUNT, FROM THE SAME RESPONSE AS `activeVanName`. ONE SOURCE FOR ONE FACT:
  // this surface also holds `vans` from /api/manage's get_vans, and reading the count from THAT would
  // give the two surfaces two sources for one number — which is exactly how they come to disagree. The
  // `vans` list keeps its own job (which van to open the KDS for, :1311) and is not consulted here.
  // `null` = not known yet, and null SHOWS the van name.
  const[activeVanCount,setActiveVanCount]=useState<number|null>(null)
  const[showCompleted,setShowCompleted]=useState(false)
  // 🔴 THE COMPLETED ROW'S MODAL, WHICH IS THE ACTIVE LIST'S MODAL. One order_key at a time — the row
  // has no card and no local state of its own, so the page holds which one is open.
  const[payModalOrder,setPayModalOrder]=useState<string|null>(null)
  const[struckPrep,setStruckPrep]=useState<Set<string>>(new Set())
  const[undoPrep,setUndoPrep]=useState<{name:string;qty:number}|null>(null)
  const[categoryConfigs,setCategoryConfigs]=useState<Record<string,{secs:number;batch:number}>>({})
  const[categoryAllowNotes,setCategoryAllowNotes]=useState<Record<string,boolean>>({})
  const[editingCatId,setEditingCatId]=useState<string|null>(null)
  const[editCatForm,setEditCatForm]=useState<{name:string;prepMins:number;prepSecs30:number;batch:number;allowNotes:boolean}|null>(null)
  const[savingCat,setSavingCat]=useState(false)
  const[showPrepList,setShowPrepList]=useState(false)
  const[showPrepTimeBanner,setShowPrepTimeBanner]=useState(false)
  // PER-DEVICE keep-screen-on pref (mirrors sound's hg_sound_${token}). Read SYNCHRONOUSLY here via a lazy
  // initializer — NOT a useEffect — so the value is known at first paint and the KeepAwakePrompt can't flash
  // for an operator who turned it off. SSR-guarded (localStorage is client-only). Default ON.
  // Per-device keep-screen-on pref. OPERATORS: unchanged — defaults ON (opt-OUT via 'off'), because a
  // kitchen screen going dark mid-service is a real problem.
  // DEMO: defaults OFF (opt-IN via 'on'). KeepAwakePrompt renders `iff pref ON && lock not held`, so an
  // ON default means a prospect's very first paint carries an orange "Keep screen on 👆" call-to-action —
  // unpolished, and meaningless to someone browsing a demo on a laptop. Flipping the DEFAULT (rather than
  // suppressing the banner) keeps the Screen on/off toggle fully working: if the visitor deliberately turns
  // it on, the pref writes 'on' and every normal behaviour — banner included — resumes.
  const[keepScreenOn,setKeepScreenOn]=useState(()=>{
    if(typeof window==='undefined')return !isDemo
    const pref=localStorage.getItem(`hg_keepawake_${token}`)
    return isDemo?pref==='on':pref!=='off'
  })
  // ACTUAL keep-awake state (held / denied / unsupported / native), NOT the intent. The toggle reads this so
  // it can't claim "Screen on" while the lock was denied. Updates live (OS release, focus re-acquire).
  const[wakeState,setWakeState]=useState<WakeState>('off')
  useEffect(()=>subscribeWakeState(setWakeState),[])
  // BINARY UI: the toggle shows "Screen on" (green) ONLY when the lock is actually HELD; otherwise "Screen off"
  // (grey). No hedged labels — honesty is carried by position. The internal WakeState still drives a plain-
  // English failure MESSAGE (toast) shown only when the operator TAPS to turn it on and it can't hold.
  const screenHeld = wakeState==='held'||wakeState==='native'
  // New-order SOUND pref — per DEVICE (localStorage, not DB), default ON (a truck wants to hear orders).
  const[soundEnabled,setSoundEnabled]=useState(true)
  // PER-DEVICE sound CONFIG. Lazy initializer, SSR-guarded — read at FIRST PAINT, not in a useEffect,
  // per the keep-screen-on lesson (an effect runs after paint; for sound that window could ding).
  // null = this device has never seeded; the seed effect below fills it from trucks.sound_config.
  const[storedSoundCfg,setStoredSoundCfg]=useState<SoundConfig|null>(()=>typeof window==='undefined'?null:readSoundConfig(token))
  // 🔴 SEED-ON-FIRST-LOAD. Runs only when this device has NO stored config AND the truck's value has
  // actually arrived. Waiting for truck.sound_config is the whole point: seeding from the hardcoded
  // default in the pre-load window would silently reset a truck that configured sound deliberately.
  useEffect(()=>{
    if(storedSoundCfg!==null)return
    if(truck?.sound_config===undefined)return          // payload not in yet — wait, do NOT default
    setStoredSoundCfg(seedSoundConfig(token,truck.sound_config))
  },[storedSoundCfg,truck?.sound_config,token])
  // ONE resolution point for every consumer on this surface.
  const soundCfg=effectiveSoundConfig(storedSoundCfg,truck?.sound_config)
  const[currentUserName,setCurrentUserName]=useState<string|null>(null)
  const[currentUserFirstName,setCurrentUserFirstName]=useState<string|null>(null)
  const[currentUserEmail,setCurrentUserEmail]=useState<string|null>(null)
  const[isAdmin,setIsAdmin]=useState(false)
  const inFrame=useInFrame()   // admin-access-refresh: the walkthrough's laptop frame (its top bar has the admin's menu)
  const[userRole,setUserRole]=useState<'owner'|'manager'|'staff'|null>(null)
  const[showScreenOffWarning,setShowScreenOffWarning]=useState(false)
  const[vansWithAutoPause,setVansWithAutoPause]=useState<string[]>([])
  const[vans,setVans]=useState<{id:string;name:string;auto_pause_on_offline:boolean;kds_token?:string|null}[]>([])
  const[showKDSPicker,setShowKDSPicker]=useState(false)
  const[showProfileModal,setShowProfileModal]=useState(false)
  const[editProfileName,setEditProfileName]=useState('')
  const[savingProfile,setSavingProfile]=useState(false)
  // (showUserDropdown removed — UserMenu component manages its own open state)
  // Pause state. The dashboard pause toggle WRITES the active event's VAN pause
  // (truck_vans.paused_until via vanId), so we must READ the van fields too — plus the
  // truck-level legacy field and the offline pause — mirroring the customer menu, so the
  // dashboard and customer agree and the operator can always Resume.
  const[pausedUntil,setPausedUntil]=useState<string|null>(null)            // truck-level (legacy)
  const[vanPausedUntil,setVanPausedUntil]=useState<string|null>(null)       // active van — manual
  const[vanOnlinePausedUntil,setVanOnlinePausedUntil]=useState<string|null>(null) // active van — offline
  // Reactive device-online flag (navigator.onLine + online/offline transition events). Drives BOTH the
  // immediate reconnect-heartbeat (heartbeat-effect dep) AND the operator-only offline-pause suppression.
  const[deviceOnline,setDeviceOnline]=useState(typeof navigator!=='undefined'?navigator.onLine:true)
  // SINGLE offline source for all offline gating (settings-lock, the header chip, and — later — stock/event
  // gating). Driven by the SAME reachability signal OfflineBanner/heartbeat use, so everything agrees. isOffline
  // is false online → every gated control is enabled exactly as today (online path byte-identical).
  const[isOffline,setIsOffline]=useState(false)
  // EVENT-SWITCH GATE (Option A): events whose data was successfully loaded THIS session (network OR the SW
  // read-cache). Offline, the event picker allows switching ONLY to these — a never-loaded event has no
  // cached orders/stock/capacity, so ordering against it would be unsafe. Online → not consulted (no gating).
  const[loadedEventIds,setLoadedEventIds]=useState<Set<string>>(new Set())
  const[showPauseModal,setShowPauseModal]=useState(false)
  const[showExtraWaitPicker,setShowExtraWaitPicker]=useState(false)
  // Offline-pause notification: durable marker from /api/dashboard (set only by heartbeat-monitor,
  // survives the reconnect clear). Fires a one-time popup when it's NEWER than this device's ack.
  const[lastOfflinePauseAt,setLastOfflinePauseAt]=useState<string|null>(null)
  const[offlinePauseEventId,setOfflinePauseEventId]=useState<string|null>(null)
  const[showOfflinePausedNotice,setShowOfflinePausedNotice]=useState(false)
  // ── 🔴 THE OFFLINE PAUSE BLOCK'S DISMISSAL — THE NOTICE'S OWN KEY AND MARKER, NOT A NEW ONE ────────
  // Same `hg_offline_pause_ack_<eventId>` key, same stored VALUE (`last_offline_pause_at`), same
  // newer-marker-wins comparison as the popup's effect below. Storing the timestamp rather than a boolean
  // is what makes a LATER incident re-fire: the monitor writes a fresh `last_offline_pause_at` on every
  // pause, so `marker > ack` becomes true again and the block returns.
  // ⚠️ DELIBERATELY THE SAME KEY AS THE POPUP, WHICH COUPLES THEM: acknowledging either one dismisses
  // both for THAT incident. They report the same event, so one acknowledgement covering both is coherent
  // — and the ⏸ chip in the event bar stands regardless (it reads `paused`, never this). Reported.
  const[offlinePauseAcked,setOfflinePauseAcked]=useState(false)
  const dismissOfflinePauseBlock=()=>{
    if(typeof window!=='undefined'&&offlinePauseEventId&&lastOfflinePauseAt)
      localStorage.setItem(`hg_offline_pause_ack_${offlinePauseEventId}`,lastOfflinePauseAt)
    setOfflinePauseAcked(true)
    setShowOfflinePausedNotice(false)
  }
  // OK → record the acknowledged marker for THIS event so a poll tick / reload won't re-pop it; a
  // newer offline pause (newer timestamp) clears the guard and re-fires.
  const ackOfflinePausedNotice=()=>{
    if(typeof window!=='undefined'&&offlinePauseEventId&&lastOfflinePauseAt)
      localStorage.setItem(`hg_offline_pause_ack_${offlinePauseEventId}`,lastOfflinePauseAt)
    setShowOfflinePausedNotice(false)
  }
  const isFuturePause=(s:string|null)=>!!s&&new Date(s).getTime()>Date.now()
  const manualPaused=isFuturePause(pausedUntil)||isFuturePause(vanPausedUntil)
  const offlinePaused=isFuturePause(vanOnlinePausedUntil)
  // `paused` / `pauseReason` (the DISPLAY values, with the local-reconnect override applied to the
  // OFFLINE pause only) are derived below, after activeEventLive is resolved — see ~:228.
  const pauseUntilEffective=[vanPausedUntil,pausedUntil,vanOnlinePausedUntil].find(isFuturePause)??null
  // Cancel confirmation modal
  const[showCancelModal,setShowCancelModal]=useState(false)
  const[cancellingOrder,setCancellingOrder]=useState<Order|null>(null)
  const[cancelReason,setCancelReason]=useState('')
  /** The ONE list, mirrored from lib/payments/refund's REFUND_REASONS. Value = what the server and the
   *  audit log record; label = what the customer reads in the cancellation email. */
  // Language Phase 1b: the labels are messages (`dashboard.cancelReasons.<value>`); the values are unchanged.
  const CANCEL_REASONS=['customer_cancelled','item_unavailable','not_collected','wrong_or_missing_item','quality_issue','duplicate_payment','other'] as const
  const cancelReasonLabel=(v:typeof CANCEL_REASONS[number])=>tDash(`cancelReasons.${v}`)
  // ── 🔴 CANCELLING A PAID ORDER IS TWO DECISIONS, NOT ONE. ──────────────────────────────────────
  // Whether to cancel, and whether the money goes back. They are separate because a no-show — the truck
  // cooked the food and nobody came — is a real cancellation that must NOT return the money, and
  // assuming every cancellation refunds would hand it back without asking.
  const[cancelRefund,setCancelRefund]=useState(true)
  const[cancelError,setCancelError]=useState<string|null>(null)
  const[cancelBusy,setCancelBusy]=useState(false)
  /** A reason is REQUIRED when this cancellation will send money back, because the refund records it. */
  const cancelNeedsRefundReason=!!cancellingOrder&&cancelRefund&&(()=>{const rows=payments[cancellingOrder.order_key]??[]
    return Math.max(0,rows.filter((r:any)=>r.kind==='charge'&&r.channel==='online').reduce((t:number,r:any)=>t+r.amount_minor,0)
      -rows.filter((r:any)=>r.kind==='refund').reduce((t:number,r:any)=>t+r.amount_minor,0))>0})()
  const[cancelNote,setCancelNote]=useState('')
  // Reject (pending-order review) — REQUIRED reason, mirrors the cancel modal pattern.
  const[showRejectModal,setShowRejectModal]=useState(false)
  const[rejectingOrder,setRejectingOrder]=useState<Order|null>(null)
  // 🔴 `rejectReason` / `rejectNote` MOVED INTO components/shared/RejectOrderModal — the modal is mounted
  // conditionally, so it UNMOUNTS on every exit and those two fields are cleared by construction rather
  // than by three arms remembering to call one reset. That is strictly stronger than what resetRejectModal
  // did for them, and it is why they are not replaced here.
  // ── 🔴 ONE RESET PER MODAL, CALLED BY EVERY ARM. THE DEFECT WAS THREE CALL SITES, NOT ONE OF THEM. ──
  // Both real arms cleared five pieces of state; the Android back closer cleared ONE (`setShowCancelModal
  // (false)`), so a back-dismiss carried the reason, the customer-facing note AND the refund decision to
  // the NEXT order cancelled. The modal has no close glyph, no backdrop dismiss and no Escape, so before
  // the back handler existed that path did not exist either — the handler created it.
  // 🔴 THE FIX IS NOT A FOURTH CALL SITE. Three hand-maintained copies is the defect; a fourth copy is
  // more of it. Every way out of these modals now goes through one function, so a piece of state added
  // here is cleared by every arm at once and cannot be forgotten by one of them.
  // ⚠️ `cancelBusy` IS DELIBERATELY NOT RESET HERE. It is owned by the in-flight refund
  // (confirmCancelOrder sets and clears it around the await), and every arm is unreachable while it is
  // true — the buttons are `disabled={cancelBusy}`. Clearing it here would be this function reaching into
  // a request it does not own.
  const resetCancelModal=()=>{
    setShowCancelModal(false);setCancellingOrder(null)
    setCancelReason('');setCancelNote('')
    setCancelRefund(true)      // 🔴 THE DANGEROUS ONE — back to "refund the customer" every time
    setCancelError(null)
  }
  // ⚠️ TWO FIELDS FEWER THAN BEFORE, AND NOT BECAUSE THEY STOPPED BEING CLEARED. The reason and the note
  // now live inside the shared modal, which unmounts on every exit — see the state note above. This
  // function still runs from all three arms (confirm, "Keep order", Android back), unchanged.
  const resetRejectModal=()=>{
    setShowRejectModal(false);setRejectingOrder(null)
  }
  // Edit modal
  const[editingOrder,setEditingOrder]=useState<Order|null>(null)
  // Slots for the EDITED order's own event — fetched via the shared /api/slots path
  // (same as Add Order), so the picker shows that event's window, not the dashboard's
  // active event. Never reuse the dashboard `slots` here.
  const[editSlots,setEditSlots]=useState<Slot[]>([])
  // Engine inputs from /api/slots so the edit picker runs the SAME oven-occupancy
  // projection as Add Order (shared buildSlotIndicators) — not a count ratio.
  const[editCapacityInputs,setEditCapacityInputs]=useState<{productionSlotUnits:Record<string,Record<string,number>>;kitchenCapacity:number|null;capacityWindowMins?:number;intervalMins?:number;windowSecs:number;eventStartMins:number;reservations?:EngineReservation[];batchReservations?:boolean}|null>(null)
  // Server catConfigs (with countsToCapacity) for the edited order's event — fed to the edit
  // picker's buildSlotIndicators instead of the flag-less `categoryConfigs`, so instant items
  // count on the edit path too. Same source/shape as Add Order's serverCatConfigs.
  const[editServerCatConfigs,setEditServerCatConfigs]=useState<Record<string,{secs:number;batch:number}>>({})
  const[editSlotsLoading,setEditSlotsLoading]=useState(false)
  const[editItems,setEditItems]=useState<BasketItem[]>([])
  const[editRewardConfirm,setEditRewardConfirm]=useState(false)   // loyalty-3: "Remove the free {dish}?" asked once
  // loyalty-3: the Loyalty panel (components/dashboard/LoyaltyPanel.tsx) — open, and for whom (null = the list)
  const[loyaltyOpen,setLoyaltyOpen]=useState(false)
  const[loyaltyTarget,setLoyaltyTarget]=useState<LoyaltyTarget>(null)
  const openLoyalty=useCallback((tg:LoyaltyTarget)=>{setLoyaltyTarget(tg);setLoyaltyOpen(true)},[])
  const loyaltyPanelOn=!!truck?.loyalty_panel?.on
  const[editSlot,setEditSlot]=useState('')
  const[editNotes,setEditNotes]=useState('')
  // Customer contact — all OPTIONAL; never gate Save (Save gates only on isOrderNonEmpty).
  const[editName,setEditName]=useState('')
  const[editEmail,setEditEmail]=useState('')
  const[editPhone,setEditPhone]=useState('')
  const[editDeals,setEditDeals]=useState<Array<{name:string;slots:Record<string,string>;slotModifiers?:Record<string,{name:string;price:number}[]>;slotNotes?:Record<string,string>;isNew?:boolean;itemsTakenFromBasket?:string[]}>>([])
  const[showEditDealModal,setShowEditDealModal]=useState(false)
  // `deals[].lockedValue` is what each stored deal actually contributes to the order total AS PLACED
  // (its stored bundle price + its stored slot-modifier surcharges). Removing a deal must subtract
  // that, not the deal's CURRENT menu price — prices on an existing order are locked server-side, so
  // subtracting today's bundle price would make this preview disagree with what the save produces.
  const[editOrderBaseline,setEditOrderBaseline]=useState<{total:number;itemsSubtotal:number;deals:Array<{name:string;lockedValue:number}>}|null>(null)
  // UNPRICEABLE-LINE prompt. Prices on an existing order are LOCKED server-side (they come from the
  // stored row), so there is no menu-drift delta to confirm — the only thing the server stops for is a
  // NEWLY ADDED item / modifier / deal whose name is not on the live menu, which therefore has no
  // authoritative price. NOTHING was written when this is set. `signature` is the basket this verdict
  // was computed for, so the banner can hide itself the moment the operator changes anything.
  const[editReprice,setEditReprice]=useState<{total:number;unresolved:Array<{kind:string;name:string;on?:string;advisoryPrice:number}>;signature:string}|null>(null)
  const[editItemModal,setEditItemModal]=useState<{item:MenuItem;modGroups:ModifierGroup[];allowNotes:boolean}|null>(null)
  const[editModalMods,setEditModalMods]=useState<{name:string;price:number}[]>([])
  const[editModalNotes,setEditModalNotes]=useState('')
  const[copiedOrderLink,setCopiedOrderLink]=useState(false)
  // DEMO ONLY — the order key DemoLoopComplete's "Show me" has just scrolled to, so its card can carry
  // the settled ring. Set only by that component (which only renders when isDemo), and read only in the
  // `isDemo&&` ternaries on the two OrderCard grids, so on a live board it is null for the page's whole
  // life and every card renders byte-for-byte what it did before.
  const[highlightOrderKey]=useState<string|null>(null)   // demo-2: nothing sets it since DemoLoopComplete was retired; kept so the cards keep their prop
  // DEMO ONLY — the server-side session block from /api/dashboard (see the route). Null for an operator
  // truck, where the key isn't sent at all.
  const[demoSession,setDemoSession]=useState<{extraction_source:string|null;expires_at:string|null;discovery_truck_id?:string|null;public_ref?:string|null;first_opened_at?:string|null}|null>(null)
  // DEMO ONLY — BRANDED = an outreach demo built for a named prospect (demo_sessions.discovery_truck_id,
  // migration 20260912). The server is the only authority: it is never inferred from the name or the logo.
  // Unbranded demos (every landing-page demo) read false here and render exactly as before.
  const demoBranded=isDemo&&!!demoSession?.discovery_truck_id
  // DEMO ONLY — "Start a new service" (the elapsed-event card below).
  const[restarting,setRestarting]=useState(false)
  // The SAME in-flight flag as `restarting`, held in a ref so the re-entry guard is SYNCHRONOUS.
  // `disabled={restarting}` only takes effect on the next render, so two clicks inside one frame can
  // both read restarting===false and fire two restarts — and the second would delete the orders the
  // first just seeded. The ref closes that window; the state drives the button's busy label.
  const restartingRef=useRef(false)
  const[restartError,setRestartError]=useState<string|null>(null)
  // 🔴 HAS THE EVENTS LIST BEEN READ AT LEAST ONCE THIS LOAD? Set ONLY by a SUCCESSFUL
  // /api/events/manage response (fetchAll), never by a failed one — a 429/500 keeps the previous
  // events and must not be read as "this truck has no events".
  //
  // IT IS THE GATE ON `demoServiceEnded` BELOW, AND WITHOUT IT THE DEMO EATS ITSELF: before the first
  // fetch `upcomingEvents` is `[]`, so `activeEvent` is null, so "no live event" is TRUE on the very
  // first render — the ended card would flash on every load and the auto-restart would wipe a healthy
  // board before the client had even asked what was on it.
  const[eventsLoaded,setEventsLoaded]=useState(false)
  // DEMO ONLY — the auto-restart's ONCE-PER-PAGE-LOAD latch. A ref, not state: it must be readable and
  // writable SYNCHRONOUSLY inside the effect, before any re-render, or the 60s poll's re-render could
  // fire a second restart while the first is still in flight. See the effect for the second (cross-load,
  // cross-tab) guard, which a ref cannot provide because a reload destroys it.
  const autoRestartFiredRef=useRef(false)
  // DEMO ONLY — the FIRST-OPEN trigger's own latches, kept SEPARATE from autoRestartFiredRef.
  // `firstOpenAttemptedRef` is synchronous and stops the POST repeating within a load;
  // `firstOpenChecked` is state, set when the server declines the claim (already opened, admin preview,
  // anonymous demo, column missing), and its job is to RE-RUN the effect so the not-live trigger gets
  // its turn. Sharing one latch would have meant an admin previewing a DEAD demo saw no restart at all.
  const firstOpenAttemptedRef=useRef(false)
  const[firstOpenChecked,setFirstOpenChecked]=useState(false)
  // Written every render so the auto-restart effect can call the CURRENT handler without listing a
  // non-memoised function in its dependency array (the same idiom as fetchAllRef below).
  const startNewServiceRef=useRef<((opts?:{claimFirstOpen?:boolean})=>Promise<boolean>)|null>(null)
  const[showQRFullscreen,setShowQRFullscreen]=useState(false)
  const[qrFullscreenDataUrl,setQrFullscreenDataUrl]=useState<string|null>(null)
  const prevPendingCount=useRef(0)
  // 'all'-mode new-order detection: order_keys seen last tick (per event) → a key that appears anew is a
  // new order (covers AUTO-ACCEPTED orders that land 'confirmed' and never raise the pending count).
  const prevOrderKeysRef=useRef<Set<string>>(new Set())
  // Amber-DUE de-dupe: last-seen urgency per order_key, so the due sound fires ONCE on ok→warn, not every
  // 15s tick. Persisted in the page (survives card remounts), so a card unmount/remount can't re-ding.
  const prevUrgencyRef=useRef<Map<string,string>>(new Map())
  // Event the ping baseline (prevPendingCount) belongs to — prevents an event
  // SWITCH from being mistaken for new orders and firing a spurious ping.
  const soundEventRef=useRef<string|null>(null)
  // Selected event {id,date} for scoping /api/dashboard. Held in a ref so the
  // realtime/interval refetches (which call fetchAllRef with no args) stay scoped.
  const selectedEventRef=useRef<{id:string,date:string}|null>(null)
  // The ?event= param AS IT WAS AT MOUNT. A ref, not state: it is consumed exactly once by the
  // auto-select effect (priority 0) and must not react to the replaceState the sync effect performs,
  // or the URL would re-select on every change. Null when absent ⇒ the no-param path is untouched.
  const urlEventParamRef=useRef<string|null>(searchParams.get('event'))
  // 🔴 THE ORDERS, READABLE FROM AN AWAITED CALLBACK. useLayoutEffect, not useEffect: it runs
  // SYNCHRONOUSLY after commit and therefore strictly before any requestAnimationFrame callback, which is
  // the ordering openOrderFromPush depends on. A plain effect would be flushed after paint and could lose
  // that race.
  useLayoutEffect(()=>{ordersRef.current=orders},[orders])
  const fetchAllRef=useRef<()=>void>(()=>{})     // LIVE refetch (poll / orders-realtime / vans-realtime) — never re-seeds config
  const reseedRef=useRef<()=>void>(()=>{})       // CONFIG reseed (event-switch / trucks-realtime / reconnect) — forceSeed
  // CONFIG is seeded on nav/auth/trucks-change ONLY, never by the order poll. Flag flips true after the first
  // successful seed so subsequent LIVE refetches leave operator-edited settings untouched (the flip-back class).
  const configSeededRef=useRef(false)
  // Tracks auth across fetchAll closures (authenticated state is stale inside the callback).
  // Once true, transient fetch failures keep existing state instead of showing the error screen.
  const authenticatedRef=useRef(false)
  // Transient 429 on the very FIRST load (before auth): a momentary rate-limit burst must not render the
  // hard "Access denied" lockout. Count retries so we back off + recover instead of erroring out.
  const rl429RetriesRef=useRef(0)
  // ── R4/R5 — ONE /api/dashboard READ IN FLIGHT AT A TIME, AND IT CANNOT WAIT FOR EVER ────────────
  // 🔴 THE AMPLIFIER THIS CLOSES: the 60s poll had no guard and the read had no timeout, so during the
  // 1 September outage each attempt held a function slot for the full 300s ceiling while the next
  // attempt started anyway — ~5 concurrent invocations per open tab, and the dashboard and KDS are two
  // tabs both calling this route. Closing every operator client halved the observed latency (44.8s →
  // 23.5s), which is the measurement that proves the clients were sustaining roughly half of it. §28.
  const inFlightRef=useRef<ReadSlot|null>(null)
  /** Hard ceiling on ONE dashboard read. Healthy is ~750ms; 10s is >10x headroom, and the 60s poll is
   *  the retry. NOT a fix for a slow backend — it decides how much damage one slow read does. */
  const READ_TIMEOUT_MS=10_000
  // R5 — abort any outstanding dashboard read on unmount, so a closed/backgrounded screen stops
  // holding a request open. Empty deps: registered once, fires on teardown only.
  // 🔴 delivery-4 (16 December 2026): RELEASE THE SLOT, AND MARK THE READ AS OURS, BEFORE ABORTING IT. In development React runs
  // every effect twice on mount (mount → this cleanup → mount). The bare abort killed the FIRST read, left its slot in
  // inFlightRef so the second mount's read was DROPPED by decideRead, and the aborted read — unmarked — fell to
  // enterBoardUnavailable('no response'): "Can't take orders on this device right now" on any device with no saved truck.
  // Marked `superseded` it is silent (a read we stopped on purpose is not a failure); released, the next mount's read runs.
  useEffect(()=>()=>{const s=inFlightRef.current;if(s){s.superseded=true;inFlightRef.current=null;s.controller.abort()}},[])
  // Last successfully resolved event — survives transient empty upcomingEvents (e.g. failed refetch)
  const lastActiveEventRef=useRef<TruckEvent|null>(null)
  // SINGLE status-INDEPENDENT event resolution (cross-event fix): the explicitly-selected
  // event by id, else a time-based default (current-by-time, else earliest upcoming) from
  // pickDefaultEventByTime. NEVER keys on status ('open'/'live') or a UTC "today" lookup, so
  // a stale-live (auto-close-failed) or different-date event can't hijack the slots/ASAP/
  // orders of the viewed event. resolvedEvent + stockEvent both read this one value.
  // events-overlap-2: the fallback is APPROVED-ONLY (lib/event-default.ts), and a selection that names an UNAPPROVED event
  // (a stale state or an event un-approved since) is not used — the board never runs on an event nobody approved.
  const selectedRow=selectedEventId?(upcomingEvents.find(e=>e.id===selectedEventId)??null):null
  const selectedOrDefaultEvent:TruckEvent|null=selectedEventId
    ?(selectedRow&&selectedRow.status!=='unconfirmed'?selectedRow:null)
    :pickDashboardDefaultEvent(upcomingEvents,dashTz)
  // SINGLE live signal — same rule as the "● Live" indicator (activeEvent.status==='open'), the
  // customer page, TruckListCard, and the heartbeat-monitor: live = the resolved active event is
  // status==='open'. Derived from selectedOrDefaultEvent (the canonical resolution; activeEvent
  // below is just this + a transient-blank UI guard) so the heartbeat hook above the early-returns
  // can read it. Gates the heartbeat: ping ONLY while live (offline protection only matters then).
  const activeEventLive=selectedOrDefaultEvent?.status==='open'
  // LOCAL-RECONNECT OVERRIDE (operator DISPLAY only): this device knows it's back — navigator.onLine
  // (deviceOnline) AND heartbeating for a live event (activeEventLive ⇒ the heartbeat is running). So
  // it stops showing the OFFLINE pause IMMEDIATELY, without waiting ~15-30s for the DB online_paused_until
  // to clear (the reconnect-heartbeat below clears it in the background within ~1-2s). Applies to the
  // OFFLINE pause ONLY — a MANUAL pause (operator tapped Pause orders) is never suppressed, being online
  // doesn't un-pause it. The CUSTOMER page is untouched: it stays DB-driven (authoritative server state).
  const offlinePausedDisplay=offlinePaused&&!(deviceOnline&&activeEventLive)
  const paused=manualPaused||offlinePausedDisplay
  const pauseReason:'manual'|'offline'|null=manualPaused?'manual':offlinePausedDisplay?'offline':null
  // ASAP date = the SELECTED/active event's own date (not "the live event"), so a future
  // event's ASAP is its first real slot, never now-floored against a different event's date.
  // The event passed: an overnight event's past-midnight slots are the next day's (lib/event-window.ts).
  const asapSlot=getAsapSlot(slots,selectedOrDefaultEvent?.event_date,dashTz,selectedOrDefaultEvent)
  const availableDeals = truckMenu?.bundles ?? []
  // Auto-decay: effective remaining extra wait based on elapsed time since it was set
  const waitMinutes=useMemo(()=>{
    void waitTick // re-evaluate every 30s
    if(!extraWaitMins||!extraWaitStartedAt) return 0
    const elapsed=(Date.now()-new Date(extraWaitStartedAt).getTime())/60000
    return Math.max(0,Math.ceil(extraWaitMins-elapsed))
  },[extraWaitMins,extraWaitStartedAt,waitTick])

  const saveProfile=async()=>{
    if(!editProfileName.trim())return
    setSavingProfile(true)
    try{
      // app-token-gap-1 (29 December 2026): the app's Bearer — the route reads cookie or Bearer, and without it the app's save was refused.
      const res=await fetch('/api/auth/update-profile',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({name:editProfileName})})
      const data=await res.json()
      if(!res.ok)throw new Error(data.error)
      setCurrentUserName(data.name)
      setShowProfileModal(false)
    }catch{}finally{setSavingProfile(false)}
  }

  // Seeding extracted verbatim from fetchMenu's success branch so a snapshot restores EXACTLY what a
  // live fetch does — one code path, so the offline menu cannot drift from the online one.
  const applyMenu=useCallback((menu:any)=>{
    setTruckMenu(menu)
    const fromDb:Record<string,{secs:number;batch:number}>={}
    const notesFromDb:Record<string,boolean>={}
    ;(menu.categories||[]).forEach((c:any)=>{
      fromDb[c.name.toLowerCase()]={secs:c.prep_secs??0,batch:c.batch_size??1}
      notesFromDb[c.name.toLowerCase()]=c.allowNotes??false
    })
    setCategoryConfigs(fromDb)
    setCategoryAllowNotes(notesFromDb)
    const cats = menu.categories || []
    const allAtDefault = cats.length > 0 && cats.every((c:any) => c.prep_secs === 300 && c.batch_size === 1)
    setShowPrepTimeBanner(allAtDefault)
  },[])

  // 🔴 A FIRST LOAD FAILED — RENDER ANYWAY, WITH WHATEVER THIS DEVICE HAS.
  // Two outcomes, and the difference is the whole point:
  //   • a truck snapshot exists → the shell renders, the tabs render, and `{truck && <AddOrderPanel/>}`
  //     mounts, so the operator can compose against the cached menu. The BOARD stays empty and says so.
  //   • no snapshot → `truck` stays null, and the render falls to the "can't take orders on this
  //     device" screen rather than an empty menu the operator would try to use.
  // ⚠️ It never overwrites a truck already on screen: this runs on a FIRST load only (the callers are
  // both gated on !authenticatedRef.current), and a poll failure keeps the live truck and uses
  // degradedSince instead.
  const enterBoardUnavailable=useCallback(async(why:string)=>{
    setBoardUnavailable(true)
    if(truckRef.current) return
    const snap=await loadTruckSnapshot(token)
    if(!snap){console.warn('[fetchAll] first load failed (',why,') and no truck saved on this device — orders cannot be taken here');return}
    console.warn('[fetchAll] first load failed (',why,') — running on the truck saved on this device')
    setTruck(snap.truck as TruckData)
    setTruckSnapshotAt(new Date(snap.savedAt))
  },[token])

  // 🔴 THE READ HALF. Only ever called when a live fetch produced no menu, and it REFUSES to
  // overwrite a menu already on screen: a poll failing mid-service must not swap a live menu for a
  // cached one. Silent no-op when there is no snapshot or it is past 24h — the panel is then exactly as
  // it is today, with nothing to compose from, which is the honest state.
  const hydrateMenuFromSnapshot=useCallback(async(truckId:string,eventId:string|null)=>{
    if(truckMenuRef.current) return
    const snap=await loadMenuSnapshot(truckId,eventId)
    if(!snap) return
    applyMenu(snap.menu)
    setMenuSnapshotAt(new Date(snap.savedAt))
  },[applyMenu])

  const fetchMenu=useCallback((truckId:string,currentPin:string)=>{
    // Scope deals/pause/ordering to the SELECTED event (cross-event fix) so the panel shows
    // THIS event's deals + pause, never the server's "live event" auto-detect. dashboard=1
    // bypasses the customer status-gate so the operator can load any event's menu.
    const evId=selectedEventRef.current?.id
    const evParam=evId?`&event_id=${evId}`:''
    fetch(`/api/menu/${truckId}?dashboard=1${evParam}&nocache=${Date.now()}`)
      .then(r=>r.ok?r.json():null)
      .then(d=>{
        if(d?.truck?.logo) setTruck(prev=>prev?{...prev,logo:d.truck.logo}:prev)
        if(d?.menu){
          applyMenu(d.menu)
          // A LIVE menu is on screen → the snapshot banner must go, and the snapshot is refreshed.
          setMenuSnapshotAt(null)
          void saveMenuSnapshot(truckId,evId??null,d.menu)
        } else {
          // 🔴 THE BACKEND ANSWERED BADLY OR NOT AT ALL. `r.ok?…:null` lands a 5xx here too, so this
          // covers the 1 September shape (a gateway answering) as well as a dead uplink.
          void hydrateMenuFromSnapshot(truckId,evId??null)
        }
      }).catch(()=>{ void hydrateMenuFromSnapshot(truckId,evId??null) })
  },[applyMenu,hydrateMenuFromSnapshot])

  const fetchStock=useCallback((currentPin:string,eventId?:string|null)=>{
    // Write into THIS event's slice (keyed by the id the call was made with), never a flat replace —
    // so a stale response from a previously-selected event can't pollute the current slice.
    const key=eventId??'__none__'
    staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({token,pin:currentPin,action:'get_stock',eventId:eventId??null})})
      .then(r=>r.json()).then(d=>{
        setItemStocksByEvent(prev=>({...prev,[key]:d.stocks??[]}))
        // Apply any in-flight category-available override on top of server state (guard against the
        // write-round-trip clobber); drop a guard once the server row has caught up to the desired value.
        const incoming=(d.categoryStocks??[]) as CategoryStock[]
        const pend=pendingWritesRef.current
        const kf=(cat:string)=>`catavail:${key}:${cat.toLowerCase()}`
        const seen=new Set<string>()
        const merged=incoming.map(cs=>{
          const pk=kf(cs.category); seen.add(pk); const g=pend[pk]
          return (g && (cs.available??true)!==g.v) ? {...cs,available:g.v as boolean} : cs
        })
        // Drop a guard once the server row has caught up to the desired value.
        for(const cs of incoming){const pk=kf(cs.category); const g=pend[pk]; if(g && (cs.available??true)===g.v) delete pend[pk]}
        // Re-add any pending category the (pre-write) refetch OMITTED entirely (no total/default/orders yet),
        // so a mid-write clobber can't drop the optimistic toggle. Reconciles once the row lands in `incoming`.
        for(const pk of Object.keys(pend)){ if(pk.startsWith(`catavail:${key}:`)&&!seen.has(pk)){ const g=pend[pk]; merged.push({category:g.meta as string,stock_count:null,default_stock:null,orders_count:0,available:g.v as boolean}) } }
        setCategoryStocksByEvent(prev=>({...prev,[key]:merged}))
        setFetchedStockKeys(prev=>prev.has(key)?prev:new Set(prev).add(key))
        setStockFetchFailed(false)
      }).catch(()=>{setStockFetchFailed(true)})
  },[token])

  const fetchAll=useCallback(async(currentPin=pin,forceSeed=false,supersede=false)=>{
    // ── R4 — IN-FLIGHT GUARD. DROPPED, NEVER QUEUED. ──────────────────────────────────────────────
    // A poll that fires while a read is outstanding is DISCARDED: queueing it would rebuild the very
    // backlog this exists to prevent, and the next tick is only 60s away.
    // 🔴 A `forceSeed` CALL SUPERSEDES INSTEAD OF BEING DROPPED, AND THE DISTINCTION IS LOAD-BEARING.
    // forceSeed is the EVENT SWITCH (and trucks-realtime / reconnect) — an operator changing what they
    // are looking at. Dropping it would leave the board on the previous event until the next poll, up
    // to 60s, on a live service. So it aborts the outstanding read and takes its place: still exactly
    // one in flight, and the operator's own action is never the thing that gets discarded.
    // 🔴 AN OPERATOR ACTION'S OWN REFETCH IS NOT A POLL, AND MUST NOT BE DROPPED (18 September 2026).
    // THE BUG THIS CLOSES: `handleGateResult` ends every action with `await refetch()` — a plain
    // fetchAll. Cancel an order while the 60s poll happens to be outstanding and that refetch hit the
    // guard below and RETURNED. `orders` never changed, so `offlineCapacity` never changed, so the Add
    // Order panel's snapshot key never moved and it never asked for a fresh /api/slots read: the time
    // list kept showing the cancelled order's pizzas until the next poll (up to 60s) or a page reload.
    // Intermittent exactly as reported, because it depends on whether a read was in flight.
    // `supersede` is the same ruled exception `forceSeed` already carries — the operator's own action
    // takes the outstanding read's place — WITHOUT forceSeed's config re-seed, which would undo
    // operator-edited settings. Still exactly one read in flight; only the POLL is ever discarded.
    const decision=decideRead(inFlightRef.current,{forceSeed,supersede})
    if(decision==='drop') return
    if(decision==='supersede'&&inFlightRef.current){
      // 🔴 MARK IT BEFORE ABORTING IT. This flag is the ONLY way the aborted read can tell our own
      // deliberate replacement from the READ_TIMEOUT_MS abort — both reject the same signal with the
      // same DOMException. Without it, every superseded read raised "Can't reach the server".
      inFlightRef.current.superseded=true
      inFlightRef.current.controller.abort()
    }
    const ctrl=new AbortController(); const slot:ReadSlot={controller:ctrl,superseded:false}; inFlightRef.current=slot
    // R5 — AbortController + setTimeout rather than AbortSignal.timeout(), because this ONE signal must
    // carry both the deadline and the supersede above. Same pattern as lib/native/reachability.ts.
    const timeoutId=setTimeout(()=>ctrl.abort(),READ_TIMEOUT_MS)
    try {
      const p=new URLSearchParams({token}); if(currentPin) p.set('pin',currentPin)
      // Scope the read to the selected event (V6.4). Pass its date too so the
      // route resolves the right event even when it isn't today's first event.
      const sel=selectedEventRef.current
      if(sel){p.set('event_id',sel.id);p.set('date',sel.date)}
      const res=await staffFetch(`/api/dashboard?${p}`,{headers:await nativeAuthHeader(),signal:ctrl.signal}); const data=await res.json()
      // ── R2 — 🔴 THE ONE BRANCH OF FOUR THAT DID NOT CONSULT `authenticatedRef`. ─────────────────
      // The 429 branch below, the non-ok branch and the thrown-fetch catch ALL check it, and the
      // comment beside one of them states the intent: keep existing state, never blank a working board
      // on a transient failure. This branch did not implement it, and that is what blanked a live board
      // on 1 September.
      // 🔴 A 401 IS NOW AUTHORITATIVE (the route only sends one after a SUCCESSFUL read that found no
      // truck), so it stays TERMINAL for a session that has not authenticated — and, once authenticated,
      // it is still terminal because it means the token was rotated. Revocation therefore still works,
      // with an exposure of at most one poll interval. See docs/status-split-plan-report.md §4.
      // ⚠️ A 503 NEVER REACHES HERE — it falls to the non-ok branch below, which already keeps state.
      if(res.status===401){
        if(data.requiresPin){setRequiresPin(true);setLoading(false);return}
        setError('invalidAccessLink');setAuthenticated(false);authenticatedRef.current=false
        setLoading(false);return
      }
      // Any response at all means the server answered → we are not degraded. Cleared here rather than
      // on success only, so a 4xx that we handle gracefully also clears the banner.
      if(res.ok) setDegraded(null)
      // Initial-load 429 = transient rate-limit burst → back off + retry, NEVER the hard "Access denied"
      // lockout (operators are now exempt in proxy.ts; this is belt-and-braces for any first-paint edge on
      // a shared IP). Up to 5 tries (1s,2s,4s,8s,8s). Keeps the loading spinner; self-heals on recovery.
      if(res.status===429&&!authenticatedRef.current&&rl429RetriesRef.current<5){
        const backoff=Math.min(1000*2**rl429RetriesRef.current,8000); rl429RetriesRef.current++
        setLoading(true); setTimeout(()=>fetchAllRef.current(),backoff); return
      }
      // Transient failure after successful auth — keep existing state, never blank the dashboard
      if(!res.ok){
        if(authenticatedRef.current){console.warn('[fetchAll] dashboard fetch failed:',res.status,'— keeping existing state');setDegraded(prev=>nextDegraded(prev,classifyReadFailure({aborted:false,superseded:false,status:res.status}),new Date()))}
        // 🔴 A FIRST LOAD THAT FAILS IS NO LONGER FATAL. This used to `setError(...)`, which took the
        // full-page "Access denied" return — so a cold launch against a degraded backend never reached
        // the board, let alone the Add-order panel, no matter what was cached on the device.
        // A 401 is handled ABOVE and still sets `error`: that one is a real verdict on the credential.
        // Everything else is "we could not load", which is a different fact and gets a different screen.
        else await enterBoardUnavailable(`HTTP ${res.status}`)
        setLoading(false);return}
      // ── CONFIG vs LIVE SPLIT (the flip-back CLASS fix) ──────────────────────────────────────────────
      // seedConfig runs on NAV/AUTH (first load, event-switch, trucks-change, reconnect) — NEVER on the 60s
      // poll or a realtime ORDER event. Config = operator-edited settings; re-seeding them from the order
      // poll clobbers an in-flight optimistic edit (3× bug: offline-protection, category-available,
      // sound_config). Trucks-realtime (fires AFTER the operator's own commit) + event-switch cover genuine
      // config changes. The LIVE block below runs on EVERY fetch.
      const seedConfig = forceSeed || !configSeededRef.current
      // EVENT-SWITCH GATE: this event's data just loaded (network or SW cache) → mark it switchable offline.
      {const loadedId=selectedEventRef.current?.id; if(loadedId)setLoadedEventIds(p=>p.has(loadedId)?p:new Set(p).add(loadedId))}
      if(seedConfig){
        // ── CONFIG — operator-edited; seeded on nav only. ⚠️ Everything here is CONFIG by default; adding a
        //    LIVE field to this block would STOP it polling. Live state goes in the block below. ──
        setTruck(data.truck)
        // The config half of a cold, degraded launch. Written on every successful load so its age is
        // normally minutes; read only when a first load fails (see the failure branches below).
        void saveTruckSnapshot(token,data.truck)
        setBoardUnavailable(false); setTruckSnapshotAt(null)
        // DEMO session block (/api/dashboard). Read HERE, in the config branch, not the live one below:
        // extraction_source never changes, and email/expires_at change at most once or twice in a session,
        // so re-reading them on every 60s poll would be waste. Config seeding runs on nav/auth/event-switch
        // only, which is exactly the cadence this data warrants. Absent key ⇒ not a demo ⇒ stays null.
        if(data.demo!==undefined)setDemoSession(data.demo)
        // keep_screen_on is now a PER-DEVICE localStorage pref (see the keepScreenOn useState) — NOT read
        // from the truck row. (The trucks.keep_screen_on column is dormant; it was never in the /api/dashboard
        // truck map anyway, so this read always resolved to the default — the bug this fix removes.)
        setAutoAccept(data.truck?.auto_accept || false)
        setShowCookingStep(data.vanShowCookingStep??false)
        // Capacity card + order-ready: van/event-scoped config. applyPending guards them so a reseed that
        // fires DURING the operator's own optimistic edit (before the write commits) can't clobber it.
        if(data.kitchenCapacity !== undefined) setKitchenCapacity(applyPending('kitchenCapacity',data.kitchenCapacity))
        if(data.capacityWindowMins !== undefined) setCapacityWindowMins(applyPending('capacityWindowMins',data.capacityWindowMins ?? 5))
        if(data.truckIntervalMins !== undefined) setTruckIntervalMins(data.truckIntervalMins ?? 5)
      if(data.eventIntervals !== undefined) setEventIntervals(data.eventIntervals ?? {})
      // Absent ⇒ available. A missing field must never disable a working setting.
      setEventIntervalsAvailable(data.eventIntervalsAvailable !== false)
      if(data.vanIntervals) setVanIntervalPair(data.vanIntervals)
        if(data.catConfigs !== undefined) setServerCatConfigs(data.catConfigs || {})                        // server catConfigs (has countsToCapacity)
        if(data.vanAutoPause !== undefined) setVanAutoPause(data.vanAutoPause)
      if(data.vanOfflineMode !== undefined) setVanOfflineMode(data.vanOfflineMode==='no_auto_accept'?'no_auto_accept':'pause')
      if(data.vanAutoRejectMins !== undefined) setVanAutoRejectMins(typeof data.vanAutoRejectMins==='number'?data.vanAutoRejectMins:null)
        if(data.vanOrderReadyDefault !== undefined) setVanOrderReadyDefault(data.vanOrderReadyDefault)
        /* ⚠️ `undefined` IS "THIS BUILD'S SERVER IS OLDER THAN THIS CLIENT" and leaves the control
         * absent, which is today's screen. `null` is the real answer "this event has no type". */
        if(data.eventType !== undefined) setEventType(data.eventType??null)
        if(data.eventOwnSettings !== undefined) setEventOwnSettings(data.eventOwnSettings??null)
        setEffectiveOrderReady(applyPending('effectiveOrderReady',data.effectiveOrderReady??false))
        // Buzzers — CONFIG, so they sit inside the seed gate with the rest of the van/event settings.
        // applyPending guards the prompt for the same reason effectiveOrderReady is guarded: a reseed
        // fired by the operator's own write must not clobber the value that write is still committing.
        if(data.vanBuzzerCount !== undefined) setVanBuzzerCount(data.vanBuzzerCount??null)
        if(data.vanTakesCash !== undefined) setVanTakesCash(data.vanTakesCash??null)
        setEffectiveBuzzerPrompt(applyPending('effectiveBuzzerPrompt',data.effectiveBuzzerPrompt??false))
        configSeededRef.current=true
      }
      // ── LIVE — merged on EVERY fetch (poll/realtime/nav). Changes WITHOUT the operator (new orders,
      //    server offline-auto-pause, other devices) → must keep polling. ⚠️ THIS is the explicit LIVE
      //    ALLOWLIST; adding a field puts it back in the clobber path. Dual-source live+optimistic fields
      //    (manual pause, extra-wait) go through applyPending so a mid-write poll can't clobber them. ──
      // ── BUZZER GUARD — applied AFTER mergeOrders, so it has the last word. ──────────────────────
      // Release first, against the RAW SERVER ROWS (not the merged result — that may still be carrying
      // the optimistic value, which would release every guard immediately). Then apply whatever is
      // still pending over the merge, so a poll that started before the write cannot revert a cell the
      // operator is looking at. See lib/buzzer.ts.
      const incomingOrders=data.orders||[]
      for(const k of echoedBuzzerKeys(incomingOrders,peekPendingBuzzer)) delete pendingWritesRef.current[`buzzer:${k}`]
      setOrders(prev=>applyPendingBuzzers(mergeOrders(prev,keepWalkOrders(incomingOrders)),peekPendingBuzzer))
      setSlots(data.slots)
      setPausedUntil(applyPending('pausedUntil',data.truck?.paused_until||null))              // manual truck pause (dual-source)
      setVanPausedUntil(applyPending('vanPausedUntil',data.vanPausedUntil??null))              // manual van pause (dual-source)
      setVanOnlinePausedUntil(data.vanOnlinePausedUntil??null)                                 // SERVER offline auto-pause (server-only → no guard)
      setLastOfflinePauseAt(data.lastOfflinePauseAt??null)
      setOfflinePauseEventId(data.offlinePauseEventId??null)
      setExtraWaitMins(applyPending('extraWaitMins',data.truck?.extra_wait_mins||0))           // operator extra-wait (dual-source)
      setExtraWaitStartedAt(applyPending('extraWaitStartedAt',data.truck?.extra_wait_started_at||null))
      if(data.productionSlotUnits !== undefined) setProductionSlotUnits(data.productionSlotUnits || {})   // frozen occupancy for the offline re-run
      if(data.reservations !== undefined) setServerReservations(Array.isArray(data.reservations)?data.reservations:[])   // P1 — same input the server projected with
      if(data.batchReservations !== undefined) setBatchReservationsOn(data.batchReservations===true)               // P3 — the switch
      if(data.capacityBreaches !== undefined) setCapacityBreaches(data.capacityBreaches || [])            // Piece 2 — over-capacity slots (reconnect flag)
      if(data.buzzerLosses !== undefined) setBuzzerLosses(data.buzzerLosses || [])                        // phase 2 — orders that lost a buzzer to conflict resolution
      if(data.payments !== undefined) setPayments(data.payments||{})
      // ⚠️ GUARDED SEPARATELY, exactly like every sibling above. A partial refresh that omits the field
      // must leave the previous value alone — clearing it would flip every held order back to reading
      // "collect at the hatch" for one poll.
      if(data.heldAuthorisations !== undefined) setHeldAuthorisations(new Set<string>(data.heldAuthorisations||[]))
      if(data.paymentFailures !== undefined) setPaymentFailures(new Set<string>(data.paymentFailures||[]))
      if(data.currentUserName !== undefined) setCurrentUserName(data.currentUserName)
      if(data.userRole !== undefined) setUserRole(data.userRole)
      if(data.activeVanName !== undefined) setActiveVanName(data.activeVanName)
      if(data.activeVanCount !== undefined) setActiveVanCount(data.activeVanCount)
      // Clear prep pills for orders no longer active (collected/cancelled)
      const activeOrderKeys=new Set((data.orders||[]).filter((o:Order)=>['pending','confirmed','modified'].includes(o.status)).map((o:Order)=>o.order_key))
      setStruckPrep(prev=>{const n=new Set<string>();prev.forEach(k=>{const orderKey=k.split(':')[0];if(activeOrderKeys.has(orderKey))n.add(k)});return n})
      setAuthenticated(true); authenticatedRef.current=true; rl429RetriesRef.current=0; setLastRefresh(new Date())
      if(data.truck?.id){fetchMenu(data.truck.id,currentPin);fetchStock(currentPin,selectedEventRef.current?.id??null)}
      try{
        const eventsRes=await staffFetch(`/api/events/manage?token=${token}&upcoming=true&counts=1`)
        // Never replace good event state with data from a failed response (429/500
        // returns valid JSON without .events, which would silently wipe events)
        if(!eventsRes.ok){
          console.warn('[fetchAll] events fetch failed:',eventsRes.status,'— keeping existing events')
        }else{
          const eventsData=await eventsRes.json()
          // The truck's date and clock (Phase 2B) — from THIS response, so the first load is right too.
          const loadTz=timeSettingsOr(data.truck?.time,'dashboard').timeZone
          const todayStr=getLocalDateInTz(loadTz)
          // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT is today's event until it ends (lib/event-window.ts): yesterday's
          // 20:00–00:30 is kept at 00:15 by isUpcomingOrRunning. Every other row: `event_date === today`, as before.
          const loadNowMins=getNowMinsInTz(loadTz)
          const fetched=(eventsData.events??[]).filter((e:TruckEvent)=>e.event_date===todayStr||(e.event_date<todayStr&&isUpcomingOrRunning(e,todayStr,loadNowMins)))
          setTodayEvents(fetched)
          setUpcomingEvents(eventsData.events??[])
          if(eventsData.order_counts&&typeof eventsData.order_counts==='object') setOrderCounts(eventsData.order_counts)
          // SUCCESS ONLY — inside the `eventsRes.ok` branch, never in the warn-and-keep branch above.
          setEventsLoaded(true)
          const currentTime=clockOfInstantInTz(new Date(),loadTz)
          // A running overnight event from yesterday (the only earlier-dated row in `fetched`) has started by definition.
          const stale=fetched.filter((e:TruckEvent)=>e.status==='confirmed'&&e.auto_open===true&&(e.event_date<todayStr||e.start_time<=currentTime))
          for(const ev of stale){
            await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'open',eventId:ev.id,payload:{}})})
          }
          if(stale.length>0) setTodayEvents(prev=>prev.map(e=>stale.some((s:TruckEvent)=>s.id===e.id)?{...e,status:'open' as const,opened_at:new Date().toISOString()}:e))
        }
      }catch{}
    } catch{
      // ── R5 — AN ABORT IS NOT A FAILURE **WHEN A RETRY FOLLOWS**, AND ONLY THEN. ─────────────────
      // The 60s poll is gated on `truck?.id`, so it runs ONLY after a first successful load. Therefore
      // a retry follows exactly when we are already authenticated — and before that, swallowing the
      // abort would leave the operator on a spinner for ever with nothing coming. So:
      //   authenticated → keep the board, say nothing, the poll retries in 60s;
      //   not yet authenticated → surface it, exactly as this line did before.
      // ⚠️ `ctrl.signal.aborted` is the test, NOT the thrown value: abort() rejects with a DOMException
      // whose shape we would otherwise have to trust.
      const failure=classifyReadFailure({aborted:ctrl.signal.aborted,superseded:slot.superseded})
      if(failure.kind==='superseded'){
        // 🔴 SILENT, AND THAT IS THE FIX. We aborted this read ourselves because a newer one is already
        // in flight. Nothing is stale, nothing is lost, and the operator has nothing to do about it.
        // Raising the degraded banner here is what made "Can't reach the server" flash on every Ready
        // press and every order placed — the realtime-triggered read was superseded by the action's own.
      } else if(ctrl.signal.aborted&&authenticatedRef.current){
        console.warn('[fetchAll] dashboard read timed out after',READ_TIMEOUT_MS,'ms — keeping existing state; the 60s poll retries')
        setDegraded(prev=>nextDegraded(prev,failure,new Date()))
      } else if(!authenticatedRef.current) await enterBoardUnavailable('no response')
      else setDegraded(prev=>nextDegraded(prev,failure,new Date()))
    } finally{
      clearTimeout(timeoutId)
      // Only clear if this call still owns the slot — a superseding call has already claimed it.
      if(inFlightRef.current===slot) inFlightRef.current=null
      // delivery-4: a superseded (or released) read leaves the loading gate to the read that replaced it — dropping it here
      // would render the board with no truck while that read is still in flight.
      if(!slot.superseded) setLoading(false)
    }
  },[token,pin,fetchMenu,fetchStock,applyPending,peekPendingBuzzer])

  // Ready-email-undo machinery (shared hook). onUndoRestore = the dashboard-specific revert: un-strike the
  // prep pills the Ready click struck (KDS, the later consumer, passes none). Placed after fetchAll so it
  // can pass it as `refetch`.
  const{scheduleReadyEmail,undoReady,scheduleOnItsWayEmail,cancelOnItsWayEmail}=useReadyEmailUndo({token,pin,showToast,refetch:fetchAll,onUndoRestore:(orderKey)=>{
    const ord=orders.find(o=>o.order_key===orderKey)
    if(ord)setStruckPrep(prev=>{const n=new Set(prev);ord.items.forEach(item=>{for(let u=0;u<item.quantity;u++)n.delete(`${orderKey}:${item.name}:${u}`)});return n})
  }})

  useEffect(()=>{fetchAll()},[fetchAll])

  // SINGLE offline source: subscribe to the reachability module (same signal as OfflineBanner/heartbeat).
  // Fires immediately with the current state; startReachability is idempotent (OfflineBanner may already
  // have started it). Drives isOffline for the settings-lock + the header chip.
  // NATIVE-ONLY: the offline UX (chip, settings-lock, event-switch gate, stock "saved on this device — will
  // sync" banner) is only TRUTHFUL on the native app, where the durable outbox exists. On web there's no
  // queue → "will sync" would be a false promise (a web offline change is NOT queued → lost), so DON'T
  // activate any of it. Native-gating the SOURCE keeps isOffline false on web (offline behaves as today);
  // every isOffline consumer inherits the gate from this single point.
  useEffect(()=>{if(!isNativeApp())return;startReachability();return onReachabilityChange(online=>setIsOffline(!online))},[])

  // COLD-LAUNCH cleanup: purge the SW read-cache for ENDED events (past date). Cache-only, online-only,
  // never the outbox. Runs once on mount; a failure is a silent no-op (helper is fully guarded).
  // Once, as soon as the truck (and so its zone) is known — "past" is a date on the truck's clock.
  const prunedRef=useRef(false)
  useEffect(()=>{if(!truck||prunedRef.current)return;prunedRef.current=true;void pruneStaleEventCache(timeSettingsOr(truck.time,'dashboard').timeZone)},[truck])

  // LOCAL offline/paused notification (iPad-only, reachability-driven, debounced, Settings-gated). Message
  // depends on whether auto-pause is on (effectiveOfflineProtection = event override ?? van default).
  useOfflineAlert(effectiveOfflineProtection)

  useEffect(()=>{
    // events-overlap-2: a selection naming an UNAPPROVED event (stale, or un-approved since) counts as no selection.
    const selectedUnapproved=!!selectedEventId&&upcomingEvents.some(e=>e.id===selectedEventId&&e.status==='unconfirmed')
    if((selectedEventId&&!selectedUnapproved)||!upcomingEvents.length) return
    console.log('[auto-select] running, upcomingEvents:', upcomingEvents.length)
    // ── PRIORITY 0 — THE ?event= URL PARAM (V9.6) ─────────────────────────────────────────────────
    // WHY THIS EXISTS: selectedEventId was plain useState(null) with no persistence, so a reload threw
    // the selection away and priority 1 below grabbed today's OPEN event. An operator who selected
    // tomorrow's event, changed a per-event setting (cash, paid step, order-ready, offline protection)
    // and reloaded landed back on the live event — where that event's override reads NULL and inherits
    // the truck default. The write was CORRECT and INVISIBLE, which is far worse than a failed write.
    //
    // 🔴 OWNERSHIP IS VALIDATED BY MEMBERSHIP, NOT BY TRUST. upcomingEvents comes from
    // /api/events/manage?token=… which is `.eq('truck_id', truck.id)` server-side, so a param naming
    // ANOTHER TRUCK'S event simply is not in this list and is ignored. Never look the id up directly.
    // The same membership test also drops a DELETED event, a CANCELLED one (the route filters
    // `.neq('status','cancelled')`) and a PAST one (`upcoming=true` ⇒ `event_date >= today`). All four
    // fall through to the priority chain below, which is exactly the no-param behaviour.
    //
    // ONE-SHOT: consumed on the first resolution attempt whether or not it matched, so a later
    // replaceState (the sync effect below) can never feed back in and re-hijack the operator's choice.
    const fromUrl=urlEventParamRef.current
    if(fromUrl){
      urlEventParamRef.current=null
      // events-overlap-2: a link to an UNAPPROVED event is not followed — it falls through to the approved-only default.
      const owned=upcomingEvents.find(e=>e.id===fromUrl&&e.status!=='unconfirmed')
      if(owned){console.log('[auto-select] priority 0 url param:',owned.id);setSelectedEventId(owned.id);return}
      console.warn('[auto-select] ?event= names an event not belonging to this truck (or deleted/past/cancelled) — ignoring:',fromUrl)
    }
    // ── 🔴 events-overlap-2: PRIORITIES 1–3 WERE BY TIME ONLY, AND THAT IS HOW 13 NOVEMBER HAPPENED ───────────────────
    // They picked "the event in progress / next today / next" with `find` over the list, whatever its status — so an
    // unapproved scraped copy at the same times could be the default (docs/events-overlap-1-report.md §3b). Now ONE rule,
    // lib/event-default.ts: a STARTED event that has not ended, else an APPROVED one current or next by time, else
    // NOTHING — and nothing at all when today's only events are unapproved (the bar then says "Approve an event to take
    // orders"). An unconfirmed event is never auto-selected; it is chosen only by approving it.
    const pick=pickDashboardDefaultEvent(upcomingEvents,dashTz)
    if(pick){console.log('[auto-select] approved default:',pick.id,pick.status);setSelectedEventId(pick.id)}
    else if(selectedUnapproved) setSelectedEventId(null)
  },[upcomingEvents,selectedEventId,dashTz])
  // ── KEEP ?event= AND ?tab= IN STEP WITH THE VIEW (V9.6) ─────────────────────────────────────────
  // 🔴 ONE EFFECT WRITES BOTH PARAMS. Do NOT add a second replaceState effect for a future param.
  // Two effects each doing `new URL(window.location.href)` → mutate → replaceState in the same commit
  // only work because React flushes effects in declaration order, so the second happens to read the URL
  // the first just wrote. Reorder them, or add a third, and one write silently clobbers another.
  // Keyed on [selectedEventId, activeTab]; a third param joins this effect and this dependency array.
  // ⚠️ replaceState, NOT router.push/replace. Two reasons, both load-bearing:
  //   • REPLACE, NOT PUSH — an operator comparing two events would otherwise stack a history entry per
  //     switch, and the back button would walk them backwards through every selection instead of
  //     leaving the dashboard.
  //   • history.replaceState, NOT router.replace — this is a pure URL rewrite with no Next navigation,
  //     so it triggers no re-render and no refetch. router.replace would re-run the route for a change
  //     that is purely cosmetic to the address bar.
  // The initial param was captured into a REF at mount, so this write cannot feed back into selection.
  // Clearing the selection (e.g. cancelling an event) DROPS the param rather than leaving a stale id in
  // a URL the operator might bookmark or send to someone.
  useEffect(()=>{
    // demo-kitchen-3: never in the walkthrough — its address is /try/<slug> and stays that.
    if(typeof window==='undefined'||inWalk)return
    const url=new URL(window.location.href)
    const before=url.search
    if(selectedEventId) url.searchParams.set('event',selectedEventId)
    else url.searchParams.delete('event')
    // 'orders' is the default, so it is written as the ABSENCE of the param — a bare dashboard URL keeps
    // meaning "the default view", and today's links are unchanged.
    if(activeTab!=='orders') url.searchParams.set('tab',activeTab)
    else url.searchParams.delete('tab')
    if(url.search===before)return   // nothing moved — do not touch history
    window.history.replaceState(null,'',url.toString())
  },[selectedEventId,activeTab,inWalk])
  useEffect(()=>{
    // Event-scoped offline-override read (anon SELECT is permitted; only the WRITE was RLS-blocked —
    // that now goes through the service-role action). Keyed on selectedEventId ONLY (was also
    // [upcomingEvents]) so a routine events poll no longer re-reads and CLOBBERS a just-set optimistic
    // toggle value mid-change. Query by id directly (not via upcomingEvents.find) so it doesn't need
    // that list. cancelled guard drops a stale in-flight read after a fast event switch.
    if(!selectedEventId){setEventOfflineOverride(null);setEventOfflineModeOverride(null);setEventOrderReadyOverride(null);return}
    let cancelled=false
    supabaseBrowser.from('truck_events').select('offline_protection_override, offline_protection_mode_override, offline_auto_reject_mins_override, order_ready_override').eq('id',selectedEventId).single()
      .then(({data})=>{if(!cancelled){setEventOfflineOverride(data?.offline_protection_override??null);const mo=(data as {offline_protection_mode_override?:string|null}|null)?.offline_protection_mode_override;setEventOfflineModeOverride(mo==='no_auto_accept'||mo==='pause'?mo:null);const ar=(data as {offline_auto_reject_mins_override?:number|null}|null)?.offline_auto_reject_mins_override;setEventAutoRejectOverride(typeof ar==='number'?ar:null);setEventOrderReadyOverride((data as any)?.order_ready_override??null)}})
    return()=>{cancelled=true}
  },[selectedEventId])
  useEffect(()=>{fetchAllRef.current=()=>fetchAll();reseedRef.current=()=>fetchAll(pin,true)},[fetchAll,pin])
  // SINGLE source for the event the Menu & Stock counts AND the order-scoping ref
  // resolve to: the explicitly-selected event, else today's open/confirmed/first.
  // EVERY stock/order fetcher reads this one value — the ref for non-reactive callers
  // (fetchAll, submitPin, realtime, poll), stockEventId for the reactive effect — so
  // they can't drift apart and blank the counts (Fix A-finish).
  const stockEvent:TruckEvent|null=selectedOrDefaultEvent
  const stockEventId=stockEvent?.id??null
  // Current event's stock slice, derived from the per-event maps. Same names as before so every
  // downstream read (itemStocks.find / categoryStocks.find) + the draft inputs are unchanged.
  const stockKey=stockEventId??'__none__'
  const itemStocks=itemStocksByEvent[stockKey]??[]
  const categoryStocks=categoryStocksByEvent[stockKey]??[]
  const stockLoading=!fetchedStockKeys.has(stockKey) // unseen key → skeleton (not empty rows)
  // 🔴 WHAT THE ADD-ORDER PANEL IS ALLOWED TO CLAIM ABOUT ITS STOCK NUMBERS.
  //   'unknown' — this event's stock has NEVER loaded on this device (a cold launch with the backend
  //               unreachable). The badges render nothing and the + is never disabled, so without a
  //               label the operator cannot tell "no limit set" from "we have no idea".
  //   'stale'   — we have numbers, but the last fetch failed or the board is degraded, so they are
  //               frozen at whatever they were. They do NOT tick down as offline orders are taken.
  //   'live'    — fetched successfully and nothing is degraded.
  // ⚠️ DERIVED, NOT STORED, so it cannot go stale itself.
  const stockStatus:'live'|'stale'|'unknown'=
    stockLoading?'unknown':(stockFetchFailed||degradedSince)?'stale':'live'
  // Keep the scoping ref current (cheap — no fetch, runs on every event-list poll).
  useEffect(()=>{
    selectedEventRef.current=stockEvent?{id:stockEvent.id,date:stockEvent.event_date}:null
  },[stockEvent])
  // Refetch when the SELECTED event changes — RESEED (event-switch = navigation; van-scoped config like
  // kitchen capacity / catConfigs / order-ready can differ per event's van, so config must re-resolve).
  useEffect(()=>{
    if(authenticatedRef.current) reseedRef.current()
  },[selectedEventId])
  useEffect(()=>{
    // Native app sends its Bearer so /api/auth/me resolves is_admin (+ identity) without a cookie → the
    // Admin link appears in-app. Web: nativeAuthHeader() returns {} → cookie path unchanged.
    nativeAuthHeader().then(h=>fetch('/api/auth/me',{headers:h})).then(r=>r.json()).then(d=>{if(d.email)setCurrentUserEmail(d.email);if(d.first_name)setCurrentUserFirstName(d.first_name);if(d.is_admin)setIsAdmin(true)}).catch(()=>null)
  },[])
  useEffect(()=>{
    if(!truck?.id)return
    const ordersChannel=supabaseBrowser
      .channel(`orders:${truck.id}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'orders',filter:`truck_id=eq.${truck.id}`},
        ()=>fetchAllRef.current())
      .subscribe()
    const truckChannel=supabaseBrowser
      .channel(`truck:${truck.id}`)
      // trucks UPDATE = a CONFIG change (this operator's own committed write, or another device) → RESEED
      // config. Fires AFTER the DB commit, so it reads the new value (matches an optimistic edit → no
      // clobber) and is the channel by which cross-device settings changes propagate.
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:'trucks',filter:`id=eq.${truck.id}`},
        ()=>reseedRef.current())
      .subscribe()
    // ── 🔴 THERE IS NO truck_vans SUBSCRIPTION HERE, AND THERE MUST NOT BE. READ THIS FIRST. ────────
    // IF YOU ARE HERE BECAUSE VAN PAUSE FEELS SLOW ON A SECOND DEVICE: that is expected. Cross-device
    // van pause propagates on the 60s poll below (fallbackInterval), and that is ACCEPTED, not a gap.
    // Adding `truck_vans` to the Supabase realtime publication would fix the latency and break the app.
    //
    // WHY PUBLISHING truck_vans IS NOT AN OPTION:
    //   • `last_heartbeat_at` lives on truck_vans, and /api/heartbeat UPDATEs it EVERY 15 SECONDS PER
    //     DEVICE (kds/page.tsx setInterval(sendHeartbeat, 15000)).
    //   • postgres_changes filters by ROW, not by COLUMN — `filter: truck_id=eq.X` cannot say "watch
    //     paused_until but ignore last_heartbeat_at". There is no column-level subscription.
    //   • So publishing it would make every heartbeat, from every van, fire a full /api/dashboard
    //     refetch on EVERY connected dashboard — a self-sustaining storm scaling with devices × vans.
    //   This is the same "wrong ratio" argument that declined a truck_events subscription (see the
    //   propagation ruling above savePaidStepOverride), an order of magnitude worse: 15 seconds versus
    //   a setting changed once a service.
    //
    // A subscription DID exist here until 30 July 2026. It had NEVER FIRED — truck_vans is not in the
    // realtime publication (live query: only `orders` and `trucks` are) — and its stated main case had
    // silently moved out from under it: the offline auto-pause now writes truck_events.online_paused_until,
    // NOT truck_vans (see the header of app/api/heartbeat/route.ts). It was dead twice over.
    //
    // WHAT ALREADY COVERS VAN PAUSE — nothing was lost by removing it:
    //   • the 60s poll below calls the SAME handler the subscription did (fetchAllRef.current());
    //   • vanPausedUntil / vanOnlinePausedUntil are set in fetchAll's LIVE block, OUTSIDE the seed gate,
    //     so every poll refreshes them;
    //   • the device that pauses is instant already (markPending('vanPausedUntil') + setVanPausedUntil);
    //   • offlinePausedDisplay makes a device's own reconnect instant regardless of DB state.
    //
    // ⚠️ IF INSTANT CROSS-DEVICE PROPAGATION IS EVER GENUINELY WANTED, the prerequisite is moving
    // `last_heartbeat_at` OFF truck_vans (its own table, or a column on something not watched) — NOT
    // publishing this one. Do that first, or not at all.
    const fallbackInterval=setInterval(()=>fetchAllRef.current(),60000)
    // ── 🔴 FOREGROUND REFRESH. The 60s interval above is SUSPENDED while the app is backgrounded, so
    // without this an operator picking the tablet up waits up to a full minute for the board to move —
    // every time, outage or not. Same shape as lib/native/useHeartbeat.ts:73-76, which exists for exactly
    // this reason ("a suspended interval leaves the van stale, so re-ping on resume"). No-op on web.
    // ⚠️ IT CANNOT AMPLIFY. fetchAll's in-flight guard drops a call that arrives while a read is
    // outstanding (forceSeed defaults to false), so a resume landing mid-poll is discarded, not queued.
    // ⚠️ AND IT CANNOT BLANK. A resume that fails takes fetchAll's own failure paths: authenticated →
    // keep the board + the degraded bar; never-authenticated → the cached-board path. Never an error
    // screen, and one attempt only — the 60s interval remains the sole repeat.
    const offResume=onAppResume(()=>{void fetchAllRef.current()})
    return()=>{
      supabaseBrowser.removeChannel(ordersChannel)
      supabaseBrowser.removeChannel(truckChannel)
      clearInterval(fallbackInterval)
      offResume()
    }
  },[truck?.id])
  // ── 🔴 SEED THE QUEUED LIST FROM THE DURABLE OUTBOX, ON MOUNT ──────────────────────────────
  // `deviceQueuedOrders` was populated ONLY by onOrderPlaced (the AddOrderPanel callback below), so it
  // lived and died with the JS context. The OUTBOX is durable (Capacitor Preferences), so after a
  // force-quit the ops still existed and still replayed — but this list came back EMPTY, and
  // buildOfflineOccupancy then folded nothing.
  // 🔴 THE CONSEQUENCE WAS THE WRONG DIRECTION: capacity OVERSTATED what the oven could produce, so
  // the operator was invited to take orders it could not make. A force-quit is an everyday event, and
  // this happens whether or not the device is offline.
  //
  // DEDUPLICATION, ON `order_key`, AT FOUR LAYERS — an op folded twice UNDERSTATES capacity, which is
  // the opposite failure and just as bad:
  //   1. here — anything already in `prev` (onOrderPlaced may have added it in this same session);
  //   2. buildOfflineOccupancy itself (lib/slot-capacity.ts:40-41) drops any queued order whose
  //      order_key is already in serverOrders — the one that matters, and it predates this change;
  //   3. the prune effect immediately below removes synced twins from this list entirely;
  //   4. `pendingQueued` (the board's display list) filters on the same syncedKeys.
  //
  // ⚠️ `kind === 'create'` ONLY. A status/stock/buzzer op is not an order and folding one would invent
  // oven load that never existed.
  // ⚠️ AND NOT `state === 'conflict'`. A dead-lettered op will never become a server order, so folding
  // it would hold capacity against an order that is never made. (If it conflicted BECAUSE the order
  // already exists, layer 2 drops it anyway.)
  // 🔴 NATIVE ONLY — web has no outbox, so listOps() is meaningless there.
  useEffect(()=>{
    if(!isNativeApp())return
    let cancelled=false
    void(async()=>{
      try{
        const ops=await listOps()
        if(cancelled||ops.length===0)return
        const seeded=ops
          .filter(op=>op.kind==='create'&&op.state!=='conflict')
          .map(op=>{
            // The queued body is the authoritative copy of what was sent — the same object
            // AddOrderPanel built its optimistic card from, so the two cannot diverge.
            const m=((op.body as Record<string,unknown>)?.manualOrder??{}) as Record<string,any>
            return{
              id:op.provisional_id||'',order_key:op.order_key,
              customer_name:m.customerName||WALK_UP_NAME,customer_phone:m.customerPhone??null,customer_email:m.customerEmail??null,
              slot:m.slot??null,event_date:m.event_date??null,event_id:m.event_id??null,
              van_id:null,status:'confirmed',items:m.items??[],deals:m.deals??null,
              subtotal:m.subtotal??0,total:m.total??0,notes:m.notes??null,
              order_type:'collection',payment_status:m.paymentTaken?'paid':'unpaid',
              created_at:new Date(op.client_ts||Date.now()).toISOString(),
            } as unknown as Order
          })
        if(cancelled||seeded.length===0)return
        setDeviceQueuedOrders(prev=>{
          const have=new Set(prev.map(o=>o.order_key))
          const add=seeded.filter(o=>!have.has(o.order_key))
          return add.length?[...add,...prev]:prev
        })
      }catch(e){console.warn('[queued] could not seed from the outbox — capacity folds server orders only',e)}
    })()
    return()=>{cancelled=true}
  },[])

  // Reconcile the optimistic device-queued list: once an offline-created order's synced twin lands in
  // `orders` (matched on order_key), prune it from deviceQueuedOrders. Keeps state tidy (the render-time
  // dedup handles the same-tick display). Returns the same ref when nothing changed → no re-render loop.
  useEffect(()=>{
    const keys=new Set(orders.map(o=>o.order_key))
    setDeviceQueuedOrders(prev=>{const next=prev.filter(o=>!keys.has(o.order_key));return next.length===prev.length?prev:next})
  },[orders])
  useEffect(()=>{
    const truckId=truck?.id
    if(!truckId)return
    console.log('[VansFetch] truckId:',truckId)
    // ⚠️ `.then` CHAIN INSIDE A SYNCHRONOUS useEffect — the header is a promise, so it is resolved by
    // chaining rather than by `await` (an effect callback cannot be async without changing its cleanup
    // contract). Same header, same request; only the sequencing differs from the other three sites.
    nativeAuthHeader()
      .then(h=>staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json',...h},body:JSON.stringify({token,action:'get_vans'})}))
      .then(r=>r.json()).then(d=>{
        console.log('[VansFetch] result:',d.vans)
        setVans(d.vans||[])
      }).catch(err=>console.error('[VansFetch] error:',err))
  },[truck?.id])
  useEffect(()=>{const id=setInterval(()=>setWaitTick(t=>t+1),30000);return()=>clearInterval(id)},[]);
  // Fire the popup when the durable marker is NEWER than this device's ack for that event. ALWAYS
  // shows (no per-device suppression pref — an operator must never miss that their orders were paused
  // while away); the per-event ack (hg_offline_pause_ack_*) still prevents re-firing for the same event.
  // ── 🔴 TWO GATES ADDED: PROTECTION MUST BE ON, AND THE PAUSE MUST BE RECENT ─────────────────────
  // 🔴 GATE 1 — A DISABLED FEATURE MUST NOT ANNOUNCE THAT IT ACTED. `set_offline_protection(false)`
  // clears `online_paused_until` and DELIBERATELY LEAVES `last_offline_pause_at`, so the marker outlives
  // the switch; without this gate a fresh device replayed "Offline protection kept you covered" for a
  // feature that is off. Resolved through `effectiveOfflineProtection` — the monitor's own order, one
  // expression on this surface.
  // 🔴 GATE 2 — A WINDOW, BECAUSE ANY NON-NULL MARKER USED TO FIRE HOWEVER OLD. 24 hours: an operator
  // who shut the laptop at 22:00 and opens it at 09:00 (11h) still learns their ordering was paused,
  // and so does one who opens the next morning before service; a marker from the previous week, or from
  // an event that has since been re-run, never surfaces. The pause itself lasts 2h, so 24h is already
  // twelve times the thing it reports on — anything longer is describing a state the truck has left.
  // ⚠️ SUPPRESSING IT WHEN IT SHOULD FIRE IS WORSE THAN SHOWING IT WHEN IT SHOULD NOT, so both gates are
  // deliberately narrow: they remove the OFF case and the ANCIENT case and nothing else. Protection on
  // plus a pause inside the day still shows, on every device that has not acked it.
  // ⚠️ THE PER-DEVICE ACK IS UNCHANGED — see the report: making it per-operator needs a column or an API
  // change, and neither was built.
  useEffect(()=>{
    if(typeof window==='undefined') return
    if(!offlinePauseEventId||!lastOfflinePauseAt) return
    if(!effectiveOfflineProtection) return
    const markerMs=new Date(lastOfflinePauseAt).getTime()
    if(!Number.isFinite(markerMs)||Date.now()-markerMs>OFFLINE_NOTICE_MAX_AGE_MS) return
    const ack=localStorage.getItem(`hg_offline_pause_ack_${offlinePauseEventId}`)
    if(!ack||markerMs>new Date(ack).getTime()) setShowOfflinePausedNotice(true)
  },[lastOfflinePauseAt,offlinePauseEventId,effectiveOfflineProtection])
  // The block's mirror of the effect above: same key, same newer-marker-wins rule, opposite sense.
  // Re-runs when the marker changes, so a NEW pause (new `last_offline_pause_at`) clears the ack and the
  // block reappears without anything having to reset state by hand.
  useEffect(()=>{
    if(typeof window==='undefined') return
    if(!offlinePauseEventId||!lastOfflinePauseAt){setOfflinePauseAcked(false);return}
    const markerMs=new Date(lastOfflinePauseAt).getTime()
    if(!Number.isFinite(markerMs)){setOfflinePauseAcked(false);return}
    const ack=localStorage.getItem(`hg_offline_pause_ack_${offlinePauseEventId}`)
    setOfflinePauseAcked(!!ack&&markerMs<=new Date(ack).getTime())
  },[lastOfflinePauseAt,offlinePauseEventId])
  useEffect(()=>{
    // Track the device's connectivity reactively so the UI re-renders on reconnect (offline-pause
    // suppression) and the heartbeat effect re-fires immediately (its dep below).
    // Package 6: addNetworkListener uses the native Capacitor Network plugin INSIDE the iOS shell (more
    // reliable transitions than navigator.onLine) and falls back to the SAME window online/offline events
    // on web — so this is a strict upgrade that is a no-op behaviour change for browser users. Mirrors the
    // KDS wiring (kds/page.tsx:196-197).
    if(typeof window==='undefined')return
    return addNetworkListener(s=>setDeviceOnline(s==='online'))
  },[])
  // ── HEARTBEAT — ONE SHARED EMITTER (lib/native/useHeartbeat) ──────────────────────────────────────
  // 🔴 EXTRACTED, NOT REWRITTEN. The 15s interval gated on `activeEventLive`, the `navigator.onLine`
  // skip, the immediate ping on the confirmed→open flip, the `deviceOnline` dep and the native
  // foreground re-ping were ALL this surface's, and all moved verbatim. This page's behaviour is
  // unchanged in every branch; the KDS now runs the same code instead of a copy that lacked the last
  // two. ⚠️ `earlyPing` is NOT passed here — this surface never had one and does not need one: its
  // interval is already running before any navigation away.
  useHeartbeat({ token, vanId, activeEventLive, deviceOnline })
  // Sound pref: install the audio-unlock (prime the shared AudioContext on first user gesture) +
  // restore the per-device localStorage pref on mount; persist on change. Per-token so two trucks on
  // one device don't collide. Default ON when no stored pref.
  useEffect(()=>{installAudioUnlock();if(typeof window!=='undefined'){const s=localStorage.getItem(`hg_sound_${token}`);if(s!==null)setSoundEnabled(s==='on')}},[token])
  useEffect(()=>{if(typeof window!=='undefined')localStorage.setItem(`hg_sound_${token}`,soundEnabled?'on':'off')},[soundEnabled,token])
  useEffect(()=>{
    if(!authenticated)return
    // Native acquires now; web can't (Safari denies a request outside a user activation) so this only sets
    // intent + reflects state — the KeepAwakePrompt BUTTON (a real click) acquires the web lock.
    //
    // 🔴 THE OLD NO-CLEANUP NOTE HERE WAS RIGHT ABOUT WHAT TO DO AND WRONG ABOUT WHY (corrected 5 Aug 2026).
    // Its reasoning was Android's: FLAG_KEEP_SCREEN_ON is a WINDOW flag that dies with its Window, so
    // "there is no OS path where a missing release strands the screen on." On iOS the plugin sets
    // UIApplication.shared.isIdleTimerDisabled — PROCESS-WIDE, surviving backgrounding, teardown and route
    // changes, cleared only by an explicit false. So a release path IS required, and its absence is why an
    // operator's screen stayed on with the setting off.
    // ✅ But the conclusion — do not release here — stands, for a different reason: releasing on unmount
    // treats a mid-service navigation as an exit. The release belongs to INTENT (setting off, backgrounding),
    // handled in lib/native/keepAwake.ts at module level so it works on every route. Not to lifecycle.
    prepareKeepAwake(keepScreenOn)
  },[authenticated,keepScreenOn])
  // 🚫 NO UNMOUNT RELEASE. One was added on 5 August 2026 and WITHDRAWN the same day — see the KDS copy of
  // this note and docs/keepawake-report.md. Releasing on unmount treats a mid-service navigation as an exit:
  // it left /manage holding no lock at all (that route has no keep-awake code and needs none), and on WEB
  // the re-acquire is a no-op without a user gesture, so every route change silently ended keep-awake until
  // the operator tapped the prompt. ✅ Persistence across client-side routes is the 2026-07-28 decision and
  // it was right. The release path lives on INTENT — setting off, and backgrounding — not on lifecycle.
  useEffect(()=>{
    // NEW-ORDER sound. Fires iff master (soundEnabled, per-device) && per-truck config.new_orders:
    //   'needs_confirming' → pending count rose (today's behaviour; misses auto-accepted orders)
    //   'all'              → a NEW order_key appeared (any status) → also dings auto-accepted 'confirmed'
    //                        orders — closes the gap where an auto-accept truck was silent on the dashboard
    //   'off'              → never
    // orders is event-scoped server-side. Fire only within the SAME event — an event SWITCH bringing in a
    // different set must not ping (soundEventRef guards it; on switch we just reset the baselines).
    const mode=soundCfg.new_orders
    const count=orders.filter(o=>o.status==='pending').length
    const ordersEventId=orders.find(o=>o.event_id)?.event_id??selectedEventId??null
    const sameEvent=ordersEventId===soundEventRef.current
    if(soundEnabled&&authenticated&&sameEvent&&mode!=='off'){
      const fire = mode==='all'
        ? orders.some(o=>o.order_key&&!prevOrderKeysRef.current.has(o.order_key))
        : count>prevPendingCount.current
      if(fire) playNewOrder()   // shared primed AudioContext (unlocked on first gesture)
    }
    soundEventRef.current=ordersEventId
    prevPendingCount.current=count
    prevOrderKeysRef.current=new Set(orders.map(o=>o.order_key))
  },[orders,authenticated,selectedEventId,soundEnabled,soundCfg])

  useEffect(()=>{setQrFullscreenDataUrl(null)},[truck?.logo,truck?.qr_code_style])

  // Open the Kitchen Display. NATIVE: soft-route to the in-app KDS (/dashboard/[token]/kds — dashboard_token
  // based, authenticates natively; van preserved via query) so it stays in the webview — window.open('_blank')
  // escapes to Safari / no-ops in WKWebView. WEB: unchanged — new tab (van's standalone /kds/[kds_token], or
  // the in-app KDS when the van has no kds_token).
  // 🔴 THE EVENT TRAVELS WITH THE HANDOFF, EXACTLY AS THE VAN ALREADY DOES. Without it the KDS
  // re-derived its own answer and the two screens could sit on different events — observed 15 August:
  // this dashboard on tomorrow's event while the KDS held today's finished one with unserved orders.
  // The KDS treats this as a SEED it applies once and then holds; it does not follow later changes here,
  // which is deliberate (see the seed note in kds/page.tsx). Nothing about how THIS page picks its event
  // is touched — `selectedEventId` is read, never written, by this function.
  // ⚠️ Both routes carry it. The web branch opens a NEW TAB, which has no other way to know.
  // 🔴 THE EVENT ID COMES FROM `activeEvent`, NOT FROM `selectedEventId`, AND THAT IS THE SAME OBJECT
  // handleOpenKDS BELOW TAKES THE VAN FROM. `activeEvent` IS the resolution (`= resolvedEvent =
  // selectedOrDefaultEvent`), so when a selection exists the two are identical, and when one has not
  // committed yet this hands over the event the dashboard is ACTUALLY SHOWING rather than nothing at all.
  // ⚠️ A van derived from one event and an event id from another would be worse than asking every time —
  // the kitchen screen would open on event A scoped to event B's van. Deriving both from one value makes
  // that unrepresentable rather than merely unlikely.
  const openKDS=(van?:{id?:string;name?:string;kds_token?:string|null})=>{
    // ── 🔴 FIX 2 — V11.25 LAYER 1, APPLIED TO THE HANDOVER ITSELF ────────────────────────────────
    // The handover used to send `event_id` ALONE. /api/dashboard defaults `date` to TODAY and builds
    // todayEvents as `.eq('event_date', date)`, so an event on any other date is not in that set, is
    // silently ignored rather than rejected, and the route honestly serves a different (or null) event
    // — which the KDS's scope guard then reads as a mismatch. Handing a FUTURE event to the KDS
    // therefore broke it every time. This is the exact injector the V11.25 work identified; layer 1 was
    // applied to the KDS's own re-fetch and never to the path that seeds it.
    // 🔴 THE PAIR COMES FROM ONE RESOLVED OBJECT, IN ONE EXPRESSION, so the id and the date can never
    // describe different events — the invariant the original fix exists to hold (see the manual, and
    // `eventScopeRef` in the KDS, which states it for the re-fetch side).
    // ⚠️ `event_date` is nullable on TruckEvent. No date ⇒ send the id alone, exactly as before, rather
    // than a bare `date=` the route would read as an empty string and match no row.
    const scope=activeEvent?.id?{id:activeEvent.id,date:activeEvent.event_date??null}:null
    const ev=scope?[`event_id=${encodeURIComponent(scope.id)}`,...(scope.date?[`date=${encodeURIComponent(scope.date)}`]:[])].join('&'):''
    if(isNativeApp()){
      const parts=[
        van?.id?`van_id=${encodeURIComponent(van.id)}`:'',
        van?.id&&van.name?`van_name=${encodeURIComponent(van.name)}`:'',
        ev,
      ].filter(Boolean)
      router.push(`/dashboard/${token}/kds${parts.length?`?${parts.join('&')}`:''}`)
      return
    }
    // ⚠️ The van's STANDALONE /kds/[kds_token] surface is a different page and is left exactly as it
    // was — it has no dashboard behind it to hand anything over. Only the in-app KDS gains the seed.
    //
    // ── 🔴 A DEMO NEVER OPENS THE STANDALONE SCREEN, AND WITHOUT THIS IT ALWAYS DID ─────────────────
    // `provisionTruck` omits `kds_token` on purpose so the DB default mints one
    // (`encode(gen_random_bytes(24),'hex')`), so EVERY van has one — including a demo's "Van 1". A demo
    // truck has exactly one van, so `handleOpenKDS` takes the `vans.length === 1` branch and arrives here
    // with `van.kds_token` set: on the WEB, "Kitchen screen" opened `/kds/<kds_token>`.
    // 🔴 THAT PAGE HAS NO DEMO HANDLING AT ALL — app/kds/[kds_token]/page.tsx contains not one reference
    // to `isDemo`, `isDemoIdentifier`, `DemoModeBanner` or `DemoGetStarted` (searched; the file does use
    // `kds_token` nine times, so the search was looking in the right place). A prospect therefore got a
    // kitchen screen with no DEMO MODE strip, no signup CTA and no one-time intro — on desktop, which is
    // where most of them open the link. Native was already correct: the branch above always uses the
    // in-app KDS. This makes web agree with it.
    // ⚠️ SCOPE: nothing about `/kds/[kds_token]` changes. This only stops a DEMO being sent there.
    // ⚠️ PIZZERIA GUSTO IS UNAFFECTED BY CONSTRUCTION: with `isDemo === false`, `!isDemo` is `true`, so
    // `!isDemo && van?.kds_token` is the identical expression to `van?.kds_token` for every input — the
    // same branch is taken, with the same URL, on every call.
    window.open(!isDemo&&van?.kds_token?`/kds/${van.kds_token}`:`/dashboard/${token}/kds${ev?`?${ev}`:''}`,'_blank')
  }

  // ── 🔴 SKIP WHEN UNAMBIGUOUS, ASK WHEN NOT ──────────────────────────────────────────────────────
  // WHAT WAS WRONG: this keyed on `vans.length` ALONE, so a truck with two vans was asked which kitchen
  // screen to open EVERY time — even when the event on screen already named one. Device-observed: pick
  // Van1, go back to the dashboard, open the KDS again, get asked again. Nothing remembered anything
  // because nothing had to: the answer was already on the page and was not being read.
  // ⚠️ LIVE-VERIFIED that this changes NOTHING for either live truck — Pizzeria Gusto and Tikka Tonic
  // each have exactly one van, so both already took the first branch and never saw the picker.
  //
  // THE RULE, IN THE ORDER IT IS ASKED:
  //   1. no vans          -> open with none, exactly as before
  //   2. exactly one van  -> open with it, exactly as before
  //   3. the event names a van -> 🔴 NEW. Use it. An event bound to a van is not ambiguous, and this page
  //      already trusts `activeEvent.van_id` for the capacity writes and the van chip beside them
  //      (saveKitchenCapacity, saveCapacityWindow, and the "Total capacity" badge). Reading it here is
  //      consistency, not a new source of truth.
  //   4. several vans and the event names none -> ASK. That is the case the picker exists for.
  // 🔴 THE VAN AND THE EVENT COME FROM THE SAME `activeEvent`. See openKDS above.
  // ⚠️ The van must still be one of THIS truck's vans: `vans.find` is the membership test, so an event
  // carrying a stale or foreign van_id falls through to the picker rather than opening on a van that is
  // not in the list.
  const handleOpenKDS=()=>{
    if(vans.length===0){openKDS();return}
    if(vans.length===1){openKDS(vans[0]);return}
    const eventVan=activeEvent?.van_id?vans.find(v=>v.id===activeEvent.van_id):undefined
    if(eventVan){openKDS(eventVan);return}
    setShowKDSPicker(true)
  }

  // The ONE customer order URL — copy link, QR and the demo welcome popup all read this, so they can't
  // disagree about which host they point at. See customerUrlBase above for the demo/production split.
  // 🔴 REPOINTED AT `/o/<slug>` ON 29 August 2026. This dashboard ALSO generates a QR (handleShowQR →
  // generateQRWithLogo, the fullscreen code customers scan at the hatch), so it is a second scan
  // surface and must encode the same address the printed one does.
  // ⚠️ THE BASE IS PASSED IN RATHER THAN LET `scanUrl` DEFAULT IT, AND THAT IS LOAD-BEARING. A DEMO
  // truck must keep the CURRENT ORIGIN (customerUrlBase, :185-192) or a localhost tester is sent to
  // production where their truck does not exist. Calling `scanUrl(slug)` bare would have silently
  // dropped that split — the path shape is shared, the host decision is not.
  const publicOrderUrl = truck?.slug ? scanUrl(truck.slug, customerUrlBase) : null

  /* ⚠️ `customerOrderUrl` IS DECLARED FURTHER DOWN, below `activeEvent` — it depends on whether the
   * ACTIVE EVENT is private, and `activeEvent` is resolved after this point. The two handlers below
   * read it at CLICK time, which is always after render, so the later `const` is legal and the
   * alternative (moving `activeEvent` up) would reorder half this component. */

  const handleCopyOrderLink=async()=>{
    const orderUrl=customerOrderUrl
    if(!orderUrl){showToast(tDash('toast.orderUrlMissing'),'error');return}
    try{
      await navigator.clipboard.writeText(orderUrl)
      setCopiedOrderLink(true)
      setTimeout(()=>setCopiedOrderLink(false),2000)
    }catch{/* clipboard permission denied — fail silently */}
  }

  // DEMO ONLY — wipe the finished service and provision a fresh one for now. The server does all the
  // work (app/api/demo/restart → lib/demo-restart); this only clears the CLIENT-side demo state the
  // server can't see, then RELOADS THE PAGE.
  //
  // 🔴 WHY A RELOAD, NOT A REFETCH. A restart DELETES the event, every order and the slot map, and
  // seeds new ones — so the client's event IDENTITY is destroyed, and a refetch cannot repair that:
  //   • `selectedEventId` still names the DELETED event, and the auto-select effect that would pick a
  //     new one bails on its first line whenever a selection is already set.
  //   • `selectedOrDefaultEvent` therefore resolves to null, and the "never blank the event bar"
  //     fallback (lastActiveEventRef) hands `activeEvent` back the deleted event object.
  //   • Everything keyed on activeEvent then reads a dead event: the header window, the
  //     New/Confirmed/Done counts (eventOrders filters orders on activeEvent.id, and the freshly
  //     seeded orders carry the NEW event_id, so it matches nothing), and demoServiceEnded — which is
  //     why the "service has ended" card survives its own button.
  //   • Meanwhile slots/productionSlotUnits/capacity are set WHOLESALE from the /api/dashboard
  //     response, and that route re-resolves the event server-side when the passed event_id no longer
  //     exists — so the capacity strip shows the NEW window while everything else shows the old one.
  //     That asymmetry is server-resolved data vs client-resolved identity, not a missing refetch.
  // Patching each of those by hand would be re-deriving a whole page load in pieces. A reload rebuilds
  // every derived value from one consistent server read, and this is a once-per-session action behind
  // a deliberate button press, so the cost is irrelevant.
  // Returns TRUE when a restart actually happened and the page is about to reload, FALSE otherwise —
  // the first-open trigger needs to know the difference so it can hand over to the not-live trigger when
  // the server declines its claim.
  const startNewService=async(opts?:{claimFirstOpen?:boolean}):Promise<boolean>=>{
    // Synchronous re-entry guard — see restartingRef. A second restart mid-flight would delete the
    // orders the first one just seeded. It is SHARED by the button and both automatic triggers, so only
    // one restart can ever be in flight per load however it was started.
    if(restartingRef.current)return false
    restartingRef.current=true
    setRestarting(true); setRestartError(null)
    try{
      // ⚠️ `nativeAuthHeader()` IS NEW ON THIS CALL, and it is what makes the admin-preview check work in
      // the native app: /api/demo/restart's verifyAdmin resolves a web admin from the session cookie
      // (sent automatically on a same-origin POST) but the native shell has no cookie and passes its
      // session as a Bearer. Web is unaffected — nativeAuthHeader() returns {} there.
      const res=await fetch('/api/demo/restart',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({token,...(opts?.claimFirstOpen?{claimFirstOpen:true}:{})})})
      const data=await res.json().catch(()=>({}))
      // 🔴 FAILURE PATH — NO RELOAD. The restart did not happen, so the board behind this card is still
      // the dead one. Reloading would drop the operator back onto the same ended service with the error
      // gone and nothing to press. Instead: keep the card, show the real error, re-enable the button.
      if(!res.ok){
        setRestartError(errorText(tErrO,data,tDash('demo.restartFailed')))
        restartingRef.current=false; setRestarting(false)
        return false
      }
      // 🔴 A DECLINED FIRST-OPEN CLAIM IS A SUCCESS WITH NOTHING DONE. The route answers
      // `{ok:true, restarted:false, skipped:<reason>}` when this viewer is an admin, when the link has
      // already been opened, when it is an anonymous demo, or when the column is not there yet. Nothing
      // was deleted and nothing was seeded, so reloading would be a pointless round trip on a board that
      // is already correct — and NO error is shown, because nothing failed.
      if(data?.restarted===false){
        restartingRef.current=false; setRestarting(false)
        return false
      }
      // demo-2: the welcome popup and the "your order arrived" card are retired (the walkthrough at /try/<slug> is
      // the guided path now), so there is no baseline or "seen" flag to reset — only their old names to clear,
      // through lib/demo-board-build. MUST happen before the reload: storage outlives it.
      forgetRetiredDemoFlags(token)
      try{localStorage.removeItem(`hg_demo_loop_${token}`)}catch{/* private mode */}
      // SUCCESS, and only now. `restarting` is deliberately NOT cleared: the button stays disabled and
      // reading "Setting up…" until the document is replaced, so it is never pressable again in the gap.
      window.location.reload()
      return true
    }catch{
      // Network/parse failure — same as above: the restart may not have happened, so stay put.
      setRestartError(tDash('demo.restartFailed'))
      restartingRef.current=false; setRestarting(false)
      return false
    }
  }

  // The auto-restart effect (above the early returns) calls THIS handler through the ref — one code
  // path for the button and the automatic press, so they cannot drift.
  // ⚠️ ASSIGNED IN AN EFFECT, NOT DURING RENDER. Writing a ref in the render body is what
  // react-hooks/refs flags, and the ordering is safe without it: effects run in declaration order, so
  // this one (declared here) always runs before the auto-restart effect declared further down — and on
  // the first mount that effect returns immediately anyway, because `eventsLoaded` is still false.
  useEffect(()=>{startNewServiceRef.current=startNewService})

  const handleShowQR=async()=>{
    const orderUrl=customerOrderUrl
    if(!orderUrl){showToast(tDash('toast.orderUrlMissing'),'error');return}
    setShowQRFullscreen(true)
    if(qrFullscreenDataUrl) return
    if(!truck) return
    try{
      const{generateQRWithLogoSVG}=await import('@/lib/generateQRCode')
      const showBrandedQr=features.can('branded_qr_code')&&truck.qr_code_style==='branded'
      // FIX 4 — DEMO renders the BRANDED composite with placeholder text where the logo would sit. It
      // shows the branded-QR feature working and hints at what signing up adds, without faking a logo the
      // visitor hasn't given us. Real trucks are unaffected (placeholder is ignored when a logo exists).
      // qr-crisp-1 (30 December 2026): an SVG, not a 600 px PNG — it is shown at 85vmin, which enlarged the PNG about 3× on a
      // Retina tablet and blurred the logo. The SVG is drawn at the screen's own size and density, with the ORIGINAL logo
      // embedded and fitted inside the plate (lib/generateQRCode.ts). Same look; the truck name and "Powered by" lines are below.
      setQrFullscreenDataUrl(await generateQRWithLogoSVG(
        orderUrl,
        showBrandedQr?truck.logo:null,
        isDemo?tDash('qr.logoPlaceholder'):null,
      ))
    }catch(err){
      console.error('[QR] Generation failed:',err)
      setShowQRFullscreen(false)
    }
  }

  const submitPin=async()=>{
    const p=new URLSearchParams({token,pin:pinInput})
    const sel=selectedEventRef.current; if(sel){p.set('event_id',sel.id);p.set('date',sel.date)}
    const res=await staffFetch(`/api/dashboard?${p}`,{headers:await nativeAuthHeader()}); const data=await res.json()
    // ── 🔴 A FAILURE TO REACH THE DATA IS NOT AN INCORRECT PIN. ────────────────────────────────────
    // This was `if(!res.ok){setPinError('Incorrect PIN')}` — ANY non-ok status, including a timeout and
    // a 500. On 1 September an operator typing the CORRECT PIN was told it was wrong, and R1 alone would
    // only have changed the status behind that message from 401 to 503.
    // ⚠️ THE PIN CANNOT EVEN BE CHECKED WHEN THE READ FAILS — the route validates the PIN against the
    // truck row it could not fetch. So the 503 copy must say we could not reach the server FIRST, and
    // must not imply the PIN was checked and passed.
    // ⚠️ NO AUTO-RETRY HERE. A silent retry behind an unchanged message is how the old defect read to an
    // operator; the button stays live and they choose.
    if(!res.ok){
      if(res.status===503) setPinError(tDash('pin.unreachable'))
      else if(res.status===401&&data.requiresPin) setPinError(tDash('pin.incorrect'))
      else if(res.status===401) setPinError(tDash('pin.linkInvalid'))
      else setPinError(tDash('pin.failed'))
      return
    }
    setPin(pinInput); setTruck(data.truck); setOrders(prev=>applyPendingBuzzers(mergeOrders(prev,keepWalkOrders(data.orders||[])),peekPendingBuzzer)); setSlots(data.slots); setShowCookingStep(data.vanShowCookingStep??false); setEffectiveOrderReady(data.effectiveOrderReady??false)
    {const loadedId=selectedEventRef.current?.id; if(loadedId)setLoadedEventIds(p=>p.has(loadedId)?p:new Set(p).add(loadedId))} // EVENT-SWITCH GATE: mark loaded
    setAuthenticated(true); authenticatedRef.current=true; setRequiresPin(false)
    if(data.truck?.id){fetchMenu(data.truck.id,pinInput);fetchStock(pinInput,selectedEventRef.current?.id??null)}
  }

  // ── PRINT TRIGGER MODE — the TRUCK column is the single source of truth ──────────────────────────
  // 🔴 It was briefly mirrored into device Preferences by the Settings card. Two homes for one value with
  // nothing to arbitrate between them; the copy is gone. This follows saveAutoAccept exactly: POST the
  // set_* action, then patch local truck state so the card reflects the change before the next 60s poll.
  const savePrintTriggerMode=async(m:'lead_time'|'on_confirmed')=>{
    try{
      await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_print_trigger_mode',value:m})
      })
      setTruck(t=>t?{...t,print_trigger_mode:m}:t)
      showToast(tDash('toast.printMode',{mode:m==='on_confirmed'?'onConfirmed':'leadTime'}))
    }catch{showToast(tDash('toast.saveFailed'),'error')}
  }

  // ── MENU LAYOUT (trucks.add_order_layout) ──────────────────────────────────────────────────────────
  // Shape copied from saveAutoAccept directly below: POST one named action to /api/dashboard/action,
  // then patch the local `truck` so the Add order screen re-renders immediately instead of waiting for
  // the 60s poll. No optimistic local mirror state — `truck.add_order_layout` IS the value the control
  // reads, so there is nothing that can disagree with the server.
  // 🔴 THE STORE DID NOT MOVE. Still trucks.add_order_layout, 'tabs' | 'scroll'. Not localStorage, not
  // per-device, not a van column: the same value must reach every device this truck signs in on.
  const saveAddOrderLayout=async(value:'tabs'|'scroll')=>{
    if(truck?.add_order_layout===value)return
    setSavingAddOrderLayout(true)
    const prev=truck?.add_order_layout
    // Optimistic: the radio is the kind of control that must answer the tap instantly. Reverted below
    // if the write fails, so the dot can never claim a layout the server did not accept.
    setTruck(t=>t?{...t,add_order_layout:value}:t)
    try{
      const res=await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_add_order_layout',value})
      })
      if(!res.ok)throw new Error('save failed')
      showToast(tDash('toast.layout',{layout:value}))
    }catch{
      setTruck(t=>t?{...t,add_order_layout:prev}:t)
      showToast(tDash('toast.saveFailed'),'error')
    }
    finally{setSavingAddOrderLayout(false)}
  }

  const saveAutoAccept=async(val:boolean)=>{
    setSavingAutoAccept(true)
    try{
      await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_auto_accept',value:val})
      })
      setAutoAccept(val)
      showToast(tDash('toast.autoAccept',{state:val?'on':'off'}))
    }catch{showToast(tDash('toast.saveFailed'),'error')}
    finally{setSavingAutoAccept(false)}
  }

  // ── 🔴 TEMPORARY — ONLINE CARD PAYMENTS OFF/ON. DELETE WITH THE SWITCH. ────────────────────────────
  // TRUCK-WIDE, not per-event. It writes trucks.online_payments_paused_at and applies to every event
  // this truck runs, now and later, until it is turned back on. That is why it is NOT in the per-event
  // card and why the copy says so out loud — the house rule there ("scope is a property of the screen")
  // holds for that card, and this control is the exception that proves it, so it lives outside.
  //
  // SERVER-CONFIRMED, same shape as applyEventPatch: state is set from the TIMESTAMP THE SERVER MINTED,
  // never from a local clock, so the banner's "since" can never disagree with the row. Not optimistic.
  // ⚠️ The response carries ONLY this column, not the truck row — `trucks` holds the dashboard token and
  // pin, which /api/dashboard strips before they reach a browser. Patch the one field onto `truck`.
  const saveOnlinePaymentsPaused=async(paused:boolean)=>{
    setSavingOnlinePaymentsPause(true)
    try{
      const res=await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_online_payments_paused',value:paused})
      })
      if(!res.ok)throw new Error('write failed')
      const d=await res.json().catch(()=>({}))
      setTruck(t=>t?{...t,online_payments_paused_at:d?.online_payments_paused_at??null}:t)
      showToast(tDash('toast.cardPayments',{state:paused?'off':'on'}))
    }catch{showToast(tDash('toast.saveFailed'),'error')}
    finally{setSavingOnlinePaymentsPause(false)}
  }

  // ── SERVER-CONFIRMED EVENT PATCH (V9.6) ───────────────────────────────────────────────────────────
  // The handler returns the UPDATED ROW, so state is set FROM THE RESPONSE. Merged into upcomingEvents
  // by id — which is what activeEvent, the Settings toggles, OrderCard's `event` prop and AddOrderPanel's
  // liveEvent all derive from, so one patch reaches every consumer.
  //
  // 🔴 THIS IS NOT THE FLIP-BACK CLASS AND NEEDS NO applyPending GUARD. That class was OPTIMISTIC state
  // set BEFORE (or independently of) the commit, so a poll racing in between read the OLD value and
  // clobbered the new one. Here the value arrives in a response that the server sent AFTER committing,
  // so there is nothing to revert and any later read returns the same value or newer. A poll issued
  // AFTER this patch cannot carry stale data.
  // ⚠️ The one residual race, stated honestly: a poll issued BEFORE the commit but landing AFTER this
  // patch would overwrite with the pre-write value. It is unchanged from the previous `await fetchAll()`
  // (which had the identical exposure), it is bounded by one request round-trip, and the next poll
  // corrects it within 60s. Not introduced here, and not worth an optimistic guard.
  //
  // ⚠️ FALLBACK RETAINED, DELIBERATELY. No row (a zero-row update, or an older deploy that still returns
  // a bare {success:true}) ⇒ full refetch, i.e. exactly the previous behaviour. Never a silent no-update.
  // ── COLLECTION TIMES, PER EVENT ───────────────────────────────────────────────────────────────────
  // 🔴 BOTH COLUMNS, ONE CALL, EVERY TIME. The customer value is the switch; writing one without the
  // other would leave the event in a shape the resolver refuses to honour. `customer: null` with
  // `operator: null` is the revert — the event follows its van again.
  const saveCollectionIntervals=async(customer:number|null,operator:number|null)=>{
    if(!activeEvent)return
    setSavingIntervals(true)
    try{
      const res=await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_collection_intervals_override',customer,operator,eventId:activeEvent.id})
      })
      if(!res.ok){
        let msg=tDash('toast.intervalsFailed')
        try{ msg=errorText(tErrK,await res.clone().json(),msg) }catch{}
        showToast(msg,'error')
        return
      }
      // Keep the local map in step so the box re-renders from the value the server stored, not a guess.
      setEventIntervals(prev=>({...prev,[activeEvent.id]:{collection_interval_mins_override:customer,operator_collection_interval_mins_override:operator}}))
      await applyEventPatch(res)
      showToast(customer===null?tDash('toast.usualSetting'):tDash('toast.intervalsSaved'))
    }catch{showToast(tDash('toast.saveFailed'),'error')}
    finally{setSavingIntervals(false)}
  }

  const applyEventPatch=async(res:Response)=>{
    let ev:any=null
    try{ ev=(await res.clone().json())?.event ?? null }catch{ ev=null }
    if(ev?.id){
      setUpcomingEvents(prev=>prev.map(e=>e.id===ev.id?{...e,...ev}:e))
      setTodayEvents(prev=>prev.map(e=>e.id===ev.id?{...e,...ev}:e))
      return
    }
    await fetchAll(undefined,false,true)
  }

  // PER-EVENT ONLY. This writes truck_events.show_paid_step_override for the CURRENT event and must
  // NEVER write trucks.show_paid_step — that default belongs to Manage → Settings.
  //
  // ── 🔴 PROPAGATION IS A DECISION, NOT AN ACCIDENT. ──────────────────────────────────────────────
  // ⚠️ DO NOT "IMPROVE" THIS INTO AN OPTIMISTIC UPDATE OR A REALTIME SUBSCRIPTION. Ruled 30 July 2026
  // after all four options were costed:
  //   A · optimistic local update — REJECTED. It only speeds up the device that just saved, and it adds
  //       an optimistic/revert path in a class that has bitten THREE times (offline-protection,
  //       category-available, sound_config — the reason applyPending exists). New risk, no new coverage.
  //   B · refetch after the write — SUPERSEDED. It was correct but coarse, and it refreshed a source a
  //       consumer had privately COPIED, so a saved paid step stayed invisible to Add Order.
  //       ✅ NOW: applyEventPatch above — SERVER-CONFIRMED, state set from the returned row, with the
  //       refetch RETAINED as the no-row fallback. Strictly better than B and not optimistic: see the
  //       flip-back note on applyEventPatch. Other devices still pick the change up on the 60s poll.
  //   C · subscribe to truck_events — REJECTED. truck_events UPDATEs also fire on open/close, pause and
  //       every order_counter increment — potentially EVERY ORDER — so this would refetch config
  //       constantly to propagate a setting changed once a service. Wrong ratio.
  //   D · subscribe + compare the override columns to skip irrelevant UPDATEs — the RIGHT SHAPE, but it
  //       needs REPLICA IDENTITY FULL on truck_events, i.e. a MIGRATION. Cost it only if the
  //       multi-device story ever demands it; it is not warranted by anything today.
  // 🔴 truck_events is deliberately NOT in the realtime subscriptions — which are `orders` and `trucks`,
  // AND ONLY THOSE TWO. Those are also the only two tables in the Supabase realtime publication, so any
  // other subscription would be silently dead on arrival (a truck_vans one was, for months — see the
  // note in the subscription effect). That is not an oversight: it is option C, declined.
  // **Cross-device settings propagation at 60s is ACCEPTED.**
  // `val === null` CLEARS the override — this event goes back to following the truck default. Same
  // mechanism, wording and behaviour as the other two; see the handler for why NULL is a value here.
  const savePaidStepOverride=async(val:boolean|null)=>{
    if(!activeEvent)return
    setSavingPaidStepOverride(true)
    try{
      const res=await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_show_paid_step_override',value:val,eventId:activeEvent.id})
      })
      await applyEventPatch(res)
      showToast(val===null?tDash('toast.usualSetting'):tDash('toast.unpaidOrders',{state:val?'on':'off'}))
    }catch{showToast(tDash('toast.saveFailed'),'error')}
    finally{setSavingPaidStepOverride(false)}
  }

  // PER-EVENT ONLY, same rule as the paid step: writes truck_events.completion_presses_override for the
  // CURRENT event and NEVER trucks.completion_presses — that default belongs to Manage → Settings.
  // `val === null` CLEARS the override (back to the truck default); 'one'/'two' pin this event.
  // Same server-confirmed shape as savePaidStepOverride above (applyEventPatch, refetch as the no-row
  // fallback), and the propagation ruling recorded there applies here unchanged.
  const saveCompletionPressesOverride=async(val:'one'|'two'|null)=>{
    if(!activeEvent)return
    setSavingCompletionOverride(true)
    try{
      const res=await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_completion_presses_override',value:val,eventId:activeEvent.id})
      })
      await applyEventPatch(res)
      showToast(val===null?tDash('toast.usualSetting'):tDash('toast.presses',{presses:val}))
    }catch{showToast(tDash('toast.saveFailed'),'error')}
    finally{setSavingCompletionOverride(false)}
  }

  // PER-EVENT ONLY, same rule as the paid step: writes truck_events.takes_cash_override for the CURRENT
  // event and NEVER trucks.takes_cash. The case this exists for is a card terminal failing mid-service.
  // ⚠️ The `await fetchAll()` here is the SAME ruled decision recorded above savePaidStepOverride —
  // option B, refetch. Do not convert it to an optimistic update or a truck_events subscription.
  // `val === null` CLEARS the override, same as the two above.
  const saveTakesCashOverride=async(val:boolean|null)=>{
    if(!activeEvent)return
    setSavingTakesCashOverride(true)
    try{
      const res=await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_takes_cash_override',value:val,eventId:activeEvent.id})
      })
      await applyEventPatch(res)
      showToast(val===null?tDash('toast.usualSetting'):tDash('toast.cashAndCard',{state:val?'on':'off'}))
    }catch{showToast(tDash('toast.saveFailed'),'error')}
    finally{setSavingTakesCashOverride(false)}
  }


  // PER-EVENT ONLY. Writes truck_events.buzzer_prompt for the CURRENT event and must NEVER write
  // truck_vans.buzzer_count — the van default (whether this vehicle carries buzzers at all) is owned by
  // Manage → Settings. This toggle governs one thing: does the grid open by itself after a new order.
  // Same server-confirmed shape as savePaidStepOverride above (applyEventPatch, refetch as the
  // no-row fallback); the propagation ruling recorded there applies here unchanged.
  const saveBuzzerPromptOverride=async(val:boolean)=>{
    if(!activeEvent)return
    setSavingBuzzerPrompt(true)
    markPending('effectiveBuzzerPrompt',val)   // guard: a reseed mid-write can't clobber the optimistic value
    setEffectiveBuzzerPrompt(val)
    try{
      const res=await staffFetch('/api/dashboard/action',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'set_buzzer_prompt_override',value:val,eventId:activeEvent.id})
      })
      if(!res.ok)throw new Error('write failed')
      await applyEventPatch(res)
      showToast(tDash('toast.buzzerPrompt',{state:val?'on':'off'}))
    }catch{
      delete pendingWritesRef.current['effectiveBuzzerPrompt']
      setEffectiveBuzzerPrompt(!val)   // revert optimistic on failure
      showToast(tDash('toast.saveFailed'),'error')
    }
    finally{setSavingBuzzerPrompt(false)}
  }

  // ── THE BUZZER WRITE (card path) ────────────────────────────────────────────────────────────────
  // 🔴 Deliberately NOT the `edit` action: edit forces status:'modified', re-books production slot
  // capacity and EMAILS THE CUSTOMER. Handing over a pager does none of those. set_buzzer writes
  // buzzer_number and nothing else — see the handler in app/api/dashboard/action/route.ts.
  // ✅ PHASE 2 — ROUTED THROUGH gatedAction, kind:'buzzer'. Offline on native this is queued durably
  // rather than lost. 🔴 That matters more here than for a status op: a buzzer number is a PHYSICAL
  // FACT about a pager already in a customer's hand and cannot be re-derived from anything, so losing
  // the write means nobody has a record of it. The queued body carries the order's placed_at and a
  // `replay: true` marker (queuedExtra — online requests stay byte-identical), which is what lets the
  // server arbitrate a two-device conflict instead of last-writer-wins.
  // keepOpen (from the grid) ⇒ the order already had a buzzer when the picker opened, so a change must
  // NOT close it: the operator is switching and looking, and Done is what ends that. A first assignment
  // still closes, exactly as before.
  const saveBuzzer=async(orderKey:string,buzzerNumber:number|null,keepOpen=false)=>{
    // Read from the LIVE orders list, not from buzzerTarget: with the grid staying open, buzzerTarget
    // is the snapshot taken when the chip was tapped and goes stale after the first switch.
    const prior=orders.find(o=>o.order_key===orderKey)?.buzzer_number??null
    // ── OPTIMISTIC (see lib/buzzer.ts for the full why) ──────────────────────────────────────────
    // GUARD FIRST, THEN PATCH — the order matters. A refetch already in flight can land between these
    // two statements; registering the guard first means it gets overridden rather than winning.
    // Follows updateCategoryAvailable's shape exactly (shared pendingWritesRef, composite key), so the
    // grid turns the old cell green and the new one red the instant the operator taps, and a stale poll
    // cannot revert it.
    // The write's FULL local effect: this order gains the number, and any other in-event order holding
    // it loses it — the same two rows assignBuzzer touches server-side. Guarding both means the board
    // behind the modal is correct immediately, not after the refetch.
    const {next,prior:priorByKey}=planOptimisticBuzzer(orders,orderKey,buzzerNumber)
    for(const [k,v] of Object.entries(next)) pendingWritesRef.current[`buzzer:${k}`]={v}
    setOrders(prev=>prev.map(o=>o.order_key in next?{...o,buzzer_number:next[o.order_key]}:o))
    setSavingBuzzer(true)
    try{
      const placedAt=orders.find(o=>o.order_key===orderKey)?.placed_at??null
      const result=await gatedAction({
        url:'/api/dashboard/action',
        body:{token,pin,action:'set_buzzer',order_key:orderKey,buzzerNumber},
        kind:'buzzer',order_key:orderKey,online:isOnline(),
        // QUEUED-ONLY. `replay` flips the server to conflict-resolution mode; placedAt is the value it
        // arbitrates on (repair-only — the row normally already has it).
        queuedExtra:{replay:true,placedAt},
      })
      if(result.queued){
        // Durably queued. The optimistic patch already applied above and its guard HOLDS — do not drop
        // it here, or the next poll would revert the cell while the op is still waiting to replay.
        showToast(buzzerNumber==null
          ?(prior!=null?tDash('buzzer.removedNumber',{number:String(prior)}):tDash('buzzer.removed'))
          :tDash('buzzer.saved',{number:String(buzzerNumber)}))
        if(!keepOpen)setBuzzerTarget(null)
        setSavingBuzzer(false)
        return
      }
      const data=result.data??{}
      if(!result.ok)throw new Error(data.error||'write failed')
      // Name the order the buzzer came FROM when one was taken — the operator has just been told in the
      // confirm that it would happen, and the toast is the receipt that it did.
      const takenFrom=data.clearedFrom?.id?String(data.clearedFrom.id):null
      // A removal NAMES the number that just went back to the rack — "Buzzer cleared" told the operator
      // an action had happened but not which pager they are now holding, which is the fact that matters.
      showToast(buzzerNumber==null
        ?(prior!=null?tDash('buzzer.removedNumber',{number:String(prior)}):tDash('buzzer.removed'))
        :takenFrom!=null?tDash('buzzer.assignedTakenFrom',{number:String(buzzerNumber),from:takenFrom}):tDash('buzzer.assigned',{number:String(buzzerNumber)}))
      if(!keepOpen)setBuzzerTarget(null)
      // The guard is NOT dropped here. It is released by fetchAll, and only once the SERVER row
      // actually carries the new value (echoedBuzzerKeys) — dropping it on the 2xx would re-open the
      // window for an already-in-flight stale read to revert the cell.
      await fetchAll(undefined,false,true)
    }catch{
      // ── THE WRITE FAILED — REVERT, AND SAY SO. ──────────────────────────────────────────────────
      // The one case where reverting is correct: the board must show what is actually recorded, not a
      // hopeful value a later refetch would silently undo. Drop the guard FIRST so the revert (and any
      // subsequent poll) is not immediately overridden by it.
      // 🔴 SURFACED, NEVER SILENT. The operator may already be holding the pager, so the toast names
      // the number that failed AND the state the order is really in.
      for(const k of Object.keys(next)) delete pendingWritesRef.current[`buzzer:${k}`]
      setOrders(prev=>prev.map(o=>o.order_key in priorByKey?{...o,buzzer_number:priorByKey[o.order_key]}:o))
      const who={target:buzzerTarget?.id?'order':'none',id:String(buzzerTarget?.id??'')}
      showToast(buzzerNumber==null
        ?tDash('buzzer.removeFailed',{...who,has:prior!=null?'yes':'no',prior:String(prior??'')})
        :tDash('buzzer.giveFailed',{...who,number:String(buzzerNumber),has:prior!=null?'yes':'no',prior:String(prior)}),'error')
    }
    finally{setSavingBuzzer(false)}
  }


  // PER-DEVICE sound config (V9.5). Writes localStorage for THIS device only and deliberately does NOT
  // write trucks.sound_config — that column is now a one-way SEED for devices that have never loaded.
  // No network call, so no optimistic/revert dance: the write is local and synchronous.
  // ⚠️ A failed write is SURFACED, not swallowed (see lib/sound-prefs.ts). The setting still applies for
  // this session; the toast tells the operator it will not survive a reload, which is the fact that
  // matters and the thing keep-screen-on's silent catch hid.
  const saveSoundConfig=(next:SoundConfig)=>{
    setStoredSoundCfg(next)
    if(!writeSoundConfig(token,next)) showToast(tDash('toast.soundNotStored'),'error')
  }

  // Writes the per-event MODE override. Same choke point shape as toggleOfflineProtection: demo hard
  // stop, optimistic set, revert on failure. No confirm — switching mode changes WHAT protection does,
  // not WHETHER it is on, so there is nothing to warn about.
  const setOfflineMode=async(mode:OfflineProtectionMode)=>{
    if(!activeEvent||isDemo)return
    const prev=eventOfflineModeOverride
    setEventOfflineModeOverride(mode)
    try{
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_offline_protection',value:eventOfflineOverride,mode,eventId:activeEvent.id})})
      if(!res.ok)throw new Error('write failed')
    }catch{ setEventOfflineModeOverride(prev); showToast(tDash('toast.saveThatFailed'),'error') }
  }
  // ── 🔴 THE DELAY'S EVENT OVERRIDE. setOfflineMode's shape, line for line. ──────────────────────
  // Optimistic, reverted on failure, same endpoint, same event scope. `null` is a WRITE that clears the
  // override back to inheriting the van — it is how an operator turns it off for one event.
  const setAutoRejectMins=async(mins:number|null)=>{
    if(!activeEvent||isDemo)return
    const prev=eventAutoRejectOverride
    setEventAutoRejectOverride(mins)
    try{
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_offline_protection',value:eventOfflineOverride,autoRejectMins:mins,eventId:activeEvent.id})})
      if(!res.ok)throw new Error('write failed')
    }catch{ setEventAutoRejectOverride(prev); showToast(tDash('toast.saveThatFailed'),'error') }
  }
  const toggleOfflineProtection=async(value:boolean)=>{
    if(!activeEvent)return
    // DEMO HARD STOP. The card renders disabled, but styling is not enforcement — a disabled prop can be
    // bypassed (devtools, a stray programmatic call, a future refactor that forgets). This is the single
    // choke point every path to set_offline_protection goes through, so the guard belongs here.
    if(isDemo)return
    if(value===true){
      const confirmed=window.confirm(tOff('enableConfirm'))
      if(!confirmed)return
      if(!keepScreenOn)applyKeepScreenOn(true)
    }else{
      const confirmed=window.confirm(tOff('disableConfirm'))
      if(!confirmed)return
    }
    // SERVICE-ROLE write (was a direct supabaseBrowser anon update → RLS silently no-op'd it, so the
    // toggle never persisted). Optimistic, then revert on failure — same safe pattern as set_auto_accept.
    const prev=eventOfflineOverride
    setEventOfflineOverride(value)
    try{
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_offline_protection',value,eventId:activeEvent.id})})
      if(!res.ok)throw new Error('write failed')
      // Disabling clears the offline pause server-side too → reflect it locally so the dashboard
      // un-pauses immediately (the customer catches up on its DB cycle).
      if(value===false)setVanOnlinePausedUntil(null)
    }catch{
      setEventOfflineOverride(prev) // revert optimistic on failure
    }
  }

  // Per-event order-ready on/off (master-switch model: writes a concrete order_ready_override=true|false,
  // NEVER null). Optimistic on effectiveOrderReady (what the toggle + Ready button read), then refetch to
  // confirm the server-resolved value. Mirrors toggleOfflineProtection's per-event write.
  const setOrderReadyOverride=async(value:boolean)=>{
    if(!activeEvent)return
    const prevOverride=eventOrderReadyOverride
    const prevEffective=effectiveOrderReady
    markPending('effectiveOrderReady',value)   // guard: a reseed mid-write can't clobber the optimistic value
    setEventOrderReadyOverride(value)
    setEffectiveOrderReady(value)
    try{
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_order_ready_override',value,eventId:activeEvent.id})})
      if(!res.ok)throw new Error('write failed')
      reseedRef.current() // re-resolve effectiveOrderReady (override ?? default); reads committed → releases guard
    }catch{
      delete pendingWritesRef.current['effectiveOrderReady']
      setEventOrderReadyOverride(prevOverride); setEffectiveOrderReady(prevEffective) // revert optimistic on failure
    }
  }

  // delivery-1: truck_events.delivery_off for the selected event (the same column Manage › Schedule › Edit event writes).
  // Off stops NEW delivery orders only — pickup stays open, and the delivery orders already taken carry on.
  useEffect(()=>{setDeliveryEventLocal(null)},[truck?.delivery?.event_id,truck?.delivery?.event_off,truck?.delivery?.open])
  const setDeliveryEventOff=async(off:boolean)=>{
    const evId=truck?.delivery?.event_id
    if(!evId)return
    const prev=deliveryEventLocal
    const openNow=deliveryEventLocal?.eventId===evId?deliveryEventLocal.open:(truck?.delivery?.open??0)
    setDeliveryEventLocal({eventId:evId,off,open:openNow})
    try{
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_delivery_off',eventId:evId,off})})
      const d=await res.json().catch(()=>({}))
      if(!res.ok)throw new Error('write failed')
      setDeliveryEventLocal({eventId:evId,off:d.delivery_off===true,open:Number(d.open)||0})
    }catch{
      setDeliveryEventLocal(prev)   // revert the optimistic switch
    }
  }

  const saveKitchenCapacity=async(value:number|null)=>{
    if(!activeEvent?.van_id)return
    markPending('kitchenCapacity',value); setKitchenCapacity(value) // optimistic + guard
    // Service-role write via /api/manage (same action the Manage page uses). The previous
    // anon supabaseBrowser.update on truck_vans was RLS-blocked and failed silently.
    await staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({token,action:'update_van_settings',vanId:activeEvent.van_id,kitchen_capacity:value})})
    reseedRef.current() // re-sync from the authoritative server read (reads committed → releases guard)
  }

  const saveCapacityWindow=async(value:number)=>{
    if(!activeEvent?.van_id)return
    markPending('capacityWindowMins',value); setCapacityWindowMins(value) // optimistic + guard
    await staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({token,action:'update_van_settings',vanId:activeEvent.van_id,capacity_window_mins:value})})
    reseedRef.current() // re-sync from the authoritative server read (reads committed → releases guard)
  }

  const applyKeepScreenOn=async(value:boolean):Promise<WakeState>=>{
    setKeepScreenOn(value)
    let st:WakeState='off'
    if(value){st=await keepAwake()}else{await allowSleep()}
    // PER-DEVICE pref (localStorage, per-token so two trucks on one iPad don't collide) — mirrors the sound
    // pref. Web + app share one path; read synchronously on mount (the useState initializer) so no flash and
    // no async DB round-trip. keepAwake()/allowSleep() above is the single applier.
    try{localStorage.setItem(`hg_keepawake_${token}`,value?'on':'off')}catch{}
    return st
  }
  const toggleKeepScreenOn=async()=>{
    // 🔴 BRANCHES ON THE SETTING, NOT ON `wakeState`. This used to test `screenHeld` — "the toggle acts on
    // REALITY" — which inverted the moment belief and reality diverged: a failed release publishes a
    // not-held state while the OS flag is still set, so every tap took the ENABLE branch and turning the
    // screen off became impossible. `wakeState` may DISPLAY (the green/grey chip, the KeepAwakePrompt); it
    // must never DECIDE. Turning ON is still the user gesture that acquires the web lock.
    if(keepScreenOn){
      // Ensure vans are loaded before evaluating auto-pause
      let currentVans=vans
      if(currentVans.length===0&&truck?.id){
        const res=await staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({token,action:'get_vans'})})
        const d=await res.json()
        currentVans=d.vans||[]
        setVans(currentVans)
        console.log('[VansFetch] on-demand result:',currentVans)
      }
      let affectedVans:string[]=[]
      if(vanId){
        const thisVan=currentVans.find(v=>v.id===vanId)
        console.log('[screen-off] vanId',vanId,'thisVan',thisVan,'vans',currentVans)
        if(thisVan?.auto_pause_on_offline) affectedVans=[thisVan.name]
      } else {
        affectedVans=currentVans.filter(v=>v.auto_pause_on_offline).map(v=>v.name)
        console.log('[screen-off] no vanId, affectedVans',affectedVans,'vans',currentVans)
      }
      if(affectedVans.length>0){setVansWithAutoPause(affectedVans);setShowScreenOffWarning(true);return}
      await applyKeepScreenOn(false)   // turning OFF (it's held) — no auto-pause vans
    } else {
      // turning ON / retry — this click is the gesture that acquires. The KeepAwakePrompt banner reflects
      // the outcome (held → gone; still not held → the plain-English reason), so no toast is needed.
      await applyKeepScreenOn(true)
    }
  }
  const confirmScreenOff=async()=>{setShowScreenOffWarning(false);await applyKeepScreenOn(false)}

  const openCatEdit=(catId:string,catName:string)=>{
    const key=catName.toLowerCase()
    const cfg=categoryConfigs[key]??{secs:0,batch:1}
    setEditingCatId(catId)
    setEditCatForm({
      name:catName,
      prepMins:Math.floor(cfg.secs/60),
      prepSecs30:cfg.secs%60>=30?30:0,
      batch:cfg.batch,
      allowNotes:categoryAllowNotes[key]??false,
    })
  }

  const saveCatEdit=async()=>{
    if(!editingCatId||!editCatForm||!truck)return
    setSavingCat(true)
    try{
      const prepSecs=editCatForm.prepMins*60+editCatForm.prepSecs30
      await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'update_category',categoryId:editingCatId,
          name:editCatForm.name,prep_secs:prepSecs,batch_size:editCatForm.batch,allow_notes:editCatForm.allowNotes})})
      setEditingCatId(null);setEditCatForm(null)
      fetchMenu(truck.id,pin)
      showToast(tDash('toast.categorySaved'))
    }catch{showToast(tDash('toast.categorySaveFailed'),'error')}
    finally{setSavingCat(false)}
  }

  /* ══ 🔴 THE KITCHEN-CAPACITY WRITES ARE PER VAN ═════════════════════════════════════
   * 🔴 THEY USED TO WRITE `update_category`, WHICH IS TRUCK-LEVEL. This card is the ACTIVE EVENT's
   * VAN's card — the Total-capacity select beside it writes `update_van_settings` for
   * `activeEvent.van_id`, and the tickbox is disabled when there is no van — so a truck with two vans
   * had Van 2's prep time silently overwrite Van 1's. See docs/van-settings-report.md.
   * 🔴 `saveCatEdit` ABOVE IS DELIBERATELY UNCHANGED and still writes `menu_categories`: that is the
   * category EDITOR (name, prep, batch, notes), which sets the truck's DEFAULT for any van without its
   * own values. Its wording is untouched.
   * ⚠️ NO VAN ⇒ NO WRITE. With no van on the event there is nothing to scope the setting to, and
   * falling back to the truck-level write is exactly the bug. The controls are already disabled in that
   * case (`capDisabled` includes `!activeEvent.van_id`); this is the guard behind that.
   * ⚠️ /api/manage, NOT /api/dashboard/action — the same route and the same `nativeAuthHeader()` this
   * file already uses for `update_van_settings` two functions above, so there is one per-van writer on
   * the server rather than a second copy of the seeding rule. */
  const updateCategoryField=async(catId:string,field:'prep_secs'|'batch_size',value:number|null)=>{
    if(!truck)return
    const vanId=activeEvent?.van_id
    if(!vanId)return
    const catData=truckMenu?.categories?.find(c=>c.id===catId)
    if(!catData)return
    const key=catData.name.toLowerCase()
    const prepSecs=field==='prep_secs'?(value??0):(catData.prep_secs??0)
    const batchSize=field==='batch_size'?value:(catData.batch_size??null)
    // Optimistic, on the SELECTED event's menu — which /api/menu already resolves for this van.
    setTruckMenu(prev=>prev?{...prev,categories:prev.categories?.map(c=>c.id===catId?{...c,[field]:value}:c)}:prev)
    try{
      await staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},
        body:JSON.stringify({token,action:'upsert_van_category',vanId,categoryId:catId,
          ...(field==='prep_secs'?{prep_secs:prepSecs}:{batch_size:batchSize})})})
      setCategoryConfigs(prev=>({...prev,[key]:{secs:prepSecs,batch:batchSize??1}}))
    }catch{}
  }

  // Toggle a no-prep category's "counts toward kitchen capacity" flag from the dashboard's
  // Kitchen Capacity tickbox list. Optimistic truckMenu update + the PER-VAN write (see above).
  const toggleCatCapacityDash=async(catId:string,newVal:boolean)=>{
    if(!truck)return
    const vanId=activeEvent?.van_id
    if(!vanId)return
    const catData=truckMenu?.categories?.find(c=>c.id===catId)
    if(!catData)return
    setTruckMenu(prev=>prev?{...prev,categories:prev.categories?.map(c=>c.id===catId?{...c,counts_toward_capacity:newVal}:c)}:prev)
    try{
      await staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},
        body:JSON.stringify({token,action:'upsert_van_category',vanId,categoryId:catId,counts_toward_capacity:newVal})})
    }catch{}
  }

  // orderKey is the UUID row identity. Display number comes from the looked-up order.
  // ── 🔴 THE REFUND SUBMIT. ONLINE ONLY, AND DELIBERATELY NOT THROUGH doAction. ──────────────────
  // doAction routes through `gatedAction`, which queues to the offline outbox when the device is off
  // the network. A refund is a Stripe call whose guards are computed from a position that moves — a
  // queued one would replay blind against a charge that may already have been refunded. So this posts
  // directly, and if the request cannot be made the operator is told rather than promised.
  // ⚠️ IT RETURNS WORDS, NOT A STATUS. The modal renders whatever comes back; the three outcomes that
  // matter (refunded · accepted-but-not-yet-moved · refused) each get their own sentence here.
  const submitRefund=async({orderKey,amountMinor,reason,note,context}:{orderKey:string;amountMinor:number;reason:string;note:string;context?:'cancellation'})=>{
    try{
      // `refund_context` suppresses the standalone refund email: a cancellation says what happened to
      // the money in its own sentence, and two emails for one event is worse than none.
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,pin,action:'refund',order_key:orderKey,amount_minor:amountMinor,reason,note,refund_context:context??null})})
      const data=await res.json().catch(()=>({}))
      const refunded=orders.find(o=>o.order_key===orderKey)
      const money=formatMinorOrBare(amountMinor,orderMoney(refunded,truck?.money),'refund message')
      if(!res.ok) return {ok:false,settled:false,message:errorText(tErrK,data,tDash('refund.failed'))}
      fetchAll(undefined,false,true)
      // 🔴 "SENT" IS NOT "REFUNDED", AND THE PENDING CASE SAYS SO. Stripe accepts a refund on a direct
      // charge as `pending` when the connected account's balance is short; no money has moved yet and
      // the ledger is untouched. Reporting it as done would be the false-success class again.
      if(data?.pending) return {ok:true,settled:false,message:tDash('refund.pending',{amount:money})}
      return {ok:true,settled:true,message:tDash('refund.settled',{amount:money})}
    }catch{
      return {ok:false,settled:false,message:tDash('refund.unreachable')}
    }
  }

  // ── POST-GATE HANDLING — THE SHARED HANDLER (lib/native/useGatedActionResult) ────────────────────
  // 🔴 EXTRACTED, NOT REWRITTEN. Every branch, string, duration and Undo target below used to sit inline
  // in doAction; they moved verbatim and this surface is the reference the module was built from, so
  // nothing here renders or fires differently. What changed is that the KDS now runs the SAME code
  // instead of its own partial copy (it toasted only for 'ready' and swallowed errors entirely).
  // ⚠️ THE FOUR CALLBACKS BELOW ARE THIS SURFACE'S ALONE. `findOrder` keeps the deviceQueuedOrders
  // fallback (an offline-CREATED order is not in `orders` yet — the KDS has no create path); the two prep
  // callbacks are the solo-operator pill auto-clear, which the KDS has no equivalent of. The KDS's own
  // queued-op counter is the mirror case: it passes onQueued/onQueuedUndone and this surface does not.
  // ── 🔴 WHAT A PLAIN PAID BUTTON RECORDS ON THIS TRUCK ────────────────────────────────────────────
  // ONE expression, read twice: it decides what goes in the request body AND what the toast says, so the
  // two can never disagree about what the ledger received.
  // 🔴 `takes_cash` IS A DECLARATION, NOT AN UNKNOWN. It is a live control in Manage -> Order settings
  // ("Do you take cash?"), always reachable, with a per-event override on this page. OFF therefore means
  // the operator has said they do not take cash — so a plain "Mark paid" here is a card payment, and is
  // recorded as one. ON means the card renders the explicit Cash/Card pair instead, the plain names are
  // not what an operator taps, and nothing is asserted: a plain `mark_paid` reaching the server on such a
  // truck is the PAYMENT NOT RECORDED repair, where nobody was asked. NULL is the honest value there.
  // ⚠️ "CARD" HERE IS THE OPERATOR'S OWN TERMINAL, NEVER STRIPE. A Stripe-settled order books
  // `channel:'online'` from lib/payments/online.ts and never reaches these actions at all — and the 409
  // held-authorisation guard refuses `mark_paid` outright while a card hold is live.
  // ⚠️ `selectedOrDefaultEvent` is the SAME object `activeEvent` resolves to (`resolvedEvent` below is
  // assigned from it); it is read here because this sits above that assignment.
  // 🔴 THE `takesCash` GATE IS GONE, AND THE RULE IS SIMPLER THAN THE ONE IT REPLACES: A PLAIN PAID
  // PRESS ALWAYS RECORDS `card`. It used to read `resolvePaidStep(...).takesCash ? null : 'card'`, so a
  // truck that HAD enabled cash recorded nothing on a plain press — on the reasoning that the operator
  // had not been asked. 🔴 THAT WAS OVER-CAUTIOUS AND IS OVERRULED: `takes_cash` adds a BUTTON, it does
  // not change what the plain button MEANS. An operator with a Cash button in front of them who presses
  // plain paid instead has taken a card payment; recording `card` is the honest reading, not a
  // fabrication. The explicit controls still answer for themselves — `mark_paid_cash` / `collected_cash`
  // record cash, `mark_paid_card` / `collected_card` record card, and the SERVER derives those from the
  // name so this value never reaches them.
  // ⚠️ IT IS STILL TYPED `'card' | null` AND STILL PASSED, deliberately: the type is the shape the hook
  // and the body spread already expect, and a future rule that needs a null again has somewhere to put
  // it. Nothing else in this file consults `takesCash` for this decision any more.
  // ⚠️ STRIPE IS UNTOUCHED. An online payment books `channel:'online'` from lib/payments/online.ts and
  // never reaches these actions; the 409 held-authorisation guard still refuses `mark_paid` outright
  // while a card hold is live.
  const plainPaidMethod:'card'|null='card'
  const handleGateResult=useGatedActionResult<Order>({
    showToast,
    findOrder:(k)=>orders.find(o=>o.order_key===k)??deviceQueuedOrders.find(o=>o.order_key===k),
    refreshPendingStatus,dropOverlayEntry,scheduleReadyEmail,undoReady,scheduleOnItsWayEmail,cancelOnItsWayEmail,
    runAction:(a,k)=>doAction(a,k),
    plainPaidMethod,
    refetch:()=>fetchAll(undefined,false,true),setActionLoading,refreshPendingPayment,
    onPrepStrike:(orderKey,order)=>{
      setStruckPrep(prev=>{
        const n=new Set(prev)
        order.items.forEach((item:any)=>{
          for(let u=0;u<item.quantity;u++) n.add(`${orderKey}:${item.name}:${u}`)
        })
        return n
      })
    },
    onPrepUnstrike:(orderKey)=>{
      setStruckPrep(prev=>{const n=new Set(prev);prev.forEach(k=>{if(k.split(':')[0]===orderKey)n.delete(k)});return n})
    },
  })

  // `opts.booksPayment` is OrderCard's toast hint for the one-press "Mark paid & collected" — carried
  // straight through to the shared handler and NEVER into the request body: the server sees the same
  // `collected` action it always has.
  const doAction=async(action:string,orderKey:string,opts?:{booksPayment?:boolean})=>{
    if(action==='cancel'){const ord=orders.find(o=>o.order_key===orderKey)??null;setCancellingOrder(ord);setShowCancelModal(true);return}
    if(action==='reject'){const ord=orders.find(o=>o.order_key===orderKey)??null;setRejectingOrder(ord);setShowRejectModal(true);return}
    setActionLoading(`${action}-${orderKey}`)
    try{
      // Offline GATE (mirrors KDS): online → normal write; offline (native) → durable outbox + queued.
      const result=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action,order_key:orderKey,...(action==='ready'?{defer_email:true}:{}),...(PLAIN_PAID_ACTIONS.has(action)&&plainPaidMethod?{method:plainPaidMethod}:{})},kind:'status',order_key:orderKey,online:isOnline(),expectedFrom:STATUS_REPLAY_EXPECTED_FROM})
      await handleGateResult(result,action,orderKey,opts?.booksPayment)
    }catch(err:any){showToast(err.message||tDash('toast.failed'),'error')}finally{setActionLoading(null)}
  }

  // Fetch the edited order's slots from the SHARED /api/slots path, keyed to the
  // order's own event_id + date — identical to the Add Order panel's fetchManualSlots.
  // The route resolves the event window from event_id and floors against the truck's today,
  // so a future-dated order shows its full in-window list (no today wall-clock floor).
  const fetchEditSlots=async(order:Order)=>{
    if(!truck?.id){setEditSlots([]);setEditCapacityInputs(null);setEditServerCatConfigs({});return}
    setEditSlotsLoading(true)
    try{
      const p=new URLSearchParams()
      if(order.event_date)p.set('date',order.event_date)
      if(order.event_id)p.set('event_id',order.event_id)
      const res=await fetch(`/api/slots/${truck.id}?${p}`)
      const data=await res.json()
      setEditSlots(data.slots||[])
      setEditCapacityInputs(data.capacityInputs??null)
      setEditServerCatConfigs(data.catConfigs||{})
    }catch{setEditSlots([]);setEditCapacityInputs(null);setEditServerCatConfigs({})}
    finally{setEditSlotsLoading(false)}
  }
  const startEdit=(order:Order)=>{
    setEditingOrder(order)
    setEditReprice(null)
    setEditSlots([]); setEditCapacityInputs(null); setEditServerCatConfigs({}); fetchEditSlots(order)
    setEditItems(order.items.map(i=>({...i,cartKey:(i as {loyalty?:boolean}).loyalty===true?`loyalty:${i.name}`:makeCartKey(i.name,i.modifiers||[],i.specialInstructions)})))   // loyalty-3: the reward line keeps its own key
    setEditRewardConfirm(false)
    setEditDeals((order.deals||[]).map(d=>({name:d.name,slots:d.slots,slotModifiers:d.slotModifiers||{},slotNotes:d.slotNotes||{},isNew:false})))
    setEditSlot(order.slot||'')
    setEditNotes(order.notes||'')
    // "Walk-up" is the display default, not a real name — start the field empty for it so
    // it isn't shown as a pseudo-name (blank on save preserves the "Walk-up" default).
    setEditName(order.customer_name&&!isWalkUp(order.customer_name)?order.customer_name:''); setEditEmail(order.customer_email||''); setEditPhone(order.customer_phone||'')
    const itemsSubtotal=order.items.reduce((s,i)=>s+Number(i.unit_price)*i.quantity,0)
    setEditOrderBaseline({total:Number(order.total),itemsSubtotal,deals:(order.deals||[]).map(d=>({
      name:d.name,
      lockedValue:(Number(d.price)||0)+Object.values(d.slotModifiers||{}).flat().reduce((s,m)=>s+(Number(m?.price)||0),0),
    }))})
  }
  const addEditItem=(item:MenuItem,mods:{name:string;price:number}[]=[],notes='')=>{
    const key=makeCartKey(item.name,mods,notes)
    const unitPrice=item.price+mods.reduce((s,m)=>s+m.price,0)
    setEditItems(prev=>{
      const ex=prev.find(i=>i.cartKey===key)
      if(ex)return prev.map(i=>i.cartKey===key?{...i,quantity:i.quantity+1}:i)
      return[...prev,{name:item.name,quantity:1,unit_price:unitPrice,modifiers:mods.length?mods:undefined,specialInstructions:notes||undefined,cartKey:key}]
    })
  }
  const openEditItemModal=(item:MenuItem)=>{
    const catName=truckMenu?.items.find(i=>i.name===item.name)?.category
    const cat=truckMenu?.categories?.find(c=>c.name===catName)
    const modGroups=cat?.modifierGroups||[]
    const allowNotes=cat?.allowNotes??false
    if(modGroups.length>0||allowNotes){setEditItemModal({item,modGroups,allowNotes});setEditModalMods([]);setEditModalNotes('')}
    else{addEditItem(item)}
  }
  const closeEditItemModal=()=>{setEditItemModal(null);setEditModalMods([]);setEditModalNotes('')}
  // `confirmTotal` is the operator's explicit acknowledgement that lines the server could not price
  // are being saved at their advisory figure: the exact total the banner showed them. Absent on a
  // normal save. Existing prices are locked server-side, so an ordinary edit never sees the prompt —
  // it only fires for a NEWLY ADDED name that is not on the live menu.
  // delivery-1b: `windowAck` = the operator answered "Move it anyway?" for a FULL delivery half-hour (Dominic, 15 Dec: warn, then allow).
  const submitEdit=async(confirmTotal?:number,windowAck?:boolean)=>{
    if(!editingOrder)return; setActionLoading(`edit-${editingOrder.id}`)
    const sendItems=editItems.filter(i=>i.quantity>0)
    try{
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'edit',order_key:editingOrder.order_key,editedOrder:{items:sendItems,deals:editDeals,slot:editSlot||null,notes:editNotes||null,customerName:editName,customerEmail:editEmail,customerPhone:editPhone,...(confirmTotal!==undefined?{confirmUnresolvedTotal:confirmTotal}:{}),...(windowAck?{deliveryWindowAck:true}:{})}})})
      const data=await res.json()
      // delivery-1b: the delivery half-hour this edit moves into is full — the panel's "add anyway" question; yes re-sends with the ack.
      if(res.status===409&&data?.needsWindowConfirm){
        const at=editSlot?formatTime(deliveryTimeFor(editSlot,Number(editingOrder.delivery_mins??20))??editSlot,dashTime):''
        if(window.confirm(tDelSet('phone.windowFullConfirm',{time:at}))){await submitEdit(confirmTotal,true)}
        return
      }
      // 409 + needsPriceConfirm: NOTHING was saved. Show what could not be priced and wait for an
      // explicit confirm, tagged with the basket it was computed for.
      if(res.status===409&&data?.needsPriceConfirm){
        setEditReprice({total:Number(data.total),unresolved:data.unresolved||[],signature:editBasketSignature(sendItems,editDeals)})
        return
      }
      // 409 + retry: the event lock was busy and NOTHING was saved (the server refuses before any write) —
      // the same shape the Add Order panel handles for a manual order: show the message, keep the edit on
      // screen, let the operator try again. Not an error thrown: the modal and its edits stay as they are.
      if(res.status===409&&data?.retry){
        showToast(errorText(tErrK,data,tDash('toast.editBusy')),'error')
        return
      }
      if(!res.ok)throw new Error(errorText(tErrK,data,''))
      setEditReprice(null)
      // A slot-rebooking failure does NOT undo the saved edit — the server reports it so the operator
      // knows the capacity board is stale, and surfacing it must not read as "the edit failed".
      showToast(data?.slotWarning??tDash('toast.orderUpdated',{id:String(editingOrder.id)}),data?.slotWarning?'error':'success')
      setEditingOrder(null); await fetchAll(undefined,false,true)
    }catch(err:any){showToast(err.message||tDash('toast.editFailed'),'error')}finally{setActionLoading(null)}
  }

  const updateStock=async(itemName:string,available:boolean,stockCount:number|null,category?:string,noItemCap=false)=>{
    // event_id = the SAME event the Menu & Stock tab is showing (per-event override, Phase 5).
    const event_id=selectedEventRef.current?.id??null
    const key=event_id??'__none__'
    // Optimistic FIRST (reflect the value immediately) into THIS event's slice, THEN POST — never
    // await before showing it. no_item_cap rides along so the follow-category state shows pre-POST.
    // No fetchMenu here: it re-pulled default_stock and was a clobber vector.
    setItemStocksByEvent(prev=>{const cur=prev[key]??[];const ex=cur.find(s=>s.name===itemName);const next=ex?cur.map(s=>s.name===itemName?{...s,available,stock_count:stockCount,no_item_cap:noItemCap}:s):[...cur,{name:itemName,available,stock_count:stockCount,no_item_cap:noItemCap,orders_count:0,category:category||null}];return{...prev,[key]:next}})
    // Through the offline GATE (kind:'stock'): online → posts directly (unchanged); offline → durable outbox +
    // optimistic stays. Synthetic key `${event_id}:set_stock:${itemName}` coalesces re-queues (last-write-wins).
    const r=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action:'set_stock',itemName,available,stockCount,noItemCap,category,event_id},kind:'stock',order_key:`${event_id??'none'}:set_stock:${itemName}`,online:isOnline()})
    if(r.queued)showToast(tDash('toast.stockSaved'))
  }
  const updateCategoryStock=async(category:string,stockCount:number|null)=>{
    const event_id=selectedEventRef.current?.id??null
    const key=event_id??'__none__'
    setCategoryStocksByEvent(prev=>{const cur=prev[key]??[];const ex=cur.find(s=>s.category===category);const next=ex?cur.map(s=>s.category===category?{...s,stock_count:stockCount}:s):[...cur,{category,stock_count:stockCount,default_stock:null,orders_count:0}];return{...prev,[key]:next}})
    const r=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action:'set_category_stock',category,stockCount,event_id},kind:'stock',order_key:`${event_id??'none'}:set_category_stock:${category}`,online:isOnline()})
    if(r.queued)showToast(tDash('toast.stockSaved'))
  }

  // Enable/disable a whole category for THIS event (GATE) — mirrors updateCategoryStock. Optimistic
  // toggle of `available`; the server upsert preserves stock_count (no-clobber). Closing hides the
  // customer tab + blocks at submit; auto-reverts next event.
  const updateCategoryAvailable=async(category:string,available:boolean)=>{
    const event_id=selectedEventRef.current?.id??null
    const key=event_id??'__none__'
    const pk=`catavail:${key}:${category.toLowerCase()}`
    pendingWritesRef.current[pk]={v:available,meta:category}   // shared guard; meta=name so an omitting refetch can re-add the row
    setCategoryStocksByEvent(prev=>{const cur=prev[key]??[];const ex=cur.find(s=>s.category===category);const next=ex?cur.map(s=>s.category===category?{...s,available}:s):[...cur,{category,stock_count:null,default_stock:null,orders_count:0,available}];return{...prev,[key]:next}})
    const r=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action:'set_category_available',category,available,event_id},kind:'stock',order_key:`${event_id??'none'}:set_category_available:${category}`,online:isOnline()})
    if(r.queued){delete pendingWritesRef.current[pk];showToast(tDash('toast.categoryAvailabilitySaved',{category}));return}
    if(!r.ok){
      // Write FAILED (surfaced now that the action checks .error): drop the guard + revert so the UI
      // shows the truth instead of a lie that a later refetch would silently undo.
      delete pendingWritesRef.current[pk]
      setCategoryStocksByEvent(prev=>{const cur=prev[key]??[];const next=cur.map(s=>s.category===category?{...s,available:!available}:s);return{...prev,[key]:next}})
      showToast(tDash('toast.categoryUpdateFailed'),'error')
    }
    // On success the guard stays until fetchStock sees the committed value catch up (then drops it).
  }

  // Stage B re-source: options now live on item.modifierGroups (category.modifierGroups was emptied),
  // so the optimistic patch walks the ITEM groups. One shared option appears on multiple items — patch
  // every copy so the deduped Options list reflects the change immediately.
  const patchOption=(optionId:string,patch:Partial<ModifierOption>)=>{
    setTruckMenu(prev=>{
      if(!prev)return prev
      return{...prev,items:prev.items.map(it=>it.modifierGroups?{
        ...it,
        modifierGroups:it.modifierGroups.map(grp=>({
          ...grp,
          options:grp.options?.map(opt=>opt.id===optionId?{...opt,...patch}:opt)
        }))
      }:it)}
    })
  }
  // PER-EVENT override (extras stock-scoping fix): writes event_option_stock for the SELECTED event
  // (same event_id source as updateStock), NOT the shared modifier_options template. Optimistic patch of
  // the menu copy; a refresh re-pulls /api/menu?event_id=… which resolves the event override.
  const updateModifierOptionAvailable=async(optionId:string,available:boolean)=>{
    const event_id=selectedEventRef.current?.id??null
    patchOption(optionId,{available}) // optimistic
    // Offline gate (kind:'stock'). Key includes the ACTION so an option's availability + stock don't collide.
    const r=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action:'set_modifier_option_available',optionId,available,event_id},kind:'stock',order_key:`${event_id??'none'}:set_modifier_option_available:${optionId}`,online:isOnline()})
    if(r.queued){showToast(tDash('toast.stockSaved'));return}
    // 🔴 THE FAILURE BRANCH DID NOT EXIST. Only `r.queued` was handled, so a route that answered a
    // genuine error left the OPTIMISTIC patch on screen and said nothing — the operator saw the extra
    // flipped and believed it. Every one of these writes has failed since the table was created.
    // Re-pulling the menu rather than un-patching by hand: /api/menu resolves the event override, so the
    // screen returns to what the server actually holds instead of a second guess at it.
    if(!r.ok){showToast(tDash('toast.extraSaveFailed'),'error');if(truck?.id)fetchMenu(truck.id,pin)}
  }
  const updateModifierOptionStock=async(optionId:string,stockCount:number|null)=>{
    const event_id=selectedEventRef.current?.id??null
    patchOption(optionId,{stock_count:stockCount}) // optimistic
    const r=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action:'set_modifier_option_stock',optionId,stockCount,event_id},kind:'stock',order_key:`${event_id??'none'}:set_modifier_option_stock:${optionId}`,online:isOnline()})
    if(r.queued){showToast(tDash('toast.stockSaved'));return}
    // Same missing failure branch as updateModifierOptionAvailable above.
    if(!r.ok){showToast(tDash('toast.extraSaveFailed'),'error');if(truck?.id)fetchMenu(truck.id,pin)}
  }

  const openEvent=async(eventId:string)=>{
    // DEMO HARD STOP (§3 Stage 3: styling is not enforcement). Start/Restart is locked in demo; this is the
    // single choke point every caller (event-bar menu, AddOrderPanel) funnels through, so the guard belongs
    // here — before any fetch. The locked buttons open the explainer instead of calling this.
    if(isDemo)return
    // ── events-overlap-2: START ASKS ONCE PER EVENT — "Start this event?" with its name, day, times and orders so far —
    // and only while it has NEVER been started (`opened_at` is null; the server stamps it on every start). The question
    // names the day, so it replaces the future-date confirm for a first start. A restart (opened_at set) asks nothing new.
    const ev=upcomingEvents.find(e=>e.id===eventId)||todayEvents.find(e=>e.id===eventId)
    if(ev&&!ev.opened_at){setStartFor(eventId);return}
    // A future-dated event asks first, naming its date (US dress rehearsal Finding 3). Today's starts as before.
    const startDate=ev?.event_date
    if(startDate&&startDate>getLocalDateInTz(dashTz)&&!window.confirm(tDash('startFutureConfirm',{date:formatShortDate(startDate,dashTime)})))return
    await doOpenEvent(eventId)
  }
  const doOpenEvent=async(eventId:string)=>{
    const wasClosedEvent=upcomingEvents.find(e=>e.id===eventId)?.status==='closed'
    try{
      const res=await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'open',eventId,payload:{}})})
      const data=await res.json(); if(!res.ok) throw new Error(errorText(tErrM,data,''))
      const opened=new Date().toISOString()
      setTodayEvents(prev=>prev.map(e=>e.id===eventId?{...e,status:'open' as const,opened_at:opened}:e))
      setUpcomingEvents(prev=>prev.map(e=>e.id===eventId?{...e,status:'open' as const,opened_at:opened}:e))
      showToast(tDash('toast.eventStarted',{state:wasClosedEvent?'restarted':'started'}))
      fetchAllRef.current() // re-sync from the authoritative server read so status propagates immediately
    }catch(err:any){showToast(err.message||tDash('toast.failed'),'error')}
  }

  // ── events-overlap-2: APPROVING FROM THE DASHBOARD ───────────────────────────────────────────────────────────────
  // requestApprove — an unapproved event was tapped (picker) or a walk-up on it was refused. It opens ONE question:
  //   the overlap question when the event overlaps an approved or started one and staff have not already chosen "Keep"
  //   for it (overlap_dismissed_at, stored on the event, so once per event on any device); else the plain one.
  const requestApprove=(eventId:string)=>{
    if(isDemo)return
    const ev=upcomingEvents.find(e=>e.id===eventId)
    if(!ev)return
    if(ev.status!=='unconfirmed'){setSelectedEventId(ev.id);return}
    setApproveFor(eventId)
  }
  const approveTarget=approveFor?upcomingEvents.find(e=>e.id===approveFor)??null:null
  // events-overlap-4: the overlapping event is named on BOTH questions — the first (Keep / Approve anyway) and, after "Keep",
  // the plain Approve / Cancel one ("… is a possible duplicate of {other}, which is already approved …").
  const approveOverlap=approveTarget
    ?overlapTarget(approvedOverlaps(approveTarget,upcomingEvents),orderCounts)
    :null
  /** "Approve" / "Approve {event} anyway": the existing confirm action, with the truck's Settings defaults for auto open/close. */
  const approveEvent=async(eventId:string)=>{
    setGateBusy(true)
    try{
      const res=await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'confirm',eventId,payload:{truck_defaults:true}})})
      const data=await res.json().catch(()=>({}))
      if(!res.ok) throw new Error(errorText(tErrM,data,''))
      setUpcomingEvents(prev=>prev.map(e=>e.id===eventId?{...e,status:'confirmed' as const,confirmed_at:new Date().toISOString()}:e))
      setTodayEvents(prev=>prev.map(e=>e.id===eventId?{...e,status:'confirmed' as const}:e))
      setApproveFor(null)
      setSelectedEventId(eventId)
      showToast(tDash('toast.eventApproved'))
      fetchAllRef.current()
    }catch(err){showToast((err instanceof Error&&err.message)||tDash('toast.failed'),'error')}
    finally{setGateBusy(false)}
  }
  /** "Keep {other}": remembered on the event (any device), the unapproved event stays unapproved and unselected. */
  const keepOtherEvent=async(eventId:string)=>{
    setGateBusy(true)
    try{
      const res=await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'dismiss_overlap',eventId,payload:{}})})
      const data=await res.json().catch(()=>({}))
      if(!res.ok) throw new Error(errorText(tErrM,data,''))
      const at=typeof data.overlap_dismissed_at==='string'?data.overlap_dismissed_at:new Date().toISOString()
      setUpcomingEvents(prev=>prev.map(e=>e.id===eventId?{...e,overlap_dismissed_at:at}:e))
      setApproveFor(null)
    }catch(err){showToast((err instanceof Error&&err.message)||tDash('toast.failed'),'error')}
    finally{setGateBusy(false)}
  }
  const startTarget=startFor?(upcomingEvents.find(e=>e.id===startFor)||todayEvents.find(e=>e.id===startFor)||null):null
  /** True when today's only events are unapproved — the bar says "Approve an event to take orders" instead of "No event selected". */
  const approveToTakeOrders=!selectedOrDefaultEvent&&onlyUnapprovedToday(upcomingEvents,dashTz)

  // ── events-create-2: "CREATE EVENT NOW" ─────────────────────────────────────────────────────────────────────────
  // Who: a signed-in member (the server refuses token-only callers; `userRole` is null for them, so the button is shown
  // disabled with the reason). Where (D6): at the TOP of the event list when nothing approved is on today, else the
  // bottom. Online only (D5). After creating: the event is added to the lists, SELECTED, and the toast says so.
  // events-create-4 (18 November 2026): ONLY inside the Select event list — no longer in the dark event bar or the amber
  // "no event" boxes on Orders and Add order, which show "Select event" only.
  const approvedOnToday=upcomingEvents.some(e=>(e.status==='confirmed'||e.status==='open')&&eventDates(e.event_date,e.start_time,e.end_time).includes(getLocalDateInTz(dashTz)))
  const canCreateEvent=!!userRole
  const createEventAction=isDemo?null:{
    position:(approvedOnToday?'bottom':'top') as 'top'|'bottom',
    label:tKm('createEvent.button'),
    disabled:isOffline||!canCreateEvent,
    note:isOffline?tKm('createEvent.offline'):!canCreateEvent?tErrK('sign_in_to_create'):null,
    onClick:()=>openCreateEvent(),
  }
  const openCreateEvent=async()=>{
    if(isDemo||isOffline||!canCreateEvent)return
    setCreateOpen(true);setCreateLoading(true)
    try{
      const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({token,pin,action:'create_event_places'})})
      const data=await res.json().catch(()=>({}))
      if(res.ok) setCreateData({places:Array.isArray(data.places)?data.places:[],vans:Array.isArray(data.vans)?data.vans:[],today:typeof data.today==='string'?data.today:null})
      else setCreateData({places:[],vans:[],today:null})
    }catch{setCreateData({places:[],vans:[],today:null})}
    finally{setCreateLoading(false)}
  }
  const submitCreateEvent=async(payload:Record<string,unknown>)=>{
    const res=await staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json',...await nativeAuthHeader()},body:JSON.stringify({token,pin,action:'create_event_now',...payload})})
    const body=await res.json().catch(()=>({}))
    if(res.ok&&body?.event?.id){
      const ev=body.event as TruckEvent
      setUpcomingEvents(prev=>prev.some(e=>e.id===ev.id)?prev:[...prev,ev])
      setTodayEvents(prev=>prev.some(e=>e.id===ev.id)?prev:[...prev,ev])
      setOrderCounts(prev=>({...(prev??{}),[ev.id]:0}))
      setSelectedEventId(ev.id)
      setCreateOpen(false)
      showToast(`${tKm('createEvent.toast')}\n${tKm('createEvent.toastKds')}`,'success',{duration:7000})
      fetchAllRef.current()
    }
    return {status:res.status,body}
  }

  // ── CHANGE EVENT FINISH TIME ────────────────────────────────────────────────────────────────────
  // 🔴 THE SAME WRITE `extendEvent` MAKES, AND NOTHING MORE: one POST to /api/events/action with
  // action:'update' and a payload of exactly `{ end_time }`. That handler's allow-list is
  // ['venue_name','venue_address','start_time','end_time','customer_note','auto_open','auto_close','notes']
  // and its only other write is `updated_at`. It touches NO order, NO status, NO production slot and
  // imports nothing from lib/payments/.
  // ⚠️ ABSOLUTE, NOT RELATIVE — and now the ONLY writer of this column on this screen. The deleted
  // `extendEvent` took `addMins` and could only push the finish LATER; this takes the time itself.
  const applyFinishTime=async(eventId:string,newEnd:string)=>{
    setFinishTimeBusy(true)
    try{
      const res=await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'update',eventId,payload:{end_time:newEnd}})})
      const data=await res.json(); if(!res.ok) throw new Error(errorText(tErrM,data,''))
      setTodayEvents(prev=>prev.map(e=>e.id===eventId?{...e,end_time:newEnd}:e))
      showToast(tDash('toast.finishTimeNow',{time:newEnd}))
      setFinishTimeTarget(null)
    }catch(err:any){showToast(err.message||tDash('toast.failed'),'error')}
    finally{setFinishTimeBusy(false)}
  }

  // ── `extendEvent` DELETED (16 August) ───────────────────────────────────────────────────────────
  // 🔴 IT HAD NO CALLERS LEFT. Its last one was the recently-closed banner's "Extend 30 min", removed
  // above; the Manage event menu moved to `applyFinishTime` when the shared picker replaced it. A
  // relative, unconfirmed +30 writer left sitting in a money screen is an invitation to re-add a button
  // to it, which is the thing being removed.
  // ⚠️ NOTHING QUEUED CAN LAND ON IT. It was a CLIENT function; an offline replay carries the POST body
  // to /api/events/action and is served by that route's `update` handler, which is untouched. Any op
  // queued before this change still replays correctly.
  // 🔴 THE CAPABILITY IS NOT GONE — `applyFinishTime` makes the identical write (action:'update',
  // payload `{ end_time }`), from an absolute picker behind a confirm.

  // Styled finish confirm (replaces window.confirm). finishEvent OPENS the modal; doFinishEvent runs
  // the close after Yes. The timing-aware (finishingEarly = now<end_time, minute-parsed) logic is
  // UNCHANGED — only the confirm SURFACE moved from native confirm to the modal below.
  const finishEvent=(eventId:string)=>{
    const ev=todayEvents.find(e=>e.id===eventId)??upcomingEvents.find(e=>e.id===eventId)
    const nowMins=getNowMinsInTz(dashTz)
    const endMins=ev?.end_time?(()=>{const[h,m]=ev.end_time.split(':').map(Number);return (h||0)*60+(m||0)})():null
    // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT: now and its next-day end on the event's timeline (lib/event-window.ts), so
    // finishing at 23:50 a 00:30 event is EARLY. Any other event: the minute-of-day compare, unchanged.
    const finishingEarly=ev&&crossesMidnight(ev.start_time,ev.end_time)
      ? nowOnEvent(ev.event_date,dashTz)<(eventEndMins(ev.start_time,ev.end_time) as number)
      : endMins!=null && nowMins<endMins
    setFinishConfirm({eventId,early:finishingEarly,endTime:ev?.end_time?formatTime(ev.end_time,dashTime):''})
  }
  const doFinishEvent=async(eventId:string)=>{
    setFinishConfirm(null)
    try{
      // Flips the EVENT status to 'closed' only — existing orders are untouched and stay
      // fully visible/actionable; this just stops NEW customer orders.
      const res=await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'close',eventId,payload:{}})})
      const data=await res.json(); if(!res.ok) throw new Error(errorText(tErrM,data,''))
      setTodayEvents(prev=>prev.map(e=>e.id===eventId?{...e,status:'closed' as const,closed_at:new Date().toISOString()}:e))
      setShowEventMenu(false); showToast(tDash('toast.eventFinished'))
      fetchAllRef.current() // re-sync so the status flips to "Finished" immediately (no manual refresh)
    }catch(err:any){showToast(err.message||tDash('toast.failed'),'error')}
  }

  const confirmCancelOrder=async()=>{
    if(!cancellingOrder) return
    const orderKey=cancellingOrder.order_key
    // (`displayId` removed with the inline post-gate block — the shared handler resolves the display
    //  number itself via findOrder, exactly as it does for every other action.)
    // The single reason, in both vocabularies: the LABEL is what the customer reads on the cancellation,
    // the VALUE is what the refund path and the audit log record. One question, asked once.
    const reasonId=CANCEL_REASONS.find(v=>v===cancelReason)
    const reasonLabel=reasonId?cancelReasonLabel(reasonId):''
    const fullReason=[reasonLabel,cancelNote].filter(Boolean).join(' — ')
    // ── 🔴 THE REFUND GOES FIRST, AND A FAILED REFUND DOES NOT CANCEL THE ORDER. ─────────────────
    // Cancel-then-refund can leave a cancelled order with the money still taken and nobody looking at
    // it. This way a failure leaves the order exactly as it was, with the error on screen and the
    // operator's decision still to make — the recoverable direction.
    // ⚠️ THE SAME PATH THE REFUND FORM USES. No second way to issue one: same route, same guards, same
    // idempotency key, same ledger row.
    const rows=payments[orderKey]??[]
    const refundableMinor=Math.max(0,
      rows.filter((r:any)=>r.kind==='charge'&&r.channel==='online').reduce((t:number,r:any)=>t+r.amount_minor,0)
      -rows.filter((r:any)=>r.kind==='refund').reduce((t:number,r:any)=>t+r.amount_minor,0))
    let refundedMinor:number|null=null
    if(cancelRefund&&refundableMinor>0){
      if(!cancelReason){setCancelError(tDash('cancelModal.chooseReason'));return}
      setCancelBusy(true);setCancelError(null)
      const res=await submitRefund({orderKey,amountMinor:refundableMinor,reason:cancelReason,note:fullReason||'',context:'cancellation'})
      setCancelBusy(false)
      if(!res.ok){setCancelError(res.message);return}
      // 🔴 ONLY A SETTLED REFUND IS REPORTED AS ONE. A pending refund has moved no money, so the
      // cancellation email must not say it has — `refundedMinor` stays null and the email falls back to
      // the neutral sentence. The webhook settles it later.
      if(res.settled)refundedMinor=refundableMinor
      showToast(res.message)
    }
    resetCancelModal()
    setActionLoading(`cancel-${orderKey}`)
    try{
      // Through the offline GATE (FIX 2): online → normal write; offline → durable outbox + queued. The
      // reason rides IN the body so the reconnect replay is faithful; expected_from → 409-to-conflict if it raced.
      // WHAT THE OPERATOR DECIDED TRAVELS WITH THE CANCELLATION, so the email says what happened rather
      // than hedging: the amount when a refund settled, and the DECLINE when they were offered one and
      // kept the money. Neither is inferred server-side — only this modal knows.
      const result=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action:'cancel',order_key:orderKey,cancellationReason:fullReason||null,refunded_minor:refundedMinor,refund_declined:refundableMinor>0&&!cancelRefund},kind:'status',order_key:orderKey,online:isOnline(),expectedFrom:STATUS_REPLAY_EXPECTED_FROM})
      // 🔴 THE SHARED POST-GATE HANDLER — the second half of closing the duplicate. `labels.cancel` is
      // 'cancelled', so the committed toast is the same string; the queued branch produces the same
      // `Order #N saved`. ⚠️ The refund decision above is UNTOUCHED: it happens before the gate, it is
      // this modal's alone, and nothing in the shared handler knows or needs to know about it.
      await handleGateResult(result,'cancel',orderKey)
    }catch{showToast(tDash('toast.cancelFailed'),'error')}finally{setActionLoading(null)}
  }

  // 🔴 THE COMPOSED REASON ARRIVES FROM THE MODAL. The composition rule (preset, preset + note, or the
  // note alone for "Other") moved into components/shared/RejectOrderModal so both surfaces compose it
  // identically — see composeRejectReason there.
  // ⚠️ ENFORCEMENT LAYER 2 OF 2 IS THE `if(!fullReason) return` BELOW, and it stays. Layer 1 is the
  // modal's disabled button. Two layers, because this is the last gate before an email reaches a customer.
  const confirmRejectOrder=async(fullReason:string)=>{
    if(!rejectingOrder) return
    if(!fullReason) return
    const orderKey=rejectingOrder.order_key
    resetRejectModal()
    setActionLoading(`reject-${orderKey}`)
    try{
      // 🔴 THE REASON RIDES IN THE BODY, BEFORE THE GATE. That ordering is the whole offline story: the
      // outbox persists this body verbatim, so a reject queued on a dead connection replays WITH its
      // reason. There is no prompt left to attach one to afterwards.
      const result=await gatedAction({url:'/api/dashboard/action',body:{token,pin,action:'reject',order_key:orderKey,rejectionReason:fullReason},kind:'status',order_key:orderKey,online:isOnline(),expectedFrom:STATUS_REPLAY_EXPECTED_FROM})
      // 🔴 THE SHARED POST-GATE HANDLER, NOT A SECOND COPY. This used to carry its own queued branch, its
      // own `!result.ok` throw and its own two toasts — a second implementation of the shape
      // useGatedActionResult exists to be the only one. `labels.reject` is 'rejected', so the committed
      // toast is the same string it always was.
      await handleGateResult(result,'reject',orderKey)
    }catch{showToast(tDash('toast.rejectFailed'),'error')}finally{setActionLoading(null)}
  }

  // ── OPEN THE GATE. WAS: `if(!window.confirm('Cancel this event? This cannot be undone.')) return` ──
  // 🔴 THE MENU IS CLOSED ON THE WAY IN, DELIBERATELY. The shared modal renders at z-50 and so does the
  // event menu it is opened from; closing the menu removes the stacking question entirely rather than
  // answering it with a z-index, and leaves exactly ONE overlay for the back button to dismiss.
  // (finishConfirm stacks at z-[60] instead — that is its existing behaviour and is not touched here.)
  // ⚠️ TAKES THE EVENT, NOT AN ID. The modal names the venue, the date and the window, so it needs the
  // row; and the one call site is inside a block already gated on `activeEvent`, so handing the object
  // over is both simpler and safer than a lookup that could miss and silently cancel nothing.
  const cancelEventFromMenu=async(ev:TruckEvent)=>{
    setShowEventMenu(false)
    setEventCancelCount(0); setEventCancelTarget(ev)
    try{
      const res=await staffFetch(`/api/events/affected-orders?eventId=${ev.id}&token=${token}`)
      const data=await res.json()
      if(res.ok) setEventCancelCount(data.count??0)
    }catch{ /* silently fail - the gate still works, the count just stays hidden */ }
  }
  // The request itself, UNCHANGED except that the reason and note the modal collected now ride in the
  // payload the endpoint has always accepted (manage has sent them since the modal was written). Leave
  // both blank and the body is what `payload:{}` produced.
  const doCancelEvent=async(eventId:string,cancellationReason:string,cancellationNote:string)=>{
    setEventCancelBusy(true)
    try{
      const res=await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'cancel',eventId,payload:{cancellationReason,cancellationNote}})})
      const data=await res.json(); if(!res.ok) throw new Error(errorText(tErrM,data,''))
      setTodayEvents(prev=>prev.filter(e=>e.id!==eventId))
      setSelectedEventId(null); setShowEventMenu(false); showToast(tDash('toast.eventCancelled'))
      fetchAllRef.current() // re-sync so the cancelled event drops out immediately
    }catch(err:any){showToast(err.message||tDash('toast.failed'),'error')}
    finally{setEventCancelBusy(false); setEventCancelTarget(null)}
  }

  const saveEventNote=async(eventId:string)=>{
    try{
      const res=await staffFetch('/api/events/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'update',eventId,payload:{customer_note:eventNoteInput}})})
      const data=await res.json(); if(!res.ok) throw new Error(errorText(tErrM,data,''))
      setTodayEvents(prev=>prev.map(e=>e.id===eventId?{...e,customer_note:eventNoteInput||null}:e))
      setShowEventMenu(false); showToast(tDash('toast.noteSaved'))
    }catch(err:any){showToast(err.message||tDash('toast.failed'),'error')}
  }

  const switchEvent=(event:TruckEvent)=>{
    const active=todayEvents.find(e=>e.id===selectedEventId)||(todayEvents.find(e=>e.status==='open')??todayEvents.find(e=>e.status==='confirmed')??todayEvents[0]??null)
    if(active?.status==='open'&&event.id!==active.id){
      const confirmed=window.confirm(tDash('switchEventConfirm',{current:active.venue_name,next:event.venue_name}))
      if(!confirmed) return
    }
    setSelectedEventId(event.id)
  }

  const categoryOrder = useMemo(
    () => truckMenu?.categories?.map(c => c.name) ?? [],
    [truckMenu]
  )
  const itemCategoryMap = useMemo(() => {
    const map: Record<string, string> = {}
    truckMenu?.items?.forEach(item => { if (item.category) map[item.name] = item.category })
    return map
  }, [truckMenu])
  // Per-category cook config (keyed by lowercased name) → drives the order card's
  // prep-aware green→amber threshold. Same shape the slot engine uses.
  const catConfigs = useMemo<Record<string, CatConfig>>(() => {
    const m: Record<string, CatConfig> = {}
    truckMenu?.categories?.forEach(c => {
      m[c.name.toLowerCase()] = { secs: c.prep_secs ?? 0, batch: c.batch_size && c.batch_size > 0 ? c.batch_size : 1 }
    })
    return m
  }, [truckMenu])

  // Edit picker traffic-light: SAME shared oven-occupancy helper as Add Order, so the
  // edit modal shows "Pizza 1/4" amber identically (no count-ratio fork). Empty until
  // /api/slots returns capacityInputs for the edited order's event.
  const editSlotIndicators = useMemo<Map<string, SlotIndicator>>(() => {
    if (!editCapacityInputs || !editSlots.length) return new Map()
    return buildSlotIndicators(
      editSlots,
      editCapacityInputs.productionSlotUnits || {},
      editServerCatConfigs,
      editCapacityInputs.kitchenCapacity ?? null,
      editCapacityInputs.eventStartMins,
      categoryOrder,
      editCapacityInputs.capacityWindowMins ?? 5,
      editCapacityInputs.intervalMins ?? 5,
      editCapacityInputs.reservations ?? [],          // P1/P3 — /api/slots' capacityInputs carry both; [] / false ⇒ today
      editCapacityInputs.batchReservations === true,
    )
  }, [editCapacityInputs, editSlots, editServerCatConfigs, categoryOrder])

  // Sold counts are event-scoped (V6.4): refetch Menu & Stock whenever the resolved
  // stockEvent changes (single-source resolution above) so each event shows only its
  // own counts. fetchAll/submitPin/realtime/poll fetch the SAME id via selectedEventRef.
  useEffect(()=>{
    if(!authenticatedRef.current) return
    fetchStock(pin,stockEventId)
  },[stockEventId,pin,fetchStock])

  // ── Event resolution + displaySlots — MUST run UNCONDITIONALLY, ABOVE the early returns below ──────────
  // resolvedEvent/activeEvent are consts (movable), but displaySlots is a HOOK (useMemo): if it sat after a
  // conditional return (loading/error/pin) it would be skipped on those renders → "Rendered more hooks than
  // during the previous render". Rules of Hooks: every hook runs on every render, in the same order.
  const resolvedEvent:TruckEvent|null=selectedOrDefaultEvent
  // Fall back to the last known event when upcomingEvents is transiently empty
  // (failed refetch) but the selection is still live — never blank the event bar
  const activeEvent:TruckEvent|null=resolvedEvent

  // ── "THIS EVENT" CARD SUPPORT ───────────────────────────────────────────────────────────────────
  /* 🔴 THE TRUCK'S TYPE LIST, FOR THE CARD'S Event type ROW. One read when the card is first needed;
   * the list changes only in Manage, so it is not on the poll. An empty list hides that row. */
  /* ⚠️ `kind` CARRIED (20261015), so the card's confirm can tell a switch into/out of PRIVATE from
   * any other switch. The route already returns it, in the grid's order (Private first). */
  const[eventTypeList,setEventTypeList]=useState<{id:string;name:string;kind?:'custom'|'private'}[]>([])
  useEffect(()=>{let live=true
    void (async()=>{try{
      const r=await staffFetch('/api/event-types',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action:'load'})})
      const j=await r.json().catch(()=>({}))
      /* ⚠️ A FAILURE LEAVES THE LIST EMPTY, which hides the row — the card and every other row still
       * work. A truck with no types is in exactly that state anyway. */
      if(live&&Array.isArray(j.types))setEventTypeList((j.types as {id:string;name:string;kind?:string}[]).map(t=>({id:t.id,name:t.name,kind:t.kind==='private'?'private' as const:'custom' as const})))
    }catch{/* the row simply does not appear */}})()
    return()=>{live=false}},[token])

  /* ⛔ THE DEALS HOOK AND THE PRICE SUMMARY ARE GONE (5 October 2026), with the "This event" card.
   *   • `useEventDeals` / `dashPost` served the card's DEALS section, which duplicated Manage ›
   *     Schedule's per-event deal switches. The three dashboard actions behind it are deleted too.
   *   • `event_pricing_summary` / `pricesSummary` / `pricesOwn` / `pricesReady` / `pricesSheet`
   *     described the whole-event "own prices" rule, which no longer exists.
   *   • `resetThisEvent` was the card's "Reset to <type>". The reset is now the "Clear my changes and
   *     use <type> exactly" checkbox inside the Change-event-type confirm.
   *   • `cardCustomerInterval` / `cardIntervalOwn` were the card's Collection times row; that box owns
   *     the pair on this tab and always did. */

  /* 🔴 THE PRIVATE LINK & QR PANEL (20261014). The event id it is open for, or null.
   * ⚠️ THE TOKEN IS FETCHED ON DEMAND, not held in page state: it is a working credential, and the
   * dashboard polls — there is no reason for it to be in memory for a whole service. */
  const[privateLinkFor,setPrivateLinkFor]=useState<string|null>(null)
  const[privateLinkData,setPrivateLinkData]=useState<PrivateLinkData|null>(null)
  /* 🔴 FETCHED WHEN THE PANEL IS ASKED FOR, through the dashboard's own manage action.
   * ⚠️ `live` GUARDS THE SET so closing and reopening for a different event cannot land the first
   * answer over the second. A failure leaves the panel closed rather than showing an empty one. */
  useEffect(()=>{
    let live=true
    ;(async()=>{
      if(!privateLinkFor){ if(live) setPrivateLinkData(null); return }
      try{
        const r=await staffFetch('/api/manage',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({token,action:'private_link',id:privateLinkFor}),
        })
        const j=await r.json()
        if(live) setPrivateLinkData(r.ok&&j?.ok?(j as PrivateLinkData):null)
      }catch{ if(live) setPrivateLinkData(null) }
    })()
    return()=>{live=false}
  },[privateLinkFor,token])
  const activeEventId=activeEvent?.id??null

  /* ══ 🔴 A PRIVATE EVENT'S "Order link" AND "QR code" ARE THE **PRIVATE** ONES (5 October 2026) ═════
   *
   * ⛔ THIS WAS A REAL LEAK AND IT IS THE REASON THIS BLOCK EXISTS. Both header buttons read
   * `customerOrderUrl`, which is `/o/<slug>` — the truck's PUBLIC order page. On a private event that
   * page does not take orders for it (the event is redacted and dropped from every public feed), so an
   * operator copying the link or showing the QR at a wedding was handing guests an address that cannot
   * order — and handing them the truck's public page instead of the one-event link the whole feature
   * exists to produce.
   *
   * 🔴 SO FOR A PRIVATE EVENT THE ANSWER IS `/p/<token>`, AND IF THE TOKEN CANNOT BE READ THE ANSWER
   * IS **NOTHING**. It does NOT fall back to the public link: falling back is how a private event's
   * guests end up on a public page, and both handlers already say "Order URL not available" for a
   * truck with no slug, so the failure has a sentence already.
   * ⚠️ ONE READ, WHEN THE EVENT CHANGES AND ONLY FOR A PRIVATE EVENT. It is the same `private_link`
   * action the panel uses, so there is one definition of "this event's link".
   * ⚠️ `live` GUARDS THE SET so switching events while a request is in flight cannot land event A's
   * token under event B's name — on the one value where being wrong means publishing an address.
   */
  /* 🔴 ONE DERIVATION OF "IS THIS EVENT PRIVATE", READ BY EVERY SURFACE ON THIS PAGE: the header's
   * purple lock, the Order link / QR address, the `Manage event ▾` private row, and the type picker's
   * two privacy confirms. ⚠️ FROM `truck_events.is_private`, THE EVENT'S OWN COLUMN — never from the
   * type row, because an event can be private while its type is still being read and `is_private` is
   * the visibility source of truth (§73.1). A second expression for this was in the file for an hour
   * and is exactly the kind that drifts. */
  const eventIsPrivate=(activeEvent as {is_private?:boolean|null}|null)?.is_private===true
  const[privateOrderUrl,setPrivateOrderUrl]=useState<string|null>(null)
  useEffect(()=>{
    let live=true
    if(!activeEvent?.id||!eventIsPrivate){ if(live)setPrivateOrderUrl(null); return }
    void(async()=>{
      try{
        const r=await staffFetch('/api/manage',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({token,action:'private_link',id:activeEvent.id})})
        const j=await r.json().catch(()=>({}))
        if(!live)return
        setPrivateOrderUrl(r.ok&&j?.ok&&typeof j.url==='string'?j.url:null)
      }catch{ if(live)setPrivateOrderUrl(null) }
    })()
    return()=>{live=false}
  },[activeEvent?.id,eventIsPrivate,token])

  /** 🔴 THE ONE ADDRESS EVERY HEADER CONTROL READS. Private ⇒ the private link or nothing. */
  const customerOrderUrl = eventIsPrivate ? privateOrderUrl : publicOrderUrl


  /* ══ 🔴 THIS EVENT'S PRICES, PER ITEM — FOR THE Menu & Stock PRICE COLUMN (5 October 2026) ════════
   * `charged` is every item whose price MOVED from the menu, in pounds by `menu_items_db.id`;
   * `eventOwn` is the subset THIS EVENT typed. Both are computed SERVER-SIDE by `priceAtEvent`, the
   * function the submit route charges with — so the column cannot promise a price the till will not
   * take. ⛔ NO CLIENT-SIDE `menu × rule` ARITHMETIC ANYWHERE ON THIS SCREEN.
   *
   * ── 🔴 AN EFFECT WITH A TICK, NOT A `useCallback` THE COLUMN CALLS BACK INTO ────────────────────
   * Both reasons the deleted summary read carried still apply and are worth keeping:
   *   1. a `useCallback` here made the React Compiler report "Existing memoization could not be
   *      preserved" and SKIP COMPILING this 6,000-line component. Measured both ways.
   *   2. 🔴 A STALE RESPONSE COULD OVERWRITE A NEWER ONE. Switch event A → B while A's request is in
   *      flight and A's answer lands last, so the column shows A's prices under B's name — on the one
   *      surface where being wrong means quoting a price. `live` is the guard, and only an effect has
   *      the cleanup to hang it on.
   * ⚠️ NOT ON THE LIVE POLL. Prices change only when the operator changes them; `priceTick` is bumped
   * after a save.
   * ⚠️ `priceReady` false MEANS 20261011 IS NOT APPLIED (the route answers 200 with ok:false — the
   * fail-open state). The column then shows the MENU price, which is exactly what is charged in that
   * state, and is not editable: a box whose save would 400 is worse than no box. */
  const[priceTick,setPriceTick]=useState(0)
  const[eventCharged,setEventCharged]=useState<Record<string,number>>({})
  const[eventOwnPrice,setEventOwnPrice]=useState<Record<string,number>>({})
  /* 🔴 WHAT EACH CHANGED ITEM WOULD COST **WITHOUT** THE EVENT'S OWN PRICE, from the server. It is
   * what the blue line under the name names, and `eventTypeName` decides whether that line says
   * "menu" or the type's name. ⛔ NOT DERIVED FROM `item.price` HERE: an event price that departs from
   * a Festival rule departs from the FESTIVAL price, and saying "menu" about it is a false claim. */
  const[eventFallback,setEventFallback]=useState<Record<string,number>>({})
  const[eventTypeName,setEventTypeName]=useState<string|null>(null)
  const[priceReady,setPriceReady]=useState(false)
  const[eventPriceLive,setEventPriceLive]=useState(false)
  useEffect(()=>{
    let live=true
    const none=()=>{if(live){setEventCharged({});setEventOwnPrice({});setEventFallback({});setEventTypeName(null);setPriceReady(false);setEventPriceLive(false)}}
    if(!activeEventId){none();return}
    void(async()=>{
      try{
        const r=await staffFetch('/api/event-types',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({token,action:'event_item_prices',eventId:activeEventId})})
        const j=await r.json().catch(()=>({}))
        if(!live)return
        if(!r.ok){none();return}
        setEventCharged(j.charged&&typeof j.charged==='object'?j.charged as Record<string,number>:{})
        setEventOwnPrice(j.eventOwn&&typeof j.eventOwn==='object'?j.eventOwn as Record<string,number>:{})
        setEventFallback(j.fallback&&typeof j.fallback==='object'?j.fallback as Record<string,number>:{})
        setEventTypeName(typeof j.typeName==='string'?j.typeName:null)
        setPriceReady(j.ok===true)
        setEventPriceLive(j.live===true)
      }catch{none()}
    })()
    return()=>{live=false}
  },[activeEventId,token,priceTick])

  /* ══ 🔴 EDIT MODE — THE PRICE COLUMN IS READ-ONLY UNTIL IT IS OPENED (5 October 2026) ═════════════
   * ⛔ IT WAS AN OPEN INPUT, AND THAT WAS THE DEFECT: prices change rarely and are the one value on
   * this card a customer is charged, yet they sat in the same always-editable box as a stock number
   * an operator edits twenty times a service. The easiest thing to change by accident was the only
   * thing with a till consequence.
   *
   * 🔴 `pricePending` IS THE WHOLE OF "NOTHING SAVES UNTIL SAVE". It holds only the items the operator
   * has TOUCHED, as `number | null` (null = clear back to the type/menu), and it is thrown away by
   * Cancel without a request ever being made. The shown figure in edit mode is
   * `pending ?? the server's own`, so an untouched row looks identical in both modes.
   * ⚠️ IT IS KEYED BY `menu_items_db.id`, like the drafts beside it, because two dishes may share a
   * name and a price written against the wrong one is money. */
  const[priceEditing,setPriceEditing]=useState(false)
  const[pricePending,setPricePending]=useState<Record<string,number|null>>({})
  const[priceSaving,setPriceSaving]=useState(false)

  /** Leave edit mode, discarding everything. ⚠️ ESCAPE AND Cancel ARE THE SAME ACT. */
  const cancelPriceEdit=useCallback(()=>{
    setPriceEditing(false);setPricePending({});setPriceDrafts({})
  },[])

  /* ── 🔴 SAVE: ONE REQUEST, AND ONLY THE ITEMS THAT ACTUALLY MOVED ───────────────────────────────
   * ⚠️ A PENDING VALUE EQUAL TO WHAT IS ALREADY CHARGED IS DROPPED HERE, not sent and ignored by the
   * server. "Typing the same price saves nothing" has to be true of the REQUEST, or a reader of the
   * network tab would see a write the screen says did not happen.
   * ⚠️ AND `null` FOR AN ITEM THAT HAD NO OWN PRICE IS DROPPED TOO — clearing something that was
   * never set is not a change.
   * ⛔ THE RE-READ IS WHAT UPDATES THE SCREEN, not the optimistic map: the server's answer may not be
   * what was typed (a cleared price falls back to the type's), and the column must show what the till
   * will take. */
  const savePriceEdit=useCallback(async()=>{
    if(!activeEventId){cancelPriceEdit();return}
    const prices:Record<string,number|null>={}
    for(const[itemId,value]of Object.entries(pricePending)){
      const own=eventOwnPrice[itemId]
      if(value===null){ if(own!==undefined)prices[itemId]=null; continue }
      const shown=eventCharged[itemId]
      if(shown!==undefined&&Math.abs(value-shown)<0.005)continue
      if(shown===undefined){
        /* No event or type price today ⇒ compare against the MENU price, which is what is charged. */
        const menu=(truckMenu?.items??[]).find(i=>i.id===itemId)?.price
        if(menu!==undefined&&Math.abs(value-menu)<0.005)continue
      }
      prices[itemId]=value
    }
    if(Object.keys(prices).length===0){cancelPriceEdit();return}
    setPriceSaving(true)
    try{
      await staffFetch('/api/event-types',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,action:'save_event_item_prices',eventId:activeEventId,prices})})
      showToast(tDashRef.current('toast.pricesSaved'))
    }catch{showToast(tDashRef.current('toast.pricesSaveFailed'),'error')}
    finally{
      setPriceSaving(false);setPriceEditing(false);setPricePending({});setPriceDrafts({})
      setPriceTick(t=>t+1)
    }
  },[activeEventId,pricePending,eventOwnPrice,eventCharged,truckMenu,token,showToast,cancelPriceEdit])

  /* ══ 🔴 THE EVENT TYPE IN THE DARK HEADER, AND THE PICKER BEHIND `Manage event ▾` ════════════════
   * Both replace rows the deleted "This event" card held. The type belongs in the header because it
   * is what the event IS — the same place its status and its venue are — not a setting among settings.
   *
   * 🔴 STANDARD RENDERS `null`. See the note at the render site: "Standard" on every bar would be a
   * word carrying no information, in the one strip where space is scarce.
   * ⚠️ PRIVATE IS `is_private`, THE EVENT'S OWN COLUMN, never the type row — `is_private` is the
   * visibility source of truth and can be true while the type is still being read (§73.1).
   * ⚠️ `?? false` BECAUSE THE COLUMN MAY BE ABSENT on a payload served before 20261014 is applied;
   * absent means not private, which is every event today. */
  /** The operator's own name for a private event, or null. ⚠️ `privateDisplayName` is the ONE
   *  formatter — a blank name degrades to the generic label in one place, not three. */
  const privateName=eventIsPrivate
    ?(()=>{const n=privateDisplayName((activeEvent as {private_name?:string|null}|null)?.private_name)
      return n===PRIVATE_PUBLIC_NAME?null:n})()
    :null

  const headerEventType=(()=>{
    if(!activeEvent)return null
    /* ⛔ NOTHING FOR A PRIVATE EVENT (5 October 2026, Dominic). The TITLE says "🔒 <name> — Private
     * event" now, so a second lock beside Live / Not started would be the same fact twice in the
     * strip where space is scarcest. A CUSTOM type still gets its label here, because its title is
     * still the venue. */
    if(eventIsPrivate)return null
    if(!eventType)return null
    /* ⚠️ THE DOT'S COLOUR IS `colourFor(index in the truck's list)` — the SAME derivation the grid and
     * the Add event pill row use, so one type is one colour everywhere. A type that has left the list
     * (deleted while this page was open) falls back to Standard's grey rather than throwing. */
    const idx=eventTypeList.findIndex(t=>t.id===eventType.id)
    return(
      <span className="flex-shrink-0 flex items-center gap-1.5 text-xs font-medium text-slate-300">
        <span aria-hidden className="w-2 h-2 rounded-full" style={{background:idx>=0?colourFor(idx):STANDARD_COLOUR}}/>
        {eventType.name}
      </span>
    )
  })()

  /* The type picker, opened from `Manage event ▾`. `null` = Standard. */
  const[typePicker,setTypePicker]=useState(false)
  const[typePending,setTypePending]=useState<string|null|undefined>(undefined)
  const[typeClearOwn,setTypeClearOwn]=useState(false)
  const[typeBusy,setTypeBusy]=useState(false)

  /* ── 🔴 THE ONE WRITE, AND IT IS THE EXISTING `assign` ACTION ───────────────────────────────────
   * Identical to what the deleted card sent, including `clearOwn` — "Clear my changes and use <type>
   * exactly", which is the ONLY remaining home of the card's "Reset to <type>".
   * ⚠️ A FULL RE-SEED, NOT A LIVE REFETCH. The type is CONFIG and the live poll deliberately never
   * re-seeds config, so a switch would not show until the next forced seed. `fetchAll(pin, true)` is
   * the seeding call. ⚠️ AND THE PRICE COLUMN RE-READS TOO: a different type means different prices,
   * and the column's own read is not on the poll either. */
  const assignEventType=useCallback(async(typeId:string|null,clearOwn:boolean)=>{
    if(!activeEvent)return
    setTypeBusy(true)
    try{
      await staffFetch('/api/event-types',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,action:'assign',eventId:activeEvent.id,typeId,clearOwn})})
      await fetchAll(pin,true)
      setPriceTick(t=>t+1)
      setTypePicker(false);setTypePending(undefined);setTypeClearOwn(false)
    }finally{setTypeBusy(false)}
  },[activeEvent,token,fetchAll,pin])

  // ── DEMO — IS THERE A LIVE BOARD? ────────────────────────────────────────────────────────────────
  // 🔴 DEFINED HERE, ABOVE THE EARLY RETURNS, BECAUSE A HOOK READS IT (the auto-restart effect below).
  // It used to live down in the render body; it cannot any more — `if(loading)return …` sits between,
  // and a hook after a conditional return is "Rendered more hooks than during the previous render".
  //
  // 🔴 IT NO LONGER REQUIRES `activeEvent`, AND THAT IS THE WHOLE FIX. The old predicate was
  // `isDemo && activeEvent && (closed || past end_time)`, so it could only fire when an event was
  // RESOLVED — and the one state that matters most resolves to nothing at all:
  //   /api/events/manage?upcoming=true applies `.gte('event_date', today)`, so a demo built on Saturday
  //   and opened on Monday returns ZERO events. upcomingEvents is empty, activeEvent is null, the first
  //   clause is false, and the visitor gets "No event selected" with a picker that has nothing in it.
  //   A dead end, and the only demo state a prospect is actually likely to arrive in.
  // Inverting it — "ended unless something is LIVE" — covers no-event, closed and elapsed with one rule.
  //
  // `eventsLoaded` is the guard that makes the inversion safe: before the first successful events read
  // there is no evidence either way, and "no evidence" must never read as "no event".
  // A demo event that has not STARTED yet counts as LIVE, not ended — nothing is dead, it is pending.
  // (demoEventWindow floors the start to the half hour so it is always <= now, but a predicate that
  // wipes a board because it starts in four minutes would be wrong regardless of reachability.)
  const demoBoardLive=!!(activeEvent&&activeEvent.status!=='closed'&&!(
    activeEvent.event_date&&activeEvent.end_time&&
    Date.now()>instantOfLocal(activeEvent.event_date,activeEvent.end_time,dashTz)
  ))
  // Venue-local comparison via the event's own date + end_time, matching how every other surface reads
  // these columns — they are wall-clock, not UTC.
  // 🔴 `isDemo` IS THE OPERATOR FIREWALL. Gusto's dashboard has isDemo===false, so this is permanently
  // false there and neither the card nor the effect below can ever render or run on a real truck.
  const demoServiceEnded=!!(isDemo&&eventsLoaded&&!demoBoardLive)

  // ── DEMO — FIRST OPEN (T2) ───────────────────────────────────────────────────────────────────────
  // 🔴 THE NOT-LIVE TRIGGER BELOW CANNOT EXPRESS THIS, WHICH IS WHY THERE ARE TWO.
  // An outreach demo built at 10:00 and opened by the prospect at 10:40 has a LIVE 10:00–13:00 event, so
  // `demoServiceEnded` is false and T1 correctly stands down — and the prospect's first impression is a
  // board whose orders have been running late for forty minutes. The original requirement was that the
  // FIRST open produces a service starting from the visitor's own moment, whatever the time; "there is
  // no live event" is a different question and answering it well does not answer this one.
  //
  // 🔴 THE LATCH IS SERVER-SIDE, AND IT HAS TO BE. localStorage carries T1's reload guard perfectly well
  // and cannot carry this one: a prospect who opens the link on their phone and then on their laptop is
  // one person opening one demo once, and two browsers hold two stamps. `demo_sessions.first_opened_at`
  // is claimed with a conditional UPDATE inside /api/demo/restart (see claimDemoFirstOpen) — the client
  // never decides, it only asks.
  //
  // WHAT THIS READS IS A CACHE, NOT THE DECISION: `first_opened_at` from /api/dashboard tells us whether
  // it is worth asking at all. The server re-checks atomically, so a stale null here costs one POST that
  // answers `skipped: already-opened`, never a second restart.
  //
  // ⚠️ ANONYMOUS DEMOS ARE EXCLUDED BY `discovery_truck_id`, and the exclusion is enforced in the SQL
  // predicate rather than here. A landing-page demo is navigated to the instant it is provisioned
  // (DemoUpload's `window.location.assign`), so its board was seeded against the same clock its visitor
  // is reading it on; restarting would delete the orders they just watched appear.
  //
  // ⚠️ `!isAdmin` IS FOLDED INTO THE PREDICATE RATHER THAN CHECKED INSIDE THE EFFECT, so an admin simply
  // never has a pending first open and the effect falls straight through to T1 — no state write, and an
  // admin previewing a DEAD demo still gets the not-live restart they should get.
  // demo-kitchen-3: never in the walkthrough — its own open (/api/demo/walkthrough) made the service live and claimed the first open.
  const demoFirstOpenPending=!!(isDemo&&!inWalk&&!isAdmin&&demoSession&&demoSession.discovery_truck_id&&!demoSession.first_opened_at)
  // ── 🔴 WHILE A DEMO IS BEING SET UP, NOTHING OF THE OLD BOARD IS SHOWN (14 October 2026) ──────────────
  // OBSERVED (Dominic, Chrome): the first open showed "This service has ended", then the page refreshed onto
  // the new event — and the new board said "That's exactly how a real order lands". Both came from the OLD
  // board being live on screen while its replacement was built:
  //   • the ended card and the old orders were drawn under a restart that was already in flight;
  //   • DemoLoopComplete recorded its "already on the board" baseline from orders ARRIVING mid-restart, so
  //     the rest of the freshly seeded orders read as the visitor's own and the prompt fired.
  // So while the first-open claim is unanswered, or any restart is in flight, the screen shows one
  // "Setting up your demo…" panel, the ended card, the welcome and the loop-complete prompt stand down, and
  // the prompt's baseline is not written. The page reloads onto the new board when the restart succeeds; a
  // declined claim (an admin, an already-opened link) clears it at once.
  const demoSettingUp=!!(isDemo&&(restarting||(demoFirstOpenPending&&!firstOpenChecked)))

  // ── DEMO — AUTO-RESTART ON LOAD ──────────────────────────────────────────────────────────────────
  // A prospect who opens a demo link two days after it was built should land on a working service, not
  // on a card asking them to press something. The card stays (it is the fallback when this cannot run);
  // this just presses it for them, once.
  //
  // 🔴 A CLIENT-SIDE POST, AFTER THE PAGE HAS LOADED, AND DELIBERATELY NOT A GET SIDE EFFECT.
  // /dashboard/<token> and GET /api/dashboard write NOTHING, and that must stay true: mail and
  // messaging platforms fetch every link in a message at SEND time, so a GET that re-provisions would
  // consume the fresh service before the prospect ever clicked. (/api/demo/return is exactly that GET,
  // which is why this does not route through it — it also deletes by event_date only and rewrites
  // expires_at.) This posts to /api/demo/restart, which is the same triple-guarded handler the button
  // already uses, through the same `startNewService`.
  //
  // 🔴 THREE GUARDS, BECAUSE ONE IS NOT ENOUGH:
  //   1. `autoRestartFiredRef` — synchronous, once per PAGE LOAD. The effect re-runs on every render,
  //      including the ones the 60-second `fallbackInterval` poll causes; the deleted demo roll fired
  //      on that poll and this must never repeat it.
  //   2. `restartingRef` — the button's own in-flight latch, shared, so a click and this cannot race.
  //   3. `hg_demo_autorestart_<token>` in localStorage — the only guard that survives a RELOAD, which
  //      `startNewService` performs on success. Without it a demo restarted at 23:58 (window clamped to
  //      23:59) would come back ended, restart, reload, and loop. Also the cross-TAB guard: the stamp is
  //      CLAIMED BEFORE the POST, so a second tab loading a moment later sees it and stands down.
  // The BUTTON is deliberately NOT gated by (3) — a visitor who presses "Start a new service" means it,
  // whatever happened automatically a minute ago.
  //
  // ── ORDER: T2 IS ASKED FIRST, AND ONLY ONE RESTART MAY FIRE PER LOAD ─────────────────────────────
  // T2 runs before T1 because its question is narrower and its answer is authoritative: if this is the
  // first open, the board is being rebuilt regardless of whether the current one is live, so evaluating
  // "is it live?" first would be asking a question whose answer cannot change the outcome. When T2
  // declines, `firstOpenChecked` flips and this effect re-runs so T1 gets its turn on the same load.
  // Both paths funnel through `startNewService`, whose `restartingRef` is a single synchronous latch —
  // so even if both conditions were somehow true at once, the second call returns immediately.
  useEffect(()=>{
    // demo-kitchen-3: no automatic restart in the walkthrough — it would wipe the visitor's order (the walkthrough restarted already).
    if(!isDemo||inWalk)return
    if(restartingRef.current)return

    // ── T2 — FIRST OPEN ───────────────────────────────────────────────────────────────────────────
    if(demoFirstOpenPending&&!firstOpenChecked){
      if(firstOpenAttemptedRef.current)return          // this load already asked; wait for the answer
      // ⚠️ THE CLIENT-SIDE ADMIN CHECK (folded into demoFirstOpenPending above) IS AN OPTIMISATION, NOT
      // THE GUARD. `isAdmin` is resolved asynchronously by the /api/auth/me effect and is `false` for the
      // first moments of every load, so relying on it alone would let Dominic's own preview consume the
      // prospect's first open in the race. /api/demo/restart runs verifyAdmin server-side and refuses the
      // claim there; the client check only spares an admin a pointless round trip once that answer has
      // arrived — and if the POST already went out, the server's refusal is what actually protects it.
      firstOpenAttemptedRef.current=true
      void (async()=>{
        const restarted=await startNewServiceRef.current?.({claimFirstOpen:true})
        // Declined (already opened on another device, an admin session, an anonymous demo, or the column
        // is not there yet) → let T1 evaluate this same load. On a real restart the page reloads and
        // nothing after this matters.
        if(!restarted)setFirstOpenChecked(true)
      })()
      return
    }

    // ── T1 — NO LIVE EVENT ────────────────────────────────────────────────────────────────────────
    if(!demoServiceEnded)return                       // includes !eventsLoaded
    if(autoRestartFiredRef.current)return
    let claimed=false
    try{
      const key=`hg_demo_autorestart_${token}`
      const last=Number(localStorage.getItem(key)||'0')
      if(Number.isFinite(last)&&last>0&&Date.now()-last<AUTO_RESTART_COOLDOWN_MS){
        autoRestartFiredRef.current=true              // a very recent attempt — leave the card to the visitor
        return
      }
      localStorage.setItem(key,String(Date.now()))    // CLAIM FIRST, then act
      claimed=true
    }catch{/* private mode / quota: (1) and (2) still bound this to once per load */}
    autoRestartFiredRef.current=true
    void claimed
    void startNewServiceRef.current?.()
  },[isDemo,inWalk,demoFirstOpenPending,firstOpenChecked,isAdmin,demoServiceEnded,token])

  // ── 🔴 ANDROID HARDWARE BACK ───────────────────────────────────────────────────────────────────
  // ORDERED INNERMOST FIRST, and the ordering here is z-index, read off the overlays themselves. The
  // four z-[60] modals (finish confirm, edit-ITEM, demo lock) stack over the z-50 ones, and
  // editItemModal specifically opens FROM the editingOrder modal — so it must come first or back
  // would close the order editor underneath and strand the item editor on top of nothing.
  //
  // 🔴 WITH NOTHING OPEN, BACK DOES NOTHING. No entry navigates, and the handler has no fallback. An
  // operator cannot leave the dashboard with a gesture, which is what happened before: router.push had
  // pushed history, canGoBack() was true, and Capacitor navigated the page away with the modal state.
  // ⚠️ editingOrder and editItemModal HOLD AN EDIT IN PROGRESS. They are registered anyway because
  // editingOrder already dismisses on a backdrop tap (`onClick={e=>e.target===e.currentTarget&&
  // setEditingOrder(null)}`), so back is the same existing dismissal by another gesture — and leaving
  // editItemModal OUT would have been worse than including it, per the nesting note above.
  // ⚠️ Dismissing a confirm modal is always its CANCEL arm. Nothing here confirms, submits or cancels
  // an order; every closer is the same setter the modal's own X button calls.
  useAndroidBack([
    [!!editItemModal, () => setEditItemModal(null)],
    // NON-COMMITTING, and FIRST because the finish-time modal stacks highest (z-70 confirm over z-60
    // picker). Back dismisses it without writing — it can never be the thing that changes a finish time.
    // Gated on !busy so a press mid-write cannot unmount the modal while its POST is in flight.
    [!!finishTimeTarget && !finishTimeBusy, () => setFinishTimeTarget(null)],
    [!!finishConfirm, () => setFinishConfirm(null)],
    [!!eventCancelTarget && !eventCancelBusy, () => setEventCancelTarget(null)],
    [showDemoEventLock, () => setShowDemoEventLock(false)],
    [!!editingOrder, () => setEditingOrder(null)],
    [showCancelModal && !!cancellingOrder, resetCancelModal],
    [showRejectModal && !!rejectingOrder, resetRejectModal],
    [showQRFullscreen, () => setShowQRFullscreen(false)],
    [showProfileModal, () => setShowProfileModal(false)],
    [showKDSPicker, () => setShowKDSPicker(false)],
    [showEventMenu && !!activeEvent && !isDemo, () => setShowEventMenu(false)],
    [showPauseModal && !isDemo, () => setShowPauseModal(false)],
    // Above the event menu in this list because it opens FROM it and stacks over it (z-70/z-50).
    [showExtraWaitPicker, () => setShowExtraWaitPicker(false)],
    [showScreenOffWarning, () => setShowScreenOffWarning(false)],
    [showOfflinePausedNotice, () => setShowOfflinePausedNotice(false)],
  ])

  // ── 🔴 KITCHEN TICKET PRINTING — THE ONE MOUNT OF THE PRINT WATCHER ────────────────────────────────
  // MOUNTED HERE AND NOWHERE ELSE. The dedupe record is device-local Capacitor Preferences; there is no
  // print_jobs table and no orders.printed_at, so a SECOND mounted watcher does not race this one, it
  // duplicates it — two devices at one event would each print every ticket, at the same moment, because
  // the trigger mode is truck-level and both agree on when a ticket is due. DO NOT MOUNT ON THE KDS.
  // ⚠️ CLIENT-SIDE, AND THAT IS A KNOWN LIMIT, NOT AN OVERSIGHT: the watcher is a 20s interval inside this
  // page. Backgrounding the app suspends it (Info.plist declares NO UIBackgroundModes), and navigating to
  // the KDS unmounts this page and stops it. Keep-awake holds the SCREEN on, not the app foregrounded.
  // Nothing is lost by that — an order that did not print is still DUE and prints on the next tick once
  // this screen is live again — but tickets do not appear while the dashboard is not on screen.
  // 🔴 THE PLAN GATE IS THE SAME PREDICATE THE SETTINGS CARD USES, resolved once here and passed down, so
  // the card and the watcher can never disagree about whether this truck may print.
  const canPrintTickets = features.can('ticket_printing')
  const printing = usePrinting({
    token,
    orders,
    truck,
    event: activeEvent,
    payments,
    heldAuthorisations,
    canPrint: canPrintTickets,
    mode: truck?.print_trigger_mode==='on_confirmed' ? 'on_confirmed' : 'lead_time',
  })

  // The SAME resolver every other consumer uses — the dashboard's own reads (the toggle's position and
  // the collected/undo toast wording) must agree with the card and the server.
  /* 🔴 THE TYPE IS PASSED HERE TOO, AND IT HAS TO BE. The server resolves `takesCash` through the same
   * function with the same type (paidStepFor, app/api/dashboard/action/route.ts), so leaving it out
   * here would show the operator one cash setting while every collect and undo-collect used another —
   * the exact divergence resolvePaidStep exists to make impossible.
   * ⚠️ `showPaidStep` AND `completionPresses` ARE UNAFFECTED: a type does not set them. */
  /* ⚠️ THE VAN IS THE FOURTH ARGUMENT NOW. `resolvePaidStep` resolves
   * event ?? type ?? VAN ?? truck, and this is the one place on this page that calls it — the order
   * cards and the Add Order panel are handed `vanTakesCash` as a prop and call the SAME function. */
  const {showPaidStep:effectivePaidStep,takesCash:effectiveTakesCash,completionPresses:effectiveCompletionPresses}=resolvePaidStep(truck,activeEvent,eventType,vanTakesCash)
    ??(selectedEventId&&lastActiveEventRef.current?.id===selectedEventId?lastActiveEventRef.current:null)
  if(resolvedEvent)lastActiveEventRef.current=resolvedEvent

  // AMBER-DUE sound: ding ONCE when an active order first crosses ok→warn (getCombinedUrgency), iff master
  // (soundEnabled, per-device) && per-truck config.order_due. Runs on a 15s tick (like the card's own colour
  // tick), with a per-order_key previous-urgency map so it fires once per transition, not every tick, and
  // only for pending/confirmed orders (cooking/ready are already being handled — no "start now" alert).
  // Uses the SAME urgency inputs as OrderCard (resolveCollectionTime + prep-aware cookAmberLeadMins) so the
  // sound matches the card colour exactly. Default OFF (can get chatty). NOTE: fires from a TIMER, not a
  // click, so it's silently dropped until the audio context is gesture-unlocked (the Settings UI says so).
  useEffect(()=>{
    const cfg=soundCfg
    if(!soundEnabled||!authenticated||!cfg.order_due) return
    const scan=()=>{
      const seen=new Set<string>()
      for(const o of orders){
        // 'modified' JOINS THE SCAN. An edited order is still an order somebody is waiting for, and it was
        // being skipped AND having its remembered urgency deleted — so an edit permanently silenced that
        // order's due alert, on the one surface an operator relies on to hear about lateness.
        if(o.status!=='pending'&&o.status!=='confirmed'&&o.status!=='modified'){ prevUrgencyRef.current.delete(o.order_key); continue }
        seen.add(o.order_key)
        const slotDt=resolveCollectionTime(o,activeEvent,dashTz)
        const lead=cookAmberLeadMins(getOrderCookSecs(o.items,itemCategoryMap,catConfigs))
        const u=getCombinedUrgency(slotDt,o.created_at,lead)
        const prev=prevUrgencyRef.current.get(o.order_key)
        // Only a REAL transition into warn from a known ok/new fires — never on first sight of an
        // already-amber order (load / card remount), never on warn→late re-entries.
        if((prev==='ok'||prev==='new')&&u==='warn') playOrderDue()
        prevUrgencyRef.current.set(o.order_key,u)
      }
      for(const k of Array.from(prevUrgencyRef.current.keys())) if(!seen.has(k)) prevUrgencyRef.current.delete(k)
    }
    scan()
    const id=setInterval(scan,15000)
    return()=>clearInterval(id)
  },[orders,authenticated,soundEnabled,soundCfg,activeEvent,catConfigs,itemCategoryMap,dashTz])

  // OFFLINE-AWARE capacity for the day-load strip (Piece 1). ONLINE / no optimistic orders → returns the
  // server `slots` UNCHANGED (deviceQueuedOrders is ONLY ever populated by an OFFLINE create, so online this
  // is a no-op returning the same reference — the online path is byte-identical). OFFLINE with optimistic
  // orders → fold THEIR oven occupancy into the frozen server occupancy and re-run the SAME buildSlotIndicators
  // the strip's tone/label already come from, overlaying tone/label. Mirrors the server buildUnitsFromOrders
  // EXACTLY: ct = order.slot || eventStart → window key (timeMap[ct]||ct); normaliseOrderLines +
  // orderItemsToQtyByCat + mergeQtyByCat; event-scoped. Auto-reverts to server truth once the orders sync +
  // prune. Advisory OFFLINE view — the server stays authoritative on reconnect; oversell detection is Piece 2.
  // Advisory occupancy (window→qtyByCat), rebuilt FROM ORDERS via the SHARED buildOfflineOccupancy — used by
  // BOTH the day strip (displaySlots) AND the Add-Order picker (offlineCapacity prop below), so the two can't
  // diverge. Safe (try/catch → {}). Folds server orders + not-yet-synced offline creates, overlay-aware.
  const offlineOccupancy=useMemo<Record<string,Record<string,number>>>(()=>{
    try{
      if(!activeEvent||!Array.isArray(slots)||slots.length===0)return {}
      return buildOfflineOccupancy({
        slots,
        serverOrders:Array.isArray(orders)?orders:[],
        queuedOrders:deviceQueuedOrders,
        statusFor:(o)=>statusOverlay.get((o as {order_key:string}).order_key)?.status??(o as {status?:string}).status,
        eventId:activeEvent.id,
        eventStart:activeEvent.start_time||'',
        itemCategoryMap:itemCategoryMap||{},
      })
    }catch{return {}}
  },[slots,orders,deviceQueuedOrders,statusOverlay,activeEvent,itemCategoryMap])
  // The slots the breach detector flagged as STRICTLY OVER, as a lookup for the strip's marker. It is
  // the detector's OWN OUTPUT (`capacityBreaches` from /api/dashboard) — no second predicate, no API
  // change, and the banner and the marker therefore agree by construction rather than by inspection.
  const breachedSlotTimes=useMemo(()=>new Set((capacityBreaches||[]).map(b=>b.collection_time)),[capacityBreaches])
  const displaySlots=useMemo(()=>{
    // FAIL-SAFE: the capacity STRIP must NEVER crash the dashboard. Any not-yet-loaded input OR any thrown
    // error → return the plain server `slots` (the online/normal path). Worst case the strip shows
    // server-only state; it can never take the page down.
    try{
      if(!Array.isArray(slots)||slots.length===0)return slots
      // ONLINE-SAFETY GATE (critical): recompute ONLY when the device holds offline changes — offline CREATES
      // (deviceQueuedOrders) OR offline STATUS changes (statusOverlay, the sticky offline overlay). Both are
      // populated ONLY offline, so online BOTH are empty → return server `slots` UNCHANGED (byte-identical live
      // path; the client recompute can never affect the online strip, and divergence stays offline-only).
      const hasOfflineChanges=deviceQueuedOrders.length>0||statusOverlay.size>0
      if(!hasOfflineChanges||!activeEvent)return slots
      if(!serverCatConfigs||Object.keys(serverCatConfigs).length===0)return slots  // engine inputs not loaded yet → server slots
      // FROM-ORDERS occupancy comes from the shared offlineOccupancy memo (same fold the picker uses) — then
      // re-run the SAME buildSlotIndicators, overlaying tone/label. Advisory; server-authoritative on reconnect.
      const merged=offlineOccupancy
      const[h,m]=(activeEvent.start_time||'0:0').split(':').map(Number)
      const eventStartMins=(h||0)*60+(m||0)
      // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT: the engine is handed its times on the extended clock ("00:15" → "24:15") and
      // read back by the same key (toEngineClock, lib/event-window.ts). It is the identity for any other event.
      const to=(t:string)=>toEngineClock(t,activeEvent.start_time,activeEvent.end_time)
      const engSlots=slots.map(s=>({...s,collection_time:to(s.collection_time),production_slot:to(s.production_slot),...(s.production_window_key?{production_window_key:to(s.production_window_key)}:{})}))
      const engMerged=Object.fromEntries(Object.entries(merged).map(([k,v])=>[to(k),v]))
      const ind=buildSlotIndicators(engSlots,engMerged,serverCatConfigs,kitchenCapacity,eventStartMins,categoryOrder||[],capacityWindowMins,truckIntervalMins,serverReservations.map(r=>({...r,slot:to(r.slot)})),batchReservationsOn)
      return slots.map(s=>({...s,tone:ind.get(to(s.collection_time))?.tone??s.tone,label:ind.get(to(s.collection_time))?.label??s.label}))
    }catch(e){
      console.warn('[displaySlots] offline capacity recompute failed — using server slots',e)
      return slots
    }
  },[slots,offlineOccupancy,deviceQueuedOrders,statusOverlay,activeEvent,serverCatConfigs,kitchenCapacity,categoryOrder,capacityWindowMins,truckIntervalMins,serverReservations,batchReservationsOn])

  // Cached, ADVISORY capacity for the Add-Order picker when /api/slots is unavailable (offline). Same inputs
  // the day strip uses (SW-cached /api/dashboard) + the SHARED offlineOccupancy fold, scoped to the active
  // event. The panel derives its capacityInputs from this when its own fetch left them null → lights instead
  // of bare times, and they DRAIN LIVE as offline orders queue (offlineOccupancy re-folds). null when unresolved.
  const offlineCapacity=useMemo(()=>{
    if(!activeEvent||!Array.isArray(slots)||slots.length===0)return null
    const[h,m]=(activeEvent.start_time||'0:0').split(':').map(Number)
    return {
      eventId:activeEvent.id,
      slots,
      productionSlotUnits:offlineOccupancy,
      kitchenCapacity,
      capacityWindowMins,
      intervalMins:truckIntervalMins,
      eventStartMins:(h||0)*60+(m||0),
      catConfigs:serverCatConfigs,
      reservations:serverReservations,          // P1/P3 — so the offline picker admits exactly as the server would
      batchReservations:batchReservationsOn,
    }
  },[activeEvent,slots,offlineOccupancy,kitchenCapacity,capacityWindowMins,truckIntervalMins,serverCatConfigs,serverReservations,batchReservationsOn])

  // STOCK ↔ ORDERS (offline): fold offline-order consumption into the displayed orders_count so remaining
  // ticks down as the operator takes orders offline. EXACTLY-ONCE: only offline orders NOT yet in server
  // `orders` (dedup by order_key), event-scoped, and NOT cancelled/rejected (overlay status). On sync the
  // server's own decrement covers the same orders and they prune from deviceQueuedOrders → the fold empties →
  // no double-decrement. FAIL-SAFE: any error → empty maps (display falls back to server orders_count).
  const{offlineConsumedByItem,offlineConsumedByCat}=useMemo(()=>{
    const byItem=new Map<string,number>(); const byCat=new Map<string,number>()
    try{
      if(deviceQueuedOrders.length===0)return{offlineConsumedByItem:byItem,offlineConsumedByCat:byCat}
      const syncedKeys=new Set((Array.isArray(orders)?orders:[]).map(o=>o.order_key))
      for(const o of deviceQueuedOrders){
        if(!o||syncedKeys.has(o.order_key))continue
        if(stockEventId&&(o as {event_id?:string|null}).event_id!==stockEventId)continue
        const status=statusOverlay.get(o.order_key)?.status??(o as {status?:string}).status
        if(status==='cancelled'||status==='rejected')continue                       // not placed → doesn't consume
        const lines=normaliseOrderLines((o.items as Array<{name:string;quantity:number|string}>)||[],(o as {deals?:Array<{slots?:Record<string,unknown>}>|null}).deals)
        for(const l of lines){
          const name=l.name; const qty=Number(l.quantity)||0
          if(!name||qty<=0)continue
          byItem.set(name,(byItem.get(name)||0)+qty)
          const c=(itemCategoryMap||{})[name]; if(c)byCat.set(c,(byCat.get(c)||0)+qty)
        }
      }
    }catch(e){console.warn('[stock] offline consumption fold failed — server counts only',e);return{offlineConsumedByItem:new Map<string,number>(),offlineConsumedByCat:new Map<string,number>()}}
    return{offlineConsumedByItem:byItem,offlineConsumedByCat:byCat}
  },[deviceQueuedOrders,orders,statusOverlay,stockEventId,itemCategoryMap])

  // Amount helpers for the render below: the menu in the TRUCK's format, an order in ITS own.
  const truckAmount=(major:number)=>formatMajorOrBare(major,truck?.money,'dashboard menu')
  const amountFor=(o:Order|null|undefined)=>(major:number)=>formatMajorOrBare(major,orderMoney(o,truck?.money),'dashboard order')
  // ── demo-kitchen-3: THE WALKTHROUGH'S TWO HOOKS (inert unless `walk`, i.e. a demo token + the prop) ───────────────────────────
  // 1 · the visitor's orders and statuses, so the walkthrough's guide moves on and its step 3 shows the moment a button lands;
  // 2 · a refetch when the walkthrough says another order was placed (the board's own poll is slower than a demo wants).
  const walkStatusKey=inWalk?orders.map(o=>`${o.order_key}:${o.status}`).join('|'):''
  useEffect(()=>{
    if(!walk?.onOrders)return
    walk.onOrders(walkStatusKey?walkStatusKey.split('|').map(p=>{const i=p.lastIndexOf(':');return{orderKey:p.slice(0,i),status:p.slice(i+1)}}):[])
  },[walk,walkStatusKey])
  const walkRefresh=walk?.refreshSignal??0
  useEffect(()=>{if(inWalk&&walkRefresh>0)void fetchAllRef.current()},[inWalk,walkRefresh])
  if(loading)return<div className="min-h-screen bg-slate-50 flex items-center justify-center"><p className="text-slate-400 animate-pulse font-medium">{tDash('gate.loading')}</p></div>
  // 🔴 NON-NAVIGATING INSIDE THE NATIVE SHELL (2.1 completeness, 14 August 2026) — SAME MECHANISM AS
  //    components/shared/AppHeader.tsx:86-115, deliberately not a second approach.
  //    href="/" is the Village Foodie DISCOVERY MAP (app/page.tsx), not a HatchGrab page. This screen
  //    offers exactly ONE affordance and nothing else, so in the app an operator hitting an error tapped
  //    the only thing on offer and landed in a different product with no back button and no way home.
  //    Worse than the header case, where it was one of several ways out.
  //    ⚠️ The label already disagreed with the destination: _brand reads "HatchGrab" on a hatchgrab
  //    hostname while the href goes to Village Foodie. The label is computed; the href was not.
  //    🔴 DISPLAY-ONLY. Same text, same classes, same position. Nothing an operator can DO changes.
  //    ⚠️ WEB IS BYTE-IDENTICAL: isNativeApp() is Capacitor.isNativePlatform(), false in every browser,
  //    so a browser renders the <Link> branch — the same element it always did.
  //    ⚠️ isNativeApp() IS CALLED DIRECTLY WITH NO `mounted` FLAG, AND THAT IS SAFE HERE — the loading
  //    early-return on the line above starts `true` (:265), so this block never appears in server output
  //    nor on the first client frame. The same property manual section 40 records for the manage page.
  //    🔴 IF THAT EARLY-RETURN EVER GOES, THIS BECOMES A HYDRATION MISMATCH.
  //    ⚠️ NOT repointed at /app: that is the cold-launch route and it is unverified. AppHeader declined
  //    the same substitution for the same reason — a link landing somewhere unproven is not an
  //    improvement on a link landing somewhere wrong.
  //    ⚠️ KNOWN RESIDUAL, REPORTED NOT DECIDED: the native branch keeps the arrow and the link styling,
  //    because matching AppHeader exactly means keeping the children identical. It therefore reads as a
  //    control that does nothing, which the 2.1 rule calls a defect. It is still strictly better than the
  //    trap it replaces (tapping now does nothing instead of stranding you in another product), but the
  //    alternative — render nothing at all in the app — is a one-line change and is Dominic's call.
  // ── R3 — 🔴 THE ERROR GATE IS NO LONGER FATAL TO A BOARD THAT ALREADY LOADED. ──────────────────
  // The orders were never lost on 1 September. They sat in React state behind THIS gate, which returned
  // the access-denied screen above the board. The failure was a display decision, not data loss.
  // `error` is now only set for a never-authenticated session (R2) or an authoritative 401, so gating
  // on `!authenticated` renders the full-page error exactly when it is the truth and never otherwise.
  if(error&&!authenticated){return<div className="min-h-screen bg-slate-50 flex items-center justify-center px-4"><div className="text-center"><p className="text-slate-900 font-bold text-lg mb-2">{tDash('gate.accessDenied')}</p><p className="text-slate-500 text-sm">{error==='invalidAccessLink'?tDash('gate.invalidAccessLink'):error}</p>{/* app-fixes-2: a way forward — /login is the login page on the web AND in the app (docs/app-fixes-2-report.md §2). android-1-1: it is the ONLY way forward; the "← HatchGrab" line under it (a link home on the web, inert in the app) is gone. */}<div className="mt-5"><Link href={loginHrefBackHere()} data-gate-next="login" className="inline-block bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm px-5 py-2.5 rounded-xl">{tForgotGate('back')}</Link></div></div></div>}
  // 🔴 NOTHING LOADED AND NOTHING SAVED — SAY SO, AND SAY WHAT TO DO ABOUT IT.
  // Reached only when a first load failed AND this device has no truck snapshot. Deliberately NOT the
  // "Access denied" screen above: that one is a verdict on the credential and this is not — the link is
  // fine, we simply could not reach anything and have nothing stored to fall back on.
  // ⚠️ It is a DEAD END BY DESIGN. Showing the shell with an empty menu would invite the operator to
  // start composing an order they cannot finish.
  if(boardUnavailable&&!truck)return(
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-6">
      <div className="text-center max-w-sm">
        <p className="text-slate-900 font-bold text-lg mb-2">{tDash('gate.cantTakeOrders')}</p>
        <p className="text-slate-600 text-sm">{tDash('gate.noOrdersSaved')}</p>
        <p className="text-slate-500 text-sm mt-2">{tDash('gate.openOnceOnline')}</p>
      </div>
    </div>
  )
  if(requiresPin&&!authenticated)return(
    <div className="min-h-screen bg-slate-900 flex items-center justify-center px-4">
      <div className="bg-slate-800 rounded-2xl p-8 max-w-sm w-full text-center">
        <div className="text-4xl mb-4">🔒</div>
        <h2 className="text-white font-black text-xl mb-2">{tDash('pin.title')}</h2>
        <p className="text-slate-500 text-sm mb-6">{tDash('pin.hint')}</p>
        <input type="number" maxLength={4} value={pinInput} onChange={e=>setPinInput(e.target.value.slice(0,4))} onKeyDown={e=>e.key==='Enter'&&submitPin()} placeholder="• • • •" className="w-full text-center text-2xl font-black tracking-widest bg-slate-700 text-white rounded-xl px-4 py-3 mb-3 focus:outline-none focus:ring-2 focus:ring-orange-500 border border-slate-600"/>
        {pinError&&<p className="text-red-400 text-sm mb-3">{pinError}</p>}
        <button onClick={submitPin} className="w-full bg-orange-600 text-white font-black py-3 rounded-xl hover:bg-orange-700">{tDash('pin.unlock')}</button>
      </div>
    </div>
  )

  const recentlyClosed=!!(activeEvent?.status==='closed'&&activeEvent.closed_at&&Date.now()-new Date(activeEvent.closed_at).getTime()<10*60*1000)

  // DEMO — `demoServiceEnded` and the auto-restart that consumes it are DEFINED ABOVE THE EARLY
  // RETURNS (beside `activeEvent`), because a hook reads them. See the block there.

  // ── DEMO — THE "service has ended" CARD, DEFINED ONCE AND RENDERED IN TWO PLACES ────────────────
  // 🔴 ONE DEFINITION, DELIBERATELY. The orders tab has two mutually exclusive arms — `activeEvent` and
  // `!activeEvent` — and the restart has to be reachable from BOTH: the elapsed/closed case resolves an
  // event, the no-event case (a demo whose only event is past-dated, so /api/events/manage?upcoming=true
  // never returns it) resolves nothing. Copying the JSX into both arms is how the two copies drift, and
  // this card is the demo's only route out of a dead board.
  // Null for an operator truck and for a live demo, so `{demoEndedCard}` is a no-op on both.
  const demoEndedCard=demoServiceEnded&&!demoSettingUp?(
                <div className="bg-white border-2 border-slate-300 rounded-2xl px-4 py-4 mb-4 shadow-sm text-center">
                  <p className="text-base font-black text-slate-900">{tDash('demo.endedTitle')}</p>
                  {/* demo-kitchen-4: the walkthrough says only "This service has ended" and the button — not the longer explanation. */}
                  {!inWalk&&<p className="text-sm text-slate-600 mt-1">
                    {tDash('demo.endedBody')}
                  </p>}
                  {/* ⚠️ WRAPPED, NOT PASSED DIRECTLY. `startNewService` now takes an options object, and
                      React would hand the click event straight into it — so the button would be sending a
                      MouseEvent where `claimFirstOpen` is read. The wrapper also guarantees the BUTTON
                      never claims the first open: pressing it is a deliberate restart, not a first view. */}
                  <button type="button" onClick={()=>{void startNewService()}} disabled={restarting}
                    className="mt-3 bg-orange-600 hover:bg-orange-700 disabled:opacity-40 text-white text-sm font-black px-5 py-2.5 rounded-xl shadow-sm">
                    {restarting?tDash('demo.settingUp'):tDash('demo.startNew')}
                  </button>
                  {restartError&&<p className="text-sm text-red-600 mt-2">{restartError}</p>}
                </div>
  ):null

  // Sort ascending by RESOLVED collection time (Manual s.6/s.9): null-slot ASAP
  // orders resolve to the event-date-aware ASAP base, so they interleave with
  // timed orders instead of always sorting last. order_key is the stable
  // tiebreaker only — never the ordering key (Manual s.18a).
  const sortByTimeThenId=(a:Order,b:Order)=>{
    const aDt=resolveCollectionTime(a,activeEvent,dashTz)?.getTime()??Number.POSITIVE_INFINITY
    const bDt=resolveCollectionTime(b,activeEvent,dashTz)?.getTime()??Number.POSITIVE_INFINITY
    if(aDt!==bDt) return aDt-bDt
    // Same collection time → first PLACED wins (creation order), not the random order_key UUID —
    // otherwise a later order could jump ahead of an earlier one at the same time (looks like a bug).
    return new Date(a.created_at).getTime()-new Date(b.created_at).getTime()
  }
  // Orders arrive already event-scoped from /api/dashboard (V6.4). Keep a strict
  // event_id match as a client-side safety net during the brief window between an
  // event switch and its refetch. NULL-event orders are intentionally excluded
  // (the date+van fallback is dropped — it was the same-date multi-event bleed path).
  // Offline-queued walk-ups (deviceQueuedOrders) are prepended for DISPLAY only — the isolated merge never
  // touches `orders`/fetchAll; they clear on the reconnect drain once the synced order arrives from server.
  // Per-order reconciliation: drop any optimistic order whose synced twin has arrived in `orders` (matched on
  // order_key) — kills the M3+3 duplicate AND the duplicate React key. Replaces the old wholesale onSynced
  // clear (which also dropped un-synced optimistic orders).
  const syncedKeys=new Set(orders.map(o=>o.order_key))
  const pendingQueued=deviceQueuedOrders.filter(o=>!syncedKeys.has(o.order_key))
  // FIX 2 — apply the durable offline status overlay (sticky; held until the server reflects it) over the
  // merged orders BEFORE the column split, so an offline-advanced (or offline-cancelled) card moves to the
  // right section and no stale/intermediate read can wipe it. Empty overlay (online) → identity, no change.
  const overlayed=statusOverlay.size
    ?[...pendingQueued,...orders].map(o=>{const ov=statusOverlay.get(o.order_key);return ov?({...o,...ov} as Order):o})
    :[...pendingQueued,...orders]
  const eventOrders=activeEvent
    ?overlayed.filter(o=>o.event_id===activeEvent.id)
    :overlayed
  const pendingOrders=eventOrders.filter(o=>o.status==='pending').sort(sortByTimeThenId)
  // Active in-progress states render as live cards (cooking/ready included — food done/
  // being made, still awaiting collection). otherOrders is a POSITIVE terminal filter, NOT
  // a negative one — so cooking/ready (or any future status) can't silently fall into the
  // Completed section. Mirrors the server's ACTIVE_STATUSES / DONE_STATUSES split.
  const confirmedOrders=eventOrders.filter(o=>['confirmed','modified','cooking','ready'].includes(o.status)).sort(sortByTimeThenId)
  const otherOrders=eventOrders.filter(o=>['collected','cancelled','rejected'].includes(o.status))
  const cancelledCount=otherOrders.filter(o=>o.status==='cancelled').length
  const menuGroups = truckMenu ? Object.fromEntries(groupByCategory(truckMenu.items, truckMenu.categories?.map(c => c.name))) : {}
  const editItemsSubtotal=editItems.reduce((s,i)=>s+i.unit_price*i.quantity,0)
  const editTotal=editOrderBaseline?(()=>{
    const itemDelta=editItemsSubtotal-editOrderBaseline.itemsSubtotal
    const removedOriginalValue=editOrderBaseline.deals.reduce((s,od)=>{
      const stillPresent=editDeals.some(ed=>!ed.isNew&&ed.name===od.name)
      if(stillPresent)return s
      // The value this deal contributed AS PLACED (locked), not its current menu price — see
      // editOrderBaseline. Also includes its slot-modifier surcharges, which the previous
      // current-price lookup silently dropped.
      return s+od.lockedValue
    },0)
    const addedNewValue=editDeals.filter(d=>d.isNew).reduce((s,d)=>{
      const bundle=truckMenu?.bundles?.find(b=>b.name===d.name)
      const modExtra=Object.values(d.slotModifiers||{}).flat().reduce((sm,m)=>sm+m.price,0)
      return s+(bundle?.bundle_price??0)+modExtra
    },0)
    const linear=Math.max(0,editOrderBaseline.total+itemDelta-removedOriginalValue+addedNewValue)
    /* ── 🔴 PHASE 3 SCREENS — AN ORDER WITH TAX, A TIP OR A FEE IS NOT RE-PRICED BY ADDITION ────────────
     * `editOrderBaseline.total` is the GRAND total: adding an item's price to it would leave the tax on
     * the old food, keep a percentage tip at its old amount and double-count nothing the server does. So
     * such an order works out its NEW FOOD the same way, then asks the engine's `chargesForEdit` — the
     * function the server's edit runs — with the order's own snapshot and the truck's rules
     * (`truck.charge_rules`). 🔴 A UK ORDER NEVER TAKES THIS BRANCH: it has no lines and is tax-inclusive,
     * so the sum above is returned exactly as before. */
    const o=editingOrder
    // delivery-1: a delivery order always takes the engine branch, so its charge follows free-from (as the server's edit does).
    const priced=!!o&&!!truck?.charge_rules&&(o.tax_inclusive===false||o.order_type==='delivery'||chargeLinesFor(chargeSourceOf(o as unknown as Record<string,unknown>)).length>0)
    if(!priced||!o)return linear
    // world-countries-1: in the ORDER's currency's minor units (whole yen for JPY), never ×100.
    const cur=(o as {currency?:string|null}).currency??truck?.money?.currency??'GBP'
    const baseFood=o.food_minor!=null?toMajor(o.food_minor,cur):editOrderBaseline.total
    const food=Math.max(0,baseFood+itemDelta-removedOriginalValue+addedNewValue)
    const editRulesNow=rulesFromCheckout(truck!.charge_rules!)
    const foodMinorNow=toMinorUnits(food,cur)
    // france-vat-1: where tax is ADDED, split the edited food by rate exactly as the server's edit will (rate-locked lines keep their
    // stamp). Only when a dish has its own rate or the order already has more than one: otherwise one part, as before.
    const editBook=o.tax_inclusive===false?taxBookFrom(truckMenu?.items??[],cur):null
    const storedRows=Array.isArray((o as {tax_breakdown?:unknown}).tax_breakdown)?((o as {tax_breakdown?:unknown[]}).tax_breakdown as unknown[]).length:0
    const editParts=editBook&&(bookHasOwnRates(editBook)||storedRows>1)?lineTax({
      items:editItems.filter(i=>i.quantity>0),
      deals:editDeals.map(d=>({name:d.name,price:(o.deals||[]).find(x=>x.name===d.name)?.price??(truckMenu?.bundles??[]).find(b=>b.name===d.name)?.bundle_price??0,slots:d.slots,slotModifiers:d.slotModifiers})),
      foodMinor:foodMinorNow,book:editBook,defaultRate:rulesForStoredOrder(editRulesNow,o).taxRateMilli,currency:cur,
      stored:{items:o.items,deals:o.deals},
    }).parts:null
    // delivery-1: the SAME rule as the server's edit (app/api/dashboard/action/route.ts): at or over free-from → 0; under it the order
    // keeps the charge it was placed with, or the truck's if it was free.
    const editDs=o.order_type==='delivery'?deliverySettingsOf(truck):null
    // delivery-7: the same as the server — an edited charge stays as set; a phone order starts again from the phone-order charge.
    const editBaseFee=editDs?((o as {source?:string}).source==='manual'?(editDs.phoneFeeMinor??editDs.feeMinor):editDs.feeMinor):0
    const editDeliveryMinor=editDs?(o.delivery_fee_edited===true?Number(o.delivery_fee_minor??0):editDs.freeFromMinor!=null&&foodMinorNow>=editDs.freeFromMinor?0:(Number(o.delivery_fee_minor??0)>0?Number(o.delivery_fee_minor):editBaseFee)):undefined
    return toMajor(chargesForEdit(foodMinorNow,editRulesNow,o,editParts,editDeliveryMinor).totalMinor,cur)
  })():Math.max(0,editItemsSubtotal)
  // The server's unpriceable-line verdict is only meaningful for the basket it was computed against.
  // Change anything and the banner disappears rather than naming a line that is no longer there;
  // saving again simply re-asks. (Pure derivation — no effect, no extra state to keep in sync.)
  const editRepriceActive=!!editReprice&&editReprice.signature===editBasketSignature(editItems.filter(i=>i.quantity>0),editDeals)

  // Relative event-date label for the header — "Today/Tomorrow/{Weekday} {D}th {Month}". "today" is
  // resolved in the TRUCK's zone (truck.time, Phase 2B) via getLocalDateInTz, NOT device-local / toISOString, so a
  // future pre-order event reads correctly. event_date is a pure calendar date ('YYYY-MM-DD'); we format
  // its parts under timeZone:'UTC' so the weekday/month never shift.
  // (fmtVenue + eventDateLabel moved to lib/event-display.ts — fmtVenue existed byte-identically here
  //  and in AddOrderPanel, and the KDS event bar would have been a third copy.)

  // Extra-wait control (select, or the active "tap to clear" button) — ONE definition reused in two
  // responsive placements so the set/clear logic never diverges: mobile keeps it in the top controls
  // row; desktop (lg:) shows it stacked above Prep beside the stat boxes. `cls` carries the per-slot
  // width/visibility classes.
  // DEMO: no way to ADD extra wait (same trap as Pause — set it, forget it, then the quoted collection
  // times look wrong and the demo reads as broken). The CLEAR button below is left reachable whenever a
  // wait is somehow active, so nothing can strand the demo. Gating here covers BOTH responsive placements
  // at once — the whole reason this renderer exists as one definition.
  // The demo-lock chip, in ONE place so every locked control reads identically. Sits on the TITLE LINE —
  // "Offline protection · Not available in demo" — rather than under the toggle: the reader hits the
  // constraint while they're still reading what the thing IS, instead of learning the name, reading the
  // description, and only then discovering it's off-limits.
  //
  // COLOUR IS DELIBERATELY THE BANNER'S, EXACTLY: amber-100 ground / amber-900 text / amber-300 border
  // (components/DemoModeBanner.tsx). Two reasons:
  //   1. ONE visual language for demo CONSTRAINTS. The chip previously sat on amber-50 — near-white — next
  //      to the banner's amber-100, which read as a different system saying the same thing.
  //   2. It keeps ORANGE meaning exactly ONE thing across every demo surface: the action to take. Orange
  //      was doing double duty as both "click this" and "you can't use this" — precisely the wrong signal
  //      on a conversion surface, where the only orange on screen should be the way forward.
  // Renders nothing outside demo, so call sites need no conditional of their own.
  /* ✅ `demoLockChip` IS BACK (5 October 2026), with its two consumers: the offline-protection and
   * order-ready cards. It had gone when both moved into the deleted "This event" card, which carried
   * the demo rule as a disabled control instead. `DemoLockChip` therefore has a consumer again, and
   * the "newly unreachable" note in docs/event-types-stage2b-report.md no longer applies. */
  const demoLockChip = isDemo ? <DemoLockChip className="ml-2" /> : null

  // ── EXTRA WAIT — ONE WRITE, TWO CONTROLS ─────────────────────────────────────────────────────
  // 🔴 THE FETCH, THE OPTIMISTIC `markPending` PAIR AND THE `startedAt` STAMP ARE THE ORIGINALS, LIFTED
  // OUT OF THE <select>'s onChange UNCHANGED. They are extracted so the picker can call the SAME write
  // the select called; nothing about the body, the action name, the values or the pending keys moved.
  const applyExtraWait=(m:number)=>{const startedAt=new Date().toISOString();staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_extra_wait',minutes:m,eventId:activeEvent?.id})});markPending('extraWaitMins',m);markPending('extraWaitStartedAt',startedAt);setExtraWaitMins(m);setExtraWaitStartedAt(startedAt)}
  // 🔴 `variant` DEFAULTS TO 'select', SO THE HEADER MOUNT IS UNCHANGED. Only the EventActionsModal
  // mount passes 'button' — the menu is the place a <select> among filled buttons looked wrong, and the
  // dashboard header was not part of that request. Both forms call `applyExtraWait`, so there is one
  // write with two openers, never two writes.
  const renderExtraWait=(cls:string,variant:'select'|'button'='select')=> (isDemo&&waitMinutes<=0)?null:waitMinutes>0?(
    <button onClick={()=>{staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_extra_wait',minutes:0,eventId:activeEvent?.id})});markPending('extraWaitMins',0);markPending('extraWaitStartedAt',null);setExtraWaitMins(0);setExtraWaitStartedAt(null)}} className={`py-2.5 rounded-xl text-sm font-black bg-orange-100 text-orange-700 border border-orange-300 hover:bg-orange-200 ${cls}`}>
      ⏱ {tDash('extraWait.activeTapToClear',{mins:String(waitMinutes)})}
    </button>
  ):variant==='button'?(
    <button onClick={()=>{setShowEventMenu(false);setShowExtraWaitPicker(true)}} className={`bg-slate-100 text-slate-700 font-bold py-2.5 rounded-xl hover:bg-slate-200 text-sm ${cls}`}>
      ⏱ {tDash('extraWait.add')}
    </button>
  ):(
    <select defaultValue="" onChange={e=>{const m=parseInt(e.target.value);if(!m)return;applyExtraWait(m);e.target.value=''}} className={`border border-slate-200 rounded-xl px-3 py-2.5 text-sm font-bold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 ${cls}`}>
      <option value="">⏱ {tDash('extraWait.add')}</option>
      <option value={10}>{tDash('extraWait.option',{mins:'10'})}</option>
      <option value={20}>{tDash('extraWait.option',{mins:'20'})}</option>
      <option value={30}>{tDash('extraWait.option',{mins:'30'})}</option>
    </select>
  )

  return(
    <div className={walkCards?"bg-slate-50 h-full flex flex-col overflow-hidden":"bg-slate-50 h-dvh flex flex-col overflow-hidden"}>{/* App-shell (KDS flex pattern) for EVERY tab: fixed-viewport h-dvh column where the top bars are shrink-0 and only <main> scrolls. Bars stay locked on all tabs + all browsers — replaces the stacked position:sticky-against-body-scroll that was unreliable in the iPad WKWebView (tabs scrolled away). */}
      {/* ── R3 — DEGRADED STRIP. Persistent, not a toast: a toast for this is a lie by omission, because
          the condition outlives it. Says three things and all three are load-bearing: that we cannot
          reach the server, WHEN the data on screen is from, and that the list may be INCOMPLETE.
          🔴 "New orders may be missing" is the one that matters — stale-and-complete and
          stale-and-incomplete are different risks and only the second costs a customer their food.
          ⚠️ It never says anything is "saved". Nothing here is saved by rendering it. */}
      {degraded&&!error&&(
        <div className="shrink-0 bg-amber-500 text-white px-4 py-2 text-sm font-bold text-center">
          {degradedBanner(degraded,lastRefresh,dashTime)}
        </div>
      )}
      {/* 🔴 THE MENU IS FROM THIS DEVICE, NOT THE SERVER — its own bar, separate from the degraded
          strip above, because they are different facts: that one is about ORDERS being stale, this one is
          about PRICES being stale, and only the second can take money at the wrong amount.
          ⚠️ It names the time rather than an age, so the operator judges it against their own day —
          "11:40" is actionable, "3 hours old" is arithmetic they should not have to do at a hatch. */}
      {/* 🔴 THE BOARD DID NOT LOAD — a different fact from "the connection is poor" (the amber bar
          above) and from "the menu is cached" (the bar below). This one says the ORDERS are missing, and
          says what still works, so an operator is not left guessing whether they can trade. */}
      {boardUnavailable&&(
        <div className="shrink-0 bg-red-600 text-white px-4 py-2 text-sm font-bold text-center">
          {tDash('banner.boardUnavailable')}
        </div>
      )}
      {menuSnapshotAt&&!error&&(
        <div className="shrink-0 bg-amber-600 text-white px-4 py-2 text-sm font-bold text-center">
          {tDash('banner.menuSnapshot',{time:formatInstantClock(menuSnapshotAt,dashTime)})}
        </div>
      )}
      {/* App-lock overlay (per-device biometric/passcode) — covers the screen until unlocked. No-op on web
          / when off. Rendered first so it's on top. */}
      {!inWalk&&<AppLockGate />}
      {/* Package 3: first-launch per-device setup (default screen + van). App-only overlay — renders null
          on web and once this device is configured. */}
      {/* ── 🔴 THE BANNER STACK MOVED BELOW THE CHROME (see docs/status-strip-fix-report.md) ────────
          It used to sit HERE, above `AppHeader`, wrapped in a div carrying
          `paddingTop: env(safe-area-inset-top)`. That wrapper was unconditional and painted nothing, so
          on a native iPad it reserved the status-bar strip and left it showing the app-shell's
          `bg-slate-50` — a white strip under white system glyphs — while `AppHeader`'s own inset added
          the SAME height again, putting the whole page at 2 × the inset.
          🔴 THE INSET IS NOT MANAGED HERE ANY MORE, IT IS GONE. `AppHeader` owns it, alone, and paints
          it navy, exactly as it did before the wrapper existed. A banner can no longer reach the strip
          because it is no longer above the header. DO NOT REINTRODUCE AN INSET ON THIS PAGE. */}
      {/* ── 🔴 THE DARK OFFLINE CHIP WAS DELETED HERE (14 August 2026). DO NOT REINSTATE IT. ──────────
          It read "Offline — orders & stock save on this device; settings are locked" and stacked directly
          under OfflineBanner, which was already saying the same thing with a count. Both read the SAME
          detector (reachability), so they could never disagree — the duplication was purely presentational,
          and on the Settings tab THREE offline notices rendered at once.
          ⚠️ ITS ONE UNIQUE FACT — "settings are locked" — WAS NOT LOST: it is absorbed into OfflineBanner's
          offline phase. ⚠️ AND ITS COVERAGE WAS NOT LOST EITHER: both were app-shell children OUTSIDE
          <main>, so the surviving banner still renders on every tab exactly as this did.
          🔴 THE RULE THIS FOLLOWS: persistent state belongs in the BANNER, per-event confirmation in the
          TOAST. The banner keeps STATE; the toast keeps IDENTITY and ACTION. */}
      {/* DEMO MODE — persistent app-shell strip (same slim shrink-0 treatment as the offline chip). Sits on
          EVERY tab so the visitor is never unclear about what they're looking at. Deliberately calm rather
          than alarming: this is a prospect exploring the product, not an operator being warned. The
          explanatory copy that used to live here moved to the one-time welcome popup — said once, properly,
          rather than repeated on every screen forever. */}
      {/* isAdmin comes from the /api/auth/me call this page ALREADY makes on mount (see the effect above
          — unconditional, so it fires on a demo dashboard too). No new request. It opens the setup path
          for a production tester while public signup stays off; /api/signup re-checks it server-side. */}
      {/* ⚠️ DemoModeBanner and KeepAwakePrompt MOVED DOWN with the banner stack — see the note below
          the event bar. Both are plain in-flow `w-full … shrink-0` bars, so above `AppHeader` either one
          would have been the element under the iOS status bar whenever it showed. DemoWelcome stays here:
          it is a `fixed inset-0` modal and never participates in the column. */}
      {demoSettingUp&&(
        <div className="fixed inset-0 z-[90] bg-slate-50 flex items-center justify-center" role="status" aria-live="polite">
          <p className="text-base font-black text-slate-700">{tDash('demoSettingUp')}</p>
        </div>
      )}
      {/* Keep-screen-on prompt — full-width shrink-0 bar in the app-shell (visible on the service screen, not
          buried). Shows only when the pref is on but the lock isn't held; the operator's first tap dismisses
          AND acquires it. */}
      {/* DEV-ONLY floating pills (render null in production) — force offline + inspect the live outbox. */}
      <DevOfflineToggle />
      <DevOutboxInspector />
      <DeviceSetupGate token={token} onOpenOrder={openOrderFromPush} />
      {/* Header */}
      {/* FIX 7 — DEMO hides the truck name. It's a GENERATED internal id ("Demo Kitchen (f1dz70)") that the
          spec says must never be shown; the visitor has no truck of their own yet. */}
      {/* sticky={false}: this header is a shrink-0 flex child of an h-dvh overflow-hidden shell, so
          position:sticky can never apply an offset here — the root never scrolls and <main> is a SIBLING,
          not an ancestor. It becomes `relative`, keeping z-50 and the stacking context while dropping
          WebKit's sticky compositing hint. See AppHeader and docs/native-shell-report.md. */}
      {!walkCards&&(
      <AppHeader
        sticky={false}
        // 🔴 ONE STRING, TWO RENDER SITES — AppHeader puts it in the <p> AND in the logo's `alt`
        //    (components/shared/AppHeader.tsx:119,126), so gating it HERE covers the accessible name
        //    too; there is no second place to fix. `activeVanCount !== 1` hides the van on a one-van
        //    truck and `null` (not yet known) falls through to showing it.
        // 🔴 DEMO: hidden UNLESS branded. A branded (outreach) demo carries the prospect's real name and shows
        //    it here — that is the point of the demo. An unbranded demo stays `null`, byte-for-byte as before.
        truckName={(isDemo && !demoBranded) ? null : (truck?.name ? ((vanName && activeVanCount!==1) ? `${truck.name} — ${vanName}` : truck.name) : null)}
        truckLogoUrl={truck?.logo || null}
        subtitle={truck?.venue_name || undefined}
      >
        {pendingOrders.length>0&&<span className="bg-orange-500 text-white text-xs font-black px-2 py-0.5 rounded-full animate-pulse">{pendingOrders.length}</span>}
        {/* demo-kitchen-3: in the walkthrough, a small "Demo" marker in the header in place of the demo banner. */}
        {inWalk&&<span className="bg-orange-100 text-orange-700 text-[11px] font-black uppercase tracking-wide px-2 py-0.5 rounded-full" data-demo-marker>{walk?.marker??'Demo'}</span>}
        {/* Sound toggle — per-device new-order ding. Enabling is a user gesture → prime the audio so
            subsequent dings play (the autoplay-unlock moment). The handler is UNCHANGED.
            ── 🔴 GLYPH ONLY. THE WORDS AND THE TOGGLE TRACK ARE GONE, ON REQUEST. ────────────────────
            The header carried "🔔 New-order sound" plus a bespoke toggle track. What the ding actually
            DOES — which events fire it — is configured in Settings; this control is only the per-device
            on/off, so the header does not need to re-explain it. Same shape the KDS header already uses
            (`soundBtn`), so the two operator surfaces now read the same way.
            ⚠️ TWO DISTINCT GLYPHS, NEVER ONE STRUCK THROUGH: 🔔 and 🔕 each read as themselves, so the
            state is legible without the track that used to carry it.
            🔴 AND THE ACCESSIBLE NAME IS NOW LOAD-BEARING, WHICH IS WHY IT IS ADDED HERE RATHER THAN
            LEFT OUT. With the visible label removed the only child is an emoji: without `aria-label` this
            button would announce as "🔔" or as nothing at all, and a voice-control user would have no
            name to say. `aria-pressed` carries the on/off state, and `title` puts the same words on hover
            for pointer users. Removing a visible label without replacing it is how a control becomes
            unreachable to a screen reader — the label moved, it was not deleted. */}
        {!inWalk&&<button
          type="button"
          onClick={()=>setSoundEnabled(v=>{const next=!v;if(next)primeAudio();return next})}
          aria-pressed={soundEnabled}
          aria-label={tDash('header.sound',{state:soundEnabled?'on':'off'})}
          title={tDash('header.sound',{state:soundEnabled?'on':'off'})}
          className="hidden sm:flex items-center text-base leading-none select-none"
        >
          <span aria-hidden>{soundEnabled ? '🔔' : '🔕'}</span>
        </button>}
        {/* Screen toggle — desktop only (mobile → UserMenu). BINARY: green "Screen on" ONLY when the lock is
            actually HELD; grey "Screen off" otherwise. Failure is a toast on the tap, never a hedged label. */}
        {!inWalk&&<button onClick={toggleKeepScreenOn} title={tDash('header.screenTitle',{state:screenHeld?'on':'off'})} className="hidden sm:flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500 select-none">{tDash('header.screen',{state:screenHeld?'on':'off'})}</span>
          {/* CANONICAL toggle values — see the Sound toggle above. */}
          <div className={`relative w-11 h-6 rounded-full transition-colors duration-200 flex-shrink-0 ${screenHeld ? 'bg-green-500' : 'bg-slate-300'}`}>
            <div className={`absolute top-1 left-0 w-4 h-4 rounded-full bg-white shadow-sm transition-transform duration-200 ${screenHeld ? 'translate-x-6' : 'translate-x-1'}`} />
          </div>
        </button>}
        {/* DEMO gating of the menu. Manage/Admin are whole consoles with no demo treatment, and Sign out is
            a dead end with no session behind it — all hidden. The order utilities ALL stay: opening your own
            order page, placing a test order and watching it land here and on the Kitchen screen is the demo's
            full loop. Safe to hand out the URL — a demo slug is 130-bit random and absent from both discovery
            feeds — and the KDS carries its own demo mode (see kds/page.tsx). */}
        {/* DEMO: the whole profile menu is MOBILE-ONLY. Its remaining items (Screen, Sound, Order link,
            QR) are all `sm:hidden` — desktop has them in the header and the tab bar — and Manage / Admin /
            Sign out are hidden in demo, so on desktop the dropdown held nothing but an empty identity row.
            An avatar that opens a blank panel reads as a broken profile setting, which a demo visitor has
            no business seeing at all. Mobile still needs it, so it's hidden by breakpoint, not removed. */}
        {/* demo-kitchen-3: no user menu in the walkthrough — it carries the kitchen-screen link (with the token) and device settings. */}
        {/* admin-access-refresh (23 December 2026): an ADMIN (isAdmin — only ever from /api/auth/me's is_admin) gets this menu and its
            Admin entry on a demo at EVERY width, and in the walkthrough's own dashboard page too — except inside the walkthrough's
            laptop frame, whose top bar carries the admin's menu (components/admin/DemoAdminMenu.tsx). For everyone else every
            expression below is what it was: `!inWalk`, `sm:hidden` on a demo, and the Admin entry only off a demo (isAdmin is false). */}
        {(!inWalk||(isAdmin&&!inFrame))&&<span className={isDemo&&!isAdmin ? 'sm:hidden' : undefined}>
        <UserMenu
          devPreview={!isDemo}   // reports-sales-1: the dev server's "Dev preview" switches (never drawn in production)
          showIdentity={!isDemo}
          operatorName={currentUserName || currentUserFirstName || ''}
          userEmail={currentUserEmail}
          token={token}
          showScreenToggle
          showOrderUtilities
          showManageLink={!isDemo&&(userRole==='owner'||userRole==='manager')}
          isAdmin={isAdmin}
          showSignOut={!isDemo}
          keepScreenOn={screenHeld}
          onToggleScreenOn={toggleKeepScreenOn}
          soundEnabled={soundEnabled}
          onToggleSound={()=>setSoundEnabled(v=>{const next=!v;if(next)primeAudio();return next})}
          copiedOrderLink={copiedOrderLink}
          onCopyOrderLink={handleCopyOrderLink}
          onShowQR={handleShowQR}
          onOpenKDS={handleOpenKDS}
          onOpenLoyalty={loyaltyPanelOn&&!isDemo?()=>openLoyalty(null):undefined}   // loyalty-polish-1: the ? menu is the panel's only way in from the header, at every width
        />
        </span>}
      </AppHeader>
      )}
      {loyaltyPanelOn&&!isDemo&&<LoyaltyPanel token={token} pin={pin} open={loyaltyOpen} target={loyaltyTarget} onClose={()=>setLoyaltyOpen(false)}
        locale={truck?.time?.locale??'en-GB'} timeZone={truck?.time?.timeZone??'Europe/London'} />}

      {/* Tabs — bg-slate-900 must match HEADER_BG in lib/brand.ts.
          Non-scrolling `shrink-0` flex child of the h-dvh app-shell → stays locked on every tab/browser
          (incl. the iPad WKWebView, where position:sticky-against-body-scroll was unreliable). overflow-x-auto
          stays on the INNER row so the tab strip can still scroll horizontally on narrow widths. */}
      {!walkCards&&(
      <div className="bg-slate-900 border-b border-slate-700 shrink-0 z-40">
        {/* Nav tabs row */}
        <div className="px-4 overflow-x-auto">
          <div className={"w-full min-[1400px]:max-w-5xl min-[1400px]:mx-auto flex items-center"}>
            {/* In DEMO the Settings tab keeps only ONE card (Kitchen capacity — see the tab body), so it is
                relabelled to match what's actually in it. "Settings" on a single-card tab reads as broken. */}
            {([['orders',(()=>{const c=activeEvent?pendingOrders.length:0;return tDash('tabs.orders',{n:c,count:String(c)})})()],['add',tDash('tabs.add')],['stock',tDash('tabs.stock')],['settings',tDash('tabs.settings')]] as [typeof activeTab,string][]).filter(([tab])=>!(inWalk&&(tab==='settings'||tab==='stock'))).map(([tab,label])=>(
              <button key={tab} onClick={()=>setActiveTab(tab)} className={`px-4 py-3 text-sm font-bold border-b-2 transition-colors whitespace-nowrap ${activeTab===tab?'border-orange-500 text-white':'border-transparent text-slate-400 hover:text-white'}`}>{label}</button>
            ))}
            {/* Utility actions — desktop only. Desktop twins of the UserMenu items, so they must stay in
                lockstep with it: all three available in DEMO (the test-order loop). Gating one surface and
                not the other is how a "hidden" link stays reachable — change both or neither. */}
            {/* DEMO-ONLY mobile QR shortcut. The welcome popup now INSTRUCTS them to scan the QR, so it
                has to be findable without opening the avatar menu — on mobile the utility row below is
                `hidden sm:flex`, which buried it. Demo only: a live operator prints their QR once and
                sticks it on the hatch, so promoting a setup control above the order queue during service
                would be wrong. Availability is unchanged for everyone (the UserMenu twin still carries it
                on mobile) — this adds reach in demo, it does not gate anything. Two `ml-auto` siblings is
                intentional: exactly one is visible per breakpoint, so the spacer always lands correctly. */}
            {isDemo&&!inWalk&&(
              <button onClick={handleShowQR} className="ml-auto sm:hidden flex items-center gap-1.5 my-1.5 px-3 py-1.5 rounded-lg bg-orange-500 text-white text-sm font-bold hover:bg-orange-600 transition-colors whitespace-nowrap">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"/></svg>
                {tDash('header.qrCode')}
              </button>
            )}
            {/* demo-v3-1: no Order link, QR code or kitchen-screen button in the walkthrough (setup, not service). */}
            {!inWalk&&<div className="ml-auto hidden sm:flex items-center">
              <button onClick={handleCopyOrderLink} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 hover:text-white transition-colors whitespace-nowrap">
                {copiedOrderLink ? `✓ ${tDash('header.copied')}` : tDash('header.orderLink')}
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"/></svg>
              </button>
              {/* DEMO: filled orange, not a text link — the popup points at it by name. Non-demo keeps the
                  plain utility styling; see the mobile shortcut above for why this is demo-only. */}
              <button onClick={handleShowQR} className={isDemo
                ? "flex items-center gap-1.5 my-1.5 px-3 py-1.5 rounded-lg bg-orange-500 text-white text-sm font-bold hover:bg-orange-600 transition-colors whitespace-nowrap"
                : "flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-600 hover:text-white transition-colors whitespace-nowrap"}>
                {isDemo&&<svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"/></svg>}
                {tDash('header.qrCode')}
              </button>
              {!inWalk&&<button onClick={handleOpenKDS} className="flex items-center gap-1.5 px-3 py-2 text-sm font-medium text-slate-500 hover:text-white transition-colors whitespace-nowrap">
                {tDash('header.kitchenScreen')}
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
              </button>}
            </div>}
          </div>
        </div>
      </div>
      )}

      {/* Event bar — Orders, Add Order, Menu & Stock, and Settings tabs (Settings has per-event toggles
          — offline protection, order-ready, kitchen capacity — that need the active-event context). */}
      {!walkCards&&(activeTab==='orders'||activeTab==='add'||activeTab==='stock'||activeTab==='settings')&&(
        <div id="dashboard-event-bar" className="bg-slate-800 border-b border-slate-700 shrink-0 z-30 relative">
          <div className={"w-full min-[1400px]:max-w-5xl min-[1400px]:mx-auto px-4 py-2 flex items-center gap-2"}>
            {activeEvent?(
              <>
                <div className="flex-1 min-w-0">
                  {/* ══ 🔴 A PRIVATE EVENT'S TITLE IS ITS **NAME**, NEVER ITS VENUE (5 October 2026) ═══
                      ⛔ THE VENUE IS NOT RENDERED AT ALL for a private event — not greyed, not in a
                      title attribute. "🔒 Sarah & Tom's wedding — Private event · 11:00–14:00", or
                      "🔒 Private event · 11:00–14:00" where no name is set. The address of a private
                      event is the one thing this whole feature exists to keep off a screen, and the
                      dark bar is on every tab of the dashboard, in a van, in public.
                      🔴 AND THE SEPARATE "🔒 Private event" LABEL BESIDE Live / Not started IS GONE for
                      a private event: the title says it now, and two locks on one bar is the same fact
                      twice in the strip where space is scarcest. A CUSTOM type keeps its label there,
                      because its title is still the venue.
                      ⚠️ `truncate` ON THE TITLE AND `min-w-0` ON ITS PARENT — the flexible column —
                      with `flex-shrink-0` on the status and on Manage event. A long private name
                      therefore truncates and cannot push Manage event off the bar; measured at
                      1440/820/390 in both engines.
                      ⚠️ THE NAME COMES FROM `privateDisplayName`, the ONE formatter the Events list and
                      the deleted card both used, so a blank name degrades to the generic label in one
                      place rather than three. */}
                  <span className="block text-white text-sm font-medium truncate">
                    {/* ══ 🔴 event-once-2 (14 December 2026, Dominic: "B — day first"): ON PHONES, A DAY THAT IS NOT TODAY LEADS THE LINE ══
                        Below sm the date line under this one is hidden, so an event on another day looked like today's. Its day
                        ("Tomorrow · 15 Dec", "Sat 19 Dec") now starts this same line, and the venue truncates as it always has.
                        ⚠️ NOTHING ELSE MOVES: same line, same size, same bar height (measured), Live / Manage event untouched.
                        Today's events and the demo render exactly as before (no span at all); from sm it is display:none and the
                        date line below carries the day. Day first because the phone title has 93 px at 320 and 163 px at 390 —
                        after the venue it would always be cut off (event-once-2 report, phone-options). */}
                    {activeEvent.event_date&&!isDemo&&!eventIsToday(activeEvent.event_date,dashTime)&&(
                      <span className="sm:hidden" data-bar-phone-day>{eventDateLabel(activeEvent.event_date,dashTime,'bar')} · </span>
                    )}
                    {eventIsPrivate?(<>
                      <span aria-hidden>🔒</span>{' '}
                      {privateName
                        ?<>{privateName} — <span className="text-purple-300 font-bold">{tPrivEv('publicName')}</span></>
                        :<span className="text-purple-300 font-bold">{tPrivEv('publicName')}</span>}
                      {' · '}{formatTime(activeEvent.start_time,dashTime)}–{formatTime(activeEvent.end_time,dashTime)}
                    </>):(<>
                      📍 {fmtVenue(activeEvent.venue_name,activeEvent.town)} · {formatTime(activeEvent.start_time,dashTime)}–{formatTime(activeEvent.end_time,dashTime)}
                    </>)}
                  </span>
                  {/* FIX 8 — DEMO hides the date. The demo event is always "today" by construction, so the
                      line carries no information and just dates the screenshot. */}
                  {activeEvent.event_date&&!isDemo&&(
                    <span className="hidden sm:block text-xs font-medium text-slate-400 truncate mt-0.5">📅 {eventDateLabel(activeEvent.event_date,dashTime,'bar')}</span>
                  )}
                </div>
                {/* "Change" button removed — event-switching lives in Manage event ▾ → "📅 Change event"
                    (redundant here on every viewport). The no-event "Select event" path below is unaffected. */}
                {/* Status label — the branch order lives in lib/event-display, shared with the KDS; only the
                    palette is per-surface (this header is dark). Language Phase 2: the words are the message
                    dashboard.eventBar.status, selected by the TONE (en-GB identical to the old label). */}
                {(()=>{const st=eventStatusDisplay(activeEvent.status,paused);return(
                  <span className={`text-xs font-medium ${EVENT_STATUS_TEXT_ON_DARK[st.tone]} flex-shrink-0`}>{tDash('eventBar.status',{tone:st.tone})}</span>
                )})()}
                {/* ══ 🔴 THE EVENT'S TYPE, RIGHT AFTER THE STATUS (5 October 2026) ══════════════════
                    🔴 STANDARD SHOWS **NOTHING**, and that is the whole design. Standard is what every
                    event is until somebody says otherwise, so a label reading "Standard" on every bar
                    on every screen would be a word that carries no information and takes space from a
                    venue name that does.
                    ⚠️ PRIVATE IS DECIDED FROM `is_private`, THE EVENT'S OWN COLUMN — never from the
                    type row, because an event can be private while its type is still being read, and
                    `is_private` is the visibility source of truth (§73.1).
                    ⚠️ A CUSTOM TYPE SHOWS ITS COLOUR DOT AND ITS NAME, the same dot `colourFor` gives
                    it in the Event types grid and the Add event pill row — so the three screens agree
                    at a glance about which type is which.
                    ⚠️ `flex-shrink-0` AND NO TRUNCATION: the venue line beside it is the flexible one
                    and already truncates. A type name is at most 40 characters by `MAX_TYPE_NAME`. */}
                {headerEventType}
                {/* Labeled, obviously-tappable trigger for the event-level actions (pause / +30 / finish /
                    cancel / note) — names the menu so those actions are discoverable, not hidden behind ⋯. */}
                {/* DEMO: SHOW, don't hide (§3 Stage 3 — "a prospect can't want what they can't see"). Event
                    actions render but are LOCKED: the chip sits beside the control, and clicking opens the
                    explainer instead of the real menu (which stays !isDemo-gated below as a backstop). The
                    handler enforcement lives in openEvent/openEventPicker, not here. */}
                {/* demo-kitchen-3: no event controls at all in the walkthrough (finish / cancel would end the demo). */}
                {inWalk?null:isDemo?(
                  // Padlock only — no chip. The explainer on click carries the "why"; a chip here too would
                  // double the message on a control they haven't engaged with yet.
                  <button onClick={()=>setShowDemoEventLock(true)}
                    aria-label={tDash('eventBar.manageEvent')}
                    className="flex-shrink-0 flex items-center gap-1.5 text-xs font-semibold text-slate-300 bg-slate-700/60 border border-slate-600 rounded px-2.5 py-1 cursor-pointer">
                    <span aria-hidden>🔒</span> {tDash('eventBar.manageEvent')}
                  </button>
                ):(
                  // 🔴 THE NAME AND THE ACCESSIBLE NAME MOVE TOGETHER, ALWAYS. This read "Event actions"
                  // until the V11.25 rename; the KDS's opener for the SAME shared EventActionsModal carries
                  // `aria-label="Manage event"`, and one control may not answer to two names. The label is
                  // the exact visible string minus the caret, so voice control matches what is on screen.
                  <button onClick={()=>{setEventNoteInput(activeEvent.customer_note||'');setShowEventMenu(true)}}
                    aria-label={tDash('eventBar.manageEvent')}
                    className="flex-shrink-0 text-xs font-semibold text-white bg-slate-700 border border-slate-500 hover:bg-slate-600 rounded px-2.5 py-1 transition-colors">
                    {tDash('eventBar.manageEvent')} ▾
                  </button>
                )}
              </>
            ):(
              <>
                <span className={`text-sm flex-1 ${approveToTakeOrders?'text-amber-300 font-semibold':'text-slate-400'}`} data-approve-to-take-orders={approveToTakeOrders?'':undefined}>{approveToTakeOrders?tDash('eventBar.approveToTakeOrders'):tDash('eventBar.noEvent')}</span>
                <button onClick={()=>{setPendingOpenEventPicker(true);setActiveTab('add')}}
                  className="text-xs text-slate-400 hover:text-white flex-shrink-0 px-2 py-1 rounded border border-slate-600 hover:border-slate-400 transition-colors">
                  {tDash('eventBar.selectEvent')}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ── 🔴 THE BANNER STACK — NOW BELOW THE HEADER, TABS AND EVENT BAR ───────────────────────
          A banner is page CONTENT, not chrome, so it belongs under the chrome. It sits exactly where the
          card-payments banner below already sits: OUTSIDE `<main>`, so it still shows on EVERY tab and is
          never inside the scroll container — the property the old position had, preserved verbatim.
          🔴 NO `paddingTop` AND NO BACKGROUND ON THIS WRAPPER, DELIBERATELY, AND NEITHER MAY COME BACK.
          Nothing here is under the status bar any more: `AppHeader` is, and `AppHeader` paints it. A
          second `env(safe-area-inset-top)` anywhere in this column is the double-inset defect returning.
          ⚠️ IT IS ALSO NOT PLACED BETWEEN THE HEADER AND THE TABS. Header, tabs and event bar are three
          contiguous bars of chrome; a red alert wedged between two navy bars reads as a rendering fault.
          ⚠️ NOTHING ABOUT ANY BANNER CHANGED — same components, same props, same order, same conditions,
          same copy, same dismissal. Only the position of the block, and the wrapper losing its padding. */}
      <div>
        <OfflineBanner conflicts={outboxConflicts} resolveLabel={resolveConflictLabel} onAcknowledge={acknowledgeConflicts} onSynced={()=>{reseedRef.current();refreshPendingStatus()}} />
        {/* WEB-only counterpart: no queue on web, so just a clear "you're offline, orders won't send" bar
            (renders null on native, where OfflineBanner owns the offline state). */}
        <WebOfflineBanner />
        {/* Piece 2 — reconnect capacity-exceeded flag (detection only, non-blocking, dismissible). Fed by
            the server's detectCapacityBreaches; a fresh fetchAll after a drain refreshes it. */}
        <CapacityBreachBanner breaches={capacityBreaches} orders={orders} dismissedSig={effectiveBreachDismissedSig} onDismiss={dismissBreaches} />
        {/* Assign opens the STANDARD grid for that order — same component, same rules. The order is
            looked up live in `orders` so the grid gets the real row (and its current buzzer, which is
            null by definition here); if it has since left the fetched window the banner row simply does
            nothing rather than opening a grid against a phantom. */}
        <BuzzerLostBanner
          losses={buzzerLosses}
          dismissedKeys={dismissedBuzzerLosses}
          onDismiss={(k)=>setDismissedBuzzerLosses(prev=>{const n=new Set(prev);n.add(k);return n})}
          onAssign={(l)=>{const ord=orders.find(o=>o.order_key===l.order_key);if(ord)setBuzzerTarget(ord)}}
        />
      </div>
      {/* DEMO MODE — persistent app-shell strip, on EVERY tab. Deliberately calm rather than alarming:
          this is a prospect exploring the product, not an operator being warned. Moved below the chrome
          with the stack; its copy, condition and action are untouched. */}
      {isDemo&&!inWalk&&<DemoModeBanner action={<DemoGetStarted token={token} isAdmin={isAdmin} extractionSource={demoSession?.extraction_source??null} phone={truck?.phone??null} eventSlug={(truck as {slug?:string|null}|null)?.slug??null}/>}/>}
      {/* Keep-screen-on prompt — full-width bar in the app-shell (visible on the service screen, not
          buried). Shows only when the pref is on but the lock isn't held; the operator's first tap
          dismisses AND acquires it. Moved below the chrome with the stack; conditions untouched. */}
      {!inWalk&&<KeepAwakePrompt keepScreenOn={keepScreenOn} wakeState={wakeState} onAcquire={()=>{void applyKeepScreenOn(true)}} />}

      {/* ── 🔴 TEMPORARY — CARD PAYMENTS OFF. PERSISTENT BANNER. DELETE WITH THE SWITCH. ─────────────
          ⚠️ IT SITS OUTSIDE <main> ON PURPOSE, so it shows on EVERY tab and is not inside the scroll
          container that Add manages itself. This is the one dashboard setting that does NOT expire on
          its own — the three per-event overrides all lapse when the event does, this one persists until
          somebody turns it back on — so it must be impossible to leave switched off and forget.
          ⚠️ NO DATE FORMATTING HERE. The card below carries the day it was turned off; a formatted
          timestamp in a client component that also renders on the server is a hydration mismatch, and
          this banner does not need one to do its job.
          ⚠️ The "Turn back on" button writes the same action as the card's toggle — one save path. */}
      {truck?.online_payments_paused_at&&(
        <div className="w-full min-[1400px]:max-w-5xl min-[1400px]:mx-auto px-4 pt-3">
          <div className="flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-amber-500">⚠️</span>
              <p className="text-sm font-medium text-amber-800">
                {tDash('banner.cardPaymentsOff')}
              </p>
            </div>
            <button onClick={()=>saveOnlinePaymentsPaused(false)} disabled={isOffline||savingOnlinePaymentsPause}
              className="text-sm font-semibold text-amber-700 border border-amber-300 bg-white rounded-lg px-3 py-1.5 hover:bg-amber-50 whitespace-nowrap disabled:opacity-50">
              {tDash('banner.turnBackOn')}
            </button>
          </div>
        </div>
      )}

      {/* The ONLY scroll container — flex-1 min-h-0 lets it fill the shell and scroll internally while the
          top bars above stay put. Add tab manages its own inner scroll (overflow-hidden here). */}
      {/* ── 🔴 ORDERS AT lg+ IS NOW A FLEX FIT, NOT A SCROLLING PAGE (14 Aug 2026) ─────────────────────
          The Kitchen capacity panel had to be sized to the VIEWPORT and stay pinned while orders scroll.
          Inside a scrolling <main> that is impossible in pure CSS without a magic offset: a sticky child's
          height comes from its own box, and there is no CSS token for "my scrollport's height". The manual
          forbids the alternative in terms — hardcoded `calc(100dvh - Npx)` offsets desync the moment the
          chrome or a safe-area inset changes, and this project has been bitten by exactly that twice.
          So Orders adopts the SAME durable pattern the Add tab already uses in landscape: the page stops
          scrolling, and the columns inside it scroll. `<main>` is the bounded box; the orders column and the
          capacity panel are SIBLING scrollers, never nested.
          ⚠️ SCOPED TO lg: AND TO THE ORDERS TAB ONLY. Below 1024px this is byte-identical to before
          (`overflow-y-auto px-4 py-4 pb-20`) and the sidebar does not render at all, so portrait iPad and
          every phone are untouched. Every other tab keeps its own branch unchanged.
          ⚠️ lg:pb-4 replaces pb-20 at lg only: pb-20 exists to clear the bottom of a SCROLLING page, and on
          a non-scrolling one it would just eat 80px of the height the panel is trying to fill. */}
      <main className={`w-full min-[1400px]:max-w-5xl min-[1400px]:mx-auto flex-1 min-h-0 ${activeTab==='add'?'overflow-hidden px-4':activeTab==='orders'?'overflow-y-auto lg:overflow-hidden px-4 py-4 pb-20 lg:pb-4':'overflow-y-auto px-4 py-4 pb-20'}`}>

        {/* ORDERS TAB */}
        {/* lg:h-full min-h-0 flex-col — the first link of the flex fit above. `h-full` resolves because
            <main> has a DEFINITE height (flex-1 min-h-0 inside the h-dvh app-shell), so this is a real
            bound, not an auto height wearing a percentage. Inert below lg. */}
        {activeTab==='orders'&&(
          <div className="lg:h-full lg:min-h-0 lg:flex lg:flex-col">
            {!activeEvent?(
              // 🔴 A DEMO WITH NO EVENT GETS THE RESTART CARD, NOT THE EVENT PICKER. The amber panel
              // sends the reader to a picker populated from `upcomingEvents` — which in this exact state
              // is EMPTY (that is why there is no active event), so it is a button that opens nothing.
              // `demoEndedCard` is null for an operator truck, so Gusto keeps the amber panel verbatim.
              demoEndedCard??(
              // events-create-2: the shared box. events-create-4: "Select event" only — "Create event now" lives in the Select event list.
              <NoEventBox
                message={approveToTakeOrders?tDash('eventBar.approveToTakeOrders'):tDash('orders.noEvent')}
                selectLabel={tDash('eventBar.selectEvent')}
                onSelect={()=>{setPendingOpenEventPicker(true);setActiveTab('add')}}
              />
              )
            ):(
              <>
              {/* Day-load sidebar (desktop) sits right of the order list on lg+; the order
                  content stays in the flex-1 left column. Mobile renders the strip variant
                  inline below the summary (lg:hidden) — two presentations, one data source.
                  ── 🔴 `lg:items-start` REPLACED BY `lg:items-stretch`, AND THAT IS SAFE **ONLY** BECAUSE
                  THIS ROW IS NOW HEIGHT-BOUNDED (`lg:flex-1 lg:min-h-0` inside the non-scrolling <main>).
                  items-stretch was rightly rejected while the row was CONTENT-driven: it sized the panel to
                  the orders grid, which grows without bound as orders arrive, giving a capacity list
                  thousands of pixels tall. That premise is gone. The row's height is now the viewport
                  remainder and nothing else, so stretch makes the panel exactly one screen tall.
                  🔴 IF ANYONE EVER REMOVES `lg:flex-1 lg:min-h-0` FROM THIS ROW, `lg:items-stretch` BECOMES
                  THE UNBOUNDED-HEIGHT BUG AGAIN. The two must be changed together or not at all. */}
              <div className="lg:flex lg:gap-5 lg:items-stretch lg:flex-1 lg:min-h-0">
              {/* @container: the order-card grids below size their column count off THIS content column's
                  width (not the viewport), so iPad gets 3-across in both orientations and desktop stays 3.
                  lg:min-h-0 + lg:overflow-y-auto: THIS is the orders scroller at lg — the one <main> used to
                  be. It is a SIBLING of the panel's scroller, not an ancestor of it. */}
              <div className="@container lg:flex-1 lg:min-w-0 lg:min-h-0 lg:overflow-y-auto">
              {/* DEMO — behaviour-triggered signup prompt. Fires when an order the visitor caused lands on
                  this board (see the component for the baseline detection). Sits ABOVE the order list
                  because that's where their eye returns; deliberately not a modal. */}
              {/* DEMO — the service has finished. Shown INSTEAD of the loop-complete prompt: the board
                  behind this is dead (nothing bookable past end_time), so a signup prompt would be
                  pitching off the back of something that no longer works. One action, no dead ends. */}
              {demoEndedCard}
              {/* Prep time banner — hidden in DEMO. Not just its "Edit categories" → /manage link: the whole
                  card's copy instructs the reader to fix prep times *in Manage*, which a demo visitor cannot
                  reach. Hiding only the link would leave instructions pointing nowhere. (Demo prep times are
                  set by the provisioner's wizard assumptions, so the banner has nothing to tell them anyway.) */}
            {showPrepTimeBanner&&!isDemo&&(
              <div className="bg-orange-50 border border-orange-200 rounded-xl px-4 py-3 mb-4 flex items-start gap-3">
                <span className="text-orange-500 text-lg flex-shrink-0">⚙️</span>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-orange-800">{tDash('orders.prepBannerTitle')}</p>
                  <p className="text-xs text-orange-700 mt-0.5">{tDash('orders.prepBannerBody')}</p>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {!inWalk&&<AppLink href={`/manage/${token}`} className="text-xs font-medium text-orange-700 underline">{tDash('orders.editCategories')}</AppLink>}
                  <button onClick={()=>setShowPrepTimeBanner(false)} className="text-orange-400 hover:text-orange-600 text-lg leading-none">×</button>
                </div>
              </div>
            )}
            {/* Recently closed banner */}
            {/* ⚠️ "Extend 30 min" REMOVED FROM THIS BANNER (16 August), matching the KDS's, which lost
                its copy first. It called `extendEvent(activeEvent.id,30)` — one tap, relative, with no
                confirm and no undo, which is the shape that got pressed by accident.
                🔴 RECOVERY IS NOT LOST. Manage event ▾ -> "Change event finish time" reaches the same
                write behind a picker and a confirm, and can set any future time rather than only +30.
                ⚠️ THE BANNER ITSELF STAYS — it is how an operator knows the event has ended. It keeps
                `justify-between` so the sentence sits exactly where it did; there is no empty slot,
                because a single flex child with that class simply starts at the left edge. */}
            {recentlyClosed&&activeEvent&&(
              <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 mb-4 flex items-center justify-between">
                {/* event-once-1 (14 December 2026): "Event finished" ALONE — the venue and the times are in the event bar directly
                    above (orders.eventFinishedAt repeated them). The words are the finish toast's own (toast.eventFinished). */}
                <span className="text-sm text-slate-600" data-event-finished-banner>{tDash('toast.eventFinished')}</span>
              </div>
            )}
            {/* Mobile controls row REMOVED to reclaim vertical space (was: inline Add-extra-wait + Prep).
                "Add extra wait" now lives in the Manage event ▾ menu (below); Prep is mobile-dropped (the
                KDS covers live prep). Desktop/iPad are unchanged — they keep both inline in the right-hand
                stack beside the stat boxes (md:block extra-wait + Prep, below). Stat boxes stay on all sizes. */}
            {/* ── 🔴 THE OFFLINE CASE NO LONGER OFFERS RESUME, AND NO LONGER COUNTS DOWN. ──────────────
                RESUME: gated on `pauseReason==='manual'`, which is the KDS's existing rule copied rather
                than reinvented — see its banner: `{pauseReason === 'manual' && <button …>Resume</button>}`.
                🔴 THE OFFLINE BUTTON COULD NEVER HAVE WORKED. `offlinePausedDisplay` is
                `offlinePaused && !(deviceOnline && activeEventLive)`, so for an offline pause this block
                renders ONLY while the device is offline — the button was shown exactly and only in the
                state where its request cannot leave the device. An offline pause is cleared by the next
                successful heartbeat, not by a button.
                COUNTDOWN: `~N min` counts to `online_paused_until`, which the monitor writes as a flat
                now + 2h BACKSTOP — not a prediction. The real exit is a returning heartbeat, and how long
                that takes is UNBOUNDED. Showing the backstop presented the exception as the plan, so it is
                dropped for the offline case. ⚠️ The MANUAL case keeps it: there the deadline IS the
                operator's own chosen duration, which is a real forecast.
                DISMISSAL: offline only, via the notice's existing ack (see `dismissOfflinePauseBlock`).
                ⚠️ THE MANUAL PATH IS UNCHANGED — same copy, same countdown, same Resume button, and it is
                not dismissible, because a manual pause has an action attached and must stay in view. */}
            {paused&&pauseUntilEffective&&!(pauseReason==='offline'&&offlinePauseAcked)&&(()=>{const minsLeft=Math.max(0,Math.round((new Date(pauseUntilEffective).getTime()-Date.now())/60000));const isIndefinite=new Date(pauseUntilEffective).getFullYear()>=2099;const offlineCase=pauseReason==='offline';return<div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 mb-3 text-center">
              {offlineCase
                ? <><p className="text-red-700 font-black text-sm">⏸ {tDash('banner.offlinePaused')}</p>
                    <p className="text-red-600 text-xs mt-1.5">{tDash('banner.offlineResumes')}</p></>
                : <p className="text-red-700 font-black text-sm">⏸ {tDash('banner.paused',{indefinite:isIndefinite?'yes':'no',mins:String(minsLeft)})}</p>}
              {/* Prominent inline Resume — one tap, no hunting in the ··· menu. Clears BOTH paused_until
                  and online_paused_until on the active event (set_paused resume). */}
              {pauseReason==='manual'&&<button onClick={()=>{staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_paused',paused_until:null,eventId:activeEvent?.id})});markPending('pausedUntil',null);markPending('vanPausedUntil',null);setPausedUntil(null);setVanPausedUntil(null);setVanOnlinePausedUntil(null)}} className="mt-2 w-full sm:w-auto bg-red-600 text-white font-black text-sm px-6 py-2.5 rounded-xl hover:bg-red-700 transition-colors">▶ {tDash('banner.resume')}</button>}
              {offlineCase&&<button onClick={dismissOfflinePauseBlock} className="mt-2 text-red-600 text-xs font-bold underline">{tDash('banner.dismiss')}</button>}
            </div>})()}
            {waitMinutes>0&&!paused&&<div className="bg-orange-50 border border-orange-200 rounded-xl px-4 py-3 mb-3 text-center"><p className="text-orange-700 font-black text-sm">⏱ {tDash('banner.extraWait',{mins:String(waitMinutes)})}</p></div>}
            {!walkCards&&(
            <div className="flex flex-col sm:flex-row sm:items-center lg:items-start sm:justify-between mb-3">
              <div className="grid grid-cols-3 gap-2 mb-2 sm:mb-0 sm:flex-1">
                {[{id:'new',label:tDash('orders.statNew'),value:pendingOrders.length,colour:'text-orange-500'},{id:'confirmed',label:tDash('orders.statConfirmed'),value:confirmedOrders.length,colour:'text-green-600'},{id:'done',label:tDash('orders.statDone'),value:otherOrders.length,colour:'text-slate-400'}].map(s=>(
                  <div key={s.id} className="bg-white rounded-xl p-2.5 text-center border border-slate-200 shadow-sm"><p className={`text-xl font-black ${s.colour}`}>{s.value}</p><p className="text-slate-500 text-[11px] font-medium mt-0.5">{s.label}</p></div>
                ))}
              </div>
              {/* Right-hand controls: on lg+ this becomes a stack with Add extra wait ABOVE Prep, beside
                  the stat boxes (the boxes flex-shrink to make room). On sm–lg it's just Prep (unchanged). */}
              <div className={"hidden sm:flex sm:flex-col gap-1.5 sm:ml-2 sm:shrink-0 md:min-w-40"}>{/* review-fixes-1 (26 Dec 2026): at least 160px, wider when "⏱ Add extra wait" needs it (it was cut at a fixed 160px) — the stat boxes give way */}
                <div className={'hidden md:block'}>{renderExtraWait('w-full')}</div>
                <button onClick={()=>setShowPrepList(p=>!p)} className={`font-bold text-xs px-2.5 py-2 rounded-xl transition-colors ${showPrepList?'bg-amber-100 text-amber-700':'bg-slate-100 text-slate-600 hover:bg-slate-200'}`} title={tDash('prep.buttonTitle')}>📋 {tDash('prep.button')}</button>
              </div>
            </div>
            )}
            {!walkCards&&(
            <div className="lg:hidden">
              <DayLoadStrip slots={displaySlots} eventDate={activeEvent?.event_date ?? null} event={activeEvent} variant="strip" time={truck?.time} breachedSlots={breachedSlotTimes} />
            </div>
            )}
            {/* "To make" aggregate box removed (2026-06) — a cook-per-order truck doesn't work from a
                day-wide item total. getAllDayCounts is retained (still used by the completed-order
                summary line and the KDS all-day counts). */}
            {showPrepList&&(()=>{
              const todayStr=getLocalDateInTz(dashTz) // the TRUCK's date (Phase 2B) — pairs with its clock below
              // "Start by" = collection slot − cook time, with NO extra grace buffer (the old +2min
              // padding made it read 11:53 for an 11:55 start, which confused operators). Removed.
              const BUFFER_SECS=0

              // Get all active orders with slots, sorted by slot time
              // 🔴 AN EVENT THAT RUNS PAST MIDNIGHT sorts its slots on the event's timeline (00:15 after 23:45 —
              // lib/event-window.ts) and places each on the right DAY below. Any other event: as before.
              const prepOvernight=!!activeEvent&&crossesMidnight(activeEvent.start_time,activeEvent.end_time)
              const prepMins=(slot:string)=>eventTimeMins(activeEvent?.start_time,activeEvent?.end_time,slot) as number
              const slottedOrders=eventOrders
                .filter(o=>['pending','confirmed','modified'].includes(o.status)&&o.slot)
                .sort((a,b)=>prepOvernight?prepMins(a.slot!)-prepMins(b.slot!):a.slot!.localeCompare(b.slot!))

              // Find the NEXT slot that needs action (start cooking time <= now+5min)
              const currentBatch:typeof slottedOrders=[]
              const upcomingBatches:{id:string;slot:string;startBy:string;minsUntil:number;items:{label:string;qty:number}[];orderNotes:string[]}[]=[]

              // Process each order individually so same-slot orders appear as separate lines.
              // Keyed by order_key (UUID) — display id isn't unique across events.
              const slotGroups:Record<string,typeof slottedOrders>={}
              slottedOrders.forEach(o=>{slotGroups[o.order_key]=[o]})

              Object.entries(slotGroups).forEach(([orderId,slotOrders])=>{
                const slot=slotOrders[0].slot!
                const itemMap:Record<string,number>={}
                const displayItems:Record<string,{label:string;qty:number}>={}
                const addDisplayItem=(name:string,qty:number,mods:string[],note?:string)=>{
                  itemMap[name]=(itemMap[name]||0)+qty
                  const parts=[...mods];if(note)parts.push(`📝 ${note}`)
                  const label=`${name}${parts.length?` (${parts.join(', ')})`:''}`;if(!displayItems[label])displayItems[label]={label,qty:0};displayItems[label].qty+=qty
                }
                slotOrders.forEach(o=>{
                  o.items.forEach((i:any)=>addDisplayItem(i.name,i.quantity,(i.modifiers||[]).map((m:any)=>m.name),i.specialInstructions));
                  (o.deals||[]).forEach((d:any)=>Object.entries(d.slots||{}).forEach(([cat,itemName]:any)=>{
                    if(!itemName)return
                    const mods=((d.slotModifiers||{})[cat]||[]).map((m:any)=>m.name)
                    const note=(d.slotNotes||{})[cat]
                    addDisplayItem(itemName,1,mods,note)
                  }))
                })
                const orderNotes=slotOrders.flatMap(o=>(o.notes?[o.notes]:[]))
                // Calculate cook time for this slot's items
                const catGroups:Record<string,number>={}
                Object.entries(itemMap).forEach(([name,qty])=>{
                  const cat=truckMenu?.items.find(m=>m.name===name)?.category||DEFAULT_CATEGORY_KEY
                  catGroups[cat]=(catGroups[cat]||0)+qty
                })
                let maxSecs=0
                Object.entries(catGroups).forEach(([cat,qty]:[string,number])=>{
                  const cfg=categoryConfigs[cat.toLowerCase()]??getCatConfig(cat)
                  const secs=catCookSecs(qty,cfg)
                  if(secs>maxSecs)maxSecs=secs
                })
                const totalSecs=maxSecs+BUFFER_SECS
                // Date-aware slot datetime (manual s.7: new Date(y,mo-1,d,h,m), never
                // time-of-day vs now) — an 11:30 slot TOMORROW must not compare as
                // 11:30 today, or future-event orders hit "Prep needed now" hours early
                const [slotH,slotM]=slot.split(':').map(Number)
                const orderEventDate=slotOrders[0].event_date
                const hm=`${String(slotH).padStart(2,'0')}:${String(slotM).padStart(2,'0')}`
                const slotDay=orderEventDate||todayStr
                const slotDt=new Date(instantOfLocal(prepOvernight?eventTimeDate(slotDay,activeEvent!.start_time,activeEvent!.end_time,hm):slotDay,hm,dashTz))
                const startDt=new Date(slotDt.getTime()-totalSecs*1000)
                const minsUntilStart=Math.floor((startDt.getTime()-Date.now())/60000)
                const startStr=clockOfInstantInTz(startDt,dashTz)

                if(minsUntilStart<=2){
                  // Due now or within 2 mins — add to current batch
                  slotOrders.forEach(o=>currentBatch.push(o))
                } else {
                  upcomingBatches.push({id:orderId,slot,startBy:startStr,minsUntil:minsUntilStart,items:Object.values(displayItems),orderNotes})
                }
              })

              // Slotless (ASAP) orders: gate by DISTANCE like the slotted branch (Section 9
              // — a far-off order must NEVER show "prep needed now"). ASAP base = max(now,
              // eventStart) (Section 6); start cooking = base − this order's cook time, so
              // startBy = max(now, eventStart − cookTime). A future/not-yet-started event →
              // start is in the future → "Coming up", not the current batch. Event start is
              // parsed LOCAL from event_date + start_time (Section 7), never from now.
              const asapEventStart=activeEvent?.start_time||null
              eventOrders
                .filter(o=>['pending','confirmed','modified'].includes(o.status)&&!o.slot)
                .forEach(o=>{
                  // Per-order display items + cook time (mirrors the slotted branch above)
                  const itemMap:Record<string,number>={}
                  const displayItems:Record<string,{label:string;qty:number}>={}
                  const addDisplayItem=(name:string,qty:number,mods:string[],note?:string)=>{
                    itemMap[name]=(itemMap[name]||0)+qty
                    const parts=[...mods];if(note)parts.push(`📝 ${note}`)
                    const label=`${name}${parts.length?` (${parts.join(', ')})`:''}`;if(!displayItems[label])displayItems[label]={label,qty:0};displayItems[label].qty+=qty
                  }
                  o.items.forEach((i:any)=>addDisplayItem(i.name,i.quantity,(i.modifiers||[]).map((m:any)=>m.name),i.specialInstructions));
                  (o.deals||[]).forEach((d:any)=>Object.entries(d.slots||{}).forEach(([cat,itemName]:any)=>{
                    if(!itemName)return
                    const mods=((d.slotModifiers||{})[cat]||[]).map((m:any)=>m.name)
                    const note=(d.slotNotes||{})[cat]
                    addDisplayItem(itemName,1,mods,note)
                  }))
                  const orderNotes=o.notes?[o.notes]:[]
                  const catGroups:Record<string,number>={}
                  Object.entries(itemMap).forEach(([name,qty])=>{
                    const cat=truckMenu?.items.find(m=>m.name===name)?.category||DEFAULT_CATEGORY_KEY
                    catGroups[cat]=(catGroups[cat]||0)+qty
                  })
                  let maxSecs=0
                  Object.entries(catGroups).forEach(([cat,qty]:[string,number])=>{
                    const cfg=categoryConfigs[cat.toLowerCase()]??getCatConfig(cat)
                    const secs=catCookSecs(qty,cfg)
                    if(secs>maxSecs)maxSecs=secs
                  })
                  const totalSecs=maxSecs+BUFFER_SECS
                  const odate=o.event_date
                  const eventStartMs=(odate&&asapEventStart)
                    ?instantOfLocal(odate,asapEventStart.slice(0,5),dashTz)
                    :null
                  if(eventStartMs===null){
                    // No event start time (walk-up / no schedule): preserve prior behaviour
                    // — today/past is due now; a future-dated order is never "prep now".
                    if(!odate||odate<=todayStr) currentBatch.push(o)
                    return
                  }
                  const startMs=Math.max(Date.now(),eventStartMs-totalSecs*1000)
                  const minsUntilStart=Math.floor((startMs-Date.now())/60000)
                  if(minsUntilStart<=2){
                    currentBatch.push(o)
                  } else {
                    const fmt=(ms:number)=>clockOfInstantInTz(ms,dashTz)
                    upcomingBatches.push({id:o.order_key,slot:`ASAP ~${fmt(startMs+totalSecs*1000)}`,startBy:fmt(startMs),minsUntil:minsUntilStart,items:Object.values(displayItems),orderNotes})
                  }
                })

              // Build current prep map
              // Build ordered list of units in insertion order across orders, then by item position
              // Sort orders by slot then CREATION ORDER (first placed first — same fairness as the
              // order lists; not id.localeCompare, which mis-ranks "10" before "2" and ignores placement)
              const sortedBatch=[...currentBatch].sort((a,b)=>{
                const aSlot=a.slot?(prepOvernight?prepMins(a.slot):parseInt(a.slot.replace(':',''))):99999
                const bSlot=b.slot?(prepOvernight?prepMins(b.slot):parseInt(b.slot.replace(':',''))):99999
                if(aSlot!==bSlot) return aSlot-bSlot
                return new Date(a.created_at).getTime()-new Date(b.created_at).getTime()
              })
              type PrepUnit={name:string;orderId:string;unitIdx:number;cat:string;modLabel:string}
              const allUnits:PrepUnit[]=[]
              sortedBatch.forEach(o=>{
                // Monotonic unitIdx per (order,name) so the pillKey stays unique across
                // BOTH standalone items AND deal constituents that repeat a name (e.g.
                // "Dinner 2 pizzas" = 2× the same pizza) — otherwise pills collide / double-strike.
                const nextIdx:Record<string,number>={}
                const pushUnit=(name:string,cat:string,modLabel:string)=>{
                  const k=`${o.order_key}:${name}`
                  const unitIdx=nextIdx[k]=(nextIdx[k]??-1)+1
                  allUnits.push({name,orderId:o.order_key,unitIdx,cat,modLabel})
                }
                o.items.forEach(item=>{
                  const cat=truckMenu?.items.find(m=>m.name===item.name)?.category||''
                  const parts=(item.modifiers||[]).map((m:any)=>m.name)
                  if(item.specialInstructions)parts.push(`📝 ${item.specialInstructions}`)
                  const modLabel=parts.length?` (${parts.join(', ')})`:''
                  for(let u=0;u<item.quantity;u++) pushUnit(item.name,cat,modLabel)
                })
                // Deal constituents count as cookable units exactly like standalone items
                // (same deal.slots iteration displayItems/getAllDayCounts use). Category comes
                // from the item's own category, so instant constituents (e.g. drinks) fall to
                // Assembly via the kitchen-vs-assembly split below — no deal special-casing.
                ;(o.deals||[]).forEach((d:any)=>Object.entries(d.slots||{}).forEach(([slotKey,itemName]:any)=>{
                  if(!itemName)return
                  const cat=truckMenu?.items.find(m=>m.name===String(itemName))?.category||''
                  const parts=((d.slotModifiers||{})[slotKey]||[]).map((m:any)=>m.name)
                  const note=(d.slotNotes||{})[slotKey]
                  if(note)parts.push(`📝 ${note}`)
                  const modLabel=parts.length?` (${parts.join(', ')})`:''
                  pushUnit(String(itemName),cat,modLabel)
                }))
              })
              // Split into kitchen vs assembly preserving order.
              // Use DB-loaded categoryConfigs — getCategoryTime always returns 0 since
              // prep config moved to the DB, which silently put everything in Assembly.
              const kitchenUnits=allUnits.filter(u=>(categoryConfigs[u.cat.toLowerCase()]?.secs??0)>0)
              const assemblyUnits=allUnits.filter(u=>(categoryConfigs[u.cat.toLowerCase()]?.secs??0)===0)

              return(
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-3">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-black text-amber-700 uppercase tracking-wide">📋 {tDash('prep.title')}</p>
                    <button onClick={()=>setShowPrepList(false)} className="text-amber-400 hover:text-amber-700 text-sm font-bold">×</button>
                  </div>

                  {allUnits.length===0?(
                    <p className="text-amber-600 text-sm">{tDash('prep.nothing')}</p>
                  ):(
                    <div className="space-y-1.5 mb-2">
                      {kitchenUnits.length>0&&(
                        <div>
                          <p className="text-[10px] font-black text-amber-600 uppercase tracking-wide mb-1">🔥 {tDash('prep.kitchen')}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {kitchenUnits.map((u,idx)=>{
                              const pillKey=`${u.orderId}:${u.name}:${u.unitIdx}`
                              const struck=struckPrep.has(pillKey)
                              const ding=()=>{try{const ctx=new((window as any).AudioContext||(window as any).webkitAudioContext)();const o=ctx.createOscillator();const g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.frequency.value=660;g.gain.setValueAtTime(0.2,ctx.currentTime);g.gain.exponentialRampToValueAtTime(0.001,ctx.currentTime+0.3);o.start(ctx.currentTime);o.stop(ctx.currentTime+0.3)}catch{}}
                              return(
                                <button key={pillKey}
                                  onClick={()=>{
                                    if(struck){
                                      setStruckPrep(prev=>{const n=new Set(prev);n.delete(pillKey);return n})
                                      setUndoPrep(null)
                                    } else {
                                      setStruckPrep(prev=>{const n=new Set(prev);n.add(pillKey);return n})
                                      setUndoPrep({name:u.name,qty:1})
                                      setTimeout(()=>setUndoPrep(null),5000)
                                      ding()
                                    }
                                  }}
                                  className={`font-black text-sm px-2.5 py-1 rounded-lg border transition-all active:scale-95 ${struck?'bg-slate-100 border-slate-200 text-slate-400 line-through opacity-50':'bg-white border-amber-200 text-slate-900 hover:border-amber-400'}`}>
                                  {u.name}{u.modLabel}{struck?' ✓':''}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                      {assemblyUnits.length>0&&(
                        <div>
                          <p className="text-[10px] font-black text-amber-600 uppercase tracking-wide mb-1">🥤 {tDash('prep.assembly')}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {assemblyUnits.map((u,idx)=>{
                              const pillKey=`${u.orderId}:${u.name}:${u.unitIdx}`
                              const struck=struckPrep.has(pillKey)
                              return(
                                <button key={pillKey}
                                  onClick={()=>{
                                    if(struck){
                                      setStruckPrep(prev=>{const n=new Set(prev);n.delete(pillKey);return n})
                                      setUndoPrep(null)
                                    } else {
                                      setStruckPrep(prev=>{const n=new Set(prev);n.add(pillKey);return n})
                                      setUndoPrep({name:u.name,qty:1})
                                      setTimeout(()=>setUndoPrep(null),5000)
                                    }
                                  }}
                                  className={`font-bold text-sm px-2.5 py-1 rounded-lg border transition-all active:scale-95 ${struck?'bg-slate-100 border-slate-200 text-slate-400 line-through opacity-50':'bg-white border-amber-200 text-slate-900 hover:border-amber-400'}`}>
                                  {u.name}{u.modLabel}{struck?' ✓':''}
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Upcoming batches — countdown timers */}
                  {upcomingBatches.length>0&&(
                    <div className="border-t border-amber-200 pt-2 mt-1 space-y-1">
                      <p className="text-[10px] font-black text-amber-500 uppercase tracking-wide">{tDash('prep.comingUp')}</p>
                      {upcomingBatches.map(b=>(
                        <div key={b.id} className="flex items-center justify-between text-xs">
                          <span className="text-amber-700 font-bold">
                            {b.items.map(item=>`${item.qty}× ${item.label}`).join(', ')}{b.orderNotes.length>0&&` · 📝 ${b.orderNotes.join(' · ')}`}
                          </span>
                          <span className="text-amber-600 font-black ml-2 shrink-0">
                            {tDash('prep.startBy',{time:formatSlot(b.startBy,dashTime),far:b.minsUntil>=120?'yes':'no',hours:String(Math.round(b.minsUntil/60)),mins:String(b.minsUntil)})}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })()}

            {pendingOrders.length>0&&(
              <div className="mb-4">
                {!walkCards&&<p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2">{tDash('orders.newSection')}</p>}
                <div className="grid grid-cols-1 @md:grid-cols-2 @2xl:grid-cols-3 gap-3">{pendingOrders.map(o=><OrderCard key={o.order_key} anchorId={orderAnchorId(o.order_key,isDemo)} highlight={isDemo&&o.order_key===highlightOrderKey} order={o} truck={truck} event={activeEvent} slots={slots} actionLoading={actionLoading} onAction={doAction} onRefund={submitRefund} onEdit={startEdit} categoryOrder={categoryOrder} itemCategoryMap={itemCategoryMap} catConfigs={catConfigs} kdsMode={truck?.kds_mode??false} showCookingStep={showCookingStep} effectiveOrderReady={inWalk||effectiveOrderReady} ledgerRows={payments[o.order_key]} heldAuthorisation={heldAuthorisations.has(o.order_key)} pendingPayment={paymentOverlay.get(o.order_key)??queuedPayment(o)} conflict={cardConflict(o)} offline={isOffline} vanTakesCash={vanTakesCash} onBuzzer={vanBuzzerCount!=null?setBuzzerTarget:undefined} walk={inWalk?{actions:walkCards?'ready-only':'no-collect',flash:o.order_key===walk?.flashKey}:undefined}/>)}</div>
              </div>
            )}
            {confirmedOrders.length>0&&(
              <div className="mb-4">
                {!walkCards&&<p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2">{tDash('orders.confirmedSection')}</p>}
                <div className="grid grid-cols-1 @md:grid-cols-2 @2xl:grid-cols-3 gap-3">{confirmedOrders.map(o=><OrderCard key={o.order_key} anchorId={orderAnchorId(o.order_key,isDemo)} highlight={isDemo&&o.order_key===highlightOrderKey} order={o} truck={truck} event={activeEvent} slots={slots} actionLoading={actionLoading} onAction={doAction} onRefund={submitRefund} onEdit={startEdit} categoryOrder={categoryOrder} itemCategoryMap={itemCategoryMap} catConfigs={catConfigs} kdsMode={truck?.kds_mode??false} showCookingStep={showCookingStep} effectiveOrderReady={inWalk||effectiveOrderReady} ledgerRows={payments[o.order_key]} heldAuthorisation={heldAuthorisations.has(o.order_key)} pendingPayment={paymentOverlay.get(o.order_key)??queuedPayment(o)} conflict={cardConflict(o)} offline={isOffline} vanTakesCash={vanTakesCash} onBuzzer={vanBuzzerCount!=null?setBuzzerTarget:undefined} walk={inWalk?{actions:walkCards?'ready-only':'no-collect',flash:o.order_key===walk?.flashKey}:undefined}/>)}</div>
              </div>
            )}
            {otherOrders.length>0&&(
              <div className="mb-4">
                {/* In-place expander (V6.1 unified arrow) — the ONE control for the completed
                    list, sitting directly above it so cause and effect are visible. */}
                <button onClick={()=>setShowCompleted(c=>!c)} className="w-full flex items-center justify-between gap-2 py-2 text-left">
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-700">
                    <span className={`transition-transform inline-block text-slate-400 text-xs ${showCompleted?'rotate-90':''}`}>▶</span>
                    {tDash('orders.completedSection',{count:String(otherOrders.length)})}
                  </span>
                  <span className="text-xs text-slate-500 shrink-0">{tDash('orders.doneSummary',{done:String(otherOrders.length-cancelledCount),hasCancelled:cancelledCount>0?'yes':'no',cancelled:String(cancelledCount)})}</span>
                </button>
                {showCompleted&&(
                <div className="space-y-2 mt-1">
                  {otherOrders.map(o=>{
                  // ── THE COLLECTED ORDER'S MONEY MARKER ────────────────────────────────────────────
                  // 🔴 THIS IS THE SURFACE THAT MATTERS FOR 'collected'. A completed order LEAVES the
                  // board, so the card marker can never be seen for the one failure that hides itself
                  // best: the operator taps once, the order clears, and nothing anywhere says the money
                  // is missing. This row is where that order now lives, and the ↩ Undo already sitting
                  // beside it is why: this is the surface an operator already comes to when a completed
                  // order needs correcting.
                  // Same predicate, same words and same red as the card marker — one vocabulary for
                  // "money went wrong on this order", never a second alerting mechanism.
                  const unrecorded=hasUnrecordedPayment(o as never,payments[o.order_key]??[],paymentFailures.has(o.order_key))
                  return (
                    /* 🔴 THE DONE BUCKET NOW CARRIES AN ANCHOR TOO. It had none, so a tap on an order
                       someone else had already completed could never find it and always toasted — a
                       second, independent miss on top of the demo-prefix one. This row is not an
                       OrderCard, so the id goes on the row itself rather than through `anchorId`. */
                    <div key={o.order_key} id={orderAnchorId(o.order_key,isDemo)} className={`bg-white rounded-xl px-4 py-3 flex items-center justify-between ${unrecorded?'border-2 border-red-600':'border border-slate-200'}`}>
                      <div className="min-w-0 flex-1">
                        {unrecorded&&(
                          <p className="text-[11px] font-black text-red-700 mb-1 tracking-wide">⚠ {tDash('orders.paymentNotRecorded')}</p>
                        )}
                        <div className="flex items-center gap-2">
                          <span className="font-black text-slate-700 text-sm">#{o.id}</span>
                          <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${STATUS[o.status]?.bg||'bg-slate-100'} ${STATUS[o.status]?.text||'text-slate-500'}`}>{STATUS[o.status]?tDash('orders.status',{status:o.status}):o.status}</span>
                          {o.slot&&<span className="text-xs text-slate-700">🕐 {formatSlot(o.slot,dashTime)}</span>}
                        </div>
                        <p className="text-slate-500 text-xs mt-0.5 truncate">{o.customer_name} · {Object.entries(getAllDayCounts([o])).map(([name,qty])=>`${qty}× ${name}`).join(', ')}</p>
                        {o.notes&&<p className="text-orange-500 text-xs truncate">📝 {o.notes}</p>}
                      </div>
                      <div className="shrink-0 ml-3 flex items-center gap-2">
                        {/* 🔴 THE REPAIR, NOT JUST THE ALERT. An operator told money is missing and given
                            nothing to do about it will learn to ignore the marker. This fires the SAME
                            'mark_paid' the card offers — one existing action, charging the outstanding
                            balance under the same idempotency key, so re-firing is safe and a no-op if
                            the money did land after all. The marker clears by itself on the next poll
                            because hasUnrecordedPayment re-reads the live balance; nothing is dismissed.
                            Shown ONLY when unrecorded, so a normal completed row is unchanged. */}
                        {unrecorded&&(
                          <button onClick={()=>doAction('mark_paid',o.order_key)} disabled={actionLoading===`mark_paid-${o.order_key}`}
                            className="text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg px-3 py-2 transition-colors active:scale-95 disabled:opacity-50">
                            {actionLoading===`mark_paid-${o.order_key}`?'…':tDash('orders.recordPayment')}
                          </button>
                        )}
                        {/* Later-recovery Undo — collected orders only (not cancelled/rejected). Reuses
                            the same undo_collected action as the toast: reverts ONE stage to the actual
                            previous status (ready/confirmed) + rebuilds capacity. */}
                        {o.status==='collected'&&(
                          <button onClick={()=>doAction('undo_collected',o.order_key)} disabled={actionLoading===`undo_collected-${o.order_key}`}
                            className="text-xs font-bold text-slate-500 hover:text-orange-600 border border-slate-200 hover:border-orange-300 rounded-lg px-3 py-2 transition-colors active:scale-95 disabled:opacity-50">
                            ↩ {tDash('orders.undo')}
                          </button>
                        )}
                        {/* ── 🔴 THE MONEY CHIP THIS ROW NEVER HAD, AND THE ONLY WAY INTO A REFUND FROM HERE.
                            A completed order LEAVES the board, so the card's PAID chip — the tap target for
                            every payment correction — is unreachable for exactly the orders most likely to
                            need one. This is that chip, in the card's own vocabulary and words: PAID,
                            REFUNDED, or the amount given back. Tapping it opens the SAME modal the card
                            opens, so there is one refund UI and not two.
                            ⚠️ RENDERED ONLY WHEN THERE IS SOMETHING TO ACT ON — money recorded against the
                            order. An unpaid or cancelled-before-payment row is unchanged, and the red
                            "Record payment" repair beside it is untouched. */}
                        {(()=>{const bal=getOrderBalance(o as never,payments[o.order_key]??[])
                          if(bal.paidMinor<=0&&bal.status!=='refunded'&&bal.status!=='part_refunded')return null
                          const label=bal.status==='refunded'?tDash('orders.chipRefunded'):bal.status==='part_refunded'?tDash('orders.chipPartRefunded',{amount:formatMinorOrBare(bal.balanceMinor,orderMoney(o,truck?.money),'completed row')}):tDash('orders.chipPaid')
                          const tone=bal.status==='refunded'||bal.status==='part_refunded'?'bg-slate-200 text-slate-700':'bg-green-100 text-green-700'
                          return (
                            <button onClick={()=>setPayModalOrder(o.order_key)} title={tDash('orders.chipTitle')}
                              className={`text-[10px] font-black px-1.5 py-0.5 rounded-full whitespace-nowrap ${tone}`}>{label}</button>
                          )})()}
                        <span className="font-black text-slate-600 text-sm">{formatMajorOrBare(Number(o.total),orderMoney(o,truck?.money),'completed row')}</span>
                      </div>
                    </div>
                  )})}
                </div>
                )}
                {/* ONE modal for the list, driven by which order_key is open. The figures are derived
                    from the SAME ledger rows the chip above read; the server recomputes both. */}
                {payModalOrder&&(()=>{const o=otherOrders.find(x=>x.order_key===payModalOrder)
                  if(!o)return null
                  const rows=payments[o.order_key]??[]
                  const bal=getOrderBalance(o as never,rows)
                  return (
                    // The modal reads the ORDER's format, as it does inside the card.
                    <MoneyProvider fmt={orderMoney(o,truck?.money)}>
                    <PaymentActionsModal open onClose={()=>setPayModalOrder(null)}
                      orderId={String(o.id)} orderKey={o.order_key} paidMinor={bal.paidMinor}
                      cardChargeMinor={rows.filter((r:any)=>r.kind==='charge'&&r.channel==='online').reduce((s:number,r:any)=>s+r.amount_minor,0)}
                      refundedMinor={rows.filter((r:any)=>r.kind==='refund').reduce((s:number,r:any)=>s+r.amount_minor,0)}
                      charges={rows.filter((r:any)=>r.kind==='charge').map((r:any)=>({channel:r.channel,method:r.method??null,amountMinor:r.amount_minor}))}
                      hasReversibleInPersonPayment={rows.some((r:any)=>r.kind==='charge'&&r.channel!=='online'&&r.livemode===true)}
                      onUndoPayment={()=>doAction('undo_mark_paid',o.order_key)}
                      undoLoading={actionLoading===`undo_mark_paid-${o.order_key}`}
                      onRefund={submitRefund}
                      /* 🔴 Same reachability state the offline banner uses (onReachabilityChange →
                         setIsOffline), so this modal recovers on reconnect without a reload. */
                      offline={isOffline}/>
                    </MoneyProvider>
                  )})()}
              </div>
            )}
            {pendingOrders.length===0&&confirmedOrders.length===0&&(
              <div className="text-center py-16">
                <p className="text-4xl mb-3">{truck?.truck_emoji || '🍕'}</p>
                {/* demo-kitchen-4: before the visitor orders, the walkthrough says only "No orders yet" — no second line. */}
                <p className="text-slate-500 font-medium" data-board-empty>{boardUnavailable?tDash('orders.emptyUnavailable'):orders.length===0?(inWalk&&walk?.noOrders?walk.noOrders:tDash('orders.emptyNone')):tDash('orders.emptyAllDone')}</p>
                {!inWalk&&<p className="text-slate-300 text-xs mt-3">{tDash('orders.updated',{time:formatInstantClock(lastRefresh,dashTime,true)})}</p>}
              </div>
            )}
              </div>
              {/* ── 🔴 STICKY REMOVED, NOT REPLACED WITH A DIFFERENT OFFSET ────────────────────────────
                  This was `lg:sticky lg:top-0`, which was correct while <main> scrolled. <main> no longer
                  scrolls at lg, so the panel cannot scroll away and has nothing to stick to — sticky here
                  would be inert at best. Manual section 27 records position:sticky as unreliable in this
                  WebView (the tab bar detaching was the same class), so an inert sticky is not worth
                  keeping. The panel is now simply a bounded flex sibling: pinned by structure, not by
                  position. NO hardcoded offset was introduced to replace it, and none is needed. */}
              <aside className="hidden lg:flex lg:flex-col lg:w-48 lg:flex-shrink-0 lg:min-h-0">
                <DayLoadStrip slots={displaySlots} eventDate={activeEvent?.event_date ?? null} event={activeEvent} variant="sidebar" time={truck?.time} breachedSlots={breachedSlotTimes} />
              </aside>
              </div>
              </>
            )}
          </div>
        )}

        {/* ADD ORDER TAB — always mounted (manual s.22): basket state lives inside
            AddOrderPanel and must survive tab switches. Hidden via CSS, never unmounted. */}
        {truck&&(
          <div className={activeTab==='add'?'h-full min-h-0 flex flex-col':'hidden'}>
          {/* 🔴 A MOUNTED PANEL WITH NO MENU IS A TRAP. The board can be unreachable while the truck
              config is still cached (config lasts 7 days, the menu 24h), and in that window the panel
              would render with an empty item grid — inviting an operator to start an order they cannot
              finish. Say it plainly instead, in the tab they opened to do it.
              ⚠️ Scoped to THIS TAB rather than the whole screen on purpose: the board, the event bar and
              every other tab still work, and a full-screen takeover would flicker while the menu
              hydrates (fetchAll and fetchMenu fail independently and in no fixed order). */}
          {boardUnavailable&&!truckMenu?(
            <div className="h-full flex items-center justify-center px-6">
              <div className="text-center max-w-sm">
                <p className="text-slate-900 font-bold text-base mb-2">{tDash('gate.cantTakeOrders')}</p>
                <p className="text-slate-600 text-sm">{tDash('addTab.noMenuSaved')}</p>
                <p className="text-slate-500 text-sm mt-2">{tDash('gate.openOnceOnline')}</p>
              </div>
            </div>
          ):(
          <AddOrderPanel
            isActive={activeTab==='add'}
            isDemo={isDemo}
            onLockedEventAction={()=>setShowDemoEventLock(true)}
            truck={truck}
            truckMenu={truckMenu}
            menuGroups={menuGroups}
            itemStocks={itemStocks}
            stockStatus={stockStatus}
            stockCheckedAt={lastRefresh}
            offlineConsumedByItem={offlineConsumedByItem}
            offlineConsumedByCat={offlineConsumedByCat}
            categoryStocks={categoryStocks}
            categoryConfigs={categoryConfigs}
            categoryAllowNotes={categoryAllowNotes}
            orders={orders}
            waitMinutes={waitMinutes}
            token={token}
            pin={pin}
            todayEvent={activeEvent}
            categoryOrder={categoryOrder}
            itemCategoryMap={itemCategoryMap}
            showToast={showToast}
            onOrderPlaced={(optimistic?:Order)=>{if(optimistic){setDeviceQueuedOrders(p=>[optimistic,...p])}else{fetchAll(undefined,false,true)}setActiveTab('orders')}}
            onOrderKey={walk?.addOrderKey}
            onOpenEvent={openEvent}
            requestEventPickerOpen={pendingOpenEventPicker}
            onEventPickerOpened={()=>setPendingOpenEventPicker(false)}
            controlledEvent={activeEvent}
            events={upcomingEvents}
            orderCounts={orderCounts}
            onRequestApprove={requestApprove}
            createEvent={createEventAction}
            isOffline={isOffline}
            buzzerCount={vanBuzzerCount}
            onOpenLoyalty={loyaltyPanelOn&&!isDemo?openLoyalty:undefined}
            onSaveBuzzer={async(orderKey,buzzerNumber)=>{await saveBuzzer(orderKey,buzzerNumber)}}
            buzzerPromptEnabled={effectiveBuzzerPrompt}
            vanTakesCash={vanTakesCash}
            offlineCapacity={offlineCapacity}
            isEventLoaded={(id)=>loadedEventIds.has(id)}
            onEventChange={(id)=>{
              // EVENT-SWITCH GATE backstop: never switch to a never-loaded event offline (the picker also
              // greys/blocks these). Online → always allowed. Current event is always in loadedEventIds.
              if(isOffline&&!loadedEventIds.has(id)){showToast(tDash('toast.reconnectToLoad'),'error');return}
              setSelectedEventId(id)
            }}
          />)}
          </div>
        )}

        {/* SETTINGS TAB (setup-time config: printing, auto-accept, offline protection, order-ready
            notifications, kitchen capacity). The service-time Menu & Stock list renders in its own block
            below. Sections relocated VERBATIM from the old Menu & Stock tab — no behaviour change. */}
        {activeTab==='settings'&&(
          // app-fixes-1: every card in its own error boundary — one card that throws can no longer take the whole tab to the
          // error page (components/shared/IsolatedSections.tsx). Same element and class as the <div> it replaces.
          <IsolatedSections className="space-y-4">
            {/* SETTINGS-LOCK notice — the server-backed settings below are disabled offline (they'd fail
                silently / desync the engine). The device-local Printer + Notifications cards (moved to the
                BOTTOM of this tab) stay editable offline. */}
            <Section>{()=>(isOffline&&(
              <div className="bg-slate-100 border border-slate-200 rounded-2xl p-3 text-sm text-slate-600 flex items-center gap-2">
                <span aria-hidden>📴</span>
                {/* TRIMMED 14 August 2026 to the ONE fact nothing else says. The lead — "You're offline —
                    reconnect to change these settings" — is carried persistently by OfflineBanner, which
                    now ends with "Settings are locked." This keeps the EXCEPTION to that rule. */}
                <span>{tDash('settings.offlineStillWorks')}</span>
              </div>
            ))}</Section>
            {/* ⚠️ DEMO MODE keeps this TAB but strips it to the Kitchen-capacity card alone.
                Reason: "adjust kitchen capacity and watch slots respond" is one of the four things the demo
                exists to show (spec Stage 3), and that control lives HERE — hiding the tab outright would
                have removed a required demo capability. So each of the other cards is gated individually
                below (auto-accept, sounds, offline protection, order-ready, printing, notifications), and
                the tab is relabelled "Kitchen" in the tab bar. */}
            {/* ── OFFLINE PROTECTION — FIRST CARD IN THIS TAB (V9.5). Moved to the top deliberately:
                it is the setting with the largest consequence on this screen (it can stop the truck
                taking orders), so it should not sit below three lower-stakes toggles.
                DEMO: VISIBLE BUT DISABLED, not hidden. Offline protection is a genuine selling point, so a
                prospect should see that it exists — but must not be able to switch it on: it interacts with
                the heartbeat-monitor auto-pause, and a demo that silently stops taking orders reads as
                broken rather than as a feature working. Forced OFF, toggle disabled, and the ENABLE path is
                additionally blocked in toggleOfflineProtection so a click can never write set_offline_
                protection — the disabled state is enforced, not just styled. The ⚠️ operator explainer is
                swapped for a calm one-liner; there is nothing here for a visitor to act on. */}
            {/* ✅ RESTORED 5 October 2026, byte-for-byte from `origin/main`. It had been moved into the
                "This event" card as one row with a dropdown; it is its own card again, with the two
                mode radios and the auto-reject delay nested under the mode that owns it.
                🔴 IT WAS ALWAYS PER-EVENT and still is: `truck_events.offline_protection_override`,
                `offline_protection_mode_override`, `offline_auto_reject_mins_override` for the active
                event, never the van's columns. The resolution through the event TYPE is unchanged. */}
            <Section>{()=>(activeEvent&&(
              <div className="p-4 bg-white rounded-2xl shadow-sm border border-slate-200">
                <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{tOff('switchLabel')}{demoLockChip}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{tOff('purpose')}</p>
                  {!isDemo&&<p className="text-xs text-amber-600 mt-1">⚠️ <strong>{tOff('explainerLead')}</strong> {tOff('explainerBody')}</p>}
                </div>
                <Toggle on={isDemo?false:effectiveOfflineProtection} onToggle={()=>toggleOfflineProtection(!effectiveOfflineProtection)} disabled={isOffline||isDemo}/>
                </div>
                {/* ── 🔴 THE TWO MODES — SHOWN ONLY WHEN THE SWITCH IS ON ────────────────────────────
                    WITH THE SWITCH OFF THIS BLOCK DOES NOT RENDER AT ALL: there is nothing to choose
                    between, and a visible mode picker under an off switch reads as a setting that is
                    doing something. The card is then exactly what it was before this change.
                    ⚠️ SAME SHAPE AS MANAGE'S — one radio row per mode, label then help, from the SAME
                    `OFFLINE_PROTECTION_MODES` array, so the two surfaces cannot drift.
                    ⚠️ `role="radio"` + `aria-checked` in a `radiogroup`: these are one choice with two
                    states, not two toggles. */}
                {!isDemo&&effectiveOfflineProtection&&(
                  <div role="radiogroup" aria-label={tOff('switchLabel')} className="mt-3 pt-3 border-t border-slate-100 flex flex-col gap-2">
                    {/* MOVED DOWN FROM THE HEADING. It describes the CHOICE below it, so it reads as the
                        options' lead-in rather than as a summary of the whole box. */}
                    <p className="text-xs text-slate-500">{tOff('cardDescription')}</p>
                    {OFFLINE_PROTECTION_MODES.map(m=>(
                      <div key={m.value} className="flex flex-col gap-2">
                      <button type="button" role="radio" aria-checked={effectiveOfflineMode===m.value}
                        onClick={()=>{if(effectiveOfflineMode!==m.value){void setOfflineMode(m.value)
                          // 🔴 THE DEFAULT IS WRITTEN HERE, AND ONLY HERE. Choosing this mode IS the
                          // operator interaction, so a van with no stored delay gets one at that moment
                          // rather than on render — a van nobody touches keeps NULL and nothing
                          // auto-rejects for it. Skipped when a delay is already stored, so an existing
                          // choice is never overwritten by re-selecting the mode.
                          if(m.value==='no_auto_accept'&&effectiveAutoRejectMins==null)void setAutoRejectMins(OFFLINE_AUTO_REJECT_DEFAULT_MINS)}}}
                        disabled={isOffline}
                        className="flex items-start gap-2.5 w-full text-left disabled:opacity-50">
                        <span className={`w-4 h-4 mt-0.5 rounded-full border-2 flex items-center justify-center shrink-0 ${effectiveOfflineMode===m.value?'border-orange-500':'border-slate-300'}`}>
                          {effectiveOfflineMode===m.value&&<span className="w-2 h-2 rounded-full bg-orange-500"/>}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-800">{tOff(`modes.${m.value}.label`)}</span>
                          <span className="block text-xs text-slate-500">{tOff(`modes.${m.value}.help`)}</span>
                        </span>
                      </button>
                      {/* ── 🔴 THE DELAY BELONGS TO THIS OPTION, SO IT SITS INSIDE IT. ────────────────
                          Indented under the option's own description and with NO divider above it: a
                          rule would have made it read as a separate setting, which is what it looked
                          like before. `pl-6` clears the 16px radio plus its 10px gap so the control
                          lines up with the label text — the same "indent a dependent control under its
                          parent" idiom the buzzer count row uses with `pl-4`.
                          It renders only when this mode is the selected one, and only for this option.
                          🔴 THERE IS NO "OFF". An operator choosing this mode must choose a delay —
                          without one an order can sit indefinitely while the customer is never told it
                          was not accepted, which is what the feature exists to prevent.
                          ⚠️ AND NOTHING IS WRITTEN ON RENDER. A van storing NULL shows the placeholder
                          and stays NULL until the operator picks; the mode itself has already saved. */}
                      {m.value==='no_auto_accept'&&effectiveOfflineMode==='no_auto_accept'&&(
                        <div className="pl-6">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-xs font-semibold text-slate-800">{tOff('autoRejectLabel')}</span>
                            <select
                              value={effectiveAutoRejectMins ?? OFFLINE_AUTO_REJECT_DEFAULT_MINS}
                              aria-label={tOff('autoRejectLabel')}
                              disabled={isOffline}
                              onChange={e=>void setAutoRejectMins(parseInt(e.target.value))}
                              className="border border-slate-200 rounded-lg px-2 py-1 text-slate-700 text-sm bg-white disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-orange-400"
                            >
                              {OFFLINE_AUTO_REJECT_OPTIONS.map(n=><option key={n} value={n}>{tOff('autoRejectOption',{n,count:String(n)})}</option>)}
                            </select>
                          </div>
                        </div>
                      )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}</Section>
            {/* ── delivery-1: THIS EVENT'S DELIVERY SWITCH — only when the truck takes delivery (delivery on, plan, country: the
                server sends truck.delivery only then) and an event is selected. Off = no new delivery orders; pickup stays open
                and the delivery orders already taken carry on ("{n} delivery orders still open – they carry on."). */}
            <Section>{()=>{
              const dCtx=truck?.delivery
              if(!dCtx?.event_id)return null
              const mine=deliveryEventLocal?.eventId===dCtx.event_id?deliveryEventLocal:null
              const off=mine?mine.off:dCtx.event_off===true
              const open=mine?mine.open:(dCtx.open??0)
              return (
              <div className="p-4 bg-white rounded-2xl shadow-sm border border-slate-200" data-dashboard-delivery>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{tDelSet('settings.switch')}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{off?tDelSet('settings.eventOffPickup'):tDelSet('settings.eventOn')}</p>
                    {off&&open>0&&<p className="text-xs font-semibold text-amber-700 mt-1" data-delivery-still-open>{tDelSet('settings.stillOpen',{n:open})}</p>}
                  </div>
                  <Toggle on={!off} onToggle={()=>void setDeliveryEventOff(!off)} disabled={isOffline}/>
                </div>
              </div>
              )
            }}</Section>
            {/* Auto-accept + its dependent "review notes" sub-option read as ONE group (divide-y rows, same
                treatment as the Sounds card). Notes-review only applies when auto-accept is on (conditional).
                FIX 9 — DEMO: fully AVAILABLE and interactive, defaulted ON (set at provision). It genuinely
                works end-to-end here, and toggling it then placing a test order is one of the more
                convincing things a prospect can do. NOT locked. */}
            <Section>{()=>(<div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 divide-y divide-slate-100">
              {/* No conditional bottom padding any more: the notes sub-toggle that used to follow this
                   row is gone, so `pb-3` would pad against nothing. */}
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{tDash('settings.autoAcceptTitle')}</p>
                  <p className="text-slate-500 text-xs mt-0.5">{tDash('settings.autoAcceptHelp')}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-3">
                  {savingAutoAccept&&<span className="text-xs text-slate-400 animate-pulse">{tDash('common.saving')}</span>}
                  <Toggle on={autoAccept} onToggle={()=>saveAutoAccept(!autoAccept)} disabled={isOffline}/>
                </div>
              </div>
              {/* ⚠️ THE "Review orders with notes" TOGGLE WAS REMOVED HERE, and this note is why rather
                  than a gap. Holding a NOTED order for a human is now unconditional — see
                  lib/orders/auto-accept. All 16 trucks stored `true`, so no behaviour changed; the
                  auto-accept description above now says it instead of a switch offering to turn it off. */}
            </div>)}</Section>
            {/* == ORDER SCREEN — THE FOUR SETTINGS THAT SHAPE IT ========================================
                GROUPED 15 August 2026, COMPLETED the same day. Four cards that were scattered down this tab,
                now adjacent and in a fixed order: Menu layout, the paid-step card, the order-ready step, the
                buzzer prompt. Every card is MOVED VERBATIM -- same label, same helper text, same handler, same
                column, same default, same render gate. Nothing about what any of them writes changed.
            
                THE PAID-STEP CARD MOVED AS A WHOLE UNIT, AND THAT IS THE POINT. An earlier pass moved only the
                other three and stopped, because "Take orders without payment" is that card TITLE ROW -- the
                card header below records that the card is titled by its setting, with the cash row nested
                beneath it as a child. Moving the row alone would have left a card with no title whose two
                remaining rows both name it. Moving the CARD keeps that structure intact and orphans nothing.
            
                THE HEADING FOLLOWS THE ORDERS-TAB PATTERN (see the "New -- action needed" and "Confirmed"
                headings): same classes, minus the outer mb-4, because this tab space-y-4 already separates
                siblings and mb-4 would double it. The inner gap-3 is deliberately tighter than that space-y-4
                so the four read as one family rather than four neighbours. */}
            <Section>{()=>(<div>
              <p className="text-xs font-black text-slate-500 uppercase tracking-widest mb-2">{tDash('settings.orderScreen')}</p>
              <div className="flex flex-col gap-3">
            {/* ── MENU LAYOUT — trucks.add_order_layout (MOVED HERE 14 August 2026) ────────────────────
                It was in Manage → Settings and is now here, in ONE place, because this is the screen it
                changes: an operator judging tabs against one scrolling list is standing at the hatch
                looking at the Add order tab, not in Manage. The Manage sub-panel, its resolver constant
                and its update_truck allow-list entry were all removed in the same change — see the note
                left at app/api/manage/route.ts.

                🔴 TRUCK-WIDE ON A MOSTLY-PER-EVENT TAB. Read the amended scope note on the card above
                before assuming otherwise. It writes trucks.add_order_layout through
                `set_add_order_layout` (app/api/dashboard/action/route.ts), the same one-action-one-column
                shape as set_auto_accept — this route has no update_truck and no shared allow-list.

                ⚠️ ITS OWN CARD, not a row in the payment card above: that card's rows are per-event
                payment overrides and this is neither. RADIO rather than a toggle — two named
                alternatives that each need their own explanation, and neither is the "on" state of the
                other. DRAWN radio, never <input type="radio">: a native one paints in the browser's
                accent instead of this page's orange and reads as a foreign control. */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{tDash('settings.layoutTitle')}</p>
                  <p className="text-slate-500 text-xs mt-0.5">{tDash('settings.layoutHelp')}</p>
                </div>
                {savingAddOrderLayout&&<span className="text-xs text-slate-400 animate-pulse shrink-0">{tDash('common.saving')}</span>}
              </div>
              <div className="flex flex-col gap-2 mt-3">
                {([
                  ['tabs',tDash('settings.layoutTabs'),tDash('settings.layoutTabsHelp')],
                  ['scroll',tDash('settings.layoutScroll'),tDash('settings.layoutScrollHelp')],
                ] as const).map(([v,lbl,help])=>{
                  // Anything that is not exactly 'scroll' reads as 'tabs' — the SAME expression
                  // AddOrderPanel uses, so this control and that screen cannot show different answers.
                  const active=(truck?.add_order_layout==='scroll'?'scroll':'tabs')===v
                  return (
                    <button type="button" key={v} disabled={isOffline}
                      onClick={()=>saveAddOrderLayout(v)}
                      className={`w-full text-left flex items-start gap-2 ${isOffline?'opacity-50 cursor-not-allowed':'cursor-pointer'}`}>
                      <span className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${active?'border-orange-500':'border-slate-300'}`}>{active&&<span className="w-2 h-2 rounded-full bg-orange-500"/>}</span>
                      <span className="text-sm">
                        <span className="font-medium text-slate-700">{lbl}</span>
                        <span className="block text-xs text-slate-400">{help}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
            {/* ── TAKING PAYMENT — PER-EVENT OVERRIDES (V9.5) ────────────────────────────────────────
                BOTH settings are now truck DEFAULT + per-event override, so they group cleanly and the
                mixed-scope problem that blocked this grouping is gone. Each writes truck_events only and
                NEVER the trucks column — the defaults belong to Manage → Settings.
                Resolution for both is lib/payments/paid-step.ts, the same helper the order card, the Add
                Order panel and both server handlers use, so nothing here can disagree with them.
                ⚠️ NO GROUP HEADING HERE (V9.6). This card is titled by its SETTING ("Separate paid step"),
                like every other card on this tab, with "Do you take cash?" nested beneath it as a child —
                structurally identical to the auto-accept card two rows above. A "TAKING PAYMENT" group
                label was tried and removed: it is only needed in MANAGE, where three groups share one
                Order settings card, and here the nesting already carries what it was saying. Do not
                reinstate it — and note SUBCARD_HEADING is a MANAGE token; this file no longer imports it. */}
            {/* ══ ⛔ THE "This event" CARD IS DELETED, AND SO IS THE "Prices for this event" SHEET ════
              *                                                                  (5 October 2026)
              * `components/dashboard/ThisEventCard.tsx` and `components/dashboard/EventPricesSheet.tsx`
              * are gone from the repository.
              *
              * 🔴 WHY. The card was never agreed, and what it did was MOVE five controls away from
              * where operators already knew them. Every one of them was a card of its own further
              * down this tab on the live site, and the card's own comment argued that "no control
              * changed screens, only its position within one" — which is exactly the change nobody
              * asked for. A control an operator reaches by muscle memory mid-service is not a layout
              * problem to be tidied.
              *
              * ✅ EACH ONE IS BACK WHERE `origin/main` HAS IT, byte-for-byte in wording and look:
              *     Offline order protection (+ its two modes + the auto-reject delay) — its own card
              *     Do you take cash?            — nested in the "Separate paid step" card
              *     Order-ready step             — its own card
              *     Remind me to add a buzzer    — its own card
              * 🔴 AND THE BEHAVIOUR UNDERNEATH IS UNCHANGED FROM THE CARD, which is the half worth
              * keeping: each still resolves `event hand change ?? event type ?? van/truck default`,
              * and a change here is still a per-event hand change written to `truck_events`.
              *
              * ⚠️ WHAT WENT ELSEWHERE, AND WHERE:
              *   • Collection times — already its own box on this tab. Untouched.
              *   • Stock and items sold — already on Menu & Stock. Untouched.
              *   • PRICES — now a per-item **Price column in Menu & Stock**, on every plan. The
              *     whole-event "own prices" rule and its sheet are deleted; see the tombstone in
              *     app/api/event-types/route.ts.
              *   • EVENT TYPE and the PRIVATE LINK — the dark event bar and `Manage event ▾`.
              *   • The per-deal switches — they were a DUPLICATE. `origin/main` has them in
              *     Manage › Schedule on the event itself, which is still their only home.
              *   • "N settings changed for this event only" and "Reset to <type>" — the count has no
              *     home and is gone; the reset is the "Clear my changes and use <type> exactly"
              *     checkbox inside the Change-event-type confirm, which is where it was already
              *     offered and where it now lives alone. */}
            {/* 🔴 THE PRIVATE LINK & QR PANEL — the SAME component the Events list opens. */}
            {privateLinkData && (
              <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 sm:items-center"
                role="dialog" aria-modal="true" aria-label={tDash('settings.privateLinkDialog')}
                onClick={() => { setPrivateLinkFor(null); setPrivateLinkData(null) }}>
                <div className="w-full max-w-lg" onClick={e => e.stopPropagation()}>
                  <PrivateLinkPanel data={privateLinkData}
                    onReplaced={next => setPrivateLinkData(p => p ? { ...p, token: next.token, url: next.url } : p)} />
                  <button type="button" onClick={() => { setPrivateLinkFor(null); setPrivateLinkData(null) }}
                    className="mt-3 w-full rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow">
                    {tDash('common.close')}
                  </button>
                </div>
              </div>
            )}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 divide-y divide-slate-100">
              {/* ── 🔴 DO NOT ADD PER-EVENT SCOPE WORDING TO THESE ROWS. ────────────────────────────
                  SCOPE IS A PROPERTY OF THE SCREEN, NOT OF EACH SETTING. Dashboard → Settings is
                  PER-EVENT; Manage → Settings is TRUCK-WIDE. That holds for EVERY option on this tab,
                  not just these two, which is exactly why it does not belong in any single row's copy.
                  A row's description says what the setting DOES. The screen says what it applies to.
                  This is a DESIGN DECISION, NOT AN UNCLOSED GAP. Scope wording was removed deliberately
                  on 30 July 2026 — from the heading sub-label ("This event only. Your usual settings
                  live in Manage → Settings.") and from the cash row ("…it switches back after this
                  event"). ⚠️ Do NOT reinstate either, and do NOT add equivalent wording to any other row
                  on this tab. Repeating a screen-level fact per row is what made the card read as a
                  box of unrelated exceptions.
                  Behaviour is unaffected and always was: both toggles write truck_events overrides for
                  the ACTIVE EVENT ONLY and never touch the trucks columns (resolved by
                  lib/payments/paid-step.ts). The toasts still name the event after a tap.

                  ── 🔴 AMENDED 14 AUGUST 2026: "EVERY option on this tab" IS NO LONGER TRUE. ─────────
                  The rule above is kept because it is right about THESE rows and about why per-row
                  scope wording was removed. But the tab now carries settings that are TRUCK-WIDE, and a
                  reader who takes "PER-EVENT" as universal will draw the wrong conclusion about them:
                    • "Menu layout" (trucks.add_order_layout) — added below, in the Add order card.
                    • "Online card payments" (trucks.online_payments_paused_at) — already here, and
                      already flagging itself as the exception in its own header.
                  ⚠️ WHY MENU LAYOUT CROSSES THE BOUNDARY DELIBERATELY: it is a property of the SCREEN
                  THE OPERATOR IS LOOKING AT, not of a night's trading. A per-event copy would ask the
                  same question again at every event and let two events disagree about the shape of the
                  same menu; and the setting is only meaningful WHILE standing at the hatch on this
                  screen, which is where it now lives and is not where Manage is. Scope is still a
                  property of the SCREEN — the screen just no longer has exactly one scope.
                  ⚠️ THE PER-ROW WORDING RULE IS UNCHANGED AND STILL BINDING. The truck-wide rows do
                  NOT say "applies to every event" in their descriptions either; that is what this
                  comment is for. Do not start annotating rows with their scope. */}
              <div className="flex items-center justify-between gap-3 pb-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{tCompletion('paidStepTitle')}</p>
                  <p className="text-slate-500 text-xs mt-0.5">{tDash('settings.paidStepHelp')}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-3">
                  {savingPaidStepOverride&&<span className="text-xs text-slate-400 animate-pulse">{tDash('common.saving')}</span>}
                  <Toggle on={effectivePaidStep} onToggle={()=>savePaidStepOverride(!effectivePaidStep)} disabled={isOffline||!activeEvent}/>
                </div>
              </div>
              {/* ── COMPLETING AN UNPAID ORDER — PER-EVENT OVERRIDE (10 August 2026) ─────────────────
                  A SIBLING of the row above, NOT a child. "Take orders without payment" decides whether
                  the Add Order panel can place an order unpaid; this decides how an unpaid order is
                  COMPLETED. Unpaid orders arrive from the CUSTOMER PATH on every truck, so this must
                  stay live whatever the row above says — it is never disabled by it.
                  ⚠️ NO PER-ROW SCOPE WORDING, per the ruling at the top of this card: scope is a
                  property of THIS SCREEN, not of each setting. The toast names the event after a tap.
                  RADIO SHAPE COPIED FROM MANAGE's "Past the deadline" control — the codebase's existing
                  two-option-with-descriptions pattern. Not a new control style. */}
              <div className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">{tCompletion('completionTitle')}</p>
                    <p className="text-slate-500 text-xs mt-0.5">{tCompletion('completionHelp')}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 ml-3">
                    {savingCompletionOverride&&<span className="text-xs text-slate-400 animate-pulse">{tDash('common.saving')}</span>}
                  </div>
                </div>
                <div className="space-y-1.5 mt-1.5">
                  {/* 🔴 SAME WORDING AS MANAGE, DELIBERATELY — the two surfaces set the same setting at
                      different scopes, so an operator must meet the same sentence in both. If you edit
                      one, edit the other; app/manage/[token]/page.tsx carries the full note.
                      🔴 The button names are QUOTED FROM THE CODE — “Mark paid & collected”, “Mark paid”
                      and “Collected” are the exact `label` strings OrderCard renders. Verify against the
                      code before editing, and change the copy to match the button, never the reverse. */}
                  {([['one',tCompletion('pressesOne'),tCompletion('pressesOneHelp')],
                     ['two',tCompletion('pressesTwo'),tCompletion('pressesTwoHelp')]] as const).map(([v,lbl,help])=>(
                    <button type="button" key={v} onClick={()=>saveCompletionPressesOverride(v)}
                      disabled={isOffline||!activeEvent||savingCompletionOverride}
                      className="w-full text-left flex items-start gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
                      <span className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${effectiveCompletionPresses===v?'border-orange-500':'border-slate-300'}`}>{effectiveCompletionPresses===v&&<span className="w-2 h-2 rounded-full bg-orange-500" />}</span>
                      <span className="text-sm"><span className="font-medium text-slate-700">{lbl}</span><span className="block text-xs text-slate-400">{help}</span></span>
                    </button>
                  ))}
                </div>
              </div>
              {/* ── 🔴 NESTED AS A CHILD OF THE PAID STEP (V9.6). READ BEFORE RE-FLATTENING. ──────────
                  ⚠️ THESE TWO WERE DELIBERATELY DE-NESTED ONCE AND RE-NESTED ON A LAYOUT ARGUMENT. The
                  de-nesting rationale ("they answer different questions") is still in the git history
                  and was the WRONG TEST — two settings can answer different questions and still have
                  one DEPEND on the other, and structure should show the DEPENDENCY, not the semantics.
                  With the paid step OFF, one tap means "paid AND collected" (the button reads
                  `Paid & collected`); a Cash/Card split there would make each button also collect,
                  which "Cash" does not say, and the honest `Cash & collected` needs ~110px against a
                  72px label box at the 240px KDS column. There is no honest way to render the split
                  when the button also collects. Full reasoning at the Manage copy of this row.
                  INDENT + TYPE SCALE copied from the notes-review sub-option above (pl-4, same
                  text-sm/text-xs pair) — one nesting treatment per card, not a new one.
                  ⚠️ Unlike that sub-option this is NOT conditionally rendered: it stays visible and goes
                  DISABLED with the reason inline. Structure shows the relationship, text explains it.
                  Gated on effectivePaidStep — the RESOLVED value for THIS event, not the truck default —
                  so an event that overrides the paid step ON unlocks cash here even when Manage's truck
                  default reads off. That is correct, and it is the one case where this toggle is live
                  while Manage shows the paid step off.
                  ⚠️ Does NOT auto-enable the paid step; does NOT write takes_cash_override=false when
                  the paid step goes off — the stored override is left exactly as the operator set it. */}
              {/* ── 🔴 DE-NESTED AND RE-GATED TO MATCH MANAGE (10 August 2026) ──────────────────────
                  Two corrections to my own earlier change, which fixed the Manage copy of this row and
                  left this one behind — so the two surfaces disagreed about when cash is available.
                  1. THE GATE HAS TWO PARENTS NOW. The cash split renders in two places and they answer
                     to different settings: the Add Order panel's "Take payment" button splits on the
                     paid step, and the ORDER CARD's "Mark paid" button splits on two-press completion.
                     Gating on the paid step alone left a truck with a live "Mark paid" button unable to
                     split it. The condition is the OR of the two, and the note names both.
                  2. THE `pl-4` IS GONE, and NOT by reversing the V9.6 rule. That rule — "structure
                     should show the DEPENDENCY" — is what removes it: indentation is a SINGLE-PARENT
                     notation, it can only point at the row directly above, and that row is now only one
                     of the two ways to unlock this. The indent had stopped showing the dependency and
                     started asserting a wrong one. The disabled state plus the note carry it instead.
                  Both changes match app/manage/[token]/page.tsx exactly; full reasoning is recorded
                  there. Resolution is untouched — effectiveTakesCash still comes from the one resolver. */}
              {/* ✅ RESTORED 5 October 2026, byte-for-byte from `origin/main` — nested beneath the paid
                  step as a child, exactly as the V9.6 note above describes. It writes
                  `truck_events.takes_cash_override` for the active event; resolution through the event
                  TYPE (lib/payments/paid-step.ts) is unchanged. */}
              <div className="pt-3 flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-slate-800">{tDash('settings.takesCashTitle')}</p>
                  <p className="text-slate-500 text-xs mt-0.5">{tDash('settings.takesCashHelp')}</p>
                  {/* 🔴 THE GATE IS GONE — 10 August 2026, matching Manage. The Add Order confirm bar now
                      ALWAYS offers a payment button (the single one when "Take orders without payment" is
                      off, the primary one when it is on), so the cash split has a live parent in every
                      configuration and a disabled toggle here would contradict a button already on
                      screen. Full reasoning at the Manage copy of this row. */}
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-3">
                  {savingTakesCashOverride&&<span className="text-xs text-slate-400 animate-pulse">{tDash('common.saving')}</span>}
                  <Toggle on={effectiveTakesCash} onToggle={()=>saveTakesCashOverride(!effectiveTakesCash)} disabled={isOffline||!activeEvent}/>
                </div>
              </div>
            </div>
            {/* Order-ready step — PER-EVENT on/off (MASTER-SWITCH model: every event has a concrete
                order_ready_override, seeded from the Settings default at creation + bulk-set when the Settings
                master switch flips). Writes order_ready_override=true|false (never null). Gates the orders-screen
                Ready button (effectiveOrderReady) — NOT the email (model A). Shared <Toggle> for size/colour
                consistency with Offline protection / Auto-accept above.
                FIX 7 — DEMO: SHOWN but locked. Customers being emailed the moment their food is ready is a
                headline feature worth seeing; but it emails real addresses and the seeded orders carry NULL
                emails, so it stays non-interactive. */}
            {/* ✅ RESTORED 5 October 2026, byte-for-byte from `origin/main`. Writes
                `truck_events.order_ready_override` for the active event; resolution through the event
                TYPE is unchanged. */}
            {activeEvent&&(
              <div className="flex items-start justify-between gap-4 p-4 bg-white rounded-2xl shadow-sm border border-slate-200">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{tDash('settings.orderReadyTitle')}{demoLockChip}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{tDash('settings.orderReadyHelp')}</p>
                </div>
                <Toggle on={isDemo?false:effectiveOrderReady} onToggle={()=>{if(isDemo)return;setOrderReadyOverride(!effectiveOrderReady)}} disabled={isOffline||isDemo}/>
              </div>
            )}
            {/* ── BUZZER PROMPT — PER-EVENT ONLY ──────────────────────────────────────────────────
                Writes truck_events.buzzer_prompt for the ACTIVE EVENT and NEVER truck_vans.buzzer_count
                — the van default (does this vehicle carry buzzers) belongs to Manage → Settings, and
                this dashboard must not write it. Resolution is resolveBuzzerPrompt (lib/buzzer.ts),
                the same override-then-default idiom resolvePaidStep uses, and the ONLY place that
                chain lives.
                ⚠️ RENDERED ONLY WHEN THE VAN HAS BUZZERS (vanBuzzerCount != null). A van with no
                buzzers has nothing to prompt for, and a disabled toggle would advertise a feature the
                operator cannot reach from this screen.
                ⚠️ NO PER-EVENT SCOPE WORDING in the copy — scope is a property of THIS SCREEN, not of
                each row. See the 🔴 note above the paid-step card. */}
            {/* ✅ RESTORED 5 October 2026, byte-for-byte from `origin/main`. ⚠️ ITS RULE IS UNCHANGED:
                the card renders only when the van has a rack (`vanBuzzerCount != null`), because a van
                with no buzzers has nothing to prompt for — `resolveBuzzerPrompt` (lib/buzzer.ts)
                returns early on exactly that. Resolution through the event TYPE is unchanged. */}
            {activeEvent&&vanBuzzerCount!=null&&(
              <div className="flex items-start justify-between gap-4 p-4 bg-white rounded-2xl shadow-sm border border-slate-200">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{tDash('settings.buzzerPromptTitle')}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{tDash('settings.buzzerPromptHelp')}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {savingBuzzerPrompt&&<span className="text-xs text-slate-400 animate-pulse">{tDash('common.saving')}</span>}
                  <Toggle on={effectiveBuzzerPrompt} onToggle={()=>saveBuzzerPromptOverride(!effectiveBuzzerPrompt)} disabled={isOffline||!activeEvent}/>
                </div>
              </div>
            )}
              </div>
            </div>)}</Section>

            {/* ── 🔴 TEMPORARY — ONLINE CARD PAYMENTS. DELETE THIS WHOLE BLOCK WITH THE SWITCH. ──────
                🔴 DELIBERATELY OUTSIDE THE CARD ABOVE, AND THE SEPARATION IS THE POINT.
                That card's house rule (read the 🔴 note at the top of it) is that SCOPE IS A PROPERTY OF
                THE SCREEN: everything in it is PER-EVENT, so no row repeats it. This control breaks that
                invariant — it is TRUCK-WIDE and writes trucks.online_payments_paused_at — so putting it
                in that card would silently make every neighbouring row's scope a lie. It gets its own
                block, its own heading, and copy that states the scope explicitly, precisely BECAUSE the
                surrounding convention says not to. Do not merge it in.
                ⚠️ IT DOES NOT SELF-EXPIRE. The three overrides above lapse when the event does, because
                nothing seeds them onto the next one. This one persists until an operator clears it —
                correct for a payment incident, and the reason for the persistent banner at the top of
                every tab. Do not add an auto-expiry.
                ⚠️ NOT GATED ON activeEvent, unlike every toggle above. A truck-wide switch must be
                reachable during an incident whether or not an event is selected.
                ⚠️ THE DATE IS NEVER toLocaleString: this is a client component that also renders on the
                server, and a device-locale/device-zone date is a hydration mismatch. Language Phase 2: it is
                the instant's date on the TRUCK's clock in its country's long form (lib/time-utils
                `formatLongDate` — explicit locale, explicit zone, so server and browser agree): GB
                "27 October 2026", US "October 27, 2026" (was the raw UTC ISO "2026-10-27"). The switch
                stores WHEN so this line can exist at all.

                ── 🔴 THE GATE HAS TWO ARMS AND BOTH ARE LOAD-BEARING ─────────────────────────────
                (a) truck.stripe_charges_enabled — the truck can actually take cards. Without this arm
                    the control renders for every truck, including Pizzeria Gusto, which has no Stripe
                    account at all and was being offered a switch for a capability it does not have.
                🔴 (b) truck.online_payments_paused_at — the truck is CURRENTLY PAUSED.
                    THIS ARM IS NOT REDUNDANT AND MUST NOT BE DROPPED. Readiness can be withdrawn at
                    any time: Stripe revokes charges_enabled the moment a requirement falls due, and
                    the account.updated webhook writes that straight to operators. A truck that paused
                    during an incident and then lost readiness would, under (a) alone, have the ONLY
                    control that can clear the pause disappear from the screen — leaving it paused with
                    no way out, and the banner above still telling it to "turn it back on" with nothing
                    to turn. THE WAY OUT MUST NEVER BE HIDDEN. Arm (b) is what guarantees that: a
                    non-null paused_at is exactly the state in which the control is indispensable.
                ⚠️ OR, never AND. (a) alone is a truck that can take cards and is not paused — show it.
                (b) alone is a truck that is paused and cannot take cards — show it, because it needs
                the way out. Both is the ordinary paused-but-ready case. Neither is Gusto.
                ⚠️ The BANNER above is deliberately gated on (b) ONLY and is not touched by this: a
                paused truck must keep seeing why cards are off wherever it is in the app. */}
            <Section>{()=>((truck?.stripe_charges_enabled === true || truck?.online_payments_paused_at != null) && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{tDash('settings.cardsTitle')}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {tDash('settings.cardsHelp')}
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    {tDash('settings.cardsScope')}
                  </p>
                  {truck?.online_payments_paused_at&&(
                    <p className="text-xs font-semibold text-amber-700 mt-1.5">
                      {tDash('settings.cardsOffSince',{date:formatLongDate(localDateOfInstant(String(truck.online_payments_paused_at),dashTime.timeZone),dashTime)})}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {savingOnlinePaymentsPause&&<span className="text-xs text-slate-400 animate-pulse">{tDash('common.saving')}</span>}
                  {/* ON means "we take cards", so the stored value is INVERTED at both ends: the toggle
                      reads !pausedAt, and tapping saves !pausedAt (currently on ⇒ pause). */}
                  <Toggle on={!truck?.online_payments_paused_at} onToggle={()=>saveOnlinePaymentsPaused(!truck?.online_payments_paused_at)} disabled={isOffline}/>
                </div>
              </div>
            </div>
            ))}</Section>

            {/* SOUNDS — same trucks.sound_config as Manage → Settings (mirrors automatically). Which alerts
                fire; the on/off MASTER is the per-device header toggle.
                DEMO: HIDDEN. Was briefly shown-but-locked; reverted because the sound model is moving to
                PER-DEVICE (the per-truck "which sounds" split is being retired — see the V9.0 note), so
                advertising this card would be showing a prospect a control that won't exist where they'd
                go looking for it. Better to show nothing than to promise the wrong shape. */}
            <Section>{()=>(!isDemo&&(()=>{
              const sc=soundCfg
              return (
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 divide-y divide-slate-100">
                  <div className="pb-3">
                    <p className="text-sm font-semibold text-slate-800">{tDash('settings.soundsTitle')}</p>
                    <p className="text-slate-500 text-xs mt-0.5">{tDash('settings.soundsHelp')}</p>
                  </div>
                  <div className="py-3">
                    <p className="text-sm font-semibold text-slate-800 mb-1.5">{tDash('settings.newOrderSound')}</p>
                    <div className="space-y-1">
                      {([['needs_confirming',tDash('settings.soundNeedsConfirming')],['all',tDash('settings.soundAll')]] as const).map(([val,label])=>(
                        <button key={val} onClick={()=>!isOffline&&saveSoundConfig({...sc,new_orders:val})} disabled={isOffline} className="flex items-center gap-2.5 w-full text-left py-1 disabled:opacity-50">
                          <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${sc.new_orders===val?'border-orange-500':'border-slate-300'}`}>{sc.new_orders===val&&<span className="w-2 h-2 rounded-full bg-orange-500"/>}</span>
                          <span className="text-sm text-slate-700">{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{tDash('settings.dueSoundTitle')}</p>
                      <p className="text-slate-500 text-xs mt-0.5">{tDash('settings.dueSoundHelp')}</p>
                    </div>
                    <Toggle on={sc.order_due} onToggle={()=>saveSoundConfig({...sc,order_due:!sc.order_due})} disabled={isOffline}/>
                  </div>
                </div>
              )
            })())}</Section>
            {/* The offline-pause alert ALWAYS fires (the per-device suppression toggle was removed) —
                an operator must never be able to silence "your orders were paused while you were away".
                The per-event ack still prevents re-firing for the same pause. */}
            {/* ── COLLECTION TIMES — PER EVENT ─────────────────────────────────────────────────────
                The SAME box as Manage → Settings, with the same copy and the same controls. What differs
                is scope, and per this card's house rule scope is a property of THE SCREEN, not of a row:
                Manage sets the van, this screen sets THIS EVENT. 🔴 NO "this event only" WORDING — the
                30 July ruling above the paid-step card forbids per-row scope copy and it applies here.
                🔴 THE CONTROLS SHOW THE EFFECTIVE PAIR, not the stored one. An event with no override of
                its own shows its van's values, so the operator sees what is actually in force rather
                than a blank. The tickbox is ticked when the effective operator value came from an
                explicit override — the event's if it has one, otherwise the van's.
                🔴 EVERY CHANGE WRITES BOTH EVENT COLUMNS. Untick writes operator NULL ("same as
                customers for this event"), so a 10 that was tried and unticked is not kept.
                🔴 "Use my usual setting" writes BOTH to null and the event follows its van again. It is
                the only route back, and the dashboard's own note above USUAL_SETTING_TOAST names this
                exact control as the way to restore it.
                🔴 POSITION: DIRECTLY ABOVE THE KITCHEN CAPACITY CARD, matching Manage → Settings, where
                the same box sits directly above the same card. Moved here 17 September 2026; nothing
                but its position changed. */}
            <Section>{()=>(activeEvent&&(
              /* ⚠️ THE `id` STAYS, AND IT NOW HAS NO IN-APP CONSUMER (5 October 2026). It was the anchor
                 the deleted "This event" card's Collection times row scrolled to. It is kept because
                 it is a stable hook for the render harnesses that measure this box, and because an
                 `id` on a card costs nothing — but nothing links to it any more. */
              <div id="collection-times-box" className="p-4 bg-white rounded-2xl shadow-sm border border-slate-200">
                <p className="text-sm font-semibold text-slate-800">{tDash('settings.intervalsTitle')}</p>
                <p className="text-xs text-slate-500 mt-0.5 mb-3">{tDash('settings.intervalsHelp')}</p>
                {!eventIntervalsAvailable ? (
                  /* The columns could not be read, so the controls would be lying about what is stored.
                     One line, no controls — and every other setting on this tab is untouched. */
                  <p className="text-xs text-slate-500">{tDash('settings.intervalsUnavailable')}</p>
                ) : (() => {
                  const ov = eventIntervals[activeEvent.id] ?? {}
                  const evCustomer = ov.collection_interval_mins_override
                  const hasEventOv = evCustomer !== null && evCustomer !== undefined
                  // EFFECTIVE pair: the event's when it has one, else the van's.
                  const customer = hasEventOv ? normaliseInterval(evCustomer) : normaliseInterval(vanIntervalPair.customer)
                  const evOperator = ov.operator_collection_interval_mins_override
                  // Ticked iff the effective operator value came from an EXPLICIT override.
                  const overrideOn = hasEventOv
                    ? (evOperator !== null && evOperator !== undefined)
                    : normaliseInterval(vanIntervalPair.truck) !== normaliseInterval(vanIntervalPair.customer)
                  const operator = overrideOn
                    ? (hasEventOv ? normaliseInterval(evOperator) : normaliseInterval(vanIntervalPair.truck))
                    : customer
                  return (
                    <div className="flex flex-col gap-3">
                      <label className="block">
                        <span className="text-sm font-semibold text-slate-800">{tDash('settings.customerTimes')}</span>
                        <select
                          value={customer}
                          aria-label={tDash('settings.customerTimes')}
                          disabled={isOffline||savingIntervals}
                          onChange={e=>saveCollectionIntervals(normaliseInterval(parseInt(e.target.value)),overrideOn?operator:null)}
                          className="mt-1 w-full border border-slate-200 rounded-lg px-2 py-1 text-slate-700 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-50">
                          {INTERVAL_CHOICES.map(n=><option key={n} value={n}>{tDash('settings.everyMinutes',{n,count:String(n)})}</option>)}
                        </select>
                        <p className="text-xs text-slate-500 mt-1">
                          {tDash('settings.canPick',{who:overrideOn?'customers':'everyone',example:intervalExample(customer)})}
                        </p>
                      </label>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={overrideOn}
                          aria-label={tDash('settings.differentTimes')}
                          disabled={isOffline||savingIntervals}
                          onChange={e=>saveCollectionIntervals(customer,e.target.checked?customer:null)}
                          className="accent-orange-500"
                        />
                        <span className="text-sm text-slate-800">{tDash('settings.differentTimes')}</span>
                      </label>
                      {overrideOn&&(
                        <label className="block">
                          <span className="text-sm font-semibold text-slate-800">{tDash('settings.yourTimes')}</span>
                          <select
                            value={operator}
                            aria-label={tDash('settings.yourTimes')}
                            disabled={isOffline||savingIntervals}
                            onChange={e=>saveCollectionIntervals(customer,normaliseInterval(parseInt(e.target.value)))}
                            className="mt-1 w-full border border-slate-200 rounded-lg px-2 py-1 text-slate-700 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-50">
                            {INTERVAL_CHOICES.map(n=><option key={n} value={n}>{tDash('settings.everyMinutes',{n,count:String(n)})}</option>)}
                          </select>
                          <p className="text-xs text-slate-500 mt-1">{tDash('settings.youCanPick',{example:intervalExample(operator)})}</p>
                        </label>
                      )}
                      {/* 18 September 2026: ONE conditional line under the selects, from the shared rule
                          (misalignedCookingCategory) — shown only when the EFFECTIVE interval (yours when
                          ticked, else the customers') is not a whole multiple of a cooking category's prep.
                          Same line, same rule, on Manage. */}
                      {(() => { const mc = misalignedCookingCategory(overrideOn ? operator : customer, truckMenu?.categories ?? []); return mc ? <p className="text-xs text-amber-700 mt-1">{collectionTimesHint(mc)}</p> : null })()}
                      <div className="flex items-center gap-3">
                        {hasEventOv&&(
                          <button
                            onClick={()=>saveCollectionIntervals(null,null)}
                            disabled={isOffline||savingIntervals}
                            className="text-xs font-semibold text-orange-600 hover:text-orange-700 disabled:opacity-50">
                            {tDash('settings.useUsual')}
                          </button>
                        )}
                        {savingIntervals&&<span className="text-xs text-slate-400 animate-pulse">{tDash('common.saving')}</span>}
                      </div>
                    </div>
                  )
                })()}
              </div>
            ))}</Section>

            {/* Kitchen capacity — its own card now (was nested in Stock & availability). Event-scoped
                ceiling + category scope; the control's bold "Kitchen capacity" label doubles as the
                card heading. One tight, left-aligned unit (max-w stops it stretching on the wide
                dashboard); mirrors Settings. Reads/writes via service-role /api/dashboard +
                update_van_settings (Section 10). Behaviour unchanged. */}
            <Section>{()=>(activeEvent&&(
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4">
                <div>
                  <p className="text-sm font-semibold text-slate-800 tracking-wide mb-3">{tDash('settings.capacityTitle')}</p>
                  {/* Items(batch) / Prep / capacity-membership AND the Total-capacity ceiling — aligned
                      to ONE shared 4-column template (V7.8 §42): CATEGORY · ITEMS · PREP · COUNTS TO
                      TOTAL CAPACITY. The category grid and the Total-capacity grid use the SAME
                      grid-template-columns (same container ⇒ identical widths) so the ceiling row lines
                      up under the category rows. ALL writes unchanged: updateCategoryField
                      (prep_secs/batch_size), toggleCatCapacityDash (counts_toward_capacity),
                      saveKitchenCapacity, saveCapacityWindow. Cooking cats (prep>0) lock-checked; instant
                      cats toggle once a capacity is set. PrepTimeSelect + off-grid preservation unchanged.
                      The window select stays PLAIN MINUTES (capacity window ≠ a prep time). */}
                  {truckMenu?.categories&&truckMenu.categories.length>0&&(
                    <div className={`${KITCHEN_CAPACITY_GRID} gap-y-2 items-center`}>
                      <span className="min-w-0 truncate text-[11px] font-bold uppercase tracking-wide text-slate-400">{tDash('settings.colCategory')}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{tDash('settings.colItems')}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{tDash('settings.colPrep')}</span>
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400 text-center leading-tight" title={tDash('settings.colCountsTitle')}>{tDash('settings.colCounts')}</span>
                      {truckMenu.categories.map(catObj=>{
                        const hasCap=kitchenCapacity!=null
                        const locked=(catObj.prep_secs??0)>0
                        const capDisabled=locked||!hasCap||!activeEvent.van_id||isOffline
                        return(
                          <Fragment key={catObj.id??catObj.name}>
                            <span className="min-w-0 truncate text-slate-700 font-medium text-sm">{catObj.name}</span>
                            {/* ITEMS = batch_size — shared <BatchSizeSelect> atom (∞ + 1..20 + off-grid).
                                ∞ = no batch limit (null), unchanged write (updateCategoryField 'batch_size'). */}
                            <BatchSizeSelect
                              ariaLabel={tDash('settings.batchAria',{category:catObj.name})}
                              disabled={isOffline}
                              valueSize={catObj.batch_size}
                              onChange={val=>{setTruckMenu(prev=>prev?{...prev,categories:prev.categories?.map(c=>c.id===catObj.id?{...c,batch_size:val??undefined}:c)}:prev);updateCategoryField(catObj.id??'','batch_size',val)}}
                              className="w-full border border-slate-200 rounded-lg px-2 py-1 text-slate-700 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400" />
                            <PrepTimeSelect
                              valueSecs={catObj.prep_secs}
                              disabled={isOffline}
                              ariaLabel={tDash('settings.prepAria',{category:catObj.name})}
                              onChange={secs=>{setTruckMenu(prev=>prev?{...prev,categories:prev.categories?.map(c=>c.id===catObj.id?{...c,prep_secs:secs}:c)}:prev);updateCategoryField(catObj.id??'','prep_secs',secs)}}
                              className="w-full border border-slate-200 rounded-lg px-2 py-1 text-slate-700 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"/>
                            <label className={`flex items-center justify-center ${capDisabled?'cursor-not-allowed':'cursor-pointer'}`}
                              title={locked
                                ? tDash('settings.countsLocked')
                                : !hasCap ? tDash('settings.countsNoCap')
                                : tDash('settings.countsTick')}>
                              <input type="checkbox"
                                checked={locked?true:!!catObj.counts_toward_capacity}
                                disabled={capDisabled}
                                onChange={()=>{if(!locked&&hasCap&&catObj.id)toggleCatCapacityDash(catObj.id,!catObj.counts_toward_capacity)}}
                                className="w-4 h-4 accent-orange-600 cursor-pointer disabled:cursor-not-allowed"/>
                            </label>
                          </Fragment>
                        )
                      })}
                    </div>
                  )}
                  {/* Total-capacity ceiling — SAME column template ⇒ aligns under the categories.
                      ITEMS column holds the kitchen_capacity ceiling, PREP column holds the WINDOW
                      (plain whole minutes — NOT PrepTimeSelect; the engine reads capacity_window_mins
                      as minutes). Same saveKitchenCapacity / saveCapacityWindow writes.
                      DEMO: SHOWN, and deliberately UNSET. Provisioning passes kitchen_capacity: null, so
                      this renders its existing null state (∞ = no van-level ceiling) and the MAINS category
                      batch alone governs — one number, one story. Same principle as offline protection:
                      a real feature a prospect should see exists, not something to hide. */}
                  <div className={`${KITCHEN_CAPACITY_GRID} items-center ${truckMenu?.categories&&truckMenu.categories.length>0?'mt-2 pt-2.5 border-t border-slate-100':''}`}>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-semibold text-slate-800">{tDash('settings.totalCapacity')}</span>
                      {/* The van chip beside Total capacity — same rule, same field: on a one-van truck
                          it names the only van there is. Q4 of docs/van-name-visibility-report.md listed
                          this site; it is covered here rather than left as the header's odd one out. */}
                      {activeEvent.van_id&&activeVanName&&activeVanCount!==1&&(
                        <span className="text-[10px] font-bold text-teal-700 bg-teal-50 border border-teal-200 rounded px-1.5 py-0.5 flex-shrink-0">🚐 {activeVanName}</span>
                      )}
                    </div>
                    <select
                      value={kitchenCapacity??''}
                      aria-label={tDash('settings.totalCapacityAria')}
                      disabled={!activeEvent.van_id||isOffline}
                      onChange={e=>saveKitchenCapacity(e.target.value===''?null:parseInt(e.target.value))}
                      className="w-full border border-slate-200 rounded-lg px-2 py-1 text-slate-700 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-slate-50">
                      <option value="">∞</option>
                      {Array.from({length:20},(_,i)=>i+1).map(n=>(
                        <option key={n} value={n}>{tDash('settings.items',{n,count:String(n)})}</option>
                      ))}
                    </select>
                    <select
                      value={capacityWindowMins}
                      aria-label={tDash('settings.windowAria')}
                      disabled={!activeEvent.van_id||kitchenCapacity==null||isOffline}
                      onChange={e=>saveCapacityWindow(parseInt(e.target.value))}
                      className="w-full border border-slate-200 rounded-lg px-2 py-1 text-slate-700 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-slate-50">
                      {capacityWindowOptionsFor(capacityWindowMins).map(n=>(
                        <option key={n} value={n}>{tDash('settings.windowEvery',{duration:formatPrepSecs(n*60,dashTime.locale)})}</option>
                      ))}
                    </select>
                    <span/>
                  </div>
                  {!activeEvent.van_id&&(
                    <p className="text-xs text-amber-600 font-medium mt-1.5">⚠ {tDash('settings.assignTruck')}</p>
                  )}
                  {/* The per-category "Counts" tick boxes now live in the grid above (one aligned column). */}
                  {kitchenCapacity==null&&activeEvent.van_id&&truckMenu?.categories&&truckMenu.categories.length>0&&(
                    <p className="text-xs text-slate-400 mt-1.5">{tDash('settings.setCapacityFirst')}</p>
                  )}
                  {kitchenCapacityNeedsPrepWarning(kitchenCapacity, truckMenu?.categories)&&(
                    <div className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">{tCap('warning')}</div>
                  )}
                  {/* Language Phase 1d: the explainer is ONE message pair, kitchenCapacity.desc / .example, read here and by
                      Menu › Kitchen capacity (it was dashboard.settings.capacityDesc / capacityExample here and a
                      second, drifted copy inline in Manage). */}
                  <p className="text-xs text-slate-400 mt-2">{tCap('desc')}</p>
                  <p className="text-xs text-slate-400 mt-1">{tCap('example')}</p>
                </div>
              </div>
            ))}</Section>
            {/* Device-specific iPad-only cards LAST — both render null on web / non-native, so mobile & desktop
                show none of this block and the SHARED settings above (auto-accept → offline protection →
                order-ready → kitchen capacity) sit in the same relative order on every surface. Kitchen ticket
                printing: iPad-native + Max-gated inside the component. Notifications: iPad-native, device-local.
                DEMO: both hidden — hardware/device configuration a prospect has nothing to point at. */}
            {/* ── 🔴 THE WEBSITE EMBED AND CUSTOM DOMAIN CARDS MOVED TO MANAGE → SETTINGS. ──────────
                They were mounted here and they write TRUCK-WIDE columns (`trucks.embed_enabled`,
                `trucks.custom_domain`), which puts them on the wrong side of the rule this same file
                states ninety lines above: **Dashboard → Settings is PER-EVENT; Manage → Settings is
                TRUCK-WIDE.** Nothing about either card was per-event, so neither belonged on this tab.
                ⚠️ **NOT DELETED — RELOCATED**, with their gating carried across unchanged. See
                app/manage/[token]/page.tsx (SettingsTab, above the danger zone) and §46 of the manual.
                🔴 DO NOT RE-ADD THEM HERE. A truck-wide setting on the per-event screen is the exact
                confusion the scope rule exists to prevent. */}
            <Section>{()=>(!isDemo&&truck&&<PrintingSettings features={features} mode={truck.print_trigger_mode==='on_confirmed'?'on_confirmed':'lead_time'} onChangeMode={savePrintTriggerMode} connected={printing.status.connected} statusDetail={printing.status.detail} waitingCount={printing.waitingCount} time={truck.time}/>)}</Section>
            <Section>{()=>(!isDemo&&<NotificationSettings token={token}/>)}</Section>
          </IsolatedSections>
        )}

        {/* MENU & STOCK TAB (service-time: per-event stock + availability operators adjust mid-service) */}
        {activeTab==='stock'&&(
          <div className="space-y-4">
            {/* Stock is EDITABLE offline (unlike Settings, which lock) — changes are optimistic + durably
                queued and reconcile on reconnect. Distinct affordance so the operator knows it's safe to edit. */}
            {/* ── 🔴 THE MENU & STOCK OFFLINE NOTICE WAS DELETED HERE (14 August 2026). ─────────────────
                It read "You're offline — stock changes are saved on this device and will sync when you
                reconnect" — which OfflineBanner now says persistently, with a COUNT, on every tab. It
                added nothing this tab did not already have on screen above it. */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-3 sm:p-4">
              {/* ══ 🔴 THE HEADER, WITH THE PRICE EDITOR'S ONE BUTTON ════════════════════════════════
                  ⛔ **IT WAS A FULL-WIDTH GREY BAR UNDER THE TITLE AT 390px** (`w-full sm:w-auto`), on
                  the rule that a phone button drops to its own row. Dominic, on the device: make it a
                  compact outlined button on the title row. 🔴 A FULL-WIDTH SOLID BAR READS AS THE
                  CARD'S PRIMARY ACTION, and this card's primary action is the stock controls below it —
                  the price editor is a mode you occasionally enter. The size now matches the job.
                  ⚠️ `items-center`, NOT `items-start`: with the button on the same line as the title at
                  every width, the two should sit on one baseline rather than hang from the top.
                  ⛔ `flex-wrap` STAYS — in EDIT MODE the one button becomes two (Cancel + Save) and
                  those keep their `w-full sm:w-auto` phone rule, because two buttons on a 390px title
                  row would leave neither wide enough to read. Save is the only orange thing on this
                  card: its other controls write immediately, so orange here means "commit".
                  Measured in both engines by scripts/event-types-render.cjs. */}
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <p className="text-sm font-semibold text-slate-800 tracking-wide">{tDash('stock.itemsTitle')}</p>
                {priceEditing?(
                  <div className="flex items-center gap-2 w-full sm:w-auto" data-price-edit-actions>
                    <button type="button" onClick={cancelPriceEdit} disabled={priceSaving}
                      className="flex-1 sm:flex-none bg-slate-100 text-slate-700 font-bold px-3 py-1.5 rounded-lg hover:bg-slate-200 text-xs disabled:opacity-50">
                      {tSvc('eventPriceCancel')}
                    </button>
                    <button type="button" onClick={()=>void savePriceEdit()} disabled={priceSaving}
                      className="flex-1 sm:flex-none bg-orange-600 text-white font-bold px-3 py-1.5 rounded-lg hover:bg-orange-700 text-xs disabled:opacity-50">
                      {priceSaving?tDash('common.saving'):tSvc('eventPriceSave')}
                    </button>
                  </div>
                ):(
                  /* ⚠️ DISABLED UNTIL 20261011 IS APPLIED (`priceReady`) and with no event selected.
                     An editor whose save would 400 is worse than none. */
                  <button type="button" onClick={()=>setPriceEditing(true)} disabled={!priceReady||!activeEvent}
                    data-price-edit-open
                    className="shrink-0 border border-slate-300 bg-white text-slate-700 font-bold px-2.5 py-1 rounded-lg hover:bg-slate-50 text-xs disabled:opacity-40">
                    {tSvc('eventPriceEdit')}
                  </button>
                )}
              </div>
              {/* ⚠️ THE DESCRIPTION NAMES PRICES NOW, because the card took a Price column (5 October
                  2026). It no longer says "these reset each event" — an item LIMIT does reset, but a
                  PRICE does not: it is a row in `event_item_prices` for this event and it stays until
                  the operator clears it. One sentence cannot claim both, and the false half would be
                  the one about money. */}
              <p className="text-slate-500 text-xs mb-4">{tSvc('eventItemsCardDescription')}</p>
              {/* 🔴 THE EDIT-MODE NOTE, BLUE, UNDER THE HEADER. Its second sentence is a promise the
                  screen keeps: the limit steppers and the Available switches really are disabled
                  below. The live line is added only for an `open` event, from the server's own
                  `live` flag, so the screen and the route cannot disagree about that. */}
              {priceEditing&&(
                <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2" data-price-edit-note>
                  <p className="text-xs text-blue-800">{tSvc('eventPriceEditNote')}</p>
                  {eventPriceLive&&<p className="text-xs font-semibold text-blue-900 mt-0.5">{tSvc('eventPriceLiveNote')}</p>}
                </div>
              )}
              {truckMenu&&stockLoading?(
                // This event's stock hasn't resolved yet (never-viewed) — skeleton, NOT empty/stale rows.
                <div className="space-y-2 animate-pulse">
                  {[0,1,2,3].map(i=><div key={i} className="h-10 bg-slate-100 rounded-xl" />)}
                </div>
              ):truckMenu?(
                <>
                {/* Column headers — line up with the fixed LIMIT (w-16) + AVAILABLE (w-12) columns on every
                    row below; pr-2 matches the item rows' p-2 right inset so each label sits over its column. */}
                <div className="flex items-center gap-1 sm:gap-2 pr-[9px] mb-2" data-stock-head>
                  <span className="flex-1" />
                  {/* 🔴 PRICE FIRST, THEN LIMIT, THEN AVAILABLE — the order the brief asks for, and the
                      order of consequence: what it costs, how many there are, whether it is on at all.
                      ⚠️ `w-20` NOT `w-16`: a four-character money box ("£12.50") does not fit the limit
                      column's width, and measured at 390px a narrower box clipped the decimals.
                      ══ 🔴 THE HEADINGS ARE SHORTER THAN THEIR COLUMNS' OLD WORDS ════════════════════
                      ⛔ "ITEM LIMIT" IS 10 CHARACTERS IN A 64px COLUMN AND "AVAILABLE" IS 9 IN A 48px
                      ONE — at 10px black uppercase with `tracking-wide` both overflowed their column
                      and ran into the neighbour, which is how a heading comes to sit over the wrong
                      control. 🔴 THE COLUMN WIDTHS ARE NOT WHAT CHANGED: `w-20`/`w-16`/`w-12` are the
                      row cells' widths too, and moving them would move every control under them. The
                      WORDS changed instead — "LIMIT" and "ON" fit, and each still sits centred over
                      its own column at 390px. ⚠️ THE FULL WORDS SURVIVE WHERE THERE IS ROOM FOR THEM:
                      every limit input and every switch keeps its own `aria-label`, so a screen reader
                      still hears "Available" and not "On". */}
                  <span className="w-[3.75rem] sm:w-20 shrink-0 text-center text-[10px] font-black uppercase tracking-wide text-slate-400">{tSvc('eventPriceColumnLabel')}</span>
                  <span className="w-12 sm:w-16 shrink-0 text-center text-[10px] font-black uppercase tracking-wide text-slate-400">{tDash('stock.colLimit')}</span>
                  <span className="w-11 sm:w-12 shrink-0 text-center text-[10px] font-black uppercase tracking-wide text-slate-400">{tDash('stock.colOn')}</span>
                </div>
                <div className="space-y-5">
                  {Object.entries(menuGroups).map(([cat,items])=>{
                    const catStock=categoryStocks.find(s=>s.category===cat)
                    const catDefStock=truckMenu?.categories?.find(c=>c.name.toLowerCase()===cat.toLowerCase())?.default_stock??null
                    const catCount=catStock?.stock_count??catDefStock??null; const catOrdered=activeEvent?((catStock?.orders_count??0)+(offlineConsumedByCat.get(cat)??0)):0
                    const isCatDefault=catStock?.stock_count==null&&catDefStock!=null
                    const catRem=catCount!==null?catCount-catOrdered:null
                    const catObj=truckMenu?.categories?.find(c=>c.name.toLowerCase()===cat.toLowerCase())
                    // Category OFF this event → its item rows follow visibly: dimmed + inputs/toggle disabled.
                    // DISPLAY/input-disable ONLY — each item's stored state is untouched (GATE), so reopening
                    // the category restores exactly what was there.
                    const catClosed=catStock?.available===false
                    return(
                      <div key={cat}>
                        {/* Mobile: two lines. Desktop: one line via hidden sm:flex */}
                        <div className="mb-2 pb-2 border-b border-slate-100">
                          {/* Line 1 (mobile) / full row (desktop) */}
                          <div className="flex items-center gap-1 sm:gap-2 pr-[9px]" data-stock-row="category">
                            <div className="flex-1 min-w-0" data-stock-cat-name>
                              {/* app-fixes-1 (Dominic's approved phone layout): the NAME on line 1, the counts ("Reste : N", sold, closed) on
                                  line 2 underneath — never beside the name, where they pushed the limit box and the switch off the card at 320px. */}
                              <p className="text-sm font-black text-orange-600 uppercase tracking-wide [overflow-wrap:anywhere]">{cat.charAt(0).toUpperCase()+cat.slice(1)}</p>
                              {(catOrdered>0||catRem!==null||catStock?.available===false)&&<p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5" data-stock-cat-counts>{catOrdered>0&&<span className="text-xs font-medium text-slate-500 whitespace-nowrap">{tDash('stock.catSold',{count:String(catOrdered)})}</span>}{catRem!==null&&<span className={`text-xs font-bold whitespace-nowrap ${catRem<=5?'text-orange-500':'text-slate-500'}`}>{tDash('stock.left',{count:String(catRem)})}</span>}{catStock?.available===false&&<span className="text-[10px] font-black text-red-500 bg-red-100 px-1.5 py-0.5 rounded-full">{tDash('stock.closed')}</span>}</p>}
                            </div>
                            {/* Prep & batch moved to the "Total capacity" section (V7.8 §42) — this card is per-event STOCK only. */}
                            <div className="flex items-center gap-1 sm:gap-2">
                              {/* ⚠️ A SPACER UNDER THE PRICE COLUMN. A CATEGORY has no price — only an
                                  item does — so this cell is deliberately empty rather than carrying a
                                  control nothing could write. Without it the category's limit box sits
                                  under the Price header and every column below reads as shifted. */}
                              <span className="w-[3.75rem] sm:w-20 shrink-0" aria-hidden />
                              <div className="flex flex-col items-center gap-0.5 w-12 sm:w-16 shrink-0" data-stock-col="limit">
                                <input type="number" inputMode="numeric" min="0" placeholder="∞" disabled={priceEditing}
                                  value={catStockDrafts[cat] ?? (catCount??'').toString()}
                                  onFocus={()=>setCatStockDrafts(d=>({...d,[cat]:(catCount??'').toString()}))}
                                  onChange={e=>setCatStockDrafts(d=>({...d,[cat]:e.target.value}))}
                                  onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();else if(e.key==='Escape'){skipStockBlurRef.current=true;e.currentTarget.blur()}}}
                                  onBlur={()=>{
                                    const raw=catStockDrafts[cat]; const skip=skipStockBlurRef.current; skipStockBlurRef.current=false
                                    setCatStockDrafts(d=>{const n={...d};delete n[cat];return n})
                                    if(skip||raw===undefined)return
                                    const p=raw.trim()===''?null:parseInt(raw,10)
                                    const next=p!==null&&!isNaN(p)?Math.max(0,p):null
                                    if(next!==(catStock?.stock_count??null))updateCategoryStock(cat,next)
                                  }}
                                  className={`w-12 sm:w-16 border rounded-lg px-2 py-1.5 text-base sm:text-xs text-center font-bold text-slate-900 max-sm:px-1 max-sm:[appearance:textfield] max-sm:[&::-webkit-inner-spin-button]:appearance-none max-sm:[&::-webkit-outer-spin-button]:appearance-none focus:outline-none focus:ring-2 focus:ring-orange-400 ${isCatDefault?'border-blue-200 bg-blue-50 text-blue-700':'border-orange-200 bg-orange-50'}`}
                                  title={isCatDefault?tDash('stock.defaultStockTitle'):tDash('stock.categoryStockTitle')}/>
                                {isCatDefault&&<span className="text-[9px] text-blue-400 font-medium">{tDash('stock.default')}</span>}
                              </div>
                              {/* AVAILABLE column — per-event category enable/disable (GATE). Off = closed for this
                                  event: hidden from customers (tab vanishes) + blocked at submit; auto-reverts next event. */}
                              {/* ⛔ LOCKED IN PRICE-EDIT MODE, like every other limit and availability
                                  control on this card. A category switched off mid-price-edit would
                                  change which items can be ordered at all while prices are unsaved. */}
                              <span className="w-11 sm:w-12 shrink-0 flex justify-center" data-stock-col="on"><Toggle on={catStock?.available??true} disabled={priceEditing} onToggle={()=>updateCategoryAvailable(cat,!(catStock?.available??true))}/></span>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5 sm:ml-2">
                          {groupBySubcategory(items, catObj?.subcategories)
                            .filter(g=>g.items.length>0)
                            .map(group=>(
                            <div key={group.id ?? '__ungrouped'} className="space-y-1.5">
                              {group.name&&<p className="text-xs font-black text-orange-500 uppercase tracking-wider">{group.name}</p>}
                              {group.items.map(item=>{
                            const stock=itemStocks.find(s=>s.name===item.name)
                            // isAvailable: check itemStocks first (override), then fall back to menu
                            const isAvailable = stock ? (stock.available ?? true) : (item.available ?? true)
                            // no_item_cap = "follow category" → no individual cap → itemCount null (empty box,
                            // inherits the category pool) REGARDLESS of any default_stock.
                            const followsCategory=!!stock?.no_item_cap
                            const itemCount=followsCategory?null:(stock?.stock_count ?? item.default_stock ?? null)
                            const itemOrdered=activeEvent?((stock?.orders_count??0)+(offlineConsumedByItem.get(item.name)??0)):0
                            const itemRem=itemCount!==null?itemCount-itemOrdered:null
                            // Drives the input's default-state border/tooltip (the visible "default"
                            // label + "reset to default" link were removed — reset is still reachable
                            // by typing the default number back in).
                            const isDefault=!followsCategory&&stock?.stock_count==null&&item.default_stock!=null
                            /* ── 🔴 THIS EVENT'S PRICE FOR THIS ITEM (5 October 2026) ─────────────────
                             * `priceOwn` present ⇒ THIS EVENT typed it, so the box is blue with an ×.
                             * `shownPrice` is what a customer pays: the server's `charged` figure where
                             * event pricing moved it, else the menu price. ⛔ NO ARITHMETIC HERE — a
                             * `menu × rule` expression on this screen is how a column comes to promise
                             * a price the till does not take. */
                            /* ⚠️ `item.id` IS OPTIONAL ON THE TYPE because the CUSTOMER menu does not
                             * carry it; this screen always fetches with `?dashboard=1`, which does. A
                             * missing id means the price column shows the menu figure and is not
                             * editable — degrading rather than keying every item off `undefined`. */
                            const itemId=item.id
                            /* `pending` is the operator's unsaved intent for this item, if any:
                             * a number, or null meaning "clear back to the type/menu". */
                            const pending=itemId&&itemId in pricePending?pricePending[itemId]:undefined
                            /* 🔴 WHOSE PRICE IS SHOWN, IN ORDER: the unsaved intent, then the server's
                             * own charged figure, then the menu. A cleared-but-unsaved item shows the
                             * FALLBACK, which is what saving would make it. */
                            const serverCharged=(itemId?eventCharged[itemId]:undefined)??item.price
                            const fallbackPrice=(itemId?eventFallback[itemId]:undefined)??item.price
                            const shownPrice=pending===undefined?serverCharged:(pending===null?fallbackPrice:pending)
                            /* 🔴 IS THIS PRICE THIS EVENT'S OWN? The unsaved intent wins, so the blue
                             * treatment follows the operator's edit before it is saved. */
                            const priceOwn=pending===undefined
                              ?(itemId?eventOwnPrice[itemId]:undefined)!==undefined
                              :pending!==null
                            const priceEditable=priceEditing&&!!itemId&&priceReady&&!catClosed
                            /* ⛔ LIMITS AND AVAILABILITY ARE LOCKED WHILE PRICES ARE BEING EDITED. One
                             * act at a time: a half-finished price edit must not be entangled with a
                             * stock change the operator did mean to keep — and the blue note above
                             * promises exactly this. */
                            const stockLocked=catClosed||priceEditing
                            return(
                              <div key={item.name} data-stock-row="item" className={`flex items-center gap-1 sm:gap-2 p-2 rounded-xl border ${catClosed?'bg-slate-50 border-slate-100 opacity-50':!isAvailable?'bg-red-50 border-red-200':'bg-slate-50 border-slate-100'}`}>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    {/* ⛔ THE PRICE IS NOT BESIDE THE NAME ANY MORE (5 October 2026,
                                        Dominic). It lived here when this card had no price column; now
                                        that it has one, two figures for one dish on one row is a reader
                                        asking which is which — and the one beside the name was the MENU
                                        price, i.e. not what a customer at this event pays. The column
                                        shows what they pay, and the note under the name shows the menu
                                        figure only where this event has changed it. */}
                                    <p className={`font-bold text-sm min-w-0 [overflow-wrap:anywhere] ${!isAvailable?'text-red-500':'text-slate-800'}`}>{item.name}</p>
                                    {!isAvailable&&<span className="text-[10px] font-black text-red-500 bg-red-100 px-1.5 py-0.5 rounded-full">{tDash('stock.soldOut')}</span>}
                                    {/* Show "X left" ONLY for an item with its OWN cap (itemRem !== null) — never echo
                                        the category number onto every item (the category header row shows {catRem} left).
                                        No ≤N threshold on this stock-management surface: the operator set the cap and wants
                                        to see it at any value. DISPLAY only — gating/enforcement is unchanged. */}
                                    {isAvailable&&itemRem!==null&&<span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${itemRem<=3?'text-red-600 bg-red-100':itemRem<=10?'text-orange-600 bg-orange-100':'text-slate-500 bg-slate-100'}`}>{tDash('stock.left',{count:String(itemRem)})}</span>}
                                  </div>
                                  {itemOrdered>0&&<p className="text-xs text-slate-600 mt-0.5">{tDash('stock.itemSold',{count:String(itemOrdered)})}</p>}
                                  {/* ── 🔴 "menu £12.00 · this event only" — ONLY WHEN THIS EVENT SET IT ─
                                      It names the MENU price, not the difference: "+£1" would restate
                                      what the box already shows and would be wrong the moment the menu
                                      price moved underneath it. ⛔ NOT SHOWN for a price the TYPE moved
                                      — that is not "this event only", and labelling it so would tell
                                      the operator a festival-wide price was a one-off. */}
                                  {priceOwn&&(
                                    <p className="text-[11px] text-blue-500 mt-0.5">{tSvc('eventPriceOwnNote',{hasType:eventTypeName!=null?'yes':'no',type:eventTypeName??'',price:formatMajorOrBare(fallbackPrice,truck?.money,'event price note')})}</p>
                                  )}
                                </div>
                                {/* ══ 🔴 THE PRICE COLUMN — WHAT CUSTOMERS PAY AT THIS EVENT ════════════
                                    The value is the SERVER's (`priceAtEvent`, the function the submit
                                    route charges with), never computed here. Pressing it types a price
                                    for THIS EVENT ONLY.
                                    🔴 A CHANGED PRICE IS A BLUE OUTLINED BOX WITH AN ×, which is the
                                    same treatment the Event types grid gives a typed price — so the two
                                    screens say "someone set this by hand" the same way.
                                    ⚠️ PRESS-AND-LEAVE, OR TYPING THE SAME NUMBER, SAVES NOTHING. The
                                    blur compares against the price currently SHOWN, which is the rule
                                    the limit box beside it already follows and the rule the grid
                                    follows. Without it every stray tap would write a row.
                                    ⚠️ DISABLED UNTIL 20261011 IS APPLIED (`priceReady`) and while the
                                    category is closed — a box whose save would 400 is worse than none,
                                    and a closed category's items cannot be ordered at any price. */}
                                <div className="flex flex-col items-end gap-0.5 w-[3.75rem] sm:w-20 shrink-0" data-stock-col="price">
                                  {priceEditing?(
                                    /* ── EDIT MODE: an input, blue and with an × when it is this
                                       event's own. ⚠️ `pricePending` IS WHAT IT WRITES, never the
                                       network — nothing leaves the page until Save. */
                                    <div className="relative w-[3.75rem] sm:w-20">
                                      <input type="text" inputMode="decimal" disabled={!priceEditable}
                                        aria-label={tDash('stock.priceAria',{item:item.name})}
                                        value={(itemId?priceDrafts[itemId]:undefined) ?? editableAmount(shownPrice,truck?.money)}
                                        onFocus={()=>{ if(itemId)setPriceDrafts(d=>({...d,[itemId]:editableAmount(shownPrice,truck?.money)})) }}
                                        onChange={e=>{if(itemId)setPriceDrafts(d=>({...d,[itemId]:e.target.value}))}}
                                        onKeyDown={e=>{
                                          if(e.key==='Enter')e.currentTarget.blur()
                                          /* ⛔ ESCAPE IS **CANCEL**, FOR THE WHOLE EDITOR, not just this
                                           * box — the brief's rule. Reverting one field while leaving
                                           * the others pending would be a third state nobody asked for. */
                                          else if(e.key==='Escape'){skipPriceBlurRef.current=true;e.currentTarget.blur();cancelPriceEdit()}
                                        }}
                                        onBlur={()=>{
                                          if(!itemId)return
                                          const raw=priceDrafts[itemId]; const skip=skipPriceBlurRef.current; skipPriceBlurRef.current=false
                                          setPriceDrafts(d=>{const n={...d};delete n[itemId];return n})
                                          if(skip||raw===undefined)return
                                          const trimmed=raw.trim()
                                          /* ⚠️ EMPTY CLEARS IT, which is the keyboard route to the same
                                           * place the × goes. `cleanTypedPrice` is the SERVER's own
                                           * validator, so the box refuses exactly what the route
                                           * refuses rather than refusing a bit less. */
                                          const next=trimmed===''?null:cleanTypedPrice(trimmed)
                                          /* ⚠️ PRESS-AND-LEAVE, OR THE SAME NUMBER, RECORDS NOTHING. */
                                          if(next!==null&&Math.abs(next-shownPrice)<0.005)return
                                          if(next===null&&!priceOwn)return
                                          setPricePending(p=>({...p,[itemId]:next}))
                                        }}
                                        className={`w-[3.75rem] sm:w-20 border rounded-lg px-2 py-1.5 text-base sm:text-xs text-right font-bold focus:outline-none focus:ring-2 focus:ring-orange-400 disabled:opacity-50 ${priceOwn?'border-blue-300 bg-blue-50 text-blue-700 pr-5':'border-slate-200 bg-white text-slate-900'}`}
                                        title={priceOwn?tDash('stock.ownPriceTitle'):tDash('stock.priceTitle')}/>
                                      {priceOwn&&priceEditable&&itemId&&priceDrafts[itemId]===undefined&&(
                                        <button type="button" aria-label={tDash('stock.clearPriceAria',{item:item.name})}
                                          onClick={()=>setPricePending(p=>({...p,[itemId]:null}))}
                                          className="absolute right-0.5 top-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-blue-100 text-blue-600 hover:bg-blue-200 text-[10px] font-bold flex items-center justify-center">
                                          &times;
                                        </button>
                                      )}
                                    </div>
                                  ):(
                                    /* ── 🔴 NORMAL STATE: PLAIN TEXT. Not a box, not clickable, not
                                       focusable — right-aligned so a column of prices reads as money.
                                       Blue where this event has its own. ⛔ IT IS A `<p>`, SO THERE IS
                                       NOTHING TO TAB INTO AND NOTHING TO CHANGE BY ACCIDENT, which is
                                       the whole point of the two modes. */
                                    <p data-event-price className={`w-[3.75rem] sm:w-20 text-right text-sm font-bold tabular-nums ${priceOwn?'text-blue-700':'text-slate-800'}`}>
                                      {truckAmount(shownPrice)}
                                    </p>
                                  )}
                                </div>
                                <div className="flex flex-col items-center gap-0.5 w-12 sm:w-16 shrink-0" data-stock-col="limit">
                                  <input type="number" inputMode="numeric" min="0" placeholder="–" disabled={stockLocked}
                                    value={stockDrafts[item.name] ?? (itemCount??'').toString()}
                                    onFocus={()=>setStockDrafts(d=>({...d,[item.name]:(itemCount??'').toString()}))}
                                    onChange={e=>setStockDrafts(d=>({...d,[item.name]:e.target.value}))}
                                    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();else if(e.key==='Escape'){skipStockBlurRef.current=true;e.currentTarget.blur()}}}
                                    onBlur={()=>{
                                      const raw=stockDrafts[item.name]; const skip=skipStockBlurRef.current; skipStockBlurRef.current=false
                                      setStockDrafts(d=>{const n={...d};delete n[item.name];return n})
                                      if(skip||raw===undefined)return
                                      const trimmed=raw.trim()
                                      const p=trimmed===''?null:parseInt(trimmed,10)
                                      const next=p!==null&&!isNaN(p)?Math.max(0,p):null
                                      if(next===null){
                                        // empty → follow category (no individual cap this event)
                                        if(!followsCategory)updateStock(item.name,isAvailable,null,cat,true)
                                      }else if(next!==(stock?.stock_count??null)||followsCategory){
                                        // a number → individual cap this event
                                        updateStock(item.name,isAvailable,next,cat,false)
                                      }
                                    }}
                                    /* ⚠️ NAMED FOR THE SAME REASON THE SWITCH BESIDE IT IS — the
                                       heading over this column is now "Limit". */
                                    aria-label={tDash('stock.limitAria',{item:item.name})}
                                    className={`w-12 sm:w-16 border rounded-lg px-2 py-1.5 text-base sm:text-xs text-center font-bold max-sm:px-1 max-sm:[appearance:textfield] max-sm:[&::-webkit-inner-spin-button]:appearance-none max-sm:[&::-webkit-outer-spin-button]:appearance-none focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white disabled:cursor-not-allowed disabled:bg-slate-100 ${isDefault?'border-blue-200 text-blue-600':'border-slate-200'}`} title={catClosed?tDash('stock.categoryClosedTitle'):isDefault?tDash('stock.defaultStockTitle'):followsCategory?tDash('stock.followsCategoryTitle'):tDash('stock.itemStockTitle')}/>
                                </div>
                                {/* ⛔ LOCKED WHILE PRICES ARE BEING EDITED — `stockLocked`, which the
                                    blue note above promises. One act at a time.
                                    ══ 🔴 `ariaLabel` ADDED 10 OCTOBER 2026, WITH THE SHORTER HEADING ═══
                                    ⛔ THIS SWITCH HAD NO ACCESSIBLE NAME AT ALL. The column heading was
                                    the only thing naming it, it is not associated with the control by
                                    any markup, and that heading is now the two letters "On" because
                                    "AVAILABLE" overflowed its 48px column at 390. ⚠️ SHORTENING THE
                                    VISIBLE WORD IS WHAT MADE THIS WORTH FIXING RATHER THAN NOTING: a
                                    screen reader now hears the dish's own name and "Available". */}
                                <span className="w-11 sm:w-12 shrink-0 flex justify-center" data-stock-col="on"><Toggle on={isAvailable} disabled={stockLocked} ariaLabel={tDash('stock.availableAria',{item:item.name})} onToggle={()=>updateStock(item.name,!isAvailable,stock?.stock_count??null,cat,!!stock?.no_item_cap)}/></span>
                              </div>
                            )
                          })}
                            </div>
                            ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
                </>
              ):<p className="text-slate-400 text-sm animate-pulse">{tDash('stock.loadingMenu')}</p>}
            </div>

            {/* ── OPTIONS — STANDING shared-pool stock (item 3) ───────────────────────────
                Re-sourced from item.modifierGroups (Stage B emptied category.modifierGroups) and
                deduped by opt.id so a shared option (e.g. prawn) on many dishes shows ONCE. This
                stock is STANDING — it spans the whole service and does NOT reset per event (unlike
                the item stock above). Toggling sold-out / setting "N left" applies across ALL dishes
                that use the option, instantly. */}
            {truckMenu&&(()=>{
              // Dedupe options by id, bucketed by their group (in item/group encounter order).
              const seen=new Set<string>()
              const buckets:{id:string;name:string;options:ModifierOption[]}[]=[]
              const byId:Record<string,{id:string;name:string;options:ModifierOption[]}>={}
              for(const it of (truckMenu.items||[])){
                for(const g of ((it as MenuItem).modifierGroups||[])){
                  let b=byId[g.id]
                  if(!b){b={id:g.id,name:g.name,options:[]};byId[g.id]=b;buckets.push(b)}
                  for(const o of (g.options||[])){
                    if(seen.has(o.id))continue
                    seen.add(o.id)
                    b.options.push(o)
                  }
                }
              }
              const total=buckets.reduce((n,b)=>n+b.options.length,0)
              if(total===0)return null
              return(
                <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 mt-4">
                  <p className="text-sm font-semibold text-slate-800 tracking-wide mb-1">{tDash('stock.optionsTitle')}</p>
                  <p className="text-slate-500 text-xs mb-4">{tDash.rich('stock.optionsHelp',{b:chunks=><span className="font-semibold">{chunks}</span>})}</p>
                  <div className="space-y-3">
                    {buckets.map(grp=>(
                      <div key={grp.id} className="space-y-1.5">
                        {buckets.length>1&&<p className="text-xs font-black text-orange-500 uppercase tracking-wider">{grp.name}</p>}
                        {grp.options.map(opt=>{
                          const isOptOn=opt.available!==false
                          const optCount=opt.stock_count??null // null = untracked/unlimited (standing)
                          return(
                            <div key={opt.id} className={`flex items-center gap-2 p-2 rounded-xl border ${!isOptOn?'bg-red-50 border-red-200':'bg-slate-50 border-slate-100'}`}>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className={`font-bold text-sm ${!isOptOn?'text-red-500':'text-slate-800'}`}>{opt.name}{opt.price_adjustment!==0&&<span className="text-slate-600 font-normal ml-1.5">{opt.price_adjustment>0?`+${truckAmount(opt.price_adjustment)}`:`-${truckAmount(Math.abs(opt.price_adjustment))}`}</span>}</p>
                                  {!isOptOn&&<span className="text-[10px] font-black text-red-500 bg-red-100 px-1.5 py-0.5 rounded-full">{tDash('stock.soldOut')}</span>}
                                  {isOptOn&&optCount!==null&&<span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${optCount<=3?'text-red-600 bg-red-100':optCount<=10?'text-orange-600 bg-orange-100':'text-slate-500 bg-slate-100'}`}>{tDash('stock.left',{count:String(optCount)})}</span>}
                                </div>
                              </div>
                              <div className="flex flex-col items-center gap-0.5">
                                <input type="number" inputMode="numeric" min="0" placeholder="∞"
                                  value={optStockDrafts[opt.id] ?? (optCount??'').toString()}
                                  onFocus={()=>setOptStockDrafts(d=>({...d,[opt.id]:(optCount??'').toString()}))}
                                  onChange={e=>setOptStockDrafts(d=>({...d,[opt.id]:e.target.value}))}
                                  onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();else if(e.key==='Escape'){skipStockBlurRef.current=true;e.currentTarget.blur()}}}
                                  onBlur={()=>{
                                    const raw=optStockDrafts[opt.id]; const skip=skipStockBlurRef.current; skipStockBlurRef.current=false
                                    setOptStockDrafts(d=>{const n={...d};delete n[opt.id];return n})
                                    if(skip||raw===undefined)return
                                    const trimmed=raw.trim()
                                    const p=trimmed===''?null:parseInt(trimmed,10)
                                    const next=p!==null&&!isNaN(p)?Math.max(0,p):null // blank = untracked/unlimited
                                    if(next!==optCount)updateModifierOptionStock(opt.id,next)
                                  }}
                                  className="w-16 border border-slate-200 rounded-lg px-2 py-1.5 text-base sm:text-xs text-center font-bold focus:outline-none focus:ring-2 focus:ring-orange-400 bg-white" title={tDash('stock.standingTitle')}/>
                              </div>
                              <Toggle on={isOptOn} onToggle={()=>updateModifierOptionAvailable(opt.id,!isOptOn)}/>
                            </div>
                          )
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )
            })()}
            {truckMenu&&Object.keys(menuGroups).length>0&&(
            <div className="space-y-4">
            <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 text-xs text-slate-500 space-y-1 mt-4">
              <p className="font-bold text-slate-700">{tDash('stock.howTitle')}</p>
              <p>• {tDash.rich('stock.howCategory',{b:chunks=><span className="font-semibold">{chunks}</span>})}</p>
              <p>• {tDash.rich('stock.howItem',{b:chunks=><span className="font-semibold">{chunks}</span>})}</p>
              <p>• {tDash('stock.howFirst')}</p>
              <p>• {tDash.rich('stock.howAvailable',{b:chunks=><span className="font-semibold">{chunks}</span>})}</p>
              <p>• {tDash('stock.howEdit')}</p>
            </div>
            </div>
            )}
          </div>
        )}
      </main>

      {/* Offline-pause reconnect notice — surfaces that the safety net fired while the device was away.
          Read-only: triggered by the durable last_offline_pause_at marker, ack'd per-device via localStorage. */}
      {showOfflinePausedNotice&&(
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl text-center">
            <div className="text-3xl mb-2">📡</div>
            <h3 className="font-black text-slate-900 text-base mb-1">{tDash('offlineNotice.title')}</h3>
            <p className="text-slate-600 text-sm">{tDash('offlineNotice.body')}</p>
            <button onClick={ackOfflinePausedNotice} className="mt-5 w-full bg-orange-600 text-white font-black text-sm py-3 rounded-xl hover:bg-orange-700 transition-colors">{tDash('common.ok')}</button>
          </div>
        </div>
      )}

      {/* Event-cancel gate — the SHARED modal (components/shared/EventCancelModal), the same one manage
          and the KDS use. It replaced a window.confirm whose safe button read "Cancel". */}
      {eventCancelTarget&&(
        <EventCancelModal
          time={truck?.time}
          event={eventCancelTarget}
          affectedOrderCount={eventCancelCount}
          busy={eventCancelBusy}
          onKeep={()=>setEventCancelTarget(null)}
          onConfirm={(reason,note)=>{void doCancelEvent(eventCancelTarget.id,reason,note)}}
        />
      )}

      {/* ── CHANGE FINISH TIME — THE SHARED MODAL, the same one the KDS mounts ───────────────────────
          🔴 THIS IS THE REPLACEMENT FOR `Extend event +30 min`. Same component, same validation, same
          confirm copy, same affected-order count as the KDS — the divergence was the point of the change.
          ⚠️ `eventOrders` is this screen's per-event list; the modal excludes terminal statuses itself, so
          both surfaces count "due after" the same way rather than each pre-filtering to its own idea of
          live. This screen holds ledger data the KDS does not, and NONE of it is passed — the control
          decides nothing about money. */}
      {finishTimeTarget&&(
        <EventFinishTimeModal
          event={finishTimeTarget}
          orders={eventOrders}
          busy={finishTimeBusy}
          time={dashTime}
          onClose={()=>setFinishTimeTarget(null)}
          onConfirm={newEnd=>{void applyFinishTime(finishTimeTarget.id,newEnd)}}
        />
      )}

      {/* Finish-event confirm (styled — replaces window.confirm). Early close warns harder.
          z-[60] so it stacks above the event menu the Finish button lives in. */}
      {finishConfirm&&(
        <div className="fixed inset-0 bg-black/50 z-[60] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm shadow-2xl">
            <h3 className="font-black text-slate-900 text-base mb-1">{tDash('finish.title')}</h3>
            <p className="text-sm text-slate-600">
              {finishConfirm.early
                ? tDash('finish.early',{time:finishConfirm.endTime})
                : tDash('finish.body')}
            </p>
            <div className="flex gap-2 mt-5">
              <button onClick={()=>doFinishEvent(finishConfirm.eventId)} className="flex-1 bg-red-600 text-white font-black text-sm py-2.5 rounded-xl hover:bg-red-700">{tDash('common.yes')}</button>
              <button onClick={()=>setFinishConfirm(null)} className="flex-1 bg-slate-100 border border-slate-200 text-slate-700 font-bold text-sm py-2.5 rounded-xl hover:bg-slate-200">{tDash('common.cancel')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Pause duration picker. DEMO: gated here too, not just at the entry point — belt-and-braces so a
          stale showPauseModal can never render the one control we just removed. */}
      {showPauseModal&&!isDemo&&(
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl">
            <h3 className="font-black text-slate-900 text-base text-center mb-1">{tDash('pause.title')}</h3>
            <p className="text-slate-500 text-sm text-center mb-4">{tDash('pause.body')}</p>
            <div className="space-y-2 mb-4">
              {[10,20,30].map(mins=>({label:tDash('pause.minutes',{n:mins,count:String(mins)}),mins})).map(({label,mins})=>(
                <button key={mins} onClick={()=>{const until=new Date(Date.now()+mins*60000).toISOString();staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_paused',paused_until:until,eventId:activeEvent?.id})});markPending('vanPausedUntil',until);setVanPausedUntil(until);setShowPauseModal(false)}} className="w-full bg-orange-50 border border-orange-200 text-orange-700 font-bold py-3 rounded-xl hover:bg-orange-100 text-sm">{label}</button>
              ))}
              <button onClick={()=>{const until=new Date('2099-01-01').toISOString();staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_paused',paused_until:until,eventId:activeEvent?.id})});markPending('vanPausedUntil',until);setVanPausedUntil(until);setShowPauseModal(false)}} className="w-full bg-slate-100 border border-slate-200 text-slate-700 font-bold py-3 rounded-xl hover:bg-slate-200 text-sm">{tDash('pause.indefinite')}</button>
            </div>
            <button onClick={()=>setShowPauseModal(false)} className="w-full text-slate-400 text-sm font-bold py-2">{tDash('common.cancel')}</button>
          </div>
        </div>
      )}

      {/* Screen-off warning modal */}
      {showScreenOffWarning&&(
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 flex flex-col gap-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">{tDash('screenOff.title')}</h3>
              <p className="text-sm text-slate-500 mt-2">
                {tDash('screenOff.body')}
              </p>
              <p className="text-sm text-slate-500 mt-2">{tDash('screenOff.confirm')}</p>
            </div>
            <div className="flex gap-3">
              <button onClick={()=>setShowScreenOffWarning(false)} className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm">{tDash('screenOff.keepOn')}</button>
              <button onClick={confirmScreenOff} className="flex-1 bg-slate-900 text-white font-semibold py-3 rounded-xl text-sm">{tDash('screenOff.allow')}</button>
            </div>
          </div>
        </div>
      )}

      {/* KDS van picker modal */}
      {showKDSPicker&&(
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={e=>e.target===e.currentTarget&&setShowKDSPicker(false)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 flex flex-col gap-3">
            <h3 className="text-lg font-semibold text-slate-900">{tDash('kds.title')}</h3>
            <p className="text-sm text-slate-500">{tDash('kds.body')}</p>
            {vans.map(van=>(
              <button key={van.id} onClick={()=>{openKDS(van);setShowKDSPicker(false)}} className="w-full py-3 px-4 border border-slate-200 rounded-xl text-sm font-medium text-slate-800 hover:border-orange-300 hover:bg-orange-50 text-left transition-colors flex items-center justify-between">
                {van.name}
                <span className="text-xs text-slate-600">{tDash('header.kitchenScreen')} →</span>
              </button>
            ))}
            <button onClick={()=>setShowKDSPicker(false)} className="text-sm text-slate-400 hover:text-slate-600 pt-1">{tDash('common.cancel')}</button>
          </div>
        </div>
      )}

      {/* Edit profile modal */}
      {showProfileModal&&(
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
             onClick={e=>e.target===e.currentTarget&&setShowProfileModal(false)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 flex flex-col gap-4">
            <h3 className="text-lg font-semibold text-slate-900">{tDash('profile.title')}</h3>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{tDash('profile.name')}</label>
              <input type="text" value={editProfileName} onChange={e=>setEditProfileName(e.target.value)}
                className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm" autoFocus/>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{tDash('profile.email')}</label>
              <input type="email" value={currentUserEmail||''} disabled
                className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm bg-slate-50 text-slate-400"/>
            </div>
            <div className="flex gap-3">
              <button onClick={()=>setShowProfileModal(false)}
                className="flex-1 border border-slate-200 text-slate-600 py-3 rounded-xl text-sm">{tDash('common.cancel')}</button>
              <button onClick={saveProfile} disabled={!editProfileName.trim()||savingProfile}
                className="flex-1 bg-orange-600 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-40">
                {savingProfile?tDash('common.savingDots'):tDash('common.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Buzzer grid — CARD path (tapping the chip on an order). Non-blocking: the operator opened it
          deliberately, so a backdrop tap closes it. The after-order PROMPT is a separate, blocking
          instance that lives inside AddOrderPanel. `orders` (not the split columns) so a buzzer held by
          a collected/cancelled order is correctly seen as free — the filtering is buildBuzzerMap's job,
          driven by BUZZER_IN_USE_STATUSES, never by which column a card happens to be rendered in. */}
      {buzzerTarget&&vanBuzzerCount!=null&&(
        <BuzzerGrid
          open
          buzzerCount={vanBuzzerCount}
          orders={orders}
          eventId={buzzerTarget.event_id??activeEvent?.id??null}
          targetOrderKey={buzzerTarget.order_key}
          targetOrderId={String(buzzerTarget.id)}
          /* LIVE, re-read from `orders` each render. 🔴 resolveCurrentBuzzer, NOT a `??` chain — the
             inline `live ?? snapshot ?? null` that used to be here fell through on null, so a DESELECT
             (whose whole point is null) reverted to the stale snapshot and the cell stayed red. See
             lib/buzzer.ts. */
          currentNumber={resolveCurrentBuzzer(orders,buzzerTarget)}
          saving={savingBuzzer}
          onAssign={(n,keepOpen)=>saveBuzzer(buzzerTarget.order_key,n,keepOpen)}
          onClose={()=>setBuzzerTarget(null)}
        />
      )}

      {/* Cancel order modal */}
      {showCancelModal&&cancellingOrder&&(
        <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 flex flex-col gap-4">
            <div>
              <h3 className="text-lg font-semibold text-slate-900">{tDash('cancelModal.title',{id:String(cancellingOrder.id)})}</h3>
              <p className="text-sm text-slate-500 mt-1">{cancellingOrder.customer_name} · {amountFor(cancellingOrder)(cancellingOrder.total)}</p>
            </div>
            {/* ── 🔴 WHAT HAPPENS TO THE MONEY, STATED BEFORE THE OPERATOR PRESSES ANYTHING. ────────
                Four different things can be true of a cancelled order's money and only one of them is a
                refund. Each says what IS true rather than what usually is:
                  card money taken  -> offer the refund, with the amount, and let them decline it
                  card held         -> nothing was taken; do NOT promise a refund for money that never moved
                  cash taken        -> there is no card to refund; the cash is handed back at the truck
                  nothing taken     -> no block at all, and the modal is exactly as it was */}
            {(()=>{const rows=payments[cancellingOrder.order_key]??[]
              const cardMinor=rows.filter((r:any)=>r.kind==='charge'&&r.channel==='online').reduce((t:number,r:any)=>t+r.amount_minor,0)
              const refundedAlready=rows.filter((r:any)=>r.kind==='refund').reduce((t:number,r:any)=>t+r.amount_minor,0)
              const refundable=Math.max(0,cardMinor-refundedAlready)
              const cashMinor=rows.filter((r:any)=>r.kind==='charge'&&r.channel!=='online').reduce((t:number,r:any)=>t+r.amount_minor,0)
              const held=heldAuthorisations.has(cancellingOrder.order_key)
              const money=(m:number)=>formatMinorOrBare(m,orderMoney(cancellingOrder,truck?.money),'cancel order')
              if(refundable>0)return(
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                  <p className="text-sm font-semibold text-amber-900">{tDash('cancelModal.refundQuestion',{amount:money(refundable)})}</p>
                  <label className="flex items-start gap-2 mt-3 text-sm text-amber-900">
                    <input type="checkbox" checked={cancelRefund} onChange={e=>{setCancelRefund(e.target.checked);setCancelError(null)}} className="mt-0.5"/>
                    <span>{tDash('cancelModal.refundTick',{amount:money(refundable)})}</span>
                  </label>
                  {cancelRefund?(
                    /* The reason for the refund IS the reason for the cancellation — asked once, below. */
                    <p className="text-xs text-amber-800 mt-2">{tDash('cancelModal.reasonRecorded')}</p>
                  ):(
                    /* 🔴 THE NO-SHOW. The food was made and nobody came, so the money stays with the
                       truck — a real cancellation that must not return it. Said plainly, because an
                       unticked box beside an amount is otherwise easy to misread. */
                    <p className="text-xs text-amber-800 mt-2">{tDash('cancelModal.noRefund',{amount:money(refundable)})}</p>
                  )}
                </div>
              )
              if(held)return(
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3">
                  <p className="text-sm text-indigo-900">{tDash.rich('cancelModal.held',{b:chunks=><strong>{chunks}</strong>})}</p>
                </div>
              )
              if(cashMinor>0)return(
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm text-slate-700">{tDash('cancelModal.cash',{amount:money(cashMinor)})}</p>
                </div>
              )
              return null})()}
            {cancelError&&(
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{cancelError}</p>
            )}
            {/* ── 🔴 ONE REASON, FILLED ONCE. ──────────────────────────────────────────────────────
                The modal carried TWO selects: this one (three cancellation reasons, shown to the
                customer) and the refund form's own (the seven the refund path records). An operator
                cancelling a paid order had to answer the same question twice, in two vocabularies.
                🔴 THE SEVEN SURVIVE, BECAUSE THEY ARE A SUPERSET. Every cancellation reason maps onto
                one of them with nothing dropped: "Sold out / item unavailable" is Item unavailable,
                "Requested by customer" is Customer cancelled, "Other" is Other. The reverse is not
                true — Order not collected, Wrong or missing item, Quality issue and Duplicate payment
                had no cancellation equivalent, so keeping the three would have LOST four.
                ⚠️ THE LABEL IS WHAT THE CUSTOMER READS, in the cancellation email, exactly as before.
                The machine value is what reaches the refund path and the audit log. */}
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                {tDash('cancelModal.reason',{required:cancelNeedsRefundReason?'yes':'no'})}
              </label>
              <select value={cancelReason} onChange={e=>{setCancelReason(e.target.value);setCancelError(null)}} className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm">
                <option value="">{tDash('cancelModal.selectReason')}</option>
                {CANCEL_REASONS.map(v=><option key={v} value={v}>{cancelReasonLabel(v)}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{tDash('cancelModal.noteLabel')}</label>
              <textarea value={cancelNote} onChange={e=>setCancelNote(e.target.value)} placeholder={tDash('cancelModal.notePlaceholder')} rows={2} className="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm resize-none"/>
            </div>
            <div className="flex gap-3">
              <button disabled={cancelBusy} onClick={resetCancelModal} className="flex-1 border border-slate-200 text-slate-600 font-medium py-3 rounded-xl text-sm disabled:opacity-50">{tDash('cancelModal.keep')}</button>
              <button disabled={cancelBusy} onClick={()=>confirmCancelOrder()} className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-3 rounded-xl text-sm disabled:opacity-50">{cancelBusy?tDash('cancelModal.refunding'):tDash('cancelModal.confirm')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Reject order modal — REQUIRED reason (shown to the customer). EXTRACTED to
          components/shared/RejectOrderModal so the KDS shows the SAME gate; its Reject button used to
          reject immediately and email the customer with no reason. The mount condition, the order it
          reads and resetRejectModal are unchanged, so this surface renders exactly what it rendered. */}
      {showRejectModal&&rejectingOrder&&(
        <RejectOrderModal
          orderId={rejectingOrder.id}
          customerName={rejectingOrder.customer_name}
          totalLabel={` · ${amountFor(rejectingOrder)(rejectingOrder.total)}`}
          onConfirm={confirmRejectOrder}
          onDismiss={resetRejectModal}
        />
      )}

      {/* Edit order modal */}
      {editingOrder&&(
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4" onClick={e=>e.target===e.currentTarget&&setEditingOrder(null)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-black text-slate-900">{tDash('edit.title',{id:String(editingOrder.id)})}</h3>
              <button onClick={()=>setEditingOrder(null)} className="text-slate-400 hover:text-slate-700 text-xl font-bold w-8 h-8 flex items-center justify-center">×</button>
            </div>

            {/* Add items */}
            {truckMenu&&(
              <div className="mb-4 space-y-3">
                <p className="text-xs font-black text-slate-500 uppercase tracking-wide">{tDash('edit.addItems')}</p>
                {Object.entries(menuGroups).map(([cat,items])=>(
                  <div key={cat}>
                    <p className="text-xs font-black text-orange-600 uppercase tracking-wide mb-1.5">{cat.charAt(0).toUpperCase()+cat.slice(1)}</p>
                    <div className="flex flex-wrap gap-2">
                      {items.map(item=>{
                        const totalInEdit=editItems.filter(i=>i.name===item.name).reduce((s,i)=>s+i.quantity,0)
                        const isSoldOut=!(item.available??true)
                        if(isSoldOut)return<div key={item.name} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-100 bg-slate-50 opacity-50"><span className="text-xs text-slate-400 line-through">{item.name}</span></div>
                        return(
                          <button key={item.name} onClick={()=>openEditItemModal(item)}
                            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-all ${totalInEdit>0?'bg-orange-600 border-orange-600 text-white':'bg-slate-50 border-slate-200 text-slate-700 hover:border-orange-300'}`}>
                            {totalInEdit>0&&<span className="text-orange-200">{totalInEdit}×</span>}
                            {item.name}<span className={totalInEdit>0?'text-orange-200':'text-slate-600'}> {amountFor(editingOrder)(item.price)}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Current order items */}
            {(editItems.length>0||(editingOrder.deals&&editingOrder.deals.length>0))&&(
              <div className="bg-slate-50 rounded-xl p-3 mb-4 space-y-2">
                <p className="text-xs font-black text-slate-500 uppercase tracking-wide">{tDash('edit.order')}</p>
                {editItems.map(item=>item.loyalty===true?(
                  /* loyalty-3 (the loyalty-2 review): the reward line — LOYALTY badge, no price change, no +; − asks first and gives the
                     customer their reward back when the edit is saved. */
                  <div key={item.cartKey||item.name} data-edit-reward-line="">
                    <div className="flex items-center gap-2">
                      <span className="flex-1 min-w-0 text-sm font-bold text-slate-900 truncate">{item.name} <span className="ml-1 align-middle text-[10px] font-black tracking-wide text-violet-700 bg-violet-100 rounded px-1.5 py-0.5">{tCard('loyaltyBadge')}</span></span>
                      <div className="flex items-center gap-1">
                        <button onClick={()=>setEditRewardConfirm(true)} className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center font-bold hover:bg-red-100 hover:text-red-600 text-sm" data-edit-reward-remove="">−</button>
                        <span className="w-4 text-center font-black text-sm">{item.quantity}</span>
                        <span className="w-6 h-6" aria-hidden />
                      </div>
                      <span className="text-slate-500 text-xs w-12 text-right">{amountFor(editingOrder)(0)}</span>
                    </div>
                    {editRewardConfirm&&(
                      <div className="mt-1.5 flex items-center gap-2 rounded-lg bg-white border border-slate-200 px-2 py-1.5" data-edit-reward-confirm="">
                        <p className="flex-1 text-xs text-slate-700">{tDash('edit.removeReward',{dish:item.name})}</p>
                        <button onClick={()=>{setEditItems(prev=>prev.filter(i=>i.cartKey!==item.cartKey));setEditRewardConfirm(false)}} className="text-xs font-bold text-red-600 px-2 py-1">{tDash('edit.removeRewardYes')}</button>
                        <button onClick={()=>setEditRewardConfirm(false)} className="text-xs font-semibold text-slate-600 px-2 py-1">{tDash('edit.keep')}</button>
                      </div>
                    )}
                  </div>
                ):(
                  <div key={item.cartKey||item.name}>
                    <div className="flex items-center gap-2">
                      <span className="flex-1 text-sm font-bold text-slate-900 truncate">{item.name}</span>
                      <div className="flex items-center gap-1">
                        <button onClick={()=>setEditItems(prev=>prev.map(i=>i.cartKey===item.cartKey?{...i,quantity:i.quantity-1}:i).filter(i=>i.quantity>0))} className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center font-bold hover:bg-red-100 hover:text-red-600 text-sm">−</button>
                        <span className="w-4 text-center font-black text-sm">{item.quantity}</span>
                        <button onClick={()=>setEditItems(prev=>prev.map(i=>i.cartKey===item.cartKey?{...i,quantity:i.quantity+1}:i))} className="w-6 h-6 rounded-full bg-slate-200 flex items-center justify-center font-bold hover:bg-orange-100 hover:text-orange-600 text-sm">+</button>
                      </div>
                      <span className="text-slate-500 text-xs w-12 text-right">{amountFor(editingOrder)(item.unit_price*item.quantity)}</span>
                    </div>
                    {(item.modifiers||[]).map(m=>(
                      <p key={m.name} className="text-xs text-slate-600 pl-3 leading-tight">+ {m.name}{m.price>0?` +${amountFor(editingOrder)(m.price)}`:''}</p>
                    ))}
                    {item.specialInstructions&&<p className="text-xs text-slate-600 italic pl-3 leading-tight">📝 {item.specialInstructions}</p>}
                  </div>
                ))}
                {/* Deals — removable */}
                {editDeals.map((deal,di)=>{
                  const bundle=truckMenu?.bundles?.find(b=>b.name===deal.name)
                  const bundlePrice=bundle?.bundle_price??0
                  const modExtra=Object.values(deal.slotModifiers||{}).flat().reduce((s,m)=>s+m.price,0)
                  return(
                    <div key={di} className="pt-1">
                      <div className="flex items-start gap-1">
                        <div className="flex-1">
                          <p className="text-xs font-black text-amber-600">🎁 {deal.name}: {groupDealPicks(deal).map(({name,count,mods})=>{const itemName=count>1?tDeals('autoFilled',{dish:name,n:String(count)}):name;return mods.length?`${itemName} (+ ${mods.map(m=>m.name).join(', ')})`:itemName}).join(', ')}</p>
                          {/* deals-1: a slot's repeated picks once (same dish, options and note); a single pick as before. */}
                          {groupDealPicks(deal).map(({key:cat,name:itemName,mods,note})=>{
                            if(!mods.length&&!note)return null
                            return(
                              <div key={cat} className="pl-3">
                                {mods.map(m=><p key={m.name} className="text-xs text-slate-600 leading-tight">↳ {itemName}: + {m.name}{m.price>0?` +${amountFor(editingOrder)(m.price)}`:''}</p>)}
                                {note&&<p className="text-xs text-slate-600 italic leading-tight">↳ {itemName}: 📝 {note}</p>}
                              </div>
                            )
                          })}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs text-slate-500">{amountFor(editingOrder)(bundlePrice+modExtra)}</span>
                          <button onClick={()=>setEditDeals(prev=>prev.filter((_,i)=>i!==di))} className="w-5 h-5 rounded-full bg-red-100 text-red-500 hover:bg-red-200 text-xs font-bold flex items-center justify-center">×</button>
                        </div>
                      </div>
                    </div>
                  )
                })}
                <div className="pt-2 border-t border-slate-200 space-y-1">
                  <div className="flex justify-between text-sm">
                    <span className="text-slate-600">{tDash('edit.original')}</span>
                    <span className="text-slate-600">{amountFor(editingOrder)(Number(editingOrder.total))}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold">
                    <span className="text-slate-600">{tDash('edit.newTotal')}</span>
                    <span className="text-slate-900">{amountFor(editingOrder)(editTotal)}</span>
                  </div>
                  {editTotal!==Number(editingOrder.total)&&(
                    <div className={`flex justify-between text-sm font-black rounded-lg px-2 py-1.5 ${editTotal>Number(editingOrder.total)?'bg-orange-50 text-orange-600':'bg-green-50 text-green-600'}`}>
                      <span>{editTotal>Number(editingOrder.total)?tDash('edit.extraToCollect'):tDash('edit.reduction')}</span>
                      <span>{editTotal>Number(editingOrder.total)?'+':'-'}{amountFor(editingOrder)(Math.abs(editTotal-Number(editingOrder.total)))}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {availableDeals.length>0&&(
              <div className="mb-4">
                <button onClick={()=>setShowEditDealModal(true)}
                  className="w-full border-2 border-dashed border-amber-300 text-amber-700 font-bold py-2 rounded-xl text-sm hover:bg-amber-50 transition-colors">
                  {tDash('edit.addDeal')}
                </button>
              </div>
            )}

            <div className="mb-4">
              <label className="block text-xs font-bold text-slate-500 mb-1 uppercase tracking-wide">{tDash('edit.collectionTime')}</label>
              {(()=>{
                const editModalSlots=editSlots
                if(editSlotsLoading)return<div className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-slate-50 text-slate-400">{tDash('edit.loadingSlots')}</div>
                if(editModalSlots.length===0)return<input type="time" value={editSlot} onChange={e=>setEditSlot(e.target.value)} className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"/>
                return(
                  <select value={editSlot} onChange={e=>setEditSlot(e.target.value)} className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400">
                    <option value="">{tDash('edit.noSlot')}</option>
                    {editModalSlots.map(s=>{
                      const isCurrent=s.collection_time===editingOrder?.slot
                      if(s.is_past&&!s.is_grace&&!isCurrent)return null
                      if(s.is_grace)return<option key={s.collection_time} value={s.collection_time}>⚠️ {s.collection_time} · {tDash('edit.afterClosing')}{isCurrent?` · ${tDash('edit.current')}`:''}</option>
                      // Same oven-occupancy indicator as Add Order (shared helper): tone +
                      // per-category composition label ("4 Pizza, 2 Other"). (current) is edit-only.
                      // ❗ = STRICTLY over the ceiling, not merely full — red alone conflates the two
                      // (tone goes red at conc >= ceiling). Same mark, same rule as the Add Order
                      // picker. Permanent property of the slot's load; unaffected by any acknowledgement.
                      const ind=editSlotIndicators.get(s.collection_time)??{emoji:'🟢',label:'',overTotal:0,overlap:null,ownLabel:false}
                      const label=`${ind.label?` ${ind.label}`:''}${isCurrent?` · ${tDash('edit.current')}`:''}`
                      return<option key={s.collection_time} value={s.collection_time}>{s.collection_time} {ind.emoji}{ind.overTotal>0?'❗':''}{label}</option>
                    })}
                  </select>
                )
              })()}
            </div>
            <div className="mb-4">
              {/* Name + email + phone grouped, all optional, collapsed. Name is NOT pre-filled
                  with the "Walk-up" default (that reads like a real name) — it starts empty for
                  walk-ups; blank on save keeps the "Walk-up" display default. Never gates Save. */}
              <details className="text-xs text-slate-400">
                <summary className="cursor-pointer select-none py-1">{tDash('edit.addContact')}</summary>
                <div className="mt-2 flex flex-col gap-2">
                  <input type="text" placeholder={tDash('edit.namePlaceholder')} value={editName} onChange={e=>setEditName(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"/>
                  <input type="email" placeholder={tDash('edit.emailPlaceholder')} value={editEmail} onChange={e=>setEditEmail(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"/>
                  <input type="tel" placeholder={tDash('edit.phonePlaceholder')} value={editPhone} onChange={e=>setEditPhone(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"/>
                </div>
              </details>
            </div>
            <div className="mb-4">
              <label className="block text-xs font-bold text-slate-500 mb-1 uppercase tracking-wide">{tDash('edit.notes')}</label>
              <textarea value={editNotes} onChange={e=>setEditNotes(e.target.value)} rows={2} className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"/>
            </div>
            {/* UNPRICEABLE NEW LINE. Everything already on this order keeps the price it was placed
                at — the server reads those off the stored row, so a menu price change can never move
                them and there is nothing to confirm. This fires only when the edit ADDS a name the
                live menu doesn't have, which has no authoritative price. Nothing was saved.
                Hidden the moment the basket changes: the verdict belonged to a different basket. */}
            {editRepriceActive&&(
              <div className="mb-3 rounded-xl border-2 border-amber-300 bg-amber-50 p-3">
                <p className="text-sm font-black text-amber-800 mb-1">{tDash('edit.repriceTitle')}</p>
                <p className="text-xs text-amber-800 mb-2">
                  {tDash('edit.repriceBody')}
                </p>
                <div className="space-y-0.5">
                  {editReprice!.unresolved.map((u,i)=>(
                    <p key={`${u.name}-${i}`} className="text-xs text-amber-800">
                      {u.kind==='deal'?'🎁 ':''}{tDash.rich('edit.repriceLine',{name:u.name,hasOn:u.on?'yes':'no',on:u.on??'',amount:amountFor(editingOrder)(u.advisoryPrice),b:chunks=><strong>{chunks}</strong>})}
                    </p>
                  ))}
                </div>
                <div className="flex justify-between text-sm font-black text-amber-900 mt-2 pt-2 border-t border-amber-200">
                  <span>{tDash('edit.orderTotal')}</span><span>{amountFor(editingOrder)(editReprice!.total)}</span>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <button onClick={()=>setEditingOrder(null)} className="flex-1 bg-slate-100 text-slate-700 font-bold py-2.5 rounded-xl hover:bg-slate-200 text-sm">{tDash('common.cancel')}</button>
              <button onClick={()=>submitEdit(editRepriceActive?editReprice!.total:undefined)} disabled={!!actionLoading?.startsWith('edit')||!isOrderNonEmpty(editItems,editDeals)} className="flex-1 bg-orange-600 text-white font-bold py-2.5 rounded-xl hover:bg-orange-700 text-sm disabled:opacity-50">
                {actionLoading?.startsWith('edit')?tDash('common.savingDots'):editRepriceActive?tDash('edit.saveAt',{amount:amountFor(editingOrder)(editReprice!.total)}):tDash('edit.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {showEditDealModal&&(
        // A deal added to an EXISTING order is priced in that order's currency.
        <MoneyProvider fmt={orderMoney(editingOrder,truck?.money)}>
        <DealsModal
          bundles={availableDeals}
          menuItems={truckMenu?.items||[]}
          menuCategories={truckMenu?.categories||[]}
          basketItems={editItems.map(i=>({name:i.name,quantity:i.quantity,unit_price:i.unit_price,cartKey:i.cartKey,modifiers:i.modifiers,specialInstructions:i.specialInstructions}))}
          existingDeals={editDeals.map(d=>({bundle:{name:d.name,description:'',bundle_price:0,original_price:null,available:true,start_time:null,end_time:null,slot_1_category:null,slot_2_category:null,slot_3_category:null,slot_4_category:null,slot_5_category:null,slot_6_category:null},slots:d.slots,itemsTakenFromBasket:d.itemsTakenFromBasket||[]}))}
          onApply={(deal,slots,price,discount,rawSlots,modifierExtra,slotModifiers,slotNotes)=>{
            // Consume the in-basket items the deal took (shared helper) so they aren't
            // double-counted in total OR re-booked into capacity (the Edit #7 bug).
            setEditItems(prev=>consumeBasketItemsForDeal(prev,rawSlots))
            setEditDeals(prev=>[...prev,{name:deal.name,slots,slotModifiers,slotNotes,isNew:true,itemsTakenFromBasket:dealConsumedCartKeys(rawSlots)}])
            setShowEditDealModal(false)
          }}
          onClose={()=>setShowEditDealModal(false)}
        />
        </MoneyProvider>
      )}

      {/* Edit item modifier modal */}
      {editItemModal&&(
        <div className="fixed inset-0 bg-black/70 z-[60] flex items-end sm:items-center justify-center p-4">
          <div className="bg-white rounded-2xl p-4 w-full max-w-sm shadow-2xl max-h-[70vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-3">
              <div>
                <p className="font-black text-slate-900">{editItemModal.item.name}</p>
                <p className="text-sm text-slate-600">{amountFor(editingOrder)(editItemModal.item.price)}{editModalMods.reduce((s,m)=>s+m.price,0)>0?` + ${amountFor(editingOrder)(editModalMods.reduce((s,m)=>s+m.price,0))}`:''}</p>
              </div>
              <button onClick={closeEditItemModal} className="text-slate-400 hover:text-slate-700 text-xl font-bold w-8 h-8 flex items-center justify-center">×</button>
            </div>
            {editItemModal.modGroups.map(group=>(
              <div key={group.id} className="mb-3">
                <p className="text-xs font-black text-slate-500 uppercase tracking-wide mb-2">{group.name}</p>
                <div className="flex flex-wrap gap-2">
                  {group.options.map(opt=>{
                    const sel=editModalMods.some(m=>m.name===opt.name)
                    return(
                      <button key={opt.id} type="button" onClick={()=>setEditModalMods(prev=>sel?prev.filter(m=>m.name!==opt.name):[...prev,{name:opt.name,price:opt.price_adjustment}])}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm font-medium transition-all ${sel?'border-orange-500 bg-orange-500 text-white':'border-slate-200 bg-white text-slate-700 hover:border-orange-300'}`}>
                        <span>{opt.name}</span>
                        {opt.price_adjustment>0&&<span className={sel?'text-orange-200':'text-orange-500'}>+{amountFor(editingOrder)(opt.price_adjustment)}</span>}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            {editItemModal.allowNotes&&(
              <div className="mb-3">
                <label className="block text-xs font-black text-slate-500 uppercase tracking-wide mb-1">{tDash('edit.specialInstructions')}</label>
                <textarea value={editModalNotes} onChange={e=>setEditModalNotes(e.target.value)} rows={2} placeholder={tDash('edit.instructionsPlaceholder')}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 resize-none"/>
              </div>
            )}
            <button onClick={()=>{addEditItem(editItemModal.item,editModalMods,editModalNotes);closeEditItemModal()}}
              className="w-full bg-orange-600 text-white font-bold py-2.5 rounded-xl hover:bg-orange-700 text-sm">
              {tDash('edit.addToOrder')}
            </button>
          </div>
        </div>
      )}

      {/* DEMO event-actions explainer — opened by any locked event control (event bar or AddOrderPanel).
          Answers "why can't I?" and reframes it as a signup benefit, rather than a dead disabled button. */}
      {showDemoEventLock&&(
        <div className="fixed inset-0 bg-black/60 z-[60] flex items-end sm:items-center justify-center p-4" onClick={e=>e.target===e.currentTarget&&setShowDemoEventLock(false)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-3">
              <h3 className="font-black text-slate-900 flex items-center gap-2"><span aria-hidden>🔒</span> {tDash('eventBar.manageEvent')}</h3>
              <button onClick={()=>setShowDemoEventLock(false)} aria-label={tDash('common.close')} className="text-slate-400 hover:text-slate-700 text-xl font-bold w-8 h-8 flex items-center justify-center leading-none">×</button>
            </div>
            <p className="text-sm text-slate-600 mb-3">
              {tDash('demo.lockBody')}
            </p>
            <p className="text-sm text-slate-600 mb-4">
              {tDash('demo.lockWhy')}
            </p>
            <button onClick={()=>setShowDemoEventLock(false)}
              className="w-full bg-slate-900 text-white font-bold py-2.5 rounded-xl text-sm hover:bg-slate-800">
              {tDash('demo.gotIt')}
            </button>
          </div>
        </div>
      )}

      {/* ── EVENT ACTIONS — THE SHARED MODAL, the same one the KDS mounts ───────────────────────────
          🔴 EXTRACTED so the two menus cannot drift again. This screen's copy was the more complete of
          the two, so it is the one that moved into components/shared/EventActionsModal; the KDS was
          missing Start / Restart Event entirely.
          ⚠️ EVERY ACTION IS STILL THIS SCREEN'S OWN — the pause write, the extra-wait control and the
          tab switch behind "Change event" are unchanged; only the MENU is shared.
          ⚠️ DEMO: Pause is withheld and Resume is not, exactly as before — `onPause` is omitted while
          `onResume` is passed, so recovery stays reachable and only the trap is removed. */}
      {/* events-overlap-2: the one-time approve question (overlap or plain) and the one-time Start question. */}
      {/* events-create-2: "Create event now" — mounted only while open, so every opening starts from a fresh form. */}
      {createOpen&&(
        <CreateEventSheet
          open
          time={dashTime}
          places={createData?.places??[]}
          vans={createData?.vans??[]}
          today={createData?.today??null}
          loading={createLoading}
          isOffline={isOffline}
          onSubmit={submitCreateEvent}
          onClose={()=>setCreateOpen(false)}
          onUseExisting={(id)=>{setCreateOpen(false);setSelectedEventId(id)}}
          onApproveExisting={(id)=>{setCreateOpen(false);void approveEvent(id)}}
        />
      )}
      {approveTarget&&approveTarget.status==='unconfirmed'&&(
        <ApproveEventDialog
          event={approveTarget}
          overlap={approveOverlap}
          overlapOrders={approveOverlap?(orderCounts?.[approveOverlap.id]??0):0}
          dismissed={!!approveTarget.overlap_dismissed_at}
          time={dashTime}
          busy={gateBusy}
          onKeep={()=>keepOtherEvent(approveTarget.id)}
          onApprove={()=>approveEvent(approveTarget.id)}
          onCancel={()=>setApproveFor(null)}
        />
      )}
      {startTarget&&(
        <StartEventDialog
          event={startTarget}
          orders={orderCounts?.[startTarget.id]??0}
          time={dashTime}
          busy={gateBusy}
          onStart={async()=>{const id=startTarget.id;setStartFor(null);await doOpenEvent(id)}}
          onCancel={()=>setStartFor(null)}
        />
      )}
      {showEventMenu&&activeEvent&&!isDemo&&(
        <EventActionsModal
          time={truck?.time}
          event={{id:activeEvent.id,venue_name:activeEvent.venue_name,status:activeEvent.status,town:activeEvent.town,event_date:activeEvent.event_date,start_time:activeEvent.start_time,end_time:activeEvent.end_time,is_private:eventIsPrivate,private_name:(activeEvent as {private_name?:string|null}).private_name}}
          noteValue={eventNoteInput}
          onNoteChange={setEventNoteInput}
          onSaveNote={()=>saveEventNote(activeEvent.id)}
          onStartEvent={()=>{openEvent(activeEvent.id);setShowEventMenu(false)}}
          onChangeEvent={()=>{setShowEventMenu(false);setActiveTab('add');setPendingOpenEventPicker(true)}}
          /* 🔴 "Change event type…" — ONLY WHERE THERE IS SOMETHING TO CHOOSE. `eventTypeList` is the
           * route's own list in the grid's order, already filtered by plan: Max gets Standard +
           * Private + its own types, Pro gets Standard + Private, and a truck with neither key gets
           * an empty list and therefore no row. One expression, no plan test on this screen. */
          onChangeEventType={eventTypeList.length>0?()=>{setShowEventMenu(false);setTypePicker(true)}:undefined}
          /* 🔴 THE PRIVATE LINK — passed only for an event that IS private. `eventIsPrivate` is the
           * one derivation; see its note. */
          onPrivateLink={eventIsPrivate?()=>{setShowEventMenu(false);setPrivateLinkFor(activeEvent.id)}:undefined}
          paused={paused}
          onPause={isDemo?undefined:()=>{setShowEventMenu(false);setShowPauseModal(true)}}
          onResume={()=>{staffFetch('/api/dashboard/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,pin,action:'set_paused',paused_until:null,eventId:activeEvent?.id})});markPending('pausedUntil',null);markPending('vanPausedUntil',null);setPausedUntil(null);setVanPausedUntil(null);setVanOnlinePausedUntil(null);setShowEventMenu(false)}}
          extraWaitControl={renderExtraWait('w-full','button')}
          onChangeFinishTime={()=>{setShowEventMenu(false);setFinishTimeTarget({id:activeEvent.id,end_time:activeEvent.end_time??null,event_date:activeEvent.event_date??null,start_time:activeEvent.start_time??null})}}
          onFinishEvent={()=>finishEvent(activeEvent.id)}
          onCancelEvent={()=>cancelEventFromMenu(activeEvent)}
          onClose={()=>setShowEventMenu(false)}
        />
      )}

      {/* ══ 🔴 "Change event type…" — THE PICKER AND ITS CONFIRM (5 October 2026) ════════════════════
          It replaces the deleted "This event" card's Event type row, and it sends the SAME `assign`
          action with the SAME `clearOwn` flag.
          🔴 THE THREE SENTENCES OF THE SERVICE CONFIRM ARE UNCHANGED AND STILL LOAD-BEARING: new
          orders use the target's settings, orders already placed keep their prices (price-lock is the
          stored `orders.items[].unit_price` and nothing here touches the orders table), and the
          truck's own changes for this event stay unless they tick the box.
          ⛔ AND SWITCHING INTO OR OUT OF PRIVATE ADDS ITS OWN SENTENCE, ABOVE THE SERVICE BULLETS.
          Both directions are visible to customers on the NEXT REQUEST — into Private drops the event
          off the map, out of it publishes the address and kills the link — and neither has a draft
          state to undo in, which is why neither can be a toast.
          ⚠️ PRIVACY IS DECIDED FROM `is_private` AND THE **TARGET'S** KIND, never from the current
          type's kind: an event can be private while its type row is being read, and `is_private` is
          the source of truth either way (§73.1). */}
      {typePicker&&activeEvent&&(()=>{
        const targetName=typePending===undefined?'':(eventTypeList.find(t=>t.id===typePending)?.name??tDash('typePicker.standard'))
        const targetIsPrivate=typePending!==undefined&&!!typePending
          &&eventTypeList.find(t=>t.id===typePending)?.kind==='private'
        const toPrivate=typePending!==undefined&&targetIsPrivate&&!eventIsPrivate
        const fromPrivate=typePending!==undefined&&!targetIsPrivate&&eventIsPrivate
        return(
        <div className="fixed inset-0 bg-black/60 z-50 flex items-end sm:items-center justify-center p-4"
          onClick={e=>e.target===e.currentTarget&&setTypePicker(false)}>
          <div className="bg-white rounded-2xl p-5 w-full max-w-sm shadow-2xl">
            <h3 className="font-black text-slate-900 mb-1">{tDash('typePicker.title')}</h3>
            <p className="text-xs text-slate-500 mb-3">{tDash('typePicker.scope')}</p>
            {typePending===undefined?(
              <div className="space-y-2" role="radiogroup" aria-label={tDash('typePicker.title')}>
                {/* 🔴 STANDARD FIRST, THEN THE ROUTE'S OWN ORDER — Private, then the truck's types.
                    The same sequence the Event types grid and the Add event pill row use. */}
                {([{id:null as string|null,name:tDash('typePicker.standard'),kind:undefined as 'custom'|'private'|undefined},
                   ...eventTypeList.map(t=>({id:t.id as string|null,name:t.name,kind:t.kind}))]).map((t,i)=>{
                  const on=(t.id??null)===(eventType?.id??null)
                  const dot=t.id===null?STANDARD_COLOUR:colourFor(Math.max(0,i-1))
                  return(
                    <button key={t.id??'standard'} type="button" role="radio" aria-checked={on}
                      onClick={()=>{if(!on){setTypeClearOwn(false);setTypePending(t.id)}}}
                      disabled={on||typeBusy}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-bold text-left ${on?'bg-slate-100 text-slate-400 cursor-default':'bg-white border border-slate-200 text-slate-800 hover:bg-slate-50'}`}>
                      {t.kind==='private'
                        ?<span aria-hidden>🔒</span>
                        :<span aria-hidden className="w-2.5 h-2.5 rounded-full shrink-0" style={{background:dot}}/>}
                      <span className="flex-1 min-w-0">{t.name}</span>
                      {on&&<span className="text-xs font-medium text-slate-400">{tDash('typePicker.current')}</span>}
                    </button>
                  )
                })}
                <button type="button" onClick={()=>setTypePicker(false)}
                  className="w-full bg-slate-100 text-slate-700 font-bold py-2.5 rounded-xl hover:bg-slate-200 text-sm mt-2">{tDash('common.close')}</button>
              </div>
            ):(
              <div className="space-y-3">
                {/* ⛔ THE PRIVACY SENTENCE SITS ABOVE THE SERVICE BULLETS, because it is about who can
                    reach the event at all — which comes before what the kitchen does when they do. */}
                {toPrivate&&<p className="text-sm font-semibold text-purple-700 bg-purple-50 border border-purple-200 rounded-xl p-3">{tPrivEv('confirmToPrivate')}</p>}
                {fromPrivate&&<p className="text-sm font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{tPrivEv('confirmFromPrivate')}</p>}
                <div className="text-sm text-slate-700 space-y-1">
                  <p>• {tDash('typePicker.newOrders',{type:targetName})}</p>
                  <p>• {tDash('typePicker.placedOrders')}</p>
                  <p>• {tDash('typePicker.changesStay')}</p>
                </div>
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={typeClearOwn} onChange={e=>setTypeClearOwn(e.target.checked)} className="mt-0.5"/>
                  <span>{tDash('typePicker.clearOwn',{type:targetName})}</span>
                </label>
                <div className="flex gap-2">
                  <button type="button" disabled={typeBusy} onClick={()=>{setTypePending(undefined);setTypeClearOwn(false)}}
                    className="flex-1 bg-slate-100 text-slate-700 font-bold py-2.5 rounded-xl hover:bg-slate-200 text-sm disabled:opacity-50">{tDash('typePicker.back')}</button>
                  <button type="button" disabled={typeBusy} onClick={()=>void assignEventType(typePending??null,typeClearOwn)}
                    className="flex-1 bg-orange-600 text-white font-bold py-2.5 rounded-xl hover:bg-orange-700 text-sm disabled:opacity-50">
                    {typeBusy?tDash('typePicker.switching'):tDash('typePicker.switchTo',{type:targetName})}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
        )})()}

      {/* The extra-wait picker — opened from the event menu's "Add extra wait" row, which closes as it
          opens (the same hand-off pause and change-finish-time already make). It writes through
          `applyExtraWait`, the select's own write. */}
      {showExtraWaitPicker&&(
        <ExtraWaitModal onPick={m=>{applyExtraWait(m);setShowExtraWaitPicker(false)}} onClose={()=>setShowExtraWaitPicker(false)}/>
      )}

      <ToastStack toasts={toasts} dismissToast={dismissToast}/>

      {showQRFullscreen&&(
        <div className="fixed inset-0 bg-white z-50 flex flex-col items-center justify-center" onClick={()=>setShowQRFullscreen(false)}>
          <div className="w-[85vmin] h-[85vmin] flex-shrink-0">
            {qrFullscreenDataUrl
              ? <img src={qrFullscreenDataUrl} className="w-full h-full object-contain" alt={tDash('qr.alt')}/>
              : <div className="w-full h-full flex items-center justify-center"><div className="w-8 h-8 border-2 border-slate-300 border-t-orange-600 rounded-full animate-spin"/></div>
            }
          </div>
          {/* DEMO: the truck name is a generated internal id ("Demo Kitchen (12w7he)") — hidden everywhere
              else in demo for exactly that reason. Strip the trailing "(code)" so the QR label reads a clean
              "Demo Kitchen" instead of leaking the identifier. */}
          <p className="text-lg font-bold text-slate-900 mt-4">{(isDemo && !demoBranded) ? (truck?.name?.replace(/\s*\([^)]*\)\s*$/, '') || tDash('qr.demoName')) : truck?.name}</p>
          <p className="text-xs text-slate-500 mt-1">{tDash.rich('qr.poweredBy',{brand:'HatchGrab',b:chunks=><span className="font-semibold text-orange-600">{chunks}</span>})}</p>
          <p className="text-xs text-slate-300 mt-4">{tDash('qr.tapToClose')}</p>
        </div>
      )}

    </div>
  )
}

// ─── Deals modal ──────────────────────────────────────────────────────────────