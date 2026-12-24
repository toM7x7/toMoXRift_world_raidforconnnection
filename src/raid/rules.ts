import { speciesOf, type Species } from './species'
import type { BreakRoom, PartId } from './parts'
import { NEST } from './stageRules'
import { airHittable, newAir, SKY_LIMIT, type Air } from './air'
/**
 * 試合のルール（計算だけ。画面も通信も持たない）。数字は content.ts（balance.json）から読む。
 *
 * 幕：1 受付系 → 2 判断系 → 3 監視系（それぞれ鍵を半分まで）→ 4 自由（残りを好きな順に）→ 5 全員の同意
 * 鍵を取り返すと：受付系＝放置チェックが止まる、監視系＝ポートが開いたまま、判断系＝予告が長くなる
 */
import { B, GIMMICKS, TIMELINE, type Act, type CardId, type GimmickDef, type Layer } from './content'

export type KeyId = 'gate' | 'core' | 'eye'
export const KEY_IDS: KeyId[] = ['gate', 'core', 'eye']
export const KEY_NAME: Record<KeyId, string> = { gate: '受付系', core: '判断系', eye: '監視系' }
export const KEY_LAYER: Record<KeyId, 'arena' | 'inner' | 'meta'> = { gate: 'arena', core: 'inner', eye: 'meta' }
export type DiffId = 'easy' | 'normal' | 'hard' | 'spec'
export const DIFF_IDS: DiffId[] = ['easy', 'normal', 'hard', 'spec']
export const diffOf = (d: DiffId) => B.difficulty[d]
type K3 = Record<KeyId, number>
const zero = (): K3 => ({ gate: 0, core: 0, eye: 0 })

export const RULES = {
  introMs: B.timing.introS * 1000,
  actGapMs: B.timing.actGapS * 1000,
  stayMs: B.layers.inner.stayS * 1000,
  portOpenMs: 30000,
  failPenaltyS: 20,
  outroMs: 16000,
  maxMembers: 8,
  downMs: B.player.downMs,
  downSoloMs: B.player.downSoloMs,
  /** 全員が倒れたとき、回数が残っていれば 1 人目が戻るまで */
  wipeMs: B.player.wipeMs,
  regenEveryMs: B.player.regenEveryMs,
  regenDelayMs: B.player.regenDelayMs,
  shellGuardR: 1.6,
  /** 1〜2人のとき、旧型 管理bot が抜け殻を守れる割合 */
  botGuard: { 1: 0.9, 2: 0.6 } as Record<number, number>,
} as const

/** 全員で使える、再接続の回数。使い切ると、倒れた人は仲間に起こしてもらうしかない */
export const livesOf = (diff: DiffId, n: number) => diffOf(diff).lives + Math.floor(n / 2)
export const livesLeft = (b: Battle) => Math.max(0, livesOf(b.diff, b.members.length) - b.reconn)

export function keyMax(k: KeyId, n: number, diff: DiffId) {
  const K = B.keys[k] as { base: number; perExtra: number; perExtra5?: number }
  return K.base * (1 + K.perExtra * Math.min(n - 1, 3) + (K.perExtra5 ?? K.perExtra) * Math.max(0, n - 4)) * diffOf(diff).hp
}

// ───────── 試合の状態（まとめ役だけが書く） ─────────
export type Status = 'idle' | 'running' | 'won' | 'lost'
/** まとめ役が進捗と決着を保存。交代時にも同じ締切と各自の累計を使う。 */
export interface Clash {
  start: number
  goal: number
  hits: Record<string, number>
  result?: 'win' | 'loss'
  end?: number
}
export const PUSH_MS = 10000
export const PUSH_INTERVAL = 240
export const PUSH_COST = 12
export const pushTotal = (c: Clash) => Object.values(c.hits).reduce((a,b)=>a+b,0)
export function advanceClash(c:Clash,now:number,reports:{id:string;value:number}[]):Clash {
  if(c.result)return c
  // 入力を締め切ったあと0.4秒だけ、送信済みの累計を待つ
  const hits={...c.hits}
  let change=false
  for(const {id,value} of reports){
    if(!Number.isSafeInteger(value) || value <= (hits[id]??0))continue
    hits[id]=Math.min(value,c.goal)
    change=true
  }
  const next=change?{...c,hits}:c
  if(pushTotal(next)>=c.goal)return {...next,result:'win',end:now}
  if(now>=c.start+PUSH_MS+400)return {...next,result:'loss',end:now}
  return next
}
export interface Battle {
  /** sky＝空だけのレイド */
  mode?: 'sky'
  /** 空の戦い（幕6） */
  air?: Air
  /** 幕1 で、広場が巣に変わりはじめた時刻 */
  nestAt?: number
  clash?: Clash
  /** 壊れた部位（壊れた時刻） */
  broken?: Partial<Record<PartId, number>>
  /** 敵が倒れている間（層ごと）。by は止めた技か壊した部位 */
  brk?: Partial<Record<BreakRoom, { at: number; until: number; by: string }>>
  /** 詠唱ごとの、始まったときの合計ダメージと、止めるのに要る量 */
  casts?: Record<string, { from: number; need: number }>
  /** 止めた詠唱の数 */
  stops?: number
  species?: Species // 旧版の試合は溶岩にフォールバック
  fight: string
  status: Status
  startS: number
  /** 参加者（開始のときに確定。ID の小さい順） */
  members: string[]
  cards: Record<string, CardId>
  diff: DiffId
  keyMax: K3
  done: Record<KeyId, boolean>
  act: Act
  actStartS: number
  /** サービス停止までの時計：baseS の時点で remain 秒、rate 倍速で減る */
  clock: { baseS: number; remain: number; rate: number }
  /** まとめ役が見た、参加者ごと・鍵ごとのダメージ（抜けた人の分を残すため） */
  bank: Record<string, K3>
  /** 幕1〜3 で半分を超えて削った分（あふれ）。次の幕へ持ちこさないよう、合計から引く */
  spill: K3
  /** 使った再接続の回数（全員の合計） */
  reconn: number
  /** 人ごとの、使った再接続の回数。抜けた人・入り直した人の分も残す */
  used?: Record<string, number>
  /** まとめ役が選んだ的（ギミックの鍵 → 人の ID） */
  picks: Record<string, string>
  log: { key: string; g: string; ok: boolean; text: string; loss?: Record<string, number> }[]
  endS: number
  reason: string
  seq: number
}
export const BATTLE0: Battle = {
  fight: '', status: 'idle', startS: 0, members: [], cards: {}, diff: 'normal', keyMax: zero(), done: { gate: false, core: false, eye: false },
  act: 1, actStartS: 0, clock: { baseS: 0, remain: B.difficulty.normal.limitS, rate: 1 }, bank: {}, spill: zero(), reconn: 0, used: {}, picks: {}, log: [], endS: 0, reason: '', seq: 0,
}

export function newBattle(fight: string, members: string[], cards: Record<string, CardId>, diff: DiffId, now: number, species: Species = 'magma', mode?: 'sky'): Battle {
  const startS = now + RULES.introMs
  const n = members.length
  if (mode === 'sky') return {
    ...BATTLE0, fight, species: speciesOf(species), mode, status: 'running', startS: now, members: [...members].sort(), cards, diff, act: 6, actStartS: now,
    // 空にそろうまで時計は動かない（Infinity は送れないので遠い先を入れる）
    clock: { baseS: now + 1e9, remain: SKY_LIMIT[diff], rate: 1 }, seq: 1, air: newAir('whale', n, diffOf(diff).hp, 0, now + 1e9),
  }
  return {
    ...BATTLE0, fight, species:speciesOf(species), status: 'running', startS, members: [...members].sort(), cards, diff,
    keyMax: { gate: keyMax('gate', n, diff), core: keyMax('core', n, diff), eye: keyMax('eye', n, diff) },
    act: 1, actStartS: startS, clock: { baseS: startS, remain: diffOf(diff).limitS, rate: 1 }, seq: 1,
  }
}

export function remainS(b: Battle, now: number) {
  if (b.status !== 'running') return b.clock.remain
  return Math.max(0, b.clock.remain - (Math.max(0, now - b.clock.baseS) / 1000) * b.clock.rate)
}
export function reclock(b: Battle, now: number, patch: { minus?: number; rate?: number }): Battle['clock'] {
  return { baseS: Math.max(now, b.clock.baseS), remain: Math.max(0, remainS(b, now) - (patch.minus ?? 0)), rate: patch.rate ?? b.clock.rate }
}

/** 鍵ごとの合計ダメージ（銀行の値と、いま見えている値の大きいほう） */
export function totals(b: Battle, live: (id: string) => Partial<K3> | undefined): K3 {
  const t = zero()
  for (const id of b.members) {
    const l = live(id) ?? {}
    for (const k of KEY_IDS) t[k] += Math.max(b.bank[id]?.[k] ?? 0, l[k] ?? 0)
  }
  return t
}
/** 幕ごとに、鍵の残りがこれより下がらない床 */
/** 幕が進むとき、その幕の鍵のあふれ（半分を超えた分）を記録する */
export function spillAt(b: Battle, k: KeyId, total: number) {
  return Math.max(0, total - (b.spill?.[k] ?? 0) - (b.keyMax[k] - keyFloor(b, k)))
}
export function keyFloor(b: Battle, k: KeyId) {
  if (b.done[k]) return 0
  const half = b.keyMax[k] * B.keys.half
  if (b.act === 1) return k === 'gate' ? half : b.keyMax[k]
  if (b.act === 2) return k === 'core' ? half : k === 'gate' ? half : b.keyMax[k]
  if (b.act === 3) return k === 'eye' ? half : half
  return 0
}
export function keysLeft(b: Battle, t: K3): K3 {
  const out = zero()
  for (const k of KEY_IDS) out[k] = b.done[k] ? 0 : Math.max(keyFloor(b, k), b.keyMax[k] - (t[k] - (b.spill?.[k] ?? 0)))
  return out
}
/** いまその鍵を削れるか */
export function keyOpen(b: Battle, k: KeyId, left: K3, now: number) {
  if (b.act === 6) return k === 'gate' && airHittable(b, now)
  if (b.status !== 'running' || b.clash || now < b.actStartS || b.done[k]) return false
  if (b.act === 1 && k !== 'gate') return false
  if (b.act === 2 && k !== 'core') return false
  if (b.act === 3 && k !== 'eye') return false
  if (b.act === 5) return false
  return left[k] > keyFloor(b, k) + 1e-9
}
/** この幕で半分まで削る鍵（幕4・5 は null） */
export const actKey = (act: Act): KeyId | null => (act === 1 ? 'gate' : act === 2 ? 'core' : act === 3 ? 'eye' : null)
/** 予告の長さの倍率（難易度、判断系を取り返すと 1.3 倍） */
export const warnScale = (b: Battle) => diffOf(b.diff).warn * (b.done.core ? 1.3 : 1)

// ───────── いま出ているギミック ─────────
export interface Instance {
  /** 試合:幕:層:番号（結果・的・「1回だけ」の鍵） */
  key: string
  def: GimmickDef
  layer: Layer
  /** この回が始まってからの ms */
  t: number
  /** 予告の長さ（倍率をかけたもの） */
  warnMs: number
  totalMs: number
  seed: number
}
export function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}
/** 部位を壊した分だけ、技を弱める */
function weaken(b: Battle, def: GimmickDef): GimmickDef {
  const k = b.broken
  if (!k) return def
  if (def.id === 'banAll' && k.gavel) return { ...def, hit: { ...def.hit, bars: 3 } }
  if (b.act === 1 && def.shape.type === 'circle') {
    const n = (k.armL ? 1 : 0) + (k.armR ? 1 : 0)
    if (n) return { ...def, shape: { ...def.shape, r: def.shape.r * (n === 2 ? 0.6 : 0.8) } }
  }
  return def
}
/** その層で、いま出ているギミック（全員が同じ答えになる） */
export function activeInstances(b: Battle, now: number, layer: Layer): Instance[] {
  if (b.status !== 'running' || b.clash) return []
  const track = TIMELINE[b.act][layer]
  const t = now - b.actStartS
  if (!track || t < 0) return []
  const period = track.period * 1000
  const n = b.members.length
  const overlap = diffOf(b.diff).overlap
  const ws = warnScale(b)
  const out: Instance[] = []
  const fall = layer === 'arena' || layer === 'inner' ? b.brk?.[layer] : undefined
  for (const loop of [Math.floor(t / period) - 1, Math.floor(t / period)]) {
    if (loop < 0) continue
    track.slots.forEach((s, i) => {
      if ((s.minOverlap ?? 0) > overlap) return
      const abs = b.actStartS + (loop * track.period + s.at) * 1000
      const id = s.nest && b.nestAt && abs >= b.nestAt ? s.nest : Array.isArray(s.g) ? s.g[loop % s.g.length] : s.g
      // 1幕の各周の初手のみ変更。4幕の受付AIは全種共通。
      const move=b.act===1 && id==='stress'
        ? b.species==='frost'?'iceRing':b.species==='storm'?'thunderCross':id
        : id
      let def = GIMMICKS[move]
      if (!def || n < (def.minN ?? 1)) return
      if (id === 'tether' && b.broken?.scale) return
      def = weaken(b, def)
      if (def.shape.type === 'shell' && b.done.gate) return
      // 同時ジャンプは受付時間が決まっている。移動する技は最低限の猶予を残す。
      const warnMs = def.shape.type === 'jump' ? def.warnMs : Math.max(def.minWarnMs ?? 0, def.warnMs * (def.shape.type === 'cast' ? Math.min(ws, 1.15) : ws)) // 詠唱は、のばしすぎると次の技に重なる
      const totalMs = warnMs + (def.afterMs ?? 800)
      const start = loop * period + s.at * 1000
      // 敵が倒れたら、予告中の技は消え、倒れている間に始まるはずだった技も来ない
      // 巣に変わるあいだも同じ
      if (b.act === 1 && b.nestAt && abs + warnMs > b.nestAt && abs < b.nestAt + NEST.total) return
      if (fall) { const at = b.actStartS + start; if (at + warnMs > fall.at && at < fall.until) return }
      if (t >= start && t < start + totalMs) {
        const key = `${b.fight}:${b.act}:${layer}:${loop * track.slots.length + i}`
        out.push({ key, def, layer, t: t - start, warnMs, totalMs, seed: hash(key) })
      }
    })
  }
  return out
}
