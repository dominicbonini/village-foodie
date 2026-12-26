// lib/loyalty/rows.ts — loyalty-3 (26 December 2026, the loyalty-2 review): HOW A CARD'S STAMP CIRCLES ARE ARRANGED — the same on the
// Settings preview, the order confirmation and the Wallet strip image. Rows of up to 4 (two rows of 4 for 8), or up to 5 when the target
// is 10, 15 or 20; the stamps are spread evenly over the rows, the longer rows first (6 → 3 + 3, 7 → 4 + 3, 9 → 3 + 3 + 3, 10 → 5 + 5).
// Client-safe.
export function stampRowSizes(target: number): number[] {
  const n = Math.max(1, Math.min(20, Math.round(target)))
  const max = n === 10 || n === 15 || n === 20 ? 5 : 4
  const rows = Math.ceil(n / max)
  const base = Math.floor(n / rows), extra = n % rows
  return Array.from({ length: rows }, (_, i) => base + (i < extra ? 1 : 0))
}
