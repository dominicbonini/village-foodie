// app/sitemap-villagefoodie.xml/route.ts — site-accuracy-fixes (21 December 2026, docs/site-accuracy-fixes-report.md): THE VILLAGE
// FOODIE SITEMAP. proxy.ts rewrites /sitemap.xml here on every host that is not HatchGrab, so app/sitemap.ts can be static and
// HatchGrab-only. The two URLs are the ones app/sitemap.ts served on this host before (compare-tidy F2): the discovery root (its content
// changes daily — the events — so no lastmod rather than request time) and /contact (self-canonical on this host since pricing-tidy).
// /venues/[slug] is deliberately not enumerated yet. Static: built once, no database.
import { BRANDS } from '@/lib/brand'

export const dynamic = 'force-static'

export function GET(): Response {
  const origin = `https://${BRANDS.VILLAGE_FOODIE.domain}`
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url>
<loc>${origin}/</loc>
<changefreq>daily</changefreq>
<priority>1</priority>
</url>
<url>
<loc>${origin}/contact</loc>
<changefreq>yearly</changefreq>
<priority>0.3</priority>
</url>
</urlset>
`
  return new Response(xml, { headers: { 'Content-Type': 'application/xml' } })
}
