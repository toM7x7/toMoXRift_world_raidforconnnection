/**
 * 空の戦い：雲の上の景色、敵の技の見た目と当たり、くじら。時刻表と式は air.ts、色は skyU.ts。
 * 飛ぶのは参加者が自分で切り替えるフライモード。ここは、体を持ち上げたり飛ばしたりはしない。
 *   - ロビーで浮いた人だけ、雲の上の開始地点へ移す（空だけのレイド）
 *   - 当たりは各自の端末が、自分の位置で決める
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import { AdditiveBlending, CircleGeometry, Color, CylinderGeometry, DoubleSide, Euler, IcosahedronGeometry, MathUtils, Matrix4, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3, Vector4, type Group, type IUniform, type Mesh } from 'three'
import {
  airField, airInstances, airOpen, BURST_ORB, burstDone, burstR, RINGS_MAX, bandUpper, BREACH_R, breachAt, CLOUD_Y, hostPose, INTRO_Z, MOVES, ORB_GAP, orbCount, orbR, packRing, RACK_NAME, RACK_GAIN, RING_R, ringSpots, shieldUp, SKY, skySpot, wallAt, wallOf, whalePose, type AirInst, type V3,
} from './air'
import { cloudGeometry, cloudMaterial } from './clouds'
import { airMine, airSpots, targets } from './combat'
import { lab } from './debuffs'
import { once, raid } from './director'
import { live, teleportTo } from './engine'
import { ease, span } from './fx'
import { WHALE_BODY, WHALE_HULL } from './hull'
import { LOBBY_RETURN } from './layout'
import { bodies } from './Focus'
import { Solid } from './Solid'
import { answer, hurt, isDown, say } from './player'
import { shatter } from './Shatter'
import { textTexture } from './text'
import { TOUCH } from './attackInput'
import {
  bandPuffs, boltGeometry, boltMaterial, burstMaterial, cardAtlas, cardGeometry, cardMaterial, intakeMaterial, columnMaterial, coreMaterial, haloMaterial, filmMaterial, orbMaterial, planeMaterial, popGeometry, popMaterial, ringMaterial, SEA_Y, seaGeometry, seaMaterial, shieldMaterial, skyPuffs, wallMaterial,
} from './skyArt'
import { airU, pal, type PAL } from './skyU'
import { cue } from './sound'
import { report } from './sync'
import { Whale } from './Whale'

/** 検査用 */
export const skyProbe = { up: 0, grounded: 0, hits: {} as Record<string, number>, mask: 0, falls: 0, instances: [] as string[] }
/** 観戦のために空へ上がりたい人（参加していない人が「観戦する」を押した） */
export const skyWatch = { on: false }
/** 始まる前に、ロビーで一度浮けたか */
export const flyTest = { done: false, since: 0 }
const noPick = () => {}

// ───────── 弾け ─────────
interface Pop { x: number; y: number; z: number; r: number; a: string; b: string; up: number; at: number }
const pops: (Pop | null)[] = Array(10).fill(null)
let popAt = 0
export function pop(p: V3 | Vector3, r: number, a: string, b: string, up = 0) {
  const [x, y, z] = p instanceof Vector3 ? p.toArray() : p
  pops[popAt++ % pops.length] = { x, y, z, r, a, b, up, at: performance.now() }
}
const popGeo = popGeometry()
function PopSlot({ i }: { i: number }) {
  const m = useRef<Mesh>(null), mat = useMemo(popMaterial, [])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(() => {
    const e = pops[i], age = e ? (performance.now() - e.at) / 1000 : 9
    m.current!.visible = !!e && age < 1.7
    if (!e || age >= 1.7) return
    m.current!.position.set(e.x, e.y, e.z)
    const u = mat.uniforms; u.uAge.value = age; u.uR.value = e.r; u.uUp.value = e.up; u.uA.value.set(e.a); u.uB.value.set(e.b)
  })
  return <mesh ref={m} geometry={popGeo} material={mat} visible={false} frustumCulled={false} renderOrder={8} raycast={noPick} />
}

// ───────── 自分の当たり ─────────
const eye = new Vector3(), was = new Vector3(), here = new Vector3()
const s0 = { fight: '', grace: 0, floorAt: 0, high: 0, hover: 0, wentUp: false, upAt: 0, tries: 0, spot: [0, 0, 0] as V3, ring: { key: '', mask: 0 }, phase: -1, locks: new Map<string, V3[]>(), result: '', broken: {} as Record<number, boolean>, opened: 0, out: 0, down: false, free: 0 }
/** 防御権限の盾が届く半径 */
export const COVER_R = 7
function strike(m: keyof typeof MOVES, text: string) {
  // 再接続してすぐは当たらない
  if (performance.now() < s0.free) return
  skyProbe.hits[m] = (skyProbe.hits[m] ?? 0) + 1
  // 防御権限のそばにいると、球と大技は半分になる
  const cover = (m === 'orb' || m === 'burst') && raid.present.some((p) => !p.self && p.room === 'sky' && raid.b.cards[p.id] === 'defense' && !raid.downIds.has(p.id) && here.distanceTo(eye.set(p.x, p.y + 0.9, p.z)) < COVER_R)
  hurt(MOVES[m].bars * (cover ? 0.5 : 1), { shield: true })
  if (!isDown()) answer(text, 1500)
}
/** 自分に近い球：中心と、弾けるまでの ms（案内の矢印用） */
export function orbNear(b = raid.b, now = raid.now): { p: V3; left: number; gap: number } | null {
  const i = airInstances(b, now).find((q) => q.m === 'orb'), l = i && s0.locks.get(i.key)
  if (!i || !l) return null
  let best: { p: V3; left: number; gap: number } | null = null
  for (let k = 0; k < orbCount(b); k++) for (let j = 0; j < 8; j++) {
    const p = l[k * 8 + j], left = i.warn + k * ORB_GAP - i.t
    if (!p || left < 0) continue
    const gap = here.distanceTo(eye.set(...p)) - orbR(b.air!.kind)
    if (gap < 0.4 && (!best || left < best.left)) best = { p, left, gap }
  }
  return best
}
/** 球の的：それぞれが狙われた瞬間の位置（1 発ごと） */
function orbLocks(i: AirInst, n: number): V3[] {
  let l = s0.locks.get(i.key)
  if (!l) { l = []; s0.locks.set(i.key, l); if (s0.locks.size > 6) s0.locks.delete(s0.locks.keys().next().value!) }
  const people = raid.present.filter((p) => p.room === 'sky' && !raid.downIds.has(p.id))
  for (let k = 0; k < n; k++) if (i.t >= k * ORB_GAP) people.forEach((p, j) => { l[k * 8 + j] ??= [p.x, p.y + 0.9, p.z] })
  return l
}

/** 空のレイドが始まると、ロビーに立ちのぼる風。ここから雲の上へ行くことを、目で分かるようにする（浮く場所はどこでもよい） */
const liftGeo = new CylinderGeometry(0.8, 0.86, 7, 40, 1, true).translate(0, 3.5, 0)
function Lift() {
  const g = useRef<Group>(null)
  const art = useMemo(() => ({
    wind: new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: AdditiveBlending, uniforms: { uT: { value: 0 }, uK: { value: 0 } },
      vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float uT,uK;varying vec2 u;float h(float x){return fract(sin(x*91.7)*43758.5);}
        void main(){float c=floor(u.x*26.),f=fract(u.x*26.)-.5,s=h(c);float y=fract(u.y*(1.1+s)-uT*(.5+.6*s)+s*7.);
          float streak=smoothstep(.0,.55,y)*smoothstep(1.,.86,y)*smoothstep(.34,.04,abs(f))*step(.3,s);
          float v=fract(u.y*2.6-uT*.55)-.5,w=abs(fract(u.x*4.)-.5);float chev=smoothstep(.07,.02,abs(v+w*.55))*smoothstep(.34,.2,w);
          float a=(streak*.3+chev*.55+.045)*pow(1.-u.y,.7)*smoothstep(0.,.03,u.y)*uK;
          gl_FragColor=vec4(mix(vec3(.25,.72,1.),vec3(.92,1.,1.),streak*.5+chev*.7)*a,1.);
          #include <colorspace_fragment>
        }` }),
    sign: textTexture(1024, 400, [{ text: TOUCH ? 'フライモードで浮く' : 'F キーで浮く', size: TOUCH ? 108 : 150, color: '#eaffff', bold: true }, { text: TOUCH ? 'その場で浮くと、雲の上へ' : 'VR・スマホはフライモードに切り替え', size: 56, color: '#a9e6ff', bold: true }], null),
  }), [])
  useEffect(() => () => { art.wind.dispose(); art.sign.dispose() }, [art])
  useFrame(({ clock, camera }, dt) => {
    // 縦長の画面では、床の字は左右が切れるので出さない
    const e = camera.projectionMatrix.elements
    g.current!.children[1].visible = e[0] < e[5]
    const { b } = raid, u = art.wind.uniforms, on = b.status === 'running' && b.mode === 'sky' && live.zone === 'lobby' && (raid.member || skyWatch.on)
    u.uK.value = MathUtils.damp(u.uK.value, on ? 1 : 0, 5, dt); u.uT.value = clock.elapsedTime
    g.current!.visible = u.uK.value > 0.02
  })
  return <group ref={g} name="raid-lift" position={[0.72, 0, 16.7]} visible={false}>
    <mesh geometry={liftGeo} material={art.wind} renderOrder={7} raycast={noPick} />
    <mesh position={[-0.3, 0.03, 1.75]} rotation-x={-Math.PI / 2} raycast={noPick}><planeGeometry args={[2.9, 1.13]} /><meshBasicMaterial map={art.sign} transparent depthWrite={false} toneMapped={false} /></mesh>
  </group>
}

function Judge() {
  useFrame(() => {
    const { b, now } = raid, a = b.air, t = performance.now(), me = raid.everyone.find((p) => p.self)
    if (s0.fight !== b.fight) Object.assign(s0, { fight: b.fight, phase: -1, wentUp: false, tries: 0, ring: { key: '', mask: 0 }, result: '', broken: {}, opened: 0, hover: 0 })
    const running = b.status === 'running', p = live.zone, y = me?.y ?? 0
    if (!flyTest.done && p === 'lobby' && y > 0.9) { flyTest.since ||= t; if (t - flyTest.since > 900) { flyTest.done = true; if (!running) answer('飛べた！　降りるときも同じ操作', 3000) } } else flyTest.since = 0
    // ── 地上の戦いでは飛べない ──
    const settle = b.act === 5 && now < b.actStartS - 1000
    if (running && raid.member && me && b.mode !== 'sky' && b.act !== 6 && !settle && (p === 'arena' || p === 'inner' || p === 'meta') && y > 3.2) {
      if (!s0.high) s0.high = t
      if (t - s0.high > 350) { s0.high = 0; skyProbe.grounded++; teleportTo([me.x, 0, me.z]); answer('いまはフライモードを切って戦おう', 2200) }
    } else s0.high = 0
    if (!running || !a) return
    // ── 空だけのレイド：ロビーで浮いた人を、雲の上へ ──
    if (b.mode === 'sky' && (raid.member || skyWatch.on)) {
      if (p === 'lobby' && y > 0.9 && (me || skyWatch.on)) {
        if (!s0.hover) s0.hover = t
        if (t - s0.hover > 600) {
          s0.hover = 0
          const i = Math.max(0, b.members.indexOf(raid.myId))
          s0.spot = skySpot(raid.member ? i : 8 + (popAt % 3)); s0.upAt = t; s0.tries = 0; s0.wentUp = true; skyProbe.up++
          teleportTo(s0.spot, 0); cue('restore')
        }
      } else s0.hover = 0
      if (s0.wentUp && me && p !== 'lobby') {
        if (y < s0.spot[1] - 6 && t - s0.upAt < 9000 && s0.tries < 5) { s0.tries++; teleportTo(s0.spot, 0); answer(TOUCH ? 'フライモードに切り替えて' : 'フライモードに切り替えて（PC は F キー）', 2200) }
        else if (y < CLOUD_Y - 2) { s0.wentUp = false; skyProbe.falls++; teleportTo(LOBBY_RETURN, 0); answer('雲の下に落ちた　フライモードで浮くと戻れる', 3500) }
      }
    }
    if (!me || !raid.member || !lab.get().consent) return
    here.set(me.x, me.y + 0.9, me.z)
    if (isDown()) s0.down = true
    else if (s0.down) { s0.down = false; s0.free = t + 6000; s0.floorAt = t + 6000; if (raid.myRoom === 'sky') answer('再接続した　6秒は当たらない', 2500) }
    const jumped = here.distanceTo(was) > 6
    if (raid.myRoom === 'sky' && !isDown() && a.phase >= 1 && !a.result) {
      const K = SKY[a.kind], [cx, cy, cz] = K.c
      const list = airInstances(b, now)
      skyProbe.instances = list.map((i) => i.m)
      for (const i of list) {
        const hit = i.t >= i.warn
        if (i.t < i.warn) say(`nez-awas「${MOVES[i.m].say}」　${MOVES[i.m].name}`, 300)
        if (i.m === 'orb') {
          const n = orbCount(b), l = orbLocks(i, n)
          for (let k = 0; k < n; k++) if (i.t >= i.warn + k * ORB_GAP && i.t < i.warn + k * ORB_GAP + 500) once(`${i.key}:me${k}`, () => {
            if (l.slice(k * 8, k * 8 + 8).some((q) => q && here.distanceTo(new Vector3(...q)) < orbR(a.kind))) strike('orb', '球に当たった　止まらず動こう')
          })
        }
        if (i.m === 'band' && hit && i.t < i.warn + 500) once(i.key + ':me', () => { if (bandUpper(i.seed) ? here.y > cy + 0.5 : here.y < cy - 0.5) strike('band', bandUpper(i.seed) ? '上の雷に当たった' : '下の雷に当たった') })
        if (i.m === 'breach' && hit && i.t < i.warn + 1300) { const [x, , z] = breachAt(i.seed); if (Math.hypot(here.x - x, here.z - z) < BREACH_R) once(i.key + ':me', () => strike('breach', 'くじらにぶつかった　柱から離れよう')) }
        if (i.m === 'wall' && hit && !jumped) {
          const w = wallOf(b, i.seed), at = wallAt(w, i), d = (here.x - cx) * w.dir[0] + (here.z - cz) * w.dir[1]
          if (d < at && d > at - 2.6) once(i.key + ':me', () => {
            const u = (here.x - cx) * w.side[0] + (here.z - cz) * w.side[1], v = here.y - cy
            if (w.holes.some((h) => Math.hypot(h.u - u, h.v - v) < w.r + 0.25)) { answer('通過！', 900); cue('chime') } else strike('wall', '壁に当たった　水色の穴を抜けよう')
          })
          else if (d <= at - 2.6) once(i.key + ':me', () => {})
        }
        if (i.m === 'burst' && hit && burstDone(a) < 1 && i.t > i.warn + 450) once(i.key + ':me', () => strike('burst', '送信を止められなかった'))
        if (i.m === 'ring' && hit) {
          if (s0.ring.key !== i.key) s0.ring = { key: i.key, mask: 0 }
          const done = (a.rings?.key === i.key ? a.rings.mask : 0) | s0.ring.mask
          ringSpots(b, i.seed).forEach((r, k) => {
            if (done & (1 << k)) return
            const nx = Math.sin(r.yaw), nz = Math.cos(r.yaw), side = (q: Vector3) => (q.x - r.p[0]) * nx + (q.z - r.p[2]) * nz
            const s1 = side(here), s2 = side(was), gap = Math.sqrt(Math.max(0, here.distanceToSquared(eye.set(...r.p)) - s1 * s1))
            if (gap < RING_R + 0.25 && (Math.abs(s1) < 0.6 || (!jumped && s1 * s2 < 0))) { s0.ring.mask |= 1 << k; report('ring', packRing(i.key, s0.ring.mask)); cue('chime') }
          })
          skyProbe.mask = done
        }
      }
      // 床の無い広場に残っている人・戦場の外へ離れた人
      if (a.kind === 'host' && now > a.phaseAt + 3000 && me.y < K.floor && t > s0.floorAt) { s0.floorAt = t + 5000; hurt(1); answer(`床が消えた！　フライモードで上がろう${TOUCH ? '' : '（PC は F キー）'}`, 2600) }
      if (a.kind === 'whale' && Math.hypot(here.x, here.z) > 46 && t > s0.floorAt) { s0.floorAt = t + 2500; hurt(1); answer('離れすぎ！　くじらの方へ戻ろう', 2000) }
    }
    was.copy(here)
  }, -30)
  return null
}

// ───────── 技の見た目 ─────────
const sphere = new IcosahedronGeometry(1, 5), ball = new SphereGeometry(1, 40, 26), torus = new TorusGeometry(RING_R, 0.17, 14, 72), film = new CircleGeometry(1, 56), bolts = boltGeometry()
const column = new CylinderGeometry(BREACH_R, BREACH_R, 1, 56, 1, true).translate(0, 0.5, 0), sheet = new PlaneGeometry(84, 60), disc = new CircleGeometry(1, 72), packet = new IcosahedronGeometry(0.34, 0)
const ORBS = 32

function Orb({ i }: { i: number }) {
  const g = useRef<Group>(null), shot = useRef<Mesh>(null)
  const m = useMemo(() => ({ shell: orbMaterial(), core: coreMaterial() }), [])
  useEffect(() => () => { m.shell.dispose(); m.core.dispose() }, [m])
  useFrame(({ clock }) => {
    const { b, now } = raid, a = b.air
    g.current!.visible = false
    if (!a || !airU.uAir.value && a.kind === 'whale') return
    const inst = airInstances(b, now).find((q) => q.m === 'orb')
    if (!inst) return
    const k = Math.floor(i / 8), n = orbCount(b)
    if (k >= n) return
    const at = orbLocks(inst, n)[i], t = inst.t - k * ORB_GAP
    if (!at || t < 0) return
    const R = orbR(a.kind)
    if (t >= inst.warn) return once(`${inst.key}:pop${i}`, () => { if (t < inst.warn + 400) { pop(at, R * 1.1, '#ffc7a0', '#ff8a2a'); cue('boom', ...at, 0.8) } })
    const p = t / inst.warn
    g.current!.visible = true
    g.current!.position.set(...at)
    g.current!.children[0].scale.setScalar(R * (0.6 + 0.4 * ease(span(p, 0, 0.12))))
    g.current!.children[1].scale.setScalar(R * Math.max(0.02, p * 0.97))
    m.shell.uniforms.uP.value = m.core.uniforms.uP.value = p; m.shell.uniforms.uT.value = m.core.uniforms.uT.value = clock.elapsedTime
    // 中にいる人だけに、出口の向きを渡す（案内の矢印と同じ向き）
    const lx = here.x - at[0], ly = here.y - at[1], lz = here.z - at[2], ll = Math.hypot(lx, ly, lz)
    m.shell.uniforms.uIn.value = ll < R ? 1 : 0; if (ll < 0.4) m.shell.uniforms.uOut.value.set(1, 0, 0); else m.shell.uniforms.uOut.value.set(lx / ll, ly / ll, lz / ll)
    // 敵から飛んでくる弾。届いた瞬間が爆発
    const from = airSpots[0]?.at
    shot.current!.visible = !!from && p > 0.3
    if (from) { const q = span(p, 0.3, 1); shot.current!.position.copy(from).sub(eye.set(...at)).multiplyScalar(1 - q); shot.current!.position.y += Math.sin(q * Math.PI) * 3; shot.current!.rotation.set(q * 9, q * 7, 0) }
  })
  return <group ref={g} visible={false} name="raid-sky-orb">
    <mesh geometry={ball} material={m.shell} renderOrder={6} raycast={noPick} /><mesh geometry={sphere} material={m.core} renderOrder={5} raycast={noPick} />
    <mesh ref={shot} geometry={packet} raycast={noPick}><meshStandardMaterial color="#ff7a3a" emissive="#ff5a1a" emissiveIntensity={2.2} roughness={0.4} /></mesh>
  </group>
}
function Band() {
  const g = useRef<Group>(null)
  const m = useMemo(() => ({ plane: planeMaterial(), bolt: boltMaterial(), cloud: cloudMaterial({ dark: '#1a1226', lit: '#7d5a78', rim: '#ff9a6a', haze: '#3a2438', hazeAt: [40, 130], flash: '#ffc9a0' }, { uT: airU.uTA, uFlash: { value: 0 } }) }), [])
  const geo = useMemo(() => ({ host: cloudGeometry(bandPuffs(SKY.host.k)), whale: cloudGeometry(bandPuffs(1)) }), [])
  useEffect(() => () => { for (const q of Object.values(m)) q.dispose(); geo.host.dispose(); geo.whale.dispose() }, [m, geo])
  useFrame(() => {
    const { b, now } = raid, inst = b.air && airInstances(b, now).find((q) => q.m === 'band'), o = g.current!
    o.visible = !!inst
    if (!inst) return
    const kind = b.air!.kind, { c, k } = SKY[kind], up = bandUpper(inst.seed), p = inst.t / inst.warn, age = (inst.t - inst.warn) / 1000, out = 1 - span(age, 0.5, 1.2)
    o.position.set(...c)
    const [plane, clouds, bolt] = o.children as Mesh[]
    plane.scale.setScalar(40 * k)
    clouds.geometry = geo[kind]; clouds.position.y = up ? 2 : -24 * k
    bolt.position.y = up ? 0 : -24 * k; bolt.visible = age >= 0 && age < 0.6
    m.bolt.uniforms.uAge.value = age; m.bolt.uniforms.uH.value = 24 * k; m.bolt.uniforms.uK.value = k
    const q = m.plane.uniforms; q.uP.value = Math.min(1, p); q.uT.value = airU.uTA.value; q.uHit.value = age > 0 ? Math.max(0, 1 - age * 3) : 0; q.uShow.value = ease(span(p, 0, 0.12)) * out
    m.cloud.uniforms.uFade.value = 0.94 * ease(span(p, 0.03, 0.5)) * out
    m.cloud.uniforms.uFlash.value = age >= 0 ? Math.max(0, 1 - age * 2.4) * 2.2 : p > 0.6 ? 0.7 * Math.max(0, Math.sin(inst.t * 0.021)) * (p - 0.5) : 0
    if (age >= 0 && age < 0.4) once(inst.key + ':snd', () => { cue('boom', c[0], c[1], c[2], 1.2); cue('clash', c[0], c[1], c[2]) })
  })
  return <group ref={g} visible={false} name="raid-sky-band">
    <mesh rotation-x={-Math.PI / 2} geometry={disc} material={m.plane} renderOrder={5} raycast={noPick} />
    <mesh geometry={geo.whale} material={m.cloud} frustumCulled={false} renderOrder={4} raycast={noPick} />
    <mesh geometry={bolts} material={m.bolt} frustumCulled={false} renderOrder={7} raycast={noPick} />
  </group>
}
function Wall() {
  const g = useRef<Mesh>(null), mat = useMemo(wallMaterial, [])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(() => {
    const { b, now } = raid, inst = b.air && airInstances(b, now).find((q) => q.m === 'wall'), o = g.current!
    o.visible = !!inst
    if (!inst) return
    const { c, k } = SKY[b.air!.kind], w = wallOf(b, inst.seed), at = wallAt(w, inst), u = mat.uniforms
    o.position.set(c[0] + w.dir[0] * at, c[1], c[2] + w.dir[1] * at)
    // 板の右＝side、正面＝dir
    o.rotation.y = Math.atan2(-w.side[1], w.side[0])
    u.uT.value = airU.uTA.value; u.uK.value = k; u.uR.value = w.r; u.uGo.value = inst.t > inst.warn ? 1 : 0
    u.uHole.value = w.holes.flatMap((h) => [h.u, h.v])
    u.uShow.value = ease(span(inst.t, 0, 700)) * (1 - ease(span(inst.t, inst.total - 520, inst.total)))
    if (inst.t >= inst.warn) once(inst.key + ':snd', () => { cue('fire', ...o.position.toArray(), 1.2); cue('boom', ...o.position.toArray(), 0.8) })
  })
  return <mesh ref={g} geometry={sheet} material={mat} visible={false} renderOrder={6} raycast={noPick} name="raid-sky-wall" />
}
function Rings() {
  const g = useRef<Group>(null)
  const mats = useMemo(() => Array.from({ length: RINGS_MAX }, () => ({ ring: ringMaterial(), film: filmMaterial(), at: 0 })), [])
  useEffect(() => () => mats.forEach((m) => { m.ring.dispose(); m.film.dispose() }), [mats])
  useFrame(({ clock }) => {
    const { b, now } = raid, inst = b.air && airInstances(b, now).find((q) => q.m === 'ring'), t = clock.elapsedTime
    const spots = inst ? ringSpots(b, inst.seed) : [], mask = inst ? (b.air!.rings?.key === inst.key ? b.air!.rings.mask : 0) | (s0.ring.key === inst.key ? s0.ring.mask : 0) : 0
    mats.forEach((m, i) => {
      const o = g.current!.children[i], s = spots[i]
      if (s && inst) {
        o.position.set(...s.p); o.rotation.y = s.yaw
        if (mask & (1 << i)) { if (!m.at) { m.at = t; pop(s.p, 2.2, '#8fe9ff', '#d8ffff') } } else m.at = 0
      } else if (!m.at) { o.visible = false; return }
      const k = m.at ? span(t - m.at, 0, 0.45) : 0
      o.visible = k < 1
      if (k >= 1 && !s) m.at = 0
      const show = s && inst ? ease(span(inst.t, 200 + i * 90, 700 + i * 90)) * (1 - span(inst.t, inst.total - 600, inst.total)) : 1
      o.scale.setScalar((0.4 + 0.6 * show) * (1 + 0.7 * k))
      for (const q of [m.ring, m.film]) { q.uniforms.uT.value = t; q.uniforms.uShow.value = show; q.uniforms.uPop.value = k }
    })
  })
  return <group ref={g} name="raid-sky-rings">{mats.map((m, i) => <group key={i} visible={false}>
    <mesh geometry={torus} material={m.ring} renderOrder={6} raycast={noPick} /><mesh geometry={film} material={m.film} scale={RING_R} renderOrder={5} raycast={noPick} />
  </group>)}</group>
}
function Column({ wake }: { wake: IUniform<Vector4> }) {
  const g = useRef<Mesh>(null), mat = useMemo(columnMaterial, [])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(() => {
    const { b, now } = raid, inst = b.air && airInstances(b, now).find((q) => q.m === 'breach'), o = g.current!
    o.visible = !!inst && inst.t < inst.warn + 500
    if (!inst) return
    const [x, , z] = breachAt(inst.seed), p = Math.min(1, inst.t / inst.warn), age = (inst.t - inst.warn) / 1000
    o.position.set(x, SEA_Y - 3, z); o.scale.y = 54
    mat.uniforms.uP.value = p; mat.uniforms.uT.value = airU.uTA.value; mat.uniforms.uGo.value = span(age, 0, 0.45)
    wake.value.set(x, z, age < 0 ? ease(span(p, 0.35, 1)) : Math.max(0, 1 - age * 2), age > 0 ? span(age, 0, 1.7) : 0)
    if (age >= 0 && age < 0.5) once(inst.key + ':snd', () => { splash([x, CLOUD_Y - 2, z]) })
  })
  return <mesh ref={g} geometry={column} material={mat} visible={false} renderOrder={5} raycast={noPick} name="raid-sky-column" />
}
function splash(p: V3) {
  const day = airU.uDay.value, c = '#' + pal(new Color(), 'lit', day).getHexString()
  pop(p, 13, c, '#ffffff', 1); pop([p[0], p[1] + 4, p[2]], 8, c, '#ffffff', 1)
  cue('boom', ...p, 1.5); cue('roar', p[0], p[1] + 10, p[2], 1.2)
}

// ───────── 敵を包むシールド ─────────
function Shield() {
  const m = useRef<Mesh>(null), mat = useMemo(shieldMaterial, []), s = useMemo(() => ({ k: 0 }), [])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(({ clock }, dt) => {
    const { b, now } = raid, a = b.air, on = !!a && !!shieldUp(b, now)
    s.k += ((on ? 1 : 0) - s.k) * Math.min(1, dt * (on ? 7 : 14))
    m.current!.visible = s.k > 0.02 && !!a
    if (!m.current!.visible || !a) return
    if (a.kind === 'whale') { m.current!.position.copy(whaleAt.p); m.current!.quaternion.copy(whaleAt.q); m.current!.scale.set(7.6, 6.6, 16.5) }
    else { const q = airSpots[0]; if (q) m.current!.position.copy(q.at); m.current!.quaternion.identity(); m.current!.scale.set(3.9, 4.8, 3.9) }
    m.current!.scale.multiplyScalar(0.9 + 0.1 * s.k + (on ? 0 : (1 - s.k) * 0.18))
    mat.uniforms.uShow.value = s.k; mat.uniforms.uT.value = clock.elapsedTime; mat.uniforms.uScale.value = a.kind === 'whale' ? 6.5 : 4.5
  })
  return <mesh ref={m} geometry={ball} material={mat} visible={false} renderOrder={5} raycast={noPick} name="raid-sky-shield" />
}

// ───────── くじら ─────────
const whaleAt = { p: new Vector3(0, -500, 0), q: new Quaternion() }
const BODY = WHALE_BODY
function WhaleBoss() {
  const g = useRef<Group>(null), solid = useRef(false)
  const v = useMemo(() => ({ m: new Matrix4(), f: new Vector3(), r: new Vector3(1, 0, 0), u: new Vector3(), up: new Vector3(0, 1, 0), hurtAt: 0, was: 0, hurt: 0, blinkAt: 0, e: new Euler() }), [])
  useFrame(() => {
    const { b, now } = raid, a = b.air, o = g.current!
    // 待っているときは、ロビーのガラスの向こうに小さく泳がせる
    const wait = b.status !== 'running' && raid.previewSky && !((b.status === 'won' || b.status === 'lost') && b.mode === 'sky' && now < b.endS + 9500)
    const play = b.mode === 'sky' && a?.kind === 'whale' && b.status !== 'idle' && !wait
    o.visible = wait || (play && !!airU.uAir.value)
    if (!wait && !play) return
    if (wait) {
      const t = now / 1000, k = 0.36
      o.scale.setScalar(k); o.position.set(Math.sin(t * 0.13) * 1.6, 3.5 + 0.3 * Math.sin(t * 0.5), -4)
      o.rotation.set(0, Math.PI / 2 - 0.62 + 0.3 * Math.sin(t * 0.11), -0.1)
      return
    }
    const pose = whalePose(b, now)
    v.f.set(...pose.f)
    v.u.set(0, 1, 0)
    // 真上を向く間は、直前の横向きを保って裏返らないようにする
    if (Math.abs(v.f.y) < 0.96) v.r.crossVectors(v.u, v.f).normalize()
    else v.r.addScaledVector(v.f, -v.r.dot(v.f)).normalize()
    v.u.crossVectors(v.f, v.r)
    v.m.makeBasis(v.r, v.u, v.f)
    o.scale.setScalar(1); o.quaternion.setFromRotationMatrix(v.m); o.position.set(...pose.p)
    o.updateMatrixWorld()
    whaleAt.p.copy(o.position); whaleAt.q.copy(o.quaternion)
    BODY.forEach(([z, r], i) => { const s = (airSpots[i] ??= { at: new Vector3(), r, rack: -1 }); s.r = r; s.rack = -1; s.at.set(0, 0.2, z).applyMatrix4(o.matrixWorld) })
    // 狙いの光は、狙っているラックか、見ている人にいちばん近い胴へ
    const rack = airMine.aim >= 0 ? airSpots.find((s) => s.rack === airMine.aim) : undefined, near = rack ?? airSpots.filter((s) => s.rack < 0).sort((p, q) => p.at.distanceTo(eye) - q.at.distanceTo(eye))[0]
    targets.set('gate', { key: 'gate', room: 'sky', pos: near.at, center: o.position, r: 0 })
    // 急浮上のあいだは体を通り抜けさせる（当たりは赤い柱で決める）
    solid.current = !!airU.uAir.value && !a!.result && !(a!.phase === 1 && now < a!.phaseAt) && !airInstances(b, now).some((i) => i.m === 'breach')
  }, -40)
  return <><Solid id="whale" blobs={WHALE_HULL} pose={(p, q) => { p.copy(whaleAt.p); q.copy(whaleAt.q); return solid.current && raid.b.mode === 'sky' && raid.b.status === 'running' }} /><group ref={g} visible={false} name="raid-sky-whale">
    <Whale drive={(w, dt) => {
      const { b, now } = raid, a = b.air
      const live2 = b.mode === 'sky' && a && b.status !== 'idle' && airU.uAir.value
      const br = live2 ? airInstances(b, now).find((i) => i.m === 'breach') : undefined
      const rush = br || (a && a.phase === 1 && now < a.phaseAt) ? 1 : 0
      w.t += dt * (0.9 + rush * 1.6)
      w.amp += ((live2 && a!.result ? 0.7 : 1 + 0.5 * rush) - w.amp) * Math.min(1, dt * 3)
      const pose = live2 ? whalePose(b, now) : null
      w.roll = pose?.roll ?? 0
      const o = live2 ? airOpen(b, now) : null, down = o ? ease(span(now, o.at, o.at + 500)) * (1 - ease(span(now, o.until - 700, o.until))) : a?.result === 'win' && live2 ? 0 : 0
      w.down = down
      const sum = live2 ? Object.values(a!.hits).reduce((x, y) => x + y, 0) : 0
      if (sum > v.was + 0.5) v.hurt = 1
      v.was = sum; v.hurt = Math.max(0, v.hurt - dt * 3.2); w.hurt = v.hurt * 0.5
      // 大技の間は、撃つ相手がくじらだと分かるように体が脈打つ
      if (live2 && a!.burst && !a!.burst.end && now > a!.burst.at + 1800) w.hurt = Math.max(w.hurt, 0.42 * (0.5 + 0.5 * Math.sin(now / 150)))
      const k = (w.t % 5.3) / 0.22; w.blink = k < 1 ? Math.sin(k * Math.PI) : 0
      const see = BODY.reduce((n, _, i) => Math.min(n, airSpots[i] ? airSpots[i].at.distanceTo(eye) - airSpots[i].r : 99), 99)
      w.near = live2 ? 1 - span(see, 0.2, 3) : 0
      w.free = live2 && a!.result === 'win' ? (now - a!.end!) / 1000 : -1
      if (w.free >= 0) for (let i = 0; i < 3; i++) if (w.free > 1.25 + i * 0.45 && w.free < 2 + i * 0.45) once(`${b.fight}:free${i}`, () => { const p = airSpots[BODY.length + i]?.at; if (p) { pop(p, 5, '#ffffff', '#ffe9a0', 0.6); cue('finish', p.x, p.y, p.z, 0.8) } })
      w.lights = live2 && a!.result === 'loss' ? 0.3 : 1 - 0.6 * down
      for (let i = 0; i < 3; i++) w.gone[i] = !!live2 && !!a!.broken[i]
    }} spots={(i, p, root) => {
      const { b, now } = raid, a = b.air
      if (b.mode !== 'sky' || !a) return
      const at = a.broken[i], s = (airSpots[BODY.length + i] ??= { at: new Vector3(), r: 1.5, rack: i })
      s.at.copy(p); s.r = 1.5; s.rack = at ? -1 : i
      if (at) bodies.delete(`rack${i}`); else bodies.set(`rack${i}`, root)
      if (at && !s0.broken[i]) { s0.broken[i] = true; if (now - at < 1500) { shatter(root.children[0], '#ffb14a', 0.6); pop(p, 4, '#3a4668', '#ffc45a'); cue('finish', p.x, p.y, p.z); say(`${RACK_NAME[i]}を破壊　${RACK_GAIN[i]}`, 2500) } }
    }} />
  </group></>
}

// ───────── 本編：空の nez-awas の当たり（姿は Bosses の Gate が動かす） ─────────
export function hostSpot(x: number, y: number, z: number) {
  airSpots.length = 1
  const s = (airSpots[0] ??= { at: new Vector3(), r: 1.9, rack: -1 })
  s.r = 1.9; s.rack = -1; s.at.set(x, y, z)
  return s.at
}
export { hostPose }

// ───────── 勝ち：データが戻ってくる ─────────
const SPOUT = 4300
function Cards() {
  const m = useRef<Mesh>(null), v = useMemo(() => new Vector3(), []), art = useMemo(() => { const map = cardAtlas(); return { map, g: cardGeometry(), m: cardMaterial(map), ball: burstMaterial(), halo: haloMaterial(), pull: intakeMaterial(map) } }, [])
  const orb = useRef<Mesh>(null), pull = useRef<Mesh>(null)
  useEffect(() => () => { for (const q of Object.values(art)) q.dispose() }, [art])
  useFrame(() => {
    const { b, now } = raid, a = b.mode === 'sky' ? b.air : undefined, age = a?.result === 'win' ? (now - a.end! - SPOUT) / 1000 : -1
    // 大技：頭の上へデータを集める
    const u = b.mode === 'sky' ? b.air?.burst : undefined, up = u && now >= u.at && !!airU.uAir.value ? now - u.at : -1, end = u?.end ?? (u ? u.at + MOVES.burst.warn + 450 : 0)
    orb.current!.visible = pull.current!.visible = up >= 0 && now < end + 250
    if (u && orb.current!.visible) {
      const k = up / MOVES.burst.warn, done = burstDone(b.air!), gone = span(now, end, end + 250), t = airU.uTA.value
      orb.current!.scale.setScalar(burstR(up) * ease(span(up, 900, 1900)) * (1 + (u.ok ? 0.25 : 1.6) * gone) * (1 + 0.025 * Math.sin(t * (6 + 16 * k))) + 1e-4)
      art.ball.uniforms.uP.value = Math.min(1, k); art.ball.uniforms.uT.value = t; art.ball.uniforms.uDone.value = Math.max(0, done); art.halo.uniforms.uT.value = t; art.halo.uniforms.uShow.value = (0.45 + 0.55 * k) * (1 - gone)
      art.pull.uniforms.uT.value = t; art.pull.uniforms.uShow.value = ease(span(up, 600, 2200)) * (1 - gone)
    }
    if (u?.end && now - u.end < 1500) once(b.fight + ':burst:end', () => {
      const big = u.ok ? 9 : 16
      pop(BURST_ORB, big, u.ok ? '#cfe6ff' : '#7a3b8f', u.ok ? '#8ff6ff' : '#ff6aa0'); pop([0, 95, 0], big * 0.6, '#ffffff', '#ffe9b0')
      cue('boom', ...BURST_ORB, 1.5); cue(u.ok ? 'finish' : 'hit', ...BURST_ORB)
    })
    m.current!.visible = !!airU.uAir.value && age > 0 && age < 16
    if (!m.current!.visible) return
    m.current!.position.copy(v.set(0, 3.4, 8).applyQuaternion(whaleAt.q).add(whaleAt.p)); art.m.uniforms.uAge.value = age
  })
  return <>
    <mesh ref={m} geometry={art.g} material={art.m} visible={false} frustumCulled={false} raycast={noPick} name="raid-sky-cards" />
    <group position={BURST_ORB} name="raid-sky-burst"><mesh ref={orb} geometry={sphere} material={art.ball} visible={false} renderOrder={3} raycast={noPick}><mesh material={art.halo} renderOrder={2} frustumCulled={false} raycast={noPick}><planeGeometry args={[6, 6]} /></mesh></mesh><mesh ref={pull} geometry={art.g} material={art.pull} visible={false} frustumCulled={false} raycast={noPick} /></group>
  </>
}

// ───────── 景色 ─────────
function World() {
  const g = useRef<Group>(null)
  const wake = useMemo<IUniform<Vector4>>(() => ({ value: new Vector4(0, -9, 0, 0) }), [])
  const m = useMemo(() => ({ sea: seaMaterial(wake), puff: cloudMaterial({ dark: '#6f8fbd', lit: '#fff', rim: '#fff', haze: '#b9dcf4', hazeAt: [46, 150], soft: 1.6 }, { uT: airU.uTA }) }), [wake])
  const geo = useMemo(() => ({ sea: seaGeometry(), puff: cloudGeometry(skyPuffs()) }), [])
  useEffect(() => () => { m.sea.dispose(); m.puff.dispose(); geo.sea.dispose(); geo.puff.dispose() }, [m, geo])
  const s = useMemo(() => ({ boltAt: 0, last: 0 }), [])
  useFrame(({ camera, gl, clock }, dt) => {
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    eye.setFromMatrixPosition(cam.matrixWorld)
    const { b, now } = raid, a = b.mode === 'sky' ? b.air : undefined, on = eye.y > 40
    airU.uAir.value = on ? 1 : 0; airU.uTA.value = clock.elapsedTime % 5000
    g.current!.visible = on
    // 勝つと、夜が明けて朝に戻る
    const dawn = a?.kind === 'whale' && a.result === 'win' && on
    const want = dawn ? (now > a!.end! + 1200 ? 0 : airU.uDay.value) : a ? Math.max(0, a.phase - 1) : 0
    const d = want - airU.uDay.value
    airU.uDay.value = (Math.abs(d) > 1.01 && !dawn) || !on ? want : airU.uDay.value + Math.sign(d) * Math.min(Math.abs(d), dt * (dawn ? 0.42 : 0.24))
    // 夜だけ、雲の中で光る
    if (airU.uDay.value > 1.4 && clock.elapsedTime > s.boltAt) s.boltAt = clock.elapsedTime + 4 + 5 * Math.abs(Math.sin(clock.elapsedTime * 3.3))
    const f = s.boltAt - clock.elapsedTime; airU.uBolt.value = airU.uDay.value > 1.4 ? Math.max(0, 1 - Math.abs(f - 0.8) * 8) * 0.8 : 0
    const day = airU.uDay.value, set = (mat: ShaderMaterial, u: string, k: keyof typeof PAL) => pal(mat.uniforms[u].value, k, day)
    set(m.sea, 'uDark', 'dark'); set(m.sea, 'uLit', 'lit'); set(m.sea, 'uRim', 'rim'); set(m.puff, 'uDark', 'puff'); set(m.puff, 'uLit', 'lit'); set(m.puff, 'uRim', 'rim'); set(m.puff, 'uHaze', 'haze')
    if (!a || a.kind !== 'whale') return
    if (!airInstances(b, now).some((i) => i.m === 'breach')) wake.value.set(0, -9, 0, 0)
    if (a.phase === 1 && now > a.phaseAt - 5500 && now < a.phaseAt - 5000) once(b.fight + ':air:intro', () => splash([0, CLOUD_Y - 2, INTRO_Z]))
    if (a.phase === 1 && now < a.phaseAt) wake.value.set(0, INTRO_Z, now < a.phaseAt - 5500 ? ease(span(now, a.phaseAt - 7000, a.phaseAt - 5500)) * 0.6 : 0, span(now, a.phaseAt - 5500, a.phaseAt - 3800))
    // 勝ち：潮を吹く。データの絵札は Cards が降らせる
    if (a.result === 'win' && on) for (let i = 0; i < 3; i++) if (now > a.end! + SPOUT + i * 1500 && now < a.end! + SPOUT + i * 1500 + 600) once(`${b.fight}:spout${i}`, () => { pop(new Vector3(0, 3.6, 8).applyQuaternion(whaleAt.q).add(whaleAt.p), 3.4, '#f2fbff', '#ffffff', 1); cue('chime', undefined, 0, 0, 0.9, i * 0.05) })
  }, -90)
  return <group ref={g} visible={false} name="raid-sky-world">
    <mesh geometry={geo.sea} material={m.sea} position-y={SEA_Y} frustumCulled={false} raycast={noPick} />
    <mesh geometry={geo.puff} material={m.puff} frustumCulled={false} renderOrder={2} raycast={noPick} />
    <Column wake={wake} />
  </group>
}
/** 雲の上にいる人には描かない地上の物 */
export function Ground({ children }: { children: ReactNode }) {
  const g = useRef<Group>(null)
  useFrame(() => { g.current!.visible = !airU.uAir.value }, -80)
  return <group ref={g}>{children}</group>
}

export function SkyFight() {
  return <>
    <World /><Lift /><Judge /><WhaleBoss /><Shield /><Band /><Wall /><Rings /><Cards />
    {Array.from({ length: ORBS }, (_, i) => <Orb key={i} i={i} />)}
    {pops.map((_, i) => <PopSlot key={i} i={i} />)}
  </>
}
export const onHostField = () => airField.host
