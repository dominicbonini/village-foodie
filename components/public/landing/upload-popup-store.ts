'use client'

// components/public/landing/upload-popup-store.ts — landing-page-5 (9 December 2026, docs/landing-page-5-report.md)
// THE NEW LANDING'S "Upload your menu" POP-UP: whether it is open, and the photo it opens with. A module-level store (not a context), so
// the new sections' buttons (LandingCta) and the drop zone open it without a provider around the page — the preview pages mount the
// pop-up once (UploadPopupHost). 🔴 The live landing's pop-up (components/landing/DemoUpload.tsx, DemoModalBody.tsx) is NOT touched and
// does not read this: the live landing and the "current" sections keep opening it through <DemoCta>.
import { MENU_UPLOAD_ACCEPT } from '@/components/menu/MenuUploadFields'

export interface UploadPopupState {
  open: boolean
  /** A photo handed over by the chalkboard section's drop zone (dropped or picked there); the pop-up opens on it, in Photo mode. */
  file: File | null
  /** Bumped on every open, so the pop-up takes a newly handed-over photo even when it is the same file object. */
  seq: number
}

let state: UploadPopupState = { open: false, file: null, seq: 0 }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

export function subscribeUploadPopup(l: () => void): () => void {
  listeners.add(l)
  return () => { listeners.delete(l) }
}
export const uploadPopupSnapshot = (): UploadPopupState => state
const SERVER_STATE: UploadPopupState = { open: false, file: null, seq: 0 }
export const uploadPopupServerSnapshot = (): UploadPopupState => SERVER_STATE

/** Open the pop-up — with a photo when the drop zone hands one over. */
export function openUploadPopup(file: File | null = null): void {
  state = { open: true, file, seq: state.seq + 1 }
  emit()
}
export function closeUploadPopup(): void {
  if (!state.open) return
  state = { ...state, open: false, file: null }
  emit()
}

let preloaded = false
/** Start fetching the pop-up's code (once) — on pointing at, focusing or touching a button, or when the page goes idle. */
export function preloadUploadPopup(): void {
  if (preloaded) return
  preloaded = true
  void import('./UploadPopup')
}

/** The live upload field's accept rule (MENU_UPLOAD_ACCEPT, as lib/useDragDrop applies it): an image, or a .pdf. */
export function isMenuFile(file: File): boolean {
  const ext = '.' + (file.name.split('.').pop() ?? '').toLowerCase()
  return MENU_UPLOAD_ACCEPT.some(a => (a.startsWith('.') ? ext === a.toLowerCase() : !!file.type.match(a.replace('*', '.*'))))
}
