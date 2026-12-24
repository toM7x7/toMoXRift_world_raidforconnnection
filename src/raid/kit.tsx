/**
 * 協力の間・不具合の間で使う部品。
 *   usePeople  … 同意していてその部屋にいる人（自分を含む）の位置
 *   useRound   … 台を押すと始まる1回ぶんの予定（回・開始時刻・種）。時刻はサーバー時計
 *   useLeaderResult … まとめ役（部屋にいる同意者で ID がいちばん小さい人）だけが結果を書く
 *   LiveText   … 床に置く文字。0.2 秒ごとに作り直し、変わったときだけ描き直す
 *   Hall       … 床と壁（穴を開けられる）
 */
import { useFrame } from '@react-three/fiber'
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { useInstanceState, useServerClock, useUsers } from '@xrift/world-components'
import { useCallback, useMemo, useRef, type ReactNode } from 'react'
import { Sink } from './Sink'
import { lab } from './debuffs'
import { zoneOf, type Room } from './layout'
import { roster } from './sync'
import { drawLines, makeCanvas, type Line } from './text'

export interface Person {
  id: string
  self: boolean
  name: string
  x: number
  y: number
  z: number
  vy: number
  jumping: boolean
}

export function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** 呼ぶたびに今の位置で作り直す（useFrame の中で呼ぶ） */
export function usePeople(room: Room) {
  const users = useUsers()
  const ref = useRef(users)
  ref.current = users
  return useCallback((): Person[] => {
    const u = ref.current
    const out: Person[] = []
    const myId = u.localUser?.id ?? 'local'
    const me = u.getLocalMovement()
    if (lab.get().consent && zoneOf(me.position.x, me.position.y, me.position.z) === room)
      out.push({ id: myId, self: true, name: u.localUser?.displayName ?? 'じぶん', x: me.position.x, y: me.position.y, z: me.position.z, vy: me.verticalSpeed, jumping: me.isJumping })
    const consent = new Map(roster.all().map((r) => [r.id, r.consent]))
    for (const r of u.remoteUsers) {
      if (!consent.get(r.id)) continue
      const m = u.getMovement(r.id)
      if (!m || zoneOf(m.position.x, m.position.y, m.position.z) !== room) continue
      out.push({ id: r.id, self: false, name: r.displayName, x: m.position.x, y: m.position.y, z: m.position.z, vy: m.verticalSpeed, jumping: m.isJumping })
    }
    return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  }, [room])
}

export interface RoundState {
  round: number
  startS: number
  seed: number
}
const ROUND0: RoundState = { round: 0, startS: 0, seed: 0 }

export function useRound(key: string) {
  const [st, set] = useInstanceState<RoundState>(key, ROUND0)
  const clock = useServerClock()
  const start = useCallback(() => {
    if (!lab.get().consent) return
    set((p) => ({ round: (p?.round ?? 0) + 1, startS: clock.now(), seed: Math.floor(Math.random() * 1e9) }))
  }, [set, clock])
  /** 開始からの ms（始まっていなければ null） */
  const elapsed = useCallback(() => (st.round ? clock.now() - st.startS : null), [st, clock])
  return { st, start, elapsed, clock }
}

/**
 * まとめ役だけが、その回の結果を1回書く。全員が result を読んで、自分に関わることだけ自分にかける。
 * write(people) は書く値を返す（null なら書かない）。
 */
export function useLeaderResult<T extends { round: number }>(key: string, init: T) {
  const [res, setRes] = useInstanceState<T>(key, init)
  const written = useRef(0)
  const tryWrite = useCallback(
    (round: number, people: Person[], make: () => T | null) => {
      if (!people.length || !people[0].self || written.current === round || res.round === round) return
      const v = make()
      if (!v) return
      written.current = round
      setRes(v)
    },
    [res.round, setRes],
  )
  return { res, tryWrite }
}

/** 結果を自分に1回だけ当てる */
export function useOnce() {
  const done = useRef(new Set<string>())
  return useCallback((key: string, fn: () => void) => {
    if (done.current.has(key)) return
    done.current.add(key)
    fn()
  }, [])
}

/** 床の文字（南から読む向き）。get は 0.2 秒ごとに呼ばれる */
export function LiveText({ at, w = 3.2, h = 1.2, get, standing = false }: { at: [number, number, number]; w?: number; h?: number; get: () => Line[]; standing?: boolean }) {
  const px = 512
  const cv = useMemo(() => makeCanvas(px, Math.round((px * h) / w)), [w, h])
  const last = useRef('')
  const t = useRef(0)
  useFrame(() => {
    const now = performance.now()
    if (now - t.current < 200) return
    t.current = now
    const lines = get()
    const sig = JSON.stringify(lines)
    if (sig === last.current) return
    last.current = sig
    drawLines(cv.g, cv.c.width, cv.c.height, lines, standing ? 'board' : 'rgba(14,17,23,0.82)')
    cv.tex.needsUpdate = true
  })
  return (
    <mesh position={at} rotation-x={standing ? 0 : -Math.PI / 2}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial map={cv.tex} transparent toneMapped={false} depthWrite={false} />
    </mesh>
  )
}

const Sunk = ({ on, children }: { on: boolean; children: ReactNode }) => (on ? <Sink depth={5}>{children}</Sink> : <>{children}</>)
type Rect = { x0: number; x1: number; z0: number; z1: number }

/** 床（hole の四角を抜く）と四方の壁 */
/** sink：ステージが変わるとき、南（ロビー側）以外の壁を床下へ沈める。当たりは残す */
export function Hall({ b, color, wall, hole, windowFront=false, glass, sink=false }: { b: Rect; color: string; wall: string; hole?: Rect; windowFront?: boolean; sink?: boolean; glass?: { wall: 0 | 1; half: number } }) {
  const floors: Rect[] = hole
    ? [
        { x0: b.x0, x1: b.x1, z0: b.z0, z1: hole.z0 },
        { x0: b.x0, x1: b.x1, z0: hole.z1, z1: b.z1 },
        { x0: b.x0, x1: hole.x0, z0: hole.z0, z1: hole.z1 },
        { x0: hole.x1, x1: b.x1, z0: hole.z0, z1: hole.z1 },
      ]
    : [b]
  const t = 0.3, H = 4
  const walls: [number, number, number, number][] = [
    [(b.x0 + b.x1) / 2, b.z0 - t / 2, b.x1 - b.x0 + 2 * t, t],
    [(b.x0 + b.x1) / 2, b.z1 + t / 2, b.x1 - b.x0 + 2 * t, t],
    [b.x0 - t / 2, (b.z0 + b.z1) / 2, t, b.z1 - b.z0],
    [b.x1 + t / 2, (b.z0 + b.z1) / 2, t, b.z1 - b.z0],
  ]
  return (
    <group>
      {floors.map((f, i) => (
        <RigidBody key={`f${i}`} type="fixed" colliders={false} position={[(f.x0 + f.x1) / 2, -0.1, (f.z0 + f.z1) / 2]}>
          <CuboidCollider args={[(f.x1 - f.x0) / 2, 0.1, (f.z1 - f.z0) / 2]} />
          <mesh receiveShadow>
            <boxGeometry args={[f.x1 - f.x0, 0.2, f.z1 - f.z0]} />
            <meshStandardMaterial color={color} roughness={0.9} />
          </mesh>
        </RigidBody>
      ))}
      {walls.map(([x, z, w, d], i) => (
        <RigidBody key={`w${i}`} type="fixed" colliders={false} position={[x, H / 2 - (hole ? 2 : 0), z]}>
          <CuboidCollider args={[w / 2, H / 2 + (hole ? 2 : 0), d / 2]} />
          {glass?.wall === i
            // 当たりは 1 枚の壁のまま。見た目だけ、まん中を抜いて左右の袖にする（ガラスと枠は Venue の Partition）
            ? [-1, 1].map((side) => (
              <mesh key={side} receiveShadow position-x={side * (glass.half + (w / 2 - glass.half) / 2)}>
                <boxGeometry args={[w / 2 - glass.half, H, d]} />
                <meshStandardMaterial color={wall} roughness={0.9} />
              </mesh>
            ))
            : <Sunk on={sink && i !== 1}><mesh receiveShadow>
              <boxGeometry args={[w, H + (hole ? 4 : 0), d]} />
              {windowFront && i===0
                ? <meshBasicMaterial color={wall} transparent opacity={.52} depthWrite={false}/>
                : <meshStandardMaterial color={wall} roughness={0.9} />}
            </mesh></Sunk>}
        </RigidBody>
      ))}
    </group>
  )
}

/** 部屋の中の、マスの区切り線（床に薄く） */
export function CellLines({ b, xs, zs }: { b: Rect; xs: number[]; zs: number[] }) {
  return (
    <group>
      {xs.map((x) => (
        <mesh key={`x${x}`} position={[x, 0.004, (b.z0 + b.z1) / 2]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.05, b.z1 - b.z0]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.15} />
        </mesh>
      ))}
      {zs.map((z) => (
        <mesh key={`z${z}`} position={[(b.x0 + b.x1) / 2, 0.004, z]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[b.x1 - b.x0, 0.05]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.15} />
        </mesh>
      ))}
    </group>
  )
}
