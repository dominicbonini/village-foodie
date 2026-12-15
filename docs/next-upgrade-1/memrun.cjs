// next-upgrade-1 memory run: node memrun.cjs <label> <outfile>
// Starts ONE `next dev` on :3200 from a cold .next/dev, opens 6 pages then 40 more landings in a real browser (Chromium), and records
// the dev server's memory (RSS of the whole process tree: `next dev` and every child, from `ps`) — idle, after the first six, after all
// 46, and the peak seen. Stops the server at the end.
const { spawn, execSync } = require('child_process')
const fs = require('fs'), path = require('path')
const REPO = '/Users/dominicbonini/dev/village-foodie'
const pw = require(path.join(REPO, 'node_modules/playwright'))
const [label, outfile] = process.argv.slice(2)
const PORT = 3200, BASE = `http://hatchgrab.localhost:${PORT}`
const FIRST = ['/uk', '/de', '/ae', '/uk/features', '/uk/comparison/food-truck-ordering-system', '/admin']
const MORE = ['fr', 'es', 'it', 'pt', 'nl', 'se', 'dk', 'no', 'pl', 'cz', 'hu', 'sk', 'ro', 'hr', 'si', 'fi', 'ee', 'lv', 'lt', 'gr', 'bg', 'br', 'my', 'jp', 'hk', 'th',
  'il', 'tr', 'kr', 'tw', 'ua', 'kz', 'ge', 'am', 'mn', 'bd', 'np', 'al', 'mk', 'et'].map(s => '/' + s)
const tree = pid => { const out = execSync('ps -A -o pid=,ppid=,rss=').toString().trim().split('\n').map(l => l.trim().split(/\s+/).map(Number)); const kids = new Set([pid]); let grew = true
  while (grew) { grew = false; for (const [p, pp] of out) if (kids.has(pp) && !kids.has(p)) { kids.add(p); grew = true } }
  return { mb: Math.round(out.filter(([p]) => kids.has(p)).reduce((a, [, , r]) => a + r, 0) / 1024), procs: kids.size } }
const sleep = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  fs.rmSync(path.join(REPO, '.next/dev'), { recursive: true, force: true })
  const dev = spawn(path.join(REPO, 'node_modules/.bin/next'), ['dev', '-p', String(PORT)], { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], detached: false })
  let log = ''; dev.stdout.on('data', d => { log += d }); dev.stderr.on('data', d => { log += d })
  for (let i = 0; i < 120 && !/Ready in/.test(log); i++) await sleep(500)
  const version = (/Next\.js ([\d.]+)/.exec(log) || [])[1]
  let peak = 0; const sample = () => { const t = tree(dev.pid); peak = Math.max(peak, t.mb); return t }
  const ticker = setInterval(sample, 1000)
  await sleep(3000); const idle = sample()
  const b = await pw.chromium.launch(); const status = {}
  const open = async u => { const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } }); const p = await ctx.newPage(); const t0 = Date.now()
    const r = await p.goto(BASE + u, { waitUntil: 'load', timeout: 300000 }).catch(e => ({ status: () => 'ERR ' + e.message.slice(0, 60) }))
    status[u] = `${r.status()} ${p.url().replace(BASE, '')} ${Date.now() - t0}ms`; await ctx.close() }
  for (const u of FIRST) await open(u)
  await sleep(10000); const afterSix = sample()
  for (const u of MORE) await open(u)
  await sleep(10000); const afterAll = sample()
  const later = []; for (const s of [60, 120, 180]) { await sleep(s === 60 ? 50000 : 60000); later.push({ s, ...sample() }) }
  clearInterval(ticker); await b.close()
  dev.kill('SIGTERM'); await sleep(3000); try { process.kill(dev.pid, 0); dev.kill('SIGKILL') } catch {}
  // anything still listening on the port is ours: stop it
  try { execSync(`lsof -ti tcp:${PORT} | xargs kill`, { stdio: 'ignore' }) } catch {}
  const res = { label, version, idle, afterSix, afterAll, later, peakMb: peak, pages: FIRST.length + MORE.length, status }
  fs.writeFileSync(outfile, JSON.stringify(res, null, 1))
  console.log(JSON.stringify({ label, version, idleMb: idle.mb, afterSixMb: afterSix.mb, afterAllMb: afterAll.mb, laterMb: later.map(l => l.mb), peakMb: peak, procs: afterAll.procs }))
  console.log(Object.entries(status).filter(([, s]) => !/^200 /.test(s)).map(([u, s]) => `${u}: ${s}`).join('\n'))
})().catch(e => { console.error(e); process.exit(1) })
