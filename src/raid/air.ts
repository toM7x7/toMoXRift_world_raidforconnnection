/**
 * 空の戦い（計算だけ。画面も通信も持たない）。飛ぶのは参加者が自分でフライモードに切り替えて行う。ワールドは飛ばさない。
 *   host  本編の上の難易度。3 つの鍵のあと、nez-awas が広場の床を消して空へ逃げる
 *   whale 空だけのレイド。雲の上のデータセンターを背負ったくじら。足場は無い
 * 敵の位置・技・狙いは時刻から決まり、全員が同じ答えになる。体力・輪・段の進みはまとめ役が書く（advanceAir）。
 */
import { diffOf, hash, type Battle } from './rules'

export type AirKind = 'host' | 'whale'
export type AirMove = 'orb' | 'band' | 'wall' | 'breach' | 'ring' | 'burst'
export type V3 = [number, number, number]
export interface Air {
  kind: AirKind
  /** くじらが巡回を始める時刻。集まるまでの長さに関わらず、同じ向きから近づく */
  baseAt?: number
  /** 0＝集合（くじらだけ）。1〜3＝段 */
  phase: number
  /** 集合：最初の人が上がった時刻。ここから GATHER.afterFirst で始まる */
  gatherAt?: number
  /** 段の技が始まる時刻。それより前は出番の演出 */
  phaseAt: number
  max: number
  hits: Record<string, number>
  /** 段の境目を超えた分（捨てる） */
  spill: number
  /** ラックの傷（くじら）。壊れた時刻 */
  racks: Record<string, [number, number, number]>
  broken: Partial<Record<number, number>>
  rings?: { key: string; mask: number; doneAt?: number }
  ringsDone: number
  /** 夜の大技「一括送信」：締切までに need だけ削ると止まる。from＝始まったときの合計ダメージ */
  burst?: { at: number; from: number; need: number; end?: number; ok?: boolean }
  /** すきだらけの間 */
  open?: { at: number; until: number; by: string }
  result?: 'win' | 'loss'
  end?: number
}

/** 敵のまわりの広さ。c＝中心、r＝動ける半径、k＝輪や技の大きさの倍率 */
export const SKY = {
  host: { c: [0, 16.5, -2] as V3, r: 24, k: 0.72, floor: 1.2, top: 40 },
  whale: { c: [0, 92, 0] as V3, r: 40, k: 1, floor: 66, top: 130 },
} as const
/** 雲海の高さ。これより上を空の戦場とみなす */
export const CLOUD_Y = 62
export const RACKS = 3
export const RACK_GAIN = ['爆撃の数が減る', '輪が 1 つ減る', '壁の穴が広がる'] as const
export const RACK_NAME = ['頭のラック', '背中のラック', '尾のラック'] as const
export const HOST_MS = 90000
export const SKY_LIMIT = { easy: 480, normal: 420, hard: 400, spec: 380 } as const
/** 何人もいるほど固い。1 人で くじら 4 分・空中戦 50 秒 ほど */
export function airMax(kind: AirKind, n: number, hp: number) {
  return (kind === 'whale' ? 430 : 105) * (1 + 0.92 * Math.min(n - 1, 3) + 0.7 * Math.max(0, n - 4)) * hp
}
export const newAir = (kind: AirKind, n: number, hp: number, phase: number, phaseAt: number): Air =>
  ({ kind, phase, phaseAt, max: airMax(kind, n, hp), hits: {}, spill: 0, racks: {}, broken: {}, ringsDone: 0 })

/** 空の戦いが成り立つ場所か（広場の空は、床が消えてからだけ） */
export const airField = { host: false }
export function inSky(x: number, y: number, z: number) {
  if (y > CLOUD_Y - 8) return true
  if (!airField.host) return false
  return y > -3 && y < 48 && Math.abs(x) < 34 && z > -44 && z < 40 && !(z > 14 && y < 6.8 && Math.abs(x) < 10.5)
}

export const phases = (a: Air) => (a.kind === 'whale' ? 3 : 1)
/** いまの段で止まる体力 */
export const airFloor = (a: Air) => a.max * (1 - Math.max(1, a.phase) / phases(a))
export const airLeft = (a: Air) => Math.max(airFloor(a), a.max - (Object.values(a.hits).reduce((s, v) => s + v, 0) - a.spill))
export const rackMax = (a: Air) => a.max * 0.1
export const rackLeft = (a: Air, i: number) => (a.broken[i] ? 0 : Math.max(0, 1 - Object.values(a.racks).reduce((s, v) => s + v[i], 0) / rackMax(a)))
/** 1 人 2 個・4 人 5 個・8 人 8 個 */
export const RINGS_MAX = 8
export const ringCount = (b: Battle) => Math.max(1, Math.min(RINGS_MAX, b.members.length <= 4 ? b.members.length + 1 : b.members.length) - (b.air?.broken[1] ? 1 : 0))

// ───────── 技の並び ─────────
interface Slot { at: number; m: AirMove; /** 難易度の重なり（0〜3）が min 以上・max 以下のときだけ */ min?: number; max?: number }
const TRACK: Record<AirKind, { period: number; slots: Slot[] }[]> = {
  // 床が消えてすぐは、飛び方をつかむ時間。最高難度だけ、谷のすぐあとに壁が来る
  host: [{ period: 92, slots: [{ at: 8, m: 'orb' }, { at: 17, m: 'ring' }, { at: 32, m: 'band' }, { at: 40, m: 'wall' }, { at: 54, m: 'orb' }, { at: 63, m: 'band' }, { at: 64.5, m: 'wall', min: 3 }, { at: 71, m: 'orb', max: 2 }, { at: 79, m: 'orb' }] }],
  whale: [
    { period: 50, slots: [{ at: 1.5, m: 'orb' }, { at: 10, m: 'band' }, { at: 19, m: 'orb' }, { at: 28, m: 'ring' }] },
    { period: 62, slots: [{ at: 1.5, m: 'breach' }, { at: 14, m: 'wall' }, { at: 28, m: 'orb' }, { at: 37, m: 'ring' }, { at: 52, m: 'orb', min: 2 }] },
    { period: 73, slots: [{ at: 1, m: 'wall' }, { at: 8, m: 'orb', min: 2 }, { at: 15.5, m: 'band' }, { at: 23, m: 'breach' }, { at: 35, m: 'orb' }, { at: 43.5, m: 'band' }, { at: 45, m: 'wall', min: 3 }, { at: 51, m: 'orb', max: 2 }, { at: 58.5, m: 'ring' }] },
  ],
}
/** warn＝予告、min＝短くなる限度、after＝当たったあと消えるまで */
export const MOVES: Record<AirMove, { name: string; warn: number; min: number; after: number; bars: number; say: string }> = {
  orb: { name: '集中アクセス', warn: 2700, min: 2100, after: 4600, bars: 2, say: 'アクセスが集中しています' },
  band: { name: '気圧の谷', warn: 4600, min: 3600, after: 1300, bars: 3, say: 'この高さはご利用いただけません' },
  wall: { name: 'ファイアウォール', warn: 4200, min: 3400, after: 8000, bars: 3, say: '許可された通信だけを通します' },
  breach: { name: '急浮上', warn: 5000, min: 4200, after: 5400, bars: 4, say: '緊急浮上します。離れてください' },
  ring: { name: 'シールド', warn: 1100, min: 1100, after: 12500, bars: 0, say: 'ただいま保守中です' },
  burst: { name: '一括送信', warn: 15000, min: 15000, after: 1200, bars: 4, say: 'お預かりした全データを、まとめて送信します' },
}
export interface AirInst { key: string; m: AirMove; t: number; warn: number; total: number; seed: number; at: number }
export const ORB_GAP = 1300
export function orbCount(b: Battle) { return Math.max(1, (diffOf(b.diff).overlap >= 2 ? 4 : 3) - (b.air?.broken[0] ? 1 : 0)) }

export function airInstances(b: Battle, now: number): AirInst[] {
  const a = b.air
  if (!a || b.status !== 'running' || a.result || a.phase < 1 || now < a.phaseAt) return []
  const tr = TRACK[a.kind][Math.min(a.phase, phases(a)) - 1], P = tr.period * 1000, T = now - a.phaseAt
  const d = diffOf(b.diff), out: AirInst[] = [], u = a.burst
  if (u) {
    // 大技の間は、ほかの技を出さない
    const t = now - u.at, M = MOVES.burst
    if (t >= 0 && now < (u.ok ? u.end! : u.at + M.warn + M.after)) return [{ key: `${b.fight}:burst`, m: 'burst', t, warn: M.warn, total: M.warn + M.after, seed: hash(b.fight), at: u.at }]
  }
  for (const loop of [Math.floor(T / P) - 1, Math.floor(T / P)]) {
    if (loop < 0) continue
    tr.slots.forEach((s, i) => {
      if ((s.min ?? 0) > d.overlap || (s.max ?? 9) < d.overlap) return
      const M = MOVES[s.m], warn = Math.max(M.min, M.warn * Math.min(1.25, d.warn)), at = a.phaseAt + loop * P + s.at * 1000, t = now - at
      const key = `${b.fight}:air${a.phase}:${loop * tr.slots.length + i}`
      let total = warn + M.after
      if (s.m === 'ring' && a.rings?.key === key && a.rings.doneAt) total = Math.min(total, a.rings.doneAt - at)
      if (t < 0 || t >= total) return
      // すきだらけの間は、予告中の技が消え、新しい技も来ない（動きだした壁と、急浮上は止まらない）
      const o = a.open
      if (o && s.m !== 'ring' && s.m !== 'breach' && at + warn > o.at && at < o.until) return
      if (u && at + warn > u.at && at < (u.end ?? u.at + MOVES.burst.warn) + 2500) return
      out.push({ key, m: s.m, t, warn, total, seed: hash(key), at })
    })
  }
  return out
}
export const shieldUp = (b: Battle, now: number) => airInstances(b, now).find((i) => i.m === 'ring' && i.t >= i.warn * 0.5)
export const airOpen = (b: Battle, now: number) => { const o = b.air?.open; return o && now >= o.at && now < o.until ? o : null }
/** 敵を削れるか */
export function airHittable(b: Battle, now: number) {
  const a = b.air
  return !!a && b.status === 'running' && !a.result && a.phase >= 1 && now >= a.phaseAt && !shieldUp(b, now) && (airLeft(a) > airFloor(a) + 1e-9 || (!!a.burst && !a.burst.end))
}

const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
const ease = (x: number) => x * x * (3 - 2 * x)
const bits = (seed: number, n: number) => ((seed >>> n) & 1023) / 1023
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

// ───────── 技の形 ─────────
/** 輪の中心と向き（敵の中心を囲む） */
export function ringSpots(b: Battle, seed: number): { p: V3; yaw: number }[] {
  const { c } = SKY[b.air!.kind], n = ringCount(b), a0 = bits(seed, 0) * 6.283
  return Array.from({ length: n }, (_, i) => {
    // くじらの通り道（半径 17）に重ねない。内側と、上・下に交互に置く
    const a = a0 + (i / n) * 6.283, z = bits(seed, 3 + i), far = i % 2 === 1, up = (i >> 1) % 2 ? -1 : 1
    const r = b.air!.kind === 'host' ? 10 + 4 * z : far ? 13 + 3 * z : 6.5 + 2 * z
    const y = b.air!.kind === 'host' ? (far ? 1 : -1) * (1.5 + 4 * z) : far ? up * (10 + 2 * z) : up * 2 * z
    return { p: [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r], yaw: -a + Math.PI / 2 }
  })
}
export const RING_R = 2.1
export const bandUpper = (seed: number) => (seed >>> 5) % 2 === 0
/** 壁：進む向きと、面の中の穴の位置（u＝横、v＝高さ） */
export function wallOf(b: Battle, seed: number) {
  const a = ((seed >>> 4) % 4) * (Math.PI / 2) + Math.PI / 4, big = !!b.air?.broken[2], k = SKY[b.air!.kind].k
  const holes = [-1, 0, 1].map((i) => ({ u: (i * 11 + (bits(seed, 6 + i) - 0.5) * 6) * k, v: (bits(seed, 9 + i * 3) - 0.5) * 13 * k }))
  return { dir: [Math.cos(a), Math.sin(a)] as [number, number], side: [-Math.sin(a), Math.cos(a)] as [number, number], holes, r: (big ? 4.6 : 3.5) * (0.6 + 0.4 * k), from: -36 * k, to: 36 * k }
}
/** 壁が、進む向きの位置 d に届く時刻（技の頭から ms） */
export const wallHit = (w: ReturnType<typeof wallOf>, i: AirInst, d: number) => i.warn + ((d - w.from) / (w.to - w.from)) * (i.total - 500 - i.warn)
export const wallAt = (w: ReturnType<typeof wallOf>, i: AirInst) => w.from + (w.to - w.from) * span(i.t, i.warn, i.total - 500)
/** 急浮上の柱 */
export function breachAt(seed: number): V3 {
  const a = bits(seed, 2) * 6.283, r = 3 + 8 * bits(seed, 9)
  return [SKY.whale.c[0] + Math.cos(a) * r, CLOUD_Y, SKY.whale.c[2] + Math.sin(a) * r]
}
export const BREACH_R = 7.5
export const orbR = (kind: AirKind) => (kind === 'whale' ? 3.6 : 3)

// ───────── 敵の位置と向き ─────────
export interface Pose { p: V3; /** 進む向き（単位ベクトル） */ f: V3; roll: number }
/** 大技のとき、くじらが立つ所と、頭の上の光の玉 */
export const BURST_AT: V3 = [0, 80, 0], BURST_ORB: V3 = [0, 100, 0]
export const burstR = (t: number) => 1 + 5.4 * Math.min(1, Math.max(0, t / MOVES.burst.warn))
/** 止めるまでの進み（0〜1） */
export const burstDone = (a: Air) => (a.burst ? Math.min(1, (Object.values(a.hits).reduce((s, v) => s + v, 0) - a.burst.from) / a.burst.need) : 0)
const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const ORBIT = 17, OMEGA = 0.165
const WIN_R = 25
function cruise(now: number, from: number): Pose {
  const a = ((now - from) / 1000) * OMEGA - 0.55, c = SKY.whale.c
  const y = Math.sin(a * 1.7) * 3.2
  return { p: [c[0] + Math.cos(a) * ORBIT, c[1] - 1 + y, c[2] + Math.sin(a) * ORBIT], f: norm([-Math.sin(a), Math.cos(a * 1.7) * 0.3, Math.cos(a)]), roll: -0.16 }
}
export function whalePose(b: Battle, now: number): Pose {
  const a = b.air!, orbit = cruise(now, a.baseAt ?? b.startS)
  if (a.phase === 0) return { p: [orbit.p[0], CLOUD_Y - 26, orbit.p[2]], f: orbit.f, roll: 0 }
  // 登場：雲から飛び出して、輪に入る
  const intro = a.phase === 1 && now < a.phaseAt ? { t: now - (a.phaseAt - INTRO_MS), warn: 1500, x: [0, CLOUD_Y, INTRO_Z] as V3 } : null
  const br = intro ? null : airInstances(b, now).find((i) => i.m === 'breach')
  if (br) {
    const x = breachAt(br.seed)
    if (br.t < br.warn - 200) {
      const k = ease(span(br.t, 0, br.warn * 0.42))
      return { p: [orbit.p[0], orbit.p[1] - 58 * k * k, orbit.p[2]], f: norm([orbit.f[0], orbit.f[1] - 2.4 * ease(span(br.t, 0, 900)), orbit.f[2]]), roll: orbit.roll }
    }
    return leap(x, br.t - br.warn + 200, orbit, br.total - br.warn + 200)
  }
  if (intro) return intro.t < intro.warn ? { p: [0, CLOUD_Y - 26, INTRO_Z], f: [0, 1, 0], roll: 0 } : leap(intro.x, intro.t - intro.warn, orbit, INTRO_MS - intro.warn)
  if (a.result === 'win') {
    // 外側をゆっくり回る。まんなかに浮いている人から、笑った横顔と全身が見える
    const t = now - a.end!, k = ease(span(t, 0, 4200)), out = 1 + (WIN_R / ORBIT - 1) * k
    return { p: [orbit.p[0] * out, orbit.p[1] + (94 - orbit.p[1]) * k, orbit.p[2] * out], f: norm(mix(orbit.f, [orbit.f[0], 0.05, orbit.f[2]], k)), roll: orbit.roll * (1 - k) + Math.PI * 2 * ease(span(t, 2500, 4200)) }
  }
  // 大技：まんなかで立ち上がり、頭の上にデータを集める
  if (a.burst && now >= a.burst.at) {
    const u = a.burst, end = u.end ?? u.at + MOVES.burst.warn, k = ease(span(now, u.at, u.at + 2600)) * (1 - ease(span(now, end + 600, end + 4200)))
    if (k > 0) return { p: mix(orbit.p, BURST_AT, k), f: norm(mix(orbit.f, [0.12, 1, 0.05], k)), roll: orbit.roll * (1 - k) }
  }
  const o = airOpen(b, now)
  if (o) { const k = ease(span(now, o.at, o.at + 700)) * (1 - ease(span(now, o.until - 800, o.until))); return { ...orbit, p: [orbit.p[0], orbit.p[1] - 1.5 * k, orbit.p[2]], roll: orbit.roll - 0.75 * k } }
  return orbit
}
export const INTRO_MS = 7000, INTRO_Z = -11
/** 雲の下から垂直に飛び出し、宙返りして巡回へ戻る */
function leap(x: V3, t: number, orbit: Pose, total: number): Pose {
  // 頂点は、飛んでいる人の目の高さ。そこで体の全部が見える
  const up = span(t, 0, 2100), y = CLOUD_Y - 26 + 57 * (1 - (1 - up) ** 2.2), top: V3 = [x[0], y, x[2]]
  if (t < 1700) return { p: top, f: [0, 1, 0], roll: 0 }
  const k = ease(span(t, 1700, total)), side: V3 = [orbit.p[0] - x[0], 0, orbit.p[2] - x[2]]
  const arc = mix(top, orbit.p, k); arc[1] += Math.sin(k * Math.PI) * 5
  const turn = ease(span(t, 1700, 1700 + (total - 1700) * 0.7)), s = norm(side)
  const mid = norm([s[0] * Math.sin(turn * 2.2), Math.cos(turn * 2.2), s[2] * Math.sin(turn * 2.2)])
  return { p: arc, f: norm(mix(mid, orbit.f, ease(span(t, 1700 + (total - 1700) * 0.45, total)))), roll: orbit.roll * k }
}
export function hostPose(b: Battle, now: number): Pose {
  const a = b.air!, c = SKY.host.c, rise = ease(span(now, a.phaseAt - 9000, a.phaseAt - 6200)), t = (now - a.phaseAt) / 1000
  const w = ease(span(now, a.phaseAt - 1500, a.phaseAt + 2500)), end = a.result ? ease(span(now, a.end! + 500, a.end! + 3200)) : 0
  const x = Math.sin(t * 0.31) * 6.5 * w, z = Math.sin(t * 0.47 + 1) * 4 * w, y = Math.sin(t * 0.62) * 2 * w
  const up: V3 = [c[0] + x, c[1] - 5.6 + y, c[2] - 7 + z], ground: V3 = [0, 0, -10]
  return { p: mix(mix(ground, up, rise), ground, end), f: [0, 0, 1], roll: 0 }
}

// ───────── まとめ役の集計 ─────────
export interface AirReport { id: string; v: { fight: string; n: number; r: [number, number, number] } | null; ring: { key: string; mask: number } | null }
export const packHits = (fight: string, n: number, r: readonly number[]) => [fight, n.toFixed(2), ...r.map((x) => x.toFixed(2))].join('|')
export function unpackHits(s: unknown): AirReport['v'] {
  if (typeof s !== 'string') return null
  const p = s.split('|'), q = p.slice(1).map(Number)
  return p.length === 5 && q.every((x) => Number.isFinite(x) && x >= 0) ? { fight: p[0], n: q[0], r: [q[1], q[2], q[3]] } : null
}
export const packRing = (key: string, mask: number) => key + '|' + mask
export function unpackRing(s: unknown): AirReport['ring'] {
  if (typeof s !== 'string') return null
  const i = s.lastIndexOf('|'), mask = Number(s.slice(i + 1))
  return i > 0 && Number.isSafeInteger(mask) ? { key: s.slice(0, i), mask } : null
}
export const OPEN_MS = 9000, RACK_MS = 5500
/** 1 回の集計。変わらなければ同じ物を返す。note は記録に残す一言 */
export function advanceAir(b: Battle, now: number, reps: AirReport[]): { air: Air; note?: { g: string; ok: boolean; text: string } } {
  const a = b.air!
  if (a.result || a.phase < 1) return { air: a }
  let next = a
  const hits = { ...a.hits }, racks = { ...a.racks }
  for (const { id, v } of reps) {
    if (!v || v.fight !== b.fight) continue
    if (v.n > (hits[id] ?? 0) + 1e-6) { hits[id] = v.n; next = { ...next, hits } }
    const old = racks[id] ?? [0, 0, 0]
    if (v.r.some((x, i) => x > old[i] + 1e-6)) { racks[id] = v.r.map((x, i) => Math.max(x, old[i])) as [number, number, number]; next = { ...next, racks } }
  }
  if (a.kind === 'host' && now > a.phaseAt + HOST_MS) return { air: { ...next, result: 'loss', end: now }, note: { g: 'air', ok: false, text: 'nez-awas が逃げ切った　残り時間 −30秒' } }
  // 輪
  const ring = airInstances(b, now).find((i) => i.m === 'ring')
  if (ring) {
    const had = next.rings?.key === ring.key ? next.rings : { key: ring.key, mask: 0 }
    const mask = reps.reduce((m, r) => (r.ring?.key === ring.key ? m | r.ring.mask : m), had.mask) & ((1 << ringCount(b)) - 1)
    if (mask !== had.mask || next.rings?.key !== ring.key) next = { ...next, rings: { key: ring.key, mask } }
    if (mask === (1 << ringCount(b)) - 1 && !had.doneAt) {
      next = { ...next, rings: { key: ring.key, mask, doneAt: now }, ringsDone: a.ringsDone + 1, open: { at: now, until: now + OPEN_MS, by: 'ring' } }
      return { air: next, note: { g: 'ring', ok: true, text: 'シールドを消した' } }
    }
  }
  // ラック
  if (a.kind === 'whale') for (let i = 0; i < RACKS; i++) {
    if (next.broken[i] || rackLeft(next, i) > 0) continue
    next = { ...next, broken: { ...next.broken, [i]: now }, open: { at: now, until: Math.max(now + RACK_MS, next.open?.until ?? 0), by: 'rack' + i } }
    return { air: next, note: { g: 'part', ok: true, text: `${RACK_NAME[i]}を破壊　${RACK_GAIN[i]}` } }
  }
  // 大技：夜の体力が半分を切ったら 1 回だけ。シールドや急浮上の途中では始めない
  const total = () => Object.values(next.hits).reduce((s, v) => s + v, 0)
  if (a.kind === 'whale' && a.phase === 3) {
    const u = next.burst
    if (!u && now > a.phaseAt + 6000 && airLeft(next) < next.max / 6 && !airOpen(b, now) && !airInstances(b, now).some((i) => i.m === 'ring' || i.m === 'breach')) return { air: { ...next, burst: { at: now + 700, from: total(), need: next.max * 0.055 } }, note: { g: 'burst', ok: true, text: '一括送信が始まる　15秒で止めよう' } }
    if (u && !u.end && now >= u.at) {
      if (burstDone(next) >= 1) return { air: { ...next, burst: { ...u, end: now, ok: true }, open: { at: now, until: now + OPEN_MS, by: 'burst' } }, note: { g: 'burst', ok: true, text: '一括送信を止めた' } }
      if (now > u.at + MOVES.burst.warn + 400) next = { ...next, burst: { ...u, end: now, ok: false } }
    }
    // 大技の途中では倒せない
    if (u && !next.burst!.end && now >= u.at) return { air: next }
  }
  // 段の境目
  if (now >= a.phaseAt && airLeft(next) <= airFloor(next) + 1e-6) {
    if (next.phase >= phases(next)) return { air: { ...next, result: 'win', end: now }, note: { g: 'air', ok: true, text: a.kind === 'whale' ? 'くじらを止めた' : 'nez-awas を空から落とした' } }
    const sum = Object.values(next.hits).reduce((s, v) => s + v, 0), floor = airFloor(next)
    next = { ...next, spill: Math.max(next.spill, sum - (next.max - floor)), phase: next.phase + 1, phaseAt: now + 4200, open: undefined }
    return { air: next, note: { g: 'phase', ok: true, text: next.phase === 2 ? '夕方になった　くじらが潜りはじめる' : '夜になった　技が重なる' } }
  }
  return { air: next }
}
/** 集合の間：だれかが空に着いてから 15 秒たつか、全員そろったら始める */
export const GATHER = { afterFirst: 15000, giveUp: 180000 } as const

/** 空の開始地点（着いた人から、敵の輪の内側で広がる） */
export function skySpot(i: number): V3 {
  const a = Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.32
  return [SKY.whale.c[0] + Math.cos(a) * 7, SKY.whale.c[1] - 1, SKY.whale.c[2] + Math.sin(a) * 7 + 2]
}
