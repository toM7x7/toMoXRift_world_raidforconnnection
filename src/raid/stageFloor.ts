/**
 * 変わる床の描き方。1 枚の平面に、床の面・穴の壁・底を描き分ける。
 * 穴の奥行きは、見ている向きへ光線をのばして計算する（形は置かない）。左右の目でも正しくずれる。
 */
import { ShaderMaterial, Vector2, Vector3 } from 'three'
import { NOISE } from './fx'

/** 空・床・外の景色・粒が共有する値（Stage.tsx が毎コマ書く） */
export const stageU = {
  uKind: { value: 0 },
  /** 波の半径（m） */
  uWave: { value: 0 },
  uFrom: { value: new Vector2(0, -10) },
  uT: { value: 0 },
  uWarn: { value: 0 },
  /** 勝って床が戻っていくところか（赤い波を青緑に替える） */
  uHeal: { value: 0 },
  /** 稲光（0..1） */
  uFlash: { value: 0 },
  /** 空の混ざり具合 */
  uSky: { value: 0 },
}
export const floorU = {
  /** マスごと：0＝床、-1..0＝抜ける前ぶれ、0..1＝抜けた割合 */
  uHole: { value: new Float32Array(56) },
  /** 敵の足元の影（x, z, 半径） */
  uBoss: { value: new Vector3(0, -10, 3) },
}

export function floorMaterial() {
  return new ShaderMaterial({
    uniforms: { ...stageU, ...floorU },
    transparent: false, toneMapped: false,
    vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `
uniform float uKind,uWave,uT,uWarn,uFlash,uHeal;uniform vec2 uFrom;uniform float uHole[56];uniform vec3 uBoss;varying vec3 vW;${NOISE}
const vec2 O=vec2(-11.2,-12.8);const float T=3.2;
float hole(ivec2 c){return (c.x<0||c.y<0||c.x>6||c.y>7)?1.:uHole[c.y*7+c.x];}
bool solid(vec2 g){ivec2 c=ivec2(floor(g));float h=hole(c);if(h<=0.)return true;if(h>=1.)return false;
  vec2 f=abs(fract(g)-.5);return .5-max(f.x,f.y)>h*.5;}
/* 穴の中を水平に進み、壁までの距離を返す */
float trace(vec2 p,vec2 d,float far,out vec2 n){
  n=vec2(0.);vec2 g=(p-O)/T;vec2 e=vec2(7.,8.);vec2 inv=1./(d+vec2(d.x<0.?-1e-5:1e-5,d.y<0.?-1e-5:1e-5));
  float t0=0.;
  if(g.x<0.||g.y<0.||g.x>e.x||g.y>e.y){
    vec2 a=-g*inv,b=(e-g)*inv,lo=min(a,b),hi=max(a,b);float tn=max(lo.x,lo.y),tf=min(hi.x,hi.y);
    if(tn>tf||tf<0.||tn*T>far)return 1e4;
    n=lo.x>lo.y?vec2(-sign(d.x),0.):vec2(0.,-sign(d.y));t0=tn+1e-3;g+=d*t0;if(hole(ivec2(floor(g)))<=.5)return t0*T;
  }
  vec2 c=floor(g),s=sign(d),dd=abs(inv),side=(s*(c-g)+s*.5+.5)*dd;
  for(int i=0;i<13;i++){float t;
    if(side.x<side.y){t=side.x;side.x+=dd.x;c.x+=s.x;n=vec2(-s.x,0.);}else{t=side.y;side.y+=dd.y;c.y+=s.y;n=vec2(0.,-s.y);}
    if((t+t0)*T>far)return 1e4;
    if(c.x<0.||c.y<0.||c.x>=e.x||c.y>=e.y)return 1e4;
    if(hole(ivec2(c))<=.5)return (t+t0)*T;
  }
  return 1e4;
}
/* 割れ目：xy=最寄りの芯までの差、z=ふちまでの距離、w=種 */
vec4 cells(vec2 p){vec2 i=floor(p),f=fract(p),r=vec2(9.),id=vec2(0.);float m=9.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=vec2(h21(i+g),h21(i+g+37.))*.76+.12,q=g+o-f;float d=dot(q,q);if(d<m){m=d;r=q;id=i+g;}}
  float e=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=vec2(h21(i+g),h21(i+g+37.))*.76+.12,q=g+o-f;if(dot(q-r,q-r)>.001)e=min(e,dot(.5*(q+r),normalize(q-r)));}
  return vec4(r,e,h21(id+5.));}
float seam(vec2 p,float w,float aa){vec2 g=abs(fract((p-O)/T+.5)-.5)*T;float d=min(g.x,g.y);return 1.-smoothstep(w,w+aa,d);}
vec3 ramp(float h){return h<.45?mix(vec3(.05,.004,.002),vec3(.62,.05,.006),h/.45):h<.75?mix(vec3(.62,.05,.006),vec3(1.,.36,.03),(h-.45)/.3):mix(vec3(1.,.36,.03),vec3(1.,.86,.4),(h-.75)/.25);}

vec3 deep(vec2 q,float dist,vec3 V){
  float far=clamp(dist/60.,0.,1.);
  if(uKind<.5){ /* 溶岩の川：冷えた皮が流れ、すき間が光る */
    vec2 p=q*.23;vec2 w=vec2(fbm(p*1.3+uT*.03),fbm(p*1.3+9.-uT*.026));
    vec2 z=p+w*1.5+vec2(uT*.035,uT*.012);
    float a=fbm(z*2.1),ridge=1.-abs(a*2.-1.);float vein=pow(clamp(ridge*1.02,0.,1.),6.);
    float big=fbm(p*.8-uT*.02);float heat=.12+.52*vein+.55*smoothstep(.5,.78,big);
    heat+=.16*vnoise(z*9.)*vein;heat=mix(heat,.5+.2*big,far);
    return ramp(clamp(heat,0.,1.));
  }
  if(uKind<1.5){ /* 氷の海：割れた氷と、すき間の青緑の水 */
    vec2 p=q*.34+vec2(uT*.012,0.);vec4 c=cells(p+.22*vec2(vnoise(p*3.),vnoise(p*3.+5.)));
    float ice=smoothstep(.07,.11,c.z)*step(.34,c.w);float up=fbm(q*1.6);
    vec3 water=vec3(.004,.06,.095)+vec3(.02,.2,.24)*pow(1.-abs(fbm(q*.55+uT*.06)*2.-1.),7.);
    vec3 floe=mix(vec3(.3,.52,.64),vec3(.72,.86,.92),up*.7+.3*c.w)*(.62+.38*smoothstep(.1,.3,c.z));
    vec3 col=mix(water,floe,ice);col+=vec3(.05,.42,.45)*(1.-ice)*smoothstep(.16,.05,c.z)*.35;
    return mix(col,vec3(.17,.37,.46),far*.8);
  }
  if(uKind<2.5){ /* 雲の海 */
    vec2 p=q*.085+vec2(uT*.006,0.);vec2 w=vec2(fbm(p*1.6),fbm(p*1.6+7.));
    #define BIL(x) (1.-abs(2.*fbm(x)-1.))
    vec2 z=p*1.5+w*.9;float h=.68*BIL(z)+.32*BIL(z*2.7+3.);float h2=.68*BIL(z+vec2(-.05,-.07))+.32*BIL(z*2.7+3.+vec2(-.06,-.09));
    float lit=clamp(.42+(h-h2)*5.5,0.,1.);float bump=smoothstep(.3,.95,h);
    vec3 col=mix(vec3(.035,.026,.09),vec3(.3,.23,.47),bump*(.45+.55*lit));col=mix(col,vec3(.72,.55,.66),lit*lit*bump*.6);
    float cell=vnoise(p*1.4+floor(uT*3.)*7.);col+=vec3(.75,.7,1.)*uFlash*smoothstep(.45,.8,cell)*(.2+.6*(1.-bump));
    return mix(col,vec3(.24,.17,.36),far*.8);
  }
  /* 消えた所：深い縦穴。壁の灯りが遠ざかり、底から受付AI の目が見上げる。
     広場の外は 4 倍の穴につながる（床の縁の向こうが、ただの面に見えないように） */
  vec3 v=normalize(V);bool in1=abs(q.x)<14.&&q.y>-16.&&q.y<14.;
  if(!in1&&(abs(q.x)>61.9||q.y<-105.9))return vec3(.026,.011,.042);
  vec2 H=in1?vec2(14.,15.):vec2(62.,60.),C=in1?vec2(0.,-1.):vec2(0.,-46.);
  vec2 l=q-C,ta=(sign(v.xz)*H-l)/(v.xz+sign(v.xz)*1e-5);float t=min(ta.x,ta.y),D=in1?52.:46.;float tb=D/max(.004,-v.y);
  float gl=.62+.38*sin(uT*1.1);vec3 col;
  if(t<tb){
    float y=-v.y*t,u=ta.x<ta.y?l.y+v.z*t:l.x+v.x*t;float full=dist+t,px=.0011*full;
    vec2 cell=vec2(1.6,.8),k=vec2(u,y)/cell,id=floor(k),f=abs(fract(k)-.5);float n=h21(id+31.*step(ta.x,ta.y));
    float rib=1.-smoothstep(.05+px,.09+px*2.,abs(fract(u/6.4+.5)-.5)*6.4),deck=1.-smoothstep(.07+px,.12+px*2.,abs(fract(y/6.4+.5)-.5)*6.4);
    /* 棚：点いている箱、消えた箱 */
    float box=smoothstep(.47,.44-px*.2,f.x)*smoothstep(.44,.38-px*.4,f.y);vec3 c=vec3(.012,.016,.04)*(.5+n)*box;
    float led=step(.34,n)*smoothstep(.3,.26,abs(fract(k.x)-.45))*smoothstep(.12+px*.6,.07,f.y)*step(.25,fract(n*7.+uT*(.12+.3*n)));
    c+=mix(vec3(.03,.5,.62),vec3(.95,.12,.22),step(.8,n))*led*1.15;
    c=mix(c,vec3(.02,.028,.07),max(rib,deck)*.85);c+=vec3(.02,.35,.5)*deck*.35+vec3(.55,.05,.2)*smoothstep(.35,.0,y)*1.4;
    float dk=y/D;col=c*exp(-1.9*dk)*exp(-.006*full)+vec3(.42,.018,.03)*pow(dk,2.2)*gl+vec3(.01,.008,.03)*dk;
    col=mix(col,vec3(.028,.012,.045),smoothstep(45.,150.,full));
  }else{
    vec2 b=l+v.xz*tb;float R=length(b),full=dist+tb;
    float a=atan(b.y,b.x),iris=smoothstep(10.6,10.,R),lid=smoothstep(.0,.5,8.2*sqrt(max(0.,1.-b.x*b.x/196.))-abs(b.y));
    float open=.35+.65*smoothstep(.02,.14,abs(fract(uT*.13)-.5)*2.);float slit=smoothstep(.5,.0,length(b/vec2(1.5,8.4))-.72);
    float fib=.6+.4*vnoise(vec2(a*14.,R*.7-uT*.5));
    col=mix(vec3(.06,.004,.012),vec3(.24,.012,.02),exp(-R*.05));
    vec3 e=mix(vec3(1.,.42,.08),vec3(.75,.05,.03),smoothstep(2.,10.,R))*fib;e=mix(e,vec3(.015,0.,.004),slit);e+=vec3(1.,.3,.1)*smoothstep(.9,.0,abs(R-10.1))*.5;
    if(in1)col=mix(col,e*(.75+.25*gl),iris*mix(lid,lid*open,.6));
    col*=mix(1.,.35,smoothstep(40.,140.,full));
  }
  return col;
}
vec3 wall(vec2 q,vec2 n,float y,float D){
  float u=dot(q,vec2(n.y,-n.x)),k=clamp(y/D,0.,1.);float lit=.55+.3*n.y+.15*n.x;
  if(uKind<.5){float c=floor(u*1.9+.35*vnoise(vec2(u*3.,1.))),f=fract(u*1.9);float s=h21(vec2(c,3.));
    vec3 r=vec3(.09,.066,.064)*(.6+.8*s)*lit*(.72+.5*smoothstep(0.,.18,f)*smoothstep(1.,.8,f));
    r*=.7+.6*vnoise(vec2(u*7.,y*5.));float sh=.45+.55*smoothstep(0.,.12,f)*smoothstep(1.,.88,f);return (r+vec3(1.,.22,.025)*pow(k,2.6)*.95+vec3(.4,.05,.006)*k*.4)*sh+vec3(.07)*smoothstep(.07,.0,y);}
  if(uKind<1.5){float s=fbm(vec2(u*1.4,y*2.6));vec3 r=mix(vec3(.36,.66,.78),vec3(.02,.2,.33),pow(k,.7))*(.7+.5*s)*(.65+.5*lit);return r+vec3(.6,.85,.9)*smoothstep(.09,.0,y)*.55;}
  if(uKind<2.5){float s=fbm(vec2(u*1.8,y*2.2));vec3 r=vec3(.13,.11,.2)*(.6+.8*s)*(.6+.6*lit);r=mix(r,vec3(.9,.62,.22),smoothstep(.05,.03,abs(y-.2)));return mix(r,vec3(.22,.16,.36),smoothstep(.3,1.,k));}
  float bar=step(.5,fract(u*3.+floor(y*5.)*.5));return mix(vec3(.02,.05,.1),vec3(.5,.02,.1),smoothstep(.06,.02,y))+vec3(.02,.16,.24)*bar*(1.-k)*.4;
}
vec3 top(vec2 p,float dist,float edge){
  float fade=clamp(1.-dist/34.,0.,1.);vec3 c;
  if(uKind<.5){ /* 冷えた玄武岩。足元の合図が見えるよう、暗く彩度を落とす */
    vec4 v=cells(p*.74);float h=.5+.5*dot(normalize(vec3(h21(vec2(v.w,1.))-.5,1.1,h21(vec2(v.w,2.))-.5)),normalize(vec3(.4,.8,.45)));
    c=vec3(.052,.047,.054)*(.3+1.15*h*h)*(.7+.6*v.w)*(.72+.56*fbm(p*5.))*(.85+.3*vnoise(p*17.)*fade);
    float lip=smoothstep(.0,.055,v.z);c*=.22+.78*lip;c+=vec3(.045,.04,.044)*smoothstep(.03,.055,v.z)*smoothstep(.1,.055,v.z)*fade;
    float hot=smoothstep(2.6,.2,edge);c+=vec3(.95,.2,.03)*(1.-smoothstep(.008,.034,v.z))*(.1+.95*hot*hot)*(.7+.3*sin(uT*1.3+v.w*20.));
    c+=vec3(.42,.08,.01)*hot*hot*.22;
  }else if(uKind<1.5){ /* 厚い氷。中の白いひびが奥に見える */
    vec4 v=cells(p*.31+3.);c=mix(vec3(.028,.085,.15),vec3(.05,.15,.225),fbm(p*.7));
    c+=vec3(.1,.19,.23)*(1.-smoothstep(.0,.03,v.z))*fade;
    vec3 V=normalize(vW-cameraPosition);vec2 q=p+V.xz/max(.12,-V.y)*.35;vec4 w=cells(q*.52+9.);c+=vec3(.05,.17,.22)*(1.-smoothstep(.0,.05,w.z))*fade;
    float snow=smoothstep(.56,.72,fbm(p*.45+4.)+.36*smoothstep(3.4,.3,edge));c=mix(c,vec3(.4,.54,.63)*(.8+.3*fbm(p*4.)),snow*.62);
  }else if(uKind<2.5){ /* 雲の上の石舞台。金の象嵌 */
    vec2 g=(p-O)/T;vec2 id=floor(g);float n=h21(id);vec2 e=min(fract(g*2.),1.-fract(g*2.))*T*.5;float j=min(e.x,e.y);
    c=vec3(.062,.056,.094)*(.72+.5*h21(floor(g*2.)+9.))*(.6+.75*fbm(p*2.6))*(.85+.3*vnoise(p*15.)*fade);c*=.45+.55*smoothstep(.0,.03+.002*dist,j);
    float wet=smoothstep(.52,.7,fbm(p*.55+3.));c=mix(c,vec3(.13,.1,.21)+vec3(.3,.28,.5)*uFlash,wet*.4);
    float r=length(p-vec2(0.,-1.)),w=.03+.0014*dist,ring=0.;
    for(int i=0;i<4;i++){float R=i==0?3.1:i==1?3.35:i==2?8.6:9.1;ring=max(ring,1.-smoothstep(w*(i==2?2.4:1.),w*(i==2?3.2:2.),abs(r-R)));}
    c=mix(c,vec3(.5,.34,.11)*(.55+.7*fbm(p*3.)),ring*.85);
  }else{ /* データの消えた床 */
    vec2 g=(p-O)/T;vec2 id=floor(g);float n=h21(id+3.);c=vec3(.016,.02,.042)*(.7+.7*n);
    vec2 q=fract(g*8.);float w=.03+.004*dist;c+=vec3(.012,.06,.09)*(1.-smoothstep(w,w*2.,min(min(q.x,q.y),1.-max(q.x,q.y))))*fade;
    float bit=step(.82,h21(floor(g*8.)+floor(uT*(1.+n)+n*7.)*3.));c+=vec3(.0,.05,.07)*bit*fade;
  }
  vec3 sc=uKind<.5?vec3(.012):uKind<1.5?vec3(.14,.3,.38):uKind<2.5?vec3(.03,.025,.05):vec3(.05,.42,.55);
  c=mix(c,sc,seam(p,.014+.0006*dist,.02+.002*dist)*(uKind>2.5?.75:.55));
  float b=length(p-uBoss.xy);c*=1.-.6*smoothstep(uBoss.z,uBoss.z*.25,b);
  return c;
}
/* 抜ける前ぶれ：どの場でも同じ、赤い枠と流れる斜線。消えた場では市松の読み込みエラー柄 */
vec3 omen(vec3 c,vec2 p,float k,float dist){
  vec2 f=fract((p-O)/T);vec2 e=min(f,1.-f)*T;float d=min(e.x,e.y);float blink=.55+.45*sin(uT*(6.+22.*k*k));
  float st=smoothstep(.23,.27,abs(fract((p.x+p.y)*.62-uT*.8)-.5));
  vec3 hot=vec3(1.,.13,.05);
  if(uKind>2.5){vec2 g=floor(f*4.);float ck=mod(g.x+g.y,2.);c=mix(c,ck>.5?vec3(.86,.03,.1):vec3(.05,.0,.02),.6+.32*k);c+=vec3(.35,.05,.05)*k*blink*ck;}
  else c=mix(c,hot*(.42+.5*st+.35*k*blink),(.5+.26*st)*(.8+.2*k));
  float w=.05+.003*dist;c=mix(c,uKind>2.5?vec3(1.,.62,.5):vec3(1.,.5,.25),1.-smoothstep(w,w+.04,abs(d-.16)));
  float shut=1.-smoothstep(0.,.05,abs(max(abs(f.x-.5),abs(f.y-.5))*2.-(1.-k)));return mix(c,vec3(1.,.8,.6),shut*.7*k);
}
void main(){
  vec2 p=vW.xz;if(p.y>13.98)discard;
  float r=length(p-uFrom)+1.6*(fbm(p*.5)-.5)*2.;bool inRoom=abs(p.x)<13.98&&p.y>-15.98;
  float front=uWave-r;vec3 V=normalize(vW-cameraPosition);float dist=length(vW-cameraPosition);
  /* 前ぶれ：敵の足元から光る割れ目が走る */
  if(front<0.){
    if(!inRoom||(uWarn<=0.&&front<-1.6))discard;
    float reach=uWarn*24.-r;vec4 v=cells(p*.55+1.);
    /* 波が近づくほど割れ目が太り、床板はその中へ痩せて沈む */
    float eat=exp(front*.3)*step(.001,uWave);float wide=.022+.05*uWarn*smoothstep(0.,9.,reach)+.75*eat*(.6+.8*v.w);float crack=1.-smoothstep(wide*.75,wide,v.z);
    vec3 hc=uKind<.5?vec3(1.,.33,.06):uKind<1.5?vec3(.45,.95,1.):uKind<2.5?vec3(1.,.8,.32):vec3(1.,.1,.3);hc=mix(hc,vec3(.12,.85,.78),uHeal);
    float a=max(crack*smoothstep(0.,3.,reach)*step(.001,uWarn),smoothstep(-1.6,0.,front)*step(.01,uWave));
    if(a<.12)discard;
    /* 芯は白く、縁は暗い */
    float core=1.-smoothstep(0.,wide,v.z);core=clamp(core*(.75+.5*fbm(p*2.+uT*.8)),0.,1.);vec3 edgeC=uKind<.5?vec3(.3,.012,.004):hc*hc*.28;
    vec3 cc=uKind<.5?ramp(.22+.72*core):mix(edgeC,mix(hc,vec3(1.),smoothstep(.6,1.,core)),smoothstep(.05,.55,core));
    gl_FragColor=vec4(cc*(1.-.75*smoothstep(.75,1.,v.z/wide)),1.);
    #include <colorspace_fragment>
    return;
  }
  vec2 warp=(vec2(vnoise(p*1.7),vnoise(p*1.7+11.))-.5)*(uKind>2.5?0.:.3)+(vec2(vnoise(p*5.),vnoise(p*5.+3.))-.5)*(uKind>2.5?0.:.1);
  vec2 pp=p+warp;vec2 g=(pp-O)/T;float edge=min(min(pp.x-O.x,-O.x-pp.x),min(pp.y-O.y,-O.y-pp.y));vec3 c;
  if(solid(g)){
    c=top(pp,dist,edge);float h=hole(ivec2(floor(g)));if(h<0.)c=omen(c,pp,-h,dist);
    if(h>0.)c=omen(c,pp,1.,dist);
    float lip=smoothstep(.16,.03,edge);vec3 lc=uKind<.5?vec3(1.,.42,.08):uKind<1.5?vec3(.75,.97,1.):uKind<2.5?vec3(.95,.72,.3):vec3(1.,.12,.32);
    c=mix(c,lc,lip*.85);if(h>0.){vec2 f=abs(fract(g)-.5);float e=(.5-max(f.x,f.y)-h*.5)*T;c=mix(c*(1.-.4*h),lc,smoothstep(.32,.02,e));}
  }else{
    bool out_=g.x<0.||g.y<0.||g.x>7.||g.y>8.;float D=uKind<2.5&&out_?.62:1.15;
    vec2 d=normalize(V.xz+1e-6);float slope=length(V.xz)/max(.012,-V.y);vec2 n;float tw=trace(pp,d,D*slope,n);
    if(tw<9e3){c=wall(pp+d*tw,n,tw/slope,D);}
    else c=deep(uKind>2.5?p:p+d*min(D*slope,60.),dist,V);
    if(!out_){vec2 f=fract(g);float e=min(min(f.x,f.y),1.-max(f.x,f.y))*T;vec3 lc=uKind<.5?vec3(1.,.5,.12):uKind<1.5?vec3(.6,.95,1.):uKind<2.5?vec3(1.,.8,.4):vec3(1.,.12,.4);
      /* 線は、となりが残っている側だけ。全部抜けたあとに網を残さない */
      vec2 q=f-.5;ivec2 nb=ivec2(floor(g))+(abs(q.x)>abs(q.y)?ivec2(q.x>0.?1:-1,0):ivec2(0,q.y>0.?1:-1));bool edgeOut=nb.x<0||nb.y<0||nb.x>6||nb.y>7;
      c=mix(c,lc,(1.-smoothstep(.03,.075,e))*.8*(edgeOut?step(uKind,2.5):step(hole(nb),.5)));}
  }
  /* 呑まれた直後は溶けた面。まだらに冷えて、岩になる */
  if(uWave<100.){float w=exp(-max(0.,front-3.)*.05),n=fbm(p*.9+uT*.12);float m=smoothstep(.42,.6,w+(n-.5)*.7);
    vec3 lq=uKind<.5?ramp(clamp(.1+.82*fbm(p*.5+vec2(fbm(p+uT*.2),uT*.1)),0.,1.)):uKind<1.5?mix(vec3(.05,.28,.38),vec3(.75,.95,1.),n):uKind<2.5?mix(vec3(.12,.09,.24),vec3(.9,.72,.42),n*n):mix(vec3(.02,.0,.03),vec3(.8,.03,.2),step(.6,h21(floor(p*2.)+floor(uT*8.))));
    if(uHeal>.5){lq=mix(vec3(.01,.045,.08),vec3(.08,.62,.6),step(.86,h21(floor(p*2.)))*(.6+.4*sin(uT*5.+h21(floor(p*2.)+9.)*6.)));m*=.8;}
    c=mix(c,lq,m);c+=(uKind<.5?vec3(1.,.4,.06):lq)*smoothstep(.12,.0,abs(m-.4))*.35*step(.02,m);}
  c=mix(c,(uKind<.5?vec3(1.,.6,.2):uKind<1.5?vec3(.7,1.,1.):uKind<2.5?vec3(1.,.9,.55):mix(vec3(1.,.2,.45),vec3(.3,1.,.9),uHeal))*1.2,exp(-front*1.1)*step(uWave,45.));
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`,
  })
}
