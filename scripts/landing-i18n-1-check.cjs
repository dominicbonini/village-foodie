#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-i18n-1-check.cjs — landing-i18n-1 (9 December 2026, docs/landing-i18n-1-report.md)
// The new landing (components/public/landing/), its header, footer and upload pop-up translated through ONE namespace, `landingNew`
// (messages/<locale>.json), and its testimonial shown in every country (the live landing: GB only, unchanged). On the RUNNING dev server
// (it never starts one; B default http://localhost:3000 for /dev/landing-preview, H default http://hatchgrab.localhost:3000 for the live
// pages). Evidence (screenshots, checks.json) goes to $OUT (default <tmp>/landing-i18n-1) — outside the repository on purpose.
//
//   node scripts/landing-i18n-1-check.cjs --baseline   capture the live pages (uk, de, ar) and the message files' live-key fingerprints
//                                                      BEFORE any language file is touched (run once, first)
//   node scripts/landing-i18n-1-check.cjs              every check below; exit 1 on any failure
//   … --static                                         only the checks that need no browser (1–6)
//
// FAILS when:
//   1 · a landingNew key (en-GB's list) is missing or empty in any locale (resolved as the site resolves it: lib/i18n/registry.ts), or a
//       language base's OWN file lacks one (it would fall back to English);
//   2 · a value equals the English (en-GB) one in a non-English locale, unless it is a listed same-word (SAME_WORDS: brands, sample data,
//       genuinely international words);
//   3 · a placeholder, plural/select argument or <o> tag differs from en-GB in any locale file (ICU-parsed), or a value does not parse;
//   4 · English is left hard-coded in components/public/landing/ (TypeScript AST: string literals and JSX text that read as English),
//       other than the listed EXCEPTIONS (dev-only tools, sample data, brands);
//   5 · any message file's LIVE keys (everything outside landingNew) differ from the --baseline fingerprint — "never change a key the
//       live site uses";
//   6 · the new landing's English copy objects differ from the English they had before this round (EN_SNAPSHOT, the old constants);
//   7 · [Chromium 1440 / 390] /dev/landing-preview in de, fr, es, it, pt-BR, pl, nl, ja, zh-HK + zh-TW (no zh-Hans in the project), ar
//       (RTL), he (RTL), Devanagari (ne-NP — no country renders hi-IN: India's page is English), th, ru (ru-KZ via /kg), tr — with the
//       upload pop-up opened — shows an English word that the language's own messages never use (brands and sample data excepted); the
//       page scrolls sideways or a visible text box sticks out of the viewport; a word is broken at a hyphen or `hyphens: auto` is on;
//       CLS > 0;
//   8 · [Chromium 1440 / 390] the live landing and live pages in uk, de and ar differ by one pixel from the --baseline captures;
//   9 · the testimonial is missing from the new landing in uk, us, de, fr or ar, or the live landing shows it outside GB / not in GB;
//  10 · on the new landing (uk, us, de) two neighbouring bands share a background (testimonial → pricing → closing alternate).
const fs = require('fs'); const path = require('path'); const http = require('http'); const os = require('os')
const REPO = path.resolve(__dirname, '..')
const B = process.env.B || 'http://localhost:3000'
const H = process.env.H || 'http://hatchgrab.localhost:3000'
const OUT = process.env.OUT || path.join(os.tmpdir(), 'landing-i18n-1')
const BASE_DIR = path.join(OUT, 'baseline')
const BASELINE = process.argv.includes('--baseline'), STATIC_ONLY = process.argv.includes('--static')
fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true }); fs.mkdirSync(BASE_DIR, { recursive: true })

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 900)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const get = (url) => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 300000 }, res => { const c = []; res.on('data', d => c.push(d)); res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(c).toString() })) })
  req.on('error', reject); req.on('timeout', () => req.destroy(new Error('timeout ' + url)))
})
const flat = (o, p = '', r = {}) => { for (const [k, v] of Object.entries(o || {})) (v && typeof v === 'object') ? flat(v, p + k + '.', r) : (r[p + k] = v); return r }
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'))
const MSG = path.join(REPO, 'messages')
const localeFiles = fs.readdirSync(MSG).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.slice(0, -5)).sort()
const liveFingerprint = loc => { const d = readJson(path.join(MSG, loc + '.json')); delete d.landingNew; return require('crypto').createHash('sha256').update(JSON.stringify(d)).digest('hex') }

// ── the pages ──
const PREVIEW_LANGS = [['de', 'de-DE'], ['fr', 'fr-FR'], ['es', 'es-ES'], ['it', 'it-IT'], ['br', 'pt-BR'], ['pl', 'pl-PL'], ['nl', 'nl-NL'], ['jp', 'ja-JP'],
  ['hk', 'zh-HK'], ['tw', 'zh-TW'], ['ae', 'ar-AE'], ['il', 'he-IL'], ['np', 'ne-NP'], ['th', 'th-TH'], ['kg', 'ru-KZ'], ['tr', 'tr-TR']]
const LIVE_PAGES = [['uk-landing', '/uk'], ['uk-features', '/uk/features'], ['uk-faq', '/uk/faq'], ['contact', '/contact'],
  ['de-landing', '/de'], ['de-features', '/de/features'], ['ae-landing', '/ae'], ['ae-features', '/ae/features']]
const HIDE = 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}'

// ── 2 · same-words: a value may equal the English only for these keys (brands, sample data, international words in that language) ──
// key → the locales where it may equal the English. From the translators' reports, checked by eye (report §3): international dish
// names (Pepperoni, Margherita, Milkshake, Corn Dog), "Pizzas", and the words these languages really use for a tablet, a laptop, a
// navigation "Menu", a chalked "MENU" and the camera's "PHOTO"; Filipino's Taglish register (Sides, Garlic bread, Phone, Onion rings).
const SAME_WORDS = {
  "hero.dish.pepperoni": ["az-AZ", "bs-BA", "ca-AD", "cs-CZ", "da-DK", "es-AR", "es-BO", "es-CL", "es-CO", "es-CR", "es-DO", "es-EC", "es-ES", "es-GT", "es-HN", "es-MX", "es-NI", "es-PA", "es-PE", "es-PY", "es-SV", "es-UY", "et-EE", "fi-FI", "fil-PH", "fr-CI", "fr-FR", "fr-LU", "fr-MA", "fr-MC", "fr-SN", "fr-TN", "hr-HR", "hu-HU", "id-ID", "ms-MY", "nb-NO", "nl-BE", "nl-NL", "pl-PL", "pt-AO", "pt-BR", "pt-CV", "pt-MZ", "pt-PT", "ro-RO", "sk-SK", "sl-SI", "sv-SE", "sw-TZ", "tr-TR", "uz-UZ", "vi-VN"],
  "does.tablet": ["bs-BA", "cs-CZ", "da-DK", "de-AT", "de-CH", "de-DE", "de-LI", "el-CY", "el-GR", "es-AR", "es-BO", "es-CL", "es-CO", "es-CR", "es-DO", "es-EC", "es-ES", "es-GT", "es-HN", "es-MX", "es-NI", "es-PA", "es-PE", "es-PY", "es-SV", "es-UY", "fil-PH", "hr-HR", "hu-HU", "id-ID", "it-IT", "ms-MY", "nl-BE", "nl-NL", "pl-PL", "pt-AO", "pt-BR", "pt-CV", "pt-MZ", "pt-PT", "sk-SK", "sq-AL", "sr-RS", "tr-TR"],
  "hero.dish.margherita": ["bs-BA", "cs-CZ", "da-DK", "de-AT", "de-CH", "de-DE", "de-LI", "et-EE", "fi-FI", "fil-PH", "fr-CI", "fr-FR", "fr-LU", "fr-MA", "fr-MC", "fr-SN", "fr-TN", "hr-HR", "hu-HU", "id-ID", "is-IS", "it-IT", "ms-MY", "nb-NO", "nl-BE", "nl-NL", "pl-PL", "pt-AO", "pt-CV", "pt-MZ", "pt-PT", "ro-RO", "sk-SK", "sl-SI", "sv-SE", "sw-TZ", "vi-VN"],
  "hero.pizzas": ["es-AR", "es-BO", "es-CL", "es-CO", "es-CR", "es-DO", "es-EC", "es-ES", "es-GT", "es-HN", "es-MX", "es-NI", "es-PA", "es-PE", "es-PY", "es-SV", "es-UY", "fr-CI", "fr-FR", "fr-LU", "fr-MA", "fr-MC", "fr-SN", "fr-TN", "pt-AO", "pt-BR", "pt-CV", "pt-MZ", "pt-PT"],
  "chalkboard.dish.milkshake": ["bs-BA", "cs-CZ", "da-DK", "fil-PH", "fr-CI", "fr-FR", "fr-LU", "fr-MA", "fr-MC", "fr-SN", "fr-TN", "hr-HR", "hu-HU", "id-ID", "ms-MY", "nb-NO", "nl-BE", "nl-NL", "pl-PL", "pt-BR", "ro-RO", "sk-SK", "sl-SI", "sq-AL", "sv-SE", "sw-TZ", "tr-TR"],
  "does.laptop": ["bs-BA", "de-AT", "de-CH", "de-DE", "de-LI", "es-BO", "es-CR", "es-DO", "es-EC", "es-GT", "es-HN", "es-MX", "es-NI", "es-PA", "es-PE", "es-SV", "fil-PH", "hu-HU", "id-ID", "nl-BE", "nl-NL", "pl-PL", "ro-RO", "sq-AL", "sr-RS", "sv-SE", "vi-VN"],
  "header.menu": ["cs-CZ", "da-DK", "fil-PH", "fr-CI", "fr-FR", "fr-LU", "fr-MA", "fr-MC", "fr-SN", "fr-TN", "id-ID", "it-IT", "ms-MY", "nl-BE", "nl-NL", "pl-PL", "pt-AO", "pt-BR", "pt-CV", "pt-MZ", "pt-PT", "sk-SK", "sq-AL", "vi-VN"],
  "chalkboard.boardTitle": ["da-DK", "fil-PH", "id-ID", "it-IT", "ms-MY", "nl-BE", "nl-NL", "pl-PL", "pt-AO", "sq-AL"],
  "chalkboard.photoLabel": ["fr-CI", "fr-FR", "fr-LU", "fr-MA", "fr-MC", "fr-SN", "fr-TN"],
  "chalkboard.dish.cornDog": ["de-AT", "de-CH", "de-DE", "de-LI", "fil-PH", "id-ID", "ms-MY"],
  "hero.photoAlt": ["hu-HU"],
  "hero.sides": ["fil-PH"],
  "hero.dish.garlicBread": ["fil-PH"],
  "does.phone": ["fil-PH"],
  "chalkboard.dish.onionRings": ["fil-PH"],
}

// ── 4 · hard-coded English that is allowed to stay, by file (dev-only tools, sample data, brands; report §4) ──
const EXCEPTIONS = {
  'landing-sections.ts': ['*dev preview toolbar labels'],
  'SiteLookToggle.tsx': ['*dev toolbar'],
  'dev-glyph-samples.ts': ['*dev samples'],
  'dev-pseudo.ts': ['*dev pseudo-locale'],
  'pseudo-locale.ts': ['*dev pseudo-locale'],
  'hero-photo-credits.ts': ['*photo credits (not shown)'],
  'ordering-photo.ts': ['*photo credit (not shown)'],
  // brands, kept in every language
  'TestimonialNew.tsx': ['Pizzeria Gusto'],
  'what-it-does-copy.ts': ['Facebook', 'Instagram'],
}

// ── 6 · the English the new landing's copy objects had before this round (the old constants; heading parts compared merged) ──
// One deliberate change (Dominic, 9 Dec 2026, during this round): ORDERING_COPY.photoAlt "A yellow food truck with its menu on display" →
// "Customers queuing at a food truck’s serving window" (the photo is now landing-page-9's queue at the Sammich bus).
const EN_SNAPSHOT = {"HERO_COPY":{"pills":["Online ordering","Collection slots","Kitchen control"],"subtitle":"Let customers order ahead, choose collection times and help you stay in control — wherever you are.","devicesLabel":"A customer orders a Margherita on their phone and it appears on the kitchen tablet.","tablet":{"ordersTab":5,"counts":{"new":0,"confirmed":5,"done":8},"rows":[{"time":"17:15","name":"Sarah Mullins","items":"2 × Margherita","price":"£17.00","status":"ready"},{"time":"17:30","name":"James Carter","items":"1 × Pepperoni","price":"£9.50","status":"cooking"},{"time":"17:45","name":"Emma Wilson","items":"1 × Veggie","price":"£9.00","status":"confirmed"},{"time":"18:00","name":"Tom Davis","items":"2 × Margherita","price":"£17.00","status":"confirmed"},{"time":"18:15","name":"Lisa Brown","items":"1 × Special","price":"£10.50","status":"confirmed"}],"newRow":{"time":"17:30","name":"Ben Hughes","items":"1 × Margherita","price":"£8.50","status":"new"}},"phone":{"clock":"9:41","network":"5G","truck":"Forno Lupo","today":"Today","hours":{"from":"17:00","to":"21:00"},"place":"Market Square","sections":[{"title":"Sides","items":[{"name":"Garlic bread","desc":"With mozzarella","price":"£4.50","image":"thumb-garlic-bread"}]},{"title":"Pizzas","items":[{"name":"Pepperoni","desc":"Spicy pepperoni, mozzarella","price":"£9.50","image":"thumb-pepperoni"},{"name":"Veggie","desc":"Peppers, onion, olives","price":"£9.00","image":"thumb-veggie"},{"name":"Special","desc":"Ham and mushroom","price":"£10.50","image":"thumb-special"},{"name":"Four cheese","desc":"Mozzarella, cheddar, blue, goat","price":"£9.50","image":"thumb-four-cheese"},{"name":"Margherita","desc":"Fresh tomato, mozzarella, basil","price":"£8.50","image":"thumb-margherita"}]}],"dish":{"name":"Margherita","desc":"Fresh tomato, mozzarella, basil","price":"£8.50","photoAlt":"Margherita pizza","slots":["17:15","17:30","17:45"],"placed":"Order placed ✓"}},"ticketItems":"1 × Margherita"},"WHAT_IT_DOES_COPY":{"eyebrow":"What it does","heading":[{"text":"Make "},{"text":"ordering","accent":true},{"text":" simple for your "},{"text":"customers","accent":true},{"text":".","accent":true}],"subtitle":"Give customers the freedom to browse your menu, place orders in advance and choose a collection time that works for them. HatchGrab makes ordering easier for customers and helps food truck owners manage service more smoothly.","times":{"title":"Customers choose collection times","text":"Customers order ahead and pick a collection time. Fewer queues, and food ready when they arrive.","slots":["17:15","17:30","17:45","18:00"]},"capacity":{"title":"Set your kitchen capacity","text":"Set how much you can cook at once, and how long it takes. Once a collection time is full, customers can’t pick it.","count":4,"minutes":10,"line":[{"count":true},{"text":"pizzas every"},{"minutes":true},{"text":"minutes"}]},"devices":{"title":"Works on any device","text":"Runs on the phone in your apron, the tablet on the counter, the laptop in the van — and the card machine you already take payment on.","labels":{"laptop":"Laptop","tablet":"Tablet","phone":"Phone","cardMachine":"Card machine"}},"social":{"title":"Automate your Facebook & Instagram posts","text":"Upload the design you already post on Facebook or Instagram. We’ll fill in your dates, places and times, ready to share — every week or every day.","post":{"truck":"Forno Lupo","when":"this week","rows":[{"date":"Tue 8 Dec","detail":"5–9pm · Market Square"},{"date":"Thu 10 Dec","detail":"12–3pm · Station Road"},{"date":"Sat 12 Dec","detail":"10am–2pm · Farmers’ Market"}]},"shareTo":"Share to","networks":["Facebook","Instagram"]},"whatsapp":{"title":"WhatsApp auto-⁠replies","question":"“Where are you tonight?”","reply":"Market Square, 5pm to 9pm. See you there!","text":"Your WhatsApp gets answered while you’re driving to the pitch or at the grill, using your own menu and schedule."},"noSignal":{"title":"No signal? Keep serving.","text":"If you lose signal, online ordering pauses automatically so customers can’t place orders you won’t see. Carry on taking orders with the iPhone, iPad and Android app.","paused":"Ordering paused","iconLabel":"Signal lost"},"sr":{"selected":"selected","full":"full"}},"CHALKBOARD_COPY":{"eyebrow":"INSTANT 60-SECOND CONVERSION","heading":"See your menu live before signing up for anything.","subtitle":"Don't type dishes one by one. Drop a photo of your menu right here.","drop":{"lead":"Drag your menu photo here"},"uploadButton":"Choose Photo","boardTitle":"MENU","cardTitle":"Your menu","orderButton":"Place order","photoLabel":"PHOTO","reading":"Reading your menu…","add":"Add","cameraLabel":"A phone photographs the chalkboard and shows it as a menu customers can order from","dishes":[{"board":"Classic Burger","card":"Classic Burger","price":12},{"board":"Loaded Fries","card":"Loaded Fries","price":8},{"board":"Taco Trio","card":"Taco Trio","price":10},{"board":"Corn Dog","card":"Corn Dog","price":6},{"board":"Halloumi Wrap","card":"Halloumi Wrap","price":9},{"board":"Onion Rings","card":"Onion Rings","price":5},{"board":"Churro Bites","card":"Churro Bites","price":6},{"board":"Milkshake","card":"Milkshake","price":5}]},"ORDERING_COPY":{"heading":[{"text":"Built for "},{"text":"food trucks,","accent":true},{"text":" not restaurants."}],"paragraph":"Most ordering systems assume a fixed address, reliable wifi and the same hours every week. You’re somewhere new every week, at different times, on patchy or no mobile coverage. HatchGrab was built for that.","photoAlt":"Customers queuing at a food truck’s serving window"},"MORE_BUILT_IN_COPY":{"heading":[{"text":"More than","accent":true},{"text":" just online ordering."}],"line":"Stock, events, staff and paperwork, all in one place.","cards":[{"icon":"package","title":"Stock control","text":"Set a count. Dishes sell out by themselves."},{"icon":"tag","title":"Meal deals & add-ons","text":"Bundle dishes and offer extras at checkout."},{"icon":"lock","title":"Private events & custom pricing","text":"Festival prices, plus a private ordering link for weddings and parties."},{"icon":"printer","title":"Ticket printing","text":"Print orders to your own Bluetooth or wired printer."},{"icon":"users","title":null,"text":"Everyone gets their own login. Every screen stays in sync."},{"icon":"trendingUp","title":"Profit & reports","text":"See what you made at each pitch. Reports ready for your accountant."},{"icon":"calendarCheck","title":"Automatic schedule imports","text":"We copy your dates from your website automatically. You just confirm."},{"icon":"shieldCheck","title":"Certificates & reminders","text":"Store your certificates. Get reminded before they expire."}],"link":"Explore all features →"},"CLOSING_COPY":{"heading":[{"text":"Try it with your "},{"text":"own menu","accent":true}],"line":"See your menu working in under 60 seconds. No signup. No card.","question":"Got a question?","questionLink":"Send us a message"},"UPLOAD_POPUP_COPY":{"lead":"See it as an ordering page in under 60 seconds.","modePhoto":"Photo or PDF","modePaste":"Paste text","modeLabel":"How to add your menu","choose":"Choose Photo","dragHere":"or drag it here","pastePlaceholder":"Paste your menu here — dishes and prices","emailNote":"We’ll email you your demo link.","privacy":"Privacy policy"},"LANDING_HEADER_COPY":{"help":"Help","menu":"Menu"},"FEATURES_TABLE_COPY":{"trialNote":"🎁 Your {months}-month free trial includes everything.","perMonth":"per month","soon":"Soon","hint":"Tap a feature to see what it does."},"FEATURE_STRIP_COPY":{"label":"What HatchGrab does","items":[{"heading":"Works on any device","line":"Phone, tablet, laptop or card machine"},{"heading":"Paid straight to you","line":"Card payments go to your own account"},{"heading":"Set up in minutes","line":"Snap your menu and start taking orders"},{"heading":"No signal? Keep serving","line":"Ordering pauses automatically"}]}}

async function staticChecks() {
  const ICU = require(path.join(REPO, 'node_modules/@formatjs/icu-messageformat-parser'))
  const en = flat(readJson(path.join(MSG, 'en-GB.json')).landingNew)
  const keys = Object.keys(en)
  note('static', 'keys', keys.length)
  const { LANGUAGE_BASES, LOCALES } = await probeLocales()
  const probe = await runProbe(LOCALES)

  // 1 · every key, every locale
  let filled = 0
  for (const loc of LOCALES) {
    const m = flat(probe.merged[loc] || {})
    const bad = keys.filter(k => typeof m[k] !== 'string' || !m[k].trim())
    if (!bad.length) filled++
    else check('1 keys', `${loc}: every landingNew key present and non-empty`, false, bad.slice(0, 12))
  }
  check('1 keys', `${filled} of ${LOCALES.length} locales resolve all ${keys.length} landingNew keys, non-empty`, filled === LOCALES.length)
  for (const loc of LANGUAGE_BASES) {
    const own = flat((readJson(path.join(MSG, loc + '.json')).landingNew) || {})
    const miss = keys.filter(k => typeof own[k] !== 'string' || !own[k].trim())
    if (miss.length) check('1 keys', `${loc} (language base): its own file has every key`, false, miss.slice(0, 12))
  }
  check('1 keys', `all ${LANGUAGE_BASES.length} language bases carry every key in their own file`, LANGUAGE_BASES.every(loc => { const own = flat((readJson(path.join(MSG, loc + '.json')).landingNew) || {}); return keys.every(k => typeof own[k] === 'string' && own[k].trim()) }))

  // 2 · nothing left in English
  const sameList = {}
  for (const loc of LOCALES) {
    if (/^en-/.test(loc)) continue
    const m = flat(probe.merged[loc] || {})
    const same = keys.filter(k => m[k] === en[k])
    const allowed = new Set(same.filter(k => (SAME_WORDS[k] || []).includes(loc)))
    if (same.length) sameList[loc] = same
    const bad = same.filter(k => !allowed.has(k))
    if (bad.length) check('2 english', `${loc}: no value equals the English except listed same-words`, false, bad.map(k => `${k}=${JSON.stringify(en[k])}`))
  }
  note('2 english', 'same-words (value = English)', sameList)
  check('2 english', 'every non-English locale: values equal to the English are listed same-words only', !(results['2 english'] || []).some(r => !r.ok))

  // 3 · placeholders and markup
  const shape = s => { const args = new Set(), tags = []; const walk = els => { for (const e of els) { if ([ICU.TYPE.argument, ICU.TYPE.number, ICU.TYPE.date, ICU.TYPE.time].includes(e.type)) args.add(e.value); if (e.type === ICU.TYPE.plural || e.type === ICU.TYPE.select) { args.add(e.value); for (const o of Object.values(e.options)) walk(o.value) } if (e.type === ICU.TYPE.tag) { tags.push(e.value); walk(e.children) } } }; walk(ICU.parse(s)); return [...args].sort().join(',') + ' | ' + tags.sort().join(',') }
  const enShape = Object.fromEntries(keys.map(k => [k, shape(en[k])]))
  let pairs = 0
  for (const loc of localeFiles) {
    const own = flat(readJson(path.join(MSG, loc + '.json')).landingNew || {})
    for (const [k, v] of Object.entries(own)) {
      pairs++
      if (!(k in en)) { check('3 icu', `${loc} ${k}: a key en-GB has`, false); continue }
      let s; try { s = shape(v) } catch (e) { check('3 icu', `${loc} ${k}: parses`, false, e.message); continue }
      if (s !== enShape[k]) check('3 icu', `${loc} ${k}: placeholders / tags as en-GB`, false, { en: enShape[k], got: s })
    }
  }
  check('3 icu', `placeholders, plural arguments and <o> tags match en-GB in every locale file (${pairs} values)`, !(results['3 icu'] || []).some(r => !r.ok))

  // 4 · hard-coded English in the components
  const hits = scanComponents(probe.englishWords)
  note('4 hard-coded', 'hits (all, including exceptions)', hits)
  const excused = h => { const l = EXCEPTIONS[h.file] || []; return l.some(x => x.startsWith('*')) || l.includes(h.text) }
  const unexcused = hits.filter(h => !excused(h))
  check('4 hard-coded', `no hard-coded English in components/public/landing/ outside the listed exceptions (${hits.length} literal(s) found, ${hits.length - unexcused.length} excused)`, unexcused.length === 0, unexcused.slice(0, 30))

  // 5 · live keys untouched
  const fpFile = path.join(BASE_DIR, 'live-key-fingerprints.json')
  if (!fs.existsSync(fpFile)) check('5 live keys', 'baseline fingerprints exist (run --baseline first)', false)
  else {
    const fp = readJson(fpFile), changed = localeFiles.filter(l => fp[l] && fp[l] !== liveFingerprint(l)), extra = localeFiles.filter(l => !fp[l])
    check('5 live keys', `every message file's live keys (outside landingNew) identical to the baseline (${Object.keys(fp).length} files)`, !changed.length && !extra.length, { changed, extra })
  }

  // 6 · English unchanged
  const merge = parts => parts.reduce((a, p) => { const l = a[a.length - 1]; if (l && !!l.accent === !!p.accent) l.text += p.text; else a.push({ ...p }); return a }, [])
  const norm = o => JSON.parse(JSON.stringify(o), (k, v) => (k === 'heading' && Array.isArray(v) ? merge(v) : v))
  const diffs = []
  const walk = (a, b, p) => { if (a === null || typeof a !== 'object') { if (a !== b) diffs.push(`${p}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`); return } for (const k of new Set([...Object.keys(a), ...Object.keys(b || {})])) walk(a[k], (b || {})[k], p + '.' + k) }
  for (const k of Object.keys(EN_SNAPSHOT)) walk(norm(EN_SNAPSHOT[k]), norm(probe.enCopies[k]), k)
  check('6 english', `the new landing's English copy objects read exactly as before (${Object.keys(EN_SNAPSHOT).length} objects)`, !diffs.length, diffs)
  return probe
}

// Locales from lib/i18n/locales.ts (the one place they are written)
async function probeLocales() {
  const src = fs.readFileSync(path.join(REPO, 'lib/i18n/locales.ts'), 'utf8')
  const list = name => JSON.parse(src.match(new RegExp(`export const ${name}[^=]*= (\\[[^\\]]*\\])`))[1].replace(/'/g, '"'))
  return { LOCALES: list('LOCALES'), LANGUAGE_BASES: list('LANGUAGE_BASES') }
}

// The real registry and copy builders, bundled with esbuild and run in Node: every locale's resolved landingNew, every locale's copy
// objects, the English ones, and the English word list (every en-GB message value).
async function runProbe(LOCALES) {
  const esbuild = require(path.join(REPO, 'node_modules/esbuild'))
  const entry = path.join(OUT, 'probe-entry.ts'), out = path.join(OUT, 'probe.cjs')
  fs.writeFileSync(entry, `
import { messagesOf } from '@/lib/i18n/registry'
import '@/lib/i18n/catalog/landingNew'
import { HERO_COPY, heroCopyFor } from '@/components/public/landing/hero-copy'
import { WHAT_IT_DOES_COPY, whatItDoesCopyFor } from '@/components/public/landing/what-it-does-copy'
import { CHALKBOARD_COPY, chalkboardCopyFor } from '@/components/public/landing/chalkboard-copy'
import { ORDERING_COPY, orderingCopyFor } from '@/components/public/landing/ordering-copy'
import { MORE_BUILT_IN_COPY, moreBuiltInCopyFor } from '@/components/public/landing/more-built-in-copy'
import { CLOSING_COPY, closingCopyFor } from '@/components/public/landing/closing-copy'
import { UPLOAD_POPUP_COPY, uploadPopupCopyFor } from '@/components/public/landing/upload-popup-copy'
import { LANDING_HEADER_COPY, landingHeaderCopyFor } from '@/components/public/landing/landing-header-copy'
import { FEATURES_TABLE_COPY, featuresTableCopyFor } from '@/components/public/landing/features-table-copy'
import { featureStripCopyFor } from '@/components/public/landing/FeatureStrip'
import enGB from '@/messages/en-GB.json'
const LOCALES: string[] = ${JSON.stringify(LOCALES)}
const merged: Record<string, unknown> = {}, copies: Record<string, unknown> = {}
for (const l of LOCALES) {
  merged[l] = (messagesOf(l, ['landingNew']) as Record<string, unknown>).landingNew
  copies[l] = { hero: heroCopyFor(l), does: whatItDoesCopyFor(l), chalkboard: chalkboardCopyFor(l), ordering: orderingCopyFor(l), more: moreBuiltInCopyFor(l),
    closing: closingCopyFor(l), upload: uploadPopupCopyFor(l), header: landingHeaderCopyFor(l), features: featuresTableCopyFor(l, 3), strip: featureStripCopyFor(l) }
}
const words = new Set<string>()
const walk = (o: unknown) => { if (typeof o === 'string') { for (const w of o.toLowerCase().match(/[a-z]{3,}/g) || []) words.add(w) } else if (o && typeof o === 'object') for (const v of Object.values(o)) walk(v) }
walk(enGB)
process.stdout.write(JSON.stringify({ merged, copies, englishWords: [...words],
  enCopies: { HERO_COPY, WHAT_IT_DOES_COPY, CHALKBOARD_COPY, ORDERING_COPY, MORE_BUILT_IN_COPY, CLOSING_COPY, UPLOAD_POPUP_COPY, LANDING_HEADER_COPY, FEATURES_TABLE_COPY, FEATURE_STRIP_COPY: featureStripCopyFor('en-GB') } }))
`)
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: out, absWorkingDir: REPO, tsconfig: path.join(REPO, 'tsconfig.json'),
    loader: { '.css': 'empty', '.png': 'empty', '.svg': 'empty', '.jpg': 'empty', '.webp': 'empty' }, jsx: 'automatic', logLevel: 'error', external: ['next/*', 'react', 'react-dom'] })
  const json = require('child_process').execFileSync(process.execPath, [out], { env: { ...process.env, NODE_PATH: path.join(REPO, 'node_modules') }, maxBuffer: 1 << 28 }).toString()
  const probe = JSON.parse(json)
  fs.writeFileSync(path.join(OUT, 'copies.json'), JSON.stringify(probe.copies, null, 1))
  return probe
}

// 4 · string literals and JSX text in components/public/landing/ that read as English (≥ 2 English words, or one capitalised English
// word on its own), outside comments, imports, class names, data-/aria- attribute NAMES, CSS-ish values and object keys.
function scanComponents(englishWords) {
  const ts = require(path.join(REPO, 'node_modules/typescript'))
  const E = new Set(englishWords)
  const CODEY = new Set(['px', 'rem', 'auto', 'none', 'ltr', 'rtl', 'true', 'false', 'button', 'img', 'dialog', 'polite', 'presentation', 'hidden', 'visible', 'block', 'flex', 'grid', 'inline', 'absolute', 'relative', 'fixed', 'sticky', 'center', 'start', 'end', 'left', 'right', 'top', 'bottom', 'smooth', 'instant', 'reduce', 'forwards', 'both', 'linear', 'ease', 'transform', 'opacity', 'width', 'height', 'image', 'text', 'submit', 'file', 'email', 'radio', 'radiogroup', 'region', 'list', 'listitem', 'navigation', 'main', 'complementary', 'contentinfo', 'banner', 'heading', 'link', 'menu', 'menuitem', 'tab', 'tablist', 'tabpanel', 'status', 'alert', 'group', 'off', 'eager', 'lazy', 'async', 'sync', 'noopener', 'noreferrer', 'blank', 'self', 'post', 'get', 'json', 'application', 'content', 'type', 'nofollow', 'round', 'currentcolor', 'evenodd', 'nonzero', 'butt', 'square', 'miter', 'bevel', 'mouse', 'touch', 'pen', 'idle', 'error', 'phase', 'photo', 'paste', 'open', 'close', 'closed', 'ready', 'new', 'cooking', 'confirmed', 'package', 'tag', 'lock', 'printer', 'users', 'trending', 'calendar', 'check', 'shield', 'laptop', 'tablet', 'phone', 'card', 'machine', 'selected', 'full', 'strike', 'tick', 'dot', 'roll', 'question', 'reply', 'paused', 'slot', 'dev', 'net', 'nav', 'more', 'what', 'does', 'hero', 'chalkboard', 'closing', 'pricing', 'testimonial', 'ordering', 'getting', 'going', 'strip', 'feature', 'footer', 'header', 'site', 'look', 'landing', 'section', 'try', 'help', 'login', 'home', 'features', 'contact', 'general', 'uploading', 'reading', 'building', 'done', 'failed', 'cream', 'navy', 'orange', 'white', 'brand', 'accent', 'mono', 'serif', 'sans', 'caveat', 'regular', 'bold', 'italic', 'normal', 'nowrap', 'wrap', 'scroll', 'clip', 'contain', 'cover', 'fill', 'stretch', 'baseline', 'middle', 'pointer', 'default', 'focus', 'hover', 'active', 'checked', 'disabled', 'pressed', 'expanded', 'current', 'page', 'step', 'location', 'date', 'time', 'true', 'mixed'])
  const hits = []
  for (const f of fs.readdirSync(path.join(REPO, 'components/public/landing')).filter(f => /\.(ts|tsx)$/.test(f)).sort()) {
    const src = fs.readFileSync(path.join(REPO, 'components/public/landing', f), 'utf8')
    const sf = ts.createSourceFile(f, src, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const englishOf = (text) => {
      const words = (text.match(/[A-Za-z][a-z]{2,}/g) || [])
      const eng = words.filter(w => E.has(w.toLowerCase()) && !CODEY.has(w.toLowerCase()))
      if (eng.length >= 2 && /\s/.test(text.trim())) return true
      return eng.length === 1 && words.length === 1 && /^[A-Z][a-z]+[.!?]?$/.test(text.trim()) && !/[-_/#.:(]/.test(text.replace(/[.!?]$/, ''))
    }
    const visit = node => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return
      if (ts.isPropertyAssignment(node) && (ts.isStringLiteral(node.name) || ts.isIdentifier(node.name))) { visit(node.initializer); return }
      if (ts.isJsxAttribute(node)) {
        const n = node.name.getText(sf)
        if (/^(className|id|key|href|src|role|type|d|viewBox|fill|stroke|style|rel|target|lang|dir|sizes|accept|inputMode|autoComplete|data-.*|width|height|strokeWidth|strokeLinecap|strokeLinejoin|xmlns|loading|decoding|fetchPriority|htmlFor|name|method)$/.test(n)) return
      }
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(sf)
        if (/^(console\.|require$|import$|t$|tKeys$|tNew$|live$|order$|demo$|d$|oc$|o$|tRow$|tErr|translatorFor|useT|useTIn|querySelector|querySelectorAll|closest|getAttribute|setAttribute|removeAttribute|hasAttribute|addEventListener|removeEventListener|matchMedia|createElement|getPropertyValue|setProperty|new Error|Error$|fetch$|classList\.)/.test(callee) || /\.(querySelector|querySelectorAll|closest|getAttribute|setAttribute|toggleAttribute|addEventListener|removeEventListener|matchMedia|getPropertyValue|setProperty|startsWith|endsWith|includes|split|replace|test|markup|animate)$/.test(callee)) return
      }
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) {
        const text = ts.isJsxText(node) ? node.getText(sf).trim() : node.text
        if (text && englishOf(text)) hits.push({ file: f, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text })
      }
      if (ts.isTemplateExpression(node)) {
        const text = [node.head.text, ...node.templateSpans.map(s => s.literal.text)].join(' ')
        if (englishOf(text)) hits.push({ file: f, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text })
      }
      ts.forEachChild(node, visit)
    }
    visit(sf)
  }
  return hits
}

async function browserChecks(probe) {
  const pw = require(path.join(REPO, 'node_modules/playwright'))
  const { PNG } = require(path.join(REPO, 'node_modules/pngjs'))
  const browser = await pw.chromium.launch()
  const E = new Set(probe ? probe.englishWords : [])
  // words a page may show in any language: brands, the sample customers, dishes kept by design, units
  const ALWAYS = new Set(['hatchgrab', 'pizzeria', 'gusto', 'whatsapp', 'facebook', 'instagram', 'stripe', 'bella', 'pizza', 'bluetooth', 'sarah', 'mullins',
    'james', 'carter', 'emma', 'wilson', 'tom', 'davis', 'lisa', 'brown', 'ben', 'hughes', 'nadia', 'bogdan', 'pdf', 'ios', 'android', 'iphone', 'ipad', 'apple',
    'google', 'play', 'store', 'app', 'messenger', 'tiktok', 'online', 'margherita', 'pepperoni', 'halloumi'])
  const ownWords = loc => {
    const set = new Set()
    const chain = [loc]
    for (const l of chain) { const f = path.join(MSG, l + '.json'); if (fs.existsSync(f)) { const walk = o => { if (typeof o === 'string') { for (const w of o.toLowerCase().match(/[a-z]{3,}/g) || []) set.add(w) } else if (o && typeof o === 'object') Object.values(o).forEach(walk) }; walk(readJson(f)) } }
    return set
  }
  const ctxOf = (w, reducedMotion = 'reduce') => browser.newContext({ viewport: { width: w, height: w < 500 ? 900 : 1000 }, deviceScaleFactor: 1, reducedMotion })

  // the page's words: visible text, alt, aria-label, placeholder, title — inside the preview, not its dev toolbar
  const pageWords = () => {
    const root = document.querySelector('[data-dev-landing-preview]') || document.body
    const out = []
    // the frame's live footer stays in the DOM, hidden, under the preview's new one — only what is visible counts; the country picker lists
    // every country in its OWN language (by design), so it is not the page's language
    const skip = el => el.closest('[data-dev-toolbar], nextjs-portal, script, style, noscript, template, .cc') || !el.checkVisibility()
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = tw.nextNode(); n; n = tw.nextNode()) if (n.parentElement && !skip(n.parentElement) && n.nodeValue.trim()) out.push(n.nodeValue)
    for (const el of root.querySelectorAll('[alt],[aria-label],[placeholder],[title]')) if (!el.closest('[data-dev-toolbar], nextjs-portal, .cc') && el.checkVisibility()) for (const a of ['alt', 'aria-label', 'placeholder', 'title']) { const v = el.getAttribute(a); if (v) out.push(v) }
    for (const el of document.querySelectorAll('[role="dialog"]')) if (!el.closest('.cc')) { const tw2 = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); for (let n = tw2.nextNode(); n; n = tw2.nextNode()) if (n.nodeValue.trim()) out.push(n.nodeValue); for (const e of el.querySelectorAll('[aria-label],[placeholder]')) for (const a of ['aria-label', 'placeholder']) { const v = e.getAttribute(a); if (v) out.push(v) } }
    return out
  }
  const layoutProblems = () => {
    const vw = document.documentElement.clientWidth, out = { sideways: document.documentElement.scrollWidth - vw, outside: [], hyphenAuto: [], splitWords: [], hyphenBreaks: [] }
    const root = document.querySelector('[data-dev-landing-preview]') || document.body
    const inScroller = el => { for (let p = el.parentElement; p && p !== root; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && p.scrollWidth > p.clientWidth + 1) return true } return false }
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const el = n.parentElement
      if (!el || !n.nodeValue.trim() || el.closest('[data-dev-toolbar], nextjs-portal, script, style') || !el.checkVisibility()) continue
      const cs = getComputedStyle(el)
      if (cs.hyphens === 'auto' || cs.webkitHyphens === 'auto') out.hyphenAuto.push(n.nodeValue.trim().slice(0, 40))
      const r = document.createRange(); r.selectNodeContents(n)
      const rects = [...r.getClientRects()].filter(q => q.width > 0)
      const clipped = el.closest('[aria-hidden="true"]') || cs.position === 'absolute' && (parseFloat(cs.width) <= 1 || cs.clip !== 'auto')
      if (!clipped && rects.some(q => q.right > vw + 1 || q.left < -1) && !inScroller(el)) out.outside.push(n.nodeValue.trim().slice(0, 50))
      // a WORD SPLIT across two lines (an inserted hyphen or a mid-word break) — what landing-page-8 forbids: a run of letters whose first
      // and last letters sit on different lines
      // words are found with Intl.Segmenter in the page's language, so Thai (no spaces) is split into its dictionary words — the same
      // dictionary Chrome breaks Thai lines at; Chinese and Japanese text may break between any two characters by design (no hyphen is
      // ever drawn), so a Han / kana run is not a word that can be "split"
      const v = n.nodeValue
      const seg = new Intl.Segmenter(el.closest('[lang]')?.getAttribute('lang') || undefined, { granularity: 'word' })
      for (const m of seg.segment(v)) {
        if (!m.isWordLike || m.segment.length < 2 || /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(m.segment)) continue
        const a = document.createRange(); a.setStart(n, m.index); a.setEnd(n, m.index + 1)
        const b = document.createRange(); b.setStart(n, m.index + m.segment.length - 1); b.setEnd(n, m.index + m.segment.length)
        const ra = a.getClientRects()[0], rb = b.getClientRects()[0]
        if (ra && rb && Math.abs(ra.top - rb.top) > ra.height / 2) out.splitWords.push(m.segment)
      }
      // a line break at a REAL hyphen between two parts ("Online-|Bestellung") — allowed, listed
      for (let i = v.search(/\p{L}-\p{L}/u); i >= 0; i = (() => { const j = v.slice(i + 2).search(/\p{L}-\p{L}/u); return j < 0 ? -1 : i + 2 + j })()) {
        const a = document.createRange(); a.setStart(n, i + 1); a.setEnd(n, i + 2)
        const b = document.createRange(); b.setStart(n, i + 2); b.setEnd(n, i + 3)
        const ra = a.getClientRects()[0], rb = b.getClientRects()[0]
        if (ra && rb && Math.abs(ra.top - rb.top) > ra.height / 2) out.hyphenBreaks.push(v.slice(Math.max(0, i - 12), i + 12))
      }
    }
    return out
  }

  if (!BASELINE) {
    // ── 7 · the preview in every listed language ──
    for (const [seg, loc] of PREVIEW_LANGS) for (const w of [1440, 390]) {
      const scope = `7 preview ${w}`
      const ctx = await ctxOf(w), page = await ctx.newPage()
      await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true }) })
      await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
      await page.addStyleTag({ content: HIDE })
      const lang = await page.evaluate(() => document.querySelector('[data-dev-landing-preview]')?.getAttribute('lang'))
      await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 300) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) } window.scrollTo(0, 0) })
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(1500)
      const cls = await page.evaluate(() => window.__cls)
      const lay = await page.evaluate(layoutProblems)
      await page.screenshot({ path: path.join(OUT, 'screens', `preview-${loc}-${w}.png`), fullPage: true, animations: 'disabled' })
      // the upload pop-up
      await page.locator('[data-landing-cta]').first().click()
      await page.waitForSelector('[role="dialog"]', { timeout: 30000 }).catch(() => null)
      await page.waitForTimeout(1200)
      await page.screenshot({ path: path.join(OUT, 'screens', `popup-${loc}-${w}.png`), animations: 'disabled' })
      const popupLay = await page.evaluate(() => { const d = document.querySelector('[role="dialog"]'); return d ? { sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [...d.querySelectorAll('*')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).length } : null })
      const words = (await page.evaluate(pageWords)).join(' \n ')
      await ctx.close()
      const own = ownWords(loc)
      const leaks = [...new Set((words.match(/[A-Za-z][A-Za-z’']{2,}/g) || []).map(x => x.toLowerCase().replace(/[’']s$/, '')))]
        .filter(x => E.has(x) && !own.has(x) && !ALWAYS.has(x))
      note(scope, `${loc} leaks`, leaks)
      check(scope, `${loc} (/${seg}): the page is in ${loc}`, lang === loc, lang)
      check(scope, `${loc}: no English words on the page or in the upload pop-up (brands and sample data aside)`, leaks.length === 0, leaks)
      check(scope, `${loc}: no sideways scroll (${lay.sideways}px), no visible text outside the viewport`, lay.sideways <= 0 && !lay.outside.length, lay.outside.slice(0, 8))
      check(scope, `${loc}: the upload pop-up opens and fits`, !!popupLay && popupLay.sideways <= 0 && popupLay.wide === 0, popupLay)
      check(scope, `${loc}: no word split across two lines (no hyphenation), hyphens:auto on no visible text`, !lay.splitWords.length && !lay.hyphenAuto.length, { split: lay.splitWords.slice(0, 8), auto: lay.hyphenAuto.slice(0, 6) })
      if (lay.hyphenBreaks.length) note(scope, `${loc} breaks at a real hyphen (allowed)`, lay.hyphenBreaks)
      check(scope, `${loc}: CLS ${cls.toFixed(4)}`, cls === 0, cls)
    }

    // ── 9 · the testimonial; 10 · the bands alternate ──
    for (const [seg, loc] of [['uk', 'en-GB'], ['us', 'en-US'], ['de', 'de-DE'], ['fr', 'fr-FR'], ['ae', 'ar-AE']]) {
      const ctx = await ctxOf(1440), page = await ctx.newPage()
      await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
      const r = await page.evaluate(() => {
        const t = document.querySelector('[data-hg-section="testimonial"]')
        const bg = el => { for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c } return 'none' }
        const order = [...document.querySelectorAll('[data-hg-section]')].map(e => ({ id: e.getAttribute('data-hg-section'), bg: bg(e) }))
        return { shown: !!t && t.getBoundingClientRect().height > 50, text: t ? t.innerText.slice(0, 160) : null, order }
      })
      await ctx.close()
      check('9 testimonial', `new landing ${seg} (${loc}): the testimonial is shown`, r.shown, r.text)
      note('9 testimonial', `new landing ${seg}`, r.text)
      if (['uk', 'us', 'de'].includes(seg)) {
        note('10 bands', seg, r.order)
        const same = r.order.slice(1).map((s, i) => [r.order[i], s]).filter(([a, b]) => a.bg === b.bg && ['testimonial', 'pricing', 'closing', 'chalkboard'].includes(b.id))
        check('10 bands', `new landing ${seg}: chalkboard → testimonial → pricing → closing alternate (${r.order.map(o => o.id + ':' + o.bg).join(' · ')})`, same.length === 0, same)
      }
    }
    for (const [seg, want] of [['uk', true], ['us', false], ['de', false], ['fr', false], ['ae', false]]) {
      const ctx = await ctxOf(1440), page = await ctx.newPage()
      await page.goto(`${H}/${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
      const has = await page.evaluate(() => document.body.innerText.includes('Pizzeria Gusto') || !!document.querySelector('img[alt="Pizzeria Gusto"]'))
      await ctx.close()
      check('9 testimonial', `live landing /${seg}: the testimonial ${want ? 'shown' : 'not shown'} (GB only, as before)`, has === want, has)
    }
  }

  // ── 8 · the live pages, pixel for pixel ──
  const diffAll = (a, c) => { if (a.width !== c.width || a.height !== c.height) return -1; let d = 0; for (let i = 0; i < a.data.length; i += 4) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) d++; return d }
  for (const [name, p] of LIVE_PAGES) for (const w of [1440, 390]) {
    const ctx = await ctxOf(w), page = await ctx.newPage()
    await page.goto(H + p, { waitUntil: 'networkidle', timeout: 300000 })
    await page.addStyleTag({ content: HIDE })
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 100)) } window.scrollTo(0, 0) })
    await page.evaluate(() => document.fonts.ready)
    // every image decoded first (a first baseline caught the footer's store badges half-loaded — report §5)
    await page.evaluate(() => Promise.all([...document.images].map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r }))))); await page.waitForTimeout(1200)
    const file = path.join(BASELINE ? BASE_DIR : path.join(OUT, 'screens'), `live-${name}-${w}.png`)
    await page.screenshot({ path: file, fullPage: true, animations: 'disabled' })
    await ctx.close()
    if (BASELINE) { console.log(`  baseline ${p} ${w}`); continue }
    const ref = path.join(BASE_DIR, `live-${name}-${w}.png`)
    const d = fs.existsSync(ref) ? diffAll(PNG.sync.read(fs.readFileSync(ref)), PNG.sync.read(fs.readFileSync(file))) : -2
    check(`8 live ${w}`, `${p}: identical to the baseline (${d} differing pixels)`, d === 0, d)
  }
  await browser.close()
}

;(async () => {
  if (BASELINE) {
    const fp = Object.fromEntries(localeFiles.map(l => [l, liveFingerprint(l)]))
    fs.writeFileSync(path.join(BASE_DIR, 'live-key-fingerprints.json'), JSON.stringify(fp, null, 1))
    console.log(`fingerprints: ${localeFiles.length} message files`)
    await browserChecks(null)
    console.log(`baseline written to ${BASE_DIR}`)
    return
  }
  const probe = await staticChecks()
  if (!STATIC_ONLY) await browserChecks(probe)
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ failed, results, evidence }, null, 1))
  const total = Object.values(results).flat().length
  console.log(`\nlanding-i18n-1: ${total - failed}/${total} passed, ${failed} failed — ${path.join(OUT, 'checks.json')}`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
