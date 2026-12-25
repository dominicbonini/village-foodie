// lib/account-deletion.ts
// ── ACCOUNT DELETION = ANONYMISE + REMOVE IDENTITY. IT IS NOT ROW DELETION. ──────────────────────────
//
// 🔴 TWO OPERATIONS EXIST AND THEY MUST NEVER BE CONFUSED:
//
//   (a) HARD DELETE — lib/delete-truck.ts `deleteTruckCascade`. Removes the truck and everything under
//       it. Correct ONLY for demo/test trucks that carry no legal record. Its behaviour is unchanged.
//       🔴 IT DELETES `orders` FIRST, and order_payments cascades from BOTH orders(order_key) AND
//       trucks(id) — so running it on a real truck destroys the accounting record. The admin route now
//       REFUSES when payment rows exist (Guard 3); this module is the reason that guard has an
//       alternative to point at.
//
//   (b) ACCOUNT DELETION — this module. Anonymises and removes identity. It MUST NOT call
//       deleteTruckCascade, and MUST NOT delete trucks, orders or order_payments.
//
// ── WHY: THE POLICY IS "KEEP THE RECORD, STRIP THE IDENTIFIERS" ─────────────────────────────────────
// The published privacy policy commits to retaining accounting records for six years and anonymising
// order details at twelve months. The schema already supports exactly that:
//   • order_payments carries NO customer identifiers — no name, no email, no phone. It needs no
//     scrubbing whatsoever. It needs to survive, which it does by simply not being deleted.
//   • orders (and card drafts) also carry the customer's free-text NOTES — the order note and each line's note — which can hold
//     allergy or dietary details: step 2b clears them exactly as the 12-month retention does (france-privacy-1, 24 Nov 2026).
//   • the trucks' WhatsApp rows (whatsapp_logs, messages) are DELETED at once, and the card drafts' name, email and phone are
//     cleared like the orders' (steps 2c and 2d, france-privacy-2, 24 Nov 2026).
//   • orders carries exactly THREE personal columns. Null them and the row is anonymous but financially
//     complete — total, total_minor, payment_status, amount_paid, line items and timestamps all intact.
//   • action_audit_log has no FKs, so nothing cascades to it. Verified live on 6 Aug 2026: 63 rows, no
//     email-shaped strings and no customer_* keys in before_state/after_state. No scrub needed.
//
// ── 🔴 MULTI-TRUCK: THE ACCOUNT IS THE OPERATOR, SO EVERY TRUCK IT OWNS IS IN SCOPE ──────────────────
// One operator can own several trucks (trucks.operator_id pools them — see /api/manage). "Delete the
// whole account" therefore means EVERY truck that operator owns. A second truck is NOT spared: it is the
// same account, the same legal entity and the same person's data. Sparing it would leave a live business
// attached to a deleted identity, with no owner able to log in.
// ⚠️ trucks.operator_id is NULLABLE. An unclaimed truck has no account and is unreachable from here —
// it can only be dealt with as a hard delete or by hand.
import type { SupabaseClient } from '@supabase/supabase-js'
import { deleteTruckPaperwork } from '@/lib/paperwork/store'
import { deleteTruckLoyalty } from '@/lib/loyalty/retention'
import { revokeAndRemoveConnections } from '@/lib/accounting/revoke'   // accounting-1 review: step 3d
import { notesPatch } from '@/lib/order-retention'   // france-privacy-1: the notes are cleared exactly as the 12-month retention clears them
import { finalArchivesFor, supabaseArchiveStorage } from '@/lib/till/archive'   // till-pack-5: the final archive, FIRST
import { brevoArchiveMailer } from '@/lib/till/archive-mailer'
import { loadSigningKey } from '@/lib/till/signing'

/** The pending window. Stored on the operator row at request time so changing this never moves an
 *  already-running countdown. */
export const DELETION_WINDOW_DAYS = 30

/** How often the due-sweep re-emails Dominic while an account sits actioned-but-not-executed.
 *  🔴 RE-NOTIFY, NEVER FIRE ONCE — the whole mechanism is only as reliable as the email. */
export const RENOTIFY_INTERVAL_HOURS = 24

/** The placeholder written over a nulled-out identity, so an anonymised row is legible as anonymised
 *  rather than looking like missing data or a bug. */
export const ANON_LABEL = '[deleted]'

/** france-privacy-1: rows read per page while clearing the customers' notes (every row of every truck is read; only those with note text are written). */
const NOTES_PAGE = 500

export class AccountDeletionError extends Error {
  readonly step: string
  constructor(step: string, cause: string) {
    super(`account deletion failed at step "${step}": ${cause}`)
    this.name = 'AccountDeletionError'
    this.step = step
  }
}

export interface AccountDeletionResult {
  operatorId: string
  truckIds: string[]
  ordersAnonymised: number
  /** france-privacy-1: the orders and card drafts whose free-text notes were cleared (order note, dish and slot notes). */
  notesCleared: { orders: number; drafts: number }
  /** france-privacy-2: the account's trucks' WhatsApp rows deleted at once (not left for the 12-month retention job). */
  whatsappDeleted: { whatsapp_logs: number; messages: number }
  /** france-privacy-2: the account's card drafts (promoted or not) whose customer name, email and phone were cleared. */
  draftsAnonymised: number
  staffRemoved: number
  authUsersDeleted: number
  /** paperwork-1: the truck documents' files removed from storage, their rows, and the links to organisers deleted. */
  paperwork: { files: number; documents: number; shares: number }
  /** loyalty-1: the trucks' loyalty cards (their stamps and rewards cascade) and loyalty settings deleted. */
  loyalty: { cards: number; settings: number }
  /** 🔴 Always 0 by construction. Reported so the invariant is visible in the response, not just asserted. */
  paymentsDeleted: 0
  /** till-pack-5: the final till archive of each of the account's trucks that has till records — made, stored, chained and emailed to
   *  the owner BEFORE step 2 (an empty list when no truck is in the till). */
  tillArchives: { truckId: string; archiveId: string; manifestSha256: string }[]
}

/** till-pack-5: how the final till archives are made (injected by the proofs; the default is the real one — lib/till/archive.ts). */
export interface AccountDeletionOptions {
  finalArchive?: (supabase: SupabaseClient, truckIds: string[]) => Promise<{ truckId: string; archiveId: string; manifestSha256: string }[]>
}

async function realFinalArchive(supabase: SupabaseClient, truckIds: string[]) {
  let signingKey = null
  try { signingKey = loadSigningKey() } catch { console.error('[account-deletion] TILL_SIGNING_KEY is set but is not an Ed25519 private key — the final archive is unsigned') }
  const r = await finalArchivesFor({ db: supabase, storage: supabaseArchiveStorage(supabase), signingKey, mailer: brevoArchiveMailer(), log: m => console.error(m) }, truckIds)
  return r.map(x => ({ truckId: x.truckId, archiveId: x.archiveId, manifestSha256: x.manifestSha256 }))
}

/**
 * Execute an account deletion. ADMIN-ONLY, service-role client, run by hand — never on a timer.
 *
 * ⚠️ NOT TRANSACTIONAL. supabase-js cannot open a transaction, so this is a sequence of statements and a
 * mid-sequence failure leaves the account PARTIALLY anonymised. It throws on the first failing step,
 * naming it, rather than limping on. Every step is idempotent, so re-running after a failure is safe and
 * is the intended recovery. This is the same constraint deleteTruckCascade documents.
 *
 * @throws {AccountDeletionError} on the first failing step.
 */
export async function executeAccountDeletion(
  supabase: SupabaseClient,
  operatorId: string,
  options: AccountDeletionOptions = {},
): Promise<AccountDeletionResult> {
  // ── 1. Resolve the account's scope ───────────────────────────────────────────────────────────────
  const { data: operator, error: opErr } = await supabase
    .from('operators')
    .select('id, auth_user_id, deletion_requested_at')
    .eq('id', operatorId)
    .maybeSingle()
  if (opErr) throw new AccountDeletionError('load_operator', opErr.message)
  if (!operator) throw new AccountDeletionError('load_operator', `no operator ${operatorId}`)
  // 🔴 Refuse an account that was never requested, or whose request Dominic has cancelled. The pending
  // state IS the authorisation; without it this is just an admin deleting someone's data.
  if (!operator.deletion_requested_at) {
    throw new AccountDeletionError('not_pending', 'this account has no pending deletion request')
  }

  const { data: trucks, error: trucksErr } = await supabase
    .from('trucks')
    .select('id')
    .eq('operator_id', operatorId)
  if (trucksErr) throw new AccountDeletionError('load_trucks', trucksErr.message)
  const truckIds = (trucks ?? []).map(t => t.id as string)

  // ── 1b. 🔴 THE FINAL TILL ARCHIVE (till-pack-5, 25 November 2026, docs/till-pack-5-6-report.md) — BEFORE ANYTHING IS ANONYMISED ──────
  // Every truck of the account with till records gets its final archive (from its till start to today): stored in the private bucket,
  // chained, and its link emailed to the owner — while the owner's email still exists. If any of it fails, the deletion STOPS here, with
  // nothing anonymised, under the named step `till_final_archive`; re-running is safe (another final archive is simply made).
  let tillArchives: AccountDeletionResult['tillArchives']
  try {
    tillArchives = await (options.finalArchive ?? realFinalArchive)(supabase, truckIds)
  } catch (e) {
    throw new AccountDeletionError('till_final_archive', e instanceof Error ? e.message : String(e))
  }

  // ── 2. ANONYMISE ORDERS — the three personal columns, nothing else ───────────────────────────────
  // 🔴 THE ROWS SURVIVE. Totals, payment status, line items and timestamps are the financial record and
  // are untouched. order_payments is not referenced here at all — it holds no identifiers, so there is
  // nothing in it to anonymise, and deleting the orders (which would cascade to it) is exactly what this
  // function exists to avoid.
  // delivery-1 (15 December 2026): a delivery order's address, driver note and postcode point are identity too — they go with the name.
  const DELIVERY_IDENTITY_CLEARED = { delivery_address: null, delivery_note: null, delivery_lat: null, delivery_lng: null }
  let ordersAnonymised = 0
  for (const truckId of truckIds) {
    const { data, error } = await supabase
      .from('orders')
      .update({ customer_name: ANON_LABEL, customer_email: null, customer_phone: null, ...DELIVERY_IDENTITY_CLEARED })
      .eq('truck_id', truckId)
      .select('order_key')
    if (error) throw new AccountDeletionError(`anonymise_orders:${truckId}`, error.message)
    ordersAnonymised += data?.length ?? 0
  }

  // ── 2b. THE CUSTOMERS' NOTES (france-privacy-1, 24 November 2026, docs/france-privacy-1-report.md) ───────────────────────────
  // An order note, a dish's note and a deal's slot notes are free text a customer types — where allergy and dietary requests, and
  // sometimes a name or a number, land. They go with the identity: on every order AND every card draft of the account's trucks.
  // 🔴 THE SAME PATCH AS THE 12-MONTH RETENTION (lib/order-retention.ts notesPatch): `notes` → null; a row with `line_notes`
  // (france-notes-1) has THAT blanked and its items and deals are never written; an older row (or one the deployed code wrote) has
  // each item's `specialInstructions` → '' and each deal's `slotNotes` → {} — nothing else in the lines changes. Totals, items'
  // names, prices and quantities, deals and order_payments are untouched; nothing is deleted. A row with no note text left is not
  // written, so a second run writes nothing.
  const notesCleared = { orders: 0, drafts: 0 }
  for (const [table, key] of [['orders', 'orders'], ['order_drafts', 'drafts']] as const) {
    for (const truckId of truckIds) {
      let after: string | null = null
      for (;;) {
        let q = supabase.from(table).select('order_key, notes, items, deals, line_notes').eq('truck_id', truckId)
        if (after) q = q.gt('order_key', after)
        const { data, error } = await q.order('order_key', { ascending: true }).limit(NOTES_PAGE)
        if (error) throw new AccountDeletionError(`clear_notes:${table}:${truckId}`, error.message)
        const rows = (data ?? []) as { order_key: string; notes?: string | null; items?: unknown; deals?: unknown; line_notes?: unknown }[]
        for (const r of rows) {
          const patch = notesPatch(r)
          if (!Object.keys(patch).length) continue
          const { error: wErr } = await supabase.from(table).update(patch).eq('order_key', r.order_key).eq('truck_id', truckId)
          if (wErr) throw new AccountDeletionError(`clear_notes:${table}:${r.order_key}`, wErr.message)
          notesCleared[key]++
        }
        if (rows.length < NOTES_PAGE) break
        after = rows[rows.length - 1].order_key
      }
    }
  }

  // ── 2c. THE TRUCKS' WHATSAPP HISTORY (france-privacy-2, 24 November 2026, docs/france-privacy-2-report.md) ─────────────────────
  // `whatsapp_logs` (the customer's number, their message and our automatic reply) and `messages` (the Twilio send log: from / to
  // numbers and bodies) are customers' correspondence with the truck. The 12-month retention job deletes them by age; with the
  // account closed they go NOW. 🔴 BY `truck_id` ONLY — both tables carry it (FK to trucks; every writer sets it) — so only the
  // account's own trucks' rows go: never another account's, never orders or order_payments. Nothing reads these rows once the
  // account is gone (the Settings usage line, Reports' WhatsApp counts and the reply caps are per truck, and both webhooks answer
  // only an active truck — step 4 deactivates it). A second run finds nothing to delete.
  const whatsappDeleted = { whatsapp_logs: 0, messages: 0 }
  for (const table of ['whatsapp_logs', 'messages'] as const) {
    for (const truckId of truckIds) {
      const { data, error } = await supabase.from(table).delete().eq('truck_id', truckId).select('id')
      if (error) throw new AccountDeletionError(`delete_whatsapp:${table}:${truckId}`, error.message)
      whatsappDeleted[table] += data?.length ?? 0
    }
  }

  // ── 2d. CARD DRAFTS' CUSTOMER DETAILS (france-privacy-2) — promoted or not, exactly as step 2 anonymises orders ───────────────
  // The same placeholder values as the orders ('[deleted]', null, null; all three columns are nullable on order_drafts). The rows
  // survive: totals and everything else untouched. Re-running writes the same values again.
  let draftsAnonymised = 0
  for (const truckId of truckIds) {
    const { data, error } = await supabase
      .from('order_drafts')
      .update({ customer_name: ANON_LABEL, customer_email: null, customer_phone: null, ...DELIVERY_IDENTITY_CLEARED })
      .eq('truck_id', truckId)
      .select('order_key')
    if (error) throw new AccountDeletionError(`anonymise_drafts:${truckId}`, error.message)
    draftsAnonymised += data?.length ?? 0
  }

  // ── 3. STAFF — memberships and their auth users ──────────────────────────────────────────────────
  // ⚠️ A staff member may belong to trucks under ANOTHER account. Their auth user is deleted ONLY when
  // no membership survives anywhere; deleting it with the first truck would lock them out of a business
  // that has nothing to do with this deletion.
  let staffRemoved = 0
  let authUsersDeleted = 0
  const staffAuthIds = new Set<string>()
  for (const truckId of truckIds) {
    const { data: members, error } = await supabase
      .from('truck_users')
      .select('id, auth_user_id')
      .eq('truck_id', truckId)
    if (error) throw new AccountDeletionError(`load_staff:${truckId}`, error.message)
    for (const m of members ?? []) if (m.auth_user_id) staffAuthIds.add(m.auth_user_id as string)
    const { error: delErr } = await supabase.from('truck_users').delete().eq('truck_id', truckId)
    if (delErr) throw new AccountDeletionError(`delete_staff:${truckId}`, delErr.message)
    staffRemoved += members?.length ?? 0
  }

  for (const authId of staffAuthIds) {
    if (authId === operator.auth_user_id) continue          // the owner is handled below
    const { count, error } = await supabase
      .from('truck_users')
      .select('*', { count: 'exact', head: true })
      .eq('auth_user_id', authId)
    if (error) throw new AccountDeletionError(`staff_membership_check:${authId}`, error.message)
    if ((count ?? 0) > 0) continue                          // still works elsewhere — leave the login alone
    const { error: authErr } = await supabase.auth.admin.deleteUser(authId)
    if (authErr) throw new AccountDeletionError(`delete_staff_auth:${authId}`, authErr.message)
    authUsersDeleted++
  }

  // ── 3b. PAPERWORK (paperwork-1, 4 November 2026) — the truck's compliance documents, their files and their links ──
  // 🔴 DELETED, NOT ANONYMISED: a certificate or an insurance schedule is the truck's own record, not an accounting one, and the
  // privacy policy says documents are kept "until you delete them or close your account". The truck row survives (step 4), so
  // nothing would cascade: every file in the private bucket, every document row and every link to organisers goes here.
  let paperwork = { files: 0, documents: 0, shares: 0 }
  try { paperwork = await deleteTruckPaperwork(supabase, truckIds) }
  catch (e) { throw new AccountDeletionError('delete_paperwork', e instanceof Error ? e.message : String(e)) }

  // ── 3c. LOYALTY (loyalty-1, 5 November 2026) — the trucks' stamp cards and loyalty settings ──
  // 🔴 DELETED: a card is the truck's customers' salted email keys and their stamps; with the account closed nothing may keep them.
  // The truck row survives (step 4), so nothing would cascade on its own.
  let loyalty = { cards: 0, settings: 0 }
  try { loyalty = await deleteTruckLoyalty(supabase, truckIds) }
  catch (e) { throw new AccountDeletionError('delete_loyalty', e instanceof Error ? e.message : String(e)) }

  // ── 3d. ACCOUNTING CONNECTIONS (accounting-1 review, 25 December 2026) — Xero / QuickBooks ──
  // 🔴 REVOKED AT THE PROGRAM, THEN REMOVED: the truck row survives (step 4), so the connection would not cascade — the hourly poster
  // would keep sending a closed account's sales. Same call as Settings › Accounting "Disconnect"; it NEVER throws: a failed revoke is
  // logged and the deletion carries on. The day summaries and documents stay — they are accounting records with no customer data,
  // kept like order_payments.
  await revokeAndRemoveConnections(supabase, truckIds)

  // ── 4. TRUCK CONTACT DETAILS — personal data on a retained row ───────────────────────────────────
  // 🔴 THE TRUCK ROW IS RETAINED, because order_payments.truck_id references it with ON DELETE CASCADE:
  // deleting the truck would destroy the ledger just as surely as deleting the orders. Its personal
  // columns are cleared in place instead, and `active: false` stops it trading.
  for (const truckId of truckIds) {
    const { error } = await supabase
      .from('trucks')
      .update({ contact_email: null, contact_phone: null, phone: null, active: false, operator_id: null })
      .eq('id', truckId)
    if (error) throw new AccountDeletionError(`anonymise_truck:${truckId}`, error.message)
  }

  // ── 5. ACCOUNT-SCOPED PERSONAL DATA ──────────────────────────────────────────────────────────────
  for (const table of ['operator_email_changes', 'operator_email_verifications', 'password_reset_tokens'] as const) {
    const { error } = await supabase.from(table).delete().eq('operator_id', operatorId)
    // ⚠️ Non-fatal: these tables predate supabase/migrations/, so their exact column names are not
    // provable from this repo. A miss here leaves a stale token row, not personal data of consequence —
    // but it is logged rather than swallowed so the gap is visible.
    if (error) console.warn(`[account-deletion] could not clear ${table} for ${operatorId}: ${error.message}`)
  }

  // ── 6. THE OPERATOR IDENTITY ─────────────────────────────────────────────────────────────────────
  // Nulled, not deleted: the row is referenced by nothing that must die, and keeping a tombstone means a
  // re-signup with the same email cannot silently inherit an old account's history.
  const { error: anonOpErr } = await supabase
    .from('operators')
    .update({
      email: null, first_name: null, last_name: null, name: ANON_LABEL, phone: null,
      auth_user_id: null, deletion_requested_by: null,
    })
    .eq('id', operatorId)
  if (anonOpErr) throw new AccountDeletionError('anonymise_operator', anonOpErr.message)

  // ── 7. THE OWNER'S AUTH USER — LAST, because it is the one irreversible step ─────────────────────
  if (operator.auth_user_id) {
    const { error } = await supabase.auth.admin.deleteUser(operator.auth_user_id as string)
    if (error) throw new AccountDeletionError('delete_owner_auth', error.message)
    authUsersDeleted++
  }

  return { operatorId, truckIds, ordersAnonymised, notesCleared, whatsappDeleted, draftsAnonymised, staffRemoved, authUsersDeleted, paperwork, loyalty, paymentsDeleted: 0, tillArchives }
}
