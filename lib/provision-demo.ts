// lib/provision-demo.ts
// THE demo provisioning service (spec Phase 2, step 8 + 9). ONE code path, three callers:
//   1. first run          — a prospect uploads a menu photo on the landing page
//   2. return visit       — they come back via the emailed link; the old event is stale, so re-provision
//   3. template fallback  — extraction failed, so build Pizza/Burgers/Curries from a fixed menu (§11)
// Keeping them on one path is the point: a bug fixed for first-run is fixed for all three, and the
// fallback can't drift into a different-shaped truck.
//
// Composition (each step is its own module, testable on its own):
//   provisionTruck({kind:'demo'})  → truck + van, hidden, demo- prefixed identity   [lib/provision-truck]
//   extractMenu                    → AI extraction, writes nothing                  [lib/menu-extract]
//   buildDemoAssumptions           → the wizard answers, incl. categoryPrep         [lib/demo-assumptions]
//   commitMenu                     → the one write of the menu                      [lib/menu-commit]
//   provisionDemoEvent             → live event + slot_capacity + occupancy rebuild [lib/provision-demo-event]
//   (no seeded orders since demo-2 — the board opens empty; lib/seed-demo-orders is no longer called)
//
// ORDERING MATTERS: menu BEFORE event. Seeding reads committed menu items to build realistic tickets, and
// the occupancy rebuild must run after the orders exist — so the event step (which ends in that rebuild)
// is re-run at the end when seeding placed anything.

import type { SupabaseClient } from '@supabase/supabase-js'
import { provisionTruck, ProvisionError } from '@/lib/provision-truck'
import { extractMenu, MenuExtractionError, type MenuExtraction } from '@/lib/menu-extract'
import { moneyFormatForTruck } from '@/lib/money-server'
import { countrySettingsForTruck, getCountrySettings } from '@/lib/country-settings'
import { MARKETING_COUNTRY } from '@/lib/marketing-country'
import { localeOfCountry, DEFAULT_LOCALE } from '@/lib/i18n/locales'
import { demoTemplateIn } from '@/lib/demo-templates'
import type { StandardCategoryId } from '@/lib/menu-extract'
import { commitMenu, clearMenu, type CommitMenuResult } from '@/lib/menu-commit'
import { buildDemoAssumptions } from '@/lib/demo-assumptions'
import type { DemoKitchen } from '@/lib/demo-kitchen'
import { provisionDemoEvent, type DemoEvent } from '@/lib/provision-demo-event'
import { rebuildProductionSlotUsage } from '@/lib/slot-bookings'
import { createDemoSession, touchDemoSession, DemoSessionError, rearmDemoFirstOpen } from '@/lib/demo-session'
import { copyDemoLogo } from '@/lib/demo-logo'
import type { Actor } from '@/lib/allergen-audit'
// demo-currency (23 December 2026): the menu's own currency decides the demo's country (lib/menu-currency.ts).
import { checkExtractionCurrency, planDemoCurrencyFor, describeCurrencyCheck } from '@/lib/menu-currency-server'
import { allergensIn, type DemoCurrencyPlan } from '@/lib/menu-currency'
import { moveDemoTruckCountry } from '@/lib/demo-move-country'

const DEMO_ACTOR: Actor = { actor_user_id: null, actor_role: null, auth_method: 'token' }
// FIX 6 — no VAN-level total. The demo's only ceiling is the MAINS category batch (4 per 5 min, set by
// buildDemoAssumptions), which the engine enforces independently of kitchen_capacity. One number, one
// story — and it removes the global-ceiling veto that produced the "over capacity — review" banner.
const DEMO_VAN_CAPACITY: number | null = null
/** The mains batch — the ceiling the seeder must respect. Mirrors MAIN_BATCH_SIZE in demo-assumptions. */
export const DEMO_MAINS_BATCH = 4

/** How the menu got here. Drives the honest-failure copy the caller shows (§11).
 *  `commit` carries the RAW CommitMenuResult so a caller can report the real numbers — notably
 *  `unaccounted`, the silently-dropped items that never appear in `failed[]`. */
export type MenuOutcome =
  | { kind: 'imported'; inserted: number; partial: boolean; shortfall: number; commit: CommitMenuResult }
  | { kind: 'template'; inserted: number; template: string; commit: CommitMenuResult }
  | { kind: 'failed'; reason: string; commit?: CommitMenuResult }

export interface ProvisionDemoResult {
  truckId: string
  slug: string
  dashboardToken: string
  vanId: string | null
  /** null when the menu failed — provisioning stops before the event (see the guard in provisionDemo). */
  event: DemoEvent | null
  menu: MenuOutcome
  seededOrders: number
  /** Non-fatal notes for logs — never shown to the visitor. */
  warnings: string[]
  /** OUTREACH demos only: the /demo/<public_ref> segment. null for an anonymous demo and on a return visit
   *  (the session already holds it; the return path redirects by token and never needs it). */
  publicRef: string | null
  /** OUTREACH demos only: the bucket path written to trucks.logo_storage_path, or null when the discovery
   *  logo was absent, refused by the allowlist, or failed to copy (see warnings). */
  logoStoragePath: string | null
  /** 🔴 WHY THERE IS NO LOGO, IN ONE SENTENCE FIT TO SHOW A HUMAN. null when one was copied, or when
   *  none was ever asked for. It is separate from `warnings` deliberately: warnings are a collapsed
   *  list of incidental notes, and an unbranded demo went out silently because the reason was in there
   *  with them. This is the one the UI puts on screen. */
  logoNote: string | null
  /** demo-currency (23 December 2026): what the menu's currency check found and did, in one line for the logs and
   *  Admin, with the plan ('keep' | 'move' | 'unprice'). null when no upload was read (a sample, a return visit). */
  menuCurrency: { note: string; plan: DemoCurrencyPlan } | null
}

export interface ProvisionDemoInput {
  /** The uploaded menu. Omit BOTH to build a template demo directly (the §11 fallback path). */
  file?: File | null
  /** menu-import-pages-1: the uploaded menu's pages, in order (up to 3 pages) — read together in ONE extraction. */
  files?: File[] | null
  text?: string | null
  /** Fixed template menu, used when extraction fails or when no upload is supplied. Pizza first (§11). */
  template?: { name: string; categories: string[]; items: { name: string; price: number; category: string }[]
    /** lib/demo-templates.ts's id (`getDemoTemplate` sets it): the menu is then stored in the TRUCK's country's words. */
    id?: string } | null
  /** Re-provision INTO an existing demo truck (return-visit path) instead of creating a new one. */
  existingTruckId?: string
  /** 🔴 ADMIN REBUILD (14 October 2026): with `existingTruckId`, clear EVERY old event, order and stock
   *  override on the demo — not just today's — before the new board is built. The admin's "Rebuild" means
   *  "this demo, built again from scratch"; the landing page's return visit (`/api/demo/return`) does not
   *  pass it and keeps its same-day behaviour. */
  replaceBoard?: boolean
  now?: Date
  // ── OUTREACH "Create Demo" (admin-only; /api/admin/provision-demo) ──────────────────────────────
  // All three absent on the anonymous landing-page path, which is then byte-identical to before.
  /** The real truck's name. Becomes trucks.name (shown on the dashboard header and the QR) instead of
   *  the `Demo Kitchen (xxxxxx)` default. Identity (id/slug/token) is NOT derived from it. */
  name?: string | null
  /** discovery_trucks.logo_url as stored. Allowlisted and copied by lib/demo-logo — never fetched. */
  logoUrl?: string | null
  /** discovery_trucks.id. Written to demo_sessions.discovery_truck_id (NEVER to hatchgrab_truck_id),
   *  switches the session to the 30-day tier, and mints public_ref. */
  discoveryTruckId?: string | null
  /** ── 🔴 THE ADMIN'S THREE KITCHEN NUMBERS (lib/demo-kitchen) ────────────────────────────────────
   *  Collection times for the van, and cook time + batch size for whichever categories the assumptions
   *  call mains. ABSENT ON THE LANDING-PAGE PATH — `/api/demo` never sends them — and absent means the
   *  demo is built exactly as it was before this existed: no van write, no category write, the
   *  assumptions' own constants. Only `/api/admin/provision-demo` supplies them. */
  kitchen?: DemoKitchen | null
  /** 🔴 THE DEMO'S COUNTRY (Language Phase 2): the visitor's resolved country on the landing page (/api/demo), the
   *  prospect's discovery country on an outreach demo (/api/admin/provision-demo). It decides the truck's currency,
   *  allergens, zone and the words its sample menu and first van are stored in. Absent, unknown or switched off →
   *  GB (the marketing country), so a demo is never refused for its country. Ignored with `existingTruckId`: a
   *  rebuilt demo keeps the country it was built in. */
  country?: string | null
  /** 🔴 demo-currency (23 December 2026): THE VISITOR'S IP COUNTRY (x-vercel-ip-country; null on localhost). Only the
   *  currency rule reads it: a bare "F" franc is the visitor's IP country's franc when its currency is one, and a moved demo
   *  goes to the IP country first when it uses the menu's currency. */
  ipCountry?: string | null
  /** demo-currency: may a NEW demo move to a country that uses the menu's currency? /api/demo (the landing page) says yes.
   *  Absent (the outreach builder, where the admin chose the prospect's country; a rebuild) → never moved: a mismatch is
   *  flagged and the dishes are shown unpriced. */
  followMenuCurrency?: boolean
}

/** The country a NEW demo truck is built in: `code` when it names a switched-on country, else GB. Never throws —
 *  provisionTruck refuses a switched-off country loudly, and a visitor must never be refused a demo for that. */
async function demoCountry(code: string | null | undefined): Promise<string> {
  const c = String(code ?? '').trim().toUpperCase()
  if (!c || c === MARKETING_COUNTRY) return MARKETING_COUNTRY
  try {
    const s = await getCountrySettings(c)
    return s.enabled ? s.countryCode : MARKETING_COUNTRY
  } catch {
    return MARKETING_COUNTRY
  }
}

export class ProvisionDemoError extends Error {
  readonly truckId?: string
  constructor(message: string, truckId?: string) {
    super(message); this.name = 'ProvisionDemoError'; this.truckId = truckId
  }
}

/**
 * Build (or rebuild) a complete, playable demo.
 *
 * NOT TRANSACTIONAL — same constraint as everything else here. The steps are ordered so that a failure
 * leaves the truck in the most recoverable state possible, and the caller gets the truckId back on the
 * error so it can be swept.
 */
export async function provisionDemo(
  supabase: SupabaseClient,
  input: ProvisionDemoInput = {},
): Promise<ProvisionDemoResult> {
  const warnings: string[] = []
  const now = input.now ?? new Date()

  // ── 1. Truck + van ─────────────────────────────────────────────────────────────────────────────────
  let truckId: string
  let slug: string
  let dashboardToken: string
  let vanId: string | null
  let truckName = ''

  if (input.existingTruckId) {
    // RETURN VISIT: reuse the truck (its menu is what they came back for) and only rebuild the event.
    const { data: existing } = await supabase
      .from('trucks').select('id, slug, dashboard_token').eq('id', input.existingTruckId).single()
    if (!existing) throw new ProvisionDemoError(`Demo truck ${input.existingTruckId} no longer exists`)
    truckId = existing.id as string
    slug = (existing.slug as string) ?? ''
    dashboardToken = existing.dashboard_token as string
    const { data: van } = await supabase
      .from('truck_vans').select('id').eq('truck_id', truckId).eq('active', true).limit(1).maybeSingle()
    vanId = (van?.id as string) ?? null
  } else {
    try {
      const provisioned = await provisionTruck(supabase, {
        kind: 'demo',
        // 🔴 THE VISITOR'S (or prospect's) COUNTRY, switched-on only, else GB — see `demoCountry`.
        country: await demoCountry(input.country),
        // OUTREACH: the prospect's real name. Undefined (not null) on the anonymous path so the option is
        // ABSENT and provisionTruck's `Demo Kitchen (xxxxxx)` default applies exactly as before.
        ...(input.name && input.name.trim() ? { name: input.name.trim() } : {}),
        // The van's name is provisionTruck's own first-van name in the truck's country's words ("Van 1" / "Truck 1").
        van: { kitchen_capacity: DEMO_VAN_CAPACITY },
      })
      truckId = provisioned.truck.id
      slug = provisioned.truck.slug
      dashboardToken = provisioned.truck.dashboard_token
      vanId = provisioned.van?.id ?? null
      truckName = provisioned.truck.name
      warnings.push(...provisioned.warnings)
    } catch (err) {
      const orphan = err instanceof ProvisionError ? err.orphanTruckId : undefined
      throw new ProvisionDemoError(
        `Demo truck creation failed: ${err instanceof Error ? err.message : 'unknown'}`, orphan)
    }
  }

  // ── 2. Session lifecycle — OPENED HERE, before anything that can fail ─────────────────────────────
  // 🔴 THIS ORDER IS THE FIX, not a tidy-up. The session used to be written LAST, after seeding. Anything
  // that threw in between (a bad truck_events insert, a failed occupancy rebuild) left a truck with a menu
  // but NO session row — invisible to the expiry sweep (which reads demo_sessions) AND to the orphan sweep
  // (which only catches trucks with no menu). Those trucks were unsweepable forever. Opening the session
  // the moment the truck exists means every demo carries an expiry from birth, so the expiry sweep is the
  // backstop for EVERY mid-provision failure, whenever it happens.
  //
  // The window opened here is the SHORT one (24h, RETENTION_NO_EMAIL_HOURS). It is extended to 14 days
  // only when an email is captured (saveDemoEmail), which is also the only point at which we promise a
  // deletion date to a real person. A return visit pushes the existing tier out rather than resetting it.
  // Best-effort: if migration 20260723 isn't applied yet the demo still provisions, just unpersisted.
  //
  // OUTREACH (discoveryTruckId set, first run only): the session write is STRICT and carries the
  // discovery link, the 30-day tier and public_ref. A failure here is surfaced with the truck id: the
  // truck has no menu and no event yet, so the orphan sweep reclaims it after its 2h window.
  let publicRef: string | null = null
  if (input.existingTruckId) {
    await touchDemoSession(supabase, truckId, now)
    // 🔴 AN ADMIN REBUILD IS A NEW DEMO TO SEND, SO ITS FIRST OPEN IS RE-ARMED (14 October 2026): whenever the
    // truck opens the link, the board starts fresh from that moment — the same as "Reset for sending".
    // Best-effort: a rebuild that cannot re-arm still rebuilds, and the prospect page shows the state.
    if (input.replaceBoard) {
      const r = await rearmDemoFirstOpen(supabase, truckId)
      if (!r.rearmed && r.reason !== 'no outreach demo session for this truck') warnings.push(`Could not reset the demo's first open (${r.reason}) — press Reset for sending.`)
    }
    // 🔴 A REBUILD RETURNS THE LINK IT REBUILT. `createDemoSession` is what used to mint `publicRef`, and
    // a re-provision does not call it — so this path returned null and the modal showed a result with no
    // link, as though the demo had lost one. The ref is unchanged; it is simply read back.
    try {
      const { data: existing } = await supabase
        .from('demo_sessions').select('public_ref').eq('truck_id', truckId).maybeSingle()
      publicRef = (existing?.public_ref as string | null) ?? null
    } catch { /* the link is still on the prospect row; a failed read must not fail the rebuild */ }
  } else if (input.discoveryTruckId) {
    try {
      const session = await createDemoSession(supabase, truckId, now, {
        discoveryTruckId: input.discoveryTruckId,
        // The stored name — what provisionTruck actually wrote, so the URL matches the header.
        publicRefBase: truckName,
      })
      publicRef = session.publicRef
    } catch (err) {
      throw new ProvisionDemoError(
        `Outreach demo session failed: ${err instanceof DemoSessionError ? err.message : (err instanceof Error ? err.message : 'unknown')}`, truckId)
    }
  } else {
    await createDemoSession(supabase, truckId, now)
  }

  // ── 2b. BRANDING (outreach, first run only) — logo copy, then qr_code_style ──────────────────────
  // Best-effort by design: a logo is decoration on a disposable truck. `branded` is written ONLY when a
  // logo actually landed, so the dashboard's `showBrandedQr` (plan feature && qr_code_style === 'branded')
  // never selects a branded composite with nothing to put in the centre. Both branded surfaces read the
  // same logo_storage_path (see the build report, Phase 0a), so setting it here cannot make them disagree.
  let logoStoragePath: string | null = null
  let logoNote: string | null = null
  // ── 🔴 A REBUILD COPIES THE CURRENT LOGO (19 September 2026) ────────────────────────────────────
  // TWO DEFECTS, ONE GUARD. This block was `!input.existingTruckId` — "first run only" — which produced:
  //   • a rebuild reporting "This demo is unbranded — no logo was copied" over a demo that was displaying
  //     its logo perfectly, because `logoStoragePath` was never filled in on that path; and
  //   • a prospect whose logo was ADDED or CHANGED after their first demo getting a rebuild still branded
  //     with the old one, or with none.
  // The guard's real purpose was narrower than it looked: a `static` source UPLOADS a fresh
  // `<truckId>/<epoch>-<file>` object every time it runs, so re-copying unconditionally would leave one
  // orphan per rebuild in `truck-media`. `demoLogoUpToDate` is that protection, kept and made precise —
  // the work is skipped when the truck already holds exactly what the source would produce, and only then.
  // ⚠️ `existing` IS WHAT PUTS copyDemoLogo IN REBUILD MODE. A first build passes none and behaves as it
  // always has: copy, or record why not.
  // 🔴 A COPY NEEDS TO KNOW THE PROSPECT'S CURRENT LOGO, AND ONLY `discoveryTruckId` CARRIES IT. Without
  // one there is no `logoUrl`, which would classify as "no logo" — and on a rebuild that would CLEAR a
  // perfectly good brand on the strength of a question nobody asked. So a re-provision with no discovery
  // id reads the stored value back for the modal and touches nothing, which is what it did before today.
  if (input.existingTruckId && !input.discoveryTruckId) {
    const { data: row } = await supabase
      .from('trucks').select('logo_storage_path').eq('id', truckId).maybeSingle()
    logoStoragePath = (row as { logo_storage_path?: string | null } | null)?.logo_storage_path ?? null
    if (!logoStoragePath) logoNote = 'This demo has no logo stored, so it is unbranded.'
  } else if (input.discoveryTruckId) {
    let existing: string | null | undefined
    if (input.existingTruckId) {
      const { data: row } = await supabase
        .from('trucks').select('logo_storage_path').eq('id', truckId).maybeSingle()
      existing = (row as { logo_storage_path?: string | null } | null)?.logo_storage_path ?? null
    }
    const logo = await copyDemoLogo(supabase, truckId, input.logoUrl ?? null, { now, ...(existing !== undefined ? { existing } : {}) })
    logoStoragePath = logo.logoStoragePath
    if (logo.source.kind === 'refused') { warnings.push(`Logo not copied — ${logo.source.reason}`); logoNote = `The logo was refused: ${logo.source.reason}` }
    if (logo.error) { warnings.push(`Logo copy failed (non-fatal): ${logo.error}`); logoNote = `The logo could not be copied: ${logo.error}` }
    // 🔴 THE NOTE NAMES WHICH "no logo" THIS IS. "The prospect has none" and "the prospect's was removed,
    // so the demo's has been too" are different facts, and the second one is the admin's own doing.
    if (logo.cleared) logoNote = 'This prospect no longer has a logo, so the demo\'s has been removed and it is unbranded.'
    else if (logo.source.kind === 'none') logoNote = 'This prospect has no logo stored, so the demo is unbranded.'
    // `branded` is written only when a logo is actually there — including the unchanged case, so a rebuild
    // cannot leave a branded truck reading `standard`. The CLEARED case set it back inside copyDemoLogo.
    if (logoStoragePath) {
      const { error: qrErr } = await supabase.from('trucks').update({ qr_code_style: 'branded' }).eq('id', truckId)
      if (qrErr) warnings.push(`Could not set qr_code_style=branded (non-fatal): ${qrErr.message}`)
    }
  }

  // ── 3. Menu ──────────────────────────────────────────────────────────────────────────────────────────
  // 🔴 A REBUILD WITH A NEW MENU REPLACES THE OLD ONE (14 October 2026). The rebuild window has always said
  // "Add a menu below only to replace it", but this step skipped every rebuild, so a new menu photo was
  // silently ignored and the demo kept serving the old menu and the old orders. Now:
  //   • no new menu (a settings-only rebuild, or the landing page's return visit) → the menu is kept;
  //   • a new menu (photo, text or the sample) → it is read FIRST, and only once it has produced items is the
  //     old demo cleared (`beforeCommit`). An unreadable photo therefore leaves the old demo exactly as it was.
  const newMenu = !!(input.file || input.files?.length || (input.text && input.text.trim()) || input.template)
  if (input.existingTruckId && (newMenu || input.replaceBoard)) await assertDemoTruck(supabase, truckId)
  let menu: MenuOutcome
  // demo-currency: filled by buildMenu when an upload was read.
  const currencyOut: { value: { note: string; plan: DemoCurrencyPlan } | null } = { value: null }
  if (input.existingTruckId && !newMenu) {
    const { count } = await supabase
      .from('menu_items_db').select('*', { count: 'exact', head: true })
      .eq('truck_id', truckId).eq('is_active', true)
    // Return visit: nothing is re-committed, so there is no CommitMenuResult. Synthesise one that
    // truthfully says "this many items already exist, nothing was attempted this run".
    const existingCount = count ?? 0
    menu = {
      kind: 'imported', inserted: existingCount, partial: false, shortfall: 0,
      commit: { ok: true, inserted: existingCount, skipped: 0, failed: [], groupsCreated: 0,
                optionsCreated: 0, linksCreated: 0, priceConflicts: [], submitted: existingCount, unaccounted: 0 },
    }
  } else {
    const replaceOld = input.existingTruckId
      ? async () => { await clearDemoBoard(supabase, truckId); await clearDemoMenu(supabase, truckId) }
      : undefined
    menu = await buildMenu(supabase, truckId, input, warnings, replaceOld, currencyOut)
  }
  const menuCurrency = currencyOut.value

  // 🔴 STOP if the menu failed — do NOT provision an event/slot grid for a truck with zero items. Doing so
  // produced the items=0/events=1 orphan signature in the live data (an event + capacity grid over an empty
  // menu, then a menu_failed response the visitor never rides). The truck + session rows are KEPT: the
  // honest-failure screen correlates by truckId, and the session carries the expiry the cleanup needs. This
  // leaves items=0/events=0 → the orphan sweep gate `if (hasMenu && hasEvent) continue` is false → reclaimed
  // (and the 24h expiry sweep catches it regardless, since a failed demo is never claimed).
  if (menu.kind === 'failed') {
    return { truckId, slug, dashboardToken, vanId, event: null, menu, seededOrders: 0, warnings, publicRef, logoStoragePath, logoNote, menuCurrency }
  }

  // ── 4. Live event + slot grid ─────────────────────────────────────────────────────────────────────
  // AFTER the menu: the slot grid doesn't depend on it, but the occupancy rebuild at the end of this step
  // reads category configs that only exist once the menu is committed.
  // 🔴 THE ADMIN'S NUMBERS LAND HERE — after the menu exists, before the grid and the seeded board are
  // built from it. `null` on the landing-page path, which therefore reaches provisionDemoEvent in exactly
  // the state it always did.
  if (input.kitchen) await applyDemoKitchen(supabase, truckId, vanId, input.kitchen, warnings)

  // 🔴 AN ADMIN REBUILD STARTS FROM AN EMPTY BOARD: every old event and order, whatever its date (14 October
  // 2026). provisionDemoEvent's own `replaceExisting` clears only the NEW event's date, so a demo first built
  // on another day kept its old event and orders beside the new ones. Idempotent after a menu replacement.
  if (input.existingTruckId && input.replaceBoard) await clearDemoBoard(supabase, truckId)

  let event: DemoEvent
  try {
    event = await provisionDemoEvent(supabase, truckId, { now, replaceExisting: true })
  } catch (err) {
    throw new ProvisionDemoError(
      `Demo event creation failed: ${err instanceof Error ? err.message : 'unknown'}`, truckId)
  }

  // ── 5. NO SEEDED ORDERS (demo-2, 30 October 2026) ─────────────────────────────────────────────────
  // The board used to open with up to 80 example orders (lib/seed-demo-orders). It now opens EMPTY: the visitor orders
  // from their own menu as a customer and watches THAT order arrive in the kitchen (docs/demo-2-report.md). The event,
  // its slot grid and the occupancy rebuild above all still run, so the order page offers real collection times.
  // `seededOrders` stays in the result (always 0) so every caller and the admin modal keep their shape.
  const seededOrders = 0

  return { truckId, slug, dashboardToken, vanId, event, menu, seededOrders, warnings, publicRef, logoStoragePath, logoNote, menuCurrency }
}

// ── Menu: extract → assume → commit, with the honest three-outcome handling ──────────────────────────
/**
 * Write the admin's three numbers onto the truck the demo will run as.
 *
 * 🔴 CALLED AFTER THE MENU AND BEFORE THE EVENT, which is the only ordering that works: the categories
 * must hold their final prep and batch before `provisionDemoEvent` builds the grid and `seedDemoOrders`
 * reads them, and the van must hold its final interval before the seeder resolves the grid from it.
 *
 * ⚠️ IDEMPOTENT, AND DELIBERATELY RE-APPLIED ON THE NEW-TRUCK PATH TOO. A fresh demo already has these
 * numbers — they rode in through `buildDemoAssumptions` — so this rewrites them with the same values.
 * That costs two statements and buys one guarantee: whichever path built the truck (fresh menu, or a
 * REBUILD into an existing truck whose menu is kept), the settings end in the same state.
 *
 * ⚠️ WHICH CATEGORIES: the ones already cooking (`prep_secs > 0`). On a fresh truck those are exactly the
 * mains the assumptions chose; on a rebuild they are the mains the previous build chose. The inference
 * itself is never re-run here — changing which category is "mains" is a menu decision, not a settings one.
 */
async function applyDemoKitchen(
  supabase: SupabaseClient,
  truckId: string,
  vanId: string | null,
  kitchen: DemoKitchen,
  warnings: string[],
): Promise<void> {
  if (vanId) {
    // The operator override goes to NULL so the dashboard's "Use different times for orders I add" box
    // shows UNTICKED — the demo's own times follow the customer's, which is what a prospect expects.
    const { error } = await supabase
      .from('truck_vans')
      .update({ collection_interval_mins: kitchen.intervalMins, operator_collection_interval_mins: null })
      .eq('id', vanId).eq('truck_id', truckId)
    if (error) warnings.push(`Collection times could not be set (${error.message}) — the demo uses the default 5 minutes.`)
  }
  const { data: cats, error: readErr } = await supabase
    .from('menu_categories').select('id, name, prep_secs').eq('truck_id', truckId)
  if (readErr) { warnings.push(`Cook time and batch size could not be applied (${readErr.message}).`); return }
  const cooked = (cats ?? []).filter(c => (Number((c as { prep_secs?: unknown }).prep_secs) || 0) > 0)
  if (!cooked.length) {
    warnings.push('No cooking category was found, so cook time and batch size were not applied.')
    return
  }
  for (const c of cooked) {
    const { error } = await supabase
      .from('menu_categories')
      .update({ prep_secs: kitchen.prepSecs, batch_size: kitchen.batchSize, counts_toward_capacity: true })
      .eq('id', (c as { id: string }).id).eq('truck_id', truckId)
    if (error) warnings.push(`Could not set cook time on "${(c as { name?: string }).name ?? 'a category'}" (${error.message}).`)
  }
}

async function buildMenu(
  supabase: SupabaseClient,
  truckId: string,
  input: ProvisionDemoInput,
  warnings: string[],
  /** A rebuild's "clear the old demo" — run ONCE, after a menu has been read and just before it is committed. */
  beforeCommit?: () => Promise<void>,
  /** demo-currency: receives what the currency check found and did. */
  currencyOut?: { value: { note: string; plan: DemoCurrencyPlan } | null },
): Promise<MenuOutcome> {
  let cleared = false
  const readyToCommit = async () => { if (beforeCommit && !cleared) { cleared = true; await beforeCommit() } }
  const { data: truckRow } = await supabase.from('trucks').select('id, name, currency, country').eq('id', truckId).single()
  const truck = { id: truckId, name: (truckRow?.name as string) ?? 'Demo Kitchen' }

  const hasUpload = !!(input.file || input.files?.length || (input.text && input.text.trim()))

  if (hasUpload) {
    let extraction: MenuExtraction | null = null
    try {
      // The prompt's examples are written in the TRUCK's currency symbol (Phase 2A).
      // …and its allergen list (US readiness, D35) — a demo truck's country decides, like its money.
      const allergenSet = await countrySettingsForTruck(truckRow ?? {}).then(c => c.allergenSet).catch(() => undefined)
      extraction = await extractMenu(supabase, { ...truck, money: await moneyFormatForTruck(truckRow ?? {}), allergenSet }, { file: input.file, files: input.files, text: input.text })
      // menu-import-pages-1: a demo's stored extraction never carries the (demo's own) existing dishes — it may be re-reviewed on a
      // real truck (?import=demo), where those ids mean nothing.
      if (extraction) { delete extraction.existing_items; delete extraction.repeats_merged }
    } catch (err) {
      warnings.push(`Extraction failed: ${err instanceof MenuExtractionError ? err.message : 'unknown'}`)
    }

    if (extraction && extraction.items.length > 0) {
      // 🔴 demo-currency (23 December 2026): WHAT THE MENU IS PRICED IN, before anything is committed. The prices are never
      // converted: the demo moves to a country that uses the menu's currency (new landing demos only), or keeps its country
      // and shows the dishes unpriced (0 — the reader's own "price unclear") when the currency cannot be used or the prices
      // are wildly out of range for the truck's currency. The stored extraction keeps the prices AS PRINTED.
      const toCommit = await applyMenuCurrency(supabase, truckId, truckRow, extraction, input, warnings, currencyOut)
      await readyToCommit()
      const result = await commitExtraction(supabase, truck, toCommit, warnings, input.kitchen)
      // OUTCOME 1: nothing landed → treat as an extraction failure so the caller can offer the honest
      // "we couldn't read that menu" + template choice (§11). NEVER silently substitute a stock menu.
      if (result.inserted === 0) {
        warnings.push('Commit inserted 0 items — treating as an extraction failure.')
      } else {
        // Persist the RAW extraction so signup can re-commit the menu into the operator's real truck.
        // See persistExtraction — RAW, not the commitExtraction-patched shape, is deliberate. 'upload' =
        // the visitor's OWN menu, so signup may re-commit it.
        await persistExtraction(supabase, truckId, extraction, 'upload')
        // OUTCOME 2/3: partial is acceptable for a disposable demo, but report the REAL shortfall —
        // `failed[]` alone under-reports, because items whose category failed are dropped silently.
        const shortfall = result.unaccounted + result.failed.filter(f => f.type === 'item').length
        if (!result.ok || shortfall > 0) {
          warnings.push(`Partial import: ${result.inserted} in, ${shortfall} missing (${result.failed.length} reported failures, ${result.unaccounted} silently dropped).`)
        }
        return { kind: 'imported', inserted: result.inserted, partial: !result.ok || shortfall > 0, shortfall, commit: result }
      }
    } else if (extraction) {
      warnings.push('Extraction returned zero items.')
    }
  }

  // ── Template fallback (§11) ────────────────────────────────────────────────────────────────────────
  // Reached when there was no upload at all, or extraction/commit produced nothing. The caller is
  // responsible for TELLING the visitor honestly that we couldn't read their menu — this function only
  // supplies the substitute; it must never be presented as their own.
  if (input.template) {
    // 🔴 A SAMPLE MENU IN THE TRUCK'S COUNTRY'S WORDS (Language Phase 2). A template the caller took from
    // lib/demo-templates.ts carries its `id`, so it is rebuilt here in the truck's locale (a GB truck: the same
    // words, byte for byte) along with each category's standard id — the prep assumptions key by that id, never by
    // the word. Any other template shape is used exactly as given.
    const tplId = input.template.id
    const locale = tplId
      ? await countrySettingsForTruck(truckRow ?? {}).then(localeOfCountry).catch(() => DEFAULT_LOCALE)
      : DEFAULT_LOCALE
    const local = tplId ? demoTemplateIn(tplId, locale) : null
    const template = local?.template ?? input.template
    const extraction: MenuExtraction = {
      categories: template.categories,
      items: template.items.map(i => ({
        name: i.name, description: null, price: i.price, price_missing: false,
        category: i.category, allergens: [], dietary: [], spiciness: null,
      })),
      existing_categories: [],
    }
    await readyToCommit()
    const result = await commitExtraction(supabase, truck, extraction, warnings, input.kitchen, local?.categoryIds)
    if (result.inserted > 0) {
      // Persist the template extraction too (the return path re-provisions from it, so Pizza stays Pizza),
      // but tag it 'template' — a SAMPLE the visitor picked, NOT their own menu. Signup ignores this so a
      // real truck can never inherit a sample (see /api/setup GET).
      await persistExtraction(supabase, truckId, extraction, 'template')
      return { kind: 'template', inserted: result.inserted, template: input.template.name, commit: result }
    }
    return { kind: 'failed', reason: 'Template commit inserted nothing', commit: result }
  }

  return { kind: 'failed', reason: 'Menu extraction produced nothing and no template was supplied' }
}

// ── 🔴 THE MENU'S CURRENCY (demo-currency, 23 December 2026) ──────────────────────────────────────────────────────
/**
 * Check the extraction's currency against the demo truck's and act on it (lib/menu-currency.ts planDemoCurrency):
 *   • keep    — the extraction is committed exactly as before;
 *   • move    — the truck moves to the chosen country (lib/demo-move-country.ts) and the dishes' allergens are put in that
 *               country's list; the prices are committed AS PRINTED;
 *   • unprice — the truck keeps its country and every price (and option up-charge) is committed as 0, the reader's own
 *               "price unclear", so a demo never shows a price 100× too high. A warning names it.
 * The RAW extraction (prices as printed) gets `menu_currency` and is what persistExtraction stores; the returned copy is
 * what is committed. Never throws: a check that fails leaves the menu exactly as it was read.
 */
async function applyMenuCurrency(
  supabase: SupabaseClient,
  truckId: string,
  truckRow: { country?: unknown; currency?: unknown } | null,
  extraction: MenuExtraction,
  input: ProvisionDemoInput,
  warnings: string[],
  currencyOut?: { value: { note: string; plan: DemoCurrencyPlan } | null },
): Promise<MenuExtraction> {
  try {
    const country = String(truckRow?.country ?? MARKETING_COUNTRY)
    const currency = String(truckRow?.currency ?? '')
    const check = await checkExtractionCurrency(supabase, extraction, { country, currency }, input.ipCountry)
    const allowMove = !!input.followMenuCurrency && !input.existingTruckId && !input.discoveryTruckId
    const plan = await planDemoCurrencyFor(supabase, check, { allowMove, ipCountry: input.ipCountry })
    let note = describeCurrencyCheck(check, plan)
    let out: MenuExtraction = extraction
    if (plan.action === 'move') {
      try {
        const moved = await moveDemoTruckCountry(supabase, truckId, plan.country)
        out = {
          ...extraction,
          items: extraction.items.map(it => ({
            ...it,
            allergens: allergensIn(it.allergens ?? [], moved.allergenSet),
            ...(Array.isArray(it.modifierGroups) ? { modifierGroups: it.modifierGroups.map(g => ({ ...g, options: g.options.map(o => ({ ...o, allergens: allergensIn(o.allergens ?? [], moved.allergenSet) })) })) } : {}),
          })),
          may_contain: extraction.may_contain ? allergensIn(extraction.may_contain, moved.allergenSet) : extraction.may_contain,
        }
        warnings.push(`Menu currency: ${note}`)
      } catch (err) {
        // The move failed: never show the numbers in the wrong currency — unprice instead.
        const fallback: DemoCurrencyPlan = { action: 'unprice', flag: 'currency_not_moved' }
        note = `${describeCurrencyCheck(check, fallback)} (move to ${plan.country} failed: ${err instanceof Error ? err.message : 'unknown'})`
        out = unpriced(extraction)
        warnings.push(`Menu currency: ${note}`)
        extraction.menu_currency = { check, plan: fallback, note, at: new Date().toISOString() }
        if (currencyOut) currencyOut.value = { note, plan: fallback }
        return out
      }
    } else if (plan.action === 'unprice') {
      out = unpriced(extraction)
      warnings.push(`Menu currency: ${note}`)
    }
    extraction.menu_currency = { check, plan, note, at: new Date().toISOString() }
    if (currencyOut) currencyOut.value = { note, plan }
    if (plan.action !== 'keep') console.warn(`[demo] menu currency for ${truckId}: ${note}`)
    return out
  } catch (err) {
    warnings.push(`Menu currency check failed (menu kept as read): ${err instanceof Error ? err.message : 'unknown'}`)
    return extraction
  }
}

/** Every price and option up-charge as 0 (unclear) — never a number in the wrong currency. */
function unpriced(extraction: MenuExtraction): MenuExtraction {
  return {
    ...extraction,
    items: extraction.items.map(it => ({
      ...it, price: 0, price_missing: true,
      ...(Array.isArray(it.modifierGroups) ? { modifierGroups: it.modifierGroups.map(g => ({ ...g, options: g.options.map(o => ({ ...o, price: 0 })) })) } : {}),
    })),
  }
}

// ── 🔴 CLEARING A DEMO FOR A REBUILD (14 October 2026) ────────────────────────────────────────────────
// DESTRUCTIVE, so it runs only on a truck that is PROVABLY a demo: one with a `demo_sessions` row. The admin
// route already takes the id from the prospect's own demo, but a wrong id must fail here, never wipe a real
// truck's menu or orders.
async function assertDemoTruck(supabase: SupabaseClient, truckId: string): Promise<void> {
  const { data, error } = await supabase.from('demo_sessions').select('truck_id').eq('truck_id', truckId).maybeSingle()
  if (error) throw new ProvisionDemoError(`Could not confirm ${truckId} is a demo before clearing it: ${error.message}`)
  if (!data) throw new ProvisionDemoError(`Truck ${truckId} has no demo session — refusing to clear it as a demo`)
}

/** Every old order and event on the demo (any date), the slot tables built from them, and the old sold-out
 *  overrides. Event-scoped rows (collection times, event deals, event stock, event prices) cascade with the
 *  events; payments cascade with their orders. */
async function clearDemoBoard(supabase: SupabaseClient, truckId: string): Promise<void> {
  for (const table of ['orders', 'truck_events', 'slot_capacity', 'production_slot_usage', 'slot_bookings', 'item_overrides', 'category_stock'] as const) {
    const { error } = await supabase.from(table).delete().eq('truck_id', truckId)
    if (error) throw new ProvisionDemoError(`Rebuild could not clear the demo's old ${table}: ${error.message}`, truckId)
  }
}

/** The old menu and everything built on it: deals, upsells and subcategories, then the menu itself
 *  (lib/menu-commit.ts clearMenu — groups, items, categories). */
async function clearDemoMenu(supabase: SupabaseClient, truckId: string): Promise<void> {
  for (const table of ['bundles_db', 'upsell_rules', 'menu_subcategories'] as const) {
    const { error } = await supabase.from(table).delete().eq('truck_id', truckId)
    if (error) throw new ProvisionDemoError(`Rebuild could not clear the demo's old ${table}: ${error.message}`, truckId)
  }
  try { await clearMenu(supabase, truckId) } catch (err) {
    throw new ProvisionDemoError(`Rebuild could not clear the demo's old menu: ${err instanceof Error ? err.message : 'unknown'}`, truckId)
  }
}

// ── Persist the RAW extraction to demo_sessions.extraction ────────────────────────────────────────────
// This is the source the signup menu migration re-commits from (spec §10 Phase 4). It closes a real gap:
// the column, the /api/setup GET read, and the ?import=demo bootstrap all existed, but nothing wrote here,
// so the migration silently fell through to a blank upload.
//
// 🔴 RAW, NOT the commitExtraction-patched items — deliberate. Signup re-feeds this through the wizard's
// OWN pipeline (withImpUids → ungroupAiVariantsForReview → autoSplitConflicts → makeGroupingRow), so the
// WIZARD makes the grouping/required decisions with the operator watching. Storing the patched shape would
// carry the demo's inline isRequired/singleSelect plaster — and the missing computeRegroupCandidates pass
// (reference-manual backlog, onboarding §9.4 G1) — onto a real operator truck. The raw object is still
// intact here: commitExtraction builds a new array via .map + spread and never mutates its input.
//
// BEST-EFFORT, matching the surrounding posture (createDemoSession/touchDemoSession also swallow): a failed
// session write must never fail demo provisioning. Worst case the migration falls back to re-upload, which
// is exactly today's behaviour. Also tolerant of the column not existing yet (migration unapplied).
//
// ⚠️ demo_sessions.truck_id → trucks is ON DELETE CASCADE, so this row (and the payload) dies with the demo
// truck. Retirement/cleanup must not delete the demo until the operator's menu is committed — see §7 and
// the note in lib/menu-commit.ts.
async function persistExtraction(
  supabase: SupabaseClient, truckId: string, extraction: MenuExtraction, source: 'upload' | 'template',
): Promise<void> {
  try {
    // update, not upsert: the session row is opened earlier in provisionDemo (createDemoSession/
    // touchDemoSession), so it exists by now; an upsert here could race that row's expiry tier.
    //
    // extraction_source distinguishes the visitor's OWN menu ('upload') from a sample they picked
    // ('template'). Signup (/api/setup GET) re-commits the stored extraction onto their REAL truck, and a
    // sample menu must NEVER land there — so it reads this to ignore template payloads. The return path
    // (/api/demo/return) ignores the source and re-provisions from whatever is stored (Pizza stays Pizza).
    const { error } = await supabase.from('demo_sessions')
      .update({ extraction, extraction_source: source }).eq('truck_id', truckId)
    if (error) console.warn(`[provision-demo] could not persist extraction for ${truckId} (migration applied?):`, error.message)
  } catch (err) {
    console.warn(`[provision-demo] extraction persist threw for ${truckId}:`, err)
  }
}

/** Apply the wizard assumptions, then commit. Shared by the imported and template paths so both get an
 *  identical capacity model — a template demo with no prep would be just as broken as an imported one. */
async function commitExtraction(
  supabase: SupabaseClient,
  truck: { id: string },
  extraction: MenuExtraction,
  warnings: string[],
  kitchen?: DemoKitchen | null,
  /** A sample menu's category name → standard id (lib/demo-templates.ts), so the assumptions key by id. */
  categoryIds?: Record<string, StandardCategoryId> | null,
): Promise<CommitMenuResult> {
  // The numbers ride IN the assumptions rather than being written over the categories afterwards, so the
  // menu is committed once, with its final prep and batch, and there is no window in which a demo's
  // categories hold 5/4 and something reads them.
  const assumptions = buildDemoAssumptions(extraction.categories, extraction.items, kitchen, categoryIds)
  if (assumptions.usedFallback) warnings.push(`Category inference: ${assumptions.note}`)

  // ── INFERRED VARIANT GROUPS ARE REQUIRED + SINGLE-SELECT ──────────────────────────────────────────
  // A protein/size axis is structurally a must-choose-one, so a collapsed "Pad Thai [Chicken|Beef|Prawn]"
  // must not commit as an OPTIONAL group. The operator wizard already does this in makeGroupingRow
  // (manage/page.tsx) — but the demo commits the AI's payload DIRECTLY, bypassing that pass, and the
  // extraction prompt deliberately defaults isRequired:false ("when in doubt, false"). So the demo was
  // getting optional protein groups while real imports got required ones.
  //
  // ⚠️ DEMO-ONLY BY CONSTRUCTION: this runs in provision-demo, so no operator import is touched. The real
  // fix is extracting the wizard's grouping pass to lib/ so both paths share it — logged in the reference
  // manual backlog as the root cause of TWO demo divergences (this, and auto-choosing grouped variants).
  const items = extraction.items.map(it => {
    const groups = it.modifierGroups
    if (!Array.isArray(groups) || !groups.length) return it
    return {
      ...it,
      modifierGroups: groups.map(g =>
        g?._inferredFromVariants === true ? { ...g, isRequired: true, singleSelect: true } : g),
    }
  })

  return commitMenu(supabase, truck, {
    categories: extraction.categories,
    items,
    categoryPrep: assumptions.categoryPrep,
  }, DEMO_ACTOR)
}
