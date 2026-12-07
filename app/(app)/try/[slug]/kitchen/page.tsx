// app/(app)/try/[slug]/kitchen/page.tsx — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): the REAL kitchen
// screen for the demo walkthrough's LAPTOP layout, framed in its right-hand panel (components/demo/DemoWalkthrough.tsx).
// A page of its own so the kitchen screen lays itself out at the panel's width, exactly as on a tablet, with its modals
// and toasts inside the frame. The dashboard token is resolved here, server-side, from the slug (demo trucks only) and
// handed down as a prop — this address carries only the slug. noindex comes from the walkthrough's layout.
import { DemoKitchen } from '@/components/demo/DemoKitchen'
import { demoKitchenToken } from '@/lib/demo-kitchen-token'

export default async function DemoKitchenPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: raw } = await params
  const slug = decodeURIComponent(raw)
  const token = await demoKitchenToken(slug)
  return (
    <div className="w-screen h-dvh overflow-hidden m-0 p-0 bg-slate-50" data-demo-kitchen-page>
      {token ? <DemoKitchen token={token} slug={slug} mode="frame" /> : null}
    </div>
  )
}
