/**
 * 手に持つ装備。形は raid/Relics.tsx の sculpt をそのまま使い、握る所が原点に来るように置きなおす。
 * 向きの決まり：刃と杖は +Y が先、弓と盾と魔眼は +Z が敵の側（弓は +Y が上の腕木）。
 */
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Quaternion, Sprite, SpriteMaterial, Vector3,
} from 'three'
import { colors, glowMap, sculpt } from '../raid/Relics'
import type { ActorId, Card } from './moves'
import { IX, clamp, smooth, type Pose, type Skel } from './pose'

/** 体ごとの装備の大きさ */
export const SIZE: Record<ActorId, Record<Card, number>> = {
  human: { exec: 1.0, remote: 1.12, user: 0.62, repair: 1.3, defense: 0.88, monitor: 0.62 },
  neo: { exec: 0.62, remote: 0.85, user: 0.50, repair: 0.9, defense: 0.85, monitor: 0.55 },
  cat: { exec: 0.66, remote: 0.94, user: 0.6, repair: 1.0, defense: 0.95, monitor: 0.58 },
  bird: { exec: 0.66, remote: 0.85, user: 0.58, repair: 1.06, defense: 0.9, monitor: 0.55 },
}
/** 手首の骨から、握る所まで。[指先の側, 手の甲の側, 親指の側]（m） */
export const PALM: Record<ActorId, [number, number, number]> = { human: [0.085, -0.032, 0.012], neo: [0.05, 0, 0], cat: [0.05, 0, 0], bird: [0.02, 0, 0] }

/** 三角形を選び、行列をかけて取り出す */
function pick(src: BufferGeometry, m: Matrix4, keep: (cx: number, cy: number, i: number) => boolean) {
  const p = src.getAttribute('position'), c = src.getAttribute('color'), xyz: number[] = [], rgb: number[] = [], v = new Vector3()
  for (let i = 0; i < p.count; i += 3) {
    if (!keep((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, i)) continue
    for (let j = i; j < i + 3; j++) { v.fromBufferAttribute(p, j).applyMatrix4(m); xyz.push(v.x, v.y, v.z); rgb.push(c.getX(j), c.getY(j), c.getZ(j)) }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(xyz), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3))
  return g
}
const shift = (x: number, y: number, z = 0) => new Matrix4().makeTranslation(-x, -y, -z)
const turnZ = (a: number) => new Matrix4().makeRotationZ(a), turnY = (a: number) => new Matrix4().makeRotationY(a)

interface Shapes { parts: Record<Card, BufferGeometry[]>; arrow: BufferGeometry; string: BufferGeometry; glow: ReturnType<typeof glowMap> }
let shapes: Shapes | null = null
function shape(): Shapes {
  if (shapes) return shapes
  const all = () => true, id = new Matrix4(), src = { exec: sculpt('exec'), remote: sculpt('remote'), repair: sculpt('repair') }
  const blade = (s: number) => pick(src.exec, turnZ(s * 0.285).multiply(shift(s * 0.108, -0.305)), (x, y) => x * s > 0 && !(y < -0.36 && Math.abs(x) < 0.05))
  // 弓：左右 360 頂点ずつ（そのうち 144〜215 がつる）、続けて矢 24・握りの星 48・玉 24・矢の尾の星 48
  const n = src.remote.getAttribute('position').count
  if (n !== 864) throw new Error('弓の形が変わっている（props.ts の番号を直す）: ' + n)
  const isString = (i: number) => i < 720 && i % 360 >= 144 && i % 360 < 216, isArrow = (i: number) => (i >= 720 && i < 744) || i >= 792
  const bow = turnY(Math.PI / 2).multiply(shift(-0.205, 0))
  shapes = {
    parts: {
      exec: [blade(1), blade(-1)],
      remote: [pick(src.remote, bow, (_x, _y, i) => !isString(i) && !isArrow(i))],
      repair: [pick(src.repair, turnZ(0.326).multiply(shift(-0.066, -0.157)), all)],
      user: [pick(sculpt('user'), id, all)], defense: [pick(sculpt('defense'), id, all)], monitor: [pick(sculpt('monitor'), id, all)],
    },
    string: pick(src.remote, bow, (_x, _y, i) => isString(i)), arrow: pick(src.remote, bow, (_x, _y, i) => isArrow(i)), glow: glowMap(),
  }
  return shapes
}
/** つるの所の、握りからの距離。引く前と、引ききるまでに伸びる分（装備の 1 倍の長さ） */
const BRACE = 0.40, DRAW = 0.36, TIP = 0.48, BUILT = 0.495
export const nockAt = (draw: number, size: number) => (BRACE + draw * DRAW) * size

/** 装備 1 つ。刃だけは 2 本 */
export class Gear {
  readonly hold: Group[]
  private readonly sprites: Sprite[] = []
  private arrow?: Mesh; private string?: BufferGeometry; private stringAt?: Float32Array
  constructor(readonly card: Card, readonly size: number) {
    const s = shape(), mat = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false })
    this.hold = s.parts[card].map((geo, i) => {
      const g = new Group(); g.name = `pv-gear-${card}-${i}`
      const add = (x: BufferGeometry) => { const m = new Mesh(x, mat); m.raycast = () => {}; m.frustumCulled = false; g.add(m); return m }
      add(geo)
      if (card === 'remote') { this.string = s.string.clone(); this.stringAt = (s.string.getAttribute('position').array as Float32Array).slice(); add(this.string); this.arrow = add(s.arrow) }
      const sp = new Sprite(new SpriteMaterial({ map: s.glow, color: colors[card], transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, fog: false, opacity: 0.4 }))
      sp.raycast = () => {}; sp.scale.setScalar(card === 'exec' ? 1.05 : 1.7); sp.position.y = card === 'exec' ? 0.42 : card === 'repair' ? 0.38 : 0; sp.renderOrder = 19
      g.add(sp); this.sprites.push(sp)
      return g
    })
  }
  /** 弓のつると矢 */
  string01(draw: number, nock: number) {
    if (!this.string || !this.stringAt) return
    const a = this.string.getAttribute('position') as BufferAttribute, o = this.stringAt
    for (let i = 0; i < a.count; i++) { const w = clamp(1 - Math.abs(o[i * 3 + 1]) / TIP); a.setZ(i, o[i * 3 + 2] + (BUILT - BRACE - draw * DRAW) * w) }
    a.needsUpdate = true
    this.arrow!.visible = nock > 0.02; this.arrow!.position.z = BUILT - BRACE - draw * DRAW; this.arrow!.scale.setScalar(Math.max(0.01, nock))
  }
  shine(k: number) { for (const s of this.sprites) s.material.opacity = k }
  dispose() { for (const g of this.hold) g.removeFromParent() }
}

const q = new Quaternion(), v = new Vector3(), w = new Vector3(), UP = new Vector3(0, 1, 0)
const BLADE = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2)
const BOW = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 1, 0), new Vector3(0, 0, 1), new Vector3(1, 0, 0)))
const SHIELD = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(-1, 0, 0), new Vector3(0, 0, 1), new Vector3(0, 1, 0)))

/** 手の中での刃の向き。k＝寝かせる量、side＝左手 1・右手 −1 */
const laid = new Quaternion(), lx = new Quaternion(), X = new Vector3(1, 0, 0)
const lay = (side: number, k: number) => laid.setFromAxisAngle(X, -0.62 * k).multiply(lx.setFromAxisAngle(UP, side * 0.80 * k)).multiply(BLADE)

export interface Held { p: Vector3; q: Quaternion; s: number }
export const palm = (id: ActorId, s: Skel, left: boolean, out: Vector3) => {
  const [x, y, z] = PALM[id], h = IX[left ? 'leftHand' : 'rightHand']
  return out.set(left ? x : -x, y, z).applyQuaternion(s.wq[h]).add(s.wp[h])
}
/** 装備を置く場所（足もとの座標）。姿勢を計算し終えた Skel を使う */
export function holdAt(id: ActorId, card: Card, s: Skel, p: Pose, T: number, out: Held[]) {
  const o = out[0], lh = IX.leftHand, rh = IX.rightHand
  o.s = 1
  if (card === 'exec') {
    palm(id, s, true, o.p); o.q.copy(s.wq[lh]).multiply(lay(1, p.tilt))
    const r = out[1]; palm(id, s, false, r.p); r.q.copy(s.wq[rh]).multiply(lay(-1, p.tilt)); r.s = 1
    if (id === 'neo' || id === 'cat') { p.press(o.p); p.press(r.p) }
    return
  }
  if (p.prop.free) {
    o.p.copy(p.prop.p); o.q.copy(p.prop.q); o.s = p.prop.s
    if (card === 'remote' && id === 'human') palm(id, s, true, o.p) // 人の弓は必ず左手に。ほかの 3 体は体のそばに浮く
    return
  }
  if (card === 'remote') { palm(id, s, true, o.p); o.q.copy(s.wq[lh]).multiply(BOW) }
  else if (card === 'repair') { palm(id, s, false, o.p); o.q.copy(s.wq[rh]).multiply(lay(-1, p.tilt * 0.6)) }
  else if (card === 'defense') { palm(id, s, true, o.p); o.q.copy(s.wq[lh]).multiply(SHIELD); o.p.add(v.set(0, 0, 0.10).applyQuaternion(o.q)) }
  else if (card === 'user') {
    // 頭の右に浮かせておき、右腕を伸ばしたら手の先へ
    const sh = s.wp[IX.rightUpperArm], d = w.subVectors(s.wp[rh], sh), far = d.length() / s.A; d.normalize()
    const k = smooth(0.70, 0.95, far) * smooth(-0.35, 0.1, d.y)
    v.set(-0.42, 0.04, 0.02).multiplyScalar(id === 'human' ? 1.05 : 1).applyAxisAngle(UP, Math.atan2(2 * (s.wq[0].w * s.wq[0].y + s.wq[0].x * s.wq[0].z), 1 - 2 * (s.wq[0].x ** 2 + s.wq[0].y ** 2)))
    o.p.copy(s.wp[IX.head]).add(v).lerp(v.copy(s.wp[rh]).addScaledVector(d, 0.24), k); o.q.setFromAxisAngle(v.set(0.2, 1, 0.1).normalize(), T * 0.0012)
  }
  else { o.p.copy(s.wp[IX.head]).add(v.set(-0.32, 0.16, 0.30)); o.q.copy(s.wq[IX.head]) }
}
/** 光が出る所（装備の座標） */
export const TIPS: Record<Card, [number, number, number]> = { exec: [0, 0.62, 0], remote: [0, 0, 0.30], repair: [0, 0.42, 0.06], user: [0, 0, 0], defense: [0, 0, 0.2], monitor: [0, 0, 0.25] }
export const tipOf = (card: Card, h: Held, size: number, out: Vector3) => out.set(...TIPS[card]).multiplyScalar(size * h.s).applyQuaternion(q.copy(h.q)).add(h.p)
