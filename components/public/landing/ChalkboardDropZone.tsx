'use client'

// components/public/landing/ChalkboardDropZone.tsx — landing-sections-perf-1 (8 December 2026); landing-page-5 (9 December 2026,
// docs/landing-page-5-report.md): THE DESKTOP DROP BAR of the chalkboard section, a small client island around server-rendered children
// (the camera icon and "Drag your menu photo here"), with the orange "Choose Photo" pill at the end.
//   • the button opens the new "Upload your menu" pop-up (UploadPopup.tsx) — Dominic, 9 Dec 2026 (the brief had it open the file picker);
//   • a file dropped anywhere on the bar opens the pop-up on it, in Photo mode (an image or a .pdf — the live accept rule; anything else
//     opens it empty, as a drop always opened the pop-up before);
//   • a click elsewhere on the bar does what the button does (as before: it pressed the button).
// Pointing at the bar starts loading the pop-up's code.
import { useState, type ReactNode } from 'react'
import { isMenuFile, openUploadPopup, preloadUploadPopup } from './upload-popup-store'

export function ChalkboardDropZone({ className, draggingClassName, buttonClassName, buttonLabel, children }: {
  className: string; draggingClassName: string; buttonClassName: string; buttonLabel: string; children: ReactNode
}) {
  const [dragging, setDragging] = useState(false)
  const pick = () => openUploadPopup()
  return (
    <div className={dragging ? `${className} ${draggingClassName}` : className} data-drop-bar=""
      onClick={e => { if (!(e.target as HTMLElement).closest('button')) pick() }}
      onPointerEnter={preloadUploadPopup}
      onDragEnter={e => { e.preventDefault(); setDragging(true); preloadUploadPopup() }}
      onDragOver={e => { e.preventDefault() }}
      onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false) }}
      onDrop={e => {
        e.preventDefault(); setDragging(false)
        const f = e.dataTransfer.files?.[0] ?? null
        openUploadPopup(f && isMenuFile(f) ? f : null)
      }}>
      {children}
      <button type="button" className={buttonClassName} data-landing-cta="" onClick={pick} onFocus={preloadUploadPopup} onTouchStart={preloadUploadPopup}>{buttonLabel}</button>
    </div>
  )
}
