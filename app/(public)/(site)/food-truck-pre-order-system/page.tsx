// app/(public)/(site)/food-truck-pre-order-system/page.tsx — seo-wording-2 (22 December 2026, docs/seo-wording-2-report.md): /food-truck-pre-order-system is the router (proxy.ts
// sends it to the visitor's country's page, as /faq); /<country>/food-truck-pre-order-system is app/(public)/[country]/food-truck-pre-order-system/page.tsx — the same module.
// Everything is in ../_solution/solution-page.tsx.
import { solutionPage } from '../_solution/solution-page'

const m = solutionPage('food-truck-pre-order-system')
export default m.Page
export const generateMetadata = m.generateMetadata
export const dynamic = 'force-dynamic'
