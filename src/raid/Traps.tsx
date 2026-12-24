/**
 * 自分だけの当たり（檻・見えない壁）。この端末の物理にだけ置くので、ほかの人はすり抜ける。
 * ほかの人の画面には、sync.tsx が見た目だけの檻を出す。
 */
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { useLab } from './debuffs'

export function LocalTraps() {
  const a = useLab((s) => s.active)
  if (!a) return null
  if (a.kind === 'cage') return <Cage key={a.seq} at={a.at} solid />
  if (a.kind === 'wall') return <InvisibleWall key={a.seq} at={a.at} yaw={a.yaw} />
  return null
}

const CAGE_HALF = 0.75
const CAGE_H = 2.6

/** 檻。solid＝当たりあり（かかった本人の端末）、なし＝見た目だけ（ほかの人の端末） */
export function Cage({ at, solid }: { at: [number, number, number]; solid?: boolean }) {
  const bars: [number, number][] = []
  for (let i = 0; i <= 6; i++) {
    const u = -CAGE_HALF + (i / 6) * CAGE_HALF * 2
    bars.push([u, -CAGE_HALF], [u, CAGE_HALF], [-CAGE_HALF, u], [CAGE_HALF, u])
  }
  const t = 0.1
  return (
    <group position={at}>
      {solid && (
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[CAGE_HALF, CAGE_H / 2, t]} position={[0, CAGE_H / 2, -CAGE_HALF - t]} />
          <CuboidCollider args={[CAGE_HALF, CAGE_H / 2, t]} position={[0, CAGE_H / 2, CAGE_HALF + t]} />
          <CuboidCollider args={[t, CAGE_H / 2, CAGE_HALF + t * 2]} position={[-CAGE_HALF - t, CAGE_H / 2, 0]} />
          <CuboidCollider args={[t, CAGE_H / 2, CAGE_HALF + t * 2]} position={[CAGE_HALF + t, CAGE_H / 2, 0]} />
          <CuboidCollider args={[CAGE_HALF + t * 2, t, CAGE_HALF + t * 2]} position={[0, CAGE_H + t, 0]} />
        </RigidBody>
      )}
      {bars.map(([x, z], i) => (
        <mesh key={i} position={[x, CAGE_H / 2, z]}>
          <cylinderGeometry args={[0.025, 0.025, CAGE_H, 6]} />
          <meshStandardMaterial color="#c0c6d0" metalness={0.6} roughness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, CAGE_H, 0]}>
        <boxGeometry args={[CAGE_HALF * 2 + 0.1, 0.06, CAGE_HALF * 2 + 0.1]} />
        <meshStandardMaterial color="#8a9099" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  )
}

/** 見ていた向きの 1.2m 先に、幅 5m・高さ 3m の見えない壁。足元に細い線だけ出す（本人の画面だけ） */
function InvisibleWall({ at, yaw }: { at: [number, number, number]; yaw: number }) {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw)
  return (
    <group position={[at[0] + fx * 1.2, at[1], at[2] + fz * 1.2]} rotation-y={yaw}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[2.5, 1.5, 0.1]} position={[0, 1.5, 0]} />
      </RigidBody>
      <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[5, 0.04]} />
        <meshBasicMaterial color="#5ad1ff" transparent opacity={0.5} />
      </mesh>
    </group>
  )
}
