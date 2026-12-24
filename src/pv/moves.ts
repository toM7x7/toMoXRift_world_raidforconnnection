/**
 * PV 用の自作の動き。どれも「時刻 t の姿勢」を返すだけの関数で、同じ時刻なら同じ絵になる。
 * 体つきが違うので、人・弾む体（もちスライムと、短い足の付いた鏡餅）・文鳥（翼）で書き分ける。
 */
import { Quaternion, Vector3 } from 'three'
import { SIZE, nockAt } from './props'
import { DEG, IX, PI, TAU, Pose, Poser, bump, clamp, hash, keys, lerp, pointing, smooth, type ArmSpec, type LegSpec, type Side, type V3 } from './pose'

export type ActorId = 'human' | 'neo' | 'cat' | 'bird'
export type Card = 'defense' | 'exec' | 'remote' | 'monitor' | 'repair' | 'user'
export interface Env {
  id: ActorId
  card: Card | null
  /** 動きの中の時刻（秒） */
  t: number
  /** 通しの時刻（秒）。息づかいや漂いに使う */
  T: number
  /** path で進んだ道のり（その体の 1 倍の大きさでのメートル）と速さ */
  travel: number
  speed: number
  /** 狙う向き（足もとの座標） */
  aim: V3
  seed: number
}
type Fn = (o: Poser, e: Env) => void
export interface Move {
  len: number
  loop?: boolean
  /** 撃つ・当てる・着地する時刻（秒） */
  hits?: number[]
  /** go() で動く間（秒）。[動き出し, 着地] */
  span?: [number, number]
  note: string
  human: Fn
  neo?: Fn
  cat?: Fn
  bird?: Fn
}

const wave = (T: number, hz: number, ph = 0) => Math.sin(TAU * (T * hz + ph))
/** なめらかな揺れ（いくつかの波を足した物） */
const drift = (T: number, seed: number, hz = 0.23) => (wave(T, hz, seed) + 0.6 * wave(T, hz * 1.73, seed * 3.1) + 0.35 * wave(T, hz * 2.9, seed * 7.7)) / 1.95
const shake = (T: number, seed: number, hz = 11) => (wave(T, hz, seed) + wave(T, hz * 1.37, seed * 2.3)) * 0.5
const v3 = (a: number[], i = 0): V3 => [a[i], a[i + 1], a[i + 2]]
const both = (o: Poser, f: (s: Side) => ArmSpec) => { o.arm('left', f('left')); o.arm('right', f('right')) }
const pitchOf = (d: V3) => Math.asin(clamp(d[1] / Math.hypot(...d), -1, 1)) / DEG
const Q = (x: number, y: number, z: number) => new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), y * DEG)
  .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), x * DEG)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), z * DEG))
/** 矢・盾・杖の先（+Z）を狙う向きへ */
const faceTo = (d: V3, roll = 0) => {
  const z = new Vector3(...d).normalize(), y = new Vector3(0, 1, 0).addScaledVector(z, -z.y).normalize()
  return pointing([y.x, y.y, y.z], [z.x, z.y, z.z]).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll * DEG))
}

// ---------------------------------------------------------------- 足のある体の立ち方

/** 前後に開いて腰を落とした構え。front 側の足が前 */
function stance(o: Poser, front: Side, wide: number, sink: number, x = 0, z = 0, yaw = 0, pitch = 0, roll = 0, heel = 18) {
  // うしろから見ても足が重ならないように、横にも開く
  const f: LegSpec = { to: [0.20 * wide, 0, 0.30 * wide], yaw: 14, plant: true }
  const b: LegSpec = { to: [0.24 * wide, 0, -0.33 * wide], yaw: 44, pitch: heel, plant: true }
  o.hips(x, -sink, z, pitch, yaw, roll)
  o.legs(front === 'left' ? f : b, front === 'left' ? b : f)
}

const stand: Fn = (o, e) => {
  const b = wave(e.T, 0.27, e.seed), s = drift(e.T, e.seed, 0.09)
  o.hips(0.012 * s, -0.014 + 0.004 * b, 0, 0, 0, 1.4 * s)
  o.spine(2 + 1.1 * b, 0, -1.4 * s)
  o.legs({ to: [0.03, 0, 0.03], yaw: 9, plant: true }, { to: [0.04, 0, -0.05], yaw: 14, plant: true })
  o.arm('left', { to: [0.17, -0.94, 0.07], twist: 12, grip: 0.35 }); o.arm('right', { to: [0.17, -0.94, 0.05], twist: 12, grip: 0.35 })
  o.head(1 - b, 3 * drift(e.T, e.seed + 0.4, 0.07))
}

// ---------------------------------------------------------------- 人

const bladeReady: Fn = (o, e) => {
  const b = wave(e.T, 0.42, e.seed), s = drift(e.T, e.seed, 0.2)
  stance(o, 'left', 1.12, 0.19 + 0.012 * b, 0, 0.02 + 0.02 * s, -24, 7, 0)
  o.spine(13 + 1.4 * b, 6 + 2 * s, 0)
  o.shoulder('right', -4, -8)
  o.arm('left', { to: [0.16, -0.52 + 0.015 * b, 0.58], space: 'root', pole: [0.8, -0.5, -0.4], blade: [0.34, 0.66, 0.80], grip: 1 })
  o.arm('right', { to: [0.42, -0.62 + 0.015 * b, -0.32], space: 'root', pole: [0.6, 0.2, -0.9], blade: [0.45, -0.15, -1], grip: 1 })
  o.head(-pitchOf(e.aim) * 0.6 + 1.2 * b, 0)
}
/** 空手・ほかの装備のときの構え */
const looseReady: Fn = (o, e) => {
  const b = wave(e.T, 0.42, e.seed), s = drift(e.T, e.seed, 0.2)
  stance(o, 'left', 1, 0.14 + 0.012 * b, 0, 0.02 * s, -18, 5, 0)
  o.spine(9 + 1.4 * b, 8 + 2 * s, 0)
  o.arm('left', { to: [0.05, -0.36 + 0.015 * b, 0.62], space: 'root', pole: [0.7, -0.7, -0.3], twist: 25, grip: 0.45 })
  o.arm('right', { to: [0.10, -0.50 + 0.015 * b, 0.40], space: 'root', pole: [0.7, -0.6, -0.5], twist: 20, grip: 0.45 })
  o.head(-pitchOf(e.aim) * 0.6 + b, 0)
  if (e.card === 'remote') bowRest(o)
  if (e.card === 'defense') o.prop([0.16, o.s.H * 1.02, o.s.A * 0.98], faceTo([0.12, 0.05, 1], 6 * s))
  if (e.card === 'repair') { o.prop([-0.30, o.s.H * 0.92, 0.34], Q(8, 0, 6 + 2 * s)); o.arm('right', { to: [-0.30, o.s.H * 0.92, 0.34], space: 'abs', pole: [0.6, -0.7, -0.4], grip: 1 }) }
}

/** 走る足。u=0 で着地。脚の長さの 3.6 倍で 1 周 */
export const STRIDE = 3.6
const gait = (u: number) => keys(u, [
  [0, 0.34, 0.0, -10], [0.10, -0.02, 0, 0], [0.20, -0.38, 0.0, 16], [0.285, -0.64, 0.10, 56],
  [0.42, -0.72, 0.42, 96], [0.58, -0.20, 0.52, 74], [0.74, 0.36, 0.40, 16], [0.88, 0.55, 0.16, -14],
], 1)
function runLegs(o: Poser, ph: number, lean: number, amp = 1) {
  const bob = -Math.cos(2 * TAU * (ph - 0.1))
  o.hips(0.02 * Math.sin(TAU * ph), -0.075 + 0.042 * bob, 0, lean, 9 * Math.cos(TAU * ph) * amp, -3.5 * Math.sin(TAU * ph + 0.5))
  const leg = (off: number): LegSpec => { const k = gait((ph + off) % 1); return { to: [-0.02, k[1], k[0] * amp], pitch: k[2], yaw: 3, plant: k[1] < 0.02 && (ph + off) % 1 < 0.24 } }
  o.legs(leg(0), leg(0.5))
}
const running = (e: Env, stride: number, idle: number) => (e.speed > 0.4 ? e.travel / stride : e.t * idle)
const humanRun: Fn = (o, e) => {
  const ph = (((running(e, STRIDE * o.s.L, 1.75)) % 1) + 1) % 1, c = Math.cos(TAU * ph)
  const armed = e.card === 'exec'
  runLegs(o, ph, armed ? 19 : 13)
  o.spine(armed ? 19 : 9, -15 * c, 2 * Math.sin(TAU * ph))
  if (armed) {
    // 双刃を後ろへ流して走る
    o.shoulder('left', -4, -12); o.shoulder('right', -4, -12)
    both(o, (s) => {
      const k = s === 'left' ? c : -c
      return { to: [0.40 + 0.03 * k, -0.42 + 0.05 * k, -0.62 - 0.13 * k], space: 'root', pole: [0.75, 0.45, -0.3], blade: [0.42, 0.10 + 0.05 * k, -1], grip: 1 }
    })
  } else {
    both(o, (s) => {
      const k = s === 'left' ? -c : c // 足と逆の腕が前
      return k > 0
        ? { to: [0.10 - 0.14 * k, -0.52 + 0.30 * k, 0.24 + 0.40 * k], pole: [0.35, -0.9, -0.5], twist: -8, grip: 0.8 }
        : { to: [0.16 - 0.10 * k, -0.52 - 0.10 * k, 0.24 + 0.66 * k], pole: [0.35, -0.1, -1], twist: -8, grip: 0.8 }
    })
  }
  o.head(-pitchOf(e.aim) * 0.35 + 2, 0)
}

/** 双刃の 4 連撃。1 拍（0.4167 秒）に 1 回ずつ。144 拍／分に合わせてある */
const BEAT = 60 / 144
const slashHits = [0.17, 0.17 + BEAT, 0.17 + 2 * BEAT, 0.2 + 3 * BEAT]
const slash: Fn = (o, e) => {
  const L = 4 * BEAT, t = e.t % L, up = pitchOf(e.aim) / 90
  const B = (n: number, d: number) => n * BEAT + d
  // 体：ひねり（左が正）・前かがみ・前後・沈み
  const body = keys(t, [
    [0, -44, 4, -0.05, 0.16], [B(0, 0.11), -8, 14, 0.13, 0.20], [B(0, 0.17), 30, 20, 0.20, 0.25], [B(0, 0.30), 50, 17, 0.16, 0.24],
    [B(1, 0.02), 46, 10, 0.04, 0.18], [B(1, 0.11), 8, 12, 0.14, 0.20], [B(1, 0.17), -28, 17, 0.20, 0.24], [B(1, 0.30), -52, 16, 0.15, 0.25],
    [B(2, 0.02), -50, 18, 0.02, 0.28], [B(2, 0.11), -10, 10, 0.12, 0.20], [B(2, 0.17), 26, 0, 0.20, 0.13], [B(2, 0.30), 42, -8, 0.16, 0.08],
    [B(3, 0.03), 8, -14, 0.04, 0.02], [B(3, 0.13), 0, 6, 0.16, 0.10], [B(3, 0.20), -2, 34, 0.26, 0.34], [B(3, 0.31), -12, 36, 0.22, 0.34],
  ], L)
  const yaw = body[0]
  stance(o, 'left', 1.25, body[3], 0, body[2], yaw * 0.42, body[1] * 0.4, 0, 30 + 60 * body[2])
  o.spine(body[1] * 0.75, yaw * 0.62, -yaw * 0.06)
  const U = up * 0.55 // 狙う高さに合わせて、振りぬく先を上げる
  const R = keys(t, [
    [0, 0.34, 0.60, -0.34, 0.1, 0.9, -0.7], [B(0, 0.10), 0.46, 0.66, 0.28, 0.35, 0.85, 0.35], [B(0, 0.17), 0.06, 0.06 + U, 0.92, 0.05, 0.25, 1], [B(0, 0.25), -0.56, -0.50, 0.46, -0.85, -0.45, 0.45],
    [B(0, 0.38), -0.60, -0.62, 0.10, -0.75, -0.55, -0.45], [B(1, 0.12), 0.18, -0.72, -0.10, 0.4, -0.35, -0.9], [B(1, 0.32), 0.42, -0.70, -0.46, 0.25, -0.3, -1],
    [B(2, 0.05), 0.40, -0.72, -0.30, 0.3, -0.55, -0.8], [B(2, 0.12), 0.30, -0.42, 0.58, 0.35, -0.35, 0.9], [B(2, 0.18), 0.0, 0.18 + U, 0.92, -0.05, 0.35, 1], [B(2, 0.27), -0.38, 0.74, 0.40, -0.45, 0.95, -0.1],
    [B(3, 0.03), 0.02, 0.90, -0.05, 0.10, 0.55, -0.9], [B(3, 0.12), 0.05, 0.86, 0.32, 0.10, 0.95, 0.25], [B(3, 0.20), 0.02, 0.10 + U, 0.94, 0.05, 0.05, 1], [B(3, 0.28), 0.0, -0.58, 0.66, 0.05, -0.75, 0.75],
  ], L)
  const Lh = keys(t, [
    [0, 0.30, -0.55, 0.30, 0.3, 0.3, 0.8], [B(0, 0.20), 0.52, -0.38, -0.30, 0.6, 0.0, -0.8], [B(1, 0.02), 0.68, 0.10, -0.46, 0.7, 0.45, -0.6], [B(1, 0.10), 0.76, 0.12, 0.30, 0.9, 0.2, 0.5],
    [B(1, 0.17), 0.10, 0.02 + U, 0.94, 0.0, 0.12, 1], [B(1, 0.25), -0.62, -0.08, 0.48, -1, 0.0, 0.25], [B(1, 0.40), -0.66, 0.02, 0.16, -0.9, 0.35, -0.5], [B(2, 0.22), -0.10, 0.50, 0.40, -0.3, 0.9, 0.1],
    [B(3, 0.03), 0.02, 0.90, -0.05, 0.10, 0.55, -0.9], [B(3, 0.12), 0.05, 0.86, 0.32, 0.10, 0.95, 0.25], [B(3, 0.20), 0.02, 0.10 + U, 0.94, 0.05, 0.05, 1], [B(3, 0.28), 0.0, -0.58, 0.66, 0.05, -0.75, 0.75],
  ], L)
  o.shoulder('right', clamp(R[1] * 20, -6, 18), R[2] * 14); o.shoulder('left', clamp(Lh[1] * 20, -6, 18), Lh[2] * 14)
  const spec = (k: number[]): ArmSpec => ({ to: v3(k), space: 'root', pole: [0.8, -0.35, -0.55], blade: v3(k, 3), grip: 1 })
  o.arm('right', spec(R)); o.arm('left', spec(Lh))
  o.head(-pitchOf(e.aim) * 0.6, 0)
}
/** 1 回転して両方の刃で薙ぐ */
const whirl: Fn = (o, e) => {
  const t = e.t, a = keys(t, [[0, 40, 0.12, 0], [0.16, 58, 0.26, 0], [0.34, -170, 0.10, 0.10], [0.48, -330, 0.18, 0.02], [0.62, -372, 0.30, 0], [0.95, -360, 0.18, 0]])
  const spin = a[0], tuck = bump(t, 0.16, 0.56)
  o.hips(0, -a[1] + a[2], 0.06, 8, spin, -6 * tuck)
  // 回るあいだは軸足 1 本。足も体と一緒に回す
  const r = spin * DEG, foot = (x: number, y: number, z: number, yaw: number, pitch: number, plant: boolean): LegSpec & { r: number } => ({ to: [x, y, z], yaw, pitch, plant, r })
  const w = smooth(0.10, 0.22, t) * (1 - smooth(0.50, 0.62, t))
  const place = (side: Side, l: LegSpec): LegSpec => {
    const k = side === 'left' ? 1 : -1, x = l.to[0] * k, z = l.to[2], c = Math.cos(r), s = Math.sin(r)
    return { ...l, to: [lerp(l.to[0], (x * c + z * s) * k, w), l.to[1], lerp(z, z * c - x * s, w)], yaw: (l.yaw ?? 0) + spin * k * w, pole: [lerp(0.1, Math.sin(r) * k, w), 0, lerp(1, Math.cos(r), w)] }
  }
  o.legs(place('left', foot(0.06, 0, 0.30, 8, 20 * w, true)), place('right', foot(0.14, 0.10 * w, -0.34, 40, 34, w < 0.3)))
  o.spine(14, -16 * w, 0)
  both(o, (s) => ({ to: s === 'left' ? [0.86, -0.18 + 0.15 * w, 0.05 - 0.35 * w] : [0.86, -0.18 + 0.15 * w, -0.05 + 0.40 * w], pole: [0.2, -0.6, -0.8],
    blade: rot(s === 'left' ? [1, 0.12, -0.55] : [1, 0.12, 0.55], spin * (s === 'left' ? 1 : -1)), grip: 1 }))
  if (w < 0.5) o.head(-pitchOf(e.aim) * 0.5, 0)
}
const rot = (d: V3, yaw: number): V3 => { const c = Math.cos(yaw * DEG), s = Math.sin(yaw * DEG); return [d[0] * c + d[2] * s, d[1], d[2] * c - d[0] * s] }

/** 両手を前に出して放つ（光のキューブ、解析の魔眼、空手） */
const castHits = [0.27]
const cast: Fn = (o, e) => {
  const L = 2 * BEAT, k = keys(e.t % L, [[0, -0.12, 6, -30, 0.14], [0.13, -0.18, -4, -42, 0.20], [0.24, 0.16, 16, 8, 0.24], [0.27, 0.22, 20, 14, 0.25], [0.40, 0.17, 15, 10, 0.23], [0.62, 0.0, 9, -14, 0.17]], L)
  const g = keys(e.t % L, [[0, 0.30, -0.42, -0.12], [0.13, 0.36, -0.36, -0.34], [0.24, 0.04, 0, 0.86], [0.27, 0.0, 0.02, 0.97], [0.40, 0.02, 0, 0.90], [0.62, 0.18, -0.26, 0.36]], L)
  const up = pitchOf(e.aim)
  stance(o, 'left', 1.2, k[3], 0, k[0], k[2] * 0.4, k[1] * 0.4, 0, 28)
  o.spine(k[1] * 0.7 - up * 0.15, k[2] * 0.6, 0)
  const f = smooth(-0.2, 0.7, g[2]), a = e.aim, n = Math.hypot(...a)
  both(o, (s) => ({ to: [g[0] - 0.02, lerp(g[1], (a[1] / n) * 0.96, f), lerp(g[2], (a[2] / n) * 0.97, f)], space: 'root', pole: [0.8, -0.6, -0.2], wrist: [62 * f, 0, 0], twist: 60 * f, grip: s ? 0.12 : 0 }))
  o.head(-up * 0.6, 0)
  const at = handMid(o), d = lerp(0.10, 0.30, f)
  o.prop([at.x + a[0] / n * d, at.y + a[1] / n * d + 0.02, at.z + a[2] / n * d], spin(e, 1, 360 * smooth(0.10, 0.56, e.t % L)), 1 + 0.35 * bump(e.t % L, 0.2, 0.5))
  if (e.card === 'remote' || e.card === 'exec' || e.card === null) o.p.prop.free = false
  if (e.card === 'defense' || e.card === 'monitor') o.p.prop.q.copy(faceTo(e.aim))
}
/** キューブの回り方。速さ k は、動きの途中で変えない（角度＝時刻×速さなので、変えると飛ぶ）。勢いは、足す角度 more で付ける */
const spin = (e: Env, k = 1, more = 0) => Q(18 + 8 * wave(e.T, 0.31, e.seed), e.T * 70 * k + more, 12)
function handMid(o: Poser) { const { wp } = o.s; return new Vector3().addVectors(wp[IX.leftHand], wp[IX.rightHand]).multiplyScalar(0.5) }

/** 弓。左手で支え、右手で引く。放つのは 0.42 秒 */
const shootHits = [0.42]
const shoot: Fn = (o, e) => {
  const L = 2 * BEAT, t = e.t % L
  const pull = keys(t, [[0, 0.1], [0.10, 0.15], [0.34, 1], [0.42, 1], [0.45, 0], [0.62, 0.02]], L)[0]
  const kick = bump(t, 0.41, 0.66, 0.2), up = pitchOf(e.aim)
  stance(o, 'left', 1.15, 0.15 + 0.03 * pull, 0, 0.02 - 0.05 * kick, -58, 0, 0, 8)
  o.spine(3 - 4 * pull, -20, 0)
  const a = e.aim, n = Math.hypot(...a), dir: V3 = [a[0] / n, a[1] / n, a[2] / n]
  o.shoulder('left', dir[1] * 14, 6)
  o.arm('left', { to: [dir[0] - 0.02, dir[1] * 0.97 + 0.03 * kick, dir[2] * 0.97], space: 'root', pole: [0.7, -0.7, 0.1], blade: [0.10, 1, -dir[1]], grip: 1 })
  drawHand(o, pull, dir)
  o.p.draw = pull; o.p.nock = t < 0.42 ? smooth(0.02, 0.16, t) : 0
  o.head(-up * 0.9, 0, 6)
}
/** 弓を左手に置き、つるの所へ右手を持っていく */
function drawHand(o: Poser, pull: number, dir: V3) {
  const h = o.s.wp[IX.leftHand], back = nockAt(pull, SIZE.human.remote) - 0.09
  o.prop([h.x, h.y, h.z], faceTo(dir, -10))
  o.shoulder('right', 4, -14 * pull)
  o.arm('right', { to: [h.x - dir[0] * back, h.y - dir[1] * back + 0.01, h.z - dir[2] * back], space: 'abs', pole: [0.8, 0.35, -0.5], twist: 10, grip: 0.8 })
}
/** 弓を下げて持つ */
function bowRest(o: Poser) {
  const h = o.s.wp[IX.leftHand]
  o.prop([h.x, h.y, h.z], pointing([0.55, 0.8, -0.35], [0.25, -0.1, 1])); o.p.nock = 0
}

/** 杖をかざす */
const chantHits = [0.36]
const chant: Fn = (o, e) => {
  const L = 2 * BEAT, t = e.t % L
  const k = keys(t, [[0, 0.62, 0.30, -14, 0.10], [0.14, 0.40, -0.05, -28, 0.16], [0.30, 0.92, 0.52, 14, 0.10], [0.36, 0.86, 0.72, 20, 0.12], [0.55, 0.80, 0.55, 8, 0.10]], L)
  stance(o, 'left', 1.05, k[3], 0, (k[1] - 0.3) * 0.25, k[2] * 0.5, 4, 0, 20)
  o.spine(6 + k[1] * 8, k[2] * 0.6, 0)
  const { A } = o.s
  o.shoulder('right', 14 * k[0], 8)
  o.arm('right', { to: [0.05, k[0] * 0.72, 0.30 + k[1] * 0.75], space: 'root', pole: [0.8, -0.6, -0.2], grip: 1 })
  const h = o.s.wp[IX.rightHand], lean = lerp(-14, 48, clamp(k[1]))
  o.prop([h.x, h.y + 0.02 * A, h.z], Q(lean, 6, 0))
  o.arm('left', { to: [0.36, -0.10 + 0.4 * k[1], 0.62], space: 'root', pole: [0.8, -0.7, -0.2], wrist: [35, 0, 0], twist: 40, grip: 0.1 })
  o.head(-pitchOf(e.aim) * 0.6, 0)
}

/** 守る。両手を前に張って、受け止める */
const guard: Fn = (o, e) => {
  const inn = smooth(0, 0.16, e.t), j = shake(e.T, e.seed, 13) * 0.008, up = pitchOf(e.aim)
  const press = 0.5 + 0.5 * drift(e.T, e.seed, 1.1)
  stance(o, 'left', 1.35, 0.14 + 0.16 * inn, j, -0.02 - 0.05 * press * inn, -10, 4 + 6 * inn, 0, 24)
  o.spine(10 + 9 * inn, 4, 0)
  const a = e.aim, h: V3 = [0.02, 0.02 + a[1] * 0.35, 0.80]
  if (e.card === 'exec') {
    // 双刃を交差させて受ける
    both(o, () => ({ to: [-0.10, 0.02 + j, 0.62], space: 'root', pole: [0.9, -0.7, -0.1], blade: [-0.75, 0.95, 0.35], grip: 1 }))
  } else {
    both(o, () => ({ to: [lerp(0.2, 0.06, inn), lerp(-0.4, h[1], inn) + j, lerp(0.4, h[2], inn)], space: 'root', pole: [0.9, -0.5, -0.1], wrist: [64, 0, 0], twist: 62, grip: 0.08 }))
    const m = handMid(o), d = 0.24
    o.prop([m.x, m.y - 0.02, m.z + d], faceTo([a[0], a[1] * 0.6, a[2]], 14 * drift(e.T, e.seed, 0.4)), lerp(0.7, 1.35, inn))
    if (e.card === 'remote' || e.card === null) o.p.prop.free = false
    if (e.card === 'repair') o.p.prop.q.copy(Q(0, 0, 72))
  }
  o.head(-up * 0.5 + 6, 0)
}

/** 光の押し合い。前へのめって押し続ける。e.t の揺れで、押されたり押し返したり */
const push: Fn = (o, e) => {
  const inn = smooth(0, 0.3, e.t), s = drift(e.T, e.seed, 0.55), j = shake(e.T, e.seed, 12) * 0.007
  const up = pitchOf(e.aim), a = e.aim, n = Math.hypot(...a)
  stance(o, 'left', 1.55, lerp(0.14, 0.31, inn) + 0.02 * s, j, 0.10 + 0.05 * s, -8, 10, 0, 46)
  o.spine(lerp(8, 22, inn) - up * 0.2 + 3 * s, 5, 0)
  o.shoulder('left', 6, 16); o.shoulder('right', 6, 16)
  if (e.card === 'exec') both(o, () => ({ to: [0.02, (a[1] / n) * 0.86 + j, (a[2] / n) * 0.88], space: 'root', pole: [0.9, -0.4, -0.2], blade: [-0.12, a[1] + 0.12, a[2]], grip: 1 }))
  else {
    both(o, () => ({ to: [0.0, (a[1] / n) * 0.92 + j, (a[2] / n) * 0.94], space: 'root', pole: [0.9, -0.5, -0.1], wrist: [66, 0, 0], twist: 62, grip: 0.06 }))
    const m = handMid(o), d = 0.26
    o.prop([m.x + a[0] / n * d, m.y + a[1] / n * d, m.z + a[2] / n * d], e.card === 'user' ? spin(e, 5) : faceTo(a), 1.15)
    if (e.card === 'remote' || e.card === null) o.p.prop.free = false
    if (e.card === 'repair') o.p.prop.q.copy(pointing([a[0], a[1], a[2]], [0, 1, 0]))
  }
  o.head(-up * 0.75, 0)
}

/** うしろへ大きく跳びのく。0.13 秒で踏み切り、0.56 秒で着地 */
const hopBack: Fn = (o, e) => {
  const t = e.t
  const k = keys(t, [[0, 0.15, 8, 0], [0.10, 0.34, 26, 0], [0.17, 0.02, 4, 0.10], [0.34, 0.03, 16, 0.42], [0.50, 0.05, 22, 0.14], [0.56, 0.12, 24, 0], [0.66, 0.44, 34, 0], [0.86, 0.36, 26, 0], [1.15, 0.19, 13, 0]])
  const air = bump(t, 0.13, 0.60, 0.3), land = smooth(0.52, 0.62, t)
  const f = keys(t, [[0, 0.30, 0, 0], [0.12, 0.34, 0, -6], [0.24, 0.52, 0.16, -20], [0.46, 0.50, 0.10, -14], [0.56, 0.40, 0, 0], [1.15, 0.36, 0, 0]])
  const b = keys(t, [[0, -0.30, 0, 14], [0.12, -0.30, 0, 30], [0.20, -0.20, 0.10, 52], [0.40, -0.05, 0.30, 40], [0.53, -0.42, 0.03, 34], [0.58, -0.46, 0, 30], [1.15, -0.40, 0, 20]])
  o.hips(0, -k[0] + k[2] * 0.55, -0.02 + 0.10 * air, k[1] * 0.4, -20, 0)
  o.legs({ to: [0.12, f[1] + k[2] * 0.62, f[0]], pitch: f[2], yaw: 8, plant: air < 0.05 }, { to: [0.16, b[1] + k[2] * 0.62, b[0]], pitch: b[2], yaw: 36, plant: air < 0.05 })
  o.spine(k[1] * 0.8, 6, 0)
  const wide = air * 0.4 + land * 0.2
  const blade = e.card === 'exec'
  o.arm('left', { to: [0.12 + wide, lerp(-0.45, -0.62, land) + 0.55 * air, 0.62 - 0.1 * land], space: 'root', pole: [0.8, -0.4, -0.5], blade: blade ? [0.5, 0.3 + air, 0.7] : undefined, twist: 30, grip: blade ? 1 : 0.4 })
  o.arm('right', { to: [0.45 + wide, -0.45 + 0.45 * air, -0.30 + 0.25 * air], space: 'root', pole: [0.8, -0.1, -0.7], blade: blade ? [0.8, 0.25 + air * 0.5, -0.7] : undefined, twist: 20, grip: blade ? 1 : 0.4 })
  o.head(-pitchOf(e.aim) * 0.5, 0)
}
/** 空から降りて着地。0.50 秒で床に付く */
const land: Fn = (o, e) => {
  const t = e.t, k = keys(t, [[0, 0.02, 8], [0.42, 0.04, 6], [0.50, 0.08, 14], [0.60, 0.50, 40], [0.80, 0.46, 36], [1.30, 0.19, 13]])
  const air = 1 - smooth(0.44, 0.52, t), w = wave(t, 1.3)
  o.hips(0, -k[0], 0.02, k[1] * 0.35, -16, 0)
  o.legs({ to: [0.14, 0.20 * air, 0.24], pitch: 26 * air, yaw: 12, plant: air < 0.05 }, { to: [0.16, 0.05 * air, lerp(-0.34, -0.12, air)], pitch: 30, yaw: 34, plant: air < 0.05 })
  o.spine(k[1] * 0.8, 4, 0)
  const armed = e.card === 'exec', q = smooth(0.5, 0.62, t), up = lerp(0.42 + 0.05 * w, -0.55, q)
  o.arm('left', { to: [lerp(0.72, 0.18, q), up, lerp(0.10, 0.60, q)], space: 'root', pole: [0.6, -0.5, -0.6], blade: armed ? [0.7, lerp(0.9, 0.2, q), 0.5] : undefined, twist: 20, grip: armed ? 1 : 0.3 })
  o.arm('right', { to: [lerp(0.78, 0.55, q), up + 0.1, lerp(0, -0.34, q)], space: 'root', pole: [0.6, -0.3, -0.7], blade: armed ? [0.9, lerp(0.8, 0.1, q), -0.5] : undefined, twist: 20, grip: armed ? 1 : 0.3 })
  o.head(lerp(18, -pitchOf(e.aim) * 0.6, smooth(0.62, 0.95, t)), 0)
}
/** 飛ぶ。片手を伸ばして水平に */
const fly: Fn = (o, e) => {
  const s = drift(e.T, e.seed, 0.45), b = wave(e.T, 0.8, e.seed)
  o.hips(0, 0.04 * b, 0, 66, 0, 7 * s)
  o.legFree('left', -4 + 3 * b, 10 - 4 * b, 46); o.legFree('right', 14 - 3 * b, 34 + 5 * b, 46)
  o.spine(-14, 0, -3 * s)
  const armed = e.card === 'exec'
  o.shoulder('right', 16, 6)
  o.arm('right', { to: [-0.10, 0.16, 0.98], space: 'root', pole: [0.8, -0.6, 0.1], blade: armed ? [0.1, 0.55, 1] : undefined, grip: 1 })
  o.arm('left', { to: [0.30, -0.10 + 0.03 * b, -0.90], space: 'root', pole: [0.6, 0.4, -0.4], blade: armed ? [0.45, 0.25, -1] : undefined, grip: 1 })
  o.head(-pitchOf(e.aim) * 0.3 - 6, 0)
}
/** 空中で止まって構える */
const hover: Fn = (o, e) => {
  const b = wave(e.T, 0.5, e.seed), s = drift(e.T, e.seed, 0.25)
  o.hips(0.02 * s, 0.05 * b, 0, 8, -14, 3 * s)
  o.legFree('left', 46 + 4 * b, 78 + 5 * b, 28); o.legFree('right', 8 + 3 * b, 38 + 4 * b, 34, 7)
  o.spine(6, 6, -2 * s)
  const armed = e.card === 'exec'
  o.arm('left', { to: [0.34, -0.40 + 0.04 * b, 0.46], space: 'root', pole: [0.7, -0.6, -0.4], blade: armed ? [0.2, 0.5, 0.9] : undefined, twist: 25, grip: armed ? 1 : 0.3 })
  o.arm('right', { to: [0.55, -0.42 + 0.04 * b, -0.20], space: 'root', pole: [0.7, -0.2, -0.7], blade: armed ? [0.8, 0.1, -0.7] : undefined, twist: 20, grip: armed ? 1 : 0.3 })
  o.head(-pitchOf(e.aim) * 0.6, 0)
}
/** 攻撃を受けてよろける */
const hit: Fn = (o, e) => {
  const k = keys(e.t, [[0, 0.12, 0, 0], [0.07, 0.10, -26, -0.10], [0.22, 0.26, -12, -0.16], [0.42, 0.28, 22, -0.10], [0.85, 0.18, 12, 0]])
  stance(o, 'left', 1.1, k[0], 0, k[2], -14, k[1] * 0.35, 0, 16)
  o.spine(k[1] * 0.9 + 4, 10 * bump(e.t, 0, 0.5), 0)
  const w = bump(e.t, 0, 0.42, 0.3), armed = e.card === 'exec'
  o.arm('left', { to: [0.22 + 0.45 * w, -0.45 + 0.45 * w, 0.55 - 0.1 * w], space: 'root', pole: [0.7, -0.6, -0.5], blade: armed ? [0.6, 0.7, 0.4] : undefined, twist: 20, grip: armed ? 1 : 0.2 })
  o.arm('right', { to: [0.36 + 0.4 * w, -0.52 + 0.5 * w, 0.2], space: 'root', pole: [0.7, -0.4, -0.6], blade: armed ? [0.9, 0.4, -0.3] : undefined, twist: 20, grip: armed ? 1 : 0.2 })
  o.head(-6 + k[1] * 0.4, 0)
}

// ---------------------------------------------------------------- 弾む体（neo＝もちスライム・cat＝鏡餅）。つぶれ・伸びと、すそを残した傾きで見せる

/** y＝すその高さ（m）、sq＝つぶれ・伸び、lean / side＝床に付いたまま前・左へ傾く量、tilt＝空中で体ごと前へ倒す角度、z＝前へずらす量（m） */
interface Jelly { y?: number; sq?: number; lean?: number; side?: number; tilt?: number; yaw?: number; roll?: number; z?: number }
function jelly(o: Poser, j: Jelly) {
  o.hips(0, 0, 0, j.tilt ?? 0, j.yaw ?? 0, j.roll ?? 0); o.rise(j.y ?? 0); o.p.hips.z += j.z ?? 0
  o.p.sq = j.sq ?? 1; o.p.lean[0] = j.side ?? 0; o.p.lean[1] = j.lean ?? 0
}
/** 投げ上げた物の高さ 0〜1。a で床を離れ、b で着く */
const arc = (t: number, a: number, b: number) => { const u = clamp((t - a) / (b - a)); return 4 * u * (1 - u) }
/** 鏡餅の短い足。スライムには無い */
const feet = (o: Poser, e: Env, l: V3, r: V3, lp = 0, rp = 0, plant = true) => {
  if (e.id === 'cat') o.legs({ to: l, pitch: lp, yaw: 10, plant: plant && l[1] < 0.02 }, { to: r, pitch: rp, yaw: 14, plant: plant && r[1] < 0.02 })
}
const stub = (o: Poser, side: Side, to: V3, blade?: V3) => o.arm(side, { to, space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade, grip: 1 })
/** 双刃を持ったときだけ、刃の向きを決める */
const edge = (e: Env, b: V3) => (e.card === 'exec' ? b : undefined)
/** 体のそばの点。つぶれと傾きに付いてくる */
const by = (o: Poser, [x, y, z]: V3): [number, number, number] => {
  const { hips: h, sq, lean } = o.p, t = y * (1 + (sq - 1) * 0.6)
  return [h.x + x + lean[0] * t, h.y + t, h.z + z + lean[1] * t]
}
/** 装備のいつもの場所。手には持たず、体のそばに浮かせる */
const seat = (o: Poser, e: Env) => {
  const cat = e.id === 'cat'
  const p: V3 = e.card === 'remote' ? (cat ? [0.54, 0.60, 0.26] : [0.52, 0.48, 0.20]) : e.card === 'repair' ? [cat ? -0.56 : -0.52, 0.42, 0.10] : e.card === 'defense' ? [0, 0.46, cat ? 0.72 : 0.66] : cat ? [-0.30, 1.36, 0.06] : [-0.12, 1.26, 0.06]
  return by(o, p)
}
const float = (o: Poser, e: Env, p: V3, s = 1, k = 1, more = 0) => {
  if (e.card === 'remote') { o.prop([p[0], p[1] + 0.016 * wave(e.T, 0.7, e.seed), p[2]], faceTo([e.aim[0] * 0.5, e.aim[1] * 0.5, 1], -14 + 5 * drift(e.T, e.seed, 0.4)), s); o.p.nock = 0 }
  else if (e.card === 'user') o.prop([p[0], p[1] + 0.02 * wave(e.T, 0.7, e.seed), p[2]], spin(e, k, more), s)
  else if (e.card === 'defense' || e.card === 'monitor') o.prop(p, faceTo(e.aim), s)
  else if (e.card === 'repair') o.prop(p, Q(10, 0, 0), s)
}
const mixed = (a: V3, b: V3, w: number): V3 => [lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w)]
/** 狙う向きへ d だけ離れた、体の前の点 */
const ahead = (o: Poser, e: Env, d: number, y = 0.60): V3 => { const a = e.aim, n = Math.hypot(...a), h = o.p.hips; return [h.x + (a[0] / n) * d, Math.max(0, h.y) + y + (a[1] / n) * d, h.z + (a[2] / n) * d] }
/** 着地のあとの、ぷるぷる。0.07 秒でいちばんつぶれ、はね返って収まる */
const ring = (t: number, k = 0.55) => (t > 0 ? 1 - k * Math.exp(-t / 0.15) * Math.sin(TAU * 3.6 * t) : 1)

const softReady: Fn = (o, e) => {
  const cat = e.id === 'cat', b = wave(e.T, cat ? 1.2 : 1.0, e.seed), s = drift(e.T, e.seed, 0.25)
  jelly(o, { sq: 1 + 0.05 * b, lean: 0.08 + 0.03 * s, side: 0.04 * s, yaw: cat ? -20 : 8 })
  feet(o, e, [0.20, 0, 0.38], [0.20, 0, -0.40])
  stub(o, 'left', [0.62, -0.05 + 0.12 * b, 0.62], edge(e, [0.1, 0.9, 0.6])); stub(o, 'right', [0.70, -0.10 - 0.12 * b, 0.45], edge(e, [0.6, 0.4, -0.7]))
  o.head(-pitchOf(e.aim) * 0.35, cat ? 8 : 0, 4 * s)
  float(o, e, seat(o, e))
}
/** もちスライムは、つぶれては跳ねて進む。1 回 1.3 m */
const neoRun: Fn = (o, e) => {
  const S = 1.3, C = 0.28, p = ((running(e, S, 2.2) % 1) + 1) % 1, go = e.speed > 0.4 ? S : 0
  const k = keys(p, [[0, 1.14, -0.20, -6], [0.10, 0.60, 0.04, 0], [0.20, 0.90, 0.30, 0], [C, 1.32, 0.20, 10], [0.50, 1.06, 0.04, 12], [0.82, 1.10, -0.10, -4]], 1), y = arc(p, C, 1)
  // 床に付いている間は、その場に残る（すべらない）
  jelly(o, { sq: k[0], lean: k[1], tilt: k[2], y: 0.36 * y, z: go * C * (p < C ? 0.5 - p / C : (p - C) / (1 - C) - 0.5) })
  both(o, () => ({ to: [0.82, -0.40 + 0.95 * y, 0.10 - 0.35 * y], space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade: edge(e, [0.5, 0.4, -0.8]), grip: 1 }))
  o.head(-6, 0)
  const at = seat(o, e); float(o, e, [at[0], (at[1] - o.p.hips.y) + 0.36 * arc(p, C + 0.06, 1.06) + 0.04, at[2] * 0.4 - 0.10], 1, 3)
}
/** 鏡餅は、短い足でとことこ。2 歩で 1.1 m */
const catRun: Fn = (o, e) => {
  const p = ((running(e, 1.1, 2.4) % 1) + 1) % 1, c = Math.cos(TAU * p), s = Math.sin(TAU * p), up = Math.abs(s)
  jelly(o, { y: 0.075 * up, sq: 0.90 + 0.20 * up, lean: 0.20, side: 0.10 * s, roll: 8 * s, yaw: 10 * c, tilt: 5 })
  o.legs({ to: [0, 0.75 * Math.max(0, -s), 1.05 * c], pitch: 26 * (1 - c), yaw: 6, plant: false }, { to: [0, 0.75 * Math.max(0, s), -1.05 * c], pitch: 26 * (1 + c), yaw: 6, plant: false })
  stub(o, 'left', [0.80, 0.15 + 0.55 * s, -0.15], edge(e, [0.5, 0.4, -0.8])); stub(o, 'right', [0.80, 0.15 - 0.55 * s, -0.15], edge(e, [0.5, 0.4, -0.8]))
  o.head(-6, 0, -4 * s)
  if (e.card === 'remote') { o.prop([0.56, 0.62 + 0.05 * up, 0.02], pointing([0.12, 0.9, -0.55], [0.1, 0.5, 0.9]), 1); o.p.nock = 0 } else float(o, e, seat(o, e), 1, 3)
}
/** 光の玉を、体ごと投げる。0.27 で放つ */
const softCast: Fn = (o, e) => {
  const L = 2 * BEAT, t = e.t % L, a = e.aim, n = Math.hypot(...a), cat = e.id === 'cat'
  const k = keys(t, [[0, 1.0, 0.03, 0], [0.13, 0.62, -0.30, -0.10], [0.21, 1.34, 0.16, 0.04], [0.28, 1.14, 0.46, 0.13], [0.38, 0.76, 0.34, 0.12], [0.52, 1.12, 0.08, 0.05], [0.66, 0.95, 0.02, 0.01]], L)
  const f = keys(t, [[0, 0.06], [0.13, 0], [0.25, 1], [0.42, 0.95], [0.68, 0.12]], L)[0], y = 0.13 * arc(t, 0.17, 0.36)
  jelly(o, { sq: k[0], lean: k[1], z: k[2], y })
  feet(o, e, [0.20, 2 * y, 0.35], [0.25, 2 * y, -0.45], 0, 20 * f, y < 0.01)
  both(o, () => ({ to: [lerp(0.72, 0.42, f), lerp(0.60, (a[1] / n) * 0.8, f), lerp(-0.35, 0.88, f)], space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade: edge(e, [0, lerp(1, 0.3, f), lerp(-0.4, 1, f)]), grip: 1 }))
  o.head(-pitchOf(a) * 0.5, 0)
  // 溜めるときは頭のうしろへ振りかぶり、体の前へ押し出す
  const w = bump(t, 0.02, 0.24, 0.45), r = seat(o, e)
  float(o, e, mixed([r[0] + 0.14 * w, r[1] + 0.20 * w, r[2] - 0.26 * w], ahead(o, e, cat ? 0.92 : 0.84), f), 1 + 0.4 * bump(t, 0.18, 0.5), 1, 360 * smooth(0.10, 0.56, t))
}
/** 弓を引いて放つ。体を反らして溜め、放つと弾む。0.42 で放つ */
const catShoot: Fn = (o, e) => {
  const L = 2 * BEAT, t = e.t % L, a = e.aim, n = Math.hypot(...a), d: V3 = [a[0] / n, a[1] / n, a[2] / n]
  const pull = keys(t, [[0, 0.08], [0.10, 0.12], [0.34, 1], [0.42, 1], [0.45, 0], [0.62, 0.02]], L)[0]
  const k = keys(t, [[0, 1.0, 0.04, 0, -26], [0.10, 1.06, 0.08, 0.01, -28], [0.34, 0.75, -0.30, -0.06, -40], [0.42, 0.72, -0.33, -0.06, -40], [0.49, 1.34, 0.16, 0.05, -18], [0.60, 0.80, 0.16, 0.04, -24], [0.72, 1.08, 0.04, 0.01, -26]], L), y = 0.14 * arc(t, 0.43, 0.60)
  jelly(o, { sq: k[0], lean: k[1], z: k[2], yaw: k[3], y })
  feet(o, e, [0.30, 2 * y, 0.50], [0.40, 2 * y, -0.60], 0, 0, y < 0.01)
  const kick = bump(t, 0.42, 0.62, 0.3), g = 0.90 + 0.10 * kick
  o.prop([0.20 + d[0] * g, 0.62 + d[1] * g + 0.05 * kick, d[2] * g], faceTo(d, -22 + 10 * kick), 1)
  o.p.draw = pull * 0.66; o.p.nock = t < 0.42 ? smooth(0.02, 0.16, t) : 0
  stub(o, 'left', [0.45 + d[0], 0.15 + d[1] * 0.6 + 0.3 * kick, 0.86]); stub(o, 'right', [0.72, 0.05 + 0.35 * pull + 0.6 * kick, lerp(0.60, -0.55, pull)])
  o.head(-pitchOf(a) * 0.6, 10, 6 * pull)
}
const softGuard: Fn = (o, e) => {
  const inn = smooth(0, 0.16, e.t), j = shake(e.T, e.seed, 13), cat = e.id === 'cat'
  jelly(o, { sq: lerp(1, 0.80, inn) + 0.018 * j, lean: 0.14 * inn + 0.01 * j, z: -0.05 * inn + 0.006 * j })
  feet(o, e, [0.45, 0, 0.45], [0.45, 0, -0.60])
  both(o, () => ({ to: [lerp(0.7, 0.45, inn), lerp(-0.1, 0.30, inn) + 0.03 * j, lerp(0.5, 0.86, inn)], space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade: edge(e, [-0.7, 1, 0.3]), grip: 1 }))
  o.head(-pitchOf(e.aim) * 0.35, 0)
  const at = ahead(o, e, cat ? 0.80 : 0.72, cat ? 0.72 : 0.62), s = lerp(0.7, 1.35, inn)
  if (e.card === 'remote') { o.prop(at, faceTo(e.aim, 80), 1.1); o.p.nock = 0 }
  else if (e.card === 'user') o.prop(at, spin(e, 5), s)
  else if (e.card === 'defense' || e.card === 'monitor') o.prop(at, faceTo([e.aim[0], e.aim[1] * 0.6, e.aim[2]], 14 * drift(e.T, e.seed, 0.4)), s)
  else if (e.card === 'repair') o.prop(at, Q(0, 0, 72), 1.1)
}
/** 光の押し合い。前へつんのめって押し続ける */
const softPush: Fn = (o, e) => {
  const inn = smooth(0, 0.3, e.t), s = drift(e.T, e.seed, 0.55), j = shake(e.T, e.seed, 12), cat = e.id === 'cat', a = e.aim, n = Math.hypot(...a), d: V3 = [a[0] / n, a[1] / n, a[2] / n]
  jelly(o, { sq: lerp(1, 0.88, inn) + 0.05 * s + 0.016 * j, lean: lerp(0.06, 0.42, inn) + 0.10 * s + 0.012 * j, z: 0.05 * s + 0.006 * j, yaw: cat && e.card === 'remote' ? -26 * inn : 0 })
  feet(o, e, [0.35, 0, 0.45], [0.40, 0, -1.05], 0, 34)
  both(o, () => ({ to: [0.46, d[1] * 0.8 + 0.03 * j, 0.90], space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade: edge(e, [0, a[1] + 0.1, a[2]]), grip: 1 }))
  o.head(-pitchOf(a) * 0.5, 0)
  if (e.card === 'remote') { const g = 0.98 + 0.04 * s; o.prop([(cat ? 0.20 : 0.10) + d[0] * g, 0.62 + d[1] * g, d[2] * g + o.p.hips.z], faceTo(d, -20), 1.05); o.p.draw = 0.62; o.p.nock = 1 }
  else float(o, e, ahead(o, e, (cat ? 1.02 : 0.94) + 0.05 * s), 1.25, 8)
}
/** うしろへ跳びのく。0.13 で踏み切り、0.56 で着地 */
const softHop: Fn = (o, e) => {
  const t = e.t, y = arc(t, 0.13, 0.56), w = bump(t, 0.10, 0.60)
  const k = keys(t, [[0, 1, 0.06, 0], [0.09, 0.56, 0.12, 0], [0.16, 1.38, -0.18, 0], [0.33, 1.06, 0, -22], [0.48, 1.12, -0.06, -8], [0.56, 1.12, -0.12, 0], [0.62, 0.48, -0.20, 0], [0.74, 1.22, 0.02, 0], [0.86, 0.88, 0.08, 0], [0.98, 1.05, 0.06, 0], [1.15, 1, 0.07, 0]])
  jelly(o, { sq: k[0], lean: k[1], tilt: k[2], y: 0.46 * y, roll: 7 * y * Math.sin(t * 9) })
  feet(o, e, [0.25, 0.25 * w, 0.95 * w + 0.15 * (1 - w)], [0.25, 0.10 * w, 0.75 * w - 0.35 * (1 - w)], -24 * w, -16 * w, w < 0.05)
  both(o, () => ({ to: [0.78, -0.15 + 0.85 * w, 0.40 - 0.10 * w], space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade: edge(e, [0.7, 0.7, 0.3]), grip: 1 }))
  o.head(-6, 0)
  // 装備は、少しおくれて付いてくる
  const at = seat(o, e); float(o, e, [at[0], at[1] - 0.46 * y + 0.46 * arc(t, 0.19, 0.66), at[2] - 0.08 * w], 1, 1, 360 * smooth(0.08, 0.66, t))
}
/** 空から降りて着地。0.50 で床に付き、ぺたんとつぶれて、もう 1 回小さく跳ねる */
const softLand: Fn = (o, e) => {
  const t = e.t, w = 1 - smooth(0.45, 0.52, t), y = arc(t, 0.67, 0.90)
  const k = keys(t, [[0, 1.14, 0], [0.40, 1.26, 0], [0.50, 1.28, 0], [0.565, 0.42, 0.06], [0.67, 1.32, 0.02], [0.79, 1.04, 0], [0.90, 1.10, 0.02], [0.955, 0.74, 0.08], [1.06, 1.09, 0.06], [1.17, 0.97, 0.07], [1.3, 1, 0.07]])
  jelly(o, { sq: k[0], lean: k[1], y: 0.17 * y, roll: 7 * w * wave(t, 1.7) })
  const lift = 0.35 * w + 0.5 * y
  feet(o, e, [0.35 * w + 0.2, lift, 0.35 * w + 0.2], [0.35 * w + 0.2, lift * 0.8, -0.2 * w - 0.2], 24 * w, 24 * w, lift < 0.02)
  both(o, (s) => ({ to: [0.66, lerp(-0.20, 0.72 + 0.12 * wave(t, 5, s === 'left' ? 0 : 0.5), w) + 0.6 * y, 0.25], space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade: edge(e, [0.7, 0.7, 0.2]), grip: 1 }))
  o.head(lerp(-pitchOf(e.aim) * 0.35, 10, w), 0)
  const at = seat(o, e); float(o, e, [at[0], at[1] + 0.22 * w - 0.10 * bump(t, 0.52, 0.72), at[2]], 1, 1, 360 * smooth(0, 0.7, t))
}
const softFly: Fn = (o, e) => {
  const s = drift(e.T, e.seed, 0.45), b = wave(e.T, 1.1, e.seed), cat = e.id === 'cat'
  jelly(o, { y: 0.03 * b, tilt: cat ? 46 : 52, roll: 12 * s, sq: 1.06 + 0.03 * b })
  if (cat) { o.legFree('left', -34 + 10 * b, 30, 30); o.legFree('right', -34 - 10 * b, 30, 30) }
  stub(o, 'right', [0.45, 0.35, 0.82], edge(e, [0, 0.5, 1])); stub(o, 'left', [0.80, 0.10 + 0.1 * b, -0.50], edge(e, [0.4, 0.2, -1]))
  o.head(-10, 0)
  if (e.card === 'remote') { o.prop([0.60, 0.44, 0.24], pointing([0.2, 0.5, -0.85], [0.2, 0.75, 0.6]), 1); o.p.nock = 0 } else float(o, e, [-0.10, 0.70, 0.86], 1, 5)
}
/** 受けて、うしろへぐにゃりと反る */
const softHit: Fn = (o, e) => {
  const t = e.t, w = bump(t, 0, 0.5, 0.3), y = 0.10 * arc(t, 0.08, 0.32)
  const k = keys(t, [[0, 1, 0.06, 0], [0.07, 0.70, -0.52, -0.10], [0.20, 1.20, -0.34, -0.18], [0.36, 0.74, 0.18, -0.12], [0.52, 1.12, 0.10, -0.05], [0.68, 0.95, 0.06, -0.01], [0.85, 1, 0.07, 0]])
  jelly(o, { sq: k[0], lean: k[1], z: k[2], y, side: 0.12 * w, yaw: 14 * w })
  feet(o, e, [0.3, 0.5 * w, 0.6 * w + 0.2], [0.3, 0.2 * w, -0.2], -18 * w, 0, w < 0.05)
  both(o, () => ({ to: [0.75, -0.1 + 0.85 * w, 0.40], space: 'root', pole: [0.5, -0.7, -0.4], twist: 10, blade: edge(e, [0.7, 0.7, 0.2]), grip: 1 }))
  o.head(-12 * w, 8 * w)
  const at = seat(o, e); float(o, e, [at[0], at[1] + 0.12 * w, at[2] - 0.10 * w], 1, 1, 360 * smooth(0, 0.6, t))
}
/** その場で跳ねて喜ぶ */
const softCheer: Fn = (o, e) => {
  const n = e.t * 1.6, p = n % 1, i = Math.floor(n) % 2 ? 1 : -1, C = 0.30, y = arc(p, C, 1)
  const k = keys(p, [[0, 1.12], [0.10, 0.56], [0.21, 0.95], [C, 1.34], [0.58, 1.04], [0.85, 1.08]], 1)
  jelly(o, { sq: k[0], y: 0.42 * y, yaw: 22 * i * y, roll: 9 * i * y, lean: 0.04 })
  feet(o, e, [0.35 * y, 0.5 * y, 0], [0.35 * y, 0.5 * y, 0], 25 * y, 25 * y, y < 0.02)
  both(o, (s) => ({ to: [0.55, lerp(0.05, 0.84, smooth(0.08, 0.5, y)) + 0.08 * wave(e.t, 6.4, s === 'left' ? 0 : 0.5), 0.15], space: 'root', pole: [0.6, -0.6, -0.3], twist: 0, blade: edge(e, [0.5, 1, 0]), grip: 1 }))
  o.head(-10, 0, -6 * i * y)
  const at = seat(o, e); float(o, e, [at[0], at[1] - 0.42 * y + 0.42 * arc((p + 0.90) % 1, C, 1) + 0.06, at[2]], 1, 3)
}
/**
 * 弾む体に、人の動き（VRMA）をさせる。もらうのは体の運び（跳ぶ高さ・向き・しゃがみ・上体の傾き・腕の向き）だけで、つぶれ・伸びはこちらで足す。
 * up＝すその高さ（m）、v＝上下の速さ（m/s）、down＝着地してからの秒、flip＝宙返り
 */
export function softTake(o: Poser, e: Env, raw: Pose, up: number, v: number, down: number, flip: boolean) {
  const { s } = o, q0 = raw.q[0], f = new Vector3(0, 0, 1).applyQuaternion(q0), yaw = Math.atan2(f.x, f.z), air = smooth(0.01, 0.12, up), w = flip ? smooth(0, 0.14, up) : 0
  s.fk(raw, IX.leftThumbMetacarpal)
  const top = s.wp[IX.head], tall = Math.max(0.35 * (s.rest[IX.head].y - s.H), top.y - s.wp[0].y), sway = (d: number) => clamp((d / tall) * 0.75, -0.55, 0.55) * (1 - w)
  const lean = sway(top.z - s.wp[0].z), side = sway(top.x - s.wp[0].x), sink = clamp(-raw.hips.y / s.H / 0.45)
  const arms = (['left', 'right'] as const).map((k): V3 => { const d = new Vector3().subVectors(s.wp[IX[k + 'Hand']], s.wp[IX[k + 'UpperArm']]).divideScalar(s.A); return [Math.max(0.25, d.x * (k === 'left' ? 1 : -1)), d.y, d.z] })
  jelly(o, { y: up, yaw: yaw / DEG, lean, side, sq: lerp(1 - 0.36 * sink, 1.02 + clamp(Math.abs(v) * 0.075, 0, 0.30) * (1 - w), air) * ring(down) })
  if (w > 0) { // 体のまん中を軸に回す
    const c = new Vector3(0, s.H * 0.9, 0), q = o.p.q[0].slerp(q0, w)
    o.p.hips.add(c).sub(c.applyQuaternion(q)); o.p.gaze = 1 - w
  }
  if (e.id === 'cat' && air > 0) for (const k of ['left', 'right'] as const) o.legFree(k, 46 * air, 62 * air, 24 * air, 8)
  stub(o, 'left', arms[0], edge(e, [0.5, 0.7, 0.5])); stub(o, 'right', arms[1], edge(e, [0.7, 0.5, -0.4]))
  if (w < 0.5) o.head(-pitchOf(e.aim) * 0.3, yaw / DEG)
  s.fk(o.p, 1)
  const r = seat(o, e), h = o.p.hips, at = new Vector3(r[0] - h.x, r[1] - h.y, r[2] - h.z)
  if (w > 0) { const c = s.H * 1.9; at.y -= c; at.applyQuaternion(o.p.q[0]); at.y += c + up - h.y } else at.applyAxisAngle(new Vector3(0, 1, 0), yaw)
  float(o, e, [h.x * (1 - w) + at.x, h.y + at.y, h.z * (1 - w) + at.z], 1, 3)
}

// ---------------------------------------------------------------- 文鳥（両足で跳ねる。翼は 72 度おろすと体にぴたりと閉じる）

const FOLD = 72
interface Wing { open?: number; fwd?: number; tip?: number }
/** open 0＝閉じる 72＝水平 100＝上げる。fwd＝前へ振る */
function wing(o: Poser, side: Side, { open = 0, fwd = 0, tip = 0 }: Wing) {
  const k = side === 'left' ? 1 : -1, q = o.p.q
  q[IX[side + 'UpperArm']].copy(Q(0, -fwd * k, (open - FOLD) * k))
  q[IX[side + 'LowerArm']].copy(Q(0, -fwd * 0.2 * k, tip * 0.5 * k)); q[IX[side + 'Hand']].copy(Q(0, 0, tip * 0.5 * k))
}
/** y＝腰の上下（m）。tuck＝足をたたむ（空中） */
function bird(o: Poser, y: number, pitch: number, yaw: number, roll: number, tuck: number, l: V3 = [0, 0, 0], r: V3 = [0, 0, 0], plant = true) {
  o.hips(0, 0, 0, pitch, yaw, roll); o.rise(y)
  o.legs({ to: l, plant: plant && tuck < 0.05, yaw: 6 }, { to: r, plant: plant && tuck < 0.05, yaw: 6 })
  if (tuck > 0) for (const s of ['left', 'right']) {
    o.p.q[IX[s + 'UpperLeg']].slerp(Q(-0.9 / DEG, 0, 0), tuck); o.p.q[IX[s + 'LowerLeg']].slerp(Q(2.2 / DEG, 0, 0), tuck); o.p.q[IX[s + 'Foot']].slerp(Q(-0.4 / DEG, 0, 0), tuck)
  }
  o.s.fk(o.p, IX.leftThumbMetacarpal)
}
/** 杖を右の翼の前に立てる。lift で持ち上げ、lean で前へ倒す */
function staff(o: Poser, e: Env, lift: number, lean: number, x = -0.40, z = 0.24, tilt = 0) {
  if (!e.card) return
  if (e.card === 'repair') o.prop([x, 0.50 + lift, z], Q(lean, 0, tilt))
  else if (e.card === 'user') o.prop([x * 0.9, 0.85 + lift, z + 0.12], spin(e))
  else if (e.card === 'defense' || e.card === 'monitor') o.prop([x * 0.55, 0.72 + lift, z + 0.42], faceTo(e.aim))
  else if (e.card === 'remote') { o.prop([x * 0.9, 0.62 + lift, z + 0.22], pointing([-0.2, 1, 0], [0.1, 0, 1])); o.p.nock = 0 }
}
const birdReady: Fn = (o, e) => {
  const b = wave(e.T, 0.6, e.seed), s = drift(e.T, e.seed, 0.3)
  // 首をかしげる動きは鳥らしく、止まっては素早く動く
  const n = e.T * 0.9 + e.seed * 9, i = Math.floor(n), f = smooth(0, 0.16, n - i), tilt = lerp(hash(i) - 0.5, hash(i + 1) - 0.5, f)
  bird(o, -0.012 + 0.006 * b, 3, 0, 2 * s, 0, [0.05, 0, 0.10], [0.05, 0, -0.06])
  wing(o, 'left', { open: 2 + 1.5 * b }); wing(o, 'right', { open: 13 + b, fwd: 16 })
  o.head(-pitchOf(e.aim) * 0.35 + 4 * tilt, 26 * tilt, 24 * tilt)
  staff(o, e, 0.01 * b, 6, undefined, undefined, 3 * s)
}
/** 両足で跳ねて走る。1 回で 0.95 m。翼を半分開いて打つ */
const birdRun: Fn = (o, e) => {
  const p = ((running(e, 0.95, 2.9) % 1) + 1) % 1, air = Math.max(0, Math.sin(PI * clamp((p - 0.12) / 0.80))), sq = 1 - smooth(0, 0.12, p) + smooth(0.92, 1, p)
  bird(o, 0.20 * air - 0.05 * sq, 22 - 8 * air, 0, 4 * wave(e.T, 1.4, e.seed), clamp(air * 1.4), [0, 0, 0.1], [0, 0, 0.1], true)
  const flap = 34 + 38 * Math.sin(PI * clamp((p - 0.05) / 0.6)) * 1 - 20 * smooth(0.6, 1, p)
  wing(o, 'left', { open: flap, fwd: -8, tip: 10 * air }); wing(o, 'right', { open: flap * 0.55, fwd: 10 })
  o.head(-6, 0)
  staff(o, e, 0.24 + 0.20 * air, 58, -0.36, 0.30)
}
/** 羽ばたいて飛ぶ */
const birdFly: Fn = (o, e) => {
  const f = e.T * 5.6 + e.seed, beat = Math.sin(TAU * f), s = drift(e.T, e.seed, 0.5)
  bird(o, 0.035 * Math.cos(TAU * f), 24 + 2 * s, 0, 8 * s, 1)
  const open = FOLD - 6 + 46 * beat, tip = -14 * Math.cos(TAU * f)
  wing(o, 'left', { open, fwd: 6, tip }); wing(o, 'right', { open, fwd: 6, tip })
  o.head(-pitchOf(e.aim) * 0.35 - 4, 0)
  // 杖は足でつかんで運ぶ
  const p = o.s.wp[0]
  if (e.card === 'repair') o.prop([0, p.y - 0.12, p.z + 0.20], Q(82, 0, 4 * s))
  else staff(o, e, 0, 0)
}
const birdLand: Fn = (o, e) => {
  const t = e.t, air = 1 - smooth(0.42, 0.52, t), k = keys(t, [[0, 0, -8], [0.42, 0, -14], [0.50, 0, -4], [0.58, -0.10, 18], [0.78, 0.0, 2], [1.0, 0, 3]])
  bird(o, k[0], k[1], 0, 0, air * 0.55, [0.1, 0, 0.25], [0.1, 0, 0.2])
  const beat = Math.sin(TAU * t * 6.4), fold = smooth(0.62, 0.98, t)
  const open = lerp(FOLD + 8 + 44 * beat * (1 - smooth(0.45, 0.62, t)), 2, fold)
  wing(o, 'left', { open, fwd: 14 * (1 - fold) }); wing(o, 'right', { open: lerp(open, 13, fold), fwd: 14 })
  o.head(lerp(14, -pitchOf(e.aim) * 0.35, smooth(0.55, 0.9, t)), 0)
  staff(o, e, 0.30 * (1 - smooth(0.40, 0.55, t)), lerp(30, 6, fold), -0.46, 0.30)
}
/** 右の翼で杖をかかげ、葉の光を飛ばす */
const birdChant: Fn = (o, e) => {
  const L = 2 * BEAT, t = e.t % L
  const k = keys(t, [[0, 0.10, 0, 2, 20], [0.15, 0.02, -26, -12, 10], [0.30, 0.36, 18, 12, 62], [0.36, 0.34, 34, 16, 66], [0.55, 0.20, 18, 6, 40]], L), hop = 0.09 * bump(t, 0.17, 0.44, 0.45)
  bird(o, hop - 0.05 * bump(t, 0, 0.2), k[2], 0, 0, clamp(hop * 9), [0.05, 0, 0.12], [0.05, 0, 0])
  wing(o, 'right', { open: k[3], fwd: 34 }); wing(o, 'left', { open: 8 + k[3] * 0.75, fwd: -6 })
  o.head(-pitchOf(e.aim) * 0.45, 0)
  staff(o, e, k[0] + hop, k[1], -0.42, 0.26 + 0.12 * smooth(-10, 34, k[1]))
}
const birdHop: Fn = (o, e) => {
  const t = e.t, k = keys(t, [[0, 0, 4], [0.10, -0.08, 22], [0.32, 0.55, -26], [0.56, 0.03, -10], [0.66, -0.08, 16], [0.90, 0, 3]]), w = bump(t, 0.10, 0.62), beat = Math.sin(TAU * t * 6)
  bird(o, k[0], k[1], 0, 0, clamp(w * 1.5), [0.1, 0, 0.3], [0.1, 0, 0.2])
  const open = (FOLD + 10 + 40 * beat) * w
  wing(o, 'left', { open: Math.max(2, open), fwd: 20 * w }); wing(o, 'right', { open: Math.max(13, open), fwd: 20 })
  o.head(-6, 0)
  staff(o, e, 0.06 + k[0] * 0.9, 12 * (1 - w) - 10 * w, -0.46, 0.34)
}
const birdGuard: Fn = (o, e) => {
  const inn = smooth(0, 0.16, e.t), j = shake(e.T, e.seed, 13) * 0.005, a = e.aim
  bird(o, -0.07 * inn, 10 * inn, 0, 0, 0, [0.25, 0, 0.35], [0.25, 0, -0.2]); o.p.hips.z += j
  wing(o, 'left', { open: 2 + 34 * inn, fwd: 46 * inn }); wing(o, 'right', { open: 13 + 24 * inn, fwd: 16 + 32 * inn })
  o.head(-pitchOf(a) * 0.3 + 6 * inn, 0)
  if (e.card === 'defense') o.prop([0, 0.66, 0.80], faceTo([a[0], a[1] * 0.6, a[2]], 14 * drift(e.T, e.seed, 0.4)), lerp(0.7, 1.35, inn))
  else staff(o, e, 0.18 * inn, 0, lerp(-0.40, -0.12, inn), lerp(0.24, 0.72, inn), 16 * inn)
}
const birdPush: Fn = (o, e) => {
  const inn = smooth(0, 0.3, e.t), s = drift(e.T, e.seed, 0.55), j = shake(e.T, e.seed, 12) * 0.006, beat = Math.sin(TAU * (e.T * 4.6))
  bird(o, -0.04 * inn, lerp(4, 26, inn) + 4 * s, 0, 0, 0, [0.25, 0, 0.5], [0.25, 0, -0.3]); o.p.hips.z += 0.04 * s + j
  wing(o, 'left', { open: 46 * inn + 20 * beat * inn, fwd: -16 * inn }); wing(o, 'right', { open: 13 + 24 * inn, fwd: 40 * inn })
  o.head(-pitchOf(e.aim) * 0.5, 0)
  const a = e.aim
  if (e.card === 'repair') o.prop([-0.30, 0.74, 0.62], pointing([a[0], a[1] + 0.1, a[2]], [0, 1, -0.4]), 1.1)
  else staff(o, e, 0.05, 40, -0.3, 0.4)
}
const birdHit: Fn = (o, e) => {
  const k = keys(e.t, [[0, 0, 4], [0.08, 0.12, -30], [0.30, 0.02, -12], [0.45, -0.06, 14], [0.8, 0, 3]]), w = bump(e.t, 0, 0.5, 0.3)
  bird(o, k[0], k[1], 0, 10 * w, w * 0.6, [0.1, 0, 0.2], [0.1, 0, 0.1]); o.p.hips.z -= 0.08 * w
  wing(o, 'left', { open: 2 + 80 * w }); wing(o, 'right', { open: 13 + 66 * w, fwd: 16 })
  o.head(-14 * w, 16 * w)
  staff(o, e, 0.08 * w, 6 - 24 * w)
}
const birdCheer: Fn = (o, e) => {
  const p = (e.t * 2.4) % 1, air = Math.max(0, Math.sin(PI * clamp((p - 0.15) / 0.8))), beat = Math.sin(TAU * e.t * 4.8)
  bird(o, 0.26 * air - 0.05 * (1 - smooth(0, 0.15, p)), -6, 0, 6 * wave(e.t, 1.2), clamp(air * 1.4))
  wing(o, 'left', { open: FOLD + 14 + 34 * beat }); wing(o, 'right', { open: 50 + 26 * beat, fwd: 12 })
  o.head(-14, 0, 8 * wave(e.t, 1.2))
  staff(o, e, 0.20 + 0.2 * air, -6, -0.50, 0.26)
}
/**
 * 文鳥に、人の動き（VRMA）をさせる。もらうのは体の運び（跳ぶ高さ・向き・しゃがみ）と腕の上がりぐあいだけで、翼・足・杖は鳥の形で作る。
 * up＝床からの高さ（m）、flip＝宙返りなので体の向きを丸ごと使う
 */
export function birdTake(o: Poser, e: Env, raw: Pose, up: number, flip: boolean) {
  const { s } = o, q0 = raw.q[0], f = new Vector3(0, 0, 1).applyQuaternion(q0), yaw = Math.atan2(f.x, f.z), air = smooth(0.02, 0.16, up)
  s.fk(raw, IX.leftThumbMetacarpal)
  const arm = (side: Side) => {
    const d = new Vector3().subVectors(s.wp[IX[side + 'Hand']], s.wp[IX[side + 'UpperArm']]).applyAxisAngle(new Vector3(0, 1, 0), -yaw).normalize()
    return { open: clamp(FOLD + (Math.asin(clamp(d.y, -1, 1)) / DEG) * 0.98, 0, 122), fwd: clamp(Math.atan2(d.z, Math.max(0.15, Math.abs(d.x))) / DEG, -60, 80) * 0.55 }
  }
  const l = arm('left'), r = arm('right'), sink = clamp(-raw.hips.y / s.H / 0.45), beat = Math.sin(TAU * e.t * 5.6) * air
  const pitch = clamp((Math.asin(clamp(-f.y, -1, 1)) / DEG) * 0.4, -26, 26) + 12 * sink * (1 - air) - 8 * air
  bird(o, -0.09 * sink * (1 - air), pitch, yaw / DEG, 0, flip ? 1 : air, [0.08, 0, 0.12], [0.08, 0, 0])
  wing(o, 'left', { open: clamp(l.open + 24 * air + 30 * beat, 2, 124), fwd: l.fwd }); wing(o, 'right', { open: clamp(r.open + 24 * air + 30 * beat, 13, 124), fwd: Math.max(14, r.fwd) })
  if (flip) { o.p.q[0].copy(q0); o.p.gaze = 0.2 } else o.head(-pitchOf(e.aim) * 0.35 * (1 - sink) + 8 * sink, yaw / DEG)
  // 杖は、体の右わきに付いて回る
  s.fk(o.p, IX.leftThumbMetacarpal)
  const body = flip ? q0 : Q(0, yaw / DEG, 0), at = new Vector3(-0.44, 0.10 + 0.16 * air, 0.20).applyQuaternion(body).add(s.wp[0])
  if (e.card === 'repair') o.prop(at, body.clone().multiply(Q(8 + 14 * air + 10 * sink, 0, 0)))
  else if (e.card === 'remote') { o.prop(at, body.clone().multiply(pointing([-0.2, 1, 0], [0.1, 0, 1]))); o.p.nock = 0 }
  else if (e.card === 'user') o.prop(at.setY(at.y + 0.30), spin(e, 3))
  else if (e.card === 'defense' || e.card === 'monitor') o.prop(new Vector3(0, 0.34, 0.62).applyQuaternion(body).add(s.wp[0]), body.clone())
}
const cheerLoop: Fn = (o, e) => {
  const p = (e.t * 1.6) % 1, air = Math.max(0, Math.sin(PI * clamp((p - 0.22) / 0.62))), sq = bump(p, -0.12, 0.26, 0.45) + bump(p, 0.82, 1.1, 0.4)
  o.hips(0, 0.22 * air - 0.16 * sq, 0, 0, 0, 0)
  o.legs({ to: [0.10, 0.40 * air, 0.05 - 0.2 * air], pitch: 40 * air, yaw: 12, plant: air < 0.02 }, { to: [0.12, 0.26 * air, -0.04], pitch: 40 * air, yaw: 16, plant: air < 0.02 })
  o.spine(-4 + 12 * sq, 0, 0)
  const armed = e.card === 'exec'
  both(o, () => ({ to: [0.34, 0.76 + 0.12 * air - 0.2 * sq, 0.16], space: 'root', pole: [0.8, -0.2, 0.1], blade: armed ? [0.25, 1, 0.1] : undefined, grip: 1 }))
  o.head(-14, 0)
}

export const MOVES: Record<string, Move> = {
  stand: { len: 6, loop: true, note: '立つ（休み）', human: stand, neo: softReady, cat: softReady, bird: birdReady },
  ready: { len: 6, loop: true, note: '構えて待つ', human: (o, e) => (e.card === 'exec' ? bladeReady : looseReady)(o, e), neo: softReady, cat: softReady, bird: birdReady },
  run: { len: 1, loop: true, note: '走る（path の速さに足が合う。文鳥ともちスライムは跳ねる、鏡餅はとことこ）', human: humanRun, neo: neoRun, cat: catRun, bird: birdRun },
  slash: { len: 4 * BEAT, loop: true, hits: slashHits, note: '双刃の 4 連撃（1 拍に 1 回）', human: slash, neo: softCast, cat: softCast, bird: birdChant },
  whirl: { len: 0.95, hits: [0.34], note: '1 回転して薙ぐ', human: whirl, neo: softHop, cat: softHop, bird: birdHop },
  shoot: { len: 2 * BEAT, loop: true, hits: shootHits, note: '弓を引いて放つ（2 拍に 1 回）', human: shoot, neo: softCast, cat: catShoot, bird: birdChant },
  cast: { len: 2 * BEAT, loop: true, hits: castHits, note: '両手を前に出して放つ（2 拍に 1 回）', human: cast, neo: softCast, cat: softCast, bird: birdChant },
  chant: { len: 2 * BEAT, loop: true, hits: chantHits, note: '杖をかざす（2 拍に 1 回）', human: chant, neo: softCast, cat: softCast, bird: birdChant },
  guard: { len: 3, loop: true, note: '前に張って守る', human: guard, neo: softGuard, cat: softGuard, bird: birdGuard },
  push: { len: 4, loop: true, note: '光の押し合い。前のめりに押し続ける', human: push, neo: softPush, cat: softPush, bird: birdPush },
  hopBack: { len: 1.15, hits: [0.56], span: [0.13, 0.56], note: 'うしろへ跳びのく', human: hopBack, neo: softHop, cat: softHop, bird: birdHop },
  land: { len: 1.3, hits: [0.5], span: [0, 0.5], note: '空から降りて着地', human: land, neo: softLand, cat: softLand, bird: birdLand },
  fly: { len: 4, loop: true, note: '前へ飛ぶ（高さは path や set の y で）', human: fly, neo: softFly, cat: softFly, bird: birdFly },
  hover: { len: 4, loop: true, note: '空中で構える', human: hover, neo: softReady, cat: softFly, bird: birdFly },
  hit: { len: 0.85, hits: [0.05], note: '受けてよろける', human: hit, neo: softHit, cat: softHit, bird: birdHit },
  joy: { len: 5 / 1.6, loop: true, note: '跳ねて喜ぶ', human: cheerLoop, neo: softCheer, cat: softCheer, bird: birdCheer },
}
/** 装備ごとの攻撃の動き */
export const ATTACK: Record<Card, string> = { exec: 'slash', remote: 'shoot', user: 'cast', monitor: 'cast', repair: 'chant', defense: 'guard' }

/** 動きを 1 つ計算する */
export function runMove(m: Move, o: Poser, p: Pose, e: Env) {
  o.start(p); (m[e.id] ?? m.human)(o, e)
}
