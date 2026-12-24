export const SPECIES = ['magma','frost','storm'] as const
export type Species = typeof SPECIES[number]
export const speciesOf = (v?: string): Species => v==='frost'||v==='storm' ? v : 'magma'
export const BEASTS = {
  magma: { name:'溶岩の巨獣', color:'#ff9a64', move:'溶岩噴出', hint:'赤い円の外へ' },
  frost: { name:'氷晶の飛竜', color:'#86f3ff', move:'氷晶結界', hint:'水色の輪に入る' },
  storm: { name:'雷雲の神獣', color:'#ffde65', move:'十字落雷', hint:'黄色い十字の外へ' },
} as const
// 広場の中心 (0,-1) が原点。床絵と判定の寸法を共有。
export const FIELD_Z = -1
export const INNER_R = 4.2, OUTER_R = 10, CROSS_HALF = 3.2
export type ElementShape = 'iceRing' | 'thunderCross'
export function inSafety(shape:ElementShape, x:number, z:number) {
  const dz=z-FIELD_Z
  if(shape==='thunderCross')return Math.abs(x)>=CROSS_HALF && Math.abs(dz)>=CROSS_HALF
  const r=Math.hypot(x,dz)
  return r>=INNER_R && r<=OUTER_R
}
