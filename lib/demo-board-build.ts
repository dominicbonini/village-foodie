// lib/demo-board-build.ts — THE ONE OWNER OF THE DEMO'S BROWSER STATE (demo-2, 30 October 2026; docs/demo-2-report.md).
//
// ── WHAT IT HOLDS NOW ────────────────────────────────────────────────────────────────────────────────
// The demo walkthrough (/try/<slug>) needs three things to survive a reload of THIS tab and nothing more:
//   • which orders THIS visitor placed — the kitchen screen shows those and only those (`hg_demo_walk_orders_<slug>`);
//   • the email they gave, so "Start free" and Questions? can prefill it (`hg_demo_walk_email_<slug>`) — typed into "Email me the link" at the
//     end of the demo since demo-v3-1 (14 December 2026; before the build until then);
//   • demo-v3-1: this run's extra order ("Sam") and the visitor order it followed (`hg_demo_walk_companion_<slug>`).
// All live in sessionStorage, keyed on the demo's SLUG (the walkthrough never holds the dashboard token): they survive
// a reload of the tab and die with it, so nothing is left behind on a shared computer, and a person who opens the
// emailed link on another device simply starts without them (an empty kitchen, an empty email box) — never with
// someone else's.
// 🔴 THE EMAIL IS NEVER READ FROM THE SERVER for the prefill. Anyone the visitor shares the order link with has the
// slug; a server read would hand them the visitor's address. Only the browser that typed it can prefill it.
//
// ── WHAT IT USED TO HOLD (retired with DemoWelcome and DemoLoopComplete) ─────────────────────────────
// `hg_demo_welcome_<token>` (the welcome popup's "seen") and `hg_demo_seen_orders_<token>` (the "your order arrived"
// baseline over a SEEDED board). With no seeded orders and no welcome popup there is no board to compare against and
// nothing to re-introduce; `forgetRetiredDemoFlags` clears both names wherever the old dashboard code used to.
// Every access is guarded: a private window, a blocked store or the server reads as "nothing stored".

const walkOrdersKey = (slug: string) => `hg_demo_walk_orders_${slug}`
const emailKey = (slug: string) => `hg_demo_walk_email_${slug}`
const companionKey = (slug: string) => `hg_demo_walk_companion_${slug}`
/** The retired names — kept only so they can be cleared. */
export const RETIRED_DEMO_FLAG_KEYS = (token: string) => [`hg_demo_welcome_${token}`, `hg_demo_seen_orders_${token}`]

const MAX_ORDERS = 20

/** The order keys this visitor placed on this demo, oldest first. */
export function demoWalkOrders(slug: string): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = JSON.parse(sessionStorage.getItem(walkOrdersKey(slug)) ?? '[]')
    return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string').slice(-MAX_ORDERS) : []
  } catch { return [] }
}
/** Remembers an order this visitor placed. Idempotent. */
export function addDemoWalkOrder(slug: string, orderKey: string): void {
  if (typeof window === 'undefined' || !orderKey) return
  try {
    const keys = demoWalkOrders(slug).filter(k => k !== orderKey)
    keys.push(orderKey)
    sessionStorage.setItem(walkOrdersKey(slug), JSON.stringify(keys.slice(-MAX_ORDERS)))
  } catch { /* private mode — the kitchen shows the order in this page's memory only */ }
}
/** Forgets the placed orders — after a restart wiped them on the server. (demo-v3-1: and the extra order's record with them.) */
export function clearDemoWalkOrders(slug: string): void {
  if (typeof window === 'undefined') return
  try { sessionStorage.removeItem(walkOrdersKey(slug)) } catch { /* private mode */ }
  try { sessionStorage.removeItem(companionKey(slug)) } catch { /* private mode */ }
}

// ── demo-v3-1 (14 December 2026): the walkthrough's one extra order ("Sam", lib/demo-companion.ts) ─────────────────────────────
// { after: the visitor's order it follows, key: its own order key (null once cleared) }. One per run: "Try another order" /
// "Order again" clear it (the key leaves this tab's orders; `after` stays, so the SAME visitor order never gets a second one), and the
// visitor's next order starts the next run.
export type DemoCompanion = { after: string; key: string | null }
export function demoCompanion(slug: string): DemoCompanion | null {
  if (typeof window === 'undefined') return null
  try {
    const v = JSON.parse(sessionStorage.getItem(companionKey(slug)) ?? 'null')
    return v && typeof v.after === 'string' ? { after: v.after, key: typeof v.key === 'string' ? v.key : null } : null
  } catch { return null }
}
export function setDemoCompanion(slug: string, rec: DemoCompanion): void {
  if (typeof window === 'undefined') return
  try { sessionStorage.setItem(companionKey(slug), JSON.stringify(rec)) } catch { /* private mode */ }
}
/** "Try another order" / "Order again": the extra order leaves this tab's board; the next order the visitor places gets a fresh one. */
export function clearDemoCompanion(slug: string): void {
  if (typeof window === 'undefined') return
  const rec = demoCompanion(slug)
  if (!rec) return
  if (rec.key) {
    try { sessionStorage.setItem(walkOrdersKey(slug), JSON.stringify(demoWalkOrders(slug).filter(k => k !== rec.key))) } catch { /* private mode */ }
  }
  setDemoCompanion(slug, { after: rec.after, key: null })
}

/** The email this browser gave for this demo (for the "Start free" prefill), or ''. demo-email (23 December 2026): this tab first, then
 *  this browser (localStorage) — so the demo link opened from the email, in a new tab, still pre-fills sign-up. */
export function demoEmailFor(slug: string): string {
  if (typeof window === 'undefined' || !slug) return ''
  try { return sessionStorage.getItem(emailKey(slug)) || localStorage.getItem(emailKey(slug)) || '' } catch { return '' }
}
export function rememberDemoEmail(slug: string, email: string): void {
  if (typeof window === 'undefined' || !slug || !email) return
  try { sessionStorage.setItem(emailKey(slug), email.trim()) } catch { /* private mode — no prefill */ }
  try { localStorage.setItem(emailKey(slug), email.trim()) } catch { /* private mode — no prefill */ }
}

/** Clears the two retired flags for a dashboard token (the old welcome / baseline). Safe anywhere. */
export function forgetRetiredDemoFlags(token: string): void {
  if (typeof window === 'undefined') return
  const [welcome, baseline] = RETIRED_DEMO_FLAG_KEYS(token)
  try { sessionStorage.removeItem(welcome) } catch { /* private mode */ }
  try { localStorage.removeItem(baseline) } catch { /* private mode */ }
}
