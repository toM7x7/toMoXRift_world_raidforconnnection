import { support } from './support'
/**
 * 自分（この端末の人）の状態と、ギミックの効果をかける入口。
 *   権限カード・体力（体力）・特技の停止・連撃・内部層の残り時間・抜け殻・手元の帯に出す知らせ
 * ほかの人に見せる分（カード・体力・抜け殻）は sync.tsx の publish で自分の欄に書く。
 */
import { CARDS, type CardId, type Effect } from './content'
import { lab } from './debuffs'
import { applyDebuff, endDebuff, live, teleportTo } from './engine'
import { ARENA, LOBBY_RETURN } from './layout'
import { RULES } from './rules'
import { publish } from './sync'

export const me = {
  card: 'user' as CardId,
  bars: CARDS.user.bars,
  max: CARDS.user.bars,
  /** 最後に攻撃を受けた時刻（performance.now） */
  lastHurt: 0,
  lastRegen: 0,
  /** 特技と攻撃が止まる時刻（performance.now） */
  lockUntil: 0,
  /** 連撃が続く時刻（performance.now） */
  comboUntil: 0,
  /** 内部層にいられる時刻（サーバー時計）。0＝潜っていない */
  diveUntilS: 0,
  /** 潜っている間の、広場の足元 */
  shell: null as [number, number] | null,
  /** 受けるダメージの倍率（難易度） */
  taken: 1,
  /** 1人のときの接続切れの長さ */
  solo: false,
  /** 全員で使える再接続の残り（director が書く）。0 なら、仲間に起こしてもらうまで倒れたまま */
  lives: 9,
  msg: { text: '', until: 0 },
}

const pub = () => publish({ card: me.card, bars: me.bars, barsMax: me.max, shell: me.shell })

export function setCard(card: CardId) {
  me.card = card
  me.max = CARDS[card].bars
  me.bars = me.max
  pub()
}
/** 試合の頭で、体力を満たして状態を戻す */
export function resetForBattle(card: CardId, taken: number, solo: boolean) {
  setCard(card)
  me.taken = taken
  me.solo = solo
  me.lockUntil = 0
  me.comboUntil = 0
  me.diveUntilS = 0
  me.shell = null
  pub()
}
/** 自分の攻撃の結果。予告の文より優先して手元の帯に短く出す（予告は左上の吹き出しにも出ている） */
export const hint = { text: '', until: 0 }
export function answer(text: string, ms: number) {
  hint.text = text
  hint.until = performance.now() + ms
}
export const hudText = (now: number) => now < hint.until ? hint.text : now < me.msg.until ? me.msg.text : ''
export function say(text: string, ms = 3000) {
  me.msg = { text, until: performance.now() + ms }
}
export const locked = () => performance.now() < me.lockUntil
export const isDown = () => lab.get().active?.kind === 'down'

/** 体力を n 減らす（倍率・盾をかけて）。0 で接続切れ */
export function hurt(n: number, opts: { shield?: boolean } = {}) {
  if (n <= 0 || isDown()) return
  let amount = n * me.taken * (support.active==='shell' ? .5 : 1)
  const sh = CARDS[me.card].shield
  if (opts.shield && sh) {
    amount *= sh
    say(`盾で受けた（−${Math.round(amount * 10) / 10}）`)
  }
  me.bars = Math.max(0, Math.round((me.bars - amount) * 10) / 10)
  me.lastHurt = performance.now()
  if (me.bars <= 0) {
    me.bars = 0
    if (me.shell) eject('接続切れ')
    applyDebuff('down', me.lives <= 0 ? 600000 : me.solo ? RULES.downSoloMs : RULES.downMs)
  }
  pub()
}
export function healBars(n: number) {
  if (isDown() || n <= 0) return
  me.bars = Math.min(me.max, me.bars + n)
  pub()
}

/** 内部層へ潜る（抜け殻の場所を覚えて飛ぶ） */
export function dive(now: number, shell: [number, number], entry: [number, number, number]) {
  me.shell = shell
  me.diveUntilS = now + RULES.stayMs
  teleportTo(entry, 0)
  pub()
}
/** 内部層から抜け殻へ戻す */
export function eject(why: string) {
  const s = me.shell
  me.shell = null
  me.diveUntilS = 0
  pub()
  if (s) teleportTo([s[0], 0, s[1]], 0)
  say(why, 3000)
}
export function clearDive() {
  if (!me.shell && !me.diveUntilS) return
  me.shell = null
  me.diveUntilS = 0
  pub()
}

/** ギミックの効果を自分にかける */
export function applyEffect(e: Effect, name: string, opts: { shield?: boolean } = {}) {
  if (!lab.get().consent) return
  if (e.bars) hurt(e.bars, opts)
  if (isDown()) return
  if (e.debuff) applyDebuff(e.debuff, e.ms)
  if (e.lock) {
    me.lockUntil = performance.now() + e.lock
    say(`${name}：特技と攻撃が止まった（${e.lock / 1000} 秒）`, e.lock)
  }
  if (e.teleport === 'lobby') {
    if (me.shell) clearDive()
    endDebuff(name)
    teleportTo(LOBBY_RETURN, 0)
    say(`${name}：ロビーへ飛ばされた。「戻る」の円で戻れる`, 5000)
  }
  if (e.teleport === 'random') {
    const r = Math.random
    teleportTo([ARENA.x0 + 3 + r() * (ARENA.x1 - ARENA.x0 - 6), 0, ARENA.z0 + 4 + r() * (ARENA.z1 - ARENA.z0 - 8)], 0)
    say(`${name}：どこかへ飛ばされた`)
  }
  if (e.eject && me.shell && live.zone === 'inner') eject(`${name}：内部層から追い出された`)
}
