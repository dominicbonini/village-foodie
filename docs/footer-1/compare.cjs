// Phone proof: every <before>/<name>.png at a phone width equals <after>/<name>.png pixel for pixel, and every element that is
// visible in the before footer has the same box (x, y, w, h) and text after. The new elements (column wrappers are display:contents
// so they have no box; the headings are 1px and clipped) are listed separately.
const fs = require('fs'), path = require('path')
const { PNG } = require('/Users/dominicbonini/dev/village-foodie/node_modules/pngjs')
const [bdir, adir, widths = '360,390,430,720'] = process.argv.slice(2)
const W = widths.split(',')
const B = JSON.parse(fs.readFileSync(path.join(bdir, 'measures.json'))), A = JSON.parse(fs.readFileSync(path.join(adir, 'measures.json')))
let bad = 0; const rows = []
for (const name of Object.keys(B)) {
  if (!W.includes(name.split('-').pop())) continue
  const pb = PNG.sync.read(fs.readFileSync(path.join(bdir, name + '.png'))), pa = PNG.sync.read(fs.readFileSync(path.join(adir, name + '.png')))
  let diff = 0
  if (pb.width !== pa.width || pb.height !== pa.height) diff = -1
  else for (let i = 0; i < pb.data.length; i += 4) if (pb.data[i] !== pa.data[i] || pb.data[i + 1] !== pa.data[i + 1] || pb.data[i + 2] !== pa.data[i + 2] || pb.data[i + 3] !== pa.data[i + 3]) diff++
  // boxes: every visible element with text or an image, matched by (tag, text, href)
  const key = e => `${e.tag}|${e.text}|${e.href || ''}|${e.cls.replace(/\b(foot-(faq|about|contact|legal|copy))\b/g, '').trim()}`
  const leaf = e => (e.text || e.tag === 'img' || e.tag === 'svg') && !(e.w <= 1 && e.h <= 1)
  const bl = B[name].els.filter(leaf), al = A[name].els.filter(leaf)
  const am = new Map(); for (const e of al) { const k = key(e); (am.get(k) || am.set(k, []).get(k)).push(e) }
  const moved = []
  for (const e of bl) { const c = (am.get(key(e)) || []).shift(); if (!c) moved.push(`missing ${key(e)}`); else if (c.x !== e.x || c.y !== e.y || c.w !== e.w || c.h !== e.h) moved.push(`${key(e)} ${e.x},${e.y},${e.w}x${e.h} → ${c.x},${c.y},${c.w}x${c.h}`) }
  const extra = [...am.values()].flat().map(key)
  const ok = diff === 0 && !moved.length && !extra.length
  if (!ok) bad++
  rows.push({ name, size: `${pb.width}x${pb.height}`, pixelsDifferent: diff, boxesCompared: bl.length, moved, extraVisible: extra, newTiny: A[name].els.filter(e => e.w <= 1 && e.h <= 1).map(e => e.tag + ':' + (e.text || e.cls)) })
  console.log(`${ok ? '✓' : '🔴'} ${name}: ${pb.width}x${pb.height}, ${diff} pixel(s) different, ${bl.length} boxes compared, ${moved.length} moved, ${extra.length} new visible`)
  if (!ok) console.log('   ', JSON.stringify({ moved: moved.slice(0, 5), extra: extra.slice(0, 5) }))
}
fs.writeFileSync(path.join(adir, 'phone-proof.json'), JSON.stringify(rows, null, 1))
console.log(bad ? `🔴 ${bad} differ` : `✓ all ${rows.length} phone footers identical`)
process.exit(bad ? 1 : 0)
