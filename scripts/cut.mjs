// カットインの点検：時刻を止めて並べて撮る。 node scripts/cut.mjs 出力名 [WxH|vr] [種類,…] [秒,…]
// vr は、片目の視野（約 96°）に VR の置き方で出した絵。立体の見え方と実機の速さは分からない
// 出力は output/cut/出力名/*.png と、まとめ 1 枚 output/cut/出力名.jpg
import { launchBrowser } from './browser.mjs'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
const [name = 'cut', size = '1280x720', kinds = '', ages = ''] = process.argv.slice(2)
const vr = size === 'vr', [width, height] = vr ? [1000, 1000] : size.split('x').map(Number), out = join(import.meta.dirname, '../output/cut', name)
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true })
export const CUTS = {
  magma: { kind: 'boss', tag: '襲来', big: '溶岩の巨獣', small: '角・左腕・右腕を壊すと、技が弱くなる', art: 'magma-1', then: 'magma-2', main: '#ff6a2a', deep: '#a3151a' },
  frost: { kind: 'boss', tag: '襲来', big: '氷晶の飛竜', small: '角・左の翼・右の翼を壊すと、技が弱くなる', art: 'frost-1', then: 'frost-2', main: '#59dcff', deep: '#1a49b8' },
  storm: { kind: 'boss', tag: '襲来', big: '雷雲の神獣', small: '角・左の腕輪・右の腕輪を壊すと、技が弱くなる', art: 'storm-1', then: 'storm-2', main: '#ffd23c', deep: '#6a2ac0' },
  roar: { kind: 'foe', tag: '大技', big: '大咆哮', small: '10秒で止めないと、全員の体力が減る', art: 'magma-1', then: 'magma-2', main: '#ff6a2a', deep: '#a3151a' },
  // 角を壊したあとの大技・押し合い（角の無い顔）
  roarM4: { kind: 'foe', tag: '大技', big: '大咆哮', small: '10秒で止めないと、全員の体力が減る', art: 'magma-4', main: '#ff6a2a', deep: '#a3151a' },
  roarF4: { kind: 'foe', tag: '大技', big: '大咆哮', small: '10秒で止めないと、全員の体力が減る', art: 'frost-4', main: '#59dcff', deep: '#1a49b8' },
  roarS4: { kind: 'foe', tag: '大技', big: '大咆哮', small: '10秒で止めないと、全員の体力が減る', art: 'storm-4', main: '#ffd23c', deep: '#6a2ac0' },
  versusM4: { kind: 'versus', big: '光の押し合い', small: '連続クリックで押し返せ', art: 'magma-4', against: 'raika', main: '#ff6a2a', deep: '#a3151a' },
  verdict: { kind: 'foe', tag: '大技', big: '永久凍結の判決', small: '10秒で止めないと、全員の体力が減る', art: 'judge', main: '#c77dff', deep: '#4a1a9c' },
  shutdown: { kind: 'foe', tag: '大技', big: 'サービス終了', small: '11秒で止めないと、全員の体力が減る', art: 'nez-3', main: '#ff4a3a', deep: '#8c0f2a' },
  stop: { kind: 'ally', big: '大技を止めた！', small: 'いまのうちに攻撃　ダメージ 1.5倍', art: 'raika', main: '#5ff0d4', deep: '#0b6aa8' },
  part: { kind: 'break', tag: '部位破壊', big: '角を破壊！', small: '大技を止めやすくなった', art: 'magma-2', at: [0.7, 0.78, 1.45], main: '#ffc83c', deep: '#8a4a10' },
  hornF: { kind: 'break', tag: '部位破壊', big: '角を破壊！', small: '大技を止めやすくなった', art: 'frost-2', at: [0.64, 0.74, 1.35], main: '#ffc83c', deep: '#8a4a10' },
  hornS: { kind: 'break', tag: '部位破壊', big: '角を破壊！', small: '大技を止めやすくなった', art: 'storm-2', at: [0.57, 0.74, 1.4], main: '#ffc83c', deep: '#8a4a10' },
  armM: { kind: 'break', tag: '部位破壊', big: '右腕を破壊！', small: '攻撃の円が小さくなった', art: 'magma-3', at: [0.36, 0.55, 1.4], main: '#ffc83c', deep: '#8a4a10' },
  armF: { kind: 'break', tag: '部位破壊', big: '左の翼を破壊！', small: '攻撃の円が小さくなった', art: 'frost-3', at: [0.34, 0.52, 1.08], flip: true, main: '#ffc83c', deep: '#8a4a10' },
  armS: { kind: 'break', tag: '部位破壊', big: '右の腕輪を破壊！', small: '攻撃の円が小さくなった', art: 'storm-3', at: [0.22, 0.5, 1.25], main: '#ffc83c', deep: '#8a4a10' },
  mask: { kind: 'break', tag: '部位破壊', big: '仮面を破壊！', small: '判決を止めやすくなった', art: 'judge', at: [0.5, 0.46, 1.2], main: '#ffc83c', deep: '#8a4a10' },
  gavel: { kind: 'break', tag: '部位破壊', big: '木槌を破壊！', small: '全権限BAN が半分になった', art: 'judge-3', at: [0.47, 0.68, 1.15], main: '#ffc83c', deep: '#8a4a10' },
  scale: { kind: 'break', tag: '部位破壊', big: '天秤を破壊！', small: 'セッション結合が来なくなった', art: 'judge-4', at: [0.5, 0.55, 1.15], main: '#ffc83c', deep: '#8a4a10' },
  rack: { kind: 'break', tag: '部位破壊', big: '背中のラックを破壊！', small: '輪が 1 つ減る', art: 'whale', at: [0.78, 0.83, 1.4], main: '#ffc83c', deep: '#8a4a10' },
  versus: { kind: 'versus', big: '光の押し合い', small: '連続クリックで押し返せ', art: 'magma-2', against: 'raika', main: '#ff6a2a', deep: '#a3151a' },
  reveal: { kind: 'reveal', tag: '受付AI　nez-awas', big: '残る脅威は、\nユーザーの皆さまです。', art: 'nez-1', then: 'nez-2', main: '#ff3b2e', deep: '#8c0f2a' },
  key: { kind: 'ally', tag: '鍵を取り返した 1／3', big: '受付系の鍵', small: '放置チェックが来なくなった', art: 'raika', main: '#ffd84a', deep: '#0d6b6a' },
  clear: { kind: 'clear', tag: 'レイド達成', big: '再接続完了！', small: 'ネオ・ミント・サクラ・ヨシダ\nアオイ・ハルカ・ツバメ・コハク', art: 'trio', main: '#ffd84a', deep: '#0d5f9a' },
  whale: { kind: 'boss', tag: '空のレイド', big: 'クラウドくじら', small: '頭・背中・尾のラックを壊すと、技が弱くなる', art: 'whale', main: '#6fd0ff', deep: '#1a49b8' },
}
const at = ages ? ages.split(',').map(Number) : [0.07, 0.13, 0.2, 0.3, 0.7, 1.15]
const b = await launchBrowser(), page = await b.newPage({ viewport: { width, height }, ...(width < 900 && !vr ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) })
page.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 400)))
page.on('console', (m) => { if (m.type() === 'error' && !/404|WebSocket/.test(m.text())) console.log('CON', m.text().slice(0, 900)) })
await page.routeWebSocket('**/*', () => {})
await page.goto('http://127.0.0.1:5342/?hud=1&cam=0,1.6,8,0,3.2,-10' + (vr ? '&testXR=1' : ''))
await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 60000 })
await page.addStyleTag({ content: '#root > div > div:not(:first-child){display:none!important}' })
if (vr) await page.evaluate(() => { const c = window.__raid.camera; c.fov = 96; c.updateProjectionMatrix(); c.updateProjectionMatrix = () => {} })
/** VR の置き方で 1 コマ描く（ヘッドセットなし） */
const vrFrame = () => page.evaluate(() => {
  const a = window.__raid, { gl, camera } = a, xr = gl.xr, save = { isPresenting: xr.isPresenting, enabled: xr.enabled, getCamera: xr.getCamera }
  try { Object.assign(xr, { enabled: false, isPresenting: true, getCamera: () => camera }); for (let i = 0; i < 3; i++) a.advance(performance.now(), false); return gl.domElement.toDataURL('image/png') } finally { Object.assign(xr, save) }
})
const pick = kinds ? kinds.split(',') : Object.keys(CUTS)
const files = []
for (const k of pick) {
  // 絵がそろってから出す（間に合わないときは、題だけが中央に出る。BARE=1 でその形を撮る）
  await page.evaluate((c) => { const a = window.__raid; a.clearCuts(); a.cutArt([c.art, c.then, c.against].filter(Boolean)) }, CUTS[k])
  if (!process.env.BARE) await page.waitForFunction((c) => [c.art, c.then, c.against].filter(Boolean).every((x) => window.__raid.cutProbe.loaded.includes(x)), CUTS[k], { timeout: 60000 })
  await page.evaluate((c) => { const a = window.__raid; a.cutProbe.freeze = 0.01; a.cutin(c) }, CUTS[k])
  await page.waitForFunction(() => window.__raid.cutProbe.on, null, { timeout: 60000 })
  for (const t of at) {
    await page.evaluate((t) => { window.__raid.cutProbe.freeze = t }, t); await page.waitForTimeout(90)
    const f = join(out, `${k}-${t.toFixed(2)}.png`); if (vr) writeFileSync(f, Buffer.from((await vrFrame()).split(',')[1], 'base64')); else await page.screenshot({ path: f }); files.push(f)
  }
}
await b.close()
const w = width < 500 ? 240 : width > height * 1.9 ? 420 : 480
spawnSync('python', [join(import.meta.dirname, 'sheet.py'), join(out, '../' + name + '.jpg'), String(at.length), String(w), ...files], { stdio: 'inherit' })
