// lib/loyalty/stamp-emoji.ts — stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md): WHAT A STAMP SHOWS. Shared by the
// browser (Settings › Loyalty, the order confirmation, the Loyalty panel) and the server (the Wallet strip image).
//   • Five choices: Your logo · Your emoji · Star · Heart · Flame ('logo' | 'emoji' | 'star' | 'heart' | 'flame').
//   • Old saved food-icon values (loyalty-2's pizza / burger / coffee / taco / icecream / noodles / cake) are read as 'emoji'; only the
//     five new values are ever saved (migration 20261197 allows 'emoji'; the old values stay allowed so nothing that reads them breaks).
//   • "Your emoji" = the emoji the truck's menu already uses: trucks.truck_emoji, then its cuisine's emoji (lib/cuisines.ts), then the
//     menu's default 🍕 (app/(app)/manage/[token]/page.tsx `truck?.truck_emoji || '🍕'`).
//   • The pictures are ONE colour emoji set bundled in the app — Noto Color Emoji SVGs in public/loyalty-emoji/<key>.svg
//     (scripts/fetch-stamp-emoji.cjs) — so a stamp looks the same on every phone and in Wallet. An emoji not in the set shows the star.
import { STAMP_EMOJI_KEYS } from './stamp-emoji-set'
import { CUISINE_EMOJI } from '@/lib/cuisines'

export const STAMP_STYLES = ['logo', 'emoji', 'star', 'heart', 'flame'] as const
export type StampStyle = (typeof STAMP_STYLES)[number]
/** loyalty-2's food icons: still allowed in the column, read as 'emoji'. */
export const OLD_FOOD_STYLES = ['pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake'] as const
export const isStampStyle = (v: unknown): v is StampStyle => typeof v === 'string' && (STAMP_STYLES as readonly string[]).includes(v)
/** A saved value as one of the five (old food icons → 'emoji'; anything else → null = automatic). */
export function stampStyleOf(v: unknown): StampStyle | null {
  if (isStampStyle(v)) return v
  if (typeof v === 'string' && (OLD_FOOD_STYLES as readonly string[]).includes(v)) return 'emoji'
  return null
}

export const PICTURE_EMOJI = { star: '⭐', heart: '❤️', flame: '🔥' } as const
export const MENU_DEFAULT_EMOJI = '🍕'

/** Noto's file key: the code points in lower-case hex joined by "_", U+FE0F dropped ("❤️" → "2764", "👨‍🍳" → "1f468_200d_1f373"). */
export const emojiKey = (e: string): string => [...e].map(c => c.codePointAt(0) as number).filter(cp => cp !== 0xfe0f).map(cp => cp.toString(16)).join('_')
const BUNDLED = new Set(STAMP_EMOJI_KEYS)
export const emojiBundled = (e: string | null | undefined): boolean => !!e && BUNDLED.has(emojiKey(e))
/** The bundled picture's key for an emoji, or the star's when it isn't in the set. */
export const pictureKey = (e: string | null | undefined): string => (e && BUNDLED.has(emojiKey(e)) ? emojiKey(e) : emojiKey(PICTURE_EMOJI.star))
/** The picture's URL (public/loyalty-emoji). */
export const pictureUrl = (e: string | null | undefined): string => `/loyalty-emoji/${pictureKey(e)}.svg`

/** The truck's menu emoji: truck_emoji, then the first of its cuisines (comma-joined trucks.cuisine_type) that has one, then 🍕. */
export function truckEmojiOf(truck: { truck_emoji?: string | null; cuisine_type?: string | null }): string {
  const own = String(truck.truck_emoji ?? '').trim()
  if (own) return own
  for (const c of String(truck.cuisine_type ?? '').split(',').map(x => x.trim()).filter(Boolean)) {
    if (c !== 'Other' && CUISINE_EMOJI[c]) return CUISINE_EMOJI[c]
  }
  return MENU_DEFAULT_EMOJI
}

/** What the stamps show for a style: the logo (only when the truck has a usable one), else an emoji picture.
 *  Automatic (null) = the logo when there is one, otherwise the truck's emoji. */
export function resolveStampStyle(style: StampStyle | null, hasLogo: boolean, truckEmoji: string): { kind: 'logo' } | { kind: 'emoji'; emoji: string } {
  if ((style === 'logo' || style === null) && hasLogo) return { kind: 'logo' }
  if (style === 'star' || style === 'heart' || style === 'flame') return { kind: 'emoji', emoji: PICTURE_EMOJI[style] }
  return { kind: 'emoji', emoji: truckEmoji }
}

/** The style shown as chosen in Settings (null = automatic → logo when there is one, else emoji). */
export const chosenStyle = (style: StampStyle | null, hasLogo: boolean): StampStyle =>
  style === 'logo' && !hasLogo ? 'emoji' : style ?? (hasLogo ? 'logo' : 'emoji')
