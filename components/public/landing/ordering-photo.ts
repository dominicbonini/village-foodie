// components/public/landing/ordering-photo.ts — landing-ordering-1 (9 December 2026, docs/landing-ordering-1-report.md)
// THE ORDERING SECTION'S PHOTO AND ITS CREDIT (Unsplash License; credits are not shown on the page, as hero-photo-credits.ts).
// landing-page-9 (Dominic, 9 Dec 2026): Kyle Nieber's photo of customers queuing at the pale green "Sammich" bus in Richmond, VA (the
// photo the landing-ordering-1 brief described). Fetched from images.unsplash.com at 1600px wide (1600 × 2240, portrait) and cropped to
// the section's 4 : 3.3 box — 1600 × 1320 from y 572: the sign, the serving window ("ORDER HERE!") and the six people, shoes included.
// It replaces Ari Gardinier's yellow "Sambal" truck (p3TGpk3rblg; file removed). next/image serves it resized and in a modern format.
// Pure data, no imports: safe for a public page (35.ap-1).

export interface OrderingPhoto {
  /** Under /public. */
  src: string
  width: number
  height: number
  photographer: string
  photoPage: string
  licence: string
}

export const ORDERING_PHOTO: OrderingPhoto | null = {
  src: '/landing/ordering/ordering-sammich-queue.jpg',
  width: 1600,
  height: 1320,
  photographer: 'Kyle Nieber (unsplash.com/@kylenieber)',
  photoPage: 'https://unsplash.com/photos/a-group-of-people-standing-outside-of-a-food-truck-RUVbop_s848',
  licence: 'Unsplash License — "Free to use under the Unsplash License" (checked on the photo page, 9 Dec 2026; not Unsplash+; Richmond, VA, published 8 May 2023)',
}
