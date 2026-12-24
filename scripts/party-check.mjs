// node scripts/party-check.mjs — 巨獣の時間割・属性床と、仲間の支援をブラウザなしで検査する。
import assert from 'node:assert/strict'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
})
try {
  const load = (name) => vite.ssrLoadModule('/src/raid/' + name + '.ts')
  const { activeInstances, newBattle, DIFF_IDS, diffOf, RULES } = await load('rules')
  const { SPECIES, speciesOf, inSafety, FIELD_Z, INNER_R, OUTER_R, CROSS_HALF } = await load('species')
  const { ALLIES, ALLY, SUPPORT_SPOTS, SUPPORT_R, REST_MS, support, activate, tickSupport, resetSupport } = await load('support')
  const { ARENA, ARENA_ENTRY, DIVE_PAD, TO_META_PAD, startSpot, zoneOf } = await load('layout')
  const { GIMMICKS } = await load('content')

  const moves = { magma: 'stress', frost: 'iceRing', storm: 'thunderCross' }
  assert.deepEqual(SPECIES, Object.keys(moves))
  assert.deepEqual(DIFF_IDS, ['easy', 'normal', 'hard', 'spec'])
  const battle = (species, diff = 'normal', n = 1) =>
    newBattle('party', Array.from({ length: n }, (_, i) => 'p' + i), {}, diff, 12345, species)
  const at = (b, ms) => activeInstances(b, b.actStartS + ms, 'arena')
  const starts = (b, s) => at(b, s * 1000).filter((i) => i.t === 0).map((i) => i.def.id)
  for (const old of [undefined, 'unknown']) {
    assert.equal(speciesOf(old), 'magma')
    assert.equal(battle(old).species, 'magma')
    assert.deepEqual(starts({ ...battle('storm'), species: old }, 2), ['stress'])
  }
  console.log('PASS 旧版の試合・未知の巨獣は溶岩に戻る')

  let waves = 0
  for (const diff of DIFF_IDS) for (const species of SPECIES) for (const n of [1, RULES.maxMembers]) {
    const b = battle(species, diff, n)
    const { limitS, warn, overlap } = diffOf(diff)
    assert.equal(b.species, species)
    assert.deepEqual(at(b, -1), [])
    assert.deepEqual(at({ ...b, status: 'lost' }, 2000), [])
    const keys = new Set()
    for (const act of [1, 4]) {
      const phase = { ...b, act }
      const period = act === 1 ? 38 : 48
      const move = act === 1 ? moves[species] : 'stress'
      for (let t = 2, i = 0; t < limitS; t += period, i++) {
        const ms = t * 1000
        const label = `${species} ${diff} ${n}人 幕${act} ${i + 1}周目`
        assert.deepEqual(starts(phase, t), [move], label)
        const inst = at(phase, ms).find((v) => v.t === 0)
        assert(!keys.has(inst.key), label)
        keys.add(inst.key)
        const expected = Math.max(GIMMICKS[move].minWarnMs ?? 0, GIMMICKS[move].warnMs * warn)
        assert.equal(inst.warnMs, expected, label)
        const exists = (elapsed) => at(phase, ms + elapsed).some((v) => v.key === inst.key)
        assert(!exists(-1) && exists(expected) && exists(inst.totalMs - 1) && !exists(inst.totalMs), label)
        // 属性で差し替えるのは幕1の初手だけ。集合と散開の交代、幕4の受付AIを保つ。
        if (act === 1) {
          assert.deepEqual(starts(phase, t + 10), ['roar'], label)
          assert.deepEqual(starts(phase, t + 22), i % 2 ? (n > 1 ? ['spread'] : []) : ['migration'], label)
          assert.deepEqual(starts(phase, t + 30), [i % 2 ? 'freeze' : 'bandwidth'], label)
          assert.deepEqual(starts(phase, t + 34), overlap >= 2 ? ['yomikomi'] : [], label)
        } else {
          assert.deepEqual(starts(phase, t + 9), ['shutdown'], label)
          assert.deepEqual(starts(phase, t + 27), [['manin', 'saiteki', 'portal', 'shinsa', 'yomikomi'][i % 5]], label)
          assert.deepEqual(starts(phase, t + 22), ['kick'], label)
        }
        waves++
      }
    }
    for (const act of [2, 3, 5]) assert.deepEqual(starts({ ...b, act }, 2), [])
  }
  console.log(`PASS 3種 × 4難易度 × 1/8人、幕1・幕4で制限時間内の全${waves}周、予告と判定の境界`)

  assert.equal(FIELD_Z, (ARENA.z0 + ARENA.z1) / 2)
  assert.deepEqual([INNER_R, OUTER_R, CROSS_HALF], [4.2, 10, 3.2])
  const eps = 0.001
  const ring = (x, dz) => inSafety('iceRing', x, FIELD_Z + dz)
  const cross = (x, dz) => inSafety('thunderCross', x, FIELD_Z + dz)
  assert(!ring(0, 0) && !cross(0, 0))
  for (const sign of [-1, 1]) {
    for (const [r, ok] of [[INNER_R - eps, false], [INNER_R, true], [OUTER_R, true], [OUTER_R + eps, false]]) {
      assert.equal(ring(sign * r, 0), ok)
      assert.equal(ring(0, sign * r), ok)
    }
    for (const side of [-1, 1]) {
      assert(ring(3 * side, 4 * sign))
      assert(!ring(8 * side, 8 * sign))
      assert(cross(side * CROSS_HALF, sign * CROSS_HALF))
      assert(!cross(side * (CROSS_HALF - eps), sign * 8))
      assert(!cross(side * 8, sign * (CROSS_HALF - eps)))
      assert(cross(side * 8, sign * 8))
    }
  }
  console.log('PASS 氷晶結界の内周・外周、十字落雷の境界と四隅')

  assert.deepEqual(ALLIES, ['shell', 'mint', 'raika'])
  assert.equal(REST_MS, 20000)
  const start = 40000
  for (const id of ALLIES) {
    resetSupport()
    const duration = id === 'mint' ? 2400 : 10000
    assert.equal(ALLY[id].duration, duration)
    assert(activate(id, start))
    const snapshot = { active: id, until: start + duration, readyAt: start + REST_MS }
    tickSupport(snapshot.until - 1)
    for (const other of ALLIES) assert(!activate(other, snapshot.until - 1))
    assert.deepEqual(support, snapshot)
    tickSupport(snapshot.until)
    assert.equal(support.active, null)
    for (const other of ALLIES) assert(!activate(other, snapshot.readyAt - 1))
    assert(activate(ALLIES[(ALLIES.indexOf(id) + 1) % ALLIES.length], snapshot.readyAt))
    resetSupport()
    assert.deepEqual(support, { active: null, until: 0, readyAt: 0 })
  }
  console.log('PASS 3人の支援の期限、共通の待機20秒、再発動、試合リセット')

  const dist = ([x,, z], [px,, pz]) => Math.hypot(x - px, z - pz)
  const spawn = Array.from({ length: RULES.maxMembers }, (_, i) => startSpot(i))
  const { x, z, r } = GIMMICKS.bandwidth.shape
  let gap = Infinity
  for (const id of ALLIES) {
    const p = SUPPORT_SPOTS[id]
    assert.equal(zoneOf(...p), 'arena')
    assert(Math.min(p[0] - ARENA.x0, ARENA.x1 - p[0], p[2] - ARENA.z0, ARENA.z1 - p[2]) > SUPPORT_R)
    for (const peer of ALLIES) if (peer !== id) assert(dist(p, SUPPORT_SPOTS[peer]) > 2 * SUPPORT_R)
    for (const pad of [DIVE_PAD, TO_META_PAD, [12, 0, 12]]) assert(dist(p, pad) > SUPPORT_R + 0.75)
    assert(dist(p, [x, 0, z]) > SUPPORT_R + r)
    for (const s of [...spawn, ARENA_ENTRY]) gap = Math.min(gap, dist(p, s) - SUPPORT_R)
  }
  assert(gap > 0)
  console.log(`PASS 支援円は転送・集合・他の支援円と重ならず、8人の出撃点・復帰点から縁まで最短${gap.toFixed(2)} m`)
} finally {
  await vite.close()
}
