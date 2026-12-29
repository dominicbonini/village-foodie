// lib/loyalty/picture-server.ts — stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md): a stamp's emoji picture on the
// SERVER (the Wallet strip and icon): the same bundled Noto Color Emoji SVG the pages show (public/loyalty-emoji/<key>.svg), read from
// disk. next.config.ts' outputFileTracingIncludes puts the folder in the Wallet routes' bundles (the path is chosen at request time).
import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pictureKey } from './stamp-emoji'

const cache = new Map<string, Buffer>()
/** The picture's SVG bytes for an emoji (the star's when the emoji isn't in the set). */
export async function pictureSvg(emoji: string | null | undefined): Promise<Buffer> {
  const key = pictureKey(emoji)
  const hit = cache.get(key)
  if (hit) return hit
  const buf = await readFile(path.join(process.cwd(), 'public', 'loyalty-emoji', `${key}.svg`))
  cache.set(key, buf)
  return buf
}
