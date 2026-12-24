import { pointerAttack } from './raid-input.mjs'
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const out = join(import.meta.dirname,'../output/party')
mkdirSync(out,{recursive:true})
const browser = await launchBrowser()
const errors=[]
const page=await browser.newPage({viewport:{width:1280,height:720}})
await page.routeWebSocket('**/*',()=>{})
page.on('pageerror',e=>errors.push(String(e)))
page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))})
const wait=ms=>page.waitForTimeout(ms)
const pose=async p=>page.evaluate(p=>{window.__raid.cam.splice(0,6,...p)},p)
const shot=async(name,p)=>{
  await pose(p)
  await wait(420)
  await page.screenshot({path:join(out,name+'.png'),timeout:15000})
  console.log(name)
}
const ev=fn=>page.evaluate(fn)
const press=async id=>{assert.equal(await page.evaluate(id=>window.__raid.press(id),id),'ok',id);await wait(310)}
const go=async (x,z)=>{await page.evaluate(([x,z])=>window.__raid.tp([x,0,z]),[x,z]);await wait(380)}
const seek=async t=>{
  await page.evaluate(t=>{const a=window.__raid;a.clock.add(a.raid.b.actStartS+t*1000-a.clock.now())},t)
  await wait(150)
}
const start=async n=>{
  await page.goto('http://127.0.0.1:5342/?cam=0,1.6,22,0,1.8,14')
  await page.waitForFunction(()=>!!window.__raid?.cam,null,{timeout:45000})
  await page.addStyleTag({content:'#root > div > div:not(:first-child) {display:none !important}'})
  await ev(()=>window.__raid.setPresent(false))
  await wait(880)
  if(n===1)await shot('loadout',[7.68,2.36,23.85,1.73,1.38,19.05])
  for(let i=0;i<n;i++)await press('raid-species')
  await press('raid-card-remote')
  await press('raid-entry')
  await press('raid-start')
  await page.waitForFunction(()=>window.__raid.raid.b.status==='running')
  assert.equal(await ev(()=>window.__raid.raid.b.species),['magma','frost','storm'][n])
  assert.equal(await ev(()=>window.__raid.player.card),'remote')
  await page.evaluate(()=>window.__raid.press('raid-species'))
  assert.equal(await ev(()=>window.__raid.raid.b.species),['magma','frost','storm'][n])
}
const bars=()=>ev(()=>window.__raid.player.bars)
const aid=()=>ev(()=>window.__raid.support.active)
try {
  for(const n of [1,2]){
    await start(n)
    const name=n===1?'frost':'storm'
    await seek(2.2)
    await shot(name,[0,2.85,8.8,0,4.8,-8])
    assert.ok(await page.evaluate(name=>window.__raid.scene.getObjectByName('raid-'+name+'-beast')?.visible,name))
    assert.ok(await ev(()=>window.__raid.scene.getObjectByName('element-field').visible))
    await go(0,0)
    await seek(n===1?6.66:6.26)
    await wait(200)
    assert.equal(await bars(),2)
    await wait(310)
    assert.equal(await bars(),2)
    await go(2.65,5.8)
    assert.equal(await aid(),'mint')
    assert.equal(await bars(),4)
    const cooldown=await ev(()=>window.__raid.support.readyAt)
    if(n===1){
      await go(2.65,8.7)
      await shot('mint',[3.75,1.82,8.69,2.65,1.53,5.8])
    }
    await go(-9.5,3.8)
    // Screenshot time can exceed the 2.4s animation. The cooldown itself lasts 20s.
    const second=await ev(()=>({...window.__raid.support,now:window.__raid.raid.now}))
    assert.equal(second.readyAt,cooldown)
    assert.ok(second.now<cooldown)
    assert.equal(second.active,second.now<second.until?'mint':null)
    console.log('PASS',name,'single hit, mint +2, shared cooldown')
    if(n===1){
      await go(-8,6)
      await seek(41)
      console.log('2周目の頭', await bars())
      await go(-9.5,3.8)
      assert.equal(await aid(),'shell')
      await go(-9.5,7.1)
      await shot('shell',[-9.1,1.9,7.25,-9.5,1.47,3.8])
      await go(0,1)
      await seek(44.72)
      assert.equal(await bars(),3)
      console.log('PASS shell halves loss')
    } else {
      await seek(41)
      console.log('2周目の頭', await bars())
      await go(9.5,3.8)
      assert.equal(await aid(),'raika')
      await go(9.5,7.1)
      await shot('raika',[9.1,1.93,7.25,9.5,1.47,3.8])
      await go(7,7)
      await seek(44.32)
      assert.equal(await bars(),4)
      console.log('PASS thunder safe corner')
    }
  }
  await start(0)
  await seek(.1)
  await go(9.5,3.8)
  assert.equal(await aid(),'raika')
  await go(0,.4)
  await pose([0,1.62,.4,0,3.55,-8.64])
  await pointerAttack(page)
  await wait(550)
  console.log('attack',await ev(()=>({...window.__raid.combatProbe})))
  await shot('relic',[0,1.62,.4,0,3.55,-8.64])
  assert.equal(await ev(()=>window.__raid.combatProbe.dps),6)
  assert.ok(await ev(()=>window.__raid.scene.getObjectByName('raid-relic-cast').visible))
  console.log('PASS raika x1.5 and relic')
  await seek(11.4)
  assert.equal(await aid(),null)
  // 8秒からの審査で攻撃が止まる前の新しい試合で、6種それぞれを確認。
  await start(0)
  await seek(.2)
  await go(0,-6)
  await pose([0,1.62,-5.5,0,3.55,-8.64])
  for(const c of ['defense','exec','monitor','repair','user']){
    await page.evaluate(c=>window.__raid.setCard(c),c)
    await pointerAttack(page)
    await wait(330)
    console.log(c,await ev(()=>[window.__raid.combatProbe.attacking,window.__raid.player.lockUntil]))
    assert.ok(await ev(()=>window.__raid.scene.getObjectByName('raid-relic-cast').visible),c)
  }
  console.log('PASS six casts')
  assert.deepEqual(errors,[])
}finally{
 console.log('errors',errors)
 await browser.close()
}
