/**
 * 巨獣の骨組み：姿勢（数の並び）-> 部品ごとの行列（体の空間）。
 * 体の空間＝足もとが原点、+Z が前、+X が巨獣の左、地面は y = 0、単位は模型の m（高さ 3 m。使うときに 4 倍）。
 *
 * アニメーションのクリップは使わない。腰の位置と背骨・首・頭の角度、手首と足首の行き先（2 本骨の IK）、
 * 尾の関節ごとの角度で全身が決まる。部品の休みの置き方（関節どうしの差）はモデルの extras（build.py）から読む。
 */
import * as THREE from 'three'

export interface RigPart{name:string;parent:string|null;t:number[]}
export interface RigDims{
 scale:number;ankle:number;thigh:number;shin:number;upperArm:number;forearm:number;hand:number
 hip:number[];shoulder:number[];pelvis:number[];waist:number[];chest:number[];neck:number[];head:number[];jaw:number[]
 tail:number[][];tailR:number[]
}
export interface RigData{parts:RigPart[];dims:RigDims}

export const TAIL_N=8
const T=(k:string)=>Array.from({length:TAIL_N},(_,i)=>`${k}${i}`) as `${string}${number}`[]
/** 角度はラジアン。pitch は「上が前へ倒れる（鼻が下がる）」向きが正、yaw は左へ向く向きが正、roll は左（+X）側が上がる向きが正（three の Euler のまま）。尾の pitch は「先が上がる」が正 */
export const CH=[
 // 腰（股関節の高さの中心）の位置と向き
 'px','py','pz','pyaw','ppitch','proll',
 // 腹（腰の上）・胸（腹の上）・首（胸の上）・頭（首の上）、あご
 'apitch','ayaw','aroll','cpitch','cyaw','croll','npitch','nyaw','nroll','hpitch','hyaw','hroll','jaw',
 // 手首の行き先とひじの向き（体の空間）、前腕のねじり、手首の曲げ（手のひら側へ）
 'hlx','hly','hlz','hrx','hry','hrz','elx','ely','elz','erx','ery','erz','twl','twr','wfl','wfr',
 // 足首の行き先・ひざの向き・足の傾き（体の空間での足の向き）
 'flx','fly','flz','frx','fry','frz','klx','kly','klz','krx','kry','krz','fpl','fpr','fyl','fyr','fol','for',
 // 尾：関節ごとの上下と左右
 ...T('tp'),...T('ty'),
 // 光：溜めの光の先頭（0 = 尾の先 … 1 = 頭、1.2 で全身）、全身の熱（0..1）、口の中の光、目
 'glow','heat','mouth','eye',
] as const
export type Ch=typeof CH[number]
export type Pose=Record<Ch,number>

export const newPose=():Pose=>{const p={} as Pose;for(const k of CH)p[k]=0;return p}
export function copyPose(out:Pose,a:Pose){for(const k of CH)out[k]=a[k];return out}
export function mixPose(out:Pose,a:Pose,b:Pose,w:number){for(const k of CH)out[k]=a[k]+(b[k]-a[k])*w;return out}
export const tp=(p:Pose,i:number)=>p[`tp${i}` as Ch]
export const ty=(p:Pose,i:number)=>p[`ty${i}` as Ch]
export const setTail=(p:Pose,i:number,pitch:number,yaw:number)=>{p[`tp${i}` as Ch]=pitch;p[`ty${i}` as Ch]=yaw}

interface Part{name:string;parent:Part|null;t:THREE.Vector3;m:THREE.Matrix4}

const v0=new THREE.Vector3(),v1=new THREE.Vector3(),v3=new THREE.Vector3()
const X=new THREE.Vector3(),Y=new THREE.Vector3(),Z=new THREE.Vector3(),S=new THREE.Vector3(),E=new THREE.Vector3(),W=new THREE.Vector3(),DIR=new THREE.Vector3(),POLE=new THREE.Vector3()
const q0=new THREE.Quaternion(),eu=new THREE.Euler(),ONE=new THREE.Vector3(1,1,1),m0=new THREE.Matrix4(),m1=new THREE.Matrix4()

export class Rig{
 readonly parts=new Map<string,Part>()
 readonly dims:RigDims
 /** 休みの姿での関節の位置（体の空間） */
 readonly rest=new Map<string,THREE.Vector3>()
 /** 肩（胸の枠での位置）・股関節（腰の枠での位置）。左。右は x を反転 */
 readonly shoulder=new THREE.Vector3()
 readonly hip=new THREE.Vector3()
 readonly upperArm:number;readonly forearm:number;readonly thigh:number;readonly shin:number
 /** 尾の節の長さと、各関節の太さ */
 readonly tailLen:number[]=[];readonly tailR:number[]
 /** 足首の休みの高さ（足の裏から） */
 readonly ankle:number

 constructor(data:RigData){
  this.dims=data.dims
  for(const d of data.parts)this.parts.set(d.name,{name:d.name,parent:null,t:new THREE.Vector3().fromArray(d.t),m:new THREE.Matrix4()})
  for(const d of data.parts){const p=this.parts.get(d.name)!;p.parent=d.parent?this.part(d.parent):null}
  for(const p of this.parts.values()){
   const w=new THREE.Vector3()
   for(let n:Part|null=p;n;n=n.parent)w.add(n.t)
   this.rest.set(p.name,w)
  }
  this.shoulder.copy(this.rest.get('upperArmL')!).sub(this.rest.get('chest')!)
  this.hip.copy(this.rest.get('thighL')!).sub(this.rest.get('pelvis')!)
  const d=data.dims
  this.upperArm=d.upperArm;this.forearm=d.forearm;this.thigh=d.thigh;this.shin=d.shin;this.ankle=d.ankle
  for(let i=0;i<TAIL_N;i++){const a=d.tail[i],b=d.tail[i+1];this.tailLen.push(Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]))}
  this.tailR=d.tailR
 }

 part(name:string):Part{const p=this.parts.get(name);if(!p)throw new Error('kaiju: the model has no part '+name);return p}
 matrix(name:string){return this.part(name).m}

 private child(name:string,parent:THREE.Matrix4,rx=0,ry=0,rz=0){
  const p=this.part(name)
  m0.makeTranslation(p.t.x,p.t.y,p.t.z)
  if(rx||ry||rz)m0.multiply(m1.makeRotationFromEuler(eu.set(rx,ry,rz,'YXZ')))
  p.m.multiplyMatrices(parent,m0)
  return p.m
 }

 /** 腰・腹・胸だけ（動きが手の位置を胸に対して決めるときに使う） */
 spine(pose:Pose){
  const pelvis=this.part('pelvis')
  // 腰の部品の原点は休みの腰の位置。pose の px..pz は「その点がどこへ行くか」
  pelvis.m.compose(v0.set(pose.px,pose.py,pose.pz),q0.setFromEuler(eu.set(pose.ppitch,pose.pyaw,pose.proll,'YXZ')),ONE)
  const abdomen=this.child('abdomen',pelvis.m,pose.apitch,pose.ayaw,pose.aroll)
  return this.child('chest',abdomen,pose.cpitch,pose.cyaw,pose.croll)
 }
 /** 胸の枠での点を体の空間へ */
 chestPoint(pose:Pose,x:number,y:number,z:number,out:THREE.Vector3){return out.set(x,y,z).applyMatrix4(this.spine(pose))}

 /**
  * 全身を解く。ground が true なら、尾が地面（y = 0）にもぐらないよう、各関節で先を持ち上げる
  * （地面をはう尾は、腰が動くと自然に引きずられて見える）。
  */
 solve(pose:Pose,ground=true){
  const chest=this.spine(pose),pelvis=this.part('pelvis').m
  const neck=this.child('neck',chest,pose.npitch,pose.nyaw,pose.nroll)
  const head=this.child('head',neck,pose.hpitch,pose.hyaw,pose.hroll)
  this.child('jaw',head,-pose.jaw)
  this.arm('L',1,chest,pose)
  this.arm('R',-1,chest,pose)
  this.leg('L',1,pelvis,pose)
  this.leg('R',-1,pelvis,pose)
  this.tail(pelvis,pose,ground)
 }

 private tail(pelvis:THREE.Matrix4,pose:Pose,ground:boolean){
  let parent=pelvis
  const d=this.dims.tail
  for(let i=0;i<TAIL_N;i++){
   const name=`tail${i+1}`
   let pitch=tp(pose,i)
   const yaw=ty(pose,i)
   this.child(name,parent,pitch,yaw,0)
   if(ground){
    // この節の先（次の関節）が地面より下なら、先を持ち上げる角度を足す
    const m=this.part(name).m
    v1.set(d[i+1][0]-d[i][0],d[i+1][1]-d[i][1],d[i+1][2]-d[i][2])
    const tip=v3.copy(v1).applyMatrix4(m)
    const floor=this.tailR[i+1]*0.92
    if(tip.y<floor){
     const len=this.tailLen[i]
     const base=v0.setFromMatrixPosition(m)
     // 先の高さを floor に上げるのに要る角度（近似）
     const want=Math.asin(Math.max(-1,Math.min(1,(floor-base.y)/len)))
     const now=Math.asin(Math.max(-1,Math.min(1,(tip.y-base.y)/len)))
     pitch+=Math.max(0,want-now)
     this.child(name,parent,pitch,yaw,0)
    }
   }
   parent=this.part(name).m
  }
 }

 private arm(sd:'L'|'R',s:number,chest:THREE.Matrix4,pose:Pose){
  const l=sd==='L',l1=this.upperArm,l2=this.forearm
  S.set(this.shoulder.x*s,this.shoulder.y,this.shoulder.z).applyMatrix4(chest)
  W.set(l?pose.hlx:pose.hrx,l?pose.hly:pose.hry,l?pose.hlz:pose.hrz)
  POLE.set(l?pose.elx:pose.erx,l?pose.ely:pose.ery,l?pose.elz:pose.erz)
  bend(S,W,POLE,l1,l2,v3.set(0,0,-1))
  X.crossVectors(DIR,POLE)
  const upper=this.part('upperArm'+sd),fore=this.part('forearm'+sd)
  Y.subVectors(S,E).divideScalar(l1);Z.crossVectors(X,Y)
  upper.m.makeBasis(X,Y,Z).setPosition(S)
  Y.subVectors(E,W).divideScalar(l2);Z.crossVectors(X,Y)
  fore.m.makeBasis(X,Y,Z).setPosition(E)
  const tw=l?pose.twl:pose.twr
  if(tw)fore.m.multiply(m1.makeRotationY(tw*s))
  const hand=this.part('hand'+sd)
  m0.makeTranslation(hand.t.x,hand.t.y,hand.t.z).multiply(m1.makeRotationX(l?pose.wfl:pose.wfr))
  // 前腕の部品の原点はひじ、手の t はひじ -> 手首
  hand.m.multiplyMatrices(fore.m,m0)
 }

 private leg(sd:'L'|'R',s:number,pelvis:THREE.Matrix4,pose:Pose){
  const l=sd==='L',l1=this.thigh,l2=this.shin
  S.set(this.hip.x*s,this.hip.y,this.hip.z).applyMatrix4(pelvis)
  W.set(l?pose.flx:pose.frx,l?pose.fly:pose.fry,l?pose.flz:pose.frz)
  POLE.set(l?pose.klx:pose.krx,l?pose.kly:pose.kry,l?pose.klz:pose.krz)
  bend(S,W,POLE,l1,l2,v3.set(0,0,1))
  X.crossVectors(POLE,DIR)
  const thigh=this.part('thigh'+sd),shin=this.part('shin'+sd),foot=this.part('foot'+sd)
  Y.subVectors(S,E).divideScalar(l1);Z.crossVectors(X,Y)
  thigh.m.makeBasis(X,Y,Z).setPosition(S)
  Y.subVectors(E,W).divideScalar(l2);Z.crossVectors(X,Y)
  shin.m.makeBasis(X,Y,Z).setPosition(E)
  foot.m.compose(W,q0.setFromEuler(eu.set(l?pose.fpl:pose.fpr,l?pose.fyl:pose.fyr,l?pose.fol:pose.for,'YXZ')),ONE)
 }
}

/**
 * 2 本の骨（S から W へ。届かなければ W を引き寄せる）。中の関節を E に、S->W の単位ベクトルを DIR に、
 * 関節の出る向き（DIR に直交）を POLE に残す。
 */
function bend(s:THREE.Vector3,w:THREE.Vector3,pole:THREE.Vector3,l1:number,l2:number,fallback:THREE.Vector3){
 DIR.subVectors(w,s)
 let d=DIR.length()
 const max=l1+l2-0.002,min=Math.abs(l1-l2)+0.002
 if(d<1e-6){DIR.set(0,-1,0);d=min}else DIR.divideScalar(d)
 if(d>max||d<min){d=Math.min(max,Math.max(min,d));w.copy(s).addScaledVector(DIR,d)}
 pole.addScaledVector(DIR,-pole.dot(DIR))
 if(pole.lengthSq()<1e-8){pole.copy(fallback).addScaledVector(DIR,-fallback.dot(DIR));if(pole.lengthSq()<1e-8)pole.set(1,0,0).addScaledVector(DIR,-DIR.x)}
 pole.normalize()
 const a=(l1*l1-l2*l2+d*d)/(2*d),h=Math.sqrt(Math.max(0,l1*l1-a*a))
 E.copy(s).addScaledVector(DIR,a).addScaledVector(pole,h)
}

/** 休みの姿（まっすぐ立つ）。これを土台に動きを重ねる */
export function restPose(rig:Rig,out:Pose){
 for(const k of CH)out[k]=0
 const pv=rig.rest.get('pelvis')!
 out.px=pv.x;out.py=pv.y;out.pz=pv.z
 const sh=rig.rest.get('upperArmL')!,a=rig.ankle
 out.hlx=sh.x;out.hly=sh.y-rig.upperArm-rig.forearm;out.hlz=sh.z
 out.hrx=-sh.x;out.hry=out.hly;out.hrz=sh.z
 out.elz=out.erz=-1
 const hp=rig.rest.get('thighL')!
 out.flx=hp.x;out.fly=a;out.flz=hp.z
 out.frx=-hp.x;out.fry=a;out.frz=hp.z
 out.klz=out.krz=1
 out.eye=1
 return out
}
