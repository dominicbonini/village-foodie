'use client'
// components/manage/DailyTotalsCsv.tsx — france-records-1 (24 November 2026, docs/france-records-1-report.md): "Daily totals by VAT rate (CSV)".
// The rows come from `get_daily_totals`; lib/accounts/daily-totals.ts holds every rule and writes the file (unchanged).
// reports-one-1 (29 December 2026, docs/reports-one-1-report.md): NO PICKER OF ITS OWN ANY MORE. It had one because the file is filed per
// VAT period — a month; for a French truck, two months under franchise en base or thirds of a month under réel normal monthly
// (lib/accounts/periods.ts) — so a picker of whole periods kept it to whole periods. Now it is a row of Reports › Sales' Download menu
// ("Daily VAT totals (CSV)") and follows the report's dates, widened to the whole period(s) they touch (lib/reports/sales-view.ts
// dailyTotalsSpan), and the menu says so ("· Dec 2026, whole month"). This file now only builds and saves the file for a range.
import { useCountrySettings } from '@/components/CountrySettingsProvider'
import { periodKindFor, type PeriodKind } from '@/lib/accounts/periods'
import { dailyTotals, dailyTotalsCsv, type DailyInput, type DailyWords } from '@/lib/accounts/daily-totals'
import { registrationKindOf } from '@/lib/business-details'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageReports'
import '@/lib/i18n/catalog/manageSettings'

export interface DailyTotalsTruck {
  country?: string | null; timezone?: string | null; vat_regime?: string | null
  legal_name?: string | null; registration_number?: string | null; vat_number?: string | null
}
const REGIME_KEY: Record<string, string> = { franchise: 'franchise', reel_simplifie: 'reelSimplifie', reel_normal_monthly: 'reelNormalMonthly', reel_normal_quarterly: 'reelNormalQuarterly' }

/** The truck's VAT period kind, and a function that builds and saves the file for whole periods `from`…`to` (throws a message on failure). */
export function useDailyTotals(truck: DailyTotalsTruck, api: (action: string, extra?: Record<string, unknown>) => Promise<unknown>, currency: string): { kind: PeriodKind; download: (from: string, to: string) => Promise<void> } {
  const cs = useCountrySettings()
  const t = useT('manageReports')
  const tS = useT('manageSettings')
  const country = truck.country ?? cs.countryCode
  const kind = periodKindFor(country, truck.vat_regime)
  const words: DailyWords = {
    meta: { legalName: t('dailyCsv.meta.legalName'), registration: registrationKindOf(country) === 'siren' ? t('dailyCsv.meta.siren') : t('dailyCsv.meta.registration'),
      vatNumber: t('dailyCsv.meta.vatNumber'), vatRegime: t('dailyCsv.meta.vatRegime'), period: t('dailyCsv.meta.period') },
    header: { date: t('dailyCsv.header.date'), type: t('dailyCsv.header.type'), rate: t('dailyCsv.header.rate'), sales: t('dailyCsv.header.sales'),
      refunds: t('dailyCsv.header.refunds'), net: t('dailyCsv.header.net'), vat: t('dailyCsv.header.vat') },
    goods: t('dailyCsv.goods'), total: t('dailyCsv.total'),
    noRate: n => t('dailyCsv.noRate', { n, count: String(n) }),
  }
  const download = async (from: string, to: string) => {
    if (!from || !to || from > to) throw new Error(t('daily.badRange'))
    try {
      const res = await api('get_daily_totals', { from, to }) as DailyInput & { ok?: boolean }
      const result = dailyTotals({ orders: res.orders, payments: res.payments, cancelledAt: res.cancelledAt, tax: res.tax, timeZone: res.timeZone, from, to })
      const csv = dailyTotalsCsv(result, {
        legalName: truck.legal_name ?? null, registration: truck.registration_number ?? null, vatNumber: truck.vat_number ?? null,
        vatRegime: truck.vat_regime && REGIME_KEY[truck.vat_regime] ? tS(`business.regime.${REGIME_KEY[truck.vat_regime]}` as 'business.regime.franchise') : null, from, to,
      }, currency, words)
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = `daily-totals-${from}-to-${to}.csv`
      a.click(); URL.revokeObjectURL(url)
    } catch (e) {
      throw new Error(e instanceof Error && e.message ? e.message : t('daily.failed'))
    }
  }
  return { kind, download }
}
