/**
 * アバターの手に装備を持たせる（items/rifmori の hold.ts を、両手と柄の握りに広げた物）。
 * PC・スマホの姿：腕だけを描画の直前に曲げ、描き終えたら本体の姿勢へ戻す。VR の姿：腕は本体のまま、手のひらの場所だけを読む。
 * 骨が読めないアバターでは null を返し、呼んだ側が体のそばに描く。
 */
import { Matrix4, Quaternion, Vector3, type Object3D, type Scene, type Skeleton } from 'three'
import type { Key } from './gear'
import { turn } from './gear'
import { selectActorRig } from './pose-lib/adapters/xrift.mjs'
import { solveArm } from './pose-lib/authoring/arm.mjs'
import { handFrame, poseFingers } from './pose-lib/authoring/hand.mjs'
import { authoringRig } from './pose-lib/authoring/rig.mjs'
import { prepareRig, type PreparedRig } from './pose-lib/vendor/render-pose.mjs'
import { skinUpdate, solving } from './pose-lib/world.mjs'

export type Side = 'left' | 'right'
export interface Grip { side: Side; key: Key; grasp: 'fist' | 'palm' }
export interface Stance {
  userId: string; isLocal: boolean; feet: Vector3
  /** 体の向き（−Z が前） */
  aim: Quaternion
  grips: Grip[]
  /** 腕を解き直す間隔（秒）。あいだは前の腕の形をそのまま使う */
  every: number
}
export interface Held { at: Vector3; q: Quaternion; out: Vector3; size: number }
type Found = { rig: PreparedRig; info: ReturnType<typeof authoringRig>; related: Skeleton[] }

const v3 = () => new Vector3()
const within = (o: Object3D, top: Object3D) => { for (let n: Object3D | null = o; n; n = n.parent) if (n === top) return true; return false }
/** 確認用：腕を解いた回数とかかった時間（ms） */
export const holdCost = { n: 0, sum: 0, find: 0 }

export function createHold(scene: Scene) {
  let key = '', found: Found | null = null, scannedAt = -Infinity, wait = 0.5, solvedAt = -Infinity
  let kept: Quaternion[] = [], saved: { bone: Object3D; q: Quaternion }[] = []
  const swivel: Partial<Record<Side, { swivel: number; pronation: number }>> = {}
  let yaw: number | null = null, yawAt = 0
  const now = () => performance.now() / 1000

  const find = (userId: string, isLocal: boolean, feet: Vector3) => {
    if (key !== userId) { key = userId; found = null; scannedAt = -Infinity; wait = 0.5; yaw = null; kept = [] }
    if (found && within(found.rig.bones.hips, scene)) return found
    if (found) wait = 0.5
    found = null
    const t = now()
    if (t - scannedAt < wait) return null
    scannedAt = t
    const s = selectActorRig({ scene, userId, isLocal, feet })
    if (s.rig) try { const rig = prepareRig(s.rig); found = { rig, info: authoringRig(rig), related: s.relatedSkeletons } } catch { /* 読めない骨組み。体のそばに描く */ }
    // 調べるのは重いので、見つからないあいだは間を延ばす
    wait = found ? 0.5 : Math.min(8, wait * 1.6)
    kept = []
    holdCost.find = Math.max(holdCost.find, (now() - t) * 1000)
    return found
  }
  const armOf = (f: Found) => { const b = f.rig.bones, e = b.rightLowerArm.getWorldPosition(v3()); return b.rightUpperArm.getWorldPosition(v3()).distanceTo(e) + e.distanceTo(b.rightHand.getWorldPosition(v3())) }
  /** 手のひらの中心と、装備の向き。手の骨の軸はアバターごとに違うので、基準の姿勢から求める */
  const palm = (f: Found, side: Side, arm: number, grasp: 'fist' | 'palm'): Held => {
    const b = f.rig.bones[`${side}Hand`], h = f.info.hands[side], scale = arm / f.info.armLength, size = Math.max(0.35, Math.min(1.2, arm / 0.5))
    const hand = b.getWorldQuaternion(new Quaternion()).multiply(f.rig.restRotations.get(b)!.clone().invert()).multiply(f.rig.restBasis).multiply(h.rest)
    const at = h.points.palmCenter.clone().multiplyScalar(scale).applyQuaternion(hand).add(b.getWorldPosition(v3()))
    const n = new Vector3(0, 0, 1).applyQuaternion(hand), z = new Vector3(0, 1, 0).applyQuaternion(hand)
    // 握り：手のひらは装備の +X（左手は −X）。のせる：手のひらが上
    const x = grasp === 'fist' ? n.clone().multiplyScalar(side === 'left' ? -1 : 1) : v3().crossVectors(n, z)
    const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, v3().crossVectors(z, x), z))
    return { at: at.addScaledVector(n, grasp === 'fist' ? 0.022 * size : 0), q, out: n, size }
  }

  return {
    /** 体の向き（yaw、0 で −Z）。三人称では見ている向きと違うので、股関節から測ってならす */
    facing(userId: string, isLocal: boolean, feet: Vector3) {
      const f = find(userId, isLocal, feet)
      if (!f) return null
      const l = f.rig.bones.leftUpperLeg.getWorldPosition(v3()), r = f.rig.bones.rightUpperLeg.getWorldPosition(v3()), x = r.x - l.x, z = r.z - l.z
      if (x * x + z * z < 1e-8) return yaw
      const raw = Math.atan2(-z, x), t = now(), dt = t - yawAt, d = yaw === null ? 0 : Math.atan2(Math.sin(raw - yaw), Math.cos(raw - yaw))
      yaw = yaw === null || dt > 0.5 ? raw : yaw + d * (1 - Math.exp(-dt / 0.15))
      yawAt = t
      return yaw
    },
    /** 腕を曲げて持つ。描画の直前に呼び、描き終えたら restore() */
    pose(s: Stance): Held[] | null {
      const f = find(s.userId, s.isLocal, s.feet)
      if (!f) return null
      const t0 = now(), { rig, info } = f, b = rig.bones, arm = armOf(f), scale = arm / info.armLength
      const dir = new Vector3(0, 0, -1).applyQuaternion(s.aim), right = new Vector3(1, 0, 0).applyQuaternion(s.aim), up = new Vector3(0, 1, 0)
      const bones = s.grips.flatMap(({ side }) => [b[`${side}UpperArm`], b[`${side}LowerArm`], b[`${side}Hand`], ...info.hands[side].fingers.flatMap((g) => g.bones)])
      saved = bones.map((bone) => ({ bone, q: bone.quaternion.clone() }))
      const again = kept.length === bones.length && t0 - solvedAt < s.every
      if (again) bones.forEach((bone, i) => bone.quaternion.copy(kept[i]))
      solving(rig, () => {
        if (!again) {
          for (const { side, key: k, grasp } of s.grips) {
            const out = side === 'left' ? -1 : 1, shoulder = b[`${side}UpperArm`].getWorldPosition(v3())
            const target = v3().addScaledVector(right, out * k[0] * arm).addScaledVector(up, k[1] * arm).addScaledVector(dir, k[2] * arm)
            target.setLength(Math.max(0.4 * arm, Math.min(0.97 * arm, target.length()))).add(shoulder)
            const q = turn(s.aim, k, side === 'left', new Quaternion())
            const hand = grasp === 'fist' ? handFrame(new Vector3(0, 0, 1).applyQuaternion(q), new Vector3(out, 0, 0).applyQuaternion(q)) : handFrame(dir, up)
            const wrist = target.sub(info.hands[side].points.palmCenter.clone().multiplyScalar(scale).applyQuaternion(hand)), was = swivel[side]
            const m = solveArm(rig, info, side, { wrist, hand }, {
              elbowHint: right.clone().multiplyScalar(0.5 * out).addScaledVector(up, -0.85).normalize(), forward: dir,
              thorax: { forward: dir, left: right.clone().negate() }, previousSwivel: was?.swivel, previousPronation: was?.pronation, samples: 16,
            })
            swivel[side] = { swivel: m.swivel, pronation: m.requestedPronationDeg * Math.PI / 180 }
            const c = grasp === 'fist' ? { thumb: 45, rest: 175, spread: 0 } : { thumb: 8, rest: 32, spread: 5 }
            poseFingers(rig, info, side, { thumb: { curl: c.thumb, spread: c.spread }, ...Object.fromEntries(['index', 'middle', 'ring', 'little'].map((n) => [n, { curl: c.rest, spread: c.spread }])) } as Parameters<typeof poseFingers>[3])
          }
          solvedAt = t0
          kept = bones.map((bone) => bone.quaternion.clone())
        }
        for (const k of f.related) skinUpdate(k)
      })
      const got = s.grips.map((g) => palm(f, g.side, arm, g.grasp))
      holdCost.sum += (now() - t0) * 1000
      holdCost.n++
      return got
    },
    /** 腕は動かさず、いまの手のひらを読む（VR） */
    read(userId: string, isLocal: boolean, feet: Vector3, side: Side, grasp: 'fist' | 'palm') {
      const f = find(userId, isLocal, feet)
      return f && palm(f, side, armOf(f), grasp)
    },
    restore() {
      if (!saved.length) return
      for (const p of saved) p.bone.quaternion.copy(p.q)
      saved = []
      if (found) { found.rig.bones.hips.updateWorldMatrix(true, true); for (const k of found.related) k.update() }
    },
  }
}

/** シーンの描画の直前・直後に割りこむ。鏡などの入れ子の描画では、外側の 1 回だけ */
export function aroundRender(scene: Scene, before: () => void, after: () => void) {
  const b0 = scene.onBeforeRender, a0 = scene.onAfterRender
  let depth = 0, live = true
  const onBefore: typeof b0 = function (this: Scene, ...a) { b0.apply(this, a); if (live && depth++ === 0) before() }
  const onAfter: typeof a0 = function (this: Scene, ...a) { if (live && (depth = Math.max(0, depth - 1)) === 0) after(); a0.apply(this, a) }
  scene.onBeforeRender = onBefore
  scene.onAfterRender = onAfter
  return () => {
    after()
    live = false
    if (scene.onBeforeRender === onBefore) scene.onBeforeRender = b0
    if (scene.onAfterRender === onAfter) scene.onAfterRender = a0
  }
}
