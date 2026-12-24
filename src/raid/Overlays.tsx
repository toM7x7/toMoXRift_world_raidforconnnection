/**
 * 見え方を変えるデバフと、描くたびに見え方を切り替える仕組み。
 *   ViewHooks   … scene.onBeforeRender / onAfterRender をつなぎ、本画面（main）とそれ以外（鏡など）で別の処理をする
 *   WorldLayer  … このワールドの物をすべて層 5 にも載せる（アバター消失で、本画面をこの層だけにするため）
 *   LoadingVeil … ロード中：目の前を「Now Loading…」でふさぐ
 *   AvatarHide  … アバター消失：本画面を層 5 だけにして、全員のアバターを消す（名前の札だけ出す）
 */
import { Billboard } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useUsers, type User } from '@xrift/world-components'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { Vector3, type Camera, type Group, type Mesh, type Object3D, type Scene, type WebGLRenderer } from 'three'
import { useLab } from './debuffs'
import { drawLines, makeCanvas, textTexture } from './text'

export const WORLD_LAYER = 5
const EYE_BITS = 0b110

type Restore = () => void
export interface ViewHook {
  main?: (cam: Camera) => Restore | void
  other?: (cam: Camera) => Restore | void
}
const hooks = new Set<ViewHook>()
export function addViewHook(h: ViewHook) {
  hooks.add(h)
  return () => {
    hooks.delete(h)
  }
}
/** 検査用: 直近の本画面と鏡の描画で、何がどう見えていたか */
export const viewProbe = { mainCount: 0, otherCount: 0, ghostInMain: null as boolean | null, ghostInOther: null as boolean | null, mainMask: 0 }

type RenderHook = (renderer: WebGLRenderer, scene: Scene, camera: Camera, ...rest: unknown[]) => void

export function ViewHooks() {
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const gl = useThree((s) => s.gl)
  const camRef = useRef(camera)
  camRef.current = camera
  useEffect(() => {
    const prevBefore = scene.onBeforeRender as RenderHook
    const prevAfter = scene.onAfterRender as RenderHook
    const frames: Restore[][] = []
    const isMain = (cam: Camera) => cam === camRef.current || (gl.xr.isPresenting && cam === gl.xr.getCamera())
    const before: RenderHook = function (this: Object3D, renderer, s, cam, ...rest) {
      prevBefore.call(this, renderer, s, cam, ...rest)
      const restores: Restore[] = []
      frames.push(restores)
      const main = isMain(cam)
      if (main) viewProbe.mainCount++
      else viewProbe.otherCount++
      for (const h of hooks) {
        const r = main ? h.main?.(cam) : h.other?.(cam)
        if (r) restores.push(r)
      }
      if (main) viewProbe.mainMask = cam.layers.mask
    }
    const after: RenderHook = function (this: Object3D, renderer, s, cam, ...rest) {
      const restores = frames.pop() ?? []
      for (let i = restores.length - 1; i >= 0; i--) restores[i]()
      prevAfter.call(this, renderer, s, cam, ...rest)
    }
    scene.onBeforeRender = before as Scene['onBeforeRender']
    scene.onAfterRender = after as Scene['onAfterRender']
    return () => {
      if (scene.onBeforeRender === (before as Scene['onBeforeRender'])) scene.onBeforeRender = prevBefore as Scene['onBeforeRender']
      if (scene.onAfterRender === (after as Scene['onAfterRender'])) scene.onAfterRender = prevAfter as Scene['onAfterRender']
    }
  }, [scene, gl])
  return null
}

/** 下の物をすべて層 5 にも載せる（遅れて出る物のため 0.5 秒ごとに見直す） */
export function WorldLayer({ children }: { children: ReactNode }) {
  const root = useRef<Group>(null)
  const t = useRef(0)
  useFrame((_, delta) => {
    t.current -= delta
    if (t.current > 0 || !root.current) return
    t.current = 0.5
    root.current.traverse((o) => o.layers.enable(WORLD_LAYER))
  })
  return <group ref={root}>{children}</group>
}

/** ロード中：カメラの 0.3m 前に板を置いて視界をふさぐ */
export function LoadingVeil() {
  const on = useLab((s) => s.active?.kind === 'loading')
  const active = useLab((s) => s.active)
  const mesh = useRef<Mesh>(null)
  const { gl } = useThree()
  const cv = useMemo(() => makeCanvas(1024, 512), [])
  const fwd = useMemo(() => new Vector3(), [])
  useFrame(({ camera }) => {
    const m = mesh.current
    if (!m || !on || !active) return
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    cam.getWorldPosition(m.position)
    cam.getWorldQuaternion(m.quaternion)
    fwd.set(0, 0, -0.3).applyQuaternion(m.quaternion)
    m.position.add(fwd)
    const now = performance.now()
    const p = Math.min(1, (now - active.start) / (active.until - active.start))
    const { g, tex } = cv
    drawLines(g, 1024, 512, [{ text: `Now Loading${'.'.repeat(1 + (Math.floor(now / 400) % 3))}`, size: 72, bold: true }, { text: '', size: 40 }], '#000')
    g.fillStyle = '#333'
    g.fillRect(212, 330, 600, 24)
    g.fillStyle = '#e0e0e0'
    g.fillRect(212, 330, 600 * p, 24)
    tex.needsUpdate = true
  })
  if (!on) return null
  return (
    <mesh ref={mesh} renderOrder={9999} frustumCulled={false}>
      <planeGeometry args={[2.4, 1.2]} />
      <meshBasicMaterial map={cv.tex} depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

/** アバター消失：本画面の描画のあいだだけ、カメラを層 5（このワールドの物）だけにする */
export function AvatarHide() {
  const on = useLab((s) => s.active?.kind === 'invisible')
  const users = useUsers()
  useEffect(() => {
    if (!on) return
    const narrow = (saved: { cam: Camera; mask: number }[], cam: Camera) => {
      saved.push({ cam, mask: cam.layers.mask })
      cam.layers.mask = (1 << WORLD_LAYER) | (cam.layers.mask & EYE_BITS)
    }
    return addViewHook({
      main: (cam) => {
        const saved: { cam: Camera; mask: number }[] = []
        narrow(saved, cam)
        const sub = (cam as Camera & { cameras?: Camera[] }).cameras
        if (sub) for (const c of sub) narrow(saved, c)
        return () => {
          for (let i = saved.length - 1; i >= 0; i--) saved[i].cam.layers.mask = saved[i].mask
        }
      },
    })
  }, [on])
  if (!on) return null
  return <>{users.remoteUsers.map((u) => <NameTag key={u.id} user={u} />)}</>
}

function NameTag({ user }: { user: User }) {
  const { getMovement, getAvatarHeight } = useUsers()
  const g = useRef<Group>(null)
  const tex = useMemo(() => textTexture(512, 128, [{ text: user.displayName, size: 60, bold: true }], 'rgba(10,12,18,0.7)'), [user.displayName])
  useFrame(() => {
    const m = getMovement(user.id)
    if (!g.current || !m) return
    g.current.position.set(m.position.x, m.position.y + (getAvatarHeight?.(user.id)?.height ?? 1.7) + 0.2, m.position.z)
  })
  return (
    <group ref={g}>
      <Billboard>
        <mesh>
          <planeGeometry args={[0.8, 0.2]} />
          <meshBasicMaterial map={tex} transparent toneMapped={false} />
        </mesh>
      </Billboard>
    </group>
  )
}

/** 自分の案内や被弾表示を、別カメラや鏡のパスから除く。 */
export function LocalView({children}:{children:ReactNode}){
  const ref=useRef<Group>(null)
  useEffect(()=>addViewHook({other:()=>{
    const root=ref.current
    if(!root?.visible)return
    root.visible=false
    return ()=>{root.visible=true}
  }}),[])
  return <group ref={ref}>{children}</group>
}

