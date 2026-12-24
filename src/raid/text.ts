/**
 * 文字は 2D キャンバスに描いてテクスチャにする（フォントのファイルを持たない検証用）。
 * 端末の日本語フォントを使う。
 */
import { CanvasTexture, SRGBColorSpace } from 'three'

export const FONT = '"Noto Sans JP", "Hiragino Sans", "Yu Gothic UI", "Meiryo", sans-serif'

export interface Line {
  text: string
  size: number
  color?: string
  bold?: boolean
}

export type Pen2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

export function makeCanvas(w: number, h: number) {
  // テクスチャ専用。旧端末のフォールバックも文書ツリーには追加しない。
  const c = typeof OffscreenCanvas==='function' ? new OffscreenCanvas(w,h) : document.createElement('canvas')
  c.width = w
  c.height = h
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  const g = c.getContext('2d')
  if (!g || !('fillRect' in g)) throw new Error('2D canvas unavailable')
  return { c, g, tex }
}

/** 行を上から順に描く（中央ぞろえ）。背景は bg、null なら透明 */
export function drawLines(g: Pen2D, w: number, h: number, lines: Line[], bg: string | null, align: 'center' | 'left' = 'center', pad = 24) {
  g.clearRect(0, 0, w, h)
  if (bg === 'board') {
    // 立て板：角丸・ふちつき。後ろの柱が透けない濃さ
    g.beginPath(); g.roundRect(3, 3, w - 6, h - 6, 34); g.fillStyle = 'rgba(8,17,36,.95)'; g.fill(); g.lineWidth = 3; g.strokeStyle = '#7dd8ff'; g.stroke()
  } else if (bg) {
    g.fillStyle = bg
    g.fillRect(0, 0, w, h)
  }
  const total = lines.reduce((s, l) => s + l.size * 1.3, 0)
  let y = align === 'center' ? (h - total) / 2 : pad
  g.textBaseline = 'top'
  g.textAlign = align
  for (const l of lines) {
    g.font = `${l.bold ? 'bold ' : ''}${l.size}px ${FONT}`
    g.fillStyle = l.color ?? '#fff'
    g.fillText(l.text, align === 'center' ? w / 2 : pad, y + l.size * 0.12, w - pad * 2)
    y += l.size * 1.3
  }
}

export function textTexture(w: number, h: number, lines: Line[], bg: string | null) {
  const { g, tex } = makeCanvas(w, h)
  drawLines(g, w, h, lines, bg)
  tex.needsUpdate = true
  return tex
}

export function pill(g: Pen2D, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, Math.min(h / 2, 12)); g.fill()
}
/** 横棒。k は満ちている割合、a→b は左から右への色 */
export function meter(g: Pen2D, x: number, y: number, w: number, h: number, k: number, a: string, b: string) {
  pill(g, x, y, w, h, '#1d2a44')
  if (k <= 0) return
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, Math.min(h / 2, 12)); g.clip()
  const c = g.createLinearGradient(x, 0, x + w, 0); c.addColorStop(0, a); c.addColorStop(1, b)
  g.fillStyle = c; g.fillRect(x, y, w * Math.min(1, k), h)
  g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, y, w * Math.min(1, k), h * 0.36)
  g.restore()
}
