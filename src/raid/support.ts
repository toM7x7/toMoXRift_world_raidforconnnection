// 支援は1人につき1枠。本人の体力と与ダメージに掛けてから既存の同期に載せる。
export const ALLIES = ['shell','mint','raika'] as const
export type Ally = typeof ALLIES[number]
export const SUPPORT_SPOTS:Record<Ally,[number,number,number]>={
  shell:[-9.5,0,3.8], mint:[2.65,0,5.8], raika:[9.5,0,3.8],
}
export const ALLY = {
  shell:{name:'シェル',color:'#79caff',desc:'被害を半減',duration:10000},
  mint:{name:'ミント',color:'#74ffae',desc:'体力 ＋2',duration:2400},
  raika:{name:'ライカ',color:'#ffe470',desc:'火力 ×1.5',duration:10000},
} as const
export const SUPPORT_R=1.25, REST_MS=20000
export const support={active:null as Ally|null,until:0,readyAt:0}
export function resetSupport(){
  support.active=null
  support.until=support.readyAt=0
}
export function activate(id:Ally,now:number){
  if(now<support.readyAt)return false
  support.active=id
  support.until=now+ALLY[id].duration
  support.readyAt=now+REST_MS
  return true
}
export function tickSupport(now:number) {
  if(now>=support.until)support.active=null
}
