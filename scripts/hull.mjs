// 敵の体の大きさを高さごとに測る（当たり判定の寸法を決めるため）。 node scripts/hull.mjs
import { launchBrowser } from './browser.mjs'
const browser = await launchBrowser()
const page = await browser.newPage({ viewport: { width: 640, height: 400 } })
await page.routeWebSocket('**/*', () => {})
// 真上から見た占有図（0.5m 刻み、下が手前 +z）。1＝高さ 0〜2.2m だけ、2＝2.2m より上だけ、3＝両方
const measure = () => page.evaluate(() => {
  const { scene } = window.__lab, V = scene.position.constructor, v = new V(), N = 32, map = Array.from({ length: N }, () => Array(N).fill(0))
  scene.updateMatrixWorld(true)
  const seen = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true }
  scene.traverse((o) => {
    if (!o.isMesh || !seen(o) || o.isInstancedMesh || !o.geometry.attributes.position || o.material.transparent) return
    const g = o.geometry, p = g.attributes.position
    g.computeBoundingSphere(); if (g.boundingSphere.radius > 30) return
    const step = Math.max(1, Math.floor(p.count / 9000))
    for (let i = 0; i < p.count; i += step) {
      o.getVertexPosition ? o.getVertexPosition(i, v) : v.fromBufferAttribute(p, i); o.localToWorld(v)
      const x = Math.floor(v.x * 2) + N / 2, z = Math.floor(v.z * 2) + N / 2
      if (v.y > 0.12 && x >= 0 && x < N && z >= 0 && z < N) map[z][x] |= v.y < 2.2 ? 1 : 2
    }
  })
  return map.map((r, i) => String((i - N / 2) / 2).padStart(5) + ' ' + r.map((c) => c || '.').join('')).filter((r) => /[123]/.test(r.slice(6))).join('\n')
})
await page.goto('http://127.0.0.1:5342/?lab=beast'); await page.waitForFunction(() => window.__lab?.ready, null, { timeout: 60000 })
for (const s of ['magma', 'frost', 'storm']) { await page.evaluate((s) => { window.__lab.state.species = s }, s); await page.waitForTimeout(500); console.log(s + '\n' + await measure()) }
for (const l of ['judge', 'host']) { await page.goto('http://127.0.0.1:5342/?lab=' + l); await page.waitForFunction(() => window.__lab, null, { timeout: 60000 }); await page.waitForTimeout(2500); if (l === 'host') await page.evaluate(() => { window.__lab.state.hostile = 1 }); await page.waitForTimeout(800); console.log(l + '\n' + await measure()) }
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]); process.exit(0)
