/**
 * 部位破壊・詠唱止め・ブレイク（計算だけ）。
 *   部位   … 敵の体に付いた、壊せる所。視線にいちばん近い部位へ攻撃が入り、壊すと敵の技が弱くなる
 *   詠唱   … 長い予告の大技。時間内に決まった量のダメージを入れると止まり、敵が倒れる（ブレイク）
 *   ブレイク … 敵が倒れている間。その層の技は止まり、与えるダメージが増える
 * まとめ役が broken・brk・casts を試合の欄に書き、全員が同じ式で同じ物を見る。
 */
import { B, CARDS, type CardId } from './content'
import type { Battle, KeyId } from './rules'
import type { Species } from './species'

export type PartId = 'horn' | 'armL' | 'armR' | 'mask' | 'gavel' | 'scale'
export type BreakRoom = 'arena' | 'inner'
interface PartDef { key: 'gate' | 'core'; name: string | Record<Species, string>; share: number; gain: string }
export const PARTS: Record<PartId, PartDef> = {
  horn: { key: 'gate', name: '角', share: 0.24, gain: '大技を止めやすくなった' },
  armL: { key: 'gate', name: { magma: '左腕', frost: '左の翼', storm: '左の腕輪' }, share: 0.2, gain: '攻撃の円が小さくなった' },
  armR: { key: 'gate', name: { magma: '右腕', frost: '右の翼', storm: '右の腕輪' }, share: 0.2, gain: '攻撃の円が小さくなった' },
  mask: { key: 'core', name: '仮面', share: 0.24, gain: '判決を止めやすくなった' },
  gavel: { key: 'core', name: '木槌', share: 0.2, gain: '全権限BAN が半分になった' },
  scale: { key: 'core', name: '天秤', share: 0.2, gain: 'セッション結合が来なくなった' },
}
export const PART_IDS = Object.keys(PARTS) as PartId[]
export const partName = (id: PartId, species: Species) => { const n = PARTS[id].name; return typeof n === 'string' ? n : n[species] }

/** 詠唱を止めたとき・部位を壊したときに倒れている長さ、その間の与ダメージ */
export const BREAK_MS = 7000, FLINCH_MS = 3600, BREAK_MUL = 1.5
const CAST_RATE = { easy: 0.34, normal: 0.46, hard: 0.55, spec: 0.62 } as const

/** その敵に、いま残っている部位。巨獣の部位は幕1 だけ */
export const partsOf = (b: Battle, key: KeyId) => PART_IDS.filter((id) => PARTS[id].key === key && (key !== 'gate' || b.act === 1))
export const partsLeft = (b: Battle, key: KeyId) => partsOf(b, key).filter((id) => !b.broken?.[id])
export const partMax = (b: Battle, id: PartId) => Math.max(1e-6, b.keyMax[PARTS[id].key] * B.keys.half * PARTS[id].share)
export const breakOf = (b: Battle, room: BreakRoom, now: number) => { const w = b.brk?.[room]; return w && now >= w.at && now < w.until ? w : null }

/** 詠唱を止めるのに要るダメージ：その場にいる人が、詠唱時間のおよそ半分を当て続けた量 */
export function castNeed(b: Battle, room: BreakRoom, cards: CardId[], ms: number) {
  const mul = (c: CardId) => (room === 'inner' ? B.layers.inner.dpsMul * CARDS[c].innerMul : 1)
  const dps = cards.reduce((s, c) => s + CARDS[c].dps * mul(c), 0)
  const weak = b.broken?.[room === 'inner' ? 'mask' : 'horn'] ? 0.6 : 1
  return Math.max(6, dps * (ms / 1000) * CAST_RATE[b.diff] * weak)
}
