// app/(public)/(site)/food-truck-loyalty-program/page.tsx — website-features-1 (26 December 2026, docs/website-features-1-report.md): /food-truck-loyalty-program
// is the router (proxy.ts sends it to the visitor's country's page, as /faq); /<country>/food-truck-loyalty-program is
// app/(public)/[country]/food-truck-loyalty-program/page.tsx — the same module. Everything is in ../_solution/solution-page.tsx; a country where no
// offered plan has loyalty answers 404 (lib/solution-pages.ts solutionPageOffered).
import { solutionPage } from '../_solution/solution-page'

const m = solutionPage('food-truck-loyalty-program')
export default m.Page
export const generateMetadata = m.generateMetadata
export const dynamic = 'force-dynamic'
