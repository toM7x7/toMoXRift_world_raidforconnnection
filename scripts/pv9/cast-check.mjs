/**
 * 4 人の動きの見本帳を作る → output/pv9/cast-check.jpg（約 1 分）
 *   node scripts/pv9/cast-check.mjs               PV で使う動き（USED）
 *   node scripts/pv9/cast-check.mjs all           全部の動き（数分かかる）→ cast-check-all.jpg
 *   node scripts/pv9/cast-check.mjs 'hero|run'    名前で選ぶ → cast-check-part.jpg
 * 1 つの動きを 2 つの時刻で、斜め前から。左から 文鳥・もちスライム・人・鏡餅。
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { rig, root } from './rig.mjs'

const USED = ['ready', 'run', 'cast', 'shoot', 'guard', 'push', 'hopBack', 'land', 'hit', 'joy', 'brace', 'tuck', 'flip', 'cheer', 'duckL', 'duckR']
const arg = process.argv[2], only = arg === 'all' ? /./ : arg ? new RegExp(arg) : new RegExp(`^(${USED.join('|')})$`)
const X = { bird: 2.02, neo: 0.70, human: -0.60, cat: -1.90 }, IDS = Object.keys(X), Z = 3
const W = 480, H = 236, HEAD = 24, SET = 2, ACROSS = 2 // 1 枚の絵の大きさ・見出しの高さ・時刻の数・横に並べる動きの数
/** 動きに合わせて持ちかえる装備 */
const CARD = { guard: { bird: 'defense', neo: 'user', human: 'defense', cat: 'remote' }, shoot: { human: 'remote' }, cast: { human: 'user', cat: 'user' } }
/** 撮る時刻（秒）。書いていない物は、当たる時刻の前後か、全体の 3 割・6 割 */
const AT = { stand: [0.5, 2], ready: [0.5, 1.0], run: [0.1, 0.35], slash: [0.17, 0.6], whirl: [0.2, 0.36], shoot: [0.38, 0.50], cast: [0.12, 0.30], chant: [0.2, 0.36], guard: [0.6, 1.2], push: [0.7, 1.5], hopBack: [0.34, 0.62], land: [0.40, 0.57], fly: [0.5, 1.5], hover: [0.5, 1.5], hit: [0.08, 0.22], joy: [0.10, 0.42], brace: [0.9, 1.4], tuck: [0.45, 0.95], flip: [0.96, 1.42], cheer: [1.25, 2.02], duckL: [0.9, 1.35], duckR: [0.9, 1.35] }

const r = await rig({ width: W, ss: 2, blur: 1, quality: 0.92 })
try {
  await r.init()
  const list = Object.entries(await r.cast.clips()).filter(([k]) => only.test(k))
  // 床と 4 人だけを残す（ほかの物はカメラに写らない層へ移す）
  await r.ev(() => {
    const s = window.__raid.scene
    let floor = null
    s.traverse((o) => { if (o.isMesh && o.geometry.parameters?.width === 28 && o.material.type === 'MeshBasicMaterial' && !floor && o.visible) floor = o })
    s.traverse((o) => { let p = o; while (p && p.name !== 'pv-cast') p = p.parent; if (!p && o !== floor && (o.isMesh || o.isSprite || o.isLine || o.isPoints)) o.layers.set(9) })
    s.background = window.__cast.troupe.actors.get('human').flash.pvFlash.value.clone().set('#1b2750')
  })
  const cam = [2.9, 1.35, Z - 5.7, 0.10, 0.92, Z, 31], cells = []
  // 姿勢は時刻だけで決まるので、途中は飛ばしてよい。揺れ骨が落ちつく分だけ、手前から刻んで進める
  const reach = async (t) => { let d = t - (await r.now()); if (d > 330) { await r.frame(cam, null, d - 320); d = 320 } for (; d > 0.01; d -= 80) await r.frame(cam, null, Math.min(80, d)) }
  for (const [clip, info] of list) {
    const began = Date.now()
    const at = AT[clip] ?? (info.hits.length ? [info.hits[0] - 0.45, info.hits[0] + 0.05] : [0.3, 0.6].map((k) => k * info.len)), T = await r.now()
    await r.cast.reset(); r.cut()
    await r.cue(IDS.flatMap((id) => [
      ['set', id, { x: X[id], y: clip === 'land' ? 1.0 : 0, z: Z, yaw: 0 }], ...(CARD[clip]?.[id] ? [['set', id, { card: CARD[clip][id], at: T - 1e6 }]] : []),
      clip === 'land' ? ['go', id, clip, { at: T, fade: 0, to: [X[id], 0, Z] }] : ['play', id, clip, { at: T, fade: 0 }],
      ...(clip === 'guard' ? [['struck', id, [T + 1100]]] : []),
    ]))
    for (const s of at) { await reach(T + s * 1000 - 34); r.cut(); cells.push([await r.frame(cam, 'data', 34), clip, s, info]) }
    console.log(clip, ((Date.now() - began) / 1000).toFixed(1) + ' 秒')
  }
  // ページの中で 1 枚に並べる
  const jpg = await r.ev(async ({ cells, W, H, HEAD, SET, ACROSS }) => {
    const c = document.createElement('canvas'), rows = Math.ceil(cells.length / SET / ACROSS); c.width = W * SET * ACROSS; c.height = rows * (H + HEAD)
    const g = c.getContext('2d'); g.fillStyle = '#0a0f24'; g.fillRect(0, 0, c.width, c.height)
    for (const [i, [data, clip, s, info]] of cells.entries()) {
      const n = Math.floor(i / SET), x = ((n % ACROSS) * SET + (i % SET)) * W, y = Math.floor(n / ACROSS) * (H + HEAD), im = new Image()
      im.src = 'data:image/jpeg;base64,' + data; await im.decode(); g.drawImage(im, x, y + HEAD, W, H)
      if (i % SET === 0) { g.fillStyle = '#ffe27a'; g.font = 'bold 17px sans-serif'; g.fillText(clip, x + 8, y + 18); const w = g.measureText(clip).width; g.fillStyle = '#c9d6ff'; g.font = '14px sans-serif'; g.fillText(`${info.len} 秒${info.loop ? '・くり返し' : ''}　${info.note}`, x + 18 + w, y + 18) }
      g.fillStyle = 'rgba(8,12,30,.7)'; g.fillRect(x + W - 52, y + HEAD + H - 20, 52, 20); g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(s.toFixed(2), x + W - 40, y + HEAD + H - 6)
    }
    g.fillStyle = '#3b4a86'; for (let k = 1; k < ACROSS; k++) g.fillRect(k * SET * W - 1, 0, 3, c.height)
    return c.toDataURL('image/jpeg', 0.88).split(',')[1]
  }, { cells, W, H, HEAD, SET, ACROSS })
  const file = join(root, !arg ? 'cast-check.jpg' : arg === 'all' ? 'cast-check-all.jpg' : 'cast-check-part.jpg')
  writeFileSync(file, Buffer.from(jpg, 'base64')); console.log(file, list.length, '個の動き', r.stats())
} finally { await r.close() }
