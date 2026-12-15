// app/(app)/dev/chalkboard-section/page.tsx — chalkboard-section-1/-2 (7 December 2026); landing-sections-perf-1 (8 December 2026,
// docs/landing-sections-perf-1-report.md): now a SERVER page, as the landing will be.
// DEV-ONLY PREVIEW of the "chalkboard to live menu" landing section (components/public/landing/ChalkboardToMenu.tsx).
// 🔴 GATED: it sits under app/(app)/dev/, whose layout notFound()s in production — this page is never served there.
//
// What it reproduces of the landing: the `.hg-landing` chrome (landing.css and the landing's two fonts as the same CSS variables), the
// demo pop-up (<DemoModalProvider> around the page, <DemoModal> once, as MarketingFrame mounts them), and the section rendered on the
// server — its markup in the HTML, its island and its animator loaded by the browser as they will be on the landing.
// Query (all dev-only):
//   ?below=1     a 2400px spacer above the section, so it loads far below the fold (the network and play-on-scroll checks);
//   ?lang=xx     the section's locale (lang on the section; whether the chalk is Caveat); for pl / ru / el / ja / ur the board also shows
//                that script's sample dishes (components/public/landing/dev-glyph-samples.ts — test fixtures, not translations);
//   ?dir=rtl     right to left;
//   ?pseudo=1    every string pseudo-localised, ~35% longer (components/public/landing/pseudo-locale.ts).
// The Replay button (ReplayFrame) remounts the section, which plays it again.
import { Archivo, Public_Sans } from 'next/font/google'
import { DemoModalProvider, DemoModal } from '@/components/landing/DemoUpload'
import { ChalkboardToMenu } from '@/components/public/landing/ChalkboardToMenu'
import { CHALKBOARD_COPY } from '@/components/public/landing/chalkboard-copy'
import { pseudoCopy } from '@/components/public/landing/pseudo-locale'
import { sampleChalkboard } from '@/components/public/landing/dev-glyph-samples'
import { ReplayFrame } from './ReplayFrame'
import '@/app/(public)/(site)/landing/landing.css'

const archivo = Archivo({ subsets: ['latin'], style: ['normal'], variable: '--font-archivo', display: 'swap' })
const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public-sans', display: 'swap' })

type Query = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function ChalkboardSectionPreview({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams
  const locale = one(q.lang) || 'en-GB'
  const dir = one(q.dir) === 'rtl' ? 'rtl' : 'ltr'
  let copy = sampleChalkboard(CHALKBOARD_COPY, locale)
  if (one(q.pseudo) === '1') copy = pseudoCopy(copy)
  return (
    <DemoModalProvider>
      <div className={`hg-landing ${archivo.variable} ${publicSans.variable}`} style={{ minHeight: '100vh', background: '#FFF9F3' }}>
        <ReplayFrame>
          {one(q.below) === '1' && <div data-dev-spacer style={{ height: 2400, display: 'flex', alignItems: 'center', justifyContent: 'center', font: '14px system-ui, sans-serif', color: '#4A5568' }}>spacer (?below=1)</div>}
          <ChalkboardToMenu locale={locale} dir={dir} copy={copy} />
        </ReplayFrame>
        <DemoModal />
      </div>
    </DemoModalProvider>
  )
}
