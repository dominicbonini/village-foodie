// lib/demo-guard.ts — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): WHO IS A DEMO VISITOR.
//
// Since demo-kitchen-2 the demo walkthrough mounts the REAL kitchen screen, so a demo truck's dashboard token reaches the
// visitor's browser (in its page data and in API request URLs — accepted by Dominic, 7 Dec, for demo trucks only). A demo
// token is therefore treated as PUBLIC, and what it can do is cut down to what the demo actually uses.
//
//   • `isAdminRequest(req)` — a signed-in HatchGrab admin (lib/auth/admin's verifyAdmin). NEVER THROWS: any failure to
//     establish the caller reads as "not an admin", which is the restrictive answer for a guard and the counted answer
//     for a funnel step.
//   • `isDemoVisitor(req, truckId)` — a `demo-` truck reached by anyone who is NOT a signed-in admin. Every new demo
//     restriction asks this one question, so an admin working on a demo (outreach menus, previews) keeps every tool, and
//     an operator truck can never match (the `demo-` prefix is reserved: lib/demo.ts, assertReservedPrefix).
import type { NextRequest } from 'next/server'
import { verifyAdmin } from '@/lib/auth/admin'
import { isDemoIdentifier } from '@/lib/demo'

/** A signed-in admin (cookie session, or the native app's Bearer). False on any failure. */
export async function isAdminRequest(req?: NextRequest): Promise<boolean> {
  try { return await verifyAdmin(req) } catch { return false }
}

/** A demo truck reached by anyone but a signed-in admin. Always false for an operator truck. */
export async function isDemoVisitor(req: NextRequest | undefined, truckId: string | null | undefined): Promise<boolean> {
  if (!truckId || !isDemoIdentifier(String(truckId))) return false
  return !(await isAdminRequest(req))
}
