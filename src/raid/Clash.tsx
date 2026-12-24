import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3, type Group, type Mesh } from 'three'
import { Beam, Burst, type BeamHandle, type BurstHandle } from './beam'
import { beastMouth } from './Beast'
import { localPush, targets } from './combat'
import { raid } from './director'
import { isDown } from './player'
import { PUSH_COST, PUSH_MS, pushTotal } from './rules'
import { makeCanvas, FONT } from './text'
import { PRESS, TOUCH } from './attackInput'
import { hold, screenOf } from './screen'

const mint='#77ffea', red='#ff7159'
export const clashProbe={shown:false,count:0,goal:0,seconds:0,result:'',ratio:0,at:new Vector3()}
export const inClash=()=>!!raid.b.clash && raid.b.status==='running' && raid.member && !isDown()

export function Clash(){
  const panel=useRef<Mesh>(null),beams=useRef<Group>(null)
  const ally=useRef<BeamHandle>(null), foe=useRef<BeamHandle>(null), hit=useRef<BurstHandle>(null)
  const cv=useMemo(()=>makeCanvas(1240,260),[])
  useEffect(()=>()=>cv.tex.dispose(),[cv])
  const m=useMemo(()=>({a:new Vector3(),b:new Vector3(),impact:new Vector3(),d:new Vector3(),eye:new Vector3(),
    ratio:.34,stamp:'',time:0,push:0,kick:0}),[])
  useFrame(({camera,gl,size},dt)=>{
    const c=raid.b.clash, screen=panel.current!, root=beams.current!
    const target=targets.get('gate')
    const here=raid.myRoom==='arena'
    screen.visible=clashProbe.shown=inClash()
    root.visible=!!target && screen.visible && here
    const canPress=!!c && screen.visible && here && !c.result && raid.now<c.start+PUSH_MS
    if(!screen.visible||!c||!target){m.ratio=.34;return}
    const now=raid.now,t=(now-c.start)/1000
    const mine=c.hits[raid.myId]??0
    const total=Math.min(c.goal,pushTotal(c)+(c.result?0:Math.max(0,localPush()-mine)))
    const sec=Math.max(0,Math.ceil((c.start+PUSH_MS-now)/1000))
    const fraction=total/c.goal
    const pressure=c.result==='win'?.985:c.result==='loss'?.09:.36+.58*fraction-.16*Math.min(1,t/10)
    m.ratio+=(pressure-m.ratio)*(1-Math.exp(-dt*8))
    Object.assign(clashProbe,{count:total,goal:c.goal,seconds:sec,ratio:m.ratio,result:c.result??''})
    const vr=gl.xr.isPresenting, cam=vr?gl.xr.getCamera():camera
    cam.getWorldPosition(m.eye)
    cam.getWorldQuaternion(screen.quaternion)
    const projection=camera.projectionMatrix.elements
    const phone=TOUCH&&!vr?screenOf(size):null
    if(phone)hold(screen,phone.push,phone,camera,1)
    else{
      const width=vr?1.32:Math.min(1.54/projection[0],1.26/projection[5])
      screen.scale.set(width,width*260/1240,1)
      screen.position.set(0,vr?.58:-.74/projection[5],vr?-1.88:-1).applyQuaternion(screen.quaternion).add(m.eye)
    }
    // 小さい方の字。スマホでも 12px を切らないようにする
    const small=Math.max(39,phone?Math.ceil(12.4*1240/phone.push.w):0)
    const {a,b,impact,d}=m
    // 本人の右手側から発光。衝突位置は共有点数に追従し、入力直後は本人の未着分も描く。
    a.set(1.35,-.53,-.88).applyQuaternion(screen.quaternion).add(m.eye)
    b.copy(beastMouth)
    impact.lerpVectors(a,b,m.ratio)
    // 口（画面のまん中）→衝突点→右手（画面の右下）が、画面の上で斜めの 1 本に見えるよう、
    // 衝突点を右下へずらす。正面に重なると、相手の光線が玉の裏に隠れてしまう
    const off=.3*m.eye.distanceTo(impact)*(1-m.ratio)**.7
    impact.add(d.set(off,-.5*off,0).applyQuaternion(screen.quaternion))
    clashProbe.at.copy(impact)
    const jolt=1+.05*Math.sin(t*31)+(localPush()!==m.push?.55:0)
    m.kick+=((localPush()!==m.push?1:0)-m.kick)*(1-Math.exp(-dt*9))
    if(localPush()!==m.push){m.push=localPush();m.kick=1}
    ally.current!.set(a,impact,.045,.2+.1*m.kick,t,jolt>1.5?1.2:1)
    // 相手の光線は口元の幅から広がる。押し返すほど細くなる
    foe.current!.set(b,impact,.17-.05*m.ratio,.4+.16*(1-m.ratio),t*.9,1.12*Math.min(1,Math.max(.02,(t-.35)/.5))*(c.end?Math.max(.02,1-(now-c.end-250)/500):1))
    const near=Math.min(1.4,Math.max(.3,impact.distanceTo(m.eye)*.15))
    hit.current!.set(impact,near*(1+.22*m.kick)*(c.result?1.7:1),t,c.result?1.6:.85+.35*m.kick,m.ratio)
    const stamp=[sec,total,c.result,here,canPress,small].join('-')
    if(stamp===m.stamp && now-m.time<110)return
    m.stamp=stamp;m.time=now
    const g=cv.g
    g.clearRect(0,0,1240,260)
    g.beginPath();g.roundRect(5,5,1230,249,35);g.fillStyle='rgba(3,14,33,.94)';g.fill()
    g.lineWidth=5;g.strokeStyle=c.result==='loss'?red:mint;g.stroke()
    g.textBaseline='middle';g.textAlign='left';g.fillStyle=mint;g.font=`900 ${small}px `+FONT
    g.fillText('ライカ　 /　光の押し合い',44,53)
    g.fillStyle='#fff';g.textAlign='right'
    g.fillText(total+' / '+c.goal+' 回　　 残り '+sec+' 秒',1192,52)
    g.textAlign='center';g.font='900 65px '+FONT
    const message=c.result==='win'?'押し返した！　巨獣を隔離！':c.result==='loss'?'押し負けた！　残り時間 −'+PUSH_COST+'秒':
      !here?'接続広場で仲間に加勢しよう！':sec===0?'判定中…':vr?'トリガー連打で押し返せ！':`連続${PRESS}で押し返せ！`
    g.fillText(message,620,132,1152)
    // まん中から始まり、押すほど青緑が右へ伸びる
    const bar=c.result==='win'?1:c.result==='loss'?0:.5+.5*fraction-.3*Math.min(1,t/10)*(1-fraction)
    g.fillStyle=red;g.fillRect(44,202,1152,20);g.fillStyle=mint;g.fillRect(44,202,1152*bar,20)
    g.fillStyle='white';g.fillRect(40+1152*bar,193,8,38)
    cv.tex.needsUpdate=true
  })
  return <>
    <group name="raid-clash" ref={beams} visible={false}>
      <Beam ref={ally} color="#12cfff"/>
      <Beam ref={foe} color="#ff4a18"/>
      <Burst ref={hit} a="#1fd8ff" b="#ff5a1e"/>
    </group>
    <mesh name="raid-push-meter" ref={panel} renderOrder={9989} frustumCulled={false} visible={false}>
      <planeGeometry/>
      <meshBasicMaterial map={cv.tex} transparent depthTest={false} depthWrite={false} toneMapped={false}/>
    </mesh>
  </>
}
