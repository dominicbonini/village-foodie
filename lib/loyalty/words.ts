// lib/loyalty/words.ts — loyalty-2 (25 December 2026): which sentence the stamp card uses for "{left} more for …" — pure, shared by
// the Settings preview and the customer's confirmation so both say the same. The dish (or amount) is put into a grammatical sentence
// only when the reward's words still name it; otherwise "{left} more · Reward: {reward}" (the brief's fallback).
export type ProgressKind = 'free' | 'money' | 'other'

export function progressKind(r: { type: 'free_item' | 'amount_off' | null; label: string; dish: string | null; amountText: string | null }): ProgressKind {
  const label = r.label.toLocaleLowerCase()
  if (r.type === 'free_item' && r.dish && label.includes(r.dish.toLocaleLowerCase())) return 'free'
  if (r.type === 'amount_off' && r.amountText && label.includes(r.amountText.toLocaleLowerCase())) return 'money'
  return 'other'
}
