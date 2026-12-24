// 部位破壊・詠唱止め・ブレイク・戦績の検査。 node scripts/parts-check.mjs （dev 5342 を起動しておく）
import assert from 'node:assert/strict'
import { launchBrowser } from './browser.mjs'
const browser = await launchBrowser()
const errors = []
const ok = (s) => console.log('PASS ' + s)
async function open(species = 0) {
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.routeWebSocket('**/*', () => {})
  await page.goto('http://127.0.0.1:5342/?hud=1')
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 90000 })
  const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
  await ev(() => window.__raid.setPresent(false)); await wait(700)
  const press = async (id) => { assert.equal(await ev((id) => window.__raid.press('raid-' + id), id), 'ok', id); await wait(300) }
  const a = {
    page, ev, wait, press,
    at: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms); await wait(260) },
    hit: async (key, n, part) => { await ev(([k, n, p]) => window.__raid.damage(k, n, p), [key, n, part]); await wait(520) },
    max: (id) => ev((id) => window.__raid.partMax(id), id),
    b: () => ev(() => window.__raid.raid.b),
    until: (f, x) => page.waitForFunction(f, x, { timeout: 8000 }),
    list: (room) => ev((room) => { const a = window.__raid; return a.activeInstances(a.raid.b, a.raid.now, room).map((i) => i.def.id) }, room),
    tp: async (x, z) => { await ev((p) => window.__raid.tp(p, 0), [x, 0, z]); await wait(400) },
    bars: () => ev(() => window.__raid.player.bars),
  }
  await press('entry'); await press('start'); await a.until(() => window.__raid.raid.myRoom === 'arena')
  return a
}

async function beast() {
  const a = await open()
  await a.at(100); await a.tp(0, 6)
  await a.hit('gate', (await a.max('armL')) * 0.5, 'armL')
  assert.equal((await a.b()).broken?.armL, undefined)
  await a.hit('gate', (await a.max('armL')) * 0.55, 'armL')
  let b = await a.b()
  assert(b.broken?.armL && b.brk?.arena?.by === 'armL')
  assert(Math.abs(b.brk.arena.until - b.brk.arena.at - 3600) < 1)
  assert.equal(b.stops ?? 0, 0)
  ok('腕は削りきると壊れ、3.6 秒ひるむ。大技を止めた数には入らない')
  await a.at(12300)
  await a.until(() => Object.keys(window.__raid.raid.b.casts ?? {}).length > 0)
  b = await a.b()
  const { need } = Object.values(b.casts).at(-1)
  await a.hit('gate', need * 0.6)
  assert((await a.list('arena')).includes('roar'))
  await a.hit('gate', need * 0.45)
  await a.until(() => window.__raid.raid.b.stops === 1)
  b = await a.b()
  assert.equal(b.brk.arena.by, 'roar')
  assert(Math.abs(b.brk.arena.until - b.brk.arena.at - 7000) < 1)
  assert(!(await a.list('arena')).includes('roar'))
  ok('大咆哮は必要量を入れると止まり、7 秒倒れる')
  const bars = await a.bars()
  await a.at(24000 - 100)
  assert.equal(await a.bars(), bars)
  ok('止めた大咆哮では回線が減らない')
  // 次の周：角を壊してから、止めずに受ける
  await a.at(38000 + 12300)
  await a.until(() => Object.keys(window.__raid.raid.b.casts ?? {}).length > 1)
  await a.at(38000 + 12000 + 9900)
  await a.wait(900)
  assert.equal(await a.bars(), bars - 3)
  ok('止められないと広場の全員が回線 −3')
  await a.hit('gate', 900); await a.until(() => window.__raid.clashProbe.shown); await a.page.close()
}

async function judge() {
  const a = await open()
  await a.at(100); await a.hit('gate', 900)
  await a.until(() => window.__raid.clashProbe.shown)
  await a.at(await a.ev(() => window.__raid.raid.now - window.__raid.raid.b.actStartS + 9000)) // 押し合いの時間切れ
  await a.until(() => window.__raid.raid.b.act === 2)
  await a.at(200); await a.tp(52, 5)
  await a.until(() => window.__raid.raid.myRoom === 'inner')
  const saw = async (t, id) => { await a.at(t); return (await a.list('inner')).includes(id) }
  assert(await saw(33300, 'tether') || (await a.ev(() => window.__raid.raid.n)) === 1)
  await a.hit('core', (await a.max('scale')) * 1.02, 'scale')
  assert((await a.b()).broken?.scale)
  await a.wait(200); assert(!(await saw(40000 + 33300, 'tether')))
  ok('天秤を壊すとセッション結合が来ない')
  // 60 秒の回収で広場へ戻されるので、入り直す
  await a.at(80200); await a.wait(400); await a.tp(52, 5); await a.until(() => window.__raid.raid.myRoom === 'inner'); await a.at(80000 + 9300)
  await a.until(() => Object.keys(window.__raid.raid.b.casts ?? {}).length > 0)
  const before = Object.values((await a.b()).casts).at(-1).need
  await a.hit('core', before * 1.02)
  await a.until(() => window.__raid.raid.b.stops === 1)
  assert.equal((await a.b()).brk.inner.by, 'verdict')
  await a.wait(200)
  await a.hit('core', (await a.max('mask')) * 1.02, 'mask')
  await a.until(() => window.__raid.raid.b.broken?.mask)
  // 倒れている間に部位を壊しても、倒れている時間は短くならない
  const w = (await a.b()).brk.inner
  assert(w.until - w.at >= 3600 && w.until - (await a.ev(() => window.__raid.raid.now)) > 3000)
  ok('判決を止めると審判官が倒れ、倒れている間に仮面も壊せる')
  await a.page.close()
}
try { await Promise.all([beast(), judge()]); assert.deepEqual(errors, []); ok('ページのエラーなし') } catch (e) { console.error(e, errors.slice(0, 3)); process.exitCode = 1 } finally { await browser.close() }
