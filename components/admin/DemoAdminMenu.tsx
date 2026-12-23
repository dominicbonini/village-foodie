'use client'
// components/admin/DemoAdminMenu.tsx — admin-access-refresh (23 December 2026, docs/admin-access-refresh-report.md): an ADMIN's way back
// to Admin from a demo screen. On the iPhone app there is no back button, so a demo opened from Admin › Demos was a dead end.
//   • THE EXISTING MENU: components/dashboard/UserMenu.tsx with its existing "🔐 Admin" entry — no new design. No identity row, no
//     Sign out, no native device items (deviceItems={false}); what is left is Admin and the two legal links.
//   • ADMINS ONLY, FROM THE SERVER: rendered only when /api/auth/me (the cookie on the web, the native Bearer in the app) answers
//     is_admin === true. For everyone else it renders NOTHING — no element at all, so a visitor's or operator's page is unchanged.
//   • NEVER INSIDE A FRAME: the walkthrough's laptop layout frames the order page and the dashboard; the walkthrough's own top bar
//     carries the menu, so a framed page does not show a second one (and Admin never opens inside a frame).
// The two hooks live in components/admin/admin-presence.ts (no menu import), so the order page and the kitchen screen can load THIS
// module with next/dynamic only when an admin is there — a visitor downloads neither the menu's code nor its words.
// Used by: the demo kitchen screen (app/(app)/dashboard/[token]/kds/page.tsx, which already knows `isAdmin`), the demo order page's
// header (app/(app)/trucks/[slug]/order/page.tsx) and the walkthrough (components/demo/DemoWalkthrough.tsx). The demo DASHBOARD uses
// its own UserMenu, now shown to an admin at every width (app/(app)/dashboard/[token]/page.tsx).
import UserMenu from '@/components/dashboard/UserMenu'
import { useServerAdmin, useInFrame } from '@/components/admin/admin-presence'

export default function DemoAdminMenu({ token, enabled = true, admin, name, email, align }: {
  /** Handed to UserMenu (its legal links need nothing else here; the device items that use it are off). */
  token: string
  /** Ask the server at all (false → render nothing, fetch nothing). */
  enabled?: boolean
  /** A page that already asked /api/auth/me passes its answer; then nothing is fetched here. */
  admin?: boolean
  /** With `admin`: the signed-in admin's name and email, for the avatar's initial (else it shows "?", as a demo's avatar does). */
  name?: string | null
  email?: string | null
  /** The dropdown's edge (UserMenu's `align`; right by default). */
  align?: 'left' | 'right'
}) {
  const asked = useServerAdmin(enabled && admin === undefined)
  const framed = useInFrame()
  const isAdmin = admin === undefined ? asked.admin : admin
  if (!enabled || !isAdmin || framed) return null
  return (
    <span data-demo-admin-menu>
      <UserMenu
        operatorName={admin === undefined ? asked.name : (name ?? null)}
        userEmail={admin === undefined ? asked.email : (email ?? null)}
        token={token}
        isAdmin
        showIdentity={false}
        showSignOut={false}
        deviceItems={false}
        align={align}
      />
    </span>
  )
}
