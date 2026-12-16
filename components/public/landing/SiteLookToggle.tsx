'use client'

// components/public/landing/SiteLookToggle.tsx — site-look-1 (9 December 2026, docs/site-look-1-report.md)
// DEV ONLY: a small pill at the top-left of every marketing page, under the header (MarketingFrame renders it only outside production) that turns
// the "new look" switch (site-look.ts) on or off and reloads. Also honours ?look=new / ?look=old and ?pseudo=1 / ?pseudo=0 in the
// address: it writes the cookie and reloads once (only when the cookie changes). Marked data-dev-toolbar, so screenshots hide it.
import { useEffect } from 'react'
import { SITE_LOOK_COOKIE, SITE_LOOK_PSEUDO_COOKIE } from './site-look-names'

const write = (name: string, value: string | null) => {
  document.cookie = value === null ? `${name}=; path=/; max-age=0; samesite=lax` : `${name}=${value}; path=/; max-age=31536000; samesite=lax`
}
const read = (name: string) => document.cookie.split('; ').find(c => c.startsWith(name + '='))?.slice(name.length + 1) ?? null

export function SiteLookToggle({ on }: { on: boolean }) {
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    let changed = false
    const look = q.get('look'), pseudo = q.get('pseudo')
    // release-17: ON is the default (no cookie, or `new`); OFF is the cookie `old`
    if (look === 'new' && read(SITE_LOOK_COOKIE) === 'old') { write(SITE_LOOK_COOKIE, null); changed = true }
    if ((look === 'old' || look === 'off') && read(SITE_LOOK_COOKIE) !== 'old') { write(SITE_LOOK_COOKIE, 'old'); changed = true }
    if (pseudo === '1' && read(SITE_LOOK_PSEUDO_COOKIE) !== '1') { write(SITE_LOOK_PSEUDO_COOKIE, '1'); changed = true }
    if (pseudo === '0' && read(SITE_LOOK_PSEUDO_COOKIE) !== null) { write(SITE_LOOK_PSEUDO_COOKIE, null); changed = true }
    if (changed) location.reload()
  }, [])
  return (
    <button type="button" data-dev-toolbar="" data-site-look-toggle={on ? 'on' : 'off'} aria-pressed={on}
      onClick={() => { write(SITE_LOOK_COOKIE, on ? 'old' : null); location.reload() }}
      // pinned from the TOP-LEFT corner, just under the header: a fixed element pinned to the right or the bottom jumped (a layout shift)
      // on the comparison page, whose wide table briefly resizes the layout viewport while scrolling; the top-left corner never moves
      style={{ position: 'fixed', top: 84, left: 8, zIndex: 2147483000, padding: '6px 12px', borderRadius: 999,
        border: '1px solid #0F2440', background: on ? '#F26B1D' : '#FFFFFF', color: on ? '#FFFFFF' : '#0F2440',
        font: '600 12px/1.2 system-ui, sans-serif', whiteSpace: 'nowrap', width: 'max-content', contain: 'layout', cursor: 'pointer', boxShadow: '0 4px 12px rgba(0,0,0,.15)' }}>
      {`Dev · new look: ${on ? 'ON' : 'OFF'}`}
    </button>
  )
}
