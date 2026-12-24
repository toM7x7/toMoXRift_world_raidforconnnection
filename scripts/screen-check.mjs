// スマホ・タブレットの割り付け：表示どうしと、本体の操作の部品が重ならないか。画面の大きさごとに四角を比べる。 node scripts/screen-check.mjs
import assert from 'node:assert/strict'
import { createServer } from 'vite'
const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } })
try {
  const { layout, controls } = await vite.ssrLoadModule('/src/raid/screen.ts')
  const tall = [[360, 640], [375, 667], [390, 664], [390, 844], [412, 915], [430, 932], [768, 1024], [820, 1180]]
  // 360×560 は、アドレスバーが出ている小さい端末の縦持ち
  const sizes = [[360, 560], ...tall, ...tall.map(([w, h]) => [h, w]), [740, 360], [1366, 1024]]
  const hit = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5
  // 同時に出る組。見出しが出ているあいだ「体力 −1」は出さない。押し合いと戦績のあいだは、ほかの表示が消える
  const scenes = { 戦闘: ['guide', 'strip', 'party', 'hud', 'aside', 'cast', 'badge'], 見出し: ['guide', 'strip', 'party', 'hud', 'aside', 'cast', 'banner'], ひとり: ['guide', 'strip', 'hud', 'note', 'cast', 'banner'], 押し合い: ['push'], 戦績: ['score'] }
  const bad = []
  for (const [W, H] of sizes) {
    const L = layout(W, H), C = controls(W, H)
    for (const [scene, names] of Object.entries(scenes)) names.forEach((n, i) => {
      const b = L[n]
      if (b.x < 0 || b.y < 0 || b.x + b.w > W + 0.5 || b.y + b.h > H + 0.5 || b.w < 40 || b.h < 20) bad.push(`${W}×${H} ${scene}：${n} が画面の外か、小さすぎる ${JSON.stringify(b)}`)
      for (const m of names.slice(i + 1)) if (hit(b, L[m])) bad.push(`${W}×${H} ${scene}：${n} と ${m} が重なる`)
      for (const [c, box] of Object.entries(C)) if (hit(b, box)) bad.push(`${W}×${H} ${scene}：${n} が本体の ${c} と重なる`)
    })
    // 手元の装備は丸いので、少し内側の四角で比べる。見出しの右の端（字は無い）と、狙ったときだけ出る「掴む」には、かかってよい
    const q = L.relic, relic = { x: q.x - q.r * 0.85, y: q.y - q.r * 0.85, w: q.r * 1.7, h: q.r * 1.7 }
    if (q.r < 30 || relic.x < 0 || relic.x + relic.w > W) bad.push(`${W}×${H} 手元の装備が小さすぎるか、画面の外 ${JSON.stringify(q)}`)
    for (const n of scenes.戦闘) if (hit(relic, L[n])) bad.push(`${W}×${H} 手元の装備と ${n} が重なる`)
    for (const [c, box] of Object.entries({ ...C, buttons: { x: W - 80, y: H - 150, w: 60, h: 130 } })) if (hit(relic, box)) bad.push(`${W}×${H} 手元の装備が本体の ${c} と重なる`)
    const r = (b) => [b.x, b.y, b.w, b.h].map(Math.round).join(',')
    console.log(`${W}×${H}`.padEnd(10), ['guide', 'strip', 'party', 'aside', 'banner', 'cast', 'hud', 'push', 'score'].map((n) => `${n} ${r(L[n])}`).join('  '))
  }
  assert.deepEqual([...new Set(bad)], [])
  console.log(`PASS ${sizes.length} screen sizes: no overlap between displays or with stick, buttons, menu`)
} finally { await vite.close() }
