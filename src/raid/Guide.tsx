import type { Pen2D } from './text'
/**
 * 味方からのひとこと。予告は判定と同じ時計・人数・安全範囲を使う。
 * その場でできることを一つだけ示し、移動先の矢印は見ている向きに合わせる。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Quaternion, Vector3, type Mesh } from 'three'
import { attackDistance, attackFacing, targets } from './combat'
import { CARDS, TIMELINE } from './content'
import { lab } from './debuffs'
import { raid, resultOf } from './director'
import { live } from './engine'
import { circleSpots, peopleIn } from './gimmicks'
import {
  cardDesk, DIVE_PAD, ENTRY_DESK, LOBBY_PAD, FIELD, INNER_EXIT_PAD, META_EXIT_PAD, PORT_DESK,
  START_DESK, TO_META_PAD, WATCH_DESK, type Room,
} from './layout'
import { cacheCenter, checks, jointCheck, lanes, safeSpot } from './network'
import { addViewHook } from './Overlays'
import { me } from './player'
import { activeInstances, RULES, type Instance } from './rules'
import { BEASTS, CROSS_HALF, FIELD_Z, INNER_R, OUTER_R, inSafety, speciesOf } from './species'
import { recentBlast } from './Blast'
import { TURN, turnT } from './fx'
import { airInstances, airOpen, wallHit, bandUpper, BREACH_R, breachAt, INTRO_Z, MOVES, orbCount, ORB_GAP, ringSpots, shieldUp, SKY, wallAt, wallOf } from './air'
import { AIR_REACH, airReach, airSpots } from './combat'
import { flyTest, orbNear, skyWatch } from './SkyFight'
import { breakOf } from './parts'
import { PRESS, TOUCH } from './attackInput'
import { headFollow, hold, screenOf, VR_GUIDE } from './screen'
import { dropOf, nearestTile, nesting, onHole } from './stageRules'
import { ALLY, SUPPORT_SPOTS, support, type Ally } from './support'
import { roster } from './sync'
import { FONT, makeCanvas } from './text'

type Point = { x: number; z: number; y?: number }
type Tone = 'next' | 'danger' | 'safe'
type Cue = {
  code: string
  ally: Ally
  label: string
  text: string
  seconds?: number
  target?: Point
  tone?: Tone
  key?: string
}
type Reading = Omit<Cue, 'target'> & {
  at: number
  act: number
  zone: string
  visible: boolean
  target: Point | null
}

// 開発画面の検査用。at はサーバー時刻（ms）。視線を動かすだけでは履歴を増やさない。
export const guideProbe: Reading & { history: Reading[] } = {
  at: 0, act: 0, zone: '', visible: false, code: '', key: '', ally: 'mint',
  label: '', text: '', seconds: undefined, target: null, history: [],
}
const spot = ([x, , z]: number[]): Point => ({ x, z })
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const seconds = (ms: number) => Math.max(0, Math.ceil(ms / 1000))
const heading = (code: string, ally: Ally, label: string, text: string, target?: Point, seconds?: number): Cue =>
  ({ code, ally, label, text, target, seconds })

function forecast(inst: Instance, room: Room, p: Point, now: number, vr: boolean): Cue | null {
  const { def, t, warnMs, seed, key } = inst
  const s = def.shape
  const time = seconds(warnMs - t)
  const cue = (text: string, safe = false, target?: Point, label = def.name, ally: Ally = 'shell'): Cue =>
    ({ code: def.id, key, ally, label, text, seconds: time, target: safe ? undefined : target, tone: safe ? 'safe' : 'danger' })

  if (s.type === 'jump') {
    if (t < s.openMs) return { ...cue('まだ跳ばずに待って！', false, undefined, '全員ジャンプまで', 'raika'), seconds: seconds(s.openMs - t), tone: 'next' }
    if (t >= warnMs) {
      const result = resultOf(key)
      return heading('counting', 'mint', '再起動の同意', result ? (result.ok ? '全員そろったよ！' : '次の合図で再挑戦！') : 'みんなの合図を集計中…')
    }
    const jumped = roster.all().some(r => r.id === raid.myId && r.rep?.jump === key)
    return cue(jumped ? '跳べたよ！ 仲間を待とう' : 'いま全員でジャンプ！', jumped, undefined, '再起動の同意', 'raika')
  }
  if (s.type === 'sweep') {
    const f = FIELD[room]
    const gapX = f.x0 + s.gap + (seed % 1000) / 1000 * (f.x1 - f.x0 - 2 * s.gap)
    const front = f.z0 + (t - warnMs) / s.moveMs * (f.z1 - f.z0)
    if (front > p.z + .5 || t >= warnMs + s.moveMs) return null
    const safe = Math.abs(p.x - gapX) <= s.gap / 2
    return { ...cue(safe ? '緑の線の間で待って' : '緑の線の間へ！', safe, { x: gapX, z: p.z }, '掃除の壁'), seconds: time || undefined }
  }
  if (t >= warnMs) return null
  switch (s.type) {
    case 'circle': {
      const count = (raid.n >= 5 ? s.countAt5 : undefined) ?? s.count ?? 1
      const safe = circleSpots(inst, room, s.r, count).every(c => distance(c, p) >= s.r)
      const name = raid.b.act === 1 && def.id === 'stress' ? BEASTS.magma.move : def.name
      const c = raid.b.act === 1 && speciesOf(raid.b.species) === 'frost' ? '青い円' : '赤い円'
      return cue(safe ? c + 'の外で待って' : c + 'から出て！', safe, undefined, name)
    }
    case 'iceRing': {
      const safe = inSafety(s.type, p.x, p.z)
      const r = Math.hypot(p.x, p.z - FIELD_Z)
      const k = (INNER_R + OUTER_R) / 2 / (r || 1)
      return cue(safe ? '水色の輪で待って' : '水色の輪に入って！', safe, { x: p.x * k, z: FIELD_Z + (r ? p.z - FIELD_Z : 1) * k })
    }
    case 'thunderCross': {
      const safe = inSafety(s.type, p.x, p.z)
      const side = (x: number) => (x < 0 ? -1 : 1) * Math.max(Math.abs(x), CROSS_HALF + 1.2)
      return cue(safe ? '十字の外で待って' : '黄色の十字から出て！', safe, { x: side(p.x), z: FIELD_Z + side(p.z - FIELD_Z) })
    }
    case 'lane': {
      const lane = lanes[seed % lanes.length]
      const safe = safeSpot(s, seed, p)
      return cue('床の ' + lane.name + (safe ? ' で待って' : ' へ移動！'), safe, { x: (lane.x0 + lane.x1) / 2, z: p.z })
    }
    case 'donut': {
      const safe = safeSpot(s, seed, p)
      return cue(safe ? '証言台の円で待って' : '証言台の円に入って！', safe, cacheCenter)
    }
    case 'stack':
    case 'verify': {
      const people = peopleIn(room)
      const { need, got, pads, ok } = jointCheck(s, people, def.hit.bars ?? 0)
      const label = def.name + '　' + got + '/' + need
      if (s.type === 'stack') {
        const inside = distance(p, s) <= s.r + 1e-6
        return cue(inside ? 'Ｂの円で待って' : ok ? '集合できたよ！ そのまま' : 'Ｂ中央の円に集合！', ok, inside ? undefined : s, label, 'mint')
      }
      // 1人なら近い円でよい。2人以上が同じ円に入ったときはID順で1人だけ残す。
      const onPad = checks.findIndex(c => distance(p, c) <= s.r + 1e-6)
      const keep = onPad >= 0 && people.find(q => distance(q, checks[onPad]) <= s.r + 1e-6)?.self
      if (ok || keep) return cue(ok ? '認証できたよ！ そのまま' : 'その円で仲間を待って', ok, undefined, label, 'mint')
      const pad = got ? pads.indexOf(false) : need < 2 ? Number(distance(p, checks[1]) < distance(p, checks[0])) : people.findIndex(q => q.self) % 2
      return cue(need < 2 ? 'どちらかの円に入って' : (pad ? '右' : '左') + 'の円に入って', false, checks[pad], label, 'mint')
    }
    case 'tiles': {
      const start = raid.now - t, tiles = dropOf(raid.b, seed, start + warnMs, start + inst.totalMs)
      const safe = !onHole(tiles, p.x, p.z), [x, z] = safe ? [p.x, p.z] : nearestTile(tiles, p.x, p.z)
      return cue(safe ? 'このマスは残るよ' : '赤いマスから出て！', safe, { x, z })
    }
    case 'spread': {
      const safe = peopleIn(room).every(q => q.self || distance(p, q) >= s.r * 2)
      return cue(safe ? '円が離れたよ！ そのまま' : '仲間の円から離れて！', safe)
    }
    case 'pair': {
      const people = peopleIn(room)
      const a = people[seed % people.length]
      const rest = people.filter(q => q !== a)
      const b = rest[(seed >>> 8) % rest.length]
      if (!a?.self && !b?.self) return null
      const f = FIELD[room]
      const other = !a.self ? a : b ?? { x: (f.x0 + f.x1) / 2, z: (f.z0 + f.z1) / 2 }
      const safe = distance(p, other) >= s.len
      return cue(safe ? '緑の線を保って' : (b ? '相手' : '柱') + 'から ' + s.len + 'm 離れて！', safe)
    }
    case 'shell': {
      const ally = roster.all().find(r => r.shell && raid.b.members.includes(r.id) && raid.now + warnMs - t >= (raid.guardUntil.get(r.id) ?? 0))
      if (!ally?.shell) return null
      const target = { x: ally.shell[0], z: ally.shell[1] }
      const near = distance(p, target) < RULES.shellGuardR
      return cue(near ? '抜け殻のそばで待って' : '紫の抜け殻を押して！', near, target)
    }
    case 'target':
      if (raid.b.picks[key] !== raid.myId) return null
      if (def.id === 'manin') return cue('転送後は「戻る」の円へ')
      if (def.id === 'shinsa') {
        const hint = attack('gate', now, vr)
        return cue(hint.text, false, hint.target, '攻撃停止まで', 'raika')
      }
      if (def.id === 'banAll') {
        if (CARDS[me.card].shield) return cue('盾で受けるよ。そのまま攻撃！', true, undefined, 'あなたが標的')
        const loss = Math.round((def.hit.bars ?? 0) * me.taken)
        if (me.bars > loss) return cue('体力が ' + loss + ' 減るよ', false, undefined, 'あなたが標的')
        return cue('「戻る」の円へ逃げて！', false, spot(INNER_EXIT_PAD), 'あなたが標的')
      }
      return cue('視界が暗くなるよ')
    case 'cast': {
      // 止められるのは攻撃だけ。攻撃の案内を、詠唱の言葉に言いかえて出す
      const core = room === 'inner'
      if (raid.b.casts?.[key] === undefined || !peopleIn(room).some(q => q.self)) return null
      const hint = attack(core ? 'core' : 'gate', now, vr)
      const text = hint.code === 'combo' ? '止まるまで攻撃！' : hint.code === 'attack' ? '攻撃して止めて！' : hint.text
      return { ...cue(text, false, hint.target, def.name + 'を止めよう', 'raika'), tone: hint.code === 'combo' ? 'safe' : 'danger' }
    }
    case 'everyone':
      return cue(def.id === 'load' ? '全員の体力が１減るよ' : '偽の通知は無視してね')
  }
}

/** 線分 a–b と点 c のいちばん近い距離 */
function between(a: Point, b: Point, c: Point) {
  const dx = b.x - a.x, dz = b.z - a.z, k = Math.min(1, Math.max(0, ((c.x - a.x) * dx + (c.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(a.x + dx * k - c.x, a.z + dz * k - c.z)
}
function attack(key: 'gate' | 'core', now: number, vr: boolean): Cue {
  const boss = key === 'core' ? '審判官' : raid.b.act === 1 ? BEASTS[speciesOf(raid.b.species)].name : '受付AI'
  const target = targets.get(key)?.center
  if (now < me.lockUntil) return heading('locked', 'shell', '攻撃再開まで', '敵の攻撃を避けよう', undefined, seconds(me.lockUntil - now))
  if (!target) return heading('ready', 'raika', boss, '登場を待とう')
  const reach = CARDS[me.card].reach
  // 照準や上下の角度は見ない。連撃中に視線を外しても射程内なら攻撃は続く。
  const gap = Math.ceil(attackDistance(key) - reach)
  const left = now < me.comboUntil ? seconds(me.comboUntil - now) : undefined
  if (gap <= 0 && !left && attackFacing(key) && breakOf(raid.b, key === 'core' ? 'inner' : 'arena', raid.now)) return heading('break', 'raika', boss + 'がひるんだ！', 'いまのうちに攻撃！')
  if (left && gap <= 0) return heading('combo', 'raika', boss + '　自動連撃中', '射程内をキープ！', undefined, left)
  if (!attackFacing(key)) return heading('turn', 'raika', boss + '　前方120°', '敵の方を向く', target, left)
  const burst = gap > 0 && target ? recentBlast() : null
  const self = raid.everyone.find(q => q.self)
  if (burst && target && self && between(self, target, burst) < burst.r + .6) return heading('flare', 'shell', '技が消えるまで', '赤い柱に入らず待とう', undefined, left)
  if (gap > 0) return heading('approach', 'raika', boss + '　射程 ' + reach + 'm', 'あと ' + gap + 'm 近づく', target, left)
  return heading('attack', 'raika', boss + '　照準不要', (vr ? 'トリガー' : PRESS) + 'で３秒連撃')
}

const F_KEY = (vr: boolean) => (vr || TOUCH ? 'フライモードに切り替えて' : 'フライモードに（PCはFキー）')
const eyeAt = new Vector3(), lookAt = new Vector3()
/** 空の戦い。目標は上下も持つ。矢印は、見ている画面の中の向き */
function skyCue(p: Point & { y: number }, now: number, vr: boolean): Cue | null {
  const { b } = raid, a = b.air!, host = a.kind === 'host', t = raid.now, { c } = SKY[a.kind], y = p.y + 0.9
  if (a.result) return a.result === 'win' && !host ? null : heading('airEnd', 'mint', '床が戻るよ', 'フライモードを切って降りよう')
  if (host && t < a.phaseAt) return y > 5 ? heading('airReady', 'raika', '床が消えるまで', 'そのまま上で待って', undefined, seconds(a.phaseAt - t)) : { ...heading('airUp', 'shell', F_KEY(vr), '空へ上がって！', { x: p.x, y: 40, z: p.z }, seconds(a.phaseAt - t)), tone: 'danger' }
  if (!host && !a.phase) return heading('airWait', 'mint', '仲間を待っているよ', '飛びまわって慣れておこう')
  if (!host && a.phase === 1 && t < a.phaseAt) return t < a.phaseAt - 5400 ? heading('airIntro', 'raika', '下から来るよ', '正面の雲に注目！', { x: 0, y: 60, z: INTRO_Z }) : heading('airIntro', 'raika', 'くじらが出た！　戦闘開始まで', '目で追いかけて', targets.get('gate')?.center, seconds(a.phaseAt - t))
  if (host && y < 4) return { ...heading('airUp', 'shell', '床が消えた！　' + (vr || TOUCH ? 'フライモードへ' : F_KEY(vr)), '空へ上がって！', { x: p.x, y: 40, z: p.z }), tone: 'danger' }
  const list = airInstances(b, t)
  const risk = (code: string, text: string, safe: boolean, target?: Point, left?: number): Cue => ({ code, key: code, ally: 'shell', label: MOVES[code as 'orb'].name, text, tone: safe ? 'safe' : 'danger', target: safe ? undefined : target, seconds: left })
  // 先に当たる物から案内する
  const orb = orbNear()
  if (orb && orb.left < 2600) {
    const dx = p.x - orb.p[0], dy = y - orb.p[1], dz = p.z - orb.p[2], l = Math.hypot(dx, dy, dz) || 1, k = 14 / l, out = Math.max(1, Math.ceil(-orb.gap))
    return risk('orb', `球の外へ ${out}m`, false, l < 0.4 ? { x: p.x + 14, y, z: p.z } : { x: orb.p[0] + dx * k, y: orb.p[1] + dy * k, z: orb.p[2] + dz * k }, seconds(orb.left))
  }
  for (const i of list) {
    const left = seconds(i.warn - i.t)
    if (i.m === 'burst') {
      const foe = targets.get('gate')?.center, near = airReach(eyeAt, lookAt).near - CARDS[me.card].reach * AIR_REACH
      return { ...heading('burst', 'raika', '一括送信まで', near > 0 ? `くじらへ あと ${Math.ceil(near)}m` : '全員でくじらを攻撃！', foe && { x: foe.x, y: foe.y, z: foe.z }, left), tone: 'danger' }
    }
    if (i.m === 'breach' && i.t < i.warn + 900) {
      const [x, , z] = breachAt(i.seed), d = Math.hypot(p.x - x, p.z - z), safe = d > BREACH_R + 0.6, k = 14 / (d || 1)
      return risk('breach', safe ? '柱の外で待って' : '赤い柱から離れて！', safe, { x: x + (p.x - x || 1) * k, y, z: z + (p.z - z) * k }, left)
    }
    if (i.m === 'band' && i.t < i.warn) {
      const up = bandUpper(i.seed), safe = up ? y < c[1] - 0.6 : y > c[1] + 0.6
      return risk('band', safe ? 'この高さで待って' : up ? '赤い面の下へ！' : '赤い面の上へ！', safe, { x: p.x, y: c[1] + (up ? -30 : 30), z: p.z }, left)
    }
    if (i.m === 'wall') {
      const w = wallOf(b, i.seed), at = wallAt(w, i), dx = p.x - c[0], dz = p.z - c[2], d = dx * w.dir[0] + dz * w.dir[1]
      if (d < at - 0.5) continue
      const u = dx * w.side[0] + dz * w.side[1], v = y - c[1], hole = [...w.holes].sort((q, r) => Math.hypot(q.u - u, q.v - v) - Math.hypot(r.u - u, r.v - v))[0], safe = Math.hypot(hole.u - u, hole.v - v) < w.r - 0.6
      return risk('wall', safe ? '穴の前で待って' : '水色の穴の前へ！', safe, { x: p.x + (hole.u - u) * w.side[0], y: c[1] + hole.v, z: p.z + (hole.u - u) * w.side[1] }, seconds(wallHit(w, i, d) - i.t))
    }
    if (i.m === 'orb' && i.t < i.warn + (orbCount(b) - 1) * ORB_GAP) return { ...risk('orb', '止まらず飛び続けて', true), seconds: undefined }
  }
  const ring = list.find((i) => i.m === 'ring')
  if (ring && shieldUp(b, t)) {
    const mask = a.rings?.key === ring.key ? a.rings.mask : 0
    const rest = ringSpots(b, ring.seed).filter((_, k) => !(mask & (1 << k))).sort((q, r) => Math.hypot(q.p[0] - p.x, q.p[1] - y, q.p[2] - p.z) - Math.hypot(r.p[0] - p.x, r.p[1] - y, r.p[2] - p.z))
    if (rest[0]) return heading('ring', 'mint', 'シールド中　攻撃は届かない', `輪をくぐろう　あと${rest.length}個`, { x: rest[0].p[0], y: rest[0].p[1], z: rest[0].p[2] }, seconds(ring.total - ring.t))
  }
  // 監視権限は、次の技が 2 秒早く分かる
  if (me.card === 'monitor') { const soon = airInstances(b, t + 2000).find((q) => q.t < 2000 && q.m !== 'ring'); if (soon) return { ...heading('soon', 'shell', '監視権限　次の技', MOVES[soon.m].name, undefined, seconds(2000 - soon.t)), tone: 'next' } }
  const foe = targets.get('gate')?.center
  if (!foe || !airSpots.length) return null
  const name = host ? '受付AI' : 'くじら', reach = CARDS[me.card].reach * AIR_REACH, aimAt = { x: foe.x, y: foe.y + (host ? 3.4 : 0), z: foe.z }
  const { near, facing } = airReach(eyeAt, lookAt), gap = Math.ceil(near - reach), run = now < me.comboUntil ? seconds(me.comboUntil - now) : undefined
  if (now < me.lockUntil) return heading('locked', 'shell', '攻撃再開まで', '敵の攻撃を避けよう', undefined, seconds(me.lockUntil - now))
  if (gap > 0) return heading('approach', 'raika', `${name}　射程 ${reach}m`, `あと ${gap}m 近づく`, aimAt, run)
  if (run) return heading('combo', 'raika', name + '　自動連撃中', '射程内をキープ！', undefined, run)
  if (!facing) return heading('turn', 'raika', name, '敵の方を向く', aimAt)
  return airOpen(b, t) ? heading('break', 'raika', 'すきだらけ！', 'いまのうちに攻撃！') : heading('attack', 'raika', name, (vr ? 'トリガー' : PRESS) + 'で３秒連撃')
}
function objective(room: Room, p: Point, now: number, vr: boolean): Cue {
  const { b, portOpen, portUntil } = raid
  const port = portOpen && !b.done.eye ? seconds(portUntil - raid.now) : undefined
  const gate = b.act === 1 || (b.act === 4 && !b.done.gate)
  const core = b.act === 2 || (b.act === 4 && !b.done.core)
  const eye = b.act === 3 || (b.act === 4 && !b.done.eye)
  if (room === 'inner') {
    if (core) return attack('core', now, vr)
    return heading('exitInner', 'mint', eye ? '次は監視室へ' : '接続広場へ', '「戻る」の円を踏む', spot(INNER_EXIT_PAD))
  }
  if (room === 'meta') {
    if (eye) {
      const near = distance(p, checks[0]) < distance(p, checks[1]) ? 0 : 1
      return heading('fakeLog', 'mint', '操作卓の偽ログを消そう', '24時以降の行を押す', checks[near])
    }
    if (core && !portOpen) return heading('openPort', 'mint', '内部層への入口を開こう', '「ポートを開く」を押す', spot(PORT_DESK))
    return heading('exitMeta', 'mint', core ? 'ポート開通！ 次はダイブ' : '接続広場へ', '「広場へ」の円を踏む', spot(META_EXIT_PAD), core ? port : undefined)
  }
  if (gate) return attack('gate', now, vr)
  if (core && portOpen) return heading('dive', 'mint', 'ポート開通！ 内部層へ', '「ダイブ」の円を踏む', spot(DIVE_PAD), port)
  return heading('toMeta', 'mint', eye ? '偽ログを探そう' : 'ポートを開けに行こう', '「監視室へ」の円を踏む', spot(TO_META_PAD))
}

const pick = { since: 0, done: false }
function nextCue(now: number, vr: boolean): Cue | null {
  const { b, myRoom, member } = raid
  const { active, consent, entry } = lab.get()
  if (live.zone === 'lobby') {
    if (b.status === 'running') {
      if (active?.kind === 'down' && member) return heading('down', 'mint', '接続が切れたよ', me.lives > 0 ? '再接続を待とう' : '仲間にまかせよう', undefined, me.lives > 0 ? seconds(active.until - now) : undefined)
      if (b.mode === 'sky' && ((member && consent) || skyWatch.on)) return heading('skyUp', 'raika', F_KEY(vr), '浮くと雲の上へ上がれるよ')
      if (member && consent) return heading('return', 'mint', '接続広場に復帰', '「戻る」の円を踏む', spot(LOBBY_PAD))
      return heading('watch', 'mint', '戦闘中　次の回から参加', '「観戦する」で応援！', spot(WATCH_DESK))
    }
    // 武器を選ばずに始めてしまわないよう、参加した直後に一度だけ
    if (!entry) pick.since = 0
    else if (consent && !pick.done) {
      pick.since ||= now
      if (me.card !== 'user' || now - pick.since > 12000) pick.done = true
      else return heading('pickCard', 'raika', 'そのままでも戦えるよ', '左の台で武器を選ぼう', spot(cardDesk(3)))
    }
    if (entry && consent && raid.previewAir && !flyTest.done) return heading('flyTest', 'raika', F_KEY(vr), 'ここで一度 浮いてみよう')
    if (entry && consent) return heading('start', 'raika', '参加者がそろったら', '「戦闘開始」を押す', spot(START_DESK))
    return heading('entry', 'mint', '説明を読んで同意したら', '「参加する」を押す', spot(ENTRY_DESK))
  }
  if (!member || !consent || !myRoom || b.status !== 'running') return null
  const p = raid.present.find(q => q.self)
  if (!p) return null
  if (active?.kind === 'down') return me.lives > 0 || active.until - now < 60000 ? heading('down', 'mint', '接続が切れたよ', raid.b.members.length > 1 && !raid.wiped ? '仲間を待つか、再接続を待とう' : '再接続を待とう', undefined, seconds(active.until - now)) : heading('down', 'mint', '再接続はもう使えない', raid.b.members.length > 1 ? '仲間に起こしてもらおう' : 'ここまで…')
  if (active?.kind === 'loading') return heading('loading', 'shell', '視界の復帰まで', 'その場で待ってね', undefined, seconds(active.until - now))
  if (b.act === 6 && b.air) {
    if (myRoom !== 'sky') return null
    const friend = raid.present.find(q => !q.self && q.room === 'sky' && raid.downIds.has(q.id))
    const c = skyCue(p, now, vr)
    return friend && c && c.tone !== 'danger' && c.code !== 'ring' ? heading('revive', 'mint', '仲間の接続が切れたよ', 'そばに ' + CARDS[me.card].reviveS + '秒いよう', friend) : c
  }
  if (b.act === 5 && b.done.eye && b.air && raid.now < b.actStartS - 1000 && (p.y > 1.2)) return heading('airEnd', 'mint', '床が戻ったよ', 'フライモードを切って降りよう', undefined, seconds(b.actStartS - raid.now))
  if (b.act === 1 && b.actStartS > raid.now) {
    return heading('intro', 'raika', '開戦まで　照準は不要', '敵の方を向いて' + (vr ? 'トリガー' : PRESS), targets.get('gate')?.center, seconds(b.actStartS - raid.now))
  }
  const turn = turnT()
  if (turn !== null && myRoom === 'arena' && turn < TURN.reveal + 3400) {
    // 見せ場では黙る。大板のせりふを読み終えるころに、ひとこと驚く
    return turn < TURN.reveal + 1000 ? null : heading('betrayal', 'shell', 'ユーザーって、ぼくたち！？', '受付AIに裏切られた！')
  }
  if (nesting(b, raid.now) && myRoom === 'arena') return heading('nest', 'shell', BEASTS[speciesOf(b.species)].name + 'の巣になる', '壁ぎわから離れて！', { x: 0, z: 1 })
  // 回避・協力を最優先。層固有の攻撃と全体攻撃が重なったら、自分で避けられる方を見せる。
  for (const layer of [myRoom, 'all'] as const) {
    for (const inst of activeInstances(b, raid.now, layer)) {
      const notice = forecast(inst, myRoom, p, now, vr)
      if (notice) return notice
    }
  }
  // 監視権限は、次の技が 2 秒早く分かる（どの層でも）
  if (me.card === 'monitor') for (const layer of [myRoom, 'all'] as const) {
    const soon = activeInstances(b, raid.now + 2000, layer).find(i => i.t < 2000)
    if (soon) return { ...heading('soon', 'shell', '監視権限　次の技', soon.def.name, undefined, seconds(2000 - soon.t)), tone: 'next' }
  }
  if (b.act === 5) {
    const track = TIMELINE[5].all!
    const t = raid.now - b.actStartS - track.slots[0].at * 1000
    const remaining = t < 0 ? -t : track.period * 1000 - t % (track.period * 1000)
    return heading('readyJump', 'raika', '次の予告まで', '全員ジャンプの準備！', undefined, seconds(remaining))
  }
  if (active?.kind === 'freeze') return heading('freeze', 'mint', '移動再開まで', 'そのまま待ってね', undefined, seconds(active.until - now))
  if (me.lastHurt > 0 && now - me.lastHurt < 2400 && me.bars < me.max) {
    if (myRoom === 'arena' && raid.now >= support.readyAt)
      return heading('heal', 'mint', '被弾！ 体力を２回復', '緑のミントの円を踏む', spot(SUPPORT_SPOTS.mint))
    return heading('hurt', 'mint', '被弾！ 体力 ' + me.bars + ' / ' + me.max, '避け続けると回復するよ')
  }
  const friend = raid.present.find(q => !q.self && q.room === myRoom && raid.downIds.has(q.id))
  if (friend) return heading('revive', 'mint', '仲間の接続が切れたよ', '緑の円に ' + CARDS[me.card].reviveS + '秒立つ', friend)
  return objective(myRoom, p, now, vr)
}

type Pen = Pen2D
const W = 1120, H = 200
const ink = '#0c2142'
const sides = [-1, 1]

function oval(g: Pen, color: string, x: number, y: number, rx: number, ry = rx, rotation = 0) {
  g.fillStyle = color
  g.beginPath()
  g.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2)
  g.fill()
}
function path(g: Pen, color: string, d: string) {
  g.fillStyle = color
  g.fill(new Path2D(d))
}
function box(g: Pen, color: string, x: number, y: number, w: number, h: number, r: number) {
  g.fillStyle = color
  g.beginPath()
  g.roundRect(x, y, w, h, r)
  g.fill()
}

/** 広場にいる3体の特徴を、そのまま小さな丸い似顔絵にする。 */
function portrait(g: Pen, ally: Ally) {
  g.save()
  g.translate(95, 99)
  oval(g, ink, 0, 4, 89)
  oval(g, '#fff', 0, 0, 84)
  oval(g, ALLY[ally].color, 0, 0, 79)
  if (ally === 'shell') {
    for (const s of sides) {
      oval(g, '#1b68d9', 63 * s, 8, 13, 23)
      oval(g, '#1b68d9', 43 * s, -40, 4, 20, s * .32)
      oval(g, '#2664b6', 48 * s, -55, 10)
      oval(g, '#deffff', 48 * s, -56, 7)
    }
    box(g, '#2d82de', -63, -35, 126, 91, 31)
    box(g, '#fff', -61, -36, 122, 84, 28)
    box(g, '#49dffe', -53, -29, 106, 69, 23)
    box(g, '#0b1b45', -49, -25, 98, 61, 20)
    for (const s of sides) {
      oval(g, '#77ffff', 20 * s, 1, 7, 14)
      oval(g, '#fff', 20 * s, -5, 3, 5)
      oval(g, '#ffae6f', 32 * s, 17, 7, 3)
    }
    path(g, '#a8ffff', 'M-8 14 Q0 21 8 14 Q0 29 -8 14')
  } else {
    if (ally === 'mint') {
      oval(g, '#0eaf78', 0, 5, 67, 59)
      oval(g, '#fff4ce', 0, 14, 56, 48)
      path(g, '#168759', 'M-3 -38 L-9 -66 L-3 -66 L4 -38')
      path(g, '#59d453', 'M-6 -57 Q-34 -50 -46 -80 Q-22 -85 -6 -57')
      path(g, '#aff844', 'M-5 -56 Q5 -86 35 -80 Q29 -56 -5 -56')
      path(g, '#2cde7f', 'M0 -46 Q-54 -49 -63 1 Q-20 -7 0 -40 Q22 -7 62 -10 Q49 -48 0 -46')
      for (let i = 0; i < 5; i++) {
        const a = 2 * Math.PI * i / 5
        oval(g, '#fff', -42 + Math.sin(a) * 12, -30 + Math.cos(a) * 12, 8, 10, -a)
      }
      oval(g, '#ffb91c', -42, -30, 9)
      path(g, '#793f39', 'M-10 30 Q0 37 10 30 Q0 48 -10 30')
    } else {
      oval(g, '#ffa322', 0, 9, 65, 59)
      oval(g, '#ffce35', 0, 3, 64, 57)
      path(g, '#ff8b10', 'M-37 -35 Q-20 -80 22 -86 L5 -38')
      path(g, '#ffed58', 'M-16 -36 Q0 -66 53 -68 L20 -33')
      path(g, '#222d59', 'M-78 -39 L0 -6 L78 -39 L52 10 L0 21 L-52 10Z')
      for (const s of sides) oval(g, '#fff8d8', s * 24, 17, 30, 31)
      path(g, '#db561c', 'M-17 25 L0 18 L17 25 L0 42Z')
      path(g, '#ff9920', 'M-17 25 L0 14 L17 25 L0 31Z')
    }
    for (const s of sides) {
      oval(g, ink, s * 22, 10, 10, 14)
      oval(g, ally === 'mint' ? '#12b295' : '#e58525', s * 22, 17, 6, 4)
      oval(g, '#fff', s * 22 - 3, 4, 4)
      oval(g, '#ff9172', s * 37, 26, 9, 4)
    }
  }
  g.restore()
}

/** least：小さい字の下限。画面の上で 12px を切らないようにする */
function paint(g: Pen, c: Cue, direction: number | null, least: number) {
  const timed = !!c.seconds
  const color = c.tone === 'safe' ? '#87ffbc' : c.tone === 'danger' ? '#ffaf81' : ALLY[c.ally].color
  const dark = c.tone === 'safe' ? '#065e45' : c.tone === 'danger' ? '#9d2d19' : ink
  g.clearRect(0, 0, W, H)
  box(g, ink, 202, 12, 908, 180, 48)
  path(g, ink, 'M218 59 L158 103 L218 141Z')
  box(g, '#f9fcff', 210, 19, 892, 160, 41)
  path(g, '#f9fcff', 'M222 69 L172 103 L222 130Z')
  portrait(g, c.ally)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  box(g, ink, 240, 33, 159, 49, 25)
  g.font = `bold ${Math.max(35, least)}px ` + FONT
  g.fillStyle = ALLY[c.ally].color
  g.fillText(ALLY[c.ally].name, 319, 59)
  const right = timed || direction !== null ? 942 : 1070
  g.textAlign = 'left'
  g.fillStyle = dark
  g.font = `bold ${Math.max(38, least)}px ` + FONT
  g.fillText(c.label, 418, 59, right - 425)
  g.font = 'bold 64px ' + FONT
  g.fillText(c.text, 240, 126, right - 240 - (timed && direction !== null ? 91 : 0))
  if (timed || direction !== null) {
    oval(g, dark, 1017, 99, 68)
    oval(g, color, 1017, 99, 62)
  }
  if (timed) {
    g.fillStyle = ink
    g.textAlign = 'center'
    g.font = 'bold 76px ' + FONT
    g.fillText(String(c.seconds), 1017, 86, 100)
    g.font = `bold ${Math.max(31, least)}px ` + FONT
    g.fillText('秒', 1017, 135)
  }
  if (direction !== null) {
    g.save()
    g.translate(timed ? 905 : 1017, timed ? 123 : 99)
    if (timed) g.scale(.7, .7)
    g.rotate(direction)
    path(g, dark, 'M0 -46 L39 24 Q42 32 34 30 L0 16 L-34 30 Q-42 32 -39 24Z')
    g.restore()
  }
}

function record(c: Cue | null) {
  const key = c?.key ?? ''
  const act = raid.b.status === 'running' ? raid.b.act : 0
  const prev = guideProbe
  if (prev.visible === !!c && prev.zone === live.zone && prev.act === act &&
      (!c || (prev.code === c.code && prev.key === key && prev.label === c.label && prev.text === c.text &&
        prev.tone === c.tone && prev.seconds === c.seconds))) return false
  const item: Reading = {
    visible: !!c, at: raid.now, zone: live.zone, act, key, code: c?.code ?? '', ally: c?.ally ?? 'mint',
    label: c?.label ?? '', text: c?.text ?? '', tone: c?.tone, seconds: c?.seconds,
    target: c?.target ? { x: c.target.x, z: c.target.z } : null,
  }
  Object.assign(guideProbe, item)
  guideProbe.history.push(item)
  if (guideProbe.history.length > 128) guideProbe.history.shift()
  return true
}

const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), VR_GUIDE.up)
const ignorePointer = () => {} // 味方の案内がトリガーやクリックを拾わないようにする。

export function Guide({ hidden }: { hidden?: () => boolean } = {}) {
  const mesh = useRef<Mesh>(null)
  const cv = useMemo(() => makeCanvas(W, H), [])
  const offset = useMemo(() => new Vector3(), [])
  const turned = useMemo(() => new Quaternion(), [])
  const frame = useRef({ at: -Infinity, arrow: null as number | null, vr: false, least: 0 })
  useEffect(() => () => { cv.tex.dispose(); record(null) }, [cv])
  // ポータルや鏡の中には自分用の案内を写さない。
  useEffect(() => addViewHook({
    other: () => {
      const m = mesh.current
      if (!m?.visible) return
      m.visible = false
      return () => { m.visible = true }
    },
  }), [])

  useFrame(({ camera, gl, size }) => {
    const m = mesh.current
    if (!m) return
    if (hidden?.()) {
      m.visible = false
      record(null)
      frame.current.at = -Infinity
      return
    }
    const vr = gl.xr.isPresenting
    const cam = vr ? gl.xr.getCamera() : camera
    const phone = TOUCH && !vr ? screenOf(size) : null
    const least = vr ? 0 : Math.min(45, Math.ceil(12.4 * W / (phone?.guide.w ?? Math.min(size.height * .54, size.width * .95))))
    cam.getWorldPosition(m.position)
    cam.getWorldQuaternion(m.quaternion)
    const reset = !m.visible || vr !== frame.current.vr
    frame.current.vr = vr
    if (Math.abs(raid.now - frame.current.at) >= 65 || reset) {
      frame.current.at = raid.now
      eyeAt.copy(m.position); lookAt.set(0, 0, -1).applyQuaternion(m.quaternion)
      const c = nextCue(performance.now(), vr)
      const changed = record(c)
      m.visible = !!c
      if (!c) return
      const p = raid.everyone.find(q => q.self) ?? m.position
      let arrow: number | null = null
      if (c.target?.y !== undefined) {
        // 空：正面に見えている物は画面の中の向き、うしろの物は左右のどちらへ振り向くか
        const v = offset.set(c.target.x, c.target.y, c.target.z).sub(m.position)
        const far = v.length()
        v.applyQuaternion(turned.copy(m.quaternion).invert())
        const off = Math.hypot(v.x, v.y)
        if (far > 1.5 && (v.z > 0 || off > -v.z * 0.16)) arrow = Math.round((v.z > 0 && Math.abs(v.y) < Math.hypot(v.x, v.z) ? Math.sign(v.x || 1) * Math.PI / 2 : Math.atan2(v.x, v.y)) / (Math.PI / 8)) * (Math.PI / 8)
      } else if (c.target && distance(p, c.target) > (c.code === 'turn' ? .01 : .65)) {
        const forward = offset.set(0, 0, -1).applyQuaternion(m.quaternion)
        const yaw = Math.atan2(forward.x, -forward.z)
        const relative = Math.atan2(c.target.x - p.x, p.z - c.target.z) - yaw
        const step = Math.PI / 8
        arrow = Math.round(relative / step) * step
      }
      if (changed || arrow !== frame.current.arrow || least !== frame.current.least) {
        frame.current.arrow = arrow
        frame.current.least = least
        paint(cv.g, c, arrow, least)
        cv.tex.needsUpdate = true
      }
    }
    if (!m.visible) return
    if (vr) {
      // 足元の移動は遅らせない。矢印・攻撃方向の計算には、なめらかにする前の頭の向きを使う。
      m.quaternion.copy(headFollow(m.quaternion, performance.now(), gl.info.render.frame)).multiply(tilt)
      m.position.add(offset.set(0, 0, -VR_GUIDE.far).applyQuaternion(m.quaternion))
      m.scale.set(VR_GUIDE.w, VR_GUIDE.w * H / W, 1)
      return
    }
    const z = 1.5
    if (phone) return hold(m, phone.guide, phone, camera, z)
    // PC は縦横どちらの窓でも画面内に収める。
    const projection = cam.projectionMatrix.elements
    const viewHeight = 2 * z / Math.abs(projection[5])
    const viewWidth = 2 * z / Math.abs(projection[0])
    const w = Math.min(viewHeight * .54, viewWidth * .95)
    const h = w * H / W
    const y = viewHeight * .457 - h / 2
    // 横長の画面では左上へ。正面の大板とボスの顔を隠さない
    const x = viewWidth > viewHeight * 1.35 ? -viewWidth / 2 + w / 2 + viewHeight * .035 : 0
    m.position.add(offset.set(x, y, -z).applyQuaternion(m.quaternion))
    m.scale.set(w, h, 1)
  })
  return (
    <mesh ref={mesh} name="raid-guide" renderOrder={10001} raycast={ignorePointer} frustumCulled={false} visible={false}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={cv.tex} transparent depthTest={false} depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
