'use client'

// components/public/landing/FeaturesCompactRows.tsx — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// /features' compact plan table below 760px (FeaturesPlanTable.tsx builds the data on the server; this island only opens and closes rows).
// A sticky plan header ("per month" + one 58px column per plan (Dominic, 1B) with its price, a navy rule under it — pinned under the site header by
// --nav-h, and its measured height published as --fc-head-h for the sticky section labels: the shared StickyTableHead, read-only), then
// per section its label and one row per feature: a real <button> with aria-expanded / aria-controls (Enter / Space by the browser) holding
// the + (site-look-2: lucide Plus, 16px in a 24 × 24 box; − when open), the name and the plan cells. Tapping it shows the description in a cream panel under the row; tapping again hides it; any number
// may be open. Money rows ("What you pay") have no description, so they are plain rows. Nothing moves on load (CLS 0): every row starts closed.
import { Fragment, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { StickyTableHead } from '@/components/StickyTableHead'
import s from './features-table.module.css'

export interface CompactPlan { key: string; name: string; price: string }
export interface CompactRow { id: string; name: ReactNode; detail?: string; cells: ReactNode[] }
export interface CompactGroup { key: string; label: string; rows: CompactRow[] }

export function FeaturesCompactRows({ plans, groups, perMonth, hint, className }: {
  plans: CompactPlan[]
  groups: CompactGroup[]
  perMonth: string
  hint: string
  className?: string
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set())
  const flip = (id: string) => setOpen(prev => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })
  const cols = { gridTemplateColumns: `minmax(0, 1fr) repeat(${plans.length}, var(--fc-col))` }
  return (
    <div className={`${s.compact} ${className ?? ''}`} data-features-compact="">
      <StickyTableHead head="[data-compact-head]" heightVar="--fc-head-h" />
      <div className={s.head} style={cols} data-compact-head="" aria-hidden="true">
        <span className={s.perMonth}>{perMonth}</span>
        {plans.map(p => (
          <span key={p.key} className={s.plan}>
            <span className={s.planName}>{p.name}</span>
            <span className={s.planPrice}>{p.price}</span>
          </span>
        ))}
      </div>
      {groups.map(g => (
        <div key={g.key} className={s.group} data-compact-group={g.key}>
          <h2 className={s.groupLabel}>{g.label}</h2>
          {g.rows.map(r => {
            const label = (
              <span className={s.label}>
                {/* site-look-2 (Dominic, 9 Dec 2026): a 16px grey + in a 24 × 24 box at the row's start (was a 11px ▾; a chevron was tried and
                    dropped — "try a + sign instead"); it becomes − when the row is open, as the FAQ's questions do. Money rows have no description:
                    the box stays, empty, so every name starts at the same place. */}
                <span className={s.chev} aria-hidden="true">{r.detail ? <Plus size={16} strokeWidth={2.25} /> : null}</span>
                <span className={s.name}>{r.name}</span>
              </span>
            )
            const cells = r.cells.map((c, i) => <span key={plans[i].key} className={s.cell}>{c}</span>)
            if (!r.detail) return <div key={r.id} className={`${s.row} ${s.plain}`} style={cols} data-compact-row={r.id}>{label}{cells}</div>
            const isOpen = open.has(r.id)
            return (
              <Fragment key={r.id}>
                <button type="button" className={s.row} style={cols} data-compact-row={r.id} aria-expanded={isOpen} aria-controls={`fc-${r.id}`} onClick={() => flip(r.id)}>
                  {label}{cells}
                </button>
                <div id={`fc-${r.id}`} className={s.panel} hidden={!isOpen} data-compact-detail={r.id}>{r.detail}</div>
              </Fragment>
            )
          })}
        </div>
      ))}
      {/* dir="auto": the English hint reads left to right on a right-to-left page (its full stop at its end) */}
      <p className={s.hint} dir="auto">{hint}</p>
    </div>
  )
}
