#!/usr/bin/env node
// scripts/delivery-3.cjs — delivery-3 (16 December 2026, docs/delivery-3-report.md): PURE. No network, no database.
//
//   A · ONE GATE FOR ADVERTISING — CountrySettings.deliveryOffered (lib/country-settings.ts mapCountryRow) = delivery_available AND
//       lib/delivery/geo.ts lookupReady, the check deliveryGate makes. No key: GB only (US, DE, HK off); with a key: all four; never
//       without delivery_available. The 'delivery' FAQ (lib/faq/live-values.ts shownIn) follows it; /features + Billing's plan table
//       and the plans PDF read it (static); Manage › Settings still reads deliveryAvailable (its "not available yet" message).
//   B · HONG KONG "DISTRICT" — the delivery form's locality is 'district' for hk only (AddressFormat.delivery.localityLabel); every
//       other format keeps its field label; Manage's address words are untouched (the hk field label is still 'area').
//   C · THE WORDS — delivery.townLabel.district and featuresPage.detail.delivery in en-GB and every base language (with a
//       back-translation), en-GB exact.
//   D · TIDY — lib/deal-utils.ts gone, nothing imports it; the order page's unused getSlotOptions gone.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const kit = require('./_render-kit.cjs')({ cacheTag: 'delivery-3' })
const { REPO } = kit

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 1500) : JSON.stringify(detail).slice(0, 1500)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

;(async () => {
  // One bundle, so country-settings and the test seam share ONE geo module (the key seam).
  const L = await kit.bundle('d3-gate', [
    "export { mapCountryRow } from '@/lib/country-settings'",
    "export { lookupReady, __setGoogleKey } from '@/lib/delivery/geo'",
    "export { shownIn, SHOW_IN_DELIVERY } from '@/lib/faq/live-values'",
    "export { deliveryFieldsOf } from '@/lib/delivery/address'",
    "export { addressFormatOf, ADDRESS_FORMATS, fieldOf } from '@/lib/address-formats'",
  ].join('\n'))

  // ── A ──
  head('A · deliveryOffered = delivery_available AND the lookup ready (the deliveryGate check)')
  const base = require('./fixtures/ie-row-2026-10-23.json').row
  const rowFor = (cc, on) => ({ ...base, country_code: cc, delivery_available: on, distance_unit: cc === 'GB' || cc === 'US' ? 'miles' : 'km' })
  const offered = (cc, on = true) => L.mapCountryRow(rowFor(cc, on)).deliveryOffered
  L.__setGoogleKey(null)
  t('no key: GB offers delivery', offered('GB') === true)
  t('no key: US, DE and HK do not (delivery_available on, no lookup)', ['US', 'DE', 'HK'].every(c => offered(c) === false), ['US', 'DE', 'HK'].map(c => [c, offered(c)]))
  t('no key: deliveryAvailable itself is unchanged (true for all four — Manage says "not available in your country yet")', ['GB', 'US', 'DE', 'HK'].every(c => L.mapCountryRow(rowFor(c, true)).deliveryAvailable === true))
  L.__setGoogleKey('test-key')
  t('with a key: GB, US, DE and HK all offer delivery', ['GB', 'US', 'DE', 'HK'].every(c => offered(c) === true))
  t('with a key: never without delivery_available', ['GB', 'US', 'DE', 'HK'].every(c => offered(c, false) === false))
  L.__setGoogleKey(null)
  const faq = (cc) => L.shownIn(L.SHOW_IN_DELIVERY, { settings: L.mapCountryRow(rowFor(cc, true)), apps: false }, { catalog: null })
  t("the 'delivery' FAQ: GB shown, US / DE / HK hidden with no key", faq('GB') === true && ['US', 'DE', 'HK'].every(c => faq(c) === false))
  L.__setGoogleKey('test-key')
  t("the 'delivery' FAQ: shown in all four with a key", ['GB', 'US', 'DE', 'HK'].every(c => faq(c) === true))
  L.__setGoogleKey(null)
  const pt = read('components/pricing/PlanTable.tsx'), ft = read('components/public/landing/FeaturesPlanTable.tsx'), pdf = read('lib/plans-pdf.ts')
  t('/features and Billing (PlanTable), the new-look table and the plans PDF read deliveryOffered, never deliveryAvailable',
    /delivery: settings\.deliveryOffered === true/.test(pt) && /delivery: settings\.deliveryOffered === true/.test(ft) && /delivery: s\.deliveryOffered === true/.test(pdf)
    && ![pt, ft, pdf].some(s => /deliveryAvailable/.test(s)))
  const cs = read('lib/country-settings.ts')
  t('mapCountryRow: deliveryOffered from delivery_available AND lookupReady (geo.ts, the gate\'s own function)', /deliveryOffered: r\.delivery_available === true && lookupReady\(c\)/.test(cs) && /import \{ lookupReady \} from '@\/lib\/delivery\/geo'/.test(cs))
  t("Manage › Settings keeps deliveryAvailable (it shows the card, which says \"not available in your country yet\")", /const deliveryShown = deliveryCountry\.deliveryAvailable === true/.test(read('app/(app)/manage/[token]/page.tsx')))

  // ── B ──
  head('B · Hong Kong: "District" on the delivery form only')
  const loc = k => L.deliveryFieldsOf(L.addressFormatOf(k)).find(f => f.key === 'locality').label
  t("hk: the delivery locality label is 'district'", loc('hk') === 'district', loc('hk'))
  t("hk: the format's own locality field is still 'area' (Manage's address words unchanged)", L.fieldOf(L.addressFormatOf('hk'), 'locality').label === 'area')
  const all = Object.values(L.ADDRESS_FORMATS)
  const others = all.filter(f => f.key !== 'hk').filter(f => loc(f.key) !== L.fieldOf(f, 'locality').label).map(f => f.key)
  t(`every other format (${all.length - 1}) keeps its field label on the delivery form (SG and AE still 'area')`, others.length === 0 && loc('sg') === 'area' && loc('ae') === 'area', others)
  t('only hk sets delivery.localityLabel', all.filter(f => f.delivery.localityLabel).map(f => f.key).join(',') === 'hk')

  // ── C ──
  head('C · the two new keys in every base language')
  const en = JSON.parse(read('messages/en-GB.json'))
  t('en-GB: delivery.townLabel.district = "District"', en.delivery.townLabel.district === 'District')
  t('en-GB: featuresPage.detail.delivery', en.featuresPage.detail.delivery === 'Deliver to customers nearby. You choose the distance, the delivery charge and the minimum order.')
  const bases = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.slice(0, -5))
    .filter(l => !l.startsWith('en-') && fs.existsSync(path.join(REPO, 'docs/i18n/back', `${l}.json`)) && JSON.parse(read(`messages/${l}.json`)).delivery?.townLabel?.area !== undefined)
  const missing = bases.filter(l => { const m = JSON.parse(read(`messages/${l}.json`)); return !m.delivery.townLabel.district || !m.featuresPage?.detail?.delivery })
  const noBack = bases.filter(l => { const b = JSON.parse(read(`docs/i18n/back/${l}.json`)); return !b['delivery.townLabel.district'] || !b['featuresPage.detail.delivery'] })
  t(`${bases.length} base languages carry both keys`, bases.length === 59 && missing.length === 0, missing)
  t('…each with its back-translation', noBack.length === 0, noBack)
  t('zh-HK: 地區 (not 鄉村或市鎮)', JSON.parse(read('messages/zh-HK.json')).delivery.townLabel.district === '地區')
  // GovHK's forms: 地區 District, 區域 Region (Hong Kong Island, Kowloon, the New Territories). zh-HK's region label was 地區 too, so the
  // HK form would have shown two fields called 地區; it is 區域 now (only the hk format has a region labelled 'region').
  const zh = JSON.parse(read('messages/zh-HK.json'))
  t('zh-HK: the region field reads 區域, so District (地區) and Region never share a label', zh.address.label.region === '區域' && zh.address.label.region !== zh.delivery.townLabel.district)
  t("only the hk format labels a region 'region' (the zh-HK change reaches no other country)", Object.values(L.ADDRESS_FORMATS).filter(f => L.fieldOf(f, 'region')?.label === 'region').map(f => f.key).join(',') === 'hk')
  const nsGb = JSON.parse(read('messages/ns/en-GB/delivery.json'))
  t('the split namespace carries it (split-messages)', nsGb.townLabel?.district === 'District' || nsGb.delivery?.townLabel?.district === 'District')

  // ── D ──
  head('D · tidy: the dead deals code is gone')
  t('lib/deal-utils.ts deleted', !fs.existsSync(path.join(REPO, 'lib/deal-utils.ts')))
  const importers = require('child_process').execSync("grep -rlnE \"from ['\\\"]@/lib/deal-utils['\\\"]|require\\\\(['\\\"][^'\\\"]*deal-utils\" app components lib scripts || true", { cwd: REPO, encoding: 'utf8' }).trim()
  t('nothing imports it', importers === '', importers)
  const op = read('app/(app)/trucks/[slug]/order/page.tsx')
  t("the order page: no getSlotOptions; the deal's original price from lib/order-calculations.ts", !/getSlotOptions/.test(op) && /return calculateDealOriginalPrice\(deal\.slots, menuItems\)/.test(op))

  console.log(`\n${fail ? '🔴' : '✅'} delivery-3: ${pass}/${pass + fail}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
