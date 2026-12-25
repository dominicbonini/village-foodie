// lib/loyalty/icons.ts — loyalty-2 (25 December 2026): the stamp card's own small icon set. Original, simple black shapes on a 24×24
// grid (filled paths, even-odd where a hole is wanted), so each reads at stamp size (~20 px) and can be drawn either as a black mark on
// a white circle (an earned stamp) or as a faint white mark (a stamp to go) — the shapes are used as masks, never coloured in.
// Shared by the browser (Manage › Settings › Loyalty, the order confirmation) and the server (the Wallet strip image).

export const STAMP_ICONS = ['pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake', 'star', 'heart', 'flame'] as const
export type StampIcon = (typeof STAMP_ICONS)[number]
export const isStampIcon = (v: unknown): v is StampIcon => typeof v === 'string' && (STAMP_ICONS as readonly string[]).includes(v)

/** Each icon: one or more filled paths (fill-rule evenodd), 24×24. */
export const ICON_PATHS: Record<StampIcon, string[]> = {
  // a slice: crust band along the top, a point at the bottom, three round toppings cut out
  pizza: ['M3 5.2C8.6 2.3 15.4 2.3 21 5.2L12 22Z M8.6 8.4a1.5 1.5 0 1 0 0.01 0Z M14.6 9.2a1.4 1.4 0 1 0 0.01 0Z M11.6 13.6a1.3 1.3 0 1 0 0.01 0Z',
    'M2.2 3.6C8.3 0.4 15.7 0.4 21.8 3.6L21.2 4.9C15.4 1.9 8.6 1.9 2.8 4.9Z'],
  // bun top, filling, bun base
  burger: ['M3 10.5C3 6.4 7 3.5 12 3.5S21 6.4 21 10.5Z', 'M2.5 12.2H21.5V14.2H2.5Z', 'M3.2 15.9H20.8V17.4C20.8 19.1 19.4 20.5 17.7 20.5H6.3C4.6 20.5 3.2 19.1 3.2 17.4Z'],
  // a cup with a handle (hole) and a saucer
  coffee: ['M4 7H17V13C17 16.3 14.3 19 11 19H10C6.7 19 4 16.3 4 13Z M17 8.5H18.5C20.4 8.5 21.5 9.8 21.5 11.4S20.4 14.3 18.5 14.3H16.8V12.5H18.5C19.2 12.5 19.7 12 19.7 11.4S19.2 10.3 18.5 10.3H17Z',
    'M2.5 20.2H19.5V21.7H2.5Z'],
  // a folded shell seen side-on: a thick crescent (round underneath, open at the top) holding a wavy filling
  taco: ['M1.5 10.5A10.5 10.5 0 0 0 22.5 10.5H19.6A7.6 7.6 0 0 1 4.4 10.5Z',
    'M4.4 10.5C4.6 7.8 7.2 7.6 7.9 9.2C8.5 6.9 11.4 6.8 12 8.8C12.6 6.8 15.5 6.9 16.1 9.2C16.8 7.6 19.4 7.8 19.6 10.5C19.6 12.6 18.6 13.4 17.8 13.4H6.2C5.4 13.4 4.4 12.6 4.4 10.5Z'],
  // two scoops on a cone
  icecream: ['M7.4 11.5H16.6L12 22.5Z', 'M12 2.5A4.2 4.2 0 0 1 16.2 6.7A3.3 3.3 0 0 1 17.6 10.2H6.4A3.3 3.3 0 0 1 7.8 6.7A4.2 4.2 0 0 1 12 2.5Z'],
  // a bowl with chopsticks and noodle lines rising
  noodles: ['M2.5 11.5H21.5C21.5 16.7 17.3 20.5 12 20.5S2.5 16.7 2.5 11.5Z',
    'M14.2 2.2L15.6 2.8L12.4 10.5H10.8Z', 'M18.6 3.2L19.8 4.2L15 10.5H13.2Z', 'M6.2 5H7.6V10.5H6.2Z', 'M9 4H10.4V10.5H9Z'],
  // a two-layer cake with a candle
  cake: ['M3.5 13H20.5V21H3.5Z', 'M5 9H19V12H5Z', 'M11.2 4.6H12.8V8H11.2Z', 'M12 0.8C13 2 13.4 2.8 13.4 3.4A1.4 1.4 0 0 1 10.6 3.4C10.6 2.8 11 2 12 0.8Z'],
  // five-pointed star
  star: ['M12 1.8L14.9 8.3L21.9 8.9L16.6 13.5L18.2 20.4L12 16.7L5.8 20.4L7.4 13.5L2.1 8.9L9.1 8.3Z'],
  // heart
  heart: ['M12 21C5.5 16.2 2 12.6 2 8.6C2 5.5 4.4 3.2 7.3 3.2C9.2 3.2 10.9 4.2 12 5.8C13.1 4.2 14.8 3.2 16.7 3.2C19.6 3.2 22 5.5 22 8.6C22 12.6 18.5 16.2 12 21Z'],
  // a flame with an inner tongue cut out
  flame: ['M12 1.5C13 5.2 18.5 8.2 18.5 14.3C18.5 18.4 15.6 21.5 12 21.5S5.5 18.4 5.5 14.3C5.5 11.2 7.1 9.3 8.4 7.8C8.6 9.8 9.4 11 10.4 11.5C10 8 10.9 4.4 12 1.5Z M12 12.2C12.6 14 14.6 15.1 14.6 17.2C14.6 18.8 13.4 19.9 12 19.9S9.4 18.8 9.4 17.2C9.4 15.4 11.4 14.2 12 12.2Z'],
}

/** A standalone SVG for an icon, black on transparent (used as a CSS mask in the browser, and rasterised for Wallet). */
export function iconSvg(icon: StampIcon, size = 24, colour = '#000'): string {
  const paths = ICON_PATHS[icon].map(d => `<path fill-rule="evenodd" d="${d}"/>`).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${colour}">${paths}</svg>`
}

/** A data: URL for the icon (for a CSS mask-image). */
export const iconDataUrl = (icon: StampIcon): string => `data:image/svg+xml;utf8,${encodeURIComponent(iconSvg(icon))}`

/** The icon a truck's cuisine suggests, else the star. Plain keyword match on the truck's own cuisine words (any language: the
 *  common English terms plus a few loan-words cover most trucks; anything else is a star). */
export function iconForCuisine(cuisine: string | null | undefined): StampIcon {
  const c = String(cuisine ?? '').toLowerCase()
  if (!c) return 'star'
  const rules: [RegExp, StampIcon][] = [
    [/pizz/, 'pizza'],
    [/burger|smash|grill|bbq|barbecue|hot ?dog/, 'burger'],
    [/coffee|caf[eé]|espresso|kaffee|koffie|tea\b|chai/, 'coffee'],
    [/taco|mexic|burrito|tex|latin/, 'taco'],
    [/ice ?cream|gelat|helad|glace|frozen|dessert ?bar/, 'icecream'],
    [/noodle|ramen|pho|asian|thai|chinese|japan|wok|vietnam|korean|udon/, 'noodles'],
    [/cake|bak|pastr|donut|doughnut|crepe|crêpe|waffle|sweet|dessert|brownie|cookie/, 'cake'],
    [/vegan|vegetar|plant|health|salad/, 'heart'],
    [/spic|curry|indian|jerk|carib|hot\b|chilli|chili/, 'flame'],
  ]
  for (const [re, icon] of rules) if (re.test(c)) return icon
  return 'star'
}
