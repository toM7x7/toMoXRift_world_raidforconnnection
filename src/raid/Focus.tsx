/**
 * どこへ攻撃が入るかと、当たった手ごたえ。見た目だけ（攻撃の計算は combat.tsx）。
 *   Mark    … いま攻撃が入る部位そのものを光らせる。届くときはカードの色で脈打ち、遠いときは白っぽく弱い
 *   Strikes … 当たるたびに、カードごとに違う形で弾ける。仲間の攻撃も、その人のカードの色と形で小さく出る
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, Color, MathUtils, PlaneGeometry, ShaderMaterial, Vector3, type Camera, type Group, type Mesh, type Object3D } from 'three'
import { AIR_REACH, aim, airMine, airReach, attackDistance, attackFacing, combatProbe, spots, targets } from './combat'
import { CARDS, CARD_IDS, type CardId } from './content'
import { inClash } from './Clash'
import { raid } from './director'
import { lab } from './debuffs'
import { isDown, locked, me } from './player'
import { keyOpen } from './rules'
import type { PartId } from './parts'
import { cue } from './sound'
import { roster } from './sync'

/** 部位の実体（姿の側が毎コマ渡す）。空のラックは rack0〜2 */
export const bodies = new Map<PartId | `rack${number}`, Object3D>()
/** 検査用 */
export const focusProbe = { part: '', ready: false, shown: 0, strikes: 0, ally: 0 }

const SLOTS = 14
function markMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { uColor: { value: new Color() }, uK: { value: 0 }, uHit: { value: 0 }, uT: { value: 0 }, uReady: { value: 0 } },
    vertexShader: `uniform float uReady;varying vec3 vN,vV;varying float vY;
      void main(){vec4 w=modelMatrix*vec4(position,1.);vec3 n=normalize(mat3(modelMatrix)*normal);w.xyz+=n*(.025+.02*uReady);
        vec4 v=viewMatrix*w;vN=normalize(mat3(viewMatrix)*n);vV=normalize(-v.xyz);vY=w.y;gl_Position=projectionMatrix*v;}`,
    fragmentShader: `uniform vec3 uColor;uniform float uK,uHit,uT,uReady;varying vec3 vN,vV;varying float vY;
      void main(){float f=1.-abs(dot(normalize(vN),normalize(vV)));float rim=pow(f,1.7);
        float beat=.5+.5*sin(uT*6.5);float band=smoothstep(.86,1.,fract(vY*.55-uT*.9));
        float a=mix(.12+.5*rim,.4+.2*beat+.7*rim+.35*band,uReady);
        vec3 c=mix(uColor,vec3(1.),clamp(rim*.45+uHit*.85,0.,1.));
        gl_FragColor=vec4(c,clamp((a+uHit*.6)*uK,0.,.94));
        #include <colorspace_fragment>
      }`,
  })
}

/** kind は CARD_IDS の順：盾の六角・斬撃・貫き・走査枠・葉・立方体 */
function strikeMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, toneMapped: false, blending: AdditiveBlending,
    uniforms: { uKind: { value: 0 }, uA: { value: 0 }, uSeed: { value: 0 }, uColor: { value: new Color() }, uHot: { value: new Color() }, uPow: { value: 1 } },
    vertexShader: 'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uKind,uA,uSeed,uPow;uniform vec3 uColor,uHot;varying vec2 p;
      mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
      float hex(vec2 q){q=abs(q);return max(q.x*.866+q.y*.5,q.y);}
      float line(float d,float w){return smoothstep(w,w*.25,abs(d));}
      void main(){
        float a=uA,o=1.-a,e=1.-pow(o,3.),r=length(p),s=0.,h=0.;
        if(uKind<.5){vec2 q=rot(uSeed*.3)*p;float d=hex(q);s=line(d-.2-.66*e,.11*o+.012)+.7*line(d-.1-.4*e,.07*o+.01);
          s+=.3*step(d,.2+.66*e)*o*o;h=.6*line(d-.2-.66*e,.03);}
        else if(uKind<1.5){for(int i=0;i<2;i++){float g=float(i);vec2 q=rot(uSeed+g*1.75)*p;float y=q.y-.3*q.x*q.x+.12;
            float t=clamp(a*2.6-g*.35,0.,1.);float w=.2*max(0.,1.-q.x*q.x*1.1)*(1.-.6*a);
            float on=smoothstep(t*2.4-1.2,t*2.4-1.45,q.x)*step(.001,t);s+=smoothstep(w,w*.3,abs(y))*on*(1.-a*a)*1.3;h+=smoothstep(w*.42,0.,abs(y))*on*o;}}
        else if(uKind<2.5){vec2 q=rot(uSeed*.12)*p;float v=exp(-abs(q.x)*(26.+60.*a))*smoothstep(1.,.1,abs(q.y));float u=exp(-abs(q.y)*(30.+50.*a))*smoothstep(.85,.1,abs(q.x));
          s=(v+.8*u)*o*1.5+line(r-.12-.75*e,.06*o+.008)+.6*line(r-.05-.42*e,.04*o+.006);h=(v+u)*o;}
        else if(uKind<3.5){float z=.92-.5*e;vec2 q=abs(p);float c=max(q.x,q.y);s=line(c-z,.05)*step(z*.5,min(q.x,q.y))*(1.-a*a);
          s+=line(p.y-(1.-2.*a)*z,.045)*step(q.x,z)*.9*o+.16*step(c,z)*o;h=line(p.y-(1.-2.*a)*z,.015)*step(q.x,z)*o;}
        else if(uKind<4.5){float n=7.,t=atan(p.y,p.x)+uSeed+e*.9;float k=6.28318/n;t=mod(t+k*.5,k)-k*.5;vec2 q=vec2(cos(t),sin(t))*r-vec2(.2+.52*e,0.);
          q=rot(.5)*q;float d=length(vec2(q.x*.95,q.y*2.6))-.2*(1.-.5*a);s=smoothstep(.03,-.04,d)*o*1.2+.5*line(r-.15-.4*e,.03);h=smoothstep(.02,-.02,abs(q.y)-.012)*step(d,0.)*o;}
        else {for(int i=0;i<9;i++){float g=float(i)*2.4+uSeed;vec2 q=rot(g+a*2.)*(p-vec2(cos(g),sin(g))*(.18+(.4+.3*fract(g*3.7))*e));
            float z=(.15-.07*fract(g*1.9))*(1.-.6*a);float c=max(abs(q.x),abs(q.y));s+=smoothstep(z,z*.85,c)*(.45+.8*step(z*.62,c))*o;}h=0.;}
        float core=exp(-r*(5.+9.*a))*o*o*1.5;s*=smoothstep(1.,.86,r);
        vec3 c=uColor*s*1.25+mix(uHot,vec3(1.),.6)*(h*.9+core);
        gl_FragColor=vec4(c*uPow,1.);
        #include <colorspace_fragment>
      }`,
  })
}
/** 打つ間隔(秒)・大きさ・続く長さ(秒)・音の高さと大きさ */
const FEEL: Record<CardId, [gap: number, size: number, life: number, rate: number, gain: number]> = {
  defense: [0.62, 1.15, 0.5, 0.8, 1.15], exec: [0.24, 1.15, 0.3, 1.25, 0.8], remote: [0.78, 1.45, 0.5, 0.68, 1.4],
  monitor: [0.5, 0.9, 0.42, 1.7, 0.7], repair: [0.56, 0.95, 0.55, 1.5, 0.75], user: [0.42, 1, 0.4, 1, 1],
}
export const CARD_HOT: Record<CardId, string> = { defense: '#bfe6ff', exec: '#ffd28a', remote: '#fff3b0', monitor: '#d6fff6', repair: '#eaffc8', user: '#dff4ff' }

const POOL = 10
export function Focus() {
  const mark = useRef<Group>(null), burst = useRef<Group>(null)
  const art = useMemo(() => ({ mark: markMaterial(), plane: new PlaneGeometry(2, 2), hits: Array.from({ length: POOL }, strikeMaterial) }), [])
  useEffect(() => () => { art.mark.dispose(); art.plane.dispose(); for (const m of art.hits) m.dispose() }, [art])
  const s = useMemo(() => ({
    of: null as Object3D | null, list: [] as Mesh[], k: 0, hit: 0, next: 0, n: 0, slot: 0,
    born: new Float32Array(POOL).fill(-1e9), life: new Float32Array(POOL), eye: new Vector3(), dir: new Vector3(), at: new Vector3(), v: new Vector3(), near: new Vector3(), cam: null as Camera | null,
    seen: new Map<string, { fight: string; dmg: number; p: Partial<Record<string, number>>; at: number }>(), white: new Color('#dfe8f5'), tint: new Color(),
  }), [])
  /** 近くて部位が画面の外にあるときは、弾けだけを画面の内側に寄せる */
  const inView = (at: Vector3) => {
    const c = s.cam
    if (!c) return at
    s.v.copy(at).applyMatrix4(c.matrixWorldInverse)
    const e = c.projectionMatrix.elements, hx = (0.72 / e[0]) * -s.v.z, hy = (0.72 / e[5]) * -s.v.z
    if (s.v.z > -0.6 || (Math.abs(s.v.x) <= hx && Math.abs(s.v.y) <= hy)) return at
    s.v.x = MathUtils.clamp(s.v.x, -hx, hx); s.v.y = MathUtils.clamp(s.v.y, -hy, hy)
    return s.near.copy(s.v.applyMatrix4(c.matrixWorld))
  }
  const strike = (card: CardId, at: Vector3, t: number, small: boolean) => {
    const i = s.slot++ % POOL, u = art.hits[i].uniforms, m = burst.current!.children[i], [, size, life] = FEEL[card], d = s.eye.distanceTo(at)
    // 遠くでも見え、近くでも画面をふさがない大きさ
    const w = MathUtils.clamp(d * 0.2, 0.8, 3.4) * size * (small ? 0.62 : 1)
    if (!small) at = inView(at)
    s.v.copy(s.eye).sub(at).normalize()
    m.position.copy(at).addScaledVector(s.v, Math.min(0.7, d * 0.12))
    m.position.x += Math.sin(s.n * 2.4) * w * 0.13; m.position.y += Math.cos(s.n * 1.7) * w * 0.13
    m.scale.setScalar(w)
    u.uKind.value = CARD_IDS.indexOf(card); u.uSeed.value = s.n * 1.9 % 6.283; u.uColor.value.set(CARDS[card].color); u.uHot.value.set(CARD_HOT[card]); u.uPow.value = small ? 0.75 : 1
    s.born[i] = t; s.life[i] = life; s.n++
  }
  useFrame(({ camera, gl, clock }, dt) => {
    const t = clock.elapsedTime, b = raid.b, xr = gl.xr.isPresenting, cam = xr ? gl.xr.getCamera() : camera
    cam.getWorldPosition(s.eye); cam.getWorldDirection(s.dir); s.cam = cam
    const room = raid.myRoom, key = room === 'arena' || room === 'sky' ? 'gate' : room === 'inner' ? 'core' : null
    const on = !!key && raid.member && b.status === 'running' && raid.now >= b.actStartS && b.act !== 5 && lab.get().consent && !isDown() && !inClash() && keyOpen(b, key, raid.left, raid.now)
    const tg = key && targets.get(key)

    // ── いま攻撃が入る所 ──
    const id = !on ? null : room === 'sky' ? (airMine.aim >= 0 ? (`rack${airMine.aim}` as const) : null) : aim[key!]
    const body = id ? bodies.get(id) ?? null : null
    let ready = false
    if (on && !locked()) {
      if (room === 'sky') { const r = airReach(s.eye, s.dir); ready = r.facing && r.near <= CARDS[me.card].reach * AIR_REACH }
      else ready = attackFacing(key as 'gate' | 'core') && attackDistance(key as 'gate' | 'core') <= CARDS[me.card].reach
    }
    if (body !== s.of) { s.of = body; s.k = 0; s.list = []; body?.traverse((o) => { if ((o as Mesh).isMesh && s.list.length < SLOTS && !((o as Mesh).material as { transparent?: boolean }).transparent) s.list.push(o as Mesh) }) }
    s.k = MathUtils.damp(s.k, body && body.visible ? 1 : 0, 10, dt)
    s.hit = Math.max(0, s.hit - dt * 5)
    const u = art.mark.uniforms
    u.uT.value = t; u.uHit.value = s.hit; u.uReady.value = MathUtils.damp(u.uReady.value, ready ? 1 : 0, 12, dt); u.uK.value = s.k
    u.uColor.value.copy(s.tint.set(CARDS[me.card].color).lerp(s.white, 1 - u.uReady.value))
    const g = mark.current!
    g.visible = !!body && s.k > 0.02
    let shown = 0
    for (let i = 0; i < SLOTS; i++) {
      const m = g.children[i] as Mesh, from = s.list[i]
      m.visible = !!from && from.visible
      if (!m.visible) continue
      m.geometry = from.geometry; m.matrixWorld.copy(from.matrixWorld); shown++
    }
    focusProbe.part = id ?? ''; focusProbe.ready = ready; focusProbe.shown = g.visible ? shown : 0

    // ── 自分の攻撃 ──
    if (combatProbe.attacking && tg && t >= s.next) {
      const [gap, , , rate, gain] = FEEL[me.card]
      s.next = t + gap; s.hit = 1
      strike(me.card, tg.pos, t, false); focusProbe.strikes++
      cue('hit', tg.pos.x, tg.pos.y, tg.pos.z, gain, 0, rate)
    }
    // ── 仲間の攻撃：その人のダメージが増えるたび（0.5 秒ごと） ──
    if (tg) for (const r of roster.all()) {
      if (r.self || r.fight !== b.fight || !r.dmgK) continue
      const q = s.seen.get(r.id), dmg = r.dmgK[key!]
      if (!q || q.fight !== b.fight) { s.seen.set(r.id, { fight: b.fight, dmg, p: { ...r.dmgP }, at: t }); continue }
      if (dmg <= q.dmg + 1e-6) continue
      const part = Object.entries(r.dmgP ?? {}).find(([k, v]) => v! > (q.p[k] ?? 0) + 1e-6)?.[0] as PartId | undefined
      q.dmg = dmg; q.p = { ...r.dmgP }
      if (!on || t - q.at < 0.4) continue
      q.at = t; strike(b.cards[r.id] ?? 'user', s.at.copy((part && spots.get(part)) || tg.pos), t, true); focusProbe.ally++
    }
    burst.current!.visible = false
    for (let i = 0; i < POOL; i++) {
      const m = burst.current!.children[i], a = (t - s.born[i]) / s.life[i]
      m.visible = a >= 0 && a < 1 && !!room
      if (!m.visible) continue
      burst.current!.visible = true
      cam.getWorldQuaternion(m.quaternion); art.hits[i].uniforms.uA.value = a
    }
  }, -30)
  return <>
    <group ref={mark} name="raid-mark" visible={false}>
      {Array.from({ length: SLOTS }, (_, i) => <mesh key={i} material={art.mark} matrixAutoUpdate={false} matrixWorldAutoUpdate={false} frustumCulled={false} renderOrder={12} raycast={() => {}} />)}
    </group>
    <group ref={burst} name="raid-strikes" visible={false}>
      {art.hits.map((m, i) => <mesh key={i} geometry={art.plane} material={m} frustumCulled={false} renderOrder={60} raycast={() => {}} />)}
    </group>
  </>
}
