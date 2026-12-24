/** 戦績：勝ち負けが決まったあと、大板に出す（読むだけ） */
import type { CardId } from './content'
import { raid } from './director'
import { PART_IDS } from './parts'
import { KEY_IDS } from './rules'
import { roster } from './sync'
import { RACKS } from './air'

export interface Score { id: string; name: string; card: CardId; share: number }
export interface Result { rows: Score[]; parts: number; partsAll: number; stops: number; remain: number }
let kept: { fight: string; r: Result } | null = null

/** 貢献：3 つの鍵それぞれの体力に対して入れた割合を足し、全員で 100% にする */
export function results(): Result {
  const { b } = raid
  const all = new Map(roster.all().map((r) => [r.id, r]))
  const raw = b.members.map((id) => {
    const r = all.get(id)
    const mine = r && r.fight === b.fight && r.dmgK
    return { id, name: r?.name ?? '退室した人', card: (b.cards[id] ?? 'user') as CardId, share: b.mode === 'sky' ? b.air?.hits[id] ?? 0 : mine ? KEY_IDS.reduce((s, k) => s + mine[k] / Math.max(1e-6, b.keyMax[k]), 0) : 0 }
  })
  const sum = raw.reduce((s, r) => s + r.share, 0) || 1
  const rows = raw.map((r) => ({ ...r, share: r.share / sum })).sort((a, c) => c.share - a.share || (a.id < c.id ? -1 : 1))
  const sky = b.mode === 'sky' ? b.air : undefined
  const r = sky ? { rows, parts: Object.keys(sky.broken).length, partsAll: RACKS, stops: sky.ringsDone, remain: b.clock.remain } : { rows, parts: Object.keys(b.broken ?? {}).length, partsAll: PART_IDS.length, stops: b.stops ?? 0, remain: b.clock.remain }
  // 終わったあとに人が抜けても、出した戦績は変えない
  if (kept?.fight !== b.fight || rows.reduce((s, q) => s + (q.share > 0 ? 1 : 0), 0) > kept.r.rows.filter((q) => q.share > 0).length) kept = { fight: b.fight, r }
  return kept!.r
}
