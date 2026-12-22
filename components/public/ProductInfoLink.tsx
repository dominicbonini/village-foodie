// components/public/ProductInfoLink.tsx — seo-wording (22 December 2026, docs/seo-wording-report.md): the one link to a country's
// product information page (/<country>/product-information). Rendered on /features and /faq only — never on the landing or in the
// footer (the brief). Nothing when the country has no address.
export function ProductInfoLink({ href, text }: { href: string | null; text: string }) {
  if (!href) return null
  return (
    <p className="product-info-link" style={{ marginTop: '2rem', textAlign: 'center' }}>
      <a href={href}>{text}</a>
    </p>
  )
}
