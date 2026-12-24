// 固定カメラから単眼の確認画像を作る。ヘッドセットのステレオ表示や実機性能は測れない。
import {launchBrowser} from './browser.mjs'
import {pointerAttack} from './raid-input.mjs'
import {join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
mkdirSync(join(import.meta.dirname,'../output/vr-layout'),{recursive:true})
const browser=await launchBrowser()
const page=await browser.newPage({viewport:{width:1080,height:1080}})
const ev=(fn,arg)=>page.evaluate(fn,arg)
const wait=ms=>page.waitForTimeout(ms)
const errors=[]
page.on('pageerror',e=>errors.push(String(e)))
await page.routeWebSocket('**/*',()=>{})
try{
 await page.goto('http://127.0.0.1:5342/?testXR=1&hud=1&cam=0,1.65,5,0,2.6,-10')
 await page.waitForFunction(()=>window.__raid?.gl&&window.__raid?.scene.getObjectByName('raid-magma-beast'),null,{timeout:60000})
 await ev(()=>window.__raid.setPresent(false));await wait(600)
 const push=async id=>{assert.equal(await ev(id=>window.__raid.press('raid-'+id),id),'ok');await wait(400)}
 await push('card-remote');await push('entry');await push('start')
 await wait(650)
 await ev(()=>{const a=window.__raid;a.tp([0,0,5]);a.clock.add(a.raid.b.actStartS+100-a.clock.now())})
 await page.waitForFunction(()=>window.__raid.guideProbe.code==='attack',null,{timeout:8500})
 const frame=await ev(()=>{
   const a=window.__raid,{gl,camera,scene}=a,xr=gl.xr
   const board=scene.getObjectByName('raid-guide'),hud=scene.getObjectByName('raid-hud')
   const save={isPresenting:xr.isPresenting,enabled:xr.enabled,getCamera:xr.getCamera}
   try{
     Object.assign(xr,{enabled:false,isPresenting:true,getCamera:()=>camera})
     a.advance(performance.now(),false)
     const png=gl.domElement.toDataURL('image/jpeg',.93)
     const p=camera.worldToLocal(board.getWorldPosition(board.position.clone()))
     const angle=Math.atan2(p.y,-p.z)*180/Math.PI
     const other=camera.clone()
     scene.onBeforeRender(gl,scene,other)
     const excluded=!board.visible&&!hud.parent.visible
     scene.onAfterRender(gl,scene,other)
     return {angle,distance:p.length(),visible:board.visible,restored:hud.parent.visible,excluded,
       label:a.guideProbe.text,png,count:document.querySelectorAll('canvas').length}
   }finally{Object.assign(xr,save)}
 })
 const {png,...stats}=frame
 console.log('VR layout',stats)
 assert.ok(frame.visible&&frame.excluded&&frame.restored)
 assert.ok(Math.abs(frame.distance-1.9)<.001&&Math.abs(frame.angle-19.5)<.01)
 assert.match(frame.label,/トリガー/)
 assert.equal(frame.count,1)
 // 開戦の大きな知らせが出ている間は、札が出ない。消えてから測る
 await page.waitForFunction(()=>{const a=window.__raid;return a.barsProbe.sky&&!a.barsProbe.banner&&a.scene.getObjectByName('raid-guide').visible},null,{timeout:9000,polling:50})
 // 案内とボスの体力と、当てたときに弱点の横へ出る札：重ならないこと、うなずいたり見回したりしても離れないこと（どちらも頭から見た角度）
 const nod=await ev(()=>{
   const a=window.__raid,{gl,camera,scene}=a,xr=gl.xr,V=camera.position.constructor,out=[],home=a.cam.slice()
   const guide=scene.getObjectByName('raid-guide'),bar=scene.getObjectByName('raid-sky-bar'),tag=scene.getObjectByName('raid-impact-target').children[0]
   const seen=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true}
   // 目に映る四角（tan で表す）。geometry の四隅を写す
   const quad=o=>{o.geometry.computeBoundingBox();const {min:m,max:n}=o.geometry.boundingBox;return [[m.x,m.y],[n.x,m.y],[n.x,n.y],[m.x,n.y]].map(([x,y])=>{const p=camera.worldToLocal(o.localToWorld(new V(x,y,0)));return [-p.x/p.z,-p.y/p.z]})}
   // 2 つの四角のすき間。負なら重なっている
   const space=(A,B)=>{let best=-1e9;for(const Q of [A,B])Q.forEach((p,k)=>{const q=Q[(k+1)%4],l=Math.hypot(q[0]-p[0],q[1]-p[1]),n=[(q[1]-p[1])/l,-(q[0]-p[0])/l],d=R=>R.map(r=>r[0]*n[0]+r[1]*n[1]),a=d(A),b=d(B);best=Math.max(best,Math.min(...b)-Math.max(...a),Math.min(...a)-Math.max(...b))});return best*180/Math.PI}
   const up=Q=>Q.map(p=>Math.atan(p[1])*180/Math.PI)
   const save={isPresenting:xr.isPresenting,enabled:xr.enabled,getCamera:xr.getCamera}
   try{
     Object.assign(xr,{enabled:false,isPresenting:true,getCamera:()=>camera})
     for(let i=0;i<90;i++){
       if(i===5)a.damage('gate',1)
       // 1 秒ほどで上下に約 25°、左右に約 40° 振る
       a.cam[3]=home[3]+5*Math.sin(i/9);a.cam[4]=home[4]+3.4*Math.sin(i/6);a.advance(performance.now(),false)
       const g=quad(guide),b=quad(bar);const t=seen(tag)?quad(tag):null;out.push({gap:space(g,b),tag:t?Math.min(space(t,b),space(t,g)):99,tagged:!!t,low:Math.min(...up(b)),high:Math.max(...up(g)),shown:guide.visible&&bar.visible})
     }
   }finally{Object.assign(xr,save);a.cam.splice(0,6,...home)}
   const f=(k,m)=>+Math[m](...out.map(o=>o[k])).toFixed(2)
   return {tagged:out.filter(o=>o.tagged).length,tagGap:f('tag','min'),shown:out.every(o=>o.shown),gapMin:f('gap','min'),gapMax:f('gap','max'),lowMin:f('low','min'),highMax:f('high','max')}
 })
 console.log('VR guide and boss bar while nodding (deg)',nod)
 assert.ok(nod.shown,'both displays must be visible')
 assert.ok(nod.gapMin>.1,'the guide must not cover the boss bar')
 assert.ok(nod.gapMax<1.5,'the two displays must move together')
 assert.ok(nod.tagged>30&&nod.tagGap>0,'the tag beside the target must stay clear of both')
 const save=(name,data)=>writeFileSync(join(import.meta.dirname,'../output/vr-layout/'+name+'.jpg'),Buffer.from(data.split(',')[1],'base64'))
 save('vr-preview',png)
 await ev(()=>{
   const a=window.__raid
   a.tp([0,0,-5.95]);a.setCard('exec')
   a.cam.splice(0,6,0,6.8,-.4,0,0,-8)
   a.clock.add(a.raid.b.actStartS+300-a.clock.now())
 })
 await wait(360)
 await pointerAttack(page,22,1030)
 const wave=await ev(()=>new Promise((resolve,reject)=>{
   const a=window.__raid,o=a.scene.getObjectByName('raid-attack-arc')
   let n=0
   function frame(){
     if(++n>150)return reject(new Error('arc did not render '+JSON.stringify(a.swing)))
     if(o.visible&&o.material.uniforms.uTime.value>.28){
       a.gl.render(a.scene,a.camera)
       return resolve({hit:a.swing.hit, reach:a.swing.reach,png:a.gl.domElement.toDataURL('image/jpeg',.94)})
     }
     requestAnimationFrame(frame)
   }
   requestAnimationFrame(frame)
 }))
 assert.ok(wave.hit&&wave.reach===4)
 save('arc-preview',wave.png)
 assert.deepEqual(errors,[])
 console.log('PASS single camera preview, separate camera exclusion, one mounted canvas and 4m attack arc')
}finally{await browser.close()}
