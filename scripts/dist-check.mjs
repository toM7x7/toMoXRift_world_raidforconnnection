// ビルドした物そのものを、本番と同じ読みこみ方（remoteEntry.js、react や three は本体の物を共用）で動かす。
//   npm run build のあとに  node scripts/dist-check.mjs   → output/dist-check/*.jpg
//   アップロードのあとに    node scripts/dist-check.mjs --live   配信元（assets.xrift.net）から直接読む。場所は docs/release-record.json
// XRift へ送らないファイル（xrift.json の ignore と uikit の 2 本）は 404 にする。開発用のソースでは見つからない抜けが出る
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import { mkdirSync, readFileSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { launchBrowser } from './browser.mjs'
import { scanDirectory } from '../../../node_modules/@xrift/cli/dist/lib/project-config.js'

const base = join(import.meta.dirname, '..'), dist = join(base, 'dist'), out = join(base, 'output/dist-check'), PORT = 5343
mkdirSync(out, { recursive: true })
const conf = JSON.parse(readFileSync(join(base, 'xrift.json'), 'utf8')).world
const sent = new Set((await scanDirectory(dist, conf.ignore)).map((f) => relative(dist, f).replaceAll('\\', '/')).filter((f) => !/uikit-[^/]+\.js$/.test(f)))
const live = process.argv.includes('--live'), ROOT = live ? JSON.parse(readFileSync(join(base, 'docs/release-record.json'), 'utf8')).thumbnailUrl.replace(/[^/]+$/, '') : `http://127.0.0.1:${PORT}/__dist/`
const asked = new Set(), missing = new Set()
const TYPE = { '.js': 'text/javascript', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.png': 'image/png', '.gz': 'application/octet-stream' }

const SHARE = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'three', 'three/addons/loaders/GLTFLoader.js', 'three/addons/loaders/DRACOLoader.js', 'three/addons/loaders/KTX2Loader.js', '@react-three/fiber', '@react-three/rapier', '@react-three/drei', '@react-three/uikit', '@pmndrs/uikit', '@xrift/world-components']
const HOST = `
${SHARE.map((n, i) => `import * as m${i} from '${n}'`).join('\n')}
const React = m0, { createRoot } = m2, { useThree } = m8, { XRiftProvider, XRiftContext, DevEnvironment } = m13, h = React.createElement
const share = {}; ${JSON.stringify(SHARE)}.forEach((n, i) => { share[n] = { '99.0.0': { get: () => Promise.resolve(() => [${SHARE.map((_, i) => 'm' + i)}][i]), loaded: true } } })
const url = ${JSON.stringify(ROOT)}, remote = await import(/* @vite-ignore */ url + 'remoteEntry.js'); await remote.init(share)
const { World } = (await remote.get('./World'))()
const clock = { offset: 0 }, serverClock = { now: () => Date.now() + clock.offset, uncertainty: 10, synced: true, timeJumpCount: 0, lastTimeJumpMs: 0 }
function Probe() { const { scene } = useThree(); React.useEffect(() => { window.__host = { scene, clock, states: () => window.__states, press: (id) => { let r = 'none'; scene.traverse((o) => { if (r === 'ok' || o.userData.id !== id || typeof o.userData.onInteract !== 'function') return; if (o.userData.enabled === false) { r = 'disabled'; return } o.userData.onInteract(id); r = 'ok' }); return r } } }, [scene]); return null }
// 開発環境は絵や音の場所を / に戻すので、ワールドのすぐ外で dist に向ける
function Base({ children }) { const c = React.useContext(XRiftContext); return h(XRiftContext.Provider, { value: React.useMemo(() => ({ ...c, baseUrl: url }), [c]) }, children) }
function App() {
  const [states, set] = React.useState(() => new Map()); window.__states = states
  const inst = React.useMemo(() => ({ states, sendState: (id, p) => queueMicrotask(() => set((m) => new Map(m).set(id, p))) }), [states])
  return h(XRiftProvider, { baseUrl: url, instanceStateImplementation: inst, serverClockImplementation: serverClock },
    h(DevEnvironment, { physicsConfig: ${JSON.stringify(conf.physics)}, camera: ${JSON.stringify(conf.camera)}, spawnPosition: [0, 1.6, 22] }, h(Base, null, h(World, { noSpawn: true })), h(Probe)))
}
createRoot(document.getElementById('root')).render(h(App))
`
const server = await createServer({
  root: base, configFile: false, cacheDir: join(out, '.vite'), logLevel: 'error', define: { global: 'globalThis' },
  server: { host: '127.0.0.1', port: PORT, strictPort: true, hmr: false, watch: null }, optimizeDeps: { include: SHARE, entries: [] },
  resolve: { dedupe: ['react', 'react-dom', 'three', '@react-three/fiber', '@react-three/drei', '@react-three/rapier', '@xrift/world-components'] },
  plugins: [react(), {
    name: 'dist-host',
    resolveId: (id) => (id === '/dist-host.js' ? id : null), load: (id) => (id === '/dist-host.js' ? HOST : null),
    configureServer(s) {
      s.middlewares.use((q, r, next) => {
        const u = decodeURIComponent(q.url.split('?')[0])
        if (u === '/__host') return s.transformIndexHtml(u, '<!doctype html><html><body style="margin:0"><style>html,body,#root{height:100%;overflow:hidden}</style><div id="root"></div><script type="module" src="/dist-host.js"></script></body></html>').then((t) => { r.setHeader('content-type', 'text/html'); r.end(t) })
        if (!u.startsWith('/__dist/')) return next()
        const f = u.slice(8)
        if (!sent.has(f)) { r.statusCode = 404; return r.end() }
        r.setHeader('content-type', TYPE[extname(f)] ?? 'application/octet-stream'); r.end(readFileSync(join(dist, f)))
      })
    },
  }],
})
await server.listen()
const browser = await launchBrowser(), page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), bad = []
page.on('pageerror', (e) => bad.push('例外 ' + String(e.stack ?? e).slice(0, 400)))
page.on('requestfailed', (r) => bad.push('読めない ' + r.url().slice(0, 160) + ' ' + (r.failure()?.errorText ?? '')))
page.on('response', (r) => { const u = r.url().split('?')[0]; if (u.startsWith(ROOT)) { const f = decodeURIComponent(u.slice(ROOT.length)); asked.add(f); if (r.status() >= 400) missing.add(f) } else if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) bad.push(r.status() + ' ' + r.url().slice(0, 160)) })
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) bad.push('console ' + m.text().slice(0, 300)) })
const shot = (n) => page.screenshot({ path: join(out, (live ? 'live-' : '') + n + '.jpg'), type: 'jpeg', quality: 88 }), press = (id) => page.evaluate((id) => window.__host.press(id), id), wait = (ms) => page.waitForTimeout(ms)
let ok = false
try {
  await page.goto(`http://127.0.0.1:${PORT}/__host`)
  await page.waitForFunction(() => window.__host?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 45000 })
  await wait(3500); await shot('1-lobby'); await page.mouse.click(640, 640); await wait(300) // 音は最初のクリックのあとに読む
  const p = [await press('raid-entry')]; await wait(500); p.push(await press('raid-start')); console.log('参加・開始', p.join(' '))
  const battle = () => page.evaluate(() => { const b = window.__states.get('raid:battle:v1'); return b && { status: b.status, act: b.act, start: b.startS, now: Date.now() + window.__host.clock.offset } })
  await page.waitForFunction(() => window.__states.get('raid:battle:v1')?.status === 'running', null, { timeout: 9000 }); let b = await battle()
  // 襲来の帯と、最初の大技の帯（開戦から 13 秒）が出るか
  const band = () => page.waitForFunction(() => window.__host.scene.getObjectByName('raid-cutin')?.visible, null, { timeout: 16000 }).then(() => true, () => false)
  const one = await band(); await wait(650); await shot('2-arrival'); console.log('襲来の帯', one)
  const gone = () => page.waitForFunction(() => !window.__host.scene.getObjectByName('raid-cutin')?.visible, null, { timeout: 9000 }).catch(() => {})
  await gone() // 帯が出ている途中で時計を進めると、次の帯は重ならないよう見送られる
  b = await battle(); await page.evaluate((ms) => { window.__host.clock.offset += ms }, Math.max(0, b.start + 11500 - b.now)); await wait(300)
  const two = await band(); await wait(600); await shot('3-roar'); console.log('大技の帯', two)
  await wait(2500); await shot('4-fight'); ok = one && two
} catch (e) { bad.push(String(e).slice(0, 400)); await shot('fault').catch(() => {}) }
const kind = (r) => [...asked].filter((f) => r.test(f)).length
console.log(`読まれた物 ${asked.size}（送る ${sent.size}）：js ${kind(/\.js$/)}・絵 ${kind(/\.webp$/)}・音 ${kind(/\.mp3$/)}・巨獣 ${kind(/\.gz$/)}`)
console.log('本番に無い物を読もうとした：', [...missing].join(' ') || 'なし'); console.log([...new Set(bad)].slice(0, 8).join('\n') || 'エラーなし')
console.log(ok && !missing.size && !bad.length ? '合格' : '不合格')
await Promise.race([browser.close(), wait(6000).catch(() => {})]); await Promise.race([server.close(), new Promise((r) => setTimeout(r, 3000))]); process.exit(0)
