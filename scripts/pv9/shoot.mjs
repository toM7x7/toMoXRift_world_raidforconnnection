/**
 * PV の撮影。台本は shots.mjs。
 *   node scripts/pv9/shoot.mjs draft [名前,…] [--jobs=4]   … 960 px・全コマ・ぼけなし（つなぎの確認）
 *   node scripts/pv9/shoot.mjs final [名前,…]              … 1920 px・ぼけ 4 回（output/pv9/rush/）
 * 名前は組（同じ試合で続けて撮る場面）か、場面の名前。構図の下見は studio.mjs。
 */
import { rig } from './rig.mjs'
import { choose, film, LOOK } from './film.mjs'
import { GROUPS } from './shots.mjs'

const args = process.argv.slice(2), flag = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d
const [mode = 'draft', pick = ''] = args.filter((a) => !a.startsWith('--')), L = LOOK[mode]
const list = choose(GROUPS, pick.split(',').filter(Boolean)), t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(0).padStart(4) + 's', ...a)
const worker = async () => {
  for (let v; (v = list.shift()); ) {
    const r = await rig({ width: L.width, blur: +flag('blur', L.blur), ss: +flag('ss', L.ss), quality: L.quality })
    try {
      await r.init({ settle: 500 }); if (v.prep) await v.prep(r)
      for (const s of v.shots) { await film(r, s, { mode }); log(v.g, s.name, s.n, JSON.stringify(r.stats())) }
    } catch (e) { log('NG', v.g, String(e?.stack ?? e).slice(0, 700)); process.exitCode = 1 } finally { await r.close().catch((e) => log('ページの不具合', String(e).slice(0, 300))) }
  }
}
await Promise.all(Array.from({ length: Math.min(+flag('jobs', mode === 'final' ? 3 : 4), list.length) }, worker))
log('おわり')
