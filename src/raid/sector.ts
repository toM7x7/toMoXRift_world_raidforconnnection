/** 水平面の扇形。頭の上下動や手のレイ、押した画面座標は判定に使わない。 */
import type { Camera, Vector3 } from 'three'

export const HALF_ANGLE=Math.PI/3
type Point={x:number;z:number}

export function horizontal(camera:Camera,out:Vector3){
  camera.getWorldDirection(out)
  // 真上・真下を向いたときは、直前の左右軸に相当するカメラの右方向から求める。
  if(Math.hypot(out.x,out.z)<.001){
    const e=camera.matrixWorld.elements
    out.set(e[2],0,-e[0])
  }
  out.y=0
  return out.normalize()
}

export function forward(origin:Point,dir:Point,target:Point){
  const x=target.x-origin.x,z=target.z-origin.z
  return x*dir.x+z*dir.z+1e-8>=Math.cos(HALF_ANGLE)*Math.hypot(x,z)
}

export function distance(origin:Point,target:Point){
  return Math.hypot(target.x-origin.x,target.z-origin.z)
}

/** 押した瞬間の全対象を列挙する。対象外の卓、仲間、別の層は呼出元で除く。 */
/** 足元から相手の体の表面まで */
export const gapTo=(origin:Point,t:{center:Point;r?:number})=>Math.max(0,distance(origin,t.center)-(t.r??0))

export function inSector<T extends {center:Point;r?:number}>(origin:Point,dir:Point,reach:number,targets:Iterable<T>){
  const hits:T[]=[]
  for(const target of targets){
    if(gapTo(origin,target)<=reach+1e-8 && forward(origin,dir,target.center))hits.push(target)
  }
  return hits
}
