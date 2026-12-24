import type { WebGLRenderer } from 'three'

/** 指で操作する端末か。本体がスティックとボタンを出す条件と同じ（案内の言葉と、画面の割り付けに使う） */
export const TOUCH = typeof matchMedia === 'function' && !matchMedia('(hover: hover) and (pointer: fine)').matches
/** 攻撃の押し方の呼び名 */
export const PRESS = TOUCH ? 'タップ' : 'クリック'

/** ゲームの描画面と現在のXRセッションだけを購読。ボタンを横取りせず座標も照準に使わない。 */
export function bindAttackInput(gl:WebGLRenderer, press:()=>void) {
  const canvas=gl.domElement
  let session:XRSession|null=null
  // 触れた所を指ごとに覚える。スティックを倒している間のタップは 2 本目の指になるので、主な指（isPrimary）かどうかは見ない
  const taps=new Map<number,{x:number;y:number}>()
  const down=(e:PointerEvent)=>{
    if(gl.xr.isPresenting || e.defaultPrevented || e.button!==0)return
    if(e.pointerType==='touch')taps.set(e.pointerId,{x:e.clientX,y:e.clientY})
    else if(e.isPrimary)press()
  }
  // スマホの視点ドラッグでは攻撃しない。
  const move=(e:PointerEvent)=>{
    const at=taps.get(e.pointerId)
    if(at && Math.hypot(e.clientX-at.x,e.clientY-at.y)>12)taps.delete(e.pointerId)
  }
  const up=(e:PointerEvent)=>{
    move(e)
    if(taps.delete(e.pointerId) && !gl.xr.isPresenting && !e.defaultPrevented)press()
  }
  const cancel=(e:PointerEvent)=>{taps.delete(e.pointerId)}
  const select=(e:XRInputSourceEvent)=>{
    if(!gl.xr.isPresenting || e.defaultPrevented || e.inputSource.targetRayMode!=='tracked-pointer')return
    press()
  }
  const detach=()=>{
    session?.removeEventListener('selectstart',select)
    session=null
    taps.clear()
  }
  const attach=()=>{
    detach()
    session=gl.xr.getSession()
    session?.addEventListener('selectstart',select)
  }
  canvas.addEventListener('pointerdown',down)
  canvas.addEventListener('pointermove',move)
  canvas.addEventListener('pointerup',up)
  canvas.addEventListener('pointercancel',cancel)
  gl.xr.addEventListener('sessionstart',attach)
  gl.xr.addEventListener('sessionend',detach)
  attach()
  return ()=>{
    canvas.removeEventListener('pointerdown',down)
    canvas.removeEventListener('pointermove',move)
    canvas.removeEventListener('pointerup',up)
    canvas.removeEventListener('pointercancel',cancel)
    gl.xr.removeEventListener('sessionstart',attach)
    gl.xr.removeEventListener('sessionend',detach)
    detach()
  }
}

// 同じ入力で仲間の救助・防壁を操作した場合はそちらを優先する。
let lastHelp=-Infinity
export function preferHelp(){lastHelp=performance.now()}
export function usedForHelp(pressedAt:number){return lastHelp>=pressedAt-90}
