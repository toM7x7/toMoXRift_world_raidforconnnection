/**
 * 撮影の下見用。読みこみ済みのページを何枚か用意しておき、台本を直すたびにすぐ撮る。
 *   node scripts/pv9/studio.mjs [枚数=4]     … 立ち上げておく（127.0.0.1:5496）
 *   curl "127.0.0.1:5496/scout?names=b1,b2&at=0,10&cols=4"   … 撮って、まとめ画像の場所と所要時間を返す
 */
import { createServer } from 'node:http'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { rig, root } from './rig.mjs'
import { LOOK } from './film.mjs'

const size = +(process.argv[2] ?? 4), pool = [], L = LOOK.scout
const warm = async () => {
  const r = await rig({ width: L.width, blur: L.blur, ss: L.ss, quality: L.quality })
  try { await r.init({ settle: 400 }); return r } catch (e) { console.log('用意できない', String(e).slice(0, 300)); await r.close().catch(() => {}); return null }
}
// 混んでいるパソコンで動かすので、同時に開くページは少なく。用意は 1 枚ずつ順に
let chain = Promise.resolve()
const refill = () => { while (pool.length < size) pool.push(chain = chain.then(warm, warm)) }
refill()
createServer(async (q, res) => {
  const u = new URL(q.url, 'http://x'), t0 = Date.now(), say = (o) => { res.setHeader('content-type', 'text/plain; charset=utf-8'); res.end(o + '\n') }
  if (u.pathname === '/quit') { say('終わります'); for (const p of pool) await (await p)?.close().catch(() => {}); process.exit(0) }
  // 会場や大道具のコードを直したあと：用意してあるページを捨てて、読みなおす
  if (u.pathname === '/fresh') { const old = pool.splice(0); for (const p of old) (await p)?.close().catch(() => {}); refill(); return say('読みなおします') }
  try {
    const v = Date.now(), { GROUPS } = await import(`./shots.mjs?v=${v}`), { choose, film } = await import(`./film.mjs?v=${v}`), names = (u.searchParams.get('names') ?? '').split(',').filter(Boolean)
    const list = choose(GROUPS, names), marks = (u.searchParams.get('at') ?? '').split(',').filter(Boolean).map(Number), out = [], got = {}
    const queue = [...list]
    await Promise.all(Array.from({ length: Math.min(+(u.searchParams.get('jobs') ?? 1), list.length) }, async () => {
      for (let g; (g = queue.shift()); ) {
        const r = await (pool.shift() ?? warm()); if (!r) { out.push('NG ページ'); continue }
        try { if (g.prep) await g.prep(r); for (const s of g.shots) got[s.name] = await film(r, s, { marks }) }
        catch (e) { out.push(`NG ${g.g}: ${String(e?.stack ?? e).slice(0, 600)}`) }
        await r.close().catch((e) => out.push(g.g + ' ページの不具合 ' + String(e).slice(0, 400))); refill()
      }
    }))
    const files = list.flatMap((g) => g.shots.flatMap((s) => got[s.name] ?? [])), sheet = join(root, `scout/_${u.searchParams.get('out') ?? 'sheet'}.jpg`)
    if (files.length) execFileSync('python', [join(import.meta.dirname, '../sheet.py'), sheet, u.searchParams.get('cols') ?? '4', u.searchParams.get('w') ?? '480', ...files])
    say([...out, sheet, `${files.length} 枚 ${((Date.now() - t0) / 1000).toFixed(1)}s`].join('\n'))
  } catch (e) { say('NG ' + String(e?.stack ?? e).slice(0, 900)) }
}).listen(5496, '127.0.0.1', () => console.log('studio 5496'))
