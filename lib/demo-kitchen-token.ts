// lib/demo-kitchen-token.ts — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): the demo walkthrough's
// kitchen screen needs its demo truck's dashboard token, resolved HERE, on the server, from the public slug — the same move
// app/(app)/kds/[kds_token]/page.tsx makes (rendered as a prop, never a redirect, never in an address).
//
// 🔴 DEMO TRUCKS ONLY, CHECKED THREE WAYS: the slug, the truck's own id and the token must each carry the `demo-` prefix,
// so an operator truck's token can never be handed out by this path. What a demo token can reach is cut down by
// lib/demo-guard (Dominic, 7 Dec: accepted for demo trucks, in API request URLs only — never a page address, link or email).
import 'server-only'
import { createClient } from '@supabase/supabase-js'
import { isDemoIdentifier } from '@/lib/demo'

const supabase = createClient(
  (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

/** The demo truck's dashboard token for its slug, or null (not a demo, gone, or unreadable). Never throws. */
export async function demoKitchenToken(slug: string): Promise<string | null> {
  const s = (slug ?? '').trim()
  if (!isDemoIdentifier(s)) return null
  try {
    const { data } = await supabase.from('trucks').select('id, dashboard_token').eq('slug', s).maybeSingle()
    if (!data || !isDemoIdentifier(String(data.id)) || !isDemoIdentifier(String(data.dashboard_token ?? ''))) return null
    return String(data.dashboard_token)
  } catch { return null }
}
