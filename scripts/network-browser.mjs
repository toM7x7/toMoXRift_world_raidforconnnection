import { settleClash } from './clash-test.mjs'
// dev (5342) 上で予告・判定・回線の変化を調べる。1台の実ブラウザーと人形を使用。
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launchBrowser } from './browser.mjs'

const base = `http://127.0.0.1:${Number(process.env.RAID_DEV_PORT ?? 5342)}/`
const out = join(import.meta.dirname, '..', 'output', 'playwright', 'network')
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
await page.routeWebSocket(base.replace('http:', 'ws:') + '?token=*', () => {})
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
const ev = (f, a) => page.evaluate(f, a)
const until = async (f, arg = null, timeout = 10000) => (await page.waitForFunction(f, arg, { timeout })).dispose()
const shot = (id) => page.screenshot({ path: join(out, id + '.png') })
const press = async (id) => assert.equal(await ev((id) => window.__raid.press(id), id), 'ok', id)
const bars = () => ev(() => window.__raid.player.bars)
const hud = (part) => until((part) => window.__raid.hudProbe.text.includes(part), part)
const move = async (x, z) => {
  await ev(([x, z]) => window.__raid.tp([x, 0, z], 0), [x, z])
  await until(([x, z]) => window.__raid.raid.present.some((p) => p.self && Math.hypot(p.x-x, p.z-z) < 0.5), [x, z])
}
const remote = (id, x, z) => ev(([id, x, z]) => window.__raid.remote({ x, z }, id), [id, x, z])
// 開発環境の時計だけ指定位置に保つ。重いフレームで予告や判定を飛び越えないようにする。
const at = async (ms) => {
  await ev((ms) => {
    const w = window.__raid
    window.networkTime = w.raid.b.actStartS + ms
    w.clock.add(window.networkTime - w.clock.now())
  }, ms)
  await until(() => Math.abs(window.__raid.raid.now - window.networkTime) < 120)
  await ev(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
}
const next = async (key, act) => {
  await ev((key) => {
    window.networkTime = null
    window.__raid.damage(key, 5000)
  }, key)
  if(key==='gate')await settleClash(page)
  await until((act) => window.__raid.raid.b.act === act, act)
}
const result = () => ev(() => window.__raid.raid.b.log[0])
const hotLane = async () => ev(() => {
  const w = window.__raid
  const inst = w.activeInstances(w.raid.b, w.raid.now, 'arena').find((o) => o.def.id === 'migration')
  return inst.seed % 3
})
try {
  await page.goto(base)
  await until(() => !!window.__raid?.me, null, 90000)
  await until(() => window.__raid.live.zone === 'lobby')
  await ev(() => {
    const w = window.__raid
    for (const id of ['remote-a', 'remote-b', 'remote-c']) {
      w.shared.set(`raid:me:${id}:v1`, {
        consent: true, entry: id !== 'remote-c', kind: null, startS: 0, untilS: 0, at: [0, 0, 0],
        fight: '', dmg: 0, dmgK: { gate: 0, core: 0, eye: 0 }, rep: {}, card: 'user', bars: 6, barsMax: 6, shell: null,
      })
    }
    function pin() {
      if (window.networkTime != null) w.clock.add(window.networkTime - w.clock.now())
      requestAnimationFrame(pin)
    }
    pin()
  })
  await press('raid-card-defense')
  await press('raid-entry')
  await until(() => window.__raid.roster.all().filter((r) => r.entry).length === 3)
  await press('raid-start')
  await until(() => window.__raid.raid.b.members.length === 3 && window.__raid.raid.myRoom === 'arena')
  await remote('remote-a', 1, 1)
  await remote('remote-b', -1, 1)
  await at(24500)
  const lane = await hotLane()
  await move(lane === 1 ? 7 : 0, 11)
  await hud('インスタンス ' + 'ABC'[lane])
  await shot('01-migration')
  assert.equal(await bars(), 8)
  await at(28800)
  assert.equal(await bars(), 6)
  console.log('PASS インスタンス移行・予告と被弾')

  await move(0, 10)
  await at(33300)
  await hud('2/3人')
  await hud('帯域シェア')
  await shot('02-bandwidth')
  await remote('remote-c', 0, 1) // 同意済み・非参加。人数に加算しない。
  await until(() => window.__raid.raid.everyone.some((p) => p.id === 'remote-c' && p.room === 'arena'))
  await at(37900)
  const failed = await result()
  assert.equal(failed.g, 'bandwidth')
  assert.equal(failed.ok, false)
  assert.deepEqual(Object.values(failed.loss), [1.5, 1.5, 1.5])
  assert.equal(await bars(), 4.5)
  await at(38300)
  assert.equal(await bars(), 4.5)
  console.log('PASS 2/3人の頭割り・非参加者の除外・一度だけ減少')

  await at(100500)
  await move([-8, 0, 8][await hotLane()], 11)
  await hud('安全')
  await at(104800)
  assert.equal(await bars(), 4.5)
  console.log('PASS インスタンス移行・狙われていない複製へ退避')
  await at(109000)
  await move(0, 2)
  await hud('3/3人')
  await at(113900)
  assert.equal((await result()).ok, true)
  assert.equal(await bars(), 4.5)
  console.log('PASS 3人の集合で帯域シェア成立')

  await next('gate', 2)
  await move(52, 9)
  await at(42700)
  await hud('キャッシュ圧縮')
  await shot('03-cache')
  let held = await bars() // 避け続けると 1 本ずつ戻るので、判定の直前との差で見る
  await at(46800)
  assert.equal(await bars(), held - 2)
  await at(122600)
  await move(52, 0)
  await hud('安全')
  held = await bars()
  await at(126800)
  assert(await bars() >= held)
  console.log('PASS 証言台の円外で被弾・円内で回避')

  await next('core', 3)
  await move(-41, 5)
  await remote('remote-b', -39, -1.15)
  await at(3700)
  await hud('1/2卓')
  await shot('04-verify')
  await move(-44, -1.15)
  await hud('2/2卓')
  await at(8400)
  const both = await result()
  assert(both.g === 'verify' && both.ok)
  assert.equal(Object.keys(both.loss).length, 2)
  await at(28600)
  held = await bars()
  await move(-39, -1.15)
  await hud('1/2卓')
  await at(33400)
  assert(!(await result()).ok)
  assert.equal(await bars(), held - 1)
  console.log('PASS 二段階認証・2卓分担で成功、同じ卓では失敗')
  await at(53600)
  await ev(() => {
    const w = window.__raid
    const key = 'raid:me:remote-b:v1'
    w.shared.set(key, { ...w.shared.get(key), kind: 'down', untilS: w.clock.now() + 20000 })
  })
  await hud('1/1卓')
  held = await bars()
  await at(58400)
  const solo = await result()
  assert(solo.ok)
  assert.equal(Object.keys(solo.loss).length, 1)
  assert(await bars() >= held)
  console.log('PASS 別の層と接続切れの仲間を除外、1人で認証成立')
  assert.deepEqual(errors, [])
  console.log('PASS ページ・コンソールエラーなし')
} catch (e) {
  console.error(errors.slice(0, 5), await ev(() => {
    const w = window.__raid
    return w && { hud: w.hudProbe.text, bars: w.player.bars, act: w.raid.b.act, t: w.raid.now - w.raid.b.actStartS, present: w.raid.present, log: w.raid.b.log }
  }))
  await shot('failure')
  throw e
} finally {
  await browser.close()
}
