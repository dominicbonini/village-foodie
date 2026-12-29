// app/api/manage/process-menu/route.ts
// Thin HTTP wrapper. All extraction logic (prompt, Gemini call, parse/normalise) lives in
// lib/menu-extract.ts so the server-side demo provisioner can call it directly instead of self-fetching
// this route. Behaviour over the wire is UNCHANGED — same auth, same request shape, same response shape,
// same status codes.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { extractMenu, MenuExtractionError } from '@/lib/menu-extract'
import { moneyFormatForTruck } from '@/lib/money-server'
import { countrySettingsForTruck } from '@/lib/country-settings'
// Language Phase 1d: a refusal of ours is `{ error: <today's English>, …, code, params }` (lib/i18n/manage-errors.ts), in the
// truck's language (en-GB before the truck is known). A database's or exception's message is passed on as it comes.
import { manageErrorBody } from '@/lib/i18n/manage-errors'
import { callerLocale } from '@/lib/i18n/caller-locale'   // security-tidy-1: a bad link's refusal in the page's language
import { localeForTruck } from '@/lib/i18n/server-locale'
import { requireMember } from '@/lib/auth/require-member'   // dashboard-auth-2: the member gate (log mode)
import { isDemoVisitor } from '@/lib/demo-guard'   // demo-kitchen-2
import { readMenuPages, menuPagesRefusal } from '@/lib/menu-pages-server'   // menu-import-pages-1
// demo-currency (23 December 2026): the same currency check as the demo, LOG ONLY here — a real truck's currency is never
// changed and nothing is converted; an operator-visible warning is an open item (docs/demo-currency-report.md).
import { checkExtractionCurrency, describeCurrencyCheck } from '@/lib/menu-currency-server'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export async function POST(req: NextRequest) {
  const formData = await req.formData()
  const token = formData.get('token') as string
  const text = formData.get('text') as string | null
  // menu-import-pages-1: up to 3 pages — every `file` field, in page order (lib/menu-pages-server.ts).
  const pages = await readMenuPages(formData)

  if (!token) return NextResponse.json(manageErrorBody(callerLocale(req), 'link_invalid'), { status: 401 })

  const { data: truck } = await supabase
    .from('trucks')
    .select('id, name, currency, country')
    .eq('dashboard_token', token)
    .single()

  if (!truck) return NextResponse.json(manageErrorBody(callerLocale(req), 'link_invalid'), { status: 401 })
  // demo-kitchen-2 (7 December 2026): not for a DEMO VISITOR — a demo's token reaches the visitor's browser now that the
  // walkthrough mounts the real kitchen screen, and no demo screen uses this. A signed-in admin keeps it (lib/demo-guard);
  // an operator truck is never matched (the `demo-` prefix is checked first, so it costs operators nothing).
  if (await isDemoVisitor(req, String(truck.id))) return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'demo_not_available'), { status: 403 })
  // dashboard-auth-2: the member gate, LOG MODE (lib/auth/require-member.ts) — records a caller the planned
  // "signed-in team members only" rule would refuse; never refuses or delays while AUTH_MODE is 'log'.
  { const gate = await requireMember(req, supabase, truck, 'process_menu', { route: '/api/manage/process-menu', group: 'group1' }); if (gate.refuse) return gate.refuse }

  if (!pages.ok) return NextResponse.json(menuPagesRefusal(pages), { status: pages.reason === 'too_big' ? 413 : 400 })

  try {
    // US readiness (D35): the prompt names the truck's country's allergen list (UK 14 / US 9).
    const result = await extractMenu(supabase, { id: truck.id, name: truck.name, money: await moneyFormatForTruck(truck), allergenSet: (await countrySettingsForTruck(truck)).allergenSet }, { files: pages.files, text })
    // demo-currency: a menu priced in another currency, an unresolved franc or prices far out of range is logged
    // server-side (Vercel logs, tag [menu-currency]). The response is unchanged apart from the reader's own
    // `menu_currency_read`, which the review screen ignores.
    try {
      const check = await checkExtractionCurrency(supabase, result, { country: String(truck.country ?? 'GB'), currency: String(truck.currency ?? '') }, req.headers.get('x-vercel-ip-country'))
      if (check.mismatch || check.suspect || check.resolved.uncertain) {
        console.warn(`[menu-currency] import on ${truck.id}: ${describeCurrencyCheck(check)}`)
      }
    } catch { /* a log line must never fail an import */ }
    return NextResponse.json(result)
  } catch (err) {
    // Same 500 + message the inline implementation returned — now as the extractor's code (lib/menu-extract.ts).
    const code = err instanceof MenuExtractionError ? err.code : 'menu_failed'
    return NextResponse.json(manageErrorBody(await localeForTruck(truck), code), { status: 500 })
  }
}
