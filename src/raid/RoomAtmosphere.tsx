/** 広場から独立した2つの室内。境界は layout の Hall と共有し、光・装飾は操作や移動を受けない。 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending, BackSide, DataTexture, DoubleSide, LinearFilter, RepeatWrapping, Vector3,
  type Group, type ShaderMaterial,
} from 'three'
import { Blocks, rng, type Block } from './Architecture'
import { EYE_AT, INNER, META } from './layout'

const tau = Math.PI * 2
const both = [-1, 1]
const purple = '#a47aff', orchid = '#ff88e8', cyan = '#8dedff'
const ash = '#201d27', dark = '#100f19', honey = '#ffac3b', pale = '#ffebb7', gold = '#bf7631'
const innerHalf = (INNER.x1 - INNER.x0) / 2
const innerX = INNER.x0 + innerHalf
const controlX = (META.x0 + META.x1) / 2

/** 粒状の濃淡を128角の小さな繰り返しマップにする。色はシェーダー側で付ける。 */
function noiseTexture() {
  const r = rng(2062), data = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < data.length; i++) data[i] = r() * 256
  const tex = new DataTexture(data, 128, 128)
  tex.wrapS = tex.wrapT = RepeatWrapping
  tex.minFilter = tex.magFilter = LinearFilter
  tex.needsUpdate = true
  return tex
}

// 背景は既存の壁の1cm手前に内向きに描く。渦の中心は審判官の奥の壁。
// 天井・側壁も同一の方向ベクトルで描き、面の継ぎ目で渦が切れないようにする。
const spaceVertex = `
  varying vec3 ray;
  void main() {
    ray=position+vec3(0.,8.8,0.);
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }`
const spaceFragment = `
  uniform sampler2D grain;
  uniform float time;
  varying vec3 ray;
  void main(){
    vec3 d=normalize(ray);
    vec2 p=mat2(.98,-.18,.18,.98)*d.xy;
    p.y*=1.39;
    float radius=length(p);
    float twist=3.8*radius+.056*time;
    vec2 q=mat2(cos(twist),sin(twist),-sin(twist),cos(twist))*p;
    vec2 v=.061*q+.084*d.z;
    float cloud=texture2D(grain,v).r+.54*texture2D(grain,v*3.8).g+.28*texture2D(grain,v*11.).b;
    float streak=abs(q.y+.047*(cloud-.88));
    float face=1.-smoothstep(-.78,-.01,d.z);
    vec3 mist=mix(vec3(.08,.01,.56),vec3(.73,.035,.52),.47+.46*d.x);
    vec3 col=vec3(.009,.002,.042)+vec3(.046,.009,.116)*cloud*cloud;
    col+=mist*exp(-8.*streak)*(.72*cloud*cloud)*face;
    col+=vec3(.63,.43,1.)*exp(-64.*streak)*.43*cloud*face;
    float ring=abs(radius-.26-.015*sin(11.*q.x+.18*time));
    col=mix(col,vec3(.01,.002,.046),face*(1.-smoothstep(.07,.26,radius)));
    col+=vec3(.35,.09,.93)*exp(-22.*ring)*face;
    col+=vec3(.83,.53,1.)*exp(-136.*ring)*face;
    col+=vec3(.12,.027,.42)*exp(-18.*abs(d.y-.13+.27*d.x))*cloud;
    vec3 cell=fract(87.*d)-.5;
    vec3 hash=floor(d*87.);
    float seed=texture2D(grain,(hash.xy+hash.z*vec2(23.,17.)+.5)/128.).b;
    col+=vec3(.88,.81,1.)*step(.87,seed)*(1.-smoothstep(.025,.195,length(cell)));
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }`

const planetVertex = `
  varying vec3 local;
  varying float rim;
  void main(){
    vec4 view=modelViewMatrix*vec4(position,1.);
    local=position;
    rim=1.-clamp(dot(normalize(normalMatrix*normal),normalize(-view.xyz)),0.,1.);
    gl_Position=projectionMatrix*view;
  }`
const planetFragment = `
  varying vec3 local;
  varying float rim;
  void main(){
    vec3 n=normalize(local);
    float light=smoothstep(-.16,.32,dot(n,normalize(vec3(.89,.42,-.14))));
    float bands=.5+.5*sin(n.y*36.+2.*sin(2.*n.x+3.*n.z));
    vec3 sunlit=mix(vec3(.11,.043,.52),vec3(.57,.31,.92),bands*.62+.17);
    vec3 c=mix(vec3(.023,.008,.102),sunlit,light);
    c+=pow(rim,2.8)*vec3(.27,.73,1.);
    c+=pow(rim,9.)*vec3(.88,.78,1.);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`

/** 星環、衛星と衛星の周りを流れるデータ片。モニターの端（x=±5m）には入れない。 */
function Planets() {
  const debris = useMemo(() => {
    const out: Block[] = [], r = rng(571)
    for (let i = 0; i < 132; i++) {
      const a = r() * tau, radius = 2.26 + r() * .66
      const size = .022 + r() * .079
      out.push([radius * Math.cos(a), radius * Math.sin(a), .065 * r(), size, size * 1.4, size,
        i % 4 === 0 ? cyan : i % 3 === 0 ? orchid : purple, a, a * .27])
    }
    return out
  }, [])
  const belt = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (belt.current?.parent?.parent?.visible) belt.current.rotation.z = clock.elapsedTime * .072
  })
  return <>
    <group position={[-8.18, 5.63, -8.72]} rotation-z={-.31}>
      <mesh>
        <sphereGeometry args={[1.85, 44, 24]}/>
        <shaderMaterial vertexShader={planetVertex} fragmentShader={planetFragment}/>
      </mesh>
      <group ref={belt} rotation-x={1.14}>
        <Blocks parts={debris}/>
        {[2.2, 2.46, 2.93].map((r, i) => <mesh key={r}>
          <ringGeometry args={[r, r + (i === 0 ? .12 : .042), 84]}/>
          <meshBasicMaterial color={i === 0 ? '#ebc7ff' : '#ab8fff'} side={DoubleSide} toneMapped={false}/>
        </mesh>)}
      </group>
    </group>
    <mesh position={[8.76, 7.47, -10.16]} rotation-z={1.9}>
      <sphereGeometry args={[.89, 28, 16]}/>
      <shaderMaterial vertexShader={planetVertex} fragmentShader={planetFragment}/>
    </mesh>
  </>
}

function vaultFrame() {
  const out: Block[] = []
  const edge = innerHalf - .096
  for (const side of both) {
    // 物理壁の位置を、縁と腰高の導光帯で見せる。
    for (const [y, height, color] of [[.15, .3, '#181334'], [.33, .046, purple], [1.12, .038, '#bd90ff']] as const) {
      out.push([side * edge, y, 0, .09, height, 23.94, color], [0, y, side * edge, 23.94, height, .09, color])
    }
    for (let i = -23; i <= 23; i++) {
      const h = i % 4 === 0 ? .57 : .17
      out.push([side * edge, .68, i * .5, .06, h, .046, '#8562de'],
        [i * .5, .68, side * edge, .046, h, .06, '#8562de'])
    }
  }
  // 放物線状の桟。上部以外の柱は壁に沿わせ、床の安全域へ出さない。
  for (const z of [-11.57, -5.7, .2, 6.1, 11.58]) {
    for (const s of both) {
      out.push([s * 11.89, 2.27, z, .17, 4.56, .35, '#352461'],
        [s * 11.79, 2.27, z, .052, 4.56, .113, purple])
    }
    for (let i = 0; i < 36; i++) {
      const a = Math.PI * (i + .5) / 36
      const x = 11.84 * Math.cos(a), y = 4.51 + 7.83 * Math.sin(a)
      const rz = Math.atan2(11.84 * Math.sin(a), 7.83 * Math.cos(a))
      const length = Math.hypot(11.84 * Math.sin(a), 7.83 * Math.cos(a)) * Math.PI / 36
      out.push([x, y, z, .185, length * .992, .31, '#35216c', rz])
      out.push([x * .989, 4.51 + (y - 4.51) * .986, z, .044, length * .932, .095,
        i % 5 === 0 ? cyan : purple, rz])
    }
  }
  // 正面モニターの中心は Bosses.tsx の y=8.3。表示面 z=-11.8 より奥に収める。
  const panelY = 8.3
  out.push([0, panelY, -11.898, 10.47, 2.87, .15, '#160d32'])
  for (const s of both) {
    out.push([s * 5.19, panelY, -11.79, .077, 2.87, .08, purple],
      [0, panelY + s * 1.392, -11.79, 10.4, .062, .076, s === 1 ? orchid : purple])
  }
  return out
}

/** 左右の壁に沿ったデータの束。光点だけが奥へ流れ、体や床の前を横切らない。 */
function Streams() {
  const { points, phase } = useMemo(() => {
    const r = rng(1172), xyz: number[] = [], phase: number[] = []
    for (const s of both) for (let i = 0; i < 32; i++) {
      const time = r() * 4, high = 1.16 + r() * 10.4
      for (let j = 0; j <= 40; j++) {
        const u = j / 40
        const z = 11.7 - 23.4 * u
        const y = high + .59 * Math.sin(u * 7 + time)
        const x = s * (11.72 - Math.max(0, y - 4.8) * .51 - .047 * Math.sin(u * 8 + time))
        const n = j === 0 || j === 40 ? 1 : 2
        for (let k = 0; k < n; k++) {
          xyz.push(x, y, z)
          phase.push(time + u * 1.81)
        }
      }
    }
    return { points: new Float32Array(xyz), phase: new Float32Array(phase) }
  }, [])
  const ref = useRef<ShaderMaterial>(null)
  const uniforms = useMemo(() => ({ time: { value: 0 } }), [])
  useFrame(({ clock }) => { ref.current!.uniforms.time.value = clock.elapsedTime })
  return <lineSegments>
    <bufferGeometry>
      <bufferAttribute attach="attributes-position" args={[points, 3]}/>
      <bufferAttribute attach="attributes-phase" args={[phase, 1]}/>
    </bufferGeometry>
    <shaderMaterial ref={ref} transparent depthWrite={false} blending={AdditiveBlending} uniforms={uniforms}
      vertexShader={`
        varying float v;
        attribute float phase;
        void main(){
          v=phase;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`}
      fragmentShader={`
        varying float v;
        uniform float time;
        void main(){
          float pulse=pow(fract(time*.28-v),16.);
          gl_FragColor=vec4(mix(vec3(.37,.23,.96),vec3(.95,.73,1.),pulse),.25+.73*pulse);
        }`}/>
  </lineSegments>
}

function Vault() {
  const ties = useMemo(vaultFrame, [])
  const values = useMemo(() => ({ grain: { value: noiseTexture() }, time: { value: 0 } }), [])
  const material = useRef<ShaderMaterial>(null)
  useEffect(() => () => values.grain.value.dispose(), [values])
  useFrame(({ clock }) => { material.current!.uniforms.time.value = clock.elapsedTime })
  return <>
    <mesh position={[0, 12, 0]} name="core-vortex">
      <boxGeometry args={[23.98, 24.1, 23.98]}/>
      <shaderMaterial ref={material} uniforms={values} side={BackSide}
        vertexShader={spaceVertex} fragmentShader={spaceFragment}/>
    </mesh>
    <Blocks parts={ties}/>
    <Planets/>
    <Streams/>
  </>
}

/** 監視室の白金色の骨組み。画面は左右の開口、中央に追視する既存の「アイ」。 */
function machinery() {
  const out: Block[] = [], r = rng(760)
  const steel = '#514346', alloy = '#ddc7ac', shade = '#322831'
  // 天井、前後の梁、中央レンズを囲む背板。
  out.push([0, 7.4, 0, 14.36, .2, 14.36, ash],
    [0, 3.64, -6.998, 14.2, 7.32, .058, dark],
    [0, 3.64, 6.998, 14.2, 7.32, .058, ash],
    [0, 3.28, -6.815, 3.85, 6.58, .29, '#302028'])
  for (const s of both) {
    const x = 4.2 * s
    // 画面は z=-6.46、4.55×4.02。取付枠の内縁を文字の外に固定。
    out.push([x, 3.5, -6.74, 4.84, 4.31, .5, steel], [x, 3.5, -6.497, 4.71, 4.18, .06, '#090e16'])
    for (const t of both) {
      out.push([x + t * 2.36, 3.5, -6.446, .102, 4.31, .11, alloy],
        [x + t * 2.304, 3.5, -6.413, .022, 4.1, .045, pale],
        [x, 3.5 + t * 2.1, -6.432, 4.68, .102, .12, gold],
        [x, 3.5 + t * 2.065, -6.361, 4.68, .043, .05, honey])
      for (const u of both) {
        out.push([x + t * 2.36, 3.5 + u * 2.08, -6.377, .175, .175, .058, pale, .785])
      }
    }
    // 屏風のように並ぶサーバーと、上を通る空調のリブ。
    out.push([s * 6.995, 3.63, 0, .068, 7.32, 14.1, ash],
      [s * 6.88, .23, 0, .21, .46, 14, steel],
      [s * 6.743, .44, 0, .084, .064, 14, honey],
      [s * 6.79, 5.42, 0, .32, .3, 14, steel],
      [s * 6.612, 5.45, 0, .054, .107, 14, pale])
    for (let j = 0; j < 7; j++) {
      const z = -6 + j * 2
      out.push([s * 6.896, 2.87, z, .11, 4.64, 1.85, j % 2 ? shade : steel],
        [s * 6.79, 2.9, z, .157, 4.22, 1.46, dark],
        [s * 6.804, 3.31, z - .94, .26, 5.98, .177, alloy],
        [s * 6.659, 3.19, z - .94, .044, 4.54, .053, honey],
        [s * 6.05, 6.21, z - .94, .41, 2.58, .32, steel, s * .79],
        [s * 5.978, 6.08, z - .94, .22, 2.53, .346, gold, s * .79],
        [s * 5.825, 5.93, z - .94, .066, 1.97, .245, pale, s * .79],
        [s * 3.79, 7.14, z - .94, 3.46, .26, .32, steel],
        [s * 4.41, 6.985, z - .94, 1.61, .07, .236, pale])
      for (let k = 0; k < 13; k++) {
        const y = .98 + k * .325
        out.push([s * 6.694, y, z, .041, .256, 1.31, '#372933'],
          [s * 6.662, y, z + .23, .034, .037, .63, '#835338'],
          [s * 6.656, y, z - .43, .028, .057, .132, r() > .7 ? pale : honey])
      }
    }
    // 正面の上下と後方モニター脇。コンソール中央に被る装飾は置かない。
    out.push([0, .4, s * 6.87, 13.6, .24, .08, steel],
      [0, .58, s * 6.81, 13.6, .068, .08, honey],
      [0, 6.68, s * 6.83, 13.6, .38, .22, gold],
      [0, 6.51, s * 6.69, 13.6, .083, .059, pale],
      [x, 6.1, -6.74, 4.8, .38, .25, shade],
      [s * 1.59, 5.88, -6.66, .11, 1.31, .23, honey],
      [s * 1.39, 5.97, -6.66, .054, 1.1, .17, pale],
      [s * 3.22, 2.4, 6.77, .15, 1.97, .15, honey])
    for (let j = 0; j < 23; j++) {
      const px = x + (j - 11) * .198
      out.push([px, 6.1, -6.59, .074, .28, .055, j % 5 ? gold : pale, -.43],
        [px, .953, -6.72, .153, .25 + r() * .31, .074, j % 3 ? steel : gold])
    }
    for (let j = 0; j < 5; j++) {
      out.push([s * (3.67 + j * .6), 3.59, 6.88, .51, 5.67, .18, j % 2 ? shade : steel],
        [s * (3.67 + j * .6), 3.48, 6.764, .048, 4.68, .075, honey])
    }
  }
  out.push([0, 2.4, 6.91, 6.52, 1.95, .154, steel])
  return out
}

/** 動く瞳を囲む回転絞り。最大半径1.83m、画面の内端は左右1.925m。 */
function aperture() {
  const out: Block[] = []
  for (let i = 0; i < 96; i++) {
    const a = tau * i / 96, x = Math.cos(a), y = Math.sin(a)
    out.push([1.366 * x, 1.366 * y, -.044, .744, .137, .12,
      i % 8 === 0 ? gold : ['#3b2821', '#5a3630', '#774531', '#75412a'][i % 4], a + .24])
    out.push([1.64 * x, 1.64 * y, .036, i % 4 ? .12 : .28, .046, .077, i % 4 ? honey : pale, a])
    if (i % 8 === 0) out.push([1.127 * x, 1.127 * y, .064, .14, .092, .08, pale, a])
  }
  return out
}

function Optics() {
  const frame = useMemo(machinery, []), blades = useMemo(aperture, [])
  const iris = useRef<Group>(null), scan = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (!iris.current?.parent?.visible) return
    const t = clock.elapsedTime
    iris.current.rotation.z = Math.sin(t * .61) * .27
    scan.current!.position.y = 2.9 + 1.93 * Math.sin(.94 * t)
  })
  return <>
    <Blocks parts={frame}/>
    <group ref={iris} position={[0, EYE_AT[1], -6.329]} name="watch-iris">
      <Blocks parts={blades}/>
      {[1.04, 1.741, 1.81].map((r, i) => <mesh key={r} position-z={.08}>
        <torusGeometry args={[r, i === 2 ? .02 : .046, 6, 80]}/>
        <meshBasicMaterial color={i === 1 ? honey : pale} toneMapped={false}/>
      </mesh>)}
    </group>
    {/* 走査帯は両側のサーバーラックの表面に限定。目線の正面と操作卓には出さない。 */}
    <group ref={scan}>
      {both.map(s => <mesh key={s} position={[6.605 * s, 0, 0]} rotation-y={-s * Math.PI / 2}>
        <planeGeometry args={[13.38, .88]}/>
        <shaderMaterial transparent depthWrite={false} blending={AdditiveBlending}
          vertexShader={`varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`
            varying vec2 q;
            void main(){
              float h=abs(q.y-.5);
              gl_FragColor=vec4(1.,.57,.13,.37*exp(-8.*h)+.55*exp(-83.*h));
            }`}/>
      </mesh>)}
    </group>
    {[1.7, 2.07, 2.73].map((r, i) => <mesh key={r} rotation-x={Math.PI / 2} position={[0, 6.84, -.42]}>
      <torusGeometry args={[r, i === 1 ? .12 : .047, 6, 72]}/>
      <meshBasicMaterial color={i === 1 ? honey : pale} toneMapped={false}/>
    </mesh>)}
  </>
}

/** 別室の装飾を広場から見せず、描画負荷も避ける。固定カメラとVRを含め、描画視点で選ぶ。 */
export function RoomAtmosphere() {
  const anchor = useRef<Group>(null), vault = useRef<Group>(null), optics = useRef<Group>(null)
  const eye = useMemo(() => new Vector3(), [])
  useFrame(({ camera, gl }) => {
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    cam.getWorldPosition(eye)
    anchor.current!.worldToLocal(eye)
    vault.current!.visible = eye.x > INNER.x0 - 4 && eye.x < INNER.x1 + 4
    optics.current!.visible = eye.x > META.x0 - 4 && eye.x < META.x1 + 4
  }, -101)
  return <group ref={anchor} name="room-atmosphere">
    <group ref={vault} position-x={innerX} name="orbital-vault"><Vault/></group>
    <group ref={optics} position-x={controlX} name="watch-gallery"><Optics/></group>
  </group>
}
