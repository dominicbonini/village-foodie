// lib/reports/pdf-from-jpegs.ts — reports-one-2 (29 December 2026, docs/reports-one-2-report.md §3): A REAL PDF FILE FROM PAGE PICTURES.
// The Sales summary in the iOS and Android apps: their web views ignore window.print() (neither shell has a print hook), so the phone draws
// each page itself (lib/reports/summary-pdf-canvas.ts, its own fonts — every script) and this wraps the JPEG pages into a PDF 1.4 file:
// one page per picture, the picture filling an A4 page. PURE (no DOM, no clock), so scripts/reports-one-2.cjs checks the bytes in Node.
//   objects: 1 Catalog · 2 Pages · 3 Info (the title, UTF-16) · then per page: Page, its content stream, its image (DCTDecode = the JPEG as is).
//   The xref offsets are the byte offsets of each object; Apple's and Chrome's readers open it (checked in reports-one-2-pdf.cjs).

export interface PdfPage { jpeg: Uint8Array; width: number; height: number }
export const A4_PT = { width: 595.28, height: 841.89 }

/** A PDF text string: UTF-16BE with its byte-order mark, in hex (any script, nothing to escape). */
export function pdfText(s: string): string {
  let hex = 'FEFF'
  for (let i = 0; i < s.length; i++) hex += s.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase()
  return `<${hex}>`
}

export function pdfFromJpegs(pages: readonly PdfPage[], o: { title?: string; pageWidthPt?: number; pageHeightPt?: number } = {}): Uint8Array {
  if (!pages.length) throw new Error('pdfFromJpegs: no pages')
  const PW = o.pageWidthPt ?? A4_PT.width, PH = o.pageHeightPt ?? A4_PT.height
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  let len = 0
  const offsets: number[] = []
  const push = (b: Uint8Array | string) => { const u = typeof b === 'string' ? enc.encode(b) : b; chunks.push(u); len += u.length }
  const obj = (n: number, body: (Uint8Array | string)[]) => { offsets[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n') }

  push('%PDF-1.4\n')
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))   // the binary-file marker comment
  const n = pages.length
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  obj(2, [`<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + 3 * i} 0 R`).join(' ')}] /Count ${n} >>`])
  obj(3, [`<< /Title ${pdfText(o.title ?? '')} /Producer (HatchGrab) >>`])
  pages.forEach((p, i) => {
    const page = 4 + 3 * i, content = 5 + 3 * i, image = 6 + 3 * i
    obj(page, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im${i} ${image} 0 R >> >> /Contents ${content} 0 R >>`])
    const draw = `q ${PW} 0 0 ${PH} 0 0 cm /Im${i} Do Q`
    obj(content, [`<< /Length ${draw.length} >>\nstream\n`, draw, '\nendstream'])
    obj(image, [`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`, p.jpeg, '\nendstream'])
  })
  const size = 4 + 3 * n
  const xref = len
  push(`xref\n0 ${size}\n0000000000 65535 f \n`)
  for (let k = 1; k < size; k++) push(`${String(offsets[k]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${size} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

  const out = new Uint8Array(len)
  let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out
}
