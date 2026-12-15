// lib/demo-walk.ts — how the demo walkthrough drives the REAL operator dashboard (app/(app)/dashboard/[token]/page.tsx, prop
// `demoWalk`). demo-kitchen-2 (7 December 2026) introduced it for the kitchen screen; demo-kitchen-3 (7 December 2026,
// docs/demo-kitchen-3-report.md) moved the walkthrough to the dashboard, and the kitchen screen is back to its pre-demo-kitchen-2 self.
//
// 🔴 INERT FOR EVERY OPERATOR TRUCK. The dashboard honours this prop only when its token is a demo's (`demo-` prefix), so a
// real truck's dashboard cannot be put into the walkthrough's mode by anything.
export interface DemoWalk {
  /** The order keys THIS tab placed (lib/demo-board-build `demoWalkOrders`): only these orders are shown. Read on every fetch,
   *  so an order placed a moment ago is picked up by the next one. */
  orderKeys: () => string[]
  /** An order placed FROM the dashboard itself (Add order) joins this tab's keys, so it shows too. */
  addOrderKey?: (orderKey: string) => void
  /** Bumped by the walkthrough when the visitor places another order: the dashboard refetches straight away. */
  refreshSignal?: number
  /** Each change to the visitor's orders (key and status), so the walkthrough can move its guide on and show step 3. */
  onOrders?: (orders: { orderKey: string; status: string }[]) => void
  /** The small "Demo" marker the dashboard shows in its own header in place of the demo banner. */
  marker?: string
  /** demo-kitchen-4: the empty board's one line before the visitor orders ("No orders yet"), in place of the dashboard's own. */
  noOrders?: string
  /** demo-v3-1 (14 December 2026): the phone's "Your screen" — the board shows ONLY the order cards (no header, tabs, event bar,
   *  counters or section headings), each with only Ready (no Edit / Cancel), and no Cash / Card & collected after Ready. */
  cardsOnly?: boolean
  /** demo-v3-1: the walkthrough's extra order while it slides in — its card gets the orange outline that fades (about 3 s). */
  flashKey?: string | null
}
