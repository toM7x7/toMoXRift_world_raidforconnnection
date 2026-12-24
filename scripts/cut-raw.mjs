// カットインの顔の絵を、同じ構図で撮り直す（カメラと姿勢は cut-cams.json）。開発サーバー 5342 が要る。
//   node scripts/cut-raw.mjs nez-1 nez-2        → output/eye/cut-raw/*.png（省くと全部）
//   続けて  python scripts/cut-art.py nez-1 nez-2 → public/cut-*.webp。出た「eye」を CutIn.tsx の表へ入れる
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
const here = import.meta.dirname, want = process.argv.slice(2), tmp = join(here, '../output/eye/_cams.json')
mkdirSync(join(here, '../output/eye'), { recursive: true })
for (const g of JSON.parse(readFileSync(join(here, 'cut-cams.json'), 'utf8'))) {
  const shots = g.shots.filter((s) => !want.length || want.includes(s.n)); if (!shots.length) continue
  writeFileSync(tmp, JSON.stringify(shots))
  const r = spawnSync(process.execPath, [join(here, 'lab.mjs'), g.lab, 'cut-raw', tmp, g.size, g.rim, g.key], { stdio: ['ignore', 'inherit', 'inherit'], timeout: 90000 })
  console.log(r.status === 0 ? 'ok' : 'NG', g.lab, shots.map((s) => s.n).join(' '))
}
