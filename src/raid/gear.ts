/**
 * 手に持つ装備と、それを握る手袋の形。
 * 形は Relics.tsx の sculpt を使い、握る所が原点に来るように置きなおす。
 * 向きの決まり：+Y が刃・杖の先（弓は上の腕木）、+Z が敵の側、+X が右手の手のひらの向く側。
 */
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshBasicMaterial,
  Quaternion, Sprite, SpriteMaterial, Vector3, type Material,
} from 'three'
import type { CardId } from './content'
import { colors, glowMap, light, sculpt } from './Relics'

/** 手で握る物か、手のひらの上に浮く物か */
export const GRASP: Record<CardId, 'fist' | 'palm'> = { defense: 'fist', exec: 'fist', remote: 'fist', monitor: 'palm', repair: 'fist', user: 'palm' }
/** 光の出る所（装備の座標） */
export const TIP: Record<CardId, [number, number, number]> = { exec: [0, 0.62, 0], remote: [0, 0, 0.3], repair: [0, 0.42, 0.06], user: [0, 0, 0], defense: [0, 0, 0.2], monitor: [0, 0, 0.25] }

function pick(src: BufferGeometry, m: Matrix4, keep: (cx: number, cy: number, i: number) => boolean = () => true) {
  const p = src.getAttribute('position'), c = src.getAttribute('color'), xyz: number[] = [], rgb: number[] = [], v = new Vector3()
  for (let i = 0; i < p.count; i += 3) {
    if (!keep((p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, i)) continue
    for (let j = i; j < i + 3; j++) { v.fromBufferAttribute(p, j).applyMatrix4(m); xyz.push(v.x, v.y, v.z); rgb.push(c.getX(j), c.getY(j), c.getZ(j)) }
  }
  return mesh3(xyz, rgb)
}
function mesh3(xyz: number[], rgb: number[]) {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(xyz), 3))
  g.setAttribute('color', new BufferAttribute(new Float32Array(rgb), 3))
  return g
}
const shift = (x: number, y: number) => new Matrix4().makeTranslation(-x, -y, 0)
const turnZ = (a: number) => new Matrix4().makeRotationZ(a), turnY = (a: number) => new Matrix4().makeRotationY(a)

export interface Shape { parts: BufferGeometry[]; string?: BufferGeometry; arrow?: BufferGeometry }
const shapes = new Map<CardId, Shape>()
/** 双刃は左右 2 本、弓はつると矢を分ける */
export function shapeOf(card: CardId): Shape {
  const had = shapes.get(card)
  if (had) return had
  const src = sculpt(card)
  let s: Shape
  if (card === 'exec') {
    const blade = (k: number) => pick(src, turnZ(k * 0.285).multiply(shift(k * 0.108, -0.305)), (x, y) => x * k > 0 && !(y < -0.36 && Math.abs(x) < 0.05))
    s = { parts: [blade(1), blade(-1)] }
  } else if (card === 'remote') {
    // 弓：左右 360 頂点ずつ（そのうち 144〜215 がつる）、続けて矢 24・握りの星 48・玉 24・矢の尾の星 48
    const isString = (i: number) => i < 720 && i % 360 >= 144 && i % 360 < 216, isArrow = (i: number) => (i >= 720 && i < 744) || i >= 792
    const bow = turnY(Math.PI / 2).multiply(shift(-0.205, 0))
    s = { parts: [pick(src, bow, (_x, _y, i) => !isString(i) && !isArrow(i))], string: pick(src, bow, (_x, _y, i) => isString(i)), arrow: pick(src, bow, (_x, _y, i) => isArrow(i)) }
  } else if (card === 'repair') s = { parts: [pick(src, turnZ(0.326).multiply(shift(-0.066, -0.157)))] }
  else s = { parts: [pick(src, new Matrix4())] }
  src.dispose()
  shapes.set(card, s)
  return s
}

/** つるの所の、握りからの距離（装備の 1 倍の長さ）。引く前と、引ききるまでに伸びる分 */
const BRACE = 0.4, DRAW = 0.34, TIP_Y = 0.48, BUILT = 0.495
export const nockAt = (draw: number) => BRACE + draw * DRAW

/** 手元の物は壁や敵にめりこんで見えないよう、奥行きだけを手前へ寄せて描く */
export function near<T extends Material>(m: T): T {
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n gl_Position.z = gl_Position.z * .04 - gl_Position.w * .96;') }
  m.customProgramCacheKey = () => 'raid-near'
  return m
}

let glow: ReturnType<typeof glowMap> | null = null
const silent = () => {}
/** 装備 1 つ。front＝自分の目の前に出す物 */
export class Gear {
  readonly root = new Group()
  private readonly solid: MeshBasicMaterial
  private readonly aura: Sprite
  private readonly arrow?: Mesh
  private readonly string?: BufferGeometry
  private readonly at0?: Float32Array
  private drawn = -1
  constructor(readonly card: CardId, part = 0, front = false) {
    const s = shapeOf(card), dress = <T extends Material>(m: T) => (front ? near(m) : m)
    this.solid = dress(new MeshBasicMaterial({ vertexColors: true, toneMapped: false }))
    const add = (g: BufferGeometry) => { const m = new Mesh(g, this.solid); m.raycast = silent; m.frustumCulled = false; this.root.add(m); return m }
    add(s.parts[part] ?? s.parts[0])
    if (s.string && s.arrow) {
      this.string = s.string.clone()
      this.at0 = (s.string.getAttribute('position').array as Float32Array).slice()
      add(this.string)
      this.arrow = add(s.arrow)
      this.draw(0, true)
    }
    glow ??= glowMap()
    this.aura = new Sprite(dress(new SpriteMaterial({ map: glow, color: colors[card], transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0.3 })))
    this.aura.raycast = silent
    this.aura.scale.setScalar(card === 'exec' ? 1.05 : 1.7)
    this.aura.position.y = card === 'exec' ? 0.42 : card === 'repair' ? 0.38 : 0
    this.root.add(this.aura)
  }
  /** 光り方と明るさ。止められているあいだは暗くする */
  shine(k: number, dim = 1) { this.aura.material.opacity = k; this.solid.color.setScalar(dim) }
  /** 弓のつると矢 */
  draw(pull: number, nocked: boolean) {
    if (!this.string || !this.at0) return
    this.arrow!.visible = nocked
    if (Math.abs(pull - this.drawn) < 0.004) return
    this.drawn = pull
    const a = this.string.getAttribute('position') as BufferAttribute, o = this.at0, back = BUILT - nockAt(pull)
    for (let i = 0; i < a.count; i++) a.setZ(i, o[i * 3 + 2] + back * Math.max(0, 1 - Math.abs(o[i * 3 + 1]) / TIP_Y))
    a.needsUpdate = true
    this.arrow!.position.z = back
  }
  dispose() { this.root.removeFromParent(); this.solid.dispose(); this.aura.material.dispose(); this.string?.dispose() }
}

// ── 手袋 ──────────────────────────────────────────────
const sun = new Vector3(-0.35, 0.8, -0.5).normalize()
/** 白い手袋に、装備の色の手首。面ごとに陰影を焼き込む（装備と同じ描き方） */
export function glove(card: CardId, grasp: 'fist' | 'palm', left: boolean): BufferGeometry {
  const xyz: number[] = [], rgb: number[] = [], col = new Color(), a = new Vector3(), b = new Vector3(), c = new Vector3()
  const part = (g: BufferGeometry, tint: string) => {
    const p = g.getAttribute('position'), ix = g.index!
    for (let i = 0; i < ix.count; i += 3) {
      const tri = [a, b, c].map((v, j) => { v.fromBufferAttribute(p, ix.getX(i + j)); if (left) v.x *= -1; return v })
      if (left) tri.reverse()
      for (const v of tri) xyz.push(v.x, v.y, v.z)
      const n = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0])).normalize()
      col.set(tint).multiplyScalar(0.72 + 0.34 * n.dot(sun))
      for (let j = 0; j < 3; j++) rgb.push(col.r, col.g, col.b)
    }
    g.dispose()
  }
  /** 角を落とした箱。先を少し細くする */
  const block = (w: number, h: number, d: number, x: number, y: number, z: number, tint: string, rx = 0, ry = 0, rz = 0) =>
    part(new CylinderGeometry(0.62, 0.7, 1, 8, 1).rotateY(Math.PI / 8).scale(w, h, d).rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z), tint)
  const white = '#f4f7ff', shade = '#d5def2', base = colors[card], lit = light[card]
  if (grasp === 'fist') {
    // 柄（+Y）をにぎった右手。甲は −X、指は +Z をまわって +X へ
    block(0.034, 0.088, 0.074, -0.034, 0, -0.004, white)
    for (let i = 0; i < 4; i++) {
      const y = 0.033 - i * 0.0218, k = i === 3 ? 0.88 : 1
      block(0.036, 0.0205, 0.03 * k, -0.02, y, 0.036, white)
      block(0.03, 0.0205, 0.026 * k, 0.012, y, 0.037, shade)
      block(0.024, 0.0205, 0.034 * k, 0.03, y, 0.014, white)
    }
    block(0.022, 0.05, 0.024, 0.012, 0.047, 0.012, white, 0.5, 0, -0.95)
    part(new BoxGeometry(0.012, 0.03, 0.034).translate(-0.056, 0.004, -0.004), lit)
  } else {
    // 上を向けた右の手のひら。指は +Z、親指は −X
    block(0.078, 0.028, 0.08, 0, 0, 0, white)
    for (let i = 0; i < 4; i++) {
      const x = 0.031 - i * 0.0205, k = [0.82, 1, 1.05, 0.95][i]
      block(0.02, 0.02, 0.042 * k, x * 1.05, 0.007, 0.052, white, -0.3)
      block(0.018, 0.018, 0.036 * k, x * 1.16, 0.025, 0.052 + 0.031 * k, shade, -0.85)
    }
    block(0.024, 0.022, 0.056, -0.053, 0.012, 0.016, white, -0.4, -0.65)
  }
  const wrist = grasp === 'fist' ? new Vector3(-0.034, -0.012, -0.045) : new Vector3(0, -0.004, -0.05)
  part(new CylinderGeometry(0.041, 0.043, 0.026, 10).rotateX(Math.PI / 2).translate(wrist.x, wrist.y, wrist.z), base)
  return mesh3(xyz, rgb)
}
/** 手袋の座標での手首 */
export const wristOf = (grasp: 'fist' | 'palm', left: boolean) => (grasp === 'fist' ? new Vector3(left ? 0.034 : -0.034, -0.012, -0.055) : new Vector3(0, -0.004, -0.06))
/** 手首（原点）から +Y へ 1 m のびる袖。長さは y の倍率で合わせる */
export function sleeve(card: CardId) {
  const xyz: number[] = [], rgb: number[] = [], col = new Color(), v = new Vector3(), n = new Vector3()
  const ring = (y0: number, y1: number, r0: number, r1: number, tint: string) => {
    const at = (i: number, y: number, r: number) => v.set(Math.cos(i * Math.PI / 5) * r, y, Math.sin(i * Math.PI / 5) * r).toArray()
    for (let i = 0; i < 10; i++) {
      const p = [at(i, y0, r0), at(i, y1, r1), at(i + 1, y0, r0), at(i + 1, y0, r0), at(i, y1, r1), at(i + 1, y1, r1)]
      const k = 0.7 + 0.3 * n.set(Math.cos((i + 0.5) * Math.PI / 5), 0, Math.sin((i + 0.5) * Math.PI / 5)).dot(new Vector3(-0.5, 0, 0.85))
      col.set(tint).multiplyScalar(k)
      for (const q of p) { xyz.push(...q); rgb.push(col.r, col.g, col.b) }
    }
  }
  ring(0, 0.07, 0.038, 0.047, '#22315c'); ring(0.07, 0.1, 0.051, 0.051, colors[card]); ring(0.1, 1, 0.047, 0.075, '#1a2549')
  return mesh3(xyz, rgb)
}

// ── 振り方 ────────────────────────────────────────────
/** 位置 3 つと、傾き 3 つ（X＝前に倒すと負、Y＝内へ、Z＝内へ寝かせる）。左手は左右を裏返す */
export type Key = [x: number, y: number, z: number, rx: number, ry: number, rz: number]
type Move = { rest: Key; wind: Key; hit: Key }
/** 目の前の手元。x・y は画面の半分を 1、z は目からの距離（m） */
export const EYE: Record<CardId, Move> = {
  exec: { rest: [0.54, -0.62, 0.64, -0.35, 0.1, 0.3], wind: [0.74, -0.3, 0.56, 0.35, -0.3, -0.45], hit: [0.12, -0.72, 0.74, -1.15, 0.5, 1.15] },
  repair: { rest: [0.5, -0.66, 0.7, -0.25, 0, 0.16], wind: [0.6, -0.6, 0.64, 0.2, 0, -0.1], hit: [0.4, -0.62, 0.88, -0.95, 0.1, 0.2] },
  remote: { rest: [0.5, -0.42, 0.78, 0, 0.16, 0.42], wind: [0.48, -0.4, 0.8, 0, 0.16, 0.36], hit: [0.48, -0.4, 0.72, 0.1, 0.16, 0.36] },
  defense: { rest: [0.56, -0.6, 0.72, 0, 0.35, 0.06], wind: [0.6, -0.66, 0.6, 0.15, 0.4, 0.1], hit: [0.3, -0.36, 1.0, -0.12, 0.1, 0] },
  user: { rest: [0.5, -0.4, 0.66, 0.1, 0, 0], wind: [0.56, -0.56, 0.56, 0.2, 0, 0], hit: [0.3, -0.24, 0.92, -0.35, 0, 0] },
  monitor: { rest: [0.5, -0.4, 0.66, 0.1, 2.45, 0], wind: [0.56, -0.54, 0.56, 0.2, 2.45, 0], hit: [0.3, -0.24, 0.92, -0.2, 2.9, 0] },
}
/** 体から見た手元。肩から、腕の長さを 1 として外・上・前 */
export const BODY: Record<CardId, Move> = {
  exec: { rest: [0.18, -0.58, 0.52, -0.55, 0, 0.2], wind: [0.35, 0.3, 0.35, 0.5, 0, -0.3], hit: [-0.35, -0.35, 0.7, -1.45, 0.3, 0.8] },
  repair: { rest: [0.2, -0.5, 0.5, -0.15, 0, 0.1], wind: [0.2, 0, 0.42, 0.3, 0, 0], hit: [0, -0.05, 0.85, -0.9, 0, 0] },
  remote: { rest: [0.05, -0.32, 0.68, 0, 0, 0.25], wind: [0, -0.02, 0.92, 0, 0, 0.05], hit: [0, -0.02, 0.9, 0.08, 0, 0.05] },
  defense: { rest: [-0.05, -0.35, 0.52, 0, 0, 0], wind: [0.05, -0.3, 0.4, 0, 0, 0], hit: [-0.2, -0.1, 0.9, 0, 0, 0] },
  user: { rest: [0.12, -0.42, 0.58, 0, 0, 0], wind: [0.12, -0.48, 0.42, 0, 0, 0], hit: [0, -0.1, 0.86, 0, 0, 0] },
  monitor: { rest: [0.12, -0.42, 0.58, 0, 0, 0], wind: [0.12, -0.48, 0.42, 0, 0, 0], hit: [0, -0.1, 0.86, 0, 0, 0] },
}
/** 目の前に出すとき・体に持たせるときの大きさ（m） */
export const EYE_SIZE: Record<CardId, number> = { exec: 0.44, remote: 0.5, user: 0.16, repair: 0.5, defense: 0.36, monitor: 0.19 }
export const BODY_SIZE: Record<CardId, number> = { exec: 0.95, remote: 1.05, user: 0.36, repair: 1.2, defense: 0.8, monitor: 0.4 }

const s3 = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t) }
/** 振りはじめからの割合 t（0〜1）での形。0 と 1 は構え */
export function moveAt(m: Move, t: number, out: Key): Key {
  const a = t < 0.2 ? m.rest : t < 0.42 ? m.wind : m.hit, b = t < 0.2 ? m.wind : t < 0.42 ? m.hit : m.rest
  const k = t < 0.2 ? s3(t / 0.2) : t < 0.42 ? ((t - 0.2) / 0.22) ** 2 : s3((t - 0.42) / 0.58)
  for (let i = 0; i < 6; i++) out[i] = a[i] + (b[i] - a[i]) * k
  return out
}
/** 弓：引いて、放して、また矢をつがえる */
export const bowAt = (t: number) => ({ pull: t >= 1 ? 0.18 : t < 0.42 ? 0.18 + 0.82 * s3(t / 0.38) : t < 0.5 ? 0 : 0.18 * s3((t - 0.6) / 0.4), nocked: t < 0.42 || t > 0.72 })
const HALF = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
const ex = new Quaternion(), ax = new Vector3()
/** 見ている向き（−Z が前）と傾きから、装備の向き（+Z が前）を出す */
export function turn(aim: Quaternion, k: Key, left: boolean, out: Quaternion) {
  const s = left ? -1 : 1
  out.copy(aim)
  out.multiply(ex.setFromAxisAngle(ax.set(0, 1, 0), k[4] * s)).multiply(ex.setFromAxisAngle(ax.set(0, 0, 1), k[5] * s)).multiply(ex.setFromAxisAngle(ax.set(1, 0, 0), k[3]))
  return out.multiply(HALF)
}
