// app/[country]/food-truck-kitchen-display-system/page.tsx — /food-truck-kitchen-display-system AT ITS COUNTRY ADDRESS (seo-wording-2, 22 December 2026, docs/seo-wording-2-report.md).
// 🔴 THE SAME MODULE, NOT A COPY: app/(public)/(site)/food-truck-kitchen-display-system/page.tsx reads `params.country` — as /product-information does.
// A switched-off country's address → proxy.ts 302s it to /uk/food-truck-kitchen-display-system. Built ahead and kept exactly like /product-information:
// no timer (vercel-cost-1), dynamicParams true (cwv-2), only BUILT_AHEAD_COUNTRIES built at deploy — see that route's comments.
import { COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
import { BUILT_AHEAD_COUNTRIES } from '@/lib/built-ahead-countries'

export { default, generateMetadata } from '../../(site)/food-truck-kitchen-display-system/page'

export const revalidate = false
export const dynamicParams = true
export function generateStaticParams() {
  return BUILT_AHEAD_COUNTRIES.map(code => ({ country: COUNTRY_PATH_SEGMENTS[code] }))
}
