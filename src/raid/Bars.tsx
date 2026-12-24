/**
 * 自分の画面だけの戦闘表示：詠唱（ブレイク）の帯・読んで動く大きな文字・仲間の一覧。
 * 見せ場の帯（襲来・大技・部位破壊など）は CutIn、出す時は Moments。
 * 読むだけで、試合の状態は書かない。視野の中の置き場所は Impact と同じ計算。
 */
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import { Quaternion, Vector3, type Camera, type Group, type Mesh, type MeshBasicMaterial, type PlaneGeometry } from 'three'
import { B, CARDS, type CardId } from './content'
import { inClash } from './Clash'
import { raid } from './director'
import { ease, focus, span, TURN, turnT } from './fx'
import { BREAK_MUL, breakOf, type BreakRoom } from './parts'
import { activeInstances, keyOpen, livesLeft, RULES } from './rules'
import { TOUCH } from './attackInput'
import { isDown, me } from './player'
import { BOARD } from './layout'
import { targets } from './combat'
import { BEASTS, speciesOf } from './species'
import { cutProbe } from './CutIn'
import { cue } from './sound'
import { airInstances, airLeft, burstDone, GATHER, HOST_MS, airOpen, INTRO_MS, MOVES, phases, rackLeft, RACK_GAIN, RACK_NAME, ringCount, shieldUp } from './air'
import { drawResults, resultStats } from './Bosses'
import * as phone from './phone'
import { results } from './results'
import { fit, headFollow, screenOf, VR_STRIP, whole } from './screen'
import { roster } from './sync'
import { FONT, makeCanvas, meter, pill, type Pen2D } from './text'

type Panel = Mesh<PlaneGeometry, MeshBasicMaterial>
export const barsProbe = { cast: '', stop: 0, broken: false, banner: '', party: 0, sky: '' }
const ROW = 66, PW = 460
const LAYER = { arena: '広場', inner: '内部', meta: '監視', sky: '空' } as const

function drawCast(g: Pen2D, name: string, time: number, left: number) {
  g.clearRect(0, 0, 1024, 168)
  pill(g, 0, 0, 1024, 168, 'rgba(24,6,18,.88)')
  g.textBaseline = 'middle'
  pill(g, 24, 20, 92, 46, '#ff5a3c')
  g.font = `900 30px ${FONT}`; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('詠唱', 70, 44)
  g.textAlign = 'left'; g.font = `900 44px ${FONT}`; g.fillText(name, 134, 45, 400)
  g.textAlign = 'right'; g.font = `bold 32px ${FONT}`; g.fillStyle = '#8ff0ff'; g.fillText(`攻撃して止める　あと ${Math.ceil(left * 100)}%`, 1000, 45, 430)
  meter(g, 24, 80, 976, 20, time, '#ffb13b', '#ff3b2a')
  meter(g, 24, 112, 976, 36, left, '#2fb8ff', '#8ff6ff')
}
/** 画面の上の帯に出すこと。PC・VR とスマホで、描き方だけを変える */
export interface Strip { name: string; time: string; hurry: boolean; k: number; ink: [string, string]; marks: number[]; text: string; tone: string; rings?: { n: number; mask: number }; burst?: string }
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
export function readSky(): Strip {
  const { b, now } = raid, a = b.air!, whale = a.kind === 'whale', left = Math.max(0, raid.remain)
  const inst = airInstances(b, now), ring = inst.find((i) => i.m === 'ring'), up = shieldUp(b, now), next = inst.find((i) => i.m !== 'ring' && i.t < i.warn), burst = next?.m === 'burst'
  const [text, tone] = airOpen(b, now) ? [`すきだらけ！　ダメージ ${BREAK_MUL}倍`, '#ffe27a'] : next ? [MOVES[next.m].name, '#ffb08a'] : up ? ['シールド中', '#8fe9ff'] : ['', '#fff']
  return {
    name: whale ? 'クラウドくじら' : 'nez-awas', time: mmss(whale ? left : Math.max(0, Math.min(HOST_MS, a.phaseAt + HOST_MS - now) / 1000)), hurry: left < 60, text, tone,
    k: burst ? burstDone(a) : airLeft(a) / a.max, ink: burst ? ['#ff5a9a', '#ffe08a'] : up ? ['#2d6fb0', '#7fd8ff'] : ['#ff4a3c', '#ff9a6a'],
    marks: Array.from({ length: phases(a) - 1 }, (_, i) => (i + 1) / phases(a)), burst: burst ? 'くじらを撃って止める' : undefined,
    rings: ring && { n: ringCount(b), mask: a.rings?.key === ring.key ? a.rings.mask : 0 },
  }
}
export function readGround(room: 'arena' | 'inner'): Strip {
  const { b, now } = raid, key = room === 'arena' ? 'gate' : 'core', left = Math.max(0, raid.remain), done = b.done[key], open = keyOpen(b, key, raid.left, now)
  return {
    name: key === 'core' ? '審判官' : b.act === 1 ? BEASTS[speciesOf(b.species)].name : 'nez-awas', time: mmss(left), hurry: left < 60,
    k: done ? 0 : raid.left[key] / Math.max(1e-6, b.keyMax[key]), ink: !open ? ['#4a5876', '#7485a8'] : key === 'core' ? ['#9a52ff', '#d9a8ff'] : ['#ff4a3c', '#ff9a6a'],
    marks: b.act < 4 && !done ? [0.5] : [], text: done ? '鍵を取り返した' : open ? '' : 'いまは守られている', tone: done ? '#7dffb0' : '#9fb8d8',
  }
}
/** 空の戦い：画面の上に出す敵の体力。広場の大板は、空からは見えない */
const SKY_H = 176
/** VR の帯の上の端（この群の 1 は、正面からの傾き 0.66） */
const STRIP_TOP = Math.tan(VR_STRIP.top) / 0.66
/** VR の帯の下の端。弱点の横の札は、これより下に出す */
export const STRIP_FOOT = STRIP_TOP - (VR_STRIP.w * SKY_H) / 1024
function drawSky(g: Pen2D) {
  const s = readSky(), { rings, burst } = s, a = raid.b.air!, W = 1024
  g.clearRect(0, 0, W, SKY_H); g.textBaseline = 'middle'
  pill(g, 0, 0, W, SKY_H, 'rgba(4,12,30,.82)')
  g.textAlign = 'left'; g.font = `900 40px ${FONT}`; g.fillStyle = '#fff'; g.fillText(s.name, 26, 38, 330)
  g.textAlign = 'right'; g.fillStyle = s.hurry ? '#ff7a66' : '#ffe66d'; g.fillText(s.time, W - 26, 38, 150)
  // いま何が起きているかを、名前だけ
  g.textAlign = 'center'; g.font = `900 34px ${FONT}`; g.fillStyle = s.tone; g.fillText(s.text, 610, 38, 460)
  const y = 70, h = 42, w = W - 52
  if (burst) {
    // 止めるまでの量だけを、いちばん太く出す
    meter(g, 26, y, w, h + 6, s.k, ...s.ink)
    g.textAlign = 'left'; g.font = `900 34px ${FONT}`; g.fillStyle = '#ffd0e4'; g.fillText(burst, 28, 146, 640)
    g.textAlign = 'right'; g.fillStyle = '#fff'; g.fillText(`${Math.floor(s.k * 100)}%`, W - 26, 146)
    return
  }
  meter(g, 26, y, w, h, s.k, ...s.ink)
  for (const i of s.marks) { g.fillStyle = '#fff'; g.fillRect(26 + w * i - 2, y - 5, 5, h + 10) }
  if (rings) {
    const { n, mask } = rings
    g.textAlign = 'left'; g.font = `bold 32px ${FONT}`; g.fillStyle = '#8fe9ff'; g.fillText('輪', 28, 146)
    for (let i = 0; i < n; i++) { g.beginPath(); g.arc(90 + i * 42, 145, 14, 0, 7); g.lineWidth = 6; g.strokeStyle = '#8fe9ff'; g.stroke(); if (mask & (1 << i)) { g.fillStyle = '#d8ffff'; g.fill() } }
    g.fillStyle = '#d5e6ff'; g.fillText(`全部くぐると ダメージ ${BREAK_MUL}倍`, 98 + n * 42, 146, 1024 - 124 - n * 42)
  } else if (a.kind === 'whale') for (let i = 0; i < 3; i++) {
    const x = 26 + i * (w / 3), r = rackLeft(a, i)
    // 壊すと何が起きるかを、壊す前から見せる
    g.textAlign = 'left'; g.font = `bold 27px ${FONT}`; g.fillStyle = r > 0 ? '#ffe0a8' : '#8fdcb4'; g.fillText(`${RACK_NAME[i].slice(0, -4)}　${RACK_GAIN[i]}`, x, 137, w / 3 - 20)
    if (r > 0) meter(g, x, 154, w / 3 - 24, 11, r, '#d9a441', '#ffe49a')
  }
  else { g.textAlign = 'left'; g.font = `bold 30px ${FONT}`; g.fillStyle = '#c6d8f5'; g.fillText('空から落とすと、最後の再起動へ進める', 28, 146) }
}
/** 空のレイドの集合：上がった人数と、始まるまでの時間 */
function readGather() {
  const { b, now } = raid, at = b.air!.gatherAt, here = new Map(raid.present.map((p) => [p.id, p.room]))
  const n = b.members.length, up = b.members.filter((id) => here.get(id) === 'sky').length, left = at && up < n ? Math.max(0, at + GATHER.afterFirst - now) : 0
  return { n, up, mine: raid.myRoom === 'sky', left, wait: left / GATHER.afterFirst }
}
/** 何をすればよいか、あと何人・何秒かを、ロビーにいるうちから出す */
function drawGather(g: Pen2D, xr: boolean) {
  const { n, up, mine, left, wait } = readGather(), W = 1024
  g.clearRect(0, 0, W, SKY_H); g.textBaseline = 'middle'
  pill(g, 0, 0, W, SKY_H, 'rgba(4,20,44,.88)')
  g.textAlign = 'left'; g.font = `900 54px ${FONT}`; g.fillStyle = mine ? '#bff4ff' : '#ffe66d'
  g.fillText(mine ? '仲間を待っている' : xr || TOUCH ? 'フライモードで浮こう' : 'F キーで浮こう', 30, 46, 660)
  g.font = `bold 34px ${FONT}`; g.fillStyle = '#e8f3ff'
  g.fillText(mine ? '飛びまわって慣れておこう' : 'その場で浮くと、雲の上へ移動する', 30, 106, 660)
  g.textAlign = 'right'; g.font = `bold 32px ${FONT}`; g.fillStyle = '#a9d8ff'; g.fillText('雲の上', W - 30, 38)
  g.font = `900 58px ${FONT}`; g.fillStyle = '#fff'; g.fillText(`${up} / ${n} 人`, W - 30, 92, 300)
  if (raid.b.air!.gatherAt && up < n) { meter(g, 30, 140, 760, 22, wait, '#2fb8ff', '#8ff6ff'); g.font = `900 34px ${FONT}`; g.fillStyle = '#8ff6ff'; g.fillText(`あと ${Math.ceil(left / 1000)} 秒`, W - 30, 151) }
}
/** 広場と内部層：敵の近くや、大板が見えない向きのときに、画面の上へ出す体力 */
const strip = { on: false, since: 0, at: new Vector3(), eye: new Vector3() }
function wantStrip(room: 'arena' | 'inner', camera: Camera) {
  const foe = targets.get(room === 'arena' ? 'gate' : 'core')
  if (!foe) return false
  camera.getWorldPosition(strip.eye)
  // 近いと、角や頭が大板の文字にかかる
  if (Math.hypot(foe.center.x - strip.eye.x, foe.center.z - strip.eye.z) < (strip.on ? 18.5 : 17)) return true
  strip.at.fromArray(BOARD[room]).project(camera)
  const k = strip.on ? 0.72 : 0.95
  // 縦長の画面では、大板の左右が切れる
  const e = camera.projectionMatrix.elements
  if (e[0] > e[5] * 1.2) return true
  return strip.at.z > 1 || Math.abs(strip.at.x) > k || Math.abs(strip.at.y) > k
}
function drawGround(g: Pen2D, room: 'arena' | 'inner') {
  const s = readGround(room), W = 1024
  g.clearRect(0, 0, W, SKY_H); g.textBaseline = 'middle'
  pill(g, 0, 0, W, 124, 'rgba(4,12,30,.82)')
  g.textAlign = 'left'; g.font = `900 40px ${FONT}`; g.fillStyle = '#fff'; g.fillText(s.name, 26, 36, 420)
  g.textAlign = 'right'; g.fillStyle = s.hurry ? '#ff7a66' : '#ffe66d'; g.fillText(s.time, W - 26, 36, 150)
  g.textAlign = 'center'; g.font = `900 32px ${FONT}`; g.fillStyle = s.tone; g.fillText(s.text, 610, 37, 420)
  const x = 26, y = 66, w = W - 52, h = 40
  meter(g, x, y, w, h, s.k, ...s.ink)
  for (const i of s.marks) { g.fillStyle = '#fff'; g.fillRect(x + w * i - 2, y - 5, 5, h + 10) }
  g.textAlign = 'right'; g.font = `900 32px ${FONT}`; g.lineWidth = 7; g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,10,28,.75)'; g.fillStyle = '#fff'
  const pct = `${Math.ceil(s.k * 100)}%`
  g.strokeText(pct, x + w - 14, y + h / 2 + 2); g.fillText(pct, x + w - 14, y + h / 2 + 2)
}
function drawBreak(g: Pen2D, left: number) {
  g.clearRect(0, 0, 1024, 168)
  pill(g, 0, 20, 1024, 128, 'rgba(32,22,4,.88)')
  g.textBaseline = 'middle'; g.textAlign = 'left'
  g.font = `900 52px ${FONT}`; g.fillStyle = '#ffe27a'; g.fillText('ひるんだ！', 28, 66)
  g.textAlign = 'right'; g.font = `900 40px ${FONT}`; g.fillStyle = '#fff'; g.fillText(`与えるダメージ ${BREAK_MUL}倍`, 996, 66, 520)
  meter(g, 24, 104, 976, 28, left, '#ffcf4a', '#fff2b0')
}
function drawBanner(g: Pen2D, big: string, small: string, color: string) {
  g.clearRect(0, 0, 1024, 256)
  const back = g.createLinearGradient(0, 0, 1024, 0)
  for (const [s, a] of [[0, 0], [0.25, 0.72], [0.75, 0.72], [1, 0]]) back.addColorStop(s, `rgba(8,12,30,${a})`)
  g.fillStyle = back; g.fillRect(0, 34, 1024, 188)
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
  let px = 118
  do g.font = `900 ${px -= 4}px ${FONT}`
  while (g.measureText(big).width > 900)
  g.lineWidth = 16; g.strokeStyle = '#160a1e'; g.strokeText(big, 512, small ? 104 : 128)
  g.fillStyle = color; g.fillText(big, 512, small ? 104 : 128)
  g.font = `bold 42px ${FONT}`; g.fillStyle = '#fff'; g.fillText(small, 512, 190, 900)
}

export interface Row { id: string; name: string; card: CardId; bars: number; max: number; room: string; down: boolean; aimed: boolean; self: boolean }
function partyRows(): Row[] {
  const { b, now } = raid
  const here = new Map(raid.present.map((p) => [p.id, p.room]))
  const aimed = new Set<string>()
  for (const room of ['arena', 'inner', 'meta'] as const) if (b.act < 6) for (const i of activeInstances(b, now, room)) if (i.def.shape.type === 'target' && i.t < i.warnMs && b.picks[i.key]) aimed.add(b.picks[i.key])
  const all = new Map(roster.all().map((r) => [r.id, r]))
  return b.members.map((id) => {
    const r = all.get(id)
    const card = (b.cards[id] ?? 'user') as CardId
    const down = raid.downIds.has(id)
    return { id, name: r?.name ?? '退室', card, bars: down ? 0 : r?.bars ?? 0, max: r?.barsMax ?? CARDS[card].bars, room: LAYER[here.get(id) as 'arena'] ?? '', down, aimed: aimed.has(id), self: id === raid.myId }
  }).sort((a, c) => Number(c.self) - Number(a.self))
}
function drawParty(g: Pen2D, rows: Row[]) {
  g.clearRect(0, 0, PW, ROW * 8)
  g.textBaseline = 'middle'
  rows.forEach((r, i) => {
    const y = i * ROW, c = CARDS[r.card]
    g.fillStyle = r.aimed ? 'rgba(110,14,22,.9)' : 'rgba(5,14,31,.8)'
    g.beginPath(); g.roundRect(0, y + 3, PW, ROW - 6, 10); g.fill()
    if (r.aimed) { g.strokeStyle = '#ff6a55'; g.lineWidth = 4; g.stroke() }
    pill(g, 9, y + 13, 40, 40, c.color)
    g.fillStyle = '#081121'; g.font = `900 28px ${FONT}`; g.textAlign = 'center'; g.fillText(c.short, 29, y + 34)
    g.textAlign = 'left'; g.font = `bold 27px ${FONT}`; g.fillStyle = r.down ? '#ff8d7c' : '#f1f7ff'
    g.fillText(r.name, 60, y + 23, 262)
    g.textAlign = 'right'; g.font = `bold 23px ${FONT}`; g.fillStyle = r.aimed ? '#ffd0c4' : r.down ? '#ff8d7c' : '#9fb8d8'
    g.fillText(r.aimed ? '標的' : r.down ? '切断' : r.room, PW - 14, y + 23, 100)
    const w = (PW - 74) / Math.max(1, r.max)
    for (let k = 0; k < r.max; k++) {
      g.fillStyle = k < Math.floor(r.bars + 1e-6) ? (r.bars <= 2 ? '#ff6a55' : '#7dffa8') : '#2c3a55'
      g.fillRect(60 + k * w, y + 43, w - 4, 11)
    }
  })
}

export function Bars() {
  const root = useRef<Group>(null), cast = useRef<Panel>(null), banner = useRef<Panel>(null), party = useRef<Panel>(null), sky = useRef<Panel>(null), score = useRef<Panel>(null)
  const art = useMemo(() => ({ cast: makeCanvas(1024, 168), banner: makeCanvas(1024, 256), party: makeCanvas(PW, ROW * 8), sky: makeCanvas(1024, SKY_H), score: makeCanvas(1200, TOUCH ? 972 : 480) }), [])
  useEffect(() => () => { for (const c of Object.values(art)) c.tex.dispose() }, [art])
  const s = useMemo(() => ({ turn: new Quaternion(), fight: '', broken: new Set<string>(), brkAt: 0, at: -1e9, drawn: 0, partyAt: 0, sig: '', left: 1, missed: '', nest: 0, act: 0, sky: 0, phase: -1, open: 0, racks: 0, burst: 0, burstEnd: 0, result: '', scored: '', scoreH: 0, scene: 0, down: false, reconn: 0, go: 0, lost: '', wiped: false }), [])
  useFrame(({ gl, camera, size }, dt) => {
    const g = root.current!, { b, now } = raid, t = performance.now()
    const lost = b.status === 'lost' && raid.member && now < b.endS + RULES.outroMs + 400
    const after = lost || (b.mode === 'sky' && raid.member && b.status !== 'running' && b.status !== 'idle' && now < b.endS + 9500)
    g.visible = (b.status === 'running' || after) && raid.member && !inClash()
    const p = barsProbe
    p.cast = p.banner = ''; p.broken = false; p.party = 0
    if (s.fight !== b.fight) { s.fight = b.fight; s.broken.clear(); s.brkAt = 0; s.at = -1e9; s.phase = -1; s.open = 0; s.racks = 0; s.result = ''; s.act = 0; s.down = false; s.reconn = 0; s.lost = '' }
    // 幕が変わったら、前の幕の見出しは消す
    if (s.scene !== b.act) { s.scene = b.act; s.at = -1e9 }
    if (!g.visible) { focus.strip = Math.max(0, focus.strip - dt * 4); strip.on = false; return }
    const xr = gl.xr.isPresenting, cam = xr ? gl.xr.getCamera() : camera, e = camera.projectionMatrix.elements
    cam.getWorldPosition(g.position)
    cam.getWorldQuaternion(g.quaternion)
    const halfY = xr ? 0.66 : 1 / Math.abs(e[5]), aspect = (xr ? 0.75 : 1 / Math.abs(e[0])) / halfY, depth = xr ? 1.65 : 0.95
    g.children[0].position.z = -depth
    g.children[0].scale.setScalar(depth * halfY)
    // スマホ：本体のスティックとボタンをよけた置き場所。1px は、この群の中で 2/H
    const L = TOUCH && !xr ? screenOf(size) : null, px = L ? 2 / L.H : 0
    const room = raid.myRoom === 'meta' || raid.myRoom === 'sky' ? null : (raid.myRoom as BreakRoom | null)

    // ── 詠唱・ブレイク ──
    const inst = room && activeInstances(b, now, room).find((i) => i.def.shape.type === 'cast' && i.t < i.warnMs)
    const fall = room && breakOf(b, room, now)
    const c = cast.current!
    c.visible = !!inst || !!fall
    if (c.visible) {
      const w = Math.min(1.06, aspect * 1.7)
      if (L) fit(c, L.cast, L, px)
      else { c.scale.set(w, (w * 168) / 1024, 1); c.position.set(0, xr ? -0.4 : -0.54, 0) }
      if (inst) {
        const q = b.casts?.[inst.key], hit = q ? raid.tot[room === 'inner' ? 'core' : 'gate'] - q.from : 0
        const want = q ? Math.max(0, 1 - hit / q.need) : 1
        s.left = inst.t < 200 ? 1 : s.left + (want - s.left) * Math.min(1, dt * 9)
        p.cast = inst.def.id; p.stop = 1 - want
      } else p.broken = true
      if (t - s.drawn > 45) {
        s.drawn = t
        const rest = fall ? 1 - (now - fall.at) / (fall.until - fall.at) : 0
        if (L) { const cw = L.cast.w / L.k, ch = L.cast.h / L.k; if (inst) phone.drawCast(art.cast, cw, ch, inst.def.name, inst.t / inst.warnMs, s.left); else phone.drawBreak(art.cast, cw, ch, rest) }
        else { whole(art.cast); if (inst) drawCast(art.cast.g, inst.def.name, inst.t / inst.warnMs, s.left); else drawBreak(art.cast.g, rest) }
        art.cast.tex.needsUpdate = true
      }
    }

    // ── 大きな文字：読んで、すぐ動くための知らせ ──
    const show = (big: string, small: string, color: string, after = 0) => { drawBanner(art.banner.g, big, small, color); art.banner.tex.needsUpdate = true; s.at = t + after }
    if (lost && s.lost !== b.fight) { s.lost = b.fight; if (now < b.endS + 1500) { show('レイド失敗', b.reason, '#ff8a76'); s.at += 700; cue('boom') } }
    // ── 自分の接続切れと、全員の再接続の残り ──
    const down = isDown(), lives = livesLeft(b), crew = b.members.length > 1
    const wiped = raid.wiped && crew && lives > 0
    if (wiped && !s.wiped) show('全員の接続が切れた', `まもなく 1 人が再接続　あと ${lives} 回`, '#ff8a76', 250)
    s.wiped = wiped
    if (down && !s.down && !lost && !wiped) show('接続が切れた', lives ? (crew ? `仲間が近くに ${CARDS.user.reviveS} 秒いると起きる　再接続 あと ${lives} 回` : `まもなく再接続　あと ${lives} 回`) : crew ? '再接続はもう使えない　仲間に起こしてもらおう' : '再接続はもう使えない', '#ff8a76', 250)
    s.down = down
    if (b.reconn !== s.reconn) { if (b.reconn > s.reconn && !down) show(lives ? `再接続　あと ${lives} 回` : '再接続を使い切った', lives ? '' : crew ? '次からは、仲間が起こすしかない' : '次に体力が 0 になると終わり', lives ? '#ffe08a' : '#ff8a76'); s.reconn = b.reconn }
    if (b.act === 1 && s.go !== b.actStartS && now >= b.actStartS) { s.go = b.actStartS; if (now < b.actStartS + 1500) show('戦闘開始！', `体力 ${me.max}　再接続 あと ${lives} 回`, '#ffe66d') }
    // ── 空の戦い ──
    const a = b.act === 6 && !after && !(b.air?.result && now > b.air.end! + 1500) ? b.air : undefined, panel = sky.current!
    const gather = !!a && a.kind === 'whale' && a.phase === 0
    panel.visible = gather || (!!a && (a.phase > 0 || a.kind === 'host') && now > a.phaseAt - (a.kind === 'host' ? 4000 : INTRO_MS - 1500))
    p.sky = gather ? 'gather' : panel.visible ? 'on' : ''
    // 上の帯の置き場所。VR は案内のすぐ下で、案内と一緒に頭を追う。PC は案内の右、縦長の窓では案内の下
    const lay = (most: number) => {
      if (L) return fit(panel, L.strip, L, px)
      const w = Math.min(xr ? VR_STRIP.w : most, aspect * (aspect < 1 ? 1.9 : 1.05)), h = (w * SKY_H) / 1024
      panel.scale.set(w, h, 1); panel.quaternion.identity()
      panel.position.set(xr || aspect < 1.35 ? 0 : Math.max(0.05, 1.18 - aspect + w / 2), (xr ? STRIP_TOP : 0.965 - (aspect < 1.35 ? 0.2 : 0)) - h / 2, 0)
      if (!xr) return
      const turn = s.turn.copy(g.quaternion).invert().multiply(headFollow(g.quaternion, t, gl.info.render.frame)), far = 1 / halfY
      panel.position.z -= far; panel.position.applyQuaternion(turn); panel.position.z += far; panel.quaternion.copy(turn)
    }
    if (panel.visible) {
      lay(1.36)
      if (t - s.sky > 90) {
        s.sky = t
        if (!L) { whole(art.sky); if (gather) drawGather(art.sky.g, xr); else drawSky(art.sky.g); art.sky.tex.needsUpdate = true }
        else if (!gather) { const q = readSky(); phone.drawStrip(art.sky, L.strip.w / L.k, L.strip.h / L.k, q, a!.kind === 'whale' && !q.rings && !q.burst ? [0, 1, 2].map((i) => rackLeft(a!, i)) : undefined) }
        else { const q = readGather(); phone.drawMeet(art.sky, L.strip.w / L.k, L.strip.h / L.k, q.up, q.n, q.wait, Math.ceil(q.left / 1000), q.mine) }
      }
      panel.material.opacity = 1
    }
    // 地上でも同じ場所に同じ形で出す。向きを変えるたびに点滅しないよう、少し待ってから切り替える
    // 受付AI が大板でしゃべっているあいだは出さない
    const land = b.status === 'running' && b.act < 5 && (turnT() ?? 1e9) >= TURN.end && now >= b.actStartS && (room === 'arena' || room === 'inner') ? room : null
    const wish = !!land && wantStrip(land, cam)
    if (wish === strip.on) strip.since = t
    else if (t - strip.since > (wish ? 220 : 700)) { strip.on = wish; strip.since = t }
    focus.strip = Math.min(1, Math.max(0, focus.strip + (strip.on ? dt : -dt) * 4))
    if (!panel.visible && land && focus.strip > 0) {
      panel.visible = true; p.sky = 'land'; panel.material.opacity = focus.strip
      lay(1.45)
      if (t - s.sky > 120) { s.sky = t; if (L) phone.drawStrip(art.sky, L.strip.w / L.k, L.strip.h / L.k, readGround(land)); else { whole(art.sky); drawGround(art.sky.g, land); art.sky.tex.needsUpdate = true } }
    }
    if (a) {
      const whale = a.kind === 'whale'
      if (s.phase !== a.phase) {
        s.phase = a.phase
        if (whale && a.phase === 0 && now < b.startS + 4000) { show('空のレイド開始', xr || TOUCH ? 'フライモードに切り替えて、雲の上へ' : 'F キーで浮いて、雲の上へ', '#8fe9ff'); cue('finish') }
      }
      if (whale && a.phase === 1 && s.go !== a.phaseAt && now >= a.phaseAt) { s.go = a.phaseAt; if (now < a.phaseAt + 1500) { show('戦闘開始！', 'くじらに近づいて攻撃しよう', '#ffe66d'); cue('finish') } }
      if (a.burst?.end && a.burst.end !== s.burstEnd) { s.burstEnd = a.burst.end; if (now - a.burst.end < 2500 && !a.burst.ok) show('送信された', '体力を立て直そう', '#ff9a8a') }
      if ((a.result ?? '') !== s.result) {
        s.result = a.result ?? ''
        if (a.result === 'loss') { show('逃げられた', '残り時間 −30秒。床が戻るので降りよう', '#ff9a8a'); cue('boom') }
      }
    }
    // 空のレイドの戦績は、その場で見せる
    const board = score.current!
    board.visible = after && (!lost || now > b.endS + 2700)
    if (board.visible) {
      const w = Math.min(1.34, aspect * 1.8), key = [b.fight, Math.floor((now - b.endS) / 600), L?.W, L?.H].join(), tall = L && !L.wide
      if (tall) { const k = Math.min(L.k, L.score.h / s.scoreH || 1); fit(board, { x: L.W / 2 - (L.score.w / L.k) * k / 2, y: L.score.y + (L.score.h - s.scoreH * k) / 2, w: (L.score.w / L.k) * k, h: s.scoreH * k }, L, px) }
      else if (L) fit(board, L.score, L, px)
      else { board.scale.set(w, w * 0.4, 1); board.position.set(0, xr ? -0.1 : lost && aspect < 1 ? 0 : -0.42, 0) }
      board.material.opacity = lost ? ease(span(now, b.endS + 2700, b.endS + 3200)) : ease(span(now, b.endS + 200, b.endS + 700)) * (1 - span(now, b.endS + 8800, b.endS + 9400))
      if (s.scored !== key) {
        s.scored = key
        const { g: q, tex } = art.score, r = results(), won = b.status === 'won'
        if (tall) s.scoreH = phone.drawScore(art.score, L.score.w / L.k, won ? 'レイド達成' : 'レイド失敗', `${B.difficulty[b.diff].name}　${r.rows.length}人　貢献`, won, r, resultStats(r))
        else {
        whole(art.score, 480)
        q.clearRect(0, 0, 1200, 480); pill(q, 0, 0, 1200, 480, 'rgba(7,17,38,.93)'); q.textBaseline = 'middle'
        drawResults(q, 1200, 480, (str, x, y, size, color, align = 'left') => { q.font = `bold ${size}px ${FONT}`; q.fillStyle = color; q.textAlign = align; q.fillText(str, x, y, 1150) })
        tex.needsUpdate = true
        }
      }
    }
    if (cutProbe.on) p.banner = 'cut'
    const age = (t - s.at) / 1000
    const m = banner.current!
    m.visible = age >= 0 && age < 1.9
    if (m.visible) {
      const k = 1 + 0.5 * (1 - ease(span(age, 0, 0.16))), w = (L ? L.banner.w * px : Math.min(1.25, aspect * 1.8)) * k
      m.scale.set(w, w / 4, 1)
      m.position.set(0, (L ? 1 - (L.banner.y + L.banner.h / 2) * px : xr ? -0.2 : -0.3) + 0.03 * age, 0.002)
      m.material.opacity = Math.min(1, age * 9, (1.9 - age) * 4)
      p.banner = 'on'
    }

    // ── 仲間の一覧（2 人以上のとき） ──
    const list = party.current!
    list.visible = b.members.length > 1 && !((L || xr) && board.visible) // スマホと VR の戦績は、一覧の場所まで使う
    if (!list.visible) return
    p.party = b.members.length
    const w = Math.min(0.46, aspect * 0.52), h = (w * ROW * 8) / PW, n = b.members.length
    const small = L && phone.partySize(L.party.h / L.k, n)
    if (L && small) fit(list, { ...L.party, h: small.row * small.show * L.k }, L, px)
    else { list.scale.set(w, h, 1); list.position.set(-aspect * 0.965 + w / 2, 0.62 - h / 2, 0) }
    if (t - s.partyAt < 200) return
    s.partyAt = t
    const rows = partyRows(), sig = JSON.stringify([rows, small, b.act])
    if (sig === s.sig) return
    s.sig = sig
    if (L && small) phone.drawParty(art.party, L.party.w / L.k, small.row, rows, small.show, b.act > 1 && b.act < 5)
    else { whole(art.party); drawParty(art.party.g, rows) }
    art.party.tex.needsUpdate = true
  })
  const mat = (k: keyof typeof art) => <meshBasicMaterial map={art[k].tex} transparent depthTest={false} depthWrite={false} toneMapped={false} />
  return (
    <group ref={root} name="raid-bars" visible={false}>
      <group>
        <mesh ref={party} visible={false} raycast={() => {}} renderOrder={9951} frustumCulled={false}><planeGeometry />{mat('party')}</mesh>
        <mesh ref={sky} visible={false} raycast={() => {}} renderOrder={9950} frustumCulled={false} name="raid-sky-bar"><planeGeometry />{mat('sky')}</mesh>
        <mesh ref={score} visible={false} raycast={() => {}} renderOrder={9954} frustumCulled={false}><planeGeometry />{mat('score')}</mesh>
        <mesh ref={cast} visible={false} raycast={() => {}} renderOrder={9952} frustumCulled={false}><planeGeometry />{mat('cast')}</mesh>
        <mesh ref={banner} visible={false} raycast={() => {}} renderOrder={9953} frustumCulled={false}><planeGeometry />{mat('banner')}</mesh>
      </group>
    </group>
  )
}
