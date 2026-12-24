/** 自分の画面だけのふち。狙われているとき・体力が 2 以下のときは赤く脈打ち、回線が切れているあいだは全体が灰色に沈む */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MathUtils, ShaderMaterial, type Mesh } from 'three'
import { raid } from './director'
import { isDown, me } from './player'
import { activeInstances, RULES } from './rules'
import { cue } from './sound'

export function Veil() {
  const mesh = useRef<Mesh>(null), last = useRef(0)
  const mat = useMemo(() => new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uDown: { value: 0 }, uAim: { value: 0 }, uLow: { value: 0 }, uT: { value: 0 } },
    vertexShader: 'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=vec4(p,0.,1.);}',
    fragmentShader: `uniform float uDown,uAim,uLow,uT;varying vec2 p;
      void main(){
        vec2 q=abs(p);float e=max(q.x*q.x*q.x,q.y*q.y*q.y);
        float aim=uAim*smoothstep(.62,1.02,e)*(.5+.3*sin(uT*9.));
        float bt=fract(uT*1.15),beat=exp(-bt*7.)+.6*exp(-abs(bt-.24)*22.);
        aim=max(aim,uLow*smoothstep(.5,1.05,e)*(.2+.5*beat));
        float down=uDown*(.52+.3*smoothstep(.2,1.,e)+.05*step(.5,fract(p.y*60.-uT)));
        vec3 c=mix(vec3(.16,.18,.23),vec3(1.,.1,.07),aim/max(.001,aim+down));
        gl_FragColor=vec4(c,max(aim,down));
        #include <colorspace_fragment>
      }`,
  }), [])
  useEffect(() => () => mat.dispose(), [mat])
  useFrame(({ clock }, dt) => {
    const { b, myRoom } = raid
    const on = b.status === 'running' && raid.member
    // 負けたあとも、ロビーへ戻るまで灰色のまま
    const lost = b.status === 'lost' && raid.member && raid.now < b.endS + RULES.outroMs + 200
    const aimed = on && !!myRoom && b.act > 1 && activeInstances(b, raid.now, myRoom).some((i) => i.def.shape.type === 'target' && i.t < i.warnMs && b.picks[i.key] === raid.myId)
    const u = mat.uniforms
    u.uDown.value = MathUtils.damp(u.uDown.value, lost || (on && isDown()) ? 1 : 0, 6, dt)
    u.uAim.value = MathUtils.damp(u.uAim.value, aimed ? 1 : 0, 9, dt)
    const low = on && !isDown() && me.bars <= 2
    u.uLow.value = MathUtils.damp(u.uLow.value, low ? 1 : 0, 6, dt)
    u.uT.value = clock.elapsedTime
    // 体力が残り少ないあいだの心音
    const beat = Math.floor(clock.elapsedTime * 1.15)
    if (low && beat !== last.current) cue('warn', undefined, 0, 0, 0.5)
    last.current = beat
    mesh.current!.visible = u.uDown.value > 0.01 || u.uAim.value > 0.01 || u.uLow.value > 0.01
  })
  return <mesh ref={mesh} name="raid-veil" material={mat} visible={false} frustumCulled={false} renderOrder={9900} raycast={() => {}}><planeGeometry args={[2, 2]} /></mesh>
}
