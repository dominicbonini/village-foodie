// app/[country]/guides/food-truck-pre-orders/page.tsx — the guide AT ITS COUNTRY ADDRESS (website-content-v3, 22 December 2026,
// docs/website-content-v3-report.md). 🔴 THE SAME MODULE, NOT A COPY: app/(public)/(site)/guides/food-truck-pre-orders/page.tsx reads
// `params.country`. A switched-off country's address → proxy.ts 302s it to /uk/guides/food-truck-pre-orders. Built ahead and kept exactly
// like the solution pages: no timer, dynamicParams true, only BUILT_AHEAD_COUNTRIES built at deploy. This static `guides` segment wins
// over app/[country]/[section]/[slug] (the comparison pages), which never names "guides".
import { COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
import { BUILT_AHEAD_COUNTRIES } from '@/lib/built-ahead-countries'

export { default, generateMetadata } from '../../../(site)/guides/food-truck-pre-orders/page'

export const revalidate = false
export const dynamicParams = true
export function generateStaticParams() {
  return BUILT_AHEAD_COUNTRIES.map(code => ({ country: COUNTRY_PATH_SEGMENTS[code] }))
}
