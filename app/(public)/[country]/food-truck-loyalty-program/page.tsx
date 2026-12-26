// app/[country]/food-truck-loyalty-program/page.tsx — /food-truck-loyalty-program AT ITS COUNTRY ADDRESS (website-features-1, 26 December 2026,
// docs/website-features-1-report.md). 🔴 THE SAME MODULE, NOT A COPY: app/(public)/(site)/food-truck-loyalty-program/page.tsx reads `params.country`
// — as the other three search pages. A switched-off country's address → proxy.ts 302s it to /uk/food-truck-loyalty-program; a country where no
// offered plan has loyalty → 404. Built ahead and kept exactly like the others: no timer, dynamicParams true, only BUILT_AHEAD_COUNTRIES at deploy.
import { COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
import { BUILT_AHEAD_COUNTRIES } from '@/lib/built-ahead-countries'

export { default, generateMetadata } from '../../(site)/food-truck-loyalty-program/page'

export const revalidate = false
export const dynamicParams = true
export function generateStaticParams() {
  return BUILT_AHEAD_COUNTRIES.map(code => ({ country: COUNTRY_PATH_SEGMENTS[code] }))
}
