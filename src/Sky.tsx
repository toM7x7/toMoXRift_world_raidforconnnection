import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import { BackSide, ShaderMaterial, type Mesh } from 'three'
import { stageU } from './raid/stageFloor'
import { AIR_GLSL, airU, SKY_NOISE } from './raid/skyU'

// XRift の架空のネットワークを内側から見る。視野を遮る平面や実写の背景を使わない。
const vertex = `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`
const fragment = `
  uniform float uKind,uSky,uT,uFlash,uAir,uDay,uTA,uBolt;
  varying vec3 vDir;
  ${SKY_NOISE}
  /* 変わったステージの空：溶岩の噴煙、氷原のオーロラ、雷雲、消えたデータの格子 */
  vec3 stage(vec3 d){
    float h=d.y;vec2 q=d.xz/(abs(h)+.28);
    if(uKind<.5){
      float n=cloud(q*1.5+vec2(uT*.012,0.)),m=cloud(q*3.4-vec2(uT*.02,uT*.01)+n);
      vec3 c=mix(vec3(.34,.075,.02),vec3(.028,.012,.018),smoothstep(-.02,.52,h));
      c+=vec3(.95,.27,.05)*exp(-13.*abs(h))*.62;
      c=mix(c,vec3(.022,.014,.018),smoothstep(.42,.72,m)*smoothstep(.0,.3,h)*.85);
      c+=vec3(.75,.14,.025)*smoothstep(.62,.3,m)*smoothstep(.62,.05,h)*smoothstep(-.02,.1,h)*.42;
      float a=length(vec2(d.x*1.25,h-.24));c+=vec3(1.,.36,.08)*exp(-7.*a)*step(d.z,0.)*(.75+.25*sin(uT*2.1+n*5.));
      float px=d.x/(max(.02,h-.2)*.62+.055)+.5*sin(h*9.-uT*.1);float pl=(1.-smoothstep(.45,1.15,abs(px)))*smoothstep(.2,.26,h)*step(d.z,0.);
      float sm=cloud(vec2(d.x*8.,h*7.-uT*.13));c=mix(c,mix(vec3(.05,.03,.034),vec3(.62,.16,.05),smoothstep(.45,.75,sm)*exp(-4.*(h-.2))),pl*.9*smoothstep(1.,.5,h));
      return c;
    }
    if(uKind<1.5){
      vec3 c=mix(vec3(.055,.17,.23),vec3(.004,.014,.045),smoothstep(-.04,.5,h));
      float a=atan(d.x,-d.z);
      for(int i=0;i<3;i++){float k=float(i);float w=.36+.13*k+.09*sin(a*2.+uT*.07+k*2.)+.05*sin(a*5.-uT*.11+k);float up=h-w;
        float ray=.55+.45*dust(vec2(a*22.+k*9.+uT*.25,k));float cur=smoothstep(-.012,.02,up)*exp(-up*(5.5+k*1.6))*ray*step(0.,h);
        c+=mix(vec3(.05,.95,.62),vec3(.42,.22,.95),clamp(up*3.4,0.,1.))*cur*(.42-.1*k);}
      vec2 s=(abs(d.y)>.7?d.xz:d.xy/ (abs(d.z)+.3))*70.;c+=.7*step(.965,hash(floor(s)))*smoothstep(.32,.0,length(fract(s)-.5))*smoothstep(.1,.4,h);
      return c;
    }
    if(uKind<2.5){
      float n=cloud(q*1.2+vec2(uT*.02,uT*.008)),m=cloud(q*2.6+n*1.4-vec2(uT*.03,0.));
      vec3 c=mix(vec3(.3,.22,.42),vec3(.03,.022,.08),smoothstep(-.03,.55,h));
      c=mix(c,vec3(.02,.016,.05),smoothstep(.38,.66,m)*smoothstep(.02,.35,h)*.85);c+=vec3(.42,.27,.5)*smoothstep(.55,.38,m)*smoothstep(.5,.0,h)*.35;
      c+=vec3(1.,.62,.36)*exp(-16.*abs(h-.02))*.34;
      c+=vec3(.62,.58,1.)*uFlash*(smoothstep(.62,.34,m)*.6+.08)*smoothstep(-.05,.2,h);
      return c;
    }
    float la=asin(h)*7.64,lo=atan(d.x,-d.z)*7.64;vec2 g=abs(fract(vec2(lo,la))-.5);float w=.014/max(.12,sqrt(1.-h*h));
    vec3 c=vec3(.004,.004,.013)+vec3(.02,.008,.035)*exp(-3.*abs(h));
    float cell=hash(floor(vec2(lo,la))+floor(uT*.7+hash(floor(vec2(lo,la)))*5.)*3.);
    c+=(1.-smoothstep(.0,.02,.5-g.y))*vec3(.015,.12,.18)+(1.-smoothstep(.0,w+.014,.5-g.x))*vec3(.015,.12,.18);
    c+=step(.965,cell)*vec3(.24,.0,.085);float band=fract(h*.5-uT*.045);c+=vec3(.0,.09,.12)*smoothstep(.985,1.,band);
    return c;
  }
  ${AIR_GLSL}
  void main(){
    vec3 d = normalize(vDir);
    if(uAir>.5){gl_FragColor=vec4(air(d),1.);
      #include <colorspace_fragment>
      return;}
    if(uSky>.999){gl_FragColor=vec4(stage(d),1.);
      #include <colorspace_fragment>
      return;}
    float h = d.y;
    float haze = exp(-4.5*abs(h-.04));
    vec3 c = vec3(.003,.005,.029) + vec3(.012,.068,.17)*haze;
    vec2 p = vec2(d.x+.32*d.z, d.y-.22*d.x);
    float n = dust(4.*p) + .45*dust(9.*p)+.18*dust(27.*p)+.08*dust(64.*p);
    float v = p.y - .26 + .22*sin(4.*d.x+2.*d.z)+.21*(n-.75);
    vec3 glow = mix(vec3(.014,.32,.69),vec3(.36,.042,.69),smoothstep(-.82,.75,d.x));
    c += glow * (.45*exp(-6.*abs(v))+.045*exp(-30.*abs(v))) * n*n;
    // 任意の向きで星の粒が潰れないよう、面の向きで射影を選ぶ。
    vec3 a=abs(d);
    vec2 q = (a.y>max(a.z,a.x)?d.xz:a.x>a.z?d.zy:d.xy)*88.;
    float star = hash(floor(q));
    vec2 delta = abs(fract(q) - vec2(.18+.62*hash(floor(q)+9.), .24+.55*hash(floor(q)+14.)));
    c += (.3+glow)*step(.897,star)*(1.-smoothstep(.0,.13,length(delta)));
    if(uSky>.001)c=mix(c,stage(d),uSky);
    gl_FragColor = vec4(c,1.);
    #include <colorspace_fragment>
  }`

export function Sky() {
  const mat = useMemo(() => new ShaderMaterial({ uniforms: { ...stageU, ...airU }, side: BackSide, depthWrite: false, vertexShader: vertex, fragmentShader: fragment }), [])
  const mesh = useRef<Mesh>(null)
  // 雲の上は 90m 先。空の球を見ている人へ寄せる
  useFrame(({ camera, gl }) => { const p = mesh.current!.position; if (airU.uAir.value) p.setFromMatrixPosition((gl.xr.isPresenting ? gl.xr.getCamera() : camera).matrixWorld); else p.set(0, 0, 0) }, -50)
  return <mesh ref={mesh} renderOrder={-10} frustumCulled={false} material={mat}>
    <sphereGeometry args={[150,48,32]}/>
  </mesh>
}
