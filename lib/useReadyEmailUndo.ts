import { useEffect, useRef } from 'react'
import type { ShowToast } from './useToasts'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/orderCard'
import { staffFetch } from '@/lib/native/staffFetch'   // dashboard-auth-2: staff calls carry the sign-in, read at send time

// Shared "mark ready" deferred-email + undo machinery (extracted verbatim from the dashboard). Owns the
// per-order email timers, the 4s schedule, the undo (cancel email + revert status), and the
// beforeunload/unmount sendBeacon flush. Page-specifics are injected:
//   - refetch:        re-fetch the orders after an undo (dashboard fetchAll / KDS fetchAllRef.current).
//   - onUndoRestore:  optional page-specific revert side-effect (dashboard un-strikes its prep pills; KDS
//                     has none — the order simply re-appears in the cook view on refetch).
// The server side (action/route.ts: ready+defer_email, send_ready_email, undo_ready) is already shared,
// so KDS becomes a second consumer with no server change.
export function useReadyEmailUndo(opts: {
  token: string
  pin: string
  showToast: ShowToast
  refetch: () => void
  onUndoRestore?: (orderKey: string) => void
}) {
  const { token, pin, showToast, refetch, onUndoRestore } = opts
  const tCard = useT('orderCard')   // languages-1: the undo toast in the truck's language
  // Per-order deferred "ready" email timers — each Ready click fires the customer email after a 4s undo
  // window (independent of which toast is visible). undo clears the order's timer; tab-close flushes them.
  const pendingReadyEmails = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  // Fire the deferred customer "ready" email for one order. keepalive so it survives a near-simultaneous
  // navigation; the server guards on status==='ready' so a raced undo sends nothing.
  const sendReadyEmail = (orderKey: string) => {
    staffFetch('/api/dashboard/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ token, pin, action: 'send_ready_email', order_key: orderKey }) }).catch(() => {})
  }
  // Schedule the ready email 4s out (the undo window). Per-order timer so multiple readies each fire at
  // their own 4s, independent of which toast is currently visible. Re-readying clears the prior timer.
  const scheduleReadyEmail = (orderKey: string) => {
    const ex = pendingReadyEmails.current.get(orderKey); if (ex) clearTimeout(ex)
    const t = setTimeout(() => { pendingReadyEmails.current.delete(orderKey); sendReadyEmail(orderKey) }, 4000)
    pendingReadyEmails.current.set(orderKey, t)
  }
  // Undo a ready: cancel the pending email (clear+delete the timer → it never sends), revert the status
  // (undo_ready), and run any page-specific restore. Mirrors undo_collected (minus the slot rebuild —
  // ready never freed a slot).
  const undoReady = (orderKey: string, displayId: string | number) => {
    const t = pendingReadyEmails.current.get(orderKey); if (t) clearTimeout(t); pendingReadyEmails.current.delete(orderKey)
    onUndoRestore?.(orderKey)
    staffFetch('/api/dashboard/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, pin, action: 'undo_ready', order_key: orderKey }) }).then(() => refetch()).catch(() => {})
    showToast(tCard('reverted', { id: String(displayId) }))
  }
  // ── delivery-1: THE "ON ITS WAY" EMAIL — sent after the "Out for delivery" toast's undo window (7 s, the collected toast's).
  // Same machinery as the ready email: a per-order timer, cleared by an undo (so nothing is sent), flushed on tab close. The server
  // sends only to a delivery order that is still collected and has an email (action 'send_on_its_way_email').
  const pendingOnItsWay = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const sendOnItsWay = (orderKey: string) => {
    staffFetch('/api/dashboard/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ token, pin, action: 'send_on_its_way_email', order_key: orderKey }) }).catch(() => {})
  }
  const scheduleOnItsWayEmail = (orderKey: string, afterMs = 7000) => {
    const ex = pendingOnItsWay.current.get(orderKey); if (ex) clearTimeout(ex)
    const t = setTimeout(() => { pendingOnItsWay.current.delete(orderKey); sendOnItsWay(orderKey) }, afterMs)
    pendingOnItsWay.current.set(orderKey, t)
  }
  /** Cancel a pending "on its way" email (an undo within the window). True when one was pending. */
  const cancelOnItsWayEmail = (orderKey: string): boolean => {
    const t = pendingOnItsWay.current.get(orderKey)
    if (t) clearTimeout(t)
    return pendingOnItsWay.current.delete(orderKey)
  }

  // FLUSH on tab-close / unmount: any still-pending ready email is sent IMMEDIATELY via sendBeacon (a
  // normal fetch would be killed mid-unload). Clearing the timer first prevents a double-send; the
  // server's status==='ready' guard is the backstop.
  useEffect(() => {
    const flush = () => {
      pendingReadyEmails.current.forEach((timerId, orderKey) => {
        clearTimeout(timerId)
        try { navigator.sendBeacon?.('/api/dashboard/action', new Blob([JSON.stringify({ token, pin, action: 'send_ready_email', order_key: orderKey })], { type: 'application/json' })) } catch {}
      })
      pendingReadyEmails.current.clear()
      pendingOnItsWay.current.forEach((timerId, orderKey) => {
        clearTimeout(timerId)
        try { navigator.sendBeacon?.('/api/dashboard/action', new Blob([JSON.stringify({ token, pin, action: 'send_on_its_way_email', order_key: orderKey })], { type: 'application/json' })) } catch {}
      })
      pendingOnItsWay.current.clear()
    }
    window.addEventListener('beforeunload', flush)
    return () => { window.removeEventListener('beforeunload', flush); flush() }
  }, [token, pin])

  return { scheduleReadyEmail, undoReady, scheduleOnItsWayEmail, cancelOnItsWayEmail }
}
