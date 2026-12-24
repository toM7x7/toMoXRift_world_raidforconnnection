// 敵の体をすり抜けないか。歩いて正面からぶつかる／敵が重なってきたら外へ出される／審判官／空のくじら
import { launchBrowser } from './browser.mjs'
const port = process.env.PORT ?? 5342
const browser = await launchBrowser()
let bad = 0
// パソコンが混んでコマが進まないと、歩けずに誤判定する。測れなかったと出して、流し直す
const again = (n, k) => { bad++; console.log('測れない', n, `1.8 秒で ${k} コマ。空いているときに流し直す`) }
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'NG  ', n, d) }
async function open() {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } })
  await page.routeWebSocket('**/*', () => {})
  await page.goto(`http://127.0.0.1:${port}/`)
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
  const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
  await ev(() => window.__raid.setPresent(false)); await wait(400)
  const start = async () => { await ev(() => window.__raid.press('raid-entry')); await wait(300); await ev(() => window.__raid.press('raid-start')); await wait(400) }
  const at = (ms) => ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms)
  const me = () => ev(() => { const p = window.__raid.me().position; return [p.x, p.y, p.z] })
  return { page, ev, wait, start, at, me }
}
// 目の前から体のほうへ歩き続け、体の中心へいちばん近づいた距離を測る
async function walk(w, key, from, r, name) {
  await w.ev(([k, f]) => { const a = window.__raid, c = a.targets.get(k).center; a.player.bars = 99; a.tp([c.x + f[0], 0.1, c.z + f[1]]); const turn = () => { const q = a.targets.get(k)?.center; if (q) a.fly.face = [q.x, 1.2, q.z]; if (a.fly.face) requestAnimationFrame(turn) }; turn() }, [key, from])
  await w.wait(300)
  await w.ev((k) => { const a = window.__raid, s = (window.__near = { d: 99, on: true, n: 0 }); const f = () => { s.n++; const p = a.me().position, c = a.targets.get(k)?.center; if (c) s.d = Math.min(s.d, Math.hypot(p.x - c.x, p.z - c.z)); if (s.on) requestAnimationFrame(f) }; f() }, key)
  await w.page.keyboard.down('w'); await w.wait(1800); await w.page.keyboard.up('w')
  const { d, n } = await w.ev(() => { window.__near.on = false; window.__raid.fly.face = null; return window.__near })
  if (n < 40) return again(name, n)
  check(name, d > r - 0.25 && d < r + 2.2, `いちばん近い距離 ${d.toFixed(2)}m（胴の太さ ${r}m）`)
}
const ground = async () => {
  const w = await open(); await w.start(); await w.at(600); await w.wait(500)
  const r = await w.ev(() => window.__raid.targets.get('gate').r)
  await walk(w, 'gate', [0, 4.6], r, '巨獣：正面から歩いても入れない')
  await walk(w, 'gate', [4.6, 0], r, '巨獣：横から歩いても入れない')
  const n = await w.ev(() => { const a = window.__raid, c = a.targets.get('gate').center; const n = a.solidProbe.pushed; a.tp([c.x + 0.3, 0.1, c.z]); return n })
  await w.wait(900)
  const o = await w.ev((n) => { const a = window.__raid, c = a.targets.get('gate').center, p = a.me().position; return { d: Math.hypot(p.x - c.x, p.z - c.z), n: a.solidProbe.pushed - n, z: a.live.zone } }, n)
  check('巨獣：体の中に入ってしまったら外へ出る', o.d > r - 0.1 && o.z === 'arena', JSON.stringify(o))
  await w.page.close()
}
const judge = async () => {
  const w = await open(); await w.start(); await w.at(600)
  await w.ev(() => window.__raid.tp([52, 0.1, 4], 0)); await w.wait(700)
  await walk(w, 'core', [0, 4.6], 2, '審判官：正面から歩いても入れない')
  await w.page.close()
}
const sky = async () => {
  const w = await open()
  for (let i = 0; i < 3; i++) { await w.ev(() => window.__raid.press('raid-species')); await w.wait(250) }
  await w.start()
  const mode = await w.ev(() => window.__raid.raid.b.mode)
  await w.ev(() => { const a = window.__raid; a.clock.add(a.raid.b.startS + 200 - a.clock.now()); const m = a.me().position; a.fly.speed = 40; a.fly.on = true; a.fly.to = [m.x, 2, m.z] })
  await w.page.waitForFunction(() => window.__raid.live.zone === 'sky', null, { timeout: 9000 })
  await w.ev(() => { window.__raid.fly.to = null }); await w.page.waitForFunction(() => window.__raid.raid.b.air?.phase === 1, null, { timeout: 9000 })
  await w.ev(() => { const a = window.__raid; a.clock.add(a.raid.b.air.phaseAt + 500 - a.clock.now()) }); await w.wait(1200)
  const o = await w.ev(async () => {
    const a = window.__raid, c = () => a.targets.get('gate').center, k = c()
    a.player.bars = 99; a.fly.speed = 14
    let near = 99; const t = performance.now(), n = a.solidProbe.pushed
    a.tp([k.x + 9, k.y - 0.9, k.z])
    while (performance.now() - t < 2600) { const p = a.me().position, q = c(); a.fly.to = [q.x, q.y - 0.9, q.z]; if (performance.now() - t > 300) near = Math.min(near, Math.hypot(p.x - q.x, p.y + 0.9 - q.y, p.z - q.z)); await new Promise(requestAnimationFrame) }
    return { near, phase: a.raid.b.air?.phase, on: a.solidProbe.on.whale, pushed: a.solidProbe.pushed - n }
  })
  check('くじら：飛んで突っこんでも入れない', mode === 'sky' && o.on && o.near > 2.4, JSON.stringify({ mode, ...o }))
  await w.page.close()
}
const T = { ground, judge, sky }
for (const k of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(T)) await T[k]().catch((e) => check('途中で止まった', false, String(e).slice(0, 200)))
await browser.close()
process.exit(bad ? 1 : 0)
