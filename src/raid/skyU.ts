/** 空の戦いの色（朝 → 夕 → 夜）。空・雲海・雲・明かりが同じ値を読む */
import { Color } from 'three'
export const airU = {
  /** 空の戦場を見ているか（0/1） */
  uAir: { value: 0 },
  /** 0＝朝、1＝夕、2＝夜。なめらかに動く */
  uDay: { value: 0 },
  uTA: { value: 0 },
  uBolt: { value: 0 },
}
const C = (a: string, b: string, c: string) => [a, b, c].map((x) => new Color(x))
export const PAL = {
  dark: C('#7f9dcb', '#7b5a96', '#141f47'), lit: C('#ffffff', '#ffd6c4', '#7f95d0'), rim: C('#fff2d8', '#fff0c4', '#b9d0ff'), haze: C('#b9dcf4', '#f3a48c', '#42538a'), puff: C('#7f9dcb', '#7b5a96', '#2a3870'),
  sky: C('#dff1ff', '#ffc9a8', '#8aa4ff'), ground: C('#9fc4ea', '#8c5a94', '#27356e'), sun: C('#fff1d6', '#ffa466', '#b9ccff'),
}
export const SUN = [2.1, 1.9, 1.15], HEMI = [1.75, 1.35, 1.0]
export function pal(out: Color, k: keyof typeof PAL, day: number) {
  const i = Math.min(1, Math.floor(day)), l = PAL[k]
  return out.copy(l[i]).lerp(l[i + 1], Math.min(1, day - i))
}
export const palN = (l: number[], day: number) => { const i = Math.min(1, Math.floor(day)); return l[i] + (l[i + 1] - l[i]) * Math.min(1, day - i) }
export const SKY_NOISE = `float hash(vec2 p){
    vec3 p3 = fract(p.xyx * .1031);
    p3 += dot(p3, p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
  }
  float dust(vec2 uv){
    vec2 i = floor(uv), f = fract(uv);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
  }
  float cloud(vec2 p){return .55*dust(p)+.28*dust(p*2.1+7.)+.17*dust(p*4.3+19.);}`
/** SKY_NOISE と uDay・uTA・uBolt が要る。雲海の遠くも、この色へ溶かす */
export const AIR_GLSL = `/* 雲の上の空。朝 → 夕 → 夜 */
  vec3 air(vec3 d){
    float h=d.y,n=clamp(uDay-1.,0.,1.),e=clamp(uDay,0.,1.)*(1.-n);
    vec3 S=normalize(vec3(-.5,mix(.42,.075,clamp(uDay,0.,1.)),-.86));float m=max(0.,dot(d,S));
    vec3 day=mix(vec3(.62,.83,.95),vec3(.035,.19,.52),pow(clamp(h*1.25,0.,1.),.62));
    vec3 eve=mix(vec3(.98,.45,.27),vec3(.6,.2,.33),smoothstep(.0,.2,h));eve=mix(eve,vec3(.13,.1,.33),smoothstep(.14,.42,h));eve=mix(eve,vec3(.035,.045,.2),smoothstep(.35,.9,h));
    vec3 nig=mix(vec3(.055,.09,.24),vec3(.006,.011,.045),smoothstep(-.02,.55,h));
    vec3 c=mix(mix(day,eve,e),nig,n);
    /* 太陽と、そのまわりの明るさ */
    vec3 sc=mix(vec3(1.,.95,.82),vec3(1.,.55,.2),e);
    c+=sc*(pow(m,6.)*.16+pow(m,42.)*.34+pow(m,420.)*.6)*(1.-n);c=mix(c,vec3(1.,.97,.86)*(1.+.2*e),smoothstep(.99885,.99925,dot(d,S))*(1.-n));
    /* 高い所の、うすい筋雲 */
    vec2 q=d.xz/(h+.18);float w=dust(q*vec2(.8,2.6)+vec2(uTA*.004,0.)+dust(q*1.7)*1.4);float ci=smoothstep(.5,.92,w*.7+.3*dust(q*vec2(3.,9.)))*smoothstep(.06,.3,h)*smoothstep(1.,.5,h);
    c=mix(c,mix(mix(vec3(.97,.985,1.),vec3(1.,.62,.48),e),vec3(.1,.14,.32),n),ci*.55);
    /* 夜：天の川と星と月 */
    if(n>.01){
      vec3 r=vec3(d.x*.8+d.y*.6,d.y*.8-d.x*.6,d.z);float mw=exp(-9.*r.y*r.y)*(.35+.9*cloud(r.xz*3.+4.));c+=n*mw*vec3(.12,.12,.27)*smoothstep(.0,.3,h);
      vec3 ad=abs(d);vec2 u=ad.y>max(ad.x,ad.z)?d.xz/ad.y:ad.x>ad.z?d.yz/ad.x:d.xy/ad.z;
      for(int i=0;i<2;i++){vec2 g=u*(i==0?46.:92.);vec2 id=floor(g);float s=hash(id+float(i)*31.);vec2 o=vec2(hash(id+3.),hash(id+8.))*.6-.3;float tw=.7+.3*sin(uTA*(1.+3.*s)+s*90.);
        c+=n*tw*(i==0?1.1:.55)*smoothstep(.0,.25,h)*step(i==0?.955:.93,s)*smoothstep(i==0?.11:.15,.0,length(fract(g)-.5-o))*mix(vec3(.75,.85,1.),vec3(1.,.86,.7),hash(id+17.));}
      vec3 M=normalize(vec3(.45,.5,-.74));float md=dot(d,M);c+=n*vec3(.4,.5,.85)*(pow(max(0.,md),60.)*.35);c=mix(c,vec3(.93,.95,1.)*(.86+.16*dust(d.xy*46.)),n*smoothstep(.99915,.9994,md));
    }
    c+=vec3(.55,.6,1.)*uBolt*(.12+.2*smoothstep(.4,.0,h));
    return c;
  }`
