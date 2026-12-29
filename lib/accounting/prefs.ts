// lib/accounting/prefs.ts — reports-one-1 (29 December 2026, docs/reports-one-1-report.md): "YOUR ACCOUNTANT USES" — one choice per truck
// (truck_accounting_prefs, migration 20261199). It only orders Reports › Sales' Download menu (their file first, "· your software") and,
// for Sage or FreeAgent, hides the By day card's "connect" prompt. Server only (service role); never sent to Xero or QuickBooks.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

export const ACCOUNTANT_SOFTWARE = ['xero', 'quickbooks', 'sage', 'freeagent', 'other'] as const
export type AccountantSoftware = (typeof ACCOUNTANT_SOFTWARE)[number]
export const isAccountantSoftware = (v: unknown): v is AccountantSoftware => typeof v === 'string' && (ACCOUNTANT_SOFTWARE as readonly string[]).includes(v)

/** The truck's choice, or null (not chosen — or the table isn't there yet: a read failure never breaks the report). */
export async function readAccountantSoftware(db: SupabaseClient, truckId: string): Promise<AccountantSoftware | null> {
  const { data, error } = await db.from('truck_accounting_prefs').select('accountant_software').eq('truck_id', truckId).maybeSingle()
  if (error) { console.error('[accounting] accountant software read failed:', error.message); return null }
  const v = (data as { accountant_software?: unknown } | null)?.accountant_software
  return isAccountantSoftware(v) ? v : null
}

/** Saves the choice (null clears it). */
export async function saveAccountantSoftware(db: SupabaseClient, truckId: string, v: AccountantSoftware | null): Promise<void> {
  const { error } = await db.from('truck_accounting_prefs').upsert({ truck_id: truckId, accountant_software: v, updated_at: new Date().toISOString() }, { onConflict: 'truck_id' })
  if (error) throw new Error(error.message)
}
