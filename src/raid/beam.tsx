/** 光線・衝突点・火花。芯は白く形がはっきり、外側ほど色が濃くやわらかく消える */
import { useFrame } from '@react-three/fiber'
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, MathUtils, NormalBlending, PlaneGeometry, ShaderMaterial, Vector3, type Group, type Mesh } from 'three'
import { NOISE } from './fx'

const tube = new CylinderGeometry(1, 1, 1, 28, 24, true).translate(0, 0.5, 0)
const quad = new PlaneGeometry(2, 2)
const up = new Vector3(0, 1, 0)

function beamMaterial(color: string, layer: 0 | 1 | 2) {
  // 0＝広いにじみ、1＝色の胴、2＝白い芯
  return new ShaderMaterial({
    transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false,
    blending: layer === 0 ? AdditiveBlending : NormalBlending,
    uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 }, uLen: { value: 1 }, uR: { value: [0.05, 0.2] }, uPower: { value: 1 }, uFlow: { value: 1 } },
    vertexShader: `
      uniform float uTime,uLen,uPower,uFlow; uniform float uR[2];
      varying vec2 vP; varying vec3 vN,vV;
      ${NOISE}
      void main(){
        vP=vec2(uv.x,position.y);
        float y=position.y;
        float r=mix(uR[0],uR[1],pow(y,.7));
        r*=1.+.16*sin(y*uLen*3.1-uTime*23.*uFlow)+.1*sin(y*uLen*7.7-uTime*41.*uFlow);
        r*=uPower;
        vec3 p=vec3(position.x*r,y*uLen,position.z*r);
        vN=normalize(normalMatrix*vec3(position.x,0.,position.z));
        vec4 v=modelViewMatrix*vec4(p,1.);
        // 軸の方向は見ない：光線が目へ向かってきても、まん中が抜けない
        vec3 ax=normalize(normalMatrix*vec3(0.,1.,0.)),e=-v.xyz; vV=normalize(e-ax*dot(e,ax));
        gl_Position=projectionMatrix*v;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uTime,uLen,uFlow;
      varying vec2 vP; varying vec3 vN,vV;
      ${NOISE}
      void main(){
        float f=abs(dot(normalize(vN),normalize(vV)));
        float a2=vP.x*6.28318;
        vec2 q=vec2(sin(a2)*1.4+cos(a2)*.6,vP.y*uLen*.9-uTime*9.*uFlow);
        float n=fbm(q*vec2(1.6,.8));
        float ends=smoothstep(0.,.02,vP.y);
        ${layer === 0 ? `float a=pow(f,2.6)*(.2+.26*n)*smoothstep(.04,.42,vP.y)*smoothstep(1.,.55,vP.y); vec3 c=uColor;`
    : layer === 1 ? `float a=smoothstep(.12,.72,f+.34*(n-.5))*ends*.94; vec3 c=mix(uColor*.72,uColor*1.15+.12,smoothstep(.3,.95,f+.3*(n-.5)));`
      : `float a=smoothstep(.2,.62,f+.24*(n-.5))*ends; vec3 c=mix(uColor*1.3+.25,vec3(1.,1.,.97),smoothstep(.34,.72,f));`}
        gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
      }`,
  })
}
export interface BeamHandle { set: (from: Vector3, to: Vector3, r0: number, r1: number, t: number, power?: number) => void; group: Group }
export const Beam = forwardRef<BeamHandle, { color: string }>(function Beam({ color }, ref) {
  const g = useRef<Group>(null)
  const mats = useMemo(() => [beamMaterial(color, 0), beamMaterial(color, 1), beamMaterial(color, 2)], [color])
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats])
  const d = useMemo(() => new Vector3(), [])
  useImperativeHandle(ref, () => ({
    get group() { return g.current! },
    set(from, to, r0, r1, t, power = 1) {
      d.subVectors(to, from)
      const len = Math.max(0.01, d.length())
      g.current!.position.copy(from)
      g.current!.quaternion.setFromUnitVectors(up, d.normalize())
      mats.forEach((m, i) => {
        const k = [1.9, 1, 0.52][i]
        m.uniforms.uLen.value = len
        m.uniforms.uTime.value = t
        // にじみは口元では細く。顔を覆わない
        m.uniforms.uR.value = [r0 * (i ? k : 1.25), r1 * k]
        m.uniforms.uPower.value = power
      })
    },
  }), [mats, d])
  return <group ref={g}>{mats.map((m, i) => <mesh key={i} geometry={tube} material={m} frustumCulled={false} renderOrder={3 + i} raycast={() => {}} />)}</group>
})

/** 押し合う点。白い玉・裂ける光・火花。カメラを向く板 1 枚と点群 1 つ */
export interface BurstHandle { set: (at: Vector3, size: number, t: number, power: number, mix: number) => void; group: Group }
export const Burst = forwardRef<BurstHandle, { a: string; b: string }>(function Burst({ a, b }, ref) {
  const g = useRef<Group>(null), card = useRef<Mesh>(null)
  const mats = useMemo(() => {
    const uniforms = { uA: { value: new Color(a) }, uB: { value: new Color(b) }, uTime: { value: 0 }, uPower: { value: 1 }, uMix: { value: 0.5 }, uSize: { value: 1 } }
    const flare = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, toneMapped: false, uniforms,
      vertexShader: `varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
        uniform vec3 uA,uB; uniform float uTime,uPower,uMix; varying vec2 p;
        ${NOISE}
        void main(){
          float r=length(p), an=atan(p.y,p.x);
          vec2 d=p/max(r,.001);
          // 角の継ぎ目が出ないよう、向きはベクトルのままノイズに入れる
          float spike=fbm(d*3.1+uTime*vec2(1.7,-2.3))*.65+.35*vnoise(d*9.+uTime*5.);
          float edge=.2+.42*spike*spike*uPower;
          float star=pow(max(0.,1.-r/(edge+.32)),1.6);
          float ray=pow(max(0.,sin(an*7.+uTime*1.1+3.*spike)),18.)*smoothstep(.98,.12,r)*.75;
          float core=smoothstep(.2,.03,r+.1*spike*(.6+.4*sin(uTime*17.)));
          float rx=abs(r-fract(uTime*1.35)*.95);
          float ring=smoothstep(.035,.0,rx)*(1.-fract(uTime*1.35))*.8;
          vec3 side=mix(uA,uB,smoothstep(-.3,.3,p.x*.4+p.y+(uMix-.5)));
          vec3 c=side*(star*1.5+ray+ring)+vec3(1.,.95,.8)*(core*1.3+.6*star*star*star);
          float al=clamp(star*1.25+ray+core+ring*.7,0.,1.)*smoothstep(1.,.82,r);
          gl_FragColor=vec4(c,al);
          #include <colorspace_fragment>
        }`,
    })
    const spark = new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, blending: AdditiveBlending, uniforms,
      vertexShader: `
        attribute float seed; uniform float uTime,uPower,uSize; varying float vA,vS;
        void main(){
          float s1=fract(seed*17.31),s2=fract(seed*41.77),s3=fract(seed*97.13);
          float age=fract(uTime*(1.1+s1)+seed);
          float th=s2*6.28318, ph=acos(2.*s3-1.);
          vec3 dir=vec3(sin(ph)*cos(th),cos(ph),sin(ph)*sin(th));
          vec3 v=dir*(.35+age*(2.+3.*s1))*uSize; v.y-=age*age*1.9*uSize;
          vA=(1.-age)*uPower; vS=s1;
          vec4 m=modelViewMatrix*vec4(v,1.);
          gl_PointSize=clamp((46.+58.*s2)*uSize*(1.-.7*age)/max(.6,-m.z),1.5,22.);
          gl_Position=projectionMatrix*m;
        }`,
      fragmentShader: `uniform vec3 uA,uB; varying float vA,vS;
        void main(){ float r=length(gl_PointCoord-.5); vec3 c=mix(vS>.5?uA:uB,vec3(1.,.95,.8),.45); gl_FragColor=vec4(c,vA*smoothstep(.5,.08,r)); }`,
    })
    return { flare, spark, uniforms }
  }, [a, b])
  const points = useMemo(() => {
    const n = 90, s = new Float32Array(n)
    for (let i = 0; i < n; i++) s[i] = MathUtils.seededRandom(i + 5)
    return new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3)).setAttribute('seed', new BufferAttribute(s, 1))
  }, [])
  useEffect(() => () => { mats.flare.dispose(); mats.spark.dispose(); points.dispose() }, [mats, points])
  useFrame(({ camera }) => { if (g.current?.visible) card.current!.quaternion.copy(camera.quaternion) })
  useImperativeHandle(ref, () => ({
    get group() { return g.current! },
    set(at, size, t, power, mix) {
      g.current!.position.copy(at)
      card.current!.scale.setScalar(size * 2.3)
      Object.assign(mats.uniforms.uTime, { value: t }); mats.uniforms.uPower.value = power; mats.uniforms.uMix.value = mix; mats.uniforms.uSize.value = size
    },
  }), [mats])
  return (
    <group ref={g}>
      <mesh ref={card} geometry={quad} material={mats.flare} frustumCulled={false} renderOrder={8} raycast={() => {}} />
      <points geometry={points} material={mats.spark} frustumCulled={false} renderOrder={9} raycast={() => {}} />
    </group>
  )
})
