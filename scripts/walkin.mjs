// 本物の W キーで、いろいろな向きから巨獣へ歩き続ける。体の中へどれだけ入れるか（深さ）を毎コマ測る
import { launchBrowser } from './browser.mjs'
const b = await launchBrowser(), page = await b.newPage({ viewport: { width: 640, height: 400 } })
await page.routeWebSocket('**/*', () => {}); await page.goto('http://127.0.0.1:5342/')
await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
await ev(() => window.__raid.setPresent(false))
const sp = Number(process.argv[2] ?? 0); for (let i = 0; i < sp; i++) { await ev(() => window.__raid.press('raid-species')); await wait(250) }
for (const id of ['entry', 'start']) { await ev((id) => window.__raid.press('raid-' + id), id); await wait(500) }
await ev(() => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + 200 - a.clock.now()) }); await wait(700)
for (const [dx, dz] of [[0, 7], [5, 5], [-5, 5], [7, 0], [-7, 0], [3, 7], [-3, 7]]) {
  const r = await ev(async ([dx, dz]) => {
    const a = window.__raid, H = await import('/src/raid/hull.ts'), T = a.targets.get('gate').center
    a.player.bars = 99; a.player.lockUntil = 0; a.tp([T.x + dx, 0.05, Math.min(9, T.z + dz)])
    window.__w = { deep: 0, long: 0, cur: 0, n: 0, min: 99, pushed: a.solidProbe.pushed, on: true }
    let last = performance.now()
    const f = (t) => { const w = window.__w; if (!w.on) return; w.n++
      const c = a.targets.get('gate')?.center, p = a.me().position; if (c) { a.fly.face = [c.x, 1.2, c.z]; w.min = Math.min(w.min, Math.hypot(p.x - c.x, p.z - c.z))
        const rb = window.__raid.scene.getObjectByName('raid-magma-beast') }
      requestAnimationFrame(f) }; requestAnimationFrame(f)
    return [T.x, T.z, a.targets.get('gate').r]
  }, [dx, dz])
  await wait(250); await page.keyboard.down('w'); await wait(2600); await page.keyboard.up('w')
  console.log(dx, dz, JSON.stringify(await ev(() => { const w = window.__w, a = window.__raid, p = a.me().position, c = a.targets.get('gate').center; w.on = false; a.fly.face = null; return { min: +w.min.toFixed(2), end: +Math.hypot(p.x - c.x, p.z - c.z).toFixed(2), me: [+p.x.toFixed(1), +p.z.toFixed(1)], c: [+c.x.toFixed(1), +c.z.toFixed(1)], pushed: a.solidProbe.pushed - w.pushed, n: w.n } })), 'r', r[2].toFixed(2))
}
await b.close()
