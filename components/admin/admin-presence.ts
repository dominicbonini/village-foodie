'use client'
// components/admin/admin-presence.ts — admin-access-refresh (23 December 2026, docs/admin-access-refresh-report.md): the two small hooks the
// demo screens use to decide whether an admin's menu belongs on the page — with NO import of the menu itself, so a customer page can ask
// them while the menu (components/admin/DemoAdminMenu.tsx → UserMenu) stays out of its bundle until an admin is actually there.
import { useEffect, useState, useSyncExternalStore } from 'react'
import { nativeAuthHeader } from '@/lib/native/session'

export type ServerAdmin = { admin: boolean; name: string | null; email: string | null }
const NOBODY: ServerAdmin = { admin: false, name: null, email: null }

/** Asks /api/auth/me once when `enabled` (the cookie on the web, the native Bearer in the app); `admin` is true only when the
 *  server answers is_admin === true. */
export function useServerAdmin(enabled: boolean): ServerAdmin {
  const [me, setMe] = useState<ServerAdmin>(NOBODY)
  useEffect(() => {
    if (!enabled) return
    let off = false
    nativeAuthHeader().then(h => fetch('/api/auth/me', { headers: h, cache: 'no-store' })).then(r => r.json())
      .then(d => { if (!off && d?.is_admin === true) setMe({ admin: true, name: d.first_name || d.name || null, email: d.email || null }) })
      .catch(() => null)
    return () => { off = true }
  }, [enabled])
  return me
}

const noSubscribe = () => () => {}
/** True inside an iframe (read from the window, so it is right from the first client render; false on the server). */
export function useInFrame(): boolean {
  return useSyncExternalStore(noSubscribe, () => window.self !== window.top, () => false)
}
