import { Interactable } from '@xrift/world-components'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { live } from './engine'
import { FONT, makeCanvas } from './text'
import { PUSH_INTERVAL } from './rules'
import { PRESS } from './attackInput'

/** ロビーの壁だけで完結。参加・同意・試合の共有欄には一切書かない。 */
export const drill={stage:0,taps:0,hint:'',last:-Infinity}
const stages=['1　攻撃する','2　赤い円から逃げる','3　緑の円に集まる','4　連打で押し返す','練習おわり']
const help=[`敵の方を向いて${PRESS}。VR はトリガー`,'安全な方を押す','集まる方を押す','6 回押す。本番は仲間の回数と合算','左の台で装備を選んで「参加する」へ']
const mint='#72ffe1', gold='#ffcf65'
export function Practice(){
  const cv=useMemo(()=>makeCanvas(1280,740),[])
  const memo=useMemo(()=>({stamp:''}),[])
  useEffect(()=>()=>cv.tex.dispose(),[cv])
  const tap=(side:number)=>{
    const now=performance.now()
    if(live.zone!=='lobby' || now-drill.last<(drill.stage===3?PUSH_INTERVAL:180))return
    drill.last=now;drill.hint=''
    if(drill.stage===1 && side!==0){drill.hint='赤は危険！　外へ出よう';return}
    if(drill.stage===2 && side!==1){drill.hint='緑は集合！　中に入ろう';return}
    if(drill.stage===3 && ++drill.taps<6)return
    drill.stage=(drill.stage+1)%stages.length;drill.taps=0
  }
  useFrame(()=>{
    if(live.zone!=='lobby' && drill.stage!==0)Object.assign(drill,{stage:0,taps:0,hint:''})
    const i=drill.stage,k=[i,drill.taps,drill.hint].join()
    if(k===memo.stamp)return
    memo.stamp=k
    const g=cv.g
    const text=(s:string,x:number,y:number,size:number,col:string)=>{
      g.textAlign='center';g.textBaseline='middle';g.font='900 '+size+'px '+FONT;g.fillStyle=col;g.fillText(s,x,y,1180)
    }
    const box=(x:number,y:number,w:number,h:number,c:string,r=25)=>{
      g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=c;g.fill()
    }
    g.clearRect(0,0,1280,740);box(0,0,1280,740,'#09172c',44)
    box(500,40,280,62,'#17405a',31);text('練習パネル',640,73,38,mint)
    text(stages[i],640,176,80,'white')
    text(drill.hint||help[i],640,274,46,drill.hint?gold:'#cadff6')
    if(i===1||i===2){
      ;['外へ逃げる','中に集まる'].forEach((s,j)=>{
        const x=346+j*588
        box(x-272,353,544,245,'#183450')
        g.strokeStyle=i===1?'#ff7251':mint;g.lineWidth=8
        g.beginPath();g.ellipse(x,438,102,51,0,0,2*Math.PI);g.stroke()
        g.beginPath();g.arc(j?x:x+144,438,18,0,Math.PI*2);g.fillStyle='white';g.fill()
        text(s,x,550,49,'white')
      })
    }else{
      box(97,353,1086,245,'#103a4a')
      if(i===0){
        // 自分（白い点）の前 120° に巨獣が入っていれば当たる
        const x=250,y=475,R=560,half=Math.PI/3*.36
        const fan=g.createRadialGradient(x,y,20,x,y,R);fan.addColorStop(0,'rgba(114,255,225,.75)');fan.addColorStop(1,'rgba(114,255,225,.12)')
        g.save();g.beginPath();g.rect(97,353,1086,245);g.clip()
        g.beginPath();g.moveTo(x,y);g.arc(x,y,R,-half,half);g.closePath();g.fillStyle=fan;g.fill()
        g.beginPath();g.arc(x,y,R*.62,-half,half);g.lineWidth=9;g.strokeStyle='rgba(230,255,250,.85)';g.stroke()
        g.beginPath();g.arc(x,y,24,0,Math.PI*2);g.fillStyle='white';g.fill()
        // 巨獣の影：角・頭・肩
        g.translate(860,y+6);g.fillStyle='#3a2230';g.strokeStyle='#ff9a4d';g.lineWidth=7;g.lineJoin='round'
        const half2=[[0,-52],[22,-56],[40,-72],[64,-88],[84,-118],[82,-84],[62,-52],[58,-30],[70,-18],[126,2],[158,44],[166,120],[0,120]]
        g.beginPath();half2.forEach(([a,b],n)=>n?g.lineTo(a,b):g.moveTo(a,b));[...half2].reverse().forEach(([a,b])=>g.lineTo(-a,b));g.closePath();g.fill();g.stroke()
        for(const d of [-1,1]){g.beginPath();g.moveTo(d*12,-14);g.lineTo(d*42,-26);g.lineTo(d*34,-6);g.closePath();g.fillStyle='#ffd35e';g.fill()}
        g.beginPath();for(let n=0;n<7;n++)g.lineTo(-36+n*12,n%2?30:16);g.lineWidth=6;g.strokeStyle='#ffe9cf';g.stroke()
        g.restore()
      }else if(i===3){
        for(let j=0;j<6;j++)box(194+j*150,412,136,40,j<drill.taps?mint:'#376074',10)
        text('ここを繰り返し押す　'+drill.taps+' / 6',640,531,48,mint)
      }else text('もう一度練習する',640,478,59,mint)
    }
    for(let j=0;j<4;j++)box(128+j*260,664,239,12,j<i?mint:j===i?gold:'#284159',6)
    cv.tex.needsUpdate=true
  })
  return <group name="raid-practice" rotation-y={-Math.PI/2} position={[7.77,2.22,18.45]}>
    <mesh><planeGeometry args={[5.7,3.295]}/><meshBasicMaterial map={cv.tex} transparent toneMapped={false}/></mesh>
    {[0,1].map(i=><Interactable id={'raid-practice-'+i} key={i} interactionText="練習パネル" onInteract={()=>tap(i)}>
      <mesh position={[(i-.5)*2.85,0,.013]} onClick={()=>tap(i)}>
        <planeGeometry args={[2.85,3.295]}/><meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false}/>
      </mesh>
    </Interactable>)}
  </group>
}
