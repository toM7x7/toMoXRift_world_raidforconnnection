/**
 * 節目の見せ場。判定・時計・同期には触らない（raid を読むだけ）。
 *   Cage     … 裏切りの前。巨獣を立方体に閉じこめて縮める
 *   Shock    … 本性・鍵の奪還・勝利のときに床を走る輪
 *   Fireworks … 勝ったとき、広場の上に上がる光と、舞い落ちる接続のかけら
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, EdgesGeometry, MathUtils, Object3D, OctahedronGeometry, ShaderMaterial, Vector3, type Group, type InstancedMesh, type Mesh, type PointLight } from 'three'
import { raid } from './director'
import { ease, NOISE, span, TURN, turnT, useStudio, WIN } from './fx'
import { ARENA } from './layout'
import { KEY_IDS } from './rules'

const S = 8.6
/** 檻のいる所（Bosses の Gate が毎コマ書く） */
export const caught = { local: new Vector3(), pos: new Vector3(0, 4.3, -10), yaw: 0 }
function Cage() {
  const g = useRef<Group>(null)
  const mats = useMemo(() => {
    const uniforms = { uTime: { value: 0 }, uShow: { value: 0 }, uHeat: { value: 0 } }
    return {
      uniforms,
      wall: new ShaderMaterial({
        uniforms, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false,
        vertexShader: `varying vec2 vU;varying vec3 vP;void main(){vU=uv;vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `uniform float uTime,uShow,uHeat;varying vec2 vU;varying vec3 vP;${NOISE}
          void main(){
            float y=vP.y+.5; if(y>uShow)discard;
            vec2 q=abs(vU-.5)*2.; float edge=max(q.x,q.y);
            vec2 c=abs(fract(vU*8.)-.5); float line=smoothstep(.44,.5,max(c.x,c.y));
            float on=step(.72,h21(floor(vU*8.)+floor(uTime*7.)*.31));
            float scan=smoothstep(.07,.0,abs(y-uShow))*step(uShow,.999);
            float a=.1+.24*line+.2*on+.75*smoothstep(.9,1.,edge)+scan+uHeat*.6;
            vec3 col=mix(vec3(.12,.85,.9),vec3(.85,1.,1.),smoothstep(.9,1.,edge)*.7+scan+uHeat);
            gl_FragColor=vec4(col,clamp(a,0.,.95));
            #include <colorspace_fragment>
          }`,
      }),
    }
  }, [])
  const geo = useMemo(() => new BoxGeometry(), [])
  const edge = useMemo(() => new EdgesGeometry(geo), [geo])
  useEffect(() => () => { mats.wall.dispose(); geo.dispose(); edge.dispose() }, [mats, geo, edge])
  useFrame(({ clock }) => {
    const t = turnT()
    const on = t !== null && t < TURN.reveal + 320
    g.current!.visible = on
    if (!on) return
    const k = cageScale(t)
    const spin = span(t, TURN.shrink, TURN.gone + 300)
    g.current!.position.copy(caught.pos)
    g.current!.rotation.set(0, caught.yaw + spin * spin * 6.5 + Math.max(0, t - TURN.gone) * 0.0012, 0)
    g.current!.scale.setScalar(S * k)
    mats.uniforms.uTime.value = clock.elapsedTime
    mats.uniforms.uShow.value = ease(span(t, 60, 560)) * 1.001
    mats.uniforms.uHeat.value = span(t, TURN.gone - 200, TURN.gone + 60) * (1 - span(t, TURN.gone + 60, TURN.gone + 500)) + span(t, TURN.reveal, TURN.reveal + 180)
  })
  return (
    <group ref={g} visible={false} name="raid-cage">
      <mesh geometry={geo} material={mats.wall} renderOrder={6} />
      <lineSegments geometry={edge}><lineBasicMaterial color="#d6ffff" toneMapped={false} /></lineSegments>
    </group>
  )
}
/** 檻と巨獣が同じ割合で縮む */
export function cageScale(t: number) {
  const k = 1 - ease(span(t, TURN.shrink, TURN.gone))
  const end = 1 - ease(span(t, TURN.reveal + 120, TURN.reveal + 320))
  return Math.max(0.001, 0.1 + 0.9 * k) * end
}

const waves: { at: number; color: string; x: number; z: number }[] = []
export function shock(color: string, x: number, z: number) {
  waves.push({ at: performance.now(), color, x, z })
  if (waves.length > 3) waves.shift()
}
function Shock() {
  const mesh = useRef<Mesh>(null)
  const light = useRef<PointLight>(null)
  const seen = useMemo(() => ({ turn: -1, done: 0, fight: '', status: '', joined: false }), [])
  const material = useMemo(() => new ShaderMaterial({
    uniforms: { uAge: { value: 9 }, uC: { value: new Color() }, uAt: { value: [0, 0] } },
    transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending,
    vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform float uAge;uniform vec3 uC;uniform vec2 uAt;varying vec3 vW;${NOISE}
            void main(){
              vec2 p=vW.xz-uAt; float r=length(p);
              float f=34.*(1.-pow(1.-uAge/1.7,2.4));
              float n=fbm(p*.7);
              float ring=smoothstep(2.6,0.,abs(r-f))*step(r,f+2.);
              float thin=smoothstep(.22,0.,abs(r-f));
              float trail=smoothstep(f-9.,f,r)*step(r,f)*(.2+.5*n);
              float a=(ring*.5+thin+trail*.55)*(1.-uAge/1.7);
              gl_FragColor=vec4(mix(uC,vec3(1.),thin*.6),a);
              #include <colorspace_fragment>
            }`,
  }), [])
  useEffect(() => () => material.dispose(), [material])
  const { uniforms } = material
  useFrame(() => {
    const { b } = raid
    const t = turnT()
    if (t !== null && seen.turn >= 0 && seen.turn < TURN.reveal && t >= TURN.reveal) shock('#ff2b3f', 0, -10)
    seen.turn = t ?? -1
    const done = KEY_IDS.filter((k) => b.done[k]).length
    if (b.fight === seen.fight && done > seen.done) shock('#3dffb4', 0, -10)
    const joined = b.status === 'won' && raid.now >= b.endS + WIN.keys
    if (b.fight === seen.fight && joined && !seen.joined && raid.now < b.endS + 3000) shock('#fff2a8', 0, -9)
    seen.joined = joined
    Object.assign(seen, { done, fight: b.fight, status: b.status })
    const w = waves[waves.length - 1]
    const age = w ? (performance.now() - w.at) / 1000 : 9
    mesh.current!.visible = age < 1.7
    light.current!.intensity = age < 1.7 ? 260 * (1 - age / 1.7) ** 2 : 0
    if (age >= 1.7) return
    light.current!.color.set(w.color)
    uniforms.uAge.value = age
    uniforms.uC.value.set(w.color)
    uniforms.uAt.value = [w.x, w.z]
  })
  const W = ARENA.x1 - ARENA.x0, D = ARENA.z1 - ARENA.z0, cz = (ARENA.z0 + ARENA.z1) / 2
  return (
    <>
      <pointLight ref={light} position={[0, 4, -7]} distance={34} intensity={0} />
      <mesh ref={mesh} material={material} visible={false} position={[0, 0.07, cz]} rotation-x={-Math.PI / 2} renderOrder={3} raycast={() => {}}>
        <planeGeometry args={[W, D]} />
      </mesh>
    </>
  )
}

const SHELLS = [[-7, 10.5, -11, 0.1], [6.5, 12.6, -13, 0.75], [0, 14.2, -10, 1.35], [-9.5, 13, -7, 2.1], [9.5, 11.2, -8, 2.65], [-2.5, 12.2, -13, 3.4], [4.5, 14, -6, 4.2], [-6, 11.4, -9, 5], [2, 13.2, -12, 5.9], [8, 12.4, -10, 6.8]]
const INKS = ['#8affef', '#ffd46e', '#ff9ad8', '#b9a4ff', '#7dffa8']
function Fireworks() {
  const root = useRef<Group>(null), flakes = useRef<InstancedMesh>(null)
  const material = useMemo(() => new ShaderMaterial({
    uniforms: { uT: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending,
    vertexShader: `attribute vec3 dir,ink;attribute float born;uniform float uT;varying vec3 vC;varying float vA;
            void main(){
              float a=uT-born; vec3 p=position;
              float k=(1.-exp(-2.3*max(0.,a)))/2.3*2.2;
              p+=dir*k; p.y-=.75*max(0.,a)*max(0.,a);
              vC=ink; vA=0.; if(a>=0.)vA=min(1.,.12+a*5.)*pow(max(0.,1.-a/2.3),1.1)*(.75+.25*sin(a*40.+dir.x*9.));
              else if(a>-.55){ p=position; p.y+=a*17.; p.y-=dir.x*.12; vA=.035; vC=vec3(1.,.9,.65); }
              vec4 m=modelViewMatrix*vec4(p,1.);
              gl_PointSize=vA>0.?clamp(210./max(1.,-m.z)*(a<0.?.5:.6+.7*min(1.,a*4.)),3.,18.):0.;
              gl_Position=projectionMatrix*m;
            }`,
    fragmentShader: 'varying vec3 vC;varying float vA;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(mix(vC,vec3(1.),smoothstep(.2,0.,r)*.8),vA*smoothstep(.5,.06,r));}',
  }), [])
  useEffect(() => () => material.dispose(), [material])
  const { uniforms } = material
  const geometry = useMemo(() => {
    const per = 110, n = SHELLS.length * per
    const at = new Float32Array(n * 3), dir = new Float32Array(n * 3), born = new Float32Array(n), col = new Float32Array(n * 3)
    const c = new Color()
    for (let i = 0; i < n; i++) {
      const s = SHELLS[Math.floor(i / per)], j = i % per
      at.set([s[0], s[1], s[2]], i * 3)
      const y = 1 - (2 * (j + 0.5)) / per, a = j * 2.39996, r = Math.sqrt(1 - y * y), v = (j % 5 === 0 ? 2.6 : 4.4) + 1.3 * MathUtils.seededRandom(i + 3)
      dir.set([Math.cos(a) * r * v, y * v, Math.sin(a) * r * v], i * 3)
      born[i] = s[3]
      c.set(INKS[Math.floor(i / per) % INKS.length]).lerp(new Color('#ffffff'), j % 4 === 0 ? 0.7 : 0.1)
      col.set([c.r, c.g, c.b], i * 3)
    }
    return new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)).setAttribute('dir', new BufferAttribute(dir, 3))
      .setAttribute('born', new BufferAttribute(born, 1)).setAttribute('ink', new BufferAttribute(col, 3))
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const N = 150
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => [0, 1, 2, 3].map((k) => MathUtils.seededRandom(i * 13 + k * 71))), [])
  const o = useMemo(() => new Object3D(), [])
  const inked = useRef(false)
  useFrame(() => {
    const { b, now } = raid
    const t = b.status === 'won' ? (now - b.endS - WIN.said) / 1000 : 99
    root.current!.visible = t >= 0 && t < 11
    if (!root.current!.visible) return
    uniforms.uT.value = t
    const m = flakes.current!
    if (!inked.current) {
      const c = new Color()
      seeds.forEach((_, i) => m.setColorAt(i, c.set(INKS[i % INKS.length])))
      m.instanceColor!.needsUpdate = true
      inked.current = true
    }
    seeds.forEach((s, i) => {
      const life = t - s[0] * 2.4
      const y = 11 - life * (1.1 + s[1] * 0.9)
      const sway = Math.sin(t * (1 + s[2]) + s[3] * 6.28)
      o.position.set((s[2] - 0.5) * 26 + sway * 0.7, Math.max(0.03, y), (s[3] - 0.5) * 26 - 1)
      const lying = y <= 0.03
      o.rotation.set(lying ? -Math.PI / 2 : t * 2 + s[0] * 6, lying ? 0 : sway, lying ? s[1] * 6 : t * 1.4)
      o.scale.setScalar(life > 0 ? 0.11 + s[1] * 0.08 : 0.0001)
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.instanceMatrix.needsUpdate = true
  })
  return (
    <group ref={root} visible={false} name="raid-celebration">
      <points geometry={geometry} material={material} frustumCulled={false} raycast={() => {}}>
      </points>
      <instancedMesh ref={flakes} args={[undefined, undefined, N]} frustumCulled={false} raycast={() => {}}>
        <planeGeometry args={[1, 1.4]} />
        <meshBasicMaterial side={DoubleSide} toneMapped={false} />
      </instancedMesh>
    </group>
  )
}

/** 勝ったとき、取り返した 3 つの鍵が左の小世界・球・右の小世界から飛んできて、受付AIの胸に戻る */
const HOMES = [[-10.5, 8.5, -13], [0, 13, -12.5], [10.5, 8.5, -13]], INK3 = ['#ff7a5a', '#c98aff', '#46f0c8']
const TAIL = 7
function Keys() {
  const env = useStudio()
  const root = useRef<Group>(null)
  const gem = useMemo(() => new OctahedronGeometry(1, 0).scale(0.62, 1, 0.62), [])
  useEffect(() => () => gem.dispose(), [gem])
  useFrame(() => {
    const { b, now } = raid
    const t = b.status === 'won' ? (now - b.endS) / 1000 : 99
    root.current!.visible = t >= 0 && t < 1.4
    if (!root.current!.visible) return
    root.current!.children.forEach((g, i) => {
      const [hx, hy, hz] = HOMES[i]
      g.children.forEach((m, j) => {
        const u = span(t - i * 0.12 - j * 0.022, 0.05, 1.08), e = u * u * (3 - 2 * u)
        m.position.set(MathUtils.lerp(hx, 0, e) + Math.sin(e * Math.PI) * (i - 1) * 1.6, MathUtils.lerp(hy, 3.1, e) + Math.sin(e * Math.PI) * 2.6, MathUtils.lerp(hz, -8.7, e) + Math.sin(e * Math.PI) * 3.4)
        const pop = Math.min(1, t * 7) * (1 - span(u, 0.93, 1))
        m.scale.setScalar((j ? 0.42 * (1 - j / TAIL) : 0.78) * pop)
        m.rotation.y = t * 7 + i
      })
    })
  })
  return (
    <group ref={root} visible={false} name="raid-keys">
      {INK3.map((c) => (
        <group key={c}>
          {Array.from({ length: TAIL }, (_, j) => (
            <mesh key={j} geometry={gem} raycast={() => {}}>
              {j ? <meshBasicMaterial color={c} transparent opacity={0.55 * (1 - j / TAIL)} depthWrite={false} toneMapped={false} blending={AdditiveBlending} />
                : <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.7} metalness={0.3} roughness={0.12} flatShading envMap={env} envMapIntensity={1.5} />}
            </mesh>
          ))}
        </group>
      ))}
    </group>
  )
}

export function Show() {
  return <><Cage /><Shock /><Keys /><Fireworks /></>
}
