/** 1 場面を撮る。shoot.mjs（まとめて撮る）と studio.mjs（ページを開いたままにして、何度も見直す）の共通部分 */
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { root, fps } from './rig.mjs'

export const LOOK = {
  scout: { width: 640, blur: 1, ss: 1.25, dir: 'scout', quality: 0.9 },
  draft: { width: 960, blur: 1, ss: 1, dir: 'draft', quality: 0.9 },
  final: { width: 1920, blur: 4, ss: 1.5, dir: 'rush', quality: 0.96 },
}
/** いつも映さない物：小さな知らせ・自分の画面の表示・案内役 */
const HIDE = ['raid-note', 'raid-mark', 'raid-impact-self', 'raid-relic-cast', 'raid-held', 'raid-held-chip', 'raid-held-body', 'raid-practice', 'support-mint', 'support-raika', 'support-shell', 'raid-hud', 'raid-impact', 'raid-guide', 'raid-push-meter', 'raid-bars', 'raid-veil',
  'ally-mint', 'ally-raika', 'ally-shell', /* 先の話に出る物は、まちがっても映さない */ 'raid-judge', 'raid-eye', 'raid-whale']

export async function film(r, s, { mode = 'scout', marks = [] } = {}) {
  const dir = join(root, LOOK[mode].dir, s.name)
  if (mode !== 'scout' && existsSync(dir)) rmSync(dir, { recursive: true })
  mkdirSync(dir, { recursive: true })
  await r.ev(() => { window.__stage = null; window.__raid.clearCuts(); window.__raid.hostAct.over = null; window.__cast?.reset(); const b = window.__raid.scene.getObjectByName('plaza-beast'); if (b) b.rotation.x = b.rotation.z = 0 })
  if (s.setup) await s.setup(r)
  // 場面の頭より前から動かして、揺れ物と通り道を落ち着かせる
  const lead = s.lead ?? 8, step0 = 1000 / fps, T = (await r.now()) + lead * step0
  await r.ev(([src, T, hide, show]) => {
    const f = src ? eval('(' + src + ')') : null, find = new Map(), a = window.__raid
    const get = (n) => { if (!find.get(n)?.parent) find.set(n, a.scene.getObjectByName(n)); return find.get(n) }
    window.__stage = (g) => {
      for (const n of hide) { const o = get(n); if (o) o.visible = false }
      for (const n of show) { const o = get(n); if (o) o.visible = true }
      f?.(g, performance.now() - T, a, window.__cast, get)
    }
  }, [s.stage ? String(s.stage) : '', T, [...HIDE.filter((n) => !(s.show ?? []).includes(n)), ...(s.hide ?? [])], s.show ?? []])
  if (s.cast) await r.cue(s.cast(T))
  if (s.arm) await s.arm(r, T)
  r.cut()
  for (let i = lead; i > 0; i--) await r.frame(s.cam(0), null)
  const keep = mode === 'scout' ? new Set(marks.length ? marks : [0, Math.floor(s.n * 0.34), Math.floor(s.n * 0.67), s.n - 1]) : null, files = []
  // 場面ごとの、ぼけの刻みとシャッター
  const was = [r.blur, r.shutter]
  if (s.shutter) r.shutter = s.shutter
  if (s.blur && r.blur > 1) r.blur = s.blur
  let t = 0, owed = 0
  for (let i = 0; i < s.n; i++) {
    const step = s.step ? s.step(i) : step0, save = !keep || keep.has(i), next = keep && !save && i + 1 < s.n && !keep.has(i + 1) && !s.on?.[i + 1]
    if (s.on?.[i]) await s.on[i](r, T)
    // 下見では、撮らないコマを 2 つずつまとめて進める
    if (next && !owed) { owed = step; continue }
    const at = t + owed, file = save ? join(dir, String(i).padStart(3, '0') + '.jpg') : null
    if (owed && save) await r.frame(s.cam(t), null, owed)
    await r.frame((dt) => s.cam(at + dt), file, save ? step : owed + step)
    if (file) files.push(file)
    t = at + step; owed = 0
  }
  ;[r.blur, r.shutter] = was
  return files
}
/** 名前（組か場面）で台本から選ぶ */
export const choose = (GROUPS, names) => Object.entries(GROUPS)
  .map(([g, v]) => ({ g, ...v, shots: v.shots.filter((s) => !names.length || names.includes(g) || names.includes(s.name)) })).filter((v) => v.shots.length)
