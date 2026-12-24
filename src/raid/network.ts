/** 複製インスタンスの床判定。描画と共有し、サーバー時計・乱数・ブラウザに依存しない。 */
import { ARENA, CORE_AT, consoleAt } from './layout.ts'

export type NetworkShape =
  | { type: 'lane' }
  | { type: 'stack'; x: number; z: number; r: number; need: number }
  | { type: 'donut'; r: number }
  | { type: 'verify'; r: number }
type Spot = { x: number; z: number }

export const lanes = [
  { name: 'A', x0: ARENA.x0, x1: -4 },
  { name: 'B', x0: -4, x1: 4 },
  { name: 'C', x0: 4, x1: ARENA.x1 },
]
export const cacheCenter = { x: CORE_AT[0], z: CORE_AT[2] }
export const checks = [0, 1].map((i) => {
  const [x, , z] = consoleAt(i)
  return { x, z: z + 1.85 }
})
const inside = (p: Spot, c: Spot, r: number) => Math.hypot(p.x - c.x, p.z - c.z) <= r + 1e-6

/** 境界線は両方のインスタンスに含める。円は縁まで含める。 */
export function safeSpot(s: Extract<NetworkShape, { type: 'lane' | 'donut' }>, seed: number, p: Spot) {
  if (s.type === 'donut') return inside(p, cacheCenter, s.r)
  const lane = lanes[seed % lanes.length]
  return p.x >= lane.x0 && p.x <= lane.x1
}

/** その場で動ける参加者だけで必要数を決める。全滅時は成功にも失敗にもしない。 */
export function jointCheck(s: Extract<NetworkShape, { type: 'stack' | 'verify' }>, people: Spot[], damage: number) {
  const pads = s.type === 'verify' ? checks.map((c) => people.some((p) => inside(p, c, s.r))) : []
  const got = s.type === 'verify' ? pads.filter(Boolean).length : people.filter((p) => inside(p, s, s.r)).length
  const need = Math.min(people.length, s.type === 'verify' ? checks.length : s.need)
  const ok = need > 0 && got >= need
  // 集合が成立すれば全員無傷。足りなければ円に入った人数で負荷を割る。
  const bars = !need || ok ? 0 : damage / Math.max(1, got)
  return { pads, got, need, ok, bars }
}
