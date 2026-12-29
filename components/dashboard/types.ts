// components/dashboard/types.ts
// Shared types for the truck dashboard

import type { PhoneCopy } from '@/lib/phone'
import type { PlanKey, PlanBlocks } from '@/lib/plans'
import type { TruckMoney } from '@/lib/money-format'
import type { TimeSettings } from '@/lib/time-utils'

export interface OrderItem {
  name: string
  quantity: number
  unit_price: number
  modifiers?: { name: string; price: number; allergens?: string[]; dietary?: string[] }[]
  specialInstructions?: string
}

export const ORDER_STATUS = {
  PENDING:   'pending',
  CONFIRMED: 'confirmed',
  REJECTED:  'rejected',
  MODIFIED:  'modified',
  CANCELLED: 'cancelled',
  COOKING:   'cooking',
  READY:     'ready',
  COLLECTED: 'collected',
} as const

export type OrderStatus = typeof ORDER_STATUS[keyof typeof ORDER_STATUS]

export interface Order {
  /** Per-event display number ("Order #5"). Human-facing only — never a lookup key. */
  id: string
  /** Phase 3: the charges snapshot (20261010_17/_18), as `select('*')` delivers it. All optional — an
   *  order from before Phase 3, and an optimistic offline one, may have none. Read through
   *  lib/order-charge-lines.ts and lib/order-charges.ts, never summed by hand. */
  food_minor?: number | null
  tax_minor?: number | null
  tax_rate_milli?: number | null
  tax_inclusive?: boolean | null
  tax_label?: string | null
  tip_minor?: number | null
  tip_pct_bps?: number | null
  service_fee_minor?: number | null
  service_fee_recipient?: string | null
  card_surcharge_minor?: number | null
  /** france-vat-1: the per-rate breakdown (orders.tax_breakdown, 20261124). Null on orders before it. */
  tax_breakdown?: unknown
  card_fee_payer?: string | null
  /** UUID row identity. Every lookup, update, React key, action payload. */
  order_key: string
  customer_name: string
  customer_phone: string | null
  customer_email: string | null
  slot: string | null
  event_date: string | null
  event_id: string | null
  van_id: string | null
  status: OrderStatus
  /** ISO 4217 — orders.currency, snapshotted at insert (20261010). Every amount on this order is shown in
   *  it. Optional only because an optimistic offline order is built on the device (it copies the truck's). */
  currency?: string | null
  /** orders.country — whose locale the amounts are laid out in. */
  country?: string | null
  items: OrderItem[]
  deals: { name: string; price?: number; slots: Record<string, string>; slotModifiers?: Record<string, { name: string; price: number }[]>; slotNotes?: Record<string, string> }[] | null
  total: number
  /** loyalty-rewards-3: a money-off loyalty reward's marker and amount (major units), as `select('*')` delivers them — lib/loyalty/reward-line.ts. */
  discount_code?: string | null
  discount_amt?: number | null
  notes: string | null
  paid_at: string | null
  collected_at: string | null
  created_at: string
  /** Row version — bumped on every UPDATE by the orders_set_updated_at trigger. Drives the
   *  version-guarded merge (lib/orders/mergeOrders.ts) so a stale read can't revert a newer status.
   *  Optional: present at runtime (/api/dashboard select('*')); offline-created optimistic rows omit it. */
  updated_at?: string
  /** Set by 'collected' to the prior status; cleared by undo_collected. Surfaced for the merge/undo. */
  status_before_collected?: string | null
  /** Physical buzzer handed to the customer, 1..van.buzzer_count. Null = none. Unique per EVENT by
   *  application rule (lib/buzzer.ts), never by a DB constraint. Arrives free on select('*'). */
  buzzer_number?: number | null
  /** Moment the order was COMMITTED, as distinct from created_at = row inserted. Null = unknown on
   *  every pre-migration row — readers MUST fall back to created_at, never assume it is set. */
  placed_at?: string | null
  /** ── PAYMENT COLUMNS THAT ARRIVE AT RUNTIME (via /api/dashboard's `select('*')`) ────────────────
   *  Declared so callers can pass an `Order` straight to lib/payments/ledger.ts without a cast. They
   *  were previously absent from this interface even though every order carries them, which is why
   *  OrderCard and the dashboard both call `getOrderBalance(order as any, …)`.
   *
   *  🔴 `payment_status` AND `amount_paid` ARE DERIVED CACHES. `order_payments` is canonical, and the
   *  migration that created it says these "must never be hand-written". DO NOT READ THEM to decide
   *  paid-ness — call getOrderBalance(order, ledgerRows), which recomputes from the ledger and is the
   *  only resolver. They are declared here for shape-honesty, not for use.
   *  ⚠️ `total_minor` IS read, by ledger.ts's orderTotalMinor, and is PREFERRED over `total` — so an
   *  object typed without it resolves a different (rounded-from-pounds) total than the real runtime
   *  object does. That divergence is the reason it belongs on the type. */
  total_minor?: number | null
  payment_status?: string | null
  amount_paid?: number | null
  /** delivery-1 (20261163): 'delivery' | 'collection' | 'table' (absent on an optimistic offline walk-up = collection). */
  order_type?: string | null
  /** delivery-1: the delivery snapshot. Address and note are shown only when the contact panel is opened. */
  delivery_address?: unknown
  delivery_note?: string | null
  delivery_distance_m?: number | null
  delivery_fee_minor?: number | null
  /** delivery-7 (20261174): staff changed the charge in Add order (staff-only; the customer sees only the amount). */
  delivery_fee_edited?: boolean | null
  delivery_mins?: number | null
  /** The promised arrival (stored at placement, moved only by a time change). Red strip from this instant until Out for delivery. */
  delivery_due_at?: string | null
  delivery_override?: string | null
}

export interface Slot {
  collection_time: string
  production_slot: string
  /** WINDOW key the WRITE stored load under (= timeMap[collection_time] || collection_time), pre-resolved
   *  server-side so the day-load dots (buildSlotIndicators) read the SAME key the write used. Optional —
   *  absent ⇒ buildSlotIndicators falls back to collection_time (empty-collection_times truck). */
  production_window_key?: string
  current_orders: number
  max_orders: number
  available: boolean
  is_past?: boolean
  /** Below the queue-aware ready floor but not actually past — operator-overridable. */
  too_soon?: boolean
  is_grace?: boolean
  /** Soft-cap remaining (soft_max − current_orders) from /api/slots. Optional because
   *  the /api/dashboard slot shape omits it. */
  remaining?: number
  soft_max?: number
  /** Category-aware engine: resolved traffic-light tone (shown through lib/slot-display.ts). */
  tone?: 'green' | 'amber' | 'red'
  /** Which constraint/category bound the slot (null when green). Diagnostic only. */
  bound_by?: string | null
  /** Per-category composition wording for this slot's cooking window ("2 Pizzas, 1 Other") —
   *  the SAME buildSlotIndicators label the Add Order / Edit dots show, surfaced by /api/dashboard
   *  so the day-load strip can reuse it on desktop. '' when the window is empty. Display-only. */
  label?: string
}

export type CrewMode = 'solo' | 'full'

// Per-truck SOUND policy (WHICH sounds fire) — persisted as jsonb on trucks. The on/off MASTER is a
// separate per-device localStorage pref on the dashboard/KDS header (physical mute), NOT this. A sound
// plays iff (master ON for this device) && (this event enabled here). Null/absent → DEFAULT_SOUND_CONFIG
// (= today's behaviour: ding only on orders needing confirming; no amber-due sound).
export type NewOrdersSound = 'needs_confirming' | 'all' | 'off'
export interface SoundConfig { new_orders: NewOrdersSound; order_due: boolean }
export const DEFAULT_SOUND_CONFIG: SoundConfig = { new_orders: 'needs_confirming', order_due: false }

export interface TruckData {
  /** delivery-1 (20261163): the truck's delivery settings (raw columns, by the spread) and, only when delivery is on at truck
   *  level, the server's context for the selected event (/api/dashboard). */
  delivery_on?: boolean | null
  delivery_radius_m?: number | null
  delivery_fee_minor?: number | null
  delivery_free_from_minor?: number | null
  delivery_min_order_minor?: number | null
  delivery_mins?: number | null
  delivery_max_per_30?: number | null
  /** delivery-7 (20261174): the phone-order charge — NULL = as online, 0 = free. */
  delivery_phone_fee_minor?: number | null
  delivery?: {
    phone: boolean; online: boolean; event_id: string | null; event_off: boolean; card_ready: boolean; unit: 'miles' | 'km'; open: number
    /** delivery-2: the truck's address format key (lib/address-formats.ts) and how its country checks an address. */
    format?: string; check?: 'postcode' | 'postcodeThenAddress' | 'address'
  }
  /** delivery-2: the unit and address format delivery orders read in — sent whenever delivery is switched on. */
  delivery_display?: { unit: 'miles' | 'km'; format: string }
  /** loyalty-3: present only when the truck is on Pro / Unlimited AND loyalty is on — the Loyalty panel, link and + Add order line. */
  loyalty_panel?: { on: true; target: number; rewardType: 'free_item' | 'amount_off' | null; rewardLabel: string | null }
  /** ISO 4217, upper case — trucks.currency, carried by /api/dashboard's spread-and-redact projection. */
  currency?: string
  /** Phase 3 screens: the truck's tax, tip and fee rules (lib/order-charges.ts `CheckoutRules`), sent by
   *  /api/dashboard ONLY when one applies — never for a UK truck. Feeds the offline walk-up total and the
   *  edit preview, both through the pure engine. */
  charge_rules?: import('@/lib/order-charges').CheckoutRules
  /** trucks.country. */
  country?: string
  /** 🔴 THE MONEY FORMAT, from /api/dashboard: the truck's {currency, locale} plus the locale of every
   *  country its orders came from. Kept in the offline truck snapshot with the rest of this object. Every
   *  amount on the dashboard, the KDS and a printed ticket is formatted from it (orderMoney). */
  money?: TruckMoney | null
  /** 🔴 THE TRUCK'S TIME (Phase 2B), from /api/dashboard: its zone and how its times and dates read.
   *  Kept in the native offline snapshot. Null/absent only on a snapshot saved before this build — the
   *  screens then use the UK's settings (lib/time-utils timeSettingsOr), as every older truck is UK. */
  time?: TimeSettings | null
  /** 🔴 The truck's phone copy (Phase 2C) — { phoneCountry, short_name, phone_example }, from /api/dashboard. */
  phone?: PhoneCopy | null
  id: string
  name: string
  mode: string
  venue_name: string | null
  logo: string | null
  dashboard_token: string
  slug?: string | null
  paused?: boolean
  auto_accept?: boolean
  /** V9.4 paid step. FALSE (the DB default) = today's behaviour exactly, everywhere. */
  show_paid_step?: boolean
  /** One press ("Mark paid and collected") or two ("Mark paid" then "Collected") for an UNPAID order.
   *  Truck-level, NO per-event override. Independent of show_paid_step, which owns the Add Order panel.
   *  ⚠️ OPTIONAL AND NULLABLE ON PURPOSE — absent means "resolve it from show_paid_step", which is what
   *  keeps a code-before-migration deploy behaving exactly as today. Resolved only by
   *  lib/payments/paid-step.ts; never read this field directly. */
  completion_presses?: 'one' | 'two' | null
  /** V9.4 cash/card split. FALSE (the DB default) = one payment button, exactly as now. Only
   *  meaningful when show_paid_step is also on. */
  takes_cash?: boolean
  /** 🔴 WHEN a kitchen ticket prints — 'lead_time' (default) or 'on_confirmed'. TRUCK-level because it is
   *  a workflow policy, not a device capability; the printer itself stays device-local in Preferences.
   *  Arrives free via /api/dashboard's spread-and-redact truck projection. THE COLUMN IS THE ONLY HOME —
   *  it was briefly mirrored into device Preferences and that copy was removed. Do not reintroduce it. */
  print_trigger_mode?: 'lead_time' | 'on_confirmed' | null
  /** 🔴 TEMPORARY — delete with the online-payments switch. NULL/undefined = online card payments are
   *  offered; a timestamp = the operator paused them, and when. TRUCK-WIDE and it does NOT self-expire,
   *  which is why the dashboard shows a persistent banner while it is set. Arrives free via
   *  /api/dashboard's spread-and-redact truck projection. Read the RULE only through
   *  lib/payments/online-payments-switch.ts; this field is for the dashboard's own control and banner. */
  online_payments_paused_at?: string | null
  /** 🔴 TEMPORARY — delete with the online-payments switch. NOT a trucks column: /api/dashboard resolves
   *  it from operators.stripe_charges_enabled for this truck's operator and places it here, the same way
   *  the customer menu API ships `card_payments_ready`. FALSE when the truck has no operator, which is a
   *  checked precondition rather than a missing value. Renders the switch; NEVER authorises a payment —
   *  both money gates re-read readiness server-side. */
  stripe_charges_enabled?: boolean
  kds_mode: boolean
  crew_mode: CrewMode
  display_mode: 'list' | 'grid'
  /** Dashboard Add Order menu presentation. 'tabs' = category chips FILTER (one category at a time);
   *  'scroll' = one continuous list with sticky headings, the chips becoming jump links + scroll-spy.
   *  OPTIONAL on the type on purpose: /api/dashboard delivers trucks via select('*') + a redact list, so
   *  before the migration runs this key is simply absent. Every reader resolves it as
   *  `add_order_layout === 'scroll' ? 'scroll' : 'tabs'`, so absent, null and any unexpected value all
   *  mean today's behaviour. NOT display_mode — that is the KDS list/grid switcher. */
  add_order_layout?: 'tabs' | 'scroll'
  keep_screen_on: boolean
  plan: PlanKey
  trial_expires_at: string | null
  feature_overrides: Record<string, boolean> | null
  /** Stage A2: the features the truck's effective plan switches off, with the plan to name (lib/plans.ts planBlocks). */
  plan_blocks?: PlanBlocks | null
  // ── Website embed (Stage 2). OPTIONAL because the payload is spread-and-redact: the values arrive
  // the moment the columns exist, and are `undefined` until the two 26-August migrations are applied.
  // Declaring them required would make the type lie about a database that does not have them yet.
  website?: string | null
  embed_enabled?: boolean | null
  embed_plan_answer?: 'yes' | 'no' | 'not_sure' | null
  // ── Custom domain (Stages 4–5). Optional for the same reason as the embed fields: the payload is
  // spread-and-redact, so the values arrive the moment the columns exist and are `undefined` until
  // the two 27-August migrations are applied.
  custom_domain?: string | null
  custom_domain_verified_at?: string | null
  custom_domain_setup_state?: 'choosing' | 'registered' | 'awaiting_dns' | null
  custom_domain_last_checked_at?: string | null
  custom_domain_last_ok_at?: string | null
  custom_domain_last_seen_value?: string | null
  custom_domain_confirmed_at?: string | null
  qr_code_style?: 'standard' | 'branded'
  truck_emoji?: string
  sound_config?: SoundConfig | null
}

export interface MenuItem {
  /**
   * `menu_items_db.id` — ⚠️ PRESENT ONLY ON THE OPERATOR DASHBOARD'S OWN FETCH (`?dashboard=1`).
   *
   * 🔴 THE Menu & Stock PRICE COLUMN NEEDS IT (5 October 2026): `event_item_prices` is keyed on the
   * id, not the name, because two dishes may share a name and a price written against the wrong one
   * is money. ⛔ IT IS OPTIONAL IN THE TYPE because the customer menu does not carry it — making it
   * required would be a type that lies about the payload every customer surface receives.
   */
  id?: string
  name: string
  description?: string
  price: number
  category: string
  /** deals-1b: the dish's category id (from /api/menu) — deal slots match dishes by id. */
  category_id?: string | null
  subcategory_id?: string | null
  available?: boolean
  stock_remaining?: number | null
  default_stock?: number | null
  image?: string | null
  /** Stage B: per-item modifier groups (sole resolution source — replaces category name-match). */
  modifierGroups?: ModifierGroup[]
}

export interface ModifierOption {
  id: string
  name: string
  price_adjustment: number
  available?: boolean
  allergens?: string[]
  dietary?: string[]
  stock_count?: number | null
}

export interface ModifierGroup {
  id: string
  name: string
  options: ModifierOption[]
  is_required?: boolean
  min_choices?: number
  max_choices?: number
}

export interface TruckMenu {
  categories?: Array<{ id?: string; name: string; prep_secs?: number; batch_size?: number; allowNotes?: boolean; default_stock?: number | null; counts_toward_capacity?: boolean; modifierGroups?: ModifierGroup[]; subcategories?: Array<{ id: string; name: string; sort_order?: number }> }>
  items: MenuItem[]
  bundles?: Bundle[]
  upsell_rules?: any[]
}

export interface Bundle {
  name: string
  description: string
  original_price: number | null
  bundle_price: number
  available: boolean
  start_time: string | null
  end_time: string | null
  slot_1_category: string | null
  slot_2_category: string | null
  slot_3_category: string | null
  slot_4_category: string | null
  slot_5_category: string | null
  slot_6_category: string | null
  /** deals-1: the deal's used slots (quantity + choices), from /api/menu — every deal since deals-1b. */
  deal_slots?: import('@/lib/deal-slots').ClientDealSlot[]
}

export interface BasketItem {
  name: string
  quantity: number
  unit_price: number
  /** loyalty-2/3: a free dish from a loyalty reward (server-written; shown with the LOYALTY badge, its price can't be changed). */
  loyalty?: boolean
  modifiers?: { name: string; price: number; allergens?: string[]; dietary?: string[] }[]
  specialInstructions?: string
  cartKey?: string
  /**
   * 🔴 THE OPERATOR'S HAND-SET UNIT PRICE — a walk-up discount, a damaged item, goodwill.
   * Set ONLY by AddOrderPanel's InlinePriceEditor, and only for the line the operator edited.
   * It travels to the server as items[].price_override and is stored under the same name, so an
   * adjusted line is distinguishable from a normally-priced one on the row itself.
   * ⚠️ NOT the price to display or total against — `unit_price` is, and it is kept in step with this.
   * The server prices every line from the menu and applies this only where it was explicitly sent;
   * the customer order path strips the field entirely, so it can never arrive from a member of
   * the public.
   */
  price_override?: number
}

export interface AppliedDeal {
  bundle: Bundle
  slots: Record<string, string>
  itemsTakenFromBasket: string[]
  modifierExtra?: number
  slotModifiers?: Record<string, { name: string; price: number }[]>
  slotNotes?: Record<string, string>
}

export interface ItemStock {
  name: string
  available: boolean
  stock_count: number | null
  no_item_cap?: boolean   // true = no individual cap this event → follows the category pool
  orders_count: number
  category: string | null
}

export interface CategoryStock {
  category: string
  stock_count: number | null
  default_stock: number | null
  orders_count: number
  // Per-event enable/disable (GATE). false ⇒ category closed for this event. Absent/true ⇒ open.
  available?: boolean
}

export const STATUS: Record<OrderStatus, { label: string; bg: string; text: string }> = {
  pending:   { label: 'New',       bg: 'bg-orange-100', text: 'text-orange-700' },
  confirmed: { label: 'Confirmed', bg: 'bg-green-100',  text: 'text-green-700'  },
  rejected:  { label: 'Rejected',  bg: 'bg-red-100',    text: 'text-red-600'    },
  modified:  { label: 'Modified',  bg: 'bg-yellow-100', text: 'text-yellow-700' },
  cancelled: { label: 'Cancelled', bg: 'bg-red-100',    text: 'text-red-600'    },
  cooking:   { label: 'Cooking',   bg: 'bg-amber-100',  text: 'text-amber-700'  },
  ready:     { label: 'Ready',     bg: 'bg-blue-100',   text: 'text-blue-700'   },
  collected: { label: 'Collected', bg: 'bg-slate-100',  text: 'text-slate-500'  },
}

// Moved to lib/prep-utils.ts — single source of truth
export type { CatConfig } from '@/lib/prep-utils'
export { DEFAULT_CAT_CONFIG } from '@/lib/prep-utils'

export interface TruckEvent {
  id: string
  truck_id: string
  event_date: string
  venue_name: string
  venue_address: string | null
  address: string | null
  town: string | null
  postcode: string | null
  /** The two-letter state (truck_events.region, 20261019 — absent until applied); US events only. */
  region?: string | null
  start_time: string
  end_time: string
  status: 'unconfirmed' | 'confirmed' | 'open' | 'closed' | 'cancelled'
  /** events-overlap-2 (20261117_truck_events_overlap_dismissed.sql): when staff chose "Keep {other}" for this unapproved
   *  event on the overlap dialog. Absent before the migration. */
  overlap_dismissed_at?: string | null
  auto_open: boolean
  auto_close: boolean
  opened_at: string | null
  closed_at: string | null
  confirmed_at: string | null
  customer_note: string | null
  notes: string | null
  source: string | null
  van_id: string | null
  /** How the scraped venue was resolved to a `venues` row, and how sure the matcher was.
   *  Written ONLY by /api/inbound-schedule (lib/venue-matcher `findVenue`) when it bridges a scraped
   *  event; null on operator-created events.
   *  🔴 'low' means the matcher had SEVERAL candidate venues and broke the tie deterministically — the
   *  coordinates stamped on this event are a best guess, and a wrong guess is a public map pin in the
   *  wrong village. Both columns existed and were written since June 2026 but were read by NOTHING, so
   *  an operator approved a guessed location with no way to know it was one (audit §C3). */
  venue_match_confidence?: 'high' | 'low' | null
  venue_id_source?: string | null
  /** Resolved event coordinates. Stamped by /api/inbound-schedule from the matched venue, or entered by
   *  the operator. NULL = this event can be listed but can never be pinned on the map. */
  latitude?: number | null
  longitude?: number | null
  /**
   * ── 🔴 PRIVATE EVENTS (20261014) ──────────────────────────────────────────────────────────────
   * `is_private` is the SOURCE OF TRUTH for whether this event is hidden from public surfaces — not
   * derived from the type, because `event_type_id` is ON DELETE SET NULL and deleting the Private
   * type would turn every private event public with its coordinates.
   * ⚠️ OPERATOR SURFACES ONLY. `private_name` reaches the Events list and the dashboard card; it must
   * never reach a public feed, and no public route selects it.
   * ⚠️ BOTH OPTIONAL, AND ABSENT MEANS PUBLIC — a response from before 20261014 omits them.
   */
  is_private?: boolean | null
  private_name?: string | null
  // Order-ready (master-switch model): per-event on/off for the order-ready step/notifications. Concrete
  // true/false (seeded at creation + bulk-set by the Settings master switch); a legacy NULL falls back to
  // the van's order_ready_enabled default server-side → effectiveOrderReady.
  order_ready_override?: boolean | null
  /** Per-event paid-step override. NULL = inherit trucks.show_paid_step. Resolved ONLY by
   *  lib/payments/paid-step.ts — never read directly. */
  show_paid_step_override?: boolean | null
  /** Per-event completion override. NULL = inherit trucks.completion_presses. Resolved ONLY by
   *  lib/payments/paid-step.ts — never read directly.
   *  ⚠️ The dashboard reads the RAW value (not the resolved one) for one purpose only: to show whether
   *  this event is overriding the truck default, and to offer "use my usual setting". That is a
   *  question about the SETTING, not about payment behaviour, which is why it does not go through the
   *  resolver. Nothing else may read it directly. */
  completion_presses_override?: 'one' | 'two' | null
  /** Per-event cash/card override. NULL = inherit trucks.takes_cash. Resolved ONLY by
   *  lib/payments/paid-step.ts — never read directly. */
  takes_cash_override?: boolean | null
  event_deals?: { id?: string; bundle_id: string; active: boolean; overridden: boolean }[]
}