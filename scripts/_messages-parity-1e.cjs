// scripts/_messages-parity-1e.cjs — messages-parity AREA for Language Phase 1e (the HatchGrab MARKETING surfaces: landing,
// /features, /compare, the plans PDF, nav and footers, contact, the legal chrome, the public truck page, the plan rows
// Billing shares): the words that moved into messages/en-GB.json, BEFORE against AFTER, and their US words.
//
// BEFORE is the phase's Step 0 commit (eb7ed44) in two forms:
//   • the SOURCE, at that commit, of every app/, components/ and lib/ file this phase changed, and
//   • what the marketing surfaces RENDERED there (scripts/fixtures/language-phase-1e-before/*.json.gz).
// AFTER is each message added since that commit, AS MOVED — a key whose en-GB text is a named GB fix is read at its
// as-moved text (scripts/fixtures/language-phase-1e-gb-moved.json).
//   1. every literal run of every such message (each select / plural branch on its own) is text the commit's source
//      carried; a run the commit BUILT from pieces is matched word by word instead and LISTED; a word that was not there fails;
//   2. a message with no values is a string the BEFORE surfaces rendered, or — on a path no fixture reaches — one the
//      commit's source held;
//   3. every en-US key added or changed since eb7ed44 exists in en-GB, differs from it, and takes the same arguments;
//      every GB fix takes the same arguments as the text it replaced — except where NAMED below;
//   4. the en-GB keys whose text differs between the frozen and the current words are exactly
//      scripts/fixtures/language-phase-1e-gb-named.json;
//   5. 🔴 a LEGAL key (quoting the law / data protection) has NO en-US override.
// ⚠️ The word pattern drops a trailing straight quote ("road'" is the word "road" at the end of a quoted string).
const fs = require('fs'); const path = require('path'); const zlib = require('zlib'); const { execSync } = require('child_process')
const REPO = path.resolve(__dirname, '..')
const { parse, TYPE } = require(path.join(REPO, 'node_modules/@formatjs/icu-messageformat-parser'))
const W = require('./_lp1e-words.cjs')
const BEFORE_REF = W.BEFORE_REF

function dropInterpolations(src) {
  let out = '', i = 0
  while (i < src.length) {
    if (src[i] === '$' && src[i + 1] === '{') {
      let d = 0, q = null
      for (i += 1; i < src.length; i++) {
        const c = src[i]
        if (q) { if (c === '\\') i++; else if (c === q) q = null; continue }
        if (c === "'" || c === '"' || c === '`') q = c
        else if (c === '{') d++
        else if (c === '}') { d--; if (d === 0) { i++; break } }
      }
    } else out += src[i++]
  }
  return out
}
const squash = s => s.replace(/\s+/g, ' ')
const joinConcats = s => s.replace(/(['"`])\s*\+\s*\1/g, '')
function variants(ast) {
  let out = [[]]
  const add = text => { for (const v of out) { if (v.length && typeof v[v.length - 1] === 'string') v[v.length - 1] += text; else v.push(text) } }
  const gap = () => { for (const v of out) v.push(null) }
  for (const el of ast) {
    if (el.type === TYPE.literal) add(el.value)
    else if ([TYPE.argument, TYPE.number, TYPE.date, TYPE.time, TYPE.pound].includes(el.type)) gap()
    else if (el.type === TYPE.tag) { gap(); const inner = variants(el.children); out = out.flatMap(v => inner.map(w => [...v, ...w, null])) }
    else if (el.type === TYPE.select || el.type === TYPE.plural) {
      const opts = Object.values(el.options).map(o => variants(o.value)).flat()
      out = out.flatMap(v => opts.map(w => [...v, null, ...w, null]))
      if (out.length > 64) out = out.slice(0, 64)
    }
  }
  return out
}
function args(ast, out = new Set()) {
  for (const el of ast) {
    if ([TYPE.argument, TYPE.number, TYPE.date, TYPE.time, TYPE.select, TYPE.plural].includes(el.type)) out.add(el.value)
    if (el.type === TYPE.tag) { out.add(`<${el.value}>`); args(el.children, out) }
    if (el.options) for (const o of Object.values(el.options)) args(o.value, out)
  }
  return out
}
const argsOf = s => { try { return [...args(parse(s))].sort().join(',') } catch { return null } }
const wordsOf = s => (s.match(/[A-Za-z][A-Za-z'’]*/g) || []).map(w => w.replace(/['’]+$/, ''))

/** GB fixes that change a message's ARGUMENTS on purpose: key → reason. */
const FIX_ARGS = {
  'compare.smallPrint.onTop': 'COMPARE’s content fix: "question 4" was stale; the number is the fee step’s own ({n} = STEP.fee, "question 5")',
  // ⚠️ RE-PINNED (US dress rehearsal fixes, 19 October 2026, docs/us-dress-rehearsal-fixes-report.md)
  'orderStatus.cancelledBody': 'US dress rehearsal fix (Finding 5): the card-refund sentence is a {card} select — dropped for a pay-at-the-truck order; every word as it was',
}
/** Moved messages whose words are NEW on purpose (a named change), so no eb7ed44 string carries them: key → reason. */
const NEW_WORDING = {
  // ⚠️ RE-PINNED (france-1, 22 October 2026): menuBadges.allergen.<id> names every allergen set's STORED label so a language can
  // show it in its own words (lib/allergen-label.ts; English shows the stored label and never reads these). The anz-1 / canada-1
  // labels below are newer than eb7ed44, so no eb7ed44 string carries them; each is its set's label verbatim (lib/allergens.ts).
  // ⚠️ RE-PINNED (france-1): planFeatures.cardRegion.<id> names each country row's card_fee_region_label (data, English by the
  // rows' convention) so a language can word it; English shows the stored label and never reads these. Newer than eb7ed44:
  'planFeatures.cardRegion.Australiancards': 'france-1: country_settings.card_fee_region_label "Australian cards", named for a language to word it',
  'planFeatures.cardRegion.NewZealandcards': 'france-1: country_settings.card_fee_region_label "New Zealand cards", named for a language to word it',
  'planFeatures.cardRegion.Canadiancards': 'france-1: country_settings.card_fee_region_label "Canadian cards", named for a language to word it',
  // ⚠️ RE-PINNED (europe-languages-1, 22 October 2026): Switzerland's row label "Swiss cards", named so German (de-CH) words it.
  'planFeatures.cardRegion.Swisscards': 'europe-languages-1: country_settings.card_fee_region_label "Swiss cards", named for a language to word it',
  'menuBadges.allergen.Barley': 'france-1: the stored allergen label "Barley" (lib/allergens.ts), named for a language to word it',
  'menuBadges.allergen.Addedsulphites': 'france-1: the stored allergen label "Added sulphites" (lib/allergens.ts), named for a language to word it',
  'menuBadges.allergen.Brazilnut': 'france-1: the stored allergen label "Brazil nut" (lib/allergens.ts), named for a language to word it',
  'menuBadges.allergen.Macadamia': 'france-1: the stored allergen label "Macadamia" (lib/allergens.ts), named for a language to word it',
  'menuBadges.allergen.Pinenut': 'france-1: the stored allergen label "Pine nut" (lib/allergens.ts), named for a language to word it',
  'menuBadges.allergen.Pistachio': 'france-1: the stored allergen label "Pistachio" (lib/allergens.ts), named for a language to word it',
  'menuBadges.allergen.Wheatandtriticale': 'france-1: the stored allergen label "Wheat and triticale" (lib/allergens.ts), named for a language to word it',
  'menuBadges.allergen.Glutenbarleyoatsrye': 'france-1: the stored allergen label "Gluten (barley, oats, rye)" (lib/allergens.ts), named for a language to word it',
  // ⚠️ RE-PINNED (US dress rehearsal fixes, 19 October 2026): the US Add / Edit event form's new State box.
  'manageScheduleEvent.statePlaceholder': 'US dress rehearsal fix (Finding 6): the State box\'s example, a two-letter state ("e.g. NJ")',
  // ⚠️ RE-PINNED (legal follow-ups, 19 October 2026, docs/legal-follow-ups-report.md): the outreach company footer and
  // the send block when no opt-out sentence is set up — both new words.
  'outreach.companyFooter': 'legal follow-ups item 1: the company footer on every outreach email ("Registered office")',
  'outreach.optOut.notSetUp': 'legal follow-ups item 1: no outreach email is sent without an opt-out sentence ("Templates tab’s Signature panel")',
  // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): the Manage page's guard when the plan catalogue did not load
  // (app/manage/[token]/page.tsx `!planCatalog`) — a new message, so no eb7ed44 string carries "Couldn’t".
  'manageShell.noPlans': 'plans-data-model Stage A: the Manage page cannot load the truck’s plan catalogue ("Couldn’t load this truck’s plan")',
  // ⚠️ RE-PINNED (plan-features-config, Stage A2, 20 October 2026): the order submit route refuses a pay-at-the-truck order
  // on a plan without Pay at Hatch (app/api/orders/submit/route.ts) — a new message (scripts/fixtures/plans-stage-a2-messages.json
  // `added`), so no eb7ed44 string carries "isn’t taking pay-at-the-truck orders".
  'errorsCustomer.pay_at_hatch_unavailable': 'plan-features-config Stage A2: a pay-at-the-truck order refused on a plan without Pay at Hatch ("isn’t taking pay-at-the-truck orders online")',
  // ⚠️ RE-PINNED (features-page-restore, 20 October 2026): /features' row descriptions are the pre-Stage-B
  // planFeatures.row.<id>.detail texts (c6c44c9e) restored verbatim — all rendered by eb7ed44's /features, so they pass as
  // moved — EXCEPT this one, EDITED on purpose: the first sentence only ("Will carry an additional charge (price to be
  // confirmed)." removed). Its text is held to exactly that below (RESTORED_EDITED), not just excused.
  'featuresPage.detail.sms_order_alerts': 'features-page-restore: the SMS row\'s pre-Stage-B description (c6c44c9e) cut to its first sentence ("Text customers automatically when their order’s ready.")',
  // ⚠️ RE-PINNED (anz-1, 21 October 2026): a NEW message — the card processor's dual-network debit notice, shown on an
  // Australian (AUD) checkout only (app/trucks/[slug]/order/page.tsx); its exact text is held by scripts/anz-1.cjs §7.
  'order.dualNetworkNotice': 'anz-1: the eftpos dual-network debit notice on Australian checkouts ("Notwithstanding the payment brand logo displayed …")',
  // ⚠️ RE-PINNED (ios-intl-1, 9 November 2026): the iOS camera permission prompt (NSCameraUsageDescription), added to the app's Info.plist
  // after eb7ed44 and now generated from messages (nativeShell.binary, scripts/ios/native-strings.cjs) — a NEW message, so no eb7ed44 string
  // carries "photograph your menu board". Its exact text is held by scripts/ios-intl-1.cjs (Info.plist's English = en-GB's).
  'nativeShell.binary.cameraUsage': 'ios-intl-1: the iOS camera permission prompt ("photograph your menu board, your dishes and other documents")',
  // ⚠️ RE-PINNED (allergen-card-country, 21 October 2026): two NEW messages — Manage's notice for a truck still saved as
  // "allergen card only" where its country does not allow it, and /api/manage's refusal of a change to it. Their exact
  // text and where they show are held by scripts/allergen-card-country.cjs §4 and §6.
  'manageMenu.allergens.cardNotAllowed': 'allergen-card-country: the Allergens card notice when card-only is not allowed in the truck\'s country ("An allergen card on its own can’t be used …")',
  'errorsManage.allergen_card_not_allowed': 'allergen-card-country: the refusal of a change to card-only where the country does not allow it ("Allergens must be shown against each dish …")',
  // ⚠️ RE-PINNED (address-formats-2, 21 October 2026): the address forms' labels by field variant (messages `address.*`).
  // The GB/US words moved from the `{style}` selects unchanged; THESE are the new variants' words — Ireland's Eircode, the
  // Australian/NZ suburb, Australia's "State or territory", Canada's province. Where each shows is held by
  // scripts/address-formats-2.cjs §3 (the IE / AU / NZ / CA forms) and the stage's record
  // (scripts/fixtures/address-formats-2-messages.json).
  'address.label.eircode': 'address-formats-2: the Eircode field label (Ireland)',
  'address.inSentence.eircode': 'address-formats-2: "Eircode" inside a sentence (the Places search box, the guessed-venue banner)',
  'address.withArticle.eircode': 'address-formats-2: "an Eircode" (the no-location banner, the postal-code warning)',
  'address.label.stateTerritory': 'address-formats-2: Australia\'s region label ("State or territory")',
  'address.label.province': 'address-formats-2: Canada\'s region label ("Province")',
  'address.label.suburb': 'address-formats-2: the suburb field label (Australia\'s locality, New Zealand\'s dependent locality)',
  'address.short.suburb': 'address-formats-2: "Suburb" in the import review and the Places editor',
  'address.tradeLabel.suburb': 'address-formats-2: "Suburb" on Where you trade (Australia)',
  'address.basedIn.suburb': 'address-formats-2: "Suburb you’re based in" at signup (Australia)',
  // ⚠️ RE-PINNED (canada-1, 22 October 2026, docs/canada-1-report.md): the plain refusal for a truck based in a region closed to
  // signups (Quebec, until HatchGrab is in French — data on the region, lib/address-formats.ts `signupClosed`). New words;
  // scripts/canada-1.cjs §6 holds where it shows and its exact text.
  // ⚠️ RE-PINNED (canada-2, 22 October 2026): the reason is now a select — 'language' (Quebec) or 'taxLines' (Saskatchewan and
  // Manitoba: "we’re adding separate GST and PST lines first", Dominic's words); scripts/canada-2.cjs §1 holds both sentences.
  'tradeArea.region_closed': 'canada-1 / canada-2: "Trucks based in {region} can’t sign up yet: HatchGrab isn’t available in {language} yet…" (Quebec) / "…: we’re adding separate GST and PST lines first…" (Saskatchewan, Manitoba)',
  // ⚠️ RE-PINNED (world-countries-5, 12 November 2026, docs/world-countries-5-report.md): the region-block refusal (Dominic's
  // approved sentence) and the country selector's five region buttons — new words; scripts/world-countries-5.cjs §2/§4 hold them.
  'tradeArea.region_blocked': 'world-countries-5: "Sorry, HatchGrab isn’t available in your region yet." (lib/region-blocks.ts)',
  'landingNav.country.regions.europe': 'world-countries-5: the country selector’s region button "Europe"',
  'landingNav.country.regions.americas': 'world-countries-5: the country selector’s region button "Americas"',
  'landingNav.country.regions.asiaPacific': 'world-countries-5: the country selector’s region button "Asia Pacific"',
  'landingNav.country.regions.middleEast': 'world-countries-5: the country selector’s region button "Middle East"',
  'landingNav.country.regions.africa': 'world-countries-5: the country selector’s region button "Africa"',
  // ⚠️ RE-PINNED (about-page, 22 October 2026, docs/about-page-report.md): the About page's words — new, Dominic's own (the brief,
  // verbatim); scripts/about-page.cjs holds each one's exact text and where it renders.
  'aboutPage.meta.description': 'about-page-2: the About page meta description (what HatchGrab builds; founded by Dominic Bonini)',
  'aboutPage.title': 'about-page-2: the About h1 ("Built around the way food trucks actually work")',
  'aboutPage.photoAlt': 'about-page: the founder photo alt ("{name}, founder of HatchGrab")',
  // ⚠️ RE-PINNED (about-page-2, 29 October 2026): Dominic's new About text — six paragraphs and a two-line signature;
  // scripts/about-page.cjs holds each one's exact text.
  'aboutPage.story.start': 'about-page-2: story paragraph 1 ("HatchGrab started with a simple observation…")',
  'aboutPage.story.villageFoodie': 'about-page-2: story paragraph 2 ("After creating Village Foodie, a directory…", plain text)',
  'aboutPage.story.fixedAddress': 'about-page-2: story paragraph 3 ("Yet much of the software… a fixed address.")',
  'aboutPage.story.change': 'about-page-2: story paragraph 4 ("HatchGrab was created to change that.")',
  'aboutPage.story.build': 'about-page-2: story paragraph 5 ("We build practical software specifically for food trucks…")',
  'aboutPage.story.focus': 'about-page-2: story paragraph 6 ("Our focus is simple…")',
  'aboutPage.signature': 'about-page-2: the signature ("<b>{name}</b><br></br>Founder, HatchGrab")',
  'aboutPage.company': 'about-page: the company line ("{company} · registered in England and Wales · company number {number} · registered office: {address}")',
  // ⚠️ RE-PINNED (world-countries-1, 1 November 2026, docs/world-countries-1-report.md): the eight new countries' stored
  // allergen labels (lib/allergens.ts JP / BR / CODEX), card-fee region labels (country_settings.card_fee_region_label), the
  // single-plan pricing banner, the trial popup when a finished trial keeps every feature, and the new address region labels —
  // all newer than eb7ed44, so no eb7ed44 string carries them.
  'menuBadges.allergen.Shrimp': 'world-countries-1: \"Shrimp\"',
  'menuBadges.allergen.Crab': 'world-countries-1: \"Crab\"',
  'menuBadges.allergen.Buckwheat': 'world-countries-1: \"Buckwheat\"',
  'menuBadges.allergen.Abalone': 'world-countries-1: \"Abalone\"',
  'menuBadges.allergen.Squid': 'world-countries-1: \"Squid\"',
  'menuBadges.allergen.Salmonroe': 'world-countries-1: \"Salmon roe\"',
  'menuBadges.allergen.Orange': 'world-countries-1: \"Orange\"',
  'menuBadges.allergen.Kiwifruit': 'world-countries-1: \"Kiwi fruit\"',
  'menuBadges.allergen.Beef': 'world-countries-1: \"Beef\"',
  'menuBadges.allergen.Salmon': 'world-countries-1: \"Salmon\"',
  'menuBadges.allergen.Mackerel': 'world-countries-1: \"Mackerel\"',
  'menuBadges.allergen.Soybean': 'world-countries-1: \"Soybean\"',
  'menuBadges.allergen.Chicken': 'world-countries-1: \"Chicken\"',
  'menuBadges.allergen.Banana': 'world-countries-1: \"Banana\"',
  'menuBadges.allergen.Pork': 'world-countries-1: \"Pork\"',
  'menuBadges.allergen.Peach': 'world-countries-1: \"Peach\"',
  'menuBadges.allergen.Yam': 'world-countries-1: \"Yam\"',
  'menuBadges.allergen.Apple': 'world-countries-1: \"Apple\"',
  'menuBadges.allergen.Gelatin': 'world-countries-1: \"Gelatin\"',
  'menuBadges.allergen.Chestnut': 'world-countries-1: \"Chestnut\"',
  'menuBadges.allergen.Naturallatex': 'world-countries-1: \"Natural latex\"',
  'menuBadges.allergen.Lactose': 'world-countries-1: \"Lactose\"',
  // ⚠️ RE-PINNED (world-countries-2, 1 November 2026): world-countries-1's bodyKeeps renamed bodyPaidEnd (Dominic's F1 wording:
  // "When your trial ends, {fallback} is {price} a month. We’ll be in touch before then to set up payment."), and Billing's two lines.
  'manageShell.trialPopup.bodyPaidEnd': 'world-countries-2: the trial popup where the trial-end plan has a monthly price ("…is {price} a month. We’ll be in touch before then to set up payment.")',
  'manageBilling.onTrialPaidEnd': 'world-countries-2: Billing on a trial whose end plan has a monthly price ("You have every feature. When your trial ends, {plan} is {price} a month…")',
  'manageBilling.noChargePaidEnd': 'world-countries-2: Billing\'s trial line there, without "billing only starts when you choose a plan"',
  // ⚠️ RE-PINNED (legal-languages-1, 1 November 2026): the app's first own 404 and error pages (app/not-found.tsx, app/error.tsx,
  // app/global-error.tsx) — until now Next's built-in English pages answered, so no eb7ed44 string carries these sentences.
  'errorPage.notFoundBody': 'legal-languages-1: the 404 page ("We couldn’t find that page. It may have moved, or the address may be mistyped.")',
  'errorPage.errorBody': 'legal-languages-1: the error page ("Sorry — this page didn’t load. Try again, or go back to the home page.")',
  'planFeatures.cardRegion.Braziliancards': 'world-countries-1: \"Brazilian cards\"',
  'planFeatures.cardRegion.Mexicancards': 'world-countries-1: \"Mexican cards\"',
  'planFeatures.cardRegion.Japanesecards': 'world-countries-1: \"Japanese cards\"',
  'planFeatures.cardRegion.Singaporecards': 'world-countries-1: \"Singapore cards\"',
  'planFeatures.cardRegion.HongKongcards': 'world-countries-1: \"Hong Kong cards\"',
  'planFeatures.cardRegion.Malaysiancards': 'world-countries-1: \"Malaysian cards\"',
  'planFeatures.cardRegion.Thaicards': 'world-countries-1: \"Thai cards\"',
  'planFeatures.cardRegion.UAEcards': 'world-countries-1: \"UAE cards\"',
  'pricing.banner.bodyOnly': 'world-countries-1: \"With {brand}, customers order ahead and pay when they collect, so you can take online ord',
  'address.label.prefecture': 'world-countries-1: \"Prefecture\"',
  'address.label.emirate': 'world-countries-1: \"Emirate\"',
  'address.label.region': 'world-countries-1: \"Region\"',
  // ⚠️ RE-PINNED (faq-1, 1 November 2026): the FAQ's three phrases — new words, written for {apps.sentence} / {apps.offline}
  // (lib/faq/live-values.ts) and checked against the native offline outbox (lib/native/orderGate.ts). English only until Dominic approves.
  'faq.phrases.appsSentence': 'faq-1: the apps sentence where the iPad and Android app are in the stores — new words',
  'faq.phrases.appsOffline': 'faq-1: what keeps working without signal where the apps are in the stores — new words',
  'faq.phrases.webOffline': 'faq-1: what needs a connection where they are not — new words',
  // ⚠️ RE-PINNED (faq-4, 2 November 2026): the footer's link to the FAQ's own page (/<country>/faq), only where it has content — new words.
  'landingFooter.faq': 'faq-4: "FAQ", the footer link to the FAQ page — new words',
}
// ⚠️ RE-PINNED (compare-de-1, 25 October 2026, docs/compare-de-1-report.md): the comparison page's words — a NEW namespace,
// `comparison` (the German page /de/vergleich/foodtruck-bestellsystem; German and the English base only,
// docs/i18n/scoped-namespaces.json). Every key in it is new wording, named here as a whole namespace;
// scripts/compare-de-1.cjs holds where each renders and what it says.
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of flatKeys(enGB.comparison || {}, 'comparison.')) NEW_WORDING[k] = 'compare-de-1: the German comparison page (a new namespace)'
}
// ⚠️ RE-PINNED (compare-suits-1, 6 November 2026, docs/compare-suits-1-report.md): "Which suits your food truck?" — a NEW
// namespace, `comparisonSuits` (every language base), generated answer patterns and the two methodology sentences. All new
// wording, named here as a whole namespace; scripts/compare-suits-1.cjs holds its rules and where it renders.
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of flatKeys(enGB.comparisonSuits || {}, 'comparisonSuits.')) NEW_WORDING[k] = 'compare-suits-1: "Which suits your food truck?" (a new namespace)'
}
// ⚠️ RE-PINNED (demo-2, 30 October 2026, docs/demo-2-report.md): the new demo's words — two NEW namespaces, `demoWalk`
// (the walkthrough: order page, kitchen, sheet/band) and `demoLinkEmail` (the "here is your demo" email), plus the upload
// modal's email step and the order page's walkthrough banner. All new wording; scripts/demo-2.cjs proves where each renders.
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const ns of ['demoWalk', 'demoLinkEmail']) for (const k of flatKeys(enGB[ns] || {}, `${ns}.`)) NEW_WORDING[k] = `demo-2: the new demo (${ns}, a new namespace)`
  for (const k of ['demoUpload.emailLabel', 'demoUpload.emailNote', 'demoUpload.marketing', 'demoUpload.emailInvalid']) NEW_WORDING[k] = 'demo-2: the upload modal email step'
  NEW_WORDING['demo.walkBanner'] = 'demo-2: the walkthrough banner on the demo order page'
}
// ⚠️ RE-PINNED (billing-2, 11 November 2026, docs/billing-2-report.md): Manage › Billing when billing is on, its notices and the
// billing emails — two NEW namespaces, `billing` and `emailBilling`. All new wording; scripts/billing-2.cjs proves where each shows.
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const ns of ['billing', 'emailBilling']) for (const k of flatKeys(enGB[ns] || {}, `${ns}.`)) NEW_WORDING[k] = `billing-2: Manage › Billing, its notices and emails (${ns}, a new namespace)`
}
// ⚠️ RE-PINNED (paperwork-1, 4 November 2026, docs/paperwork-1-report.md): Manage › Documents — a NEW namespace, `paperwork`
// (the tab, the AI's "Check the details", reminders, the organiser's page and both emails), its seven refusals
// (`errorsManage.paperwork_*`), the tab's label and the feature's name. All new wording; scripts/paperwork-1.cjs proves where each shows.
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of flatKeys(enGB.paperwork || {}, 'paperwork.')) NEW_WORDING[k] = 'paperwork-1: Manage › Documents (a new namespace)'
  for (const k of Object.keys(enGB.errorsManage || {}).filter(k => k.startsWith('paperwork_'))) NEW_WORDING[`errorsManage.${k}`] = 'paperwork-1: a Documents refusal'
  NEW_WORDING['manageShell.tabs.paperwork'] = 'paperwork-1: the Documents tab'
  NEW_WORDING['planPrompt.features.paperwork.name'] = 'paperwork-1: the feature\'s name in the plan prompt'
  NEW_WORDING['planPrompt.features.paperwork.many'] = 'paperwork-1: the feature\'s grammatical number in the plan prompt'
}
// ⚠️ RE-PINNED (features-list-1, 4 November 2026, docs/features-list-1-report.md): three new /features rows — their names and
// descriptions are new wording (scripts/features-list-1.cjs proves where each shows).
for (const id of ['documents_reminders', 'profit_per_event', 'accountant_reports']) {
  NEW_WORDING[`planFeatures.row.${id}.name`] = `features-list-1: the /features row's name (${id})`
  NEW_WORDING[`featuresPage.detail.${id}`] = `features-list-1: the /features row's description (${id})`
}
// ⚠️ RE-PINNED (costs-accounts-1, 4 November 2026, docs/costs-accounts-1-report.md): the item editor's "Cost to make" and its help,
// Reports' period presets, the "For your accountant" card and the two accountant CSVs' headers and cells (manageReports.presets /
// accounts / accountsCsv), and the cost refusal (errorsManage.cost_invalid). All new wording; scripts/costs-accounts-1.cjs proves
// where each shows, and that the English variants say "Pay at the truck" where en-GB says "Pay at Hatch" (35.ak-5).
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const part of ['presets', 'accounts', 'accountsCsv']) for (const k of flatKeys(enGB.manageReports?.[part] || {}, `manageReports.${part}.`)) NEW_WORDING[k] = `costs-accounts-1: Reports — ${part}`
  NEW_WORDING['manageMenu.item.costToMake'] = 'costs-accounts-1: the item editor\'s "Cost to make"'
  NEW_WORDING['manageMenu.item.costHelp'] = 'costs-accounts-1: the item editor\'s help under "Cost to make"'
  NEW_WORDING['errorsManage.cost_invalid'] = 'costs-accounts-1: the cost refusal'
}
// ⚠️ RE-PINNED (reviews-weather-1, 5 November 2026, docs/reviews-weather-1-report.md): the Google review request email and its
// unsubscribe confirmation — a NEW namespace, `emailReview`, all new wording (switched off; scripts/reviews-weather-1.cjs proves it).
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of flatKeys(enGB.emailReview || {}, 'emailReview.')) NEW_WORDING[k] = 'reviews-weather-1: the review request email (a new namespace)'
}
// ⚠️ RE-PINNED (allergen-kitchen-1, 13 November 2026, docs/allergen-kitchen-1-report.md): Dominic's approved wording for the "contains"
// per dish + "kitchen handles" model — NEW messages (the wizard's last page, the 10+ warning, the card page's info line, the Menu tab
// line, the customer pop-up's heading and note). Their exact en-GB / fr-FR text is held by scripts/allergen-kitchen-1.cjs §5.
for (const k of ['manageAllergens.wizard.recipeOnly', 'manageAllergens.wizard.tooMany', 'manageMenu.item.recipeOnly', 'manageMenu.item.tooMany',
  'manageAllergens.wizard.subtitle.kitchen', 'manageAllergens.kitchen.title', 'manageAllergens.kitchen.body', 'manageAllergens.kitchen.legendDishes',
  'manageAllergens.kitchen.legendAdded', 'manageAllergens.kitchen.customersSee', 'manageAllergens.kitchen.confirm', 'manageAllergens.cardUpload.blanketInfo',
  'manageMenu.allergens.kitchenLine', 'manageMenu.allergens.kitchenEdit', 'order.kitchenHeading', 'order.kitchenNote']) NEW_WORDING[k] = 'allergen-kitchen-1: Dominic\'s approved allergen wording'
// ⚠️ RE-PINNED (app-fixes-1, 14 November 2026, docs/app-fixes-1-report.md §1/§3): NEW messages — the reset flow's ways forward ("Log in",
// "Back to log in", "Send a new link"), /auth/callback's invalid-link sentence, the error page's "Back to dashboard" and its body, and the
// contained-section notice. Their en-GB / fr-FR text is held by scripts/app-fixes-1.cjs §5.
for (const k of ['auth.reset.logIn', 'auth.forgot.backToLogin', 'auth.reset.sendNewLink', 'auth.login.invalidLink', 'errorPage.backToDashboard',
  'errorPage.errorBodyDashboard', 'errorPage.sectionFailed']) NEW_WORDING[k] = 'app-fixes-1: the auth end states, the error page\'s way back, the section notice'
// ⚠️ RE-PINNED (events-overlap-2, 17 November 2026, docs/events-overlap-2-report.md): NEW messages — the dashboard's one-time approve /
// overlap / Start / switch questions, the event list's order count, "Needs approval" and "possible duplicate", the "Approve an event to
// take orders" line, the offline banner for a walk-up waiting on approval, and the walk-up / start / finish / keep refusals.
for (const k of ['kitchenModals.eventGate.approveTitle', 'kitchenModals.eventGate.overlapText', 'kitchenModals.eventGate.keep', 'kitchenModals.eventGate.approveAnyway',
  'kitchenModals.eventGate.plainText', 'kitchenModals.eventGate.approve', 'kitchenModals.eventGate.startTitle', 'kitchenModals.eventGate.startDetails',
  'kitchenModals.eventGate.switchTitle', 'kitchenModals.eventGate.switch', 'kitchenModals.picker.orders', 'kitchenModals.picker.needsApproval',
  'dashboard.eventBar.approveToTakeOrders', 'dashboard.toast.eventApproved', 'nativeShell.banner.notApproved',
  'errorsKitchen.event_not_approved', 'errorsKitchen.event_not_open', 'errorsManage.event_cannot_start', 'errorsManage.event_cannot_finish',
  'errorsManage.event_cannot_dismiss']) NEW_WORDING[k] = 'events-overlap-2: the dashboard\'s approved-only event flow'
// ⚠️ RE-PINNED (events-overlap-4, 17 November 2026, docs/events-overlap-4-report.md): the event picker's "Approved events" heading,
// the "Needs approval (n)" band's second line, the "Possible duplicate of {other}" line (replacing addOrder.possibleDuplicate, removed),
// and the approve question after "Keep". overlapText and picker.needsApproval were reworded in place (already named above).
for (const k of ['kitchenModals.eventGate.dismissedText']) NEW_WORDING[k] = 'events-overlap-4: the event picker\'s wording and emphasis'
// ⚠️ RE-PINNED (events-overlap-5, 17 November 2026, docs/events-overlap-5-report.md): the list grouped by date — the approval summary
// (plural), the duplicate sub-row labels; picker.needsApproval is now the "Needs approval" badge. Removed with -4's band and line:
// picker.approvedEvents, picker.needsApprovalNote, picker.possibleDuplicateOf.
for (const k of ['kitchenModals.picker.approvalSummary', 'kitchenModals.picker.approvalSummaryNote', 'kitchenModals.picker.duplicateSameTime',
  'kitchenModals.picker.duplicateOverlaps']) NEW_WORDING[k] = 'events-overlap-5: the event list grouped by date, duplicates under their event'
// ⚠️ RE-PINNED (events-overlap-6, 17 November 2026, docs/events-overlap-6-report.md): the date heading's event count.
NEW_WORDING['kitchenModals.picker.dayCount'] = 'events-overlap-6: each date heading counts its events'
// ⚠️ RE-PINNED (events-overlap-8, 17 November 2026, docs/events-overlap-8-report.md): the green badge on an approved event card.
NEW_WORDING['kitchenModals.picker.approved'] = 'events-overlap-8: the "Approved" badge on approved event cards'
// ⚠️ RE-PINNED (events-create-2, 17 November 2026, docs/events-create-2-report.md): "Create event now" on the dashboard — the
// create sheet, its two overlap questions, the toast, and three refusals (token-only callers, bad details, an overlap).
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of [...flatKeys(enGB.kitchenModals.createEvent || {}, 'kitchenModals.createEvent.'), 'errorsKitchen.sign_in_to_create',
    'errorsKitchen.event_details_invalid', 'errorsKitchen.event_overlaps']) NEW_WORDING[k] = 'events-create-2: "Create event now" on the dashboard'
}
// ⚠️ RE-PINNED (plans-everywhere-1, 19 November 2026, docs/plans-everywhere-1-report.md): the post-pay plan wording where our fee is
// billed monthly (country_billing billed_at_truck / billed_online) — Pay as you go's and Pro's fee lines, the plan table's fee row and
// the "How you pay us here" note.
for (const k of ['pricing.fee.feeOnlyMonthly', 'pricing.fee.includedMonthly', 'pricing.monthlyNote.atTruck', 'pricing.monthlyNote.online',
  'planTable.pay.feeMonthly']) NEW_WORDING[k] = 'plans-everywhere-1: post-pay plan wording in monthly-billed countries'
// ⚠️ RE-PINNED (france-vat-1, 24 November 2026, docs/france-vat-1-report.md): NEW messages — Manage › Payments' "No VAT" choice and
// "Other…", the "Item rates" row and popup, the item-rates refusal, the two finished-order refusals, and the accountant CSV's per-rate
// headers. Their en-GB text and every enabled base are held by scripts/france-vat-1.cjs §F (the list: scripts/_lp-france-vat-1.cjs).
for (const k of require('./_lp-france-vat-1.cjs').NEW_KEYS) NEW_WORDING[k] = 'france-vat-1: item rates, No VAT, the finished-order lock, per-rate CSV headers'
// ⚠️ RE-PINNED (france-records-1, 24 November 2026, docs/france-records-1-report.md): NEW messages — Manage › Settings › Business
// details and its refusals, Reports' "Daily totals by VAT rate (CSV)" and its file's words, and the accountant CSV's "Receipt no.".
// Their en-GB text and every enabled base are held by scripts/france-records-1.cjs §G (the list: scripts/_lp-france-records-1.cjs).
for (const k of require('./_lp-france-records-1.cjs').NEW_KEYS) NEW_WORDING[k] = 'france-records-1: business details, the daily-totals file, Receipt no.'
// ⚠️ RE-PINNED (till-pack-5-6, 25 November 2026, docs/till-pack-5-6-report.md): NEW messages — the till archive email (subject and body),
// Dominic's approved wording word for word; its en-GB text and every enabled base are held by scripts/till-pack-5-6.cjs.
for (const k of ['emailTillArchive.subject', 'emailTillArchive.body']) NEW_WORDING[k] = 'till-pack-5-6: the till archive email (Dominic\'s approved wording)'
/** ⚠️ RE-PINNED (features-page-restore, 20 October 2026): a restored message EDITED on purpose → [ref, the old key, how]:
 *  its en-GB text must be EXACTLY the old text so edited (here: the old text's first sentence). */
const RESTORED_EDITED = {
  'featuresPage.detail.sms_order_alerts': ['c6c44c9e', 'planFeatures.row.sms_order_alerts.detail', old => old.slice(0, old.indexOf('. ') + 1)],
}
// ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): plans are data and every plan has every
// feature, so the plan-upsell words are REMOVED (plan refusals are errorsManage.feature_switched_off now; the van-upgrade
// modal, the Reports upsell, the plan matrix toggles and the Max/Pro buttons are gone) and the Billing / QR words that
// named a tier are REWORDED ("Upgrade" → "Switch", "every Max feature" → "every feature", "part of a higher plan" →
// "switched off for your truck"). Stage A's own changes, not GB wrong-English fixes: they are named by
// scripts/fixtures/plans-stage-a-messages.json (W.LP2.stageA(), exact before → after; removed = after null), not in the 1e
// named fixture (shared with language-phase-1e and country-settings-parity). A diff is excused only when it is EXACTLY the
// recorded change; every recorded change this phase can see must have happened so.
function stageAChange(k) {
  const g = W.LP2.stageA()['en-GB']
  if (k in (g.removed || {})) return { before: g.removed[k], after: null }
  if (k in (g.reworded || {})) return { before: g.reworded[k].before, after: g.reworded[k].after }
  return null
}
const LEGAL_RE = /\bUK law\b|\blaw requires\b|\bby law\b|\blegally\b|\blegal(ly)? required\b|\bretention\b|\bHMRC\b|\bGDPR\b|data protection|tax records/i

// ⚠️ RE-PINNED (demo-kitchen-2, 7 December 2026, docs/demo-kitchen-2-report.md): the founder's follow-up email — a NEW namespace,
// `demoFollowup` (Dominic's approved wording, 7 Dec) — and the order page's demo button for an uploaded menu, which now reads the
// walkthrough's own words ("Start free, keep my menu →"). All new wording; scripts/demo-2.cjs §13–14 proves where each is used.
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of flatKeys(enGB.demoFollowup || {}, 'demoFollowup.')) NEW_WORDING[k] = 'demo-kitchen-2: the founder\'s follow-up email (demoFollowup, a new namespace)'
  NEW_WORDING['demoGetStarted.upload.bannerButton'] = 'demo-kitchen-2: the demo order page\'s button for an uploaded menu — the walkthrough\'s "Start free, keep my menu"'
}
// ⚠️ RE-PINNED (demo-kitchen-3, 7 December 2026, docs/demo-kitchen-3-report.md): the slim demo strip on phones (demo.slimBanner, demo.slimStart),
// the dashboard's "Demo" marker (demo.marker), the short step label (demoWalk.step1Short), the dashboard guide (demoWalk.boardTitle /
// boardArrived / boardReady) — new keys — and the link email's new keep-your-menu instruction (demoLinkEmail.deletion / deletionSoon:
// demo-2's keys, so new wording against eb7ed44, not a rewording). All new wording; scripts/demo-2.cjs §13 and §16 prove where each is used.
{
  for (const k of ['demo.slimBanner', 'demo.slimStart', 'demo.marker', 'demoWalk.step1Short', 'demoWalk.boardTitle', 'demoWalk.boardArrived', 'demoWalk.boardReady'])
    NEW_WORDING[k] = 'demo-kitchen-3: the slim demo strip, the dashboard marker and the dashboard guide (new keys)'
  for (const k of ['demoLinkEmail.deletion', 'demoLinkEmail.deletionSoon']) NEW_WORDING[k] = 'demo-kitchen-3: the link email\'s keep-your-menu instruction names "Start free, keep my menu" (Dominic, 7 Dec)'
}

// emails-i18n-1 (15 December 2026, docs/emails-i18n-1-report.md): the operator welcome email — Dominic's approved wording, moved out of
// app/api/admin/create-operator/route.ts into a new namespace (emailOperatorWelcome). New wording (the old inline email is gone).
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of flatKeys(enGB.emailOperatorWelcome || {}, 'emailOperatorWelcome.')) NEW_WORDING[k] = 'emails-i18n-1: the operator welcome email (Dominic\'s approved wording; a new namespace)'
}

// emails-i18n-1c (15 December 2026, docs/emails-i18n-1c-report.md): the scraper's "No upcoming events" email, moved out of
// scripts/run-scraper.js (outside the app/components/lib source this phase reads) into emailOperator.emptySchedule so it is
// sent in the truck's language. Same English sentences; the two ways now quote the schedule tab's own button labels.
{
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const k of Object.keys(enGB.emailOperator?.emptySchedule || {})) NEW_WORDING[`emailOperator.emptySchedule.${k}`] = 'emails-i18n-1c: the scraper\'s "No upcoming events" email moved from scripts/run-scraper.js (Dominic, 15 Dec: every operator email in their language)'
}

// delivery-1 (15 December 2026, docs/delivery-1-report.md): delivery orders — Dominic's approved wording (a new namespace, plus one
// charge line, one /features row, the plan prompt and the delivery refusals). English only, behind country_settings.delivery_available.
{
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const why = 'delivery-1: delivery orders (Dominic\'s approved wording, 15 Dec; English only, behind delivery_available)'
  for (const k of flatKeys(enGB.delivery || {}, 'delivery.')) NEW_WORDING[k] = why
  for (const k of Object.keys(enGB.errorsCustomer || {}).filter(k => k.startsWith('delivery_'))) NEW_WORDING[`errorsCustomer.${k}`] = why
  for (const k of Object.keys(enGB.errorsKitchen || {}).filter(k => k.startsWith('delivery_'))) NEW_WORDING[`errorsKitchen.${k}`] = why
  for (const k of ['charges.delivery', 'planFeatures.row.delivery.name', 'planPrompt.features.delivery.name', 'planPrompt.features.delivery.many']) NEW_WORDING[k] = why
}

// deals-1 (15 December 2026, docs/deals-1-report.md): deal slots with a quantity and sub-categories — Dominic's approved mockup
// wording (Manage › Deals editor, the deal pop-up's progress and pickers) and the server's refusal of a pick outside a slot.
{
  const why = 'deals-1: deal slots with a quantity and sub-categories (Dominic approved the mockup, 15 Dec)'
  for (const k of ['deals.slotProgress', 'deals.choosePick', 'deals.autoFilled', 'deals.qtyLabel', 'deals.subLabel',
    'manageDeals.howMany', 'manageDeals.slotPanelTitle', 'manageDeals.slotPanelHelp', 'manageDeals.all', 'manageDeals.showsAs',
    'manageDeals.done', 'manageDeals.summary', 'manageDeals.fewer', 'manageDeals.more',
    'errorsCustomer.deal_pick_invalid', 'errorsKitchen.deal_pick_invalid']) NEW_WORDING[k] = why
}

// delivery-5 (16 December 2026, docs/delivery-5-report.md): the Add order "Can’t be ready by {slot}" pop-up names the real reason when
// the slot is too SOON (cooking would have had to start already) instead of blaming the event's opening — Dominic's open item 4.
// (The other delivery-5 keys are in the delivery namespace, named by the delivery-1 block above.)
{
  NEW_WORDING['addOrder.fitMessage.tooSoon'] = 'delivery-5: the too-soon reason in the Add order fit pop-up (delivery-4 open item 4, 16 Dec)'
}

// delivery-6 (16 December 2026, docs/delivery-6-report.md): a deal slot can hold single dishes (Manage › Deals: "N items ▸" / "Close ▾",
// the help line now names single items, the summary names the included part) and a slot only one dish can fill reads "Included".
{
  const why = 'delivery-6: single dishes in a deal slot, and "Included" (Dominic approved the mockups, 16 Dec)'
  for (const k of ['deals.included', 'manageDeals.items', 'manageDeals.close', 'manageDeals.summaryIncluded', 'manageDeals.summaryAllIncluded']) NEW_WORDING[k] = why
}

// ⚠️ RE-PINNED (release-batch-2, 23 December 2026, docs/release-batch-2-report.md): batch-2's new English, named here so the area
// tells new wording from a lost string. Four namespaces are wholly new on batch-2 (none exists at origin/main f9c711fa): `seo` and
// `productInfo` (seo-wording 1a88e3db, seo-wording-2 484fadbe — the approved titles, descriptions and the product page),
// `solutionPages` (seo-wording-2's three solution pages, website-content-v3's edits) and `guides` (website-content-v3 694750af: the
// pre-orders guide and the German TSE page). Plus repeat-events' (9225d43a) pitch refusals and demo-email's (6a345f11) pop-up words.
{
  const flatKeys = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? flatKeys(v, `${p}${k}.`) : [`${p}${k}`]))
  const enGB = JSON.parse(fs.readFileSync(path.join(REPO, 'messages/en-GB.json'), 'utf8'))
  for (const [ns, why] of [
    ['seo', 'seo-wording / seo-wording-2: approved page titles and descriptions (a new namespace)'],
    ['productInfo', 'seo-wording / seo-wording-2: /<country>/product-information (a new namespace)'],
    ['solutionPages', 'seo-wording-2 / website-content-v3: the three solution pages (a new namespace)'],
    ['guides', 'website-content-v3: the pre-orders guide and /de/tse-kasse-foodtruck (a new namespace)'],
  ]) for (const k of flatKeys(enGB[ns] || {}, `${ns}.`)) NEW_WORDING[k] = why
  for (const k of Object.keys(enGB.errorsManage || {}).filter(k => k.startsWith('pitch_'))) NEW_WORDING[`errorsManage.${k}`] = 'repeat-events: a regular-pitch refusal'
  for (const k of ['emailAsk', 'emailOptional', 'emailHint', 'building', 'emailFinePrint', 'readyTitle', 'readyItems', 'readySee', 'openDemo', 'noSignup'])
    NEW_WORDING[`landingNew.upload.${k}`] = 'demo-email: the upload pop-up\'s optional email and ready screen'
}

// ⚠️ RE-PINNED (loyalty-2, 25 December 2026, docs/loyalty-2-report.md): stamp cards — Dominic's exact English from the loyalty-2 brief
// (the order confirmation card, the checkout reward box, Manage › Settings › Loyalty, the kitchen / ticket badge, the reward-ready
// email, the Wallet badges' alt text and the Wallet pass labels). All new keys; the list is docs/loyalty-2/strings-en.json, and
// scripts/loyalty-2.cjs §18 holds every key in every enabled base.
{
  const why = 'loyalty-2: stamp cards (Dominic\'s exact English from the loyalty-2 brief; new keys)'
  for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(REPO, 'docs/loyalty-2/strings-en.json'), 'utf8')))) NEW_WORDING[k] = why
}

// ⚠️ RE-PINNED (accounting-1, 25 December 2026, docs/accounting-1-report.md): daily summaries to Xero / QuickBooks / Sage — Dominic's exact
// English from the accounting-1 brief (Manage › Reports › "Download for your accounting software", Manage › Settings › Accounting, the
// "couldn't send" email — emailAccounting, a new namespace). All new keys; the list is docs/accounting-1/strings-en.json, and
// scripts/accounting-1.cjs §14 holds every key in every enabled base.
{
  const why = 'accounting-1: daily summaries and the Xero / QuickBooks connection (Dominic\'s exact English from the accounting-1 brief; new keys)'
  for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(REPO, 'docs/accounting-1/strings-en.json'), 'utf8')))) NEW_WORDING[k] = why
}

// ⚠️ RE-PINNED (loyalty-3, 26 December 2026, docs/loyalty-3-report.md): the loyalty card rename, phone keys, the dashboard Loyalty
// panel, the + Add order loyalty line and the checkout reward row — Dominic's exact English from the loyalty-3 brief, plus the panel's
// own small messages (load / action failed, the line's tap label). 15 changed and 65 new keys; the list is docs/loyalty-3/strings-en.json,
// and scripts/loyalty-3.cjs holds every key in every enabled base.
{
  const why = 'loyalty-3: loyalty card rename, phone keys, dashboard Loyalty panel, Add order line, checkout row (new or changed keys)'
  for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(REPO, 'docs/loyalty-3/strings-en.json'), 'utf8')))) NEW_WORDING[k] = why
}
// ⚠️ RE-PINNED (website-features-1, 26 December 2026, docs/website-features-1-report.md): the landing's "More than just online ordering"
// cards (loyalty, Google reviews, profit/forecasts/accounting), the features table rows, the Pro card bullets, the loyalty search page,
// its footer link and the product information line — Dominic's exact English from the website-features-1 brief and his Q1–Q4 answers.
// 5 changed and 44 new keys; the list is docs/website-features-1/strings-en.json, and scripts/website-features-1.cjs holds every key in
// every enabled base.
{
  const why = 'website-features-1: new features on the marketing site (new or changed keys)'
  for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(REPO, 'docs/website-features-1/strings-en.json'), 'utf8')))) NEW_WORDING[k] = why
}

// ⚠️ RE-PINNED (reports-sales-1, 27 December 2026, docs/reports-sales-1-report.md): Reports › Sales (one filter, totals, What sold, Money,
// the one accountant card, "Sent to …"), Settings › Reviews, the "Needs the … app keys" buttons and the ? menu's Dev preview — Dominic's
// exact English from the reports-sales-1 brief. 1 changed and 17 new keys; the list is docs/reports-sales-1/strings-en.json, and
// scripts/reports-sales-1.cjs holds every key in every used base.
{
  const why = 'reports-sales-1: Reports › Sales, Settings › Reviews, dev preview (new or changed keys)'
  for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(REPO, 'docs/reports-sales-1/strings-en.json'), 'utf8')))) NEW_WORDING[k] = why
}
// ⚠️ RE-PINNED (reports-one-1, 29 December 2026, docs/reports-one-1-report.md): Reports › Sales as one report and its Accounting panel —
// Dominic's exact English from the reports-one-1 brief, the four renamed payment rows (Card online · Card at the truck · Cash · Not
// recorded) and two Dev preview switches. 4 changed and 105 new keys; the list is docs/reports-one-1/strings-en.json, and
// scripts/reports-one-1.cjs holds every key in every used base.
{
  const why = 'reports-one-1: Reports › Sales as one report, the Accounting panel, dev preview (new or changed keys)'
  for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(REPO, 'docs/reports-one-1/strings-en.json'), 'utf8')))) NEW_WORDING[k] = why
}

module.exports = function area({ t, head }) {
  head(`Phase 1e · the HatchGrab marketing words that moved into messages/ — BEFORE (${BEFORE_REF}) against AFTER`)
  const F = W.catalogues('F'), A = W.catalogues('A')
  const fGB = Object.fromEntries(W.LP2.leaves(F['en-GB']))
  const added = W.newKeys().map(([k]) => [k, fGB[k]])     // the AS-MOVED text
  const changed = execSync(`git diff --name-only ${BEFORE_REF} -- app components lib`, { cwd: REPO, encoding: 'utf8' }).split('\n').filter(f => /\.(ts|tsx)$/.test(f))
  const raw = changed.map(f => { try { return execSync(`git show ${BEFORE_REF}:${JSON.stringify(require('./_moved-paths.cjs').pathAt(BEFORE_REF, f)).slice(1, -1)}`, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }).join('\n')
  t(`the source of the ${changed.length} files this phase changed is read at ${BEFORE_REF}`, raw.length > 1000 || changed.length === 0)
  const src = joinConcats(raw).replace(/\\n/g, '\n').replace(/\\(['"`])/g, '$1').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&mdash;/g, '—').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”').replace(/&rsquo;/g, '’').replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  const hay = [squash(raw), squash(src), squash(dropInterpolations(src)), squash(src.replace(/&apos;/g, "'")), squash(dropInterpolations(src).replace(/&apos;/g, "'"))].join('\n')
  const words = new Set(wordsOf(hay).flatMap(w => [w, w.toUpperCase()]))
  const dir = path.join(REPO, 'scripts/fixtures/language-phase-1e-before')
  const rendered = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json.gz')).map(f => squash(zlib.gunzipSync(fs.readFileSync(path.join(dir, f))).toString())).join('\n') : ''
  const htmlish = s => s.replace(/&/g, '&amp;').replace(/'/g, '&#x27;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const composed = [], composedPlain = [], reworded = [], elsewhere = [], elsewherePieces = []
  let plainRendered = 0, plainSource = 0
  for (const [key, v] of added) {
    if (typeof v !== 'string') continue
    let ast; try { ast = parse(v) } catch { continue }   // invalid ICU is reported by messages-parity §3
    const missing = [], built = []
    for (const runs of variants(ast)) for (const run of runs) {
      if (run == null) continue
      const piece = squash(run).trim()
      if (!/[A-Za-z]{2}/.test(piece) || hay.includes(piece) || hay.includes(piece.toLowerCase())) continue
      const novel = wordsOf(piece).filter(w => w && !words.has(w) && !words.has(w.toLowerCase()) && !(w.endsWith('s') && words.has(w.slice(0, -1))))
      let inTree = false
      if (novel.length) try { execSync(`git grep -q -F ${JSON.stringify(piece)} ${BEFORE_REF} -- app components lib`, { cwd: REPO, stdio: 'ignore' }); inTree = true } catch { /* not there */ }
      if (novel.length && inTree) { elsewherePieces.push(key); continue }
      if (novel.length && NEW_WORDING[key]) { reworded.push(key); continue }
      if (novel.length) missing.push(`${JSON.stringify(piece)} (new: ${novel.join(', ')})`)
      else built.push(piece)
    }
    if (built.length) composed.push(key)
    t(`${key}: every word (as moved) was in ${BEFORE_REF}'s source`, missing.length === 0, missing.join(' · '))
    if (ast.every(el => el.type === TYPE.literal)) {
      const text = squash(v)
      if (rendered.includes(JSON.stringify(text).slice(1, -1)) || rendered.includes(JSON.stringify(htmlish(text)).slice(1, -1))) plainRendered++
      else if (hay.includes(text) || hay.includes(text.replace(/'/g, '&apos;')) || hay.includes(text.toLowerCase())) plainSource++
      else if (NEW_WORDING[key]) { plainSource++; reworded.push(key) }
      else {
        let found = false
        try { execSync(`git grep -q -F ${JSON.stringify(text)} ${BEFORE_REF} -- app components lib`, { cwd: REPO, stdio: 'ignore' }); found = true } catch { /* not there */ }
        if (found) { plainSource++; elsewhere.push(key) }
        else if (built.length) { plainSource++; composedPlain.push(key) }
        else t(`${key}: a path no fixture reaches — the exact string is in ${BEFORE_REF}'s source`, false, text)
      }
    }
  }
  // ⚠️ RE-PINNED (features-page-restore, 20 October 2026): each restored-and-edited message is exactly its named edit.
  for (const [key, [ref, oldKey, edit]] of Object.entries(RESTORED_EDITED)) {
    let old = null; try { old = oldKey.split('.').reduce((o, k) => (o ? o[k] : undefined), JSON.parse(execSync(`git show ${ref}:messages/en-GB.json`, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 }))) } catch { /* unreadable */ }
    const now = Object.fromEntries(W.LP2.leaves(W.LP2.readJson(path.join(REPO, 'messages/en-GB.json'))))[key]
    const want = typeof old === 'string' ? edit(old) : null
    t(`${key}: exactly ${ref}'s ${oldKey}, as named (${NEW_WORDING[key] || 'features-page-restore'})`, !!want && want !== old && now === want, JSON.stringify({ now, want }))
  }
  console.log(`  ${added.length} Phase 1e messages · ${plainRendered} plain ones rendered by the BEFORE surfaces · ${plainSource} matched in the source`)
  if (composedPlain.length) console.log(`  ${composedPlain.length} plain message(s) on paths no fixture reaches were BUILT from pieces at ${BEFORE_REF}: ${composedPlain.join(', ')}`)
  if (elsewherePieces.length) console.log(`  ${new Set(elsewherePieces).size} message(s) with a run found verbatim in a ${BEFORE_REF} file this phase left alone: ${[...new Set(elsewherePieces)].slice(0, 20).join(', ')}`)
  if (elsewhere.length) console.log(`  ${elsewhere.length} plain message(s) whose exact text is in a ${BEFORE_REF} file this phase left alone: ${elsewhere.join(', ')}`)
  if (reworded.length) console.log(`  ${reworded.length} NEW wording(s) named: ${[...new Set(reworded)].map(k => `${k} (${NEW_WORDING[k]})`).join('; ')}`)
  console.log(`  ${composed.length} were built from pieces at ${BEFORE_REF} and are whole sentences now (their renders are compared byte for byte by language-phase-1e): ${composed.slice(0, 30).join(', ')}${composed.length > 30 ? ' …' : ''}`)

  // ── 3 · the US words and the GB fixes keep their arguments ──
  const gb = Object.fromEntries(W.LP2.leaves(A['en-GB']))
  const us0 = Object.fromEntries(W.LP2.leaves(W.LP2.readJson(W.FROZEN_US)))
  const usNew = W.LP2.leaves(A['en-US']).filter(([k, v]) => us0[k] !== v)
  const orphan = usNew.filter(([k]) => !(k in gb)).map(([k]) => k)
  const copies = usNew.filter(([k, v]) => gb[k] === v).map(([k]) => k)
  t(`en-US: every key added or changed since ${BEFORE_REF} exists in en-GB (${usNew.length})`, orphan.length === 0, orphan.join(', '))
  t('en-US: every key added differs from its en-GB text', copies.length === 0, copies.join(', '))
  const badArgs = usNew.filter(([k, v]) => k in gb && argsOf(v) !== argsOf(gb[k])).map(([k, v]) => `${k}: en-US ${argsOf(v)} · en-GB ${argsOf(gb[k])}`)
  t(`en-US: every key added takes the same arguments as en-GB (${usNew.length})`, badArgs.length === 0, badArgs.join(' · '))
  const mv = W.moved()
  for (const [k, r] of Object.entries(FIX_ARGS)) console.log(`  GB fix ${k} changes its arguments on purpose: ${r}`)
  const fixArgs = Object.entries(mv).filter(([k, m]) => k in gb && !(k in FIX_ARGS) && argsOf(m) !== argsOf(gb[k])).map(([k, m]) => `${k}: moved ${argsOf(m)} · fixed ${argsOf(gb[k])}`)
  t(`every GB fix takes the same arguments as the text it replaced (${Object.keys(mv).length}; ${Object.keys(FIX_ARGS).length} named)`, fixArgs.length === 0, fixArgs.join(' · '))

  // ── 4 · the named list ──
  const file = path.join(REPO, 'scripts/fixtures/language-phase-1e-gb-named.json')
  const named = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
  t('scripts/fixtures/language-phase-1e-gb-named.json exists', !!named)
  if (named) {
    const diff = W.gbKeyDiff()
    // ⚠️ RE-PINNED (plans-data-model, Stage A, 19 October 2026): a key Stage A changed is named by its fixture (exactly).
    const isStageA = k => { const c = stageAChange(k); return !!c && c.before === diff[k].before && c.after === diff[k].after }
    // ⚠️ RE-PINNED (ireland-1, 20 October 2026): ireland-1's two tradeArea rewordings (W.isIE1 — exact before / after) are
    // not Phase 1e's; both must show exactly as recorded.
    // ⚠️ RE-PINNED (reports-sales-1 Q2, 27 December 2026, docs/reports-sales-1-report.md): the 16 manageReports keys the Reports › Sales
    // rebuild left unused were removed from every language file (scripts/_reports-sales-1-keys.cjs REMOVED); one eb7ed44 had (filter.show,
    // itemsSold.title, summary.totals) is named by that list while it is absent from messages/en-GB.json.
    const RS1_REMOVED = require('./_reports-sales-1-keys.cjs').REMOVED
    const gbNowRs1 = Object.fromEntries(W.LP2.leaves(W.LP2.readJson(path.join(REPO, 'messages/en-GB.json'))))
    const isRS1Removed = k => RS1_REMOVED.includes(k) && !(k in gbNowRs1)
    // ⚠️ RE-PINNED (demo-emails-dedupe-2, 28 December 2026, docs/demo-emails-dedupe-2-report.md): the "Your demo is saved" email is gone
    // (/api/demo/save-email sends the one demo-link email); its six keys were removed from every language file — only notSent stays.
    // Named here while they are absent from messages/en-GB.json.
    const DD2_REMOVED = ['subject', 'heading', 'intro', 'button', 'freshDay', 'deletion'].map(k => `demoSaveEmail.${k}`)
    const isDD2Removed = k => DD2_REMOVED.includes(k) && !(k in gbNowRs1)
    const unnamed = Object.keys(diff).filter(k => !isStageA(k) && !W.isIE1(diff[k]) && !isRS1Removed(k) && !isDD2Removed(k) && (!named[k] || named[k].before !== diff[k].before || named[k].after !== diff[k].after))
    const ie1 = Object.keys(W.IE1_REWORDED)
    t(`ireland-1's tradeArea rewordings differ exactly as recorded (${ie1.length})`, ie1.every(k => W.isIE1(diff[k])), ie1.filter(k => !W.isIE1(diff[k])).join(', '))
    // ⚠️ RE-PINNED (pricing-pages, Stage B, 20 October 2026): a named key a plan stage REMOVED (W.LP2.stageA().removed — Stage B
    // deleted landing.pricing.summary, planFeatures.footnote.*, planMeta.*, …) has no text left to differ; it is not stale
    // while it is absent from messages/en-GB.json (checked here).
    const removedByStage = W.LP2.stageA()['en-GB'].removed || {}
    const gbNow = Object.fromEntries(W.LP2.leaves(W.LP2.readJson(path.join(REPO, 'messages/en-GB.json'))))
    // ⚠️ RE-PINNED (contact-1, 2 November 2026): and a named key contact-1 deleted with the Tally embed (scripts/_lp-contact-1.cjs REMOVED_KEYS).
    const C1_REMOVED = require('./_lp-contact-1.cjs').REMOVED_KEYS
    const removedNamed = Object.keys(named).filter(k => !diff[k] && (k in removedByStage || C1_REMOVED.includes(k)))
    t(`the named keys a plan stage removed are absent from messages/en-GB.json (${removedNamed.length})`, removedNamed.every(k => !(k in gbNow)), removedNamed.filter(k => k in gbNow).join(', '))
    const stale = Object.keys(named).filter(k => !diff[k] && !removedNamed.includes(k))
    const byStageA = Object.keys(diff).filter(isStageA)
    t(`every en-GB key whose text differs from ${BEFORE_REF}'s (as moved) is named, as it changed (${Object.keys(diff).length}; ${byStageA.length} by plans-data-model Stage A / plan-features-config Stage A2 — W.LP2.stageA() reads both records)`, unnamed.length === 0, unnamed.join(', '))
    t('every named key did change', stale.length === 0, stale.join(', '))
    // A Stage A change to a key eb7ed44 had (as moved) must show here exactly as recorded — unless the helper already reads
    // that key at its pre-Stage-A words (then it does not differ at all).
    const eb = Object.fromEntries([...W.LP2.leaves(W.LP2.readJson(W.FROZEN_GB)), ...W.LP2.leaves(F['en-GB'])])   // eb7ed44's keys, and the keys added since
    const g = W.LP2.stageA()['en-GB']
    const wrong = [...Object.keys(g.removed || {}), ...Object.keys(g.reworded || {})].filter(k => k in eb && diff[k] && !isStageA(k))
    t(`every plans-data-model Stage A change this phase sees is exactly as recorded (${byStageA.length})`, wrong.length === 0, wrong.map(k => `${k}: ${JSON.stringify(diff[k])}`).join(' · '))
  }
  const mp = W.movedProblems()
  t('the as-moved list (scripts/fixtures/language-phase-1e-gb-moved.json) is consistent with the catalogue', mp.length === 0, mp.join(' · '))
  const km = W.keyMoveProblems()
  t(`every Phase 1e key move keeps its words (${Object.keys(W.moves1e()).length})`, km.length === 0, km.join(' · '))

  // ── 5 · legal wording keeps GB words in the US ──
  const usAll = Object.fromEntries(W.LP2.leaves(A['en-US']))
  const legal = added.filter(([k]) => LEGAL_RE.test(gb[k] || '')).map(([k]) => k)
  const overridden = legal.filter(k => k in usAll)
  t(`LEGAL: no legal key has an en-US override (${legal.length} legal keys: ${legal.join(', ') || 'none'})`, overridden.length === 0, overridden.join(', '))
}
