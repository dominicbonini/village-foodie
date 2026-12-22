// lib/regular-pitches/can-trade.ts — repeat-events (22 December 2026). May the top-up make dates for this truck today? (spec: "Stop
// topping up when the truck is inactive, not on a plan, billing paused or otherwise can't trade".) Pure.
import { isDemoIdentifier } from '@/lib/demo'

export function truckCanTrade(t: { id: string; active?: boolean | null; excluded?: boolean | null; plan?: string | null }, billingPaused: boolean): boolean {
  return t.active !== false && t.excluded !== true && !isDemoIdentifier(t.id) && !!t.plan && !billingPaused
}
