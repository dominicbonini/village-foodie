// components/public/landing/LocationBanner.tsx — demo-email (23 December 2026, Part 5, docs/demo-email-report.md; Dominic's approved mockup)
// THE "In {country}? See local prices →" STRIP, above the sticky header on every public COUNTRY page (the landing and the pages that share
// its header). A SERVER COMPONENT with no React state, so the page stays exactly as cacheable as before: the HTML is the same for every
// visitor, and the strip in it is HIDDEN (display: none) — crawlers and no-JS visitors never see it.
//
// 🔴 country-detection (23 December 2026, docs/country-detection-report.md): THE RULE, in this order — the first that decides wins:
//   a. the visitor chose a country (`hg_country`, set only by an explicit choice) → no strip;
//   b. they closed the strip in the last 90 days (`hg_locbar` = when, in ms; 90 days) → no strip;
//   c. their IP country (`hg_ipc` — proxy.ts sets it, for the browser session only, ONLY when it differs from this page's country) is a
//      switched-on country with a page → "In {that country}?" (as before) — 🔴 country-detection-fixes (open item 134): EXCEPT when the
//      device time zone belongs to exactly one switched-on country, that country is THIS page's, and the zone is 3+ hours from every zone
//      of the IP country (lib/timezone-country.ts timezoneKeepsPage): then no strip (an NC device on /nc behind a French IP is home);
//   d. no `hg_ipc` (the IP country IS this page's), but the DEVICE time zone belongs to exactly one OTHER switched-on country and is 3+
//      hours from every zone of this page's country (lib/timezone-country.ts — the same rule; this script carries its ES5 copy) →
//      "In {the time zone's country}?";
//   e. otherwise no strip. Crawlers (a bot user agent) never get one.
// The time zone is read in the browser and stored nowhere. The zone map comes from country_settings.timezones of the switched-on countries —
// the same for every visitor. 🔴 country-detection-fixes (open item 139): it is no longer an attribute (every server-component attribute is
// also in the RSC payload, so it was sent twice): LocationZones puts it ONCE into the <head> as `self.__hgz` = "NC:Pacific/Noumea|FR:…"
// (every switched-on country → its zones; lib/location-zones-handoff.ts). The script works out which zones belong to exactly ONE country
// (only countries with a page count as a suggestion), this page's zones and the IP country's zones from it.
//
// THE INLINE SCRIPT right after it decides while the page is still being parsed (before the header below it exists, so before any paint
// that could move). It then writes "In {country}?" (the country's name in the page's language, from the map), the link's words and its
// address — the same page in that country, by the country menu's rule (lib/marketing-country.ts switchCountryPath: the address's first
// segment swapped; re-read at click time) — and reveals it. The elements it writes into carry suppressHydrationWarning, so React keeps what
// the script wrote. Not sticky: it scrolls away, and the header after it pins at top: 0 as before.
//   • "See local prices →" sets `hg_country` exactly as the country menu does (components/landing/CountryMenu.tsx: name, path, a year, lax)
//     and goes to that page.
//   • × only records the dismissal (90 days); it never sets `hg_country`.
//   • Each time it is shown, one POST to /api/location-banner says which rule (c or d), the page's country and the suggested one — country
//     codes only, nothing about the visitor — and the server logs it.
import { translatorFor } from '@/lib/i18n/translator'
import { regionNameIn } from '@/lib/region-name'
import { isRtlLang } from '@/lib/public-script'
import { COUNTRY_PATH_SEGMENTS } from '@/lib/marketing-country'
import { IP_COUNTRY_COOKIE, LOCATION_BANNER_CLOSED_COOKIE, LOCATION_BANNER_CLOSED_DAYS, VISITOR_COUNTRY_COOKIE, VISITOR_COUNTRY_MAX_AGE } from '@/lib/visitor-country-types'
import { FAR_MINUTES } from '@/lib/timezone-country'   // country-detection
import { putZoneText } from '@/lib/location-zones-handoff'   // country-detection-fixes (open item 139)
import { LocationZones } from './LocationZones'
import type { VisitorCountry } from '@/lib/visitor-country'
import '@/lib/i18n/catalog/locationBanner'
import s from './location-banner.module.css'

/** The placeholder the script swaps for the country's name. */
const NAME_SLOT = '%%C%%'

/** The decision and the writing — ES5, no dependencies, wrapped so a failure only leaves the strip hidden. */
export const LOCATION_BANNER_SCRIPT = `(function(){try{
var b=document.currentScript&&document.currentScript.previousElementSibling;if(!b||!b.hasAttribute('data-hg-locbar'))return;
if(/bot|crawl|spider|slurp|lighthouse/i.test(navigator.userAgent||''))return;
function k(n){var m=document.cookie.match(new RegExp('(?:^|; )'+n+'=([^;]*)'));return m?decodeURIComponent(m[1]):''}
if(k('${VISITOR_COUNTRY_COOKIE}'))return;
var cl=k('${LOCATION_BANNER_CLOSED_COOKIE}'),now=new Date().getTime();if(cl){var cd=parseInt(cl,10);if(!(cd>0)||now-cd<${LOCATION_BANNER_CLOSED_DAYS}*864e5)return}
var here=b.getAttribute('data-here'),sg=JSON.parse(b.getAttribute('data-s')||'{}'),c={};
(b.getAttribute('data-c')||'').split('|').forEach(function(e){var i=e.indexOf(':');if(i>0){var cc=e.slice(0,i);c[cc]=[e.slice(i+1),sg[cc]||cc.toLowerCase()]}});
var me=c[here];if(!me)return;
function cn(z){try{return new Intl.DateTimeFormat('en-US',{timeZone:z}).resolvedOptions().timeZone}catch(e){return null}}
function off(z,d){try{var p=new Intl.DateTimeFormat('en-US',{timeZone:z,hour12:false,year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'}).formatToParts(d),o={};for(var i=0;i<p.length;i++)o[p[i].type]=+p[i].value;return Math.round((Date.UTC(o.year,o.month-1,o.day,o.hour%24,o.minute)-Math.floor(d.getTime()/6e4)*6e4)/6e4)}catch(e){return null}}
function far(z,zs){var d=new Date(),m=off(z,d),n=0;if(m===null)return false;for(var i=0;i<zs.length;i++){if(!zs[i])continue;var t=off(zs[i],d);if(t===null)continue;n++;if(Math.abs(m-t)<${FAR_MINUTES})return false}return n>0}
var hp=Object.prototype.hasOwnProperty,zm={},zo={};String((typeof self!=='undefined'&&self.__hgz)||'').split('|').forEach(function(e){var i=e.indexOf(':');if(i>0){var cc=e.slice(0,i),zs=e.slice(i+1).split(',');zm[cc]=zs;for(var q=0;q<zs.length;q++){var y=zs[q];if(y)zo[y]=(!hp.call(zo,y)||zo[y]===cc)?cc:'-'}}});
function zc(z){var m={};for(var y in zo)if(hp.call(zo,y)&&zo[y]!=='-'&&c[zo[y]])m[y]=zo[y];
if(hp.call(m,z))return m[z];var w=cn(z);if(!w)return null;var sl=z.indexOf('/'),ar=sl>0?z.slice(0,sl+1):'';
for(var x in m)if(hp.call(m,x)&&(!ar||x.indexOf(ar)===0)&&cn(x)===w)return m[x];return null}
var ip=k('${IP_COUNTRY_COOKIE}').toUpperCase(),to='',rule='',tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||''}catch(e){}
if(ip&&ip!==here){if(c[ip]&&!(tz&&zc(tz)===here&&far(tz,zm[ip]||[]))){to=ip;rule='c'}}
else if(tz&&far(tz,zm[here]||[])){var tc=zc(tz);if(tc&&tc!==here&&c[tc]){to=tc;rule='d'}}
if(!to)return;
var h=function(){var p=location.pathname,pre='/'+me[1];if(p!==pre&&p.indexOf(pre+'/')!==0)return null;return '/'+c[to][1]+p.slice(pre.length)};
var u=h();if(!u)return;
var t=b.querySelector('[data-hg-locbar-text]'),a=b.querySelector('[data-hg-locbar-link]'),x=b.querySelector('[data-hg-locbar-close]');
t.textContent=b.getAttribute('data-q').replace('${NAME_SLOT}',c[to][0]);a.textContent=b.getAttribute('data-l');a.setAttribute('href',u);
a.addEventListener('click',function(){var n=h();if(n)a.setAttribute('href',n);try{document.cookie='${VISITOR_COUNTRY_COOKIE}='+encodeURIComponent(to)+'; path=/; max-age=${VISITOR_COUNTRY_MAX_AGE}; samesite=lax'}catch(e){}});
x.addEventListener('click',function(){document.cookie='${LOCATION_BANNER_CLOSED_COOKIE}='+new Date().getTime()+'; path=/; max-age=${LOCATION_BANNER_CLOSED_DAYS * 86400}; samesite=lax';b.removeAttribute('data-show')});
b.setAttribute('data-show','');
try{var lg=JSON.stringify({page:here,to:to,rule:rule});if(navigator.sendBeacon)navigator.sendBeacon('/api/location-banner',lg);else if(window.fetch)fetch('/api/location-banner',{method:'POST',body:lg,keepalive:true})}catch(e){}
}catch(e){}})()`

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

/** country-detection-fixes (open item 139): the zone map as the <head> carries it (`self.__hgz`) — EVERY switched-on country with its
 *  zones, "NC:Pacific/Noumea|FR:Europe/Paris,…" (a zone holding "|", ":" or "," is left out; a country with none is left out). The script
 *  derives the one-country zones, this page's zones and the IP country's zones from it. The same text for every visitor and every page. */
export function locationBannerZoneText(visitor: VisitorCountry): string {
  const zones = visitor.countryPage?.zones ?? {}
  return Object.entries(zones)
    .map(([code, zs]) => [code.toUpperCase(), zs.filter(z => typeof z === 'string' && z && !/[|:,]/.test(z))] as const)
    .filter(([code, zs]) => /^[A-Z]{2}$/.test(code) && zs.length > 0)
    .map(([code, zs]) => `${code}:${zs.join(',')}`).join('|')
}

/** The strip and its script, or nothing on a page that is not a country page (no country address to swap). */
export function LocationBanner({ visitor, locale }: { visitor: VisitorCountry; locale: string }) {
  if (!visitor.countryPage) return null
  const here = visitor.settings.countryCode
  if (!COUNTRY_PATH_SEGMENTS[here]) return null
  const t = translatorFor(locale, 'locationBanner')
  const attrs = locationBannerAttrs(visitor, locale)
  const zoneText = locationBannerZoneText(visitor)
  return (
    <>
      {zoneText ? <LocationZones k={putZoneText(zoneText)} /> : null}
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
