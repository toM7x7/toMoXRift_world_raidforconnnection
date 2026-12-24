/**
 * 自分用の表示の置き場所。
 * スマホ・タブレットは、本体が重ねる操作の部品をよけて、CSS px で割り付ける。
 * VR は、案内とボスの体力が頭の動きに一緒に付いてくるように、同じ向きを使う。
 */
import { MathUtils, Quaternion, Vector3, type Camera, type Object3D } from 'three'
import type { makeCanvas, Pen2D } from './text'

/** 四角。CSS px、画面の左上から */
export interface Box { x: number; y: number; w: number; h: number }

/**
 * 本体の操作の部品。寸法は @xrift/world-components の DevTouch・DevDashboard から（本番と同じ値と書かれている）。
 * 「掴む」は狙ったときだけ、右上の VR ボタンは使える端末だけに出るが、いつもあるものとして空けておく
 */
export const controls = (W: number, H: number): Record<'stick' | 'buttons' | 'menu', Box> => ({
  stick: { x: 20, y: H - 120, w: 100, h: 100 },
  buttons: { x: W - 80, y: H - 220, w: 60, h: 200 },
  // 幅 768px からは「Enter VR」の文字が付く
  menu: W < 768 ? { x: W - 126, y: 20, w: 106, h: 40 } : { x: W - 196, y: 20, w: 176, h: 40 },
})

export interface Layout {
  W: number; H: number
  /** 板の倍率。スマホは 1、タブレットは大きくする */
  k: number
  /** 横長か */
  wide: boolean
  guide: Box; strip: Box; party: Box; badge: Box; banner: Box; push: Box; score: Box; cast: Box
  /** 高さは中身で変わる。体力は下の端、知らせは縦長なら上の端、横長なら下の端をそろえる */
  hud: Box; note: Box
  /** 仲間の一覧が出ているときの知らせ */
  aside: Box
  /** 攻撃のとき手元に出る装備。まん中の位置と半径 */
  relic: { x: number; y: number; r: number }
}
const GAP = 6, SIDE = 10, FOOT = 16
/** 案内・押し合いの板の縦横比（描く絵と同じ） */
const GUIDE = 200 / 1120, PUSH = 260 / 1240

export function layout(W: number, H: number): Layout {
  const wide = W > H, k = MathUtils.clamp(Math.min(W, H) / 390, 1, 1.5), { stick, buttons, menu } = controls(W, H)
  const free = menu.x - GAP // 右上のボタンの左の端
  const sh = 48 * k, bar = 190 // ボスの体力の高さと、いちばん狭い幅
  // 横長の小さい画面では、右にボスの体力が並ぶ幅まで案内を縮める
  const gw = Math.min(370 * k, wide ? Math.max(300, free - SIDE - GAP - bar) : W - 2 * SIDE), gh = gw * GUIDE
  let guide: Box, strip: Box
  if (wide) {
    // 横長：左上に案内、その右にボスの体力。入らない幅なら案内の下
    guide = { x: SIDE, y: 8, w: gw, h: gh }
    const x = SIDE + gw + GAP, w = Math.min(300 * k, free - x)
    strip = w >= bar - 1 ? { x, y: 12, w, h: sh } : { x: SIDE, y: 8 + gh + GAP, w: 246 * k, h: sh }
  } else {
    // 縦長：右上のボタンの左にボスの体力、その下に案内
    strip = { x: SIDE, y: 14, w: Math.min(300 * k, free - SIDE), h: sh }
    guide = { x: (W - gw) / 2, y: Math.max(menu.y + menu.h, strip.y + sh) + GAP, w: gw, h: gh }
  }
  const top = Math.max(guide.y + gh, wide ? strip.y + sh : 0) + GAP + 2
  // 下：体力はスティックとボタンの間。親指に隠れず、本体のどのボタンとも重ならない
  const left = stick.x + stick.w + GAP + 2, right = buttons.x - GAP, foot = H - FOOT
  const hw = Math.min(190 * k, right - left), hh = 112 * k, ch = 56 * k
  const hud = { x: wide ? left : left + (right - left - hw) / 2, y: foot - hh, w: hw, h: hh }
  // 詠唱：縦長は体力のすぐ上（ボタンの内側）、横長は体力の右どなり
  const x0 = wide ? hud.x + hw + 8 : W - right, cw = Math.min(340 * k, right - x0)
  const cast = { x: wide ? Math.max(x0, (W - cw) / 2) : (W - cw) / 2, y: wide ? foot - ch : hud.y - GAP - ch, w: cw, h: ch }
  // 知らせ：横長は詠唱の上。縦長は案内のすぐ下で、床の予告が見える下の方を空ける
  const nw = Math.min(340 * k, W - 2 * SIDE), nh = (wide ? 47 : 66) * k
  const note = wide ? { x: cast.x, y: cast.y - GAP - nh, w: cw, h: nh } : { x: (W - nw) / 2, y: top, w: nw, h: nh }
  const above = (wide ? Math.min(note.y, hud.y) : Math.min(cast.y, buttons.y)) - GAP
  const bw = wide ? Math.min(320 * k, W * 0.5) : Math.min(351 * k, W * 0.94)
  const banner = { x: (W - bw) / 2, y: above - bw / 4, w: bw, h: bw / 4 }
  const party = { x: SIDE, y: top, w: 150 * k, h: Math.min(160 * k, (wide ? hud.y : banner.y) - GAP - top) }
  const beside = party.x + party.w + GAP, badge = { x: wide ? beside : SIDE, y: above - 38 * k, w: 132 * k, h: 38 * k }
  const aside = wide ? note : { ...note, x: beside, w: Math.min(nw, W - SIDE - beside) }
  // 押し合いのあいだは案内もボスの体力も出ないので、上を使う。手元から伸びる光線と親指をよける
  const pw = Math.min(370 * k, W - 2 * SIDE, wide ? 2 * (free - W / 2) : W)
  const push = { x: (W - pw) / 2, y: wide ? 8 : menu.y + menu.h + GAP, w: pw, h: pw * PUSH }
  // 戦績：試合が終わると自分用の表示は消えるので、本体の部品だけをよける
  const y0 = menu.y + menu.h + GAP, sw = wide ? Math.min(right - left, (H - y0 - SIDE) * 2.5, 540 * k) : Math.min(W - 2 * SIDE, 400 * k), sch = wide ? sw * 0.4 : buttons.y - GAP - y0
  const score = { x: wide ? (left + right - sw) / 2 : (W - sw) / 2, y: wide ? (y0 + H - SIDE - sch) / 2 : y0, w: sw, h: sch }
  // 手元の装備：横長で詠唱とボタンの間が空いていれば、そこ。なければ「インタラクト」の上の右端
  const from = cast.x + cast.w + 4, inside = wide && buttons.x - 4 - from >= 64, to = inside ? buttons.x - 4 : W - 4
  const r = Math.min((inside || !wide ? 46 : 36) * k, (to - from) / 2)
  const relic = { x: inside ? (from + to) / 2 : to - r, y: inside ? foot - ch - r : H - 154 - r, r }
  return { W, H, k, wide, guide, strip, party, badge, banner, push, score, hud, note, aside, cast, relic }
}

let last: Layout | null = null
/** いまの画面の割り付け。大きさが変わったときだけ計算し直す */
export function screenOf({ width, height }: { width: number; height: number }) {
  if (last?.W !== width || last.H !== height) last = layout(width, height)
  return last
}

/** カメラの前 z m に置く板を、画面の四角に合わせる。unit は 1 CSS px の長さ */
export function fit(o: Object3D, b: Box, { W, H }: Layout, unit: number, z = o.position.z) {
  o.position.set((b.x + b.w / 2 - W / 2) * unit, (H / 2 - b.y - b.h / 2) * unit, z)
  o.scale.set(b.w * unit, b.h * unit, 1)
}

const eye = new Vector3()
/** 1×1 の板を、カメラの depth m 前で画面の四角に合わせる */
export function hold(o: Object3D, b: Box, L: Layout, camera: Camera, depth: number) {
  camera.getWorldQuaternion(o.quaternion)
  fit(o, b, L, (2 * depth) / (Math.abs(camera.projectionMatrix.elements[5]) * L.H), -depth)
  o.position.applyQuaternion(o.quaternion).add(camera.getWorldPosition(eye))
}

type Sheet = ReturnType<typeof makeCanvas>
/** スマホ用の絵は 1px を 3 画素で描く */
const FINE = 3
/** 絵の左上 w×h（px）だけを使って描き直す。字の大きさも px で書ける */
export function start({ c, g, tex }: Sheet, w: number, h: number): Pen2D {
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(FINE, 0, 0, FINE, 0, 0)
  tex.repeat.set((w * FINE) / c.width, (h * FINE) / c.height); tex.offset.set(0, 1 - (h * FINE) / c.height); tex.needsUpdate = true
  g.textBaseline = 'middle'; g.textAlign = 'left'
  return g
}
/** PC・VR の描き方に戻す（ヘッドセットのブラウザーは、同じページのまま VR に入る）。h は使う高さ */
export function whole({ c, g, tex }: Sheet, h = c.height) { g.setTransform(1, 0, 0, 1, 0, 0); tex.repeat.set(1, h / c.height); tex.offset.set(0, 1 - h / c.height) }

// 言葉の区切りは端末の辞書から。使えない古い端末では 1 文字ずつ
const Segmenter = (Intl as unknown as { Segmenter?: new (lang: string, how: { granularity: 'word' }) => { segment(text: string): Iterable<{ segment: string }> } }).Segmenter
const words = Segmenter && new Segmenter('ja', { granularity: 'word' })
/** 文を幅に収まる行に分ける。言葉の途中では切らず、行の長さをそろえる */
export function wrap(g: Pen2D, text: string, width: number, most = 3): string[] {
  const parts = words ? Array.from(words.segment(text), (s) => s.segment) : [...text]
  const cut = (w: number) => {
    const lines = ['']
    for (const p of parts) {
      const now = lines[lines.length - 1]
      // 句読点と閉じかっこは、行の頭に置かない
      if (now && g.measureText(now + p).width > w && !/^[、。」』）！？ー…]/.test(p)) lines.push(p.trimStart())
      else lines[lines.length - 1] = now + p
    }
    return lines.map((l) => l.trimEnd())
  }
  let best = cut(width)
  if (best.length > most) { best = cut((g.measureText(text).width / most) * 1.12); return [...best.slice(0, most - 1), best.slice(most - 1).join('')] }
  for (let w = width * 0.94; best.length > 1 && w > width * 0.5; w *= 0.94) { const t = cut(w); if (t.length > best.length) break; best = t }
  return best
}

const DEG = Math.PI / 180
/**
 * VR の案内：1.9 m 先、幅 1.24 m（上下 6.7°）で、まん中は上 19.5°。
 * ボスの体力の帯は、そのすぐ下に続ける（上の端が 15.8°）。正面のおよそ 10° は空ける
 */
export const VR_GUIDE = { up: 19.5 * DEG, far: 1.9, w: 1.24 }, VR_STRIP = { top: 15.8 * DEG, w: 1 }
const follow = new Quaternion()
let frame = -1, at = 0
/** VR：頭の向きを、細かい揺れだけ抑えて追う。同じコマの中では同じ向きを返す */
export function headFollow(head: Quaternion, now: number, nth: number) {
  if (nth === frame) return follow
  const dt = (now - at) / 1000, angle = follow.angleTo(head)
  frame = nth; at = now
  // 急な振り向きでは遅らせず、正面を横切らせない
  if (dt > 0.25 || angle > 35 * DEG) follow.copy(head)
  else if (angle > 0.5 * DEG) follow.slerp(head, Math.max(1 - Math.exp(-dt / 0.11), 1 - (4 * DEG) / angle))
  return follow
}
