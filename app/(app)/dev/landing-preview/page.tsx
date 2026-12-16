// app/(app)/dev/landing-preview/page.tsx — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// DEV-ONLY PREVIEW OF THE WHOLE LANDING, with the redesign's new sections swapped in, so it can be assembled and reviewed section by
// section before anything goes live. 🔴 GATED: under app/(app)/dev/, whose layout notFound()s in production; and noindex.
// The live landing (app/(public)/[country]/page.tsx → app/(public)/(site)/landing/page.tsx) is NOT edited or imported as a page:
//   • the frame is the live one — components/landing/MarketingFrame.tsx (rule 35.ao-13: header, footer, fonts, language boundary, the
//     demo pop-up), the same `visitor`, variant "landing";
//   • the sections come from the ordered list components/public/landing/landing-sections.ts: `current` = the live sections (dev-only
//     copies, components/public/landing/landing-current-sections.tsx — copied from the live page@b4ff9145, may drift), `new` = the
//     redesign's (ChalkboardToMenu, WhatItDoes), which keep their own loading (islands; animators and Caveat only on approach);
//   • the data are the live page's reads (loadLandingContext): the country's settings, plan catalogue, prices and words, in its language.
// The live page's root layout (PublicDocument) writes the country's lang / dir on <html> and its script font's class on <body>; the
// preview, under the app's root layout, writes the same lang / dir (DocumentLang) and puts the script font class and face on a wrapper.
// State in the URL (./state.ts): ?country=<segment> and ?s=<id>:<current|new|hidden>,… — the toolbar edits it.
// 🔴 release-17 (16 December 2026, docs/release-17-report.md): THE LIVE LANDING IS THIS ARRANGEMENT'S DEFAULT. The page body is the live
// landing's own component (components/public/landing/landing-page.tsx) with the URL's arrangement; with no ?s it is exactly the live
// page. The notes above about the live page not being imported are from before release-17.
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { loadLandingContext } from '@/components/public/landing/landing-current-sections'
import { LANDING_SECTIONS } from '@/components/public/landing/landing-sections'
import { countryOfSegment, COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
import { scriptKeyOf, scriptClassOf, isRtlLang } from '@/lib/public-script'
import { ScriptFont } from '@/components/public/ScriptFont'
import { DocumentLang } from './DocumentLang'
import { LandingPage } from '@/components/public/landing/landing-page'
import { LandingPreviewToolbar } from './LandingPreviewToolbar'
import { parseState, type SectionMeta } from './state'

export const metadata: Metadata = { title: 'Landing preview (dev)', robots: { index: false, follow: false } }

type Query = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function LandingPreview({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams
  const segment = (one(q.country) || 'uk').toLowerCase()
  if (!countryOfSegment(segment)) notFound()   // no such country address (e.g. "ru": Russian is /kg's language) — as the live site
  // landing-page-2: ?pseudo=1 pseudo-localises the NEW sections' words (components/public/landing/landing-sections.ts)
  // landing-page-3: ?testimonial=1 shows the (GB-only) testimonial in any country — dev only, for its RTL check (?country=ae)
  const base = await loadLandingContext(segment)
  const ctx = { ...base, pseudo: one(q.pseudo) === '1', showTestimonial: base.showTestimonial || one(q.testimonial) === '1' }
  const meta: SectionMeta[] = LANDING_SECTIONS.map(e => ({ id: e.id, label: e.label, hasCurrent: !!e.variants.current, hasNew: !!e.variants.new, defaultVariant: e.defaultVariant, newLabel: e.newLabel }))
  const state = parseState(one(q.s), meta)
  // landing-hero-1 / landing-page-4: the frame's own header is drawn unless the hero is `new`, its own footer only with the footer
  // row `current` (release-17: LandingPage passes that to the frame; the attributes stay for the harnesses that read them)
  const newHeader = state.some(x => x.id === 'hero' && x.variant === 'new')
  const liveFooterHidden = state.some(x => x.id === 'footer' && x.variant !== 'current')
  const locale = ctx.s.locale
  const dir = isRtlLang(locale) ? 'rtl' : 'ltr'
  const script = scriptKeyOf(locale)
  const segments = COUNTRY_PATH_SEGMENTS as Record<string, string>
  const countries = ctx.visitor.menu.options
    .filter(o => segments[o.code])
    .map(o => ({ segment: segments[o.code], label: `${o.ownName} — ${o.lang}` }))
    .sort((a, b) => a.label.localeCompare(b.label))

  return (
    <div className={script ? scriptClassOf(script) : undefined} lang={locale} dir={dir} data-dev-landing-preview="" data-dev-new-header={newHeader ? '' : undefined} data-dev-live-footer-hidden={liveFooterHidden ? '' : undefined}>
      <DocumentLang lang={locale} dir={dir} />
      {script && <ScriptFont script={script} />}
      {/* the live landing's component, with this URL's arrangement (the frame, the sections, the new pop-up, the JSON-LD) */}
      <LandingPage ctx={ctx} arrangement={state} />
      <LandingPreviewToolbar meta={meta} state={state} country={segment} countries={countries} />
    </div>
  )
}
