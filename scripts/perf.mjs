// コマ時間を見くらべる。 node scripts/perf.mjs ポート [ポート ...]  交互に 2 回ずつ、場面ごとに 4 秒
import { launchBrowser } from './browser.mjs'
import { pointerAttack } from './raid-input.mjs'
const ports = process.argv.slice(2), rows = {}
const browser = await launchBrowser()
const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)]
async function run(port) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  await page.routeWebSocket('**/*', () => {})
  await page.goto(`http://127.0.0.1:${port}/?hud=1&cam=0,1.6,22,0,1.7,14`)
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
  await page.evaluate(() => window.__raid.setPresent(false)); await page.waitForTimeout(1500)
  const ev = (f, x) => page.evaluate(f, x)
  const look = (...p) => ev((p) => window.__raid.cam.splice(0, 6, ...p), p)
  const at = (ms) => ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms)
  const rec = async (k) => {
    const d = await ev(() => new Promise((done) => { const out = []; let last = performance.now(); const end = last + 4000; const f = (t) => { out.push(t - last); last = t; t < end ? requestAnimationFrame(f) : done(out.slice(2)) }; requestAnimationFrame(f) }))
    ;((rows[port] ??= {})[k] ??= []).push(...d)
  }
  await rec('ロビー')
  await ev(() => window.__raid.press('raid-entry')); await page.waitForTimeout(300); await ev(() => window.__raid.press('raid-start')); await page.waitForTimeout(500)
  await ev(() => window.__raid.tp([0, 0, 8], 0)); await look(0, 1.6, 9, 0, 3.4, -10); await at(3000); await rec('幕1と噴出')
  await at(200); await ev(() => window.__raid.damage('gate', 500)); await page.waitForFunction(() => window.__raid.clashProbe.shown, null, { timeout: 9000 }); await rec('押し合い')
  for (let i = 0; i < 14; i++) { await pointerAttack(page, 640, 440); await page.waitForTimeout(110); if (await ev(() => window.__raid.raid.b.clash?.result)) break }
  await page.waitForFunction(() => window.__raid.raid.b.act === 2, null, { timeout: 15000 }); await at(100); await rec('裏切り')
  await page.close()
}
for (let i = 0; i < 2; i++) for (const p of ports) await run(p)
await browser.close()
for (const p of ports) for (const [k, d] of Object.entries(rows[p])) console.log(p, k, 'p50', q(d, .5).toFixed(1), 'p95', q(d, .95).toFixed(1), 'max', Math.max(...d).toFixed(0), 'n', d.length)
