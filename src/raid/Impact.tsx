/**
 * 個人の命中量は送信前に加算された自分の記録、ゲージは参加者全員の残りHP。
 * 体力は盾・支援・上限を適用したあとの増減を観察する。ここからゲーム状態には書き込まない。
 */
import { inClash } from './Clash'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { MathUtils, Quaternion, Vector3, type Group, type Mesh, type MeshBasicMaterial, type PlaneGeometry } from 'three'
import { aim, airMine, targets } from './combat'
import { airFloor, airLeft, rackLeft, RACK_NAME } from './air'
import { partName, type PartId } from './parts'
import { speciesOf } from './species'
import { lab } from './debuffs'
import { raid } from './director'
import { EYE_AT, type Room } from './layout'
import { me } from './player'
import { keyFloor, keyOpen, type KeyId } from './rules'
import { myDamage } from './sync'
import { FONT, makeCanvas } from './text'
import { barsProbe, STRIP_FOOT } from './Bars'
import { TOUCH } from './attackInput'
import { fit, screenOf } from './screen'

const KEY: Record<Room, KeyId> = { arena: 'gate', inner: 'core', meta: 'eye', sky: 'gate' }
const COLOR: Record<KeyId, string> = { gate: '#ff9657', core: '#df9dff', eye: '#6cffdf' }
const NAME: Record<KeyId, string> = { gate: '受付系', core: '審判官', eye: '監視系' }
const clamp = MathUtils.clamp
const digits = (n: number) => n < .05 ? '<0.1' : String(n < 10 ? Math.round(n * 10) / 10 : Math.round(n))
const noPick = () => {}
type Sheet = ReturnType<typeof makeCanvas>
type Panel = Mesh<PlaneGeometry, MeshBasicMaterial>

export const impactProbe = {
  target: null as KeyId | null, hp: 0, max: 0,
  damage: 0, hits: 0, hitVisible: false,
  barsDelta: 0, barEvents: 0, barsVisible: false,
}

/** 吹き出しとHUDの間に収まる、小さなゲージ。白い目盛りは前半の停止位置。 */
function gauge({ g, tex }: Sheet, key: KeyId, beast: boolean, fraction: number, floor: number, part: string, rest: number, sky?: string) {
  const color = COLOR[key]
  g.clearRect(0,0,512,172)
  g.beginPath()
  g.moveTo(5,4)
  g.lineTo(504,4)
  g.lineTo(504,76)
  g.lineTo(478,102)
  g.lineTo(5,102)
  g.closePath()
  g.fillStyle = 'rgba(5,14,31,.9)'
  g.fill()
  g.strokeStyle = '#a0d3e480'
  g.lineWidth = 3
  g.stroke()
  g.fillStyle = color
  g.fillRect(6,5,9,96)
  g.font = 'bold 43px ' + FONT
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.fillStyle = '#f1faff'
  g.fillText(sky ? (sky === 'whale' ? 'くじら' : 'nez-awas') : beast ? '巨獣' : NAME[key],33,39)
  g.textAlign = 'right'
  g.fillStyle = color
  g.fillText(Math.ceil(fraction * 100) + '%',474,39)
  g.fillStyle = '#3c4859'
  g.fillRect(32,71,446,17)
  g.fillStyle = color
  g.fillRect(32,71,446*fraction,17)
  if (floor > 0 && floor < 1) {
    g.fillStyle = '#ffffff'
    g.fillRect(30+446*floor,64,5,31)
  }
  // いま当てている部位と、その残り
  if (part) {
    g.fillStyle = 'rgba(5,14,31,.9)'
    g.beginPath(); g.roundRect(5,110,460,58,10); g.fill()
    g.textAlign = 'left'
    g.font = 'bold 43px ' + FONT
    g.fillStyle = '#ffe9a8'
    g.fillText(part,24,141,196)
    g.fillStyle = '#3c4859'
    g.fillRect(228,128,218,24)
    g.fillStyle = '#ffd45a'
    g.fillRect(228,128,218*rest,24)
  }
  tex.needsUpdate = true
}

function hitNumber({ g, tex }: Sheet, amount: number) {
  g.clearRect(0,0,280,128)
  const label = '−' + digits(amount)
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  g.font = 'italic 900 99px Arial, sans-serif'
  g.lineJoin = 'round'
  g.strokeStyle = '#201127'
  g.lineWidth = 21
  g.strokeText(label,136,68,240)
  g.strokeStyle = '#f38b34'
  g.lineWidth = 8
  g.strokeText(label,136,65,240)
  g.fillStyle = '#fff9cc'
  g.fillText(label,136,65,240)
  tex.needsUpdate = true
}

function notification({ g, tex }: Sheet, amount: number) {
  const heal = amount > 0
  const ink = heal ? '#6bffdb' : '#ff9477'
  g.clearRect(0,0,392,112)
  g.fillStyle = 'rgba(6,16,31,.91)'
  g.fillRect(4,6,384,100)
  g.fillStyle = ink
  g.fillRect(4,6,10,100)
  for (let i=0; i<3; i++) {
    const height = 18 + i*16
    g.fillRect(33+i*14,82-height,9,height)
  }
  g.textBaseline = 'middle'
  g.fillStyle = '#f7faff'
  g.font = 'bold 48px ' + FONT
  g.textAlign = 'left'
  g.fillText('体力',88,57)
  g.fillStyle = ink
  g.font = 'bold 72px Arial, sans-serif'
  g.textAlign = 'right'
  g.fillText((heal ? '+' : '−') + digits(Math.abs(amount)),369,59,166)
  tex.needsUpdate = true
}

function effects() {
  const spark = makeCanvas(256,256)
  const edge = makeCanvas(128,256)
  // 中心は透明にして、胸の弱点を連撃中も隠さない。
  const s = spark.g
  s.translate(128,128)
  for (let i=0; i<15; i++) {
    s.rotate(2*Math.PI/15)
    const size = (i*7)%11
    s.beginPath()
    s.moveTo(27+size,0)
    s.lineTo(46+size,4)
    s.lineTo(74+size*5,0)
    s.lineTo(50+size,-4)
    s.closePath()
    s.fillStyle = i%2 ? '#ff9c35' : '#fffdd3'
    s.fill()
    if (i%3===0) s.fillRect(92,12,7,7)
  }
  const e = edge.g
  const fade = e.createLinearGradient(0,0,128,0)
  fade.addColorStop(0,'rgba(255,255,255,.71)')
  fade.addColorStop(.23,'rgba(255,255,255,.25)')
  fade.addColorStop(1,'rgba(255,255,255,0)')
  e.fillStyle = fade
  e.fillRect(0,0,128,256)
  e.strokeStyle = '#ffffff'
  e.lineWidth = 4
  for (const y of [108,128,148]) {
    e.beginPath()
    e.moveTo(6,y-8)
    e.lineTo(18,y)
    e.lineTo(6,y+8)
    e.stroke()
  }
  return { spark, edge, hp: makeCanvas(512,172), hit: makeCanvas(280,128), bars: makeCanvas(392,112) }
}

function Plane({ sheet }: { sheet: Sheet }) {
  return <>
    <planeGeometry />
    <meshBasicMaterial map={sheet.tex} transparent depthTest={false} depthWrite={false} toneMapped={false} />
  </>
}

export function Impact() {
  const root = useRef<Group>(null)
  const enemy = useRef<Group>(null)
  const hp = useRef<Panel>(null)
  const hit = useRef<Panel>(null)
  const spark = useRef<Panel>(null)
  const self = useRef<Group>(null)
  const bars = useRef<Panel>(null)
  const left = useRef<Panel>(null)
  const right = useRef<Panel>(null)
  const art = useMemo(effects,[])
  useEffect(() => () => {
    for (const sheet of Object.values(art)) sheet.tex.dispose()
  },[art])

  const state = useMemo(() => ({
    eye: new Vector3(), point: new Vector3(), q: new Quaternion(), inverse: new Quaternion(),
    fight: '', key: null as KeyId | null, act: 0, amount: 0, hp: 0, drawn: '',
    card: me.card, bars: me.bars, hitAt: -Infinity, barsAt: -Infinity,
  }), [])

  useFrame(({ gl, camera, clock, size }) => {
    const b = raid.b
    const t = clock.elapsedTime
    const s = state
    const scene = root.current!
    const probe = impactProbe
    probe.target = null
    probe.hp = probe.max = 0
    probe.hitVisible = probe.barsVisible = false
    const start = s.fight !== b.fight
    if (start) {
      s.fight = b.fight
      probe.damage = probe.hits = probe.barsDelta = probe.barEvents = 0
      s.key = null
      s.barsAt = -Infinity
    }
    scene.visible = b.status === 'running' && raid.member && lab.get().consent && lab.get().active?.kind !== 'loading'
    if (!scene.visible) {
      s.bars = me.bars
      s.key = null
      s.barsAt = -Infinity
      return
    }
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    cam.getWorldPosition(s.eye)
    cam.getWorldQuaternion(s.q)
    scene.position.copy(s.eye)
    scene.quaternion.copy(s.q)
    // 表示だけをカメラ座標へ。カメラ・シーンの親子関係や描画フックには触らない。
    const xr = gl.xr.isPresenting
    const halfY = xr ? .66 : 1 / Math.abs(camera.projectionMatrix.elements[5])
    const halfX = xr ? .75 : 1 / Math.abs(camera.projectionMatrix.elements[0])
    const aspect = halfX / halfY
    // スマホ：操作の部品をよけた置き場所。1px は、この群の中で 2/H
    const phone = TOUCH && !xr ? screenOf(size) : null, px = phone ? 2 / phone.H : 0

    // 体力は視界の左。上限・カード変更・入場時の初期化は回復として扱わない。
    const change = Math.round((me.bars - s.bars) * 10) / 10
    if (change && !start && s.card === me.card && raid.now >= b.startS) {
      probe.barsDelta = change
      probe.barEvents++
      notification(art.bars,change)
      const ink = change > 0 ? '#41feca' : '#ff4725'
      left.current!.material.color.set(ink)
      right.current!.material.color.set(ink)
      s.barsAt = t
    }
    s.bars = me.bars
    s.card = me.card
    const age = t - s.barsAt
    // 大きな見出しと重なる縦長の画面とスマホでは、見出しを先に見せる
    self.current!.visible = probe.barsVisible = age < 1.55 && !((phone || aspect < 1) && barsProbe.banner)
    if (probe.barsVisible) {
      const depth = xr ? 1.65 : 1
      self.current!.position.z = -depth
      self.current!.scale.setScalar(depth*halfY)
      const w = Math.min(.395, aspect*.68)
      const badge = bars.current!
      const rise = .075*Math.min(1,age*2.3)
      if (phone) { fit(badge,phone.badge,phone,px); badge.position.y += rise - .075 }
      else { badge.scale.set(w,w*112/392,1); badge.position.set(-aspect*.925 + w*.5,-.31 + rise,0) }
      badge.material.opacity = Math.min(1,(1.55-age)*4.3)
      const fade = Math.max(0,1-age/.82)**2
      const width = aspect * (.096 + .058*fade)
      const l = left.current!, r = right.current!
      l.visible = r.visible = fade > 0
      l.material.opacity = r.material.opacity = (xr ? .45 : .79)*fade
      l.scale.set(width,1.58,1)
      r.scale.copy(l.scale)
      l.position.x = -aspect+width*.5
      r.position.x = -l.position.x
    }

    const rig = enemy.current!
    rig.visible = false
    const key = raid.myRoom && KEY[raid.myRoom]
    // 光の押し合いのあいだは、当たりの数字も部位の札も出さない
    if (!key || inClash()) {
      s.key = null
      return
    }
    const mine = myDamage()
    const air = raid.myRoom === 'sky' ? b.air : undefined
    const value = air ? (airMine.fight === b.fight ? airMine.n : 0) : mine.fight === b.fight ? mine.k[key] : 0
    const hpNow = air ? airLeft(air) : raid.left[key]
    const max = air ? air.max : b.keyMax[key]
    const floor = air ? airFloor(air) : keyFloor(b,key)
    const moved = s.key !== key || s.act !== b.act
    if (moved) {
      s.key = key
      s.act = b.act
      s.drawn = ''
      s.hitAt = -Infinity
    } else if (value > s.amount + 1e-8 && s.hp > floor) {
      // 0.5秒ごとの実加算を1打にまとめる。幕切替で捨てる超過分は表示しない。
      const applied = Math.min(value - s.amount, s.hp - floor)
      probe.damage = applied
      probe.hits++
      hitNumber(art.hit,applied)
      s.hitAt = t
    }
    s.amount = value
    s.hp = hpNow
    const elapsed = t - s.hitAt
    const open = keyOpen(b,key,raid.left,raid.now)
    if (max <= 0 || (!open && elapsed >= .88)) return

    const target = targets.get(key)
    const p = s.point
    if (key === 'eye') p.set(EYE_AT[0], EYE_AT[1], EYE_AT[2] + 1.15)
    else if (target) p.copy(target.pos)
    else return
    // 弱点の奥行きを保って板を配置。視野外・背後の敵へ表示を引き寄せない。
    p.sub(s.eye).applyQuaternion(s.inverse.copy(s.q).invert())
    const depth = -p.z
    const unit = depth * halfY
    // 近くで部位が画面の外にあるとき、当てた直後だけは端に寄せて見せる
    const raw = p.x / unit, out = Math.abs(raw) > aspect*.95
    if (depth < .58 || (out && elapsed >= .88)) return
    const x = out ? Math.sign(raw)*aspect*.5 : raw
    p.x = x*unit
    // 角のように高い所を見上げきれなくても、札は視野の中に残す
    const y = clamp(p.y / unit,-.55,.55)
    p.y = y*unit
    rig.visible = true
    rig.position.copy(p)
    rig.scale.setScalar(unit)
    probe.target = key
    probe.hp = hpNow
    probe.max = max
    const rack = air && airMine.aim >= 0 ? airMine.aim : -1
    const part: PartId | null = air || key === 'eye' ? null : aim[key]
    const rest = rack >= 0 ? rackLeft(air!, rack) : part ? raid.part[part] ?? 1 : 0
    const tag = rack >= 0 ? RACK_NAME[rack] : part ? partName(part,speciesOf(b.species)) : ''
    const stamp = `${hpNow}/${tag}/${Math.round(rest*50)}`
    if (stamp !== s.drawn) {
      gauge(art.hp,key,b.act===1 && key==='gate',clamp(hpNow/max,0,1),floor/max,tag,rest,air?.kind)
      s.drawn = stamp
    }

    // 弱点の横にまとめ、近距離でも大きさと中央の空きを維持する。
    const w = Math.max(Math.min(.56,aspect*.68), phone ? 148*phone.k*px : 0)
    const gap = Math.min(.115,aspect*.15)
    // 画面の外側へ向けて出す（中央の顔や詠唱の構えを隠さない）
    const fits = (d: number) => Math.abs(x + d*(w+gap)) < aspect*.96
    const side = x < -.06 && fits(-1) ? -1 : fits(1) ? 1 : -1
    const dx = side * (gap+w*.5)
    // スマホでは、上は案内と知らせ、下は詠唱の板と体力にかからない高さに収める。VR は上のボスの体力の帯まで（数字は札の .32 上まで浮く）
    const low = phone ? Math.max(-.45,1-(Math.min(phone.cast.y,phone.hud.y)-40*phone.k)*px) : -.45
    const high = phone ? Math.max(low,1-(phone.party.y+(phone.wide ? 0 : 47*phone.k))*px-.32) : xr ? STRIP_FOOT-.33 : .41
    const dy = clamp(y+.13,low,high)-y
    hp.current!.position.set(dx,dy-w*32/512,0)
    hp.current!.scale.set(w,w*172/512,1)
    // 体力は大板が正本。弱点の横には、当てているあいだ（と当てた直後）だけ出す
    hp.current!.visible = elapsed < 2.6 && !barsProbe.banner
    const label = hit.current!
    label.visible = probe.hitVisible = elapsed < .88
    if (label.visible) {
      const size = Math.min(.282,w*.73) * (1+.23*Math.exp(-elapsed*15))
      label.position.set(dx,dy+.126+.14*elapsed,0)
      label.scale.set(size,size*128/280,1)
      label.material.opacity = Math.min(1,(.88-elapsed)*5)
    }
    const flash = spark.current!
    flash.visible = elapsed < .31
    if (flash.visible) {
      const u = elapsed/.31
      flash.rotation.z = probe.hits*1.07 + .18*u
      flash.scale.setScalar(.19+.32*Math.sqrt(u))
      flash.material.opacity = 1-u*u
    }
  })

  return <group ref={root} name="raid-impact" visible={false}>
    <group ref={enemy} name="raid-impact-target">
      <mesh ref={hp} raycast={noPick} renderOrder={9941}><Plane sheet={art.hp} /></mesh>
      <mesh ref={hit} raycast={noPick} renderOrder={9942}><Plane sheet={art.hit} /></mesh>
      <mesh ref={spark} raycast={noPick} renderOrder={9940}><Plane sheet={art.spark} /></mesh>
    </group>
    <group ref={self} name="raid-impact-self">
      <mesh ref={left} raycast={noPick} renderOrder={9943}><Plane sheet={art.edge} /></mesh>
      <mesh ref={right} raycast={noPick} renderOrder={9943} rotation-z={Math.PI}><Plane sheet={art.edge} /></mesh>
      <mesh ref={bars} raycast={noPick} renderOrder={9944}><Plane sheet={art.bars} /></mesh>
    </group>
  </group>
}
