/**
 * 床の円の「予兆・頂点・消え際」。判定は gimmicks.tsx、ここは見た目だけ。
 *   Omen  … 予告の床。縁の線が当たりの半径。内側の円が縁に届いた瞬間が判定
 *   Blasts … 判定の瞬間に立ち上がる柱・飛び散るかけら・床を走る輪・焦げ跡（約 2.4 秒）
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, CylinderGeometry, DoubleSide, IcosahedronGeometry, MathUtils, NormalBlending, Object3D, PlaneGeometry, ShaderMaterial, type Group, type InstancedMesh, type Mesh } from 'three'
import { NOISE } from './fx'

export type Element = 'lava' | 'data' | 'ice' | 'link'
const INK: Record<Element, [string, string, string]> = {
  lava: ['#ff3a12', '#ff9a2a', '#fff0b8'],
  data: ['#e0123a', '#ff3b57', '#ffd3c8'],
  ice: ['#2a9dff', '#7fe8ff', '#f2feff'],
  link: ['#0fbf92', '#5dffd0', '#f0fff6'],
}
const flat = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
const column = new CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, 0.5, 0)
/** 角ばった岩。球の頂点を不ぞろいに押し引きする */
const rock = (() => {
  const g = new IcosahedronGeometry(1, 1), p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const k = 0.72 + 0.42 * Math.abs(Math.sin(x * 12.9 + y * 7.3 + z * 4.1) * Math.cos(y * 9.7 - z * 5.3))
    p.setXYZ(i, x * k, y * k * 0.8, z * k)
  }
  g.computeVertexNormals()
  return g
})()
const kindId: Record<Element, number> = { lava: 0, data: 1, ice: 2, link: 3 }
const paint = (m: ShaderMaterial, k: Element) => {
  m.uniforms.uA.value.set(INK[k][0]); m.uniforms.uB.value.set(INK[k][1]); m.uniforms.uC.value.set(INK[k][2]); m.uniforms.uKind.value = kindId[k]
}
const base = () => ({ uA: { value: new Color() }, uB: { value: new Color() }, uC: { value: new Color() }, uKind: { value: 0 }, uP: { value: 0 }, uTime: { value: 0 }, uR: { value: 1 } })

/** 予告の床の材質。p は 0→1 で判定 */
export function omenMaterial() {
  return new ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false, uniforms: base(),
    vertexShader: `varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      uniform vec3 uA,uB,uC; uniform float uP,uTime,uR,uKind; varying vec2 p;
      ${NOISE}
      vec2 cell(vec2 q){ // ひび：いちばん近い 2 点の差
        vec2 n=floor(q),f=fract(q); float a=9.,b=9.;
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 o=vec2(h21(n+g),h21(n+g+31.7));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}
        return vec2(a,b-a);}
      void main(){
        float r=length(p); if(r>1.)discard;
        float w=1./uR; // 1 m
        float rim=smoothstep(1.-.13*w,1.-.1*w,r);
        // 縁：外が黒、内が白の二重線。床が何色でも境目が読める
        float ink=smoothstep(1.-.085*w,1.-.07*w,r),chalk=smoothstep(1.-.17*w,1.-.155*w,r)*(1.-ink);
        float inner=smoothstep(1.-.42*w,1.-.13*w,r)*.34;
        float clock=smoothstep(uP+.004,uP-.02*w-.004,r);
        float front=smoothstep(.13*w,.0,abs(r-uP))*step(.02,uP);
        vec2 q=p*uR*(uKind>.5&&uKind<1.5?2.2:1.15);
        float glow;
        if(uKind>.5&&uKind<1.5){ vec2 g=abs(fract(q)-.5); float bit=step(.56,h21(floor(q)+floor(uTime*6.)*.37)); glow=max(smoothstep(.44,.5,max(g.x,g.y))*.6,bit*.5*clock); }
        else { vec2 c=cell(q+.12*fbm(q*2.)); glow=smoothstep(.13,.0,c.y)*(.35+.65*fbm(q*1.3-uTime*.6)); }
        float heat=clock*(.45+.55*uP);
        vec3 c=mix(uA*.55,uA,heat);
        c=mix(c,uB,glow*(.35+.65*heat));
        c=mix(c,uC,max(rim*.75,front*.8)+glow*heat*uP*.5);
        float blink=uP>.72?.5+.5*sin(uTime*26.):0.;
        float a=.3+inner+.3*heat+glow*.4+rim*.7+front*.55+blink*.14;
        c=mix(mix(c,vec3(1.,.97,.93),chalk*.9),vec3(.015,.008,.02),ink*.92);a=mix(a,.95,max(chalk*.9,ink*.85));
        gl_FragColor=vec4(c,clamp(a,0.,.96));
        #include <colorspace_fragment>
      }`,
  })
}
export const setOmen = (m: ShaderMaterial, kind: Element, p: number, r: number, t: number) => {
  paint(m, kind); m.uniforms.uP.value = p; m.uniforms.uR.value = r; m.uniforms.uTime.value = t
}
export { flat as omenGeometry }

const queue: { x: number; z: number; r: number; kind: Element; at: number }[] = []
/** 判定の瞬間に 1 回呼ぶ */
export function blast(x: number, z: number, r: number, kind: Element) {
  queue.push({ x, z, r, kind, at: performance.now() })
  if (queue.length > 6) queue.shift()
}
/** 直近に技が炸裂した時刻（performance.now） */
export const lastBlastAt = () => queue[queue.length - 1]?.at ?? -1e6
/** まだ柱が立っている技（あれば） */
export function recentBlast() {
  const e = queue[queue.length - 1]
  return e && performance.now() - e.at < 1500 ? e : null
}
const LIFE = 2.6, CHUNKS = 26

function One({ slot }: { slot: number }) {
  const g = useRef<Group>(null), col = useRef<Mesh>(null), floor = useRef<Mesh>(null), bits = useRef<InstancedMesh>(null)
  const mats = useMemo(() => {
    const pillar = new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, blending: NormalBlending, uniforms: base(),
      vertexShader: `uniform float uP,uR; varying vec2 vU; varying float vF; ${NOISE}
        void main(){ vU=vec2(uv.x,position.y); float y=position.y;
          float flare=mix(1.,.72+.55*y*y,smoothstep(0.,.5,uP));
          vec3 p=vec3(position.x*flare,position.y,position.z*flare);
          vec4 v=modelViewMatrix*vec4(p,1.); vF=abs(dot(normalize(normalMatrix*vec3(position.x,0.,position.z)),normalize(-v.xyz)));
          gl_Position=projectionMatrix*v; }`,
      fragmentShader: `uniform vec3 uA,uB,uC; uniform float uP,uTime,uR,uKind; varying vec2 vU; varying float vF; ${NOISE}
        void main(){
          float a2=vU.x*6.28318; vec2 q=vec2(cos(a2),sin(a2))*uR*.55;
          float y=vU.y;
          float n; float frame=0.;
          if(uKind>.5&&uKind<1.5){ float cols=floor(uR*17.); float cx=floor(vU.x*cols); float sp=.6+h21(vec2(cx,3.))*1.5; float yy=y*22.-uTime*15.*sp; vec2 c=vec2(cx,floor(yy)); float on=h21(c); float tall=h21(vec2(cx,9.)); n=step(.45,on)*(.5+.5*h21(c+3.))*smoothstep(.3+.8*tall,.1+.5*tall,y)*1.15; vec2 g=abs(vec2(fract(vU.x*cols),fract(yy))-.5)*2.; frame=smoothstep(.62,.8,max(g.x,g.y)); }
          else {
            // 噴き出す筋。角度ごとに高さを変え、根元だけ太く明るく
            float jet=fbm(q*2.6+vec2(3.,uTime*.9)); float top=.3+.95*smoothstep(.28,.72,jet);
            float s1=fbm(vec2(q.x*3.4+q.y*2.6,q.y*3.4-q.x*2.6)*1.2+vec2(0.,y*2.2-uTime*4.6));
            float s2=vnoise(vec2((q.x-q.y)*9.,y*5.-uTime*9.));
            n=(s1*.95+s2*.28)*smoothstep(top,top*.35,y)*1.12;
          }
          float rise=smoothstep(0.,.07,uP);
          float die=smoothstep(.16,.62,uP);
          float body=n*1.25-((uKind>.5&&uKind<1.5?y*.62:y*.18)+die*(.5*y+.92));
          float a=smoothstep(uKind>.5&&uKind<1.5?0.:.16,uKind>.5&&uKind<1.5?.2:.46,body)*rise*(.06+.94*smoothstep(.0,.55,vF))*smoothstep(-.01,.075,y+.09*n-.05);
          // 消えぎわは足元からほどけて、炎が床を離れる
          float lift=smoothstep(.12,.6,uP)*.5; a*=smoothstep(lift-.02,lift+.12,y+.16*n);
          if(uKind>.5&&uKind<1.5)a*=.3+.7*frame;
          vec3 c=mix(uA*.6,uB,smoothstep(.2,.74,body)); float hot=smoothstep(.74,1.12,body+.14*exp(-y*7.)*(1.-die)); if(uKind<.5)c=mix(c,vec3(1.,.72,.24),smoothstep(.56,.86,body)); if(uKind>.5&&uKind<1.5)hot=frame*.45*smoothstep(.42,.9,body+.12); c=mix(c,uC,hot);
          gl_FragColor=vec4(c,a);
          #include <colorspace_fragment>
        }`,
    })
    const ground = new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, uniforms: base(),
      vertexShader: `varying vec2 p;void main(){p=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform vec3 uA,uB,uC; uniform float uP,uTime,uR,uKind; varying vec2 p; ${NOISE}
        void main(){ // 板は当たりの 2.4 倍。k=1 が当たりの縁
          float k=length(p)*2.4;
          float n=fbm(p*uR*3.1);
          float front=1.+1.35*(1.-pow(1.-clamp(uP/.3,0.,1.),3.));
          float ring=smoothstep(.3,.0,abs(k-front))*(1.-smoothstep(.04,.3,uP));
          float flash=(1.-smoothstep(.0,.13,uP))*smoothstep(1.35,.2,k);
          float scorch=smoothstep(1.06,.7,k+.3*(n-.5))*(1.-smoothstep(1.3,2.7,uP));
          float ember=scorch*smoothstep(.5,.78,fbm(p*uR*4.+uTime*.35))*(1.-smoothstep(.4,2.1,uP));
          vec3 c=mix(vec3(.025,.012,.03),uA,ember); c=mix(c,uB,ring); c=mix(c,uC,flash);
          gl_FragColor=vec4(c,clamp(scorch*.72+ring*.85+flash+ember*.4,0.,1.));
          #include <colorspace_fragment>
        }`,
    })
    return { pillar, ground }
  }, [])
  useEffect(() => () => { mats.pillar.dispose(); mats.ground.dispose() }, [mats])
  const seeds = useMemo(() => Array.from({ length: CHUNKS }, (_, i) => [0, 1, 2, 3, 4].map((k) => MathUtils.seededRandom(i * 7 + k * 131 + slot * 17))), [slot])
  const o = useMemo(() => new Object3D(), [])
  useFrame(({ clock }) => {
    const e = queue[slot]
    const age = e ? (performance.now() - e.at) / 1000 : 99
    // 焦げ跡だけは 7 秒残す
    g.current!.visible = age < LIFE * 2.7
    col.current!.visible = bits.current!.visible = age < LIFE
    if (!e || age >= LIFE * 2.7) return
    const p = age / LIFE
    g.current!.position.set(e.x, 0.055, e.z)
    for (const m of [mats.pillar, mats.ground]) { paint(m, e.kind); m.uniforms.uP.value = p; m.uniforms.uTime.value = clock.elapsedTime; m.uniforms.uR.value = e.r }
    col.current!.scale.set(e.r * 0.94, 7.4 * (1 - Math.exp(-age * 15)) + 0.01, e.r * 0.94)
    floor.current!.scale.setScalar(e.r * 2.4)
    const mesh = bits.current!
    seeds.forEach((s, i) => {
      // 初速は上へ 7〜13 m/s。床に落ちたらひと弾みして止まり、しずむ
      const v = 7 + s[0] * 6, out = (0.4 + s[1] * 1.5) * e.r * 0.75, a = s[2] * 6.283
      let y = v * age - 9.8 * age * age
      const land = v / 9.8
      if (age > land) { const q = age - land; y = Math.max(0, v * 0.22 * q - 9.8 * q * q) - Math.max(0, age - 1.9) * 0.5 }
      const reach = Math.min(age, land) * out * 1.25 + Math.max(0, Math.min(0.25, age - land)) * out * 0.4
      o.position.set(Math.cos(a) * (e.r * 0.3 * s[3] + reach), y + 0.05, Math.sin(a) * (e.r * 0.3 * s[3] + reach))
      // データのかけらは落ちる前に消す（赤い物を床に残すと、避ける印に見える）
      const k = ((e.kind === 'data' ? 0.05 : 0.05) + s[4] * s[4] * (e.kind === 'data' ? 0.1 : 0.2)) * (e.kind === 'data' ? Math.max(0.001, 1 - Math.max(0, age - 0.35 - s[1] * 0.3) / 0.35) : 1)
      o.scale.set(k, k * (e.kind === 'ice' ? 2.6 : 1), k * (0.7 + s[1] * 0.6))
      const spin = Math.min(age, land) * (3 + s[1] * 9)
      o.rotation.set(spin + s[0] * 6, spin * 0.7, s[3] * 6)
      if (e.kind === 'data') o.rotation.set(0, 0, 0)
      o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
    })
    mesh.instanceMatrix.needsUpdate = true
    const m = mesh.material as unknown as { color: Color; emissive: Color; emissiveIntensity: number }
    m.color.set(e.kind === 'lava' ? '#2c2024' : e.kind === 'ice' ? '#a9ecff' : e.kind === 'link' ? '#8fffe0' : '#e8405c')
    // 岩は飛び出した直後だけ赤く、すぐ冷えて黒くなる
    m.emissive.set(INK[e.kind][e.kind === 'lava' ? 1 : 0]); m.emissiveIntensity = e.kind === 'lava' ? 0.8 * Math.exp(-age * 5) : 0.7 * Math.max(0, 1 - age / 1.4)
  })
  return (
    <group ref={g} visible={false} name={`raid-blast-${slot}`}>
      <mesh ref={floor} geometry={flat} material={mats.ground} renderOrder={2} raycast={() => {}} />
      <mesh ref={col} geometry={column} material={mats.pillar} renderOrder={4} frustumCulled={false} raycast={() => {}} />
      <instancedMesh ref={bits} args={[rock, undefined, CHUNKS]} frustumCulled={false} raycast={() => {}}>
        <meshStandardMaterial flatShading roughness={0.85} />
      </instancedMesh>
    </group>
  )
}
export function Blasts() {
  return <>{Array.from({ length: 6 }, (_, i) => <One key={i} slot={i} />)}</>
}
