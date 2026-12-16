// lib/slot-fit-message.ts
// ── "ORDER WON'T FIT" — THE WORDS, BUILT ONLY FROM fitOrderBackward's `why` (18 September 2026) ─────
//
// 🔴 THIS MODULE DOES NO ARITHMETIC ABOUT CAPACITY. Every number it prints was recorded by
// fitOrderBackward at the moment that verdict was taken (lib/slot-availability.ts, FitWhy). It formats
// and it pluralises; it never adds, compares against a ceiling, or decides anything.
//
// ── WHY THE OLD WORDING WAS REPLACED ───────────────────────────────────────────────────────────────
// The old confirm re-derived its own figures from `bound_by` and said, for 9 pizzas at 18:45 on an
// 8-batch grill: "Pizza can be made 8 at a time. Around 18:15–18:45 it would need 16." 🔴 SIXTEEN IS
// NOT A THING THAT EXISTS. It is two separate batches — 8 already cooking in one window, 8 of this
// order in the same window — summed into a number no oven will ever hold and no operator can act on.
// It also hid the real answer: ONE of the two batches this order needs has room, the other is full.
// So the rule below is: NEVER PRINT A TOTAL LARGER THAN ONE BATCH OR THE KITCHEN CAP. Print the
// windows, and for each, what is in it and what is free.
import type { FitWhy } from '@/lib/slot-availability'

export interface FitMessage {
  /** "Can\u2019t be ready by 18:45" (19 September 2026; was "Order won't fit at 18:45" — it named the
   *  outcome, not the reason, and every line beneath it is about COOKING TIME). The lines are unchanged. */
  title: string
  /** One sentence per blocking reason, each followed by its own window lines. Render in order. */
  lines: string[]
}

/** Minutes from midnight → "HH:MM", day-wrapped like the rest of the engine's display helpers. */
export function fitMins(m: number): string {
  const v = ((Math.round(m) % 1440) + 1440) % 1440
  return `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`
}

/**
 * Turn `why` into the operator's popup.
 *
 * @param slotLabel  the collection time as displayed, e.g. "18:45" — every sentence ends at it.
 * @param catLabel   engine key → the category's display name EXACTLY AS STORED. The engine only ever
 *                   sees a lowercase key (orderItemsToQtyByCat lowercases), and menu_categories.name is
 *                   the truck's own spelling, so the caller — which holds that map — supplies it. The
 *                   fallback capitalises, which is only ever reached for a category that has vanished
 *                   from the menu between the fit and the render.
 * @param clock      "HH:MM" → the truck's style (Language Phase 2): the caller passes lib/time-utils `formatTime` with
 *                   the truck's settings, so the window times read GB "18:15" exactly as before and US "6:15 PM". The
 *                   caller formats `slotLabel` the same way (formatSlot). Without it the windows read as the engine's
 *                   24-hour "HH:MM", as they always did. (A function, not the settings, so this module stays import-free.)
 */
// languages-1 (22 October 2026): `t` — the popup's sentences in the truck's language (`addOrder.fitMessage`), passed by the screen.
// This module stays import-free (the engine harnesses compile lib/ on its own); the English templates below are its default and
// are exactly the en-GB messages. Numbers go in as plain strings, so they read as they always have.
export function buildFitMessage(args: { slotLabel: string; why: FitWhy; catLabel?: (cat: string) => string; clock?: (hhmm: string) => string; t?: (key: string, values?: Record<string, string>) => string }): FitMessage {
  const { slotLabel, why } = args
  const say = (key: string, values: Record<string, string>, english: string) => (args.t ? args.t(`fitMessage.${key}`, values) : english)
  const clock = (m: number) => (args.clock ? args.clock(fitMins(m)) : fitMins(m))
  const label = (cat: string) => args.catLabel?.(cat) || (cat.charAt(0).toUpperCase() + cat.slice(1))
  const lines: string[] = []

  for (const w of why) {
    if (w.kind === 'batch') {
      const Cat = label(w.cat)
      lines.push(say('batchLine', { cat: Cat, batch: String(w.batch), mins: String(w.prepMins) }, `${Cat}: ${w.batch} at a time, every ${w.prepMins} minutes.`))
      const N = w.windows.length
      // M = windows that could take this order's share as it stands. A category only appears in `why`
      // when at least one of its windows is OVER, so M < N always — the M === N arm below is
      // unreachable by construction and exists so a future change cannot produce a missing sentence.
      const M = w.windows.filter(x => x.free >= x.share).length
      if (N === 1) {
        lines.push(say('batchOne', { slot: slotLabel }, `This order needs 1 batch to be ready by ${slotLabel}, and it doesn't have room.`))
      } else if (M === 0) {
        lines.push(say('batchNone', { n: String(N), slot: slotLabel }, `This order needs ${N} batches to be ready by ${slotLabel}, and none has room.`))
      } else if (M === 1) {
        lines.push(say('batchOneRoom', { n: String(N), slot: slotLabel }, `This order needs ${N} batches to be ready by ${slotLabel}, but only 1 has room.`))
      } else {
        lines.push(say('batchSome', { n: String(N), m: String(M), slot: slotLabel }, `This order needs ${N} batches to be ready by ${slotLabel}, but only ${M} have room.`))
      }
      for (const win of w.windows) {
        const span = `${clock(win.startMins)}–${clock(win.endMins)} · ${Cat}`
        const sv = { start: clock(win.startMins), end: clock(win.endMins), cat: Cat }
        if (win.free <= 0) lines.push(say('windowFull', sv, `${span} · Full`))
        else if (win.free >= win.share) lines.push(say('windowFree', { ...sv, free: String(win.free) }, `${span} · ${win.free} free`))
        else lines.push(say('windowShort', { ...sv, free: String(win.free), share: String(win.share) }, `${span} · ${win.free} free, needs ${win.share}`))
      }
    } else if (w.kind === 'kitchen') {
      lines.push(say('kitchen', { cap: String(w.cap), start: clock(w.startMins), end: clock(w.endMins), existing: String(w.existing), add: String(w.add) }, `Your kitchen cooks up to ${w.cap} items at a time. Between ${clock(w.startMins)} and ${clock(w.endMins)} it's already cooking ${w.existing}, and this order needs ${w.add} more.`))
    } else if (w.byNow) {
      lines.push(say('tooSoon', { cat: label(w.cat), slot: slotLabel }, `It\u2019s too late to start cooking ${label(w.cat)} for ${slotLabel}.`))
    } else {
      lines.push(say('beforeOpen', { cat: label(w.cat), slot: slotLabel }, `${label(w.cat)} for ${slotLabel} would need to start cooking before your event opens.`))
    }
  }
  return { title: say('title', { slot: slotLabel }, `Can\u2019t be ready by ${slotLabel}`), lines }
}
