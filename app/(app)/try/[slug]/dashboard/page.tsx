// app/(app)/try/[slug]/dashboard/page.tsx — demo-kitchen-3 (7 December 2026, docs/demo-kitchen-3-report.md): the REAL operator dashboard
// for the demo walkthrough's LAPTOP layout, framed in its right-hand panel (components/demo/DemoWalkthrough.tsx). A page of its own so
// the dashboard lays itself out at the panel's width, with its sheets and toasts inside the frame. The dashboard token is resolved
// here, server-side, from the slug (demo trucks only) and handed down as a prop — this address carries only the slug. noindex comes
// from the walkthrough's layout. (It replaces demo-kitchen-2's /try/<slug>/kitchen.)
import { DemoBoard } from '@/components/demo/DemoBoard'
import { demoKitchenToken } from '@/lib/demo-kitchen-token'

export default async function DemoDashboardPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug: raw } = await params
  const slug = decodeURIComponent(raw)
  const token = await demoKitchenToken(slug)
  return (
    <div className="w-screen h-dvh overflow-hidden m-0 p-0 bg-slate-50" data-demo-dashboard-page>
      {token ? <DemoBoard token={token} slug={slug} mode="frame" /> : null}
    </div>
  )
}
