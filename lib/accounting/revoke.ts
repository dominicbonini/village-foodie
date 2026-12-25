// lib/accounting/revoke.ts — accounting-1 review (25 December 2026, docs/accounting-1-report.md §11): END A TRUCK'S XERO / QUICKBOOKS
// CONNECTION — revoke the refresh token at the program, THEN remove the connection row (and the tokens with it). One call for all three
// callers: Manage › Settings › Accounting "Disconnect" (lib/accounting/service.ts), the admin hard delete (lib/delete-truck.ts) and
// account deletion (lib/account-deletion.ts, where the truck row survives, so nothing would cascade on its own).
//   • NEVER THROWS, never blocks a deletion: a program that can't be reached, refuses the revoke, or a key that no longer decrypts is
//     LOGGED, and the row is removed anyway (the token then simply lapses: Xero after 60 days unused, QuickBooks after 100).
//   • A program whose environment variables are gone can't be called: logged, row removed.
//   • The documents and day summaries stay: they are the accounting record (no customer data in them), like order_payments.
// Kept small on purpose — config, crypto and the two providers only — so the deletion modules don't pull in the posting or the screens.
import type { SupabaseClient } from '@supabase/supabase-js'
import { providerConfigured, clientOf, type ProviderId } from '@/lib/accounting/config'
import { decryptToken } from '@/lib/accounting/crypto'
import { xero } from '@/lib/accounting/providers/xero'
import { quickbooks } from '@/lib/accounting/providers/quickbooks'
import type { Provider } from '@/lib/accounting/providers/types'

export interface RevokeDeps {
  http: typeof fetch
  providers: Record<ProviderId, Provider>
  configured: (p: ProviderId) => boolean
  open: (sealed: string) => string
  log: (message: string) => void
}
const DEFAULT_DEPS = (): RevokeDeps => ({
  http: fetch, providers: { xero, quickbooks }, configured: providerConfigured, open: decryptToken,
  log: m => console.error(m),
})

export interface RevokeResult { truckId: string; provider: string; revoked: boolean; removed: boolean; error?: string }

/** Revoke at the program and remove the connection row of each truck that has one. Never throws. */
export async function revokeAndRemoveConnections(db: SupabaseClient, truckIds: readonly string[], deps: RevokeDeps = DEFAULT_DEPS()): Promise<RevokeResult[]> {
  const out: RevokeResult[] = []
  if (!truckIds.length) return out
  let rows: { truck_id: string; provider: string; refresh_token_enc: string | null }[] = []
  try {
    const { data, error } = await db.from('accounting_connections').select('truck_id, provider, refresh_token_enc').in('truck_id', [...truckIds])
    if (error) throw new Error(error.message)
    rows = (data ?? []) as typeof rows
  } catch (e) {
    // can't even read the rows (e.g. the table isn't there yet): nothing to revoke from here — logged; a hard delete still cascades them
    deps.log(`[accounting] could not read connections to revoke for ${truckIds.join(', ')}: ${e instanceof Error ? e.message : String(e)}`)
    return out
  }
  for (const row of rows) {
    const r: RevokeResult = { truckId: row.truck_id, provider: row.provider, revoked: false, removed: false }
    const p = row.provider as ProviderId
    try {
      if (!row.refresh_token_enc) r.revoked = true                       // already revoked or expired: nothing held
      else if (!deps.configured(p) || !deps.providers[p]) throw new Error(`${row.provider} is not configured (its environment variables are missing)`)
      else { await deps.providers[p].revoke(deps.http, clientOf(p), deps.open(row.refresh_token_enc)); r.revoked = true }
    } catch (e) {
      r.error = e instanceof Error ? e.message : String(e)
      deps.log(`[accounting] revoke at ${row.provider} failed for truck ${row.truck_id} (the connection is removed here anyway): ${r.error}`)
    }
    try {
      const { error } = await db.from('accounting_connections').delete().eq('truck_id', row.truck_id)
      if (error) throw new Error(error.message)
      r.removed = true
    } catch (e) {
      deps.log(`[accounting] could not remove the connection row for truck ${row.truck_id}: ${e instanceof Error ? e.message : String(e)}`)
    }
    out.push(r)
  }
  return out
}
