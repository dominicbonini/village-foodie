// components/public/landing/hero-photo-credits.ts — landing-hero-1 (8 December 2026, docs/landing-hero-1-report.md)
// WHERE THE HERO'S FOOD PHOTOS CAME FROM. Nothing here is shown on the page (the Unsplash License does not require credit); it is the
// record of the source of every image in /public/landing/hero/, so a later swap or a licence question can be answered.
// Source: ~/Downloads/hero-photos/credits.json (hero-photos-2, 8 Dec 2026); the processed thumbnails / detail photo were cut from these
// in ~/Downloads/hero-photos/processed/. All six: free under the Unsplash License, read on each photo's own page (never Unsplash+).
// Pure data, no imports.

export interface HeroPhotoCredit {
  /** The files in /public/landing/hero/ made from it. */
  files: readonly string[]
  /** The source file in ~/Downloads/hero-photos/. */
  source: string
  photographer: string
  photoPage: string
  licence: 'Unsplash License'
}

export const HERO_PHOTO_CREDITS: readonly HeroPhotoCredit[] = [
  { files: ['thumb-margherita.jpg', 'detail-margherita.jpg'], source: 'margherita-1.jpg', photographer: 'Inna Gurina', photoPage: 'https://unsplash.com/photos/pizza-with-green-leaf-vegetable-JspLKUauwSI', licence: 'Unsplash License' },
  { files: ['thumb-pepperoni.jpg'], source: 'pepperoni-2.jpg', photographer: 'David Foodphototasty', photoPage: 'https://unsplash.com/photos/a-pepperoni-pizza-sitting-on-top-of-a-wooden-cutting-board-xIqVfW8XUt4', licence: 'Unsplash License' },
  { files: ['thumb-special.jpg'], source: 'special-1.jpg', photographer: 'David Foodphototasty', photoPage: 'https://unsplash.com/photos/a-pizza-with-mushrooms-and-ham-on-a-wooden-board-Ew_9G3UfsA0', licence: 'Unsplash License' },
  { files: ['thumb-four-cheese.jpg'], source: 'four-cheese-1.jpg', photographer: 'Artem Mihailov', photoPage: 'https://unsplash.com/photos/a-pizza-sitting-on-top-of-a-wooden-cutting-board-7wM-Ad3p56E', licence: 'Unsplash License' },
  { files: ['thumb-veggie.jpg'], source: 'veggie-2.jpg', photographer: 'Zayed Ahmed Zadu', photoPage: 'https://unsplash.com/photos/pizza-with-cheese-and-olives-y71WqJKAbpo', licence: 'Unsplash License' },
  { files: ['thumb-garlic-bread.jpg'], source: 'garlic-bread-2.jpg', photographer: 'Rodrigo Rodrigues | WOLF Λ R T', photoPage: 'https://unsplash.com/photos/cheese-bread-is-served-on-a-wooden-board-dbPbeW6gzmA', licence: 'Unsplash License' },
]
