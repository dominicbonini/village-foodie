// lib/delivery/address.ts — delivery-2 (16 December 2026, docs/delivery-2-report.md).
// A DELIVERY ADDRESS IN THE COUNTRY'S OWN FORMAT, pure (no I/O; the order page, the phone panel, the dashboard, tickets, emails
// and the server all use it). Everything comes from the truck's address format (lib/address-formats.ts): the check
// (`delivery.check`), the fields, their labels and required flags, the region list, the postal-code normaliser and the
// templates. Nothing here names a country.
//
// The stored shape (orders.delivery_address jsonb) is delivery-1's { street, flat, town, postcode } plus `region` where the
// format has one. `town` is the format's LOCALITY (its label: "Town or city", "Suburb", "Area"…). A format whose check is
// 'address' stores no postcode ('' — none is asked).
//
// 🔴 GB IS BYTE-IDENTICAL to delivery-1: its postcode is tidied by formatPostcode, its lines are street, flat, town, postcode,
// one per line (the gb `line` template has the town and the postcode as separate parts).

import {
  addressFormatOrDefault, fieldOf, normalisePostalCode, regionDisplay, regionOf, renderTemplate,
  type AddressFormat, type DeliveryCheck, type DeliveryLocalityLabel, type FieldLabel, type Region,
} from '@/lib/address-formats'
import { formatPostcode, type DeliveryAddress } from '@/lib/delivery/rules'

export type { DeliveryCheck }

/** The format's delivery check ('postcode' | 'postcodeThenAddress' | 'address'). */
export function deliveryCheckOf(format: AddressFormat | null | undefined): DeliveryCheck {
  return format?.delivery?.check ?? 'postcode'
}

/** A postal code tidied the format's way (GB: formatPostcode, exactly as delivery-1). */
export function tidyPostcode(format: AddressFormat | null | undefined, raw: string | null | undefined): string {
  const s = String(raw ?? '').trim()
  if (!s) return ''
  if (!format || format.key === 'gb') return formatPostcode(s)
  return normalisePostalCode(format, s).trim()
}

/** The fields a delivery address asks for, in the format's order. `street` is always required (a driver needs it), `flat`
 *  is always optional, `locality` takes the format's label and is required; `region` appears where the format has one, with
 *  its own required flag and list; the postal code is NOT a field here (the sheet asks for it, and an 'address' format asks
 *  for none). */
export interface DeliveryField {
  key: 'street' | 'flat' | 'locality' | 'region'
  required: boolean
  /** The address.label.* key for locality / region ('townOrCity', 'stateTerritory'…); null for street and flat, which use
   *  the delivery namespace's own words. */
  label: FieldLabel | DeliveryLocalityLabel | null
  /** A region dropdown's list (regionInput 'select'), else null (a text box). */
  options: readonly Region[] | null
}
export function deliveryFieldsOf(format: AddressFormat | null | undefined): DeliveryField[] {
  const f = format ?? addressFormatOrDefault(null)
  const loc = fieldOf(f, 'locality')
  const reg = fieldOf(f, 'region')
  return [
    { key: 'street', required: true, label: null, options: null },
    { key: 'flat', required: false, label: null, options: null },
    // delivery-3: a format's own delivery word for the locality (Hong Kong "District") before the field's label.
    { key: 'locality', required: true, label: f.delivery.localityLabel ?? loc?.label ?? 'area', options: null },
    ...(reg && f.regions ? [{ key: 'region' as const, required: reg.required, label: reg.label, options: f.entry.regionInput === 'select' ? f.regions.list : null }] : []),
  ]
}

/** GB (and any format without a region): the address delivery-1 stored. A region, when typed, is kept as the list's code. */
export function deliveryAddressOf(v: unknown, format: AddressFormat | null | undefined): DeliveryAddress | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  const str = (k: string) => (typeof o[k] === 'string' ? (o[k] as string).trim() : '')
  const f = format ?? null
  const regionRaw = str('region')
  const region = regionRaw ? (f && f.regions ? (regionOf(f, regionRaw)?.code ?? regionRaw) : regionRaw) : ''
  const a: DeliveryAddress = { street: str('street'), flat: str('flat') || null, town: str('town'), postcode: tidyPostcode(f, str('postcode')) }
  if (region) a.region = region
  return a.street || a.postcode || a.town ? a : null
}

const TOKEN = /\{(\w+)\}/g
/** The address in reading order, one line per part of the format's `line` template (the street in the venue's place, then the
 *  flat): GB "12 High St / Flat 2 / Ridgewell / CO9 4PY"; US "12 Main St / Hoboken / NJ 07030"; DE "Hauptstr. 5 / 10117 Berlin";
 *  HK "Flat 3, 12 Queen's Rd / Central / Hong Kong Island". Empty parts drop out. */
export function deliveryAddressLines(a: DeliveryAddress | null | undefined, format: AddressFormat | null | undefined): string[] {
  if (!a) return []
  const f = format ?? addressFormatOrDefault(null)
  const values: Record<string, string> = {
    venue: a.street, street: a.street, suburb: '', locality: a.town, region: regionDisplay(f, a.region ?? null) ?? (a.region ?? ''),
    postalCode: a.postcode, country: '',
  }
  const lines: string[] = []
  for (const part of f.templates.line.parts) {
    const tokens = [...part.matchAll(TOKEN)].map(m => m[1])
    const isStreet = tokens.includes('venue')
    if (!(tokens.length && tokens.every(t => !values[t]))) {
      const line = part.replace(TOKEN, (_, t: string) => values[t] ?? '').replace(/\s+/g, ' ').trim()
      // A part made only of an empty token and a mark ("〒") drops out too.
      if (line && line.replace(/[^\p{L}\p{N}]/gu, '')) lines.push(line)
    }
    if (isStreet && a.flat?.trim()) lines.push(a.flat.trim())
  }
  return lines.filter(Boolean)
}
export const deliveryAddressOneLine = (a: DeliveryAddress | null | undefined, format: AddressFormat | null | undefined): string =>
  deliveryAddressLines(a, format).join((format ?? addressFormatOrDefault(null)).templates.line.sep === ' ' ? ' ' : ', ')

/** What Google is asked for a full address: the format's geocode template with the street as the venue (the flat is left
 *  out — it only confuses a geocoder) and the country's name. */
export function addressGeocodeQuery(a: Pick<DeliveryAddress, 'street' | 'town' | 'postcode' | 'region'>, format: AddressFormat, countryName: string): string {
  return renderTemplate(format.templates.geocode, {
    venue: a.street, locality: a.town, region: regionDisplay(format, a.region ?? null) ?? a.region ?? '', postalCode: a.postcode, country: countryName,
  })
}
/** What Google is asked for a postal code alone: the same template with only the postal code and the country. */
export function postcodeGeocodeQuery(postcode: string, format: AddressFormat, countryName: string): string {
  return renderTemplate(format.templates.geocode, { postalCode: tidyPostcode(format, postcode), country: countryName })
}
/** What Google is asked for an event's own place: venue, suburb, town, region, postal code, country — never the AI-guessed
 *  truck_events latitude/longitude. */
export function eventGeocodeQuery(e: { venue_name?: string | null; town?: string | null; region?: string | null; suburb?: string | null; postcode?: string | null }, format: AddressFormat, countryName: string): string {
  return renderTemplate(format.templates.geocode, {
    venue: e.venue_name ?? '', suburb: e.suburb ?? '', locality: e.town ?? '', region: regionDisplay(format, e.region ?? null) ?? e.region ?? '', postalCode: e.postcode ?? '', country: countryName,
  })
}

/** Is the address complete for this format (street, locality, a required region)? */
export function deliveryAddressComplete(a: Pick<DeliveryAddress, 'street' | 'town' | 'region'>, format: AddressFormat | null | undefined): boolean {
  for (const fld of deliveryFieldsOf(format)) {
    if (!fld.required) continue
    const v = fld.key === 'street' ? a.street : fld.key === 'locality' ? a.town : fld.key === 'region' ? (a.region ?? '') : ''
    if (!String(v ?? '').trim()) return false
  }
  return true
}

/** The address a request sent, read the format's way: trimmed and capped, the postcode tidied (none for an 'address' format),
 *  the region kept as the list's code. `complete` — the street, the locality, a required region, and (unless the format checks
 *  by address) the postcode. The server's one reading of a delivery address (submit, the phone order, the edit). */
export function parseDeliveryAddress(raw: unknown, format: AddressFormat | null | undefined): { addr: DeliveryAddress; complete: boolean } {
  const d = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const str = (k: string, max: number) => (typeof d[k] === 'string' ? (d[k] as string).trim().slice(0, max) : '')
  const f = format ?? null
  const check = deliveryCheckOf(f)
  const addr: DeliveryAddress = { street: str('street', 120), flat: str('flat', 80) || null, town: str('town', 80), postcode: check === 'address' ? '' : tidyPostcode(f, str('postcode', 12)) }
  const regionRaw = str('region', 40)
  if (regionRaw) addr.region = f && f.regions ? (regionOf(f, regionRaw)?.code ?? regionRaw) : regionRaw
  const complete = deliveryAddressComplete(addr, f) && (check === 'address' || !!addr.postcode)
  return { addr, complete }
}

/** One line for an email ("12 Main St, Hoboken, NJ 07030"), from a stored address and the truck's format key. GB: delivery-1's
 *  line exactly (street, flat, town, postcode joined by ", "). */
export function deliveryOneLineFor(raw: unknown, formatKey: unknown): string {
  const f = addressFormatOrDefault(formatKey)
  return deliveryAddressOneLine(deliveryAddressOf(raw, f), f)
}
