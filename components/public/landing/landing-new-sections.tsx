// components/public/landing/landing-new-sections.tsx — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// The landing redesign's NEW sections, adapted to the landing's section shape ({ ctx }) for the section list (./landing-sections.ts).
// Each gets the page's locale and direction (lang / dir on the section, and whether its handwriting may be Caveat — ./handwriting.ts)
// and its own ENGLISH copy until the message files have it; the chalkboard's prices are in the page's currency (moneyFormatOf, the
// country's settings row — as every other price on the page). Server components; their islands load their animators near the viewport.
import { ChalkboardToMenu } from './ChalkboardToMenu'
import { WhatItDoes } from './WhatItDoes'
import type { LandingContext } from './landing-current-sections'
import { moneyFormatOf } from '@/lib/country-settings-types'
import { isRtlLang } from '@/lib/public-script'
import { chalkboardCopyFor } from './chalkboard-copy'
import { whatItDoesCopyFor } from './what-it-does-copy'
import { heroTimeOf } from './HeroOrderDemo'
import { pseudoCopy } from './pseudo-locale'
import { landingSampleFor } from './sample-data'   // landing-local-1: the page country's sample prices and names

/** landing-page-2: the preview's ?pseudo=1 (dev only). */
const isPseudo = (ctx: LandingContext) => !!(ctx as LandingContext & { pseudo?: boolean }).pseudo

const dirOf = (locale: string) => (isRtlLang(locale) ? 'rtl' : 'ltr') as 'ltr' | 'rtl'

export function ChalkboardNew({ ctx }: { ctx: LandingContext }) {
  const s = ctx.s
  const copy = chalkboardCopyFor(s.locale, landingSampleFor(s.countryCode, s.locale, moneyFormatOf(s)))
  return <ChalkboardToMenu locale={s.locale} dir={dirOf(s.locale)} country={s.countryCode} money={moneyFormatOf(s)} copy={isPseudo(ctx) ? pseudoCopy(copy) : copy} />
}

export function WhatItDoesNew({ ctx }: { ctx: LandingContext }) {
  return <WhatItDoes locale={ctx.s.locale} dir={dirOf(ctx.s.locale)} href={ctx.visitor.paths.features} copy={isPseudo(ctx) ? pseudoCopy(whatItDoesCopyFor(ctx.s.locale, heroTimeOf(ctx.s), ctx.s.allergenSet)) : whatItDoesCopyFor(ctx.s.locale, heroTimeOf(ctx.s), ctx.s.allergenSet)} />
}
