// app/api/admin/faq/route.ts — Admin › FAQ's two routes (faq-1, 1 November 2026; docs/faq-1-report.md §3).
//
//   GET   every section and question, plus the world the check and the preview read (plans, switched-on countries, app flags)
//   POST  one action { action, … } — lib/admin/faq-actions.ts lists them
//
// 🔴 ADMIN ONLY, CHECKED HERE ON THE SERVER; SERVICE ROLE; SERVER ONLY. public.faq_sections and public.faq_items have RLS on and
// no policies, so the browser never touches them. A request that is not from an admin gets 403 (faq-1 asks for 403, where the
// Countries route answers 404). A database error is logged and answered with a plain sentence, never passed through.
// ⚠️ faq-3: after EVERY POST (save, publish, unpublish, reorder, delete — a failed one too, which may have written part) the public
// FAQ's cache is cleared (lib/faq/public.ts), so the English landing pages show the change without a deploy.
// ⚠️ faq-2-seo-geo-2 B6: when the change is to what a public page shows (changesPublicPages), and only in production, every
// switched-on country's FAQ page that has content is submitted to IndexNow after the response (faq-4; an English edit also hides
// the question in the other languages until it is re-translated, so every page changes). A failed submission is logged and changes nothing else.

import { NextRequest, NextResponse } from 'next/server'
import { adminUser } from '@/lib/auth/admin'
import { serviceFaqStore } from '@/lib/admin/faq-store'
import { listFaq, faqAction, changesPublicPages, type ActionResult } from '@/lib/admin/faq-actions'
import { clearPublicFaqCache, faqCountries } from '@/lib/faq/public'
import { submitIndexNow, faqUrlsFor } from '@/lib/indexnow'
import { listCountrySettingsCached } from '@/lib/country-settings'
import { keepAlive } from '@/lib/runtime/after-response'
import { revalidateMarketing } from '@/lib/marketing-cache'   // perf-1: the marketing pages' cached data, expired on a write
import { refreshFaqLinksIfChanged } from '@/lib/faq/public-cache'   // vercel-usage-2: the FAQ link's own tag
import { MARKETING_TAGS } from '@/lib/marketing-tags'

export const dynamic = 'force-dynamic'

const forbidden = () => NextResponse.json({ error: 'Admins only.' }, { status: 403 })

function reply<T>(r: ActionResult<T>) {
  return r.ok ? NextResponse.json(r.data) : NextResponse.json({ error: r.error }, { status: r.status })
}

async function guarded<T>(req: NextRequest, run: (stamp: { by: string; at: string }) => Promise<ActionResult<T>>) {
  const user = await adminUser(req)
  if (!user) return forbidden()
  try {
    return reply(await run({ by: user.email ?? user.id, at: new Date().toISOString() }))
  } catch (e) {
    console.error('[admin/faq]', e instanceof Error ? e.message : e)
    return NextResponse.json({ error: 'That could not be saved just now. Nothing was changed — try again in a moment.' }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  return guarded(req, () => listFaq(serviceFaqStore))
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {}
  try { const b = await req.json(); if (b && typeof b === 'object') body = b } catch { /* an empty body is an unknown action */ }
  let publicChange = false
  try {
    return await guarded(req, async stamp => {
      const r = await faqAction(serviceFaqStore, body, stamp)
      publicChange = changesPublicPages(body, r)
      return r
    })
  } finally {
    clearPublicFaqCache()
    // perf-1: every Admin › FAQ write (a save, a publish, an unpublish, a move, a delete) — the FAQ pages, their hreflang and the
    // landing page's FAQ read it on the very next request. Harmless after a refused or failed write (the data is re-read, unchanged).
    revalidateMarketing([MARKETING_TAGS.faq], 'admin/faq')
    // vercel-usage-2 (30 December 2026, docs/vercel-usage-2-report.md): marketing-faq now reaches only the FAQ pages (and the sitemap);
    // the other pages' Help / FAQ link is refreshed only if this write changed which countries have a FAQ — worked out after the answer.
    keepAlive(() => refreshFaqLinksIfChanged('admin/faq'), 'faq links')
    if (publicChange && process.env.VERCEL_ENV === 'production') {
      keepAlive(async () => {
        // faq-4: the FAQ pages — after the clear above, only the countries whose /faq still has a question to show (never a 404).
        const withContent = new Set((await faqCountries()).map(c => c.code))
        const urls = faqUrlsFor((await listCountrySettingsCached()).filter(c => withContent.has(c.countryCode)), 'all')
        await submitIndexNow(urls, { log: s => console.log(s) })
      }, 'faq indexnow')
    }
  }
}
