// lib/mask-email.ts — mondo-payments-1 (29 December 2026): an email address shortened so a person can recognise their own
// account without the screen spelling it out: the first three characters and the last one of the part before the @, dots
// between, then the whole domain. "pizzapastamondoontour1@gmail.com" → "piz•••1@gmail.com".
// ⚠️ SHORT NAMES KEEP LESS. Five characters or fewer before the @ show only the first one ("sam@x.com" → "s•••@x.com"),
// so a short address is never shown nearly whole. Anything that is not an address comes back as null and the caller
// uses its own wording without one.
export function maskEmail(email: string | null | undefined): string | null {
  if (typeof email !== 'string') return null
  const trimmed = email.trim()
  const at = trimmed.lastIndexOf('@')
  if (at < 1 || at === trimmed.length - 1) return null
  const local = trimmed.slice(0, at)
  const domain = trimmed.slice(at + 1)
  const shown = local.length > 5 ? `${local.slice(0, 3)}•••${local.slice(-1)}` : `${local.slice(0, 1)}•••`
  return `${shown}@${domain}`
}
