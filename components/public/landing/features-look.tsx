// components/public/landing/features-look.tsx — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// What app/(public)/(site)/features/page.tsx imports ONLY OUTSIDE PRODUCTION (a dynamic import behind NODE_ENV, as MarketingFrame's
// site-look-chrome.tsx): the "new look" switch and, with it ON, the compact plan table. A production build never contains either.
export { siteLook } from './site-look'
export { FeaturesPlanTable } from './FeaturesPlanTable'
export { FEATURES_TABLE_COPY } from './features-table-copy'
export { pseudoCopy } from './pseudo-locale'
