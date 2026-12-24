// 視点固定時も、実際の描画面に対して押下を送る。ゲーム内関数の呼び出しはしない。
export function pointerAttack(page,x=12,y=16){
  return page.evaluate(([clientX,clientY])=>{
    const c=document.querySelector('canvas')
    for(const type of ['pointerdown','pointerup']){
      c.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerType:'mouse',button:0,clientX,clientY}))
    }
  },[x,y])
}
