/** 部屋ぜんたいの技（インスタンス移行・キャッシュ圧縮）の頂点。危険な床が一気に焼け、安全地帯の縁に光の壁が立つ。約 1.1 秒 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { AdditiveBlending, CylinderGeometry, DoubleSide, ShaderMaterial, type Group, type Mesh } from 'three'
import { NOISE } from './fx'
import { ROOM_BOUNDS, type Room } from './layout'
import { cacheCenter, lanes, type NetworkShape } from './network'

const LIFE = 1.1
let last: { room: Room; s: NetworkShape; safe: number; at: number } | null = null
export function surge(room: Room, s: NetworkShape, safe: number) {
  last = { room, s, safe, at: performance.now() }
}
const tube = new CylinderGeometry(1, 1, 1, 64, 1, true).translate(0, 0.5, 0)

export function Surge() {
  const root = useRef<Group>(null), floor = useRef<Mesh>(null), ring = useRef<Mesh>(null), sides = useRef<(Mesh | null)[]>([])
  const { burn, wall } = useMemo(() => ({
    burn: new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, uniforms: { uP: { value: 0 }, uLane: { value: [0, 0] }, uC: { value: [0, 0, 0] } },
      vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `uniform float uP;uniform vec2 uLane;uniform vec3 uC;varying vec3 w;${NOISE}
        void main(){
          float out1=uC.z>0.?step(uC.z,length(w.xz-uC.xy)):1.-step(uLane.x,w.x)*step(w.x,uLane.y);
          if(out1<.5)discard;
          // 1m の床板が一斉に焼け、ばらばらの順に消える
          vec2 q=w.xz; vec2 id=floor(q); vec2 f=abs(fract(q)-.5)*2.; float m=max(f.x,f.y);
          float life=.28+.62*h21(id); float k=smoothstep(life+.06,life-.16,uP);
          float edge=smoothstep(.8,.9,m)*step(m,.955); float face=step(m,.93);
          float flash=1.-smoothstep(0.,.2,uP);
          float pop=smoothstep(.1,.0,abs(uP-life+.05));
          vec3 c=mix(vec3(.86,.1,.04),vec3(1.,.55,.16),edge*.7+flash*.5+pop*.6);
          gl_FragColor=vec4(c,clamp(k*(face*(.34+.3*flash)+edge*.6)+pop*edge*.5,0.,.85));
          #include <colorspace_fragment>
        }`,
    }),
    wall: new ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uP: { value: 0 } },
      vertexShader: 'varying float y;varying vec3 w;void main(){y=uv.y;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `uniform float uP;varying float y;varying vec3 w;${NOISE}
        void main(){float up=smoothstep(0.,.12,uP),k=1.-smoothstep(.55,1.,uP);
          float hex=step(.86,vnoise(vec2((w.x+w.z)*3.,w.y*3.)));
          float a=(pow(1.-y,3.)*.3+hex*.14*(1.-y)+smoothstep(.06,0.,y)*.8)*step(y,up)*k;
          gl_FragColor=vec4(.3,1.,.78,a);}`,
    }),
  }), [])
  useEffect(() => () => { burn.dispose(); wall.dispose() }, [burn, wall])
  useFrame(() => {
    const p = last ? (performance.now() - last.at) / 1000 / LIFE : 2
    root.current!.visible = p < 1
    if (!last || p >= 1) return
    const b = ROOM_BOUNDS[last.room], w = b.x1 - b.x0, d = b.z1 - b.z0, cz = (b.z0 + b.z1) / 2
    floor.current!.position.set((b.x0 + b.x1) / 2, 0.06, cz)
    floor.current!.scale.set(w, d, 1)
    burn.uniforms.uP.value = wall.uniforms.uP.value = p
    const donut = last.s.type === 'donut' ? last.s : null
    ring.current!.visible = !!donut
    burn.uniforms.uC.value = donut ? [cacheCenter.x, cacheCenter.z, donut.r] : [0, 0, 0]
    if (donut) { ring.current!.position.set(cacheCenter.x, 0, cacheCenter.z); ring.current!.scale.set(donut.r, 2.2, donut.r) }
    const lane = lanes[last.safe]
    burn.uniforms.uLane.value = [lane.x0, lane.x1]
    sides.current.forEach((m, i) => {
      const x = i ? lane.x1 : lane.x0
      m!.visible = !donut && x > b.x0 && x < b.x1
      m!.position.set(x, 0.75, cz)
      m!.scale.set(d, 1.5, 1)
    })
  })
  return (
    <group ref={root} visible={false} name="raid-surge">
      <mesh ref={floor} rotation-x={-Math.PI / 2} material={burn} renderOrder={3} raycast={() => {}}><planeGeometry /></mesh>
      <mesh ref={ring} geometry={tube} material={wall} renderOrder={6} raycast={() => {}} />
      {[0, 1].map((i) => <mesh key={i} ref={(m) => { sides.current[i] = m }} rotation-y={Math.PI / 2} material={wall} renderOrder={6} raycast={() => {}}><planeGeometry /></mesh>)}
    </group>
  )
}
