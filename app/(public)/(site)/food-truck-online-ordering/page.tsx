// app/(public)/(site)/food-truck-online-ordering/page.tsx — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): /food-truck-online-ordering is the router (proxy.ts
// sends it to the visitor's country's page, as /faq); /<country>/food-truck-online-ordering is app/(public)/[country]/food-truck-online-ordering/page.tsx — the same module.
// Everything is in ../_solution/solution-page.tsx.
import { solutionPage } from '../_solution/solution-page'

const m = solutionPage('food-truck-online-ordering')
export default m.Page
export const generateMetadata = m.generateMetadata
export const dynamic = 'force-dynamic'
