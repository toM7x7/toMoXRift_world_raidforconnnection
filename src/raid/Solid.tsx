/**
 * 敵の体の当たり。毎コマ、体の動きに合わせて動かす（kinematicPosition＝コードで動かす物、公式の使い分けどおり）。
 * 歩いて近づいた人は物理で止まる。敵のほうが動いて人に重なったときは、本体の物理だけでは抜け出せないことがあるので、
 * 深くめりこんだままの人を、本人の端末が体の外へ出す。
 */
import { useFrame } from '@react-three/fiber'
import { BallCollider, CylinderCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier'
import { useUsers } from '@xrift/world-components'
import { useMemo, useRef } from 'react'
import { Euler, Quaternion, Vector3 } from 'three'
import { lab } from './debuffs'
import { live, teleportTo } from './engine'
import { sunk, type Blob } from './hull'
import { ROOM_BOUNDS, roomOfZone } from './layout'

/** 検査用 */
export const solidProbe = { on: {} as Record<string, boolean>, pushed: 0 }

/** pose：いまの足元と向きを書く。false を返すあいだは、当たりを遠くへしまう */
export function Solid({ id, blobs, pose }: { id: string; blobs: Blob[]; pose: (p: Vector3, q: Quaternion) => boolean }) {
  const rb = useRef<RapierRigidBody>(null), users = useUsers()
  const s = useMemo(() => ({ p: new Vector3(), q: new Quaternion(), v: new Vector3(), inv: new Quaternion(), e: new Euler(), since: 0, away: [...id].reduce((n, c) => n + c.charCodeAt(0), 0) }), [id])
  useFrame(() => {
    const on = pose(s.p, s.q)
    solidProbe.on[id] = on
    // しまう場所を重ねると、重なりの計算で物理が重くなる
    if (!on) { s.p.set(-300 - s.away, -200, 40); s.q.identity(); s.since = 0 }
    rb.current?.setNextKinematicTranslation(s.p)
    rb.current?.setNextKinematicRotation(s.q)
    if (!on || lab.get().active?.kind === 'down') return void (s.since = 0)
    const m = users.getLocalMovement().position
    s.inv.copy(s.q).invert()
    s.v.set(m.x, m.y, m.z).sub(s.p).applyQuaternion(s.inv)
    const hit = sunk(blobs, s.v.x, s.v.y, s.v.z), now = performance.now()
    if (!hit || hit.depth < 0.45) return void (s.since = 0)
    s.since ||= now
    if (now - s.since < 220) return
    s.since = 0
    s.v.fromArray(hit.to).applyQuaternion(s.q).add(s.p)
    const room = roomOfZone(live.zone)
    if (room && room !== 'sky') {
      const b = ROOM_BOUNDS[room]
      s.v.x = Math.min(b.x1 - 0.7, Math.max(b.x0 + 0.7, s.v.x)); s.v.z = Math.min(b.z1 - 0.7, Math.max(b.z0 + 0.7, s.v.z)); s.v.y = Math.max(0, m.y)
    }
    solidProbe.pushed++
    teleportTo([s.v.x, s.v.y, s.v.z])
  })
  return (
    <RigidBody ref={rb} type="kinematicPosition" colliders={false} position={[-300 - s.away, -200, 40]}>
      {blobs.map((b, i) => b.h === undefined
        ? <BallCollider key={i} args={[b.r]} position={[b.x, b.y, b.z]} friction={0} />
        : <CylinderCollider key={i} args={[b.h / 2, b.r]} position={[b.x, b.y, b.z]} friction={0} />)}
    </RigidBody>
  )
}
