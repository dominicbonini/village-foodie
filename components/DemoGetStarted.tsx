'use client'

// components/DemoGetStarted.tsx
// THE persistent route forward out of the demo. Lives in the DEMO MODE banner, on all three surfaces.
//
// ── WHY THIS REPLACED THE SNOOZEABLE SAVE BAR ──────────────────────────────────────────────────────
// The save bar was the only forward action anywhere in the demo, and it could be snoozed. This is always
// visible and cannot be dismissed — but it is one line in a banner rather than a strip demanding an
// answer, so it's a lower-pressure ask than the thing it replaced, not a higher one. That matters: the
// spec's governing principle is "conversion comes from removing fear, not adding pressure".
//
// ── WHAT IT ACTUALLY DOES, AND WHY THAT'S HONEST ───────────────────────────────────────────────────
// TWO paths, chosen by `canSetup` (NEXT_PUBLIC_SIGNUP_PUBLIC + a token):
//
//   • Signup OFF (or the slug-only surface) — unchanged: "Save my menu" opens the SAME email capture as
//     /api/demo/save-email. It saves their demo for 14 days, emails a link back, and puts their address
//     where a human can follow up. The copy promises exactly that and no more.
//
//   • Signup ON — self-serve signup happens IN THIS MODAL, over the still-visible demo, as a TWO-STEP identity
//     wizard that reads as step 1 of the wizard the operator continues into at Manage. "Set up my truck" no
//     longer navigates to /signup (unfamiliar dark chrome that re-asks for an email we already have). Steps:
//       STEP 1 "About your truck":  name · truck name · cuisine(s) · logo (optional)
//       STEP 2 "Finish setting up": phone(+WhatsApp) · email · password · terms
//     Emoji is AUTO-derived from the first cuisine at submit (no emoji field; changeable later in Settings).
//     On step-2 submit it orchestrates the EXISTING endpoints/actions without changing any contract, in order:
//       (a) POST /api/signup                { email, password, demo:<token> }          — account+operator+claim
//       (·) signInWithPassword                                                         — cookie session
//       (c) POST /api/auth/update-profile   { name }                                   — operator name  (B-E)
//       (b) POST /api/setup                 { action:'create_truck', name }            — the real truck
//       (d) POST /api/manage update_settings { cuisine_type, truck_emoji, contact_phone, whatsapp,
//                                              phone_is_whatsapp }                      — truck fields  (B-E)
//       (e) get_upload_url → PUT → update_settings { logo_storage_path }               — logo          (B-E)
//     then redirect to /manage/<token>?import=demo (SKIP /setup — its identity step only re-asks the truck
//     name we already wrote). (a)+(b) are CRITICAL (failure keeps them in the wizard with the real error; the
//     retry re-runs only from sign-in, never re-creating via the accountCreated guard). (c)/(d)/(e) are
//     BEST-EFFORT (log, continue, redirect anyway — every field is editable in Settings). /signup STAYS as the
//     route for direct traffic — this is an additional, in-context entry, not a replacement.
//
// This component is still the single place to re-point the demo→signup handover.
//
// IDENTIFIER: token on the dashboard/KDS, slug on the customer order page (which never sees the token).
// The endpoint accepts either; both are `demo-` prefixed and 130-bit random.

import { useState, useEffect, useRef, Fragment } from 'react'
import { legalPath } from '@/lib/legal'
import { createPortal } from 'react-dom'
import { createSupabaseBrowserClient } from '@/lib/supabase/client'
import { emojiForCuisine } from '@/lib/cuisines'
import { CuisinePicker, resolveCuisines, type CuisineSlot } from '@/components/shared/CuisinePicker'
// I4: the SAME phone check Manage Settings uses (app/manage/[token]/page.tsx) and the same one
// /api/setup runs server-side — one rule, three surfaces, so a number accepted here cannot be rejected
// there. Phase 2C: lib/phone.ts, in the country of the truck this demo runs on (GB, as every demo and
// every signup is until the signup country question exists — /api/setup checks in that same country).
import { isPlausiblePhone, phonePlaceholder, type PhoneCopy } from '@/lib/phone'
import { phoneErrorMessage } from '@/lib/phone-message'
// Phase 2D-1: the wizard's FIRST step, "Where's your truck based?" — shared with /setup.
import { WhereBasedStep, useSignupCountries, signupSignalsBody, initialBaseAnswer, baseAnswerBody, baseAnswerErrors, type BaseAnswer, type BaseErrors } from '@/components/setup/WhereBasedStep'
import '@/lib/i18n/catalog/whereYouTrade'
import { useT, useAppLocale, useTIn } from '@/lib/i18n/use-t'
import PartnerCodeField from '@/components/PartnerCodeField'   // partners-2
import { resolveLocale } from '@/lib/i18n/locales'
import '@/lib/i18n/catalog/demoGetStarted'
import { errorTextIn } from '@/lib/i18n/customer-errors'
import { demoEmailFor } from '@/lib/demo-board-build'   // demo-email: the sign-up email pre-fill
import '@/lib/i18n/catalog/errorsOnboarding'
import '@/lib/i18n/catalog/tradeArea'

// ── THE SIGNUP OFFER ─────────────────────────────────────────────────────────────────────────────────
// Stated once, in messages/en-GB.json `demo.signupOffer` (Language Phase 1c): the loop-complete card reads it from
// there. It used to be the `SIGNUP_OFFER` constant here, for the same reason it is one message now — the heading is
// the offer, the sub is the reason it's safe, and an offer that says different things in different places is the
// one piece of copy you cannot afford to have drift.

/**
 * ── THE COPY, IN ONE PLACE, VARIANTS SIDE BY SIDE ───────────────────────────────────────────────────
 *
 * 🔴 THE WORDS LIVE IN messages/en-GB.json `demoGetStarted` (Language Phase 1c), one sibling block per variant:
 * `upload.*`, `sample.*`, `saveOnly.*` — bannerButton · heading · sub · privacy. They were the DEMO_COPY object here,
 * which existed BECAUSE THE SCATTERING WAS THE BUG: the strings were inline ternaries spread through the JSX, and the
 * copy diverged per surface FOUR times, each time fixed in one place and not the others. Keeping the variants as
 * sibling keys still means an update to one leaves the other's staleness on screen, in the diff.
 *
 * ⚠️ DO NOT re-inline any of these, and DO NOT collapse `upload` and `sample` into one message because
 * they "nearly match". They differ for a reason:
 *
 *   UPLOAD — they built something. They uploaded their own menu and watched it take orders, so there is
 *   an ARTIFACT with their name on it. "Save my menu" names that artifact and implies it is at risk;
 *   naming a task ("set up my truck") throws that away and asks for work instead. The sub-line does the
 *   same job — it promises the thing they made survives the transition.
 *
 *   SAMPLE — there is no artifact. They picked a stand-in, so "Save my menu" is simply FALSE: it is not
 *   their menu and saving it is worth nothing to them. The button therefore names the task, because the
 *   task IS the offer here. And the sub-line answers the question actually in their head at that moment
 *   — "this isn't my menu, so what happens to my real one?" — rather than reassuring them about a file
 *   they never uploaded.
 *
 *   SAVE_ONLY — no setup path is on offer at all (canSetup false: signup closed, or the customer order
 *   page, which holds a slug and cannot drive the token lookup /api/signup needs). "Save your demo" is
 *   accurate here precisely because saving is genuinely all that happens. This variant sits beside the
 *   other two so it cannot drift either.
 *
 * The words that are the same whatever the variant (the confirmation heading, the footer buttons) are their own
 * keys beside them — never inline, because a label buried in one arm of a three-way structural ternary is precisely
 * how the last four divergences hid.
 */
type DemoCopyVariant = 'upload' | 'sample' | 'saveOnly'

/** A refusal this component words itself (its own fallback when a route gave no words) — held in state as a CODE
 *  and worded at render (`demoGetStarted.error.<code>`). The route's own words, when it sent some, are held as the
 *  string it sent and shown as they came. */
type DemoErrorCode = 'saveFailed' | 'savedNoEmail' | 'unreachable' | 'createAccountFailed' | 'truckCreateFailed' | 'truckUnreachable' | 'truckNoToken'
// `server` (US polish batch, 19 October 2026): a route's refusal BODY, worded at render from its code (errorsOnboarding,
// or tradeArea for /api/setup's base town) in the words of the moment; its English `error`, then `code`'s sentence, the fallbacks.
type DemoError = string | { code: DemoErrorCode } | { server: { error?: unknown; code?: unknown; params?: unknown }; code: DemoErrorCode }
/** A field's problem, held as a code (`demoGetStarted.fieldError.<code>`; 'phoneInvalid' is the shared phone sentence). */
type FieldErrorCode = 'firstName' | 'lastName' | 'truck' | 'cuisine' | 'phoneMissing' | 'phoneInvalid' | 'email' | 'password' | 'terms'

export function DemoGetStarted({ token, slug, eventSlug = null, label, className, isAdmin = false, extractionSource = null, phone = null, setupLabel, prefillEmail, onOpen, trialMonths = null, autoOpen = false }: {
  /** demo-email (23 December 2026): open the sign-up as soon as this mounts — the day-11 reminder's "Start free, keep my menu" link
   *  (/try/<slug>?start=1, carried to the order page on a phone). Once per mount. */
  autoOpen?: boolean
  token?: string
  slug?: string
  /** demo-2 (30 Oct 2026): the trigger's words WHEN SIGN-UP IS OFFERED ("Start free for {months} months, keep my menu", the length read from plans.trial_months).
   *  When it is not (signup off), the button falls back to the save-my-menu path with that path's own label — a
   *  "Start free" that opened an email box would promise a door that is not there. */
  setupLabel?: string
  /** demo-2: the email the visitor typed before the build, from THIS browser's memory (lib/demo-board-build) — never
   *  read from the server. Fills the email box unless one was already saved here. */
  prefillEmail?: string
  /** demo-2: told when the visitor opens the flow (the walkthrough counts `signup_started`). */
  onOpen?: () => void
  /** demo-claim-2: the demo's slug on a surface that holds only the TOKEN (dashboard, KDS) — used for ONE thing: counting
   *  `signup_started` when the sign-up form opens. Never for the claim or the save (those keep `token`). */
  eventSlug?: string | null
  /** copy-truth-1 (2 November 2026): the trial's length (plans.trial_months), for the line beside the setup button — the trial
   *  starts at signup. The walkthrough has it from its API; a caller without it passes nothing and the line names no length. */
  trialMonths?: number | null
  /** 🔴 The phone box's country, name and example — the host page's truck payload `phone` (Phase 2C).
   *  Null (a pre-2C payload): the box names no country or example and /api/setup checks the number. */
  phone?: PhoneCopy | null
  /** Admin session (operators.is_admin), resolved from /api/auth/me by the host surface — NOT a claim this
   *  component makes or verifies. Opens the setup path while public signup is off, so the flow can be
   *  tested on production without a build-time env flip that would expose it to everyone. See canSetup.
   *  Defaults false, so any surface that doesn't pass it behaves exactly as it does today. */
  isAdmin?: boolean
  /** Trigger label. The banner uses the arrowed default; the loop-complete card passes a plain one.
   *
   *  ── WHY "SAVE MY MENU" ──────────────────────────────────────────────────────────────────────────
   *  "Save" is the natural verb for what the button actually does, and it pairs directly with the demo's
   *  own warning — "this demo resets when you leave". It reads as the ANSWER to that warning rather than
   *  a generic ask, which is a different thing psychologically: the visitor isn't being invited to become
   *  a customer, they're being offered a way not to lose something they already built.
   *
   *  Clicking opens an explainer modal, so the BUTTON doesn't have to carry the commitment — the modal
   *  states the offer and what happens next. That frees the label to be the smallest true thing.
   *
   *  ── WHY NOT THE ALTERNATIVES ────────────────────────────────────────────────────────────────────
   *  "Start free trial" would CONTRADICT the sub-line directly beneath it: the trial does not start at
   *  signup, it starts at go-live — the entire promise the funnel rests on. It would undo the reassurance
   *  in the same breath as offering it. "Sign up now" is accurate but asks for commitment the button
   *  doesn't need to ask for. "Get started" (the original) was vaguer than either and named nothing.
   *
   *  ⚠️ ACCURATE TODAY, and stays accurate: the button genuinely saves their menu. Until Steps 2+3 land
   *  it does ONLY that (email capture, 14-day keep, link back) — which is exactly what the label claims. */
  label?: string
  /** Trigger styling. Omitted → the small banner pill. The card passes a full-size button. */
  className?: string
  /** `demo_sessions.extraction_source` — 'upload' | 'template' | null — served by /api/dashboard's demo
   *  block and passed straight through. THE RAW VALUE, deliberately: this is the same single
   *  sample-detection mechanism the welcome popup uses, not a second one, and a derived `isSample`
   *  boolean would be exactly that second mechanism.
   *
   *  Sourced from the stored column rather than a URL param because THE BANNER IS PERSISTENT — a param
   *  is gone after one navigation, so a reloaded sample demo would silently fall back to the upload copy
   *  and start telling someone to "save my menu" about a menu they never uploaded.
   *
   *  Null/absent → UPLOAD. That is the common case, and it is the smaller error in the wrong direction:
   *  "Save my menu" briefly shown on a sample is milder than "Set up my truck" shown to someone whose own
   *  menu is sitting on screen unmentioned. */
  extractionSource?: string | null
}) {
  const key = token || slug || ''
  const storeKey = `hg_demo_saved_${key}`
  // The email is persisted alongside the date so that after a reload the post-save "Set up my truck →" CTA
  // can open the modal with the field ALREADY filled and the primary button ready — "rather than re-asking
  // to save". Same client-only limitation as the saved date (see the state report): it does not travel to
  // another device. The durable pre-fill is /signup reading demo_sessions server-side, which is unbuilt.
  const emailKey = `hg_demo_email_${key}`

  const [open, setOpenState] = useState(false)
  // ── demo-claim-2: signup_started FROM EVERY SURFACE THAT OPENS THE SIGN-UP FORM ───────────────────────────
  // It used to be counted only by the walkthrough (its `onOpen`), so a sign-up that began anywhere else — the order
  // page's banner, the post-save "Set up my truck →" CTA on the slug-only surface, the dashboard or KDS banner — had a
  // `signup_done` with no `signup_started` (Le Roi du Churrasco, 9 Nov: docs/demo-claim-1-report.md). Now: a host's own
  // `onOpen` still wins (the walkthrough, unchanged, so nothing is counted twice); otherwise, when this open shows the
  // SIGN-UP form (canSetup — not the save-my-menu-only form), it is counted here through the walkthrough route's
  // existing, slug-keyed, demo-only `event` action. Best-effort, never blocks the modal.
  const setOpen = (v: boolean) => {
    // demo-email (23 December 2026, Part 3): the demo already has the visitor's email (typed in the upload pop-up or "Email me the link",
    // remembered in this browser — lib/demo-board-build) → the sign-up's email field starts with it, still editable. Never read from the
    // server: the slug is public on the order page, so the address is never sent back to whoever holds it.
    if (v && !open && !email.trim()) {
      const known = prefillEmail || (slug ? demoEmailFor(slug) : '')
      if (known) setEmail(known)
    }
    if (v && !open) {
      if (onOpen) onOpen()
      else {
        const countSlug = slug || eventSlug
        if (canSetup && countSlug) {
          void fetch('/api/demo/walkthrough', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ slug: countSlug, action: 'event', event: 'signup_started' }),
          }).catch(() => undefined)
        }
      }
    }
    setOpenState(v)
  }
  const [email, setEmail] = useState(prefillEmail ?? '')
  const [busy, setBusy] = useState(false)
  const [savedUntil, setSavedUntil] = useState<string | null>(null)
  // 🔴 A CODE when the words are ours, the route's own string when it sent one (Language Phase 1c) — see DemoError.
  const [error, setError] = useState<DemoError | null>(null)
  // TRUE only immediately after a save-only action, while the modal is still open — it gates the "You’re all
  // set" confirmation view. Reset on close, so RE-opening the modal from the post-save CTA lands on the
  // setup form (email pre-filled), not the confirmation, and never re-asks to save.
  const [justSaved, setJustSaved] = useState(false)

  // ── THE IN-MODAL SIGNUP WIZARD (replaces the navigation to /signup) ──────────────────────────────────
  // The handover must not leave the demo. The "Set up my truck" button opens a TWO-STEP identity wizard
  // THROUGH the modal, over the still-visible demo — the same wizard the operator continues into at Manage:
  //   'landing' → the existing email capture (email in hand from here on)
  //   'truck'   → STEP 1 "About your truck":   name · truck name · cuisine(s) · logo (optional)
  //   'details' → STEP 2 "Finish setting up":  phone(+WhatsApp) · email(text+change) · password · terms
  // BOTH steps sit under ONE stepper entry ("Your details"), like the import wizard's reviewStep 1+2 under
  // "Menu". Every field is held in CLIENT STATE only — NOTHING is written server-side until step 2 submits,
  // so a bail-out from step 1 costs nothing. We never navigate until the whole chain succeeds.
  //   'based'   → (Phase 2D-1, first)  "Where's your truck based?": country · town · travel · zone
  type Step = 'landing' | 'based' | 'truck' | 'details'
  const [step, setStep] = useState<Step>('landing')
  // 🔴 THE COUNTRY DECIDES THE PHONE. The step comes before the phone field, so the phone check and its
  // wording follow the chosen country (its copy rides in the countries list) — never the demo truck's.
  // country-detection (23 December 2026): the demo's country (its truck's — the phone copy's country) beside the device time zone, for the guess.
  const signupCountries = useSignupCountries(step !== 'landing', { pageCountry: phone?.phoneCountry ?? null })
  // The answer starts as the pre-fill (derived, not copied into state) until the operator changes something.
  const [baseChoice, setBase] = useState<BaseAnswer | null>(null)
  const base = baseChoice ?? (signupCountries.data ? initialBaseAnswer(signupCountries.data.countries, signupCountries.data.guess.code) : null)
  const [baseErrors, setBaseErrors] = useState<BaseErrors>({})
  const chosenCountry = signupCountries.data?.countries.find(c => c.code === base?.country) ?? null
  const signupPhone: PhoneCopy | null = chosenCountry?.phone ?? phone
  // ── THE WORDS (Language Phase 1c) ─────────────────────────────────────────────────────────────────────
  // The trigger, the landing view and the confirmation speak the PAGE's language (the demo truck's, from the
  // provider). Once the wizard is entered and a country is chosen, its steps speak THAT country's language — the
  // same rule as /setup: the signup is for the truck being set up, not for the demo's.
  const tPage = useT('demoGetStarted')
  const pageLocale = useAppLocale()
  const wizardLocale = step !== 'landing' && chosenCountry ? resolveLocale(chosenCountry.locale) : null
  // legal-languages-1 (1 November 2026): the terms and privacy links in the language of the country being signed up — the
  // truck's own (lib/legal.ts legalPath); the page's before a country is chosen. English for an English one, as before.
  const legalWhere = { country: chosenCountry?.code ?? null, locale: wizardLocale ?? pageLocale }
  // languages-1: useTIn fetches a non-English wizard language's words and rebuilds the translator when they land.
  const tWizard = useTIn(wizardLocale, 'demoGetStarted')
  const t = tWizard ?? tPage
  // A refusal's words follow the same rule: the wizard's language once a country is chosen, else the page's.
  const tErrPage = useT('errorsOnboarding'), tTradePage = useT('tradeArea')
  const tErrWizard = useTIn(wizardLocale, 'errorsOnboarding')
  const tTradeWizard = useTIn(wizardLocale, 'tradeArea')
  // languages-1: the where-you-trade step's heading and button follow the same rule (they were the en-GB WHERE_YOU_TRADE_COPY).
  const tWhereWizard = useTIn(wizardLocale, 'whereYouTrade'), tWherePage = useT('whereYouTrade')
  const tWhere = tWhereWizard ?? tWherePage
  const tErr = tErrWizard ?? tErrPage
  const tTrade = tTradeWizard ?? tTradePage
  const wordsLocale = wizardLocale ?? pageLocale
  const validateBasedStep = (): boolean => {
    if (!base || !signupCountries.data) return false
    const errs = baseAnswerErrors(base, signupCountries.data.countries)
    setBaseErrors(errs)
    return Object.keys(errs).length === 0
  }
  // ── V1: TWO FIELDS, NOT ONE STRING ────────────────────────────────────────────────────────────────
  // 🔴 THE ALTERNATIVE — splitting one field on whitespace — IS NOT AVAILABLE AND SHOULD NOT BE ADDED.
  // "van der Berg" yields first="van"; "Mary Jane Watson" yields last="Jane Watson" or "Watson"
  // depending on which end you take; a single-word name yields an empty last name that renders as a
  // trailing space in every greeting. A lossy split is worse than a null because it is indistinguishable
  // from a correct one. Asking is the only way to know.
  // `operatorName` (the full string) is now DERIVED from these two — operators.name still exists and is
  // still written, because Team, admin and /api/auth/me all read it.
  const [operatorFirstName, setOperatorFirstName] = useState('')
  const [operatorLastName, setOperatorLastName] = useState('')
  const operatorName = `${operatorFirstName.trim()} ${operatorLastName.trim()}`.trim()
  const [truckName, setTruckName] = useState('')
  const [password, setPassword] = useState('')

  // ── STEP 1 "About your truck" state ────────────────────────────────────────────────────────────────────
  // Logo is optional; held as a File until submit, then uploaded via the existing get_upload_url path (b-e-s-t
  // effort). Preview URL is object-URL only (revoked on change/close).
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  // CUISINE — up to 3 slots, each a <select> value ('' | a cuisine name | 'Other'); an "Other" slot carries
  // free text. Resolved cuisines (dedup, non-empty) are comma-joined to trucks.cuisine_type — the format the
  // live discovery filter splits on (see lib/cuisines.ts). Slots start at one empty select.
  const [cuisineSlots, setCuisineSlots] = useState<CuisineSlot[]>([{ value: '', other: '' }])
  // No emoji field in the wizard — the truck emoji is auto-derived from the first cuisine at submit
  // (emojiForCuisine) and changeable later in Settings.

  // ── STEP 2 "Finish setting up" (contact details) state ─────────────────────────────────────────────────
  const [contactPhone, setContactPhone] = useState('')
  const [phoneIsWhatsapp, setPhoneIsWhatsapp] = useState(false)
  // J2: optional promo code. Never validated, never blocks, never acknowledged — see the field markup.
  const [promoCode, setPromoCode] = useState('')
  const [termsAccepted, setTermsAccepted] = useState(false)
  // On the details step we DON'T render a second email input — the address is already captured. "change" reveals it.
  const [showEmailEdit, setShowEmailEdit] = useState(false)
  // Password show/hide. There is no confirm-password field, so single entry is only safe if they can SEE what
  // they typed — the eye toggle inside the field flips it. Default hidden.
  const [showPassword, setShowPassword] = useState(false)
  // Per-field validation, all checked AT ONCE per step (never one-at-a-time). Cleared as each field is edited.
  // Each holds a CODE (FieldErrorCode), worded at render — so the sentence follows the language, never the moment.
  const [fieldErrors, setFieldErrors] = useState<{ truck?: FieldErrorCode; cuisine?: FieldErrorCode; firstName?: FieldErrorCode; lastName?: FieldErrorCode; phone?: FieldErrorCode; password?: FieldErrorCode; email?: FieldErrorCode; terms?: FieldErrorCode }>({})
  // Refs so validation can FOCUS the first invalid field (the primary button stays enabled and validates on click).
  const truckRef = useRef<HTMLInputElement>(null)
  const cuisineRef = useRef<HTMLSelectElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)

  // Resolved cuisine list (dedup, non-empty). An 'Other' slot resolves to its free text.
  // Moved into CuisinePicker as the exported `resolveCuisines`, character-for-character, so Settings
  // resolves slots the same way this wizard does. Still computed here because the wizard needs it for
  // validation, for the emoji it derives, and for the string it submits.
  const resolvedCuisines = resolveCuisines(cuisineSlots)

  // waFromPhone — replicated VERBATIM from Settings (app/manage/[token]/page.tsx:6676; it is not exported).
  // Customer-facing `whatsapp` = the phone WHEN "this number is on WhatsApp" is ticked; else '' (NOT null —
  // trucks.whatsapp is NOT NULL with a '' default). Computing it at submit keeps it in sync with the final
  // phone + tick, reproducing Settings' re-sync-on-blur / clear-on-untick behaviour.
  const waFromPhone = (phone: string | null, isWa: boolean) => (isWa && (phone || '').trim() ? phone : '')

  // 🔴 PARTIAL-FAILURE GUARD. Once /api/signup has created the account, a retry (after the truck step fails)
  // must NOT re-run it — the account exists and a second create would 409 on a duplicate. This flag makes the
  // account step run at most once per modal lifetime; the retry re-runs sign-in → name → truck only.
  const [accountCreated, setAccountCreated] = useState(false)
  const [existing, setExisting] = useState(false)
  // CREATION PROGRESS. Once step 2 submits, the form is replaced by a 3-stage list that ticks off as each
  // WRITE returns — the confirmation trails the write, never leads it. A stage flips to 'done' only after its
  // server call returns ok; on failure it flips to 'error' (with the error shown at that row) and the chain
  // stops. 'account' ← /api/signup(+sign-in) · 'truck' ← create_truck · 'menu' ← the /manage import hand-off.
  type Stage = 'pending' | 'active' | 'done' | 'error'
  const [stages, setStages] = useState<{ account: Stage; truck: Stage; menu: Stage }>({ account: 'pending', truck: 'pending', menu: 'pending' })
  // Set ONLY after all three writes have genuinely returned ok — holds the dashboard token and switches the
  // view to the "Your account's ready" confirmation beat. The redirect fires on Continue, never automatically,
  // so the confirmation confirms done work rather than leading it. Null on any failure (the error state stays).
  const [readyToken, setReadyToken] = useState<string | null>(null)

  // Read POST-HYDRATION only — a lazy initialiser reading localStorage would make the first client render
  // disagree with the server HTML. Deferred a tick so the read isn't a synchronous setState in the effect
  // body (react-hooks/set-state-in-effect); the CTA simply renders for one frame before flipping to the
  // saved state, which is imperceptible and correct.
  useEffect(() => {
    if (typeof window === 'undefined' || !key) return
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(storeKey)
        if (raw !== null) setSavedUntil(raw)
        const savedEmail = localStorage.getItem(emailKey)
        if (savedEmail) setEmail(savedEmail)
      } catch { /* private mode — they just get the CTA again */ }
    }, 0)
    return () => clearTimeout(t)
  }, [storeKey, emailKey, key])

  // ── The primary "Set up my truck" path is GATED behind a PUBLIC env flag ─────────────────────────────
  // NEXT_PUBLIC_SIGNUP_PUBLIC is the client mirror of the server's SIGNUP_PUBLIC (which guards /api/signup).
  // While signup ships OFF, /api/signup returns 403 — so a visible "Set up my truck" button would walk the
  // highest-intent click straight into a refusal, the exact trap this component's own header warns against.
  // OFF → email-capture only (today's behaviour). ON → the primary button appears. One env var to flip, no
  // code change. It's a mirror, not the source of truth: the server flag still enforces; this only decides
  // whether we OFFER the door.
  //
  // ALSO requires a token: the in-modal signup POSTs { demo:<token> } to /api/signup, which claims the demo
  // by looking the truck up on dashboard_token — the customer order page surface only has a slug, which can't
  // drive that lookup, so setup is offered only where a token exists (dashboard + KDS). The slug surface
  // keeps the email-link path, which save-email accepts by slug.
  //
  // ── `|| isAdmin` — WHY, AND WHY IT IS NOT A HOLE ──────────────────────────────────────────────────
  // NEXT_PUBLIC_* is baked at BUILD time, so flipping NEXT_PUBLIC_SIGNUP_PUBLIC in Vercel to test the
  // demo→signup flow on production would reveal the setup path to every visitor, not just us. The admin
  // OR gives the one production tester the door without opening it publicly.
  //
  // 🔴 THIS IS NOT A CLIENT-TRUSTED AUTH DECISION. /api/signup already admits an admin session while
  // SIGNUP_PUBLIC is unset (app/api/signup/route.ts:52-61) — it re-reads the session server-side and
  // checks operators.is_admin against the database. So an admin completing signup is EXPECTED behaviour
  // that the server sanctions, and this flag only decides whether we RENDER the door the server would
  // have opened anyway. Forging `isAdmin` in the browser reveals a button and then earns a 403 — exactly
  // what a non-admin gets today, minus the button. The server is the gate; this is the mirror.
  // 🔴 demo-2: A SLUG IS ENOUGH NOW. /api/signup claims a demo by its dashboard token OR its slug (a slug only claims
  // a demo nobody has claimed yet), so the walkthrough and the customer order page — which hold the slug only — can
  // offer sign-up too. Before demo-2 this required the token, and the order page always fell back to "Save my menu".
  const canSetup = (process.env.NEXT_PUBLIC_SIGNUP_PUBLIC === 'true' || isAdmin) && !!(token || slug)

  // demo-email: the reminder's sign-up link — opened once, after mount (so the pre-fill in setOpen has its browser memory to read).
  const autoOpened = useRef(false)
  useEffect(() => {
    if (!autoOpen || autoOpened.current) return
    autoOpened.current = true
    const t = setTimeout(() => setOpen(true), 0)
    return () => clearTimeout(t)
  }, [autoOpen])   // eslint-disable-line react-hooks/exhaustive-deps -- setOpen is this render's; it is called once

  // ── THE ONE PLACE THE VARIANT IS DECIDED ────────────────────────────────────────────────────────
  // Order matters. `saveOnly` wins first: when there is no setup path on offer, the upload/sample
  // distinction is moot — both would be promising a door that isn't there. Only once setup IS offered
  // does it matter whether they have a menu of their own to carry across.
  const copyVariant: DemoCopyVariant =
    !canSetup ? 'saveOnly' : extractionSource === 'template' ? 'sample' : 'upload'
  // An explicit `label` still wins — the loop-complete card passes its own, and that call site's wording
  // is its own decision. Omitted → the variant's button, which is what every banner uses.
  const triggerLabel = (canSetup && setupLabel) ? setupLabel : (label ?? tPage(`${copyVariant}.bannerButton`))
  /** The words of an error held in state: the route's own string as it came, or our code's sentence. */
  const errorText = (e: DemoError | null): string | null => (e == null ? null : typeof e === 'string' ? e
    : 'server' in e ? errorTextIn([tErr, tTrade] as never[], e.server, t(`error.${e.code}`)) : t(`error.${e.code}`))
  /** The words of a field's error code. The phone's malformed-number sentence is the shared one (lib/phone-message). */
  const fieldErrorText = (c: FieldErrorCode | undefined): string | null =>
    !c ? null : c === 'phoneInvalid' ? phoneErrorMessage('phone_number', signupPhone, wordsLocale) : t(`fieldError.${c}`)

  // Shared capture for the "just email me a link" fallback (saveOnly). POSTs the address (same call, same
  // body, same ok:false handling as before) and returns the deletion date on success, or null on failure with
  // the error already surfaced. The self-serve signup path no longer routes through here — /api/signup itself
  // claims the demo, so no separate save-email round-trip is needed on the setup path.
  const doSave = async (): Promise<string | null> => {
    setBusy(true); setError(null)
    try {
      const res = await fetch('/api/demo/save-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...(token ? { token } : { slug }), email: email.trim() }),
      })
      const data = await res.json()
      if (!data.ok) { setError({ server: data, code: 'saveFailed' }); return null }
      const until = data.deletionDate ?? ''
      try {
        localStorage.setItem(storeKey, until)
        localStorage.setItem(emailKey, email.trim())
      } catch { /* private mode */ }
      // demo-emails-dedupe-1: `alreadySent` — this demo's link already went to this address, so nothing was sent again; not an error.
      if (data.emailSent === false && !data.alreadySent) {
        setError(data.warning ?? { code: 'savedNoEmail' })
      }
      return until
    } catch {
      setError({ code: 'unreachable' })
      return null
    } finally {
      setBusy(false)
    }
  }

  // SECONDARY — "just email me a link": save, then show the confirmation state. Unchanged from today.
  const saveOnly = async () => {
    const until = await doSave()
    if (until !== null) { setSavedUntil(until); setJustSaved(true) }
  }

  // Closing always clears the just-saved flag AND rewinds the wizard to the landing view, so the NEXT open
  // (e.g. from the post-save "Set up my truck →" CTA) starts on the email/setup form, not the confirmation or
  // a half-finished step. The captured answers (email/name/truck) and the accountCreated guard PERSIST — so a
  // visitor who closed mid-signup after their account was created resumes without re-typing or re-creating.
  const closeModal = () => {
    setOpen(false); setJustSaved(false); setStep('landing'); setShowEmailEdit(false); setShowPassword(false); setFieldErrors({})
    setStages({ account: 'pending', truck: 'pending', menu: 'pending' })
    setReadyToken(null)
    if (logoPreview) { try { URL.revokeObjectURL(logoPreview) } catch { /* noop */ } }
  }

  // ── STEP-1 CUISINE + LOGO HELPERS ──────────────────────────────────────────────────────────────────────
  const clearFieldErr = (k: keyof typeof fieldErrors) =>
    setFieldErrors(p => (p[k] ? { ...p, [k]: undefined } : p))

  // The truck emoji is NOT chosen here — it's auto-derived from the first cuisine at submit (emojiForCuisine),
  // and changeable later in Settings. So the cuisine handlers just update the slots + clear the error.
  // (setCuisineValue / setCuisineOther / addCuisineSlot / removeCuisineSlot moved into CuisinePicker —
  //  it owns the row mutations now and hands back the whole array. `clearFieldErr('cuisine')` still fires
  //  on every change, at the component's onChange, exactly as these four did.)

  const onLogoPick = (file: File | null) => {
    if (logoPreview) { try { URL.revokeObjectURL(logoPreview) } catch { /* noop */ } }
    setLogoFile(file)
    setLogoPreview(file ? URL.createObjectURL(file) : null)
  }

  // ── VALIDATION — per step, ALL fields at once, inline (never one-at-a-time) ───────────────────────────────
  // Step 1 (Your truck) validates on Continue; step 2 (Your details) on submit. The primary button stays
  // ENABLED and validates on click, so nobody fills the form only to learn a rule afterwards. On failure each
  // sets every inline error and FOCUSES the first invalid field.
  // STEP 1 "About your truck": name · truck · cuisine.
  const validateTruckStep = (): boolean => {
    const errs: typeof fieldErrors = {}
    // (f) BOTH REQUIRED. Last name optional was considered and rejected: this is the name that goes on
    // a real business relationship — invoices, support, the emails Dominic answers himself — and a
    // first-name-only operator is someone we cannot address properly the first time it matters. It is
    // also two words at signup versus a data-quality problem that can never be repaired afterwards,
    // because a missing last name is indistinguishable from one nobody asked for.
    if (operatorFirstName.trim().length < 2) errs.firstName = 'firstName'
    if (operatorLastName.trim().length < 2) errs.lastName = 'lastName'
    if (truckName.trim().length < 2) errs.truck = 'truck'
    if (resolvedCuisines.length === 0) errs.cuisine = 'cuisine'
    setFieldErrors(errs)
    if (errs.firstName || errs.lastName) nameRef.current?.focus()
    else if (errs.truck) truckRef.current?.focus()
    else if (errs.cuisine) cuisineRef.current?.focus()
    return Object.keys(errs).length === 0
  }
  // STEP 2 "Finish setting up" (contact details): phone · email · password · terms. Password rule MIRRORS the
  // server (app/api/signup/route.ts: `const MIN_PASSWORD = 8` → `if (password.length < MIN_PASSWORD)`),
  // byte-for-byte. Terms must be ACTIVELY ticked (blocks submit).
  //
  // I4 — PHONE IS NOW REQUIRED. It reaches customers in every transactional email and on the public
  // discovery feed, so a truck without one degrades those silently. Two rules, deliberately separate:
  // EMPTY is its own message (the field just moved from optional, so "invalid" would be misleading), and
  // MALFORMED reuses isPlausiblePhone — the permissive check Settings already applies. Both run in the same
  // pass as the other three, so the operator sees everything wrong at once rather than one at a time.
  const validateDetailsStep = (): boolean => {
    const errs: typeof fieldErrors = {}
    if (!contactPhone.trim()) errs.phone = 'phoneMissing'
    else if (signupPhone && !isPlausiblePhone(contactPhone, signupPhone.phoneCountry, signupPhone.phoneCheck)) errs.phone = 'phoneInvalid'
    if (!email.includes('@')) errs.email = 'email'
    if (password.length < 8) errs.password = 'password'
    if (!termsAccepted) errs.terms = 'terms'
    setFieldErrors(errs)
    if (errs.email) setShowEmailEdit(true)   // reveal the hidden email so the error has somewhere to point
    if (errs.email) setTimeout(() => emailRef.current?.focus(), 0)   // input mounts once showEmailEdit flips
    else if (errs.password) passwordRef.current?.focus()
    return Object.keys(errs).length === 0
  }

  // ── SETUP ORCHESTRATION — the whole handover, in order, each call checked ────────────────────────────────
  // Order: (a) /api/signup → sign in → (c) update-profile(name) → (b) create_truck →
  //   (d) update_settings(cuisine_type/truck_emoji/contact_phone/whatsapp/phone_is_whatsapp) → (e) logo → redirect.
  // (a)+(b) are CRITICAL — a failure keeps them in the wizard with the real error; the retry re-runs (a is
  //   guarded by accountCreated, never re-created). (c)+(d)+(e) are BEST-EFFORT — log, continue, redirect
  //   anyway (every field there is editable in Settings; a blocked signup is far worse than a missing logo).
  // NOTHING navigates until (b) succeeds.
  const runSetup = async () => {
    if (!validateDetailsStep()) return   // validate step 2 (all at once) before any state flip or server write
    setBusy(true); setError(null); setExisting(false)
    // Seed the progress list. On a RETRY the account already exists (accountCreated) → its row starts 'done',
    // never re-shown as in-flight; the rest reset to run again.
    setStages({ account: accountCreated ? 'done' : 'active', truck: 'pending', menu: 'pending' })
    const supabase = createSupabaseBrowserClient()

    // (a) ACCOUNT — /api/signup { email, password, demo:<token> }. Guarded so a retry never re-creates it.
    // Terms acceptance is RECORDED server-side unconditionally here (operators.terms_accepted_at +
    // terms_version, app/api/signup/route.ts:119-120) — the modal's tick is the client gate; no contract change.
    if (!accountCreated) {
      try {
        const res = await fetch('/api/signup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // J2: signup_code rides along. It is NOT part of validateDetailsStep and never can be — an
          // unrecognised or absent code must not stand between an operator and an account.
            // V1: the split names travel WITH signup so operators gets all three columns on its first
          // insert — and so the verification email, which is sent inside /api/signup, can greet them by
          // their real first name instead of the local part of their address.
          body: JSON.stringify({
            email: email.trim(), password, demo: token || slug, signup_code: promoCode.trim(),
            first_name: operatorFirstName.trim(), last_name: operatorLastName.trim(),
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!data.ok) {
          // 409 existing / 403 gate closed / validation — surface the real message and stay put. The account
          // was NOT created, so leaving the guard false is correct: the button becomes a normal retry.
          setStages(s => ({ ...s, account: 'error' }))
          setError({ server: data, code: 'createAccountFailed' })
          setExisting(!!data.existing)
          setBusy(false); return
        }
        // Account is REALLY made now — only now may its row show progress complete (it flips to 'done' after
        // sign-in below, so the confirmation trails the whole account step, not just the signup POST).
        setAccountCreated(true)
      } catch {
        setStages(s => ({ ...s, account: 'error' }))
        setError({ code: 'unreachable' })
        setBusy(false); return
      }
    }

    // SIGN IN — establishes the cookie session /api/setup requires. Idempotent, so it is safe on every retry.
    // If it fails AFTER the account exists, we can't create the truck in-modal — send them to /login to carry
    // on (the account is real). We never re-create; accountCreated stays true.
    const { error: signInErr } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (signInErr) {
      window.location.assign('/login?message=signed_up')
      return
    }
    // Account fully done (created + signed in); the truck step begins.
    setStages(s => ({ ...s, account: 'done', truck: 'active' }))

    // (c) NAME — best-effort via /api/auth/update-profile { name }. A missing name is cosmetic; it must NEVER
    // block the chain. We still CHECK the response (not fire-and-forget) — we just log a non-ok and move on.
    try {
      const res = await fetch('/api/auth/update-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // V1: all three columns. /api/auth/update-profile already accepted first_name/last_name — it
        // was only ever sent `name`. Still best-effort, still non-blocking.
        body: JSON.stringify({ name: operatorName, first_name: operatorFirstName.trim(), last_name: operatorLastName.trim() }),
      })
      if (!res.ok) console.error('[demo-signup] name update non-ok (non-blocking):', res.status)
    } catch (e) {
      console.error('[demo-signup] name update failed (non-blocking):', e)
    }

    // (b) TRUCK — /api/setup action=create_truck { name:<truck name> }. CRITICAL. On ok:false we STAY in the
    // modal with the real error; the submit button then re-runs runSetup, re-attempting ONLY this (a guarded).
    // Both response shapes carry the token: fresh { truck: result.truck } and idempotent { truck: existing[0],
    // resumed: true } (existing[0] selects id, dashboard_token, setup_step) — read it from either.
    let dashboardToken: string | null = null
    try {
      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // I4: contact_phone travels with create_truck so the SERVER can require it. Step (d) below still
        // sends it via update_settings (together with whatsapp/phone_is_whatsapp, untouched) — that write
        // is best-effort and always was, which is exactly why the mandatory one cannot live there.
        // P3: the WhatsApp tick rides with the phone so provisioning can set preferred_contact_method
        // in the same insert. NO new input — this is the tick that already sits under the phone field.
        body: JSON.stringify({
          action: 'create_truck',
          name: truckName.trim(),
          contact_phone: contactPhone.trim(),
          phone_is_whatsapp: phoneIsWhatsapp,
          ...(base ? baseAnswerBody(base) : {}),
          ...signupSignalsBody(signupCountries.data),   // country-detection
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!data.ok) {
        setStages(s => ({ ...s, truck: 'error' }))
        setError({ server: data, code: 'truckCreateFailed' })
        setBusy(false); return
      }
      dashboardToken = data.truck?.dashboard_token ?? null
    } catch {
      setStages(s => ({ ...s, truck: 'error' }))
      setError({ code: 'truckUnreachable' })
      setBusy(false); return
    }

    // 🔴 Never redirect blind. If create_truck succeeded but returned no token, we cannot build the /manage
    // hand-off — surface it and keep them in the modal rather than navigating to a broken URL.
    if (!dashboardToken) {
      setStages(s => ({ ...s, truck: 'error' }))
      setError({ code: 'truckNoToken' })
      setBusy(false); return
    }
    // Truck row exists — mark it done ONLY now (after create_truck returned a token) and start the menu step.
    // The best-effort settings + logo writes below run under this "Loading your menu" phase; they never block
    // or fail the flow, so the menu row stays 'active' right up to the redirect.
    setStages(s => ({ ...s, truck: 'done', menu: 'active' }))

    // (d) SETTINGS — /api/manage update_settings, the SAME action + top-level-field shape Settings uses
    // (allowlist covers all five: cuisine_type, truck_emoji, contact_phone, whatsapp, phone_is_whatsapp —
    // app/api/manage/route.ts:796-801). BEST-EFFORT: log and carry on. `truck_emoji` is AUTO-derived from the
    // first cuisine (no emoji field in the wizard — changeable later in Settings). `whatsapp` is derived via
    // waFromPhone (Settings' exact rule) so it clears to '' when the tick is off.
    try {
      const res = await fetch('/api/manage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: dashboardToken,
          action: 'update_settings',
          cuisine_type: resolvedCuisines.join(', '),
          truck_emoji: emojiForCuisine(resolvedCuisines[0]),
          contact_phone: contactPhone.trim(),
          whatsapp: waFromPhone(contactPhone.trim(), phoneIsWhatsapp),
          phone_is_whatsapp: phoneIsWhatsapp,
        }),
      })
      if (!res.ok) console.error('[demo-signup] update_settings non-ok (non-blocking):', res.status)
    } catch (e) {
      console.error('[demo-signup] update_settings failed (non-blocking):', e)
    }

    // (e) LOGO — best-effort via the existing get_upload_url path (PUT to signed URL → write logo_storage_path).
    if (logoFile) {
      try {
        const up = await fetch('/api/manage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: dashboardToken, action: 'get_upload_url', filename: logoFile.name, content_type: logoFile.type }),
        })
        const upData = await up.json().catch(() => ({}))
        if (up.ok && upData.upload_url && upData.path) {
          await fetch(upData.upload_url, { method: 'PUT', body: logoFile, headers: { 'Content-Type': logoFile.type } })
          await fetch('/api/manage', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: dashboardToken, action: 'update_settings', logo_storage_path: upData.path }),
          })
        } else {
          console.error('[demo-signup] logo upload url non-ok (non-blocking):', up.status)
        }
      } catch (e) {
        console.error('[demo-signup] logo upload failed (non-blocking):', e)
      }
    }

    // Everything critical landed and the best-effort writes have returned. Mark the last row done and show the
    // "Your account's ready" confirmation beat — the redirect fires on Continue (openTruck), NOT here — so the
    // confirmation trails genuinely-completed work rather than leading it. (Skip /setup entirely: its identity
    // step only re-asks the truck name we already wrote — Continue goes straight to the menu import wizard.)
    setStages(s => ({ ...s, menu: 'done' }))
    setReadyToken(dashboardToken)
    setBusy(false)
  }

  // Fired by the confirmation beat's "Continue →" — the ONLY place the hand-off to Manage happens now.
  const openTruck = () => {
    if (!readyToken) return
    window.location.assign(`/manage/${encodeURIComponent(readyToken)}?import=demo`)
  }

  // POST-SAVE, modal closed. The demo's most valuable slot must never go dead, so when setup is open we keep
  // a live CTA here instead of a status label — the SAME "Set up my truck →" label + modal as the primary
  // action, so it reads as one destination, not two. It opens the modal on the SETUP form (justSaved=false),
  // email pre-filled, button ready.
  //
  // Signup OFF (or the slug-only surface) → there is no honest CTA to offer (a "set up" button would lead to
  // a 403), so keep today's status label with the retention date. The date still reaches them via the modal
  // success state and the return email regardless — this label is a convenience, not the only carrier.
  if (savedUntil !== null && !open) {
    if (canSetup) {
      return (
        <button
          type="button"
          onClick={() => { setJustSaved(false); setOpen(true) }}
          className={className ?? 'shrink-0 bg-orange-600 hover:bg-orange-700 text-white text-xs font-black px-4 py-1.5 rounded-lg whitespace-nowrap shadow-sm'}
        >
          {tPage('postSaveButton')}
        </button>
      )
    }
    return (
      <span className="text-xs font-bold text-slate-600 whitespace-nowrap">
        {tPage('savedStatus', { hasDate: savedUntil ? 'yes' : 'no', date: savedUntil })}
      </span>
    )
  }

  // The "You’re all set" confirmation shows ONLY right after a save-only action (justSaved), never on a
  // re-open from the post-save CTA — which lands on the setup form with the email pre-filled instead.
  const showConfirmation = savedUntil !== null && justSaved
  // The two identity steps share the import wizard's chrome (border header/footer, left h3, stepper); the
  // landing + confirmation views keep the lightweight centred capture chrome.
  const inWizard = step === 'based' || step === 'truck' || step === 'details'
  // In-progress once creation has started (any stage past 'pending'): the details form is replaced by the
  // progress list, and the ‹ back control is suppressed so the flow can't be rewound mid-creation.
  const inProgress = stages.account !== 'pending'
  // All writes returned ok → show the confirmation beat (Continue → redirect) instead of the progress list.
  const ready = readyToken !== null

  return (
    <>
      {/* ORANGE. Slate was tried and it "belonged" too well — it read as chrome, and this is the ONLY
          forward action in the entire demo, so blending in is the one thing it cannot do.
          The earlier warm-on-warm objection no longer holds: that was against a SOLID amber-400 ground.
          Against the muted amber-100 the orange separates cleanly, and now that the "Not available in demo"
          chips are amber too, orange means exactly ONE thing on every demo surface — the thing to click.
          Deliberately heavier than the surrounding chrome (font-black, shadow) so it reads as the primary
          action on the screen rather than a control in a status bar. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? 'shrink-0 bg-orange-600 hover:bg-orange-700 text-white text-xs font-black px-4 py-1.5 rounded-lg whitespace-nowrap shadow-sm'}
      >
        {triggerLabel}
      </button>

      {/* PORTAL TO <body> — this modal is position:fixed, but DemoModeBanner's action slot
          (components/DemoModeBanner.tsx:42) uses `-translate-y-1/2`, and a transformed ancestor becomes the
          containing block for fixed descendants → inset-0 resolved to a button-sized box at the banner's
          right edge (silent, no error). Portalling out to <body> escapes that ancestor entirely, so inset-0
          means the viewport again. Same SSR guard + createPortal pattern as DemoUpload.tsx:258-259. */}
      {open && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[90] bg-black/60 flex items-center justify-center p-4"
          onClick={() => {
            // Backdrop-click dismissal fires ONLY on 'landing'. Both wizard steps ('truck' AND 'details') are
            // therefore blocked — typed answers are too expensive to lose to a stray click; the × and the ‹ back
            // control are the only ways out. This is the ONLY dismissal path from a backdrop click (the card
            // stops propagation just below; the only other closeModal callers are the two × buttons). There is
            // no Escape-to-close handler anywhere, so Escape already never dismisses any view. NB: guard on the
            // POSITIVE 'landing', not a negative against a step name the machine might rename — a stale
            // `step !== 'setup'` here was the earlier "step 1 closes" bug.
            if (!busy && step === 'landing') closeModal()
          }}>
          {/* Fixed-height flex shell (reference manual): header shrink-0 · body flex-1 min-h-0
              overflow-y-auto · footer shrink-0. Card matches the import wizard's max-w-md upload/done variant
              (rounded-2xl shadow-2xl) so the modal reads as step 1 of the SAME wizard. */}
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl flex flex-col max-h-[90vh] text-left"
            onClick={e => e.stopPropagation()} role="dialog" aria-modal="true">
            {inWizard ? (
              // WIZARD-STEP HEADER — matches the import wizard's review/kitchen header verbatim: p-5 border-b,
              // left-aligned font-black h3, × top-right, with the shared stepper below.
              <div className="p-5 border-b border-slate-100 shrink-0 relative">
                {/* BACK — details→truck→landing, one step at a time. Hidden while busy AND once creation has
                    started (can't rewind mid-write, and the account/truck may already exist). */}
                {!busy && !inProgress && (
                  <button type="button" aria-label={t('back')}
                    onClick={() => setStep(step === 'details' ? 'truck' : step === 'truck' ? 'based' : 'landing')}
                    className="absolute top-4 left-4 text-slate-400 hover:text-slate-600 text-2xl leading-none">‹</button>
                )}
                <div className="flex items-start justify-between gap-3 pl-6">
                  <h3 className="font-black text-slate-900">{step === 'based' ? tWhere('stepHeading') : step === 'truck' ? t('truckStepHeading') : t('detailsStepHeading')}</h3>
                  {!busy && (
                    <button type="button" onClick={closeModal} aria-label={t('close')}
                      className="text-slate-400 hover:text-slate-600 text-2xl leading-none -mt-1 flex-shrink-0">×</button>
                  )}
                </div>
                {/* STEPPER — reproduces renderWizardStepper (app/manage/[token]/page.tsx:2263-2276). BOTH modal
                    steps sit under ONE entry, "Your details" (current); Menu · Allergens · Kitchen setup ·
                    Schedule follow as display-only (no navigation here). Short list, NOT the hasExtras variant —
                    the modal can't know whether extras exist, and a step appearing later beats one disappearing.
                    Scrolls horizontally in its own track (5 pills > max-w-md) so the modal body never does. */}
                <div className="flex items-center gap-1.5 mt-2 overflow-x-auto -mx-1 px-1 pb-1">
                  {(['details', 'menu', 'allergens', 'kitchen', 'schedule'] as const).map(key => ({ key, label: t(`stepper.${key}`) })).map((s, i, arr) => (
                    <Fragment key={s.key}>
                      <span className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold shrink-0 ${s.key === 'details' ? 'bg-slate-900 text-white' : 'text-slate-400'}`}>
                        <span className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] ${s.key === 'details' ? 'bg-white text-slate-900' : 'bg-slate-200 text-slate-600'}`}>{i + 1}</span>
                        {s.label}
                      </span>
                      {i < arr.length - 1 && <span className="text-slate-300 text-xs shrink-0">›</span>}
                    </Fragment>
                  ))}
                </div>
              </div>
            ) : (
              // LANDING / CONFIRMATION HEADER — the lightweight capture, unchanged.
              <div className="px-6 pt-6 pb-4 shrink-0 relative">
                <h3 className="font-black text-slate-900 text-center px-6">
                  {showConfirmation ? t('confirmationHeading') : t(`${copyVariant}.heading`)}
                </h3>
                {!showConfirmation && (
                  <p className="text-sm text-slate-600 text-center mt-1">
                    {t(`${copyVariant}.sub`)}
                  </p>
                )}
                {!busy && (
                  <button type="button" onClick={closeModal} aria-label={t('close')}
                    className="absolute top-4 right-5 text-slate-400 hover:text-slate-600 text-2xl leading-none">×</button>
                )}
              </div>
            )}

            {/* ⚠️ THE `py-2` IS LOAD-BEARING — do not "tidy" it back to `px-6`.
                This div is `overflow-y-auto`, which makes it a CLIPPING box. Its first and last children
                sit flush against that edge, and `focus:ring-2` paints 2px OUTSIDE the input's border-box
                (Tailwind rings have no offset), so with horizontal-only padding the ring was sliced off
                along the top of the email field and along the bottom of the privacy link.
                The wizard branch never showed this because `p-5` already gives it 20px on every side —
                that padding is the whole reason those inputs are fine, not anything about the inputs
                themselves. So the remedy here is the SAME remedy: vertical padding on this container.
                NOT a per-input ring-offset, and NOT `overflow-visible` — the overflow is what makes the
                fixed-height flex shell scroll on a short viewport (header shrink-0 · body flex-1 min-h-0
                overflow-y-auto · footer shrink-0), and removing it would trap content off-screen on a
                phone. 8px is comfortably more than the 2px the ring needs. */}
            <div className={`flex-1 min-h-0 overflow-y-auto ${inWizard ? 'p-5' : 'px-6 py-2'}`}>
              {showConfirmation ? (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">
                    {t('confirmEmailed')}
                  </p>
                  {savedUntil && (
                    <p className="text-sm text-slate-600">
                      {t.rich('confirmKeepUntil', { date: savedUntil, b: c => <strong>{c}</strong> })}
                    </p>
                  )}
                  {error && <p className="text-sm text-amber-700">{errorText(error)}</p>}
                </div>
              ) : step === 'based' ? (
                // "Where's your truck based?" (Phase 2D-1) — client state only, like the truck step.
                signupCountries.data && base ? (
                  <WhereBasedStep countries={signupCountries.data.countries} guessedCode={signupCountries.data.guess.fromLocation ? signupCountries.data.guess.code : null}
                    value={base} errors={baseErrors} onChange={a => { setBase(a); setBaseErrors({}) }} />
                ) : (
                  <p className="text-sm text-slate-500">{signupCountries.error ?? t('loading')}</p>
                )
              ) : step === 'truck' ? (
                // STEP 1 "About your truck" — client state only; nothing is written until step 2 submits.
                <div className="space-y-4">
                  {/* V1: Your name — TWO fields. `autoComplete` given-name/family-name so a password
                      manager fills both correctly; a single "name" field made that a guess too. */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="demo-first-name" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t('firstName')}</label>
                      <input
                        id="demo-first-name" ref={nameRef} type="text" autoComplete="given-name" value={operatorFirstName} autoFocus
                        onChange={e => { setOperatorFirstName(e.target.value); clearFieldErr('firstName') }}
                        placeholder={t('firstName')}
                        className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 ${fieldErrors.firstName ? 'border-red-400' : 'border-slate-200'}`}
                      />
                    </div>
                    <div>
                      <label htmlFor="demo-last-name" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t('lastName')}</label>
                      <input
                        id="demo-last-name" type="text" autoComplete="family-name" value={operatorLastName}
                        onChange={e => { setOperatorLastName(e.target.value); clearFieldErr('lastName') }}
                        placeholder={t('lastName')}
                        className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 ${fieldErrors.lastName ? 'border-red-400' : 'border-slate-200'}`}
                      />
                    </div>
                    {(fieldErrors.firstName || fieldErrors.lastName) && (
                      <p className="col-span-2 text-xs text-red-600 -mt-1">{fieldErrorText(fieldErrors.firstName || fieldErrors.lastName)}</p>
                    )}
                  </div>

                  {/* Truck name */}
                  <div>
                    <label htmlFor="demo-truck" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t('truckName')}</label>
                    <input
                      id="demo-truck" ref={truckRef} type="text" autoComplete="organization" value={truckName}
                      onChange={e => { setTruckName(e.target.value); clearFieldErr('truck') }}
                      placeholder={t('truckNamePlaceholder')}
                      className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 ${fieldErrors.truck ? 'border-red-400' : 'border-slate-200'}`}
                    />
                    {fieldErrors.truck && <p className="text-xs text-red-600 mt-1">{fieldErrorText(fieldErrors.truck)}</p>}
                  </div>

                  {/* Cuisine — up to 3 native selects (alphabetical), "+ Choose another" reveals the next, chips
                      appear at 2+, "Other…" reveals free text. Comma-joined to trucks.cuisine_type. The truck's
                      emoji is auto-derived from the FIRST cuisine at submit — no emoji field is shown here
                      (it's changeable later in Settings). */}
                  <div>
                    <label htmlFor="demo-cuisine-0" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t('cuisine')}</label>
                    {/* ⚠️ EXTRACTED, NOT REWRITTEN. This markup moved verbatim into
                        components/shared/CuisinePicker so Settings offers the same control; the ids, the
                        classes, the "Other…" behaviour, the 3-row cap and the chips are byte-identical to
                        what stood here. `clearFieldErr` is applied at the onChange below, where the inline
                        setters used to call it — the component itself owns no error state. */}
                    <CuisinePicker
                      slots={cuisineSlots}
                      onChange={next => { setCuisineSlots(next); clearFieldErr('cuisine') }}
                      idPrefix="demo"
                      firstSelectRef={cuisineRef}
                      invalid={!!fieldErrors.cuisine}
                    />
                    {fieldErrors.cuisine && <p className="text-xs text-red-600 mt-1">{fieldErrorText(fieldErrors.cuisine)}</p>}
                  </div>

                  {/* Logo — optional. NO placeholder tile: only the upload control shows until a file is picked
                      (an empty plate icon reads as a broken image). Once picked → preview + Change/Remove. */}
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t.rich('logoLabel', { opt: c => <span className="normal-case font-normal text-slate-400">{c}</span> })}</label>
                    {logoPreview ? (
                      <div className="flex items-center gap-3">
                        <div className="w-14 h-14 rounded-xl border border-slate-200 overflow-hidden shrink-0">
                          {/* eslint-disable-next-line @next/next/no-img-element -- transient object-URL blob preview; next/image can't optimise it */}
                          <img src={logoPreview} alt={t('logoPreviewAlt')} className="w-full h-full object-contain p-1" />
                        </div>
                        <label className="inline-flex items-center gap-2 text-sm font-semibold rounded-lg border border-slate-300 px-3 py-1.5 cursor-pointer hover:bg-slate-50">
                          {t('changeLogo')}
                          <input type="file" accept="image/*" className="sr-only"
                            onChange={e => { onLogoPick(e.target.files?.[0] || null); e.currentTarget.value = '' }} />
                        </label>
                        <button type="button" onClick={() => onLogoPick(null)}
                          className="text-xs text-slate-400 hover:text-slate-600 underline">{t('removeLogo')}</button>
                      </div>
                    ) : (
                      <label className="inline-flex items-center gap-2 text-sm font-semibold rounded-lg border border-slate-300 px-3 py-1.5 cursor-pointer hover:bg-slate-50">
                        {t('uploadLogo')}
                        <input type="file" accept="image/*" className="sr-only"
                          onChange={e => { onLogoPick(e.target.files?.[0] || null); e.currentTarget.value = '' }} />
                      </label>
                    )}
                  </div>
                </div>
              ) : step === 'details' ? (
                // STEP 2 "Finish setting up" (contact details) — the ONLY step that writes (on submit). Views:
                //   ready      → the "Your account's ready" confirmation beat (all writes returned).
                //   inProgress → the progress list (each row flips to ✓ only after its write returns; ✕ on fail).
                //   else       → the form.
                ready ? (
                  <div className="space-y-2 py-3 text-center">
                    <p className="text-4xl">✅</p>
                    <h4 className="font-black text-slate-900 text-lg">{t('readyTitle')}</h4>
                    <p className="text-sm text-slate-600">{t('readyBody')}</p>
                  </div>
                ) : inProgress ? (
                  <div className="space-y-3 py-2">
                    <p className="text-sm text-slate-600 mb-1">{t('hangTight')}</p>
                    {(['account', 'truck', 'menu'] as const).map(key => ({ key, label: t(`stage.${key}`) })).map(row => {
                      const st = stages[row.key]
                      // ── 🔴 "YOU ALREADY HAVE AN ACCOUNT" IS A RECOGNITION, NOT A FAILED STEP. ──────
                      // /api/signup answers 409 + { existing: true } for an address that already has an
                      // account, and runSetup sets stages.account = 'error' to stop the chain. That is
                      // correct as CONTROL FLOW — nothing may proceed — and wrong as PRESENTATION: it
                      // rendered a red ✕ labelled "failed" over copy that says "sign in instead".
                      // Colour and icon beat words at a glance, so a person who has simply forgotten
                      // they have an account was told they had done something wrong.
                      // 🔴 THE COPY WAS NEVER THE PROBLEM AND IS UNCHANGED. Only the icon, the colours
                      // and the screen-reader label change, and only for this one case.
                      // ⚠️ SCOPED TO THE ACCOUNT ROW DELIBERATELY, not to `existing` alone. `existing`
                      // is component-level state; keying on it by itself would restyle whichever row
                      // happened to be in error. Today only the account row can be, because the 409
                      // returns before the truck step — but that is a property of runSetup's ordering,
                      // not of this JSX, and it must not be relied on from here.
                      // ⚠️ `st === 'error'` STAYS in the test. A recognised account is still a stopped
                      // chain; this decides how it LOOKS, never whether it happened.
                      const recognised = row.key === 'account' && st === 'error' && existing
                      return (
                        <div key={row.key} className="flex items-start gap-3">
                          <span className="mt-0.5 w-5 h-5 shrink-0 flex items-center justify-center">
                            {st === 'done' ? <span className="text-green-600 text-base font-bold" aria-label={t('stageState.done')}>✓</span>
                              // ⚠️ BEFORE the generic error branch, so the recognition wins. An INFORMATION
                              // mark, not a cross in red: nothing failed, and nothing here should look as
                              // though it did. aria-label says the same thing the eye does — "failed" was
                              // the wrong word for a screen reader as much as red was the wrong colour.
                              // 🔴 AN SVG, NOT THE CHARACTER "ℹ" (U+2139), AND THAT WAS NOT THE FIRST TRY.
                              // U+2139 has EMOJI presentation by default, so Chrome drew it as a blue
                              // rounded tile — a coloured app-icon sitting beside two monochrome glyphs —
                              // and `text-slate-500` did nothing to it, because a colour emoji ignores
                              // `color`. getComputedStyle still reported slate-500, so the CLASS looked
                              // right while the PIXELS were blue: the same trap as measuring a box instead
                              // of the ink. Drawn as a path with `fill="currentColor"`, it is genuinely
                              // slate and genuinely monochrome, and it inherits any future colour change.
                              // ⚠️ Sized to match the ✓/✕ optically (14px against their 16px text glyph).
                              : recognised ? (
                                <svg viewBox="0 0 16 16" width="14" height="14" className="text-slate-500" fill="currentColor"
                                  role="img" aria-label={t('stageState.recognised')}>
                                  <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 1.5A5.5 5.5 0 1 1 8 13.5 5.5 5.5 0 0 1 8 2.5Z" />
                                  <circle cx="8" cy="4.9" r="1" />
                                  <path d="M7.15 6.9h1.7v5h-1.7z" />
                                </svg>
                              )
                              : st === 'error' ? <span className="text-red-600 text-base font-bold" aria-label={t('stageState.failed')}>✕</span>
                              : st === 'active' ? <span className="w-4 h-4 border-2 border-slate-200 border-t-orange-500 rounded-full animate-spin" aria-label={t('stageState.active')} />
                              : <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-200" aria-label={t('stageState.pending')} />}
                          </span>
                          <div className="min-w-0">
                            {/* ⚠️ `recognised` is tested BEFORE 'error' here too. Leaving the label red
                                while the icon turned neutral would be worse than either alone — two
                                signals disagreeing. Slate-900 semibold: this is the row that stopped,
                                so it stays prominent; it simply stops being alarming. */}
                            <p className={`text-sm ${recognised ? 'text-slate-900 font-semibold' : st === 'done' ? 'text-slate-500' : st === 'error' ? 'text-red-600 font-semibold' : st === 'active' ? 'text-slate-900 font-semibold' : 'text-slate-400'}`}>{row.label}</p>
                            {st === 'error' && error && (
                              // ⚠️ THE MESSAGE COLOUR MOVES TOO. Red text under a neutral icon would put
                              // the failure signal straight back. slate-600 is the modal's ordinary body
                              // colour — the sentence reads as information, which is what it is.
                              // 🔴 THE SENTENCE ITSELF IS UNTOUCHED, and so is the link's href.
                              // ⚠️ THE LINK GOES ORANGE — the modal's action colour (bg-orange-600,
                              // accent-orange-600, focus:ring-orange-400 throughout this file). Inheriting
                              // red made the one useful control on screen look like part of the warning;
                              // orange makes it read as the next step, which is exactly what it is.
                              <p className={`text-xs mt-0.5 ${recognised ? 'text-slate-600' : 'text-red-600'}`}>
                                {errorText(error)}{existing && <> <a href="/login" className={`underline font-semibold ${recognised ? 'text-orange-600' : ''}`}>{t('signIn')}</a></>}
                              </p>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                <div className="space-y-4">
                  {/* I4: Phone is REQUIRED (was "(optional)"). The WhatsApp tick beside it is unchanged —
                      `whatsapp` and `phone_is_whatsapp` are still derived exactly as before via
                      waFromPhone (Settings' exact rule); this item touches contact_phone alone. */}
                  <div>
                    <label htmlFor="demo-phone" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t('phone')}</label>
                    <input
                      id="demo-phone" type="tel" autoComplete="tel" value={contactPhone}
                      onChange={e => { setContactPhone(e.target.value); clearFieldErr('phone') }} placeholder={phonePlaceholder(signupPhone)}
                      className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 ${fieldErrors.phone ? 'border-red-400' : 'border-slate-200'}`} />
                    {fieldErrors.phone && <p className="text-xs text-red-600 mt-1">{fieldErrorText(fieldErrors.phone)}</p>}
                    <label className="flex items-center gap-2 mt-2 text-sm text-slate-600 cursor-pointer">
                      <input type="checkbox" checked={phoneIsWhatsapp} onChange={e => setPhoneIsWhatsapp(e.target.checked)}
                        className="w-4 h-4 accent-orange-600 cursor-pointer" />
                      {t('onWhatsapp')}
                    </label>
                  </div>

                  {/* Email as TEXT, not a second input, with "change" revealing an editable field on demand.
                      The hidden autocomplete="username" carrier sits just below, next to the password. */}
                  {showEmailEdit ? (
                    <div>
                      <label htmlFor="demo-email" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t('email')}</label>
                      <input
                        id="demo-email" ref={emailRef} type="email" inputMode="email" autoComplete="email" value={email}
                        onChange={e => { setEmail(e.target.value); clearFieldErr('email') }}
                        placeholder={t('emailPlaceholder')}
                        className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 ${fieldErrors.email ? 'border-red-400' : 'border-slate-200'}`}
                      />
                      {fieldErrors.email && <p className="text-xs text-red-600 mt-1">{fieldErrorText(fieldErrors.email)}</p>}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-600">
                      {t.rich('settingUpAs', {
                        email,
                        b: c => <strong className="text-slate-900">{c}</strong>,
                        change: c => (
                          <button type="button" onClick={() => setShowEmailEdit(true)}
                            className="underline text-orange-600 hover:text-orange-700 text-xs font-semibold">{c}</button>
                        ),
                      })}
                    </p>
                  )}

                  {/* 🔴 PASSWORD-MANAGER USERNAME CARRIER. The email renders as text above, not an input, so
                      Safari/1Password have no field to pair with the new-password below — they'd offer no save.
                      This hidden-but-PRESENT input carries the username right next to the password (DOM
                      proximity is what managers key off). Visually hidden via opacity+1px, NOT display:none
                      (display:none is ignored by some managers). Kept in sync with the email state both ways:
                      value={email} pushes edits in, onChange catches a manager autofill back out. */}
                  <input
                    type="email" autoComplete="username" tabIndex={-1} aria-hidden="true" value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="absolute left-2 h-px w-px opacity-0 -z-10 pointer-events-none"
                  />

                  {/* Password — with an in-field show/hide eye. */}
                  <div>
                    <label htmlFor="demo-password" className="text-xs font-semibold text-slate-500 uppercase tracking-wide block mb-1">{t('password')}</label>
                    <div className="relative">
                      <input
                        id="demo-password" ref={passwordRef} type={showPassword ? 'text' : 'password'} autoComplete="new-password" minLength={8} value={password}
                        onChange={e => { setPassword(e.target.value); if (fieldErrors.password) setFieldErrors(p => ({ ...p, password: undefined })) }}
                        onKeyDown={e => { if (e.key === 'Enter') runSetup() }}
                        placeholder={t('passwordPlaceholder')}
                        className={`w-full border rounded-xl px-3 py-2.5 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 ${fieldErrors.password ? 'border-red-400' : 'border-slate-200'}`}
                      />
                      {/* type="button" is REQUIRED: an untyped button inside a form submits it. aria-label
                          reflects the current action so a screen reader announces "Show/Hide password". */}
                      <button
                        type="button" onClick={() => setShowPassword(v => !v)}
                        aria-label={showPassword ? t('hidePassword') : t('showPassword')}
                        aria-pressed={showPassword}
                        className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600"
                      >
                        {showPassword ? (
                          // eye-off
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19M6.61 6.61A18.45 18.45 0 0 0 2 12s3 8 10 8a9.12 9.12 0 0 0 5.39-1.61" />
                            <path d="M14.12 14.12A3 3 0 1 1 9.88 9.88" />
                            <line x1="1" y1="1" x2="23" y2="23" />
                          </svg>
                        ) : (
                          // eye
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8z" />
                            <circle cx="12" cy="12" r="3" />
                          </svg>
                        )}
                      </button>
                    </div>
                    {fieldErrors.password && <p className="text-xs text-red-600 mt-1">{fieldErrorText(fieldErrors.password)}</p>}
                  </div>

                  {/* ── J2: PROMO CODE — OPTIONAL, UNVALIDATED, UNACKNOWLEDGED ───────────────────────
                      Identical rules to /signup, and identically enforced by ABSENCE: there is no entry
                      in fieldErrors for it, it is not in validateDetailsStep, and nothing reads it back.
                        · never blocks — an empty or unrecognised code submits exactly like a good one;
                        · never validated — there is no list to check against, deliberately;
                        · never confirms a benefit. Nothing in the product applies this code; it is
                          recorded for tracking and honoured by hand, so "3 months free applied" here
                          would be a claim the software cannot keep.
                      Enter submits the form, matching the password field beside it — a code field that
                      swallowed Enter would be a trap on the last step of a signup. */}
                  {/* ⛔ UPDATED (partners-2, 16 November 2026): the signup page's field (components/PartnerCodeField.tsx) — a partner
                      code's deal shows on Apply and is applied when the truck is created; any other code behaves as above. Enter
                      still submits, as before. Its words are demoGetStarted.partnerCode* (the signup page's texts, copied) in the wizard's language. */}
                  <PartnerCodeField value={promoCode} onChange={setPromoCode} inputId="demo-promo" onEnter={runSetup} compact words={{
                    label: t.rich('partnerCodeLabel', { optional: c => <span className="normal-case font-normal text-slate-400">{c}</span> }),
                    placeholder: t('promoPlaceholder'), apply: t('partnerCodeApply'), invalid: t('partnerCodeInvalid'), expired: t('partnerCodeExpired'),
                    applied: (deal, partner) => t('partnerCodeApplied', { deal, partner }),
                    extraMonths: months => t('partnerDealExtraMonths', { months }), percentOff: (pct, months) => t('partnerDealPercentOff', { pct, months }),
                    percentOffPlan: (pct, plan, months) => t('partnerDealPercentOffPlan', { pct, plan, months }), fixedPrice: (plan, price, months) => t('partnerDealFixedPrice', { plan, price, months }),
                    planOffer: (plan, months) => t('partnerDealPlanOffer', { plan, months }), locale: wordsLocale,
                  }} />

                  {/* Terms — must be ACTIVELY ticked (unticked by default); blocks submit via validateDetailsStep.
                      The acceptance itself is RECORDED server-side by /api/signup (operators.terms_accepted_at +
                      terms_version) — this tick is the client gate, no endpoint contract change. */}
                  <div>
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input type="checkbox" checked={termsAccepted}
                        onChange={e => { setTermsAccepted(e.target.checked); clearFieldErr('terms') }}
                        className="mt-0.5 w-4 h-4 accent-orange-600 cursor-pointer" />
                      <span className="text-xs text-slate-600">
                        {t.rich('agreeTerms', {
                          terms: c => <a href={legalPath('terms', legalWhere)} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-800">{c}</a>,
                          privacy: c => <a href={legalPath('privacy', legalWhere)} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-800">{c}</a>,
                        })}
                      </span>
                    </label>
                    {fieldErrors.terms && <p className="text-xs text-red-600 mt-1">{fieldErrorText(fieldErrors.terms)}</p>}
                  </div>

                  {/* Account-level error (409 existing / 403 gate / truck-create failure). */}
                  {/* ── 🔴 SAME FIX AS THE PROGRESS LIST, AND THIS SITE CARRIED THE SAME DEFECT IN A
                      MILDER FORM. There is no ✕ and no aria-label here — it is a bare paragraph — but
                      the whole block was `text-red-600`, INCLUDING the "Sign in" link, so a recognised
                      account still read as a red warning and its one useful control was camouflaged
                      inside it. `existing` is the discriminator at both sites, so the two cannot drift.
                      ⚠️ THE OTHER TWO CASES THIS RENDERS — the 403 signup gate and a truck-create
                      failure — ARE REAL FAILURES AND STAY RED. Only `existing` changes. */}
                  {error && (
                    <p className={`text-sm ${existing ? 'text-slate-600' : 'text-red-600'}`}>
                      {errorText(error)}{' '}
                      {existing && <a href="/login" className="underline font-semibold text-orange-600">{t('signIn')}</a>}
                    </p>
                  )}

                  {/* The trial line lives HERE — the view where the commitment actually happens (§4). copy-truth-1: it says the trial starts at signup. */}
                  <p className="text-sm text-slate-600">
                    {t('freeMonth', { months: trialMonths ?? 0 })}
                  </p>
                </div>
                )
              ) : (
                // LANDING — the email capture (unchanged for the signup-OFF / slug-only path §5).
                <div className="space-y-3">
                  {/* ONE email field, required for BOTH actions. */}
                  <input
                    type="email" inputMode="email" autoComplete="email" value={email}
                    onChange={e => setEmail(e.target.value)} placeholder={t('emailPlaceholder')}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                  {error && <p className="text-sm text-red-600">{errorText(error)}</p>}
                  {/* NO trial line here. It used to render on exactly this branch (`!canSetup`), which
                      is the branch where there IS NO SETUP BUTTON — the customer order page passes a slug,
                      not a token, so canSetup is false and the only action is "Send me the link". Promising
                      a line about the trial beside an offer that doesn't include
                      setting up is a promise about something not on the table; it invites the reader to look
                      for a signup control that isn't there. The line belongs WITH the primary setup button,
                      and that is where it now lives exclusively: the canSetup wizard's step-3 commitment view
                      (see the §4 comment above it). This branch is a save-your-demo offer and nothing more. */}
                  {/* RETROFIT: this capture has collected addresses since Phase 3 with no privacy notice
                      near it — a live compliance gap, not a Phase 4 nicety. One line by design.
                      The !canSetup half names ONLY what actually happens on this surface: we send the
                      demo link. It used to add "and get you set up", which — like the trial line
                      removed just above — described a path this branch doesn't offer. A privacy notice
                      that overstates what you'll be contacted about is the one line that must not. */}
                  <p className="text-xs text-slate-400">
                    {t.rich(`${copyVariant}.privacy`, {
                      link: c => <a href={legalPath('privacy', legalWhere)} target="_blank" rel="noopener noreferrer" className="underline hover:text-slate-600">{c}</a>,
                    })}
                  </p>
                </div>
              )}
            </div>

            <div className={inWizard ? 'p-5 border-t border-slate-100 shrink-0' : 'px-6 pt-4 pb-6 shrink-0'}>
              {showConfirmation ? (
                <button type="button" onClick={closeModal}
                  className="w-full bg-slate-900 text-white font-bold py-3 rounded-xl text-sm hover:bg-slate-800">
                  {t('backToDemoButton')}
                </button>
              ) : step === 'based' ? (
                <button type="button" onClick={() => { if (validateBasedStep()) { setError(null); setStep('truck') } }} disabled={busy || !base}
                  className="w-full bg-orange-600 text-white font-black py-3 rounded-xl text-sm disabled:opacity-40 hover:bg-orange-700">
                  {tWhere('continueButton')}
                </button>
              ) : step === 'truck' ? (
                // STEP 1 → advance to "Your details". Validates step 1 on click (all at once); NO server write.
                <button type="button" onClick={() => { if (validateTruckStep()) { setError(null); setStep('details') } }} disabled={busy}
                  className="w-full bg-orange-600 text-white font-black py-3 rounded-xl text-sm disabled:opacity-40 hover:bg-orange-700">
                  {t('continueButton')}
                </button>
              ) : step === 'details' ? (
                // ready → the confirmation beat's Continue, the ONLY place the redirect fires. While a creation
                // attempt is IN FLIGHT (busy) the progress list is the feedback — no button. Otherwise: the
                // submit, which is ALSO the retry after a failed stage. runSetup skips the already-created
                // account (accountCreated guard) and re-attempts sign-in → name → truck only, so /api/signup
                // is NEVER re-run. It STAYS ENABLED and validates on CLICK (§3).
                ready ? (
                  <button type="button" onClick={openTruck}
                    className="w-full bg-orange-600 text-white font-black py-3 rounded-xl text-sm hover:bg-orange-700">
                    {t('continueButton')}
                  </button>
                ) : busy ? null : (
                  <button type="button" onClick={runSetup}
                    className="w-full bg-orange-600 text-white font-black py-3 rounded-xl text-sm hover:bg-orange-700">
                    {inProgress ? t('retryButton') : t('createAccountButton')}
                  </button>
                )
              ) : canSetup ? (
                // LANDING (canSetup) — enter the wizard at STEP 1 ("Your truck"). The email captured here carries
                // into the wizard. "Just email me a link" stays HERE, on the landing view only (§1).
                <div className="space-y-2">
                  <button type="button" onClick={() => { setError(null); setStep('based') }} disabled={!email.includes('@')}
                    className="w-full bg-orange-600 text-white font-black py-3 rounded-xl text-sm disabled:opacity-40 hover:bg-orange-700">
                    {t('enterSetupButton')}
                  </button>
                  {/* SECONDARY — a text link, deliberately NOT a second solid button, so it reads as the
                      lower-intent fallback ("I'm not ready, just let me come back"). */}
                  <button type="button" onClick={saveOnly} disabled={busy || !email.includes('@')}
                    className="w-full text-slate-500 hover:text-slate-700 underline text-xs font-medium py-1 disabled:opacity-40">
                    {t('emailOnlyLink')}
                  </button>
                </div>
              ) : (
                // Signup OFF (or slug-only surface) — email capture is the ONLY action, so it's the solid one.
                <button type="button" onClick={saveOnly} disabled={busy || !email.includes('@')}
                  className="w-full bg-orange-600 text-white font-black py-3 rounded-xl text-sm disabled:opacity-40 hover:bg-orange-700">
                  {busy ? t('savingButton') : t('sendLinkButton')}
                </button>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  )
}
