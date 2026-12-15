'use client'

// app/(app)/dev/landing-preview/DocumentLang.tsx — landing-preview-1 (8 December 2026, docs/landing-preview-1-report.md)
// DEV ONLY. The preview lives under the APP's root layout (app/(app)/layout.tsx — /dev is gated there), whose <html lang> is the app's,
// while the live landing's root layout (PublicDocument) writes the country's language and direction on <html>. landing.css and public.css
// key their script fonts and a few rules on `:root:lang(xx)`, so the preview writes the same lang / dir on <html> once it has hydrated
// (and again after a client-side navigation). Not before the first paint: an inline script changing <html> before hydration makes React
// report a hydration mismatch on the app layout's <html>. So in this dev page only, the very first paint uses the app's language.
import { useEffect } from 'react'

export function DocumentLang({ lang, dir }: { lang: string; dir: 'ltr' | 'rtl' }) {
  useEffect(() => {
    const html = document.documentElement
    html.lang = lang
    if (dir === 'rtl') html.dir = 'rtl'; else html.removeAttribute('dir')
  }, [lang, dir])
  return null
}
