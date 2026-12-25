import { preferHelp } from './attackInput'
import { BEASTS, SPECIES, speciesOf, type Species } from './species'
import { RELIC_NAMES } from './Relics'
/**
 * XRift の接続広場、内部層、監視室の移動と操作。会場の造作は Venue.tsx。
 *   ロビー：説明・参加者の板・権限カードの台（6）・難易度・参加・観戦・戦闘開始・「戻る」の円
 *   広場（現実層）：ダイブの円（ポートが開いていれば内部層へ）・監視室への円・抜ける円・抜け殻（押して守る）
 *   監視室（管理層）：ポートの台・操作卓 2 つ（ログ解析）・広場へ戻る円
 *   内部層：光る格子の床・抜け殻へ戻る円
 */
import { CuboidCollider, RigidBody } from '@react-three/rapier'
import { Interactable, useInstanceState, useServerClock, useUsers, type User } from '@xrift/world-components'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ExtrudeGeometry, Shape, Vector3, type Group } from 'three'
import { CARD_IDS, CARDS, type CardId } from './content'
import { lab, useLab } from './debuffs'
import { raid, startBattle } from './director'
import { applyDebuff, endDebuff, live, teleportTo } from './engine'
import { Hall } from './kit'
import { Only } from './Sink'
import {
  HOST_LOBBY,
  ARENA, ARENA_ENTRY, BALCONY, BALCONY_SPOT, cardDesk, CARD_YAW, GLASS_HALF, LOBBY_PAD, SPECIES_DESK, consoleAt, DIFF_DESK, DIVE_PAD, ENTRY_DESK, INNER, INNER_ENTRY, INNER_EXIT_PAD,
  JAIL, LOBBY, LOBBY_RETURN, META, META_ENTRY, META_EXIT_PAD, PORT_DESK, START_DESK, TO_META_PAD, WATCH_DESK,
} from './layout'
import { hand } from './hand'
import { dive, eject, isDown, me, say, setCard } from './player'
import { BATTLE0, DIFF_IDS, diffOf, hash, keyOpen, livesOf, RULES, type Battle, type DiffId } from './rules'
import { addDamage, roster, useRosterVersion } from './sync'
import { FONT, makeCanvas } from './text'
import { hostAct, NezAwas } from './Host'
import { Desk, StepPad } from './ui'
import { ease, span, useStudio } from './fx'
import { SKY_LIMIT } from './air'
import { skyWatch } from './SkyFight'

function Box({ p, s, color, glass = false }: { p: [number, number, number]; s: [number, number, number]; color: string; glass?: boolean }) {
  return (
    <RigidBody type="fixed" colliders={false} position={p}>
      <CuboidCollider args={[s[0] / 2, s[1] / 2, s[2] / 2]} />
      <mesh receiveShadow={!glass} castShadow={!glass}>
        <boxGeometry args={s} />
        <meshStandardMaterial color={color} roughness={0.9} transparent={glass} opacity={glass ? 0.14 : 1} depthWrite={!glass} />
      </mesh>
    </RigidBody>
  )
}

export function Places() {
  return (
    <group>
      <Hall b={LOBBY} color="#24334a" wall="#20314a" glass={{ wall: 0, half: GLASS_HALF }} />
      <Hall b={ARENA} color="#15244b" wall="#09152e" windowFront sink glass={{ wall: 1, half: GLASS_HALF }} />
      <Only room="meta"><Hall b={META} color="#142736" wall="#112333" /></Only>
      <Only room="inner"><Hall b={INNER} color="#0a0e1a" wall="#10152c" /></Only>
      <pointLight position={[0, 8, -2]} intensity={90} distance={45} />
      <pointLight position={[-41, 3.5, 0]} intensity={25} distance={16} color="#c0e8ff" />
      <pointLight position={[52, 6, -2]} intensity={40} distance={30} color="#a080ff" />
      <Balcony />
      <Only room="jail"><Jail /></Only>
      <Lobby />
      <Plaza />
      <Only room="meta"><MetaRoom /></Only>
      <Only room="inner"><InnerRoom /></Only>
      <Shells />
    </group>
  )
}

function Balcony() {
  const bw = BALCONY.x1 - BALCONY.x0, bd = BALCONY.z1 - BALCONY.z0
  const bcx = (BALCONY.x0 + BALCONY.x1) / 2, bcz = (BALCONY.z0 + BALCONY.z1) / 2
  return (
    <group>
      <Box p={[bcx, BALCONY.y - 0.1, bcz]} s={[bw, 0.2, bd]} color="#1b304a" />
      <Box p={[bcx, BALCONY.y + 1.2, BALCONY.z0 + 0.05]} s={[bw, 2.4, 0.1]} color="#bfe8ff" glass />
      <Box p={[bcx, BALCONY.y + 1.2, BALCONY.z1 - 0.05]} s={[bw, 2.4, 0.1]} color="#16264a" />
      <Box p={[BALCONY.x0 + 0.05, BALCONY.y + 1.2, bcz]} s={[0.1, 2.4, bd]} color="#16264a" />
      <Box p={[BALCONY.x1 - 0.05, BALCONY.y + 1.2, bcz]} s={[0.1, 2.4, bd]} color="#16264a" />
      <StepPad at={[BALCONY.x1 - 1.5, BALCONY.y, bcz]} label="降りる" sub="ロビーへ" color="#9aa3ad" onStep={() => teleportTo(LOBBY_RETURN, 0)} />
    </group>
  )
}

function Jail() {
  const j = JAIL
  return (
    <group>
      <Box p={[j.cx, -0.1, j.cz]} s={[j.half * 2, 0.2, j.half * 2]} color="#1b2444" />
      <Box p={[j.cx, j.h + 0.1, j.cz]} s={[j.half * 2 + 0.6, 0.2, j.half * 2 + 0.6]} color="#141c36" />
      <Box p={[j.cx, j.h / 2, j.cz - j.half - 0.15]} s={[j.half * 2 + 0.6, j.h, 0.3]} color="#232c57" />
      <Box p={[j.cx, j.h / 2, j.cz + j.half + 0.15]} s={[j.half * 2 + 0.6, j.h, 0.3]} color="#232c57" />
      <Box p={[j.cx - j.half - 0.15, j.h / 2, j.cz]} s={[0.3, j.h, j.half * 2]} color="#232c57" />
      <Box p={[j.cx + j.half + 0.15, j.h / 2, j.cz]} s={[0.3, j.h, j.half * 2]} color="#232c57" />
    </group>
  )
}

// ───────── ロビー ─────────
export interface LobbyState { diff: DiffId; species?: Species; sky?: boolean }
/** ロビーの左右の板の、まん中の高さ。下の端が 1.3 m より上なら、低い目線でも手前の台に隠れない */
const BOARD_Y = 2.66
const TIMES: Record<DiffId, string> = { easy: '半分', normal: '標準', hard: '1.5倍', spec: '2倍' }
const WARN: Record<DiffId, string> = { easy: '長い', normal: '標準', hard: '短い', spec: 'かなり短い' }
/** 右の板：参加者と、4 つの難易度の違い */
function LobbyBoard({ lobby }: { lobby: LobbyState }) {
  const cv = useMemo(() => makeCanvas(1080, 1080), []), last = useRef({ sig: '', t: 0 })
  useEffect(() => () => cv.tex.dispose(), [cv])
  useFrame(() => {
    const now = performance.now()
    if (now - last.current.t < 200) return
    last.current.t = now
    const b = raid.b, sky = !!lobby.sky, beast = BEASTS[speciesOf(lobby.species)]
    const ins = roster.all().filter((r) => r.consent && r.entry).slice(0, 8), n = Math.max(1, ins.length)
    const state = b.status === 'running' ? ['戦闘中', `残り ${Math.ceil(raid.remain / 10) * 10} 秒`, '#ffe66d'] : b.status === 'won' ? ['前回は勝ち', `残り ${Math.ceil(b.clock.remain)} 秒`, '#7dffa8'] : b.status === 'lost' ? ['前回は負け', b.reason, '#ff9a88'] : null
    const sig = JSON.stringify([lobby, ins.map((r) => [r.name, r.card]), state])
    if (sig === last.current.sig) return
    last.current.sig = sig
    const { g, tex } = cv
    g.clearRect(0, 0, 1080, 1080)
    g.beginPath(); g.roundRect(3, 3, 1074, 1074, 66); g.fillStyle = 'rgba(8,17,36,.95)'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#8fd4ff'; g.stroke()
    g.textBaseline = 'middle'
    const t = (str: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', max = 960) => { g.font = `900 ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.fillText(str, x, y, max) }
    t(sky ? 'クラウドくじら' : beast.name, 60, 92, 76, sky ? '#8fd4ff' : beast.color, 'left', 560)
    t(`参加 ${ins.length} / 8 人`, 1020, 92, 60, '#7dffa8', 'right', 380)
    t(sky ? '足場なし　はじめからフライモードで戦う' : `特に注意　${beast.move}：${beast.hint}`, 60, 168, 42, '#eaf1ff')
    // 難易度の表
    const xs = [60, 420, 590, 762, 940], y0 = 252
    ;['難易度', '時間', '被ダメージ', '予告', '再接続'].forEach((h, i) => t(h, i ? xs[i] : 60, y0, 34, '#9fb4cf', i ? 'center' : 'left', 170))
    DIFF_IDS.forEach((d, i) => {
      const y = y0 + 84 + i * 114, on = d === lobby.diff, ink = on ? '#fff' : '#a9b9d4'
      g.beginPath(); g.roundRect(36, y - 51, 1008, 102, 22); g.fillStyle = on ? '#3a3470' : '#13203a'; g.fill()
      if (on) { g.lineWidth = 6; g.strokeStyle = '#c0a0ff'; g.stroke() }
      const fly = sky || diffOf(d).air
      t(diffOf(d).name, xs[0], fly && !sky ? y - 18 : y, 52, on ? '#d6c2ff' : ink, 'left', 270)
      if (fly && !sky) t('終盤に空中戦', xs[0], y + 28, 35, '#ffb48a', 'left', 270)
      t(`${Math.round((sky ? SKY_LIMIT[d] : diffOf(d).limitS) / 60)}分`, xs[1], y, 46, ink, 'center')
      t(TIMES[d], xs[2], y, 46, ink, 'center', 160); t(WARN[d], xs[3], y, 46, ink, 'center', 165); t(`${livesOf(d, n)}回`, xs[4], y, 46, ink, 'center')
    })
    t(n > 1 ? `再接続は全員で合わせた回数。使い切って全員が倒れると負け` : '倒れても、再接続で戻れる。使い切って倒れると負け', 60, 770, 40, '#ffe08a')
    // 参加者（2 列）か、前回の結果
    if (!ins.length) t('「参加する」を押すと、ここに名前が出ます', 60, 846, 42, '#9ee4ff')
    ins.forEach((r, i) => {
      const x = 60 + (i % 2) * 486, y = 828 + Math.floor(i / 2) * 52, c = CARDS[(r.card as CardId) ?? 'user'] ?? CARDS.user
      g.beginPath(); g.roundRect(x, y - 20, 40, 40, 9); g.fillStyle = c.color; g.fill()
      t(c.short, x + 20, y + 2, 28, '#081121', 'center'); t(r.name, x + 54, y + 1, 36, '#fff', 'left', 410)
    })
    if (state) t(`${state[0]}　${state[1]}`, 60, 1036, 40, state[2])
    tex.needsUpdate = true
  })
  return (
    <mesh name="raid-lobby-board" position={[4.2, BOARD_Y, LOBBY.z0 + 1.1]} rotation-y={-0.5}>
      <planeGeometry args={[2.67, 2.67]} />
      <meshBasicMaterial map={cv.tex} transparent toneMapped={false} />
    </mesh>
  )
}
function Lobby() {
  const consent = useLab((s) => s.consent)
  const entry = useLab((s) => s.entry)
  const [lobby, setLobby] = useInstanceState<LobbyState>('raid:lobby:v1', { diff: 'normal' })
  const species = speciesOf(lobby.species)
  const beast = BEASTS[species]
  const sky = !!lobby.sky
  useFrame(()=>{raid.preview=species;raid.previewSky=sky;raid.previewAir=sky||diffOf(lobby.diff).air})
  const [card, setCardState] = useState<CardId>(me.card)
  useRosterVersion()
  const sign = useMemo(() => {
    const c = makeCanvas(900, 1000)
    const { g } = c
    g.beginPath(); g.roundRect(3, 3, 894, 994, 60); g.fillStyle = 'rgba(8,17,36,.95)'; g.fill()
    g.lineWidth = 5; g.strokeStyle = '#ffc98a'; g.stroke()
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    const t = (s: string, y: number, size: number, color: string, x = 68) => { g.font = `900 ${size}px ${FONT}`; g.fillStyle = color; g.fillText(s, x, y, 900 - x - 50) }
    t('参加する前に', 112, 92, '#ffc98a')
    t('戦闘中は、次のことが起こります', 224, 48, '#eaf1ff')
    ;['急に別の場所へ移動する', '少しの間、動けなくなる', '少しの間、画面が暗くなる'].forEach((s, i) => {
      const y = 332 + i * 104
      g.beginPath(); g.roundRect(60, y - 43, 780, 86, 22); g.fillStyle = '#1a2c4e'; g.fill()
      g.beginPath(); g.arc(108, y, 13, 0, 7); g.fillStyle = '#ff9d6a'; g.fill()
      t(s, y, 55, '#ffffff', 146)
    })
    t('同意できる人だけ「参加する」へ', 668, 52, '#7dffa8')
    t('見るだけの人は「観戦する」へ', 744, 52, '#7dd8ff')
    t('1〜8人で遊べます', 862, 44, '#b9c7dd')
    t('XRift を題材にした非公式のジョークです', 926, 42, '#b9c7dd')
    c.tex.needsUpdate = true
    return c.tex
  }, [])
  useEffect(() => () => sign.dispose(), [sign])
  return (
    <group>
      <mesh name="raid-lobby-consent" position={[-4.2, BOARD_Y, LOBBY.z0 + 1.1]} rotation-y={0.5}>
        <planeGeometry args={[2.4, 2.67]} />
        <meshBasicMaterial map={sign} transparent toneMapped={false} />
      </mesh>
      <LobbyHost />
      <LobbyBoard lobby={lobby} />

      {/* 権限カードの台 */}
      <group name="raid-lobby-desks">
      {CARD_IDS.map((id, i) => (
        <Desk key={id} at={cardDesk(i)} yaw={CARD_YAW} lit={card === id} card={id} id={`raid-card-${id}`} color={CARDS[id].color} text={CARDS[id].name} sub={card === id ? '装備中' : RELIC_NAMES[id]} enabled
          onPress={() => {
            if (raid.b.status === 'running' && raid.member) return say('試合中はカードを替えられない')
            setCard(id)
            hand.picked = true
            setCardState(id)
            say(`${CARDS[id].name}　${CARDS[id].role}`)
          }} />
      ))}
      <Desk at={SPECIES_DESK} id="raid-species" color={sky ? '#8fd4ff' : beast.color} text={sky ? 'クラウドくじら' : beast.name} sub={sky ? '空のレイド　フライモード専用' : '押すと相手が替わる'}
        enabled={raid.b.status!=='running'} onPress={()=>{
          if(raid.b.status==='running')return
          // 巨獣 3 体 → 空のくじら → 最初の巨獣
          if(!sky && SPECIES.indexOf(species)===SPECIES.length-1){
            setLobby({...lobby,sky:true})
            return say('クラウドくじら　足場はありません。フライモードで戦います',5000)
          }
          const next=sky?SPECIES[0]:SPECIES[(SPECIES.indexOf(species)+1)%SPECIES.length]
          setLobby({...lobby,species:next,sky:false})
          say(BEASTS[next].name+'　'+BEASTS[next].hint)
        }}/>
      <Desk at={ENTRY_DESK} id="raid-entry" color="#7dffa8" text={entry ? '参加をやめる' : '参加する'} sub={entry ? '参加中' : '左の説明に同意する'} enabled onPress={() => {
        const join = !lab.get().entry
        lab.setConsent(join)
        lab.setEntry(join)
      }} />
      <Desk at={WATCH_DESK} id="raid-watch" color="#7dd8ff" text="観戦する" sub="上の観戦席へ" enabled onPress={() => {
        lab.setConsent(false)
        lab.setEntry(false)
        skyWatch.on = sky || raid.b.mode === 'sky'
        if (skyWatch.on) return say('空のレイドの観戦　始まったら、ロビーでフライモードにして浮くと上がれます', 6000)
        teleportTo(BALCONY_SPOT, 0)
      }} />
      <Desk at={START_DESK} id="raid-start" color="#ffe66d" text="戦闘開始" sub={consent && entry ? `武器　${CARDS[card].name}` : '先に「参加する」を押す'} enabled={consent && entry} onPress={() => {
        const why = startBattle(lobby.diff,species,sky?'sky':undefined)
        if (why) say(`始められない：${why}`)
      }} />
      <Desk at={DIFF_DESK} id="raid-diff" color="#c0a0ff" text={diffOf(lobby.diff).name} sub={`被ダメージ${TIMES[lobby.diff]}　再接続 ${livesOf(lobby.diff, 1)}回から`} enabled={raid.b.status !== 'running'} onPress={() => {
        const i = DIFF_IDS.indexOf(lobby.diff)
        setLobby({ ...lobby, diff: DIFF_IDS[(i + 1) % DIFF_IDS.length] })
      }} />
      <StepPad at={LOBBY_PAD} label="戻る" sub="戦闘中の広場へ" color="#c0c6d0" onStep={() => {
        if (raid.b.status === 'running' && raid.b.mode === 'sky') say('ここでフライモードにして浮くと、雲の上へ戻れます', 4000)
        else if (raid.b.status === 'running' && raid.member && lab.get().consent) teleportTo(ARENA_ENTRY, 0)
        else say('戦闘への復帰専用です。初めての方は説明を読んで「参加する」へ')
      }} />
      </group>
    </group>
  )
}

/** 受付に立つ nez-awas。人の背丈。裏切ったあとは広場へ行くので、いなくなる */
function LobbyHost() {
  const g = useRef<Group>(null)
  const users = useUsers()
  const eye = useMemo(() => new Vector3(), [])
  useFrame(() => {
    const { b, now } = raid
    const away = b.mode === 'sky' ? false : b.status === 'running' ? b.act >= 2 : (b.status === 'won' || b.status === 'lost') && now < b.endS + RULES.outroMs + 1500
    g.current!.visible = !away
  })
  return (
    <group ref={g} name="raid-lobby-host" position={HOST_LOBBY} rotation-y={0.2} scale={0.27}>
      <NezAwas phase={3} mood={(m) => {
        const p = users.getLocalMovement().position
        m.hostile = 0
        m.talk = live.zone === 'lobby' && !lab.get().entry
        m.look = live.zone === 'lobby' ? eye.set(p.x, p.y + 1.4, p.z) : null
        const t = performance.now() - hostAct.greetAt
        m.bow = ease(span(t, 0, 620)) * (1 - ease(span(t, 1500, 2200)))
        if (hostAct.over) Object.assign(m, hostAct.over)
      }} />
    </group>
  )
}

// ───────── 広場 ─────────
function Plaza() {
  const clock = useServerClock()
  const [open, setOpen] = useState(false)
  useFrame(() => { if (raid.portOpen !== open) setOpen(raid.portOpen) })
  return (
    <group>
      <StepPad at={DIVE_PAD} label="ダイブ" sub={open ? '内部層へ' : 'ポート閉鎖中'} color="#a080ff" onStep={() => {
        if (raid.b.status !== 'running' || !raid.member) return say('試合中の参加者だけが潜れる')
        if (isDown()) return
        if (!raid.portOpen) return say('ポートが閉じている。監視室で開けてもらう')
        // 抜け殻はダイブの円のすぐ手前に残す（円の上だと、戻ったとたんにまた潜ってしまう）
        dive(clock.now(), [DIVE_PAD[0], DIVE_PAD[2] + 1.4], INNER_ENTRY)
        say('内部層へ潜った。60 秒でガベージコレクションに回収される', 3000)
      }} />
      <StepPad at={TO_META_PAD} label="監視室へ" sub="ポートの開け閉め・ログ解析" color="#40e0c0" onStep={() => teleportTo(META_ENTRY, 0)} />
      <StepPad at={[9.9, 0, 11.3]} label="抜ける" sub="ロビーへ戻る" color="#9aa3ad" onStep={() => {
        endDebuff('抜けた')
        lab.setEntry(false)
        teleportTo(LOBBY_RETURN, 0)
      }} />
    </group>
  )
}

// ───────── 監視室 ─────────
const CLOSED = `閉じています（${RULES.portOpenMs / 1000} 秒だけ開く）`
function MetaRoom() {
  const clock = useServerClock()
  const [, setPort] = useInstanceState<{ until: number }>('raid:port:v1', { until: 0 })
  // 台の札に、いまの開閉と残り秒を出す
  const [port, setLabel] = useState(CLOSED)
  useFrame(() => {
    const next = !raid.portOpen ? CLOSED : raid.b.done.eye ? '開いたまま' : `開いています　あと ${Math.max(0, Math.ceil((raid.portUntil - raid.now) / 1000))} 秒`
    if (next !== port) setLabel(next)
  })
  return (
    <group>
      <StepPad at={META_EXIT_PAD} label="広場へ" sub="" color="#9aa3ad" onStep={() => teleportTo([TO_META_PAD[0], 0, TO_META_PAD[2] + 2], 0)} />
      <Desk at={PORT_DESK} dark size={0.9} id="raid-port" color="#a080ff" text="ポートを開く" sub={port} enabled lit={port !== CLOSED} onPress={() => {
        if (raid.b.status !== 'running' || !raid.member) return say('試合中だけ開けられる')
        setPort({ until: clock.now() + RULES.portOpenMs })
        say('ポートを開いた', 2000)
      }} />
      {[0, 1].map((i) => <Console key={i} i={i} />)}
    </group>
  )
}

/** ログ解析：3 行のうち 1 行が nez-awas の書いた偽ログ（ありえない時刻）。偽ログを押して消すと監視系が削れる */
const LOG_LINES = [
  'ユーザーさま {n} 名がログインしました', 'ワールドの読み込みが完了しました', '広場の負荷が上昇しています', 'ポートの状態を確認しました',
  'アバターの最適化が完了しました', 'インスタンスを再配置しました', '審査キューを処理しました', 'バックアップを取得しました',
]
export function consoleLogs(fight: string, i: number, n: number) {
  const h = hash(`${fight}:console:${i}:${n}`)
  const fake = h % 3
  return [0, 1, 2].map((k) => {
    const hh = (h >>> (k * 5)) % 24, mm = (h >>> (k * 7 + 3)) % 60, ss = (h >>> (k * 3 + 9)) % 60
    const time = k === fake ? `${24 + (hh % 6)}:${String(60 + (mm % 30)).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
    const text = LOG_LINES[(h >>> (k * 4 + 2)) % LOG_LINES.length].replace('{n}', String(100 + ((h >>> k) % 900)))
    return { time, text, fake: k === fake }
  })
}
/** 横から見た形を左右へ引きのばした操作卓。上は斜めの画面、下はすぼまる */
const consoleBody = (() => {
  const s = new Shape()
  s.moveTo(-0.34, 0.1); s.lineTo(0.36, 0.1)
  s.quadraticCurveTo(0.16, 0.42, 0.25, 0.82); s.quadraticCurveTo(0.27, 0.91, 0.16, 0.95)
  s.lineTo(-0.05, 1.74); s.quadraticCurveTo(-0.08, 1.79, -0.14, 1.78)
  s.quadraticCurveTo(-0.2, 1.0, -0.34, 0.1)
  const g = new ExtrudeGeometry(s, { depth: 2.14, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3, curveSegments: 10 })
  // 断面の x を奥行き（手前が +z）に、押し出しを左右に
  g.rotateY(-Math.PI / 2); g.translate(1.07, 0, 0)
  return g
})()
/** 通信記録の 1 行。押せるキーに見せる。偽物だと分かる役の人には赤く出す */
function logKey(time: string, text: string, bad: boolean) {
  const { g, tex } = makeCanvas(1024, 98)
  const bg = g.createLinearGradient(0, 0, 0, 98)
  bg.addColorStop(0, bad ? '#5a1720' : '#17393c'); bg.addColorStop(1, bad ? '#2c0a10' : '#0a1d22')
  g.beginPath(); g.roundRect(4, 6, 1016, 86, 20); g.fillStyle = bg; g.fill()
  g.lineWidth = 3; g.strokeStyle = bad ? '#ff6a5a' : '#3f9e92'; g.stroke()
  g.textBaseline = 'middle'
  g.font = `900 46px ${FONT}`; g.fillStyle = bad ? '#ffb0a0' : '#ffd98a'; g.fillText(time, 30, 51, 210)
  g.font = `bold 42px ${FONT}`; g.fillStyle = bad ? '#ffe2dc' : '#eafff8'; g.fillText(text, 256, 51, 650)
  g.beginPath(); g.roundRect(922, 18, 84, 62, 14); g.fillStyle = bad ? '#ff6a5a' : '#2a6f69'; g.fill()
  g.font = `900 36px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('消す', 964, 51)
  tex.needsUpdate = true
  return tex
}
function Console({ i }: { i: number }) {
  const env = useStudio()
  const [st, setSt] = useInstanceState<{ n: number }>(`raid:console:${i}:v1`, { n: 0 })
  const [battle] = useInstanceState<Battle>('raid:battle:v1', BATTLE0)
  useRosterVersion()
  const at = consoleAt(i)
  const see = CARDS[me.card].seeFake
  const logs = useMemo(() => consoleLogs(battle.fight,i,st.n), [battle.fight,i,st.n])
  const textures = useMemo(() => logs.map((l) => logKey(l.time, l.text, !!see && !!l.fake)), [logs, see])
  useEffect(() => () => textures.forEach(t=>t.dispose()),[textures])
  const press = (k: number) => {
    const b = raid.b
    if (b.status !== 'running' || !raid.member) return say('試合中の参加者だけが解析できる')
    if (!keyOpen(b, 'eye', raid.left, raid.now)) return say('いまは監視系が守られている（幕3・4 で解析できる）')
    setSt((p) => ({ n: (p?.n ?? 0) + 1 }))
    if (logs[k].fake) {
      addDamage(b.fight, 'eye', CARDS[me.card].task)
      say(`偽ログを消した（監視系 −${CARDS[me.card].task}）`, 2000)
    } else {
      applyDebuff('freeze', 2500)
      say('本物のログを消してしまった（しばらく操作できない）', 2500)
    }
  }
  return (
    <group position={at}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[1.1, 0.5, 0.4]} position={[0, 0.5, 0]} />
      </RigidBody>
      <mesh geometry={consoleBody} castShadow><meshStandardMaterial color="#4a3630" roughness={0.4} metalness={0.25} envMap={env} envMapIntensity={0.7} /></mesh>
      {/* 金の縁と、前面の羽板 */}
      {[-1, 1].map((d) => <mesh key={d} position={[d * 1.12, 0.52, 0.36]}><boxGeometry args={[0.035, 0.86, 0.05]} /><meshStandardMaterial color="#ffb03a" metalness={0.95} roughness={0.28} envMap={env} /></mesh>)}
      {[0.3, 0.42, 0.54, 0.66].map((y) => <mesh key={y} position={[0, y, 0.4 - (y - 0.3) * 0.2]}><boxGeometry args={[1.5, 0.028, 0.05]} /><meshStandardMaterial color="#c98a35" metalness={0.9} roughness={0.34} envMap={env} /></mesh>)}
      <mesh position={[0, 0.05, 0]}><boxGeometry args={[2.3, 0.1, 0.86]} /><meshStandardMaterial color="#141b30" roughness={0.45} metalness={0.5} envMap={env} envMapIntensity={0.6} /></mesh>
      <mesh position={[0, 0.115, 0.4]}><boxGeometry args={[2.18, 0.022, 0.03]} /><meshBasicMaterial color="#59e8cc" toneMapped={false} /></mesh>
      <mesh position={[0, 1.345, 0.088]} rotation-x={-0.25}><planeGeometry args={[2.2, 0.76]} /><meshStandardMaterial color="#060c16" roughness={0.18} metalness={0.2} envMap={env} envMapIntensity={0.8} /></mesh>
      {textures.map((tex, k) => {
        return (
          <Interactable key={`${st.n}:${k}`} id={`raid-console-${i}-${k}`} interactionText="このログを偽ログとして消す" onInteract={() => press(k)}>
            <mesh position={[0, 1.565 - k * 0.22, 0.052 + k * 0.056]} rotation-x={-0.25}>
              <planeGeometry args={[2.1, 0.2]} />
              <meshBasicMaterial map={tex} transparent toneMapped={false} />
            </mesh>
          </Interactable>
        )
      })}
    </group>
  )
}

// ───────── 内部層 ─────────
function InnerRoom() {
  return <StepPad at={INNER_EXIT_PAD} label="戻る" sub="広場の抜け殻へ" color="#9aa3ad" onStep={() => (me.shell ? eject('内部層から出た') : teleportTo(ARENA_ENTRY, 0))} />
}

// ───────── 抜け殻 ─────────
function Shells() {
  const users = useUsers()
  const myId = users.localUser?.id ?? 'local'
  return (
    <>
      <ShellOf id={myId} self />
      {users.remoteUsers.map((u: User) => <ShellOf key={u.id} id={u.id} />)}
    </>
  )
}
function ShellOf({ id, self = false }: { id: string; self?: boolean }) {
  const [guard, setGuard] = useInstanceState<number>(`raid:guard:${id}:v1`, 0)
  const clock = useServerClock()
  const g = useRef<Group>(null)
  // 隠しただけだと、見えないまま広場の中央でクリックを横取りする。出ているあいだだけ置く
  const [shown, setShown] = useState(false)
  useEffect(() => {
    raid.guardUntil.set(id, guard)
  }, [id, guard])
  useFrame(() => {
    const r = roster.all().find((x) => x.id === id)
    const s = self ? me.shell : r?.shell
    if (!g.current) return
    const on = !!s && live.zone !== 'inner'
    g.current.visible = on
    if (on !== shown) setShown(on)
    if (s) g.current.position.set(s[0], 0, s[1])
  })
  return (
    <group ref={g} visible={false}>
      {shown && <Interactable id={`raid-shell-${id}`} interactionText="抜け殻を守る（防壁）" enabled={!self} onInteract={() => {
        preferHelp()
        setGuard(clock.now() + CARDS[me.card].guardMs)
        say(`抜け殻に防壁を張った（${CARDS[me.card].guardMs / 1000} 秒）`, 2000)
      }}>
        <mesh position={[0, 0.85, 0]}>
          <capsuleGeometry args={[0.3, 1.1, 4, 12]} />
          <meshStandardMaterial color="#a080ff" transparent opacity={0.4} depthWrite={false} />
        </mesh>
      </Interactable>}
    </group>
  )
}

