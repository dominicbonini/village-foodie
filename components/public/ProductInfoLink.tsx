// components/public/ProductInfoLink.tsx — seo-wording (22 December 2026, docs/seo-wording-report.md): the one link to a country's
// product information page (/<country>/product-information). Rendered on /features and /faq only — never on the landing or in the
// footer (the brief). Nothing when the country has no address.
// seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): + the links to the country's three search pages (lib/solution-pages.ts),
// each by its own name (solutionPages.names.*), on the line below — the same two pages only.
import { countryPagePath } from '@/lib/marketing-country'
import { productInfoLinkText } from '@/lib/seo-meta'
import { UNGATED_SOLUTION_PAGES, SOLUTION_KEY } from '@/lib/solution-pages'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/solutionPages'

export function ProductInfoLink({ code, locale }: { code: string; locale: string }) {
  const href = countryPagePath(code, 'product-information')
  if (!href) return null
  const t = translatorFor(locale, 'solutionPages')
  // website-features-1: the three original pages only — this line was not part of the brief (the loyalty page is linked from the other search
  // pages, the footer, the product information page, the sitemap and /llms.txt)
  const pages = UNGATED_SOLUTION_PAGES.map(p => ({ href: countryPagePath(code, p), text: t(`names.${SOLUTION_KEY[p]}`) }))
    .filter((p): p is { href: string; text: string } => !!p.href)
  return (
    <div className="product-info-link" style={{ marginTop: '2rem', textAlign: 'center' }}>
      <p><a href={href}>{productInfoLinkText(locale)}</a></p>
      <p className="solution-page-links" style={{ marginTop: '.6rem', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '.4rem 1.25rem' }}>
        {pages.map(p => <a key={p.href} href={p.href}>{p.text}</a>)}
      </p>
    </div>
  )
}
