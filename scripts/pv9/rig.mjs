/**
 * PV のコマ撮りの台（scripts/pv/camera.mjs を下敷きにした）。ゲームの時計を止めて、1 コマずつ手で進める。
 *   const r = await rig({ width: 1920, blur: 4, ss: 1.5, hud: false, cast: true })
 *   await r.init(); const T = await r.now()
 *   await r.cast.play('human', 'slash', { at: T + 200 })
 *   await r.frame([x,y,z, 見る x,y,z, fov, roll 度], 'output/pv9/a/000.jpg')
 *   await r.close()
 * 1 コマを blur 回に分けて描き、光の量で平均する（動きのぼけ）。シャッターはコマの前半だけ開く（shutter 0.5＝180 度）。
 * かたむき（roll）は、+ で絵が左へ傾く（左が下がり、右が上がる）。
 * 試し撮り：node scripts/pv9/rig.mjs pilot
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launchBrowser } from '../browser.mjs'

export const root = resolve(import.meta.dirname, '../../output/pv9')
export const fps = 30
/** 144 拍／分の 1 拍（ミリ秒）。12.5 コマ */
export const BEAT = 60000 / 144
const HOST = 'http://127.0.0.1:5342/'

/** ページの中で動く側。時計・カメラ・コマの重ね合わせ */
function install() {
  const raf = requestAnimationFrame.bind(window), perf = performance.now.bind(performance), date = Date.now
  let manual = false, time = 0, base = 0, index = 0, mixer = null
  const queue = new Map()
  window.requestAnimationFrame = (fn) => { const id = ++index; queue.set(id, fn); if (!manual) raf((t) => { if (!manual && queue.has(id)) { queue.delete(id); fn(t) } }); return id }
  window.cancelAnimationFrame = (id) => queue.delete(id)
  performance.now = () => (manual ? time : perf())
  Date.now = () => (manual ? Math.round(base + time) : date())
  const view = (p) => {
    const a = window.__raid, c = a.camera
    a.cam.splice(0, 6, ...p.slice(0, 6))
    c.fov = p[6] || 62; c.updateProjectionMatrix()
    // かたむき（度）。上の向きを、見る向きのまわりに回す
    const r = ((p[7] || 0) * Math.PI) / 180, d = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], l = Math.hypot(...d) || 1, [x, y, z] = d.map((v) => v / l), k = y * (1 - Math.cos(r)), s = Math.sin(r)
    c.up.set(-z * s + x * k, Math.cos(r) + y * k, x * s + z * k)
  }
  const tick = () => { for (const [id, fn] of [...queue]) if (queue.delete(id)) fn(time) }

  /** 描いた絵を、光の量で足し合わせてから縮める */
  const makeMixer = (w, h) => {
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('重ね合わせに要る機能が無い')
    const make = (fs) => {
      const p = gl.createProgram()
      for (const [type, src] of [[gl.VERTEX_SHADER, 'void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}'], [gl.FRAGMENT_SHADER, 'precision highp float;precision highp int;uniform highp sampler2D s;out vec4 o;' + fs]]) {
        const x = gl.createShader(type); gl.shaderSource(x, '#version 300 es\n' + src); gl.compileShader(x)
        if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x))
        gl.attachShader(p, x)
      }
      gl.linkProgram(p); return p
    }
    const add = make(`uniform float w;uniform vec2 dst;
      vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
      void main(){vec2 size=vec2(textureSize(s,0)),r=size/dst,c=vec2(gl_FragCoord.x,dst.y-gl_FragCoord.y)*r;ivec2 b=ivec2(floor(c)),m=ivec2(size)-1;vec3 a=vec3(0);float t=0.;int n=int(ceil(r.x*.95));
      for(int j=-n;j<=n;j++)for(int i=-n;i<=n;i++){ivec2 q=b+ivec2(i,j);vec2 d=abs(vec2(q)+.5-c)/r;float k=max(0.,1.-d.x/.95)*max(0.,1.-d.y/.95);if(k<=0.)continue;a+=lin(texelFetch(s,clamp(q,ivec2(0),m),0).rgb)*k;t+=k;}
      o=vec4(a/t*w,1);}`)
    const out = make(`uniform float seed;float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      void main(){vec3 c=texelFetch(s,ivec2(gl_FragCoord.xy),0).rgb;c=mix(c*12.92,1.055*pow(max(c,vec3(1e-6)),vec3(1./2.4))-.055,step(.0031308,c));
      o=vec4(c+(h(gl_FragCoord.xy+seed)+h(gl_FragCoord.xy+seed+57.)-1.)/255.,1);}`)
    const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t }
    const sum = tex(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null)
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sum, 0)
    const src = tex(); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.viewport(0, 0, w, h)
    let seed = 0
    return {
      w, h, canvas,
      begin() { gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT) },
      add(image, k) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.bindTexture(gl.TEXTURE_2D, src)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image)
        gl.useProgram(add); gl.uniform1f(gl.getUniformLocation(add, 'w'), k); gl.uniform2f(gl.getUniformLocation(add, 'dst'), w, h)
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND)
      },
      end(quality) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, sum); gl.useProgram(out)
        gl.uniform1f(gl.getUniformLocation(out, 'seed'), (seed = (seed + 13.7) % 512)); gl.drawArrays(gl.TRIANGLES, 0, 3)
        return canvas.toDataURL('image/jpeg', quality).split(',')[1]
      },
    }
  }
  window.__film = {
    freeze() { time = perf(); base = date() - time; manual = true; return time },
    /** 1 コマ。poses は細かい刻みごとのカメラ（1 つなら動かさない） */
    shoot({ poses, step, shutter, blur, save, quality, width, height }) {
      const t0 = time, n = save ? blur : 1, img = document.querySelector('canvas')
      if (save && (!mixer || mixer.w !== width)) mixer = makeMixer(width, height)
      if (save) mixer.begin()
      for (let k = 0; k < n; k++) {
        time = save ? t0 + (step * shutter * (k + 0.5)) / n : t0 + step
        if (poses.length) view(poses[Math.min(k, poses.length - 1)])
        tick()
        if (save) mixer.add(img, 1 / n)
      }
      time = t0 + step
      return save ? mixer.end(quality) : null
    },
  }
}

export async function rig({ width = 1920, blur: blur0 = 4, ss = 1.5, hud = false, cast = true, query = '', shutter = 0.5, quality = 0.96 } = {}) {
  const height = Math.round((width * 9) / 16)
  const browser = await launchBrowser()
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: ss })
  const errors = []
  page.on('pageerror', (e) => { errors.push(String(e)); console.log(String(e.stack ?? e).slice(0, 600)) })
  page.on('console', (m) => { if (m.type() === 'error' && !/404|WebSocket/.test(m.text())) console.log('[page]', m.text().slice(0, 400)) })
  // コードを直しても、撮影中のページは読みなおさない
  await page.routeWebSocket('**/*', () => {})
  await page.addInitScript(install)
  const ev = (fn, arg) => page.evaluate(fn, arg)
  let last = null, frames = 0, spent = 0, blur = blur0

  const init = async ({ settle = 800 } = {}) => {
    await page.goto(`${HOST}?cam=0,2,22,0,1,14${cast ? '&cast' : ''}${hud ? '&hud' : ''}${query ? '&' + query.replace(/^[?&]/, '') : ''}`, { timeout: 180000 })
    await page.waitForFunction(() => window.__raid?.scene.getObjectByName('raid-magma-beast'), null, { timeout: 180000 })
    if (cast) {
      await page.waitForFunction(() => window.__cast?.ready || window.__cast?.error, null, { timeout: 180000 })
      const bad = await ev(() => window.__cast.error); if (bad) throw new Error('アバターを読みこめない: ' + bad)
    }
    await ev(() => window.__raid.setPresent(false))
    await page.waitForTimeout(settle)
    const info = await ev(() => { const c = document.querySelector('canvas'); window.__film.freeze(); return [c.width, c.height, window.__raid.camera.fov] })
    if (info[0] !== Math.round(width * ss)) console.log('描く大きさが思った値と違う', info)
    return info
  }
  const mix = (a, b, k) => b.map((v, i) => { const u = a[i] ?? (i === 6 ? 62 : 0), w = v ?? (i === 6 ? 62 : 0); return u + (w - u) * k })
  /** 離れすぎた時は、切りかわりとみなしてつながない */
  const far = (a, b) => {
    const d = (p) => { const v = [p[3] - p[0], p[4] - p[1], p[5] - p[2]], l = Math.hypot(...v) || 1; return v.map((x) => x / l) }, u = d(a), w = d(b)
    return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 3 || u[0] * w[0] + u[1] * w[1] + u[2] * w[2] < 0.8 || Math.abs((a[6] || 62) - (b[6] || 62)) > 18
  }
  /** pose は [x,y,z, 見る x,y,z, fov, roll]。関数なら (コマの頭からのミリ秒) => pose で、ぼけの刻みごとに呼ぶ */
  const frame = async (pose, path = null, step = 1000 / fps) => {
    const n = path ? blur : 1, t = Date.now()
    let poses = []
    if (typeof pose === 'function') { poses = Array.from({ length: n }, (_, k) => pose((step * shutter * (k + 0.5)) / n)); last = pose(step * shutter) }
    else if (pose) {
      const p = pose.map((v) => v ?? 0), from = last && !far(last, p) ? last : p
      poses = Array.from({ length: n }, (_, k) => mix(from, p, 1 - shutter * (1 - (k + 0.5) / n))); last = p
    }
    const data = await ev((o) => window.__film.shoot(o), { poses, step, shutter, blur, save: !!path, quality, width, height })
    if (!path) return
    frames++; spent += Date.now() - t
    if (path === 'data') return data // ファイルにせず、JPEG を base64 で返す
    const file = resolve(path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(data, 'base64'))
  }
  /** 次のコマは、前のコマからつながない（場面の頭） */
  const cut = () => { last = null }
  const skip = async (n = 5, p = null) => { for (let i = 0; i < n; i++) await frame(p, null, 50) }
  /** 絵を撮らずに、時刻 T（performance.now）まで進める */
  const until = async (T, p = null) => { for (;;) { const d = T - (await now()); if (d <= 0.001) return; await frame(p, null, Math.min(d, 50)) } }
  const now = () => ev(() => performance.now())
  const press = async (id) => { const r = await ev((id) => window.__raid.press(id), id); if (r !== 'ok') throw Error(id + ' ' + r); await skip(6) }
  const move = async (x, z) => { await ev((p) => window.__raid.tp(p), [x, 0, z]); await skip(7) }
  const beat = async (key) => { await ev((k) => window.__raid.damage(k, 1500), key); await skip(10) }
  const seek = async (t) => { await ev((t) => { const a = window.__raid; a.clock.add(a.raid.b.actStartS + t * 1000 - a.clock.now()) }, t); await skip(2) }
  const start = async (n = 0) => {
    for (let i = 0; i < n; i++) await press('raid-species')
    await press('raid-card-remote'); await press('raid-entry'); await press('raid-start'); await skip(6)
    return ev(() => [window.__raid.raid.b.status, window.__raid.raid.b.species])
  }
  /** window.__cast をそのまま呼ぶ。r.cast.play('cat', 'shoot', { at }) */
  const actors = new Proxy({}, { get: (_, m) => (...a) => ev(([m, a]) => { const c = window.__cast, v = c[m]; return typeof v === 'function' ? v.apply(c, a) : v }, [String(m), a]) })
  /** まとめて呼ぶ。r.cue([['play','cat','shoot',{at}], …]) */
  const cue = (list) => ev((list) => { for (const [m, ...a] of list) window.__cast[m](...a) }, list)
  /** 奥の大きな状況表示板を隠す（scripts/pv/shoot.mjs の hide と同じ） */
  const hideBoard = () => ev(() => window.__raid.scene.traverse((o) => {
    const w = o.geometry?.parameters?.width
    if (w === 15.25 || (w === 10 && [5.5, 8.3].includes(o.position.y))) o.visible = false
    if (!o.isInstancedMesh) return
    const a = o.instanceMatrix.array
    for (let j = 0; j < a.length; j += 16) if (Math.abs(a[j + 14] + 16) < 0.33 && a[j + 13] > 9 && a[j + 13] < 13.2 && Math.abs(a[j + 12]) < 8) { a[j + 13] = -200; o.instanceMatrix.needsUpdate = true }
  }))
  return {
    /** 1 コマを何回に分けて描くか。途中で変えてよい（速い動きは 8 以上） */
    get blur() { return blur }, set blur(n) { blur = n },
    /** シャッターが開いている割合（0.5＝180 度）。速く回る物の形を残したい場面は小さく */
    get shutter() { return shutter }, set shutter(n) { shutter = n },
    hideBoard,
    page, ev, init, frame, cut, skip, until, now, press, move, beat, seek, start, cast: actors, cue, width, height,
    stats: () => ({ frames, seconds: +(spent / 1000 / Math.max(1, frames)).toFixed(3) }),
    close: async () => { await browser.close(); if (errors.length) throw Error(errors.join('\n')) },
  }
}

if (process.argv[2] === 'pilot' && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await rig({ width: +(process.argv[3] ?? 1920) }), out = join(root, 'pilot')
  try {
    console.log('描く大きさ', await r.init())
    const T = await r.now()
    await r.cue([['play', 'human', 'slash', { at: T }], ['play', 'neo', 'cast', { at: T }], ['play', 'cat', 'shoot', { at: T }], ['play', 'bird', 'chant', { at: T }], ...['human', 'neo', 'cat', 'bird'].map((id) => ['fire', id, { at: T + 300, until: T + 4000 }])])
    for (let i = 0; i < 24; i++) await r.frame([2.6 - i * 0.05, 1.5, 9.6, 0, 2.2, -2, 52], join(out, String(i).padStart(3, '0') + '.jpg'))
    console.log('1 コマ（秒）', r.stats())
  } finally { await r.close() }
}
