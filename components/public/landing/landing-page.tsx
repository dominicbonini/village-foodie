// components/public/landing/landing-page.tsx — release-17 (16 December 2026, docs/release-17-report.md)
// 🔴 THE LANDING, AS ONE COMPONENT — rendered by the LIVE landing (app/(public)/(site)/landing/page.tsx, every country address) and by
// /dev/landing-preview, so the two cannot drift: the preview is this component with a toolbar around it.
//   • the frame is the live one — components/landing/MarketingFrame.tsx, variant "landing": fonts, the language boundary, the live demo
//     pop-up (DemoModal, behind any `current` section's buttons) and the page's chrome class;
//   • the sections are ./landing-sections.ts's list, in the arrangement given — LIVE_ARRANGEMENT (each section's default: every one
//     `new`, none hidden) unless the preview passes its own;
//   • the frame's own header (LandingNav) is drawn unless the hero is `new` — the new hero brings the new header (LandingHeader);
//     the frame's own footer only when the footer row is `current` — `new` is the new footer, `hidden` none (as the preview always did,
//     there by hiding them with CSS);
//   • the new sections' "Try free" / "Upload my menu" open the new pop-up (UploadPopupHost), mounted in the frame's `after` slot, inside
//     its language boundary — the same POST /api/demo flow as the live pop-up;
//   • the JSON-LD (Organization, WebSite, SoftwareApplication + Offers) is the `current` hero's; with any other hero it is rendered here,
//     once, at the top of the page (LandingJsonLd).
// Metadata (title, description, canonical, hreflang, Open Graph, robots) stays the page's generateMetadata — unchanged by release-17.
import { MarketingFrame } from '@/components/landing/MarketingFrame'
import { isRtlLang } from '@/lib/public-script'
import { UploadPopupHost } from './UploadPopupHost'
import { UPLOAD_POPUP_COPY } from './upload-popup-copy'
import { pseudoCopy } from './pseudo-locale'
import { LANDING_SECTIONS, defaultVariantOf, type LandingVariant } from './landing-sections'
import { LandingJsonLd, type LandingContext } from './landing-current-sections'

export type LandingArrangement = readonly { id: string; variant: LandingVariant | 'hidden' }[]

/** What the live landing shows: every section of ./landing-sections.ts in its order, on its default variant. */
export const LIVE_ARRANGEMENT: LandingArrangement = LANDING_SECTIONS.map(e => ({ id: e.id, variant: defaultVariantOf(e) }))

const byId = new Map(LANDING_SECTIONS.map(e => [e.id, e]))

export function LandingPage({ ctx, arrangement = LIVE_ARRANGEMENT }: { ctx: LandingContext; arrangement?: LandingArrangement }) {
  const variantOf = (id: string) => arrangement.find(x => x.id === id)?.variant
  const heroCurrent = variantOf('hero') === 'current'
  const heroNew = variantOf('hero') === 'new'
  const footerCurrent = variantOf('footer') === 'current'
  const locale = ctx.s.locale
  const dir = isRtlLang(locale) ? 'rtl' : 'ltr'
  // the preview's ?pseudo=1 (dev only) — ./landing-sections.ts reads the same flag for the new sections' words
  const pseudo = !!(ctx as LandingContext & { pseudo?: boolean }).pseudo
  return (
    <MarketingFrame visitor={ctx.visitor} variant="landing" nav={!heroNew} footer={footerCurrent}
      after={<UploadPopupHost dir={dir} locale={locale} pseudo={pseudo} copy={pseudo ? pseudoCopy(UPLOAD_POPUP_COPY) : UPLOAD_POPUP_COPY} />}>
      {heroCurrent ? null : <LandingJsonLd ctx={ctx} />}
      {arrangement.map(({ id, variant }) => {
        const Section = variant === 'hidden' ? undefined : byId.get(id)?.variants[variant]
        return Section ? <Section key={id} ctx={ctx} /> : null
      })}
    </MarketingFrame>
  )
}
