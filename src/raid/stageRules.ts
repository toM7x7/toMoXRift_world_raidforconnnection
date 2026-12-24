/**
 * 戦闘中に変わるステージ（計算だけ）。全員が同じ式で、同じ時刻に同じ床を見る。
 *   幕1  巨獣が広場を自分の巣に変える（溶岩・氷・雷雲）。床の外へ出ると体力が減る
 *   幕2  受付AI が元に戻す
 *   幕4〜 nez-awas が広場のデータを消す。勝つと元に戻る
 * 床は 3.2m のマス 7×8 枚。床抜け（tiles）はこのマスの一部がしばらく消える技。
 */
import { DIVE_PAD, GATE_ANCHORS, TO_META_PAD } from './layout'
import type { Battle } from './rules'
import { speciesOf } from './species'

export type StageKind = 'magma' | 'frost' | 'storm' | 'void'
export const STAGE_KINDS: StageKind[] = ['magma', 'frost', 'storm', 'void']
export const NEST = { warn: 2600, spread: 2400, total: 6200 } as const
/** 幕1 の鍵がこの割合まで減ったら、巣に変わる */
export const NEST_AT = 0.76
export const FLOOR = { x: 11.2, z: 12.8, tile: 3.2, cols: 7, rows: 8 } as const
/** 波が広場ぜんぶを越える半径 */
export const REACH = 46

const span = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)))
const ease = (x: number) => x * x * (3 - 2 * x)

export const anchorAt = (b: Battle, now: number) => {
  const moving = b.status === 'running' && (b.act === 1 || b.act === 4)
  return GATE_ANCHORS[moving ? Math.floor(Math.max(0, now - b.actStartS) / 30000) % GATE_ANCHORS.length : 0]
}
export interface StageNow {
  kind: StageKind
  /** 0＝いつもの広場、1＝変わりきった */
  k: number
  /** 変わる前ぶれ（0..1） */
  warn: number
  /** 波のはじまり */
  from: [number, number]
  /** 変わりきってからの秒 */
  after?: number
}
export function stageOf(b: Battle, now: number): StageNow {
  const kind: StageKind = speciesOf(b.species)
  const none: StageNow = { kind, k: 0, warn: 0, from: [0, -10] }
  if (b.status === 'idle' || b.mode === 'sky') return none
  if (b.act === 1) {
    if (!b.nestAt) return none
    const t = now - b.nestAt
    return { kind, k: span(t, NEST.warn, NEST.warn + NEST.spread), warn: t < NEST.warn + NEST.spread ? span(t, 0, NEST.warn) : 0, after: Math.max(0, t - NEST.warn - NEST.spread) / 1000, from: [...anchorAt(b, b.nestAt)] }
  }
  if (b.act === 2) return b.nestAt ? { ...none, k: 1 - span(now, b.actStartS - 2700, b.actStartS - 1500) } : none
  if (b.act < 4) return none
  const t = now - b.actStartS
  const back = b.status === 'won' ? span(now, b.endS + 1350, b.endS + 2700) : 0
  return { kind: 'void', k: (b.act === 4 ? span(t, 0, 2600) : 1) * (1 - back), warn: b.act === 4 && t < 2600 ? span(t, -2600, 0) : 0, after: b.act === 4 && !back ? Math.max(0, t - 2600) / 1000 : 9, from: [0, -10] }
}
/** 巣に変わっているあいだ（前ぶれを含む）は、技を出さない */
export const nesting = (b: Battle, now: number) => b.act === 1 && !!b.nestAt && now < b.nestAt + NEST.total
/** 床の外（溶岩・氷の海・雲の切れ間・消えた所）か */
export function overEdge(s: StageNow, x: number, z: number) {
  if (s.k < 1) return false
  return Math.abs(x) > FLOOR.x + 0.25 || z < -FLOOR.z - 0.25 || (z > FLOOR.z + 0.25 && z < 14)
}
export const backOnFloor = (x: number, z: number): [number, number] =>
  [Math.min(FLOOR.x - 1.3, Math.max(1.3 - FLOOR.x, x)), Math.min(FLOOR.z - 1.3, Math.max(1.3 - FLOOR.z, z))]

// ───────── 床抜け ─────────
export const tileAt = (x: number, z: number): [number, number] => [Math.floor((x + FLOOR.x) / FLOOR.tile), Math.floor((z + FLOOR.z) / FLOOR.tile)]
export const tileCenter = (c: number, r: number): [number, number] => [(c + 0.5) * FLOOR.tile - FLOOR.x, (r + 0.5) * FLOOR.tile - FLOOR.z]
const touches = (c: number, r: number, x: number, z: number, m: number) => {
  const [cx, cz] = tileCenter(c, r), h = FLOOR.tile / 2 + m
  return Math.abs(cx - x) < h && Math.abs(cz - z) < h
}
/** 抜けるマス。敵の足元と、行き来の円は残す */
export function dropTiles(seed: number, keep: readonly (readonly [number, number])[]) {
  const v = (seed >>> 3) % 4, out: boolean[] = []
  for (let r = 0; r < FLOOR.rows; r++) for (let c = 0; c < FLOOR.cols; c++) {
    const gone = v < 2 ? (c + r + v) % 2 === 0 : (((v === 2 ? c - r : c + r) % 4) + 4) % 4 < 2
    out.push(gone && !touches(c, r, DIVE_PAD[0], DIVE_PAD[2], 0.8) && !touches(c, r, TO_META_PAD[0], TO_META_PAD[2], 0.8) && !keep.some(([x, z]) => touches(c, r, x, z, 1.3)))
  }
  return out
}
export function dropOf(b: Battle, seed: number, startAt: number, endAt: number) {
  return dropTiles(seed, [anchorAt(b, startAt), anchorAt(b, endAt)])
}
export function onHole(tiles: boolean[], x: number, z: number) {
  const [c, r] = tileAt(x, z)
  return c >= 0 && r >= 0 && c < FLOOR.cols && r < FLOOR.rows && tiles[r * FLOOR.cols + c]
}
/** いちばん近い、残るマスの中の点 */
export function nearestTile(tiles: boolean[], x: number, z: number): [number, number] {
  let best: [number, number] = [0, 0], d = Infinity
  tiles.forEach((gone, i) => {
    if (gone) return
    const [cx, cz] = tileCenter(i % FLOOR.cols, Math.floor(i / FLOOR.cols)), m = FLOOR.tile / 2 - 0.7
    const px = Math.min(cx + m, Math.max(cx - m, x)), pz = Math.min(cz + m, Math.max(cz - m, z)), e = Math.hypot(px - x, pz - z)
    if (e < d) { d = e; best = [px, pz] }
  })
  return best
}
export const stageSpan = span, stageEase = ease
