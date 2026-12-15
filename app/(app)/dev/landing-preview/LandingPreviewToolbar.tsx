'use client'

// app/(app)/dev/landing-preview/LandingPreviewToolbar.tsx — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// DEV ONLY — the preview's floating toolbar (bottom right, collapsible). Never on a public page: only /dev/landing-preview renders it.
// Per section: current / new (where it has both) / hidden, and move up / down; "All current", "All new", Reset; the country (and so the
// language) picker. Every change is a new URL (./state.ts) — so any version can be bookmarked or shared. Section changes are a client
// navigation (the server renders the new composition); a country change and Reset are a full load, so the page starts exactly as a
// visitor's would (its <html lang>, its islands).
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { previewHref, defaultState, type SectionMeta, type SectionState, type PreviewVariant } from './state'

const box: React.CSSProperties = { position: 'fixed', right: 16, bottom: 16, zIndex: 2147483000, fontFamily: 'system-ui, -apple-system, sans-serif', fontSize: 13, color: '#0F2440', direction: 'ltr', textAlign: 'left' }
const panel: React.CSSProperties = { width: 330, maxHeight: '70vh', overflowY: 'auto', background: '#FFFFFF', border: '1px solid #CBD5E1', borderRadius: 12, boxShadow: '0 12px 32px rgba(15,36,64,.25)', padding: 12 }
const btn: React.CSSProperties = { font: 'inherit', fontSize: 12, padding: '4px 8px', border: '1px solid #CBD5E1', borderRadius: 6, background: '#FFFFFF', color: '#0F2440', cursor: 'pointer' }
/** A FULL load on purpose (country change, Reset): the page then starts exactly as a visitor's would — its <html lang>, its islands. */
const fullLoad = (href: string) => { window.location.href = href }
const on: React.CSSProperties = { ...btn, background: '#0F2440', borderColor: '#0F2440', color: '#FFFFFF' }

export function LandingPreviewToolbar({ meta, state, country, countries }: {
  meta: SectionMeta[]
  state: SectionState[]
  country: string
  countries: { segment: string; label: string }[]
}) {
  const router = useRouter()
  const [open, setOpen] = useState(true)
  const byId = new Map(meta.map(m => [m.id, m]))
  const go = (next: SectionState[]) => router.push(previewHref(country, next, meta), { scroll: false })
  const setVariant = (id: string, variant: PreviewVariant) => go(state.map(x => (x.id === id ? { ...x, variant } : x)))
  const move = (i: number, d: -1 | 1) => { const next = [...state]; const j = i + d; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j], next[i]]; go(next) }
  const all = (pick: 'current' | 'new') => go(state.map(x => {
    const m = byId.get(x.id)!
    return { ...x, variant: pick === 'current' ? (m.hasCurrent ? 'current' : 'hidden') : (m.hasNew ? 'new' : m.hasCurrent ? 'current' : 'hidden') }
  }))

  return (
    <div style={box} data-dev-toolbar="">
      {!open ? (
        <button type="button" style={{ ...on, padding: '8px 12px', borderRadius: 999 }} onClick={() => setOpen(true)} data-dev-toolbar-open="">Landing preview ▴</button>
      ) : (
        <div style={panel}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
            <strong>Landing preview (dev only)</strong>
            <button type="button" style={btn} onClick={() => setOpen(false)} aria-label="Collapse the toolbar">▾</button>
          </div>
          <label style={{ display: 'block', marginBottom: 8 }}>
            Country / language{' '}
            <select value={country} style={{ ...btn, maxWidth: 200 }} data-dev-country=""
              onChange={e => fullLoad(previewHref(e.target.value, state, meta))}>
              {countries.map(c => <option key={c.segment} value={c.segment}>{c.label}</option>)}
            </select>
          </label>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <button type="button" style={btn} onClick={() => all('current')} data-dev-all="current">All current</button>
            <button type="button" style={btn} onClick={() => all('new')} data-dev-all="new">All new</button>
            <button type="button" style={btn} onClick={() => fullLoad('/dev/landing-preview')} data-dev-reset="">Reset</button>
          </div>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {state.map((x, i) => {
              const m = byId.get(x.id)!
              const choices: PreviewVariant[] = [...(m.hasCurrent ? ['current' as const] : []), ...(m.hasNew ? ['new' as const] : []), 'hidden']
              return (
                <li key={x.id} data-dev-section={x.id} style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 4, alignItems: 'center', padding: 6, border: '1px solid #E2E8F0', borderRadius: 8, opacity: x.variant === 'hidden' ? 0.6 : 1 }}>
                  <span>{i + 1}. {m.label}</span>
                  <span style={{ display: 'flex', gap: 2 }}>
                    <button type="button" style={btn} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${m.label} up`} data-dev-move="up">↑</button>
                    <button type="button" style={btn} disabled={i === state.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${m.label} down`} data-dev-move="down">↓</button>
                  </span>
                  <span style={{ gridColumn: '1 / -1', display: 'flex', gap: 4 }}>
                    {choices.map(v => (
                      <button key={v} type="button" style={x.variant === v ? on : btn} onClick={() => setVariant(x.id, v)} aria-pressed={x.variant === v} data-dev-variant={v}>{v === 'new' && m.newLabel ? m.newLabel : v}</button>
                    ))}
                  </span>
                </li>
              )
            })}
          </ol>
          <p style={{ margin: '8px 0 0', color: '#64748B', fontSize: 11 }}>The whole state is in the address — bookmark or share it. Default: {defaultState(meta).filter(d => d.variant === 'new').map(d => byId.get(d.id)!.label).join(', ')} new.</p>
        </div>
      )}
    </div>
  )
}
