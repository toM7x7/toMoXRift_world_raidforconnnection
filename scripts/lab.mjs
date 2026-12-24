// 撮影台： node scripts/lab.mjs host 出力名 '[{"n":"front","cam":[0,3,11,0,3,0],"set":{"hostile":0}}]' 900x760 [ふちの色] [前からの光の強さ]
// ふちの色（例 ff9a64）を付けると、空と床を消した透ける PNG になる（カットインの切り抜き用）
import { launchBrowser } from './browser.mjs'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
const [lab, name, json, size = '900x760', cut = '', key = ''] = process.argv.slice(2)
const out = join(import.meta.dirname, '../output/eye', name)
mkdirSync(out, { recursive: true })
const [width, height] = size.split('x').map(Number)
const b = await launchBrowser()
const p = await b.newPage({ viewport: { width, height } })
await p.routeWebSocket('**/*', () => {})
p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) console.log('CON', m.text().slice(0, 300)) })
await p.goto('http://127.0.0.1:5342/?lab=' + lab + (cut && '&cut=' + cut) + (key && '&key=' + key))
await p.waitForFunction(() => window.__lab, null, { timeout: 60000 })
await p.waitForFunction((l) => (l !== 'beast' && l !== 'ally') || window.__lab.ready, lab, { timeout: 60000 }); await p.waitForTimeout(1200)
for (const s of JSON.parse(existsSync(json) ? readFileSync(json, 'utf8') : json)) {
  await p.evaluate((s) => { if (s.set) Object.assign(window.__lab.state, s.set); window.__lab.cam(s.cam) }, s)
  await p.waitForTimeout(s.wait ?? 260)
  await p.screenshot({ path: join(out, s.n + '.png'), omitBackground: !!cut })
}
await b.close()
