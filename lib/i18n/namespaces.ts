// lib/i18n/namespaces.ts — which message namespaces each surface's provider sends to the browser (Language Phase 0).
// ⚠️ ONLY WHAT EACH NEEDS: a layout sends these and nothing else, so a page never downloads another surface's copy.
// Phases 1a–1e add a namespace here when they move a surface's text into messages/.
import type { AppNamespace } from './translator'

// Language Phase 1a: the customer surfaces' namespaces. A SHARED control (the deals picker, the stock and spice
// badges, an order line) is named by every surface that renders it — and `useT` still falls back to the full
// catalogue for one that is not, so a missing entry here can never print keys (lib/i18n/client.tsx).
export const NAMESPACES = {
  // The order page: its own words, the refusals it shows, and every shared piece it renders.
  order: ['order', 'errorsCustomer', 'eventCard', 'orderLine', 'deals', 'menuBadges', 'demo',
    // Language Phase 1c: the demo sign-up flow it can open (DemoGetStarted) and the pieces that flow renders.
    'demoGetStarted', 'cuisinePicker', 'whereBased', 'tradeArea',
    // US polish batch (19 Oct 2026): the sign-up flow's refusals, worded from their codes.
    'errorsOnboarding',
    // address-formats-2 (21 Oct 2026): the town/address words by the country's address format (WhereBasedStep, AddressFields).
    'address',
    // languages-1 (22 October 2026): the where-you-trade step's heading and button (components/DemoGetStarted.tsx, app/setup/page.tsx).
    'whereYouTrade',
    // demo-2 (30 Oct 2026): the demo walkthrough's step label and payment panel on the order page.
    'demoWalk',
    // delivery-2 (16 December 2026): the delivery words, now translated in every language (lib/i18n/catalog/delivery).
    'delivery'],
  // demo-2 (30 Oct 2026): the demo walkthrough (/try/<slug>) — the kitchen screen, the steps and the sign-up it opens.
  walkthrough: ['demoWalk', 'demo', 'demoGetStarted', 'cuisinePicker', 'whereBased', 'tradeArea', 'errorsOnboarding', 'address', 'whereYouTrade',
    // demo-kitchen-3 (7 December 2026): the REAL operator dashboard renders inside the walkthrough (/try/<slug>?view=kitchen and
    // /try/<slug>/dashboard) — every namespace the `dashboard` surface sends, beyond the ones already above (demo-kitchen-2's kitchen
    // screen is no longer mounted there).
    'dashboard', 'errorPage', 'orderCard', 'addOrder', 'paymentActions', 'kitchenModals', 'buzzer', 'dashboardBanners', 'userMenu',
    'orderLine', 'deals', 'menuBadges', 'printing', 'nativeShell', 'privateEvents', 'copyButton', 'kitchenCapacity', 'offlineProtection',
    'serviceSettings', 'completionSettings', 'errorsKitchen', 'errorsManage', 'planPrompt', 'auth',
    // demo-kitchen-4 (7 December 2026): "Questions?" reuses the contact form's email label and field errors.
    'contactPage',
    // delivery-2 (16 December 2026): the real dashboard reads the delivery words (NAMESPACES.dashboard).
    'delivery'],
  // The status / manage page.
  confirmation: ['orderStatus', 'errorsCustomer'],
  // Language Phase 1b: the kitchen surfaces and every shared piece they render (scripts/messages-split.cjs walks each
  // page's import graph and fails if an entry leaves out a namespace its components read).
  dashboard: ['dashboard', 'errorPage', 'orderCard', 'addOrder', 'paymentActions', 'kitchenModals', 'buzzer', 'dashboardBanners', 'demo', 'userMenu',
    'orderLine', 'deals', 'menuBadges', 'printing', 'nativeShell',
    // Language Phase 1c: the demo sign-up flow with its pieces.
    'demoGetStarted', 'cuisinePicker', 'whereBased', 'tradeArea',
    // Language Phase 1d (Schedule B): the private link & QR panel (components/manage/PrivateLinkPanel.tsx).
    'privateEvents',
    // Language Phase 1d Part 2: the shared copy button (components/dashboard/CopyButton.tsx, via DemoWelcome).
    'copyButton',
    // Language Phase 1d (Settings): the kitchen-capacity explainer and <BatchSizeSelect>, one namespace for both surfaces.
    'kitchenCapacity',
    // …and the two copy modules whose en-GB exports the dashboard still renders (lib/copy/offlineProtection, serviceSettings).
    'offlineProtection', 'serviceSettings',
    // Language Phase 1d Part 2 (Payments): the settings card's completion rows, shared with Manage › Payments.
    'completionSettings',
    // US polish batch (19 Oct 2026): refusals worded from their codes — /api/dashboard/action, /api/events/action and
    // /api/manage (custom domain), and the demo flow's.
    'errorsKitchen', 'errorsManage', 'errorsOnboarding',
    // plan-features-config (Stage A2): the one upgrade prompt (Printing settings) and the features' names.
    'planPrompt',
    // address-formats-2 (21 Oct 2026): the town/address words by the country's address format (WhereBasedStep, AddressFields).
    'address',
    // languages-1 (22 October 2026): the where-you-trade step's heading and button (components/DemoGetStarted.tsx, app/setup/page.tsx).
    'whereYouTrade',
    // app-fixes-2 (15 Nov 2026): the Access denied screen's "Back to log in" (auth.forgot.back).
    'auth',
    // delivery-2 (16 December 2026): the delivery words, now translated in every language (lib/i18n/catalog/delivery).
    'delivery'],
  kds: ['kds', 'orderCard', 'paymentActions', 'kitchenModals', 'buzzer', 'dashboardBanners', 'demo', 'nativeShell',
    'demoGetStarted', 'cuisinePicker', 'whereBased', 'tradeArea',   // Language Phase 1c
    // Language Phase 1d (Settings): copy modules the KDS imports, whose en-GB exports read these namespaces.
    'offlineProtection', 'serviceSettings',
    // US polish batch (19 Oct 2026): refusals worded from their codes.
    'errorsKitchen', 'errorsManage', 'errorsOnboarding',
    // plan-features-config (Stage A2): the one upgrade prompt and the features' names.
    'planPrompt',
    // address-formats-2 (21 Oct 2026): the town/address words by the country's address format (WhereBasedStep, AddressFields).
    'address',
    // languages-1 (22 October 2026): the where-you-trade step's heading and button (components/DemoGetStarted.tsx, app/setup/page.tsx).
    'whereYouTrade',
    // delivery-2 (16 December 2026): the delivery words, now translated in every language (lib/i18n/catalog/delivery).
    'delivery'],
  manage: ['order', 'eventCard', 'menuBadges', 'orderCard', 'paymentActions', 'kitchenModals', 'userMenu', 'nativeShell',
    // paperwork-1 (4 November 2026): Manage › Documents (components/manage/PaperworkTab.tsx).
    'paperwork',
    // billing-2 (11 November 2026): Manage › Billing when billing is shown, and its notice (components/manage/BillingScreen.tsx).
    'billing',
    // Language Phase 1c: the cuisine and price controls, the walkthrough, and the where-based step.
    'cuisinePicker', 'priceControls', 'walkthrough', 'whereBased', 'tradeArea',
    // Language Phase 1d (Menu A): the allergen wizard and card, Upsells, Custom extras, Deals.
    'manageAllergens', 'manageUpsells', 'manageExtras', 'manageDeals',
    // deals-1 (15 December 2026): the deal editor's slot labels ("Sides › Chips") and the deal cards' "4 Pizza".
    'deals',
    // Language Phase 1d (Menu B): the menu editor and its import wizard.
    'manageMenu', 'manageMenuImport',
    // Language Phase 1d (Schedule A): the events list, Add/Edit event, the importer, the verify messages, the places.
    'manageSchedule', 'manageScheduleEvent', 'manageScheduleImport', 'manageScheduleVerify', 'schedulePlaces',
    // Language Phase 1d (Schedule B): the Event types grid and picker, the private-event words and link panel, the van filter.
    'eventTypes', 'privateEvents', 'vanFilter',
    // repeat-events (22 December 2026): regular pitches — the Repeat part of Add event, the pill, its dialogs and the list's tags.
    'regularPitches',
    // Language Phase 1d (Settings): the Settings tab, the copy modules it reads, Kitchen capacity, Where you trade.
    'manageSettings', 'serviceSettings', 'offlineProtection', 'kitchenCapacity', 'settingsCopy', 'whereYouTrade',
    'stockCopy', 'managePrimitives',
    // Language Phase 1d Part 2 (Reports): the Reports tab and its CSV headers.
    'manageReports',
    // Language Phase 1d Part 2 (Social posts A): the Social media tab and lib/copy/socialPosts.ts, the single event
    // post screens (EventPost), and the share bar under a made post.
    'socialPosts', 'eventPost', 'postShare',
    // Language Phase 1d Part 2 (Social posts B): the design editor and its controls, the font picker, the weekly post.
    'designEditor', 'fontPicker', 'weeklyPost',
    // Language Phase 1d Part 2 (Payments): the tab, Tax/tips/fees (+ its refusal codes and the customer's charge-line
    // label it quotes), Taking payment — whose completion and button words are `completionSettings`, shared with the
    // dashboard's Settings sheet.
    'managePayments', 'manageCharges', 'takingPayment', 'errorsManage', 'charges', 'completionSettings',
    // Language Phase 1d Part 2 (WhatsApp, custom domain, account): Settings' Auto-replies, the custom-domain setup,
    // account deletion, and the shared copy button.
    'manageWhatsApp', 'customDomain', 'deleteAccount', 'copyButton',
    // Language Phase 1d Part 2 (shell): the page's own words (tab bar, header, banners, toasts, trial popup), Billing, Team.
    'manageShell', 'manageBilling', 'manageTeam',
    // US polish batch (19 Oct 2026): the base-town step's and demo flow's refusals, worded from their codes.
    'errorsOnboarding',
    // plan-features-config (Stage A2): the one upgrade prompt and the features' names (components/PlanPrompt.tsx).
    'planPrompt',
    // pricing-pages (Stage B): Billing's plan table (components/pricing/PlanTable.tsx).
    'planTable',
    // address-formats-2 (21 Oct 2026): the town/address words by the country's address format (WhereBasedStep, AddressFields).
    'address',
    // languages-1 (22 October 2026): the shared menu upload control's words (components/menu/MenuUploadFields.tsx).
    'demoUpload',
    // delivery-2 (16 December 2026): the delivery words, now translated in every language (lib/i18n/catalog/delivery).
    'delivery'],
  // languages-1 (22 October 2026): the SERVER-RENDERED pages' client components — what lib/i18n/page-words.ts seeds a non-English
  // page's browser with (its words are not in the bundle), so the first browser render matches the server's. scripts/
  // messages-split.cjs walks each page's client graph and fails if a namespace its bundle carries is missing here.
  // The marketing pages (landing, /features, /compare, /about, under <PageLocale>).
  marketing: ['compare', 'demoUpload', 'errorsOnboarding', 'landingNav', 'planFeatures', 'planTable', 'provisionContent'],
  // The public truck page (app/trucks/[slug]/page.tsx → TruckClient).
  truckPage: ['eventCard', 'siteFooter', 'truckPage'],
  // The custom-domain page's schedule widget (app/domain/page.tsx → app/embed/[slug]/EmbedSchedule.tsx).
  embed: ['embed', 'eventCard'],
  // legal-languages-1 (1 November 2026): a translated legal page's chrome (components/legal/LegalChrome.tsx, under <PageLocale>).
  legal: ['legalChrome'],
  // legal-languages-1: the account pages — signup, login, forgot / reset password, verify email (their layouts, <PageLocale>).
  auth: ['auth', 'errorsOnboarding'],
  // Language Phase 1c: the setup wizard.
  setup: ['setup', 'whereBased', 'tradeArea', 'errorsOnboarding',
    // address-formats-2 (21 Oct 2026): the town/address words by the country's address format (WhereBasedStep, AddressFields).
    'address',
    // languages-1 (22 October 2026): the where-you-trade step's heading and button (components/DemoGetStarted.tsx, app/setup/page.tsx).
    'whereYouTrade'],
} as const satisfies Record<string, readonly AppNamespace[]>
