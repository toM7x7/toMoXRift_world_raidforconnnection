// 表紙の仕上げ。巨獣の目と口の光・斬撃が当たった火花と破片・火の粉・四すみの暗さを足し、一覧で見える大きさの見本も書き出す。
//   node scripts/cover.mjs → public/thumbnail.png（1280×720）と docs/screenshots/cover-card.png（320×180）
//   node scripts/cover.mjs 出力.png [元の絵] … 試しに書き出すとき
// 元の絵は cover-shot.mjs で撮る。題字と小さな言葉は、場面の中の看板に描いてある（cover-set.mjs）。
// 下の座標は、元の絵の上の点。cover-set.mjs で巨獣や剣士を動かしたら、合わせ直す。
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchBrowser } from './browser.mjs'
const base = join(import.meta.dirname, '..'), shots = join(base, 'docs/screenshots'), src = process.argv[3] ?? join(shots, 'thumbnail-source-v9-2026-12-25.png')
const spots = {
  eyes: [[613, 164, 1], [471, 210, 0.55]], // 巨獣の目 [x, y, 大きさ]
  mouth: [[518, 298], [578, 272], [642, 242]], // 口の中
  hit: [326, 226], // 斬撃が前足に当たった所
  clear: [[436, 86, 744, 380], [70, 100, 262, 352], [1040, 160, 1240, 322]], // 火の粉をかけない所（巨獣の顔・剣士・鏡餅）[左, 上, 右, 下]
}
const browser = await launchBrowser()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const [full, card] = await page.evaluate(async ([src, { eyes, mouth, hit, clear }]) => {
    const im = new Image(); im.src = src; await im.decode()
    const make = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; return [c, g] }
    const [c, g] = make(1280, 720), rand = (i) => { const v = Math.sin(i * 91.7 + 4.1) * 43758.5453; return v - Math.floor(v) }
    const spot = (x, y, r, stops) => { const f = g.createRadialGradient(x, y, 0, x, y, r); for (const [k, color] of stops) f.addColorStop(k, color); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2) }
    g.drawImage(im, 0, 0, 1280, 720)
    // 四すみを少し沈める
    g.globalCompositeOperation = 'multiply'
    const v = g.createRadialGradient(600, 360, 430, 600, 360, 880); v.addColorStop(0, '#ffffff'); v.addColorStop(1, '#6d7199'); g.fillStyle = v; g.fillRect(0, 0, 1280, 720)
    // 割れて飛ぶ岩のかけら（明るい面と暗い面の 2 色で、場面の岩に合わせる）
    g.globalCompositeOperation = 'source-over'
    const [X, Y] = hit
    for (let i = 0; i < 13; i++) {
      const a = -2.75 + 2.9 * ((i + 0.7 * rand(i + 7)) / 13), d = 40 + 62 * rand(i + 21), r = 3.2 + 6.4 * rand(i + 33) ** 1.6, t = rand(i + 40) * 6.3, x = X + Math.cos(a) * d * 1.15, y = Y + Math.sin(a) * d
      const at = (k, q) => [x + Math.cos(t + k) * r * q, y + Math.sin(t + k) * r * q], A = at(0, 1.35), B = at(1.7, 0.85), C = at(3.1, 1.15), D = at(4.5, 0.8)
      for (const [color, pts] of [['#8d5a3e', [A, B, C]], ['#2c1c1e', [A, C, D]]]) { g.fillStyle = color; g.beginPath(); pts.forEach((p, j) => (j ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill() }
      g.strokeStyle = 'rgba(255,170,80,.9)'; g.lineWidth = 1; g.beginPath(); g.moveTo(...A); g.lineTo(...B); g.stroke()
    }
    g.globalCompositeOperation = 'lighter'
    // 斬撃が当たった火花：まん中の光と、とがった筋
    spot(X, Y, 78, [[0, 'rgba(255,190,90,.75)'], [0.3, 'rgba(255,120,40,.34)'], [1, 'rgba(255,60,0,0)']])
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * 6.283 + 0.36 * rand(i + 60), l = 26 + 58 * rand(i + 75) ** 1.5, w = 1.6 + 2.2 * rand(i + 90), f = g.createLinearGradient(X, Y, X + Math.cos(a) * l, Y + Math.sin(a) * l)
      f.addColorStop(0, 'rgba(255,250,220,1)'); f.addColorStop(0.45, 'rgba(255,200,90,.85)'); f.addColorStop(1, 'rgba(255,110,20,0)'); g.fillStyle = f
      g.beginPath(); g.moveTo(X - Math.sin(a) * w, Y + Math.cos(a) * w); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.lineTo(X + Math.sin(a) * w, Y - Math.cos(a) * w); g.closePath(); g.fill()
    }
    spot(X, Y, 17, [[0, 'rgba(255,255,240,1)'], [0.45, 'rgba(255,236,170,.85)'], [1, 'rgba(255,170,60,0)']])
    // 巨獣の目と口
    for (const [x, y, k] of eyes) { spot(x, y, 46 * k, [[0, 'rgba(255,160,50,.8)'], [0.28, 'rgba(255,100,24,.36)'], [1, 'rgba(255,50,0,0)']]); spot(x, y, 9 * k, [[0, 'rgba(255,246,205,1)'], [1, 'rgba(255,190,80,0)']]) }
    for (const [x, y] of mouth) spot(x, y, 58, [[0, 'rgba(255,100,20,.24)'], [1, 'rgba(255,60,0,0)']])
    // 火の粉
    for (let i = 0; i < 64; i++) {
      const x = 60 + rand(i) * 1010, y = 10 + rand(i + 50) * 310, r = 1 + rand(i + 100) ** 3 * 3
      if (clear.some(([a, b, c, d]) => x > a && x < c && y > b && y < d)) continue
      spot(x, y, r * 4, [[0, 'rgba(255,120,40,.5)'], [1, 'rgba(255,70,0,0)']]); spot(x, y, r, [[0, 'rgba(255,240,190,1)'], [0.6, 'rgba(255,180,80,.9)'], [1, 'rgba(255,120,30,0)']])
    }
    g.globalCompositeOperation = 'source-over'
    const [s, h] = make(320, 180); h.drawImage(c, 0, 0, 320, 180)
    return [c.toDataURL('image/png'), s.toDataURL('image/png')]
  }, [`data:image/${src.endsWith('.jpg') ? 'jpeg' : 'png'};base64,` + readFileSync(src, 'base64'), spots])
  const save = (path, data) => { writeFileSync(path, Buffer.from(data.split(',')[1], 'base64')); console.log(path) }
  save(process.argv[2] ?? join(base, 'public/thumbnail.png'), full); save(process.argv[2] ? process.argv[2].replace(/\.png$/, '-card.png') : join(shots, 'cover-card.png'), card)
} finally { await browser.close() }
