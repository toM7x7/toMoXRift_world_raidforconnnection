/**
 * ギミックのエンジン。content.ts の GIMMICKS（形・予告・効果）と TIMELINE（いつ出すか）を読んで、
 * どのギミックも同じ型で回す：**予告（warnMs まで）→ 判定（warnMs の瞬間）→ 効果（当たった人に hit）**。
 *
 *   形（shape）ごとに「描き方」と「当たりの決め方」を1つずつ持つ。新しい形を足すときはここに部品を1つ。
 *   judge が self のものは各自が自分の分を決めて自分にかける（通信なし）。
 *   的を選ぶ形（target）は、まとめ役が選んで試合の欄（picks）に書く。全員が同じ人を見る。
 *   leader のもの（同時ジャンプ、帯域シェア、二段階認証）は、まとめ役が結果を書く。
 */
import { Billboard } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useUsers } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import { Color, ConeGeometry, CylinderGeometry, DoubleSide, ShaderMaterial, TorusGeometry, type Group, type Mesh, type MeshBasicMaterial } from 'three'
import { NOISE } from './fx'
import type { Layer } from './content'
import { commitPick, once, raid, resultOf, submitResult } from './director'
import { CORE_AT, FIELD, type Room } from './layout'
import { applyEffect, me, say } from './player'
import { activeInstances, hash, RULES, type Instance } from './rules'
import { report, roster } from './sync'
import { textTexture } from './text'
import { NetworkWarnings } from './NetworkWarnings'
import { blast, omenGeometry, omenMaterial, setOmen, type Element } from './Blast'
import { BEASTS, speciesOf } from './species'
import { cue } from './sound'
import { shock } from './Show'
import { targets } from './combat'

const LAYERS: Layer[] = ['arena', 'inner', 'meta', 'all']
const ROOMS: Room[] = ['arena', 'inner', 'meta']
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

export interface Who { id: string; self: boolean; name: string; x: number; y: number; z: number; jumping: boolean; vy: number }
/** その層にいる参加者（自分を含む）。'all' は 3 つの層ぜんぶ */
export function peopleIn(layer: Layer): Who[] {
  return raid.present.filter((p) => !raid.downIds.has(p.id) && (layer === 'all' || p.room === layer))
}
/** 自分がその層にいて、効果を受けられるか */
const mineIn = (layer: Layer) => raid.member && (layer === 'all' ? raid.myRoom !== null : raid.myRoom === layer)

/** 検査用：いま出ている円など */
export const gimmickProbe = { circles: [] as { key: string; x: number; z: number; r: number }[], sweep: null as null | { z: number; gapX: number; gap: number } }

/** 円の中心（全員同じ）。床の範囲の中から、種で決める */
export function circleSpots(inst: Instance, room: Room, r: number, count: number) {
  const f = FIELD[room]
  return Array.from({ length: count }, (_, k) => ({
    x: f.x0 + r + (((inst.seed >>> (4 + k * 7)) % 1000) / 1000) * Math.max(0, f.x1 - f.x0 - 2 * r),
    z: f.z0 + r + (((inst.seed >>> (11 + k * 5)) % 1000) / 1000) * Math.max(0, f.z1 - f.z0 - 2 * r),
  }))
}

export function Gimmicks() {
  return (
    <group>
      {ROOMS.map((room) => (
        <LayerRunner key={room} layer={room} />
      ))}
      <LayerRunner layer="all" />
      <Pickers />
      {ROOMS.map((room) => <NetworkWarnings key={room} room={room} />)}
    </group>
  )
}

/** 1つの層のギミックを、形ごとの部品で描いて判定する */
function LayerRunner({ layer }: { layer: Layer }) {
  const room: Room = layer === 'all' ? 'arena' : layer
  return (
    <group>
      <CircleShape layer={layer} room={room} />
      <TargetShape layer={layer} />
      <SpreadShape layer={layer} />
      <PairShape layer={layer} room={room} />
      <SweepShape layer={layer} room={room} />
      {layer === 'arena' && <ShellShape />}
      <EveryoneShape layer={layer} />
      <CastShape layer={layer} />
      <JumpShape layer={layer} />
    </group>
  )
}
const instOf = (layer: Layer, type: string) => (raid.b.status === 'running' ? activeInstances(raid.b, raid.now, layer).filter((i) => i.def.shape.type === type) : [])

/** 幕1は、受付が巨獣からの避難を手伝うふりをする。 */
const evacuation: Record<string, string> = {
  stress: '巨獣の足踏みです。円の外へ',
  freeze: '瓦礫にご注意ください。円の外へ',
  spread: '巻き込まれます！ 隣の方と離れて',
  shinsa: 'カードの安全確認にご協力ください',
  yomikomi: '避難経路を読み込んでいます',
  saiteki: '足元にご注意ください。円の外へ',
}
/** 予告のあいだ、手元の帯に告知を出す（自分がいる層のものだけ） */
function announce(inst: Instance) {
  if (!mineIn(inst.layer) || inst.t >= inst.warnMs) return
  // 秒数は吹き出しの丸だけに出す（2 か所に出すと合わなくなる）
  if (raid.b.act === 1) return say(`受付AI「${evacuation[inst.def.id] ?? inst.def.say}」`, 300)
  say(`nez-awas「${inst.def.say}」　${inst.def.name}`, 300)
}

// ───────── 円 ─────────
/** 巨獣の技は巨獣の属性、受付AIの技は赤いデータ、固まる技は氷 */
function circleElement(): Element {
  // 避ける円は赤で統一。青にするのは氷の巨獣だけ
  if (raid.b.act !== 1) return 'data'
  const s = speciesOf(raid.b.species)
  return s === 'magma' ? 'lava' : s === 'frost' ? 'ice' : 'lava'
}
function CircleShape({ layer, room }: { layer: Layer; room: Room }) {
  const rings = useRef<(Group | null)[]>([])
  const label = useMemo(() => new Map<string, ReturnType<typeof textTexture>>(), [])
  const omens = useMemo(() => [0, 1, 2, 3].map(omenMaterial), [])
  useEffect(() => () => { omens.forEach((m) => m.dispose()); label.forEach((t) => t.dispose()) }, [omens, label])
  useFrame(({ clock }) => {
    const list = instOf(layer, 'circle')
    const spots: { inst: Instance; x: number; z: number; r: number }[] = []
    for (const inst of list) {
      const s = inst.def.shape as { r: number; count?: number; countAt5?: number }
      const count = raid.n >= 5 ? (s.countAt5 ?? s.count ?? 1) : (s.count ?? 1)
      for (const c of circleSpots(inst, room, s.r, count)) spots.push({ inst, ...c, r: s.r })
      announce(inst)
      if (inst.t >= inst.warnMs) once(inst.key, () => {
        // 見た目は全員に。遅れて入った人には、過ぎた技を出さない
        if (inst.t < inst.warnMs + 600) for (const c of spots) if (c.inst === inst) { blast(c.x, c.z, c.r, circleElement()); cue('boom', c.x, 1, c.z) }
        const m = raid.everyone.find((p) => p.self)
        if (!m || !mineIn(layer)) return
        if (spots.some((c) => c.inst === inst && dist(m, c) < c.r)) applyEffect(inst.def.hit, inst.def.name)
      })
    }
    if (layer === 'arena' || layer === 'inner') gimmickProbe.circles = [...gimmickProbe.circles.filter((c) => !c.key.includes(`:${layer}:`)), ...spots.map((c) => ({ key: c.inst.key, x: c.x, z: c.z, r: c.r }))]
    rings.current.forEach((g, k) => {
      if (!g) return
      const c = spots[k]
      g.visible = !!c && c.inst.t < c.inst.warnMs
      if (!g.visible) return
      g.position.set(c.x, 0.045 + k * 0.002, c.z)
      setOmen(omens[k], circleElement(), Math.min(1, c.inst.t / c.inst.warnMs), c.r, clock.elapsedTime)
      ;(g.children[0] as Mesh).scale.setScalar(c.r)
      const name = raid.b.act === 1 && c.inst.def.id === 'stress' ? BEASTS[speciesOf(raid.b.species)].move : c.inst.def.name
      let tex = label.get(name)
      if (!tex) {
        tex = textTexture(512, 128, [{ text: name, size: 78, color: '#fff6e8', bold: true }], null)
        label.set(name, tex)
      }
      const mat = (g.children[1] as Mesh).material as MeshBasicMaterial
      if (mat.map !== tex) { mat.map = tex; mat.needsUpdate = true }
    })
  })
  return (
    <>
      {[0, 1, 2, 3].map((k) => (
        <group key={k} ref={(g) => { rings.current[k] = g }} visible={false} name="raid-omen">
          <mesh geometry={omenGeometry} material={omens[k]} renderOrder={1} raycast={() => {}} />
          <mesh rotation-x={-Math.PI / 2} position={[0, 0.012, 0]} renderOrder={2} raycast={() => {}}>
            <planeGeometry args={[2.6, 0.65]} />
            <meshBasicMaterial transparent depthWrite={false} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </>
  )
}

// ───────── 的（まとめ役が選ぶ） ─────────
/** まとめ役が、的を選ぶギミックの的を1回だけ選んで書く */
function Pickers() {
  useFrame(() => {
    if (!raid.amLeader || raid.b.status !== 'running') return
    for (const layer of LAYERS) {
      for (const inst of instOf(layer, 'target')) {
        if (raid.b.picks[inst.key] !== undefined) continue
        const ppl = peopleIn(layer).filter((p) => !raid.downIds.has(p.id))
        const shape = inst.def.shape as { pick: 'random' | 'nearest' }
        let id = ''
        if (ppl.length) {
          if (shape.pick === 'nearest') id = [...ppl].sort((a, b) => dist(a, { x: CORE_AT[0], z: CORE_AT[2] }) - dist(b, { x: CORE_AT[0], z: CORE_AT[2] }))[0].id
          else id = ppl[inst.seed % ppl.length].id
        }
        commitPick(inst.key, id)
      }
    }
  })
  return null
}
const arrowGeo = new ConeGeometry(0.2, 0.36, 4)
const bracketGeo = new TorusGeometry(0.6, 0.032, 6, 14, Math.PI / 3.2)
function TargetShape({ layer }: { layer: Layer }) {
  const marks = useRef<(Group | null)[]>([])
  const { getAvatarHeight, getLocalAvatarHeight } = useUsers()
  useFrame(({ camera }) => {
    const list = instOf(layer, 'target')
    list.forEach((inst) => {
      announce(inst)
      const target = raid.b.picks[inst.key]
      if (inst.t >= inst.warnMs && target !== undefined) once(inst.key, () => {
        if (target === raid.myId && mineIn(layer)) applyEffect(inst.def.hit, inst.def.name, { shield: inst.def.id === 'banAll' })
      })
      if (target === raid.myId && inst.t < inst.warnMs && raid.b.act !== 1) say(`あなたが狙われている：${inst.def.name}`, 300)
    })
    marks.current.forEach((g, k) => {
      if (!g) return
      const inst = list[k]
      const p = inst && raid.everyone.find((q) => q.id === raid.b.picks[inst.key])
      g.visible = !!p && inst.t < inst.totalMs
      if (!p) return
      const h = (p.self ? getLocalAvatarHeight?.()?.height : getAvatarHeight?.(p.id)?.height) ?? 1.7
      // 頭上の矢じりと、時間とともに体をはさんで締まっていく輪
      const q = Math.min(1, inst.t / inst.warnMs)
      g.position.set(p.x, p.y, p.z)
      const [tip, ring, floor] = g.children
      tip.position.y = h + 0.55 + 0.32 * (1 - q) + 0.07 * Math.sin(inst.t * 0.012)
      tip.rotation.y = inst.t * 0.003
      ring.position.y = h * (1.15 - 0.6 * q)
      ring.rotation.y = -inst.t * 0.0024
      ring.scale.setScalar(1.35 - 0.6 * q)
      floor.scale.setScalar(1.35 - 0.6 * q)
      const on = q < 0.7 || Math.floor(inst.t / 90) % 2 === 0
      // 自分が的の一人称では、頭のまわりの印は隠して足元の輪だけにする
      const near = Math.hypot(camera.position.x - p.x, camera.position.z - p.z) < 1.3
      ring.visible = on && !near && inst.t < inst.warnMs
      tip.visible = !near
    })
  })
  return (
    <>
      {[0, 1].map((k) => (
        <group key={k} ref={(g) => { marks.current[k] = g }} visible={false}>
          <group>
            <mesh rotation-x={Math.PI} geometry={arrowGeo}><meshStandardMaterial color="#ff4a3a" emissive="#ff2a1a" emissiveIntensity={0.7} flatShading toneMapped={false} /></mesh>
            <mesh rotation-x={Math.PI} geometry={arrowGeo} scale={0.62} position-y={0.36}><meshBasicMaterial color="#ffd2b0" toneMapped={false} /></mesh>
          </group>
          <group>
            {[0, 1, 2, 3].map((i) => <mesh key={i} rotation={[Math.PI / 2, 0, (i * Math.PI) / 2]} geometry={bracketGeo}><meshBasicMaterial color="#ff5a45" toneMapped={false} /></mesh>)}
          </group>
          <mesh rotation-x={-Math.PI / 2} position-y={0.05}><ringGeometry args={[0.56, 0.62, 40]} /><meshBasicMaterial color="#ff5a45" transparent opacity={0.75} depthWrite={false} toneMapped={false} /></mesh>
        </group>
      ))}
    </>
  )
}

// ───────── その層の全員 ─────────
function EveryoneShape({ layer }: { layer: Layer }) {
  useFrame(() => {
    for (const inst of instOf(layer, 'everyone')) {
      announce(inst)
      if (inst.t >= inst.warnMs) once(inst.key, () => {
        if (mineIn(layer)) applyEffect(inst.def.hit, inst.def.name)
      })
    }
  })
  return null
}

// ───────── 詠唱（止めるかどうかはまとめ役が director.tsx で決める） ─────────
const gather = (wall: boolean) => new ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, premultipliedAlpha: true, side: DoubleSide, uniforms: { uC: { value: new Color() }, uH: { value: new Color() }, uT: { value: 0 }, uK: { value: 0 } },
  vertexShader: 'varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 uC,uH;uniform float uT,uK;varying vec2 p;
    float h(float n){return fract(sin(n*91.7)*4375.5);}
    void main(){float v=0.;
    ${wall ? `for(int i=0;i<2;i++){float n=i==0?46.:71.;float c=floor(p.x*n),f=fract(p.x*n)-.5;float s=h(c+float(i)*37.);float y=fract(p.y*(.6+.5*s)-uT*(.5+.9*s)*(1.+uK)+s*7.);v+=smoothstep(.36,.0,abs(f))*pow(y,6.)*step(.45,s);}
      v*=smoothstep(0.,.05,p.y)*pow(1.-p.y,1.4)*(.35+uK);`
    : `vec2 q=p*2.-1.;float r=length(q);if(r>1.)discard;float a=atan(q.y,q.x)/6.2832+.5;
      for(int i=0;i<2;i++){float n=i==0?58.:83.;float c=floor(a*n),f=fract(a*n)-.5;float s=h(c+float(i)*19.);float y=fract(r*(.8+.6*s)+uT*(.7+s)*(1.+uK)+s*5.);v+=smoothstep(.42,.05,abs(f))*pow(1.-y,5.)*step(.35,s);}
      v*=smoothstep(1.,.75,r)*smoothstep(.12,.3,r)*(.4+uK);float e=fract(r*1.6+uT*.9);v+=.35*smoothstep(.93,1.,e)*(1.-r)*(.5+uK);`}
    v=clamp(v,0.,1.);gl_FragColor=vec4(mix(uC,uH,v*v),1.);
    #include <colorspace_fragment>
    gl_FragColor=vec4(gl_FragColor.rgb*v,v*.8);
  }`,
})
/** 溜めの光：ふちの色と芯の色。地の青に負けないよう、薄めずに重ねる */
const CHARGE = { magma: ['#ff4a0c', '#ffd27a'], frost: ['#35c8ff', '#f0ffff'], storm: ['#ffb400', '#fffbd0'], judge: ['#e23cff', '#ffe0fb'], host: ['#ff2b1c', '#ffc2a0'] } as const
function CastShape({ layer }: { layer: Layer }) {
  const fx = useRef<Group>(null)
  const mats = useMemo(() => [gather(false), gather(true)], [])
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats])
  useFrame(({ clock }) => {
    const on = instOf(layer, 'cast').find((i) => i.t < i.warnMs + 200), at0 = targets.get(layer === 'inner' ? 'core' : 'gate')?.center
    fx.current!.visible = !!on && !!at0
    if (on && at0) {
      fx.current!.position.set(at0.x, 0.05, at0.z)
      const k = Math.min(1, on.t / on.warnMs), [c, hot] = CHARGE[layer === 'inner' ? 'judge' : raid.b.act === 1 ? speciesOf(raid.b.species) : 'host']
      for (const m of mats) { m.uniforms.uC.value.set(c); m.uniforms.uH.value.set(hot); m.uniforms.uT.value = clock.elapsedTime % 600; m.uniforms.uK.value = k }
    }
    for (const inst of instOf(layer, 'cast')) {
      announce(inst)
      // 止めた知らせが遅れて届く分だけ待ってから当てる
      if (inst.t >= inst.warnMs + 350) once(inst.key, () => {
        const at = targets.get(layer === 'inner' ? 'core' : 'gate')?.center
        if (at && inst.t < inst.warnMs + 1000) { shock(layer === 'inner' ? '#ff8df0' : raid.b.act === 1 ? BEASTS[speciesOf(raid.b.species)].color : '#ff4a4a', at.x, at.z); cue('boom', at.x, 2, at.z) }
        if (mineIn(layer)) applyEffect(inst.def.hit, inst.def.name, { shield: true })
      })
    }
  })
  return <group ref={fx} visible={false}>
    <mesh rotation-x={-Math.PI / 2} material={mats[0]} raycast={() => {}}><circleGeometry args={[7.5, 64]} /></mesh>
    <mesh position-y={3.6} material={mats[1]} raycast={() => {}}><cylinderGeometry args={[3.1, 3.9, 7.2, 64, 1, true]} /></mesh>
  </group>
}

// ───────── 散開 ─────────
const soloDisc = () => new ShaderMaterial({
  transparent: true, depthWrite: false, toneMapped: false, uniforms: { uC: { value: new Color('#5ad1ff') }, uT: { value: 0 }, uP: { value: 0 } },
  vertexShader: 'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 uC;uniform float uT,uP;varying vec2 p;void main(){
    float r=length(p);if(r>1.)discard;float a=atan(p.y,p.x);
    float rim=smoothstep(.93,.95,r)*step(.18,fract(a*2.5465+uT*.35));
    float fill=.1+.2*smoothstep(.2,1.,r);float t=smoothstep(.03,0.,abs(r-uP));
    gl_FragColor=vec4(mix(uC,vec3(1.),t*.6),max(rim,max(fill,t*.8)));
    #include <colorspace_fragment>
  }`,
})
function SpreadShape({ layer }: { layer: Layer }) {
  const mats = useMemo(() => Array.from({ length: RULES.maxMembers }, soloDisc), [])
  const rings = useRef<(Mesh | null)[]>([])
  useFrame(() => {
    const inst = instOf(layer, 'spread')[0]
    const ppl = inst ? peopleIn(layer) : []
    const r = inst ? (inst.def.shape as { r: number }).r : 1
    rings.current.forEach((m, k) => {
      if (!m) return
      const p = ppl[k]
      m.visible = !!inst && !!p
      if (!inst || !p) return
      m.scale.setScalar(r)
      m.position.set(p.x, p.y + 0.03 + k * 0.003, p.z)
      const u = (m.material as ShaderMaterial).uniforms
      u.uC.value.set(ppl.some((q) => q !== p && dist(p, q) < r * 2) ? '#ff5a45' : '#5ad1ff')
      u.uT.value = inst.t / 1000
      u.uP.value = Math.min(1, inst.t / inst.warnMs)
    })
    if (!inst) return
    announce(inst)
    if (inst.t >= inst.warnMs) once(inst.key, () => {
      const m = ppl.find((p) => p.self)
      if (m && mineIn(layer) && ppl.some((q) => !q.self && dist(m, q) < r * 2)) applyEffect(inst.def.hit, inst.def.name)
    })
  })
  return (
    <>
      {Array.from({ length: RULES.maxMembers }, (_, k) => (
        <mesh key={k} ref={(m) => { rings.current[k] = m }} rotation-x={-Math.PI / 2} visible={false} material={mats[k]}>
          <planeGeometry args={[2, 2]} />
        </mesh>
      ))}
    </>
  )
}

// ───────── 2人を結ぶ線 ─────────
const cordGeo = new CylinderGeometry(0.055, 0.055, 1, 10, 32, true).rotateX(Math.PI / 2)
function PairShape({ layer, room }: { layer: Layer; room: Room }) {
  const line = useRef<Mesh>(null)
  const anchor = useRef<Mesh>(null)
  const cord = useMemo(() => ({ uC: { value: new Color('#ff5a45') }, uL: { value: 1 }, uT: { value: 0 } }), [])
  const f = FIELD[room]
  const pole = useMemo(() => ({ x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2, name: '柱' }), [f])
  useFrame(() => {
    const inst = instOf(layer, 'pair')[0]
    const m = line.current
    const ppl = inst ? peopleIn(layer) : []
    // 相手がいない時だけ、結合先の柱を線と一緒に出す。
    if (anchor.current) anchor.current.visible = ppl.length === 1
    if (!m) return
    if (!inst || !ppl.length) {
      m.visible = false
      return
    }
    const len = (inst.def.shape as { len: number }).len
    const a = ppl[inst.seed % ppl.length]
    const rest = ppl.filter((p) => p !== a)
    const b: { x: number; z: number; self?: boolean; name: string } = rest.length ? rest[(inst.seed >>> 8) % rest.length] : pole
    const d = dist(a, b)
    m.visible = true
    m.position.set((a.x + b.x) / 2, 1.2, (a.z + b.z) / 2)
    m.scale.set(1, 1, Math.max(0.01, d))
    m.lookAt(b.x, 1.2, b.z)
    const u = (m.material as ShaderMaterial).uniforms
    u.uC.value.set(d >= len ? '#4dffa0' : '#ff5a45')
    u.uL.value = d
    u.uT.value = inst.t / 1000
    if ((a.self || b.self) && inst.t < inst.warnMs) say(`${inst.def.name}：${a.name} と ${b.name} は ${len}m はなれる（いま ${d.toFixed(1)}m）`, 300)
    if (inst.t >= inst.warnMs) once(inst.key, () => {
      if ((a.self || b.self) && d < len && mineIn(layer)) applyEffect(inst.def.hit, inst.def.name)
    })
  })
  return (
    <>
      <mesh ref={line} visible={false}>
        <primitive object={cordGeo} attach="geometry" />
        <shaderMaterial transparent depthWrite={false} toneMapped={false} uniforms={cord}
          vertexShader={`uniform float uL,uT;varying float s;varying vec3 vN,vV;void main(){s=(position.z+.5)*uL;
            float k=sin(3.14159*(position.z+.5));vec3 p=position;p.y+=k*(.05*sin(s*3.-uT*9.)-.12);
            vec4 v=modelViewMatrix*vec4(p,1.);vN=normalMatrix*normal;vV=-v.xyz;gl_Position=projectionMatrix*v;}`}
          fragmentShader={`uniform vec3 uC;uniform float uT;varying float s;varying vec3 vN,vV;void main(){
            float f=abs(dot(normalize(vN),normalize(vV)));float d=smoothstep(.35,.5,abs(fract(s*1.4-uT*2.2)-.5));
            gl_FragColor=vec4(mix(uC,vec3(1.),f*f*.6+d*.4),.45+.55*max(f,d));
            #include <colorspace_fragment>
          }`} />
      </mesh>
      {layer !== 'all' && (
        <mesh ref={anchor} visible={false} position={[pole.x, 1, pole.z]}>
          <cylinderGeometry args={[0.1, 0.1, 2, 12]} />
          <meshBasicMaterial color="#ffcf74" toneMapped={false} />
        </mesh>
      )}
    </>
  )
}

// ───────── 掃除線 ─────────
/** 掃除の壁：足元がいちばん明るい光の幕。床：緑が通り道、桃色の矢が進む向き */
function sweepMaterials() {
  const curtain = new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, uniforms: { uT: { value: 0 } },
    vertexShader: 'varying vec3 w;varying float y;void main(){y=position.y/3.4+.5;vec3 q=position;q.y+=1.7;vec4 p=modelMatrix*vec4(q,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
    fragmentShader: `uniform float uT;varying vec3 w;varying float y;${NOISE}
      void main(){
        float col=floor(w.x*5.);float sp=1.+2.*h21(vec2(col,1.));
        float bit=step(.5,h21(vec2(col,floor(w.y*6.+uT*sp*5.))))*step(.1,fract(w.x*5.))*step(.12,fract(w.y*6.+uT*sp*5.));
        float foot=smoothstep(.09,.0,y);
        float haze=pow(1.-y,1.6)*.6;
        // 上端は粒がほどけて消える
        float top=smoothstep(1.,.62,y+.34*h21(vec2(col,floor(w.y*6.+uT*sp*5.)))); float a=(haze+bit*.5*(1.-y*.75)+foot)*top;
        vec3 c=mix(vec3(1.,.13,.42),vec3(1.,.75,.88),max(foot,bit*.35));
        gl_FragColor=vec4(c,clamp(a,0.,.95));
        #include <colorspace_fragment>
      }`,
  })
  const lane = new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: { uT: { value: 0 }, uGap: { value: [0, 1] }, uFront: { value: 0 } },
    vertexShader: 'varying vec2 p;void main(){p=vec2(position.x,-position.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uT,uFront;uniform vec2 uGap;varying vec2 p;
      void main(){
        float d=abs(p.x-uGap.x)-uGap.y;float inside=step(d,0.);
        float line=smoothstep(.09,.05,abs(d));
        float v=fract((p.y-abs(fract(p.x/2.4)-.5)*1.6)/3.-uT*.9);float chev=smoothstep(.0,.04,v)*smoothstep(.2,.16,v);
        float ahead=step(uFront,p.y);
        vec3 c=mix(vec3(1.,.2,.45),vec3(.25,1.,.62),inside);
        float a=mix((.07+.26*chev)*ahead,.17+.2*chev,inside)+line*.9;
        gl_FragColor=vec4(mix(c,vec3(.8,1.,.9),line),a);
        #include <colorspace_fragment>
      }`,
  })
  return { curtain, lane }
}
function SweepShape({ layer, room }: { layer: Layer; room: Room }) {
  const wall = useRef<Group>(null)
  const lastZ = useRef(new Map<string, number>())
  const gapMarks = useRef<Group>(null)
  const { curtain, lane } = useMemo(sweepMaterials, [])
  useEffect(() => () => { curtain.dispose(); lane.dispose() }, [curtain, lane])
  const f = FIELD[room]
  useFrame(() => {
    const inst = instOf(layer, 'sweep')[0]
    const g = wall.current, gm = gapMarks.current
    if (!g || !gm) return
    if (!inst) {
      g.visible = gm.visible = false
      if (layer === 'inner') gimmickProbe.sweep = null
      return
    }
    const s = inst.def.shape as { gap: number; moveMs: number }
    const gapX = f.x0 + s.gap + ((inst.seed % 1000) / 1000) * (f.x1 - f.x0 - 2 * s.gap)
    gm.visible = true
    gm.position.set((f.x0 + f.x1) / 2, 0.035, (f.z0 + f.z1) / 2)
    const lu = lane.uniforms, wu = curtain.uniforms
    lu.uGap.value = [gapX - (f.x0 + f.x1) / 2, s.gap / 2]
    lu.uT.value = wu.uT.value = inst.t / 1000
    lu.uFront.value = inst.t < inst.warnMs ? -1e3 : -(f.z1 - f.z0) / 2 + ((inst.t - inst.warnMs) / s.moveMs) * (f.z1 - f.z0)
    announce(inst)
    const p = (inst.t - inst.warnMs) / s.moveMs
    g.visible = p >= 0 && p <= 1
    const z = f.z0 + Math.min(1, Math.max(0, p)) * (f.z1 - f.z0)
    if (layer === 'inner') gimmickProbe.sweep = { z, gapX, gap: s.gap }
    g.position.set(0, 0, z)
    ;(g.children[0] as Mesh).position.set((f.x0 + gapX - s.gap / 2) / 2, 0, 0)
    ;(g.children[0] as Mesh).scale.set(Math.max(0.01, gapX - s.gap / 2 - f.x0), 1, 1)
    ;(g.children[1] as Mesh).position.set((gapX + s.gap / 2 + f.x1) / 2, 0, 0)
    ;(g.children[1] as Mesh).scale.set(Math.max(0.01, f.x1 - gapX - s.gap / 2), 1, 1)
    // 線が前のコマからこのコマまでに自分の z をまたいだら当たり（コマが飛んでも取りこぼさない）
    if (p >= 0) {
      const prev = lastZ.current.get(inst.key) ?? f.z0
      lastZ.current.set(inst.key, z)
      const m = raid.everyone.find((q) => q.self)
      if (m && mineIn(layer) && m.z >= prev - 0.5 && m.z <= z + 0.5 && Math.abs(m.x - gapX) > s.gap / 2) once(inst.key, () => applyEffect(inst.def.hit, inst.def.name))
    }
    if (lastZ.current.size > 8) lastZ.current.delete(lastZ.current.keys().next().value!)
  })
  return (
    <>
      <group ref={wall} visible={false} name="raid-sweep">
        {[0, 1].map((i) => <mesh key={i} material={curtain} renderOrder={5}><planeGeometry args={[1, 3.4]} /></mesh>)}
      </group>
      <group ref={gapMarks} visible={false}>
        <mesh rotation-x={-Math.PI / 2} material={lane} renderOrder={1}><planeGeometry args={[f.x1 - f.x0, f.z1 - f.z0]} /></mesh>
      </group>
    </>
  )
}

// ───────── 放置チェック（抜け殻） ─────────
function ShellShape() {
  const rings = useRef<(Mesh | null)[]>([])
  useFrame(() => {
    const inst = instOf('arena', 'shell')[0]
    const shells = roster.all().filter((r) => r.shell && raid.b.members.includes(r.id)).map((r) => ({ id: r.id, x: r.shell![0], z: r.shell![1] }))
    rings.current.forEach((m, k) => {
      if (!m) return
      const s = shells[k]
      m.visible = !!inst && !!s && inst.t < inst.totalMs
      if (s) m.position.set(s.x, 0.04, s.z)
    })
    if (!inst) return
    if (me.shell && inst.t < inst.warnMs) say(`nez-awas「${inst.def.say}」　あなたの抜け殻が狙われている（あと ${Math.ceil((inst.warnMs - inst.t) / 1000)}）`, 300)
    if (inst.t >= inst.warnMs) once(inst.key, () => {
      // 判定は抜け殻の持ち主（自分）が行う：そばに人がいる／守りの時間中／お手伝いbot が守れた なら無事
      if (!me.shell || raid.myRoom !== 'inner') return
      const [sx, sz] = me.shell
      const near = raid.everyone.some((p) => !p.self && p.room === 'arena' && dist(p, { x: sx, z: sz }) < RULES.shellGuardR)
      const guarded = raid.now < (raid.guardUntil.get(raid.myId) ?? 0)
      const botRate = RULES.botGuard[raid.n] ?? 0
      const bot = devOverrides.botGuard ?? (hash(`${inst.key}:bot`) % 1000) / 1000 < botRate
      if (near || guarded || bot) say(near ? '抜け殻を守ってもらえた' : guarded ? '防壁が放置キックを防いだ' : '旧型 管理bot が抜け殻を守った', 2500)
      else applyEffect(inst.def.hit, '放置キック')
    })
  })
  return (
    <>
      {Array.from({ length: RULES.maxMembers }, (_, k) => (
        <mesh key={k} ref={(m) => { rings.current[k] = m }} rotation-x={-Math.PI / 2} visible={false}>
          <ringGeometry args={[RULES.shellGuardR - 0.08, RULES.shellGuardR, 40]} />
          <meshBasicMaterial color="#ff9f43" toneMapped={false} />
        </mesh>
      ))}
    </>
  )
}
/** 開発用の上書き（検査で使う） */
export const devOverrides = { botGuard: undefined as boolean | undefined }

// ───────── 同時ジャンプ（全員の同意） ─────────
function JumpShape({ layer }: { layer: Layer }) {
  const label = useRef<Group>(null)
  useFrame(() => {
    const inst = instOf(layer, 'jump')[0]
    if (label.current) label.current.visible = false
    if (!inst) return
    const s = inst.def.shape as { openMs: number }
    const res = resultOf(inst.key)
    const open = inst.t >= s.openMs && inst.t < inst.warnMs
    const m = raid.everyone.find((p) => p.self)
    if (m && raid.member && open && (m.jumping || m.vy > 1.5)) report('jump', inst.key)
    // 回線が切れている人は数えない。2 回目からは 4 分の 3 で足りる
    const members = raid.everyone.filter((p) => raid.b.members.includes(p.id) && !raid.downIds.has(p.id))
    const need = Number(inst.key.split(':').pop()) > 0 ? Math.ceil(members.length * 0.75) : members.length
    const reps = new Map(roster.all().map((r) => [r.id, r.rep?.jump]))
    const got = members.filter((p) => reps.get(p.id) === inst.key).length
    if (raid.member) say(res ? (res.ok ? '再起動の同意がそろった！' : `同意がそろわなかった（${res.text}）。もう一度`) : inst.t < s.openMs ? `nez-awas「${inst.def.say}」　合図まで ${Math.ceil((s.openMs - inst.t) / 1000)}` : open ? `いま跳んで同意！（${got}/${need}）` : '集計中…', 300)
    if (raid.amLeader && !res && inst.t >= inst.warnMs + 500) submitResult(inst, members.length > 0 && got >= need, `${got}/${need} 人`)
  })
  return (
    <group ref={label} visible={false}>
      <Billboard>
        <mesh>
          <planeGeometry args={[1, 0.3]} />
          <meshBasicMaterial color="#000" />
        </mesh>
      </Billboard>
    </group>
  )
}

