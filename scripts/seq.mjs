// 時計を止めて 1 コマずつ撮る（連続するコマの点検用）。 node scripts/seq.mjs 出力名 場面 [場面 ...]
// ブラウザーの時計を差しかえるので、何度撮っても同じ間隔になる。
import { launchBrowser } from './browser.mjs'
import { pointerAttack } from './raid-input.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const [name = 'seq', ...only] = process.argv.slice(2)
const out = join(import.meta.dirname, '../output/eye', name)
mkdirSync(out, { recursive: true })
const browser = await launchBrowser(), problems = []
async function open(cam) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  page.on('pageerror', (e) => problems.push(String(e).slice(0, 300)))
  await page.routeWebSocket('**/*', () => {})
  await page.clock.install()
  await page.goto(`http://127.0.0.1:5342/?hud=1&cam=${cam}`)
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 90000 })
  await page.addStyleTag({ content: '#root > div > div:not(:first-child){display:none!important}' })
  await page.evaluate(() => window.__raid.setPresent(false))
  const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
  await wait(900)
  const a = {
    page, ev, wait,
    look: (...p) => ev((p) => window.__raid.cam.splice(0, 6, ...p), p),
    tp: async (x, z, y = 0) => { await ev((p) => window.__raid.tp(p, 0), [x, y, z]); await wait(350) },
    press: async (id) => { await ev((id) => window.__raid.press('raid-' + id), id); await wait(300) },
    at: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms); await wait(100) },
    damage: (k, n) => ev(([k, n]) => window.__raid.damage(k, n), [k, n]),
    act: (n) => page.waitForFunction((n) => window.__raid.raid.b.act === n, n, { timeout: 15000 }),
    freeze: async () => { for (const more of [400, 1200, 4000]) { try { return await page.clock.pauseAt(await ev(() => Date.now()) + more) } catch (e) { if (more === 4000) throw e } } },
    seq: async (n, count, step) => { for (let i = 0; i < count; i++) { await page.screenshot({ path: join(out, `${n}-${String(i).padStart(2, '0')}.png`) }); for (let t = 0; t < step; t += 17) await page.clock.runFor(Math.min(17, step - t)) } },
    start: async () => { await a.press('entry'); await a.press('start'); await wait(600) },
    win: async () => { await page.waitForFunction(() => window.__raid.clashProbe.shown, null, { timeout: 9000 }); for (let i = 0; i < 14; i++) { await pointerAttack(page, 480, 330); await wait(110); if (await ev(() => window.__raid.raid.b.clash?.result)) break } },
  }
  return a
}
const scenes = {
  async lava(a) { await a.start(); await a.at(3200)
    const c = await a.ev(() => window.__raid.gimmickProbe.circles.find((c) => c.key.includes(':arena:')))
    const z = Math.min(12, c.z + 9); await a.tp(c.x, z); await a.look(c.x, 1.6, z, c.x, 1.6, c.z)
    await a.at(4400); await a.freeze(); await a.seq('lava', 24, 85) },
  async lane(a) { await a.start(); await a.tp(0, 9); await a.look(0, 2.2, 11, 0, 1.4, -4)
    await a.at(16000); await a.page.waitForFunction(() => window.__raid.scene.getObjectByName('raid-surge')?.visible, null, { timeout: 30000, polling: 30 }); await a.freeze(); await a.seq('lane', 16, 70) },
  async won(a) { await a.start(); await a.look(0, 1.7, 9, 0, 6.2, -10); await a.ev(() => { const { shared, raid } = window.__raid; shared.set('raid:battle:v1', { ...raid.b, act: 5, done: { gate: true, core: true, eye: true }, status: 'won', endS: raid.now }) }); await a.wait(120); await a.freeze(); await a.seq('won', 24, 330) },
  async clash(a) { await a.start(); await a.tp(3, 6); await a.look(4.5, 2, 9, -1, 2.6, -6); await a.at(200); await a.damage('gate', 500)
    await a.page.waitForFunction(() => window.__raid.clashProbe.shown, null, { timeout: 9000 }); await a.wait(700); await a.freeze(); await a.seq('clash', 12, 50) },
  async turn(a) { await a.start(); await a.tp(0, 6); await a.look(0, 1.6, 6, 0, 3.2, -10); await a.at(200); await a.damage('gate', 500); await a.win(); await a.act(2)
    await a.freeze(); await a.seq('turn', 30, 150) },
  async eye(a) { await a.start(); await a.tp(-41, 2); await a.look(-41, 1.7, 0.2, -41, 2.9, -6); await a.wait(400); await a.freeze(); await a.seq('eye', 12, 110)
    await a.look(-43.4, 1.6, -0.6, -44, 1.2, -3); await a.page.clock.runFor(60); await a.seq('console', 1, 17) },
}
const jobs = (only.length ? only : Object.keys(scenes)), t0 = Date.now()
const run = async () => { while (jobs.length) { const k = jobs.shift(); const a = await open(k === 'eye' ? '-41,1.7,2,-41,2.9,-6' : '0,1.6,9,0,3,-10'); try { await scenes[k](a) } catch (e) { problems.push(k + ' ' + String(e).slice(0, 250)) } await a.page.close() } }
await Promise.all([run(), run(), run()])
await browser.close()
console.log(((Date.now() - t0) / 1000).toFixed(0) + 's', problems)
