/** 監視室の大きな目。nez-awas の本性と同じ縦の瞳で、いちばん近い人を追い、ときどきまばたきする。守られている間は半目 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, DoubleSide, MathUtils, Quaternion, ShaderMaterial, SphereGeometry, Vector3, type Group } from 'three'
import { NOISE, useStudio } from './fx'
import { raid } from './director'
import { EYE_AT } from './layout'
import { keyOpen } from './rules'

const R = 1.08
export function Eye() {
  const env = useStudio()
  const ball = useRef<Group>(null), up = useRef<Group>(null), low = useRef<Group>(null)
  const s = useMemo(() => ({ dir: new Vector3(0, 0, 1), q: new Quaternion(), z: new Vector3(0, 0, 1), lid: 0.5, dart: 0, dx: 0, dy: 0 }), [])
  const lid = useMemo(() => new SphereGeometry(R * 1.045, 40, 14, 0, Math.PI * 2, 0, Math.PI / 2), [])
  const mat = useMemo(() => new ShaderMaterial({
    toneMapped: false, uniforms: { uT: { value: 0 }, uOpen: { value: 0 }, uHue: { value: new Color('#ff4a22') } },
    vertexShader: 'varying vec3 p,vN,vV;void main(){p=normalize(position);vec4 v=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-v.xyz;gl_Position=projectionMatrix*v;}',
    fragmentShader: `uniform float uT,uOpen;uniform vec3 uHue;varying vec3 p,vN,vV;${NOISE}
      void main(){
        float a=acos(clamp(p.z,-1.,1.)),th=atan(p.y,p.x);
        float r=a/.82; // 1 が虹彩の縁
        // 白目にあたる黒いガラス。細い配線が虹彩へ集まる
        float wire=smoothstep(.93,.98,abs(sin(th*18.)))*step(1.12,r)*smoothstep(2.1,1.2,r);
        vec3 c=vec3(.018,.02,.035)+uHue*wire*(.25+.6*pow(fract(r*1.3+uT*.35+floor(th*5.7)*.37),6.));
        if(r<1.){
          float fib=fbm(vec2(th*9.,r*2.2-uT*.05))*.6+.4*fbm(vec2(th*26.,r*1.2));
          vec3 deep=uHue*vec3(.36,.16,.2),hot=mix(uHue,vec3(1.,.7,.2),.5);
          c=mix(hot,deep,smoothstep(.15,.95,r))*(.55+fib*1.05);
          c+=hot*smoothstep(.09,.0,abs(r-.56-.05*fib))*.35;
          c*=1.-.75*smoothstep(.84,1.,r);
          // 縦の瞳。開いているときは細く締まる
          vec2 q=vec2(p.x,p.y)/.73;
          float w=mix(.2,.125,uOpen)*(1.+.08*sin(uT*1.7));
          float slit=length(vec2(q.x/w,q.y/.8));
          c=mix(vec3(.01,.0,.012),c,smoothstep(.92,1.04,slit));
          c+=vec3(1.,.85,.45)*smoothstep(.2,.0,abs(slit-1.12))*.5;
        }
        c+=uHue*smoothstep(.09,.0,abs(r-1.05))*.9;
        vec3 n=normalize(vN),v=normalize(vV);
        float f=pow(1.-max(0.,dot(n,v)),3.);
        c+=vec3(.35,.5,.7)*f*.5;
        // 映り込み：窓ひとつと小さな点
        vec3 h=reflect(-v,n);
        float win=smoothstep(.2,.17,abs(h.x+.42))*smoothstep(.15,.12,abs(h.y-.52))*step(0.,h.z);
        c+=vec3(.9,.95,1.)*(win*.55+smoothstep(.985,.995,dot(h,normalize(vec3(.5,-.35,.8))))*.4);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }), [])
  useEffect(() => () => { mat.dispose(); lid.dispose() }, [mat, lid])
  useFrame(({ clock }, dt) => {
    let best: { x: number; y: number; z: number } | null = null, bd = 30
    for (const p of raid.everyone) {
      if (p.room !== 'meta') continue
      const d = Math.hypot(p.x - EYE_AT[0], p.z - EYE_AT[2])
      if (d < bd) { bd = d; best = p }
    }
    if (!best) return
    const t = clock.elapsedTime, done = raid.b.done.eye, open = keyOpen(raid.b, 'eye', raid.left, raid.now)
    if (t > s.dart) { // ときどき、人ではなく部屋の別の所を見る
      const away = Math.random() < 0.35 ? 5 : 0.7
      s.dart = t + (away > 1 ? 0.5 : 1.1) + Math.random() * 1.3; s.dx = (Math.random() - 0.5) * away; s.dy = (Math.random() - 0.5) * away * 0.4 }
    s.dir.set(best.x + s.dx - EYE_AT[0], best.y + 1.4 + s.dy - EYE_AT[1], best.z - EYE_AT[2]).normalize()
    // 眼窩の外を向かないよう 32 度まで
    const lim = Math.cos(0.56)
    if (s.dir.z < lim) { const k = Math.sqrt(1 - lim * lim) / Math.max(1e-6, Math.hypot(s.dir.x, s.dir.y)); s.dir.set(s.dir.x * k, s.dir.y * k, lim) }
    s.q.setFromUnitVectors(s.z, s.dir)
    ball.current!.quaternion.slerp(s.q, 1 - Math.exp(-dt * 13))
    mat.uniforms.uT.value = t
    mat.uniforms.uOpen.value = MathUtils.damp(mat.uniforms.uOpen.value, open ? 1 : 0, 4, dt)
    mat.uniforms.uHue.value.lerp(hue.set(done ? '#22d8a8' : '#ff4a22'), 1 - Math.exp(-dt * 3))
    const blink = Math.max(0, 1 - Math.abs(((t + 1.3) % 4.7) - 0.09) / 0.09)
    s.lid = MathUtils.damp(s.lid, done ? 0.42 : open ? 0.02 : 0.42, 6, dt)
    const shut = Math.max(s.lid, blink)
    up.current!.rotation.x = MathUtils.lerp(-0.74, 0.12, shut)
    low.current!.rotation.x = -MathUtils.lerp(-0.72, 0.16, shut)
  })
  return (
    <group position={EYE_AT}>
      <group ref={ball}><mesh material={mat}><sphereGeometry args={[R, 56, 40]} /></mesh></group>
      <group ref={up}><mesh rotation-x={Math.PI / 2}><torusGeometry args={[R * 1.05, 0.035, 8, 56]} /><meshStandardMaterial color="#ffcf74" metalness={0.95} roughness={0.22} envMap={env} /></mesh><mesh geometry={lid}><meshStandardMaterial color="#b98a52" metalness={0.95} roughness={0.3} envMap={env} envMapIntensity={1.1} side={DoubleSide} /></mesh></group>
      <group ref={low}><mesh rotation-x={Math.PI / 2}><torusGeometry args={[R * 1.05, 0.035, 8, 56]} /><meshStandardMaterial color="#ffcf74" metalness={0.95} roughness={0.22} envMap={env} /></mesh><mesh geometry={lid} rotation-x={Math.PI}><meshStandardMaterial color="#8a5d34" metalness={0.75} roughness={0.55} envMap={env} envMapIntensity={1.3} emissive="#3a2110" emissiveIntensity={0.6} side={DoubleSide} /></mesh></group>
    </group>
  )
}
const hue = new Color()
