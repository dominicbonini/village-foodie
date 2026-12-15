// app/(app)/dev/what-it-does/page.tsx — what-it-does-1 (8 December 2026); landing-sections-perf-1 (8 December 2026,
// docs/landing-sections-perf-1-report.md): now a SERVER page, as the landing will be.
// DEV-ONLY PREVIEW of the "Built for food trucks, not restaurants" feature cards (components/public/landing/WhatItDoes.tsx).
// 🔴 GATED: it sits under app/(app)/dev/, whose layout notFound()s in production — this page is never served there.
//
// What it reproduces of the landing: the `.hg-landing` chrome (landing.css and the landing's two fonts as the same CSS variables), and
// the section rendered on the server — its markup in the HTML, its island and its animator loaded by the browser as on the landing.
// Query (all dev-only):
//   ?below=1     a 2400px spacer above the section, so it loads far below the fold (the network and play-on-scroll checks);
//   ?lang=xx     the section's locale; for pl / ru / el / ja / ur the social sketch also shows that script's sample post
//                (components/public/landing/dev-glyph-samples.ts — test fixtures, not translations);
//   ?dir=rtl     right to left;
//   ?pseudo=1    every string pseudo-localised, ~35% longer (components/public/landing/pseudo-locale.ts).
// The Replay button (../chalkboard-section/ReplayFrame) remounts the section, which arms and plays it again.
import { Archivo, Public_Sans } from 'next/font/google'
import { WhatItDoes } from '@/components/public/landing/WhatItDoes'
import { WHAT_IT_DOES_COPY } from '@/components/public/landing/what-it-does-copy'
import { pseudoCopy } from '@/components/public/landing/pseudo-locale'
import { sampleWhatItDoes } from '@/components/public/landing/dev-glyph-samples'
import { ReplayFrame } from '../chalkboard-section/ReplayFrame'
import '@/app/(public)/(site)/landing/landing.css'

const archivo = Archivo({ subsets: ['latin'], style: ['normal'], variable: '--font-archivo', display: 'swap' })
const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public-sans', display: 'swap' })

type Query = Record<string, string | string[] | undefined>
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function WhatItDoesPreview({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams
  const locale = one(q.lang) || 'en-GB'
  const dir = one(q.dir) === 'rtl' ? 'rtl' : 'ltr'
  let copy = sampleWhatItDoes(WHAT_IT_DOES_COPY, locale)
  if (one(q.pseudo) === '1') copy = pseudoCopy(copy)
  return (
    <div className={`hg-landing ${archivo.variable} ${publicSans.variable}`} style={{ minHeight: '100vh', background: '#FFF9F3' }}>
      <ReplayFrame>
        {one(q.below) === '1' && <div data-dev-spacer style={{ height: 2400, display: 'flex', alignItems: 'center', justifyContent: 'center', font: '14px system-ui, sans-serif', color: '#4A5568' }}>spacer (?below=1)</div>}
        <WhatItDoes locale={locale} dir={dir} copy={copy} />
      </ReplayFrame>
    </div>
  )
}
