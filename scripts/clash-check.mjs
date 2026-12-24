import assert from 'node:assert/strict'
import {createServer} from 'vite'
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true}})
try{
 const {advanceClash,pushTotal,newBattle,activeInstances,keyOpen,PUSH_MS}=await vite.ssrLoadModule('/src/raid/rules.ts')
 const base={start:11000,hits:{},goal:9}
 const reports=[{id:'a',value:3},{id:'b',value:4}]
 const first=advanceClash(base,12000,reports)
 assert.equal(pushTotal(first),7)
 assert.equal(pushTotal(base),0)
 assert.equal(advanceClash(first,13000,[...reports,{id:'a',value:2}]),first)
 const exchanged=structuredClone(first)
 const win=advanceClash(exchanged,13900,[{id:'b',value:6}])
 assert.equal(win.result,'win')
 assert.equal(pushTotal(win),9)
 assert.equal(advanceClash(win,60000,[]),win)
 console.log('PASS two players, leave, leader change, duplicates & older reports')
 const deadline=base.start+PUSH_MS
 assert.equal(advanceClash(first,deadline+399,[]),first)
 const loss=advanceClash(first,deadline+400,[])
 assert.equal(loss.result,'loss')
 assert.equal(advanceClash(loss,deadline+500,[{id:'b',value:6}]),loss)
 assert.equal(advanceClash(first,deadline+200,[{id:'b',value:6}]).result,'win')
 const b={...newBattle('test',['a','b'],{},'normal',0),clash:first}
 assert.equal(keyOpen(b,'gate',b.keyMax,14000),false)
 for(let ms=0;ms<10000;ms+=100)assert.equal(activeInstances(b,base.start+ms,'arena').length,0)
 console.log('PASS deadline, grace, finality, no overlapping telegraphs')
}finally{await vite.close()}
