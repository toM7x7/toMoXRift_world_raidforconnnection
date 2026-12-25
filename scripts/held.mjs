// 手に持った装備の見た目。6 つの装備を、構え・振りかぶり・当てる形で撮る。 node scripts/held.mjs [幅x高さ] [touch]
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
const [w, h] = (process.argv[2] ?? '1280x720').split('x').map(Number), touch = process.argv[3] === 'touch'
const out = `output/look/held${touch ? '-touch' : ''}${process.argv[2] ? '-' + process.argv[2] : ''}`
mkdirSync(out, { recursive: true })
const br = await launchBrowser(), page = await br.newPage({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 })
page.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
await page.routeWebSocket('**/*', () => {})
const ev = (f, a) => page.evaluate(f, a)
await page.goto('http://127.0.0.1:5342/?hud=1')
await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
await page.addStyleTag({ content: '#root > div > div:not(:first-child){display:none!important}' })
await ev(() => { const r = window.__raid; r.setPresent(false); r.consent(true); r.press('raid-entry') })
await page.waitForTimeout(700)
await page.screenshot({ path: `${out}/0-lobby.png` })
console.log('lobby', JSON.stringify(await ev(() => window.__raid.heldProbe)))
await ev(() => window.__raid.press('raid-start'))
await page.waitForTimeout(1200)
await ev(() => { const r = window.__raid; r.clock.add(r.raid.b.actStartS + 100 - r.clock.now()) })
await page.waitForTimeout(300)
for (const c of ['user', 'exec', 'remote', 'repair', 'defense', 'monitor']) {
  await ev((c) => { const r = window.__raid; r.setCard(c); r.player.bars = r.player.max; r.clearCuts?.(); r.tp([0, 0, 1], 0) }, c)
  await page.waitForTimeout(450)
  await page.screenshot({ path: `${out}/${c}-1.png` })
  const p = await ev(() => ({ ...window.__raid.heldProbe }))
  // 振っている途中で止めて撮る
  for (const [i, t] of [[2, 0.2], [3, 0.42]]) {
    await ev((t) => { const r = window.__raid, D = { defense: 0.42, exec: 0.3, remote: 0.46, monitor: 0.46, repair: 0.5, user: 0.42 }[r.player.card] * 1000; clearInterval(window.__f); r.hand.serial = 2; window.__f = setInterval(() => { r.hand.at = performance.now() - D * t }, 1); r.hand.at = performance.now() - D * t }, t)
    await page.waitForTimeout(120)
    await page.screenshot({ path: `${out}/${c}-${i}.png` })
  }
  await ev(() => { clearInterval(window.__f); window.__raid.hand.at = -1e9 })
  console.log(c, p.view, p.state, p.text)
}
await br.close()
