#!/usr/bin/env node
// scripts/country-detection.cjs — country-detection (23 December 2026, docs/country-detection-report.md): the device time zone as a second
// opinion — the zone map (lib/timezone-country.ts), the location strip's rule a–e (its ES5 inline script, run as the parser runs it, and
// checked against the TypeScript rule), the signup guess (lib/signup-countries.ts), the recorded signals (lib/country-signals.ts), the
// banner-shown log line, and the wiring (proxy session cookie, the callers, create_truck, /api/demo, the sweep, Admin › Demos, 20261182).
// No network, no database: pure functions, a vm page, a fake client, and the source.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
require('./_harness-tmp.cjs')
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const kit = require('./_render-kit.cjs')({ cacheTag: 'country-detection' })
const REPO = kit.REPO
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

let pass = 0, fail = 0
const t = (label, ok, detail) => { if (ok) { pass++; console.log('  ✓ ' + label) } else { fail++; console.log('  🔴 ' + label + (detail !== undefined ? `\n      ${typeof detail === 'string' ? detail.slice(0, 900) : JSON.stringify(detail).slice(0, 900)}` : '')) } }
const head = s => console.log(`\n── ${s} ${'─'.repeat(Math.max(0, 100 - s.length))}`)
globalThis.fetch = async () => { throw new Error('no network in this harness') }

// The switched-on countries the checks use — their real country_settings.timezones (23 Dec 2026), plus two made-up rows sharing a zone.
const ROWS = [
  { countryCode: 'GB', timezones: ['Europe/London'] }, { countryCode: 'FR', timezones: ['Europe/Paris'] },
  { countryCode: 'NC', timezones: ['Pacific/Noumea'] }, { countryCode: 'PF', timezones: ['Pacific/Tahiti', 'Pacific/Marquesas', 'Pacific/Gambier'] },
  { countryCode: 'RE', timezones: ['Indian/Reunion'] }, { countryCode: 'GP', timezones: ['America/Guadeloupe'] },
  { countryCode: 'IE', timezones: ['Europe/Dublin'] }, { countryCode: 'DE', timezones: ['Europe/Berlin'] }, { countryCode: 'IN', timezones: ['Asia/Kolkata'] },
  { countryCode: 'US', timezones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'] },
  { countryCode: 'AU', timezones: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Perth', 'Australia/Hobart'] },
  { countryCode: 'AE', timezones: ['Asia/Dubai'] }, { countryCode: 'OM', timezones: ['Asia/Dubai', 'Asia/Muscat'] },   // made up: Asia/Dubai shared
  { countryCode: 'ZZ', enabled: false, timezones: ['Asia/Tokyo'] },                                                   // switched off
]
const JAN = new Date('2027-01-15T12:00:00Z'), JUL = new Date('2027-07-15T12:00:00Z')

;(async () => {
  const Z = await kit.bundle('cd-tz', "export * from '@/lib/timezone-country'\nexport { locationBannerLogLine } from '@/lib/location-banner-log'")

  head('1 · the zone map — from country_settings.timezones of the switched-on countries, one-country zones only')
  const map = Z.uniqueZoneMap(ROWS)
  t('Pacific/Noumea → NC, Pacific/Tahiti → PF, Europe/Paris → FR, Asia/Kolkata → IN', map['Pacific/Noumea'] === 'NC' && map['Pacific/Tahiti'] === 'PF' && map['Europe/Paris'] === 'FR' && map['Asia/Kolkata'] === 'IN')
  t('a zone two switched-on countries list is ignored (Asia/Dubai); a switched-off country gives nothing (Asia/Tokyo)', !('Asia/Dubai' in map) && map['Asia/Muscat'] === 'OM' && !('Asia/Tokyo' in map))
  t('no hand-kept list: the module has no zone name in it', !/['"](Europe|Pacific|America|Asia|Africa|Australia|Indian|Atlantic)\/[A-Z]/.test(read('lib/timezone-country.ts').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')))

  head('2 · "pointing elsewhere" needs 3 hours from EVERY zone of the country')
  t('offsets: Noumea +11:00, London 0 / +1, Paris +1 / +2, New York −5 / −4', Z.zoneOffsetMinutes('Pacific/Noumea', JAN) === 660 && Z.zoneOffsetMinutes('Europe/London', JAN) === 0 && Z.zoneOffsetMinutes('Europe/London', JUL) === 60
    && Z.zoneOffsetMinutes('Europe/Paris', JUL) === 120 && Z.zoneOffsetMinutes('America/New_York', JAN) === -300 && Z.zoneOffsetMinutes('America/New_York', JUL) === -240)
  t('Europe/Paris vs the UK: 1 hour — not far (winter and summer)', !Z.isFarFrom('Europe/Paris', ['Europe/London'], JAN) && !Z.isFarFrom('Europe/Paris', ['Europe/London'], JUL))
  t('Pacific/Noumea vs France: 10 / 9 hours — far', Z.isFarFrom('Pacific/Noumea', ['Europe/Paris'], JAN) && Z.isFarFrom('Pacific/Noumea', ['Europe/Paris'], JUL))
  t('Indian/Reunion vs France: 3 / 2 hours — far in winter only (3 hours or more)', Z.isFarFrom('Indian/Reunion', ['Europe/Paris'], JAN) && !Z.isFarFrom('Indian/Reunion', ['Europe/Paris'], JUL))
  t('a country with several zones: Pacific/Honolulu vs the US — 1 hour from Anchorage, not far', !Z.isFarFrom('Pacific/Honolulu', ROWS.find(r => r.countryCode === 'US').timezones, JAN))
  t('an unknown zone, or a country with no zone, is never far', !Z.isFarFrom('Mars/Olympus', ['Europe/Paris'], JAN) && !Z.isFarFrom('Pacific/Noumea', [], JAN))

  head('3 · the zone\'s one country — aliases by the runtime\'s canonical names, no alias list')
  t('direct: Pacific/Noumea → NC; unlisted America/Detroit → none; shared Asia/Dubai → none; not a zone → none',
    Z.timezoneCountryOf('Pacific/Noumea', map) === 'NC' && Z.timezoneCountryOf('America/Detroit', map) === null && Z.timezoneCountryOf('Asia/Dubai', map) === null && Z.timezoneCountryOf('nonsense', map) === null && Z.timezoneCountryOf('', map) === null)
  t('an older alias the browser may report (Asia/Calcutta) → IN, through the canonical name', Z.timezoneCountryOf('Asia/Calcutta', map) === 'IN')
  t('timezoneSuggestion: Noumea against FR → NC; Paris against GB → none; Noumea against NC → none; Tahiti against FR → PF',
    Z.timezoneSuggestion({ zone: 'Pacific/Noumea', against: 'FR', rows: ROWS, at: JAN }) === 'NC' && Z.timezoneSuggestion({ zone: 'Europe/Paris', against: 'GB', rows: ROWS, at: JAN }) === null
    && Z.timezoneSuggestion({ zone: 'Pacific/Noumea', against: 'NC', rows: ROWS, at: JAN }) === null && Z.timezoneSuggestion({ zone: 'Pacific/Tahiti', against: 'FR', rows: ROWS, at: JUL }) === 'PF')
  t('cleaning: zone names, codes, Accept-Language first entry', Z.cleanZone('Pacific/Noumea') === 'Pacific/Noumea' && Z.cleanZone('a b') === null && Z.cleanZone('x'.repeat(65)) === null && Z.cleanZone(5) === null
    && Z.cleanCountry(' nc ') === 'NC' && Z.cleanCountry('NCL') === null && Z.firstAcceptLanguage('fr-NC,fr;q=0.9,en;q=0.8') === 'fr-NC' && Z.firstAcceptLanguage('') === null && Z.firstAcceptLanguage('<script>') === null)

  head('4 · the location strip — rule a–e, its ES5 script run as the parser runs it')
  const LB = await kit.bundle('cd-locbar', "export { LOCATION_BANNER_SCRIPT, locationBannerAttrs } from '@/components/public/landing/LocationBanner'", {
    stubs: { '@/lib/i18n/catalog/locationBanner': 'export {}', './location-banner.module.css': 'export default {}' },
  })
  const withPage = ROWS.filter(r => r.enabled !== false && ['GB', 'FR', 'NC', 'PF', 'RE', 'GP', 'IE', 'DE', 'IN', 'US', 'AU', 'AE'].includes(r.countryCode))
  const NAMES = { GB: 'United Kingdom', FR: 'France', NC: 'New Caledonia', PF: 'French Polynesia', RE: 'Réunion', GP: 'Guadeloupe', IE: 'Ireland', DE: 'Germany', IN: 'India', US: 'United States', AU: 'Australia', AE: 'United Arab Emirates', OM: 'Oman' }
  const visitorFor = here => ({
    settings: { countryCode: here },
    menu: { options: [...withPage, { countryCode: 'OM' }].map(r => ({ code: r.countryCode, name: NAMES[r.countryCode] })) },
    countryPage: { alternates: [], zones: Object.fromEntries(ROWS.filter(r => r.enabled !== false).map(r => [r.countryCode, r.timezones])) },
  })
  const RealIntl = Intl
  /** A page: the strip with the attributes the server writes (locationBannerAttrs, English names), cookies, the device zone, the clock. */
  const page = ({ at, cookie = '', zone = 'Europe/London', ua = 'Mozilla/5.0 harness', nowShift = 0 }) => {
    const here = Object.entries({ uk: 'GB', fr: 'FR', nc: 'NC', us: 'US', de: 'DE', re: 'RE' }).find(([seg]) => at === '/' + seg || at.startsWith('/' + seg + '/'))?.[1] ?? 'GB'
    const a = LB.locationBannerAttrs(visitorFor(here), 'en-GB')
    const attrs = { 'data-hg-locbar': '', 'data-here': here, 'data-c': a.c, 'data-s': a.s, 'data-z': a.z, 'data-hz': a.hz, 'data-q': 'In %%C%%?', 'data-l': 'See local prices →' }
    const el = () => ({ attrs: {}, textContent: '', listeners: {}, setAttribute(k, v) { this.attrs[k] = v }, getAttribute(k) { return this.attrs[k] ?? null }, addEventListener(e, f) { this.listeners[e] = f } })
    const text = el(), link = el(), close = el()
    const bar = { attrs, hasAttribute: k => k in attrs, getAttribute: k => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v }, removeAttribute: k => { delete attrs[k] },
      querySelector: s => (s.includes('text') ? text : s.includes('link') ? link : close) }
    const writes = []
    const doc = { currentScript: { previousElementSibling: bar }, _c: cookie, get cookie() { return this._c }, set cookie(v) { writes.push(v) } }
    const beacons = []
    const FakeIntl = { DateTimeFormat: function (l, o) { const opts = Object.assign({}, o); if (!opts.timeZone) opts.timeZone = zone; return new RealIntl.DateTimeFormat(l, opts) } }
    const RealDate = Date
    const FakeDate = class extends RealDate { constructor(...x) { super(...(x.length ? x : [RealDate.now() + nowShift])) } static now() { return RealDate.now() + nowShift } }
    const ctx = vm.createContext({ document: doc, location: { pathname: at }, navigator: { userAgent: ua, sendBeacon: (u, b) => { beacons.push({ u, b: JSON.parse(b) }); return true } }, Intl: FakeIntl, Date: FakeDate, JSON, Object, Math, RegExp, parseInt, decodeURIComponent, encodeURIComponent })
    vm.runInContext(LB.LOCATION_BANNER_SCRIPT, ctx)
    return { shown: 'data-show' in attrs, text: text.textContent, href: link.attrs.href, link, close, writes, beacons, attrs }
  }
  const nc = page({ at: '/fr', zone: 'Pacific/Noumea' })
  t('d · /fr, no hg_ipc (IP = the page\'s), Pacific/Noumea → "In New Caledonia?" → /nc; one log ping { FR → NC, rule d }',
    nc.shown && nc.text === 'In New Caledonia?' && nc.href === '/nc' && nc.beacons.length === 1 && nc.beacons[0].u === '/api/location-banner' && JSON.stringify(nc.beacons[0].b) === '{"page":"FR","to":"NC","rule":"d"}', nc)
  t('d · the same page path in that country: /fr/features → /nc/features', page({ at: '/fr/features', zone: 'Pacific/Noumea' }).href === '/nc/features')
  t('e · /fr + Europe/Paris; /uk + Europe/Paris (1 hour); /uk + Europe/London; /fr + an unlisted zone → no strip, no ping',
    [['/fr', 'Europe/Paris'], ['/uk', 'Europe/Paris'], ['/uk', 'Europe/London'], ['/fr', 'America/Detroit']].every(([at, zone]) => { const r = page({ at, zone }); return !r.shown && r.beacons.length === 0 }))
  t('c · /uk with hg_ipc=FR → "In France?" → /fr, rule c (whatever the zone)', (r => r.shown && r.text === 'In France?' && r.href === '/fr' && r.beacons[0]?.b.rule === 'c')(page({ at: '/uk', cookie: 'hg_ipc=FR', zone: 'Pacific/Noumea' })))
  t('c beats d: /fr with hg_ipc=DE and Pacific/Noumea → "In Germany?"', page({ at: '/fr', cookie: 'hg_ipc=DE', zone: 'Pacific/Noumea' }).text === 'In Germany?')
  t('d needs the IP country to BE the page\'s: hg_ipc=OM (no page), or a country with no page, + Noumea on /fr → no strip',
    !page({ at: '/fr', cookie: 'hg_ipc=XX', zone: 'Pacific/Noumea' }).shown)
  t('a · a chosen country (hg_country) → no strip, even with every other signal pointing away', !page({ at: '/fr', cookie: 'hg_country=FR', zone: 'Pacific/Noumea' }).shown && !page({ at: '/uk', cookie: 'hg_country=GB; hg_ipc=FR' }).shown)
  const recently = Date.now() - 5 * 864e5, longAgo = Date.now() - 91 * 864e5
  t('b · closed 5 days ago → none; closed 91 days ago → back; the old "closed" value → none',
    !page({ at: '/fr', cookie: `hg_locbar=${recently}`, zone: 'Pacific/Noumea' }).shown && page({ at: '/fr', cookie: `hg_locbar=${longAgo}`, zone: 'Pacific/Noumea' }).shown && !page({ at: '/fr', cookie: 'hg_locbar=closed', zone: 'Pacific/Noumea' }).shown)
  t('b · closed now, the clock moved 89 days on → none; 91 days on → back', !page({ at: '/fr', cookie: `hg_locbar=${Date.now()}`, zone: 'Pacific/Noumea', nowShift: 89 * 864e5 }).shown && page({ at: '/fr', cookie: `hg_locbar=${Date.now()}`, zone: 'Pacific/Noumea', nowShift: 91 * 864e5 }).shown)
  t('crawlers never get one (a bot user agent)', !page({ at: '/fr', zone: 'Pacific/Noumea', ua: 'Mozilla/5.0 (compatible; Googlebot/2.1)' }).shown && !page({ at: '/uk', cookie: 'hg_ipc=FR', ua: 'Chrome-Lighthouse' }).shown)
  {
    const r = page({ at: '/fr', zone: 'Pacific/Noumea' }); r.link.listeners.click()
    const menu = read('components/landing/CountryMenu.tsx').match(/document\.cookie = `\$\{VISITOR_COUNTRY_COOKIE\}=\$\{encodeURIComponent\(code\)\}; path=\/; max-age=\$\{VISITOR_COUNTRY_MAX_AGE\}; samesite=lax`/)
    t('"See local prices" sets hg_country exactly as the country menu does (name, path, a year, lax) and keeps its link', !!menu && r.writes.length === 1 && r.writes[0] === 'hg_country=NC; path=/; max-age=31536000; samesite=lax' && r.link.attrs.href === '/nc', r.writes)
  }
  {
    const r = page({ at: '/fr', zone: 'Pacific/Noumea' }); r.close.listeners.click()
    t('× records only the dismissal — the time, 90 days — and never sets hg_country; the strip hides', r.writes.length === 1 && /^hg_locbar=\d{13}; path=\/; max-age=7776000; samesite=lax$/.test(r.writes[0]) && !('data-show' in r.attrs), r.writes)
  }
  {
    // the ES5 copy against the TypeScript rule, over pages × zones (with each page's own IP)
    const zones = ['Pacific/Noumea', 'Europe/Paris', 'Europe/London', 'America/New_York', 'Asia/Calcutta', 'Pacific/Tahiti', 'Australia/Perth', 'Asia/Dubai', 'Asia/Muscat', 'Indian/Reunion', 'America/Guadeloupe', 'Pacific/Honolulu']
    const mismatches = []
    for (const [at, here] of [['/fr', 'FR'], ['/uk', 'GB'], ['/nc', 'NC'], ['/us', 'US'], ['/de', 'DE'], ['/re', 'RE']]) for (const zone of zones) {
      const want = Z.timezoneSuggestion({ zone, against: here, rows: ROWS })   // uniqueness over every switched-on country (OM has a page too)
      const got = page({ at, zone }); const gotCode = got.shown ? got.beacons[0].b.to : null
      if (want !== gotCode) mismatches.push({ at, zone, want, got: gotCode })
    }
    t('the inline script\'s rule d = lib/timezone-country.ts timezoneSuggestion, 6 pages × 12 zones (today\'s offsets)', mismatches.length === 0, mismatches)
  }
  const attrs = LB.locationBannerAttrs(visitorFor('FR'), 'en-GB')
  t('data-z: one-country zones only (no shared Asia/Dubai; OM keeps Asia/Muscat), no switched-off zone; data-hz: this page\'s zones', /(^|\|)NC:Pacific\/Noumea(\||$)/.test(attrs.z) && !attrs.z.includes('Asia/Dubai') && /(^|\|)OM:Asia\/Muscat(\||$)/.test(attrs.z) && !attrs.z.includes('Asia/Tokyo') && attrs.hz === 'Europe/Paris')
  t('a fixture without zones (older VisitorCountry) → empty maps, so only rule c can show', (a => a.z === '' && a.hz === '')(LB.locationBannerAttrs({ ...visitorFor('FR'), countryPage: { alternates: [] } }, 'en-GB')))
  const lbx = read('components/public/landing/LocationBanner.tsx')
  t('the strip carries data-z / data-hz; still hidden by default and country pages only', /data-z=\{attrs\.z\} data-hz=\{attrs\.hz\}/.test(lbx) && /if \(!visitor\.countryPage\) return null/.test(lbx) && /\.bar \{ display: none;/.test(read('components/public/landing/location-banner.module.css')))
  t('the zones come from the one configuration: resolveCountryAddress fills countryPage.zones from the switched-on settings rows', /zones: Object\.fromEntries\(all\.filter\(c => c\.enabled\)\.map\(c => \[c\.countryCode, \[\.\.\.c\.timezones\]\]\)\)/.test(read('lib/visitor-country.ts')))

  head('5 · the banner-shown log — two codes and the rule, nothing about the visitor')
  t('the line: "[location-banner] shown rule=d page=FR suggested=NC"', Z.locationBannerLogLine('{"page":"FR","to":"NC","rule":"d"}') === '[location-banner] shown rule=d page=FR suggested=NC')
  t('anything else is refused (bad rule, same country, not JSON, too long, extra-long codes)', [ '{"page":"FR","to":"NC","rule":"x"}', '{"page":"FR","to":"FR","rule":"c"}', 'nope', '{"page":"FR","to":"NC","rule":"d","pad":"' + 'x'.repeat(200) + '"}', '{"page":"FRA","to":"NC","rule":"d"}' ].every(b => Z.locationBannerLogLine(b) === null))
  const lr = read('app/api/location-banner/route.ts')
  t('the route reads only the body (no cookie, header or IP), logs one line, stores nothing', /console\.info\(line\)/.test(lr) && !/cookies|headers\.get|x-forwarded|supabase|insert/.test(lr.replace(/\/\/.*$/gm, '')))

  head('6 · the signup guess — IP, unless the IP is the page\'s / demo\'s and the zone points 3+ hours to another country')
  const SC = await kit.bundle('cd-signup', "export { guessSignupCountry } from '@/lib/signup-countries'")
  const list = ROWS.filter(r => r.enabled !== false).map(r => ({ code: r.countryCode, timezones: r.timezones }))
  const g = (ip, o) => SC.guessSignupCountry(list, ip, { at: JAN, ...o })
  t('FR IP + Pacific/Noumea on /fr (page FR) → NC, from location, by the time zone', (r => r.code === 'NC' && r.fromLocation && r.by === 'timezone')(g('FR', { pageCountry: 'FR', timezone: 'Pacific/Noumea' })))
  t('GB IP + Europe/Paris on /uk → GB (1 hour); GB IP + Europe/London → GB', g('GB', { pageCountry: 'GB', timezone: 'Europe/Paris' }).code === 'GB' && g('GB', { pageCountry: 'GB', timezone: 'Europe/London' }).code === 'GB')
  t('no page / demo country, or no zone → the IP country, exactly as before', g('FR', { timezone: 'Pacific/Noumea' }).code === 'FR' && g('FR', { pageCountry: 'FR' }).code === 'FR' && (r => r.code === 'FR' && r.by === 'ip')(SC.guessSignupCountry(list, 'FR')))
  t('the IP differs from the page (FR IP on an NC demo) → the IP country (the time zone only speaks when IP = page)', g('FR', { pageCountry: 'NC', timezone: 'Pacific/Noumea' }).code === 'FR')
  t('IP not switched on / missing → GB, not from location (whatever the zone)', (r => r.code === 'GB' && !r.fromLocation && r.by === 'default')(g('JP', { pageCountry: 'JP', timezone: 'Pacific/Noumea' })) && g(null, { timezone: 'Pacific/Noumea' }).code === 'GB')
  const ws = read('components/setup/WhereBasedStep.tsx'), dgs = read('components/DemoGetStarted.tsx'), setupPage = read('app/(app)/setup/page.tsx'), cr = read('app/api/setup/countries/route.ts')
  t('the hook sends ?tz= (the device zone) and ?page= (or ctx=setup); the admin create-truck sends neither', /if \(zone\) q\.set\('tz', zone\)/.test(ws) && /if \(pageCountry\) q\.set\('page', pageCountry\)\s*else if \(setup\) q\.set\('ctx', 'setup'\)/.test(ws)
    && /useSignupCountries\(showNewTruck\)/.test(read('app/(app)/admin/page.tsx')))
  t('DemoGetStarted passes the demo truck\'s country; /setup passes setup (the claimed demo, server-side)', /useSignupCountries\(step !== 'landing', \{ pageCountry: phone\?\.phoneCountry \?\? null \}\)/.test(dgs) && /useSignupCountries\(true, \{ setup: true \}\)/.test(setupPage))
  t('the route: guessSignupCountry(…, x-vercel-ip-country, { pageCountry, timezone }), the claimed demo only with ctx=setup; still no-store', /guessSignupCountry\(countries, req\.headers\.get\('x-vercel-ip-country'\), \{ pageCountry, timezone: cleanZone\(q\.get\('tz'\)\) \}\)/.test(cr)
    && /q\.get\('ctx'\) === 'setup' \? await setupDemoCountry\(\) : null/.test(cr) && /'Cache-Control': 'no-store'/.test(cr))
  t('still pre-filled and editable, same words: the step\'s select and hint are untouched', /<select id="base-country" value=\{value\.country\} onChange=\{e => setCountry\(e\.target\.value\)\}/.test(ws) && /initialBaseAnswer\(signupCountries\.data\.countries, signupCountries\.data\.guess\.code\)/.test(dgs))

  head('7 · what was seen — public.country_signals (20261182), country codes only')
  const CS = await kit.bundle('cd-signals', "export { countrySignalRow, purgeOldSignupSignals, SIGNUP_SIGNAL_MONTHS } from '@/lib/country-signals'")
  const req = (h, c) => ({ headers: { get: k => h[k.toLowerCase()] ?? null }, cookies: { get: k => (k in c ? { value: c[k] } : undefined) } })
  const zm = Z.uniqueZoneMap(ROWS)
  const demoRow = CS.countrySignalRow(req({ 'x-vercel-ip-country': 'FR', 'accept-language': 'fr-NC,fr;q=0.9', 'x-forwarded-for': '203.0.113.9' }, { hg_country: 'nc' }),
    { kind: 'demo_build', truckId: 'demo-abc', pageCountry: 'FR', timezone: 'Pacific/Noumea', guessedCountry: 'NC', countryUsed: 'FR', zoneMap: zm })
  t('demo build: page FR · IP FR · chosen NC · zone Pacific/Noumea (NC) · fr-NC · built in FR; no guess fields', demoRow.page_country === 'FR' && demoRow.ip_country === 'FR' && demoRow.chosen_country === 'NC' && demoRow.device_timezone === 'Pacific/Noumea'
    && demoRow.timezone_country === 'NC' && demoRow.accept_language === 'fr-NC' && demoRow.country_used === 'FR' && demoRow.guessed_country === null && demoRow.changed_country === null, demoRow)
  t('never an IP address: no field holds one', !JSON.stringify(demoRow).includes('203.0.113.9'))
  const su = o => CS.countrySignalRow(req({ 'x-vercel-ip-country': 'FR' }, {}), { kind: 'signup', truckId: 't1', demoId: 'demo-x', zoneMap: zm, ...o })
  t('signup: pre-filled NC, chose NC → kept (false); chose FR → changed (true); detected vs selected vs business kept apart',
    su({ guessedCountry: 'NC', countryUsed: 'NC' }).changed_country === false && (r => r.changed_country === true && r.guessed_country === 'NC' && r.country_used === 'FR' && r.ip_country === 'FR' && r.demo_id === 'demo-x')(su({ guessedCountry: 'NC', countryUsed: 'FR' })))
  t('junk is dropped, never stored: a bad zone, a bad code, a long language', (r => r.device_timezone === null && r.page_country === null && r.accept_language === null)(CS.countrySignalRow(req({ 'accept-language': 'x'.repeat(50) }, {}), { kind: 'signup', truckId: 't', pageCountry: 'FRANCE', timezone: '../etc', zoneMap: zm })))
  {
    const calls = []
    const q = { delete() { calls.push('delete'); return q }, eq(k, v) { calls.push(['eq', k, v]); return q }, lt(k, v) { calls.push(['lt', k, v]); return q }, select() { return Promise.resolve({ data: [{ id: 1 }, { id: 2 }], error: null }) } }
    const n = await CS.purgeOldSignupSignals({ from: tbl => { calls.push(tbl); return q } }, new Date('2027-12-23T10:00:00Z'))
    t('the sweep\'s purge: signup rows only, older than 12 months (2026-12-23 for a run on 2027-12-23)', n === 2 && JSON.stringify(calls) === JSON.stringify(['country_signals', 'delete', ['eq', 'kind', 'signup'], ['lt', 'created_at', '2026-12-23T10:00:00.000Z']]) && CS.SIGNUP_SIGNAL_MONTHS === 12, calls)
  }
  const dr = read('app/api/demo/route.ts'), sr = read('app/api/setup/route.ts'), cron = read('app/api/cron/demo-cleanup/route.ts')
  t('each landing demo build records one row (after the build, the country it was built in, the zone the pop-up sent)', /deviceZone = cleanZone\(form\.get\('timezone'\)\)/.test(dr) && /recordCountrySignals\(supabase, req, \{ kind: 'demo_build', truckId: result\.truckId, pageCountry, timezone: deviceZone, countryUsed:/.test(dr))
  t('both pop-ups send the device zone with the build', ['components/public/landing/UploadPopup.tsx', 'components/landing/DemoModalBody.tsx'].every(f => /const tz = Intl\.DateTimeFormat\(\)\.resolvedOptions\(\)\.timeZone; if \(tz\) fd\.append\('timezone', tz\)/.test(read(f))))
  t('each signup records one row: the truck\'s country, the guess it was offered, the claimed demo', /recordCountrySignals\(supabase, req, \{\s*kind: 'signup', truckId: String\(result\.truck\.id\), demoId: \(await claimedDemoOf\(supabase, operator\.id\)\)\?\.demoId \?\? null,\s*pageCountry: signals\.page_country, timezone: signals\.device_timezone, guessedCountry: signals\.guessed_country, countryUsed: countryCode,/.test(sr)
    && (ws.match(/signupSignalsBody/g) || []).length >= 1 && /\.\.\.signupSignalsBody\(signupCountries\.data\)/.test(dgs) && /\.\.\.signupSignalsBody\(signupCountries\.data\)/.test(setupPage))
  t('the hourly sweep purges old signup rows in its own try/catch, after the reminders', /signalsPurged = await purgeOldSignupSignals\(supabase\)/.test(cron) && cron.indexOf('sendDueExpiryReminders(') < cron.indexOf('purgeOldSignupSignals(supabase)'))
  const mig = read('supabase/migrations/20261182_country_signals.sql')
  t('20261182: truck_id → trucks ON DELETE CASCADE (goes with the demo), RLS on and no policy, codes checked, no IP column', /truck_id\s+text not null references public\.trucks\(id\) on delete cascade/.test(mig) && /enable row level security/.test(mig) && !/create policy/i.test(mig)
    && /ip_country\s+text check \(ip_country ~ '\^\[A-Z\]\{2\}\$'\)/.test(mig) && !/\bip_address\b|\binet\b/i.test(mig))
  const ad = read('app/api/admin/demos/route.ts'), tab = read('components/admin/DemosTab.tsx')
  t('Admin › Demos: the build row by truck, the signup row by demo, on hover next to the country', /from\('country_signals'\)\.select\(SIGNAL_COLUMNS\)\.eq\('kind', 'demo_build'\)\.in\('truck_id', ids\)/.test(ad) && /eq\('kind', 'signup'\)\.in\('demo_id', ids\)/.test(ad)
    && /<span title=\{title\} data-demo-signals/.test(tab) && (tab.match(/\{countryLabel\(d\)\}/g) || []).length === 2)

  head('8 · the IP cookie — a session cookie, only when the IP country differs from the page')
  const px = read('proxy.ts'), types = read('lib/visitor-country-types.ts')
  t('set without Max-Age / Expires (session), only when ip ≠ the page\'s country and not already that value; cleared (Max-Age 0) when they match',
    /if \(ip !== page\.code\) \{ if \(had !== ip\) supabaseResponse\.cookies\.set\(IP_COUNTRY_COOKIE, ip, \{ path: '\/', sameSite: 'lax' \}\) \}/.test(px) && /else if \(had !== undefined\) supabaseResponse\.cookies\.set\(IP_COUNTRY_COOKIE, '', \{ path: '\/', maxAge: 0, sameSite: 'lax' \}\)/.test(px))
  t('the 30-day max age is gone; the dismissal is its own 90-day preference', !/IP_COUNTRY_MAX_AGE/.test(px + types) && /LOCATION_BANNER_CLOSED_DAYS = 90/.test(types))
  t('no other header is touched on country pages (no Cache-Control / Vary from this block)', !/Cache-Control|Vary|headers\.set/.test(px.slice(px.indexOf("THE VISITOR'S IP COUNTRY"), px.indexOf('return supabaseResponse', px.indexOf("THE VISITOR'S IP COUNTRY"))).replace(/^\s*\/\/.*$/gm, '')))

  head('9 · registry')
  const reg = JSON.parse(read('scripts/harnesses.json'))
  t('this harness is registered; the live script is operational (never swept)', reg.harnesses.includes('country-detection.cjs') && reg.excluded.operational_refused.files.includes('_country-detection-live.cjs'))

  console.log(`\n${fail ? '🔴' : '✅'} country-detection: ${pass} passed, ${fail} failed`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
