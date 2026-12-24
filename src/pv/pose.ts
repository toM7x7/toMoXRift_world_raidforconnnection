/**
 * PV 用の姿勢の計算。VRM 1.0 の正規化ボーン（正面 +Z、左 +X、T ポーズ、休みの回転なし）を共通の形にして、
 * アバターごとの寸法は Skel が持つ。手足は「どこに置くか」で決めて 2 本の骨を逆算する（頭身が違っても同じ動きが使える）。
 */
import { Euler, Matrix4, Quaternion, Vector3 } from 'three'

export type Side = 'left' | 'right'
export type V3 = readonly [number, number, number]
export const SIDES: Side[] = ['left', 'right']
const FINGER = ['Index', 'Middle', 'Ring', 'Little'] as const
const JOINT = ['Proximal', 'Intermediate', 'Distal'] as const
const arm = (s: Side): [string, string | null][] => [
  [`${s}Shoulder`, 'upperChest'], [`${s}UpperArm`, `${s}Shoulder`], [`${s}LowerArm`, `${s}UpperArm`], [`${s}Hand`, `${s}LowerArm`]]
const leg = (s: Side): [string, string | null][] => [
  [`${s}UpperLeg`, 'hips'], [`${s}LowerLeg`, `${s}UpperLeg`], [`${s}Foot`, `${s}LowerLeg`], [`${s}Toes`, `${s}Foot`]]
const hand = (s: Side): [string, string | null][] => [
  [`${s}ThumbMetacarpal`, `${s}Hand`], [`${s}ThumbProximal`, `${s}ThumbMetacarpal`], [`${s}ThumbDistal`, `${s}ThumbProximal`],
  ...FINGER.flatMap((f) => JOINT.map((j, i): [string, string | null] => [`${s}${f}${j}`, i ? `${s}${f}${JOINT[i - 1]}` : `${s}Hand`]))]
/** 親が必ず先に来る並び */
const TREE: [string, string | null][] = [
  ['hips', null], ['spine', 'hips'], ['chest', 'spine'], ['upperChest', 'chest'], ['neck', 'upperChest'], ['head', 'neck'],
  ...arm('left'), ...arm('right'), ...leg('left'), ...leg('right'), ...hand('left'), ...hand('right')]
export const BONES = TREE.map((b) => b[0])
export const N = BONES.length
export const IX: Record<string, number> = Object.fromEntries(BONES.map((b, i) => [b, i]))
export const PARENT = TREE.map((b) => (b[1] === null ? -1 : IX[b[1]]))
const MIRROR = BONES.map((b) => IX[b.startsWith('left') ? 'right' + b.slice(4) : b.startsWith('right') ? 'left' + b.slice(5) : b])

export const PI = Math.PI, TAU = PI * 2, DEG = PI / 180
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
/** 種つきの乱数（同じ番号なら同じ値） */
export const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }
/** 山なりの重み。a で立ち上がり b で消える */
export const bump = (x: number, a: number, b: number, edge = 0.25) => {
  const w = (b - a) * edge
  return smooth(a, a + w, x) * (1 - smooth(b - w, b, x))
}

type Key = readonly [number, ...number[]]
/** 時刻つきの値を、行きすぎない三次の曲線でつなぐ。loop を渡すと輪にする */
export function keys(t: number, ks: readonly Key[], loop = 0): number[] {
  const n = ks.length, m = ks[0].length - 1
  if (loop) t = ((t % loop) + loop) % loop
  const at = (i: number): [number, readonly number[]] => {
    if (!loop) { const k = ks[clamp(i, 0, n - 1)]; return [k[0], k] }
    const w = Math.floor(i / n), k = ks[i - w * n]
    return [k[0] + w * loop, k]
  }
  let i = 0
  if (!loop && t <= ks[0][0]) return ks[0].slice(1) as number[]
  if (!loop && t >= ks[n - 1][0]) return ks[n - 1].slice(1) as number[]
  if (loop && t < ks[0][0]) t += loop
  while (i < n - 1 && t >= ks[i + 1][0]) i++
  const [t0, a] = at(i), [t1, b] = at(i + 1), [tp, p] = at(i - 1), [tn, q] = at(i + 2)
  const h = t1 - t0 || 1, u = (t - t0) / h, out: number[] = []
  for (let j = 1; j <= m; j++) {
    const d = (b[j] - a[j]) / h, d0 = t0 > tp ? (a[j] - p[j]) / (t0 - tp) : d, d1 = tn > t1 ? (q[j] - b[j]) / (tn - t1) : d
    // 山と谷では傾きを 0 に、同じ向きなら調和平均（行きすぎない）
    let m0 = d0 * d <= 0 ? 0 : (2 * d0 * d) / (d0 + d), m1 = d1 * d <= 0 ? 0 : (2 * d1 * d) / (d1 + d)
    if (!loop && i === 0) m0 = 0
    if (!loop && i === n - 2) m1 = 0
    const u2 = u * u, u3 = u2 * u
    out.push(a[j] * (2 * u3 - 3 * u2 + 1) + m0 * h * (u3 - 2 * u2 + u) + b[j] * (-2 * u3 + 3 * u2) + m1 * h * (u3 - u2))
  }
  return out
}

/** 装備の置き場所（アバターの足もとを原点、正面 +Z、メートル）。free のときだけ使う */
export interface Prop { free: boolean; p: Vector3; q: Quaternion; s: number }
export class Pose {
  readonly q = BONES.map(() => new Quaternion())
  /** 腰の、休みの位置からのずれ（メートル） */
  readonly hips = new Vector3()
  readonly prop: Prop = { free: false, p: new Vector3(), q: new Quaternion(), s: 1 }
  /** 指を握る強さ（左、右）。1 で握りこぶし。負なら動きの指のまま */
  readonly grip = [-1, -1]
  /** 弓を引いた量 0〜1、つがえた矢の見え方 0〜1 */
  draw = 0
  nock = 1
  /** 顔を向ける重み（look が効く強さ）。宙返り中などは 0 */
  gaze = 1
  /** 刃を、指先の側と外の側へ寝かせる量 0〜1。武器を持たない前提で作られた動き（VRMA）で使う */
  tilt = 0
  /** 弾む体（もちスライム・鏡餅）のつぶれ（1 より小）と伸び（1 より大）。太さは体積が変わらないように決まる */
  sq = 1
  /** 弾む体の、いちばん下の高さ（m）。つぶれ・伸び・ずれは、ここを支点にする */
  foot = 0
  /** 弾む体の、すそを残したまま上だけをずらす量 [左, 前]（高さ 1 に対する割合） */
  readonly lean = [0, 0]
  reset() {
    for (const q of this.q) q.identity()
    this.hips.set(0, 0, 0)
    this.prop.free = false; this.prop.s = 1
    this.grip[0] = this.grip[1] = -1
    this.draw = 0; this.nock = 1; this.gaze = 1; this.tilt = 0
    this.sq = 1; this.foot = 0; this.lean[0] = this.lean[1] = 0
    return this
  }
  copy(o: Pose) { return this.mix(o, o, 1) }
  /** a から b へ w だけ混ぜる */
  mix(a: Pose, b: Pose, w: number) {
    for (let i = 0; i < N; i++) this.q[i].slerpQuaternions(a.q[i], b.q[i], w)
    this.hips.lerpVectors(a.hips, b.hips, w)
    const pa = a.prop, pb = b.prop, p = this.prop
    p.p.lerpVectors(pa.p, pb.p, w); p.q.slerpQuaternions(pa.q, pb.q, w); p.s = lerp(pa.s, pb.s, w); p.free = pa.free || pb.free
    for (let i = 0; i < 2; i++) this.grip[i] = w < 0.5 ? a.grip[i] : b.grip[i]
    this.draw = lerp(a.draw, b.draw, w); this.nock = lerp(a.nock, b.nock, w); this.gaze = lerp(a.gaze, b.gaze, w); this.tilt = lerp(a.tilt, b.tilt, w)
    this.sq = lerp(a.sq, b.sq, w); this.foot = lerp(a.foot, b.foot, w)
    for (let i = 0; i < 2; i++) this.lean[i] = lerp(a.lean[i], b.lean[i], w)
    return this
  }
  /** 左右を入れかえる */
  mirror() {
    const s = this.q.map((q) => q.clone())
    for (let i = 0; i < N; i++) { const m = s[MIRROR[i]]; this.q[i].set(m.x, -m.y, -m.z, m.w) }
    this.hips.x *= -1; this.lean[0] *= -1
    this.prop.p.x *= -1; this.prop.q.set(this.prop.q.x, -this.prop.q.y, -this.prop.q.z, this.prop.q.w)
    this.grip.reverse()
    return this
  }
  /** 体の上の点を、つぶれ・ずれのあとの場所へ移す */
  press(v: Vector3) {
    const y = this.sq, k = 1 / Math.sqrt(y), { x, z } = this.hips, h = (v.y - this.foot) * y
    return v.set(x + (v.x - x) * k + this.lean[0] * h, this.foot + h, z + (v.z - z) * k + this.lean[1] * h)
  }
  /** 弾む体のつぶれ・ずれを表す行列（足もとの座標） */
  jelly(out: Matrix4) {
    const y = this.sq, k = 1 / Math.sqrt(y), { x, z } = this.hips, f = this.foot, [a, b] = this.lean
    return out.set(k, a * y, 0, x * (1 - k) - a * y * f, 0, y, 0, f * (1 - y), 0, b * y, k, z * (1 - k) - b * y * f, 0, 0, 0, 1)
  }
}

/** アバター 1 体の寸法と、姿勢から各関節の場所を求める計算 */
export class Skel {
  readonly has: boolean[]
  readonly rest: Vector3[]
  readonly wp = BONES.map(() => new Vector3())
  readonly wq = BONES.map(() => new Quaternion())
  /** 腿＋すね、上腕＋前腕、腰の高さ */
  readonly L: number; readonly A: number; readonly H: number
  readonly thigh: number; readonly shin: number; readonly upper: number; readonly fore: number
  /** 足うらの点（かかと・母指球・つま先）。[骨, 骨からのずれ] */
  readonly soles: [number, Vector3][]

  constructor(rest: Record<string, Vector3 | undefined>, soles: [string, V3][]) {
    this.has = BONES.map((b) => !!rest[b])
    // 無い骨は、いちばん近い親と同じ場所に置く（回転は fold で子へ移すので、場所は使わない）
    this.rest = BONES.map((_, i) => {
      let j = i
      while (j > 0 && !rest[BONES[j]]) j = PARENT[j]
      return rest[BONES[j]]!.clone()
    })
    const d = (a: string, b: string) => this.rest[IX[a]].distanceTo(this.rest[IX[b]])
    this.thigh = d('leftUpperLeg', 'leftLowerLeg'); this.shin = d('leftLowerLeg', 'leftFoot')
    this.upper = d('leftUpperArm', 'leftLowerArm'); this.fore = d('leftLowerArm', 'leftHand')
    this.L = this.thigh + this.shin; this.A = this.upper + this.fore; this.H = this.rest[0].y
    this.soles = soles.map(([b, o]) => [IX[b], new Vector3(...o).sub(this.rest[IX[b]])])
  }

  /** このアバターに無い骨の回転を、子の骨へ移す */
  fold(p: Pose) {
    for (let i = 1; i < N; i++) {
      if (this.has[i]) continue
      const q = p.q[i]
      if (Math.abs(q.w) > 0.99999) continue
      for (let j = i + 1; j < N; j++) if (PARENT[j] === i) p.q[j].premultiply(q)
      q.identity()
    }
  }
  fk(p: Pose, upto = N) {
    this.wp[0].addVectors(this.rest[0], p.hips); this.wq[0].copy(p.q[0])
    for (let i = 1; i < upto; i++) this.joint(p, i)
  }
  joint(p: Pose, i: number) {
    const a = PARENT[i]
    this.wp[i].subVectors(this.rest[i], this.rest[a]).applyQuaternion(this.wq[a]).add(this.wp[a])
    this.wq[i].multiplyQuaternions(this.wq[a], p.q[i])
  }
  /** 足うら（足のない体は、すそ）のいちばん低い高さ */
  lowest(p: Pose, points = this.soles) {
    this.fk(p, IX.leftThumbMetacarpal)
    let y = Infinity
    for (const [b, o] of points) y = Math.min(y, tmp.copy(o).applyQuaternion(this.wq[b]).y + this.wp[b].y)
    return y
  }
}

const tmp = new Vector3(), e = new Euler(), m4 = new Matrix4(), m5 = new Matrix4()
const S = new Vector3(), T = new Vector3(), D = new Vector3(), P = new Vector3(), J = new Vector3()
const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), u = new Vector3(), l = new Vector3()
const qa = new Quaternion(), qb = new Quaternion(), qc = new Quaternion(), qi = new Quaternion()
const AX = new Vector3(1, 0, 0), AY = new Vector3(0, 1, 0), AZ = new Vector3(0, 0, 1)

export interface ArmSpec {
  /** 手首の場所。[外, 上, 前]、腕の長さを 1 とする。肩から測る。abs のときは足もとからのメートル（左 +X） */
  to: V3
  space?: 'chest' | 'root' | 'abs'
  /** ひじの向き [外, 上, 前] */
  pole?: V3
  /** 握った柄が指す向き。足もとの座標 [外, 上, 前]。決めなければ、ひじの曲がりから自然に決まる */
  blade?: V3
  /** 前腕のひねり（度）。内向き（手のひらが下）が正 */
  twist?: number
  /** 手首の曲げ（度）[手の甲側, 親指側, ひねり] */
  wrist?: V3
  grip?: number
}
export interface LegSpec {
  /** 休みの足首の場所からのずれ [外, 上, 前]、脚の長さを 1 とする */
  to: V3
  /** つま先を外へ向ける角度、かかとを上げる角度（度） */
  yaw?: number
  pitch?: number
  pole?: V3
  /** 床に付いている足（腰をそこへ届く高さまで下げる） */
  plant?: boolean
}

/** 1 つの姿勢を組み立てる */
export class Poser {
  p!: Pose
  constructor(readonly s: Skel) {}
  start(p: Pose) { this.p = p.reset(); return this }
  private set(name: string, rx: number, ry: number, rz: number) { this.p.q[IX[name]].setFromEuler(e.set(rx * DEG, ry * DEG, rz * DEG, 'YXZ')) }
  /** 腰のずれ（脚の長さを 1 とする [左, 上, 前]）と向き（度。前かがみ・左向き・左に傾くが正） */
  hips(x: number, y: number, z: number, pitch = 0, yaw = 0, roll = 0) {
    this.p.hips.set(x, y, z).multiplyScalar(this.s.L)
    this.set('hips', pitch, yaw, roll)
  }
  /** 腰の上下をメートルで足す（頭身の低い体の跳びはね用） */
  rise(m: number) { this.p.hips.y += m }
  spine(pitch: number, yaw = 0, roll = 0) {
    const up = this.s.has[IX.upperChest], a = up ? [0.3, 0.35, 0.35] : [0.45, 0.55, 0]
    this.set('spine', pitch * a[0], yaw * a[0], roll * a[0]); this.set('chest', pitch * a[1], yaw * a[1], roll * a[1])
    if (up) this.set('upperChest', pitch * a[2], yaw * a[2], roll * a[2])
  }
  /** 顔の向き（足もとの座標、度。下向き・左向きが正）。体がどう回っていても、ここを向く。限りは首 75 度 */
  head(pitch: number, yaw = 0, roll = 0) {
    this.s.fk(this.p, IX.head + 1)
    const c = this.s.has[IX.upperChest] ? IX.upperChest : IX.chest
    qa.copy(this.s.wq[c]).invert().multiply(qb.setFromEuler(e.set(pitch * DEG, yaw * DEG, roll * DEG, 'YXZ')))
    const a = 2 * Math.acos(clamp(Math.abs(qa.w))), k = a > 75 * DEG ? (75 * DEG) / a : 1
    this.p.q[IX.neck].slerpQuaternions(qi, qa, 0.42 * k); this.p.q[IX.head].slerpQuaternions(qi, qa, 0.58 * k)
  }
  /** 肩甲骨。外側の端を [上, 前] へ（度） */
  shoulder(side: Side, up: number, fwd: number) { const k = side === 'left' ? 1 : -1; this.set(side + 'Shoulder', 0, -fwd * k, up * k) }

  arm(side: Side, o: ArmSpec) {
    const { s, p } = this, k = side === 'left' ? 1 : -1
    const iu = IX[side + 'UpperArm'], il = IX[side + 'LowerArm'], ih = IX[side + 'Hand'], is = IX[side + 'Shoulder']
    s.fk(p, IX.head + 1); s.joint(p, is); s.joint(p, iu)
    S.copy(s.wp[iu])
    const c = s.has[IX.upperChest] ? IX.upperChest : IX.chest, space = o.space ?? 'chest'
    if (space === 'abs') T.set(...o.to)
    else {
      T.set(o.to[0] * k, o.to[1], o.to[2]).multiplyScalar(s.A)
      if (space === 'chest') T.applyQuaternion(s.wq[c])
      T.add(S)
    }
    D.subVectors(T, S)
    const a = s.upper, b = s.fore, d = clamp(D.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.998)
    D.normalize()
    const pole = o.pole ?? [0.55, -0.75, -0.5]
    P.set(pole[0] * k, pole[1], pole[2]); if (space === 'chest') P.applyQuaternion(s.wq[c])
    P.addScaledVector(D, -P.dot(D)); if (P.lengthSq() < 1e-6) P.set(0, -1, 0).addScaledVector(D, D.y); P.normalize()
    const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sin = Math.sqrt(1 - cos * cos)
    J.copy(S).addScaledVector(D, a * cos).addScaledVector(P, a * sin)
    u.subVectors(J, S).normalize(); T.copy(S).addScaledVector(D, d); l.subVectors(T, J).normalize()
    // 前腕は、ひじの張り出しと逆の側へ曲がる。親指（+Z）がその側に来る
    Z.copy(P).negate().addScaledVector(u, P.dot(u)).normalize()
    this.aimBone(iu, u, Z, k)
    Y.crossVectors(Z, X.copy(u).multiplyScalar(k)).normalize()
    Z.crossVectors(X.copy(l).multiplyScalar(k), Y).normalize()
    this.world(iu, il, l, Z, k)
    // 前腕のひねり：柄の向きが決まっていれば、それに合わせる。無ければ twist
    const pw = s.wq[il]
    let tw = (o.twist ?? 0) * DEG
    if (o.blade) {
      D.set(o.blade[0] * k, o.blade[1], o.blade[2]).normalize()
      X.copy(AX).applyQuaternion(pw); Y.copy(AY).applyQuaternion(pw); Z.copy(AZ).applyQuaternion(pw)
      tw = Math.atan2(-D.dot(Y), D.dot(Z))
      tw = clamp(tw, -115 * DEG, 115 * DEG)
    }
    p.q[il].multiply(qa.setFromAxisAngle(AX, tw * 0.55)); s.joint(p, il)
    p.q[ih].setFromAxisAngle(AX, tw * 0.45); s.joint(p, ih)
    if (o.blade) {
      Z.copy(AZ).applyQuaternion(s.wq[ih]); qa.setFromUnitVectors(Z, D)
      const ang = 2 * Math.acos(clamp(Math.abs(qa.w))), f = ang > 62 * DEG ? (62 * DEG) / ang : 1
      qb.slerpQuaternions(qi, qa, f).multiply(s.wq[ih])
      p.q[ih].copy(qc.copy(s.wq[il]).invert()).multiply(qb)
    } else if (o.wrist) p.q[ih].multiply(qa.setFromEuler(e.set(o.wrist[2] * DEG, -o.wrist[1] * DEG * k, o.wrist[0] * DEG * k)))
    s.joint(p, ih)
    if (o.grip !== undefined) p.grip[side === 'left' ? 0 : 1] = o.grip
  }
  /** 骨 i の休みの向きを dir へ、休みの正面（+Z）を fwd の側へ向ける */
  private aimBone(i: number, dir: Vector3, fwd: Vector3, k: number) { this.world(PARENT[i], i, dir, fwd, k) }
  private world(parent: number, i: number, dir: Vector3, fwd: Vector3, k: number) {
    const s = this.s, child = i + 1
    D.subVectors(s.rest[child], s.rest[i]).normalize()
    basis(m5, D, AZ, k); basis(m4, dir, fwd, k)
    m4.multiply(m5.transpose())
    qa.setFromRotationMatrix(m4)
    this.p.q[i].copy(qb.copy(s.wq[parent]).invert()).multiply(qa)
    s.joint(this.p, i)
  }

  /** 両足を置く。床に付く足が届くように腰を下げる */
  legs(left: LegSpec, right: LegSpec) {
    const { s, p } = this, spec = [left, right]
    s.fk(p, 1)
    let drop = 0
    SIDES.forEach((side, i) => {
      const o = spec[i], k = i ? -1 : 1, iu = IX[side + 'UpperLeg']
      s.joint(p, iu)
      if (!o.plant) return
      this.ankle(side, o, k)
      const dx = Math.hypot(T.x - s.wp[iu].x, T.z - s.wp[iu].z), reach = s.L * 0.992
      if (dx < reach) drop = Math.max(drop, s.wp[iu].y - T.y - Math.sqrt(reach * reach - dx * dx))
    })
    if (drop > 0) p.hips.y -= drop
    s.fk(p, IX.head + 1)
    SIDES.forEach((side, i) => this.leg(side, spec[i]))
  }
  private ankle(side: Side, o: LegSpec, k: number) {
    const { s } = this, f = s.rest[IX[side + 'Foot']]
    T.set(f.x + o.to[0] * k * s.L, f.y + o.to[1] * s.L, f.z + o.to[2] * s.L)
    // かかとを上げると、足首はつま先を軸に前へ動く
    const h = f.y, pitch = (o.pitch ?? 0) * DEG
    if (o.plant && pitch > 0) { const toe = h * 1.9; T.y += Math.sin(pitch) * toe; T.z += (1 - Math.cos(pitch)) * toe }
  }
  leg(side: Side, o: LegSpec) {
    const { s, p } = this, k = side === 'left' ? 1 : -1
    const iu = IX[side + 'UpperLeg'], il = IX[side + 'LowerLeg'], jf = IX[side + 'Foot'], it = IX[side + 'Toes']
    s.wp[0].addVectors(s.rest[0], p.hips); s.wq[0].copy(p.q[0]); s.joint(p, iu)
    S.copy(s.wp[iu]); this.ankle(side, o, k)
    D.subVectors(T, S)
    const a = s.thigh, b = s.shin, d = clamp(D.length(), Math.abs(a - b) + 1e-4, (a + b) * 0.998)
    D.normalize()
    const yaw = (o.yaw ?? 0) * DEG * k, pole = o.pole ?? [Math.sin((o.yaw ?? 0) * DEG) + 0.06, 0, 1]
    P.set(pole[0] * k, pole[1], pole[2]); P.addScaledVector(D, -P.dot(D))
    if (P.lengthSq() < 1e-5) P.set(0, 1, 0).addScaledVector(D, -D.y)
    P.normalize()
    const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sin = Math.sqrt(1 - cos * cos)
    J.copy(S).addScaledVector(D, a * cos).addScaledVector(P, a * sin)
    u.subVectors(J, S).normalize(); T.copy(S).addScaledVector(D, d); l.subVectors(T, J).normalize()
    legBasis(m4, u, P); D.subVectors(s.rest[il], s.rest[iu]).normalize(); legBasis(m5, D, AZ)
    qa.setFromRotationMatrix(m4.multiply(m5.transpose()))
    p.q[iu].copy(qb.copy(s.wq[0]).invert()).multiply(qa); s.joint(p, iu)
    // すねも同じちょうつがいの向き
    X.copy(AX).applyQuaternion(s.wq[iu]); Z.crossVectors(X, Y.copy(l).negate()).normalize()
    legBasis(m4, l, Z); D.subVectors(s.rest[jf], s.rest[il]).normalize(); legBasis(m5, D, AZ)
    qa.setFromRotationMatrix(m4.multiply(m5.transpose()))
    p.q[il].copy(qb.copy(s.wq[iu]).invert()).multiply(qa); s.joint(p, il)
    const pitch = o.pitch ?? 0
    qa.setFromEuler(e.set(pitch * DEG, yaw, 0, 'YXZ'))
    p.q[jf].copy(qb.copy(s.wq[il]).invert()).multiply(qa); s.joint(p, jf)
    p.q[it].setFromAxisAngle(AX, -clamp(pitch, 0, 50) * DEG * 0.8)
  }
  /** 宙にある足。腰から見た角度（度）：腿を前へ・ひざを曲げる・つま先をのばす・外へ開く */
  legFree(side: Side, thigh: number, knee: number, toe = 30, out = 4) {
    const k = side === 'left' ? 1 : -1
    this.set(side + 'UpperLeg', -thigh, 0, out * k); this.set(side + 'LowerLeg', knee, 0, 0); this.set(side + 'Foot', toe, 0, 0)
  }
  /** 体の向きを丸ごと回す（宙返り・きりもみ・かたむき）。中心は腰 */
  tumble(pitch: number, yaw: number, roll: number) { this.p.q[0].premultiply(qa.setFromEuler(e.set(pitch * DEG, yaw * DEG, roll * DEG, 'YXZ'))) }
  /** 装備を足もとの座標 [左, 上, 前]（メートル）に置く */
  prop(at: V3 | Vector3, rot: Quaternion | V3, size = 1) {
    const o = this.p.prop
    if (at instanceof Vector3) o.p.copy(at); else o.p.set(...at)
    if (rot instanceof Quaternion) o.q.copy(rot); else o.q.setFromEuler(e.set(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG, 'YXZ'))
    o.s = size; o.free = true
  }
}

/** 腕の座標：X＝骨の向き（右腕は逆）、Z＝親指の側 */
function basis(m: Matrix4, dir: Vector3, fwd: Vector3, k: number) {
  bx.copy(dir).multiplyScalar(k); bz.copy(fwd).addScaledVector(bx, -fwd.dot(bx)).normalize(); by.crossVectors(bz, bx)
  return m.makeBasis(bx, by, bz)
}
/** 脚の座標：-Y＝骨の向き、Z＝ひざの向く側 */
function legBasis(m: Matrix4, dir: Vector3, fwd: Vector3) {
  by.copy(dir).negate(); bz.copy(fwd).addScaledVector(by, -fwd.dot(by)).normalize(); bx.crossVectors(by, bz)
  return m.makeBasis(bx, by, bz)
}
const bx = new Vector3(), by = new Vector3(), bz = new Vector3()

/** 足もとの座標での向き [外, 上, 前] → クォータニオン（+Y を dir へ、+Z を face の側へ） */
export function pointing(dir: V3, face: V3 = [0, 0, 1], out = new Quaternion()) {
  by.set(...dir).normalize(); bz.set(...face); bz.addScaledVector(by, -bz.dot(by)).normalize(); bx.crossVectors(by, bz)
  return out.setFromRotationMatrix(m4.makeBasis(bx, by, bz))
}
