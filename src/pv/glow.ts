/**
 * PV 用の光。装備ごとの飛び道具・手元の光・着弾・束ねた光線・刃の軌跡を、まとめて数回の描画で出す。
 * 色と形は raid/Relics.tsx の Sparks に合わせる（双刃＝三日月、弓＝金の彗星、キューブ＝立方体、杖＝葉、魔眼＝走査線、盾＝六角形）。
 * 位置はすべて世界の座標。中身は時刻だけで決まる。
 */
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, Group,
  InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, PlaneGeometry, Quaternion, Vector3, type Camera, type Texture,
} from 'three'
import { colors, glowMap, light } from '../raid/Relics'
import type { Card } from './moves'
import { PI, TAU, clamp, hash, lerp, smooth } from './pose'

export const ICE = '#f3ffff'
const noHit = () => {}
const image = (w: number, h: number, a: (x: number, y: number) => number) => {
  const d = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([255, 255, 255, 255 * clamp(a((x + 0.5) / w * 2 - 1, (y + 0.5) / h * 2 - 1))], 4 * (x + y * w))
  const t = new DataTexture(d, w, h); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true
  return t
}
const glowing = (map: Texture | null, more = {}) => new MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, fog: false, ...more })

/** 世界の座標に、にじみ・輪・結晶・立方体・帯をためて描く */
export class Glow {
  readonly root = new Group()
  private readonly soft: InstancedMesh; private readonly hoops: InstancedMesh; private readonly gems: InstancedMesh; private readonly cubes: InstancedMesh
  private readonly geo = new BufferGeometry(); private readonly pos: BufferAttribute; private readonly rgb: BufferAttribute; private readonly uv: BufferAttribute
  private readonly index: Uint32Array; private n = 0; private k = 0
  readonly eye = new Vector3(); readonly face = new Quaternion()
  private readonly m = new Matrix4(); private readonly s = new Vector3(); private readonly c = new Color()

  constructor() {
    this.root.name = 'pv-glow'
    const make = (g: BufferGeometry, mat: MeshBasicMaterial, n: number, order: number) => {
      const o = new InstancedMesh(g, mat, n)
      o.frustumCulled = false; o.raycast = noHit; o.count = 0; o.renderOrder = order
      o.instanceMatrix.setUsage(DynamicDrawUsage); o.setColorAt(0, this.c); o.instanceColor!.setUsage(DynamicDrawUsage)
      this.root.add(o)
      return o
    }
    this.soft = make(new PlaneGeometry(), glowing(glowMap()), 700, 20)
    this.hoops = make(new PlaneGeometry(), glowing(image(192, 192, (x, y) => { const r = Math.hypot(x, y); return Math.exp(-(((r - 0.86) / 0.035) ** 2)) + 0.35 * Math.exp(-(((r - 0.80) / 0.12) ** 2)) * (r < 1 ? 1 : 0) }), { side: DoubleSide }), 160, 21)
    this.gems = make(new OctahedronGeometry(1), glowing(null), 2200, 22)
    this.cubes = make(new BoxGeometry(), glowing(null, { side: DoubleSide, forceSinglePass: true }), 1800, 22)
    const V = 9000
    this.pos = new BufferAttribute(new Float32Array(V * 3), 3); this.rgb = new BufferAttribute(new Float32Array(V * 3), 3); this.uv = new BufferAttribute(new Float32Array(V * 2), 2)
    for (const a of [this.pos, this.rgb, this.uv]) a.setUsage(DynamicDrawUsage)
    this.index = new Uint32Array(V * 6)
    const ix = new BufferAttribute(this.index, 1); ix.setUsage(DynamicDrawUsage)
    this.geo.setAttribute('position', this.pos); this.geo.setAttribute('color', this.rgb); this.geo.setAttribute('uv', this.uv); this.geo.setIndex(ix)
    const bands = new Mesh(this.geo, glowing(image(4, 64, (_, y) => (1 - Math.abs(y)) ** 1.5), { side: DoubleSide, vertexColors: true, forceSinglePass: true }))
    bands.frustumCulled = false; bands.raycast = noHit; bands.renderOrder = 21
    this.root.add(bands)
  }
  begin(camera: Camera) {
    camera.getWorldPosition(this.eye); camera.getWorldQuaternion(this.face)
    for (const o of [this.soft, this.hoops, this.gems, this.cubes]) o.count = 0
    this.n = this.k = 0
  }
  end() {
    for (const o of [this.soft, this.hoops, this.gems, this.cubes]) { o.instanceMatrix.needsUpdate = true; o.instanceColor!.needsUpdate = true; o.visible = o.count > 0 }
    this.geo.setDrawRange(0, this.k)
    for (const a of [this.pos, this.rgb, this.uv, this.geo.index!]) a.needsUpdate = true
  }
  /** カメラから見た角度 ang の向き */
  side(ang: number) { return F.set(Math.cos(ang), Math.sin(ang), 0).applyQuaternion(this.face) }
  private put(o: InstancedMesh, p: Vector3, q: Quaternion, x: number, y: number, z: number, tint: string, a: number) {
    if (a <= 0.004 || o.count >= o.instanceMatrix.count) return
    o.setMatrixAt(o.count, this.m.compose(p, q, this.s.set(x, y, z))); o.setColorAt(o.count++, this.c.set(tint).multiplyScalar(a))
  }
  /** やわらかいにじみ（カメラを向く） */
  dot(p: Vector3, size: number, tint: string, a = 1) { this.put(this.soft, p, this.face, size, size, 1, tint, a) }
  /** 床に落ちる光 */
  pool(p: Vector3, size: number, tint: string, a = 1) { this.put(this.soft, A.set(p.x, 0.035, p.z), FLAT, size, size, 1, tint, a) }
  hoop(p: Vector3, size: number, tint: string, a = 1, q = this.face) { this.put(this.hoops, p, q, size, size, 1, tint, a) }
  gem(p: Vector3, q: Quaternion, x: number, y: number, z: number, tint: string, a = 1) { this.put(this.gems, p, q, x, y, z, tint, a) }
  cube(p: Vector3, q: Quaternion, x: number, y: number, z: number, tint: string, a = 1) { this.put(this.cubes, p, q, x, y, z, tint, a) }
  /** 点をつないだ、カメラを向く帯。幅と明るさは先頭からの割合 0〜1 の関数 */
  band(n: number, at: (u: number, out: Vector3) => void, width: (u: number) => number, tint: string, a: (u: number) => number) {
    if ((this.n + n * 2) * 3 > this.pos.array.length) return
    this.c.set(tint)
    const start = this.n
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), w = width(u) / 2, k = a(u)
      at(u, B); at(Math.min(1, u + 0.5 / n), C); at(Math.max(0, u - 0.5 / n), D)
      C.sub(D); D.subVectors(this.eye, B); C.cross(D); if (C.lengthSq() > 1e-12) C.normalize()
      this.vert(B.x + C.x * w, B.y + C.y * w, B.z + C.z * w, k, 0); this.vert(B.x - C.x * w, B.y - C.y * w, B.z - C.z * w, k, 1)
    }
    this.stitch(start, n)
  }
  /** 網の面（u が nu 点、v が nv 点）。点ごとに明るさを決める。刃の軌跡と三日月の尾に使う */
  skin(nu: number, nv: number, at: (i: number, j: number, out: Vector3) => void, tint: string, a: (i: number, j: number) => number) {
    if ((this.n + nu * nv) * 3 > this.pos.array.length) return
    this.c.set(tint)
    const s = this.n
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { at(i, j, B); this.vert(B.x, B.y, B.z, a(i, j), 0.5) }
    for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const q = s + i * nv + j; for (const x of [q, q + 1, q + nv, q + nv, q + 1, q + nv + 1]) this.index[this.k++] = x }
  }
  private vert(x: number, y: number, z: number, k: number, v: number) {
    const i = this.n++
    this.pos.setXYZ(i, x, y, z); this.rgb.setXYZ(i, this.c.r * k, this.c.g * k, this.c.b * k); this.uv.setXY(i, 0.5, v)
  }
  private stitch(s: number, n: number) {
    for (let i = 0; i < n - 1; i++) { const a = s + i * 2; for (const j of [a, a + 1, a + 2, a + 2, a + 1, a + 3]) this.index[this.k++] = j }
  }
}
const A = new Vector3(), B = new Vector3(), C = new Vector3(), D = new Vector3(), F = new Vector3()
const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -PI / 2)
const AXIS = new Vector3(0, 1, 0), Zp = new Vector3(0, 0, 1)

// ---------------------------------------------------------------- 飛び道具

export interface Shot { card: Card; from: Vector3; to: Vector3; /** 放った時刻と飛ぶ間（ミリ秒） */ t0: number; fly: number; seed: number; size: number }
export const IMPACT_MS = 520
const SPEED: Record<Card, number> = { exec: 25, remote: 34, user: 24, repair: 19, monitor: 40, defense: 22 }
export const flightMs = (card: Card, d: number) => clamp((d / SPEED[card]) * 1000, 90, 900)

const dir = new Vector3(), side = new Vector3(), up = new Vector3(), p = new Vector3(), v = new Vector3(), w = new Vector3()
const q = new Quaternion(), q2 = new Quaternion()
/** 進む向き・横・上の 3 本を用意する */
function frame(from: Vector3, to: Vector3) {
  dir.subVectors(to, from).normalize(); side.crossVectors(dir, AXIS)
  if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize(); up.crossVectors(side, dir)
}
const around = (ang: number, r: number, out: Vector3) => out.copy(side).multiplyScalar(Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r)

/** 三日月。c を中心に、両はしが後ろへ流れる */
function crescent(g: Glow, c: Vector3, roll: number, R: number, thick: number, a: number, card: Card = 'exec') {
  const cr = Math.cos(roll), sr = Math.sin(roll)
  const at = (u: number, out: Vector3) => {
    const t = (u - 0.5) * 2.5, x = Math.sin(t) * R, y = (Math.cos(t) - 0.75) * R * 0.55, z = (Math.cos(t) - 1) * R * 0.85
    out.copy(c).addScaledVector(side, x * cr - y * sr).addScaledVector(up, x * sr + y * cr).addScaledVector(dir, z)
  }
  const taper = (u: number) => Math.sin(PI * clamp(u, 0.002, 0.998)) ** 0.8
  // 刃先から後ろへうすれていく面。うしろから見ると、内側へ向かって消える扇になる
  const NU = 26, NV = 6
  const tail = (i: number, j: number, out: Vector3) => {
    const u = i / (NU - 1), v = j / (NV - 1); at(u, out)
    out.sub(c).multiplyScalar(1 - 0.42 * v).add(c).addScaledVector(dir, -v * R * 1.05 * taper(u))
  }
  g.skin(NU, NV, tail, colors[card], (i, j) => 0.62 * a * taper(i / (NU - 1)) * (1 - j / (NV - 1)) ** 1.6)
  g.skin(NU, NV, tail, light[card], (i, j) => 0.55 * a * taper(i / (NU - 1)) * (1 - j / (NV - 1)) ** 4)
  g.band(26, at, (u) => thick * 2.6 * taper(u), colors[card], () => 0.6 * a)
  g.band(26, at, (u) => thick * 1.25 * taper(u), light[card], () => 0.8 * a)
  g.band(26, at, (u) => thick * 0.62 * taper(u), '#fff3d0', () => 0.9 * a)
}

/** 飛んでいる間の形。x は 0〜1 */
function flying(g: Glow, s: Shot, T: number, x: number) {
  const base = colors[s.card], lit = light[s.card], S = s.size, L = s.from.distanceTo(s.to)
  frame(s.from, s.to)
  const path = (u: number, out: Vector3) => out.lerpVectors(s.from, s.to, u)
  const age = (T - s.t0) / 1000
  if (s.card === 'exec') {
    const roll = (hash(s.seed) > 0.5 ? 1 : -1) * (0.35 + 0.4 * hash(s.seed + 5)), grow = lerp(0.55, 1.15, x)
    crescent(g, path(x, p), roll, S * grow, 0.17 * S * grow, smooth(0, 0.08, x) * 0.3 + 0.7)
    path(x, p); g.dot(p, 2.6 * S * grow, base, 0.5); g.pool(p, 3.4 * S, base, 0.5 / (1 + p.y * p.y * 0.5))
    for (let j = 0; j < 10; j++) {
      const u = x - 0.02 - 0.24 * hash(s.seed + j * 7), a = hash(s.seed + j) * TAU
      if (u < 0) continue
      path(u, p).add(around(a, S * (0.2 + 0.7 * hash(s.seed + j * 3)), v)); g.gem(p, q.setFromUnitVectors(AXIS, dir), 0.02 * S, 0.11 * S, 0.02 * S, j % 3 ? lit : ICE, 0.8)
    }
  } else if (s.card === 'remote') {
    // 三本の彗星。まん中が太い
    for (let i = 0; i < 3; i++) {
      const k = i - 1, u0 = clamp(x - Math.abs(k) * 0.05); if (u0 <= 0) continue
      const at = (u: number, out: Vector3) => { const h = Math.sin(PI * u) * L * 0.075; path(u, out).addScaledVector(side, k * h).addScaledVector(up, h * (0.75 - Math.abs(k) * 0.4)) }
      const len = clamp(3.4 / L, 0.05, 0.42), W = S * (k ? 0.13 : 0.22)
      const tail = (u: number, out: Vector3) => at(Math.max(0, u0 - len * u), out)
      g.band(18, tail, (u) => W * 1.9 * (1 - u) ** 0.6, base, (u) => 0.75 * (1 - u) ** 1.2)
      g.band(18, tail, (u) => W * 0.7 * (1 - u) ** 0.7, lit, (u) => (1 - u))
      at(u0, p); at(Math.min(1, u0 + 0.01), v); v.sub(p); if (v.lengthSq() < 1e-9) v.copy(dir); q.setFromUnitVectors(AXIS, v.normalize())
      g.gem(p, q, W * 0.34, W * 1.9, W * 0.34, ICE, 1); g.gem(p, q, W * 1.1, W * 0.26, W * 0.26, lit, 0.9)
      g.dot(p, W * 7, base, 0.75); g.dot(p, W * 2.6, '#fff6c8', 0.9)
      if (!k) g.pool(p, 3 * S, base, 0.45 / (1 + p.y * p.y * 0.5))
      for (let j = 0; j < 7; j++) {
        const born = u0 - 0.03 - 0.42 * hash(s.seed + j * 5 + i); if (born < 0) continue
        const old = (u0 - born) / 0.45; at(born, p); p.addScaledVector(side, (hash(s.seed + j + i * 9) - 0.5) * 0.5 * S).y -= old * 0.35 * S
        const r = 0.045 * S * (1 - old); g.gem(p, q2.setFromAxisAngle(Zp, j + age * 5), r * 0.4, r * 1.9, r * 0.4, j % 2 ? lit : ICE, 1 - old); g.gem(p, q2, r * 1.9, r * 0.4, r * 0.4, lit, 1 - old)
      }
    }
  } else if (s.card === 'user') {
    for (let j = 7; j >= 0; j--) {
      const u = x - j * 0.032; if (u < 0) continue
      const a = u * 9 + s.seed, r = 0.20 * S * Math.sin(PI * clamp(u)), size = S * (j ? 0.15 : 0.27) * (1 - j * 0.09)
      path(u, p).add(around(a + (j % 2) * PI, r * (j ? 1.6 : 0.4), v)); q.setFromAxisAngle(v.set(0.5, 0.8, 0.3).normalize(), age * 9 + j)
      g.cube(p, q, size, size, size, j ? (j % 2 ? lit : base) : ICE, j ? 0.6 - j * 0.05 : 0.95)
      if (!j) { g.cube(p, q, size * 1.6, size * 1.6, size * 1.6, base, 0.45); g.dot(p, S * 1.7, base, 0.8); g.pool(p, 2.6 * S, base, 0.45 / (1 + p.y * p.y * 0.5)) }
    }
    g.band(12, (u, out) => path(Math.max(0, x - 0.2 * u), out), (u) => 0.34 * S * (1 - u), base, (u) => 0.5 * (1 - u))
  } else if (s.card === 'repair') {
    for (const k of [0, 1]) {
      const at = (u: number, out: Vector3) => { const z = Math.max(0, x - 0.30 * u); path(z, out).add(around(z * 13 + k * PI + s.seed, 0.40 * S * Math.sin(PI * clamp(z * 0.96 + 0.02)), v)) }
      g.band(20, at, (u) => 0.17 * S * (1 - u), k ? light.repair : base, (u) => 0.85 * (1 - u))
      at(0, p); g.dot(p, 0.8 * S, base, 0.8)
    }
    for (let j = 0; j < 11; j++) {
      const z = x - 0.026 * j; if (z < 0) continue
      const a = z * 13 + s.seed + (j % 3) * TAU / 3; path(z, p).add(around(a, (0.16 + 0.05 * (j % 4)) * S, v))
      q.setFromUnitVectors(AXIS, dir).multiply(q2.setFromAxisAngle(AXIS, a)); const r = 0.12 * S * (1 - j * 0.07)
      g.gem(p, q, r * 0.42, r * 1.5, r * 0.14, j % 3 ? base : ICE, 0.95 - j * 0.06)
    }
    path(x, p); g.dot(p, 1.7 * S, light.repair, 0.65); g.pool(p, 2.6 * S, base, 0.45 / (1 + p.y * p.y * 0.5))
  } else if (s.card === 'monitor') {
    q.setFromUnitVectors(Zp, dir)
    g.band(8, (u, out) => path(x * u, out), () => 0.05 * S, light.monitor, (u) => 0.25 + 0.6 * u)
    for (let j = 0; j < 4; j++) { const u = x - j * 0.05; if (u > 0) g.hoop(path(u, p), S * (0.9 - j * 0.14), j % 2 ? light.monitor : base, 0.9 - j * 0.2, q) }
    path(x, p); g.dot(p, 1.3 * S, base, 0.8)
  } else {
    q.setFromUnitVectors(Zp, dir)
    for (let j = 0; j < 3; j++) { const u = x - j * 0.06; if (u > 0) hexagon(g, path(u, p), q, S * lerp(0.35, 0.85, u), 0.035 * S, j ? base : light.defense, 1 - j * 0.3) }
    g.dot(path(x, p), 1.6 * S, base, 0.6)
  }
}
/** 六角形のわく */
function hexagon(g: Glow, c: Vector3, face: Quaternion, r: number, t: number, tint: string, a: number, turn = 0) {
  for (let i = 0; i < 6; i++) {
    const b = turn + (i + 0.5) * TAU / 6
    v.set(Math.cos(b), Math.sin(b), 0).multiplyScalar(r * 0.866).applyQuaternion(face).add(c)
    g.cube(v, q2.setFromAxisAngle(Zp, b + PI / 2).premultiply(face), r, t, t, tint, a)
  }
}

/** 着弾。a は 0〜1。share は、ほかの人と同時に当てているときに白くとばないように弱める割合 */
function impact(g: Glow, s: Shot, a: number, share: number) {
  const base = colors[s.card], lit = light[s.card], S = s.size, k = 1 - a, out = 1 - k ** 2.6
  // 表面にうもれないように、撃った側へ少し寄せる
  frame(s.from, s.to); w.copy(s.to).addScaledVector(dir, -0.45 * S)
  g.dot(w, S * lerp(2.6, 4.4, out), base, 0.85 * share * k ** 1.6); g.dot(w, S * lerp(1.7, 0.8, a), '#ffffff', 0.8 * share * k ** 4)
  g.hoop(w, S * lerp(0.6, 3.6, out), lit, 0.9 * k ** 1.8); g.hoop(w, S * lerp(0.3, 2.4, out), base, 0.8 * k ** 1.4)
  if (s.card === 'exec') for (const z of [-1, 1]) {
    const late = clamp(a * 1.25 - (z > 0 ? 0.12 : 0)); if (late <= 0) continue
    crescent(g, p.copy(w).addScaledVector(up, 0.05), z * 0.72 + hash(s.seed), S * lerp(0.8, 1.75, 1 - (1 - late) ** 3), 0.24 * S * (1 - late), (1 - late) ** 0.8)
  }
  if (s.card === 'monitor') for (let i = 0; i < 9; i++) {
    p.copy(w).addScaledVector(side, (i - 4) * 0.2 * S).addScaledVector(up, (0.7 - 1.5 * a) * S); g.cube(p, g.face, 0.16 * S, 0.05 * S, 0.05 * S, i % 2 ? lit : ICE, k)
  }
  if (s.card === 'defense') for (let i = 0; i < 6; i++) hexagon(g, p.copy(w).add(around(i * TAU / 6 + a, S * lerp(0.4, 1.1, out), v)), g.face, S * 0.34, 0.04 * S, i % 2 ? lit : base, k)
  // 放射状に散る星くず。立方体・長い尾・葉
  for (let i = 0; i < 26; i++) {
    const ang = i * 2.39996 + s.seed, h = hash(s.seed + i * 1.7), far = S * (0.7 + 1.5 * h) * out, tint = i % 4 === 0 ? ICE : i % 3 === 0 ? lit : base
    p.copy(w).addScaledVector(g.side(ang), far).addScaledVector(dir, -0.5 * h * out * S).y -= a * a * 0.9 * S
    const size = S * (0.05 + 0.09 * hash(s.seed + i)) * k
    if (s.card === 'user') { q.setFromAxisAngle(v.set(h, 0.6, 0.4).normalize(), a * 7 + i); g.cube(p, q, size * 1.6, size * 1.6, size * 1.6, tint, 0.9) }
    else {
      q.copy(g.face).multiply(q2.setFromAxisAngle(Zp, ang - PI / 2)); const long = s.card === 'remote' ? 4.2 : s.card === 'repair' ? 1.5 : 2.6
      g.gem(p, q, size * (s.card === 'repair' ? 0.65 : 0.32), size * long, size * 0.3, tint, 1)
    }
  }
}

/** 手元の光 */
export function muzzle(g: Glow, card: Card, at: Vector3, a: number, size: number) {
  const k = (1 - a) ** 2
  g.dot(at, size * lerp(1.1, 1.9, a), colors[card], 0.95 * k); g.dot(at, size * 0.6, '#ffffff', 0.8 * k * k); g.hoop(at, size * lerp(0.25, 1.35, 1 - (1 - a) ** 2), light[card], 0.7 * k)
  g.pool(at, size * 2.8, colors[card], 0.45 * k)
}
export function drawShot(g: Glow, s: Shot, T: number, share = 1) {
  const t = T - s.t0; if (t < 0 || t > s.fly + IMPACT_MS) return
  if (t < s.fly) flying(g, s, T, t / s.fly); else impact(g, s, (t - s.fly) / IMPACT_MS, share)
}
/** 束ねた光線。from から to まで一続き。k は 0〜1 の強さ */
export function drawBeam(g: Glow, card: Card, from: Vector3, to: Vector3, T: number, k: number, size: number, seed: number, share = 1) {
  if (k <= 0.01) return
  const base = colors[card], lit = light[card], t = T / 1000, S = size * (0.92 + 0.08 * Math.sin(t * 47 + seed)), L = from.distanceTo(to)
  frame(from, to); w.copy(to).addScaledVector(dir, -0.4 * size)
  const reach = smooth(0, 0.45, k), end = new Vector3().lerpVectors(from, w, reach)
  const line = (u: number, out: Vector3) => out.lerpVectors(from, end, u), open = (u: number) => (0.45 + 0.55 * smooth(0, 0.12, u))
  g.band(14, line, (u) => 0.95 * S * open(u), base, () => 0.55 * k); g.band(14, line, (u) => 0.44 * S * open(u), lit, () => 0.8 * k); g.band(14, line, (u) => 0.17 * S * open(u), '#ffffff', () => k)
  for (let i = 0; i < 2; i++) g.band(44, (u, out) => line(u, out).add(around(u * L * 1.9 - t * 21 + i * PI + seed, 0.34 * S * open(u), v)), () => 0.10 * S, i ? lit : ICE, (u) => 0.85 * k * smooth(0, 0.1, u))
  for (let i = 0; i < 16; i++) {
    const u = (hash(seed + i) + t * (1.6 + hash(i * 3))) % 1; line(u, p).add(around(i * 2.4 + t * 5, S * (0.25 + 0.3 * hash(i * 5 + seed)), v)); const r = 0.06 * S
    if (card === 'user') g.cube(p, q.setFromAxisAngle(AXIS, t * 8 + i), r * 1.7, r * 1.7, r * 1.7, i % 2 ? lit : ICE, 0.9 * k)
    else g.gem(p, q.setFromUnitVectors(AXIS, dir), r * 0.5, r * (card === 'repair' ? 1.7 : 3.4), r * 0.5, i % 2 ? lit : ICE, 0.9 * k)
  }
  g.dot(from, 1.5 * S, base, 0.8 * k); g.dot(from, 0.6 * S, '#ffffff', 0.8 * k); g.pool(from, 4 * S, base, 0.5 * k)
  const hitK = smooth(0.4, 0.6, k); if (hitK <= 0) return
  g.dot(w, 4.0 * S, base, 0.75 * share * hitK); g.dot(w, 1.7 * S, '#ffffff', 0.75 * share * hitK)
  for (let i = 0; i < 3; i++) { const a = (t * 2.7 + i / 3) % 1; g.hoop(w, S * lerp(0.5, 3.4, a), i % 2 ? lit : base, 0.7 * (1 - a) * hitK) }
  for (let i = 0; i < 22; i++) {
    const a = (t * 2.3 + hash(i + seed)) % 1, ang = i * 2.39996; p.copy(w).addScaledVector(g.side(ang), S * (0.3 + 2.1 * (1 - (1 - a) ** 2) * (0.5 + 0.5 * hash(i * 7)))); const r = S * 0.10 * (1 - a)
    q.copy(g.face).multiply(q2.setFromAxisAngle(Zp, ang - PI / 2))
    if (card === 'user') g.cube(p, q, r, r, r, i % 2 ? lit : ICE, hitK); else g.gem(p, q, r * 0.35, r * 2.6, r * 0.35, i % 3 ? lit : ICE, hitK)
  }
}
/** 盾の前に広がる光の壁。hitAge は最後に受けてからの秒 */
export function barrier(g: Glow, c: Vector3, face: Quaternion, size: number, T: number, k: number, hitAge: number) {
  if (k <= 0.01) return
  const t = T / 1000, h = Math.exp(-hitAge * 6), base = colors.defense, lit = light.defense
  g.hoop(c, size * 2.3, lit, 0.85 * k, face); g.hoop(c, size * 2.05, base, 0.6 * k, face); g.dot(c, size * 2.6, base, (0.26 + 0.6 * h) * k)
  for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) {
    const px = (x + (y % 2 ? 0.5 : 0)) * 0.50 * size, py = y * 0.433 * size, r = Math.hypot(px, py)
    if (r > 0.96 * size) continue
    const ripple = Math.exp(-(((r / size - hitAge * 3.2) / 0.22) ** 2)) * h * 3 + 0.16 + 0.12 * Math.sin(t * 3 + x * 1.7 + y * 2.1)
    hexagon(g, A.set(px, py, 0).applyQuaternion(face).add(c), face, 0.268 * size, 0.014 * size, ripple > 0.5 ? ICE : lit, 0.8 * k * clamp(ripple + 0.06), PI / 6)
  }
  if (h > 0.05) { g.hoop(c, size * lerp(0.4, 3.2, 1 - h), ICE, h * k, face); g.dot(c, size * 1.2, '#ffffff', h * 0.8 * k) }
}
