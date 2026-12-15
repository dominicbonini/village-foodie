// components/public/landing/accent-text.tsx — landing-ordering-1 (9 December 2026, docs/landing-ordering-1-report.md)
// A heading's words with some in the brand orange: the copy gives the heading as parts, each optionally `accent` (a typed shape that
// pseudo-localisation and, later, a translated message with an orange tag both map onto). Server-safe, no hooks.

export interface AccentPart { text: string; accent?: boolean }

export function AccentText({ parts, accentClassName }: { parts: readonly AccentPart[]; accentClassName: string }) {
  return <>{parts.map((p, i) => (p.accent ? <span key={i} className={accentClassName}>{p.text}</span> : <span key={i}>{p.text}</span>))}</>
}
