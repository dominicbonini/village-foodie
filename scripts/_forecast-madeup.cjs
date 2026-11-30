// scripts/_forecast-madeup.cjs — forecast-3 / forecast-4 (30 November 2026): THE MADE-UP 20-MARKET HISTORY, in one place, for the harness
// (scripts/forecast-3.cjs §5) and the range's calibration (scripts/forecast-3-proofs.cjs --calibrate), so both use exactly the same markets.
// 20 markets over Jan–Apr 2026 (17:00–20:00): Fridays at place A (~40 units), Tuesdays at place B (~25), five one-offs at C (~15); a renamed
// dish, a sold-out dish (logged), one with no logged time, a late confirm, an unmatched name — and 1 private event. Seeded, so it never
// changes. `MK` and `FC` are the bundled lib/forecast/markets.ts and forecast.ts.
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness module, like every scripts/*.cjs */
'use strict'
const H = 3_600_000

function madeUpHistory(MK, FC) {
  const line = (key, qty, placedMs, options = [], dish = key) => ({ key, dish, qty, options, placedMs })
  const hm = (id, date, startMs, ls, extra = {}) => ({ id, date, weekday: MK.weekdayOf(date), place: 'place:p1', isPrivate: false, startMs, endMs: startMs + 3 * H, openedMs: null, lines: ls, soldOut: {}, ...extra })
  const resolve = FC.dishResolver([{ id: 'd2', name: 'Pepperoni', is_active: true }, { id: 'd9', name: 'Old one', is_active: false }, { id: 'd1', name: 'Margherita', is_active: true }, { id: 'd1x', name: 'Margherita', is_active: false }],
    [{ id: 'd2', oldName: 'Pepperoni Classic', newName: 'Pepperoni', atMs: Date.UTC(2026, 1, 15) }])
  let rnd = 7; const rand = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648
  const dishes = [['Margherita', 0.4], ['Pepperoni', 0.3], ['Veggie', 0.2], ['Garlic bread', 0.1]]
  const hist = []
  const day = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const plan = []
  for (let i = 0; i < 8; i++) plan.push({ date: new Date(Date.UTC(2026, 0, 2 + 7 * i)), place: 'place:A', base: 40 })
  for (let i = 0; i < 7; i++) plan.push({ date: new Date(Date.UTC(2026, 0, 6 + 7 * i)), place: 'place:B', base: 25 })
  for (let i = 0; i < 5; i++) plan.push({ date: new Date(Date.UTC(2026, 0, 4 + 11 * i)), place: 'name:fair|', base: 15 })
  plan.sort((a, b) => a.date - b.date)
  plan.forEach((pm, i) => {
    const date = day(pm.date.getUTCFullYear(), pm.date.getUTCMonth() + 1, pm.date.getUTCDate())
    const start = Date.UTC(pm.date.getUTCFullYear(), pm.date.getUTCMonth(), pm.date.getUTCDate(), 17)
    const total = Math.round(pm.base * (0.8 + 0.4 * rand()))
    const ls = []
    for (let u = 0; u < total; u++) {
      const r = rand(); let acc = 0; let dish = dishes[0][0]
      for (const [n, w] of dishes) { acc += w; if (r <= acc) { dish = n; break } }
      if (dish === 'Pepperoni' && start < Date.UTC(2026, 1, 15)) dish = 'Pepperoni Classic'
      if (i === 5 && u === 0) dish = 'Mystery special'
      const ahead = rand() < 0.45
      const placed = ahead ? start - (1 + rand() * 70) * H : start + rand() * 3 * H
      const r2 = resolve(dish, placed)
      ls.push(line(r2.key, 1, placed, rand() < 0.3 ? ['Extra cheese'] : [], r2.dish))
    }
    const extra = {}
    if (i === 9) extra.soldOut = { [resolve('Margherita', start).key]: { atMs: start + 90 * 60_000 } }
    if (i === 13) extra.soldOut = { [resolve('Veggie', start).key]: { atMs: null } }
    if (i === 11) extra.openedMs = start - 2 * H
    hist.push(hm(`M${i}`, date, start, ls, { place: pm.place, ...extra }))
  })
  hist.push(hm('PRIV', '2026-03-01', Date.UTC(2026, 2, 1, 17), [line('id:d1', 300, Date.UTC(2026, 2, 1, 10))], { isPrivate: true, place: 'place:A' }))
  return hist
}

module.exports = { madeUpHistory }
