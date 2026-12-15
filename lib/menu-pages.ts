// lib/menu-pages.ts — menu-import-pages-1 (14 December 2026, docs/menu-import-pages-1-report.md).
//
// A menu import takes UP TO 3 PAGES: up to 3 photos, or PDFs counted by their pages, 3 in all. Every page goes to the
// model in ONE extraction (lib/menu-extract.ts), so a category that runs onto the next page stays one category.
// Shared by the browser (the page cards in components/menu/MenuPageCards.tsx) and the servers that take an upload
// (lib/menu-pages-server.ts) — the same numbers on both sides.
//
// 🔴 THE TOTAL LIMIT IS VERCEL'S, NOT OURS: a function's request body may be at most 4.5 MB, and anything bigger is
// refused by Vercel before our code runs (a plain-text 413, not JSON). A phone photo of an A4 menu is often 4–5 MB on
// its own — the back page of Dominic's test menu is 4.8 MB — so the browser SHRINKS each photo before sending it
// (shrinkMenuImage: at most 2400 px on the long side, JPEG, about 1.3 MB a page), and the whole upload is held under
// MENU_UPLOAD_TOTAL_BYTES. A PDF cannot be shrunk here; one too big for the total is refused with the "too big" line.

export const MAX_MENU_PAGES = 3
/** Every page of one upload together, as sent. Under Vercel's 4.5 MB request limit with room for the form's other fields. */
export const MENU_UPLOAD_TOTAL_BYTES = 4_200_000
/** Photos at or under this size are sent as they are. */
const SHRINK_ABOVE_BYTES = 1_500_000
/** What a shrunk photo aims for (3 of them stay under the total). */
const TARGET_PAGE_BYTES = 1_300_000

export const isPdf = (f: { type?: string; name?: string }) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name ?? '')

/**
 * How many pages a PDF has, from its bytes. Reads the page tree's /Count (the root's is the largest), else counts
 * /Type /Page objects — looking inside compressed object streams too (`inflate` unpacks a FlateDecode stream; the
 * browser passes DecompressionStream, the server zlib). 0 when it cannot tell: the caller then counts it as 1 page.
 */
export async function countPdfPages(bytes: Uint8Array, inflate: (data: Uint8Array) => Promise<Uint8Array | null>): Promise<number> {
  const latin1 = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return s }
  const raw = latin1(bytes)
  const texts = [raw]
  // Object streams (PDF 1.5+): the page objects may only exist inside them.
  const objStm = /\/Type\s*\/ObjStm/g
  let m: RegExpExecArray | null
  let guard = 0
  while ((m = objStm.exec(raw)) && guard++ < 400) {
    const objAt = raw.lastIndexOf(' obj', m.index)
    const streamAt = raw.indexOf('stream', m.index)
    if (objAt < 0 || streamAt < 0) continue
    const dict = raw.slice(objAt, streamAt)
    if (!/\/FlateDecode/.test(dict)) continue
    let start = streamAt + 6
    if (raw[start] === '\r') start++
    if (raw[start] === '\n') start++
    const len = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict)
    let end = len ? start + Number(len[1]) : raw.indexOf('endstream', start)
    if (!len) { while (end > start && (raw[end - 1] === '\n' || raw[end - 1] === '\r')) end-- }
    if (end <= start || end > bytes.length) continue
    try { const out = await inflate(bytes.subarray(start, end)); if (out) texts.push(latin1(out)) } catch { /* not readable — skip */ }
  }
  let count = 0
  for (const s of texts) {
    for (const c of s.matchAll(/\/Type\s*\/Pages\b[^<>]*?\/Count\s+(\d+)|\/Count\s+(\d+)[^<>]*?\/Type\s*\/Pages\b/g)) {
      const n = Number(c[1] ?? c[2]); if (n > count && n < 10_000) count = n
    }
  }
  if (count > 0) return count
  return texts.reduce((n, s) => n + (s.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0), 0)
}

/** The browser's inflate for countPdfPages (zlib-wrapped deflate, as FlateDecode is). */
export async function browserInflate(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Pages in one chosen file: 1 for a photo, a PDF's own page count (1 when it cannot be read). */
export async function pagesInFile(file: File): Promise<number> {
  if (!isPdf(file)) return 1
  try { return (await countPdfPages(new Uint8Array(await file.arrayBuffer()), browserInflate)) || 1 } catch { return 1 }
}

/**
 * A photo made small enough to send: at most 2400 px on the long side (then 2000, then 1600), as JPEG, aiming for
 * about 1.3 MB. The photo's own rotation is applied first. A small photo, a PDF, a GIF, or a photo this browser cannot
 * decode (HEIC outside Safari) is returned unchanged.
 */
export async function shrinkMenuImage(file: File): Promise<File> {
  if (typeof document === 'undefined' || !file.type.startsWith('image/') || /gif|svg/i.test(file.type)) return file
  if (file.size <= SHRINK_ABOVE_BYTES) return file
  let bmp: ImageBitmap
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { return file }
  try {
    let best: Blob | null = null
    for (const [edge, quality] of [[2400, 0.85], [2000, 0.8], [1600, 0.75]] as const) {
      const scale = Math.min(1, edge / Math.max(bmp.width, bmp.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bmp.width * scale)); canvas.height = Math.max(1, Math.round(bmp.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) break
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/jpeg', quality))
      if (!blob) break
      best = blob
      if (blob.size <= TARGET_PAGE_BYTES) break
    }
    if (!best || best.size >= file.size) return file
    return new File([best], file.name.replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified })
  } finally { bmp.close() }
}
