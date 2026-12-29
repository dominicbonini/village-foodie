// lib/reports/summary-pdf-deliver.ts — reports-one-2 (29 December 2026, docs/reports-one-2-report.md §3): HANDING THE SALES SUMMARY PDF TO
// THE PHONE, in the iOS and Android apps. Neither shell saves a downloaded file (no WKDownload delegate on iOS, no DownloadListener on
// Android) or prints (window.print() is ignored), so:
//   1 · where the web view offers the share sheet for files (navigator.canShare({ files })), the PDF goes straight to it — Save to Files,
//       Print, Mail, WhatsApp… — in the same tap (the file is made synchronously before this is called);
//   2 · otherwise (Android's web view has no Web Share), or if the share sheet fails for any reason but the person closing it, the file is
//       sent to the server (Manage action summary_pdf_link: a private bucket, removed after an hour) and the app opens its 15-minute link.
//       The link is on the storage host, not www.hatchgrab.com, so both shells hand it to the phone's browser (Capacitor: iOS
//       UIApplication.open, Android ACTION_VIEW), which opens the PDF with its own Share / Print / Download.
// In a browser nothing here runs: the page keeps window.print() (ReportsSales.tsx).
import { Capacitor } from '@capacitor/core'

/** Inside the iOS or Android app (the same test as lib/native/device.ts isNativeApp, without that module's plugins). */
export const isNativeApp = (): boolean => typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform()

/** Bytes → base64 (in chunks: a long String.fromCharCode spread overflows the stack). */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

export function deliverPdf(bytes: Uint8Array, fileName: string, o: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
  api: (action: string, extra?: Record<string, unknown>) => Promise<any>
  title: string
  onFailed: () => void
  /** only for the checks: where the link would be opened */
  open?: (url: string) => void
}): void {
  const open = o.open ?? ((url: string) => { window.location.href = url })
  const viaServer = async () => {
    try {
      const r = await o.api('summary_pdf_link', { pdf: bytesToBase64(bytes), name: fileName })
      if (r?.ok && typeof r.url === 'string') open(r.url)
      else o.onFailed()
    } catch { o.onFailed() }
  }
  let file: File | null = null
  try { file = new File([bytes as BlobPart], fileName, { type: 'application/pdf' }) } catch { file = null }
  const nav = (typeof navigator === 'undefined' ? null : navigator) as (Navigator & { canShare?: (d: ShareData) => boolean }) | null
  if (file && nav && typeof nav.share === 'function' && nav.canShare?.({ files: [file] }) === true) {
    // ⚠️ called in the tap, as a statement (no await before it): WebKit's share sheet needs the tap's activation
    nav.share({ files: [file], title: o.title }).catch((e: unknown) => { if ((e as { name?: string } | null)?.name !== 'AbortError') void viaServer() })
    return
  }
  void viaServer()
}
