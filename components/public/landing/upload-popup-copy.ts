// components/public/landing/upload-popup-copy.ts — landing-page-5 (9 December 2026, docs/landing-page-5-report.md)
// The NEW pop-up's own English words (no keys yet — as every new landing section's copy file). Everything else it says comes from the live
// pop-up's keys (`demoUpload.*`: the title, "Your email", "Build my demo →", "Image or PDF", the progress steps, the failure screen and
// the error messages), so those stay translated in every language.
// landing-i18n-1 (9 Dec 2026): its own words are keys now — landingNew.upload.* and landingNew.choosePhoto (shared with the chalkboard's
// button). New keys, not the live demoUpload ones, where the wording differs (paste placeholder, email note, "or drag it here").
// The pop-up builds them in the browser in the page's language (UploadPopup.tsx: useT('landingNew') → uploadPopupCopyOf).
import { landingNewT, type LandingNewT } from './landing-new-words'
// release-batch-2 (messages-split): this file reads landingNew itself, so it registers the namespace itself
import '@/lib/i18n/catalog/landingNew'
export interface UploadPopupCopy {
  /** Under the title. */
  lead: string
  /** The two-way switch. */
  modePhoto: string
  modePaste: string
  /** The switch's accessible name. */
  modeLabel: string
  /** The orange button in Photo mode (the chalkboard section's phone button says the same: chalkboard-copy.ts uploadButton). */
  choose: string
  /** Under it, on laptops: "or drag it here · Image or PDF" (phones show only the live "Image or PDF"). */
  dragHere: string
  /** Paste mode's text box. */
  pastePlaceholder: string
  /** The privacy link at the bottom (demo-v3-1, 14 December 2026: the email note before it is gone with the email field). */
  privacy: string
}

/** The words from a `landingNew` translator (the server's translatorFor or the client's useT). */
export function uploadPopupCopyOf(t: LandingNewT): UploadPopupCopy {
  return {
    lead: t('upload.lead'),
    modePhoto: t('upload.modePhoto'),
    modePaste: t('upload.modePaste'),
    modeLabel: t('upload.modeLabel'),
    choose: t('choosePhoto'),
    dragHere: t('upload.dragHere'),
    pastePlaceholder: t('upload.pastePlaceholder'),
    privacy: t('upload.privacy'),
  }
}
export const uploadPopupCopyFor = (locale: string): UploadPopupCopy => uploadPopupCopyOf(landingNewT(locale))

export const UPLOAD_POPUP_COPY: UploadPopupCopy = uploadPopupCopyFor('en-GB')
