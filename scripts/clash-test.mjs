import { pointerAttack } from './raid-input.mjs'
import assert from 'node:assert/strict'
// V4: the normal play path between the two first acts. Cut time, never set the outcome.
export async function settleClash(page,win=true){
 const wait=async fn=>(await page.waitForFunction(fn,undefined,{timeout:7000})).dispose()
 const tick=ms=>page.evaluate(ms=>window.__raid.clock.add(ms),ms)
 await wait(()=>!!window.__raid.raid.b.clash)
 const before=await page.evaluate(()=>window.__raid.raid.b.clash)
 if(win){
  await wait(()=>window.__raid.scene.getObjectByName('raid-push-meter') && window.__raid.clashProbe.shown)
  for(let i=0;i<before.goal;i++){
   await tick(300)
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
   await pointerAttack(page)
  }
 }else await tick(10600)
 // 結果は 1 秒半ほどで消える。見つけたときの値をそのまま使う（読み直すと、混んでいるときは消えたあとになる）
 const result=await (await page.waitForFunction(()=>window.__raid.raid.b.clash?.result,undefined,{timeout:7000})).jsonValue()
 assert.equal(result,win?'win':'loss')
 console.log('PASS 光の押し合い',win?'押し返した':'時間切れ',before.goal)
 await tick(1700)
 await wait(()=>window.__raid.raid.b.act===2)
}
