// components/public/landing/dev-pseudo.ts — landing-page-2 (9 December 2026, docs/landing-page-2-report.md)
// 🔴 DEV ONLY — the /dev previews' ?pseudo=1 for the new landing sections, shared by /dev/hero-section and /dev/landing-preview. Never
// imported by a public page. Built on pseudo-locale.ts (every string ~35% longer, numbers and times unchanged).
import { pseudoCopy } from './pseudo-locale'
import type { HeroCopy } from './hero-copy'

/** HERO_COPY pseudo-localised — its words only: the image names, the row statuses (keys, not words) and the times (formatted by
 *  formatSlot, never translated) stay as they are. (Moved here from app/(app)/dev/hero-section/page.tsx.) */
export function pseudoHero(copy: HeroCopy): HeroCopy {
  const p = pseudoCopy(copy)
  const row = (r: HeroCopy['tablet']['newRow'], c: HeroCopy['tablet']['newRow']) => ({ ...r, time: c.time, status: c.status })
  return {
    ...p,
    tablet: { ...p.tablet, rows: p.tablet.rows.map((r, i) => row(r, copy.tablet.rows[i])), newRow: row(p.tablet.newRow, copy.tablet.newRow) },
    phone: {
      ...p.phone,
      hours: copy.phone.hours,
      sections: p.phone.sections.map((sec, i) => ({ ...sec, items: sec.items.map((it, j) => ({ ...it, image: copy.phone.sections[i].items[j].image })) })),
      dish: { ...p.phone.dish, slots: copy.phone.dish.slots },
    },
  }
}
