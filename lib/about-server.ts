// lib/about-server.ts — whether the founder's photo is in this deployment (about-page, 22 October 2026; lib/about.ts says why
// the photo is optional). SERVER-ONLY: it reads the filesystem, at request time (the about and landing pages are dynamic).
import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import { HATCHGRAB_ORIGIN } from '@/lib/marketing-country'
import { ABOUT_PHOTO_PATH } from '@/lib/about'

/** True when public/about/dominic.jpg is in the deployment.
 *  vercel-usage-1 (30 December 2026, docs/vercel-usage-1-report.md): the path is spelled out in LITERALS. Built from the imported
 *  ABOUT_PHOTO_PATH, the build's file tracer could not tell which file it was and copied public/photos, public/logos and
 *  public/screenshots (~52 MB) into every function that imports this (the landing, country, FAQ, about and demo functions — 12 of
 *  them). The same file is checked: lib/about.ts ABOUT_PHOTO_PATH is '/about/dominic.jpg' (scripts/vercel-usage-1.cjs checks they agree). */
export function aboutPhotoExists(): boolean {
  try { return fs.statSync(path.join(process.cwd(), 'public', 'about', 'dominic.jpg')).isFile() } catch { return false }
}

/** The photo's absolute URL for the JSON-LD (founder.image), or null when there is no photo. */
export function aboutPhotoUrl(): string | null {
  return aboutPhotoExists() ? `${HATCHGRAB_ORIGIN}${ABOUT_PHOTO_PATH}` : null
}
