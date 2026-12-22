// app/(public)/(site)/guides/food-truck-pre-orders/page.tsx — website-content-v3 (22 December 2026, docs/website-content-v3-report.md):
// /guides/food-truck-pre-orders is the router (proxy.ts sends it to the visitor's country's page, as /faq); /<country>/guides/food-truck-pre-orders
// is app/(public)/[country]/guides/food-truck-pre-orders/page.tsx — the same module. Everything is in ../../_guide/guide-page.tsx.
import { guidePage } from '../../_guide/guide-page'

const m = guidePage('guides/food-truck-pre-orders')
export default m.Page
export const generateMetadata = m.generateMetadata
export const dynamic = 'force-dynamic'
