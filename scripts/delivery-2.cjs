#!/usr/bin/env node
// scripts/delivery-2.cjs — delivery-2 (16 December 2026, docs/delivery-2-report.md): delivery in every country, PURE. No network, no
// database: Google is a recorded stand-in through lib/delivery/geo.ts's fetch seam (and the key through its key seam). The real-call
// tests wait for GOOGLE_MAPS_API_KEY: scripts/_delivery-2-live.cjs (see the report, "To run once the key is added").
//
//   A · THE FORMATS (lib/address-formats.ts) — every format says how delivery is checked (delivery.check): postcode for gb, ie, sg;
//       address for hk, ae, intl; postcodeThenAddress for every other. Nothing per country in lib/delivery/*.
//   B · UNITS — the radius is stored in metres; km and miles both ways.
//   C · ADDRESS LINES per format — GB exactly delivery-1's lines; US "NY 10118" on the town line; DE "10117 Berlin"; HK no postcode.
//   D · PRECISION — a postcode check needs a postal-code result; an address needs street/premise level; vaguer = not found.
//   E · THE GOOGLE PATH (mocked) — the request (components=country:XX, the format's query, the key), ZERO_RESULTS, a refusal, a
//       timeout, APPROXIMATE, the origin is the EVENT'S OWN ADDRESS (never truck_events lat/lng), inside/outside by address.
//   F · NO KEY — no Google country is ready (no request is made); GB is unaffected; the gate needs delivery_available AND a ready lookup.
//   G · THE CACHE — Google points ≤ 30 days (6 h here), nothing but the point and the customer's own postcode, 'unavailable' never kept.
//   H · RETENTION — Google-sourced points and distances cleared after 30 days; GB keeps the 12-month rule.
//   I · THE WIRING and THE LEGAL TEXT (static reads).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'delivery-2' })
const { REPO } = kit

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 1500) : JSON.stringify(detail).slice(0, 1500)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

/** A recorded Google Geocoding answer. */
const gResult = (lat, lng, types, locationType = 'ROOFTOP', extra = {}) => ({ types, geometry: { location: { lat, lng }, location_type: locationType }, place_id: 'ChIJ-test', formatted_address: 'GOOGLE TEXT — never kept', ...extra })
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

;(async () => {
  const A = await kit.bundle('d2-addr', "export * from '@/lib/delivery/address'\nexport * from '@/lib/address-formats'\nexport { addressLines, metresToUnit, radiusToMetres, METRES_PER_MILE } from '@/lib/delivery/rules'")
  const G = await kit.bundle('d2-geo', "export * from '@/lib/delivery/geo'")
  const RT = await kit.bundle('d2-ret', "export { googleSourcedCountry, googlePointPatch, GOOGLE_POINT_RETENTION_DAYS, RETENTION_MONTHS } from '@/lib/order-retention'")

  // ── A ──
  head('A · every format says how delivery is checked')
  const all = A.ADDRESS_FORMATS ? Object.values(A.ADDRESS_FORMATS) : null
  const keys = all ? all.map(f => f.key) : []
  t(`${keys.length} formats, each with delivery.check`, keys.length >= 40 && all.every(f => A.DELIVERY_CHECKS.includes(f.delivery?.check)), keys.filter(k => !A.DELIVERY_CHECKS.includes(A.addressFormatOf(k)?.delivery?.check)))
  const by = c => keys.filter(k => A.addressFormatOf(k).delivery.check === c).sort()
  t('postcode: gb, ie, sg', JSON.stringify(by('postcode')) === JSON.stringify(['gb', 'ie', 'sg']), by('postcode'))
  t('address: ae, hk, intl', JSON.stringify(by('address')) === JSON.stringify(['ae', 'hk', 'intl']), by('address'))
  t('postcodeThenAddress: every other format', by('postcodeThenAddress').length === keys.length - 6, by('postcodeThenAddress').length)
  t('nl stays postcodeThenAddress, identifiesPremises unchanged (false, as at HEAD — Dominic, 16 Dec 2026)', A.addressFormatOf('nl').delivery.check === 'postcodeThenAddress' && A.addressFormatOf('nl').postalCode?.identifiesPremises === false, A.addressFormatOf('nl').postalCode)
  t('identifiesPremises is true for exactly gb, ie and sg (the postcode-only formats)', JSON.stringify(keys.filter(k => A.addressFormatOf(k).postalCode?.identifiesPremises).sort()) === JSON.stringify(by('postcode')), keys.filter(k => A.addressFormatOf(k).postalCode?.identifiesPremises))
  t('validateAddressFormats() is clean', A.validateAddressFormats().length === 0, A.validateAddressFormats())
  t('deliveryCheckOf: no format → postcode, delivery-1’s GB behaviour (every caller passes addressFormatOrDefault, which is gb)', A.deliveryCheckOf(null) === 'postcode')
  {
    const libs = ['lib/delivery/geo.ts', 'lib/delivery/address.ts', 'lib/delivery/server.ts', 'lib/delivery/rules.ts'].map(f => [f, read(f).replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')])
    const hits = libs.filter(([, s]) => /['"](US|IE|AU|NZ|CA|DE|FR|HK|AE|SG|JP|NL|GG|IM|JE)['"]/.test(s)).map(([f]) => f)
    t('no country code in lib/delivery/* code — the only list is providers.ts (GB = postcodes.io)', hits.length === 0 && /POSTCODES_IO_COUNTRIES: readonly string\[\] = \['GB'\]/.test(read('lib/delivery/providers.ts')), hits)
  }
  t('GG, IM and JE use Google (only country GB uses postcodes.io)', ['GG', 'IM', 'JE', 'US', 'IE', 'SG', 'HK'].every(c => G.lookupProviderFor(c) === 'google') && G.lookupProviderFor('GB') === 'postcodes_io' && G.lookupProviderFor('gb') === 'postcodes_io')

  // ── B ──
  head('B · units: the radius in metres')
  t('5 km → 5000 m → 5 km', A.radiusToMetres(5, 'km') === 5000 && A.metresToUnit(5000, 'km') === 5)
  t('3 miles → 4828 m → 3 miles', A.radiusToMetres(3, 'miles') === 4828 && A.metresToUnit(4828, 'miles') === 3)
  t('2.5 km kept to the metre', A.radiusToMetres(2.5, 'km') === 2500)

  // ── C ──
  head('C · address lines per format')
  const lines = (k, v) => { const f = A.addressFormatOf(k); return A.deliveryAddressLines(A.parseDeliveryAddress(v, f).addr, f) }
  const gb = { street: '12 High Street', flat: 'Flat 2', town: 'Newmarket', postcode: 'cb8 8pd' }
  t('GB: street / flat / town / POSTCODE — exactly delivery-1’s lines', JSON.stringify(lines('gb', gb)) === JSON.stringify(A.addressLines(A.parseDeliveryAddress(gb, A.addressFormatOf('gb')).addr)) && JSON.stringify(lines('gb', gb)) === JSON.stringify(['12 High Street', 'Flat 2', 'Newmarket', 'CB8 8PD']), lines('gb', gb))
  const us = lines('us', { street: '350 5th Ave', flat: 'Apt 4', town: 'New York', region: 'NY', postcode: '10118' })
  t('US: the state and ZIP on the town line', JSON.stringify(us) === JSON.stringify(['350 5th Ave', 'Apt 4', 'New York', 'NY 10118']) || us.some(l => /New York,? NY 10118/.test(l)), us)
  const de = lines('de', { street: 'Unter den Linden 1', flat: 'Hinterhaus', town: 'Berlin', postcode: '10117' })
  t('DE: postal code before the town ("10117 Berlin"), the flat after the street', de[0] === 'Unter den Linden 1' && de[1] === 'Hinterhaus' && de.includes('10117 Berlin'), de)
  const hk = lines('hk', { street: '1 Queen’s Road Central', town: 'Central' })
  t('HK: street and area, no postcode line', JSON.stringify(hk) === JSON.stringify(['1 Queen’s Road Central', 'Central']), hk)
  t('HK: no postcode field anywhere (the fields: street, flat, area, region)', A.deliveryFieldsOf(A.addressFormatOf('hk')).every(f => f.key !== 'postcode') && A.deliveryFieldsOf(A.addressFormatOf('ae')).every(f => f.key !== 'postcode'))
  t('AE: the emirate is a required list', (() => { const r = A.deliveryFieldsOf(A.addressFormatOf('ae')).find(f => f.key === 'region'); return r && r.required && Array.isArray(r.options) && r.options.length === 7 })())
  t('JP: the prefecture is a required list', (() => { const r = A.deliveryFieldsOf(A.addressFormatOf('jp')).find(f => f.key === 'region'); return r && r.required && r.options.length === 47 })())
  t('parse: GB without a postcode is not complete; HK without one is', !A.parseDeliveryAddress({ street: 'x', town: 'y' }, A.addressFormatOf('gb')).complete && A.parseDeliveryAddress({ street: 'x', town: 'y' }, A.addressFormatOf('hk')).complete)
  t('parse: AE without its emirate is not complete; with it, it is', !A.parseDeliveryAddress({ street: 'x', town: 'Dubai' }, A.addressFormatOf('ae')).complete && A.parseDeliveryAddress({ street: 'x', town: 'Dubai', region: A.deliveryFieldsOf(A.addressFormatOf('ae')).find(f => f.key === 'region').options[0].code }, A.addressFormatOf('ae')).complete)
  t('one-liner for emails in the truck’s format (GB unchanged)', A.deliveryOneLineFor(gb, 'gb') === '12 High Street, Flat 2, Newmarket, CB8 8PD' && A.deliveryOneLineFor({ street: '1 Main St', town: 'Austin', region: 'TX', postcode: '78701' }, 'us').includes('TX 78701'), [A.deliveryOneLineFor(gb, 'gb'), A.deliveryOneLineFor({ street: '1 Main St', town: 'Austin', region: 'TX', postcode: '78701' }, 'us')])
  t('the geocode query follows templates.geocode and ends with the country name', A.addressGeocodeQuery({ street: 'Unter den Linden 1', town: 'Berlin', postcode: '10117' }, A.addressFormatOf('de'), 'Germany') === 'Unter den Linden 1, 10117 Berlin, Germany', A.addressGeocodeQuery({ street: 'Unter den Linden 1', town: 'Berlin', postcode: '10117' }, A.addressFormatOf('de'), 'Germany'))

  // ── D ──
  head('D · precision')
  const pc = gResult(40.75, -73.99, ['postal_code'], 'APPROXIMATE')
  t('postcode check: a postal_code result passes (APPROXIMATE is normal for one)', G.googlePrecise(pc, 'postcode'))
  t('postcode check: a partial match fails', !G.googlePrecise({ ...pc, partial_match: true }, 'postcode'))
  t('postcode check: a locality fails', !G.googlePrecise(gResult(1, 1, ['locality', 'political'], 'APPROXIMATE'), 'postcode'))
  t('address check: street_address ROOFTOP passes; premise and subpremise pass', G.googlePrecise(gResult(1, 1, ['street_address']), 'address') && G.googlePrecise(gResult(1, 1, ['premise']), 'address') && G.googlePrecise(gResult(1, 1, ['subpremise'], 'RANGE_INTERPOLATED'), 'address'))
  t('address check: a route GEOMETRIC_CENTER passes (a street without a number)', G.googlePrecise(gResult(1, 1, ['route'], 'GEOMETRIC_CENTER'), 'address'))
  t('address check: APPROXIMATE fails, even typed street_address', !G.googlePrecise(gResult(1, 1, ['street_address'], 'APPROXIMATE'), 'address'))
  t('address check: a postal code or a town fails', !G.googlePrecise(pc, 'address') && !G.googlePrecise(gResult(1, 1, ['locality', 'political'], 'APPROXIMATE'), 'address'))
  t('origin: a postal code, a venue, a park pass; a town fails', G.googlePrecise(pc, 'origin') && G.googlePrecise(gResult(1, 1, ['establishment', 'point_of_interest']), 'origin') && G.googlePrecise(gResult(1, 1, ['park'], 'GEOMETRIC_CENTER'), 'origin') && !G.googlePrecise(gResult(1, 1, ['locality', 'political'], 'APPROXIMATE'), 'origin'))
  t('no coordinates → never precise', !G.googlePrecise({ types: ['street_address'], geometry: { location_type: 'ROOFTOP' } }, 'address') && !G.googlePrecise(null, 'postcode'))

  // ── E ──
  head('E · the Google path (recorded answers)')
  const calls = []
  let script = () => json(200, { status: 'ZERO_RESULTS', results: [] })
  G.__setDeliveryGeoFetch(async (url, init) => { calls.push(String(url)); return script(String(url), init) })
  G.__setGoogleKey('TEST-KEY-123')
  const usCtx = { format: A.addressFormatOf('us'), countryName: 'United States' }
  const deCtx = { format: A.addressFormatOf('de'), countryName: 'Germany' }
  const hkCtx = { format: A.addressFormatOf('hk'), countryName: 'Hong Kong' }
  script = () => json(200, { status: 'OK', results: [gResult(40.7484, -73.9967, ['postal_code'], 'APPROXIMATE')] })
  let r = await G.pointForPostcode('US', '10118', usCtx)
  const u = new URL(calls.at(-1))
  t('US ZIP: found; only the point and the customer’s own postcode kept (no Google text)', r.kind === 'found' && r.point.lat === 40.7484 && r.point.town === null && r.point.postcode === '10118' && !JSON.stringify(r).includes('GOOGLE TEXT'), r)
  t('the request: geocode/json, components=country:US, the format’s query, the key — server-side only', u.origin + u.pathname === 'https://maps.googleapis.com/maps/api/geocode/json' && u.searchParams.get('components') === 'country:US' && u.searchParams.get('address') === '10118, United States' && u.searchParams.get('key') === 'TEST-KEY-123', calls.at(-1))
  t('the key is read on the server only (geo.ts is never imported by a client file)', !/GOOGLE_MAPS_API_KEY/.test(read('app/(app)/trucks/[slug]/order/page.tsx') + read('components/dashboard/AddOrderPanel.tsx') + read('components/manage/DeliverySettingsCard.tsx')) && !/NEXT_PUBLIC_GOOGLE/.test(read('lib/delivery/geo.ts')))
  script = () => json(200, { status: 'ZERO_RESULTS', results: [] })
  r = await G.pointForPostcode('US', '00000', usCtx)
  t('ZERO_RESULTS → not found', r.kind === 'not_found', r)
  script = () => json(200, { status: 'REQUEST_DENIED', error_message: 'API key invalid', results: [] })
  const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.join(' '))
  r = await G.pointForPostcode('US', '10001', usCtx)
  console.error = ce
  t('REQUEST_DENIED → unavailable, the status logged, never the key', r.kind === 'unavailable' && errs.some(e => /REQUEST_DENIED/.test(e)) && !errs.some(e => e.includes('TEST-KEY-123')), errs)
  script = () => json(500, {})
  r = await G.pointForPostcode('US', '10002', usCtx)
  t('HTTP 500 → unavailable', r.kind === 'unavailable')
  script = (url, init) => new Promise((resolve, reject) => { init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))) })
  const t0 = Date.now()
  r = await G.pointForPostcode('US', '10003', usCtx)
  const took = Date.now() - t0
  t(`no answer → unavailable after the 4 s timeout (${took} ms)`, r.kind === 'unavailable' && took >= 3900 && took < 6000, took)
  script = () => json(200, { status: 'OK', results: [gResult(52.51, 13.38, ['locality', 'political'], 'APPROXIMATE')] })
  r = await G.pointForAddress('DE', { street: 'Irgendwo 1', town: 'Berlin', postcode: '10117' }, deCtx)
  t('a full address that only finds a town → not found', r.kind === 'not_found', r)
  // inside / outside by address; the origin is the event's own address
  const EVENT = { postcode: '10178', venue_name: 'Alexanderplatz', town: 'Berlin', region: null, suburb: null, latitude: 1, longitude: 2 }
  calls.length = 0
  script = url => {
    const q = new URL(url).searchParams.get('address')
    if (/Alexanderplatz/.test(q)) return json(200, { status: 'OK', results: [gResult(52.5219, 13.4132, ['establishment', 'point_of_interest'])] })
    if (/Unter den Linden 1/.test(q)) return json(200, { status: 'OK', results: [gResult(52.5170, 13.3989, ['street_address'])] })   // ~1.1 km
    if (/Potsdamer Str/.test(q)) return json(200, { status: 'OK', results: [gResult(52.3906, 13.0645, ['street_address'])] })        // Potsdam, ~27 km
    return json(200, { status: 'ZERO_RESULTS', results: [] })
  }
  const inside = await G.checkDeliveryArea({ country: 'DE', ctx: deCtx, event: EVENT, radiusM: 3000, by: 'address', customer: { street: 'Unter den Linden 1', town: 'Berlin', postcode: '10117' } })
  t(`DE by address: inside at ${inside.distanceM} m of 3000, provider google`, inside.result === 'inside' && inside.distanceM > 800 && inside.distanceM < 1500 && inside.provider === 'google', inside)
  t('the origin query is the event’s own address (venue, postal code, town) — never its lat/lng', calls.some(c => { const q = new URL(c).searchParams.get('address'); return /Alexanderplatz/.test(q) && /10178/.test(q) && /Berlin/.test(q) && !/52\.|13\./.test(q) }), calls.map(c => new URL(c).searchParams.get('address')))
  const outside = await G.checkDeliveryArea({ country: 'DE', ctx: deCtx, event: EVENT, radiusM: 3000, by: 'address', customer: { street: 'Potsdamer Str 5', town: 'Potsdam', postcode: '14467' } })
  t(`DE by address: outside at ${outside.distanceM} m`, outside.result === 'outside' && outside.distanceM > 20000, outside)
  const nf = await G.checkDeliveryArea({ country: 'DE', ctx: deCtx, event: EVENT, radiusM: 3000, by: 'address', customer: { street: 'Nirgendwo 9', town: 'Berlin', postcode: '10117' } })
  t('DE by address: not found', nf.result === 'not_found', nf)
  script = url => /Hong Kong/.test(new URL(url).searchParams.get('address')) ? json(200, { status: 'OK', results: [gResult(22.28, 114.158, ['premise'])] }) : json(200, { status: 'ZERO_RESULTS', results: [] })
  const hkr = await G.checkDeliveryArea({ country: 'HK', ctx: hkCtx, event: { venue_name: 'Statue Square', town: 'Central' }, radiusM: 2000, by: 'address', customer: { street: '1 Queen’s Road Central', town: 'Central' } })
  t('HK: by address, no postcode at all; inside', hkr.result === 'inside', hkr)
  const evNo = G.eventHasPlace('DE', { postcode: '', venue_name: '', town: '' }) === false && G.eventHasPlace('DE', { town: 'Berlin' }) && G.eventHasPlace('GB', { town: 'Newmarket' }) === false
  t('an event needs a place: elsewhere a postal code, venue or town; GB its postcode', evNo)

  // ── F ──
  head('F · no key: every Google country is delivery-off; GB unaffected')
  G.__setGoogleKey(null)
  calls.length = 0
  t('lookupReady: GB yes; US, IE, DE, HK, GG no', G.lookupReady('GB') && ['US', 'IE', 'DE', 'HK', 'GG'].every(c => !G.lookupReady(c)))
  const noKey = await G.checkDeliveryArea({ country: 'DE', ctx: deCtx, event: EVENT, radiusM: 3000, by: 'address', customer: { street: 'Unter den Linden 1', town: 'Berlin', postcode: '10117' } })
  t('no key: a DE check is unavailable and NO request is made', noKey.result === 'unavailable' && calls.length === 0, { noKey, calls })
  script = url => /CB88PD/.test(url) ? json(200, { result: { latitude: 52.2445, longitude: 0.4074, postcode: 'CB8 8PD', post_town: 'Newmarket' } }) : /CB80AA/.test(url) ? json(200, { result: { latitude: 52.2441, longitude: 0.4060, postcode: 'CB8 0AA', post_town: 'Newmarket' } }) : json(404, {})
  const gbr = await G.checkDeliveryArea({ country: 'GB', ctx: { format: A.addressFormatOf('gb'), countryName: 'United Kingdom' }, event: { postcode: 'CB8 8PD' }, radiusM: 4828, by: 'address', customer: { postcode: 'CB8 0AA', street: 'x', town: 'y' } })
  t('no key: GB still checks by postcode on postcodes.io — inside, provider postcodes_io', gbr.result === 'inside' && gbr.provider === 'postcodes_io' && calls.every(c => c.startsWith('https://api.postcodes.io/')), { gbr, calls })
  const server = read('lib/delivery/server.ts')
  t('the gate: countryAvailable = delivery_available AND the lookup ready; truckBlock "country" otherwise', /const countryAvailable = countryOffers && ready/.test(server) && /!countryAvailable \? 'country'/.test(server) && /countryOffers = cs\?\.deliveryAvailable === true/.test(server))
  // delivery-4: re-pinned — the one exception is the test truck off production (lib/delivery/test-pay-at-truck.ts).
  t('online still needs card payments (onlineBlock "card"; delivery-4 test bypass only)', /onlineBlock = truckBlock \?\? \(!cardReady && !payAtTruck \? 'card' : null\)/.test(server) && /const payAtTruck = !cardReady && deliveryPayAtTruckForTesting\(truck\.id\)/.test(server))
  t('Manage: the delivery status carries lookupReady; the card says "isn’t available in your country yet"', /lookupReady/.test(read('app/api/manage/route.ts')) && /settings\.notInCountryYet/.test(read('components/manage/DeliverySettingsCard.tsx')))
  const en = JSON.parse(read('messages/en-GB.json'))
  t('en-GB: "Delivery isn’t available in your country yet."', en.delivery.settings.notInCountryYet === 'Delivery isn’t available in your country yet.')

  // ── G ──
  head('G · the cache obeys Google’s 30 days')
  G.__setGoogleKey('TEST-KEY-123')
  let n = 0
  script = () => { n++; return json(200, { status: 'OK', results: [gResult(40.7, -74, ['postal_code'], 'APPROXIMATE')] }) }
  await G.pointForPostcode('US', '10005', usCtx); await G.pointForPostcode('US', '10005', usCtx)
  t('a second look-up of the same ZIP is served from memory', n === 1, n)
  t(`the Google TTL (${G.GOOGLE_TTL_MS / 3600000} h) is within Google’s 30 days`, G.GOOGLE_TTL_MS <= G.GOOGLE_MAX_CACHE_MS && G.GOOGLE_MAX_CACHE_MS === 30 * 86400000)
  const ents = G.__cacheEntries()
  t('cached: only {lat, lng, town: null, postcode: the customer’s own}; no place text', ents.length > 0 && ents.every(e => e.value.kind !== 'found' || (Object.keys(e.value.point).sort().join() === 'lat,lng,postcode,town' && (e.key.startsWith('GB:') || e.value.point.town === null))) && !JSON.stringify(ents).includes('GOOGLE TEXT') && !JSON.stringify(ents).includes('ChIJ'), ents.slice(0, 3))
  G.__ageCache(G.GOOGLE_TTL_MS)
  await G.pointForPostcode('US', '10005', usCtx)
  t('past the TTL the point is fetched again (never kept longer)', n === 2, n)
  script = () => json(500, {})
  await G.pointForPostcode('US', '10006', usCtx)
  t('"unavailable" is never cached', !G.__cacheEntries().some(e => e.key.includes('10006')))
  t('a module that would keep Google points past 30 days refuses to load', /if \(GOOGLE_TTL_MS > GOOGLE_MAX_CACHE_MS\) throw/.test(read('lib/delivery/geo.ts')))
  G.__setDeliveryGeoFetch(null); G.__setGoogleKey(undefined)

  // ── H ──
  head('H · retention')
  t('Google-sourced: every country but GB', !RT.googleSourcedCountry('GB') && !RT.googleSourcedCountry('gb') && RT.googleSourcedCountry('US') && RT.googleSourcedCountry('IE') && !RT.googleSourcedCountry(null) && !RT.googleSourcedCountry(''))
  t('30 days; GB keeps the 12-month rule', RT.GOOGLE_POINT_RETENTION_DAYS === 30 && RT.RETENTION_MONTHS === 12)
  t('the patch clears lat, lng AND distance; nothing to clear → null', JSON.stringify(RT.googlePointPatch({ delivery_lat: 1, delivery_lng: 2, delivery_distance_m: 300 })) === '{"delivery_lat":null,"delivery_lng":null,"delivery_distance_m":null}' && RT.googlePointPatch({ delivery_lat: null, delivery_lng: null, delivery_distance_m: null }) === null && RT.googlePointPatch({ delivery_distance_m: 5 }) !== null)
  const ret = read('lib/order-retention.ts')
  t('the job: delivery orders older than 30 days, GB left out by the providers list, drafts by their truck’s country', /googlePointPass\(supabase, 'orders'/.test(ret) && /googlePointPass\(supabase, 'order_drafts'/.test(ret) && /\.not\('country', 'in', gbList\)/.test(ret) && /POSTCODES_IO_COUNTRIES/.test(ret) && /eq\('order_type', 'delivery'\)/.test(ret))

  // ── I ──
  head('I · wiring and legal text')
  const sub = read('app/api/orders/submit/route.ts')
  t('the server re-checks the FULL address for every non-postcode format', /const byAddress = gate\.check !== 'postcode'/.test(sub) && /checkDeliveryArea\(/.test(sub) && /delivery_outside_address/.test(sub))
  const page = read('app/(app)/trucks/[slug]/order/page.tsx')
  t('order page: the sheet asks the address for an address format, the postal label otherwise; the region field', /yourPostal\./.test(page) && /sheetByAddress/.test(page) && /data-delivery-region|delivRegion/.test(page))
  const panel = read('components/dashboard/AddOrderPanel.tsx')
  t('phone panel: format words, region, address-first for address formats, the server’s deliveryArea answer shown', /dPostalLabel/.test(panel) && /dRegionField/.test(panel) && /dCheckMode === 'address' && dAddressFields/.test(panel) && /data\?\.deliveryArea/.test(panel))
  t('cards, tickets, the confirmation and emails use the format’s lines', /deliveryAddressLines/.test(read('components/dashboard/OrderCard.tsx')) && /deliveryAddressLines|delivery_display/.test(read('lib/printing/mapOrderToTicket.ts')) && /deliveryOneLineFor/.test(read('app/api/dashboard/action/route.ts')) && /deliveryOneLineFor/.test(read('lib/payments/promote-draft.ts')) && /deliveryAddressLines/.test(read('app/api/orders/[id]/route.ts')))
  const pp = read('content/legal/privacy-policy.md'), tc = read('content/legal/terms-and-conditions.md'), lg = read('lib/legal.ts')
  t('privacy: the "Delivery addresses" paragraph (postcodes.io in the UK, Google elsewhere)', pp.includes('**Delivery addresses.** To check whether a truck delivers to you, we send the postcode or address you enter — and nothing else about you — to a lookup service: postcodes.io in the UK, Google elsewhere. We use the location it returns only to work out whether you are in the truck\'s delivery area.') && !/Delivery postcodes\./.test(pp))
  t('privacy: the Google (Geocoding) row, United States; the postcodes.io row kept', pp.includes('| Google (Geocoding) | Finding the location of a delivery postcode or address, outside the UK (the postcode or address only) | United States |') && pp.includes('| postcodes.io (Ideal Postcodes) |'))
  t('privacy: Google-derived locations deleted within 30 days', /\*\*Delivery locations found through Google\*\*[^\n]*deleted within 30 days/.test(pp))
  t('terms: the Google Maps notice with both links, in §8', (() => { const s8 = tc.slice(tc.indexOf('## 8.'), tc.indexOf('## 9.')); return s8.includes('HatchGrab uses Google Maps features and content to check delivery addresses outside the UK. Their use is subject to the [Google Maps Terms of Service](https://maps.google.com/help/terms_maps/) and [Google\'s Privacy Policy](https://policies.google.com/privacy).') })())
  // ⚠️ RE-PINNED (privacy-country, 23 December 2026, docs/privacy-country-report.md): the Privacy Policy's date moved on to
  // 23 December 2026 (scripts/_named-privacy-country.cjs); the Terms date stayed delivery-2's.
  // ⚠️ RE-PINNED (terms-version, 23 December 2026, docs/terms-version-report.md): TERMS_VERSION moved on to '2026-12-23'
  // (scripts/_named-terms-version.cjs).
  // ⚠️ RE-PINNED (reviews-1, 25 December 2026, docs/reviews-1-report.md): both moved on again (25 December 2026, '2026-12-25'); the newest
  // dates now come forwarded through the chain (scripts/_named-reviews-1.cjs) instead of being typed here.
  const ppDate = require('./_named-privacy-country.cjs').LANDED ? require('./_named-privacy-country.cjs').PRIVACY_DATE[1] : '16 December 2026'
  const tvNow = require('./_named-terms-version.cjs').LANDED ? require('./_named-terms-version.cjs').TERMS_VERSION[1] : '2026-12-16'
  t(`dates: the Privacy Policy ${ppDate}, the Terms 16 December 2026, mirrored by PRIVACY_UPDATED, TERMS_UPDATED and TERMS_VERSION ${tvNow}`, pp.includes(`**Last updated:** ${ppDate}\n`) && /\*\*Last updated:\*\* 16 December 2026\n/.test(tc) && lg.includes(`PRIVACY_UPDATED = '${ppDate}'`) && /TERMS_UPDATED = '16 December 2026'/.test(lg) && lg.includes(`TERMS_VERSION = '${tvNow}'`))
  {
    const D2 = require('./_named-delivery-2.cjs')
    t('the named undo gives the 15 December policy, terms and lib/legal.ts back', D2.asBefore('content/legal/privacy-policy.md', pp).includes('**Delivery postcodes.**') && D2.asBefore('content/legal/terms-and-conditions.md', tc).includes('**Last updated:** 19 November 2026') && /TERMS_VERSION = '2026-12-15'/.test(D2.asBefore('lib/legal.ts', lg)))
  }
  const eko = JSON.parse(read('docs/i18n/english-only-keys.json'))
  t('the "delivery-1" English-only group is gone', !eko['delivery-1'])

  console.log(`\n${fail ? '🔴' : '✅'} delivery-2: ${pass}/${pass + fail}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
