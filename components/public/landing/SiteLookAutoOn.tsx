'use client'

// components/public/landing/SiteLookAutoOn.tsx — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// /dev/landing-preview turns the "new look" switch (site-look.ts) ON by itself: the preview's new header and new footer
// (landing-sections.ts HeroNew / FooterNew) each render this, which writes the dev cookie once, so the marketing pages you go on to
// open from the preview show the same header and footer. Renders nothing; does nothing in production.
//
// landing-page-10 (10 Dec 2026) — WHY THE DESKTOP FEATURES PAGE SHOWED THE OLD LOOK: the cookie belongs to the host that wrote it. On a
// desktop the preview is usually opened at localhost:3000, so the cookie went to `localhost` only — but the marketing pages live on the
// HatchGrab host (hatchgrab.localhost:3000), which never received it (and localhost:3000/uk/features is a 404: that host serves no
// marketing page). On the phone the preview and /features share one address (hatchgrab.<IP>.nip.io), so it worked there.
// So, on a host that is NOT a HatchGrab one, a plain click on one of the preview's same-site links (/uk/features, /uk/faq, /contact…)
// goes to the same path on the HatchGrab dev host with ?look=new, which the dev toggle (SiteLookToggle.tsx) turns into that host's
// cookie. A bare IP becomes hatchgrab.<IP>.nip.io (a bare IP is a 404 there too). Development only; on a HatchGrab host nothing changes.
import { useEffect } from 'react'

/** The HatchGrab dev host for this one, or null when this already is one. */
export function hatchGrabDevHost(loc: Pick<Location, 'hostname' | 'port'>): string | null {
  if (/^hatchgrab\./i.test(loc.hostname)) return null
  const name = /^\d{1,3}(\.\d{1,3}){3}$/.test(loc.hostname) ? `hatchgrab.${loc.hostname}.nip.io` : `hatchgrab.${loc.hostname}`
  return loc.port ? `${name}:${loc.port}` : name
}

let listening = false   // header and footer both render this: one listener

export function SiteLookAutoOn() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return
    // release-17: the new look is the default (no cookie needed), so this no longer writes one — and no longer undoes the dev pill's
    // `hg-look=old` when the landing is opened. Only the hop to the HatchGrab dev host (below) is left.
    const host = hatchGrabDevHost(location)
    if (!host || listening) return
    listening = true
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      const href = a?.getAttribute('href')
      if (!a || !href || !href.startsWith('/') || href.startsWith('//') || href.startsWith('/dev/') || a.target === '_blank') return
      const url = new URL(href, `${location.protocol}//${host}`)
      url.searchParams.set('look', 'new')
      e.preventDefault()
      location.assign(url.toString())
    }
    document.addEventListener('click', onClick, true)
    return () => { document.removeEventListener('click', onClick, true); listening = false }
  }, [])
  return null
}
