// lib/delivery/server.ts — delivery-1 (15 December 2026). Server only. THE GATE (who may take delivery orders, where, for which
// event) and the half-hour WINDOW COUNT. Nothing here names a plan, a country or a truck: the plan switch (plan_features via
// truckCan), the country (country_settings.delivery_available) and the truck/event columns decide.

import type { SupabaseClient } from '@supabase/supabase-js'
import { truckCan } from '@/lib/plans'
import type { PlanCatalog } from '@/lib/plans'
import { getCountrySettings } from '@/lib/country-settings'
import { resolveOnlineCardPayments } from '@/lib/payments/online-payments-switch'
import { deliverySettingsOf, windowCounts, type DeliverySettings, type WindowOrder } from '@/lib/delivery/rules'
import { eventHasPlace, lookupReady, lookupProviderFor, type GeoContext, type LookupProvider } from '@/lib/delivery/geo'
import { addressFormatOrDefault, type AddressFormat } from '@/lib/address-formats'
import { deliveryCheckOf, type DeliveryCheck } from '@/lib/delivery/address'
import { deliveryPayAtTruckForTesting } from '@/lib/delivery/test-pay-at-truck'   // delivery-4: testing only

export interface DeliveryTruck {
  id: string; country?: string | null; operator_id?: string | null; online_payments_paused_at?: string | null
  plan?: string | null; trial_expires_at?: string | null; feature_overrides?: Record<string, boolean> | null
  delivery_on?: boolean | null; delivery_radius_m?: number | null; delivery_fee_minor?: number | null
  delivery_free_from_minor?: number | null; delivery_min_order_minor?: number | null; delivery_mins?: number | null
  delivery_max_per_30?: number | null; delivery_phone_fee_minor?: number | null   // delivery-7
}
export interface DeliveryEvent {
  id: string; postcode?: string | null; is_private?: boolean | null; delivery_off?: boolean | null; end_time?: string | null; start_time?: string | null
  /** delivery-2: the event's place outside GB (Google geocodes it; GB measures from the postcode). */
  venue_name?: string | null; town?: string | null; region?: string | null; suburb?: string | null
}
/** delivery-2: the event columns every delivery read selects (the place is measured from these, never from lat/lng). */
export const DELIVERY_EVENT_COLUMNS = 'id, postcode, venue_name, town, region, suburb, is_private, delivery_off'

export type DeliveryBlock =
  | 'truck_off'       // trucks.delivery_on false
  | 'plan'            // the effective plan has no 'delivery'
  | 'country'         // country_settings.delivery_available false, or the country's lookup is not ready (delivery-2: no Google key)
  | 'no_area'         // no distance set
  | 'card'            // card payments not ready (online only — phone orders still allowed)
  | 'private'         // a private event (online only)
  | 'event_off'       // truck_events.delivery_off
  | 'no_postcode'     // the event has nothing to measure from (GB: no postcode; elsewhere: no postal code, venue or town)

export interface DeliveryGate {
  settings: DeliverySettings
  /** Truck-level: delivery switched on, plan has it, country offers it (the Manage section and the phone switch show). */
  truckLevel: boolean
  /** New ONLINE delivery orders for this event. */
  online: boolean
  /** New PHONE delivery orders for this event (no card needed). */
  phone: boolean
  /** Why online is false (the first reason), or null. */
  onlineBlock: DeliveryBlock | null
  phoneBlock: DeliveryBlock | null
  cardReady: boolean
  /** delivery-4: TESTING ONLY — online delivery is taken paid at the truck (the test truck, never in production). */
  payAtTruck: boolean
  /** country_settings.delivery_available AND the country's lookup is ready. */
  countryAvailable: boolean
  /** delivery-2: country_settings.delivery_available alone (Manage shows "isn't available in your country yet" when this is
   *  true but the lookup is not ready). */
  countryOffers: boolean
  /** delivery-2: the country's lookup (GB postcodes.io, elsewhere Google) is ready. */
  lookupReady: boolean
  provider: LookupProvider
  distanceUnit: 'miles' | 'km'
  /** delivery-2: the truck's address format, its delivery check and the country's name (what Google is asked). */
  format: AddressFormat
  check: DeliveryCheck
  geo: GeoContext
}

/** Card readiness exactly as the menu API reads it (operators.stripe_charges_enabled AND the truck not paused). */
export async function cardReadyFor(supabase: SupabaseClient, truck: DeliveryTruck): Promise<boolean> {
  if (!truck.operator_id) return false
  const { data } = await supabase.from('operators').select('stripe_charges_enabled').eq('id', truck.operator_id).maybeSingle()
  return resolveOnlineCardPayments(data as { stripe_charges_enabled?: boolean | null } | null, truck).offered
}

export async function deliveryGate(
  supabase: SupabaseClient,
  truck: DeliveryTruck,
  catalog: PlanCatalog,
  event: DeliveryEvent | null,
  opts: { cardReady?: boolean } = {},
): Promise<DeliveryGate> {
  const settings = deliverySettingsOf(truck)
  let countryOffers = false, distanceUnit: 'miles' | 'km' = 'miles'
  let format = addressFormatOrDefault(null), countryName = ''
  try {
    const cs = truck.country ? await getCountrySettings(truck.country) : null
    countryOffers = cs?.deliveryAvailable === true
    distanceUnit = cs?.distanceUnit === 'km' ? 'km' : 'miles'
    if (cs) { format = addressFormatOrDefault(cs.addressFormat); countryName = cs.name }
  } catch { countryOffers = false }
  // delivery-2: a country offers delivery only when Admin has it on AND its lookup is ready (GB: postcodes.io; elsewhere:
  // GOOGLE_MAPS_API_KEY). With no key every country but GB is delivery-off everywhere (Dominic, 16 Dec 2026).
  const ready = lookupReady(truck.country)
  const countryAvailable = countryOffers && ready
  const planOk = truckCan(truck as never, catalog, 'delivery')
  const cardReady = opts.cardReady ?? await cardReadyFor(supabase, truck)
  // delivery-4: TESTING ONLY — the test truck on a non-production server may take online delivery paid at the truck
  // (lib/delivery/test-pay-at-truck.ts). `cardReady` stays the truth, so Manage keeps its card banner.
  const payAtTruck = !cardReady && deliveryPayAtTruckForTesting(truck.id)
  const truckBlock: DeliveryBlock | null = !settings.on ? 'truck_off' : !planOk ? 'plan' : !countryAvailable ? 'country' : !settings.radiusM ? 'no_area' : null
  const eventBlock: DeliveryBlock | null = !event ? 'event_off' : event.delivery_off === true ? 'event_off' : !eventHasPlace(truck.country, event) ? 'no_postcode' : null
  const phoneBlock = truckBlock ?? eventBlock
  const onlineBlock = truckBlock ?? (!cardReady && !payAtTruck ? 'card' : null) ?? (event?.is_private ? 'private' : null) ?? eventBlock
  return {
    settings, truckLevel: !truckBlock || truckBlock === 'no_area', online: onlineBlock === null, phone: phoneBlock === null,
    onlineBlock, phoneBlock, cardReady, payAtTruck, countryAvailable, countryOffers, lookupReady: ready, provider: lookupProviderFor(truck.country), distanceUnit,
    format, check: deliveryCheckOf(format), geo: { format, countryName },
  }
}

/** Live delivery orders on an event (online + phone, not cancelled or rejected), for the half-hour count. */
export async function eventDeliveryOrders(supabase: SupabaseClient, eventId: string | null): Promise<WindowOrder[]> {
  if (!eventId) return []
  const { data, error } = await supabase.from('orders')
    .select('order_key, slot, requested_slot, delivery_mins')
    .eq('event_id', eventId).eq('order_type', 'delivery').not('status', 'in', '(cancelled,rejected)')
  if (error) { console.error('[delivery] window count read failed:', error.message); return [] }
  return (data ?? []) as WindowOrder[]
}

export async function eventWindowCounts(supabase: SupabaseClient, eventId: string | null, excludeKey?: string | null): Promise<Record<string, number>> {
  return windowCounts(await eventDeliveryOrders(supabase, eventId), excludeKey)
}

/** Open (not finished) delivery orders on an event or the whole truck — for "{n} delivery orders still open". */
export async function openDeliveryCount(supabase: SupabaseClient, truckId: string, eventId?: string | null): Promise<number> {
  let q = supabase.from('orders').select('order_key', { count: 'exact', head: true })
    .eq('truck_id', truckId).eq('order_type', 'delivery').in('status', ['pending', 'confirmed', 'modified', 'cooking', 'ready'])
  if (eventId) q = q.eq('event_id', eventId)
  const { count } = await q
  return count ?? 0
}

/** delivery-2: the truck's address format, delivery check and the geocoder's context, without the rest of the gate (the
 *  staff edit and the phone panel's check need only these). GB-format fallback when the country can't be read. */
export async function deliveryGeoFor(country: string | null | undefined): Promise<{ format: AddressFormat; check: DeliveryCheck; geo: GeoContext; provider: LookupProvider; unit: 'miles' | 'km' }> {
  let format = addressFormatOrDefault(null), countryName = '', unit: 'miles' | 'km' = 'miles'
  try {
    const cs = country ? await getCountrySettings(country) : null
    if (cs) { format = addressFormatOrDefault(cs.addressFormat); countryName = cs.name; unit = cs.distanceUnit === 'km' ? 'km' : 'miles' }
  } catch { /* the GB format: a postcode check, as delivery-1 */ }
  return { format, check: deliveryCheckOf(format), geo: { format, countryName }, provider: lookupProviderFor(country), unit }
}
