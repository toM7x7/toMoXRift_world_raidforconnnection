/**
 * PV の編集。1 コマずつ、撮った絵に 光のにじみ・色・字幕・見出し・乱れ を重ねる。cut.mjs が window.__edit.frame(コマ) を呼ぶ。
 *   ?dir=draft|rush   撮った絵の場所（output/pv9/ の下）
 */
import { AT, CAPS, END, EXPO, GEAR, GEAR_HEAD, GLOW, H, HITS, LEN, LOST, SUBS, TAG, TOTAL, W, WHO, where } from './edl.js'
const DIR = new URLSearchParams(location.search).get('dir') ?? 'draft', FONT = '"Noto Sans JP",sans-serif', NAVY = '#07102b'
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, k) => a + (b - a) * k, smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k) }
const out3 = (x) => 1 - (1 - clamp(x)) ** 3, out5 = (x) => 1 - (1 - clamp(x)) ** 5, back = (x) => { const u = clamp(x) - 1; return 1 + 2.4 * u ** 3 + 1.4 * u * u }
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }
const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255), rgba = (c, a) => `rgba(${rgb(c).map((v) => Math.round(v * 255)).join(',')},${a})`

// ── 絵の読みこみ ──
const cache = new Map()
const load = (src) => { if (!cache.has(src)) { const im = new Image(); im.src = src; cache.set(src, im.decode().then(() => im)); if (cache.size > 60) cache.delete([...cache.keys()].find((k) => k.includes('/output/'))) } return cache.get(src) }
const shot = async (name, i) => { for (let k = i; k >= 0; k = k > 8 ? k - 8 : k - 1) try { return await load(`/output/pv9/${DIR}/${name}/${String(k).padStart(3, '0')}.jpg`) } catch { cache.delete(`/output/pv9/${DIR}/${name}/${String(k).padStart(3, '0')}.jpg`) } return null }

// ── 色と光（WebGL）──
const glc = document.createElement('canvas'); glc.width = W; glc.height = H
const gl = glc.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
const VS = '#version 300 es\nout vec2 u;void main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.;u=p;gl_Position=vec4(p*2.-1.,0,1);}'
const program = (fs) => {
  const p = gl.createProgram()
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;in vec2 u;out vec4 o;float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}\n' + fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x) }
  gl.linkProgram(p); const loc = new Map()
  return (v) => { gl.useProgram(p); let unit = 0; for (const [k, a] of Object.entries(v)) { if (!loc.has(k)) loc.set(k, gl.getUniformLocation(p, k)); const l = loc.get(k); if (a instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, a); gl.uniform1i(l, unit++) } else if (typeof a === 'number') gl.uniform1f(l, a); else gl['uniform' + a.length + 'f'](l, ...a) } }
}
const tex = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t }
const target = (w, h) => { const t = tex(w, h), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f, w, h } }
const src = tex(), A = target(W, H), B = [4, 8, 16, 32].map((k) => [target(W / k | 0, H / k | 0), target(W / k | 0, H / k | 0)])
// 寄り・ずれ・色のずれ・横切りの乱れ・砂あらし
const base = program(`uniform sampler2D s;uniform float zoom,tear,split,seed,snow,gone,mono;uniform vec2 at;
  vec2 cut(vec2 p){float n=floor(p.y*22.+seed*3.),m=floor(p.y*7.+seed);float a=(h1(vec2(n,seed))-.5)*step(1.-.75*tear,h1(vec2(n+9.,seed)));float b=(h1(vec2(m,seed+4.))-.5)*step(1.-.6*tear,h1(vec2(m+3.,seed+2.)));
    p.x+=(a*.22+b*.55)*tear;p.y+=(h1(vec2(seed,1.))-.5)*.06*tear*step(.6,h1(vec2(seed,2.)));return p;}
  void main(){vec2 p=(u-.5-at)/zoom+.5+at;vec2 q=cut(p);
    if(tear>.02){vec2 g=floor(q*vec2(48.,27.));float k=step(1.-.32*tear,h1(g+seed*7.));q=mix(q,(g+.5)/vec2(48.,27.),k);}
    vec2 d=(p-.5)*split+vec2(split*.6*tear,0.);
    vec3 c=vec3(texture(s,q+d).r,texture(s,q).g,texture(s,q-d).b);
    float l=dot(c,vec3(.3,.59,.11));c=mix(c,vec3(l),mono);
    if(tear>.02)c*=1.-.32*tear*step(.5,fract(gl_FragCoord.y*.25));
    float n=h1(floor(gl_FragCoord.xy/3.)+seed*91.),w=smoothstep(.0,.35,abs(fract(u.y*1.3+seed*.37)-.5));
    c=mix(c,vec3(n*n*.9)*mix(.35,1.,w),snow);
    o=vec4(c*(1.-gone),1);}`)
const bright = program(`uniform sampler2D s;uniform vec2 px;void main(){vec3 c=vec3(0);for(int j=-1;j<=1;j+=2)for(int i=-1;i<=1;i+=2)c+=texture(s,u+vec2(i,j)*px).rgb;c*=.25;float m=max(c.r,max(c.g,c.b));o=vec4(c*smoothstep(.66,1.,m),1);}`)
const blur = program(`uniform sampler2D s;uniform vec2 px;void main(){vec3 c=texture(s,u).rgb*.19;float w[4]=float[](.17,.12,.075,.04);for(int i=1;i<=4;i++)c+=(texture(s,u+px*float(i)*1.4).rgb+texture(s,u-px*float(i)*1.4).rgb)*w[i-1];o=vec4(c,1);}`)
const down = program('uniform sampler2D s;void main(){o=texture(s,u);}')
const grade = program(`uniform sampler2D s,b0,b1,b2,b3;uniform vec3 tint;uniform float flash,white,black,glow,seed,edge,expo;
  void main(){vec3 c=texture(s,u).rgb*expo,b=texture(b0,u).rgb*.30+texture(b1,u).rgb*.30+texture(b2,u).rgb*.26+texture(b3,u).rgb*.22;
    c=1.-(1.-c)*(1.-min(b*glow,vec3(.95)));
    c=mix(c,c*c*(3.-2.*c),.22);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.07);
    vec2 q=(u-.5)*vec2(1.,.9);c*=1.-edge*smoothstep(.36,.78,length(q));
    c=1.-(1.-clamp(c,0.,1.))*(1.-tint*flash);c=mix(c,vec3(1),white);c*=1.-black;
    o=vec4(c+(h1(gl_FragCoord.xy+seed)+h1(gl_FragCoord.xy+seed+57.)-1.)/255.,1);}`)
const pass = (to, use, v) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to?.f ?? null); gl.viewport(0, 0, to?.w ?? W, to?.h ?? H); use(v); gl.drawArrays(gl.TRIANGLES, 0, 3) }
const paint = (im, o) => {
  gl.bindTexture(gl.TEXTURE_2D, src); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  if (im) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([2, 4, 14, 255]))
  pass(A, base, { s: src, zoom: o.zoom, tear: o.tear, split: o.split, seed: o.seed, snow: o.snow, gone: o.gone, mono: o.mono, at: o.at })
  let from = A
  B.forEach(([a, b], i) => { if (i) pass(a, down, { s: from.t }); else pass(a, bright, { s: A.t, px: [1.5 / W, 1.5 / H] }); pass(b, blur, { s: a.t, px: [1 / a.w, 0] }); pass(a, blur, { s: b.t, px: [0, 1 / a.h] }); from = a })
  pass(null, grade, { s: A.t, b0: B[0][0].t, b1: B[1][0].t, b2: B[2][0].t, b3: B[3][0].t, tint: o.tint, flash: o.flash, white: o.white, black: o.black, glow: o.glow, seed: (o.seed * 13.7) % 91, edge: o.edge, expo: o.expo })
}

// ── 字 ──
const cv = document.createElement('canvas'); cv.width = W; cv.height = H; document.body.append(cv)
const g = cv.getContext('2d', { alpha: false })
/** 縁つきの字。skew は右への傾き */
const word = (s, x, y, { size, weight = 900, fill = '#fff', line = NAVY, lw = 0, align = 'left', skew = 0, space = 0, alpha = 1, glow = null } = {}) => {
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.transform(1, 0, -skew, 1, 0, 0); g.font = `${weight} ${size}px ${FONT}`; g.letterSpacing = space + 'px'; g.textAlign = align; g.textBaseline = 'alphabetic'; g.lineJoin = 'round'
  if (lw) { g.strokeStyle = line; g.lineWidth = lw * 2; if (glow) { g.shadowColor = glow; g.shadowBlur = 34 } g.strokeText(s, 0, 0); g.shadowBlur = 0 }
  g.fillStyle = fill; g.fillText(s, 0, 0); g.restore()
}
const wide = (s, size, weight = 900, space = 0) => { g.save(); g.font = `${weight} ${size}px ${FONT}`; g.letterSpacing = space + 'px'; const w = g.measureText(s).width; g.restore(); return w }
const slant = (x, y, w, h, k = 0.22) => { g.beginPath(); g.moveTo(x + h * k, y); g.lineTo(x + w + h * k, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath() }
const faces = {}

const tag = (a) => {
  const w = wide(TAG, 25, 700, 1)
  g.save(); g.globalAlpha = a; slant(34, 32, w + 54, 46, 0.16); g.fillStyle = rgba(NAVY, 0.62); g.fill(); slant(34, 32, 8, 46, 0.16); g.fillStyle = '#ffd23c'; g.fill(); g.restore()
  word(TAG, 64, 64, { size: 25, weight: 700, space: 1, alpha: 0.96 * a })
}
const subtitle = (who, s, t, long, y = 968) => {
  const p = WHO[who], a = Math.min(out3(t / 4), clamp((long - t) / 3)); if (a <= 0) return
  const size = 50, w = wide(s, size, 800, 1), R = 52, total = w + R * 2 + 70, x = W / 2 - total / 2, dy = (1 - out3(t / 5)) * 16
  g.save(); g.globalAlpha = a; g.translate(0, dy)
  g.beginPath(); g.roundRect(x + R, y - 62, total - R, 92, 46); g.fillStyle = rgba(NAVY, 0.8); g.fill()
  word(p.name, x + R * 2 + 26, y - 74, { size: 27, weight: 800, fill: p.color, lw: 5, space: 1 })
  word(s, x + R * 2 + 26, y + 2, { size, weight: 800, space: 1 })
  // 顔
  const cx = x + R, cy = y - 18, im = faces[who], side = im.height * p.zoom, talk = 1 + 0.035 * Math.abs(Math.sin(t * 0.9))
  g.beginPath(); g.arc(cx, cy, R + 5, 0, 7); g.fillStyle = p.color; g.fill(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.save(); g.clip(); const f = g.createLinearGradient(0, cy - R, 0, cy + R); f.addColorStop(0, '#2c4f8f'); f.addColorStop(1, '#12234f'); g.fillStyle = f; g.fill()
  g.drawImage(im, im.width * p.eye[0] - side / 2, im.height * p.eye[1] - side / 2, side, side, cx - R * talk, cy - R * talk, R * 2 * talk, R * 2 * talk); g.restore(); g.restore()
}
/** 見出し：左から切れこんで、右へ抜ける */
const caption = (s, small, color, t, long, y = 938, mid = W / 2) => {
  const size = 92, w = wide(s, size, 900, 4), pad = 74, box = w + pad * 2, x = mid - box / 2, i = out5(t / 7), o = smooth(long - 5, long, t); if (t < 0 || t > long) return
  g.save(); slant(x - 40 + (box + 80) * o, y - 100, (box + 80) * (i - o), 142); g.clip()
  slant(x, y - 88, box, 118); const f = g.createLinearGradient(x, 0, x + box, 0); f.addColorStop(0, rgba(NAVY, 0.92)); f.addColorStop(0.7, rgba(NAVY, 0.82)); f.addColorStop(1, rgba(NAVY, 0.55)); g.fillStyle = f; g.fill()
  slant(x, y - 88, 16, 118); g.fillStyle = color; g.fill(); slant(x, y + 24, box * smooth(3, 14, t), 6); g.fillStyle = color; g.fill()
  word(s, mid + 6 - (1 - i) * 70, y, { size, space: 4, align: 'center', skew: 0.12, fill: '#fff' }); g.restore()
  if (small) word(small, mid, y - 112, { size: 36, weight: 800, align: 'center', lw: 8, space: 3, fill: color, alpha: smooth(5, 11, t) * (1 - o) })
}
/** 役目を大きく、装備の名前を下に小さく（1 つ 0.4 秒なので、読むのは役目だけでよい） */
const gear = (k, t) => {
  const [, role, color, s] = GEAR[k], i = back(t / 5), a = clamp(t / 2 + 0.4), size = 128, w = wide(role, size, 900, 6)
  g.save(); g.translate(W / 2, 938); g.scale(lerp(1.4, 1, i), lerp(1.4, 1, i)); word(role, 0, 0, { size, align: 'center', skew: 0.12, space: 6, lw: 14, fill: '#fff', line: NAVY, glow: color, alpha: a })
  g.globalAlpha = a; slant(-w / 2 - 10, 20, w + 20, 9, 1); g.fillStyle = color; g.fill(); g.restore()
  word(s, W / 2, 1008, { size: 42, weight: 800, align: 'center', space: 3, lw: 8, fill: color, alpha: smooth(1, 4, t) })
}
/** 6 つを通して出す見出しと、いま何番目かの印。最後の 1 枚（4 人いっせい）では全部つける */
const gearHead = (k, t, long) => {
  const a = Math.min(smooth(0, 5, t), 1 - smooth(long - 4, long, t)), size = 46, w = wide(GEAR_HEAD, size, 800, 3), gap = 44, all = w + 44 + gap * 6, x = W / 2 - all / 2, y = 770
  g.save(); g.globalAlpha = a; slant(x - 40, y - 48, all + 66, 68, 0.16); g.fillStyle = rgba(NAVY, 0.86); g.fill(); slant(x - 40, y - 48, 9, 68, 0.16); g.fillStyle = '#ffe27a'; g.fill(); g.restore()
  word(GEAR_HEAD, x, y, { size, weight: 800, space: 3, alpha: a, fill: '#ffe27a' })
  for (let i = 0; i < 6; i++) { const r = i === k ? 15 : 10; g.save(); g.globalAlpha = a; g.translate(x + w + 44 + gap * (i + 0.5), y - 15); g.rotate(Math.PI / 4); g.fillStyle = i <= k ? GEAR[i][2] : '#4a5a86'; g.fillRect(-r, -r, r * 2, r * 2); g.restore() }
}
/** 接続が切れた画面 */
const lost = (t) => {
  g.save(); g.fillStyle = '#04070f'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(120,160,220,.05)'; for (let y = (t * 5) % 12; y < H; y += 12) g.fillRect(0, y, W, 5)
  const a = smooth(0, 4, t); g.globalAlpha = a; g.translate(W / 2, 452); g.lineWidth = 13; g.lineCap = 'round'; for (let i = 0; i < 12; i++) { const r = (i / 12) * Math.PI * 2 + Math.floor(t / 2) * (Math.PI / 6); g.strokeStyle = `rgba(190,220,255,${0.15 + 0.85 * (i / 12) ** 2})`; g.beginPath(); g.moveTo(Math.cos(r) * 46, Math.sin(r) * 46); g.lineTo(Math.cos(r) * 78, Math.sin(r) * 78); g.stroke() } g.restore()
  word(LOST[0], W / 2, 640, { size: 60, weight: 800, align: 'center', space: 3, alpha: a }); word(LOST[1], W / 2, 712, { size: 38, weight: 700, align: 'center', space: 2, fill: '#9fc4ee', alpha: smooth(5, 10, t) })
}

const ready = Promise.all([document.fonts.load(`900 60px ${FONT}`, '接続障害'), document.fonts.load(`700 30px ${FONT}`, '開発中'), ...Object.entries(WHO).map(async ([k, p]) => { const im = await load(p.art.replace('/public', '')); faces[k] = im })])
/** 乱れの場面で、画面が切れるコマ */
const DARK = 16
async function frame(f, quality = 0.97) {
  await ready
  const { name, i } = where(f), o = { zoom: 1, tear: 0, split: 0, seed: f, snow: 0, gone: 0, mono: 0, at: [0, 0], tint: [0, 0, 0], flash: 0, white: 0, black: 0, glow: GLOW[name] ?? 0.62, edge: 0.3, expo: EXPO[name] ?? 1 }
  // 拍で光る・寄る
  let kick = 0
  for (const [at, k, color] of HITS) { const t = f - at; if (t < 0 || t > 14) continue; const v = k * Math.exp(-t / (at === AT.e2 ? 5 : 2.1)); if (v > o.flash) { o.flash = v; o.tint = rgb(color) } kick = Math.max(kick, k * Math.exp(-t / 3.4)) }
  if (!kick && /^(b4|c3)[a-f]$/.test(name)) kick = 0.42 * Math.exp(-i / 3.4)
  o.zoom += 0.05 * kick; o.split = 0.0075 * kick
  let im = null, dark = false
  if (name === 'cut') {
    // 0〜3 白から戻った絵がずれる → 砂あらし → よその場所が一瞬ずつ → 16 で切れる
    if (i < 4) { im = await shot('c7b', LEN.c7b - 1); o.white = Math.exp(-i / 1.2); o.tear = 0.35 + i * 0.2; o.split = 0.02; o.mono = i / 6 }
    else if (i < 6 || (i >= 10 && i < 12)) { im = await shot('c7b', LEN.c7b - 1); o.snow = 0.92; o.tear = 1 }
    else if (i < 10) { im = await shot('d1a', i - 6); o.tear = 0.85; o.split = 0.025; o.mono = 0.25; o.snow = 0.16 }
    else if (i < DARK) { im = await shot('d1b', i - 12); o.tear = 0.85; o.split = 0.025; o.mono = 0.25; o.snow = 0.16 }
    else { dark = true; o.edge = 0 }
    if (i >= 4) { o.flash = 0; o.zoom = 1 }
  } else im = await shot(name, i)
  if (name === 'c7b') o.white = Math.max(0, (i - 38) / 11) ** 2
  if (name === 'd2' && i < 5) { o.tear = 0.7 * (1 - i / 5); o.snow = 0.35 * (1 - i / 5); o.split = 0.01 }
  if (name === 'a1') o.black = 1 - smooth(0, 9, i)
  if (name === 'a2') for (const [at, k] of [[28, 0.13], [48, 0.19]]) if (i >= at && i < at + 5) o.expo *= 1 - k * (i < at + 3 ? 1 : (at + 5 - i) / 3)
  if (name === 'e2') { o.black = smooth(LEN.e2 - 12, LEN.e2 - 2, i); o.edge = 0.22 }
  paint(im, o); g.globalAlpha = 1; g.drawImage(glc, 0, 0)
  if (dark) lost(i - DARK)
  // 見出し・装備・字幕
  for (const [s, sec, len, text, color, small, y, mid] of CAPS) { const t = f - AT[s] - Math.round(sec * 30), long = Math.round(len * 30); if (t >= 0 && t <= long) caption(text, small, color, t, long, y, mid) }
  const k = GEAR.findIndex(([s]) => s === name), q = f - AT.c3a, show = AT.c3g + LEN.c3g - AT.c3a; if (q >= 0 && q < show) gearHead(k < 0 ? 6 : k, q, show); if (k >= 0) gear(k, i)
  for (const [s, sec, len, who, text] of SUBS) { const t = f - AT[s] - Math.round(sec * 30), long = Math.round(len * 30); if (t >= 0 && t <= long) subtitle(who, text, t, long, s === 'e2' ? 975 : 968) }
  if (name === 'e2') {
    // c：紙がはがれて落ちるあいだは、文字を引っこめて紙だけを見せる
    const c = 1 - smooth(172, 181, i) + smooth(212, 221, i), a = smooth(14, 24, i) * (1 - smooth(LEN.e2 - 12, LEN.e2 - 2, i)), b = smooth(22, 32, i) * (1 - smooth(LEN.e2 - 12, LEN.e2 - 2, i))
    word(END.big, W / 2, 762, { size: 58, align: 'center', lw: 10, space: 4, fill: '#ffe27a', alpha: a * c }); word(END.small, W / 2, 836, { size: 36, weight: 800, align: 'center', lw: 8, space: 2, alpha: b * c })
    word(END.note[0], W / 2, 1062, { size: 24, weight: 700, align: 'center', lw: 6, space: 1, fill: '#dfe9ff', alpha: b })
  } else tag(name === 'a1' ? smooth(4, 14, i) : 1)
  return quality ? cv.toDataURL('image/jpeg', quality).split(',')[1] : null
}
window.__edit = { ready, frame, TOTAL, AT }
