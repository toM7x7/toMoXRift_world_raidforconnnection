/**
 * 変わったステージの外の景色。種類ごとに 1 つのメッシュへまとめ、波が届いた所からせり上がらせる。
 * 溶岩＝玄武岩の柱と火山、氷＝氷の結晶、雷雲＝積み上がる雲と浮き岩、消えた広場＝漂う床のかけら
 */
import { BufferGeometry, Color, Float32BufferAttribute, MeshStandardMaterial, Vector3 } from 'three'
import { rng } from './Architecture'
import type { Puff } from './clouds'
import { NOISE } from './fx'
import { FLOOR, type StageKind } from './stageRules'
import { stageU } from './stageFloor'

const C = (s: string) => new Color(s)
class Heap {
  pos: number[] = []; nor: number[] = []; col: number[] = []; at: number[] = []; glow: number[] = []
  private a = new Vector3(); private b = new Vector3(); private n = new Vector3()
  tri(p: Vector3, q: Vector3, r: Vector3, cp: Color, cq: Color, cr: Color, at: [number, number], g = 0) {
    this.n.crossVectors(this.a.subVectors(q, p), this.b.subVectors(r, p)).normalize()
    for (const [v, c] of [[p, cp], [q, cq], [r, cr]] as const) {
      this.pos.push(v.x, v.y, v.z); this.nor.push(this.n.x, this.n.y, this.n.z); this.col.push(c.r, c.g, c.b); this.at.push(at[0], at[1]); this.glow.push(g)
    }
  }
  quad(a: Vector3, b: Vector3, c: Vector3, d: Vector3, lo: Color, hi: Color, at: [number, number], g = 0) {
    this.tri(a, b, c, lo, lo, hi, at, g); this.tri(a, c, d, lo, hi, hi, at, g)
  }
  build() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3))
    g.setAttribute('at', new Float32BufferAttribute(this.at, 2))
    g.setAttribute('glow', new Float32BufferAttribute(this.glow, 1))
    return g
  }
}
/** 多角柱。上の面は傾き、ふちを落とす。tip>0 で先がとがる */
function prism(h: Heap, x: number, z: number, r: number, height: number, sides: number, lean: [number, number], turn: number, lo: Color, hi: Color, cap: Color, rand: () => number, tip = 0, g = 0, y0 = -1.4) {
  const ring = (y: number, k: number, slope = 0) => Array.from({ length: sides }, (_, i) => {
    const a = turn + (i * Math.PI * 2) / sides, q = r * k * w[i], t = (y - y0) / Math.max(0.1, height - y0)
    return new Vector3(x + Math.cos(a) * q + lean[0] * t, y + slope * Math.cos(a - turn) * r, z + Math.sin(a) * q + lean[1] * t)
  })
  const w = Array.from({ length: sides }, () => 0.84 + rand() * 0.28)
  const slope = (rand() - 0.5) * 0.5, at: [number, number] = [x, z]
  const rows = tip ? [ring(y0, 0.86), ring(height * (1 - tip), 1)] : [ring(y0, 1), ring(height - 0.1 * r, 1, slope), ring(height, 0.84, slope)]
  const cols = tip ? [lo, hi] : [lo, hi, cap]
  for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides
    h.quad(rows[j - 1][n], rows[j - 1][i], rows[j][i], rows[j][n], cols[j - 1], cols[j], at, g)
  }
  const last = rows[rows.length - 1]
  const mid = tip ? new Vector3(x + lean[0] * 1.06 + (rand() - 0.5) * r * 0.5, height, z + lean[1] * 1.06 + (rand() - 0.5) * r * 0.5) : last.reduce((s, v) => s.add(v), new Vector3()).divideScalar(sides)
  for (let i = 0; i < sides; i++) h.tri(last[(i + 1) % sides], last[i], mid, tip ? hi : cap, tip ? hi : cap, cap, at, g)
}
/** 床の外側への距離 */
const beyond = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x) - FLOOR.x), Math.max(0, Math.abs(z) - FLOOR.z))
/** 観戦席とロビーの所には置かない */
const free = (x: number, z: number, m = 0) => !(z > 12.6 - m && Math.abs(x) < 16 + m)
const noise = (x: number, z: number) => {
  const h = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v) }
  const f = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v); return (h(i, j) * (1 - s) + h(i + 1, j) * s) * (1 - t) + (h(i, j + 1) * (1 - s) + h(i + 1, j + 1) * s) * t }
  return 0.6 * f(x, z) + 0.28 * f(x * 2.1 + 7, z * 2.1) + 0.12 * f(x * 4.3, z * 4.3 + 3)
}

function magma() {
  const h = new Heap(), rand = rng(71)
  const S = 1.42
  for (let j = -34; j <= 16; j++) for (let i = -28; i <= 28; i++) {
    const x = (i + (j & 1) * 0.5) * S + (rand() - 0.5) * 0.12, z = j * S * 0.87 + (rand() - 0.5) * 0.12, d = beyond(x, z)
    if (d < 1.5 || d > 26 || !free(x, z)) continue
    const n = noise(x * 0.13 + 4, z * 0.13 + 9), near = Math.min(1, (d - 1.5) / 11)
    if (n < 0.47 - 0.1 * near) continue
    // 正面は低くして、奥の火山を見せる
    const open = z < -12 ? 0.22 + 0.78 * Math.min(1, Math.max(0, (Math.abs(x) - 7) / 11)) : 1
    const y = (0.35 + 2.4 * near + (n - 0.4) * 24 * near) * (0.72 + rand() * 0.5) * open
    const k = 0.7 + rand() * 0.6, tone = C('#2c2629').multiplyScalar(k)
    prism(h, x, z, S * 0.55, Math.max(0.2, y), 6, [(x / 40) * y * 0.12, 0], 0.52 + rand() * 0.1, tone.clone().multiplyScalar(0.55), tone, C('#40383c').multiplyScalar(k), rand)
  }
  // 火山：正面の奥
  const R = 24, H = 13, at: [number, number] = [0, -58], rows: Vector3[][] = [], cs: Color[][] = []
  for (let j = 0; j <= R; j++) {
    const t = j / R, row: Vector3[] = [], cr: Color[] = []
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2, gully = Math.pow(Math.abs(Math.sin(a * 6 + 2.2 * noise(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + t * 3))), 0.7)
      const r = 6.2 + 39 * Math.pow(t, 1.45), y = H * 2.05 * Math.pow(1 - t, 1.55) - 1.2 + (gully - 0.5) * 3.4 * t * (1 - t) * 2.6 + (noise(a * 3 + 1, t * 9) - 0.5) * 2.6 * (1 - t * 0.4)
      row.push(new Vector3(at[0] + Math.cos(a) * r, y + (j === 0 ? 0.9 * Math.sin(a * 3 + 1) : 0), at[1] + Math.sin(a) * r))
      cr.push(C('#352b30').lerp(C('#171317'), t).multiplyScalar(0.55 + 0.8 * gully))
    }
    rows.push(row); cs.push(cr)
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < 64; i++) {
    const n = (i + 1) % 64, g = 3 // 溶岩の筋はシェーダーで描く
    h.tri(rows[j][n], rows[j][i], rows[j + 1][i], cs[j][n], cs[j][i], cs[j + 1][i], at, g)
    h.tri(rows[j][n], rows[j + 1][i], rows[j + 1][n], cs[j][n], cs[j + 1][i], cs[j + 1][n], at, g)
  }
  return h.build()
}

function frost() {
  const h = new Heap(), rand = rng(29)
  const spots: [number, number, number][] = []
  for (let k = 0; k < 900 && spots.length < 58; k++) {
    const a = rand() * Math.PI * 2, r = 13 + rand() * 24, x = Math.cos(a) * r * 1.02, z = Math.sin(a) * r * 1.12 - 3, d = beyond(x, z)
    if (d < 2 || !free(x, z, 1) || spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 2.7 + d * 0.16)) continue
    spots.push([x, z, d])
  }
  for (const [x, z, d] of spots) {
    const far = Math.min(1, (d - 2) / 13), open = z < -12 && Math.abs(x) < 13 ? 0.34 : 1
    const size = (0.9 + 8.6 * Math.pow(far, 0.9) * (0.4 + 0.95 * rand() * rand() + 0.2 * rand())) * open, n = 4 + Math.floor(rand() * 4), out = Math.atan2(z + 1, x)
    for (let i = 0; i < n; i++) {
      const a = out + (rand() - 0.5) * 3.6, q = i ? 0.26 + rand() * 0.5 : 0, height = size * (i ? 0.32 + rand() * 0.42 : 1), r = (0.16 + 0.085 * height) * (0.85 + rand() * 0.4)
      const lean = height * (i ? 0.2 + rand() * 0.28 : 0.07)
      const t = 0.8 + rand() * 0.35
      prism(h, x + Math.cos(a) * q * size * 0.3, z + Math.sin(a) * q * size * 0.3, r, height, 6, [Math.cos(a) * lean, Math.sin(a) * lean], rand() * 2, C('#062a48').multiplyScalar(t), C('#1f6f97').multiplyScalar(t), C('#a9e2f2'), rand, 0.24 + rand() * 0.14, 0.25 + 0.5 * rand())
    }
    // 足元の雪だまり
    prism(h, x, z, size * 0.3 + 0.5, 0.16 + size * 0.03, 9, [0, 0], rand() * 2, C('#2c5a72'), C('#5b8ba0'), C('#a9c9d6'), rand, 0, 0, -0.6)
  }
  // 遠くの氷の崖
  for (let k = 0; k < 120; k++) {
    const a = (k / 120) * Math.PI * 2, r = 47 + 5 * noise(k * 0.3, 2) + (k & 1) * 3.4, x = Math.cos(a) * r, z = Math.sin(a) * r
    if (z > 24) continue
    const y = 4 + 13 * noise(k * 0.21, 7) + (k & 1) * 2.5
    prism(h, x, z, 3.1, y, 7, [0, 0], rand() * 2, C('#0d2f45'), C('#1d5470'), C('#7fb2c6'), rand, 0, 0)
  }
  return h.build()
}

function storm() {
  const h = new Heap(), rand = rng(47)
  // 浮き岩：上は平らな石舞台のかけら、下は折れ口がぎざぎざに垂れる
  const spots: [number, number, number, number][] = [[-16.5, 1.6, -9, 1.9], [17.5, 3.1, -11, 2.2], [-19, 4.4, 1.5, 1.5], [18.5, 1.2, 0.5, 1.6], [-15.8, 0.5, 7, 1.2], [20.5, 5.6, 6, 1.4], [-12.5, 5.8, -21, 1.9], [12, 4.6, -24, 2.1], [-23, 7.4, -13, 1.7], [24, 7.8, -17, 1.6]]
  spots.forEach(([x, y, z, r], i) => {
    const at: [number, number] = [x, z], n = 11, t = 0.85 + rand() * 0.3
    const rough = Array.from({ length: n }, () => 0.82 + rand() * 0.34)
    const ring = (dy: number, k: number, j: number) => Array.from({ length: n }, (_, a) => new Vector3(x + Math.cos((a / n) * 6.283) * r * k * rough[a] + (rand() - 0.5) * j, y + dy + (rand() - 0.5) * j * 1.2, z + Math.sin((a / n) * 6.283) * r * k * rough[a] + (rand() - 0.5) * j))
    const rows = [ring(0.1, 0.93, 0), ring(0, 1, 0), ring(-0.34 * r, 0.98, 0.1 * r), ring(-0.62 * r, 0.74, 0.3 * r), ring(-1.02 * r, 0.42, 0.42 * r), ring(-1.5 * r, 0.13, 0.3 * r)]
    const cols = ['#b3abc8', '#d7b56c', '#736b8d', '#574f72', '#3f3859', '#2c2643'].map((c) => C(c).multiplyScalar(t))
    const mid = new Vector3(x, y + 0.1, z)
    for (let k = 0; k < n; k++) {
      const m = (k + 1) % n
      h.tri(rows[0][m], rows[0][k], mid, cols[0], cols[0], cols[0], at)
      for (let j = 1; j < rows.length; j++) h.quad(rows[j][m], rows[j][k], rows[j - 1][k], rows[j - 1][m], cols[j], j === 1 ? cols[1] : cols[j - 1], at, j === 1 ? 0.22 : 0)
    }
    if (i % 2 === 0) {
      // 折れた石柱。金の帯つき
      const ph = 3 + Math.floor(rand() * 4), pr = 0.3 * Math.sqrt(r)
      prism(h, x, z, pr * 1.5, y + 0.28, 10, [0, 0], 0, C('#7a7296'), C('#968eb0'), C('#b5adca'), rand, 0, 0, y + 0.1)
      for (let s = 0; s < ph; s++) prism(h, x, z, pr, y + 0.28 + (s + 1) * 0.52, 10, [0, 0], 0.1 * s, C('#6d6588'), C('#9890b2'), C('#bdb6d2'), rand, 0, 0, y + 0.28 + s * 0.52)
      prism(h, x, z, pr * 1.12, y + 0.95, 10, [0, 0], 0, C('#a87a24'), C('#e3b250'), C('#ffe29a'), rand, 0, 0.35, y + 0.8)
    }
  })
  return h.build()
}

function lost() {
  const h = new Heap(), rand = rng(83)
  for (let i = 0; i < 74; i++) {
    const a = rand() * 6.28, d = 15 + rand() * 30, x = Math.cos(a) * d, z = Math.sin(a) * d - 2
    if (!free(x, z, 1) || beyond(x, z) < 2.6 || (z < -13 && Math.abs(x) < 10)) continue
    const y = -3 + rand() * 13, s = 0.5 + rand() * 1.5, at: [number, number] = [x, z], sides = i % 3 ? 6 : 4
    const n = new Vector3(rand() - 0.5, 1.4 * (rand() - 0.2), rand() - 0.5).normalize(), u = new Vector3(0, 0, 1).cross(n).normalize(), w = new Vector3().crossVectors(n, u)
    const ring = (o: number, k: number) => Array.from({ length: sides }, (_, j) => new Vector3(x, y, z).addScaledVector(u, Math.cos((j / sides) * 6.283) * s * k).addScaledVector(w, Math.sin((j / sides) * 6.283) * s * k).addScaledVector(n, o))
    const t = ring(0.09, 0.94), m = ring(0.02, 1), b = ring(-0.09, 1), mid = new Vector3(x, y, z).addScaledVector(n, 0.09), low = new Vector3(x, y, z).addScaledVector(n, -0.09), base = C(i % 4 ? '#1a2a4c' : '#3a1230')
    const rim = C(i % 4 ? '#58d6ff' : '#ff4a86')
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides
      if (i % 5 === 0 && j === 1) continue // 欠けた床
      h.tri(t[j], t[k], mid, base, base, base, at)
      h.quad(m[j], m[k], t[k], t[j], rim, rim, at, 1)
      h.quad(b[j], b[k], m[k], m[j], base, base, at)
      h.tri(b[k], b[j], low, base, base, base, at)
    }
  }
  return h.build()
}

export const SCENERY: Record<StageKind, () => BufferGeometry> = { magma, frost, storm, void: lost }

/** 雷雲の塔。奥から順に */
export function stormClouds(): Puff[] {
  const rand = rng(12), out: Puff[] = []
  for (let ring = 0; ring < 4; ring++) {
    const R = [92, 66, 44, 27][ring], n = [15, 15, 13, 11][ring]
    for (let i = 0; i < n; i++) {
      const a = ((i + rand() * 0.7) / n) * 6.283, x = Math.cos(a) * R * (0.9 + rand() * 0.25), z = Math.sin(a) * R * (0.9 + rand() * 0.25) - 4
      if (z > 15 && ring < 2 || !free(x, z, 9) || (ring === 3 && z < -12 && Math.abs(x) < 12)) continue
      const w = [34, 25, 16, 8.5][ring] * (0.75 + rand() * 0.6), h = w * (0.6 + rand() * 0.35)
      out.push({ x, y: h * 0.48 - [5, 4, 2.6, 1.6][ring], z, w, h, k: Math.floor(rand() * 4), tint: (rand() - 0.5) * 0.18 })
    }
  }
  return out
}

/** 種類ごとの照り返し：下からの光・内側の光・稲光は、共有の値を見て足す */
export function sceneryMaterial(kind: StageKind) {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: kind === 'frost' ? 0.16 : kind === 'magma' ? 0.82 : 0.95, metalness: kind === 'frost' ? 0.05 : 0, side: kind === 'void' ? 2 : 0 })
  const extra: Record<StageKind, string> = {
    magma: `vec3 hot=vec3(1.,.2,.022);
      if(vG>2.){vec2 r=vP.xz-vec2(0.,-58.);float a=atan(r.y,r.x),d=length(r),t=clamp((d-6.2)/36.,0.,1.);
        float w=0.;for(int i=0;i<2;i++){float n=i==0?7.:11.;float u=a/6.2832*n+.55*(fbm(vec2(d*.13+float(i)*7.,floor(a/6.2832*n+.5)))-.5)*2.+.2*sin(d*.45+float(i));float id=floor(u);float x=abs(fract(u)-.5)*d*6.2832/n;
          float wide=(i==0?.62:.3)*(.55+.9*h21(vec2(id,4.)))*(1.+.8*fbm(vec2(d*.4-uT*.12,id)));float len=.35+.65*h21(vec2(id,9.));w=max(w,smoothstep(wide,wide*.25,x)*smoothstep(len,len-.16,t)*step(.25,h21(vec2(id,2.+float(i)))));}
        float flow=fbm(vec2(a*14.,d*.5-uT*.4));float rim=smoothstep(8.4,6.3,d);float heat=clamp(w*(.55+.7*flow)*(1.-.45*t)+rim*(.8+.4*flow),0.,1.);
        diffuseColor.rgb*=1.-.8*heat;totalEmissiveRadiance+=mix(vec3(.5,.035,.003),vec3(1.,.55,.12),heat*heat)*smoothstep(.08,.4,heat)*1.25+hot*.16*smoothstep(.0,.3,w)*smoothstep(.9,.3,w);
      }else{float up=exp(-max(0.,vP.y+.35)*1.15);float side=.4+.6*clamp(1.-vN.y,0.,1.);
        totalEmissiveRadiance+=hot*up*side*(.62+.55*vnoise(vP.xz*.6+uT*.35))*.95;
        diffuseColor.rgb*=.8+.4*fbm(vP.xz*2.3+vP.y*vec2(.7,1.9));}
      float far=smoothstep(20.,80.,length(vP.xz-cameraPosition.xz));diffuseColor.rgb*=1.-.55*far;totalEmissiveRadiance+=vec3(.12,.026,.01)*far;`,
    frost: `float fr=pow(1.-clamp(dot(normalize(vNormal),normalize(vViewPosition)),0.,1.),2.4);
      totalEmissiveRadiance+=diffuseColor.rgb*(.03+vG*.3)+vec3(.16,.62,.8)*fr*(.12+.5*vG)+vec3(.0,.1,.13)*exp(-max(0.,vP.y)*1.1);
      diffuseColor.rgb*=.72+.5*fbm(vP.xz*1.3+vP.y*vec2(.5,1.4));
      float far=smoothstep(24.,60.,length(vP.xz-cameraPosition.xz));diffuseColor.rgb*=1.-.5*far;totalEmissiveRadiance+=vec3(.012,.05,.075)*far;`,
    storm: `diffuseColor.rgb*=.62+.7*fbm(vP.xz*1.7+vP.y*vec2(1.1,2.3));totalEmissiveRadiance+=diffuseColor.rgb*max(0.,vG)*.9+vec3(.5,.45,.8)*uFlash*.16+vec3(.09,.06,.17)*clamp(-vN.y,0.,1.);
      float far=smoothstep(22.,60.,length(vP.xz-cameraPosition.xz));totalEmissiveRadiance+=vec3(.05,.035,.09)*far;`,
    void: `totalEmissiveRadiance+=diffuseColor.rgb*(.25+vG*1.6*(.55+.45*step(.12,h21(vec2(floor(uT*7.),floor(vP.x*.3))))));`,
  }
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, stageU)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 at;attribute float glow;uniform float uWave,uT;uniform vec2 uFrom;varying vec3 vP,vN;varying float vG;')
      .replace('#include <begin_vertex>', `vec3 transformed=position;float e=clamp((uWave-length(at-uFrom)*.8)/9.,0.,1.);e=1.-pow(1.-e,3.);
        ${kind === 'void' ? 'transformed.y+=.35*sin(uT*.5+at.x*1.7)-(1.-e)*18.;' : `transformed.y-=(1.-e)*${kind === 'storm' ? '16.' : '(6.+max(0.,position.y))'};`}
        vP=transformed;vN=normal;vG=glow;`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uT,uFlash;varying vec3 vP,vN;varying float vG;${NOISE}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${extra[kind]}`)
  }
  m.customProgramCacheKey = () => 'raid-scenery-' + kind
  return m
}
