/**
 * PV の台本（絵）。design/pv-v9.md の順。1 場面＝1 カット。時刻は場面の頭からのミリ秒。
 * n＝コマ数（30 コマ／秒、曲の 1 小節＝50 コマ）。cast(T) は 4 人への指示、T が場面の頭の時刻。
 */
import { cam } from './cam.mjs'
const F = 1000 / 30, BEAT = 60000 / 144
const ALL = ['human', 'neo', 'cat', 'bird']
/** 敵を選ぶ（試合はまだ始めない）。巨獣は広場のまん中寄り（0,-5.5）に立つ */
const pick = (n) => async (r) => { for (let i = 0; i < n; i++) await r.press('raid-species'); await r.move(0, 6); await clean(r); await r.skip(30) }
/** 試合を始めて、幕1 の t 秒へ */
const fight = (n = 0) => async (r) => { await r.start(n); await r.move(0, 6); await clean(r) }
/** 映らなくていい物を消す：看板・板・小さな知らせ。受付の前の戦況の板は、試合の頭でゆっくり暗くなって、うしろでちらつくので消す。カットインは手で出すので、試合からの分は止める */
const clean = (r) => r.ev(() => {
  const a = window.__raid; a.cutProbe.mute = true
  a.scene.traverse((o) => {
    const w = o.geometry?.parameters?.width
    if (w === 15.25 || (w === 7 && o.geometry.parameters.height === 1.75) || (w === 10 && [5.5, 8.3].includes(o.position.y))) o.visible = false
    if (o.isInstancedMesh) { const m = o.instanceMatrix.array; for (let j = 0; j < m.length; j += 16) if (Math.abs(m[j + 14] + 16) < 0.33 && m[j + 13] > 9 && m[j + 13] < 17 && Math.abs(m[j + 12]) < 8.6) { m[j + 13] = -200; o.instanceMatrix.needsUpdate = true } }
  })
})
const sleep = (ms) => new Promise((f) => setTimeout(f, ms))
/** ダメージを入れる。まとめ役は実時間で書きこむので、少し待つ */
const hurt = async (r, share, part) => {
  await r.ev(([share, part]) => { const a = window.__raid; a.damage('gate', part ? a.partMax(part) * share : a.raid.b.keyMax.gate * share, part) }, [share, part])
  await sleep(420)
}
/** 試合を始めて、広場を巣に変える（t 秒たった所まで進める） */
const nest = (n = 0, t = 7) => async (r) => {
  await fight(n)(r); await r.seek(0.3); await hurt(r, 0.27); await r.skip(4); await sleep(300); await r.skip(3)
  if (!(await r.ev(() => window.__raid.raid.b.nestAt))) { await sleep(700); await r.skip(6) }
  await toNest(t * 1000)(r)
}
const toNest = (ms) => (r) => r.ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.nestAt + ms - a.clock.now()) }, ms).then(() => r.skip(2))
/** 吠える時刻を合わせる。ms あとに吠えはじめる */
const roarIn = (ms) => (r) => r.ev((ms) => { const c = window.__raid.clock; c.add(12600 - (c.now() % 12600) - ms) }, ms)
/** 幕1 の最初の赤い円を (x,z) に出す。円の場所は試合の名前から決まるので、合う名前をさがして付けかえる */
const circleAt = (x, z) => (r) => r.ev(([x, z]) => {
  const { shared } = window.__raid, key = [...shared.keys()].find((k) => shared.get(k)?.fight !== undefined && shared.get(k)?.members), b = shared.get(key), R = 3.2
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
  let best = null
  for (let i = 0; i < 30000; i++) { const id = 'pv' + i, q = hash(id + ':1:arena:0'), X = -11 + R + (((q >>> 4) % 1000) / 1000) * (22 - 2 * R), Z = -8 + R + (((q >>> 11) % 1000) / 1000) * (17 - 2 * R), d = Math.hypot(X - x, Z - z); if (!best || d < best.d) best = { id, d } }
  shared.set(key, { ...b, fight: best.id })
}, [x, z]).then(() => r.skip(4))
const gone = (...ids) => ids.map((id) => ['set', id, { visible: false }])
/** 走って近づく。from → to を ms で */
const run = (id, T, from, to, ms, o = {}) => [['path', id, [[T - 400, from[0], 0, from[1]], [T + ms, to[0], 0, to[1]]], { open: true }], ['play', id, 'run', { at: T - 500, ...o }]]
/** カットインを出す。動画では読む間がないので、下の一行（small）は出さない */
const cutShot = ({ small, ...cut }, { at = 0.4, y = null, hold = null } = {}) => ({ [Math.round(at * 30)]: (r) => r.ev(([c, y, hold]) => { const p = window.__raid.cutProbe; p.mute = false; p.y = y; p.hold = hold; window.__raid.cutin(c); p.mute = true }, [cut, y, hold]) })

const BOSS = {
  magma: { kind: 'boss', tag: '襲来', big: '溶岩の巨獣', small: '角・左腕・右腕を壊すと、技が弱くなる', art: 'magma-1', then: 'magma-2', main: '#ff6a2a', deep: '#a3151a' },
  frost: { kind: 'boss', tag: '襲来', big: '氷晶の飛竜', small: '角・左の翼・右の翼を壊すと、技が弱くなる', art: 'frost-1', then: 'frost-2', main: '#59dcff', deep: '#1a49b8' },
  storm: { kind: 'boss', tag: '襲来', big: '雷雲の神獣', small: '角・左の腕輪・右の腕輪を壊すと、技が弱くなる', art: 'storm-1', then: 'storm-2', main: '#ffd23c', deep: '#6a2ac0' },
}
/** 光の押し合い。ぶつかる点を a から b へ。巨獣も口から光を出す（ゲームの光線は、自分の画面用の置き方なので隠す） */
const struggle = (T, a, b, at, until) => [['meet', a, b, { at: T + at, until: T + until }], ['breath', { at: T - 900, until: T + 6000, size: 2.5 }], ...ALL.map((id) => ['fire', id, { at: T - 800, until: T + 6000, beam: true, to: 'meet', size: 1.15, card: 'defense' }])]
const arts = (r, ids) => r.ev((ids) => window.__raid.cutArt(ids), ids).then(() => r.skip(2)).then(() => r.page.waitForFunction((n) => window.__raid.cutProbe.loaded.length >= n, ids.length, { timeout: 20000, polling: 60 }))

/** 角を壊して、ひるみが終わるまで待つ（大咆哮と押し合いは、角の無い姿でそろえる）*/
const hornless = async (r) => { await r.seek(3.4); await hurt(r, 1.05, 'horn'); await r.skip(6); await r.seek(8) }
/** 巨獣の体力を share だけ戻す（半分を切ると押し合いが始まるため）*/
const refill = (share) => (r) => r.ev((share) => {
  const { shared } = window.__raid, key = [...shared.keys()].find((k) => shared.get(k)?.fight !== undefined && shared.get(k)?.members), b = shared.get(key)
  shared.set(key, { ...b, spill: { ...b.spill, gate: (b.spill?.gate ?? 0) + b.keyMax.gate * share } })
}, share).then(() => r.skip(4))
/** 詠唱の帯を、上の体力の帯のすぐ下へ（下 1/3 は字幕とカットインが使う）*/
const CASTBAR = `const cb = get('raid-bars')?.children[0]?.children[3]; if (cb) cb.position.y = 0.665;`
/** 詠唱を止めるのに要る量の share 倍だけ当てる */
const chip = (share) => async (r) => { await r.ev((share) => { const a = window.__raid, c = Object.values(a.raid.b.casts ?? {}).at(-1); a.damage('gate', (c?.need ?? 400) * share) }, share); await sleep(420) }

const toClash = (ms) => (r) => r.ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.clash.start + ms - a.clock.now()) }, ms).then(() => r.skip(2))
/** 受付AIの演技。over は表情（hostAct） */
const host = (r, over) => r.ev((o) => { window.__raid.hostAct.over = o }, over)
const LOBBY = ['raid-lobby-consent', 'raid-lobby-board', 'raid-lobby-desks']
/** 4 人を並べる：[id, x, z, 動き, 向き?] */
const line = (T, list, o = {}) => list.flatMap(([id, x, z, clip = 'ready', yaw = 0]) => [['set', id, { x, z, yaw, visible: true }], ['play', id, clip, { at: T - 900, ...o }], ['look', id, 'boss']])
/** 赤い円（まん中 (0, 4.7)、半径 3.2m）の中の立ち位置 */
const STAND = [['human', -0.7, 4.0], ['neo', 1.6, 5.2], ['cat', -1.7, 5.4], ['bird', 2.5, 3.8]]
const FOUR = [['human', -0.75, 3.2], ['neo', 0.75, 3.5], ['cat', -2.0, 4.0], ['bird', 2.05, 3.9]]

/**
 * 画面の向き：巨獣は右、4 人は左。カメラはいつも x>0 の側に置き、4 人は右を向く（うしろからのカットは奥へ）。
 */
export const GROUPS = {
  // ── A：受付 ──
  lobby: {
    prep: async (r) => { await r.move(0, 22); await clean(r); await r.skip(20) },
    shots: [
      { name: 'a1', n: 50, hide: LOBBY, setup: (r) => host(r, { talk: false, bow: 0, look: { x: 0.3, y: 1.45, z: 20.2 } }), cast: () => gone(...ALL),
        stage: `(g, t, a, c, get) => {
          const k = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }
          get('plaza-beast').position.y = -40; get('raid-lobby-host').position.set(-1.0, 0, 17.4)
          Object.assign(a.hostAct.over, { bow: k((t - 250) / 420) * (1 - k((t - 1050) / 420)), talk: t > 330 && t < 1000 })
        }`,
        cam: cam([[0, 0.5, 1.5, 20.5, -1.3, 1.2, 14.5, 38, 0], [1667, 0.32, 1.45, 20.25, -1.2, 1.38, 14.5, 38, 0]], { ease: 'io', hand: 0.12 }) },
      { name: 'a2', n: 165, hide: LOBBY, setup: (r) => host(r, { talk: false, bow: 0, look: { x: 0.3, y: 1.45, z: 20.2 } }), cast: () => gone(...ALL),
        // 0.0 秒「現在、接続は」 → 0.93・1.6 秒 足音で床がゆれる（明かりのまたたきは編集で）→ 2.4 秒 巨獣が落ちてくる → 2.95 秒「安定しています」のうしろで窓へ寄ってくる → ふり向く → 向きなおる
        stage: `(g, t, a, c, get) => {
          const k = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }, b = get('plaza-beast'), h = get('raid-lobby-host')
          const f = Math.min(1, Math.max(0, (t - 1700) / 700)), u = t - 2400, w = (t - 3000) / 950, near = k(w), step = w > 0 && w < 1 ? Math.abs(Math.sin(w * Math.PI * 2)) * 0.3 : 0
          b.position.set(1.7 + 0.5 * near, 26 * (1 - f * f) - 3.15 * near + step, 1.8 + 7.4 * near); b.rotation.y = -0.08 * near
          // 落ちるあいだは縦にのび、着いた瞬間に沈みこむ
          const s0 = (b.userData.pvScale ??= b.scale.x), q = u > 0 ? Math.exp(-u / 150) * Math.cos(u / 82) : f > 0.9 ? -0.45 : 0
          b.scale.set(s0 * (1 + 0.13 * q), s0 * (1 - 0.2 * q), s0 * (1 + 0.13 * q))
          ;(window.__du ??= window.__set.dust(a.scene)).update(u, 1.7, 0.05, 2.6)
          const hop = t > 2400 ? Math.exp(-(t - 2400) / 170) * Math.abs(Math.sin((t - 2400) / 62)) : 0
          const turn = k((t - 3980) / 330) - k((t - 4800) / 360)
          h.position.set(-1.0, 0.16 * hop, 17.4); h.rotation.y = 0.2 + turn * 2.6
          Object.assign(a.hostAct.over, { talk: (t > 100 && t < 2300) || (t > 2830 && t < 4130), glitch: 0 })
        }`,
        cam: cam([[0, 0.32, 1.45, 20.25, -1.2, 1.38, 14.5, 38, 0], [2400, 0.3, 1.44, 20.15, -0.45, 1.44, 14.5, 38, 0], [5500, 0.12, 1.42, 19.85, -0.18, 1.56, 14.5, 38, 0]], { hand: 0.12, shake: [[930, 0.5, 260], [1600, 0.8, 280], [2400, 2.4, 900], [3240, 0.7, 260], [3710, 0.9, 260]] }) },
    ],
  },
  // ── D2：シャッター（受付の窓に下りる）──
  shutter: {
    prep: async (r) => { await r.move(0, 22); await clean(r); await r.ev(() => { const a = window.__raid; window.__sh = window.__set.shutter(a.scene, [0.2, 0, 14.42]) }); await r.skip(6) },
    shots: [
      { name: 'd2', n: 196, hide: LOBBY, setup: (r) => host(r, { talk: false, bow: 0, look: { x: 0.3, y: 1.45, z: 20.2 } }), cast: () => gone(...ALL),
        // 0.47 秒 閉まる → 1.1 秒「この先の映像は」→ 2.95 秒 どん → 3.37 秒「準備中です」→ 4.65・5.35 秒 どん、どん → ちらっと見て、笑顔
        stage: `(g, t, a, c, get) => {
          const k = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }, h = get('raid-lobby-host'), b = get('plaza-beast')
          const f = Math.min(1, Math.max(0, (t - 60) / 410)), u = t - 470, bounce = u > 0 ? Math.exp(-u / 120) * Math.abs(Math.sin(u / 52)) * 0.05 : 0
          const D = [{ x: 2.2, y: 2.1, r: 0.62, depth: 0.4, at: 2950 }, { x: 0.2, y: 3.0, r: 0.7, depth: 0.46, at: 4650 }, { x: 1.3, y: 2.4, r: 1.0, depth: 0.72, at: 5350 }]
          const near = Math.max(0, ...D.map((d) => (t >= d.at ? Math.exp(-(t - d.at) / 180) * (d.depth / 0.72) : 0)))
          b.position.set(2.2, -3.15, 9.4); get('magma-horns').visible = false
          window.__sh.update(t, 1 - f * f + bounce, D, (u > 0 ? Math.exp(-u / 300) * 1.6 : 0) + near)
          const hop = (u > 0 ? Math.exp(-u / 150) * Math.abs(Math.sin(u / 55)) * 0.12 : 0) + near * 0.06, side = k((t - 5570) / 200) - k((t - 6010) / 240)
          h.position.set(-0.85, hop, 17.4); h.rotation.y = 0.2 + side * 1.5
          Object.assign(a.hostAct.over, { bow: 0, talk: (t > 1130 && t < 2880) || (t > 3400 && t < 4450) })
        }`,
        cam: cam([[0, 0.55, 1.5, 20.7, 0.05, 1.62, 14.4, 39, 0], [6530, 0.4, 1.46, 19.95, 0.05, 1.66, 14.4, 39, 0]], { ease: 'line', hand: 0.12, shake: [[470, 2.6, 650], [2950, 1.4, 450], [4650, 1.6, 450], [5350, 2.8, 800]] }) },
    ],
  },
  // ── E2：題名 ──
  title: {
    prep: async (r) => { await r.move(0, 15); await clean(r); await r.ev(() => { const a = window.__raid; window.__pt = window.__set.patch(a.scene); window.__pt.root.position.set(0.379, 2.117, 23.52); window.__pt.root.rotation.y = Math.PI }); await r.skip(6) },
    shots: [
      { name: 'e2', n: 250, hide: LOBBY, setup: (r) => host(r, { talk: false, bow: 0, look: { x: 0, y: 1.6, z: 17 } }), cast: () => gone(...ALL),
        // 0 秒 題字 → 1.9 秒 受付AIが「障害」に「安定」を貼る → 2.6 秒「みなさまの接続は、わたしが守ります。」→ 5.7 秒 紙がはがれる → 7.3 秒 床に落ちる
        stage: `(g, t, a, c, get) => {
          const k = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }, h = get('raid-lobby-host'), p = window.__pt
          // 画面の右＝-x。右から入って、貼って、右下へ戻る
          const put = 1900, come = k((t - 950) / 640), push = k((t - (put - 230)) / 200) - k((t - put - 40) / 260), back = k((t - (put + 160)) / 480)
          const hx = -6.4 + come * 5.0 - back * 1.5, hy = 0.72 * come - back * 1.05 + 0.04 * Math.sin(t / 380), glance = k((t - 6500) / 260) - k((t - 7440) / 280)
          h.position.set(hx, hy, 22.1 + push * 0.55 - back * 0.5); h.rotation.y = Math.PI + (1 - back) * come * 1.15 - back * 0.12 + glance * 0.75
          p.root.visible = t > 900
          if (t < put) { const q = k((t - (put - 260)) / 260); p.root.position.set((hx + 0.95) * (1 - q) + 0.379 * q, (hy + 1.35) * (1 - q) + 2.117 * q, 22.15 * (1 - q) + 23.5 * q); p.pose({ press: 0.5 * (1 - q) }) }
          else { p.root.position.set(0.379, 2.117, 23.52)
            const u = t - 5650, sw = u > 420 ? Math.min(0.62, ((u - 420) / 240) ** 2 * 0.62) : 0, land = Math.min(1, Math.max(0, (u - 980) / 700))
            p.pose({ curl: u > 0 ? 0.55 * k(u / 420) * (1 - 0.72 * k(land)) : 0.04, swing: sw + (u > 660 ? 0.1 * Math.sin((u - 660) / 60) * Math.exp(-(u - 660) / 170) : 0), lift: 0.3 * k(u / 420), land, floor: -2.1 }) }
          Object.assign(a.hostAct.over, { talk: t > 2600 && t < 5800 })
        }`,
        cam: cam([[0, -0.2, 2.1, 19.6, 0, 2.3, 23.6, 58, 4], [330, 0, 1.9, 17.3, 0, 2.3, 23.6, 52, 0], [8333, 0, 1.95, 16.7, 0, 2.3, 23.6, 52, 0]], { ease: 'out', hand: 0.1, shake: [[0, 3.2, 800], [1900, 0.8, 300]] }) },
    ],
  },
  // ── B：襲来 ──
  magma: {
    prep: async (r) => { await pick(0)(r); await arts(r, ['magma-1', 'magma-2']) },
    shots: [{
      name: 'b1', n: 50, setup: (r) => roarIn(8 * F + 60)(r), cast: () => gone(...ALL),
      cam: cam([[0, 1.6, 5.6, -0.4, 0, 5.8, -4, 56, -7], [430, 1.4, 4.7, 0.7, 0, 4.9, -4.8, 58, -3], [1667, 0.9, 4.2, 1.2, 0, 4.75, -5, 58, 1]], { shake: [[260, 1.8, 1300]] }),
      on: cutShot(BOSS.magma, { at: 10 / 30, y: -0.5, hold: 1.15 }),
    }],
  },
  frost: {
    prep: async (r) => { await pick(1)(r); await arts(r, ['frost-1', 'frost-2']) },
    shots: [{
      name: 'b2', n: 50, setup: (r) => roarIn(8 * F + 60)(r), cast: () => gone(...ALL),
      cam: cam([[0, -3.2, 5.4, 0.2, 0, 5.3, -4.5, 54, 8], [430, -2.5, 4.1, 0.8, 0.1, 4.5, -5, 58, 4], [1667, -1.8, 3.7, 1.3, 0.1, 4.3, -5, 58, 0]], { shake: [[260, 1.3, 1100]] }),
      on: cutShot(BOSS.frost, { at: 10 / 30, y: -0.5, hold: 1.15 }),
    }],
  },
  storm: {
    prep: async (r) => { await pick(2)(r); await arts(r, ['storm-1', 'storm-2']) },
    shots: [{
      name: 'b3', n: 50, setup: (r) => roarIn(8 * F + 60)(r), cast: () => gone(...ALL),
      cam: cam([[0, 3.0, 5.0, -0.4, 0, 5.1, -4.5, 54, -8], [430, 2.4, 4.0, 0.6, 0, 4.4, -5, 58, -4], [1667, 1.7, 3.6, 1.1, 0, 4.2, -5, 58, 0]], { shake: [[260, 1.5, 1100]] }),
      on: cutShot(BOSS.storm, { at: 10 / 30, y: -0.5, hold: 1.15 }),
    }],
  },
  // 4 人の顔見せ
  party: {
    prep: fight(0),
    shots: [
      { name: 'b4a', n: 13, setup: (r) => r.seek(0.2), cast: (T) => [...gone('neo', 'cat', 'bird'), ['set', 'human', { x: 0, z: 3, yaw: 0 }], ['play', 'human', 'slash', { at: T + 250 }], ['look', 'human', 'boss']],
        cam: cam([[0, 1.5, 0.75, 1.0, 0.05, 1.2, 3, 42, 6], [430, 1.25, 0.72, 1.3, 0.05, 1.25, 3, 38, 6]], { ease: 'out' }) },
      { name: 'b4b', n: 12, shutter: 0.22, setup: (r) => r.seek(0.2), cast: (T) => [...gone('neo', 'human', 'bird'), ['set', 'cat', { x: 0, z: 3, yaw: 0 }], ['play', 'cat', 'shoot', { at: T - 170, speed: 0.72 }], ['look', 'cat', 'boss']],
        cam: cam([[0, 1.15, 0.45, 1.3, 0, 0.62, 3, 40, -5], [430, 0.98, 0.45, 1.6, 0, 0.66, 3, 36, -5]], { ease: 'out' }) },
      { name: 'b4c', n: 13, shutter: 0.3, setup: (r) => r.seek(0.2), cast: (T) => [...gone('cat', 'human', 'bird'), ['set', 'neo', { x: 0, z: 3, yaw: 0 }], ['play', 'neo', 'cast', { at: T - 250 }], ['look', 'neo', 'boss']],
        cam: cam([[0, 0.6, 0.3, 1.1, 0.05, 0.62, 3, 46, 5], [430, 0.48, 0.3, 1.3, 0.05, 0.64, 3, 42, 5]], { ease: 'out' }) },
      { name: 'b4d', n: 12, setup: (r) => r.seek(0.2), cast: (T) => [...gone('cat', 'human', 'neo'), ['set', 'bird', { x: 0, z: 3, yaw: 0 }], ['play', 'bird', 'chant', { at: T - 300 }], ['look', 'bird', 'boss']],
        cam: cam([[0, 1.7, 0.7, 1.3, 0, 1.1, 3, 42, -5], [430, 1.45, 0.68, 1.5, 0, 1.15, 3, 38, -5]], { ease: 'out' }) },
      // 4 人の背中と、そびえる巨獣
      { name: 'b4e', n: 50, setup: (r) => r.seek(0.02), cast: (T) => line(T, FOUR),
        cam: cam([[0, 0.9, 0.55, 12.4, 0.1, 1.6, -6, 30, 0], [1667, 0.6, 0.75, 13.6, 0.1, 2.05, -8, 28, 0]], { ease: 'out', hand: 0.2 }) },
    ],
  },
  // ── C1：突撃 ──
  charge: {
    prep: fight(0),
    shots: [
      { name: 'c1a', n: 25, setup: (r) => r.seek(0.2), cast: (T) => [...run('human', T, [-1.8, 8.45], [-1.8, 0.65], 1000), ...run('neo', T, [0.98, 9.85], [0.98, 2.05], 1000), ...run('cat', T, [0.22, 8.85], [0.22, 1.05], 1000), ...run('bird', T, [2.02, 10.75], [2.02, 2.95], 1000), ...ALL.map((id) => ['look', id, 'boss'])],
        cam: cam([[0, 3.1, 0.42, 5.1, -0.1, 0.9, 8.9, 50, -4], [833, 2.7, 0.42, -1.5, -0.1, 0.9, 2.5, 50, -4]], { ease: 'line', shake: [[0, 0.35, 2000]] }) },
      { name: 'c1b', n: 25, setup: (r) => r.seek(0.2), cast: (T) => [...run('human', T, [-0.5, 5], [-0.4, -3.2], 1000), ...run('neo', T, [0.8, 5.5], [0.7, -2.6], 1000), ...run('cat', T, [-1.8, 5.8], [-1.6, -2.2], 1000), ...run('bird', T, [1.9, 6.0], [1.8, -2.0], 1000), ...ALL.map((id) => ['look', id, 'boss'])],
        cam: cam([[0, 1.0, 0.42, 9.6, 0.1, 1.9, -4, 46, 4], [833, 0.8, 0.5, 3.4, 0.1, 2.9, -10, 50, 1]], { ease: 'line', shake: [[0, 0.4, 2000]] }) },
      // 剣士が跳んで、巨獣の腕に斬りつける（25 コマ目で当たり、3 コマ止まって、巨獣がのけぞる）。あとの 3 人の光が追いこす
      { name: 'c1c', n: 50, setup: (r) => r.seek(0.2), step: (i) => (i >= 25 && i < 28 ? 4 : F),
        stage: `(g, t, a, c, get) => { const u = t - 833, k = Math.min(1, Math.max(0, u / 80)); get('plaza-beast').rotation.x = u > 0 ? -0.12 * k * k * (3 - 2 * k) * Math.exp(-Math.max(0, u - 120) / 300) : 0 }`,
        cast: (T) => [
        ['set', 'human', { visible: true }], ['path', 'human', [[T - 400, 0.6, 0, 3.4], [T + 130, 0.1, 0, -1.8], [T + 480, -0.6, 1.6, -4.6], [T + 833, -1.2, 2.2, -6.3], [T + 1250, -1.6, 2.0, -6.0], [T + 1700, -2.0, 0.4, -4.8]]], ['play', 'human', 'run', { at: T - 500 }], ['play', 'human', 'whirl', { at: T + 493, fade: 160 }],
        ['set', 'cat', { x: -2.9, z: -1.4, visible: true }], ['play', 'cat', 'shoot', { at: T - 200 }], ['fire', 'cat', { at: T + 220, until: T + 1600 }], ['set', 'neo', { x: -1.7, z: -2.6, visible: true }], ['play', 'neo', 'cast', { at: T - 200 }], ['fire', 'neo', { at: T + 80, until: T + 1600 }],
        ['set', 'bird', { x: 4.6, z: 0.6, visible: true }], ['play', 'bird', 'chant', { at: T - 200 }], ['fire', 'bird', { at: T + 160, until: T + 1600 }], ...ALL.map((id) => ['look', id, 'boss'])],
        cam: cam([[0, 2.7, 0.42, -0.5, -0.4, 1.6, -4.6, 56, 5], [833, 1.6, 0.8, -3.0, -0.6, 2.5, -7.0, 54, 1], [1667, 1.4, 0.9, -3.4, -0.6, 2.8, -7.6, 56, -2]], { shake: [[833, 2.2, 700]] }) },
    ],
  },
  // ── C2：予告を見て避ける ──
  dodge: {
    prep: async (r) => { await fight(0)(r); await circleAt(0, 4.7)(r) },
    shots: [
      { name: 'c2a', show: ['ally-mint'], n: 38, setup: (r) => r.seek(3.1), cast: (T) => line(T, STAND),
        cam: cam([[0, 2.4, 6.4, 10.6, 0, 0.1, 4.3, 46, 6], [1267, 1.5, 4.9, 10.4, 0, 0.2, 4.2, 44, 2]], { ease: 'out' }) },
      { name: 'c2b', show: ['ally-mint'], n: 24, setup: (r) => r.seek(3.72), cast: (T) => [...line(T, STAND), ['go', 'human', 'hopBack', { at: T + 60, to: [-1.4, 0, 9.0] }], ['go', 'neo', 'hopBack', { at: T + 130, to: [1.6, 0, 9.6] }], ['go', 'cat', 'hopBack', { at: T + 20, to: [-3.4, 0, 9.2] }], ['go', 'bird', 'hopBack', { at: T + 90, to: [3.4, 0, 8.8] }]],
        cam: cam([[0, 6.6, 3.9, 3.2, 0, 0.3, 5.8, 50, 4], [800, 6.9, 3.5, 4.2, 0, 0.5, 6.8, 50, 0]], { ease: 'out' }) },
      { name: 'c2c', n: 38, setup: (r) => r.seek(4.3), cast: (T) => [...line(T, [['human', -1.4, 9.0], ['neo', 1.6, 9.6], ['cat', -3.4, 9.2], ['bird', 3.4, 8.8]]), ...ALL.map((id) => ['play', id, id === 'human' ? 'braceFast' : 'hit', { at: T + (id === 'human' ? 120 : 440) }])],
        cam: cam([[0, 2.6, 2.0, 13.6, -0.2, 1.0, 5.4, 52, -3], [1267, 2.2, 1.7, 13.9, -0.2, 1.7, 4.6, 56, 0]], { ease: 'out', shake: [[430, 2.8, 1100]] }) },
    ],
  },
  // ── C3：装備 6 種（1 拍ずつ）──
  gear: {
    prep: fight(0),
    shots: [
      { name: 'c3a', n: 12, setup: (r) => r.seek(0.5), cast: (T) => [...gone('neo', 'cat', 'bird'), ['set', 'human', { x: 0, z: -5.2, card: 'exec', visible: true }], ['play', 'human', 'whirl', { at: T - 260 }], ['fire', 'human', { at: T - 200, until: T + 600 }], ['look', 'human', 'boss']],
        cam: cam([[0, 2.1, 0.5, -2.9, -0.1, 1.35, -5.6, 50, 6], [400, 1.8, 0.55, -2.8, -0.1, 1.5, -5.8, 46, 4]], { ease: 'out', shake: [[60, 0.6, 300]] }) },
      { name: 'c3b', n: 13, shutter: 0.22, setup: (r) => r.seek(0.5), cast: (T) => [...gone('neo', 'human', 'bird'), ['set', 'cat', { x: 0, z: 3, card: 'remote', visible: true }], ['play', 'cat', 'shoot', { at: T - 540, speed: 0.65 }], ['fire', 'cat', { at: T + 100 }], ['look', 'cat', 'boss']],
        cam: cam([[0, 1.2, 0.45, 1.3, 0, 0.74, 2.8, 46, -5], [430, 1.05, 0.45, 1.5, 0, 0.74, 2.75, 44, -5]], { ease: 'out' }) },
      { name: 'c3c', n: 12, setup: (r) => r.seek(0.5), cast: (T) => [...gone('cat', 'human', 'neo'), ['set', 'bird', { x: 0, z: 3, card: 'repair', visible: true }], ['play', 'bird', 'chant', { at: T - 330 }], ['fire', 'bird', { at: T + 60, lit: 0.38 }], ['look', 'bird', 'boss']],
        cam: cam([[0, 1.9, 0.4, 1.5, 0, 1.2, 3, 46, 5], [430, 1.7, 0.45, 1.6, 0, 1.25, 3, 44, 5]], { ease: 'out' }) },
      { name: 'c3d', n: 13, shutter: 0.3, setup: (r) => r.seek(0.5), cast: (T) => [...gone('cat', 'human', 'bird'), ['set', 'neo', { x: 0, z: 3, card: 'user', visible: true }], ['play', 'neo', 'cast', { at: T - 300 }], ['fire', 'neo', { at: T + 60, every: 3000 }], ['look', 'neo', 'boss']],
        cam: cam([[0, 0.72, 0.3, 1.2, 0.02, 0.66, 2.9, 50, -5], [430, 0.62, 0.3, 1.32, 0.02, 0.68, 2.9, 47, -5]], { ease: 'out' }) },
      { name: 'c3e', n: 12, setup: (r) => r.seek(0.5), cast: (T) => [...gone('cat', 'human', 'neo'), ['set', 'bird', { x: 0, z: 3, card: 'defense', visible: true }], ['play', 'bird', 'guard', { at: T - 300 }], ['struck', 'bird', [T + 120]], ['look', 'bird', 'boss']],
        cam: cam([[0, 2.2, 0.7, 2.6, 0.1, 1.05, 2.5, 46, 5], [430, 2.0, 0.7, 2.7, 0.1, 1.1, 2.4, 44, 5]], { ease: 'out', shake: [[120, 0.8, 400]] }) },
      { name: 'c3f', n: 13, setup: (r) => r.seek(0.5), cast: (T) => [...gone('cat', 'human', 'bird'), ['set', 'neo', { x: 0, z: 3, card: 'monitor', visible: true }], ['play', 'neo', 'cast', { at: T - 300 }], ['fire', 'neo', { at: T + 60, until: T + 600, beam: true }], ['look', 'neo', 'boss']],
        cam: cam([[0, 1.6, 0.32, 1.3, 0, 0.74, 2.7, 50, -5], [430, 1.42, 0.32, 1.4, 0, 0.76, 2.7, 48, -5]], { ease: 'out' }) },
      // 4 人いっせいに
      { name: 'c3g', n: 25, setup: (r) => r.seek(0.5), cast: (T) => [...line(T, [['human', -0.5, -4.6, 'whirl'], ['neo', 0.7, -1.4, 'cast'], ['cat', -1.7, -0.9, 'shoot'], ['bird', 2.4, -2.2, 'chant']], { at: T - 300 }), ['set', 'neo', { x: 0.7, z: -1.4, card: 'user' }], ['set', 'bird', { x: 2.4, z: -2.2, card: 'repair' }], ...ALL.map((id) => ['fire', id, { at: T - 300, until: T + 900 }])],
        cam: cam([[0, 3.4, 0.45, 3.0, -0.2, 2.2, -6, 56, 4], [833, 2.9, 0.6, 2.2, -0.2, 2.6, -8, 56, 1]], { ease: 'out', shake: [[120, 0.9, 700]] }) },
    ],
  },
  // ── C4：広場が変わる。床が抜ける ／ C5：角が砕ける ──
  nestM: {
    prep: nest(0, 2.2),
    shots: [
      { name: 'c4a', n: 40, setup: toNest(2250), step: () => 78, cast: (T) => line(T, [['human', -0.7, 4.2], ['neo', 0.8, 4.6], ['cat', -2.0, 5.0], ['bird', 2.1, 4.8]]),
        cam: cam([[0, 0.9, 0.6, 12.2, 0, 2.5, -8, 38, 3], [3120, 0.6, 1.5, 13.2, 0, 2.7, -9, 42, 0]], { ease: 'io', shake: [[0, 0.5, 2600]] }) },
      { name: 'c4d', n: 20, setup: (r) => r.seek(10.3), cast: (T) => [...line(T, [['human', -0.8, 4.2], ['neo', 0.9, 4.8], ['cat', -2.2, 5.4], ['bird', 2.2, 5.0]]), ['path', 'human', [[T - 500, -0.8, 0, 5.2, 0], [T - 60, -0.8, 0, 3.6, 0], [T + 330, -0.6, 1.7, 0.6, 0], [T + 720, -0.4, 0, -2.4, 0]]], ['play', 'human', 'whirl', { at: T - 80, speed: 0.8 }]],
        cam: cam([[0, 1.6, 6.4, 9.8, 0, 0, 3, 54, 6], [667, 1.2, 5.4, 8.6, 0, 0, 1.6, 52, 2]], { ease: 'out' }) },
      // H 盾で炎を受けて、うしろの 3 人を守る
      { name: 'h1', n: 25, setup: (r) => r.seek(22.72), cast: (T) => [['set', 'bird', { x: 0.1, z: 0.2, yaw: 0, card: 'defense', visible: true }], ['play', 'bird', 'guard', { at: T - 900 }], ['look', 'bird', 'boss'], ['struck', 'bird', [T + 130, T + 330, T + 530, T + 730]],
        ...line(T, [['human', -0.2, 1.75, 'brace'], ['neo', -1.5, 2.5, 'ready'], ['cat', 0.9, 2.6, 'ready']]), ['breath', { at: T - 300, until: T + 1400, to: [0.05, 1.4, -0.95], size: 2.0, card: 'exec' }]],
        cam: cam([[0, 6.6, 0.9, 1.2, 0, 1.75, -0.55, 58, -4], [833, 6.0, 0.8, 0.9, 0, 1.8, -0.7, 57, -2]], { ease: 'out', shake: [[130, 1.6, 700]] }) },
      // 杖の光で、ひざをついた剣士が立ち上がる
      { name: 'h2', n: 25, setup: (r) => r.seek(22.5), cast: (T) => [...gone('cat', 'neo'), ['set', 'human', { x: -0.3, z: 1.1, yaw: 0, visible: true }], ['play', 'human', 'heroSlow', { at: T - 2500, from: 2.3, speed: 0.01, root: false, fade: 0 }], ['play', 'human', 'heroSlow', { at: T - 60, from: 2.33, speed: 2.4, root: false, fade: 0 }], ['look', 'human', 'boss', { at: T + 300 }],
        ['set', 'bird', { x: 0.5, z: 3.7, yaw: 0.25, card: 'repair', visible: true }], ['play', 'bird', 'chant', { at: T - 330 }], ['look', 'bird', 'human'], ['fire', 'bird', { at: T - 160, until: T + 420, every: 150, to: [-0.3, 0.8, 1.0], size: 0.6 }]],
        cam: cam([[0, 4.0, 0.62, 0.9, -0.1, 0.86, 2.2, 44, 4], [833, 3.6, 0.62, 0.7, -0.1, 0.95, 2.0, 42, 1]], { ease: 'out' }) },
      { name: 'c5', n: 50, setup: (r) => r.seek(22.5), step: (i) => (i < 9 ? 33.33 : i < 30 ? 16 : 33.33), cast: (T) => [...gone('neo', 'cat', 'bird'), ['set', 'human', { x: 0.9, y: 0, z: -4, visible: true }], ['path', 'human', [[T - 300, 1.9, 3.2, -5.4], [T + 260, 0.5, 6.3, -8.2], [T + 520, -0.6, 6.1, -8.9], [T + 1300, -2.9, 3.7, -6.4]]], ['play', 'human', 'whirl', { at: T - 60 }], ['look', 'human', 'boss']],
        on: { 8: (r) => hurt(r, 1.05, 'horn'), ...cutShot({ kind: 'break', tag: '部位破壊', big: '角を破壊！', small: '大技を止めやすくなった', art: 'magma-2', at: [0.7, 0.78, 1.45], main: '#ffc83c', deep: '#8a4a10' }, { at: 21 / 30, y: -0.66, hold: 1.1 }) },
        cam: cam([[0, 3.2, 4.6, -3.0, 0, 6.35, -9.6, 52, -5], [360, 2.9, 4.7, -2.9, 0, 6.2, -9.5, 51, -4], [760, 2.6, 4.7, -2.4, -0.3, 4.0, -9.0, 53, -2], [1303, 2.4, 4.6, -2.2, -0.4, 3.8, -9.0, 52, -1]], { shake: [[270, 1.6, 700]] }) },
    ],
  },
  nestF: { prep: nest(1, 2.2), shots: [{ name: 'c4b', n: 20, setup: toNest(2500), step: () => 125, cast: (T) => line(T, [['human', -0.7, 4.2], ['neo', 0.8, 4.6], ['cat', -2.0, 5.0], ['bird', 2.1, 4.8]]),
    cam: cam([[0, 1.4, 0.6, 12.4, 0, 2.5, -8, 39, -3], [2500, 1.1, 1.3, 13.0, 0, 2.7, -9, 42, 0]], { ease: 'io', shake: [[0, 0.5, 2300]] }) }] },
  nestS: { prep: nest(2, 2.2), shots: [{ name: 'c4c', n: 20, setup: toNest(2500), step: () => 125, cast: (T) => line(T, [['human', -0.7, 4.2], ['neo', 0.8, 4.6], ['cat', -2.0, 5.0], ['bird', 2.1, 4.8]]),
    cam: cam([[0, 0.5, 0.6, 12.4, 0, 2.5, -8, 39, 3], [2500, 0.4, 1.3, 13.0, 0, 2.7, -9, 42, 0]], { ease: 'io', shake: [[0, 0.5, 2300]] }) }] },
  // ── C6：大咆哮を止める ──
  roar: {
    prep: async (r) => { await nest(0, 7)(r); await hornless(r); await refill(0.16)(r); await arts(r, ['magma-4', 'raika']); await r.skip(30) },
    shots: [
      // 詠唱が始まる。巨獣が画面いっぱいにそびえる
      { name: 'c6a', n: 50, show: ['raid-bars'], stage: `(g, t, a, c, get) => { ${CASTBAR} }`, setup: (r) => r.seek(12.4), cast: (T) => line(T, FOUR.map(([id, x, z]) => [id, x, z + 2])),
        on: cutShot({ kind: 'foe', tag: '大技', big: '大咆哮', small: '10秒で止めないと、全員の体力が減る', art: 'magma-4', main: '#ff6a2a', deep: '#a3151a' }, { at: 5 / 30, y: -0.62, hold: 1.0 }),
        cam: cam([[0, 2.0, 0.6, -0.6, 0, 3.7, -8.5, 60, -5], [1667, 1.2, 0.5, -2.2, 0, 4.5, -9.5, 62, 0]], { ease: 'out', shake: [[0, 0.5, 1700]] }) },
      // 横から。左の 4 人がいっせいに撃つ。1 拍ごとに、詠唱の帯が 4 分の 1 ずつ減る
      { name: 'c6b', n: 50, show: ['raid-bars'], stage: `(g, t, a, c, get) => { ${CASTBAR} }`, on: { 12: chip(0.25), 25: chip(0.25), 37: chip(0.25) }, setup: (r) => r.seek(15.5), cast: (T) => [...line(T, [['human', -0.2, -3.6, 'whirl'], ['neo', 1.1, -1.7, 'cast'], ['cat', -1.5, -1.0, 'shoot'], ['bird', 2.2, -3.0, 'chant']], { at: T - 500 }), ['play', 'human', 'slash', { at: T - 60 }], ...ALL.map((id) => ['fire', id, { at: T - 400, until: T + 1800 }])],
        cam: cam([[0, 7.4, 0.6, -0.6, -0.4, 2.3, -5.7, 52, 4], [1667, 6.1, 0.5, 0.4, -0.3, 2.6, -6.2, 54, 0]], { ease: 'io', shake: [[0, 0.6, 1700]] }) },
      // 光が集まって、ひるむ
      { name: 'c6c', n: 50, setup: (r) => r.seek(18.5), cast: (T) => [...line(T, [['human', -2.3, -4.4, 'push'], ['neo', 3.4, 0.6, 'cast'], ['cat', -3.4, 0.8, 'shoot'], ['bird', 4.4, -0.4, 'chant']], { at: T - 500 }), ...ALL.map((id) => ['fire', id, { at: T - 400, until: T + 260 }]), ['path', 'human', [[T - 500, -2.3, 0, -4.4, 0], [T + 960, -2.3, 0, -4.4, 0], [T + 1333, -1.0, 2.0, -6.3, 0], [T + 1700, -0.4, 2.3, -6.8, 0]]], ['play', 'human', 'whirl', { at: T + 993 }]],
        on: { 4: chip(1.1), ...cutShot({ kind: 'ally', big: '大技を止めた！', small: 'いまのうちに攻撃　ダメージ 1.5倍', art: 'raika', main: '#5ff0d4', deep: '#0b6aa8' }, { at: 8 / 30, y: -0.62, hold: 0.9 }) },
        cam: cam([[0, 2.2, 0.6, -1.7, -0.2, 3.7, -9, 58, 4], [1667, 1.7, 0.8, -2.5, -0.2, 3.9, -10, 58, 0]], { ease: 'out', shake: [[150, 2.4, 900]] }) },
    ],
  },
  // ── C7：光の押し合い ──
  clash: {
    prep: async (r) => { await nest(0, 7)(r); await hornless(r); await hurt(r, 0.26); await r.skip(6) },
    shots: [
      // 真横。左の 4 人の光と、右の巨獣の光がぶつかり、味方の方へ押される
      { name: 'c7a', n: 50, hide: ['raid-clash'], setup: (r) => toClash(1500)(r), cast: (T) => [...line(T, [['human', 1.0, -0.9, 'push'], ['neo', 1.9, 0.6, 'push'], ['cat', -0.6, 0.2, 'push'], ['bird', 0.4, 1.9, 'push']], { at: T - 900 }), ...struggle(T, [0, 3.0, -5.0], [0, 2.4, -3.0], 100, 1600)],
        cam: cam([[0, 9.6, 0.6, -2.8, 0, 2.6, -3.4, 54, -4], [1667, 8.8, 0.55, -2.4, 0, 2.6, -3.1, 54, -1]], { ease: 'out', shake: [[0, 1.0, 1700]] }) },
      // 同じ向きで、4 人に寄った所から。押す人と一緒に右へ進んで、口まで押し返して、白く飛ぶ
      { name: 'c7b', n: 50, hide: ['raid-clash'], setup: (r) => toClash(4200)(r), cast: (T) => [...line(T, [['human', 1.0, -0.9, 'push'], ['neo', 1.9, 0.6, 'push'], ['cat', -0.6, 0.2, 'push'], ['bird', 0.4, 1.9, 'push']], { at: T - 900 }), ...struggle(T, [0, 2.4, -3.0], [0, 4.4, -7.6], 260, 1420)],
        cam: cam([[0, 6.4, 0.5, 0.2, 0.5, 1.5, -1.2, 48, -4], [500, 6.6, 0.6, -1.4, 0.2, 2.0, -2.8, 50, -2], [1667, 7.4, 1.3, -5.0, 0, 3.6, -6.6, 54, 2]], { shake: [[0, 1.3, 1700]] }) },
    ],
  },
  // ── D1：映像が乱れる。場所だけをちらっと（編集で強く乱す）──
  tear: {
    prep: async (r) => { await r.move(0, 12); await clean(r); await r.skip(10) },
    shots: [
      { name: 'd1a', n: 5, setup: async (r) => { await r.move(52, 8); await r.skip(10) }, cast: () => gone(...ALL), cam: cam([[0, 54.5, 1.4, 9.5, 51, 3.4, -9, 62, 6], [333, 54, 1.4, 8.6, 51, 3.4, -9, 62, 6]], { ease: 'line' }) },
      { name: 'd1b', n: 5, hide: ['raid-judge-boss'], setup: async (r) => { await r.move(-41, 4); await r.ev(() => window.__raid.scene.traverse((o) => { const e = o.matrixWorld.elements; if (o.geometry?.parameters?.width === 4.55) o.visible = false; else if (o.isMesh && Math.abs(e[12] + 41) < 0.2 && Math.abs(e[13] - 3.2) < 0.2 && Math.abs(e[14] + 6.6) < 0.05) o.layers.set(31) })); await r.skip(10) }, cast: () => gone(...ALL), cam: cam([[0, -39.2, 1.4, 5.8, -41.6, 2.6, -6, 62, -6], [333, -39.5, 1.4, 5.2, -41.6, 2.6, -6, 62, -6]], { ease: 'line' }) },
    ],
  },
  // ── E1：題名の前の畳みかけ（1 拍ずつ）。まだ見せていない動きだけ ──
  rushF: {
    prep: fight(1),
    shots: [
      // 氷の輪が立つ。もちが宙返りで抜ける
      { name: 'e1a', n: 12, setup: (r) => r.seek(6.32), cast: (T) => [...gone('human', 'neo', 'bird'), ['set', 'cat', { x: 0.2, z: 3.4, visible: true }], ['play', 'cat', 'backflip', { at: T - 760 }], ['look', 'cat', 'boss']],
        cam: cam([[0, 1.9, 0.4, 7.2, 0, 1.9, -1, 58, 7], [400, 1.6, 0.45, 7.6, 0, 2.1, -1, 56, 4]], { ease: 'out', shake: [[0, 1.8, 500]] }) },
      // 文鳥の盾に、氷がはじける
      { name: 'e1c', n: 12, setup: (r) => r.seek(1.0), cast: (T) => [...gone('human', 'neo', 'cat'), ['set', 'bird', { x: 0, z: -2.6, card: 'defense', visible: true }], ['play', 'bird', 'guard', { at: T - 700 }], ['struck', 'bird', [T + 60, T + 230]], ['breath', { at: T - 300, until: T + 900, to: [0, 1.35, -3.7], size: 1.7, card: 'defense' }], ['look', 'bird', 'boss']],
        cam: cam([[0, 4.6, 0.6, -3.0, 0, 2.0, -4.7, 54, -6], [400, 4.2, 0.6, -2.9, 0, 2.1, -4.8, 52, -4]], { ease: 'out', shake: [[60, 1.6, 500]] }) },
    ],
  },
  rushS: {
    prep: fight(2),
    shots: [
      // 十字の落雷。スライムが横へ跳ぶ
      { name: 'e1b', n: 13, setup: (r) => r.seek(5.92), cast: (T) => [...gone('human', 'cat', 'bird'), ['set', 'neo', { x: 1.6, z: 3.8, visible: true }], ['go', 'neo', 'hopBack', { at: T - 480, to: [4.9, 0, 4.6] }], ['look', 'neo', 'boss']],
        cam: cam([[0, 3.0, 0.4, 8.4, 1.3, 2.0, -1, 58, -7], [430, 3.1, 0.45, 8.8, 1.4, 2.1, -1, 58, -4]], { ease: 'out', shake: [[0, 1.8, 500]] }) },
      // 剣士が神獣の顔へ跳ぶ
      { name: 'e1d', n: 13, setup: (r) => r.seek(1.0), cast: (T) => [...gone('neo', 'cat', 'bird'), ['set', 'human', { x: 0.6, y: 0, z: -3, visible: true }], ['path', 'human', [[T - 500, 1.0, 0.6, -2.6], [T + 200, 0.3, 4.3, -6.2], [T + 700, -0.3, 4.9, -7.4]], { open: true }], ['play', 'human', 'whirl', { at: T - 140 }], ['look', 'human', 'boss']],
        cam: cam([[0, 2.9, 2.6, -2.8, 0, 4.8, -8.4, 56, 7], [430, 2.5, 2.9, -3.2, 0, 5.0, -8.6, 54, 4]], { ease: 'out', shake: [[200, 1.4, 400]] }) },
    ],
  },
  rushM: {
    prep: async (r) => { await nest(0, 7)(r); await hornless(r) },
    shots: [
      // 4 人の顔。正面から
      { name: 'e1e', n: 25, setup: toNest(9000), cast: (T) => [...line(T, [['human', -0.5, 1.4, 'ready', 0], ['neo', 0.75, 1.0, 'ready', 0], ['cat', -1.7, 0.8, 'ready', 0], ['bird', 1.95, 0.9, 'ready', -0.5]]), ...ALL.map((id) => ['look', id, 'cam']), ['light', { keyDir: [-0.4, 0.6, -0.8], keyI: 0.72 }], ['play', 'neo', 'joy', { at: T - 160 }], ['play', 'cat', 'joy', { at: T - 160 }], ['play', 'bird', 'chant', { at: T + 60 }]],
        cam: cam([[0, 0.5, 0.3, -3.3, 0.1, 1.15, 1.2, 50, -5], [833, 0.3, 0.3, -2.5, 0.1, 1.2, 1.2, 50, 0]], { ease: 'out' }) },
      // 巨獣がこちらへ吠える
      { name: 'e1f', n: 25, setup: async (r) => { await toNest(9000)(r); await roarIn(8 * F + 40)(r) }, cast: () => gone(...ALL),
        cam: cam([[0, 1.0, 4.9, -3.2, 0, 5.2, -8.4, 54, 6], [833, 0.3, 5.0, -4.9, 0, 5.2, -9, 66, 0]], { ease: 'in', shake: [[60, 2.4, 900]] }) },
    ],
  },
}
