// 好きな場所・時刻を 1 枚ずつ撮る。 node scripts/look.mjs 出力名 "手順(JS)"  手順の中で a.start / a.look / a.shot などが使える
import { launchBrowser } from './browser.mjs'
import { pointerAttack } from './raid-input.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const [name, code, size = '1440x810'] = process.argv.slice(2)
const out = join(import.meta.dirname, '../output/look'); mkdirSync(out, { recursive: true })
const [width, height] = size.split('x').map(Number)
const browser = await launchBrowser()
const problems = []
const page = await browser.newPage({ viewport: { width, height } })
page.on('pageerror', (e) => problems.push(String(e).slice(0, 400)))
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) problems.push(m.text().slice(0, 700)) })
await page.routeWebSocket('**/*', () => {})
const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
await page.goto('http://127.0.0.1:5342/?hud=1&cam=0,1.6,5,0,3.4,-10')
await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 90000 })
await page.addStyleTag({ content: '#root > div > div:not(:first-child){display:none!important}' })
await ev(() => window.__raid.setPresent(false)); await wait(900)
const a = {
  page, ev, wait,
  look: async (...p) => { await ev((p) => window.__raid.cam.splice(0, 6, ...p), p); await wait(260) },
  tp: async (x, z, y = 0) => { await ev((p) => window.__raid.tp(p, 0), [x, y, z]); await wait(420) },
  press: async (id) => { const r = await ev((id) => window.__raid.press('raid-' + id), id); if (r !== 'ok') problems.push(`press ${id} ${r}`); await wait(300) },
  at: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms); await wait(120) },
  add: async (ms) => { await ev((ms) => window.__raid.clock.add(ms), ms); await wait(120) },
  damage: (k, n, part) => ev(([k, n, part]) => window.__raid.damage(k, n, part), [k, n, part]),
  attack: async () => { await pointerAttack(page, width / 2, height * 0.62); await wait(120) },
  act: (n) => page.waitForFunction((n) => window.__raid.raid.b.act === n, n, { timeout: 15000 }),
  shot: async (n = '') => { await page.screenshot({ path: join(out, name + n + '.png') }) },
  seq: async (n, count = 8, gap = 60) => { for (let i = 0; i < count; i++) { await a.shot(`-${n}-${String(i).padStart(2, '0')}`); await wait(gap) } },
  start: async () => { await a.press('entry'); await a.press('start'); await wait(700) },
  keep: () => ev(() => { const p = window.__raid.player; p.bars = p.max; p.lockUntil = 0 }),
  /** 巣に変わるところまで削る */
  nest: async () => { await a.start(); await a.at(300); await a.damage('gate', await ev(() => window.__raid.raid.b.keyMax.gate * 0.27)); await page.waitForFunction(() => window.__raid.raid.b.nestAt, null, { timeout: 6000 }) },
  nestAt: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.nestAt + ms - a.clock.now()) }, ms); await wait(140) },
  push: () => page.waitForFunction(() => window.__raid.clashProbe.shown, null, { timeout: 15000 }),
  win: async () => { for (let i = 0; i < 14; i++) { await a.attack(); if (await ev(() => window.__raid.raid.b.clash?.result)) break } },
  /** フライモードのまね */
  fly: (x, y, z) => ev((p) => { const f = window.__raid.fly; f.on = p !== null; f.to = p }, x === undefined ? null : [x, y, z]),
  /** 空のレイドを始めて、雲の上へ上がる。ready なら集合を待たずに始まるところまで */
  sky: async (diff = 0) => { for (let i = 0; i < 3; i++) await a.press('species'); for (let i = 0; i < diff; i++) await a.press('diff'); await a.start(); await wait(300); await ev(() => { const r = window.__raid, m = r.me().position; r.clock.add(r.raid.b.startS + 200 - r.clock.now()); r.fly.on = true; r.fly.to = [m.x, 2, m.z] }); await page.waitForFunction(() => window.__raid.live.zone === 'sky', null, { timeout: 9000 }); await ev(() => { window.__raid.fly.to = null }); await wait(300) },
  phaseAt: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.air.phaseAt + ms - a.clock.now()) }, ms); await wait(140) },
  skyDamage: (n, racks = [0, 0, 0]) => ev(([n, r]) => { const a = window.__raid, q = a.airMine; if (q.fight !== a.raid.b.fight) Object.assign(q, { fight: a.raid.b.fight, n: 0, r: [0, 0, 0] }); q.n += n; r.forEach((v, i) => { q.r[i] += v }) }, [n, racks]),
  phase: (n) => page.waitForFunction((n) => window.__raid.raid.b.air?.phase === n, n, { timeout: 9000 }),
  /** 高難度の幕4 まで進めて、空中戦の直前へ */
  host: async (diff = 1) => { for (let i = 0; i < diff; i++) await a.press('diff'); await a.skip(4); for (const k of ['gate','core','eye']) await a.damage(k, 9000); await a.act(6) },
  skip: async (n) => {
    await a.start(); await a.at(200); await a.damage('gate', 900); await a.push(); await a.win(); await a.act(2); await a.at(4300)
    if (n >= 3) { await a.damage('core', 900); await a.act(3); await a.at(100) }
    if (n >= 4) { await a.damage('eye', 50); await a.act(4); await a.at(100) }
  },
}
try { await new (Object.getPrototypeOf(async function () {}).constructor)('a', code)(a) } catch (e) { problems.push(String(e).slice(0, 500)); await a.shot('-fault').catch(() => {}) }
console.log([...new Set(problems)].slice(0, 6).join('\n') || 'ok')
// 閉じる所で止まることがある。撮れていれば終わってよい
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 8000))])
process.exit(0)
