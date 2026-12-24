import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { ShaderMaterial, type Group, type Mesh } from 'three'
import { spikeGeometry, spikeMaterial, strikeGeometry, strikeMaterial } from './elementHit'
import { once, raid } from './director'
import { applyEffect, say } from './player'
import { activeInstances } from './rules'
import { CROSS_HALF, FIELD_Z, INNER_R, OUTER_R, inSafety, type ElementShape } from './species'
import { NOISE } from './fx'
import { ARENA } from './layout'
import { cue } from './sound'

const w=ARENA.x1-ARENA.x0,h=ARENA.z1-ARENA.z0
/** 床の予告。避ける側は、ひび（氷）か放電（雷）が時間とともに満ちる。安全な側は静かな面のまま。
 *  境目は黒と白の二重線。避ける側には × を置き、色だけに頼らない */
const fieldMaterial=()=>new ShaderMaterial({
  transparent:true,depthWrite:false,toneMapped:false,
  uniforms:{uIce:{value:1},uP:{value:0},uT:{value:0},uA:{value:1},uHit:{value:-1}},
  vertexShader:'varying vec2 p;void main(){p=vec2(position.x,-position.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:`uniform float uIce,uP,uT,uA,uHit;varying vec2 p;${NOISE}
    vec2 cell(vec2 q){vec2 n=floor(q),f=fract(q);float a=9.,b=9.;
      for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 o=vec2(h21(n+g),h21(n+g+31.7));float d=length(g+o-f);if(d<a){b=a;a=d;}else if(d<b)b=d;}
      return vec2(a,b-a);}
    void main(){
      float r=length(p),m=min(abs(p.x),abs(p.y));
      // d>0 が当たる側（m）
      float d=uIce>.5?max(${INNER_R.toFixed(2)}-r,r-${OUTER_R.toFixed(2)}):${CROSS_HALF.toFixed(2)}-m;
      float bad=step(0.,d);
      vec3 c;float a;
      // × の印
      vec2 g=mod(p+2.,4.)-2.;vec2 k=vec2(g.x+g.y,g.x-g.y)*.7071;float cross=max(1.-smoothstep(.06,.09,abs(k.x))*1.,1.-smoothstep(.06,.09,abs(k.y)))*step(max(abs(k.x),abs(k.y)),.52);
      if(uIce>.5){
        vec2 q=cell(p*.62+.16*fbm(p*1.4)),s=cell(p*1.9+3.);
        float crack=smoothstep(.09,.0,q.y),fine=smoothstep(.1,.0,s.y)*smoothstep(.1,.9,uP);
        float frost=smoothstep(1.05-uP*1.15,1.25-uP*1.15,fbm(p*.9)+.25*fbm(p*4.));
        vec3 ice=mix(vec3(.10,.07,.34),vec3(.30,.27,.72),frost);
        ice=mix(ice,vec3(.86,.84,1.),max(crack*(.35+.65*uP),fine*.55)+frost*.22*fbm(p*7.));
        c=mix(vec3(.0,.44,.52)+vec3(.05,.24,.22)*smoothstep(.55,.0,abs(fract(r*.5-uT*.35)-.5)),ice,bad);
        a=mix(.72,.86,bad);
        c=mix(c,vec3(1.,.72,.95),cross*bad*.85);
      }else{
        float n1=fbm(p*.75+vec2(uT*.9,-uT*.6)),n2=fbm(p*1.7-vec2(uT*1.3,uT));
        float arc=smoothstep(.055,.0,abs(n1-.5))*(.4+.6*step(.35,h21(vec2(floor(uT*11.),1.))))+smoothstep(.03,.0,abs(n2-.5))*uP*.8;
        vec3 z=mix(vec3(.40,.15,.03),vec3(.92,.50,.05),.3+.7*uP*fbm(p*.6+4.));
        z=mix(z,vec3(1.,.95,.62),clamp(arc*(.45+.75*uP),0.,1.));
        c=mix(vec3(.02,.12,.26)+vec3(.0,.16,.2)*smoothstep(1.4,.0,-d),z,bad);
        a=mix(.62,.88,bad);
        c=mix(c,vec3(1.,.93,.35),cross*bad*.9);
      }
      // 境目
      float ink=smoothstep(.2,.17,abs(d-.0)),chalk=smoothstep(.11,.08,abs(d));
      c=mix(mix(c,vec3(.01,.01,.03),ink*.85),uIce>.5?vec3(.85,1.,1.):vec3(1.,.96,.7),chalk);a=max(a,ink*.95);
      a*=smoothstep(0.,.08,uP);
      c+=bad*(uP>.72?.5+.5*sin(uT*26.):0.)*.09;
      c+=bad*step(0.,uHit)*exp(-uHit*6.)*(uIce>.5?vec3(.5,.7,.9):vec3(1.,.85,.5));
      gl_FragColor=vec4(c,a*uA);
      #include <colorspace_fragment>
    }`,
})
const HIT_MS=2300
export function ElementField(){
  const floor=useMemo(fieldMaterial,[])
  useEffect(()=>()=>floor.dispose(),[floor])
  const fx=useMemo(()=>({spike:spikeGeometry(),ice:spikeMaterial(),strike:strikeGeometry(),bolt:strikeMaterial()}),[])
  useEffect(()=>()=>Object.values(fx).forEach(v=>v.dispose()),[fx])
  const group=useRef<Group>(null), ice=useRef<Mesh>(null), bolts=useRef<Mesh>(null)
  const last=useRef({key:'',at:-1e9,shape:'iceRing' as ElementShape,fight:''})
  useFrame(({clock})=>{
    const inst=raid.b.act===1 && activeInstances(raid.b,raid.now,'arena').find(v=>v.def.shape.type==='iceRing'||v.def.shape.type==='thunderCross')
    // 当たった後の絵は、技が終わってからも消えるまで続ける
    const hit=last.current
    if(hit.fight!==raid.b.fight){hit.fight=raid.b.fight;hit.at=-1e9}
    if(inst&&inst.t>=inst.warnMs&&hit.key!==inst.key&&inst.t<inst.warnMs+600){hit.key=inst.key;hit.shape=inst.def.shape.type as ElementShape;hit.at=raid.now-(inst.t-inst.warnMs)}
    const age=raid.now-hit.at, on=age>=0&&age<HIT_MS&&raid.b.status==='running'
    ice.current!.visible=on&&hit.shape==='iceRing';bolts.current!.visible=on&&hit.shape==='thunderCross'&&age<900
    fx.ice.uniforms.uAge.value=fx.bolt.uniforms.uAge.value=age/1000
    group.current!.visible=!!inst||on
    if(!inst){floor.uniforms.uA.value=0;floor.visible=false;return}
    floor.visible=true
    const shape=inst.def.shape.type as ElementShape
    const dt=inst.t-inst.warnMs
    const m=raid.present.find(p=>p.self && p.room==='arena' && !raid.downIds.has(p.id))
    const ok=m && inSafety(shape,m.x,m.z)
    if(dt<0 && m)say('受付AI「'+inst.def.say+'」 '+(ok?'安全':'移動！'),300)
    if(dt>=0)once(inst.key,()=>{
      if(dt<700)cue('boom')
      if(!m)return
      say(inst.def.name+(ok?'　回避！':'　被弾'),1200)
      if(!ok)applyEffect(inst.def.hit,inst.def.name)
    })
    const q=floor.uniforms
    q.uIce.value=shape==='iceRing'?1:0;q.uP.value=Math.min(1,inst.t/inst.warnMs);q.uT.value=clock.elapsedTime%600
    q.uHit.value=dt/1000
    q.uA.value=dt<0 ? 1 : Math.max(0,1-dt/950)
  })
  return <group ref={group} visible={false} name="element-field" position={[0,.048,FIELD_Z]}>
    <mesh rotation-x={-Math.PI/2} renderOrder={1} material={floor} raycast={()=>{}}><planeGeometry args={[w,h]}/></mesh>
    <mesh ref={ice} visible={false} geometry={fx.spike} material={fx.ice} frustumCulled={false} raycast={()=>{}}/>
    <mesh ref={bolts} visible={false} geometry={fx.strike} material={fx.bolt} frustumCulled={false} renderOrder={3} raycast={()=>{}}/>
  </group>
}
