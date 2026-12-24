import * as THREE from 'three'
import { restPose, TAIL_N, type Rig, type Pose, type Ch } from './rig'

export interface Gait {
 T: number
 L: number
}

export const ROAR_S: number = 3.2

const TAU = Math.PI * 2
const DEG = Math.PI / 180
const STAND_A = 6 * DEG
const STAND_C = 4 * DEG

// 戻り値と作業領域は使い回す。
const gaitResult: Gait = { T: 1.6, L: 0 }
const tailPitch: Ch[] = Array.from(
 { length: TAIL_N },
 (_, i) => `tp${i}` as Ch,
)
const tailYaw: Ch[] = Array.from(
 { length: TAIL_N },
 (_, i) => `ty${i}` as Ch,
)

const wrist = new THREE.Vector3()
const shoulder = new THREE.Vector3()
const delta = new THREE.Vector3()
const pole = new THREE.Vector3()
const levelQ = new THREE.Quaternion()
const neckQ = new THREE.Quaternion()
const headQ = new THREE.Quaternion()
const angles = new THREE.Euler()

function clamp(x: number, lo: number, hi: number): number {
 return Math.max(lo, Math.min(hi, x))
}

function finite(x: number, fallback = 0): number {
 return Number.isFinite(x) ? x : fallback
}

function unit(x: number): number {
 return clamp(finite(x), 0, 1)
}

function smooth(x: number): number {
 const u = unit(x)
 return u * u * (3 - 2 * u)
}

function mix(a: number, b: number, w: number): number {
 return a + (b - a) * w
}

function fract(x: number): number {
 return x - Math.floor(x)
}

function forward(rig: Rig): number {
 return Math.min(0.35, (rig.upperArm + rig.forearm) * 0.55)
}

// 胸の回転を首と頭で打ち消す。
function levelHead(rig: Rig, out: Pose): void {
 levelQ.setFromRotationMatrix(rig.spine(out)).invert()
 neckQ.identity().slerp(levelQ, 0.45)
 headQ.copy(neckQ).invert().multiply(levelQ)

 angles.setFromQuaternion(neckQ, 'YXZ')
 out.npitch = angles.x
 out.nyaw = angles.y
 out.nroll = angles.z

 angles.setFromQuaternion(headQ, 'YXZ')
 out.hpitch = angles.x
 out.hyaw = angles.y
 out.hroll = angles.z
}

// 手首とひじの向きを同じ胸の枠から作る。
function hands(
 rig: Rig,
 out: Pose,
 spread: number,
 drop: number,
 reach: number,
 swing: number,
 curl: number,
 twist: number,
): void {
 const chest = rig.spine(out)
 const armLength = rig.upperArm + rig.forearm
 const maxReach = Math.max(0.001, armLength - 0.004)
 const minReach = Math.min(
  maxReach,
  Math.abs(rig.upperArm - rig.forearm) + 0.004,
 )

 for (let i = 0; i < 2; i++) {
  const left = i === 0
  const side = left ? 1 : -1

  shoulder.set(
   rig.shoulder.x * side,
   rig.shoulder.y,
   rig.shoulder.z,
  ).applyMatrix4(chest)

  wrist.set(
   (rig.shoulder.x + spread) * side,
   rig.shoulder.y - drop,
   rig.shoulder.z + reach + swing * side,
  ).applyMatrix4(chest)

  delta.subVectors(wrist, shoulder)
  const distance = delta.length()

  if (distance < 1e-8) {
   delta.set(0, -1, 0).transformDirection(chest)
   wrist.copy(shoulder).addScaledVector(delta, minReach)
  } else {
   wrist.copy(shoulder).addScaledVector(
    delta,
    clamp(distance, minReach, maxReach) / distance,
   )
  }

  pole.set(side * 0.8, -0.12, -1).transformDirection(chest)

  if (left) {
   out.hlx = wrist.x
   out.hly = wrist.y
   out.hlz = wrist.z
   out.elx = pole.x
   out.ely = pole.y
   out.elz = pole.z
   out.wfl = curl
   out.twl = twist
  } else {
   out.hrx = wrist.x
   out.hry = wrist.y
   out.hrz = wrist.z
   out.erx = pole.x
   out.ery = pole.y
   out.erz = pole.z
   out.wfr = curl
   out.twr = twist
  }
 }
}

export function gaitAt(v: number): Gait {
 const speed = Math.max(0, finite(v))

 if (speed < 0.02) {
  gaitResult.T = 1.6
  gaitResult.L = 0
 } else if (speed <= 0.8) {
  gaitResult.T = 1.6
  gaitResult.L = speed * gaitResult.T
 } else {
  gaitResult.L = Math.min(1.9, speed * 1.6)
  gaitResult.T = Math.max(0.95, gaitResult.L / speed)
 }

 return gaitResult
}

/** 足の横の位置（股関節の幅から。灰色の模型 0.30 -> 0.32、意匠 B 0.36 -> 約 0.42 と、腰が広いほど少し外へ） */
const stanceX = (rig: Rig): number => rig.hip.x + 0.02 + Math.max(0, rig.hip.x - 0.3) * 0.6

export function stand(rig: Rig, out: Pose): Pose {
 restPose(rig, out)

 out.py -= 0.08
 out.apitch = STAND_A
 out.cpitch = STAND_C

 // 休みの足位置から外へ広げる。
 out.flx += Math.max(0, stanceX(rig) - Math.abs(out.flx))
 out.frx -= Math.max(0, stanceX(rig) - Math.abs(out.frx))
 out.fly = out.fry = rig.ankle

 out.klx = 0.18
 out.krx = -0.18
 out.kly = out.kry = 0
 out.klz = out.krz = 1

 levelHead(rig, out)
 hands(
  rig,
  out,
  0,
  (rig.upperArm + rig.forearm) * 0.58,
  forward(rig),
  0,
  -0.18,
  0,
 )

 return out
}

export function breathe(rig: Rig, out: Pose, t: number): Pose {
 stand(rig, out)

 const time = finite(t)
 const phase = TAU * time / 4.5
 const breath = Math.sin(phase)
 const lag = Math.sin(phase - 0.35)

 out.py += 0.006 * breath
 out.cpitch -= 0.014 * breath
 out.apitch += 0.004 * lag

 levelHead(rig, out)
 hands(
  rig,
  out,
  0.004 * breath,
  (rig.upperArm + rig.forearm) * 0.58 - 0.008 * breath,
  forward(rig),
  0,
  -0.18,
  0,
 )

 for (let i = Math.max(0, TAIL_N - 3); i < TAIL_N; i++) {
  const progress = (i - (TAIL_N - 3) + 1) / 3
  out[tailYaw[i]] =
   0.15 * progress * Math.sin(TAU * time / 6.5 - i * 0.52)
 }

 return out
}

// 接地中の速度を -L/T に保ち、遊脚の端でも速度をつなぐ。
function foot(
 rig: Rig,
 out: Pose,
 left: boolean,
 phase: number,
 length: number,
 strength: number,
): void {
 const u = fract(phase)
 const rest = rig.rest.get(left ? 'thighL' : 'thighR')
 const restZ = rest ? rest.z : rig.rest.get('thighL')!.z
 const lift = Math.min(0.28, length * 0.20)
 const heel = 0.13 * strength
 const toe = 0.20 * strength

 let z: number
 let y = rig.ankle
 let pitch: number

 if (u < 0.5) {
  z = length * (0.25 - u)

  const landing = 1 - smooth(u / 0.10)
  const leaving = smooth((u - 0.39) / 0.11)
  pitch = -heel * landing + toe * leaving
 } else {
  const q = (u - 0.5) * 2
  const blend = smooth(q)

  // 両端の速度は立脚と同じ。離地直後はわずかに後ろへ流れる。
  z = length * (-0.25 - 0.5 * q + blend)
  const arch = Math.sin(Math.PI * q)
  y += lift * arch * arch
  pitch = mix(toe, -heel, blend)
 }

 if (left) {
  out.flx = stanceX(rig)
  out.fly = y
  out.flz = restZ + z
  out.fpl = pitch
 } else {
  out.frx = -stanceX(rig)
  out.fry = y
  out.frz = restZ + z
  out.fpr = pitch
 }
}

export function walk(
 rig: Rig,
 out: Pose,
 phase: number,
 g: Gait,
 v: number,
): Pose {
 stand(rig, out)

 const speed = Math.max(0, finite(v))
 const length = clamp(finite(g.L), 0, 1.9)
 if (speed < 0.02 || length <= 0) return out

 const p = fract(finite(phase))
 const cycle = TAU * p
 const strength = smooth(length / 1.3)
 const side = Math.sin(cycle)

 foot(rig, out, true, p, length, strength)
 foot(rig, out, false, p + 0.5, length, strength)

 // 着地の少し後に最も沈み、次の一歩までに戻る。
 const compression = 0.5 + 0.5 * Math.cos(TAU * (2 * p - 0.05))
 out.py -= 0.05 * length / 1.3 * compression
 out.px += 0.06 * strength * side
 out.pyaw = -0.06 * strength * side
 out.proll = 0.018 * strength * Math.sin(cycle - 0.22)

 out.apitch += 0.010 * strength * Math.sin(2 * cycle - 0.45)
 out.cpitch += 0.012 * strength * Math.sin(2 * cycle - 0.75)
 out.cyaw = -out.pyaw * 0.85
 out.croll = -out.proll * 0.7

 levelHead(rig, out)

 // 左脚の遊脚中は右腕が前へ出る。
 hands(
  rig,
  out,
  0,
  (rig.upperArm + rig.forearm) * 0.58,
  forward(rig),
  0.08 * strength * Math.sin(cycle - 0.20),
  -0.18,
  0,
 )

 const period = Math.max(0.01, finite(g.T, 1.6))
 for (let i = 0; i < TAIL_N; i++) {
  const progress = (i + 1) / TAIL_N
  const delay = 0.12 + i * 0.10
  const amplitude = mix(0.035, 0.25, progress) * strength

  out[tailPitch[i]] = 0
  out[tailYaw[i]] =
   -amplitude * Math.sin(cycle - TAU * delay / period)
 }

 return out
}

export function look(
 _rig: Rig,
 out: Pose,
 yaw: number,
 pitch: number,
 w: number,
): Pose {
 const weight = unit(w)
 const y = clamp(finite(yaw), -1.1, 1.1)
 const p = clamp(finite(pitch), -0.7, 0.6)

 out.nyaw = mix(out.nyaw, y * 0.45, weight)
 out.hyaw = mix(out.hyaw, y * 0.55, weight)
 out.npitch = mix(out.npitch, p * 0.35, weight)
 out.hpitch = mix(out.hpitch, p * 0.65, weight)

 return out
}

export function roar(rig: Rig, out: Pose, t: number): Pose {
 stand(rig, out)
 if (!Number.isFinite(t) || t <= 0 || t >= ROAR_S) return out

 const envelope = t < 0.6
  ? smooth(t / 0.6)
  : t <= 2.4
   ? 1
   : 1 - smooth((t - 2.4) / (ROAR_S - 2.4))

 const voice = smooth((t - 0.45) / 0.15)
  * (1 - smooth((t - 2.30) / 0.35))
 const shake = 0.0025 * voice
 const turn = 0.12 * Math.sin(TAU * 2.5 * (t - 0.6)) * voice

 out.py += 0.025 * envelope + shake * Math.sin(TAU * 8.3 * t)
 out.px += shake * Math.sin(TAU * 9.1 * t)
 out.pz -= 0.018 * envelope

 out.apitch = mix(STAND_A, -0.10, envelope)
 out.cpitch = mix(STAND_C, -0.16, envelope)
 out.cpitch += 0.004 * voice * Math.sin(TAU * 9.7 * t)
 out.croll = 0.003 * voice * Math.sin(TAU * 8.9 * t)

 out.npitch = mix(out.npitch, -0.36, envelope)
 out.hpitch = mix(out.hpitch, -0.54, envelope)
 out.nyaw = turn * 0.4
 out.hyaw = turn * 0.6
 out.jaw = 0.75 * envelope

 const armLength = rig.upperArm + rig.forearm
 hands(
  rig,
  out,
  armLength * 0.38 * envelope,
  mix(armLength * 0.58, armLength * 0.40, envelope),
  mix(forward(rig), 0.18, envelope),
  0,
  mix(-0.18, -0.40, envelope),
  0.18 * envelope,
 )

 for (let i = 0; i < TAIL_N; i++) {
  out[tailPitch[i]] = i < 3 ? 0.25 * envelope : 0
  out[tailYaw[i]] =
   0.025 * voice * ((i + 1) / TAIL_N)
   * Math.sin(TAU * 1.1 * t - i * 0.5)
 }

 out.heat = 0.6 * envelope
 return out
}

