// lib/demo-walk-kitchen.ts — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): how the demo walkthrough
// drives the REAL kitchen screen (app/(app)/dashboard/[token]/kds/page.tsx, prop `demoWalk`).
//
// 🔴 INERT FOR EVERY OPERATOR TRUCK. The kitchen screen honours this prop only when its token is a demo's
// (`isDemoIdentifier`), so a real truck's screen cannot be put into the walkthrough's mode by anything.
export interface DemoWalkKitchen {
  /** The order keys THIS tab placed (lib/demo-board-build `demoWalkOrders`): only these orders are shown. Read on every
   *  fetch, so an order placed a moment ago is picked up by the next one. */
  orderKeys: () => string[]
  /** Bumped by the walkthrough when the visitor places another order: the screen refetches straight away. */
  refreshSignal?: number
  /** Each change to the visitor's orders (key and status, after the screen's own optimistic updates), so the walkthrough
   *  can move its guide on (Start cooking → Ready → step 3) the moment a button is pressed. */
  onOrders?: (orders: { orderKey: string; status: string }[]) => void
}
