// 遊ぶ人の目の高さで全場面を撮る。 node scripts/eye.mjs 出力名 [区間 ...]
// 区間：lobby act1 clash turn meta inner act4 end。1 つのブラウザーで 3 つずつ並べて撮る（全部で約 1 分）
import { launchBrowser } from './browser.mjs'
import { pointerAttack } from './raid-input.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const [name = 'now', ...only] = process.argv.slice(2)
const out = join(import.meta.dirname, '../output/eye', name)
mkdirSync(out, { recursive: true })
const browser = await launchBrowser()
const problems = [], stats = {}

async function open(cam) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 } })
  page.on('pageerror', (e) => problems.push(String(e).slice(0, 300)))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) problems.push(m.text().slice(0, 300)) })
  await page.routeWebSocket('**/*', () => {})
  const ev = (f, x) => page.evaluate(f, x)
  const wait = (ms) => page.waitForTimeout(ms)
  await page.goto(`http://127.0.0.1:5342/?hud=1&cam=${cam}`)
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 90000 })
  await page.addStyleTag({ content: '#root > div > div:not(:first-child){display:none!important}' })
  await ev(() => window.__raid.setPresent(false))
  await wait(900)
  const a = {
    page, ev, wait,
    look: async (x, y, z, tx, ty, tz) => { await ev((p) => window.__raid.cam.splice(0, 6, ...p), [x, y, z, tx, ty, tz]); await wait(260) },
    tp: async (x, z, y = 0) => { await ev((p) => window.__raid.tp(p, 0), [x, y, z]); await wait(420) },
    press: async (id) => { const r = await ev((id) => window.__raid.press('raid-' + id), id); if (r !== 'ok') problems.push(`press ${id} ${r}`); await wait(300) },
    /** 幕の頭から ms の時刻へ */
    at: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms); await wait(120) },
    damage: (k, n, part) => ev(([k, n, part]) => window.__raid.damage(k, n, part), [k, n, part]),
    attack: async () => { await pointerAttack(page, 720, 500); await wait(120) },
    act: (n) => page.waitForFunction((n) => window.__raid.raid.b.act === n, n, { timeout: 15000 }),
    shot: async (n) => { await page.screenshot({ path: join(out, n + '.png') }) },
    seq: async (n, count = 8, gap = 60) => { for (let i = 0; i < count; i++) { await page.screenshot({ path: join(out, `${n}-${String(i).padStart(2, '0')}.png`) }); await wait(gap) } },
    start: async () => { await a.press('entry'); await a.press('start'); await wait(700) },
    push: async () => { await page.waitForFunction(() => window.__raid.clashProbe.shown, null, { timeout: 9000 }) },
    win: async () => { for (let i = 0; i < 14; i++) { await a.attack(); if (await ev(() => window.__raid.raid.b.clash?.result)) break } },
    /** 幕 n まで進める */
    skip: async (n) => {
      await a.start(); await a.at(200); await a.damage('gate', 500); await a.push(); await a.win(); await a.act(2); await a.at(4300)
      if (n >= 3) { await a.damage('core', 500); await a.act(3); await a.at(100) }
      if (n >= 4) { await a.damage('eye', 50); await a.act(4); await a.at(100) }
    },
  }
  return a
}
async function species(a, n, id) {
  for (let i = 0; i < n; i++) { await a.press('species'); await a.wait(400) }
  await a.wait(900); await a.look(0, 1.6, 21, 0, 3.4, -10); await a.shot(`95-${id}-lobby`)
  await a.start(); await a.at(300); await a.tp(0, -1); await a.look(0, 1.6, .6, 0, 3.6, -10); await a.wait(300); await a.shot(`96-${id}`)
  await a.at(5200); await a.wait(200); await a.shot(`96-${id}-move`)
  await a.at(13800); await a.attack(); await a.wait(400); await a.shot(`97-${id}-cast`)
  await a.damage('gate', await a.ev(() => window.__raid.partMax('armL')) * 1.01, 'armL'); await a.seq(`98-${id}-break`, 6, 120)
  await a.wait(900); await a.damage('gate', await a.ev(() => window.__raid.partMax('horn')) * 1.01, 'horn'); await a.wait(500); await a.shot(`99-${id}-down`)
}
const parts = {
  async lobby(a) {
    await a.wait(1200)
    await a.shot('01-spawn')
    await a.look(0, 1.6, 20, -8, 1.3, 19.6); await a.shot('02-lobby-left')
    await a.look(0, 1.6, 19, 8, 1.6, 18.4); await a.shot('03-lobby-right')
    await a.look(0, 1.6, 15.2, 0, 1.6, 24); await a.shot('04-lobby-back')
    await a.look(-2.6, 1.6, 19.4, -3.6, 1.35, 15.5); await a.shot('05-lobby-host')
    await a.look(2.9, 1.5, 19.2, 3.1, 1.1, 17.6); await a.shot('06-lobby-desk')
    await a.look(0, 0.9, 22, 0, 1.7, 14); await a.shot('07-spawn-small')
    await a.look(0, 6, 15, 0, 3, -8); await a.shot('08-balcony')
  },
  async act1(a) {
    await a.start()
    await a.look(0, 1.6, 9, 0, 3.4, -10); await a.shot('10-intro')
    await a.at(300); await a.tp(0, 5); await a.look(0, 1.6, 5, 0, 3.4, -10); await a.shot('11-beast')
    await a.at(3200)
    const c = await a.ev(() => window.__raid.gimmickProbe.circles.find((c) => c.key.includes(':arena:')))
    if (!c) problems.push('円が無い')
    else { const z = Math.min(12, c.z + 8.5); await a.tp(c.x, z); await a.look(c.x, 1.6, z, c.x, 1.2, c.z) }
    await a.shot('12-telegraph'); await a.at(4560); await a.shot('12-telegraph2')
    await a.at(4860); await a.seq('13-impact', 12, 10)
    await a.at(8800)
    await a.tp(0, -3); await a.look(0, 1.6, -3, 0, 3.6, -10); await a.at(12600)
    await a.ev(() => { window.__raid.player.lockUntil = 0; window.__raid.player.bars = window.__raid.player.max })
    await a.attack(); await a.seq('14-attack', 8, 40)
    await a.tp(0, 5); await a.look(0, 1.6, 5, 7, 1.4, -2); await a.shot('15-ally')
    await a.look(0, 1.6, 9, 0, 1, -8); await a.at(16200); await a.shot('16-second')
    await a.at(23500); await a.shot('17-third')
    await a.look(0, 1.6, 5, -14, 2.2, -4); await a.shot('18-plaza-left')
    await a.look(0, 1.6, 0, 0, 2.2, 14); await a.shot('19-plaza-back')
  },
  /** 幕1 の大技：詠唱 → 腕を壊す → 止めて倒す */
  async cast(a) {
    await a.start(); await a.at(300); await a.tp(0, 1); await a.look(0, 1.6, 2.4, 0, 3.6, -10)
    await a.at(12900); await a.attack(); await a.shot('60-cast')
    await a.at(16500); await a.attack(); await a.wait(500); await a.shot('61-cast-hit')
    await a.damage('gate', await a.ev(() => window.__raid.partMax('armL')), 'armL'); await a.seq('62-part', 7, 90)
    await a.damage('gate', 40); await a.seq('63-stop', 7, 120)
    await a.at(24500); await a.shot('64-after')
    await a.damage('gate', await a.ev(() => window.__raid.partMax('horn')), 'horn'); await a.wait(250); await a.shot('65-horn')
  },
  async judge(a) {
    await a.skip(2); await a.tp(-41, 3); await a.press('port'); await a.wait(300); await a.tp(-5, 6); await a.wait(700)
    const keep = () => a.ev(() => { const p = window.__raid.player; p.bars = p.max; p.lockUntil = 0; p.diveUntilS = window.__raid.raid.now + 50000 })
    await a.tp(52, 5); await a.look(52, 1.6, 6.5, 52, 3.4, -4); await keep(); await a.at(500); await a.shot('66-judge')
    await a.at(4300); await a.shot('66-judge-lift'); await a.at(5010); await a.shot('66-judge-slam')
    await keep(); await a.tp(52, 3); await a.look(52, 1.6, 4, 52, 3.4, -4); await a.at(14000); await a.attack(); await a.wait(400); await a.shot('67-verdict')
    await a.damage('core', await a.ev(() => window.__raid.partMax('gavel')), 'gavel'); await a.seq('68-gavel', 5, 100)
    await a.damage('core', 40); await a.seq('69-stop', 5, 150)
    await keep(); await a.at(21500); await a.shot('69-ban')
  },
  /** 氷・雷の巨獣：構え・詠唱・部位を壊して倒す。start の前に相手を替える */
  async frost(a) { await species(a, 1, 'frost') },
  async storm(a) { await species(a, 2, 'storm') },
  /** 4 人：仲間の一覧と、終わったあとの戦績 */
  async party(a) {
    await a.ev(() => window.__raid.setPresent(true)); await a.wait(400)
    await a.start(); await a.at(300)
    const ids = await a.ev(() => { const a = window.__raid, b = a.raid.b, ids = ['dev-local-user', 'remote-a', 'remote-b', 'remote-c'], cards = { 'dev-local-user': 'exec', 'remote-a': 'defense', 'remote-b': 'repair', 'remote-c': 'remote' }
      a.shared.set('raid:battle:v1', { ...b, members: ids, cards, stops: 2, broken: { armL: a.raid.now - 9000, horn: a.raid.now - 5000, gavel: a.raid.now - 4000, mask: a.raid.now - 3000 } })
      const k = { 'remote-a': [14, 0, 0], 'remote-b': [9, 0, 0], 'remote-c': [21, 0, 0] }, base = { consent: true, kind: null, startS: 0, untilS: 0, at: [0, 0, 0], rep: {}, shell: null }
      for (const [id, [g, c, e]] of Object.entries(k)) a.shared.set(`raid:me:${id}:v1`, { ...base, fight: b.fight, dmg: g + c + e, dmgK: { gate: g, core: c, eye: e }, card: cards[id], bars: id === 'remote-b' ? 2 : 5, barsMax: 6 })
      ;['remote-a','remote-b','remote-c'].forEach((id, i) => a.remote({ x: -3.4 + i * 3.4, z: 0.5 }, id)); return ids })
    await a.damage('gate', 6)
    await a.tp(0, 5); await a.look(0, 1.6, 6, 0, 4, -10); await a.at(13500); await a.shot('90-party')
    await a.ev(() => { const { shared, raid } = window.__raid; shared.set('raid:battle:v1', { ...raid.b, act: 5, done: { gate: true, core: true, eye: true }, status: 'won', endS: raid.now - 8300 }) })
    await a.wait(700); await a.look(0, 1.7, 3, 0, 8.4, -10); await a.wait(400); await a.shot('91-results')
  },
  async clash(a) {
    await a.start(); await a.at(300); await a.tp(0, 5); await a.look(0, 1.6, 5, 0, 3.4, -10)
    await a.damage('gate', 500); await a.push(); await a.wait(500); await a.shot('20-clash')
    for (let i = 0; i < 4; i++) await a.attack()
    await a.seq('21-clash', 6, 30); await a.win(); await a.seq('22-clash-end', 10, 60)
  },
  async turn(a) {
    await a.start(); await a.at(300); await a.tp(0, 4); await a.look(0, 1.6, 4, 0, 3.6, -10)
    await a.damage('gate', 500); await a.push(); await a.win(); await a.act(2)
    for (const [i, ms] of [250, 550, 900, 1250, 1500, 1750, 2100, 2500, 3000, 3450, 3700, 3900, 4100, 4400, 5000, 6500].entries()) {
      await a.at(ms - 3000); await a.shot(`30-turn-${String(i).padStart(2, '0')}`)
    }
  },
  async meta(a) {
    await a.skip(2)
    await a.tp(-41, 5); await a.look(-41, 1.6, 5, -41, 1.8, -4); await a.at(5000); await a.shot('40-meta')
    await a.look(-42.5, 1.6, -0.6, -44, 1.3, -3); await a.shot('41-console')
    await a.look(-41, 1.6, 3.4, -41.5, 1.1, 1.5); await a.shot('42-port')
    await a.damage('core', 500); await a.act(3); await a.at(3600); await a.look(-41.5, 1.6, 2.6, -41.5, 1.2, -4); await a.shot('43-verify')
  },
  async inner(a) {
    await a.skip(2); await a.tp(-41, 3); await a.press('port'); await a.wait(300)
    await a.tp(-5, 7.6); await a.look(-5, 1.6, 9.5, -5, 0.4, 5); await a.shot('50-dive'); await a.tp(-5, 6); await a.wait(700)
    await a.tp(52, 7); await a.look(52, 1.6, 7, 52, 2.6, -4); await a.shot('51-inner')
    await a.tp(52, 1.5); await a.look(52, 1.6, 1.5, 52, 2.6, -4); await a.attack(); await a.wait(300); await a.shot('52-core')
    await a.at(21600); await a.shot('53-target')
    await a.tp(52, 6); await a.look(52, 1.6, 6, 52, 1.4, -4); await a.ev(() => { window.__raid.player.bars = window.__raid.player.max; window.__raid.player.diveUntilS = window.__raid.raid.now + 50000 })
    await a.at(28400); await a.shot('54-sweep'); await a.at(42000); await a.shot('55-inner-circle')
  },
  async act4(a) {
    await a.skip(4); await a.tp(0, 5); await a.look(0, 1.6, 5, 0, 3.4, -10); await a.at(1600); await a.shot('70-act4')
    await a.at(18000); await a.attack(); await a.wait(300); await a.shot('70-shutdown')
    await a.at(25400)
    const c = await a.ev(() => window.__raid.gimmickProbe.circles.find((c) => c.key.includes(':arena:')))
    if (c) { const z = Math.min(12, c.z + 9); await a.tp(c.x, z); await a.look(c.x, 1.6, z, c.x, 1.4, c.z) }
    await a.at(27000); await a.shot('71-kick'); await a.at(27960); await a.seq('72-kick', 10, 10)
    await a.look(0, 1.6, 6, 0, 3.4, -10); await a.damage('gate', 900); await a.wait(120); await a.seq('73-restore', 6, 90)
  },
  async end(a) {
    await a.skip(4); await a.tp(0, 5); await a.look(0, 1.6, 6, 0, 4.6, -10)
    await a.damage('gate', 900); await a.damage('core', 900); await a.damage('eye', 99); await a.act(5); await a.at(3000); await a.shot('80-wait'); await a.at(5400); await a.shot('80-jump')
    await a.ev(() => { const a = window.__raid; const i = a.activeInstances(a.raid.b, a.raid.now, 'all')[0]; if (i) a.report('jump', i.key) })
    await a.at(7800); await a.page.waitForFunction(() => window.__raid.raid.b.status === 'won', null, { timeout: 9000 })
    await a.seq('81-won', 14, 420)
  },
}
const cams = { lobby: '0,1.6,22,0,1.7,14' }
const todo = Object.keys(parts).filter((k) => !only.length || only.includes(k))
const line = async () => {
  for (let k; (k = todo.shift()); ) {
    const t0 = Date.now()
    let a
    try {
      a = await open(cams[k] ?? '0,1.6,5,0,3.4,-10')
      await parts[k](a)
    } catch (e) { problems.push(`${k}: ${String(e).slice(0, 300)}`); await a?.shot('fault-' + k).catch(() => {}) }
    stats[k] = { s: Math.round((Date.now() - t0) / 1000), draws: await a?.ev(() => { const i = window.__raid.scene; let n = 0; i.traverseVisible((o) => { if (o.isMesh || o.isPoints || o.isLine) n++ }); return n }).catch(() => 0) }
    await a?.page.close()
  }
}
await Promise.all([line(), line(), line()])
writeFileSync(join(out, 'stats.json'), JSON.stringify({ stats, problems }, null, 1))
console.log(JSON.stringify(stats), [...new Set(problems)].slice(0, 8))
await browser.close()
