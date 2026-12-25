// VR をまねて、手に持った装備 6 種の構えと振りを撮る（lab/xrift-device-lab が要る）。 node scripts/held-vr.mjs
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const LAB = '../../../lab/xrift-device-lab/scripts/'
const { launchBrowser } = await import(LAB + 'browser.mjs'), { wear } = await import(LAB + 'devices.mjs'), { serve } = await import(LAB + 'serve.mjs')
const out = join(import.meta.dirname, '../output/look/held-vr'); mkdirSync(out, { recursive: true })
const world = await serve(join(import.meta.dirname, '..').replaceAll('\\', '/'), 5491), br = await launchBrowser()
try {
  const d = await wear(br, 'vr')
  await d.open(world.url, () => !!window.__raid?.scene.getObjectByName('raid-magma-beast')); await d.ready()
  await d.ev(() => { const r = window.__raid; r.setPresent(false); r.consent(true); r.press('raid-entry') }); await d.wait(400)
  await d.ev(() => window.__raid.press('raid-start')); await d.wait(900)
  await d.ev(() => { const r = window.__raid; r.tp([0, 0, 1], 0); setInterval(() => { r.player.bars = r.player.max; r.player.lockUntil = 0 }, 60) }); await d.wait(300)
  await d.lookAt([0, 1.1, -8], 2)
  for (const card of ['exec', 'remote', 'repair', 'defense', 'user', 'monitor']) {
    await d.ev((c) => { const r = window.__raid; r.player.comboUntil = 0; r.setCard(c); r.clock.add(r.raid.b.actStartS + 100 - r.clock.now()) }, card); await d.wait(700)
    await d.shot(join(out, card + '-1.jpg'))
    await d.act(); await d.wait(60); await d.shot(join(out, card + '-2.jpg'))
    console.log(card, JSON.stringify(await d.ev(() => { const p = window.__raid.heldProbe; return [p.view, p.rigs, p.state] })))
  }
  console.log('エラー', JSON.stringify(d.errors))
} finally { await Promise.race([br.close(), new Promise((r) => setTimeout(r, 3000))]); await world.close?.(); process.exit(0) }
