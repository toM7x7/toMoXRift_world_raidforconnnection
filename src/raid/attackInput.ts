import type { WebGLRenderer } from 'three'

/** 指で操作する端末か。本体がスティックとボタンを出す条件と同じ（案内の言葉と、画面の割り付けに使う） */
export const TOUCH = typeof matchMedia === 'function' && !matchMedia('(hover: hover) and (pointer: fine)').matches
/** 攻撃の押し方の呼び名 */
export const PRESS = TOUCH ? 'タップ' : 'クリック'

/** 押したままのあいだ true。マウスの左ボタンか、VR のトリガー */
export const grip={held:false}
const UI='button,a,input,textarea,select,label,video,[role="button"],[role="dialog"],[role="menu"],[contenteditable="true"]'
/**
 * その押しを、ゲームの画面への押しとして扱うか。
 * 本体は描画面の上に透明な板を重ねたり、別の要素で視点を固定したりするので、描画面そのものとは限らない。
 */
function onField(target:EventTarget|null,canvas:HTMLElement){
  if(target===canvas || typeof document==='undefined')return true
  if(document.pointerLockElement)return true
  const el=target as Element|null
  if(!el?.closest || el.closest(UI))return false
  if(el.contains(canvas))return true
  const r=el.getBoundingClientRect()
  return r.width*r.height>=innerWidth*innerHeight*.85
}
/** 画面全体と現在のXRセッションを購読。ボタンを横取りせず座標も照準に使わない。 */
export function bindAttackInput(gl:WebGLRenderer, press:()=>void, root:EventTarget=typeof window==='undefined'?gl.domElement:window) {
  const canvas=gl.domElement
  let lastDown=-Infinity
  let session:XRSession|null=null
  // 触れた所を指ごとに覚える。スティックを倒している間のタップは 2 本目の指になるので、主な指（isPrimary）かどうかは見ない
  const taps=new Map<number,{x:number;y:number}>()
  const down=(e:PointerEvent)=>{
    if(gl.xr.isPresenting || e.button!==0 || !onField(e.target,canvas))return
    if(e.pointerType==='touch'){taps.set(e.pointerId,{x:e.clientX,y:e.clientY});return}
    if(!e.isPrimary)return
    lastDown=performance.now();grip.held=true
    press()
  }
  // 本体が pointerdown を止めているときの予備。同じ押しを 2 回数えない
  const mouse=(e:MouseEvent)=>{
    if(gl.xr.isPresenting || e.button!==0 || performance.now()-lastDown<60 || !onField(e.target,canvas) || (e as PointerEvent & {sourceCapabilities?:{firesTouchEvents?:boolean}}).sourceCapabilities?.firesTouchEvents)return
    grip.held=true
    press()
  }
  const loose=()=>{grip.held=false}
  // スマホの視点ドラッグでは攻撃しない。
  const move=(e:PointerEvent)=>{
    const at=taps.get(e.pointerId)
    if(at && Math.hypot(e.clientX-at.x,e.clientY-at.y)>12)taps.delete(e.pointerId)
  }
  const up=(e:PointerEvent)=>{
    if(e.pointerType!=='touch')grip.held=false
    move(e)
    if(taps.delete(e.pointerId) && !gl.xr.isPresenting)press()
  }
  const cancel=(e:PointerEvent)=>{taps.delete(e.pointerId)}
  const select=(e:XRInputSourceEvent)=>{
    if(!gl.xr.isPresenting || e.defaultPrevented || e.inputSource.targetRayMode!=='tracked-pointer')return
    grip.held=true
    press()
  }
  const detach=()=>{
    session?.removeEventListener('selectstart',select)
    session?.removeEventListener('selectend',loose)
    grip.held=false
    session=null
    taps.clear()
  }
  const attach=()=>{
    detach()
    session=gl.xr.getSession()
    session?.addEventListener('selectstart',select)
    session?.addEventListener('selectend',loose)
  }
  const list=[['pointerdown',down],['mousedown',mouse],['pointermove',move],['pointerup',up],['mouseup',loose],['pointercancel',cancel],['blur',loose]] as [string,EventListener][]
  for(const [type,f] of list)root.addEventListener(type,f,{capture:true,passive:true})
  gl.xr.addEventListener('sessionstart',attach)
  gl.xr.addEventListener('sessionend',detach)
  attach()
  return ()=>{
    for(const [type,f] of list)root.removeEventListener(type,f,{capture:true})
    gl.xr.removeEventListener('sessionstart',attach)
    gl.xr.removeEventListener('sessionend',detach)
    detach()
  }
}

// 同じ入力で仲間の救助・防壁を操作した場合はそちらを優先する。
let lastHelp=-Infinity
export function preferHelp(){lastHelp=performance.now()}
export function usedForHelp(pressedAt:number){return lastHelp>=pressedAt-90}
