// next-upgrade-1: against `next start` (the production build) on :3300 — cache headers of the comparison page and the landing (twice
// each), and the proxy's answers (country 404s, the host rule, redirects). node prodcheck.cjs <outfile>
const fs = require('fs')
const H = 'http://hatchgrab.localhost:3300', L = 'http://localhost:3300'
const pick = r => ({ status: r.status, location: r.headers.get('location') || undefined, cache: r.headers.get('x-nextjs-cache') || undefined, cc: r.headers.get('cache-control') || undefined,
  prerender: r.headers.get('x-nextjs-prerender') || undefined, stale: r.headers.get('x-nextjs-stale-time') || undefined, vary: r.headers.get('vary') || undefined })
;(async () => {
  const out = {}
  const get = async (k, url) => { const r = await fetch(url, { redirect: 'manual' }); await r.arrayBuffer(); out[k] = pick(r) }
  const frHtml = await (await fetch(`${H}/fr`)).text()
  const FR = (/href="(\/fr\/[^"]+)" class="foot-compare"/.exec(frHtml) || [])[1] || '/fr/none'
  out['(the French comparison address, from /fr\'s footer)'] = FR
  for (const i of [1, 2]) {
    await get(`comparison uk #${i}`, `${H}/uk/comparison/food-truck-ordering-system`)
    await get(`comparison fr #${i}`, `${H}${FR}`)
    await get(`landing uk #${i}`, `${H}/uk`)
    await get(`features uk #${i}`, `${H}/uk/features`)
  }
  await get('comparison json twin', `${H}/uk/comparison/food-truck-ordering-system.json`)
  await get('proxy: unknown country /zz', `${H}/zz`)
  await get('proxy: unknown country /zz/features', `${H}/zz/features`)
  await get('proxy: /de/contact (no per-country contact)', `${H}/de/contact`)
  await get('proxy: /uk on a non-HatchGrab host', `${L}/uk`)
  await get('proxy: / on HatchGrab', `${H}/`)
  await get('proxy: /landing', `${H}/landing`)
  await get('proxy: /UK (upper case)', `${H}/UK`)
  await get('a missing page /uk/nothing-here', `${H}/uk/nothing-here`)
  fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1))
  for (const [k, v] of Object.entries(out)) console.log(k.padEnd(48), JSON.stringify(v))
})().catch(e => { console.error(e); process.exit(1) })
