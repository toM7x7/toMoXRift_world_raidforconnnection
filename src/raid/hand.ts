/**
 * 手に持った武器の動き。押した・当たった瞬間だけを覚える（見た目は Held.tsx、当たりは combat.tsx）。
 */
import type { CardId } from './content'

/** 1 回振るのにかかる長さ（秒） */
export const SWING: Record<CardId, number> = { defense: 0.42, exec: 0.3, remote: 0.46, monitor: 0.46, repair: 0.5, user: 0.42 }
export const hand = {
  /** 振った回数と、その時刻（performance.now の ms） */
  serial: 0, at: -1e9,
  /** 武器の台で選んだ。参加する前でも手に持って試せる */
  picked: false,
  /** いま届くか（光り方と、右下の札に使う） */
  ready: false,
}
/** 武器を振る。連打や自動の連撃が重なっても、振りはじめの形で止まって見えないようにする */
export function swingHand(card: CardId) {
  const now = performance.now()
  if (now - hand.at < SWING[card] * 450) return false
  hand.serial++
  hand.at = now
  return true
}
