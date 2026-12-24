/**
 * 戦闘中に変わるステージの見た目と、床の外の危険。いつ・どれだけ変わるかは stageRules.ts。
 *   <Stage/>  床・外の景色・舞う粒・明かり
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { BufferGeometry, Color, DirectionalLight, Float32BufferAttribute, HemisphereLight, ShaderMaterial, Vector3, type Group, type Material, type Mesh, type WebGLRenderer } from 'three'
import { rng } from './Architecture'
import { once, raid } from './director'
import { live, teleportTo } from './engine'
import { ease, span, useStudio } from './fx'
import { answer, hurt, isDown, say } from './player'
import { activeInstances } from './rules'
import { stageNow } from './Sink'
import { cue, roarOf } from './sound'
import { backOnFloor, dropOf, nearestTile, onHole, overEdge, REACH, stageOf, STAGE_KINDS, type StageKind } from './stageRules'
import { floorMaterial, floorU, stageU } from './stageFloor'
import { SCENERY, sceneryMaterial, stormClouds } from './stageScenery'
import { cloudGeometry, cloudMaterial } from './clouds'
import { targets } from './combat'
import { airU, HEMI, pal, palN, SUN } from './skyU'

/** 検査用。いまのステージと、抜けているマス */
export const stageProbe = { kind: '' as string, k: 0, tiles: [] as boolean[], open: false, pushed: 0 }

/** 見ている場所が広場側か（内部層・監視室からは見せない） */
const eye = new Vector3()

/** 描画プログラムができあがっているか。できる前に使うと、終わるまで画面が止まる */
const built = (gl: WebGLRenderer, m: Material) => !!(gl.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram?.isReady()

const LIGHT: Record<StageKind | 'base', [string, string, number, string, number]> = {
  // 上の色・下の色・強さ・日ざしの色・強さ
  base: ['#c8dcff', '#997681', 1.35, '#ffe5ca', 1.6],
  magma: ['#b9a0ad', '#ff7a35', 1.45, '#ffc79a', 1.5],
  frost: ['#cdeeff', '#4aa3bd', 1.5, '#e6f6ff', 1.7],
  storm: ['#b9a9ea', '#5f4a86', 1.3, '#ffe2b0', 1.5],
  void: ['#8fb4ff', '#8a2350', 1.15, '#ffd9e6', 1.35],
}
function Lights() {
  const hemi = useRef<HemisphereLight>(null), sun = useRef<DirectionalLight>(null)
  const c = useMemo(() => new Color(), [])
  useFrame(() => {
    // 雲の上では、空の時刻の色で照らす
    if (airU.uAir.value) {
      const day = airU.uDay.value
      pal(hemi.current!.color, 'sky', day); pal(hemi.current!.groundColor, 'ground', day); hemi.current!.intensity = palN(HEMI, day) + airU.uBolt.value * 0.8
      pal(sun.current!.color, 'sun', day); sun.current!.intensity = palN(SUN, day)
      return
    }
    const s = stageNow.v, a = LIGHT.base, b = LIGHT[s.kind], k = ease(s.k), f = stageU.uFlash.value
    hemi.current!.color.set(a[0]).lerp(c.set(b[0]), k); hemi.current!.groundColor.set(a[1]).lerp(c.set(b[1]), k)
    hemi.current!.intensity = a[2] + (b[2] - a[2]) * k + f * 0.9
    sun.current!.color.set(a[3]).lerp(c.set(b[3]), k); sun.current!.intensity = a[4] + (b[4] - a[4]) * k
  })
  return <>
    <hemisphereLight ref={hemi} args={['#c8dcff', '#997681', 1.35]} />
    <directionalLight ref={sun} position={[6, 14, 10]} color="#ffe5ca" intensity={1.6} castShadow shadow-mapSize-width={2048} shadow-mapSize-height={2048}
      shadow-camera-left={-20} shadow-camera-right={20} shadow-camera-top={20} shadow-camera-bottom={-20} shadow-normalBias={0.04} />
  </>
}

/** 火の粉・雪・雨つぶ・消えたデータのかけら。見ている人のまわりだけに出す */
function Motes() {
  const mesh = useRef<Mesh>(null)
  const geo = useMemo(() => {
    const N = 460, rand = rng(5), g = new BufferGeometry(), pos: number[] = [], q: number[] = [], seed: number[] = []
    for (let i = 0; i < N; i++) {
      const p = [rand(), rand(), rand()], s = [rand(), rand()]
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(...p); q.push(x, y); seed.push(...s) }
    }
    g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('q', new Float32BufferAttribute(q, 2)); g.setAttribute('seed', new Float32BufferAttribute(seed, 2))
    return g
  }, [])
  const mat = useMemo(() => new ShaderMaterial({
    uniforms: { ...stageU, uK: { value: 0 } }, transparent: true, depthWrite: false, toneMapped: false, premultipliedAlpha: true,
    vertexShader: `attribute vec2 q,seed;uniform float uT,uKind;varying vec2 vQ;varying float vS,vA;
      void main(){vec3 B=vec3(26.,13.,26.);vec3 vel=uKind<.5?vec3(.5,.75+seed.x*1.1,-.3):uKind<1.5?vec3(-.9,-.75-seed.x*.6,.5):uKind<2.5?vec3(1.6,-9.-4.*seed.x,.6):vec3(0.,.55+seed.x*.6,0.);
        vec3 c=vec3(cameraPosition.x,6.4,cameraPosition.z);vec3 w=position*B+vel*uT;w.xz+=.5*vec2(sin(uT*(.7+seed.x)+seed.y*40.),cos(uT*(.6+seed.y)+seed.x*30.))*(uKind>1.5?0.:1.);
        w=mod(w-c+B*.5,B)-B*.5+c;vec4 v=viewMatrix*vec4(w,1.);
        float s=uKind<.5?.018+.03*seed.y*seed.y:uKind<1.5?.016+.028*seed.y:uKind<2.5?.009:.03+.05*seed.y;vec2 o=q*s;if(uKind>1.5&&uKind<2.5)o.y*=26.;
        v.xy+=o;vQ=q;vS=seed.x;float d=-v.z;vA=smoothstep(.7,2.2,d)*smoothstep(13.,8.,d);gl_Position=projectionMatrix*v;}`,
    fragmentShader: `uniform float uKind,uK,uT;varying vec2 vQ;varying float vS,vA;
      void main(){float r=length(vQ),a;vec3 c;
        if(uKind<.5){a=smoothstep(1.,.2,r)*(vS<.72?1.:.45)*(.55+.45*sin(uT*(5.+9.*vS)+vS*50.));c=vS<.72?mix(vec3(1.,.28,.03),vec3(1.,.78,.32),smoothstep(.6,.0,r)):vec3(.12,.1,.1);}
        else if(uKind<1.5){a=smoothstep(1.,.35,r)*.85;c=vec3(.86,.95,1.);}
        else if(uKind<2.5){a=(1.-abs(vQ.x))*(1.-abs(vQ.y))*.38;c=vec3(.72,.75,1.);}
        else{vec2 q=abs(vQ);float m=max(q.x,q.y);if(m>.9)discard;a=step(.62,m)*.85+.12;c=vS<.65?vec3(.1,.75,1.):vec3(1.,.12,.42);}
        a*=vA*uK;if(a<.01)discard;gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*a,a*(uKind<.5&&vS<.72?.25:.9));}`,
  }), [])
  useEffect(() => () => { geo.dispose(); mat.dispose() }, [geo, mat])
  useFrame(() => { const k = ease(stageNow.v.k); mat.uniforms.uK.value = k; mesh.current!.visible = k > 0.02 })
  return <mesh ref={mesh} geometry={geo} material={mat} visible={false} frustumCulled={false} renderOrder={6} raycast={() => {}} name="raid-stage-motes" />
}

export function Stage() {
  const root = useRef<Group>(null), floor = useRef<Mesh>(null)
  const env = useStudio()
  const mat = useMemo(floorMaterial, [])
  const scenery = useMemo(() => STAGE_KINDS.map((k) => ({ k, g: SCENERY[k](), m: sceneryMaterial(k) })), [])
  const clouds = useRef<Mesh>(null)
  const cloud = useMemo(() => ({ g: cloudGeometry(stormClouds()), m: cloudMaterial({ dark: '#1d1738', lit: '#a390bd', rim: '#e8c7c4', haze: '#4c3d66', hazeAt: [30, 110], flash: '#b9b0ff' }, stageU, true) }), [])
  const s = useMemo(() => ({ grace: 0, spoke: '', hole: 0, flashAt: 0, tiles: new Map<string, boolean[]>(), rumble: 0, built: false }), [])
  useEffect(() => () => { mat.dispose(); cloud.g.dispose(); cloud.m.dispose(); scenery.forEach((q) => { q.g.dispose(); q.m.dispose() }) }, [mat, scenery, cloud])
  useEffect(() => { scenery.forEach((q) => { q.m.envMap = env; q.m.envMapIntensity = q.k === 'frost' ? 0.7 : 0.25 }) }, [env, scenery])
  useFrame(({ camera, gl, clock }) => {
    const { b, now } = raid, st = (stageNow.v = stageOf(b, now)), t = clock.elapsedTime
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    cam.getWorldPosition(eye)
    const near = Math.abs(eye.x) < 34 && eye.y < 58
    root.current!.visible = near && (st.k > 0 || st.warn > 0)
    // 床の模様は組み立てに 7 秒ほどかかる。途中から入った人を固まらせないよう、できるまで元の床を見せておく（Warm.tsx が頼む。来ないときは 40 秒で出す）
    floor.current!.visible = s.built ||= built(gl, mat) || t > 40
    const u = stageU, i = STAGE_KINDS.indexOf(st.kind)
    // 見ている種類は、消えきるまで替えない
    u.uKind.value = i; u.uT.value = t; u.uWarn.value = st.warn; u.uHeal.value = b.status === 'won' ? 1 : 0; u.uFrom.value.set(st.from[0], st.from[1])
    u.uWave.value = st.k >= 1 ? ((st.after ?? 9) < 1.6 ? REACH + 30 * st.after! : 400) : st.k * REACH * (0.35 + 0.65 * st.k); u.uSky.value = near ? ease(span(st.k, 0.15, 0.9)) : 0
    scenery.forEach((_, j) => { const m = root.current!.children[2 + j]; m.visible = j === i && st.k > 0 })
    clouds.current!.visible = st.kind === 'storm' && st.k > 0
    // 稲光：雷雲のときだけ、3〜7 秒おき
    if (st.kind === 'storm' && st.k > 0.4 && t > s.flashAt) s.flashAt = t + 3 + 4 * Math.abs(Math.sin(t * 7.3))
    const f = s.flashAt - t, ft = st.kind === 'storm' ? Math.max(0, 1 - Math.abs(f - 0.9) * 9) + 0.6 * Math.max(0, 1 - Math.abs(f - 0.62) * 14) : 0
    u.uFlash.value = Math.min(1, ft)
    const foe = targets.get('gate')?.center
    if (foe) floorU.uBoss.value.set(foe.x, foe.z, 3.1)

    const ha = b.act === 6 && b.air?.kind === 'host' ? b.air : undefined
    stageNow.air = ha ? span(now, ha.phaseAt - 6400, ha.phaseAt - 2600) * (1 - (ha.result ? span(now, ha.end! + 300, ha.end! + 2300) : 0)) : 0
    // ── 床抜け ──
    const inst = b.status === 'running' ? activeInstances(b, now, 'arena').find((q) => q.def.shape.type === 'tiles') : undefined
    const h = floorU.uHole.value
    const me = raid.everyone.find((p) => p.self), here = raid.member && raid.myRoom === 'arena' && !isDown() && !!me && me.y < 1.6
    stageProbe.open = false
    if (inst) {
      let tiles = s.tiles.get(inst.key)
      if (!tiles) { const at = now - inst.t; tiles = dropOf(b, inst.seed, at + inst.warnMs, at + inst.totalMs); s.tiles.clear(); s.tiles.set(inst.key, tiles) }
      const warn = inst.t / inst.warnMs, open = span(inst.t, inst.warnMs, inst.warnMs + 380) * (1 - span(inst.t, inst.totalMs - 450, inst.totalMs))
      tiles.forEach((gone, k) => { h[k] = !gone ? 0 : inst.t < inst.warnMs ? -Math.max(0.02, warn) : open >= 0.999 ? 1 : Math.max(0.001, open) })
      stageProbe.tiles = tiles; stageProbe.open = open >= 0.999
      const bad = here && onHole(tiles, me!.x, me!.z)
      if (inst.t < inst.warnMs && here) say(`${b.act === 1 ? '受付AI' : 'nez-awas'}「${inst.def.say}」 ${bad ? '移動！' : 'ここは残る'}`, 300)
      if (inst.t >= inst.warnMs) once(inst.key + ':snd', () => { cue('boom', me?.x ?? 0, 0, me?.z ?? 0, 0.8) })
      if (stageProbe.open && bad && performance.now() > s.grace) {
        s.grace = performance.now() + 1500
        const [x, z] = nearestTile(tiles, me!.x, me!.z)
        hurt(inst.def.hit.bars ?? 1)
        if (!isDown()) { teleportTo([x, 0, z], undefined); answer('床が抜けた！　赤いマスは避けよう', 1500) }
      }
    } else if (b.act === 6 && b.air?.kind === 'host') {
      // 空中戦：マスがばらばらの順に抜けて、床がなくなる。決着がつくと戻る
      const a = b.air, t0 = a.phaseAt - 6800, back = a.result ? span(now, a.end! + 300, a.end! + 1700) : 0
      for (let k = 0; k < h.length; k++) {
        const off = t0 + ((k * 37) % 56) * 32, open = span(now, off, off + 420) * (1 - back)
        h[k] = open > 0 ? Math.min(1, open) : back ? 0 : -span(now, t0 - 4200, t0)
      }
      if (now > t0 && now < t0 + 2600 && s.rumble !== Math.floor((now - t0) / 420)) { s.rumble = Math.floor((now - t0) / 420); cue('boom', ((s.rumble * 7) % 5) * 4 - 8, 0, ((s.rumble * 3) % 5) * 4 - 8, 0.7) }
    } else if (h.some((q) => q !== 0)) h.fill(0)

    // ── 床の外 ──
    stageProbe.kind = st.k > 0 ? st.kind : ''; stageProbe.k = st.k
    if (here && live.zone === 'arena' && b.status === 'running' && overEdge(st, me!.x, me!.z) && performance.now() > s.grace) {
      s.grace = performance.now() + 1200; stageProbe.pushed++
      const [x, z] = backOnFloor(me!.x, me!.z)
      hurt(1)
      if (!isDown()) { teleportTo([x, 0, z], undefined); answer(st.kind === 'magma' ? '溶岩だ！　床の外は体力が減る' : st.kind === 'frost' ? '氷の海だ！　床の外は体力が減る' : st.kind === 'storm' ? '雲の切れ間だ！　床の外は体力が減る' : 'ここはもう無い！　床の外は体力が減る', 1600) }
    }
    // ── 音 ──
    if (st.warn > 0 && b.status === 'running') {
      const k = Math.floor(st.warn * 4)
      if (s.rumble !== k) { s.rumble = k; cue('step', st.from[0], 0.4, st.from[1], 0.8 + 0.3 * k) }
      once(`${b.fight}:nest${b.act}:warn`, () => cue(b.act === 1 ? roarOf() : 'roar', st.from[0], 4, st.from[1], 1.1))
    }
    if (st.k > 0 && st.k < 1 && b.status === 'running') once(`${b.fight}:nest${b.act}:go`, () => { cue('boom', st.from[0], 0.5, st.from[1], 1.4); cue('fire', st.from[0], 0.5, st.from[1], 0.8, 0.25) })
  }, -60)
  return <>
    <Lights />
    <group ref={root} name="raid-stage" visible={false}>
      <mesh ref={floor} rotation-x={-Math.PI / 2} position={[0, 0.0045, -38]} material={mat} renderOrder={-1} raycast={() => {}}><planeGeometry args={[220, 104]} /></mesh>
      <mesh ref={clouds} geometry={cloud.g} material={cloud.m} frustumCulled={false} renderOrder={4} raycast={() => {}} name="raid-stage-clouds" />
      {scenery.map((q) => <mesh key={q.k} geometry={q.g} material={q.m} frustumCulled={false} raycast={() => {}} name={'raid-stage-' + q.k} />)}
    </group>
    <Motes />
  </>
}

