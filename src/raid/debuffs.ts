/**
 * デバフの定義と、この端末だけの状態（同意・方式・いまかかっているデバフ・計測）。
 * 同期はしない。ほかの人へ見せる分は sync.tsx が自分の欄（raid:me:<id>）に書く。
 */
import { useSyncExternalStore } from 'react'

export type Kind = 'freeze' | 'slow' | 'sticky' | 'reverse' | 'delay' | 'rollback' | 'floor' | 'cage' | 'wall' | 'ban'
  | 'heavy' | 'down' | 'loading' | 'invisible' | 'tpose' | 'gravity'
/** move＝移動の乗っ取り、tp＝瞬間移動、local＝自分だけの当たり */
export type Group = 'move' | 'tp' | 'local'
export type Method = 'A' | 'B'

export interface Def {
  label: string
  /** ほかの人の頭の上に出す短い名前 */
  tag: string
  ms: number
  color: string
  group: Group
  /** ほかの人が「助ける」で外せるか */
  helpable?: boolean
  /** そばに 3 秒いると外せる（押すのではなく近づく） */
  revive?: boolean
}

export const DEFS: Record<Kind, Def> = {
  freeze: { label: '応答なし', tag: '応答なし', ms: 4000, color: '#9fd8ff', group: 'move', helpable: true },
  slow: { label: '負荷テスト', tag: '負荷テスト', ms: 8000, color: '#7d6cff', group: 'move' },
  sticky: { label: '押しっぱなし', tag: '入力が戻らない', ms: 6000, color: '#ff9f43', group: 'move' },
  reverse: { label: '操作反転', tag: 'キー配置バグ', ms: 8000, color: '#ff5ea8', group: 'move' },
  delay: { label: '入力遅延', tag: 'ラグ', ms: 8000, color: '#46d2a0', group: 'move' },
  rollback: { label: 'ロールバック', tag: '巻き戻り', ms: 8000, color: '#ffd23f', group: 'tp' },
  floor: { label: '床抜け', tag: '床抜け', ms: 4000, color: '#8b5a2b', group: 'local' },
  cage: { label: '檻', tag: '当たり判定バグ', ms: 5000, color: '#c0c6d0', group: 'local', helpable: true },
  wall: { label: '見えない壁', tag: '透明な壁', ms: 6000, color: '#5ad1ff', group: 'local' },
  ban: { label: 'BAN', tag: 'BAN中', ms: 10000, color: '#ff4040', group: 'tp' },
  heavy: { label: '重い荷物', tag: 'パッチ運搬中', ms: 120000, color: '#b0e57c', group: 'move' },
  down: { label: '接続切れ', tag: '接続切れ', ms: 30000, color: '#8c8c8c', group: 'move', helpable: true, revive: true },
  loading: { label: 'ロード中', tag: 'Now Loading', ms: 5000, color: '#f0f0f0', group: 'local' },
  invisible: { label: 'アバター消失', tag: '透明人間', ms: 8000, color: '#a0e0ff', group: 'local' },
  tpose: { label: 'Tポーズ', tag: 'Tポーズ', ms: 5000, color: '#ffb0f0', group: 'move', helpable: true },
  gravity: { label: '重力バグ', tag: '重力バグ', ms: 8000, color: '#9b7dff', group: 'local' },
}
export const HEAVY_RATE = 0.6

export const SLOW_RATE = 0.4
export const DELAY_MS = 1000
export const ROLLBACK_EVERY = 2500
export const ROLLBACK_BACK = 2000

export interface Active {
  kind: Kind
  seq: number
  /** performance.now() の時刻 */
  start: number
  until: number
  /** サーバー時計での始まり（助けの判定用） */
  startS: number
  /** かかった時の足元と見ている向き（檻・壁の位置） */
  at: [number, number, number]
  yaw: number
  method: Method
}

export interface Summary {
  kind: Kind
  method: Method
  why: string
  /** 動いていた間の 実際の速さ ÷ 入力の速さ の平均（null＝動かしていない） */
  ratio: number | null
  jitterCm: number
  bodyFound: boolean | null
  teleports: number
  ms: number
  /** 実際の向きと入力の向きの cos の平均（1＝同じ向き、−1＝逆） */
  dir?: number | null
  /** 実際の速さの平均（m/s） */
  speed?: number | null
}

interface State {
  consent: boolean
  /** 参加する（戦闘に入る）か。観戦台は戦闘への同意を与えない。 */
  entry: boolean
  method: Method
  active: Active | null
  last: Summary | null
  seq: number
}

let state: State = { consent: false, entry: false, method: 'B', active: null, last: null, seq: 0 }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  emit()
}

export const lab = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l)
    return () => listeners.delete(l)
  },
  setConsent(consent: boolean) {
    set({ consent })
  },
  setEntry(entry: boolean) {
    set({ entry })
  },
  setMethod(method: Method) {
    set({ method })
  },
  apply(kind: Kind, at: [number, number, number], yaw: number, serverNow: number, ms = DEFS[kind].ms) {
    const now = performance.now()
    const seq = state.seq + 1
    set({ seq, active: { kind, seq, start: now, until: now + ms, startS: serverNow, at, yaw, method: state.method } })
    console.info('[raid] かかった', DEFS[kind].label, '方式', state.method)
  },
  /** いまのデバフの残りを ms にする（接続切れ：全滅で早める・使い切って延ばす） */
  setLeft(ms: number) {
    if (state.active) set({ active: { ...state.active, until: performance.now() + ms } })
  },
  /** いまのデバフを外す。summary は計測側（Probe）が渡す */
  clear(summary: Summary | null) {
    if (!state.active) return
    set({ active: null, last: summary ?? state.last })
    if (summary) console.info('[raid] 終わり', JSON.stringify(summary))
  },
}

export function useLab<T>(pick: (s: State) => T): T {
  return useSyncExternalStore(lab.subscribe, () => pick(state), () => pick(state))
}
