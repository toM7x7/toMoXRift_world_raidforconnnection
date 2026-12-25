import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {PerspectiveCamera,Vector3} from 'three'

const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
try{
  const {horizontal,inSector}=await vite.ssrLoadModule('/src/raid/sector.ts')
  const {bindAttackInput,preferHelp,usedForHelp}=await vite.ssrLoadModule('/src/raid/attackInput.ts')
  const origin={x:5,z:3}
  function target(angle,dist,name){
    const a=angle*Math.PI/180
    return {name,center:{x:origin.x+dist*Math.sin(a),z:origin.z-dist*Math.cos(a)}}
  }
  const targets=[target(0,8,'front'),target(60,7,'right'),target(-60,8,'left'),target(60.01,3,'side'),
    target(-60.01,2,'other'),target(170,1,'back'),target(0,8.01,'out')]
  const camera=new PerspectiveCamera()
  const dir=new Vector3()
  for(const pitch of [0,1.46,Math.PI/2,-Math.PI/2]){
    camera.rotation.set(pitch,0,0,'YXZ')
    horizontal(camera,dir)
    assert.deepEqual(inSector(origin,dir,8,targets).map(t=>t.name),['front','right','left'])
  }
  camera.rotation.set(0,Math.PI,0)
  assert.deepEqual(inSector(origin,horizontal(camera,dir),8,targets).map(t=>t.name),['back'])
  console.log('PASS sector edges, pitch, reach, 3 simultaneous hits, reversed heading')
  const domElement=new EventTarget(),xr=new EventTarget()
  const first=new EventTarget(),second=new EventTarget()
  Object.assign(xr,{isPresenting:false,session:null,getSession(){return this.session}})
  let count=0
  const clean=bindAttackInput({domElement,xr},()=>count++)
  const send=(dst,type,init={})=>dst.dispatchEvent(Object.assign(new Event(type),init))
  const input=(type,pointerType,x,y,button=0)=>send(domElement,type,{pointerType,clientX:x,clientY:y,pointerId:1,isPrimary:true,button})
  const finger=(type,pointerId,x,y)=>send(domElement,type,{pointerType:'touch',clientX:x,clientY:y,pointerId,isPrimary:false,button:0})
  const hit=(session,hand,mode='tracked-pointer')=>send(session,'selectstart',{inputSource:{handedness:hand,targetRayMode:mode}})
  input('pointerdown','mouse',0,0)
  input('pointerdown','mouse',999,6)
  input('pointerdown','mouse',223,0,2)
  assert.equal(count,2)
  input('pointerdown','touch',0,0); input('pointerup','touch',2,1)
  input('pointerdown','touch',1,3); input('pointermove','touch',44,3); input('pointerup','touch',1,3)
  assert.equal(count,3)
  // 1 本目の指はスティックの上。2 本目は isPrimary が付かないが、タップなら攻撃する
  finger('pointerdown',2,0,0);finger('pointerup',2,3,1)
  assert.equal(count,4)
  // 1 本で見回しながら、もう 1 本でタップ。見回した指を離しても攻撃しない
  finger('pointerdown',3,0,0);finger('pointermove',3,60,0);finger('pointerdown',4,200,9);finger('pointerup',4,201,9);finger('pointerup',3,60,0)
  assert.equal(count,5)
  // 途中で取り消された指は数えない。ほかの指はそのまま
  finger('pointerdown',5,0,0);finger('pointerdown',6,90,0);finger('pointercancel',5,0,0);finger('pointerup',5,0,0);finger('pointerup',6,90,0)
  assert.equal(count,6)
  // 本体が pointerdown を止めても mousedown で届く。両方届いても 1 回だけ
  await new Promise(r=>setTimeout(r,80))
  send(domElement,'mousedown',{button:0});assert.equal(count,7)
  input('pointerdown','mouse',0,0);send(domElement,'mousedown',{button:0});assert.equal(count,8)
  count=3
  xr.isPresenting=true;xr.session=first
  send(xr,'sessionstart');send(xr,'sessionstart')
  input('pointerdown','mouse',0,0)
  hit(first,'left');hit(first,'right');hit(first,'none','gaze')
  assert.equal(count,5)
  xr.session=null;send(xr,'sessionend');hit(first,'right')
  xr.session=second;send(xr,'sessionstart');hit(second,'right')
  assert.equal(count,6)
  clean();hit(second,'left')
  const off=bindAttackInput({domElement,xr},()=>count++)
  hit(second,'left');off();xr.isPresenting=false;input('pointerdown','mouse',22,1)
  assert.equal(count,7)
  const before=performance.now()
  assert.equal(usedForHelp(before),false)
  preferHelp()
  assert.equal(usedForHelp(before),true)
  console.log('PASS pointer corners, touch vs drag, second finger, simulated XR select on both hands, no duplicates, session cleanup, help priority')
}finally{await vite.close()}
