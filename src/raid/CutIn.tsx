/**
 * カットイン：大事な瞬間を 1〜3 秒ほどの帯で見せる（正本は design/cutin.md）。
 *   - raid を読むだけ。判定・時計・同期には触らない。自分の画面だけに出す（鏡に写さない）
 *   - 敵は右、味方は左。敵の帯はふちが欠け、味方の帯はなめらか
 *   - 1 枚の板と 1 つのシェーダー。顔は手元のモデルを撮った切り抜き（public/cut-*.webp）
 *   - VR は 2.4 m 先の板。閃光・ゆれ・細かい点滅は使わない
 */
import { useXRift } from '@xrift/world-components'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Color, CustomBlending, MathUtils, NoColorSpace, OneFactor, OneMinusSrcAlphaFactor, Quaternion, ShaderMaterial, SRGBColorSpace, Texture, ImageLoader, Vector2, Vector4, type Group, type Mesh, type WebGLRenderer } from 'three'
import { TOUCH } from './attackInput'
import { ease, NOISE, span } from './fx'
import { headFollow, screenOf } from './screen'
import { FONT, makeCanvas, type Pen2D } from './text'

/**
 * 絵ごとの決めごと。eye＝目の位置（左下が 0）、fade＝左右の端を消す幅、glint＝目のかわりに光らせる所。
 * near＝寄り、far＝襲来の引き：[絵の高さ, 目の高さ, 画面の端から目まで]。帯の板の高さを 1 とする。lift＝縦長の画面で顔を上げる量（題に隠れないように）
 */
type Put = readonly [number, number, number]
interface Art { eye: readonly [number, number]; fade: readonly [number, number]; near: Put; far?: Put; glint?: readonly [number, number]; lift?: number }
const ART = {
  'magma-1': { eye: [0.54, 0.3], fade: [0, 0], near: [1.68, 0.1, 0.86], far: [0.76, -0.07, 0.55], glint: [0.53, 0.275] }, 'magma-2': { eye: [0.567, 0.456], fade: [0, 0], near: [1.9, 0.15, 0.92], glint: [0.536, 0.46] },
  'frost-1': { eye: [0.493, 0.333], fade: [0, 0], near: [1.25, 0.09, 0.84], far: [0.73, -0.1, 0.58] }, 'frost-2': { eye: [0.497, 0.375], fade: [0, 0], near: [1.28, 0.13, 0.86] },
  'storm-1': { eye: [0.488, 0.333], fade: [0, 0], near: [1.3, 0.09, 0.84], far: [0.73, -0.1, 0.59] }, 'storm-2': { eye: [0.482, 0.453], fade: [0, 0], near: [1.36, 0.14, 0.88] },
  // 角を壊したあとの顔
  'magma-4': { eye: [0.567, 0.456], fade: [0, 0], near: [2.05, 0.14, 0.92], glint: [0.536, 0.46] }, 'frost-4': { eye: [0.485, 0.39], fade: [0, 0], near: [1.36, 0.13, 0.86] }, 'storm-4': { eye: [0.469, 0.464], fade: [0, 0], near: [1.42, 0.14, 0.88] },
  // 部位破壊の帯だけに使う、腕・翼・腕輪の寄り
  'magma-3': { eye: [0.36, 0.55], fade: [0, 0], near: [1.35, 0.06, 0.8] }, 'frost-3': { eye: [0.34, 0.55], fade: [0, 0], near: [1.2, 0.06, 0.8] }, 'storm-3': { eye: [0.22, 0.5], fade: [0, 0], near: [1.2, 0.04, 0.8] },
  'judge-3': { eye: [0.47, 0.68], fade: [0, 0], near: [1.2, 0, 0.8] }, 'judge-4': { eye: [0.5, 0.55], fade: [0.34, 0], near: [1.2, 0, 0.8] },
  judge: { eye: [0.5, 0.42], fade: [0.2, 0], near: [1.06, -0.03, 0.82], glint: [0.05, 0.66], lift: 0.15 },
  'nez-1': { eye: [0.491, 0.504], fade: [0.1, 0.1], near: [1.02, 0.02, 0.8] }, 'nez-2': { eye: [0.471, 0.566], fade: [0.16, 0], near: [1.02, 0.02, 0.84], glint: [0.493, 0.546] }, 'nez-3': { eye: [0.485, 0.589], fade: [0.05, 0], near: [1.06, 0.08, 0.86], lift: 0.08, glint: [0.497, 0.58] },
  whale: { eye: [0.755, 0.53], fade: [0, 0], near: [1.0, 0.0, 0.38], far: [0.84, -0.02, 0.32] },
  raika: { eye: [0.56, 0.51], fade: [0, 0], near: [1.1, -0.055, 0.68] }, mint: { eye: [0.55, 0.5], fade: [0, 0], near: [1.1, -0.04, 0.68] }, shell: { eye: [0.55, 0.52], fade: [0, 0], near: [1.1, -0.04, 0.68] }, trio: { eye: [0.5, 0.5], fade: [0, 0], near: [1.02, 0, 0.86] },
} as const satisfies Record<string, Art>
export type ArtId = keyof typeof ART

export type CutKind = 'boss' | 'foe' | 'ally' | 'break' | 'versus' | 'reveal' | 'clear'
export interface Cut {
  kind: CutKind
  /** 題（\n で 2 行）・効果の一行・上の小さな札 */
  big: string; small?: string; tag?: string
  art: ArtId
  /** 途中で切りかわる絵 */
  then?: ArtId
  /** 対決の相手 */
  against?: ArtId
  /** 部位破壊：絵の中の、壊れた所（左下が 0）と絵の高さ。flip は左右を返す（反対の腕） */
  at?: readonly [x: number, y: number, tall?: number]; flip?: boolean
  /** 帯の色と、陰の色 */
  main: string; deep: string
  /** 出すまでの間（ms） */
  after?: number
  /** 同じ戦いで 2 回目からの大技 */
  short?: boolean
  /** 弱い物は、強い物が出ているあいだは出さない */
  rank?: number
  /** 前の帯を待てる長さ（ms）。過ぎたら出さない */
  wait?: number
  /** 帯が出た瞬間に鳴らす音 */
  hear?: () => void
}
const LONG: Record<CutKind, number> = { boss: 2.4, foe: 1.35, ally: 1.2, break: 1.1, versus: 1.35, reveal: 2.8, clear: 3.4 }
const RANK: Record<CutKind, number> = { reveal: 7, clear: 6, boss: 5, versus: 5, foe: 4, break: 3, ally: 3 }
/** 裏切りの帯で、笑顔が赤い目に変わる時刻（秒）。Moments が、fx.ts の TURN.reveal より、この分だけ早く帯を出す。帯が消えると、変身していく全身（TURN.mad）が見える */
export const REVEAL_AT = 0.9
/** 帯が着地する時刻（秒）。題と顔がここで止まり、ゆれる。白く光るのは 1 回だけで、絵がかわる帯はかわる瞬間、ほかはここ */
const LAND = 0.28

const line: { cut: Cut; at: number; until: number }[] = []
/** 検査と撮影用。freeze に秒を入れると、その時刻で止まる */
export const cutProbe = { on: '', kind: '' as CutKind | '', age: 0, long: 0, n: 0, log: [] as string[], loaded: [] as string[], freeze: null as number | null, clock: null as (() => number) | null,
  /** 撮影用：試合からの帯を止める・縦の位置・出ている秒 */ mute: false, y: null as number | null, hold: null as number | null }
const clock = () => cutProbe.clock?.() ?? performance.now()
export function cutin(cut: Cut) {
  if (cutProbe.mute) return
  const at = clock() + (cut.after ?? 0)
  line.push({ cut, at, until: at + (cut.wait ?? 1100) })
  if (line.length > 6) line.shift()
}
/** 途中の物も、待っている物も消す */
export function clearCuts() { line.length = 0; state.cut = null }

/** その試合で使う絵。読むのは試合が始まってから */
let want: ArtId[] | null = null
export const useArt = (ids: ArtId[]) => { want = ids }

const VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
const FRAG = `
uniform float uA,uT,uOpen,uLine,uFlash,uSide,uFoe,uCalm,uTilt,uPop,uSplit,uTear,uCrack,uSweep,uGlint,uSoft,uWedge,uVersus,uAlpha,uThick,uFlip,uRow;
uniform vec3 uMain,uDeep,uMain2,uDeep2;
uniform sampler2D uFace,uFace2,uText;
uniform vec4 uBox,uBox2,uTitle,uFade;
uniform vec2 uEye,uEye2,uGlow;
uniform float uSwap;
varying vec2 vUv;
${NOISE}
float box(vec2 u){vec2 q=step(0.,u)*step(u,vec2(1.));return q.x*q.y;}
// 題の絵。上から uRow の分だけを使う
vec3 word(vec2 u){vec2 q=clamp(u,0.,1.);return texture2D(uText,vec2(q.x,1.-(1.-q.y)*uRow)).rgb*box(u);}
// 目へ集まる線。角度を区切って太さと始まりを変える（端がつながるように割り切れる数で）
float rays(vec2 d,float n,float beat){
  float u=atan(d.y,d.x)/6.2831853*n,i=mod(floor(u),n),f=abs(fract(u)-.5);
  float w=.44*h21(vec2(i,beat)),from=.18+.75*h21(vec2(i,beat+7.));
  return smoothstep(w,w*.35,f)*step(.42,h21(vec2(i,beat+3.)))*smoothstep(from,from+.35,length(d*vec2(.62,1.)));
}
// ガラスの割れ目：当たった所から、1 本ずつ折れながら広がる。xy＝かけらごとのずれ、z＝割れ目の線
float bend(float j,float r){j=mod(j,9.);float i=floor(r*8.);return (mix(h21(vec2(j,i+.5)),h21(vec2(j,i+1.5)),fract(r*8.))-.5)*.86;}
vec3 glass(vec2 d,float grow){
  float r=length(d),u=atan(d.y,d.x)/6.2831853*9.+9.,i=floor(u),f=fract(u);
  float lo=bend(i,r),hi=1.+bend(i+1.,r);
  if(f<lo){i-=1.;f+=1.;hi=lo+1.;lo=bend(i,r);}else if(f>hi){i+=1.;f-=1.;lo=hi-1.;hi=1.+bend(i+1.,r);}
  float n=mod(i,9.),ray=min(f-lo,hi-f)*r*.698;
  // かけらを横に切る線。1 枚ごとに場所と傾きを変える
  float q=r/.17+h21(vec2(n,1.))+(f-.5)*1.5*(h21(vec2(n,2.))-.5),g=fract(q);
  vec2 cell=vec2(n,floor(q));
  float ring=min(g,1.-g)*.17+step(h21(cell+11.),.3);
  float in1=step(r,grow),w=.003+.004*h21(cell+5.);
  return vec3((vec2(h21(cell+3.),h21(cell+7.))-.5)*in1,smoothstep(w,w*.3,min(ray,ring))*in1);
}
vec4 face(sampler2D t,vec2 u,vec2 fade){
  vec4 c=texture2D(t,clamp(u,0.,1.));
  float e=smoothstep(0.,max(fade.x,.004),u.x)*smoothstep(0.,max(fade.y,.004),1.-u.x)*smoothstep(1.,.965,u.y);
  c.a*=box(u)*e; return c;
}
void main(){
  vec2 p=vec2((vUv.x-.5)*uA,vUv.y-.5);
  float beat=floor(uT*14.)*(1.-uCalm);
  // 裂ける間は、帯を横に切ってずらす
  float slice=floor(p.y*13.+3.);
  p.x+=uTear*(h21(vec2(slice,beat))-.5)*.75*step(.35,h21(vec2(slice+9.,beat)));
  float k=p.x/(.5*uA),y=p.y-uTilt*k;
  float side=k*uSide*.5+.5;
  // ふち。敵は四角く欠ける
  float cell=floor(p.x*17.);
  float bite=uFoe*(.35+1.4*(1.-uOpen)+2.*uTear);
  float th=uThick*uOpen*(1.+uWedge*uSide*k*(1.-uVersus));
  float up=th+bite*.034*(h21(vec2(cell,beat+1.))-.4), dn=-th-bite*.034*(h21(vec2(cell,beat+5.))-.4);
  float aa=.0035;
  float body=smoothstep(-aa,aa,up-y)*smoothstep(-aa,aa,y-dn)*step(.02,uOpen);
  // 対決：ぎざぎざの境で左右に分ける
  float zig=p.x-y*.55-.10*(abs(fract(y*3.1+.2)-.5)-.25)*4.*.5-.03*(vnoise(vec2(y*22.,uT*16.*(1.-uCalm)))-.5);
  float left=uVersus*smoothstep(.006,-.006,zig);
  vec3 M=mix(uMain,uMain2,left),D=mix(uDeep,uDeep2,left);
  // ── 地 ──
  vec3 col=mix(D*.16,D*.95,smoothstep(.05,1.,mix(side,1.,uVersus)));
  col+=D*.35*(y/max(th,.01)*.5+.5);
  // uBox は「目を置く所・絵の高さ・寄り」。2 枚目は、切りかえた絵か、対決の相手
  float two=max(left,uSwap);
  vec2 F=mix(uBox.xy,uBox2.xy,two);
  float r1=rays(p-F,84.,floor(uT*(uCalm>.5?0.:11.)));
  col=mix(col,mix(M,vec3(1.),.25),r1*(.16+.5*side));
  if(uFoe>.5){
    vec2 c=floor(p*24.),f=abs(fract(p*24.)-.5);
    float on=step(.80+.16*side,h21(c+floor(uT*5.)*(1.-uCalm)*1.7));
    col+=M*.30*on*step(max(f.x,f.y),.40);
  }else{
    vec2 q=fract(mat2(.707,-.707,.707,.707)*p*25.)-.5;
    float rad=.50*smoothstep(.75*th+.02,-th,y);
    col=mix(col,M,.34*smoothstep(rad,rad-.14,length(q)));
  }
  // 題をうしろに大きくうすく流す
  vec2 gu=(p-vec2(uTitle.x+uSide*(.55-uT*.16),uTitle.y*.3))/(uTitle.zw*vec2(2.3,2.3))+.5;
  if(uVersus<.5)col+=M*.085*word(gu).r;
  // ── 顔 ──
  float on=smoothstep(dn-aa,dn+aa,y)*smoothstep(up+uPop,up+uPop-uSoft,y)*step(.25,uOpen);
  // 部位破壊では、F が壊れた所。そこからひびが走り、かけらがずれる
  vec3 gz=uCrack>0.?glass(p-F,uCrack*.5):vec3(0.);
  // ひびが走ったあと、かけらごとに離れて落ちる
  float fall=uCrack>0.?clamp((uT-.42)/.6,0.,1.):0.;
  vec2 q=(p-F+gz.xy*(.07+.24*fall)*min(1.,uCrack*1.4)+vec2(0.,.16*fall*fall)*step(length(p-F),uCrack*.5))/vec2(1.6*uFlip,1.);
  vec2 E=mix(uEye,uEye2,two);
  vec2 fu=E+q/mix(uBox.z*uBox.w,uBox2.z*uBox2.w,two);
  vec4 fc; vec2 fd=mix(uFade.xy,uFade.zw,two);
  bool second=two>.5;
  if(second)fc=face(uFace2,fu,fd);else fc=face(uFace,fu,fd);
  float sh; vec2 su=fu+vec2(-.022*uSide*uFlip*(1.-2.*left),.03);
  if(second)sh=face(uFace2,su,fd).a;else sh=face(uFace,su,fd).a;
  col=mix(col,D*.10,sh*.62);
  if(uSplit>.001){
    vec2 s1=fu+vec2(uSplit,0.),s2=fu-vec2(uSplit,0.);
    vec4 a1=second?face(uFace2,s1,fd):face(uFace,s1,fd),a2=second?face(uFace2,s2,fd):face(uFace,s2,fd);
    fc.r=mix(fc.r,a1.r*a1.a,.8);fc.b=mix(fc.b,a2.b*a2.a,.8);fc.a=max(fc.a,.7*max(a1.a,a2.a));
  }
  // 壊した部位：相手の絵を固めて、割れ目を走らせる
  float cr=0.;
  if(uCrack>0.){
    float l=dot(fc.rgb,vec3(.3,.59,.11));
    fc.rgb=mix(fc.rgb,mix(vec3(.05,.05,.12),vec3(1.,.93,.72),smoothstep(.0,.75,l)),.10);
    cr=gz.z*smoothstep(.50,.28,length(p-F));
  }
  float fa=fc.a*on;
  // ── 線とふち ──
  float dT=y-up,dB=dn-y;
  float run=step(abs(k),uLine);
  float lineT=smoothstep(.013,.009,abs(dT))+.0,lineB=smoothstep(.013,.009,abs(dB));
  float thin=(smoothstep(.0045,.002,abs(dT-.034))+smoothstep(.0045,.002,abs(dB-.034)))*step(.28,fract(p.x*.9-uT*(1.-.7*uCalm)*1.6*uSide+step(0.,-y)*.5));
  float bits=0.;
  if(uFoe>.5){vec2 c=floor(p*30.);float away=max(dT,dB);bits=step(.90+.09*smoothstep(0.,.16,away),h21(c+beat*.37))*step(0.,away)*smoothstep(.17,.0,away)*step(.3,uOpen);}
  vec3 edge=mix(M,vec3(1.),.42);
  float a=body*.96;
  float halo=exp(-max(max(dT,dB),0.)*15.)*(1.-body)*.42*step(.02,uLine)*smoothstep(1.,.6,abs(k)/max(uLine,.01));
  vec3 out3=mix(D*.10,col,step(.5,body)); a=max(a,halo);
  // 上の線は顔のうしろ、下の線は顔の前
  float wire=run*max(lineT,thin); out3=mix(out3,edge,wire); a=max(a,wire);
  out3=mix(out3,edge,bits*.8); a=max(a,bits*.8);
  // 白い光は、帯の地とふちだけ。顔と題は隠さない
  float fl=uFlash*(body+.35*halo+.6*max(wire,bits)*(1.-body));
  out3=mix(out3,vec3(1.),fl); a=max(a,fl);
  if(uVersus>.5)out3+=mix(uMain,uMain2,.5)*smoothstep(.2,0.,abs(zig))*.5*body;
  out3=mix(out3,fc.rgb,fa); a=max(a,fa);
  // 対決の境の線は、両方の顔の前
  if(uVersus>.5){float z=smoothstep(.030,.0,abs(zig))*body;out3=mix(out3,vec3(1.),z);a=max(a,z);}
  out3=mix(out3,vec3(1.,.95,.75),cr*body);
  float wb=run*lineB; out3=mix(out3,edge,wb); a=max(a,wb);
  // ── 目の光 ──
  if(uGlint>.001){
    vec2 G=F+(uGlow-E)*vec2(1.6,1.)*mix(uBox.z*uBox.w,uBox2.z*uBox2.w,two);
    vec2 d=(p-G)*2.; float s=exp(-abs(d.y)*70.)*exp(-abs(d.x)*3.6)+exp(-abs(d.x)*70.)*exp(-abs(d.y)*8.)*.7+exp(-dot(d,d)*190.);
    float gl=s*uGlint; out3+=mix(M,vec3(1.),.6)*gl*1.5; a=max(a,min(1.,gl));
  }
  // ── 題 ──
  vec2 tu=(vec2(p.x,y)-uTitle.xy)/uTitle.zw+.5;
  vec3 t=word(tu);
  float drop=word(tu+vec2(-.011,.026/uRow)).r;
  if(uSplit>.001){vec2 v1=tu+vec2(uSplit*2.4,0.),v2=tu-vec2(uSplit*2.4,0.);
    drop=max(drop,max(word(v1).r,word(v2).r));}
  // 閉じるときは、題も帯の形で切る
  float gate=step(.02,uOpen)*mix(1.,smoothstep(dn-aa,dn+aa,y)*smoothstep(up+aa,up-aa,y),smoothstep(.99,.85,uOpen));
  t*=gate;drop*=gate;
  out3=mix(out3,D*.06,min(1.,t.g*1.05)); a=max(a,t.g);
  out3=mix(out3,M,drop*(1.-t.r)*(1.-t.b)); a=max(a,drop);
  float gy=clamp((tu.y-.30)/.42,0.,1.);
  vec3 fill=mix(mix(M,vec3(1.),.45),vec3(1.),smoothstep(.25,.62,gy));
  float sw=smoothstep(.09,.0,abs(tu.x-tu.y*.12-uSweep));
  fill=mix(fill,vec3(1.),sw)+M*sw*.5;
  out3=mix(out3,fill,t.r); a=max(a,t.r);
  out3=mix(out3,mix(vec3(1.),M,.10),t.b); a=max(a,t.b);
  a=clamp(a,0.,1.)*uAlpha;
  gl_FragColor=vec4(linearToOutputTexel(vec4(max(out3,0.),1.)).rgb*a,a);
}`

const TW = 1280, TH = 400
/** 題の絵。赤＝字の中、緑＝ふちどり、青＝小さい字と札。色はシェーダーで付ける */
function drawTitle(g: Pen2D, c: Cut, smallPx: number, side: 'left' | 'right' | 'center', rule: boolean, high: number) {
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalCompositeOperation = 'source-over'
  g.fillStyle = '#000'; g.fillRect(0, 0, TW, TH)
  // 前のめりに傾ける
  const lean = 0.16
  g.setTransform(1, 0, -lean, 1, lean * high * 0.5, 0)
  g.textBaseline = 'middle'; g.lineJoin = 'round'
  const pad = 56, right = side === 'right', x = side === 'center' ? TW / 2 : right ? TW - pad : pad
  g.textAlign = side
  const rows = c.big.split('\n'), notes = c.small ? c.small.split('\n') : []
  const top = c.tag ? 56 : 20, bottom = notes.length ? smallPx * (1 + 1.12 * (notes.length - 1)) + 26 : 20
  const room = high - top - bottom
  const put = (s: string, y: number, px: number, w: number, color: string) => {
    g.font = `900 ${px}px ${FONT}`
    g.lineWidth = w; g.strokeStyle = '#0f0'; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y)
  }
  let px = Math.min(236, (room / rows.length) * (rows.length > 1 ? 0.98 : 0.95))
  g.font = `900 ${px}px ${FONT}`
  const wide = Math.max(...rows.map((s) => g.measureText(s).width))
  px = Math.floor(Math.min(px, (px * (TW - pad * 2)) / wide))
  rows.forEach((s, i) => put(s, top + (room * (i + 0.5)) / rows.length + px * 0.03, px, Math.max(14, px * 0.17), '#f00'))
  if (notes.length) {
    let q = smallPx
    g.font = `900 ${q}px ${FONT}`
    q = Math.floor(Math.min(q, (q * (TW - pad * 2)) / Math.max(...notes.map((s) => g.measureText(s).width))))
    notes.forEach((s, i) => put(s, high - smallPx * (0.62 + 1.12 * (notes.length - 1 - i)) - 8, q, 13, '#00f'))
  }
  if (c.tag) {
    const q = Math.max(38, smallPx * 0.86)
    g.font = `900 ${q}px ${FONT}`
    const w = g.measureText(c.tag).width + 44, h = q * 1.26, mid = side === 'center', left = mid ? x - w / 2 : right ? x - w : x
    g.fillStyle = '#00f'; g.fillRect(left, 12, w, h)
    g.fillStyle = '#0f0'; g.fillText(c.tag, mid ? x : right ? x - 22 : x + 22, 12 + h * 0.54)
    // 札から横へ伸びる線。縦長の画面では顔にかかるので引かない
    if (rule) { g.fillStyle = '#00f'; g.fillRect(right ? pad + 260 : left + w + 14, 12 + h * 0.46, right ? left - pad - 274 : TW - left - w - 330, 5) }
  }
}

const state = { cut: null as Cut | null, start: 0, long: 1 }
const out3 = (x: number) => 1 - (1 - MathUtils.clamp(x, 0, 1)) ** 3
/** 勢いを残して止まる（着地） */
const slam = (x: number) => x * x * (2 - x)
const bump = (t: number, k: number) => (t < 0 ? 0 : Math.exp(-t * k))
const spring = (x: number) => { const t = MathUtils.clamp(x, 0, 1) - 1; return 1 + 2.6 * t * t * t + 1.6 * t * t }

export function CutIn() {
  const { baseUrl } = useXRift()
  const gl = useThree((s) => s.gl)
  const root = useRef<Group>(null), plate = useRef<Mesh>(null)
  const title = useMemo(() => {
    const cv = makeCanvas(TW, TH)
    // 色ではなく、3 つの型紙として読む
    cv.tex.colorSpace = NoColorSpace
    return cv
  }, [])
  const blank = useMemo(() => { const t = new Texture(); t.name = 'cut-blank'; return t }, [])
  const mat = useMemo(() => new ShaderMaterial({
    name: 'cut-in', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
    uniforms: {
      ...Object.fromEntries('uA uT uOpen uLine uFlash uSide uFoe uCalm uTilt uPop uSplit uTear uCrack uSweep uGlint uSoft uWedge uVersus uAlpha uThick uSwap uFlip uRow'.split(' ').map((n) => [n, { value: 0 }])),
      uMain: { value: new Color() }, uDeep: { value: new Color() }, uMain2: { value: new Color() }, uDeep2: { value: new Color() },
      uFace: { value: blank }, uFace2: { value: blank }, uText: { value: title.tex },
      uBox: { value: new Vector4() }, uBox2: { value: new Vector4() }, uTitle: { value: new Vector4() }, uFade: { value: new Vector4() },
      uEye: { value: new Vector2() }, uEye2: { value: new Vector2() }, uGlow: { value: new Vector2() },
    },
  }), [blank, title])
  const bank = useMemo(() => new Map<ArtId, { tex: Texture; ok: boolean }>(), [])
  useEffect(() => () => { mat.dispose(); title.tex.dispose(); blank.dispose(); for (const v of bank.values()) v.tex.dispose(); bank.clear() }, [mat, title, blank, bank])
  const s = useMemo(() => ({ turn: new Quaternion(), drawn: '', bare: false }), [])

  const load = (ids: ArtId[], renderer: WebGLRenderer) => {
    for (const [id, v] of bank) if (!ids.includes(id)) { v.tex.dispose(); bank.delete(id) }
    for (const id of ids) {
      if (bank.has(id)) continue
      const box = { tex: blank, ok: false }
      bank.set(id, box)
      new ImageLoader().load(`${baseUrl}cut-${id}.webp`, (img) => {
        if (bank.get(id) !== box) return
        // スマホは半分の大きさで持つ（10 枚で 60MB → 14MB）
        const half = TOUCH ? makeCanvas(img.width >> 1, img.height >> 1) : null
        half?.g.drawImage(img, 0, 0, img.width >> 1, img.height >> 1)
        const tex: Texture = half ? half.tex : new Texture(img)
        tex.colorSpace = SRGBColorSpace
        tex.needsUpdate = true
        box.tex = tex; box.ok = true
        // 出す瞬間に止まらないよう、先に GPU へ送っておく
        renderer.initTexture(tex)
        cutProbe.loaded = [...bank].filter(([, v]) => v.ok).map(([k]) => k)
      }, undefined, () => {})
    }
  }

  useFrame(({ camera, size }) => {
    const g = root.current!, now = clock(), u = mat.uniforms
    if (want) { load(want, gl); want = null }
    // ── 順番：強い物が割り込む。弱い物は少しだけ待って、間に合わなければ出さない ──
    const rank = (c: Cut) => c.rank ?? RANK[c.kind]
    for (let i = 0; i < line.length; i++) {
      const w = line[i]
      if (now < w.at) continue
      const left = state.cut ? state.start + state.long * 1000 - now : 0
      if (now > w.until && state.cut) { line.splice(i--, 1); continue }
      if (state.cut && left > 0 && rank(w.cut) <= rank(state.cut)) continue
      line.splice(i, 1)
      state.cut = w.cut; state.start = now; state.long = cutProbe.hold ?? (w.cut.short ? 0.9 : LONG[w.cut.kind])
      s.drawn = ''
      // 絵の読みこみが間に合わなかったときは、題だけをまん中に出す
      s.bare = !bank.get(w.cut.art)?.ok
      w.cut.hear?.()
      cutProbe.n++; cutProbe.log.push(`${w.cut.kind}:${w.cut.big.replace('\n', '')}`)
      break
    }
    const c = state.cut
    const age = c ? cutProbe.freeze ?? (now - state.start) / 1000 : 0
    g.visible = !!c && age < state.long
    cutProbe.on = g.visible ? c!.big : ''; cutProbe.kind = g.visible ? c!.kind : ''; cutProbe.age = age; cutProbe.long = state.long
    if (!c || !g.visible) { if (c && age >= state.long) state.cut = null; return }

    // ── 置き場所 ──
    const xr = gl.xr.isPresenting, cam = xr ? gl.xr.getCamera() : camera, e = camera.projectionMatrix.elements
    cam.getWorldPosition(g.position); cam.getWorldQuaternion(g.quaternion)
    if (xr) g.quaternion.copy(headFollow(g.quaternion, now, gl.info.render.frame))
    const D = state.long, foe = c.kind === 'boss' || c.kind === 'foe' || (c.kind === 'reveal' && age >= REVEAL_AT), versus = c.kind === 'versus'
    const mesh = plate.current!
    let A: number, small = 48
    // 板の高さ（画面の半分を 1 とする）。帯はその中の uThick×2、上の余白へ顔がはみ出す
    const tall = { boss: 1.42, foe: 0.86, ally: 0.78, break: 0.86, versus: 0.92, reveal: 1.14, clear: 0.92 }[c.kind]
    const L = TOUCH && !xr ? screenOf(size) : null
    if (xr) {
      const w = 2.2, h = c.kind === 'boss' ? 0.98 : 0.78
      mesh.scale.set(w, h, 1); mesh.position.set(0, c.kind === 'versus' || c.kind === 'reveal' ? 0.02 : c.kind === 'clear' ? -0.62 : 0.14, -2.4); A = w / h
    } else {
      const depth = 0.93, unit = depth / Math.abs(e[5]), aspect = Math.abs(e[5] / e[0])
      if (L) {
        const px = 2 / L.H, h = c.kind === 'boss' ? Math.min(L.wide ? L.H * 0.62 : L.W * 0.62, 280) * 1.35 : L.wide ? Math.min(L.H * 0.62, 280) : Math.min(L.W * 0.74, 290)
        const y0 = L.wide ? L.guide.y + L.guide.h * 0.6 : L.guide.y + L.guide.h
        const yc = c.kind === 'reveal' || c.kind === 'boss' ? Math.max(y0 + h / 2, L.H * (L.wide ? 0.5 : 0.4)) : y0 + h / 2
        mesh.scale.set(2 * aspect * unit, h * px * unit, 1); mesh.position.set(0, (1 - yc * px) * unit, -depth); A = L.W / h
      } else {
        const y = cutProbe.y ?? { boss: 0.24, foe: 0.33, ally: 0.36, break: 0.34, versus: 0.32, reveal: 0.1, clear: -0.5 }[c.kind]
        mesh.scale.set(2 * aspect * unit, tall * unit, 1); mesh.position.set(0, y * unit, -depth); A = (2 * aspect) / tall
      }
    }

    // 縦長の画面では、顔を上、題を下の 2 段にする
    const narrow = A < 2.1
    // ── 動き ──
    const boss = c.kind === 'boss', land = (from: number) => (xr ? out3(span(age, from, from + 0.31)) : slam(span(age, from, LAND)))
    const leave = span(age, D - 0.17, D), slide = land(0.05)
    const half = c.kind === 'reveal' ? REVEAL_AT : !c.then || s.bare ? 1e9 : boss ? D * 0.44 : 0.3
    const swapped = age >= half, since = age - half, hit = age - (half < D ? half : LAND)
    const punch = Math.max(bump(hit, 11), boss ? 0.6 * bump(age - LAND, 11) : 0)
    const a1 = bank.get(c.art), a2 = bank.get((c.against ?? c.then ?? c.art) as ArtId)
    const p1: Art = ART[c.art], p2: Art = ART[(c.against ?? c.then ?? c.art) as ArtId]
    const right = c.kind === 'ally' || c.kind === 'clear' ? -1 : 1 // 顔のある側
    const thick = boss ? 0.25 : 0.31, pop = boss ? 0.24 : narrow ? 0.18 : 0.16
    u.uA.value = A; u.uT.value = age; u.uCalm.value = xr ? 1 : 0
    u.uLine.value = xr ? 1 : out3(span(age, 0, 0.1)) * 1.02 * (1 - 0.0 * leave)
    u.uOpen.value = xr ? ease(span(age, 0, 0.18)) * (1 - ease(leave)) : spring(span(age, 0.06, 0.25)) * (1 - leave * leave)
    u.uAlpha.value = xr ? ease(span(age, 0, 0.16)) * (1 - ease(leave)) : 1 - span(age, D - 0.05, D)
    u.uFlash.value = xr ? 0 : 0.55 * bump(hit, 13)
    u.uSide.value = right; u.uFoe.value = foe ? 1 : 0; u.uVersus.value = versus ? 1 : 0
    u.uTilt.value = versus ? 0.03 : (foe || c.kind === 'break' ? -0.055 : 0.055)
    u.uThick.value = thick; u.uPop.value = pop; u.uWedge.value = 0.08; u.uSoft.value = (boss && !swapped) || right < 0 || c.kind === 'break' ? 0.03 : 0.14
    const calm = c.kind === 'reveal' && !swapped
    // 色ずれは敵だけ。味方の帯はずらさない
    u.uSplit.value = xr ? 0 : (foe ? 0.022 * punch + 0.03 * leave : versus ? 0.009 * punch : 0) + (calm ? 0.02 * span(age, REVEAL_AT - 0.22, REVEAL_AT) : 0)
    u.uTear.value = xr ? 0 : calm ? 0.55 * span(age, REVEAL_AT - 0.25, REVEAL_AT) : c.kind === 'reveal' ? 0.8 * bump(since, 13) : foe ? 0.25 * leave : 0
    u.uCrack.value = c.kind === 'break' ? 0.02 + 1.1 * out3(span(age, LAND - 0.02, LAND + 0.26)) : 0
    u.uSweep.value = -0.3 + 1.7 * span(age, 0.34, 0.34 + 0.5)
    // 目の星：着地か、絵がかわったあとに 1 回
    u.uGlint.value = c.kind === 'break' || versus || c.kind === 'clear' || calm || s.bare ? 0 : (xr ? 0.55 : 1) * Math.max(0, 1 - Math.abs(hit - 0.22) / 0.2) ** 1.6
    // 色：正体の帯は、変わるまで受付の色
    ;(u.uMain.value as Color).set(calm ? '#5ff0d4' : c.main); (u.uDeep.value as Color).set(calm ? '#0b6a78' : c.deep)
    ;(u.uMain2.value as Color).set('#ffd84a'); (u.uDeep2.value as Color).set('#1d5fb8')
    // 顔：外からすべり込み、ゆっくり寄る
    const far = (1 - slide) * (xr ? 0.25 : 1.3), drift = (age - 0.3) * 0.035
    const zoom = (1.12 - 0.12 * slide + 0.03 * Math.max(0, age - 0.3)) * (1 + 0.1 * punch * (xr ? 0 : 1))
    // VR の板は横が短いので、顔も題も少し小さく
    const tight = xr && !boss, at = c.at, flip = c.flip ? -1 : 1
    u.uFlip.value = flip
    const put = (art: Art, box: Vector4, side: number, first: boolean) => {
      const [k0, y0, x0]: Put = at ? [at[2] ?? 1.35, 0.06, 0.8] : first && boss && art.far ? art.far : art.near, ex = at ? at[0] : art.eye[0]
      // 襲来は帯が細いので、寄りの絵も小さくする。せまい画面では少し引く
      const near = !(first && boss && art.far), k = k0 * (boss && near ? 0.8 : 1) * (narrow ? (versus ? 0.66 : boss ? (near ? 0.72 : 0.9) : 0.82) : tight ? 0.8 : 1) * (versus && side > 0 ? 0.86 : 1)
      // 体が切れている側は、いつも画面の端より外に置く
      const x = Math.min(narrow ? A * (versus ? 0.25 : side > 0 ? 0.46 : 0.4) : x0 * (boss && near ? 0.64 : versus ? (side > 0 ? 0.68 : 0.8) : 1), (side < 0 ? 1 : flip < 0 ? ex : 1 - ex) * 1.6 * k * 0.98)
      box.set(side * (A / 2 - x) + side * far - side * drift, y0 * (boss ? 0.82 : 1) + (narrow ? (side > 0 ? 0.1 : versus ? 0.12 : 0.21) + (art.lift ?? 0.05) : 0), k, zoom)
    }
    put(p1, u.uBox.value as Vector4, right, true)
    put(p2, u.uBox2.value as Vector4, versus ? -1 : right, false)
    u.uSwap.value = swapped && !versus ? 1 : 0
    ;(u.uEye.value as Vector2).set(at ? at[0] : p1.eye[0], at ? at[1] : p1.eye[1]); (u.uEye2.value as Vector2).set(p2.eye[0], p2.eye[1])
    const lit = swapped ? p2 : p1, spark = lit.glint ?? lit.eye
    ;(u.uGlow.value as Vector2).set(spark[0], spark[1])
    ;(u.uFade.value as Vector4).set(p1.fade[0], p1.fade[1], p2.fade[0], p2.fade[1])
    u.uFace.value = a1?.ok && !s.bare ? a1.tex : blank; u.uFace2.value = a2?.ok && !s.bare ? a2.tex : blank
    // 題：顔の反対側からすべり込む。高さは帯に収める
    // 長い題は、低くて横に広い絵にして、字を大きく保つ
    const long = !narrow && !versus && !boss && c.kind !== 'reveal' && c.kind !== 'clear' && c.big.length >= 6, high = long ? 300 : TH
    const share = narrow ? (versus ? 0.86 : 0.92) : versus ? (tight ? 0.4 : 0.45) : tight ? 0.46 : c.kind === 'reveal' ? 0.48 : long ? (right < 0 ? 0.63 : 0.58) : 0.52
    const inner = thick * 2 * 0.92, most = (inner - 0.02) / 0.82
    const tw = Math.min(A * share, (most * TW) / high), thh = (tw * high) / TW
    u.uRow.value = high / TH
    const tx = s.bare ? 0 : versus ? (narrow ? 0 : -A * 0.035) : -right * (A / 2 - tw / 2 - (narrow ? 0.02 : 0.05 * A))
    const come = c.kind === 'reveal' ? out3(span(since, 0.02, 0.3)) : land(0.08), pump = versus ? 1 + 0.5 * (1 - come) : 1
    if (calm) (u.uTitle.value as Vector4).set(99, 99, 1, 1)
    else (u.uTitle.value as Vector4).set(tx - (versus ? 0 : right * (1 - come) * (xr ? 0.2 : 1.5)) + right * drift * 0.7, narrow ? -(thick - thh / 2 - 0.012) : 0.012, tw * pump, thh * pump)
    // 効果の一行は、スマホでも 12px を切らない
    if (L) small = Math.min(92, Math.max(48, (12.5 * TW * A) / (tw * L.W)))
    // 着地のゆれ
    if (!xr && punch > 0.01) { const q = 0.02 * punch; mesh.position.x += q * Math.sin(age * 170) * 0.5; mesh.position.y += q * Math.cos(age * 143) }
    const key = [c.big, c.small, c.tag, Math.round(small), right, narrow, high, s.bare].join('|')
    if (s.drawn !== key) { s.drawn = key; drawTitle(title.g, c, small, versus || s.bare ? 'center' : right < 0 ? 'right' : 'left', !narrow && !s.bare, high); title.tex.needsUpdate = true }
  })

  return (
    <group ref={root} name="raid-cutin" visible={false}>
      <mesh ref={plate} material={mat} renderOrder={9970} frustumCulled={false} raycast={() => {}}><planeGeometry /></mesh>
    </group>
  )
}
