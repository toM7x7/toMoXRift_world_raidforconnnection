import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, CatmullRomCurve3, Vector3, type ShaderMaterial } from 'three'
import { Blocks, type Block, rng } from './Architecture'
import { raid } from './director'
import { TURN, turnT } from './fx'

// 判断系に連動する架空のワールド一覧。端末から実データを取得しない。
const surface = `
  varying vec2 atlas;
  varying float edge;
  void main(){
    atlas=uv;
    vec4 view=modelViewMatrix*vec4(position,1.);
    edge=1.-max(0.,dot(normalize(normalMatrix*normal),normalize(-view.xyz)));
    gl_Position=projectionMatrix*view;
  }`
const map = `
  varying vec2 atlas;
  varying float edge;
  uniform float elapsed, outage;
  void main(){
    vec2 uv=atlas+vec2(elapsed*.0025,0.);
    vec2 p=uv*vec2(360.,180.);
    vec2 cell=floor(p)*.053;
    float islands=sin(cell.x+2.*sin(cell.y*1.7))+cos(3.*cell.y+.7*sin(cell.x*2.))+.6*cos(cell.y*5.+cell.x*4.)+.3*sin(cell.x*9.-cell.y*7.);
    vec2 grid=abs(fract(p/15.)-.5);
    float link=smoothstep(.482,.50,max(grid.x,grid.y));
    float light=smoothstep(.21,.7,islands)*.58+.14;
    float point=(1.-smoothstep(.18,.41,length(fract(p)-.5)))*light;
    float pulse=1.-smoothstep(.0,.022,abs(fract(uv.y-elapsed*.045)-.5));
    float power=point*(1.+pulse)+.19*link+pow(edge,3.)*.83;
    vec3 col=mix(vec3(.007,.035,.126),vec3(.044,.004,.04),outage);
    col+=mix(vec3(.035,.63,.95),vec3(.86,.026,.09),outage)*power;
    col+=mix(vec3(.22,.74,1.),vec3(1.,.12,.016),outage)*pow(edge,9.);
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
  }`

// 立体の接続線と、その上を移動するパケットを一括描画する。
function meshData(){
  const nodes:Block[]=[], xyz:number[]=[], phase:number[]=[], r=rng(607)
  for(let i=0;i<58;i++){
    const a=i*2.4, radius=26+r()*32, height=5+r()*24
    const x=radius*Math.cos(a), z=radius*Math.sin(a)
    const size=.2+r()*.62
    nodes.push([x,height,z,size,size,size,i%3?'#90fbff':'#ffc1ff',a,.78,.78])
    const start=new Vector3(x,height,z)
    const end=new Vector3(0,8,-37)
    const mid=start.clone().lerp(end,.5)
    // 配信モニターの前を横切らない高さまで持ち上げる。
    mid.y+=13+r()*9
    const path=new CatmullRomCurve3([start,mid,end]).getPoints(40)
    for(let j=1;j<path.length;j++){
      xyz.push(...path[j-1].toArray(),...path[j].toArray())
      phase.push(i*.38+(j-1)/25,i*.38+j/25)
    }
  }
  return { nodes, positions:new Float32Array(xyz), phase:new Float32Array(phase) }
}

export function WorldGraph(){
  const {nodes,positions,phase}=useMemo(meshData,[])
  const globe=useRef<ShaderMaterial>(null), routes=useRef<ShaderMaterial>(null)
  const values=useMemo(()=>({elapsed:{value:0},outage:{value:0}}),[])
  useFrame((_,dt)=>{
    const b=raid.b
    const off = b.status==='lost' || (b.status==='running' && b.act>1 && !b.done.core && (turnT() ?? 1e9) >= TURN.reveal)
    // Fiber 側では渡した uniform が複製されるため、描画中の実体に書く。
    const u=globe.current!.uniforms
    u.outage.value+=(Number(off)-u.outage.value)*Math.min(1,dt*6)
    u.elapsed.value+=(off?-.4:1)*Math.min(.08,dt)
    routes.current!.uniforms.outage.value=u.outage.value
    routes.current!.uniforms.elapsed.value=u.elapsed.value
  })
  return <group name="world-graph">
    <mesh position={[0,9,-37]} name="decision-sphere">
      <sphereGeometry args={[17.5,96,64]}/>
      <shaderMaterial ref={globe} uniforms={values} vertexShader={surface} fragmentShader={map}/>
    </mesh>
    <Blocks parts={nodes}/>
    <lineSegments>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions,3]}/>
        <bufferAttribute attach="attributes-phase" args={[phase,1]}/>
      </bufferGeometry>
      <shaderMaterial ref={routes} uniforms={values} blending={AdditiveBlending} transparent depthWrite={false}
        vertexShader={`
          attribute float phase;
          varying float t;
          void main(){ t=phase; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`}
        fragmentShader={`
          varying float t;
          uniform float elapsed,outage;
          void main(){
            float packet=pow(fract(t-.19*elapsed),23.);
            gl_FragColor=vec4(mix(vec3(.17,.79,1.),vec3(1.,.13,.25),outage),.21+packet*.79);
          }`}/>
    </lineSegments>
  </group>
}
