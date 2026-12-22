// lib/tse-page.ts — website-content-v3 (22 December 2026, docs/website-content-v3-report.md): THE GERMAN TSE PAGE. Pure.
// /de/tse-kasse-foodtruck — Germany only, in German (formal "Sie"), exactly as Dominic approved it (section 2 of
// ~/Downloads/hatchgrab-website-content-v3.md). One address, one country, one language: so it is not a MarketingPage (those exist in every
// country) — app/(public)/[country]/tse-kasse-foodtruck/page.tsx builds it for 'de' only and every other country segment is a 404. Its
// canonical is itself and its hreflang names itself only (de-DE), as a live comparison page's does. It is in the sitemap and /llms.txt
// while Germany is switched on, and linked from the German FAQ and the German comparison page.
export const TSE_COUNTRY = 'DE'
export const TSE_SEGMENT = 'tse-kasse-foodtruck'
export const TSE_PATH = `/de/${TSE_SEGMENT}`
/** The date the page's words last changed (its sitemap lastmod). */
export const TSE_PAGE_UPDATED = '2026-12-22'

/** The page, word for word (de-DE). The fourth step names the daily totals CSV (Reports › For your accountant › "Daily totals by VAT
 *  rate (CSV)", components/manage/DailyTotalsCsv.tsx) — checked 22 Dec 2026: on every plan, for the business owner. */
export const TSE_WORDS = {
  title: 'TSE-Kasse im Foodtruck: HatchGrab ergänzt Ihr Kassensystem',
  description: 'HatchGrab ist kein Kassensystem. Es ergänzt Ihre TSE-Kasse um Online-Vorbestellungen, Click & Collect und einen Küchenmonitor für Foodtrucks.',
  h1: 'Foodtruck mit TSE-Kasse: So ergänzt HatchGrab Ihr Kassensystem',
  intro: 'Viele Foodtrucks in Deutschland nutzen ein Kassensystem mit zertifizierter technischer Sicherheitseinrichtung (TSE) nach KassenSichV. HatchGrab ersetzt Ihr Kassensystem nicht. Es ergänzt es um Online-Vorbestellungen mit Click & Collect und einen Küchenmonitor (KDS), auf dem Ihr Team alle Bestellungen sieht.',
  hatchgrabTitle: 'Was HatchGrab übernimmt',
  hatchgrab: [
    'Kunden bestellen online vor und wählen eine Abholzeit.',
    'Sie können die Bestellungen pro Abholzeit begrenzen, wenn Ihre Küche das braucht.',
    'Online-Bestellungen und Bestellungen vor Ort erscheinen auf einem Küchenmonitor.',
    'Artikel mit hinterlegtem Bestand werden automatisch als ausverkauft markiert.',
  ],
  tillTitle: 'Was Ihr Kassensystem weiterhin übernimmt',
  till: [
    'Bar- und Kartenzahlungen vor Ort',
    'Kassenbelege für Verkäufe vor Ort',
    'Die TSE-Absicherung Ihrer Kassenvorgänge',
  ],
  togetherTitle: 'So arbeiten beide Systeme zusammen',
  together: [
    'Kunden bestellen online vor und wählen ihre Abholzeit.',
    'Kunden vor Ort bezahlen wie gewohnt an Ihrer Kasse und Ihrem Kartenterminal.',
    'Ihr Team sieht die Bestellungen auf dem HatchGrab-Küchenmonitor und bereitet sie zu.',
    'Nach dem Verkaufstag laden Sie Ihre Tagesübersicht bei HatchGrab als CSV-Datei herunter.',
  ],
  bookkeepingTitle: 'Wichtig für Ihre Buchhaltung',
  bookkeeping: 'Wie Online-Vorbestellungen in Ihrem Fall steuerlich und kassentechnisch erfasst werden müssen, hängt von Ihrem Ablauf und Ihren Systemen ab. Bitte klären Sie das mit Ihrem Steuerberater und Ihrem Kassenanbieter. HatchGrab bietet keine Steuerberatung und ersetzt keine TSE.',
  closing: 'Laden Sie ein Foto Ihrer Speisekarte hoch und sehen Sie Ihr Bestellsystem in unter 60 Sekunden. Kostenlos testen, keine Kreditkarte nötig.',
  /** The link text from the German FAQ and comparison page (the page's own h1). */
  linkText: 'Foodtruck mit TSE-Kasse: So ergänzt HatchGrab Ihr Kassensystem',
} as const
