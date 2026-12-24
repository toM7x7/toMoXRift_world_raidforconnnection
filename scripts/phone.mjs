// スマホ・タブレットの見え方：画面の大きさごとに場面を撮り、自分用の表示の字の大きさと重なりを測る。
//   node scripts/phone.mjs [390x844,844x390] [組 ...] [--port=5491]     組：solo crew more sky（省くと全部）  → output/phone/<大きさ>-<場面>.jpg
// 指の操作と、文字の読み取りは lab/xrift-device-lab の物を使う（本体のスティックとボタンも、そのまま重なる）
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { launchBrowser } from './browser.mjs'
import { PROFILE, wear } from '../../../lab/xrift-device-lab/scripts/devices.mjs'
import { serve } from '../../../lab/xrift-device-lab/scripts/serve.mjs'

const args = process.argv.slice(2), port = +(args.find((a) => a.startsWith('--port='))?.slice(7) ?? 5491), [sizes = '390x844,844x390', ...pick] = args.filter((a) => !a.startsWith('--')), out = join(import.meta.dirname, '../output/phone'); mkdirSync(out, { recursive: true })
const LEAST = 12, rows = [], faults = []
// カットインの帯は 1〜3 秒で消える。仲間の一覧の上は通ってよい（仲間の頭の上の体力は見えている）。
// 板は帯より大きく、まわりは透けている。だからボスの体力とスティックは数えない。自分の体力・案内・押し合いの目盛りに重なったら指摘する
const BAND = 'raid-cutin', BAND_MAY = ['raid-bars', 'raid-sky-bar']

/** 場面を進める道具。d はラボのスマホ */
function tools(d, size) {
  const [W, H] = size.split('x').map(Number), R = (f, a) => d.ev(f, a), wait = (ms) => d.wait(ms)
  const a = {
    d, R, wait, size,
    press: async (id) => { const r = await R((id) => window.__raid.press('raid-' + id), id); if (r !== 'ok') faults.push(`${size} press ${id}: ${r}`); await wait(280) },
    at: async (ms) => { await R((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms); await wait(120) },
    /** 負けにする。まとめ役の書き込みと重なると戻されるので、入るまでくり返す */
    lose: async (reason) => { for (let i = 0; i < 8; i++) { await R((reason) => { const a = window.__raid; a.shared.set('raid:battle:v1', { ...a.raid.b, status: 'lost', reason, endS: a.raid.now }) }, reason); await wait(200); if (await R(() => window.__raid.raid.b.status === 'lost')) return } faults.push(`${size} 負けにできない`) },
    /** 幕 n の ms 秒目から。まとめ役の書き込みと重なると戻されるので、入るまでくり返す */
    act: async (n, ms, more = {}) => { for (let i = 0; i < 8; i++) { await R(([n, ms, more]) => { const a = window.__raid; a.shared.set('raid:battle:v1', { ...a.raid.b, status: 'running', act: n, done: { gate: false, core: false, eye: false }, actStartS: a.raid.now - ms, ...more }) }, [n, ms, more]); await wait(160); if (await R((n) => window.__raid.raid.b.act === n, n)) return } faults.push(`${size} 幕 ${n} に入れない`) },
    tp: async (x, z, yaw = 0) => { await R(([x, z, y]) => window.__raid.tp([x, 0, z], y), [x, z, yaw]); await wait(420) },
    heal: () => R(() => { const a = window.__raid, p = a.player; if (a.lab.get().active) a.lab.setLeft(0); p.bars = p.max; p.lockUntil = 0; p.diveUntilS = a.raid.now + 48000 }),
    tap: async () => { await d.down(2, W * 0.55, H * 0.48); await d.beat(50); await d.up(2) },
    part: (key, id) => R(([k, id]) => window.__raid.damage(k, window.__raid.partMax(id) * 1.01, id), [key, id]),
    until: async (f, ms, x) => { const ok = await d.until(f, ms, x); if (!ok) faults.push(`${size} 待っても来ない: ${String(f).slice(0, 90)}`); return ok },
    /** 見上げる・見回す（指の代わり） */
    face: (p) => R((p) => { window.__raid.fly.face = p }, p),
    shot: async (name, [W, H] = size.split('x').map(Number)) => {
      const s = await R(() => window.__lab.scan()), held = s.texts.filter((t) => t.held && !t.veil)
      await d.page.screenshot({ path: join(out, `${size}-${name}.jpg`), type: 'jpeg', quality: 88 })
      const cut = (r) => [r.x, r.y, r.x + r.w, r.y + r.h], hit = (a, b) => { const [p, q, r, s] = cut(a), [t, u, v, w] = cut(b); return Math.min(r, v) - Math.max(p, t) > 1 && Math.min(s, w) - Math.max(q, u) > 1 }
      const small = held.filter((t) => t.px < LEAST).map((t) => `${t.name}「${t.text}」${t.px}px`)
      const covered = held.filter((t) => t.name !== BAND).flatMap((t) => s.controls.filter((c) => hit(c.rect, t.rect)).map((c) => `${t.name}「${t.text}」に${c.name}`))
      const under = held.filter((t) => t.under && !(t.under === BAND && BAND_MAY.includes(t.name))).map((t) => `${t.name}「${t.text}」の上に${t.under}`)
      const off = held.filter((t) => t.rect.x < -1 || t.rect.y < -1 || t.rect.x + t.rect.w > W + 1 || t.rect.y + t.rect.h > H + 1).map((t) => `${t.name}「${t.text}」が画面の外`)
      rows.push({ size, name, least: Math.min(...held.map((t) => t.px)), n: held.length, small, covered, under, off })
    },
  }
  return a
}
const begin = async (a) => { await a.press('entry'); await a.press('start'); await a.wait(700) }
const SETS = {
  async solo(a) {
    await a.R(() => window.__raid.setPresent(false)); await a.wait(500); await a.shot('00-lobby')
    await begin(a); await a.at(-3200); await a.wait(200); await a.shot('01-intro')
    await a.act(1, 29300); await a.tp(0, -2.6); await a.heal(); await a.wait(200); await a.shot('02-attack')
    await a.tap(); await a.wait(650); await a.shot('03-hit')
    await a.act(1, 29300); await a.R(() => window.__raid.hurt(1)); await a.wait(300); await a.shot('04-hurt')
    await a.act(1, 13200); await a.heal(); await a.tap(); await a.wait(500); await a.shot('05-cast')
    await a.part('gate', 'armL'); await a.wait(420); await a.shot('06-break'); await a.wait(1900); await a.shot('07-break2')
    await a.act(1, 33000); await a.heal(); await a.wait(400); await a.shot('08-note')
    await a.act(1, 29300); await a.R(() => window.__raid.hurt(99)); await a.wait(800); await a.shot('09-down'); await a.wait(1700); await a.shot('10-down2'); await a.heal(); await a.wait(300)
    await a.act(1, 3000); await a.tp(0, 3); await a.heal(); await a.R(() => window.__raid.damage('gate', 900)); await a.until(() => window.__raid.clashProbe.shown, 9000); await a.wait(700); await a.shot('11-clash')
    for (let i = 0; i < 14 && !await a.R(() => window.__raid.raid.b.clash?.result); i++) await a.tap(); await a.wait(200); await a.shot('12-clash-end')
    await a.until(() => window.__raid.raid.b.act === 2, 9000); await a.act(2, 4300); await a.tp(-41, 3); await a.heal(); await a.wait(300); await a.shot('13-meta')
    await a.press('port'); await a.tp(-5, 6); await a.wait(500); await a.shot('14-port')
    await a.tp(52, 5); await a.act(2, 10500); await a.heal(); await a.tap(); await a.wait(500); await a.shot('15-inner')
    await a.act(4, 700); await a.tp(0, 3); await a.heal(); await a.wait(500); await a.shot('16-keys'); await a.wait(1600); await a.shot('17-keys2')
    await a.act(5, 4500, { done: { gate: true, core: true, eye: true } }); await a.tp(0, 2); await a.wait(200); await a.shot('18-jump')
    await a.lose('再接続を使い切った'); await a.wait(800); await a.shot('19-lost'); await a.wait(2600); await a.shot('20-score')
  },
  async crew(a) {
    await a.R(() => window.__raid.setPresent(true)); await a.wait(400); await begin(a); await a.at(300)
    // まとめ役の書き込みと重なると戻されるので、全員が入るまでくり返す
    const join = async (extra = []) => { for (let i = 0; i < 8; i++) { await add(extra); await a.wait(260); if (await a.R((n) => window.__raid.raid.b.members.length === n, 4 + extra.length)) return } faults.push('仲間を足せない') }
    const add = (extra) => a.R((extra) => {
      const a = window.__raid, b = a.raid.b, cards = { 'dev-local-user': 'exec', 'remote-a': 'defense', 'remote-b': 'repair', 'remote-c': 'remote', x5: 'monitor', x6: 'user', x7: 'exec', x8: 'defense' }, k = { 'remote-a': 14, 'remote-b': 9, 'remote-c': 21 }
      a.shared.set('raid:battle:v1', { ...b, members: ['dev-local-user', 'remote-a', 'remote-b', 'remote-c', ...extra], cards })
      for (const [id, g] of Object.entries(k)) a.shared.set(`raid:me:${id}:v1`, { consent: true, entry: true, kind: null, startS: 0, untilS: 0, at: [0, 0, 0], rep: {}, shell: null, fight: b.fight, dmg: g, dmgK: { gate: g, core: 0, eye: 0 }, card: cards[id], bars: id === 'remote-b' ? 2 : 5, barsMax: 6 })
      ;['remote-a', 'remote-b', 'remote-c'].forEach((id, i) => a.remote({ x: -3.4 + i * 3.4, z: 0.5 }, id))
    }, extra)
    await join(); await a.wait(400); await a.act(1, 13200); await a.tp(0, 3); await a.heal(); await a.tap(); await a.wait(500); await a.shot('30-crew-cast')
    await a.act(1, 33000); await a.heal(); await a.wait(500); await a.shot('31-crew-note')
    await a.R(() => { const a = window.__raid, n = a.raid.now; a.shared.set('raid:me:remote-b:v1', { ...a.shared.get('raid:me:remote-b:v1'), kind: 'down', startS: n, untilS: n + 60000, bars: 0 }) })
    await a.act(4, 700); await a.heal(); await a.wait(700); await a.shot('32-crew-act4')
    await join(['x5', 'x6', 'x7', 'x8']); await a.act(1, 13200, { members: ['dev-local-user', 'remote-a', 'remote-b', 'remote-c', 'x5', 'x6', 'x7', 'x8'] }); await a.heal(); await a.wait(450); await a.shot('33-eight')
    await a.R(() => window.__raid.damage('gate', 20)); await a.wait(500); await a.lose('全員の接続が切れた'); await a.wait(3500); await a.shot('34-eight-score')
  },
  /** 練習・観戦・戦闘の途中で画面を回したとき */
  async more(a) {
    const [W, H] = a.size.split('x').map(Number)
    await a.R(() => window.__raid.setPresent(false)); await a.wait(400)
    await a.tp(4.4, 18.45, -90); await a.wait(500); await a.shot('50-practice'); await a.press('practice-0'); await a.wait(700); await a.shot('51-practice2')
    await a.press('watch'); await a.wait(900); await a.shot('52-watch')
    await a.press('entry'); await a.press('start'); await a.wait(700); await a.act(1, 13200); await a.tp(0, -2.6); await a.heal(); await a.tap(); await a.wait(600)
    await a.d.page.setViewportSize({ width: H, height: W }); await a.wait(900); await a.act(1, 13200); await a.heal(); await a.wait(400); await a.shot('53-turned', [H, W])
    await a.d.page.setViewportSize({ width: W, height: H }); await a.wait(900); await a.act(1, 13200); await a.heal(); await a.wait(400); await a.shot('54-back')
  },
  async sky(a) {
    const { R, wait } = a, phaseAt = async (ms) => { await R((ms) => { const a = window.__raid; a.clock.add(a.raid.b.air.phaseAt + ms - a.clock.now()) }, ms); await wait(150) }
    const hit = (n, r = [0, 0, 0]) => R(([n, r]) => { const a = window.__raid, q = a.airMine; if (q.fight !== a.raid.b.fight) Object.assign(q, { fight: a.raid.b.fight, n: 0, r: [0, 0, 0] }); q.n += n; r.forEach((v, i) => { q.r[i] += v }) }, [n, r])
    const phase = (n) => a.until((n) => window.__raid.raid.b.air?.phase === n, 9000, n), find = (m) => R((m) => { const r = window.__raid, b = r.raid.b; for (let t = 0; t < 130000; t += 100) { const q = r.air.airInstances({ ...b, air: { ...b.air, open: undefined, burst: undefined } }, b.air.phaseAt + t).find((q) => q.m === m); if (q) return { at: q.at - b.air.phaseAt, warn: q.warn } } return { at: 0, warn: 0 } }, m)
    await R(() => window.__raid.setPresent(false)); await wait(400); for (let i = 0; i < 3; i++) await a.press('species')
    await wait(500); await a.shot('40-sky-lobby'); await begin(a); await R(() => { const r = window.__raid; r.clock.add(r.raid.b.startS + 200 - r.clock.now()) }); await wait(500); await a.shot('41-sky-gather')
    await R(() => { const r = window.__raid, m = r.me().position; r.fly.on = true; r.fly.to = [m.x, 2, m.z] }); await a.until(() => window.__raid.live.zone === 'sky', 9000); await R(() => { window.__raid.fly.to = null })
    await phase(1) // 上がったことが試合に伝わる前に時計を進めると、「だれも上がらなかった」で終わる
    const keep = setInterval(() => R(() => { const p = window.__raid.player; p.bars = p.max; p.lockUntil = 0 }).catch(() => {}), 300)
    try {
      await wait(400); await phaseAt(-300); const whale = async () => { const p = await R(() => window.__raid.air.whalePose(window.__raid.raid.b, window.__raid.raid.now).p); await a.face(p) }
      await whale(); await wait(500); await a.shot('42-sky-start')
      let i = await find('orb'); await phaseAt(i.at + i.warn * 0.5); await wait(200); await a.shot('43-sky-orb')
      i = await find('ring'); await phaseAt(i.at + 2500); await wait(300); await a.shot('44-sky-ring')
      await phaseAt(100); await hit(160); await phase(2); await wait(900); await a.shot('45-sky-evening'); await phaseAt(100); await hit(160, [60, 0, 60]); await phase(3)
      await phaseAt(13800); await wait(5500); await phaseAt(13800); await hit(80); await wait(900); await a.until(() => !!window.__raid.raid.b.air.burst, 5000)
      await R(() => { const r = window.__raid; r.clock.add(r.raid.b.air.burst.at + 3500 - r.clock.now()) }); await wait(400); await whale(); await wait(200); await a.shot('46-sky-burst')
      for (let i = 0; i < 12 && await R(() => window.__raid.raid.b.status) !== 'won'; i++) { await hit(9999); await wait(700) }
      await a.until(() => window.__raid.raid.b.status === 'won', 3000); await wait(2600); await a.shot('47-sky-score')
    } finally { clearInterval(keep) }
  },
}

const browser = await launchBrowser(), world = await serve('raid-boss', port), t0 = Date.now()
const jobs = sizes.split(',').flatMap((size) => Object.keys(SETS).filter((k) => !pick.length || pick.includes(k)).map((k) => [size, k]))
const run = async () => {
  for (let job; (job = jobs.shift());) {
    const [size, set] = job, [width, height] = size.split('x').map(Number)
    PROFILE.phone.context = { ...PROFILE.phone.context, viewport: { width, height }, deviceScaleFactor: 2 }
    const d = await wear(browser, 'phone')
    try { await d.open(world.url, () => !!window.__raid?.scene.getObjectByName('raid-magma-beast')); await SETS[set](tools(d, size)) } catch (e) { faults.push(`${size} ${set}: ${String(e).slice(0, 300)}`) }
    faults.push(...d.errors.map((e) => `${size} ${set}: ${e.text}`)); console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${size} ${set}`); await d.page.context().close()
  }
}
await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, async (_, i) => { await new Promise((r) => setTimeout(r, i * 400)); await run() }))
rows.sort((a, b) => a.size.localeCompare(b.size) || a.name.localeCompare(b.name))
for (const r of rows) {
  const bad = [...new Set([...r.small, ...r.covered, ...r.under, ...r.off])]
  console.log(`${bad.length ? 'NG' : 'ok'}  ${r.size.padEnd(9)} ${r.name.padEnd(16)} 字 ${String(r.n).padStart(2)}・最小 ${r.least}px${bad.length ? '\n      ' + bad.slice(0, 8).join('\n      ') : ''}`)
}
if (faults.length) console.log('気になること:\n  ' + [...new Set(faults)].slice(0, 12).join('\n  '))
writeFileSync(join(out, `result-${sizes.replaceAll(',', '_')}${pick.length ? '-' + pick.join('-') : ''}.json`), JSON.stringify(rows, null, 1))
console.log(`${rows.filter((r) => r.small.length + r.covered.length + r.under.length + r.off.length).length} / ${rows.length} 場面に指摘`)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); await world.close(); process.exit(0)
