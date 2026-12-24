// 空の戦いの検査：飛んで、避けて、くぐって、撃つ。飛行は src/dev.tsx のまね（本番のフライモードとは操作も速さも違う）
import { launchBrowser } from './browser.mjs'
import { pointerAttack } from './raid-input.mjs'
const only = process.argv[2]
const browser = await launchBrowser(), errors = []
let bad = 0, n = 0
const check = (t, ok, note = '') => { n++; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'NG '} ${t}${note !== '' ? '  ' + note : ''}`) }
async function open() {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } })
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text().slice(0, 300)) })
  await page.routeWebSocket('**/*', () => {})
  await page.goto('http://127.0.0.1:5342/?hud=1')
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 90000 })
  const ev = (f, x) => page.evaluate(f, x), wait = (ms) => page.waitForTimeout(ms)
  await ev(() => { window.__raid.setPresent(false); window.__raid.fly.speed = 40 })
  await wait(900)
  const h = {
    page, ev, wait,
    press: async (id) => { const r = await ev((id) => window.__raid.press('raid-' + id), id); await wait(250); return r },
    T: async (ms) => { await ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.air.phaseAt + ms - a.clock.now()) }, ms); await wait(140) },
    fly: async (p, ms = 700) => { await ev((p) => { window.__raid.fly.on = !!p; window.__raid.fly.to = p }, p); await wait(ms) },
    keep: () => ev(() => { const p = window.__raid.player; p.max = 90; p.bars = 90; p.lockUntil = 0 }),
    hits: (m) => ev((m) => window.__raid.skyProbe.hits[m] ?? 0, m),
    air: () => ev(() => { const r = window.__raid, a = r.raid.b.air; return a && { ...a, left: r.air.airLeft(a) } }),
    state: () => ev(() => { const r = window.__raid; return { status: r.raid.b.status, act: r.raid.b.act, zone: r.live.zone, y: r.me()?.position.y, bars: r.player.bars, text: r.guideProbe.text, remain: r.raid.remain, reason: r.raid.b.reason } }),
    find: (m, nth = 0) => ev(([m, nth]) => { const r = window.__raid, b = r.raid.b, seen = []; for (let t = 0; t < 130000; t += 100) { const q = r.air.airInstances({ ...b, air: { ...b.air, open: undefined, rings: undefined, burst: undefined } }, b.air.phaseAt + t).find((q) => q.m === m && !seen.some((s) => s.key === q.key)); if (q) { seen.push({ ...q, at: q.at - b.air.phaseAt }); if (seen.length > nth) return seen[nth] } } return null }, [m, nth]),
    dmg: (n, r = [0, 0, 0]) => ev(([n, r]) => { const a = window.__raid, q = a.airMine; if (q.fight !== a.raid.b.fight) Object.assign(q, { fight: a.raid.b.fight, n: 0, r: [0, 0, 0] }); q.n += n; r.forEach((v, i) => { q.r[i] += v }) }, [n, r]),
    until: (f, x, ms = 9000) => page.waitForFunction(f, x, { timeout: ms }).then(() => true, () => false),
    start: async (diff = 0) => { for (let i = 0; i < 3; i++) await h.press('species'); for (let i = 0; i < diff; i++) await h.press('diff'); await h.press('entry'); await h.press('start'); await wait(700); await ev(() => { const r = window.__raid; r.clock.add(r.raid.b.startS + 200 - r.clock.now()) }) },
    up: async () => { await ev(() => { const r = window.__raid, m = r.me().position; r.fly.on = true; r.fly.to = [m.x, 2, m.z] }); const ok = await h.until(() => window.__raid.live.zone === 'sky'); await h.keep(); await ev(() => { window.__raid.fly.to = null }); return ok },
  }
  return h
}
const T = {
  async rise() {
    const h = await open(); await h.start()
    check('空のレイドが始まる', (await h.ev(() => window.__raid.raid.b.mode)) === 'sky')
    await h.wait(2500)
    let s = await h.state()
    check('飛ばない人は、勝手に空へ運ばれない', s.zone === 'lobby' && s.y < 1, `${s.zone} y${s.y?.toFixed(2)}`)
    check('ロビーの案内は、フライモードへの切り替え', /雲の上/.test(s.text), s.text)
    check('自分で浮くと、雲の上に着く', await h.up())
    await h.wait(900); s = await h.state()
    check('開始地点の高さ', s.y > 88 && s.y < 94, s.y?.toFixed(1))
    check('1 人なら、着いてすぐ始まる', await h.until(() => window.__raid.raid.b.air.phase === 1))
    await h.T(200)
    await h.fly(null, 200); check('飛ぶのをやめて落ちると、ロビーへ戻る', await h.until(() => window.__raid.live.zone === 'lobby', null, 15000)); s = await h.state()
    check('落ちても試合は続く', s.status === 'running')
    check('もう一度浮くと、空へ戻れる', await h.up())
    await h.page.close()
  },
  async dodge() {
    const h = await open(); await h.start(); await h.up(); await h.until(() => window.__raid.raid.b.air.phase === 1)
    let i = await h.find('orb')
    await h.keep(); await h.fly([0, 92, 0]); await h.T(i.at + 30); await h.keep(); let k = await h.hits('orb'); await h.wait(i.warn + 1000)
    check('球：止まっていると当たる', (await h.hits('orb')) > k); await h.keep()
    i = await h.find('orb', 1); await h.ev(() => { window.__raid.fly.speed = 5 }); await h.T(i.at - 200); await h.keep(); k = await h.hits('orb')
    const t0 = Date.now(); while (Date.now() - t0 < i.warn + 3300) { const q = (Date.now() - t0) / 1000 * 0.55 + 0.7; await h.fly([Math.cos(q) * 9, 92, Math.sin(q) * 9], 60) }
    check('球：秒速 5m で飛び続ければ、1 発も当たらない', (await h.hits('orb')) === k, `${(await h.hits('orb')) - k} 発`)
    await h.ev(() => { window.__raid.fly.speed = 40 })
    i = await h.find('band'); const up = await h.ev((s) => window.__raid.air.bandUpper(s), i.seed)
    for (const [safe, y] of [[true, up ? 86 : 98], [false, up ? 98 : 86]]) {
      await h.keep(); await h.fly([4, y - 0.9, 4]); await h.T(i.at + i.warn - 900); k = await h.hits('band')
      if (!safe) { // 同じ技は 1 回しか判定しないので、次の回で試す
        const j = await h.find('band', 1), u2 = await h.ev((s) => window.__raid.air.bandUpper(s), j.seed); await h.fly([4, (u2 ? 98 : 86) - 0.9, 4]); await h.T(j.at + j.warn - 900)
      }
      await h.wait(1500); check(`気圧の谷：${safe ? '安全な高さ' : '危ない高さ'}`, (await h.hits('band')) - k === (safe ? 0 : 1))
    }
    await h.keep(); i = await h.find('ring')
    if (i) {
      await h.T(i.at + i.warn + 200); await h.wait(300)
      check('輪：出ている間はシールド', await h.ev(() => !window.__raid.raid.b.air.open && window.__raid.scene.getObjectByName('raid-sky-shield').visible))
      const l0 = (await h.air()).left; await h.dmg(20); await h.wait(1200)
      const spots = await h.ev((s) => window.__raid.air.ringSpots(window.__raid.raid.b, s), i.seed)
      for (const s of spots) { const nx = Math.sin(s.yaw) * 5, nz = Math.cos(s.yaw) * 5; await h.fly([s.p[0] - nx, s.p[1] - 0.9, s.p[2] - nz], 900); await h.fly([s.p[0] + nx, s.p[1] - 0.9, s.p[2] + nz], 500) }
      const ok = await h.until(() => window.__raid.raid.b.air.open?.by === 'ring', null, 4000)
      check('輪：全部くぐると、シールドが消えてすきができる', ok, `${spots.length} 個`)
      check('輪：手元の案内が「すきだらけ」か「近づく」', /すき|近づく|攻撃|向く/.test((await h.state()).text), (await h.state()).text); void l0
    } else check('輪が時間割にある', false)
    await h.page.close()
  },
  async evening() {
    const h = await open(); await h.start(); await h.up(); await h.until(() => window.__raid.raid.b.air.phase === 1); await h.T(100)
    await h.dmg(400); check('体力の境目で夕方へ（余った分は持ちこさない）', await h.until(() => window.__raid.raid.b.air.phase === 2))
    let a = await h.air(); check('夕方の体力は 3 分の 2', Math.abs(a.left / a.max - 2 / 3) < 0.01, (a.left / a.max).toFixed(3))
    let i = await h.find('breach'); let c = await h.ev((s) => window.__raid.air.breachAt(s), i.seed), l = Math.hypot(c[0], c[2]) || 1
    await h.keep(); await h.fly([c[0] - (c[0] / l) * 13, 91, c[2] - (c[2] / l) * 13], 900); await h.T(i.at + i.warn - 500); let k = await h.hits('breach'); await h.wait(2200)
    check('急浮上：柱の外なら当たらない', (await h.hits('breach')) === k)
    i = await h.find('breach', 1); c = await h.ev((s) => window.__raid.air.breachAt(s), i.seed)
    await h.keep(); await h.T(i.at + 500); await h.fly([c[0], 91, c[2]], 900); await h.T(i.at + i.warn - 300); k = await h.hits('breach'); await h.wait(900)
    check('急浮上：柱の中なら当たる', (await h.hits('breach')) === k + 1); await h.wait(300); await h.keep()
    for (const [nth, hole] of [[0, true], [1, false]]) {
      i = await h.find('wall', nth); await h.T(i.at + 300); await h.keep()
      const w = await h.ev((s) => window.__raid.air.wallOf(window.__raid.raid.b, s), i.seed), q = w.holes[1], u = hole ? q.u : (q.u + w.holes[2].u) / 2, v = hole ? q.v : 12
      await h.fly([w.side[0] * u, 92 + v - 0.9, w.side[1] * u], 900); k = await h.hits('wall'); await h.T(i.at + i.warn - 100); await h.keep(); await h.wait(6000)
      check(`壁：${hole ? '穴の位置なら抜けられる' : '穴でない所は当たる'}`, (await h.hits('wall')) === k + (hole ? 0 : 1))
    }
    await h.keep(); await h.T(100); await h.wait(300)
    // 撃つ：くじらの横に付けて、実際の押下で削る
    a = await h.air(); const before = a.left; let hit = 0
    for (let j = 0; j < 12 && !hit; j++) {
      await h.T(100 + j * 60); await h.keep()
      const p = await h.ev(() => window.__raid.air.whalePose(window.__raid.raid.b, window.__raid.raid.now)); await h.fly([p.p[0] * 0.62, p.p[1] + 1, p.p[2] * 0.62], 500)
      const q = await h.ev(() => window.__raid.air.whalePose(window.__raid.raid.b, window.__raid.raid.now).p); await h.ev((q) => { window.__raid.fly.face = q }, q); await h.wait(150)
      await pointerAttack(h.page, 500, 320); await h.wait(1400); hit = before - (await h.air()).left
    }
    check('押すと、くじらの体力が減る', hit > 0, hit.toFixed(1))
    await h.dmg(0, [200, 0, 0]); check('ラックを壊すと、すきができる', await h.until(() => window.__raid.raid.b.air.broken[0] && window.__raid.raid.b.air.open?.by === 'rack0'))
    await h.dmg(600); await h.until(() => window.__raid.raid.b.air.phase === 3)
    // 夜の大技：夜の半分を割ると始まり、削りきる前に 1 度は必ず来る
    const to = async (ms) => { await h.ev((ms) => { const r = window.__raid; r.clock.add(r.raid.b.air.burst.at + ms - r.clock.now()) }, ms); await h.wait(200) }
    await h.T(12500); await h.keep(); await h.dmg(80)
    check('夜：半分を割ると、一括送信が始まる', await h.until(() => window.__raid.raid.b.air.burst, null, 40000)); await to(800); await h.keep()
    check('一括送信：手元の案内が出る', /送信|止め|撃|くじらへ/.test((await h.state()).text), (await h.state()).text)
    await h.dmg(600); check('一括送信：必要な分を削ると止まり、すきができる', await h.until(() => window.__raid.raid.b.air.burst.ok === true && window.__raid.raid.b.air.open?.by === 'burst')); await h.dmg(600)
    check('夜を削りきると勝ち', await h.until(() => window.__raid.raid.b.air.result === 'win')); check('勝敗の画面へ進む', await h.until(() => window.__raid.raid.b.status === 'won', null, 12000))
    await h.wait(1000); check('戦績が手元に出る', await h.ev(() => window.__raid.live.zone === 'sky'))
    check('しばらくして待機に戻る', (await h.ev(() => { window.__raid.clock.add(26000); return true })) && await h.until(() => window.__raid.raid.b.status !== 'won' || window.__raid.live.zone === 'lobby', null, 20000), (await h.state()).zone)
    await h.page.close()
  },
  async night() {
    const h = await open(); await h.start(); await h.up(); await h.until(() => window.__raid.raid.b.air.phase === 1)
    for (const p of [2, 3]) { await h.T(100); await h.dmg(400); await h.until((p) => window.__raid.raid.b.air.phase === p, p) }
    await h.T(12500); await h.keep(); await h.dmg(80); check('夜の大技が始まる', await h.until(() => window.__raid.raid.b.air.burst, null, 40000))
    await h.keep(); const k = await h.hits('burst'); await h.ev(() => { const r = window.__raid; r.clock.add(r.raid.b.air.burst.at + 14700 - r.clock.now()) }); await h.keep(); await h.wait(1600)
    check('止められないと、全員が 1 回だけ当たる', (await h.hits('burst')) === k + 1, String((await h.hits('burst')) - k)); check('止められなくても試合は続く', (await h.state()).status === 'running')
    await h.wait(1500); await h.dmg(600); check('そのあと削りきれば勝てる', await h.until(() => window.__raid.raid.b.air.result === 'win'))
    await h.page.close()
  },
  async host() {
    const h = await open(); await h.press('diff'); await h.press('entry'); await h.press('start'); await h.wait(700)
    const kd = (k) => h.ev((k) => window.__raid.damage(k, 9000), k)
    await h.ev(() => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + 300 - a.clock.now()) }); await h.wait(300)
    await h.ev(() => { const m = window.__raid.me().position; window.__raid.fly.on = true; window.__raid.fly.to = [m.x, 6, m.z] }); await h.wait(1500)
    let s; check('地上の戦いで飛ぶと、地面へ戻される', await h.ev(() => window.__raid.skyProbe.grounded > 0)); await h.fly(null, 1500); await h.keep()
    await kd('gate'); await h.until(() => window.__raid.clashProbe.shown, null, 15000)
    for (let i = 0; i < 16; i++) { await pointerAttack(h.page, 500, 380); await h.wait(130); if (await h.ev(() => window.__raid.raid.b.clash?.result)) break }
    await h.until(() => window.__raid.raid.b.act === 2, null, 15000); const at = (ms) => h.ev((ms) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + ms - a.clock.now()) }, ms)
    await at(4300); await h.wait(200); await kd('core'); await h.until(() => window.__raid.raid.b.act === 3, null, 15000); await at(100); await h.wait(200); await h.ev(() => window.__raid.damage('eye', 50)); await h.until(() => window.__raid.raid.b.act === 4, null, 15000); await at(100); await h.wait(300)
    for (const k of ['gate', 'core', 'eye']) await kd(k)
    check('繁忙期は、3 つの鍵のあとに空中戦がある', await h.until(() => window.__raid.raid.b.act === 6, null, 15000))
    await h.keep(); await h.T(-1500); s = await h.state(); check('床が消えても、体は持ち上げられない', s.y < 1.2, s.y?.toFixed(2)); check('案内は「自分で飛ぶ」', /空へ/.test(s.text), s.text)
    await h.keep(); await h.wait(5600); check('飛ばずにいると、回線が減る', (await h.state()).bars < 90); await h.keep()
    await h.fly([0, 15, 6], 1500); await h.keep(); await h.T(200); const l = (await h.air()).left
    await h.ev(() => { window.__raid.fly.face = [0, 15, -9] }); await h.wait(200); await pointerAttack(h.page, 500, 320); await h.wait(1500)
    check('押すと、受付AI の体力が減る', (await h.air()).left < l, (l - (await h.air()).left).toFixed(1))
    const r0 = (await h.state()).remain; await h.T(90200); check('90 秒で逃げられる', await h.until(() => window.__raid.raid.b.air.result === 'loss'))
    check('負けても幕5 へ進む', await h.until(() => window.__raid.raid.b.act === 5, null, 12000)); /* 残り時間は次のコマで計算される */ await h.wait(250); s = await h.state(); check('残り時間が 30 秒減る', Math.abs(r0 - s.remain - 30) < 12, (r0 - s.remain).toFixed(1))
    await h.fly(null, 1800); check('降りると、床の上', (await h.state()).y < 1.2)
    await h.page.close()
  },
}
for (const [k, f] of Object.entries(T)) if (!only || only === k) { console.log('— ' + k); try { await f() } catch (e) { check(k + ' が最後まで走る', false, String(e).slice(0, 300)) } }
check('ページのエラーなし', !errors.length, [...new Set(errors)].slice(0, 3).join(' | '))
console.log(`${n - bad}/${n}`)
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 8000))]); process.exit(bad ? 1 : 0)
