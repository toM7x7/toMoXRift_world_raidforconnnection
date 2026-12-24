/** 物を 1 つずつ作り込むための撮影台（?lab=名前。開発専用）。scripts/lab.mjs が撮る */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { KaijuActor } from './raid/beast/actor'
import { frostDragon } from './raid/beast/frost'
import { REST } from './raid/beast/sculpture'
import { loadKaiju } from './raid/beast/model'
import { stormLion } from './raid/beast/storm'
import { Judge } from './raid/Judge'
import { shatter, Shatters } from './raid/Shatter'
import { Sky } from './Sky'
import { NezAwas, type Mood } from './raid/Host'
import { Whale } from './raid/Whale'
import { build as buildAlly, traits } from './raid/Companions'
import type { Ally } from './raid/support'
import { DoubleSide, type PerspectiveCamera } from 'three'

/** カットイン用の切り抜き（?cut=ふちの色）。空と床を消し、うしろから色の光を当てる */
const cut = new URLSearchParams(location.search).get('cut')
const state = { ally: 'raika', wing: 0, shut: 1, yaw: 0, tilt: 0, hostile: 0, glitch: 0, talk: false, sad: false, t: 0, species: 'magma', down: 0, warn: 0, roar: -1, broken: '', burst: '', lift: 0, slam: 0, point: 0, sweep: 0, calm: 0, glow: 0, charge: 0, gate: 0, core: 0, eye: 0, beam: 0, push: 0, stomp: -9 }
type AnyActor = ReturnType<typeof frostDragon> | KaijuActor
function BeastLab() {
  const [all, setAll] = useState<Record<string, AnyActor> | null>(null)
  useEffect(() => { void loadKaiju('/kaiju_b.glb.gz').then((s) => setAll({ magma: new KaijuActor(s), frost: frostDragon(), storm: stormLion() })) }, [])
  useFrame(({ clock }, dt) => {
    if (!all) return
    ;(window as any).__lab.ready = true
    for (const [k, a] of Object.entries(all)) {
      const o = a instanceof KaijuActor ? a.object : a.root
      o.visible = k === state.species
      if (!o.visible) continue
      a.drive(clock.elapsedTime, dt, 0, state.roar, state.warn, state.down, state.charge, { ...REST, beam: state.beam, push: state.push, stomp: state.stomp })
      for (const id of ['horn', 'armL', 'armR'] as const) {
        if (state.burst === id) { state.burst = ''; state.broken += id; shatter(a.parts[id], '#ff8a4a') }
        a.parts[id].visible = !state.broken.includes(id)
      }
    }
  })
  return <>{all && Object.entries(all).map(([k, a]) => <primitive key={k} object={a instanceof KaijuActor ? a.object : a.root} />)}<Shatters /></>
}
function AllyLab() {
  const [parts] = useState(() => Object.fromEntries((['mint', 'shell', 'raika'] as const).map((id) => [id, buildAlly(id)])) as Record<Ally, ReturnType<typeof buildAlly>>)
  const [, tick] = useState(0)
  useFrame(() => { (window as any).__lab.ready = true; tick((n) => n + 1) })
  const id = state.ally as Ally, p = parts[id], [x, y, z] = traits[id].shoulder
  const paint = <meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} />
  return (
    <group rotation={[0, state.yaw, state.tilt]}>
      <mesh geometry={p.body}>{paint}</mesh>
      <mesh geometry={p.eyes} scale-y={state.shut}>{paint}</mesh>
      {([-1, 1] as const).map((s) => <group key={s} position={[s * x, y, z]} rotation={[-0.12, s * 0.2, s * state.wing]}><mesh geometry={p.wing} scale-x={s}>{paint}</mesh></group>)}
    </group>
  )
}
function Bridge() {
  const { camera, scene, gl } = useThree()
  useEffect(() => {
    ;(window as any).__lab = {
      state, scene, gl,
      cam: (p: number[]) => { camera.position.set(p[0], p[1], p[2]); camera.lookAt(p[3], p[4], p[5]); if (p[7]) camera.rotateZ(p[7]); if (p[6]) { (camera as PerspectiveCamera).fov = p[6]; camera.updateProjectionMatrix() } camera.updateMatrixWorld() },
    }
  }, [camera, scene, gl])
  return null
}
export function Lab({ name }: { name: string }) {
  return (
    <Canvas shadows camera={{ fov: 50, position: [0, 3, 10] }} style={{ position: 'fixed', inset: 0 }} gl={{ preserveDrawingBuffer: true }}>
      <Bridge />
      {cut ? null : name === 'whale' ? <color attach="background" args={['#7fb8e8']} /> : <Sky />}
      {cut && <>
        <directionalLight position={[-7, 9, -9]} color={'#' + cut} intensity={9} />
        <directionalLight position={[9, 5, -8]} color={'#' + cut} intensity={6} />
        <directionalLight position={[-5, 6, 9]} color="#fff1e0" intensity={Number(new URLSearchParams(location.search).get('key') ?? 0)} />
      </>}
      <hemisphereLight args={['#c8dcff', '#997681', cut ? 0.75 : 1.35]} />
      <directionalLight position={[6, 14, 10]} color="#ffe5ca" intensity={1.6} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={10} shadow-camera-bottom={-4} shadow-normalBias={0.04} />
      {name === 'whale' && <Whale drive={(w, dt) => { w.t += dt; w.amp = state.warn || 1; w.down = state.down; w.gone = [state.broken.includes('0'), state.broken.includes('1'), state.broken.includes('2')] }} />}
      {name !== 'whale' && !cut && <mesh rotation-x={-Math.PI / 2} receiveShadow><planeGeometry args={[40, 40]} /><meshStandardMaterial color="#1b2b4c" /></mesh>}
      {name === 'ally' && <AllyLab />}
      {name === 'beast' && <BeastLab />}
      {name === 'judge' && <><Judge drive={(p) => { Object.assign(p, { lift: state.lift, slam: state.slam, point: state.point, sweep: state.sweep, down: state.down, calm: state.calm, glow: state.glow, gone: { mask: state.broken.includes('mask'), gavel: state.broken.includes('gavel'), scale: state.broken.includes('scale') } }) }} spots={(id, _at, g) => { if (state.burst === id) { state.burst = ''; shatter(g, '#ff8df0'); state.broken += id } }} /><Shatters /></>}
      {name === 'host' && <Shatters />}
      {name === 'host' && <NezAwas loot mood={(m: Mood) => Object.assign(m, { hostile: state.hostile, glitch: state.glitch, talk: state.talk, sad: state.sad, down: state.down, charge: state.charge, loot: { gate: state.gate, core: state.core, eye: state.eye } })} />}
    </Canvas>
  )
}
