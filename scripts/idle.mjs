// 何もしないで立っていると、いつ負けるか（1 人、時計は 3 倍速。接続切れの 10 秒だけは実時間）。 node scripts/idle.mjs [秒]
import { launchBrowser } from './browser.mjs'
const span = Number(process.argv[2] ?? 60) * 1000, browser = await launchBrowser()
await Promise.all([['ベータ版', 3], ['正式版', 0], ['繁忙期', 1]].map(async ([name, presses]) => {
  const page = await browser.newPage({ viewport: { width: 480, height: 300 } })
  await page.routeWebSocket('**/*', () => {}); await page.goto('http://127.0.0.1:5342/')
  await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
  const ev = (f, x) => page.evaluate(f, x)
  await ev(() => window.__raid.setPresent(false)); await page.waitForTimeout(400)
  for (const id of [...Array(presses).fill('diff'), 'entry', 'start']) { await ev((id) => window.__raid.press('raid-' + id), id); await page.waitForTimeout(250) }
  await page.waitForTimeout(400)
  await ev(() => { const a = window.__raid; a.clock.add(a.raid.b.actStartS - a.clock.now()); a.tp([0, 0.1, 4]); setInterval(() => { if (a.raid.b.status === 'running') a.clock.add(100) }, 50) })
  const r = await ev((span) => new Promise((done) => { const a = window.__raid, t0 = performance.now(), log = []; let last = '', diff = a.raid.b.diff
    const f = setInterval(() => { const b = a.raid.b, s = `${a.player.bars}/${a.player.max} 再${a.player.lives}`; const T = Math.round((a.clock.now() - b.startS) / 1000); if (s !== last) { log.push(`${T}秒 ${s}`); last = s } if (b.status === 'lost' || performance.now() - t0 > span) { clearInterval(f); done({ diff, status: b.status, at: Math.round(((b.endS || a.clock.now()) - b.startS) / 1000), reason: b.reason, log }) } }, 60) }), span)
  console.log(name, JSON.stringify(r)); await page.close()
}))
await browser.close()
