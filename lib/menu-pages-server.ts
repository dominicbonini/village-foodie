// lib/menu-pages-server.ts — menu-import-pages-1 (14 December 2026): the server half of lib/menu-pages.ts.
// Reads the up-to-3 pages of one menu upload from a multipart form (every `file` field, in order) and refuses an upload
// that is over the page or total-size limit. Used by app/api/manage/process-menu, app/api/demo and
// app/api/admin/provision-demo — the three routes that hand an upload to lib/menu-extract.ts.
import 'server-only'
import { inflateSync } from 'zlib'
import { MAX_MENU_PAGES, MENU_UPLOAD_TOTAL_BYTES, countPdfPages, isPdf } from '@/lib/menu-pages'

export type MenuPagesRead =
  | { ok: true; files: File[]; pages: number; totalBytes: number }
  | { ok: false; reason: 'too_many_pages' | 'too_big'; pages: number; totalBytes: number }

const nodeInflate = async (data: Uint8Array) => new Uint8Array(inflateSync(data))

/** Pages in one uploaded file: 1 for a photo; a PDF's page count (1 when it cannot be read). */
export async function serverPagesInFile(file: File): Promise<number> {
  if (!isPdf(file)) return 1
  try { return (await countPdfPages(new Uint8Array(await file.arrayBuffer()), nodeInflate)) || 1 } catch { return 1 }
}

/** Every non-empty `file` field of the form, in order, with the page and size checks. */
export async function readMenuPages(form: FormData): Promise<MenuPagesRead> {
  const files = form.getAll('file').filter((f): f is File => typeof f === 'object' && f !== null && 'arrayBuffer' in f && (f as File).size > 0)
  let pages = 0, totalBytes = 0
  for (const f of files) { pages += await serverPagesInFile(f); totalBytes += f.size }
  if (pages > MAX_MENU_PAGES) return { ok: false, reason: 'too_many_pages', pages, totalBytes }
  if (totalBytes > MENU_UPLOAD_TOTAL_BYTES) return { ok: false, reason: 'too_big', pages, totalBytes }
  return { ok: true, files, pages, totalBytes }
}

/** The refusal body for an over-limit upload: `code` lets the browser show its own line ("Up to 3 pages" / "too big"). */
export function menuPagesRefusal(r: Extract<MenuPagesRead, { ok: false }>) {
  return r.reason === 'too_many_pages'
    ? { error: `Up to ${MAX_MENU_PAGES} pages`, code: 'too_many_pages', params: { max: MAX_MENU_PAGES } }
    : { error: `That upload is too big (max ${Math.floor(MENU_UPLOAD_TOTAL_BYTES / 1_000_000)} MB)`, code: 'file_too_big', params: { mb: Math.floor(MENU_UPLOAD_TOTAL_BYTES / 1_000_000) } }
}
