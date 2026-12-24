/** 空の戦いの材質と形（判定は持たない） */
import { AdditiveBlending, BufferGeometry, CanvasTexture, Color, DoubleSide, Float32BufferAttribute, FrontSide, ShaderMaterial, SRGBColorSpace, Vector3, type IUniform, type Texture } from 'three'
import { rng } from './Architecture'
import { cloudAtlas, type Puff } from './clouds'
import { NOISE } from './fx'
import { AIR_GLSL, airU, SKY_NOISE } from './skyU'
import { makeCanvas } from './text'

type U = Record<string, IUniform>
const u = (o: Record<string, unknown>): U => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]))
const END = '#include <colorspace_fragment>'

/** 雲海：盛り上がった一枚の面。中心ほど細かい */
export function seaGeometry() {
  const R = 72, A = 120, pos: number[] = [], idx: number[] = []
  for (let i = 0; i <= R; i++) for (let j = 0; j <= A; j++) { const r = 235 * Math.pow(i / R, 1.75), a = (j / A) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r) }
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const p = i * (A + 1) + j, q = p + A + 1; idx.push(p, p + 1, q, p + 1, q + 1, q) }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setIndex(idx)
  return g
}
const SEA = `
  float bil(vec2 p){return pow(abs(2.*vnoise(p)-1.),.72);}
  float sea(vec2 p){vec2 w=vec2(vnoise(p*.03+3.),vnoise(p*.03+17.))*9.;vec2 q=(p+w)*.062+vec2(uTA*.006,uTA*.002);return .6*bil(q)+.27*bil(q*2.3+5.)+.13*bil(q*5.1+2.);}`
export const SEA_Y = 54, SEA_H = 9
export function seaMaterial(wake: IUniform) {
  return new ShaderMaterial({
    uniforms: { ...airU, uWake: wake, uDark: { value: new Color() }, uLit: { value: new Color() }, uRim: { value: new Color() } }, toneMapped: false, side: DoubleSide,
    vertexShader: `uniform float uTA;uniform vec4 uWake;varying vec3 vW;varying float vH;${NOISE}${SEA}
      void main(){vec3 p=position;float h=sea(p.xz);float d=length(p.xz-uWake.xy);
        /* 急浮上のまわり：くぼんで、輪になって盛り上がる */
        p.y+=(h-.5)*${SEA_H.toFixed(1)}-uWake.z*9.*exp(-d*d/60.)+uWake.w*7.*exp(-pow((d-uWake.w*26.)/5.,2.))*(1.-uWake.w);
        vH=h;vec4 w=modelMatrix*vec4(p,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader: `uniform float uTA,uDay,uBolt;uniform vec4 uWake;uniform vec3 uDark,uLit,uRim;varying vec3 vW;varying float vH;${NOISE}${SEA}${SKY_NOISE}${AIR_GLSL}
      void main(){vec3 V=vW-cameraPosition;float dist=length(V);vec2 p=vW.xz;float e=.9+dist*.03;
        float h=sea(p),hx=sea(p+vec2(e,0.)),hz=sea(p+vec2(0.,e));vec3 N=normalize(vec3((h-hx)*${SEA_H.toFixed(1)}/e,1.,(h-hz)*${SEA_H.toFixed(1)}/e));
        float f=fbm(p*.42+uTA*.03);N=normalize(N+vec3(f-.5,0.,fbm(p*.42+9.)-.5)*.5*exp(-dist*.012));
        vec3 L=normalize(vec3(-.5,mix(.55,.22,clamp(uDay,0.,1.)),-.86));float l=clamp(dot(N,L)*.62+.42,0.,1.);float up=smoothstep(.15,.85,h);
        vec3 c=mix(uDark,uLit,clamp(.16+l*(.4+.62*up)+(f-.5)*.12,0.,1.));c=mix(c,uRim,pow(clamp(l,0.,1.),4.)*up*.55);
        c+=vec3(.6,.65,1.)*uBolt*smoothstep(.55,.2,h)*.5;
        c+=vec3(1.,.42,.2)*uWake.z*exp(-dot(p-uWake.xy,p-uWake.xy)/70.)*.8;
        vec3 d=V/dist;vec3 far=air(normalize(vec3(d.x,max(d.y,.004),d.z)));gl_FragColor=vec4(mix(c,far,smoothstep(38.,205.,dist)),1.);
        ${END}
      }`,
  })
}
/** 雲海から立ち上がる雲。奥から順 */
export function skyPuffs(): Puff[] {
  const r = rng(71), l: Puff[] = []
  for (let i = 0; i < 58; i++) { const a = r() * 6.283, d = 48 + Math.pow(r(), 0.7) * 120, w = 17 + r() * 30 * (d / 110); l.push({ x: Math.cos(a) * d, y: SEA_Y + 1 + w * 0.2 + r() * 2, z: Math.sin(a) * d, w, h: w * (0.36 + r() * 0.24), k: [0, 3, 1, 3][Math.floor(r() * 4)], tint: (r() - 0.5) * 0.14 }) }
  return l.sort((a, b) => b.x * b.x + b.z * b.z - a.x * a.x - a.z * a.z)
}
/** 危ない高さを埋める雷雲（中心 0、上へ 24） */
export function bandPuffs(k: number): Puff[] {
  const r = rng(19), l: Puff[] = []
  for (let i = 0; i < 40; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 36, w = 7 + r() * 8; l.push({ x: Math.cos(a) * d * k, y: (4.5 + r() * 15) * k, z: Math.sin(a) * d * k, w: w * k, h: w * 0.6 * k, k: Math.floor(r() * 4), tint: (r() - 0.5) * 0.1 }) }
  return l.sort((a, b) => b.x * b.x + b.z * b.z - a.x * a.x - a.z * a.z)
}
/** 稲妻：折れ線を細い帯にする（高さ 0..1） */
export function boltGeometry() {
  const r = rng(33), pos: number[] = [], q: number[] = [], id: number[] = []
  for (let i = 0; i < 11; i++) {
    const a = r() * 6.283, d = 5 + Math.sqrt(r()) * 28; let x = Math.cos(a) * d, z = Math.sin(a) * d
    const line = (x0: number, z0: number, y0: number, y1: number, n: number, w: number) => {
      let px = x0, pz = z0
      for (let k = 0; k < n; k++) {
        const nx = px + (r() - 0.5) * 3.4, nz = pz + (r() - 0.5) * 3.4, a0 = y0 + ((y1 - y0) * k) / n, a1 = y0 + ((y1 - y0) * (k + 1)) / n
        for (const [e, s] of [[0, -1], [0, 1], [1, 1], [0, -1], [1, 1], [1, -1]]) { pos.push(e ? nx : px, e ? a1 : a0, e ? nz : pz); q.push(s * w, s); id.push(i) }
        px = nx; pz = nz
        if (w > 0.12 && r() < 0.25) line(px, pz, a1, a1 + (y1 - y0) * 0.24, 3, w * 0.45)
      }
    }
    line(x, z, 0, 1, 9, 0.2); x = z
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('q', new Float32BufferAttribute(q, 2)); g.setAttribute('id', new Float32BufferAttribute(id, 1))
  return g
}
export const boltMaterial = () => new ShaderMaterial({
  uniforms: u({ uAge: 0, uH: 24, uK: 1 }), transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide, blending: AdditiveBlending,
  vertexShader: `attribute vec2 q;attribute float id;uniform float uH,uK;varying float vS,vI;void main(){vec4 v=modelViewMatrix*vec4(position.x*uK,position.y*uH,position.z*uK,1.);v.x+=q.x*(1.+.012*length(v.xyz));vS=q.y;vI=id;gl_Position=projectionMatrix*v;}`,
  fragmentShader: `uniform float uAge;varying float vS,vI;void main(){float t=uAge-mod(vI*.37,1.)*.16;float a=step(0.,t)*max(0.,1.-t*3.4)*(.55+.45*step(.4,fract(t*17.+vI*.3)));if(a<.01)discard;float s=1.-abs(vS);gl_FragColor=vec4(mix(vec3(1.,.42,.2),vec3(1.,.97,.9),smoothstep(.25,.7,s)),a*smoothstep(0.,.35,s));
    ${END}
  }`,
})
/** 境目の面。危ない側から見ても、安全な側から見ても読める */
export const planeMaterial = () => new ShaderMaterial({
  uniforms: u({ uP: 0, uT: 0, uHit: 0, uShow: 0 }), transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
  vertexShader: 'varying vec2 p;varying vec3 w;void main(){p=position.xy;vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
  fragmentShader: `uniform float uP,uT,uHit,uShow;varying vec2 p;varying vec3 w;void main(){float r=length(p);if(r>1.)discard;float d=length(w-cameraPosition);
    vec2 g=abs(fract(p*12.)-.5);float px=.02+.0011*d;float grid=1.-smoothstep(px,px*2.,min(g.x,g.y));float rim=smoothstep(.955,.985,r);
    float wave=smoothstep(.05,.0,abs(r-uP))*step(.01,uP);float st=smoothstep(.2,.26,abs(fract((p.x+p.y)*7.-uT*.5)-.5));
    float a=(.2+.24*st+.5*grid*(1.-smoothstep(22.,62.,d))+.8*rim+.7*wave+.35*uHit)*uShow*smoothstep(1.5,5.,d);
    gl_FragColor=vec4(mix(vec3(.82,.02,.05),vec3(1.,.74,.48),clamp(rim*.5+wave+uHit+grid*.3,0.,1.)),a);
    ${END}
  }`,
})
/** 追ってくる球。縁が当たりの半径、内側の球が縁に届くと爆発 */
export const orbMaterial = () => new ShaderMaterial({
  uniforms: { ...u({ uP: 0, uT: 0, uIn: 0 }), uOut: { value: new Vector3(1, 0, 0) } }, transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
  vertexShader: 'varying vec3 vN,vP,vL;void main(){vL=position;vec4 v=modelViewMatrix*vec4(position,1.);vP=v.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*v;}',
  fragmentShader: `uniform float uP,uT,uIn;uniform vec3 uOut;varying vec3 vN,vP,vL;void main(){float f=1.-abs(dot(normalize(vN),normalize(-vP)));float lat=vL.y*5.+atan(vL.z,vL.x)*1.6;
    float st=smoothstep(.34,.4,abs(fract(lat-uT*.7)-.5));float blink=uP>.72?.5+.5*sin(uT*30.):0.;
    /* 外からは、深い赤のふちと白い線。中にいる人には、いちばん近い出口へ流れる矢羽根と、水色の出口 */
    float a=.05+.16*st;vec3 c=vec3(.88,.03,.1);
    if(!gl_FrontFacing&&uIn>.5){vec3 d=normalize(vL),e=normalize(cross(uOut,abs(uOut.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.))),g=cross(uOut,e);float an=acos(clamp(dot(d,uOut),-1.,1.)),az=atan(dot(d,g),dot(d,e));
      float zig=abs(fract(az*16./6.2832)-.5)*.24,ar=smoothstep(.3,.24,abs(fract(an*2.5-zig+uT*1.5)-.5))*smoothstep(.36,.6,an);a=.1+.2*smoothstep(1.2,3.1,an)+.4*ar*smoothstep(2.9,1.1,an);c=vec3(.86,.02,.1);
      float ex=smoothstep(.055,.03,abs(an-.36)),hole=smoothstep(.36,.3,an);c=mix(c,vec3(.45,1.,.95),max(ex,hole));a=mix(a,.16+.1*sin(uT*9.),hole);a=max(a,ex);}
    if(gl_FrontFacing){float rim=smoothstep(.45,.9,f),line=smoothstep(.86,.93,f);a=.07+.1*st+.6*rim+line*.4+.22*blink;c=mix(c,vec3(1.,.94,.88),line*.92+blink*.25);}
    gl_FragColor=vec4(c,a*smoothstep(0.,.08,uP));
    ${END}
  }`,
})
export const coreMaterial = () => new ShaderMaterial({
  uniforms: u({ uP: 0, uT: 0 }), transparent: true, depthWrite: false, toneMapped: false,
  vertexShader: 'varying vec3 vN,vP,vL;void main(){vL=position;vec4 v=modelViewMatrix*vec4(position,1.);vP=v.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*v;}',
  fragmentShader: `uniform float uP,uT;varying vec3 vN,vP,vL;${NOISE}void main(){float f=1.-abs(dot(normalize(vN),normalize(-vP)));float n=fbm(vL.xy*4.+vL.z*3.+uT);
    float rim=smoothstep(.55,.95,f);gl_FragColor=vec4(mix(vec3(.7,.02,.09),vec3(1.,.5,.22),rim*.8+n*.35),.22+.5*rim+.16*uP);
    ${END}
  }`,
})
/** ファイアウォール：燃えるれんがの壁。穴の所だけ抜けている */
export const wallMaterial = () => new ShaderMaterial({
  uniforms: u({ uT: 0, uShow: 0, uK: 1, uR: 3.5, uGo: 0, uHole: [0, 0, 0, 0, 0, 0] }), transparent: true, depthWrite: false, toneMapped: false, side: DoubleSide,
  vertexShader: 'varying vec2 p;varying vec3 w,cam;void main(){p=position.xy;vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;cam=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
  fragmentShader: `uniform float uT,uShow,uK,uR,uGo;uniform float uHole[6];varying vec2 p;varying vec3 w,cam;${NOISE}
    float hole(vec2 q){float m=1e3;for(int i=0;i<3;i++)m=min(m,length(q-vec2(uHole[i*2],uHole[i*2+1])));return m;}
    void main(){float d=length(w-cameraPosition),m=hole(p);vec3 v=vec3(p,0.)-cam;
    float fl=fbm(vec2(p.x*.34,p.y*.2-uT*1.5)),hot=fbm(vec2(p.x*1.1,p.y*.6-uT*2.6));vec3 c;float a=1.;
    if(m<uR){
      /* 穴の断面：厚み 1.8m。奥のふちまでの間だけ、れんがの切り口を見せる */
      vec2 b2=p+v.xy/max(.05,abs(v.z))*1.8;float o=hole(b2);if(o<uR)discard;float k=clamp((o-uR)/max(.001,length(b2-p)),0.,1.);
      c=mix(vec3(.24,.03,.02),vec3(1.,.5,.14),.25+.4*hot)*(.5+.6*k);c=mix(c,vec3(.35,1.,.95),.35*smoothstep(uR-.5,uR,m));
    }else{
      /* 大きさのそろわないれんが。1 段ごとにずらし、上の角に光、下に影 */
      float row=floor(p.y/2.1),len=3.6+2.2*h21(vec2(row,3.));vec2 b=vec2(p.x/len+h21(vec2(row,9.)),p.y/2.1),f=fract(b),id=vec2(floor(b.x),row);float n=h21(id);
      float px=.045+.0012*d,j=min(min(f.x,1.-f.x)*len,min(f.y,1.-f.y)*2.1),gap=1.-smoothstep(px,px*2.4,j);
      c=mix(vec3(.17,.02,.022),vec3(.42,.06,.035),n)*(.75+.5*fbm(p*1.3+n*9.));c*=1.+.5*smoothstep(.75,.97,f.y)-.45*smoothstep(.25,.03,f.y);
      c=mix(c,vec3(1.,.5,.1)*(.7+.7*hot),gap*.9);
      /* 火：下から立ち上がる */
      float fire=smoothstep(.55,.95,fl*.9+hot*.35-p.y/(58.*uK)+.02);float core=smoothstep(.62,1.,fire)*smoothstep(.5,.78,hot);c+=vec3(.95,.2,.02)*fire*fire*(.35+.75*hot);c=mix(c,vec3(1.,.78,.34),core*.8);
      /* 外側は、れんがごとに欠けて終わる */
      vec2 q=abs((id+vec2(.5-h21(vec2(row,9.)),.5))*vec2(len,2.1))/vec2(38.*uK,25.*uK);if(max(q.x,q.y)>.78+.2*n)discard;
      float rim=m-uR,r1=1.-smoothstep(.2,.3,rim),r2=(1.-smoothstep(0.,2.2,rim))*.45;c=mix(c,vec3(.35,1.,.95),max(r1,r2));a=.94;
    }
    gl_FragColor=vec4(c,a*uShow*smoothstep(1.,4.,d+3.*uGo));
    ${END}
  }`,
})
/** くぐる輪 */
export const ringMaterial = () => new ShaderMaterial({
  uniforms: u({ uT: 0, uShow: 0, uPop: 0 }), toneMapped: false, transparent: true,
  vertexShader: 'varying vec3 vN,vP;varying vec2 vU;void main(){vU=uv;vec4 v=modelViewMatrix*vec4(position,1.);vP=v.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*v;}',
  fragmentShader: `uniform float uT,uShow,uPop;varying vec3 vN,vP;varying vec2 vU;void main(){float f=dot(normalize(vN),normalize(-vP));float s=smoothstep(.25,.3,abs(fract(vU.x*12.-uT*.45)-.5));
    vec3 c=mix(vec3(.02,.1,.32),vec3(.16,.9,.92),smoothstep(.2,.7,f));c=mix(c,vec3(1.,1.,.92),s*.75*smoothstep(.2,.8,f));gl_FragColor=vec4(mix(c,vec3(1.),uPop),uShow*(1.-uPop));
    ${END}
  }`,
})
export const filmMaterial = () => new ShaderMaterial({
  uniforms: u({ uT: 0, uShow: 0, uPop: 0 }), toneMapped: false, transparent: true, depthWrite: false, side: DoubleSide,
  vertexShader: 'varying vec2 p;varying vec3 w;void main(){p=position.xy;vec4 q=modelMatrix*vec4(position,1.);w=q.xyz;gl_Position=projectionMatrix*viewMatrix*q;}',
  fragmentShader: `uniform float uT,uShow,uPop;varying vec2 p;varying vec3 w;void main(){float r=length(p);if(r>1.)discard;float a=.1+.34*smoothstep(.55,1.,r)+.2*smoothstep(.07,.0,abs(r-fract(1.-uT*.45)))*smoothstep(0.,.4,r);
    gl_FragColor=vec4(mix(vec3(.25,.95,1.),vec3(1.),uPop),(a+uPop*.8*(1.-uPop))*uShow*(1.-uPop*uPop));
    ${END}
  }`,
})
/** 敵を守る六角のシールド */
export const shieldMaterial = () => new ShaderMaterial({
  uniforms: u({ uT: 0, uShow: 0, uHit: 0, uScale: 1 }), toneMapped: false, transparent: true, depthWrite: false, side: FrontSide,
  vertexShader: 'varying vec3 vN,vP,vL;void main(){vL=position;vec4 v=modelViewMatrix*vec4(position,1.);vP=v.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*v;}',
  fragmentShader: `uniform float uT,uShow,uHit,uScale;varying vec3 vN,vP,vL;
    float hex(vec2 p){p=abs(p);return max(dot(p,vec2(.5,.8660254)),p.x);}
    void main(){float f=1.-abs(dot(normalize(vN),normalize(-vP)));vec3 a=abs(vL);vec2 q=(a.y>a.x&&a.y>a.z?vL.xz:a.x>a.z?vL.zy:vL.xy)*uScale;
      vec2 r=vec2(1.,1.7320508),h=r*.5;vec2 A=mod(q,r)-h,B=mod(q-h,r)-h;vec2 g=dot(A,A)<dot(B,B)?A:B;vec2 id=q-g;float e=smoothstep(.43,.49,hex(g));float bl=fract(sin(dot(id,vec2(12.9,78.2)))*43758.5);
      float on=.5+.5*sin(uT*2.+bl*6.28);float al=(.07+.5*pow(f,2.2)+e*.34+.12*on*step(.7,bl))*uShow+uHit*.5*e;gl_FragColor=vec4(mix(vec3(.15,.62,1.),vec3(.85,1.,1.),e*.6+pow(f,3.)*.5),al);
      ${END}
    }`,
})
/** 急浮上の柱 */
export const columnMaterial = () => new ShaderMaterial({
  uniforms: u({ uP: 0, uT: 0, uGo: 0 }), toneMapped: false, transparent: true, depthWrite: false, side: DoubleSide,
  vertexShader: 'varying vec2 vU;varying vec3 vN,vP;void main(){vU=uv;vec4 v=modelViewMatrix*vec4(position,1.);vP=v.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*v;}',
  fragmentShader: `uniform float uP,uT,uGo;varying vec2 vU;varying vec3 vN,vP;${NOISE}void main(){float f=1.-abs(dot(normalize(vN),normalize(-vP)));float y=vU.y;
    float st=smoothstep(.3,.36,abs(fract(y*13.+vU.x*6.-uT*1.1)-.5));float fill=smoothstep(uP+.015,uP-.015,y);float front=smoothstep(.02,.0,abs(y-uP));float rim=smoothstep(.6,.95,f),line=smoothstep(.93,.97,f);
    /* 夕焼けの橙に溶けないよう、地は濃い赤紫で沈める */
    float a=.2+(.08+.34*st)*(.4+.9*fill)+.5*rim+.5*line+.8*front;a*=smoothstep(0.,.06,uP)*(1.-uGo)*smoothstep(1.,.86,y);gl_FragColor=vec4(mix(mix(vec3(.3,0.,.12),vec3(.82,0.,.1),st*.8+rim*.6),vec3(1.,.94,.88),clamp(front+line,0.,1.)),min(a,.96));
    ${END}
  }`,
})
/** 煙と火花の弾け。uA＝煙、uB＝光 */
export function popGeometry() {
  const r = rng(47), pos: number[] = [], q: number[] = [], s: number[] = []
  for (let i = 0; i < 54; i++) {
    const a = r() * 6.283, y = r() * 2 - 1, k = Math.sqrt(1 - y * y), v = [Math.cos(a) * k, y, Math.sin(a) * k], spark = i >= 26 ? 1 : 0, z = [r(), r(), spark, Math.floor(r() * 4)]
    for (const c of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(...v); q.push(...c); s.push(...z) }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('q', new Float32BufferAttribute(q, 2)); g.setAttribute('s', new Float32BufferAttribute(s, 4))
  return g
}
export const popMaterial = () => new ShaderMaterial({
  uniforms: { ...u({ uAge: 0, uR: 3, uUp: 0, uA: new Color(), uB: new Color() }), uMap: { value: cloudAtlas() } }, toneMapped: false, transparent: true, depthWrite: false, side: DoubleSide,
  vertexShader: `attribute vec2 q;attribute vec4 s;uniform float uAge,uR,uUp;varying vec2 vU,vQ;varying float vA,vS,vL;void main(){
    float e=1.-exp(-uAge*(3.6+s.x*2.));float spark=s.z;vec3 d=normalize(position*vec3(1.,1.+uUp*.8,1.)+vec3(0.,uUp*.5,0.));vec3 p=d*uR*(spark>.5?.5+1.6*s.y:.3+.75*s.y)*e*vec3(1.,1.+uUp*(.6+1.6*s.x),1.);p.y-=spark*2.4*uAge*uAge+uUp*(1.-spark)*2.2*uAge*uAge;
    vec4 v=modelViewMatrix*vec4(p,1.);float z=spark>.5?.05*uR*(1.-uAge*.7):uR*(.26+.34*s.x)*(.4+.75*e);float c=cos(s.x*6.28),n=sin(s.x*6.28);vec2 k=spark>.5?q:mat2(c,n,-n,c)*q;v.xy+=k*max(0.,z);
    float near=spark>.5?smoothstep(1.2,5.5,length(v.xyz)):smoothstep(3.,9.,length(v.xyz));vU=(vec2(mod(s.w,2.),floor(s.w*.5))+q*.5+.5)*.5;vQ=q;vS=spark;vL=d.y;vA=near*(spark>.5?max(0.,1.-uAge*1.25):smoothstep(0.,.05,uAge)*max(0.,1.-uAge*(.62+.3*s.y)));gl_Position=projectionMatrix*v;}`,
  fragmentShader: `uniform sampler2D uMap;uniform vec3 uA,uB;uniform float uAge;varying vec2 vU,vQ;varying float vA,vS,vL;void main(){float a;vec3 c;if(vS>.5){float r=length(vQ);a=smoothstep(1.,.3,r)*vA;c=mix(uB,vec3(1.),smoothstep(.5,.0,r));}
    else{vec4 t=texture2D(uMap,vU);a=t.a*vA*.86;c=uA*(.55+.7*t.r);c=mix(c,uB,exp(-uAge*5.)*.85*(.4+.6*t.r));}if(a<.01)discard;gl_FragColor=vec4(c,a);
    ${END}
  }`,
})

// ───────── 勝ち：くじらが返すデータの絵札 ─────────
/** 8 種の絵札（写真・ハート・ふきだし・島・鍵・星・音符・顔）。文字は使わない */
export function cardAtlas() {
  const S = 256, { g, c } = makeCanvas(S * 4, S * 2), bg = ['#7fd4ff', '#ff9ac4', '#7dffc8', '#b99aff', '#ffd66b', '#ffb07a', '#8fb4ff', '#6ff0e8']
  bg.forEach((color, i) => {
    g.save(); g.translate((i % 4) * S, Math.floor(i / 4) * S)
    g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(10, 10, S - 20, S - 20, 40); g.fill()
    g.fillStyle = color; g.beginPath(); g.roundRect(26, 26, S - 52, S - 52, 28); g.fill(); g.clip()
    g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 16; g.lineCap = g.lineJoin = 'round'
    const P = (d: string) => new Path2D(d), dark = '#1d2b55'
    if (i === 0) { g.fillStyle = '#fff6c2'; g.beginPath(); g.arc(178, 86, 24, 0, 7); g.fill(); g.fillStyle = '#2f9c74'; g.fill(P('M10 230 L92 118 L142 186 L172 150 L250 240 Z')); g.fillStyle = '#1e7a5c'; g.fill(P('M92 118 L142 186 L172 150 L250 240 L120 240 Z')) }
    if (i === 1) g.fill(P('M128 196 C40 138 56 66 98 66 C116 66 126 80 128 92 C130 80 140 66 158 66 C200 66 216 138 128 196 Z'))
    if (i === 2) { g.fill(P('M62 74 H194 Q212 74 212 92 V150 Q212 168 194 168 H124 L92 200 V168 H62 Q44 168 44 150 V92 Q44 74 62 74 Z')); g.fillStyle = dark; for (const x of [88, 128, 168]) { g.beginPath(); g.arc(x, 121, 11, 0, 7); g.fill() } }
    if (i === 3) { g.fillStyle = '#6a4bc0'; g.fill(P('M62 142 H194 L158 206 H98 Z')); g.fillStyle = '#7dffa8'; g.beginPath(); g.ellipse(128, 142, 68, 18, 0, 0, 7); g.fill(); g.fillStyle = '#ff6a4a'; g.fillRect(96, 74, 10, 62); g.fillRect(150, 74, 10, 62); g.fillRect(84, 66, 88, 12); g.fillRect(92, 90, 72, 8) }
    if (i === 4) { g.fillStyle = '#fff'; g.beginPath(); g.arc(100, 104, 34, 0, 7); g.fill(); g.lineWidth = 20; g.stroke(P('M122 128 L186 190 M164 170 L182 152')); g.fillStyle = bg[4]; g.beginPath(); g.arc(100, 104, 13, 0, 7); g.fill() }
    if (i === 5) g.fill(P('M128 54 L150 104 L204 108 L163 144 L176 198 L128 168 L80 198 L93 144 L52 108 L106 104 Z'))
    if (i === 6) { g.lineWidth = 15; g.stroke(P('M104 172 V78 L186 62 V156')); for (const [x, y] of [[84, 176], [166, 160]]) { g.beginPath(); g.ellipse(x, y, 24, 18, -0.4, 0, 7); g.fill() } }
    if (i === 7) { g.fillStyle = dark; for (const x of [96, 160]) { g.beginPath(); g.ellipse(x, 110, 12, 18, 0, 0, 7); g.fill() } g.strokeStyle = dark; g.lineWidth = 12; g.stroke(P('M88 150 Q128 190 168 150')) }
    g.restore()
  })
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4
  return t
}
export const CARD_N = 170
export function cardGeometry() {
  const r = rng(88), pos: number[] = [], q: number[] = [], s: number[] = []
  for (let i = 0; i < CARD_N; i++) {
    const a = r() * 6.283, v = [Math.cos(a), r(), Math.sin(a)], z = [i / CARD_N, r(), i % 8, r()]
    for (const c of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { pos.push(...v); q.push(...c); s.push(...z) }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('q', new Float32BufferAttribute(q, 2)); g.setAttribute('s', new Float32BufferAttribute(s, 4))
  return g
}
/** uAge 秒。鼻の穴から吹き上がり、ひらひら降りる */
/** 大技：データを集めて育つ玉。uP＝進み、uDone＝止めるまでの進み */
export const burstMaterial = () => new ShaderMaterial({
  uniforms: u({ uP: 0, uT: 0, uDone: 0 }), toneMapped: false, transparent: true, depthWrite: false,
  vertexShader: `uniform float uT,uDone;varying vec3 vN,vP,vL;void main(){vL=position;float k=sin(position.y*7.+uT*5.)*sin(position.x*6.-uT*4.)*.05*uDone;vec4 v=modelViewMatrix*vec4(position*(1.+k),1.);vP=v.xyz;vN=normalMatrix*normal;gl_Position=projectionMatrix*v;}`,
  fragmentShader: `uniform float uP,uT,uDone;varying vec3 vN,vP,vL;${NOISE}
    float swirl(vec3 p,float s){float a=uT*s+p.y*1.1;p.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.xz;return fbm(p.xy*2.3+p.z*1.7+3.*s);}
    void main(){float c0=abs(dot(normalize(vN),normalize(-vP))),f=1.-c0;float n=swirl(vL,.8),m=swirl(vL.zxy*1.7,-1.3);
    float vein=smoothstep(.075,.0,abs(n-m));
    /* 濃い紫の奥に、桃と金の渦。まん中ほど白く熱い */
    vec3 c=mix(vec3(.012,.002,.05),vec3(.2,.008,.12),smoothstep(.35,.7,n));c=mix(c,vec3(.75,.07,.06),smoothstep(.55,.85,m)*.8);c+=vec3(1.,.36,.1)*vein*vein*(.7+.9*uP);
    c+=vec3(1.,.55,.3)*pow(c0,6.)*(.02+.5*uP*uP);c+=vec3(1.,.14,.4)*pow(f,3.)*1.1;
    float cr=smoothstep(.07,.0,abs(fbm(vL.xy*3.+vL.z*5.)-.5))*smoothstep(.1,1.,uDone);c=mix(c,vec3(.75,1.,1.),cr);gl_FragColor=vec4(c,.97);
    ${END}
  }`,
})
/** 玉のまわりの光。いつも見ている人の方を向く板 */
export const haloMaterial = () => new ShaderMaterial({
  uniforms: u({ uT: 0, uShow: 0 }), toneMapped: false, transparent: true, depthWrite: false, blending: AdditiveBlending,
  vertexShader: 'varying vec2 p;void main(){p=position.xy;vec4 v=modelViewMatrix*vec4(0.,0.,0.,1.);float s=length(modelMatrix[0].xyz);v.xy+=position.xy*s;gl_Position=projectionMatrix*v;}',
  fragmentShader: `uniform float uT,uShow;varying vec2 p;${NOISE}void main(){float r=length(p);float a=atan(p.y,p.x);float ray=.6+.4*vnoise(vec2(a*5.,uT*.7))+.35*pow(abs(sin(a*4.+uT*.35)),14.);
    float g=smoothstep(2.9,.95,r);g*=g*ray;gl_FragColor=vec4(mix(vec3(.55,.1,.6),vec3(1.,.62,.5),g)*g*uShow*.42,1.);
    ${END}
  }`,
})
/** 玉へ吸い込まれる絵札（cardGeometry を使う） */
export const intakeMaterial = (map: Texture) => new ShaderMaterial({
  uniforms: { ...u({ uT: 0, uShow: 0 }), uMap: { value: map } }, toneMapped: false, side: DoubleSide,
  vertexShader: `attribute vec2 q;attribute vec4 s;uniform float uT,uShow;varying vec2 vU;varying float vK;void main(){float t=fract(uT*(.16+.1*s.y)+s.x);float R=(1.-t*t)*(16.+12.*s.w)+1.5;float a=atan(position.z,position.x)+t*t*5.;
    vec3 p=vec3(cos(a)*R,mix((s.w-.62)*26.,0.,t*t),sin(a)*R);float sp=t*9.+s.w*6.;float k=(.3+.25*s.y)*smoothstep(0.,.15,t)*smoothstep(1.,.86,t)*uShow;vec4 v=modelViewMatrix*vec4(p,1.);v.xy+=vec2(q.x*cos(sp),q.y*(.75+.25*sin(sp)))*k;
    vU=(vec2(mod(s.z,4.),1.-floor(s.z*.25))+q*.5+.5)*vec2(.25,.5);vK=.7+.3*abs(cos(sp));gl_Position=projectionMatrix*v;}`,
  fragmentShader: `uniform sampler2D uMap;varying vec2 vU;varying float vK;void main(){vec4 t=texture2D(uMap,vU);if(t.a<.5)discard;gl_FragColor=vec4(t.rgb*vK,1.);
    ${END}
  }`,
})
export const cardMaterial = (map: Texture) => new ShaderMaterial({
  uniforms: { uAge: { value: 0 }, uMap: { value: map } }, toneMapped: false, transparent: false, side: DoubleSide,
  vertexShader: `attribute vec2 q;attribute vec4 s;uniform float uAge;varying vec2 vU;varying float vK;void main(){
    float t=uAge-s.x*4.6;float on=step(0.,t);t=max(0.,t);
    /* 上がりきる高さと広がり。頂点を過ぎたら、一定の速さで揺れながら降りる */
    float T=1.25+.4*s.y,h=(9.+7.*position.y);float up=min(t/T,1.);float y=h*(1.-(1.-up)*(1.-up))-max(0.,t-T)*(2.1+1.5*s.w)*smoothstep(0.,1.2,t-T);
    float R=(5.+17.*s.w)*(1.-exp(-t*.75));vec3 p=vec3(position.x*R,y,position.z*R);float fl=smoothstep(T*.7,T+.6,t);p.x+=fl*sin(t*1.9+s.w*20.)*.7;p.z+=fl*cos(t*1.6+s.y*20.)*.7;
    float a=t*(1.4+2.*s.y)+s.w*6.28,b=.7*sin(t*(1.7+s.w)+s.y*9.);vec2 k=q*(.26+.2*s.y)*on*smoothstep(0.,.35,t)*(1.-smoothstep(9.,11.,t));
    vec3 o=vec3(k.x*cos(a),k.y*cos(b)+k.x*sin(a)*sin(b)*.4,k.x*sin(a)+k.y*sin(b));p+=o;
    vU=(vec2(mod(s.z,4.),1.-floor(s.z*.25))+q*.5+.5)*vec2(.25,.5);vK=.72+.28*abs(cos(a));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
  fragmentShader: `uniform sampler2D uMap;varying vec2 vU;varying float vK;void main(){vec4 t=texture2D(uMap,vU);if(t.a<.5)discard;gl_FragColor=vec4(t.rgb*vK,1.);
    ${END}
  }`,
})
