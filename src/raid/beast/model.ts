/** items/kaiju の意匠 B 用。配信用の圧縮はそのまま、旧型の模型とボロノイ計算を省く。 */
import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import type {RigData} from './rig'

/**
 * 意匠 B の体（public/kaiju_b.glb、making/scripts/armor.py が作る）：芯・岩の板・結晶と爪の 3 つの皮と、遠く用の軽い 3 つ。
 * どれも 1 つの骨組み（26 部品）で曲げる。頂点は模型の姿勢（bind）のまま。
 */
export interface KaijuSkin{
 /** 皮の名前 -> 形（JOINTS_0/WEIGHTS_0 つき）。名前は core, armor, trim と、遠く用の *_lod */
 geometries:Map<string,THREE.BufferGeometry>
 /** 形の骨の番号 -> 部品の名前 */
 joints:string[]
 /** 模型の姿勢での関節（体の空間）。骨の逆行列はここから作る */
 bind:{wristL:number[];elbowL:number[];ankleL:number[];kneeL:number[];toeL?:number[]}
}
export interface KaijuSource{rig:RigData;skin:KaijuSkin}


const loader=new GLTFLoader()

/**
 * scripts/prepare-beast.mjs でメッシュを事前展開してから gzip で包んだ .glb.gz。
 * 置き場は GLB を圧縮せずに配るので、包みはここで開ける。先頭 2 バイトで見分けるので、ふつうの GLB もそのまま読める。
 */
async function fetchModel(url:string):Promise<ArrayBuffer>{
 const buf=await new THREE.FileLoader().setResponseType('arraybuffer').loadAsync(url) as ArrayBuffer
 const b=new Uint8Array(buf,0,2)
 if(b[0]!==0x1f||b[1]!==0x8b)return buf
 return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export function loadKaiju(url:string):Promise<KaijuSource>{
 return fetchModel(url).then(data=>loader.parseAsync(data,url.slice(0,url.lastIndexOf('/')+1))).then(gltf=>{
   let rig:(RigData&{bind?:KaijuSkin['bind']})|null=null
   const skinned=new Map<string,THREE.BufferGeometry>()
   let joints:string[]|null=null
   gltf.scene.traverse(o=>{
    const r=(o.userData as {rig?:RigData}).rig
    if(r)rig=r
    const sk=o as THREE.SkinnedMesh
    if(sk.isSkinnedMesh){
     // GLTFLoader は 1 つの皮が複数の材質だと Group の下に分けるので、名前は親の名前も見る
     const name=sk.name||sk.parent?.name||''
     skinned.set(name.replace(/_\d+$/,''),sk.geometry)
     joints??=sk.skeleton.bones.map(b=>b.name)
     return
    }
   })
   if(!rig)throw new Error('kaiju: the model file has no rig')
   const r=rig as RigData&{bind?:KaijuSkin['bind']}
   const eye=(r as {eye?:EyeData}).eye
   if(eye)setEyeFrame(eye)
   if(!skinned.has('core') || !skinned.has('armor') || !skinned.has('trim') || !joints || !r.bind) {
    throw new Error('kaiju: missing skin or joints')
   }
   return {rig:r,skin:{geometries:skinned,joints,bind:r.bind}}
  })
}

/** 光の強さ（毎フレーム actor が書く） */
export interface KaijuLights{
 /** 溜めの光の先頭（0 尾の先 … 1 頭、1.2 で全身） */
 glow:{value:number}
 /** 全身の熱（0..1）。割れ目と結晶の明るさの底上げとゆらぎ */
 heat:{value:number}
 mouth:{value:number}
 eye:{value:number}
 time:{value:number}
}

/** 光の色（意匠の色で固定：溶岩の橙） */
export const LAVA={ember:new THREE.Color(1.0,0.048,0.004),hot:new THREE.Color(1.0,0.27,0.015),white:new THREE.Color(1.0,0.8,0.5)}

/**
 * 目の座標系（右目。左目は x を反転）。GLB の rig.eye から loadKaiju が入れる。
 * 眼球の表面に虹彩・縦長の瞳・上まぶたの影をこの座標で描く（形は眼球の玉とまぶたの岩）
 */
export const EYE_FRAME={c:{value:new THREE.Vector3(0.165,2.515,0.675)},f:{value:new THREE.Vector3(0.45,0.08,0.89).normalize()},u:{value:new THREE.Vector3(0,1,0)},lid:{value:new THREE.Vector4(0.84,0.12,0.3,0.27)}}
export interface EyeData{c:number[];f:number[];u:number[];r:number;lid:number[]}
export function setEyeFrame(e:EyeData){EYE_FRAME.c.value.fromArray(e.c);EYE_FRAME.f.value.fromArray(e.f).normalize();EYE_FRAME.u.value.fromArray(e.u).normalize();EYE_FRAME.lid.value.fromArray(e.lid)}

export function makeKaijuMaterial(shared?:KaijuLights):{material:THREE.MeshStandardMaterial;lights:KaijuLights}{
 const lights:KaijuLights=shared??{glow:{value:0},heat:{value:0},mouth:{value:0},eye:{value:1},time:{value:0}}
 const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:0})
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,{uGlow:lights.glow,uHeat:lights.heat,uMouth:lights.mouth,uEye:lights.eye,uTime:lights.time,uEyeC:EYE_FRAME.c,uEyeF:EYE_FRAME.f,uEyeU:EYE_FRAME.u,uLid:EYE_FRAME.lid,
   uEmber:{value:LAVA.ember},uHot:{value:LAVA.hot},uWhite:{value:LAVA.white}})
  shader.vertexShader=shader.vertexShader
   .replace('#include <common>','#include <common>\nattribute vec4 _mat;\nvarying vec4 vMat;\nvarying vec3 vObj;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\nvMat=_mat;vObj=position;')
  shader.fragmentShader=shader.fragmentShader
   .replace('#include <common>',`#include <common>
varying vec4 vMat;
varying vec3 vObj;
uniform float uGlow,uHeat,uMouth,uEye,uTime;
uniform vec3 uEmber,uHot,uWhite,uEyeC,uEyeF,uEyeU;
uniform vec4 uLid;
`)
   .replace('#include <color_fragment>',`#include <color_fragment>
float kj_kind=floor(vMat.y*8.0+0.5);
// 溜めの光：背骨の線の位置 vMat.z を先頭 uGlow が尾から頭へ走る。先頭がいちばん明るく、通ったあとは橙に落ち着く
float kj_d=uGlow-vMat.z;
float kj_behind=smoothstep(-0.02,0.04,kj_d);
float kj_pulse=kj_behind*exp(-max(kj_d,0.0)*7.0);

float kj_flick=0.85+0.15*sin(uTime*7.0+vMat.z*23.0)*sin(uTime*3.1+vMat.z*11.0);
vec3 kj_emit=vec3(0.0);
if(kj_kind<1.5){
 // 薄明の空を受けた玄武岩。ひび割れの赤と離して、輪郭を残す。
 diffuseColor.rgb*=vec3(.81,.95,1.32);
}else if(kj_kind>4.5&&kj_kind<5.5){
 // 腹：頂点の色のむらを捨て、板の面ごとに 1 色で塗る（まだらにぼけて見えるため）
 vec3 kj_f=normalize(cross(dFdx(vObj),dFdy(vObj)));kj_f*=sign(kj_f.z+1e-4);
 diffuseColor.rgb=mix(vec3(.1,.042,.018),vec3(.37,.215,.092),clamp(.3+1.1*kj_f.y+.42*kj_f.z-.7*abs(kj_f.x),0.,1.))*(1.-.45*smoothstep(.2,.5,abs(vObj.x)))*mix(.45,1.08,smoothstep(1.05,1.9,vObj.y));
}else if(kj_kind>1.5&&kj_kind<2.5){
 float base=pow(max(0.0,1.0-vMat.w),2.4);
 float lit=0.75+uHeat*0.85+kj_behind*(1.0+2.6*kj_pulse);
 kj_emit=mix(uEmber,uHot,kj_behind*base)*base*lit*kj_flick+uWhite*kj_pulse*pow(base,4.0)*1.4;
}else if(kj_kind>2.5&&kj_kind<3.5){
 // 眼球：目の座標系（右目、左目は x を反転）で、表面の向きから虹彩・瞳・まぶたの影を描く
 vec3 es=vec3(vObj.x<0.0?-1.0:1.0,1.0,1.0);
 vec3 ef=normalize(uEyeF*es),eu=normalize(uEyeU*es),er=normalize(cross(eu,ef));
 if(er.x*es.x<0.0)er=-er;                      // er は目尻の向き
 vec3 ed=normalize(vObj-uEyeC*es);
 float lx=dot(ed,er),ly=dot(ed,eu),q=length(vec2(lx,ly)),ang=atan(ly,lx);
 // 虹彩：瞳のまわりが黄白に熱く、外へ橙、縁は暗い赤。放射状の筋
 float fib=0.8+0.2*sin(ang*29.0+q*11.0)*sin(ang*11.0-q*7.0);
 vec3 iris=mix(mix(uHot,uWhite,0.6),uHot,smoothstep(0.06,0.3,q));
 iris=mix(iris,uEmber*0.55,smoothstep(0.32,0.78,q));
 // 縦に細い瞳。溜めると絞る
 float pw=(0.07-0.035*uHeat)*sqrt(max(0.0001,1.0-(ly/0.7)*(ly/0.7)));
 float pupil=1.0-smoothstep(pw*0.55,pw*1.3,abs(lx));
 // 上まぶたの影：まぶたの縁の下へ行くほど暗い（にらむ目の重さ）
 float ex=lx/uLid.x,et=clamp(1.0-ex*ex,0.0,1.0);
 float lidUp=-0.03+uLid.y*ex+uLid.z*pow(et,0.55)*(1.0+0.3*ex);
 float lidShade=mix(1.0,0.25,smoothstep(-0.2,0.02,ly-lidUp));
 float limb=1.0-0.55*smoothstep(0.55,0.85,q);
 diffuseColor.rgb=vec3(0.025);
 kj_emit=iris*fib*limb*lidShade*(1.0-pupil*0.97)*(1.5+uEye*1.1+uHeat*1.5);
}else if(kj_kind>3.5&&kj_kind<4.5){
 kj_emit=mix(uEmber,uWhite,uMouth*0.6)*(0.25+uMouth*3.5)*kj_flick;
}else if(kj_kind>5.5&&kj_kind<6.5){
 // 芯の溶岩：板のすき間からのぞく。いつもかすかに熾火、溜めると先頭が白く走り、通ったあとは橙に燃える
 float vein=0.86+0.14*sin(dot(vObj,vec3(31.0,49.0,23.0)));
 float lit=(0.56+uHeat*0.94+kj_behind*(0.52+2.8*kj_pulse))*vein;
 diffuseColor.rgb*=.12;
 kj_emit=mix(uEmber,uHot,clamp(uHeat*0.26+kj_pulse,0.0,1.0))*lit*kj_flick+uWhite*kj_pulse*.6;
}`)
   .replace('#include <roughnessmap_fragment>','float roughnessFactor=vMat.x;')
   .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
float kj_rim=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
totalEmissiveRadiance+=kj_emit+vec3(.076,.09,.18)*kj_rim;`)
 }
 material.customProgramCacheKey=()=>'raid-magma-4'
 return {material,lights}
}
