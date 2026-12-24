import { pointerAttack } from './raid-input.mjs'
import { settleClash } from './clash-test.mjs'
// PoC v2 のエンジンを通しで確かめる（GPU 付き Chrome）。5342 で dev を起動してから  node scripts/scenario.mjs
// 人形（仲間A〜C・先輩）は window.__raid.remote({x,z}, id) で動かし、同期の欄は shared.set で「その人の端末が書いた値」を置く。
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const BASE = `http://127.0.0.1:${Number(process.env.RAID_DEV_PORT ?? 5342)}/`
const OUT = join(import.meta.dirname, '..', 'docs', 'shots')
mkdirSync(OUT, { recursive: true })

const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
// 試験中に他の編集で Vite がリロードすると戦闘がリセットされる。開発サーバーの HMR だけ止める。
await page.routeWebSocket(BASE.replace('http:', 'ws:') + '?token=*', () => {})
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()) })

const results = []
const check = (name, ok, detail) => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? '  ' + JSON.stringify(detail) : ''}`) }
const ev = (fn, arg) => page.evaluate(fn, arg)
const wait = (ms) => page.waitForTimeout(ms)
async function eventually(fn, timeout = 4000) {
  try {
    const ready = await page.waitForFunction(fn, null, { timeout })
    await ready.dispose()
    return true
  } catch (e) {
    if (e.name === 'TimeoutError') return false
    throw e
  }
}
const me = () => ev(() => { const m = window.__raid.me(); return { x: +m.position.x.toFixed(2), y: +m.position.y.toFixed(2), z: +m.position.z.toFixed(2) } })
const zone = () => ev(() => window.__raid.live.zone)
const active = () => ev(() => window.__raid.lab.get().active?.kind ?? null)
const end = () => ev(() => window.__raid.end())
const tp = async (p, yaw = 0) => { await ev(([p, yaw]) => window.__raid.tp(p, yaw), [p, yaw]); await wait(500) }
const press = (id) => ev((id) => window.__raid.press(id), id)
const put = (k, v) => ev(([k, v]) => window.__raid.shared.set(k, v), [k, v])
const get = (k) => ev((k) => window.__raid.shared.get(k), k)
const add = (ms) => ev((ms) => window.__raid.clock.add(ms), ms)
const now = () => ev(() => window.__raid.clock.now())
const remote = (id, to) => ev(([id, to]) => window.__raid.remote(to, id), [id, to])
const show = (id, on) => ev(([id, on]) => window.__raid.show(id, on), [id, on])
const damage = (k, n) => ev(([k, n]) => window.__raid.damage(k, n), [k, n])
const hud = () => ev(() => window.__raid.hudProbe.text)
const P = () => ev(() => { const p = window.__raid.player; return { card: p.card, bars: p.bars, max: p.max, shell: p.shell } })
const R = () => ev(() => {
  const r = window.__raid.raid
  return { status: r.b.status, act: r.b.act, left: Object.fromEntries(Object.entries(r.left).map(([k, v]) => [k, Math.round(v * 10) / 10])), max: r.b.keyMax, done: r.b.done, remain: Math.round(r.remain), port: r.portOpen, leader: r.leaderId, amLeader: r.amLeader, members: r.b.members, cards: r.b.cards, reason: r.b.reason, diff: r.b.diff, picks: r.b.picks, rate: r.b.clock.rate, reconn: r.b.reconn }
})
const myDmg = () => ev(() => window.__raid.shared.get(`raid:me:${window.__raid.myId()}:v1`)?.dmgK)
/** いまの幕の、その層の時間割で「周の中の ms」になる次の時刻まで時計を進める */
async function toSlot(layer, at) {
  await ev(([layer, at]) => {
    const r = window.__raid.raid
    const track = window.__raid.TIMELINE[r.b.act][layer]
    const period = track.period * 1000
    const t = window.__raid.clock.now() - r.b.actStartS
    let target = Math.floor(Math.max(0, t) / period) * period + at
    if (target < t) target += period
    window.__raid.clock.add(target - t)
  }, [layer, at])
  await wait(400)
}
/** 次の幕の頭（幕の間 3 秒）まで進める */
const skipGap = async () => { await add(3200); await wait(400) }
const enterAs = (id, extra = {}) => put(`raid:me:${id}:v1`, { consent: true, entry: true, kind: null, startS: 0, untilS: 0, at: [0, 0, 0], fight: '', dmg: 0, dmgK: { gate: 0, core: 0, eye: 0 }, rep: {}, card: 'user', bars: 6, barsMax: 6, shell: null, ...extra })
async function fresh() {
  await page.goto(BASE)
  await page.waitForFunction(() => window.__raid?.me, null, { timeout: 90000 })
  await wait(2500)
}

// ════════ 1人で通す（実行権限） ════════
console.log('--- ロビー ---')
await fresh()
const myId = await ev(() => window.__raid.myId())
const noConsent = () => ev(() => {
  const { lab, shared, myId } = window.__raid
  const published = shared.get(`raid:me:${myId()}:v1`)
  return !lab.get().consent && !lab.get().entry && published?.consent === false && !published.entry
})
await tp([-3.4, 0, 23])
check('未同意で「戻る」を踏んでも、同意せずロビーにとどまる', (await zone()) === 'lobby' && await noConsent())
check('観戦台で戦闘に同意せず観戦席へ行ける',
  (await press('raid-watch')) === 'ok' && await eventually(() => window.__raid.live.zone === 'balcony') && await noConsent())
await tp([8.5, 4.4, 14.8])
check('観戦席の「降りる」で未参加のままロビーに戻れる', (await zone()) === 'lobby' && await noConsent())
check('権限カードの台で「実行権限」を拾える', (await press('raid-card-exec')) === 'ok' && (await P()).card === 'exec', await P())
check('回線は実行権限の 5 本', (await P()).max === 5)
check('難易度の台を押すと「繁忙期」に替わる', (await press('raid-diff')) === 'ok' && (await wait(400), (await get('raid:lobby:v1'))?.diff === 'hard'))
// 混んでいると、前の押した結果が届く前に次を押して 1 回ぶん取りこぼす。替わったのを見てから次を押す
for (let i = 0; i < 3; i++) { const was = (await get('raid:lobby:v1'))?.diff; await press('raid-diff'); for (let n = 0; n < 20 && (await get('raid:lobby:v1'))?.diff === was; n++) await wait(100); await wait(200) }
check('4 回押すと「正式版」に戻る', (await get('raid:lobby:v1'))?.diff === 'normal')
await press('raid-entry')
await wait(400)
check('戦闘開始', (await press('raid-start')) === 'ok')
await wait(900)
let r = await R()
check('1人・正式版：鍵の耐久（受付系 180・判断系 290・監視系 4）', r.status === 'running' && Math.round(r.max.gate) === 180 && Math.round(r.max.core) === 290 && Math.round(r.max.eye) === 4 && r.cards[myId] === 'exec', { max: r.max, cards: r.cards })
check('開始で広場へ', (await zone()) === 'arena')
await add(8200)
await wait(400)

console.log('--- 攻撃 ---')
await tp([0, 0, -6.2], 0)
await wait(800)
await pointerAttack(page)
check('実行権限：画面の端を押して連撃が始まる',await eventually(()=>window.__raid.combatProbe.attacking==='gate'))
await wait(1500)
let pr = await ev(() => ({ ...window.__raid.combatProbe }))
let d = await myDmg()
check('連撃のあいだ受付系が削れる（毎秒 6）', pr.attacking === 'gate' && d?.gate > 4 && d?.gate < 12, { pr, d })
await wait(2300)
const d2 = (await myDmg()).gate
await wait(700)
check('連撃は 3 秒で止まる', Math.abs((await myDmg()).gate - d2) < 0.01)
check('幕1 では判断系は守られている', !(await ev(() => window.__raid.keyOpen(window.__raid.raid.b, 'core', window.__raid.raid.left, window.__raid.raid.now))))
// 審査中の停止自体は scenario-gimmicks.mjs で検査する。ここではその判定後に解除し、
// リモート権限でも視線だけでは攻撃せず、クリックで開始する。
await ev(() => {
  const a = window.__raid
  a.clock.add(Math.max(0, a.raid.b.actStartS + 12000 - a.clock.now()))
  a.player.lockUntil = 0
  a.setCard('remote')
})
await tp([0, 0, 7.5], 0)
await ev(() => {
  const a = window.__raid
  a.camera.lookAt(a.targets.get('gate').pos)
  a.camera.updateMatrixWorld()
})
await wait(220)
check('視線だけでは発動しない',(await ev(()=>window.__raid.combatProbe.attacking))===null)
await pointerAttack(page)
await eventually(() => window.__raid.combatProbe.attacking === 'gate')
pr = await ev(() => {
  const a = window.__raid
  return { ...a.combatProbe, distance: a.camera.position.distanceTo(a.targets.get('gate').pos), lock: a.player.lockUntil > performance.now() }
})
check('リモート権限：約18m先も範囲攻撃', pr.attacking === 'gate' && pr.dps === 4 && pr.distance > 15 && pr.distance < 20, pr)
await tp([0, 0, 7.5], 90)
await wait(800)
check('命中後は視線を外しても3秒間連撃', (await ev(() => window.__raid.combatProbe.attacking)) === 'gate')
await page.screenshot({ path: join(OUT, '01-act1.png') })

console.log('--- 幕と鍵 ---')
await damage('gate', 500)
await settleClash(page) // 多めに与えても半分で止まる
await wait(900)
r = await R()
check('受付系が半分で止まり、幕2（判断系）へ', r.act === 2 && r.left.gate === 90, { act: r.act, left: r.left })
await skipGap()

console.log('--- ポート・ダイブ・回収・放置キック ---')
await tp([-5, 0, 6.6])
await tp([-5, 0, 6])
check('ポートが閉じているとダイブできない', (await zone()) === 'arena' && /ポートが閉じている/.test(await hud()), await hud())
await tp([5, 0, 6])
check('「監視室へ」の円で監視室へ', (await zone()) === 'meta')
check('ポートの台を押せる', (await press('raid-port')) === 'ok' && (await wait(500), (await R()).port))
await page.screenshot({ path: join(OUT, '02-meta.png') })
await tp([-36, 0, 5])
check('「広場へ」の円で広場へ戻る', (await zone()) === 'arena')
await tp([-5, 0, 6])
await wait(400)
let pl = await P()
check('ダイブの円で内部層へ。抜け殻は円のすぐ手前に残る', (await zone()) === 'inner' && pl.shell && Math.abs(pl.shell[0] + 5) < 0.01 && Math.abs(pl.shell[1] - 7.4) < 0.01, { zone: await zone(), pl })
// 幕1 の「審査中」で特技が止まっていることがあるので外す
await ev(() => { window.__raid.player.lockUntil = 0 })
await tp([52, 0, 9], 0)
await pointerAttack(page)
await wait(1500)
pr = await ev(() => ({ ...window.__raid.combatProbe }))
check('内部層で審判官を範囲攻撃すると判断系が削れる（×1.5）', pr.attacking === 'core' && pr.dps === 6, pr)
await page.screenshot({ path: join(OUT, '03-inner.png') })
await add(61000)
await wait(700)
pl = await P()
check('60 秒でガベージコレクションに回収され、抜け殻の場所へ戻る', (await zone()) === 'arena' && !pl.shell && Math.abs((await me()).x + 5) < 1, { zone: await zone(), pl })
// 60秒の回収後に自然経過だけで潜ると、端末の速度によって直前の
// 放置キックの判定（各周11秒付近）と重なる。次の予告前から測り直す。
await toSlot('arena', 1500)
// 放置キック：お手伝いbot が守れない設定で、守られていない抜け殻
await ev(() => { window.__raid.devOverrides.botGuard = false })
await put('raid:port:v1', { until: (await now()) + 120000 })
await wait(300)
await tp([-5, 0, 6.8]); await tp([-5, 0, 6])
check('もう一度潜る', (await zone()) === 'inner' && !!(await P()).shell, { zone: await zone(), pl: await P(), port: (await R()).port, hud: await hud() })
await toSlot('arena', 7000 + 4300)
await wait(300)
check('放置チェックで、守られていない抜け殻の持ち主がはじき出される', (await zone()) === 'arena' && !(await P()).shell, { zone: await zone(), hud: await hud() })
await tp([-5, 0, 6.8]); await tp([-5, 0, 6])
await put(`raid:guard:${myId}:v1`, (await now()) + 30000)
await wait(400) // 防壁の値が画面に届いてから時計を進める
await toSlot('arena', 7000 + 4300)
await wait(300)
check('防壁を張ってもらうと、放置チェックを耐える', (await zone()) === 'inner', await hud())
await put(`raid:guard:${myId}:v1`, 0)
await ev(() => { window.__raid.devOverrides.botGuard = true })

console.log('--- 的・盾・掃除線 ---')
await ev(() => window.__raid.setCard('defense'))
await tp([52, 0, 2], 0)
await toSlot('inner', 21000 + 2000)
r = await R()
check('全権限BAN：まとめ役が審判官にいちばん近い人（自分）を的に選ぶ', Object.values(r.picks).includes(myId), r.picks)
// 予告の確認や描画にかかった時間は足さない。低FPSでも判定枠（4.0〜4.8秒）に入れる。
await toSlot('inner', 21000 + 4100)
pl = await P()
check('防御権限は盾で半分（8 → 5 本）', pl.bars === 5, pl)
await toSlot('inner', 26000 + 500)
const sw = await ev(() => window.__raid.gimmickProbe.sweep)
await tp([sw.gapX > 52 ? 44.5 : 59.5, 0, 0], 0)
const b0 = (await P()).bars
await toSlot('inner', 26000 + 6100) // 掃除線が z=0 を通過した直後
check('掃除線：すき間の外に立っていると回線 −3', (await P()).bars === b0 - 3, { before: b0, after: (await P()).bars, sw })
await page.screenshot({ path: join(OUT, '04-sweep.png') })

console.log('--- 監視系（ログ解析） ---')
r = await R()
await damage('core', r.max.core / 2) // ちょうど半分（幕4 で残りを取り返すため、多く与えない）
await wait(900)
r = await R()
check('判断系が半分で、幕3（監視系）へ', r.act === 3 && Math.round(r.left.core) === 145, { act: r.act, left: r.left })
await skipGap()
await tp([-41, 0, 0], 180)
await ev(() => window.__raid.setCard('monitor'))
const fight = await ev(() => window.__raid.raid.b.fight)
let n0 = (await get('raid:console:0:v1'))?.n ?? 0
let logs = await ev(([f, n]) => window.__raid.consoleLogs(f, 0, n), [fight, n0])
const fakeK = logs.findIndex((l) => l.fake)
check('操作卓の 3 行のうち 1 行が偽ログ（ありえない時刻）', fakeK >= 0 && /^(2[4-9]|[3-9]\d):/.test(logs[fakeK].time), logs)
await press(`raid-console-0-${fakeK}`)
await wait(500)
check('偽ログを消すと監視系が削れる（監視権限 ×1.6）', Math.abs((await myDmg()).eye - 1.6) < 1e-6, await myDmg())
n0 = (await get('raid:console:0:v1'))?.n ?? 0
logs = await ev(([f, n]) => window.__raid.consoleLogs(f, 0, n), [fight, n0])
await press(`raid-console-0-${logs.findIndex((l) => !l.fake)}`)
await wait(400)
check('本物のログを消すとしばらく操作できない', (await active()) === 'freeze')
await end()
await toSlot('meta', 12000 + 3300)
check('偽アラート：監視室の全員の視界がふさがる', (await active()) === 'loading')
await end()
await page.screenshot({ path: join(OUT, '05-console.png') })

console.log('--- 幕4（自由）と鍵の取り返し ---')
await damage('eye', 2 - 1.6) // 解析の 1.6 と合わせてちょうど半分（2）
await wait(900)
r = await R()
check('監視系が半分で、幕4（自由）へ。受付系・判断系は半分から（あふれは捨てる）', r.act === 4 && r.left.gate === 90 && Math.round(r.left.core) === 145 && r.left.eye === 2, { act: r.act, left: r.left })
await skipGap()
await tp([0, 0, 2], 0)
await ev(() => window.__raid.setCard('user'))
await toSlot('arena', 29000 + 3200)
await wait(600)
check('インスタンス満員：ロビーへ飛ばされる', (await zone()) === 'lobby', await hud())
await tp([-6, 0, 23.2]); await tp([-3.4, 0, 23])
check('「戻る」の円で広場へ戻れる', (await zone()) === 'arena')
await damage('eye', 2)
await wait(900)
r = await R()
check('監視系を取り返すと、ポートが開いたまま', r.done.eye && r.port, { done: r.done, port: r.port })
await damage('gate', 90)
await wait(900)
r = await R()
check('受付系を取り返す（幕1 のあふれは持ちこさない）', r.done.gate)
await damage('core', 145)
await wait(900)
r = await R()
check('3つとも取り返すと幕5（再起動）、時計は 2 倍速', r.act === 5 && r.rate === 2, { act: r.act, done: r.done, rate: r.rate })
await skipGap()
await toSlot('all', 2000 + 3200)
await page.keyboard.down('Space'); await wait(250); await page.keyboard.up('Space')
await wait(600)
await toSlot('all', 2000 + 5900) // 同意を集計する 5.5〜7.0 秒の枠内
await eventually(() => window.__raid.raid.b.status === 'won', 1200)
r = await R()
check('全員（1人）が同意のジャンプをすると勝ち', r.status === 'won', { status: r.status, reason: r.reason })
await page.screenshot({ path: join(OUT, '06-won.png') })

// ════════ 2人：回復・全滅 ════════
console.log('--- 2人 ---')
await fresh()
await enterAs('remote-a', { card: 'defense', bars: 8, barsMax: 8 })
await press('raid-card-repair')
await press('raid-entry')
await wait(400)
await press('raid-start')
await wait(900)
r = await R()
check('2人：カードは開始で決まる（修復・防御）、受付系は 180×2.6', r.members.length === 2 && r.cards['remote-a'] === 'defense' && r.cards[myId] === 'repair' && Math.round(r.max.gate) === 468, { cards: r.cards, max: r.max })
await remote('remote-a', { x: 0, z: -2 })
await add(8200)
await tp([0, 0, 4], 0)
await wait(2200)
check('修復権限：仲間を見つめると回復の欄が増える', ((await get('raid:heal:remote-a:v1')) ?? 0) >= 1, await get('raid:heal:remote-a:v1'))
// 人形は自動で起きない。送信側（そばに立つ）と受信側（助けの時刻を受け取る）を別々に検査。
await tp([-4, 0, 12.8], 180)
const knocked = await now()
await enterAs('remote-a', { card: 'defense', kind: 'down', bars: 0, startS: knocked, untilS: knocked + 30000 })
await wait(1750)
check('離れた仲間には蘇生の合図を送らない', !(await get('raid:help:remote-a:v1')) && await ev(() => window.__raid.raid.downIds.has('remote-a')))
const nearAt = await now()
await remote('remote-a', { x: -3, z: 12.8 })
const sent = await eventually(() => window.__raid.shared.get('raid:help:remote-a:v1') > 0)
const reviveMs = (await get('raid:help:remote-a:v1')) - nearAt
check('修復権限で倒れた仲間のそばに約 1.5 秒立つと蘇生を送る', sent && reviveMs > 1000 && reviveMs < 2900, { reviveMs })
await enterAs('remote-a', { card: 'defense', bars: 8, barsMax: 8 })
await eventually(() => !window.__raid.raid.downIds.has('remote-a'))
await ev(() => { window.__raid.player.bars = 0; window.__raid.apply('down') })
const downAt = await ev(() => window.__raid.lab.get().active?.startS)
await put(`raid:help:${myId}:v1`, downAt - 1)
await wait(300)
check('接続切れより古い合図で起きない', (await active()) === 'down')
await put(`raid:help:${myId}:v1`, await now())
check('仲間から新しい合図が届くと全快し、再接続の回数は減らない',
  await eventually(() => !window.__raid.lab.get().active && window.__raid.player.bars === window.__raid.player.max) && (await R()).reconn === 0)
const nn = await now()
await enterAs('remote-a', { card: 'defense', kind: 'down', startS: nn, untilS: nn + 600000, rep: { ['rc:' + (await ev(() => window.__raid.raid.b.fight))]: 9 } })
await eventually(() => window.__raid.player.lives === 0)
await ev(() => window.__raid.apply('down'))
await eventually(() => window.__raid.raid.b.status === 'lost')
r = await R()
check('再接続を使い切って、2人とも接続切れで負け', r.status === 'lost' && /接続が切れ/.test(r.reason), { status: r.status, reason: r.reason })

// ════════ 4人：3層・まとめ役の移譲・退出・時間切れ ════════
console.log('--- 4人 ---')
await fresh()
await show('aaa-remote', true)
for (const id of ['aaa-remote', 'remote-a', 'remote-b']) await enterAs(id)
await press('raid-card-exec') // 視線で勝手に削らない
await press('raid-entry')
await eventually(() => window.__raid.roster.all().filter((u) => u.consent && u.entry).length === 4)
await press('raid-start')
await remote('aaa-remote', { x: -41, z: 3 })
await remote('remote-a', { x: 2, z: 4 })
await remote('remote-b', { x: 52, z: 8 })
await add(8200)
const four = await eventually(() => window.__raid.raid.present.length === 4)
const rooms = await ev(() => window.__raid.raid.present.map((p) => p.room).sort())
r = await R()
check('4人が3層に分かれ、受付系は 1044', four && rooms.join() === 'arena,arena,inner,meta' && Math.round(r.max.gate) === 1044, { rooms, max: r.max })
const partyFight = await ev(() => window.__raid.raid.b.fight)
check('別の層にいる最小 ID の仲間がまとめ役になる', r.leader === 'aaa-remote' && !r.amLeader)
await show('aaa-remote', false)
const inherited = await eventually(() => window.__raid.raid.amLeader && window.__raid.raid.present.length === 3)
r = await R()
check('まとめ役が退出しても同じ試合を自分が引き継ぐ', inherited && r.leader === myId && r.status === 'running' && (await get('raid:battle:v1')).fight === partyFight)
await enterAs('remote-a', { fight: partyFight, dmg: 81, dmgK: { gate: 81, core: 0, eye: 0 } })
const banked = await eventually(() => window.__raid.shared.get('raid:battle:v1')?.bank['remote-a']?.gate === 81)
check('引き継いだまとめ役が仲間のダメージを保存する', banked && (await R()).left.gate === 963)
await show('remote-a', false)
const left = await eventually(() => !window.__raid.roster.all().some((u) => u.id === 'remote-a'))
r = await R()
check('途中退出した人のダメージは残り、鍵の耐久も変わらない', left && r.left.gate === 963 && Math.round(r.max.gate) === 1044, r.left)
await damage('gate', 450)
await settleClash(page, false)
check('引き継ぎ後も幕が進む', await eventually(() => window.__raid.shared.get('raid:battle:v1')?.act === 2))
await add(((await R()).remain + 2) * 1000)
await eventually(() => window.__raid.raid.b.status === 'lost')
r = await R()
check('時間切れで敗北し、時計が 0 で止まる', r.status === 'lost' && /時間切れ/.test(r.reason) && r.remain === 0 && r.rate === 0, { status: r.status, reason: r.reason, remain: r.remain })
await add(await ev(() => window.__raid.RULES.outroMs + 200))
check('結果表示後にロビーへ戻る', await eventually(() => window.__raid.live.zone === 'lobby'))

check('ページのエラーなし', errors.length === 0, errors.slice(0, 5))
const fail = results.filter((x) => !x.ok).length
console.log(`\n${results.length - fail}/${results.length} PASS`)
await browser.close()
process.exit(fail ? 1 : 0)
