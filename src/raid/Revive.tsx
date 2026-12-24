/**
 * 再接続：接続切れの仲間のそばに 3 秒いると、その人の助けの欄に時刻を書く（本人の端末がそれを見て起きる）。
 */
import { useFrame } from '@react-three/fiber'
import { useInstanceState, useServerClock, useUsers, type User } from '@xrift/world-components'
import { useRef } from 'react'
import type { Mesh } from 'three'
import { lab } from './debuffs'
import { raid } from './director'
import { roster } from './sync'
import { CARDS } from './content'
import { me as self } from './player'

export function Revivers() {
  const users = useUsers()
  return <>{users.remoteUsers.map((u) => <Reviver key={u.id} user={u} />)}</>
}

function Reviver({ user }: { user: User }) {
  const [, setHelp] = useInstanceState<number>(`raid:help:${user.id}:v1`, 0)
  const clock = useServerClock()
  const { getMovement, getLocalMovement } = useUsers()
  const t = useRef(0)
  const ring = useRef<Mesh>(null)
  useFrame((_, delta) => {
    const r = roster.all().find((x) => x.id === user.id)
    const m = getMovement(user.id)
    const down = !!r && r.kind === 'down' && clock.now() < r.untilS && lab.get().consent
    const me = getLocalMovement().position
    const near = down && !!m && lab.get().active?.kind !== 'down' && Math.hypot(me.x - m.position.x, (me.y - m.position.y) * (raid.b.act === 6 ? 1 : 0.4), me.z - m.position.z) < (raid.b.act === 6 ? 3 : 1.5)
    t.current = near ? t.current + delta : 0
    if (t.current > CARDS[self.card].reviveS) {
      t.current = 0
      setHelp(clock.now())
    }
    const g = ring.current
    if (g) {
      g.visible = down && !!m
      if (m) g.position.set(m.position.x, m.position.y + 0.04, m.position.z)
      g.scale.setScalar(0.3 + 0.7 * Math.min(1, t.current / CARDS[self.card].reviveS))
    }
  })
  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}>
      <ringGeometry args={[1.35, 1.5, 40]} />
      <meshBasicMaterial color="#40ff80" toneMapped={false} />
    </mesh>
  )
}
