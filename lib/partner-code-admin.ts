// lib/partner-code-admin.ts — partner-code-admin-1 (15 December 2026, docs/partner-code-admin-1-report.md): the pure rules behind
// Admin › Trucks › Edit › "Partner code". No database, no React (the Admin component, the route and scripts/partner-code-admin-1.cjs
// all use these).
//
// 🔴 ATTRIBUTION ONLY. An admin attach links the truck to the partner for commission (trucks.referred_partner_code_id, which
// lib/partner-commission.ts reads). It applies NO deal (no extra months, no promotional price), records NO redemption, and so never
// counts toward the code's max uses — a code's uses are its signup redemptions (partner_code_redemptions), exactly as before.
// An expired, used-up or switched-off code can still be attached (it is a correction); Admin shows which it is.

/** A code as Admin's picker lists it (raw deal fields: the page words them with lib/partner-codes dealTextEn and its plan names). */
export interface AdminCodeOption {
  id: string
  code: string
  partnerId: string
  partnerName: string
  dealType: 'extra_trial_months' | 'percent_off' | 'fixed_price'
  dealValue: number
  dealMonths: number | null
  dealPlanKey: string | null
  dealCurrency: string | null
  validUntil: string | null
  maxUses: number | null
  /** Signup redemptions so far — what max uses counts. Admin attaches are not uses. */
  uses: number
  active: boolean
}

export type CodeFlag = 'expired' | 'used_up' | 'off'

/** What Admin warns about on a code (empty = usable at signup today). `today` is YYYY-MM-DD (UTC, as lib/partner-codes-server.checkCode). */
export function adminCodeFlags(c: Pick<AdminCodeOption, 'active' | 'validUntil' | 'maxUses' | 'uses'>, today: string): CodeFlag[] {
  const out: CodeFlag[] = []
  if (c.validUntil && c.validUntil.slice(0, 10) < today) out.push('expired')
  if (c.maxUses !== null && c.uses >= c.maxUses) out.push('used_up')
  if (!c.active) out.push('off')
  return out
}

export const FLAG_LABEL: Record<CodeFlag, string> = { expired: 'Expired', used_up: 'Used up', off: 'Switched off' }

/** Does the picker's search match this code? By code or partner name, any case, spaces ignored in the code. */
export function codeMatches(c: Pick<AdminCodeOption, 'code' | 'partnerName'>, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return c.code.toLowerCase().includes(q.replace(/\s+/g, '')) || c.partnerName.toLowerCase().includes(q)
}

/** How the truck's current code got there. */
export interface AttachedInfo { at: string | null; how: 'signup' | 'admin' | 'unknown'; by: string | null }

/** One change, as the log keeps it. */
export interface PartnerCodeChange {
  at: string
  by: string | null
  oldCode: string | null
  newCode: string | null
  oldPartner: string | null
  newPartner: string | null
  note: string | null
}

export interface TruckPartnerCodeView {
  truckId: string
  current: (AdminCodeOption & { attached: AttachedInfo }) | null
  lastChange: PartnerCodeChange | null
  options: AdminCodeOption[]
  today: string
}

/** The last change in one line: "15 Dec 2026, 14:02 · dominic@… · NCASS26 (NCASS) → none". `when` formats the instant. */
export function changeLine(ch: PartnerCodeChange, when: (iso: string) => string): string {
  const side = (code: string | null, partner: string | null) => (code ? `${code}${partner ? ` (${partner})` : ''}` : 'none')
  return `${when(ch.at)}${ch.by ? ` · ${ch.by}` : ''} · ${side(ch.oldCode, ch.oldPartner)} → ${side(ch.newCode, ch.newPartner)}`
}
