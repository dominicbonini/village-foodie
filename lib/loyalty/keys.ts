// lib/loyalty/keys.ts — loyalty-3 (26 December 2026, docs/loyalty-3-report.md): A CARD'S KEYS. The email and the phone number are each
// hashed with the truck id by the same keyed method (lib/reviews/model.ts emailHash: sha256 of "<truck id>\n<value>"), the email
// normalised, the number in international format (E.164 — it starts with "+", so it can never collide with an email). Neither the address
// nor the number is ever stored for loyalty: only these hashes, in loyalty_card_keys.
import { emailHash } from '@/lib/reviews/model'
import { contactOf, type LoyaltyContact } from './contact'

export interface CardKeys { emailKey: string | null; phoneKey: string | null }
export const keysOfContact = (truckId: string, c: LoyaltyContact): CardKeys =>
  ({ emailKey: c.email ? emailHash(truckId, c.email) : null, phoneKey: c.phone ? emailHash(truckId, c.phone) : null })
export const keysOf = (truckId: string, email: unknown, phone: unknown, country: string | null | undefined): CardKeys =>
  keysOfContact(truckId, contactOf(email, phone, country))
export const hasKey = (k: CardKeys): boolean => !!(k.emailKey || k.phoneKey)
