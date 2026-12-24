/**
 * スマホ・タブレット用の描き方。大きさはすべて px（タブレットでは板ごと拡大する）で、字は 12px 以上にする。
 * 何を出すかは PC・VR と同じ。置き場所は screen.ts
 */
import type { Row, Strip } from './Bars'
import type { resultStats, Self } from './Bosses'
import type { results } from './results'
import { BREAK_MUL } from './parts'
import { CARDS, type CardId } from './content'
import { start, wrap } from './screen'
import { FONT, meter, pill, type makeCanvas, type Pen2D } from './text'

type Sheet = ReturnType<typeof makeCanvas>
const say = (g: Pen2D, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', max?: number, weight = 'bold') => {
  g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y, max)
}
const plate = (g: Pen2D, w: number, h: number, color: string) => { g.fillStyle = color; g.beginPath(); g.roundRect(0, 0, w, h, 10); g.fill() }
/** 横棒の上に重ねる字 */
const over = (g: Pen2D, s: string, x: number, y: number, align: CanvasTextAlign, max?: number) => {
  g.font = `900 12.5px ${FONT}`; g.textAlign = align; g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = 'rgba(8,10,28,.78)'; g.strokeText(s, x, y, max); g.fillStyle = '#fff'; g.fillText(s, x, y, max)
}

/** 右上のボタンの左：ボスの名前・残り時間・体力。空の戦いでは、名前と時間の間に輪かラックを出す */
export function drawStrip(sheet: Sheet, w: number, h: number, s: Strip, racks?: number[]) {
  const g = start(sheet, w, h)
  plate(g, w, h, 'rgba(4,12,30,.84)')
  say(g, s.time, w - 9, 14.5, 15, s.hurry ? '#ff7a66' : '#ffe66d', 'right', undefined, '900')
  const right = w - 9 - g.measureText(s.time).width - 8, more = !!racks || !!s.rings
  // 狭い画面では、輪とラックの場所を空けるために名前を短くする
  const name = more && w < 240 ? s.name.replace('クラウド', '') : s.name
  say(g, name, 9, 14.5, more ? 13 : 15, '#fff', 'left', right - 9, '900')
  const x = 9 + g.measureText(name).width + 8, room = right - x
  if (s.rings) {
    const d = Math.min(15, room / s.rings.n)
    for (let i = 0; i < s.rings.n; i++) { g.beginPath(); g.arc(right - d * (s.rings.n - i - 0.5), 14, 4.4, 0, 7); g.lineWidth = 2; g.strokeStyle = '#8fe9ff'; g.stroke(); if (s.rings.mask & (1 << i)) { g.fillStyle = '#d8ffff'; g.fill() } }
  } else if (racks) racks.forEach((k, i) => {
    const d = room / 3, at = x + d * i
    say(g, '頭背尾'[i], at, 14.5, 12, k > 0 ? '#ffe0a8' : '#7f92b3')
    meter(g, at + 14, 11, Math.max(6, d - 18), 7, k, '#d9a441', '#ffe49a')
  })
  meter(g, 8, 26, w - 16, 16, s.k, ...s.ink)
  for (const i of s.marks) { g.fillStyle = '#fff'; g.fillRect(8 + (w - 16) * i - 1, 24.5, 2, 19) }
  const pct = `${s.burst ? Math.floor(s.k * 100) : Math.ceil(s.k * 100)}%`
  over(g, pct, w - 14, 34.5, 'right')
  if (s.burst || s.text) over(g, s.burst ?? s.text, 14, 34.5, 'left', w - 28 - g.measureText(pct).width - 6)
}
/** 空のレイドの集合：何人上がったか、あと何秒か */
export function drawMeet(sheet: Sheet, w: number, h: number, up: number, n: number, wait: number, left: number, mine: boolean) {
  const g = start(sheet, w, h)
  plate(g, w, h, 'rgba(4,20,44,.88)')
  say(g, `${up} / ${n} 人`, w - 9, 14.5, 15, '#fff', 'right', undefined, '900')
  say(g, mine ? '仲間を待っている' : 'フライモードで浮こう', 9, 14.5, 15, mine ? '#bff4ff' : '#ffe66d', 'left', w - 18 - g.measureText(`${up} / ${n} 人`).width - 8, '900')
  meter(g, 8, 26, w - 16, 16, wait, '#2fb8ff', '#8ff6ff')
  over(g, wait > 0 ? `雲の上に集合　あと ${left} 秒` : '雲の上に集合', 14, 34.5, 'left', w - 28)
}

/** 敵の大技：名前、当たるまでの時間（細い棒）、止めるまでの量（太い棒） */
export function drawCast(sheet: Sheet, w: number, h: number, name: string, time: number, left: number) {
  const g = start(sheet, w, h)
  plate(g, w, h, 'rgba(24,6,18,.88)')
  pill(g, 8, 5, 33, 18, '#ff5a3c'); say(g, '詠唱', 24.5, 14.5, 12, '#fff', 'center', undefined, '900')
  say(g, name, 47, 14.5, 16, '#fff', 'left', w - 56, '900')
  meter(g, 8, 27, w - 16, 6, time, '#ffb13b', '#ff3b2a')
  meter(g, 8, 36, w - 16, 15, left, '#2fb8ff', '#8ff6ff')
  over(g, '攻撃して止める', 14, 44, 'left'); over(g, `あと ${Math.ceil(left * 100)}%`, w - 14, 44, 'right')
}
export function drawBreak(sheet: Sheet, w: number, h: number, left: number) {
  const g = start(sheet, w, h)
  plate(g, w, h, 'rgba(32,22,4,.88)')
  const slim = w < 230 // 幅 360px のスマホ
  say(g, 'ひるんだ！', 10, 18, slim ? 16 : 18, '#ffe27a', 'left', undefined, '900')
  say(g, slim ? `ダメージ${BREAK_MUL}倍` : `ダメージ ${BREAK_MUL}倍`, w - 10, 18, slim ? 12.4 : 14, '#fff', 'right', w - (slim ? 100 : 124), '900')
  meter(g, 9, 34, w - 18, 13, left, '#ffcf4a', '#fff2b0')
}

/** 仲間の一覧：1 人 1 行。場所は、分かれて動く幕だけ。全員が入らない画面では、助けが要る人を先に */
export const partySize = (h: number, n: number) => { const show = Math.min(n, Math.max(1, Math.floor(h / 15))); return { show, row: Math.min(20, h / show) } }
export function drawParty(sheet: Sheet, w: number, row: number, all: Row[], show: number, places: boolean) {
  const need = (r: Row) => (r.self ? 0 : r.down ? 1 : r.aimed ? 2 : 3)
  const rows = all.length > show ? [...all].sort((a, b) => need(a) - need(b)).slice(0, show) : all
  const g = start(sheet, w, row * rows.length), s = Math.min(16, row - 3), end = places ? w : w - 28
  rows.forEach((r, i) => {
    const y = i * row, c = CARDS[r.card as CardId], m = y + row / 2 + 0.5
    g.fillStyle = r.aimed ? 'rgba(110,14,22,.92)' : 'rgba(5,14,31,.82)'; g.beginPath(); g.roundRect(0, y + 1, end, row - 2, 5); g.fill()
    if (r.aimed) { g.strokeStyle = '#ff6a55'; g.lineWidth = 1.5; g.stroke() }
    pill(g, 2, m - s / 2 - 0.5, s, s, c.color); say(g, c.short, 2 + s / 2, m, 12, '#081121', 'center', undefined, '900')
    say(g, r.name, 22, m, 12, r.down ? '#ff8d7c' : '#f1f7ff', 'left', 60)
    if (places) say(g, r.room, 86, m, 12, '#9fb8d8', 'left', 26)
    if (r.aimed || r.down) return say(g, r.aimed ? '標的' : '切断', end - 4, m, 12, r.aimed ? '#ffd0c4' : '#ff8d7c', 'right')
    pill(g, end - 32, m - 4, 28, 7, '#2c3a55')
    if (r.bars > 0) pill(g, end - 32, m - 4, Math.max(4, (28 * r.bars) / Math.max(1, r.max)), 7, r.bars <= 2 ? '#ff6a55' : '#7dffa8')
  })
}

/** スティックとボタンの間：自分の体力・再接続の残り。使った高さを返す */
export function drawSelf(sheet: Sheet, w: number, r: Self): number {
  // 1 行だけなので、いちばん急ぐ物を出す：内部層の残り時間、援護、ポート
  const aid = !r.keys && !r.diving && r.aid, help = !r.keys && !r.diving && !aid && r.help
  const line = aid ? `${aid.name}　${aid.text}` : help || (r.diving ? `${r.where}　${r.dive}` : r.dive), h = 66 + (line ? 18 : 0) + (r.keys ? 28 : 0)
  const g = start(sheet, w, h), n = String(Math.round(r.have * 10) / 10), ink = r.low ? '#ff6a55' : '#7dffa8'
  plate(g, w, h, 'rgba(3,14,31,.86)')
  say(g, '体力', 10, 18, 13, '#dfe9f7')
  say(g, n, 62, 17, n.includes('.') ? 19 : 26, r.off || r.low ? '#ff8a76' : '#fff', 'right', undefined, '900')
  say(g, '/' + r.max, 65, 20.5, 13, '#9fb4cf')
  say(g, r.where, w - 10, 18.5, 12, '#c6d8f5', 'right', w - 96)
  const d = (w - 20) / r.max
  for (let i = 0; i < r.max; i++) {
    pill(g, 10 + i * d, 32, d - 3, 11, '#36425a')
    const f = Math.min(1, Math.max(0, r.have - i))
    if (f > 0) pill(g, 10 + i * d, 32, Math.max(4, (d - 3) * f), 11, ink)
  }
  say(g, '再接続', 10, 55, 12.5, '#dfe9f7'); say(g, r.lives, 54, 55, 12.5, r.last ? '#ff8a76' : '#ffe08a', 'left', w - 64)
  if (line) say(g, line, 10, 73, 12.5, aid ? aid.color : help ? '#9fb4cf' : '#ffe08a', 'left', w - 20)
  r.keys?.forEach((q, i) => {
    const c = (w - 20) / 3, x = 10 + i * c, y = h - 21
    say(g, q.name, x, y, 12, '#c6d8f5', 'left', c - 4)
    pill(g, x, y + 8, c - 5, 6, '#36425a'); if (q.k > 0) pill(g, x, y + 8, Math.max(3, (c - 5) * q.k), 6, q.color)
  })
  return h
}

/** 知らせ。幅に収まらない文は折り返す。使った高さを返す */
export function drawNote(sheet: Sheet, w: number, text: string, mine: boolean, most: number): number {
  const size = mine ? 14 : 12.5, lh = size + 5
  sheet.g.font = `bold ${size}px ${FONT}`
  const lines = wrap(sheet.g, text, w - 22, most), bw = Math.min(w, Math.max(...lines.map((l) => sheet.g.measureText(l).width)) + 24), h = lines.length * lh + 9
  const g = start(sheet, w, h)
  g.fillStyle = 'rgba(3,14,31,.88)'; g.beginPath(); g.roundRect((w - bw) / 2, 0, bw, h, 9); g.fill()
  lines.forEach((l, i) => say(g, l, w / 2, 4.5 + lh * (i + 0.5) + 0.5, size, mine ? '#fff' : '#ffb066', 'center', w - 16))
  return h
}

/** 戦績（縦長の画面）：全員の貢献を 1 列に、その下に数字を 4 つ。使った高さを返す */
export function drawScore(sheet: Sheet, w: number, title: string, sub: string, won: boolean, r: ReturnType<typeof results>, stats: ReturnType<typeof resultStats>): number {
  const row = 28, h = 42 + r.rows.length * row + 56, g = start(sheet, w, h)
  plate(g, w, h, 'rgba(7,17,38,.94)')
  say(g, title, 14, 22, 21, won ? '#40ff80' : '#ff8a7a', 'left', undefined, '900')
  say(g, sub, w - 14, 23, 13, '#a9c1e4', 'right')
  r.rows.forEach((q, i) => {
    const y = 40 + i * row, c = CARDS[q.card], m = y + row / 2
    g.fillStyle = '#16233c'; g.beginPath(); g.roundRect(12, y + 2, w - 24, row - 4, 5); g.fill()
    g.save(); g.clip(); g.globalAlpha = 0.42; g.fillStyle = c.color; g.fillRect(12, y, ((w - 24) * q.share) / Math.max(1e-6, r.rows[0].share), row); g.restore()
    pill(g, 16, m - 8, 16, 16, c.color); say(g, c.short, 24, m + 0.5, 12, '#081121', 'center', undefined, '900')
    say(g, q.name, 40, m + 0.5, 14, '#fff', 'left', w - 110)
    say(g, `${Math.round(q.share * 100)}%`, w - 20, m + 0.5, 15, '#fff', 'right', undefined, '900')
  })
  stats.forEach(([a, v, c], i) => {
    const x = 12 + ((w - 24) / 4) * (i + 0.5)
    say(g, a, x, h - 38, 12, '#c0d8ff', 'center', (w - 24) / 4 - 4); say(g, v, x, h - 18, 18, c, 'center', undefined, '900')
  })
  return h
}
