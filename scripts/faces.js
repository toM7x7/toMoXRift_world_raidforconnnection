// 閉じた立体なのに、面が内側を向いている物を探す（回転体の輪郭を「上 → 下」に並べると起きる。影の形は合うので、目では見落としやすい）。
//   node scripts/look.mjs faces "$(cat scripts/faces.js)"     → 場所ごとに 0 なら合格
const scan = () => {
  const out = [], seen = new Set()
  window.__raid.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes?.position || seen.has(o.geometry.uuid)) return
    const mats = [].concat(o.material); if (!mats.some((m) => m && m.side === 0 && !m.transparent)) return
    seen.add(o.geometry.uuid)
    const g = o.geometry, p = g.attributes.position, idx = g.index, n = idx ? idx.count : p.count; if (n > 90000 || n < 12) return
    const at = (i) => { const k = idx ? idx.getX(i) : i; return [p.getX(k) - c[0], p.getY(k) - c[1], p.getZ(k) - c[2]] }
    let c = [0, 0, 0], v = 0, a = 0; for (let i = 0; i < p.count; i++) { c[0] += p.getX(i); c[1] += p.getY(i); c[2] += p.getZ(i) } c = c.map((x) => x / p.count)
    for (let i = 0; i + 2 < n; i += 3) {
      const [A, B, C] = [at(i), at(i + 1), at(i + 2)], x = (P, Q) => [P[1] * Q[2] - P[2] * Q[1], P[2] * Q[0] - P[0] * Q[2], P[0] * Q[1] - P[1] * Q[0]], bc = x(B, C)
      v += (A[0] * bc[0] + A[1] * bc[1] + A[2] * bc[2]) / 6; a += Math.hypot(...x([0, 1, 2].map((k) => B[k] - A[k]), [0, 1, 2].map((k) => C[k] - A[k]))) / 2
    }
    // 符号つきの体積が負なら、面が内側を向いている
    if (v / Math.max(1e-9, a ** 1.5) < -0.004) { let q = o; const path = []; while (q && path.length < 5) { path.push(q.name || q.type); q = q.parent } out.push(`${g.type} ${path.join(' < ')} #${mats[0].color?.getHexString?.() ?? ''}`) }
  })
  return out
}
let bad = 0
const go = async (n) => { const r = await a.page.evaluate('(' + scan.toString() + ')()'); bad += r.length; console.log(`${r.length ? 'NG' : 'ok'}  ${n} ${r.length}`); r.slice(0, 20).forEach((x) => console.log('      ' + x)) }
await go('ロビー'); for (const s of ['氷晶の飛竜', '雷雲の神獣']) { await a.press('species'); await a.wait(2500); await go(s) }
for (let i = 0; i < 2; i++) { await a.press('species'); await a.wait(300) }
await a.skip(2); await a.keep(); await go('幕2 広場')
await a.tp(52, 9); await a.wait(900); await go('内部層'); await a.tp(-41, 5); await a.wait(900); await go('監視室')
await a.tp(0, 8); await a.damage('core', 900); await a.act(3); await a.at(100); await a.damage('eye', 50); await a.act(4); await a.at(400); await a.keep(); await go('幕4 受付AI')
console.log(bad ? '不合格' : '合格')
