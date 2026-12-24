import { settleClash } from './clash-test.mjs'
// v2 の通し試験に無かった攻撃。dev の人形を1人置き、本番と同じ時間割・当たり判定を通す。
// npm run dev のあと node scripts/scenario-gimmicks.mjs
import { launchBrowser } from './browser.mjs'

const base = `http://127.0.0.1:${Number(process.env.RAID_DEV_PORT ?? 5342)}/`
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
await page.routeWebSocket(base.replace('http:', 'ws:') + '?token=*', () => {})
const errors = []
page.on('pageerror', (error) => errors.push(String(error)))
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()) })
let total = 0, failed = 0
function check(label, ok, detail) {
  total++
  if (!ok) failed++
  console.log(ok ? 'PASS' : 'FAIL', label, detail ?? '')
}
const waitFor = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 6000 })
async function move(x, z, friendX = -4, friendZ = 21) {
  await page.evaluate(([x, z, fx, fz]) => {
    const a = window.__raid
    a.remote({ x: fx, z: fz })
    a.tp([x, 0, z], 180)
  }, [x, z, friendX, friendZ])
  await waitFor(([x, z]) => {
    const p = window.__raid.raid.present.find((u) => u.self)
    return p && Math.hypot(p.x - x, p.z - z) < 0.5
  }, [x, z])
}

// 順番を替えても試験できるよう、各攻撃の次の予告を時間割から探す。時刻は巻き戻さない。
async function warning(id) {
  const instance = await page.evaluate((id) => {
    const a = window.__raid, b = a.raid.b, layer = a.GIMMICKS[id].layer
    const now = a.clock.now()
    for (let ms = 0; ms < 180000; ms += 300) {
      const hit = a.activeInstances(b, now + ms, layer).find((i) => i.def.id === id && i.t < 300)
      if (!hit) continue
      a.clock.add(ms)
      return { key: hit.key, when: now + ms - hit.t + hit.warnMs }
    }
    throw new Error(`幕${b.act} の ${layer} に ${id} の予告がありません`)
  }, id)
  await waitFor((id) => {
    const a = window.__raid
    return a.activeInstances(a.raid.b, a.raid.now, a.GIMMICKS[id].layer).some((i) => i.def.id === id)
  }, id)
  return instance
}

// 動くゲートと移動用の円を避け、実際に表示された攻撃円の内側に立つ。
async function standInCircle(instance) {
  await waitFor((key) => window.__raid.gimmickProbe.circles.some((c) => c.key === key), instance.key)
  const p = await page.evaluate((key) => window.__raid.gimmickProbe.circles.find((c) => c.key === key), instance.key)
  const z = p.z < 0 ? p.z + p.r * 0.87 : Math.min(p.z, 4.5)
  await move(p.x, z)
}

async function resolve({ when }) {
  await page.evaluate((at) => {
    const clock = window.__raid.clock
    if (clock.now() > at) throw new Error('検査位置の準備中に判定時刻を過ぎました')
    clock.add(at + 100 - clock.now())
  }, when)
  await waitFor((at) => window.__raid.raid.now > at, when)
  // 進行役が更新した時刻を次のフレームで判定、瞬間移動をさらに次で反映する。
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))))
  return page.evaluate(() => {
    const a = window.__raid, p = a.me().position
    return { bars: a.player.bars, kind: a.lab.get().active?.kind, lockMs: Math.round(a.player.lockUntil - performance.now()), x: p.x, z: p.z }
  })
}

try {
  await page.goto(base)
  await page.waitForFunction(() => window.__raid?.me && window.__raid.live.zone === 'lobby', null, { timeout: 90000 })
  await waitFor(() => window.__raid.press('raid-card-defense') === 'ok')
  await page.evaluate(() => window.__raid.press('raid-entry'))
  await waitFor(() => window.__raid.shared.get(`raid:me:${window.__raid.myId()}:v1`)?.entry)
  await page.evaluate(() => {
    const a = window.__raid
    a.shared.set('raid:me:remote-a:v1', { ...a.shared.get(`raid:me:${a.myId()}:v1`), card: 'user', bars: 6, barsMax: 6 })
  })
  await waitFor(() => window.__raid.roster.all().filter((u) => u.entry && u.consent).length === 2)
  await page.evaluate(() => window.__raid.press('raid-start'))
  await waitFor(() => window.__raid.raid.n === 2 && window.__raid.raid.myRoom === 'arena')

  // 仲間はロビーで待機させ、この層で唯一の参加者となる自分が狙われるようにする。
  let attack = await warning('shinsa')
  let hit = await resolve(attack)
  check('審査中で特技が6秒間停止する', hit.lockMs > 4500 && hit.lockMs <= 6000, hit.lockMs)
  attack = await warning('saiteki')
  await standInCircle(attack)
  hit = await resolve(attack)
  check('アバター最適化の円内で動けなくなる', hit.kind === 'freeze', hit.kind)
  await page.evaluate(() => window.__raid.end())
  for (const near of [true, false]) {
    await move(0, 10, near ? 1 : 8, 10)
    attack = await warning('spread')
    await page.evaluate(() => window.__raid.setCard('defense'))
    hit = await resolve(attack)
    check(near ? '散開で重なると回線 −1 と減速' : '散開で離れると無傷',
      near ? hit.bars === 7 && hit.kind === 'slow' : hit.bars === 8 && !hit.kind, hit.bars)
    await page.evaluate(() => window.__raid.end())
  }
  await move(0, 10)
  // 進行役に幕を進めてもらう。検査したいのは攻撃なので、鍵のダメージのみ開発用 API で加える。
  for (const [key, next] of [['gate', 2], ['core', 3], ['eye', 4]]) {
    await page.evaluate((key) => {
      const a = window.__raid
      a.clock.add(a.RULES.actGapMs + 100)
      a.damage(key, a.raid.b.keyMax[key] / 2 + 1)
    }, key)
    if(key==='gate')await settleClash(page,false)
    await waitFor((act) => window.__raid.raid.b.act === act, next)
  }
  attack = await warning('kick')
  await standInCircle(attack)
  hit = await resolve(attack)
  check('強制切断の円内で回線 −5', hit.bars === 3, hit.bars)
  await page.evaluate(() => window.__raid.setCard('defense'))
  attack = await warning('portal')
  await standInCircle(attack)
  const before = await page.evaluate(() => window.__raid.me().position)
  hit = await resolve(attack)
  check('ポータルの円内から別の地点へ飛ぶ', Math.hypot(hit.x - before.x, hit.z - before.z) > 0.01, [hit.x, hit.z])
  await move(0, 10)
  attack = await warning('yomikomi')
  hit = await resolve(attack)
  check('ワールド読み込みで視界がふさがる', hit.kind === 'loading', hit.kind)
  await page.evaluate(() => window.__raid.end())
  for (const near of [true, false]) {
    await move(52, 4, near ? 54 : 62, 4)
    attack = await warning('tether')
    await page.evaluate(() => window.__raid.setCard('defense'))
    hit = await resolve(attack)
    check(near ? '線つなぎで2mなら回線 −3' : '線つなぎで10m離れると無傷', hit.bars === (near ? 5 : 8), hit.bars)
  }
  check('ページのエラーなし', !errors.length, errors.slice(0, 5))
  console.log(`\n${total - failed}/${total} PASS`)
  if (failed) process.exitCode = 1
} finally {
  await browser.close()
}
