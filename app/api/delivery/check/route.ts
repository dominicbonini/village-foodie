// app/api/delivery/check/route.ts — delivery-1 (15 December 2026, docs/delivery-1-report.md).
// The customer's delivery sheet: is delivery offered for this event, and (with a postcode) is it inside the area?
// POST { truck: slug or id, eventId, postcode?, address?: { street, town, region } } →
//   { status: 'offered' | 'event_off' | 'not_offered', fee/freeFrom/minimum/mins (minor units), check, fields, postalLabel,
//     result?, postcode?, town?, address? }
// delivery-2 (16 Dec 2026): the check follows the country's address format (lib/address-formats.ts `delivery.check`):
// 'postcode' and 'postcodeThenAddress' take a postal code here (the latter re-checks the full address at checkout, with
// `address` + the postcode); 'address' takes the address itself. `fields` is what the checkout asks for, in the format's order.
// 🔴 A HINT FOR THE PAGE, NEVER A GATE: /api/orders/submit re-runs every check (gate, area, fee, minimum, window) itself.
// No distance is returned — customers never see one.
import { NextRequest, NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'
import { getPlanCatalog } from '@/lib/plans-server'
import { deliveryGate } from '@/lib/delivery/server'
import { checkDeliveryArea } from '@/lib/delivery/geo'
import { DELIVERY_EVENT_COLUMNS } from '@/lib/delivery/server'
import { deliveryFieldsOf, tidyPostcode } from '@/lib/delivery/address'
import { postalLabelOf, regionDisplay } from '@/lib/address-formats'
import { deliveryCheckRatelimit } from '@/lib/ratelimit'

async function under(key: string): Promise<boolean> {
  try { return (await deliveryCheckRatelimit.limit(key)).success } catch (err) {
    console.error('[delivery/check] rate-limit check failed, allowing through:', err)
    return true
  }
}

export async function POST(req: NextRequest) {
  let body: { truck?: unknown; eventId?: unknown; postcode?: unknown; address?: unknown }
  try { body = await req.json() } catch { return NextResponse.json({ status: 'not_offered' }, { status: 400 }) }
  const truckRef = typeof body.truck === 'string' ? body.truck.trim() : ''
  const eventId = typeof body.eventId === 'string' ? body.eventId.trim() : ''
  const postcode = typeof body.postcode === 'string' ? body.postcode.trim().slice(0, 12) : ''
  const rawAddr = body.address && typeof body.address === 'object' ? body.address as Record<string, unknown> : null
  const s1 = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
  const address = rawAddr ? { street: s1(rawAddr.street, 120), town: s1(rawAddr.town, 80), region: s1(rawAddr.region, 40) } : null
  if (!truckRef || !eventId) return NextResponse.json({ status: 'not_offered' }, { status: 400 })

  let { data: truck } = await supabase.from('trucks').select('*').eq('slug', truckRef).eq('active', true).maybeSingle()
  if (!truck) truck = (await supabase.from('trucks').select('*').eq('id', truckRef).eq('active', true).maybeSingle()).data
  if (!truck || truck.excluded === true) return NextResponse.json({ status: 'not_offered' }, { status: 404 })
  const { data: event } = await supabase.from('truck_events')
    .select(`${DELIVERY_EVENT_COLUMNS}, status, start_time, end_time`)
    .eq('id', eventId).eq('truck_id', truck.id).maybeSingle()
  if (!event || event.status === 'cancelled') return NextResponse.json({ status: 'not_offered' })

  const gate = await deliveryGate(supabase, truck, await getPlanCatalog(), event)
  const s = gate.settings
  const terms = {
    feeMinor: s.feeMinor, freeFromMinor: s.freeFromMinor, minOrderMinor: s.minOrderMinor, mins: s.mins, maxPer30: s.maxPer30,
    // delivery-2: how this country checks, what the checkout asks for, and the postal code's own name (Postcode / Eircode / ZIP code).
    check: gate.check, fields: deliveryFieldsOf(gate.format), postalLabel: postalLabelOf(gate.format),
    // delivery-4: TESTING ONLY — the checkout offers "Pay at truck" for delivery (the test truck, never in production).
    ...(gate.payAtTruck ? { payAtTruck: true } : {}),
    // delivery-5: the address format's key — the checkout lays out the UK address its own way (line 2 full width, own labels).
    format: gate.format.key,
  }
  // The event's own switch shows "No delivery today."; anything else that stops online delivery hides it altogether.
  if (!gate.online) {
    const status = gate.onlineBlock === 'event_off' && event.delivery_off === true && gate.truckLevel && (gate.cardReady || gate.payAtTruck) && !event.is_private ? 'event_off' : 'not_offered'
    return NextResponse.json({ status, ...(status === 'event_off' ? terms : {}) })
  }
  // By address: an 'address' format always; a 'postcodeThenAddress' format at checkout (address + its postcode). GB: never.
  const byAddress = gate.check !== 'postcode' && !!address?.street && (gate.check === 'address' || !!postcode)
  if (!postcode && !byAddress) return NextResponse.json({ status: 'offered', ...terms })

  const shownPostcode = gate.check === 'address' ? '' : tidyPostcode(gate.format, postcode)
  const shownAddress = byAddress && address ? { street: address.street, town: address.town, region: address.region ? (regionDisplay(gate.format, address.region) ?? address.region) : '' } : null
  const fwd = req.headers.get('x-forwarded-for')
  const ip = (fwd ? fwd.split(',')[0].trim() : '') || 'unknown'
  if (!(await under(ip))) return NextResponse.json({ status: 'offered', ...terms, result: 'unavailable', postcode: shownPostcode, ...(shownAddress ? { address: shownAddress } : {}) })

  const area = await checkDeliveryArea({
    country: truck.country, ctx: gate.geo, event, radiusM: s.radiusM, by: byAddress ? 'address' : 'postcode',
    customer: { postcode: gate.check === 'address' ? '' : postcode, street: address?.street, town: address?.town, region: address?.region },
  })
  return NextResponse.json({
    status: 'offered', ...terms,
    result: area.result,
    // The customer's own postcode / address, tidied — never Google's address text.
    postcode: gate.provider === 'postcodes_io' && area.point?.postcode ? tidyPostcode(gate.format, area.point.postcode) : shownPostcode,
    town: area.result === 'inside' ? area.point?.town ?? null : null,
    ...(shownAddress ? { address: shownAddress } : {}),
  })
}
