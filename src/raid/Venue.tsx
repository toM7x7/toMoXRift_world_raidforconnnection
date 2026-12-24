import { Only, Rise, Sink } from './Sink'
import { RoomAtmosphere } from './RoomAtmosphere'
import { WorldGraph } from './WorldGraph'
import { WorldPortals } from './WorldPortals'
import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, type Group, type Mesh, type MeshBasicMaterial } from 'three'
import { TURN, turnT } from './fx'
import { FONT } from './text'
import { ARENA, GLASS_HALF, INNER, LOBBY, META } from './layout'
import { raid } from './director'
import { type KeyId } from './rules'
import { Blocks, face, rng, Sign, type Block, type Paint, type as label, useArtwork } from './Architecture'

type Bounds = typeof ARENA
const ice = '#89fff4', cream = '#ffdc98', violet = '#b69bff', navy = '#101e37'
const tau = Math.PI * 2

// 表示床は厚みゼロの塗装。壁・歩ける面・物理ボディの位置は Hall と共有する。
function deck(b: Bounds, key: KeyId | 'lobby'): Paint {
  return (g,w,h) => {
    const sx=w/(b.x1-b.x0), sy=h/(b.z1-b.z0)
    const rnd = rng(302)
    const inner = key==='core', arena=key==='gate'
    const accent = inner ? violet : key === 'eye' ? '#ffbd71' : ice
    g.fillStyle=inner?'#180e34':key==='eye'?'#27212b':arena?'#0e1c3a':'#14223e'
    g.fillRect(0,0,w,h)
    if(arena || key==='lobby'){
      // 仮想空間のセル。六角形の隅を少しだけ光らせる。
      const s=sx*.58
      for(let i=-1;i<w/(s*1.5)+2;i++)for(let j=-1;j<h/(s*1.732)+2;j++){
        const x=i*s*1.5, y=(j+(i%2)/2)*s*1.732
        g.beginPath()
        for(let k=0;k<6;k++)g.lineTo(x+Math.cos(k*tau/6)*(s-1),y+Math.sin(k*tau/6)*(s-1))
        g.closePath()
        g.fillStyle='rgba(88,134,203,'+(.04+rnd()*.115)+')';g.fill()
        g.strokeStyle='#2d4d76';g.lineWidth=1.3;g.stroke()
        g.fillStyle='#5392b570';g.fillRect(x+s-2,y-2,4,4)
      }
      if(arena){
        for(const [i,name] of ['A','B','C'].entries()){
          const x=w/2+(i-1)*9*sx, col=[ice,'#77bbff',violet][i]
          g.fillStyle=col+'0c'
          g.fillRect(i===0?0:i===1?10*sx:18*sx,0,(i===1?8:10)*sx,h)
          for(const z of i===1?[-5,5.2,10]:[-5,2,9]){
            const y=(z-b.z0)*sy
            const aura=g.createRadialGradient(x,y,0,x,y,4.1*sx)
            aura.addColorStop(0,col+'34');aura.addColorStop(1,col+'00')
            g.fillStyle=aura;g.fillRect(x-4*sx,y-4*sx,8*sx,8*sx)
            for(let j=0;j<6;j++){
              g.beginPath();g.arc(x,y,sx*1.32,tau*j/6+.09,tau*(j+1)/6-.09)
              g.lineWidth=3;g.strokeStyle=col+'94';g.stroke()
            }
            label(g,name,x,y-sx*.13,sx*1.39,col+'dc')
            label(g,'INSTANCE',x,y+sx*.68,sx*.24,col+'da')
          }
        }
        // 実際のインスタンス境界 x = ±4 m
        for(const offset of [-4,4]) {
          const x=w/2+offset*sx
          g.fillStyle='#7ee6ff9c'
          for(let k=0;k<h;k+=sy*.66) {
            g.save();g.translate(x,k);g.rotate(Math.PI/4);g.fillRect(-3,-3,6,6);g.restore()
          }
        }
      } else {
        for(let i=0;i<4;i++){
          g.beginPath();g.arc(w/2,h*.76,sx*(2.5+i*.34),0,tau)
          g.lineWidth=i===1?6:1;g.strokeStyle=ice+'77';g.stroke()
        }
      }
    } else {
      g.strokeStyle=inner?'#603f97':'#655044'
      for(let x=0;x<w-1;x+=sx)for(let y=0;y<h-1;y+=sy) {
        g.strokeRect(x,y,sx,sy)
        if (!inner) {
          g.fillStyle = '#352c30'
          g.fillRect(x+3,y+3,sx-6,sy-6)
          g.fillStyle = '#977359'
          g.fillRect(x+5,y+5,3,3)
          g.fillRect(x+sx-8,y+sy-8,3,3)
        }
      }
      if(!inner) {
        // 操作卓の足元で止める細い真鍮の埋め込み。発光する床ギミックより暗くする。
        for(const col of [4,9]){
          g.fillStyle='#916033'
          g.fillRect(col*sx-3,4.45*sy,6,5.62*sy)
          g.fillStyle='#c89260'
          for(let k=0;k<11;k++)g.fillRect(col*sx-11,(4.5+k*.5)*sy,22,2)
        }
      }
    }
    if (inner) {
      g.lineWidth=2
      for(let k=0;k<65;k++){
        const x=Math.floor(rnd()*24)*sx, y=Math.floor(rnd()*24)*sy
        g.strokeStyle=k%3?'#8f68fc87':'#49ffff7a'
        g.beginPath(); g.moveTo(x,y); g.lineTo(x+sx,y+sy); g.lineTo(x+sx*3,y+sy); g.stroke()
        g.fillStyle=violet; g.fillRect(x-2,y-2,4,4)
      }
    }
    // 柱の落ち影・側面の間接光は床に焼き込む。
    for(let i=0;i<4;i++){
      g.save()
      g.translate(w/2,h/2); g.rotate(Math.PI*i/2)
      const span=i%2?h:w, z=-(i%2?w:h)/2
      const grad=g.createLinearGradient(0,z,0,z+sx*3)
      grad.addColorStop(0,key==='eye'?'#100c16ed':'#020a1eeb'); grad.addColorStop(1,'#020a1e00')
      g.fillStyle=grad; g.fillRect(-span/2,z,span,sx*3)
      for(let j=0;j<6;j++){
        const x=span*((j+.5)/6-.5)
        const beam=g.createRadialGradient(x,z,0,x,z,sx*2.1)
        beam.addColorStop(0,accent+'60'); beam.addColorStop(1,accent+'00')
        g.fillStyle=beam; g.fillRect(x-sx*2.1,z,sx*4.2,sx*2.1)
      }
      g.restore()
    }
  }
}

function Deck({ b, circuit }: { b: Bounds; circuit: KeyId | 'lobby' }) {
  const paint=useMemo(()=>deck(b,circuit),[b,circuit])
  const map=useArtwork(paint,b===ARENA?1792:1024,b===ARENA?1920:1024)
  return <mesh position={[(b.x0+b.x1)/2,.002,(b.z0+b.z1)/2]} rotation-x={-Math.PI/2}>
    <planeGeometry args={[b.x1-b.x0,b.z1-b.z0]}/>
    <meshBasicMaterial map={map} toneMapped={false}/>
  </mesh>
}

/** 受付AI が本性を出してから、広場の鍵を取り返すまで */
const taken=()=>{const b=raid.b;return b.status==='lost'||(b.status==='running'&&b.act>1&&!b.done.gate&&(turnT()??1e9)>=TURN.reveal)}
const RED=new Color('#ff3b4d')

function Rim({ b, id, color }: { b: Bounds; id: KeyId; color: string }) {
  const fill=useRef<Group>(null)
  const restored=useRef<Group>(null)
  const len=b.z1-b.z0-.6, base=useMemo(()=>new Color(color),[color])
  useFrame((_,dt)=>{
    if(id==='gate'){const to=taken()?RED:base;for(const m of fill.current!.children)((m as Mesh).material as MeshBasicMaterial).color.lerp(to,Math.min(1,dt*4))}
    const t = raid.b.status==='idle'?1:Math.max(0,Math.min(1,raid.left[id]/Math.max(.001,raid.b.keyMax[id])))
    fill.current!.scale.z=Math.max(.0001,t)
    restored.current!.visible=raid.b.done[id]
  })
  return <group position={[(b.x0+b.x1)/2,.009,b.z0+.3]}>
    {[false,true].map(ok=><group key={String(ok)} ref={ok?restored:fill} visible={!ok}>
      {[-1,1].map(side=><mesh key={side} position={[side*((b.x1-b.x0)/2-.35),0,len/2]}>
        <boxGeometry args={[.11,.008,len]}/><meshBasicMaterial color={ok?'#58ff92':color} toneMapped={false}/>
      </mesh>)}
    </group>)}
  </group>
}

const zoneArt=(name:string,accent:string):Paint=>(g,w,h)=>{
  const bg=g.createLinearGradient(0,0,w,h)
  bg.addColorStop(0,'#173464');bg.addColorStop(1,'#0b132a')
  g.fillStyle=bg;g.fillRect(0,0,w,h)
  g.fillStyle=accent;g.fillRect(0,0,9,h)
  for(let j=0;j<3;j++)g.fillRect(w-96+j*22,52-j*10,13,19+j*10)
  label(g,name,w*.47,h*.4,h*.66,accent)
  label(g,'I N S T A N C E',w*.48,h*.84,h*.115,'#d8edff')
}
function InstanceSigns(){
  const panels=useMemo(()=>[zoneArt('A',ice),zoneArt('B','#7ccaff'),zoneArt('C',violet),zoneArt('A','#ff5a62'),zoneArt('C','#ff5a62')],[])
  const a=useArtwork(panels[0],512,384), b=useArtwork(panels[1],512,384),c=useArtwork(panels[2],512,384)
  const ra=useArtwork(panels[3],512,384), rc=useArtwork(panels[4],512,384)
  const calm=useRef<Group>(null), red=useRef<Group>(null)
  useFrame(()=>{const t=taken();red.current!.visible=t;calm.current!.visible=!t})
  return <>
  {/* 奥の壁の A・C は、乗っ取られているあいだ赤くなる */}
  <Sink depth={5}>
    <group ref={calm}>{[a,c].map((map,i)=><Sign key={i} at={[(i*2-1)*9,2.1,-15.934]} size={[3.6,2.7]} map={map}/>)}</group>
    <group ref={red} visible={false}>{[ra,rc].map((map,i)=><Sign key={i} at={[(i*2-1)*9,2.1,-15.934]} size={[3.6,2.7]} map={map}/>)}</group>
    <Sign at={[0,2.1,-15.934]} size={[3.6,2.7]} map={b}/>
  </Sink>
  {[a,b,c].map((map,i)=><group key={i}>
    {i!==1 && <Sign at={[(i-1)*9,2.1,13.93]} size={[2.8,2.1]} map={map} yaw={Math.PI}/>}
  </group>)}</>
}

function cladding(b:Bounds,accent:string, height:number, count:number, open=false) {
  const s:Block[]=[]
  for(let side=0;side<4;side++){
    const horizontal=side%2===0
    const len=horizontal?b.x1-b.x0:b.z1-b.z0
    const seg=len/count
    const x=side===1?b.x1:side===3?b.x0:(b.x0+b.x1)/2
    const z=side===0?b.z0:side===2?b.z1:(b.z0+b.z1)/2
    const put=(t:number,y:number,p:number,w:number,h:number,d:number,c:string)=>side===0 && open && Math.abs(t)<GLASS_HALF+.3 && y>.7 && y<3.8 ? 0 : s.push([x+(horizontal?t:side===1?-p:p),y,z+(horizontal?side===0?p:-p:t),horizontal?w:d,h,horizontal?d:w,c])
    put(0,.36,.015,len,.58,.04,'#263a53')
    put(0,.67,.038,len,.04,.02,accent)
    put(0,3.91,0,len,.25,.32,'#31456a')
    put(0,4,.17,len,.066,.035,accent)
    for(let i=0;i<count;i++){
      const t=-len/2+(i+.5)*seg
      put(t,2.28,.018,seg-.22,2.86,.03,navy)
      put(t,2.24,.04,seg-.4,2.58,.02,i%2?'#293854':'#243752')
      for(const j of [0,1,2,3])put(t,1.2+j*.15,.055,seg*.55,.075,.01,'#112139')
      put(t,3.25,.052,seg*.48,.11,.02,accent)
      put(t-seg/2,height/2,-.08,.33,height,.34,'#3b5373')
      put(t-seg/2,2.55,.093,.08,2.5,.023,'#8097ac')
    }
  }
  return s
}

/** wall：ステージが変わるとき沈む側（北・東・西）。それ以外は観戦席の化粧と大板の枠 */
function hub(part:'fix'|'low'|'screen'){
  const fix:Block[]=[],low:Block[]=[],screen:Block[]=[]
  let s=fix
  // 観戦席を広場側から見た面。軒の光・看板の枠・柱の化粧
  s.push([0,4.3,13.08,20.3,.46,.1,'#1d3157'],[0,4.55,13.05,20.3,.05,.12,ice],[0,4.07,13.05,20.3,.04,.12,violet],
    [0,6.84,13.12,20.2,.07,.12,'#7fa8e6'],[0,3.99,13.6,20,.05,1.1,'#111e3a'])
  for(let i=-4;i<5;i++)s.push([i*2.25,3.955,13.6,1.2,.03,.16,'#d9f2ff'])
  for(const side of [-1,1])for(let i=0;i<6;i++)s.push([side*(7+i*.52),2,13.86,.06,3.7,.05,i%2?'#2c4a7c':'#3f66a6'])
  // 配信モニターを細い導光板で囲う。前面は z=-15.76。
  screen.push([0,12.6,-16.22,15.7,4.14,.75,navy])
  for (const side of [-1,1]){
    const accent=side===-1?ice:violet
    s=screen
    s.push([7.78*side,12.6,-15.79,.075,4.05,.06,accent],
      [0,12.6+side*2,-15.79,15.51,.045,.06,accent])
    s=low
    s.push([side*14,2,-1,.04,3.9,30,'#0c1937'],[side*13.95,3.9,-1,.1,.085,30,accent],
      [side*13.95,.33,-1,.1,.1,30,accent])
    for(const i of [20,30,40,50]){
      const z=-15.75+i*.5
      s.push([side*14.25,4,z,.45,8,.38,'#172959'],[side*14.03,5.8,z,.04,4.4,.12,accent])
    }
    const z=side===1?13.95:-15.95
    s=side===1?fix:low
    for(const y of [.22,3.96])s.push([0,y,z,28,.075,.05,'#6ba4dd'])
    for(let i=-14;i<15;i++){
      if(side===1 && Math.abs(i)<=GLASS_HALF)continue
      s.push([i,2,z,.024,3.82,.018,'#284878'])
      for(let j=0;j<4;j++)s.push([i,j+.55,z,.086,.086,.03,'#4c8fd5',Math.PI*.25])
    }
  }
  return {fix,low,screen}[part]
}

const lobbySign:Paint=(g,w,h)=>{
  const bg=g.createLinearGradient(0,0,w,h)
  bg.addColorStop(0,'#112549');bg.addColorStop(1,'#251646')
  g.fillStyle=bg;g.fillRect(0,0,w,h)
  face(g,147,h/2,200)
  label(g,'XRift',293,h*.49,104,'#ffffff','left')
  label(g,'接続障害レイド',641,h*.49,79,ice,'left')
  label(g,'非公式',w-130,h*.35,46,cream)
  label(g,'α版 ver0.01',w-130,h*.65,36,'#ffffff')
}
/** 入口側の壁いっぱいの題字。集合写真の背景にもなる */
const titleWall:Paint=(g,w,h)=>{
  const bg=g.createLinearGradient(0,0,w,h)
  bg.addColorStop(0,'#0e2147');bg.addColorStop(.55,'#1a1c4c');bg.addColorStop(1,'#3a1440')
  g.fillStyle=bg;g.fillRect(0,0,w,h)
  // 途切れた接続の線
  for(let i=0;i<34;i++){
    const y=h*(.06+.028*i), cut=w*(.3+.42*Math.abs(Math.sin(i*2.7))), gap=30+90*Math.abs(Math.sin(i*5.1))
    g.lineWidth=2+3*Math.abs(Math.sin(i*1.9))
    g.strokeStyle='rgba(98,214,255,.2)';g.beginPath();g.moveTo(0,y);g.lineTo(cut,y);g.stroke()
    g.strokeStyle='rgba(255,98,128,.24)';g.beginPath();g.moveTo(cut+gap,y+7*Math.sin(i));g.lineTo(w,y+7*Math.sin(i));g.stroke()
  }
  g.textBaseline='middle';g.textAlign='left'
  const word=(t:string,x:number,y:number,size:number,fill:string|CanvasGradient,sp=0)=>{
    g.font='900 '+size+'px '+FONT
    for(const c of t){g.shadowColor='rgba(3,8,28,.9)';g.shadowBlur=0;g.shadowOffsetX=9;g.shadowOffsetY=9;g.fillStyle=fill;g.fillText(c,x,y);x+=g.measureText(c).width+sp}
    g.shadowOffsetX=g.shadowOffsetY=0;g.shadowColor='transparent'
    return x
  }
  word('XRift',118,h*.22,104,'#ffffff')
  g.font='bold 50px '+FONT;g.fillStyle='#ffcb71';g.fillText('非公式ジョークレイド',442,h*.225)
  g.fillStyle='#ffffff';g.fillText('α版 ver0.01',w-430,h*.225)
  // 「障害」だけ赤くずらす
  let x=word('接続',104,h*.58,284,'#8ff3ff',-6)
  x=word('障害',x+4,h*.6,284,'#ff6d72',-6)
  word('レイド',x+8,h*.58,256,'#ffffff',-24)
}
function TitleWall(){
  const map=useArtwork(titleWall,2048,640)
  return <group position={[0,2.42,23.62]} rotation-y={Math.PI}>
    <Blocks parts={[[0,0,-.05,9.9,3.2,.12,'#33486f'],[0,1.63,.03,9.9,.06,.1,ice],[0,-1.63,.03,9.9,.06,.1,violet]]}/>
    <mesh position-z={.02}><planeGeometry args={[9.7,3.03]}/><meshBasicMaterial map={map} toneMapped={false}/></mesh>
  </group>
}
function Login(){
  const map=useArtwork(lobbySign,1536,256)
  const lobby=useMemo<Block[]>(()=>{
    const s=cladding(LOBBY,ice,4,6,true)
    s.push([0,4.76,16.23,10.4,1.79,.26,navy],[0,5.63,16.4,10.4,.068,.05,ice],[0,3.89,16.4,10.4,.068,.05,violet])
    // 観戦席の床下。黒い帯に見えないよう、軒天と間接照明を張る
    s.push([0,4.15,15.25,15.9,.05,2.3,'#22365c'],[0,4.11,16.2,15.9,.06,.1,ice],[0,4.11,14.35,15.9,.04,.05,'#5f86c4'])
    for(let i=-3;i<4;i++)s.push([i*2.2,4.11,15.25,.9,.03,.24,'#d9f2ff'],[i*2.2+1.1,4.115,15.25,.05,.04,2.1,'#14233f'])
    for(const side of [-1,1])for(let i=0;i<6;i++){
      s.push([side*7.94,3.3,14.55+i*1.8,.07,5.85,.21,'#273466'],
        [side*7.9,4.8,14.55+i*1.8,.06,2.86,.065,side===1?violet:ice])
    }
    return s
  },[])
  return <><TitleWall/><Blocks parts={lobby}/><Sign at={[0,4.76,16.44]} size={[10.2,1.7]} map={map}/></>
}

/** ロビーと広場の間。当たりは壁のまま、見た目は細い枠とガラス */
const glassArt:Paint=(g,w,h)=>{
  g.clearRect(0,0,w,h)
  g.fillStyle='rgba(120,190,255,.05)';g.fillRect(0,0,w,h)
  // 斜めの映り込み。はっきりした帯を 2 組だけ
  for(const [x,b,a] of [[.1,.05,.1],[.17,.015,.08],[.7,.075,.08],[.8,.02,.06]]){
    g.beginPath();g.moveTo(w*x,h);g.lineTo(w*(x+b),h);g.lineTo(w*(x+b)+h*.5,0);g.lineTo(w*x+h*.5,0);g.closePath()
    const k=g.createLinearGradient(0,0,0,h);k.addColorStop(0,'rgba(210,235,255,'+a+')');k.addColorStop(1,'rgba(210,235,255,0)')
    g.fillStyle=k;g.fill()
  }
}
function Partition(){
  const map=useArtwork(glassArt,1024,320)
  const frame=useMemo<Block[]>(()=>{
    const s:Block[]=[],W=GLASS_HALF
    s.push([0,.36,14,W*2,.72,.34,'#1b2c4d'],[0,.74,14,W*2,.05,.42,ice],[0,3.93,14,W*2,.16,.4,'#2c426b'],[0,3.83,14,W*2,.035,.44,ice])
    for(const x of [-W,-W/2,W/2,W])s.push([x,2.3,14,.11,3.1,.3,'#31486f'],[x,2.3,14.17,.03,3.05,.02,'#8fc7ff'],[x,2.3,13.83,.03,3.05,.02,'#8fc7ff'])
    return s
  },[])
  return <>
    <Blocks parts={frame}/>
    <mesh position={[0,2.3,14.08]}><planeGeometry args={[GLASS_HALF*2,3.1]}/><meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false}/></mesh>
  </>
}

export function Venue(){
  const arena=useMemo(()=>[hub('fix'),hub('low'),hub('screen')],[])
  return <>
    <Sink depth={34} keepVoid><WorldGraph/></Sink><Sink depth={16}><WorldPortals/></Sink>
    <Deck b={ARENA} circuit="gate"/><Deck b={LOBBY} circuit="lobby"/>
    <Only room="inner"><Deck b={INNER} circuit="core"/><Rim b={INNER} id="core" color={violet}/></Only><Only room="meta"><Deck b={META} circuit="eye"/><Rim b={META} id="eye" color="#ffb550"/></Only>
    <Sink depth={.2}><Rim b={ARENA} id="gate" color={ice}/></Sink>
    <Blocks parts={arena[0]}/><Rise><Blocks parts={arena[2]}/></Rise><Sink depth={9}><Blocks parts={arena[1]}/></Sink>
    <InstanceSigns/><Login/><Partition/><RoomAtmosphere/>
  </>
}
