import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { type Group, type MeshBasicMaterial } from 'three'
import { raid } from './director'
import { healBars, isDown, me, say } from './player'
import { ALLIES, ALLY, activate, support, SUPPORT_R, SUPPORT_SPOTS, type Ally } from './support'
import { textTexture } from './text'

/** 踏み直して発動。効果と待ち時間は各プレイヤーで独立。 */
function Pad({ id }: {id:Ally}) {
  const root=useRef<Group>(null), rim=useRef<MeshBasicMaterial>(null)
  const wasInside=useRef(false)
  const cfg=ALLY[id], at=SUPPORT_SPOTS[id]
  const tex=useMemo(()=>textTexture(512,216,[
    {text:cfg.name, color:cfg.color,size:82,bold:true},
    {text:cfg.desc, color:'#ffffff',size:49,bold:true},
  ],'#0a1831'),[cfg])
  useEffect(()=>()=>tex.dispose(),[tex])
  useFrame(()=>{
    const running=raid.b.status==='running'
    root.current!.visible=running && raid.b.act<6
    const p=running && raid.member && raid.myRoom==='arena' && raid.now>=raid.b.actStartS && !isDown()
      ? raid.present.find(v=>v.self) : undefined
    const inside=!!p && Math.abs(p.y)<1 && Math.hypot(p.x-at[0],p.z-at[2])<=SUPPORT_R
    const available=raid.now>=support.readyAt
    rim.current!.opacity=available || support.active===id ? .95 : .22
    if(inside && !wasInside.current){
      if(!available) say('援護まであと'+Math.ceil((support.readyAt-raid.now)/1000)+'秒。光ったら踏み直そう',1200)
      else if(id==='mint' && me.bars>=me.max) say('ミント「体力は満タンだよ！」',1300)
      else if(activate(id,raid.now)){
        if(id==='mint')healBars(2)
        say(cfg.name+' の援護　'+cfg.desc+(id==='mint'?'':'　10秒間'),1900)
      }
    }
    wasInside.current=inside
  })
  return <group ref={root} position={at} name={'support-'+id} visible={false}>
    <mesh position-y={.06} rotation-x={-Math.PI/2}>
      <ringGeometry args={[SUPPORT_R-.085,SUPPORT_R,48]}/>
      <meshBasicMaterial ref={rim} color={cfg.color} transparent toneMapped={false} depthWrite={false}/>
    </mesh>
    <mesh position={[0,.065,.36]} rotation-x={-Math.PI/2}>
      <planeGeometry args={[1.7,.72]}/><meshBasicMaterial map={tex} toneMapped={false}/>
    </mesh>
  </group>
}
export function AllyPads(){return <>{ALLIES.map(id=><Pad key={id} id={id}/>)}</>}
