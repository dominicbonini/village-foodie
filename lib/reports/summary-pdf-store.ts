// lib/reports/summary-pdf-store.ts — reports-one-2 (29 December 2026, docs/reports-one-2-report.md §3): the server half of the apps' Sales
// summary PDF. The phone makes the file (lib/reports/summary-pdf-canvas.ts); where it can't hand it to the share sheet (Android's web
// view), it sends it here (Manage action summary_pdf_link) and opens the answer: a 15-minute link to the file in the PRIVATE bucket
// `report-pdfs` (migration 20261200; no policy, so only the service role reads or writes it). The storage host is not www.hatchgrab.com,
// so both app shells hand the link to the phone's browser, which opens the PDF with its own Share / Print / Download.
// KEPT AN HOUR AT MOST, NEVER LONGER THAN A DAY: each new summary removes that truck's hour-old ones, and the daily retention cron
// (app/api/cron/order-retention) sweeps the whole bucket. Server only.
import 'server-only'
import crypto from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

export const SUMMARY_PDF_BUCKET = 'report-pdfs'
export const SUMMARY_PDF_LINK_SECONDS = 15 * 60
export const SUMMARY_PDF_KEEP_MS = 60 * 60 * 1000
/** 3 MB — a summary is ~150 KB a page; the bucket refuses more too (migration 20261200). */
export const SUMMARY_PDF_MAX_BYTES = 3 * 1024 * 1024

/** The file's name as the phone sees it: "sales-summary-2026-12-21-to-2026-12-27", letters, digits and dashes only. */
export function summaryPdfName(v: unknown): string {
  const s = typeof v === 'string' ? v : ''
  return s.replace(/\.pdf$/i, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'sales-summary'
}

/** The request's base64 as PDF bytes, or null (not base64, empty, too big, or not a PDF). */
export function summaryPdfBytes(raw: unknown): Buffer | null {
  if (typeof raw !== 'string' || !raw || raw.length > Math.ceil(SUMMARY_PDF_MAX_BYTES / 3) * 4 + 4) return null
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) return null
  const bytes = Buffer.from(raw, 'base64')
  if (bytes.length < 64 || bytes.length > SUMMARY_PDF_MAX_BYTES) return null
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') return null
  return bytes
}

const folderOf = (truckId: string) => truckId.replace(/[^A-Za-z0-9_-]/g, '_')

async function removeOld(db: SupabaseClient, folder: string, now: number): Promise<number> {
  const { data, error } = await db.storage.from(SUMMARY_PDF_BUCKET).list(folder, { limit: 1000, sortBy: { column: 'created_at', order: 'asc' } })
  if (error) throw new Error(error.message)
  const old = (data ?? []).filter(o => o.id && o.created_at && now - Date.parse(o.created_at) > SUMMARY_PDF_KEEP_MS).map(o => `${folder}/${o.name}`)
  if (old.length) { const { error: e } = await db.storage.from(SUMMARY_PDF_BUCKET).remove(old); if (e) throw new Error(e.message) }
  return old.length
}

/** Keep the file and answer its 15-minute link. */
export async function storeSummaryPdf(db: SupabaseClient, truckId: string, bytes: Buffer, name: string, now = Date.now()): Promise<string> {
  const folder = folderOf(truckId)
  try { await removeOld(db, folder, now) } catch (e) { console.error('[summary-pdf] tidy failed:', e instanceof Error ? e.message : e) }
  const path = `${folder}/${summaryPdfName(name)}-${now.toString(36)}${crypto.randomBytes(4).toString('hex')}.pdf`
  const { error } = await db.storage.from(SUMMARY_PDF_BUCKET).upload(path, bytes, { contentType: 'application/pdf', upsert: false })
  if (error) throw new Error(error.message)
  const { data, error: e2 } = await db.storage.from(SUMMARY_PDF_BUCKET).createSignedUrl(path, SUMMARY_PDF_LINK_SECONDS)
  if (e2 || !data?.signedUrl) throw new Error(e2?.message ?? 'no signed link')
  return data.signedUrl
}

/** The daily sweep (order-retention cron): every truck's files more than an hour old. */
export async function sweepSummaryPdfs(db: SupabaseClient, now = Date.now()): Promise<{ removed: number; failures: string[] }> {
  const failures: string[] = []
  let removed = 0
  const { data, error } = await db.storage.from(SUMMARY_PDF_BUCKET).list('', { limit: 1000 })
  if (error) return { removed, failures: [`list: ${error.message}`] }
  for (const f of data ?? []) {
    if (f.id) continue   // a folder has no id
    try { removed += await removeOld(db, f.name, now) } catch (e) { failures.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`) }
  }
  return { removed, failures }
}
