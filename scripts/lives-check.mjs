// 体力と負け：1 人は再接続を使い切ると負け／2 人は仲間が起こすまで倒れたまま／仲間に起こされれば回数は減らない
import { launchBrowser } from './browser.mjs'
const browser = await launchBrowser()
let bad = 0
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(ok ? 'ok  ' : 'NG  ', n, d === '' ? '' : JSON.stringify(d)) }
async function open(present) {
  const page = await browser.newPage({ viewport: { width: 640, height: 400 } })
  await page.routeWebSocket('**/*', () => {}); await page.goto('http://127.0.0.1:5342/')
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
  const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
  const until = (f, x, ms = 14000) => page.waitForFunction(f, x, { timeout: ms }).then(() => true, () => false)
  await ev((p) => window.__raid.setPresent(p), present); await wait(500)
  const press = async (id) => { await ev((id) => window.__raid.press('raid-' + id), id); await wait(250) }
  const state = () => ev(() => { const a = window.__raid; return { status: a.raid.b.status, reason: a.raid.b.reason, lives: a.player.lives, bars: a.player.bars, down: a.lab.get().active?.kind === 'down', used: a.raid.b.reconn } })
  const at = () => ev(() => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + 100 - a.clock.now()) })
  return { page, ev, wait, until, press, state, at }
}
const solo = async () => {
  const w = await open(false); await w.press('entry'); await w.press('start'); await w.wait(400); await w.at()
  let s = await w.state(); check('1 人・正式版の再接続は 2 回', s.lives === 2, s)
  for (const left of [1, 0]) {
    await w.ev(() => window.__raid.hurt(99)); await w.wait(200)
    check('体力 0 で倒れる', (await w.state()).down)
    await w.until(() => window.__raid.lab.get().active?.kind !== 'down'); await w.wait(400); s = await w.state()
    check(`自分で再接続すると、残り ${left} 回`, s.lives === left && s.status === 'running' && s.bars > 0, s)
  }
  await w.ev(() => window.__raid.hurt(99)); await w.until(() => window.__raid.raid.b.status === 'lost', null, 5000); s = await w.state()
  check('使い切ったあとに倒れると負け', s.status === 'lost' && /使い切/.test(s.reason), s)
  await w.page.close()
}
const pair = async () => {
  const w = await open(true), id = await w.ev(() => window.__raid.myId())
  const ally = (more = {}) => w.ev((more) => { const a = window.__raid; a.shared.set('raid:me:remote-a:v1', { ...(a.shared.get(`raid:me:${a.myId()}:v1`) ?? {}), consent: true, entry: true, kind: null, startS: 0, untilS: 0, fight: '', dmg: 0, dmgK: { gate: 0, core: 0, eye: 0 }, rep: {}, card: 'user', bars: 6, barsMax: 6, shell: null, ...more }) }, more)
  for (let i = 0; i < 2; i++) await w.press('diff') // 仕様です：0 回＋2 人で 1 回
  await ally(); await w.press('entry'); await w.wait(300); await w.press('start'); await w.wait(400); await w.at()
  await w.ev(() => window.__raid.remote({ x: 8, z: 8 }))
  let s = await w.state(); check('2 人・仕様ですの再接続は、全員で 1 回', s.lives === 1, s)
  const fight = await w.ev(() => window.__raid.raid.b.fight)
  await ally({ rep: { ['rc:' + fight]: 1 } }); await w.until(() => window.__raid.player.lives === 0, null, 4000)
  check('仲間が使うと、自分の残りも減る', (await w.state()).lives === 0)
  await w.ev(() => window.__raid.hurt(99)); await w.wait(500)
  const left = await w.ev(() => window.__raid.lab.get().active.until - performance.now()); s = await w.state()
  check('使い切ったあとは、仲間が起こすまで倒れたまま（負けではない）', s.down && s.status === 'running' && left > 500000, { left })
  await w.ev((id) => window.__raid.shared.set(`raid:help:${id}:v1`, window.__raid.clock.now()), id)
  await w.until(() => window.__raid.lab.get().active?.kind !== 'down', null, 4000); s = await w.state()
  check('仲間に起こされると全快', !s.down && s.bars > 0 && s.used === 1, s)
  // 仲間が抜けても、使った回数は残る
  await w.ev(() => window.__raid.show('remote-a', false)); await w.wait(700)
  check('使った人が抜けても、回数は戻らない', (await w.state()).lives === 0)
  await w.ev(() => { window.__raid.show('remote-a', true); window.__raid.remote({ x: 0, z: 20 }) }); await ally({ rep: { ['rc:' + fight]: 1 } }); await w.wait(500)
  await w.ev(() => window.__raid.hurt(99)); await w.wait(3000)
  check('無事な仲間がロビーにいるあいだは負けない', (await w.state()).status === 'running')
  const n = await w.ev(() => window.__raid.clock.now())
  await ally({ rep: { ['rc:' + fight]: 1 }, kind: 'down', startS: n, untilS: n + 600000 })
  await w.until(() => window.__raid.raid.b.status === 'lost', null, 5000); s = await w.state()
  check('全員が倒れると負け', s.status === 'lost' && /全員/.test(s.reason), s)
  await w.page.close()
}
const wipe = async () => {
  const w = await open(true)
  const ally = (more = {}) => w.ev((more) => { const a = window.__raid; a.shared.set('raid:me:remote-a:v1', { ...(a.shared.get(`raid:me:${a.myId()}:v1`) ?? {}), consent: true, entry: true, kind: null, startS: 0, untilS: 0, fight: '', dmg: 0, dmgK: { gate: 0, core: 0, eye: 0 }, rep: {}, card: 'user', bars: 6, barsMax: 6, shell: null, ...more }) }, more)
  await ally(); await w.press('entry'); await w.wait(300); await w.press('start'); await w.wait(400); await w.at(); await w.ev(() => window.__raid.remote({ x: 8, z: 8 }))
  const n = await w.ev(() => window.__raid.clock.now()); await ally({ kind: 'down', startS: n, untilS: n + 30000 }); await w.ev(() => window.__raid.hurt(99)); await w.wait(2500)
  let s = await w.state(); check('回数が残っていれば、全員が倒れても負けない', s.status === 'running' && s.down, s)
  const t = Date.now(); await w.until(() => window.__raid.lab.get().active?.kind !== 'down', null, 8000); await w.wait(400); s = await w.state()
  check('全滅から 5 秒ほどで、1 人が戻る', !s.down && s.used === 1 && Date.now() - t < 5000, s)
  await w.page.close()
}
const sky = async () => {
  const w = await open(false); for (let i = 0; i < 3; i++) await w.press('species')
  await w.press('entry'); await w.press('start'); await w.wait(400)
  await w.ev(() => { const a = window.__raid, m = a.me().position; a.clock.add(a.raid.b.startS + 200 - a.clock.now()); a.fly.on = true; a.fly.to = [m.x, 2, m.z] })
  await w.until(() => window.__raid.live.zone === 'sky', null, 9000); await w.ev(() => { window.__raid.fly.to = null }); await w.wait(9300)
  await w.ev(() => window.__raid.hurt(99)); await w.wait(300); await w.ev(() => { window.__raid.fly.on = false }); await w.until(() => window.__raid.live.zone === 'lobby', null, 6000); await w.wait(900)
  let s = await w.state(); check('空で倒れてロビーへ落ちても、倒れたまま', s.down && s.used === 0, s)
  await w.until(() => window.__raid.lab.get().active?.kind !== 'down'); await w.wait(400); s = await w.state()
  check('空でも、戻ると回数が 1 減る', s.used === 1 && s.lives === 1, s)
  await w.page.close()
}
for (const r of await Promise.allSettled([solo(), pair(), wipe(), sky()])) if (r.status === 'rejected') check('途中で止まった', false, String(r.reason).slice(0, 300))
await browser.close(); process.exit(bad ? 1 : 0)
