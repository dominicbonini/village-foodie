#!/usr/bin/env node
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
// scripts/landing-i18n-2-check.cjs — landing-i18n-2 (10 December 2026, docs/landing-i18n-2-report.md)
// The strings added or changed since landing-i18n-1 started, translated through the same namespace (`landingNew`, messages/<locale>.json)
// and wired in: the queue photo's alt (ordering.queuePhotoAlt), the Features trial note without its 🎁 (features.trialLine), the phone-only
// Features name "Messenger & Instagram replies" (features.phoneRow.messenger_instagram_replies); plus the Russian 320px fix on the new
// landing. On the RUNNING dev server (it never starts one): B default http://localhost:3000 (/dev/landing-preview), H default
// http://hatchgrab.localhost:3000 (the marketing pages; the "new look" switch is the dev cookie hg-look=new). Evidence → $OUT (default
// <tmp>/landing-i18n-2), outside the repository on purpose.
//
//   node scripts/landing-i18n-2-check.cjs            every check below; exit 1 on any failure
//   … --static                                       only the checks that need no browser (1–6)
//   … --live                                         1–6 and the live pages (9) only
//
// Reference captures (made BEFORE either translation round touched anything):
//   $I18N1_BASELINE (default <tmp>/landing-i18n-1/baseline) — landing-i18n-1's live captures + the message files' live-key fingerprints;
//   docs/site-look-1/baseline/ — site-look-1's switch-OFF captures of the marketing pages.
//
// FAILS when:
//   1 · a NEW key (NEW_KEYS) — or any other landingNew key — is missing or empty in any locale (resolved as the site resolves it), or a
//       language base's own file lacks one;
//   2 · a value equals the English in a non-English locale, unless it is a listed same-word;
//   3 · a placeholder, plural argument or <o> tag differs from en-GB in any locale file (ICU-parsed);
//   4 · English is left hard-coded in the new landing (components/public/landing/) or the new-look marketing components
//       (components/landing/MarketingFrame.tsx, app/(public)/(site)/features/page.tsx), outside the listed EXCEPTIONS;
//   5 · any message file's LIVE keys (outside landingNew) differ from landing-i18n-1's baseline fingerprints;
//   6 · the new keys are not wired in: the copy objects do not read them (every locale), or the English copy objects differ from
//       EN_EXPECTED (landing-i18n-1's English, with this round's two intended changes);
//   7 · [Chromium 1440 / 390] /dev/landing-preview in de, fr, es, pt-BR, ja, ar, he, th (upload pop-up open): English words (brands and
//       sample data aside), the ordering photo's alt not the language's queuePhotoAlt, sideways scroll / text outside the viewport, a word
//       split across lines or hyphens:auto; and ru (ru-KZ, /kg) at 320 — no sideways scroll, nothing outside the viewport, no split word;
//   8 · [Chromium 1440 / 390] /<country>/features with the switch ON in the same eight languages: English words, the trial note not the
//       language's trialLine (or with an emoji), the phone Messenger row not the language's phoneRow name or over two lines at 390,
//       sideways scroll / text outside the viewport, a split word or hyphens:auto;
//   9 · [Chromium 1440 / 390] with the switch OFF, a live page in uk, de or ar differs by one pixel from its reference capture.
const fs = require('fs'); const path = require('path'); const os = require('os')
const REPO = path.resolve(__dirname, '..')
const B = process.env.B || 'http://localhost:3000'
const H = process.env.H || 'http://hatchgrab.localhost:3000'
const OUT = process.env.OUT || path.join(os.tmpdir(), 'landing-i18n-2')
const BASE1 = process.env.I18N1_BASELINE || path.join(os.tmpdir(), 'landing-i18n-1', 'baseline')
const BASE_SL1 = path.join(REPO, 'docs/site-look-1/baseline')
const STATIC_ONLY = process.argv.includes('--static'), LIVE_ONLY = process.argv.includes('--live')
fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true })

const results = {}, evidence = {}
let failed = 0
const check = (scope, name, ok, detail) => {
  (results[scope] ||= []).push({ name, ok: !!ok, ...(detail !== undefined ? { detail } : {}) })
  if (!ok) failed++
  console.log(`  ${ok ? '✓' : '🔴'} [${scope}] ${name}${!ok && detail !== undefined ? ` — ${JSON.stringify(detail).slice(0, 900)}` : ''}`)
}
const note = (scope, key, value) => { (evidence[scope] ||= {})[key] = value }
const flat = (o, p = '', r = {}) => { for (const [k, v] of Object.entries(o || {})) { if (v && typeof v === 'object') flat(v, p + k + '.', r); else r[p + k] = v } return r }
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'))
const MSG = path.join(REPO, 'messages')
const localeFiles = fs.readdirSync(MSG).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.slice(0, -5)).sort()
const liveFingerprint = loc => { const d = readJson(path.join(MSG, loc + '.json')); delete d.landingNew; return require('crypto').createHash('sha256').update(JSON.stringify(d)).digest('hex') }

// ── this round's keys ──
const NEW_KEYS = ['ordering.queuePhotoAlt', 'features.trialLine', 'features.phoneRow.messenger_instagram_replies']
// ── the pages: the brief's eight languages; ru (ru-KZ via /kg — no plain "ru" in the project) at 320 on the new landing ──
const LANGS = [['de', 'de-DE'], ['fr', 'fr-FR'], ['es', 'es-ES'], ['br', 'pt-BR'], ['jp', 'ja-JP'], ['ae', 'ar-AE'], ['il', 'he-IL'], ['th', 'th-TH']]
// ── 9 · the live pages with a reference capture made before either round (uk, de, ar) ──
const LIVE_PAGES = [
  ['/uk', BASE1, 'live-uk-landing'], ['/uk/features', BASE1, 'live-uk-features'], ['/uk/faq', BASE1, 'live-uk-faq'], ['/contact', BASE1, 'live-contact'],
  ['/uk/compare', BASE_SL1, 'compare'], ['/about', BASE_SL1, 'about'], ['/terms', BASE_SL1, 'terms'], ['/privacy', BASE_SL1, 'privacy'],
  ['/country-terms', BASE_SL1, 'country-terms'], ['/uk/comparison/food-truck-ordering-system', BASE_SL1, 'comparison'],
  ['/de', BASE1, 'live-de-landing'], ['/de/features', BASE1, 'live-de-features'], ['/de/terms', BASE_SL1, 'de-terms'],
  ['/ae', BASE1, 'live-ae-landing'], ['/ae/features', BASE1, 'live-ae-features']]
const HIDE = 'nextjs-portal,[data-dev-toolbar]{display:none!important} html{scroll-behavior:auto!important}'

// ── 4 · the files scanned for hard-coded English, and the English allowed to stay (dev-only tools, sample data, brands) ──
const SCAN_FILES = [...fs.readdirSync(path.join(REPO, 'components/public/landing')).filter(f => /\.(ts|tsx)$/.test(f)).sort().map(f => 'components/public/landing/' + f),
  'components/landing/MarketingFrame.tsx', 'app/(public)/(site)/features/page.tsx']
const EXCEPTIONS = {
  'landing-sections.ts': ['*dev preview toolbar labels'],
  'SiteLookToggle.tsx': ['*dev toolbar'],
  'dev-glyph-samples.ts': ['*dev samples'],
  'dev-pseudo.ts': ['*dev pseudo-locale'],
  'pseudo-locale.ts': ['*dev pseudo-locale'],
  'hero-photo-credits.ts': ['*photo credits (not shown)'],
  'ordering-photo.ts': ['*photo credit (not shown)'],
  'TestimonialNew.tsx': ['Pizzeria Gusto'],
  'what-it-does-copy.ts': ['Facebook', 'Instagram'],
  // landing-local-1 (14 Dec 2026): the per-locale sample customers' names and the generated price levels (country names in comments)
  'sample-data.ts': ['*sample names per locale'],
  // landing-local-1: the dish-name fit's CSS selectors (text-fit.ts), not words
  'ChalkboardIsland.tsx': ['[class*="boardAt"] [class*="boardList"] li > span', '[class*="menuRows"] [class*="rowName"]', '[class*="__order"]'],
  'HeroIsland.tsx': ['[class*="addLabel"], [class*="addedLabel"]'],
  'sample-price-levels.ts': ['*generated data'],
}

// ── 2 · same-words (landing-i18n-1's list; this round adds none) ──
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

// ── 6 · the English the copy objects must read: landing-i18n-1's, with this round's two intended changes — FEATURES_TABLE_COPY.trialNote
// without the 🎁 (site-look-2) and FEATURES_TABLE_COPY.phoneRows (site-look-2 Decision 1B, now a key) ──
// landing-local-1 (14 Dec 2026): the UK's sample names are first name + initial now ("Sarah M."), and the chalkboard's dishes carry
// their prices formatted (boardPrice / cardPrice) — every sample figure comes from components/public/landing/sample-data.ts.
const EN_EXPECTED = {"HERO_COPY":{"pills":["Online ordering","Collection slots","Kitchen control"],"subtitle":"Let customers order ahead, choose collection times and help you stay in control — wherever you are.","devicesLabel":"A customer orders a Margherita on their phone and it appears on the kitchen tablet.","tablet":{"ordersTab":5,"counts":{"new":0,"confirmed":5,"done":8},"rows":[{"time":"17:15","name":"Sarah M.","items":"2 × Margherita","price":"£17.00","status":"ready"},{"time":"17:30","name":"James C.","items":"1 × Pepperoni","price":"£9.50","status":"cooking"},{"time":"17:45","name":"Emma W.","items":"1 × Veggie","price":"£9.00","status":"confirmed"},{"time":"18:00","name":"Tom D.","items":"2 × Margherita","price":"£17.00","status":"confirmed"},{"time":"18:15","name":"Lisa B.","items":"1 × Special","price":"£10.50","status":"confirmed"}],"newRow":{"time":"17:30","name":"Ben H.","items":"1 × Margherita","price":"£8.50","status":"new"}},"phone":{"clock":"9:41","network":"5G","truck":"Forno Lupo","today":"Today","hours":{"from":"17:00","to":"21:00"},"place":"Market Square","sections":[{"title":"Sides","items":[{"name":"Garlic bread","desc":"With mozzarella","price":"£4.50","image":"thumb-garlic-bread"}]},{"title":"Pizzas","items":[{"name":"Pepperoni","desc":"Spicy pepperoni, mozzarella","price":"£9.50","image":"thumb-pepperoni"},{"name":"Veggie","desc":"Peppers, onion, olives","price":"£9.00","image":"thumb-veggie"},{"name":"Special","desc":"Ham and mushroom","price":"£10.50","image":"thumb-special"},{"name":"Four cheese","desc":"Mozzarella, cheddar, blue, goat","price":"£9.50","image":"thumb-four-cheese"},{"name":"Margherita","desc":"Fresh tomato, mozzarella, basil","price":"£8.50","image":"thumb-margherita"}]}],"dish":{"name":"Margherita","desc":"Fresh tomato, mozzarella, basil","price":"£8.50","photoAlt":"Margherita pizza","slots":["17:15","17:30","17:45"],"placed":"Order placed ✓"}},"ticketItems":"1 × Margherita"},"WHAT_IT_DOES_COPY":{"eyebrow":"What it does","heading":[{"text":"Make "},{"text":"ordering","accent":true},{"text":" simple for your "},{"text":"customers","accent":true},{"text":".","accent":true}],"subtitle":"Give customers the freedom to browse your menu, place orders in advance and choose a collection time that works for them. HatchGrab makes ordering easier for customers and helps food truck owners manage service more smoothly.","times":{"title":"Customers choose collection times","text":"Customers order ahead and pick a collection time. Fewer queues, and food ready when they arrive.","slots":["17:15","17:30","17:45","18:00"]},"capacity":{"title":"Set your kitchen capacity","text":"Set how much you can cook at once, and how long it takes. Once a collection time is full, customers can’t pick it.","count":4,"minutes":10,"line":[{"count":true},{"text":"pizzas every"},{"minutes":true},{"text":"minutes"}]},"devices":{"title":"Works on any device","text":"Runs on the phone in your apron, the tablet on the counter, the laptop in the van — and the card machine you already take payment on.","labels":{"laptop":"Laptop","tablet":"Tablet","phone":"Phone","cardMachine":"Card machine"}},"social":{"title":"Automate your Facebook & Instagram posts","text":"Upload the design you already post on Facebook or Instagram. We’ll fill in your dates, places and times, ready to share — every week or every day.","post":{"truck":"Forno Lupo","when":"this week","rows":[{"date":"Tue 8 Dec","detail":"5–9pm · Market Square"},{"date":"Thu 10 Dec","detail":"12–3pm · Station Road"},{"date":"Sat 12 Dec","detail":"10am–2pm · Farmers’ Market"}]},"shareTo":"Share to","networks":["Facebook","Instagram"]},"whatsapp":{"title":"WhatsApp auto-⁠replies","question":"“Where are you tonight?”","reply":"Market Square, 5pm to 9pm. See you there!","text":"Your WhatsApp gets answered while you’re driving to the pitch or at the grill, using your own menu and schedule."},"noSignal":{"title":"No signal? Keep serving.","text":"If you lose signal, online ordering pauses automatically so customers can’t place orders you won’t see. Carry on taking orders with the iPhone, iPad and Android app.","paused":"Ordering paused","iconLabel":"Signal lost"},"sr":{"selected":"selected","full":"full"}},"CHALKBOARD_COPY":{"eyebrow":"INSTANT 60-SECOND CONVERSION","heading":"See your menu live before signing up for anything.","subtitle":"Don't type dishes one by one. Drop a photo of your menu right here.","drop":{"lead":"Drag your menu photo here"},"uploadButton":"Choose Photo","boardTitle":"MENU","cardTitle":"Your menu","orderButton":"Place order","photoLabel":"PHOTO","reading":"Reading your menu…","add":"Add","cameraLabel":"A phone photographs the chalkboard and shows it as a menu customers can order from","dishes":[{"board":"Classic Burger","card":"Classic Burger","price":12,"boardPrice":"£12","cardPrice":"£12.00"},{"board":"Loaded Fries","card":"Loaded Fries","price":8,"boardPrice":"£8","cardPrice":"£8.00"},{"board":"Taco Trio","card":"Taco Trio","price":10,"boardPrice":"£10","cardPrice":"£10.00"},{"board":"Corn Dog","card":"Corn Dog","price":6,"boardPrice":"£6","cardPrice":"£6.00"},{"board":"Halloumi Wrap","card":"Halloumi Wrap","price":9,"boardPrice":"£9","cardPrice":"£9.00"},{"board":"Onion Rings","card":"Onion Rings","price":5,"boardPrice":"£5","cardPrice":"£5.00"},{"board":"Churro Bites","card":"Churro Bites","price":6,"boardPrice":"£6","cardPrice":"£6.00"},{"board":"Milkshake","card":"Milkshake","price":5,"boardPrice":"£5","cardPrice":"£5.00"}]},"ORDERING_COPY":{"heading":[{"text":"Built for "},{"text":"food trucks,","accent":true},{"text":" not restaurants."}],"paragraph":"Most ordering systems assume a fixed address, reliable wifi and the same hours every week. You’re somewhere new every week, at different times, on patchy or no mobile coverage. HatchGrab was built for that.","photoAlt":"Customers queuing at a food truck’s serving window"},"MORE_BUILT_IN_COPY":{"heading":[{"text":"More than","accent":true},{"text":" just online ordering."}],"line":"Stock, events, staff and paperwork, all in one place.","cards":[{"icon":"package","title":"Stock control","text":"Set a count. Dishes sell out by themselves."},{"icon":"tag","title":"Meal deals & add-ons","text":"Bundle dishes and offer extras at checkout."},{"icon":"lock","title":"Private events & custom pricing","text":"Festival prices, plus a private ordering link for weddings and parties."},{"icon":"printer","title":"Ticket printing","text":"Print orders to your own Bluetooth or wired printer."},{"icon":"users","title":null,"text":"Everyone gets their own login. Every screen stays in sync."},{"icon":"trendingUp","title":"Profit & reports","text":"See what you made at each pitch. Reports ready for your accountant."},{"icon":"calendarCheck","title":"Automatic schedule imports","text":"We copy your dates from your website automatically. You just confirm."},{"icon":"shieldCheck","title":"Certificates & reminders","text":"Store your certificates. Get reminded before they expire."}],"link":"Explore all features →"},"CLOSING_COPY":{"heading":[{"text":"Try it with your "},{"text":"own menu","accent":true}],"line":"See your menu working in under 60 seconds. No signup. No card.","question":"Got a question?","questionLink":"Send us a message"},"UPLOAD_POPUP_COPY":{"lead":"See it as an ordering page in under 60 seconds.","modePhoto":"Photo or PDF","modePaste":"Paste text","modeLabel":"How to add your menu","choose":"Choose Photo","dragHere":"or drag it here","pastePlaceholder":"Paste your menu here — dishes and prices","emailNote":"We’ll email you your demo link.","privacy":"Privacy policy"},"LANDING_HEADER_COPY":{"help":"Help","menu":"Menu"},"FEATURES_TABLE_COPY":{"trialNote":"Your {months}-month free trial includes everything.","perMonth":"per month","soon":"Soon","hint":"Tap a feature to see what it does.","phoneRows":{"messenger_instagram_replies":"Messenger & Instagram replies"}},"FEATURE_STRIP_COPY":{"label":"What HatchGrab does","items":[{"heading":"Works on any device","line":"Phone, tablet, laptop or card machine"},{"heading":"Paid straight to you","line":"Card payments go to your own account"},{"heading":"Set up in minutes","line":"Snap your menu and start taking orders"},{"heading":"No signal? Keep serving","line":"Ordering pauses automatically"}]}}

async function staticChecks() {
  const ICU = require(path.join(REPO, 'node_modules/@formatjs/icu-messageformat-parser'))
  const en = flat(readJson(path.join(MSG, 'en-GB.json')).landingNew)
  const keys = Object.keys(en)
  note('static', 'keys', keys.length)
  const { LANGUAGE_BASES, LOCALES } = await probeLocales()
  const probe = await runProbe(LOCALES)

  // 1 · every key (this round's first), every locale
  for (const k of NEW_KEYS) check('1 keys', `en-GB has the new key landingNew.${k}`, typeof en[k] === 'string' && !!en[k].trim(), en[k])
  const missingNew = {}, missingAny = {}
  for (const loc of LOCALES) {
    const m = flat(probe.merged[loc] || {})
    const badNew = NEW_KEYS.filter(k => typeof m[k] !== 'string' || !m[k].trim()), bad = keys.filter(k => typeof m[k] !== 'string' || !m[k].trim())
    if (badNew.length) missingNew[loc] = badNew
    if (bad.length) missingAny[loc] = bad.slice(0, 12)
  }
  check('1 keys', `the ${NEW_KEYS.length} new keys resolve, non-empty, in all ${LOCALES.length} locales`, !Object.keys(missingNew).length, missingNew)
  check('1 keys', `all ${keys.length} landingNew keys resolve, non-empty, in all ${LOCALES.length} locales`, !Object.keys(missingAny).length, missingAny)
  const baseMiss = {}
  for (const loc of LANGUAGE_BASES) { const own = flat(readJson(path.join(MSG, loc + '.json')).landingNew || {}); const miss = keys.filter(k => typeof own[k] !== 'string' || !own[k].trim()); if (miss.length) baseMiss[loc] = miss.slice(0, 12) }
  check('1 keys', `all ${LANGUAGE_BASES.length} language bases carry every key (the new ones included) in their own file`, !Object.keys(baseMiss).length, baseMiss)

  // 2 · nothing left in English
  const sameList = {}, badSame = {}
  for (const loc of LOCALES) {
    if (/^en-/.test(loc)) continue
    const m = flat(probe.merged[loc] || {})
    const same = keys.filter(k => m[k] === en[k])
    if (same.length) sameList[loc] = same
    const bad = same.filter(k => !(SAME_WORDS[k] || []).includes(loc))
    if (bad.length) badSame[loc] = bad
  }
  note('2 english', 'same-words (value = English)', sameList)
  check('2 english', 'every non-English locale: no new key equals the English', !LOCALES.some(l => !/^en-/.test(l) && (sameList[l] || []).some(k => NEW_KEYS.includes(k))), Object.fromEntries(Object.entries(sameList).map(([l, v]) => [l, v.filter(k => NEW_KEYS.includes(k))]).filter(([, v]) => v.length)))
  check('2 english', 'every non-English locale: values equal to the English are listed same-words only', !Object.keys(badSame).length, badSame)

  // 3 · placeholders and markup (every landingNew value, every file)
  const shape = s => { const args = new Set(), tags = []; const walk = els => { for (const e of els) { if ([ICU.TYPE.argument, ICU.TYPE.number, ICU.TYPE.date, ICU.TYPE.time].includes(e.type)) args.add(e.value); if (e.type === ICU.TYPE.plural || e.type === ICU.TYPE.select) { args.add(e.value); for (const o of Object.values(e.options)) walk(o.value) } if (e.type === ICU.TYPE.tag) { tags.push(e.value); walk(e.children) } } }; walk(ICU.parse(s)); return [...args].sort().join(',') + ' | ' + tags.sort().join(',') }
  const enShape = Object.fromEntries(keys.map(k => [k, shape(en[k])]))
  let pairs = 0, newPairs = 0; const icuBad = []
  for (const loc of localeFiles) {
    const own = flat(readJson(path.join(MSG, loc + '.json')).landingNew || {})
    for (const [k, v] of Object.entries(own)) {
      pairs++; if (NEW_KEYS.includes(k)) newPairs++
      if (!(k in en)) { icuBad.push(`${loc} ${k}: not an en-GB key`); continue }
      let s; try { s = shape(v) } catch (e) { icuBad.push(`${loc} ${k}: ${e.message}`); continue }
      if (s !== enShape[k]) icuBad.push(`${loc} ${k}: ${s} ≠ ${enShape[k]}`)
    }
  }
  check('3 icu', `placeholders, plural arguments and <o> tags match en-GB (${pairs} values, ${newPairs} of them this round's)`, !icuBad.length, icuBad.slice(0, 20))
  // the trial line: the note's words without the 🎁, nothing else changed
  const emojiLeft = localeFiles.filter(l => { const f = (readJson(path.join(MSG, l + '.json')).landingNew || {}).features || {}; return f.trialLine && (/\p{Extended_Pictographic}/u.test(f.trialLine) || f.trialLine !== f.trialNote.replaceAll('🎁 ', '')) })
  check('3 icu', 'features.trialLine = features.trialNote without "🎁 " in every file that carries it, no emoji left', !emojiLeft.length, emojiLeft)

  // 4 · hard-coded English
  const hits = scanComponents(probe.englishWords)
  note('4 hard-coded', 'hits (all, including exceptions)', hits)
  const excused = h => { const l = EXCEPTIONS[h.file] || []; return l.some(x => x.startsWith('*')) || l.includes(h.text) }
  const unexcused = hits.filter(h => !excused(h))
  check('4 hard-coded', `no hard-coded English in the new landing or the new-look marketing components outside the listed exceptions (${SCAN_FILES.length} files; ${hits.length} literal(s) found, ${hits.length - unexcused.length} excused)`, unexcused.length === 0, unexcused.slice(0, 30))

  // 5 · live keys untouched
  const fpFile = path.join(BASE1, 'live-key-fingerprints.json')
  if (!fs.existsSync(fpFile)) check('5 live keys', `landing-i18n-1's baseline fingerprints exist (${fpFile})`, false)
  else {
    const fp = readJson(fpFile), changed = localeFiles.filter(l => fp[l] && fp[l] !== liveFingerprint(l)), extra = localeFiles.filter(l => !fp[l])
    check('5 live keys', `every message file's live keys (outside landingNew) identical to the baseline made before landing-i18n-1 (${Object.keys(fp).length} files)`, !changed.length && !extra.length, { changed, extra })
  }

  // 6 · wired in: every locale's copy reads the new keys; the English copy objects as expected
  const unwired = []
  for (const loc of LOCALES) {
    const m = flat(probe.merged[loc] || {}), c = probe.copies[loc]
    if (c.ordering.photoAlt !== m['ordering.queuePhotoAlt']) unwired.push(`${loc} ordering.photoAlt`)
    if (c.features.trialNote !== probe.trialLines[loc]) unwired.push(`${loc} features.trialNote`)
    if (c.features.phoneRows.messenger_instagram_replies !== m['features.phoneRow.messenger_instagram_replies']) unwired.push(`${loc} features.phoneRows`)
  }
  check('6 wired', `in all ${LOCALES.length} locales the copy reads queuePhotoAlt, trialLine (3 months) and the phone Messenger name`, !unwired.length, unwired.slice(0, 20))
  const merge = parts => parts.reduce((a, p) => { const l = a[a.length - 1]; if (l && !!l.accent === !!p.accent) l.text += p.text; else a.push({ ...p }); return a }, [])
  const norm = o => JSON.parse(JSON.stringify(o), (k, v) => (k === 'heading' && Array.isArray(v) ? merge(v) : v))
  const diffs = []
  const walk = (a, b, p) => { if (a === null || typeof a !== 'object') { if (a !== b) diffs.push(`${p}: ${JSON.stringify(a)} → ${JSON.stringify(b)}`); return } for (const k of new Set([...Object.keys(a), ...Object.keys(b || {})])) walk(a[k], (b || {})[k], p + '.' + k) }
  for (const k of Object.keys(EN_EXPECTED)) walk(norm(EN_EXPECTED[k]), norm(probe.enCopies[k]), k)
  check('6 wired', `the English copy objects read as landing-i18n-1 left them, with this round's two intended changes (${Object.keys(EN_EXPECTED).length} objects)`, !diffs.length, diffs)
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
import { landingNewT } from '@/components/public/landing/landing-new-words'
import enGB from '@/messages/en-GB.json'
const LOCALES: string[] = ${JSON.stringify(LOCALES)}
const merged: Record<string, unknown> = {}, copies: Record<string, unknown> = {}, trialLines: Record<string, string> = {}, trialLinesBy: Record<string, Record<number, string>> = {}
for (const l of LOCALES) {
  merged[l] = (messagesOf(l, ['landingNew']) as Record<string, unknown>).landingNew
  const tn = landingNewT(l); trialLines[l] = tn('features.trialLine', { months: 3 }); trialLinesBy[l] = {}
  for (let m = 1; m <= 24; m++) trialLinesBy[l][m] = tn('features.trialLine', { months: m })
  copies[l] = { hero: heroCopyFor(l), does: whatItDoesCopyFor(l), chalkboard: chalkboardCopyFor(l), ordering: orderingCopyFor(l), more: moreBuiltInCopyFor(l),
    closing: closingCopyFor(l), upload: uploadPopupCopyFor(l), header: landingHeaderCopyFor(l), features: featuresTableCopyFor(l, 3), strip: featureStripCopyFor(l) }
}
const words = new Set<string>()
const walk = (o: unknown) => { if (typeof o === 'string') { for (const w of o.toLowerCase().match(/[a-z]{3,}/g) || []) words.add(w) } else if (o && typeof o === 'object') for (const v of Object.values(o)) walk(v) }
walk(enGB)
process.stdout.write(JSON.stringify({ merged, copies, trialLines, trialLinesBy, englishWords: [...words],
  enCopies: { HERO_COPY, WHAT_IT_DOES_COPY, CHALKBOARD_COPY, ORDERING_COPY, MORE_BUILT_IN_COPY, CLOSING_COPY, UPLOAD_POPUP_COPY, LANDING_HEADER_COPY, FEATURES_TABLE_COPY, FEATURE_STRIP_COPY: featureStripCopyFor('en-GB') } }))
`)
  await esbuild.build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'cjs', outfile: out, absWorkingDir: REPO, tsconfig: path.join(REPO, 'tsconfig.json'),
    loader: { '.css': 'empty', '.png': 'empty', '.svg': 'empty', '.jpg': 'empty', '.webp': 'empty' }, jsx: 'automatic', logLevel: 'error', external: ['next/*', 'react', 'react-dom'] })
  const json = require('child_process').execFileSync(process.execPath, [out], { env: { ...process.env, NODE_PATH: path.join(REPO, 'node_modules') }, maxBuffer: 1 << 28 }).toString()
  const probe = JSON.parse(json)
  fs.writeFileSync(path.join(OUT, 'copies.json'), JSON.stringify(probe.copies, null, 1))
  return probe
}

// 4 · string literals and JSX text in SCAN_FILES that read as English (≥ 2 English words, or one capitalised English
// word on its own), outside comments, imports, class names, data-/aria- attribute NAMES, CSS-ish values and object keys.
function scanComponents(englishWords) {
  const ts = require(path.join(REPO, 'node_modules/typescript'))
  const E = new Set(englishWords)
  const CODEY = new Set(['px', 'rem', 'auto', 'none', 'ltr', 'rtl', 'true', 'false', 'button', 'img', 'dialog', 'polite', 'presentation', 'hidden', 'visible', 'block', 'flex', 'grid', 'inline', 'absolute', 'relative', 'fixed', 'sticky', 'center', 'start', 'end', 'left', 'right', 'top', 'bottom', 'smooth', 'instant', 'reduce', 'forwards', 'both', 'linear', 'ease', 'transform', 'opacity', 'width', 'height', 'image', 'text', 'submit', 'file', 'email', 'radio', 'radiogroup', 'region', 'list', 'listitem', 'navigation', 'main', 'complementary', 'contentinfo', 'banner', 'heading', 'link', 'menu', 'menuitem', 'tab', 'tablist', 'tabpanel', 'status', 'alert', 'group', 'off', 'eager', 'lazy', 'async', 'sync', 'noopener', 'noreferrer', 'blank', 'self', 'post', 'get', 'json', 'application', 'content', 'type', 'nofollow', 'round', 'currentcolor', 'evenodd', 'nonzero', 'butt', 'square', 'miter', 'bevel', 'mouse', 'touch', 'pen', 'idle', 'error', 'phase', 'photo', 'paste', 'open', 'close', 'closed', 'ready', 'new', 'cooking', 'confirmed', 'package', 'tag', 'lock', 'printer', 'users', 'trending', 'calendar', 'check', 'shield', 'laptop', 'tablet', 'phone', 'card', 'machine', 'selected', 'full', 'strike', 'tick', 'dot', 'roll', 'question', 'reply', 'paused', 'slot', 'dev', 'net', 'nav', 'more', 'what', 'does', 'hero', 'chalkboard', 'closing', 'pricing', 'testimonial', 'ordering', 'getting', 'going', 'strip', 'feature', 'footer', 'header', 'site', 'look', 'landing', 'section', 'try', 'help', 'login', 'home', 'features', 'contact', 'general', 'uploading', 'reading', 'building', 'done', 'failed', 'cream', 'navy', 'orange', 'white', 'brand', 'accent', 'mono', 'serif', 'sans', 'caveat', 'regular', 'bold', 'italic', 'normal', 'nowrap', 'wrap', 'scroll', 'clip', 'contain', 'cover', 'fill', 'stretch', 'baseline', 'middle', 'pointer', 'default', 'focus', 'hover', 'active', 'checked', 'disabled', 'pressed', 'expanded', 'current', 'page', 'step', 'location', 'date', 'time', 'true', 'mixed'])
  const hits = []
  for (const rel of SCAN_FILES) {
    const f = path.basename(rel), src = fs.readFileSync(path.join(REPO, rel), 'utf8')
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
  const E = new Set(probe.englishWords)
  // words a page may show in any language: brands, the sample customers and truck, dishes kept by design, plan and app names
  const ALWAYS = new Set(['hatchgrab', 'pizzeria', 'gusto', 'whatsapp', 'facebook', 'instagram', 'stripe', 'bella', 'pizza', 'bluetooth', 'sarah', 'mullins',
    'james', 'carter', 'emma', 'wilson', 'tom', 'davis', 'lisa', 'brown', 'ben', 'hughes', 'nadia', 'bogdan', 'pdf', 'ios', 'android', 'iphone', 'ipad', 'apple',
    'google', 'play', 'store', 'app', 'messenger', 'tiktok', 'online', 'margherita', 'pepperoni', 'halloumi', 'pro', 'village', 'foodie', 'square', 'sumup',
    'zettle', 'paypal', 'visa', 'mastercard'])
  const ownWords = loc => { const set = new Set(); const walk = o => { if (typeof o === 'string') { for (const w of o.toLowerCase().match(/[a-z]{3,}/g) || []) set.add(w) } else if (o && typeof o === 'object') Object.values(o).forEach(walk) }; walk(readJson(path.join(MSG, loc + '.json'))); return set }
  const leaksOf = (words, loc) => { const own = ownWords(loc); return [...new Set((words.match(/[A-Za-z][A-Za-z’']{2,}/g) || []).map(x => x.toLowerCase().replace(/[’']s$/, '')))].filter(x => E.has(x) && !own.has(x) && !ALWAYS.has(x)) }
  const ctxOf = async (w, { on = false } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 900 : 1000 }, deviceScaleFactor: 1, reducedMotion: 'reduce' })
    if (on) await ctx.addCookies([{ name: 'hg-look', value: 'new', url: H }, { name: 'hg-look', value: 'new', url: B }])
    return ctx
  }
  const walkPage = async page => {
    await page.addStyleTag({ content: HIDE })
    await page.evaluate(async () => { for (let y = 0; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise(r => setTimeout(r, 100)) } window.scrollTo(0, 0) })
    await page.evaluate(() => document.fonts.ready)
    // every VISIBLE image decoded (the preview keeps the live footer, hidden — its lazy images never load), at most 10 s
    await page.evaluate(() => Promise.race([new Promise(r => setTimeout(r, 10000)), Promise.all([...document.images].filter(i => i.checkVisibility()).map(i => (i.complete ? null : new Promise(r => { i.onload = i.onerror = r }))))]))
    await page.waitForTimeout(1200)
  }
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
  const layoutChecks = (scope, label, lay) => {
    check(scope, `${label}: no sideways scroll (${lay.sideways}px), no visible text outside the viewport`, lay.sideways <= 0 && !lay.outside.length, lay.outside.slice(0, 8))
    check(scope, `${label}: no word split across two lines (no hyphenation), hyphens:auto on no visible text`, !lay.splitWords.length && !lay.hyphenAuto.length, { split: lay.splitWords.slice(0, 8), auto: lay.hyphenAuto.slice(0, 6) })
    if (lay.hyphenBreaks.length) note(scope, `${label} breaks at a real hyphen (allowed)`, lay.hyphenBreaks)
  }

  // ── 7 · the new landing (preview) in the eight languages, and Russian at 320 ──
  if (!LIVE_ONLY) {
  for (const [seg, loc] of LANGS) for (const w of [1440, 390]) {
    const scope = `7 preview ${w}`
    const ctx = await ctxOf(w), page = await ctx.newPage()
    await page.goto(`${B}/dev/landing-preview?country=${seg}`, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    const lang = await page.evaluate(() => document.querySelector('[data-dev-landing-preview]')?.getAttribute('lang'))
    const alt = await page.evaluate(() => document.querySelector('[data-hg-section="ordering"] img')?.getAttribute('alt'))
    const lay = await page.evaluate(layoutProblems)
    await page.screenshot({ path: path.join(OUT, 'screens', `preview-${loc}-${w}.png`), fullPage: true, animations: 'disabled' })
    await page.locator('[data-landing-cta]').first().click()
    await page.waitForSelector('[role="dialog"]', { timeout: 30000 }).catch(() => null)
    await page.waitForTimeout(1000)
    const words = (await page.evaluate(pageWords)).join(' \n ')
    await ctx.close()
    const leaks = leaksOf(words, loc)
    note(scope, `${loc} leaks`, leaks)
    check(scope, `${loc} (/${seg}): the page is in ${loc}`, lang === loc, lang)
    check(scope, `${loc}: no English words on the page or in the upload pop-up (brands and sample data aside)`, !leaks.length, leaks)
    check(scope, `${loc}: the ordering photo's alt is the language's queuePhotoAlt`, alt === flat(probe.merged[loc])['ordering.queuePhotoAlt'], alt)
    layoutChecks(scope, loc, lay)
  }
  {
    const scope = '7 preview 320 (ru)'
    const ctx = await ctxOf(320), page = await ctx.newPage()
    await page.goto(`${B}/dev/landing-preview?country=kg`, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    const lang = await page.evaluate(() => document.querySelector('[data-dev-landing-preview]')?.getAttribute('lang'))
    const lay = await page.evaluate(layoutProblems)
    await page.screenshot({ path: path.join(OUT, 'screens', 'preview-ru-KZ-320.png'), fullPage: true, animations: 'disabled' })
    await ctx.close()
    check(scope, `ru-KZ (/kg): the page is in Russian`, lang === 'ru-KZ', lang)
    layoutChecks(scope, 'ru-KZ 320', lay)
  }

  // ── 8 · /<country>/features with the switch ON ──
  for (const [seg, loc] of LANGS) for (const w of [1440, 390]) {
    const scope = `8 features ${w}`
    const ctx = await ctxOf(w, { on: true }), page = await ctx.newPage()
    await page.goto(`${H}/${seg}/features`, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    const r = await page.evaluate(() => {
      const note = document.querySelector('[data-features-trial-note]')
      const name = document.querySelector('[data-compact-row="messenger_instagram_replies"] [class*="name"]')
      const lh = name ? parseFloat(getComputedStyle(name).lineHeight) : 0
      return { isNew: !!document.querySelector('[data-features-table="new"]'), note: note?.textContent ?? null, name: name?.textContent ?? null,
        lines: name && name.checkVisibility() ? Math.round(name.getBoundingClientRect().height / lh) : null }
    })
    const lay = await page.evaluate(layoutProblems)
    const words = (await page.evaluate(pageWords)).join(' \n ')
    await page.screenshot({ path: path.join(OUT, 'screens', `features-on-${loc}-${w}.png`), fullPage: true, animations: 'disabled' })
    await ctx.close()
    const m = flat(probe.merged[loc]), months = (r.note || '').match(/\d+/)?.[0]
    const leaks = leaksOf(words, loc)
    note(scope, `${loc}`, { ...r, leaks })
    check(scope, `${loc} (/${seg}/features, switch ON): the new table renders`, r.isNew)
    check(scope, `${loc}: no English words on the page (brands and sample data aside)`, !leaks.length, leaks)
    check(scope, `${loc}: the trial note is the language's trialLine, no emoji (“${r.note}”)`, !!r.note && !/\p{Extended_Pictographic}/u.test(r.note) && r.note === probe.trialLinesBy[loc]?.[months], { got: r.note, want: probe.trialLinesBy[loc]?.[months] })
    if (w === 390) {
      check(scope, `${loc}: the phone Messenger row reads the language's phoneRow name (“${r.name}”)`, r.name === m['features.phoneRow.messenger_instagram_replies'], r.name)
      check(scope, `${loc}: the Messenger row within two lines at 390 (${r.lines})`, r.lines !== null && r.lines <= 2, r.lines)
    }
    layoutChecks(scope, loc, lay)
  }

  }

  // ── 9 · the switch OFF: the live pages, pixel for pixel, against captures made before either round ──
  // A page that prints TODAY'S DATE (the comparison page's "Checked 9 December 2026" / "checked on 2026-12-09") differs from an older
  // reference there and only there: differing pixels inside a visible date's element (its line, +3px) are counted apart and allowed;
  // one pixel anywhere else fails.
  const diffAll = (a, c, dates) => {
    if (a.width !== c.width || a.height !== c.height) return { out: `size ${a.width}×${a.height} → ${c.width}×${c.height}`, inDates: 0 }
    const inDate = (x, y) => dates.some(r => x >= r.x - 3 && x <= r.x + r.w + 3 && y >= r.y - 3 && y <= r.y + r.h + 3)
    let out = 0, inDates = 0
    for (let i = 0, n = 0; i < a.data.length; i += 4, n++) if (a.data[i] !== c.data[i] || a.data[i + 1] !== c.data[i + 1] || a.data[i + 2] !== c.data[i + 2]) { if (inDate(n % a.width, Math.floor(n / a.width))) inDates++; else out++ }
    return { out, inDates }
  }
  const dateBoxes = () => {
    const re = /\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December) 20\d\d\b|\b20\d\d-\d\d-\d\d\b/g, out = []
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = tw.nextNode(); n; n = tw.nextNode()) for (const m of n.nodeValue.matchAll(re)) {
      if (!n.parentElement || !n.parentElement.checkVisibility()) continue
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length)
      // the date's whole line (its element): a date one digit longer moves the words after it ("· Evidence") along the line
      for (const q of [...r.getClientRects(), n.parentElement.getBoundingClientRect()]) out.push({ x: q.left + window.scrollX, y: q.top + window.scrollY, w: q.width, h: q.height, text: m[0] })
    }
    return out
  }
  for (const [p, dir, name] of LIVE_PAGES) for (const w of [1440, 390]) {
    const ctx = await ctxOf(w), page = await ctx.newPage()
    await page.goto(H + p, { waitUntil: 'networkidle', timeout: 300000 })
    await walkPage(page)
    const dates = await page.evaluate(dateBoxes)
    const file = path.join(OUT, 'screens', `live-${name}-${w}.png`)
    await page.screenshot({ path: file, fullPage: true, animations: 'disabled' })
    await ctx.close()
    const ref = path.join(dir, `${name}-${w}.png`)
    const d = fs.existsSync(ref) ? diffAll(PNG.sync.read(fs.readFileSync(ref)), PNG.sync.read(fs.readFileSync(file)), dates) : { out: `no reference ${ref}`, inDates: 0 }
    if (d.inDates) note(`9 live ${w}`, `${p} differs only inside today's date`, { pixels: d.inDates, dates: dates.map(r => r.text) })
    check(`9 live ${w}`, `${p} (switch OFF): identical to its reference capture (${d.out} differing pixels${d.inDates ? `; ${d.inDates} more inside the printed date — today's, not this round's` : ''})`, d.out === 0, d.out)
  }
  await browser.close()
}

;(async () => {
  const probe = await staticChecks()
  if (!STATIC_ONLY) await browserChecks(probe)
  fs.writeFileSync(path.join(OUT, 'checks.json'), JSON.stringify({ failed, results, evidence }, null, 1))
  const total = Object.values(results).flat().length
  console.log(`\nlanding-i18n-2: ${total - failed}/${total} passed, ${failed} failed — ${path.join(OUT, 'checks.json')}`)
  process.exit(failed ? 1 : 0)
})().catch(e => { console.error(e); process.exit(2) })
