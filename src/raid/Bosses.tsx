import type { Pen2D } from './text'
import { currentSpecies } from './encounters'
import { BEASTS } from './species'
import { support, ALLY } from './support'
/**
 * 広場の巨獣・nez-awas の3つの姿・壁面表示と手元の帯。
 *   ゲート（広場）…受付ロボ。定位置を移り、いちばん近い人へ向く。範囲攻撃で受付系を削る
 *   審判官（内部層）…木槌と天秤を持つ裁判官。いちばん近い人へ向く。範囲攻撃で判断系を削る
 *   アイ（監視室）…大画面の目。見ているだけ（監視系は操作卓の作業で削る）
 */
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AdditiveBlending, Quaternion, ShaderMaterial, Vector3, type Group, type Mesh, type MeshBasicMaterial } from 'three'
import { aim, spots, targets } from './combat'
import { LocalView } from './Overlays'
import { raid } from './director'
import { live } from './engine'
import { ARENA, BOARD, CORE_AT, GATE_ANCHORS, LAYER_NAME, META } from './layout'
import { hint, hudText, isDown, me } from './player'
import { activeInstances, KEY_IDS, KEY_NAME, keyOpen, livesLeft, RULES, type KeyId } from './rules'
import { NezAwas } from './Host'
import { Only, Rise } from './Sink'
import { bodies } from './Focus'
import { Solid } from './Solid'
import { CORE_OF, HULL, type Form } from './hull'
import { Judge, swingAt, type JudgePart } from './Judge'
import { shatter } from './Shatter'
import { breakOf } from './parts'
import { results } from './results'
import { B, CARDS } from './content'
import { Eye } from './Eye'
import { back, ease, focus, span, TURN, turnT, WIN } from './fx'
import { cageScale, caught } from './Show'
import { cue } from './sound'
import { inClash } from './Clash'
import { FONT, makeCanvas } from './text'
import { PRESS, TOUCH } from './attackInput'
import * as phone from './phone'
import { hold, screenOf, whole, type Box } from './screen'
import { Beast } from './Beast'
import { face } from './Architecture'
import { airFloor, HOST_MS, airLeft, airOpen, hostPose, phases, rackLeft, RACK_NAME, shieldUp, airInstances } from './air'
import { Ground, hostSpot } from './SkyFight'

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const ACT_NAME = ['', '受付系', '判断系', '監視系', '再接続', '再起動', '空中戦'] as const
const KEY_COLOR: Record<KeyId, string> = { gate: '#ff6060', core: '#c080ff', eye: '#40e0c0' }

/** いちばん近い参加者（その層の） */
function nearest(room: 'arena' | 'inner' | 'sky', from: { x: number; z: number }) {
  let best: { x: number; y: number; z: number } | null = null, bd = Infinity
  for (const p of raid.present) {
    if (p.room !== room) continue
    const d = Math.hypot(p.x - from.x, p.z - from.z)
    if (d < bd) {
      bd = d
      best = p
    }
  }
  return best
}

export function Bosses() {
  return (
    <>
      <Ground><Gate /></Ground>
      <Only room="inner"><JudgeBoss /></Only>
      <Only room="meta"><Eye /></Only>
      <Ground>
        <Rise><StatusBoard at={BOARD.arena} w={15.25} h={3.82} /></Rise>
        <StatusBoard at={[0, 2.4, ARENA.z1 - 0.2]} w={7} h={1.75} yaw={Math.PI} />
      </Ground>
      <Only room="inner"><StatusBoard at={BOARD.inner} w={10} h={2.5} /></Only>
      <Only room="meta"><StatusBoard at={[-41, 2.4, META.z1 - 0.2]} w={6} h={1.5} yaw={Math.PI} /><ControlScreens /></Only>
      <LocalView><Hud /></LocalView>
    </>
  )
}

function Gate() {
  const body = useRef<Group>(null)
  const beast = useRef<Group>(null)
  const kiosk = useRef<Group>(null)
  const [form, setForm] = useState<Form>('magma')
  const solid = useRef(true)
  const mid = useMemo(() => new Vector3(), [])
  const q = useMemo(() => new Quaternion(), [])
  const up = useMemo(() => new Vector3(0,1,0), [])
  const was = useRef({ status: 'idle', step: 0 })
  const pos = useMemo(() => new Vector3(GATE_ANCHORS[0][0], 0, GATE_ANCHORS[0][1]), [])
  const wp = useMemo(() => new Vector3(), [])
  useFrame((_, delta) => {
    const b = raid.b
    const g = body.current
    if (!g) return
    // 試合が終わってロビーに戻ったら、次の相手（巨獣）に入れ替わる
    const waiting = b.status === 'idle' || b.mode === 'sky' || ((b.status === 'won' || b.status === 'lost') && raid.now > b.endS + RULES.outroMs + 1500)
    const turn = turnT()
    const first = waiting || b.act === 1
    const caged = turn !== null && turn < TURN.reveal + 320
    // 空のくじらを選んでいる間は、巨獣は出ない
    beast.current!.visible = (first || caged) && b.mode !== 'sky' && !(waiting && raid.previewSky)
    const k = caged ? cageScale(turn!) : 1
    beast.current!.scale.setScalar(k)
    // 檻は縮んだあと、せり上がってくる受付AIの手のそばへ運ばれ、本性が出ると握りつぶされる
    if (caged) {
      const aside = ease(span(turn!, TURN.gone - 350, TURN.host + 350))
      caught.local.set(2.35 * aside, 4.3 - 0.9 * ease(span(turn!, TURN.shrink, TURN.gone)) + 0.35 * aside, 1.1 * aside)
      beast.current!.position.set(caught.local.x, caught.local.y - 4.3 * k, caught.local.z)
      caught.pos.copy(caught.local).applyAxisAngle(up, g.rotation.y).add(pos)
      caught.yaw = g.rotation.y
    } else beast.current!.position.set(0, 0, 0)
    beast.current!.rotation.y = caged ? span(turn!, TURN.shrink, TURN.gone + 300) ** 2 * 6.5 : 0
    kiosk.current!.visible = !first && (turn === null || turn > TURN.host)
    g.name = first ? 'plaza-beast' : 'plaza-gate'
    // 定位置：幕1・4 は 30 秒ごとに移る（全員同じ時刻で同じ場所）
    const moving = b.status === 'running' && (b.act === 1 || b.act === 4)
    const idx = moving ? Math.floor(Math.max(0, raid.now - b.actStartS) / 30000) % GATE_ANCHORS.length : 0
    // 待っている間は、ロビーの窓からよく見える所まで寄る
    const [ax, az] = waiting ? [0, -5.5] : GATE_ANCHORS[idx]
    const cut = was.current.status !== b.status && b.status === 'running'
    was.current.status = b.status
    const ease1 = cut ? 1 : Math.min(1, delta * 1.5)
    const gone = Math.hypot(ax - pos.x, az - pos.z)
    pos.x += (ax - pos.x) * ease1
    pos.z += (az - pos.z) * ease1
    if (first && !cut && gone > 0.6 && raid.now - was.current.step > 460) {
      was.current.step = raid.now
      cue('step', pos.x, 0.5, pos.z)
    }
    // 空中戦：広場の上へ。決着がつくと降りてくる
    const air = b.status === 'running' && b.act === 6 && b.air?.kind === 'host' ? hostPose(b, raid.now).p : null
    if (air) pos.set(...air)
    else pos.y = 0
    g.position.copy(pos)
    // いちばん近い人へゆっくり向く
    const n = nearest(air ? 'sky' : 'arena', pos)
    const want = n ? Math.atan2(n.x - pos.x, n.z - pos.z) : 0
    let d = want - g.rotation.y
    d = Math.atan2(Math.sin(d), Math.cos(d))
    g.rotation.y += d * Math.min(1, delta * 1.2)
    // 体の当たりは、姿ごとの形で、この位置と向きについていく（Solid）
    q.setFromAxisAngle(up, g.rotation.y)
    const shape: Form = first ? currentSpecies() : 'host'
    if (shape !== form) setForm(shape)
    // 縮んで運ばれるあいだと、受付AIがせり上がる前は、体が無い
    solid.current = shape === form && b.mode !== 'sky' && !(waiting && raid.previewSky) && (turn === null || turn < TURN.shrink || turn > TURN.host + 350)
    if (air) return void targets.set('gate', { key: 'gate', room: 'sky', pos: hostSpot(pos.x, pos.y + 3.4, pos.z), center: pos, r: 0 })
    if (b.mode === 'sky' && b.status === 'running') return
    // 着弾点：巨獣は狙っている部位、受付AIは胸
    const y = first ? 3.55 : 2.9
    wp.set(0, y, 1.36).applyQuaternion(q).add(pos)
    const part = first && aim.gate ? spots.get(aim.gate) : undefined
    const core = CORE_OF(shape)
    targets.set('gate', { key: 'gate', room: 'arena', pos: part ?? wp, center: mid.set(core.x, 0, core.z).applyQuaternion(q).add(pos), r: core.r })
  })
  return (
    <>
    <Solid key={form} id="gate" blobs={HULL[form]} pose={(p, r) => { p.copy(pos); r.copy(q); return solid.current }} />
    <group ref={body}>
      <group ref={beast}><Beast /></group>
      <group ref={kiosk} visible={false}><PlazaHost /></group>
    </group>
    </>
  )
}

/** 広場の nez-awas。幕2 の頭で案内係として現れ、画面が乱れて本性になる。勝つと元に戻る */
function PlazaHost() {
  const g = useRef<Group>(null), ring = useRef<Mesh>(null)
  const at = useMemo(() => new Vector3(), [])
  const s = useMemo(() => ({ mad: 0, big: 0, dt: 0 }), [])
  const body = useRef<Group>(null)
  useFrame((_, dt) => {
    s.dt = dt
    const t = turnT()
    // 床の光る輪からせり上がる
    g.current!.position.y = t === null ? 0 : -7.4 * (1 - back(span(t, TURN.host, TURN.host + 700)))
    const lift = t === null ? 0 : Math.min(1, span(t, TURN.host - 350, TURN.host - 100)) * (1 - span(t, TURN.host + 700, TURN.host + 1300))
    ring.current!.visible = lift > 0
    ring.current!.scale.setScalar(0.6 + 0.4 * lift)
    ;(ring.current!.material as MeshBasicMaterial).opacity = lift
    // 勝ったら、3 つの鍵が胸に戻った瞬間（1.35 秒）に元へ戻る
    const want = raid.b.status === 'won' ? (raid.now < raid.b.endS + WIN.keys ? 1 : 0) : t !== null && t < TURN.mad ? 0 : 1
    s.mad += Math.sign(want - s.mad) * Math.min(Math.abs(want - s.mad), dt / (want || raid.b.status === 'won' ? 0.5 : 1.4))
  })
  return (
    <>
    <mesh ref={ring} visible={false} rotation-x={-Math.PI / 2} position-y={0.06} raycast={() => {}}><ringGeometry args={[2.05, 2.35, 64]} /><meshBasicMaterial color="#9dfff0" transparent depthWrite={false} toneMapped={false} blending={AdditiveBlending} /></mesh>
    <group ref={g}><group ref={body}>
      <NezAwas loot mood={(m) => {
        const t = turnT()
        const { b, now } = raid
        m.hostile = s.mad
        m.talk = (t !== null && t < TURN.end) || (b.status === 'won' && now < b.endS + 7000)
        const won = b.status === 'won' ? now - b.endS : -1
        m.sad = false
        // 帽子をとっておじぎ
        m.bow = won < 0 ? 0 : ease(span(won, 2500, 3300)) * (1 - ease(span(won, 5000, 5800)))
        m.glitch = t !== null && t > TURN.glitch && t < TURN.mad + 500 ? 0.9 : won > 900 && won < 1750 ? 0.8 : b.clash ? 0.3 : 0
        // 幕4：奪った 3 つの力を身につけ、鍵を取り返されるたびに 1 つ失う
        const armed = b.status === 'running' && b.act >= 4 ? (b.act > 4 ? 1 : ease(span(now, b.actStartS - 400, b.actStartS + 1400))) : 0
        m.loot = { gate: b.done.gate ? 0 : armed, core: b.done.core ? 0 : armed, eye: b.done.eye ? 0 : armed }
        s.big += ((armed ? 1 : 0) - s.big) * Math.min(1, s.dt * 2)
        const fly = b.status === 'running' && b.act === 6 ? b.air : undefined
        const fall = b.status === 'running' && b.act === 4 ? breakOf(b, 'arena', now) : fly ? airOpen(b, now) : null
        m.down = fall ? ease(span(now, fall.at, fall.at + 420)) * (1 - ease(span(now, fall.until - 700, fall.until))) : 0
        m.charge = 0
        if (!fall && b.act === 4) for (const q of activeInstances(b, now, 'arena')) {
          const hit = q.warnMs + 350
          if (q.def.shape.type === 'cast') m.charge = ease(span(q.t, 0, 900)) * (1 - span(q.t, hit - 120, hit + 60))
        }
        if (fly && !fall) { if (shieldUp(b, now)) m.charge = 0.55; for (const q of airInstances(b, now)) if (q.m !== 'ring') m.charge = Math.max(m.charge, ease(span(q.t, 0, 900)) * (1 - span(q.t, q.warn, q.warn + 400))) }
        if (fly?.result === 'win') m.down = ease(span(now, fly.end!, fly.end! + 600)) * (1 - ease(span(now, fly.end! + 5200, fly.end! + 6400)))
        body.current!.scale.setScalar(1 + 0.2 * s.big)
        body.current!.position.y = (0.55 + 0.14 * Math.sin(now * 0.0011)) * s.big * (1 - m.down)
        const n = nearest(fly ? 'sky' : 'arena', { x: 0, z: -10 })
        m.look = n ? at.set(n.x, fly ? Math.max(1.6, n.y + 1.4) : 1.6, n.z) : null
      }} />
    </group></group>
    </>
  )
}

/** 監視役が別の層で何が起きているかを把握できるようにする。 */
function ControlScreens() {
  const displays=useMemo(()=>[makeCanvas(768,672),makeCanvas(768,672)],[])
  const last=useRef(0)
  useFrame(()=>{
    if(performance.now()-last.current<300)return
    last.current=performance.now()
    displays.forEach(({g,tex},i)=>{
      g.fillStyle='#091724';g.fillRect(0,0,768,672)
      const print=(s:string,x:number,y:number,px:number,color:string)=>{
        g.fillStyle=color;g.font='bold '+px+'px '+FONT;g.fillText(s,x,y,720-x)
      }
      print(i?'02   /   通信記録':'01   /   参加者の位置',40,72,42,'#80ffe5')
      g.fillStyle='#285568';g.fillRect(40,95,680,3)
      if(!i){
        const rooms=['arena','inner','meta'] as const
        rooms.forEach((room,k)=>{
          const y=152+k*112
          const here=raid.present.filter(p=>p.room===room)
          print(LAYER_NAME[room]+'   '+here.length+'人',40,y,38,'#ffd790')
          print(here.map(p=>p.name+(raid.downIds.has(p.id)?' ×':'')).join('  /  ')||'—',40,y+44,30,'#f2fdff')
        })
        print(raid.portOpen?'ポート開放中':'ポート閉鎖中',40,500,42,raid.portOpen?'#85ffbf':'#ffad97')
      }else{
        const b=raid.b
        // いまこの部屋ですることだけを出す
        const logs=b.status==='running'&&keyOpen(b,'eye',raid.left,raid.now), core=b.status==='running'&&(b.act===2||(b.act===4&&!b.done.core))
        print(logs?'異常な時刻のログを消去':core?(raid.portOpen?'ポートは開いている':'「ポートを開く」を押す'):'いまは作業なし',40,180,45,'#ffd790')
        print(logs?'時は 00〜23、分と秒は 00〜59':core?(raid.portOpen?'広場に戻って、左の円から内部層へ':'仲間が内部層へ入れるようになる'):'監視系は幕3から削れる',40,243,34,'#edf7ff')
        b.log.slice(0,4).forEach((line,k)=>print(line.text,40,352+k*77,32,line.ok?'#82efba':'#ff987b'))
      }
      tex.needsUpdate=true
    })
  })
  return <>{displays.map(({tex},i)=><mesh key={i} position={[-45.2+i*8.4,3.5,-6.46]}>
    <planeGeometry args={[4.55,4.02]}/><meshBasicMaterial map={tex} toneMapped={false}/>
  </mesh>)}</>
}

function isReveal(){
  const t = turnT()
  return t !== null && t < TURN.end
}
/** 本性を出したあとか */
const unmasked = () => (turnT() ?? 0) >= TURN.reveal

function objective(){
  const b=raid.b
  if(isReveal()) return unmasked()?'残る脅威は、ユーザーの皆さまです。':'巨獣の隔離が完了しました。'
  if(b.clash)return `光の押し合い！ ${PRESS}／トリガーを連打`
  switch(b.act){
    case 1: return raid.now<b.actStartS+12000?`前方120°に攻撃　${PRESS} / VRトリガー`:'巨獣の体力を半分まで減らす'
    case 2: return raid.myRoom==='inner'?'審判官の体力を半分まで減らす':raid.portOpen?'広場の左からダイブ。残る人は抜け殻を守る':raid.myRoom==='meta'?'中央の卓でポートを開く → 広場に戻る':'広場の右から監視室へ → ポートを開く'
    case 3: return '監視室で時刻がおかしいログを消す'
    case 4: return '鍵を奪還して再接続　広場・内部層・監視室に分担'
    case 5: return '合図で全員ジャンプして再起動'
    default: return b.mode === 'sky' ? (b.air?.phase ? 'くじらを止める' : 'ロビーで浮くと、雲の上へ上がれる') : 'フライモードで空の敵を落とす'
  }
}

const judgeShade = new ShaderMaterial({
  transparent: true, depthWrite: false,
  vertexShader: 'varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: 'varying vec2 p;void main(){float r=length(p);gl_FragColor=vec4(.02,.0,.06,.78*pow(1.-smoothstep(.12,1.,r),1.3));}',
})
/** 内部層の審判官。技の予告に合わせて木槌を振り、いちばん近い人へ向く */
function JudgeBoss() {
  const body = useRef<Group>(null)
  const wp = useMemo(() => new Vector3(), [])
  const at = useMemo(() => new Vector3(CORE_AT[0], 0, CORE_AT[2]), []), up = useMemo(() => new Vector3(0, 1, 0), [])
  const look = useMemo(() => new Vector3(), [])
  const s = useMemo(() => ({ fight: '', broken: {} as Partial<Record<JudgePart, boolean>>, calm: 0 }), [])
  useFrame((_, delta) => {
    const g = body.current
    if (!g) return
    const n = nearest('inner', { x: CORE_AT[0], z: CORE_AT[2] })
    // 倒れている間は向きを変えない
    if (!breakOf(raid.b, 'inner', raid.now)) {
      const want = n ? Math.atan2(n.x - CORE_AT[0], n.z - CORE_AT[2]) : 0
      let d = want - g.rotation.y
      d = Math.atan2(Math.sin(d), Math.cos(d))
      g.rotation.y += d * Math.min(1, delta * 1.5)
    }
    wp.set(0, 2.6, 1.3).applyAxisAngle(up, g.rotation.y).add(at)
    const part = aim.core ? spots.get(aim.core) : undefined
    targets.set('core', { key: 'core', room: 'inner', pos: part ?? wp, center: g.position, r: CORE_OF('judge').r })
  })
  return (
    <>
    <Solid id="judge" blobs={HULL.judge} pose={(p, r) => { p.copy(at); r.identity(); return true }} />
    <group ref={body} position={[CORE_AT[0], 0, CORE_AT[2]]} name="raid-judge-boss">
      {/* 浮いている裾の下の、やわらかい影 */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.016} raycast={() => {}} material={judgeShade}><circleGeometry args={[3.3, 48]} /></mesh>
      <Judge
        drive={(p, _t, dt) => {
          const { b, now } = raid
          if (s.fight !== b.fight) { s.fight = b.fight; s.broken = {} }
          const running = b.status === 'running'
          for (const id of ['mask', 'gavel', 'scale'] as const) p.gone[id] = b.status !== 'idle' && !!b.broken?.[id]
          const n = nearest('inner', { x: CORE_AT[0], z: CORE_AT[2] })
          p.look = n ? look.set(n.x, 1.5, n.z) : null
          const won = b.done.core || b.status === 'won'
          s.calm += Math.sign((won ? 1 : 0) - s.calm) * Math.min(Math.abs((won ? 1 : 0) - s.calm), dt / 1.6)
          p.calm = ease(s.calm)
          const fall = running ? breakOf(b, 'inner', now) : null
          p.down = fall ? ease(span(now, fall.at, fall.at + 420)) * (1 - ease(span(now, fall.until - 700, fall.until))) : 0
          if (won) return
          for (const q of running ? activeInstances(b, now, 'inner') : []) {
            const hit = q.warnMs + (q.def.shape.type === 'cast' ? 350 : 0), w = 1 - p.down
            if (q.def.id === 'verdict') {
              const m = swingAt(q.t, hit, q.warnMs - 200)
              p.lift = Math.max(p.lift, m.lift * w); p.slam = Math.max(p.slam, m.slam * w)
              p.glow = Math.max(p.glow, span(q.t, 0, hit) * (q.t < hit ? 1 : 0) * w)
            } else if (q.def.id === 'innerStress' || q.def.id === 'cache') {
              const m = swingAt(q.t, hit, 1500)
              p.lift = Math.max(p.lift, m.lift * w); p.slam = Math.max(p.slam, m.slam * w)
              p.glow = Math.max(p.glow, m.lift * 0.6)
            } else if (q.def.id === 'banAll') p.point = Math.max(p.point, ease(span(q.t, 0, 500)) * (1 - ease(span(q.t, hit + 300, hit + 900))) * w)
            else p.sweep = Math.max(p.sweep, ease(span(q.t, 200, 900)) * (1 - ease(span(q.t, hit, hit + 900))) * w)
          }
        }}
        spots={(id, p, g) => {
          const { b, now } = raid
          spots.set(id, (spots.get(id) ?? new Vector3()).copy(p))
          const at = b.status !== 'idle' ? b.broken?.[id] : undefined
          if (at) bodies.delete(id); else bodies.set(id, g)
          if (at && !s.broken[id]) {
            s.broken[id] = true
            if (now - at < 1500) { shatter(g, '#ff8df0', 0.45); cue('boom', p.x, p.y, p.z) }
          }
        }}
      />
    </group>
    </>
  )
}

/** 戦績の数字 4 つ */
export const resultStats = (r: ReturnType<typeof results>) => [
  [raid.b.mode === 'sky' ? 'ラック破壊' : '部位破壊', `${r.parts} / ${r.partsAll}`, '#ffd25e'],
  [raid.b.mode === 'sky' ? 'シールド解除' : '止めた大技', `${r.stops}`, '#8ff6ff'],
  ['残り時間', mmss(Math.max(0, r.remain)), '#ffe66d'],
  ['残りの再接続', `${livesLeft(raid.b)}回`, '#9affb8'],
] as const
/** 戦績：左に全員の貢献、右に部位・大技・残り時間 */
export function drawResults(g: Pen2D, W: number, H: number, text: (s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign) => void) {
  const r = results(), won = raid.b.status === 'won', n = r.rows.length, two = n > 4, step = H * (n > 2 ? 0.185 : 0.22)
  text(won ? 'レイド達成' : 'レイド失敗', W * 0.03, H * 0.13, H * 0.13, won ? '#40ff80' : '#ff8a7a')
  text(B.difficulty[raid.b.diff].name + '　' + n + '人　貢献', W * 0.03 + H * 0.95, H * 0.145, H * 0.075, '#a9c1e4')
  const cw = two ? W * 0.345 : W * 0.6
  r.rows.forEach((q, i) => {
    const x = W * 0.03 + (two ? Math.floor(i / 4) * (cw + W * 0.012) : 0), y = H * 0.33 + (two ? i % 4 : i) * step, c = CARDS[q.card], h = step * 0.82
    g.fillStyle = '#16233c'; g.beginPath(); g.roundRect(x, y - h / 2, cw, h, h * 0.16); g.fill()
    g.save(); g.clip(); g.globalAlpha = 0.42; g.fillStyle = c.color; g.fillRect(x, y - h / 2, (cw * q.share) / Math.max(1e-6, r.rows[0].share), h); g.restore()
    g.fillStyle = c.color; g.beginPath(); g.roundRect(x + h * 0.14, y - h * 0.34, h * 0.68, h * 0.68, h * 0.14); g.fill()
    g.textAlign = 'center'; g.fillStyle = '#081121'; g.font = `900 ${h * 0.48}px ${FONT}`; g.fillText(c.short, x + h * 0.48, y + h * 0.03)
    g.textAlign = 'left'; g.fillStyle = '#fff'; g.font = `bold ${h * 0.5}px ${FONT}`; g.fillText(q.name, x + h, y + h * 0.03, cw - h * 2.7)
    g.textAlign = 'right'; g.font = `900 ${h * 0.56}px ${FONT}`; g.fillText(Math.round(q.share * 100) + '%', x + cw - h * 0.22, y + h * 0.03)
  })
  const rx = W * 0.97, lx = two ? W * 0.755 : W * 0.655
  resultStats(r).forEach(([a, v, c], i) => {
    // 5 人からは左が 2 列になって右が細くなる。見出しの下に数字を置く
    const y = H * (0.3 + i * 0.187), up = two ? H * 0.052 : 0, down = two ? H * 0.03 : 0
    g.textAlign = 'left'; g.font = `bold ${H * (two ? 0.068 : 0.085)}px ${FONT}`; g.fillStyle = '#c0d8ff'; g.fillText(a, lx, y - up)
    g.textAlign = two ? 'left' : 'right'; g.font = `900 ${H * (two ? 0.092 : 0.125)}px ${FONT}`; g.fillStyle = c; g.fillText(v, two ? lx : rx, y + down)
  })
}

/** 鍵3つ・残り時間・幕・ログを描く（壁のモニター・監視室の大画面） */
function drawStatus(g: Pen2D, W: number, H: number) {
  const b = raid.b
  g.clearRect(0, 0, W, H)
  g.fillStyle = isReveal() && unmasked() ? '#430f1b' : '#091629'
  g.fillRect(0, 0, W, H)
  g.textBaseline = 'middle'
  const text = (s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left') => {
    g.font = `bold ${size}px ${FONT}`
    g.fillStyle = color
    g.textAlign = align
    g.fillText(s, x, y, align === 'center' ? W*.96 : align==='right' ? W*.66 : W*.975-x)
  }
  if (b.status === 'idle' || ((b.status === 'won' || b.status === 'lost') && raid.now > b.endS + RULES.outroMs + 1500)) {
    face(g,W*.13,H*.49,H*.68)
    text('XRift    /    接続広場', W*.25, H*.2, H*.16, '#ffcb71')
    text(raid.previewSky ? '空のレイド　クラウドくじら' : BEASTS[currentSpecies()].name+'が侵入', W*.25, H*.52, H*(raid.previewSky ? .19 : .225), '#fff8ed')
    text(raid.previewSky ? '足場はありません　フライモードで戦います' : '皆さまの接続は私が守ります　　受付AI  nez-awas', W*.25, H*.82, H*.108, '#83ffe4')
    return
  }
  if (isReveal()) {
    const bad = unmasked()
    face(g,W*.13,H*.49,H*.72,bad)
    if (!bad) {
      text('受付AI　nez-awas',W*.25,H*.24,H*.13,'#83ffe4')
      text('巨獣の隔離が完了しました。',W*.25,H*.56,H*.19,'#fff8ed')
      return
    }
    text('残る脅威は、',W*.25,H*.21,H*.15,'#fff3d9')
    text('ユーザーの皆さまです。',W*.25,H*.51,H*.225,'#ffac90')
    return
  }
  if (b.status === 'won' && raid.now < b.endS + 4900 && b.mode !== 'sky') {
    // まず一言だけを大きく
    const joined = raid.now >= b.endS + WIN.said
    text(joined ? '再接続完了！' : '3 つの鍵が戻った', W / 2, H * 0.52, H * (joined ? 0.46 : 0.26), joined ? '#40ff80' : '#ffe66d', 'center')
    return
  }
  if ((b.status === 'won' && (b.mode === 'sky' || raid.now > b.endS + 8200)) || (b.status === 'lost' && raid.now > b.endS + 4500)) return drawResults(g, W, H, text)
  if (b.status === 'won' || b.status === 'lost') {
    text(b.status === 'won' ? '再接続完了！　おかえりなさい' : '接続 0 人。障害ゼロを達成しました。', W / 2, H * 0.32, H * 0.185, b.status === 'won' ? '#40ff80' : '#ff6060', 'center')
    text(b.status === 'won' ? '受付AI「皆さまがいないと、誰にも会えないんですね」' : `このレイドの接続が切れました（${b.reason}）`, W / 2, H * 0.66, H * 0.112, '#e8ecf0', 'center')
    return
  }
  if (b.air && b.act === 6) return drawAir(g, W, H, text)
  if (raid.now < b.startS) {
    text('受付AI「巨獣の方へ向いて攻撃を。照準は不要です」', W / 2, H * 0.35, H * 0.11, '#80ffe5', 'center')
    text(`開始まで ${Math.ceil((b.startS - raid.now) / 1000)} 秒`, W / 2, H * 0.65, H * 0.12, '#ffe66d', 'center')
    return
  }
  // 右上＝残り時間（左上は味方の吹き出しが重なりやすい）、左＝幕といますること、下＝いま関係のある鍵だけ
  // 左端の 1/5 は受付AIの顔。吹き出しが重なっても、読む物は隠れない
  const X = W * 0.225
  face(g, W * 0.115, H * 0.5, H * 0.62, b.act > 1)
  text(b.act===1?BEASTS[currentSpecies()].name:`幕${b.act}　${ACT_NAME[b.act]}`, X, H * 0.13, H * 0.1, '#c0d8ff')
  g.font = `bold ${H * 0.135}px ${FONT}`; g.fillStyle = '#8dffc0'; g.textAlign = 'left'
  g.fillText(objective(), X, H * 0.38, W * 0.53)
  text(b.act===1?'接続が切れるまで':'全員切断まで', W * 0.97, H * 0.12, H * 0.085, '#b9c9e4', 'right')
  text(mmss(raid.remain), W * 0.97, H * 0.36, H * 0.31, raid.remain < 60 ? '#ff5a4a' : '#ffe66d', 'right')
  const bar = (k: KeyId, y: number, h: number, big: boolean) => {
    const x0 = X, w = W * 0.97 - X, max = Math.max(1e-6, b.keyMax[k]), open = keyOpen(b, k, raid.left, raid.now)
    const f = b.done[k] ? 1 : raid.left[k] / max
    g.fillStyle = '#25304a'
    g.beginPath(); g.roundRect(x0, y, w, h, h * 0.24); g.fill()
    g.save(); g.clip()
    g.fillStyle = b.done[k] ? '#2fd07c' : KEY_COLOR[k]
    g.globalAlpha = b.done[k] || open || b.clash ? 1 : 0.4
    g.fillRect(x0, y, w * f, h)
    g.restore()
    if (!b.done[k] && (b.act < 4)) { g.fillStyle = '#fff'; g.fillRect(x0 + w * 0.5 - 3, y - h * 0.08, 6, h * 1.16) }
    const name = b.act===1 && k==='gate' ? '巨獣の体力' : KEY_NAME[k]
    text(name, x0 + W * 0.014, y + h * 0.53, big ? h * 0.5 : h * 0.62, '#fff')
    text(b.done[k] ? '取り返した' : !open && !b.clash ? 'いまは守られている' : Math.ceil(f * 100) + '%', x0 + w - W * 0.014, y + h * 0.53, big ? h * 0.5 : h * 0.62, '#fff', 'right')
  }
  if (b.act <= 3) bar(KEY_IDS[b.act - 1], H * 0.62, H * 0.24, true)
  else KEY_IDS.forEach((k, i) => bar(k, H * (0.545 + i * 0.145), H * 0.115, false))
}

/** 空の戦い：敵の体力（段の境目つき）と、ラック・輪 */
function drawAir(g: Pen2D, W: number, H: number, text: (s: string, x: number, y: number, size: number, color: string, align?: CanvasTextAlign) => void) {
  const b = raid.b, a = b.air!, whale = a.kind === 'whale', X = W * 0.225, left = whale ? raid.remain : Math.max(0, Math.min(HOST_MS, a.phaseAt + HOST_MS - raid.now) / 1000)
  face(g, W * 0.115, H * 0.5, H * 0.62, true)
  text(whale ? 'クラウドくじら' : `幕6　${ACT_NAME[6]}`, X, H * 0.13, H * 0.1, '#c0d8ff')
  g.font = `bold ${H * 0.135}px ${FONT}`; g.fillStyle = '#8dffc0'; g.textAlign = 'left'
  g.fillText(objective(), X, H * 0.38, W * 0.53)
  if (a.phase) { text('残り時間', W * 0.97, H * 0.12, H * 0.085, '#b9c9e4', 'right'); text(mmss(left), W * 0.97, H * 0.36, H * 0.31, left < (whale ? 60 : 20) ? '#ff5a4a' : '#ffe66d', 'right') }
  const y = H * 0.56, h = H * 0.2, w = W * 0.97 - X, f = airLeft(a) / a.max
  g.fillStyle = '#25304a'; g.beginPath(); g.roundRect(X, y, w, h, h * 0.24); g.fill()
  g.save(); g.clip(); g.fillStyle = shieldUp(b, raid.now) ? '#4aa8e0' : '#ff6060'; g.fillRect(X, y, w * f, h); g.restore()
  for (let i = 1; i < phases(a); i++) { g.fillStyle = '#fff'; g.fillRect(X + (w * i) / phases(a) - 3, y - h * 0.08, 6, h * 1.16) }
  text(whale ? 'くじらの体力' : 'nez-awas の体力', X + W * 0.014, y + h * 0.53, h * 0.5, '#fff')
  text(Math.ceil(f * 100) + '%', X + w - W * 0.014, y + h * 0.53, h * 0.5, '#fff', 'right')
  if (whale) for (let i = 0; i < 3; i++) {
    const x = X + (w / 3) * i, k = rackLeft(a, i)
    text(`${RACK_NAME[i]}　${k > 0 ? Math.ceil(k * 100) + '%' : '破壊'}`, x, H * 0.88, H * 0.085, k > 0 ? '#ffd790' : '#7f92b3')
  }
  else text(TOUCH ? '床はありません　フライモードで戦う' : '床はありません　PC は F キーでフライモード', X, H * 0.88, H * 0.09, '#ffd790')
}

function StatusBoard({ at, w, h, yaw = 0 }: { at: [number, number, number]; w: number; h: number; yaw?: number }) {
  const cv = useMemo(() => {
    const width = w > 10 ? 1536 : 896
    return makeCanvas(width, Math.round((width * h) / w))
  }, [w,h])
  useEffect(() => () => cv.tex.dispose(), [cv])
  const last = useRef('')
  const t = useRef(0), glass = useRef<MeshBasicMaterial>(null)
  useFrame(() => {
    // 画面の上に体力欄が出ているあいだは、大板を暗くして主役を 1 つにする
    glass.current!.color.setScalar(1 - .985 * focus.strip)
    const now = performance.now()
    if (now - t.current < 250) return
    t.current = now
    const b=raid.b
    const signature=[currentSpecies(),b.status,b.act,b.seq,Math.floor(raid.remain),Math.max(0,Math.ceil((b.startS-raid.now)/1000)),raid.now>=b.actStartS,raid.previewSky,b.air?`${b.air.phase}${Math.round(airLeft(b.air))}${airFloor(b.air)}${Math.round(raid.now/900)}`:'',isReveal(),unmasked(),raid.now > b.endS + RULES.outroMs + 1500,(b.status==='won'||b.status==='lost')&&Math.min(40,Math.floor((raid.now-b.endS)/450)),objective(),...KEY_IDS.map(k=>Math.round(raid.left[k]*10))].join('/')
    if(last.current===signature)return
    last.current=signature
    drawStatus(cv.g, cv.c.width, cv.c.height)
    cv.tex.needsUpdate = true
  })
  return (
    <mesh position={at} rotation-y={yaw}>
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial ref={glass} map={cv.tex} toneMapped={false} />
    </mesh>
  )
}

/** 自分の体力欄に出すこと。PC・VR とスマホで、描き方だけを変える */
export interface Self { off: boolean; low: boolean; have: number; max: number; lives: string; last: boolean; where: string; dive: string; diving: boolean; aid: { name: string; text: string; color: string } | null; help: string; keys: { name: string; k: number; color: string }[] | null }
function readSelf(): Self {
  const { b, now } = raid, off = isDown(), lives = livesLeft(b), aid = support.active, ready = Math.ceil((support.readyAt - now) / 1000), diving = !!me.shell && raid.myRoom === 'inner'
  return {
    off, low: me.bars <= 2, have: off ? 0 : me.bars, max: me.max, lives: lives ? `あと ${lives} 回` : 'もう使えない', last: !lives,
    where: off ? '接続切れ' : raid.myRoom ? LAYER_NAME[raid.myRoom] : live.zone === 'lobby' ? 'ロビー' : '', diving,
    dive: diving ? `あと ${Math.max(0, Math.ceil((me.diveUntilS - now) / 1000))} 秒` : raid.portOpen && raid.myRoom !== 'sky' ? 'ポート開放中' : '',
    aid: aid && { name: ALLY[aid].name, text: ALLY[aid].desc + (aid === 'mint' ? '' : `　${Math.ceil((support.until - now) / 1000)}秒`), color: ALLY[aid].color },
    help: raid.myRoom === 'arena' && b.act !== 6 && !off && (me.bars < me.max || ready > 0) ? (ready > 0 ? `援護まで ${ready}秒` : '味方の円に入ると援護') : '',
    // 分かれて動く幕4 だけ、3 つの鍵の残りを小さく出す
    keys: b.act === 4 ? KEY_IDS.map((k) => ({ name: KEY_NAME[k], k: b.done[k] ? 1 : raid.left[k] / Math.max(1e-6, b.keyMax[k]), color: b.done[k] ? '#40ff80' : KEY_COLOR[k] })) : null,
  }
}
/** 手元の帯：自分の体力と、短い知らせ（自分の画面だけ） */
export const hudProbe = { text: '' }
const HUD_H = 156
function Hud() {
  const mesh = useRef<Mesh>(null), note = useRef<Mesh>(null)
  const { gl } = useThree()
  const cv = useMemo(() => makeCanvas(1024, TOUCH ? 336 : HUD_H), []), nv = useMemo(() => makeCanvas(1024, TOUCH ? 200 : 60), [])
  useEffect(() => () => { cv.tex.dispose(); nv.tex.dispose() }, [cv, nv])
  const v = useMemo(() => ({ fwd: new Vector3(), up: new Vector3() }), [])
  const t = useRef(0), wide2 = useRef({ hud: 0, note: 0, up: 0, line: '', drawn: '', self: '', hudH: 66, noteH: 28 })
  useFrame(({ camera, size }) => {
    const m = mesh.current, h = note.current
    if (!m || !h) return
    const b = raid.b, line = hudText(performance.now()), free = gl.xr.isPresenting || !inClash()
    m.visible = raid.member && b.status === 'running' && free
    h.visible = !!line && free
    hudProbe.text = line
    if (!m.visible && !h.visible) return
    const now = performance.now(), u = wide2.current, due = now - t.current >= 150 || line !== u.drawn
    if (TOUCH && !gl.xr.isPresenting) {
      // スマホ：スティックとボタンの間に体力、その上（横長は右）に知らせ
      const L = screenOf(size), beside = !L.wide && b.status === 'running' && b.members.length > 1, box = beside ? L.aside : L.note
      if (due) {
        const self = readSelf(), key = JSON.stringify([self, L.W, L.H])
        t.current = now; u.drawn = line
        if (m.visible && key !== u.self) { u.self = key; u.hudH = phone.drawSelf(cv, L.hud.w / L.k, self) }
        if (line) u.noteH = phone.drawNote(nv, box.w / L.k, line, now < hint.until, beside ? 3 : 2)
      }
      const low = (b: Box, h: number) => ({ ...b, y: b.y + b.h - h * L.k, h: h * L.k })
      hold(m, low(L.hud, u.hudH), L, camera, 0.6)
      hold(h, L.wide ? low(box, u.noteH) : { ...box, h: u.noteH * L.k }, L, camera, 0.6)
      return
    }
    const cam = gl.xr.isPresenting ? gl.xr.getCamera() : camera
    cam.getWorldPosition(m.position)
    cam.getWorldQuaternion(m.quaternion)
    v.fwd.set(0, 0, gl.xr.isPresenting ? -1.7 : -0.6).applyQuaternion(m.quaternion)
    const desktop = camera.projectionMatrix.elements
    const fitWidth = Math.min(1, .54 / Math.abs(desktop[0]) / .25, .58 / Math.abs(desktop[5]) / .2)
    const xr = gl.xr.isPresenting, k = xr ? 2.28 : fitWidth, halfX = .6 / Math.abs(desktop[0]), halfY = .6 / Math.abs(desktop[5])
    // PC は左下へ。まん中の下は、床の予告と敵の詠唱のために空ける。縦長の画面では、知らせを体力の上に積む
    const tall = halfX < halfY * 1.1
    m.scale.set(.5 * k, .5 * HUD_H / 1024 * k, 1); h.scale.set(.5 * k, .5 * 60 / 1024 * k, 1); h.quaternion.copy(m.quaternion); h.position.copy(m.position)
    v.up.set(xr ? 0 : -halfX * .965 + .25 * k, xr ? -.574 : -halfY * .945 + HUD_H / 4096 * k, 0).applyQuaternion(m.quaternion)
    m.position.add(v.fwd).add(v.up)
    // 体力の箱と横に重なるときは、その上へ
    const hit = m.visible && -halfX * .965 + u.hud * k > -u.note * k / 2 - .012
    // 文が替わったときは、その場で置き直す（箱の上を横切らせない）
    const up = tall || hit ? 1 : 0
    u.up = u.line === line ? u.up + (up - u.up) * .25 : Math.max(up, u.up)
    u.line = line
    v.up.set(0, xr ? -.69 : -halfY * .945 + (.0147 + .082 * u.up) * k, 0).applyQuaternion(m.quaternion)
    h.position.add(v.fwd).add(v.up)
    if (!due) return
    t.current = now; u.drawn = line; u.self = ''
    const { g, tex } = cv, r = readSelf()
    whole(cv, HUD_H)
    g.clearRect(0, 0, 1024, HUD_H)
    if (b.status === 'running' && raid.member) {
      const place = r.dive ? `${r.where}　${r.dive}` : r.where
      // 出す物の幅だけ敷く。床の予告を隠さないため、書くことが無い側は空ける
      g.font = `bold 32px ${FONT}`
      const side = !!(r.keys || r.aid || r.help), wide = side ? 1010 : Math.max(620, 268 + r.max * 50, 368 + g.measureText(place).width)
      u.hud = wide / 2048
      if (xr) g.translate((1024 - wide) / 2, 0)
      g.fillStyle = 'rgba(3,14,31,0.86)'; g.beginPath(); g.roundRect(0, 0, wide, HUD_H, 22); g.fill()
      g.textBaseline = 'middle'
      // 自分のことだけ。ボスの体力と残り時間は上の大板と弱点の横に出る
      g.textAlign = 'left'; g.fillStyle = '#dfe9f7'
      g.font = `bold 36px ${FONT}`
      g.fillText('体力', 26, 52)
      g.font = `900 62px ${FONT}`; g.fillStyle = r.off || r.low ? '#ff8a76' : '#ffffff'; g.textAlign = 'right'
      const n = String(Math.round(r.have * 10) / 10)
      if (n.includes('.')) g.font = `900 44px ${FONT}`
      g.fillText(n, 176, 52, 74)
      g.font = `bold 32px ${FONT}`; g.fillStyle = '#9fb4cf'; g.textAlign = 'left'; g.fillText('/' + r.max, 182, 60)
      for (let i = 0; i < r.max; i++) {
        g.fillStyle = '#36425a'; g.beginPath(); g.roundRect(244 + i * 50, 28, 43, 46, 8); g.fill()
        const f = Math.min(1, Math.max(0, r.have - i))
        if (f > 0) { g.fillStyle = r.low ? '#ff6a55' : '#7dffa8'; g.beginPath(); g.roundRect(244 + i * 50, 28, Math.max(12, 43 * f), 46, 8); g.fill() }
      }
      g.font = `bold 32px ${FONT}`; g.fillStyle = '#dfe9f7'; g.fillText('再接続', 26, 117)
      g.fillStyle = r.last ? '#ff8a76' : '#ffe08a'; g.fillText(r.lives, 138, 117, 190)
      g.fillStyle = r.dive ? '#ffe08a' : '#c6d8f5'
      g.fillText(place, 344, 117, side ? 330 : wide - 364)
      g.textAlign = 'right'
      g.fillStyle = r.aid?.color ?? '#9fb4cf'
      g.font = `bold 30px ${FONT}`
      if (r.keys) {
        r.keys.forEach((q, i) => {
          const y = 34 + i * 44
          g.fillStyle = '#c6d8f5'; g.font = `bold 23px ${FONT}`; g.fillText(q.name, 776, y)
          g.fillStyle = '#36425a'; g.fillRect(792, y - 10, 192, 20)
          g.fillStyle = q.color; g.fillRect(792, y - 10, 192 * q.k, 18)
        })
      } else if (r.aid) {
        g.fillText(r.aid.name, 984, 50, 300)
        g.font = `bold 28px ${FONT}`
        g.fillText(r.aid.text, 984, 108, 300)
      } else if (r.help) g.fillText(r.help, 984, 117, 300)
      g.textAlign = 'left'
    }
    tex.needsUpdate = true
    // 知らせは、下のまん中に短く
    if (!line) return
    const n = nv.g, mine = now < hint.until
    whole(nv, 60)
    n.clearRect(0, 0, 1024, 60)
    n.font = `bold ${mine ? 32 : 28}px ${FONT}`; n.textAlign = 'center'; n.textBaseline = 'middle'
    const w = Math.min(1024, n.measureText(line).width + 56)
    u.note = w / 2048
    n.fillStyle = 'rgba(3,14,31,.86)'; n.beginPath(); n.roundRect((1024 - w) / 2, 0, w, 60, 18); n.fill()
    n.fillStyle = mine ? '#ffffff' : '#ffb066'; n.fillText(line, 512, 32, 970)
    nv.tex.needsUpdate = true
  })
  return (
    <>
      <mesh ref={mesh} name="raid-hud" raycast={()=>{}} renderOrder={9990} frustumCulled={false} visible={false}>
        <planeGeometry />
        <meshBasicMaterial map={cv.tex} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={note} name="raid-note" raycast={()=>{}} renderOrder={9990} frustumCulled={false} visible={false}>
        <planeGeometry />
        <meshBasicMaterial map={nv.tex} transparent depthTest={false} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  )
}
