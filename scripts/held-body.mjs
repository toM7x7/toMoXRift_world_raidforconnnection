// アバターの手に装備を持たせた姿。 node scripts/held-body.mjs アバター.vrm
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import { resolve, basename } from 'node:path'
const file = resolve(process.argv[2]).replace(/\\/g, '/'), out = 'output/look/held-body-' + basename(file, '.vrm')
mkdirSync(out, { recursive: true })
const br = await launchBrowser(), page = await br.newPage({ viewport: { width: 900, height: 900 } })
page.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)))
page.on('console', (m) => { if (/dev-vrm/.test(m.text())) console.log(m.text().slice(0, 300)) })
await page.routeWebSocket('**/*', () => {})
const ev = (f, a) => page.evaluate(f, a), wait = (n) => page.waitForTimeout(n)
await page.goto(`http://127.0.0.1:5342/?cam=1.6,1.4,-1.6,0.6,1,1&vrm=${encodeURIComponent(file)}&vrm2=${encodeURIComponent(file)}`)
await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
await page.addStyleTag({ content: '#root > div > div:not(:first-child){display:none!important}' })
await ev(() => { const r = window.__raid; r.consent(true); r.press('raid-entry') }); await wait(500)
await ev(() => window.__raid.press('raid-start')); await wait(1200)
await ev(() => { const r = window.__raid; r.clock.add(r.raid.b.actStartS + 100 - r.clock.now()) })
await ev(() => { const r = window.__raid; r.tp([0, 0, 1], 0); r.remote({ x: 1.4, z: 1 }); r.show('remote-b', false); r.show('remote-c', false) }); await wait(700)
const D = { defense: 0.42, exec: 0.3, remote: 0.46, monitor: 0.46, repair: 0.5, user: 0.42 }
for (const c of Object.keys(D)) {
  await ev(({ c, f }) => { const r = window.__raid; r.setCard(c); r.player.bars = r.player.max; r.clearCuts?.(); r.roster.put('remote-a', { consent: true, entry: true, card: c, fight: f, dmg: 0, dmgK: { gate: 0, core: 0, eye: 0 }, kind: null, name: '仲間A', self: false }); const b = r.raid.b; if (!b.members.includes('remote-a')) b.members.push('remote-a') }, { c, f: '' })
  await wait(300)
  await page.screenshot({ path: `${out}/${c}-1.png` })
  await ev((d) => { const r = window.__raid; r.hand.serial = 2; clearInterval(window.__f); window.__f = setInterval(() => { r.hand.at = performance.now() - d * 420 }, 1) }, D[c]); await wait(140)
  await page.screenshot({ path: `${out}/${c}-2.png` })
  await ev(() => { clearInterval(window.__f); window.__raid.hand.at = -1e9 })
}
console.log(JSON.stringify(await ev(() => ({ p: window.__raid.heldProbe, cost: window.__raid.holdCost, ms: window.__raid.holdCost.sum / window.__raid.holdCost.n }))))
await br.close()
