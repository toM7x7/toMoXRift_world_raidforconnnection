/** 広場の左右の壁に流れる通信の波。静かなときは青緑と紫、本性のあとは赤く乱れ、技が当たると奥から手前へ山が走る */
import { Sink } from './Sink'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { MathUtils, ShaderMaterial } from 'three'
import { raid } from './director'
import { NOISE, TURN, turnT } from './fx'
import { lastBlastAt } from './Blast'

const L = 29.4, H = 3.3
export function Signals() { return <Sink depth={5}><SignalBars /></Sink> }
function SignalBars() {
  const mats = useMemo(() => [-1, 1].map((side) => new ShaderMaterial({
    toneMapped: false, uniforms: { uT: { value: 0 }, uBad: { value: 0 }, uHit: { value: 9 }, uSide: { value: side } },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uT,uBad,uHit,uSide;varying vec2 u;${NOISE}
      void main(){
        float s=uSide<0.?1.-u.x:u.x; // 0 が奥（ボス側）
        float x=s*${L.toFixed(1)}, y=u.y*${H.toFixed(1)};
        float n=floor(x/.3), fx=fract(x/.3);
        float t=uT*(1.+uBad*1.6);
        float env=.55+.45*sin(n*.12-t*.5);
        float h=.5+env*(1.15*vnoise(vec2(n*.24-t*.9,t*.35))+.85*vnoise(vec2(n*.9,t*1.4)));
        h+=uBad*.7*step(.8,h21(vec2(n,floor(t*5.))));
        float front=uHit*24.; h+=1.5*exp(-pow((x-front)*.45,2.))*max(0.,1.-uHit/1.4);
        h=min(h,2.75);
        float bar=step(.16,fx)*step(fx,.84);
        // 小さな目盛りを積んだ柱。上ほど明るい
        float seg=step(.22,fract(y/.13));
        float on=step(y-.36,h)*step(.36,y)*bar*seg;
        float top=on*smoothstep(h-.42,h,y-.36);
        vec3 a=mix(uSide<0.?vec3(.005,.16,.24):vec3(.08,.035,.34),vec3(.4,.012,.02),uBad);
        vec3 b=mix(uSide<0.?vec3(.12,.95,.85):vec3(.45,.3,1.),vec3(1.,.13,.05),uBad);
        float far=mix(.6,1.,s);
        vec3 c=mix(vec3(.0025,.007,.021),vec3(.016,.002,.007),uBad)*(1.+.35*step(.965,fract(x/4.2)));
        c+=vec3(.002,.006,.014)*step(.93,fract(y/.82));
        c=mix(c,a*(.42+.5*(y-.36)/max(.2,h)),on*.85*far); c=mix(c,b,top*.85*far);
        // 床への映りの代わりに、足元を少し光らせる
        c+=a*.25*smoothstep(.34,0.,y);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  })), [])
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats])
  useFrame(({ clock }, dt) => {
    const { b } = raid
    const bad = b.status === 'running' && b.act >= 2 && b.act < 5 && (turnT() ?? 1e9) >= TURN.reveal ? 1 : 0
    for (const m of mats) {
      m.uniforms.uT.value = clock.elapsedTime
      m.uniforms.uBad.value = MathUtils.damp(m.uniforms.uBad.value, bad, 5, dt)
      m.uniforms.uHit.value = (performance.now() - lastBlastAt()) / 1000
    }
  })
  return <>{mats.map((m, i) => <mesh key={i} material={m} position={[i ? 13.9 : -13.9, 2.12, -1]} rotation-y={i ? -Math.PI / 2 : Math.PI / 2} raycast={() => {}}><planeGeometry args={[L, H]} /></mesh>)}</>
}
