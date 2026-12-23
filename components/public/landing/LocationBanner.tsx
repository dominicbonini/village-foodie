// components/public/landing/LocationBanner.tsx — demo-email (23 December 2026, Part 5, docs/demo-email-report.md; Dominic's approved mockup)
// THE "In {country}? See local prices →" STRIP, above the sticky header on every public COUNTRY page (the landing and the pages that share
// its header). A SERVER COMPONENT with no React state, so the page stays exactly as cacheable as before: the HTML is the same for every
// visitor, and the strip in it is HIDDEN (display: none) — crawlers and no-JS visitors never see it.
//
// THE INLINE SCRIPT right after it decides, while the page is still being parsed (before the header below it exists, so before any paint
// that could move): shown only when ALL of
//   • the visitor's IP country — the `hg_ipc` cookie proxy.ts copies from x-vercel-ip-country — is a switched-on country with a page
//     (in the map below);
//   • it is not this page's country;
//   • the visitor has not chosen a country (no `hg_country` cookie — set only by an explicit choice);
//   • they have not closed it before (`hg_locbar=closed`, a year; closing hides it for good on that browser).
// It then writes "In {country}?" (the country's name in the page's language, from the map), the link's words and its address — the same
// page in the visitor's country, by the country menu's rule (lib/marketing-country.ts switchCountryPath: the address's first segment
// swapped; re-read at click time) — and reveals it. The elements it writes into carry suppressHydrationWarning, so React keeps what the
// script wrote. Not sticky: it scrolls away, and the header after it pins at top: 0 as before.
import { translatorFor } from '@/lib/i18n/translator'
import { regionNameIn } from '@/lib/region-name'
import { isRtlLang } from '@/lib/public-script'
import { COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
import { IP_COUNTRY_COOKIE, LOCATION_BANNER_CLOSED_COOKIE, VISITOR_COUNTRY_COOKIE } from '@/lib/visitor-country-types'
import type { VisitorCountry } from '@/lib/visitor-country'
import '@/lib/i18n/catalog/locationBanner'
import s from './location-banner.module.css'

/** The placeholder the script swaps for the country's name. */
const NAME_SLOT = '%%C%%'

/** The decision and the writing — ES5, no dependencies, wrapped so a failure only leaves the strip hidden. */
export const LOCATION_BANNER_SCRIPT = `(function(){try{
var b=document.currentScript&&document.currentScript.previousElementSibling;if(!b||!b.hasAttribute('data-hg-locbar'))return;
function k(n){var m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));return m?decodeURIComponent(m[1]):''}
if(k('${VISITOR_COUNTRY_COOKIE}')||k('${LOCATION_BANNER_CLOSED_COOKIE}'))return;
var ip=k('${IP_COUNTRY_COOKIE}').toUpperCase(),here=b.getAttribute('data-here'),sg=JSON.parse(b.getAttribute('data-s')||'{}'),c={};
(b.getAttribute('data-c')||'').split('|').forEach(function(e){var i=e.indexOf(':');if(i>0){var cc=e.slice(0,i);c[cc]=[e.slice(i+1),sg[cc]||cc.toLowerCase()]}});
var me=c[here],to=c[ip];
if(!ip||ip===here||!me||!to)return;
var h=function(){var p=location.pathname,pre='/'+me[1];if(p!==pre&&p.indexOf(pre+'/')!==0)return null;return '/'+to[1]+p.slice(pre.length)};
var u=h();if(!u)return;
var t=b.querySelector('[data-hg-locbar-text]'),a=b.querySelector('[data-hg-locbar-link]'),x=b.querySelector('[data-hg-locbar-close]');
t.textContent=b.getAttribute('data-q').replace('${NAME_SLOT}',to[0]);a.textContent=b.getAttribute('data-l');a.setAttribute('href',u);
a.addEventListener('click',function(){var n=h();if(n)a.setAttribute('href',n)});
x.addEventListener('click',function(){document.cookie='${LOCATION_BANNER_CLOSED_COOKIE}=closed; path=/; max-age=31536000; samesite=lax';b.removeAttribute('data-show')});
b.setAttribute('data-show','')}catch(e){}})()`

/** The map the script reads: every switched-on country with a page → [its name in the page's language, its address segment]. */
export function locationBannerMap(visitor: VisitorCountry, locale: string): Record<string, [string, string]> {
  const out: Record<string, [string, string]> = {}
  for (const o of visitor.menu.options) {
    const seg = COUNTRY_PATH_SEGMENTS[o.code]
    if (seg) out[o.code] = [regionNameIn(locale, o.code) || o.name, seg]
  }
  return out
}

/** The map as the page carries it, compact (≈200 countries on every page): `data-c` "AL:Albania|AD:Andorra|…" (a name never holds
 *  "|"), and `data-s` only the address segments that are not the code in lower case ({"GB":"uk"}). */
export function locationBannerAttrs(visitor: VisitorCountry, locale: string): { c: string; s: string } {
  const map = locationBannerMap(visitor, locale)
  const segs: Record<string, string> = {}
  for (const [code, [, seg]] of Object.entries(map)) if (seg !== code.toLowerCase()) segs[code] = seg
  return { c: Object.entries(map).map(([code, [name]]) => `${code}:${name.replace(/\|/g, ' ')}`).join('|'), s: JSON.stringify(segs) }
}

/** The strip and its script, or nothing on a page that is not a country page (no country address to swap). */
export function LocationBanner({ visitor, locale }: { visitor: VisitorCountry; locale: string }) {
  if (!visitor.countryPage) return null
  const here = visitor.settings.countryCode
  if (!COUNTRY_PATH_SEGMENTS[here]) return null
  const t = translatorFor(locale, 'locationBanner')
  const attrs = locationBannerAttrs(visitor, locale)
  return (
    <>
      <div className={s.bar} lang={locale} dir={isRtlLang(locale) ? 'rtl' : 'ltr'} data-hg-locbar="" data-here={here}
        data-c={attrs.c} data-s={attrs.s} data-q={t('question', { country: NAME_SLOT })} data-l={t('link')}
        suppressHydrationWarning>
        <div className={s.inner}>
          <p className={s.text} data-hg-locbar-text="" suppressHydrationWarning>{''}</p>
          <a className={s.pill} data-hg-locbar-link="" href={visitor.paths.landing} suppressHydrationWarning>{''}</a>
          <button type="button" className={s.close} aria-label={t('close')} data-hg-locbar-close="">×</button>
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: LOCATION_BANNER_SCRIPT }} />
    </>
  )
}
