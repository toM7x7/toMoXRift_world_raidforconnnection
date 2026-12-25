/**
 * 攻撃は入力時の足元と頭の水平方向で対象を確定。そこから3秒間、視線を外しても連撃。
 * まだ届かないときも3秒間は構えたままで、そのあいだに近づけば当たる。押したままなら続く。
 * 回復のみ仲間への視線を使う。ダメージは0.5秒ごとに自分の欄へ送る。
 */
import { support } from './support'
import { bindAttackInput, grip, usedForHelp } from './attackInput'
import { hand, swingHand } from './hand'
import { cue } from './sound'
import { forward, gapTo, HALF_ANGLE, horizontal, inSector } from './sector'
import { useFrame, useThree } from '@react-three/fiber'
import { useInstanceState, useUsers, type User } from '@xrift/world-components'
import { useEffect, useMemo, useRef } from 'react'
import { Vector3 } from 'three'
import { B, CARDS } from './content'
import { lab } from './debuffs'
import { raid } from './director'
import { live } from './engine'
import type { Room } from './layout'
import { answer, clearDive, eject, healBars, isDown, locked, me, say } from './player'
import { keyOpen, PUSH_INTERVAL, PUSH_MS, RULES, type KeyId } from './rules'
import { addDamage, report } from './sync'
import { breakOf, BREAK_MUL, partsLeft, type PartId } from './parts'
import { airOpen, packHits } from './air'

/** center は胴の中心、r は胴の太さ（射程は表面まで）、pos は魔法の演出が届く位置 */
export interface Target { key: KeyId; room: Room; pos: Vector3; center: Vector3; r: number }
export const targets = new Map<KeyId, Target>()
/** 部位の場所（姿の側が毎コマ書く）。攻撃は視線にいちばん近い部位へ入る */
export const spots = new Map<PartId, Vector3>()
export const aim = { gate: null as PartId | null, core: null as PartId | null }
/** 空での届く距離の倍率 */
export const AIR_REACH = 1
/** 空の敵の当たり（姿の側が毎コマ書く）。rack＝壊せるラックの番号、体は -1 */
export const airSpots: { at: Vector3; r: number; rack: number }[] = []
/** 空で自分が入れたダメージ（まとめ役へは packHits で送る） */
export const airMine = { fight: '', n: 0, r: [0, 0, 0] as [number, number, number], aim: -1 }
const seg = new Vector3()
/** 目から敵の表面までの近さと、正面かどうか（上下も数える） */
export function airReach(eye: Vector3, dir: Vector3) {
  let near = Infinity, facing = false
  for (const s of airSpots) {
    const d = seg.copy(s.at).sub(eye).length(), gap = Math.max(0, d - s.r)
    near = Math.min(near, gap)
    if (gap < 0.5 || seg.dot(dir) / (d || 1) > 0.5) facing = true
  }
  return { near, facing }
}
/** 検査用 */
export const combatProbe = { attacking: null as KeyId | null, healing: '' as string, dps: 0, clickUntil: 0, presses: 0 }

export const swing={serial:0,x:0,y:0,z:0,dx:0,dz:-1,reach:0,half:HALF_ANGLE,hit:false,color:'#ffffff',room:null as Room|null}
const heading=new Vector3(0,0,-1)
const self=()=>raid.present.find(p=>p.self)
export function attackFacing(key:'gate'|'core'){
  const p=self(),t=targets.get(key)
  return !!p && !!t && p.room===t.room && forward(p,heading,t.center)
}
export function attackDistance(key:'gate'|'core'){
  const p=self(),t=targets.get(key)
  return p && t && p.room===t.room?gapTo(p,t):Infinity
}
function reach(){
  return CARDS[me.card].reach
}

/** 振る音の高さ */
const SWISH={defense:.75,exec:1.35,remote:1.2,monitor:1.5,repair:.95,user:1.1}
/** 武器を手に持っているか：選んだあと・参加したあとと、戦っているあいだ */
export function carrying() {
  const { b } = raid
  if (isDown() || (b.clash && b.status === 'running' && raid.member)) return false
  if (b.status === 'running' && raid.member && live.zone !== 'lobby') return true
  return b.status !== 'running' && (hand.picked || !!lab.get().entry)
}
const healers = new Map<string, () => void>()

export function Combat() {
  const users = useUsers()
  const myId = users.localUser?.id ?? 'local'
  const [healN] = useInstanceState<number>(`raid:heal:${myId}:v1`, 0)
  const lastHealN = useRef<number | null>(null)
  // 自分の回復の欄が増えた分だけ体力を戻す（試合の頭の値は数えない）
  useEffect(() => {
    if (lastHealN.current !== null && healN > lastHealN.current) healBars(healN - lastHealN.current)
    lastHealN.current = healN
  }, [healN])
  return (
    <>
      <CombatLoop />
      {users.remoteUsers.map((u) => <HealSlot key={u.id} user={u} />)}
    </>
  )
}

function HealSlot({ user }: { user: User }) {
  const [, setN] = useInstanceState<number>(`raid:heal:${user.id}:v1`, 0)
  useEffect(() => {
    healers.set(user.id, () => setN((n) => (n ?? 0) + 1))
    return () => {
      healers.delete(user.id)
    }
  }, [user.id, setN])
  return null
}

function CombatLoop() {
  const { camera, gl } = useThree()
  const pending = useRef<Record<KeyId, number>>({ gate: 0, core: 0, eye: 0 })
  const onPart = useRef<{ key: KeyId; part: PartId; n: number }[]>([])
  const phase = useRef({ fight: '', act: 0 })
  const flushAt = useRef(0)
  const healAt = useRef(0)
  const tmp = useMemo(() => ({ eye: new Vector3(), dir: new Vector3(), to: new Vector3() }), [])
  const combo=useMemo(()=>new Set<KeyId>(),[])
  const intent=useRef<ReturnType<typeof strike>>(null)
  const look=useMemo(()=>({eye:new Vector3(),dir:new Vector3()}),[])
  const again=useRef(0)
  const press=useRef(()=>{})
  press.current=()=>{
    again.current=performance.now()+900
    // 届かなくても、押したら必ず振る
    if(!raid.b.clash && carrying() && swingHand(me.card))cue('swing',undefined,0,0,1,0,SWISH[me.card])
    const cam=gl.xr.isPresenting?gl.xr.getCamera():camera
    horizontal(cam,heading)
    cam.getWorldPosition(look.eye);cam.getWorldDirection(look.dir)
    intent.current=strike(look)
  }
  useEffect(()=>bindAttackInput(gl,()=>press.current()),[gl])
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1)
    const t = performance.now()
    const b = raid.b
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    horizontal(cam,heading)
    const shot=intent.current
    intent.current=null
    // 押したままなら、つづけて攻撃する（光の押し合いは連打のまま）
    if(grip.held && !b.clash && t>=again.current && raid.member && b.status==='running')press.current()
    const running = b.status === 'running' && raid.member && raid.now >= b.actStartS
    // 送信前に幕が変わると、半分の床で捨てたはずの攻撃が幕4に紛れ込む。
    if (phase.current.fight !== b.fight || phase.current.act !== b.act) {
      phase.current = { fight: b.fight, act: b.act }
      pending.current.gate = pending.current.core = 0
      onPart.current = []
      combo.clear()
      me.comboUntil = combatProbe.clickUntil = 0
    }

    // ── 体力の回復（攻撃を受けずに regenDelayMs たつと、regenEveryMs ごとに 1 本） ──
    if (running && !isDown() && me.bars < me.max && t - me.lastHurt > RULES.regenDelayMs && t - me.lastRegen > RULES.regenEveryMs) {
      me.lastRegen = t
      healBars(1)
    }
    // ── 内部層の残り時間（ガベージコレクション）と抜け殻 ──
    if (me.shell) {
      if (live.zone === 'inner' && raid.now > me.diveUntilS) eject('ガベージコレクションで内部層から回収された')
      else if (live.zone !== 'inner' && live.zone !== 'outside' && raid.now > me.diveUntilS - RULES.stayMs + 2000) clearDive()
    }
    if (!running || b.clash || isDown() || locked() || !lab.get().consent) {
      me.comboUntil = combatProbe.clickUntil = 0
      combatProbe.attacking = null
      combatProbe.healing = ''
      combatProbe.dps = 0
      return
    }
    const card = CARDS[me.card]
    const room = raid.myRoom
    if(shot && !usedForHelp(shot.at) && shot.fight===b.fight && shot.act===b.act && shot.room===room){
      combo.clear()
      for(const k of shot.chase)combo.add(k)
      const hit=shot.keys.length>0
      Object.assign(swing,{serial:swing.serial+1,room,x:shot.x,y:shot.y,z:shot.z,dx:shot.dx,dz:shot.dz,
        color:card.color,reach:shot.reach,hit})
      me.comboUntil=combatProbe.clickUntil=combo.size?shot.at+3000:0
      if(hit){
        combatProbe.presses++
        answer('命中！',500)
      }else answer(shot.facing?'届かない　あと '+shot.gap+'m 近づこう':'空振り　敵の方を向こう',1300)
    }
    cam.getWorldPosition(tmp.eye)
    cam.getWorldDirection(tmp.dir)

    // ── 部位：視線にいちばん近い、まだ壊れていない所 ──
    for (const key of ['gate', 'core'] as const) {
      let best: PartId | null = null, near = Infinity
      for (const id of partsLeft(b, key)) {
        const s = spots.get(id)
        if (!s) continue
        const a = tmp.to.copy(s).sub(tmp.eye).normalize().angleTo(tmp.dir)
        // いま当てている所を少しひいきして、境目で行ったり来たりしないようにする
        const k = id === aim[key] ? a - 0.04 : a
        if (k < near) { near = k; best = id }
      }
      aim[key] = best
    }

    // ── 空の敵 ──
    if (room === 'sky') {
      combatProbe.attacking = null
      combatProbe.dps = 0
      if (airMine.fight !== b.fight) Object.assign(airMine, { fight: b.fight, n: 0, r: [0, 0, 0] })
      let best = -1, near = 0.16
      for (const s of airSpots) {
        if (s.rack < 0) continue
        const d = tmp.to.copy(s.at).sub(tmp.eye).length(), a = tmp.to.normalize().angleTo(tmp.dir) - Math.atan2(s.r, d)
        const k = s.rack === airMine.aim ? a - 0.05 : a
        if (k < near) { near = k; best = s.rack }
      }
      airMine.aim = best
      if (t >= me.comboUntil) combo.clear()
      if (combo.size && keyOpen(b, 'gate', raid.left, raid.now) && airReach(tmp.eye, tmp.dir).near <= reach() * AIR_REACH) {
        const dps = card.dps * (airOpen(b, raid.now) ? BREAK_MUL : 1)
        // ラックをねらう間は、本体に入るのは半分
        airMine.n += dps * dt * (best >= 0 ? 0.5 : 1)
        if (best >= 0) airMine.r[best] += dps * dt
        combatProbe.attacking = 'gate'
        combatProbe.dps = dps
      }
      if (t - flushAt.current > 500 && airMine.n > 0) { flushAt.current = t; report('sky', packHits(b.fight, airMine.n, airMine.r)) }
    }

    // ── 攻撃 ──
    else {
    combatProbe.attacking = null
    combatProbe.dps = 0
    const p=self()
    if(t>=me.comboUntil)combo.clear()
    for(const k of combo){
      const tg=targets.get(k)
      if(!tg || !p || tg.room!==room || !keyOpen(b,k,raid.left,raid.now) || gapTo(p,tg)>reach()+1e-8)continue
      const layerMul = room === 'inner' ? B.layers.inner.dpsMul * card.innerMul : 1
      const dps = card.dps * layerMul * (support.active==='raika' ? 1.5 : 1) * (room !== 'meta' && room !== null && breakOf(b, room, raid.now) ? BREAK_MUL : 1)
      pending.current[tg.key] += dps * dt
      const part = tg.key === 'eye' ? null : aim[tg.key]
      if (part) {
        const e = onPart.current.find((q) => q.part === part)
        if (e) e.n += dps * dt
        else onPart.current.push({ key: tg.key, part, n: dps * dt })
      }
      combatProbe.attacking ??= tg.key
      combatProbe.dps += dps
    }
    if (t - flushAt.current > 500) {
      flushAt.current = t
      for (const k of ['gate', 'core'] as KeyId[]) {
        if (pending.current[k] > 0) {
          let rest = pending.current[k]
          for (const e of onPart.current) if (e.key === k) { addDamage(b.fight, k, e.n, e.part); rest -= e.n }
          if (rest > 1e-9) addDamage(b.fight, k, rest)
          onPart.current = onPart.current.filter((e) => e.key !== k)
          pending.current[k] = 0
        }
      }
    }
    }

    // ── 回復（仲間を見つめる） ──
    combatProbe.healing = ''
    if (card.heal) {
      const h = card.heal
      let best: { id: string; ang: number } | null = null
      for (const p of raid.everyone) {
        if (p.self || p.room !== room || !b.members.includes(p.id)) continue
        tmp.to.set(p.x, p.y + 1.2, p.z).sub(tmp.eye)
        if (tmp.to.length() > h.range) continue
        const ang = tmp.to.normalize().angleTo(tmp.dir)
        if (ang <= (h.cone * Math.PI) / 180 && (!best || ang < best.ang)) best = { id: p.id, ang }
      }
      if (best) {
        combatProbe.healing = best.id
        if (t - healAt.current > h.everyMs) {
          healAt.current = t
          healers.get(best.id)?.()
          say('体力を送っている', 600)
        }
      }
    }
  })
  return null
}

const push={fight:'',n:0,last:-Infinity}
export const localPush = () => push.fight===raid.b.fight ? push.n : 0

/** 連撃を予約するのは実際に範囲にいた敵だけ。光の押し合いは別の入力フェーズ。 */
function strike(look:{eye:Vector3;dir:Vector3}){
  const b=raid.b,now=raid.now,p=self()
  if(!lab.get().consent || !raid.member || b.status!=='running' || now<b.actStartS || isDown() || !p || !p.room || p.room!==raid.myRoom)return null
  const c=b.clash
  if(c){
    if(p.room!=='arena'||c.result||now<c.start||now>=c.start+PUSH_MS)return null
    if(push.fight!==b.fight)Object.assign(push,{fight:b.fight,n:0,last:-Infinity})
    if(now-push.last<PUSH_INTERVAL)return null
    push.last=now
    push.n=Math.min(c.goal,Math.max(push.n,c.hits[raid.myId]??0)+1)
    report('push:'+b.fight,push.n)
    return null
  }
  if(p.room==='sky'){
    if(!keyOpen(b,'gate',raid.left,now)){
      if(b.air?.phase && now>=b.air.phaseAt && !b.air.result)answer('シールドで届かない　輪をくぐろう',900)
      return null
    }
    if(locked())return null
    const {near,facing}=airReach(look.eye,look.dir),r=reach()*AIR_REACH,keys:KeyId[]=near<=r&&facing?['gate']:[],chase:KeyId[]=facing?['gate']:[]
    return {at:performance.now(),fight:b.fight,act:b.act,room:p.room,x:p.x,y:p.y+.95,z:p.z,dx:heading.x,dz:heading.z,reach:Math.min(r,9),keys,chase,facing,gap:Math.ceil(near-r)}
  }
  const eligible=[...targets.values()].filter(t=>t.room===p.room && keyOpen(b,t.key,raid.left,now))
  if(!eligible.length)return null
  if(locked()){
    answer('攻撃停止中　あと '+Math.ceil((me.lockUntil-performance.now())/1000)+'秒',700)
    return null
  }
  const r=reach()
  const keys=inSector(p,heading,r,eligible).map(t=>t.key)
  const facing=eligible.filter(t=>forward(p,heading,t.center))
  const gap=facing.length?Math.ceil(Math.min(...facing.map(t=>gapTo(p,t)))-r):0
  return {at:performance.now(),fight:b.fight,act:b.act,room:p.room,x:p.x,y:0,z:p.z,dx:heading.x,dz:heading.z,
    reach:r,keys,chase:facing.map(t=>t.key),facing:!!facing.length,gap}
}
