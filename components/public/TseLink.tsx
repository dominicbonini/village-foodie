// components/public/TseLink.tsx — website-content-v3 (22 December 2026, docs/website-content-v3-report.md): the link to Germany's TSE page
// (/de/tse-kasse-foodtruck, lib/tse-page.ts) from the German FAQ and the German comparison page. Germany only: any other country → nothing.
import { TSE_COUNTRY, TSE_PATH, TSE_WORDS } from '@/lib/tse-page'

export function TseLink({ code, className, centred }: { code: string; className?: string; centred?: boolean }) {
  if (code !== TSE_COUNTRY) return null
  return (
    <p className={className} data-tse-link="" style={centred ? { marginTop: '.6rem', textAlign: 'center' } : undefined}>
      <a href={TSE_PATH}>{TSE_WORDS.linkText}</a>
    </p>
  )
}
