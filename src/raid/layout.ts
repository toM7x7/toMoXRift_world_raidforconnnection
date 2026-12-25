/**
 * 場所の寸法（メートル）。−Z が奥。
 *
 *   ロビー        x=-8..8,   z=14..24  スポーン (0,0,22)。権限カードの台・難易度・参加・観戦・開始
 *   接続広場     x=-14..14, z=-16..14 巨獣→nez-awas の受付ロボ。ダイブの円・監視室への円
 *   観戦席        広場の南の壁の上（y=4.4）
 *   監視室（管理層）x=-48..-34, z=-7..7 操作卓 2 つ・ポートの台・大画面（目「アイ」）
 *   内部層        x=40..64,  z=-12..12 光る格子のサイバー空間。審判官の法廷
 *   牢屋          x=28 の離れ
 */
export const LOBBY = { x0: -8, x1: 8, z0: 14, z1: 24 }
export const ARENA = { x0: -14, x1: 14, z0: -16, z1: 14 }
export const META = { x0: -48, x1: -34, z0: -7, z1: 7 }
export const INNER = { x0: 40, x1: 64, z0: -12, z1: 12 }
export const WALL_H = 4
/** ロビーと広場の間のガラス（中心から左右 m） */
export const GLASS_HALF = 6.2
export const JAIL = { cx: 28, cz: -24, half: 2, h: 3 }
export const BALCONY = { x0: -10, x1: 10, z0: 13.2, z1: 16.4, y: 4.4 }

export const SPAWN: [number, number, number] = [0, 0, 22.8]
export const LOBBY_RETURN: [number, number, number] = [0, 0, 20]
export const ARENA_ENTRY: [number, number, number] = [0, 0, 10]
export const META_ENTRY: [number, number, number] = [-41, 0, 5]
export const INNER_ENTRY: [number, number, number] = [52, 0, 9]
export const JAIL_CENTER: [number, number, number] = [JAIL.cx, 0, JAIL.cz]
export const BALCONY_SPOT: [number, number, number] = [0, BALCONY.y, 15]

/** ロビーの台 */
// 正面はガラス越しに巨獣を見せるため、まん中（x −1.3..1.3）を空ける。左＝自分のこと、右＝試合のこと
/** ロビーの受付AI の足もと */
export const HOST_LOBBY: [number, number, number] = [-1.75, 0, 16.4]
export const WATCH_DESK: [number, number, number] = [-4.65, 0, 17.5]
export const ENTRY_DESK: [number, number, number] = [-0.42, 0, 17.7]
export const SPECIES_DESK: [number, number, number] = [1.9, 0, 17.6]
export const DIFF_DESK: [number, number, number] = [3.4, 0, 17.6]
export const START_DESK: [number, number, number] = [4.95, 0, 17.6]
/** 戦闘中の広場へ戻る円 */
export const LOBBY_PAD: [number, number, number] = [-3.4, 0, 23]
/** 権限カードの台（6 つ、左の壁ぎわに一列。部屋の内側を向く） */
export const cardDesk = (i: number): [number, number, number] => [-6.85, 0, 17.35 + i * 1.16]
export const CARD_YAW = Math.PI / 2

/** 広場の円：ダイブ（内部層へ）・監視室へ */
export const DIVE_PAD: [number, number, number] = [-5, 0, 6]
export const TO_META_PAD: [number, number, number] = [5, 0, 6]
/** 監視室の円：広場へ／内部層の円：広場へ（自分の抜け殻へ） */
export const META_EXIT_PAD: [number, number, number] = [-36, 0, 5]
export const INNER_EXIT_PAD: [number, number, number] = [60, 0, 9]
/** 監視室の操作卓とポートの台 */
export const consoleAt = (i: number): [number, number, number] => [-44 + i * 5, 0, -3]
// 入って正面、2 つの操作卓のあいだ。大画面の目の真下で、着いた瞬間に見える
export const PORT_DESK: [number, number, number] = [-41.5, 0, -2.7]

/** ボスの居場所 */
export const GATE_ANCHORS: [number, number][] = [[0, -10], [-7, -6], [7, -6], [0, -2]]
export const CORE_AT: [number, number, number] = [52, 2.6, -4]
/** 大板のまん中。広場の板は、ロビーの低い目線から見ても巨獣の頭にかからない高さ */
export const BOARD = { arena: [0, 12.6, ARENA.z0 + 0.24] as [number, number, number], inner: [52, 8.3, INNER.z0 + 0.2] as [number, number, number] }
export const EYE_AT: [number, number, number] = [-41, 3.2, -6.6]

/** ギミックが使う床の範囲（層ごと） */
export const FIELD = {
  arena: { x0: -11, x1: 11, z0: -8, z1: 9 },
  inner: { x0: 43, x1: 61, z0: -10, z1: 7 },
  meta: { x0: -47, x1: -35, z0: -6, z1: 6 },
  sky: { x0: -11, x1: 11, z0: -8, z1: 9 },
} as const

/** 参加者 i 番目（0〜7）が開始のときに立つ場所 */
export function startSpot(i: number): [number, number, number] {
  // 前の 4 人は、いちばん多い装備（16m）が最初の 1 押しで届く所から始める。円（z=6）は踏まない
  return [-5.25 + (i % 4) * 3.5, 0, i < 4 ? 2.6 : 9.4]
}

import { inSky } from './air'
export type Zone = 'sky' | 'lobby' | 'arena' | 'inner' | 'meta' | 'balcony' | 'jail' | 'outside'
/** sky＝空の戦い（air.ts） */
export type Room = 'arena' | 'inner' | 'meta' | 'sky'
const SKY_BOUNDS = { x0: -60, x1: 60, z0: -60, z1: 60 }
export const ROOM_BOUNDS: Record<Room, { x0: number; x1: number; z0: number; z1: number }> = { arena: ARENA, inner: INNER, meta: META, sky: SKY_BOUNDS }
export const ROOM_ENTRY: Record<Room, [number, number, number]> = { arena: ARENA_ENTRY, inner: INNER_ENTRY, meta: META_ENTRY, sky: LOBBY_RETURN }
const inside = (b: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1

/** 足元が部屋のどこにあるか */
export function zoneOf(x: number, y: number, z: number): Zone {
  if (inSky(x, y, z)) return 'sky'
  if (Math.abs(x - JAIL.cx) <= JAIL.half + 0.5 && Math.abs(z - JAIL.cz) <= JAIL.half + 0.5) return 'jail'
  if (y > BALCONY.y - 1 && inside(BALCONY, x, z)) return 'balcony'
  if (inside(ARENA, x, z)) return 'arena'
  if (inside(INNER, x, z)) return 'inner'
  if (inside(META, x, z)) return 'meta'
  if (inside(LOBBY, x, z)) return 'lobby'
  return 'outside'
}
/** デバフの効く場所（牢屋を含む） */
export const isRoomZone = (z: Zone) => z === 'arena' || z === 'inner' || z === 'meta' || z === 'jail'
export const roomOfZone = (z: Zone): Room | null => (z === 'arena' || z === 'inner' || z === 'meta' || z === 'sky' ? z : null)
/** 層の名前（画面用） */
export const LAYER_NAME: Record<Room, string> = { arena: '接続広場', inner: '内部層', meta: '監視室', sky: '空' }
