/**
 * 敵の体の当たり（数字だけ）。node scripts/hull.mjs で真上から測った形に、縦の柱と球を合わせたもの。
 * 座標は敵の足元が原点、+z が正面。h が無いものは球。
 */
import type { Species } from './species'

export interface Blob { x: number; y: number; z: number; r: number; h?: number }
const post = (x: number, z: number, r: number, h: number): Blob => ({ x, y: h / 2, z, r, h })
export type Form = Species | 'host' | 'judge'
export const HULL: Record<Form, Blob[]> = {
  // 胴・尾（後ろから左へ回りこむ）
  magma: [post(0, -1.6, 1.95, 7.6), post(0.2, -3.9, 1.1, 2), post(-1.5, -4.8, 0.9, 1.7), post(-3, -4.7, 0.8, 1.5), post(-4.4, -3.8, 0.7, 1.4), post(-5, -2.5, 0.6, 1.3), post(-5.1, -1.2, 0.45, 1.2)],
  frost: [post(0, -1.6, 1.9, 7.4), post(-0.6, -3.9, 1, 2), post(-3, -4.1, 0.6, 1.6), post(-3.7, -2.7, 0.55, 1.6), post(-3.2, -1, 0.5, 1.4)],
  // 四つ足。前足が左右に出る
  storm: [post(0, -1.7, 2.1, 7.4), post(-1.7, 0.5, 0.8, 2), post(1.7, 0.5, 0.8, 2), post(0, -3.9, 1.3, 3)],
  host: [post(0, 0, 2, 7)],
  judge: [post(0, 0, 2, 6.4)],
}
/** 射程を測る胴：足元からのずれと太さ。表面までの距離で数える */
export const CORE_OF = (f: Form) => HULL[f][0]
/** くじらの胴（z・半径） */
export const WHALE_BODY = [[9.4, 2.3], [5.6, 3.6], [1, 3.7], [-3.6, 2.9], [-8, 1.7], [-12.4, 1.6]] as const
export const WHALE_HULL: Blob[] = WHALE_BODY.map(([z, r]) => ({ x: 0, y: 0.2, z, r: r * 0.92 }))

const TALL = 1.7, SKIN = 0.35
/**
 * 人（足元 x,y,z。敵の座標）がどれだけめりこんでいるか。めりこんでいれば、外へ出す先も返す。
 * 頭の高さは低めに見て、腕や首の下をくぐれるようにする
 */
export function sunk(blobs: Blob[], x: number, y: number, z: number): { depth: number; to: [number, number, number] } | null {
  let worst = 0
  let px = x, py = y, pz = z
  for (let pass = 0; pass < 4; pass++) {
    let deep = 0, hit: Blob | null = null
    for (const b of blobs) {
      const dx = px - b.x, dz = pz - b.z, dy = b.h === undefined ? py + 0.9 - b.y : 0
      if (b.h !== undefined && (py > b.y + b.h / 2 || py + TALL < b.y - b.h / 2)) continue
      const d = b.r + SKIN - Math.hypot(dx, dy, dz)
      if (d > deep) { deep = d; hit = b }
    }
    if (!hit) break
    if (!pass) worst = deep
    let dx = px - hit.x, dz = pz - hit.z, dy = hit.h === undefined ? py + 0.9 - hit.y : 0
    const l = Math.hypot(dx, dy, dz)
    if (l < 0.05) { dx = 0; dy = 0; dz = 1 } else { dx /= l; dy /= l; dz /= l }
    const out = hit.r + SKIN + 0.12
    px = hit.x + dx * out; pz = hit.z + dz * out
    if (hit.h === undefined) py = hit.y + dy * out - 0.9
  }
  return worst > 0 ? { depth: worst, to: [px, py, pz] } : null
}
