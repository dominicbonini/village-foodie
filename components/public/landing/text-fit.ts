// components/public/landing/text-fit.ts — landing-local-1 (14 December 2026, docs/landing-local-1-report.md)
// Sample dish names that do not fit their row (long translations, full-width CJK names, the wider local prices ₺350 / ¥750 / R$ 19)
// used to end in "…". fitText shrinks a font-size factor — a CSS variable the row's font-size is multiplied by, 1 = the design size —
// in 0.02 steps until none of the names is cut off, down to `floor` (below that the "…" stays). Every line height these rows use is
// fixed in the CSS (or the row's height is), so shrinking moves nothing: no layout shift. Called by the hero's and the chalkboard's
// islands; without JavaScript the design size and the "…" stay.

/** Cut off: wider than its box — or, for a name allowed two lines (white-space not nowrap), taller (a third line clamped away). The
 *  height is not compared on one-line text, whose tall scripts (Thai, Myanmar) may reach past a fixed line height without being cut. */
export const cutOff = (el: HTMLElement) => el.getClientRects().length > 0 && (el.scrollWidth > el.clientWidth + 0.5
  || (getComputedStyle(el).whiteSpace !== 'nowrap' && el.scrollHeight > el.clientHeight + 1))

/** Shrinks `name` on `host` until no element of `targets()` is cut off; returns whether they all fit (false: still cut at `floor`). */
export function fitText(host: HTMLElement, name: string, targets: () => HTMLElement[], floor = 0.7): boolean {
  let f = 1
  host.style.setProperty(name, '1')
  while (f > floor + 1e-9 && targets().some(cutOff)) {
    f = Math.round((f - 0.02) * 100) / 100
    host.style.setProperty(name, String(f))
  }
  return !targets().some(cutOff)
}

/** Runs `fit` now, when the page's fonts have loaded, whenever another font finishes loading (the chalkboard's Caveat arrives
 *  later) and when `host` changes size; returns the clean-up. */
export function keepFitted(host: HTMLElement, fit: () => void): () => void {
  let frame = 0
  const soon = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(fit) }
  fit()
  let live = true
  document.fonts?.ready.then(() => { if (live) soon() })
  document.fonts?.addEventListener?.('loadingdone', soon)
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : null
  ro?.observe(host)
  return () => { live = false; cancelAnimationFrame(frame); document.fonts?.removeEventListener?.('loadingdone', soon); ro?.disconnect() }
}
