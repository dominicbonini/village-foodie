// app/(app)/dev/landing-preview/state.ts — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// DEV ONLY. The preview's state, which lives entirely in the URL:
//   ?country=<segment>   the country address's segment (uk, us, fr, ae …); default uk. The page's language is that country's.
//   ?s=<id>:<variant>,…  the sections in order, each current | new | hidden. Sections the list leaves out follow in their default order
//                        with their default variant; an unknown id, a repeat or a variant the section does not have is ignored. A state
//                        equal to the default is written as no ?s at all.
// Pure: shared by the server page (which renders it) and the client toolbar (which edits it). It takes the sections' metadata as data, so
// the toolbar never imports the section components.

export type PreviewVariant = 'current' | 'new' | 'hidden'
// landing-hero-1: `defaultVariant` (an entry whose new variant is opt-in — the new header + hero) and `newLabel` (the toolbar's name for it).
export interface SectionMeta { id: string; label: string; hasCurrent: boolean; hasNew: boolean; defaultVariant?: PreviewVariant; newLabel?: string }
export interface SectionState { id: string; variant: PreviewVariant }

export const defaultOf = (m: SectionMeta): PreviewVariant => m.defaultVariant ?? (m.hasNew ? 'new' : 'current')
const allowed = (m: SectionMeta, v: string): v is PreviewVariant => v === 'hidden' || (v === 'current' && m.hasCurrent) || (v === 'new' && m.hasNew)

export function parseState(raw: string | undefined, meta: readonly SectionMeta[]): SectionState[] {
  const byId = new Map(meta.map(m => [m.id, m]))
  const out: SectionState[] = []
  for (const token of String(raw ?? '').split(',')) {
    const [id, v] = token.split(':').map(x => x.trim())
    const m = byId.get(id)
    if (!m || out.some(o => o.id === id)) continue
    out.push({ id, variant: v && allowed(m, v) ? v : defaultOf(m) })
  }
  for (const m of meta) if (!out.some(o => o.id === m.id)) out.push({ id: m.id, variant: defaultOf(m) })
  return out
}

export const defaultState = (meta: readonly SectionMeta[]): SectionState[] => meta.map(m => ({ id: m.id, variant: defaultOf(m) }))

/** The ?s value, or null when the state is the default (then the URL carries none). */
export function stateParam(state: readonly SectionState[], meta: readonly SectionMeta[]): string | null {
  const s = state.map(x => `${x.id}:${x.variant}`).join(',')
  return s === defaultState(meta).map(x => `${x.id}:${x.variant}`).join(',') ? null : s
}

export function previewHref(country: string, state: readonly SectionState[], meta: readonly SectionMeta[]): string {
  const q = new URLSearchParams()
  if (country !== 'uk') q.set('country', country)
  const s = stateParam(state, meta)
  if (s) q.set('s', s)
  const qs = q.toString()
  return `/dev/landing-preview${qs ? `?${qs.replace(/%3A/g, ':').replace(/%2C/g, ',')}` : ''}`
}
