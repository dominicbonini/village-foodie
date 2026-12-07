// app/try/[slug]/page.tsx — demo-2 (30 October 2026, docs/demo-2-report.md): THE DEMO WALKTHROUGH.
// Where a finished demo build lands, where the emailed link points and where an outreach link (/demo/<ref>) redirects.
// 🔴 KEYED ON THE SLUG: the address never carries the dashboard token, and neither does any link or email.
// ⛔ demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): the kitchen step is now the REAL kitchen screen, which
// runs on the demo truck's dashboard token. On the phone's kitchen view (?view=kitchen) this server component resolves it
// from the slug (lib/demo-kitchen-token — demo trucks only) and hands it down as a prop, as /kds/<kds_token> does; every
// other view gets none (the laptop's kitchen is its own framed page, /try/<slug>/kitchen). Accepted by Dominic for demo
// trucks only: the token then appears in the kitchen screen's API request URLs — never in this page's address.
// The whole experience lives in components/demo/DemoWalkthrough.tsx.
import { DemoWalkthrough } from '@/components/demo/DemoWalkthrough'
import { demoKitchenToken } from '@/lib/demo-kitchen-token'

export default async function TryDemoPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ view?: string | string[] }>
}) {
  const { slug: raw } = await params
  const { view } = await searchParams
  const slug = decodeURIComponent(raw)
  const kitchenToken = view === 'kitchen' ? await demoKitchenToken(slug) : null
  return <DemoWalkthrough slug={slug} kitchenToken={kitchenToken} />
}
