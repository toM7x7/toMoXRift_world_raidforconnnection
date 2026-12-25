import { clashProbe } from './raid/Clash'
import { impactProbe } from './raid/Impact'
import { drill } from './raid/Practice'
import { guideProbe } from './raid/Guide'
import { support } from './raid/support'
import { barsProbe } from './raid/Bars'
import { PARTS, partMax } from './raid/parts'
import { aim, spots } from './raid/combat'
/**
 * 開発環境用エントリーポイント（npm run dev、5342）。本番ビルドでは使われない。
 *
 * - テレポートは DevEnvironment の本物（本番と同じく次のフレームで反映し、速さを0にする）を使う
 * - 同期状態は手元の Map（window.__raid.shared で読み書き）
 * - ほかの人を1人（仲間A、灰色の柱）まねる。window.__raid.remote({x,z}) で動かせる
 * - ?cam=x,y,z,tx,ty,tz でカメラを固定（撮影用）
 */
import { useFrame, useThree } from '@react-three/fiber'
import {
  DevEnvironment, UsersProvider, XRiftProvider, useUsers,
  type CameraConfig, type InstanceStateContextValue, type PhysicsConfig, type PlayerMovement, type UsersContextValue,
} from '@xrift/world-components'
import { lazy, Suspense, type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Mesh, Object3D } from 'three'
import xriftConfig from '../xrift.json'
import { lab, type Kind } from './raid/debuffs'
import { raid } from './raid/director'
import { RULES, keyOpen, activeInstances } from './raid/rules'
import { GIMMICKS, TIMELINE } from './raid/content'
import { combatProbe, targets, swing } from './raid/combat'
import { hudProbe } from './raid/Bosses'
import { hand } from './raid/hand'
import { heldProbe } from './raid/heldProbe'
import { holdCost } from './raid/hold'
import { hurt, me as player, setCard } from './raid/player'
import { consoleLogs } from './raid/Places'
import { useBeforePhysicsStep } from '@react-three/rapier'
import { airLeft, airInstances, airMax, ringSpots, whalePose, wallOf, wallAt, bandUpper, breachAt, SKY } from './raid/air'
import { skyProbe } from './raid/SkyFight'
import { stageProbe } from './raid/Stage'
import { focusProbe } from './raid/Focus'
import { clearCuts, cutin, cutProbe, useArt } from './raid/CutIn'
import { solidProbe } from './raid/Solid'
import { hostAct } from './raid/Host'
import { soundProbe } from './raid/sound'
import { airMine, airSpots } from './raid/combat'
import { applyDebuff, endDebuff, live, teleportTo } from './raid/engine'
import { SPAWN } from './raid/layout'
import { addDamage, report, roster } from './raid/sync'
import { devOverrides, gimmickProbe } from './raid/gimmicks'
import { World } from './World'
import { Lab } from './lab'

const rootElement = document.getElementById('root')
if (!rootElement) throw new Error('Root element not found')

const worldConfig = xriftConfig.world as { physics?: PhysicsConfig; camera?: CameraConfig }
const params = new URLSearchParams(location.search)
const cam = params.get('cam')?.split(',').map(Number)
/** PV の撮影用。?cast のときだけ、灰色の柱の代わりに戦う 4 人（window.__cast）を出す。書き出しには入れない */
const Cast = import.meta.env.DEV && params.has('cast') ? lazy(() => import('./pv/Cast')) : null
if (import.meta.env.DEV && params.has('cast')) void import('./pv/set')

const clockState = { offset: 0 }
const serverClock = { now: () => Date.now() + clockState.offset, uncertainty: 10, synced: true, timeJumpCount: 0, lastTimeJumpMs: 0 }

interface Remote { id: string; displayName: string; x: number; y: number; z: number; yaw: number; jumping?: boolean; hidden?: boolean }
const REMOTES: Remote[] = [
  { id: 'remote-a', displayName: '仲間A', x: -4, y: 0, z: 21, yaw: 0 },
  { id: 'remote-b', displayName: '仲間B', x: -2, y: 0, z: 21, yaw: 0 },
  { id: 'remote-c', displayName: '仲間C', x: 2, y: 0, z: 21, yaw: 0 },
  // ID が自分（dev-local-user）より小さい人。いるあいだは、この人がまとめ役になる（引き継ぎの確認用）
  { id: 'aaa-remote', displayName: '先輩', x: 4, y: 0, z: 21, yaw: 0, hidden: true },
]
const remotes = new Map(REMOTES.map((r) => [r.id, r]))
const movementOf = (r: Remote): PlayerMovement => ({
  position: { x: r.x, y: r.y, z: r.z }, direction: { x: 0, z: 0 }, horizontalSpeed: 0, verticalSpeed: r.jumping ? 4 : 0,
  rotation: { yaw: r.yaw, pitch: 0 }, isGrounded: !r.jumping, isJumping: !!r.jumping,
})

/** 本物のアバターのまね：?vrm=（自分）と ?vrm2=（仲間A）に .vrm の場所。装備を手に持つ姿の確認用 */
const Vrm = import.meta.env.DEV && (params.has('vrm') || params.has('vrm2')) ? lazy(() => import('./dev/vrm-avatar').then((m) => ({ default: m.DevVrmAvatar }))) : null
function DevAvatars() {
  const users = useUsers()
  const mine = useMemo(() => ({ id: 'dev-local-user', position: { x: 0, y: 0, z: 0 }, yaw: 0 }), []), mate = useMemo(() => ({ id: 'remote-a', position: { x: 0, y: 0, z: 0 }, yaw: 0 }), [])
  useFrame(() => { const m = users.getLocalMovement(), r = remotes.get('remote-a')!; mine.position = m.position; mine.yaw = m.rotation.yaw; mate.position = { x: r.x, y: r.y, z: r.z }; mate.yaw = r.yaw })
  if (!Vrm) return null
  return <Suspense fallback={null}>{params.has('vrm') && <Vrm person={mine} path={params.get('vrm')!} remote={false} />}{params.has('vrm2') && <Vrm person={mate} path={params.get('vrm2')!} remote />}</Suspense>
}

function DevCameraPin({ pose }: { pose: number[] }) {
  // 撮影時は描画直前だけでなく、視線・味方の向き・手元の装備の計算前にも合わせる。
  useFrame(({ camera }) => {
    camera.position.set(pose[0], pose[1], pose[2])
    camera.lookAt(pose[3], pose[4], pose[5])
    camera.updateMatrixWorld()
  })
  useFrame((s) => {
    s.camera.position.set(pose[0], pose[1], pose[2])
    s.camera.lookAt(pose[3], pose[4], pose[5])
    s.camera.updateMatrixWorld()
    if (!params.has('hud')) {
      for(const name of ['raid-hud','raid-impact','raid-guide','raid-push-meter','raid-bars']){
        const overlay=s.scene.getObjectByName(name)
        if(overlay)overlay.visible=false
      }
    }
    // 撮影：台本が、描く直前に置き場所や大きさを決める
    ;(window as any).__stage?.(s)
    s.gl.render(s.scene, s.camera)
  }, 1)
  return null
}

let bump = () => {}

function DevUsers({ children, present, ver }: { children: ReactNode; present: boolean; ver: number }) {
  const base = useUsers()
  const value = useMemo<UsersContextValue>(() => ({
    ...base,
    remoteUsers: present ? REMOTES.filter((r) => !r.hidden).map((r) => ({ id: r.id, displayName: r.displayName, avatarUrl: null, isGuest: false })) : [],
    getMovement: (id) => { const r = remotes.get(id); return r && present && !r.hidden ? movementOf(r) : undefined },
    getAvatarHeight: (id) => (remotes.has(id) ? { height: 1.7, eyeHeight: 1.58 } : undefined),
  }), [base, present, ver])
  return <UsersProvider implementation={value}>{children}</UsersProvider>
}

function RemoteDummy({ r }: { r: Remote }) {
  const ref = useRef<Mesh>(null)
  useFrame(() => {
    if (!ref.current) return
    ref.current.visible = !r.hidden
    ref.current.position.set(r.x, r.y + 0.85, r.z)
  })
  return (
    <mesh ref={ref}>
      <capsuleGeometry args={[0.3, 1.1, 4, 12]} />
      <meshStandardMaterial color="#8fa3b8" />
    </mesh>
  )
}

/**
 * フライモードのまね。F で入り切り、R（上）と V（下）で昇降。検査は fly.to に行き先を入れる。
 * 本番の飛び方（上下の操作・速さ）とは違う。飛べる前提の所を手元で試すためだけの物
 */
const fly = { on: false, vy: 0, to: null as [number, number, number] | null, speed: 9, face: null as [number, number, number] | null }
function DevFly() {
  const { camera } = useThree()
  const users = useUsers()
  const held = useRef(new Set<number>())
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'KeyF' && !e.repeat) fly.on = !fly.on; if (e.code === 'KeyR') fly.vy = 6; if (e.code === 'KeyV') fly.vy = -6 }
    const up = (e: KeyboardEvent) => { if (e.code === 'KeyR' || e.code === 'KeyV') fly.vy = 0 }
    addEventListener('keydown', down); addEventListener('keyup', up)
    return () => { removeEventListener('keydown', down); removeEventListener('keyup', up) }
  }, [])
  useBeforePhysicsStep((world) => {
    const f = users.getLocalMovement().position
    world.bodies.forEach((b) => {
      if (!b.isDynamic()) return
      if (!fly.on) { if (held.current.delete(b.handle)) { b.setGravityScale(1, true); b.setLinvel({ x: 0, y: -0.5, z: 0 }, true) } return }
      const p = b.translation()
      if (Math.hypot(p.x - f.x, p.z - f.z) > 0.4 || Math.abs(p.y - f.y) > 2) return
      held.current.add(b.handle); b.setGravityScale(0, true)
      const v = b.linvel()
      if (fly.to) {
        const d = [fly.to[0] - f.x, fly.to[1] - f.y, fly.to[2] - f.z], l = Math.hypot(...d), k = l > 0.05 ? Math.min(fly.speed, l * 6) / l : 0
        b.setLinvel({ x: d[0] * k, y: d[1] * k, z: d[2] * k }, true)
      } else b.setLinvel({ x: v.x, y: fly.vy, z: v.z }, true)
    })
  })
  useFrame(() => { if (fly.face && !cam) { camera.lookAt(...fly.face); camera.updateMatrixWorld() } }, -95)
  return null
}

interface Shared { get: (id: string) => unknown; set: (id: string, value: unknown) => void; keys: () => string[] }

function Readback({ shared, setPresent }: { shared: Shared; setPresent: (v: boolean) => void }) {
  const { scene, camera, gl, advance } = useThree()
  const users = useUsers()
  useEffect(() => {
    ;(window as any).__raid = {
      lab,
      live,
      roster,
      shared,
      apply: (k: Kind) => applyDebuff(k),
      tp: (p: [number, number, number], yaw?: number) => teleportTo(p, yaw),
      raid,
      support,
      gimmickProbe,
      /** 検査用：弱点を叩かずにダメージを足す */
      damage: (key: 'gate' | 'core' | 'eye', amount: number, part?: keyof typeof PARTS) => addDamage(raid.b.fight, key, amount, part),
      barsProbe, PARTS, partMax: (id: keyof typeof PARTS) => partMax(raid.b, id), aim, spots,
      player,
      setCard,
      hurt,
      combatProbe, swing, clashProbe, impactProbe, drill, guideProbe,
      hudProbe, hand, heldProbe, holdCost,
      targets, fly, skyProbe, stageProbe, solidProbe, focusProbe, airMine, airSpots,
      air: { airLeft, airInstances, airMax, ringSpots, whalePose, wallOf, wallAt, bandUpper, breachAt, SKY },
      keyOpen,
      activeInstances,
      consoleLogs,
      devOverrides,
      RULES, cutin, cutProbe, clearCuts, cutArt: useArt, soundProbe, hostAct,
      TIMELINE,
      GIMMICKS,
      /** 人形を出す・消す（消すと「部屋から抜けた」のと同じ） */
      show: (id: string, on: boolean) => { remotes.get(id)!.hidden = !on; bump() },
      myId: () => users.localUser?.id ?? 'local',
      end: (why = 'テスト') => endDebuff(why),
      consent: (v: boolean) => lab.setConsent(v),
      method: (m: 'A' | 'B') => lab.setMethod(m),
      me: () => users.getLocalMovement(),
      clock: { add: (ms: number) => (clockState.offset += ms), now: () => serverClock.now() },
      remote: (to: Partial<Remote>, id = 'remote-a') => Object.assign(remotes.get(id)!, to),
      report,
      setPresent,
      /** Interactable を ID で押す */
      press(id: string) {
        let done: string | false = false
        scene.traverse((o: Object3D) => {
          if (done || o.userData.id !== id || typeof o.userData.onInteract !== 'function') return
          if (o.userData.enabled === false) { done = 'disabled'; return }
          o.userData.onInteract(id)
          done = 'ok'
        })
        return done
      },
      camera,
      cam,
      scene,
      // 固定カメラでのVR配置検査。開発環境にだけ含める。
      ...(cam && params.has('testXR') ? { gl, advance } : {}),
    }
    return () => { delete (window as any).__raid }
  }, [scene, camera, shared, setPresent, users, gl, advance])
  return null
}

function App() {
  const [states, setStates] = useState(() => new Map<string, unknown>())
  const statesRef = useRef(states)
  statesRef.current = states
  const write = (id: string, payload: unknown) => queueMicrotask(() => setStates((m) => new Map(m).set(id, payload)))
  const instanceState = useMemo<InstanceStateContextValue>(() => ({ states, sendState: write }), [states])
  const shared = useMemo<Shared>(() => ({ get: (id) => statesRef.current.get(id), set: write, keys: () => [...statesRef.current.keys()] }), [])
  const [present, setPresent] = useState(true)
  const [ver, setVer] = useState(0)
  bump = () => setVer((v) => v + 1)
  return (
    <XRiftProvider baseUrl="/" instanceStateImplementation={instanceState} serverClockImplementation={serverClock}>
      <DevEnvironment physicsConfig={worldConfig.physics} camera={worldConfig.camera} spawnPosition={[SPAWN[0], SPAWN[1] + 1.6, SPAWN[2]]}>
        {cam && cam.length === 6 && <DevCameraPin pose={cam} />}
        <DevUsers present={present} ver={ver}>
          {present && !Cast && !params.has('vrm2') && REMOTES.map((r) => <RemoteDummy key={r.id} r={r} />)}
          {Cast && <Suspense fallback={null}><Cast /></Suspense>}
          <DevFly />
          {Vrm && <DevAvatars />}
          <World noSpawn />
          <Readback shared={shared} setPresent={setPresent} />
        </DevUsers>
      </DevEnvironment>
    </XRiftProvider>
  )
}

const labName = params.get('lab')
createRoot(rootElement).render(labName ? <Lab name={labName} /> : <App />)
