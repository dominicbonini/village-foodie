'use client'

// components/public/landing/LandingCta.tsx — landing-page-5 (9 December 2026, docs/landing-page-5-report.md)
// The new landing's "Try free" / "Upload my menu" buttons: a <button> that opens the NEW, simpler pop-up (UploadPopup.tsx) — in place of
// <DemoCta>, which opens the live one. Same className in, same look out; pointing at, focusing or touching it starts loading the pop-up.
import type { ReactNode } from 'react'
import { openUploadPopup, preloadUploadPopup } from './upload-popup-store'

export function LandingCta({ id, className, children }: { id?: string; className?: string; children: ReactNode }) {
  return (
    <button type="button" id={id} className={className} data-landing-cta="" onClick={() => openUploadPopup()}
      onPointerEnter={preloadUploadPopup} onFocus={preloadUploadPopup} onTouchStart={preloadUploadPopup}>
      {children}
    </button>
  )
}
