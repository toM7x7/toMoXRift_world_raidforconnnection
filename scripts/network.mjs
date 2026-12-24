// node scripts/network.mjs — 時間割と、描画と共有する床の境界・人数判定だけを検査する。
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
try {
  const { activeInstances, newBattle, DIFF_IDS } = await vite.ssrLoadModule('/src/raid/rules.ts')
  const { GIMMICKS } = await vite.ssrLoadModule('/src/raid/content.ts')
  const { jointCheck, safeSpot, cacheCenter, checks } = await vite.ssrLoadModule('/src/raid/network.ts')
  const { startSpot, zoneOf, DIVE_PAD, TO_META_PAD } = await vite.ssrLoadModule('/src/raid/layout.ts')
  const spots=Array.from({length:8},(_,i)=>startSpot(i))
  for (const [i,spot] of spots.entries()) {
    assert.equal(zoneOf(...spot),'arena')
    for (const dest of [DIVE_PAD,TO_META_PAD,[12,0,12],...spots.slice(0,i)]) {
      assert(Math.hypot(spot[0]-dest[0],spot[2]-dest[2]) > 1.5)
    }
  }
  console.log('PASS 8人の出現位置が広場内かつ全パッドと他の参加者から1.5 m超')
  const { migration, bandwidth, cache, verify } = GIMMICKS
  const p = (x, z = 0) => ({ x, z })
  const inside = (x) => [0, 1, 2].filter((i) => safeSpot(migration.shape, i, p(x)))
  assert.deepEqual(inside(-10), [0])
  assert.deepEqual(inside(-4), [0, 1])
  assert.deepEqual(inside(0), [1])
  assert.deepEqual(inside(4), [1, 2])
  assert.deepEqual(inside(10), [2])
  const { x, z } = cacheCenter
  assert(safeSpot(cache.shape, 0, p(x + cache.shape.r, z)))
  assert(!safeSpot(cache.shape, 0, p(x, z + cache.shape.r + 0.01)))
  console.log('PASS インスタンスの左右・境界、審判官の円の内外')

  const pool = (...players) => jointCheck(bandwidth.shape, players, bandwidth.hit.bars)
  const auth = (...players) => jointCheck(verify.shape, players, verify.hit.bars)
  const circle = p(bandwidth.shape.x, bandwidth.shape.z)
  const miss = p(10, 10)
  assert.equal(pool().bars, 0)
  assert(!pool().ok)
  assert(pool(circle).ok)
  assert.equal(pool(miss).bars, 3)
  assert.equal(pool(circle, miss).need, 2)
  assert.equal(pool(circle, circle, miss).bars, 1.5)
  assert.equal(pool(circle, circle, circle, ...Array(5).fill(miss)).bars, 0)
  assert.equal(auth().bars, 0)
  assert(auth(checks[1]).ok && auth(checks[0]).ok)
  assert.equal(auth(checks[0], checks[0]).bars, 1)
  assert(auth(...checks, miss).ok)
  console.log('PASS 集合・頭割りと両操作卓の認証、0/1/2/3/8 人')

  for (const diff of DIFF_IDS) {
    const b = newBattle('night', ['a', 'b'], {}, diff, 0)
    const at = (act, room, sec) => activeInstances({ ...b, act }, b.actStartS + sec * 1000, room)
    const find = (act, room, sec, id) => {
      const inst = at(act, room, sec).find((o) => o.def.id === id)
      assert(inst, diff + ' ' + id)
      return inst
    }
    const lane = find(1, 'arena', 26, 'migration')
    assert(lane.warnMs >= 4100 && lane.warnMs <= 7000)
    assert.equal(lane.seed, find(1, 'arena', 27, 'migration').seed)
    assert(find(1, 'arena', 33, 'bandwidth').warnMs >= 4400)
    find(1, 'arena', 64, 'spread')
    assert.equal(find(1, 'arena', 13, 'roar').warnMs, { easy: 11500, normal: 10000, hard: 8500, spec: 8500 }[diff])
    find(1, 'arena', 71, 'freeze')
    for (const act of [2, 4]) {
      find(act, 'inner', 3, 'innerStress')
      assert(find(act, 'inner', 43, 'cache').warnMs >= 3500)
    }
    for (const act of [3, 4]) find(act, 'meta', 3, 'verify')
    assert.equal(find(5, 'all', 2, 'consent').warnMs, 6000)
  }
  console.log('PASS 全4難易度の時刻、最低予告、2周目の交代、同時ジャンプの受付時間')
} finally {
  await vite.close()
}
