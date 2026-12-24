import { useFrame } from '@react-three/fiber'
import { useXRift } from '@xrift/world-components'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AdditiveBlending, BufferAttribute, BufferGeometry, Group, MathUtils, Vector3, type Mesh } from 'three'
import { KaijuActor } from './beast/actor'
import type { Acting } from './beast/sculpture'
import { clashProbe } from './Clash'
import { frostDragon } from './beast/frost'
import { loadKaiju } from './beast/model'
import { stormLion } from './beast/storm'
import { raid } from './director'
import { cue, growlOf } from './sound'
import { currentSpecies } from './encounters'
import { activeInstances } from './rules'
import { bodies } from './Focus'
import { spots } from './combat'
import { breakOf } from './parts'
import { shatter } from './Shatter'
import { ease, span } from './fx'
import type { Breakable, BreakId } from './beast/sculpture'
import { BEASTS } from './species'

/**
 * 広場の巨獣。表示は Gate 側で切り替える。溶岩の巨獣の骨組みと皮は
 * items/kaiju の意匠 B に由来。装着・入力・通信・アイテムの機能は読み込まない。
 * 弱点と判定は別コンポーネントなので、読込中や失敗時も進行できる。
 */
/** 口の中の位置。光の押し合いの光線はここから出る */
export const beastMouth = new Vector3()
const aimAt = new Vector3()
export function Beast() {
  const { baseUrl } = useXRift()
  const [actor, setActor] = useState<KaijuActor | null>(null)
  const state = useMemo(() => ({
    last: new Vector3(), current: new Vector3(), eye: new Vector3(), speed: 0, seen: false, roarAt: 0, heard: 0, down: 0, fight: '', broken: { horn: false, armL: false, armR: false },
  }), [])
  const group = useRef<Group>(null)
  const magma = useRef<Group>(null)
  const variants = useMemo(() => ({ frost: frostDragon(), storm: stormLion() }), [])
  const sparks = useRef<Motes | null>(null)
  useEffect(() => () => {
    variants.frost.dispose()
    variants.storm.dispose()
  }, [variants])

  useEffect(() => {
    let live = true
    let loaded: KaijuActor | undefined
    setActor(null)
    loadKaiju(`${baseUrl}kaiju_b.glb.gz`).then(src => {
      if (!live) {
        for (const geo of src.skin.geometries.values()) geo.dispose()
        return
      }
      loaded = new KaijuActor(src)
      setActor(loaded)
    }).catch(() => {
      if (live) console.warn('巨獣のモデルを読み込めず、代替の姿で続行します。')
    })
    return () => {
      live = false
      loaded?.dispose()
    }
  }, [baseUrl])

  /** 壊れた部位を隠して破片にし、残りの部位の場所を攻撃側へ知らせる */
  function wear(parts: Breakable) {
    const { b, now } = raid
    const playing = b.status === 'running' && b.act === 1
    if (state.fight !== b.fight) { state.fight = b.fight; state.broken = { horn: false, armL: false, armR: false } }
    for (const id of ['horn', 'armL', 'armR'] as BreakId[]) {
      const g = parts[id], at = b.status !== 'idle' ? b.broken?.[id] : undefined
      if (at && !state.broken[id]) {
        state.broken[id] = true
        if (now - at < 1500 && playing) { shatter(g, BEASTS[currentSpecies()].color); cue('boom', state.current.x, 5, state.current.z) }
      }
      g.visible = !at
      if (!at && playing) bodies.set(id, g)
      else bodies.delete(id)
      const mesh = g.children[0] as Mesh
      const c = mesh.geometry.boundingSphere!.center
      const s = spots.get(id) ?? new Vector3()
      spots.set(id, s.copy(c))
      // 角は左右の間（顔の上）をねらえばよい
      mesh.updateWorldMatrix(true, false)
      s.applyMatrix4(mesh.matrixWorld)
    }
  }

  // 開発用の固定カメラも実際に描いた位置で詳細度を決めるため、
  // このフレームの移動処理より前に、直前の描画位置を使う。
  useFrame(({ camera }, delta) => {
    const root = group.current
    if (!root) return
    if (!root.parent?.visible) {
      state.seen = false
      return
    }
    root.getWorldPosition(state.current)
    camera.getWorldPosition(state.eye)
    const distance = state.eye.distanceTo(state.current)
    // 監視室・内部層から壁越しに見えない時だけ、骨更新と描画を省く。
    root.visible = !(state.eye.y < 4 && (state.eye.x < -32 || state.eye.x > 38))
    if (!root.visible) {
      state.seen = false
      return
    }
    const { b, now } = raid
    const t = (now % 3600000) / 1000
    const dt = Math.min(0.1, delta)
    const speed = state.seen && dt > 0 ? state.current.distanceTo(state.last) / dt : 0
    state.speed = MathUtils.damp(state.speed, Math.min(2, speed), 7, dt)
    state.last.copy(state.current)
    state.seen = true

    let warning = 0, charge = 0
    if (b.status === 'running' && b.act === 1) {
      // 既存の予告と同じ時刻を使う。判定を発生させる側には手を加えない。
      for (const inst of activeInstances(b, now, 'arena')) {
        if (inst.def.shape.type === 'cast') charge = ease(span(inst.t, 0, 900)) * (1 - span(inst.t, inst.warnMs - 900, inst.warnMs - 500))
        if (inst.t <= inst.warnMs) warning = Math.max(warning, inst.t / inst.warnMs)
        if (inst.t >= inst.warnMs - 980) state.roarAt = now - inst.t + inst.warnMs - 980
      }
    } else {
      state.roarAt = now - (now % 12600)
    }
    const roar = (now - state.roarAt) / 1000
    if (Math.abs(state.roarAt - state.heard) > 400) {
      state.heard = state.roarAt
      if (roar < 0.6) cue(growlOf(currentSpecies()), state.current.x, 5.5, state.current.z, b.status === 'running' ? 1 : 0.4)
    }
    // 足踏み（stress）と光の押し合い
    const act: Acting = { beam: 0, push: 0, stomp: -9, yaw: 0 }
    if (b.status === 'running' && b.act === 1 && !b.clash) for (const inst of activeInstances(b, now, 'arena')) {
      const s = (inst.t - inst.warnMs) / 1000
      if (inst.def.id === 'stress' && s > -1.5 && s < 1.2) act.stomp = s
    }
    if (b.clash && b.status === 'running') {
      act.beam = ease(span(now, b.clash.start + 100, b.clash.start + 750)) * (b.clash.end ? 1 - span(now, b.clash.end + 250, b.clash.end + 800) : 1)
      act.push = MathUtils.clamp((clashProbe.ratio - 0.36) / 0.55, 0, 1)
      const to = root.worldToLocal(aimAt.copy(clashProbe.at))
      act.yaw = MathUtils.clamp(Math.atan2(to.x, Math.max(1, to.z)), -0.7, 0.7)
    }
    const species = currentSpecies()
    if (magma.current) magma.current.visible = species === 'magma'
    if (actor) actor.object.visible = species === 'magma'
    variants.frost.root.visible = species === 'frost'
    variants.storm.root.visible = species === 'storm'
    if (sparks.current) {
      sparks.current.time.value = t
      sparks.current.heat.value = Math.max(warning, roar < 2.4 ? 0.95 : 0.32)
      sparks.current.kind.value = species === 'magma' ? 0 : species === 'frost' ? 1 : 2
    }
    // 倒れている間はうずくまる。起き上がりは最後の 0.7 秒
    const fall = b.act === 1 ? breakOf(b, 'arena', now) : null
    const down = fall ? ease(span(now, fall.at, fall.at + 380)) * (1 - ease(span(now, fall.until - 700, fall.until))) : 0
    if (species !== 'magma') {
      variants[species].drive(t, dt, state.speed, roar, warning, down, charge, act)
      beastMouth.set(0, 0.05, 1).applyMatrix4(variants[species].jaw.matrixWorld)
      wear(variants[species].parts)
      return
    }
    if (!actor) return
    actor.setFar(distance > 32)
    actor.drive(t, dt, state.speed, roar, warning, down, charge, act)
    beastMouth.copy(actor.mouth)
    wear(actor.parts)
  }, -100)

  return (
    <group ref={group} name="raid-beast">
      <group ref={magma}>{actor ? <primitive object={actor.object} /> : <StoneBeast />}</group>
      <primitive object={variants.frost.root} visible={false} />
      <primitive object={variants.storm.root} visible={false} />
      <Embers uniformsRef={sparks} />
      <mesh rotation-x={-Math.PI / 2} position={[0, 0.008, -0.7]} scale={[2.8, 1.88, 1]}>
        <planeGeometry args={[2, 2]} />
        <shaderMaterial transparent depthWrite={false}
          vertexShader={`varying vec2 p; void main(){p=uv-0.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec2 p; void main(){gl_FragColor=vec4(.006,.003,.012,.8*(1.-smoothstep(.06,.5,length(p))));}`} />
      </mesh>
    </group>
  )
}

type Motes = Record<'time' | 'heat' | 'kind', { value: number }>

/** 火の粉、降る氷片と冷気、雷輪から舞い上がる金の粒を1ドローで描く。 */
function Embers({ uniformsRef }: { uniformsRef: React.RefObject<Motes | null> }) {
  const geometry = useMemo(() => {
    const data = new Float32Array(132 * 3)
    for (let i = 0; i < data.length; i++) data[i] = MathUtils.seededRandom(i + 137)
    return new BufferGeometry().setAttribute('position', new BufferAttribute(data, 3))
  }, [])
  const uniforms = useMemo(() => ({ time: { value: 0 }, heat: { value: 0 }, kind: { value: 0 } }), [])
  useEffect(() => {
    uniformsRef.current = uniforms
    return () => {
      uniformsRef.current = null
      geometry.dispose()
    }
  }, [geometry, uniforms, uniformsRef])
  return (
    <points geometry={geometry} frustumCulled={false}>
      <shaderMaterial transparent depthWrite={false} blending={AdditiveBlending} uniforms={uniforms}
        vertexShader={`
          uniform float time,heat,kind;
          varying float a, mode;
          void main() {
            float age=fract(time*(.24+.33*position.x)+position.y);
            float angle=position.z*6.283185;
            float r=1.4+.9*position.x+age*1.7;
            vec3 v=vec3(r*cos(angle)+.23*sin(3.*age+time),3.5+age*(4.+3.*position.z),r*sin(angle)-1.3);
            a=sin(age*3.14159)*(.36+.64*heat);
            float diameter=25.+23.*position.z;
            mode=kind;
            if (kind>.5 && kind<1.5) {
              // 冷気は顎の下から左右に広げ、弱点の正面は空けておく。
              if (position.z<.22) {
                mode=3.;
                v=vec3((.35+2.5*age)*sin(angle*4.5),5.42-age*.73+position.x*.24,1.58+age*1.09);
                a*=.22;
                diameter=330.+410.*age;
              } else {
                v=vec3(5.4*cos(angle)+.5*sin(age*4.),7.9-age*6.3,2.26*sin(angle)-.6);
                diameter=57.+44.*position.z;
                a*=1.32;
              }
            } else if (kind>1.5) {
              v=vec3((2.7+.89*age)*cos(angle),4.+2.6*sin(angle)+age*1.6,position.y*2.65-2.);
              diameter=37.+36.*position.z;
            }
            vec4 mv=modelViewMatrix*vec4(v,1.);
            gl_PointSize=clamp(diameter/max(1.,-mv.z),1.5,mode>2.5?94.:16.);
            gl_Position=projectionMatrix*mv;
          }`}
        fragmentShader={`
          varying float a, mode;
          void main(){
            vec2 q=abs(gl_PointCoord-.5);
            float r=length(q);
            vec3 c=vec3(1.,.47,.085);
            if(mode>2.5) {
              c=vec3(.5,.91,1.);
            } else if(mode>1.5) {
              c=vec3(1.,.82,.36);
              r=min(length(q*vec2(3.,1.)),length(q*vec2(1.,3.)));
            } else if(mode>.5) {
              c=vec3(.45,.96,1.);
              r=q.x*2.2+q.y;
            }
            gl_FragColor=vec4(c,a*(1.-smoothstep(.12,.5,r)));
          }`} />
    </points>
  )
}

/** 通信が遅いときも頭と胴、弱点の前後関係が分かる代替の姿。 */
function StoneBeast() {
  return (
    <group name="raid-beast-standin">
      <mesh position={[0, 3.45, -1.1]} scale={[2.3, 2.9, 1.6]}>
        <icosahedronGeometry args={[1, 1]} />
        <meshStandardMaterial color="#41252c" flatShading />
      </mesh>
      <mesh position={[0, 5.85, 0]} scale={[1.4, 1.15, 1.6]}>
        <dodecahedronGeometry />
        <meshStandardMaterial color="#4f3438" flatShading />
      </mesh>
      {[-1, 1].map(side => (
        <group key={side}>
          <mesh position={[side * 1.1, 1.22, -0.45]} scale={[1, 1.45, 1.25]}>
            <dodecahedronGeometry />
            <meshStandardMaterial color="#392534" flatShading />
          </mesh>
          <mesh position={[side * 2.07, 3.6, -0.1]} rotation-z={side * 0.25} scale={[0.86, 1.85, 1]}>
            <dodecahedronGeometry />
            <meshStandardMaterial color="#422f37" flatShading />
          </mesh>
          <mesh position={[side * 0.87, 6.84, -0.38]} rotation-z={-side * 0.38}>
            <coneGeometry args={[0.45, 1.85, 5]} />
            <meshStandardMaterial color="#e48d51" />
          </mesh>
          <mesh position={[side * 0.53, 5.99, 1.18]} rotation-z={side * 0.33}>
            <boxGeometry args={[0.55, 0.17, 0.21]} />
            <meshBasicMaterial color="#ff8f29" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
