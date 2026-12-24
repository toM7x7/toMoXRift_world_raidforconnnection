// 人と同じ操作（マウス・キー）だけで遊ぶ。ID で押す近道は使わない。 node scripts/play.mjs 出力名
import { launchBrowser } from './browser.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
const out = join(import.meta.dirname, '../output/eye', process.argv[2] ?? 'play'); mkdirSync(out, { recursive: true })
const browser = await launchBrowser(), errors = [], log = []
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)))
await page.routeWebSocket('**/*', () => {})
await page.goto('http://127.0.0.1:5342/?hud=1')
await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 25000 })
await page.waitForTimeout(1500)
const ev = (f, x) => page.evaluate(f, x)
let n = 0
const state = async (k) => { const s = await ev(() => { const a = window.__raid, p = a.me().position; return { x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(1), zone: a.live.zone, status: a.raid.b.status, act: a.raid.b.act, consent: a.lab.get().consent, left: Math.round(a.raid.left.gate), max: Math.round(a.raid.b.keyMax.gate), swings: a.combatProbe?.shots ?? null } }); console.log(k, JSON.stringify(s)); await page.screenshot({ path: join(out, String(n++).padStart(2, '0') + '-' + k + '.png') }); return s }
const hold = async (key, ms) => { await page.keyboard.down(key); await page.waitForTimeout(ms); await page.keyboard.up(key); await page.waitForTimeout(150) }
await state('enter')
await page.mouse.click(640, 360); await page.waitForTimeout(400); await state('click-center')
await hold('w', 700); await hold('a', 400)
await hold(' ', 80); await page.waitForTimeout(120)
// 視線を目標へ向ける（マウスを動かすだけ。PointerLock の移動量で回す）
const aim = async (x, y, z) => {
  for (let i = 0; i < 8; i++) {
    const d = await ev(([x, y, z]) => { const c = window.__raid.camera ?? window.__raid.scene.__cam; const e = c.matrixWorld.elements; const dx = x - e[12], dy = y - e[13], dz = z - e[14]; const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, Math.hypot(dx, dz)); const cy = Math.atan2(e[8], e[10]), cp = Math.asin(-e[9]); let a = yaw - cy; a = Math.atan2(Math.sin(a), Math.cos(a)); return [a, pitch - cp] }, [x, y, z])
    if (Math.abs(d[0]) < 0.01 && Math.abs(d[1]) < 0.01) return true
    await ev(([a, b]) => document.dispatchEvent(new MouseEvent('mousemove', { movementX: -a / 0.002, movementY: -b / 0.002, bubbles: true })), [d[0] * 0.8, d[1] * 0.8]); await page.waitForTimeout(60)
  }
  return false
}
// 画面ロック中は page.mouse が返ってこないので、同じ順のイベントを描画面へ送る（受け取る側の処理は本物）
const click = async () => { await ev(() => { const c = document.querySelector('canvas'); const o = { bubbles: true, isPrimary: true, pointerType: 'mouse', button: 0, buttons: 1, clientX: innerWidth / 2, clientY: innerHeight / 2 }; c.dispatchEvent(new PointerEvent('pointerdown', o)); c.dispatchEvent(new MouseEvent('mousedown', o)); c.dispatchEvent(new PointerEvent('pointerup', o)); c.dispatchEvent(new MouseEvent('mouseup', o)); c.dispatchEvent(new MouseEvent('click', o)) }); await page.waitForTimeout(350) }
console.log(...['aim desk', await aim(-0.42, 0.83, 17.85)]); await state('look-desk')
await click(); await state('click-entry')
// 装備を取りにいく
await hold('s', 200); console.log(...['aim card', await aim(-6.7, 0.83, 21.99)]); await hold('w', 700); await aim(-6.7, 0.83, 21.99); await state('look-card'); await click(); await state('click-card')
// 開始の台へ
await aim(4.95, 1.16, 19.6); await hold('w', 1900); await aim(4.95, 0.83, 17.7); await state('look-start'); await click(); await state('click-start')
await page.waitForTimeout(700); await state('arena'); await aim(0, 3, -10); await state('face-beast')
await page.waitForFunction(() => window.__raid.raid.now >= window.__raid.raid.b.actStartS, null, { timeout: 12000 }).catch(() => {})
await click(); await state('too-far')
await aim(0, 3, -10); await hold('w', 1900); await aim(0, 3, -10); await click(); await state('hit')
for (let i = 0; i < 5; i++) { await click(); await page.waitForTimeout(250) } await state('attacked')
await hold('w', 650); await aim(0, 3, -10); await click(); await page.waitForTimeout(500); await state('hit2')
for (let i = 0; i < 4; i++) { await aim(0, 2, -9.5); await hold('w', 500) } await aim(-2.5, 3, -9.5); await click(); await page.waitForTimeout(900); await state('close')
console.log(await ev(() => { const a = window.__raid; return JSON.stringify({ card: a.player.card, attacking: a.combatProbe.attacking, dps: a.combatProbe.dps, focus: a.focusProbe }) }))
console.log(errors)
await browser.close()
