/**
 * PV の編集を 1 コマずつ書き出す。時間割と言葉は edl.js、見た目は edit.js。
 *   node scripts/pv9/cut.mjs draft [始まり-終わり|場面,…] [--jobs=3] [--every=1]   → output/pv9/cut-draft/NNNNN.jpg
 *   node scripts/pv9/cut.mjs rush                                                  → output/pv9/cut-rush/
 * 動画にするのは pack.mjs。--sheet=名前 で、撮ったコマのまとめ画像も作る
 */
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { launchBrowser } from '../browser.mjs'
import { AT, LEN, TOTAL } from './edl.js'

const root = resolve(import.meta.dirname, '../../output/pv9'), args = process.argv.slice(2), flag = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d
const [dir = 'draft', pick = ''] = args.filter((a) => !a.startsWith('--')), every = +flag('every', 1), out = join(root, 'cut-' + dir); mkdirSync(out, { recursive: true })
const range = pick ? pick.split(',').flatMap((p) => { const m = p.match(/^(\d+)-(\d+)$/), a = m ? +m[1] : /^\d+$/.test(p) ? +p : AT[p], b = m ? +m[2] : /^\d+$/.test(p) ? +p + 1 : AT[p] + LEN[p]; if (a === undefined) throw Error('場面が無い: ' + p); return Array.from({ length: Math.ceil((b - a) / every) }, (_, i) => a + i * every) }) : Array.from({ length: Math.ceil(TOTAL / every) }, (_, i) => i * every)
// 絵を配るだけの小さなサーバー。開発サーバーは書き出すたびにファイルの変化を見て重くなるので、通さない
const top = resolve(import.meta.dirname, '../..'), TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', jpg: 'image/jpeg', webp: 'image/webp' }
const server = createServer((q, a) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = [join(top, u), join(top, 'public', u)].find((f) => f.startsWith(top) && existsSync(f) && statSync(f).isFile())
  if (!f) { a.writeHead(404); return a.end() }
  a.writeHead(200, { 'content-type': TYPE[f.split('.').pop()] ?? 'application/octet-stream', 'cache-control': 'no-store' }); createReadStream(f).pipe(a)
})
await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
const jobs = Math.min(+flag('jobs', 3), Math.ceil(range.length / 20)), t0 = Date.now(), files = range.map((f) => join(out, String(f).padStart(5, '0') + '.jpg'))
await Promise.all(Array.from({ length: jobs }, async (_, j) => {
  const b = await launchBrowser(), p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => console.log('NG', String(e.stack ?? e).slice(0, 600)))
  try {
    await p.goto(`http://127.0.0.1:${server.address().port}/scripts/pv9/edit.html?dir=` + dir, { timeout: 120000 }); await p.waitForFunction(() => window.__edit, null, { timeout: 60000 })
    for (let i = Math.floor((range.length * j) / jobs); i < Math.floor((range.length * (j + 1)) / jobs); i++) writeFileSync(files[i], Buffer.from(await p.evaluate((f) => window.__edit.frame(f), range[i]), 'base64'))
  } finally { await b.close() }
}))
server.close()
console.log(`${range.length} コマ ${((Date.now() - t0) / 1000).toFixed(1)} 秒`)
if (flag('sheet')) { const f = join(root, `sheet-${flag('sheet')}.jpg`); execFileSync('python', [join(import.meta.dirname, '../sheet.py'), f, flag('cols', '5'), flag('w', '480'), ...files]); console.log(f) }
