// 試合を進めて、カットインが出る場面を全部通す（出たか・題・音・声）。撮った絵は output/cut/<名前>/
//   node scripts/moments.mjs 名前 [plaza,frost,storm,inner,host,sky] [WxH]
import { launchBrowser } from './browser.mjs'
import { pointerAttack } from './raid-input.mjs'
import { mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const [name = 'm', pick = 'plaza,frost,storm,inner,host,sky', size = '1280x720'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number), phone = W < 900
const out = join(import.meta.dirname, '../output/cut', name)
mkdirSync(out, { recursive: true })
const browser = await launchBrowser(), errors = [], shots = [], t00 = Date.now()
let bad = 0
const check = (t, ok, note = '') => { if (!ok) bad++; console.log(`${ok ? 'ok ' : 'NG '} ${t}${note !== '' ? '  ' + note : ''}`) }
async function open(cam) {
  const ctx = await browser.newContext(phone ? { viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: W, height: H } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.routeWebSocket('**/*', () => {})
  await page.goto(`http://127.0.0.1:5342/?hud=1${cam ? '&cam=' + cam : ''}`)
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 90000 })
  await page.addStyleTag({ content: '#root > div > div:not(:first-child){display:none!important}' })
  const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
  await ev(() => { window.__raid.setPresent(false); window.__raid.fly.speed = 40 })
  if (phone) await page.touchscreen.tap(W / 2, H * 0.3); else await page.mouse.click(W / 2, 20)
  await wait(900)
  const a = {
    page, ev, wait,
    look: (...p) => ev((p) => window.__raid.cam?.splice(0, 6, ...p), p),
    tp: async (x, z, y = 0) => { await ev((p) => window.__raid.tp(p, 0), [x, y, z]); await wait(350) },
    press: async (id) => { const r = await ev((id) => window.__raid.press('raid-' + id), id); if (r !== 'ok') errors.push(`press ${id} ${r}`); await wait(260) },
    at: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms); await wait(110) },
    T: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.air.phaseAt + ms - a.clock.now()) }, ms); await wait(140) },
    keep: () => ev(() => { const r = window.__raid, p = r.player; p.max = 90; p.bars = 90; p.lockUntil = 0; if (r.raid.myRoom === 'inner') p.diveUntilS = r.raid.now + 50000 }),
    damage: (k, n, part) => ev(([k, n, part]) => window.__raid.damage(k, n, part), [k, n, part]),
    part: async (k, id, m = 1.01) => a.damage(k, (await ev((id) => window.__raid.partMax(id), id)) * m, id),
    /** その部屋の n 回目の大技が始まる時刻へ */
    cast: async (room, nth = 0) => { const t = await ev(([room, nth]) => { const r = window.__raid, b = r.raid.b, seen = []; for (let t = Math.max(0, r.raid.now - b.actStartS); t < 120000; t += 100) for (const i of r.activeInstances(b, b.actStartS + t, room)) if (i.def.shape.type === 'cast' && i.t < 400 && !seen.includes(i.key)) { seen.push(i.key); if (seen.length > nth) return t - i.t } return -1 }, [room, nth]); await a.at(t + 60); return t },
    act: (n) => page.waitForFunction((n) => window.__raid.raid.b.act === n, n, { timeout: 15000 }),
    start: async () => { await a.press('entry'); await a.press('start'); await wait(500) },
    push: () => page.waitForFunction(() => window.__raid.clashProbe.shown, null, { timeout: 9000 }),
    win: async () => { for (let i = 0; i < 16; i++) { await pointerAttack(page, W / 2, H * 0.6); await wait(90); if (await ev(() => window.__raid.raid.b.clash?.result)) break } },
    dmg: (n, r = [0, 0, 0]) => ev(([n, r]) => { const a = window.__raid, q = a.airMine; if (q.fight !== a.raid.b.fight) Object.assign(q, { fight: a.raid.b.fight, n: 0, r: [0, 0, 0] }); q.n += n; r.forEach((v, i) => { q.r[i] += v }) }, [n, r]),
    /** 題に word を含む帯が出るのを待ち、その時刻で止めて撮る */
    cut: async (label, word, ages = [0.5], ms = 6000) => {
      const ok = await page.waitForFunction((w) => window.__raid.cutProbe.on.includes(w), word, { timeout: ms, polling: 8 }).then(() => true, () => false)
      if (ok) for (const t of ages) { await ev((t) => { window.__raid.cutProbe.freeze = t }, t); await wait(90); const f = join(out, `${label}-${t.toFixed(2)}.png`); await page.screenshot({ path: f }); shots.push(f) }
      await ev(() => { window.__raid.cutProbe.freeze = null })
      await page.waitForFunction(() => !window.__raid.cutProbe.on, null, { timeout: 4000 }).catch(() => {})
      check(`${label}：${word}`, ok, ok ? '' : JSON.stringify(await ev(() => window.__raid.cutProbe.log.slice(-4))))
      return ok
    },
    sound: async (label, want) => { const q = await ev(() => window.__raid.soundProbe); const miss = want.filter((k) => !q.asked[k]); check(`${label} 音`, !miss.length && q.state === 'running', `${q.state} 読込${q.loaded} ${miss.length ? '無い:' + miss : ''}`) },
    /** その幕まで飛ばす */
    skip: async (n) => {
      await a.start(); await a.at(200); await a.damage('gate', 500); await a.push(); await a.win(); await a.act(2); await a.at(4300)
      if (n >= 3) { await a.damage('core', 500); await a.act(3); await a.at(100) }
      if (n >= 4) { await a.damage('eye', 50); await a.act(4) }
    },
  }
  return a
}
const beast = (n, id, title) => async () => {
  const a = await open('0,1.6,5,0,3.4,-10')
  for (let i = 0; i < n; i++) { await a.press('species'); await a.wait(250) }
  await a.start(); await a.tp(0, 5); await a.at(-3400)
  await a.cut(id + '-boss', title, [0.5, 1.5])
  await a.cast('arena'); await a.cut(id + '-cast', '咆', [0.5]).catch(() => {}); await a.wait(1300)
  await a.part('gate', 'armL'); await a.cut(id + '-part', '破壊', [0.5])
  await a.page.close()
}
const T = {
  async plaza() {
    const a = await open('0,1.6,5,0,3.4,-10')
    await a.start(); await a.tp(0, 5); await a.wait(400); await a.at(-3400)
    await a.cut('plaza-1-boss', '溶岩の巨獣', [0.5, 1.5])
    await a.cast('arena'); await a.cut('plaza-2-cast', '大咆哮', [0.5, 0.95]); await a.wait(900)
    await a.damage('gate', 40); await a.cut('plaza-3-stop', '大技を止めた')
    await a.wait(1200); await a.keep(); await a.part('gate', 'horn'); await a.cut('plaza-4-part', 'を破壊')
    await a.wait(1200); await a.damage('gate', 500); await a.cut('plaza-5-versus', '光の押し合い', [0.6]); await a.wait(700)
    await a.win(); await a.cut('plaza-6-push', '押し返した')
    await a.act(2); await a.cut('plaza-7-reveal', '残る脅威', [0.3, 0.52, 1.3], 9000)
    await a.sound('plaza', ['landMagma', 'roarMagma', 'cutBoss', 'cutFoe', 'cutAlly', 'cutWin', 'crack', 'stop', 'charge', 'push', 'glitch', 'corrupt', 'v-caged', 'v-threat'])
    await a.page.close()
  },
  frost: beast(1, 'frost', '氷晶の飛竜'), storm: beast(2, 'storm', '雷雲の神獣'),
  async inner() {
    const a = await open('52,1.6,4,52,3.4,-4')
    await a.skip(2); await a.tp(-41, 3); await a.press('port'); await a.wait(300); await a.tp(-5, 6); await a.wait(700)
    await a.keep(); await a.tp(52, 3); await a.cast('inner'); await a.cut('inner-1-verdict', '判決', [0.5]); await a.wait(1300)
    await a.keep(); await a.part('core', 'gavel'); await a.cut('inner-2-part', 'を破壊'); await a.wait(1200)
    await a.sound('inner', ['v-verdict', 'charge', 'crack'])
    await a.page.close()
  },
  async host() {
    const a = await open('0,1.6,6,0,4.2,-10')
    await a.skip(4); await a.tp(0, 5); await a.at(700); await a.cut('host-1-erase', '広場のデータ'); await a.wait(900)
    await a.keep(); await a.cast('arena'); await a.cut('host-2-shutdown', 'サービス終了', [0.5], 5000); await a.wait(900); await a.keep()
    for (const [k, w, n] of [['gate', '受付系', 900], ['core', '判断系', 900], ['eye', '再起動に同意', 99]]) { await a.keep(); await a.damage(k, n); await a.cut('host-3-' + k, w); await a.wait(200) }
    await a.act(5).catch(() => {}); await a.at(5400); await a.ev(() => { const a = window.__raid; const i = a.activeInstances(a.raid.b, a.raid.now, 'all')[0]; if (i) a.report('jump', i.key) }); await a.at(7800)
    await a.page.waitForFunction(() => window.__raid.raid.b.status === 'won', null, { timeout: 9000 }).catch(() => {})
    await a.cut('host-4-clear', '再接続完了', [0.5, 1.4], 9000)
    await a.sound('host', ['v-erase', 'v-shutdown', 'v-back', 'cutWin'])
    await a.page.close()
  },
  async sky() {
    const a = await open()
    for (let i = 0; i < 3; i++) await a.press('species')
    await a.start(); await a.ev(() => { const r = window.__raid, m = r.me().position; r.fly.on = true; r.fly.to = [m.x, 2, m.z] })
    await a.page.waitForFunction(() => window.__raid.live.zone === 'sky', null, { timeout: 9000 }); await a.keep(); await a.ev(() => { window.__raid.fly.to = [0, 92, 0] })
    await a.page.waitForFunction(() => window.__raid.raid.b.air.phase === 1, null, { timeout: 9000 })
    await a.cut('sky-1-whale', 'クラウドくじら', [0.5], 9000); await a.wait(600); await a.keep()
    await a.T(3000); await a.dmg(1, [200, 0, 0]); await a.cut('sky-2-rack', 'を破壊', [0.5], 5000); await a.keep()
    await a.wait(1200); await a.dmg(9999); await a.cut('sky-3-dusk', '夕方', [0.5], 9000); await a.keep()
    await a.T(1000); await a.wait(400); await a.dmg(9999); await a.cut('sky-4-night', '深夜', [0.5], 9000); await a.keep()
    await a.T(1000); await a.wait(400); await a.dmg(9999); await a.cut('sky-5-win', 'くじらを止めた', [0.5], 9000)
    await a.page.close()
  },
}
const jobs = pick.split(',').filter((k) => T[k])
const run = async () => { for (let k; (k = jobs.shift()); ) { try { await T[k]() } catch (e) { bad++; console.log('NG ', k, String(e).slice(0, 260)) } } }
await Promise.all([run(), run(), run()])
await browser.close()
shots.sort()
if (shots.length) execFileSync('python', [join(import.meta.dirname, 'sheet.py'), join(out, '../' + name + '.jpg'), phone && W < H ? '8' : '4', phone && W < H ? '240' : '480', ...shots])
console.log(`${bad ? bad + ' 件 NG' : '全部 ok'}  ${((Date.now() - t00) / 1000).toFixed(0)}s`, [...new Set(errors)].slice(0, 5))
