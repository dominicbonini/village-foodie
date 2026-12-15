'use client'

// components/public/landing/UploadPopupHost.tsx — landing-page-5 (9 December 2026, docs/landing-page-5-report.md)
// Mounts the new landing's pop-up ONCE (the /dev landing preview and the /dev hero page). Like the live <DemoModal>: the pop-up's code
// (UploadPopup.tsx) loads off the first screen's path — when the page goes idle, or when a new-landing button is pointed at, focused or
// touched — and renders nothing until it is first opened; from then on it stays mounted with its own state.
import { useEffect, useState, useSyncExternalStore } from 'react'
import dynamic from 'next/dynamic'
import { subscribeUploadPopup, uploadPopupSnapshot, uploadPopupServerSnapshot, preloadUploadPopup } from './upload-popup-store'
import type { UploadPopupCopy } from './upload-popup-copy'

const UploadPopup = dynamic(() => import('./UploadPopup'), { ssr: false })

export function UploadPopupHost({ copy, dir = 'ltr', locale, pseudo = false }: { copy: UploadPopupCopy; dir?: 'ltr' | 'rtl'; locale?: string; pseudo?: boolean }) {
  const st = useSyncExternalStore(subscribeUploadPopup, uploadPopupSnapshot, uploadPopupServerSnapshot)
  const [shown, setShown] = useState(false)
  if (st.open && !shown) setShown(true)
  useEffect(() => {
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback
    const idle = () => (ric ? ric(preloadUploadPopup, { timeout: 4000 }) : setTimeout(preloadUploadPopup, 300))
    if (document.readyState === 'complete') idle()
    else window.addEventListener('load', idle, { once: true })
    return () => window.removeEventListener('load', idle)
  }, [])
  return shown ? <UploadPopup open={st.open} handedFile={st.file} seq={st.seq} copy={copy} dir={dir} locale={locale} pseudo={pseudo} /> : null
}
