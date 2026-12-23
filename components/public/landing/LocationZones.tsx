'use client'
// components/public/landing/LocationZones.tsx — country-detection-fixes (23 December 2026, open item 139): puts the location strip's zone map
// into the page's <head> ONCE, as HTML only (lib/location-zones-handoff.ts explains the hand-over). Renders nothing; in the browser
// useServerInsertedHTML does nothing, so hydration sees the same empty output.
import { useRef } from 'react'
import { useServerInsertedHTML } from 'next/navigation'
import { takeZoneText, zoneScriptBody } from '@/lib/location-zones-handoff'

export function LocationZones({ k }: { k: string }) {
  const sent = useRef(false)
  useServerInsertedHTML(() => {
    if (sent.current) return null   // Next asks again at every flush: once is enough
    sent.current = true
    const text = takeZoneText(k)
    return text ? <script dangerouslySetInnerHTML={{ __html: zoneScriptBody(text) }} /> : null
  })
  return null
}
