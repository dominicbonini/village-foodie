// app/api/manage/commit-menu/route.ts
// Thin HTTP wrapper. All commit logic lives in lib/menu-commit.ts so the server-side demo provisioner can
// call it directly instead of self-fetching this route. Behaviour over the wire is UNCHANGED — same auth,
// same request shape, same response shape (plus two ADDITIVE reconciliation fields the manage UI ignores).

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { resolveCallerId } from '@/lib/truck-access'   // app-token-gap-1: cookie, then the app's Bearer
import { commitMenu, clearMenu } from '@/lib/menu-commit'
import { readMenuReview, closeMenuReview } from '@/lib/demo-menu-carry'   // demo-claim-2
import type { Actor } from '@/lib/allergen-audit'
// Language Phase 1d: a refusal of ours is `{ error: <today's English>, …, code, params }` (lib/i18n/manage-errors.ts), in the
// truck's language (en-GB before the truck is known). A database's or exception's message is passed on as it comes.
import { manageErrorBody } from '@/lib/i18n/manage-errors'
import { callerLocale } from '@/lib/i18n/caller-locale'   // security-tidy-1: a bad link's refusal in the page's language
import { localeForTruck } from '@/lib/i18n/server-locale'
import { isDemoVisitor } from '@/lib/demo-guard'   // demo-kitchen-2

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function POST(req: NextRequest) {
  const { token, categories, items, categoryPrep, clearFirst, priceUpdates } = await req.json()

  const { data: truck } = await supabase
    .from('trucks')
    .select('id, country')
    .eq('dashboard_token', token)
    .single()

  if (!truck) return NextResponse.json(manageErrorBody(callerLocale(req), 'link_invalid'), { status: 401 })
  // demo-kitchen-2 (7 December 2026): not for a DEMO VISITOR — a demo's token reaches the visitor's browser now that the
  // walkthrough mounts the real kitchen screen, and no demo screen uses this. A signed-in admin keeps it (lib/demo-guard);
  // an operator truck is never matched (the `demo-` prefix is checked first, so it costs operators nothing).
  if (await isDemoVisitor(req, String(truck.id))) return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'demo_not_available'), { status: 403 })

  // ── CLEAR-BEFORE-RETRY (opt-in; default OFF so the operator path is byte-identical) ──────────────
  // commitMenu is neither transactional nor idempotent, so committing twice APPENDS — which is correct
  // for the operator "import more items" flow, but wrong for the demo→real MIGRATION, where a retry after
  // a partial commit must repair, not duplicate. The migration passes clearFirst:true; the operator import
  // never sets it. Guarded to setup-mode trucks so it can never wipe a live menu: setup_step present and
  // not 'done' means the truck is still being built and has no real service to protect.
  if (clearFirst === true) {
    const { data: t } = await supabase.from('trucks').select('setup_step').eq('id', truck.id).single()
    const inSetup = t?.setup_step != null && t.setup_step !== 'done'
    if (!inSetup) {
      return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'clear_first_setup_only'), { status: 400 })
    }
    // ── demo-claim-2: NEVER CLEAR OVER HAND EDITS ─────────────────────────────────────────────────────
    // A menu carried over from the demo (lib/demo-menu-carry.ts) that the operator has since edited by hand is
    // reviewed as "check your menu" — never re-committed. If a review loaded before those edits (another tab or
    // device) now tries to clear-first, refuse: "refresh and try again" re-reads the state and shows the check.
    if ((await readMenuReview(supabase, truck.id)).state === 'check') {
      return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'clear_first_setup_only'), { status: 409 })
    }
    // clearMenu deletes exactly what commitMenu writes (items + groups→options/links + categories), in the
    // module that owns that graph — not reconstructed here from partial FK knowledge.
    try {
      await clearMenu(supabase, truck.id)
    } catch (e) {
      // The reason is the exception's own text, passed in as a value (it is not our sentence).
      return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'clear_failed', { reason: e instanceof Error ? e.message : 'unknown' }), { status: 500 })
    }
  }

  // (A) Audit identity for the import. Import is NOT owner/admin-gated (it only STAGES allergens as
  // verified=false — hidden from customers; the visibility-creating CONFIRM is gated in the manage
  // route), but it IS logged. Best-effort actor resolution mirrors the manage route.
  let importActor: Actor = { actor_user_id: null, actor_role: null, auth_method: 'token' }
  // app-token-gap-1 (29 December 2026): cookie, then the native app's Bearer (lib/truck-access resolveCallerId) — cookie only,
  // an import from the app was logged as token-only. What is recorded is unchanged.
  try {
    const userId = await resolveCallerId(supabase, req)
    if (userId) importActor = { actor_user_id: userId, actor_role: 'owner', auth_method: 'authenticated' }
  } catch { /* token-only import */ }

  const result = await commitMenu(supabase, truck, { categories, items, categoryPrep }, importActor)
  // ── menu-import-pages-1: "Update price" on a dish already on the menu ───────────────────────────────────────────────────
  // The review leaves such a dish out and offers its new price as an unticked choice; ticked, it arrives here as { id, price }.
  // Only the price (and updated_at) of that ONE row changes, only for an active dish of THIS truck — the same write Manage's own
  // item editor makes (app/api/manage/route.ts upsert_item). Never a second copy, never a change the operator did not tick.
  let pricesUpdated = 0
  if (Array.isArray(priceUpdates) && priceUpdates.length && !clearFirst) {
    for (const u of priceUpdates.slice(0, 500)) {
      const id = typeof u?.id === 'string' ? u.id : null
      const price = Number(u?.price)
      if (!id || !Number.isFinite(price) || price < 0 || price > 1_000_000) continue
      const { data, error } = await supabase.from('menu_items_db')
        .update({ price, updated_at: new Date().toISOString() })
        .eq('id', id).eq('truck_id', truck.id).eq('is_active', true).select('id')
      if (!error && data?.length) pricesUpdated++
    }
  }
  // demo-claim-2: a clean clear-first commit IS the review of a carried-over menu — record it, server-side, so the
  // review never appears again on any device (a no-op when no review is pending for this truck).
  if (clearFirst === true && result.ok) await closeMenuReview(supabase, truck.id, 'reviewed')
  return NextResponse.json(pricesUpdated ? { ...result, pricesUpdated } : result)
}
