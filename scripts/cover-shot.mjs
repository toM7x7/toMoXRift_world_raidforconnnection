// 表紙の元の絵を撮る。開発サーバー（5342）と、手元のアバター（output/pv9/cast/）が要る。
//   node scripts/cover-shot.mjs → docs/screenshots/thumbnail-source-v9-2026-12-25.png（1280×720）
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { rig } from './pv9/rig.mjs'
import { film } from './pv9/film.mjs'
import { prep, shot } from './cover-set.mjs'
const out = join(import.meta.dirname, '../docs/screenshots/thumbnail-source-v9-2026-12-25.png')
const r = await rig({ width: 2560, blur: 1, ss: 1.5, quality: 1 })
try {
  await r.init({ settle: 300 }); await prep(r)
  const [file] = await film(r, shot, { marks: [7] })
  // 2 倍の大きさで撮って、半分に縮める
  const png = await r.page.evaluate(async (src) => {
    const im = new Image(); im.src = src; await im.decode()
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, 1280, 720); return c.toDataURL('image/png')
  }, 'data:image/jpeg;base64,' + readFileSync(file, 'base64'))
  writeFileSync(out, Buffer.from(png.split(',')[1], 'base64')); console.log(out)
} finally { await r.close() }
